"""
AEGIS — Diagnosis
==================
Combine model/anomaly results and available evidence to produce a
confidence-based diagnosis.  Does NOT claim certainty when evidence
is insufficient.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np


# Confidence thresholds
HIGH_CONF = 0.80
MED_CONF = 0.55


def diagnose(
    task: str,
    model_results: Dict[str, Any],
    understanding: Dict[str, Any],
    explainability: Dict[str, Any],
    target_col: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Produce a structured diagnosis dict.

    Returns
    -------
    dict with keys:
        confidence_tier, confidence_score, summary, evidence, caveats
    """
    evidence: List[str] = []
    confidence_score: float = 0.0

    task_str = task
    best_model = model_results.get("best_model_name", "Unknown")
    metric = model_results.get("metric_name", "score")
    score = model_results.get("best_score", 0.0)
    top_features = [f["name"] for f in explainability.get("features", [])[:3]]

    # ── Classification evidence ────────────────────────────────────────
    if task == "classification":
        f1 = score
        confidence_score = float(f1)
        evidence.append(
            f"Best classifier: {best_model} achieved F1={f1:.4f} on the test split."
        )
        if f1 >= HIGH_CONF:
            evidence.append("Model performance is strong — predictions are reliable.")
        elif f1 >= MED_CONF:
            evidence.append(
                "Model performance is moderate — use predictions with caution."
            )
        else:
            evidence.append(
                "Model performance is weak — insufficient signal for reliable predictions."
            )
        if target_col:
            evidence.append(f"Target column analysed: '{target_col}'.")
        if top_features:
            evidence.append(
                f"Most influential features: {', '.join(top_features)}."
            )

    # ── Regression evidence ────────────────────────────────────────────
    elif task == "regression":
        rmse = score
        r2 = model_results.get("r2", 0.0)
        # Confidence: based on R² (capped at 1)
        confidence_score = max(0.0, min(1.0, float(r2)))
        evidence.append(
            f"Best regressor: {best_model} achieved RMSE={rmse:.4f}, R²={r2:.4f}."
        )
        if r2 >= 0.8:
            evidence.append("High R² — the model explains most variance in the target.")
        elif r2 >= 0.5:
            evidence.append("Moderate R² — model captures a reasonable portion of variance.")
        else:
            evidence.append("Low R² — the model struggles to explain target variance.")
        if top_features:
            evidence.append(
                f"Most predictive features: {', '.join(top_features)}."
            )

    # ── Unsupervised / anomaly evidence ───────────────────────────────
    else:
        scores_info = model_results.get("all_scores", {}).get("Isolation Forest", {})
        anomaly_rate = scores_info.get("anomaly_rate_pct", 0.0)
        mean_score = scores_info.get("mean_score", 0.0)

        # Confidence based on anomaly signal strength
        if anomaly_rate > 15:
            confidence_score = 0.85
            evidence.append(
                f"High anomaly rate detected: {anomaly_rate:.1f}% of records flagged."
            )
        elif anomaly_rate > 5:
            confidence_score = 0.65
            evidence.append(
                f"Moderate anomaly rate: {anomaly_rate:.1f}% of records flagged."
            )
        else:
            confidence_score = 0.40
            evidence.append(
                f"Low anomaly rate: {anomaly_rate:.1f}% — system appears largely normal."
            )

        evidence.append(
            f"Isolation Forest mean anomaly score: {mean_score:.4f}."
        )
        if top_features:
            evidence.append(
                f"Features contributing most to anomalies: {', '.join(top_features)}."
            )

    # ── Confidence tier ────────────────────────────────────────────────
    if confidence_score >= HIGH_CONF:
        tier = "HIGH"
        tier_note = "Evidence strongly supports the diagnosis."
    elif confidence_score >= MED_CONF:
        tier = "MEDIUM"
        tier_note = "Evidence is moderately supportive. Additional data recommended."
    else:
        tier = "LOW"
        tier_note = "Evidence is weak. Diagnosis should be treated as indicative only."

    # ── Dataset caveats ────────────────────────────────────────────────
    caveats: List[str] = []
    shape = understanding.get("shape", {})
    n_rows = shape.get("rows", 0)
    if n_rows < 100:
        caveats.append(
            f"Small dataset ({n_rows} rows). Results may not generalise well."
        )
    notes = understanding.get("notes", [])
    caveats.extend(notes)

    # ── Summary sentence ───────────────────────────────────────────────
    if task == "classification":
        summary = (
            f"AEGIS performed {task_str} analysis using {best_model}. "
            f"Confidence: {tier} ({confidence_score:.0%}). {tier_note}"
        )
    elif task == "regression":
        summary = (
            f"AEGIS performed {task_str} analysis using {best_model}. "
            f"Confidence: {tier} ({confidence_score:.0%}). {tier_note}"
        )
    else:
        anomaly_rate = (
            model_results.get("all_scores", {})
            .get("Isolation Forest", {})
            .get("anomaly_rate_pct", 0.0)
        )
        summary = (
            f"AEGIS performed anomaly detection using Isolation Forest. "
            f"{anomaly_rate:.1f}% of data points were flagged as anomalous. "
            f"Confidence: {tier} ({confidence_score:.0%}). {tier_note}"
        )

    return {
        "task": task,
        "confidence_tier": tier,
        "confidence_score": round(confidence_score, 4),
        "summary": summary,
        "evidence": evidence,
        "caveats": caveats,
    }
