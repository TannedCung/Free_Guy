# Cloud Agents Starter Skill (Run + Test)

Use this skill for first-pass setup and execution in this repo.

## 1) Fast environment bootstrap

From repo root:

- Ensure env file exists:
  - `cp .env.example .env` (only if `.env` is missing)
- Install Python deps for Django API (`frontend_server`):
  - `python3 -m venv frontend_server/.venv`
  - `source frontend_server/.venv/bin/activate`
  - `pip install -r frontend_server/requirements.txt`
- Install Python deps for simulation engine tests (`backend_server`):
  - `python3 -m venv backend_server/.venv`
  - `source backend_server/.venv/bin/activate`
  - `pip install -r backend_server/requirements.txt`
- Install frontend deps:
  - `cd frontend && npm install`

Notes:

- `DJANGO_SECRET_KEY` must be set in `.env`; Django will fail fast if missing.
- If you do not need OpenAI, keep `LLM_PROVIDER=ollama` (default in `.env.example`).
- `OPENAI_API_KEY` is still required by some legacy backend imports; for local test-only flows use a dummy value like `OPENAI_API_KEY=test-key`.
- Prefer venv binaries (for example `/workspace/frontend_server/.venv/bin/python`) over system Python to avoid dependency mismatches.

## 2) Start app services (common Cloud-agent workflow)

### Option A: local dev servers (fast for code iteration)

Terminal 1 (Django API + SPA):

- `source frontend_server/.venv/bin/activate`
- `cd frontend_server`
- `python3 manage.py migrate`
- `python3 manage.py runserver 0.0.0.0:8000`

Terminal 2 (Vite frontend with proxy):

- `cd frontend`
- `npm run dev -- --host 0.0.0.0 --port 3000`

Open:

- UI: `http://localhost:3000`
- API root path examples: `http://localhost:8000/api/v1/simulations/`

### Option B: docker-compose (use when Redis/Postgres/Qdrant parity matters)

- `docker compose up --build`

Use this when validating websocket/group-broadcast behavior or DB integrations that rely on `redis`, `db`, or `qdrant` service networking.

## 3) Auth/login flows Cloud agents need immediately

The frontend expects JWT auth APIs at `/api/v1/auth/*`.

### API-first login smoke flow (copy/paste)

1. Register:
   - `curl -s -X POST http://localhost:8000/api/v1/auth/register/ -H "Content-Type: application/json" -d '{"username":"agent1","email":"agent1@example.com","password":"pass12345","password_confirm":"pass12345"}'`
2. Login:
   - `curl -s -X POST http://localhost:8000/api/v1/auth/login/ -H "Content-Type: application/json" -d '{"username":"agent1","password":"pass12345"}'`
3. Use access token against protected endpoint:
   - `curl -s http://localhost:8000/api/v1/characters/ -H "Authorization: Bearer <ACCESS_TOKEN_FROM_LOGIN>"`

### UI login smoke flow

1. Open `http://localhost:3000/register` and create a user.
2. Sign in at `http://localhost:3000/login`.
3. Confirm redirect to `/dashboard`.

## 4) Feature flags / config toggles / mocks

There is no dedicated feature-flag framework in this repo right now. Use env-driven toggles instead:

- LLM provider switch:
  - `LLM_PROVIDER=ollama` (default)
  - `LLM_PROVIDER=openai` (requires valid `OPENAI_API_KEY`)
- Model selection:
  - `LLM_MODEL=...`
  - `EMBEDDING_PROVIDER=...`
  - `EMBEDDING_MODEL=...`

Practical mock strategy for Cloud agents:

- For `backend_server` pytest, a dummy key works because tests inject `MockLLMProvider`.
- For quick local Django checks, keep `OPENAI_API_KEY=test-key` unless code path explicitly calls OpenAI.

## 5) Testing workflows by codebase area

Run only the section matching your change area.

### A) `frontend/` (React + Vite)

Minimum checks:

- `cd frontend && npm run lint`
- `cd frontend && npm run build`

Manual verification:

- Run Vite + Django (Section 2A), then validate the changed page in browser.
- If auth-sensitive UI changed, log in first and verify protected routes (`/dashboard`, `/simulations/new`, `/explore`, `/invites`).

### B) `frontend_server/` (Django API + data + auth)

Minimum checks:

- `source frontend_server/.venv/bin/activate`
- `cd frontend_server`
- `python manage.py check`
- `python manage.py migrate`
- `python manage.py test translator.tests.SimulationStateTests`
- `python manage.py test translator.tests.SimulationAgentsTests`

Targeted API smoke checks (faster than full test run when scoping bugfixes):

- `curl -s http://localhost:8000/api/v1/simulations/`
- `curl -s -X POST http://localhost:8000/api/v1/auth/login/ -H "Content-Type: application/json" -d '{"username":"agent1","password":"pass12345"}'`

Websocket note:

- Simulation websocket endpoint is `ws://<host>/ws/simulations/<sim_id>/?token=<jwt>`.
- Current consumer accepts connections without strict token checks; still use a token in tests for forward-compat behavior.

### C) `backend_server/` (simulation cognition/runtime modules)

Minimum checks:

- `source backend_server/.venv/bin/activate`
- `cd backend_server`
- `pytest tests/test_smoke.py`
- `pytest tests/test_perceive_retrieve.py tests/test_plan_reflect.py tests/test_execute_converse.py`

LLM safety for tests:

- If needed before pytest: `export OPENAI_API_KEY=test-key-for-testing`
- Tests use fixtures from `backend_server/conftest.py` and should not require live model access.

### D) `tools/gis_to_unity/`, `backend/` (FastAPI v2 3D), and `unity_client/` (Unity 6 Web)

Minimum checks (from repo root):

- Compile declarative GIS region bundle (`regions/na_hang/region_spec.yaml` -> `regions/na_hang/bundle/`):
  - `.venv/bin/python -m tools.gis_to_unity.compile_region --spec regions/na_hang/region_spec.yaml`
- Generate clean-slate glTF 2.0 (`.glb`) starter kit + Kazuo Oga palette atlas:
  - `.venv/bin/python -m tools.dcc_blender.generate_clean_glb_kit`
- Run GIS, GLB kit, and FastAPI v2 3D simulation tests:
  - `.venv/bin/python -m pytest tools/gis_to_unity/tests/ backend/tests/ -v`
- Start FastAPI v2 native left-handed Unity 3D backend (`:8001`, proxied by Vite/Nginx at `/api/v2/*`):
  - `.venv/bin/uvicorn backend.api.main:app --host 0.0.0.0 --port 8001`
- Dual-renderer switch in React (`/map3d` and `/simulate/:id`):
  - `?renderer=unity` (default): Unity 6 LTS (`6000.0.38f1`) URP WebGPU + WebGL2 Brotli host (`UnityWorldHost.tsx`, cache-busted via `?v=2.7.0`).
  - `?renderer=three`: Retained legacy Three.js Na Hang renderer (`World3DCanvas.tsx`).
  - `?quality=auto|fast|balanced|high` (or top-right `Auto / Fast / Bal / High` selector, persisted to `localStorage` key `freeguy:render-quality`): `'auto'` probes WebGL renderer info (`SwiftShader`/`llvmpipe`/software -> `'fast'`, hardware GPU -> `'balanced'`) and runs the Wave 2 adaptive target-45-FPS governor after warm-up (`<38 FPS` triggers `0.85x` Balanced subscale via `balanced_low`; sustained `<32 FPS` downgrades to `'fast'`); `?capture=1` always locks `'high'` at `DPR=1`.
  - `?headless=auto|1|tab|off` (or top-right `🎧 Audio-Only [H]` toggle, persisted to `localStorage` key `freeguy:headless-policy`): automatically suspends 3D/2D GPU video rendering (`0` draw calls) while keeping 10 Hz spatial audio + follow-character listener tracking alive whenever the tab is hidden (`visibilitychange`), the OS window loses focus (`window` `blur`, or tab-only via `📌 Tab-Only Auto`), or `[H]` is toggled manually; `?capture=1` strictly locks video active (`isHeadless === false`); Unity `SimulationBridge` exposes `SetHeadlessMode("1"|"0")` and passive `FollowVillager(personaId)`.
- Unlock WebGPU (`navigator.gpu`) over LAN / non-localhost IP (plain `http://<ip>:3000` is an insecure context so Chromium disables `navigator.gpu` and falls back to `WebGL2`):
  - Tailscale HTTPS proxy: `tailscale serve --bg 3001` (or serve via an `https://` domain).
  - Vite local HTTPS: generate `frontend/.certs/cert.pem` + `frontend/.certs/key.pem` (or set `VITE_HTTPS_CERT` / `VITE_HTTPS_KEY`) and start with `cd frontend && VITE_HTTPS=1 npm run dev -- --host 0.0.0.0 --port 3000`.
  - Chromium flag fallback for raw LAN HTTP: open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add `http://<LAN_IP>:3000`, enable, and relaunch.
- Dual-GPU laptop best practices (avoid running on low-power iGPU / HTTP WebGL2 by mistake):
  - **Windows**: `Settings -> System -> Display -> Graphics` -> add Chrome/Edge (`chrome.exe` / `msedge.exe`) -> set **High performance** (discrete NVIDIA/AMD GPU instead of integrated GPU).
  - **Linux (NVIDIA PRIME / hybrid AMD)**: launch Chrome/Edge with `__NV_PRIME_RENDER_OFFLOAD=1 __GLX_VENDOR_LIBRARY_NAME=nvidia` (or `DRI_PRIME=1`), and open over **HTTPS** (`localhost` or `VITE_HTTPS=1` / Tailscale HTTPS) so `navigator.gpu` selects **WebGPU** rather than **HTTP WebGL2**.
- Build Unity 6 Web bundle 100% headlessly from terminal (native Unity CLI or local Docker `--docker`):
  - `./scripts/build_unity_web_headless.sh --with-tests`
- Future S3 / CDN hosting (zero Git binary assets):
  - Set `VITE_UNITY_BUILD_BASE_URL` and `VITE_UNITY_ADDRESSABLES_URL` in `.env` (defaults to local `/unity-build` and `/unity-addressables` when unset).

## 6) Common failure fixes (quick runbook)

- Django raises `DJANGO_SECRET_KEY environment variable is required`:
  - Ensure `.env` exists and contains `DJANGO_SECRET_KEY=...`.
- Frontend cannot reach API on local dev:
  - Confirm Vite is running on `3000` and Django on `8000` (Vite proxy points to `localhost:8000`).
- Django startup fails with `type 'Manager' is not subscriptable`:
  - You are likely using system Python packages; switch to `frontend_server/.venv/bin/python`.
- Auth endpoints return 401 for protected routes:
  - Re-run login and use fresh access token (access tokens are short-lived).
- Backend pytest import error from missing `OPENAI_API_KEY`:
  - `export OPENAI_API_KEY=test-key-for-testing` before running tests.
- Unity 6 headless Linux build fails with `IL Post Processor runner process failed to start` / `inotify instances (128) reached`:
  - Export `DOTNET_USE_POLLING_FILE_WATCHER=1` before invoking Unity (already baked into `scripts/build_unity_web_headless.sh`).
- Unity WebGL throws `Uncaught` WASM `invoke_iiii` / `SendMessageString` exception in browser console:
  - Wrap `window.dispatchEvent(new CustomEvent(...))` inside `setTimeout(..., 0)` in `.jslib` so React handlers calling `unityInstance.SendMessage(...)` never synchronously re-enter an active Emscripten C# frame.
  - Ensure no sibling `MonoBehaviour` on the `SimulationBridge` GameObject shares a `SendMessage` method name with a non-`string` signature (e.g. `float`), since Unity's `GameObject.SendMessage` invokes every matching method name across all components on that GameObject.
- 3D page shows `HTTP→WebGL2` badge or falls back to WebGL2 when opening via `http://<LAN_IP>:3000`:
  - Browser `navigator.gpu` requires a secure context -> use an `https://` domain, `tailscale serve --bg 3001`, `cd frontend && VITE_HTTPS=1 npm run dev -- --host 0.0.0.0 --port 3000` (with `.certs/cert.pem` & `.certs/key.pem`), or add the origin in `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.
- 3D scene runs slow on headless/software WebGL (`SwiftShader`/`llvmpipe`), integrated laptop GPU, or low-power GPU:
  - Append `?quality=fast` (or click `Fast` in the top-right switcher); `?quality=auto` auto-selects `fast` on software rasterizers and runs the adaptive FPS governor (`<38 FPS` `0.85x` Balanced subscale `balanced_low`, `<32 FPS` `fast` downgrade), while `?quality=high` forces full foliage/water quality (`?capture=1` always locks `high`).
  - On dual-GPU laptops, bind Chrome/Edge to the discrete/High-Performance GPU in Windows/Linux graphics settings and access via HTTPS (`WebGPU` instead of `HTTP→WebGL2`).
- Google/GitHub social login returns 500 error in docker-compose:
  - Ensure `VITE_API_PROXY_TARGET=http://backend:8000` is set in docker-compose.yml frontend environment.
  - The Vite proxy must use service names (`backend`) not `localhost` inside containers.
- Social login redirects to Google but fails to complete OAuth flow:
  - Run `docker compose exec backend python manage.py setup_social_auth` to configure OAuth providers.
  - Ensure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set in `.env`.
  - This command is automatically run on container startup (see `frontend_server/Dockerfile.py`).

## 7) Keep this skill updated

Whenever you discover a repeatable trick while implementing or debugging:

1. Add the trick here in the closest section (`setup`, specific area workflow, or failure fixes).
2. Keep entries command-first and copy/paste friendly.
3. Prefer short "symptom -> fix" bullets over long prose.
4. Commit skill updates in the same PR as the code change that revealed the trick.
