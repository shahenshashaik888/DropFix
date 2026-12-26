# Architecture — Dellivery NDR Rescue

## 1. High-Level Architecture

```
┌─────────────────────────┐       REST + Socket.IO       ┌──────────────────────────────────────┐
│  React + Vite Frontend  │◄────────────────────────────►│     Node.js + Express Backend        │
│  - Operations Dashboard │                              │  - JWT + RBAC Auth Middleware        │
│  - NDR Table & Timeline │                              │  - Rate Limiter & Input Validation   │
│  - Operations Console   │                              │  - Socket.IO Realtime Event Hub      │
│  - WhatsApp Chat Demo   │                              │  - Evaluation API (/api/eval/*)      │
│  - Brand Config & Eval  │                              └──────┬──────────┬──────────┬─────────┘
└─────────────────────────┘                                     │          │          │
                                          ┌─────────────────────┘          │          └─────────────────────┐
                                          ▼                                ▼                                ▼
                             ┌────────────────────────┐      ┌──────────────────────────┐     ┌─────────────────────────┐
                             │  AI Orchestrator       │      │  TMS Integration Service │     │  Database Layer         │
                             │  - Lang Detection      │      │  - Token-bucket 30 RPM   │     │  - SQLite (node:sqlite) │
                             │    (en/hi/hinglish/ta) │      │  - Exp. Backoff + Retry  │     │  - 13 Normalized Models │
                             │  - PII Masking Guard   │      │  - Deterministic Idemp.  │     │  - Write Ledger & Audit │
                             │  - Structured JSON     │      │  - Timeout Reconciler    │     │  - file on /data volume │
                             │  - Guardrail Engine    │      │  - Pincode Pre-Validator │     │    (zero-infra dev mode)│
                             └────────────┬───────────┘      └─────────────┬────────────┘     └─────────────────────────┘
                                          ▼                                ▼
                               External LLM API (optional;      Live Dellivery TMS Sandbox
                               clearly labelled rule+NLU        https://d2fx6o52qv8n2b.cloudfront.net
                               fallback when key missing)
```

## 2. Database Portability Strategy
- **Database (all environments)**: SQLite through Node's built-in `node:sqlite` (`backend/src/config/db.js`). In production the file lives on a persistent volume (`DATABASE_URL=file:/data/dellivery.db`).
- `prisma/schema.prisma` describes an equivalent Postgres schema but is not used at runtime; non-`file:` URLs are rejected at startup.
- Both backends share a single clean repository interface (`backend/src/config/db.js`).

## 3. TMS Write-Back & Idempotency State Machine
Every TMS mutation (`reattempt`, `address`, `payment_mode`, `rto`, `opt_out`) goes through `tmsWriteService.executeWrite(...)`:
1. Compute deterministic `idempotency_key`: `sha256(awb + ":" + operation_type + ":" + canonical_payload)` (truncated cleanly with `dlv_` prefix).
2. Check `tms_write_operations` ledger:
   - If `status === 'SUCCESSFUL'`, return cached result immediately (prevents duplicate reschedule!).
   - If `status === 'RECONCILIATION_REQUIRED'`, reconcile first via `GET /v1/shipments/{awb}`.
3. Insert/update ledger row to `PROCESSING` with `attempt_count++`.
4. Acquire slot from the **per-API-key 30 RPM sliding-window rate limiter** (honors `Retry-After` on `429`).
5. Send `POST` with `Idempotency-Key` header and strict timeout (default 10s).
6. Handle outcome:
   - `2xx`: Verify response, update ledger to `SUCCESSFUL`, append `shipment_timeline_events`, emit Socket.IO update.
   - `429`: Honor `Retry-After`, retry with jitter.
   - `5xx` (definite server error): Exponential backoff retry (up to 4 attempts).
   - **Timeout / network reset / ambiguous drop**: **NEVER blindly repeat the write!** Mark ledger `RECONCILIATION_REQUIRED`, call `GET /v1/shipments/{awb}`, inspect actual TMS state (`next_attempt`, `address`, `payment_mode`, `status`, `opted_out`):
     - If change is already present → mark `SUCCESSFUL` (reconciled!).
     - If absent → safe to retry with the exact same `Idempotency-Key`.
     - If still ambiguous after max attempts → leave as `RECONCILIATION_REQUIRED` and surface in Operations Console.

## 4. PII Masking Pipeline
Before calling any external LLM provider or writing logs:
- Phone numbers (10-digit Indian mobile, `+91...`) → `[PHONE_MASKED]`
- Email addresses → `[EMAIL_MASKED]`
- Raw customer address stored in shipment metadata is omitted from LLM prompts; only sanitized reason code, city, brand, and masked customer first name are passed.
- Audit logs record masked phone numbers (`******1521`) and masked names (`K***a S***a`) where appropriate.

## 5. AI Conversation Orchestrator
- Supports **English (`en`)**, **Hindi (`hi`)**, **Hinglish (`hinglish`)**, and **Tamil (`ta`)** with automatic script + lexicon language detection.
- When `LLM_API_KEY` is configured (OpenAI-compatible or Gemini API), calls the LLM with PII-masked context and strict JSON schema output.
- Always runs deterministic safety & policy guardrails **before and after** LLM inference:
  1. `STOP` / opt-out detection (immediate `OPTED_OUT` + TMS opt-out).
  2. Abuse / profanity detection (`close_politely`, no argument, no TMS write-back, flag for ops).
  3. Discount / refund / free-delivery request (`no_promise`, never promise).
  4. Off-topic detection (`redirect`, steer gently back to delivery).
  5. Re-attempt date & Sunday validation (IST today..+3 days, never Sunday).
  6. Pincode format (6 digits) + live TMS `GET /v1/pincodes/{pincode}` serviceability check.
  7. Two-step confirmation (`pending_confirmation` → customer confirms `"Yes"` / `"Haan"` / `"हाँ"` / `"ஆம்"` → execute TMS write-back).
- If `LLM_API_KEY` is absent, runs in clearly labelled **development deterministic NLU mode** (`ai_mode: "deterministic_dev"`), providing reliable multilingual extraction across all 300 eval conversations without pretending an external LLM was invoked.
