/**
 * Na Hang V2 — forests, bamboo, blossom trees, 13-blade Ghibli meadow grass and wildflowers.
 * Every instance respects exclusion masks: water, roads/driveways/dam crest/bridges (< 15 m),
 * buildings (< 24 m), the dam body, the spillway chute and the substation yard.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { WorldModel } from './core/worldModel.ts'
import { HALF_WORLD } from './core/worldModel.ts'
import { clamp, fbm, mulberry32, pointInPolygon } from './core/mathUtils.ts'
import { sharedTerrainUniforms } from './TerrainAndMountains.ts'

export interface FoliageAnimationHandle {
  group: THREE.Group
  counts: Record<string, number>
  update(elapsedSec: number, windMultiplier: number): void
}

export const foliageUniforms = { uWind: { value: 1 } }

/**
 * Vertex wind sway + ground-contact AO + backlit subsurface translucency, injected into a
 * MeshStandardMaterial. `aBend` (0 at root -> 1 at tip) is carried in the geometry's uv.y or height.
 */
export function attachWindShader(mat: THREE.MeshStandardMaterial, heightRef: number, stiffness = 1): void {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedTerrainUniforms, foliageUniforms)
    shader.uniforms.uStiff = { value: stiffness }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime; uniform float uWind; uniform float uStiff;
varying float vBendFactor; varying vec3 vWorldPosF;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vBendFactor = clamp(position.y / ${heightRef.toFixed(3)}, 0.0, 1.0);
#ifdef USE_INSTANCING
vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#else
vec3 instOrigin = vec3(0.0);
#endif
float wave = sin(instOrigin.x * 0.045 + uTime * 1.6) * 0.6 + sin(instOrigin.z * 0.06 - uTime * 1.1 + instOrigin.x * 0.02) * 0.4;
float gust = 0.5 + 0.5 * sin(uTime * 0.37 + instOrigin.x * 0.004 - instOrigin.z * 0.003);
float bend = vBendFactor * vBendFactor * (0.10 + 0.14 * gust) * uWind / uStiff;
transformed.x += bend * (0.82 * wave + 0.25);
transformed.z += bend * (0.57 * wave + 0.15);`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vWorldPosF = (modelMatrix * vec4(transformed, 1.0)).xyz;
#ifdef USE_INSTANCING
vWorldPosF = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uSunDirection; uniform float uDayFactor; uniform float uSnowFrost;
varying float vBendFactor; varying vec3 vWorldPosF;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
// root-to-tip ground-contact ambient occlusion (contactAO)
float contactAO = mix(0.72, 1.0, smoothstep(0.0, 0.45, vBendFactor));
diffuseColor.rgb *= contactAO;
// thin-surface backlit translucency (foliageSSS): warm chartreuse-gold when looking toward the sun
vec3 viewToCam = normalize(cameraPosition - vWorldPosF);
float backLight = pow(max(dot(viewToCam, -normalize(uSunDirection)), 0.0), 2.2);
float golden = 1.0 - smoothstep(0.15, 0.55, normalize(uSunDirection).y);
vec3 sssTint = mix(vec3(0.741, 0.961, 0.341), vec3(1.0, 0.78, 0.38), golden);
float foliageSSS = backLight * vBendFactor * uDayFactor;
diffuseColor.rgb = mix(diffuseColor.rgb, sssTint, clamp(foliageSSS * 0.55, 0.0, 0.6));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.97, 1.0), uSnowFrost * smoothstep(0.35, 1.0, vBendFactor) * 0.8);`)
  }
}

/** 13 wide, flattened ribbon blades per clump (never toothpick needles). */
export function buildMultiBladeGrassTuftGeometry(seed = 1): THREE.BufferGeometry {
  const rnd = mulberry32(seed)
  const blades: THREE.BufferGeometry[] = []
  for (let i = 0; i < 13; i++) {
    const r = 0.24 + rnd() * 0.06
    const h = 0.82 + rnd() * 0.3
    const g = new THREE.ConeGeometry(r, h, 3, 1, true) // open 3-sided ribbon blade: 3 tris (GPU budget)
    g.scale(1.15, 1.0, 0.58)
    g.translate(0, h / 2, 0)
    g.rotateZ((rnd() - 0.5) * 0.7)
    g.rotateX((rnd() - 0.5) * 0.5)
    g.rotateY(rnd() * Math.PI * 2)
    const a = rnd() * Math.PI * 2
    const d = rnd() * 0.32
    g.translate(Math.cos(a) * d, 0, Math.sin(a) * d)
    blades.push(g)
  }
  const merged = mergeGeometries(blades)!
  return merged
}

function excluded(world: WorldModel, x: number, z: number, roadClear: number, bldgClear: number): boolean {
  if (Math.abs(x) > HALF_WORLD - 2 || Math.abs(z) > HALF_WORLD - 2) return true
  if (world.getWaterKind(x, z) !== null) return true
  const zone = world.surfaceZone(x, z)
  if (zone !== 'natural' && zone !== 'shore') return true
  if (world.getRoadDistance(x, z) < roadClear) return true
  if (world.getBuildingDistance(x, z) < bldgClear) return true
  if (pointInPolygon(x, z, world.layout.substation.polygon)) return true
  // keep clear of the powerhouse forecourt / tailrace and the water's edge (> 0.8 m above water)
  const wy = world.damUpstreamSignedDistance(x, z) > 0 ? world.RESERVOIR_WATER_Y : world.RIVER_WATER_Y
  if (world.getTerrainHeight(x, z) < wy + 0.8) return true
  return false
}

export function createForestsAndMeadows(world: WorldModel): FoliageAnimationHandle {
  const group = new THREE.Group()
  group.name = 'NaHangV2Foliage'
  const rnd = mulberry32(77)
  const counts: Record<string, number> = {}
  const dummy = new THREE.Object3D()

  // ---------------- trees -------------------------------------------------------------
  type TreeKind = 'broadleaf' | 'pine' | 'blossom_pink' | 'blossom_white' | 'bamboo'
  const trees: { x: number; z: number; y: number; s: number; kind: TreeKind; rot: number }[] = []
  const temple = world.layout.buildings.find((b) => b.role === 'temple')
  for (let i = 0; i < 26000 && trees.length < 5200; i++) {
    const x = (rnd() - 0.5) * (HALF_WORLD * 2 - 8)
    const z = (rnd() - 0.5) * (HALF_WORLD * 2 - 8)
    const w = world.coverWeights(x, z)
    const forest = (w[10] ?? 0) + (w[20] ?? 0) * 0.5
    const meadow = (w[30] ?? 0) + (w[40] ?? 0)
    const patch = 0.5 + 0.5 * fbm(x * 0.02, z * 0.02, 2, 9)
    const p = forest * (0.55 + 0.45 * patch) + meadow * 0.05 * patch
    if (rnd() > p) continue
    if (excluded(world, x, z, 15, 24)) continue
    const slope = world.getSlope(x, z)
    if (slope > 0.75) continue
    const y = world.getTerrainHeight(x, z)
    const roadD = world.getRoadDistance(x, z)
    let kind: TreeKind = slope > 0.48 || y > 110 ? 'pine' : 'broadleaf'
    const nearTemple = temple && Math.hypot(temple.x - x, temple.z - z) < 85
    if ((roadD > 11 && roadD < 85 && rnd() < 0.06) || (nearTemple && rnd() < 0.3)) kind = rnd() < 0.55 ? 'blossom_pink' : 'blossom_white'
    if (world.damUpstreamSignedDistance(x, z) < 0 && y < 30 && rnd() < 0.22) kind = 'bamboo'
    trees.push({ x, z, y, s: 0.8 + rnd() * 0.55, kind, rot: rnd() * Math.PI * 2 })
  }
  // sparse forest on the amphitheater skirt (backdrop richness)
  for (let i = 0; i < 2600; i++) {
    const a = rnd() * Math.PI * 2
    const r = HALF_WORLD * 1.08 + rnd() * 520
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const y = world.getSkirtHeight(x, z)
    const wy = world.RESERVOIR_WATER_Y
    if (y < Math.max(wy, 10) + 3) continue
    trees.push({ x, z, y, s: 1.2 + rnd() * 0.8, kind: rnd() < 0.5 ? 'pine' : 'broadleaf', rot: rnd() * 6.28 })
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4a30', roughness: 0.9 })
  const lobeMats = ['#2f6b34', '#3f8a3a', '#7cbb45'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.86, flatShading: true }))
  const pineMat = new THREE.MeshStandardMaterial({ color: '#2c5f3f', roughness: 0.88, flatShading: true })
  const pinkMat = new THREE.MeshStandardMaterial({ color: '#f59ab5', roughness: 0.84, flatShading: true })
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#fce4ec', roughness: 0.84, flatShading: true })
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#8fbf4a', roughness: 0.82 })
  const bambooLeafMat = new THREE.MeshStandardMaterial({ color: '#5f9f3a', roughness: 0.86, flatShading: true })
  for (const m of [...lobeMats, pineMat, pinkMat, whiteMat, bambooLeafMat]) attachWindShader(m, 9, 3.5)
  attachWindShader(bambooMat, 9, 2.0)

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 3.2, 6).translate(0, 1.6, 0)
  const lobeGeos = [
    new THREE.IcosahedronGeometry(2.6, 1).translate(0, 4.0, 0),
    new THREE.IcosahedronGeometry(2.2, 1).translate(0.9, 5.3, 0.4),
    new THREE.IcosahedronGeometry(1.6, 1).translate(-0.4, 6.4, -0.3),
  ]
  const pineGeo = mergeGeometries([new THREE.ConeGeometry(2.1, 4.2, 7).translate(0, 3.6, 0), new THREE.ConeGeometry(1.5, 3.4, 7).translate(0, 5.9, 0)])!
  const blossomGeo = mergeGeometries([new THREE.IcosahedronGeometry(2.3, 1).translate(0, 4.2, 0), new THREE.IcosahedronGeometry(1.7, 1).translate(0.8, 5.4, 0.3), new THREE.IcosahedronGeometry(1.4, 1).translate(-0.7, 5.2, -0.5)])!
  const bambooGeo = mergeGeometries(
    Array.from({ length: 7 }, (_, k) => {
      const a = (k / 7) * Math.PI * 2
      return new THREE.CylinderGeometry(0.09, 0.12, 8.8, 5).translate(Math.cos(a) * 0.9, 4.4, Math.sin(a) * 0.9).rotateZ(Math.cos(a) * 0.06)
    }),
  )!
  const bambooLeafGeo = mergeGeometries(Array.from({ length: 6 }, (_, k) => new THREE.IcosahedronGeometry(1.3, 0).scale(1, 0.5, 1).translate(Math.cos(k) * 1.2, 6.5 + (k % 3) * 0.9, Math.sin(k) * 1.2)))!

  const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: typeof trees, name: string) => {
    if (!list.length) return
    const inst = new THREE.InstancedMesh(geo, mat, list.length)
    inst.name = name
    list.forEach((t, i) => {
      dummy.position.set(t.x, t.y - 0.15, t.z)
      dummy.rotation.set(0, t.rot, 0)
      dummy.scale.setScalar(t.s)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
    })
    inst.castShadow = true
    inst.receiveShadow = true
    group.add(inst)
  }
  const by = (k: TreeKind | TreeKind[]) => trees.filter((t) => (Array.isArray(k) ? k.includes(t.kind) : t.kind === k))
  const broad = by('broadleaf')
  makeInst(trunkGeo, trunkMat, by(['broadleaf', 'pine', 'blossom_pink', 'blossom_white']), 'TreeTrunks')
  lobeGeos.forEach((g, i) => makeInst(g, lobeMats[i], broad, `BroadleafCanopy_${i}`))
  makeInst(pineGeo, pineMat, by('pine'), 'KarstPineCanopy')
  makeInst(blossomGeo, pinkMat, by('blossom_pink'), 'HoaBanBlossomPink')
  makeInst(blossomGeo, whiteMat, by('blossom_white'), 'HoaBanBlossomWhite')
  makeInst(bambooGeo, bambooMat, by('bamboo'), 'BambooGroveCulms')
  makeInst(bambooLeafGeo, bambooLeafMat, by('bamboo'), 'BambooGroveLeaves')
  for (const k of ['broadleaf', 'pine', 'blossom_pink', 'blossom_white', 'bamboo'] as TreeKind[]) counts[k] = by(k).length

  // ---------------- 13-blade meadow grass (21,600 tufts; >= 70 % in 6 focal meadows) -------
  const focal: [number, number, number][] = [
    [-150, 360, 120], // Bản Nà Hang village meadow
    [-20, 380, 90], // terraces by the market
    [-200, 250, 90], // flood-plain pasture
    [60, 260, 80], // east meadow
    [-380, -380, 60], // lakeside café lawn
    [350, 380, 60], // visitor-centre lawn
  ]
  const grassGeo = buildMultiBladeGrassTuftGeometry(3)
  const grassMats = ['#58ad32', '#78c63e'].map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.86, side: THREE.DoubleSide })
    attachWindShader(m, 1.1, 1)
    return m
  })
  const targets = [12000, 9600]
  let focalCount = 0
  for (let gi = 0; gi < 2; gi++) {
    const inst = new THREE.InstancedMesh(grassGeo, grassMats[gi], targets[gi])
    inst.name = gi === 0 ? 'MeadowGrassEmerald' : 'MeadowGrassChartreuse'
    let n = 0
    let guard = 0
    while (n < targets[gi] && guard++ < targets[gi] * 30) {
      let x: number
      let z: number
      const inFocal = rnd() < 0.76
      if (inFocal) {
        const f = focal[Math.floor(rnd() * focal.length)]
        const a = rnd() * Math.PI * 2
        const r = Math.sqrt(rnd()) * f[2]
        x = f[0] + Math.cos(a) * r
        z = f[1] + Math.sin(a) * r
      } else {
        x = (rnd() - 0.5) * (HALF_WORLD * 2 - 10)
        z = (rnd() - 0.5) * (HALF_WORLD * 2 - 10)
        const w = world.coverWeights(x, z)
        if (rnd() > (w[30] ?? 0) + (w[40] ?? 0) * 0.8 + 0.08) continue
      }
      if (excluded(world, x, z, 6.5, 9)) continue
      if (world.getSlope(x, z) > 0.6) continue
      const s = 0.85 + rnd() * 0.45
      dummy.position.set(x, world.getTerrainHeight(x, z) - 0.04, z)
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0)
      dummy.scale.set(s * 0.69, s * 0.56, s * 0.69)
      dummy.updateMatrix()
      inst.setMatrixAt(n++, dummy.matrix)
      if (inFocal) focalCount++
    }
    inst.count = n
    inst.receiveShadow = true
    group.add(inst)
    counts[gi === 0 ? 'grass_emerald' : 'grass_chartreuse'] = n
  }
  counts.grass_focal_fraction = Math.round((focalCount / Math.max(1, counts.grass_emerald + counts.grass_chartreuse)) * 100)

  // ---------------- wildflowers (0.26 m) ---------------------------------------------------
  const flowerGeo = new THREE.IcosahedronGeometry(0.13, 0).translate(0, 0.2, 0)
  const flowerColors = ['#ffd84a', '#ff7aa8', '#ffffff', '#b38cff', '#ff9a3c']
  for (let ci = 0; ci < flowerColors.length; ci++) {
    const inst = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ color: flowerColors[ci], roughness: 0.8, emissive: flowerColors[ci], emissiveIntensity: 0.08 }), 900)
    inst.name = `Wildflowers_${ci}`
    let n = 0
    for (let k = 0; k < 6000 && n < 900; k++) {
      const f = focal[Math.floor(rnd() * focal.length)]
      const a = rnd() * Math.PI * 2
      const r = Math.sqrt(rnd()) * f[2]
      const x = f[0] + Math.cos(a) * r
      const z = f[1] + Math.sin(a) * r
      if (excluded(world, x, z, 5, 7)) continue
      dummy.position.set(x, world.getTerrainHeight(x, z), z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(0.8 + rnd() * 0.6)
      dummy.updateMatrix()
      inst.setMatrixAt(n++, dummy.matrix)
    }
    inst.count = n
    group.add(inst)
    counts.wildflowers = (counts.wildflowers ?? 0) + n
  }
  void clamp

  return {
    group,
    counts,
    update(elapsedSec, windMultiplier) {
      sharedTerrainUniforms.uTime.value = elapsedSec
      foliageUniforms.uWind.value = windMultiplier
    },
  }
}
