import csv
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from unittest import mock

from agronomy.sugarcane import evaluate_sugarcane_rules, validate_crop_type
from demo_data_generator import generate_demo_dataset
from features.engineering import FEATURE_COLUMNS, build_sensor_timeseries_rows
import model_registry
from models.anomaly import detect_sensor_anomalies
from models.classifier import train_and_evaluate_classifier
from pipeline import run_sugarcane_pipeline
from predict import predict_from_payload
from preprocessing.cleaner import calibrate_adc_to_pct, preprocess_telemetry
from preprocessing.loaders import load_csv_dataset


class TestAgriCloudSugarcaneMLPipeline(unittest.TestCase):
    def test_crop_validation_rejects_non_sugarcane(self):
        self.assertEqual(validate_crop_type("Sugarcane"), "sugarcane")
        with self.assertRaises(ValueError):
            validate_crop_type("wheat")
        with self.assertRaises(ValueError):
            validate_crop_type("rice")

    def test_csv_loading_filters_to_sugarcane_and_rejects_invalid_csv(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "mixed.csv"
            with p.open("w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(
                    f,
                    fieldnames=["timestamp", "crop_type", "data_source", "soil_1_pct", "soil_2_pct", "temperature_c", "humidity_pct", "pump_on"],
                )
                w.writeheader()
                w.writerow({"timestamp": "2026-12-06T00:00:00Z", "crop_type": "wheat", "data_source": "CSV_REAL", "soil_1_pct": 50, "soil_2_pct": 48, "temperature_c": 29, "humidity_pct": 60, "pump_on": 0})
                w.writerow({"timestamp": "2026-12-06T00:30:00Z", "crop_type": "sugarcane", "data_source": "CSV_REAL", "soil_1_pct": 52, "soil_2_pct": 49, "temperature_c": 29, "humidity_pct": 60, "pump_on": 0})
            rows, meta = load_csv_dataset(p, expected_crop="sugarcane")
            self.assertEqual(len(rows), 1)
            self.assertEqual(meta["rejectedNonSugarcaneRows"], 1)

            bad = Path(tmp) / "maize_only.csv"
            with bad.open("w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, fieldnames=["timestamp", "crop_type", "soil_1_pct"])
                w.writeheader()
                w.writerow({"timestamp": "2026-12-06T00:00:00Z", "crop_type": "maize", "soil_1_pct": 40})
            with self.assertRaises(ValueError):
                load_csv_dataset(bad, expected_crop="sugarcane")

    def test_per_sensor_calibration_requires_explicit_flag(self):
        self.assertIsNone(calibrate_adc_to_pct(2050, {"is_calibrated": False, "dry_raw": 3000, "wet_raw": 1100}))
        self.assertEqual(calibrate_adc_to_pct(2050, {"is_calibrated": True, "dry_raw": 3000, "wet_raw": 1100}), 50.0)
        self.assertEqual(calibrate_adc_to_pct(3500, {"is_calibrated": True, "dry_raw": 3000, "wet_raw": 1100}), 0.0)
        self.assertEqual(calibrate_adc_to_pct(900, {"is_calibrated": True, "dry_raw": 3000, "wet_raw": 1100}), 100.0)

    def test_cleaning_handles_duplicates_invalid_timestamps_and_outliers(self):
        rows = [
            {"timestamp": "invalid-ts", "crop_type": "sugarcane", "soil_1_pct": 50.0},
            {"timestamp": "2026-12-06T00:00:00Z", "crop_type": "sugarcane", "soil_1_pct": 140.0, "soil_2_pct": 50.0, "temperature_c": 29.0, "humidity_pct": 60.0},
            {"timestamp": "2026-12-06T00:00:00Z", "crop_type": "sugarcane", "soil_1_pct": 51.0, "soil_2_pct": 49.0, "temperature_c": 29.0, "humidity_pct": 60.0},
            {"timestamp": "2026-12-06T00:30:00Z", "crop_type": "sugarcane", "soil_1_pct": 52.0, "soil_2_pct": 49.5, "temperature_c": 95.0, "humidity_pct": None},
        ]
        cleaned, quality = preprocess_telemetry(rows)
        self.assertEqual(quality["invalidTimestampDropped"], 1)
        self.assertEqual(quality["duplicatesRemoved"], 1)
        self.assertEqual(quality["outliersFlagged"], 2)
        self.assertIsNone(cleaned[0]["soil_1_pct"])
        self.assertIsNone(cleaned[1]["temperature_c"])

    def test_feature_engineering_excludes_flow_and_rainfall(self):
        self.assertNotIn("flow_rate_lpm", FEATURE_COLUMNS)
        self.assertNotIn("rainfall_mm", FEATURE_COLUMNS)
        self.assertIn("sensor_index", FEATURE_COLUMNS)

        base = datetime(2026, 12, 6, 0, 0, tzinfo=timezone.utc)
        rows = [
            {
                "timestamp": (base + timedelta(minutes=30 * i)).isoformat(),
                "crop_type": "sugarcane",
                "crop_growth_stage": "TILLERING",
                "soil_1_pct": 60.0 - i * 0.4,
                "soil_2_pct": 55.0 - i * 0.3,
                "temperature_c": 29.0 + i * 0.1,
                "humidity_pct": None,
                "pump_on": 0,
            }
            for i in range(8)
        ]
        cleaned, _ = preprocess_telemetry(rows)
        s1_feats = build_sensor_timeseries_rows(cleaned, "soil_1_pct", sensor_index=1)
        s2_feats = build_sensor_timeseries_rows(cleaned, "soil_2_pct", sensor_index=2)
        self.assertEqual(len(s1_feats), 5)
        self.assertEqual(s1_feats[0]["sensor_index"], 1.0)
        self.assertEqual(s2_feats[0]["sensor_index"], 2.0)

    def test_demo_generation_and_dual_sensor_training(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_csv = Path(tmp) / "test_demo.csv"
            tmp_report = Path(tmp) / "test_report.json"
            generate_demo_dataset(tmp_csv, num_hours=48, interval_minutes=30, seed=7)
            rows, meta = load_csv_dataset(tmp_csv, expected_crop="sugarcane")
            self.assertEqual(meta["datasetType"], "DEMO_DATA")
            self.assertGreaterEqual(len(rows), 80)

            with (
                mock.patch.object(model_registry, "ARTIFACTS_DIR", Path(tmp) / "artifacts"),
                mock.patch.object(model_registry, "VERSIONS_DIR", Path(tmp) / "artifacts" / "versions"),
                mock.patch.object(model_registry, "HISTORY_PATH", Path(tmp) / "artifacts" / "history.json"),
            ):
                report = run_sugarcane_pipeline(rows, meta, mode="train", crop="sugarcane", artifact_path=tmp_report, force=True)
            self.assertEqual(report["status"], "TRAINED")
            self.assertEqual(report["cropType"], "sugarcane")
            self.assertEqual(report["trainedOn"], "DEMO_DATA")
            self.assertIn("SOIL_01", report["sensorForecasts"])
            self.assertIn("SOIL_02", report["sensorForecasts"])
            self.assertIn("mae", report["selectedModel"]["metrics"])
            self.assertIn("rmse", report["selectedModel"]["metrics"])
            self.assertIn("r2", report["selectedModel"]["metrics"])
            self.assertEqual(report["classification"]["status"], "NOT_TRAINED_NO_VALIDATED_LABELS")
            self.assertTrue(tmp_report.exists())

            pred = predict_from_payload(
                {
                    "cropType": "sugarcane",
                    "soilMoisture1": 48.0,
                    "soilMoisture2": 42.0,
                    "temperatureC": 32.0,
                    "humidityPercentage": None,
                    "cropGrowthStage": "TILLERING",
                    "pumpStatus": "OFF",
                },
                artifact_path=tmp_report,
            )
            self.assertEqual(pred["cropType"], "SUGARCANE")
            self.assertEqual(pred["modelStatus"], "DEMO_MODEL")
            self.assertIsNotNone(pred["predictions"]["soilMoisture1Future"])
            self.assertIsNotNone(pred["predictions"]["soilMoisture2Future"])

    def test_insufficient_data_does_not_fabricate_metrics(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_report = Path(tmp) / "test_insufficient.json"
            rows = [
                {"timestamp": "2026-12-06T00:00:00Z", "crop_type": "sugarcane", "soil_1_pct": 55.0, "soil_2_pct": 52.0, "temperature_c": 28.0, "humidity_pct": 60.0},
                {"timestamp": "2026-12-06T00:30:00Z", "crop_type": "sugarcane", "soil_1_pct": 54.5, "soil_2_pct": 51.8, "temperature_c": 28.5, "humidity_pct": 59.0},
            ]
            with (
                mock.patch.object(model_registry, "ARTIFACTS_DIR", Path(tmp) / "artifacts"),
                mock.patch.object(model_registry, "VERSIONS_DIR", Path(tmp) / "artifacts" / "versions"),
                mock.patch.object(model_registry, "HISTORY_PATH", Path(tmp) / "artifacts" / "history.json"),
            ):
                report = run_sugarcane_pipeline(
                    rows,
                    {"source": "unit-test", "datasetType": "REAL_TELEMETRY"},
                    mode="train",
                    crop="sugarcane",
                    artifact_path=tmp_report,
                )
            self.assertEqual(report["status"], "NOT_TRAINED")
            self.assertEqual(report["trainingReadiness"]["status"], "INSUFFICIENT_DATA")
            self.assertIsNone(report["selectedModel"])

    def test_anomaly_detection_distinguishes_stuck_sensor_and_spike(self):
        base = datetime(2026, 12, 6, 0, 0, tzinfo=timezone.utc)
        rows = []
        for i in range(8):
            rows.append(
                {
                    "timestamp": (base + timedelta(minutes=30 * i)).isoformat(),
                    "soil_1_raw": 2200,
                    "soil_1_pct": 50.0,
                    "pump_on": 0,
                }
            )
        rows.append(
            {
                "timestamp": (base + timedelta(minutes=30 * 8)).isoformat(),
                "soil_1_raw": 1200,
                "soil_1_pct": 85.0,  # >20% jump with pump OFF
                "pump_on": 0,
            }
        )
        res_stuck = detect_sensor_anomalies(rows[:8], sensor_key="soil_1_pct", sensor_label="SOIL_01", raw_key="soil_1_raw")
        self.assertIn("STUCK_SENSOR_VALUE", {f["type"] for f in res_stuck["flags"]})

        res_spike = detect_sensor_anomalies(rows, sensor_key="soil_1_pct", sensor_label="SOIL_01", raw_key="soil_1_raw")
        self.assertIn("SUDDEN_STEP_SPIKE", {f["type"] for f in res_spike["flags"]})

    def test_classifier_refuses_unlabeled_data(self):
        clf = train_and_evaluate_classifier([{"moisture_pct": 50.0, "irrigation_label": ""} for _ in range(50)])
        self.assertEqual(clf["status"], "NOT_TRAINED_NO_VALIDATED_LABELS")

    def test_predict_handles_missing_artifact_and_missing_inputs(self):
        out = predict_from_payload(
            {"cropType": "sugarcane", "soilMoisture1": None, "soil1Raw": 2400, "temperatureC": 33.0},
            artifact_path=Path("ml/artifacts/nonexistent_model_xyz.json"),
        )
        self.assertEqual(out["modelStatus"], "MODEL_NOT_TRAINED")
        self.assertIsNone(out["predictions"]["soilMoisture1Future"])
        self.assertEqual(out["advisoryType"], "RULE_BASED")

    def test_sugarcane_rules_require_calibration_on_raw_only(self):
        res = evaluate_sugarcane_rules(
            soil_1_pct=None,
            soil_2_pct=None,
            soil_1_raw=2100,
            soil_2_raw=2200,
            temperature_c=31.0,
            humidity_pct=None,
            crop_growth_stage="TILLERING",
        )
        self.assertEqual(res["decision"], "MONITOR_SOIL_MOISTURE")
        self.assertEqual(res["soilCondition"], "UNCALIBRATED_RAW_ONLY")
        self.assertGreaterEqual(len(res["missingInformation"]), 2)

    def test_registry_blocks_demo_overwriting_real_and_worse_rmse(self):
        with tempfile.TemporaryDirectory() as tmp:
            active = Path(tmp) / "active_model.json"
            with (
                mock.patch.object(model_registry, "ARTIFACTS_DIR", Path(tmp) / "artifacts"),
                mock.patch.object(model_registry, "VERSIONS_DIR", Path(tmp) / "artifacts" / "versions"),
                mock.patch.object(model_registry, "HISTORY_PATH", Path(tmp) / "artifacts" / "history.json"),
            ):
                real_good = {
                    "status": "TRAINED",
                    "cropType": "sugarcane",
                    "trainedOn": "REAL_TELEMETRY",
                    "trainedAt": "2026-12-06T00:00:00Z",
                    "datasetSummary": {"totalRows": 250, "features": FEATURE_COLUMNS},
                    "sensorForecasts": {"SOIL_01": {}, "SOIL_02": {}},
                    "selectedModel": {"name": "LinearRegression", "metrics": {"mae": 0.4, "rmse": 0.5, "r2": 0.96}},
                }
                reg1 = model_registry.register_training_run(dict(real_good), artifact_path=active)
                self.assertTrue(reg1["promotedToActive"])

                demo_better_rmse = {
                    **real_good,
                    "trainedOn": "DEMO_DATA",
                    "selectedModel": {"name": "LinearRegression", "metrics": {"mae": 0.05, "rmse": 0.06, "r2": 0.99}},
                }
                reg2 = model_registry.register_training_run(dict(demo_better_rmse), artifact_path=active)
                self.assertFalse(reg2["promotedToActive"])

                real_worse = {
                    **real_good,
                    "selectedModel": {"name": "DecisionTreeRegressor", "metrics": {"mae": 1.1, "rmse": 1.4, "r2": 0.85}},
                }
                reg3 = model_registry.register_training_run(dict(real_worse), artifact_path=active)
                self.assertFalse(reg3["promotedToActive"])


    def test_manzano_csv_alignment_and_training(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            csv_path = Path(tmpdir) / "manzano_sample.csv"
            start_dt = datetime(2022, 3, 9, 13, 0, tzinfo=timezone.utc)
            lines = ["t,Node_ID,Temp,Moist"]
            for i in range(60):
                dt1 = start_dt + timedelta(minutes=i * 20)
                dt3 = start_dt + timedelta(minutes=i * 20 + 7)
                m1 = 68.0 - 0.08 * i + (0.2 if i % 6 == 0 else 0.0)
                m3 = 54.0 - 0.06 * i
                t_val = 25.0 + (i % 5) * 0.4
                lines.append(f"{dt1.strftime('%d-%b-%Y %H:%M:%S')},1,{t_val:.2f},{m1:.2f}")
                lines.append(f"{dt3.strftime('%d-%b-%Y %H:%M:%S')},3,{t_val + 0.2:.2f},{m3:.2f}")
                if i < 10:
                    dt2 = start_dt + timedelta(minutes=i * 5 + 2)
                    lines.append(f"{dt2.strftime('%d-%b-%Y %H:%M:%S')},2,{t_val:.2f},45.00")
            csv_path.write_text("\n".join(lines), encoding="utf-8")

            from preprocessing.loaders import load_manzano_paraguay_csv

            rows, meta = load_manzano_paraguay_csv(csv_path)
            self.assertEqual(meta["sensor1Node"], "1")
            self.assertEqual(meta["sensor2Node"], "3")
            self.assertEqual(meta["bucketMinutes"], 20)
            report = run_sugarcane_pipeline(rows, source_meta=meta, mode="evaluate", crop="sugarcane")
            self.assertEqual(report["status"], "TRAINED")
            self.assertEqual(report["trainedOn"], "EXTERNAL_REAL_SUGARCANE")
            self.assertGreaterEqual(report["dataQuality"]["sensor1CalibratedRows"], 55)
            self.assertGreaterEqual(report["dataQuality"]["sensor2CalibratedRows"], 55)
            self.assertEqual(report["dataQuality"]["temperatureCoveragePct"], 100.0)
            self.assertGreater(report["selectedModel"]["metrics"]["r2"], 0.9)


if __name__ == "__main__":
    unittest.main()
