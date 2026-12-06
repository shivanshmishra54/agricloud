# AgriCloud Sugarcane AI/ML Model Card

## Model Overview
- **System:** AgriCloud — Sugarcane Irrigation Decision Support Engine
- **Crop Domain:** `sugarcane` exclusively (`crop_type = "sugarcane"` enforced)
- **Architecture:** Hybrid Multi-Component Engine
  - **Model A (Short-Horizon Soil Moisture Forecaster):** Compares `PersistenceBaseline`, `LinearRegression`, `DecisionTreeRegressor`, and `RandomForestRegressor` on a strictly chronological per-sensor 80/20 split, predicting next-step soil moisture (%) separately for `SOIL_01` and `SOIL_02`.
  - **Model B (Irrigation Requirement Classifier Guard):** `train_and_evaluate_classifier()` requires `>= 40` validated agronomic irrigation labels (`IRRIGATION_REQUIRED`, `MONITOR_SOIL_MOISTURE`, `IRRIGATION_NOT_CURRENTLY_REQUIRED`). When validated labels are absent, training is skipped honestly (`NOT_TRAINED_NO_VALIDATED_LABELS`).
  - **Model C (Sensor Fault & Anomaly Detector):** `detect_sensor_anomalies()` flags sensor dropouts (`SENSOR_DROPOUT`), stuck raw ADC streaks (`STUCK_SENSOR_VALUE`, `>= 6` identical samples), and non-irrigation step spikes (`SUDDEN_STEP_SPIKE`, `> 20%` jump when `pump_on != 1`).
  - **Sugarcane Agronomic Rules (`ml/agronomy/sugarcane.py` & `src/lib/server/advisory.js`):** Configurable stage-aware baselines grounded in FAO Irrigation & Drainage Paper No. 56 and ICAR-IISR Lucknow stages (`GERMINATION`, `TILLERING`, `GRAND_GROWTH`, `MATURITY_RIPENING`).

## Intended Use & Users
- **Intended Use:** Decision support and monitoring for sugarcane irrigation research prototypes using 2 soil moisture sensors, 1 DHT22 sensor, and 1 manually controlled relay module.
- **Out-of-Scope / Prohibited Use:** Autonomous unattended pump actuation; predicting soil behavior for wheat, rice, maize, or uncalibrated probes; treating `DEMO_DATA` metrics as proof of field accuracy.

## Evaluation Metrics
Forecasters are evaluated on held-out chronological test rows using:
- **MAE** (Mean Absolute Error, in moisture `%`)
- **RMSE** (Root Mean Squared Error, in moisture `%`)
- **R²** (Coefficient of Determination)

A model trained on synthetic `DEMO_DATA` reflects simulated dry-down curves only and is explicitly labeled `DEMO MODEL` in both `ml/artifacts/model_report.json` and the web UI, and is blocked from generating predictions when the application runs in `LIVE` mode.

## Versioning & Registry Governance
`ml/model_registry.py` assigns timestamped versions (`sugarcane-<trainedOn>-<UTC>`), stores version snapshots in `ml/artifacts/versions/`, logs runs to `ml/artifacts/training_history.json`, and enforces promotion guards:
1. Never promote an `INSUFFICIENT_DATA` / `NOT_TRAINED` run over an active `REAL_TELEMETRY` model.
2. Never overwrite an active `REAL_TELEMETRY` model with a `DEMO_DATA` model.
3. Never overwrite a lower-RMSE model of the same `trainedOn` tier unless `--force` is passed or the existing artifact uses an incompatible legacy schema.
