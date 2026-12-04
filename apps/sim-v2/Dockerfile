# syntax=docker/dockerfile:1.7
# Multi-stage production Dockerfile for apps/sim-v2 (FastAPI 3D engine)
# Build context: repository root (`docker build -f apps/sim-v2/Dockerfile .`)

FROM rust:1.85-slim AS rust-builder
WORKDIR /build/crates
COPY crates/Cargo.toml ./Cargo.toml
COPY crates/astar_nav_graph_csr ./astar_nav_graph_csr
COPY crates/path_finder_v2 ./path_finder_v2
COPY crates/compute_signed_distance_grid ./compute_signed_distance_grid

RUN RUSTFLAGS="" cargo build --release \
        --package fa_backend_persona_spatial_world_astar_nav_graph_csr \
        --package fa_tools_gis_to_unity_compile_region_compute_signed_distance_grid \
    && mkdir -p /out \
    && cp target/release/libfa_backend_persona_spatial_world_astar_nav_graph_csr.so \
          /out/fa_backend_persona_spatial_world_astar_nav_graph_csr.abi3.so \
    && cp target/release/libfa_tools_gis_to_unity_compile_region_compute_signed_distance_grid.so \
          /out/fa_tools_gis_to_unity_compile_region_compute_signed_distance_grid.abi3.so

FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    FASTAPI_REQUIRE_JWT=1 \
    PYTHONPATH=/app/apps/sim-v2

RUN groupadd --gid 10001 appuser \
    && useradd --uid 10001 --gid 10001 --create-home --shell /sbin/nologin appuser

WORKDIR /app

COPY apps/sim-v2/requirements.txt /tmp/sim-v2-requirements.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r /tmp/sim-v2-requirements.txt \
    && rm -f /tmp/sim-v2-requirements.txt

COPY packages/world-tools /app/packages/world-tools
COPY packages/regions /app/packages/regions
COPY apps/sim-v2 /app/apps/sim-v2
COPY --from=rust-builder /out /app/crates/lib

RUN pip install --no-cache-dir --no-deps -e /app/packages/world-tools -e /app/apps/sim-v2 \
    && ([ -f /app/packages/regions/na_hang/bundle/world_vectors.json ] || \
        python -m tools.gis_to_unity.compile_region --spec /app/packages/regions/na_hang/region_spec.yaml) \
    && chown -R appuser:appuser /app

WORKDIR /app/apps/sim-v2
USER 10001

EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/health/live', timeout=3)" || exit 1

CMD ["uvicorn", "backend.api.main:app", "--host", "0.0.0.0", "--port", "8001"]
