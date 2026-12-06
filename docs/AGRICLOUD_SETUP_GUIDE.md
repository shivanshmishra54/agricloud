# AgriCloud — Setup, Configuration & Testing Guide

## 1. Prerequisites

- **Node.js** `20.x` or `22.x` (tested on `v24.15.0` with Vercel runtime configured to `nodejs22.x`)
- **npm** `10+`
- **Python** `3.10+` (for AI/ML pipeline; includes pure-Python fallback if `scikit-learn`/`pandas` cannot run due to OS policies)
- **MongoDB** (optional for local development — free-tier MongoDB Atlas or local `mongod`; falls back automatically to `data/agricloud-local-db.json` when `MONGODB_URI` is unset)

---

## 2. Installation

```bash
# 1. Install Node.js dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
```

Edit `.env` according to your environment:

```env
AGRICLOUD_MODE=MOCK
ALLOW_MODE_SWITCH=true
MONGODB_URI=
MONGODB_DB_NAME=agricloud
DEVICE_API_KEY=
ALLOWED_ORIGINS=*
```

> **Note:** Never commit `.env` or real database/API secrets. Leave `MONGODB_URI` empty for offline local JSON storage, or set a MongoDB connection string (e.g., `mongodb://127.0.0.1:27017` or MongoDB Atlas URI) for persistent database storage.

---

## 3. Running the Application

### Development Server

```bash
npm run dev
```

Open `http://localhost:5173`.
- When `AGRICLOUD_MODE=MOCK`, the dashboard displays a **`DEMO / MOCK`** banner and seeds synthetic 3-sensor sugarcane testbed data automatically.
- Use **"+ Mock Reading"** in the header or **"Simulate Pump Pulse (DEMO)"** on **Environment & Water** to test live UI updates.
- Switch to **`LIVE MODE`** using the header toggle (or `AGRICLOUD_MODE=LIVE` in `.env`) to test ESP32 ingestion strictly with real readings.

### Production Build

```bash
npm run build
```

---

## 4. Running the AI/ML Pipeline

```bash
# Train & evaluate chronologically on explicit DEMO DATA (writes ml/artifacts/model_report.json)
npm run ml:train-demo

# Or run directly with Python against LIVE API telemetry once >= 30 calibrated readings exist:
python ml/pipeline.py --source api --api-url http://localhost:5173 --data-source LIVE
```

Optional virtual environment setup (for systems permitting `numpy`/`pandas`/`scikit-learn` C extensions):

```bash
python -m venv .venv
# On Windows PowerShell:
.\.venv\Scripts\python.exe -m pip install -r ml/requirements.txt
```

---

## 5. Testing ESP32 Telemetry Integration Locally

Send a sample live payload using `curl` (replace `test-token` with your `DEVICE_API_KEY` if set):

```bash
curl -X POST http://localhost:5173/api/telemetry \
  -H "Content-Type: application/json" \
  -H "x-device-token: test-token" \
  -d '{
    "deviceId": "AGRICLOUD_ESP32_01",
    "dataSource": "LIVE",
    "soilSensors": [
      { "sensorId": "SOIL_01", "rawValue": 1850, "moisturePercentage": null, "plotId": "PLOT_01", "depthCm": null },
      { "sensorId": "SOIL_02", "rawValue": 1920, "moisturePercentage": null, "plotId": "PLOT_02", "depthCm": null },
      { "sensorId": "SOIL_03", "rawValue": 1780, "moisturePercentage": null, "plotId": null, "depthCm": null }
    ],
    "environment": { "temperatureC": 29.4, "humidityPercentage": 62.5 },
    "waterFlow": { "pulseCount": 0, "flowRate": 0.0, "totalLitres": 0.0 },
    "pump": { "status": "OFF" }
  }'
```

---

## 6. Running Tests & Checks

```bash
# Run JavaScript/SvelteKit unit & API integration tests (Vitest)
npm run test:unit

# Run Python AI/ML pipeline tests
npm run test:ml

# Run both unit + ML test suites
npm test

# Lint AgriCloud source files
npx eslint src/routes/+layout.svelte src/routes/+page.svelte src/routes/soil src/routes/environment src/routes/advisory src/routes/analytics src/routes/alerts src/routes/settings src/lib/server src/lib/stores src/lib/utils
```
