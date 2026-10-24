#!/usr/bin/env python3
"""Pure-Python clean-slate glTF 2.0 (.glb) & Kazuo Oga palette atlas generator.

Generates standards-compliant glTF 2.0 binary `.glb` starter assets and a 512x512
hand-painted gouache swatch atlas (`KazuoOgaPaletteAtlas.png`) directly into
`unity_client/Assets/_FreeGuy/Art/` so CI and Unity 6 LTS (`6000.0.38f1`) builds
have complete, clean-topology meshes, articulated child nodes, Humanoid sockets,
baked foliage crown normals, and foundation skirts without requiring Blender in CI.
"""

from __future__ import annotations

import json
import math
import struct
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "unity_client" / "Assets" / "_FreeGuy" / "Art" / "Models"
TEXTURES_DIR = REPO_ROOT / "unity_client" / "Assets" / "_FreeGuy" / "Art" / "Textures"

# 4x4 Kazuo Oga gouache swatch grid (col, row) -> (name, hex)
PALETTE_SWATCHES: list[tuple[str, str]] = [
    ("spring_meadow", "#8bc44a"),
    ("golden_chartreuse", "#a6cf52"),
    ("deep_viridian", "#348552"),
    ("backlit_foliage", "#b9e35b"),
    ("weathered_concrete", "#d8d0be"),
    ("karst_limestone", "#8e938d"),
    ("dark_teak_timber", "#5e412c"),
    ("warm_bamboo", "#c7a263"),
    ("palm_thatch", "#b89655"),
    ("terracotta_roof", "#b85c3e"),
    ("industrial_ochre", "#d9922e"),
    ("oxide_steel", "#4d5d6b"),
    ("tay_indigo_cloth", "#293b63"),
    ("dao_crimson_trim", "#b83232"),
    ("warm_skin_tone", "#eac09e"),
    ("lantern_amber", "#ffb65c"),
]

SWATCH_UV_LOOKUP: dict[str, tuple[float, float]] = {}
for _idx, (_name, _hex) in enumerate(PALETTE_SWATCHES):
    _col = _idx % 4
    _row = _idx // 4
    # Unity Texture2D puts image row 0 (top) at v = 1.0, so flip V for exact swatch match
    SWATCH_UV_LOOKUP[_name] = ((_col + 0.5) / 4.0, 1.0 - (_row + 0.5) / 4.0)


def _hex_to_rgb01(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)


def generate_palette_atlas(out_path: Path) -> Path:
    """Render a 512x512 RGBA8 Kazuo Oga gouache 4x4 swatch atlas with subtle brush grain."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    size = 512
    cell = size // 4
    xs = np.linspace(0.0, 16.0, size, dtype=np.float32)[None, :]
    ys = np.linspace(0.0, 16.0, size, dtype=np.float32)[:, None]
    # Domain-rotated multi-frequency gouache paper grain
    rx = 0.8 * xs - 0.6 * ys
    ry = 0.6 * xs + 0.8 * ys
    grain = (
        0.50 * np.sin(rx * 5.3 + np.cos(ry * 4.1))
        + 0.30 * np.cos(ry * 11.7 - rx * 6.9)
        + 0.20 * np.sin((rx + ry) * 23.0)
    )
    grain_variation = grain * 0.045  # subtle +/- 4.5% pigment variation

    img = np.zeros((size, size, 4), dtype=np.uint8)
    img[..., 3] = 255
    for idx, (_name, hex_code) in enumerate(PALETTE_SWATCHES):
        col = idx % 4
        row = idx // 4
        r0, g0, b0 = _hex_to_rgb01(hex_code)
        y0, y1 = row * cell, (row + 1) * cell
        x0, x1 = col * cell, (col + 1) * cell
        patch_grain = grain_variation[y0:y1, x0:x1]
        img[y0:y1, x0:x1, 0] = np.clip((r0 + patch_grain) * 255.0, 0, 255).astype(np.uint8)
        img[y0:y1, x0:x1, 1] = np.clip((g0 + patch_grain * 0.9) * 255.0, 0, 255).astype(np.uint8)
        img[y0:y1, x0:x1, 2] = np.clip((b0 - patch_grain * 0.6) * 255.0, 0, 255).astype(np.uint8)

    Image.fromarray(img, mode="RGBA").save(out_path)
    return out_path


@dataclass
class MeshPart:
    positions: list[tuple[float, float, float]] = field(default_factory=list)
    normals: list[tuple[float, float, float]] = field(default_factory=list)
    uvs: list[tuple[float, float]] = field(default_factory=list)
    colors: list[tuple[float, float, float, float]] = field(default_factory=list)
    indices: list[int] = field(default_factory=list)

    def add_quad(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        p2: tuple[float, float, float],
        p3: tuple[float, float, float],
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
    ) -> None:
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        e1 = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
        e2 = (p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2])
        nx = e1[1] * e2[2] - e1[2] * e2[1]
        ny = e1[2] * e2[0] - e1[0] * e2[2]
        nz = e1[0] * e2[1] - e1[1] * e2[0]
        nlen = max(1e-6, math.sqrt(nx * nx + ny * ny + nz * nz))
        n = (nx / nlen, ny / nlen, nz / nlen)
        base = len(self.positions)
        self.positions.extend([p0, p1, p2, p3])
        self.normals.extend([n, n, n, n])
        self.uvs.extend([(ux - 0.04, uy - 0.04), (ux + 0.04, uy - 0.04), (ux + 0.04, uy + 0.04), (ux - 0.04, uy + 0.04)])
        self.colors.extend([vcol, vcol, vcol, vcol])
        self.indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    def add_box(
        self,
        cx: float,
        cy: float,
        cz: float,
        sx: float,
        sy: float,
        sz: float,
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
    ) -> None:
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        x0, x1 = cx - hx, cx + hx
        y0, y1 = cy - hy, cy + hy
        z0, z1 = cz - hz, cz + hz
        # +Z front, -Z back, +X right, -X left, +Y top, -Y bottom (CCW outward)
        self.add_quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), swatch, vcol)
        self.add_quad((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), swatch, vcol)
        self.add_quad((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), swatch, vcol)
        self.add_quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), swatch, vcol)
        self.add_quad((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0), swatch, vcol)
        self.add_quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), swatch, vcol)

    def add_gable_roof(
        self,
        cx: float,
        base_y: float,
        cz: float,
        width_x: float,
        ridge_h: float,
        length_z: float,
        swatch: str,
    ) -> None:
        hx = width_x * 0.5
        hz = length_z * 0.5
        y_top = base_y + ridge_h
        # Left slope, right slope, front/back triangles via degenerate quad or explicit tris
        self.add_quad(
            (cx - hx, base_y, cz + hz),
            (cx, y_top, cz + hz),
            (cx, y_top, cz - hz),
            (cx - hx, base_y, cz - hz),
            swatch,
        )
        self.add_quad(
            (cx, y_top, cz + hz),
            (cx + hx, base_y, cz + hz),
            (cx + hx, base_y, cz - hz),
            (cx, y_top, cz - hz),
            swatch,
        )
        # Front & back gable caps
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        for z_sign, z_val in ((1.0, cz + hz), (-1.0, cz - hz)):
            b = len(self.positions)
            if z_sign > 0:
                pts = [(cx - hx, base_y, z_val), (cx + hx, base_y, z_val), (cx, y_top, z_val)]
            else:
                pts = [(cx + hx, base_y, z_val), (cx - hx, base_y, z_val), (cx, y_top, z_val)]
            self.positions.extend(pts)
            self.normals.extend([(0.0, 0.0, z_sign)] * 3)
            self.uvs.extend([(ux, uy)] * 3)
            self.colors.extend([(1.0, 0.0, 0.0, 0.0)] * 3)
            self.indices.extend([b, b + 1, b + 2])

    def add_cylinder_y(
        self,
        cx: float,
        y0: float,
        y1: float,
        cz: float,
        r_bottom: float,
        r_top: float,
        segments: int,
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
    ) -> None:
        for i in range(segments):
            a0 = (2.0 * math.pi * i) / segments
            a1 = (2.0 * math.pi * (i + 1)) / segments
            p0 = (cx + math.cos(a0) * r_bottom, y0, cz + math.sin(a0) * r_bottom)
            p1 = (cx + math.cos(a1) * r_bottom, y0, cz + math.sin(a1) * r_bottom)
            p2 = (cx + math.cos(a1) * r_top, y1, cz + math.sin(a1) * r_top)
            p3 = (cx + math.cos(a0) * r_top, y1, cz + math.sin(a0) * r_top)
            self.add_quad(p0, p3, p2, p1, swatch, vcol)

    def add_lathe_y(
        self,
        cx: float,
        cz: float,
        profile_ry: list[tuple[float, float]],
        segments: int,
        swatch: str,
        scale_x: float = 1.0,
        scale_z: float = 1.0,
        cap_bottom: bool = False,
        cap_top: bool = False,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
    ) -> None:
        """Smooth-normal revolved surface around +Y (ordered from bottom y to top y) with CCW outward winding."""
        if len(profile_ry) < 2 or segments < 3:
            return
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        n_rings = len(profile_ry)
        base = len(self.positions)

        ring_slopes: list[tuple[float, float]] = []
        for r_idx in range(n_rings):
            r_prev, y_prev = profile_ry[max(0, r_idx - 1)]
            r_next, y_next = profile_ry[min(n_rings - 1, r_idx + 1)]
            dr = r_next - r_prev
            dy = y_next - y_prev
            # Outward normal in (r, y) plane for upward profile is (+dy, -dr)
            nr = dy if abs(dy) > 1e-6 or abs(dr) > 1e-6 else 1.0
            ny = -dr
            nlen = max(1e-6, math.hypot(nr, ny))
            ring_slopes.append((nr / nlen, ny / nlen))

        for r_idx, (rad, py) in enumerate(profile_ry):
            nr_w, ny_w = ring_slopes[r_idx]
            v_frac = r_idx / max(1, n_rings - 1)
            for s_idx in range(segments + 1):
                u_frac = s_idx / segments
                ang = 2.0 * math.pi * u_frac
                ca = math.cos(ang)
                sa = math.sin(ang)
                px = cx + ca * rad * scale_x
                pz = cz + sa * rad * scale_z
                nx = nr_w * ca / max(0.2, scale_x)
                nz = nr_w * sa / max(0.2, scale_z)
                nlen = max(1e-6, math.sqrt(nx * nx + ny_w * ny_w + nz * nz))
                self.positions.append((px, py, pz))
                self.normals.append((nx / nlen, ny_w / nlen, nz / nlen))
                self.uvs.append((ux + (u_frac - 0.5) * 0.07, uy + (v_frac - 0.5) * 0.07))
                self.colors.append(vcol)

        stride = segments + 1
        for r_idx in range(n_rings - 1):
            for s_idx in range(segments):
                i0 = base + r_idx * stride + s_idx
                i1 = i0 + 1
                i2 = i0 + stride + 1
                i3 = i0 + stride
                # Outward CCW winding around +Y: (bottom_a0, top_a0, top_a1) & (bottom_a0, top_a1, bottom_a1)
                self.indices.extend([i0, i3, i2, i0, i2, i1])

        if cap_bottom and profile_ry[0][0] > 1e-4:
            r0, y0 = profile_ry[0]
            c_idx = len(self.positions)
            self.positions.append((cx, y0, cz))
            self.normals.append((0.0, -1.0, 0.0))
            self.uvs.append((ux, uy))
            self.colors.append(vcol)
            ring_start = len(self.positions)
            for s_idx in range(segments + 1):
                ang = 2.0 * math.pi * s_idx / segments
                self.positions.append((cx + math.cos(ang) * r0 * scale_x, y0, cz + math.sin(ang) * r0 * scale_z))
                self.normals.append((0.0, -1.0, 0.0))
                self.uvs.append((ux, uy))
                self.colors.append(vcol)
            for s_idx in range(segments):
                self.indices.extend([c_idx, ring_start + s_idx, ring_start + s_idx + 1])

        if cap_top and profile_ry[-1][0] > 1e-4:
            rt, yt = profile_ry[-1]
            c_idx = len(self.positions)
            self.positions.append((cx, yt, cz))
            self.normals.append((0.0, 1.0, 0.0))
            self.uvs.append((ux, uy))
            self.colors.append(vcol)
            ring_start = len(self.positions)
            for s_idx in range(segments + 1):
                ang = 2.0 * math.pi * s_idx / segments
                self.positions.append((cx + math.cos(ang) * rt * scale_x, yt, cz + math.sin(ang) * rt * scale_z))
                self.normals.append((0.0, 1.0, 0.0))
                self.uvs.append((ux, uy))
                self.colors.append(vcol)
            for s_idx in range(segments):
                self.indices.extend([c_idx, ring_start + s_idx + 1, ring_start + s_idx])

    def add_sculpted_ellipsoid(
        self,
        cx: float,
        cy: float,
        cz: float,
        rx: float,
        ry: float,
        rz: float,
        rings: int,
        sectors: int,
        swatch: str,
        cheek_fullness: float = 0.0,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
    ) -> None:
        """Smooth organic Studio Ghibli ellipsoid (with optional cheek fullness & chin taper) with outward CCW normals."""
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        base = len(self.positions)
        for r in range(rings + 1):
            v_ang = math.pi * r / rings
            sin_v = math.sin(v_ang)
            cos_v = math.cos(v_ang)
            # Subtle Ghibli cheek fullness in lower-mid face and gentle chin taper at bottom
            profile_scale = 1.0
            if cheek_fullness > 0.0:
                cheek_band = math.exp(-((cos_v + 0.22) ** 2) / 0.14)
                chin_taper = 0.88 if cos_v < -0.65 else 1.0
                profile_scale = (1.0 + cheek_fullness * cheek_band) * chin_taper
            for s in range(sectors + 1):
                u_ang = 2.0 * math.pi * s / sectors
                dx = sin_v * math.cos(u_ang)
                dy = cos_v
                dz = sin_v * math.sin(u_ang)
                px = cx + dx * rx * profile_scale
                py = cy + dy * ry
                pz = cz + dz * rz * profile_scale
                nx = dx / max(1e-4, rx)
                ny = dy / max(1e-4, ry)
                nz = dz / max(1e-4, rz)
                nlen = max(1e-6, math.sqrt(nx * nx + ny * ny + nz * nz))
                self.positions.append((px, py, pz))
                self.normals.append((nx / nlen, ny / nlen, nz / nlen))
                self.uvs.append((ux + (s / sectors - 0.5) * 0.07, uy + (r / rings - 0.5) * 0.07))
                self.colors.append(vcol)

        stride = sectors + 1
        for r in range(rings):
            for s in range(sectors):
                i0 = base + r * stride + s
                i1 = i0 + 1
                i2 = i0 + stride + 1
                i3 = i0 + stride
                self.indices.extend([i0, i1, i2, i0, i2, i3])

    def add_curved_cloth_panel(
        self,
        w_top: float,
        w_bottom: float,
        height: float,
        z_arch: float,
        z_flare: float,
        thickness: float,
        segs_x: int,
        segs_y: int,
        swatch: str,
        trim_swatch: str | None = None,
    ) -> None:
        """Watertight two-sided curved cloth/skirt panel hanging from y = 0 down to y = -height."""
        half_t = thickness * 0.5
        for side_sign in (1.0, -1.0):
            for iy in range(segs_y):
                v0 = iy / segs_y
                v1 = (iy + 1) / segs_y
                use_swatch = trim_swatch if (trim_swatch and iy == segs_y - 1) else swatch
                for ix in range(segs_x):
                    u0 = ix / segs_x - 0.5
                    u1 = (ix + 1) / segs_x - 0.5

                    def _pt(u: float, v: float) -> tuple[float, float, float]:
                        w = w_top + (w_bottom - w_top) * v
                        x = u * w
                        y = -v * height
                        arch = math.cos(u * math.pi) * z_arch
                        flare = (v * v) * z_flare
                        z = arch + flare + side_sign * half_t
                        return (x, y, z)

                    p00 = _pt(u0, v0)
                    p10 = _pt(u1, v0)
                    p11 = _pt(u1, v1)
                    p01 = _pt(u0, v1)
                    if side_sign > 0:
                        self.add_quad(p01, p11, p10, p00, use_swatch)
                    else:
                        self.add_quad(p00, p10, p11, p01, use_swatch)

    def add_crown_ellipsoid(
        self,
        cx: float,
        cy: float,
        cz: float,
        rx: float,
        ry: float,
        rz: float,
        rings: int,
        sectors: int,
        swatch: str,
        wind_phase: float,
    ) -> None:
        """Foliage cluster with baked 75% spherized + 25% +Y normals & COLOR_0 [AO, SSS, phase, flutter]."""
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        base = len(self.positions)
        for r in range(rings + 1):
            v_ang = math.pi * r / rings
            sin_v = math.sin(v_ang)
            cos_v = math.cos(v_ang)
            for s in range(sectors + 1):
                u_ang = 2.0 * math.pi * s / sectors
                dx = sin_v * math.cos(u_ang)
                dy = cos_v
                dz = sin_v * math.sin(u_ang)
                jitter = 1.0 + 0.12 * math.sin(u_ang * 3.0 + v_ang * 2.0 + wind_phase * 6.28)
                px = cx + dx * rx * jitter
                py = cy + dy * ry * jitter
                pz = cz + dz * rz * jitter
                # 75% spherized outward + 25% upward (+Y) normal transfer
                nx = 0.75 * dx
                ny = 0.75 * dy + 0.25
                nz = 0.75 * dz
                nlen = max(1e-6, math.sqrt(nx * nx + ny * ny + nz * nz))
                ao = max(0.38, min(1.0, 0.55 + 0.45 * dy))
                sss = max(0.25, min(1.0, 0.65 + 0.35 * sin_v))
                flutter = max(0.15, min(1.0, 0.45 + 0.55 * sin_v))
                self.positions.append((px, py, pz))
                self.normals.append((nx / nlen, ny / nlen, nz / nlen))
                self.uvs.append((ux + (s / sectors - 0.5) * 0.06, uy + (r / rings - 0.5) * 0.06))
                self.colors.append((ao, sss, wind_phase, flutter))

        stride = sectors + 1
        for r in range(rings):
            for s in range(sectors):
                i0 = base + r * stride + s
                i1 = i0 + 1
                i2 = i0 + stride + 1
                i3 = i0 + stride
                self.indices.extend([i0, i3, i2, i0, i2, i1])


@dataclass
class GlbNodeSpec:
    name: str
    translation: tuple[float, float, float] = (0.0, 0.0, 0.0)
    mesh: MeshPart | None = None
    children: list["GlbNodeSpec"] = field(default_factory=list)


def export_glb(root_nodes: list[GlbNodeSpec], out_path: Path) -> dict[str, Any]:
    """Serialize node tree + meshes into a valid binary glTF 2.0 (.glb) file."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bin_blob = bytearray()
    buffer_views: list[dict[str, Any]] = []
    accessors: list[dict[str, Any]] = []
    meshes_json: list[dict[str, Any]] = []
    nodes_json: list[dict[str, Any]] = []

    total_verts = 0
    total_tris = 0
    named_nodes: list[str] = []

    def _pad4(b: bytearray) -> None:
        while len(b) % 4 != 0:
            b.append(0)

    def _append_accessor(
        arr: np.ndarray,
        component_type: int,
        acc_type: str,
        target: int,
        include_minmax: bool = False,
    ) -> int:
        _pad4(bin_blob)
        byte_offset = len(bin_blob)
        raw = arr.tobytes()
        bin_blob.extend(raw)
        _pad4(bin_blob)
        bv_idx = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": byte_offset,
                "byteLength": len(raw),
                "target": target,
            }
        )
        acc: dict[str, Any] = {
            "bufferView": bv_idx,
            "byteOffset": 0,
            "componentType": component_type,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if include_minmax and arr.size > 0:
            acc["min"] = [float(x) for x in arr.min(axis=0)]
            acc["max"] = [float(x) for x in arr.max(axis=0)]
        acc_idx = len(accessors)
        accessors.append(acc)
        return acc_idx

    def _emit_node(spec: GlbNodeSpec) -> int:
        nonlocal total_verts, total_tris
        node_idx = len(nodes_json)
        named_nodes.append(spec.name)
        node_entry: dict[str, Any] = {"name": spec.name}
        if any(abs(c) > 1e-6 for c in spec.translation):
            node_entry["translation"] = [float(c) for c in spec.translation]
        nodes_json.append(node_entry)

        if spec.mesh is not None and spec.mesh.positions and spec.mesh.indices:
            pos_arr = np.asarray(spec.mesh.positions, dtype=np.float32)
            nrm_arr = np.asarray(spec.mesh.normals, dtype=np.float32)
            uv_arr = np.asarray(spec.mesh.uvs, dtype=np.float32)
            col_arr = np.asarray(spec.mesh.colors, dtype=np.float32)
            idx_arr = np.asarray(spec.mesh.indices, dtype=np.uint16)

            total_verts += int(pos_arr.shape[0])
            total_tris += int(idx_arr.shape[0]) // 3

            pos_acc = _append_accessor(pos_arr, 5126, "VEC3", 34962, include_minmax=True)
            nrm_acc = _append_accessor(nrm_arr, 5126, "VEC3", 34962)
            uv_acc = _append_accessor(uv_arr, 5126, "VEC2", 34962)
            col_acc = _append_accessor(col_arr, 5126, "VEC4", 34962)
            idx_acc = _append_accessor(idx_arr, 5123, "SCALAR", 34963)

            mesh_idx = len(meshes_json)
            meshes_json.append(
                {
                    "name": f"{spec.name}_Mesh",
                    "primitives": [
                        {
                            "attributes": {
                                "POSITION": pos_acc,
                                "NORMAL": nrm_acc,
                                "TEXCOORD_0": uv_acc,
                                "COLOR_0": col_acc,
                            },
                            "indices": idx_acc,
                            "material": 0,
                        }
                    ],
                }
            )
            node_entry["mesh"] = mesh_idx

        if spec.children:
            child_indices = [_emit_node(ch) for ch in spec.children]
            node_entry["children"] = child_indices

        return node_idx

    root_indices = [_emit_node(rn) for rn in root_nodes]

    gltf_dict: dict[str, Any] = {
        "asset": {
            "version": "2.0",
            "generator": "FreeGuy Clean-Slate GLB Builder v1.0 (Kazuo Oga URP)",
        },
        "scene": 0,
        "scenes": [{"name": out_path.stem, "nodes": root_indices}],
        "nodes": nodes_json,
        "materials": [
            {
                "name": "KazuoOgaGouacheMat",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0.02,
                    "roughnessFactor": 0.84,
                },
                "doubleSided": False,
            }
        ],
        "textures": [{"source": 0, "sampler": 0}],
        "samplers": [
            {
                "magFilter": 9729,
                "minFilter": 9987,
                "wrapS": 10497,
                "wrapT": 10497,
            }
        ],
        "images": [{"uri": "../Textures/KazuoOgaPaletteAtlas.png"}],
        "meshes": meshes_json,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_blob)}],
    }

    json_bytes = json.dumps(gltf_dict, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    with out_path.open("wb") as f:
        # GLB Header: magic "glTF" (0x46546C67), version 2, total byte length
        f.write(struct.pack("<III", 0x46546C67, 2, total_length))
        # Chunk 0: JSON (0x4E4F534A)
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        # Chunk 1: BIN (0x004E4942)
        f.write(struct.pack("<II", len(bin_blob), 0x004E4942))
        f.write(bin_blob)

    return {
        "file": out_path.name,
        "bytes": total_length,
        "vertices": total_verts,
        "triangles": total_tris,
        "nodes": named_nodes,
    }


def _build_all_assets() -> list[tuple[str, str, list[GlbNodeSpec]]]:
    assets: list[tuple[str, str, list[GlbNodeSpec]]] = []

    # 1. CFRD Dam & Ski-Jump Spillway
    dam_mesh = MeshPart()
    dam_mesh.add_box(0.0, 22.0, 0.0, 120.0, 54.0, 38.0, "weathered_concrete")  # extends to -5.0m skirt
    dam_mesh.add_box(0.0, 50.0, 0.0, 122.0, 2.4, 9.0, "karst_limestone")  # crest roadway
    dam_mesh.add_box(0.0, 16.0, 28.0, 36.0, 24.0, 26.0, "weathered_concrete")  # ski-jump chute
    gate_children: list[GlbNodeSpec] = []
    for g in range(4):
        gm = MeshPart()
        gm.add_box(0.0, 0.0, 0.0, 6.2, 7.5, 1.4, "oxide_steel")
        gm.add_box(0.0, 3.8, -2.5, 0.8, 1.2, 5.5, "industrial_ochre")
        gate_children.append(GlbNodeSpec(name=f"RadialGateArm_{g}", translation=(-12.0 + g * 8.0, 44.0, 6.0), mesh=gm))
    assets.append(
        (
            "cfrd_dam_spillway.glb",
            "docs/na_hang_ghibli_refs/cfrd_dam_spillway",
            [GlbNodeSpec(name="CFRDDamSpillwayRoot", mesh=dam_mesh, children=gate_children)],
        )
    )

    # 2. Powerhouse & 220kV Switchyard (-4.5m foundation skirt)
    ph_mesh = MeshPart()
    ph_mesh.add_box(0.0, 5.75, 0.0, 48.0, 20.5, 22.0, "weathered_concrete")  # min_y = -4.5m
    ph_mesh.add_box(0.0, 16.5, 0.0, 50.0, 2.0, 24.0, "oxide_steel")
    gantry = MeshPart()
    gantry.add_box(-10.0, 12.0, 0.0, 1.2, 24.0, 1.2, "oxide_steel")
    gantry.add_box(10.0, 12.0, 0.0, 1.2, 24.0, 1.2, "oxide_steel")
    gantry.add_box(0.0, 23.0, 0.0, 24.0, 1.2, 1.4, "industrial_ochre")
    tbays = [
        GlbNodeSpec(
            name=f"TransformerBay_{i}",
            translation=(-14.0 + i * 14.0, 2.5, -14.0),
            mesh= (lambda m=MeshPart(): (m.add_box(0, 0, 0, 5.0, 5.0, 4.0, "oxide_steel"), m)[1])(),
        )
        for i in range(3)
    ]
    tbays.append(GlbNodeSpec(name="GantryTower", translation=(0.0, 0.0, -18.0), mesh=gantry))
    assets.append(
        (
            "powerhouse_220kv.glb",
            "docs/na_hang_ghibli_refs/powerhouse_220kv",
            [GlbNodeSpec(name="Powerhouse220kVRoot", mesh=ph_mesh, children=tbays)],
        )
    )

    # 3. Sông Gâm Highway Bridge (-4.5m pier skirts)
    br_deck = MeshPart()
    br_deck.add_box(0.0, 8.5, 0.0, 11.0, 1.4, 72.0, "weathered_concrete")
    br_deck.add_box(-5.2, 9.8, 0.0, 0.4, 1.2, 72.0, "industrial_ochre")
    br_deck.add_box(5.2, 9.8, 0.0, 0.4, 1.2, 72.0, "industrial_ochre")
    for z_pier in (-22.0, 0.0, 22.0):
        br_deck.add_box(0.0, 1.75, z_pier, 6.5, 12.5, 3.2, "karst_limestone")  # min_y = -4.5m
    arch = MeshPart()
    arch.add_box(0.0, 6.2, 0.0, 8.0, 1.6, 44.0, "weathered_concrete")
    assets.append(
        (
            "gam_river_bridge.glb",
            "docs/na_hang_ghibli_refs/gam_river_bridge",
            [
                GlbNodeSpec(
                    name="GamRiverBridgeRoot",
                    children=[
                        GlbNodeSpec(name="DeckRoadway", mesh=br_deck),
                        GlbNodeSpec(name="ArchSpan", mesh=arch),
                    ],
                )
            ],
        )
    )

    # 4. Tày Vernacular Stilt House (Nhà Sàn, -4.5m stilts)
    stilt = MeshPart()
    for sx in (-4.2, 0.0, 4.2):
        for sz in (-3.2, 0.0, 3.2):
            stilt.add_box(sx, -1.15, sz, 0.36, 6.7, 0.36, "dark_teak_timber")  # min_y = -4.5m -> +2.2m
    stilt.add_box(0.0, 2.3, 0.0, 9.6, 0.3, 7.6, "warm_bamboo")
    stilt.add_box(0.0, 3.9, 0.0, 8.8, 2.9, 6.8, "dark_teak_timber")
    stilt.add_gable_roof(0.0, 5.3, 0.0, 10.8, 2.8, 8.8, "palm_thatch")
    win_glow = MeshPart()
    win_glow.add_box(0.0, 3.9, 3.45, 2.4, 1.1, 0.12, "lantern_amber", vcol=(1.0, 1.0, 0.0, 0.0))
    stair = MeshPart()
    stair.add_box(3.2, 1.1, 4.6, 1.4, 2.4, 1.8, "warm_bamboo")
    assets.append(
        (
            "tay_stilt_house_nha_san.glb",
            "docs/na_hang_ghibli_refs/tay_vernacular_village",
            [
                GlbNodeSpec(
                    name="TayStiltHouseRoot",
                    mesh=stilt,
                    children=[
                        GlbNodeSpec(name="WindowGlowPane", mesh=win_glow),
                        GlbNodeSpec(name="StairFlight", mesh=stair),
                    ],
                )
            ],
        )
    )

    # 5. Floating Fish Raft (Nhà Bè)
    raft = MeshPart()
    raft.add_box(-2.8, -0.1, 0.0, 1.2, 0.9, 8.4, "oxide_steel")
    raft.add_box(2.8, -0.1, 0.0, 1.2, 0.9, 8.4, "oxide_steel")
    raft.add_box(0.0, 0.45, 0.0, 7.2, 0.25, 8.6, "warm_bamboo")
    raft.add_box(0.0, 1.75, -0.6, 4.6, 2.4, 5.2, "dark_teak_timber")
    raft.add_gable_roof(0.0, 2.95, -0.6, 5.6, 1.3, 6.2, "terracotta_roof")
    lantern = MeshPart()
    lantern.add_box(0.0, 1.4, 0.0, 0.14, 2.4, 0.14, "dark_teak_timber")
    lantern.add_box(0.0, 2.5, 0.25, 0.38, 0.48, 0.38, "lantern_amber", vcol=(1.0, 1.0, 0.0, 0.0))
    assets.append(
        (
            "floating_fish_raft.glb",
            "docs/na_hang_ghibli_refs/floating_village_boats",
            [
                GlbNodeSpec(
                    name="FloatingFishRaftRoot",
                    children=[
                        GlbNodeSpec(name="PontoonDeck", mesh=raft),
                        GlbNodeSpec(name="LanternPost", translation=(2.6, 0.5, 3.6), mesh=lantern),
                    ],
                )
            ],
        )
    )

    # 6. Tày Bamboo Waterwheel Cluster (Cọn Nước)
    ww_frame = MeshPart()
    ww_frame.add_box(-0.8, 0.2, 0.0, 0.4, 5.2, 2.4, "dark_teak_timber")
    ww_frame.add_box(0.8, 0.2, 0.0, 0.4, 5.2, 2.4, "dark_teak_timber")
    rotor = MeshPart()
    for spoke_i in range(8):
        ang = spoke_i * math.pi / 4.0
        cy = math.cos(ang) * 2.6
        cz = math.sin(ang) * 2.6
        rotor.add_box(0.0, cy * 0.5, cz * 0.5, 0.18, 0.18, 5.2, "warm_bamboo")
        rotor.add_box(0.0, cy, cz, 0.9, 0.28, 0.28, "warm_bamboo")
    assets.append(
        (
            "tay_waterwheel_cluster.glb",
            "docs/na_hang_ghibli_refs/tay_dao_cultural_props",
            [
                GlbNodeSpec(
                    name="TayWaterwheelRoot",
                    mesh=ww_frame,
                    children=[GlbNodeSpec(name="WaterwheelRotor", translation=(0.0, 2.8, 0.0), mesh=rotor)],
                )
            ],
        )
    )

    # 7. Cultural Craft Pavilion (Rượu Men Lá & Shan Tuyết Tea, -4.5m skirt)
    pav = MeshPart()
    for sx in (-3.0, 3.0):
        for sz in (-2.5, 2.5):
            pav.add_box(sx, -0.75, sz, 0.34, 7.5, 0.34, "dark_teak_timber")  # min_y = -4.5m -> +3.0m
    pav.add_box(0.0, 0.15, 0.0, 6.8, 0.3, 5.8, "weathered_concrete")
    pav.add_gable_roof(0.0, 3.0, 0.0, 7.8, 1.9, 6.8, "terracotta_roof")
    still = MeshPart()
    still.add_cylinder_y(0.0, 0.3, 1.9, 0.0, 0.65, 0.42, 10, "industrial_ochre")
    roaster = MeshPart()
    roaster.add_cylinder_y(0.0, 0.3, 1.1, 0.0, 0.8, 0.9, 10, "oxide_steel")
    assets.append(
        (
            "cultural_craft_pavilion.glb",
            "docs/na_hang_ghibli_refs/ruou_men_la_distillery",
            [
                GlbNodeSpec(
                    name="CulturalCraftPavilionRoot",
                    mesh=pav,
                    children=[
                        GlbNodeSpec(name="DistilleryStill", translation=(-1.4, 0.0, 0.0), mesh=still),
                        GlbNodeSpec(name="TeaRoaster", translation=(1.5, 0.0, 0.0), mesh=roaster),
                    ],
                )
            ],
        )
    )

    # 8. Foliage Broadleaf Canopy (baked spherized gouache normals + COLOR_0)
    trunk = MeshPart()
    trunk.add_cylinder_y(0.0, -0.6, 4.2, 0.0, 0.42, 0.24, 8, "dark_teak_timber", vcol=(0.55, 0.0, 0.0, 0.0))
    crown = MeshPart()
    crown.add_crown_ellipsoid(0.0, 5.4, 0.0, 2.9, 2.4, 2.8, 7, 10, "spring_meadow", 0.15)
    crown.add_crown_ellipsoid(-1.3, 4.6, 0.8, 1.9, 1.7, 1.9, 6, 8, "deep_viridian", 0.48)
    crown.add_crown_ellipsoid(1.2, 6.1, -0.5, 2.0, 1.8, 2.0, 6, 8, "golden_chartreuse", 0.77)
    assets.append(
        (
            "foliage_broadleaf_canopy.glb",
            "docs/na_hang_ghibli_refs/_area_vibe",
            [
                GlbNodeSpec(
                    name="FoliageBroadleafRoot",
                    children=[
                        GlbNodeSpec(name="Trunk", mesh=trunk),
                        GlbNodeSpec(name="CanopyCrown", mesh=crown),
                    ],
                )
            ],
        )
    )

    # 9. Foliage Bamboo & Ancient Shan Tuyết Tea
    culms = MeshPart()
    for bx, bz, h_top in ((-0.35, -0.2, 6.2), (0.32, -0.15, 6.8), (0.0, 0.35, 5.8)):
        culms.add_cylinder_y(bx, -0.4, h_top, bz, 0.11, 0.06, 6, "warm_bamboo", vcol=(0.75, 0.2, 0.3, 0.25))
    leaves = MeshPart()
    leaves.add_crown_ellipsoid(0.0, 5.8, 0.0, 1.8, 1.6, 1.8, 6, 8, "backlit_foliage", 0.33)
    assets.append(
        (
            "foliage_bamboo_shan_tea.glb",
            "docs/na_hang_ghibli_refs/shan_tuyet_tea_and_bees",
            [
                GlbNodeSpec(
                    name="FoliageBambooRoot",
                    children=[
                        GlbNodeSpec(name="BambooCulms", mesh=culms),
                        GlbNodeSpec(name="LeafClusters", mesh=leaves),
                    ],
                )
            ],
        )
    )

    # 10. Karst Limestone Outcrop / Boulder (-2.0m embed skirt)
    boulder = MeshPart()
    boulder.add_cylinder_y(0.0, -2.0, 2.8, 0.0, 2.4, 1.3, 7, "karst_limestone")
    boulder.add_crown_ellipsoid(0.0, 2.7, 0.0, 1.4, 0.65, 1.3, 4, 7, "spring_meadow", 0.0)
    assets.append(
        (
            "karst_limestone_boulder.glb",
            "docs/na_hang_ghibli_refs/_roi_target",
            [GlbNodeSpec(name="BoulderBody", mesh=boulder)],
        )
    )

    # 11. Vehicle: Wooden Long-Tail Motorboat (+Z forward)
    hull = MeshPart()
    hull.add_box(0.0, 0.15, 0.0, 1.8, 0.7, 7.2, "dark_teak_timber")
    hull.add_box(0.0, 0.35, 4.1, 1.0, 0.55, 1.4, "dark_teak_timber")  # bow
    canopy = MeshPart()
    canopy.add_gable_roof(0.0, 1.55, -0.3, 1.9, 0.45, 4.2, "tay_indigo_cloth")
    prop = MeshPart()
    prop.add_box(0.0, 0.0, -1.2, 0.12, 0.12, 2.4, "oxide_steel")
    assets.append(
        (
            "vehicle_wooden_motorboat.glb",
            "docs/na_hang_ghibli_refs/floating_village_boats",
            [
                GlbNodeSpec(
                    name="WoodenMotorboatRoot",
                    mesh=hull,
                    children=[
                        GlbNodeSpec(name="Canopy", mesh=canopy),
                        GlbNodeSpec(name="PropellerShaft", translation=(0.0, 0.1, -3.6), mesh=prop),
                    ],
                )
            ],
        )
    )

    # 12. Vehicle: Mountain Scooter (+Z forward, articulated wheels & fork)
    sc_body = MeshPart()
    sc_body.add_box(0.0, 0.58, -0.1, 0.48, 0.46, 1.35, "dao_crimson_trim")
    sc_body.add_box(0.0, 0.84, -0.25, 0.42, 0.16, 0.75, "dark_teak_timber")  # seat
    wheel_f = MeshPart()
    wheel_f.add_cylinder_y(0.0, -0.08, 0.08, 0.0, 0.28, 0.28, 10, "oxide_steel")
    wheel_r = MeshPart()
    wheel_r.add_cylinder_y(0.0, -0.08, 0.08, 0.0, 0.28, 0.28, 10, "oxide_steel")
    fork = MeshPart()
    fork.add_box(0.0, 0.35, 0.0, 0.68, 0.10, 0.12, "oxide_steel")
    hlight = MeshPart()
    hlight.add_box(0.0, 0.0, 0.12, 0.18, 0.16, 0.12, "lantern_amber", vcol=(1.0, 1.0, 0.0, 0.0))
    assets.append(
        (
            "vehicle_mountain_scooter.glb",
            "docs/na_hang_ghibli_refs/gam_river_bridge",
            [
                GlbNodeSpec(
                    name="MountainScooterRoot",
                    mesh=sc_body,
                    children=[
                        GlbNodeSpec(name="WheelFront", translation=(0.0, 0.28, 0.65), mesh=wheel_f),
                        GlbNodeSpec(name="WheelRear", translation=(0.0, 0.28, -0.62), mesh=wheel_r),
                        GlbNodeSpec(
                            name="SteeringFork",
                            translation=(0.0, 0.72, 0.52),
                            mesh=fork,
                            children=[GlbNodeSpec(name="HeadlightCone", translation=(0.0, 0.34, 0.05), mesh=hlight)],
                        ),
                    ],
                )
            ],
        )
    )

    # 13. Clean-Slate 24+ Bone Humanoid Ghibli Villager Rig + 5-Panel Áo Chàm + 7D Sockets
    def _build_upturned_slipper_foot() -> tuple[MeshPart, MeshPart]:
        """Sculpted Tày/Dao embroidered cloth slipper (hài thêu, ref_01.jpg) flush at world y = 0.000m."""
        foot_m = MeshPart()
        # Flat grounded sole pad: local y in [-0.060, -0.044] -> world y = 0.000m at ankle y = 0.060m
        foot_m.add_box(0.0, -0.052, 0.018, 0.092, 0.016, 0.146, "dark_teak_timber")
        # Contoured cloth slipper heel & vamp upper (clamped strictly >= -0.048 locally)
        foot_m.add_lathe_y(
            0.0,
            0.012,
            [(0.045, -0.046), (0.048, -0.022), (0.041, 0.004), (0.036, 0.016)],
            10,
            "dao_crimson_trim",
            scale_x=0.96,
            scale_z=1.55,
            cap_top=True,
        )

        # Upturned slipper toe cap (LeftToes / RightToes at (0, -0.045, 0.090) -> world y = 0.015m)
        # Sole starts at local y = -0.015m (world y = 0.000m) and sweeps gracefully upward to +0.022m at tip
        toe_m = MeshPart()
        segs_z = 4
        for iz in range(segs_z):
            t0 = iz / segs_z
            t1 = (iz + 1) / segs_z

            def _ring(t: float) -> tuple[float, float, float, float]:
                z = t * 0.062
                hw = 0.044 * (1.0 - 0.72 * (t**1.25))
                y_bot = -0.015 + (t**1.7) * 0.028
                y_top = 0.014 + (t**1.35) * 0.018 * (1.0 - 0.25 * t)
                return hw, y_bot, y_top, z

            hw0, yb0, yt0, z0 = _ring(t0)
            hw1, yb1, yt1, z1 = _ring(t1)
            sw_top = "dao_crimson_trim" if iz < 2 else "industrial_ochre"
            # Top arch, bottom upturned sole, left & right sides (CCW outward)
            toe_m.add_quad((-hw0, yt0, z0), (-hw1, yt1, z1), (hw1, yt1, z1), (hw0, yt0, z0), sw_top)
            toe_m.add_quad((-hw0, yb0, z0), (hw0, yb0, z0), (hw1, yb1, z1), (-hw1, yb1, z1), "dark_teak_timber")
            toe_m.add_quad((hw0, yb0, z0), (hw0, yt0, z0), (hw1, yt1, z1), (hw1, yb1, z1), sw_top)
            toe_m.add_quad((-hw0, yb0, z0), (-hw1, yb1, z1), (-hw1, yt1, z1), (-hw0, yt0, z0), sw_top)
        return foot_m, toe_m

    def _build_sculpted_hand(side_sign: float) -> MeshPart:
        """Organic Studio Ghibli warm-skin palm with articulated thumb silhouette."""
        hm = MeshPart()
        hm.add_sculpted_ellipsoid(0.0, -0.042, 0.004, 0.030, 0.044, 0.022, 6, 8, "warm_skin_tone")
        hm.add_sculpted_ellipsoid(
            -side_sign * 0.024, -0.028, 0.018, 0.013, 0.022, 0.013, 5, 6, "warm_skin_tone"
        )
        return hm

    # Socket default meshes (clean lathe/sculpted topology)
    hat_non_la = MeshPart()
    hat_non_la.add_lathe_y(
        0.0,
        0.0,
        [(0.31, -0.01), (0.22, 0.055), (0.11, 0.12), (0.012, 0.175)],
        16,
        "palm_thatch",
        cap_top=True,
    )
    hat_non_la.add_lathe_y(0.0, 0.0, [(0.312, -0.016), (0.315, -0.004)], 16, "warm_bamboo")

    glasses = MeshPart()
    for gx in (-0.040, 0.040):
        glasses.add_lathe_y(gx, 0.0, [(0.024, -0.006), (0.026, 0.006)], 10, "oxide_steel")
    glasses.add_box(0.0, 0.0, 0.0, 0.032, 0.008, 0.008, "oxide_steel")

    prop_basket = MeshPart()
    prop_basket.add_lathe_y(
        0.0,
        0.0,
        [(0.075, -0.17), (0.105, -0.10), (0.128, -0.01), (0.138, 0.06)],
        12,
        "warm_bamboo",
        cap_bottom=True,
    )
    prop_basket.add_sculpted_ellipsoid(0.0, 0.055, 0.0, 0.115, 0.038, 0.115, 5, 8, "spring_meadow")

    # Sculpted Ghibli Head + Nose Bridge + Bilateral Ears + Hair Chignon + Jaw + Eyes
    head_mesh = MeshPart()
    # Cranium + soft Ghibli cheeks
    head_mesh.add_sculpted_ellipsoid(
        0.0, 0.112, 0.0, 0.106, 0.120, 0.110, 8, 12, "warm_skin_tone", cheek_fullness=0.09
    )
    # 3D sculpted nose bridge & rosy Ghibli cheeks
    head_mesh.add_sculpted_ellipsoid(0.0, 0.098, 0.110, 0.015, 0.022, 0.022, 4, 6, "warm_skin_tone")
    for s_ear in (-1.0, 1.0):
        # Sculpted outer ear + subtle silver Tày hoop earring
        head_mesh.add_sculpted_ellipsoid(
            s_ear * 0.104, 0.102, -0.006, 0.015, 0.028, 0.020, 4, 6, "warm_skin_tone"
        )
        head_mesh.add_box(s_ear * 0.108, 0.074, -0.006, 0.006, 0.020, 0.020, "weathered_concrete")
        # Gouache eyebrow arc
        head_mesh.add_box(s_ear * 0.038, 0.146, 0.098, 0.030, 0.007, 0.008, "dark_teak_timber")
    # Sculpted dark indigo-black hair cap + rear Tày chignon bun (búi tóc)
    head_mesh.add_sculpted_ellipsoid(0.0, 0.138, -0.014, 0.111, 0.106, 0.114, 7, 10, "tay_indigo_cloth")
    head_mesh.add_sculpted_ellipsoid(0.0, 0.118, -0.122, 0.048, 0.046, 0.046, 5, 7, "dark_teak_timber")

    jaw_mesh = MeshPart()
    jaw_mesh.add_sculpted_ellipsoid(0.0, -0.008, 0.032, 0.048, 0.026, 0.042, 4, 7, "warm_skin_tone")
    jaw_mesh.add_box(0.0, 0.012, 0.064, 0.028, 0.006, 0.008, "dao_crimson_trim")  # warm Ghibli smile

    def _build_eye_mesh(side_sign: float) -> MeshPart:
        em = MeshPart()
        em.add_sculpted_ellipsoid(0.0, 0.0, 0.0, 0.016, 0.019, 0.010, 4, 6, "weathered_concrete")  # sclera
        em.add_sculpted_ellipsoid(0.0, 0.0, 0.006, 0.011, 0.014, 0.007, 4, 6, "dark_teak_timber")  # warm iris
        em.add_sculpted_ellipsoid(
            side_sign * 0.004, 0.005, 0.011, 0.004, 0.004, 0.003, 3, 5, "lantern_amber"
        )  # catchlight
        return em

    scarf_tail_0_mesh = MeshPart()
    scarf_tail_0_mesh.add_curved_cloth_panel(0.12, 0.14, 0.13, -0.006, -0.012, 0.016, 3, 2, "dao_crimson_trim")
    scarf_tail_1_mesh = MeshPart()
    scarf_tail_1_mesh.add_curved_cloth_panel(
        0.14, 0.11, 0.12, -0.004, -0.016, 0.014, 3, 2, "dao_crimson_trim", trim_swatch="industrial_ochre"
    )

    head_node = GlbNodeSpec(
        name="Head",
        translation=(0.0, 0.08, 0.0),
        mesh=head_mesh,
        children=[
            GlbNodeSpec(name="Jaw", translation=(0.0, 0.042, 0.036), mesh=jaw_mesh),
            GlbNodeSpec(name="EyeL", translation=(-0.038, 0.116, 0.098), mesh=_build_eye_mesh(-1.0)),
            GlbNodeSpec(name="EyeR", translation=(0.038, 0.116, 0.098), mesh=_build_eye_mesh(1.0)),
            GlbNodeSpec(
                name="HeadHatSocket",
                translation=(0.0, 0.215, 0.0),
                children=[GlbNodeSpec(name="ConicalNonLaMesh", mesh=hat_non_la)],
            ),
            GlbNodeSpec(
                name="FaceGlassesSocket",
                translation=(0.0, 0.116, 0.112),
                children=[GlbNodeSpec(name="GlassesMesh", mesh=glasses)],
            ),
            GlbNodeSpec(
                name="HeadscarfTail_0",
                translation=(0.0, 0.135, -0.112),
                mesh=scarf_tail_0_mesh,
                children=[
                    GlbNodeSpec(name="HeadscarfTail_1", translation=(0.0, -0.13, -0.012), mesh=scarf_tail_1_mesh)
                ],
            ),
        ],
    )

    neck_mesh = MeshPart()
    neck_mesh.add_lathe_y(0.0, 0.0, [(0.044, -0.01), (0.038, 0.045), (0.036, 0.09)], 10, "warm_skin_tone")
    neck_node = GlbNodeSpec(
        name="Neck",
        translation=(0.0, 0.26, 0.0),
        mesh=neck_mesh,
        children=[head_node],
    )

    # Bilateral Clavicle/Shoulder -> Tapered Upper Sleeve -> Flared Forearm Cuff -> Sculpted Hand + Prop Socket
    def _build_clavicle_mesh(side_sign: float) -> MeshPart:
        cm = MeshPart()
        cm.add_sculpted_ellipsoid(side_sign * 0.055, -0.005, 0.0, 0.068, 0.042, 0.056, 5, 8, "tay_indigo_cloth")
        return cm

    upper_arm_mesh = MeshPart()
    upper_arm_mesh.add_lathe_y(
        0.0, 0.0, [(0.042, -0.23), (0.046, -0.12), (0.052, 0.0), (0.044, 0.02)], 10, "tay_indigo_cloth", cap_top=True
    )

    lower_arm_mesh = MeshPart()
    # Wide Tày indigo forearm sleeve + pale indigo woven cuff trim (ref_01.jpg)
    lower_arm_mesh.add_lathe_y(
        0.0, 0.0, [(0.050, -0.185), (0.046, -0.09), (0.041, 0.01)], 10, "tay_indigo_cloth"
    )
    lower_arm_mesh.add_lathe_y(
        0.0, 0.0, [(0.052, -0.21), (0.051, -0.185)], 10, "weathered_concrete", cap_bottom=True
    )

    l_hand = GlbNodeSpec(
        name="LeftHand",
        translation=(0.0, -0.21, 0.0),
        mesh=_build_sculpted_hand(-1.0),
        children=[GlbNodeSpec(name="LeftHandPropSocket", translation=(0.0, -0.05, 0.055))],
    )
    l_low_arm = GlbNodeSpec(
        name="LeftLowerArm", translation=(0.0, -0.23, 0.0), mesh=lower_arm_mesh, children=[l_hand]
    )
    l_up_arm = GlbNodeSpec(
        name="LeftUpperArm", translation=(-0.115, -0.01, 0.0), mesh=upper_arm_mesh, children=[l_low_arm]
    )
    l_shoulder = GlbNodeSpec(
        name="LeftShoulder", translation=(-0.065, 0.22, 0.0), mesh=_build_clavicle_mesh(-1.0), children=[l_up_arm]
    )

    r_hand = GlbNodeSpec(
        name="RightHand",
        translation=(0.0, -0.21, 0.0),
        mesh=_build_sculpted_hand(1.0),
        children=[
            GlbNodeSpec(
                name="RightHandPropSocket",
                translation=(0.0, -0.05, 0.055),
                children=[GlbNodeSpec(name="DefaultTeaBasketProp", mesh=prop_basket)],
            )
        ],
    )
    r_low_arm = GlbNodeSpec(
        name="RightLowerArm", translation=(0.0, -0.23, 0.0), mesh=lower_arm_mesh, children=[r_hand]
    )
    r_up_arm = GlbNodeSpec(
        name="RightUpperArm", translation=(0.115, -0.01, 0.0), mesh=upper_arm_mesh, children=[r_low_arm]
    )
    r_shoulder = GlbNodeSpec(
        name="RightShoulder", translation=(0.065, 0.22, 0.0), mesh=_build_clavicle_mesh(1.0), children=[r_up_arm]
    )

    # Contoured 5-Panel Áo Chàm Chest + Silver Kiềng Cổ Torque + Diagonal Right-Shoulder Button Placket
    chest_mesh = MeshPart()
    chest_mesh.add_lathe_y(
        0.0,
        0.0,
        [(0.136, -0.01), (0.152, 0.09), (0.162, 0.19), (0.128, 0.25), (0.068, 0.268)],
        14,
        "tay_indigo_cloth",
        scale_x=1.06,
        scale_z=0.72,
        cap_top=True,
    )
    # Silver Kiềng cổ neck torque ring
    chest_mesh.add_lathe_y(
        0.0, 0.008, [(0.078, 0.246), (0.084, 0.254), (0.076, 0.262)], 14, "weathered_concrete"
    )
    # Diagonal right-shoulder Áo chàm placket seam + brass/silver buttons (ref_01.jpg)
    for b_idx in range(4):
        bt = b_idx / 3.0
        bx = 0.015 + bt * 0.115
        by = 0.24 - bt * 0.19
        bz = 0.088 + math.sin(bt * math.pi) * 0.024
        chest_mesh.add_box(bx, by, bz, 0.014, 0.014, 0.012, "industrial_ochre")

    chest_node = GlbNodeSpec(
        name="Chest",
        translation=(0.0, 0.18, 0.0),
        mesh=chest_mesh,
        children=[
            neck_node,
            l_shoulder,
            r_shoulder,
            GlbNodeSpec(name="BackPackSocket", translation=(0.0, 0.13, -0.118)),
        ],
    )

    # Contoured Lumbar Spine + Wide Woven Waist Sash (Thắt lưng) + Spring-Bone Sash & Apron Chains
    spine_mesh = MeshPart()
    spine_mesh.add_lathe_y(
        0.0,
        0.0,
        [(0.144, -0.01), (0.132, 0.07), (0.138, 0.185)],
        14,
        "tay_indigo_cloth",
        scale_x=1.04,
        scale_z=0.72,
    )
    # Wide dark waist sash band (ref_01.jpg)
    spine_mesh.add_lathe_y(
        0.0,
        0.0,
        [(0.148, 0.005), (0.145, 0.078)],
        14,
        "dark_teak_timber",
        scale_x=1.05,
        scale_z=0.75,
    )

    apron_0_mesh = MeshPart()
    apron_0_mesh.add_curved_cloth_panel(0.19, 0.21, 0.14, 0.012, 0.008, 0.014, 4, 2, "dao_crimson_trim")
    apron_1_mesh = MeshPart()
    apron_1_mesh.add_curved_cloth_panel(
        0.21, 0.23, 0.14, 0.010, 0.012, 0.014, 4, 2, "dao_crimson_trim", trim_swatch="industrial_ochre"
    )

    sash_0_mesh = MeshPart()
    sash_0_mesh.add_curved_cloth_panel(0.065, 0.075, 0.14, -0.004, -0.010, 0.012, 2, 2, "dao_crimson_trim")
    sash_1_mesh = MeshPart()
    sash_1_mesh.add_curved_cloth_panel(
        0.075, 0.060, 0.14, -0.004, -0.014, 0.012, 2, 2, "dao_crimson_trim", trim_swatch="lantern_amber"
    )

    spine_node = GlbNodeSpec(
        name="Spine",
        translation=(0.0, 0.06, 0.0),
        mesh=spine_mesh,
        children=[
            chest_node,
            GlbNodeSpec(
                name="ApronHem_0",
                translation=(0.0, 0.02, 0.106),
                mesh=apron_0_mesh,
                children=[GlbNodeSpec(name="ApronHem_1", translation=(0.0, -0.14, 0.008), mesh=apron_1_mesh)],
            ),
            GlbNodeSpec(
                name="SashTail_0",
                translation=(0.115, 0.03, -0.088),
                mesh=sash_0_mesh,
                children=[GlbNodeSpec(name="SashTail_1", translation=(0.0, -0.14, -0.010), mesh=sash_1_mesh)],
            ),
        ],
    )

    # Bilateral 3-Segment Lower Limbs: Thigh -> Wide Flared Indigo Trouser Calf -> Slipper Foot -> Upturned Toes
    thigh_mesh = MeshPart()
    thigh_mesh.add_lathe_y(
        0.0, 0.0, [(0.064, -0.39), (0.072, -0.19), (0.078, 0.01)], 10, "tay_indigo_cloth", cap_top=True
    )
    calf_mesh = MeshPart()
    # Authentic wide flared Tày indigo trousers (quần chàm ống rộng, ref_01.jpg)
    calf_mesh.add_lathe_y(
        0.0, 0.0, [(0.084, -0.35), (0.076, -0.18), (0.064, 0.01)], 10, "tay_indigo_cloth", cap_bottom=True
    )

    l_foot_mesh, l_toe_mesh = _build_upturned_slipper_foot()
    r_foot_mesh, r_toe_mesh = _build_upturned_slipper_foot()

    l_toes = GlbNodeSpec(name="LeftToes", translation=(0.0, -0.045, 0.090), mesh=l_toe_mesh)
    l_foot = GlbNodeSpec(name="LeftFoot", translation=(0.0, -0.39, 0.0), mesh=l_foot_mesh, children=[l_toes])
    l_low_leg = GlbNodeSpec(name="LeftLowerLeg", translation=(0.0, -0.39, 0.0), mesh=calf_mesh, children=[l_foot])
    l_up_leg = GlbNodeSpec(name="LeftUpperLeg", translation=(-0.095, 0.0, 0.0), mesh=thigh_mesh, children=[l_low_leg])

    r_toes = GlbNodeSpec(name="RightToes", translation=(0.0, -0.045, 0.090), mesh=r_toe_mesh)
    r_foot = GlbNodeSpec(name="RightFoot", translation=(0.0, -0.39, 0.0), mesh=r_foot_mesh, children=[r_toes])
    r_low_leg = GlbNodeSpec(name="RightLowerLeg", translation=(0.0, -0.39, 0.0), mesh=calf_mesh, children=[r_foot])
    r_up_leg = GlbNodeSpec(name="RightUpperLeg", translation=(0.095, 0.0, 0.0), mesh=thigh_mesh, children=[r_low_leg])

    # Split Front & Back 5-Panel Side-Slit Áo Chàm Skirt Panels (TunicHemFront / TunicHemBack, ref_01.jpg)
    hem_front_mesh = MeshPart()
    hem_front_mesh.add_curved_cloth_panel(0.28, 0.34, 0.34, 0.022, 0.014, 0.014, 5, 3, "tay_indigo_cloth")
    hem_back_mesh = MeshPart()
    hem_back_mesh.add_curved_cloth_panel(0.28, 0.35, 0.35, -0.022, -0.014, 0.014, 5, 3, "tay_indigo_cloth")

    hips_mesh = MeshPart()
    hips_mesh.add_sculpted_ellipsoid(0.0, 0.015, 0.0, 0.152, 0.068, 0.108, 5, 9, "tay_indigo_cloth")

    hips_node = GlbNodeSpec(
        name="Hips",
        translation=(0.0, 0.84, 0.0),
        mesh=hips_mesh,
        children=[
            spine_node,
            l_up_leg,
            r_up_leg,
            GlbNodeSpec(name="TunicHemFront", translation=(0.0, 0.04, 0.088), mesh=hem_front_mesh),
            GlbNodeSpec(name="TunicHemBack", translation=(0.0, 0.04, -0.088), mesh=hem_back_mesh),
        ],
    )
    assets.append(
        (
            "character_ghibli_villager_base.glb",
            "docs/na_hang_ghibli_refs/ghibli_tay_dao_characters",
            [GlbNodeSpec(name="VillagerHumanoidRoot", children=[hips_node])],
        )
    )

    # 14. Fauna: Na Hang Water Buffalo (Trâu Na Hang)
    buf_body = MeshPart()
    buf_body.add_box(0.0, 0.95, 0.0, 0.92, 0.85, 1.85, "oxide_steel")
    for lx in (-0.34, 0.34):
        for lz in (-0.65, 0.65):
            buf_body.add_box(lx, 0.32, lz, 0.20, 0.65, 0.20, "oxide_steel")
    buf_head = MeshPart()
    buf_head.add_box(0.0, 0.0, 0.28, 0.52, 0.48, 0.58, "oxide_steel")
    buf_head.add_box(-0.42, 0.22, 0.22, 0.48, 0.10, 0.14, "karst_limestone")  # left horn
    buf_head.add_box(0.42, 0.22, 0.22, 0.48, 0.10, 0.14, "karst_limestone")  # right horn
    buf_tail = MeshPart()
    buf_tail.add_box(0.0, -0.25, -0.06, 0.08, 0.52, 0.08, "oxide_steel")
    assets.append(
        (
            "fauna_water_buffalo.glb",
            "docs/na_hang_ghibli_refs/nahang_water_buffalo_dog",
            [
                GlbNodeSpec(
                    name="WaterBuffaloRoot",
                    mesh=buf_body,
                    children=[
                        GlbNodeSpec(name="HeadPivot", translation=(0.0, 1.12, 0.92), mesh=buf_head),
                        GlbNodeSpec(name="TailPivot", translation=(0.0, 1.10, -0.92), mesh=buf_tail),
                    ],
                )
            ],
        )
    )

    # 15. Fauna: White River Egret (Cò Trắng Sông Gâm)
    eg_body = MeshPart()
    eg_body.add_box(0.0, 0.42, 0.0, 0.22, 0.20, 0.48, "weathered_concrete")
    eg_body.add_box(0.0, 0.64, 0.24, 0.09, 0.32, 0.09, "weathered_concrete")
    eg_body.add_box(0.0, 0.76, 0.42, 0.05, 0.05, 0.26, "industrial_ochre")  # beak
    wing_l = MeshPart()
    wing_l.add_box(-0.34, 0.0, 0.0, 0.64, 0.04, 0.30, "weathered_concrete")
    wing_r = MeshPart()
    wing_r.add_box(0.34, 0.0, 0.0, 0.64, 0.04, 0.30, "weathered_concrete")
    assets.append(
        (
            "fauna_mountain_egret.glb",
            "docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna",
            [
                GlbNodeSpec(
                    name="MountainEgretRoot",
                    mesh=eg_body,
                    children=[
                        GlbNodeSpec(name="WingLeft", translation=(-0.10, 0.48, 0.0), mesh=wing_l),
                        GlbNodeSpec(name="WingRight", translation=(0.10, 0.48, 0.0), mesh=wing_r),
                    ],
                )
            ],
        )
    )

    return assets


def main() -> int:
    atlas_path = generate_palette_atlas(TEXTURES_DIR / "KazuoOgaPaletteAtlas.png")
    records: list[dict[str, Any]] = []
    for filename, ref_dir, roots in _build_all_assets():
        meta = export_glb(roots, MODELS_DIR / filename)
        meta["reference_photo_dir"] = ref_dir
        records.append(meta)

    manifest = {
        "schema_version": "1.0.0",
        "palette_atlas": str(atlas_path.relative_to(REPO_ROOT)),
        "material_law": {"roughness_min": 0.74, "metallic_max": 0.08},
        "assets": records,
    }
    manifest_path = MODELS_DIR / "asset_kit_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    total_bytes = sum(r["bytes"] for r in records)
    print(
        f"Generated {len(records)} clean-slate glTF 2.0 (.glb) assets "
        f"({total_bytes / 1024:.1f} KB total) + KazuoOgaPaletteAtlas.png"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
