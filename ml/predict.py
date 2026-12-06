"""
Standalone inference CLI for AgriCloud Sugarcane AI/ML Engine.

Usage:
  python ml/predict.py --input ml/sample_input.json
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ML_DIR = Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from agronomy.sugarcane import evaluate_sugarcane_rules, validate_crop_type
from features.engineering import STAGE_ENCODING
from model_registry import ACTIVE_REPORT_PATH
from models.forecasting import classify_trend
from preprocessing.cleaner import to_float


def predict_from_payload(
    payload: dict[str, Any],
    artifact_path: str | Path = ACTIVE_REPORT_PATH,
) -> dict[str, Any]:
    crop = validate_crop_type(payload.get("cropType") or "sugarcane")
    s1 = to_float(payload.get("soilMoisture1"))
    s2 = to_float(payload.get("soilMoisture2"))
    s1_raw = to_float(payload.get("soil1Raw"))
    s2_raw = to_float(payload.get("soil2Raw"))
    temp_c = to_float(payload.get("temperatureC"))
    hum_pct = to_float(payload.get("humidityPercentage"))
    stage = payload.get("cropGrowthStage") or "UNKNOWN"
    pump_on = 1.0 if str(payload.get("pumpStatus") or "").upper() == "ON" else 0.0

    rule_res = evaluate_sugarcane_rules(
        soil_1_pct=s1,
        soil_2_pct=s2,
        soil_1_raw=s1_raw,
        soil_2_raw=s2_raw,
        temperature_c=temp_c,
        humidity_pct=hum_pct,
        crop_growth_stage=stage,
    )

    art_path = Path(artifact_path)
    if not art_path.exists():
        return {
            "cropType": crop.upper(),
            "advisoryStatus": "AVAILABLE_RULE_BASED_ONLY",
            "modelStatus": "MODEL_NOT_TRAINED",
            "modelType": None,
            "advisoryType": "RULE_BASED",
            "sensorReadings": {
                "soilMoisture1": s1,
                "soilMoisture2": s2,
                "temperatureC": temp_c,
                "humidityPercentage": hum_pct,
            },
            "predictions": {
                "soilMoisture1Future": None,
                "soilMoisture2Future": None,
                "trend": "UNKNOWN",
            },
            "irrigationRecommendation": {
                "decision": rule_res["decision"],
                "reason": rule_res["reason"],
                "urgency": rule_res["urgency"],
            },
            "modelEvaluation": {"mae": None, "rmse": None, "r2": None},
            "limitations": rule_res["limitations"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    report = json.loads(art_path.read_text(encoding="utf-8"))
    if report.get("status") != "TRAINED" or not report.get("selectedModel"):
        return {
            "cropType": crop.upper(),
            "advisoryStatus": "AVAILABLE_RULE_BASED_ONLY",
            "modelStatus": report.get("status") or "NOT_TRAINED",
            "modelType": None,
            "advisoryType": "RULE_BASED",
            "sensorReadings": {
                "soilMoisture1": s1,
                "soilMoisture2": s2,
                "temperatureC": temp_c,
                "humidityPercentage": hum_pct,
            },
            "predictions": {
                "soilMoisture1Future": None,
                "soilMoisture2Future": None,
                "trend": "UNKNOWN",
            },
            "irrigationRecommendation": {
                "decision": rule_res["decision"],
                "reason": rule_res["reason"],
                "urgency": rule_res["urgency"],
            },
            "modelEvaluation": {"mae": None, "rmse": None, "r2": None},
            "limitations": report.get("limitations", []),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    selected = report["selectedModel"]
    weights = selected.get("inferenceWeights") or {}
    coefs = weights.get("coefficients") or {}
    intercept = float(weights.get("intercept", 0.0))

    def infer_one(val: float | None, prev_val: float | None, sensor_idx: int) -> float | None:
        if val is None or not coefs:
            return None
        prev = prev_val if prev_val is not None else val
        fmap = {
            "moisture_pct": val,
            "moisture_lag_1": prev,
            "moisture_delta_1": val - prev,
            "rolling_mean_3": (val + prev + prev) / 3.0,
            "rolling_trend_3": (val - prev) / 2.0,
            "temperature_c": temp_c if temp_c is not None else 28.0,
            "temp_delta_1": 0.0,
            "humidity_pct": hum_pct if hum_pct is not None else 60.0,
            "humidity_delta_1": 0.0,
            "pump_on": pump_on,
            "time_since_irrigation_hrs": float(payload.get("timeSinceIrrigationHrs") or 24.0),
            "hour_of_day": float(datetime.now(timezone.utc).hour),
            "stage_code": STAGE_ENCODING.get(str(stage).upper(), 0.0),
            "sensor_index": float(sensor_idx),
        }
        pred = intercept + sum(float(coefs.get(k, 0.0)) * v for k, v in fmap.items())
        return round(max(0.0, min(100.0, pred)), 2)

    p1 = infer_one(s1, to_float(payload.get("soilMoisture1Prev")), 1)
    p2 = infer_one(s2, to_float(payload.get("soilMoisture2Prev")), 2)

    deltas = []
    if p1 is not None and s1 is not None:
        deltas.append(p1 - s1)
    if p2 is not None and s2 is not None:
        deltas.append(p2 - s2)
    trend = classify_trend(sum(deltas) / len(deltas)) if deltas else "UNKNOWN"

    return {
        "cropType": "SUGARCANE",
        "advisoryStatus": "AVAILABLE",
        "modelStatus": "DEMO_MODEL" if report.get("trainedOn") == "DEMO_DATA" else "TRAINED",
        "modelVersion": report.get("modelVersion"),
        "modelType": selected.get("name"),
        "advisoryType": "ML_PREDICTION",
        "sensorReadings": {
            "soilMoisture1": s1,
            "soilMoisture2": s2,
            "temperatureC": temp_c,
            "humidityPercentage": hum_pct,
        },
        "predictions": {
            "soilMoisture1Future": p1,
            "soilMoisture2Future": p2,
            "trend": trend,
        },
        "irrigationRecommendation": {
            "decision": rule_res["decision"],
            "reason": rule_res["reason"],
            "urgency": rule_res["urgency"],
        },
        "modelEvaluation": selected.get("metrics") or {"mae": None, "rmse": None, "r2": None},
        "limitations": report.get("limitations", []),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="AgriCloud Sugarcane Advisory Predictor")
    parser.add_argument("--input", required=True, help="Path to JSON input sample")
    parser.add_argument("--artifact", default=str(ACTIVE_REPORT_PATH))
    args = parser.parse_args()

    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    out = predict_from_payload(payload, artifact_path=args.artifact)
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
