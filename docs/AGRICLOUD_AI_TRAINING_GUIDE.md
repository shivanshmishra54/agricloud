# AgriCloud AI Training Guide

## Prerequisites
- Python 3.x installed (`python ml/pipeline.py --help`).
- Pure-Python fallbacks in `ml/models/forecasting.py` execute cleanly even in environments where compiled NumPy/scikit-learn `.pyd` wheels are restricted.
- MongoDB Atlas or local AgriCloud server (`http://localhost:5173`) if syncing models to `ml_models`.

## 1. Validate Available Telemetry First
Check whether enough real `LIVE` sugarcane telemetry has accumulated before training:
```bash
python ml/pipeline.py --mode validate --crop sugarcane --source live
```
If fewer than `30` valid sequential observations exist, the pipeline outputs `INSUFFICIENT_DATA`, explains exact blockers, and generates `ml/reports/data_quality_report.json` without fabricating metrics.

## 2. Train on Synthetic Demo Data (Pipeline Verification Only)
Generates `ml/data/demo_sugarcane_telemetry.csv` (`DEMO_DATA`), trains dual-sensor sugarcane models, exports research CSV/JSON reports to `ml/reports/`, updates `ml/artifacts/model_report.json`, and optionally syncs to the running backend:
```bash
python ml/pipeline.py --mode train --crop sugarcane --source demo --push-url http://localhost:5173
```

## 3. Train on Live ESP32 Telemetry
Once calibrated `LIVE` data spans multi-day wetting and drying cycles (`>= 200` rows recommended across `>= 72` hours):
```bash
python ml/pipeline.py --mode train --crop sugarcane --source live --push-url http://localhost:5173
```
If `--source live` finds configured MongoDB credentials in environment variables (`MONGODB_URI`), it loads directly from MongoDB `sensor_readings` (`dataSource = "LIVE"`), or from `--api-url` if MongoDB is omitted.

## 4. Evaluate an Existing Model
Compare the active model and generate updated evaluation artifacts in `ml/reports/`:
```bash
python ml/evaluate.py --crop sugarcane --source demo
```

## 5. Inspect Generated Outputs
- `ml/artifacts/model_report.json`: Active promoted model summary and `LinearRegression` weights for Node.js inference.
- `ml/artifacts/training_history.json`: Append-only log of every training run and promotion decision.
- `ml/reports/model_comparison.csv`: MAE, RMSE, and R² across `PersistenceBaseline`, `LinearRegression`, `DecisionTreeRegressor`, and `RandomForestRegressor`.
- `ml/reports/actual_vs_predicted.csv`: Held-out chronological test predictions per sensor (`SOIL_01`, `SOIL_02`).
- `ml/reports/sensor_reading_history.csv`: Cleaned sequential telemetry snapshot.
