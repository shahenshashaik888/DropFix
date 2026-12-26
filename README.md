# DropFix (Dellivery NDR Rescue) — AI-Powered Failed Delivery Recovery Platform

Full-stack logistics recovery platform built for **Dellivery** to rescue failed first-attempt Cash-on-Delivery (NDR) shipments via multilingual AI WhatsApp-style conversations, reliable idempotent TMS write-back, live operations console, and analytics.

## Highlights
- **Data from the live TMS tenant**: `npm --prefix backend run sync:tms` pulls the tenant's 2,000 NDRs (its own AWB prefix) so every case can actually be written back. The file `data/imports/ndr_events.jsonl` uses `DLVSAMPLE…` AWBs that exist in no TMS tenant; write-backs for those 404.
- **Multilingual AI Agent**: English, Hindi, Hinglish, and Tamil with automatic language detection, strict PII masking before LLM calls, two-step confirmation, and safety guardrails (STOP opt-out, abuse polite closure, no discount/refund promises, off-topic redirect, invalid/unserviceable PIN rejection, Sunday date skipping).
- **Evaluation (honest)**: 300/300 on the supplied samples with the original lenient scorer, 289/300 strict, **22/50 on 50 unseen conversations**, 35/40 adversarial. The agent currently runs on regex rules (no LLM key) that are fitted to the sample wording. Details: [docs/evaluation.md](docs/evaluation.md).
- **Run demo**: Dashboard → *Run demo* creates 10 fresh sandbox NDRs and runs them through the real agent and real TMS writes (customer replies simulated and labelled).
- **Auto-start**: fresh NDRs (≤30 min old) arriving via TMS webhook/sync start a conversation automatically when the brand's Auto-Start AI is on. Backlog is never mass-started.
- **Reliable Live TMS Integration**: Connected to `https://d2fx6o52qv8n2b.cloudfront.net` with 30 RPM sliding-window rate limiting, exponential backoff retries, deterministic `Idempotency-Key` headers, local write-operation ledger, and timeout reconciliation.
- **Human Operations Console**: Live NDR queues, active chats, single-reminder enforcement, human takeover (pauses AI), internal notes, and shipment timeline.
- **Exact Evaluation API Contract**: `POST /api/eval/conversations` and `POST /api/eval/conversations/:id/messages`.
- **Database: SQLite** via Node's built-in `node:sqlite` (file set by `DATABASE_URL=file:...`; on Railway it lives on a persistent volume). `prisma/schema.prisma` documents a Postgres schema but is **not used at runtime**; a `postgresql://` URL is rejected at startup.

## Quick Start
```bash
npm --prefix backend run seed
npm --prefix backend run sync:tms -- --replace-file-imports   # needs TMS_API_KEY in .env
npm --prefix backend run dev     # http://localhost:5000
npm --prefix frontend run dev    # http://localhost:5173
```

### Demo Credentials (local dev only; not created when NODE_ENV=production)
- **Admin**: `admin@dellivery.in` / `Admin@123`
- **Ops Manager**: `ops@dellivery.in` / `Ops@123`
- **Support Agent**: `agent@dellivery.in` / `Agent@123`

## Documentation
- [Discovery](docs/discovery.md)
- [Architecture](docs/architecture.md)
- [API Reference](docs/api.md)
- [Evaluation Report](docs/evaluation.md)
- [Deployment Guide](docs/deployment.md)

## Tests & Evaluation
```bash
npm --prefix backend test
npm --prefix backend run eval       # original lenient harness (300 samples)
npm --prefix backend run eval:all   # honest: lenient + strict on 300, 50 unseen, 40 adversarial
```

## Contributing & Security
- See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, checks, and PR guidelines.
- See [SECURITY.md](SECURITY.md) for reporting vulnerabilities and secret-handling rules.

## License
Distributed under the [MIT License](LICENSE).
