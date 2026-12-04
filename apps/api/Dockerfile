# syntax=docker/dockerfile:1.7
# Multi-stage production Dockerfile for apps/api (Daphne ASGI + sim-legacy worker)
# Build context: repository root (`docker build -f apps/api/Dockerfile .`)

FROM rust:1.85-slim AS rust-builder
WORKDIR /build/crates
COPY crates/Cargo.toml ./Cargo.toml
COPY crates/astar_nav_graph_csr ./astar_nav_graph_csr
COPY crates/path_finder_v2 ./path_finder_v2
COPY crates/compute_signed_distance_grid ./compute_signed_distance_grid

RUN RUSTFLAGS="" cargo build --release --package fa_backend_server_path_finder_path_finder_v2 \
    && mkdir -p /out \
    && cp target/release/libfa_backend_server_path_finder_path_finder_v2.so \
          /out/fa_backend_server_path_finder_path_finder_v2.abi3.so

FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DJANGO_SETTINGS_MODULE=frontend_server.settings \
    DJANGO_ENV=production

RUN groupadd --gid 10001 appuser \
    && useradd --uid 10001 --gid 10001 --create-home --shell /sbin/nologin appuser

WORKDIR /app

COPY apps/api/requirements.txt /tmp/api-requirements.txt
COPY apps/sim-legacy/requirements.txt /tmp/sim-legacy-requirements.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r /tmp/api-requirements.txt -r /tmp/sim-legacy-requirements.txt \
    && rm -f /tmp/api-requirements.txt /tmp/sim-legacy-requirements.txt

COPY apps/api/pyproject.toml /app/apps/api/pyproject.toml
COPY apps/api/manage.py /app/apps/api/manage.py
COPY apps/api/qdrant_utils.py /app/apps/api/qdrant_utils.py
COPY apps/api/frontend_server /app/apps/api/frontend_server
COPY apps/api/translator /app/apps/api/translator
COPY apps/api/static_dirs/assets/the_ville/matrix /app/apps/api/static_dirs/assets/the_ville/matrix
COPY apps/api/static_dirs/assets/the_ville/agent_history_init_n*.csv /app/apps/api/static_dirs/assets/the_ville/
COPY apps/sim-legacy /app/apps/sim-legacy
COPY --from=rust-builder /out /app/crates/lib

RUN pip install --no-cache-dir --no-deps -e /app/apps/sim-legacy \
    && mkdir -p /app/apps/api/logs /app/apps/static_root \
    && DJANGO_SECRET_KEY=build-only DJANGO_ENV=development \
       python /app/apps/api/manage.py collectstatic --noinput \
    && chown -R appuser:appuser /app

WORKDIR /app/apps/api
USER 10001

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/live/', timeout=3)" || exit 1

CMD ["daphne", "-b", "0.0.0.0", "-p", "8000", "frontend_server.asgi:application"]
