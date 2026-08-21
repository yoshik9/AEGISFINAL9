"""
AEGIS — Flask Application
==========================
Main entry point. Exposes REST API routes and serves the frontend SPA.
"""

from __future__ import annotations

import os
import json
import traceback
from pathlib import Path
from typing import Any, Dict

from flask import Flask, Response, jsonify, request, send_from_directory, stream_with_context
from flask_cors import CORS

# ── Backend imports ────────────────────────────────────────────────────────
from core.parsers import parse_file
from core.dataset_understanding import understand
from core.feature_preparation import prepare
from core.task_detection import detect_task
from core.model_selection import select_model
from core.explainability import explain
from core.diagnosis import diagnose
from core.recommendations import recommend
from core.alerts import get_global_manager
from live.host_collector import live_stream_generator, get_latest_result, collect_metrics

# ---------------------------------------------------------------------------
# App factory
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).parent
FRONTEND_DIR = BASE_DIR.parent / "frontend"

app = Flask(
    __name__,
    static_folder=str(FRONTEND_DIR),
    static_url_path="",
)
CORS(app)

# ---------------------------------------------------------------------------
# Frontend SPA — serve index.html for the root
# ---------------------------------------------------------------------------

@app.route("/")
def index():
    return send_from_directory(str(FRONTEND_DIR), "index.html")


@app.route("/<path:path>")
def static_proxy(path):
    """Serve any static file from the frontend directory."""
    target = FRONTEND_DIR / path
    if target.is_file():
        return send_from_directory(str(FRONTEND_DIR), path)
    # SPA fallback
    return send_from_directory(str(FRONTEND_DIR), "index.html")


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@app.route("/api/health")
def health():
    return jsonify({"status": "ok", "service": "AEGIS"})


# ---------------------------------------------------------------------------
# Upload & Full Pipeline
# ---------------------------------------------------------------------------

@app.route("/api/upload", methods=["POST"])
def upload():
    """
    Accepts a file upload (CSV / JSON / XLSX) and runs the full AEGIS pipeline.

    Form data:
        file  : The uploaded file
        target: (optional) Column name to force as target

    Returns full analysis JSON.
    """
    if "file" not in request.files:
        return jsonify({"error": "No file provided. Send a file under the 'file' key."}), 400

    file_obj = request.files["file"]
    filename: str = file_obj.filename or "upload"
    forced_target: str = request.form.get("target", "").strip() or None

    try:
        # ── 1. Parse ───────────────────────────────────────────────────
        record = parse_file(file_obj, filename)

        # ── 2. Dataset Understanding ───────────────────────────────────
        understanding = understand(record)

        # ── 3. Task Detection ──────────────────────────────────────────
        task, target_col, task_reason = detect_task(record, understanding)
        if forced_target and forced_target in record.features:
            # Allow user to override target
            from core.task_detection import detect_task as _dt
            # Re-run understanding with the forced target context
            target_col = forced_target
            # Re-determine task from the chosen target
            df = record.raw_df
            col = df[forced_target]
            if col.dtype == object or col.nunique() <= 20:
                task = "classification"
            else:
                task = "regression"
            task_reason = f"Task overridden by user. Target: '{forced_target}'."

        # ── 4. Feature Preparation ─────────────────────────────────────
        X_train, X_test, y_train, y_test, feature_names, prep_report, scaler = prepare(
            record, target_col=target_col, task=task
        )

        # ── 5. Model Selection ─────────────────────────────────────────
        model_results = select_model(task, X_train, X_test, y_train, y_test)

        # ── 6. Explainability ──────────────────────────────────────────
        expl = explain(model_results, feature_names, X_train, X_test, y_test)

        # ── 7. Diagnosis ───────────────────────────────────────────────
        diag = diagnose(task, model_results, understanding, expl, target_col)

        # ── 8. Recommendations ─────────────────────────────────────────
        recs = recommend(task, diag, expl, feature_names)

        # ── 9. Alerts ──────────────────────────────────────────────────
        alert_mgr = get_global_manager()
        new_alerts = alert_mgr.evaluate(
            model_results=model_results,
            diagnosis=diag,
            understanding=understanding,
            recommendations=recs,
            source="upload",
        )
        active_alerts = alert_mgr.get_active()

        # ── Build response ─────────────────────────────────────────────
        response: Dict[str, Any] = {
            "status": "success",
            "source": record.source,
            "filename": filename,
            "record": record.to_dict(),
            "understanding": understanding,
            "task": task,
            "task_target": target_col,
            "task_reason": task_reason,
            "prep_report": prep_report,
            "model": {
                "name": model_results["best_model_name"],
                "score": model_results["best_score"],
                "metric": model_results["metric_name"],
                "r2": model_results.get("r2"),
                "all_scores": model_results["all_scores"],
            },
            "explainability": expl,
            "diagnosis": diag,
            "recommendations": recs,
            "new_alerts": new_alerts,
            "active_alerts": active_alerts,
        }
        return jsonify(response)

    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception as exc:
        traceback.print_exc()
        return jsonify({"error": f"Internal error: {exc}"}), 500


# ---------------------------------------------------------------------------
# Live Monitoring — SSE stream
# ---------------------------------------------------------------------------

@app.route("/api/live/stream")
def live_stream():
    """
    Server-Sent Events endpoint streaming live host telemetry analysis
    every 5 seconds.
    """
    def generate():
        yield "retry: 5000\n\n"  # Tell client to reconnect after 5s if disconnected
        yield from live_stream_generator()

    return Response(
        stream_with_context(generate()),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@app.route("/api/live/snapshot")
def live_snapshot():
    """Return the most recent live telemetry analysis snapshot."""
    result = get_latest_result()
    if result is None:
        # Return a fresh single snapshot
        try:
            metrics = collect_metrics()
            return jsonify({"status": "ok", "metrics": metrics, "note": "Initial snapshot — streaming not yet started."})
        except Exception as exc:
            return jsonify({"error": str(exc)}), 500
    return jsonify(result)


# ---------------------------------------------------------------------------
# Alerts
# ---------------------------------------------------------------------------

@app.route("/api/alerts")
def get_alerts():
    """Return all currently active alerts."""
    alert_mgr = get_global_manager()
    return jsonify({"alerts": alert_mgr.get_active()})


@app.route("/api/alerts/clear", methods=["POST"])
def clear_alerts():
    """Clear all active alerts."""
    get_global_manager().clear()
    return jsonify({"status": "cleared"})


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"🛡️  AEGIS server starting on http://localhost:{port}")
    app.run(debug=True, port=port, threaded=True)
