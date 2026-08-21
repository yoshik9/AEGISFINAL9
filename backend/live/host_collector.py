"""
AEGIS — Live Host Telemetry Collector
======================================
Collect local host metrics using psutil, convert them into
GenericTelemetryRecord, run through the unsupervised pipeline,
and expose results via a generator for SSE streaming.
"""

from __future__ import annotations

import json
import time
from typing import Any, Dict, Generator, Optional

import psutil

from core.alerts import get_global_manager
from core.parsers import parse_live
from core.dataset_understanding import understand
from core.feature_preparation import prepare
from core.model_selection import select_model
from core.explainability import explain
from core.diagnosis import diagnose
from core.recommendations import recommend


# ---------------------------------------------------------------------------
# Metric collection
# ---------------------------------------------------------------------------

def collect_metrics() -> Dict[str, float]:
    """Gather a snapshot of host metrics via psutil."""
    cpu = psutil.cpu_percent(interval=0.5)
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage("/")

    # Network I/O counters (delta from counters since boot — best effort)
    net = psutil.net_io_counters()

    metrics: Dict[str, float] = {
        "cpu_percent": float(cpu),
        "memory_percent": float(mem.percent),
        "memory_used_mb": round(mem.used / 1024 / 1024, 2),
        "memory_total_mb": round(mem.total / 1024 / 1024, 2),
        "disk_percent": float(disk.percent),
        "disk_used_gb": round(disk.used / 1024 / 1024 / 1024, 2),
        "disk_total_gb": round(disk.total / 1024 / 1024 / 1024, 2),
        "net_bytes_sent_mb": round(net.bytes_sent / 1024 / 1024, 2),
        "net_bytes_recv_mb": round(net.bytes_recv / 1024 / 1024, 2),
        "process_count": float(len(psutil.pids())),
    }
    return metrics


# ---------------------------------------------------------------------------
# In-memory rolling history for live anomaly detection
# ---------------------------------------------------------------------------

_history: list = []          # List of metric dicts (last N snapshots)
_HISTORY_LIMIT = 100         # Keep last 100 snapshots for anomaly context

_latest_result: Optional[Dict[str, Any]] = None  # Cached for /api/live/snapshot


def get_latest_result() -> Optional[Dict[str, Any]]:
    return _latest_result


# ---------------------------------------------------------------------------
# Live analysis: run metrics through the generic pipeline
# ---------------------------------------------------------------------------

def analyse_snapshot(metrics: Dict[str, float]) -> Dict[str, Any]:
    """
    Convert a metrics dict → GenericTelemetryRecord → run unsupervised
    pipeline → return full analysis dict.
    """
    global _history, _latest_result

    _history.append(metrics)
    if len(_history) > _HISTORY_LIMIT:
        _history = _history[-_HISTORY_LIMIT:]

    # Need at least a few samples for meaningful anomaly detection
    import pandas as pd
    import numpy as np

    df = pd.DataFrame(_history)
    record = parse_live(metrics)
    record.raw_df = df       # Use full history as the DataFrame
    record.features = list(df.columns)

    understanding = understand(record)

    # Prepare features (unsupervised — no target)
    try:
        X_train, X_test, y_train, y_test, feature_names, prep_report, scaler = prepare(
            record, target_col=None, task="unsupervised"
        )
    except Exception as e:
        return {"error": f"Feature preparation failed: {e}", "metrics": metrics}

    # Need at least 5 samples to run IsolationForest
    if len(X_train) < 5:
        return {
            "status": "collecting",
            "message": f"Collecting baseline... ({len(_history)}/5 snapshots)",
            "metrics": metrics,
        }

    # Model
    try:
        model_results = select_model("unsupervised", X_train, X_test, y_train, y_test)
    except Exception as e:
        return {"error": f"Model failed: {e}", "metrics": metrics}

    # Explainability
    expl = explain(model_results, feature_names, X_train, X_test)

    # Diagnosis
    diag = diagnose("unsupervised", model_results, understanding, expl)

    # Recommendations
    recs = recommend("unsupervised", diag, expl, feature_names)

    # Alerts
    alert_mgr = get_global_manager()
    new_alerts = alert_mgr.evaluate(
        model_results=model_results,
        live_metrics=metrics,
        diagnosis=diag,
    )
    active_alerts = alert_mgr.get_active()

    result = {
        "status": "ok",
        "metrics": metrics,
        "understanding": understanding,
        "model": {
            "name": model_results["best_model_name"],
            "score": model_results["best_score"],
            "metric": model_results["metric_name"],
            "all_scores": model_results["all_scores"],
            "anomaly_scores": model_results.get("anomaly_scores", [])[-10:],  # last 10
        },
        "explainability": expl,
        "diagnosis": diag,
        "recommendations": recs,
        "new_alerts": new_alerts,
        "active_alerts": active_alerts,
        "history_size": len(_history),
    }

    _latest_result = result
    return result


# ---------------------------------------------------------------------------
# SSE generator — yields events every INTERVAL seconds
# ---------------------------------------------------------------------------

INTERVAL = 5  # seconds between live collections


def live_stream_generator() -> Generator[str, None, None]:
    """
    Infinite generator of SSE-formatted strings.
    Yields: data: <json>\n\n
    """
    while True:
        try:
            metrics = collect_metrics()
            result = analyse_snapshot(metrics)
        except Exception as exc:
            result = {"error": str(exc)}

        payload = json.dumps(result, default=str)
        yield f"data: {payload}\n\n"
        time.sleep(INTERVAL)
