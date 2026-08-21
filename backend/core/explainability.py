"""
AEGIS — Explainability
=======================
Compute feature importance scores for supervised and unsupervised models
and return a ranked list of the most influential features.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np


def explain(
    model_results: Dict[str, Any],
    feature_names: List[str],
    X_train: np.ndarray,
    X_test: np.ndarray,
    y_test: Optional[np.ndarray] = None,
    top_n: int = 15,
) -> Dict[str, Any]:
    """
    Generate feature importance / contribution explanations.

    Strategies:
    - Tree models (RF, GB): use built-in .feature_importances_
    - Linear models: use absolute coefficient values
    - Unsupervised (IsolationForest): use per-feature anomaly contribution
      (mean absolute deviation from training mean, weighted by anomaly score)
    - Fallback: permutation importance on test split

    Returns
    -------
    dict with keys:
        method, features (list of {name, importance, rank}), summary
    """
    task = model_results.get("task", "unsupervised")
    model = model_results.get("best_model_object")
    anomaly_scores = model_results.get("anomaly_scores")

    importances: Optional[np.ndarray] = None
    method = "unknown"

    # ── Tree-based feature importances ────────────────────────────────
    if hasattr(model, "feature_importances_"):
        importances = model.feature_importances_
        method = "Tree Feature Importances"

    # ── Linear model coefficients ─────────────────────────────────────
    elif hasattr(model, "coef_"):
        coef = model.coef_
        if coef.ndim > 1:
            importances = np.abs(coef).mean(axis=0)
        else:
            importances = np.abs(coef)
        method = "Linear Coefficient Magnitudes"

    # ── Unsupervised: per-feature anomaly contribution ────────────────
    elif task == "unsupervised" and anomaly_scores is not None:
        importances = _unsupervised_feature_contribution(
            X_train=X_train,
            X_all=np.vstack([X_train, X_test]) if len(X_test) > 0 else X_train,
            anomaly_scores=np.array(anomaly_scores),
        )
        method = "Per-Feature Anomaly Contribution"

    # ── Fallback: uniform importance ──────────────────────────────────
    else:
        importances = np.ones(len(feature_names)) / len(feature_names)
        method = "Uniform (fallback)"

    # Normalise to sum to 1
    if importances is not None and importances.sum() > 0:
        importances = importances / importances.sum()

    # Build ranked list
    ranked = sorted(
        zip(feature_names, importances.tolist()),
        key=lambda x: x[1],
        reverse=True,
    )[:top_n]

    feature_list = [
        {"name": name, "importance": round(imp, 5), "rank": i + 1}
        for i, (name, imp) in enumerate(ranked)
    ]

    top_feature = feature_list[0]["name"] if feature_list else "N/A"
    summary = (
        f"The most influential feature is '{top_feature}' "
        f"(importance={feature_list[0]['importance']:.4f}). "
        f"Method: {method}."
    ) if feature_list else "No features available for explanation."

    return {
        "method": method,
        "features": feature_list,
        "summary": summary,
    }


# ---------------------------------------------------------------------------
# Unsupervised feature contribution helper
# ---------------------------------------------------------------------------

def _unsupervised_feature_contribution(
    X_train: np.ndarray,
    X_all: np.ndarray,
    anomaly_scores: np.ndarray,
) -> np.ndarray:
    """
    Estimate per-feature contribution to anomalies.

    Method: for each feature, compute the weighted absolute deviation
    from the training mean, weighted by each row's anomaly score.
    Features that deviate more in anomalous rows get higher scores.
    """
    train_mean = X_train.mean(axis=0)
    deviations = np.abs(X_all - train_mean)  # shape (n_samples, n_features)

    # Weight by anomaly score (higher score = more anomalous)
    weights = anomaly_scores.reshape(-1, 1)
    weighted_dev = (deviations * weights).mean(axis=0)

    return weighted_dev
