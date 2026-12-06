"""
Sugarcane-specific agronomic rules, FAO-56 / ICAR-IISR stage profiles,
and configurable irrigation criteria.

Important:
- Enforces crop_type == "sugarcane".
- Soil moisture percentages are configurable baselines requiring local soil
  and sensor calibration.
- Never assumes rainfall or water-flow sensor inputs.
"""

from __future__ import annotations

from typing import Any

SUPPORTED_CROP = "sugarcane"

# Reference sources:
# - FAO Irrigation & Drainage Paper No. 56 (Allen et al., 1998): Kc_ini=0.40, Kc_mid=1.25, Kc_end=0.75
# - ICAR-IISR (Lucknow) Sugarcane Irrigation Scheduling Guidelines: Germination (0-60d),
#   Formative/Tillering (60-130d, most critical), Grand Growth (130-250d), Maturation (250d+).
SUGARCANE_STAGE_PROFILES: dict[str, dict[str, Any]] = {
    "GERMINATION": {
        "label": "Germination & Sprouting (0–60 days)",
        "fao56_kc": 0.40,
        "sensitivity": "HIGH_SURFACE_MOISTURE",
        "notes": "Requires light, even moisture without waterlogging setts (ICAR-IISR).",
        "source": "FAO-56 (Kc_ini=0.40) & ICAR-IISR Lucknow",
    },
    "TILLERING": {
        "label": "Formative / Tillering Phase (60–130 days)",
        "fao56_kc": 0.85,
        "sensitivity": "CRITICAL",
        "notes": "Most moisture-sensitive stage; stress reduces tiller count & millable canes (ICAR-IISR).",
        "source": "ICAR-IISR Formative Phase & FAO-56 Development Stage",
    },
    "GRAND_GROWTH": {
        "label": "Grand Growth Phase (130–250 days)",
        "fao56_kc": 1.25,
        "sensitivity": "HIGH",
        "notes": "Peak canopy & stalk elongation demand (FAO-56 Kc_mid=1.25).",
        "source": "FAO-56 (Kc_mid=1.25) & ICAR-IISR",
    },
    "MATURITY_RIPENING": {
        "label": "Maturation & Ripening (250+ days)",
        "fao56_kc": 0.75,
        "sensitivity": "MODERATE_CONTROLLED_STRESS",
        "notes": "Reduced irrigation / controlled moisture stress prior to harvest supports sucrose accumulation.",
        "source": "FAO-56 (Kc_end=0.75) & ICAR-IISR",
    },
    "UNKNOWN": {
        "label": "Unknown Growth Stage",
        "fao56_kc": None,
        "sensitivity": "UNKNOWN",
        "notes": "Crop growth stage not configured; using baseline configurable thresholds.",
        "source": "Configurable Baseline",
    },
}

DEFAULT_CONFIGURABLE_THRESHOLDS = {
    "moisture_low_pct": 35.0,
    "moisture_optimal_min_pct": 45.0,
    "moisture_optimal_max_pct": 75.0,
    "moisture_high_pct": 85.0,
    "temp_high_c": 38.0,
    "humidity_low_pct": 30.0,
    "requires_local_calibration": True,
}


def validate_crop_type(crop_type: str | None) -> str:
    """Strictly enforce sugarcane-only domain."""
    normalized = (crop_type or "").strip().lower()
    if normalized != SUPPORTED_CROP:
        raise ValueError(
            f"Unsupported crop_type '{crop_type}'. AgriCloud AI engine supports only crop_type='sugarcane'."
        )
    return SUPPORTED_CROP


def get_stage_profile(stage: str | None) -> tuple[str, dict[str, Any]]:
    if not stage:
        return "UNKNOWN", SUGARCANE_STAGE_PROFILES["UNKNOWN"]
    key = str(stage).strip().upper()
    if key in SUGARCANE_STAGE_PROFILES:
        return key, SUGARCANE_STAGE_PROFILES[key]
    return "UNKNOWN", SUGARCANE_STAGE_PROFILES["UNKNOWN"]


def evaluate_sugarcane_rules(
    soil_1_pct: float | None,
    soil_2_pct: float | None,
    soil_1_raw: float | None,
    soil_2_raw: float | None,
    temperature_c: float | None,
    humidity_pct: float | None,
    crop_growth_stage: str | None = None,
    thresholds: dict[str, Any] | None = None,
    soil_type: str | None = None,
) -> dict[str, Any]:
    """
    Transparent, configurable sugarcane rule-based irrigation decision.
    Explicitly separate from ML predictions.
    """
    cfg = {**DEFAULT_CONFIGURABLE_THRESHOLDS, **(thresholds or {})}
    stage_key, stage_info = get_stage_profile(crop_growth_stage)

    calibrated_vals = [v for v in (soil_1_pct, soil_2_pct) if v is not None]
    raw_vals = [v for v in (soil_1_raw, soil_2_raw) if v is not None]
    missing_info: list[str] = []

    if stage_key == "UNKNOWN":
        missing_info.append("Crop growth stage is unknown (configure in Settings for stage-aware context).")
    if humidity_pct is None:
        missing_info.append("DHT22 humidity reading unavailable.")
    if soil_type is None:
        missing_info.append("Soil type/texture not configured.")
    missing_info.append("No rain gauge or flow-volume sensor connected; advice is moisture/climate-based only.")

    if not calibrated_vals and not raw_vals:
        return {
            "decision": "INSUFFICIENT_DATA",
            "soilCondition": "NO_DATA",
            "urgency": "UNKNOWN",
            "reason": "No soil moisture readings available from Sensor 1 or Sensor 2.",
            "stageContext": stage_info,
            "missingInformation": missing_info,
            "limitations": [
                "Cannot assess irrigation demand without at least one active soil sensor reading.",
                "Thresholds are configurable placeholders requiring field soil calibration.",
            ],
        }

    if not calibrated_vals:
        missing_info.insert(
            0,
            "Soil sensors are uncalibrated (raw ADC only); raw values cannot be compared as equivalent moisture %.",
        )
        return {
            "decision": "MONITOR_SOIL_MOISTURE",
            "soilCondition": "UNCALIBRATED_RAW_ONLY",
            "urgency": "LOW",
            "reason": (
                f"Only uncalibrated raw ADC readings are available (S1={soil_1_raw}, S2={soil_2_raw}). "
                f"Calibrate dry/wet reference points per sensor before relying on percentage thresholds."
            ),
            "stageContext": stage_info,
            "missingInformation": missing_info,
            "limitations": [
                "Uncalibrated raw ADC varies across individual probes and soil contact.",
            ],
        }

    avg_pct = sum(calibrated_vals) / len(calibrated_vals)
    min_pct = min(calibrated_vals)

    # Stage-aware adjustment note (maturation prefers slightly drier window per ICAR-IISR)
    low_thr = cfg["moisture_low_pct"]
    opt_min = cfg["moisture_optimal_min_pct"]
    opt_max = cfg["moisture_optimal_max_pct"]
    high_thr = cfg["moisture_high_pct"]

    if stage_key == "MATURITY_RIPENING":
        low_thr = max(25.0, low_thr - 5.0)
        opt_min = max(35.0, opt_min - 5.0)

    factors: list[str] = [f"Calibrated moisture: avg {avg_pct:.1f}% (min {min_pct:.1f}%)."]

    if min_pct < low_thr:
        decision = "IRRIGATION_REQUIRED"
        soil_condition = "DRY"
        urgency = "HIGH" if stage_key in ("TILLERING", "GRAND_GROWTH") else "MEDIUM"
        factors.append(f"Minimum moisture ({min_pct:.1f}%) fell below configured {stage_key} threshold ({low_thr:.1f}%).")
    elif avg_pct < opt_min:
        decision = "MONITOR_SOIL_MOISTURE"
        soil_condition = "SLIGHTLY_DRY"
        urgency = "MEDIUM"
        factors.append(f"Average moisture ({avg_pct:.1f}%) is below configured target window ({opt_min:.1f}%–{opt_max:.1f}%).")
    elif avg_pct <= opt_max:
        decision = "IRRIGATION_NOT_CURRENTLY_REQUIRED"
        soil_condition = "OPTIMAL"
        urgency = "LOW"
        factors.append(f"Average moisture ({avg_pct:.1f}%) is within configured window ({opt_min:.1f}%–{opt_max:.1f}%).")
    elif avg_pct <= high_thr:
        decision = "IRRIGATION_NOT_CURRENTLY_REQUIRED"
        soil_condition = "MOIST"
        urgency = "LOW"
        factors.append(f"Moisture ({avg_pct:.1f}%) is above target ceiling ({opt_max:.1f}%); hold irrigation.")
    else:
        decision = "IRRIGATION_NOT_CURRENTLY_REQUIRED"
        soil_condition = "EXCESS_MOISTURE_RISK"
        urgency = "HIGH"
        factors.append(f"Moisture ({avg_pct:.1f}%) exceeds high threshold ({high_thr:.1f}%); check drainage.")

    if temperature_c is not None and temperature_c > cfg["temp_high_c"]:
        factors.append(f"High DHT22 temperature ({temperature_c:.1f}°C) increases evaporative stress.")
    if humidity_pct is not None and humidity_pct < cfg["humidity_low_pct"]:
        factors.append(f"Low relative humidity ({humidity_pct:.1f}%) increases surface drying.")
    if stage_key == "UNKNOWN":
        factors.append("Crop growth stage is unknown; generic sugarcane baseline thresholds applied.")
    else:
        factors.append(f"Stage context: {stage_info['label']} ({stage_info['source']}).")

    return {
        "decision": decision,
        "soilCondition": soil_condition,
        "urgency": urgency,
        "reason": " ".join(factors),
        "stageContext": stage_info,
        "missingInformation": missing_info,
        "limitations": [
            "Rule-based guidance uses configurable thresholds requiring local soil-type calibration.",
            "Relay automation remains disabled; manual verification is required before irrigating.",
        ],
    }
