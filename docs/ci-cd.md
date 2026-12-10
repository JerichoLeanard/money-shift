# Money Shift — CI/CD & Automation Architecture (Phase 9)

## 1. Pipeline Overview

Money Shift uses **GitHub Actions** (`.github/workflows/ci.yml`) on free GitHub-hosted `ubuntu-latest` runners to enforce automated quality gates on every `push` to `main` and every `pull_request` targeting `main`.

| Parallel Job | Runner & Services | Quality Gates Enforced |
| :--- | :--- | :--- |
| **`backend`** | `ubuntu-latest` + `postgres:16-alpine` service container (`pg_isready` healthcheck) | `npm ci`, isolated `moneyshift_test` provisioning, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` (**42 tests**), `npm run build` |
| **`frontend`** | `ubuntu-latest` | `npm ci`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` (**19 tests**), `npm run build` (Vite production bundle) |
| **`docker-and-edge`** | `ubuntu-latest` + Docker Buildx (GHA layer cache) | Multi-stage `backend/Dockerfile` (`target: production`), multi-stage `frontend/Dockerfile` (`target: production`), and `nginx -t` inside the built image |

---

## 2. Reliability, Security & Speed Controls

- **Least-Privilege Workflow Token:** Declares `permissions: contents: read` at the workflow root so the ephemeral `GITHUB_TOKEN` has read-only repository access.
- **Deterministic Dependency Resolution:** Commits both `backend/package-lock.json` and `frontend/package-lock.json` and installs via `npm ci` with `actions/setup-node` lockfile caching.
- **Real PostgreSQL 16 Integration Execution:** Runs a live `postgres:16-alpine` service container with a `pg_isready` healthcheck, provisions `moneyshift_test`, and runs all 17 HTTP + SQL integration tests alongside 25 domain unit tests.
- **Smart Concurrency Cancellation:** Uses `cancel-in-progress: ${{ github.event_name == 'pull_request' }}` so superseded PR commits cancel immediately while in-flight `main` runs always complete.
- **Container & Nginx Edge Validation:** Builds both multi-stage `production` Docker targets and executes `nginx -t` inside `money-shift-frontend:ci` so broken Dockerfiles or Nginx directives cannot merge to `main`.

---

## 3. Running All CI Checks Locally Inside Docker

Because host machines require zero local Node.js installation, every CI check can be run identically inside Docker Compose:

```bash
# Backend gates
docker compose exec backend npm run lint
docker compose exec backend npm run format:check
docker compose exec backend npm run typecheck
docker compose exec backend npm test
docker compose exec backend npm run build

# Frontend gates
docker compose exec frontend npm run lint
docker compose exec frontend npm run format:check
docker compose exec frontend npm run typecheck
docker compose exec frontend npm test
docker compose exec frontend npm run build

# Production Docker & Nginx validation
docker build --target production -t money-shift-backend:ci ./backend
docker build --target production -t money-shift-frontend:ci ./frontend
docker run --rm --entrypoint nginx money-shift-frontend:ci -t
```

---

## 4. Phase 10 Deployment Hooks

The `docker-and-edge` job builds both production images with Docker Buildx. In Phase 10 (Cloud Hosting & Deployment), deployment jobs can depend on `needs: [backend, frontend, docker-and-edge]` on `push` to `main` using scoped GitHub Environment secrets without modifying the core CI gates.
