# Contributing to Free Guy

Thank you for contributing to **Free Guy**! Please follow the environment and workflow conventions below so local builds and CI stay clean.

## 1. Repository Architecture & Virtual Environments

All Python services standardize on **Python 3.12** and **Django 5.2 LTS**, alongside **Node 22** for the web SPA:

| Area | Path | Stack | Environment |
|---|---|---|---|
| **Web SPA & 2D/3D Clients** | `apps/web/` | React 19, TypeScript, Vite 7, Phaser 3, Three.js | `cd apps/web && npm ci` |
| **Platform API & Worker** | `apps/api/` | Django 5.2 LTS, DRF, Channels/Daphne, `run_sim_worker` | `apps/api/.venv/` (Python 3.12) |
| **2D Reverie Engine** | `apps/sim-legacy/` | Reverie cognition modules (`pip install -e apps/sim-legacy`) | `apps/api/.venv/` (Python 3.12) |
| **3D Spatial Sim Engine** | `apps/sim-v2/` | FastAPI v2, Pydantic, async simulation engine | `apps/sim-v2/.venv/` (Python 3.12) |
| **GIS & 3D Asset Tools** | `packages/world-tools/` | `gis_to_unity`, `dcc_blender`, `na_hang_ghibli` | `apps/sim-v2/.venv/` (`pip install -e packages/world-tools`) |
| **Unity 6 Client** | `clients/unity/` | Unity 6 LTS URP WebGPU/WebGL2 (`glTFast`) | Unity 6 (`./scripts/build_unity_web_headless.sh`) |

See [`AGENTS.md`](./AGENTS.md) and [`skills/cloud_agents_starter_skill.md`](./skills/cloud_agents_starter_skill.md) for detailed environment bootstrap steps.

## 2. Pre-Commit Hooks

Install pre-commit once from the root environment before committing:

```bash
pre-commit install
```

Configured hooks (`.pre-commit-config.yaml`) enforce:
- Trailing whitespace, end-of-file newline, JSON/TOML/YAML syntax, and merge-conflict checks
- `gitleaks` secret detection & `detect-private-key`
- Large file guard (`--maxkb=1000`)
- `ruff` + `ruff-format` on `apps/sim-legacy/` and `apps/api/`
- `mypy` on `apps/sim-legacy/`
- `ESLint` on `apps/web/src/`

## 3. Verification Checks Before Opening a PR

Run the checks relevant to the area you modified:

```bash
# Web SPA (React + Three.js + Phaser)
cd apps/web && npx tsc --noEmit && npx eslint . && npx vitest run && npm run build && npm audit --omit=dev

# Platform API & Worker (Django 5.2 LTS)
ruff check --config apps/api/pyproject.toml apps/api
cd apps/api && DJANGO_ENV=development .venv/bin/python manage.py check
cd apps/api && DJANGO_ENV=development .venv/bin/python manage.py makemigrations --check --dry-run
cd apps/api && DJANGO_ENV=development .venv/bin/python manage.py test translator.tests

# FastAPI v2 + GIS + Shared 39-GLB Pipeline
apps/sim-v2/.venv/bin/python -m pytest packages/world-tools/gis_to_unity/tests/ apps/sim-v2/tests/ -v

# 2D Reverie Simulation Engine
cd apps/sim-legacy && ../../apps/api/.venv/bin/python -m ruff check . && ../../apps/api/.venv/bin/python -m mypy . && OPENAI_API_KEY=test-key ../../apps/api/.venv/bin/python -m pytest
```

## 4. Large Binary Assets Discipline

Do **not** commit generated Unity WebGL bundles (`apps/web/public/unity-build/`), generated `.glb` binaries (`apps/web/public/ghibli-kit/`, `clients/unity/Assets/_FreeGuy/Art/Models/`), regional audio/tileset media (`apps/api/static_dirs/assets/na_hang_audio/`, `the_ville/visuals/`), compiled `.so` / Rust `target/` caches, or local SQLite databases (`*.sqlite3`). Sync heavy media via Cloudflare R2 (`scripts/sync_assets_r2.py`), author 3D assets via Python generators in `packages/world-tools/dcc_blender/`, and compile GIS bundles via `packages/world-tools/gis_to_unity/compile_region.py`.

## 5. Pull Requests

- Target `main` from a descriptive feature branch (`feat/...`, `fix/...`, `perf/...`, `docs/...`).
- Publish any status/progress docs in **MyArtifact** (`--project free-guy`) per [`AGENTS.md`](./AGENTS.md).
