# AgriCloud — AI & Machine Learning Pipeline

## 1. Purpose

The AgriCloud AI/ML module analyzes historical soil moisture, DHT22 environmental readings, and YF-S201 irrigation activity to predict short-term soil moisture trajectories and support irrigation advisory decisions.

---

## 2. Strict Transparency & Honesty Rules

1. **Rule-Based vs. ML Separation:**
   - **Rule-Based Advisory** (`src/lib/server/advisory.js` → `generateRuleBasedAdvisory`) evaluates current readings against configurable sugarcane thresholds and growth-stage settings. It is explicitly labeled `RULE-BASED`.
   - **ML Prediction** (`ml/pipeline.py` → `ml/artifacts/model_report.json`) uses supervised regression models trained on chronological time-series features. It is explicitly labeled `ML-PREDICTION`.
2. **Demo Data vs. Real Telemetry:**
   - Until sufficient real ESP32 readings (`>= 30` sequential calibrated observations) are collected, the pipeline can be run against synthetic **DEMO DATA** (`ml/data/demo_sugarcane_telemetry.csv`).
   - Any model trained on synthetic data sets `"trainedOn": "DEMO_DATA"` and is flagged as a **DEMO MODEL** on the dashboard.
   - No accuracy metric or water-savings percentage is ever fabricated or extrapolated without empirical data.
3. **Configurable Thresholds:**
   - Default moisture thresholds (`35%` low, `45%–75%` optimal window, `85%` high) are baseline placeholders requiring field calibration and local agronomic validation.

---

## 3. Pipeline Stages (`ml/pipeline.py`)

1. **Data Collection:** Reads from AgriCloud REST API (`GET /api/telemetry?dataSource=LIVE`), exported CSV, or synthetic `DEMO DATA`.
2. **Validation & Cleaning:** Enforces physical sensor bounds (`0–100%` moisture, `-40–80°C` temperature, `0–100%` humidity, `>= 0 L/min` flow), parses UTC timestamps, removes duplicates, and sorts chronologically.
3. **Missing Value Handling:** Drops rows lacking target moisture; imputes environmental gaps using **training-set medians only** (preventing test-set leakage).
4. **Feature Engineering:**
   - `moisture_pct`: Current calibrated soil moisture (%)
   - `moisture_lag_1`: Previous reading soil moisture (%)
   - `moisture_delta_1`: Rate of moisture change (`moisture_pct - moisture_lag_1`)
   - `temperature_c`, `humidity_pct`: DHT22 environmental drivers
   - `flow_rate_lpm`, `pump_on`: Recent irrigation indicator
   - `hour_of_day`: Diurnal evapotranspiration cycle feature
   - **Target:** `target_next_moisture_pct` (`moisture_pct` at $t + 1$)
5. **Chronological Split:** First `80%` training, final `20%` testing (`shuffle=False`).
6. **Model Comparison:**
   - `PersistenceBaseline` ($\hat{y}_{t+1} = y_t$)
   - `LinearRegression` (also exports interpretable linear coefficients for lightweight live backend inference)
   - `DecisionTreeRegressor` (`max_depth=4`)
   - `RandomForestRegressor` (`n_estimators=60, max_depth=5`)
7. **Evaluation Metrics:** `MAE`, `RMSE`, and `R²` on the held-out chronological test set.
8. **Artifact Output:** Writes `ml/artifacts/model_report.json` consumed by `GET /api/advisory` and `GET /api/dashboard`.

---

## 4. Running the Pipeline

```bash
# Train & evaluate on explicit DEMO DATA (for development before real hardware data)
.venv/Scripts/python.exe ml/pipeline.py --source demo

# Train & evaluate on real collected LIVE telemetry from the running backend
.venv/Scripts/python.exe ml/pipeline.py --source api --api-url http://localhost:5173 --data-source LIVE

# Run ML pipeline unit tests
.venv/Scripts/python.exe -m unittest ml/test_pipeline.py
```
