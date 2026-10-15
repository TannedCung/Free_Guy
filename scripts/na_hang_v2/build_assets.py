#!/usr/bin/env python3
"""Na Hang V2 — Phase 2.1 hybrid static asset builder.

Generates into frontend/public/assets/na_hang_v2/:
  textures/*.png   — 8 seamless hand-painted-style 512x512 textures (PIL, deterministic seeds)
  models/*.gltf    — multi-material glTF 2.0 models (embedded base64 buffers), all facing local +Z,
                     ground floor at y = 0, buildings carry a stepped masonry skirt to y = -5.2 m
  cc0/*.glb        — Quaternius CC0 animals (poly.pizza) passed through the Theme Gate:
                     skins/animations/JOINTS_0/WEIGHTS_0 stripped, palette re-tinted,
                     roughness >= 0.72, metalness <= 0.08
  manifest.json    — every asset with its role, target height and material list (AssetLoader + validators)

Bird models expose separate `bird_wing_left` / `bird_wing_right` materials AND nodes whose origin is the
shoulder joint, so the scene can flap each wing independently (rotation.z).

Usage: python3 scripts/na_hang_v2/build_assets.py
"""
from __future__ import annotations

import base64
import json
import math
import random
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend/public/assets/na_hang_v2"
TEX = OUT / "textures"
MOD = OUT / "models"
CC0 = OUT / "cc0"


# =================================================================================================
# Textures
# =================================================================================================
def seamless_noise(size: int, scale: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    g = rng.random((scale, scale))
    img = Image.fromarray((g * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC)
    a = np.asarray(img, dtype=np.float32) / 255.0
    return (a + np.roll(a, size // 2, 0) + np.roll(a, size // 2, 1) + np.roll(np.roll(a, size // 2, 0), size // 2, 1)) / 4


def tex_clay_tiles(path: Path) -> None:
    S = 512
    img = Image.new("RGB", (S, S), (164, 72, 44))
    d = ImageDraw.Draw(img)
    rng = random.Random(3)
    rows = 16
    rh = S // rows
    for r in range(rows + 1):
        off = (r % 2) * (S // 16)
        for c in range(-1, 9):
            x0 = c * (S // 8) + off
            col = (176 + rng.randint(-18, 18), 78 + rng.randint(-12, 12), 46 + rng.randint(-8, 8))
            d.rounded_rectangle([x0 + 2, r * rh - rh // 2, x0 + S // 8 - 2, r * rh + rh // 2 + 4], radius=10, fill=col)
            d.line([x0 + 6, r * rh + rh // 2 + 2, x0 + S // 8 - 6, r * rh + rh // 2 + 2], fill=(112, 46, 28), width=3)
    n = seamless_noise(S, 24, 4)
    a = np.asarray(img, dtype=np.float32) * (0.86 + 0.24 * n[..., None])
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path)


def tex_palm_thatch(path: Path) -> None:
    S = 512
    img = Image.new("RGB", (S, S), (150, 120, 66))
    d = ImageDraw.Draw(img)
    rng = random.Random(5)
    for _ in range(2600):
        x = rng.randint(0, S)
        y = rng.randint(0, S)
        L = rng.randint(30, 80)
        c = (170 + rng.randint(-30, 35), 136 + rng.randint(-25, 30), 70 + rng.randint(-20, 20))
        for dx in (0, -S, S):
            for dy in (0, -S, S):
                d.line([x + dx, y + dy, x + dx + rng.randint(-4, 4), y + dy + L], fill=c, width=2)
    for r in range(0, S, 64):
        d.line([0, r, S, r], fill=(96, 72, 40), width=4)
    img.filter(ImageFilter.SMOOTH).save(path)


def tex_bamboo_weave(path: Path) -> None:
    S = 512
    img = Image.new("RGB", (S, S), (196, 168, 112))
    d = ImageDraw.Draw(img)
    cell = 32
    for y in range(0, S, cell):
        for x in range(0, S, cell):
            horiz = ((x // cell) + (y // cell)) % 2 == 0
            shade = 196 if horiz else 176
            col = (shade + 10, shade - 20, shade - 86)
            d.rectangle([x + 1, y + 1, x + cell - 2, y + cell - 2], fill=col)
            for k in range(4):
                if horiz:
                    d.line([x + 2, y + 5 + k * 7, x + cell - 3, y + 5 + k * 7], fill=(150, 118, 70), width=1)
                else:
                    d.line([x + 5 + k * 7, y + 2, x + 5 + k * 7, y + cell - 3], fill=(150, 118, 70), width=1)
    n = seamless_noise(S, 16, 6)
    a = np.asarray(img, dtype=np.float32) * (0.9 + 0.18 * n[..., None])
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path)


def tex_plaster_timber(path: Path) -> None:
    S = 512
    n = seamless_noise(S, 20, 7)
    base = np.stack([238 + 12 * n, 226 + 12 * n, 196 + 10 * n], -1)
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)
    beam = (110, 72, 44)
    for x in (0, 256):
        d.rectangle([x, 0, x + 22, S], fill=beam)
    d.rectangle([0, 0, S, 18], fill=beam)
    d.rectangle([0, 250, S, 268], fill=beam)
    d.line([22, 268, 256, 500], fill=beam, width=14)
    img.save(path)


def tex_timber(path: Path) -> None:
    S = 512
    img = Image.new("RGB", (S, S))
    rng = random.Random(9)
    d = ImageDraw.Draw(img)
    for y in range(0, S, 32):
        c = (128 + rng.randint(-18, 18), 84 + rng.randint(-12, 12), 52 + rng.randint(-8, 8))
        d.rectangle([0, y, S, y + 31], fill=c)
        d.line([0, y, S, y], fill=(74, 46, 28), width=2)
        for _ in range(14):
            x = rng.randint(0, S)
            d.line([x, y + 4, x + rng.randint(40, 120), y + 4 + rng.randint(-2, 2)], fill=(100, 64, 38), width=1)
    img.save(path)


def tex_stone(path: Path) -> None:
    S = 512
    img = Image.new("RGB", (S, S), (120, 116, 106))
    d = ImageDraw.Draw(img)
    rng = random.Random(11)
    y = 0
    while y < S:
        h = rng.randint(36, 56)
        x = -rng.randint(0, 40)
        while x < S:
            w = rng.randint(50, 96)
            g = rng.randint(-20, 20)
            d.rounded_rectangle([x + 3, y + 3, x + w - 3, y + h - 3], radius=9, fill=(168 + g, 162 + g, 148 + g))
            x += w
        y += h
    n = seamless_noise(S, 32, 12)
    a = np.asarray(img, dtype=np.float32) * (0.85 + 0.25 * n[..., None])
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path)


def tex_limestone(path: Path) -> None:
    S = 512
    n1 = seamless_noise(S, 10, 13)
    n2 = seamless_noise(S, 48, 14)
    yy = np.arange(S)[:, None] / S
    strata = 0.5 + 0.5 * np.sin((yy * 18 + n1 * 2.2) * math.pi)
    v = 0.62 + 0.18 * strata + 0.14 * n2
    rgb = np.stack([v * 200, v * 192, v * 172], -1)
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(path)


def tex_concrete(path: Path) -> None:
    S = 512
    n = seamless_noise(S, 40, 15)
    m = seamless_noise(S, 8, 16)
    v = 196 + 26 * n - 22 * (m > 0.62)
    rgb = np.stack([v, v + 1, v - 6], -1)
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)
    d.line([0, 0, 0, S], fill=(140, 142, 136), width=4)
    d.line([0, 255, S, 255], fill=(150, 152, 146), width=3)
    img.save(path)


TEXTURES = {
    "roof_clay_tiles.png": tex_clay_tiles,
    "roof_palm_thatch.png": tex_palm_thatch,
    "wall_bamboo_weave.png": tex_bamboo_weave,
    "wall_plaster_timber.png": tex_plaster_timber,
    "timber_planks.png": tex_timber,
    "stone_masonry.png": tex_stone,
    "karst_limestone_rock.png": tex_limestone,
    "dam_concrete_weathered.png": tex_concrete,
}


# =================================================================================================
# Minimal mesh kit
# =================================================================================================
class Mesh:
    def __init__(self, pos, nrm, uv, idx):
        self.pos = np.asarray(pos, dtype=np.float32).reshape(-1, 3)
        self.nrm = np.asarray(nrm, dtype=np.float32).reshape(-1, 3)
        self.uv = np.asarray(uv, dtype=np.float32).reshape(-1, 2)
        self.idx = np.asarray(idx, dtype=np.uint32).reshape(-1)

    def copy(self):
        return Mesh(self.pos.copy(), self.nrm.copy(), self.uv.copy(), self.idx.copy())

    def tf(self, m: np.ndarray) -> "Mesh":
        p = np.c_[self.pos, np.ones(len(self.pos))] @ m.T
        n3 = np.linalg.inv(m[:3, :3]).T
        nn = self.nrm @ n3.T
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        return Mesh(p[:, :3], nn, self.uv, self.idx)

    def t(self, x=0.0, y=0.0, z=0.0):
        return self.tf(T(x, y, z))

    def r(self, ax=0.0, ay=0.0, az=0.0):
        return self.tf(Rz(az) @ Ry(ay) @ Rx(ax))

    def s(self, x=1.0, y=None, z=None):
        return self.tf(S(x, x if y is None else y, x if z is None else z))


def T(x, y, z):
    m = np.eye(4)
    m[:3, 3] = [x, y, z]
    return m


def S(x, y, z):
    return np.diag([x, y, z, 1.0])


def Rx(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]])


def Ry(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]])


def Rz(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0, 0], [s, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])


def merge(meshes: list[Mesh]) -> Mesh:
    pos, nrm, uv, idx = [], [], [], []
    off = 0
    for m in meshes:
        pos.append(m.pos); nrm.append(m.nrm); uv.append(m.uv); idx.append(m.idx + off)
        off += len(m.pos)
    return Mesh(np.concatenate(pos), np.concatenate(nrm), np.concatenate(uv), np.concatenate(idx))


def box(w, h, d, uv_scale=0.5) -> Mesh:
    """Centered box; UVs in metres * uv_scale (world-scale tiling)."""
    hx, hy, hz = w / 2, h / 2, d / 2
    faces = [((1, 0, 0), (0, 0, -1), (0, 1, 0), hx, d, h), ((-1, 0, 0), (0, 0, 1), (0, 1, 0), hx, d, h),
             ((0, 1, 0), (1, 0, 0), (0, 0, -1), hy, w, d), ((0, -1, 0), (1, 0, 0), (0, 0, 1), hy, w, d),
             ((0, 0, 1), (1, 0, 0), (0, 1, 0), hz, w, h), ((0, 0, -1), (-1, 0, 0), (0, 1, 0), hz, w, h)]
    pos, nrm, uv, idx = [], [], [], []
    for k, (n, u, v, dist, su, sv) in enumerate(faces):
        n, u, v = np.array(n, float), np.array(u, float), np.array(v, float)
        c = n * dist
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            p = c + u * a * su / 2 + v * b * sv / 2
            pos.append(p); nrm.append(n); uv.append(((a + 1) / 2 * su * uv_scale, (b + 1) / 2 * sv * uv_scale))
        o = k * 4
        idx += [o, o + 1, o + 2, o, o + 2, o + 3]
    return Mesh(pos, nrm, uv, idx)


def cylinder(rt, rb, h, seg=12, caps=True, uv_scale=0.5) -> Mesh:
    pos, nrm, uv, idx = [], [], [], []
    slope = (rb - rt) / h
    for i in range(seg + 1):
        a = i / seg * 2 * math.pi
        ca, sa = math.cos(a), math.sin(a)
        n = np.array([ca, slope, sa]); n /= np.linalg.norm(n)
        for y, r in ((-h / 2, rb), (h / 2, rt)):
            pos.append((ca * r, y, sa * r)); nrm.append(n); uv.append((i / seg * 2 * math.pi * max(rt, rb) * uv_scale, (y + h / 2) * uv_scale))
    for i in range(seg):
        a = i * 2
        idx += [a, a + 1, a + 2, a + 1, a + 3, a + 2]
    if caps:
        for y, r, ny in ((h / 2, rt, 1), (-h / 2, rb, -1)):
            if r <= 0:
                continue
            c = len(pos)
            pos.append((0, y, 0)); nrm.append((0, ny, 0)); uv.append((0.5, 0.5))
            for i in range(seg + 1):
                a = i / seg * 2 * math.pi
                pos.append((math.cos(a) * r, y, math.sin(a) * r)); nrm.append((0, ny, 0)); uv.append((0.5 + math.cos(a) * 0.5, 0.5 + math.sin(a) * 0.5))
            for i in range(seg):
                if ny > 0:
                    idx += [c, c + i + 2, c + i + 1]
                else:
                    idx += [c, c + i + 1, c + i + 2]
    return Mesh(pos, nrm, uv, idx)


def sphere(r, ws=12, hs=8) -> Mesh:
    pos, nrm, uv, idx = [], [], [], []
    for j in range(hs + 1):
        v = j / hs
        th = v * math.pi
        for i in range(ws + 1):
            u = i / ws
            ph = u * 2 * math.pi
            n = (math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph))
            pos.append((n[0] * r, n[1] * r, n[2] * r)); nrm.append(n); uv.append((u, v))
    for j in range(hs):
        for i in range(ws):
            a = j * (ws + 1) + i
            b = a + ws + 1
            idx += [a, a + 1, b, b, a + 1, b + 1]
    return Mesh(pos, nrm, uv, idx)


def quad_mesh(verts, uv_scale=0.25) -> Mesh:
    """Planar polygon (fan) from 3+ coplanar points (counter-clockwise seen from the normal side)."""
    v = np.array(verts, float)
    n = np.cross(v[1] - v[0], v[2] - v[0]); n /= np.linalg.norm(n)
    u_ax = (v[1] - v[0]) / np.linalg.norm(v[1] - v[0])
    w_ax = np.cross(n, u_ax)
    uv = [((p - v[0]) @ u_ax * uv_scale, (p - v[0]) @ w_ax * uv_scale) for p in v]
    idx = []
    for i in range(1, len(v) - 1):
        idx += [0, i, i + 1]
    return Mesh(v, [n] * len(v), uv, idx)


def slab(verts_top, thickness=0.25, uv_scale=0.25) -> Mesh:
    """Extrude a planar polygon downward along -normal for a thick roof plate (double faced)."""
    top = quad_mesh(verts_top, uv_scale)
    n = top.nrm[0]
    bot_v = [np.array(p) - n * thickness for p in verts_top][::-1]
    bot = quad_mesh(bot_v, uv_scale)
    sides = []
    vt = [np.array(p) for p in verts_top]
    for i in range(len(vt)):
        a, b = vt[i], vt[(i + 1) % len(vt)]
        sides.append(quad_mesh([a, a - n * thickness, b - n * thickness, b], uv_scale))
    return merge([top, bot] + sides)


def hip_roof(w, d, eave_y, ridge_y, overhang=1.1, ridge_frac=0.42, thickness=0.28) -> Mesh:
    """Hip roof with a horizontal ridge along X (never a 4-sided pyramid): 2 trapezoids + 2 hip triangles."""
    hw, hd = w / 2 + overhang, d / 2 + overhang
    rx = hw * ridge_frac
    A, B, C, D = (-hw, eave_y, hd), (hw, eave_y, hd), (hw, eave_y, -hd), (-hw, eave_y, -hd)
    R1, R2 = (-rx, ridge_y, 0), (rx, ridge_y, 0)
    return merge([slab([A, B, R2, R1], thickness), slab([C, D, R1, R2], thickness), slab([B, C, R2], thickness), slab([D, A, R1], thickness)])


def gable_roof(w, d, eave_y, ridge_y, overhang=1.1, thickness=0.26) -> Mesh:
    """Two pitched slabs with the ridge along X plus gable end walls."""
    hw, hd = w / 2 + overhang, d / 2 + overhang
    A, B = (-hw, eave_y, hd), (hw, eave_y, hd)
    C, D = (hw, eave_y, -hd), (-hw, eave_y, -hd)
    R1, R2 = (-hw, ridge_y, 0), (hw, ridge_y, 0)
    return merge([slab([A, B, R2, R1], thickness), slab([C, D, R1, R2], thickness)])


def gable_ends(w, d, eave_y, ridge_y) -> Mesh:
    hw, hd = w / 2, d / 2
    return merge([quad_mesh([(hw, eave_y, hd), (hw, eave_y, -hd), (hw, ridge_y, 0)]), quad_mesh([(-hw, eave_y, -hd), (-hw, eave_y, hd), (-hw, ridge_y, 0)])])


def tube_between(p0, p1, r, seg=8) -> Mesh:
    p0, p1 = np.array(p0, float), np.array(p1, float)
    v = p1 - p0
    L = np.linalg.norm(v)
    c = cylinder(r, r, L, seg)
    y = np.array([0, 1, 0])
    vn = v / L
    axis = np.cross(y, vn)
    s = np.linalg.norm(axis)
    if s < 1e-8:
        R = np.eye(4) if vn[1] > 0 else Rx(math.pi)
    else:
        axis /= s
        ang = math.atan2(s, y @ vn)
        K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
        R3 = np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * K @ K
        R = np.eye(4); R[:3, :3] = R3
    mid = (p0 + p1) / 2
    return c.tf(T(*mid) @ R)


# =================================================================================================
# glTF writer
# =================================================================================================
class Model:
    def __init__(self, name: str):
        self.name = name
        self.parts: dict[str, list[Mesh]] = {}
        self.nodes: list[tuple[str, str, Mesh, tuple[float, float, float]]] = []
        self.mats: dict[str, dict] = {}

    def mat(self, name, color, rough=0.82, metal=0.0, tex=None, emissive=None, double=False, alpha=None):
        rough = max(rough, 0.72)
        metal = min(metal, 0.08)
        m = {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [*color, 1.0 if alpha is None else alpha], "metallicFactor": metal, "roughnessFactor": rough}, "doubleSided": double}
        if tex:
            m["_tex"] = tex
        if emissive:
            m["emissiveFactor"] = list(emissive)
        if alpha is not None:
            m["alphaMode"] = "BLEND"
        self.mats[name] = m
        return name

    def add(self, mat: str, mesh: Mesh):
        self.parts.setdefault(mat, []).append(mesh)

    def add_node(self, node_name: str, mat: str, mesh: Mesh, translation=(0.0, 0.0, 0.0)):
        self.nodes.append((node_name, mat, mesh, translation))

    def bounds(self):
        allp = [m.pos for ms in self.parts.values() for m in ms] + [n[2].pos + np.array(n[3]) for n in self.nodes]
        p = np.concatenate(allp)
        return p.min(0), p.max(0)

    def save(self, path: Path):
        blobs = bytearray()
        views, accessors, meshes, nodes, materials, textures, images = [], [], [], [], [], [], []
        mat_index = {}
        img_index = {}
        for name, m in self.mats.items():
            mm = {k: v for k, v in m.items() if k != "_tex"}
            if "_tex" in m:
                if m["_tex"] not in img_index:
                    img_index[m["_tex"]] = len(images)
                    images.append({"uri": f"../textures/{m['_tex']}"})
                    textures.append({"source": img_index[m["_tex"]], "sampler": 0})
                mm["pbrMetallicRoughness"]["baseColorTexture"] = {"index": img_index[m["_tex"]]}
            mat_index[name] = len(materials)
            materials.append(mm)

        def push(arr: np.ndarray, target: int | None):
            while len(blobs) % 4:
                blobs.append(0)
            off = len(blobs)
            b = arr.tobytes()
            blobs.extend(b)
            v = {"buffer": 0, "byteOffset": off, "byteLength": len(b)}
            if target:
                v["target"] = target
            views.append(v)
            return len(views) - 1

        def prim(mesh: Mesh, mat: str):
            pv = push(mesh.pos.astype(np.float32), 34962)
            accessors.append({"bufferView": pv, "componentType": 5126, "count": len(mesh.pos), "type": "VEC3",
                              "min": mesh.pos.min(0).tolist(), "max": mesh.pos.max(0).tolist()})
            pa = len(accessors) - 1
            nv = push(mesh.nrm.astype(np.float32), 34962)
            accessors.append({"bufferView": nv, "componentType": 5126, "count": len(mesh.nrm), "type": "VEC3"})
            na = len(accessors) - 1
            tv = push(mesh.uv.astype(np.float32), 34962)
            accessors.append({"bufferView": tv, "componentType": 5126, "count": len(mesh.uv), "type": "VEC2"})
            ta = len(accessors) - 1
            iv = push(mesh.idx.astype(np.uint32), 34963)
            accessors.append({"bufferView": iv, "componentType": 5125, "count": len(mesh.idx), "type": "SCALAR"})
            ia = len(accessors) - 1
            return {"attributes": {"POSITION": pa, "NORMAL": na, "TEXCOORD_0": ta}, "indices": ia, "material": mat_index[mat]}

        child = []
        for mat, ms in self.parts.items():
            meshes.append({"name": f"{self.name}_{mat}", "primitives": [prim(merge(ms), mat)]})
            nodes.append({"name": f"{self.name}_{mat}", "mesh": len(meshes) - 1})
            child.append(len(nodes) - 1)
        for node_name, mat, mesh, tr in self.nodes:
            meshes.append({"name": node_name, "primitives": [prim(mesh, mat)]})
            nodes.append({"name": node_name, "mesh": len(meshes) - 1, "translation": list(tr)})
            child.append(len(nodes) - 1)
        nodes.append({"name": self.name, "children": child})
        gltf = {
            "asset": {"version": "2.0", "generator": "FreeGuy NaHang V2 build_assets.py", "copyright": "CC0 (procedural)"},
            "scene": 0, "scenes": [{"nodes": [len(nodes) - 1]}], "nodes": nodes, "meshes": meshes, "materials": materials,
            "accessors": accessors, "bufferViews": views,
            "buffers": [{"byteLength": len(blobs), "uri": "data:application/octet-stream;base64," + base64.b64encode(bytes(blobs)).decode()}],
        }
        if images:
            gltf["images"] = images
            gltf["textures"] = textures
            gltf["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
        path.write_text(json.dumps(gltf))


# shared palette -------------------------------------------------------------------------------
WOOD = (0.52, 0.34, 0.2)
WOOD_DARK = (0.36, 0.22, 0.13)
STONE = (0.78, 0.76, 0.7)
WHITE = (0.96, 0.95, 0.9)
GLASS_GLOW = (1.0, 0.75, 0.26)


def foundation_skirt(m: Model, w: float, d: float, mat: str):
    """Stepped masonry sub-foundation y = -5.2 .. 0 so hillside corners never float."""
    m.add(mat, box(w + 1.6, 2.6, d + 1.6).t(0, -3.9, 0))
    m.add(mat, box(w + 0.8, 2.6, d + 0.8).t(0, -1.3, 0))


def windows_row(m: Model, mat_glass: str, mat_shutter: str, w: float, z: float, y: float, count: int, front=True):
    for i in range(count):
        x = -w / 2 + (i + 0.5) * w / count
        m.add(mat_glass, box(1.3, 1.2, 0.12).t(x, y, z))
        for sx in (-1, 1):
            m.add(mat_shutter, box(0.62, 1.3, 0.1).t(x + sx * 1.0, y, z + (0.06 if front else -0.06)))


# =================================================================================================
# Buildings
# =================================================================================================
def build_stilt_house(name: str, w: float, d: float, roof_tex: str, roof_col, floor_y=2.6, wall_h=3.0, ridge_extra=6.2, veranda=True):
    m = Model(name)
    wood = m.mat("timber_frame", WOOD, 0.84, tex="timber_planks.png")
    wall = m.mat("bamboo_weave_wall", (1, 1, 1), 0.88, tex="wall_bamboo_weave.png")
    roof = m.mat("roof", roof_col, 0.9, tex=roof_tex, double=True)
    stone = m.mat("stone_plinth", (1, 1, 1), 0.9, tex="stone_masonry.png")
    glass = m.mat("window_glow", (1.0, 0.86, 0.55), 0.75, emissive=GLASS_GLOW)
    shutter = m.mat("shutter", WOOD_DARK, 0.84)
    ridge = m.mat("ridge_beam", (0.3, 0.2, 0.12), 0.84)
    # stilts (cột nhà sàn) on stone pads, reaching -5.2 m for slopes
    nx, nz = 4, 3
    for i in range(nx):
        for k in range(nz):
            x = -w / 2 + 0.5 + i * (w - 1) / (nx - 1)
            z = -d / 2 + 0.5 + k * (d - 1) / (nz - 1)
            m.add(wood, cylinder(0.22, 0.26, floor_y + 5.2, 10).t(x, (floor_y - 5.2) / 2, z))
            m.add(stone, cylinder(0.42, 0.5, 0.5, 10).t(x, 0.0, z))
    m.add(stone, box(w + 0.6, 5.0, d + 0.6).t(0, -2.75, 0))  # buried masonry skirt (-5.25..-0.25)
    # floor platform + walls
    m.add(wood, box(w + 0.4, 0.4, d + 0.4).t(0, floor_y, 0))
    wy0 = floor_y + 0.2
    m.add(wall, box(w, wall_h, d).t(0, wy0 + wall_h / 2, 0))
    # timber corner posts & belt beams
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.add(wood, box(0.3, wall_h + 0.2, 0.3).t(sx * w / 2, wy0 + wall_h / 2, sz * d / 2))
    m.add(wood, box(w + 0.1, 0.25, d + 0.1).t(0, wy0 + wall_h, 0))
    # front (+Z) door, windows with shutters
    m.add(shutter, box(1.6, 2.2, 0.14).t(0, wy0 + 1.1, d / 2 + 0.05))
    windows_row(m, glass, shutter, w * 0.85, d / 2 + 0.07, wy0 + 1.7, 2)
    windows_row(m, glass, shutter, w * 0.85, -d / 2 - 0.07, wy0 + 1.7, 2, front=False)
    # veranda + railing + external staircase on +Z
    if veranda:
        vd = 2.4
        m.add(wood, box(w * 0.6, 0.3, vd).t(0, floor_y, d / 2 + vd / 2))
        for x in np.linspace(-w * 0.3, w * 0.3, 7):
            m.add(wood, box(0.12, 1.0, 0.12).t(x, floor_y + 0.65, d / 2 + vd - 0.1))
        m.add(wood, box(w * 0.6, 0.12, 0.14).t(0, floor_y + 1.15, d / 2 + vd - 0.1))
        steps = 7
        for s_ in range(steps):
            y = floor_y - (s_ + 1) * floor_y / steps
            m.add(wood, box(1.5, 0.14, 0.4).t(w * 0.3 + 0.9, y + 0.07, d / 2 + vd - 0.2 + (s_ + 1) * 0.38))
        for sx in (-0.75, 0.75):
            m.add(wood, tube_between((w * 0.3 + 0.9 + sx, floor_y + 0.9, d / 2 + vd - 0.2), (w * 0.3 + 0.9 + sx, 0.9, d / 2 + vd - 0.2 + steps * 0.38 + 0.2), 0.05))
    # steep Tày hip roof with gablets + ridge beam
    eave = wy0 + wall_h - 0.1
    ridge_y = eave + ridge_extra
    m.add(roof, hip_roof(w, d, eave, ridge_y, overhang=1.1, ridge_frac=0.45))
    rx = (w / 2 + 1.1) * 0.45
    m.add(ridge, tube_between((-rx - 0.6, ridge_y + 0.15, 0), (rx + 0.6, ridge_y + 0.15, 0), 0.22))
    # gablet (đầu hồi) triangles under the ridge ends
    for sx in (-1, 1):
        x = sx * rx * 0.98
        m.add(wall, quad_mesh([(x, ridge_y - 1.6, 0.9 * sx), (x, ridge_y - 1.6, -0.9 * sx), (x, ridge_y - 0.1, 0)]))
    return m


def build_market_hall():
    w, d = 20.0, 13.0
    m = Model("cho_phien_market_hall")
    wood = m.mat("timber_frame", WOOD, 0.84, tex="timber_planks.png")
    roof = m.mat("roof", (1, 1, 1), 0.9, tex="roof_clay_tiles.png", double=True)
    stone = m.mat("stone_plinth", (1, 1, 1), 0.9, tex="stone_masonry.png")
    cloth = [m.mat(f"stall_cloth_{i}", c, 0.9, double=True) for i, c in enumerate([(0.86, 0.24, 0.2), (0.16, 0.4, 0.72), (0.96, 0.72, 0.18), (0.2, 0.6, 0.36)])]
    produce = m.mat("produce", (0.95, 0.58, 0.18), 0.85)
    foundation_skirt(m, w, d, stone)
    m.add(stone, box(w + 0.4, 0.5, d + 0.4).t(0, 0.25, 0))
    for i in range(5):
        for k in range(3):
            x = -w / 2 + 1 + i * (w - 2) / 4
            z = -d / 2 + 1 + k * (d - 2) / 2
            m.add(wood, cylinder(0.26, 0.3, 5.6, 10).t(x, 3.3, z))
    m.add(wood, box(w + 0.3, 0.4, d + 0.3).t(0, 6.1, 0))
    m.add(roof, hip_roof(w, d, 6.2, 11.4, overhang=1.4, ridge_frac=0.55))
    for i in range(4):
        x = -w / 2 + 3 + i * (w - 6) / 3
        m.add(wood, box(3.2, 0.12, 1.6).t(x, 1.3, 2.2))
        for lx in (-1.4, 1.4):
            for lz in (-0.6, 0.6):
                m.add(wood, box(0.1, 0.8, 0.1).t(x + lx, 0.9, 2.2 + lz))
        m.add(cloth[i % 4], quad_mesh([(x - 1.8, 3.0, 3.4), (x + 1.8, 3.0, 3.4), (x + 1.8, 3.7, 1.0), (x - 1.8, 3.7, 1.0)]))
        for b in range(5):
            m.add(produce, sphere(0.2, 8, 6).t(x - 1.2 + b * 0.6, 1.55, 2.2))
    return m


def build_bakery():
    w, d = 12.0, 10.0
    m = Model("tiem_banh_ngo_bakery")
    wall = m.mat("plaster_timber", (1, 1, 1), 0.86, tex="wall_plaster_timber.png")
    roof = m.mat("roof", (1, 1, 1), 0.9, tex="roof_clay_tiles.png", double=True)
    stone = m.mat("stone_plinth", (1, 1, 1), 0.9, tex="stone_masonry.png")
    wood = m.mat("timber_frame", WOOD, 0.84, tex="timber_planks.png")
    glass = m.mat("window_glow", (1.0, 0.86, 0.55), 0.75, emissive=GLASS_GLOW)
    shutter = m.mat("shutter", (0.24, 0.42, 0.36), 0.84)
    brick = m.mat("brick_chimney", (0.62, 0.3, 0.22), 0.88)
    awn_r = m.mat("awning_red", (0.86, 0.26, 0.22), 0.86, double=True)
    awn_w = m.mat("awning_cream", (0.97, 0.93, 0.82), 0.86, double=True)
    flower = m.mat("coral_flowers", (0.98, 0.45, 0.4), 0.8)
    lantern = m.mat("lantern_glow", (1.0, 0.5, 0.2), 0.75, emissive=(1.0, 0.45, 0.15))
    foundation_skirt(m, w, d, stone)
    m.add(stone, box(w + 0.3, 0.8, d + 0.3).t(0, 0.4, 0))
    m.add(wall, box(w, 4.4, d).t(0, 3.0, 0))
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.add(wood, box(0.35, 4.6, 0.35).t(sx * w / 2, 3.0, sz * d / 2))
    m.add(roof, gable_roof(w, d, 5.1, 9.3, overhang=1.1))
    m.add(wall, gable_ends(w, d, 5.1, 9.3))
    m.add(wood, tube_between((-w / 2 - 1.1, 9.42, 0), (w / 2 + 1.1, 9.42, 0), 0.2))
    m.add(brick, box(1.2, 4.2, 1.2).t(w * 0.28, 9.4, -d * 0.18))
    m.add(shutter, box(1.6, 2.4, 0.14).t(0, 2.0, d / 2 + 0.06))
    windows_row(m, glass, shutter, w * 0.8, d / 2 + 0.08, 3.0, 2)
    for i in range(6):
        mat = awn_r if i % 2 == 0 else awn_w
        x0 = -3.6 + i * 1.2
        m.add(mat, quad_mesh([(x0, 3.9, d / 2 + 2.0), (x0 + 1.2, 3.9, d / 2 + 2.0), (x0 + 1.2, 4.7, d / 2 + 0.1), (x0, 4.7, d / 2 + 0.1)]))
    for sx in (-1, 1):
        m.add(wood, box(1.4, 0.35, 0.4).t(sx * 3.0, 2.1, d / 2 + 0.3))
        for b in range(4):
            m.add(flower, sphere(0.18, 8, 6).t(sx * 3.0 - 0.5 + b * 0.33, 2.38, d / 2 + 0.35))
        m.add(lantern, sphere(0.28, 10, 8).t(sx * 1.4, 3.2, d / 2 + 0.5))
    return m


def build_temple():
    w, d = 15.0, 12.0
    m = Model("mieu_than_song_gam_temple")
    stone = m.mat("stone_plinth", (1, 1, 1), 0.9, tex="stone_masonry.png")
    pillar = m.mat("vermilion_pillar", (0.72, 0.12, 0.08), 0.8)
    wall = m.mat("ochre_wall", (0.92, 0.76, 0.42), 0.86)
    roof = m.mat("crimson_roof", (0.62, 0.14, 0.1), 0.86, tex="roof_clay_tiles.png", double=True)
    gold = m.mat("golden_ridge", (0.95, 0.74, 0.22), 0.74, 0.08)
    door = m.mat("lacquer_door", (0.5, 0.08, 0.05), 0.78)
    incense = m.mat("incense_bronze", (0.42, 0.32, 0.18), 0.76, 0.08)
    foundation_skirt(m, w, d, stone)
    for i, (ww, dd, hh) in enumerate([(w + 4, d + 4, 0.6), (w + 2, d + 2, 0.6), (w + 0.6, d + 0.6, 0.6)]):
        m.add(stone, box(ww, hh, dd).t(0, 0.3 + i * 0.6, 0))
    base = 1.8
    m.add(wall, box(w - 2.4, 5.2, d - 2.4).t(0, base + 2.6, 0))
    for i in range(6):
        for sz in (-1, 1):
            x = -w / 2 + 0.6 + i * (w - 1.2) / 5
            m.add(pillar, cylinder(0.32, 0.36, 5.6, 12).t(x, base + 2.8, sz * (d / 2 - 0.6)))
    m.add(door, box(2.6, 3.6, 0.16).t(0, base + 1.8, (d - 2.4) / 2 + 0.06))
    # lower tier roof (wide, upswept corners) + upper tier
    m.add(roof, hip_roof(w, d, base + 5.4, base + 8.2, overhang=1.8, ridge_frac=0.62))
    m.add(wall, box(w * 0.55, 2.2, d * 0.45).t(0, base + 8.9, 0))
    m.add(roof, hip_roof(w * 0.62, d * 0.5, base + 9.6, base + 12.0, overhang=1.4, ridge_frac=0.5))
    rx = (w * 0.31 + 1.4) * 0.5
    m.add(gold, tube_between((-rx - 0.5, base + 12.2, 0), (rx + 0.5, base + 12.2, 0), 0.26))
    m.add(gold, sphere(0.55, 12, 8).t(0, base + 12.75, 0))  # flaming pearl
    # upswept "đầu đao" corner hooks on the lower tier
    for sx in (-1, 1):
        for sz in (-1, 1):
            p0 = (sx * (w / 2 + 1.5), base + 5.5, sz * (d / 2 + 1.5))
            p1 = (sx * (w / 2 + 2.3), base + 6.7, sz * (d / 2 + 2.3))
            m.add(gold, tube_between(p0, p1, 0.16))
    m.add(incense, cylinder(0.9, 0.6, 1.1, 14).t(0, 1.2, d / 2 + 3.2))
    for lx in (-0.5, 0, 0.5):
        m.add(incense, cylinder(0.12, 0.14, 0.7, 6).t(lx, 0.4, d / 2 + 3.2))
    return m


def build_cafe():
    w, d = 15.0, 11.0
    m = Model("ca_phe_ho_na_hang_lakeview_cafe")
    stone = m.mat("stone_plinth", (1, 1, 1), 0.9, tex="stone_masonry.png")
    wood = m.mat("timber_frame", WOOD, 0.84, tex="timber_planks.png")
    deck = m.mat("deck_planks", (0.62, 0.44, 0.28), 0.86, tex="timber_planks.png")
    wall = m.mat("plaster_timber", (1, 1, 1), 0.86, tex="wall_plaster_timber.png")
    roof = m.mat("roof", (0.55, 0.62, 0.5), 0.9, tex="roof_palm_thatch.png", double=True)
    glass = m.mat("window_glow", (1.0, 0.86, 0.55), 0.75, emissive=GLASS_GLOW)
    shutter = m.mat("shutter", (0.2, 0.36, 0.5), 0.84)
    awn = [m.mat("awning_teal", (0.18, 0.6, 0.6), 0.86, double=True), m.mat("awning_cream", (0.97, 0.93, 0.82), 0.86, double=True)]
    parasol = [m.mat("parasol_coral", (0.96, 0.45, 0.38), 0.86, double=True), m.mat("parasol_sun", (0.98, 0.8, 0.3), 0.86, double=True)]
    flower = m.mat("coral_flowers", (0.98, 0.45, 0.4), 0.8)
    foundation_skirt(m, w, d, stone)
    m.add(deck, box(w + 6, 0.35, d + 6).t(0, 0.6, 1.5))
    for x in np.linspace(-(w + 6) / 2 + 0.2, (w + 6) / 2 - 0.2, 12):
        m.add(wood, box(0.12, 1.0, 0.12).t(x, 1.25, d / 2 + 4.4))
    m.add(wood, box(w + 6, 0.12, 0.16).t(0, 1.75, d / 2 + 4.4))
    m.add(wall, box(w, 3.8, d).t(0, 2.7, 0))
    windows_row(m, glass, shutter, w * 0.85, d / 2 + 0.07, 2.9, 3)
    m.add(shutter, box(1.8, 2.5, 0.14).t(0, 2.05, d / 2 + 0.08))
    m.add(roof, gable_roof(w, d, 4.5, 8.3, overhang=1.3))
    m.add(wall, gable_ends(w, d, 4.5, 8.3))
    m.add(wood, tube_between((-w / 2 - 1.3, 8.42, 0), (w / 2 + 1.3, 8.42, 0), 0.2))
    for i in range(8):
        x0 = -w / 2 + i * w / 8
        m.add(awn[i % 2], quad_mesh([(x0, 3.6, d / 2 + 2.2), (x0 + w / 8, 3.6, d / 2 + 2.2), (x0 + w / 8, 4.4, d / 2 + 0.1), (x0, 4.4, d / 2 + 0.1)]))
    for i, x in enumerate((-6.5, -2.0, 2.5, 7.0)):
        z = d / 2 + 3.2
        m.add(wood, cylinder(0.6, 0.6, 0.08, 14).t(x, 1.55, z))
        m.add(wood, cylinder(0.06, 0.06, 0.8, 6).t(x, 1.15, z))
        m.add(wood, cylinder(0.05, 0.05, 2.4, 6).t(x, 2.2, z))
        m.add(parasol[i % 2], cylinder(0.0, 1.5, 0.6, 12, caps=False).t(x, 3.3, z))
    for sx in (-1, 1):
        m.add(flower, box(1.6, 0.35, 0.35).t(sx * 4.5, 2.0, d / 2 + 0.25))
    return m


def build_visitor_center():
    w, d = 20.0, 12.0
    m = Model("nha_trung_bay_visitor_center")
    stone = m.mat("stone_plinth", (1, 1, 1), 0.9, tex="stone_masonry.png")
    wall = m.mat("plaster_timber", (1, 1, 1), 0.86, tex="wall_plaster_timber.png")
    wood = m.mat("timber_frame", WOOD, 0.84, tex="timber_planks.png")
    roof = m.mat("roof", (0.55, 0.32, 0.22), 0.9, tex="roof_clay_tiles.png", double=True)
    glass = m.mat("window_glow", (1.0, 0.86, 0.55), 0.75, emissive=GLASS_GLOW)
    blue = m.mat("evn_blue_trim", (0.16, 0.36, 0.64), 0.8)
    flag = m.mat("flag_red", (0.86, 0.12, 0.1), 0.85, double=True)
    star = m.mat("flag_star", (0.98, 0.84, 0.1), 0.8, double=True)
    foundation_skirt(m, w, d, stone)
    m.add(stone, box(w + 0.5, 0.7, d + 0.5).t(0, 0.35, 0))
    m.add(wall, box(w, 7.4, d).t(0, 4.4, 0))
    m.add(blue, box(w + 0.2, 0.4, d + 0.2).t(0, 4.3, 0))
    for row_y in (2.6, 6.1):
        for i in range(6):
            x = -w / 2 + (i + 0.5) * w / 6
            m.add(glass, box(2.0, 1.7, 0.12).t(x, row_y, d / 2 + 0.06))
            m.add(wood, box(2.3, 0.18, 0.2).t(x, row_y - 0.95, d / 2 + 0.1))
    m.add(wood, box(3.0, 3.0, 0.16).t(0, 2.2, d / 2 + 0.08))
    m.add(roof, hip_roof(w, d, 8.1, 12.4, overhang=1.4, ridge_frac=0.5))
    m.add(wood, box(w * 0.7, 0.3, 3.0).t(0, 4.3, d / 2 + 1.5))
    m.add(wood, cylinder(0.08, 0.1, 12, 8).t(w / 2 + 3, 6.0, d / 2 + 2))
    m.add(flag, quad_mesh([(w / 2 + 3.08, 11.6, d / 2 + 2), (w / 2 + 6.0, 11.6, d / 2 + 2), (w / 2 + 6.0, 9.6, d / 2 + 2), (w / 2 + 3.08, 9.6, d / 2 + 2)][::-1]))
    m.add(star, sphere(0.35, 8, 6).s(1, 1, 0.2).t(w / 2 + 4.5, 10.6, d / 2 + 2.02))
    return m


def build_powerhouse():
    w, d, h = 46.0, 26.0, 19.7
    m = Model("hydro_powerhouse")
    conc = m.mat("concrete", (1, 1, 1), 0.86, tex="dam_concrete_weathered.png")
    hall = m.mat("machine_hall_wall", (0.9, 0.9, 0.86), 0.84)
    roof = m.mat("steel_blue_roof", (0.27, 0.45, 0.62), 0.78, 0.08, double=True)
    glass = m.mat("window_glow", (0.9, 0.95, 1.0), 0.75, emissive=(0.6, 0.75, 0.9))
    gantry = m.mat("gantry_orange", (0.92, 0.48, 0.16), 0.78, 0.06)
    dark = m.mat("draft_tube_dark", (0.12, 0.14, 0.16), 0.9)
    blue = m.mat("evn_blue_trim", (0.16, 0.36, 0.64), 0.8)
    m.add(conc, box(w + 2, 11.2, d + 2).t(0, -5.6, 0))  # substructure (draft tubes) to -11.2
    for i in range(3):
        x = -w / 3 + i * w / 3
        m.add(dark, box(9.5, 5.5, 0.4).t(x, -3.2, d / 2 + 1.05))  # draft-tube outlets facing the tailrace (+Z)
    m.add(hall, box(w, h - 4.5, d).t(0, (h - 4.5) / 2, 0))
    m.add(blue, box(w + 0.3, 0.8, d + 0.3).t(0, h - 4.9, 0))
    for i in range(10):
        x = -w / 2 + (i + 0.5) * w / 10
        m.add(glass, box(2.6, 6.0, 0.14).t(x, 8.5, d / 2 + 0.06))
        m.add(glass, box(2.6, 6.0, 0.14).t(x, 8.5, -d / 2 - 0.06))
    m.add(roof, gable_roof(w, d, h - 4.5, h, overhang=0.8))
    m.add(hall, gable_ends(w, d, h - 4.5, h))
    for sz in (-1, 1):
        m.add(gantry, box(w + 6, 0.8, 0.8).t(0, 1.0, sz * (d / 2 + 4)))
    m.add(gantry, box(1.0, 9.0, 1.0).t(w / 2 + 2.5, 4.0, d / 2 + 4))
    m.add(gantry, box(1.0, 9.0, 1.0).t(w / 2 + 2.5, 4.0, -d / 2 - 4))
    m.add(gantry, box(1.0, 1.0, d + 9).t(w / 2 + 2.5, 8.5, 0))
    # transformer bays on the -Z side (penstock side)
    for i in range(3):
        m.add(dark, box(4.0, 4.6, 3.4).t(-w / 3 + i * w / 3, 2.3, -d / 2 - 3.6))
    return m


def build_boat():
    m = Model("na_hang_tourist_boat")
    hull = m.mat("hull_teal", (0.12, 0.5, 0.52), 0.82)
    trim = m.mat("hull_white", WHITE, 0.82)
    canopy = m.mat("canopy_red", (0.84, 0.24, 0.2), 0.86, double=True)
    wood = m.mat("timber_frame", WOOD, 0.84)
    L, B = 11.0, 3.0
    m.add(hull, box(B, 1.0, L * 0.8).t(0, 0.2, 0))
    m.add(hull, cylinder(0.0, B / 2, 2.4, 12).r(ax=math.pi / 2).s(1, 0.42, 1).t(0, 0.2, L * 0.4 + 1.0))
    m.add(trim, box(B + 0.1, 0.25, L * 0.8).t(0, 0.78, 0))
    for x in (-1.3, 1.3):
        for z in (-3.2, 3.0):
            m.add(wood, cylinder(0.06, 0.06, 2.2, 6).t(x, 1.9, z))
    m.add(canopy, gable_roof(B, 7.0, 3.0, 3.6, overhang=0.2, thickness=0.08))
    for z in np.linspace(-3, 2.6, 5):
        m.add(wood, box(B - 0.4, 0.12, 0.4).t(0, 1.1, z))
    return m


# =================================================================================================
# Fauna (all face +Z; height measured at the top of the head/back)
# =================================================================================================
def build_bird(name, body_col, wing_col, belly_col, beak_col, span, body_len, neck=0.0, legs=0.0, crest=None):
    m = Model(name)
    body = m.mat("bird_body", body_col, 0.82)
    belly = m.mat("bird_belly", belly_col, 0.82)
    beak = m.mat("bird_beak", beak_col, 0.76)
    eye = m.mat("bird_eye", (0.05, 0.05, 0.06), 0.72)
    wl = m.mat("bird_wing_left", wing_col, 0.84, double=True)
    wr = m.mat("bird_wing_right", wing_col, 0.84, double=True)
    leg = m.mat("bird_leg", (0.25, 0.2, 0.12) if legs < 0.2 else (0.1, 0.1, 0.1), 0.82)
    by = legs + body_len * 0.22
    m.add(body, sphere(body_len * 0.24, 14, 10).s(0.9, 0.85, 2.0).t(0, by, 0))
    m.add(belly, sphere(body_len * 0.2, 12, 8).s(0.85, 0.7, 1.7).t(0, by - body_len * 0.06, 0.02))
    head_z = body_len * 0.5 + neck * 0.35
    head_y = by + body_len * 0.12 + neck
    if neck > 0:
        m.add(body, tube_between((0, by + body_len * 0.08, body_len * 0.4), (0, head_y - 0.04, head_z), body_len * 0.07))
    m.add(body, sphere(body_len * 0.13, 12, 8).t(0, head_y, head_z))
    m.add(beak, cylinder(0.0, body_len * 0.05, body_len * (0.42 if neck > 0 else 0.2), 8).r(ax=math.pi / 2).t(0, head_y - 0.01, head_z + body_len * (0.3 if neck > 0 else 0.18)))
    for sx in (-1, 1):
        m.add(eye, sphere(body_len * 0.025, 6, 4).t(sx * body_len * 0.09, head_y + body_len * 0.03, head_z + body_len * 0.07))
    # tail
    m.add(body, quad_mesh([(-body_len * 0.12, by, -body_len * 0.42), (body_len * 0.12, by, -body_len * 0.42), (body_len * 0.2, by + 0.02, -body_len * 0.78), (-body_len * 0.2, by + 0.02, -body_len * 0.78)][::-1]))
    if crest:
        m.add(m.mat("bird_crest", crest, 0.8), cylinder(0.0, body_len * 0.04, body_len * 0.3, 6).r(ax=-0.9).t(0, head_y + body_len * 0.12, head_z - body_len * 0.12))
    if legs > 0:
        for sx in (-1, 1):
            m.add(leg, tube_between((sx * body_len * 0.06, by - body_len * 0.12, 0), (sx * body_len * 0.07, 0.02, 0.02), max(0.012, body_len * 0.018)))
    # wings: separate nodes, origin at the shoulder joint, extending along +/-X (flap = rotation.z)
    half = span / 2
    chord = body_len * 0.42
    for side, mat, node in ((1, wl, "bird_wing_left"), (-1, wr, "bird_wing_right")):
        verts = [(0, 0, chord * 0.5), (side * half * 0.55, 0.02, chord * 0.42), (side * half, 0.0, -chord * 0.1), (side * half * 0.5, 0, -chord * 0.55), (0, 0, -chord * 0.4)]
        if side < 0:
            verts = verts[::-1]
        m.add_node(node, mat, slab(verts, 0.03, 1.0), (side * body_len * 0.15, by + body_len * 0.1, body_len * 0.05))
    return m


def build_quadruped(name, coat, coat2, height, length, leg_frac=0.45, horns=None, tail_len=0.4, neck_up=0.3, mane=None, face=None, long_tail=False):
    m = Model(name)
    c1 = m.mat("coat_main", coat, 0.86)
    c2 = m.mat("coat_light", coat2, 0.86)
    hoof = m.mat("hooves", (0.15, 0.12, 0.1), 0.84)
    eye = m.mat("eye", (0.04, 0.04, 0.05), 0.72)
    leg_h = height * leg_frac
    body_h = height * 0.32
    by = leg_h + body_h * 0.45
    m.add(c1, sphere(1.0, 16, 10).s(body_h * 0.75, body_h * 0.55, length * 0.5).t(0, by, 0))
    m.add(c2, sphere(1.0, 12, 8).s(body_h * 0.6, body_h * 0.38, length * 0.42).t(0, by - body_h * 0.18, 0))
    for sx in (-1, 1):
        for sz in (-1, 1):
            x = sx * body_h * 0.42
            z = sz * length * 0.33
            m.add(c1, cylinder(body_h * 0.13, body_h * 0.1, leg_h, 8).t(x, leg_h / 2, z))
            m.add(hoof, cylinder(body_h * 0.11, body_h * 0.12, leg_h * 0.1, 8).t(x, leg_h * 0.05, z))
    neck_base = (0, by + body_h * 0.2, length * 0.42)
    head = (0, by + body_h * 0.2 + height * neck_up, length * 0.42 + height * 0.18)
    m.add(c1, tube_between(neck_base, head, body_h * 0.22, 10))
    m.add(c1, sphere(1.0, 12, 8).s(body_h * 0.24, body_h * 0.24, body_h * 0.42).t(head[0], head[1], head[2] + body_h * 0.15))
    m.add(face or c2, sphere(1.0, 10, 8).s(body_h * 0.17, body_h * 0.16, body_h * 0.2).t(head[0], head[1] - body_h * 0.08, head[2] + body_h * 0.48))
    for sx in (-1, 1):
        m.add(eye, sphere(body_h * 0.04, 6, 4).t(sx * body_h * 0.19, head[1] + body_h * 0.08, head[2] + body_h * 0.28))
        m.add(c1, cylinder(0.0, body_h * 0.07, body_h * 0.22, 6).r(az=sx * 1.1).t(sx * body_h * 0.26, head[1] + body_h * 0.2, head[2] + body_h * 0.02))
    if horns:
        hm = m.mat("horns", horns[0], 0.8)
        for sx in (-1, 1):
            p0 = (sx * body_h * 0.14, head[1] + body_h * 0.2, head[2] + body_h * 0.05)
            p1 = (sx * body_h * horns[1], head[1] + body_h * horns[2], head[2] - body_h * horns[3])
            m.add(hm, tube_between(p0, p1, body_h * 0.05, 6))
    if mane:
        mm = m.mat("mane", mane, 0.88)
        m.add(mm, tube_between((0, by + body_h * 0.5, length * 0.38), (0, head[1] + body_h * 0.22, head[2] - body_h * 0.05), body_h * 0.08, 6))
    tl = length * tail_len
    tail_end = (0, by - body_h * 0.4 if not long_tail else by + body_h * 0.6, -length * 0.5 - tl * (0.4 if not long_tail else 1.0))
    m.add(mane and m.mat("mane", mane, 0.88) or c1, tube_between((0, by + body_h * 0.2, -length * 0.48), tail_end, body_h * 0.05, 6))
    return m


def build_monkey():
    # Voọc mũi hếch (Tonkin snub-nosed monkey): black back, cream belly/limbs, pale blue face, pink lips, long tail
    m = Model("tonkin_snub_nosed_monkey")
    black = m.mat("fur_black", (0.08, 0.08, 0.09), 0.88)
    cream = m.mat("fur_cream", (0.92, 0.88, 0.78), 0.88)
    face = m.mat("face_pale_blue", (0.62, 0.74, 0.86), 0.8)
    lips = m.mat("lips_pink", (0.92, 0.5, 0.56), 0.8)
    eye = m.mat("eye", (0.04, 0.04, 0.05), 0.72)
    m.add(black, sphere(1, 14, 10).s(0.2, 0.3, 0.17).t(0, 0.62, 0))
    m.add(cream, sphere(1, 12, 8).s(0.15, 0.24, 0.12).t(0, 0.58, 0.07))
    m.add(black, sphere(0.15, 12, 8).t(0, 0.98, 0.04))
    m.add(face, sphere(1, 10, 8).s(0.1, 0.11, 0.07).t(0, 0.97, 0.13))
    m.add(lips, sphere(1, 8, 6).s(0.05, 0.025, 0.03).t(0, 0.92, 0.19))
    for sx in (-1, 1):
        m.add(eye, sphere(0.018, 6, 4).t(sx * 0.04, 1.0, 0.19))
        m.add(cream, tube_between((sx * 0.14, 0.78, 0.02), (sx * 0.2, 0.42, 0.12), 0.045))
        m.add(cream, tube_between((sx * 0.1, 0.42, -0.02), (sx * 0.12, 0.02, 0.06), 0.055))
    tail = [(0, 0.45, -0.15), (0, 0.25, -0.4), (0, 0.15, -0.7), (0, 0.25, -0.95)]
    for a, b in zip(tail, tail[1:]):
        m.add(black, tube_between(a, b, 0.035))
    return m


def build_fish():
    # Cá lăng sông Gâm: grey-olive catfish, flat head, long barbels, forked tail
    m = Model("song_gam_ca_lang_fish")
    body = m.mat("fish_body", (0.46, 0.5, 0.42), 0.8)
    belly = m.mat("fish_belly", (0.86, 0.84, 0.74), 0.8)
    fin = m.mat("fish_fin", (0.62, 0.42, 0.3), 0.82, double=True)
    m.add(body, sphere(1, 14, 8).s(0.07, 0.065, 0.26).t(0, 0.07, 0))
    m.add(belly, sphere(1, 12, 6).s(0.06, 0.04, 0.22).t(0, 0.045, 0.01))
    m.add(fin, quad_mesh([(0, 0.07, -0.24), (0, 0.15, -0.38), (0, 0.07, -0.32), (0, -0.01, -0.38)]))
    m.add(fin, quad_mesh([(0, 0.12, 0.02), (0, 0.2, -0.06), (0, 0.12, -0.1)]))
    for sx in (-1, 1):
        m.add(body, tube_between((sx * 0.03, 0.06, 0.24), (sx * 0.12, 0.04, 0.34), 0.006, 5))
    return m


def build_duck():
    return build_bird("na_hang_lake_duck", (0.42, 0.34, 0.24), (0.36, 0.3, 0.22), (0.7, 0.62, 0.5), (0.95, 0.66, 0.2), 0.6, 0.5, neck=0.12)


# =================================================================================================
# CC0 Theme Gate (Quaternius via poly.pizza)
# =================================================================================================
CC0_IDS = {"quaternius_bull_raw.glb": "5704ef69-2c27-4de8-a942-70a29458af21",  # Quaternius "Bull" (Animated Animal Pack)
           "quaternius_deer_raw.glb": "4b6c2a41-43c7-404c-ae37-e8c4645ff93b"}  # Quaternius "Deer"


def theme_gate_glb(src: Path, dst: Path, palette: dict[str, tuple[float, float, float]]) -> dict:
    b = src.read_bytes()
    jlen = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20:20 + jlen])
    bin_chunk = b[20 + jlen:]
    j.pop("skins", None)
    j.pop("animations", None)
    for n in j.get("nodes", []):
        n.pop("skin", None)
    for mesh in j.get("meshes", []):
        for p in mesh["primitives"]:
            p["attributes"].pop("JOINTS_0", None)
            p["attributes"].pop("WEIGHTS_0", None)
    for mat in j.get("materials", []):
        pbr = mat.setdefault("pbrMetallicRoughness", {})
        nm = mat.get("name", "")
        if nm in palette:
            pbr["baseColorFactor"] = [*palette[nm], 1.0]
        pbr["roughnessFactor"] = max(0.72, pbr.get("roughnessFactor", 1.0))
        pbr["metallicFactor"] = min(0.08, pbr.get("metallicFactor", 0.0))
    j["asset"]["copyright"] = "CC0 Quaternius (poly.pizza) — theme-gated by FreeGuy NaHang V2"
    js = json.dumps(j, separators=(",", ":")).encode()
    while len(js) % 4:
        js += b" "
    out = bytearray()
    total = 12 + 8 + len(js) + len(bin_chunk)
    out += struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(js), 0x4E4F534A) + js
    out += bin_chunk
    dst.write_bytes(out)
    return {"materials": [m.get("name") for m in j.get("materials", [])], "skins": 0, "animations": 0}


# =================================================================================================
def main():
    for d in (TEX, MOD, CC0):
        d.mkdir(parents=True, exist_ok=True)
    for name, fn in TEXTURES.items():
        fn(TEX / name)
    manifest = {"textures": sorted(TEXTURES), "models": {}, "cc0": {}}

    def save(model: Model, role: str, target_h: float | None = None):
        p = MOD / f"{model.name}.gltf"
        model.save(p)
        lo, hi = model.bounds()
        manifest["models"][model.name] = {"file": f"models/{model.name}.gltf", "role": role, "target_height_m": target_h,
                                          "raw_bounds": [lo.round(3).tolist(), hi.round(3).tolist()],
                                          "materials": list(model.mats)}

    save(build_stilt_house("tay_stilt_house", 13.0, 9.0, "roof_palm_thatch.png", (1, 1, 1)), "tay_stilt_house")
    save(build_stilt_house("ban_tay_homestay", 18.0, 11.0, "roof_clay_tiles.png", (1, 1, 1), ridge_extra=6.8), "homestay")
    save(build_stilt_house("nha_van_hoa_community_house", 16.0, 11.0, "roof_clay_tiles.png", (0.8, 0.62, 0.5), floor_y=2.2, ridge_extra=6.6), "community_house")
    save(build_market_hall(), "market_hall")
    save(build_bakery(), "bakery")
    save(build_temple(), "temple")
    save(build_cafe(), "lakeview_cafe")
    save(build_visitor_center(), "visitor_center")
    save(build_powerhouse(), "hydro_powerhouse")
    save(build_boat(), "tourist_boat", 3.6)
    # fauna (target heights before the 1.5x living-creature boost)
    save(build_bird("na_hang_flying_egret", (0.97, 0.97, 0.95), (0.98, 0.98, 0.96), (1, 1, 1), (0.95, 0.75, 0.2), 1.5, 0.9, neck=0.18), "flying_bird", 0.6)
    save(build_bird("na_hang_forest_bird", (0.15, 0.45, 0.7), (0.1, 0.32, 0.6), (0.95, 0.55, 0.2), (0.12, 0.1, 0.08), 0.42, 0.26, crest=(0.1, 0.3, 0.55)), "perching_bird", 0.42)
    save(build_bird("na_hang_white_egret", (0.98, 0.98, 0.96), (0.97, 0.97, 0.95), (1, 1, 1), (0.95, 0.8, 0.25), 1.2, 0.8, neck=0.32, legs=0.42), "wading_bird", 0.96)
    save(build_duck(), "duck", 0.49)
    save(build_fish(), "fish_school", 0.35)
    save(build_monkey(), "monkey_troop", 0.9)
    save(build_quadruped("na_hang_mountain_goat", (0.52, 0.46, 0.4), (0.84, 0.8, 0.72), 1.06, 1.2, horns=((0.3, 0.26, 0.2), 0.3, 0.75, 0.8), neck_up=0.22), "goat_herd", 1.06)
    save(build_quadruped("na_hang_highland_horse", (0.52, 0.3, 0.16), (0.7, 0.5, 0.32), 1.56, 1.9, leg_frac=0.5, mane=(0.12, 0.08, 0.06), neck_up=0.36, tail_len=0.5), "horse_herd", 1.56)

    cc0_specs = {
        "quaternius_water_buffalo": ("quaternius_bull_raw.glb", {"Main": (0.27, 0.29, 0.31), "Main_Light": (0.4, 0.42, 0.44), "Muzzle": (0.2, 0.2, 0.22),
                                                                 "Horns": (0.36, 0.32, 0.26), "Hooves": (0.12, 0.11, 0.1)}, "buffalo_herd", 1.64),
        "quaternius_spotted_deer": ("quaternius_deer_raw.glb", {"Main": (0.66, 0.38, 0.2), "Main_Light": (0.92, 0.84, 0.7), "Main_Dark": (0.44, 0.26, 0.15)}, "deer_herd", 1.34),
    }
    for out_name, (raw, pal, role, th) in cc0_specs.items():
        src = Path(__file__).resolve().parent / ".cache/cc0_raw" / raw
        if not src.exists():  # fetch the CC0 original from Poly Pizza's static CDN
            import urllib.request
            src.parent.mkdir(parents=True, exist_ok=True)
            req = urllib.request.Request(f"https://static.poly.pizza/{CC0_IDS[raw]}.glb", headers={"User-Agent": "Mozilla/5.0"})
            src.write_bytes(urllib.request.urlopen(req, timeout=60).read())
        info = theme_gate_glb(src, CC0 / f"{out_name}.glb", pal)
        manifest["cc0"][out_name] = {"file": f"cc0/{out_name}.glb", "role": role, "target_height_m": th, "source": f"poly.pizza Quaternius ({raw})",
                                     "license": "CC0", "theme_gate": {"roughness_min": 0.72, "metalness_max": 0.08, **info}}
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False))
    print(f"textures={len(TEXTURES)} models={len(manifest['models'])} cc0={len(manifest['cc0'])}")


if __name__ == "__main__":
    main()
