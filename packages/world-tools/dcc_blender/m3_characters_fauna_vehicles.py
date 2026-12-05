#!/usr/bin/env python3
"""Modular Clean-Slate M3 Characters, Headgear/Props, Articulated Fauna & Wake-Free Watercraft/Scooter Builders.

Constructs and polishes the Stage 2A glTF 2.0 (`.glb`) asset suite exported via `generate_clean_glb_kit.py`:
  1. Villager & Modular Props:
     - `character_ghibli_villager_base.glb` (41 preserved nodes, y = 0.000m sole flush, tail wind sway, Kazuo Oga UVs)
     - `character_headgear_props_pack.glb` (12 local-origin headgear, backpack, and hand-socket modular props)
  2. Seven Low-Poly Smooth-Normal Articulated Fauna `.glb`s (all feet flush at y = 0.000m, COLOR_0.a = 0.0):
     - `fauna_water_buffalo.glb` (650-950 tris, swept horns, nose-ring, 4 leg pivots, HeadPivot, TailPivot, EgretPerchSocket)
     - `fauna_bac_ha_dog.glb` (400-650 tris, spiky fox-ears, curled TailPivot, HeadPivot, LegFL..LegBR)
     - `fauna_tonkin_monkey.glb` (420-680 tris, Voọc Mũi Hếch black/cream bib, pale upturned nose, peach mask, TailPivot, HeadPivot, ArmL/R, LegL/R)
     - `fauna_mountain_egret.glb` (320-520 tris, S-curved NeckPivot, slender beak, yellow-black legs, WingLeft, WingRight)
     - `fauna_river_swallow.glb` (160-280 tris, indigo-black forked TailFork, russet throat, WingLeft, WingRight)
     - `fauna_stream_duck.glb` (220-380 tris, plump hull on y = 0.000m waterline, HeadPivot, WingLeft, WingRight)
     - `fauna_papilio_butterfly.glb` (60-120 tris, emerald-gold wings hinged at (0,0,0) with COLOR_0.b = 0.65)
  3. Wake-Free Watercraft & Centered-Wheel Scooter (STRICTLY ZERO static wake geometry!):
     - `vehicle_mountain_scooter.glb` (600-950 tris, centered spoked WheelFront/WheelRear at x = 0.000m, SteeringFork, HeadlightCone a=0.94, RiderSeatSocket)
     - `boat_hao_nam_cruiser.glb` (850-1,300 tris, 18m stepped smooth hull y=0.000m waterline/-0.85m keel, brocade curtains, +Z sign_du_lich_na_hang, HelmWheel, PropellerShaft, FlagPivot)
     - `boat_wooden_sampan.glb` (450-750 tris, tapered planked hull, woven mui thuyền canopy, SternOarPivot, bow mooring ring, LanternSocket)
"""

from __future__ import annotations

import math
from typing import Any


def _norm3(x: float, y: float, z: float) -> tuple[float, float, float]:
    ln = math.sqrt(x * x + y * y + z * z)
    if ln < 1e-8:
        return (0.0, 1.0, 0.0)
    return (x / ln, y / ln, z / ln)


def _quat_from_euler_xyz(rx_deg: float, ry_deg: float, rz_deg: float) -> tuple[float, float, float, float]:
    """Unity-compatible intrinsic YXZ quaternion (x, y, z, w)."""
    hx, hy, hz = math.radians(rx_deg) * 0.5, math.radians(ry_deg) * 0.5, math.radians(rz_deg) * 0.5
    cx, sx = math.cos(hx), math.sin(hx)
    cy, sy = math.cos(hy), math.sin(hy)
    cz, sz = math.cos(hz), math.sin(hz)
    return (
        cy * sx * cz + sy * cx * sz,
        sy * cx * cz - cy * sx * sz,
        cy * cx * sz - sy * sx * cz,
        cy * cx * cz + sy * sx * sz,
    )


def _quat_from_two_vectors(
    v_from: tuple[float, float, float],
    v_to: tuple[float, float, float],
) -> tuple[float, float, float, float]:
    ax, ay, az = _norm3(*v_from)
    bx, by, bz = _norm3(*v_to)
    dot = ax * bx + ay * by + az * bz
    if dot > 0.999999:
        return (0.0, 0.0, 0.0, 1.0)
    if dot < -0.999999:
        ortho = (1.0, 0.0, 0.0) if abs(ax) < 0.9 else (0.0, 0.0, 1.0)
        cx, cy, cz = _norm3(
            ay * ortho[2] - az * ortho[1],
            az * ortho[0] - ax * ortho[2],
            ax * ortho[1] - ay * ortho[0],
        )
        return (cx, cy, cz, 0.0)
    cx = ay * bz - az * by
    cy = az * bx - ax * bz
    cz = ax * by - ay * bx
    w = 1.0 + dot
    nl = max(1e-8, math.sqrt(cx * cx + cy * cy + cz * cz + w * w))
    return (cx / nl, cy / nl, cz / nl, w / nl)


def _rot_vec_q(v: tuple[float, float, float], q: tuple[float, float, float, float]) -> tuple[float, float, float]:
    qx, qy, qz, qw = q
    vx, vy, vz = v
    tx = 2.0 * (qy * vz - qz * vy)
    ty = 2.0 * (qz * vx - qx * vz)
    tz = 2.0 * (qx * vy - qy * vx)
    return (
        vx + qw * tx + (qy * tz - qz * ty),
        vy + qw * ty + (qz * tx - qx * tz),
        vz + qw * tz + (qx * ty - qy * tx),
    )


def _swatch_uv(
    swatch: str,
    uv_frac_x: float,
    uv_frac_y: float,
    swatch_uv_lookup: dict[str, tuple[float, float]],
    swatch_uv_half: dict[str, tuple[float, float]],
) -> tuple[float, float]:
    ux, uy = swatch_uv_lookup[swatch]
    hu, hv = swatch_uv_half[swatch]
    return (ux + (uv_frac_x - 0.5) * 1.8 * hu, uy + (uv_frac_y - 0.5) * 1.8 * hv)


def _add_torus(
    part: Any,
    center: tuple[float, float, float],
    r_major: float,
    r_minor: float,
    maj_segs: int,
    min_segs: int,
    swatch: str,
    swatch_uv_lookup: dict[str, tuple[float, float]],
    swatch_uv_half: dict[str, tuple[float, float]],
    axis: str = "y",
    quat: tuple[float, float, float, float] | None = None,
    vcol: tuple[float, float, float, float] = (0.90, 0.0, 0.0, 0.0),
    uv1: tuple[float, float] = (0.0, 0.0),
    arc_rad: float = math.tau,
) -> None:
    """Watertight smooth-normal torus (or closed arc) aligned to axis ('x', 'y', 'z') or rotated by quat."""
    cx, cy, cz = center
    is_closed = abs(arc_rad - math.tau) < 1e-4
    q_rot = quat if quat is not None else (0.0, 0.0, 0.0, 1.0)

    def _basis(ang: float) -> tuple[tuple[float, float, float], tuple[float, float, float]]:
        ca, sa = math.cos(ang), math.sin(ang)
        if axis == "x":
            rad, lat = (0.0, ca, sa), (1.0, 0.0, 0.0)
        elif axis == "z":
            rad, lat = (ca, sa, 0.0), (0.0, 0.0, 1.0)
        else:
            rad, lat = (ca, 0.0, sa), (0.0, 1.0, 0.0)
        return _rot_vec_q(rad, q_rot), _rot_vec_q(lat, q_rot)

    ring_bases: list[int] = []
    ring_centers: list[tuple[float, float, float]] = []
    for i in range(maj_segs + 1):
        u = (i / maj_segs) * arc_rad
        rad_v, lat_v = _basis(u)
        rc = (cx + rad_v[0] * r_major, cy + rad_v[1] * r_major, cz + rad_v[2] * r_major)
        ring_centers.append(rc)
        base_i = len(part.positions)
        ring_bases.append(base_i)
        for j in range(min_segs + 1):
            v = (j / min_segs) * math.tau
            cv, sv = math.cos(v), math.sin(v)
            nx, ny, nz = _norm3(
                cv * rad_v[0] + sv * lat_v[0],
                cv * rad_v[1] + sv * lat_v[1],
                cv * rad_v[2] + sv * lat_v[2],
            )
            px, py, pz = rc[0] + nx * r_minor, rc[1] + ny * r_minor, rc[2] + nz * r_minor
            part.positions.append((px, py, pz))
            part.normals.append((nx, ny, nz))
            part.uvs.append(_swatch_uv(swatch, i / maj_segs, j / min_segs, swatch_uv_lookup, swatch_uv_half))
            part.colors.append(vcol)
            part.uv1s.append(uv1)

    for i in range(maj_segs):
        b0, b1 = ring_bases[i], ring_bases[i + 1]
        c_mid = (
            0.5 * (ring_centers[i][0] + ring_centers[i + 1][0]),
            0.5 * (ring_centers[i][1] + ring_centers[i + 1][1]),
            0.5 * (ring_centers[i][2] + ring_centers[i + 1][2]),
        )
        for j in range(min_segs):
            i0, i1 = b0 + j, b0 + j + 1
            i2, i3 = b1 + j + 1, b1 + j
            p_ref = part.positions[i0]
            out_ref = (p_ref[0] - c_mid[0], p_ref[1] - c_mid[1], p_ref[2] - c_mid[2])
            part._emit_tri_outward(i0, i1, i2, out_ref)
            part._emit_tri_outward(i0, i2, i3, out_ref)

    if not is_closed and r_minor > 1e-4:
        for end_idx, dir_sign in ((0, -1.0), (maj_segs, 1.0)):
            ang = 0.0 if end_idx == 0 else arc_rad
            ca, sa = math.cos(ang), math.sin(ang)
            if axis == "x":
                tan_l = (0.0, -sa * dir_sign, ca * dir_sign)
            elif axis == "z":
                tan_l = (-sa * dir_sign, ca * dir_sign, 0.0)
            else:
                tan_l = (-sa * dir_sign, 0.0, ca * dir_sign)
            tan_w = _norm3(*_rot_vec_q(tan_l, q_rot))
            c_cap = ring_centers[end_idx]
            c_idx = len(part.positions)
            part.positions.append(c_cap)
            part.normals.append(tan_w)
            part.uvs.append(swatch_uv_lookup[swatch])
            part.colors.append(vcol)
            part.uv1s.append(uv1)
            b_end = ring_bases[end_idx]
            for j in range(min_segs):
                part._emit_tri_outward(c_idx, b_end + j, b_end + j + 1, tan_w)


def _add_ellipsoid_rot(
    part: Any,
    center: tuple[float, float, float],
    radii: tuple[float, float, float],
    rings: int,
    sectors: int,
    swatch: str,
    swatch_uv_lookup: dict[str, tuple[float, float]],
    swatch_uv_half: dict[str, tuple[float, float]],
    quat: tuple[float, float, float, float] | None = None,
    ao_bot: float = 0.72,
    ao_top: float = 0.98,
    sss: float = 0.0,
    night_glow: float = 0.0,
    uv1: tuple[float, float] = (0.0, 0.0),
) -> None:
    """Smooth outward-normal ellipsoid with optional rotation quaternion and vertical AO shading."""
    cx, cy, cz = center
    rx, ry, rz = radii
    q_rot = quat if quat is not None else (0.0, 0.0, 0.0, 1.0)
    base = len(part.positions)
    for r in range(rings + 1):
        v_ang = math.pi * r / rings
        sv, cv = math.sin(v_ang), math.cos(v_ang)
        ao = ao_bot + (ao_top - ao_bot) * (0.5 + 0.5 * cv)
        vcol = (max(0.38, min(1.0, ao)), 0.0, sss, night_glow)
        for s in range(sectors + 1):
            u_ang = math.tau * s / sectors
            dx, dy, dz = sv * math.cos(u_ang), cv, sv * math.sin(u_ang)
            lx, ly, lz = dx * rx, dy * ry, dz * rz
            px, py, pz = _rot_vec_q((lx, ly, lz), q_rot)
            nx, ny, nz = _rot_vec_q(
                _norm3(dx / max(1e-4, rx), dy / max(1e-4, ry), dz / max(1e-4, rz)),
                q_rot,
            )
            part.positions.append((cx + px, cy + py, cz + pz))
            part.normals.append((nx, ny, nz))
            part.uvs.append(_swatch_uv(swatch, s / sectors, r / rings, swatch_uv_lookup, swatch_uv_half))
            part.colors.append(vcol)
            part.uv1s.append(uv1)

    stride = sectors + 1
    for r in range(rings):
        for s in range(sectors):
            i0 = base + r * stride + s
            i1 = i0 + 1
            i2 = i0 + stride + 1
            i3 = i0 + stride
            part.indices.extend([i0, i1, i2, i0, i2, i3])


def _add_smooth_loft(
    part: Any,
    rings: list[list[tuple[float, float, float]]],
    ring_colors: list[tuple[float, float, float, float]] | None = None,
    uv_rect: tuple[float, float, float, float] | None = None,
    swatch: str | None = None,
    swatch_uv_lookup: dict[str, tuple[float, float]] | None = None,
    swatch_uv_half: dict[str, tuple[float, float]] | None = None,
    uv1: tuple[float, float] = (0.0, 0.0),
    cap_start: bool = True,
    cap_end: bool = True,
    closed_u: bool = True,
    outward_flip: bool = False,
) -> None:
    """Lofted smooth-normal surface across cross-section rings with guaranteed outward CCW winding."""
    n_rings = len(rings)
    if n_rings < 2:
        return
    n_pts = len(rings[0])
    if n_pts < 3:
        return

    if uv_rect is not None:
        u0, v0, u1, v1 = uv_rect
    elif swatch is not None and swatch_uv_lookup is not None and swatch_uv_half is not None:
        ux, uy = swatch_uv_lookup[swatch]
        hu, hv = swatch_uv_half[swatch]
        u0, v0, u1, v1 = ux - 0.85 * hu, uy - 0.85 * hv, ux + 0.85 * hu, uy + 0.85 * hv
    else:
        u0, v0, u1, v1 = 0.0, 0.0, 1.0, 1.0

    ring_centroids = [
        (
            sum(p[0] for p in r) / n_pts,
            sum(p[1] for p in r) / n_pts,
            sum(p[2] for p in r) / n_pts,
        )
        for r in rings
    ]

    # Accumulate smooth vertex normals over the ring grid
    acc_n = [[0.0, 0.0, 0.0] for _ in range(n_rings * n_pts)]
    quads: list[tuple[int, int, int, int, tuple[float, float, float]]] = []
    u_segs = n_pts if closed_u else (n_pts - 1)

    for r in range(n_rings - 1):
        c_mid = (
            0.5 * (ring_centroids[r][0] + ring_centroids[r + 1][0]),
            0.5 * (ring_centroids[r][1] + ring_centroids[r + 1][1]),
            0.5 * (ring_centroids[r][2] + ring_centroids[r + 1][2]),
        )
        for s in range(u_segs):
            s_next = (s + 1) % n_pts
            g00 = r * n_pts + s
            g10 = r * n_pts + s_next
            g11 = (r + 1) * n_pts + s_next
            g01 = (r + 1) * n_pts + s
            p00 = rings[r][s]
            p10 = rings[r][s_next]
            p11 = rings[r + 1][s_next]
            p01 = rings[r + 1][s]
            p_avg = (
                0.25 * (p00[0] + p10[0] + p11[0] + p01[0]),
                0.25 * (p00[1] + p10[1] + p11[1] + p01[1]),
                0.25 * (p00[2] + p10[2] + p11[2] + p01[2]),
            )
            out_dir = (p_avg[0] - c_mid[0], p_avg[1] - c_mid[1], p_avg[2] - c_mid[2])
            if outward_flip:
                out_dir = (-out_dir[0], -out_dir[1], -out_dir[2])
            e1 = (p10[0] - p00[0], p10[1] - p00[1], p10[2] - p00[2])
            e2 = (p01[0] - p00[0], p01[1] - p00[1], p01[2] - p00[2])
            fnx = e1[1] * e2[2] - e1[2] * e2[1]
            fny = e1[2] * e2[0] - e1[0] * e2[2]
            fnz = e1[0] * e2[1] - e1[1] * e2[0]
            if fnx * out_dir[0] + fny * out_dir[1] + fnz * out_dir[2] < 0.0:
                fnx, fny, fnz = -fnx, -fny, -fnz
            fl = math.sqrt(fnx * fnx + fny * fny + fnz * fnz)
            if fl > 1e-8:
                fnx, fny, fnz = fnx / fl, fny / fl, fnz / fl
                for g in (g00, g10, g11, g01):
                    acc_n[g][0] += fnx
                    acc_n[g][1] += fny
                    acc_n[g][2] += fnz
            quads.append((g00, g10, g11, g01, out_dir))

    base = len(part.positions)
    for r in range(n_rings):
        v_t = r / (n_rings - 1)
        vcol = ring_colors[r] if ring_colors is not None else (0.90, 0.0, 0.0, 0.0)
        for s in range(n_pts):
            g = r * n_pts + s
            p = rings[r][s]
            n = acc_n[g]
            if n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-10:
                c = ring_centroids[r]
                n = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]
                if outward_flip:
                    n = [-n[0], -n[1], -n[2]]
            part.positions.append(p)
            part.normals.append(_norm3(n[0], n[1], n[2]))
            u_t = s / max(1, n_pts - 1)
            part.uvs.append((u0 + (u1 - u0) * u_t, v0 + (v1 - v0) * v_t))
            part.colors.append(vcol)
            part.uv1s.append(uv1)

    for g00, g10, g11, g01, out_dir in quads:
        part._emit_tri_outward(base + g00, base + g10, base + g11, out_dir)
        part._emit_tri_outward(base + g00, base + g11, base + g01, out_dir)

    if cap_start and closed_u:
        c0 = ring_centroids[0]
        c1 = ring_centroids[1]
        cap_dir = _norm3(c0[0] - c1[0], c0[1] - c1[1], c0[2] - c1[2])
        if outward_flip:
            cap_dir = (-cap_dir[0], -cap_dir[1], -cap_dir[2])
        vc0 = ring_colors[0] if ring_colors is not None else (0.86, 0.0, 0.0, 0.0)
        c_idx = len(part.positions)
        part.positions.append(c0)
        part.normals.append(cap_dir)
        part.uvs.append((0.5 * (u0 + u1), v0))
        part.colors.append(vc0)
        part.uv1s.append(uv1)
        ring_start = len(part.positions)
        for s in range(n_pts):
            part.positions.append(rings[0][s])
            part.normals.append(cap_dir)
            part.uvs.append((u0 + (u1 - u0) * (s / n_pts), v0))
            part.colors.append(vc0)
            part.uv1s.append(uv1)
        for s in range(n_pts):
            part._emit_tri_outward(c_idx, ring_start + s, ring_start + ((s + 1) % n_pts), cap_dir)

    if cap_end and closed_u:
        c_last = ring_centroids[-1]
        c_prev = ring_centroids[-2]
        cap_dir = _norm3(c_last[0] - c_prev[0], c_last[1] - c_prev[1], c_last[2] - c_prev[2])
        if outward_flip:
            cap_dir = (-cap_dir[0], -cap_dir[1], -cap_dir[2])
        vc_e = ring_colors[-1] if ring_colors is not None else (0.88, 0.0, 0.0, 0.0)
        c_idx = len(part.positions)
        part.positions.append(c_last)
        part.normals.append(cap_dir)
        part.uvs.append((0.5 * (u0 + u1), v1))
        part.colors.append(vc_e)
        part.uv1s.append(uv1)
        ring_start = len(part.positions)
        for s in range(n_pts):
            part.positions.append(rings[-1][s])
            part.normals.append(cap_dir)
            part.uvs.append((u0 + (u1 - u0) * (s / n_pts), v1))
            part.colors.append(vc_e)
            part.uv1s.append(uv1)
        for s in range(n_pts):
            part._emit_tri_outward(c_idx, ring_start + s, ring_start + ((s + 1) % n_pts), cap_dir)


def _add_spine_torse(
    part: Any,
    stations: list[tuple[float, float, float, float, float]],
    radial_segs: int,
    swatch: str,
    swatch_uv_lookup: dict[str, tuple[float, float]],
    swatch_uv_half: dict[str, tuple[float, float]],
    ao_bot: float = 0.68,
    ao_top: float = 0.98,
    uv1: tuple[float, float] = (0.0, 0.0),
) -> None:
    """Smooth elliptical spine loft along Z: stations = [(z, cy, rx, ry_top, ry_bot), ...]."""
    rings: list[list[tuple[float, float, float]]] = []
    for z, cy, rx, ry_top, ry_bot in stations:
        ring: list[tuple[float, float, float]] = []
        for s in range(radial_segs):
            ang = math.tau * s / radial_segs
            ca, sa = math.cos(ang), math.sin(ang)
            ry = ry_top if sa >= 0.0 else ry_bot
            ring.append((ca * rx, cy + sa * ry, z))
        rings.append(ring)

    # Use per-vertex AO via _add_smooth_loft and then refine vertical AO on positions
    start_v = len(part.positions)
    _add_smooth_loft(
        part,
        rings=rings,
        swatch=swatch,
        swatch_uv_lookup=swatch_uv_lookup,
        swatch_uv_half=swatch_uv_half,
        uv1=uv1,
        cap_start=True,
        cap_end=True,
        closed_u=True,
    )
    ys = [p[1] for p in part.positions[start_v:]]
    min_y, max_y = min(ys), max(ys)
    span_y = max(1e-4, max_y - min_y)
    for idx_v in range(start_v, len(part.positions)):
        t_y = (part.positions[idx_v][1] - min_y) / span_y
        ao = ao_bot + (ao_top - ao_bot) * t_y
        part.colors[idx_v] = (max(0.38, min(1.0, ao)), 0.0, 0.0, 0.0)


def _add_cyl_quat(
    part: Any,
    center: tuple[float, float, float],
    length: float,
    r0: float,
    r1: float,
    segs: int,
    swatch: str,
    swatch_uv_lookup: dict[str, tuple[float, float]],
    swatch_uv_half: dict[str, tuple[float, float]],
    quat: tuple[float, float, float, float] | None = None,
    cap_ends: bool = True,
    vcol: tuple[float, float, float, float] = (0.90, 0.0, 0.0, 0.0),
    uv1: tuple[float, float] = (0.0, 0.0),
    uv_rect: tuple[float, float, float, float] | None = None,
) -> None:
    """Oriented cylinder centered at `center` along rotated Y axis from -length/2 to +length/2."""
    cx, cy, cz = center
    q_rot = quat if quat is not None else (0.0, 0.0, 0.0, 1.0)
    hy = length * 0.5
    rings: list[list[tuple[float, float, float]]] = []
    for rad, ly in ((r0, -hy), (r1, hy)):
        ring: list[tuple[float, float, float]] = []
        for s in range(segs):
            a = math.tau * s / segs
            rx, ry, rz = _rot_vec_q((math.cos(a) * rad, ly, math.sin(a) * rad), q_rot)
            ring.append((cx + rx, cy + ry, cz + rz))
        rings.append(ring)
    _add_smooth_loft(
        part,
        rings=rings,
        ring_colors=[vcol, vcol],
        uv_rect=uv_rect,
        swatch=swatch if uv_rect is None else None,
        swatch_uv_lookup=swatch_uv_lookup,
        swatch_uv_half=swatch_uv_half,
        uv1=uv1,
        cap_start=cap_ends,
        cap_end=cap_ends,
        closed_u=True,
    )


def _add_cloth_panel_vcol(
    part: Any,
    w_top: float,
    w_bottom: float,
    height: float,
    z_arch: float,
    z_flare: float,
    thickness: float,
    segs_x: int,
    segs_y: int,
    swatch: str,
    swatch_uv_lookup: dict[str, tuple[float, float]],
    swatch_uv_half: dict[str, tuple[float, float]],
    trim_swatch: str | None = None,
    trim_tile_rect: tuple[float, float, float, float] | None = None,
    wind_phase: float = 0.0,
    wind_top: float = 0.0,
    wind_bottom: float = 0.22,
    ao_top: float = 0.86,
    ao_bottom: float = 0.96,
) -> None:
    """Watertight two-sided curved cloth skirt/ribbon panel with smooth per-vertex windWeight & brocade trim UVs."""
    half_t = thickness * 0.5
    uv1 = (wind_phase, 0.0)
    for side_sign in (1.0, -1.0):
        for iy in range(segs_y):
            v0, v1 = iy / segs_y, (iy + 1) / segs_y
            is_trim = iy == segs_y - 1
            use_tile = trim_tile_rect if (is_trim and trim_tile_rect is not None) else None
            use_swatch = trim_swatch if (is_trim and trim_swatch is not None) else swatch
            w_a = wind_top + (wind_bottom - wind_top) * v0
            w_b = wind_top + (wind_bottom - wind_top) * v1
            a_a = ao_top + (ao_bottom - ao_top) * v0
            a_b = ao_top + (ao_bottom - ao_top) * v1
            vc_top = (a_a, w_a, 0.0, 0.0)
            vc_bot = (a_b, w_b, 0.0, 0.0)

            for ix in range(segs_x):
                u0, u1 = ix / segs_x - 0.5, (ix + 1) / segs_x - 0.5

                def _pt(u: float, v: float) -> tuple[float, float, float]:
                    w = w_top + (w_bottom - w_top) * v
                    x = u * w
                    y = -v * height
                    arch = math.cos(u * math.pi) * z_arch
                    flare = (v * v) * z_flare
                    return (x, y, arch + flare + side_sign * half_t)

                p00, p10 = _pt(u0, v0), _pt(u1, v0)
                p11, p01 = _pt(u1, v1), _pt(u0, v1)
                if side_sign > 0:
                    quad_pts = (p01, p11, p10, p00)
                    quad_cols = (vc_bot, vc_bot, vc_top, vc_top)
                else:
                    quad_pts = (p00, p10, p11, p01)
                    quad_cols = (vc_top, vc_top, vc_bot, vc_bot)

                if use_tile is not None:
                    tu0, tv0, tu1, tv1 = use_tile
                    fu0 = tu0 + (tu1 - tu0) * (ix / segs_x)
                    fu1 = tu0 + (tu1 - tu0) * ((ix + 1) / segs_x)
                    q_uvs = [(fu0, tv1), (fu1, tv1), (fu1, tv0), (fu0, tv0)] if side_sign > 0 else [
                        (fu0, tv0), (fu1, tv0), (fu1, tv1), (fu0, tv1)
                    ]
                else:
                    ux, uy = swatch_uv_lookup[use_swatch]
                    hu, hv = swatch_uv_half[use_swatch]
                    q_uvs = [(ux - hu, uy - hv), (ux + hu, uy - hv), (ux + hu, uy + hv), (ux - hu, uy + hv)]

                e1 = (quad_pts[1][0] - quad_pts[0][0], quad_pts[1][1] - quad_pts[0][1], quad_pts[1][2] - quad_pts[0][2])
                e2 = (quad_pts[3][0] - quad_pts[0][0], quad_pts[3][1] - quad_pts[0][1], quad_pts[3][2] - quad_pts[0][2])
                n = _norm3(
                    e1[1] * e2[2] - e1[2] * e2[1],
                    e1[2] * e2[0] - e1[0] * e2[2],
                    e1[0] * e2[1] - e1[1] * e2[0],
                )
                base = len(part.positions)
                part.positions.extend(quad_pts)
                part.normals.extend([n, n, n, n])
                part.uvs.extend(q_uvs)
                part.colors.extend(quad_cols)
                part.uv1s.extend([uv1, uv1, uv1, uv1])
                part.indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])


# =============================================================================
# 1. Humanoid Villager Base (41 preserved nodes) & Modular Headgear/Props Pack
# =============================================================================

def _build_villager_base_asset(
    MeshPart: type,
    GlbNodeSpec: type,
    SWATCH_UV_LOOKUP: dict[str, tuple[float, float]],
    SWATCH_UV_HALF_EXTENT: dict[str, tuple[float, float]],
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> tuple[str, str, list[Any]]:
    """Overhauled `character_ghibli_villager_base.glb`: 41 exact nodes, 5.5-head Ghibli proportions, separate HeadHair node,
    smooth rounded deltoid shoulders, unified sculpted head+chin, vertical Z-axis wire glasses, neutral tintable Row 3 UVs,
    and y=0.000m sole flush."""
    uv_l, uv_h = SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT

    def _build_upturned_slipper_foot() -> tuple[Any, Any]:
        foot_m = MeshPart()
        # Flat sole flush at local y = -0.060m -> world y = 0.80 - 0.37 - 0.37 - 0.060 = 0.000m
        foot_m.add_box(0.0, -0.052, 0.018, 0.088, 0.016, 0.144, "dark_teak_timber", vcol=(0.68, 0.0, 0.0, 0.0))
        foot_m.add_lathe_y(
            0.0, 0.012,
            [(0.043, -0.046), (0.046, -0.022), (0.040, 0.004), (0.034, 0.018)],
            12, "tint_trim_weave", scale_x=0.94, scale_z=1.52, cap_top=True,
            vcol=(0.90, 0.0, 0.0, 0.0),
        )
        toe_m = MeshPart()
        segs_z = 4
        for iz in range(segs_z):
            t0, t1 = iz / segs_z, (iz + 1) / segs_z

            def _ring(t: float) -> tuple[float, float, float, float]:
                z = t * 0.060
                hw = 0.042 * (1.0 - 0.70 * (t**1.25))
                y_bot = -0.015 + (t**1.7) * 0.026
                y_top = 0.013 + (t**1.35) * 0.016 * (1.0 - 0.25 * t)
                return hw, y_bot, y_top, z

            hw0, yb0, yt0, z0 = _ring(t0)
            hw1, yb1, yt1, z1 = _ring(t1)
            sw_top = "tint_trim_weave"
            vc_top = (0.92, 0.0, 0.0, 0.0)
            vc_sole = (0.64, 0.0, 0.0, 0.0)
            toe_m.add_quad((-hw0, yt0, z0), (-hw1, yt1, z1), (hw1, yt1, z1), (hw0, yt0, z0), sw_top, vcol=vc_top)
            toe_m.add_quad((-hw0, yb0, z0), (hw0, yb0, z0), (hw1, yb1, z1), (-hw1, yb1, z1), "dark_teak_timber", vcol=vc_sole)
            toe_m.add_quad((hw0, yb0, z0), (hw0, yt0, z0), (hw1, yt1, z1), (hw1, yb1, z1), sw_top, vcol=vc_top)
            toe_m.add_quad((-hw0, yb0, z0), (-hw1, yb1, z1), (-hw1, yt1, z1), (-hw0, yt0, z0), sw_top, vcol=vc_top)
        return foot_m, toe_m

    def _build_sculpted_hand(side_sign: float) -> Any:
        hm = MeshPart()
        hm.add_sculpted_ellipsoid(
            0.0, -0.040, 0.004, 0.028, 0.042, 0.021, 6, 10, "tint_skin_warm", vcol=(0.95, 0.0, 0.0, 0.0)
        )
        hm.add_sculpted_ellipsoid(
            -side_sign * 0.022, -0.026, 0.016, 0.012, 0.020, 0.012, 5, 6, "tint_skin_warm", vcol=(0.95, 0.0, 0.0, 0.0)
        )
        return hm

    hat_non_la = MeshPart()
    # Radial bamboo weave conical Nón Lá using nong_tre_radial tile
    hat_rings: list[list[tuple[float, float, float]]] = []
    for r_val, y_val in ((0.32, -0.018), (0.23, 0.048), (0.115, 0.116), (0.012, 0.172)):
        hat_rings.append([(math.cos(math.tau * s / 18) * r_val, y_val, math.sin(math.tau * s / 18) * r_val) for s in range(18)])
    _add_smooth_loft(
        hat_non_la,
        rings=hat_rings,
        ring_colors=[(0.86, 0.0, 0.0, 0.0), (0.93, 0.0, 0.0, 0.0), (0.97, 0.0, 0.0, 0.0), (1.00, 0.0, 0.0, 0.0)],
        uv_rect=TILE_UV_RECTS["nong_tre_radial"],
        cap_start=False,
        cap_end=True,
    )
    hat_non_la.add_lathe_y(0.0, 0.0, [(0.322, -0.022), (0.324, -0.012)], 18, "warm_bamboo", vcol=(0.86, 0.0, 0.0, 0.0))

    # Crisp thin vertical Z-axis round wire-rim glasses (replaces broken horizontal opaque steel discs!)
    glasses = MeshPart()
    for gx in (-0.044, 0.044):
        _add_torus(
            glasses, (gx, 0.0, 0.0), 0.024, 0.0026, 16, 6,
            "oxide_steel", uv_l, uv_h, axis="z", vcol=(0.88, 0.0, 0.0, 0.0),
        )
        # Delicate temple arm extending back toward ear
        side_s = -1.0 if gx < 0.0 else 1.0
        glasses.add_tube_along_polyline(
            [(gx + side_s * 0.024, 0.002, -0.002), (gx + side_s * 0.036, 0.003, -0.055), (gx + side_s * 0.034, -0.010, -0.105)],
            0.0022, 0.0018, 5, "oxide_steel", vcol=(0.86, 0.0, 0.0, 0.0),
        )
    # Delicate brass arched nose-bridge
    _add_torus(
        glasses, (0.0, 0.002, -0.001), 0.019, 0.0022, 10, 5,
        "turmeric_gold", uv_l, uv_h, axis="z", arc_rad=math.pi, vcol=(0.94, 0.0, 0.0, 0.0),
    )

    # Compact DefaultTeaBasketProp offset cleanly clear of hip/apron with soft sage-jade tea buds & woven bamboo handle
    prop_basket = MeshPart()
    bx_off, by_off, bz_off = 0.072, -0.055, 0.042
    basket_rings = [
        [(bx_off + math.cos(math.tau * s / 14) * r_val, by_off + y_val, bz_off + math.sin(math.tau * s / 14) * r_val) for s in range(14)]
        for r_val, y_val in ((0.058, -0.125), (0.082, -0.065), (0.098, 0.002), (0.104, 0.048))
    ]
    _add_smooth_loft(
        prop_basket,
        rings=basket_rings,
        ring_colors=[(0.74, 0.0, 0.0, 0.0), (0.82, 0.0, 0.0, 0.0), (0.90, 0.0, 0.0, 0.0), (0.95, 0.0, 0.0, 0.0)],
        uv_rect=TILE_UV_RECTS["woven_rattan_gui"],
        cap_start=True,
        cap_end=False,
    )
    _add_torus(prop_basket, (bx_off, by_off + 0.048, bz_off), 0.104, 0.008, 14, 5, "dark_teak_timber", uv_l, uv_h)
    # Curved rattan handle reaching up toward hand grip
    prop_basket.add_tube_along_polyline(
        [(bx_off - 0.092, by_off + 0.046, bz_off), (bx_off - 0.055, by_off + 0.115, bz_off), (bx_off * 0.35, 0.015, bz_off * 0.45), (bx_off + 0.068, by_off + 0.105, bz_off), (bx_off + 0.092, by_off + 0.046, bz_off)],
        0.007, 0.007, 6, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0),
    )
    # Soft organic mound of sage-jade Shan Tuyết tea leaves (replaces neon-lime dome)
    for tx_b, ty_b, tz_b, rx_b, ry_b, rz_b, sw_b in (
        (0.0, 0.042, 0.0, 0.088, 0.032, 0.088, "deep_viridian"),
        (-0.032, 0.060, 0.022, 0.046, 0.024, 0.044, "emerald_rice_blade"),
        (0.034, 0.058, -0.018, 0.044, 0.022, 0.042, "emerald_rice_blade"),
        (0.006, 0.066, 0.008, 0.038, 0.020, 0.036, "spring_meadow"),
    ):
        prop_basket.add_sculpted_ellipsoid(
            bx_off + tx_b, by_off + ty_b, bz_off + tz_b, rx_b, ry_b, rz_b, 4, 7, sw_b, vcol=(0.90, 0.0, 0.0, 0.0)
        )

    # Unified Sculpted 5.5-Head Ghibli Head + Tapered Chin + Soft Smile + Rosy Cheeks + Button Nose + Ears (NO detached dummy Jaw!)
    head_mesh = MeshPart()
    head_mesh.add_sculpted_ellipsoid(
        0.0, 0.132, 0.0, 0.124, 0.136, 0.124, 10, 16, "tint_skin_warm",
        cheek_fullness=0.11, vcol=(0.97, 0.0, 0.0, 0.0),
    )
    # Gentle rounded chin seamlessly blended into lower face
    _add_ellipsoid_rot(
        head_mesh, (0.0, 0.044, 0.036), (0.062, 0.044, 0.058), 6, 10, "tint_skin_warm",
        uv_l, uv_h, quat=_quat_from_euler_xyz(8.0, 0.0, 0.0), ao_bot=0.92, ao_top=0.98,
    )
    # Delicate small Ghibli button nose
    _add_ellipsoid_rot(
        head_mesh, (0.0, 0.112, 0.122), (0.013, 0.016, 0.016), 5, 8, "tint_skin_warm",
        uv_l, uv_h, quat=_quat_from_euler_xyz(-10.0, 0.0, 0.0), ao_bot=0.94, ao_top=1.0,
    )
    # Subtle warm flush Miyazaki smile curve (replaces boxy red ventriloquist lip!)
    head_mesh.add_tube_along_polyline(
        [(-0.022, 0.076, 0.110), (-0.010, 0.070, 0.118), (0.0, 0.068, 0.120), (0.010, 0.070, 0.118), (0.022, 0.076, 0.110)],
        0.0040, 0.0034, 6, "cosmos_coral_pink", vcol=(0.94, 0.0, 0.0, 0.0), cap_ends=True,
    )
    for s_ear in (-1.0, 1.0):
        # Soft rosy Kazuo Oga cheek blush ovals flush on cheek apples
        _add_ellipsoid_rot(
            head_mesh,
            (s_ear * 0.074, 0.098, 0.094),
            (0.024, 0.013, 0.006),
            4, 8, "cosmos_coral_pink",
            uv_l, uv_h,
            quat=_quat_from_euler_xyz(0.0, s_ear * 30.0, -s_ear * 6.0),
            ao_bot=0.95, ao_top=1.0,
        )
        # Soft rounded ears + small silver Tày earring hoop
        head_mesh.add_sculpted_ellipsoid(
            s_ear * 0.120, 0.118, -0.008, 0.016, 0.028, 0.020, 5, 8, "tint_skin_warm", vcol=(0.90, 0.0, 0.0, 0.0)
        )
        _add_torus(
            head_mesh, (s_ear * 0.124, 0.088, -0.008), 0.010, 0.0025, 8, 4,
            "aluminum_bus", uv_l, uv_h, axis="x", vcol=(0.94, 0.0, 0.0, 0.0),
        )
        # Warm, friendly gently-arched Ghibli eyebrows (lifted inner arch so expression is gentle & welcoming)
        head_mesh.add_tube_along_polyline(
            [(s_ear * 0.024, 0.174, 0.114), (s_ear * 0.044, 0.178, 0.110), (s_ear * 0.064, 0.171, 0.098)],
            0.0042, 0.0028, 5, "soot_charcoal", vcol=(0.88, 0.0, 0.0, 0.0), cap_ends=True,
        )

    # Separate `HeadHair` node (uses neutral `tint_hair_strand` so Unity can tint jet-black, chestnut, OR elder silver!)
    hair_mesh = MeshPart()
    # Full smooth outer hair crown volume well clear of forehead (ZERO jagged forehead triangles!)
    _add_ellipsoid_rot(
        hair_mesh, (0.0, 0.158, -0.016), (0.133, 0.128, 0.134), 9, 14, "tint_hair_strand",
        uv_l, uv_h, quat=_quat_from_euler_xyz(-12.0, 0.0, 0.0), ao_bot=0.80, ao_top=0.98,
    )
    # Lower back hair wrap hugging nape cleanly
    _add_ellipsoid_rot(
        hair_mesh, (0.0, 0.105, -0.056), (0.112, 0.082, 0.092), 6, 10, "tint_hair_strand",
        uv_l, uv_h, ao_bot=0.74, ao_top=0.92,
    )
    # Layered swept asymmetric Miyazaki forehead bangs (5 smooth tapered lock sweeps, well proud of brow z)
    bang_specs = [
        ((-0.025, 0.252, 0.072), (-0.062, 0.214, 0.116), (-0.094, 0.158, 0.102), 0.026, 0.010),
        ((-0.010, 0.258, 0.078), (-0.026, 0.222, 0.124), (-0.048, 0.174, 0.122), 0.028, 0.010),
        ((0.006, 0.260, 0.080), (0.014, 0.224, 0.126), (0.002, 0.178, 0.126), 0.027, 0.009),
        ((0.022, 0.256, 0.076), (0.054, 0.218, 0.120), (0.062, 0.170, 0.116), 0.026, 0.010),
        ((0.036, 0.248, 0.068), (0.082, 0.206, 0.106), (0.104, 0.152, 0.092), 0.025, 0.010),
    ]
    for p0, p1, p2, r0, r1 in bang_specs:
        hair_mesh.add_curved_tube(
            pts=[p0, p1, p2],
            radii=[r0, (r0 + r1) * 0.62, r1],
            sides=7, swatch="tint_hair_strand", ao_start=0.92, ao_end=0.84, cap_start=True, cap_end=True,
        )
    # Soft curved face-framing side-locks framing both temples/cheeks
    for s_lk in (-1.0, 1.0):
        hair_mesh.add_curved_tube(
            pts=[
                (s_lk * 0.098, 0.205, 0.042),
                (s_lk * 0.124, 0.146, 0.044),
                (s_lk * 0.118, 0.082, 0.038),
                (s_lk * 0.102, 0.042, 0.028),
            ],
            radii=[0.026, 0.024, 0.018, 0.008],
            sides=7, swatch="tint_hair_strand", ao_start=0.88, ao_end=0.80, cap_start=True, cap_end=True,
        )
    # Sculpted back chignon bun + subtle cord band
    _add_ellipsoid_rot(
        hair_mesh, (0.0, 0.132, -0.146), (0.054, 0.050, 0.048), 6, 10, "tint_hair_strand",
        uv_l, uv_h, ao_bot=0.78, ao_top=0.94,
    )
    _add_torus(
        hair_mesh, (0.0, 0.134, -0.122), 0.042, 0.007, 10, 5,
        "tint_trim_weave", uv_l, uv_h, axis="z", vcol=(0.90, 0.0, 0.0, 0.0),
    )

    def _build_eye_mesh(side_sign: float) -> Any:
        em = MeshPart()
        # Larger expressive Studio Ghibli eyes with crisp dark upper lash arc & dual catchlights
        em.add_sculpted_ellipsoid(0.0, 0.0, 0.0, 0.020, 0.023, 0.011, 5, 8, "blossom_ivory", vcol=(1.0, 0.0, 0.0, 0.0))
        em.add_sculpted_ellipsoid(0.0, -0.001, 0.006, 0.014, 0.017, 0.008, 5, 8, "sunflower_umber", vcol=(1.0, 0.0, 0.0, 0.0))
        em.add_sculpted_ellipsoid(0.0, -0.001, 0.010, 0.008, 0.010, 0.005, 4, 6, "soot_charcoal", vcol=(1.0, 0.0, 0.0, 0.0))
        em.add_sculpted_ellipsoid(
            side_sign * 0.005, 0.007, 0.013, 0.005, 0.005, 0.003, 3, 6, "blossom_ivory", vcol=(1.0, 0.0, 0.0, 0.0)
        )
        em.add_sculpted_ellipsoid(
            -side_sign * 0.004, -0.006, 0.012, 0.0028, 0.0028, 0.002, 3, 5, "blossom_ivory", vcol=(1.0, 0.0, 0.0, 0.0)
        )
        # Crisp dark upper lash rim
        em.add_tube_along_polyline(
            [(-0.020, 0.011, 0.006), (-0.010, 0.021, 0.009), (0.0, 0.023, 0.010), (0.010, 0.021, 0.009), (0.020, 0.011, 0.006)],
            0.0036, 0.0028, 5, "soot_charcoal", vcol=(0.90, 0.0, 0.0, 0.0), cap_ends=True,
        )
        return em

    scarf_tail_0_mesh = MeshPart()
    _add_cloth_panel_vcol(
        scarf_tail_0_mesh, 0.11, 0.13, 0.13, -0.006, -0.012, 0.014, 3, 2,
        "tint_linen_cloth", uv_l, uv_h,
        wind_phase=0.18, wind_top=0.0, wind_bottom=0.14,
    )
    scarf_tail_1_mesh = MeshPart()
    _add_cloth_panel_vcol(
        scarf_tail_1_mesh, 0.13, 0.10, 0.12, -0.004, -0.016, 0.012, 3, 2,
        "tint_linen_cloth", uv_l, uv_h,
        trim_swatch="tint_trim_weave",
        wind_phase=0.18, wind_top=0.14, wind_bottom=0.28,
    )

    head_node = GlbNodeSpec(
        name="Head",
        translation=(0.0, 0.068, 0.0),
        mesh=head_mesh,
        children=[
            GlbNodeSpec(name="HeadHair", translation=(0.0, 0.0, 0.0), mesh=hair_mesh),
            GlbNodeSpec(name="EyeL", translation=(-0.044, 0.132, 0.114), mesh=_build_eye_mesh(-1.0)),
            GlbNodeSpec(name="EyeR", translation=(0.044, 0.132, 0.114), mesh=_build_eye_mesh(1.0)),
            GlbNodeSpec(
                name="HeadHatSocket",
                translation=(0.0, 0.252, -0.006),
                children=[GlbNodeSpec(name="ConicalNonLaMesh", mesh=hat_non_la)],
            ),
            GlbNodeSpec(
                name="FaceGlassesSocket",
                translation=(0.0, 0.132, 0.130),
                children=[GlbNodeSpec(name="GlassesMesh", mesh=glasses)],
            ),
            GlbNodeSpec(
                name="HeadscarfTail_0",
                translation=(0.0, 0.138, -0.136),
                mesh=scarf_tail_0_mesh,
                children=[
                    GlbNodeSpec(name="HeadscarfTail_1", translation=(0.0, -0.13, -0.012), mesh=scarf_tail_1_mesh)
                ],
            ),
        ],
    )

    neck_mesh = MeshPart()
    neck_mesh.add_lathe_y(
        0.0, 0.0, [(0.044, -0.012), (0.036, 0.038), (0.035, 0.078)], 12, "tint_skin_warm", vcol=(0.88, 0.0, 0.0, 0.0)
    )
    neck_node = GlbNodeSpec(name="Neck", translation=(0.0, 0.24, 0.0), mesh=neck_mesh, children=[head_node])

    def _build_clavicle_mesh(side_sign: float) -> Any:
        # Smooth downward-sloped organic shoulder/deltoid blend (zero boxy Playmobil shoulders!)
        cm = MeshPart()
        _add_ellipsoid_rot(
            cm, (side_sign * 0.052, -0.008, 0.0), (0.068, 0.042, 0.056), 7, 10,
            "tint_linen_cloth", uv_l, uv_h,
            quat=_quat_from_euler_xyz(0.0, 0.0, -side_sign * 18.0),
            ao_bot=0.84, ao_top=0.96,
        )
        return cm

    # Smooth rounded-hemisphere deltoid upper arm tapering naturally down the sleeve (zero flat square top cap!)
    upper_arm_mesh = MeshPart()
    upper_arm_mesh.add_sculpted_ellipsoid(
        0.0, -0.004, 0.0, 0.046, 0.046, 0.046, 6, 12, "tint_linen_cloth", vcol=(0.92, 0.0, 0.0, 0.0)
    )
    upper_arm_mesh.add_lathe_y(
        0.0, 0.0, [(0.039, -0.22), (0.042, -0.11), (0.045, -0.01), (0.038, 0.022), (0.012, 0.038)], 12,
        "tint_linen_cloth", cap_top=False, vcol=(0.90, 0.0, 0.0, 0.0),
    )

    lower_arm_mesh = MeshPart()
    lower_arm_mesh.add_lathe_y(
        0.0, 0.0, [(0.046, -0.178), (0.042, -0.088), (0.038, 0.012)], 12,
        "tint_linen_cloth", vcol=(0.90, 0.0, 0.0, 0.0),
    )
    lower_arm_mesh.add_lathe_y(
        0.0, 0.0, [(0.048, -0.200), (0.047, -0.178)], 12,
        "tint_trim_weave", cap_bottom=True, vcol=(0.94, 0.0, 0.0, 0.0),
    )

    l_hand = GlbNodeSpec(
        name="LeftHand",
        translation=(0.0, -0.20, 0.0),
        mesh=_build_sculpted_hand(-1.0),
        children=[GlbNodeSpec(name="LeftHandPropSocket", translation=(0.0, -0.048, 0.052))],
    )
    l_low_arm = GlbNodeSpec(name="LeftLowerArm", translation=(0.0, -0.22, 0.0), mesh=lower_arm_mesh, children=[l_hand])
    l_up_arm = GlbNodeSpec(name="LeftUpperArm", translation=(-0.094, -0.016, 0.0), mesh=upper_arm_mesh, children=[l_low_arm])
    l_shoulder = GlbNodeSpec(name="LeftShoulder", translation=(-0.056, 0.205, 0.0), mesh=_build_clavicle_mesh(-1.0), children=[l_up_arm])

    r_hand = GlbNodeSpec(
        name="RightHand",
        translation=(0.0, -0.20, 0.0),
        mesh=_build_sculpted_hand(1.0),
        children=[
            GlbNodeSpec(
                name="RightHandPropSocket",
                translation=(0.0, -0.048, 0.052),
                children=[GlbNodeSpec(name="DefaultTeaBasketProp", mesh=prop_basket)],
            )
        ],
    )
    r_low_arm = GlbNodeSpec(name="RightLowerArm", translation=(0.0, -0.22, 0.0), mesh=lower_arm_mesh, children=[r_hand])
    r_up_arm = GlbNodeSpec(name="RightUpperArm", translation=(0.094, -0.016, 0.0), mesh=upper_arm_mesh, children=[r_low_arm])
    r_shoulder = GlbNodeSpec(name="RightShoulder", translation=(0.056, 0.205, 0.0), mesh=_build_clavicle_mesh(1.0), children=[r_up_arm])

    chest_mesh = MeshPart()
    # Sleek tapered Ghibli torso curving smoothly into neck collar and rounded shoulder slope
    chest_mesh.add_lathe_y(
        0.0, 0.0,
        [(0.122, -0.01), (0.136, 0.085), (0.142, 0.170), (0.114, 0.222), (0.064, 0.246)],
        16, "tint_linen_cloth", scale_x=1.02, scale_z=0.72, cap_top=True, vcol=(0.93, 0.0, 0.0, 0.0),
    )
    # Crisp Tày mandarin collar band
    chest_mesh.add_lathe_y(
        0.0, 0.006, [(0.070, 0.228), (0.075, 0.238), (0.068, 0.248)], 16,
        "tint_trim_weave", vcol=(0.96, 0.0, 0.0, 0.0),
    )
    # Subtle traditional diagonal side-fastening tunic frog buttons
    for b_idx in range(4):
        bt = b_idx / 3.0
        bx = 0.016 + bt * 0.098
        by = 0.220 - bt * 0.172
        bz = 0.080 + math.sin(bt * math.pi) * 0.022
        chest_mesh.add_sculpted_ellipsoid(bx, by, bz, 0.008, 0.006, 0.006, 3, 5, "turmeric_gold", vcol=(0.98, 0.0, 0.0, 0.0))

    chest_node = GlbNodeSpec(
        name="Chest",
        translation=(0.0, 0.17, 0.0),
        mesh=chest_mesh,
        children=[
            neck_node,
            l_shoulder,
            r_shoulder,
            GlbNodeSpec(name="BackPackSocket", translation=(0.0, 0.125, -0.106)),
        ],
    )

    spine_mesh = MeshPart()
    spine_mesh.add_lathe_y(
        0.0, 0.0, [(0.130, -0.01), (0.118, 0.068), (0.124, 0.175)],
        16, "tint_linen_cloth", scale_x=1.02, scale_z=0.72, vcol=(0.91, 0.0, 0.0, 0.0),
    )
    spine_mesh.add_lathe_y(
        0.0, 0.0, [(0.132, 0.004), (0.129, 0.072)],
        16, "tint_trim_weave", scale_x=1.04, scale_z=0.75, vcol=(0.82, 0.0, 0.0, 0.0),
    )

    apron_0_mesh = MeshPart()
    _add_cloth_panel_vcol(
        apron_0_mesh, 0.17, 0.19, 0.135, 0.012, 0.008, 0.012, 4, 2,
        "tint_linen_cloth", uv_l, uv_h,
        wind_phase=0.67, wind_top=0.0, wind_bottom=0.10,
    )
    apron_1_mesh = MeshPart()
    _add_cloth_panel_vcol(
        apron_1_mesh, 0.19, 0.21, 0.135, 0.010, 0.012, 0.012, 4, 2,
        "tint_linen_cloth", uv_l, uv_h,
        trim_swatch="tint_trim_weave",
        wind_phase=0.67, wind_top=0.10, wind_bottom=0.22,
    )

    sash_0_mesh = MeshPart()
    _add_cloth_panel_vcol(
        sash_0_mesh, 0.060, 0.070, 0.135, -0.004, -0.010, 0.011, 2, 2,
        "tint_linen_cloth", uv_l, uv_h,
        wind_phase=0.44, wind_top=0.0, wind_bottom=0.12,
    )
    sash_1_mesh = MeshPart()
    _add_cloth_panel_vcol(
        sash_1_mesh, 0.070, 0.056, 0.135, -0.004, -0.014, 0.011, 2, 2,
        "tint_linen_cloth", uv_l, uv_h,
        trim_swatch="tint_trim_weave",
        wind_phase=0.44, wind_top=0.12, wind_bottom=0.25,
    )

    spine_node = GlbNodeSpec(
        name="Spine",
        translation=(0.0, 0.06, 0.0),
        mesh=spine_mesh,
        children=[
            chest_node,
            GlbNodeSpec(
                name="ApronHem_0",
                translation=(0.0, 0.02, 0.098),
                mesh=apron_0_mesh,
                children=[GlbNodeSpec(name="ApronHem_1", translation=(0.0, -0.135, 0.008), mesh=apron_1_mesh)],
            ),
            GlbNodeSpec(
                name="SashTail_0",
                translation=(0.105, 0.03, -0.080),
                mesh=sash_0_mesh,
                children=[GlbNodeSpec(name="SashTail_1", translation=(0.0, -0.135, -0.010), mesh=sash_1_mesh)],
            ),
        ],
    )

    thigh_mesh = MeshPart()
    thigh_mesh.add_lathe_y(
        0.0, 0.0, [(0.058, -0.37), (0.066, -0.18), (0.072, 0.01)], 12,
        "tint_linen_cloth", cap_top=True, vcol=(0.86, 0.0, 0.0, 0.0),
    )
    calf_mesh = MeshPart()
    calf_mesh.add_lathe_y(
        0.0, 0.0, [(0.074, -0.368), (0.076, -0.33), (0.069, -0.17), (0.058, 0.01)], 12,
        "tint_linen_cloth", cap_bottom=True, vcol=(0.84, 0.0, 0.0, 0.0),
    )

    l_foot_mesh, l_toe_mesh = _build_upturned_slipper_foot()
    r_foot_mesh, r_toe_mesh = _build_upturned_slipper_foot()

    l_toes = GlbNodeSpec(name="LeftToes", translation=(0.0, -0.045, 0.088), mesh=l_toe_mesh)
    l_foot = GlbNodeSpec(name="LeftFoot", translation=(0.0, -0.37, 0.0), mesh=l_foot_mesh, children=[l_toes])
    l_low_leg = GlbNodeSpec(name="LeftLowerLeg", translation=(0.0, -0.37, 0.0), mesh=calf_mesh, children=[l_foot])
    l_up_leg = GlbNodeSpec(name="LeftUpperLeg", translation=(-0.086, 0.0, 0.0), mesh=thigh_mesh, children=[l_low_leg])

    r_toes = GlbNodeSpec(name="RightToes", translation=(0.0, -0.045, 0.088), mesh=r_toe_mesh)
    r_foot = GlbNodeSpec(name="RightFoot", translation=(0.0, -0.37, 0.0), mesh=r_foot_mesh, children=[r_toes])
    r_low_leg = GlbNodeSpec(name="RightLowerLeg", translation=(0.0, -0.37, 0.0), mesh=calf_mesh, children=[r_foot])
    r_up_leg = GlbNodeSpec(name="RightUpperLeg", translation=(0.086, 0.0, 0.0), mesh=thigh_mesh, children=[r_low_leg])

    # Neutral tintable cloth hem panels (replaces bamboo wall weave `phen_nua_herringbone`!)
    hem_front_mesh = MeshPart()
    _add_cloth_panel_vcol(
        hem_front_mesh, 0.25, 0.31, 0.32, 0.020, 0.014, 0.012, 5, 3,
        "tint_linen_cloth", uv_l, uv_h,
        trim_swatch="tint_trim_weave",
        wind_phase=0.81, wind_top=0.0, wind_bottom=0.20,
    )
    hem_back_mesh = MeshPart()
    _add_cloth_panel_vcol(
        hem_back_mesh, 0.25, 0.32, 0.33, -0.020, -0.014, 0.012, 5, 3,
        "tint_linen_cloth", uv_l, uv_h,
        trim_swatch="tint_trim_weave",
        wind_phase=0.93, wind_top=0.0, wind_bottom=0.20,
    )

    hips_mesh = MeshPart()
    hips_mesh.add_sculpted_ellipsoid(
        0.0, 0.015, 0.0, 0.138, 0.064, 0.098, 6, 12, "tint_linen_cloth", vcol=(0.88, 0.0, 0.0, 0.0)
    )

    hips_node = GlbNodeSpec(
        name="Hips",
        translation=(0.0, 0.80, 0.0),
        mesh=hips_mesh,
        children=[
            spine_node,
            l_up_leg,
            r_up_leg,
            GlbNodeSpec(name="TunicHemFront", translation=(0.0, 0.04, 0.082), mesh=hem_front_mesh),
            GlbNodeSpec(name="TunicHemBack", translation=(0.0, 0.04, -0.082), mesh=hem_back_mesh),
        ],
    )
    return (
        "character_ghibli_villager_base.glb",
        "docs/na_hang_ghibli_refs/ghibli_tay_dao_characters",
        [GlbNodeSpec(name="VillagerHumanoidRoot", children=[hips_node])],
    )


def _build_headgear_props_pack(
    MeshPart: type,
    GlbNodeSpec: type,
    SWATCH_UV_LOOKUP: dict[str, tuple[float, float]],
    SWATCH_UV_HALF_EXTENT: dict[str, tuple[float, float]],
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> tuple[str, str, list[Any]]:
    """Build `character_headgear_props_pack.glb` with 12 local-origin modular socket items."""
    uv_l, uv_h = SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT

    # 1. Hat_NonLa (local origin at HeadHatSocket)
    hat_non_la = MeshPart()
    tilt_q = _quat_from_euler_xyz(-7.0, 0.0, 0.0)
    cone_rings: list[list[tuple[float, float, float]]] = []
    for rad, ly in ((0.30, -0.025), (0.20, 0.045), (0.10, 0.115), (0.012, 0.165)):
        ring = [_rot_vec_q((math.cos(math.tau * s / 16) * rad, ly, math.sin(math.tau * s / 16) * rad), tilt_q) for s in range(16)]
        cone_rings.append(ring)
    _add_smooth_loft(
        hat_non_la, rings=cone_rings,
        ring_colors=[(0.84, 0.0, 0.0, 0.0), (0.92, 0.0, 0.0, 0.0), (0.96, 0.0, 0.0, 0.0), (1.0, 0.0, 0.0, 0.0)],
        uv_rect=TILE_UV_RECTS["nong_tre_radial"], cap_start=False, cap_end=True,
    )
    # Underside liner so low-angle portrait cameras see warm woven palm inside
    inner_rings = [
        [_rot_vec_q((math.cos(math.tau * s / 14) * rad, ly, math.sin(math.tau * s / 14) * rad), tilt_q) for s in range(14)]
        for rad, ly in ((0.292, -0.028), (0.18, 0.040), (0.015, 0.155))
    ]
    _add_smooth_loft(
        hat_non_la, rings=inner_rings,
        ring_colors=[(0.68, 0.0, 0.0, 0.0), (0.64, 0.0, 0.0, 0.0), (0.60, 0.0, 0.0, 0.0)],
        swatch="warm_bamboo", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h,
        cap_start=False, cap_end=False, outward_flip=True,
    )
    _add_torus(hat_non_la, _rot_vec_q((0.0, -0.025, 0.0), tilt_q), 0.298, 0.011, 14, 5, "dark_teak_timber", uv_l, uv_h, quat=tilt_q)
    _add_torus(hat_non_la, _rot_vec_q((0.0, 0.045, 0.0), tilt_q), 0.198, 0.008, 12, 4, "warm_bamboo", uv_l, uv_h, quat=tilt_q)
    for sx in (-1.0, 1.0):
        hat_non_la.add_tube_along_polyline(
            [(sx * 0.11, -0.03, 0.01), (sx * 0.07, -0.13, 0.03), (0.0, -0.20, 0.045)],
            0.004, 0.003, 4, "dao_crimson_trim", vcol=(0.90, 0.0, 0.0, 0.0),
        )

    # 2. Hat_DaoTurban (Red Dao Khăn Đỏ)
    hat_dao_turban = MeshPart()
    _add_ellipsoid_rot(hat_dao_turban, (0.0, 0.008, -0.010), (0.185, 0.068, 0.160), 6, 12, "dao_crimson_trim", uv_l, uv_h, ao_bot=0.72, ao_top=0.96)
    _add_ellipsoid_rot(hat_dao_turban, (0.0, 0.046, -0.008), (0.165, 0.048, 0.145), 5, 10, "poppy_scarlet", uv_l, uv_h, ao_bot=0.82, ao_top=0.98)
    _add_torus(hat_dao_turban, (0.0, -0.016, 0.085), 0.105, 0.018, 10, 5, "tay_indigo_cloth", uv_l, uv_h, axis="z", arc_rad=math.pi)
    _add_torus(hat_dao_turban, (0.0, -0.012, 0.095), 0.110, 0.009, 10, 4, "turmeric_gold", uv_l, uv_h, axis="z", arc_rad=math.pi)
    for sx in (-1.0, 1.0):
        _add_ellipsoid_rot(hat_dao_turban, (sx * 0.165, -0.010, 0.010), (0.020, 0.020, 0.020), 4, 6, "aluminum_bus", uv_l, uv_h)
        _add_cyl_quat(hat_dao_turban, (sx * 0.172, -0.068, 0.010), 0.095, 0.024, 0.010, 6, "poppy_scarlet", uv_l, uv_h)

    # 3. Hat_DaoCrown (Thầy Tào 5-peak ceremonial crown)
    hat_dao_crown = MeshPart()
    _add_cyl_quat(hat_dao_crown, (0.0, -0.006, 0.0), 0.068, 0.122, 0.122, 12, "tay_indigo_cloth", uv_l, uv_h)
    _add_torus(hat_dao_crown, (0.0, -0.036, 0.0), 0.123, 0.011, 12, 5, "turmeric_gold", uv_l, uv_h)
    _add_torus(hat_dao_crown, (0.0, 0.026, 0.0), 0.125, 0.011, 12, 5, "turmeric_gold", uv_l, uv_h)
    for p in range(-2, 3):
        yaw = p * 27.0
        q_p = _quat_from_euler_xyz(-18.0, yaw, 0.0)
        q_y = _quat_from_euler_xyz(0.0, yaw, 0.0)
        peak_h = 0.105 if p == 0 else (0.092 if abs(p) == 1 else 0.078)
        pos = _rot_vec_q((0.0, 0.056, 0.118), q_y)
        hat_dao_crown.add_oriented_box(pos, (0.072, peak_h, 0.016), "tay_dao_brocade_star", quat=q_p, is_tile=True, repeat_m=0.14)
        hat_dao_crown.add_oriented_box((pos[0], pos[1] + peak_h * 0.45, pos[2]), (0.076, 0.012, 0.018), "turmeric_gold", quat=q_p)
    _add_cyl_quat(hat_dao_crown, (0.0, 0.095, 0.0), 0.088, 0.022, 0.004, 8, "turmeric_gold", uv_l, uv_h)
    for sx in (-1.0, 1.0):
        hat_dao_crown.add_oriented_box((sx * 0.124, -0.095, -0.022), (0.024, 0.185, 0.008), "tay_dao_brocade_star", is_tile=True, repeat_m=0.18)

    # 4. Hat_TayIndigoScarf (Khăn Chàm)
    hat_tay_scarf = MeshPart()
    _add_ellipsoid_rot(hat_tay_scarf, (0.0, -0.020, 0.004), (0.132, 0.068, 0.136), 6, 10, "tay_indigo_cloth", uv_l, uv_h, ao_bot=0.72, ao_top=0.92)
    _add_torus(hat_tay_scarf, (0.0, -0.036, 0.008), 0.126, 0.028, 12, 6, "tay_indigo_cloth", uv_l, uv_h, quat=_quat_from_euler_xyz(4.0, 0.0, -2.0))
    _add_torus(hat_tay_scarf, (0.002, -0.022, 0.010), 0.124, 0.022, 12, 6, "evn_stator_blue", uv_l, uv_h, quat=_quat_from_euler_xyz(2.0, 8.0, 3.0))
    _add_ellipsoid_rot(hat_tay_scarf, (0.0, -0.060, -0.120), (0.038, 0.028, 0.028), 4, 6, "tay_indigo_cloth", uv_l, uv_h)
    _add_cyl_quat(hat_tay_scarf, (0.084, -0.032, -0.090), 0.125, 0.005, 0.005, 6, "aluminum_bus", uv_l, uv_h, quat=_quat_from_euler_xyz(8.0, -18.0, 68.0), uv1=(0.0, 0.50))

    # 5. Hat_HardHat (EVN safety helmet)
    hat_hard_hat = MeshPart()
    _add_ellipsoid_rot(hat_hard_hat, (0.0, 0.006, -0.004), (0.130, 0.078, 0.138), 6, 12, "safety_yellow", uv_l, uv_h, ao_bot=0.78, ao_top=1.0)
    _add_torus(hat_hard_hat, (0.0, -0.022, 0.0), 0.130, 0.012, 12, 5, "safety_yellow", uv_l, uv_h)
    hat_hard_hat.add_oriented_box((0.0, -0.026, 0.134), (0.180, 0.015, 0.076), "safety_yellow", quat=_quat_from_euler_xyz(10.0, 0.0, 0.0))
    hat_hard_hat.add_box(0.0, 0.074, -0.004, 0.032, 0.024, 0.228, "safety_yellow")
    _add_ellipsoid_rot(hat_hard_hat, (0.0, 0.026, 0.134), (0.016, 0.016, 0.008), 4, 6, "dao_crimson_trim", uv_l, uv_h)

    # 6. Prop_GuiTeaBasket (local origin at BackPackSocket)
    gui_basket = MeshPart()
    gui_tilt = _quat_from_euler_xyz(-8.0, 0.0, 0.0)
    gui_rings = [
        [_rot_vec_q((math.cos(math.tau * s / 12) * r_v, ly, math.sin(math.tau * s / 12) * r_v - 0.095), gui_tilt) for s in range(12)]
        for r_v, ly in ((0.088, -0.155), (0.115, -0.03), (0.142, 0.165))
    ]
    _add_smooth_loft(
        gui_basket, rings=gui_rings,
        ring_colors=[(0.66, 0.0, 0.0, 0.0), (0.82, 0.0, 0.0, 0.0), (0.94, 0.0, 0.0, 0.0)],
        uv_rect=TILE_UV_RECTS["woven_rattan_gui"], cap_start=True, cap_end=False,
    )
    _add_torus(gui_basket, (0.0, -0.150, -0.074), 0.088, 0.012, 10, 4, "dark_teak_timber", uv_l, uv_h, quat=gui_tilt)
    _add_torus(gui_basket, (0.0, 0.175, -0.118), 0.142, 0.013, 12, 5, "dark_teak_timber", uv_l, uv_h, quat=gui_tilt)
    _add_ellipsoid_rot(gui_basket, (0.0, 0.178, -0.118), (0.120, 0.048, 0.106), 5, 8, "deep_viridian", uv_l, uv_h)
    _add_ellipsoid_rot(gui_basket, (-0.04, 0.206, -0.108), (0.052, 0.030, 0.048), 4, 6, "emerald_rice_blade", uv_l, uv_h)
    _add_ellipsoid_rot(gui_basket, (0.045, 0.202, -0.128), (0.048, 0.028, 0.046), 4, 6, "spring_meadow", uv_l, uv_h)
    for sx in (-1.0, 1.0):
        gui_basket.add_tube_along_polyline(
            [(sx * 0.086, 0.14, -0.05), (sx * 0.088, 0.18, 0.04), (sx * 0.088, 0.08, 0.11), (sx * 0.088, -0.10, 0.08)],
            0.011, 0.010, 5, "oiled_leather", vcol=(0.82, 0.0, 0.0, 0.0),
        )

    # 7. Prop_NightLantern (bamboo stick + suspended oiled-silk amber lantern with COLOR_0.a = 0.96)
    night_lantern = MeshPart()
    night_lantern.add_tube_along_polyline(
        [(0.0, 0.0, -0.04), (0.0, 0.03, 0.08), (0.0, 0.075, 0.235)],
        0.008, 0.006, 5, "warm_bamboo", vcol=(0.88, 0.0, 0.0, 0.0),
    )
    night_lantern.add_tube_along_polyline(
        [(0.0, 0.075, 0.235), (0.0, 0.02, 0.235)],
        0.003, 0.003, 4, "oiled_leather", vcol=(0.80, 0.0, 0.0, 0.0),
    )
    _add_cyl_quat(night_lantern, (0.0, 0.002, 0.235), 0.032, 0.072, 0.015, 8, "terracotta_roof", uv_l, uv_h, vcol=(0.88, 0.0, 0.0, 0.0))
    # Glowing lantern silk globe: strictly COLOR_0.a = 0.96
    night_lantern.add_lathe_y(
        0.0, 0.235,
        [(0.002, -0.120), (0.044, -0.112), (0.056, -0.062), (0.048, -0.014), (0.002, -0.010)],
        10, "lantern_amber", cap_bottom=True, cap_top=True, vcol=(1.0, 0.0, 0.0, 0.96),
    )
    _add_torus(night_lantern, (0.0, -0.014, 0.235), 0.050, 0.007, 8, 4, "dark_teak_timber", uv_l, uv_h)
    _add_torus(night_lantern, (0.0, -0.112, 0.235), 0.046, 0.007, 8, 4, "dark_teak_timber", uv_l, uv_h)
    _add_cyl_quat(night_lantern, (0.0, -0.145, 0.235), 0.055, 0.004, 0.016, 6, "dao_crimson_trim", uv_l, uv_h)

    # 8. Prop_DanTinh (Tày 3-string bottle-gourd lute)
    dan_tinh = MeshPart()
    _add_ellipsoid_rot(dan_tinh, (0.01, -0.035, 0.045), (0.078, 0.072, 0.058), 6, 10, "golden_maize", uv_l, uv_h)
    _add_cyl_quat(dan_tinh, (0.01, -0.035, 0.098), 0.008, 0.065, 0.065, 10, "warm_bamboo", uv_l, uv_h, quat=_quat_from_euler_xyz(90.0, 0.0, 0.0))
    _add_cyl_quat(dan_tinh, (-0.175, 0.195, 0.068), 0.62, 0.011, 0.009, 6, "dark_teak_timber", uv_l, uv_h, quat=_quat_from_euler_xyz(0.0, 0.0, 38.0))
    _add_torus(dan_tinh, (-0.375, 0.445, 0.082), 0.026, 0.009, 8, 4, "dark_teak_timber", uv_l, uv_h, axis="z", arc_rad=math.pi)
    for s in (-1, 0, 1):
        _add_cyl_quat(dan_tinh, (-0.165 + s * 0.006, 0.178, 0.098), 0.56, 0.0018, 0.0018, 4, "blossom_ivory", uv_l, uv_h, quat=_quat_from_euler_xyz(3.0, 0.0, 38.0))
    _add_cyl_quat(dan_tinh, (-0.395, 0.375, 0.095), 0.095, 0.018, 0.004, 6, "dao_crimson_trim", uv_l, uv_h)

    # 9. Prop_ForgeHammer (cross-peen blacksmith hammer)
    forge_hammer = MeshPart()
    _add_cyl_quat(forge_hammer, (0.0, 0.004, 0.095), 0.31, 0.012, 0.011, 6, "dark_teak_timber", uv_l, uv_h, quat=_quat_from_euler_xyz(86.0, 0.0, 0.0))
    forge_hammer.add_box(0.0, -0.002, 0.232, 0.048, 0.076, 0.048, "forged_charcoal_iron", vcol=(0.82, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    forge_hammer.add_box(0.0, -0.043, 0.232, 0.046, 0.010, 0.046, "aluminum_bus", vcol=(0.94, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
    _add_cyl_quat(forge_hammer, (0.0, 0.052, 0.232), 0.036, 0.022, 0.006, 6, "forged_charcoal_iron", uv_l, uv_h, uv1=(0.0, 0.50))

    # 10. Prop_BambooFishingRod (jointed bamboo rod + cork grip + line & bobber)
    fishing_rod = MeshPart()
    fishing_rod.add_tube_along_polyline(
        [(0.0, -0.01, -0.14), (0.0, 0.0, 0.0), (0.0, 0.08, 0.45), (0.0, 0.20, 0.98), (0.0, 0.30, 1.48)],
        0.013, 0.003, 5, "warm_bamboo", vcol=(0.92, 0.0, 0.0, 0.0),
    )
    _add_cyl_quat(fishing_rod, (0.0, -0.005, -0.06), 0.14, 0.016, 0.015, 6, "oiled_leather", uv_l, uv_h, quat=_quat_from_euler_xyz(85.0, 0.0, 0.0))
    fishing_rod.add_tube_along_polyline(
        [(0.0, 0.30, 1.48), (0.0, 0.06, 1.50), (0.0, -0.22, 1.50)],
        0.002, 0.002, 4, "blossom_ivory", vcol=(0.90, 0.0, 0.0, 0.0),
    )
    _add_ellipsoid_rot(fishing_rod, (0.0, -0.22, 1.50), (0.012, 0.022, 0.012), 4, 6, "poppy_scarlet", uv_l, uv_h)

    # 11. Prop_TeaPaddle (Shan Tuyết roasting paddle)
    tea_paddle = MeshPart()
    _add_cyl_quat(tea_paddle, (0.0, 0.005, 0.145), 0.40, 0.010, 0.010, 6, "warm_bamboo", uv_l, uv_h, quat=_quat_from_euler_xyz(82.0, 0.0, 0.0))
    tea_paddle.add_oriented_box((0.0, -0.024, 0.365), (0.105, 0.014, 0.165), "dark_teak_timber", quat=_quat_from_euler_xyz(-10.0, 0.0, 0.0))
    _add_ellipsoid_rot(tea_paddle, (-0.018, -0.014, 0.355), (0.018, 0.008, 0.015), 3, 5, "emerald_rice_blade", uv_l, uv_h)
    _add_ellipsoid_rot(tea_paddle, (0.016, -0.014, 0.382), (0.016, 0.008, 0.014), 3, 5, "backlit_foliage", uv_l, uv_h)

    # 12. Prop_WineLadle (bamboo Rượu Men Lá ladle)
    wine_ladle = MeshPart()
    _add_cyl_quat(wine_ladle, (0.0, -0.010, 0.16), 0.46, 0.009, 0.008, 6, "warm_bamboo", uv_l, uv_h, quat=_quat_from_euler_xyz(84.0, 0.0, 0.0))
    _add_torus(wine_ladle, (0.0, -0.005, 0.11), 0.011, 0.004, 6, 4, "oiled_leather", uv_l, uv_h, quat=_quat_from_euler_xyz(84.0, 0.0, 0.0))
    _add_cyl_quat(wine_ladle, (0.0, -0.050, 0.385), 0.082, 0.036, 0.038, 8, "warm_bamboo", uv_l, uv_h)
    _add_cyl_quat(wine_ladle, (0.0, -0.016, 0.385), 0.010, 0.032, 0.032, 8, "golden_maize", uv_l, uv_h)

    return (
        "character_headgear_props_pack.glb",
        "docs/na_hang_ghibli_refs/ghibli_tay_dao_characters",
        [
            GlbNodeSpec(
                name="CharacterHeadgearPropsPackRoot",
                children=[
                    GlbNodeSpec(
                        name="HeadHatSocket",
                        children=[
                            GlbNodeSpec(name="Hat_NonLa", mesh=hat_non_la),
                            GlbNodeSpec(name="Hat_DaoTurban", mesh=hat_dao_turban),
                            GlbNodeSpec(name="Hat_DaoCrown", mesh=hat_dao_crown),
                            GlbNodeSpec(name="Hat_TayIndigoScarf", mesh=hat_tay_scarf),
                            GlbNodeSpec(name="Hat_HardHat", mesh=hat_hard_hat),
                        ],
                    ),
                    GlbNodeSpec(
                        name="BackPackSocket",
                        children=[GlbNodeSpec(name="Prop_GuiTeaBasket", mesh=gui_basket)],
                    ),
                    GlbNodeSpec(
                        name="HandPropSocket",
                        children=[
                            GlbNodeSpec(name="Prop_NightLantern", mesh=night_lantern),
                            GlbNodeSpec(name="Prop_DanTinh", mesh=dan_tinh),
                            GlbNodeSpec(name="Prop_ForgeHammer", mesh=forge_hammer),
                            GlbNodeSpec(name="Prop_BambooFishingRod", mesh=fishing_rod),
                            GlbNodeSpec(name="Prop_TeaPaddle", mesh=tea_paddle),
                            GlbNodeSpec(name="Prop_WineLadle", mesh=wine_ladle),
                        ],
                    ),
                ],
            )
        ],
    )


# =============================================================================
# 2. Seven Low-Poly Smooth-Normal Articulated Fauna GLBs (COLOR_0.a = 0.0)
# =============================================================================

def _build_grounded_quadruped_leg(
    MeshPart: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
    pivot_y: float,
    r_hip: float,
    r_knee: float,
    r_hoof: float,
    knee_z: float,
    hoof_h: float,
    coat_swatch: str,
    hoof_swatch: str,
    sock_swatch: str | None = None,
    sides: int = 7,
    inward_hip_x: float = 0.0,
    hip_tuck_y: float = 0.0,
) -> Any:
    """Smooth organic quadruped limb with blended flared haunch/shoulder tucked seamlessly into torso and foot flush at y = -pivot_y."""
    leg = MeshPart()
    ankle_y = -pivot_y + hoof_h * 0.88
    top_y = hip_tuck_y if hip_tuck_y > 0.0 else (r_hip * 1.15)
    pts = [
        (inward_hip_x, top_y, 0.0),
        (0.0, -pivot_y * 0.45, knee_z),
        (0.0, ankle_y, 0.005),
    ]
    leg.add_curved_tube(
        pts=pts, radii=[r_hip * 1.16, r_knee, r_hoof * 0.82],
        sides=sides, swatch=coat_swatch, ao_start=0.88, ao_end=0.74, cap_start=True, cap_end=False,
    )
    if sock_swatch is not None:
        leg.add_curved_tube(
            pts=[(0.0, -pivot_y * 0.62, knee_z * 0.55), (0.0, ankle_y, 0.006)],
            radii=[r_knee * 0.96, r_hoof * 0.88],
            sides=sides, swatch=sock_swatch, ao_start=0.84, ao_end=0.90, cap_start=False, cap_end=False,
        )
    # Grounded hoof/paw pad flush at local y = -pivot_y -> world y = 0.000m
    leg.add_lathe_y(
        0.0, 0.008,
        [(r_hoof * 1.05, -pivot_y), (r_hoof * 0.90, -pivot_y + hoof_h)],
        sides, hoof_swatch, cap_bottom=True, cap_top=True, vcol=(0.68, 0.0, 0.0, 0.0),
    )
    return leg


def _add_creature_eyes(
    part: Any,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
    half_x: float,
    ey: float,
    ez: float,
    r_eye: float,
) -> None:
    for sx in (-1.0, 1.0):
        _add_ellipsoid_rot(part, (sx * half_x, ey, ez), (r_eye, r_eye * 1.05, r_eye * 0.92), 2, 4, "soot_charcoal", uv_l, uv_h, ao_bot=0.95, ao_top=1.0)
        _add_ellipsoid_rot(part, (sx * (half_x + r_eye * 0.25), ey + r_eye * 0.32, ez + r_eye * 0.58), (r_eye * 0.34, r_eye * 0.34, r_eye * 0.26), 2, 3, "blossom_ivory", uv_l, uv_h, ao_bot=1.0, ao_top=1.0)


def _build_fauna_water_buffalo(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
) -> tuple[str, str, list[Any]]:
    """Overhauled `fauna_water_buffalo.glb` (650-950 tris): smooth 10-sided barrel torso, seamless tucked haunches/shoulders,
    larger expressive Ghibli head, sweeping crescent horns, brass nose-ring, 6 pivots + EgretPerchSocket."""
    buf_body = MeshPart()
    _add_spine_torse(
        buf_body,
        stations=[
            (-0.88, 1.04, 0.14, 0.14, 0.12),
            (-0.68, 1.06, 0.35, 0.36, 0.34),
            (-0.22, 1.08, 0.43, 0.41, 0.44),
            (0.26, 1.14, 0.42, 0.45, 0.44),
            (0.62, 1.11, 0.33, 0.35, 0.34),
            (0.78, 1.07, 0.20, 0.21, 0.20),
        ],
        radial_segs=10,
        swatch="forged_charcoal_iron",
        swatch_uv_lookup=uv_l,
        swatch_uv_half=uv_h,
        ao_bot=0.66,
        ao_top=0.98,
    )
    # Muscular wither crest & white throat chevron
    _add_ellipsoid_rot(buf_body, (0.0, 1.26, 0.34), (0.26, 0.19, 0.26), 4, 6, "oxide_steel", uv_l, uv_h, ao_bot=0.82, ao_top=0.98)
    _add_torus(buf_body, (0.0, 0.94, 0.56), 0.25, 0.022, 6, 3, "terrazzo_cream_check", uv_l, uv_h, axis="y", quat=_quat_from_euler_xyz(-55.0, 0.0, 0.0), arc_rad=math.pi)

    buf_head = MeshPart()
    # Thick muscular neck blending seamlessly into shoulders + larger expressive head & broad muzzle
    buf_head.add_curved_tube(
        pts=[(0.0, -0.02, -0.10), (0.0, 0.04, 0.14), (0.0, 0.07, 0.36)],
        radii=[0.29, 0.25, 0.20], sides=7, swatch="forged_charcoal_iron", ao_start=0.80, ao_end=0.90, cap_start=True, cap_end=True,
    )
    _add_ellipsoid_rot(
        buf_head, (0.0, 0.06, 0.50), (0.21, 0.20, 0.25), 4, 7, "oxide_steel", uv_l, uv_h,
        quat=_quat_from_euler_xyz(20.0, 0.0, 0.0), ao_bot=0.78, ao_top=0.98,
    )
    _add_ellipsoid_rot(
        buf_head, (0.0, -0.06, 0.70), (0.15, 0.11, 0.13), 4, 5, "soot_charcoal", uv_l, uv_h,
        quat=_quat_from_euler_xyz(16.0, 0.0, 0.0), ao_bot=0.74, ao_top=0.92,
    )
    _add_torus(buf_head, (0.0, -0.11, 0.79), 0.056, 0.012, 7, 3, "turmeric_gold", uv_l, uv_h, axis="z", uv1=(0.0, 0.50))
    _add_creature_eyes(buf_head, uv_l, uv_h, 0.175, 0.12, 0.54, 0.028)

    for sx in (-1.0, 1.0):
        _add_ellipsoid_rot(
            buf_head, (sx * 0.23, 0.08, 0.38), (0.105, 0.038, 0.052), 3, 5, "forged_charcoal_iron", uv_l, uv_h,
            quat=_quat_from_euler_xyz(0.0, -sx * 18.0, -sx * 16.0),
        )
        # Wide sweeping crescent water-buffalo horns (smooth 6-sided curve)
        buf_head.add_curved_tube(
            pts=[
                (sx * 0.15, 0.19, 0.40),
                (sx * 0.42, 0.22, 0.28),
                (sx * 0.62, 0.34, 0.08),
                (sx * 0.50, 0.50, -0.10),
            ],
            radii=[0.068, 0.050, 0.030, 0.008],
            sides=6, swatch="sandstone_linen", ao_start=0.78, ao_end=0.98, cap_start=True, cap_end=True,
        )

    buf_tail = MeshPart()
    buf_tail.add_curved_tube(
        pts=[(0.0, 0.02, 0.02), (0.0, -0.26, -0.06), (0.0, -0.54, -0.09)],
        radii=[0.038, 0.025, 0.014], sides=4, swatch="forged_charcoal_iron", ao_start=0.86, ao_end=0.74, cap_start=True,
    )
    _add_ellipsoid_rot(buf_tail, (0.0, -0.60, -0.10), (0.040, 0.078, 0.040), 3, 4, "soot_charcoal", uv_l, uv_h)

    # Legs tucked seamlessly inward into torso flanks (x=±0.215, flared shoulder/haunch reaching +0.18m inside belly!)
    leg_fl = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.78, 0.126, 0.082, 0.084, -0.015, 0.085, "forged_charcoal_iron", "soot_charcoal", sides=7, inward_hip_x=0.055, hip_tuck_y=0.18)
    leg_fr = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.78, 0.126, 0.082, 0.084, -0.015, 0.085, "forged_charcoal_iron", "soot_charcoal", sides=7, inward_hip_x=-0.055, hip_tuck_y=0.18)
    leg_bl = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.78, 0.138, 0.084, 0.084, -0.050, 0.085, "forged_charcoal_iron", "soot_charcoal", sides=7, inward_hip_x=0.055, hip_tuck_y=0.18)
    leg_br = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.78, 0.138, 0.084, 0.084, -0.050, 0.085, "forged_charcoal_iron", "soot_charcoal", sides=7, inward_hip_x=-0.055, hip_tuck_y=0.18)

    return (
        "fauna_water_buffalo.glb",
        "docs/na_hang_ghibli_refs/nahang_water_buffalo_dog",
        [
            GlbNodeSpec(
                name="WaterBuffaloRoot",
                mesh=buf_body,
                children=[
                    GlbNodeSpec(name="HeadPivot", translation=(0.0, 1.07, 0.56), mesh=buf_head),
                    GlbNodeSpec(name="TailPivot", translation=(0.0, 1.10, -0.82), mesh=buf_tail),
                    GlbNodeSpec(name="FrontLegL", translation=(-0.215, 0.78, 0.44), mesh=leg_fl),
                    GlbNodeSpec(name="FrontLegR", translation=(0.215, 0.78, 0.44), mesh=leg_fr),
                    GlbNodeSpec(name="BackLegL", translation=(-0.215, 0.78, -0.54), mesh=leg_bl),
                    GlbNodeSpec(name="BackLegR", translation=(0.215, 0.78, -0.54), mesh=leg_br),
                    GlbNodeSpec(name="EgretPerchSocket", translation=(0.0, 1.44, 0.12)),
                ],
            )
        ],
    )


def _build_fauna_bac_ha_dog(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
) -> tuple[str, str, list[Any]]:
    """Overhauled `fauna_bac_ha_dog.glb` (400-650 tris): warm natural golden-cream fur (palm_thatch + sandstone_linen, ZERO neon orange!),
    smooth 8-sided fluffy torso, blended legs, perked fox-ears, curled plumed tail."""
    dog_body = MeshPart()
    _add_spine_torse(
        dog_body,
        stations=[
            (-0.28, 0.36, 0.068, 0.068, 0.064),
            (-0.16, 0.37, 0.132, 0.132, 0.122),
            (0.02, 0.39, 0.146, 0.145, 0.140),
            (0.18, 0.41, 0.140, 0.142, 0.148),
            (0.25, 0.41, 0.095, 0.102, 0.092),
        ],
        radial_segs=8, swatch="palm_thatch", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h, ao_bot=0.72, ao_top=0.98,
    )
    # Fluffy golden-cream Bắc Hà chest ruff blending softly into coat
    _add_ellipsoid_rot(
        dog_body, (0.0, 0.41, 0.19), (0.148, 0.138, 0.122), 4, 6, "sandstone_linen", uv_l, uv_h,
        quat=_quat_from_euler_xyz(-22.0, 0.0, 0.0), ao_bot=0.84, ao_top=0.98,
    )

    dog_head = MeshPart()
    dog_head.add_curved_tube(
        pts=[(0.0, -0.02, -0.04), (0.0, 0.08, 0.06)],
        radii=[0.108, 0.086], sides=5, swatch="sandstone_linen", ao_start=0.84, ao_end=0.94, cap_start=True,
    )
    _add_ellipsoid_rot(dog_head, (0.0, 0.12, 0.09), (0.110, 0.102, 0.112), 4, 6, "palm_thatch", uv_l, uv_h, ao_bot=0.82, ao_top=0.98)
    dog_head.add_curved_tube(
        pts=[(0.0, 0.102, 0.145), (0.0, 0.096, 0.21), (0.0, 0.092, 0.255)],
        radii=[0.056, 0.038, 0.022], sides=5, swatch="sandstone_linen", ao_start=0.88, ao_end=0.97, cap_start=True, cap_end=True,
    )
    _add_ellipsoid_rot(dog_head, (0.0, 0.098, 0.266), (0.021, 0.017, 0.017), 2, 4, "soot_charcoal", uv_l, uv_h)
    _add_ellipsoid_rot(dog_head, (0.0, 0.070, 0.215), (0.018, 0.008, 0.030), 2, 3, "cosmos_coral_pink", uv_l, uv_h, quat=_quat_from_euler_xyz(24.0, 0.0, 0.0))
    _add_creature_eyes(dog_head, uv_l, uv_h, 0.058, 0.136, 0.178, 0.019)
    for sx in (-1.0, 1.0):
        _add_cyl_quat(
            dog_head, (sx * 0.066, 0.225, 0.074), 0.092, 0.036, 0.007, 5, "warm_bamboo", uv_l, uv_h,
            quat=_quat_from_euler_xyz(10.0, 0.0, -sx * 16.0),
        )

    dog_tail = MeshPart()
    dog_tail.add_curved_tube(
        pts=[(0.0, -0.01, 0.02), (0.0, 0.08, -0.08), (0.0, 0.165, -0.055), (0.0, 0.155, 0.04)],
        radii=[0.042, 0.058, 0.054, 0.028], sides=5, swatch="sandstone_linen", ao_start=0.82, ao_end=0.98, cap_start=True, cap_end=True,
    )

    leg_fl = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.34, 0.046, 0.030, 0.031, 0.0, 0.035, "palm_thatch", "sandstone_linen", "sandstone_linen", sides=6, inward_hip_x=0.024, hip_tuck_y=0.075)
    leg_fr = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.34, 0.046, 0.030, 0.031, 0.0, 0.035, "palm_thatch", "sandstone_linen", "sandstone_linen", sides=6, inward_hip_x=-0.024, hip_tuck_y=0.075)
    leg_bl = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.34, 0.052, 0.031, 0.031, -0.026, 0.035, "palm_thatch", "sandstone_linen", "sandstone_linen", sides=6, inward_hip_x=0.024, hip_tuck_y=0.075)
    leg_br = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.34, 0.052, 0.031, 0.031, -0.026, 0.035, "palm_thatch", "sandstone_linen", "sandstone_linen", sides=6, inward_hip_x=-0.024, hip_tuck_y=0.075)

    return (
        "fauna_bac_ha_dog.glb",
        "docs/na_hang_ghibli_refs/nahang_water_buffalo_dog",
        [
            GlbNodeSpec(
                name="BacHaDogRoot",
                mesh=dog_body,
                children=[
                    GlbNodeSpec(name="HeadPivot", translation=(0.0, 0.41, 0.21), mesh=dog_head),
                    GlbNodeSpec(name="TailPivot", translation=(0.0, 0.40, -0.24), mesh=dog_tail),
                    GlbNodeSpec(name="LegFL", translation=(-0.076, 0.34, 0.15), mesh=leg_fl),
                    GlbNodeSpec(name="LegFR", translation=(0.076, 0.34, 0.15), mesh=leg_fr),
                    GlbNodeSpec(name="LegBL", translation=(-0.076, 0.34, -0.17), mesh=leg_bl),
                    GlbNodeSpec(name="LegBR", translation=(0.076, 0.34, -0.17), mesh=leg_br),
                ],
            )
        ],
    )


def _build_fauna_tonkin_monkey(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
) -> tuple[str, str, list[Any]]:
    """Overhauled `fauna_tonkin_monkey.glb` (`Voọc Mũi Hếch`, 420-680 tris): rounded organic torso & 6-sided curved limbs
    (zero Minecraft prism sticks!), graceful 5-point S-curved langur tail, expressive cream ruff & upturned snub nose."""
    mk_body = MeshPart()
    mk_body.add_curved_tube(
        pts=[(0.0, 0.19, -0.06), (0.0, 0.36, -0.01), (0.0, 0.54, 0.05)],
        radii=[0.102, 0.120, 0.080], sides=7, swatch="soot_charcoal", ao_start=0.74, ao_end=0.92, cap_start=True, cap_end=True,
    )
    _add_ellipsoid_rot(
        mk_body, (0.0, 0.45, 0.064), (0.118, 0.114, 0.086), 4, 6, "blossom_ivory", uv_l, uv_h,
        quat=_quat_from_euler_xyz(-16.0, 0.0, 0.0), ao_bot=0.86, ao_top=0.98,
    )
    _add_ellipsoid_rot(mk_body, (0.0, 0.53, 0.088), (0.058, 0.038, 0.048), 2, 4, "warm_bamboo", uv_l, uv_h)

    mk_head = MeshPart()
    _add_ellipsoid_rot(mk_head, (0.0, 0.064, 0.018), (0.096, 0.094, 0.090), 4, 6, "blossom_ivory", uv_l, uv_h, ao_bot=0.86, ao_top=0.98)
    _add_ellipsoid_rot(mk_head, (0.0, 0.145, 0.008), (0.040, 0.028, 0.038), 2, 4, "blossom_ivory", uv_l, uv_h)
    _add_ellipsoid_rot(mk_head, (0.0, 0.072, -0.022), (0.088, 0.080, 0.076), 3, 4, "soot_charcoal", uv_l, uv_h)
    _add_ellipsoid_rot(mk_head, (0.0, 0.058, 0.086), (0.066, 0.054, 0.030), 3, 5, "warm_skin_tone", uv_l, uv_h)
    _add_ellipsoid_rot(
        mk_head, (0.0, 0.065, 0.108), (0.022, 0.024, 0.022), 2, 4, "blossom_ivory", uv_l, uv_h,
        quat=_quat_from_euler_xyz(-32.0, 0.0, 0.0),
    )
    _add_ellipsoid_rot(mk_head, (0.0, 0.030, 0.098), (0.030, 0.016, 0.018), 2, 4, "cosmos_coral_pink", uv_l, uv_h)
    _add_creature_eyes(mk_head, uv_l, uv_h, 0.035, 0.074, 0.098, 0.015)
    for sx in (-1.0, 1.0):
        _add_ellipsoid_rot(mk_head, (sx * 0.092, 0.068, 0.008), (0.015, 0.024, 0.022), 2, 4, "soot_charcoal", uv_l, uv_h)

    # Graceful smooth S-curved langur tail (5 spline stations, 5 sides — silky arch, zero sharp kink!)
    mk_tail = MeshPart()
    mk_tail.add_curved_tube(
        pts=[
            (0.0, 0.0, 0.02),
            (0.0, 0.08, -0.18),
            (0.0, 0.22, -0.34),
            (0.0, 0.30, -0.50),
            (0.0, 0.28, -0.64),
        ],
        radii=[0.034, 0.028, 0.023, 0.017, 0.013],
        sides=5, swatch="soot_charcoal", ao_start=0.80, ao_end=0.92, cap_start=True, cap_end=True,
    )
    _add_ellipsoid_rot(mk_tail, (0.0, 0.275, -0.66), (0.018, 0.018, 0.024), 2, 4, "blossom_ivory", uv_l, uv_h)

    # Organic curved 6-sided arms & legs tucked seamlessly inside shoulders/hips (zero straight boxy sticks!)
    arm_l = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.49, 0.044, 0.032, 0.034, 0.055, 0.035, "soot_charcoal", "blossom_ivory", "blossom_ivory", sides=6, inward_hip_x=0.048, hip_tuck_y=0.052)
    arm_r = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.49, 0.044, 0.032, 0.034, 0.055, 0.035, "soot_charcoal", "blossom_ivory", "blossom_ivory", sides=6, inward_hip_x=-0.048, hip_tuck_y=0.052)
    leg_l = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.24, 0.048, 0.035, 0.038, 0.038, 0.035, "soot_charcoal", "blossom_ivory", "blossom_ivory", sides=6, inward_hip_x=0.032, hip_tuck_y=0.055)
    leg_r = _build_grounded_quadruped_leg(MeshPart, uv_l, uv_h, 0.24, 0.048, 0.035, 0.038, 0.038, 0.035, "soot_charcoal", "blossom_ivory", "blossom_ivory", sides=6, inward_hip_x=-0.032, hip_tuck_y=0.055)

    return (
        "fauna_tonkin_monkey.glb",
        "docs/na_hang_ghibli_refs/nahang_monkeys_wildlife",
        [
            GlbNodeSpec(
                name="TonkinMonkeyRoot",
                mesh=mk_body,
                children=[
                    GlbNodeSpec(name="HeadPivot", translation=(0.0, 0.56, 0.068), mesh=mk_head),
                    GlbNodeSpec(name="TailPivot", translation=(0.0, 0.22, -0.08), mesh=mk_tail),
                    GlbNodeSpec(name="ArmL", translation=(-0.082, 0.49, 0.050), mesh=arm_l),
                    GlbNodeSpec(name="ArmR", translation=(0.082, 0.49, 0.050), mesh=arm_r),
                    GlbNodeSpec(name="LegL", translation=(-0.068, 0.24, -0.025), mesh=leg_l),
                    GlbNodeSpec(name="LegR", translation=(0.068, 0.24, -0.025), mesh=leg_r),
                ],
            )
        ],
    )


def _add_cambered_bird_wing(
    part: Any,
    side_sign: float,
    span: float,
    root_chord: float,
    tip_chord: float,
    sweep_back: float,
    swatch_upper: str,
    swatch_tip: str | None,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
    ao_val: float = 0.94,
    sss: float = 0.0,
    arch_y: float = 0.022,
    tip_droop_y: float = -0.012,
) -> None:
    """Graceful 4-station cambered heron/swallow airfoil wing with organic elbow arch and clean flank seating."""
    stations = [
        (0.002 * side_sign, 0.004, 0.0, root_chord, 0.024, swatch_upper),
        (0.36 * side_sign * span, arch_y, -sweep_back * 0.24, root_chord * 0.90, 0.018, swatch_upper),
        (0.72 * side_sign * span, arch_y * 0.55, -sweep_back * 0.62, root_chord * 0.62, 0.011, swatch_upper),
        (1.00 * side_sign * span, tip_droop_y, -sweep_back, tip_chord, 0.005, swatch_tip or swatch_upper),
    ]
    rings: list[list[tuple[float, float, float]]] = []
    cols: list[tuple[float, float, float, float]] = []
    for x, cy, cz, chord, thick, _ in stations:
        hc, ht = chord * 0.5, thick * 0.5
        rings.append([
            (x, cy, cz + hc),
            (x, cy + ht, cz + hc * 0.15),
            (x, cy, cz - hc),
            (x, cy - ht * 0.55, cz),
        ])
        cols.append((ao_val, 0.0, sss, 0.0))
    _add_smooth_loft(
        part, rings=rings, ring_colors=cols,
        swatch=swatch_upper, swatch_uv_lookup=uv_l, swatch_uv_half=uv_h,
        cap_start=True, cap_end=True, closed_u=True,
    )


def _build_fauna_mountain_egret(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
) -> tuple[str, str, list[Any]]:
    """Overhauled `fauna_mountain_egret.glb` (320-520 tris): sleek 10-sided body, graceful S-neck, arched gull-wings that fold
    cleanly without body clipping under Unity's ±82° wading/perched rotation, and slender wading legs."""
    eg_body = MeshPart()
    _add_spine_torse(
        eg_body,
        stations=[
            (-0.28, 0.39, 0.022, 0.018, 0.016),
            (-0.14, 0.43, 0.088, 0.082, 0.084),
            (0.05, 0.45, 0.096, 0.094, 0.098),
            (0.22, 0.48, 0.044, 0.046, 0.046),
        ],
        radial_segs=10, swatch="blossom_ivory", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h, ao_bot=0.78, ao_top=1.0,
    )
    for sx in (-1.0, 1.0):
        eg_body.add_curved_tube(
            pts=[(sx * 0.048, 0.39, -0.01), (sx * 0.048, 0.20, -0.032), (sx * 0.048, 0.014, 0.0)],
            radii=[0.017, 0.011, 0.009], sides=6, swatch="forged_charcoal_iron", ao_start=0.82, ao_end=0.72,
        )
        eg_body.add_box(sx * 0.048, 0.007, 0.032, 0.015, 0.014, 0.074, "turmeric_gold", vcol=(0.88, 0.0, 0.0, 0.0))
        eg_body.add_oriented_box((sx * 0.064, 0.007, 0.024), (0.011, 0.014, 0.056), "turmeric_gold", quat=_quat_from_euler_xyz(0.0, sx * 24.0, 0.0), vcol=(0.88, 0.0, 0.0, 0.0))

    eg_neck = MeshPart()
    eg_neck.add_curved_tube(
        pts=[(0.0, -0.02, -0.02), (0.0, 0.08, 0.05), (0.0, 0.19, -0.02), (0.0, 0.34, 0.04)],
        radii=[0.042, 0.029, 0.023, 0.025], sides=7, swatch="blossom_ivory", ao_start=0.86, ao_end=0.98, cap_start=True,
    )
    _add_ellipsoid_rot(eg_neck, (0.0, 0.35, 0.058), (0.027, 0.025, 0.044), 4, 7, "blossom_ivory", uv_l, uv_h)
    eg_neck.add_curved_tube(
        pts=[(0.0, 0.365, 0.03), (0.0, 0.33, -0.10)],
        radii=[0.007, 0.002], sides=4, swatch="blossom_ivory",
    )
    eg_neck.add_curved_tube(
        pts=[(0.0, 0.348, 0.086), (0.0, 0.342, 0.165), (0.0, 0.335, 0.240)],
        radii=[0.013, 0.008, 0.002], sides=5, swatch="industrial_ochre", ao_start=0.90, ao_end=0.98, cap_end=True,
    )
    _add_creature_eyes(eg_neck, uv_l, uv_h, 0.023, 0.356, 0.074, 0.008)

    # Graceful arched cambered wings positioned outside flank (x=±0.096, modest sweep_back=0.065) so Unity's ±82° fold hugs flanks with ZERO clipping!
    wing_l = MeshPart()
    _add_cambered_bird_wing(wing_l, -1.0, 0.48, 0.21, 0.055, 0.065, "blossom_ivory", "terrazzo_cream_check", uv_l, uv_h, arch_y=0.042, tip_droop_y=-0.028)
    wing_r = MeshPart()
    _add_cambered_bird_wing(wing_r, 1.0, 0.48, 0.21, 0.055, 0.065, "blossom_ivory", "terrazzo_cream_check", uv_l, uv_h, arch_y=0.042, tip_droop_y=-0.028)

    return (
        "fauna_mountain_egret.glb",
        "docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna",
        [
            GlbNodeSpec(
                name="MountainEgretRoot",
                mesh=eg_body,
                children=[
                    GlbNodeSpec(name="NeckPivot", translation=(0.0, 0.47, 0.20), mesh=eg_neck),
                    GlbNodeSpec(name="WingLeft", translation=(-0.096, 0.47, 0.045), mesh=wing_l),
                    GlbNodeSpec(name="WingRight", translation=(0.096, 0.47, 0.045), mesh=wing_r),
                ],
            )
        ],
    )


def _build_fauna_river_swallow(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
) -> tuple[str, str, list[Any]]:
    """Overhauled `fauna_river_swallow.glb` (160-280 tris): smooth 10-sided streamlined body, swept sickle wings, delicate forked tail."""
    sw_body = MeshPart()
    _add_spine_torse(
        sw_body,
        stations=[
            (-0.14, 0.0, 0.016, 0.015, 0.014),
            (-0.04, 0.005, 0.048, 0.040, 0.040),
            (0.08, 0.015, 0.044, 0.039, 0.039),
            (0.16, 0.025, 0.018, 0.018, 0.016),
        ],
        radial_segs=8, swatch="tay_indigo_cloth", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h, ao_bot=0.76, ao_top=0.98,
    )
    _add_ellipsoid_rot(sw_body, (0.0, -0.018, 0.01), (0.040, 0.024, 0.088), 3, 5, "blossom_ivory", uv_l, uv_h)
    _add_ellipsoid_rot(sw_body, (0.0, 0.008, 0.118), (0.029, 0.024, 0.032), 3, 5, "rotor_orange", uv_l, uv_h)
    _add_cyl_quat(sw_body, (0.0, 0.022, 0.168), 0.036, 0.010, 0.002, 4, "soot_charcoal", uv_l, uv_h, quat=_quat_from_euler_xyz(90.0, 0.0, 0.0))

    wing_l = MeshPart()
    _add_cambered_bird_wing(wing_l, -1.0, 0.35, 0.11, 0.026, 0.15, "tay_indigo_cloth", "soot_charcoal", uv_l, uv_h, arch_y=0.016, tip_droop_y=-0.010)
    wing_r = MeshPart()
    _add_cambered_bird_wing(wing_r, 1.0, 0.35, 0.11, 0.026, 0.15, "tay_indigo_cloth", "soot_charcoal", uv_l, uv_h, arch_y=0.016, tip_droop_y=-0.010)

    tail_fork = MeshPart()
    for sx in (-1.0, 1.0):
        tail_fork.add_curved_tube(
            pts=[(sx * 0.010, 0.0, 0.0), (sx * 0.036, 0.004, -0.095), (sx * 0.072, 0.008, -0.19)],
            radii=[0.014, 0.009, 0.003], sides=4, swatch="tay_indigo_cloth", ao_start=0.86, ao_end=0.94, cap_start=True, cap_end=True,
        )

    return (
        "fauna_river_swallow.glb",
        "docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna",
        [
            GlbNodeSpec(
                name="RiverSwallowRoot",
                mesh=sw_body,
                children=[
                    GlbNodeSpec(name="WingLeft", translation=(-0.036, 0.018, 0.02), mesh=wing_l),
                    GlbNodeSpec(name="WingRight", translation=(0.036, 0.018, 0.02), mesh=wing_r),
                    GlbNodeSpec(name="TailFork", translation=(0.0, 0.005, -0.13), mesh=tail_fork),
                ],
            )
        ],
    )


def _build_fauna_stream_duck(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
) -> tuple[str, str, list[Any]]:
    """Overhauled `fauna_stream_duck.glb` (220-380 tris): smooth 8-sided buoyant hull on y=0.000m waterline,
    ZERO chest triangle clipping, sleek sculpted folded wings, emerald drake head & ivory collar."""
    # Seamless two-zone waterfowl hull: rear sandstone body -> continuous chestnut front breast (ZERO overlapping clipping triangles!)
    dk_body = MeshPart()
    _add_spine_torse(
        dk_body,
        stations=[
            (-0.26, 0.135, 0.022, 0.018, 0.018),
            (-0.14, 0.098, 0.105, 0.092, 0.098),
            (0.03, 0.102, 0.124, 0.104, 0.102),
            (0.12, 0.108, 0.108, 0.096, 0.094),
        ],
        radial_segs=8, swatch="sandstone_linen", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h, ao_bot=0.72, ao_top=0.96,
    )
    _add_spine_torse(
        dk_body,
        stations=[
            (0.11, 0.108, 0.110, 0.098, 0.095),
            (0.18, 0.126, 0.088, 0.082, 0.076),
            (0.24, 0.148, 0.048, 0.046, 0.044),
        ],
        radial_segs=8, swatch="porcelain_brown", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h, ao_bot=0.78, ao_top=0.96,
    )

    dk_head = MeshPart()
    dk_head.add_curved_tube(
        pts=[(0.0, -0.02, -0.01), (0.0, 0.09, 0.02)],
        radii=[0.048, 0.034], sides=6, swatch="deep_viridian", ao_start=0.84, ao_end=0.96, cap_start=True,
    )
    _add_torus(dk_head, (0.0, 0.028, 0.005), 0.042, 0.007, 6, 3, "blossom_ivory", uv_l, uv_h)
    _add_ellipsoid_rot(dk_head, (0.0, 0.132, 0.025), (0.045, 0.043, 0.056), 3, 5, "deep_viridian", uv_l, uv_h)
    _add_ellipsoid_rot(dk_head, (0.0, 0.118, 0.094), (0.025, 0.012, 0.044), 2, 4, "sunflower_gold", uv_l, uv_h)
    _add_creature_eyes(dk_head, uv_l, uv_h, 0.036, 0.142, 0.046, 0.008)

    wing_l = MeshPart()
    _add_ellipsoid_rot(wing_l, (-0.014, -0.008, -0.035), (0.026, 0.054, 0.148), 3, 5, "warm_bamboo", uv_l, uv_h, quat=_quat_from_euler_xyz(4.0, -6.0, 0.0))
    _add_ellipsoid_rot(wing_l, (-0.030, -0.010, -0.055), (0.010, 0.024, 0.068), 2, 4, "scenic_bridge_teal", uv_l, uv_h)
    wing_r = MeshPart()
    _add_ellipsoid_rot(wing_r, (0.014, -0.008, -0.035), (0.026, 0.054, 0.148), 3, 5, "warm_bamboo", uv_l, uv_h, quat=_quat_from_euler_xyz(4.0, 6.0, 0.0))
    _add_ellipsoid_rot(wing_r, (0.030, -0.010, -0.055), (0.010, 0.024, 0.068), 2, 4, "scenic_bridge_teal", uv_l, uv_h)

    return (
        "fauna_stream_duck.glb",
        "docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna",
        [
            GlbNodeSpec(
                name="StreamDuckRoot",
                mesh=dk_body,
                children=[
                    GlbNodeSpec(name="HeadPivot", translation=(0.0, 0.17, 0.155), mesh=dk_head),
                    GlbNodeSpec(name="WingLeft", translation=(-0.108, 0.132, 0.0), mesh=wing_l),
                    GlbNodeSpec(name="WingRight", translation=(0.108, 0.132, 0.0), mesh=wing_r),
                ],
            )
        ],
    )


def _build_fauna_papilio_butterfly(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
) -> tuple[str, str, list[Any]]:
    """Overhauled `fauna_papilio_butterfly.glb` (60-120 tris): graceful curved scalloped emerald swallowtail wings
    hinged at (0,0,0) with COLOR_0.b = 0.65 translucency."""
    bf_body = MeshPart()
    bf_body.add_curved_tube(
        pts=[(0.0, 0.0, -0.052), (0.0, 0.002, -0.008), (0.0, 0.004, 0.028), (0.0, 0.005, 0.048)],
        radii=[0.004, 0.008, 0.010, 0.007], sides=5, swatch="cypress_viridian", ao_start=0.84, ao_end=0.94, cap_start=True, cap_end=True,
    )
    for sx in (-1.0, 1.0):
        bf_body.add_curved_tube(
            pts=[(sx * 0.004, 0.006, 0.046), (sx * 0.016, 0.022, 0.072), (sx * 0.028, 0.030, 0.092)],
            radii=[0.0018, 0.0014, 0.0028], sides=3, swatch="soot_charcoal",
        )

    def _build_wing(side_sign: float) -> Any:
        wm = MeshPart()
        v_emerald = (0.95, 0.0, 0.65, 0.0)
        v_dark = (0.86, 0.0, 0.65, 0.0)
        v_gold = (0.98, 0.0, 0.65, 0.0)

        def _add_thin_tri(
            p0: tuple[float, float, float],
            p1: tuple[float, float, float],
            p2: tuple[float, float, float],
            swatch: str,
            vcol: tuple[float, float, float, float],
        ) -> None:
            t_off = 0.0012
            ux, uy = uv_l[swatch]
            for dy in (t_off, -t_off):
                q0 = (p0[0], p0[1] + dy, p0[2])
                q1 = (p1[0], p1[1] + dy, p1[2])
                q2 = (p2[0], p2[1] + dy, p2[2])
                b = len(wm.positions)
                n_y = 1.0 if dy > 0.0 else -1.0
                wm.positions.extend([q0, q1, q2])
                wm.normals.extend([(0.0, n_y, 0.0)] * 3)
                wm.uvs.extend([(ux, uy)] * 3)
                wm.colors.extend([vcol] * 3)
                wm.uv1s.extend([(0.0, 0.0)] * 3)
                wm._emit_tri_outward(b, b + 1, b + 2, (0.0, n_y, 0.0))

        def _add_thin_quad(
            p0: tuple[float, float, float],
            p1: tuple[float, float, float],
            p2: tuple[float, float, float],
            p3: tuple[float, float, float],
            swatch: str,
            vcol: tuple[float, float, float, float],
        ) -> None:
            _add_thin_tri(p0, p1, p2, swatch, vcol)
            _add_thin_tri(p0, p2, p3, swatch, vcol)

        s = side_sign
        # Curved arched forewing: inner luminous emerald sweep + rounded scalloped dark-viridian tip
        root_f = (0.0, 0.0, 0.028)
        root_m = (0.0, 0.0, -0.004)
        mid_le = (s * 0.076, 0.018, 0.068)
        mid_te = (s * 0.088, 0.014, 0.008)
        tip_hi = (s * 0.132, 0.024, 0.078)
        tip_mid = (s * 0.144, 0.020, 0.044)
        tip_lo = (s * 0.122, 0.014, 0.010)
        _add_thin_quad(root_f, mid_le, mid_te, root_m, "jade_water", v_emerald)
        _add_thin_quad(mid_le, tip_hi, tip_mid, mid_te, "cypress_viridian", v_dark)
        _add_thin_tri(mid_te, tip_mid, tip_lo, "cypress_viridian", v_dark)

        # Curved scalloped hindwing + warm golden lunule + slender swept swallowtail streamer
        root_b = (0.0, 0.0, -0.046)
        hw_out = (s * 0.094, 0.010, -0.008)
        hw_mid = (s * 0.084, 0.006, -0.052)
        hw_in = (s * 0.048, 0.003, -0.066)
        tail_tip = (s * 0.064, -0.002, -0.106)
        _add_thin_quad(root_m, hw_out, hw_mid, root_b, "jade_water", v_emerald)
        _add_thin_tri(root_b, hw_mid, hw_in, "cypress_viridian", v_dark)
        _add_thin_tri(hw_in, hw_mid, tail_tip, "sunflower_gold", v_gold)
        return wm

    return (
        "fauna_papilio_butterfly.glb",
        "docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna",
        [
            GlbNodeSpec(
                name="PapilioButterflyRoot",
                mesh=bf_body,
                children=[
                    GlbNodeSpec(name="WingLeft", translation=(0.0, 0.0, 0.0), mesh=_build_wing(-1.0)),
                    GlbNodeSpec(name="WingRight", translation=(0.0, 0.0, 0.0), mesh=_build_wing(1.0)),
                ],
            )
        ],
    )


# =============================================================================
# 3. Wake-Free Watercraft & Centered-Wheel Mountain Scooter
# =============================================================================

def _build_vehicle_mountain_scooter(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> tuple[str, str, list[Any]]:
    """Upgrade `vehicle_mountain_scooter.glb` (~600-950 tris): centered spoked wheels at x=0.000m, SteeringFork, HeadlightCone (a=0.94), RiderSeatSocket."""
    chassis = MeshPart()
    # Step-through main frame + rear crimson fairing + cream front leg-shield fairing
    chassis.add_box(0.0, 0.28, 0.05, 0.30, 0.07, 0.56, "forged_charcoal_iron", vcol=(0.76, 0.0, 0.0, 0.0))
    chassis.add_frustum_box((0.0, 0.31, -0.34), (0.34, 0.72), (0.30, 0.62), 0.38, "dao_crimson_trim", vcol=(0.90, 0.0, 0.0, 0.0))
    chassis.add_oriented_box((0.0, 0.60, 0.44), (0.38, 0.52, 0.14), "sandstone_linen", quat=_quat_from_euler_xyz(-16.0, 0.0, 0.0), vcol=(0.94, 0.0, 0.0, 0.0))
    chassis.add_oriented_box((0.0, 0.46, 0.58), (0.17, 0.08, 0.28), "dao_crimson_trim", quat=_quat_from_euler_xyz(16.0, 0.0, 0.0), vcol=(0.92, 0.0, 0.0, 0.0))
    # Dual padded leather seat + side muffler + rear woven bamboo market basket
    chassis.add_box(0.0, 0.76, -0.24, 0.32, 0.13, 0.74, "oiled_leather", vcol=(0.88, 0.0, 0.0, 0.0))
    _add_cyl_quat(chassis, (0.14, 0.29, -0.58), 0.52, 0.038, 0.032, 7, "aluminum_bus", uv_l, uv_h, quat=_quat_from_euler_xyz(-82.0, 0.0, 0.0), uv1=(0.0, 0.50))
    basket_rings = [
        [(math.cos(math.tau * s / 10) * rad, ly, -0.78 + math.sin(math.tau * s / 10) * rad) for s in range(10)]
        for rad, ly in ((0.125, 0.70), (0.155, 0.90))
    ]
    _add_smooth_loft(chassis, rings=basket_rings, uv_rect=TILE_UV_RECTS["woven_rattan_gui"], cap_start=True, cap_end=False)
    for sx in (-1.0, 1.0):
        chassis.add_tube_along_polyline([(sx * 0.082, 0.55, -0.44), (sx * 0.082, 0.273, -0.62)], 0.018, 0.016, 5, "forged_charcoal_iron", uv1=(0.0, 0.50))

    def _build_centered_spoked_wheel() -> Any:
        w = MeshPart()
        # Strictly centered at x = 0.000m, radius 0.205 + 0.068 = 0.273m
        _add_torus(w, (0.0, 0.0, 0.0), 0.205, 0.068, 12, 6, "soot_charcoal", uv_l, uv_h, axis="x", vcol=(0.76, 0.0, 0.0, 0.0))
        _add_torus(w, (0.0, 0.0, 0.0), 0.140, 0.016, 10, 4, "aluminum_bus", uv_l, uv_h, axis="x", vcol=(0.90, 0.0, 0.0, 0.0), uv1=(0.0, 0.50))
        _add_cyl_quat(w, (0.0, 0.0, 0.0), 0.096, 0.044, 0.044, 6, "aluminum_bus", uv_l, uv_h, quat=_quat_from_euler_xyz(0.0, 0.0, 90.0), uv1=(0.0, 0.50))
        for sp in range(5):
            a = math.tau * sp / 5.0
            w.add_tube_along_polyline(
                [(0.0, 0.0, 0.0), (0.0, math.cos(a) * 0.142, math.sin(a) * 0.142)],
                0.013, 0.011, 4, "aluminum_bus", vcol=(0.92, 0.0, 0.0, 0.0), uv1=(0.0, 0.50),
            )
        return w

    fork = MeshPart()
    for sx in (-1.0, 1.0):
        fork.add_tube_along_polyline([(sx * 0.082, 0.24, -0.06), (sx * 0.082, -0.447, 0.12)], 0.020, 0.016, 4, "aluminum_bus", uv1=(0.0, 0.50))
        fork.add_tube_along_polyline([(sx * 0.22, 0.26, -0.08), (sx * 0.28, 0.40, -0.06)], 0.008, 0.007, 4, "aluminum_bus", uv1=(0.0, 0.50))
        _add_ellipsoid_rot(fork, (sx * 0.29, 0.41, -0.06), (0.038, 0.026, 0.012), 3, 4, "aluminum_bus", uv_l, uv_h, uv1=(0.0, 0.50))
    _add_cyl_quat(fork, (0.0, 0.25, -0.08), 0.64, 0.018, 0.018, 5, "aluminum_bus", uv_l, uv_h, quat=_quat_from_euler_xyz(0.0, 0.0, 90.0), uv1=(0.0, 0.50))
    fork.add_box(0.0, 0.24, -0.02, 0.18, 0.14, 0.11, "sandstone_linen", vcol=(0.94, 0.0, 0.0, 0.0))

    hlight = MeshPart()
    _add_ellipsoid_rot(hlight, (0.0, 0.0, 0.0), (0.072, 0.068, 0.036), 3, 5, "lantern_amber", uv_l, uv_h, night_glow=0.94)

    return (
        "vehicle_mountain_scooter.glb",
        "docs/na_hang_ghibli_refs/gam_river_bridge",
        [
            GlbNodeSpec(
                name="MountainScooterRoot",
                mesh=chassis,
                children=[
                    GlbNodeSpec(name="WheelFront", translation=(0.0, 0.273, 0.64), mesh=_build_centered_spoked_wheel()),
                    GlbNodeSpec(name="WheelRear", translation=(0.0, 0.273, -0.62), mesh=_build_centered_spoked_wheel()),
                    GlbNodeSpec(
                        name="SteeringFork",
                        translation=(0.0, 0.72, 0.52),
                        mesh=fork,
                        children=[GlbNodeSpec(name="HeadlightCone", translation=(0.0, 0.24, 0.06), mesh=hlight)],
                    ),
                    GlbNodeSpec(name="RiderSeatSocket", translation=(0.0, 0.84, -0.18)),
                ],
            )
        ],
    )


def _build_boat_hao_nam_cruiser(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> tuple[str, str, list[Any]]:
    """Build `boat_hao_nam_cruiser.glb` (~850-1,300 tris): 18m stepped hull at y=0.000m waterline (-0.85m keel), brocade curtains, +Z sign_du_lich_na_hang, HelmWheel, PropellerShaft, FlagPivot, 0 wake quads."""
    root_m = MeshPart()
    # 1. Stepped Naval Displacement Hull (~18.4m long): submerged teal keel (-0.85m..0.06m) + cream topsides (0.06m..0.88m)
    hull_specs = [
        (-8.8, 1.50, 1.24, -0.58, -0.18, 0.86),
        (-5.2, 1.82, 1.56, -0.82, -0.38, 0.82),
        (0.0, 1.88, 1.62, -0.85, -0.40, 0.84),
        (4.5, 1.68, 1.32, -0.74, -0.28, 0.92),
        (7.4, 0.92, 0.48, -0.34, 0.02, 1.08),
        (9.1, 0.08, 0.04, 0.28, 0.62, 1.20),
    ]
    keel_rings = [
        [(-hc, cy, z), (0.0, ky, z), (hc, cy, z), (hd * 0.92, 0.06 if cy < 0.06 else cy + 0.04, z), (-hd * 0.92, 0.06 if cy < 0.06 else cy + 0.04, z)]
        for z, hd, hc, ky, cy, _dy in hull_specs
    ]
    _add_smooth_loft(root_m, rings=keel_rings, swatch="scenic_bridge_teal", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h, cap_start=True, cap_end=True)

    upper_rings = [
        [(-hd, dy, z), (-hd * 0.94, 0.04 if cy < 0.04 else cy, z), (hd * 0.94, 0.04 if cy < 0.04 else cy, z), (hd, dy, z)]
        for z, hd, hc, ky, cy, dy in hull_specs
    ]
    _add_smooth_loft(root_m, rings=upper_rings, swatch="terrazzo_cream_check", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h, cap_start=True, cap_end=True)

    # Terracotta gunwale trim + slatted teak main deck
    root_m.add_box(0.0, 0.87, -0.8, 3.74, 0.08, 12.8, "terracotta_roof", vcol=(0.90, 0.0, 0.0, 0.0))
    root_m.add_tile_box(0.0, 0.84, -0.6, 3.38, 0.08, 13.4, "phen_nua_herringbone", repeat_m=3.4, vcol=(0.86, 0.0, 0.0, 0.0))
    # Bow mooring bollard & swept guardrails
    root_m.add_box(0.0, 1.08, 7.6, 0.44, 0.14, 0.24, "forged_charcoal_iron")
    for sx in (-1.0, 1.0):
        root_m.add_tube_along_polyline(
            [(sx * 1.48, 1.56, 4.9), (sx * 0.90, 1.72, 7.2), (sx * 0.18, 1.84, 8.7)],
            0.028, 0.025, 4, "terrazzo_cream_check",
        )
        # Rubber tire gunwale fenders
        for fz in (-5.0, -0.8, 3.4):
            _add_torus(root_m, (sx * 1.90, 0.46, fz), 0.22, 0.075, 6, 4, "soot_charcoal", uv_l, uv_h, axis="x")
        # Safety orange lifebuoy
        _add_torus(root_m, (sx * 1.62, 1.58, -1.2), 0.26, 0.072, 6, 4, "rotor_orange", uv_l, uv_h, axis="x")

    # 2. Cabin saloon + raised wheelhouse with warm emissive windows
    root_m.add_box(0.0, 1.58, -1.5, 3.04, 1.46, 11.2, "terrazzo_cream_check", vcol=(0.92, 0.0, 0.0, 0.0))
    root_m.add_box(0.0, 1.15, -1.5, 3.10, 0.14, 11.25, "scenic_bridge_teal")
    for sx in (-1.0, 1.0):
        for w_i in range(4):
            wz = -5.4 + w_i * 2.55
            root_m.add_tile_box(sx * 1.54, 1.68, wz, 0.06, 0.58, 1.55, "window_warm_amber", repeat_m=2.0, vcol=(1.0, 0.0, 0.0, 0.84))
    # Upper viewing deck + forward wheelhouse
    root_m.add_tile_box(0.0, 2.34, -1.5, 3.28, 0.08, 11.4, "phen_nua_herringbone", repeat_m=3.4)
    root_m.add_frustum_box((0.0, 2.38, 2.2), (2.36, 2.75), (2.15, 2.35), 1.42, "terrazzo_cream_check")
    root_m.add_tile_box(0.0, 3.12, 3.45, 1.88, 0.68, 0.14, "window_warm_amber", repeat_m=2.2, vcol=(1.0, 0.0, 0.0, 0.86))

    # 3. Arched teal-and-cream sun canopy + brocade rolled curtains + '+Z' DU LỊCH NA HANG plaque
    canopy_rings = [
        [(-1.68, 3.92, z_c), (-0.88, 4.18, z_c), (0.0, 4.26, z_c), (0.88, 4.18, z_c), (1.68, 3.92, z_c), (1.68, 3.86, z_c), (0.0, 4.20, z_c), (-1.68, 3.86, z_c)]
        for z_c in (-6.2, -1.0, 4.3)
    ]
    _add_smooth_loft(root_m, rings=canopy_rings, swatch="scenic_bridge_teal", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h, cap_start=True, cap_end=True)
    for sx in (-1.0, 1.0):
        for sz in (-5.6, -2.4, 0.8, 3.9):
            root_m.add_box(sx * 1.52, 3.12, sz, 0.08, 1.56, 0.08, "terrazzo_cream_check")
        # Striped fabric rolled weather curtains mapped to tay_dao_brocade_star
        _add_cyl_quat(
            root_m, (sx * 1.58, 3.86, -1.1), 9.6, 0.085, 0.085, 5, "tay_indigo_cloth", uv_l, uv_h,
            quat=_quat_from_euler_xyz(90.0, 0.0, 0.0), uv_rect=TILE_UV_RECTS["tay_dao_brocade_star"],
        )

    # +Z 'DU LỊCH NA HANG' signboard plaque above wheelhouse brow
    root_m.add_box(0.0, 4.46, 4.02, 2.36, 0.62, 0.08, "scenic_bridge_teal")
    root_m.add_signboard_quad(0.0, 4.46, 4.07, 2.24, 0.52, "sign_du_lich_na_hang", vcol=(1.0, 0.0, 0.0, 0.0))
    # Forward flag mast pole + stern lantern
    root_m.add_box(0.0, 5.15, 4.10, 0.07, 1.80, 0.07, "terrazzo_cream_check")
    _add_ellipsoid_rot(root_m, (0.0, 3.30, -6.95), (0.12, 0.14, 0.12), 3, 5, "lantern_amber", uv_l, uv_h, night_glow=0.92)

    # Articulated HelmWheel
    helm = MeshPart()
    _add_torus(helm, (0.0, 0.0, 0.0), 0.24, 0.024, 8, 4, "dark_teak_timber", uv_l, uv_h, axis="z")
    for sp in range(5):
        a = math.tau * sp / 5.0
        helm.add_tube_along_polyline([(0.0, 0.0, 0.0), (math.cos(a) * 0.28, math.sin(a) * 0.28, 0.0)], 0.014, 0.010, 4, "dark_teak_timber")

    # Articulated PropellerShaft + rudder
    prop = MeshPart()
    _add_cyl_quat(prop, (0.0, 0.0, 0.45), 1.15, 0.048, 0.048, 6, "copper_winding", uv_l, uv_h, quat=_quat_from_euler_xyz(90.0, 0.0, 0.0), uv1=(0.0, 0.50))
    for b_i in range(3):
        ba = math.tau * b_i / 3.0
        prop.add_oriented_box((math.cos(ba) * 0.15, math.sin(ba) * 0.15, -0.08), (0.07, 0.24, 0.025), "copper_winding", quat=_quat_from_euler_xyz(0.0, 18.0, math.degrees(ba)), uv1=(0.0, 0.50))
    prop.add_box(0.0, 0.16, -0.26, 0.08, 0.55, 0.42, "scenic_bridge_teal")

    # Swaying VN FlagPivot (mast edge windWeight = 0.0, trailing edge = 0.55)
    flag = MeshPart()
    segs_f = 4
    flag_len, flag_h = 0.96, 0.62
    for i in range(segs_f):
        t0, t1 = i / segs_f, (i + 1) / segs_f
        z0, z1 = -t0 * flag_len, -t1 * flag_len
        x0, x1 = math.sin(t0 * math.pi * 2.0) * 0.06 * t0, math.sin(t1 * math.pi * 2.0) * 0.06 * t1
        w0, w1 = t0 * 0.55, t1 * 0.55
        for side_s in (1.0, -1.0):
            dx = side_s * 0.012
            pts = ((x0 + dx, -flag_h * 0.5, z0), (x1 + dx, -flag_h * 0.5, z1), (x1 + dx, flag_h * 0.5, z1), (x0 + dx, flag_h * 0.5, z0))
            q_pts = pts if side_s > 0 else (pts[1], pts[0], pts[3], pts[2])
            q_cols = ((0.92, w0, 0.0, 0.0), (0.94, w1, 0.0, 0.0), (0.96, w1, 0.0, 0.0), (0.94, w0, 0.0, 0.0)) if side_s > 0 else (
                (0.94, w1, 0.0, 0.0), (0.92, w0, 0.0, 0.0), (0.94, w0, 0.0, 0.0), (0.96, w1, 0.0, 0.0)
            )
            e1 = (q_pts[1][0] - q_pts[0][0], q_pts[1][1] - q_pts[0][1], q_pts[1][2] - q_pts[0][2])
            e2 = (q_pts[3][0] - q_pts[0][0], q_pts[3][1] - q_pts[0][1], q_pts[3][2] - q_pts[0][2])
            n = _norm3(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0])
            base_v = len(flag.positions)
            flag.positions.extend(q_pts)
            flag.normals.extend([n, n, n, n])
            ux, uy = uv_l["dao_crimson_trim"]
            flag.uvs.extend([(ux, uy)] * 4)
            flag.colors.extend(q_cols)
            flag.uv1s.extend([(0.35, 0.0)] * 4)
            flag.indices.extend([base_v, base_v + 1, base_v + 2, base_v, base_v + 2, base_v + 3])
    # Golden star centerpiece
    flag.add_oriented_box((0.02, 0.0, -0.45), (0.04, 0.17, 0.17), "turmeric_gold", quat=_quat_from_euler_xyz(45.0, 0.0, 0.0), vcol=(0.98, 0.28, 0.0, 0.0), uv1=(0.35, 0.0))

    return (
        "boat_hao_nam_cruiser.glb",
        "docs/na_hang_ghibli_refs/floating_village_boats",
        [
            GlbNodeSpec(
                name="HaoNamCruiserRoot",
                mesh=root_m,
                children=[
                    GlbNodeSpec(name="HelmWheel", translation=(0.0, 2.95, 2.75), mesh=helm),
                    GlbNodeSpec(name="PropellerShaft", translation=(0.0, -0.52, -8.85), mesh=prop),
                    GlbNodeSpec(name="FlagPivot", translation=(0.0, 5.75, 4.10), mesh=flag),
                ],
            )
        ],
    )


def _build_boat_wooden_sampan(
    MeshPart: type,
    GlbNodeSpec: type,
    uv_l: dict[str, tuple[float, float]],
    uv_h: dict[str, tuple[float, float]],
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> tuple[str, str, list[Any]]:
    """Build `boat_wooden_sampan.glb` (~450-750 tris): tapered planked hull, woven mui thuyền canopy, SternOarPivot, bow mooring ring, LanternSocket, 0 wake quads."""
    hull_m = MeshPart()
    sampan_specs = [
        (-4.20, 0.22, 0.12, 0.16, 0.26, 0.64),
        (-2.80, 0.70, 0.52, -0.28, -0.06, 0.48),
        (-0.30, 0.88, 0.68, -0.34, -0.10, 0.44),
        (1.65, 0.80, 0.60, -0.28, -0.06, 0.48),
        (3.25, 0.46, 0.26, -0.14, 0.04, 0.60),
        (4.35, 0.06, 0.03, 0.22, 0.42, 0.78),
    ]
    # Watertight double-wall tapered wooden canoe hull (outer + inner planks connected at gunwale rim)
    hull_rings = [
        [
            (-hd, dy, z), (-hc, cy, z), (0.0, ky, z), (hc, cy, z), (hd, dy, z),
            (max(0.02, hd - 0.05), dy, z), (max(0.01, hc - 0.06), cy + 0.06, z), (0.0, ky + 0.08, z), (-max(0.01, hc - 0.06), cy + 0.06, z), (-max(0.02, hd - 0.05), dy, z),
        ]
        for z, hd, hc, ky, cy, dy in sampan_specs
    ]
    _add_smooth_loft(hull_m, rings=hull_rings, swatch="dark_teak_timber", swatch_uv_lookup=uv_l, swatch_uv_half=uv_h, cap_start=True, cap_end=True)

    # Slatted floor duckboards & 4 transverse thwarts
    hull_m.add_box(0.0, 0.14, -0.25, 1.15, 0.05, 5.2, "warm_bamboo", vcol=(0.82, 0.0, 0.0, 0.0))
    for tz in (-2.4, -1.2, 1.2, 2.4):
        hull_m.add_box(0.0, 0.36, tz, 1.32 if abs(tz) < 2.0 else 1.02, 0.05, 0.26, "warm_bamboo", vcol=(0.90, 0.0, 0.0, 0.0))

    # Arched woven bamboo mui thuyền rain canopy (phen_nua_herringbone) + 4 curved bamboo hoop ribs
    canopy_rings: list[list[tuple[float, float, float]]] = []
    for cz in (-1.6, -0.6, 0.4, 1.35):
        ring_arch: list[tuple[float, float, float]] = []
        for s in range(9):
            a = math.pi * s / 8.0
            ring_arch.append((-math.cos(a) * 0.85, 0.44 + math.sin(a) * 1.02, cz))
        for s in range(8, -1, -1):
            a = math.pi * s / 8.0
            ring_arch.append((-math.cos(a) * 0.81, 0.44 + math.sin(a) * 0.98, cz))
        canopy_rings.append(ring_arch)
    _add_smooth_loft(hull_m, rings=canopy_rings, uv_rect=TILE_UV_RECTS["phen_nua_herringbone"], cap_start=True, cap_end=True)

    for hz in (-1.58, -0.6, 0.4, 1.33):
        hoop_pts = [(-math.cos(math.pi * s / 8) * 0.86, 0.44 + math.sin(math.pi * s / 8) * 1.03, hz) for s in range(9)]
        hull_m.add_tube_along_polyline(hoop_pts, 0.022, 0.022, 4, "warm_bamboo", vcol=(0.92, 0.0, 0.0, 0.0))

    # Bow stempost, iron mooring ring (above y=0.000m waterline), and curved bamboo lantern hook
    hull_m.add_oriented_box((0.0, 0.84, 4.28), (0.10, 0.24, 0.16), "dao_crimson_trim", quat=_quat_from_euler_xyz(-20.0, 0.0, 0.0))
    _add_torus(hull_m, (0.0, 0.56, 4.26), 0.068, 0.015, 8, 4, "forged_charcoal_iron", uv_l, uv_h, axis="x", uv1=(0.0, 0.50))
    hull_m.add_tube_along_polyline([(0.0, 0.62, 3.25), (0.0, 1.02, 3.55), (0.0, 1.08, 3.68)], 0.022, 0.016, 4, "warm_bamboo")

    # SternOarPivot (swaying sweep oar mounted at stern)
    oar_m = MeshPart()
    oar_m.add_tube_along_polyline([(0.0, 0.25, 0.55), (0.0, 0.0, 0.0), (0.0, -0.35, -1.15)], 0.024, 0.018, 5, "warm_bamboo")
    oar_m.add_oriented_box((0.0, -0.45, -1.48), (0.14, 0.028, 0.68), "dark_teak_timber", quat=_quat_from_euler_xyz(16.0, 0.0, 0.0))

    return (
        "boat_wooden_sampan.glb",
        "docs/na_hang_ghibli_refs/floating_village_boats",
        [
            GlbNodeSpec(
                name="WoodenSampanRoot",
                mesh=hull_m,
                children=[
                    GlbNodeSpec(name="SternOarPivot", translation=(-0.22, 0.56, -3.55), mesh=oar_m),
                    GlbNodeSpec(name="LanternSocket", translation=(0.0, 1.08, 3.68)),
                ],
            )
        ],
    )


def build_m3_assets(
    *,
    MeshPart: type,
    GlbNodeSpec: type,
    SWATCH_UV_LOOKUP: dict[str, tuple[float, float]],
    SWATCH_UV_HALF_EXTENT: dict[str, tuple[float, float]],
    TILE_UV_RECTS: dict[str, tuple[float, float, float, float]],
    SIGNBOARD_UV_RECTS: dict[str, tuple[float, float, float, float]],
) -> list[tuple[str, str, list[Any]]]:
    """Return all 12 upgraded/new M3 `.glb` specs for characters, props, 7 fauna species, scooter & boats."""
    del SIGNBOARD_UV_RECTS  # Accessed internally by MeshPart.add_signboard_quad
    return [
        _build_villager_base_asset(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT, TILE_UV_RECTS),
        _build_headgear_props_pack(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT, TILE_UV_RECTS),
        _build_fauna_water_buffalo(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT),
        _build_fauna_bac_ha_dog(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT),
        _build_fauna_tonkin_monkey(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT),
        _build_fauna_mountain_egret(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT),
        _build_fauna_river_swallow(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT),
        _build_fauna_stream_duck(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT),
        _build_fauna_papilio_butterfly(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT),
        _build_vehicle_mountain_scooter(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT, TILE_UV_RECTS),
        _build_boat_hao_nam_cruiser(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT, TILE_UV_RECTS),
        _build_boat_wooden_sampan(MeshPart, GlbNodeSpec, SWATCH_UV_LOOKUP, SWATCH_UV_HALF_EXTENT, TILE_UV_RECTS),
    ]
