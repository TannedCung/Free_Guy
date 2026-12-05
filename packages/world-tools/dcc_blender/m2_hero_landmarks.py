#!/usr/bin/env python3
"""Modular Clean-Slate M2 Hero Landmark `.glb` Builders (glTF 2.0 + Unity glTFast 1:1).

Constructs the 4 articulated hero landmarks registered in `generate_clean_glb_kit.py`:
  1. `evn_powerhouse_342mw.glb` (`docs/na_hang_ghibli_refs/powerhouse_220kv`)
  2. `ruou_men_la_distillery.glb` (`docs/na_hang_ghibli_refs/ruou_men_la_distillery`)
  3. `tay_watermill_forge.glb` (`docs/na_hang_ghibli_refs/tay_dao_cultural_props`)
  4. `spillway_headworks_4bay.glb` (`docs/na_hang_ghibli_refs/cfrd_dam_spillway`)

All geometry adheres to the v2 Unified `COLOR_0` + `TEXCOORD_1` contract:
  - `COLOR_0`: `(bakedAO, windWeight, subsurfaceWeight, nightGlow)`
    * `nightGlow` (`A`) is strictly `0.0` on all non-emissive surfaces.
    * `windWeight` (`G`) is strictly `0.0` on all rigid architectural meshes.
  - `TEXCOORD_1`: `(windPhase, craftMatId)`
    * `0.0` matte gouache, `0.25` wet flume/aqueduct, `0.50` forged iron/copper/bronze, `0.75` low foliage.
  - Front-facing (`+Z`) signboards strictly map `x = -W/2..+W/2` (`u0..u1`), `y_top..y_bottom` (`v0..v1`),
    outward normal `(0, 0, +1)` with CCW triangles so Vietnamese text reads left-to-right identically in
    both Three.js (`GLTFLoader`, `flipY=false`) and Unity (`glTFast`, `-x` + winding flip).
"""

from __future__ import annotations

import math
from typing import Any


def _quat_from_euler_xyz(rx_deg: float, ry_deg: float, rz_deg: float) -> tuple[float, float, float, float]:
    """Build quaternion (x, y, z, w) for intrinsic YXZ / Unity-compatible Euler rotation (Z, X, Y)."""
    hx = math.radians(rx_deg) * 0.5
    hy = math.radians(ry_deg) * 0.5
    hz = math.radians(rz_deg) * 0.5
    cx, sx = math.cos(hx), math.sin(hx)
    cy, sy = math.cos(hy), math.sin(hy)
    cz, sz = math.cos(hz), math.sin(hz)
    # Unity-style Y * X * Z order
    w = cy * cx * cz + sy * sx * sz
    x = cy * sx * cz + sy * cx * sz
    y = sy * cx * cz - cy * sx * sz
    z = cy * cx * sz - sy * sx * cz
    return (x, y, z, w)


def _quat_from_two_vectors(
    v_from: tuple[float, float, float],
    v_to: tuple[float, float, float],
) -> tuple[float, float, float, float]:
    """Shortest-arc unit quaternion rotating `v_from` onto `v_to`."""
    ax, ay, az = v_from
    bx, by, bz = v_to
    la = max(1e-8, math.sqrt(ax * ax + ay * ay + az * az))
    lb = max(1e-8, math.sqrt(bx * bx + by * by + bz * bz))
    ax, ay, az = ax / la, ay / la, az / la
    bx, by, bz = bx / lb, by / lb, bz / lb
    dot = ax * bx + ay * by + az * bz
    if dot > 0.999999:
        return (0.0, 0.0, 0.0, 1.0)
    if dot < -0.999999:
        ortho = (1.0, 0.0, 0.0) if abs(ax) < 0.9 else (0.0, 0.0, 1.0)
        cx = ay * ortho[2] - az * ortho[1]
        cy = az * ortho[0] - ax * ortho[2]
        cz = ax * ortho[1] - ay * ortho[0]
        cl = max(1e-8, math.sqrt(cx * cx + cy * cy + cz * cz))
        return (cx / cl, cy / cl, cz / cl, 0.0)
    cx = ay * bz - az * by
    cy = az * bx - ax * bz
    cz = ax * by - ay * bx
    w = 1.0 + dot
    nl = max(1e-8, math.sqrt(cx * cx + cy * cy + cz * cz + w * w))
    return (cx / nl, cy / nl, cz / nl, w / nl)


def _add_strut(
    mesh: Any,
    p_a: tuple[float, float, float],
    p_b: tuple[float, float, float],
    thickness: float,
    swatch: str,
    vcol: tuple[float, float, float, float] = (0.88, 0.0, 0.0, 0.0),
    uv1: tuple[float, float] = (0.0, 0.0),
) -> None:
    """Add an oriented rectangular strut connecting `p_a` to `p_b`."""
    dx, dy, dz = p_b[0] - p_a[0], p_b[1] - p_a[1], p_b[2] - p_a[2]
    length = math.sqrt(dx * dx + dy * dy + dz * dz)
    if length < 1e-4:
        return
    mid = (0.5 * (p_a[0] + p_b[0]), 0.5 * (p_a[1] + p_b[1]), 0.5 * (p_a[2] + p_b[2]))
    quat = _quat_from_two_vectors((0.0, 1.0, 0.0), (dx, dy, dz))
    mesh.add_oriented_box(mid, (thickness, length, thickness), swatch, quat=quat, vcol=vcol, uv1=uv1)


def _add_arc_rail_y(
    mesh: Any,
    cx: float,
    cy: float,
    cz: float,
    radius: float,
    start_deg: float,
    end_deg: float,
    segments: int,
    tube_r: float,
    swatch: str,
    vcol: tuple[float, float, float, float] = (0.90, 0.0, 0.0, 0.0),
    uv1: tuple[float, float] = (0.0, 0.50),
) -> None:
    pts = []
    for i in range(segments + 1):
        ang = math.radians(start_deg + (end_deg - start_deg) * (i / segments))
        pts.append((cx + math.sin(ang) * radius, cy, cz + math.cos(ang) * radius))
    mesh.add_tube_along_polyline(pts, tube_r, tube_r, 6, swatch, vcol=vcol, uv1=uv1)


def _add_pillow_block(
    mesh: Any,
    x: float,
    shaft_y: float,
    shaft_z: float,
    floor_y: float,
    along_z: bool = False,
) -> None:
    stanchion_h = max(0.16, shaft_y - 0.11 - floor_y)
    mesh.add_box(
        x,
        floor_y + 0.04,
        shaft_z,
        0.36 if along_z else 0.26,
        0.08,
        0.24 if along_z else 0.38,
        "green_slate",
        vcol=(0.76, 0.0, 0.0, 0.0),
    )
    mesh.add_box(
        x,
        floor_y + stanchion_h * 0.5,
        shaft_z,
        0.28 if along_z else 0.20,
        stanchion_h,
        0.18 if along_z else 0.30,
        "dark_teak_timber",
        vcol=(0.80, 0.0, 0.0, 0.0),
    )
    mesh.add_box(
        x,
        shaft_y - 0.05,
        shaft_z,
        0.32 if along_z else 0.22,
        0.14,
        0.20 if along_z else 0.34,
        "warm_bamboo",
        vcol=(0.86, 0.0, 0.0, 0.0),
    )
    mesh.add_box(
        x,
        shaft_y + 0.055,
        shaft_z,
        0.28 if along_z else 0.18,
        0.08,
        0.16 if along_z else 0.28,
        "forged_charcoal_iron",
        vcol=(0.88, 0.0, 0.0, 0.0),
        uv1=(0.0, 0.50),
    )


def _add_wooden_peg_gear(
    mesh: Any,
    cx: float,
    teeth: int,
    module_m: float,
    face_w: float,
    include_crown_pegs: bool = False,
) -> None:
    pitch_r = 0.5 * module_m * teeth
    root_r = pitch_r - 1.12 * module_m
    inner_r = max(0.095, root_r - 0.085)
    mesh.add_hollow_cylinder_x(
        cx - face_w * 0.5,
        cx + face_w * 0.5,
        0.0,
        0.0,
        inner_r,
        root_r,
        max(16, teeth),
        "warm_bamboo",
        vcol=(0.86, 0.0, 0.0, 0.0),
    )
    mesh.add_tube_along_polyline(
        [(cx - face_w * 0.5 - 0.025, 0.0, 0.0), (cx + face_w * 0.5 + 0.025, 0.0, 0.0)],
        0.102,
        0.102,
        10,
        "forged_charcoal_iron",
        vcol=(0.86, 0.0, 0.0, 0.0),
        uv1=(0.0, 0.50),
        cap_ends=True,
    )
    arm_span = max(0.14, root_r * 1.88)
    mesh.add_box(cx, 0.0, 0.0, face_w * 0.74, arm_span, 0.072, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    mesh.add_box(cx, 0.0, 0.0, face_w * 0.74, 0.072, arm_span, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))

    tooth_h = 2.05 * module_m
    tooth_t = 0.44 * math.pi * module_m
    for j in range(teeth):
        ang_deg = (j * 360.0) / teeth
        ang = math.radians(ang_deg)
        ca, sa = math.cos(ang), math.sin(ang)
        quat = _quat_from_euler_xyz(ang_deg, 0.0, 0.0)
        # Rotate (0, r, 0) around +X by +ang_deg -> (0, r*cos, r*sin)
        r_cog = root_r + tooth_h * 0.42
        r_tip = root_r + tooth_h * 0.86
        mesh.add_oriented_box(
            (cx, r_cog * ca, r_cog * sa),
            (face_w * 0.88, tooth_h, tooth_t),
            "warm_bamboo",
            quat=quat,
            vcol=(0.88, 0.0, 0.0, 0.0),
        )
        mesh.add_oriented_box(
            (cx, r_tip * ca, r_tip * sa),
            (face_w * 0.86, 0.016, tooth_t * 0.76),
            "sandstone_linen",
            quat=quat,
            vcol=(0.94, 0.0, 0.0, 0.0),
        )
        if include_crown_pegs:
            r_peg = root_r - 0.035
            mesh.add_oriented_box(
                (cx + face_w * 0.62, r_peg * ca, r_peg * sa),
                (0.065, tooth_t * 0.82, tooth_t * 0.82),
                "sandstone_linen",
                quat=quat,
                vcol=(0.94, 0.0, 0.0, 0.0),
            )


def _add_bamboo_lantern(mesh: Any, x: float, y: float, z: float, scale: float = 1.0) -> None:
    mesh.add_cylinder_y(x, y - 0.26 * scale, y, z, 0.012 * scale, 0.012 * scale, 6, "warm_bamboo", vcol=(0.82, 0.0, 0.0, 0.0))
    mesh.add_cylinder_y(
        x,
        y - 0.52 * scale,
        y - 0.24 * scale,
        z,
        0.095 * scale,
        0.115 * scale,
        10,
        "lantern_amber",
        vcol=(1.0, 0.0, 0.0, 0.95),
    )
    for dy in (-0.24, -0.52):
        mesh.add_cylinder_y(
            x,
            y + (dy - 0.018) * scale,
            y + (dy + 0.018) * scale,
            z,
            0.14 * scale,
            0.14 * scale,
            10,
            "dark_teak_timber",
            vcol=(0.76, 0.0, 0.0, 0.0),
        )


def _add_curved_roof_slab(
    mesh: Any,
    x_min: float,
    x_max: float,
    z_start: float,
    z_end: float,
    y_start: float,
    y_end: float,
    thick: float,
    swatch_or_tile: str,
    is_tile: bool = False,
    repeat_m: float = 3.0,
    vcol: tuple[float, float, float, float] = (0.90, 0.0, 0.0, 0.0),
) -> None:
    """Sloped rectangular roof slab spanning (x_min..x_max) from (z_start, y_start) to (z_end, y_end)."""
    dz = z_end - z_start
    dy = y_end - y_start
    slope_len = math.hypot(dz, dy)
    pitch_rad = math.atan2(-dy, dz)
    cx = 0.5 * (x_min + x_max)
    cy = 0.5 * (y_start + y_end)
    cz = 0.5 * (z_start + z_end)
    quat = _quat_from_euler_xyz(math.degrees(pitch_rad), 0.0, 0.0)
    mesh.add_oriented_box(
        (cx, cy, cz),
        (x_max - x_min, thick, slope_len),
        swatch_or_tile,
        quat=quat,
        vcol=vcol,
        is_tile=is_tile,
        repeat_m=repeat_m,
    )


# =============================================================================
# 1. EVN 3x114 MW Powerhouse & 220kV Switchyard (`evn_powerhouse_342mw.glb`)
# =============================================================================

def _build_evn_powerhouse_342mw(
    MeshPart: Any,
    GlbNodeSpec: Any,
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
    SIGNBOARD_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> tuple[str, str, list[Any]]:
    unit_xs = (-31.8, -5.4, 21.0)
    unit_z = 2.0
    pit_r = 4.92
    pit_half_sq = 6.50
    floor_top_y = 0.92
    floor_bot_y = 0.70
    gallery_top_y = 1.34

    hall_x0 = -45.0
    hall_x1 = 34.0
    hall_mid_x = -5.5  # (-45 + 34) / 2
    hall_len_x = hall_x1 - hall_x0  # 79.0m
    erection_x0 = 34.0
    erection_x1 = 48.0
    erection_cx = 41.5
    hall_z0 = -16.4
    hall_z1 = 14.6
    hall_eave_y = 19.2
    ridge_y = 26.6
    ridge_z = -1.2

    # --- 1. Static Exterior Structure, -14.5m Skirt, 6 Draft Tubes, Tailrace Deck, Hollow Hall & SE Erection Bay ---
    arch = MeshPart()

    # Deep stone riprap embankment skirt (-14.5m .. -1.25m, strictly below pit bottoms -1.10m so pits stay 100% open!)
    arch.add_frustum_box(
        (1.5, -14.5, -1.5),
        (100.0, 39.0),
        (95.0, 33.0),
        13.25,
        "coursed_quarry_riprap",
        is_tile=True,
        repeat_m=6.0,
        vcol=(0.68, 0.0, 0.0, 0.0),
    )
    # Left & right flank revetment wings (-14.5m .. 0.1m)
    arch.add_frustum_box((-47.5, -14.5, 18.2), (7.5, 13.0), (5.2, 10.5), 14.6, "coursed_quarry_riprap", is_tile=True, repeat_m=5.0, vcol=(0.70, 0.0, 0.0, 0.0))
    arch.add_frustum_box((39.5, -14.5, 16.8), (18.0, 8.5), (15.0, 6.2), 14.6, "coursed_quarry_riprap", is_tile=True, repeat_m=5.0, vcol=(0.70, 0.0, 0.0, 0.0))

    # 6 Recessed Draft-Tube Outlets (x: -43.5 .. +28.5 under the 3 Francis units)
    bay_start_x = -43.5
    bay_total_w = 72.0
    bay_pitch = bay_total_w / 6.0
    # Dark throat void backplane
    arch.add_tile_box(
        bay_start_x + bay_total_w * 0.5,
        -6.8,
        16.8,
        bay_total_w - 1.4,
        12.4,
        2.6,
        "sluice_dark_void",
        repeat_m=6.0,
        vcol=(0.50, 0.0, 0.0, 0.0),
    )
    for i in range(7):
        px = bay_start_x + i * bay_pitch
        pier_w = 2.4 if (i == 0 or i == 6) else (2.1 if i % 2 == 0 else 1.5)
        arch.add_frustum_box((px, -14.5, 19.6), (pier_w + 0.4, 6.4), (pier_w, 5.4), 14.3, "weathered_concrete", vcol=(0.76, 0.0, 0.0, 0.0))
        # Moss waterline collar (y = -8.8 .. -6.4)
        arch.add_box(px, -7.6, 19.65, pier_w + 0.34, 2.4, 5.9, "river_moss_collar", vcol=(0.72, 0.0, 0.0, 0.0))
        # Steel stoplog guides
        arch.add_box(px, -6.2, 22.0, 0.18, 12.2, 0.20, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    # Draft-tube header beam & submerged tailrace apron slab (-14.5m .. -13.3m)
    arch.add_frustum_box((bay_start_x + bay_total_w * 0.5, -2.3, 19.8), (bay_total_w + 3.2, 5.8), (bay_total_w + 3.4, 6.2), 2.45, "weathered_concrete", vcol=(0.84, 0.0, 0.0, 0.0))
    arch.add_box(bay_start_x + bay_total_w * 0.5, -13.9, 22.8, bay_total_w + 6.0, 1.2, 9.8, "weathered_concrete", vcol=(0.64, 0.0, 0.0, 0.0))

    # Cantilevered Tailrace Deck centered at z = +18.2m + Crane Rails + Safety-Yellow Railings + Bollard Lanterns
    arch.add_box(hall_mid_x, 0.18, 18.2, hall_len_x + 4.0, 0.68, 10.4, "weathered_concrete", vcol=(0.88, 0.0, 0.0, 0.0))
    for rz in (15.15, 21.25):
        arch.add_box(hall_mid_x, 0.58, rz, hall_len_x + 1.0, 0.16, 0.24, "forged_charcoal_iron", vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    # Tailrace safety-yellow railings (z = +23.2m)
    arch.add_box(hall_mid_x, 1.62, 23.2, hall_len_x + 3.6, 0.08, 0.08, "industrial_ochre", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    arch.add_box(hall_mid_x, 1.08, 23.2, hall_len_x + 3.6, 0.06, 0.06, "industrial_ochre", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for rx_i in range(21):
        rx = (hall_x0 - 1.5) + rx_i * ((hall_len_x + 3.0) / 20.0)
        arch.add_box(rx, 1.08, 23.2, 0.09, 1.16, 0.09, "industrial_ochre", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for lx in (-38.0, -20.0, -2.0, 16.0, 32.0):
        arch.add_cylinder_y(lx, 0.52, 3.20, 22.9, 0.09, 0.11, 8, "oxide_steel", vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        arch.add_sculpted_ellipsoid(lx, 3.38, 22.9, 0.22, 0.22, 0.22, 4, 6, "lantern_amber", vcol=(1.0, 0.0, 0.0, 0.92))

    # Hollow 9-Bay Cream Concrete Hall Perimeter Walls (NO solid interior obstruction!)
    wall_t = 0.88
    # Upstream (-Z) wall + 10 pilasters + 9 bays of mullioned windows
    arch.add_box(hall_mid_x, 10.0, hall_z0 + wall_t * 0.5, hall_len_x, 18.2, wall_t, "sandstone_linen", vcol=(0.88, 0.0, 0.0, 0.0))
    bay_span_x = (hall_len_x - 1.6) / 9.0
    for i in range(10):
        px = (hall_x0 + 0.8) + i * bay_span_x
        arch.add_box(px, 10.0, hall_z0 - 0.12, 1.15, 18.2, 0.72, "weathered_concrete", vcol=(0.88, 0.0, 0.0, 0.0))
        if i < 9:
            wx = px + bay_span_x * 0.5
            arch.add_box(wx, 6.8, hall_z0 - 0.05, bay_span_x - 1.6, 8.8, 0.22, "lantern_amber", vcol=(0.92, 0.0, 0.0, 0.78))
            arch.add_box(wx, 14.8, hall_z0 - 0.05, bay_span_x - 1.6, 2.9, 0.22, "lantern_amber", vcol=(0.92, 0.0, 0.0, 0.78))

    # NW (-X) end wall + gable tympanum
    arch.add_box(hall_x0 + wall_t * 0.5, 10.0, -0.9, wall_t, 18.2, 31.0, "sandstone_linen", vcol=(0.88, 0.0, 0.0, 0.0))
    arch.add_frustum_box((hall_x0 + wall_t * 0.5, 19.1, -0.9), (wall_t, 31.0), (wall_t * 0.9, 3.2), 7.2, "sandstone_linen", vcol=(0.88, 0.0, 0.0, 0.0))

    # Downstream (+Z) lower dado sill wall (y = 0.92 .. 3.22m) + bullnose coping + EVN blue trim
    arch.add_box(hall_mid_x, 2.02, hall_z1 - 0.28, hall_len_x, 2.38, 0.96, "sandstone_linen", vcol=(0.90, 0.0, 0.0, 0.0))
    arch.add_box(hall_mid_x, 3.22, hall_z1 - 0.24, hall_len_x + 0.4, 0.22, 1.32, "weathered_concrete", vcol=(0.92, 0.0, 0.0, 0.0))
    arch.add_box(hall_mid_x, 2.98, hall_z1 + 0.26, hall_len_x + 0.2, 0.28, 0.36, "evn_stator_blue", vcol=(0.92, 0.0, 0.0, 0.0))

    # Crane-arch partition piers at x = +34.0 between Machine Hall & SE Erection Bay
    arch.add_box(erection_x0, 10.0, -10.8, 0.95, 18.2, 11.2, "weathered_concrete", vcol=(0.84, 0.0, 0.0, 0.0))
    arch.add_box(erection_x0, 10.0, 10.2, 0.95, 18.2, 8.8, "weathered_concrete", vcol=(0.84, 0.0, 0.0, 0.0))
    arch.add_box(erection_x0, 17.8, -0.5, 0.95, 2.6, 12.2, "weathered_concrete", vcol=(0.84, 0.0, 0.0, 0.0))

    # SE Erection Bay (glTF x = +34..+48m -> Unity x = -41.5m) hollow walls, gable, orange roll-up door & guard booth
    er_len_x = erection_x1 - erection_x0
    er_cx = 0.5 * (erection_x0 + erection_x1)
    arch.add_box(er_cx, 10.0, hall_z0 + wall_t * 0.5, er_len_x, 18.2, wall_t, "weathered_concrete", vcol=(0.88, 0.0, 0.0, 0.0))
    arch.add_box(er_cx, 10.0, hall_z1 - wall_t * 0.5, er_len_x, 18.2, wall_t, "weathered_concrete", vcol=(0.88, 0.0, 0.0, 0.0))
    arch.add_box(erection_x1 - wall_t * 0.5, 10.0, -0.9, wall_t, 18.2, 31.0, "weathered_concrete", vcol=(0.88, 0.0, 0.0, 0.0))
    arch.add_frustum_box((erection_x1 - wall_t * 0.5, 19.1, -0.9), (wall_t, 31.0), (wall_t * 0.9, 3.2), 7.2, "weathered_concrete", vcol=(0.88, 0.0, 0.0, 0.0))
    # Corrugated orange-red heavy roll-up door on +X gable
    arch.add_box(erection_x1 + 0.08, 3.6, 2.6, 0.55, 6.2, 5.6, "weathered_concrete", vcol=(0.86, 0.0, 0.0, 0.0))
    arch.add_box(erection_x1 + 0.16, 3.3, 2.6, 0.65, 5.4, 4.8, "rotor_orange", vcol=(0.92, 0.0, 0.0, 0.0))
    # Guard booth near SE entrance
    arch.add_box(36.2, 2.1, 16.4, 4.2, 3.0, 3.2, "sandstone_linen", vcol=(0.90, 0.0, 0.0, 0.0))
    arch.add_gable_roof(36.2, 3.6, 16.4, 4.8, 0.85, 3.8, "terracotta_roof")

    # Upstream (-Z) fixed vaulted terracotta roof slope & EVN blue eave fascia
    _add_curved_roof_slab(
        arch,
        hall_x0 - 1.0,
        erection_x1 + 1.0,
        hall_z0 - 1.2,
        ridge_z,
        hall_eave_y,
        ridge_y,
        0.42,
        "yin_yang_terracotta",
        is_tile=True,
        repeat_m=4.0,
        vcol=(0.92, 0.0, 0.0, 0.0),
    )
    arch.add_box(1.5, hall_eave_y + 0.45, hall_z0 - 1.25, 95.2, 0.90, 0.22, "evn_stator_blue", vcol=(0.92, 0.0, 0.0, 0.0))

    # Upstream (-Z) Step-Up Transformer Deck + 3 Transformers + Porcelain Bushings + Lattice A-Frames
    arch.add_box(hall_mid_x, 0.45, -21.2, hall_len_x + 2.0, 0.90, 9.6, "weathered_concrete", vcol=(0.84, 0.0, 0.0, 0.0))
    takeoff_sockets: list[Any] = []
    for u_idx, ux in enumerate(unit_xs):
        # Gravel pad + transformer main tank + radiator banks + conservator drum + 3 ribbed porcelain bushings
        arch.add_box(ux, 0.94, -21.0, 8.2, 0.14, 6.2, "karst_limestone", vcol=(0.76, 0.0, 0.0, 0.0))
        arch.add_box(ux, 2.65, -21.0, 5.2, 3.3, 3.2, "oxide_steel", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        arch.add_cylinder_y(ux - 1.6, 4.4, 5.2, -21.0, 0.55, 0.55, 10, "oxide_steel", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        for rx_off in (-2.9, 2.9):
            arch.add_box(ux + rx_off, 2.55, -21.0, 0.55, 2.6, 2.6, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        # IPB busduct connecting hall (-16.4) to transformer (-19.4)
        for px_off in (-1.4, 0.0, 1.4):
            arch.add_tube_along_polyline(
                [(ux + px_off, 3.5, -16.4), (ux + px_off, 3.5, -19.4)],
                0.26,
                0.26,
                8,
                "aluminum_bus",
                vcol=(0.90, 0.0, 0.0, 0.0),
                uv1=(0.0, 0.50),
            )
        # 3 Porcelain HV bushings + 220kV takeoff A-frame portal (z = -24.4)
        portal_z = -24.4
        portal_y = 27.5
        for side_x in (-1.0, 1.0):
            col_x = ux + side_x * 5.2
            arch.add_frustum_box((col_x, 0.90, portal_z), (0.95, 0.95), (0.45, 0.45), portal_y - 0.90, "oxide_steel", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
            arch.add_box(col_x, portal_y + 1.4, portal_z, 0.14, 2.8, 0.14, "oxide_steel", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        arch.add_box(ux, portal_y - 0.7, portal_z, 10.8, 1.2, 0.65, "oxide_steel", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

        for p_idx, p_off in enumerate((-2.4, 0.0, 2.4)):
            bx = ux + p_off
            # Transformer porcelain bushing
            arch.add_lathe_y(
                bx,
                -21.6,
                [(0.22, 4.3), (0.30, 4.9), (0.18, 5.4), (0.28, 5.9), (0.16, 6.5)],
                8,
                "porcelain_brown",
                cap_top=True,
                vcol=(0.94, 0.0, 0.0, 0.0),
            )
            # Portal suspension insulator
            arch.add_lathe_y(
                bx,
                portal_z + 0.2,
                [(0.18, portal_y - 2.6), (0.24, portal_y - 2.0), (0.16, portal_y - 1.3)],
                8,
                "porcelain_brown",
                cap_top=True,
                vcol=(0.94, 0.0, 0.0, 0.0),
            )
            # Riser jumper cable from bushing to portal
            arch.add_tube_along_polyline(
                [(bx, 6.5, -21.6), (bx, 16.5, -23.2), (bx, portal_y - 1.4, portal_z)],
                0.045,
                0.045,
                6,
                "aluminum_bus",
                vcol=(0.90, 0.0, 0.0, 0.0),
                uv1=(0.0, 0.50),
            )
            takeoff_sockets.append(
                GlbNodeSpec(
                    name=f"TakeoffSocket_U{u_idx + 1}_P{p_idx}",
                    translation=(bx, portal_y - 1.55, portal_z - 1.6),
                )
            )

    # Blast firewall concrete dividers between T1|T2|T3
    for fw_x in (-44.0, -18.6, 7.8, 33.0):
        arch.add_frustum_box((fw_x, 0.88, -20.8), (0.65, 8.6), (0.52, 8.2), 7.6, "weathered_concrete", vcol=(0.82, 0.0, 0.0, 0.0))

    # --- 2. TailraceGantryCrane Child Node ---
    tg = MeshPart()
    leg_half_z = 3.05
    gantry_y = 9.4
    for sz in (-leg_half_z, leg_half_z):
        tg.add_box(0.0, 0.28, sz, 10.2, 0.55, 0.65, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for sx in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            _add_strut(tg, (sx * 4.2, 0.5, sz * leg_half_z), (sx * 2.65, gantry_y, sz * (leg_half_z - 0.35)), 0.45, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        _add_strut(tg, (sx * 3.45, 4.8, -leg_half_z + 0.15), (sx * 3.45, 4.8, leg_half_z - 0.15), 0.28, "safety_yellow", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    tg.add_box(0.0, gantry_y + 0.35, 0.0, 7.2, 0.75, 7.2, "safety_yellow", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    # Operator & hoist machine house with overhanging cream roof cap, panoramic framed windows, vents & side ladder
    cab_y = gantry_y + 1.80
    tg.add_box(0.0, cab_y, 0.0, 4.6, 2.15, 4.4, "rotor_orange", vcol=(0.92, 0.0, 0.0, 0.0))
    # Lower structural skirt band & overhanging cream roof cap with ventilator cowling
    tg.add_box(0.0, gantry_y + 0.84, 0.0, 4.78, 0.24, 4.58, "forged_charcoal_iron", vcol=(0.84, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    tg.add_box(0.0, cab_y + 1.18, 0.0, 5.15, 0.22, 4.95, "sandstone_linen", vcol=(0.96, 0.0, 0.0, 0.0))
    tg.add_box(0.0, cab_y + 1.46, -0.55, 1.55, 0.36, 1.25, "oxide_steel", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    # Panoramic front (+Z) & rear (-Z) operator windows with steel mullions (COLOR_0.a = 0.84 for day slate / night amber)
    for wz_s in (-1.0, 1.0):
        wz_face = wz_s * 2.22
        tg.add_box(0.0, cab_y + 0.16, wz_face, 3.45, 1.10, 0.08, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        tg.add_box(0.0, cab_y + 0.16, wz_face + wz_s * 0.03, 3.22, 0.88, 0.06, "lantern_amber", vcol=(0.96, 0.0, 0.0, 0.84))
        for mx_w in (-0.80, 0.0, 0.80):
            tg.add_box(mx_w, cab_y + 0.16, wz_face + wz_s * 0.055, 0.09, 0.96, 0.06, "forged_charcoal_iron", vcol=(0.80, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    # Side (+X / -X) forward cab window + rear louvered exhaust vents
    for wx_s in (-1.0, 1.0):
        wx_face = wx_s * 2.32
        tg.add_box(wx_face, cab_y + 0.16, 0.82, 0.08, 1.04, 1.68, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        tg.add_box(wx_face + wx_s * 0.03, cab_y + 0.16, 0.82, 0.06, 0.84, 1.48, "lantern_amber", vcol=(0.96, 0.0, 0.0, 0.84))
        tg.add_box(wx_face, cab_y + 0.08, -1.05, 0.09, 1.12, 1.24, "cabinet_slate", vcol=(0.80, 0.0, 0.0, 0.0))
        for lv in range(4):
            tg.add_box(wx_face + wx_s * 0.04, cab_y - 0.30 + lv * 0.25, -1.05, 0.05, 0.07, 1.10, "forged_charcoal_iron", vcol=(0.76, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    # Gantry deck safety handrail + side steel access ladder
    for rz_h in (-3.45, 3.45):
        tg.add_box(0.0, gantry_y + 1.56, rz_h, 7.0, 0.07, 0.07, "safety_yellow", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        for px_h in (-3.4, -1.7, 0.0, 1.7, 3.4):
            tg.add_box(px_h, gantry_y + 1.14, rz_h, 0.07, 0.86, 0.07, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for lx_r in (3.10, 3.55):
        _add_strut(tg, (lx_r + 0.72, 0.60, 2.95), (lx_r - 0.58, gantry_y + 0.55, 2.70), 0.065, "forged_charcoal_iron", vcol=(0.84, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    tg.add_box(0.0, 3.6, 1.8, 5.2, 0.42, 0.55, "safety_yellow", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for cx_c in (-1.8, 1.8):
        tg.add_cylinder_y(cx_c, 3.6, gantry_y, 1.8, 0.04, 0.04, 6, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    tailrace_crane_node = GlbNodeSpec(name="TailraceGantryCrane", translation=(hall_mid_x, 0.62, 18.2), mesh=tg)

    # --- 3. PowerhouseTurbineHallInterior Child Node (TRUE Perforated Checkered Terrazzo Floor + 3 Open Pits!) ---
    interior = MeshPart()

    def _add_terrazzo_rect(x0: float, x1: float, z0: float, z1: float, tiles_x: int, tiles_z: int, parity: int) -> None:
        if x1 <= x0 + 0.05 or z1 <= z0 + 0.05:
            return
        mid_y = 0.5 * (floor_bot_y + floor_top_y)
        interior.add_box(0.5 * (x0 + x1), mid_y - 0.015, 0.5 * (z0 + z1), x1 - x0, (floor_top_y - floor_bot_y) - 0.02, z1 - z0, "karst_limestone", vcol=(0.82, 0.0, 0.0, 0.0))
        dx = (x1 - x0) / tiles_x
        dz = (z1 - z0) / tiles_z
        for ix in range(tiles_x):
            for iz in range(tiles_z):
                sw = "terrazzo_cream_check" if ((ix + iz + parity) % 2 == 0) else "terrazzo_sage"
                interior.add_box(
                    x0 + (ix + 0.5) * dx,
                    floor_top_y - 0.025,
                    z0 + (iz + 0.5) * dz,
                    max(0.1, dx - 0.07),
                    0.05,
                    max(0.1, dz - 0.07),
                    sw,
                    vcol=(0.94, 0.0, 0.0, 0.0),
                )

    floor_x0 = -44.1
    floor_x1 = 47.1
    pit_z0 = unit_z - pit_half_sq  # -4.50
    pit_z1 = unit_z + pit_half_sq  # +8.50
    # Upstream strip (-10.8 .. -4.5) and downstream strip (+8.5 .. +14.0)
    _add_terrazzo_rect(floor_x0, floor_x1, -10.8, pit_z0, 26, 2, 0)
    _add_terrazzo_rect(floor_x0, floor_x1, pit_z1, 14.0, 26, 2, 1)
    # 4 terrazzo aisles flanking the 3 13m x 13m perforated turbine-pit square bays (including SE erection bay!)
    _add_terrazzo_rect(floor_x0, unit_xs[0] - pit_half_sq, pit_z0, pit_z1, 2, 4, 0)
    _add_terrazzo_rect(unit_xs[0] + pit_half_sq, unit_xs[1] - pit_half_sq, pit_z0, pit_z1, 4, 4, 1)
    _add_terrazzo_rect(unit_xs[1] + pit_half_sq, unit_xs[2] - pit_half_sq, pit_z0, pit_z1, 4, 4, 0)
    _add_terrazzo_rect(unit_xs[2] + pit_half_sq, floor_x1, pit_z0, pit_z1, 6, 4, 1)

    # Raised Upstream Governor & SCADA Gallery Platform (-15.8 .. -10.8, y = 1.34) + Guardrail
    interior.add_box(1.5, 0.5 * (floor_bot_y + gallery_top_y), -13.3, 91.2, gallery_top_y - floor_bot_y, 5.0, "weathered_concrete", vcol=(0.88, 0.0, 0.0, 0.0))
    interior.add_box(1.5, gallery_top_y + 0.92, -10.9, 90.0, 0.065, 0.065, "safety_yellow", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for gp in range(19):
        gx = floor_x0 + 0.8 + gp * (89.6 / 18.0)
        interior.add_box(gx, gallery_top_y + 0.48, -10.9, 0.07, 0.96, 0.07, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    # Downstream interior safety-yellow observation handrail (z = +13.7m)
    interior.add_box(hall_mid_x, 4.14, 13.7, hall_len_x - 1.4, 0.08, 0.08, "safety_yellow", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for rp in range(19):
        rx = hall_x0 + 1.2 + rp * ((hall_len_x - 2.4) / 18.0)
        interior.add_box(rx, 3.72, 13.7, 0.08, 0.92, 0.08, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    # 3 Perforated R = 4.92m Open Turbine-Pit Cutouts + Open-Bore EVN Blue Stators + Copper Coils + Stairs + Governors + IPB
    pit_bot_y = -1.05
    u0_t, v0_t, u1_t, v1_t = TILE_UV_RECTS["terrazzo_sage_tile"]
    u_span_t = u1_t - u0_t
    v_span_t = v1_t - v0_t

    def _planar_terrazzo_uv(px: float, pz: float, cx_ref: float, cz_ref: float) -> tuple[float, float]:
        # World-space planar projection inside terrazzo_sage_tile so pit surround has zero radial UV stretching!
        fu = max(0.04, min(0.96, 0.5 + (px - cx_ref) / (2.0 * pit_half_sq) * 0.92))
        fv = max(0.04, min(0.96, 0.5 + (pz - cz_ref) / (2.0 * pit_half_sq) * 0.92))
        return (u0_t + fu * u_span_t, v0_t + fv * v_span_t)

    for u_idx, ux in enumerate(unit_xs):
        # True Circular R = 4.92m Perforated Terrazzo Pit Collar (32 sectors -> hits square corners cleanly, ZERO cap tris over pit!)
        segs = 32
        curb_outer_r = pit_r + 0.46
        for i in range(segs):
            a0 = (2.0 * math.pi * i) / segs
            a1 = (2.0 * math.pi * (i + 1)) / segs
            c0, s0 = math.cos(a0), math.sin(a0)
            c1, s1 = math.cos(a1), math.sin(a1)
            sq_r0 = pit_half_sq / max(abs(c0), abs(s0))
            sq_r1 = pit_half_sq / max(abs(c1), abs(s1))

            p_hole0 = (ux + c0 * pit_r, floor_top_y, unit_z + s0 * pit_r)
            p_hole1 = (ux + c1 * pit_r, floor_top_y, unit_z + s1 * pit_r)
            p_curb0 = (ux + c0 * curb_outer_r, floor_top_y, unit_z + s0 * curb_outer_r)
            p_curb1 = (ux + c1 * curb_outer_r, floor_top_y, unit_z + s1 * curb_outer_r)
            p_sq0 = (ux + c0 * sq_r0, floor_top_y, unit_z + s0 * sq_r0)
            p_sq1 = (ux + c1 * sq_r1, floor_top_y, unit_z + s1 * sq_r1)

            # Outward +Y top normal with planar XZ terrazzo UVs (zero radial wedge stretch!)
            q_uvs = (
                _planar_terrazzo_uv(p_curb1[0], p_curb1[2], ux, unit_z),
                _planar_terrazzo_uv(p_sq1[0], p_sq1[2], ux, unit_z),
                _planar_terrazzo_uv(p_sq0[0], p_sq0[2], ux, unit_z),
                _planar_terrazzo_uv(p_curb0[0], p_curb0[2], ux, unit_z),
            )
            curb_sw = "safety_yellow" if (i % 2 == 0) else "weathered_concrete"
            interior.add_uv_quad(p_curb1, p_sq1, p_sq0, p_curb0, q_uvs, vcol=(0.94, 0.0, 0.0, 0.0))
            interior.add_quad(p_hole1, p_curb1, p_curb0, p_hole0, curb_sw, vcol=(0.94, 0.0, 0.0, 0.0))

            # Cylindrical slab cut-face lining the R = 4.92m cutout (facing INWARD toward center!)
            p_hb0 = (p_hole0[0], floor_bot_y, p_hole0[2])
            p_hb1 = (p_hole1[0], floor_bot_y, p_hole1[2])
            interior.add_quad(p_hb0, p_hb1, p_hole1, p_hole0, "weathered_concrete", vcol=(0.76, 0.0, 0.0, 0.0))

        # Recessed pit liner (y = -1.05 .. +0.92), pit base disc, Francis head-cover
        interior.add_hollow_cylinder_y(ux, pit_bot_y, floor_top_y, unit_z, 4.74, pit_r + 0.04, 28, "cabinet_slate", vcol=(0.68, 0.0, 0.0, 0.0))
        interior.add_cylinder_y(ux, pit_bot_y - 0.12, pit_bot_y, unit_z, 4.86, 4.86, 24, "soot_charcoal", vcol=(0.50, 0.0, 0.0, 0.0))
        interior.add_cylinder_y(ux, pit_bot_y, pit_bot_y + 0.56, unit_z, 2.85, 2.30, 18, "evn_stator_blue", vcol=(0.82, 0.0, 0.0, 0.0))

        # Open-Bore EVN Cobalt-Blue Stator Barrel + Cream Crowns + Laminated Iron Core + Copper End-Winding Coils
        interior.add_hollow_cylinder_y(ux, 1.04, 1.52, unit_z, 3.82, 4.62, 24, "sandstone_linen", vcol=(0.90, 0.0, 0.0, 0.0))
        interior.add_hollow_cylinder_y(ux, 1.52, 3.90, unit_z, 3.82, 4.54, 24, "evn_stator_blue", vcol=(0.92, 0.0, 0.0, 0.0))
        interior.add_hollow_cylinder_y(ux, 3.90, 4.28, unit_z, 3.70, 4.68, 24, "sandstone_linen", vcol=(0.94, 0.0, 0.0, 0.0))
        interior.add_hollow_cylinder_y(ux, 1.76, 3.52, unit_z, 3.64, 3.84, 24, "forged_charcoal_iron", vcol=(0.74, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        # Copper end-winding coil rings (`copper_winding`, craftMatId = 0.50)
        interior.add_hollow_cylinder_y(ux, 1.54, 1.76, unit_z, 3.68, 3.96, 24, "copper_winding", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        interior.add_hollow_cylinder_y(ux, 3.52, 3.78, unit_z, 3.66, 3.98, 24, "copper_winding", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

        # 12 Radial stator air-cooler grilles
        for k in range(12):
            ang_deg = k * 30.0
            ang = math.radians(ang_deg)
            quat = _quat_from_euler_xyz(0.0, ang_deg, 0.0)
            interior.add_oriented_box((ux + math.sin(ang) * 4.62, 2.72, unit_z + math.cos(ang) * 4.62), (0.90, 1.84, 0.24), "sandstone_linen", quat=quat, vcol=(0.88, 0.0, 0.0, 0.0))

        # Circular safety-yellow stator handrails + 45 deg diagonal upper cross-bridge + thrust bearing
        _add_arc_rail_y(interior, ux, 4.76, unit_z, 4.56, 82.0, 412.0, 18, 0.032, "safety_yellow")
        _add_arc_rail_y(interior, ux, 5.22, unit_z, 4.56, 82.0, 412.0, 18, 0.038, "safety_yellow")
        for post_i in range(16):
            p_deg = post_i * 22.5
            if 52.0 < p_deg < 82.0:
                continue
            pr = math.radians(p_deg)
            interior.add_box(ux + math.sin(pr) * 4.56, 4.76, unit_z + math.cos(pr) * 4.56, 0.075, 0.96, 0.075, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

        for arm in range(4):
            a_deg = 45.0 + arm * 90.0
            ar = math.radians(a_deg)
            quat = _quat_from_euler_xyz(0.0, a_deg, 0.0)
            interior.add_oriented_box((ux + math.sin(ar) * 2.38, 4.54, unit_z + math.cos(ar) * 2.38), (0.68, 0.52, 2.95), "evn_stator_blue", quat=quat, vcol=(0.92, 0.0, 0.0, 0.0))
        interior.add_hollow_cylinder_y(ux, 4.22, 4.94, unit_z, 0.66, 1.22, 16, "evn_stator_blue", vcol=(0.92, 0.0, 0.0, 0.0))

        # Spiral Unit Access Stairway around stator flank (10 steps)
        for st in range(10):
            frac = st / 9.0
            s_deg = 148.0 + (66.0 - 148.0) * frac
            s_rad = math.radians(s_deg)
            sy = (floor_top_y + 0.12) + (4.22 - (floor_top_y + 0.12)) * frac
            quat = _quat_from_euler_xyz(0.0, s_deg, 0.0)
            interior.add_oriented_box((ux + math.sin(s_rad) * 5.26, sy, unit_z + math.cos(s_rad) * 5.26), (0.36, 0.065, 0.86), "forged_charcoal_iron", quat=quat, vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
            if st % 2 == 0:
                interior.add_box(ux + math.sin(s_rad) * 5.66, sy + 0.48, unit_z + math.cos(s_rad) * 5.66, 0.06, 0.96, 0.06, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

        # Governor Console + Twin Red/Blue Oil Accumulator Vessels + Indoor 3-Phase IPB Risers
        gov_x = ux - 3.6
        interior.add_box(gov_x, gallery_top_y + 1.18, -13.1, 2.55, 2.36, 1.18, "evn_stator_blue", vcol=(0.90, 0.0, 0.0, 0.0))
        interior.add_box(gov_x, gallery_top_y + 1.62, -12.48, 2.05, 0.72, 0.08, "lantern_amber", vcol=(1.0, 0.0, 0.0, 0.96))
        for t_off, t_sw in ((-5.65, "dao_crimson_trim"), (-6.95, "evn_stator_blue")):
            interior.add_cylinder_y(ux + t_off, gallery_top_y, gallery_top_y + 2.35, -13.15, 0.56, 0.56, 12, t_sw, vcol=(0.90, 0.0, 0.0, 0.0))
            interior.add_cylinder_y(ux + t_off, gallery_top_y + 2.35, gallery_top_y + 2.72, -13.15, 0.56, 0.18, 12, t_sw, vcol=(0.94, 0.0, 0.0, 0.0))
        for ph_off in (-1.4, 0.0, 1.4):
            interior.add_tube_along_polyline(
                [(ux + ph_off, 1.2, -3.15), (ux + ph_off, 3.88, -3.15), (ux + ph_off, 3.88, -15.8)],
                0.28,
                0.28,
                8,
                "aluminum_bus",
                vcol=(0.88, 0.0, 0.0, 0.0),
                uv1=(0.0, 0.50),
            )

    # Two Illuminated 5-Screen SCADA Control Consoles (`COLOR_0.a = 0.96`)
    for scada_x in (-18.6, 7.8):
        interior.add_box(scada_x, gallery_top_y + 1.42, -14.65, 8.9, 2.84, 0.96, "cabinet_slate", vcol=(0.86, 0.0, 0.0, 0.0))
        interior.add_box(scada_x, gallery_top_y + 2.90, -14.60, 9.1, 0.22, 1.12, "evn_stator_blue", vcol=(0.92, 0.0, 0.0, 0.0))
        for scr in range(-2, 3):
            sx = scada_x + scr * 1.68
            scr_sw = "lantern_amber" if scr % 2 == 0 else "scada_cyan"
            interior.add_box(sx, gallery_top_y + 1.76, -14.14, 1.42, 0.92, 0.08, scr_sw, vcol=(1.0, 0.0, 0.0, 0.96))
        interior.add_box(scada_x, gallery_top_y + 0.42, -12.35, 4.6, 0.82, 1.05, "sandstone_linen", vcol=(0.90, 0.0, 0.0, 0.0))

    # SE Erection Bay Spare 13-Blade Copper Francis Runner on Timber Cribbing (glTF x = +41.5 -> Unity x = -41.5)
    runner_x, runner_z = 41.5, 2.4
    for cz_c in (-1.25, 1.25):
        interior.add_box(runner_x, floor_top_y + 0.18, runner_z + cz_c, 3.9, 0.36, 0.44, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    for cx_c in (-1.25, 1.25):
        interior.add_box(runner_x + cx_c, floor_top_y + 0.52, runner_z, 0.44, 0.32, 3.9, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    r_origin_y = floor_top_y + 0.68
    interior.add_hollow_cylinder_y(runner_x, r_origin_y, r_origin_y + 1.18, runner_z, 1.72, 2.04, 20, "copper_winding", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    interior.add_cylinder_y(runner_x, r_origin_y + 0.15, r_origin_y + 1.55, runner_z, 1.42, 0.78, 16, "copper_winding", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for bl in range(13):
        b_deg = (bl * 360.0) / 13.0
        b_rad = math.radians(b_deg)
        quat = _quat_from_euler_xyz(22.0, b_deg + 24.0, 14.0)
        interior.add_oriented_box(
            (runner_x + math.sin(b_rad) * 1.52, r_origin_y + 0.68, runner_z + math.cos(b_rad) * 1.52),
            (0.14, 1.12, 0.82),
            "copper_winding",
            quat=quat,
            vcol=(0.96, 0.0, 0.0, 0.0),
            uv1=(0.0, 0.50),
        )

    # Crane Runway Columns + I-Beams (y = 15.1m)
    runway_y = 15.1
    for c_i in range(10):
        cx_c = -43.5 + c_i * (90.0 / 9.0)
        interior.add_box(cx_c, 0.5 * (gallery_top_y + runway_y), -15.4, 0.82, runway_y - gallery_top_y, 0.86, "weathered_concrete", vcol=(0.82, 0.0, 0.0, 0.0))
    for rz_c in (-14.85, 13.35):
        interior.add_box(1.5, runway_y, rz_c, 90.0, 0.68, 0.58, "forged_charcoal_iron", vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        interior.add_box(1.5, runway_y + 0.42, rz_c, 90.0, 0.16, 0.22, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    interior_node = GlbNodeSpec(name="PowerhouseTurbineHallInterior", mesh=interior)

    # --- 4. Three Spinning Francis Generator Spider Rotors (`FrancisRotor_0..2`) ---
    def _build_rotor_mesh() -> Any:
        rm = MeshPart()
        rm.add_cylinder_y(0.0, -0.85, 6.65, 0.0, 0.58, 0.54, 14, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        rm.add_cylinder_y(0.0, 0.78, 1.12, 0.0, 0.98, 0.98, 14, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        rm.add_cylinder_y(0.0, 2.02, 3.40, 0.0, 1.18, 1.12, 14, "rotor_orange", vcol=(0.92, 0.0, 0.0, 0.0))
        rm.add_hollow_cylinder_y(0.0, 1.96, 3.40, 0.0, 2.84, 3.40, 20, "rotor_orange", vcol=(0.92, 0.0, 0.0, 0.0))
        for sp in range(8):
            s_deg = sp * 45.0
            sr = math.radians(s_deg)
            quat = _quat_from_euler_xyz(0.0, s_deg, 0.0)
            rm.add_oriented_box(
                (math.sin(sr) * 1.95, 2.70, math.cos(sr) * 1.95),
                (0.38, 0.98, 2.06),
                "rotor_orange" if sp % 2 == 0 else "safety_yellow",
                quat=quat,
                vcol=(0.94, 0.0, 0.0, 0.0),
            )
        for p in range(24):
            p_deg = p * 15.0
            pr = math.radians(p_deg)
            quat = _quat_from_euler_xyz(0.0, p_deg, 0.0)
            rm.add_oriented_box(
                (math.sin(pr) * 3.48, 2.66, math.cos(pr) * 3.48),
                (0.30, 1.42, 0.24),
                "copper_winding",
                quat=quat,
                vcol=(0.94, 0.0, 0.0, 0.0),
                uv1=(0.0, 0.50),
            )
        # Exciter drum + 6-blade cooling fan + PMG beacon cap (proud above stator deck)
        rm.add_cylinder_y(0.0, 5.05, 5.87, 0.0, 1.44, 1.38, 14, "copper_winding", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        for fb in range(6):
            f_deg = fb * 60.0
            fr = math.radians(f_deg)
            quat = _quat_from_euler_xyz(16.0, f_deg, 0.0)
            rm.add_oriented_box(
                (math.sin(fr) * 0.98, 5.96, math.cos(fr) * 0.98),
                (0.28, 0.36, 1.58),
                "safety_yellow" if fb % 2 == 0 else "sandstone_linen",
                quat=quat,
                vcol=(0.96, 0.0, 0.0, 0.0),
            )
        rm.add_cylinder_y(0.0, 6.22, 6.70, 0.0, 0.76, 0.62, 12, "rotor_orange", vcol=(0.96, 0.0, 0.0, 0.0))
        rm.add_box(0.0, 6.76, 0.0, 1.40, 0.18, 0.26, "sandstone_linen", vcol=(0.98, 0.0, 0.0, 0.0))
        return rm

    rotor_nodes = [
        GlbNodeSpec(name=f"FrancisRotor_{i}", translation=(unit_xs[i], 0.0, unit_z), mesh=_build_rotor_mesh())
        for i in range(3)
    ]

    # --- 5. IndoorBridgeCrane340T -> CrabTrolley -> HookBlock ---
    crane_mesh = MeshPart()
    crane_span_z = 28.2
    for ez in (-14.1, 14.1):
        crane_mesh.add_box(0.0, 0.28, ez, 4.8, 0.68, 0.86, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for gx in (-1.45, 1.45):
        crane_mesh.add_box(gx, 0.72, 0.0, 0.88, 1.42, crane_span_z + 0.6, "safety_yellow", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    crane_mesh.add_box(1.65, -0.85, -10.0, 1.85, 1.75, 2.15, "safety_yellow", vcol=(0.92, 0.0, 0.0, 0.0))
    crane_mesh.add_box(1.65, -0.78, -8.88, 1.52, 0.95, 0.12, "scada_cyan", vcol=(1.0, 0.0, 0.0, 0.88))

    trolley_mesh = MeshPart()
    trolley_mesh.add_box(0.0, 0.0, 0.0, 4.1, 1.18, 3.45, "rotor_orange", vcol=(0.94, 0.0, 0.0, 0.0))
    for dz_d in (-0.55, 0.55):
        trolley_mesh.add_tube_along_polyline([(-1.35, 0.4, dz_d), (1.35, 0.4, dz_d)], 0.40, 0.40, 10, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    hook_mesh = MeshPart()
    for rx_h in (-0.58, 0.58):
        for rz_h in (-0.38, 0.38):
            hook_mesh.add_tube_along_polyline([(rx_h, 0.42, rz_h), (rx_h * 1.15, 7.8, rz_h * 1.15)], 0.042, 0.042, 6, "aluminum_bus", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    hook_mesh.add_box(0.0, 0.0, 0.0, 1.62, 0.92, 1.14, "safety_yellow", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    hook_mesh.add_tube_along_polyline(
        [(0.0, -0.45, 0.0), (0.10, -0.95, 0.0), (-0.18, -1.25, 0.0), (-0.48, -1.02, 0.0)],
        0.11,
        0.07,
        8,
        "forged_charcoal_iron",
        vcol=(0.90, 0.0, 0.0, 0.0),
        uv1=(0.0, 0.50),
    )

    bridge_crane_node = GlbNodeSpec(
        name="IndoorBridgeCrane340T",
        translation=(-5.4, 15.6, -0.75),
        mesh=crane_mesh,
        children=[
            GlbNodeSpec(
                name="CrabTrolley",
                translation=(0.0, 1.95, 2.75),
                mesh=trolley_mesh,
                children=[GlbNodeSpec(name="HookBlock", translation=(0.0, -7.8, 0.0), mesh=hook_mesh)],
            )
        ],
    )

    # --- 6. Cutaway Articulated Pivots (`Cutaway_RoofHatchPivot`, `Cutaway_ClerestoryPivot`, `Cutaway_LowerFrontShutter`) ---
    # 6A. Cutaway_RoofHatchPivot at (-5.5, 26.6, -1.2)
    roof_hatch = MeshPart()
    # Downstream roof slope from ridge (local y=0, z=0) down to eave (local y=-7.4, z=+17.0), covering full X (-40.5..+54.5)
    _add_curved_roof_slab(
        roof_hatch,
        -40.5,
        54.5,
        0.0,
        17.0,
        0.0,
        -7.4,
        0.40,
        "yin_yang_terracotta",
        is_tile=True,
        repeat_m=4.0,
        vcol=(0.92, 0.0, 0.0, 0.0),
    )
    # Acoustic cream soffit & steel purlins visible when hinged open
    _add_curved_roof_slab(roof_hatch, -39.5, 53.5, 0.6, 16.4, -0.30, -7.4, 0.14, "sandstone_linen", vcol=(0.92, 0.0, 0.0, 0.0))
    for pf in (0.25, 0.52, 0.78):
        roof_hatch.add_box(7.0, -7.4 * pf - 0.36, 17.0 * pf, 92.0, 0.28, 0.26, "forged_charcoal_iron", vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    # Downstream EVN cobalt-blue eave fascia
    roof_hatch.add_box(7.0, -7.2, 16.9, 95.2, 1.10, 0.36, "evn_stator_blue", vcol=(0.94, 0.0, 0.0, 0.0))
    # Signboard plaque facing +Z (`NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG`), strictly x = -W/2..+W/2 (u0..u1), y_top..y_bot (v0..v1)
    roof_hatch.add_box(0.0, -5.85, 17.05, 25.2, 3.0, 0.36, "evn_stator_blue", vcol=(0.92, 0.0, 0.0, 0.0))
    roof_hatch.add_signboard_quad(0.0, -5.85, 17.26, 24.4, 2.75, "sign_evn_powerhouse", vcol=(0.98, 0.0, 0.0, 0.0))
    roof_hatch.add_box(0.0, -4.25, 17.30, 22.0, 0.16, 0.22, "lantern_amber", vcol=(1.0, 0.0, 0.0, 0.92))
    roof_hatch_node = GlbNodeSpec(name="Cutaway_RoofHatchPivot", translation=(hall_mid_x, ridge_y, ridge_z), mesh=roof_hatch)

    # 6B. Cutaway_ClerestoryPivot at (-5.5, 25.4, -1.2)
    clerestory = MeshPart()
    # Raised ridge ventilator monitor aligned cleanly along X (-28.6..+28.6, width 4.1m in Z — fixes 90-deg roof pierce!)
    clerestory.add_box(0.0, 1.35, 0.0, 56.0, 1.10, 3.2, "cabinet_slate", vcol=(0.86, 0.0, 0.0, 0.0))
    for vx_s in (-24.0, -16.0, -8.0, 0.0, 8.0, 16.0, 24.0):
        for vz_s in (-1.62, 1.62):
            clerestory.add_box(vx_s, 1.35, vz_s, 6.4, 0.68, 0.08, "forged_charcoal_iron", vcol=(0.76, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    _add_curved_roof_slab(clerestory, -28.6, 28.6, -2.05, 0.0, 1.88, 2.62, 0.16, "yin_yang_terracotta", is_tile=True, repeat_m=3.2, vcol=(0.92, 0.0, 0.0, 0.0))
    _add_curved_roof_slab(clerestory, -28.6, 28.6, 0.0, 2.05, 2.62, 1.88, 0.16, "yin_yang_terracotta", is_tile=True, repeat_m=3.2, vcol=(0.94, 0.0, 0.0, 0.0))
    clerestory.add_box(0.0, 2.66, 0.0, 57.4, 0.14, 0.36, "terracotta_roof", vcol=(0.96, 0.0, 0.0, 0.0))
    # X-end gable cheeks on the ridge ventilator monitor
    for gx_end in (-28.0, 28.0):
        clerestory.add_box(gx_end, 2.18, 0.0, 0.18, 0.58, 3.2, "cabinet_slate", vcol=(0.84, 0.0, 0.0, 0.0))
    # Upper clerestory frieze & mullioned glazing band at z_world = +14.6 -> local z = +15.8, y_world = 16.4..19.2 -> local y = -9.0..-6.2
    clerestory.add_box(0.0, -7.6, 15.8, hall_len_x, 2.8, 0.84, "sandstone_linen", vcol=(0.88, 0.0, 0.0, 0.0))
    for i in range(9):
        wx_loc = (-39.5 + 0.8) + (i + 0.5) * bay_span_x
        win_w = bay_span_x - 1.6
        clerestory.add_box(wx_loc, -7.6, 15.95, win_w, 2.2, 0.65, "lantern_amber", vcol=(0.94, 0.0, 0.0, 0.78))
        # Dark steel clerestory mullions & outer sash frame
        clerestory.add_box(wx_loc, -6.54, 16.30, win_w + 0.16, 0.14, 0.12, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        clerestory.add_box(wx_loc, -8.66, 16.30, win_w + 0.16, 0.14, 0.12, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        clerestory.add_box(wx_loc, -7.60, 16.30, win_w, 0.09, 0.10, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        for m_i in range(5):
            mx_c = (wx_loc - win_w * 0.5) + (win_w * m_i) / 4.0
            clerestory.add_box(mx_c, -7.60, 16.30, 0.10, 2.22, 0.10, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    clerestory_node = GlbNodeSpec(name="Cutaway_ClerestoryPivot", translation=(hall_mid_x, 25.4, ridge_z), mesh=clerestory)

    # 6C. Cutaway_LowerFrontShutter at (-5.5, 19.2, 14.6)
    front_shutter = MeshPart()
    # Hangs downward covering y_world = 3.2 .. 16.4 -> local y = -16.0 .. -2.8
    front_shutter.add_box(0.0, -9.4, -0.25, hall_len_x, 13.2, 0.70, "sandstone_linen", vcol=(0.88, 0.0, 0.0, 0.0))
    for i in range(10):
        px_loc = (-39.5 + 0.8) + i * bay_span_x
        front_shutter.add_box(px_loc, -9.4, 0.16, 1.15, 13.2, 0.72, "weathered_concrete", vcol=(0.88, 0.0, 0.0, 0.0))
        if i < 9:
            wx_loc = px_loc + bay_span_x * 0.5
            win_w = bay_span_x - 1.6
            win_h = 10.6
            win_cy = -9.6
            # Glazing with COLOR_0.a = 0.78 (day sky-slate reflection, dusk/night warm amber glow)
            front_shutter.add_box(wx_loc, win_cy, 0.05, win_w, win_h, 0.36, "lantern_amber", vcol=(0.94, 0.0, 0.0, 0.78))
            # Industrial dark steel window sash perimeter, 3 vertical mullions (4 panes wide) & 4 horizontal transoms (5 rows tall)
            for ty_f in (0.0, 0.20, 0.40, 0.60, 0.80, 1.0):
                ty_loc = (win_cy - win_h * 0.5) + win_h * ty_f
                th = 0.16 if ty_f in (0.0, 1.0) else 0.11
                front_shutter.add_box(wx_loc, ty_loc, 0.26, win_w + 0.12, th, 0.12, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
            for mx_f in range(5):
                mx_loc = (wx_loc - win_w * 0.5) + (win_w * mx_f) / 4.0
                mw = 0.16 if mx_f in (0, 4) else 0.11
                front_shutter.add_box(mx_loc, win_cy, 0.26, mw, win_h + 0.12, 0.12, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    front_shutter_node = GlbNodeSpec(name="Cutaway_LowerFrontShutter", translation=(hall_mid_x, 19.2, hall_z1), mesh=front_shutter)

    root = GlbNodeSpec(
        name="EVNPowerhouse342MWRoot",
        mesh=arch,
        children=[
            tailrace_crane_node,
            interior_node,
            *rotor_nodes,
            bridge_crane_node,
            roof_hatch_node,
            clerestory_node,
            front_shutter_node,
            *takeoff_sockets,
            GlbNodeSpec(name="DoorwaySocket", translation=(48.8, 0.92, 2.6)),
        ],
    )
    return ("evn_powerhouse_342mw.glb", "docs/na_hang_ghibli_refs/powerhouse_220kv", [root])


# =============================================================================
# 2. Rượu Men Lá Distillery (`ruou_men_la_distillery.glb`)
# =============================================================================

def _build_ruou_men_la_distillery(
    MeshPart: Any,
    GlbNodeSpec: Any,
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
    SIGNBOARD_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> tuple[str, str, list[Any]]:
    plinth_top_y = 0.48
    arch = MeshPart()

    # +0.48m stone plinth with -4.5m hillside skirt (upgraded irregular mountain stonework) + weathered stone coping + front slate steps
    arch.add_frustum_box(
        (0.0, -4.5, 0.0),
        (15.2, 12.2),
        (13.2, 10.0),
        4.98,
        "coursed_quarry_riprap",
        is_tile=True,
        repeat_m=2.3,
        vcol=(0.78, 0.0, 0.0, 0.0),
    )
    # Stone coping rim & mossy base collar framing the distillery terrace
    arch.add_box(0.0, plinth_top_y - 0.04, 0.0, 13.38, 0.11, 10.18, "mossy_cobble_ochre", vcol=(0.82, 0.0, 0.0, 0.0))
    arch.add_box(0.0, plinth_top_y + 0.02, 0.0, 12.8, 0.05, 9.6, "sandstone_linen", vcol=(0.86, 0.0, 0.0, 0.0))
    arch.add_box(-2.35, plinth_top_y + 0.03, -1.2, 5.0, 0.05, 4.2, "green_slate", vcol=(0.84, 0.0, 0.0, 0.0))
    # Stepped green-slate threshold at z = +5.0 .. +5.9
    arch.add_frustum_box((0.0, -4.5, 5.45), (4.2, 1.45), (3.4, 0.95), 4.65, "coursed_quarry_riprap", is_tile=True, repeat_m=2.0, vcol=(0.76, 0.0, 0.0, 0.0))
    for s in range(3):
        arch.add_box(0.0, plinth_top_y - 0.06 - s * 0.11, 5.05 + s * 0.30, 3.2 - s * 0.14, 0.09, 0.34, "green_slate", vcol=(0.88, 0.0, 0.0, 0.0))

    # 4 Front posts at x = {-5.0, -1.85, +1.85, +5.0}, z = +3.3 with ZERO center column in |x| < 1.5m!
    # Matching 4 rear posts at z = -3.3 + tie-beams & knee braces
    post_xs = (-5.0, -1.85, 1.85, 5.0)
    post_zs = (-3.3, 3.3)
    eave_y = 3.28
    ridge_y = 5.65
    for px in post_xs:
        for pz in post_zs:
            arch.add_cylinder_y(px, plinth_top_y, plinth_top_y + 0.14, pz, 0.24, 0.20, 8, "green_slate", vcol=(0.82, 0.0, 0.0, 0.0))
            arch.add_cylinder_y(px, plinth_top_y + 0.14, eave_y, pz, 0.15, 0.13, 10, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
            # Diagonal knee brace outward/inward (staying strictly outside |x| < 1.5 at front!)
            b_dir = 1.0 if px < 0 else -1.0
            _add_strut(arch, (px, eave_y - 0.58, pz), (px + b_dir * 0.45, eave_y - 0.05, pz), 0.09, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
        # Transverse tie-beam & king-post
        arch.add_box(px, eave_y + 0.08, 0.0, 0.18, 0.20, 7.4, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
        arch.add_cylinder_y(px, eave_y + 0.18, ridge_y, 0.0, 0.11, 0.10, 8, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))

    # Wall plates & ridge pole
    for pz in (-3.3, 0.0, 3.3):
        py = ridge_y if pz == 0.0 else (eave_y + 0.10)
        arch.add_box(0.0, py, pz, 11.8, 0.16, 0.16, "dark_teak_timber", vcol=(0.86, 0.0, 0.0, 0.0))

    # Woven bamboo half-screen walls (`phen_nua_herringbone`) on rear (-Z) and west (-X) bays
    arch.add_tile_box(0.0, plinth_top_y + 0.48, -3.3, 10.0, 0.96, 0.08, "phen_nua_herringbone", repeat_m=1.2, vcol=(0.86, 0.0, 0.0, 0.0))
    arch.add_tile_box(-5.0, plinth_top_y + 0.48, 0.0, 0.08, 0.96, 6.6, "phen_nua_herringbone", repeat_m=1.2, vcol=(0.86, 0.0, 0.0, 0.0))

    # Hanging golden corn bunches beneath front eaves (avoiding |x| < 1.5m doorway!)
    for cx_corn in (-4.2, -3.3, -2.5, 2.5, 3.3, 4.2):
        arch.add_cylinder_y(cx_corn, 2.66, 2.98, 3.32, 0.09, 0.12, 7, "golden_maize", vcol=(0.94, 0.0, 0.0, 0.0))

    # Fascia signboard facing +Z (`RƯỢU NGÔ MEN LÁ NA HANG`, strictly x = -W/2..+W/2)
    arch.add_box(0.0, 3.24, 3.48, 3.72, 0.72, 0.09, "dark_teak_timber", vcol=(0.90, 0.0, 0.0, 0.0))
    arch.add_signboard_quad(0.0, 3.24, 3.53, 3.52, 0.60, "sign_ruou_men_la", vcol=(0.98, 0.0, 0.0, 0.0))

    # Twin Brick Fireboxes + Glowing Embers (`COLOR_0.a = 0.98`) + Rear Chimney Flue + Firewood Crib
    hx, hz = -2.35, -1.35
    arch.add_frustum_box((hx, plinth_top_y, hz), (3.5, 1.78), (3.3, 1.62), 0.74, "hearth_brick", vcol=(0.84, 0.0, 0.0, 0.0))
    arch.add_box(hx, plinth_top_y + 0.76, hz, 3.4, 0.06, 1.68, "soot_charcoal", vcol=(0.76, 0.0, 0.0, 0.0))
    for sx in (-3.15, -1.55):
        # Dark arched firebox throat + glowing ember bed
        arch.add_box(sx, plinth_top_y + 0.24, hz + 0.74, 0.56, 0.42, 0.34, "soot_charcoal", vcol=(0.64, 0.0, 0.0, 0.0))
        arch.add_tile_box(sx, plinth_top_y + 0.09, hz + 0.84, 0.48, 0.10, 0.44, "ember_glow_core", repeat_m=0.8, vcol=(1.0, 0.0, 0.0, 0.98))
        for li in range(-1, 2):
            arch.add_tube_along_polyline([(sx + li * 0.09, plinth_top_y + 0.14, hz + 0.78), (sx + li * 0.12, plinth_top_y + 0.06, hz + 1.32)], 0.042, 0.046, 6, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    # Rear chimney flue
    arch.add_frustum_box((hx, plinth_top_y, hz - 1.02), (0.62, 0.56), (0.46, 0.42), 2.45, "soot_charcoal", vcol=(0.78, 0.0, 0.0, 0.0))
    arch.add_cylinder_y(hx, plinth_top_y + 2.45, plinth_top_y + 2.72, hz - 1.02, 0.42, 0.08, 4, "hearth_brick", vcol=(0.86, 0.0, 0.0, 0.0))

    # Twin 3-Tier Chõ Gỗ Distillation Stills (copper cauldron + stave barrel + top condenser + receiving jars)
    for sx in (-3.15, -1.55):
        cauldron_y = plinth_top_y + 0.72
        arch.add_lathe_y(sx, hz, [(0.44, cauldron_y), (0.56, cauldron_y + 0.18), (0.53, cauldron_y + 0.34), (0.58, cauldron_y + 0.39)], 16, "copper_winding", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        cho_y = cauldron_y + 0.38
        arch.add_lathe_y(sx, hz, [(0.42, cho_y), (0.45, cho_y + 0.42), (0.47, cho_y + 0.84)], 16, "dark_teak_timber", vcol=(0.88, 0.0, 0.0, 0.0))
        for hy in (0.14, 0.42, 0.70):
            arch.add_hollow_cylinder_y(sx, cho_y + hy - 0.02, cho_y + hy + 0.02, hz, 0.44, 0.475, 16, "warm_bamboo", vcol=(0.92, 0.0, 0.0, 0.0))
        pan_y = cho_y + 0.82
        arch.add_lathe_y(sx, hz, [(0.36, pan_y), (0.54, pan_y + 0.24), (0.56, pan_y + 0.28)], 16, "copper_winding", cap_top=False, vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        arch.add_cylinder_y(sx, pan_y + 0.19, pan_y + 0.23, hz, 0.48, 0.48, 14, "jade_water", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
        # Bamboo distillate spout -> receiving jar at z = +0.02
        arch.add_tube_along_polyline([(sx, cho_y + 0.56, hz + 0.42), (sx, cho_y + 0.20, hz + 0.92), (sx, plinth_top_y + 0.62, hz + 1.36)], 0.028, 0.028, 7, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
        arch.add_lathe_y(sx, hz + 1.37, [(0.15, plinth_top_y), (0.22, plinth_top_y + 0.22), (0.19, plinth_top_y + 0.42), (0.12, plinth_top_y + 0.54)], 14, "porcelain_brown", cap_top=True, vcol=(0.88, 0.0, 0.0, 0.0))

    # Bamboo Spring-Water Aqueduct Trough (`TEXCOORD_1.y = 0.25`) + 3 Y-posts + Cooling Tub
    flume_pts = [(-5.8, 3.05, -3.55), (-4.4, 2.88, -2.35), (-3.15, 2.72, -1.35), (-1.35, 2.64, -1.35)]
    arch.add_tube_along_polyline(flume_pts, 0.072, 0.068, 10, "jade_water", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.25), cap_ends=True)
    for fx, fy, fz in flume_pts[:3]:
        arch.add_cylinder_y(fx, plinth_top_y, fy - 0.08, fz, 0.055, 0.048, 8, "warm_bamboo", vcol=(0.84, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    for sx in (-3.15, -1.55):
        arch.add_cylinder_y(sx, 2.40, 2.68, hz, 0.022, 0.024, 7, "jade_water", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    arch.add_cylinder_y(-0.32, plinth_top_y, plinth_top_y + 0.52, -1.55, 0.36, 0.42, 12, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    arch.add_cylinder_y(-0.32, plinth_top_y + 0.48, plinth_top_y + 0.53, -1.55, 0.38, 0.38, 12, "jade_water", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))

    # 4-Tier Men Lá Bamboo Drying Rack at (3.45, *, 0.95) with `nong_tre_radial` trays
    rx, rz = 3.45, 0.95
    for dx in (-1.18, 1.18):
        for dz in (-0.48, 0.48):
            arch.add_cylinder_y(rx + dx, plinth_top_y, plinth_top_y + 1.98, rz + dz, 0.045, 0.040, 7, "warm_bamboo", vcol=(0.86, 0.0, 0.0, 0.0))
    tier_ys = (plinth_top_y + 0.36, plinth_top_y + 0.76, plinth_top_y + 1.16, plinth_top_y + 1.56)
    for ty in tier_ys:
        for dz in (-0.46, 0.46):
            arch.add_box(rx, ty, rz + dz, 2.52, 0.04, 0.04, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
    u0_n, v0_n, u1_n, v1_n = TILE_UV_RECTS["nong_tre_radial"]
    for tx, ty, tz in (
        (rx - 0.58, tier_ys[0] + 0.03, rz),
        (rx + 0.58, tier_ys[0] + 0.03, rz),
        (rx - 0.58, tier_ys[1] + 0.03, rz),
        (rx + 0.58, tier_ys[1] + 0.03, rz),
        (rx - 0.58, tier_ys[2] + 0.03, rz),
        (rx + 0.58, tier_ys[3] + 0.03, rz),
    ):
        arch.add_cylinder_y(tx, ty - 0.02, ty, tz, 0.43, 0.45, 16, "warm_bamboo", vcol=(0.90, 0.0, 0.0, 0.0))
        arch.add_uv_rect_quad((tx - 0.42, ty + 0.005, tz + 0.42), (tx + 0.42, ty + 0.005, tz + 0.42), (tx + 0.42, ty + 0.005, tz - 0.42), (tx - 0.42, ty + 0.005, tz - 0.42), u0_n, v0_n, u1_n, v1_n, vcol=(0.94, 0.0, 0.0, 0.0))
        for b_i in range(6):
            ba = b_i * math.pi / 3.0
            arch.add_sculpted_ellipsoid(tx + math.cos(ba) * 0.22, ty + 0.03, tz + math.sin(ba) * 0.22, 0.045, 0.032, 0.045, 3, 5, "blossom_ivory", vcol=(0.96, 0.0, 0.0, 0.0))

    # 3 Woven Corn Baskets + Hardwood Mortar
    arch.add_lathe_y(1.25, 2.25, [(0.19, plinth_top_y), (0.16, plinth_top_y + 0.14), (0.23, plinth_top_y + 0.62)], 12, "dark_teak_timber", cap_top=True, vcol=(0.84, 0.0, 0.0, 0.0))
    for bx, bz in ((-0.55, 2.55), (0.12, 2.78), (-0.18, 2.08)):
        arch.add_cylinder_y(bx, plinth_top_y, plinth_top_y + 0.36, bz, 0.19, 0.28, 12, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
        arch.add_sculpted_ellipsoid(bx, plinth_top_y + 0.34, bz, 0.25, 0.14, 0.25, 3, 6, "golden_maize", vcol=(0.95, 0.0, 0.0, 0.0))

    # 9 Red-Cloth-Sealed Chum Rượu Jars (`sign_ruou_jar_diamond`)
    for rz_s in (-2.85, -1.95):
        arch.add_box(2.85, plinth_top_y + 0.03, rz_s, 4.85, 0.05, 0.44, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    jar_layout = (
        (0.75, -2.85, 0.90, 0.33),
        (1.68, -2.85, 0.92, 0.34),
        (2.62, -2.85, 0.88, 0.33),
        (3.55, -2.85, 0.78, 0.29),
        (4.42, -2.85, 0.76, 0.28),
        (1.18, -1.95, 0.76, 0.29),
        (2.12, -1.95, 0.74, 0.28),
        (3.05, -1.95, 0.64, 0.25),
        (3.92, -1.95, 0.62, 0.24),
    )
    j_base_y = plinth_top_y + 0.06
    for jx, jz, jh, jr in jar_layout:
        arch.add_lathe_y(
            jx,
            jz,
            [(jr * 0.62, j_base_y), (jr * 0.96, j_base_y + jh * 0.38), (jr, j_base_y + jh * 0.64), (jr * 0.72, j_base_y + jh * 0.86), (jr * 0.56, j_base_y + jh)],
            14,
            "porcelain_brown",
            cap_top=True,
            vcol=(0.88, 0.0, 0.0, 0.0),
        )
        # Crimson cloth seal cap over mouth + bamboo twine tie
        arch.add_lathe_y(
            jx,
            jz,
            [(jr * 0.76, j_base_y + jh - 0.13), (jr * 0.64, j_base_y + jh - 0.04), (jr * 0.56, j_base_y + jh + 0.025)],
            12,
            "dao_crimson_trim",
            cap_top=True,
            vcol=(0.94, 0.0, 0.0, 0.0),
        )
        # Upright +Z signboard plaque (`sign_ruou_jar_diamond`) on jar belly facing +Z (x = -W/2..+W/2)
        lw = jr * 0.72
        arch.add_signboard_quad(jx, j_base_y + jh * 0.56, jz + jr * 1.01, lw, lw * 0.54, "sign_ruou_jar_diamond", vcol=(0.96, 0.0, 0.0, 0.0))

    # Hardwood Tasting Table + 2 Benches + Flagon + 4 Cups at (3.25, *, 3.25)
    tx, tz = 3.25, 3.25
    arch.add_box(tx, plinth_top_y + 0.70, tz, 1.56, 0.065, 0.78, "warm_bamboo", vcol=(0.90, 0.0, 0.0, 0.0))
    for lx in (-0.66, 0.66):
        for lz in (-0.30, 0.30):
            arch.add_box(tx + lx, plinth_top_y + 0.34, tz + lz, 0.075, 0.68, 0.075, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    for bz in (-0.62, 0.62):
        arch.add_box(tx, plinth_top_y + 0.40, tz + bz, 1.42, 0.05, 0.28, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
    arch.add_cylinder_y(tx, plinth_top_y + 0.74, plinth_top_y + 0.76, tz, 0.22, 0.24, 12, "warm_bamboo", vcol=(0.92, 0.0, 0.0, 0.0))
    arch.add_lathe_y(tx - 0.05, tz - 0.02, [(0.065, plinth_top_y + 0.76), (0.095, plinth_top_y + 0.85), (0.032, plinth_top_y + 0.96), (0.045, plinth_top_y + 1.05)], 12, "terrazzo_sage", cap_top=True, vcol=(0.94, 0.0, 0.0, 0.0))

    # --- Cutaway_MonitorThatchRoof Child (`palm_thatch_fronds`) ---
    roof = MeshPart()
    # Pivoted at (0, 5.72, 0): main pitched palm-thatch slopes + raised smoke-vent monitor roof
    _add_curved_roof_slab(roof, -6.4, 6.4, -4.6, 0.0, -2.55, 0.0, 0.22, "palm_thatch_fronds", is_tile=True, repeat_m=2.4, vcol=(0.90, 0.0, 0.0, 0.0))
    _add_curved_roof_slab(roof, -6.4, 6.4, 0.0, 4.6, 0.0, -2.55, 0.22, "palm_thatch_fronds", is_tile=True, repeat_m=2.4, vcol=(0.92, 0.0, 0.0, 0.0))
    # Raised smoke-vent monitor above distillation bay (x = -1.35)
    for mx in (-3.4, -1.35, 0.7):
        for mz in (-0.6, 0.6):
            roof.add_box(mx, 0.16, mz, 0.09, 0.62, 0.09, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
    _add_curved_roof_slab(roof, -3.8, 1.1, -1.1, 0.0, 0.38, 0.88, 0.12, "palm_thatch_fronds", is_tile=True, repeat_m=1.8, vcol=(0.94, 0.0, 0.0, 0.0))
    _add_curved_roof_slab(roof, -3.8, 1.1, 0.0, 1.1, 0.88, 0.38, 0.12, "palm_thatch_fronds", is_tile=True, repeat_m=1.8, vcol=(0.94, 0.0, 0.0, 0.0))

    # --- Articulated LanternPivots (`COLOR_0.a = 0.95`) ---
    def _build_lantern_node(name: str, tx_l: float, ty_l: float, tz_l: float) -> Any:
        lm = MeshPart()
        _add_bamboo_lantern(lm, 0.0, 0.0, 0.0, scale=1.0)
        return GlbNodeSpec(name=name, translation=(tx_l, ty_l, tz_l), mesh=lm)

    root = GlbNodeSpec(
        name="RuouMenLaDistilleryRoot",
        mesh=arch,
        children=[
            GlbNodeSpec(name="Cutaway_MonitorThatchRoof", translation=(0.0, 5.72, 0.0), mesh=roof),
            _build_lantern_node("LanternPivot_0", -2.85, 3.12, 4.10),
            _build_lantern_node("LanternPivot_1", 2.85, 3.12, 4.10),
            GlbNodeSpec(name="SteamEmitterSocket_0", translation=(-3.15, 2.58, -1.35)),
            GlbNodeSpec(name="SteamEmitterSocket_1", translation=(-1.55, 2.58, -1.35)),
            GlbNodeSpec(name="DistillerStandSocket", translation=(-2.35, 0.48, 0.35)),
            GlbNodeSpec(name="DoorwaySocket", translation=(0.0, 0.48, 4.65)),
            GlbNodeSpec(name="TastingSocket", translation=(3.25, 0.48, 4.10)),
        ],
    )
    return ("ruou_men_la_distillery.glb", "docs/na_hang_ghibli_refs/ruou_men_la_distillery", [root])


# =============================================================================
# 3. Tày Watermill Sawmill & Forge (`tay_watermill_forge.glb`)
# =============================================================================

def _build_tay_watermill_forge(
    MeshPart: Any,
    GlbNodeSpec: Any,
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
    SIGNBOARD_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> tuple[str, str, list[Any]]:
    # Exact kinematic layout constants (matched 1:1 with TayWatermillForgeSynthesizer.cs)
    wheel_center_x = -3.65
    wheel_radius_m = 1.68
    wheel_width_m = 0.96
    floor_y = 0.24
    main_shaft_y = 2.08
    main_shaft_z = -0.55

    drive_teeth = 24
    saw_pinion_teeth = 10
    bellows_gear_teeth = 16
    cam_gear_teeth = 18
    gear_mod = 0.048

    drive_r = 0.5 * gear_mod * drive_teeth       # 0.576
    saw_r = 0.5 * gear_mod * saw_pinion_teeth    # 0.240
    bel_r = 0.5 * gear_mod * bellows_gear_teeth  # 0.384
    cam_r = 0.5 * gear_mod * cam_gear_teeth      # 0.432

    saw_sub_y = main_shaft_y - (drive_r + saw_r)    # 1.264
    bel_sub_y = main_shaft_y - (drive_r + bel_r)    # 1.120
    cam_sub_y = main_shaft_y - (drive_r + cam_r)    # 1.072

    saw_gear_x = -1.82
    saw_crank_x = -1.60
    saw_crank_z = 0.20
    saw_crank_r = 0.24
    saw_rod_len = 0.78
    saw_log_x = -1.04
    saw_blade_z = 0.20
    log_rail_y = 0.80

    bellows_gear_x = 2.08
    bellows_left_x = 1.76
    bellows_right_x = 2.40
    bellows_crank_r = 0.135
    bellows_hinge_y = 0.88
    bellows_hinge_z = -1.56
    cam_gear_x = 3.12
    hearth_x = 3.35
    hearth_z = -1.56
    hammer_x = 3.55
    hammer_pivot_y = 1.28
    hammer_pivot_z = -1.15
    anvil_z = 0.45
    sluice_base_y = 4.38
    sluice_z = -3.55

    # --- 1. Static Workshop Architecture, -6.5m Pilings, Flume Trestle, Footbridge, Hearth, Anvil & Props ---
    arch = MeshPart()

    # Main battered mossy stone plinth plunging to y = -6.5m (upgraded fine mountain stonework) + moss waterline collar
    arch.add_frustum_box((1.48, -6.50, -0.25), (10.8, 8.6), (8.52, 6.42), 6.74, "coursed_quarry_riprap", is_tile=True, repeat_m=2.1, vcol=(0.78, 0.0, 0.0, 0.0))
    arch.add_box(1.48, floor_y - 0.04, -0.25, 8.66, 0.10, 6.56, "mossy_cobble_ochre", vcol=(0.82, 0.0, 0.0, 0.0))
    arch.add_box(1.48, -0.52, 2.96, 8.72, 0.55, 0.24, "river_moss_collar", vcol=(0.72, 0.0, 0.0, 0.0))
    arch.add_box(-2.72, -0.52, -0.10, 0.32, 0.55, 6.85, "river_moss_collar", vcol=(0.72, 0.0, 0.0, 0.0))

    # West outer wheel-pit wall + tailrace slate floor + multi-tone aerated tailrace + outboard stone axle pier (-6.5m .. +1.48m)
    arch.add_frustum_box((-5.02, -6.50, 0.05), (1.95, 9.2), (1.22, 8.3), 6.92, "coursed_quarry_riprap", is_tile=True, repeat_m=2.1, vcol=(0.78, 0.0, 0.0, 0.0))
    arch.add_box(-2.74, -0.20, 0.05, 0.38, 1.08, 8.25, "green_slate", vcol=(0.78, 0.0, 0.0, 0.0))
    arch.add_box(wheel_center_x, -0.78, 0.08, 1.62, 0.16, 8.30, "green_slate", vcol=(0.66, 0.0, 0.0, 0.0))
    arch.add_box(wheel_center_x, -0.57, 0.12, 1.46, 0.10, 8.20, "scenic_bridge_teal", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    arch.add_box(wheel_center_x + 0.04, -0.51, 0.25, 0.96, 0.03, 7.60, "jade_water", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    for fz_t in (-1.2, 0.35, 1.85, 3.10):
        arch.add_box(wheel_center_x - 0.18 + 0.12 * (fz_t % 1.0), -0.49, fz_t, 0.42, 0.02, 1.05, "water_foam", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    arch.add_frustum_box((-4.48, -6.50, main_shaft_z), (1.15, 1.45), (0.56, 0.84), 7.98, "coursed_quarry_riprap", is_tile=True, repeat_m=1.8, vcol=(0.78, 0.0, 0.0, 0.0))
    _add_pillow_block(arch, -4.48, main_shaft_y, main_shaft_z, 1.48, along_z=False)

    # 6 Deep -6.5m River Pilings + Observation Boardwalk
    for i, px in enumerate((-4.65, -2.55, -0.50, 1.52, 3.55, 5.48)):
        arch.add_cylinder_y(px, -6.50, 0.18, 3.85, 0.17, 0.15, 7, "dark_teak_timber", vcol=(0.76, 0.0, 0.0, 0.0))
        arch.add_cylinder_y(px, -0.75, -0.33, 3.85, 0.25, 0.22, 7, "river_moss_collar", vcol=(0.74, 0.0, 0.0, 0.0))
        if i >= 1:
            arch.add_box(px, 0.08, 3.28, 0.16, 0.16, 1.68, "dark_teak_timber", vcol=(0.78, 0.0, 0.0, 0.0))
    arch.add_box(1.48, 0.19, 3.28, 8.28, 0.06, 1.45, "warm_bamboo", vcol=(0.86, 0.0, 0.0, 0.0))

    # Arched Tailrace Footbridge at z = +2.95m
    for s in range(8):
        u = (s + 0.5) / 8.0
        ax = -4.58 + u * 1.96
        ay = 0.34 + math.sin(u * math.pi) * 0.32
        tilt = math.degrees(-math.atan2(math.cos(u * math.pi) * math.pi * 0.32, 1.96))
        quat = _quat_from_euler_xyz(0.0, 0.0, -tilt)
        arch.add_oriented_box((ax, ay, 2.95), (0.27, 0.15, 1.32), "karst_limestone", quat=quat, vcol=(0.86, 0.0, 0.0, 0.0))
        arch.add_oriented_box((ax, ay + 0.10, 2.95), (0.25, 0.055, 1.40), "warm_bamboo", quat=quat, vcol=(0.90, 0.0, 0.0, 0.0))
    for rz in (2.32, 3.58):
        arch.add_tube_along_polyline([(-4.56, 1.06, rz), (-3.60, 1.36, rz), (-2.64, 1.06, rz)], 0.032, 0.032, 6, "warm_bamboo", vcol=(0.90, 0.0, 0.0, 0.0))

    # Sawmill Plank Floor & Soot-Dusted Flagstone Cobble Forge Floor
    arch.add_box(-0.56, floor_y + 0.015, -0.28, 4.10, 0.036, 5.66, "dark_teak_timber", vcol=(0.72, 0.0, 0.0, 0.0))
    for pl_i in range(7):
        px_pl = -2.32 + pl_i * 0.585
        arch.add_box(px_pl, floor_y + 0.036, -0.28, 0.52, 0.020, 5.60, "warm_bamboo" if pl_i % 2 == 0 else "palm_thatch", vcol=(0.84 + 0.04 * (pl_i % 3), 0.0, 0.0, 0.0))
    # Dark soot-grout sub-bed under forge + staggered hand-laid soot-dusted flagstone cobbles
    arch.add_box(3.52, floor_y + 0.014, -0.28, 3.96, 0.032, 5.62, "soot_charcoal", vcol=(0.60, 0.0, 0.0, 0.0))
    flag_swatches = ("green_slate", "karst_limestone", "mossy_cobble_ochre", "green_slate", "oxide_steel")
    for fz_i in range(7):
        z_row = -2.68 + fz_i * 0.80
        row_off = 0.26 if (fz_i % 2 == 1) else 0.0
        for fx_i in range(5):
            x_col = 1.88 + fx_i * 0.78 + row_off
            if x_col > 5.25:
                continue
            fw = 0.68 - 0.04 * ((fx_i + fz_i) % 2)
            fd = 0.70 - 0.04 * ((fx_i * 2 + fz_i) % 2)
            dist_hearth = math.hypot(x_col - hearth_x, z_row - hearth_z)
            dist_anvil = math.hypot(x_col - hammer_x, z_row - anvil_z)
            soot_dark = min(1.0, min(dist_hearth / 2.2, dist_anvil / 1.9))
            ao_flag = 0.62 + 0.22 * soot_dark
            sw_flag = "soot_charcoal" if dist_hearth < 1.15 else flag_swatches[(fx_i * 3 + fz_i * 2) % len(flag_swatches)]
            arch.add_box(x_col, floor_y + 0.034, z_row, fw, 0.022, fd, sw_flag, vcol=(ao_flag, 0.0, 0.0, 0.0))

    # Hillside Spring Intake Headbox (-6.5m) + Multi-Tone Rippling Intake Pool + Sluice Frame + Wet Flume Trough + Trestles
    arch.add_frustum_box((-3.88, -6.50, -4.55), (3.40, 2.85), (2.45, 2.05), 10.74, "coursed_quarry_riprap", is_tile=True, repeat_m=2.0, vcol=(0.78, 0.0, 0.0, 0.0))
    arch.add_box(-3.88, 4.30, -4.55, 2.02, 0.14, 1.68, "scenic_bridge_teal", vcol=(0.80, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    arch.add_box(-3.84, 4.39, -4.46, 1.62, 0.05, 1.32, "jade_water", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    arch.add_box(-3.72, 4.42, -3.96, 1.05, 0.03, 0.34, "water_foam", vcol=(0.95, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    arch.add_box(-4.08, 4.415, -4.78, 0.72, 0.025, 0.24, "water_foam", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    for sx in (-0.42, 0.42):
        arch.add_box(wheel_center_x + sx, 4.72, sluice_z, 0.13, 1.44, 0.15, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    arch.add_box(wheel_center_x, 5.38, sluice_z, 1.10, 0.14, 0.18, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))

    flume_quat = _quat_from_euler_xyz(8.6, 0.0, 0.0)
    arch.add_oriented_box((wheel_center_x, 3.93, -2.14), (0.70, 0.06, 2.86), "dark_teak_timber", quat=flume_quat, vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    for sx in (-0.35, 0.35):
        arch.add_oriented_box((wheel_center_x + sx, 4.11, -2.14), (0.06, 0.36, 2.86), "dark_teak_timber", quat=flume_quat, vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    for tz in (-2.92, -1.96):
        top_y = 4.06 + (3.76 - 4.06) * ((tz + 3.55) / 2.83)
        for sx in (-0.46, 0.46):
            arch.add_box(wheel_center_x + sx, top_y * 0.5, tz, 0.11, top_y, 0.11, "dark_teak_timber", vcol=(0.78, 0.0, 0.0, 0.0))
        arch.add_box(wheel_center_x, top_y, tz, 1.14, 0.11, 0.13, "dark_teak_timber", vcol=(0.80, 0.0, 0.0, 0.0))

    # Tày Nhà Sàn Timber Frame, Rear `yin_yang_terracotta` Roof Slope, Signboard & Lanterns
    eave_y, ridge_y, ridge_z = 3.68, 5.76, -0.30
    arch.add_box(1.48, floor_y + 0.38, -3.10, 8.08, 0.76, 0.22, "karst_limestone", vcol=(0.82, 0.0, 0.0, 0.0))
    arch.add_box(1.48, floor_y + 1.68, -3.10, 7.98, 1.88, 0.09, "warm_bamboo", vcol=(0.84, 0.0, 0.0, 0.0))

    post_xs = (-2.55, -0.52, 1.52, 3.55, 5.48)
    for i, px in enumerate(post_xs):
        for pz in (-3.10, 2.52):
            arch.add_cylinder_y(px, floor_y, floor_y + 0.14, pz, 0.17, 0.14, 8, "green_slate", vcol=(0.82, 0.0, 0.0, 0.0))
            if pz > 0.0 and i in (1, 2):
                arch.add_box(px, eave_y - 0.08, pz, 0.18, 0.16, 0.18, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
            else:
                arch.add_cylinder_y(px, floor_y + 0.14, eave_y, pz, 0.11, 0.10, 8, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
        arch.add_box(px, eave_y, ridge_z, 0.14, 0.16, 5.88, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
        arch.add_box(px, 0.5 * (eave_y + ridge_y), ridge_z, 0.12, ridge_y - eave_y, 0.12, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
        _add_strut(arch, (px, eave_y - 0.24, -3.55), (px, ridge_y, ridge_z), 0.10, "warm_bamboo", vcol=(0.86, 0.0, 0.0, 0.0))

    for pz in (-3.10, 2.52):
        arch.add_box(1.46, eave_y + 0.08, pz, 8.42, 0.15, 0.15, "dark_teak_timber", vcol=(0.86, 0.0, 0.0, 0.0))
    arch.add_box(1.46, ridge_y, ridge_z, 8.60, 0.16, 0.16, "dark_teak_timber", vcol=(0.88, 0.0, 0.0, 0.0))
    _add_curved_roof_slab(arch, -2.87, 5.79, -3.55, ridge_z, eave_y - 0.24, ridge_y, 0.12, "yin_yang_terracotta", is_tile=True, repeat_m=2.0, vcol=(0.90, 0.0, 0.0, 0.0))
    arch.add_box(0.85, ridge_y + 0.34, ridge_z, 6.20, 0.08, 0.94, "terracotta_roof", vcol=(0.92, 0.0, 0.0, 0.0))

    # Carved fascia signboard facing +Z (`CƯA NƯỚC & LÒ RÈN BẢN TÀY`)
    arch.add_box(1.18, 3.52, 2.68, 3.00, 0.58, 0.08, "dark_teak_timber", vcol=(0.90, 0.0, 0.0, 0.0))
    arch.add_signboard_quad(1.18, 3.52, 2.73, 2.84, 0.46, "sign_tay_watermill_forge", vcol=(0.98, 0.0, 0.0, 0.0))
    for lx, ly, lz in ((-1.45, 3.52, 2.58), (2.95, 3.52, 2.58)):
        _add_bamboo_lantern(arch, lx, ly, lz)

    # Interior Shaft Pillow-Block Bearings
    for bx in (-2.55, -0.38, 1.38, 4.08):
        _add_pillow_block(arch, bx, main_shaft_y, main_shaft_z, floor_y, along_z=False)
    for bx in (-2.04, -1.44):
        _add_pillow_block(arch, bx, saw_sub_y, main_shaft_z, floor_y, along_z=False)
    for bz in (-0.26, 0.06):
        _add_pillow_block(arch, saw_crank_x, saw_sub_y, bz, floor_y, along_z=True)
    for bx in (1.48, 2.68):
        _add_pillow_block(arch, bx, bel_sub_y, main_shaft_z, floor_y, along_z=False)
    for bx in (2.90, 3.92):
        _add_pillow_block(arch, bx, cam_sub_y, main_shaft_z, floor_y, along_z=False)

    # Saw Guide Posts, Log Carriage Rails, Sawdust Heap, Stacked Planks & Spare Logs (`log_endgrain_rings`)
    for gx in (-1.45, -0.63):
        arch.add_box(gx, floor_y + 1.72, saw_blade_z, 0.11, 3.44, 0.14, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    for rx in (-1.31, -0.77):
        arch.add_box(rx, log_rail_y - 0.055, 0.18, 0.095, 0.11, 4.12, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
        arch.add_box(rx, log_rail_y + 0.009, 0.18, 0.036, 0.018, 4.10, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    # Soft sculpted multi-lobe sawdust mound beneath saw blade (replaces flat yellow traffic-cone)
    arch.add_sculpted_ellipsoid(saw_log_x, floor_y + 0.055, saw_blade_z, 0.46, 0.135, 0.42, 5, 10, "warm_bamboo", vcol=(0.90, 0.0, 0.0, 0.0))
    arch.add_sculpted_ellipsoid(saw_log_x + 0.14, floor_y + 0.035, saw_blade_z + 0.12, 0.30, 0.085, 0.26, 4, 8, "sandstone_linen", vcol=(0.92, 0.0, 0.0, 0.0))
    arch.add_sculpted_ellipsoid(saw_log_x - 0.16, floor_y + 0.040, saw_blade_z - 0.10, 0.28, 0.092, 0.25, 4, 8, "palm_thatch", vcol=(0.86, 0.0, 0.0, 0.0))
    arch.add_sculpted_ellipsoid(saw_log_x + 0.02, floor_y + 0.135, saw_blade_z - 0.02, 0.18, 0.068, 0.17, 4, 8, "sandstone_linen", vcol=(0.96, 0.0, 0.0, 0.0))
    arch.add_box(0.50, floor_y + 0.16, 1.28, 0.68, 0.30, 1.65, "sandstone_linen", vcol=(0.90, 0.0, 0.0, 0.0))

    # Bellows Trestle, Y-Tuyere Manifold & Stone/Brick Coal Hearth + Chimney (`y = 6.32m`)
    arch.add_box(bellows_gear_x, 0.65, -1.54, 1.24, 0.07, 0.10, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    arch.add_box(bellows_gear_x, 0.65, -0.74, 1.24, 0.07, 0.10, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    for bx in (bellows_left_x, bellows_right_x):
        arch.add_box(bx, 0.69, -1.14, 0.50, 0.055, 0.88, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
        arch.add_tube_along_polyline([(bx, 0.78, -1.58), (0.5 * (bx + 2.62), 0.83, -1.66), (2.74, 0.88, hearth_z)], 0.044, 0.036, 8, "forged_charcoal_iron", vcol=(0.84, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    arch.add_frustum_box((hearth_x, floor_y, hearth_z), (1.66, 1.48), (1.48, 1.32), 0.72, "coursed_quarry_riprap", is_tile=True, repeat_m=1.5, vcol=(0.78, 0.0, 0.0, 0.0))
    arch.add_box(hearth_x, 1.54, hearth_z - 0.52, 1.38, 1.16, 0.24, "hearth_brick", vcol=(0.84, 0.0, 0.0, 0.0))
    arch.add_frustum_box((hearth_x, 1.88, hearth_z - 0.08), (1.46, 1.32), (0.76, 0.72), 0.88, "hearth_brick", cap_top=False, vcol=(0.84, 0.0, 0.0, 0.0))
    arch.add_frustum_box((hearth_x, 2.74, hearth_z - 0.10), (0.76, 0.72), (0.56, 0.54), 3.48, "coursed_quarry_riprap", is_tile=True, repeat_m=1.5, vcol=(0.82, 0.0, 0.0, 0.0))
    arch.add_box(hearth_x, 6.28, hearth_z - 0.10, 0.68, 0.14, 0.66, "soot_charcoal", vcol=(0.72, 0.0, 0.0, 0.0))

    # Trip-Hammer Stanchions, Horned Forged-Iron Anvil, Quench Barrel & Workbench
    for sx in (-0.20, 0.20):
        arch.add_box(hammer_x + sx, floor_y + 0.63, hammer_pivot_z, 0.12, 1.26, 0.26, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    arch.add_tube_along_polyline([(hammer_x - 0.29, hammer_pivot_y, hammer_pivot_z), (hammer_x + 0.29, hammer_pivot_y, hammer_pivot_z)], 0.048, 0.048, 8, "forged_charcoal_iron", vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    arch.add_cylinder_y(hammer_x, floor_y, floor_y + 0.46, anvil_z, 0.33, 0.29, 10, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0))
    arch.add_box(hammer_x, 0.73, anvil_z, 0.42, 0.06, 0.28, "forged_charcoal_iron", vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    arch.add_box(hammer_x, 0.80, anvil_z, 0.32, 0.10, 0.19, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    arch.add_box(hammer_x + 0.03, 0.87, anvil_z, 0.48, 0.07, 0.22, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    arch.add_tube_along_polyline([(hammer_x - 0.19, 0.865, anvil_z), (hammer_x - 0.48, 0.865, anvil_z)], 0.088, 0.016, 8, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    # Hooped Quench Barrel (x = 4.46, z = 0.56) + Blacksmith Workbench
    arch.add_hollow_cylinder_y(4.46, floor_y, floor_y + 0.72, 0.56, 0.24, 0.30, 12, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    arch.add_cylinder_y(4.46, floor_y + 0.02, floor_y + 0.64, 0.56, 0.25, 0.25, 10, "jade_water", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    arch.add_box(4.96, floor_y + 0.78, 0.45, 0.66, 0.07, 2.08, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))

    # --- 2. Articulated Mechanical & Cutaway Child Nodes ---
    # SluiceGateLeaf & SluiceHandwheel
    sluice_leaf = MeshPart()
    sluice_leaf.add_box(0.0, 0.0, 0.0, 0.74, 0.68, 0.065, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    sluice_leaf.add_box(0.0, 0.56, 0.02, 0.055, 0.98, 0.048, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    handwheel = MeshPart()
    handwheel.add_hollow_cylinder_x(-0.02, 0.02, 0.0, 0.0, 0.19, 0.23, 12, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    handwheel.add_box(0.0, 0.0, 0.0, 0.03, 0.42, 0.028, "forged_charcoal_iron", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    handwheel.add_box(0.0, 0.0, 0.0, 0.03, 0.028, 0.42, "forged_charcoal_iron", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    # Multi-tone rippling FlumeWaterSheet & aerated FlumePourJet (`uv1.y = 0.25`)
    flume_water = MeshPart()
    flume_water.add_oriented_box((0.0, 0.08, 0.0), (0.58, 0.14, 2.82), "scenic_bridge_teal", quat=flume_quat, vcol=(0.84, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    flume_water.add_oriented_box((-0.07, 0.155, -0.08), (0.28, 0.055, 2.74), "jade_water", quat=flume_quat, vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    flume_water.add_oriented_box((0.11, 0.148, 0.06), (0.22, 0.048, 2.66), "jade_water", quat=flume_quat, vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    for rx_f, rz_f, rlen_f in ((-0.12, -0.82, 0.72), (0.08, -0.18, 0.85), (-0.04, 0.56, 0.92), (0.10, 1.05, 0.62)):
        flume_water.add_oriented_box((rx_f, 0.19, rz_f), (0.14, 0.022, rlen_f), "water_foam", quat=flume_quat, vcol=(0.97, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))

    pour_jet = MeshPart()
    pour_jet.add_tube_along_polyline(
        [(wheel_center_x, 3.80, -0.74), (wheel_center_x, 3.75, -0.44), (wheel_center_x, 3.62, -0.16), (wheel_center_x, 3.42, 0.08)],
        0.22,
        0.18,
        8,
        "jade_water",
        vcol=(0.96, 0.0, 0.0, 0.0),
        uv1=(0.0, 0.25),
    )
    pour_jet.add_tube_along_polyline(
        [(wheel_center_x, main_shaft_y + 1.42, main_shaft_z + 0.62), (wheel_center_x, main_shaft_y + 0.65, main_shaft_z + 1.56), (wheel_center_x, main_shaft_y - 0.35, main_shaft_z + 1.62), (wheel_center_x, -0.42, main_shaft_z + 1.18)],
        0.20,
        0.26,
        7,
        "water_foam",
        vcol=(0.98, 0.0, 0.0, 0.0),
        uv1=(0.0, 0.25),
    )

    # MillWheelRotor (`uv1.y = 0.25` wet wheel!)
    wheel = MeshPart()
    hw = wheel_width_m * 0.5
    in_r = wheel_radius_m - 0.32
    wheel.add_tube_along_polyline([(-hw - 0.08, 0.0, 0.0), (hw + 0.08, 0.0, 0.0)], 0.23, 0.23, 10, "dark_teak_timber", vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.25), cap_ends=True)
    for sx in (-hw, hw - 0.06):
        wheel.add_hollow_cylinder_x(sx, sx + 0.06, 0.0, 0.0, in_r, wheel_radius_m, 20, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    wheel.add_hollow_cylinder_x(-hw + 0.05, hw - 0.05, 0.0, 0.0, in_r - 0.03, in_r + 0.01, 20, "dark_teak_timber", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    for spoke_x in (-hw + 0.03, hw - 0.03):
        for s in range(4):
            wheel.add_oriented_box((spoke_x, 0.0, 0.0), (0.055, wheel_radius_m * 1.92, 0.088), "warm_bamboo", quat=_quat_from_euler_xyz(s * 45.0, 0.0, 0.0), vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
    for i in range(20):
        psi = i * 18.0
        pr = math.radians(psi)
        cp, sp = math.cos(pr), math.sin(pr)
        r_sole = in_r + 0.13
        wheel.add_oriented_box((0.0, r_sole * cp, r_sole * sp), (wheel_width_m - 0.12, 0.25, 0.036), "dark_teak_timber", quat=_quat_from_euler_xyz(psi + 32.0, 0.0, 0.0), vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))
        r_lip = wheel_radius_m - 0.05
        wheel.add_oriented_box((0.0, r_lip * cp, r_lip * sp), (wheel_width_m - 0.12, 0.14, 0.032), "sandstone_linen", quat=_quat_from_euler_xyz(psi - 14.0, 0.0, 0.0), vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.25))

    # MainDriveShaft + child DriveGear
    main_shaft = MeshPart()
    main_shaft.add_tube_along_polyline([(-4.52, 0.0, 0.0), (4.16, 0.0, 0.0)], 0.092, 0.092, 10, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0), cap_ends=True)
    _add_wooden_peg_gear(main_shaft, bellows_gear_x, drive_teeth, gear_mod, 0.14, include_crown_pegs=False)
    _add_wooden_peg_gear(main_shaft, cam_gear_x, drive_teeth, gear_mod, 0.15, include_crown_pegs=False)

    drive_gear = MeshPart()
    _add_wooden_peg_gear(drive_gear, 0.0, drive_teeth, gear_mod, 0.15, include_crown_pegs=True)

    # SawPinionCountershaft, SawZCrankWheel, SawPitmanRod, SawFrameSash, SawLogCarriage, SawRatchetWheel, SawFeedPawl
    saw_pinion = MeshPart()
    saw_pinion.add_tube_along_polyline([(-0.24, 0.0, 0.0), (0.42, 0.0, 0.0)], 0.058, 0.058, 8, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
    _add_wooden_peg_gear(saw_pinion, 0.0, saw_pinion_teeth, gear_mod, 0.14)
    saw_pinion.add_tube_along_polyline([(0.32, 0.0, 0.0), (0.41, 0.0, 0.0)], 0.21, 0.13, 12, "warm_bamboo", vcol=(0.90, 0.0, 0.0, 0.0))

    saw_crank = MeshPart()
    saw_crank.add_tube_along_polyline([(0.0, 0.0, -0.58), (0.0, 0.0, -0.02)], 0.056, 0.056, 8, "forged_charcoal_iron", vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    saw_crank.add_tube_along_polyline([(0.0, 0.0, -0.065), (0.0, 0.0, -0.015)], saw_crank_r + 0.065, saw_crank_r + 0.065, 16, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    saw_crank.add_tube_along_polyline([(0.0, saw_crank_r, -0.02), (0.0, saw_crank_r, 0.05)], 0.034, 0.034, 8, "forged_charcoal_iron", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    saw_pitman = MeshPart()
    saw_pitman.add_box(0.0, 0.0, 0.0, 0.054, saw_rod_len, 0.040, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
    for ey in (-saw_rod_len * 0.5, saw_rod_len * 0.5):
        saw_pitman.add_tube_along_polyline([(0.0, ey, -0.03), (0.0, ey, 0.03)], 0.048, 0.048, 8, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    saw_frame = MeshPart()
    sash_h = 1.18
    saw_frame.add_box(-1.14, 0.0, 0.0, 1.06, 0.078, 0.088, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
    saw_frame.add_box(saw_log_x, -sash_h, 0.0, 0.76, 0.078, 0.088, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
    for sx_f in (-1.39, -0.69):
        saw_frame.add_box(sx_f, -sash_h * 0.5, 0.0, 0.064, sash_h, 0.072, "warm_bamboo", vcol=(0.86, 0.0, 0.0, 0.0))
    saw_frame.add_box(saw_log_x, -sash_h * 0.5, -0.01, 0.016, sash_h - 0.08, 0.096, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    # SawLogCarriage with `log_endgrain_rings` end-caps
    log_car = MeshPart()
    for bz in (-0.82, 0.0, 0.82):
        log_car.add_box(0.0, 0.09, bz, 0.68, 0.08, 0.12, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
    log_len, log_r, log_y = 2.08, 0.23, 0.35
    log_car.add_tube_along_polyline([(0.0, log_y, -log_len * 0.5), (0.0, log_y, log_len * 0.5)], log_r * 1.03, log_r, 14, "weathered_pole_bark", vcol=(0.84, 0.0, 0.0, 0.0))
    log_car.add_box(0.0, log_y + log_r - 0.015, 0.0, 0.24, 0.04, log_len - 0.02, "sandstone_linen", vcol=(0.92, 0.0, 0.0, 0.0))
    # Concentric growth-ring end-grain caps (`log_endgrain_rings`)
    u0_eg, v0_eg, u1_eg, v1_eg = TILE_UV_RECTS["log_endgrain_rings"]
    log_car.add_uv_rect_quad((-log_r, log_y - log_r, log_len * 0.5 + 0.01), (log_r, log_y - log_r, log_len * 0.5 + 0.01), (log_r, log_y + log_r, log_len * 0.5 + 0.01), (-log_r, log_y + log_r, log_len * 0.5 + 0.01), u0_eg, v0_eg, u1_eg, v1_eg, vcol=(0.94, 0.0, 0.0, 0.0))
    log_car.add_uv_rect_quad((log_r, log_y - log_r, -log_len * 0.5 - 0.01), (-log_r, log_y - log_r, -log_len * 0.5 - 0.01), (-log_r, log_y + log_r, -log_len * 0.5 - 0.01), (log_r, log_y + log_r, -log_len * 0.5 - 0.01), u0_eg, v0_eg, u1_eg, v1_eg, vcol=(0.94, 0.0, 0.0, 0.0))

    ratchet = MeshPart()
    ratchet.add_hollow_cylinder_x(-0.02, 0.02, 0.0, 0.0, 0.065, 0.135, 16, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    ratchet.add_box(0.0, 0.0, 0.0, 0.032, 0.24, 0.032, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    pawl = MeshPart()
    pawl.add_oriented_box((0.0, -0.085, 0.075), (0.030, 0.034, 0.26), "forged_charcoal_iron", quat=_quat_from_euler_xyz(46.0, 0.0, 0.0), vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    # BellowsSubShaft, Left/Right Leaves, Left/Right PitmanRods, Left/Right Accordions
    bel_shaft = MeshPart()
    bel_shaft.add_tube_along_polyline([(-0.64, 0.0, 0.0), (0.64, 0.0, 0.0)], 0.058, 0.058, 8, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
    _add_wooden_peg_gear(bel_shaft, 0.0, bellows_gear_teeth, gear_mod, 0.14)
    bel_shaft.add_box(bellows_left_x - bellows_gear_x, -bellows_crank_r * 0.5, 0.0, 0.048, bellows_crank_r + 0.07, 0.072, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    bel_shaft.add_box(bellows_right_x - bellows_gear_x, bellows_crank_r * 0.5, 0.0, 0.048, bellows_crank_r + 0.07, 0.072, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    def _build_bellows_leaf() -> Any:
        bl = MeshPart()
        bl.add_box(0.0, 0.024, 0.43, 0.49, 0.052, 0.88, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
        bl.add_box(0.0, 0.055, 0.82, 0.088, 0.075, 0.088, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        return bl

    def _build_bellows_accordion() -> Any:
        ba = MeshPart()
        for r in range(6):
            inset = 0.0 if r % 2 == 0 else 0.034
            ba.add_box(0.0, 0.028 + r * 0.048, 0.0, 0.45 - inset, 0.045, 0.80 - inset, "oiled_leather", vcol=(0.82 if r % 2 == 0 else 0.68, 0.0, 0.0, 0.0))
        return ba

    def _build_bellows_pitman() -> Any:
        bp = MeshPart()
        bp.add_box(0.0, 0.0, 0.0, 0.044, 0.92, 0.042, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
        for ey in (-0.46, 0.46):
            bp.add_box(0.0, ey, 0.0, 0.068, 0.10, 0.068, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        return bp

    # ForgeCamShaft + TripHammerHelve (`uv1.y = 0.50`) + HearthEmberCore (`a = 0.99`) + HotIronBillet (`a = 0.99`)
    cam_shaft = MeshPart()
    cam_shaft.add_tube_along_polyline([(-0.24, 0.0, 0.0), (0.82, 0.0, 0.0)], 0.068, 0.068, 9, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
    _add_wooden_peg_gear(cam_shaft, 0.0, cam_gear_teeth, gear_mod, 0.15)
    drum_x = hammer_x - cam_gear_x  # +0.43m
    cam_shaft.add_tube_along_polyline([(drum_x - 0.17, 0.0, 0.0), (drum_x + 0.17, 0.0, 0.0)], 0.168, 0.168, 12, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))
    for w in range(4):
        w_deg = 68.0 + w * 90.0
        wr = math.radians(w_deg)
        cam_shaft.add_oriented_box((drum_x, 0.26 * math.cos(wr), 0.26 * math.sin(wr)), (0.14, 0.30, 0.088), "forged_charcoal_iron", quat=_quat_from_euler_xyz(w_deg + 12.0, 0.0, 0.0), vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    hammer = MeshPart()
    head_z = anvil_z - hammer_pivot_z  # +1.60m
    hammer.add_box(0.0, 0.0, 0.82, 0.18, 0.19, 2.04, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for bz_h in (0.12, 0.58, 1.08, 1.48):
        hammer.add_box(0.0, 0.0, bz_h, 0.20, 0.21, 0.055, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    hammer.add_box(0.0, -0.11, head_z, 0.25, 0.42, 0.26, "forged_charcoal_iron", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    embers = MeshPart()
    embers.add_tile_box(0.0, 0.08, 0.0, 0.72, 0.18, 0.62, "ember_glow_core", repeat_m=0.8, vcol=(1.0, 0.0, 0.0, 0.99))

    billet = MeshPart()
    billet.add_tile_box(0.0, 0.0, 0.0, 0.28, 0.045, 0.092, "ember_glow_core", repeat_m=0.5, vcol=(1.0, 0.0, 0.0, 0.99))

    # Cutaway Children
    cut_roof = MeshPart()
    _add_curved_roof_slab(cut_roof, -4.33, 4.33, 0.0, 3.25, 0.0, -2.32, 0.10, "yin_yang_terracotta", is_tile=True, repeat_m=2.0, vcol=(0.92, 0.0, 0.0, 0.0))
    for px_r in post_xs:
        _add_strut(cut_roof, (px_r - 1.46, -0.05, 0.0), (px_r - 1.46, -2.35, 3.20), 0.09, "warm_bamboo", vcol=(0.86, 0.0, 0.0, 0.0))

    shutter_w = MeshPart()
    shutter_w.add_box(0.98, 0.0, 0.0, 1.96, 2.48, 0.065, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))
    shutter_e = MeshPart()
    shutter_e.add_box(1.02, -1.24, 0.0, 2.02, 2.48, 0.065, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0))

    front_posts_fade = MeshPart()
    for lx_p in (-1.02, 1.02):
        front_posts_fade.add_cylinder_y(lx_p, -3.30, -0.08, 0.0, 0.115, 0.105, 8, "dark_teak_timber", vcol=(0.84, 0.0, 0.0, 0.0))

    root = GlbNodeSpec(
        name="TayWatermillForgeRoot",
        mesh=arch,
        children=[
            GlbNodeSpec(name="SluiceGateLeaf", translation=(wheel_center_x, sluice_base_y + 0.527, sluice_z), mesh=sluice_leaf),
            GlbNodeSpec(name="SluiceHandwheel", translation=(wheel_center_x + 0.52, sluice_base_y + 1.08, sluice_z + 0.06), mesh=handwheel),
            GlbNodeSpec(name="FlumeWaterSheet", translation=(wheel_center_x, 3.92, -2.14), mesh=flume_water),
            GlbNodeSpec(name="FlumePourJet", translation=(0.0, 0.0, 0.0), mesh=pour_jet),
            GlbNodeSpec(name="MillWheelRotor", translation=(wheel_center_x, main_shaft_y, main_shaft_z), mesh=wheel),
            GlbNodeSpec(
                name="MainDriveShaft",
                translation=(0.0, main_shaft_y, main_shaft_z),
                mesh=main_shaft,
                children=[GlbNodeSpec(name="DriveGear", translation=(saw_gear_x, 0.0, 0.0), mesh=drive_gear)],
            ),
            GlbNodeSpec(name="SawPinionCountershaft", translation=(saw_gear_x, saw_sub_y, main_shaft_z), mesh=saw_pinion),
            GlbNodeSpec(name="SawZCrankWheel", translation=(saw_crank_x, saw_sub_y, saw_crank_z), mesh=saw_crank),
            GlbNodeSpec(name="SawPitmanRod", translation=(saw_crank_x, saw_sub_y + saw_crank_r + saw_rod_len * 0.5, saw_crank_z), mesh=saw_pitman),
            GlbNodeSpec(name="SawFrameSash", translation=(0.0, saw_sub_y + saw_crank_r + saw_rod_len, saw_blade_z), mesh=saw_frame),
            GlbNodeSpec(name="SawLogCarriage", translation=(saw_log_x, log_rail_y, -0.64), mesh=log_car),
            GlbNodeSpec(name="SawRatchetWheel", translation=(-0.54, 0.88, saw_blade_z), mesh=ratchet),
            GlbNodeSpec(name="SawFeedPawl", translation=(-0.54, 1.18, saw_blade_z - 0.14), mesh=pawl),
            GlbNodeSpec(name="BellowsSubShaft", translation=(bellows_gear_x, bel_sub_y, main_shaft_z), mesh=bel_shaft),
            GlbNodeSpec(name="BellowsLeftLeaf", translation=(bellows_left_x, bellows_hinge_y, bellows_hinge_z), mesh=_build_bellows_leaf()),
            GlbNodeSpec(name="BellowsRightLeaf", translation=(bellows_right_x, bellows_hinge_y, bellows_hinge_z), mesh=_build_bellows_leaf()),
            GlbNodeSpec(name="BellowsLeftPitmanRod", translation=(bellows_left_x, 1.04, -0.66), mesh=_build_bellows_pitman()),
            GlbNodeSpec(name="BellowsRightPitmanRod", translation=(bellows_right_x, 1.12, -0.66), mesh=_build_bellows_pitman()),
            GlbNodeSpec(name="BellowsLeftAccordion", translation=(bellows_left_x, 0.70, -1.14), mesh=_build_bellows_accordion()),
            GlbNodeSpec(name="BellowsRightAccordion", translation=(bellows_right_x, 0.70, -1.14), mesh=_build_bellows_accordion()),
            GlbNodeSpec(name="ForgeCamShaft", translation=(cam_gear_x, cam_sub_y, main_shaft_z), mesh=cam_shaft),
            GlbNodeSpec(name="TripHammerHelve", translation=(hammer_x, hammer_pivot_y, hammer_pivot_z), mesh=hammer),
            GlbNodeSpec(name="HearthEmberCore", translation=(hearth_x, 0.96, hearth_z), mesh=embers),
            GlbNodeSpec(name="HotIronBillet", translation=(hammer_x, 0.925, anvil_z), mesh=billet),
            GlbNodeSpec(name="Cutaway_RoofFrontFlap", translation=(1.46, ridge_y, ridge_z), mesh=cut_roof),
            GlbNodeSpec(name="Cutaway_ShutterWest", translation=(-2.55, 2.04, 2.52), mesh=shutter_w),
            GlbNodeSpec(name="Cutaway_ShutterEast", translation=(-0.52, 3.56, 2.52), mesh=shutter_e),
            GlbNodeSpec(name="Cutaway_FrontPostsFade", translation=(0.50, 3.68, 2.52), mesh=front_posts_fade),
            GlbNodeSpec(name="BlacksmithStandSocket", translation=(3.55, 0.24, 1.22)),
        ],
    )
    return ("tay_watermill_forge.glb", "docs/na_hang_ghibli_refs/tay_dao_cultural_props", [root])


# =============================================================================
# 4. 4-Bay Spillway Headworks (`spillway_headworks_4bay.glb`)
# =============================================================================

def _build_spillway_headworks_4bay(
    MeshPart: Any,
    GlbNodeSpec: Any,
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
    SIGNBOARD_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> tuple[str, str, list[Any]]:
    # Local (0, 0, 0) at spillway weir crest (`y = 0` = 89.5m weir crest, deck at `y = +7.0m`, skirt down to `y = -13.5m`)
    bay_pitch = 18.6
    bay_centers_x = (-27.9, -9.3, 9.3, 27.9)
    pier_centers_x = (-38.7, -18.6, 0.0, 18.6, 38.7)  # total span 84.0m [-42.0 .. +42.0]
    skirt_bot_y = -13.5
    deck_top_y = 7.0
    bridge_soffit_y = 5.35

    headworks = MeshPart()

    # 1. Weir Crest Massif & Ogee Chute Substructure plunging to y = -13.5m
    # Upstream approach floor (-12 .. -6) -> ogee crest at z = 0, y = 0 -> steep glacis down to y = -13.5 at z = +28
    chute_w = 70.8  # [-35.4 .. +35.4]
    headworks.add_box(0.0, 0.5 * (-5.5 + skirt_bot_y), -8.0, chute_w, -5.5 - skirt_bot_y, 8.0, "weathered_concrete", vcol=(0.76, 0.0, 0.0, 0.0))
    # Ogee crest rollover block (z = -4 .. +4, top at y = 0.0)
    headworks.add_frustum_box((0.0, skirt_bot_y, 0.0), (chute_w, 12.0), (chute_w, 6.4), 13.5, "weathered_concrete", vcol=(0.86, 0.0, 0.0, 0.0))
    # Inclined glacis chute steps (z = +3.2 .. +26.0, descending y = -0.5 .. -12.0)
    for st in range(5):
        z_c = 5.5 + st * 4.5
        y_top_c = -0.8 - st * 2.2
        h_c = max(0.8, y_top_c - skirt_bot_y)
        headworks.add_box(0.0, skirt_bot_y + h_c * 0.5, z_c, chute_w, h_c, 4.8, "weathered_concrete", vcol=(0.84, 0.0, 0.0, 0.0))

    # 2. 5 Semicircular-Cutwater Battered Spillway Piers with warm waterline moss & damp concrete stain weathering
    for idx, px in enumerate(pier_centers_x):
        pw = 6.6 if (idx == 0 or idx == 4) else 3.6
        # Main concrete pier wall (z = -12.5 .. +13.5, y = -13.5 .. +5.35)
        headworks.add_box(px, 0.5 * (bridge_soffit_y + skirt_bot_y), 0.5, pw, bridge_soffit_y - skirt_bot_y, 26.0, "weathered_concrete", vcol=(0.86, 0.0, 0.0, 0.0))
        # Stepped downstream pier tail along chute (z = +13.5 .. +27.0)
        headworks.add_frustum_box((px, skirt_bot_y, 20.0), (pw + 0.3, 13.5), (pw, 10.5), 11.5, "weathered_concrete", vcol=(0.80, 0.0, 0.0, 0.0))
        # Rounded semicircular upstream cutwater nose at z = -12.5m
        headworks.add_cylinder_y(px, skirt_bot_y, bridge_soffit_y, -12.5, pw * 0.54, pw * 0.50, 14, "karst_limestone", vcol=(0.86, 0.0, 0.0, 0.0))
        # Multi-band waterline moss & warm damp ochre-mineral stain collar around piers & cutwater noses
        headworks.add_box(px, -4.6, 0.5, pw + 0.22, 1.9, 26.25, "river_moss_collar", vcol=(0.68, 0.0, 0.0, 0.0))
        headworks.add_box(px, -2.95, 0.5, pw + 0.16, 1.45, 26.18, "mossy_cobble_ochre", vcol=(0.76, 0.0, 0.0, 0.0))
        headworks.add_cylinder_y(px, -5.6, -3.5, -12.5, pw * 0.555, pw * 0.545, 14, "river_moss_collar", vcol=(0.68, 0.0, 0.0, 0.0))
        headworks.add_cylinder_y(px, -3.5, -2.0, -12.5, pw * 0.542, pw * 0.530, 14, "mossy_cobble_ochre", vcol=(0.76, 0.0, 0.0, 0.0))
        # Vertical weathered stain pilaster ribs & top cap coping on pier flanks
        headworks.add_box(px, 4.98, 0.5, pw + 0.32, 0.52, 26.4, "mossy_cobble_ochre", vcol=(0.84, 0.0, 0.0, 0.0))
        for vz_r in (-6.5, 1.5, 9.5):
            headworks.add_box(px, -0.5, vz_r, pw + 0.18, 9.5, 1.15, "mossy_cobble_ochre", vcol=(0.78, 0.0, 0.0, 0.0))

    # 3. 4 Intermediate Splitter Piers + 8 Deep-Sluice Portals (`sluice_dark_void`)
    splitter_w = 2.2
    portal_w = 5.4
    sluice_z = 22.0
    sluice_floor_y = -11.8
    sluice_h = 6.4
    for bay_x in bay_centers_x:
        # Splitter pier dividing the 15.0m bay into 2 deep-sluice portals
        headworks.add_box(bay_x, 0.5 * (sluice_floor_y + sluice_h + 2.0 + skirt_bot_y), sluice_z - 1.5, splitter_w, (sluice_floor_y + sluice_h + 2.0) - skirt_bot_y, 9.5, "karst_limestone", vcol=(0.82, 0.0, 0.0, 0.0))
        # Concrete breastwall lintel spanning bay above the 2 portals
        headworks.add_box(bay_x, sluice_floor_y + sluice_h + 1.4, sluice_z - 1.0, 15.0, 2.8, 6.2, "weathered_concrete", vcol=(0.86, 0.0, 0.0, 0.0))
        # 2 recessed dark hydraulic sluice portals (`sluice_dark_void`)
        for side in (-1.0, 1.0):
            px_s = bay_x + side * (splitter_w * 0.5 + 3.2)
            headworks.add_tile_box(px_s, sluice_floor_y + sluice_h * 0.5, sluice_z - 1.6, portal_w, sluice_h, 3.6, "sluice_dark_void", repeat_m=4.0, vcol=(0.55, 0.0, 0.0, 0.0))
        # Stationary trunnion anchor corbels & pillow bearings on pier cheeks at (bay_x ± 7.42, 4.2, 9.8)
        for side in (-1.0, 1.0):
            headworks.add_box(bay_x + side * 7.42, 4.2, 9.85, 0.95, 2.6, 3.0, "karst_limestone", vcol=(0.84, 0.0, 0.0, 0.0))
            headworks.add_box(bay_x + side * 7.20, 4.4, 9.60, 0.62, 1.8, 1.8, "oxide_steel", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))

    # 4. T-Girder Hoist Bridge (`y = +7.0m`), Parapets, Guardrails, Crane Rails & Streetlamps
    bridge_span_x = 84.0
    headworks.add_box(0.0, deck_top_y - 0.65, 0.0, bridge_span_x, 1.30, 13.6, "weathered_concrete", vcol=(0.92, 0.0, 0.0, 0.0))
    for gz in (-4.6, -1.6, 1.6, 4.6):
        headworks.add_box(0.0, deck_top_y - 1.65, gz, bridge_span_x - 1.0, 1.10, 0.72, "karst_limestone", vcol=(0.84, 0.0, 0.0, 0.0))
    # Upstream concrete wave-deflector parapet & downstream pedestrian sidewalk + W-beam guardrails
    headworks.add_box(0.0, deck_top_y + 0.64, -6.1, bridge_span_x, 1.28, 0.55, "karst_limestone", vcol=(0.90, 0.0, 0.0, 0.0))
    headworks.add_box(0.0, deck_top_y + 0.14, 5.4, bridge_span_x, 0.28, 1.6, "weathered_concrete", vcol=(0.92, 0.0, 0.0, 0.0))
    for rz_c in (-4.8, 4.8):
        headworks.add_box(0.0, deck_top_y + 0.12, rz_c, bridge_span_x - 2.0, 0.22, 0.24, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for ry_g in (0.52, 0.88):
        headworks.add_box(0.0, deck_top_y + ry_g, 5.1, bridge_span_x - 1.0, 0.16, 0.12, "oxide_steel", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for lx in (-34.0, -14.0, 6.0, 26.0):
        headworks.add_cylinder_y(lx, deck_top_y, deck_top_y + 7.2, 5.4, 0.20, 0.09, 8, "oxide_steel", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        headworks.add_box(lx, deck_top_y + 7.4, 4.5, 0.22, 0.18, 1.8, "oxide_steel", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        headworks.add_sculpted_ellipsoid(lx, deck_top_y + 7.35, 3.6, 0.36, 0.18, 0.24, 3, 6, "lantern_amber", vcol=(1.0, 0.0, 0.0, 0.92))

    # 5. Yellow A-Frame Gantry Crane with Oxide-Red Hoist Cabin (`SpillwayGantryCrane`)
    gantry = MeshPart()
    g_w, g_z, g_h = 13.2, 9.6, 14.2
    cabin_y = g_h * 0.72
    cabin_h = g_h * 0.28
    for sx in (-1.0, 1.0):
        for sz in (-1.0, 1.0):
            gantry.add_box(sx * g_w * 0.5, 0.32, sz * g_z * 0.5, 2.4, 0.64, 1.1, "forged_charcoal_iron", vcol=(0.86, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
            _add_strut(gantry, (sx * g_w * 0.5, 0.6, sz * g_z * 0.5), (sx * g_w * 0.37, cabin_y, sz * g_z * 0.36), 0.60, "industrial_ochre", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        for lvl in (0.36, 0.68):
            ty = cabin_y * lvl
            tx = sx * (g_w * 0.5 * (1.0 - 0.26 * lvl))
            tz = g_z * (1.0 - 0.28 * lvl)
            gantry.add_box(tx, ty, 0.0, 0.44, 0.44, tz, "industrial_ochre", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for sz in (-1.0, 1.0):
        gantry.add_box(0.0, cabin_y + 0.35, sz * g_z * 0.36, g_w + 2.4, 0.95, 0.75, "industrial_ochre", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    gantry.add_box(0.0, cabin_y + 0.82, 0.3, g_w + 1.8, 0.35, g_z * 0.86, "industrial_ochre", vcol=(0.94, 0.0, 0.0, 0.0))
    # Oxide-red hoist house cabin + illuminated operator windows (`COLOR_0.a = 0.90`)
    cab_w, cab_d = g_w * 0.82, g_z * 0.64
    gantry.add_box(0.0, cabin_y + 0.95 + cabin_h * 0.5, 0.0, cab_w, cabin_h, cab_d, "dao_crimson_trim", vcol=(0.94, 0.0, 0.0, 0.0))
    gantry.add_box(0.0, cabin_y + 0.95 + cabin_h + 0.14, 0.0, cab_w + 0.7, 0.28, cab_d + 0.7, "sandstone_linen", vcol=(0.96, 0.0, 0.0, 0.0))
    for wx in (-cab_w * 0.24, cab_w * 0.24):
        for wz in (-cab_d * 0.51, cab_d * 0.51):
            gantry.add_box(wx, cabin_y + 0.95 + cabin_h * 0.56, wz, cab_w * 0.22, cabin_h * 0.38, 0.12, "lantern_amber", vcol=(1.0, 0.0, 0.0, 0.90))
    for cx_c in (-cab_w * 0.32, cab_w * 0.32):
        gantry.add_cylinder_y(cx_c, 0.8, cabin_y, 0.8, 0.09, 0.09, 6, "forged_charcoal_iron", vcol=(0.88, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    gantry_node = GlbNodeSpec(name="SpillwayGantryCrane", translation=(9.3, deck_top_y + 0.12, 0.0), mesh=gantry)

    # 6. 4 Articulated Radial Tainter Gates (`RadialGate_0..3`) at `(bayCentersX[i], +4.4, +9.6)`
    # Curved ribbed oxide-red skinplates (`R = 9.25m` around local `(0,0,0)` curving upstream to `z = -9.25m`), V-strut arms & trunnion hubs!
    def _build_radial_gate_mesh() -> Any:
        gm = MeshPart()
        gate_r = 9.25
        gate_w = 14.7
        hw = gate_w * 0.5
        thick = 0.48
        # Arc spans bottom sill (y_world = +0.02 -> y_local = -4.38 -> sin(a) = -4.38/9.25 -> a = -0.493 rad)
        # up to crest top lip (a = +0.16 rad -> y_local = +1.47 -> y_world = +5.87m)
        a_bot = -0.493
        a_top = 0.160
        arc_segs = 12
        for i in range(arc_segs):
            a0 = a_bot + (a_top - a_bot) * (i / arc_segs)
            a1 = a_bot + (a_top - a_bot) * ((i + 1) / arc_segs)
            c0, s0 = math.cos(a0), math.sin(a0)
            c1, s1 = math.cos(a1), math.sin(a1)
            # Outer upstream face (-Z) at radius gate_r, inner downstream face at gate_r - thick
            z_o0, y_o0 = -c0 * gate_r, s0 * gate_r
            z_o1, y_o1 = -c1 * gate_r, s1 * gate_r
            z_i0, y_i0 = -c0 * (gate_r - thick), s0 * (gate_r - thick)
            z_i1, y_i1 = -c1 * (gate_r - thick), s1 * (gate_r - thick)

            # Upstream outer face (-Z): normal points (-cos a, sin a)
            gm.add_quad((-hw, y_o0, z_o0), (-hw, y_o1, z_o1), (hw, y_o1, z_o1), (hw, y_o0, z_o0), "dao_crimson_trim", vcol=(0.94, 0.0, 0.0, 0.0))
            # Downstream concave back face (+Z)
            gm.add_quad((hw, y_i0, z_i0), (hw, y_i1, z_i1), (-hw, y_i1, z_i1), (-hw, y_i0, z_i0), "terracotta_roof", vcol=(0.86, 0.0, 0.0, 0.0))
            # Side end cheeks (-X and +X)
            gm.add_quad((-hw, y_i0, z_i0), (-hw, y_i1, z_i1), (-hw, y_o1, z_o1), (-hw, y_o0, z_o0), "dao_crimson_trim", vcol=(0.88, 0.0, 0.0, 0.0))
            gm.add_quad((hw, y_o0, z_o0), (hw, y_o1, z_o1), (hw, y_i1, z_i1), (hw, y_i0, z_i0), "dao_crimson_trim", vcol=(0.88, 0.0, 0.0, 0.0))

        # 4 Horizontal stiffening girders + 5 vertical web ribs on concave downstream face
        for r_i in range(4):
            a = a_bot + 0.06 + (a_top - a_bot - 0.12) * (r_i / 3.0)
            quat = _quat_from_euler_xyz(-math.degrees(a), 0.0, 0.0)
            gm.add_oriented_box((0.0, math.sin(a) * (gate_r - 0.65), -math.cos(a) * (gate_r - 0.65)), (gate_w - 0.2, 0.36, 0.72), "dao_crimson_trim", quat=quat, vcol=(0.90, 0.0, 0.0, 0.0))
        for vx_f in (-0.44, -0.22, 0.0, 0.22, 0.44):
            vx = vx_f * gate_w
            for s_i in range(4):
                a_m = a_bot + (a_top - a_bot) * ((s_i + 0.5) / 4.0)
                quat = _quat_from_euler_xyz(-math.degrees(a_m), 0.0, 0.0)
                gm.add_oriented_box((vx, math.sin(a_m) * (gate_r - 0.68), -math.cos(a_m) * (gate_r - 0.68)), (0.24, 1.45, 0.54), "terracotta_roof", quat=quat, vcol=(0.88, 0.0, 0.0, 0.0))

        # Bottom sill seal
        gm.add_oriented_box((0.0, math.sin(a_bot) * (gate_r - 0.24), -math.cos(a_bot) * (gate_r - 0.24)), (gate_w - 0.08, 0.20, 0.38), "soot_charcoal", quat=_quat_from_euler_xyz(-math.degrees(a_bot), 0.0, 0.0), vcol=(0.72, 0.0, 0.0, 0.0))

        # Twin V-strut radial steel arms converging cleanly to left & right trunnion pin hubs (0, 0, 0)
        low_a, up_a = a_bot + 0.08, a_top - 0.08
        for side in (-1.0, 1.0):
            hub_x = side * (gate_w * 0.47)
            arm_x = side * (gate_w * 0.44)
            p_hub = (hub_x, 0.0, 0.0)
            p_low = (arm_x, math.sin(low_a) * (gate_r - 0.65), -math.cos(low_a) * (gate_r - 0.65))
            p_up = (arm_x, math.sin(up_a) * (gate_r - 0.65), -math.cos(up_a) * (gate_r - 0.65))
            _add_strut(gm, p_hub, p_low, 0.44, "dao_crimson_trim", vcol=(0.90, 0.0, 0.0, 0.0))
            _add_strut(gm, p_hub, p_up, 0.44, "dao_crimson_trim", vcol=(0.90, 0.0, 0.0, 0.0))
            mid_r = gate_r * 0.54
            _add_strut(
                gm,
                (side * gate_w * 0.455, math.sin(low_a) * mid_r, -math.cos(low_a) * mid_r),
                (side * gate_w * 0.455, math.sin(up_a) * mid_r, -math.cos(up_a) * mid_r),
                0.30,
                "dao_crimson_trim",
                vcol=(0.88, 0.0, 0.0, 0.0),
            )
            # Steel trunnion hub coaxial with X axis (`uv1.y = 0.50`)
            gm.add_tube_along_polyline([(hub_x - 0.55, 0.0, 0.0), (hub_x + 0.55, 0.0, 0.0)], 0.78, 0.78, 12, "forged_charcoal_iron", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50), cap_ends=True)

        return gm

    gate_children = [
        GlbNodeSpec(name=f"RadialGate_{i}", translation=(bx, 4.4, 9.6), mesh=_build_radial_gate_mesh())
        for i, bx in enumerate(bay_centers_x)
    ]

    root = GlbNodeSpec(
        name="SpillwayHeadworks4BayRoot",
        mesh=headworks,
        children=[gantry_node, *gate_children],
    )
    return ("spillway_headworks_4bay.glb", "docs/na_hang_ghibli_refs/cfrd_dam_spillway", [root])


def build_m2_hero_assets(
    MeshPart: Any | None = None,
    GlbNodeSpec: Any | None = None,
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]] | None = None,
    SIGNBOARD_UV_RECTS: dict[str, tuple[float, float, float, float]] | None = None,
) -> list[tuple[str, str, list[Any]]]:
    """Build and return the 4 articulated M2 Hero Landmark `(filename, ref_dir, roots)` tuples."""
    if MeshPart is None or GlbNodeSpec is None or TILE_UV_RECTS is None or SIGNBOARD_UV_RECTS is None:
        from tools.dcc_blender.generate_clean_glb_kit import (
            SIGNBOARD_UV_RECTS as _SIGNBOARD_UV_RECTS,
            TILE_UV_RECTS as _TILE_UV_RECTS,
            GlbNodeSpec as _GlbNodeSpec,
            MeshPart as _MeshPart,
        )

        MeshPart = MeshPart or _MeshPart
        GlbNodeSpec = GlbNodeSpec or _GlbNodeSpec
        TILE_UV_RECTS = TILE_UV_RECTS or _TILE_UV_RECTS
        SIGNBOARD_UV_RECTS = SIGNBOARD_UV_RECTS or _SIGNBOARD_UV_RECTS

    return [
        _build_evn_powerhouse_342mw(MeshPart, GlbNodeSpec, TILE_UV_RECTS, SIGNBOARD_UV_RECTS),
        _build_ruou_men_la_distillery(MeshPart, GlbNodeSpec, TILE_UV_RECTS, SIGNBOARD_UV_RECTS),
        _build_tay_watermill_forge(MeshPart, GlbNodeSpec, TILE_UV_RECTS, SIGNBOARD_UV_RECTS),
        _build_spillway_headworks_4bay(MeshPart, GlbNodeSpec, TILE_UV_RECTS, SIGNBOARD_UV_RECTS),
    ]
