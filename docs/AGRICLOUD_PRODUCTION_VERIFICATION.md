# AgriCloud Pre-Deployment & Production Verification Ledger

Generated on `2026-12-06`. Only directly executed checks are recorded below; live Vercel HTTPS checks remain **PENDING** until Vercel/GitHub authentication and Atlas network approval are completed.

## 1. Local Automated & Static Checks
| Check | Command | Result |
| :--- | :--- | :--- |
| Backend + Route Unit Tests | `npm run test:unit` (`vitest run`) | **16/16 passed** (`src/index.test.js`: 1, `src/lib/server/agricloud.test.js`: 15) |
| Python Sugarcane ML Tests | `npm run test:ml` (`python -m unittest ml/test_pipeline.py -v`) | **12/12 OK** |
| ESLint Active Code | `npx eslint src/routes/+layout.svelte ... src/lib/ src/routes/api/` | **0 errors, 0 warnings** (2 legacy unused files `src/routes/plants/+page.svelte` and `src/routes/soilmoisture.svelte` remain un-lint-clean) |
| Svelte Check (`jsconfig.json`) | `npm run check` (`svelte-check`) | **437 errors, 4 warnings** across 39 plain `.js` files (strict implicit-`any` JS checking) |
| SvelteKit Production Build (Windows) | `npm run build` (`vite build`) | Vite client + SSR compile succeeds (`✓ built in 43.84s`); `@sveltejs/adapter-vercel` fails at final Windows `symlinkSync` (`EPERM`), expected to pass on Vercel Linux builders |

## 2. Deployment & Cloud Verification Checklist (Current Blockers Highlighted)
| Requirement | Status | Observed Evidence / Required Manual Action |
| :--- | :---: | :--- |
| `.gitignore` excludes `.env`, `data/`, `ml/data/`, `ml/artifacts/` | PASSED | Verified in `.gitignore` |
| Git Repository Ownership | BLOCKED | Current `origin` points to `https://github.com/abdurrahmanshkh/smartwateringsystem`; push to a user-owned repo or use Vercel CLI after login |
| Vercel Authentication / CLI | BLOCKED | Vercel MCP returned `Unauthorized: rejected by transport`; `vercel` CLI and `gh` CLI not installed/logged in |
| MongoDB Atlas Connectivity | BLOCKED | Node.js driver TLS ping to `.env` `MONGODB_URI` failed with `tlsv1 alert internal error (SSL alert number 80)` — verify Atlas Network Access (`0.0.0.0/0` for Vercel dynamic IPs with approval) and least-privilege DB user |
| Production `DEVICE_API_KEY` | BLOCKED | Currently empty in `.env` (`len=0`); generate strong token for Vercel env vars before live ESP32 testing |
| Vercel Preview HTTPS Deployment | PENDING | Blocked on Vercel auth + Atlas connectivity |
| Vercel Production HTTPS Deployment | PENDING | Execute after Preview passes all 17 verification checks |
| Cross-Laptop / `LIVE` E2E Telemetry Check | PENDING | Verify after Production URL + `x-device-token` configured |
