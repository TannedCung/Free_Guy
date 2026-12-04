/**
 * Road graph + Dijkstra shortest paths (pure TS). Personas route along QL279, the dam crest, the berm road,
 * the spillway bridge and the driveways instead of straight Euclidean lines.
 */
import type { WorldModel, GradedRoad } from './worldModel.ts'
import type { XZ } from './types.ts'

export interface RoadGraph {
  nodes: XZ[]
  adj: { to: number; w: number }[][]
  nodeRoad: string[]
  nearestNode(x: number, z: number): number
  shortestGraphPath(a: number, b: number): number[]
}

export function buildRoadGraph(world: WorldModel): RoadGraph {
  const nodes: XZ[] = []
  const nodeRoad: string[] = []
  const adj: { to: number; w: number }[][] = []
  const roadNodes = new Map<string, number[]>()
  const STEP = 6
  const addNode = (p: XZ, road: string) => {
    nodes.push(p)
    nodeRoad.push(road)
    adj.push([])
    return nodes.length - 1
  }
  const link = (a: number, b: number) => {
    const w = Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1])
    adj[a].push({ to: b, w })
    adj[b].push({ to: a, w })
  }
  const sampleRoad = (r: GradedRoad) => {
    const ids: number[] = []
    const total = r.sampleCum[r.sampleCum.length - 1]
    const n = Math.max(1, Math.round(total / STEP))
    let k = 0
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * total
      while (k < r.sampleCum.length - 2 && r.sampleCum[k + 1] < s) k++
      const t = (s - r.sampleCum[k]) / Math.max(1e-6, r.sampleCum[k + 1] - r.sampleCum[k])
      const a = r.samples[k]
      const b = r.samples[Math.min(k + 1, r.samples.length - 1)]
      ids.push(addNode([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], r.id))
      if (i > 0) link(ids[i - 1], ids[i])
    }
    roadNodes.set(r.id, ids)
  }
  for (const r of world.roads) sampleRoad(r)
  // stitch every road END to the nearest node of any other road within 6 m (junctions, driveway mouths)
  for (const r of world.roads) {
    const ids = roadNodes.get(r.id)!
    for (const end of [ids[0], ids[ids.length - 1]]) {
      let best = -1
      let bd = 6
      for (let i = 0; i < nodes.length; i++) {
        if (nodeRoad[i] === r.id) continue
        const d = Math.hypot(nodes[i][0] - nodes[end][0], nodes[i][1] - nodes[end][1])
        if (d < bd) {
          bd = d
          best = i
        }
      }
      if (best >= 0) link(end, best)
    }
  }
  const nearestNode = (x: number, z: number) => {
    let best = 0
    let bd = Infinity
    for (let i = 0; i < nodes.length; i++) {
      const d = (nodes[i][0] - x) ** 2 + (nodes[i][1] - z) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    }
    return best
  }
  const shortestGraphPath = (a: number, b: number): number[] => {
    const dist = new Float64Array(nodes.length).fill(Infinity)
    const prev = new Int32Array(nodes.length).fill(-1)
    const done = new Uint8Array(nodes.length)
    dist[a] = 0
    for (;;) {
      let u = -1
      let ud = Infinity
      for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < ud) {
        ud = dist[i]
        u = i
      }
      if (u < 0 || u === b) break
      done[u] = 1
      for (const e of adj[u]) {
        const nd = dist[u] + e.w
        if (nd < dist[e.to]) {
          dist[e.to] = nd
          prev[e.to] = u
        }
      }
    }
    if (!isFinite(dist[b])) return []
    const path: number[] = []
    for (let v = b; v >= 0; v = prev[v]) path.push(v)
    return path.reverse()
  }
  return { nodes, adj, nodeRoad, nearestNode, shortestGraphPath }
}
