/**
 * Deterministic persona itineraries over the road graph (pure TS; used by AgentAvatar3D + validators).
 */
import type { WorldModel } from './worldModel.ts'
import type { XZ } from './types.ts'
import type { RoadGraph } from './roadGraph.ts'
import type { PersonaDef } from './personas.ts'

export interface PersonaPlan {
  persona: PersonaDef
  points: XZ[]
  cum: number[]
  /** dwell windows: station along the loop where the persona pauses at a destination */
  stops: { station: number; place: string }[]
  dwellSec: number
  loopLength: number
  cycleSec: number
}

export type ExtraPlaces = Record<string, XZ>

export function destinationNode(world: WorldModel, graph: RoadGraph, placeId: string, extra: ExtraPlaces = {}): number {
  const drive = world.roads.find((r) => r.id === `drive_${placeId}`)
  if (drive) {
    // the driveway's building end (front door)
    let best = 0
    let bd = Infinity
    graph.nodes.forEach((n, i) => {
      if (graph.nodeRoad[i] !== drive.id) return
      const d = Math.hypot(n[0] - drive.points[0][0], n[1] - drive.points[0][1])
      if (d < bd) {
        bd = d
        best = i
      }
    })
    return best
  }
  const pad = world.pads.find((p) => p.id === placeId)
  if (pad) return graph.nearestNode(pad.x, pad.z)
  const p = extra[placeId]
  if (p) return graph.nearestNode(p[0], p[1])
  throw new Error(`unknown destination ${placeId}`)
}

export function buildPersonaPlan(world: WorldModel, graph: RoadGraph, persona: PersonaDef, extra: ExtraPlaces = {}, dwellSec = 8): PersonaPlan {
  const pts: XZ[] = []
  const stops: { station: number; place: string }[] = []
  const it = persona.itinerary
  let cum = 0
  for (let i = 0; i < it.length; i++) {
    const a = destinationNode(world, graph, it[i], extra)
    const b = destinationNode(world, graph, it[(i + 1) % it.length], extra)
    const path = graph.shortestGraphPath(a, b)
    if (!path.length) throw new Error(`no path ${it[i]} -> ${it[(i + 1) % it.length]}`)
    if (i === 0) {
      pts.push(graph.nodes[path[0]])
      stops.push({ station: 0, place: it[0] })
    }
    for (let k = 1; k < path.length; k++) {
      const p = graph.nodes[path[k]]
      const q = pts[pts.length - 1]
      cum += Math.hypot(p[0] - q[0], p[1] - q[1])
      pts.push(p)
    }
    if (i < it.length - 1) stops.push({ station: cum, place: it[i + 1] })
  }
  const c = [0]
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const loopLength = c[c.length - 1]
  return { persona, points: pts, cum: c, stops, dwellSec, loopLength, cycleSec: loopLength / persona.speed_mps + stops.length * dwellSec }
}

export interface PersonaState {
  x: number
  z: number
  heading: number
  walking: boolean
  station: number
  nextPlace: string
  currentPlace: string | null
}

export function samplePersona(plan: PersonaPlan, t: number): PersonaState {
  const v = plan.persona.speed_mps
  let tc = (((t + plan.persona.phase_s) % plan.cycleSec) + plan.cycleSec) % plan.cycleSec
  let station = 0
  let walking = true
  let current: string | null = null
  let next = plan.stops[0].place
  for (let i = 0; i < plan.stops.length; i++) {
    // dwell at stop i
    if (tc < plan.dwellSec) {
      station = plan.stops[i].station
      walking = false
      current = plan.stops[i].place
      next = plan.stops[(i + 1) % plan.stops.length].place
      break
    }
    tc -= plan.dwellSec
    const legEnd = i + 1 < plan.stops.length ? plan.stops[i + 1].station : plan.loopLength
    const legLen = legEnd - plan.stops[i].station
    if (tc < legLen / v) {
      station = plan.stops[i].station + tc * v
      next = plan.stops[(i + 1) % plan.stops.length].place
      break
    }
    tc -= legLen / v
    station = legEnd
  }
  const c = plan.cum
  if (plan.points.length < 2) return { x: plan.points[0][0], z: plan.points[0][1], heading: 0, walking: false, station: 0, nextPlace: next, currentPlace: current }
  let k = 1
  while (k < c.length - 1 && c[k] < station) k++
  const a = plan.points[k - 1]
  const b = plan.points[k]
  const seg = Math.max(1e-6, c[k] - c[k - 1])
  const u = Math.min(1, Math.max(0, (station - c[k - 1]) / seg))
  return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, heading: Math.atan2(b[0] - a[0], b[1] - a[1]), walking, station, nextPlace: next, currentPlace: current }
}
