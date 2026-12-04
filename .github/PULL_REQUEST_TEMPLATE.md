## Summary

<!-- Briefly describe what this PR changes and why. -->

## Area Touched

- [ ] `frontend/` (React SPA / Phaser 3 / Three.js)
- [ ] `unity_client/` (Unity 6 URP / WebGL / WebGPU)
- [ ] `frontend_server/` (Django 4.2 API / Channels / Auth)
- [ ] `backend/` (FastAPI v2 3D Spatial Sim Engine)
- [ ] `backend_server/` (Legacy Reverie Simulation Engine)
- [ ] `tools/` or `regions/` (GIS compiler / 39-GLB DCC kit)
- [ ] `.fast/` or `scripts/` (Rust acceleration / benchmarks)
- [ ] `docs/` or CI workflows

## Visual / Rendered Proof (if UI or 3D changed)

<!-- Attach screenshots or renders showing the updated 2D/3D scenes or UI. -->

## Verification Checklist

- [ ] `cd frontend && npx tsc --noEmit && npx eslint . && npx vitest run`
- [ ] `cd frontend_server && DJANGO_ENV=development .venv/bin/python manage.py check`
- [ ] `.venv/bin/python -m pytest tools/gis_to_unity/tests/ backend/tests/ -v`
- [ ] Pre-commit hooks passed (`pre-commit run --all-files` or on commit)
- [ ] No generated binaries (`unity-build/`, `ghibli-kit/`, `db.sqlite3`, `.env`) staged
