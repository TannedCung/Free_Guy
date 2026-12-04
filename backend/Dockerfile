FROM python:3.12-slim

WORKDIR /app

RUN pip install --no-cache-dir \
    fastapi>=0.115.0 \
    uvicorn[standard]>=0.32.0 \
    pydantic>=2.9.0 \
    numpy>=2.0.0 \
    pillow>=10.4.0 \
    pyyaml>=6.0.2 \
    pyjwt>=2.9.0 \
    httpx>=0.27.0 \
    requests>=2.32.0

COPY tools /app/tools
COPY regions /app/regions
COPY backend /app/backend

# Generate GIS bundle locally inside image when regions/*/bundle/ is gitignored
RUN [ -f /app/regions/na_hang/bundle/world_vectors.json ] || \
    python -m tools.gis_to_unity.compile_region --spec /app/regions/na_hang/region_spec.yaml

EXPOSE 8001

CMD ["uvicorn", "backend.api.main:app", "--host", "0.0.0.0", "--port", "8001"]
