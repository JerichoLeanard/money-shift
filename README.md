# Money Shift

[![CI](https://github.com/JerichoLeanard/money-shift/actions/workflows/ci.yml/badge.svg)](https://github.com/JerichoLeanard/money-shift/actions/workflows/ci.yml)

Predictive personal finance ledger and deterministic cashflow forecasting platform.

## Tech Stack
- **Backend:** Node.js 22, TypeScript, Express, `pg` (PostgreSQL driver)
- **Database:** PostgreSQL 16 (integer minor-unit `BIGINT` storage in centavos)
- **Frontend:** React 18, TypeScript, Vite, Installable PWA (Web App Manifest + Service Worker)
- **Infrastructure:** Docker & Docker Compose

## Quick Start (Zero Local Runtime Required)

### Host Prerequisites
1. **Git**
2. **Docker Runtime:**
   - **Windows 11:** WSL 2 (Ubuntu) + Docker Desktop (WSL 2 backend enabled). Store the repo inside your WSL 2 filesystem (e.g., `~/projects/money-shift`), not `/mnt/c/`.
   - **macOS:** Docker Desktop or Colima.
   - **Linux:** Docker Engine + Docker Compose v2 plugin.

### Run Locally
```bash
git clone <your-repo-url>
cd money-shift
cp .env.example .env
docker compose up --build
```

- **Frontend:** http://localhost:5173
- **Backend Health Check:** http://localhost:4000/api/v1/health

### Reset Development Database
```bash
docker compose down -v
docker compose up --build
```

## Documentation
- [Requirements Specification](docs/requirements.md)
- [System Architecture & ERD](docs/architecture.md)
- [REST API Contract](docs/api-spec.md)

- [Testing & QA Architecture](docs/testing.md)
- [Security & Performance Hardening](docs/security-performance.md)
- [CI/CD & Automation Architecture](docs/ci-cd.md)
