"""
AEGIS — Alert Manager
=====================
Generate prioritised alerts for significant conditions.
Includes per-type cooldown to prevent alert flooding.
"""

from __future__ import annotations

import time
from collections import defaultdict
from typing import Any, Dict, List, Optional


SEVERITY_ORDER = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}

DEFAULT_COOLDOWN = 60  # seconds between repeated alerts of the same type


class AlertManager:
    """
    Stateful alert manager with per-type cooldown.

    Usage
    -----
    manager = AlertManager()
    alerts  = manager.evaluate(model_results, live_metrics)
    """

    def __init__(self, cooldown_seconds: int = DEFAULT_COOLDOWN) -> None:
        self.cooldown = cooldown_seconds
        self._last_fired: Dict[str, float] = defaultdict(float)
        self._active_alerts: List[Dict[str, Any]] = []

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def evaluate(
        self,
        model_results: Optional[Dict[str, Any]] = None,
        live_metrics: Optional[Dict[str, float]] = None,
        diagnosis: Optional[Dict[str, Any]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Evaluate current conditions and return newly-fired alerts.
        Expired (>cooldown) existing alerts are also purged.
        """
        new_alerts: List[Dict[str, Any]] = []
        now = time.time()

        # Purge old alerts (older than cooldown * 3 = stale)
        self._active_alerts = [
            a for a in self._active_alerts
            if now - a["timestamp"] < self.cooldown * 3
        ]

        # ── Live metric thresholds ─────────────────────────────────────
        if live_metrics:
            new_alerts.extend(self._check_live(live_metrics, now))

        # ── Anomaly score alerts ───────────────────────────────────────
        if model_results and model_results.get("task") == "unsupervised":
            new_alerts.extend(self._check_anomaly(model_results, now))

        # ── Confidence alerts ──────────────────────────────────────────
        if diagnosis:
            new_alerts.extend(self._check_confidence(diagnosis, now))

        self._active_alerts.extend(new_alerts)
        self._active_alerts.sort(key=lambda a: SEVERITY_ORDER.get(a["severity"], 99))

        return new_alerts

    def get_active(self) -> List[Dict[str, Any]]:
        """Return all currently active alerts."""
        now = time.time()
        return [
            a for a in self._active_alerts
            if now - a["timestamp"] < self.cooldown * 3
        ]

    def clear(self) -> None:
        self._active_alerts.clear()
        self._last_fired.clear()

    # ------------------------------------------------------------------
    # Internal checkers
    # ------------------------------------------------------------------

    def _fire(
        self,
        alert_type: str,
        severity: str,
        title: str,
        message: str,
        now: float,
        value: Optional[float] = None,
    ) -> Optional[Dict[str, Any]]:
        """Fire an alert only if not in cooldown."""
        if now - self._last_fired[alert_type] < self.cooldown:
            return None
        self._last_fired[alert_type] = now
        return {
            "id": alert_type,
            "severity": severity,
            "title": title,
            "message": message,
            "value": value,
            "timestamp": now,
        }

    def _check_live(
        self, metrics: Dict[str, float], now: float
    ) -> List[Dict[str, Any]]:
        alerts = []
        rules = [
            # (metric_key, threshold, severity, title, message_template)
            ("cpu_percent", 90, "CRITICAL",
             "CPU Critical",
             "CPU utilisation is at {val:.1f}% — system may be unresponsive."),
            ("cpu_percent", 75, "HIGH",
             "CPU High",
             "CPU utilisation is at {val:.1f}% — investigate heavy processes."),
            ("memory_percent", 90, "CRITICAL",
             "Memory Critical",
             "Memory usage is at {val:.1f}% — OOM risk is high."),
            ("memory_percent", 75, "HIGH",
             "Memory High",
             "Memory usage is at {val:.1f}% — consider freeing resources."),
            ("disk_percent", 90, "CRITICAL",
             "Disk Critical",
             "Disk usage is at {val:.1f}% — write operations may fail soon."),
            ("disk_percent", 80, "HIGH",
             "Disk High",
             "Disk usage is at {val:.1f}% — archive or delete stale data."),
        ]

        for key, threshold, severity, title, msg_tpl in rules:
            val = metrics.get(key)
            if val is not None and val >= threshold:
                alert_type = f"live_{key}_{severity}"
                a = self._fire(
                    alert_type, severity, title,
                    msg_tpl.format(val=val), now, val
                )
                if a:
                    alerts.append(a)

        return alerts

    def _check_anomaly(
        self, model_results: Dict[str, Any], now: float
    ) -> List[Dict[str, Any]]:
        alerts = []
        scores_info = (
            model_results.get("all_scores", {}).get("Isolation Forest", {})
        )
        anomaly_rate = scores_info.get("anomaly_rate_pct", 0.0)
        mean_score = model_results.get("best_score", 0.0)

        if anomaly_rate > 20:
            a = self._fire(
                "anomaly_rate_critical", "CRITICAL",
                "Critical Anomaly Rate",
                f"{anomaly_rate:.1f}% of data points flagged as anomalous — "
                "immediate investigation required.",
                now, anomaly_rate,
            )
            if a:
                alerts.append(a)
        elif anomaly_rate > 10:
            a = self._fire(
                "anomaly_rate_high", "HIGH",
                "Elevated Anomaly Rate",
                f"{anomaly_rate:.1f}% of data points flagged as anomalous.",
                now, anomaly_rate,
            )
            if a:
                alerts.append(a)

        if mean_score > 0.7:
            a = self._fire(
                "anomaly_score_high", "HIGH",
                "High Mean Anomaly Score",
                f"Mean anomaly score is {mean_score:.3f} — "
                "significant deviation from baseline detected.",
                now, mean_score,
            )
            if a:
                alerts.append(a)

        return alerts

    def _check_confidence(
        self, diagnosis: Dict[str, Any], now: float
    ) -> List[Dict[str, Any]]:
        alerts = []
        if diagnosis.get("confidence_tier") == "LOW":
            a = self._fire(
                "low_confidence", "MEDIUM",
                "Low Analysis Confidence",
                "The current analysis has low confidence. "
                "Gather more data or improve data quality for reliable results.",
                now,
            )
            if a:
                alerts.append(a)
        return alerts


# Module-level shared instance for live monitoring
_global_manager = AlertManager()


def get_global_manager() -> AlertManager:
    return _global_manager
