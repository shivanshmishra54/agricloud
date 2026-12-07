# AgriCloud Pre-Deployment & Production Verification Ledger

Updated on `2026-12-07` after live Production deployment to `https://agricloud.vercel.app`.

## 1. Local Automated & Static Checks
| Check | Command | Result |
| :--- | :--- | :--- |
| Backend + Route Unit Tests | `npm run test:unit` (`vitest run`) | **16/16 passed** ([index.test.js](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/index.test.js): 1, [agricloud.test.js](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/lib/server/agricloud.test.js): 15) |
| Python Sugarcane ML Tests | `npm run test:ml` (`python -m unittest ml/test_pipeline.py -v`) | **12/12 OK** |
| ESLint Active Code | `npx eslint src/routes/+layout.svelte ... src/lib/ src/routes/api/` | **0 errors, 0 warnings** |
| Vercel Linux Cloud Build | `vercel deploy --prod --yes` (`dpl_H8Jngk6mCF7zG91qwJ3JaCKSdBQi`) | **READY** (`✓ built`, SvelteKit SSR + client + adapter-vercel packaging succeeded cleanly on Linux) |

## 2. Live Production HTTPS & Atlas Verification (`https://agricloud.vercel.app`)
| Requirement | Status | Observed Evidence |
| :--- | :---: | :--- |
| `.gitignore` excludes secrets & local files | PASSED | `.env`, `.env.*`, `data/`, `ml/data/`, `ml/artifacts/` excluded; zero secrets pushed to GitHub |
| GitHub Repo Connected | PASSED | `https://github.com/shivanshmishra54/agricloud` linked to `shivansh54iron-5039s-projects/agricloud` |
| All 5 Active UI Pages Load over HTTPS | PASSED | `/`, `/soil`, `/environment`, `/advisory`, `/settings` all returned `HTTP 200` with zero exposed secrets |
| Health API & Atlas Connectivity | PASSED | `GET /api/health` returned `200`: `ok: true`, `mode: "LIVE"`, `modeSwitchAllowed: false`, `storage: "mongodb"`, `mongodbConnected: true`, `deviceAuthConfigured: true` |
| Token Authentication Enforced | PASSED | Missing `x-device-token` -> `401`; invalid `x-device-token` -> `401` |
| Payload Validation & Deduplication | PASSED | Malformed JSON -> `400`; valid telemetry (`SOIL_01` raw `1850`, DHT22 `29.4 °C`, `61.2%`) -> `201 Created`; identical timestamp retry -> `200 { duplicate: true }` |
| Atlas Persistence & Dashboard Read | PASSED | `GET /api/dashboard` returned saved Atlas record (`tempC: 29.4`, `humidityPct: 61.2`, `soilRaw: 1850`, `pumpStatus: "UNKNOWN"`) |
| AI/ML Production Honesty | PASSED | `/api/dashboard` returned `mlAdvisory.modelStatus: "MODEL_NOT_TRAINED"`, `transparencyLabel: "MODEL NOT TRAINED (LIVE)"` |
| Headless Browser Console Check | NOT RUN | Remote Chrome DevTools port was unavailable locally (`DevToolsActivePort` missing); verified via SSR HTML + `/api/dashboard` + `/api/health` |

*Note: One temporary verification record (`deviceId: "AGRICLOUD_VERIFY_TMP_01"`) created during live E2E verification remains in Atlas `sensor_readings` because outbound port `27017` from the local ISP experienced transient `ECONNRESET`; you may optionally remove that test document from MongoDB Atlas -> Browse Collections before field testing.*
