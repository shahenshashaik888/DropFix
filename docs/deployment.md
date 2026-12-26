# Deployment Guide — Dellivery NDR Rescue

## 1. Local Development

### Prerequisites
- Node.js >= 22 (Node 24 recommended; provides built-in `node:sqlite` for zero-infra local dev)
- Optional: Docker Desktop + PostgreSQL 16 for containerized prod parity

### Install & Run
```bash
cd dellivery-ndr-rescue
cp .env.example .env
# Edit .env with your TMS_API_KEY (create via POST /v1/sandbox/tenants) and optional LLM_API_KEY

npm --prefix backend install
npm --prefix frontend install

# Seed demo users & import the 2,000 real pilot NDR events
npm --prefix backend run seed
npm --prefix backend run import:pilot

# Terminal 1: Backend API (http://localhost:5000)
npm --prefix backend run dev

# Terminal 2: Frontend Dashboard (http://localhost:5173)
npm --prefix frontend run dev
```

## 2. Production Deployment (Railway, single service, SQLite on a volume)

The backend runs on **SQLite only** (`node:sqlite`). Production keeps the database file on a Railway
persistent volume so it survives redeploys. The same container serves the built frontend.

1. `railway login`, then from the repo root: `railway init` (or `railway link`).
2. Add a volume mounted at **`/data`** (`railway volume add --mount-path /data`).
3. Set variables (never commit them):
   - `JWT_SECRET` (>= 32 random chars)
   - `TMS_API_KEY` (create a dedicated tenant: `POST /v1/sandbox/tenants`)
   - `JUDGE_PASSWORD` (judge login `judge@dellivery.demo`, role OPS_MANAGER, can run the demo)
   - optional `ADMIN_EMAIL` / `ADMIN_PASSWORD`, `TMS_WEBHOOK_SECRET`, `LLM_API_KEY`
   - set by the Dockerfile: `NODE_ENV=production`, `SERVE_FRONTEND=true`, `DATABASE_URL=file:/data/dellivery.db`
4. `railway up`. On first boot with an empty volume the server pulls the tenant's NDRs from the TMS in the background.
5. Optional: register the webhook so fresh NDRs auto-start:
   `POST {TMS}/v1/webhooks {"url":"https://<app>/api/tms/webhook?token=<TMS_WEBHOOK_SECRET>"}`

In production the dev demo accounts (`admin@dellivery.in` etc.) are **not** created and self-registration is off.

## 3. Docker Compose (local)
```bash
JWT_SECRET=$(openssl rand -hex 32) TMS_API_KEY=... JUDGE_PASSWORD=... docker compose up --build
```

## 4. Troubleshooting
- **PowerShell script policy on Windows**: use `npm.cmd` instead of `npm`.
- **TMS 429 rate limited**: Client automatically throttles to 30 RPM per API key and respects `Retry-After`.
- **TMS write stuck in `RECONCILIATION_REQUIRED`**: Open `/tms` and click **Reconcile**; the system checks `GET /v1/shipments/:awb` before retrying so shipments are never double-booked.
- **No `LLM_API_KEY` set**: Platform runs in clearly labelled `deterministic_dev` NLU mode so all 4 languages and guardrails work deterministically offline.
