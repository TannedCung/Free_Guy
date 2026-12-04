"""Finite, deterministic map performance benchmark driver for `fast-anything`.

Exercises real Free_Guy map workloads across:
  1. `backend_server.path_finder.path_finder_v2` on the real 140x100 `collision_maze.csv`
  2. `tools.gis_to_unity.compile_region.compute_signed_distance_grid` on 257x257 masks
     derived from the real Na Hang `terrain_core.raw` elevation bundle
  3. `backend.persona.spatial_world.SpatialWorld3D` (`find_path_3d` -> `astar_nav_graph_csr`,
     `get_walkable_surface_height`, `advance_ecological_zones`) on `regions/na_hang/bundle/`

Stdout prints ONLY deterministic checksums so `fast-anything bench` verifies exact output
equivalence across Python vs Rust runs. Per-component timings go to stderr when
`BENCH_TIMINGS=1` is set in the environment.
"""

from __future__ import annotations

import csv
import os
from pathlib import Path
import sys
import time
from typing import List, Tuple

import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent
for extra in (
    REPO_ROOT / "apps" / "sim-v2",
    REPO_ROOT / "apps" / "sim-legacy",
    REPO_ROOT / "packages" / "world-tools",
):
    if str(extra) not in sys.path:
        sys.path.insert(0, str(extra))

from persona.spatial_world import SpatialWorld3D  # noqa: E402
from path_finder import path_finder_v2  # noqa: E402
from tools.gis_to_unity.compile_region import compute_signed_distance_grid  # noqa: E402

COLLISION_CSV = (
    REPO_ROOT
    / "apps"
    / "api"
    / "static_dirs"
    / "assets"
    / "the_ville"
    / "matrix"
    / "maze"
    / "collision_maze.csv"
)


def _load_collision_maze() -> List[List[str]]:
    with COLLISION_CSV.open("r", encoding="utf-8") as f:
        raw = [cell.strip() for cell in next(csv.reader(f))]
    width = 140
    return [raw[i : i + width] for i in range(0, len(raw), width)]


def _build_maze_queries(maze: List[List[str]]) -> List[Tuple[Tuple[int, int], Tuple[int, int]]]:
    """Deterministic representative (start, end) pairs on walkable tiles of the 140x100 maze."""
    walkable = [
        (r, c)
        for r in range(len(maze))
        for c in range(len(maze[r]))
        if maze[r][c] == "0"
    ]
    n = len(walkable)
    # Pick 20 well-spread pairs across the map (medium and long paths, plus short/same-tile cases)
    pairs: List[Tuple[Tuple[int, int], Tuple[int, int]]] = []
    for k in range(18):
        s_idx = (k * 373 + 17) % n
        e_idx = (k * 719 + 1403) % n
        pairs.append((walkable[s_idx], walkable[e_idx]))
    # Include short path and identical start==end edge case
    pairs.append((walkable[100], walkable[102]))
    pairs.append((walkable[500], walkable[500]))
    return pairs


def _build_sdf_masks(world: SpatialWorld3D) -> List[Tuple[np.ndarray, float, float]]:
    """Three 257x257 uint8 masks derived from real Na Hang terrain elevation bands."""
    # Downsample 513x513 real terrain_core heights to 257x257
    h257 = world.heights_m[::2, ::2]
    step_x = world.world_width_m / 256.0
    step_z = world.world_depth_m / 256.0
    # 1. Reservoir waterline mask (<= 92.0m in northern half)
    m_res = (h257 <= 92.0).astype(np.uint8)
    # 2. Tailrace / Song Gam valley mask (<= 46.5m)
    m_tail = (h257 <= 46.5).astype(np.uint8)
    # 3. High karst ridge mask (>= 140.0m)
    m_ridge = (h257 >= 140.0).astype(np.uint8)
    return [
        (m_res, step_x, step_z),
        (m_tail, step_x, step_z),
        (m_ridge, step_x, step_z),
    ]


def run_benchmark() -> None:
    show_timings = os.environ.get("BENCH_TIMINGS") == "1"

    # 1. Load fixtures (outside timed kernels where possible)
    maze = _load_collision_maze()
    maze_pairs = _build_maze_queries(maze)

    t_init0 = time.perf_counter()
    world = SpatialWorld3D()
    t_init_ms = (time.perf_counter() - t_init0) * 1000.0

    sdf_inputs = _build_sdf_masks(world)
    landmark_ids = list(world.landmarks.keys())

    # 2. Benchmark backend_server.path_finder.path_finder_v2
    t0 = time.perf_counter()
    pf_total_len = 0
    pf_checksum = 0
    for start, end in maze_pairs:
        path = path_finder_v2(maze, start, end, "32125")
        pf_total_len += len(path)
        for step_idx, (r, c) in enumerate(path):
            pf_checksum = (pf_checksum + (step_idx + 1) * (r * 257 + c)) & 0xFFFFFFFF
    pf_ms = (time.perf_counter() - t0) * 1000.0

    # 3. Benchmark tools.gis_to_unity.compile_region.compute_signed_distance_grid
    t0 = time.perf_counter()
    sdf_checksum = 0.0
    for mask, step_x, step_z in sdf_inputs:
        sdf = compute_signed_distance_grid(mask, step_x, step_z)
        sdf_checksum += float(np.sum(sdf, dtype=np.float64))
    sdf_ms = (time.perf_counter() - t0) * 1000.0

    # 4. Benchmark backend.persona.spatial_world.SpatialWorld3D.find_path_3d (astar_nav_graph_csr)
    t0 = time.perf_counter()
    nav_nodes_list = list(world.nav_nodes.values())
    n_nav = len(nav_nodes_list)
    n_lm = len(landmark_ids)
    astar_calls = 600
    astar_total_wp = 0
    astar_checksum = 0.0
    for k in range(astar_calls):
        sn = nav_nodes_list[(k * 13) % n_nav]
        lm_id = landmark_ids[(k * 7) % n_lm]
        wps = world.find_path_3d((sn.x + 1.5, sn.z - 1.5), lm_id)
        astar_total_wp += len(wps)
        if wps:
            astar_checksum += wps[0].x + wps[-1].z
    astar_ms = (time.perf_counter() - t0) * 1000.0

    # 5. Benchmark walkable surface height + ecological zone updates
    t0 = time.perf_counter()
    walk_sum = 0.0
    for k in range(2000):
        x = -680.0 + ((k * 37) % 1360)
        z = -520.0 + ((k * 53) % 1040)
        walk_sum += world.get_walkable_surface_height(x, z)
    walk_ms = (time.perf_counter() - t0) * 1000.0

    t0 = time.perf_counter()
    for _ in range(500):
        world.advance_ecological_zones(dt_seconds=1.5)
    eco_checksum = sum(z.current_x + z.current_z + z.heading_yaw for z in world.ecological_zones)
    eco_ms = (time.perf_counter() - t0) * 1000.0

    # Deterministic stdout (verified byte-for-byte by `fast-anything bench`)
    print(f"path_finder_v2: calls={len(maze_pairs)} total_steps={pf_total_len} cksum={pf_checksum}")
    print(f"compute_signed_distance_grid: calls={len(sdf_inputs)} sum={sdf_checksum:.2f}")
    print(f"find_path_3d: calls={astar_calls} total_wp={astar_total_wp} cksum={astar_checksum:.2f}")
    print(f"walkable_height: calls=2000 sum={walk_sum:.2f}")
    print(f"ecological_zones: ticks=500 cksum={eco_checksum:.3f}")

    if show_timings:
        print(
            f"[timings] init={t_init_ms:.2f}ms "
            f"path_finder_v2={pf_ms:.2f}ms ({pf_ms / len(maze_pairs):.3f}ms/call) "
            f"sdf={sdf_ms:.2f}ms ({sdf_ms / len(sdf_inputs):.2f}ms/call) "
            f"find_path_3d={astar_ms:.2f}ms ({astar_ms / astar_calls:.4f}ms/call) "
            f"walkable={walk_ms:.2f}ms ({walk_ms / 2000:.4f}ms/call) "
            f"eco={eco_ms:.2f}ms ({eco_ms / 500:.4f}ms/tick)",
            file=sys.stderr,
        )


if __name__ == "__main__":
    run_benchmark()
