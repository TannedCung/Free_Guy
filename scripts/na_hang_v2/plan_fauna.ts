/**
 * Na Hang V2 — collective fauna planner (Phase 2.1 / 2.4).
 * Executes the REAL world core to place every flock / school / troop / herd / swarm in an authentic habitat
 * and writes frontend/src/world3d_v2/data/na_hang_v2_fauna.json (consumed by VillageBuildings.ts + validators).
 *
 * Usage: node scripts/na_hang_v2/plan_fauna.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createWorldModel } from '../../frontend/src/world3d_v2/core/worldModel.ts'
import type { BlueprintJson, LayoutJson, XZ } from '../../frontend/src/world3d_v2/core/types.ts'

const root = new URL('../../', import.meta.url)
const bp = JSON.parse(readFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_blueprint.json', root), 'utf8')) as BlueprintJson
const layout = JSON.parse(readFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_layout.json', root), 'utf8')) as LayoutJson
const world = createWorldModel(bp, layout)
const deg = (r: number) => (r * 180) / Math.PI

type Habitat = 'meadow' | 'forest_glade' | 'karst_crag' | 'deep_water' | 'shallows' | 'air' | 'structure'
const habitatOk: Record<Habitat, (x: number, z: number) => boolean> = {
  meadow: (x, z) => world.getWaterKind(x, z) === null && deg(world.getSlope(x, z)) < 12 && world.getRoadDistance(x, z) > 14 && world.getBuildingDistance(x, z) > 22,
  forest_glade: (x, z) => world.getWaterKind(x, z) === null && deg(world.getSlope(x, z)) < 20 && world.getRoadDistance(x, z) > 14 && world.getBuildingDistance(x, z) > 24,
  karst_crag: (x, z) => world.getWaterKind(x, z) === null && deg(world.getSlope(x, z)) > 18 && world.getRoadDistance(x, z) > 16 && world.getBuildingDistance(x, z) > 24,
  deep_water: (x, z) => {
    const w = world.getWaterHeight(x, z)
    return w !== null && w - world.getTerrainHeight(x, z) > 1.6 && world.getRoadDistance(x, z) > 12
  },
  shallows: (x, z) => {
    const w = world.getWaterHeight(x, z)
    return w !== null && w - world.getTerrainHeight(x, z) > 0.12 && w - world.getTerrainHeight(x, z) < 1.4
  },
  air: () => true,
  structure: () => true,
}

function loop(cx: number, cz: number, r: number, n: number, seed: number, aspect = 1): XZ[] {
  const pts: XZ[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + seed
    const j = 1 + 0.12 * Math.sin(seed * 7 + i * 2.3)
    pts.push([+(cx + Math.cos(a) * r * j * aspect).toFixed(2), +(cz + Math.sin(a) * r * j).toFixed(2)])
  }
  return pts
}
function routeOk(route: XZ[], h: Habitat): boolean {
  for (let i = 0; i < route.length; i++) {
    const a = route[i]
    const b = route[(i + 1) % route.length]
    for (let t = 0; t <= 1; t += 0.25) if (!habitatOk[h](a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false
  }
  return true
}
function perimeter(route: XZ[]) {
  let p = 0
  for (let i = 0; i < route.length; i++) {
    const a = route[i]
    const b = route[(i + 1) % route.length]
    p += Math.hypot(b[0] - a[0], b[1] - a[1])
  }
  return p
}
/** Find a route near (cx, cz) whose whole circuit lies in the habitat (spiral search, shrinking radius). */
function fitRoute(cx: number, cz: number, h: Habitat, r0: number, n = 6, aspect = 1): { route: XZ[]; center: XZ } {
  for (const r of [r0, r0 * 0.85, r0 * 0.72])
    for (let ring = 0; ring <= 6; ring++)
      for (let k = 0; k < Math.max(1, ring * 6); k++) {
        const a = (k / Math.max(1, ring * 6)) * Math.PI * 2
        const x = cx + Math.cos(a) * ring * 8
        const z = cz + Math.sin(a) * ring * 8
        const route = loop(x, z, r, n, (cx + cz) * 0.01, aspect)
        if (routeOk(route, h)) return { route, center: [+x.toFixed(2), +z.toFixed(2)] }
      }
  throw new Error(`no ${h} route near (${cx}, ${cz})`)
}

/** Wading route: trace the 0.5 m depth contour along the bank (out-and-back foraging beat, ~20 m). */
const depthAt = (x: number, z: number) => {
  const w = world.getWaterHeight(x, z)
  return w === null ? -(world.getTerrainHeight(x, z) - (world.damUpstreamSignedDistance(x, z) > 0 ? world.RESERVOIR_WATER_Y : world.RIVER_WATER_Y)) : w - world.getTerrainHeight(x, z)
}
function snapToContour(x: number, z: number, target = 0.5): XZ | null {
  for (let it = 0; it < 30; it++) {
    const d = depthAt(x, z)
    const gx = (depthAt(x + 0.5, z) - depthAt(x - 0.5, z)) / 1
    const gz = (depthAt(x, z + 0.5) - depthAt(x, z - 0.5)) / 1
    const g2 = gx * gx + gz * gz
    if (g2 < 1e-6) return null
    const err = d - target
    if (Math.abs(err) < 0.05) return [x, z]
    const k = Math.max(-3, Math.min(3, err / g2))
    x -= gx * k
    z -= gz * k
  }
  return null
}
function shorelineRoute(cx: number, cz: number): XZ[] {
  let p = snapToContour(cx, cz)
  if (!p) throw new Error('no contour')
  const fwd: XZ[] = [p]
  let dir: [number, number] | null = null
  for (let k = 0; k < 4; k++) {
    const gx = depthAt(p[0] + 0.5, p[1]) - depthAt(p[0] - 0.5, p[1])
    const gz = depthAt(p[0], p[1] + 0.5) - depthAt(p[0], p[1] - 0.5)
    const L = Math.hypot(gx, gz) || 1
    let tx = -gz / L
    let tz = gx / L
    if (dir && tx * dir[0] + tz * dir[1] < 0) {
      tx = -tx
      tz = -tz
    }
    dir = [tx, tz]
    const q = snapToContour(p[0] + tx * 2.6, p[1] + tz * 2.6)
    if (!q) break
    fwd.push(q)
    p = q
  }
  if (fwd.length < 4) throw new Error('short contour')
  // out along the 0.55 m line, back along the 0.35 m line (closed loop ~2 x 10 m)
  const back = fwd.slice().reverse().map((q) => snapToContour(q[0], q[1], 0.35) ?? q)
  const route = [...fwd, ...back].map((q) => [+q[0].toFixed(2), +q[1].toFixed(2)] as XZ)
  for (let i = 0; i < route.length; i++) {
    const a = route[i]
    const b = route[(i + 1) % route.length]
    for (const t of [0, 0.5]) {
      const d = depthAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
      if (d < 0.08 || d > 1.5) throw new Error('leg leaves shallows')
    }
  }
  return route
}

interface Group {
  id: string
  species: string
  vi_name: string
  model: string
  behavior: 'herd' | 'troop' | 'flying_flock' | 'perching' | 'wading' | 'swimming_flock' | 'fish_school' | 'swarm'
  habitat: Habitat
  count: number
  speed: number
  route?: XZ[]
  center?: XZ
  radius?: [number, number]
  altitude?: number
  perches?: { x: number; z: number; y: number; on: string }[]
  hop?: number
}
const groups: Group[] = []
const herd = (id: string, species: string, vi: string, model: string, behavior: Group['behavior'], h: Habitat, cx: number, cz: number, count: number, speed: number, r = 8, hop = 0) => {
  const f = fitRoute(cx, cz, h, r)
  groups.push({ id, species, vi_name: vi, model, behavior, habitat: h, count, speed, route: f.route, center: f.center, hop })
}

// ---- terrestrial herds & troops (35–56 m habitat circuits) --------------------------------------
herd('buffalo_floodplain', 'water_buffalo', 'Trâu bản Tày', 'quaternius_water_buffalo', 'herd', 'meadow', -200, 240, 4, 3.3, 8)
herd('buffalo_terraces', 'water_buffalo', 'Trâu bản Tày', 'quaternius_water_buffalo', 'herd', 'meadow', -100, 330, 4, 3.2, 8)
herd('horse_riverbank', 'highland_horse', 'Ngựa bạch Tuyên Quang', 'na_hang_highland_horse', 'herd', 'meadow', -450, 200, 4, 6.2, 8.5)
herd('horse_east_meadow', 'highland_horse', 'Ngựa vùng cao', 'na_hang_highland_horse', 'herd', 'meadow', 70, 270, 4, 6.0, 8.5)
herd('deer_nw_forest', 'spotted_deer', 'Hươu sao', 'quaternius_spotted_deer', 'herd', 'forest_glade', -420, -310, 4, 5.0, 8, 0.22)
herd('deer_south_glade', 'spotted_deer', 'Hươu sao', 'quaternius_spotted_deer', 'herd', 'forest_glade', 150, 300, 4, 5.2, 8, 0.22)
herd('goat_se_karst', 'mountain_goat', 'Dê núi đá vôi', 'na_hang_mountain_goat', 'herd', 'karst_crag', 450, 300, 5, 4.2, 7.5, 0.26)
herd('goat_nw_cliffs', 'mountain_goat', 'Dê núi đá vôi', 'na_hang_mountain_goat', 'herd', 'karst_crag', -460, -210, 5, 4.2, 7.5, 0.26)
herd('monkey_se_massif', 'tonkin_snub_nosed_monkey', 'Voọc mũi hếch Na Hang', 'tonkin_snub_nosed_monkey', 'troop', 'karst_crag', 430, 450, 6, 4.6, 7, 0.42)
herd('monkey_nw_karst', 'tonkin_snub_nosed_monkey', 'Voọc mũi hếch Na Hang', 'tonkin_snub_nosed_monkey', 'troop', 'karst_crag', -520, -280, 6, 4.5, 7, 0.42)

// ---- water: duck flocks (14.5–18 m loops) and dual-ring fish schools (8.5–10.5 m) ----------------
for (const [id, cx, cz] of [['duck_reservoir_east', 270, -260], ['duck_cafe_bay', -280, -390], ['duck_intake_bay', 410, -80], ['duck_song_gam', -410, 30]] as [string, number, number][]) {
  const f = fitRoute(cx, cz, 'deep_water', 2.6, 6)
  groups.push({ id, species: 'lake_duck', vi_name: 'Vịt trời hồ Na Hang', model: 'na_hang_lake_duck', behavior: 'swimming_flock', habitat: 'deep_water', count: 7, speed: 0.9, route: f.route, center: f.center })
}
for (const [id, cx, cz] of [['fish_cafe_pier', -330, -440], ['fish_reservoir_mid', 130, -140], ['fish_spillway_approach', -200, -330], ['fish_river_west', -460, 80], ['fish_river_mid', -220, 60], ['fish_tailrace', -170, -50], ['fish_confluence', -350, 290], ['fish_river_outlet', -520, 290]] as [string, number, number][]) {
  const f = fitRoute(cx, cz, 'deep_water', 1.5, 6)
  groups.push({ id, species: 'song_gam_ca_lang', vi_name: 'Cá lăng, cá chiên sông Gâm', model: 'song_gam_ca_lang_fish', behavior: 'fish_school', habitat: 'deep_water', count: 6, speed: 0.55, route: f.route, center: f.center })
}
// ---- wading egret colonies on shoreline bands -------------------------------------------------
for (const [id, cx, cz] of [['egret_west_bank', -440, -20], ['egret_confluence', -280, 205], ['egret_reservoir_cove', -300, -412]] as [string, number, number][]) {
  let route: XZ[] | null = null
  for (let ring = 0; ring <= 5 && !route; ring++)
    for (let k = 0; k < Math.max(1, ring * 8) && !route; k++) {
      const a = (k / Math.max(1, ring * 8)) * Math.PI * 2
      try {
        route = shorelineRoute(cx + Math.cos(a) * ring * 10, cz + Math.sin(a) * ring * 10)
      } catch {
        route = null
      }
    }
  if (!route) throw new Error(`egret colony ${id}`)
  groups.push({ id, species: 'white_egret', vi_name: 'Cò trắng', model: 'na_hang_white_egret', behavior: 'wading', habitat: 'shallows', count: 5, speed: 0.6, route })
}
// ---- flying flocks (34–58 m elliptical / figure-8 orbits) ---------------------------------------
groups.push({ id: 'egret_flock_reservoir', species: 'flying_egret', vi_name: 'Đàn cò bay trên hồ', model: 'na_hang_flying_egret', behavior: 'flying_flock', habitat: 'air', count: 7, speed: 0.52, center: [150, -300], radius: [58, 42], altitude: world.RESERVOIR_WATER_Y + 26 })
groups.push({ id: 'egret_flock_valley', species: 'flying_egret', vi_name: 'Đàn cò bay thung lũng sông Gâm', model: 'na_hang_flying_egret', behavior: 'flying_flock', habitat: 'air', count: 7, speed: 0.6, center: [-350, 150], radius: [48, 34], altitude: 52 })
groups.push({ id: 'songbird_flock_village', species: 'forest_bird', vi_name: 'Đàn chim rừng trên bản', model: 'na_hang_forest_bird', behavior: 'flying_flock', habitat: 'air', count: 8, speed: 0.66, center: [-100, 430], radius: [40, 28], altitude: 52 })
groups.push({ id: 'songbird_flock_nw_forest', species: 'forest_bird', vi_name: 'Đàn chim rừng tây bắc', model: 'na_hang_forest_bird', behavior: 'flying_flock', habitat: 'air', count: 8, speed: 0.62, center: [-440, -300], radius: [36, 26], altitude: 120 })

// ---- perching birds on railings, verandas, ridge ends (local offsets mirror build_assets.py) ------
const perchesLocal: Record<string, [number, number, number][]> = {
  tay_stilt_house: [[-3.9, 3.95, 6.6], [3.9, 3.95, 6.6], [-3.1, 12.1, 0], [3.1, 12.1, 0]],
  homestay: [[-5.4, 3.95, 7.6], [5.4, 3.95, 7.6], [-4.4, 12.7, 0]],
  community_house: [[-4.8, 3.55, 7.6], [4.4, 12.1, 0]],
  market_hall: [[-6.1, 11.6, 0], [6.1, 11.6, 0]],
  bakery: [[-7.1, 9.6, 0], [3.4, 11.6, -1.8]],
  temple: [[0, 14.6, 0], [-9.8, 8.6, 8.3]],
  lakeview_cafe: [[-6, 1.85, 9.9], [-1, 1.85, 9.9], [4, 1.85, 9.9], [8, 1.85, 9.9]],
  visitor_center: [[-5, 12.6, 0], [13, 11.8, 8]],
}
const perches: { x: number; z: number; y: number; on: string }[] = []
for (const b of layout.buildings) {
  const pad = world.pads.find((p) => p.id === b.id)!
  for (const [lx, ly, lz] of perchesLocal[b.role] ?? []) {
    const x = b.x + lx * Math.cos(b.yaw) + lz * Math.sin(b.yaw)
    const z = b.z - lx * Math.sin(b.yaw) + lz * Math.cos(b.yaw)
    perches.push({ x: +x.toFixed(2), z: +z.toFixed(2), y: +(pad.padY + ly).toFixed(2), on: b.id })
  }
}
// dam parapet lamp posts as perches
const crest = world.damAxis.crestLine
for (const f of [0.2, 0.45, 0.7]) {
  const i = Math.floor(f * (crest.length - 1))
  const a = crest[i]
  const bb = crest[Math.min(crest.length - 1, i + 1)]
  perches.push({ x: +(a[0] + (bb[0] - a[0]) * 0.5).toFixed(2), z: +(a[1] + (bb[1] - a[1]) * 0.5).toFixed(2), y: +(world.DAM_CREST_Y + 1.1).toFixed(2), on: 'dam_parapet' })
}
groups.push({ id: 'perching_songbirds', species: 'forest_bird', vi_name: 'Chim bói cá & chào mào đậu', model: 'na_hang_forest_bird', behavior: 'perching', habitat: 'structure', count: perches.length, speed: 0, perches })

// ---- butterfly & dragonfly swarms over meadow flower patches (5.8 m circuits) --------------------
for (const [id, cx, cz] of [['butterflies_village_meadow', -160, 370], ['butterflies_terraces', -60, 380], ['butterflies_east_meadow', 40, 340], ['dragonflies_riverbank', -250, 280]] as [string, number, number][]) {
  const f = fitRoute(cx, cz, 'meadow', 5.8 / (2 * Math.PI) * 1.0 + 0.1, 6)
  groups.push({ id, species: id.startsWith('dragon') ? 'dragonfly' : 'butterfly', vi_name: id.startsWith('dragon') ? 'Chuồn chuồn' : 'Bướm rừng', model: 'instanced_swarm', behavior: 'swarm', habitat: 'meadow', count: 12, speed: 1.1, center: f.center, route: f.route })
}

const total = groups.reduce((a, g) => a + g.count, 0)
const species = new Set(groups.map((g) => g.species))
writeFileSync(new URL('frontend/src/world3d_v2/data/na_hang_v2_fauna.json', root), JSON.stringify({ version: 2, total_creatures: total, species: [...species], groups }, null, 1))
console.log(`fauna groups=${groups.length} creatures=${total} species=${species.size}`)
for (const g of groups) if (g.route) console.log(g.id.padEnd(28), g.behavior.padEnd(15), 'circuit', perimeter(g.route).toFixed(1), 'm')
