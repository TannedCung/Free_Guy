/**
 * Closed multi-waypoint habitat route sampler (pure TS; shared by the scene and the validators).
 * Smooth corner tangent blending over the last 20 % of each segment; heading = atan2(tx, tz).
 */
import type { XZ } from './types.ts'

export interface RouteSample {
  x: number
  z: number
  tx: number
  tz: number
  heading: number
}

export function routePerimeter(waypoints: XZ[]): number {
  let p = 0
  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i]
    const b = waypoints[(i + 1) % waypoints.length]
    p += Math.hypot(b[0] - a[0], b[1] - a[1])
  }
  return p
}

export function sampleHabitatRoute(waypoints: XZ[], distanceTraveled: number, lateralOffset = 0): RouteSample {
  const n = waypoints.length
  const lens: number[] = []
  let total = 0
  for (let i = 0; i < n; i++) {
    const a = waypoints[i]
    const b = waypoints[(i + 1) % n]
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    lens.push(L)
    total += L
  }
  let d = ((distanceTraveled % total) + total) % total
  let i = 0
  while (d > lens[i]) {
    d -= lens[i]
    i = (i + 1) % n
  }
  const a = waypoints[i]
  const b = waypoints[(i + 1) % n]
  const c = waypoints[(i + 2) % n]
  const t = lens[i] > 1e-6 ? d / lens[i] : 0
  let tx = (b[0] - a[0]) / (lens[i] || 1)
  let tz = (b[1] - a[1]) / (lens[i] || 1)
  let x = a[0] + (b[0] - a[0]) * t
  let z = a[1] + (b[1] - a[1]) * t
  // cornerBlend: over the last 20 % ease the tangent (and position) toward the next segment
  if (t > 0.8) {
    const k = (t - 0.8) / 0.2
    const s = k * k * (3 - 2 * k)
    const Ln = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1
    const nx = (c[0] - b[0]) / Ln
    const nz = (c[1] - b[1]) / Ln
    tx = tx * (1 - s * 0.5) + nx * s * 0.5
    tz = tz * (1 - s * 0.5) + nz * s * 0.5
    const cut = Math.min(lens[i], Ln) * 0.2 * s * 0.5
    x += nx * cut * 0.5 - ((b[0] - a[0]) / (lens[i] || 1)) * cut * 0.5
    z += nz * cut * 0.5 - ((b[1] - a[1]) / (lens[i] || 1)) * cut * 0.5
    const L = Math.hypot(tx, tz) || 1
    tx /= L
    tz /= L
  }
  // lateral offset to the right of travel (+X east / +Z south frame): right = (-tz, tx)
  x += -tz * lateralOffset
  z += tx * lateralOffset
  return { x, z, tx, tz, heading: Math.atan2(tx, tz) }
}
