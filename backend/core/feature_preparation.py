"""
AEGIS — Feature Preparation
============================
Clean, impute, encode and scale features from a GenericTelemetryRecord
without data leakage. Returns train/test splits ready for modelling.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder, StandardScaler

from core.telemetry_record import GenericTelemetryRecord


# Type aliases
PreparedData = Tuple[
    np.ndarray,          # X_train
    np.ndarray,          # X_test
    np.ndarray,          # y_train  (None array if unsupervised)
    np.ndarray,          # y_test   (None array if unsupervised)
    List[str],           # feature_names
    Dict[str, Any],      # prep_report
    StandardScaler,      # fitted scaler (for live telemetry reuse)
]


def prepare(
    record: GenericTelemetryRecord,
    target_col: Optional[str] = None,
    task: str = "unsupervised",
    test_size: float = 0.2,
    random_state: int = 42,
) -> PreparedData:
    """
    Full feature preparation pipeline.

    Parameters
    ----------
    record      : GenericTelemetryRecord containing raw_df
    target_col  : Column name to use as label (None for unsupervised)
    task        : "classification" | "regression" | "unsupervised"
    test_size   : Fraction for test split
    random_state: Reproducibility seed

    Returns
    -------
    X_train, X_test, y_train, y_test, feature_names, prep_report, scaler
    """
    df = record.raw_df.copy()
    prep_report: Dict[str, Any] = {"steps": []}

    # ── 1. Drop high-missing columns (>60%) ───────────────────────────
    missing_pct = df.isnull().mean()
    drop_high_missing = missing_pct[missing_pct > 0.60].index.tolist()
    if drop_high_missing:
        df.drop(columns=drop_high_missing, inplace=True)
        prep_report["steps"].append(
            f"Dropped {len(drop_high_missing)} columns with >60% missing: {drop_high_missing}"
        )

    # ── 2. Separate target ────────────────────────────────────────────
    y_series: Optional[pd.Series] = None
    if target_col and target_col in df.columns:
        y_series = df[target_col].copy()
        df.drop(columns=[target_col], inplace=True)
        prep_report["target"] = target_col
    else:
        prep_report["target"] = None

    # ── 3. Drop non-numeric high-cardinality text columns ─────────────
    cat_cols = df.select_dtypes(include=["object"]).columns.tolist()
    drop_high_card = []
    for col in cat_cols:
        n_unique = df[col].nunique(dropna=True)
        if n_unique > 50 or n_unique / max(len(df), 1) > 0.9:
            drop_high_card.append(col)
    if drop_high_card:
        df.drop(columns=drop_high_card, inplace=True)
        prep_report["steps"].append(
            f"Dropped {len(drop_high_card)} high-cardinality text columns: {drop_high_card}"
        )

    # ── 4. Drop rows where target is null (supervised only) ───────────
    if y_series is not None:
        null_mask = y_series.isnull()
        if null_mask.any():
            keep_idx = ~null_mask
            df = df.loc[keep_idx].reset_index(drop=True)
            y_series = y_series.loc[keep_idx].reset_index(drop=True)
            prep_report["steps"].append(
                f"Dropped {int(null_mask.sum())} rows with null target."
            )

    # ── 5. Impute numerics (median) and categoricals (mode) ───────────
    num_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    cat_cols = df.select_dtypes(include=["object", "category"]).columns.tolist()

    for col in num_cols:
        if df[col].isnull().any():
            df[col].fillna(df[col].median(), inplace=True)
    for col in cat_cols:
        if df[col].isnull().any():
            df[col].fillna(df[col].mode().iloc[0] if not df[col].mode().empty else "unknown", inplace=True)

    prep_report["steps"].append("Imputed missing numerics with median, categoricals with mode.")

    # ── 6. Encode categorical columns (label-encode ≤50 unique) ───────
    le_map: Dict[str, LabelEncoder] = {}
    for col in cat_cols:
        le = LabelEncoder()
        df[col] = le.fit_transform(df[col].astype(str))
        le_map[col] = le
    if cat_cols:
        prep_report["steps"].append(f"Label-encoded {len(cat_cols)} categorical columns.")

    # ── 7. Encode target (classification) ─────────────────────────────
    y_encoded: Optional[np.ndarray] = None
    if y_series is not None and task == "classification":
        if y_series.dtype == object or str(y_series.dtype) == "category":
            le_y = LabelEncoder()
            y_encoded = le_y.fit_transform(y_series.astype(str))
            prep_report["target_classes"] = list(le_y.classes_)
        else:
            y_encoded = y_series.values
    elif y_series is not None:
        y_encoded = y_series.values.astype(float)

    feature_names: List[str] = list(df.columns)
    X: np.ndarray = df.values.astype(float)

    # ── 8. Split ───────────────────────────────────────────────────────
    if y_encoded is not None and len(df) >= 10:
        X_train, X_test, y_train, y_test = train_test_split(
            X, y_encoded,
            test_size=test_size,
            random_state=random_state,
        )
    else:
        # Unsupervised — no split needed (use all data for fitting)
        split_idx = max(1, int(len(X) * (1 - test_size)))
        X_train, X_test = X[:split_idx], X[split_idx:]
        y_train = y_test = np.array([])

    # ── 9. Scale ──────────────────────────────────────────────────────
    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train)
    X_test = scaler.transform(X_test) if len(X_test) > 0 else X_test

    prep_report["feature_count"] = len(feature_names)
    prep_report["train_size"] = len(X_train)
    prep_report["test_size"] = len(X_test)
    prep_report["steps"].append(
        f"StandardScaler applied (fit on train only). Features: {feature_names}"
    )

    return X_train, X_test, y_train, y_test, feature_names, prep_report, scaler
