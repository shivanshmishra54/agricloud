# AgriCloud — System Architecture

## 1. Overview

**AgriCloud** is an AI-powered smart irrigation monitoring and advisory platform built specifically for **sugarcane cultivation**, designed around currently available ESP32 hardware (3 soil moisture sensors, 1 DHT22 sensor, 1 YF-S201 water flow sensor, and 1 5V relay + micro submersible pump with safety interlock).

AgriCloud preserves and extends the existing repository's **SvelteKit + Tailwind CSS + Flowbite Svelte + ApexCharts + MongoDB** technology stack, avoiding unnecessary paid cloud services or paid AI APIs.

---

## 2. End-to-End Data Flow

```text
[ Field / Testbed Hardware ]
  ├── 3x Soil Moisture Sensors (ADC raw + optional calibrated %)
  ├── 1x DHT22 (Temperature °C, Humidity %)
  ├── 1x YF-S201 Water Flow Sensor (pulses, L/min, total L)
  └── 1x 5V Relay + Pump (monitored status; automation locked by default)
          │
          ▼  (Wi-Fi / HTTPS JSON POST with x-device-token)
[ SvelteKit Backend & Cloud API (/api/telemetry, /api/update) ]
  ├── Payload Validation & Device Authentication
  ├── Calibration Mapping (raw ADC -> % when calibrated; pulses -> L)
  ├── Operating Mode Enforcement (LIVE vs. MOCK separation)
  └── Alert Evaluation Engine & Irrigation Event Tracker
          │
          ▼
[ Persistent Storage Layer ]
  ├── Primary Cloud DB: MongoDB (Atlas free tier or local MongoDB)
  └── Offline/Dev Fallback: Local JSON Store (when MONGODB_URI unset/unreachable)
          │
          ├──────────────────────────────────┐
          ▼                                  ▼
[ Python AI/ML Pipeline (ml/) ]     [ Rule-Based Advisory Engine ]
  ├── Validation & Cleaning           ├── Configurable Sugarcane Thresholds
  ├── Missing Value Handling          ├── Growth-Stage Profiles
  ├── Feature Engineering             └── Mulch vs. Non-Mulch Deficit Check
  ├── Chronological Train/Test Split         │
  ├── Regression Model (LR / RF / DT)        │
  └── MAE, RMSE, R² Evaluation               │
          │                                  │
          └──────────────┬───────────────────┘
                         ▼
[ AgriCloud Web Dashboard (SvelteKit + Flowbite + ApexCharts) ]
  ├── Overview & Device Connectivity (LIVE / MOCK DEMO Banner)
  ├── Soil Monitoring (3 Configurable Sensors)
  ├── Mulch vs. Non-Mulch Plot Comparison
  ├── Environmental Monitoring (DHT22 Temp & Humidity)
  ├── Water Management & Pump Monitoring (Safety-Locked)
  ├── AI Irrigation Advisory (Transparent Rule vs. ML Separation)
  ├── Historical Analytics & CSV Export
  ├── Alerts & Notifications
  └── Settings, Calibration & Device Mapping
```

---

## 3. Technology Stack Decisions

| Component | Selected Technology | Rationale |
|---|---|---|
| **Web Framework** | SvelteKit 2 + Svelte 4 | Preserved from existing repository; unified SSR + REST API routes (`+server.js`). |
| **UI & Charts** | Tailwind CSS + Flowbite Svelte + ApexCharts | Preserved from existing repository; themed cleanly with Forest Green (`#15803D` / `#166534`) accents and charcoal typography. |
| **Database** | MongoDB (`mongodb` Node driver) + Local JSON fallback | Preserved from existing repository; free-tier MongoDB Atlas compatible for cloud, local `mongod` or file store for offline dev. |
| **AI / ML** | Python 3 (`scikit-learn`, `pandas`, `numpy`) + JSON model artifact | Open-source, free, runs locally or as a scheduled/triggered batch job without paid LLM/cloud ML APIs. |
| **IoT Transport** | HTTPS/HTTP REST JSON (`POST /api/telemetry`) | Fits SvelteKit serverless/Vercel + Node runtime directly without requiring a separate MQTT broker. |
| **Authentication** | Shared secret device token (`DEVICE_API_KEY`) + Server-side config | Simple, zero-cost device auth suitable for ESP32 HTTPS `POST` requests; never exposed to browser clients. |

---

## 4. Data Entities & Collections

Adapted cleanly to MongoDB collections (and mirrored in the local dev store):

1. **`devices`**: Registered ESP32 controllers (`deviceId`, `deviceName`, `status`, `lastSeenAt`, `firmwareVersion`, `hardwareVerified`, `automationAllowed`).
2. **`plots`**: Sugarcane cultivation units (`plotId`, `plotName`, `plotType`, `mulchingStatus` [`MULCHED` | `NON_MULCHED` | `UNASSIGNED`], `cropType`, `growthStage`).
3. **`sensors`**: Individual physical sensors (`sensorId`, `sensorType` [`SOIL_MOISTURE` | `DHT22` | `WATER_FLOW`], `deviceId`, `plotId`, `depthCm`, `calibration` `{ dryRaw, wetRaw, pulsesPerLitre, isCalibrated }`, `status`).
4. **`sensor_readings`** (plus legacy `readings` compatibility): Normalized telemetry snapshots (`readingId`, `deviceId`, `timestamp`, `dataSource` [`LIVE` | `MOCK`], `soilSensors[]`, `environment`, `waterFlow`, `pump`).
5. **`irrigation_events`**: Pump activity & water consumption sessions (`eventId`, `pumpStatus`, `startTime`, `endTime`, `waterConsumptionLitres`, `mode` [`MONITORED` | `MANUAL_SIMULATED` | `AUTO_DISABLED`], `plotId`, `dataSource`).
6. **`ai_advisories`**: Stored rule-based & ML advisories (`advisoryId`, `dataSource`, `advisoryType` [`RULE_BASED` | `ML_PREDICTION`], `soilCondition`, `predictedMoisturePct`, `recommendation`, `reason`, `modelMetrics`, `createdAt`).
7. **`alerts`**: Generated system/agronomic alerts (`alertId`, `type`, `severity`, `message`, `sensorId`, `deviceId`, `dataSource`, `acknowledged`, `createdAt`).
8. **`settings`**: System configuration singleton (`mode` [`MOCK` | `LIVE`], `pumpAutomationEnabled` [default `false`], `hardwareConfirmed` [default `false`], `thresholds`, `activeCropStage`, legacy `threshold` & `systemStatus`).

---

## 5. Operating Modes (`MOCK` vs. `LIVE`)

To enable full software testing before ESP32 hardware wiring and calibration are completed:

- **`MOCK` Mode:**
  - Activated via `AGRICLOUD_MODE=MOCK` (or UI mode switcher when `ALLOW_MODE_SWITCH=true` in development).
  - Generates explicitly tagged `dataSource: "MOCK"` synthetic telemetry (3 soil sensors across mulched/non-mulched plots, DHT22, YF-S201 flow, and simulated pump events).
  - Dashboard displays a prominent **`DEMO / MOCK MODE`** banner.
  - Mock readings are stored/queried separately from `LIVE` readings.
- **`LIVE` Mode:**
  - Activated via `AGRICLOUD_MODE=LIVE`.
  - Queries **only** `dataSource: "LIVE"` records received from real ESP32 hardware.
  - Never falls back to synthetic data when live readings are absent; displays accurate `OFFLINE` / `NO TELEMETRY` states instead.

---

## 6. Security & Pump Safety Architecture

1. **Pump Automation Lock:** `pumpAutomationEnabled` is `false` by default in both backend config and settings. The backend rejects remote auto-pump activation commands unless `hardwareConfirmed === true` has been explicitly verified and enabled by the hardware engineer.
2. **Device Authentication:** `POST /api/telemetry` validates `x-device-token` (or `Authorization: Bearer <token>`) against `DEVICE_API_KEY` when configured.
3. **Secret Isolation:** `MONGODB_URI` and `DEVICE_API_KEY` exist only in server-side `$env/dynamic/private` — never in `PUBLIC_*` variables or Svelte client bundles.
4. **CORS Policy:** Configurable via `ALLOWED_ORIGINS` environment variable instead of hardcoded wildcards when deployed to production.
