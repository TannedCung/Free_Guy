# Free Guy — Generative Agents Platform

[![CI](https://github.com/TannedCung/Free_Guy/actions/workflows/ci.yml/badge.svg)](https://github.com/TannedCung/Free_Guy/actions/workflows/ci.yml)

<p align="center" width="100%">
<img src="docs/design-system/assets/cover.png" alt="Reverie Pixel Town" style="width: 80%; min-width: 300px; display: block; margin: auto;">
</p>

A multi-agent LLM simulation platform combining the **2D Reverie Town** cognitive architecture with an **interactive 3D Na Hang Tày Valley** world (dual-rendered via **Unity 6 URP WebGPU/WebGL2** and **Three.js**), served through a React 19 SPA, Django 5.2 LTS API + Channels/Worker, FastAPI 3D engine, and Rust/PyO3 acceleration crates.

Built on top of [Park et al. — Generative Agents (UIST '23)](https://arxiv.org/abs/2304.03442).

---

## Stack

| Layer | Technology |
|-------|-----------|
| **Web SPA** (`apps/web/`) | React 19.3, TypeScript, Vite 7.3, Tailwind CSS v4, Phaser 3, Three.js |
| **3D Client** (`clients/unity/`) | Unity 6 LTS URP (WebGPU + WebGL2 Brotli) |
| **API & Worker** (`apps/api/` + `apps/sim-legacy/`) | Python 3.12, Django 5.2 LTS, DRF, Django Channels / Daphne, dedicated `run_sim_worker` |
| **3D Simulation Engine** (`apps/sim-v2/`) | Python 3.12, FastAPI, Asyncio, Uvicorn |
| **Auth** | `django-allauth` (Google / GitHub OAuth) + JWT httpOnly cookies + CSRF enforcement + single-use WS tickets |
| **LLM & Vector Store** | Ollama / OpenAI / vLLM + Qdrant Cloud (`QDRANT_URL` + `QDRANT_API_KEY`) |
| **Database & Broker** | PostgreSQL 16 + Upstash Redis / Redis 7 |
| **Static Media CDN** | Cloudflare R2 (`scripts/sync_assets_r2.py`) via `VITE_ASSET_BASE_URL` |
| **Cloud Targets** | Vercel (SPA + `/api/v1/*` rewrites), Fly.io (`api` web/worker + `sim-v2`), Cloudflare R2 |

---

## Monorepo Layout

```text
Free_Guy/
├── apps/
│   ├── web/            # React 19 Vite SPA + Phaser 3 + Three.js + Unity host
│   ├── api/            # Django 5.2 LTS REST API, Channels ASGI, run_sim_worker
│   ├── sim-legacy/     # 2D Reverie cognitive simulation engine
│   └── sim-v2/         # FastAPI + Asyncio 3D Na Hang simulation engine
├── clients/
│   └── unity/          # Unity 6 LTS URP WebGPU/WebGL2 project
├── packages/
│   ├── regions/        # Canonical region YAML & JSON specs (na_hang)
│   └── world-tools/    # GIS compiler, Blender GLB kit, Na Hang audio helpers
├── crates/             # Rust PyO3 acceleration crates (CSR A*, path_finder_v2, SDF)
├── infra/
│   ├── fly/            # Fly.io manifests (fly.api.toml, fly.sim-v2.toml)
│   └── nginx/          # Reverse proxy config (SSE, WS, Brotli Unity headers)
├── docs/               # Design system & PRDs
├── scripts/            # R2 asset sync, Unity build scripts, history scrub helper
├── docker-compose.yml  # Local stack + optional `--profile gpu` (Ollama/vLLM)
└── vercel.json         # Vercel SPA build, API rewrites & CSP security headers
```

---

## Quick Start (Local Development)

### 1. Environment

```bash
cp .env.example .env
# Generate a strong DJANGO_SECRET_KEY (50+ chars) in .env
```

### 2. Run via Docker Compose

```bash
docker compose up --build
# With local GPU LLM services (Ollama / vLLM):
# docker compose --profile gpu up --build
```

Services are exposed cleanly on loopback (`http://127.0.0.1` via nginx):
- Run migrations & seed social auth:
  ```bash
  docker compose exec api python manage.py migrate
  docker compose exec api python manage.py setup_social_auth
  ```

### 3. Run Locally Without Docker

- **Django API**:
  ```bash
  cd apps/api && DJANGO_ENV=development .venv/bin/python manage.py runserver 0.0.0.0:8000
  ```
- **Dedicated 2D Reverie Worker**:
  ```bash
  cd apps/api && DJANGO_ENV=development .venv/bin/python manage.py run_sim_worker
  ```
- **FastAPI 3D Engine (`sim-v2`)**:
  ```bash
  cd apps/sim-v2 && .venv/bin/python -m uvicorn backend.api.main:app --reload --port 8001
  ```
- **Web SPA**:
  ```bash
  cd apps/web && npm run dev
  ```

---

## Heavy Assets & Cloud Deployment

1. **Sync heavy static media to Cloudflare R2** (excluded from Git via `.gitignore`):
   ```bash
   python3 scripts/sync_assets_r2.py upload --dry-run
   python3 scripts/sync_assets_r2.py upload
   ```
2. **Deploy backend services to Fly.io**:
   ```bash
   fly deploy -c infra/fly/fly.api.toml --dockerfile apps/api/Dockerfile
   fly deploy -c infra/fly/fly.sim-v2.toml --dockerfile apps/sim-v2/Dockerfile
   ```
3. **Deploy frontend SPA to Vercel**:
   Configure `VITE_ASSET_BASE_URL` (your R2 public domain), `VITE_V2_WS_BASE_URL`, and connect `vercel.json` to your custom API domain (`api.<domain>`).

---

## Original Research & Credits

Derived from the open-source release accompanying:

> **Generative Agents: Interactive Simulacra of Human Behavior**
> Joon Sung Park, Joseph C. O'Brien, Carrie J. Cai, Meredith Ringel Morris, Percy Liang, Michael S. Bernstein
> UIST 2023 — [arxiv.org/abs/2304.03442](https://arxiv.org/abs/2304.03442)

Game asset credits:
- Background art: [PixyMoon (@_PixyMoon\_)](https://twitter.com/_PixyMoon_)
- Furniture / interior: [LimeZu (@lime_px)](https://twitter.com/lime_px)
- Character sprites: [ぴぽ (@pipohi)](https://twitter.com/pipohi)
