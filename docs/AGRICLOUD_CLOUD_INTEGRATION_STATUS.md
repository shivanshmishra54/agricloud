# AgriCloud — Cloud & MCP Integration Status Report

**Inspection Date:** 2026-12-06  
**Workspace:** `c:\Users\SHIVANSH MISHRA\Downloads\Agricloud`  
**Database Strategy:** MongoDB Atlas (preserved; no migration to Supabase or other databases)  
**Safety Compliance:** Read-only inspection only — zero database records modified/deleted, zero duplicate collections created, zero paid resources created, zero production deployments triggered, and no credentials/connection strings exposed.

---

## 1. Executive Summary

| Integration | Status | Accessible Resources | Blocking Issues / Limitations |
|---|---|---|---|
| **GitHub MCP (Direct)** | **Disconnected / Not Installed** | None via direct GitHub MCP (no `github` MCP server registered in IDE; `gh` CLI not installed). Indirect read access to `shivanshmishra54` repos exists via Vercel's GitHub App. | No dedicated GitHub MCP toolset available in this session; local `origin` still points to upstream `abdurrahmanshkh/smartwateringsystem`. |
| **Vercel MCP** | **Connected & Verified** | Authenticated user (`shivansh54iron-5039`), default team (`shivansh54iron-5039's projects`, `hobby` plan), 9 existing unrelated projects, GitHub namespace `shivanshmishra54`. | No AgriCloud / `smartwateringsystem` Vercel project created yet; local Windows `npm run build` hits `@sveltejs/adapter-vercel` symlink `EPERM` at the final packaging step (Vite bundle itself succeeds). |
| **MongoDB MCP (`mongodb-mcp-server`)** | **MCP Errored; App Connected to Atlas** | Preconfigured MCP `"preconfigured"` failed on SRV DNS (`querySrv ECONNREFUSED`). **App connection via `.env` (non-SRV Atlas URI) is Connected & Verified** to `agricloud` DB on `agricloud-cluster`. | `mongodb-mcp-server` itself still hits `querySrv ECONNREFUSED` on `+srv`, whereas the AgriCloud SvelteKit app connects directly to Atlas shards (`agricloud` database collections verified). |

---

## 2. Detailed Integration Findings

### A. GitHub Connectivity & Repository Inspection

- **Connection Status:**
  - **Direct GitHub MCP:** **Disconnected / Not Available.** Inspection of active MCP servers (`<mcp_servers>` and `C:\Users\SHIVANSH MISHRA\.gemini\antigravity\mcp`) shows `mongodb-mcp-server`, `vercel`, `netlify`, `StitchMCP`, `chrome_devtools`, and `science_biomolecular_structure_viewer_mcp`, with **no `github` MCP server**. `gh` CLI is also not installed (`gh: not recognized`).
  - **Indirect GitHub Access (via Vercel GitHub App):** **Connected** to GitHub user namespace `shivanshmishra54` (namespace/installation ID `86673548`, unrestricted access).
- **Accessible Resources:**
  - Local Git repository on branch `main` with remote `origin` pointing to `https://github.com/abdurrahmanshkh/smartwateringsystem` (branches `main`, `remotes/origin/main1`), containing local AgriCloud transformation changes not yet pushed to a personal fork/repo.
  - Via Vercel `search_repo`, repositories under `shivanshmishra54` are visible (e.g., `SmartPIM-AI`, `Veyora`, `track2act`, `Portfolio`, `openmrs-core`, `spring-boot-admin`, `piggymetrics`, `free-claude-code`). Searching `shivanshmishra54` for `agri` or `smartwateringsystem` returned **0 repositories**.
- **Already Configured:**
  - Local Git tracking and `.gitignore` protecting `.env`, `.env.*`, `data/`, `.venv/`, `ml/data/`, and `ml/artifacts/`.
- **Remains to Be Configured:**
  - Create or push the transformed AgriCloud codebase to a dedicated repository under `shivanshmishra54` (e.g., `shivanshmishra54/agricloud`) and update `git remote`.
  - If direct GitHub MCP operations (PRs, issues, repo creation) are needed in Antigravity IDE, configure a GitHub MCP server or authenticate GitHub CLI (`gh`).
- **Errors / Limitations:**
  - Cannot inspect GitHub issues, PRs, Secrets, or Actions directly via MCP without a registered GitHub MCP server.

---

### B. Vercel MCP Connectivity & Deployment Readiness

- **Connection Status:** **Connected & Verified** (`get_auth_user`, `list_teams`, `list_projects`, `list_deployments`, `get_git_deployment_context`, `git_namespaces`, `search_repo`).
- **Accessible Resources:**
  - **Account:** `shivansh54iron-5039` (`hobby` plan — free tier).
  - **Team:** `shivansh54iron-5039's projects` (`team_UXFOJVM4EcEToxTrBFTiehKD`).
  - **Existing Projects (9):** `spring-boot-react-url-shortener`, `smart-pim-ai`, `password-generator-in-react-js`, `v0-digital-learning-platform`, `track2act-v1`, `currency-converter-using-react-js`, `zorvyn-assignment`, `v0-learn-quest-platform`, `mvcvs`.
  - **AgriCloud Project:** **None created yet.**
- **Already Configured in Repository:**
  - `svelte.config.js` uses `@sveltejs/adapter-vercel` with `runtime: 'nodejs22.x'`.
  - `vercel.json` pins deployment region to `["bom1"]` (Mumbai — close to Indian field/testbed latency).
- **Remains to Be Configured for Vercel Deployment:**
  1. Push AgriCloud repo to `shivanshmishra54` on GitHub and import/link it as a new Vercel project (do not deploy until MongoDB Atlas URI and env vars are ready).
  2. Configure Vercel Project Environment Variables (Production & Preview):
     - `MONGODB_URI` (Atlas connection string, stored encrypted in Vercel)
     - `MONGODB_DB_NAME` (`agricloud` or `smart_watering_system` — confirm target DB name)
     - `AGRICLOUD_MODE` (`LIVE` for production hardware, or `MOCK` for staging demo)
     - `ALLOW_MODE_SWITCH` (`false` in production, `true` in preview/dev)
     - `DEVICE_API_KEY` (shared secret for ESP32 `x-device-token`)
     - `ALLOWED_ORIGINS` (Vercel deployment URL)
  3. **ML Artifact Handling on Vercel:** `ml/artifacts/model_report.json` is currently listed in `.gitignore`. On Vercel's Node.js serverless runtime, Python (`ml/pipeline.py`) does not run during SvelteKit requests; either commit a clearly tagged baseline `ml/artifacts/model_report.json` or run ML training externally and expose/sync predictions via API/DB (`ai_advisories` collection).
  4. **Local Fallback Caveat on Vercel:** Vercel serverless filesystem is ephemeral/read-only outside `/tmp`, so `MONGODB_URI` **must** be reachable in Vercel production (the local JSON fallback is for local offline development only).
- **Errors / Limitations:**
  - `npm run build` compiles Vite client & SSR bundles cleanly, then `@sveltejs/adapter-vercel` fails on Windows with `EPERM: operation not permitted, symlink` when creating `.vercel/output/functions/index.func`. On Vercel's Linux build environment, POSIX symlinks are supported natively.

---

### C. MongoDB MCP & Atlas Cluster Inspection

- **App-to-Atlas Status:** **Connected & Verified** (`agricloud` database via non-SRV Atlas URI in gitignored `.env`, `serverSelectionTimeoutMS: 10000`).
  - Verified Atlas databases: `agricloud`, `agricloud_database` (contains empty `collection1`), `admin`, `local`.
  - Verified `agricloud` collections & counts: `devices` (`1`), `plots` (`3`), `sensors` (`5`), `sensor_readings` (`48` `MOCK`), `alerts` (`1`), `settings` (`1`), `ml_models` (`1`), `readings` (`0`), `irrigation_events` (`0`), `ai_advisories` (`0`).
- **MongoDB MCP (`mongodb-mcp-server`) Status:** **Configured (`preconfigured`), Errored on SRV DNS.**
  - `list-connections` reports: `"preconfigured" (connectionId: "preconfigured", errored): MongoDB connection (host type: atlas, auth: scram)`.
  - `list-databases` failed with: `Could not connect to MongoDB. Last error: querySrv ECONNREFUSED _mongodb._tcp.<cluster-host>`.
  - `atlas-local-list-deployments` failed with: `Error running atlas-local-list-deployments: list deployments`.
- **Note:** On this Windows host, Node.js `c-ares` SRV queries return `ECONNREFUSED`, so the app `.env` uses the standard non-SRV `mongodb://` shard URI (connecting directly to port `27017` over TLS). On Vercel Linux CI, either the non-SRV URI or `mongodb+srv://` works.

---

## 3. Existing Database Integration & Gap Check (Code Inspection)

### A. Current Application Integration
- **Driver & Connection Pool:** `src/lib/server/mongodb.js` uses `mongodb ^7.0.0` with cached `MongoClient` (`globalThis._agriMongoPromise`), 3s server selection timeout, lazy ping health check (`getMongoHealth()`), and automatic index creation (`ensureIndexes()`).
- **Environment-Variable Configuration:**
  - `.env.example` defines: `AGRICLOUD_MODE`, `ALLOW_MODE_SWITCH`, `MONGODB_URI`, `MONGODB_DB_NAME`, `DEVICE_API_KEY`, `ALLOWED_ORIGINS`.
  - **`.env` status:** **Not present** in workspace (`Test-Path .env` = `False`). Because `MONGODB_URI` is unset locally, the app currently operates on `local-json-fallback` (`data/agricloud-local-db.json`) rather than live MongoDB Atlas.
- **Database Name Alignment Check:**
  - Legacy `smartwateringsystem` hardcoded DB name `smart_watering_system` (and collections `readings` + `settings`).
  - Updated AgriCloud `src/lib/server/config.js` defaults `MONGODB_DB_NAME` to `'agricloud'` (configurable via env var). If historical records already exist in Atlas under `smart_watering_system`, set `MONGODB_DB_NAME=smart_watering_system` (or inspect Atlas databases first once MCP connectivity is fixed) to avoid splitting data across two databases!

### B. Database Models, Indexes, APIs & Cloud Gaps
- **Already Implemented in Code (`src/lib/server/store.js` & `mongodb.js`):**
  - Collections & automatic indexes on first MongoDB connect:
    - `devices` (unique `deviceId`)
    - `plots` (unique `plotId`)
    - `sensors` (unique `sensorId`)
    - `sensor_readings` (`{ dataSource: 1, timestamp: -1 }`, `{ deviceId: 1, timestamp: -1 }`)
    - `readings` (`{ timestamp: -1 }` — legacy compatibility)
    - `irrigation_events` (`{ dataSource: 1, startTime: -1 }`)
    - `ai_advisories` (`{ dataSource: 1, createdAt: -1 }`)
    - `alerts` (`{ dataSource: 1, createdAt: -1 }`)
    - `settings` (`_id: 'singleton'`)
  - REST APIs implemented: `/api/health`, `/api/telemetry`, `/api/telemetry/mock`, `/api/dashboard`, `/api/mode`, `/api/devices`, `/api/devices/[deviceId]/config`, `/api/plots`, `/api/sensors`, `/api/irrigation`, `/api/advisory`, `/api/alerts`, `/api/export/csv`, plus legacy `/api/feeds`, `/api/latest`, `/api/settings`, `/api/update`.
- **Remaining Database & Cloud Gaps:**
  1. **Atlas Connectivity & DNS Resolution:** Resolve `querySrv ECONNREFUSED` in `mongodb-mcp-server` (and verify Node.js DNS / Atlas Network Access IP allowlist for both local testing and Vercel dynamic IPs `0.0.0.0/0` or Atlas Serverless/Vercel integration).
  2. **ML Report Persistence in Cloud:** Currently `src/lib/server/advisory.js` reads `ml/artifacts/model_report.json` from disk. On Vercel serverless, persisting the latest ML model report in MongoDB (`ai_advisories` or a `ml_models` document) will allow retraining locally/in CI and immediately serving updated ML forecasts on Vercel without redeploying!
  3. **Production `.env` & Vercel Secrets:** Create local `.env` (gitignored) for Atlas verification and configure encrypted env vars on the Vercel project once created.
  4. **Playwright E2E Verification:** `tests/test.js` exists, but Playwright browser tests (`npm run test:integration`) have not yet been executed against a running Atlas-backed instance.

---

## 4. Build & Test Verification Results

Executed on `2026-12-06`:
- **Vitest Unit & API Integration Tests (`npm run test:unit`):** **Passed** — `2` test files (`src/index.test.js`, `src/lib/server/agricloud.test.js`), **`12 / 12` tests passed**.
- **Python ML Pipeline Tests (`npm run test:ml`):** **Passed** — **`3 / 3` tests passed** (`ml/test_pipeline.py`).
- **ESLint (`npx eslint` on AgriCloud files):** **Passed** — **0 errors, 0 warnings**.
- **SvelteKit / Vite Build (`npm run build`):**
  - Vite client & SSR production compilation **succeeded** (`✓ built`).
  - Final `@sveltejs/adapter-vercel` packaging step failed locally on Windows with `Error: EPERM: operation not permitted, symlink` (Windows symlink permission restriction; does not occur on Vercel Linux build runners).

---

## 5. Prioritized Next Implementation Steps

1. **Fix MongoDB Atlas MCP & Node Connectivity (`High`):**
   - Check the preconfigured MongoDB MCP connection string format and network/DNS settings: if Node's `c-ares` SRV lookup continues returning `querySrv ECONNREFUSED`, switch the Atlas URI to the **standard non-SRV connection string** (`mongodb://<cluster-shard-00-00>.mongodb.net:27017,.../?ssl=true&replicaSet=...&authSource=admin`) or fix local DNS forwarding, and ensure Atlas Network Access allows your IP (and `0.0.0.0/0` for Vercel serverless).
   - Once connected, inspect existing Atlas databases/collections via `list-databases` and `list-collections` to verify whether `smart_watering_system` already holds historical collections before finalizing `MONGODB_DB_NAME`.
2. **Create Local `.env` & Verify Real MongoDB Persistence (`High`):**
   - Copy `.env.example` to `.env`, set `MONGODB_URI` (without committing `.env`), and verify `GET /api/health` reports `"mongodbConnected": true` without creating duplicate collections.
3. **Host AgriCloud Repository on `shivanshmishra54` GitHub (`High`):**
   - Create a GitHub repository under `shivanshmishra54` (e.g., `agricloud`), add it as a Git remote, and push the AgriCloud codebase.
   - Optionally configure a GitHub MCP server or install `gh` CLI if direct GitHub automation from the IDE is desired.
4. **Upgrade ML Artifact Storage for Cloud Serverless (`Medium`):**
   - Update `src/lib/server/advisory.js` and add an authenticated `POST /api/advisory/model` (or MongoDB `ml_models` doc) so trained ML reports from `ml/pipeline.py` persist in MongoDB Atlas and work seamlessly on Vercel's read-only serverless filesystem.
5. **Create Vercel Project & Environment Variables (Before Deploying) (`Medium`):**
   - Link the new `shivanshmishra54/agricloud` GitHub repo to Vercel via `create_git_project`, add encrypted environment variables (`MONGODB_URI`, `MONGODB_DB_NAME`, `AGRICLOUD_MODE`, `ALLOW_MODE_SWITCH`, `DEVICE_API_KEY`, `ALLOWED_ORIGINS`), and run a preview build to confirm `@sveltejs/adapter-vercel` succeeds cleanly on Vercel Linux CI.
6. **Hardware Integration & Calibration (`Hardware Team Dependency`):**
   - Test ESP32 `POST /api/telemetry` against local/preview API with `x-device-token`, calibrate the 3 soil sensors and YF-S201 pulses-per-litre, and verify pump power supply safety before enabling automation.
