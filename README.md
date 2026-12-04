<div align="center">

# Free Guy — 2D & 3D Generative Agent Simulation Platform

**Watch LLM-powered personas live, converse, craft, and evolve in real time — across a Studio Ghibli-styled 3D Na Hang Valley (`Three.js` + `Unity 6 WebGL/WebGPU`) and the classic `Phaser 3` Reverie Pixel Town.**

[![CI](https://github.com/TannedCung/Free_Guy/actions/workflows/ci.yml/badge.svg)](https://github.com/TannedCung/Free_Guy/actions/workflows/ci.yml)
[![Unity Web CI](https://github.com/TannedCung/Free_Guy/actions/workflows/unity-web-ci.yml/badge.svg)](https://github.com/TannedCung/Free_Guy/actions/workflows/unity-web-ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-2F6F4E.svg)](./LICENSE)
[![React 19](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)](https://react.dev/)
[![Three.js + Unity 6](https://img.shields.io/badge/3D-Three.js_%2B_Unity_6_URP-3B5998)](./docs/architecture/shared_3d_asset_audit_and_glb_spec.md)
[![Django 5.2 LTS + FastAPI v2](https://img.shields.io/badge/Backend-Django_5.2_LTS_%2B_FastAPI_v2-092E20?logo=django&logoColor=white)](./docker-compose.yml)
[![Python + Rust](https://img.shields.io/badge/Perf-Python_%2B_Rust_4.9x-B7410E?logo=rust&logoColor=white)](./crates/Cargo.toml)

<br />

<img src="docs/showcase/na_hang_hero_overview.jpg" alt="Free Guy — Three.js WebGL2/WebGPU Studio Ghibli 3D Na Hang Hydroelectric Dam & Song Gam Valley" width="94%" />

*Real-time **Three.js (`?renderer=three`)** render of Hồ Thủy Điện Na Hang — 342 MW CFRD dam, 4-bay spillway, EVN powerhouse, 220kV grid, and Kazuo Oga gouache mountains.*

</div>

---

## Contents

- [Visual Showcase (Real Renders)](#visual-showcase-real-renders)
- [Key Highlights](#key-highlights)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Quick Start](#quick-start)
- [Cloud Deployment (Vercel + Fly.io + Cloudflare R2)](#cloud-deployment-vercel--flyio--cloudflare-r2)
- [Project Structure](#project-structure)
- [Testing & Quality](#testing--quality)
- [Contributing](#contributing)
- [Research & Credits](#research--credits)
- [License](#license)

---

## Visual Showcase (Real Renders)

Grounded in real-world **Copernicus DEM (GLO-30)**, **Sentinel-2 L2A**, **ESA WorldCover**, and **OpenStreetMap** data around **Hồ Thủy Điện Na Hang (Tuyên Quang, Vietnam)** — rendered in real time across **Three.js (`WebGL2`/`WebGPU`)** and **Unity 6 LTS URP** via a shared **39-`.glb` kit** and **`1024×1024` Kazuo Oga gouache craft atlas**.

### Three.js Real-Time World Gallery (`?renderer=three`)

| *Sông Gâm* Bridge, *La Cà Quán* Café & *Cọn Nước* Waterwheels | Floating Fish-Cage Cove & Emerald Karst Reservoir |
| :---: | :---: |
| <img src="docs/showcase/threejs_riverside_bridge_cafe.jpg" alt="Three.js render of Song Gam box-girder bridge, La Ca Quan riverside cafe, and Con Nuoc bamboo waterwheels" width="100%" /> | <img src="docs/showcase/threejs_floating_village_cove.jpg" alt="Three.js render of Lang Chai floating restaurant, Be Ca fish cages, and emerald reservoir cove" width="100%" /> |
| *Three.js Beer-Lambert turquoise river, 3-span parabolic bridge, `Cọn Nước` bamboo wheels, and cantilevered café.* | *Three.js depth-absorbed reservoir water, floating aquaculture rafts, and Kazuo Oga canopy shoreline.* |

| Live Three.js HUD, 360° Artisan Follow-Cam & Character Drop | Nocturnal 342 MW Powerhouse, Lanterns & Starry Gorge |
| :---: | :---: |
| <img src="docs/showcase/threejs_artisan_hud_inspector.jpg" alt="Three.js live HUD inspector following Tay brocade weaver Chi Ma Thi Cham with 360 degree orbit active" width="100%" /> | <img src="docs/showcase/threejs_night_powerhouse.jpg" alt="Three.js nocturnal Na Hang scene with warm glowing powerhouse windows, lanterns, and starry sky" width="100%" /> |
| *Three.js Follow-Cam inspecting `Chị Ma Thị Chàm` weaving `Thổ Cẩm` brocade alongside live HUD & character drop.* | *Three.js night cycle with `COLOR_0.a` warm amber window glow, pilot lanterns, and illuminated spillway flow.* |

### Interactive `[C]` Mechanical Cutaways (`Three.js`)

| EVN 342 MW Turbine Hall (`evn_powerhouse_342mw.glb`) | *Tày* Watermill Sawmill & *Red Dao* Forge (`tay_watermill_forge.glb`) |
| :---: | :---: |
| <img src="docs/showcase/powerhouse_cutaway_342mw.jpg" alt="Three.js EVN 342 MW Turbine Hall Cutaway with 3 Francis rotors and 340T bridge crane" width="100%" /> | <img src="docs/showcase/watermill_forge_cutaway.jpg" alt="Three.js coupled waterwheel, wooden peg gears, reciprocating frame saw, twin Tatara bellows, and blacksmith forge" width="100%" /> |
| *Perforated terrazzo floor, 3 spinning Francis rotors, indoor 340T bridge crane, and 78° ridge-hinged roof hatch.* | *Coupled 20-bucket overshot wheel, pegged gear train, frame saw, twin 180° Tatara bellows, and anvil sparks.* |

### Diurnal Atmosphere & 7-Dimension Cultural Artisans (`Three.js`)

| Northern Vietnam Diurnal & 12-State Weather (`Three.js`) | 7 Cultural Craft Artisans & Character Studio (`Three.js`) |
| :---: | :---: |
| <img src="docs/showcase/atmosphere_diurnal_weather.jpg" alt="Three.js dawn valley mist, midday breeze, sun-shower rainbow, sunset, tropical rain, and nocturnal lanterns" width="100%" /> | <img src="docs/showcase/craft_artisans_character_studio.jpg" alt="Three.js 7 Tay and Red Dao cultural artisans plus articulated mountain scooter rider" width="100%" /> |
| *Dawn mist, sunny breeze, sun-shower rainbows, golden sunset, monsoon rain sheen, and nocturnal fireflies.* | *Hát Then (Đàn Tính), Thổ Cẩm loom, Rượu Men Lá still, Dao drum, Shan Tuyết tea, flute child, blacksmith & scooter.* |

### Dual-Engine Parity: `Three.js` ↔ `Unity 6 LTS URP` (`?renderer=unity`)

Side-by-side verification of shared `.glb` botanical/village assets, `52k` 15-blade *Wind Rises* meadow grass, *Komorebi* light shafts, vivid turquoise Koi ponds, and Totoro mirror rice paddies running identically in **Three.js** and **Unity 6 WebGL/WebGPU**:

| Shared `.glb` Detail & Botanical Parity (`Three.js` + `Unity 6`) | 52k *Wind Rises* Meadow Grass & *Komorebi* Sunbeams (`Three.js` + `Unity 6`) |
| :---: | :---: |
| <img src="docs/showcase/ghibli_detailness_collage.jpg" alt="Three.js and Unity 6 side-by-side detail collage: 52k Wind Rises grass, Koi ponds, mirror rice paddies, and La Ca Quan cafe" width="100%" /> | <img src="docs/showcase/threejs_vs_unity6_grass_komorebi.jpg" alt="Three.js and Unity 6 side-by-side Wind Rises 52k meadow grass and Komorebi sunbeam verification" width="100%" /> |

### Classic 2D Reverie Pixel Town (`Phaser 3`)

The original multi-agent tilemap simulation experience on `/simulate/:id` — create custom characters, drop them into town, inspect memory streams and daily plans live over WebSockets, and scrub historical replays.

<p align="center">
  <img src="docs/design-system/assets/cover.png" alt="Reverie Pixel Town — Classic 2D Phaser 3 Multi-Agent Simulation" width="84%" />
</p>

---

## Key Highlights

- **Dual-Engine `/map3d` Switcher:** Toggle seamlessly between **Unity 6 URP (Brotli `.unityweb`)** and **Three.js (`WebGL2`/`WebGPU`)** with adaptive FPS quality tiers (`Auto / Fast / Bal / High`) and a **`10 Hz` Headless Audio-Only standby** (`0` GPU draw calls on tab blur).
- **Single-Source GIS & 39-`.glb` Pipeline:** `packages/regions/na_hang/region_spec.yaml` compiles into deterministic `world_vectors.json` + DEM/biome/bathymetry maps, while Python DCC generators (`packages/world-tools/dcc_blender/`) emit 39 byte-mirrored `.glb` assets with a unified `COLOR_0` / `TEXCOORD_1` gouache shader contract.
- **Hardened Spatial & Web APIs (`apps/sim-v2` + `apps/api`):** Asynchronous 3D simulation loop (`apps/sim-v2/`, `:8001`, fail-closed `FASTAPI_REQUIRE_JWT=1`) streaming `WorldSyncFrame` updates over WebSockets alongside Django 5.2 LTS (`apps/api/`, `:8000`) OAuth/JWT `httpOnly` cookie auth, CSRF protection, single-use HMAC WS tickets, and a decoupled `run_sim_worker` process group for 2D Reverie (`apps/sim-legacy/`).
- **44-Minute Spatial Soundtrack & Coupled Foley:** 12-movement Ghibli × *Tày* stereo `.ogg` bank (externalized to Cloudflare R2 via `VITE_ASSET_BASE_URL` / `scripts/sync_assets_r2.py`) with non-spatial *Hát Then* scoring (`0` BGM panners) paired with 3D HRTF voices (`unityWebAudioBridge.ts`).
- **4.9× Pathfinding & GIS Acceleration (`crates/`):** Drop-in Rust/PyO3 `.abi3.so` ports for `astar_nav_graph_csr` (`32×`), `path_finder_v2` (`174×`), and `compute_signed_distance_grid` (`135×`).

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Web SPA (Vercel / React 19 + Vite 7)"]
        SPA["Pages & Auth\n(/dashboard, /characters, /simulate/:id)"]
        P2D["Phaser 3 Tilemap\n(Reverie 2D)"]
        W3D["/map3d Dual Renderer\n(Unity 6 WebGL/WebGPU ↔ Three.js)"]
    end

    EDGE["Vercel Rewrites / Nginx Edge (:80)\nWS / SSE · Brotli · Security Headers"]
    R2["Cloudflare R2 CDN\nAudio · GLB Kit · Unity .br · Sprites"]

    subgraph Backends["Fly.io Backend Services"]
        DJ["apps/api:web — Django 5.2 LTS + Daphne (:8000)\nAuth · CSRF · Characters · Replays · /ws/*"]
        WK["apps/api:worker — run_sim_worker\n2D Reverie Step Loop (Redis Leases)"]
        FA["apps/sim-v2 — FastAPI (:8001)\nWorldSyncFrame · 3D Personas · Weather"]
    end

    subgraph DataAI["Managed State, Vectors & LLMs"]
        PG[("PostgreSQL 16")]
        RD[("Upstash Redis / Redis 7")]
        QD[("Qdrant Cloud / Local :6333")]
        LLM["OpenAI / Ollama / vLLM"]
    end

    subgraph Pipeline["Single-Source GIS & Asset Compiler"]
        GIS["compile_region.py → world_vectors.json"]
        GLB["packages/world-tools/dcc_blender/*.py → 39 .glbs"]
    end

    SPA & P2D & W3D --> EDGE
    SPA & P2D & W3D -->|VITE_ASSET_BASE_URL| R2
    EDGE -->|"/api/v1/*, /accounts/*, /ws/*"| DJ
    EDGE -->|"/api/v2/*"| FA
    DJ & WK --> PG & RD & QD
    WK --> LLM
    FA --> RD & LLM
    GIS & GLB --> W3D & FA
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Web SPA & 2D/3D** (`apps/web/`) | React 19.3, TypeScript, Vite 7.3, Tailwind CSS v4, Phaser 3, Three.js (`WebGL2`/`WebGPU`), Unity 6 LTS URP |
| **Platform API & Worker** (`apps/api/` + `apps/sim-legacy/`) | Python 3.12, Django 5.2 LTS, DRF 3.18, Channels/Daphne, `django-allauth` 65 (Google/GitHub) + `httpOnly` JWT cookies, dedicated `run_sim_worker` |
| **3D Spatial Sim** (`apps/sim-v2/`) | Python 3.12, FastAPI 0.165, Pydantic 2.14, async `WorldSyncFrame` WebSockets, Rust/PyO3 `crates/` extensions |
| **LLM & Embeddings** | Ollama (`nomic-embed-text`) / OpenAI / vLLM (`Qwen/Qwen3-8B` ROCm under compose `--profile gpu`) |
| **Data, Cache & Vector Store** | PostgreSQL 16 (SQLite in local dev), Upstash Redis / Redis 7, Qdrant (`QDRANT_URL` + `QDRANT_API_KEY`) |
| **Static Media CDN & Cloud** | Cloudflare R2 (`scripts/sync_assets_r2.py`), Vercel (`vercel.json`), Fly.io (`infra/fly/fly.*.toml`) |

---

## Quick Start

### Option A — Full Stack with Docker Compose

1. **Create `.env`** in the repository root and set a strong `DJANGO_SECRET_KEY` (50+ chars):

   ```bash
   cp .env.example .env
   ```

2. **Start core services** (`nginx`, `web`, `api`, `sim_worker`, `sim-v2`, `db`, `redis`, `qdrant` bound cleanly to `127.0.0.1`):

   ```bash
   docker compose up --build
   # Include local Ollama / vLLM GPU containers when needed:
   # docker compose --profile gpu up --build
   ```

3. **Run initial database migrations** (and optionally seed OAuth providers):

   ```bash
   docker compose exec api python manage.py migrate
   docker compose exec api python manage.py setup_social_auth \
     --google-client-id YOUR_GOOGLE_CLIENT_ID \
     --google-client-secret YOUR_GOOGLE_CLIENT_SECRET
   ```

4. Open **`http://127.0.0.1`** (2D Platform) or **`http://127.0.0.1/map3d`** (3D Na Hang World).

### Option B — Local Dev Servers (Fast Iteration)

Standardized on **Python 3.12** and **Node 22**. See [`skills/cloud_agents_starter_skill.md`](./skills/cloud_agents_starter_skill.md) for environment bootstrap commands.

```bash
# Terminal 1 — Django 5.2 LTS API + Channels (:8000)
cd apps/api
DJANGO_ENV=development .venv/bin/python manage.py migrate
DJANGO_ENV=development .venv/bin/python manage.py runserver 0.0.0.0:8000

# Terminal 2 — Dedicated 2D Reverie Simulation Worker
cd apps/api && DJANGO_ENV=development .venv/bin/python manage.py run_sim_worker

# Terminal 3 — FastAPI v2 3D Spatial Engine (:8001)
cd apps/sim-v2 && .venv/bin/python -m uvicorn backend.api.main:app --reload --port 8001

# Terminal 4 — Vite React SPA (:3000)
cd apps/web && npm run dev -- --host 0.0.0.0 --port 3000
```

> **Note on Heavy Assets:** Heavy binary media (`na_hang_audio/`, `the_ville/visuals/`, `ghibli-kit/`, `unity-build/`) is excluded from Git and synced via Cloudflare R2 (`scripts/sync_assets_r2.py`). In local dev, Vite serves any local assets transparently through `localAssetsFallbackPlugin`; regenerate the 39-GLB kit locally with `apps/sim-v2/.venv/bin/python -m tools.dcc_blender.generate_clean_glb_kit`.

---

## Cloud Deployment (Vercel + Fly.io + Cloudflare R2)

1. **Sync static media to Cloudflare R2**:
   ```bash
   python3 scripts/sync_assets_r2.py upload --dry-run
   python3 scripts/sync_assets_r2.py upload
   ```
2. **Deploy Django API & `run_sim_worker` on Fly.io**:
   ```bash
   fly deploy -c infra/fly/fly.api.toml --dockerfile apps/api/Dockerfile
   ```
3. **Deploy FastAPI 3D Engine (`sim-v2`) on Fly.io**:
   ```bash
   fly deploy -c infra/fly/fly.sim-v2.toml --dockerfile apps/sim-v2/Dockerfile
   ```
4. **Deploy Web SPA on Vercel**:
   Point Vercel at the repo root (`vercel.json` builds `apps/web/dist`, rewrites `/api/v1/*` and `/accounts/*`, and sets strict CSP headers), and configure `VITE_ASSET_BASE_URL` and `VITE_V2_WS_BASE_URL`.

---

## Project Structure

```text
Free_Guy/
├── apps/
│   ├── web/                # React 19 SPA, Phaser 3 canvas, Three.js world3d_nahang & Unity host
│   ├── api/                # Django 5.2 LTS + DRF + Channels API, auth, replays & run_sim_worker
│   ├── sim-legacy/         # 2D Reverie simulation engine & cognition tests
│   └── sim-v2/             # FastAPI v2 async 3D spatial engine & Na Hang persona cognition
├── clients/unity/          # Unity 6 LTS URP WebGPU/WebGL2 project + C# directors
├── packages/
│   ├── regions/            # Canonical YAML/JSON region specs (na_hang)
│   └── world-tools/        # GIS-to-Unity compiler & 39-GLB Python sculptor
├── crates/                 # Rust/PyO3 acceleration crates (CSR A*, path_finder_v2, SDF grid)
├── infra/
│   ├── fly/                # Fly.io configs (fly.api.toml, fly.sim-v2.toml)
│   └── nginx/              # Reverse proxy config (WS, SSE, Brotli .unityweb headers)
├── docs/                   # Architecture specs, design-system, PRDs & docs/showcase/ renders
├── scripts/                # R2 asset sync, Unity build helpers & git history purge script
├── docker-compose.yml      # Local stack + optional `--profile gpu` (Ollama/vLLM)
└── vercel.json             # Vercel SPA build, API rewrites & CSP security headers
```

---

## Testing & Quality

```bash
# Web SPA (TypeScript, ESLint, Vitest, Production Build, Audit)
cd apps/web && npx tsc --noEmit && npx eslint . && npx vitest run && npm run build && npm audit --omit=dev

# Django 5.2 LTS API & Worker
ruff check --config apps/api/pyproject.toml apps/api
cd apps/api && DJANGO_SECRET_KEY=dev DJANGO_ENV=development .venv/bin/python manage.py check && .venv/bin/python manage.py makemigrations --check --dry-run && .venv/bin/python manage.py test translator.tests

# 2D Reverie Simulation Engine
cd apps/sim-legacy && ../../apps/api/.venv/bin/python -m ruff check . && ../../apps/api/.venv/bin/python -m mypy . && OPENAI_API_KEY=test-key ../../apps/api/.venv/bin/python -m pytest

# FastAPI v2 + GIS Compiler + 39-GLB Kit
apps/sim-v2/.venv/bin/python -m pytest packages/world-tools/gis_to_unity/tests/ apps/sim-v2/tests/ -v
```

---

## Contributing

Contributions are welcome! Please read [`CONTRIBUTING.md`](./CONTRIBUTING.md) before opening a pull request.

---

## Research & Credits

This project builds upon the open-source research release accompanying:

> **Generative Agents: Interactive Simulacra of Human Behavior**
> Joon Sung Park, Joseph C. O'Brien, Carrie J. Cai, Meredith Ringel Morris, Percy Liang, Michael S. Bernstein
> UIST 2023 — [arxiv.org/abs/2304.03442](https://arxiv.org/abs/2304.03442)

- **2D Pixel Town Assets:** [PixyMoon (@\_PixyMoon\_)](https://twitter.com/_PixyMoon_), [LimeZu (@lime_px)](https://twitter.com/lime_px), [ぴぽ (@pipohi)](https://twitter.com/pipohi)
- **3D Valley Geospatial Data:** Copernicus DEM GLO-30, Sentinel-2 L2A, ESA WorldCover 2021, and OpenStreetMap contributors.

---

## License

Licensed under the **Apache License, Version 2.0** — see [`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE) for full attribution details.
