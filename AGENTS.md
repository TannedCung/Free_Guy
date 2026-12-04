# AGENTS.md

## Mandatory Documentation & Status Rule

> **IMPORTANT:** **All docs with status** (progress trackers, build logs, migration checklists, architecture status reports, PRDs with status) **MUST be saved and published in the MyArtifact docs/wiki folder** under project `free-guy` (via the `myartifact` MCP tools or CLI `node "/home/tannedcung/side_proj/MyArtifact/dist/cli/cli.js" push ... --project free-guy --category <roadmaps/progress|architecture/platform|docs>`), indexed in `~/.myartifact/index.md`, and linked from `[[free-guy-docs-station]]`. Do **not** create or accumulate status/progress Markdown files inside this repository.

## Architecture overview

This is a production monorepo for the Free Guy generative agents simulation platform:

| Component | Path | Tech | Local Dev Command |
|---|---|---|---|
| **Web SPA** | `apps/web/` | React 19, Vite 7, TypeScript, Phaser 3, Three.js | `npm run dev` (port 3000) |
| **API & Channels + Sim Worker** | `apps/api/` | Python 3.12, Django 5.2 LTS, DRF, Channels/Daphne | `DJANGO_ENV=development python manage.py runserver 0.0.0.0:8000` & `python manage.py run_sim_worker` |
| **3D Simulation Engine (v2)** | `apps/sim-v2/` | Python 3.12, FastAPI, Asyncio, Uvicorn | `uvicorn backend.api.main:app --reload --port 8001` |
| **2D Reverie Simulation Engine** | `apps/sim-legacy/` | Python 3.12, Django 5.2 ORM, Qdrant, OpenAI/vLLM/Ollama | Run via `apps/api/manage.py run_sim_worker` |
| **Unity 6 Client** | `clients/unity/` | Unity 6 LTS URP WebGPU/WebGL2 | `./scripts/build_unity_web_headless.sh` |
| **Canonical Region Specs** | `packages/regions/` | GIS/3D JSON & YAML specs (`na_hang`) | Single source of truth for Three.js, Unity, and `sim-v2` |
| **World Tools** | `packages/world-tools/` | `tools.gis_to_unity`, `tools.dcc_blender`, `na_hang_ghibli` | `pip install -e packages/world-tools` |
| **Rust Acceleration Crates** | `crates/` | Cargo workspace (`PyO3` `abi3-py310` `.abi3.so`) | `cd crates && RUSTFLAGS="" cargo build --release` |

## Cloud Deployment Topology

- **Frontend (`apps/web/`)**: Deployed to **Vercel** (static Vite SPA + `/api/v1/*` and `/accounts/*` rewrites). Heavy binary media (`na_hang_audio/`, `the_ville/visuals/`, `ghibli-kit/`, `unity-build/`) is externalized to **Cloudflare R2** via `VITE_ASSET_BASE_URL`.
- **Django API + Reverie Worker (`apps/api/` + `apps/sim-legacy/`)**: Deployed to **Fly.io** (`infra/fly/fly.api.toml`) with separate `web` (Daphne ASGI) and `worker` (`manage.py run_sim_worker`) process groups.
- **FastAPI 3D Engine (`apps/sim-v2/`)**: Deployed to **Fly.io** (`infra/fly/fly.sim-v2.toml`) with `FASTAPI_REQUIRE_JWT=1`.
- **Managed Services**: PostgreSQL 16 (`DATABASE_URL`), Upstash Redis (`REDIS_URL=rediss://...`), Qdrant Cloud (`QDRANT_URL` + `QDRANT_API_KEY`), Cloudflare R2 (`scripts/sync_assets_r2.py`).

## Prerequisites for running services locally

- **Python**: Standardized on **Python 3.12** across all services (`apps/api`, `apps/sim-v2`, `apps/sim-legacy`, `packages/world-tools`).
- **Node**: Standardized on **Node 22** (`apps/web`). Use `npm ci` to install.
- **Redis**: Required for Django Channels & worker pub/sub (`REDIS_URL=redis://localhost:6379`).
- **SQLite**: Default dev database when `DATABASE_URL` is omitted (never commit `*.sqlite3`).
- **Environment**: Copy `.env.example` to `.env` at repo root and set `DJANGO_SECRET_KEY`.

## Lint / Typecheck / Test commands

See `.github/workflows/ci.yml` for canonical CI checks:

- **API Django check & migrations**:
  `cd apps/api && DJANGO_SECRET_KEY=dev DJANGO_ENV=development .venv/bin/python manage.py check && .venv/bin/python manage.py makemigrations --check --dry-run`
- **API tests**:
  `cd apps/api && DJANGO_SECRET_KEY=dev DJANGO_ENV=development .venv/bin/python manage.py test translator.tests`
- **Sim Legacy lint / typecheck / tests**:
  `cd apps/sim-legacy && .venv/bin/python -m ruff check . && .venv/bin/python -m mypy . && .venv/bin/python -m pytest`
- **Sim V2 tests**:
  `cd apps/sim-v2 && .venv/bin/python -m pytest`
- **Web lint / typecheck / tests / build**:
  `cd apps/web && npx eslint . && npx tsc --noEmit && npx vitest run && npm run build`

## Available skills

- `skills/cloud_agents_starter_skill.md` — setup, login, smoke checks, and service workflows.
- `skills/build_3d_map/SKILL.md` — stylized 3D Studio Ghibli & Nintendo-style world building in Three.js & Unity.

## Default workflow for agents

1. Read `skills/cloud_agents_starter_skill.md`.
2. Follow the relevant section for the area you are changing (`apps/web`, `apps/api`, `apps/sim-v2`, `apps/sim-legacy`).
3. Prefer targeted tests over full-suite runs during iteration, then run full checks before committing.
4. Any doc containing status/progress/checklists MUST be published to **MyArtifact** (`--project free-guy`) per the top rule above.
