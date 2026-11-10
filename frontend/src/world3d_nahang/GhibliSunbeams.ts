import * as THREE from 'three'
import { bindSharedGhibliUniforms, sampleCpuGouacheFbm } from './GhibliMaterials'
import type { GhibliShaderUniforms, NaHangTerrainAccess } from './GhibliMaterials'
import {
  GHIBLI_BREEZE_AND_KOMOREBI_SPEC,
  getSharedHeroKomorebiAnchors,
} from './GhibliBreezeKomorebiSpec'

export interface CanopySunbeamAnchor {
  x: number
  y: number
  z: number
  crownRadiusM: number
  kind: 'broadleaf' | 'hoa_ban' | 'bamboo'
}

export interface KomorebiOpticsConfig {
  maxShaftsHigh: number
  pollenMoteCount: number
  fresnelPower: number
  leafShutterScrollSpeed: number
  groundDappleScale: number
  tyndallMistBoost: number
  rainSuppressionScale: number
  nearFadeStartM: number
  nearFadeEndM: number
  dayColorHex: string
  dayTipHex: string
  goldenSunsetColorHex: string
  goldenSunsetTipHex: string
  dawnColorHex: string
}

const SHARED_KOMOREBI_SPEC = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.komorebi

export const DEFAULT_KOMOREBI_OPTICS: Readonly<KomorebiOpticsConfig> = {
  maxShaftsHigh: SHARED_KOMOREBI_SPEC.maxShaftsHigh,
  pollenMoteCount: SHARED_KOMOREBI_SPEC.pollenMoteCount,
  fresnelPower: SHARED_KOMOREBI_SPEC.fresnelPower,
  leafShutterScrollSpeed: SHARED_KOMOREBI_SPEC.leafShutterScrollSpeed,
  groundDappleScale: SHARED_KOMOREBI_SPEC.groundDappleScale,
  tyndallMistBoost: SHARED_KOMOREBI_SPEC.tyndallMistBoost,
  rainSuppressionScale: SHARED_KOMOREBI_SPEC.rainSuppressionScale,
  nearFadeStartM: SHARED_KOMOREBI_SPEC.nearFadeStartM,
  nearFadeEndM: SHARED_KOMOREBI_SPEC.nearFadeEndM,
  dayColorHex: SHARED_KOMOREBI_SPEC.dayColorHex,
  dayTipHex: SHARED_KOMOREBI_SPEC.dayTipHex,
  goldenSunsetColorHex: SHARED_KOMOREBI_SPEC.goldenSunsetColorHex,
  goldenSunsetTipHex: SHARED_KOMOREBI_SPEC.goldenSunsetTipHex,
  dawnColorHex: SHARED_KOMOREBI_SPEC.dawnColorHex,
}

/**
 * Accepts `NaHangTerrainAccess`, `TerrainSystem` (`sampleRenderedHeight`), or any lightweight
 * `{ getHeightAt(x, z): number }` terrain provider so scene wiring and unit tests decouple cleanly.
 */
export type GhibliSunbeamTerrainSource =
  | NaHangTerrainAccess
  | {
      readonly worldWidthM?: number
      readonly worldDepthM?: number
      sampleRenderedHeight(x: number, z: number): number
      isReservoirWater?(x: number, z: number): boolean
      isTailraceWater?(x: number, z: number): boolean
      getRoadDistance?(x: number, z: number): number
      isStructureFootprint?(x: number, z: number): boolean
    }
  | {
      readonly worldWidthM?: number
      readonly worldDepthM?: number
      getHeightAt(x: number, z: number): number
      isReservoirWater?(x: number, z: number): boolean
      isTailraceWater?(x: number, z: number): boolean
      getRoadDistance?(x: number, z: number): number
      isStructureFootprint?(x: number, z: number): boolean
    }

export interface GhibliSunbeamsOptions {
  terrain: GhibliSunbeamTerrainSource
  sharedUniforms: GhibliShaderUniforms
  anchors: ReadonlyArray<CanopySunbeamAnchor>
  maxShafts?: number
  pollenMoteCount?: number
  optics?: Partial<KomorebiOpticsConfig>
  includeCuratedHeroGroves?: boolean
}

export interface GhibliSunbeamsSystem {
  readonly group: THREE.Group
  readonly shaftMesh: THREE.InstancedMesh
  readonly pollenPoints: THREE.Points
  readonly activeShaftCount: number
  /** Current computed Komorebi shaft visibility factor (`0` at night / heavy rain, `> 0` in sunlit day/sunset/mist) */
  getEffectiveIntensity(): number
  /** Current computed sunlit forest pollen visibility factor (`0` when `uDayFactor <= 0.2`) */
  getCurrentPollenIntensity(): number
  applyQualityTier(tier: 'fast' | 'balanced' | 'high'): void
  update(dt: number, timeSec: number, cameraPos?: THREE.Vector3): void
  dispose(): void
}

const _tmpPos = new THREE.Vector3()
const _tmpQuat = new THREE.Quaternion()
const _tmpEuler = new THREE.Euler()
const _tmpScale = new THREE.Vector3()
const _tmpMatrix = new THREE.Matrix4()
const _tmpColor = new THREE.Color()

function scalarSmoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0
  if (Math.abs(denom) < 1e-7) return x >= edge1 ? 1.0 : 0.0
  const t = x <= edge0 ? 0.0 : x >= edge1 ? 1.0 : (x - edge0) / denom
  return t * t * (3.0 - 2.0 * t)
}

function hash11(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function sampleGroundHeight(terrain: GhibliSunbeamTerrainSource, x: number, z: number): number {
  if ('sampleRenderedHeight' in terrain && typeof terrain.sampleRenderedHeight === 'function') {
    return terrain.sampleRenderedHeight(x, z)
  }
  if ('getTerrainHeight' in terrain && typeof terrain.getTerrainHeight === 'function') {
    return terrain.getTerrainHeight(x, z)
  }
  if ('getHeightAt' in terrain && typeof terrain.getHeightAt === 'function') {
    return terrain.getHeightAt(x, z)
  }
  return 42.0
}

function isWaterAt(terrain: GhibliSunbeamTerrainSource, x: number, z: number): boolean {
  if ('isReservoirWater' in terrain && typeof terrain.isReservoirWater === 'function') {
    if (terrain.isReservoirWater(x, z)) return true
  }
  if ('isTailraceWater' in terrain && typeof terrain.isTailraceWater === 'function') {
    if (terrain.isTailraceWater(x, z)) return true
  }
  return false
}

function getRoadDistanceAt(terrain: GhibliSunbeamTerrainSource, x: number, z: number): number {
  if ('getRoadDistance' in terrain && typeof terrain.getRoadDistance === 'function') {
    return terrain.getRoadDistance(x, z)
  }
  return 999.0
}

function isStructureAt(terrain: GhibliSunbeamTerrainSource, x: number, z: number): boolean {
  if ('isStructureFootprint' in terrain && typeof terrain.isStructureFootprint === 'function') {
    return terrain.isStructureFootprint(x, z)
  }
  return false
}

/**
 * Pure zero-GC scalar evaluation of *Komorebi* sunbeam visibility across diurnal & Northern Vietnam weather states:
 *  - Smoothly gated by `uDayFactor` (`0.0` at moonlit `night` where `uDayFactor = 0.06`)
 *  - Gated by sun elevation `smoothstep(0.06, 0.24, sunDirY)`
 *  - Cleanly suppressed to `0.0` in heavy overcast rain (`tropical_rain` / `monsoon_storm`)
 *  - Lush Tyndall scattering boost in `morning_valley_mist` and sunlit `sun_shower_rainbow`
 *  - Warm crepuscular boost during low-angle `dawn` and `golden_sunset`
 */
export function evaluateKomorebiVisibility(
  dayFactor: number,
  sunDirY: number,
  wetness: number,
  mistDensity: number,
  tyndallMistBoost = DEFAULT_KOMOREBI_OPTICS.tyndallMistBoost,
  rainSuppressionScale = DEFAULT_KOMOREBI_OPTICS.rainSuppressionScale
): number {
  const dayGate = scalarSmoothstep(0.14, 0.48, dayFactor)
  if (dayGate <= 0.0001) return 0.0

  const sunElevGate = scalarSmoothstep(0.06, 0.24, sunDirY)
  if (sunElevGate <= 0.0001) return 0.0

  // Heavy rain & storm overcast suppression: preserves sun_shower_rainbow (wetness ~ 0.48)
  // while fading cleanly to 0.0 in tropical_rain (0.86) and monsoon_storm (1.0)
  const scaledWet = wetness * (rainSuppressionScale / 1.25)
  const rainClear = 1.0 - scalarSmoothstep(0.6, 0.82, scaledWet)
  if (rainClear <= 0.0001) return 0.0

  // Tyndall scattering boost in morning valley mist & sun-shower droplets
  const mistTyndall = scalarSmoothstep(0.08, 0.76, mistDensity) * tyndallMistBoost
  const sunShowerTyndall =
    scalarSmoothstep(0.22, 0.46, wetness) * (1.0 - scalarSmoothstep(0.54, 0.76, wetness)) * 0.34

  // Golden-hour / dawn long-path atmospheric scattering boost
  const crepuscularBoost = (1.0 - scalarSmoothstep(0.28, 0.62, sunDirY)) * 0.26

  return dayGate * sunElevGate * rainClear * (1.0 + mistTyndall + sunShowerTyndall + crepuscularBoost)
}

/**
 * Pure zero-GC scalar evaluation of sunlit forest pollen / spore mote visibility.
 * Glows warm cream-gold ONLY when `uDayFactor > 0.2` and sunlit!
 */
export function evaluatePollenVisibility(
  dayFactor: number,
  sunDirY: number,
  wetness: number
): number {
  if (dayFactor <= 0.2) return 0.0
  const dayGate = scalarSmoothstep(0.2, 0.46, dayFactor)
  const sunElevGate = scalarSmoothstep(0.06, 0.24, sunDirY)
  const dryAirGate = 1.0 - scalarSmoothstep(0.54, 0.8, wetness)
  return dayGate * sunElevGate * dryAirGate
}

/**
 * Pure zero-GC CPU mirror of the vertex shader's `-uSunDirection` ray slant offset.
 * Given normalized `sunDir`, vertical drop `verticalDropM`, and `tFromCanopy ∈ [0, 1]`,
 * writes the exact world displacement from the canopy crown origin into `outOffset`.
 */
export function computeKomorebiShaftAxisOffset(
  sunDir: THREE.Vector3,
  verticalDropM: number,
  tFromCanopy: number,
  outOffset: THREE.Vector3
): THREE.Vector3 {
  const len = Math.hypot(sunDir.x, sunDir.y, sunDir.z) || 1.0
  const sx = sunDir.x / len
  const sy = sunDir.y / len
  const sz = sunDir.z / len
  const denomY = Math.max(sy, 0.24)
  const rayDist = (tFromCanopy * verticalDropM) / denomY
  return outOffset.set(-sx * rayDist, -sy * rayDist, -sz * rayDist)
}

/**
 * Curated hero *Komorebi* grove spots near signature Na Hang landmarks:
 *  1. Tày Watermill Gorge (`tay_watermill_forge`)
 *  2. La Cà Quán Riverside Banyan & Bamboo (`la_ca_quan_cafe`)
 *  3. Nà Tông Stilt Village (`tay_homestead_west_1` / `west_2`)
 *  4. Cây Nêu Meadow Margin (`cay_neu_riverside_festival` & `na_hang_camping`)
 *  5. Tày Foothill Terraces & Dao Sacred Grove (`shan_tuyet_ancient_tea_grove`, `dao_festival_bell_drum`)
 *  6. Hào Nam Cove Slope & South Homesteads
 */
export function buildCuratedHeroKomorebiAnchors(
  terrain: GhibliSunbeamTerrainSource
): CanopySunbeamAnchor[] {
  const worldW = ('worldWidthM' in terrain && terrain.worldWidthM) ? terrain.worldWidthM : 1440.0
  const worldD = ('worldDepthM' in terrain && terrain.worldDepthM) ? terrain.worldDepthM : 1120.0
  const sx = worldW / 1440.0
  const sz = worldD / 1120.0

  const specs: ReadonlyArray<{
    x: number
    z: number
    crownRadiusM: number
    canopyLiftM: number
    kind: CanopySunbeamAnchor['kind']
  }> = [
    // Tày Watermill Gorge canopy backdrop & stream bank
    { x: -644 * sx, z: 220 * sz, crownRadiusM: 7.4, canopyLiftM: 10.5, kind: 'broadleaf' },
    { x: -639 * sx, z: 213 * sz, crownRadiusM: 6.8, canopyLiftM: 9.8, kind: 'broadleaf' },
    { x: -626 * sx, z: 214 * sz, crownRadiusM: 5.6, canopyLiftM: 8.6, kind: 'bamboo' },
    { x: -648 * sx, z: 230 * sz, crownRadiusM: 6.4, canopyLiftM: 9.4, kind: 'hoa_ban' },
    // Nà Tông Stilt Village & Tày Foothill Terraces
    { x: -612 * sx, z: 262 * sz, crownRadiusM: 7.2, canopyLiftM: 10.2, kind: 'broadleaf' },
    { x: -634 * sx, z: 264 * sz, crownRadiusM: 6.0, canopyLiftM: 8.8, kind: 'bamboo' },
    { x: -592 * sx, z: 244 * sz, crownRadiusM: 6.5, canopyLiftM: 9.5, kind: 'hoa_ban' },
    { x: -564 * sx, z: 248 * sz, crownRadiusM: 7.6, canopyLiftM: 10.8, kind: 'broadleaf' },
    { x: -584 * sx, z: 222 * sz, crownRadiusM: 6.8, canopyLiftM: 9.6, kind: 'broadleaf' },
    { x: -614 * sx, z: 236 * sz, crownRadiusM: 6.2, canopyLiftM: 9.2, kind: 'hoa_ban' },
    { x: -632 * sx, z: 244 * sz, crownRadiusM: 7.0, canopyLiftM: 10.0, kind: 'broadleaf' },
    // La Cà Quán Riverside Banyan & Feathered Bamboo Bank
    { x: -536 * sx, z: 395 * sz, crownRadiusM: 7.8, canopyLiftM: 10.8, kind: 'broadleaf' },
    { x: -526 * sx, z: 408 * sz, crownRadiusM: 5.8, canopyLiftM: 8.8, kind: 'bamboo' },
    { x: -541 * sx, z: 421 * sz, crownRadiusM: 6.6, canopyLiftM: 9.6, kind: 'hoa_ban' },
    { x: -522 * sx, z: 388 * sz, crownRadiusM: 7.0, canopyLiftM: 10.0, kind: 'broadleaf' },
    // Cây Nêu Meadow Margin
    { x: -584 * sx, z: 472 * sz, crownRadiusM: 7.2, canopyLiftM: 10.2, kind: 'broadleaf' },
    { x: -594 * sx, z: 462 * sz, crownRadiusM: 6.2, canopyLiftM: 9.0, kind: 'hoa_ban' },
    { x: -572 * sx, z: 486 * sz, crownRadiusM: 5.8, canopyLiftM: 8.6, kind: 'bamboo' },
    // Hào Nam Cove Slope & South QL279 Homestead Groves
    { x: -308 * sx, z: -246 * sz, crownRadiusM: 7.0, canopyLiftM: 10.2, kind: 'broadleaf' },
    { x: -332 * sx, z: -268 * sz, crownRadiusM: 6.2, canopyLiftM: 9.2, kind: 'hoa_ban' },
    { x: -384 * sx, z: 416 * sz, crownRadiusM: 7.2, canopyLiftM: 10.4, kind: 'broadleaf' },
    { x: -414 * sx, z: 422 * sz, crownRadiusM: 6.0, canopyLiftM: 8.8, kind: 'bamboo' },
  ]

  const out: CanopySunbeamAnchor[] = []
  const sharedHeroAnchors = getSharedHeroKomorebiAnchors((ax, az) =>
    sampleGroundHeight(terrain, ax * sx, az * sz)
  )
  for (let i = 0; i < sharedHeroAnchors.length; i++) {
    const sh = sharedHeroAnchors[i]
    const wx = sh.x * sx
    const wz = sh.z * sz
    if (isWaterAt(terrain, wx, wz)) continue
    if (getRoadDistanceAt(terrain, wx, wz) < 7.5) continue
    if (isStructureAt(terrain, wx, wz)) continue
    out.push({
      x: wx,
      y: sh.y,
      z: wz,
      crownRadiusM: sh.crownRadiusM,
      kind: sh.kind,
    })
  }
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i]
    if (isWaterAt(terrain, s.x, s.z)) continue
    if (getRoadDistanceAt(terrain, s.x, s.z) < 7.5) continue
    if (isStructureAt(terrain, s.x, s.z)) continue
    const groundY = sampleGroundHeight(terrain, s.x, s.z)
    out.push({
      x: s.x,
      y: groundY + s.canopyLiftM,
      z: s.z,
      crownRadiusM: s.crownRadiusM,
      kind: s.kind,
    })
  }
  return out
}

/**
 * Builds a 3-vane crossed, gently curved tapered ribbon-cone cluster geometry:
 *  - 3 open cylindrical-arc shells at `0°`, `60°`, and `120°` azimuth so shafts read volumetrically from 360°
 *  - Flared perspective taper from `0.54` inside the leaf crown (`uv.y = 1`) to `1.12` near the forest floor (`uv.y = 0`)
 *  - Smooth outward radial normals across each curved arc so view-normal Fresnel + UV bell fade guarantee ZERO hard polygon edges!
 */
function buildKomorebiShaftClusterGeometry(): THREE.BufferGeometry {
  const vaneCount = 3
  const cols = 4
  const rows = 6
  const vertsPerVane = (cols + 1) * (rows + 1)
  const indicesPerVane = cols * rows * 6

  const positions = new Float32Array(vaneCount * vertsPerVane * 3)
  const normals = new Float32Array(vaneCount * vertsPerVane * 3)
  const uvs = new Float32Array(vaneCount * vertsPerVane * 2)
  const vaneSeeds = new Float32Array(vaneCount * vertsPerVane)
  const indices = new Uint16Array(vaneCount * indicesPerVane)

  const arcSpanRad = 0.74 // ~42.4° gentle curved shell arc per vane
  let vPtr = 0
  let iPtr = 0

  for (let vane = 0; vane < vaneCount; vane++) {
    const baseVertex = vane * vertsPerVane
    const baseAngle = (vane * Math.PI) / 3.0 + (vane === 1 ? 0.14 : vane === 2 ? -0.11 : 0.0)
    const vaneSeed = vane * 0.37 + 0.13
    const radialOffset = (vane - 1) * 0.11
    const widthVar = vane === 0 ? 1.04 : vane === 1 ? 0.92 : 0.98
    const cosBase = Math.cos(baseAngle)
    const sinBase = Math.sin(baseAngle)

    for (let r = 0; r <= rows; r++) {
      const v = r / rows // 0 = ground bottom, 1 = canopy top
      const taperRadius = (1.12 * (1.0 - v) + 0.54 * v) * widthVar

      for (let c = 0; c <= cols; c++) {
        const u = c / cols // 0..1 across ribbon width
        const centeredU = u - 0.5
        // Curved open ribbon shell: centered chord across baseAngle with gentle outward bow
        const localArcAngle = centeredU * arcSpanRad
        const chordX = centeredU * 2.0 * taperRadius
        const arcBowZ = (Math.cos(localArcAngle) - Math.cos(arcSpanRad * 0.5)) * taperRadius * 1.35 + radialOffset

        const lx = chordX * cosBase - arcBowZ * sinBase
        const lz = chordX * sinBase + arcBowZ * cosBase

        // Smoothly curved outward normal so grazing edges feather cleanly via Fresnel
        const nLocalX = Math.sin(localArcAngle * 1.15)
        const nLocalZ = Math.cos(localArcAngle * 1.15)
        const nx = nLocalX * cosBase - nLocalZ * sinBase
        const nz = nLocalX * sinBase + nLocalZ * cosBase

        const p3 = vPtr * 3
        positions[p3] = lx
        positions[p3 + 1] = v
        positions[p3 + 2] = lz

        normals[p3] = nx
        normals[p3 + 1] = 0.0
        normals[p3 + 2] = nz

        const p2 = vPtr * 2
        uvs[p2] = u
        uvs[p2 + 1] = v

        vaneSeeds[vPtr] = vaneSeed
        vPtr++
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = baseVertex + r * (cols + 1) + c
        const b = a + 1
        const d = a + (cols + 1)
        const e = d + 1
        indices[iPtr++] = a
        indices[iPtr++] = b
        indices[iPtr++] = d
        indices[iPtr++] = b
        indices[iPtr++] = e
        indices[iPtr++] = d
      }
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setAttribute('aVaneSeed', new THREE.BufferAttribute(vaneSeeds, 1))
  geom.setIndex(new THREE.BufferAttribute(indices, 1))
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 75, 0), 1600)
  return geom
}

function createKomorebiShaftMaterial(
  sharedUniforms: GhibliShaderUniforms,
  optics: KomorebiOpticsConfig
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uKomorebiTime: { value: 0.0 },
    uSunbeamVisibility: { value: 1.0 },
    uFresnelPower: { value: optics.fresnelPower },
    uLeafShutterSpeed: { value: optics.leafShutterScrollSpeed },
    uNearFadeStart: { value: optics.nearFadeStartM },
    uNearFadeEnd: { value: optics.nearFadeEndM },
    uColDayCore: { value: new THREE.Color(optics.dayColorHex) },
    uColDayTip: { value: new THREE.Color(optics.dayTipHex) },
    uColSunsetCore: { value: new THREE.Color(optics.goldenSunsetColorHex) },
    uColSunsetTip: { value: new THREE.Color(optics.goldenSunsetTipHex) },
    uColDawnCore: { value: new THREE.Color(optics.dawnColorHex) },
    uObserverPos: { value: new THREE.Vector3(0, 80, 0) },
    uHasObserverOverride: { value: 0.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangKomorebiSunbeamShafts',
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      attribute float aVaneSeed;
      attribute vec4 aShaftMeta; // [phaseSeed, intensityWeight, canopyKind01, yawRad]
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying float vCamDist;
      varying float vRayPhase;
      varying float vIntensityWeight;
      varying float vCanopyKind;
      varying vec3 vInstanceTint;

      uniform vec3 uSunDirection;
      uniform vec3 uObserverPos;
      uniform float uHasObserverOverride;

      void main() {
        vUv = uv;
        vRayPhase = aShaftMeta.x + aVaneSeed;
        vIntensityWeight = aShaftMeta.y;
        vCanopyKind = aShaftMeta.z;

        #ifdef USE_INSTANCING_COLOR
          vInstanceTint = instanceColor;
        #else
          vInstanceTint = vec3(1.0);
        #endif

        // Instance matrix encodes canopy crown anchor in translation and (radiusXZ, verticalDropM, radiusXZ) in scale
        vec3 canopyOrigin = vec3(0.0);
        float radiusXZ = 3.2;
        float verticalDropM = 10.0;
        #ifdef USE_INSTANCING
          canopyOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          radiusXZ = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
          verticalDropM = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
        #endif
        vec3 worldCanopyOrigin = (modelMatrix * vec4(canopyOrigin, 1.0)).xyz;

        // Slant every shaft strictly parallel to -uSunDirection from canopy crown down to ground!
        vec3 sunDir = normalize(uSunDirection);
        float safeSunY = max(sunDir.y, 0.24);
        float tFromCanopy = 1.0 - uv.y;
        float rayLength = (tFromCanopy * verticalDropM) / safeSunY;
        vec3 rayAxisVec = -sunDir * rayLength;

        // Orthonormal cross-section basis perpendicular to -sunDir so low sunset shafts never pancake!
        vec3 rayDir = normalize(vec3(-sunDir.x, -safeSunY, -sunDir.z));
        vec3 refUp = abs(rayDir.y) < 0.94 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 basisU0 = normalize(cross(refUp, rayDir));
        vec3 basisV0 = cross(rayDir, basisU0);

        float cYaw = cos(aShaftMeta.w);
        float sYaw = sin(aShaftMeta.w);
        vec3 basisU = basisU0 * cYaw + basisV0 * sYaw;
        vec3 basisV = -basisU0 * sYaw + basisV0 * cYaw;

        vec3 crossOffset = (basisU * position.x + basisV * position.z) * radiusXZ;
        vec3 worldPos = worldCanopyOrigin + rayAxisVec + crossOffset;

        vWorldNormal = normalize(basisU * normal.x + basisV * normal.z);
        vec3 activeCamPos = uHasObserverOverride > 0.5 ? uObserverPos : cameraPosition;
        vec3 toCam = activeCamPos - worldPos;
        vCamDist = length(toCam);
        vViewDir = toCam / max(vCamDist, 0.001);

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying float vCamDist;
      varying float vRayPhase;
      varying float vIntensityWeight;
      varying float vCanopyKind;
      varying vec3 vInstanceTint;

      uniform float uKomorebiTime;
      uniform float uSunbeamVisibility;
      uniform float uFresnelPower;
      uniform float uLeafShutterSpeed;
      uniform float uNearFadeStart;
      uniform float uNearFadeEnd;
      uniform vec3 uColDayCore;
      uniform vec3 uColDayTip;
      uniform vec3 uColSunsetCore;
      uniform vec3 uColSunsetTip;
      uniform vec3 uColDawnCore;

      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform float uDayFactor;
      uniform float uWindStrength;
      uniform vec2 uWindDir;
      uniform sampler2D uNoiseLut;

      void main() {
        if (uSunbeamVisibility <= 0.002) discard;

        // 1. Cylindrical/Normal Fresnel edge feather + Horizontal UV bell-curve + Canopy/Ground taper
        float viewAlign = clamp(abs(dot(normalize(vViewDir), normalize(vWorldNormal))), 0.0, 1.0);
        float fresnelFeather = pow(viewAlign, uFresnelPower);
        float horizBell = pow(max(sin(vUv.x * 3.14159265), 0.0), 1.8);
        float vertEnvelope = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));

        // 2. Camera near-proximity & far-horizon fade (never clips harshly when walking through a grove!)
        float nearFade = smoothstep(uNearFadeStart, uNearFadeEnd, vCamDist);
        float farFade = 1.0 - smoothstep(330.0, 620.0, vCamDist);

        float geomMask = fresnelFeather * horizBell * vertEnvelope * nearFade * farFade;
        if (geomMask <= 0.0015) discard;

        // 3. Animated Multi-Frequency Canopy Leaf-Gap Shuttering (scrolling along uWindDir * uKomorebiTime)
        vec2 windNorm = normalize(uWindDir + vec2(0.0001));
        float scrollRate = uLeafShutterSpeed * (0.62 + 0.78 * uWindStrength);
        vec2 windScroll = windNorm * (uKomorebiTime * scrollRate);

        // Bamboo groves have finer feathery culm-leaf streaks; broadleaf & Hoa Ban have broader painterly rays
        float streakFreq = mix(2.35, 3.65, step(0.75, vCanopyKind));
        vec2 gapUvCoarse = vec2(vUv.x * streakFreq + vRayPhase * 1.7, vRayPhase * 0.83) + windScroll * 0.055;
        vec2 gapUvFine = vec2(vUv.x * (streakFreq * 2.15) - vRayPhase * 2.3, vUv.y * 0.28 + vRayPhase) - windScroll * 0.095;

        float coarseGap = texture2D(uNoiseLut, gapUvCoarse).g;
        float fineGap = texture2D(uNoiseLut, gapUvFine).r;
        float brushTooth =
          vCamDist < 140.0
            ? texture2D(uNoiseLut, vec2(vUv.x * 4.2, vUv.y * 1.9) + windScroll * 0.025).b
            : 0.5;

        float leafShutter = smoothstep(0.26, 0.76, coarseGap * 0.62 + fineGap * 0.38);
        float painterlyStreaks = (0.38 + 0.62 * leafShutter) * (0.86 + 0.24 * brushTooth);

        // 4. Studio Ghibli Diurnal Color Script:
        //    Midday: warm ivory-chartreuse (#fff6cf -> #d8eb8a)
        //    Dawn / Golden Sunset: dramatic warm apricot-gold (#ffd089 -> #ffb35c)
        vec3 sunDir = normalize(uSunDirection);
        float lowSunMix = 1.0 - smoothstep(0.30, 0.60, clamp(sunDir.y, 0.0, 1.0));
        // Distinguish dawn (+X sun) vs golden_sunset (-X sun) subtly while honoring live uSunColor
        float dawnWeight = clamp(sunDir.x * 0.5 + 0.5, 0.0, 1.0) * lowSunMix;
        vec3 lowCore = mix(uColSunsetCore, uColDawnCore, dawnWeight * 0.55);
        vec3 lowTip = mix(uColSunsetTip, uColSunsetCore, dawnWeight * 0.38);

        vec3 coreTint = mix(uColDayCore, lowCore, lowSunMix);
        vec3 lowerTint = mix(uColDayTip, lowTip, lowSunMix);
        vec3 rayCol = mix(lowerTint, coreTint, smoothstep(0.12, 0.84, vUv.y));
        rayCol = mix(rayCol, uSunColor, 0.24) * vInstanceTint;

        // Forward-scattering silver-gold Mie lift when looking generally toward the sun
        float forwardMie = pow(max(dot(-normalize(vViewDir), sunDir), 0.0), 3.0);
        rayCol *= 1.0 + forwardMie * 0.28;

        float alpha = geomMask * painterlyStreaks * vIntensityWeight * uSunbeamVisibility * (0.165 + 0.065 * lowSunMix);
        alpha = clamp(alpha, 0.0, 0.28);
        if (alpha <= 0.001) discard;

        gl_FragColor = vec4(rayCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * Builds ~260 zero-GC GPU-animated sunlit forest pollen / spore motes suspended beneath canopy crowns.
 * Drifts lazily along `uWindDir` with gentle sinusoidal float and glows warm cream-gold ONLY in daytime sunlight.
 */
function buildSunlitForestPollen(
  terrain: GhibliSunbeamTerrainSource,
  sharedUniforms: GhibliShaderUniforms,
  selectedAnchors: ReadonlyArray<CanopySunbeamAnchor>,
  moteCount: number
): {
  points: THREE.Points
  material: THREE.ShaderMaterial
  totalCount: number
} {
  const safeCount = Math.max(0, Math.floor(moteCount))
  const allocCount = Math.max(1, safeCount)
  const positions = new Float32Array(allocCount * 3)
  const moteMeta = new Float32Array(allocCount * 4) // [phase, speed, driftSpanM, sizeScale]

  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity

  const anchorLen = selectedAnchors.length
  for (let i = 0; i < allocCount; i++) {
    if (anchorLen === 0 || i >= safeCount) {
      positions[i * 3 + 1] = -9999.0
      continue
    }
    const anchor = selectedAnchors[i % anchorLen]
    const h1 = hash11(i * 1.93 + 7.1)
    const h2 = hash11(i * 3.47 + 19.4)
    const h3 = hash11(i * 5.11 + 43.8)

    const angle = h1 * Math.PI * 2.0
    const dist = Math.sqrt(h2) * Math.max(2.4, anchor.crownRadiusM * 1.15)
    const px = anchor.x + Math.cos(angle) * dist
    const pz = anchor.z + Math.sin(angle) * dist
    const groundY = sampleGroundHeight(terrain, px, pz)
    const maxFloatH = Math.max(2.6, Math.min(7.2, anchor.y - groundY - 0.6))
    const py = groundY + 1.05 + h3 * maxFloatH

    if (px < minX) minX = px
    if (px > maxX) maxX = px
    if (py < minY) minY = py
    if (py > maxY) maxY = py
    if (pz < minZ) minZ = pz
    if (pz > maxZ) maxZ = pz

    const i3 = i * 3
    positions[i3] = px
    positions[i3 + 1] = py
    positions[i3 + 2] = pz

    const i4 = i * 4
    moteMeta[i4] = h1 * Math.PI * 2.0
    moteMeta[i4 + 1] = 0.65 + h2 * 0.7
    moteMeta[i4 + 2] = 4.5 + h3 * 5.5
    moteMeta[i4 + 3] = 0.72 + h1 * 0.62
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('aPollenMeta', new THREE.BufferAttribute(moteMeta, 4))
  geom.setDrawRange(0, safeCount)
  if (safeCount > 0 && anchorLen > 0 && Number.isFinite(minX)) {
    const cx = 0.5 * (minX + maxX)
    const cy = 0.5 * (minY + maxY)
    const cz = 0.5 * (minZ + maxZ)
    const halfDiag = 0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ)
    geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), halfDiag + 14.0)
  } else {
    geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 75, 0), 1600)
  }

  const uniforms: Record<string, THREE.IUniform> = {
    uKomorebiTime: { value: 0.0 },
    uPollenVisibility: { value: 1.0 },
    uColPollenDay: { value: new THREE.Color('#fff5c4') },
    uColPollenSunset: { value: new THREE.Color('#ffd07a') },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  const material = new THREE.ShaderMaterial({
    name: 'NaHangSunlitForestPollen',
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    vertexShader: /* glsl */ `
      attribute vec4 aPollenMeta; // [phase, speed, driftSpanM, sizeScale]
      varying float vTwinkle;
      varying float vDistFade;
      varying float vWarmMix;

      uniform float uKomorebiTime;
      uniform float uWindStrength;
      uniform vec2 uWindDir;
      uniform vec3 uSunDirection;

      void main() {
        float phase = aPollenMeta.x;
        float speed = aPollenMeta.y;
        float span = max(2.0, aPollenMeta.z);
        float sizeScale = aPollenMeta.w;

        vec2 windNorm = normalize(uWindDir + vec2(0.0001));
        vec2 perpWind = vec2(-windNorm.y, windNorm.x);

        // Bounded lazy breeze drift within each grove's sunlit understory airspace (zero global runaway!)
        float windTravel = mod(uKomorebiTime * (0.42 + 0.95 * uWindStrength) * speed + phase * 2.0, span) - span * 0.5;
        float crossSway = sin(uKomorebiTime * 0.68 * speed + phase * 1.9) * 1.35;
        float gentleFloatY =
          sin(uKomorebiTime * 0.84 * speed + phase * 2.3) * 0.58 +
          mod(uKomorebiTime * 0.16 * speed + phase, 1.4) - 0.7;

        vec3 worldPos = position;
        worldPos.xz += windNorm * windTravel + perpWind * crossSway;
        worldPos.y += gentleFloatY;

        // Soft Komorebi twinkle as each pollen mote drifts through sun-dappled leaf gaps
        float sunBeamWave = sin(dot(worldPos.xz, windNorm) * 0.85 - uKomorebiTime * 1.35 + phase * 3.1);
        vTwinkle = (0.45 + 0.55 * max(0.0, sunBeamWave)) * (0.68 + 0.32 * sin(uKomorebiTime * 2.1 * speed + phase * 4.7));
        vWarmMix = 1.0 - smoothstep(0.30, 0.62, clamp(normalize(uSunDirection).y, 0.0, 1.0));

        vec4 mvPos = viewMatrix * modelMatrix * vec4(worldPos, 1.0);
        float camDist = max(-mvPos.z, 1.0);
        vDistFade = smoothstep(0.8, 3.2, camDist) * (1.0 - smoothstep(95.0, 185.0, camDist));

        gl_PointSize = clamp(155.0 / max(camDist, 4.5), 2.0, 9.5) * sizeScale;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vTwinkle;
      varying float vDistFade;
      varying float vWarmMix;

      uniform float uPollenVisibility;
      uniform vec3 uColPollenDay;
      uniform vec3 uColPollenSunset;
      uniform vec3 uSunColor;

      void main() {
        if (uPollenVisibility <= 0.002 || vDistFade <= 0.005) discard;
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        if (d > 1.0) discard;

        // Soft circular gouache spore core + warm halo (zero square pixels!)
        float gouacheDisc = pow(1.0 - d, 2.25);
        float alpha = gouacheDisc * vTwinkle * vDistFade * uPollenVisibility * 0.68;
        if (alpha <= 0.002) discard;

        vec3 moteCol = mix(uColPollenDay, uColPollenSunset, vWarmMix);
        moteCol = mix(moteCol, uSunColor, 0.25);

        gl_FragColor = vec4(moteCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })

  const points = new THREE.Points(geom, material)
  points.name = 'NaHangKomorebiPollenPoints'
  points.frustumCulled = safeCount > 0 && anchorLen > 0
  points.renderOrder = 6

  return { points, material, totalCount: safeCount }
}

/**
 * Creates the Studio Ghibli *Komorebi* Volumetric Canopy Sunbeams & Sunlit Forest Pollen System:
 *  - Selects up to `maxShafts` (`~120–136`) well-spaced broadleaf, Hoa Ban & bamboo canopy anchors
 *    prioritizing curated hero groves (Tày Watermill, La Cà Quán, Nà Tông, Cây Nêu, Foothill Terraces)
 *  - Renders 3-vane curved tapered volumetric sunbeams slanting strictly parallel to `-uSunDirection`
 *  - Animates leaf-gap shuttering & 260 sunlit pollen motes on the GPU with **zero per-frame GC**!
 */
export function createGhibliSunbeams(options: GhibliSunbeamsOptions): GhibliSunbeamsSystem {
  const { terrain, sharedUniforms } = options
  const optics: KomorebiOpticsConfig = {
    ...DEFAULT_KOMOREBI_OPTICS,
    ...(options.optics ?? {}),
  }

  const maxShafts = Math.max(0, Math.floor(options.maxShafts ?? optics.maxShaftsHigh))
  const pollenMoteCount = Math.max(0, Math.floor(options.pollenMoteCount ?? optics.pollenMoteCount))

  const worldW = ('worldWidthM' in terrain && terrain.worldWidthM) ? terrain.worldWidthM : 0
  const worldD = ('worldDepthM' in terrain && terrain.worldDepthM) ? terrain.worldDepthM : 0
  const useHeroGroves =
    options.includeCuratedHeroGroves ?? (worldW >= 800 && worldD >= 700 && maxShafts >= 24)

  const selectedAnchors: CanopySunbeamAnchor[] = []
  const minSpacingSq = 5.2 * 5.2

  const tryAppendAnchor = (candidate: CanopySunbeamAnchor): void => {
    if (selectedAnchors.length >= maxShafts) return
    if (!Number.isFinite(candidate.x) || !Number.isFinite(candidate.z) || !Number.isFinite(candidate.y)) {
      return
    }
    if (isWaterAt(terrain, candidate.x, candidate.z)) return
    if (getRoadDistanceAt(terrain, candidate.x, candidate.z) < 7.2) return

    for (let i = 0; i < selectedAnchors.length; i++) {
      const prev = selectedAnchors[i]
      const dx = candidate.x - prev.x
      const dz = candidate.z - prev.z
      if (dx * dx + dz * dz < minSpacingSq) return
    }
    selectedAnchors.push(candidate)
  }

  if (useHeroGroves) {
    const heroAnchors = buildCuratedHeroKomorebiAnchors(terrain)
    for (let i = 0; i < heroAnchors.length; i++) {
      tryAppendAnchor(heroAnchors[i])
    }
  }

  // Deterministically stride across input canopy anchors so coverage spans all forest groves evenly
  const inputAnchors = options.anchors
  if (inputAnchors.length > 0 && selectedAnchors.length < maxShafts) {
    const remainingSlots = maxShafts - selectedAnchors.length
    const stride = Math.max(1, Math.floor(inputAnchors.length / Math.max(1, remainingSlots)))
    for (let pass = 0; pass < stride && selectedAnchors.length < maxShafts; pass++) {
      for (let i = pass; i < inputAnchors.length && selectedAnchors.length < maxShafts; i += stride) {
        tryAppendAnchor(inputAnchors[i])
      }
    }
  }

  const totalShaftCount = selectedAnchors.length
  const allocShaftCount = Math.max(1, totalShaftCount)

  const shaftGeom = buildKomorebiShaftClusterGeometry()
  const shaftMetaArray = new Float32Array(allocShaftCount * 4)
  shaftGeom.setAttribute('aShaftMeta', new THREE.InstancedBufferAttribute(shaftMetaArray, 4))

  const shaftMat = createKomorebiShaftMaterial(sharedUniforms, optics)
  const shaftMesh = new THREE.InstancedMesh(shaftGeom, shaftMat, allocShaftCount)
  shaftMesh.name = 'NaHangKomorebiSunbeamShaftMesh'
  shaftMesh.castShadow = false
  shaftMesh.receiveShadow = false
  shaftMesh.frustumCulled = totalShaftCount > 0
  shaftMesh.matrixAutoUpdate = false
  shaftMesh.renderOrder = 5

  const anchorXZ = new Float32Array(totalShaftCount * 2)
  let minShaftX = Infinity
  let minShaftY = Infinity
  let minShaftZ = Infinity
  let maxShaftX = -Infinity
  let maxShaftY = -Infinity
  let maxShaftZ = -Infinity

  // Subtle botanical tint inflections per canopy species (warm cream, Hoa Ban blush-ivory, bamboo jade-gold)
  const colBroadleafTint = new THREE.Color('#fffbe8')
  const colHoaBanTint = new THREE.Color('#fff0ec')
  const colBambooTint = new THREE.Color('#f1f9cf')

  for (let i = 0; i < totalShaftCount; i++) {
    const a = selectedAnchors[i]
    const fbm = sampleCpuGouacheFbm(a.x * 0.07 + 3.1, a.z * 0.07 - 5.4)
    const groundCenter = sampleGroundHeight(terrain, a.x, a.z)
    const probeM = 7.5
    const minLocalGround = Math.min(
      groundCenter,
      sampleGroundHeight(terrain, a.x + probeM, a.z),
      sampleGroundHeight(terrain, a.x - probeM, a.z),
      sampleGroundHeight(terrain, a.x, a.z + probeM),
      sampleGroundHeight(terrain, a.x, a.z - probeM)
    )

    const minCanopyLift =
      a.kind === 'bamboo'
        ? Math.max(5.2, a.crownRadiusM * 1.15)
        : a.kind === 'hoa_ban'
          ? Math.max(5.8, a.crownRadiusM * 1.1)
          : Math.max(6.8, a.crownRadiusM * 1.12)

    const canopyOriginY = Math.max(a.y, groundCenter + minCanopyLift) + a.crownRadiusM * 0.28
    const verticalDropM = Math.max(5.0, canopyOriginY - minLocalGround + 1.6)
    const shaftRadiusXZ = Math.max(1.85, Math.min(5.6, a.crownRadiusM * (0.48 + 0.16 * fbm)))
    const yaw = hash11(i * 2.71 + 11.3) * Math.PI * 2.0

    anchorXZ[i * 2] = a.x
    anchorXZ[i * 2 + 1] = a.z
    if (a.x < minShaftX) minShaftX = a.x
    if (a.x > maxShaftX) maxShaftX = a.x
    if (minLocalGround < minShaftY) minShaftY = minLocalGround
    if (canopyOriginY > maxShaftY) maxShaftY = canopyOriginY
    if (a.z < minShaftZ) minShaftZ = a.z
    if (a.z > maxShaftZ) maxShaftZ = a.z

    _tmpPos.set(a.x, canopyOriginY, a.z)
    _tmpEuler.set(0, 0, 0)
    _tmpQuat.setFromEuler(_tmpEuler)
    _tmpScale.set(shaftRadiusXZ, verticalDropM, shaftRadiusXZ)
    _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale)
    shaftMesh.setMatrixAt(i, _tmpMatrix)

    if (a.kind === 'hoa_ban') {
      _tmpColor.copy(colHoaBanTint)
    } else if (a.kind === 'bamboo') {
      _tmpColor.copy(colBambooTint)
    } else {
      _tmpColor.copy(colBroadleafTint)
    }
    shaftMesh.setColorAt(i, _tmpColor)

    const i4 = i * 4
    shaftMetaArray[i4] = hash11(i * 1.37 + 4.9) * 10.0 // phaseSeed
    shaftMetaArray[i4 + 1] = 0.82 + fbm * 0.36 // intensityWeight
    shaftMetaArray[i4 + 2] = a.kind === 'bamboo' ? 1.0 : a.kind === 'hoa_ban' ? 0.5 : 0.0
    shaftMetaArray[i4 + 3] = yaw
  }

  shaftMesh.count = totalShaftCount
  shaftMesh.instanceMatrix.needsUpdate = true
  if (shaftMesh.instanceColor) shaftMesh.instanceColor.needsUpdate = true
  ;(shaftGeom.attributes.aShaftMeta as THREE.InstancedBufferAttribute).needsUpdate = true
  if (totalShaftCount > 0 && Number.isFinite(minShaftX)) {
    const cx = 0.5 * (minShaftX + maxShaftX)
    const cy = 0.5 * (minShaftY + maxShaftY)
    const cz = 0.5 * (minShaftZ + maxShaftZ)
    const halfDiag = 0.5 * Math.hypot(maxShaftX - minShaftX, maxShaftY - minShaftY, maxShaftZ - minShaftZ)
    shaftGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), halfDiag + 55.0)
  }
  shaftMesh.updateMatrix()

  const {
    points: pollenPoints,
    material: pollenMat,
    totalCount: totalPollenCount,
  } = buildSunlitForestPollen(terrain, sharedUniforms, selectedAnchors, pollenMoteCount)

  const group = new THREE.Group()
  group.name = 'NaHangGhibliKomorebiSystem'
  group.add(shaftMesh, pollenPoints)
  group.matrixAutoUpdate = false
  group.updateMatrix()

  let activeTierShaftCount = totalShaftCount
  let activeTierPollenCount = totalPollenCount
  let currentShaftVisibility = 0.0
  let currentPollenVisibility = 0.0

  const syncUniformsZeroGC = (timeSec: number, cameraPos?: THREE.Vector3): void => {
    const sunDir = sharedUniforms.uSunDirection.value
    const sunLen = Math.hypot(sunDir.x, sunDir.y, sunDir.z) || 1.0
    const normSunY = sunDir.y / sunLen
    const dayFactor = sharedUniforms.uDayFactor.value
    const wetness = sharedUniforms.uWetness.value
    const mistDensity = sharedUniforms.uMistDensity.value

    currentShaftVisibility = evaluateKomorebiVisibility(
      dayFactor,
      normSunY,
      wetness,
      mistDensity,
      optics.tyndallMistBoost,
      optics.rainSuppressionScale
    )
    currentPollenVisibility = evaluatePollenVisibility(dayFactor, normSunY, wetness)

    shaftMat.uniforms.uKomorebiTime.value = timeSec
    shaftMat.uniforms.uSunbeamVisibility.value = currentShaftVisibility
    let minAnchorDistSq = 0.0
    if (cameraPos) {
      ;(shaftMat.uniforms.uObserverPos.value as THREE.Vector3).copy(cameraPos)
      shaftMat.uniforms.uHasObserverOverride.value = 1.0
      if (activeTierShaftCount > 0) {
        minAnchorDistSq = Infinity
        const cx = cameraPos.x
        const cz = cameraPos.z
        for (let i = 0; i < activeTierShaftCount; i++) {
          const dx = cx - anchorXZ[i * 2]
          const dz = cz - anchorXZ[i * 2 + 1]
          const dSq = dx * dx + dz * dz
          if (dSq < minAnchorDistSq) minAnchorDistSq = dSq
        }
      }
    } else {
      shaftMat.uniforms.uHasObserverOverride.value = 0.0
    }

    pollenMat.uniforms.uKomorebiTime.value = timeSec
    pollenMat.uniforms.uPollenVisibility.value = currentPollenVisibility

    const shaftInRange = !cameraPos || minAnchorDistSq <= 630.0 * 630.0
    const pollenInRange = !cameraPos || minAnchorDistSq <= 195.0 * 195.0
    shaftMesh.visible = activeTierShaftCount > 0 && currentShaftVisibility > 0.002 && shaftInRange
    pollenPoints.visible =
      activeTierPollenCount > 0 && currentPollenVisibility > 0.002 && pollenInRange
  }

  const applyQualityTier = (tier: 'fast' | 'balanced' | 'high'): void => {
    const ratio =
      tier === 'high'
        ? 1.0
        : tier === 'balanced'
          ? SHARED_KOMOREBI_SPEC.balancedScale
          : SHARED_KOMOREBI_SPEC.fastScale
    activeTierShaftCount =
      totalShaftCount === 0 ? 0 : Math.max(1, Math.min(totalShaftCount, Math.round(totalShaftCount * ratio)))
    activeTierPollenCount =
      totalPollenCount === 0 ? 0 : Math.max(1, Math.min(totalPollenCount, Math.round(totalPollenCount * ratio)))

    shaftMesh.count = activeTierShaftCount
    pollenPoints.geometry.setDrawRange(0, activeTierPollenCount)
    syncUniformsZeroGC(shaftMat.uniforms.uKomorebiTime.value as number)
  }

  // Initialize visibility on frame 0
  syncUniformsZeroGC(sharedUniforms.uTime.value)

  const update = (_dt: number, timeSec: number, cameraPos?: THREE.Vector3): void => {
    syncUniformsZeroGC(timeSec, cameraPos)
  }

  const dispose = (): void => {
    shaftGeom.dispose()
    shaftMat.dispose()
    pollenPoints.geometry.dispose()
    pollenMat.dispose()
  }

  return {
    group,
    shaftMesh,
    pollenPoints,
    get activeShaftCount(): number {
      return activeTierShaftCount
    },
    getEffectiveIntensity: () => currentShaftVisibility,
    getCurrentPollenIntensity: () => currentPollenVisibility,
    applyQualityTier,
    update,
    dispose,
  }
}
