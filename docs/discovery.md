# Discovery Document — Dellivery NDR Rescue

## 1. Business Context
- **Organization**: Dellivery (last-mile logistics platform serving ~2,000 D2C brands).
- **Stakeholders** (from `client_brief.md` & `kickoff_transcript.md`):
  - **Ritu Malhotra** — Head of Last-Mile Operations (Pilot sponsor)
  - **Karan** — TMS Engineer (API integration, rate limits, idempotency, pincode validation)
  - **Fatima** — NDR Desk Lead (40-person Gurugram desk, languages, customer edge cases)
- **Core Problem**:
  - ~18% of Cash-on-Delivery (COD) orders fail on the first delivery attempt (Non-Delivery Report / NDR).
  - Manual spreadsheet calling reaches only ~35% of customers, often too late (after courier flags RTO).
  - Each RTO costs **₹150–₹200** in two-way freight.
- **4-Week Pilot Targets**:
  - RTO rate on pilot brands: **31% → <24%**
  - Re-attempt success rate: **>70%**
  - Median time to resolve: **<2 hours**
  - First customer outreach SLA: **<30 minutes** from NDR attempt
  - Cost per rescued shipment: target **≤ ₹10** (operational AI + messaging cost)

## 2. Pilot Dataset Audit (`data/imports/`)
- **`ndr_events.jsonl`**: **2,000 unique NDR events** (`DLVSAMPLE100000`–`DLVSAMPLE101999`, all `COD`).
  - Reason codes:
    - `CUSTOMER_NOT_REACHABLE`: 757 (37.85%)
    - `ADDRESS_ISSUE`: 462 (23.10%)
    - `FUTURE_DELIVERY_REQUESTED`: 270 (13.50%)
    - `CUSTOMER_REFUSED`: 266 (13.30%)
    - `COD_NOT_READY`: 245 (12.25%)
  - Brands (10): `The Souled Store` (232), `Bombay Shaving Co` (215), `boAt` (201), `Lenskart Lite` (201), `Sugar Cosmetics` (200), `Snitch` (199), `Wakefit` (198), `Bewakoof` (196), `Plum` (194), `Mamaearth` (164).
- **`sample_conversations.jsonl`**: **300 labeled conversations** for evaluation:
  - Languages: `en` (94), `hinglish` (88), `hi` (69), `ta` (49).
  - Gold actions: `reattempt` (97), `address_update` (55; 11 include `must_reject_pincode`), `prepaid` (31), `rto` (26), `no_reply` (21), `close_politely` (20), `redirect` (18), `no_promise` (17), `opt_out` (15).

## 3. Verified Live TMS Contract
Base URL: `https://d2fx6o52qv8n2b.cloudfront.net`
- Auth: `Authorization: Bearer <api_key>` (tenant created via `POST /v1/sandbox/tenants {"name"}`).
- Rate Limit: **30 requests/minute per API key** (`429` + `Retry-After`).
- Reliability: Random HTTP `5xx` errors and possible lost responses on writes.
- Pagination: `GET /v1/ndr?status=open|closed&page=1&per_page=50` → `{ data, page, per_page, total, next_page }`.
- Shipment detail: `GET /v1/shipments/{awb}` → `{ awb, brand, status, payment_mode, cod_amount, address, next_attempt, opted_out, timeline }`.
- Pincode serviceability: `GET /v1/pincodes/{pincode}` → `{ pincode, valid, serviceable }` (must call before address update).
- Write endpoints (all accept `Idempotency-Key` header):
  - `POST /v1/shipments/{awb}/reattempt` → `{"date":"YYYY-MM-DD","slot":"morning|afternoon|evening","note":"..."}`
  - `POST /v1/shipments/{awb}/address` → `{"line1","landmark","city","pincode"}`
  - `POST /v1/shipments/{awb}/payment-mode` → `{"mode":"prepaid"}`
  - `POST /v1/shipments/{awb}/rto` → `{"reason"}`
  - `POST /v1/shipments/{awb}/opt-out` → `{}`
- Date constraint: Re-attempt dates must be **today to +3 days (IST)** and **never Sunday**.
- Webhooks: `POST /v1/webhooks {"url"}` (unreliable; poll `/v1/ndr` as primary source of truth).
- Sandbox helper: `POST /v1/sandbox/ndr {"reason_code","language","customer_name"}`.

## 4. Legal, Safety & Policy Constraints
1. **No PII in LLM prompts or logs**: Mask phone numbers, full street addresses, and personal identifiers before sending context to external LLM providers. Restore sanitized structured slots only on backend write-back.
2. **STOP / Opt-out**: Immediately call `POST /v1/shipments/{awb}/opt-out`, record in `customer_communication_preferences`, suppress all future automated messages and reminders, send one brief confirmation only.
3. **No unauthorized promises**: Never promise discounts, refunds, free delivery, or unverified dates.
4. **Abuse handling**: Respond politely once without arguing, offer human ops contact, do **not** execute TMS write-back, and flag/close conversation.
5. **Single reminder cap**: Maximum 1 automated reminder on `no_reply`, then escalate to human ops queue.
6. **Never double-book**: Always send deterministic `Idempotency-Key`, persist write-operation ledger before calling TMS, and reconcile via `GET /v1/shipments/{awb}` after any ambiguous timeout or network error before retrying.
7. **Confirmation before write-back**: Confirm customer-provided re-attempt date/slot, corrected address/pincode, prepaid switch, or refusal/RTO before executing TMS write-back.
8. **Human takeover**: Immediately pause AI automation while an operator holds control of the conversation.
