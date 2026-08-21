"""
AEGIS — Dataset Understanding
==============================
Automatically inspect a GenericTelemetryRecord and produce a
structured understanding report: schema, stats, missing values,
duplicates, and candidate target columns.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from core.telemetry_record import GenericTelemetryRecord


def understand(record: GenericTelemetryRecord) -> Dict[str, Any]:
    """
    Analyse the DataFrame inside a GenericTelemetryRecord.

    Returns
    -------
    dict with keys:
        shape, columns, dtypes, missing, missing_pct, duplicates,
        numeric_stats, categorical_stats, potential_targets, notes
    """
    df = record.raw_df

    if df.empty:
        return {"error": "Dataset is empty."}

    report: Dict[str, Any] = {}

    # ── Shape ──────────────────────────────────────────────────────────
    report["shape"] = {"rows": int(df.shape[0]), "columns": int(df.shape[1])}

    # ── Column types ───────────────────────────────────────────────────
    report["columns"] = list(df.columns)
    report["dtypes"] = {col: str(df[col].dtype) for col in df.columns}

    # ── Missing values ─────────────────────────────────────────────────
    missing_counts = df.isnull().sum()
    report["missing"] = {col: int(missing_counts[col]) for col in df.columns}
    report["missing_pct"] = {
        col: round(float(missing_counts[col]) / len(df) * 100, 2)
        for col in df.columns
    }

    # ── Duplicates ─────────────────────────────────────────────────────
    report["duplicates"] = int(df.duplicated().sum())

    # ── Numeric statistics ─────────────────────────────────────────────
    num_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    if num_cols:
        desc = df[num_cols].describe().round(4)
        report["numeric_stats"] = desc.to_dict()
    else:
        report["numeric_stats"] = {}

    # ── Categorical statistics ─────────────────────────────────────────
    cat_cols = df.select_dtypes(include=["object", "category"]).columns.tolist()
    cat_stats: Dict[str, Any] = {}
    for col in cat_cols:
        vc = df[col].value_counts(dropna=False)
        cat_stats[col] = {
            "unique": int(df[col].nunique(dropna=True)),
            "top_values": {str(k): int(v) for k, v in vc.head(5).items()},
        }
    report["categorical_stats"] = cat_stats

    # ── Potential target columns ───────────────────────────────────────
    report["potential_targets"] = _find_potential_targets(df)

    # ── Notes / warnings ──────────────────────────────────────────────
    notes: List[str] = []
    high_missing = [c for c, p in report["missing_pct"].items() if p > 60]
    if high_missing:
        notes.append(
            f"Columns with >60% missing values (will be dropped during prep): {high_missing}"
        )
    if report["duplicates"] > 0:
        notes.append(f"{report['duplicates']} duplicate rows detected.")
    if len(df) < 50:
        notes.append("Very small dataset (<50 rows). Results may be unreliable.")
    report["notes"] = notes

    return report


# ---------------------------------------------------------------------------
# Helper: find plausible target columns
# ---------------------------------------------------------------------------

def _find_potential_targets(df: pd.DataFrame) -> List[Dict[str, Any]]:
    """
    Heuristically identify columns that could be ML targets.

    Scoring rules:
    - Name contains keywords: label, target, class, category, result, status, anomaly, fault
    - Is last column (common convention)
    - Low cardinality numeric (2–20 unique) → classification candidate
    - Object/bool column with ≤20 unique values → classification candidate
    - High-cardinality numeric → regression candidate
    """
    targets: List[Dict[str, Any]] = []
    label_keywords = {
        "label", "target", "class", "category", "result",
        "status", "anomaly", "fault", "type", "output", "y",
    }

    for i, col in enumerate(df.columns):
        col_lower = col.lower().strip()
        score = 0
        task_hint = "unknown"

        # Keyword match — required for regression candidates; optional bonus for others
        keyword_match = any(kw in col_lower for kw in label_keywords)
        if keyword_match:
            score += 3

        # Last column convention
        if i == len(df.columns) - 1:
            score += 1

        dtype = df[col].dtype
        n_unique = df[col].nunique(dropna=True)
        n_rows = len(df)

        if pd.api.types.is_numeric_dtype(dtype):
            if 2 <= n_unique <= 20:
                task_hint = "classification"
                score += 2
            elif n_unique > 20 and n_unique / n_rows > 0.05:
                task_hint = "regression"
                # Regression columns require at least a keyword OR last-column signal
                # to avoid treating every wide numeric column as a target.
                if keyword_match or i == len(df.columns) - 1:
                    score += 2
                # else score stays from keyword/position only, regression hint set but low score
        elif dtype == object or str(dtype) == "category":
            if 2 <= n_unique <= 20:
                task_hint = "classification"
                score += 2
        elif dtype == bool:
            task_hint = "classification"
            score += 2

        if score > 0:
            targets.append({
                "column": col,
                "score": score,
                "unique_values": int(n_unique),
                "dtype": str(dtype),
                "task_hint": task_hint,
            })

    # Sort by score descending
    targets.sort(key=lambda x: x["score"], reverse=True)
    return targets
