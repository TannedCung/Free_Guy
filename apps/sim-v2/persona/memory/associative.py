"""
Hybrid Associative Memory Stream for Free Guy 2.

Combines:
1. Recency score (exponential decay over hours since last access)
2. Poignancy / Importance score (normalized 1..10 salience)
3. Semantic Cosine Relevance (64-dim deterministic domain-cluster + n-gram projection)
4. 3D Spatial & Keyword/Landmark Graph Overlap (exact entity / location / 3D proximity bonus)
Includes salience-gated memoization so low-priority routine states reuse cached
retrievals until the persona's adaptive retrieval cadence timer fires.
"""

from __future__ import annotations

import hashlib
import math
import re
import time
from datetime import datetime
from typing import Dict, List, Optional, Set, Tuple

from ..models import (
    ActivityState,
    MemoryNode,
    MemoryNodeType,
    PerceivedEvent,
    RetrievalResult,
    utc_now,
)

EMBED_DIM = 64

DOMAIN_CONCEPT_CLUSTERS: Dict[int, Set[str]] = {
    0: {
        "turbine",
        "penstock",
        "penstocks",
        "hydro",
        "dam",
        "spillway",
        "voltage",
        "generator",
        "powerhouse",
        "scada",
        "kien_kysu",
    },
    1: {
        "coffee",
        "cafe",
        "espresso",
        "tea",
        "shan",
        "terrace",
        "barista",
        "roast",
        "latte",
        "mai_cafe",
    },
    2: {
        "boat",
        "ferry",
        "kayak",
        "pier",
        "marina",
        "lake",
        "reservoir",
        "water",
        "captain",
        "navigation",
        "bac_hung",
    },
    3: {
        "temple",
        "shrine",
        "incense",
        "bell",
        "prayer",
        "pac",
        "spiritual",
        "ritual",
        "lantern",
        "thay_tam",
    },
    4: {
        "weave",
        "weaving",
        "brocade",
        "indigo",
        "loom",
        "fabric",
        "craft",
        "homestay",
        "tay",
        "linh_tay",
    },
    5: {
        "bread",
        "bakery",
        "pastry",
        "banh",
        "honey",
        "oven",
        "flour",
        "breakfast",
        "snack",
        "co_lan",
    },
    6: {
        "herbal",
        "herb",
        "medicine",
        "forest",
        "trail",
        "botanical",
        "KARST",
        "mountain",
        "dao",
        "em_pa",
    },
    7: {
        "music",
        "lute",
        "tinh",
        "song",
        "melody",
        "acoustic",
        "sing",
        "festival",
        "pavilion",
        "anh_dao",
    },
    8: {
        "rain",
        "storm",
        "thunder",
        "thunderstorm",
        "snow",
        "blizzard",
        "mist",
        "fog",
        "wind",
        "weather",
        "sunny",
        "shiny",
        "rainbow",
    },
    9: {
        "buffalo",
        "deer",
        "horse",
        "goat",
        "monkey",
        "egret",
        "bird",
        "duck",
        "carp",
        "fish",
        "butterfly",
        "wildlife",
        "flock",
        "herd",
    },
    10: {
        "chat",
        "talk",
        "converse",
        "greet",
        "friend",
        "meet",
        "discuss",
        "share",
        "story",
        "social",
    },
    11: {
        "walk",
        "commute",
        "bridge",
        "road",
        "ql279",
        "path",
        "explore",
        "arrive",
        "visit",
    },
}


def _tokenize(text: str) -> List[str]:
    return [
        tok
        for tok in re.split(r"[^a-zA-Z0-9_\u00C0-\u1EF9]+", text.lower())
        if len(tok) > 1
    ]


def compute_text_embedding(text: str, dim: int = EMBED_DIM) -> List[float]:
    """
    Computes a deterministic unit-norm semantic feature vector from domain concept clusters
    plus token & character n-grams.
    Allows fast, zero-network cosine similarity in tests and local runs while remaining
    100% compatible with external vector embeddings of the same dimension.
    """
    vec = [0.0] * dim
    tokens = _tokenize(text)
    if not tokens:
        vec[0] = 1.0
        return vec

    token_set = set(tokens)
    for cluster_idx, vocab in DOMAIN_CONCEPT_CLUSTERS.items():
        hits = len(token_set & vocab)
        if hits > 0 and cluster_idx < dim:
            vec[cluster_idx] += 2.2 * hits

    for tok in tokens:
        features = [tok, tok[:4], tok[:3]]
        for feat in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            idx = 12 + (digest[0] % max(1, dim - 12))
            sign = 1.0 if (digest[1] & 1) == 0 else -1.0
            weight = 1.2 if feat == tok else 0.55
            vec[idx] += sign * weight

    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 5) for v in vec]


class DeterministicSemanticEmbedder:
    """Wrapper class for `compute_text_embedding`."""

    @classmethod
    def embed(cls, text: str, dim: int = EMBED_DIM) -> List[float]:
        return compute_text_embedding(text, dim=dim)

    @staticmethod
    def cosine_similarity(a: List[float], b: List[float]) -> float:
        return cosine_similarity(a, b)


def cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return max(-1.0, min(1.0, dot / (na * nb)))


class AssociativeMemory:
    """
    Long-term episodic, thought, and dialogue memory stream with hybrid 4-factor retrieval.
    """

    def __init__(
        self,
        recency_decay: float = 0.985,
        alpha_recency: float = 0.22,
        alpha_poignancy: float = 0.28,
        alpha_relevance: float = 0.32,
        alpha_keyword: float = 0.18,
    ) -> None:
        self.recency_decay = recency_decay
        self.alpha_recency = alpha_recency
        self.alpha_poignancy = alpha_poignancy
        self.alpha_relevance = alpha_relevance
        self.alpha_keyword = alpha_keyword

        self.nodes: List[MemoryNode] = []
        self.nodes_by_id: Dict[str, MemoryNode] = {}
        self.keyword_index: Dict[str, Set[str]] = {}
        self._recent_descriptions: Set[str] = set()
        self._query_cache: Dict[Tuple[str, int], Tuple[float, RetrievalResult]] = {}

    def add_memory(
        self,
        node_type: MemoryNodeType,
        subject: str,
        predicate: str,
        obj: str,
        description: str,
        poignancy: float = 5.0,
        keywords: Optional[List[str]] = None,
        landmark_id: Optional[str] = None,
        x: float = 0.0,
        y: float = 0.0,
        z: float = 0.0,
        depth: int = 0,
        evidence_ids: Optional[List[str]] = None,
        created_at: Optional[datetime] = None,
    ) -> MemoryNode:
        norm_desc = description.strip().lower()
        if node_type == MemoryNodeType.EVENT and norm_desc in self._recent_descriptions:
            for existing in reversed(self.nodes):
                if existing.description.strip().lower() == norm_desc:
                    existing.last_accessed_at = created_at or utc_now()
                    return existing

        kws = list(
            {
                *(keywords or []),
                *_tokenize(f"{subject} {predicate} {obj} {description}"),
            }
        )
        if landmark_id:
            kws.append(landmark_id.lower())

        emb = compute_text_embedding(f"{subject} {predicate} {obj} {description}")
        ts = created_at or utc_now()
        node = MemoryNode(
            node_type=node_type,
            depth=depth,
            created_at=ts,
            last_accessed_at=ts,
            subject=subject,
            predicate=predicate,
            obj=obj,
            description=description,
            poignancy=max(1.0, min(10.0, float(poignancy))),
            keywords=kws,
            embedding=emb,
            evidence_ids=evidence_ids or [],
            landmark_id=landmark_id,
            x=x,
            y=y,
            z=z,
        )
        self.nodes.append(node)
        self.nodes_by_id[node.node_id] = node
        self._recent_descriptions.add(norm_desc)
        for kw in kws:
            self.keyword_index.setdefault(kw.lower(), set()).add(node.node_id)

        if node.poignancy >= 7.0:
            self._query_cache.clear()

        return node

    def ingest_perceived_event(self, event: PerceivedEvent) -> MemoryNode:
        return self.add_memory(
            node_type=MemoryNodeType.EVENT,
            subject=event.subject,
            predicate=event.predicate,
            obj=event.obj,
            description=event.description,
            poignancy=event.poignancy,
            keywords=event.keywords,
            landmark_id=event.landmark_id,
            x=event.x,
            y=event.y,
            z=event.z,
            created_at=event.created_at,
        )

    def retrieve(
        self,
        query: str,
        top_k: int = 6,
        now: Optional[datetime] = None,
        focal_landmark_id: Optional[str] = None,
        focal_xz: Optional[Tuple[float, float]] = None,
        activity_state: ActivityState = ActivityState.ROUTINE,
        cadence_seconds: float = 300.0,
        use_cache: bool = True,
    ) -> RetrievalResult:
        t0 = time.perf_counter()
        cache_key = (f"{query.strip().lower()}|{focal_landmark_id or ''}", top_k)
        if use_cache and cache_key in self._query_cache:
            cached_ts, cached_res = self._query_cache[cache_key]
            if (time.monotonic() - cached_ts) < min(30.0, cadence_seconds * 0.25):
                return cached_res

        if not self.nodes:
            return RetrievalResult(
                query=query,
                retrieved_nodes=[],
                scores_by_id={},
                retrieval_latency_ms=0.0,
                cadence_seconds=cadence_seconds,
                activity_state=activity_state,
            )

        ref_now = now or utc_now()
        query_emb = compute_text_embedding(query)
        query_kws = set(_tokenize(query))
        if focal_landmark_id:
            query_kws.add(focal_landmark_id.lower())

        scored: List[Tuple[float, MemoryNode]] = []
        scores_by_id: Dict[str, float] = {}

        for node in self.nodes:
            # 1. Recency score
            delta_hours = max(
                0.0, (ref_now - node.last_accessed_at).total_seconds() / 3600.0
            )
            recency_score = self.recency_decay**delta_hours

            # 2. Poignancy / Importance score
            poignancy_score = node.poignancy / 10.0

            # 3. Cosine Semantic Relevance
            cos_sim = cosine_similarity(query_emb, node.embedding)
            relevance_score = (cos_sim + 1.0) * 0.5

            # 4. 3D Spatial & Keyword/Landmark Graph Overlap
            node_kws = {k.lower() for k in node.keywords}
            if query_kws and node_kws:
                overlap = len(query_kws & node_kws) / max(1, len(query_kws))
            else:
                overlap = 0.0
            if focal_landmark_id and node.landmark_id == focal_landmark_id:
                overlap = min(1.0, overlap + 0.45)
            if focal_xz is not None and (node.x != 0.0 or node.z != 0.0):
                dist_m = math.hypot(node.x - focal_xz[0], node.z - focal_xz[1])
                spatial_bonus = max(0.0, 1.0 - dist_m / 360.0) * 0.25
                overlap = min(1.0, overlap + spatial_bonus)

            total = (
                self.alpha_recency * recency_score
                + self.alpha_poignancy * poignancy_score
                + self.alpha_relevance * relevance_score
                + self.alpha_keyword * overlap
            )
            scored.append((total, node))
            scores_by_id[node.node_id] = round(total, 4)

        scored.sort(key=lambda pair: pair[0], reverse=True)
        selected = [node for _, node in scored[:top_k]]
        for node in selected:
            node.last_accessed_at = ref_now

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        result = RetrievalResult(
            query=query,
            retrieved_nodes=selected,
            scores_by_id={n.node_id: scores_by_id[n.node_id] for n in selected},
            retrieval_latency_ms=latency_ms,
            cadence_seconds=cadence_seconds,
            activity_state=activity_state,
        )
        self._query_cache[cache_key] = (time.monotonic(), result)
        return result

    def recent_summaries(self, limit: int = 5) -> List[str]:
        return [n.description for n in self.nodes[-limit:]]
