"""
AEGIS — Task Detection
=======================
Automatically determine whether a dataset should be analysed via
classification, regression, or unsupervised methods.
"""

from __future__ import annotations

from typing import Any, Dict, Optional, Tuple

import numpy as np
import pandas as pd

from core.telemetry_record import GenericTelemetryRecord


def detect_task(
    record: GenericTelemetryRecord,
    understanding: Dict[str, Any],
) -> Tuple[str, Optional[str], str]:
    """
    Determine the appropriate ML task for this dataset.

    Returns
    -------
    task        : "classification" | "regression" | "unsupervised"
    target_col  : Name of the chosen target column, or None
    reason      : Human-readable explanation of the decision
    """
    # Live telemetry → always unsupervised
    if record.source == "live":
        return (
            "unsupervised",
            None,
            "Live host telemetry is always analysed with anomaly detection (Isolation Forest).",
        )

    potential_targets = understanding.get("potential_targets", [])

    # Filter: regression candidates need score >= 4 (keyword + cardinality),
    # classification candidates need score >= 2
    viable_targets = []
    for t in potential_targets:
        hint = t.get("task_hint", "unknown")
        sc   = t.get("score", 0)
        if hint == "regression" and sc >= 4:
            viable_targets.append(t)
        elif hint == "classification" and sc >= 2:
            viable_targets.append(t)

    if not viable_targets:
        return (
            "unsupervised",
            None,
            "No suitable target column detected. Proceeding with unsupervised anomaly detection.",
        )

    # Pick the highest-scored viable candidate
    best = viable_targets[0]
    target_col: str = best["column"]
    task_hint: str = best.get("task_hint", "unknown")
    n_unique: int = best.get("unique_values", 0)

    df = record.raw_df
    col_series = df[target_col].dropna()

    # Not enough valid labels
    if len(col_series) < 20:
        return (
            "unsupervised",
            None,
            f"Candidate target '{target_col}' has fewer than 20 non-null values. "
            "Falling back to unsupervised analysis.",
        )

    # Classification: categorical dtype OR low-cardinality numeric
    if task_hint == "classification":
        return (
            "classification",
            target_col,
            f"Detected classification task. Target: '{target_col}' "
            f"({n_unique} unique classes, score={best['score']}).",
        )

    # Regression: continuous numeric
    if task_hint == "regression":
        return (
            "regression",
            target_col,
            f"Detected regression task. Target: '{target_col}' "
            f"({n_unique} unique numeric values, score={best['score']}).",
        )

    # Fallback
    return (
        "unsupervised",
        None,
        f"Target hint for '{target_col}' was ambiguous. Using unsupervised analysis.",
    )
