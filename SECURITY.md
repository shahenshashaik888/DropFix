# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **DropFix**, please do **not** open a public issue containing exploit details or sensitive data.

Instead, report it privately via GitHub Security Advisories for this repository, including:
- A clear description of the issue and its potential impact.
- Steps to reproduce or a minimal proof of concept.
- Any suggested fix or mitigation (optional).

## Security Best Practices

- Never commit `.env` files, `TMS_API_KEY`, `LLM_API_KEY`, `JWT_SECRET`, or webhook secrets to Git.
- Always set a strong random `JWT_SECRET` (at least 32 characters) in production.
- Keep `SEED_DEMO_USERS=false` in production (the default when `NODE_ENV=production`).
- Rotate any credential immediately if it is accidentally exposed.
