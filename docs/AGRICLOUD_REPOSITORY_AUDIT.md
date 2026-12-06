# AgriCloud — Existing Repository Audit

**Audited Repository:** `https://github.com/abdurrahmanshkh/smartwateringsystem`  
**Audit Date:** 2026-12-06  
**Objective:** Complete technical inspection of the existing codebase prior to transforming it into **AgriCloud — AI-Powered Smart Irrigation Advisory System for Sugarcane Using IoT and Cloud Computing**.

---

## 1. Existing Project Overview

The existing repository is a SvelteKit full-stack web application designed for monitoring and controlling a single-plant watering prototype (originally built around an ESP8266/Arduino sensor node and previously migrated from ThingSpeak to MongoDB).

Key observations from the source code and git history:
- `README.md` contains only `# smartwateringsystem` — there are no setup instructions, architecture docs, or hardware schematics.
- `package.json` still carries a template project name (`"name": "voterdatamanager"`), mixed deployment tooling (`@sveltejs/adapter-vercel` in `svelte.config.js` alongside `wrangler` scripts in `package.json`), and minimal unit/integration test placeholders.
- `src/routes/api/feeds/+server.js` retains a ThingSpeak compatibility adapter (`field1`–`field6` + `created_at`) mapped over MongoDB documents so the original frontend did not have to be rewritten during an earlier ThingSpeak-to-MongoDB migration.
- The system supports **one** analog soil moisture sensor, **one** DHT temperature/humidity reading, **one** binary pump status (`0`/`1`), and a global singleton settings document (`threshold`, `systemStatus`, `selectedPlant`).

---

## 2. Existing Technology Stack

| Layer | Technology | Version / Details | Source File |
|---|---|---|---|
| Frontend Framework | SvelteKit + Svelte 4 | `@sveltejs/kit ^2.5.25`, `svelte ^4.2.7` | `package.json` |
| Styling & UI Library | Tailwind CSS + Flowbite Svelte | `tailwindcss ^3.4.10`, `flowbite-svelte ^0.46.15`, `flowbite-svelte-icons ^1.6.1`, `@tailwindcss/typography` | `package.json`, `tailwind.config.js` |
| Charts | ApexCharts (via Flowbite `<Chart>`) | Bundled with `flowbite-svelte` | `src/routes/soilmoisture.svelte`, `src/routes/waterpump.svelte`, `src/routes/climate-conditions.svelte` |
| Backend Runtime | SvelteKit Server Routes | `+server.js` endpoints (`GET`/`POST`) | `src/routes/api/*/+server.js` |
| Database | MongoDB (official Node driver) | `mongodb ^7.0.0`, DB `smart_watering_system` | `src/lib/server/mongodb.js` |
| Hosting / Adapter | Vercel (`bom1` region) / leftover Cloudflare Wrangler scripts | `@sveltejs/adapter-vercel ^6.1.1`, `wrangler ^4.46.0` | `svelte.config.js`, `vercel.json`, `package.json` |
| Testing & Quality | Vitest, Playwright, ESLint 9, Prettier, `svelte-check` | `vitest ^2.0.0`, `@playwright/test ^1.28.1` | `package.json`, `vite.config.js`, `playwright.config.js`, `eslint.config.js` |
| Web Analytics | Plausible + Matomo (hardcoded to `smartwateringsystem.pages.dev`) | External `<script>` tags | `src/app.html` |

---

## 3. Complete Folder Structure

```text
.
├── .gitattributes
├── .gitignore
├── .npmrc
├── .prettierignore
├── .prettierrc
├── LICENSE
├── README.md
├── eslint.config.js
├── jsconfig.json
├── package-lock.json
├── package.json
├── playwright.config.js
├── postcss.config.js
├── svelte.config.js
├── tailwind.config.js
├── vercel.json
├── vite.config.js
├── static/
│   └── favicon.png
├── tests/
│   └── test.js
└── src/
    ├── app.css
    ├── app.d.ts
    ├── app.html
    ├── index.test.js
    ├── lib/
    │   ├── index.js
    │   └── data/
    │       └── plants.json
    │   └── server/
    │       └── mongodb.js
    └── routes/
        ├── +layout.svelte
        ├── +page.svelte
        ├── analytics/
        │   └── +page.svelte
        ├── api/
        │   ├── feeds/
        │   │   └── +server.js
        │   ├── health/
        │   │   └── +server.js
        │   ├── latest/
        │   │   └── +server.js
        │   ├── settings/
        │   │   └── +server.js
        │   └── update/
        │       └── +server.js
        ├── climate-conditions.svelte
        ├── plants/
        │   └── +page.svelte
        ├── quick-actions.svelte
        ├── soilmoisture.svelte
        ├── system-stats.svelte
        └── waterpump.svelte
```

---

## 4. Frontend Components and Pages

| File Path | Role | Classification | Notes |
|---|---|---|---|
| `src/routes/+layout.svelte` | Global shell, sticky Flowbite navbar (`Dashboard`, `Plant Database`, `Analytics`), footer | **Implemented and working** (needs rebranding/nav expansion) | Branded as "Smart Plant Watering System"; footer says "© 2025". |
| `src/routes/+page.svelte` | Main single-sensor dashboard (polling `/api/feeds` every 1s, `/api/settings` every 5s), health ring, threshold slider, system toggle | **Implemented and working** (single-sensor only; has dynamic Tailwind class bug) | Uses hardcoded `WET_VALUE = 70`, `DRY_VALUE = 430`; no multi-sensor, no water flow, no ML advisory, no MOCK/LIVE mode indicator. |
| `src/routes/soilmoisture.svelte` | Single moisture sensor card + ApexCharts area chart | **Implemented and working** (bugs on empty feeds & dynamic CSS) | Uses `Math.min(...moistureValues)` / `Math.max(...moistureValues)` which return `Infinity`/`-Infinity` on empty `feeds`; hardcodes `<150`, `150-300`, `>300`. |
| `src/routes/waterpump.svelte` | Pump status card + ApexCharts bar chart of `field2` | **Implemented and working** (limited metrics) | Computes uptime percentage as `(onCount / pumpValues.length) * 100`, not actual elapsed pump duration or water volume. |
| `src/routes/climate-conditions.svelte` | Temperature & humidity cards + ApexCharts line/area charts | **Implemented and working** (precision bug) | Uses `parseInt(val)` instead of `parseFloat`, truncating decimal readings from DHT22. |
| `src/routes/plants/+page.svelte` | Searchable plant catalog (`plants.json`) + modal editor updating `/api/settings` | **Implemented and working** (**Partially applicable / Not tailored to AgriCloud**) | Contains 100+ ornamental/garden plants; no sugarcane growth stages or plot mapping. |
| `src/routes/analytics/+page.svelte` | Basic summary statistics over last 150 feeds + static threshold alerts | **Partially implemented** | References `f.plantId \|\| f.unit` which `/api/feeds` never returns; no charts, no mulch comparison, no CSV export, no water flow analytics. |
| `src/routes/quick-actions.svelte` | Standalone Quick Actions card | **Present but not functional** (orphaned) | Not imported anywhere; `+page.svelte` duplicates this UI inline. |
| `src/routes/system-stats.svelte` | Standalone 4-tile system stats grid | **Present but not functional** (orphaned) | Not imported anywhere; `+page.svelte` duplicates this UI inline. |
| `src/app.html` | HTML document template | **Implemented and working** (contains leftover third-party tracking) | Includes Plausible & Matomo tracking scripts for `smartwateringsystem.pages.dev`. |

---

## 5. Backend Modules and APIs

| File Path | Endpoint / Module | Classification | Actual Behavior |
|---|---|---|---|
| `src/lib/server/mongodb.js` | `getDb()` | **Implemented and working** | Reads `env.MONGODB_URI`, caches `MongoClient` on `globalThis._mongoClient`, returns `smart_watering_system` DB. Throws immediately if `MONGODB_URI` is missing; no local fallback. |
| `src/routes/api/health/+server.js` | `GET /api/health` | **Implemented and working** | Returns `{ ok: true, time: ISOString }`. Does not check DB connectivity. |
| `src/routes/api/update/+server.js` | `POST /api/update` | **Partially implemented** | Accepts any JSON without authentication or schema validation, inserts directly into `readings` with server `timestamp: new Date()`. Optionally updates `settings` singleton if `threshold`/`systemStatus` included. Comment says ESP8266. |
| `src/routes/api/latest/+server.js` | `GET /api/latest` | **Implemented and working** | Returns most recent document in `readings` sorted by `timestamp: -1`, or `null`. |
| `src/routes/api/feeds/+server.js` | `GET /api/feeds` | **Implemented and working** (legacy ThingSpeak shape) | Fetches up to `limit` (1–500, default 20) docs from `readings`, maps `moisture`, `pumpStatus`, `systemStatus`, `threshold`, `temperature`, `humidity` to `field1`..`field6` + `created_at`. Drops any extra fields (like multi-sensor arrays or flow data). |
| `src/routes/api/settings/+server.js` | `GET /api/settings`, `POST /api/settings` | **Partially implemented** | Reads/upserts `{ _id: 'singleton' }` in `settings` with `DEFAULT_SETTINGS = { threshold: 250, systemStatus: 0 }` and optional `selectedPlant`. No input validation or auth. |

---

## 6. Database Tables / Models

MongoDB database `smart_watering_system` currently uses two schemaless collections:
1. **`readings`** (`src/routes/api/update/+server.js`, `src/routes/api/feeds/+server.js`, `src/routes/api/latest/+server.js`):
   - Implicitly expects: `moisture`, `pumpStatus`, `systemStatus`, `threshold`, `temperature`, `humidity`, `timestamp`.
   - No indexes defined (`timestamp` queries rely on collection scan unless indexed externally).
   - No distinction between `LIVE` and `MOCK` data.
2. **`settings`** (`src/routes/api/settings/+server.js`):
   - Single document `{ _id: 'singleton', threshold, systemStatus, selectedPlant }`.

**Missing Entities Required by AgriCloud:**
- `devices` (Completely missing)
- `plots` (Completely missing)
- `sensors` (Completely missing)
- Structured `sensor_readings` with `dataSource` (`LIVE`/`MOCK`) and multi-sensor/flow fields (Completely missing)
- `irrigation_events` (Completely missing)
- `ai_advisories` (Completely missing)
- `alerts` / alert rules (Completely missing)

---

## 7. Existing Sensor and IoT Implementation

- **Firmware / Microcontrollers:** **Completely missing** from the repository. `src/routes/api/update/+server.js` only contains a comment referencing `ESP8266`, and `src/routes/+page.svelte` references `Arduino` calibration constants (`WET_VALUE = 70`, `DRY_VALUE = 430` — typical of 10-bit ADC 0–1023 on ESP8266/Arduino, whereas ESP32 uses 12-bit ADC 0–4095).
- **Multi-sensor support (3 soil moisture sensors):** **Completely missing**. Only a single `moisture` / `field1` scalar is handled.
- **YF-S201 Water Flow Sensor:** **Completely missing**. No pulse count, flow rate (L/min), or total volume (L) fields exist anywhere.
- **DHT22 Sensor:** **Partially implemented** via scalar `temperature` (`field5`) and `humidity` (`field6`), truncated with `parseInt` in the UI.
- **5V Relay & Pump:** **Partially implemented** as a binary `pumpStatus` (`0`/`1`) and `systemStatus` (`0`/`1`) toggle, without safety interlocks or hardware confirmation guards.

---

## 8. Existing Cloud Integration

- **MongoDB Atlas / MongoDB Driver:** **Implemented and working** via `src/lib/server/mongodb.js` (`MONGODB_URI` environment variable).
- **Deployment Config:** **Partially implemented** (`vercel.json` + `@sveltejs/adapter-vercel`, alongside unused `wrangler` scripts in `package.json`).
- **Environment Templates:** **Completely missing** (no `.env.example` file).
- **Local / Offline Fallback:** **Completely missing** — if `MONGODB_URI` is unset or cloud MongoDB is unreachable, server endpoints fail with 500 or throw at module evaluation (`throw new Error('❌ Missing MONGODB_URI environment variable')`).

---

## 9. Existing AI/ML Implementation

- **Completely missing.** Despite the footer text `"Powered by IoT & AI • Sustainable Gardening"` in `src/routes/+layout.svelte`, there are:
  - No Python scripts, notebooks, or JS ML modules.
  - No datasets, feature engineering, model training, evaluation metrics, or prediction endpoints.
  - Only simple static `if/else` advisory strings in `src/routes/analytics/+page.svelte` (e.g., `avgTemp > 35` -> "provide shade").

---

## 10. Existing Dashboard Features

- Live polling every 1 second (`src/routes/+page.svelte`) with auto-refresh toggle and manual refresh button.
- Online/offline badge based on 5-second age of the latest reading (`ageSec <= 5` — very aggressive for periodic IoT intervals).
- Single-sensor moisture percentage conversion, health score ring, climate quick cards, ApexCharts historical charts (moisture, pump, temperature, humidity).
- System ON/OFF toggle and moisture threshold slider (`70`–`430`).
- Generic 100+ plant catalog (`/plants`) and basic summary statistics (`/analytics`).

---

## 11. Reusable Code and Components

1. **SvelteKit + Tailwind + Flowbite Svelte architecture** (`package.json`, `svelte.config.js`, `tailwind.config.js`, `src/app.css`): Clean, modern, fast to extend.
2. **MongoDB connection pooling pattern** (`src/lib/server/mongodb.js`): `globalThis._mongoClient` caching works well in serverless and Node environments once wrapped with graceful configuration and local/mock mode handling.
3. **Legacy API compatibility** (`/api/feeds`, `/api/latest`, `/api/health`, `/api/settings`, `/api/update`): Can be preserved/extended for backward compatibility while introducing clean AgriCloud v2/structured endpoints.
4. **ApexCharts visualization patterns** (`soilmoisture.svelte`, `waterpump.svelte`, `climate-conditions.svelte`): Reusable chart configuration patterns once bugs (`parseInt`, empty arrays, hardcoded ranges) are fixed.
5. **Plant reference data** (`src/lib/data/plants.json`) and `/plants` UI: Can be preserved as a secondary/reference catalog or extended with Sugarcane growth-stage profiles without breaking existing routes.

---

## 12. Bugs, Incomplete Implementations, and Technical Limitations

1. **Dynamic Tailwind class interpolation fails JIT compilation:**
   - `src/routes/+page.svelte` line 520: `class="text-{healthScore.color}-600"`
   - `src/routes/soilmoisture.svelte` line 186: `bg-{currentStatus.color}-100 text-{currentStatus.color}-800 border-{currentStatus.color}-200`
   - `src/routes/analytics/+page.svelte` lines 162, 166: `border-{stat.color}-200 ... text-{stat.color}-900`
   Tailwind purges dynamically constructed class names, causing missing colors in production builds.
2. **Empty-array math bugs:**
   - `src/routes/soilmoisture.svelte` lines 229–238: `Math.min(...[])` -> `Infinity`, `Math.max(...[])` -> `-Infinity`, `0 / 0` -> `NaN`.
3. **Integer truncation of sensor readings:**
   - `src/routes/climate-conditions.svelte` lines 49, 109 and `src/routes/+page.svelte` lines 203, 207, 208 use `parseInt`, discarding decimal precision from DHT22 temperature/humidity.
4. **Hardcoded 10-bit Arduino/ESP8266 moisture calibration (`70`–`430`):**
   - Incompatible with ESP32 12-bit ADC (`0`–`4095`) and uncalibrated capacitive/resistive sensors.
5. **Missing input validation and security controls:**
   - `POST /api/update` and `POST /api/settings` accept unvalidated payloads without API key/device token authentication.
   - `Access-Control-Allow-Origin: *` hardcoded on every response.
6. **Hardcoded external analytics trackers:**
   - `src/app.html` loads Plausible and Matomo scripts for `smartwateringsystem.pages.dev`.
7. **Placeholder tests only:**
   - `src/index.test.js` only asserts `1 + 2 === 3`.
   - `tests/test.js` only checks `expect(page.locator('h1')).toBeVisible()`.
8. **Unused/orphaned components:**
   - `src/routes/quick-actions.svelte` and `src/routes/system-stats.svelte` are dead code.
9. **Analytics page dead reference:**
   - `src/routes/analytics/+page.svelte` groups by `f.plantId || f.unit`, which `/api/feeds` never includes.
10. **Strict crash on missing `MONGODB_URI`:**
   - Importing `src/lib/server/mongodb.js` throws immediately if `MONGODB_URI` is not set, blocking build-time or local mock execution without `.env`.

---

## 13. Missing Functionality Compared with AgriCloud

- Multi-sensor soil moisture monitoring (3 configurable soil moisture sensors, independent raw ADC + optional calibrated `%`).
- Sugarcane-specific domain modeling (plots, mulched vs. non-mulched comparison, configurable crop growth stages).
- YF-S201 water flow rate, pulse count, and total consumption tracking (with configurable pulses-per-litre calibration).
- Safe pump monitoring & automation lock (disabled by default pending hardware confirmation).
- Device management, sensor-to-plot mapping, and per-sensor calibration UI.
- Real AI/ML data pipeline (cleaning, feature engineering, chronological split, training, MAE/RMSE/R² evaluation, persisted predictions, transparent rule-based vs. ML separation).
- Dedicated AgriCloud SaaS dashboard pages (Overview, Soil Monitoring, Mulch Comparison, Environment, Water Management, AI Advisory, Historical Analytics + CSV Export, Alerts & Notifications, Settings).
- Explicit `MOCK` vs. `LIVE` operating modes with clear UI badge and zero silent mixing of demo and live data.
- Formal ESP32 HTTP/JSON integration contract, device authentication, and `.env.example`.

---

## 14. Recommended Implementation Architecture

Preserve the **SvelteKit + Tailwind CSS + Flowbite Svelte + ApexCharts + MongoDB** core stack while evolving it cleanly:
1. **Storage Abstraction (`src/lib/server/db.js` + `mongodb.js` + `localStore.js`):** Use MongoDB when `MONGODB_URI` is configured and reachable, with an explicit local JSON/memory fallback for offline development, plus strict separation of `LIVE` vs `MOCK` records.
2. **Domain Services & Validation (`src/lib/server/validation.js`, `calibration.js`, `advisory.js`, `alerts.js`, `mockData.js`):** Clean modular backend separating ingestion, calibration, rule-based advisory, alert evaluation, and ML artifact reading.
3. **Structured REST APIs (`/api/v1/*` + preserved legacy `/api/*`):** Keep `/api/health`, `/api/feeds`, `/api/latest`, `/api/settings`, `/api/update` compatible while adding full AgriCloud endpoints (`/api/telemetry`, `/api/devices`, `/api/plots`, `/api/sensors`, `/api/irrigation`, `/api/advisory`, `/api/alerts`, `/api/export/csv`, `/api/mode`).
4. **Python AI/ML Pipeline (`ml/`):** Open-source `scikit-learn` / `pandas` / `numpy` pipeline (with a pure-Python fallback if optional packages aren't installed, or `scikit-learn` via venv) that trains and evaluates regression models chronologically, outputs a transparent JSON artifact + predictions to the backend, and explicitly marks demo synthetic datasets as `DEMO DATA`.
5. **AgriCloud Dashboard UI (`src/routes/*`):** Cohesive forest-green (`#1B5E20` / `#166534`) agricultural SaaS layout with sidebar/top navigation covering all 9 required sections, responsive design, and visible `LIVE` / `MOCK (DEMO)` mode indicator.
