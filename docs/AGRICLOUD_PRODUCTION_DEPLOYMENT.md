# AgriCloud Production Deployment Architecture & Runbook

## 1. Deployed Free-Tier Cloud Stack
- **Production HTTPS URL:** `https://agricloud.vercel.app`
- **Vercel Project:** `shivansh54iron-5039s-projects/agricloud` (Vercel Hobby, `@sveltejs/adapter-vercel`, `nodejs22.x`)
- **Connected Git Repository:** `https://github.com/shivanshmishra54/agricloud` (`main` branch)
- **Cloud Database:** MongoDB Atlas Free Tier (`M0` cluster, production DB `agricloud`, preview DB `agricloud_preview`)
- **AI/ML Execution:** Offline Python training (`pandas`, `numpy`, `scikit-learn` / pure-Python fallback) on the developer's laptop; trained reports synced to MongoDB `ml_models` (`_id: "latest"`) — never executed inside Vercel serverless request handlers.

### Free-Tier Limits to Keep in Mind
- **Vercel Hobby:** Serverless function execution timeouts (`10s`), monthly bandwidth/invocation quotas, no persistent local disk across requests.
- **MongoDB Atlas M0 Free:** `512 MB` storage limit, shared RAM/vCPU, connection limit (`500` max connections). Connection pooling is configured (`maxPoolSize: 10`, `minPoolSize: 0` cached on `globalThis._agriMongoPromise`).

## 2. Production Hardening Implemented
- **No Local MongoDB / No JSON Fallback in Production ([mongodb.js](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/lib/server/mongodb.js), [store.js](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/lib/server/store.js)):**
  - `127.0.0.1` / `localhost` URIs are explicitly rejected when running in production (`VERCEL === '1'` or `NODE_ENV === 'production'`).
  - If `MONGODB_URI` is missing or Atlas connectivity fails in `LIVE`/production, the server throws an explicit error rather than silently falling back to local JSON or seeding `MOCK` data.
  - When `AGRICLOUD_MODE=LIVE` and `ALLOW_MODE_SWITCH=false`, `getSettings()` enforces `LIVE` mode regardless of older DB documents.
- **Telemetry Ingestion Hardening ([+server.js](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/routes/api/telemetry/+server.js), [config.js](file:///C:/Users/SHIVANSH%20MISHRA/Downloads/Agricloud/src/lib/server/config.js)):**
  - Enforces `DEVICE_API_KEY` (`x-device-token` / `Authorization: Bearer`); returns `503` if the server key is unset in production, `401` on invalid token.
  - Payload size cap (`16384` bytes -> `413`), sliding-window rate limiter (`60 req/min` -> `429`), and duplicate timestamp deduplication.

## 3. Required Vercel Environment Variables
Configure these in **Vercel Project Settings -> Environment Variables** (never prefix secrets with `PUBLIC_`):

| Variable | Preview Value | Production Value | Notes |
| :--- | :--- | :--- | :--- |
| `AGRICLOUD_MODE` | `LIVE` | `LIVE` | Production runs strictly in `LIVE` mode |
| `ALLOW_MODE_SWITCH` | `false` | `false` | Prevents switching production dashboard to `MOCK` |
| `MONGODB_URI` | `<Atlas SRV URI>` | `<Atlas SRV URI>` | Least-privilege DB user scoped to `agricloud` |
| `MONGODB_DB_NAME` | `agricloud` | `agricloud` | Cloud database name |
| `DEVICE_API_KEY` | `<32+ char token>` | `<32+ char token>` | Shared privately with hardware engineer |
| `ALLOWED_ORIGINS` | `*` or preview domain | `https://<app>.vercel.app` | Browser CORS protection |

## 4. MongoDB Atlas Network Access & Security Guidance
- **Why `0.0.0.0/0` Is Typically Required for Vercel:** Vercel serverless functions use dynamic, rotating outbound IP addresses on AWS/GCP edge regions. Without allowing Atlas connections from Vercel's dynamic egress (or upgrading to a paid tier with static IPs / VPC peering), Atlas terminates the TLS handshake (observed as `tlsv1 alert internal error / SSL alert number 80`).
- **Security Implications & Mitigations:**
  1. Adding `0.0.0.0/0` permits TCP/TLS handshakes from anywhere on the internet, **so authentication becomes your primary boundary**.
  2. Never use Atlas Owner/Admin credentials in `MONGODB_URI`.
  3. Create a **dedicated least-privilege MongoDB Database User** (e.g., `agricloud_app`) with role **`readWrite` restricted exclusively to the `agricloud` database** and a strong random password (`24+` chars).
  4. Never disable TLS validation (`tlsAllowInvalidCertificates` must stay off).
  5. Do **not** modify Atlas Network Access automatically without explicit project-owner approval in MongoDB Atlas UI -> **Security -> Network Access**.

## 5. Step-by-Step Deployment Commands (Once Authenticated)
1. **Push to User-Owned GitHub Repository** (never overwrite external upstream `abdurrahmanshkh/smartwateringsystem`):
   ```bash
   git remote add personal https://github.com/<YOUR_USERNAME>/agricloud.git
   git push -u personal main
   ```
2. **Deploy Preview & Production via Vercel CLI** (if deploying from local workspace or linking Git repo):
   ```bash
   npm i -g vercel
   vercel login
   vercel link
   # Add Preview + Production env vars in Vercel Dashboard or `vercel env add`
   vercel deploy          # Creates Preview URL -> verify /api/health & telemetry
   vercel deploy --prod   # Promotes verified build to Production HTTPS URL
   ```
