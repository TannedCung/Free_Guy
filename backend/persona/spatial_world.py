"""
3D Semantic Spatial World, Ecological Fauna Habitat Router & A* Road/Driveway Pathfinder
for Free Guy 2 (Hồ Thủy Điện Tuyên Quang / Na Hang — Left-Handed Unity 6 URP Space).

Loads the compiled GIS-to-Unity region bundle (`regions/na_hang/bundle/world_vectors.json`
and `terrain_core.raw`) so the backend Persona library, FastAPI v2 SimulationEngine, and
Unity 6 Web client share bit-identical:
  - Left-handed 3D coordinates (`+X East, +Y Up, +Z North`) on `1440m x 1120m`
  - 16-bit `513x513` graded terrain heights + bridge/spillway deck spans (`ROAD_SURFACE_OFFSET = 0.0m`)
  - Hydraulic datums (`DAM_CREST_Y = 96.5m`, `RESERVOIR_WATER_Y = 92.0m`,
    `SPILLWAY_WEIR_Y = 89.5m`, `TAILRACE_WATER_Y = 42.0m`)
  - 21 canonical Na Hang landmarks + transparent legacy `bldg_*` alias resolution
  - Connected 3D navigation graph (`NavNode3D` + edges) across all 5 road corridors
  - 10 moving `EcologicalZone3D` wildlife habitats
"""

from __future__ import annotations

from dataclasses import dataclass, field
import heapq
import json
import math
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

import numpy as np

from tools.gis_to_unity.projection import GeoProjector, WarpAxisConfig
from tools.gis_to_unity.region_schema import WorldVectorsManifest

from .models import EcologicalZone3D, PerceivedEvent, Waypoint3D

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_BUNDLE_DIR = REPO_ROOT / "regions" / "na_hang" / "bundle"
DEFAULT_WORLD_VECTORS_PATH = DEFAULT_BUNDLE_DIR / "world_vectors.json"

DAM_CREST_Y = 96.5
RESERVOIR_WATER_Y = 92.0
SPILLWAY_WEIR_Y = 89.5
TAILRACE_WATER_Y = 42.0
RIVER_WATER_Y = TAILRACE_WATER_Y
ROAD_SURFACE_OFFSET = 0.0


@dataclass
class LandmarkNode3D:
    id: str
    name: str
    role: str
    building_type: str
    x: float
    y: float
    z: float
    yaw: float
    access_road_xz: Tuple[float, float]
    nav_node_id: str = ""
    prefab_key: str = ""
    legacy_aliases: List[str] = field(default_factory=list)
    affordances: List[str] = field(default_factory=list)


@dataclass
class NavNode3D:
    node_id: str
    x: float
    y: float
    z: float
    road_id: Optional[str] = None
    landmark_id: Optional[str] = None


class LandmarkRegistryDict(Dict[str, LandmarkNode3D]):
    """
    Canonical `Dict[str, LandmarkNode3D]` of 21 landmarks that transparently resolves
    legacy Phase 4 `bldg_*` IDs on `__contains__`, `__getitem__`, and `get` without
    polluting `len()`, `keys()`, `values()`, or `items()`.
    """

    def __init__(self) -> None:
        super().__init__()
        self.alias_to_canonical: Dict[str, str] = {}

    def register_alias(self, alias: str, canonical_id: str) -> None:
        self.alias_to_canonical[alias] = canonical_id

    def resolve_id(self, key: str) -> str:
        return self.alias_to_canonical.get(key, key)

    def __contains__(self, key: object) -> bool:
        if not isinstance(key, str):
            return False
        return super().__contains__(key) or super().__contains__(
            self.alias_to_canonical.get(key, "")
        )

    def __getitem__(self, key: str) -> LandmarkNode3D:
        if super().__contains__(key):
            return super().__getitem__(key)
        mapped = self.alias_to_canonical.get(key)
        if mapped is not None and super().__contains__(mapped):
            return super().__getitem__(mapped)
        raise KeyError(key)

    def get(  # type: ignore[override]
        self, key: str, default: Optional[LandmarkNode3D] = None
    ) -> Optional[LandmarkNode3D]:
        if super().__contains__(key):
            return super().__getitem__(key)
        mapped = self.alias_to_canonical.get(key)
        if mapped is not None and super().__contains__(mapped):
            return super().__getitem__(mapped)
        return default

    def __iter__(self) -> Iterator[str]:
        return super().__iter__()


def sample_closed_route_xz(
    waypoints: List[Tuple[float, float]],
    distance_traveled: float,
) -> Tuple[float, float, float]:
    """
    Evaluates a closed multi-waypoint habitat route at `distance_traveled` meters
    in left-handed Unity XZ (`0 rad = +Z North, +pi/2 = +X East`).
    """
    n = len(waypoints)
    if n == 0:
        return 0.0, 0.0, 0.0
    if n == 1:
        return waypoints[0][0], waypoints[0][1], 0.0

    seg_lengths: List[float] = []
    total_len = 0.0
    for i in range(n):
        ax, az = waypoints[i]
        bx, bz = waypoints[(i + 1) % n]
        seg_len = max(0.001, math.hypot(bx - ax, bz - az))
        seg_lengths.append(seg_len)
        total_len += seg_len

    d = distance_traveled % total_len
    seg_idx = 0
    for i in range(n):
        if d <= seg_lengths[i] or i == n - 1:
            seg_idx = i
            break
        d -= seg_lengths[i]

    seg_len = seg_lengths[seg_idx]
    u = d / seg_len
    ax, az = waypoints[seg_idx]
    bx, bz = waypoints[(seg_idx + 1) % n]
    cx, cz = waypoints[(seg_idx + 2) % n]
    dir_x = (bx - ax) / seg_len
    dir_z = (bz - az) / seg_len
    next_len = seg_lengths[(seg_idx + 1) % n]
    next_dir_x = (cx - bx) / next_len
    next_dir_z = (cz - bz) / next_len

    corner_blend = (u - 0.8) / 0.2 if u > 0.8 else 0.0
    smooth_dx = dir_x * (1.0 - corner_blend * 0.5) + next_dir_x * (corner_blend * 0.5)
    smooth_dz = dir_z * (1.0 - corner_blend * 0.5) + next_dir_z * (corner_blend * 0.5)
    x = ax + (bx - ax) * u
    z = az + (bz - az) * u
    yaw = math.atan2(smooth_dx, smooth_dz)
    return round(x, 2), round(z, 2), round(yaw, 3)


class SpatialWorld3D:
    """
    Left-handed Unity 3D spatial representation of Hồ Thủy Điện Tuyên Quang (Na Hang).
    """

    def __init__(
        self,
        bundle_or_vectors_path: Path = DEFAULT_WORLD_VECTORS_PATH,
    ) -> None:
        if bundle_or_vectors_path.is_dir():
            vectors_path = bundle_or_vectors_path / "world_vectors.json"
            bundle_dir = bundle_or_vectors_path
        else:
            vectors_path = bundle_or_vectors_path
            bundle_dir = vectors_path.parent

        self.vectors_path = vectors_path
        self.bundle_dir = bundle_dir
        self.manifest = WorldVectorsManifest.model_validate_json(
            json.dumps(json.loads(vectors_path.read_text(encoding="utf-8")))
        )

        meta = self.manifest.meta
        self.world_width_m: float = meta.world_width_m
        self.world_depth_m: float = meta.world_depth_m
        self.half_w: float = self.world_width_m * 0.5
        self.half_d: float = self.world_depth_m * 0.5
        self.heightmap_res: int = meta.core_heightmap_res

        self.projector = GeoProjector(
            center_lat=meta.center_lat,
            center_lon=meta.center_lon,
            world_width_m=meta.world_width_m,
            world_depth_m=meta.world_depth_m,
            mode=meta.projection_mode,
            warp_x=WarpAxisConfig(**meta.warp_x.model_dump()),
            warp_z=WarpAxisConfig(**meta.warp_z.model_dump()),
        )

        raw_path = bundle_dir / "terrain_core.raw"
        raw_u16 = np.frombuffer(raw_path.read_bytes(), dtype="<u2").reshape(
            (self.heightmap_res, self.heightmap_res)
        )
        self.heights_m: np.ndarray = (
            meta.elev_min_m
            + (raw_u16.astype(np.float32) / 65535.0) * meta.elev_span_m
        )

        self.landmarks: LandmarkRegistryDict = LandmarkRegistryDict()
        self.nav_nodes: Dict[str, NavNode3D] = {}
        self.nav_adj: Dict[str, List[Tuple[str, float]]] = {}
        self.ecological_zones: List[EcologicalZone3D] = []
        self._eco_elapsed_s: float = 0.0

        self._load_manifest_graph_and_landmarks()
        self._load_ecological_zones()

    def clone_for_simulation(self) -> SpatialWorld3D:
        """
        Creates a lightweight per-simulation view sharing read-only GIS terrain,
        landmarks, and nav-graph data while isolating mutable ecological fauna state.
        """
        clone = SpatialWorld3D.__new__(SpatialWorld3D)
        clone.vectors_path = self.vectors_path
        clone.bundle_dir = self.bundle_dir
        clone.manifest = self.manifest
        clone.world_width_m = self.world_width_m
        clone.world_depth_m = self.world_depth_m
        clone.half_w = self.half_w
        clone.half_d = self.half_d
        clone.heightmap_res = self.heightmap_res
        clone.projector = self.projector
        clone.heights_m = self.heights_m
        clone.landmarks = self.landmarks
        clone.nav_nodes = self.nav_nodes
        clone.nav_adj = self.nav_adj
        clone.ecological_zones = []
        clone._eco_elapsed_s = 0.0
        clone._load_ecological_zones()
        return clone

    def resolve_landmark_id(self, landmark_id: str) -> str:
        return self.landmarks.resolve_id(landmark_id)

    def unity_xz_to_reverie_tile(self, x: float, z: float) -> Tuple[int, int]:
        return self.projector.unity_xz_to_reverie_tile(x, z)

    def reverie_tile_to_unity_xz(self, tile_x: float, tile_y: float) -> Tuple[float, float]:
        return self.projector.reverie_tile_to_unity_xz(tile_x, tile_y)

    def get_terrain_height(self, x: float, z: float) -> float:
        """Bilinear sample of `terrain_core.raw` (`row 0 = South -Z`, `row N-1 = North +Z`)."""
        n_minus_1 = self.heightmap_res - 1
        u = max(0.0, min(float(n_minus_1) - 1e-4, ((x + self.half_w) / self.world_width_m) * n_minus_1))
        v = max(0.0, min(float(n_minus_1) - 1e-4, ((z + self.half_d) / self.world_depth_m) * n_minus_1))
        i0 = int(math.floor(u))
        j0 = int(math.floor(v))
        fu = u - i0
        fv = v - j0
        h00 = float(self.heights_m[j0, i0])
        h01 = float(self.heights_m[j0, i0 + 1])
        h10 = float(self.heights_m[j0 + 1, i0])
        h11 = float(self.heights_m[j0 + 1, i0 + 1])
        h0 = h00 * (1.0 - fu) + h01 * fu
        h1 = h10 * (1.0 - fu) + h11 * fu
        return round(h0 * (1.0 - fv) + h1 * fv, 2)

    def get_walkable_surface_height(self, x: float, z: float) -> float:
        """
        Matches Unity `WorldHeightSampler.GetWalkableHeight(x, z)`: returns bridge/spillway
        deck height when `(x, z)` lies on a road `on_deck` segment, reservoir pontoon height
        near floating waterfront piers, or the graded terrain height (`ROAD_SURFACE_OFFSET = 0.0m`).
        """
        terr_h = self.get_terrain_height(x, z)
        for rd in self.manifest.roads:
            if not rd.deck_spans:
                continue
            half_band = rd.flat_half_w + 1.0
            for idx in range(len(rd.knots) - 1):
                ka = rd.knots[idx]
                kb = rd.knots[idx + 1]
                if not (ka.on_deck or kb.on_deck):
                    continue
                dx = kb.x - ka.x
                dz = kb.z - ka.z
                l2 = dx * dx + dz * dz
                if l2 < 1e-6:
                    continue
                t = max(0.0, min(1.0, ((x - ka.x) * dx + (z - ka.z) * dz) / l2))
                qx = ka.x + dx * t
                qz = ka.z + dz * t
                if math.hypot(x - qx, z - qz) <= half_band:
                    return round(ka.y + (kb.y - ka.y) * t + ROAD_SURFACE_OFFSET, 2)
        return round(terr_h + ROAD_SURFACE_OFFSET, 2)

    def _load_manifest_graph_and_landmarks(self) -> None:
        for nd in self.manifest.nav_graph.nodes:
            self.nav_nodes[nd.node_id] = NavNode3D(
                node_id=nd.node_id,
                x=nd.x,
                y=nd.y,
                z=nd.z,
                road_id=nd.road_id,
                landmark_id=nd.landmark_id,
            )
            self.nav_adj.setdefault(nd.node_id, [])

        for ed in self.manifest.nav_graph.edges:
            self.nav_adj.setdefault(ed.from_id, []).append((ed.to_id, ed.cost_m))
            self.nav_adj.setdefault(ed.to_id, []).append((ed.from_id, ed.cost_m))

        for lm in self.manifest.landmarks:
            b_nid = f"nav_lm_{lm.id}"
            node = LandmarkNode3D(
                id=lm.id,
                name=lm.real_world_name,
                role=lm.role,
                building_type=lm.category,
                x=lm.x,
                y=lm.y,
                z=lm.z,
                yaw=lm.yaw_rad,
                access_road_xz=lm.access_xz,
                nav_node_id=b_nid,
                prefab_key=lm.prefab_key,
                legacy_aliases=list(lm.legacy_aliases),
                affordances=list(lm.affordances),
            )
            self.landmarks[lm.id] = node
            for alias in lm.legacy_aliases:
                self.landmarks.register_alias(alias, lm.id)

    def _load_ecological_zones(self) -> None:
        self.ecological_zones = [
            EcologicalZone3D(
                zone_id=ez.zone_id,
                species_name=ez.species_name,
                vietnamese_name=ez.vietnamese_name,
                collective_noun=ez.collective_noun,
                habitat_type=ez.habitat_type,
                prefab_key=ez.prefab_key,
                count=ez.count,
                center_x=ez.center_x,
                center_y=ez.center_y,
                center_z=ez.center_z,
                patrol_radius_m=ez.patrol_radius_m,
                route_waypoints_xz=list(ez.route_waypoints_xz),
                speed_m_per_s=ez.speed_m_per_s,
                poignancy=ez.poignancy,
            )
            for ez in self.manifest.ecological_zones
        ]
        self.advance_ecological_zones(0.0)

    def advance_ecological_zones(
        self,
        elapsed_seconds: Optional[float] = None,
        dt_seconds: Optional[float] = None,
    ) -> None:
        if dt_seconds is not None:
            self._eco_elapsed_s += max(0.0, dt_seconds)
        elif elapsed_seconds is not None:
            self._eco_elapsed_s += max(0.0, elapsed_seconds)
        total_elapsed = self._eco_elapsed_s
        for idx, zone in enumerate(self.ecological_zones):
            dist = total_elapsed * zone.speed_m_per_s + idx * 14.0
            rx, rz, yaw = sample_closed_route_xz(zone.route_waypoints_xz, dist)
            zone.current_x = rx
            zone.current_z = rz
            zone.heading_yaw = yaw
            hab_lower = zone.habitat_type.lower()
            if (
                "water" in hab_lower
                or "shoreline" in hab_lower
                or "cove" in hab_lower
                or "aerial" in hab_lower
            ):
                zone.current_y = zone.center_y
            else:
                zone.current_y = self.get_terrain_height(rx, rz)

    def get_nearby_ecological_zones(
        self,
        x: float,
        z: float,
        radius: float = 115.0,
        radius_m: Optional[float] = None,
    ) -> List[EcologicalZone3D]:
        eff_r = radius_m if radius_m is not None else radius
        matches: List[Tuple[float, EcologicalZone3D]] = []
        for zone in self.ecological_zones:
            d = math.hypot(zone.current_x - x, zone.current_z - z)
            if d <= eff_r + zone.patrol_radius_m:
                matches.append((d, zone))
        matches.sort(key=lambda item: item[0])
        return [z for _, z in matches]

    def get_ambient_events_near(
        self,
        x: float,
        z: float,
        radius_m: float = 135.0,
    ) -> List[PerceivedEvent]:
        events: List[PerceivedEvent] = []
        for lm in self.landmarks.values():
            dist = math.hypot(lm.x - x, lm.z - z)
            if dist <= radius_m:
                aff = lm.affordances[0] if lm.affordances else "scenic highland activity"
                salience = 6.2 if dist < 40.0 else 4.8
                events.append(
                    PerceivedEvent(
                        subject=lm.name,
                        predicate="offers",
                        obj=aff,
                        description=f"{lm.name} ({dist:.0f}m away) offers {aff}.",
                        x=lm.x,
                        y=lm.y,
                        z=lm.z,
                        landmark_id=lm.id,
                        poignancy=salience,
                        keywords=[lm.id, lm.role, *lm.legacy_aliases, *aff.lower().split()],
                    )
                )
        return events

    def get_nearest_landmark(self, x: float, z: float) -> LandmarkNode3D:
        return min(
            self.landmarks.values(),
            key=lambda lm: math.hypot(lm.x - x, lm.z - z),
        )

    def find_path_3d(
        self,
        start_xz: Tuple[float, float],
        target_landmark_id: str,
    ) -> List[Waypoint3D]:
        """
        Computes a 3D road/driveway-following path from `start_xz` to `target_landmark_id`
        (supporting both canonical 21-landmark IDs and legacy `bldg_*` aliases).
        """
        target_lm = self.landmarks.get(target_landmark_id)
        if target_lm is None:
            sx, sz = start_xz
            return [Waypoint3D(x=sx, y=self.get_walkable_surface_height(sx, sz), z=sz)]

        start_nid = min(
            self.nav_nodes.keys(),
            key=lambda nid: math.hypot(
                self.nav_nodes[nid].x - start_xz[0],
                self.nav_nodes[nid].z - start_xz[1],
            ),
        )
        goal_nid = target_lm.nav_node_id
        if start_nid == goal_nid:
            return [
                Waypoint3D(
                    x=target_lm.x,
                    y=target_lm.y,
                    z=target_lm.z,
                    landmark_id=target_landmark_id,
                )
            ]

        goal_node = self.nav_nodes[goal_nid]
        open_heap: List[Tuple[float, str]] = [(0.0, start_nid)]
        g_score: Dict[str, float] = {start_nid: 0.0}
        came_from: Dict[str, str] = {}

        while open_heap:
            _, curr = heapq.heappop(open_heap)
            if curr == goal_nid:
                break
            for nxt, weight in self.nav_adj.get(curr, []):
                tentative_g = g_score[curr] + weight
                if tentative_g < g_score.get(nxt, float("inf")):
                    came_from[nxt] = curr
                    g_score[nxt] = tentative_g
                    n_node = self.nav_nodes[nxt]
                    h = math.hypot(n_node.x - goal_node.x, n_node.z - goal_node.z)
                    heapq.heappush(open_heap, (tentative_g + h, nxt))

        if goal_nid not in came_from:
            sx, sz = start_xz
            mx, mz = (sx + target_lm.x) * 0.5, (sz + target_lm.z) * 0.5
            return [
                Waypoint3D(x=sx, y=self.get_walkable_surface_height(sx, sz), z=sz),
                Waypoint3D(x=mx, y=self.get_walkable_surface_height(mx, mz), z=mz),
                Waypoint3D(
                    x=target_lm.x,
                    y=target_lm.y,
                    z=target_lm.z,
                    landmark_id=target_landmark_id,
                ),
            ]

        path_nids: List[str] = []
        curr_trace: Optional[str] = goal_nid
        while curr_trace is not None:
            path_nids.append(curr_trace)
            curr_trace = came_from.get(curr_trace)
        path_nids.reverse()

        waypoints = [
            Waypoint3D(
                x=self.nav_nodes[nid].x,
                y=self.nav_nodes[nid].y,
                z=self.nav_nodes[nid].z,
                landmark_id=self.nav_nodes[nid].landmark_id,
                road_id=self.nav_nodes[nid].road_id,
            )
            for nid in path_nids
        ]
        if waypoints:
            waypoints[-1].landmark_id = target_landmark_id
        return waypoints
