from __future__ import annotations

from typing import Any

from app.services.quality_rules import ARTIFACT_LABELS, DetectorFinding


def compute_segment_score(
    features: dict[str, Any],
    findings: list[DetectorFinding],
    penalties: dict[str, float],
    ml_prediction: dict[str, Any] | None = None,
    ml_enabled: bool = True,
    clean_threshold: float = 80.0,
    degraded_threshold: float = 50.0,
) -> dict[str, Any]:
    """
    Documented reliability score calculation combining calibrated detector penalties
    and optional local Random Forest classification probability.
    """
    total_penalty = sum(penalties.values())
    rule_score = max(0.0, min(100.0, 100.0 - total_penalty))

    if ml_enabled and ml_prediction is not None:
        ml_score = float(ml_prediction["ml_expected_score"])
        combined_score = 0.65 * rule_score + 0.35 * ml_score
    else:
        combined_score = rule_score

    # Physical integrity caps so ML confidence can never rescue dead/saturated leads
    flat_ratio = float(features.get("flatline_ratio", 0.0))
    clip_ratio = float(features.get("clipping_ratio", 0.0))
    if flat_ratio >= 0.45:
        combined_score = min(combined_score, 32.0)
    elif clip_ratio >= 0.20:
        combined_score = min(combined_score, 45.0)
    elif len(findings) >= 2 and total_penalty >= 45.0:
        combined_score = min(combined_score, degraded_threshold - 2.0)

    final_score = round(max(0.0, min(100.0, combined_score)), 1)

    if final_score >= clean_threshold:
        status = "Clean"
    elif final_score >= degraded_threshold:
        status = "Degraded"
    else:
        status = "Unreliable"

    if findings:
        ordered = sorted(findings, key=lambda f: f.penalty, reverse=True)
        main_finding = ARTIFACT_LABELS.get(ordered[0].artifact_type, ordered[0].artifact_type)
        if len(ordered) > 1:
            main_finding = f"{main_finding} + {ARTIFACT_LABELS.get(ordered[1].artifact_type, ordered[1].artifact_type)}"
    elif penalties.get("beat_instability", 0.0) > 0:
        main_finding = "Minor beat fluctuation"
    else:
        main_finding = "None"

    if status == "Clean":
        rejection_reason = None
    else:
        reasons = [f"{ARTIFACT_LABELS.get(f.artifact_type, f.artifact_type)} ({f.severity})" for f in findings]
        if penalties.get("beat_instability", 0.0) >= 10.0:
            reasons.append("Unstable beat morphology/intervals")
        rejection_reason = "; ".join(reasons) if reasons else f"Composite quality score {final_score}/100 below {clean_threshold:.0f}"

    return {
        "quality_score": final_score,
        "rule_score": round(rule_score, 1),
        "quality_status": status,
        "main_finding": main_finding,
        "rejection_reason": rejection_reason,
        "penalties": penalties,
        "ml_prediction": ml_prediction,
    }
