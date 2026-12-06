# AgriCloud AI Inference Guide

## 1. Standalone CLI Inference (`ml/predict.py`)
Run single-sample advisory inference against a JSON input file (see `ml/sample_input.json`):
```bash
python ml/predict.py --input ml/sample_input.json
```

### Example Input JSON
```json
{
  "cropType": "sugarcane",
  "soilMoisture1": 46.5,
  "soilMoisture1Prev": 47.2,
  "soilMoisture2": 33.8,
  "soilMoisture2Prev": 34.4,
  "temperatureC": 33.2,
  "humidityPercentage": 52.0,
  "cropGrowthStage": "TILLERING",
  "pumpStatus": "OFF",
  "timeSinceIrrigationHrs": 22.0
}
```

### Output Contract
Returns JSON containing:
- `cropType`: `"SUGARCANE"` (raises `ValueError` if any non-sugarcane crop is passed).
- `modelStatus`: `"DEMO_MODEL"`, `"TRAINED"`, or `"MODEL_NOT_TRAINED"`.
- `predictions`: `{ soilMoisture1Future, soilMoisture2Future, trend }`.
- `irrigationRecommendation`: `{ decision, reason, urgency }` from transparent sugarcane rules.
- `modelEvaluation`: `{ mae, rmse, r2 }` (null if not trained).
- `limitations`: explicit caveats on calibration, demo data, and hardware scope.

## 2. Backend Node.js Inference (`src/lib/server/advisory.js`)
The SvelteKit backend routes (`/api/advisory` and `/api/dashboard`) run:
1. `generateRuleBasedAdvisory({ latestReading, plots, settings })`
   - Filters `soilSensors` strictly to `SOIL_01` and `SOIL_02`.
   - Applies configured sugarcane growth stage and threshold settings.
   - Reports missing information (e.g., missing DHT22 humidity or uncalibrated raw ADC).
2. `getMlAdvisory({ latestReading, previousReading, readings, activeMode, settings })`
   - Reads the active report from MongoDB (`ml_models` `_id: "latest"`) or falls back to `ml/artifacts/model_report.json`.
   - Verifies `status === "TRAINED"`, `cropType === "sugarcane"`, and `sensor_index` weight compatibility.
   - **LIVE Mode Safety:** If `activeMode === "LIVE"` and `report.trainedOn === "DEMO_DATA"`, suppresses synthetic forecasts (`soilMoisture1Future: null`, `soilMoisture2Future: null`) and returns `MODEL_NOT_TRAINED` until trained on `REAL_TELEMETRY`.
   - Otherwise computes the 14-feature causal vector independently for `SOIL_01` (`sensor_index = 1`) and `SOIL_02` (`sensor_index = 2`) and evaluates Model C live fault/anomaly checks.
