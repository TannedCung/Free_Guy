/**
 * Node harness that executes the REAL V2 world core (frontend/src/world3d_v2/core) for validators.
 * Usage: node scripts/na_hang_v2/world_probe.ts <command> [out.json]
 *   stats            — timing + key numbers
 *   heightgrid <out> — dump LUT + water kinds + zones on a 241x241 grid for diagnostics
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createWorldModel, LUT_N } from '../../frontend/src/world3d_v2/core/worldModel.ts'
import { CAMERA_PRESETS } from '../../frontend/src/world3d_v2/core/cameraPresets.ts'
import { closestOnPolyline, pointAtStation } from '../../frontend/src/world3d_v2/core/mathUtils.ts'
import { ROAD_SURFACE_OFFSET } from '../../frontend/src/world3d_v2/core/worldModel.ts'
import { buildRoadGraph } from '../../frontend/src/world3d_v2/core/roadGraph.ts'
import { buildPersonaPlan, samplePersona } from '../../frontend/src/world3d_v2/core/personaRoutes.ts'
import { PERSONAS, LIVING_CREATURE_SCALE_BOOST } from '../../frontend/src/world3d_v2/core/personas.ts'
import type { BlueprintJson, LayoutJson } from '../../frontend/src/world3d_v2/core/types.ts'

const root = new URL('../../', import.meta.url)
const bp = JSON.parse(readFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_blueprint.json', root), 'utf8')) as BlueprintJson
const layout = JSON.parse(readFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_layout.json', root), 'utf8')) as LayoutJson

const t0 = performance.now()
const world = createWorldModel(bp, layout)
const buildMs = performance.now() - t0
const cmd = process.argv[2] ?? 'stats'

if (cmd === 'stats') {
  console.log(JSON.stringify({ buildMs: Math.round(buildMs), lutN: LUT_N, roads: world.roads.length, junctions: world.junctions, pads: world.pads.map((p) => [p.id, +p.padY.toFixed(2)]) }, null, 1))
} else if (cmd === 'heightgrid') {
  const n = 241
  const h: number[] = []
  const w: number[] = []
  const z: string[] = []
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = -600 + i * 5
      const zz = -600 + j * 5
      h.push(+world.getTerrainHeight(x, zz).toFixed(2))
      const k = world.getWaterKind(x, zz)
      w.push(k === 'reservoir' ? 1 : k === 'river' ? 2 : 0)
      z.push(world.surfaceZone(x, zz))
    }
  writeFileSync(process.argv[3], JSON.stringify({ n, step: 5, height: h, water: w, zone: z, roads: world.roads.map((r) => ({ id: r.id, cls: r.cls, points: r.points })) }))
  console.log('wrote', process.argv[3], 'buildMs', Math.round(buildMs))
} else if (cmd === 'query') {
  for (const a of process.argv.slice(3)) {
    const [x, z] = a.split(',').map(Number)
    console.log(`(${x},${z}) y=${world.getTerrainHeight(x, z).toFixed(1)} water=${world.getWaterKind(x, z)} wy=${world.getWaterHeight(x, z)} depth=${((world.getWaterHeight(x, z) ?? NaN) - world.getTerrainHeight(x, z)).toFixed(1)} slope=${((world.getSlope(x, z) * 180) / Math.PI).toFixed(0)}deg road=${world.getRoadDistance(x, z).toFixed(0)} bldg=${world.getBuildingDistance(x, z).toFixed(0)} zone=${world.surfaceZone(x, z)} divide=${world.damUpstreamSignedDistance(x, z).toFixed(0)}`)
  }
} else if (cmd === 'sites') {
  // habitat candidate search: every 10 m, test a 9 m-radius ring (route footprint) against species rules
  type Rule = (x: number, z: number) => boolean
  const deg = (r: number) => (r * 180) / Math.PI
  const dry = (x: number, z: number) => world.getWaterKind(x, z) === null
  const clear = (x: number, z: number, road: number, bldg: number) => world.getRoadDistance(x, z) > road && world.getBuildingDistance(x, z) > bldg
  const rules: Record<string, Rule> = {
    meadow_flat: (x, z) => dry(x, z) && deg(world.getSlope(x, z)) < 9 && clear(x, z, 16, 26) && world.damUpstreamSignedDistance(x, z) < 0,
    steep_crag: (x, z) => dry(x, z) && deg(world.getSlope(x, z)) > 26 && clear(x, z, 22, 30),
    forest_glade: (x, z) => dry(x, z) && deg(world.getSlope(x, z)) < 16 && world.coverClass(x, z) === 10 && clear(x, z, 18, 30),
    shallow: (x, z) => { const w = world.getWaterHeight(x, z); if (w === null) return false; const d = w - world.getTerrainHeight(x, z); return d > 0.15 && d < 1.2 },
    deep_open: (x, z) => { const w = world.getWaterHeight(x, z); if (w === null) return false; return w - world.getTerrainHeight(x, z) > 2.5 && world.getRoadDistance(x, z) > 20 },
  }
  const which = process.argv[3]
  const rule = rules[which]
  const out: [number, number][] = []
  for (let z = -560; z <= 560; z += 10)
    for (let x = -560; x <= 560; x += 10) {
      let ok = rule(x, z)
      for (let a = 0; ok && a < 6; a++) ok = rule(x + Math.cos((a * Math.PI) / 3) * 9, z + Math.sin((a * Math.PI) / 3) * 9)
      if (ok && out.every(([px, pz]) => Math.hypot(px - x, pz - z) > 60)) out.push([x, z])
    }
  console.log(which, JSON.stringify(out))
} else if (cmd === 'facts') {
  // terrain/hydrology facts for the Python placement validator
  const fauna = JSON.parse(readFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_fauna.json', root), 'utf8'))
  const point = (x: number, z: number) => ({
    x, z, y: +world.getTerrainHeight(x, z).toFixed(3), water: world.getWaterKind(x, z),
    depth: world.getWaterHeight(x, z) === null ? 0 : +((world.getWaterHeight(x, z) as number) - world.getTerrainHeight(x, z)).toFixed(3),
    slope_deg: +((world.getSlope(x, z) * 180) / Math.PI).toFixed(2),
    road_dist: +world.roads.filter((r) => r.cls !== 'driveway').reduce((m, r) => Math.min(m, closestOnPolyline(x, z, r.points, r.cum).dist), Infinity).toFixed(2),
    road_dist_all: +world.getRoadDistance(x, z).toFixed(2),
    building_dist: +world.getBuildingDistance(x, z).toFixed(2),
    divide: +world.damUpstreamSignedDistance(x, z).toFixed(2),
    cover: world.coverClass(x, z),
  })
  const buildings = [...layout.buildings, { ...layout.powerhouse, footprint: [layout.powerhouse.w, layout.powerhouse.d] }].map((b: any) => {
    const [w, d] = b.footprint
    const corners: any[] = []
    for (const fx of [-1, 0, 1]) for (const fz of [-1, 0, 1]) {
      const lx = (fx * w) / 2, lz = (fz * d) / 2
      corners.push(point(b.x + lx * Math.cos(b.yaw) + lz * Math.sin(b.yaw), b.z - lx * Math.sin(b.yaw) + lz * Math.cos(b.yaw)))
    }
    return { id: b.id, center: point(b.x, b.z), corners, padY: world.pads.find((p) => p.id === b.id)?.padY }
  })
  const faunaFacts = fauna.groups.map((g: any) => {
    const pts: any[] = []
    const r = g.route ?? []
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length]
      for (const t of [0, 0.5]) pts.push(point(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    }
    const perches = (g.perches ?? []).map((p: any) => ({ ...p, ground: +world.getTerrainHeight(p.x, p.z).toFixed(2), bdist: +world.getBuildingDistance(p.x, p.z).toFixed(2) }))
    const center = g.center ? point(g.center[0], g.center[1]) : null
    return { id: g.id, behavior: g.behavior, habitat: g.habitat, count: g.count, species: g.species, points: pts, perches, center, altitude: g.altitude ?? null, radius: g.radius ?? null }
  })
  const sigPath = new URL('frontend/src/world3d_v2/data/na_hang_v2_signatures.json', root)
  let signatures: any[] = []
  try {
    signatures = JSON.parse(readFileSync(sigPath, 'utf8')).signatures.map((s: any) => {
      const f: any = { id: s.id, water: world.getWaterKind(s.x, s.z) }
      if (s.kind === 'con_nuoc') {
        const bx = s.x + Math.sin(s.yaw) * 12, bz = s.z + Math.cos(s.yaw) * 12
        f.bank_dry = world.getWaterKind(bx, bz) === null
      }
      if (s.kind === 'thac_mo') {
        const ys = s.extra.path.map((p: number[]) => world.getTerrainHeight(p[0], p[1]))
        f.monotonic = ys.every((y: number, i: number) => i === 0 || y <= ys[i - 1] + 0.3)
        const e = s.extra.path[s.extra.path.length - 1]
        f.ends_in_water = world.getWaterKind(e[0], e[1]) !== null
      }
      return f
    })
  } catch { /* no signatures yet */ }
  const cams = CAMERA_PRESETS.map((c) => ({ id: c.id, cam_y: c.position[1], ground: Math.max(world.getTerrainHeight(c.position[0], c.position[2]), world.getWaterHeight(c.position[0], c.position[2]) ?? -999) }))
  const roads = world.roads.map((r) => ({ id: r.id, cls: r.cls, points: r.points, bridge_spans: r.bridgeSpans }))
  writeFileSync(process.argv[3], JSON.stringify({ buildings, fauna: faunaFacts, cams, roads, signatures, junctions: world.junctions, turnarounds: world.turnarounds,
    dam: { crest: world.damAxis.crestLine, crest_length: world.damAxis.crestLength },
    intake: point(layout.powerhouse.intake_xz[0], layout.powerhouse.intake_xz[1]),
    tailrace_end: point(layout.powerhouse.tailrace[2][0], layout.powerhouse.tailrace[2][1]),
    powerhouse_frame: world.damFrame(layout.powerhouse.x, layout.powerhouse.z) }))
  console.log('facts ->', process.argv[3])
} else if (cmd === 'elev') {
  const out: any = { ROAD_SURFACE_OFFSET, LIVING_CREATURE_SCALE_BOOST, sections: [], portals: [], junctions: [], turnarounds: [], boundary_ends: [], plinths: [], personas: [], persona_steps: [], crossings: [] }
  // #1 road cross-sections (curated roads, terrestrial stations only)
  const curated = world.roads.filter((r) => r.cls !== 'driveway')
  const totalLen = curated.reduce((a, r) => a + r.sampleCum[r.sampleCum.length - 1], 0)
  for (const r of world.roads) {
    const L = r.sampleCum[r.sampleCum.length - 1]
    const n = r.cls === 'driveway' ? 6 : Math.max(8, Math.round((230 * L) / totalLen))
    for (let i = 0; i < n; i++) {
      const st = 2 + ((L - 4) * (i + 0.5)) / n
      if (r.bridgeSpans.some((b) => st > b.from - 6 && st < b.to + 6)) continue
      // driveway throats are part of the access road's bench (validated as road); junction zones -> check #6
      if (r.cls === 'driveway' && (st < 4 || st > L - 8.5)) continue
      const p = pointAtStation(r.samples, r.sampleCum, st)
      if (world.junctions.some((j) => Math.hypot(j.x - p.x, j.z - p.z) < 15)) continue
      const fk = (st / L) * (r.samples.length - 1)
      const k0 = Math.min(r.samples.length - 2, Math.floor(fk))
      const profile = r.profileY[k0] + (r.profileY[k0 + 1] - r.profileY[k0]) * (fk - k0)
      const offs = [-r.width / 2, 0, r.width / 2]
      const terrain = offs.map((o) => world.getTerrainHeight(p.x - p.tz * o, p.z + p.tx * o))
      const walk = offs.map((o) => world.getWalkableSurfaceHeight(p.x - p.tz * o, p.z + p.tx * o))
      const water = offs.map((o) => world.getWaterKind(p.x - p.tz * o, p.z + p.tx * o))
      out.sections.push({ road: r.id, cls: r.cls, station: +st.toFixed(1), profile, terrain, walk, water })
    }
    for (const b of r.bridgeSpans) for (const st of [b.from, b.to]) {
      const p = pointAtStation(r.samples, r.sampleCum, st + (st === b.from ? -3 : 3))
      out.portals.push({ id: b.id, deckY: b.deckY, terrainAtPortal: world.getTerrainHeight(p.x, p.z) })
    }
  }
  // dam crest portals (crest road ends meet QL279 / abutment road at DAM_CREST_Y)
  for (const end of [world.damAxis.crestLine[0], world.damAxis.crestLine[world.damAxis.crestLine.length - 1]]) out.portals.push({ id: 'dam_crest_end', deckY: world.DAM_CREST_Y, terrainAtPortal: world.getTerrainHeight(end[0], end[1]) })
  for (const j of world.junctions) {
    const ys = j.roads.map((id) => { const r = world.roads.find((q) => q.id === id)!; const h = closestOnPolyline(j.x, j.z, r.samples, r.sampleCum); const L = r.sampleCum[r.sampleCum.length - 1]; return r.profileY[Math.round((h.station / L) * (r.samples.length - 1))] })
    out.junctions.push({ x: j.x, z: j.z, y: j.y, roadYs: ys, terrain: world.getTerrainHeight(j.x, j.z) })
  }
  for (const t of world.turnarounds) {
    const pts: number[] = []
    for (let a = 0; a < 12; a++) for (const rr of [0, 5, 9]) pts.push(world.getTerrainHeight(t.x + Math.cos(a) * rr, t.z + Math.sin(a) * rr))
    const L = Math.hypot(t.x - t.endX, t.z - t.endZ) || 1
    const past = [0, 4, 8, 12, 14].map((d) => world.getTerrainHeight(t.endX + ((t.x - t.endX) / L) * d, t.endZ + ((t.z - t.endZ) / L) * d))
    out.turnarounds.push({ road: t.roadId, y: t.y, plaza: pts, past })
  }
  for (const r of world.roads.filter((q) => q.cls !== 'driveway')) for (const e of [r.points[0], r.points[r.points.length - 1]]) {
    if (Math.abs(e[0]) >= 540 || Math.abs(e[1]) >= 540) out.boundary_ends.push({ road: r.id, x: e[0], z: e[1], actual: world.getTerrainHeight(e[0], e[1]), dem: world.getRawCarvedHeight(e[0], e[1]) })
  }
  // #8 secondary-vs-primary proximity away from junctions
  const prim = world.roads.filter((r) => r.cls === 'primary')
  for (const r of world.roads.filter((q) => q.cls === 'secondary')) for (const [x, z] of r.samples) for (const pr of prim) {
    const d = closestOnPolyline(x, z, pr.points, pr.cum).dist
    if (d < (pr.width + r.width) / 2 + 1) out.crossings.push({ road: r.id, x, z, nearJunction: world.junctions.some((j) => Math.hypot(j.x - x, j.z - z) < 20) })
  }
  // #3 plinths
  for (const b of [...layout.buildings, { ...layout.powerhouse, footprint: [layout.powerhouse.w, layout.powerhouse.d] }] as any[]) {
    const pad = world.pads.find((p) => p.id === b.id)!
    const [w, d] = b.footprint
    const hc: number[] = []
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const lx = (sx * w) / 2, lz = (sz * d) / 2; hc.push(world.getTerrainHeight(b.x + lx * Math.cos(b.yaw) + lz * Math.sin(b.yaw), b.z - lx * Math.sin(b.yaw) + lz * Math.cos(b.yaw))) }
    const minC = Math.min(...hc), maxC = Math.max(...hc)
    const depth = Math.max(4.5, maxC - minC + 3.5, pad.padY - minC + 3.5)
    out.plinths.push({ id: b.id, padY: pad.padY, minCorner: minC, maxCorner: maxC, plinthBottom: pad.padY - depth })
  }
  // #5 / #10 personas
  const sigs = JSON.parse(readFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_signatures.json', root), 'utf8')).signatures
  const extra: Record<string, [number, number]> = {}
  for (const sg of sigs) extra[sg.id] = [sg.x, sg.z]
  const graph = buildRoadGraph(world)
  for (const p of PERSONAS) {
    const plan = buildPersonaPlan(world, graph, p, extra)
    const spawn = samplePersona(plan, 0)
    out.personas.push({ id: p.persona_id, appearance: p.appearance, loop: plan.loopLength, spawn: { x: spawn.x, z: spawn.z, water: world.getWaterKind(spawn.x, spawn.z) } })
    for (let st = 0; st < plan.loopLength; st += 6) {
      let k = 1
      while (k < plan.cum.length - 1 && plan.cum[k] < st) k++
      const a = plan.points[k - 1], b2 = plan.points[k]
      const u = Math.min(1, (st - plan.cum[k - 1]) / Math.max(1e-6, plan.cum[k] - plan.cum[k - 1]))
      const x = a[0] + (b2[0] - a[0]) * u, z = a[1] + (b2[1] - a[1]) * u
      const bridge = world.isOnBridge(x, z)
      const info = world.getRoadInfo(x, z)
      out.persona_steps.push({ p: p.persona_id, water: bridge ? null : world.getWaterKind(x, z), walk: world.getWalkableSurfaceHeight(x, z), terrain: world.getTerrainHeight(x, z), bridge: !!bridge, roadDist: info.dist, roadHalfW: info.road ? info.road.width / 2 : 0 })
    }
  }
  writeFileSync(process.argv[3], JSON.stringify(out))
  console.log('elev ->', process.argv[3], 'sections', out.sections.length, 'steps', out.persona_steps.length)
} else {
  console.error('unknown command', cmd)
  process.exit(2)
}
