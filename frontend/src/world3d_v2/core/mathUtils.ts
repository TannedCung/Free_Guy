/** Small dependency-free math helpers shared by the V2 world core (Node + browser). */
import type { XZ } from './types.ts'

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Deterministic integer hash -> [0, 1). */
export function hash2(ix: number, iz: number, seed = 0): number {
  let h = (ix * 374761393 + iz * 668265263 + seed * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** Smooth 2D value noise in [-1, 1]. */
export function valueNoise(x: number, z: number, seed = 0): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(ix, iz, seed)
  const b = hash2(ix + 1, iz, seed)
  const c = hash2(ix, iz + 1, seed)
  const d = hash2(ix + 1, iz + 1, seed)
  return (lerp(lerp(a, b, ux), lerp(c, d, ux), uz) - 0.5) * 2
}

export function fbm(x: number, z: number, octaves = 4, seed = 0): number {
  let amp = 0.5
  let freq = 1
  let sum = 0
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x * freq, z * freq, seed + o * 17)
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return sum / norm
}

/** Seeded PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface SegmentHit {
  dist: number
  t: number
  cx: number
  cz: number
}

export function closestOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): SegmentHit {
  const dx = bx - ax
  const dz = bz - az
  const L2 = dx * dx + dz * dz
  const t = L2 < 1e-12 ? 0 : clamp(((px - ax) * dx + (pz - az) * dz) / L2, 0, 1)
  const cx = ax + t * dx
  const cz = az + t * dz
  return { dist: Math.hypot(px - cx, pz - cz), t, cx, cz }
}

export interface PolylineHit {
  dist: number
  segment: number
  t: number
  station: number
  cx: number
  cz: number
  /** signed lateral offset: + = right of travel direction (rotate tangent -90deg in X/Z). */
  signed: number
}

export function cumulativeLengths(pts: XZ[]): number[] {
  const s = [0]
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  return s
}

export function closestOnPolyline(px: number, pz: number, pts: XZ[], cum?: number[]): PolylineHit {
  const c = cum ?? cumulativeLengths(pts)
  let best: PolylineHit = { dist: Infinity, segment: 0, t: 0, station: 0, cx: pts[0][0], cz: pts[0][1], signed: 0 }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const h = closestOnSegment(px, pz, a[0], a[1], b[0], b[1])
    if (h.dist < best.dist) {
      const tx = b[0] - a[0]
      const tz = b[1] - a[1]
      // right normal in a +X east / +Z south frame = (-tz, tx)
      const side = (px - h.cx) * -tz + (pz - h.cz) * tx >= 0 ? 1 : -1
      best = { dist: h.dist, segment: i, t: h.t, station: c[i] + h.t * (c[i + 1] - c[i]), cx: h.cx, cz: h.cz, signed: side * h.dist }
    }
  }
  return best
}

export function pointAtStation(pts: XZ[], cum: number[], station: number): { x: number; z: number; tx: number; tz: number } {
  const s = clamp(station, 0, cum[cum.length - 1])
  let i = 1
  while (i < cum.length - 1 && cum[i] < s) i++
  const seg = Math.max(1e-9, cum[i] - cum[i - 1])
  const t = (s - cum[i - 1]) / seg
  const a = pts[i - 1]
  const b = pts[i]
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), tx: (b[0] - a[0]) / L, tz: (b[1] - a[1]) / L }
}

/** Distance from point to an oriented rectangle (0 inside). yaw rotates local +Z toward world (sin, cos). */
export function orientedRectDistance(px: number, pz: number, cx: number, cz: number, yaw: number, halfW: number, halfD: number): number {
  const dx = px - cx
  const dz = pz - cz
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  // world -> local: localX axis = (cos, -sin), localZ axis = (sin, cos)
  const lx = dx * c - dz * s
  const lz = dx * s + dz * c
  const ox = Math.max(Math.abs(lx) - halfW, 0)
  const oz = Math.max(Math.abs(lz) - halfD, 0)
  return Math.hypot(ox, oz)
}

export function pointInPolygon(px: number, pz: number, poly: XZ[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) inside = !inside
  }
  return inside
}
