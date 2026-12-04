<div align="center">

# Free Guy — 2D & 3D Generative Agent Simulation Platform

**Watch LLM-powered personas live, converse, craft, and evolve in real time — across a Studio Ghibli-styled 3D Na Hang Valley (`Three.js` + `Unity 6 WebGL/WebGPU`) and the classic `Phaser 3` Reverie Pixel Town.**

[![CI](https://github.com/TannedCung/Free_Guy/actions/workflows/ci.yml/badge.svg)](https://github.com/TannedCung/Free_Guy/actions/workflows/ci.yml)
[![Unity Web CI](https://github.com/TannedCung/Free_Guy/actions/workflows/unity-web-ci.yml/badge.svg)](https://github.com/TannedCung/Free_Guy/actions/workflows/unity-web-ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-2F6F4E.svg)](./LICENSE)
[![React 19](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)](https://react.dev/)
[![Three.js + Unity 6](https://img.shields.io/badge/3D-Three.js_%2B_Unity_6_URP-3B5998)](./docs/architecture/shared_3d_asset_audit_and_glb_spec.md)
[![Django 4.2 + FastAPI v2](https://img.shields.io/badge/Backend-Django_4.2_%2B_FastAPI_v2-092E20?logo=django&logoColor=white)](./docker-compose.yml)
[![Python + Rust](https://img.shields.io/badge/Perf-Python_%2B_Rust_4.9x-B7410E?logo=rust&logoColor=white)](./.fast/report.md)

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
  <img src="design-system/assets/cover.png" alt="Reverie Pixel Town — Classic 2D Phaser 3 Multi-Agent Simulation" width="84%" />
</p>

---

## Key Highlights

- **Dual-Engine `/map3d` Switcher:** Toggle seamlessly between **Unity 6 URP (`v2.11.0`, Brotli `.unityweb`)** and **Three.js (`WebGL2`/`WebGPU`)** with adaptive FPS quality tiers (`Auto / Fast / Bal / High`) and a **`10 Hz` Headless Audio-Only standby** (`0` GPU draw calls on tab blur).
- **Single-Source GIS & 39-`.glb` Pipeline:** `regions/na_hang/region_spec.yaml` compiles into deterministic `world_vectors.json` + DEM/biome/bathymetry maps, while Python DCC generators (`tools/dcc_blender/`) emit 39 byte-mirrored `.glb` assets with a unified `COLOR_0` / `TEXCOORD_1` gouache shader contract.
- **Spatial Cognitive Engine (`FastAPI v2` + `Django 4.2`):** Asynchronous 3D simulation loop (`backend/`, `:8001`) streaming `WorldSyncFrame` updates over WebSockets alongside Django 4.2 (`frontend_server/`, `:8000`) auth (Google/GitHub OAuth + httpOnly JWT), character authoring, replay, and collaboration.
- **44-Minute Spatial Soundtrack & Coupled Foley:** 12-movement Ghibli × *Tày* stereo `.ogg` bank (`frontend_server/static_dirs/assets/na_hang_audio/`) with non-spatial *Hát Then* scoring (`0` BGM panners) paired with 3D HRTF voices (`unityWebAudioBridge.ts`).
- **4.9× Pathfinding & GIS Acceleration (`.fast/`):** Drop-in Rust/PyO3 ports for `astar_nav_graph_csr` (`32×`), `path_finder_v2` (`174×`), and `compute_signed_distance_grid` (`135×`), cutting `bench_fast_map.py` from `2.27s` to `463ms`.

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["Web Client (React 19 + Vite 7)"]
        SPA["Pages & Auth\n(/dashboard, /characters, /simulate/:id)"]
        P2D["Phaser 3 Tilemap\n(Reverie 2D)"]
        W3D["/map3d Dual Renderer\n(Unity 6 WebGL/WebGPU ↔ Three.js)"]
    end

    NGINX["Nginx Edge Proxy (:80)\nWS / SSE · Brotli .unityweb"]

    subgraph Backends["Backend Services"]
        DJ["Django 4.2 + DRF + Channels (:8000)\nAuth · Characters · Replays · /ws/*"]
        FA["FastAPI v2 Spatial Sim (:8001)\nWorldSyncFrame · 3D Personas · Weather"]
    end

    subgraph DataAI["State, Vectors & Local LLM"]
        PG[("PostgreSQL 12")]
        RD[("Redis 7")]
        QD[("Qdrant (:6333)")]
        LLM["vLLM (Qwen3-8B ROCm) / Ollama"]
    end

    subgraph Pipeline["Single-Source GIS & Asset Compiler"]
        GIS["compile_region.py → world_vectors.json"]
        GLB["tools/dcc_blender/*.py → 39 .glbs + 1024px Atlas"]
    end

    SPA & P2D & W3D --> NGINX
    NGINX -->|"/api/*, /accounts/*, /ws/*"| DJ
    NGINX -->|"/api/v2/*"| FA
    DJ --> PG & RD & QD & LLM
    FA --> LLM
    GIS & GLB --> W3D & FA
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend & 2D/3D** | React 19, TypeScript, Vite 7, Tailwind CSS v4, Phaser 3, Three.js (`WebGL2`/`WebGPU`), Unity 6 LTS URP |
| **Platform API** | Django 4.2, Django REST Framework, Django Channels, `django-allauth` (Google/GitHub) + JWT `httpOnly` cookies |
| **3D Spatial Sim** | FastAPI v2, Pydantic, async `WorldSyncFrame` WebSockets, Rust/PyO3 `.fast/` pathfinding extensions |
| **LLM & Embeddings** | Local vLLM (`Qwen/Qwen3-8B` on ROCm) or Ollama (`nomic-embed-text`) — or any OpenAI-compatible endpoint |
| **Data & Vector Store** | PostgreSQL 12 (SQLite in local dev), Redis 7, Qdrant |
| **GIS & 3D Tooling** | Python `compile_region.py` (Copernicus DEM, Sentinel-2, WorldCover, OSM) & pure-Python glTF 2.0 `.glb` kit |
| **Infra** | Nginx (Brotli `.unityweb`, WS/SSE), Docker Compose |

---

## Quick Start

### Option A — Full Stack with Docker Compose

1. **Create `.env`** in the repository root (copy from `.env.example` and set `DJANGO_SECRET_KEY`, Postgres credentials, and LLM settings):

   ```bash
   cp .env.example .env
   ```

2. **Start all services** (`nginx`, `frontend`, `backend`, `backend_v2`, `db`, `redis`, `qdrant`, `ollama` / `vllm`):

   ```bash
   docker compose up --build
   ```

3. **Run initial database migrations** (and optionally seed OAuth providers):

   ```bash
   docker compose exec backend python manage.py migrate
   docker compose exec backend python manage.py setup_social_auth \
     --google-client-id YOUR_GOOGLE_CLIENT_ID \
     --google-client-secret YOUR_GOOGLE_CLIENT_SECRET
   ```

4. Open **`http://localhost`** (2D Platform) or **`http://localhost/map3d`** (3D Na Hang World).

### Option B — Local Dev Servers (Fast Iteration)

> **Important:** `frontend_server` (**Django 4.2**) and `backend_server` (**Django 2.2**) use incompatible Django versions and must use separate virtual environments (Python 3.12 recommended). See [`skills/cloud_agents_starter_skill.md`](./skills/cloud_agents_starter_skill.md) for full bootstrap commands.

```bash
# Terminal 1 — Django 4.2 API (:8000)
cd frontend_server
DJANGO_ENV=development ENABLE_CHANNELS=false .venv/bin/python manage.py migrate
DJANGO_ENV=development ENABLE_CHANNELS=false .venv/bin/python manage.py runserver 0.0.0.0:8000

# Terminal 2 — FastAPI v2 3D Spatial Engine (:8001)
.venv/bin/uvicorn backend.api.main:app --host 0.0.0.0 --port 8001

# Terminal 3 — Vite React SPA (:3000, use VITE_HTTPS=1 if .certs/ exist to unlock WebGPU)
cd frontend && npm run dev -- --host 0.0.0.0 --port 3000
```

> **Note on Game Assets:** 2D tilemaps/audio live in `frontend_server/static_dirs/assets/` and are symlinked into `frontend/public/assets/`. Generated 3D bundles (`frontend/public/unity-build/`, `frontend/public/ghibli-kit/`) are gitignored; regenerate the 39-GLB kit locally with `.venv/bin/python -m tools.dcc_blender.generate_clean_glb_kit`.

---

## Project Structure

```text
Free_Guy/
├── frontend/               # React 19 SPA, Phaser 3 2D canvas, Three.js world3d_nahang & UnityWebHost
├── unity_client/           # Unity 6 LTS URP WebGPU/WebGL2 project + C# biome/cutaway/audio directors
├── frontend_server/        # Django 4.2 + DRF + Channels API, auth, replay, and static_dirs/assets/
├── backend/                # FastAPI v2 async 3D spatial simulation engine & Na Hang persona cognition
├── backend_server/         # Legacy Reverie simulation engine modules & tests (Django 2.2 venv)
├── regions/na_hang/        # Declarative GIS region spec, camera presets, coupled mechanics & field specs
├── tools/                  # GIS-to-Unity compiler (gis_to_unity/) & 39-GLB Python sculptor (dcc_blender/)
├── .fast/                  # Rust/PyO3 acceleration ports for A* CSR, path_finder_v2 & SDF grid
├── docs/                   # Architecture specs, build logs, and docs/showcase/ renders
├── design-system/          # Design tokens, React primitives, and Reverie cover art
├── nginx/nginx.conf        # Reverse proxy for Django (:8000), FastAPI v2 (:8001), Vite (:3000) & Brotli
└── docker-compose.yml      # Multi-service orchestration
```

---

## Testing & Quality

```bash
# Frontend (TypeScript, ESLint, Vitest)
cd frontend && npx tsc --noEmit && npx eslint . && npx vitest run

# Django 4.2 Platform API
cd frontend_server && DJANGO_ENV=development .venv/bin/python manage.py check

# FastAPI v2, GIS Compiler & 39-GLB Kit
.venv/bin/python -m pytest tools/gis_to_unity/tests/ backend/tests/ -v

# Backend Server Lint & Tests
cd backend_server && .venv/bin/ruff check . && .venv/bin/python -m pytest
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
