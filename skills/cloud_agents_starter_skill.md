# Cloud Agents Starter Skill (Run + Test)

Use this skill for first-pass setup and execution in this repo.

## 1) Fast environment bootstrap

From repo root:

- Ensure env file exists:
  - `cp .env.example .env` (only if `.env` is missing; set `DJANGO_SECRET_KEY` to a 50+ char key)
- Install Python deps for Django API + 2D Reverie worker (`apps/api` + `apps/sim-legacy`):
  - `python3.12 -m venv apps/api/.venv`
  - `apps/api/.venv/bin/pip install -r apps/api/requirements.txt -e apps/sim-legacy`
- Install Python deps for FastAPI 3D engine & GIS compiler (`apps/sim-v2` + `packages/world-tools`):
  - `python3.12 -m venv apps/sim-v2/.venv`
  - `apps/sim-v2/.venv/bin/pip install -e packages/world-tools -e "apps/sim-v2[dev]"`
- Install web SPA deps:
  - `cd apps/web && npm ci`

Notes:

- `DJANGO_SECRET_KEY` must be set; Django fails fast if missing (`production` also enforces 50+ chars, PostgreSQL `DATABASE_URL`, and non-wildcard `DJANGO_ALLOWED_HOSTS`).
- Prefer venv binaries (`apps/api/.venv/bin/python`, `apps/sim-v2/.venv/bin/python`) over system Python.
- If you do not need OpenAI, keep `LLM_PROVIDER=ollama` in `.env` (for unit tests, `OPENAI_API_KEY=test-key` suffices).

## 2) Start app services (common workflow)

### Option A: local dev servers (fast for code iteration)

1. Terminal 1 — Django 5.2 LTS API (`apps/api`):
   - `cd apps/api && DJANGO_ENV=development .venv/bin/python manage.py migrate`
   - `cd apps/api && DJANGO_ENV=development .venv/bin/python manage.py runserver 0.0.0.0:8000`
2. Terminal 2 — Dedicated 2D Reverie simulation worker (recommended) OR set `SIM_RUNNER_IN_PROCESS=1`:
   - `cd apps/api && DJANGO_ENV=development .venv/bin/python manage.py run_sim_worker`
3. Terminal 3 — FastAPI 3D simulation engine (`apps/sim-v2`):
   - `cd apps/sim-v2 && .venv/bin/python -m uvicorn backend.api.main:app --reload --port 8001`
4. Terminal 4 — Vite SPA (`apps/web`):
   - `cd apps/web && npm run dev -- --host 0.0.0.0 --port 3000`

### Option B: docker-compose (Postgres/Redis/Qdrant parity)

- `docker compose up --build` (adds `nginx`, `api`, `sim_worker`, `sim-v2`, `web`, `db`, `redis`, `qdrant` bound to `127.0.0.1`)
- Add `--profile gpu` when running local `ollama` / `vllm`.

## 3) Auth / CSRF / WebSocket flow

- Browser login sets `access_token` and `refresh_token` httpOnly cookies (`SameSite=Lax`, `Secure` in prod) plus CSRF token (`/api/v1/auth/csrf/`).
- Unsafe cookie-authenticated requests require `X-CSRFToken`.
- WebSockets authenticate via single-use 30s HMAC tickets minted from `POST /api/v1/simulations/<sim_id>/ws-ticket/` (`?ticket=...`), never raw JWTs in query strings.

## 4) Feature flags / env toggles

- `LLM_PROVIDER=ollama|openai|vllm`
- `SIM_RUNNER_IN_PROCESS=0` (default in production; set `1` only for single-process local dev without `run_sim_worker`)
- `FASTAPI_REQUIRE_JWT=1` (fail-closed in production on `apps/sim-v2`; requires `DJANGO_SECRET_KEY` or `SIM_V2_JWT_SECRET`)
- `VITE_ASSET_BASE_URL` (Cloudflare R2 base URL for `na_hang_audio`, `the_ville/visuals`, `ghibli-kit`, `unity-build`)

## 5) Testing workflows by codebase area

### A) `apps/web/` (React 19 + Vite 7)

- `cd apps/web && npx eslint . && npx tsc --noEmit && npx vitest run && npm run build && npm audit --omit=dev`

### B) `apps/api/` (Django 5.2 LTS API + worker)

- `ruff check --config apps/api/pyproject.toml apps/api`
- `cd apps/api && DJANGO_SECRET_KEY=dev DJANGO_ENV=development .venv/bin/python manage.py check`
- `cd apps/api && DJANGO_SECRET_KEY=dev DJANGO_ENV=development .venv/bin/python manage.py makemigrations --check --dry-run`
- `cd apps/api && DJANGO_SECRET_KEY=dev DJANGO_ENV=development .venv/bin/python manage.py test translator.tests`

### C) `apps/sim-legacy/` (2D Reverie simulation engine)

- `cd apps/sim-legacy && ../../apps/api/.venv/bin/python -m ruff check . && ../../apps/api/.venv/bin/python -m mypy . && OPENAI_API_KEY=test-key ../../apps/api/.venv/bin/python -m pytest`

### D) `packages/world-tools/` & `apps/sim-v2/`

- Compile Na Hang GIS bundle:
  - `apps/sim-v2/.venv/bin/python -m tools.gis_to_unity.compile_region --spec packages/regions/na_hang/region_spec.yaml`
- Run tests:
  - `apps/sim-v2/.venv/bin/python -m pytest packages/world-tools/gis_to_unity/tests/ apps/sim-v2/tests/`
- Build Unity 6 Web headlessly:
  - `./scripts/build_unity_web_headless.sh --with-tests`

## 6) Common failure fixes

- **Django raises `DJANGO_SECRET_KEY environment variable is required`**: Copy `.env.example` to `.env` and set a strong `DJANGO_SECRET_KEY`.
- **`check --deploy` fails without `DATABASE_URL`**: In `DJANGO_ENV=production`, `DATABASE_URL` (PostgreSQL) and explicit `DJANGO_ALLOWED_HOSTS` are mandatory.
- **CORS / CSRF failures in production**: Set `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, and `FRONTEND_URL` to your `https://` SPA origin(s).
- **Large media missing on fresh clone**: Download heavy audio/3D/tileset assets from R2 with `python3 scripts/sync_assets_r2.py download`.
- **Unity WebGL/WebGPU Brotli assets**: `scripts/sync_assets_r2.py upload` sets `Content-Encoding: br` and immutable cache headers automatically.

## 7) Keep this skill updated

Keep command examples synchronized with `AGENTS.md` and `.github/workflows/ci.yml`.
