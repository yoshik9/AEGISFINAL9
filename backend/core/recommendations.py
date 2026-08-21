"""
AEGIS — Recommendations
========================
Generate practical, evidence-based recommendations using only the
telemetry features actually present in the dataset.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional


# ---------------------------------------------------------------------------
# Feature-pattern → recommendation templates
# ---------------------------------------------------------------------------
# Each entry: (keyword_set, priority, title, detail)
_FEATURE_RULES: List[tuple] = [
    # CPU
    ({"cpu", "processor", "cpu_percent", "cpu_usage"},
     "HIGH",
     "High CPU Utilisation Detected",
     "Review running processes for CPU-intensive tasks. Consider scaling compute resources "
     "or throttling background jobs."),

    # Memory / RAM
    ({"memory", "ram", "mem_percent", "memory_usage", "memory_percent"},
     "HIGH",
     "Memory Pressure Observed",
     "Monitor memory-hungry processes. Consider increasing available RAM or enabling "
     "swap if not already active."),

    # Disk
    ({"disk", "storage", "disk_usage", "disk_percent", "io"},
     "MEDIUM",
     "Disk Activity / Usage Elevated",
     "Review disk I/O patterns. Archive or delete stale data to free storage space."),

    # Network
    ({"network", "net", "bytes_sent", "bytes_recv", "bandwidth", "latency", "packet"},
     "MEDIUM",
     "Network Anomaly Patterns",
     "Inspect network traffic for unexpected spikes. Verify firewall rules and check "
     "for potential data exfiltration or misconfigured services."),

    # Temperature
    ({"temperature", "temp", "thermal", "heat"},
     "HIGH",
     "Thermal Readings Out of Normal Range",
     "Ensure adequate cooling. Check for blocked vents or failed fans. "
     "Reduce load if thermal throttling is occurring."),

    # Error / fault rates
    ({"error", "fault", "fail", "failure", "exception"},
     "HIGH",
     "Elevated Error / Fault Rate",
     "Investigate error logs for root causes. Deploy error-handling improvements "
     "and consider a rollback if recent deployments correlate with error spikes."),

    # Latency / response time
    ({"latency", "response_time", "delay", "rtt", "ping"},
     "MEDIUM",
     "High Latency Observed",
     "Profile system bottlenecks. Optimise database queries, add caching layers, "
     "or redistribute load across available nodes."),

    # Anomaly score
    ({"anomaly", "anomaly_score", "score"},
     "HIGH",
     "Anomalous Behaviour Detected",
     "Isolate flagged records and cross-reference with system logs. "
     "Investigate whether anomalies correlate with known events or deployments."),

    # Accuracy / model performance
    ({"accuracy", "precision", "recall", "f1"},
     "LOW",
     "Model Performance Metrics Available",
     "Monitor accuracy trends over time. Retrain the model if performance degrades "
     "beyond acceptable thresholds."),
]


def recommend(
    task: str,
    diagnosis: Dict[str, Any],
    explainability: Dict[str, Any],
    feature_names: List[str],
) -> List[Dict[str, Any]]:
    """
    Generate prioritised recommendations based on:
    - Features actually present in the dataset
    - Diagnosis confidence and task type
    - Top contributing features from explainability

    Returns
    -------
    List of dicts: {priority, title, detail, triggered_by}
    Sorted: CRITICAL > HIGH > MEDIUM > LOW
    """
    present_features_lower = {f.lower() for f in feature_names}
    top_features = [f["name"].lower() for f in explainability.get("features", [])[:5]]
    recommendations: List[Dict[str, Any]] = []
    seen_titles: set = set()

    def _add(priority: str, title: str, detail: str, triggered_by: str) -> None:
        if title not in seen_titles:
            seen_titles.add(title)
            recommendations.append(
                {
                    "priority": priority,
                    "title": title,
                    "detail": detail,
                    "triggered_by": triggered_by,
                }
            )

    # ── Match feature-rule templates ───────────────────────────────────
    for keywords, priority, title, detail in _FEATURE_RULES:
        # Check if any dataset feature matches any keyword
        matched_features = [
            f for f in feature_names
            if any(kw in f.lower() for kw in keywords)
        ]
        # Also check top contributing features
        top_matched = [
            f for f in top_features
            if any(kw in f for kw in keywords)
        ]

        if matched_features:
            # Escalate priority if also a top contributing feature
            eff_priority = priority
            if top_matched and priority == "MEDIUM":
                eff_priority = "HIGH"
            _add(
                eff_priority,
                title,
                detail,
                triggered_by=f"Feature(s): {', '.join(matched_features[:3])}",
            )

    # ── Task-level generic recommendations ────────────────────────────
    conf_tier = diagnosis.get("confidence_tier", "LOW")
    conf_score = diagnosis.get("confidence_score", 0.0)

    if task == "unsupervised":
        anomaly_info = diagnosis.get("evidence", [])
        if conf_tier in ("HIGH", "MEDIUM"):
            _add(
                "HIGH",
                "Investigate Flagged Anomalous Records",
                "Prioritise manual review of records with high anomaly scores. "
                "Cross-reference with operational logs and recent changes.",
                triggered_by="Anomaly detection result",
            )
        _add(
            "MEDIUM",
            "Establish a Telemetry Baseline",
            "Collect at least 7 days of normal telemetry to train a reliable anomaly baseline. "
            "Re-run AEGIS periodically to track drift.",
            triggered_by="Unsupervised task — no ground truth labels",
        )

    if task == "classification" and conf_score < 0.65:
        _add(
            "MEDIUM",
            "Improve Training Data Quality",
            "The classifier achieved low F1. Consider collecting more labelled samples, "
            "fixing label noise, or engineering additional features.",
            triggered_by=f"Low model confidence: {conf_score:.2f}",
        )

    if task == "regression" and conf_score < 0.50:
        _add(
            "MEDIUM",
            "Revisit Feature Engineering",
            "Low R² suggests the current features do not explain the target well. "
            "Add domain-relevant features or consider non-linear transformations.",
            triggered_by=f"Low R²: {conf_score:.2f}",
        )

    # ── Always add a monitoring recommendation ─────────────────────────
    _add(
        "LOW",
        "Enable Continuous Live Monitoring",
        "Use AEGIS Live Monitor to continuously track host telemetry and receive "
        "real-time alerts on anomalous behaviour.",
        triggered_by="General best practice",
    )

    # ── Sort by priority ───────────────────────────────────────────────
    priority_order = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
    recommendations.sort(key=lambda r: priority_order.get(r["priority"], 99))

    return recommendations
