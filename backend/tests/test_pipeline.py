"""
AEGIS Tests — Full Pipeline (all 3 task types)
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))

import numpy as np
import pandas as pd
import pytest

from core.telemetry_record import GenericTelemetryRecord
from core.dataset_understanding import understand
from core.feature_preparation import prepare
from core.task_detection import detect_task
from core.model_selection import select_model
from core.explainability import explain
from core.diagnosis import diagnose
from core.recommendations import recommend
from core.alerts import AlertManager


# ── Fixtures ────────────────────────────────────────────────────────────────

def _make_classification_record() -> GenericTelemetryRecord:
    """Iris-like dataset with a clear categorical target."""
    np.random.seed(42)
    n = 120
    df = pd.DataFrame({
        "petal_length": np.random.uniform(1, 7, n),
        "petal_width": np.random.uniform(0.1, 2.5, n),
        "sepal_length": np.random.uniform(4, 8, n),
        "sepal_width": np.random.uniform(2, 4.5, n),
        "species": np.random.choice(["setosa", "versicolor", "virginica"], n),
    })
    return GenericTelemetryRecord.from_dataframe(df, source="csv")


def _make_regression_record() -> GenericTelemetryRecord:
    """Simple housing-like dataset with continuous target."""
    np.random.seed(0)
    n = 150
    size = np.random.uniform(500, 3000, n)
    rooms = np.random.randint(1, 8, n)
    # 'target' column name gets +3 score from keyword and is last column (+1)
    df = pd.DataFrame({
        "size_sqft": size,
        "num_rooms": rooms.astype(float),
        "build_year": np.random.uniform(1970, 2023, n),
        "target": size * 100 + rooms * 5000 + np.random.normal(0, 10000, n),
    })
    return GenericTelemetryRecord.from_dataframe(df, source="csv")


def _make_unsupervised_record() -> GenericTelemetryRecord:
    """
    Metric data with no labels.
    All columns are purely numeric metrics with no keyword that matches a
    target heuristic — so task_detection must fall back to unsupervised.
    """
    np.random.seed(7)
    n = 100
    df = pd.DataFrame({
        "sensor_a": np.clip(np.random.normal(40, 15, n), 0, 100),
        "sensor_b": np.clip(np.random.normal(60, 10, n), 0, 100),
        "sensor_c": np.clip(np.random.normal(50, 5, n), 0, 100),
        "sensor_d": np.random.exponential(1000, n),
    })
    return GenericTelemetryRecord.from_dataframe(df, source="csv")


# ── Classification ──────────────────────────────────────────────────────────

class TestClassificationPipeline:
    def test_task_detection(self):
        record = _make_classification_record()
        und = understand(record)
        task, target, reason = detect_task(record, und)
        assert task == "classification"
        assert target == "species"

    def test_feature_preparation(self):
        record = _make_classification_record()
        und = understand(record)
        _, target, _ = detect_task(record, und)
        X_tr, X_te, y_tr, y_te, feat_names, prep_rep, scaler = prepare(
            record, target_col=target, task="classification"
        )
        assert X_tr.shape[1] == len(feat_names)
        assert len(y_tr) > 0

    def test_model_selection(self):
        record = _make_classification_record()
        und = understand(record)
        _, target, _ = detect_task(record, und)
        X_tr, X_te, y_tr, y_te, feat_names, _, scaler = prepare(
            record, target_col=target, task="classification"
        )
        results = select_model("classification", X_tr, X_te, y_tr, y_te)
        assert results["task"] == "classification"
        assert results["best_score"] >= 0.0
        assert len(results["all_scores"]) >= 2

    def test_full_pipeline(self):
        record = _make_classification_record()
        und = understand(record)
        task, target, _ = detect_task(record, und)
        X_tr, X_te, y_tr, y_te, feat_names, _, scaler = prepare(
            record, target_col=target, task=task
        )
        model_res = select_model(task, X_tr, X_te, y_tr, y_te)
        expl = explain(model_res, feat_names, X_tr, X_te, y_te)
        diag = diagnose(task, model_res, und, expl, target)
        recs = recommend(task, diag, expl, feat_names)

        assert "confidence_tier" in diag
        assert len(recs) >= 1
        assert expl["features"][0]["rank"] == 1


# ── Regression ──────────────────────────────────────────────────────────────

class TestRegressionPipeline:
    def test_task_detection(self):
        record = _make_regression_record()
        und = understand(record)
        task, target, _ = detect_task(record, und)
        assert task == "regression"
        assert target == "target"

    def test_model_selection(self):
        record = _make_regression_record()
        und = understand(record)
        task, target, _ = detect_task(record, und)
        X_tr, X_te, y_tr, y_te, feat_names, _, _ = prepare(
            record, target_col=target, task=task
        )
        results = select_model(task, X_tr, X_te, y_tr, y_te)
        assert results["task"] == "regression"
        assert "r2" in results

    def test_full_pipeline(self):
        record = _make_regression_record()
        und = understand(record)
        task, target, _ = detect_task(record, und)
        X_tr, X_te, y_tr, y_te, feat_names, _, _ = prepare(
            record, target_col=target, task=task
        )
        model_res = select_model(task, X_tr, X_te, y_tr, y_te)
        expl = explain(model_res, feat_names, X_tr, X_te, y_te)
        diag = diagnose(task, model_res, und, expl, target)
        recs = recommend(task, diag, expl, feat_names)
        assert diag["task"] == "regression"
        assert len(recs) >= 1


# ── Unsupervised ─────────────────────────────────────────────────────────────

class TestUnsupervisedPipeline:
    def test_task_detection_no_labels(self):
        record = _make_unsupervised_record()
        und = understand(record)
        task, target, _ = detect_task(record, und)
        assert task == "unsupervised"
        assert target is None

    def test_model_selection(self):
        record = _make_unsupervised_record()
        und = understand(record)
        task, target, _ = detect_task(record, und)
        X_tr, X_te, y_tr, y_te, feat_names, _, _ = prepare(
            record, target_col=None, task="unsupervised"
        )
        results = select_model("unsupervised", X_tr, X_te, y_tr, y_te)
        assert results["task"] == "unsupervised"
        assert results["anomaly_scores"] is not None

    def test_alerts(self):
        mgr = AlertManager(cooldown_seconds=0)
        model_res = {
            "task": "unsupervised",
            "best_score": 0.8,
            "metric_name": "Mean Anomaly Score",
            "all_scores": {
                "Isolation Forest": {
                    "n_anomalies": 25,
                    "anomaly_rate_pct": 25.0,
                    "mean_score": 0.8,
                }
            },
        }
        new_alerts = mgr.evaluate(model_results=model_res)
        assert len(new_alerts) > 0
        assert any(a["severity"] in ("CRITICAL", "HIGH") for a in new_alerts)
