# Contributing to DropFix

Thank you for your interest in contributing to **DropFix** (Dellivery NDR Rescue)!

## Getting Started

1. **Requirements**: Node.js `>= 22.13` (uses built-in `node:sqlite`).
2. **Fork and clone** the repository:
   ```bash
   git clone https://github.com/shahenshashaik888/DropFix.git
   cd DropFix
   ```
3. **Install dependencies**:
   ```bash
   npm run install:all
   ```
4. **Configure environment**:
   ```bash
   cp .env.example .env
   ```
   Fill in `TMS_API_KEY` (and optional `LLM_API_KEY`). **Never commit `.env` or any API keys.**
5. **Seed and run**:
   ```bash
   npm run seed
   npm run dev:backend   # http://localhost:5000
   npm run dev:frontend  # http://localhost:5173
   ```

## Running Checks

Before opening a pull request, make sure these pass:

```bash
npm --prefix backend test
npm --prefix frontend run build
```

You can also run the evaluation suite:

```bash
npm --prefix backend run eval:all
```

## Pull Request Guidelines

- Create a focused feature branch off `main` (or the default branch).
- Keep commits small, clear, and descriptive.
- Do not commit secrets, `.env` files, or local SQLite database files (`data/*.db`).
- Include tests for bug fixes or new behavior where appropriate.
- Update relevant documentation under `docs/` or `README.md` if behavior or setup changes.

## Reporting Issues

Use the [GitHub Issue Templates](.github/ISSUE_TEMPLATE/) to report bugs or propose features.
