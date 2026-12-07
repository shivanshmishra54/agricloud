"""
Data validation, per-sensor calibration, duplicate/outlier handling,
and training-readiness assessment for AgriCloud's 2-soil-sensor + DHT22 + relay rig.
"""

from __future__ import annotations

import math
import statistics
from datetime import datetime, timezone
from typing import Any

SMOKE_TEST_MIN_ROWS = 30
PRODUCTION_RECOMMENDED_MIN_ROWS = 200
PRODUCTION_RECOMMENDED_MIN_HOURS = 72.0


def to_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        f = float(val)
        return None if math.isnan(f) or math.isinf(f) else f
    except (TypeError, ValueError):
        return None


def parse_iso_utc(ts: Any) -> datetime | None:
    if not ts or not isinstance(ts, str):
        return None
    try:
        dt = datetime.fromisoformat(ts.strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def calibrate_adc_to_pct(
    raw_value: float | None,
    calibration: dict[str, Any] | None,
) -> float | None:
    """
    Convert raw 12-bit ADC value to moisture percentage using sensor-specific
    dry/wet reference endpoints. Never applies an assumed universal conversion.
    """
    if raw_value is None or not calibration or not calibration.get("is_calibrated"):
        return None
    dry_raw = to_float(calibration.get("dry_raw"))
    wet_raw = to_float(calibration.get("wet_raw"))
    if dry_raw is None or wet_raw is None or dry_raw == wet_raw:
        return None
    pct = ((dry_raw - raw_value) / (dry_raw - wet_raw)) * 100.0
    return round(max(0.0, min(100.0, pct)), 2)


def preprocess_telemetry(
    rows: list[dict[str, Any]],
    sensor_1_cal: dict[str, Any] | None = None,
    sensor_2_cal: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Validate, deduplicate, sort chronologically, apply explicit per-sensor calibration
    when configured, and build a complete data-quality report.
    """
    seen_ts: set[str] = set()
    duplicates_removed = 0
    invalid_ts_dropped = 0
    outliers_flagged = 0

    cleaned: list[dict[str, Any]] = []

    for r in rows:
        if str(r.get("crop_type", "")).strip().lower() != "sugarcane":
            continue

        dt = parse_iso_utc(r.get("timestamp"))
        if dt is None:
            invalid_ts_dropped += 1
            continue

        iso = dt.isoformat()
        if iso in seen_ts:
            duplicates_removed += 1
            continue
        seen_ts.add(iso)

        s1_raw = to_float(r.get("soil_1_raw"))
        s2_raw = to_float(r.get("soil_2_raw"))
        s1_pct = to_float(r.get("soil_1_pct"))
        s2_pct = to_float(r.get("soil_2_pct"))

        # Validate 12-bit ADC bounds (0..4095)
        if s1_raw is not None and not (0.0 <= s1_raw <= 4095.0):
            s1_raw = None
            outliers_flagged += 1
        if s2_raw is not None and not (0.0 <= s2_raw <= 4095.0):
            s2_raw = None
            outliers_flagged += 1

        # Apply explicit per-sensor calibration ONLY when calibrated reference points are provided
        if s1_pct is None and s1_raw is not None:
            s1_pct = calibrate_adc_to_pct(s1_raw, sensor_1_cal)
        if s2_pct is None and s2_raw is not None:
            s2_pct = calibrate_adc_to_pct(s2_raw, sensor_2_cal)

        if s1_pct is not None and not (0.0 <= s1_pct <= 100.0):
            s1_pct = None
            outliers_flagged += 1
        if s2_pct is not None and not (0.0 <= s2_pct <= 100.0):
            s2_pct = None
            outliers_flagged += 1

        temp_c = to_float(r.get("temperature_c"))
        if temp_c is not None and not (-40.0 <= temp_c <= 80.0):
            temp_c = None
            outliers_flagged += 1

        hum_pct = to_float(r.get("humidity_pct"))
        if hum_pct is not None and not (0.0 <= hum_pct <= 100.0):
            hum_pct = None
            outliers_flagged += 1

        pump_raw = to_float(r.get("pump_on"))
        pump_on = 1 if (pump_raw is not None and pump_raw >= 0.5) else (0 if pump_raw is not None else None)

        cleaned.append(
            {
                "dt": dt,
                "timestamp": iso,
                "crop_type": "sugarcane",
                "data_source": r.get("data_source") or "REAL_TELEMETRY",
                "device_id": r.get("device_id") or "AGRICLOUD_ESP32_01",
                "soil_1_raw": s1_raw,
                "soil_1_pct": s1_pct,
                "soil_1_calibrated": s1_pct is not None,
                "soil_1_plot": r.get("soil_1_plot"),
                "soil_2_raw": s2_raw,
                "soil_2_pct": s2_pct,
                "soil_2_calibrated": s2_pct is not None,
                "soil_2_plot": r.get("soil_2_plot"),
                "temperature_c": temp_c,
                "humidity_pct": hum_pct,
                "pump_on": pump_on,
                "crop_growth_stage": r.get("crop_growth_stage") or "UNKNOWN",
                "irrigation_label": r.get("irrigation_label") or "",
            }
        )

    cleaned.sort(key=lambda x: x["dt"])

    n = len(cleaned)
    s1_cal_count = sum(1 for x in cleaned if x["soil_1_pct"] is not None)
    s2_cal_count = sum(1 for x in cleaned if x["soil_2_pct"] is not None)
    temp_count = sum(1 for x in cleaned if x["temperature_c"] is not None)
    hum_count = sum(1 for x in cleaned if x["humidity_pct"] is not None)
    pump_cycles = sum(
        1
        for i in range(1, n)
        if cleaned[i - 1]["pump_on"] == 0 and cleaned[i]["pump_on"] == 1
    )

    intervals_min = [
        (cleaned[i]["dt"] - cleaned[i - 1]["dt"]).total_seconds() / 60.0
        for i in range(1, n)
    ]
    duration_hours = (
        (cleaned[-1]["dt"] - cleaned[0]["dt"]).total_seconds() / 3600.0 if n >= 2 else 0.0
    )

    quality_report = {
        "rawInputRows": len(rows),
        "validChronologicalRows": n,
        "duplicatesRemoved": duplicates_removed,
        "invalidTimestampDropped": invalid_ts_dropped,
        "outliersFlagged": outliers_flagged,
        "durationHours": round(duration_hours, 2),
        "medianSamplingMinutes": round(statistics.median(intervals_min), 2) if intervals_min else None,
        "sensor1CalibratedRows": s1_cal_count,
        "sensor2CalibratedRows": s2_cal_count,
        "sensor1CalibrationStatus": "CALIBRATED" if s1_cal_count > 0 else "UNCALIBRATED",
        "sensor2CalibrationStatus": "CALIBRATED" if s2_cal_count > 0 else "UNCALIBRATED",
        "temperatureCoveragePct": round((temp_count / n) * 100.0, 1) if n else 0.0,
        "humidityCoveragePct": round((hum_count / n) * 100.0, 1) if n else 0.0,
        "missingTemperaturePct": round(((n - temp_count) / n) * 100.0, 1) if n else 100.0,
        "missingHumidityPct": round(((n - hum_count) / n) * 100.0, 1) if n else 100.0,
        "irrigationCyclesObserved": pump_cycles,
        "validatedLabelsCount": sum(1 for x in cleaned if x["irrigation_label"]),
        "cropStagesObserved": sorted({str(x["crop_growth_stage"]) for x in cleaned}),
    }

    return cleaned, quality_report


def assess_training_readiness(
    quality: dict[str, Any],
    data_source: str,
) -> dict[str, Any]:
    """
    Phase 5 training readiness gate.
    Distinguishes smoke-test pipeline readiness (30 sequential calibrated rows)
    from genuine field-production agronomic readiness.
    """
    blockers: list[str] = []
    warnings: list[str] = []

    n_cal_1 = quality.get("sensor1CalibratedRows", 0)
    n_cal_2 = quality.get("sensor2CalibratedRows", 0)
    max_cal = max(n_cal_1, n_cal_2)
    duration_h = quality.get("durationHours", 0.0)
    cycles = quality.get("irrigationCyclesObserved", 0)
    labels_count = quality.get("validatedLabelsCount", 0)
    stages = quality.get("cropStagesObserved", [])

    if max_cal < SMOKE_TEST_MIN_ROWS:
        blockers.append(
            f"Only {max_cal} calibrated sequential observations available; at least {SMOKE_TEST_MIN_ROWS} required even for initial pipeline smoke-test."
        )
    if n_cal_1 == 0:
        warnings.append("Sensor 1 (SOIL_01) has no calibrated moisture % readings.")
    if n_cal_2 == 0:
        warnings.append("Sensor 2 (SOIL_02) has no calibrated moisture % readings.")
    if max_cal < PRODUCTION_RECOMMENDED_MIN_ROWS:
        warnings.append(
            f"Dataset has {max_cal} rows (< {PRODUCTION_RECOMMENDED_MIN_ROWS} recommended for reliable field generalization)."
        )
    if duration_h < PRODUCTION_RECOMMENDED_MIN_HOURS:
        warnings.append(
            f"Collection span is {duration_h}h (< {PRODUCTION_RECOMMENDED_MIN_HOURS}h multi-day minimum)."
        )
    if cycles < 2:
        warnings.append(
            f"Observed only {cycles} complete irrigation wetting/drying cycle(s); >= 2 cycles recommended."
        )
    if labels_count < SMOKE_TEST_MIN_ROWS:
        warnings.append(
            "No validated sugarcane irrigation target labels present; classification model training skipped (rule-based advisory active)."
        )
    if stages == ["UNKNOWN"] or len(stages) <= 1:
        warnings.append("Limited crop growth-stage coverage; model cannot generalize across sugarcane growth stages.")

    smoke_test_ready = len(blockers) == 0
    is_demo = data_source == "DEMO_DATA"
    production_ready = (
        smoke_test_ready
        and not is_demo
        and max_cal >= PRODUCTION_RECOMMENDED_MIN_ROWS
        and duration_h >= PRODUCTION_RECOMMENDED_MIN_HOURS
        and cycles >= 2
    )

    collection_plan = [
        "1. Calibrate Sensor 1 (SOIL_01) and Sensor 2 (SOIL_02) dry/wet ADC endpoints in actual soil.",
        "2. Stream ESP32 + DHT22 telemetry every 15–30 minutes across at least 3–7 days covering >= 2 wetting/drying cycles.",
        "3. Record sugarcane growth stage (Germination, Tillering, Grand Growth, Maturation) in Settings.",
        "4. Re-run `python ml/pipeline.py --mode train --crop sugarcane --source live` once real readings accumulate.",
    ]

    return {
        "smokeTestReady": smoke_test_ready,
        "productionFieldReady": production_ready,
        "status": "READY_FOR_PIPELINE" if smoke_test_ready else "INSUFFICIENT_DATA",
        "isDemoSource": is_demo,
        "blockers": blockers,
        "warnings": warnings,
        "dataCollectionPlan": collection_plan,
    }
