/**
 * Na Hang V2 — Copernicus DEM terrain mesh, Ghibli biome painting, 7-pass terrain-integrated road overlay,
 * limestone crags and boulders.
 *
 * The height data comes from the pure world core (core/worldModel.ts): the 361x361 `terrainHeightLut` is
 * used verbatim for the mesh vertices so `getTerrainHeight()` == rendered surface (ROAD_SURFACE_OFFSET = 0).
 */
import * as THREE from 'three'
import type { GradedRoad, WorldModel } from './core/worldModel.ts'
import { HALF_WORLD, LUT_N, ROAD_SURFACE_OFFSET, TERRAIN_SEGMENTS, WORLD_SIZE } from './core/worldModel.ts'
import { clamp, fbm, mulberry32, smoothstep } from './core/mathUtils.ts'

export { ROAD_SURFACE_OFFSET }

/** Shared weather/light uniforms injected into terrain + foliage + building shaders. */
export const sharedTerrainUniforms = {
  uTime: { value: 0 },
  uWetness: { value: 0 },
  uSnowFrost: { value: 0 },
  uSunDirection: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
  uSkyZenithColor: { value: new THREE.Color('#3f86d8') },
  uSkyHorizonColor: { value: new THREE.Color('#dcefff') },
  uDayFactor: { value: 1 },
  uSunColor: { value: new THREE.Color('#fff2d6') },
}

// ---------------------------------------------------------------------------------------------
// Ghibli palette (hues measured from Sentinel-2 per WorldCover biome, pushed toward painterly bands)
// ---------------------------------------------------------------------------------------------
function paletteFromBlueprint(world: WorldModel) {
  const bp = world.blueprint.sentinel2.biome_palette
  const s2 = (key: string, fallback: string) => new THREE.Color(bp[key]?.ghibli_hex ?? fallback)
  const mix = (a: THREE.Color, b: string, t: number) => a.clone().lerp(new THREE.Color(b), t)
  return {
    forestDeep: mix(s2('tree_cover', '#3d7a35'), '#24603a', 0.62),
    forestMid: mix(s2('tree_cover', '#3d7a35'), '#3f8a3a', 0.5),
    forestSun: mix(s2('tree_cover', '#3d7a35'), '#7fb944', 0.45),
    meadow: mix(s2('grassland', '#8fc04f'), '#78c043', 0.6),
    meadowSun: new THREE.Color('#a9d45a'),
    terrace: mix(s2('cropland', '#c8c25a'), '#b9cf52', 0.55),
    built: mix(s2('built_up', '#c9a46a'), '#c7a06c', 0.5),
    bare: mix(s2('bare_sparse', '#c99a6b'), '#c8916a', 0.5),
    sand: new THREE.Color('#dcc38e'),
    lakeShallow: new THREE.Color('#7a9a6a'),
    lakeDeep: new THREE.Color('#33524e'),
    riverBed: new THREE.Color('#a99a72'),
    limestone: new THREE.Color('#bdb5a3'),
    limestoneDark: new THREE.Color('#8f8a7c'),
    rockfill: new THREE.Color('#a39a8c'),
    rockfillBerm: new THREE.Color('#cfc6b4'),
    concrete: new THREE.Color('#c9cbc6'),
    concreteDark: new THREE.Color('#9fa39f'),
  }
}

function terrainVertexColor(world: WorldModel, pal: ReturnType<typeof paletteFromBlueprint>, x: number, z: number, y: number, out: THREE.Color) {
  const zone = world.surfaceZone(x, z)
  const slope = world.getSlope(x, z)
  const cls = world.coverClass(x, z)
  const nd = clamp(world.ndvi(x, z), -0.2, 0.9)
  const patch = fbm(x * 0.012, z * 0.012, 3, 21) // painterly low-frequency patches
  const grain = fbm(x * 0.09, z * 0.09, 2, 33)
  switch (zone) {
    case 'dam_crest':
      out.copy(pal.concrete)
      return
    case 'dam_concrete_face': {
      out.copy(pal.concrete).lerp(pal.concreteDark, 0.35 + 0.25 * grain)
      // face slab joints every 15 m along the crest
      const { t } = world.damFrame(x, z)
      if (t % 15 < 0.7) out.multiplyScalar(0.82)
      return
    }
    case 'dam_rockfill': {
      out.copy(pal.rockfill).lerp(pal.rockfillBerm, clamp(0.5 + grain * 0.8, 0, 1) * 0.35)
      if (slope < 0.25) out.copy(pal.rockfillBerm) // flat berm terraces read as pale stripes
      return
    }
    case 'spillway_concrete':
      out.copy(pal.concrete).lerp(pal.concreteDark, 0.25 + 0.2 * grain)
      return
    case 'reservoir_bed': {
      const depth = world.RESERVOIR_WATER_Y - y
      out.copy(pal.lakeShallow).lerp(pal.lakeDeep, smoothstep(0.5, 10, depth))
      return
    }
    case 'river_bed': {
      const depth = world.RIVER_WATER_Y - y
      out.copy(pal.riverBed).lerp(pal.lakeDeep, smoothstep(0.6, 4.2, depth))
      return
    }
    case 'shore':
      out.copy(pal.sand).lerp(pal.meadow, smoothstep(1.2, 3.6, y - (world.getWaterHeight(x, z) ?? Math.min(world.RESERVOIR_WATER_Y, y)) + patch))
      break
    default: {
      // organic WorldCover blend (domain-warped weights) instead of nearest 10 m pixel classes
      const wts = world.coverWeights(x, z)
      const tmp = new THREE.Color()
      out.setRGB(0, 0, 0)
      for (const key in wts) {
        const k = Number(key)
        const w = wts[key]
        if (k === 10) tmp.copy(pal.forestMid).lerp(pal.forestDeep, clamp(0.45 - patch * 0.9, 0, 1)).lerp(pal.forestSun, clamp(nd - 0.45, 0, 0.4))
        else if (k === 30 || k === 20) tmp.copy(pal.meadow).lerp(pal.meadowSun, clamp(0.4 + patch, 0, 1) * 0.6)
        else if (k === 40) tmp.copy(pal.terrace).lerp(pal.meadowSun, clamp(patch + 0.3, 0, 1) * 0.3)
        else if (k === 50) tmp.copy(pal.meadow).lerp(pal.built, 0.35)
        else if (k === 60) tmp.copy(pal.meadow).lerp(pal.bare, 0.5)
        else tmp.copy(pal.meadow)
        out.r += tmp.r * w
        out.g += tmp.g * w
        out.b += tmp.b * w
      }
      void cls
      // NDVI vigour: low NDVI drifts toward warm dry ochre, high toward rich jade
      out.lerp(pal.bare, clamp(0.25 - nd, 0, 0.3) * 0.6)
    }
  }
  // geological limestone strata on steep karst slopes (> ~32 deg)
  if (slope > 0.5) {
    const strata = 0.5 + 0.5 * Math.sin(y * 1.35 + fbm(x * 0.03, z * 0.03, 2, 7) * 3)
    const rock = pal.limestone.clone().lerp(pal.limestoneDark, strata * 0.55)
    out.lerp(rock, smoothstep(0.62, 0.98, slope) * 0.7)
  }
  out.offsetHSL(0, 0, grain * 0.025)
}

// ---------------------------------------------------------------------------------------------
// 7-pass world-space road union painted on a 4096 x 4096 canvas (0.29 m/px)
// ---------------------------------------------------------------------------------------------
export const ROAD_OVERLAY_PX = 4096

function makeTilePattern(ctx: CanvasRenderingContext2D, kind: 'cobble' | 'asphalt'): CanvasPattern {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const rnd = mulberry32(kind === 'cobble' ? 7 : 11)
  if (kind === 'asphalt') {
    g.fillStyle = '#4f5257'
    g.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 420; i++) {
      const v = 70 + Math.floor(rnd() * 40)
      g.fillStyle = `rgba(${v},${v + 2},${v + 6},0.35)`
      g.fillRect(rnd() * 64, rnd() * 64, 1.2, 1.2)
    }
  } else {
    g.fillStyle = '#9f9385'
    g.fillRect(0, 0, 64, 64)
    for (let row = 0; row < 8; row++)
      for (let col = 0; col < 8; col++) {
        const ox = (row % 2) * 4
        const v = 150 + Math.floor(rnd() * 45)
        g.fillStyle = `rgb(${v + 12},${v + 4},${v - 10})`
        g.beginPath()
        g.roundRect(col * 8 + ox - 4 + 0.8, row * 8 + 0.8, 6.4, 6.4, 2)
        g.fill()
      }
  }
  return ctx.createPattern(c, 'repeat')!
}

export function createTerrainRoadOverlayTexture(world: WorldModel): THREE.CanvasTexture {
  const S = ROAD_OVERLAY_PX
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = S
  const ctx = canvas.getContext('2d')!
  const k = S / WORLD_SIZE // px per metre
  const P = (x: number, z: number): [number, number] => [(x + HALF_WORLD) * k, (z + HALF_WORLD) * k]
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const cobble = makeTilePattern(ctx, 'cobble')
  const asphalt = makeTilePattern(ctx, 'asphalt')
  const m = new DOMMatrix().scale(0.35, 0.35)
  cobble.setTransform(m)
  asphalt.setTransform(m)

  // terrestrial pieces only: split every road at its bridge spans (decks are real 3D meshes)
  const pieces = (r: GradedRoad): [number, number][][] => {
    const out: [number, number][][] = []
    let cur: [number, number][] = []
    for (let i = 0; i < r.samples.length; i++) {
      const st = r.sampleCum[i]
      const onBridge = r.bridgeSpans.some((b) => st > b.from + 1.5 && st < b.to - 1.5)
      if (onBridge) {
        if (cur.length > 1) out.push(cur)
        cur = []
      } else cur.push(r.samples[i])
    }
    if (cur.length > 1) out.push(cur)
    return out
  }
  const strokeRoad = (r: GradedRoad, widthM: number, style: string | CanvasPattern, alpha = 1) => {
    ctx.globalAlpha = alpha
    ctx.strokeStyle = style
    ctx.lineWidth = widthM * k
    for (const pc of pieces(r)) {
      ctx.beginPath()
      pc.forEach(([x, z], i) => (i ? ctx.lineTo(...P(x, z)) : ctx.moveTo(...P(x, z))))
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
  const disc = (x: number, z: number, rM: number, style: string | CanvasPattern, alpha = 1) => {
    ctx.globalAlpha = alpha
    ctx.fillStyle = style
    ctx.beginPath()
    ctx.arc(...P(x, z), rM * k, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }
  const primaries = world.roads.filter((r) => r.cls === 'primary')
  const secondaries = world.roads.filter((r) => r.cls === 'secondary')
  const driveways = world.roads.filter((r) => r.cls === 'driveway')
  const all = [...primaries, ...secondaries, ...driveways]

  // Pass 1 — feathered earth/gravel shoulder halo
  for (const r of all) strokeRoad(r, r.width + 3.2, '#b49a74', 0.42)
  for (const r of all) strokeRoad(r, r.width + 1.8, '#a88f6a', 0.78)
  for (const t of world.turnarounds) {
    disc(t.x, t.z, t.radius + 1.6, '#b49a74', 0.42)
    disc(t.x, t.z, t.radius + 0.9, '#a88f6a', 0.78)
  }
  // Pass 2 — continuous outer stone curb (+ bell-mouth flares at driveway mouths, junction fillets)
  for (const r of all) strokeRoad(r, r.width + 0.95, '#bcb4a5')
  for (const r of all) strokeRoad(r, r.width + 0.55, '#ded8cb')
  for (const d of driveways) disc(d.points[1][0], d.points[1][1], d.width * 0.5 + 2.2, '#ded8cb')
  for (const j of world.junctions) disc(j.x, j.z, 6.4 + 0.55, '#ded8cb')
  for (const t of world.turnarounds) disc(t.x, t.z, t.radius + 0.5, '#ded8cb')
  // Pass 3 — cobblestone interiors of secondary roads, turnarounds, driveways (erases internal curbs)
  for (const r of secondaries) strokeRoad(r, r.width - 0.35, cobble)
  for (const d of driveways) strokeRoad(d, d.width - 0.25, cobble)
  for (const d of driveways) disc(d.points[1][0], d.points[1][1], d.width * 0.5 + 1.6, cobble)
  for (const t of world.turnarounds) disc(t.x, t.z, t.radius - 0.4, cobble)
  for (const j of world.junctions) if (!j.roads.some((id) => primaries.some((p) => p.id === id))) disc(j.x, j.z, 6.4, cobble)
  // Pass 4 — primary highway white edge stripe
  for (const r of primaries) strokeRoad(r, r.width - 0.3, '#f3f0e8')
  // Pass 5 — re-open branch & driveway throats across the primary edge stripe (<= 2.6 m from centreline)
  const reopen = (x0: number, z0: number, x1: number, z1: number, w: number) => {
    ctx.strokeStyle = cobble
    ctx.lineWidth = w * k
    ctx.beginPath()
    ctx.moveTo(...P(x0, z0))
    ctx.lineTo(...P(x1, z1))
    ctx.stroke()
  }
  for (const j of world.junctions) {
    const prim = primaries.find((p) => j.roads.includes(p.id))
    if (!prim) continue
    for (const id of j.roads) {
      const r = secondaries.find((q) => q.id === id)
      if (!r) continue
      const atStart = Math.hypot(r.points[0][0] - j.x, r.points[0][1] - j.z) < 8
      const pts = atStart ? r.samples : [...r.samples].reverse()
      // walk ~14 m into the branch for the throat direction
      const far = pts[Math.min(pts.length - 1, 5)]
      const dx = far[0] - j.x
      const dz = far[1] - j.z
      const L = Math.hypot(dx, dz) || 1
      reopen(j.x + (dx / L) * 2.6, j.z + (dz / L) * 2.6, far[0], far[1], r.width - 0.35)
      reopen(j.x, j.z, j.x + (dx / L) * (prim.width / 2 + 1.5), j.z + (dz / L) * (prim.width / 2 + 1.5), r.width - 0.35)
    }
  }
  for (const d of driveways) {
    const acc = d.points[1]
    if (primaries.some((p) => world.getRoadInfo(acc[0], acc[1]).road === p)) {
      const f = d.points[0]
      const dx = f[0] - acc[0]
      const dz = f[1] - acc[1]
      const L = Math.hypot(dx, dz) || 1
      reopen(acc[0], acc[1], acc[0] + (dx / L) * 8, acc[1] + (dz / L) * 8, d.width - 0.25)
    }
  }
  // Pass 6 — unbroken primary asphalt carriageway (half width 4.7 m > 2.6 m throat start)
  for (const r of primaries) strokeRoad(r, r.width - 1.4, asphalt)
  // Pass 7 — dashed yellow centreline, paused within 7.2 m of junctions
  ctx.strokeStyle = '#f2c94c'
  ctx.lineWidth = 0.34 * k
  ctx.setLineDash([3.4 * k, 2.8 * k])
  for (const r of primaries) {
    for (const pc of pieces(r)) {
      let drawing = false
      ctx.beginPath()
      for (const [x, z] of pc) {
        const nearJ = world.junctions.some((j) => Math.hypot(j.x - x, j.z - z) < 7.2)
        if (nearJ) {
          drawing = false
          continue
        }
        if (!drawing) {
          ctx.moveTo(...P(x, z))
          drawing = true
        } else ctx.lineTo(...P(x, z))
      }
      ctx.stroke()
    }
  }
  ctx.setLineDash([])
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  return tex
}

// ---------------------------------------------------------------------------------------------
// Terrain mesh
// ---------------------------------------------------------------------------------------------
export interface TerrainHandle {
  group: THREE.Group
  terrainMesh: THREE.Mesh
  roadOverlay: THREE.CanvasTexture
  update(elapsedSec: number): void
}

export function createCopernicusDEMTerrain(world: WorldModel): TerrainHandle {
  const group = new THREE.Group()
  group.name = 'NaHangV2Terrain'
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const colors = new Float32Array(pos.count * 3)
  const pal = paletteFromBlueprint(world)
  const c = new THREE.Color()
  const lut = world.terrainHeightLut
  for (let idx = 0; idx < pos.count; idx++) {
    const x = pos.getX(idx)
    const z = pos.getZ(idx)
    // PlaneGeometry rows run north->south after rotateX(-PI/2): vertex (i, j) == LUT (i, j)
    const i = idx % LUT_N
    const j = Math.floor(idx / LUT_N)
    const y = lut[j * LUT_N + i]
    pos.setY(idx, y)
    terrainVertexColor(world, pal, x, z, y, c)
    colors[idx * 3] = c.r
    colors[idx * 3 + 1] = c.g
    colors[idx * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.computeVertexNormals()

  const roadOverlay = createTerrainRoadOverlayTexture(world)
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0 })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRoadOverlayMap = { value: roadOverlay }
    Object.assign(shader.uniforms, sharedTerrainUniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTerrainXZ;\nvarying vec3 vWorldPosT;\nvarying vec3 vWorldNormalT;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvec4 wpT = modelMatrix * vec4(transformed, 1.0);\nvTerrainXZ = wpT.xz;\nvWorldPosT = wpT.xyz;\nvWorldNormalT = normalize(mat3(modelMatrix) * objectNormal);',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uRoadOverlayMap;
uniform float uTime; uniform float uWetness; uniform float uSnowFrost; uniform float uDayFactor;
uniform vec3 uSunDirection; uniform vec3 uSkyZenithColor; uniform vec3 uSkyHorizonColor; uniform vec3 uSunColor;
varying vec2 vTerrainXZ; varying vec3 vWorldPosT; varying vec3 vWorldNormalT;
float roadMaskT = 0.0;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 vRoadUv = vec2((vTerrainXZ.x + ${HALF_WORLD.toFixed(1)}) / ${WORLD_SIZE.toFixed(1)}, 1.0 - (vTerrainXZ.y + ${HALF_WORLD.toFixed(1)}) / ${WORLD_SIZE.toFixed(1)});
vec4 roadSample = texture2D(uRoadOverlayMap, vRoadUv);
roadMaskT = roadSample.a;
if (roadSample.a > 0.01) {
  float microGrain = 0.96 + 0.04 * sin(vTerrainXZ.x * 3.8 + cos(vTerrainXZ.y * 4.1));
  diffuseColor.rgb = mix(diffuseColor.rgb, roadSample.rgb * microGrain, roadSample.a);
}
if (uWetness > 0.005) {
  float sheen = roadSample.a > 0.1 ? 0.68 : 0.78;
  diffuseColor.rgb *= mix(1.0, sheen, uWetness);
}
if (uSnowFrost > 0.005) {
  float upMask = smoothstep(0.45, 0.92, vWorldNormalT.y);
  float altMask = smoothstep(10.0, 95.0, vWorldPosT.y);
  float frostMask = clamp(uSnowFrost * upMask * (0.48 + 0.52 * altMask) * (1.0 - roadSample.a * 0.45), 0.0, 0.94);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), frostMask);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
if (uWetness > 0.005) {
  roughnessFactor = mix(roughnessFactor, roadMaskT > 0.1 ? 0.20 : 0.34, uWetness);
}`,
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 sunDirN = normalize(uSunDirection);
float ndlT = dot(normalize(vWorldNormalT), sunDirN);
float terminatorWarmth = exp(-pow((ndlT - 0.08) / 0.26, 2.0)) * uDayFactor;
gl_FragColor.rgb += vec3(0.18, 0.075, 0.018) * terminatorWarmth * (1.0 - uWetness * 0.45);
float shadowCoolTint = smoothstep(0.18, -0.35, ndlT) * uDayFactor;
gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.84, 0.93, 1.08) + uSkyZenithColor * 0.045, shadowCoolTint * 0.42);
vec3 camToFrag = vWorldPosT - cameraPosition;
float fragDist = length(camToFrag);
vec3 viewRay = camToFrag / max(fragDist, 0.001);
float valleyFloorMask = 1.0 - smoothstep(4.0, 62.0, vWorldPosT.y);
float distHazeMask = smoothstep(95.0, 760.0, fragDist);
float valleyMistFactor = clamp(valleyFloorMask * distHazeMask * (0.28 + uWetness * 0.32), 0.0, 0.52);
float sunAlign = max(dot(viewRay, sunDirN), 0.0);
float mieScatter = pow(sunAlign, 6.0) * 0.38 * uDayFactor;
vec3 mistColor = mix(uSkyHorizonColor, uSunColor, clamp(0.18 + mieScatter, 0.0, 0.65));
gl_FragColor.rgb = mix(gl_FragColor.rgb, mistColor, valleyMistFactor);
#include <dithering_fragment>`,
      )
  }
  const mesh = new THREE.Mesh(geo, mat)
  mesh.name = 'CopernicusDEMTerrain'
  mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false
  mesh.updateMatrix()
  group.add(mesh)

  group.add(createSkirtRing(world, pal))
  group.add(createKarstCrags(world))
  group.add(createDamUpstreamFace(world))

  return {
    group,
    terrainMesh: mesh,
    roadOverlay,
    update(elapsedSec: number) {
      sharedTerrainUniforms.uTime.value = elapsedSec
    },
  }
}

/**
 * Outer amphitheater ring (beyond the 1200 m DEM window): radial strips from the square boundary out to
 * ~1.1 km, heights from world.getSkirtHeight (edge terrain -> open water -> karst massifs), hazing toward the
 * horizon. Ring 0 reuses the exact LUT edge heights so the seam is watertight.
 */
function createSkirtRing(world: WorldModel, pal: ReturnType<typeof paletteFromBlueprint>): THREE.Mesh {
  const ANG = 720
  const dists = [0, 5, 10, 16, 22, 30, 38, 48, 60, 74, 90, 110, 135, 165, 200, 245, 300, 380, 480, 600, 760, 950, 1250]
  const pos: number[] = []
  const col: number[] = []
  const idx: number[] = []
  const c = new THREE.Color()
  const haze = new THREE.Color('#9fbfb8')
  for (let a = 0; a < ANG; a++) {
    const th = (a / ANG) * Math.PI * 2
    const dx = Math.cos(th)
    const dz = Math.sin(th)
    const tEdge = HALF_WORLD / Math.max(Math.abs(dx), Math.abs(dz))
    const bx = dx * tEdge
    const bz = dz * tEdge
    for (let k = 0; k < dists.length; k++) {
      const d = dists[k]
      const x = bx + dx * d
      const z = bz + dz * d
      const y = k === 0 ? world.getTerrainHeight(clamp(x, -HALF_WORLD, HALF_WORLD), clamp(z, -HALF_WORLD, HALF_WORLD)) : world.getSkirtHeight(x, z)
      pos.push(x, y, z)
      const waterLevel = world.damUpstreamSignedDistance(clamp(x, -599, 599), clamp(z, -599, 599)) > 0 ? world.RESERVOIR_WATER_Y : world.RIVER_WATER_Y
      // smooth (never thresholded) colour bands so long radial triangles cannot form bright wedges
      c.copy(pal.forestMid).lerp(pal.forestDeep, 0.5 + 0.5 * fbm(x * 0.004, z * 0.004, 2, 3))
      c.lerp(pal.sand, (1 - smoothstep(0.5, 5, y - waterLevel)) * 0.8)
      c.lerp(pal.lakeDeep, 1 - smoothstep(-2.5, 0, y - waterLevel))
      const slopeRock = smoothstep(60, 160, y - waterLevel)
      c.lerp(pal.limestone, slopeRock * 0.25)
      c.lerp(haze, smoothstep(150, 1200, d) * 0.55)
      col.push(c.r, c.g, c.b)
    }
  }
  const R = dists.length
  for (let a = 0; a < ANG; a++) {
    const a1 = (a + 1) % ANG
    for (let k = 0; k < R - 1; k++) {
      const i00 = a * R + k
      const i01 = a * R + k + 1
      const i10 = a1 * R + k
      const i11 = a1 * R + k + 1
      idx.push(i00, i01, i10, i10, i01, i11)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  // ensure +Y facing normals regardless of winding
  const nrm = g.attributes.normal as THREE.BufferAttribute
  let up = 0
  for (let i = 0; i < nrm.count; i++) up += nrm.getY(i)
  if (up < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]
    g.setIndex(idx)
    g.computeVertexNormals()
  }
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }))
  m.name = 'KarstAmphitheaterSkirt'
  m.receiveShadow = true
  m.matrixAutoUpdate = false
  m.updateMatrix()
  return m
}

/** Concrete face slab ribbon on the CFRD upstream face (crest edge -> 20 m below the crest). */
function createDamUpstreamFace(world: WorldModel): THREE.Mesh {
  const crest = world.damAxis.crestLine
  const cum: number[] = [0]
  for (let i = 1; i < crest.length; i++) cum.push(cum[i - 1] + Math.hypot(crest[i][0] - crest[i - 1][0], crest[i][1] - crest[i - 1][1]))
  const total = cum[cum.length - 1]
  const n = Math.ceil(total / 2.5)
  const rows = 9
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const at = (s: number) => {
    let i = 1
    while (i < cum.length - 1 && cum[i] < s) i++
    const t = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])
    const ax = crest[i - 1][0], az = crest[i - 1][1], bx = crest[i][0], bz = crest[i][1]
    const L = Math.hypot(bx - ax, bz - az)
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, tx: (bx - ax) / L, tz: (bz - az) / L }
  }
  for (let k = 0; k <= n; k++) {
    const s = (k / n) * total
    const p = at(s)
    // upstream = LEFT of travel: left normal = (tz, -tx)
    for (let r = 0; r <= rows; r++) {
      const off = 6.0 + (r / rows) * 28
      const y = world.DAM_CREST_Y - (off - 6.0) / 1.4 + 0.12
      pos.push(p.x + p.tz * off, y, p.z - p.tx * off)
      uv.push(s / 15, r / rows)
    }
  }
  for (let k = 0; k < n; k++)
    for (let r = 0; r < rows; r++) {
      const a = k * (rows + 1) + r
      const b = a + rows + 1
      idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const nrm = g.attributes.normal as THREE.BufferAttribute
  if (nrm.getY(0) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]
    g.setIndex(idx)
    g.computeVertexNormals()
  }
  // slab joints: canvas texture with vertical joints every 15 m and a horizontal construction joint
  const cv = document.createElement('canvas')
  cv.width = 128
  cv.height = 128
  const ctx = cv.getContext('2d')!
  ctx.fillStyle = '#c8cac4'
  ctx.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 900; i++) {
    const v = 180 + Math.floor(Math.random() * 40)
    ctx.fillStyle = `rgba(${v},${v},${v - 6},0.25)`
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2)
  }
  ctx.fillStyle = '#8e918b'
  ctx.fillRect(0, 0, 3, 128)
  ctx.fillRect(0, 62, 128, 2)
  const tex = new THREE.CanvasTexture(cv)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 }))
  m.name = 'DamConcreteUpstreamFace'
  m.receiveShadow = true
  return m
}

/** Faceted limestone crags (DodecahedronGeometry) with moss caps on steep (> 32 deg) slopes + scattered boulders. */
function createKarstCrags(world: WorldModel): THREE.Group {
  const g = new THREE.Group()
  g.name = 'KarstLimestoneCrags'
  const rnd = mulberry32(31)
  const rockMat = new THREE.MeshStandardMaterial({ color: '#bdb6a6', roughness: 0.95, flatShading: true })
  const mossMat = new THREE.MeshStandardMaterial({ color: '#5f9a3e', roughness: 0.9, flatShading: true })
  const crags: { x: number; y: number; z: number; s: number; ry: number; sy: number }[] = []
  for (let i = 0; i < 30000 && crags.length < 900; i++) {
    const x = (rnd() - 0.5) * (WORLD_SIZE - 10)
    const z = (rnd() - 0.5) * (WORLD_SIZE - 10)
    const slope = world.getSlope(x, z)
    if (slope < 0.56) continue
    if (world.getWaterKind(x, z) !== null || world.getRoadDistance(x, z) < 12 || world.getBuildingDistance(x, z) < 20) continue
    const zone = world.surfaceZone(x, z)
    if (zone !== 'natural' && zone !== 'shore') continue
    crags.push({ x, y: world.getTerrainHeight(x, z), z, s: 1.6 + rnd() * 3.4, ry: rnd() * 6.28, sy: 1.1 + rnd() * 1.4 })
  }
  // boulders on gentler ground
  for (let i = 0; i < 9000 && crags.length < 1150; i++) {
    const x = (rnd() - 0.5) * (WORLD_SIZE - 10)
    const z = (rnd() - 0.5) * (WORLD_SIZE - 10)
    const slope = world.getSlope(x, z)
    if (slope < 0.25 || slope > 0.56) continue
    if (world.getWaterKind(x, z) !== null || world.getRoadDistance(x, z) < 12 || world.getBuildingDistance(x, z) < 22) continue
    if (world.surfaceZone(x, z) !== 'natural') continue
    crags.push({ x, y: world.getTerrainHeight(x, z) - 0.35, z, s: 0.45 + rnd() * 0.7, ry: rnd() * 6.28, sy: 0.6 })
  }
  const rockGeo = new THREE.DodecahedronGeometry(1, 1)
  const mossGeo = new THREE.DodecahedronGeometry(1, 1).scale(0.86, 0.3, 0.86).translate(0, 0.74, 0)
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, crags.length)
  const moss = new THREE.InstancedMesh(mossGeo, mossMat, crags.length)
  const d = new THREE.Object3D()
  crags.forEach((c, i) => {
    d.position.set(c.x, c.y + c.s * 0.25, c.z)
    d.rotation.set(0, c.ry, 0)
    d.scale.set(c.s, c.s * c.sy, c.s * 0.9)
    d.updateMatrix()
    rocks.setMatrixAt(i, d.matrix)
    moss.setMatrixAt(i, d.matrix)
  })
  rocks.castShadow = rocks.receiveShadow = true
  moss.receiveShadow = true
  rocks.name = 'KarstCragRocks'
  moss.name = 'KarstCragMossCaps'
  rocks.matrixAutoUpdate = moss.matrixAutoUpdate = false
  g.add(rocks, moss)
  return g
}
