/**
 * Na Hang V2 — Phase 2.3 local signature planner. Places the 5-sample-synthesised signatures logically using
 * the REAL world core and writes frontend/src/world3d_v2/data/na_hang_v2_signatures.json.
 * Usage: node scripts/na_hang_v2/plan_signatures.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createWorldModel } from '../../frontend/src/world3d_v2/core/worldModel.ts'
import { closestOnPolyline, cumulativeLengths, pointAtStation } from '../../frontend/src/world3d_v2/core/mathUtils.ts'
import type { BlueprintJson, LayoutJson, XZ } from '../../frontend/src/world3d_v2/core/types.ts'

const root = new URL('../../', import.meta.url)
const bp = JSON.parse(readFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_blueprint.json', root), 'utf8')) as BlueprintJson
const layout = JSON.parse(readFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_layout.json', root), 'utf8')) as LayoutJson
const world = createWorldModel(bp, layout)
const deg = (r: number) => (r * 180) / Math.PI
const B = (role: string) => layout.buildings.find((b) => b.role === role)!
const curated = world.roads.filter((r) => r.cls !== 'driveway')
const roadDist = (x: number, z: number) => Math.min(...curated.map((r) => closestOnPolyline(x, z, r.points, r.cum).dist))

interface Sig {
  id: string
  pillar: string
  name: string
  kind: string
  x: number
  z: number
  y: number
  yaw: number
  rule: Record<string, unknown>
  extra?: Record<string, unknown>
}
const sigs: Sig[] = []

function searchNear(cx: number, cz: number, rMin: number, rMax: number, ok: (x: number, z: number) => boolean): XZ {
  for (let r = rMin; r <= rMax; r += 2)
    for (let a = 0; a < 48; a++) {
      const x = cx + Math.cos((a / 48) * Math.PI * 2) * r
      const z = cz + Math.sin((a / 48) * Math.PI * 2) * r
      if (ok(x, z)) return [+x.toFixed(2), +z.toFixed(2)]
    }
  throw new Error(`no site near ${cx},${cz}`)
}
const flatDry = (x: number, z: number, slopeMax: number, road: number, bldg: number) =>
  world.getWaterKind(x, z) === null && deg(world.getSlope(x, z)) < slopeMax && roadDist(x, z) >= road && world.getBuildingDistance(x, z) >= bldg

// 1. Cây Còn — festival field in the village meadow (pole 16.5 m, alone in an open field)
{
  const cc = B('community_house')
  const [x, z] = searchNear(cc.x - 30, cc.z - 70, 0, 60, (x, z) => flatDry(x, z, 8, 18, 26))
  sigs.push({ id: 'cay_con_long_tong', pillar: 'cultural_festival', name: 'Cây Còn – Lễ hội Lồng Tông', kind: 'cay_con', x, z, y: world.getTerrainHeight(x, z), yaw: 0, rule: { min_road: 15, min_building: 24 } })
}
// 2. Cá chép hóa rồng lantern float — parked on the market forecourt meadow
{
  const m = B('market_hall')
  const [x, z] = searchNear(m.x, m.z, 22, 40, (x, z) => flatDry(x, z, 9, 9, 10) && world.getSlope(x + 4, z) < 0.18 && world.getSlope(x - 4, z) < 0.18)
  const toRoad = closestOnPolyline(x, z, world.roads.find((r) => r.id === 'toe_road')!.points, world.roads.find((r) => r.id === 'toe_road')!.cum)
  sigs.push({ id: 'ca_chep_hoa_rong_float', pillar: 'cultural_festival', name: 'Đèn khổng lồ Cá chép hóa rồng – Lễ hội Thành Tuyên', kind: 'lantern_float', x, z, y: world.getTerrainHeight(x, z),
    yaw: Math.atan2(toRoad.cx - x, toRoad.cz - z) + Math.PI / 2, rule: { min_road: 8, max_building: 45 } })
}
// 3. Cổng Tam Quan — straddles the temple driveway, passage axis along the driveway
{
  const t = B('temple')
  const fx = t.x + Math.sin(t.yaw) * (t.footprint[1] / 2)
  const fz = t.z + Math.cos(t.yaw) * (t.footprint[1] / 2)
  const [ax, az] = t.access_road_xz
  const k = 0.55
  const x = fx + (ax - fx) * k
  const z = fz + (az - fz) * k
  sigs.push({ id: 'cong_tam_quan_mieu', pillar: 'sacred_architecture', name: 'Cổng Tam Quan Miếu Thần Sông Gâm', kind: 'tam_quan', x: +x.toFixed(2), z: +z.toFixed(2), y: world.getTerrainHeight(x, z),
    yaw: Math.atan2(ax - fx, az - fz), rule: { on_driveway_of: t.id, max_building: 40 } })
}
// 4. Cá lăng nướng + cơm lam grill stall — lakeside beside the café
{
  const c = B('lakeview_cafe')
  const [x, z] = searchNear(c.x, c.z, 20, 40, (x, z) => flatDry(x, z, 12, 8, 8) && world.getTerrainHeight(x, z) > world.RESERVOIR_WATER_Y + 1.2)
  sigs.push({ id: 'quan_ca_lang_nuong', pillar: 'culinary_craft', name: 'Quán cá lăng nướng sông Gâm & cơm lam', kind: 'grill_stall', x, z, y: world.getTerrainHeight(x, z), yaw: Math.atan2(c.x - x, c.z - z), rule: { min_road: 8, max_building: 40 } })
}
// 5. Cổng chào — straddles QL279 on a straight run west of the village (passage axis = road tangent)
{
  const ql = world.roads.find((r) => r.id === 'ql279')!
  let best = { s: 0, err: Infinity }
  for (let s = 40; s < ql.cum[ql.cum.length - 1] - 40; s += 4) {
    const p = pointAtStation(ql.points, ql.cum, s)
    if (p.x > -330 || p.x < -470) continue
    const a = pointAtStation(ql.points, ql.cum, s - 14)
    const b = pointAtStation(ql.points, ql.cum, s + 14)
    const err = Math.abs(a.tx * b.tx + a.tz * b.tz - 1)
    if (err < best.err) best = { s, err }
  }
  const p = pointAtStation(ql.points, ql.cum, best.s)
  sigs.push({ id: 'cong_chao_na_hang', pillar: 'transit_street_furniture', name: 'Cổng chào Na Hang – QL279', kind: 'cong_chao', x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: ql.profileY[Math.round((best.s / ql.sampleCum[ql.sampleCum.length - 1]) * (ql.samples.length - 1))],
    yaw: Math.atan2(p.tx, p.tz), rule: { on_road: 'ql279', tol: 1.0, yaw_along_road: true }, extra: { span_m: ql.width + 2.4, clearance_m: 5.2 } })
}
// 6. Cọn nước — 3 undershot bamboo waterwheels on the shallow bank (0.72 x half-width) beside the pasture
{
  const wheels: XZ[] = []
  for (let z = 180; z < 330 && wheels.length < 3; z += 3)
    for (let x = -330; x < -150 && wheels.length < 3; x += 3) {
      const d = world.riverDistance(x, z)
      if (world.getWaterKind(x, z) !== 'river' || d < 2.5 || d > 4.5) continue
      const depth = world.RIVER_WATER_Y - world.getTerrainHeight(x, z)
      if (depth < 1.0) continue
      // dry, flat bank 12 m along the axle direction (perpendicular to the streamlines) — aqueduct lands there
      const [fx0, fz0] = world.riverFlowAt(x, z)
      let ok = false
      for (const sgn of [1, -1]) {
        const bx = x + fz0 * sgn * 12
        const bz = z - fx0 * sgn * 12
        if (flatDry(bx, bz, 14, 12, 20) && world.riverDistance(x + fz0 * sgn * 6, z - fx0 * sgn * 6) < world.riverDistance(x, z)) ok = true
      }
      if (!ok) continue
      if (wheels.some(([wx, wz]) => Math.hypot(wx - x, wz - z) < 14)) continue
      wheels.push([x, z])
    }
  wheels.forEach(([x, z], i) => {
    const [fx, fz] = world.riverFlowAt(x, z)
    // wheel plane parallel to the streamlines: local X axis = -flow (local -X points downstream),
    // local +Z (axle) = left normal of the flow. If that normal points into the channel instead of onto the
    // bank, turn the wheel 180 deg (local +X downstream) and flip the spin sign so bottom paddles still
    // travel WITH the current (v_bottom = omega * R along local +X).
    let yaw = Math.atan2(fz, -fx)
    let spin = -1
    const zx = Math.sin(yaw)
    const zz = Math.cos(yaw)
    if (world.riverDistance(x + zx * 6, z + zz * 6) > world.riverDistance(x, z)) {
      yaw += Math.PI
      spin = 1
    }
    sigs.push({ id: `con_nuoc_tay_${i + 1}`, pillar: 'objects_decor', name: `Cọn nước Tày #${i + 1}`, kind: 'con_nuoc', x, z, y: world.RIVER_WATER_Y, yaw,
      rule: { in_river: true, min_road: 12 }, extra: { flow: [+fx.toFixed(3), +fz.toFixed(3)], radius_m: 3.4, spin } })
  })
}
// 7. Thác Mơ — 3-tier cascade on the front face of a single hill, plunging into river/reservoir water
{
  let best: { pts: XZ[]; drop: number; score: number } | null = null
  for (let z = -560; z <= 560; z += 8)
    for (let x = -560; x <= 560; x += 8) {
      if (world.getWaterKind(x, z) !== null || roadDist(x, z) < 30 || world.getBuildingDistance(x, z) < 40) continue
      if (deg(world.getSlope(x, z)) < 24) continue
      const top = world.getTerrainHeight(x, z)
      const pts: XZ[] = [[x, z]]
      let px = x
      let pz = z
      let reached = false
      for (let k = 0; k < 24; k++) {
        const gx = world.getTerrainHeight(px + 1, pz) - world.getTerrainHeight(px - 1, pz)
        const gz = world.getTerrainHeight(px, pz + 1) - world.getTerrainHeight(px, pz - 1)
        const L = Math.hypot(gx, gz) || 1
        px -= (gx / L) * 2.5
        pz -= (gz / L) * 2.5
        pts.push([+px.toFixed(2), +pz.toFixed(2)])
        if (world.getWaterKind(px, pz) !== null) {
          reached = true
          break
        }
      }
      if (!reached) continue
      const water = world.getWaterHeight(px, pz)!
      const drop = top - water
      const horiz = Math.hypot(px - x, pz - z)
      if (drop < 16 || drop > 40 || horiz > 55 || drop / horiz < 0.62) continue
      if (pts.some(([qx, qz]) => roadDist(qx, qz) < 25)) continue
      // never next to the spillway chute (two cascades side by side would read as one muddle)
      const spl = layout.spillway.centerline
      if (pts.some(([qx, qz]) => closestOnPolyline(qx, qz, spl).dist < 90)) continue
      // prefer cascades visible from the valley/village cameras, near the Sông Gâm flood plain
      const score = (drop / horiz) * 1.5 + drop / 40 - Math.hypot(x + 300, z - 120) / 900
      if (!best || score > best.score) best = { pts, drop, score }
    }
  if (!best) throw new Error('no Thác Mơ site')
  const [x, z] = best.pts[0]
  const end = best.pts[best.pts.length - 1]
  sigs.push({ id: 'thac_mo_ba_tang', pillar: 'environmental_landmark', name: 'Thác Mơ (Pác Ban) – thác 3 tầng', kind: 'thac_mo', x, z, y: world.getTerrainHeight(x, z), yaw: Math.atan2(end[0] - x, end[1] - z),
    rule: { min_road: 25 }, extra: { path: best.pts, drop_m: +best.drop.toFixed(1), tiers: 3 } })
}

writeFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_signatures.json', root), JSON.stringify({ version: 2, signatures: sigs }, null, 1))
for (const s of sigs) console.log(s.id.padEnd(26), s.kind.padEnd(14), `(${s.x.toFixed(1)}, ${s.z.toFixed(1)}) y=${s.y.toFixed(1)} yaw=${s.yaw.toFixed(2)}`, s.extra?.drop_m ?? '')
void cumulativeLengths
