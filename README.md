# AgriCloud — AI-Powered Smart Irrigation Advisory System for Sugarcane

**AgriCloud** is a full-stack IoT, cloud, and AI/ML smart irrigation platform designed for sugarcane cultivation, evolved from `smartwateringsystem`.

It supports our current hardware testbed (**1× ESP32 NodeMCU CP2102**, **3× Soil Moisture Sensors**, **1× DHT22**, **1× YF-S201 Water Flow Sensor**, and **1× 5V Relay + Micro Submersible Pump** with safety automation locks), provides independent **MOCK (DEMO)** and **LIVE** operating modes, compares **mulched vs. non-mulched** plots, and runs a transparent **Rule-Based + ML** irrigation advisory pipeline.

---

## Key Capabilities

- **Multi-Sensor Telemetry Ingestion (`POST /api/telemetry`):** Configurable soil sensor array (currently 3 sensors), DHT22 temperature/humidity, YF-S201 pulse/flow/volume tracking, device token auth, and raw ADC storage independent of calibration.
- **Cloud & Offline Persistence:** Reuses MongoDB (`src/lib/server/mongodb.js`) for cloud storage with automatic local JSON fallback (`data/agricloud-local-db.json`) when `MONGODB_URI` is not configured.
- **Strict `MOCK` vs. `LIVE` Isolation:** Clearly displays `DEMO / MOCK` or `LIVE MODE` in the dashboard header and never substitutes fake readings in `LIVE` mode.
- **Pump Safety Interlock:** Relay pump automation is locked (`pumpAutomationEnabled: false`) by default until the hardware engineer verifies wiring and safe power supply compatibility (avoiding unverified 9V pump operation).
- **Real AI/ML Pipeline (`ml/pipeline.py`):** Chronological 80/20 split, physical validation, leak-free median imputation, feature engineering, regression model comparison (`MAE`, `RMSE`, `R²`), and explicit distinction between `DEMO_DATA` models, `REAL_TELEMETRY` models, and `RULE-BASED` advisories.
- **Sugarcane SaaS Dashboard:**
  - `/` — Field Overview Dashboard
  - `/soil` — 3-Sensor Soil Monitoring & Mulched vs. Non-Mulched Comparison
  - `/environment` — DHT22 Environmental Monitoring & Water/Pump Management
  - `/advisory` — Transparent Rule-Based & ML Irrigation Advisory
  - `/analytics` — Historical Multi-Series Trends & CSV Export (`/api/export/csv`)
  - `/alerts` — Configurable Alerts & Acknowledgement
  - `/settings` — Devices, Sensor Mapping, Calibration, Thresholds, Sugarcane Stages & Pump Safety Lock
  - `/plants` — Preserved reference plant database

---

## Documentation Index

- [Repository Audit](docs/AGRICLOUD_REPOSITORY_AUDIT.md)
- [Gap Analysis](docs/AGRICLOUD_GAP_ANALYSIS.md)
- [System Architecture](docs/AGRICLOUD_ARCHITECTURE.md)
- [Hardware & ESP32 IoT Integration Contract](docs/AGRICLOUD_IOT_INTEGRATION.md)
- [AI & Machine Learning Pipeline](docs/AGRICLOUD_AI_ML.md)
- [Setup, Configuration & Testing Guide](docs/AGRICLOUD_SETUP_GUIDE.md)

---

## Quick Start

```bash
npm install
cp .env.example .env
npm run ml:train-demo
npm run dev
```

Run tests:

```bash
npm test
npm run build
```
