"""
AgriCloud Sugarcane-Specific AI/ML Engine — Main Pipeline Orchestrator.

Supports:
  python ml/pipeline.py --mode validate --crop sugarcane --source live
  python ml/pipeline.py --mode train --crop sugarcane --source demo
  python ml/pipeline.py --mode train --crop sugarcane --source live
  python ml/pipeline.py --mode evaluate --crop sugarcane --source demo
  python ml/pipeline.py --mode report --crop sugarcane
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Ensure ml/ submodules resolve regardless of working directory
ML_DIR = Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from agronomy.sugarcane import evaluate_sugarcane_rules, validate_crop_type
from demo_data_generator import generate_demo_dataset
from features.engineering import FEATURE_COLUMNS, build_sensor_timeseries_rows
from model_registry import ACTIVE_REPORT_PATH, get_training_history, register_training_run
from models.anomaly import detect_sensor_anomalies
from models.classifier import train_and_evaluate_classifier
from models.forecasting import train_and_evaluate_forecaster
from preprocessing.cleaner import assess_training_readiness, preprocess_telemetry
from preprocessing.loaders import (
    load_csv_dataset,
    load_from_api,
    load_from_mongodb_env,
    load_manzano_paraguay_csv,
)

REPORTS_DIR = ML_DIR / "reports"


def export_research_reports(
    report: dict[str, Any],
    cleaned_rows: list[dict[str, Any]],
    reports_dir: Path = REPORTS_DIR,
) -> dict[str, str]:
    """Generate research-ready CSV and JSON reports under ml/reports/."""
    reports_dir.mkdir(parents=True, exist_ok=True)
    paths: dict[str, str] = {}

    # 1. Dataset summary report
    ds_path = reports_dir / "dataset_summary.json"
    ds_path.write_text(json.dumps(report.get("datasetSummary") or {}, indent=2), encoding="utf-8")
    paths["datasetSummary"] = str(ds_path)

    # 2. Data quality & readiness report
    dq_path = reports_dir / "data_quality_report.json"
    dq_path.write_text(
        json.dumps(
            {
                "quality": report.get("dataQuality") or {},
                "readiness": report.get("trainingReadiness") or {},
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    paths["dataQuality"] = str(dq_path)

    # 3. Sensor reading history (tail 200)
    hist_csv = reports_dir / "sensor_reading_history.csv"
    with hist_csv.open("w", newline="", encoding="utf-8") as f:
        fields = [
            "timestamp",
            "crop_type",
            "data_source",
            "soil_1_raw",
            "soil_1_pct",
            "soil_2_raw",
            "soil_2_pct",
            "temperature_c",
            "humidity_pct",
            "pump_on",
            "crop_growth_stage",
        ]
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        for r in cleaned_rows[-200:]:
            writer.writerow({k: r.get(k) for k in fields})
    paths["sensorHistoryCsv"] = str(hist_csv)

    # 4. Actual vs Predicted moisture CSV
    avp_csv = reports_dir / "actual_vs_predicted.csv"
    with avp_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["timestamp", "sensorId", "actualMoisturePct", "predictedMoisturePct", "error"],
        )
        writer.writeheader()
        for row in report.get("actualVsPredicted") or []:
            writer.writerow(row)
    paths["actualVsPredictedCsv"] = str(avp_csv)

    # 5. Regression & Classification evaluation JSON
    reg_path = reports_dir / "regression_evaluation.json"
    reg_path.write_text(
        json.dumps(
            {
                "status": report.get("status"),
                "selectedModel": report.get("selectedModel"),
                "modelsCompared": report.get("modelsCompared") or [],
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    paths["regressionEvaluation"] = str(reg_path)

    clf_path = reports_dir / "classification_evaluation.json"
    clf_path.write_text(json.dumps(report.get("classification") or {}, indent=2), encoding="utf-8")
    paths["classificationEvaluation"] = str(clf_path)

    # 6. Model comparison CSV
    cmp_csv = reports_dir / "model_comparison.csv"
    with cmp_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["name", "isBaseline", "mae", "rmse", "r2"])
        writer.writeheader()
        for m in report.get("modelsCompared") or []:
            met = m.get("metrics") or {}
            writer.writerow(
                {
                    "name": m.get("name"),
                    "isBaseline": m.get("isBaseline"),
                    "mae": met.get("mae"),
                    "rmse": met.get("rmse"),
                    "r2": met.get("r2"),
                }
            )
    paths["modelComparisonCsv"] = str(cmp_csv)

    # 7. Training history JSON
    th_path = reports_dir / "model_training_history.json"
    th_path.write_text(json.dumps(get_training_history(), indent=2), encoding="utf-8")
    paths["trainingHistory"] = str(th_path)

    # 8. Sugarcane advisory report JSON
    adv_path = reports_dir / "sugarcane_advisory_report.json"
    adv_path.write_text(
        json.dumps(
            {
                "cropType": "SUGARCANE",
                "ruleAdvisory": report.get("ruleAdvisorySample"),
                "anomalyDetection": report.get("anomalyDetection"),
                "sensorForecasts": report.get("sensorForecasts"),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    paths["advisoryReport"] = str(adv_path)

    return paths


def run_sugarcane_pipeline(
    rows: list[dict[str, Any]],
    source_meta: dict[str, Any],
    mode: str = "train",
    crop: str = "sugarcane",
    sensor_1_cal: dict[str, Any] | None = None,
    sensor_2_cal: dict[str, Any] | None = None,
    artifact_path: str | Path = ACTIVE_REPORT_PATH,
    force: bool = False,
) -> dict[str, Any]:
    """Execute validation, preprocessing, readiness check, training, evaluation, and reporting."""
    validate_crop_type(crop)
    trained_on = source_meta.get("datasetType", "REAL_TELEMETRY")

    cleaned, quality = preprocess_telemetry(rows, sensor_1_cal=sensor_1_cal, sensor_2_cal=sensor_2_cal)
    readiness = assess_training_readiness(quality, data_source=trained_on)

    # Model C: Anomaly detection on available cleaned data
    anomaly_s1 = detect_sensor_anomalies(cleaned, sensor_key="soil_1_pct", sensor_label="SOIL_01", raw_key="soil_1_raw")
    anomaly_s2 = detect_sensor_anomalies(cleaned, sensor_key="soil_2_pct", sensor_label="SOIL_02", raw_key="soil_2_raw")

    # Feature engineering per active soil sensor
    s1_features = build_sensor_timeseries_rows(cleaned, "soil_1_pct", sensor_index=1)
    s2_features = build_sensor_timeseries_rows(cleaned, "soil_2_pct", sensor_index=2)

    latest = cleaned[-1] if cleaned else None
    rule_sample = evaluate_sugarcane_rules(
        soil_1_pct=latest["soil_1_pct"] if latest else None,
        soil_2_pct=latest["soil_2_pct"] if latest else None,
        soil_1_raw=latest["soil_1_raw"] if latest else None,
        soil_2_raw=latest["soil_2_raw"] if latest else None,
        temperature_c=latest["temperature_c"] if latest else None,
        humidity_pct=latest["humidity_pct"] if latest else None,
        crop_growth_stage=latest["crop_growth_stage"] if latest else None,
    )

    if mode == "validate" or not readiness["smokeTestReady"]:
        status = "VALIDATED" if mode == "validate" and readiness["smokeTestReady"] else "INSUFFICIENT_DATA"
        report: dict[str, Any] = {
            "status": status if mode == "validate" else "NOT_TRAINED",
            "cropType": "sugarcane",
            "trainedOn": trained_on,
            "trainedAt": datetime.now(timezone.utc).isoformat(),
            "datasetManifestRef": "ml/data/dataset_manifest.csv",
            "datasetSummary": {
                "source": source_meta.get("source"),
                "rawRows": quality["rawInputRows"],
                "totalRows": len(s1_features) + len(s2_features),
                "trainRows": 0,
                "testRows": 0,
                "features": FEATURE_COLUMNS,
                "targetDefinition": "next_step_soil_moisture_pct (SOIL_01 & SOIL_02)",
            },
            "dataQuality": quality,
            "trainingReadiness": readiness,
            "modelsCompared": [],
            "selectedModel": None,
            "sensorForecasts": {},
            "latestPrediction": None,
            "classification": train_and_evaluate_classifier(s1_features + s2_features),
            "anomalyDetection": {"SOIL_01": anomaly_s1, "SOIL_02": anomaly_s2},
            "ruleAdvisorySample": rule_sample,
            "actualVsPredicted": [],
            "limitations": [
                "Insufficient calibrated real sugarcane telemetry for model training."
                if not readiness["smokeTestReady"]
                else "Validation mode completed without writing a trained model.",
                "Do not deploy or extrapolate predictions without multi-day calibrated field telemetry.",
            ],
        }
        if mode != "validate":
            reg = register_training_run(report, artifact_path=artifact_path, force=force)
            report["registry"] = reg
        report["reportsExported"] = export_research_reports(report, cleaned)
        return report

    # Train & Evaluate Model A (Forecasting) and Model B (Classification if validated labels exist)
    forecast_res = train_and_evaluate_forecaster(s1_features, s2_features)
    clf_res = train_and_evaluate_classifier(s1_features + s2_features)

    # Backward-compatible latestPrediction summary alongside per-sensor forecasts
    s1_fc = forecast_res.get("sensorForecasts", {}).get("SOIL_01")
    s2_fc = forecast_res.get("sensorForecasts", {}).get("SOIL_02")
    primary_fc = s1_fc or s2_fc

    limitations = [
        "Trained on synthetic DEMO_DATA for pipeline and UI verification only — NOT a real field sugarcane model."
        if trained_on == "DEMO_DATA"
        else "Model reflects only the sampled soil/climate conditions and calibration endpoints.",
        "No rain gauge or water-flow sensor inputs are included.",
        "30 sequential observations is only an initial smoke-test gate, not field agronomic validation.",
    ]

    report = {
        "status": forecast_res["status"],
        "engine": forecast_res.get("engine"),
        "cropType": "sugarcane",
        "trainedOn": trained_on,
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "datasetManifestRef": "ml/data/dataset_manifest.csv",
        "datasetSummary": {
            "source": source_meta.get("source"),
            "rawRows": quality["rawInputRows"],
            "totalRows": forecast_res.get("totalRows", 0),
            "trainRows": forecast_res.get("trainRows", 0),
            "testRows": forecast_res.get("testRows", 0),
            "splitDetails": forecast_res.get("splitDetails", {}),
            "timeSpanStart": cleaned[0]["timestamp"] if cleaned else None,
            "timeSpanEnd": cleaned[-1]["timestamp"] if cleaned else None,
            "features": FEATURE_COLUMNS,
            "targetDefinition": "next_step_soil_moisture_pct (SOIL_01 & SOIL_02)",
        },
        "dataQuality": quality,
        "trainingReadiness": readiness,
        "modelsCompared": forecast_res.get("modelsCompared", []),
        "selectedModel": forecast_res.get("selectedModel"),
        "sensorForecasts": forecast_res.get("sensorForecasts", {}),
        "latestPrediction": {
            "currentMoisturePct": primary_fc["currentMoisturePct"],
            "predictedNextMoisturePct": primary_fc["predictedNextMoisturePct"],
            "sourceTimestamp": primary_fc["sourceTimestamp"],
        }
        if primary_fc
        else None,
        "classification": clf_res,
        "anomalyDetection": {"SOIL_01": anomaly_s1, "SOIL_02": anomaly_s2},
        "ruleAdvisorySample": rule_sample,
        "actualVsPredicted": forecast_res.get("actualVsPredicted", []),
        "limitations": limitations,
    }

    if mode == "train":
        report["registry"] = register_training_run(report, artifact_path=artifact_path, force=force)
    report["reportsExported"] = export_research_reports(report, cleaned)
    return report


def load_source(args: argparse.Namespace) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    if args.source == "demo":
        csv_path = generate_demo_dataset(args.input)
        return load_csv_dataset(csv_path, expected_crop=args.crop)
    if args.source == "csv":
        return load_csv_dataset(args.input, expected_crop=args.crop)
    if args.source == "manzano":
        return load_manzano_paraguay_csv(args.input)
    if args.source == "mongodb":
        return load_from_mongodb_env(data_source="LIVE")
    if args.source in ("live", "mock"):
        return load_from_api(args.api_url, data_source=args.source.upper())
    raise ValueError(f"Unsupported source: {args.source}")


def push_report_to_backend(report: dict[str, Any], push_url: str, device_token: str = "") -> None:
    url = f"{push_url.rstrip('/')}/api/advisory"
    headers = {"Content-Type": "application/json"}
    if device_token:
        headers["x-device-token"] = device_token
    req = urllib.request.Request(
        url,
        data=json.dumps(report).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        print(f"Backend sync ({url}): {resp.read().decode('utf-8')}")


def main() -> None:
    parser = argparse.ArgumentParser(description="AgriCloud Sugarcane AI/ML Pipeline")
    parser.add_argument("--mode", choices=["validate", "train", "evaluate", "report"], default="train")
    parser.add_argument("--crop", default="sugarcane")
    parser.add_argument("--source", choices=["demo", "live", "mock", "csv", "manzano", "mongodb"], default="demo")
    parser.add_argument("--input", default="ml/data/demo_sugarcane_telemetry.csv")
    parser.add_argument("--api-url", default="http://localhost:5173")
    parser.add_argument("--artifact", default=str(ACTIVE_REPORT_PATH))
    parser.add_argument("--push-url", default="")
    parser.add_argument("--device-token", default="")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--s1-dry", type=float, default=None)
    parser.add_argument("--s1-wet", type=float, default=None)
    parser.add_argument("--s2-dry", type=float, default=None)
    parser.add_argument("--s2-wet", type=float, default=None)
    args = parser.parse_args()

    validate_crop_type(args.crop)

    if args.mode == "report":
        active = Path(args.artifact)
        if active.exists():
            print(active.read_text(encoding="utf-8"))
        else:
            print(json.dumps({"status": "NOT_TRAINED", "message": "No active model report found."}, indent=2))
        return

    s1_cal = (
        {"is_calibrated": True, "dry_raw": args.s1_dry, "wet_raw": args.s1_wet}
        if args.s1_dry is not None and args.s1_wet is not None
        else None
    )
    s2_cal = (
        {"is_calibrated": True, "dry_raw": args.s2_dry, "wet_raw": args.s2_wet}
        if args.s2_dry is not None and args.s2_wet is not None
        else None
    )

    rows, meta = load_source(args)
    report = run_sugarcane_pipeline(
        rows,
        source_meta=meta,
        mode=args.mode,
        crop=args.crop,
        sensor_1_cal=s1_cal,
        sensor_2_cal=s2_cal,
        artifact_path=args.artifact,
        force=args.force,
    )
    print(json.dumps(report, indent=2))

    if args.push_url:
        push_report_to_backend(report, args.push_url, args.device_token)


if __name__ == "__main__":
    main()
