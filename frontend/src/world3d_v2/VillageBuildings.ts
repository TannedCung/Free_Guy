/**
 * Na Hang V2 — buildings, powerhouse, substation, marina, boats and the collective fauna system
 * (flocks, schools, troops, herds, swarms) with habitat-routed motion.
 */
import * as THREE from 'three'
import type { WorldModel } from './core/worldModel.ts'
import type { XZ } from './core/types.ts'
import { sampleHabitatRoute } from './core/habitat.ts'
import { mulberry32 } from './core/mathUtils.ts'
import faunaJson from './data/na_hang_v2_fauna.json'
import type { LoadedAssets } from './AssetLoader.ts'
import { softDotTexture, lampGlowMat } from './RiversAndRoads.ts'

/** +50 % visibility boost on every living creature (internal size hierarchy preserved). */
export const ANIMAL_SCALE_BOOST = 1.5

export const ROLE_TO_MODEL: Record<string, string> = {
  tay_stilt_house: 'tay_stilt_house',
  homestay: 'ban_tay_homestay',
  community_house: 'nha_van_hoa_community_house',
  market_hall: 'cho_phien_market_hall',
  bakery: 'tiem_banh_ngo_bakery',
  temple: 'mieu_than_song_gam_temple',
  lakeview_cafe: 'ca_phe_ho_na_hang_lakeview_cafe',
  visitor_center: 'nha_trung_bay_visitor_center',
  hydro_powerhouse: 'hydro_powerhouse',
}

export interface FaunaGroupJson {
  id: string
  species: string
  vi_name: string
  model: string
  behavior: 'herd' | 'troop' | 'flying_flock' | 'perching' | 'wading' | 'swimming_flock' | 'fish_school' | 'swarm'
  habitat: string
  count: number
  speed: number
  route?: XZ[]
  center?: XZ
  radius?: [number, number]
  altitude?: number
  perches?: { x: number; z: number; y: number; on: string }[]
  hop?: number
}
export const FAUNA = faunaJson as unknown as { total_creatures: number; species: string[]; groups: FaunaGroupJson[] }

export interface BuildingAnimationHandle {
  group: THREE.Group
  creatureCount: number
  speciesCount: number
  update(elapsedSec: number, windMultiplier: number, nightFactor: number, cameraPos: THREE.Vector3): void
}

const stoneMat = new THREE.MeshStandardMaterial({ color: '#a9a294', roughness: 0.92 })
const timberMat = new THREE.MeshStandardMaterial({ color: '#7a5434', roughness: 0.86 })
const steelMat = new THREE.MeshStandardMaterial({ color: '#8c98a3', roughness: 0.74, metalness: 0.08 })
const fenceMat = new THREE.MeshStandardMaterial({ color: '#c9ccc7', roughness: 0.8 })
const transformerMat = new THREE.MeshStandardMaterial({ color: '#6f8a6a', roughness: 0.8, metalness: 0.06 })

function normalizedClone(template: THREE.Object3D, targetHeight: number | null): THREE.Object3D {
  const c = template.clone(true)
  if (targetHeight) {
    const b = new THREE.Box3().setFromObject(template)
    const h = b.max.y - b.min.y
    if (h > 1e-3) c.scale.setScalar(targetHeight / h)
  }
  return c
}

function wingsOf(obj: THREE.Object3D): { left: THREE.Object3D[]; right: THREE.Object3D[] } {
  const left: THREE.Object3D[] = []
  const right: THREE.Object3D[] = []
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const name = (Array.isArray(m.material) ? m.material[0] : m.material)?.name ?? ''
    if (name.includes('bird_wing_left')) left.push(m)
    else if (name.includes('bird_wing_right')) right.push(m)
  })
  return { left, right }
}

export function createVillageBuildings(world: WorldModel, assets: LoadedAssets): BuildingAnimationHandle {
  const group = new THREE.Group()
  group.name = 'NaHangV2Village'
  const updaters: ((t: number, wind: number, night: number, cam: THREE.Vector3) => void)[] = []

  // ------------------------------------------------------------------ buildings + powerhouse
  const placeModel = (id: string, role: string, x: number, z: number, yaw: number, footprint: [number, number]) => {
    const tpl = assets.models.get(ROLE_TO_MODEL[role])
    if (!tpl) return
    const pad = world.pads.find((p) => p.id === id)!
    const obj = tpl.clone(true)
    obj.position.set(x, pad.padY, z)
    obj.rotation.y = yaw
    obj.name = `Building_${id}`
    obj.userData.landmarkId = id
    group.add(obj)
    // slope-safe plinth: sample the 4 footprint corners (hCorners) and extend masonry below the lowest
    const [w, d] = footprint
    const hCorners: number[] = []
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const lx = (sx * w) / 2
        const lz = (sz * d) / 2
        hCorners.push(world.getTerrainHeight(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)))
      }
    const minC = Math.min(...hCorners)
    const maxC = Math.max(...hCorners)
    const depth = Math.max(4.5, maxC - minC + 3.5, pad.padY - minC + 3.5)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, depth, d + 1.2), stoneMat)
    plinth.position.set(x, pad.padY - depth / 2 - 0.02, z)
    plinth.rotation.y = yaw
    plinth.receiveShadow = true
    plinth.matrixAutoUpdate = false
    plinth.updateMatrix()
    plinth.name = `Plinth_${id}`
    group.add(plinth)
  }
  for (const b of world.layout.buildings) placeModel(b.id, b.role, b.x, b.z, b.yaw, b.footprint)
  const ph = world.layout.powerhouse
  placeModel(ph.id, 'hydro_powerhouse', ph.x, ph.z, ph.yaw, [ph.w, ph.d])

  // ------------------------------------------------------------------ 220/110 kV substation (OSM polygon)
  {
    const poly = world.layout.substation.polygon
    const sub = new THREE.Group()
    sub.name = 'Substation220kV'
    for (let i = 0; i < poly.length - 1; i++) {
      const [ax, az] = poly[i]
      const [bx, bz] = poly[i + 1]
      const L = Math.hypot(bx - ax, bz - az)
      const n = Math.ceil(L / 4)
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n
        const z = az + ((bz - az) * k) / n
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.4, 0.15), fenceMat)
        post.position.set(x, world.getTerrainHeight(x, z) + 1.2, z)
        sub.add(post)
      }
    }
    const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length
    const cz = poly.reduce((a, p) => a + p[1], 0) / poly.length
    for (let gx = -2; gx <= 2; gx++)
      for (const gz of [-1, 1]) {
        const x = cx + gx * 26
        const z = cz + gz * 18
        const y = world.getTerrainHeight(x, z)
        for (const sx of [-4, 4]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 14, 0.5), steelMat)
          leg.position.set(x + sx, y + 7, z)
          sub.add(leg)
        }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(9, 0.6, 0.6), steelMat)
        beam.position.set(x, y + 13.6, z)
        sub.add(beam)
        const tr = new THREE.Mesh(new THREE.BoxGeometry(4, 3.4, 3), transformerMat)
        tr.position.set(x, y + 1.7, z + gz * -6)
        sub.add(tr)
      }
    group.add(sub)
  }

  // ------------------------------------------------------------------ marina pier + boats (café cove)
  const cafe = world.layout.buildings.find((b) => b.role === 'lakeview_cafe')
  const boatTpl = assets.models.get('na_hang_tourist_boat')
  if (cafe && boatTpl) {
    // find the direction from the café toward the nearest deep water
    let best: { x: number; z: number; d: number; a: number } | null = null
    for (let a = 0; a < 64; a++) {
      const ang = (a / 64) * Math.PI * 2
      for (let r = 10; r < 90; r += 2) {
        const x = cafe.x + Math.cos(ang) * r
        const z = cafe.z + Math.sin(ang) * r
        if (world.getWaterKind(x, z) === 'reservoir') {
          // the pier head must reach open water (>= 2 m deep 20–30 m out), not a shallow inlet
          const deep = (k: number) => {
            const qx = cafe.x + Math.cos(ang) * (r + k)
            const qz = cafe.z + Math.sin(ang) * (r + k)
            return world.getWaterKind(qx, qz) === 'reservoir' && world.RESERVOIR_WATER_Y - world.getTerrainHeight(qx, qz) > 2
          }
          if (deep(20) && deep(30) && (!best || r < best.d)) best = { x, z, d: r, a: ang }
          break
        }
      }
    }
    if (best) {
      const dirx = Math.cos(best.a)
      const dirz = Math.sin(best.a)
      const deckY = world.RESERVOIR_WATER_Y + 1.95
      const startR = best.d - 8 // onshore approach ramp grounded above the waterline
      const len = 34
      const pier = new THREE.Group()
      pier.name = 'BenThuyenMarinaPier'
      pier.userData.landmarkId = 'ben_thuyen_ho_na_hang'
      const sx0 = cafe.x + dirx * startR
      const sz0 = cafe.z + dirz * startR
      const yaw = Math.atan2(dirx, dirz)
      const ground = world.getTerrainHeight(sx0, sz0)
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.4, 10), timberMat)
      ramp.position.set(sx0 - dirx * 3, (ground + deckY) / 2 + 0.2, sz0 - dirz * 3)
      ramp.rotation.set(-Math.atan2(deckY - ground, 10) * Math.cos(0), yaw, 0, 'YXZ')
      pier.add(ramp)
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, len), timberMat)
      deck.position.set(sx0 + dirx * (len / 2 + 2), deckY, sz0 + dirz * (len / 2 + 2))
      deck.rotation.y = yaw
      deck.castShadow = deck.receiveShadow = true
      pier.add(deck)
      for (let k = 0; k <= len; k += 4) {
        for (const side of [-1.5, 1.5]) {
          const px = sx0 + dirx * (k + 2) + dirz * side
          const pz = sz0 + dirz * (k + 2) - dirx * side
          const bed = world.getTerrainHeight(px, pz)
          const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, deckY - bed + 1.2, 8), timberMat)
          pile.position.set(px, (deckY + bed) / 2 + 0.4, pz)
          pier.add(pile)
          if (k % 8 === 0) {
            const lan = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lampGlowMat)
            lan.position.set(px, deckY + 1.4, pz)
            pier.add(lan)
          }
        }
      }
      group.add(pier)
      // moored boats alongside + two cruising boats on the reservoir
      for (const [k, side] of [[12, 1], [24, -1], [30, 1]] as [number, number][]) {
        const b = boatTpl.clone(true)
        const px = sx0 + dirx * k + dirz * side * 3.6
        const pz = sz0 + dirz * k - dirx * side * 3.6
        b.position.set(px, world.RESERVOIR_WATER_Y - 0.15, pz)
        b.rotation.y = yaw
        group.add(b)
        const phase = k * 0.7
        updaters.push((t, wind) => {
          b.position.y = world.RESERVOIR_WATER_Y - 0.15 + Math.sin(t * 1.3 + phase) * 0.08 * wind
          b.rotation.z = Math.sin(t * 0.9 + phase) * 0.025 * wind
        })
      }
      for (const [cx, cz, r, sp] of [[180, -280, 70, 0.05], [-120, -330, 45, -0.07]] as [number, number, number, number][]) {
        const b = boatTpl.clone(true)
        group.add(b)
        updaters.push((t, wind) => {
          const a = t * sp
          const x = cx + Math.cos(a) * r
          const z = cz + Math.sin(a) * r * 0.6
          b.position.set(x, world.RESERVOIR_WATER_Y - 0.15 + Math.sin(t * 1.5) * 0.06 * wind, z)
          b.rotation.y = Math.atan2(-Math.sin(a) * r * Math.sign(sp), Math.cos(a) * r * 0.6 * Math.sign(sp))
        })
      }
    }
  }

  // ------------------------------------------------------------------ fauna
  const manifest = assets.manifest
  const targetH = (model: string) => manifest.models[model]?.target_height_m ?? manifest.cc0[model]?.target_height_m ?? null
  let creatureCount = 0
  const species = new Set<string>()
  const rnd = mulberry32(2026)
  const faunaGroup = new THREE.Group()
  faunaGroup.name = 'NaHangV2Fauna'
  group.add(faunaGroup)

  // butterfly / dragonfly sprite geometry (two crossed wing quads)
  const butterflyColors = ['#ffcf3f', '#ff8fb1', '#7fd3ff', '#ffffff', '#b6f06a']

  for (const g of FAUNA.groups) {
    species.add(g.species)
    const gGroup = new THREE.Group()
    gGroup.name = `Fauna_${g.id}`
    gGroup.userData.landmarkId = g.id
    faunaGroup.add(gGroup)
    if (g.behavior === 'swarm') {
      const n = g.count
      const geo = new THREE.PlaneGeometry(0.34, 0.22)
      const mat = new THREE.MeshBasicMaterial({ color: g.species === 'dragonfly' ? '#5fd0e8' : butterflyColors[Math.floor(rnd() * butterflyColors.length)], side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
      const inst = new THREE.InstancedMesh(geo, mat, n)
      inst.name = `NaHangButterflySwarm_${g.id}`
      gGroup.add(inst)
      creatureCount += n
      const dummy = new THREE.Object3D()
      const phases = Array.from({ length: n }, () => rnd() * Math.PI * 2)
      const [cx, cz] = g.center!
      const baseY = world.getTerrainHeight(cx, cz)
      updaters.push((t, _w, _n, cam) => {
        const distSq = (cam.x - cx) ** 2 + (cam.z - cz) ** 2
        if (distSq > 320 * 320) return // sub-pixel: skip
        for (let i = 0; i < n; i++) {
          const p = phases[i]
          const s = sampleHabitatRoute(g.route!, t * g.speed + p * 1.3, Math.sin(t * 1.7 + p) * 0.8)
          dummy.position.set(s.x, baseY + 0.9 + Math.sin(t * 2.3 + p) * 0.6 + (i % 3) * 0.35, s.z)
          dummy.rotation.set(0, s.heading, Math.sin(t * 22 + p) * 0.9)
          dummy.scale.setScalar(ANIMAL_SCALE_BOOST)
          dummy.updateMatrix()
          inst.setMatrixAt(i, dummy.matrix)
        }
        inst.instanceMatrix.needsUpdate = true
      })
      continue
    }
    const tpl = assets.models.get(g.model)
    if (!tpl) continue
    const th = targetH(g.model)
    const members: { obj: THREE.Object3D; wings: ReturnType<typeof wingsOf>; phase: number; along: number; lateral: number; dy: number }[] = []
    for (let i = 0; i < g.count; i++) {
      const obj = normalizedClone(tpl, th)
      obj.scale.multiplyScalar(ANIMAL_SCALE_BOOST * (0.9 + rnd() * 0.2))
      gGroup.add(obj)
      // V-formation slots for flocks; staggered spacing for herds/schools
      const row = Math.ceil(i / 2)
      const side = i === 0 ? 0 : i % 2 === 0 ? 1 : -1
      members.push({ obj, wings: wingsOf(obj), phase: rnd() * Math.PI * 2, along: -row * 2.4, lateral: side * row * 1.9, dy: (rnd() - 0.5) * 1.2 })
      creatureCount++
    }
    const route = g.route
    switch (g.behavior) {
      case 'herd':
      case 'troop': {
        const gaitFreq = g.species === 'highland_horse' ? 7.5 : g.species === 'spotted_deer' ? 6.2 : g.species === 'tonkin_snub_nosed_monkey' ? 5.4 : 4.4
        updaters.push((t) => {
          members.forEach((m, i) => {
            const s = sampleHabitatRoute(route!, t * g.speed - i * 3.1, ((i % 3) - 1) * 1.4)
            const hop = Math.abs(Math.sin(t * gaitFreq + m.phase)) * (g.hop ?? 0.04)
            m.obj.position.set(s.x, world.getTerrainHeight(s.x, s.z) + hop, s.z)
            m.obj.rotation.y = s.heading
          })
        })
        break
      }
      case 'flying_flock': {
        const [cx, cz] = g.center!
        const [rx, rz] = g.radius!
        const figure8 = g.id.includes('valley') || g.id.includes('nw')
        updaters.push((t) => {
          const th0 = t * g.speed
          const lx = cx + Math.sin(th0) * rx
          const lz = cz + (figure8 ? Math.sin(th0 * 2) * 0.5 : Math.cos(th0)) * rz
          const vx = Math.cos(th0) * rx
          const vz = (figure8 ? Math.cos(th0 * 2) : -Math.sin(th0)) * rz
          const L = Math.hypot(vx, vz) || 1
          const fx = vx / L
          const fz = vz / L
          const heading = Math.atan2(fx, fz)
          const bank = Math.sin(th0) * 0.18
          members.forEach((m) => {
            const x = lx + fx * m.along - fz * m.lateral
            const z = lz + fz * m.along + fx * m.lateral
            const ground = world.getTerrainHeight(x, z)
            const y = Math.max(g.altitude! + Math.sin(t * 0.7 + m.phase) * 3 + m.dy, ground + 18)
            m.obj.position.set(x, y, z)
            m.obj.rotation.set(0, heading, bank)
            const flap = Math.sin(t * 10.5 + m.phase) * 0.46
            for (const w of m.wings.left) w.rotation.z = flap
            for (const w of m.wings.right) w.rotation.z = -flap
          })
        })
        break
      }
      case 'perching': {
        const perches = g.perches!
        members.forEach((m, i) => {
          const p = perches[i % perches.length]
          m.obj.position.set(p.x, p.y, p.z)
        })
        updaters.push((t) => {
          members.forEach((m, i) => {
            const p = perches[i % perches.length]
            const cycle = 9.0 + (i % 4)
            const local = (t + m.phase * 2) % cycle
            const flying = local > cycle - 2.2
            const scan = Math.sin(t * 0.9 + m.phase) * 0.32
            if (flying) {
              // perch-to-perch shuttle: 9.5 m out-and-back arc, 2.4 m parabolic apex, rapid 18 rad/s flapping
              const u = (local - (cycle - 2.2)) / 2.2
              const out = Math.sin(u * Math.PI) * 9.5
              const dirA = m.phase
              m.obj.position.set(p.x + Math.cos(dirA) * out, p.y + Math.sin(u * Math.PI) * 2.4, p.z + Math.sin(dirA) * out)
              m.obj.rotation.set(0, Math.atan2(Math.cos(dirA), Math.sin(dirA)) + (u > 0.5 ? Math.PI : 0), 0)
              const flap = Math.sin(t * 18) * 0.7
              for (const w of m.wings.left) {
                w.rotation.z = flap
                w.scale.x = 1
              }
              for (const w of m.wings.right) {
                w.rotation.z = -flap
                w.scale.x = 1
              }
            } else {
              m.obj.position.set(p.x, p.y + (Math.floor(local * 1.5) % 7 === 0 ? 0.08 : 0), p.z)
              m.obj.rotation.set(Math.sin(t * 6 + m.phase) * 0.12, m.phase + scan, 0)
              for (const w of m.wings.left) {
                w.rotation.z = 0.15
                w.scale.x = 0.35
              }
              for (const w of m.wings.right) {
                w.rotation.z = -0.15
                w.scale.x = 0.35
              }
            }
          })
        })
        break
      }
      case 'wading': {
        updaters.push((t) => {
          members.forEach((m, i) => {
            const s = sampleHabitatRoute(route!, t * g.speed + i * 4.2, ((i % 2) - 0.5) * 1.2)
            const ground = world.getTerrainHeight(s.x, s.z)
            m.obj.position.set(s.x, ground + Math.abs(Math.sin(t * 3.2 + m.phase)) * 0.05, s.z)
            m.obj.rotation.set(Math.sin(t * 3.2 + m.phase) * 0.06, s.heading, 0)
          })
        })
        break
      }
      case 'swimming_flock': {
        updaters.push((t, wind) => {
          members.forEach((m, i) => {
            const s = sampleHabitatRoute(route!, t * g.speed + m.along * 0.9, m.lateral * 0.5 + (i === 0 ? 0 : 0))
            const wy = world.getWaterHeight(s.x, s.z) ?? world.RESERVOIR_WATER_Y
            m.obj.position.set(s.x, wy - 0.06 + Math.sin(t * 2 + m.phase) * 0.04 * wind, s.z)
            m.obj.rotation.y = s.heading
          })
        })
        break
      }
      case 'fish_school': {
        const [cx, cz] = g.center!
        updaters.push((t, _w, _n, cam) => {
          const distSq = (cam.x - cx) ** 2 + (cam.z - cz) ** 2
          if (distSq > 360 * 360) return
          members.forEach((m, i) => {
            const ring = i % 2 === 0 ? 0.6 : -0.9 // dual concentric rings
            const s = sampleHabitatRoute(route!, t * g.speed * (ring > 0 ? 1.15 : 1) + i * 1.4, ring)
            const wy = world.getWaterHeight(s.x, s.z) ?? world.RIVER_WATER_Y
            const bed = world.getTerrainHeight(s.x, s.z)
            m.obj.position.set(s.x, Math.max(bed + 0.3, wy - 0.7 + Math.sin(t * 1.4 + m.phase) * 0.15), s.z)
            m.obj.rotation.set(0, s.heading + Math.sin(t * 6 + m.phase) * 0.12, 0)
          })
        })
        break
      }
    }
  }

  // nocturnal emissive ramp for every window/lantern material
  const glowMats: THREE.MeshStandardMaterial[] = []
  group.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const sm = mat as THREE.MeshStandardMaterial
      if (sm.emissive && (sm.name.includes('glow') || sm.name.includes('lantern')) && !glowMats.includes(sm)) glowMats.push(sm)
    }
  })
  void softDotTexture

  return {
    group,
    creatureCount,
    speciesCount: species.size,
    update(t, wind, night, cam) {
      for (const u of updaters) u(t, wind, night, cam)
      for (const m of glowMats) m.emissiveIntensity = 0.8 + night * 2.4
      lampGlowMat.emissiveIntensity = 0.4 + night * 2.8
    },
  }
}
