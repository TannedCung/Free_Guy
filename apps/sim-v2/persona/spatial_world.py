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
import math
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

import numpy as np

from tools.gis_to_unity.projection import GeoProjector, WarpAxisConfig
from tools.gis_to_unity.region_schema import WorldVectorsManifest

from .models import EcologicalZone3D, PerceivedEvent, Waypoint3D

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_BUNDLE_DIR = REPO_ROOT / "packages" / "regions" / "na_hang" / "bundle"
DEFAULT_WORLD_VECTORS_PATH = DEFAULT_BUNDLE_DIR / "world_vectors.json"

DAM_CREST_Y = 96.5
RESERVOIR_WATER_Y = 92.0
SPILLWAY_WEIR_Y = 89.5
TAILRACE_WATER_Y = 42.0
RIVER_WATER_Y = TAILRACE_WATER_Y
ROAD_SURFACE_OFFSET = 0.0


def _quintic_smooth01(t: float) -> float:
    if t <= 0.0:
        return 0.0
    if t >= 1.0:
        return 1.0
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def _quintic_falloff(dist: float, radius: float) -> float:
    if dist <= 0.0:
        return 1.0
    if dist >= radius or radius <= 1e-9:
        return 0.0
    return 1.0 - _quintic_smooth01(dist / radius)


def _polyline_cum_lengths(pts: List[Tuple[float, float]]) -> List[float]:
    if not pts:
        return []
    cum = [0.0]
    acc = 0.0
    for idx in range(1, len(pts)):
        acc += math.hypot(pts[idx][0] - pts[idx - 1][0], pts[idx][1] - pts[idx - 1][1])
        cum.append(acc)
    return cum


def _closest_point_on_polyline_rh(
    x: float,
    z_rh: float,
    pts: List[Tuple[float, float]],
    cum: List[float],
) -> Tuple[float, float, float]:
    """Returns `(dist, station_m, signed_left)` in RH coordinates matching `compile_region.py`."""
    best_dist_sq = float("inf")
    best_station = 0.0
    best_signed_left = 0.0
    for idx in range(len(pts) - 1):
        ax, az = pts[idx]
        bx, bz = pts[idx + 1]
        vx = bx - ax
        vz = bz - az
        l2 = vx * vx + vz * vz
        if l2 < 1e-8:
            continue
        t = ((x - ax) * vx + (z_rh - az) * vz) / l2
        if t < 0.0:
            t = 0.0
        elif t > 1.0:
            t = 1.0
        px = ax + vx * t
        pz = az + vz * t
        dx = x - px
        dz = z_rh - pz
        d2 = dx * dx + dz * dz
        if d2 < best_dist_sq:
            best_dist_sq = d2
            seg_len = math.sqrt(l2)
            tx = vx / seg_len
            tz = vz / seg_len
            best_station = cum[idx] + seg_len * t
            best_signed_left = dx * tz - dz * tx
    return (math.sqrt(best_dist_sq) if best_dist_sq < float("inf") else 0.0, best_station, best_signed_left)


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


def _precompute_closed_route(
    waypoints: List[Tuple[float, float]],
) -> Tuple[List[Tuple[float, float]], List[float], float, List[float], List[float]]:
    n = len(waypoints)
    seg_lengths: List[float] = []
    dirs_x: List[float] = []
    dirs_z: List[float] = []
    total_len = 0.0
    if n >= 2:
        for i in range(n):
            ax, az = waypoints[i]
            bx, bz = waypoints[(i + 1) % n]
            seg_len = max(0.001, math.hypot(bx - ax, bz - az))
            seg_lengths.append(seg_len)
            dirs_x.append((bx - ax) / seg_len)
            dirs_z.append((bz - az) / seg_len)
            total_len += seg_len
    return list(waypoints), seg_lengths, total_len, dirs_x, dirs_z


def _sample_precomputed_closed_route(
    waypoints: List[Tuple[float, float]],
    seg_lengths: List[float],
    total_len: float,
    dirs_x: List[float],
    dirs_z: List[float],
    distance_traveled: float,
) -> Tuple[float, float, float]:
    n = len(waypoints)
    if n == 0:
        return 0.0, 0.0, 0.0
    if n == 1:
        return waypoints[0][0], waypoints[0][1], 0.0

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
    nxt_idx = (seg_idx + 1) % n
    bx, bz = waypoints[nxt_idx]
    dir_x = dirs_x[seg_idx]
    dir_z = dirs_z[seg_idx]
    next_dir_x = dirs_x[nxt_idx]
    next_dir_z = dirs_z[nxt_idx]

    corner_blend = (u - 0.8) / 0.2 if u > 0.8 else 0.0
    smooth_dx = dir_x * (1.0 - corner_blend * 0.5) + next_dir_x * (corner_blend * 0.5)
    smooth_dz = dir_z * (1.0 - corner_blend * 0.5) + next_dir_z * (corner_blend * 0.5)
    x = ax + (bx - ax) * u
    z = az + (bz - az) * u
    yaw = math.atan2(smooth_dx, smooth_dz)
    return round(x, 2), round(z, 2), round(yaw, 3)


def astar_nav_graph_csr(
    start_x: float,
    start_z: float,
    goal_idx: int,
    node_xz: np.typing.NDArray[np.float64],
    csr_offsets: np.typing.NDArray[np.int32],
    csr_neighbors: np.typing.NDArray[np.int32],
    csr_weights: np.typing.NDArray[np.float64],
) -> List[int]:
    """
    Pure numeric nearest-node + A* search over a compact CSR 3D navigation graph.
    Returns ordered node indices from nearest start node to `goal_idx`, or `[]` if unreachable.
    """
    if node_xz.ndim != 2 or node_xz.shape[1] < 2:
        return []
    n = int(node_xz.shape[0])
    if n == 0 or goal_idx < 0 or goal_idx >= n:
        return []
    if csr_offsets.ndim != 1 or int(csr_offsets.shape[0]) < n + 1:
        return []
    if csr_neighbors.ndim != 1 or csr_weights.ndim != 1:
        return []
    max_e = min(int(csr_neighbors.shape[0]), int(csr_weights.shape[0]))

    best_idx = 0
    best_d = float("inf")
    for i in range(n):
        d = math.hypot(float(node_xz[i, 0]) - start_x, float(node_xz[i, 1]) - start_z)
        if d < best_d:
            best_d = d
            best_idx = i

    if best_idx == goal_idx:
        return [goal_idx]

    gx = float(node_xz[goal_idx, 0])
    gz = float(node_xz[goal_idx, 1])
    inf = float("inf")
    g_score = [inf] * n
    came_from = [-1] * n
    g_score[best_idx] = 0.0
    open_heap: List[Tuple[float, int]] = [(0.0, best_idx)]
    found = False

    while open_heap:
        _, curr = heapq.heappop(open_heap)
        if curr == goal_idx:
            found = True
            break
        curr_g = g_score[curr]
        start_e = int(csr_offsets[curr])
        end_e = int(csr_offsets[curr + 1])
        if start_e < 0 or end_e < start_e or end_e > max_e:
            continue
        for e in range(start_e, end_e):
            nxt = int(csr_neighbors[e])
            if nxt < 0 or nxt >= n:
                continue
            tentative_g = curr_g + float(csr_weights[e])
            if tentative_g < g_score[nxt]:
                came_from[nxt] = curr
                g_score[nxt] = tentative_g
                h = math.hypot(float(node_xz[nxt, 0]) - gx, float(node_xz[nxt, 1]) - gz)
                heapq.heappush(open_heap, (tentative_g + h, nxt))

    if not found:
        return []

    path: List[int] = []
    curr_trace = goal_idx
    while curr_trace != -1:
        path.append(curr_trace)
        curr_trace = came_from[curr_trace]
    path.reverse()
    return path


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
            vectors_path.read_text(encoding="utf-8")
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
            meta.elev_min_m + (raw_u16.astype(np.float32) / 65535.0) * meta.elev_span_m
        )

        self.landmarks: LandmarkRegistryDict = LandmarkRegistryDict()
        self.nav_nodes: Dict[str, NavNode3D] = {}
        self.nav_adj: Dict[str, List[Tuple[str, float]]] = {}
        self._nav_nodes_list: List[NavNode3D] = []
        self._nav_id_to_idx: Dict[str, int] = {}
        self._nav_xz: np.ndarray = np.empty((0, 2), dtype=np.float64)
        self._nav_csr_offsets: np.ndarray = np.zeros((1,), dtype=np.int32)
        self._nav_csr_neighbors: np.ndarray = np.empty((0,), dtype=np.int32)
        self._nav_csr_weights: np.ndarray = np.empty((0,), dtype=np.float64)
        self._deck_segments: List[
            Tuple[float, float, float, float, float, float, float, float]
        ] = []
        self._deck_bbox: Optional[Tuple[float, float, float, float]] = None
        self._dam_crest_road_segments: List[
            Tuple[float, float, float, float, float, float]
        ] = []
        self._dam_crest_road_bbox: Optional[Tuple[float, float, float, float]] = None
        self._dam_crest_rh: List[Tuple[float, float]] = []
        self._dam_crest_cum: List[float] = []
        self._dam_crest_total_len: float = 0.0
        self._cfrd_rockfill_spine_rh: List[Tuple[float, float]] = []
        self._cfrd_rockfill_cum: List[float] = []
        self._cfrd_rockfill_len: float = 0.0
        self._weir_center_rh: Tuple[float, float] = (0.0, 0.0)
        self._flow_dir_rh: Tuple[float, float] = (0.0, 1.0)
        self._weir_axis_dir_rh: Tuple[float, float] = (-1.0, 0.0)
        self._spill_station_min: float = 0.0
        self._spill_station_max: float = 0.0
        self._dam_crest_y: float = float(self.manifest.hydraulics.dam_crest_y)
        self.ecological_zones: List[EcologicalZone3D] = []
        self._eco_routes: List[
            Tuple[
                List[Tuple[float, float]], List[float], float, List[float], List[float]
            ]
        ] = []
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
        clone._nav_nodes_list = self._nav_nodes_list
        clone._nav_id_to_idx = self._nav_id_to_idx
        clone._nav_xz = self._nav_xz
        clone._nav_csr_offsets = self._nav_csr_offsets
        clone._nav_csr_neighbors = self._nav_csr_neighbors
        clone._nav_csr_weights = self._nav_csr_weights
        clone._deck_segments = self._deck_segments
        clone._deck_bbox = self._deck_bbox
        clone._dam_crest_road_segments = self._dam_crest_road_segments
        clone._dam_crest_road_bbox = self._dam_crest_road_bbox
        clone._dam_crest_rh = self._dam_crest_rh
        clone._dam_crest_cum = self._dam_crest_cum
        clone._dam_crest_total_len = self._dam_crest_total_len
        clone._cfrd_rockfill_spine_rh = self._cfrd_rockfill_spine_rh
        clone._cfrd_rockfill_cum = self._cfrd_rockfill_cum
        clone._cfrd_rockfill_len = self._cfrd_rockfill_len
        clone._weir_center_rh = self._weir_center_rh
        clone._flow_dir_rh = self._flow_dir_rh
        clone._weir_axis_dir_rh = self._weir_axis_dir_rh
        clone._spill_station_min = self._spill_station_min
        clone._spill_station_max = self._spill_station_max
        clone._dam_crest_y = self._dam_crest_y
        clone.ecological_zones = []
        clone._eco_routes = []
        clone._eco_elapsed_s = 0.0
        clone._load_ecological_zones()
        return clone

    def resolve_landmark_id(self, landmark_id: str) -> str:
        return self.landmarks.resolve_id(landmark_id)

    def unity_xz_to_reverie_tile(self, x: float, z: float) -> Tuple[int, int]:
        return self.projector.unity_xz_to_reverie_tile(x, z)

    def reverie_tile_to_unity_xz(
        self, tile_x: float, tile_y: float
    ) -> Tuple[float, float]:
        return self.projector.reverie_tile_to_unity_xz(tile_x, tile_y)

    def get_terrain_height(self, x: float, z: float) -> float:
        """Bilinear sample of `terrain_core.raw` (`row 0 = South -Z`, `row N-1 = North +Z`)."""
        n_minus_1 = self.heightmap_res - 1
        u = max(
            0.0,
            min(
                float(n_minus_1) - 1e-4,
                ((x + self.half_w) / self.world_width_m) * n_minus_1,
            ),
        )
        v = max(
            0.0,
            min(
                float(n_minus_1) - 1e-4,
                ((z + self.half_d) / self.world_depth_m) * n_minus_1,
            ),
        )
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

    def _compute_dam_3d_crest_cap_weight_u(self, x_u: float, z_u: float) -> float:
        """Exact mirror of `compile_region.py:compute_dam_3d_crest_cap_weight_rh` in Unity LH space."""
        if len(self._dam_crest_rh) < 2:
            return 0.0
        z_rh = -z_u
        d_dist, d_st, d_left = _closest_point_on_polyline_rh(
            x_u, z_rh, self._dam_crest_rh, self._dam_crest_cum
        )
        if d_st <= 0.0:
            d_end = math.hypot(
                x_u - self._dam_crest_rh[0][0], z_rh - self._dam_crest_rh[0][1]
            )
        elif d_st >= self._dam_crest_total_len:
            d_end = math.hypot(
                x_u - self._dam_crest_rh[-1][0], z_rh - self._dam_crest_rh[-1][1]
            )
        else:
            d_end = 0.0
        if (
            self._spill_station_min - 2.0 <= d_st <= self._spill_station_max + 2.0
            and abs(d_left) <= 16.0
        ):
            return 0.0
        w_poly = _quintic_falloff(max(0.0, d_dist - 10.5), 11.5) * _quintic_falloff(
            max(0.0, d_end - 6.5), 15.5
        )
        rx_w = x_u - self._weir_center_rh[0]
        rz_w = z_rh - self._weir_center_rh[1]
        s_ch = rx_w * self._flow_dir_rh[0] + rz_w * self._flow_dir_rh[1]
        se_lat = -(rx_w * self._weir_axis_dir_rh[0] + rz_w * self._weir_axis_dir_rh[1])
        w_nw_wing = (
            0.0
            if abs(se_lat) <= 38.0
            else _quintic_falloff(max(0.0, abs(s_ch) - 8.0), 10.0)
            * _quintic_falloff(max(0.0, -90.0 - se_lat), 14.0)
            * _quintic_falloff(max(0.0, se_lat - 120.0), 14.0)
        )
        w_se_chord = 0.0
        if len(self._cfrd_rockfill_spine_rh) >= 2:
            cf_dist, cf_st, _ = _closest_point_on_polyline_rh(
                x_u, z_rh, self._cfrd_rockfill_spine_rh, self._cfrd_rockfill_cum
            )
            if cf_st <= 0.0:
                cf_end = math.hypot(
                    x_u - self._cfrd_rockfill_spine_rh[0][0],
                    z_rh - self._cfrd_rockfill_spine_rh[0][1],
                )
            elif cf_st >= self._cfrd_rockfill_len:
                cf_end = math.hypot(
                    x_u - self._cfrd_rockfill_spine_rh[-1][0],
                    z_rh - self._cfrd_rockfill_spine_rh[-1][1],
                )
            else:
                cf_end = 0.0
            w_se_chord = _quintic_falloff(
                max(0.0, cf_dist - 9.0), 10.5
            ) * _quintic_falloff(max(0.0, cf_end - 5.0), 14.0)
        return max(w_poly, w_nw_wing, w_se_chord)

    def get_walkable_surface_height(self, x: float, z: float) -> float:
        """
        Matches Unity `WorldHeightSampler.GetWalkableHeight(x, z)` and Three.js `worldModel.ts`
        (`<0.05m` parity): returns bridge/spillway deck height on `on_deck` road segments
        (`flat_half_w + 0.5m` band), blends non-deck `dam_crest_road` onto the 3D `96.5m`
        dam crest cap, or returns the graded terrain height (`ROAD_SURFACE_OFFSET = 0.0m`).
        """
        bbox = self._deck_bbox
        if bbox is not None and bbox[0] <= x <= bbox[1] and bbox[2] <= z <= bbox[3]:
            for (
                ka_x,
                ka_z,
                ka_y,
                dx,
                dz,
                dy,
                inv_l2,
                half_band_sq,
            ) in self._deck_segments:
                t = ((x - ka_x) * dx + (z - ka_z) * dz) * inv_l2
                if t < 0.0:
                    t = 0.0
                elif t > 1.0:
                    t = 1.0
                ex = x - (ka_x + dx * t)
                ez = z - (ka_z + dz * t)
                if ex * ex + ez * ez <= half_band_sq:
                    return round(ka_y + dy * t + ROAD_SURFACE_OFFSET, 2)

        terr_h = self.get_terrain_height(x, z)
        dc_bbox = self._dam_crest_road_bbox
        if (
            dc_bbox is not None
            and dc_bbox[0] <= x <= dc_bbox[1]
            and dc_bbox[2] <= z <= dc_bbox[3]
        ):
            best_d2 = float("inf")
            best_cx = 0.0
            best_cz = 0.0
            for ka_x, ka_z, dx, dz, inv_l2, half_band_sq in self._dam_crest_road_segments:
                t = ((x - ka_x) * dx + (z - ka_z) * dz) * inv_l2
                if t < 0.0:
                    t = 0.0
                elif t > 1.0:
                    t = 1.0
                cx = ka_x + dx * t
                cz = ka_z + dz * t
                ex = x - cx
                ez = z - cz
                d2 = ex * ex + ez * ez
                if d2 <= half_band_sq and d2 < best_d2:
                    best_d2 = d2
                    best_cx = cx
                    best_cz = cz
            if best_d2 < float("inf"):
                w_dam = self._compute_dam_3d_crest_cap_weight_u(best_cx, best_cz)
                if w_dam > 0.05:
                    blend = _quintic_smooth01((w_dam - 0.05) / 0.45)
                    return round(
                        terr_h + (self._dam_crest_y - terr_h) * blend + ROAD_SURFACE_OFFSET,
                        2,
                    )

        return round(terr_h + ROAD_SURFACE_OFFSET, 2)

    def _load_manifest_graph_and_landmarks(self) -> None:
        for nd in self.manifest.nav_graph.nodes:
            node = NavNode3D(
                node_id=nd.node_id,
                x=nd.x,
                y=nd.y,
                z=nd.z,
                road_id=nd.road_id,
                landmark_id=nd.landmark_id,
            )
            self.nav_nodes[nd.node_id] = node
            self.nav_adj.setdefault(nd.node_id, [])

        for ed in self.manifest.nav_graph.edges:
            self.nav_adj.setdefault(ed.from_id, []).append((ed.to_id, ed.cost_m))
            self.nav_adj.setdefault(ed.to_id, []).append((ed.from_id, ed.cost_m))

        # Build compact CSR arrays for fast nearest-node + A* pathfinding
        self._nav_nodes_list = list(self.nav_nodes.values())
        self._nav_id_to_idx = {
            node.node_id: idx for idx, node in enumerate(self._nav_nodes_list)
        }
        n_nodes = len(self._nav_nodes_list)
        self._nav_xz = np.array(
            [(node.x, node.z) for node in self._nav_nodes_list], dtype=np.float64
        ).reshape((n_nodes, 2))
        offsets: List[int] = [0]
        neighbors: List[int] = []
        weights: List[float] = []
        for node in self._nav_nodes_list:
            for nxt_id, weight in self.nav_adj.get(node.node_id, []):
                nxt_idx = self._nav_id_to_idx.get(nxt_id)
                if nxt_idx is not None:
                    neighbors.append(nxt_idx)
                    weights.append(float(weight))
            offsets.append(len(neighbors))
        self._nav_csr_offsets = np.array(offsets, dtype=np.int32)
        self._nav_csr_neighbors = np.array(neighbors, dtype=np.int32)
        self._nav_csr_weights = np.array(weights, dtype=np.float64)

        # Precompute road deck segments + dam_crest_road 3D crest-cap geometry for O(1) fast rejection
        deck_segments: List[
            Tuple[float, float, float, float, float, float, float, float]
        ] = []
        min_x = float("inf")
        max_x = float("-inf")
        min_z = float("inf")
        max_z = float("-inf")
        dam_crest_road_segments: List[
            Tuple[float, float, float, float, float, float]
        ] = []
        dc_min_x = float("inf")
        dc_max_x = float("-inf")
        dc_min_z = float("inf")
        dc_max_z = float("-inf")
        for rd in self.manifest.roads:
            half_band = rd.flat_half_w + 0.5
            half_band_sq = half_band * half_band
            knots = rd.knots
            if rd.deck_spans:
                for idx in range(len(knots) - 1):
                    ka = knots[idx]
                    kb = knots[idx + 1]
                    if not (ka.on_deck or kb.on_deck):
                        continue
                    dx = kb.x - ka.x
                    dz = kb.z - ka.z
                    l2 = dx * dx + dz * dz
                    if l2 < 1e-6:
                        continue
                    deck_segments.append(
                        (ka.x, ka.z, ka.y, dx, dz, kb.y - ka.y, 1.0 / l2, half_band_sq)
                    )
                    lo_x = min(ka.x, kb.x) - half_band
                    hi_x = max(ka.x, kb.x) + half_band
                    lo_z = min(ka.z, kb.z) - half_band
                    hi_z = max(ka.z, kb.z) + half_band
                    if lo_x < min_x:
                        min_x = lo_x
                    if hi_x > max_x:
                        max_x = hi_x
                    if lo_z < min_z:
                        min_z = lo_z
                    if hi_z > max_z:
                        max_z = hi_z
            if rd.id == "dam_crest_road":
                for idx in range(len(knots) - 1):
                    ka = knots[idx]
                    kb = knots[idx + 1]
                    if ka.on_deck and kb.on_deck:
                        continue
                    dx = kb.x - ka.x
                    dz = kb.z - ka.z
                    l2 = dx * dx + dz * dz
                    if l2 < 1e-6:
                        continue
                    dam_crest_road_segments.append(
                        (ka.x, ka.z, dx, dz, 1.0 / l2, half_band_sq)
                    )
                    lo_x = min(ka.x, kb.x) - half_band
                    hi_x = max(ka.x, kb.x) + half_band
                    lo_z = min(ka.z, kb.z) - half_band
                    hi_z = max(ka.z, kb.z) + half_band
                    if lo_x < dc_min_x:
                        dc_min_x = lo_x
                    if hi_x > dc_max_x:
                        dc_max_x = hi_x
                    if lo_z < dc_min_z:
                        dc_min_z = lo_z
                    if hi_z > dc_max_z:
                        dc_max_z = hi_z
        self._deck_segments = deck_segments
        self._deck_bbox = (min_x, max_x, min_z, max_z) if deck_segments else None
        self._dam_crest_road_segments = dam_crest_road_segments
        self._dam_crest_road_bbox = (
            (dc_min_x, dc_max_x, dc_min_z, dc_max_z)
            if dam_crest_road_segments
            else None
        )

        # Precompute 3D dam crest cap geometry from manifest (RH mirror for exact compiler parity)
        self._dam_crest_rh = [
            (float(px), -float(pz)) for px, pz in self.manifest.dam_crest_polyline_xz
        ]
        self._dam_crest_cum = _polyline_cum_lengths(self._dam_crest_rh)
        self._dam_crest_total_len = (
            self._dam_crest_cum[-1] if self._dam_crest_cum else 0.0
        )
        if len(self._dam_crest_rh) >= 8:
            self._cfrd_rockfill_spine_rh = [
                self._dam_crest_rh[5],
                self._dam_crest_rh[6],
                self._dam_crest_rh[7],
                self._dam_crest_rh[-1],
            ]
            self._cfrd_rockfill_cum = _polyline_cum_lengths(
                self._cfrd_rockfill_spine_rh
            )
            self._cfrd_rockfill_len = self._cfrd_rockfill_cum[-1] or 1.0
        sp = self.manifest.spillway
        self._weir_center_rh = (float(sp.weir_center_xz[0]), -float(sp.weir_center_xz[1]))
        self._flow_dir_rh = (float(sp.flow_dir_xz[0]), -float(sp.flow_dir_xz[1]))
        self._weir_axis_dir_rh = (
            float(sp.weir_axis_dir_xz[0]),
            -float(sp.weir_axis_dir_xz[1]),
        )
        if len(self._dam_crest_rh) >= 2:
            _, weir_st, _ = _closest_point_on_polyline_rh(
                self._weir_center_rh[0],
                self._weir_center_rh[1],
                self._dam_crest_rh,
                self._dam_crest_cum,
            )
            half_weir = 0.5 * float(sp.weir_width_m)
            self._spill_station_min = weir_st - half_weir
            self._spill_station_max = weir_st + half_weir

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
        self._eco_routes = [
            _precompute_closed_route(zone.route_waypoints_xz)
            for zone in self.ecological_zones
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
        if len(self._eco_routes) != len(self.ecological_zones):
            self._eco_routes = [
                _precompute_closed_route(zone.route_waypoints_xz)
                for zone in self.ecological_zones
            ]
        for idx, zone in enumerate(self.ecological_zones):
            dist = total_elapsed * zone.speed_m_per_s + idx * 14.0
            cached = self._eco_routes[idx]
            if cached[0] != zone.route_waypoints_xz:
                cached = _precompute_closed_route(zone.route_waypoints_xz)
                self._eco_routes[idx] = cached
            rx, rz, yaw = _sample_precomputed_closed_route(
                cached[0], cached[1], cached[2], cached[3], cached[4], dist
            )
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
                aff = (
                    lm.affordances[0] if lm.affordances else "scenic highland activity"
                )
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
                        keywords=[
                            lm.id,
                            lm.role,
                            *lm.legacy_aliases,
                            *aff.lower().split(),
                        ],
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

        goal_nid = target_lm.nav_node_id
        goal_idx = self._nav_id_to_idx.get(goal_nid)
        if goal_idx is None:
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

        path_idxs = astar_nav_graph_csr(
            float(start_xz[0]),
            float(start_xz[1]),
            goal_idx,
            self._nav_xz,
            self._nav_csr_offsets,
            self._nav_csr_neighbors,
            self._nav_csr_weights,
        )
        if len(path_idxs) == 1 and path_idxs[0] == goal_idx:
            return [
                Waypoint3D(
                    x=target_lm.x,
                    y=target_lm.y,
                    z=target_lm.z,
                    landmark_id=target_landmark_id,
                )
            ]

        if not path_idxs:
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

        nodes_list = self._nav_nodes_list
        waypoints = [
            Waypoint3D(
                x=nodes_list[idx].x,
                y=nodes_list[idx].y,
                z=nodes_list[idx].z,
                landmark_id=nodes_list[idx].landmark_id,
                road_id=nodes_list[idx].road_id,
            )
            for idx in path_idxs
        ]
        if waypoints:
            waypoints[-1].landmark_id = target_landmark_id
        return waypoints


# >>> fast-anything: backend.persona.spatial_world.astar_nav_graph_csr >>>
# Uses the verified Rust port. FAST_ANYTHING_DISABLE=1 runs the Python above instead.
def _fast_anything_load():
    import os
    import sys

    if os.environ.get("FAST_ANYTHING_DISABLE"):
        return None
    candidates = [
        os.environ.get("FREEGUY_NATIVE_LIB_DIR", ""),
        str(REPO_ROOT / "crates" / "lib"),
        str(REPO_ROOT / ".fast" / "lib"),
    ]
    for lib in candidates:
        if lib and os.path.isdir(lib) and lib not in sys.path:
            sys.path.append(lib)
    try:
        from fa_backend_persona_spatial_world_astar_nav_graph_csr import (
            astar_nav_graph_csr,
        )
    except ImportError:
        return None
    return astar_nav_graph_csr


astar_nav_graph_csr = _fast_anything_load() or astar_nav_graph_csr
del _fast_anything_load
# <<< fast-anything: backend.persona.spatial_world.astar_nav_graph_csr <<<
