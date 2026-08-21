"""
AEGIS — Model Selection
========================
Train candidate models for classification / regression / unsupervised tasks
and select the best-performing one based on appropriate metrics.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import numpy as np

# Classification
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import (
    RandomForestClassifier,
    GradientBoostingClassifier,
    RandomForestRegressor,
    GradientBoostingRegressor,
    IsolationForest,
)
from sklearn.neighbors import KNeighborsClassifier

# Regression
from sklearn.linear_model import LinearRegression, Ridge

# Metrics
from sklearn.metrics import (
    f1_score,
    accuracy_score,
    mean_squared_error,
    r2_score,
)
from sklearn.model_selection import cross_val_score


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def select_model(
    task: str,
    X_train: np.ndarray,
    X_test: np.ndarray,
    y_train: np.ndarray,
    y_test: np.ndarray,
    random_state: int = 42,
) -> Dict[str, Any]:
    """
    Train candidate models and return results for the best one.

    Returns
    -------
    dict with keys:
        task, best_model_name, best_model_object, best_score,
        metric_name, all_scores, predictions, anomaly_scores (unsupervised)
    """
    if task == "classification":
        return _run_classification(X_train, X_test, y_train, y_test, random_state)
    elif task == "regression":
        return _run_regression(X_train, X_test, y_train, y_test, random_state)
    else:
        return _run_unsupervised(X_train, X_test, random_state)


# ---------------------------------------------------------------------------
# Classification
# ---------------------------------------------------------------------------

def _run_classification(
    X_train, X_test, y_train, y_test, random_state
) -> Dict[str, Any]:
    candidates = {
        "Logistic Regression": LogisticRegression(
            max_iter=1000, random_state=random_state
        ),
        "Random Forest": RandomForestClassifier(
            n_estimators=100, random_state=random_state, n_jobs=-1
        ),
        "Gradient Boosting": GradientBoostingClassifier(
            n_estimators=100, random_state=random_state
        ),
        "K-Nearest Neighbors": KNeighborsClassifier(n_neighbors=5),
    }

    all_scores: Dict[str, Dict[str, float]] = {}
    best_name = ""
    best_score = -1.0
    best_model = None

    for name, model in candidates.items():
        try:
            model.fit(X_train, y_train)
            y_pred = model.predict(X_test)
            avg = "binary" if len(np.unique(y_train)) == 2 else "weighted"
            f1 = float(f1_score(y_test, y_pred, average=avg, zero_division=0))
            acc = float(accuracy_score(y_test, y_pred))
            all_scores[name] = {"f1": round(f1, 4), "accuracy": round(acc, 4)}
            if f1 > best_score:
                best_score = f1
                best_name = name
                best_model = model
        except Exception as exc:
            all_scores[name] = {"error": str(exc)}

    if best_model is None:
        raise RuntimeError("All classification candidates failed.")

    y_pred_best = best_model.predict(X_test)
    return {
        "task": "classification",
        "best_model_name": best_name,
        "best_model_object": best_model,
        "best_score": round(best_score, 4),
        "metric_name": "F1 Score",
        "all_scores": all_scores,
        "predictions": y_pred_best.tolist(),
        "anomaly_scores": None,
    }


# ---------------------------------------------------------------------------
# Regression
# ---------------------------------------------------------------------------

def _run_regression(
    X_train, X_test, y_train, y_test, random_state
) -> Dict[str, Any]:
    candidates = {
        "Linear Regression": LinearRegression(),
        "Ridge Regression": Ridge(alpha=1.0),
        "Random Forest": RandomForestRegressor(
            n_estimators=100, random_state=random_state, n_jobs=-1
        ),
        "Gradient Boosting": GradientBoostingRegressor(
            n_estimators=100, random_state=random_state
        ),
    }

    all_scores: Dict[str, Dict[str, float]] = {}
    best_name = ""
    best_score = float("inf")  # lower RMSE is better
    best_model = None

    for name, model in candidates.items():
        try:
            model.fit(X_train, y_train)
            y_pred = model.predict(X_test)
            rmse = float(np.sqrt(mean_squared_error(y_test, y_pred)))
            r2 = float(r2_score(y_test, y_pred))
            all_scores[name] = {"rmse": round(rmse, 4), "r2": round(r2, 4)}
            if rmse < best_score:
                best_score = rmse
                best_name = name
                best_model = model
        except Exception as exc:
            all_scores[name] = {"error": str(exc)}

    if best_model is None:
        raise RuntimeError("All regression candidates failed.")

    y_pred_best = best_model.predict(X_test)
    r2_best = float(r2_score(y_test, y_pred_best))
    return {
        "task": "regression",
        "best_model_name": best_name,
        "best_model_object": best_model,
        "best_score": round(best_score, 4),
        "metric_name": "RMSE",
        "r2": round(r2_best, 4),
        "all_scores": all_scores,
        "predictions": y_pred_best.tolist(),
        "anomaly_scores": None,
    }


# ---------------------------------------------------------------------------
# Unsupervised — Isolation Forest + Z-score baseline
# ---------------------------------------------------------------------------

def _run_unsupervised(X_train, X_test, random_state) -> Dict[str, Any]:
    iso = IsolationForest(
        n_estimators=100,
        contamination=0.1,
        random_state=random_state,
    )

    # Fit on training data, score all available data
    X_all = np.vstack([X_train, X_test]) if len(X_test) > 0 else X_train
    iso.fit(X_train)

    # decision_function: lower = more anomalous.  Negate so higher = more anomalous.
    raw_scores = -iso.decision_function(X_all)
    predictions = iso.predict(X_all)  # -1 anomaly, 1 normal

    # Normalise scores to [0, 1]
    score_min, score_max = raw_scores.min(), raw_scores.max()
    if score_max > score_min:
        norm_scores = (raw_scores - score_min) / (score_max - score_min)
    else:
        norm_scores = np.zeros_like(raw_scores)

    n_anomalies = int((predictions == -1).sum())
    anomaly_rate = round(float(n_anomalies) / len(predictions) * 100, 2)

    return {
        "task": "unsupervised",
        "best_model_name": "Isolation Forest",
        "best_model_object": iso,
        "best_score": round(float(norm_scores.mean()), 4),
        "metric_name": "Mean Anomaly Score",
        "all_scores": {
            "Isolation Forest": {
                "n_anomalies": n_anomalies,
                "anomaly_rate_pct": anomaly_rate,
                "mean_score": round(float(norm_scores.mean()), 4),
            }
        },
        "predictions": predictions.tolist(),
        "anomaly_scores": norm_scores.tolist(),
    }
