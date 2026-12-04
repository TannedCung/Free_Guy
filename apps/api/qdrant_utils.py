"""Qdrant utility module for embedding storage and retrieval.

Supports Qdrant Cloud (QDRANT_URL + QDRANT_API_KEY) and self-hosted Qdrant
(QDRANT_HOST + QDRANT_PORT). Caches collection & payload index setup once per process.
"""

from __future__ import annotations

import os
import uuid
from typing import Any, List, Optional

from qdrant_client import QdrantClient
from qdrant_client.http import models

QDRANT_URL = os.environ.get("QDRANT_URL", "")
QDRANT_API_KEY = os.environ.get("QDRANT_API_KEY", "")
QDRANT_HOST = os.environ.get("QDRANT_HOST", "localhost")
QDRANT_PORT = int(os.environ.get("QDRANT_PORT", "6333"))
EMBEDDING_DIMENSION = int(os.environ.get("EMBEDDING_DIMENSION", "1536"))
COLLECTION_NAME = "persona_embeddings"

_client: Optional[QdrantClient] = None
_collection_ready: bool = False


def _get_client() -> QdrantClient:
    """Return (and lazily create) the module-level Qdrant client singleton."""
    global _client
    if _client is None:
        if QDRANT_URL:
            _client = QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY or None)
        else:
            _client = QdrantClient(host=QDRANT_HOST, port=QDRANT_PORT)
    return _client


def _ensure_collection() -> None:
    """Ensure *persona_embeddings* collection and persona_id payload index exist."""
    global _collection_ready
    if _collection_ready:
        return
    client = _get_client()
    existing = {col.name for col in client.get_collections().collections}
    if COLLECTION_NAME not in existing:
        client.create_collection(
            collection_name=COLLECTION_NAME,
            vectors_config=models.VectorParams(
                size=EMBEDDING_DIMENSION,
                distance=models.Distance.COSINE,
            ),
        )
    try:
        client.create_payload_index(
            collection_name=COLLECTION_NAME,
            field_name="persona_id",
            field_schema=models.PayloadSchemaType.INTEGER,
        )
    except Exception:
        pass
    _collection_ready = True


def batch_store_embeddings(
    persona_id: int,
    simulation_id: int,
    embeddings: dict,
    batch_size: int = 500,
) -> int:
    """Batch-upsert a dict of {embedding_key: vector} into Qdrant."""
    _ensure_collection()
    client = _get_client()

    items = [(k, v) for k, v in embeddings.items() if isinstance(v, list) and v]
    total = 0
    for i in range(0, len(items), batch_size):
        chunk = items[i : i + batch_size]
        points: List[models.PointStruct] = [
            models.PointStruct(
                id=str(uuid.uuid5(uuid.NAMESPACE_URL, f"{persona_id}:{key}")),
                vector=vector,
                payload={
                    "persona_id": persona_id,
                    "simulation_id": simulation_id,
                    "embedding_key": key,
                },
            )
            for key, vector in chunk
        ]
        client.upsert(collection_name=COLLECTION_NAME, points=points)
        total += len(points)
    return total


def get_all_persona_embeddings(persona_id: int) -> dict:
    """Retrieve all embeddings for a persona as a {embedding_key: vector} dict."""
    _ensure_collection()
    client = _get_client()

    result: dict = {}
    offset = None
    while True:
        records, next_offset = client.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter=models.Filter(
                must=[
                    models.FieldCondition(
                        key="persona_id",
                        match=models.MatchValue(value=persona_id),
                    )
                ]
            ),
            with_vectors=True,
            limit=100,
            offset=offset,
        )
        for point in records:
            if point.payload is None or point.vector is None:
                continue
            key: str = point.payload.get("embedding_key", "")
            vec = point.vector
            if isinstance(vec, list):
                result[key] = vec
        if next_offset is None:
            break
        offset = next_offset
    return result


def copy_persona_embeddings(
    src_persona_id: int,
    dst_persona_id: int,
    dst_simulation_id: int,
) -> None:
    """Deep-copy all embedding vectors from one persona to another."""
    _ensure_collection()
    client = _get_client()

    offset = None
    while True:
        results, next_offset = client.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter=models.Filter(
                must=[
                    models.FieldCondition(
                        key="persona_id",
                        match=models.MatchValue(value=src_persona_id),
                    )
                ]
            ),
            with_vectors=True,
            limit=100,
            offset=offset,
        )

        if not results:
            break

        new_points: List[models.PointStruct] = []
        for point in results:
            if point.payload is None or point.vector is None:
                continue
            embedding_key: str = point.payload["embedding_key"]
            vector: Any = point.vector
            new_point_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"{dst_persona_id}:{embedding_key}"))
            new_points.append(
                models.PointStruct(
                    id=new_point_id,
                    vector=vector,
                    payload={
                        "persona_id": dst_persona_id,
                        "simulation_id": dst_simulation_id,
                        "embedding_key": embedding_key,
                    },
                )
            )

        if new_points:
            client.upsert(collection_name=COLLECTION_NAME, points=new_points)

        if next_offset is None:
            break
        offset = next_offset
