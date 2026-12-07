# AgriCloud — Final Hardware-Aligned UI Redesign

## 1. Confirmed Working Hardware Scope
The active user interface is aligned strictly to the verified working prototype hardware:

| Component | Qty | Active Sensor / Device ID | Displayed Telemetry |
| :--- | :---: | :--- | :--- |
| ESP32 Controller | 1 | `AGRICLOUD_ESP32_01` | Online / Offline status, last communication timestamp |
| Soil Moisture Sensors | 2 | `SOIL_01`, `SOIL_02` | Raw ADC (`0–4095`), calibrated moisture `%` (when calibrated), timestamp |
| DHT22 Sensor | 1 | `DHT22_01` | Air temperature (`°C`), relative humidity (`%`), timestamp |
| Relay Module | Conditional | `pump.status` | `ON` / `OFF` when confirmed in telemetry; `UNKNOWN` when unavailable |

## 2. Pages Redesigned & Retained
1. **Overview Dashboard** ([+page.svelte](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/routes/+page.svelte))
   - Displays 6 KPI cards: Soil Moisture Sensor 1 (`SOIL_01`), Soil Moisture Sensor 2 (`SOIL_02`), Air Temperature (`DHT22`), Relative Humidity (`DHT22`), ESP32 Status + last telemetry timestamp, and Relay/Pump state (`UNKNOWN` if unconfirmed; zero control buttons).
   - Renders separate trend charts for `SOIL_01` & `SOIL_02` moisture, DHT22 air temperature, and DHT22 relative humidity.
2. **Soil Monitoring** ([soil/+page.svelte](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/routes/soil/+page.svelte))
   - Displays both active soil moisture sensors (`SOIL_01` and `SOIL_02`) with Raw ADC values, calibrated `%` (or pending-calibration notice), sensor status, calibration endpoints, dual-line trend chart (`Calibrated %` / `Raw ADC`), and historical soil readings table with CSV export.
3. **Environmental Monitoring** ([environment/+page.svelte](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/routes/environment/+page.svelte))
   - Displays DHT22 Air Temperature, Relative Humidity, sensor status, and two dedicated historical charts (Historical Temperature Chart and Historical Humidity Chart).
4. **Sugarcane AI Advisory** ([advisory/+page.svelte](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/routes/advisory/+page.svelte))
   - Displays `SOIL_01`, `SOIL_02`, and `DHT22` condition, sugarcane stage, rule-based advisory (`RULE-BASED ADVISORY`), ML forecasts (`ML PREDICTION` when trained), Model C probe integrity checks, Actual vs Predicted chart, and explicit transparency badges (`DEMO MODEL`, `LIVE-DATA MODEL`, `MODEL NOT TRAINED`, `INSUFFICIENT DATA`, `DATA QUALITY WARNING`).
5. **Settings & Calibration** ([settings/+page.svelte](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/routes/settings/+page.svelte))
   - Configuration for sugarcane growth stage, moisture thresholds, ESP32 offline timeout, independent dry/wet ADC calibration for both `SOIL_01` and `SOIL_02`, registered controller status, and Atlas storage status.

## 3. Unsupported Features Hidden / Removed from UI
- Removed from sidebar navigation ([+layout.svelte](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/routes/+layout.svelte)): `Crop Comparison` (`/comparison`) and `Water Management` (`/water`).
- Removed from active views: 3rd soil sensor (`SOIL_03`), water flow sensor (`FLOW_01`), water consumption totals, rainfall indicators, multi-plot comparison tables, and unimplemented pump automation toggle switches.
- Legacy API routes and database schema compatibility remain preserved in the backend without deleting historical collections.
