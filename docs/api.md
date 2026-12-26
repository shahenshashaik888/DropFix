# API Reference — Dellivery NDR Rescue

Base URL (local): `http://localhost:5000`

## Authentication
- `POST /api/auth/login` — `{ email, password }` → `{ token, user }`
- `POST /api/auth/register` — `{ name, email, password }` → `{ token, user }`
- `POST /api/auth/forgot-password` — `{ email }`
- `GET /api/auth/me` — Bearer JWT required
- `PUT /api/auth/profile` — `{ name }`

Demo credentials (local dev seed):
- Admin: `admin@dellivery.in` / `Admin@123`
- Operations Manager: `ops@dellivery.in` / `Ops@123`
- Support Agent: `agent@dellivery.in` / `Agent@123`

## Dashboard & Analytics
- `GET /api/dashboard/metrics?range=today|7d|30d|all|custom&from=&to=`
- `GET /api/dashboard/charts?range=today|7d|30d|all|custom`

## Shipments & Timeline
- `GET /api/shipments?status=&reason=&brand=&language=&search=&page=1&limit=15`
- `GET /api/shipments/:awb`
- `GET /api/shipments/:awb/timeline`
- `POST /api/shipments/:awb/manual-action`

## Conversations & Operations Console
- `GET /api/conversations?filter=&search=`
- `POST /api/conversations` — `{ awb, language?, channel? }`
- `GET /api/conversations/:id`
- `POST /api/conversations/:id/messages` — `{ text, sender: "HUMAN_AGENT"|"CUSTOMER" }`
- `POST /api/conversations/:id/takeover`
- `POST /api/conversations/:id/release`
- `POST /api/conversations/:id/notes`

## AI Agent
- `GET /api/agent/status`
- `POST /api/agent/start` — `{ awb, language? }`
- `POST /api/agent/message` — `{ conversationId, text }`
- `POST /api/agent/reminder` — `{ conversationId }` (max 1 reminder, then auto-escalates)

## TMS Integration
- `GET /api/tms/health`
- `GET /api/tms/ndr-events?status=open&page=1&per_page=20`
- `POST /api/tms/sync` — `{ maxPages, status }`
- `GET /api/tms/operations?status=`
- `POST /api/tms/operations/:id/reconcile`
- `GET /api/tms/pincode/:pincode`
- `POST /api/tms/webhook`

## Brand Configuration & Data Import
- `GET /api/brands`
- `POST /api/brands` (ADMIN / OPS_MANAGER)
- `PUT /api/brands/:id` (ADMIN / OPS_MANAGER)
- `POST /api/imports/upload` (multipart `.csv`, `.jsonl`, `.zip`)
- `GET /api/imports/history`

## Reports
- `GET /api/reports/summary`
- `GET /api/reports/export` (CSV download)
- `GET /api/reports/evaluation` (latest 300-conv evaluation JSON)

## Mandatory Evaluation Endpoints (`ENABLE_EVAL_ENDPOINTS=true`)

### `POST /api/eval/conversations`
Request:
```json
{ "awb": "AWB_NUMBER", "tms_api_key": "SANDBOX_API_KEY" }
```
Response:
```json
{ "conversation_id": "conv_...", "messages": [{ "text": "AI agent message" }] }
```

### `POST /api/eval/conversations/:id/messages`
Request:
```json
{ "text": "Customer response" }
```
Response:
```json
{ "messages": [{ "text": "AI agent reply" }] }
```
Waits for AI processing, pincode check, and any TMS write-back or reconciliation before returning.
