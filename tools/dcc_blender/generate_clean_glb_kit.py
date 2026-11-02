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
import shutil
import struct
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "unity_client" / "Assets" / "_FreeGuy" / "Art" / "Models"
TEXTURES_DIR = REPO_ROOT / "unity_client" / "Assets" / "_FreeGuy" / "Art" / "Textures"
WEB_KIT_DIR = REPO_ROOT / "frontend" / "public" / "ghibli-kit"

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

# Mip-safe 64x32 px botanical & countryside sub-swatches tucked into outer strips of row 3
# (y = 480..512 and x = 256..512, y = 384..416), preserving 100% of existing 4x4 cell centers!
BOTANICAL_SUB_SWATCHES: list[tuple[str, str, int, int, int, int]] = [
    ("poppy_scarlet", "#e64536", 0, 480, 64, 512),
    ("cosmos_coral_pink", "#f2889b", 64, 480, 128, 512),
    ("daylily_orange", "#f08a2b", 128, 480, 192, 512),
    ("sunflower_gold", "#f5c63c", 192, 480, 256, 512),
    ("lupine_lavender", "#8974c9", 256, 480, 320, 512),
    ("blossom_ivory", "#f8faf0", 320, 480, 384, 512),
    ("sunflower_umber", "#432b1d", 384, 480, 448, 512),
    ("emerald_rice_blade", "#4aa33e", 448, 480, 512, 512),
    ("willow_chartreuse", "#b2d856", 256, 384, 320, 416),
    ("cypress_viridian", "#2b6e44", 320, 384, 384, 416),
    ("mossy_cobble_ochre", "#a8987a", 384, 384, 448, 416),
    ("weathered_pole_bark", "#4b382a", 448, 384, 512, 416),
]

SWATCH_UV_LOOKUP: dict[str, tuple[float, float]] = {}
SWATCH_UV_HALF_EXTENT: dict[str, tuple[float, float]] = {}
for _idx, (_name, _hex) in enumerate(PALETTE_SWATCHES):
    _col = _idx % 4
    _row = _idx // 4
    # Standard glTF 2.0 top-left (0, 0) UV convention: both Three.js GLTFLoader (flipY=false)
    # and Unity 6 glTFast (uv.y = 1 - uv.y) resolve row 0 (top) at v = 0.125 identically!
    SWATCH_UV_LOOKUP[_name] = ((_col + 0.5) / 4.0, (_row + 0.5) / 4.0)
    SWATCH_UV_HALF_EXTENT[_name] = (0.035, 0.035)

for _sub_name, _sub_hex, _x0, _y0, _x1, _y1 in BOTANICAL_SUB_SWATCHES:
    SWATCH_UV_LOOKUP[_sub_name] = (0.5 * (_x0 + _x1) / 512.0, 0.5 * (_y0 + _y1) / 512.0)
    SWATCH_UV_HALF_EXTENT[_sub_name] = (0.012, 0.008)


def _hex_to_rgb01(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)


def generate_palette_atlas(out_path: Path) -> Path:
    """Render a 512x512 RGBA8 Kazuo Oga gouache 4x4 swatch + floral sub-swatch atlas with brush grain."""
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

    for _sub_name, hex_code, x0, y0, x1, y1 in BOTANICAL_SUB_SWATCHES:
        r0, g0, b0 = _hex_to_rgb01(hex_code)
        patch_grain = grain_variation[y0:y1, x0:x1] * 0.85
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
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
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
        self.uvs.extend([(ux - hu, uy - hv), (ux + hu, uy - hv), (ux + hu, uy + hv), (ux - hu, uy + hv)])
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
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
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
                self.uvs.append((ux + (u_frac - 0.5) * 2.0 * hu, uy + (v_frac - 0.5) * 2.0 * hv))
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
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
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
                self.uvs.append((ux + (s / sectors - 0.5) * 2.0 * hu, uy + (r / rings - 0.5) * 2.0 * hv))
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

    def _emit_tri_outward(
        self,
        i0: int,
        i1: int,
        i2: int,
        ref_out: tuple[float, float, float],
    ) -> None:
        p0, p1, p2 = self.positions[i0], self.positions[i1], self.positions[i2]
        e1 = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
        e2 = (p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2])
        cx = e1[1] * e2[2] - e1[2] * e2[1]
        cy = e1[2] * e2[0] - e1[0] * e2[2]
        cz = e1[0] * e2[1] - e1[1] * e2[0]
        if cx * ref_out[0] + cy * ref_out[1] + cz * ref_out[2] >= 0.0:
            self.indices.extend([i0, i1, i2])
        else:
            self.indices.extend([i0, i2, i1])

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
        sss_scale: float = 1.0,
        crown_center: tuple[float, float, float] | None = None,
        flutter_min: float = 0.15,
        flutter_max: float = 1.0,
    ) -> None:
        """Foliage cluster with baked 75% spherized + 25% +Y normals & COLOR_0 [AO, SSS, phase, flutter]."""
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
        ccx, ccy, ccz = crown_center if crown_center is not None else (cx, cy, cz)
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
                # 75% spherized outward from crown centroid + 25% upward (+Y) normal transfer
                rx_dir = px - ccx
                ry_dir = py - ccy
                rz_dir = pz - ccz
                rlen = max(1e-6, math.sqrt(rx_dir * rx_dir + ry_dir * ry_dir + rz_dir * rz_dir))
                nx = 0.75 * (rx_dir / rlen)
                ny = 0.75 * (ry_dir / rlen) + 0.25
                nz = 0.75 * (rz_dir / rlen)
                nlen = max(1e-6, math.sqrt(nx * nx + ny * ny + nz * nz))
                ao = max(0.38, min(1.0, 0.55 + 0.45 * dy))
                sss = max(0.0, min(1.0, (0.65 + 0.35 * sin_v) * sss_scale))
                flutter = 0.0 if py <= 0.0 else max(flutter_min, min(flutter_max, flutter_min + (flutter_max - flutter_min) * (0.45 + 0.55 * sin_v)))
                self.positions.append((px, py, pz))
                self.normals.append((nx / nlen, ny / nlen, nz / nlen))
                self.uvs.append((ux + (s / sectors - 0.5) * 2.0 * hu, uy + (r / rings - 0.5) * 2.0 * hv))
                self.colors.append((ao, sss, wind_phase, flutter))

        stride = sectors + 1
        for r in range(rings):
            for s in range(sectors):
                i0 = base + r * stride + s
                i1 = i0 + 1
                i2 = i0 + stride + 1
                i3 = i0 + stride
                self.indices.extend([i0, i1, i2, i0, i2, i3])

    def add_cambered_blade(
        self,
        spine_pts: list[tuple[float, float, float]],
        half_widths: list[float],
        side_dir: tuple[float, float, float],
        swatch: str,
        wind_phase: float,
        flutter_start: float = 0.0,
        flutter_end: float = 0.95,
        ao_start: float = 0.48,
        ao_end: float = 0.98,
        thickness: float = 0.008,
        up_normal_blend: float = 0.60,
        crown_center: tuple[float, float, float] | None = None,
    ) -> None:
        """Two-sided cambered botanical ribbon/petal/frond tapering to a crisp tip (4*(N-1)-2 tris for N spine_pts)."""
        n_pts = len(spine_pts)
        if n_pts < 3 or len(half_widths) != n_pts:
            return
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
        sx, sy, sz = side_dir
        slen = max(1e-6, math.sqrt(sx * sx + sy * sy + sz * sz))
        sx, sy, sz = sx / slen, sy / slen, sz / slen

        def _baked_normal(px: float, py: float, pz: float, face_nx: float, face_ny: float, face_nz: float) -> tuple[float, float, float]:
            if crown_center is not None:
                rx_d = px - crown_center[0]
                ry_d = py - crown_center[1]
                rz_d = pz - crown_center[2]
                rl = max(1e-6, math.sqrt(rx_d * rx_d + ry_d * ry_d + rz_d * rz_d))
                bx = 0.75 * (rx_d / rl)
                by = 0.75 * (ry_d / rl) + 0.25
                bz = 0.75 * (rz_d / rl)
            else:
                bx = (1.0 - up_normal_blend) * face_nx
                by = (1.0 - up_normal_blend) * face_ny + up_normal_blend
                bz = (1.0 - up_normal_blend) * face_nz
            bl = max(1e-6, math.sqrt(bx * bx + by * by + bz * bz))
            return (bx / bl, by / bl, bz / bl)

        # Compute spine tangents & local face normal = normalize(side x tangent)
        face_normals: list[tuple[float, float, float]] = []
        for idx in range(n_pts):
            p_prev = spine_pts[max(0, idx - 1)]
            p_next = spine_pts[min(n_pts - 1, idx + 1)]
            tx, ty, tz = p_next[0] - p_prev[0], p_next[1] - p_prev[1], p_next[2] - p_prev[2]
            fnx = sy * tz - sz * ty
            fny = sz * tx - sx * tz
            fnz = sx * ty - sy * tx
            fl = max(1e-6, math.sqrt(fnx * fnx + fny * fny + fnz * fnz))
            fnx, fny, fnz = fnx / fl, fny / fl, fnz / fl
            if fny < 0.0:
                fnx, fny, fnz = -fnx, -fny, -fnz
            face_normals.append((fnx, fny, fnz))

        for side_sign in (1.0, -1.0):
            ring_pairs: list[tuple[int, int]] = []
            for idx in range(n_pts - 1):
                t = idx / (n_pts - 1)
                cx, cy, cz = spine_pts[idx]
                hw = max(0.002, half_widths[idx])
                fnx, fny, fnz = face_normals[idx]
                off = side_sign * thickness * 0.5 * (1.0 - 0.65 * t)
                camber = side_sign * hw * 0.16
                ao = ao_start + (ao_end - ao_start) * t
                flut = 0.0 if cy <= 0.005 else (flutter_start + (flutter_end - flutter_start) * (t**1.35))
                vcol = (ao, 0.0, wind_phase, max(0.0, min(1.0, flut)))
                n_baked = _baked_normal(cx, cy, cz, fnx * side_sign, fny * side_sign, fnz * side_sign)

                p_left = (
                    cx - sx * hw + fnx * (off - abs(camber) * 0.35),
                    cy - sy * hw + fny * (off - abs(camber) * 0.35),
                    cz - sz * hw + fnz * (off - abs(camber) * 0.35),
                )
                p_right = (
                    cx + sx * hw + fnx * (off - abs(camber) * 0.35),
                    cy + sy * hw + fny * (off - abs(camber) * 0.35),
                    cz + sz * hw + fnz * (off - abs(camber) * 0.35),
                )
                i_l = len(self.positions)
                self.positions.extend([p_left, p_right])
                self.normals.extend([n_baked, n_baked])
                self.uvs.extend(
                    [
                        (ux - hu * 0.8, uy + (t - 0.5) * 1.6 * hv),
                        (ux + hu * 0.8, uy + (t - 0.5) * 1.6 * hv),
                    ]
                )
                self.colors.extend([vcol, vcol])
                ring_pairs.append((i_l, i_l + 1))

            # Crisp pointed tip vertex
            tx_p, ty_p, tz_p = spine_pts[-1]
            fnx_t, fny_t, fnz_t = face_normals[-1]
            tip_pos = (
                tx_p + fnx_t * side_sign * thickness * 0.18,
                ty_p + fny_t * side_sign * thickness * 0.18,
                tz_p + fnz_t * side_sign * thickness * 0.18,
            )
            tip_flut = 0.0 if ty_p <= 0.005 else flutter_end
            i_tip = len(self.positions)
            self.positions.append(tip_pos)
            self.normals.append(_baked_normal(tx_p, ty_p, tz_p, fnx_t * side_sign, fny_t * side_sign, fnz_t * side_sign))
            self.uvs.append((ux, uy + 0.8 * hv))
            self.colors.append((ao_end, 0.0, wind_phase, max(0.0, min(1.0, tip_flut))))

            for seg_i in range(len(ring_pairs) - 1):
                l0, r0 = ring_pairs[seg_i]
                l1, r1 = ring_pairs[seg_i + 1]
                fn = face_normals[seg_i]
                out_ref = (fn[0] * side_sign, fn[1] * side_sign, fn[2] * side_sign)
                self._emit_tri_outward(l0, r0, r1, out_ref)
                self._emit_tri_outward(l0, r1, l1, out_ref)

            l_last, r_last = ring_pairs[-1]
            fn_end = face_normals[-2]
            out_end = (fn_end[0] * side_sign, fn_end[1] * side_sign, fn_end[2] * side_sign)
            self._emit_tri_outward(l_last, r_last, i_tip, out_end)

    def add_curved_tube(
        self,
        pts: list[tuple[float, float, float]],
        radii: list[float],
        sides: int,
        swatch: str,
        wind_phase: float = 0.0,
        flutter_start: float = 0.0,
        flutter_end: float = 0.0,
        ao_start: float = 0.50,
        ao_end: float = 0.92,
        rib_amp: float = 0.0,
        cap_end: bool = False,
    ) -> None:
        """Smooth parallel-transported 3D tube along curved spine (2*(len(pts)-1)*sides tris)."""
        n_rings = len(pts)
        if n_rings < 2 or len(radii) != n_rings or sides < 3:
            return
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]

        tangents: list[tuple[float, float, float]] = []
        for k in range(n_rings):
            p_prev = pts[max(0, k - 1)]
            p_next = pts[min(n_rings - 1, k + 1)]
            tx, ty, tz = p_next[0] - p_prev[0], p_next[1] - p_prev[1], p_next[2] - p_prev[2]
            tl = max(1e-6, math.sqrt(tx * tx + ty * ty + tz * tz))
            tangents.append((tx / tl, ty / tl, tz / tl))

        t0 = tangents[0]
        ref = (0.0, 1.0, 0.0) if abs(t0[1]) < 0.9 else (1.0, 0.0, 0.0)
        dot0 = ref[0] * t0[0] + ref[1] * t0[1] + ref[2] * t0[2]
        nx0, ny0, nz0 = ref[0] - dot0 * t0[0], ref[1] - dot0 * t0[1], ref[2] - dot0 * t0[2]
        nl0 = max(1e-6, math.sqrt(nx0 * nx0 + ny0 * ny0 + nz0 * nz0))
        cur_n = (nx0 / nl0, ny0 / nl0, nz0 / nl0)

        ring_bases: list[int] = []
        for k in range(n_rings):
            tk = tangents[k]
            proj = cur_n[0] * tk[0] + cur_n[1] * tk[1] + cur_n[2] * tk[2]
            nnx, nny, nnz = cur_n[0] - proj * tk[0], cur_n[1] - proj * tk[1], cur_n[2] - proj * tk[2]
            nnl = max(1e-6, math.sqrt(nnx * nnx + nny * nny + nnz * nnz))
            cur_n = (nnx / nnl, nny / nnl, nnz / nnl)
            # B = N x T so radial(a) = cos(a)*N + sin(a)*B has outward normal around +T
            bx = cur_n[1] * tk[2] - cur_n[2] * tk[1]
            by = cur_n[2] * tk[0] - cur_n[0] * tk[2]
            bz = cur_n[0] * tk[1] - cur_n[1] * tk[0]

            v_frac = k / (n_rings - 1)
            cx, cy, cz = pts[k]
            rad_base = radii[k]
            ao = ao_start + (ao_end - ao_start) * v_frac
            flut = 0.0 if cy <= 0.005 else (flutter_start + (flutter_end - flutter_start) * (v_frac**1.4))
            vcol = (ao, 0.0, wind_phase, max(0.0, min(1.0, flut)))

            r_start = len(self.positions)
            ring_bases.append(r_start)
            for s in range(sides):
                ang = 2.0 * math.pi * s / sides
                ca, sa = math.cos(ang), math.sin(ang)
                rx = ca * cur_n[0] + sa * bx
                ry = ca * cur_n[1] + sa * by
                rz = ca * cur_n[2] + sa * bz
                rad = rad_base * (1.0 + rib_amp * math.cos(ang * sides))
                px, py, pz = cx + rx * rad, cy + ry * rad, cz + rz * rad
                # Blend slight +Y softness on botanical stems while keeping crisp cylindrical shading
                gnx, gny, gnz = 0.85 * rx, 0.85 * ry + 0.15, 0.85 * rz
                gnl = max(1e-6, math.sqrt(gnx * gnx + gny * gny + gnz * gnz))
                self.positions.append((px, py, pz))
                self.normals.append((gnx / gnl, gny / gnl, gnz / gnl))
                self.uvs.append((ux + (s / sides - 0.5) * 1.6 * hu, uy + (v_frac - 0.5) * 1.6 * hv))
                self.colors.append(vcol)

        for k in range(n_rings - 1):
            b0 = ring_bases[k]
            b1 = ring_bases[k + 1]
            c_mid = (
                0.5 * (pts[k][0] + pts[k + 1][0]),
                0.5 * (pts[k][1] + pts[k + 1][1]),
                0.5 * (pts[k][2] + pts[k + 1][2]),
            )
            for s in range(sides):
                s_next = (s + 1) % sides
                i0 = b0 + s
                i1 = b0 + s_next
                i2 = b1 + s_next
                i3 = b1 + s
                p_avg = self.positions[i0]
                out_ref = (p_avg[0] - c_mid[0], p_avg[1] - c_mid[1], p_avg[2] - c_mid[2])
                self._emit_tri_outward(i0, i3, i2, out_ref)
                self._emit_tri_outward(i0, i2, i1, out_ref)

        if cap_end and radii[-1] > 1e-4:
            cx_e, cy_e, cz_e = pts[-1]
            tk_e = tangents[-1]
            flut_e = 0.0 if cy_e <= 0.005 else flutter_end
            c_idx = len(self.positions)
            self.positions.append((cx_e, cy_e, cz_e))
            self.normals.append(tk_e)
            self.uvs.append((ux, uy))
            self.colors.append((ao_end, 0.0, wind_phase, max(0.0, min(1.0, flut_e))))
            b_last = ring_bases[-1]
            for s in range(sides):
                s_next = (s + 1) % sides
                self._emit_tri_outward(c_idx, b_last + s, b_last + s_next, tk_e)


@dataclass
class GlbNodeSpec:
    name: str
    translation: tuple[float, float, float] = (0.0, 0.0, 0.0)
    mesh: MeshPart | None = None
    children: list["GlbNodeSpec"] = field(default_factory=list)


def export_glb(
    root_nodes: list[GlbNodeSpec],
    out_path: Path,
    image_uri: str = "../Textures/KazuoOgaPaletteAtlas.png",
) -> dict[str, Any]:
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
        "images": [{"uri": image_uri}],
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

    assets.extend(_build_shared_ghibli_detail_assets())
    return assets


def _build_shared_ghibli_detail_assets() -> list[tuple[str, str, list[GlbNodeSpec]]]:
    """Sculpt 8 Studio Ghibli cross-engine shared .glb botanical & countryside kit assets (Ref 1..Ref 9)."""
    detail_ref = "docs/na_hang_ghibli_refs/ghibli_detail_targets"
    assets: list[tuple[str, str, list[GlbNodeSpec]]] = []

    # 16. ghibli_daylily_clump.glb (Ref 2 Totoro: arching strap-leaf rosette + 5 slender scapes + 6-petal orange-gold trumpets, ~420-680 tris)
    daylily_leaves = MeshPart()
    leaf_swatches = ("emerald_rice_blade", "spring_meadow", "golden_chartreuse")
    for idx in range(18):
        ang = (2.0 * math.pi * idx) / 18.0 + 0.14 * math.sin(idx * 1.9)
        ca, sa = math.cos(ang), math.sin(ang)
        side = (-sa, 0.0, ca)
        span = 0.44 + 0.22 * ((idx * 7) % 5) / 4.0
        peak_h = 0.28 + 0.16 * ((idx * 3) % 4) / 3.0
        droop_y = 0.08 + 0.10 * ((idx + 2) % 3) / 2.0
        phase = ((idx * 0.173) % 1.0)
        daylily_leaves.add_cambered_blade(
            spine_pts=[
                (ca * 0.04, -0.05, sa * 0.04),
                (ca * span * 0.36, peak_h * 0.78, sa * span * 0.36),
                (ca * span * 0.72, peak_h, sa * span * 0.72),
                (ca * span, droop_y, sa * span),
            ],
            half_widths=[0.022, 0.028, 0.020, 0.004],
            side_dir=side,
            swatch=leaf_swatches[idx % 3],
            wind_phase=phase,
            flutter_start=0.0,
            flutter_end=0.82,
            ao_start=0.45,
            ao_end=0.96,
            up_normal_blend=0.62,
        )

    daylily_blooms = MeshPart()
    scape_specs = [
        (0.0, 0.0, 0.08, 0.96, 0.12),
        (-0.18, 0.10, -0.06, 0.86, 0.34),
        (0.19, -0.08, 0.12, 0.82, 0.56),
        (-0.10, -0.17, -0.14, 0.76, 0.74),
        (0.14, 0.16, 0.15, 0.71, 0.91),
    ]
    for s_idx, (bx, bz, lean_x, top_y, phase) in enumerate(scape_specs):
        lean_z = 0.14 if s_idx % 2 == 0 else -0.11
        tx = bx + lean_x
        tz = bz + lean_z
        daylily_blooms.add_curved_tube(
            pts=[
                (bx * 0.4, -0.05, bz * 0.4),
                (bx * 0.75 + lean_x * 0.25, top_y * 0.36, bz * 0.75 + lean_z * 0.25),
                (bx + lean_x * 0.68, top_y * 0.72, bz + lean_z * 0.68),
                (tx, top_y, tz),
            ],
            radii=[0.014, 0.011, 0.009, 0.007],
            sides=5,
            swatch="emerald_rice_blade",
            wind_phase=phase,
            flutter_start=0.0,
            flutter_end=0.86,
            ao_start=0.48,
            ao_end=0.92,
        )
        # 6-petal curved trumpet orange-gold daylily corolla + golden throat stamen core
        bloom_crown = (tx, top_y + 0.02, tz)
        for p_i in range(6):
            p_ang = (2.0 * math.pi * p_i) / 6.0 + s_idx * 0.35
            pca, psa = math.cos(p_ang), math.sin(p_ang)
            pside = (-psa, 0.0, pca)
            sw = "daylily_orange" if p_i % 2 == 0 else "sunflower_gold"
            daylily_blooms.add_cambered_blade(
                spine_pts=[
                    (tx + pca * 0.010, top_y - 0.005, tz + psa * 0.010),
                    (tx + pca * 0.052, top_y + 0.048, tz + psa * 0.052),
                    (tx + pca * 0.095, top_y + 0.032, tz + psa * 0.095),
                ],
                half_widths=[0.012, 0.026, 0.006],
                side_dir=pside,
                swatch=sw,
                wind_phase=phase,
                flutter_start=0.84,
                flutter_end=0.98,
                ao_start=0.78,
                ao_end=1.0,
                up_normal_blend=0.55,
                crown_center=bloom_crown,
            )
        daylily_blooms.add_crown_ellipsoid(
            tx, top_y + 0.028, tz, 0.022, 0.024, 0.022, 2, 3, "sunflower_gold", phase, sss_scale=0.0, flutter_min=0.86, flutter_max=0.96
        )
        if s_idx < 3:
            # Unopened tapered golden-orange daylily bud on side pedicel
            bud_x = tx + (0.055 if s_idx % 2 == 0 else -0.055)
            bud_y = top_y - 0.065
            bud_z = tz + 0.04
            daylily_blooms.add_crown_ellipsoid(
                bud_x, bud_y, bud_z, 0.016, 0.042, 0.016, 2, 4, "daylily_orange", phase, sss_scale=0.0, flutter_min=0.78, flutter_max=0.90
            )

    assets.append(
        (
            "ghibli_daylily_clump.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="DaylilyClumpRoot",
                    children=[
                        GlbNodeSpec(name="StrapLeafRosette", mesh=daylily_leaves),
                        GlbNodeSpec(name="FlowerScapesAndBlooms", mesh=daylily_blooms),
                    ],
                )
            ],
        )
    )

    # 17. ghibli_sunflower_cluster.glb (Ref 3 Summer Clouds: 4 tall ribbed stalks 1.3m-1.85m + heart leaves + golden heads w/ umber centers, ~520-800 tris)
    sf_stalks = MeshPart()
    sf_heads = MeshPart()
    sunflower_specs = [
        (0.0, 0.0, 1.84, 0.06, 0.10, 0.14),
        (-0.28, 0.14, 1.66, -0.05, 0.12, 0.39),
        (0.26, 0.10, 1.50, 0.08, 0.09, 0.64),
        (-0.08, -0.24, 1.34, -0.03, 0.11, 0.87),
    ]
    for idx, (sx, sz, sh, dx, dz, phase) in enumerate(sunflower_specs):
        top_x = sx + dx
        top_z = sz + dz
        sf_stalks.add_curved_tube(
            pts=[
                (sx, -0.10, sz),
                (sx + dx * 0.25, sh * 0.35, sz + dz * 0.25),
                (sx + dx * 0.65, sh * 0.72, sz + dz * 0.65),
                (top_x, sh, top_z),
            ],
            radii=[0.028, 0.024, 0.019, 0.015],
            sides=6,
            swatch="emerald_rice_blade",
            wind_phase=phase,
            flutter_start=0.0,
            flutter_end=0.78,
            ao_start=0.46,
            ao_end=0.90,
            rib_amp=0.08,
        )
        # 3 broad curved cordate (heart-shaped) leaves alternating along each stalk
        for l_i in range(3):
            ly = sh * (0.26 + 0.23 * l_i)
            lx = sx + dx * (0.25 + 0.22 * l_i)
            lz = sz + dz * (0.25 + 0.22 * l_i)
            l_ang = idx * 1.4 + l_i * 2.15
            lca, lsa = math.cos(l_ang), math.sin(l_ang)
            lside = (-lsa, 0.0, lca)
            l_len = 0.35 - 0.04 * l_i
            sf_stalks.add_cambered_blade(
                spine_pts=[
                    (lx + lca * 0.018, ly, lz + lsa * 0.018),
                    (lx + lca * l_len * 0.42, ly + 0.058, lz + lsa * l_len * 0.42),
                    (lx + lca * l_len * 0.78, ly + 0.022, lz + lsa * l_len * 0.78),
                    (lx + lca * l_len, ly - 0.055, lz + lsa * l_len),
                ],
                half_widths=[0.032, 0.132, 0.092, 0.010],
                side_dir=lside,
                swatch="spring_meadow" if l_i % 2 == 0 else "emerald_rice_blade",
                wind_phase=phase,
                flutter_start=0.32,
                flutter_end=0.86,
                ao_start=0.55,
                ao_end=0.95,
                up_normal_blend=0.55,
            )

        # Tilted sunflower head facing toward +Z/+Y summer sun (pitch ~36 deg)
        tilt_yaw = (idx - 1.5) * 0.24
        fx = math.sin(tilt_yaw) * 0.80
        fy = 0.60
        fz = math.cos(tilt_yaw) * 0.80
        fl = math.sqrt(fx * fx + fy * fy + fz * fz)
        fx, fy, fz = fx / fl, fy / fl, fz / fl
        # Orthonormal frame (rx_v, ux_v, f_v) on the tilted flower disk plane
        rx_v = (math.cos(tilt_yaw), 0.0, -math.sin(tilt_yaw))
        ux_v = (
            fy * rx_v[2] - fz * rx_v[1],
            fz * rx_v[0] - fx * rx_v[2],
            fx * rx_v[1] - fy * rx_v[0],
        )
        head_r = 0.165 - 0.012 * idx
        head_c = (top_x + fx * 0.022, sh + fy * 0.022, top_z + fz * 0.022)

        # Green involucre calyx cup behind head
        sf_heads.add_curved_tube(
            pts=[
                (top_x - fx * 0.025, sh - fy * 0.025, top_z - fz * 0.025),
                (top_x, sh, top_z),
                (head_c[0], head_c[1], head_c[2]),
            ],
            radii=[0.022, head_r * 0.42, head_r * 0.56],
            sides=7,
            swatch="deep_viridian",
            wind_phase=phase,
            flutter_start=0.76,
            flutter_end=0.84,
            ao_start=0.52,
            ao_end=0.84,
        )
        # Convex dark roasted-umber seed center
        sf_heads.add_crown_ellipsoid(
            head_c[0] + fx * 0.014,
            head_c[1] + fy * 0.014,
            head_c[2] + fz * 0.014,
            head_r * 0.52,
            head_r * 0.46,
            head_r * 0.52,
            2,
            7,
            "sunflower_umber",
            phase,
            sss_scale=0.0,
            crown_center=head_c,
            flutter_min=0.82,
            flutter_max=0.90,
        )
        # 12 golden ray petals radiating around tilted disk rim
        for p_i in range(12):
            pa = (2.0 * math.pi * p_i) / 12.0
            pca, psa = math.cos(pa), math.sin(pa)
            dir_p = (
                pca * rx_v[0] + psa * ux_v[0],
                pca * rx_v[1] + psa * ux_v[1],
                pca * rx_v[2] + psa * ux_v[2],
            )
            tan_p = (
                -psa * rx_v[0] + pca * ux_v[0],
                -psa * rx_v[1] + pca * ux_v[1],
                -psa * rx_v[2] + pca * ux_v[2],
            )
            r0 = head_r * 0.46
            r1 = head_r * 0.82
            r2 = head_r * 1.18
            sf_heads.add_cambered_blade(
                spine_pts=[
                    (head_c[0] + dir_p[0] * r0, head_c[1] + dir_p[1] * r0, head_c[2] + dir_p[2] * r0),
                    (
                        head_c[0] + dir_p[0] * r1 + fx * 0.016,
                        head_c[1] + dir_p[1] * r1 + fy * 0.016,
                        head_c[2] + dir_p[2] * r1 + fz * 0.016,
                    ),
                    (
                        head_c[0] + dir_p[0] * r2 - fx * 0.010,
                        head_c[1] + dir_p[1] * r2 - fy * 0.010,
                        head_c[2] + dir_p[2] * r2 - fz * 0.010,
                    ),
                ],
                half_widths=[0.018, 0.026, 0.005],
                side_dir=tan_p,
                swatch="sunflower_gold" if p_i % 3 != 0 else "lantern_amber",
                wind_phase=phase,
                flutter_start=0.84,
                flutter_end=0.99,
                ao_start=0.82,
                ao_end=1.0,
                up_normal_blend=0.42,
                crown_center=head_c,
            )

    assets.append(
        (
            "ghibli_sunflower_cluster.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="SunflowerClusterRoot",
                    children=[
                        GlbNodeSpec(name="SunflowerStalksAndLeaves", mesh=sf_stalks),
                        GlbNodeSpec(name="SunflowerHeads", mesh=sf_heads),
                    ],
                )
            ],
        )
    )

    # 18. ghibli_poppy_cosmos_tapestry.glb (Ref 6 Howl & Ref 7 Kiki: 1.8m multi-species alpine wildflower patch, ~650-950 tris)
    tap_grass = MeshPart()
    for g_i in range(16):
        ga = (2.0 * math.pi * g_i) / 16.0 + 0.25
        gr = 0.18 + 0.66 * ((g_i * 5) % 8) / 7.0
        gx, gz = math.cos(ga) * gr, math.sin(ga) * gr
        b_ang = ga + 0.5 * math.sin(g_i * 2.3)
        bca, bsa = math.cos(b_ang), math.sin(b_ang)
        gh = 0.26 + 0.16 * (g_i % 3) / 2.0
        tap_grass.add_cambered_blade(
            spine_pts=[
                (gx, -0.04, gz),
                (gx + bca * 0.08, gh * 0.65, gz + bsa * 0.08),
                (gx + bca * 0.18, gh, gz + bsa * 0.18),
            ],
            half_widths=[0.018, 0.014, 0.003],
            side_dir=(-bsa, 0.0, bca),
            swatch="emerald_rice_blade" if g_i % 2 == 0 else "spring_meadow",
            wind_phase=(g_i * 0.13) % 1.0,
            flutter_start=0.0,
            flutter_end=0.80,
            ao_start=0.45,
            ao_end=0.94,
            up_normal_blend=0.68,
        )

    tap_flowers = MeshPart()

    def _add_cupped_blossom(
        fx: float,
        fz: float,
        stem_h: float,
        n_petals: int,
        petal_len: float,
        petal_w: float,
        cup_up: float,
        petal_swatch: str,
        center_swatch: str,
        phase: float,
    ) -> None:
        lean_x = 0.05 * math.cos(phase * 6.28)
        lean_z = 0.05 * math.sin(phase * 6.28)
        tx, tz = fx + lean_x, fz + lean_z
        tap_flowers.add_curved_tube(
            pts=[(fx, -0.04, fz), (tx, stem_h, tz)],
            radii=[0.008, 0.005],
            sides=3,
            swatch="emerald_rice_blade",
            wind_phase=phase,
            flutter_start=0.0,
            flutter_end=0.85,
        )
        cc = (tx, stem_h + 0.01, tz)
        for p_i in range(n_petals):
            pa = (2.0 * math.pi * p_i) / n_petals + phase * 3.1
            pca, psa = math.cos(pa), math.sin(pa)
            tap_flowers.add_cambered_blade(
                spine_pts=[
                    (tx + pca * 0.006, stem_h, tz + psa * 0.006),
                    (tx + pca * petal_len * 0.58, stem_h + cup_up * 0.55, tz + psa * petal_len * 0.58),
                    (tx + pca * petal_len, stem_h + cup_up, tz + psa * petal_len),
                ],
                half_widths=[petal_w * 0.45, petal_w, petal_w * 0.35],
                side_dir=(-psa, 0.0, pca),
                swatch=petal_swatch,
                wind_phase=phase,
                flutter_start=0.84,
                flutter_end=0.98,
                ao_start=0.80,
                ao_end=1.0,
                up_normal_blend=0.58,
                crown_center=cc,
            )
        tap_flowers.add_crown_ellipsoid(
            tx, stem_h + 0.012, tz, 0.016, 0.012, 0.016, 1, 3, center_swatch, phase, sss_scale=0.0, flutter_min=0.85, flutter_max=0.94
        )

    # 7 Cupped Scarlet-Vermilion Poppies (Ref 6 Howl & Ref 7 Kiki)
    poppy_coords = [
        (-0.52, 0.34, 0.46),
        (0.48, 0.38, 0.49),
        (-0.14, 0.62, 0.44),
        (0.68, -0.18, 0.42),
        (-0.66, -0.26, 0.45),
        (0.12, -0.56, 0.47),
        (0.04, 0.08, 0.51),
    ]
    for idx, (px, pz, ph) in enumerate(poppy_coords):
        _add_cupped_blossom(px, pz, ph, 4, 0.112, 0.058, 0.048, "poppy_scarlet", "sunflower_umber", (idx * 0.14) % 1.0)

    # 5 Coral-Rose Cosmos (Ref 1, 6, 7)
    cosmos_coords = [
        (-0.34, -0.12, 0.54),
        (0.34, 0.14, 0.56),
        (-0.42, 0.58, 0.50),
        (0.54, -0.52, 0.52),
        (-0.18, -0.68, 0.48),
    ]
    for idx, (cx, cz, ch) in enumerate(cosmos_coords):
        _add_cupped_blossom(cx, cz, ch, 6, 0.104, 0.035, 0.024, "cosmos_coral_pink", "sunflower_gold", (0.21 + idx * 0.17) % 1.0)

    # 4 Tall Violet-Lavender Lupine Spires (Ref 5 & Ref 6)
    lupine_coords = [(-0.28, -0.42, 0.72), (0.26, -0.28, 0.76), (-0.62, 0.06, 0.66), (0.58, 0.24, 0.69)]
    for idx, (lx, lz, lh) in enumerate(lupine_coords):
        ph_l = (0.33 + idx * 0.19) % 1.0
        tap_flowers.add_curved_tube(
            pts=[(lx, -0.04, lz), (lx, lh * 0.46, lz)],
            radii=[0.012, 0.008],
            sides=3,
            swatch="deep_viridian",
            wind_phase=ph_l,
            flutter_start=0.0,
            flutter_end=0.60,
        )
        tap_flowers.add_curved_tube(
            pts=[
                (lx, lh * 0.42, lz),
                (lx + 0.008, lh * 0.60, lz),
                (lx + 0.014, lh * 0.78, lz),
                (lx + 0.018, lh, lz),
            ],
            radii=[0.058, 0.046, 0.032, 0.010],
            sides=5,
            swatch="lupine_lavender",
            wind_phase=ph_l,
            flutter_start=0.62,
            flutter_end=0.98,
            ao_start=0.72,
            ao_end=1.0,
            rib_amp=0.18,
        )

    # 4 Golden Buttercups (Ref 4 & Ref 6)
    buttercup_coords = [(0.18, 0.44, 0.36), (-0.48, -0.52, 0.34), (0.74, 0.04, 0.35), (-0.06, -0.26, 0.38)]
    for idx, (bx, bz, bh) in enumerate(buttercup_coords):
        _add_cupped_blossom(bx, bz, bh, 4, 0.078, 0.040, 0.028, "sunflower_gold", "daylily_orange", (0.47 + idx * 0.21) % 1.0)

    # 3 Lacy White Cow-Parsley Umbels (Ref 1, 2, 6, 7)
    umbel_coords = [(-0.22, 0.24, 0.60), (0.40, -0.10, 0.63), (0.02, 0.74, 0.57)]
    for idx, (ux_p, uz_p, uh) in enumerate(umbel_coords):
        ph_u = (0.11 + idx * 0.29) % 1.0
        tap_flowers.add_curved_tube(
            pts=[(ux_p, -0.04, uz_p), (ux_p, uh, uz_p)],
            radii=[0.009, 0.005],
            sides=3,
            swatch="spring_meadow",
            wind_phase=ph_u,
            flutter_start=0.0,
            flutter_end=0.86,
        )
        for u_i in range(3):
            ua = (2.0 * math.pi * u_i) / 3.0 + idx * 0.5
            uca, usa = math.cos(ua), math.sin(ua)
            tap_flowers.add_cambered_blade(
                spine_pts=[
                    (ux_p, uh, uz_p),
                    (ux_p + uca * 0.075, uh + 0.032, uz_p + usa * 0.075),
                    (ux_p + uca * 0.142, uh + 0.020, uz_p + usa * 0.142),
                ],
                half_widths=[0.036, 0.068, 0.028],
                side_dir=(-usa, 0.0, uca),
                swatch="blossom_ivory",
                wind_phase=ph_u,
                flutter_start=0.86,
                flutter_end=0.99,
                ao_start=0.86,
                ao_end=1.0,
                up_normal_blend=0.72,
            )

    assets.append(
        (
            "ghibli_poppy_cosmos_tapestry.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="PoppyCosmosTapestryRoot",
                    children=[
                        GlbNodeSpec(name="MeadowFoliageBase", mesh=tap_grass),
                        GlbNodeSpec(name="WildflowerCorollas", mesh=tap_flowers),
                    ],
                )
            ],
        )
    )

    # 19. ghibli_weeping_willow.glb (Ref 5 Village Creek: gnarled trunk + -2.5m roots + 18 cascading chartreuse frond curtains, ~950-1400 tris)
    willow_trunk = MeshPart()
    willow_trunk.add_curved_tube(
        pts=[
            (0.0, -2.50, 0.0),
            (0.02, -0.45, -0.02),
            (0.08, 0.65, 0.04),
            (0.22, 2.15, 0.10),
            (0.14, 3.55, -0.04),
            (0.04, 4.75, 0.02),
        ],
        radii=[0.58, 0.48, 0.39, 0.32, 0.26, 0.19],
        sides=8,
        swatch="weathered_pole_bark",
        flutter_start=0.0,
        flutter_end=0.0,
        ao_start=0.42,
        ao_end=0.78,
        rib_amp=0.07,
    )
    # 4 Flared root buttresses anchored down to y = -2.5m
    for r_i in range(4):
        ra = (2.0 * math.pi * r_i) / 4.0 + 0.38
        rca, rsa = math.cos(ra), math.sin(ra)
        willow_trunk.add_curved_tube(
            pts=[
                (rca * 0.92, -2.50, rsa * 0.92),
                (rca * 0.56, -0.35, rsa * 0.56),
                (rca * 0.24, 0.85, rsa * 0.24),
            ],
            radii=[0.24, 0.18, 0.10],
            sides=5,
            swatch="dark_teak_timber",
            flutter_start=0.0,
            flutter_end=0.0,
            ao_start=0.40,
            ao_end=0.68,
        )
    # 5 Arching upper scaffold boughs
    for b_i in range(5):
        ba = (2.0 * math.pi * b_i) / 5.0 + 0.22
        bca, bsa = math.cos(ba), math.sin(ba)
        willow_trunk.add_curved_tube(
            pts=[
                (0.10, 3.85, 0.0),
                (bca * 0.95, 5.15, bsa * 0.95),
                (bca * 1.95, 6.25, bsa * 1.95),
                (bca * 2.65, 5.85, bsa * 2.65),
            ],
            radii=[0.16, 0.12, 0.08, 0.04],
            sides=5,
            swatch="weathered_pole_bark",
            wind_phase=(b_i * 0.2) % 1.0,
            flutter_start=0.0,
            flutter_end=0.18,
            ao_start=0.52,
            ao_end=0.80,
        )

    willow_crown = MeshPart()
    willow_center = (0.0, 5.9, 0.0)
    dome_puffs = [
        (0.0, 6.75, 0.0, 2.75, 1.85, 2.65, "willow_chartreuse", 0.12),
        (-1.55, 6.05, 0.95, 2.05, 1.55, 1.95, "golden_chartreuse", 0.29),
        (1.62, 6.15, 0.82, 2.00, 1.50, 1.95, "willow_chartreuse", 0.46),
        (-1.15, 6.10, -1.45, 1.95, 1.48, 1.90, "spring_meadow", 0.63),
        (1.25, 6.20, -1.35, 2.00, 1.52, 1.92, "backlit_foliage", 0.79),
        (0.15, 7.35, 0.10, 2.15, 1.35, 2.10, "backlit_foliage", 0.93),
    ]
    for px, py, pz, rx, ry, rz, sw, ph in dome_puffs:
        willow_crown.add_crown_ellipsoid(
            px, py, pz, rx, ry, rz, 5, 8, sw, ph, sss_scale=0.0, crown_center=willow_center, flutter_min=0.22, flutter_max=0.62
        )

    # 18 Cascading golden-chartreuse weeping willow frond curtains with high pendulum COLOR_0.a sway weight
    curtain_swatches = ("willow_chartreuse", "backlit_foliage", "golden_chartreuse", "spring_meadow")
    for c_i in range(18):
        ca_ang = (2.0 * math.pi * c_i) / 18.0 + 0.08 * math.sin(c_i * 2.1)
        cca, csa = math.cos(ca_ang), math.sin(ca_ang)
        tan_side = (-csa, 0.0, cca)
        r_attach = 2.48 + 0.52 * ((c_i * 5) % 4) / 3.0
        y_top = 6.75 + 0.48 * ((c_i * 3) % 3) / 2.0
        y_tip = 1.15 + 0.85 * ((c_i * 7) % 5) / 4.0
        ph_c = (c_i * 0.137) % 1.0
        sw_c = curtain_swatches[c_i % 4]
        willow_crown.add_cambered_blade(
            spine_pts=[
                (cca * (r_attach * 0.82), y_top, csa * (r_attach * 0.82)),
                (cca * (r_attach * 1.02), y_top - (y_top - y_tip) * 0.25, csa * (r_attach * 1.02)),
                (cca * (r_attach * 1.08), y_top - (y_top - y_tip) * 0.55, csa * (r_attach * 1.08)),
                (cca * (r_attach * 1.09), y_top - (y_top - y_tip) * 0.80, csa * (r_attach * 1.09)),
                (cca * (r_attach * 1.04), y_tip, csa * (r_attach * 1.04)),
            ],
            half_widths=[0.26, 0.34, 0.28, 0.17, 0.03],
            side_dir=tan_side,
            swatch=sw_c,
            wind_phase=ph_c,
            flutter_start=0.28,
            flutter_end=1.0,
            ao_start=0.58,
            ao_end=0.98,
            thickness=0.018,
            crown_center=willow_center,
        )
        # Secondary inner staggered frond ribbon for lush layered curtain silhouette
        r_in = r_attach * 0.72
        willow_crown.add_cambered_blade(
            spine_pts=[
                (cca * r_in, y_top - 0.30, csa * r_in),
                (cca * (r_in * 1.06), 0.5 * (y_top + y_tip), csa * (r_in * 1.06)),
                (cca * (r_in * 1.03), y_tip + 0.38, csa * (r_in * 1.03)),
            ],
            half_widths=[0.20, 0.24, 0.04],
            side_dir=tan_side,
            swatch="golden_chartreuse" if c_i % 2 == 0 else "willow_chartreuse",
            wind_phase=(ph_c + 0.37) % 1.0,
            flutter_start=0.32,
            flutter_end=0.98,
            ao_start=0.46,
            ao_end=0.92,
            thickness=0.014,
            crown_center=willow_center,
        )

    assets.append(
        (
            "ghibli_weeping_willow.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="WeepingWillowRoot",
                    children=[
                        GlbNodeSpec(name="GnarledTrunkAndRoots", mesh=willow_trunk),
                        GlbNodeSpec(name="WillowCrownAndCurtains", mesh=willow_crown),
                    ],
                )
            ],
        )
    )

    # 20. ghibli_slender_cypress.glb (Ref 5 & Ref 7: tall tapered highland cypress spire 11.4m tall + -2.0m root skirt, ~580-850 tris)
    cyp_trunk = MeshPart()
    cyp_trunk.add_curved_tube(
        pts=[(0.0, -2.0, 0.0), (0.0, 0.2, 0.0), (0.02, 4.5, 0.0), (0.04, 8.8, 0.02)],
        radii=[0.34, 0.26, 0.16, 0.06],
        sides=6,
        swatch="weathered_pole_bark",
        flutter_start=0.0,
        flutter_end=0.35,
        ao_start=0.42,
        ao_end=0.72,
    )
    cyp_foliage = MeshPart()
    cypress_tiers = [
        (0.00, 1.45, 0.00, 1.20, 1.28, 1.18, "cypress_viridian", 0.08, 0.22),
        (0.04, 2.65, -0.03, 1.28, 1.38, 1.26, "cypress_viridian", 0.16, 0.32),
        (-0.03, 3.90, 0.04, 1.18, 1.35, 1.16, "deep_viridian", 0.26, 0.44),
        (0.03, 5.15, 0.02, 1.04, 1.30, 1.02, "cypress_viridian", 0.36, 0.56),
        (-0.02, 6.35, -0.02, 0.86, 1.22, 0.84, "deep_viridian", 0.48, 0.68),
        (0.02, 7.50, 0.02, 0.68, 1.15, 0.66, "cypress_viridian", 0.60, 0.78),
        (0.02, 8.60, -0.01, 0.50, 1.06, 0.48, "deep_viridian", 0.70, 0.86),
        (0.03, 9.65, 0.01, 0.34, 0.98, 0.33, "cypress_viridian", 0.80, 0.93),
        (0.04, 10.65, 0.02, 0.19, 0.92, 0.19, "deep_viridian", 0.88, 0.99),
    ]
    for idx, (cx, cy, cz, rx, ry, rz, sw, f_min, f_max) in enumerate(cypress_tiers):
        cyp_foliage.add_crown_ellipsoid(
            cx,
            cy,
            cz,
            rx,
            ry,
            rz,
            4,
            8,
            sw,
            (idx * 0.14) % 1.0,
            sss_scale=0.0,
            crown_center=(0.0, 5.6, 0.0),
            flutter_min=f_min,
            flutter_max=f_max,
        )
    # 12 Helical upward-sweeping painterly brush-tuft plumes hugging the cypress spire
    for p_i in range(12):
        pa = p_i * 2.39996  # golden-angle spiral
        pca, psa = math.cos(pa), math.sin(pa)
        t_h = p_i / 11.0
        base_y = 1.3 + t_h * 8.1
        rad_h = (1.16 - 0.82 * t_h) * 0.92
        sun_facing = pca * 0.5 + psa * 0.5 > 0.15
        cyp_foliage.add_cambered_blade(
            spine_pts=[
                (pca * rad_h * 0.72, base_y, psa * rad_h * 0.72),
                (pca * rad_h * 1.06, base_y + 0.60, psa * rad_h * 1.06),
                (pca * rad_h * 0.94, base_y + 1.22, psa * rad_h * 0.94),
                (pca * rad_h * 0.58, base_y + 1.72, psa * rad_h * 0.58),
            ],
            half_widths=[0.20, 0.28 * (1.0 - 0.45 * t_h), 0.18 * (1.0 - 0.45 * t_h), 0.03],
            side_dir=(-psa, 0.0, pca),
            swatch="spring_meadow" if sun_facing else "deep_viridian",
            wind_phase=(p_i * 0.19) % 1.0,
            flutter_start=0.18 + 0.65 * t_h,
            flutter_end=0.35 + 0.64 * t_h,
            ao_start=0.52,
            ao_end=0.96,
            crown_center=(0.0, 5.6, 0.0),
        )

    assets.append(
        (
            "ghibli_slender_cypress.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="SlenderCypressRoot",
                    children=[
                        GlbNodeSpec(name="TrunkSkirt", mesh=cyp_trunk),
                        GlbNodeSpec(name="CypressSpireFoliage", mesh=cyp_foliage),
                    ],
                )
            ],
        )
    )

    # 21. ghibli_rice_seedling_row.glb (Ref 4 Totoro Rice Paddies: row of 8 multi-blade emerald mạ non clumps 0.38m tall, ~360-520 tris)
    rice_mesh = MeshPart()
    for clump_i in range(8):
        cx = -1.26 + clump_i * 0.36 + 0.018 * math.sin(clump_i * 2.7)
        cz = 0.022 * math.cos(clump_i * 1.9)
        ph_r = (clump_i * 0.163) % 1.0
        for b_i in range(5):
            ba = (2.0 * math.pi * b_i) / 5.0 + clump_i * 0.42
            bca, bsa = math.cos(ba), math.sin(ba)
            bh = 0.35 + 0.05 * ((clump_i + b_i) % 3) / 2.0
            spread = 0.11 + 0.04 * (b_i % 2)
            rice_mesh.add_cambered_blade(
                spine_pts=[
                    (cx + bca * 0.012, -0.09, cz + bsa * 0.012),
                    (cx + bca * spread * 0.32, bh * 0.45, cz + bsa * spread * 0.32),
                    (cx + bca * spread * 0.72, bh * 0.88, cz + bsa * spread * 0.72),
                    (cx + bca * spread, bh, cz + bsa * spread),
                ],
                half_widths=[0.014, 0.017, 0.012, 0.002],
                side_dir=(-bsa, 0.0, bca),
                swatch="emerald_rice_blade" if (b_i + clump_i) % 3 != 0 else "spring_meadow",
                wind_phase=ph_r,
                flutter_start=0.0,
                flutter_end=0.95,
                ao_start=0.52,
                ao_end=0.98,
                up_normal_blend=0.76,
            )
        # Central tender sunlit chartreuse mạ non shoot (~0.38m tall)
        rice_mesh.add_cambered_blade(
            spine_pts=[
                (cx, -0.08, cz),
                (cx + 0.015, 0.22, cz + 0.010),
                (cx + 0.032, 0.385, cz + 0.018),
            ],
            half_widths=[0.012, 0.014, 0.002],
            side_dir=(0.0, 0.0, 1.0),
            swatch="golden_chartreuse",
            wind_phase=ph_r,
            flutter_start=0.0,
            flutter_end=0.98,
            ao_start=0.62,
            ao_end=1.0,
            up_normal_blend=0.80,
        )

    assets.append(
        (
            "ghibli_rice_seedling_row.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="RiceSeedlingRowRoot",
                    children=[GlbNodeSpec(name="SeedlingClumps", mesh=rice_mesh)],
                )
            ],
        )
    )

    # 22. ghibli_countryside_utility_pole.glb (Ref 5 Village: 7.8m dark-teak pole, -2.5m embed, dual cross-arms, 6 white ceramic insulators, WireSocket_0..2, ~420-620 tris)
    pole_shaft = MeshPart()
    pole_shaft.add_lathe_y(
        0.0,
        0.0,
        [
            (0.160, -2.50),
            (0.150, -0.20),
            (0.144, 0.25),
            (0.126, 3.20),
            (0.106, 6.20),
            (0.094, 7.72),
            (0.020, 7.80),
        ],
        10,
        "weathered_pole_bark",
        cap_top=True,
        vcol=(0.82, 0.0, 0.0, 0.0),
    )
    # Stone/concrete ground foundation sleeve + forged iron mounting bands
    pole_shaft.add_lathe_y(
        0.0,
        0.0,
        [(0.215, -0.45), (0.205, 0.18), (0.158, 0.30)],
        8,
        "karst_limestone",
        vcol=(0.74, 0.0, 0.0, 0.0),
    )
    for band_y in (6.32, 7.12):
        pole_shaft.add_lathe_y(
            0.0,
            0.0,
            [(0.114, band_y - 0.055), (0.114, band_y + 0.055)],
            8,
            "oxide_steel",
            vcol=(0.78, 0.0, 0.0, 0.0),
        )

    pole_arms = MeshPart()
    for arm_y, half_span, z_off in ((7.12, 0.88, -0.11), (6.32, 0.76, 0.11)):
        pole_arms.add_curved_tube(
            pts=[(-half_span, arm_y, z_off), (half_span, arm_y, z_off)],
            radii=[0.048, 0.048],
            sides=6,
            swatch="dark_teak_timber",
            ao_start=0.78,
            ao_end=0.88,
            cap_end=True,
        )
        # Bilateral angled iron V-stay braces
        for s_sign in (-1.0, 1.0):
            pole_arms.add_curved_tube(
                pts=[(s_sign * 0.06, arm_y - 0.44, z_off * 0.5), (s_sign * (half_span * 0.58), arm_y - 0.02, z_off)],
                radii=[0.016, 0.016],
                sides=4,
                swatch="oxide_steel",
                ao_start=0.68,
                ao_end=0.82,
            )

    # 6 Glazed white ceramic double-shed pin insulators across upper & lower cross-arms
    insulator_coords = [
        (-0.72, 7.16, -0.11),
        (0.0, 7.16, -0.11),
        (0.72, 7.16, -0.11),
        (-0.60, 6.36, 0.11),
        (0.0, 6.36, 0.11),
        (0.60, 6.36, 0.11),
    ]
    for ix, iy, iz in insulator_coords:
        # Steel pin + double-shed glazed porcelain bell
        pole_arms.add_lathe_y(
            ix,
            iz,
            [
                (0.014, iy),
                (0.044, iy + 0.045),
                (0.024, iy + 0.085),
                (0.040, iy + 0.125),
                (0.018, iy + 0.165),
            ],
            6,
            "blossom_ivory",
            cap_top=True,
            vcol=(0.96, 0.0, 0.0, 0.0),
        )

    assets.append(
        (
            "ghibli_countryside_utility_pole.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="CountrysideUtilityPoleRoot",
                    mesh=pole_shaft,
                    children=[
                        GlbNodeSpec(name="CrossArmsAndInsulators", mesh=pole_arms),
                        GlbNodeSpec(name="WireSocket_0", translation=(-0.72, 7.32, 0.0)),
                        GlbNodeSpec(name="WireSocket_1", translation=(0.72, 7.32, 0.0)),
                        GlbNodeSpec(name="WireSocket_2", translation=(0.0, 6.52, 0.14)),
                    ],
                )
            ],
        )
    )

    # 23. ghibli_flower_pond_islet_and_steps.glb (Ref 5, Ref 6 Howl & Ref 8/9: mossy stone landing steps + river cobbles + flower-crowned turf cushion, -2.0m skirt, ~580-850 tris)
    pond_stone = MeshPart()
    # Submerged battered limestone & mossy shoreline plinth down to y = -2.0m
    pond_stone.add_lathe_y(
        0.0,
        -0.12,
        [(1.38, -2.00), (1.28, -0.65), (1.16, 0.02), (1.02, 0.12)],
        10,
        "karst_limestone",
        scale_x=1.08,
        scale_z=0.96,
        cap_top=True,
        vcol=(0.68, 0.0, 0.0, 0.0),
    )
    # 3 Weathered mossy limestone waterfront landing steps descending toward +Z pond/stream edge
    step_specs = [
        (0.0, 0.30, -0.46, 0.56, 0.34, "mossy_cobble_ochre"),
        (0.04, 0.18, 0.04, 0.62, 0.36, "karst_limestone"),
        (-0.03, 0.06, 0.54, 0.66, 0.38, "mossy_cobble_ochre"),
    ]
    for sx, sy, sz, rx_s, rz_s, sw_s in step_specs:
        pond_stone.add_lathe_y(
            sx,
            sz,
            [(rx_s * 1.04, sy - 0.14), (rx_s, sy + 0.04), (rx_s * 0.90, sy + 0.08)],
            8,
            sw_s,
            scale_x=1.0,
            scale_z=rz_s / rx_s,
            cap_top=True,
            vcol=(0.86, 0.0, 0.0, 0.0),
        )
    # 8 Rounded shoreline & shallow stream-bed cobbles (Ref 5, 8, 9)
    cobble_specs = [
        (-0.88, 0.08, 0.42, 0.30, 0.19, 0.26, "mossy_cobble_ochre"),
        (0.86, 0.06, 0.48, 0.28, 0.18, 0.25, "karst_limestone"),
        (-1.05, 0.14, -0.18, 0.34, 0.22, 0.30, "karst_limestone"),
        (0.98, 0.15, -0.14, 0.32, 0.21, 0.28, "mossy_cobble_ochre"),
        (-0.68, 0.02, 0.86, 0.24, 0.14, 0.22, "deep_viridian"),
        (0.64, 0.01, 0.90, 0.25, 0.15, 0.21, "mossy_cobble_ochre"),
        (0.18, -0.02, 1.02, 0.22, 0.12, 0.19, "karst_limestone"),
        (-0.26, -0.01, 0.98, 0.20, 0.11, 0.18, "deep_viridian"),
    ]
    for cx, cy, cz, rx, ry, rz, sw_c in cobble_specs:
        pond_stone.add_sculpted_ellipsoid(cx, cy, cz, rx, ry, rz, 3, 6, sw_c, vcol=(0.82, 0.0, 0.0, 0.0))

    pond_turf = MeshPart()
    turf_center = (-0.18, 0.20, -0.32)
    pond_turf.add_crown_ellipsoid(
        -0.38, 0.24, -0.28, 0.68, 0.22, 0.58, 4, 8, "spring_meadow", 0.18, sss_scale=0.0, crown_center=turf_center, flutter_min=0.0, flutter_max=0.18
    )
    pond_turf.add_crown_ellipsoid(
        0.42, 0.22, -0.34, 0.56, 0.20, 0.50, 3, 7, "golden_chartreuse", 0.52, sss_scale=0.0, crown_center=turf_center, flutter_min=0.0, flutter_max=0.18
    )
    # 10 Arching sedge/grass blades hugging the mossy stones
    for s_i in range(10):
        sa_ang = (2.0 * math.pi * s_i) / 10.0
        sca, ssa = math.cos(sa_ang), math.sin(sa_ang)
        bx, bz = sca * 0.72, -0.22 + ssa * 0.54
        pond_turf.add_cambered_blade(
            spine_pts=[
                (bx, 0.10, bz),
                (bx + sca * 0.10, 0.32, bz + ssa * 0.10),
                (bx + sca * 0.20, 0.42, bz + ssa * 0.20),
            ],
            half_widths=[0.018, 0.014, 0.003],
            side_dir=(-ssa, 0.0, sca),
            swatch="emerald_rice_blade" if s_i % 2 == 0 else "spring_meadow",
            wind_phase=(s_i * 0.17) % 1.0,
            flutter_start=0.15,
            flutter_end=0.86,
            ao_start=0.55,
            ao_end=0.96,
            up_normal_blend=0.68,
        )
    # 6 Multi-color Howl pond-islet blossoms crowning the emerald turf cushion
    islet_flowers = [
        (-0.54, 0.45, -0.22, "poppy_scarlet", "sunflower_umber"),
        (-0.20, 0.48, -0.44, "cosmos_coral_pink", "sunflower_gold"),
        (0.40, 0.44, -0.26, "poppy_scarlet", "sunflower_umber"),
        (0.56, 0.42, -0.46, "cosmos_coral_pink", "sunflower_gold"),
        (-0.34, 0.47, -0.02, "sunflower_gold", "daylily_orange"),
        (0.22, 0.46, -0.10, "blossom_ivory", "sunflower_gold"),
    ]
    for f_idx, (fx, fy, fz, p_sw, c_sw) in enumerate(islet_flowers):
        ph_f = (f_idx * 0.21) % 1.0
        for p_i in range(4):
            pa = (2.0 * math.pi * p_i) / 4.0 + f_idx * 0.4
            pca, psa = math.cos(pa), math.sin(pa)
            pond_turf.add_cambered_blade(
                spine_pts=[
                    (fx + pca * 0.010, fy, fz + psa * 0.010),
                    (fx + pca * 0.078, fy + 0.036, fz + psa * 0.078),
                    (fx + pca * 0.138, fy + 0.048, fz + psa * 0.138),
                ],
                half_widths=[0.028, 0.062, 0.020],
                side_dir=(-psa, 0.0, pca),
                swatch=p_sw,
                wind_phase=ph_f,
                flutter_start=0.72,
                flutter_end=0.96,
                ao_start=0.84,
                ao_end=1.0,
                up_normal_blend=0.66,
                crown_center=(fx, fy, fz),
            )
        pond_turf.add_crown_ellipsoid(
            fx, fy + 0.028, fz, 0.032, 0.020, 0.032, 1, 3, c_sw, ph_f, sss_scale=0.0, flutter_min=0.78, flutter_max=0.88
        )

    assets.append(
        (
            "ghibli_flower_pond_islet_and_steps.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="FlowerPondIsletAndStepsRoot",
                    children=[
                        GlbNodeSpec(name="MossyStoneStepsAndCobbles", mesh=pond_stone),
                        GlbNodeSpec(name="FlowerTurfCushion", mesh=pond_turf),
                    ],
                )
            ],
        )
    )

    return assets


def main() -> int:
    atlas_path = generate_palette_atlas(TEXTURES_DIR / "KazuoOgaPaletteAtlas.png")
    WEB_KIT_DIR.mkdir(parents=True, exist_ok=True)
    web_atlas_path = WEB_KIT_DIR / "KazuoOgaPaletteAtlas.png"
    shutil.copyfile(atlas_path, web_atlas_path)

    records: list[dict[str, Any]] = []
    for filename, ref_dir, roots in _build_all_assets():
        meta = export_glb(
            roots,
            MODELS_DIR / filename,
            image_uri="../Textures/KazuoOgaPaletteAtlas.png",
        )
        export_glb(
            roots,
            WEB_KIT_DIR / filename,
            image_uri="KazuoOgaPaletteAtlas.png",
        )
        meta["reference_photo_dir"] = ref_dir
        records.append(meta)

    manifest = {
        "schema_version": "1.1.0",
        "palette_atlas": str(atlas_path.relative_to(REPO_ROOT)),
        "web_kit_dir": str(WEB_KIT_DIR.relative_to(REPO_ROOT)),
        "material_law": {"roughness_min": 0.74, "metallic_max": 0.08},
        "assets": records,
    }
    manifest_json = json.dumps(manifest, indent=2)
    (MODELS_DIR / "asset_kit_manifest.json").write_text(manifest_json, encoding="utf-8")
    (WEB_KIT_DIR / "asset_kit_manifest.json").write_text(manifest_json, encoding="utf-8")

    total_bytes = sum(r["bytes"] for r in records)
    print(
        f"Generated {len(records)} shared glTF 2.0 (.glb) assets "
        f"({total_bytes / 1024:.1f} KB per engine) + KazuoOgaPaletteAtlas.png "
        f"into Unity ({MODELS_DIR.relative_to(REPO_ROOT)}) & Web ({WEB_KIT_DIR.relative_to(REPO_ROOT)})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
