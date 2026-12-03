# ⚡ Free_Guy: 4.9× faster

`.venv/bin/python -m scripts.bench_fast_map` went from **2.27s** to **463ms** (median of 5 runs each, original and Rust interleaved).

![fast-anything report](report.svg)

| function | per call | checked against |
|---|---|---|
| `backend.persona.spatial_world.astar_nav_graph_csr` | **32×** (419.9µs → 13.3µs) | 800/800 recorded real calls |
| `backend_server.path_finder.path_finder_v2` | **174×** (32.9ms → 189.2µs) | 163/163 recorded real calls |
| `tools.gis_to_unity.compile_region.compute_signed_distance_grid` | **135×** (318.6ms → 2.4ms) | 121/121 recorded real calls |

The original code stays in place: set `FAST_ANYTHING_DISABLE=1` to run it, or `fast-anything disable <id>` to remove the switch.

<sub>Made with [fast-anything](https://github.com/EL4CTEO/fast-anything)</sub>
