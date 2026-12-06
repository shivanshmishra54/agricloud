# AgriCloud Sugarcane Data Preprocessing & Feature Engineering

## 1. Hardware Alignment
Preprocessing and feature generation in `ml/preprocessing/` and `ml/features/` align strictly to the working AgriCloud hardware scope:
- **Soil Moisture Sensors:** `SOIL_01` and `SOIL_02` (raw 12-bit ESP32 ADC `0–4095` plus per-sensor calibrated moisture `%` when dry/wet calibration is verified). `SOIL_03` is excluded.
- **Environmental Sensor:** 1× DHT22 (`temperatureC` and optional `humidityPercentage`). Missing humidity is tracked explicitly rather than fabricated.
- **Actuator State:** 1× Relay (`ON` / `OFF` / `UNKNOWN`).
- **Excluded Inputs:** Zero water-flow (`flow_rate_lpm`) and zero rainfall gauge features are assumed or injected.

## 2. Domain Filtering (`ml/preprocessing/loaders.py`)
Every ingestion loader (`load_csv_dataset`, API loader, MongoDB loader, and optional external `load_manzano_paraguay_csv`) enforces:
- `validate_crop_type(crop)` (`crop_type = "sugarcane"` only; wheat, rice, maize, cotton, or unlabeled crop rows are filtered out or raise `ValueError`).
- Explicit separation of `data_source` tiers: `DEMO_DATA` (synthetic verification only) vs `REAL_TELEMETRY` / `CSV_REAL`.

## 3. Cleaning & Per-Sensor Calibration (`ml/preprocessing/cleaner.py`)
`preprocess_telemetry()` executes sequentially:
1. **Timestamp Parsing & UTC Normalization:** Drops rows with unparseable timestamps (`invalidTimestampDropped`).
2. **Deduplication:** Removes duplicate ISO-8601 timestamps (`duplicatesRemoved`) and sorts ascending chronologically.
3. **Explicit Calibration (`calibrate_adc_to_pct`):** Applies `((dry_raw - raw_value) / (dry_raw - wet_raw)) * 100.0` clamped to `[0, 100]` **only** when `is_calibrated` is true and `dry_raw != wet_raw`. Raw ADC without calibration remains `None` (`null`) for `%`.
4. **Outlier Flagging:** Flags out-of-range soil moisture (`< 0` or `> 100%`) and impossible temperature values (`outliersFlagged`) without silently inventing synthetic replacements.
5. **Readiness Assessment (`assess_training_readiness`):**
   - `SMOKE_TEST_MIN_ROWS = 30` (minimum sequential gate to avoid training on tiny fragments).
   - `PRODUCTION_RECOMMENDED_MIN_ROWS = 200` and `PRODUCTION_RECOMMENDED_MIN_HOURS = 72.0` spanning `>= 2` irrigation cycles for field readiness warnings.

## 4. Causal Time-Series Features (`ml/features/engineering.py`)
`build_sensor_timeseries_rows()` computes 14 strictly causal (backward-looking) features independently for `SOIL_01` (`sensor_index = 1`) and `SOIL_02` (`sensor_index = 2`), predicting `target_next_moisture_pct`:

| Feature | Definition |
| :--- | :--- |
| `moisture_pct` | Current calibrated soil moisture (%) for that sensor |
| `moisture_lag_1` | Previous step calibrated moisture (%) |
| `moisture_delta_1` | `moisture_pct - moisture_lag_1` |
| `rolling_mean_3` | Backward 3-step rolling mean `(m0 + m1 + m2) / 3` |
| `rolling_trend_3` | Backward 3-step slope `(m0 - m2) / 2` |
| `temperature_c` | Current DHT22 temperature (°C) |
| `temp_delta_1` | Single-step temperature delta (°C) |
| `humidity_pct` | Current DHT22 relative humidity (`%`, nullable if unavailable) |
| `humidity_delta_1` | Single-step humidity delta (`0.0` when unavailable) |
| `pump_on` | Relay status (`1.0` for `ON`, `0.0` otherwise) |
| `time_since_irrigation_hrs` | Hours elapsed since last `pump_on == 1` observation (capped `240.0`, fallback `48.0` if unobserved) |
| `hour_of_day` | UTC hour (`0–23`) |
| `stage_code` | Encoded sugarcane growth stage (`UNKNOWN=0`, `GERMINATION=1`, `TILLERING=2`, `GRAND_GROWTH=3`, `MATURITY_RIPENING=4`) |
| `sensor_index` | `1.0` (`SOIL_01`) or `2.0` (`SOIL_02`) |
