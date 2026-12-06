# AgriCloud Sugarcane AI Limitations & Responsible Use

1. **Synthetic Demo Model Is Not Agronomic Validation:**
   Models trained with `--source demo` use simulated diurnal temperature/humidity and sugarcane dry-down dynamics strictly to validate data engineering, training, evaluation, MongoDB persistence, and UI rendering. They must never be cited as field-validated accuracy metrics or used for live farm irrigation decisions.
2. **Calibration Dependency:**
   Low-cost capacitive soil moisture probes respond sensitively to soil compaction, salinity, and temperature. Without sensor-specific dry/wet ADC calibration recorded in Settings, calibrated percentage (`moisturePercentage`) remains `null`, and both rule-based and ML systems decline to fabricate `%` predictions.
3. **Unmeasured Environmental & Hydraulic Variables:**
   The current hardware prototype contains **only** 2 soil moisture sensors (`SOIL_01`, `SOIL_02`), 1 DHT22 sensor (temperature + optional humidity), and 1 relay module. Because there is no rain gauge, flow rate meter (`YF-S201`), solar pyranometer, or ET reference station, sudden wetting from rainfall or exact applied water volume (liters) cannot be observed directly.
4. **No Autonomous Irrigation Actuation:**
   AI predictions and rule-based advisories are **decision-support outputs only**. Safety policy keeps autonomous relay switching disabled when hardware confirmation is incomplete; a human operator must inspect soil condition before energizing a physical pump.
5. **Classifier Guard on Unlabeled Telemetry:**
   Without >= 40 validated irrigation outcome labels (`IRRIGATION_REQUIRED`, `MONITOR_SOIL_MOISTURE`, `IRRIGATION_NOT_CURRENTLY_REQUIRED`), Model B refuses to train on heuristic guesses and defers to transparent configurable sugarcane threshold rules.
6. **Temporal Generalization Limits:**
   Passing the initial 30-row smoke-test gate enables regression pipeline verification, but field generalization across sugarcane growth stages (`GERMINATION` through `MATURITY_RIPENING`), weather shifts, and mulched vs non-mulched soil structures requires multi-week real telemetry (`>= 200` rows spanning `>= 72` hours and multiple wetting/drying cycles).
