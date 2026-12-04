# Contributing to Free Guy

Thank you for contributing to **Free Guy**! Please follow the environment and workflow conventions below so local builds and CI stay clean.

## 1. Repository Architecture & Split Virtual Environments

`frontend_server` (**Django 4.2**) and `backend_server` (**Django 2.2**) use incompatible Django versions and **must stay in separate virtual environments**, alongside `backend/` (**FastAPI v2**) and `frontend/` (**React 19 + Vite 7**):

| Area | Path | Stack | Environment |
|---|---|---|---|
| **Web SPA & 2D/3D Clients** | `frontend/` | React 19, TypeScript, Vite 7, Phaser 3, Three.js | `cd frontend && npm ci` |
| **Platform API & Auth** | `frontend_server/` | Django 4.2, DRF, Channels, django-allauth | `frontend_server/.venv/` (Python 3.12) |
| **3D Spatial Sim Engine** | `backend/` | FastAPI v2, Pydantic, async simulation engine | `.venv/` or `backend/.venv/` (Python 3.12) |
| **Legacy Simulation Engine** | `backend_server/` | Django 2.2, Reverie cognition modules | `backend_server/.venv/` (install with `pip install --no-deps -r requirements.txt` if needed) |
| **Unity 6 Client** | `unity_client/` | Unity 6 LTS URP WebGPU/WebGL2 (`glTFast`) | Unity 6 (`./scripts/build_unity_web_headless.sh`) |

See [`AGENTS.md`](./AGENTS.md) and [`skills/cloud_agents_starter_skill.md`](./skills/cloud_agents_starter_skill.md) for detailed environment bootstrap steps.

## 2. Pre-Commit Hooks

Install pre-commit once from the root environment before committing:

```bash
pre-commit install
```

Configured hooks (`.pre-commit-config.yaml`) enforce:
- Trailing whitespace, end-of-file newline, JSON/TOML/YAML syntax, and merge-conflict checks
- `gitleaks` secret detection & `detect-private-key`
- Large file guard (`--maxkb=1000`, excluding regional `.ogg` soundtrack assets)
- `ruff` + `ruff-format` on `backend_server/` and `frontend_server/`
- `mypy` on `backend_server/`
- `ESLint` on `frontend/src/`

## 3. Verification Checks Before Opening a PR

Run the checks relevant to the area you modified:

```bash
# Frontend (React + Three.js + Phaser)
cd frontend && npx tsc --noEmit && npx eslint . && npx vitest run

# Frontend Server (Django 4.2)
cd frontend_server && DJANGO_ENV=development .venv/bin/python manage.py check
cd frontend_server && DJANGO_ENV=development .venv/bin/python manage.py test translator.tests

# FastAPI v2 + GIS + Shared 39-GLB Pipeline
.venv/bin/python -m pytest tools/gis_to_unity/tests/ backend/tests/ -v

# Backend Server (Legacy)
cd backend_server && .venv/bin/ruff check . && .venv/bin/python -m pytest
```

## 4. Large Binary Assets Discipline

Do **not** commit generated Unity WebGL bundles (`frontend/public/unity-build/`), generated `.glb` binaries (`frontend/public/ghibli-kit/`, `unity_client/Assets/_FreeGuy/Art/Models/`), compiled `.so` / Rust `target/` caches, or local SQLite databases (`db.sqlite3`). Author 3D assets via Python generators in `tools/dcc_blender/` and GIS bundles via `tools/gis_to_unity/compile_region.py`.

## 5. Pull Requests

- Target `main` from a descriptive feature branch (`feat/...`, `fix/...`, `perf/...`, `docs/...`).
- Keep commits focused by feature or subsystem.
- For 3D visual or UI changes, attach before/after renders or screenshots and note which checks ran.
