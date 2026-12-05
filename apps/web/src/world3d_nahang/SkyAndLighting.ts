import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from './contracts'
import type { DiurnalPresetId, NaHangWeatherId } from './contracts'
import {
  bindSharedGhibliUniforms,
  MAX_NOCTURNAL_LANTERNS,
  sampleCpuGouacheFbm,
} from './GhibliMaterials'
import type { GhibliShaderUniforms, NaHangTerrainAccess } from './GhibliMaterials'
import { GHIBLI_BREEZE_AND_KOMOREBI_SPEC } from './GhibliBreezeKomorebiSpec'

export interface SkyAndLightingOptions {
  sharedUniforms: GhibliShaderUniforms
  terrain?: NaHangTerrainAccess
  initialDiurnal?: DiurnalPresetId
  initialWeather?: NaHangWeatherId
  enableShadows?: boolean
  shadowMapSize?: number
}

export interface SkyAndLightingSystem {
  readonly group: THREE.Group
  readonly sunLight: THREE.DirectionalLight
  readonly hemiLight: THREE.HemisphereLight
  readonly skyBounceLight: THREE.DirectionalLight
  readonly skyDomeMesh: THREE.Mesh
  readonly cloudsGroup: THREE.Group
  readonly rainLines: THREE.LineSegments
  readonly firefliesPoints: THREE.Points
  getDiurnalPreset(): DiurnalPresetId
  getWeather(): NaHangWeatherId
  getNocturnalFactor(): number
  getRainIntensity(): number
  getLightningFlash(): number
  setDiurnalPreset(preset: DiurnalPresetId, immediate?: boolean): void
  setWeather(weather: NaHangWeatherId, immediate?: boolean): void
  registerNocturnalMaterials(
    materials: ReadonlyArray<THREE.MeshStandardMaterial>,
    maxEmissiveIntensity?: number
  ): void
  registerNocturnalPointLight(light: THREE.PointLight, maxIntensity?: number): void
  registerNocturnalLantern(
    pos: THREE.Vector3,
    colorHex: number | THREE.ColorRepresentation,
    baseIntensity?: number,
    radius?: number
  ): void
  syncShadowCameraToFocus(focus: THREE.Vector3, force?: boolean): boolean
  applyQualityTier(tier: 'fast' | 'balanced' | 'high'): void
  update(dt: number, timeSec: number, cameraFocus?: THREE.Vector3): void
  dispose(): void
}

interface DiurnalSpec {
  sunDirection: readonly [number, number, number]
  sunColor: string
  sunIntensity: number
  skyZenith: string
  skyMid: string
  skyHorizon: string
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  bounceColor: string
  bounceIntensity: number
  cloudTopTint: string
  cloudPearlTint: string
  cloudPeriwinkleTint: string
  cloudUndersideTint: string
  dayFactor: number
  starIntensity: number
  nocturnalGlow: number
  fireflyFactor: number
  baseMist: number
}

interface WeatherSpec {
  windStrength: number
  windDir: readonly [number, number]
  mistDensity: number
  wetness: number
  rainIntensity: number
  rainbowIntensity: number
  cloudOpacityScale: number
  skyOvercastDesat: number
  sunAttenuation: number
  lightningChance: number
}

const DIURNAL_SPECS: Record<DiurnalPresetId, DiurnalSpec> = {
  dawn: {
    sunDirection: [0.78, 0.31, -0.32],
    sunColor: '#ffc896',
    sunIntensity: 1.88,
    skyZenith: '#235ba6',
    skyMid: '#559fd4',
    skyHorizon: '#ffd2b3',
    hemiSky: '#7ab2eb',
    hemiGround: '#3b7362',
    hemiIntensity: 0.94,
    bounceColor: '#5d98de',
    bounceIntensity: 0.56,
    cloudTopTint: '#fff0e0',
    cloudPearlTint: '#edd9dc',
    cloudPeriwinkleTint: '#9fb0d4',
    cloudUndersideTint: '#758ab8',
    dayFactor: 0.74,
    starIntensity: 0.12,
    nocturnalGlow: 0.3,
    fireflyFactor: 0.14,
    baseMist: 0.12,
  },
  day: {
    // Rich Studio Ghibli Kazuo Oga poster-color cerulean-turquoise sky (Ref 3 & Ref 7):
    // #157ec2 zenith -> #2da4cf mid-sky -> #8ad9e2 luminous aqua-cream horizon
    sunDirection: [0.54, 0.72, 0.43],
    sunColor: '#fff3d1',
    sunIntensity: 2.55,
    skyZenith: '#157ec2',
    skyMid: '#2da4cf',
    skyHorizon: '#8ad9e2',
    hemiSky: '#56c2dc',
    hemiGround: '#3d8768',
    hemiIntensity: 1.08,
    bounceColor: '#36a2cf',
    bounceIntensity: 0.64,
    cloudTopTint: '#fffef5',
    cloudPearlTint: '#dfeff3',
    cloudPeriwinkleTint: '#96b8cf',
    cloudUndersideTint: '#6f95b2',
    dayFactor: 1.0,
    starIntensity: 0.0,
    nocturnalGlow: 0.0,
    fireflyFactor: 0.0,
    baseMist: 0.025,
  },
  golden_sunset: {
    // Warm golden-apricot sunlit tops contrasting against luminous cool cobalt-cerulean sky shadows!
    sunDirection: [-0.75, 0.31, 0.48],
    sunColor: '#ffb868',
    sunIntensity: 2.35,
    skyZenith: '#1f509c',
    skyMid: '#5688cc',
    skyHorizon: '#ffad73',
    hemiSky: '#6a9be6',
    hemiGround: '#356963',
    hemiIntensity: 1.02,
    bounceColor: '#4c82db',
    bounceIntensity: 0.72,
    cloudTopTint: '#ffe0ba',
    cloudPearlTint: '#f0bfa8',
    cloudPeriwinkleTint: '#8e98c7',
    cloudUndersideTint: '#6576ab',
    dayFactor: 0.64,
    starIntensity: 0.14,
    nocturnalGlow: 0.5,
    fireflyFactor: 0.42,
    baseMist: 0.045,
  },
  night: {
    // Moonlit indigo Ghibli night — never pitch-black #000000!
    sunDirection: [-0.46, 0.64, -0.61],
    sunColor: '#8fb4e8',
    sunIntensity: 0.68,
    skyZenith: '#0e1f40',
    skyMid: '#1a3563',
    skyHorizon: '#2a4d7a',
    hemiSky: '#32568f',
    hemiGround: '#1c3333',
    hemiIntensity: 0.58,
    bounceColor: '#31548a',
    bounceIntensity: 0.32,
    cloudTopTint: '#36507d',
    cloudPearlTint: '#28406b',
    cloudPeriwinkleTint: '#1e3257',
    cloudUndersideTint: '#152544',
    dayFactor: 0.06,
    starIntensity: 1.0,
    nocturnalGlow: 1.0,
    fireflyFactor: 1.0,
    baseMist: 0.06,
  },
}

const WEATHER_SPECS: Record<NaHangWeatherId, WeatherSpec> = {
  clear: {
    windStrength: GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.clearWindStrength,
    windDir: GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.defaultDirXZ,
    mistDensity: 0.04,
    wetness: 0.0,
    rainIntensity: 0.0,
    rainbowIntensity: 0.0,
    cloudOpacityScale: 0.88,
    skyOvercastDesat: 0.0,
    sunAttenuation: 1.0,
    lightningChance: 0.0,
  },
  sunny_breeze: {
    windStrength: GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.sunnyBreezeWindStrength,
    windDir: [0.85, 0.52],
    mistDensity: 0.03,
    wetness: 0.0,
    rainIntensity: 0.0,
    rainbowIntensity: 0.0,
    cloudOpacityScale: 0.96,
    skyOvercastDesat: 0.0,
    sunAttenuation: 1.02,
    lightningChance: 0.0,
  },
  morning_valley_mist: {
    windStrength: 0.24,
    windDir: [0.76, 0.65],
    mistDensity: 0.84,
    wetness: 0.18,
    rainIntensity: 0.0,
    rainbowIntensity: 0.0,
    cloudOpacityScale: 0.92,
    skyOvercastDesat: 0.14,
    sunAttenuation: 0.88,
    lightningChance: 0.0,
  },
  sun_shower_rainbow: {
    windStrength: 0.46,
    windDir: [0.8, 0.6],
    mistDensity: 0.22,
    wetness: 0.48,
    rainIntensity: 0.34,
    rainbowIntensity: 0.88,
    cloudOpacityScale: 0.95,
    skyOvercastDesat: 0.12,
    sunAttenuation: 0.94,
    lightningChance: 0.0,
  },
  tropical_rain: {
    windStrength: 0.64,
    windDir: [0.78, 0.62],
    mistDensity: 0.56,
    wetness: 0.86,
    rainIntensity: 0.78,
    rainbowIntensity: 0.0,
    cloudOpacityScale: 1.12,
    skyOvercastDesat: 0.56,
    sunAttenuation: 0.5,
    lightningChance: 0.0,
  },
  monsoon_storm: {
    windStrength: 0.96,
    windDir: [0.72, 0.69],
    mistDensity: 0.68,
    wetness: 1.0,
    rainIntensity: 1.0,
    rainbowIntensity: 0.0,
    cloudOpacityScale: 1.22,
    skyOvercastDesat: 0.78,
    sunAttenuation: 0.32,
    lightningChance: 1.0,
  },
}

interface InterpolatedAtmosphereState {
  sunDir: THREE.Vector3
  sunColor: THREE.Color
  sunIntensity: number
  skyZenith: THREE.Color
  skyMid: THREE.Color
  skyHorizon: THREE.Color
  hemiSky: THREE.Color
  hemiGround: THREE.Color
  hemiIntensity: number
  bounceColor: THREE.Color
  bounceIntensity: number
  cloudTopTint: THREE.Color
  cloudPearlTint: THREE.Color
  cloudPeriwinkleTint: THREE.Color
  cloudUndersideTint: THREE.Color
  dayFactor: number
  starIntensity: number
  nocturnalGlow: number
  fireflyFactor: number
  windStrength: number
  windDir: THREE.Vector2
  mistDensity: number
  wetness: number
  rainIntensity: number
  rainbowIntensity: number
  cloudOpacityScale: number
  lightningChance: number
}

function createEmptyAtmosphereState(): InterpolatedAtmosphereState {
  return {
    sunDir: new THREE.Vector3(0.54, 0.72, 0.43),
    sunColor: new THREE.Color('#fff3d1'),
    sunIntensity: 2.55,
    skyZenith: new THREE.Color('#157ec2'),
    skyMid: new THREE.Color('#2da4cf'),
    skyHorizon: new THREE.Color('#8ad9e2'),
    hemiSky: new THREE.Color('#56c2dc'),
    hemiGround: new THREE.Color('#3d8768'),
    hemiIntensity: 1.08,
    bounceColor: new THREE.Color('#36a2cf'),
    bounceIntensity: 0.64,
    cloudTopTint: new THREE.Color('#fffef5'),
    cloudPearlTint: new THREE.Color('#dfeff3'),
    cloudPeriwinkleTint: new THREE.Color('#96b8cf'),
    cloudUndersideTint: new THREE.Color('#6f95b2'),
    dayFactor: 1.0,
    starIntensity: 0.0,
    nocturnalGlow: 0.0,
    fireflyFactor: 0.0,
    windStrength: GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.clearWindStrength,
    windDir: new THREE.Vector2(
      GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.defaultDirXZ[0],
      GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.defaultDirXZ[1]
    ),
    mistDensity: 0.04,
    wetness: 0.0,
    rainIntensity: 0.0,
    rainbowIntensity: 0.0,
    cloudOpacityScale: 0.92,
    lightningChance: 0.0,
  }
}

const _overcastSlateZenith = new THREE.Color('#4a5f78')
const _overcastSlateMid = new THREE.Color('#6c8296')
const _overcastJadeHorizon = new THREE.Color('#9ab0b5')
const _overcastCloudTop = new THREE.Color('#b6c4d1')
const _overcastCloudPearl = new THREE.Color('#97a9ba')
const _overcastCloudFold = new THREE.Color('#74879c')
const _overcastCloudBase = new THREE.Color('#56687e')

function computeTargetAtmosphereState(
  diurnalId: DiurnalPresetId,
  weatherId: NaHangWeatherId,
  out: InterpolatedAtmosphereState
): void {
  const d = DIURNAL_SPECS[diurnalId]
  const w = WEATHER_SPECS[weatherId]

  out.sunDir.set(d.sunDirection[0], d.sunDirection[1], d.sunDirection[2]).normalize()
  out.sunColor.set(d.sunColor)
  out.sunIntensity = d.sunIntensity * w.sunAttenuation

  out.skyZenith.set(d.skyZenith).lerp(_overcastSlateZenith, w.skyOvercastDesat * d.dayFactor)
  out.skyMid.set(d.skyMid).lerp(_overcastSlateMid, w.skyOvercastDesat * d.dayFactor)
  out.skyHorizon.set(d.skyHorizon).lerp(_overcastJadeHorizon, w.skyOvercastDesat * d.dayFactor)

  out.hemiSky.set(d.hemiSky).lerp(_overcastSlateMid, w.skyOvercastDesat * 0.65)
  out.hemiGround.set(d.hemiGround)
  out.hemiIntensity = d.hemiIntensity * (1.0 - w.skyOvercastDesat * 0.2)

  out.bounceColor.set(d.bounceColor)
  out.bounceIntensity = d.bounceIntensity

  const cloudDesat = w.skyOvercastDesat * 0.72 * d.dayFactor
  out.cloudTopTint.set(d.cloudTopTint).lerp(_overcastCloudTop, cloudDesat)
  out.cloudPearlTint.set(d.cloudPearlTint).lerp(_overcastCloudPearl, cloudDesat)
  out.cloudPeriwinkleTint.set(d.cloudPeriwinkleTint).lerp(_overcastCloudFold, cloudDesat)
  out.cloudUndersideTint.set(d.cloudUndersideTint).lerp(_overcastCloudBase, cloudDesat)

  out.dayFactor = d.dayFactor * (1.0 - w.skyOvercastDesat * 0.22)
  out.starIntensity = d.starIntensity * (1.0 - w.skyOvercastDesat * 0.92)
  out.nocturnalGlow = Math.min(1.0, d.nocturnalGlow + w.skyOvercastDesat * 0.18)
  out.fireflyFactor = d.fireflyFactor * (w.rainIntensity > 0.25 ? 0.0 : 1.0)

  out.windStrength = w.windStrength
  out.windDir.set(w.windDir[0], w.windDir[1]).normalize()
  out.mistDensity = Math.max(d.baseMist, w.mistDensity)
  out.wetness = w.wetness
  out.rainIntensity = w.rainIntensity
  out.rainbowIntensity = w.rainbowIntensity * Math.max(0.0, d.dayFactor - 0.15)
  out.cloudOpacityScale = w.cloudOpacityScale
  out.lightningChance = w.lightningChance
}

function copyAtmosphereState(
  dst: InterpolatedAtmosphereState,
  src: InterpolatedAtmosphereState
): void {
  dst.sunDir.copy(src.sunDir)
  dst.sunColor.copy(src.sunColor)
  dst.sunIntensity = src.sunIntensity
  dst.skyZenith.copy(src.skyZenith)
  dst.skyMid.copy(src.skyMid)
  dst.skyHorizon.copy(src.skyHorizon)
  dst.hemiSky.copy(src.hemiSky)
  dst.hemiGround.copy(src.hemiGround)
  dst.hemiIntensity = src.hemiIntensity
  dst.bounceColor.copy(src.bounceColor)
  dst.bounceIntensity = src.bounceIntensity
  dst.cloudTopTint.copy(src.cloudTopTint)
  dst.cloudPearlTint.copy(src.cloudPearlTint)
  dst.cloudPeriwinkleTint.copy(src.cloudPeriwinkleTint)
  dst.cloudUndersideTint.copy(src.cloudUndersideTint)
  dst.dayFactor = src.dayFactor
  dst.starIntensity = src.starIntensity
  dst.nocturnalGlow = src.nocturnalGlow
  dst.fireflyFactor = src.fireflyFactor
  dst.windStrength = src.windStrength
  dst.windDir.copy(src.windDir)
  dst.mistDensity = src.mistDensity
  dst.wetness = src.wetness
  dst.rainIntensity = src.rainIntensity
  dst.rainbowIntensity = src.rainbowIntensity
  dst.cloudOpacityScale = src.cloudOpacityScale
  dst.lightningChance = src.lightningChance
}

function lerpAtmosphereState(
  out: InterpolatedAtmosphereState,
  a: InterpolatedAtmosphereState,
  b: InterpolatedAtmosphereState,
  t: number
): void {
  const s = t * t * (3.0 - 2.0 * t) // Cubic smoothstep
  out.sunDir.copy(a.sunDir).lerp(b.sunDir, s).normalize()
  out.sunColor.copy(a.sunColor).lerp(b.sunColor, s)
  out.sunIntensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * s
  out.skyZenith.copy(a.skyZenith).lerp(b.skyZenith, s)
  out.skyMid.copy(a.skyMid).lerp(b.skyMid, s)
  out.skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, s)
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, s)
  out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, s)
  out.hemiIntensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * s
  out.bounceColor.copy(a.bounceColor).lerp(b.bounceColor, s)
  out.bounceIntensity = a.bounceIntensity + (b.bounceIntensity - a.bounceIntensity) * s
  out.cloudTopTint.copy(a.cloudTopTint).lerp(b.cloudTopTint, s)
  out.cloudPearlTint.copy(a.cloudPearlTint).lerp(b.cloudPearlTint, s)
  out.cloudPeriwinkleTint.copy(a.cloudPeriwinkleTint).lerp(b.cloudPeriwinkleTint, s)
  out.cloudUndersideTint.copy(a.cloudUndersideTint).lerp(b.cloudUndersideTint, s)
  out.dayFactor = a.dayFactor + (b.dayFactor - a.dayFactor) * s
  out.starIntensity = a.starIntensity + (b.starIntensity - a.starIntensity) * s
  out.nocturnalGlow = a.nocturnalGlow + (b.nocturnalGlow - a.nocturnalGlow) * s
  out.fireflyFactor = a.fireflyFactor + (b.fireflyFactor - a.fireflyFactor) * s
  out.windStrength = a.windStrength + (b.windStrength - a.windStrength) * s
  out.windDir.copy(a.windDir).lerp(b.windDir, s).normalize()
  out.mistDensity = a.mistDensity + (b.mistDensity - a.mistDensity) * s
  out.wetness = a.wetness + (b.wetness - a.wetness) * s
  out.rainIntensity = a.rainIntensity + (b.rainIntensity - a.rainIntensity) * s
  out.rainbowIntensity = a.rainbowIntensity + (b.rainbowIntensity - a.rainbowIntensity) * s
  out.cloudOpacityScale = a.cloudOpacityScale + (b.cloudOpacityScale - a.cloudOpacityScale) * s
  out.lightningChance = a.lightningChance + (b.lightningChance - a.lightningChance) * s
}

interface BakedCumulusCard {
  readonly texture: THREE.DataTexture
  readonly geometry: THREE.BufferGeometry
}

function buildTightCloudCardGeometry(data: Uint8Array, size: number): THREE.BufferGeometry {
  // Collect leftmost & rightmost opaque pixels per scanline in exact DataTexture UV space (flipY=false)
  const pts: Array<[number, number]> = []
  for (let py = 0; py < size; py++) {
    const row = py * size
    let minPx = size
    let maxPx = -1
    for (let px = 0; px < size; px++) {
      if (data[(row + px) * 4 + 3] > 3) {
        if (px < minPx) minPx = px
        if (px > maxPx) maxPx = px
      }
    }
    if (maxPx >= minPx) {
      const v = (py + 0.5) / size
      pts.push([(minPx + 0.5) / size, v])
      if (maxPx !== minPx) {
        pts.push([(maxPx + 0.5) / size, v])
      }
    }
  }

  let hull: Array<[number, number]>
  if (pts.length < 3) {
    hull = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
  } else {
    // Andrew's monotone chain -> counter-clockwise 2D convex hull in [0..1]^2 UV space
    pts.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]))
    const cross = (o: [number, number], a: [number, number], b: [number, number]): number =>
      (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    const lower: Array<[number, number]> = []
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
        lower.pop()
      }
      lower.push(p)
    }
    const upper: Array<[number, number]> = []
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i]
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
        upper.pop()
      }
      upper.push(p)
    }
    lower.pop()
    upper.pop()
    hull = lower.concat(upper)

    // Pad hull outward by 3 texels from centroid so bilinear sampling never clips soft edges
    let cx = 0
    let cy = 0
    for (let i = 0; i < hull.length; i++) {
      cx += hull[i][0]
      cy += hull[i][1]
    }
    cx /= hull.length
    cy /= hull.length
    const pad = 6.0 / size
    for (let i = 0; i < hull.length; i++) {
      const dx = hull[i][0] - cx
      const dy = hull[i][1] - cy
      const len = Math.hypot(dx, dy) || 1
      hull[i] = [
        Math.max(0, Math.min(1, hull[i][0] + (dx / len) * pad)),
        Math.max(0, Math.min(1, hull[i][1] + (dy / len) * pad)),
      ]
    }
  }

  const n = hull.length
  const positions = new Float32Array(n * 3)
  const normals = new Float32Array(n * 3)
  const uvs = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const u = hull[i][0]
    const v = hull[i][1]
    positions[i * 3] = u - 0.5
    positions[i * 3 + 1] = v - 0.5
    positions[i * 3 + 2] = 0
    normals[i * 3] = 0
    normals[i * 3 + 1] = 0
    normals[i * 3 + 2] = 1
    uvs[i * 2] = u
    uvs[i * 2 + 1] = v
  }
  const indices: number[] = []
  for (let i = 1; i < n - 1; i++) {
    indices.push(0, i, i + 1)
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * Pre-bakes a crisp `512×512` 3D Z-buffered Kazuo Oga cumulonimbus cloud cathedral sprite
 * and its tight convex-hull card geometry ONCE at boot (Ref 3 & Ref 7):
 *  - Red:   pre-stepped Band 4 -> Band 3 cel weight (`stepBaseToFold`)
 *  - Green: pre-stepped Band 3 -> Band 2 cel weight (`stepFoldToPearl`)
 *  - Blue:  pre-stepped Band 2 -> Band 1 sunlit crown weight (`stepPearlToSun`)
 *  - Alpha: pre-stepped crisp gouache cauliflower silhouette alpha
 * Moving the 4-band FBM/cel math into the boot bake + tight convex-hull card geometry
 * eliminates ~50% empty-sky pixel overdraw and reduces the runtime cloud shader to a 1-tap lookup.
 */
function createPainterlyCumulusCard(variantSeed: number): BakedCumulusCard {
  const size = 512
  const total = size * size
  const densityBuf = new Float32Array(total)
  const nxBuf = new Float32Array(total)
  const nyBuf = new Float32Array(total)
  const nzBuf = new Float32Array(total)
  const biasBuf = new Float32Array(total)
  const weightBuf = new Float32Array(total)

  interface SpherePuff {
    cx: number // [0..1] left to right
    cy: number // [0..1] bottom to top
    cz: number // depth layer (+ = foreground cauliflower puff)
    rx: number // horizontal radius in [0..1] UV space
    ry: number // vertical radius in [0..1] UV space
    bias: number // intrinsic sunlit crown vs interior fold weight
  }

  const puffs: SpherePuff[] =
    variantSeed === 1
      ? [
          // Variant 1: Soft-feathered flat-bottomed Studio Ghibli cumulonimbus cathedral
          // Broad atmospheric condensation base tier (flattened ellipses for authentic flat bottom)
          { cx: 0.16, cy: 0.21, cz: -0.06, rx: 0.145, ry: 0.095, bias: -0.16 },
          { cx: 0.30, cy: 0.22, cz: 0.02, rx: 0.175, ry: 0.115, bias: -0.12 },
          { cx: 0.47, cy: 0.23, cz: 0.05, rx: 0.195, ry: 0.125, bias: -0.10 },
          { cx: 0.65, cy: 0.22, cz: 0.03, rx: 0.180, ry: 0.115, bias: -0.08 },
          { cx: 0.80, cy: 0.20, cz: -0.03, rx: 0.155, ry: 0.095, bias: -0.12 },
          // Sculpted mid-cathedral painterly billows & sunlit right flank
          { cx: 0.27, cy: 0.36, cz: 0.04, rx: 0.160, ry: 0.145, bias: -0.06 },
          { cx: 0.42, cy: 0.39, cz: 0.12, rx: 0.185, ry: 0.168, bias: 0.00 },
          { cx: 0.59, cy: 0.38, cz: 0.15, rx: 0.180, ry: 0.162, bias: 0.10 },
          { cx: 0.74, cy: 0.33, cz: 0.09, rx: 0.150, ry: 0.130, bias: 0.14 },
          // Foreground lower cumulus layer
          { cx: 0.45, cy: 0.30, cz: 0.22, rx: 0.145, ry: 0.115, bias: 0.06 },
          { cx: 0.58, cy: 0.29, cz: 0.24, rx: 0.140, ry: 0.110, bias: 0.12 },
          // Upper-mid billowing tower shoulders
          { cx: 0.35, cy: 0.54, cz: 0.07, rx: 0.142, ry: 0.135, bias: 0.05 },
          { cx: 0.49, cy: 0.57, cz: 0.16, rx: 0.168, ry: 0.160, bias: 0.14 },
          { cx: 0.64, cy: 0.52, cz: 0.18, rx: 0.148, ry: 0.140, bias: 0.22 },
          // Towering sunlit cumulus crown & soft upper wisps
          { cx: 0.42, cy: 0.70, cz: 0.11, rx: 0.122, ry: 0.118, bias: 0.18 },
          { cx: 0.52, cy: 0.75, cz: 0.19, rx: 0.136, ry: 0.132, bias: 0.28 },
          { cx: 0.61, cy: 0.68, cz: 0.20, rx: 0.118, ry: 0.112, bias: 0.26 },
          { cx: 0.50, cy: 0.84, cz: 0.16, rx: 0.095, ry: 0.090, bias: 0.34 },
          { cx: 0.57, cy: 0.82, cz: 0.21, rx: 0.088, ry: 0.084, bias: 0.36 },
          { cx: 0.69, cy: 0.61, cz: 0.18, rx: 0.096, ry: 0.088, bias: 0.26 },
        ]
      : variantSeed === 2
        ? [
            // Variant 2: Twin-turreted horizon cumulus massif with flat atmospheric base
            { cx: 0.16, cy: 0.20, cz: -0.05, rx: 0.145, ry: 0.095, bias: -0.15 },
            { cx: 0.30, cy: 0.22, cz: 0.03, rx: 0.175, ry: 0.115, bias: -0.11 },
            { cx: 0.47, cy: 0.23, cz: 0.06, rx: 0.190, ry: 0.125, bias: -0.09 },
            { cx: 0.65, cy: 0.22, cz: 0.04, rx: 0.180, ry: 0.118, bias: -0.09 },
            { cx: 0.81, cy: 0.20, cz: -0.03, rx: 0.145, ry: 0.092, bias: -0.13 },
            { cx: 0.26, cy: 0.36, cz: 0.08, rx: 0.155, ry: 0.138, bias: -0.04 },
            { cx: 0.40, cy: 0.42, cz: 0.14, rx: 0.175, ry: 0.158, bias: 0.06 },
            { cx: 0.58, cy: 0.39, cz: 0.13, rx: 0.170, ry: 0.152, bias: 0.08 },
            { cx: 0.73, cy: 0.35, cz: 0.11, rx: 0.150, ry: 0.132, bias: 0.14 },
            // Left & central soaring billowing turrets
            { cx: 0.35, cy: 0.58, cz: 0.12, rx: 0.140, ry: 0.132, bias: 0.14 },
            { cx: 0.45, cy: 0.65, cz: 0.18, rx: 0.148, ry: 0.142, bias: 0.24 },
            { cx: 0.43, cy: 0.78, cz: 0.17, rx: 0.106, ry: 0.100, bias: 0.34 },
            { cx: 0.51, cy: 0.75, cz: 0.21, rx: 0.098, ry: 0.094, bias: 0.35 },
            // Secondary right turret
            { cx: 0.66, cy: 0.54, cz: 0.16, rx: 0.136, ry: 0.126, bias: 0.20 },
            { cx: 0.70, cy: 0.66, cz: 0.19, rx: 0.104, ry: 0.098, bias: 0.30 },
            // Foreground lower puffs
            { cx: 0.49, cy: 0.31, cz: 0.22, rx: 0.135, ry: 0.110, bias: 0.06 },
            { cx: 0.63, cy: 0.30, cz: 0.23, rx: 0.128, ry: 0.105, bias: 0.12 },
          ]
        : [
            // Variant 3: Soft flat-bottomed mid-sky Kiki cumulus billow
            { cx: 0.16, cy: 0.26, cz: -0.02, rx: 0.142, ry: 0.092, bias: -0.11 },
            { cx: 0.30, cy: 0.28, cz: 0.04, rx: 0.172, ry: 0.115, bias: -0.07 },
            { cx: 0.47, cy: 0.29, cz: 0.08, rx: 0.188, ry: 0.125, bias: -0.04 },
            { cx: 0.64, cy: 0.28, cz: 0.06, rx: 0.176, ry: 0.118, bias: -0.02 },
            { cx: 0.80, cy: 0.26, cz: 0.01, rx: 0.146, ry: 0.095, bias: -0.06 },
            { cx: 0.27, cy: 0.39, cz: 0.09, rx: 0.148, ry: 0.126, bias: 0.08 },
            { cx: 0.42, cy: 0.45, cz: 0.15, rx: 0.168, ry: 0.148, bias: 0.16 },
            { cx: 0.57, cy: 0.48, cz: 0.18, rx: 0.172, ry: 0.152, bias: 0.22 },
            { cx: 0.71, cy: 0.40, cz: 0.14, rx: 0.148, ry: 0.126, bias: 0.20 },
            { cx: 0.48, cy: 0.60, cz: 0.17, rx: 0.126, ry: 0.116, bias: 0.30 },
            { cx: 0.58, cy: 0.62, cz: 0.21, rx: 0.120, ry: 0.110, bias: 0.34 },
            { cx: 0.53, cy: 0.69, cz: 0.20, rx: 0.092, ry: 0.084, bias: 0.36 },
          ]

  // Soft metaball / volumetric puff accumulation eliminates polygonal bubble-wrap seams
  for (let p = 0; p < puffs.length; p++) {
    const pf = puffs[p]
    const padRx = pf.rx * 1.18
    const padRy = pf.ry * 1.18
    const minX = Math.max(0, Math.floor((pf.cx - padRx) * (size - 1)))
    const maxX = Math.min(size - 1, Math.ceil((pf.cx + padRx) * (size - 1)))
    const minY = Math.max(0, Math.floor((1.0 - (pf.cy + padRy)) * (size - 1)))
    const maxY = Math.min(size - 1, Math.ceil((1.0 - (pf.cy - padRy)) * (size - 1)))
    const invRx = 1.0 / padRx
    const invRy = 1.0 / padRy

    for (let py = minY; py <= maxY; py++) {
      const v = 1.0 - py / (size - 1)
      const dy = (v - pf.cy) * invRy
      const dy2 = dy * dy
      if (dy2 >= 1.0) continue
      const row = py * size
      for (let px = minX; px <= maxX; px++) {
        const u = px / (size - 1)
        const dx = (u - pf.cx) * invRx
        const r2 = dx * dx + dy2
        if (r2 >= 1.0) continue
        const oneMinusR2 = 1.0 - r2
        // Smooth quintic-like bell falloff for seamless overlapping cumulus billows
        const falloff = oneMinusR2 * oneMinusR2
        const depthWeight = falloff * (0.65 + (pf.cz + 0.12) * 2.2)
        const dz = Math.sqrt(oneMinusR2)
        const idx = row + px
        densityBuf[idx] += falloff * 1.12
        nxBuf[idx] += dx * depthWeight
        nyBuf[idx] += dy * depthWeight
        nzBuf[idx] += dz * depthWeight
        biasBuf[idx] += pf.bias * depthWeight
        weightBuf[idx] += depthWeight
      }
    }
  }

  const data = new Uint8Array(total * 4)
  const baseCutV = variantSeed === 3 ? 0.21 : 0.145
  // Upper-right Kazuo Oga sunlight vector on cumulus domes
  const lx = 0.48
  const ly = 0.74
  const lz = 0.47

  for (let py = 0; py < size; py++) {
    const v = 1.0 - py / (size - 1)
    const row = py * size
    for (let px = 0; px < size; px++) {
      const idx = row + px
      const i4 = idx * 4
      const rawDensity = densityBuf[idx]
      if (rawDensity <= 0.004) {
        data[i4 + 3] = 0
        continue
      }
      const u = px / (size - 1)
      const brushMacro = sampleCpuGouacheFbm(u * 7.5 + variantSeed * 3.7, v * 7.5 - variantSeed * 2.3)
      const brushFine = sampleCpuGouacheFbm(u * 19.0 - variantSeed * 5.1, v * 19.0 + variantSeed * 4.3)
      const wispNoise = (brushMacro - 0.5) * 0.26 + (brushFine - 0.5) * 0.14

      // Soft flat atmospheric condensation base line with gentle painterly waviness
      const baseLine = baseCutV + (brushMacro - 0.5) * 0.028
      if (v < baseLine - 0.045) {
        data[i4 + 3] = 0
        continue
      }

      const baseFade = lutSmoothstep(baseLine - 0.042, baseLine + 0.048, v)
      // Soft-feathered outer contour alpha (no hard polygonal bubble-wrap edge!)
      const edgeField = rawDensity + wispNoise * (0.42 + 0.38 * (1.0 - Math.min(1.0, rawDensity)))
      const edgeSoft = lutSmoothstep(0.08, 0.58, edgeField)
      // Gentle radial vignette near card edges so no texture border ever shows
      const borderX = Math.min(u, 1.0 - u)
      const borderY = Math.min(v, 1.0 - v)
      const borderFade = lutSmoothstep(0.02, 0.09, Math.min(borderX, borderY))
      const bakedAlpha = baseFade * edgeSoft * borderFade

      if (bakedAlpha < 0.008) {
        data[i4 + 3] = 0
        continue
      }

      const invW = 1.0 / Math.max(weightBuf[idx], 0.0001)
      let nx = nxBuf[idx] * invW
      let ny = nyBuf[idx] * invW
      let nz = nzBuf[idx] * invW
      const nLen = Math.hypot(nx, ny, nz) || 1.0
      nx /= nLen
      ny /= nLen
      nz /= nLen
      const avgBias = biasBuf[idx] * invW

      const ndl = nx * lx + ny * ly + nz * lz
      const towerHeight = Math.max(0.0, Math.min(1.0, (v - baseCutV) / (0.86 - baseCutV)))
      // Combine smooth billow normal, tower altitude, lobe bias & painterly brush modulation
      let shade =
        0.38 * Math.max(0.0, Math.min(1.0, ndl * 0.72 + 0.30)) +
        0.38 * towerHeight +
        avgBias +
        wispNoise * 0.32
      // Ground flat atmospheric base smoothly into cool underside band
      const baseShadow = lutSmoothstep(baseLine - 0.01, baseLine + 0.14, v)
      shade = shade * (0.32 + 0.68 * baseShadow)
      shade = Math.max(0.0, Math.min(1.0, shade))

      const celVal = shade + (brushFine - 0.5) * 0.08
      // Soft-feathered 4-band Kazuo Oga gouache transitions (painterly wet-on-wet, never sharp stickers)
      const stepBaseToFold = lutSmoothstep(0.18, 0.33, celVal)
      const stepFoldToPearl = lutSmoothstep(0.42, 0.59, celVal)
      const stepPearlToSun = lutSmoothstep(0.65, 0.81, celVal)

      data[i4] = Math.round(stepBaseToFold * 255)
      data[i4 + 1] = Math.round(stepFoldToPearl * 255)
      data[i4 + 2] = Math.round(stepPearlToSun * 255)
      data[i4 + 3] = Math.round(bakedAlpha * 255)
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  const geometry = buildTightCloudCardGeometry(data, size)
  return { texture, geometry }
}

let cachedSkyCathedralLut: THREE.DataTexture | null = null

function lutFract(v: number): number {
  return v - Math.floor(v)
}

function lutHash21(px: number, py: number): number {
  const qx = lutFract(px * 234.34)
  const qy = lutFract(py * 435.345)
  const d = qx * (qx + 34.23) + qy * (qy + 34.23)
  return lutFract((qx + d) * (qy + d))
}

function lutNoise2D(px: number, py: number): number {
  const ix = Math.floor(px)
  const iy = Math.floor(py)
  const fx = px - ix
  const fy = py - iy
  const ux = fx * fx * (3.0 - 2.0 * fx)
  const uy = fy * fy * (3.0 - 2.0 * fy)
  const a = lutHash21(ix, iy)
  const b = lutHash21(ix + 1, iy)
  const c = lutHash21(ix, iy + 1)
  const d = lutHash21(ix + 1, iy + 1)
  return (a + (b - a) * ux) * (1.0 - uy) + (c + (d - c) * ux) * uy
}

function lutFbm3(px: number, py: number): number {
  let val = 0.0
  let amp = 0.52
  let qx = px
  let qy = py
  for (let i = 0; i < 3; i++) {
    val += amp * lutNoise2D(qx, qy)
    const rx = (0.8 * qx - 0.6 * qy) * 2.05 + 13.7
    const ry = (0.6 * qx + 0.8 * qy) * 2.05 + 29.3
    qx = rx
    qy = ry
    amp *= 0.5
  }
  return val
}

function lutWrapInt(i: number, period: number): number {
  const m = i % period
  return m < 0 ? m + period : m
}

function lutNoise2DPeriodicX(px: number, py: number, periodX: number): number {
  const ix = Math.floor(px)
  const iy = Math.floor(py)
  const fx = px - ix
  const fy = py - iy
  const ux = fx * fx * (3.0 - 2.0 * fx)
  const uy = fy * fy * (3.0 - 2.0 * fy)
  const ix0 = lutWrapInt(ix, periodX)
  const ix1 = lutWrapInt(ix + 1, periodX)
  const a = lutHash21(ix0, iy)
  const b = lutHash21(ix1, iy)
  const c = lutHash21(ix0, iy + 1)
  const d = lutHash21(ix1, iy + 1)
  return (a + (b - a) * ux) * (1.0 - uy) + (c + (d - c) * ux) * uy
}

function lutFbm3PeriodicX(px: number, py: number, periodX: number): number {
  let val = 0.0
  let amp = 0.52
  let qx = px
  let qy = py
  let p = periodX
  for (let i = 0; i < 3; i++) {
    val += amp * lutNoise2DPeriodicX(qx, qy, p)
    qx = qx * 2.0
    qy = qy * 2.05 + 13.7 * (i + 1)
    p = p * 2
    amp *= 0.5
  }
  return val
}

// Zero-allocation scratch outputs for high-res 2048x256 cathedral LUT bake
let _puffOutH = 0.0
let _puffOutNx = 0.0
let _puffOutNy = 1.0

function lutSampleCauliflowerPuffPeriodicX(
  px: number,
  py: number,
  periodX: number,
  radiusScale: number
): void {
  const ipx = Math.floor(px)
  const ipy = Math.floor(py)
  const fpx = px - ipx
  const fpy = py - ipy
  let bestHeight = -1.0
  let bestNx = 0.0
  let bestNy = 1.0
  for (let j = -1; j <= 1; j++) {
    const cyCell = ipy + j
    for (let i = -1; i <= 1; i++) {
      const cxCell = lutWrapInt(ipx + i, periodX)
      const p3x = lutFract(cxCell * 0.1031)
      const p3y = lutFract(cyCell * 0.1030)
      const p3z = lutFract(cxCell * 0.0973)
      const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33)
      const ax = p3x + d
      const ay = p3y + d
      const az = p3z + d
      const rx = lutFract((ax + ay) * az)
      const ry = lutFract((ax + az) * ay)

      const cx = i + 0.5 + (rx - 0.5) * 0.72
      const cy = j + 0.5 + (ry - 0.5) * 0.72
      const rad = Math.max(0.05, radiusScale * (0.76 + 0.44 * lutFract(rx * 7.13 + ry * 3.71)))
      const dx = (fpx - cx) / rad
      const dy = (fpy - cy) / rad
      const h = 1.0 - (dx * dx + dy * dy)
      if (h > bestHeight) {
        bestHeight = h
        bestNx = dx
        bestNy = dy
      }
    }
  }
  _puffOutH = Math.sqrt(Math.max(0.0, bestHeight))
  _puffOutNx = bestNx
  _puffOutNy = bestNy
}

function lutSmoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0.0, Math.min(1.0, (x - e0) / (e1 - e0)))
  return t * t * (3.0 - 2.0 * t)
}

/**
 * Pre-bakes the 360-degree Kazuo Oga cumulonimbus cathedral LUT (`2048x256`) using monotonic
 * periodic azimuth coordinates (`az / 2π`) so distant cumulus towers stay crisp at all bearings
 * with zero horizontal smear or wrap seams.
 */
function getSharedSkyCathedralLutTexture(): THREE.DataTexture {
  if (cachedSkyCathedralLut) return cachedSkyCathedralLut
  const W = 2048
  const H = 256
  const data = new Uint8Array(W * H * 4)

  const macroPeriod = 14
  const floretPeriod = 30
  const brushPeriod = 60

  for (let x = 0; x < W; x++) {
    const azNorm = (x + 0.5) / W // monotonic [0..1) === az / 2π + 0.5
    const az = (azNorm - 0.5) * Math.PI * 2.0
    const hx = Math.cos(az)
    const hz = Math.sin(az)

    const cathedralMass = lutFbm3(hx * 2.15, hz * 2.15)
    const spireFbm = Math.max(0.0, Math.min(1.0, lutFbm3(hx * 4.35 + 5.1, hz * 4.35 - 2.8)))
    const cathedralSpire = Math.pow(spireFbm, 1.35)
    const lowHorizonBank = lutFbm3(hx * 6.4 - 3.2, hz * 6.4 + 8.4)
    const towerTopElev =
      0.055 +
      lutSmoothstep(0.36, 0.78, cathedralMass) * 0.25 +
      lutSmoothstep(0.46, 0.84, cathedralSpire) * 0.20 +
      lutSmoothstep(0.42, 0.75, lowHorizonBank) * 0.065
    const massGate = lutSmoothstep(0.34, 0.55, Math.max(cathedralMass, lowHorizonBank * 0.92))

    const uv1x = azNorm * macroPeriod
    const uv2x = azNorm * floretPeriod + 4.7
    const uv3x = azNorm * brushPeriod + 9.1

    for (let y = 0; y < H; y++) {
      const elev = 0.006 + ((y + 0.5) / H) * 0.574
      const uv1y = elev * 8.2
      const uv2y = elev * 17.5 - 2.3

      lutSampleCauliflowerPuffPeriodicX(uv1x, uv1y, macroPeriod, 0.88)
      const mH = _puffOutH
      const mNx = _puffOutNx
      const mNy = _puffOutNy

      lutSampleCauliflowerPuffPeriodicX(uv2x, uv2y, floretPeriod, 0.80)
      const fH = _puffOutH
      const fNx = _puffOutNx
      const fNy = _puffOutNy

      const brushTooth = lutFbm3PeriodicX(uv3x, uv2y * 2.4 - 4.4, brushPeriod) - 0.5

      const heightRatio = elev / Math.max(towerTopElev, 0.06)
      const caulDensity =
        (1.0 - heightRatio) * 0.68 +
        mH * 0.44 +
        fH * 0.20 +
        brushTooth * 0.055
      const baseCond = lutSmoothstep(0.01, 0.038 + brushTooth * 0.009, elev)
      const cathedralMask = lutSmoothstep(0.43, 0.56, caulDensity) * baseCond * massGate

      const combNx = mNx + (fNx - mNx) * 0.36
      const combNy = mNy + (fNy - mNy) * 0.36
      const len2 = Math.min(0.92, Math.max(0.0, combNx * combNx + combNy * combNy))
      const nz = Math.sqrt(Math.max(0.08, 1.0 - len2))
      const crownHeightWeight = Math.max(
        0.0,
        Math.min(1.0, (elev - 0.03) / Math.max(towerTopElev - 0.02, 0.08))
      )
      const baseCel =
        0.34 +
        (-combNy * 0.58 + nz * 0.34) * 0.42 +
        0.36 * crownHeightWeight +
        brushTooth * 0.13

      const idx = (y * W + x) * 4
      data[idx] = Math.round(Math.max(0, Math.min(1, cathedralMask)) * 255)
      data[idx + 1] = Math.round(Math.max(0, Math.min(1, combNx * 0.5 + 0.5)) * 255)
      data[idx + 2] = Math.round(Math.max(0, Math.min(1, baseCel)) * 255)
      data[idx + 3] = 255
    }
  }

  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  cachedSkyCathedralLut = tex
  return tex
}

function createSkyDomeMaterial(
  sharedUniforms: GhibliShaderUniforms,
  skyMidColor: THREE.Color,
  cloudTopTint: THREE.Color,
  cloudPearlTint: THREE.Color,
  cloudPeriwinkleTint: THREE.Color,
  cloudUndersideTint: THREE.Color
): THREE.ShaderMaterial {
  const skyCathedralLut = getSharedSkyCathedralLutTexture()
  const uniforms: Record<string, THREE.IUniform> = {
    uSkyMidColor: { value: skyMidColor },
    uCloudTopTint: { value: cloudTopTint },
    uCloudPearlTint: { value: cloudPearlTint },
    uCloudPeriwinkleTint: { value: cloudPeriwinkleTint },
    uCloudUndersideTint: { value: cloudUndersideTint },
    uCloudOpacityScale: { value: 0.92 },
    uStarIntensity: { value: 0.0 },
    uRainbowIntensity: { value: 0.0 },
    uLightningFlash: { value: 0.0 },
    uSkyCathedralLut: { value: skyCathedralLut },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangKazuoOgaSkyDome',
    uniforms,
    side: THREE.BackSide,
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vSkyDir;
      void main() {
        vSkyDir = normalize(position);
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = clipPos.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vSkyDir;
      uniform sampler2D uSkyCathedralLut;
      uniform float uQualityLevel;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenithColor;
      uniform vec3 uSkyMidColor;
      uniform vec3 uSkyHorizonColor;
      uniform vec3 uCloudTopTint;
      uniform vec3 uCloudPearlTint;
      uniform vec3 uCloudPeriwinkleTint;
      uniform vec3 uCloudUndersideTint;
      uniform float uCloudOpacityScale;
      uniform float uDayFactor;
      uniform float uTime;
      uniform float uWindStrength;
      uniform vec2 uWindDir;
      uniform float uStarIntensity;
      uniform float uRainbowIntensity;
      uniform float uLightningFlash;

      float skyHash(vec2 p) {
        vec2 q = fract(p * vec2(234.34, 435.345));
        q += dot(q, q + 34.23);
        return fract(q.x * q.y);
      }

      // Smooth pastel gouache spectral rainbow arc
      vec3 rainbowSpectrum(float t) {
        vec3 r = vec3(0.96, 0.46, 0.42);
        vec3 y = vec3(0.98, 0.86, 0.48);
        vec3 g = vec3(0.52, 0.88, 0.62);
        vec3 b = vec3(0.46, 0.72, 0.96);
        vec3 v = vec3(0.68, 0.54, 0.92);
        if (t < 0.25) return mix(v, b, t * 4.0);
        if (t < 0.50) return mix(b, g, (t - 0.25) * 4.0);
        if (t < 0.75) return mix(g, y, (t - 0.50) * 4.0);
        return mix(y, r, (t - 0.75) * 4.0);
      }

      // Preserves exact Kazuo Oga poster-color pigments below 0.96 while rolling off bright sun disc smoothly
      vec3 softPosterSkyRollOff(vec3 col) {
        vec3 x = max(col, vec3(0.0));
        vec3 over = max(x - vec3(0.96), vec3(0.0));
        return min(x, vec3(0.96) + over / (vec3(1.0) + over * 2.2));
      }

      void main() {
        vec3 dir = normalize(vSkyDir);
        float elev = clamp(dir.y, -0.15, 1.0);

        // 1. Studio Ghibli Poster-Color Cerulean-Turquoise Sky Gradient (Ref 3 & Ref 7):
        //    #8ad9e2 luminous aqua-cream horizon -> #2da4cf cerulean-turquoise mid-sky -> #157ec2 cobalt-cerulean zenith
        float lowerMix = smoothstep(-0.01, 0.22, elev);
        float upperMix = smoothstep(0.18, 0.68, elev);
        vec3 skyCol = mix(uSkyHorizonColor, uSkyMidColor, lowerMix);
        skyCol = mix(skyCol, uSkyZenithColor, upperMix);

        // 2. Directional Solar Mie Aureole & Crisp-Soft Sun / Moon Disc
        vec3 sunDir = normalize(uSunDirection);
        float sunCos = max(dot(dir, sunDir), 0.0);
        float mieGlow = pow(sunCos, 6.5) * 0.24 + pow(sunCos, 26.0) * 0.20;
        float disc = smoothstep(0.9983, 0.9994, sunCos);
        skyCol += uSunColor * (mieGlow * (0.24 + 0.56 * uDayFactor) + disc * mix(0.85, 1.45, uDayFactor));

        // Warm horizon band near sunrise / sunset
        float horizonGlow = (1.0 - smoothstep(0.0, 0.32, abs(elev))) * pow(sunCos, 2.2) * clamp(1.0 - abs(uDayFactor - 0.62) * 2.2, 0.0, 1.0);
        skyCol += uSunColor * horizonGlow * 0.24;

        // 3. Nocturnal Twinkling Stars (visible in upper sky during night / dusk)
        if (uStarIntensity > 0.01 && elev > 0.04) {
          vec2 starUv = dir.xz / (dir.y + 0.38) * 135.0;
          vec2 starCell = floor(starUv);
          vec2 starFract = fract(starUv) - 0.5;
          float rnd = skyHash(starCell);
          if (rnd > 0.968) {
            float dist = length(starFract);
            float twinkle = 0.68 + 0.32 * sin(uTime * (2.2 + rnd * 3.5) + rnd * 40.0);
            float starDot = smoothstep(0.24, 0.02, dist) * twinkle * smoothstep(0.04, 0.28, elev);
            vec3 starTint = mix(vec3(0.82, 0.90, 1.0), vec3(1.0, 0.93, 0.78), fract(rnd * 17.0));
            skyCol += starTint * starDot * uStarIntensity * 1.15;
          }
        }

        // 4. Climate-Authentic Sun-Shower 42-Degree Rainbow Arc
        if (uRainbowIntensity > 0.01 && elev > -0.02) {
          vec3 antiSolar = normalize(vec3(-sunDir.x, max(0.08, -sunDir.y + 0.32), -sunDir.z));
          float antiCos = dot(dir, antiSolar);
          float bandT = (antiCos - 0.726) / 0.034;
          if (bandT > 0.0 && bandT < 1.0) {
            float bell = sin(bandT * 3.14159265);
            float aboveHorizon = smoothstep(-0.01, 0.16, elev);
            vec3 bowCol = rainbowSpectrum(bandT);
            skyCol += bowCol * bell * aboveHorizon * uRainbowIntensity * 0.28;
          }
        }

        // 5. Towering Kazuo Oga Multi-Lobed Cumulonimbus Cloud Cathedrals (Ref 3 & Ref 7):
        //    Unconditionally samples pre-baked 512x128 360-deg cathedral LUT in 1 texture tap (no per-pixel cellular loops!).
        if (elev > 0.006 && elev < 0.58) {
          vec2 hDir = dir.xz / max(length(dir.xz), 0.001);
          float azAngle = atan(dir.z, dir.x);
          float lutU = azAngle / 6.2831853 + 0.5 + uTime * 0.00042 * (0.45 + 0.95 * uWindStrength);
          float lutV = clamp((elev - 0.006) / 0.574, 0.0, 1.0);
          vec4 skyLut = texture2D(uSkyCathedralLut, vec2(lutU, lutV));
          float cathedralMask = skyLut.r;

          if (cathedralMask > 0.01) {
            float combN2X = skyLut.g * 2.0 - 1.0;
            vec2 sunHoriz = normalize(sunDir.xz + vec2(0.0001));
            float sunSideAlign = dot(vec2(-hDir.y, hDir.x), sunHoriz);
            float baseGroundWeight = smoothstep(0.014, 0.078, elev);
            float celField = (skyLut.b + combN2X * sunSideAlign * 0.52 * 0.42) * (0.34 + 0.66 * baseGroundWeight);

            // Soft-stepped 4-band Kazuo Oga gouache cel-shading
            float stepBaseToFold = smoothstep(0.20, 0.33, celField);
            float stepFoldToPearl = smoothstep(0.44, 0.58, celField);
            float stepPearlToSun = smoothstep(0.67, 0.80, celField);

            vec3 cloudCol = mix(uCloudUndersideTint, uCloudPeriwinkleTint, stepBaseToFold);
            cloudCol = mix(cloudCol, uCloudPearlTint, stepFoldToPearl);
            cloudCol = mix(cloudCol, uCloudTopTint, stepPearlToSun);

            // Subtle warm solar rim on sunlit crowns (attenuated at night so clouds never glow lavender)
            float sunRim = pow(sunCos, 4.0) * stepPearlToSun * smoothstep(0.15, 0.75, uDayFactor);
            cloudCol += uSunColor * sunRim * 0.08;

            // Gentle atmospheric horizon grounding at the very lowest degrees
            cloudCol = mix(mix(uSkyHorizonColor, cloudCol, 0.52), cloudCol, smoothstep(0.008, 0.065, elev));
            float nightCloudOpacity = mix(0.58, 1.0, smoothstep(0.08, 0.45, uDayFactor));
            skyCol = mix(skyCol, cloudCol, clamp(cathedralMask * uCloudOpacityScale * nightCloudOpacity, 0.0, 0.94));
          }
        }

        // 6. Distant Monsoon Sheet-Lightning Cloud Illumination
        skyCol += vec3(0.55, 0.66, 0.85) * uLightningFlash * (0.25 + 0.75 * smoothstep(0.0, 0.5, elev));

        gl_FragColor = vec4(softPosterSkyRollOff(skyCol), 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
}

function createCumulusCloudMaterial(
  sharedUniforms: GhibliShaderUniforms,
  cloudTexture: THREE.Texture,
  cloudTopTint: THREE.Color,
  cloudPearlTint: THREE.Color,
  cloudPeriwinkleTint: THREE.Color,
  cloudUndersideTint: THREE.Color
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uCloudMap: { value: cloudTexture },
    uCloudTopTint: { value: cloudTopTint },
    uCloudPearlTint: { value: cloudPearlTint },
    uCloudPeriwinkleTint: { value: cloudPeriwinkleTint },
    uCloudUndersideTint: { value: cloudUndersideTint },
    uCloudAlphaScale: { value: 0.86 },
    uSunRimTint: { value: new THREE.Color('#fff3d1') },
    uLightningBoost: { value: new THREE.Color(0, 0, 0) },
    uSkyTieColor: { value: new THREE.Color('#64bbd8') },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangPainterlyCumulusCloud',
    uniforms,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vSunRim;
      varying float vHorizonBlend;
      uniform vec3 uSunDirection;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // Evaluate smoothly-varying solar rim & distant horizon tie-in per vertex
        vec3 viewDir = normalize(wp.xyz - cameraPosition);
        float sunDot = max(dot(viewDir, normalize(uSunDirection)), 0.0);
        float sunDot2 = sunDot * sunDot;
        vSunRim = sunDot2 * sunDot2;
        float dist = length(wp.xz - cameraPosition.xz);
        vHorizonBlend = smoothstep(2000.0, 3400.0, dist) * 0.24;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vSunRim;
      varying float vHorizonBlend;
      uniform sampler2D uCloudMap;
      uniform vec3 uCloudTopTint;
      uniform vec3 uCloudPearlTint;
      uniform vec3 uCloudPeriwinkleTint;
      uniform vec3 uCloudUndersideTint;
      uniform float uCloudAlphaScale;
      uniform vec3 uSunRimTint;
      uniform vec3 uLightningBoost;
      uniform vec3 uSkyTieColor;

      void main() {
        // 1-tap pre-baked soft-feathered Kazuo Oga 4-band gouache cumulus billow (zero per-pixel smoothstep!)
        vec4 tex = texture2D(uCloudMap, vUv);
        float alpha = min(tex.a * uCloudAlphaScale, 0.92);
        if (alpha < 0.012) discard;

        vec3 cloudCol = mix(uCloudUndersideTint, uCloudPeriwinkleTint, tex.r);
        cloudCol = mix(cloudCol, uCloudPearlTint, tex.g);
        cloudCol = mix(cloudCol, uCloudTopTint, tex.b);

        // Warm sunlight crown rim scaled on CPU via uSunRimTint (zero glow at night)
        cloudCol += uSunRimTint * (0.03 + 0.09 * tex.b) * vSunRim;
        cloudCol += uLightningBoost * tex.g;

        // Soft sky tie-in pre-mixed on CPU via uSkyTieColor (zero per-pixel mix)
        cloudCol = mix(cloudCol, uSkyTieColor, vHorizonBlend * (1.0 - tex.b * 0.65));

        vec3 over = max(cloudCol - vec3(0.97), vec3(0.0));
        cloudCol = min(cloudCol, vec3(0.97) + over / (vec3(1.0) + over * 2.5));

        gl_FragColor = vec4(cloudCol, alpha);
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * GPU-animated slanted tropical rain streaks + camera-facing volumetric rain ribbons
 * centered smoothly around camera focus (zero CPU per-frame loop!).
 */
function buildTropicalRainLines(sharedUniforms: GhibliShaderUniforms): {
  lines: THREE.LineSegments
  material: THREE.ShaderMaterial
  ribbons: THREE.InstancedMesh
  ribbonMaterial: THREE.ShaderMaterial
} {
  const dropCount = 720
  const positions = new Float32Array(dropCount * 2 * 3)
  const seeds = new Float32Array(dropCount * 2 * 2) // [phase, endpointFlag]

  for (let i = 0; i < dropCount; i++) {
    const f1 = sampleCpuGouacheFbm(i * 1.37 + 3.1, i * 0.79 - 2.4)
    const f2 = sampleCpuGouacheFbm(i * 2.13 - 8.2, i * 1.61 + 5.7)
    const f3 = ((i * 73 + 19) % 197) / 197

    const rx = (f1 - 0.5) * 220.0
    const ry = f3 * 95.0
    const rz = (f2 - 0.5) * 220.0

    const i6 = i * 6
    positions[i6] = rx
    positions[i6 + 1] = ry
    positions[i6 + 2] = rz

    positions[i6 + 3] = rx
    positions[i6 + 4] = ry
    positions[i6 + 5] = rz

    const i4 = i * 4
    seeds[i4] = f3
    seeds[i4 + 1] = 0.0
    seeds[i4 + 2] = f3
    seeds[i4 + 3] = 1.0
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('aRainSeed', new THREE.BufferAttribute(seeds, 2))
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4000)

  const sharedRainCenter = new THREE.Vector3(0, 80, 0)
  const uniforms: Record<string, THREE.IUniform> = {
    uRainIntensity: { value: 0.0 },
    uRainCenter: { value: sharedRainCenter },
    uLightningFlash: { value: 0.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  const material = new THREE.ShaderMaterial({
    name: 'NaHangTropicalRainStreaks',
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec2 aRainSeed;
      varying float vTipFlag;
      varying float vShimmer;
      varying float vDistFade;
      uniform float uTime;
      uniform float uWindStrength;
      uniform vec2 uWindDir;
      uniform float uRainIntensity;
      uniform vec3 uRainCenter;

      void main() {
        float phase = aRainSeed.x;
        float speedJitter = 0.88 + 0.24 * fract(phase * 13.7);
        float fallSpeed = (42.0 + 18.0 * uRainIntensity) * speedJitter;
        float hSpan = 95.0;
        float yLocal = mod(position.y - uTime * fallSpeed, hSpan) - 20.0;
        float streakLen = (2.4 + 2.6 * uRainIntensity) * aRainSeed.y;

        float gust = 0.86 + 0.22 * sin(uTime * 1.45 + phase * 6.2831853);
        vec2 slant = normalize(uWindDir + vec2(0.0001)) * (0.34 + 0.68 * uWindStrength) * gust * streakLen;
        vec3 worldPos = vec3(
          uRainCenter.x + position.x - slant.x,
          uRainCenter.y + yLocal + streakLen,
          uRainCenter.z + position.z - slant.y
        );

        float camDist = length(worldPos - cameraPosition);
        vDistFade = smoothstep(3.0, 12.0, camDist) * (1.0 - smoothstep(68.0, 118.0, camDist));
        vShimmer = 0.72 + 0.28 * sin(uTime * 5.2 + phase * 31.4);
        vTipFlag = aRainSeed.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vTipFlag;
      varying float vShimmer;
      varying float vDistFade;
      uniform float uRainIntensity;
      uniform float uLightningFlash;
      uniform vec3 uSkyHorizonColor;
      uniform vec3 uSunColor;
      uniform float uDayFactor;

      void main() {
        if (uRainIntensity <= 0.02 || vDistFade <= 0.01) discard;
        vec3 baseCol = mix(
          vec3(0.56, 0.70, 0.88),
          mix(vec3(0.84, 0.92, 0.96), uSkyHorizonColor, 0.42),
          uDayFactor
        );
        vec3 col = baseCol + uSunColor * (0.08 * uDayFactor * vShimmer) + vec3(0.68, 0.80, 1.0) * (uLightningFlash * 0.35);
        float tipEnvelope = (0.35 + 0.65 * smoothstep(0.0, 0.14, vTipFlag)) * (1.0 - smoothstep(0.18, 1.0, vTipFlag) * 0.84);
        float alpha = tipEnvelope * vDistFade * (0.24 + 0.14 * vShimmer) * uRainIntensity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })

  const lines = new THREE.LineSegments(geom, material)
  lines.name = 'NaHangTropicalRainLines'
  lines.frustumCulled = false
  lines.visible = false
  lines.renderOrder = 8
  lines.matrixAutoUpdate = false
  lines.updateMatrix()

  // Camera-facing cylindrical-billboard volumetric rain ribbons child for soft translucent depth
  const ribbonCount = 240
  const ribbonGeom = new THREE.PlaneGeometry(1.0, 1.0)
  const ribbonOffsets = new Float32Array(ribbonCount * 3)
  const ribbonSeeds = new Float32Array(ribbonCount * 4)

  for (let i = 0; i < ribbonCount; i++) {
    const f1 = sampleCpuGouacheFbm(i * 1.73 + 11.4, i * 0.91 - 6.3)
    const f2 = sampleCpuGouacheFbm(i * 2.41 - 4.8, i * 1.33 + 9.2)
    const f3 = ((i * 59 + 31) % 211) / 211

    ribbonOffsets[i * 3] = (f1 - 0.5) * 124.0
    ribbonOffsets[i * 3 + 1] = f3 * 68.0
    ribbonOffsets[i * 3 + 2] = (f2 - 0.5) * 124.0

    ribbonSeeds[i * 4] = f3
    ribbonSeeds[i * 4 + 1] = 0.78 + ((i * 37) % 29) / 29 * 0.55 // width scale
    ribbonSeeds[i * 4 + 2] = 0.8 + ((i * 43) % 31) / 31 * 0.55 // length scale
    ribbonSeeds[i * 4 + 3] = 0.86 + ((i * 17) % 23) / 23 * 0.28 // speed scale
  }

  ribbonGeom.setAttribute('aRibbonOffset', new THREE.InstancedBufferAttribute(ribbonOffsets, 3))
  ribbonGeom.setAttribute('aRibbonSeed', new THREE.InstancedBufferAttribute(ribbonSeeds, 4))
  ribbonGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4000)

  const ribbonUniforms: Record<string, THREE.IUniform> = {
    uRainIntensity: { value: 0.0 },
    uRainCenter: { value: sharedRainCenter },
    uLightningFlash: { value: 0.0 },
  }
  bindSharedGhibliUniforms(ribbonUniforms, sharedUniforms)

  const ribbonMaterial = new THREE.ShaderMaterial({
    name: 'NaHangTropicalRainRibbons',
    uniforms: ribbonUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aRibbonOffset;
      attribute vec4 aRibbonSeed;
      varying vec2 vUv;
      varying float vShimmer;
      varying float vDistFade;
      uniform float uTime;
      uniform float uWindStrength;
      uniform vec2 uWindDir;
      uniform float uRainIntensity;
      uniform vec3 uRainCenter;

      void main() {
        float phase = aRibbonSeed.x;
        float fallSpeed = (38.0 + 18.0 * uRainIntensity) * aRibbonSeed.w;
        float hSpan = 68.0;
        float yLocal = mod(aRibbonOffset.y - uTime * fallSpeed, hSpan) - 16.0;
        float streakLen = (2.2 + 2.4 * uRainIntensity) * aRibbonSeed.z;

        float gust = 0.85 + 0.22 * sin(uTime * 1.45 + phase * 6.2831853);
        vec2 windXZ = normalize(uWindDir + vec2(0.0001)) * (0.30 + 0.64 * uWindStrength) * gust;
        vec3 streakDir = normalize(vec3(-windXZ.x, 1.0, -windXZ.y));

        vec3 basePos = vec3(
          uRainCenter.x + aRibbonOffset.x,
          uRainCenter.y + yLocal,
          uRainCenter.z + aRibbonOffset.z
        );

        vec3 toCam = normalize(cameraPosition - basePos);
        vec3 side = cross(streakDir, toCam);
        float sideLen = length(side);
        side = sideLen > 0.001 ? side / sideLen : vec3(1.0, 0.0, 0.0);

        float ribbonWidth = (0.026 + 0.022 * uRainIntensity) * aRibbonSeed.y;
        vec3 worldPos = basePos
          + side * (position.x * ribbonWidth)
          + streakDir * ((position.y + 0.5) * streakLen);

        float camDist = length(basePos - cameraPosition);
        vDistFade = smoothstep(2.8, 7.5, camDist) * (1.0 - smoothstep(42.0, 74.0, camDist));
        vShimmer = 0.7 + 0.3 * sin(uTime * 6.0 + phase * 37.7);
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vShimmer;
      varying float vDistFade;
      uniform float uRainIntensity;
      uniform float uLightningFlash;
      uniform vec3 uSkyHorizonColor;
      uniform vec3 uSunColor;
      uniform float uDayFactor;

      void main() {
        if (uRainIntensity <= 0.02 || vDistFade <= 0.01) discard;
        // Soft Gaussian-like horizontal core & tapered droplet head-to-tail (zero hard quad edges)
        float across = max(0.0, 1.0 - abs(vUv.x * 2.0 - 1.0));
        float softCore = pow(across, 1.85);
        float along = smoothstep(0.0, 0.16, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.35);

        vec3 baseCol = mix(
          vec3(0.58, 0.72, 0.90),
          mix(vec3(0.86, 0.94, 0.98), uSkyHorizonColor, 0.36),
          uDayFactor
        );
        vec3 col = baseCol + uSunColor * (0.12 * uDayFactor * vShimmer) + vec3(0.72, 0.84, 1.0) * (uLightningFlash * 0.42);
        float alpha = softCore * along * vDistFade * (0.28 + 0.16 * vShimmer) * uRainIntensity;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })

  const ribbons = new THREE.InstancedMesh(ribbonGeom, ribbonMaterial, ribbonCount)
  ribbons.name = 'NaHangTropicalRainRibbons'
  ribbons.frustumCulled = false
  ribbons.renderOrder = 8
  ribbons.matrixAutoUpdate = false
  ribbons.updateMatrix()
  const identityMat = new THREE.Matrix4()
  for (let i = 0; i < ribbonCount; i++) {
    ribbons.setMatrixAt(i, identityMat)
  }
  ribbons.instanceMatrix.needsUpdate = true
  lines.add(ribbons)

  return { lines, material, ribbons, ribbonMaterial }
}

/**
 * GPU-animated nocturnal fireflies drifting gently in calm riverside coves (`La Cà Quán` & NW coves).
 */
function buildNocturnalFireflies(
  sharedUniforms: GhibliShaderUniforms,
  terrain?: NaHangTerrainAccess
): {
  points: THREE.Points
  material: THREE.ShaderMaterial
} {
  const count = 150
  const positions = new Float32Array(count * 3)
  const phases = new Float32Array(count * 2)

  const sx = (terrain?.worldWidthM ?? 1000.0) / 1000.0
  const sz = (terrain?.worldDepthM ?? 880.0) / 880.0
  const baseRiverY = terrain?.tailraceWaterY ?? 62.0
  const resY = terrain?.reservoirWaterY ?? 112.0

  // Calm riverside & cove habitats (`La Cà Quán` bank, `Na hang Camping`, NW boat cove)
  const coveCenters: ReadonlyArray<readonly [number, number, number]> = [
    [-286 * sx, baseRiverY + 2.4, 232 * sz],
    [-348 * sx, baseRiverY + 2.8, 294 * sz],
    [-184 * sx, resY + 2.5, -118 * sz],
    [248 * sx, baseRiverY + 6.0, 292 * sz],
  ]

  for (let i = 0; i < count; i++) {
    const cove = coveCenters[i % coveCenters.length]
    const f1 = sampleCpuGouacheFbm(i * 1.91 + 4.2, i * 0.83 - 3.7)
    const f2 = sampleCpuGouacheFbm(i * 1.29 - 7.4, i * 2.17 + 1.9)
    const px = cove[0] + (f1 - 0.5) * 68.0
    const pz = cove[2] + (f2 - 0.5) * 68.0
    const py =
      terrain &&
      Math.abs(px) < terrain.worldWidthM * 0.48 &&
      Math.abs(pz) < terrain.worldDepthM * 0.48
        ? Math.max(cove[1], terrain.getTerrainHeight(px, pz) + 1.15 + (i % 5) * 0.42)
        : cove[1] + (i % 5) * 0.45

    positions[i * 3] = px
    positions[i * 3 + 1] = py
    positions[i * 3 + 2] = pz

    phases[i * 2] = (i / count) * Math.PI * 2.0
    phases[i * 2 + 1] = 0.75 + f1 * 0.65
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('aFireflyPhase', new THREE.BufferAttribute(phases, 2))
  geom.computeBoundingSphere()

  const uniforms: Record<string, THREE.IUniform> = {
    uFireflyIntensity: { value: 0.0 },
    uColAmber: { value: new THREE.Color(KAZUO_OGA_PALETTE.lanternAmber) },
    uColChartreuse: { value: new THREE.Color(KAZUO_OGA_PALETTE.foliageBacklitChartreuse) },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  const material = new THREE.ShaderMaterial({
    name: 'NaHangCoveFireflies',
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec2 aFireflyPhase;
      varying float vPulse;
      varying float vTintMix;
      uniform float uTime;

      void main() {
        float ph = aFireflyPhase.x;
        float sp = aFireflyPhase.y;
        vec3 pos = position;
        // Smooth Lissajous cove drift
        pos.x += sin(uTime * 0.65 * sp + ph) * 2.4;
        pos.y += sin(uTime * 1.15 * sp + ph * 1.7) * 0.75;
        pos.z += cos(uTime * 0.58 * sp + ph * 0.9) * 2.4;

        vPulse = pow(0.5 + 0.5 * sin(uTime * 2.4 * sp + ph * 3.1), 2.2);
        vTintMix = fract(ph * 0.3183);

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp(180.0 / max(-mvPos.z, 6.0), 2.5, 14.0) * (0.65 + 0.55 * vPulse);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vPulse;
      varying float vTintMix;
      uniform float uFireflyIntensity;
      uniform vec3 uColAmber;
      uniform vec3 uColChartreuse;

      void main() {
        if (uFireflyIntensity <= 0.02) discard;
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float glow = pow(1.0 - d, 2.4) * vPulse * uFireflyIntensity;
        vec3 col = mix(uColChartreuse, uColAmber, vTintMix * 0.65);
        gl_FragColor = vec4(col, glow);
      }
    `,
  })

  const points = new THREE.Points(geom, material)
  points.name = 'NaHangNocturnalCoveFireflies'
  points.visible = false
  points.renderOrder = 7

  return { points, material }
}

interface CloudBillboardItem {
  mesh: THREE.Mesh
  angleRad: number
  radiusM: number
  altitudeM: number
  angularSpeed: number
  bobPhase: number
}

interface NocturnalMatEntry {
  material: THREE.MeshStandardMaterial
  maxIntensity: number
}

interface NocturnalLanternEntry {
  x: number
  y: number
  z: number
  radius: number
  r: number
  g: number
  b: number
  baseIntensity: number
}

const SHADOW_BALANCED_FRUSTUM_HALF_M = 280
const SHADOW_SUN_DIST_M = 680.0
const SHADOW_FOCUS_MOVE_THRESH_SQ = 22.0 * 22.0
const SHADOW_SUN_COS_THRESH = Math.cos((0.5 * Math.PI) / 180.0)
const _shadowWorldUp = new THREE.Vector3(0, 1, 0)
const _shadowAltUp = new THREE.Vector3(0, 0, 1)
const _shadowSunOffset = new THREE.Vector3()
const _shadowLightBack = new THREE.Vector3()
const _shadowLightRight = new THREE.Vector3()
const _shadowLightUp = new THREE.Vector3()
const _shadowSnappedCenter = new THREE.Vector3()
const _lanternScratchColor = new THREE.Color()

/**
 * Builds the complete Studio Ghibli / Kazuo Oga Sky Dome, Multi-Layered Cumulus Clouds,
 * Diurnal Sun/Moon/Sky-Bounce Lighting, Nocturnal Window/Firefly Activation, and Northern Vietnam
 * Climate-Authentic Weather System.
 */
export function createNaHangSkyAndLighting(options: SkyAndLightingOptions): SkyAndLightingSystem {
  const { sharedUniforms, terrain } = options
  let activeDiurnal: DiurnalPresetId = options.initialDiurnal ?? 'day'
  let activeWeather: NaHangWeatherId = options.initialWeather ?? 'clear'

  const fromState = createEmptyAtmosphereState()
  const targetState = createEmptyAtmosphereState()
  const currentState = createEmptyAtmosphereState()

  computeTargetAtmosphereState(activeDiurnal, activeWeather, targetState)
  copyAtmosphereState(fromState, targetState)
  copyAtmosphereState(currentState, targetState)

  let transitionProgress = 1.0
  const transitionDurationSec = 1.15

  // 1. Directional Sun/Moon + Hemisphere Cobalt/Moss + Opposite Sky-Bounce Fill Lights
  const sunLight = new THREE.DirectionalLight(currentState.sunColor, currentState.sunIntensity)
  sunLight.name = 'NaHangPrimarySunMoonLight'
  sunLight.castShadow = options.enableShadows ?? true
  const initialMapRes = options.shadowMapSize ?? 2048
  let activeShadowTier: 'fast' | 'balanced' | 'high' =
    options.enableShadows === false ? 'fast' : initialMapRes <= 1024 ? 'balanced' : 'high'
  const highHalfShadow = Math.max(460, (terrain?.worldWidthM ?? 1000) * 0.48)
  const initialHalfShadow =
    activeShadowTier === 'balanced' ? SHADOW_BALANCED_FRUSTUM_HALF_M : highHalfShadow
  sunLight.shadow.mapSize.set(initialMapRes, initialMapRes)
  sunLight.shadow.camera.near = 40
  sunLight.shadow.camera.far = 1650
  sunLight.shadow.camera.left = -initialHalfShadow
  sunLight.shadow.camera.right = initialHalfShadow
  sunLight.shadow.camera.top = initialHalfShadow
  sunLight.shadow.camera.bottom = -initialHalfShadow
  sunLight.shadow.camera.updateProjectionMatrix()
  sunLight.shadow.bias = -0.00035
  sunLight.shadow.normalBias = 0.045

  const hemiLight = new THREE.HemisphereLight(
    currentState.hemiSky,
    currentState.hemiGround,
    currentState.hemiIntensity
  )
  hemiLight.name = 'NaHangKazuoOgaHemisphereLight'

  const skyBounceLight = new THREE.DirectionalLight(
    currentState.bounceColor,
    currentState.bounceIntensity
  )
  skyBounceLight.name = 'NaHangCobaltSkyBounceLight'
  skyBounceLight.castShadow = false

  // 2. Sky Dome (Cerulean-Turquoise Poster Sky + Distant Towering Cumulonimbus Cathedrals)
  const skyDomeGeom = new THREE.SphereGeometry(3600, 48, 32)
  const skyDomeMat = createSkyDomeMaterial(
    sharedUniforms,
    currentState.skyMid,
    currentState.cloudTopTint,
    currentState.cloudPearlTint,
    currentState.cloudPeriwinkleTint,
    currentState.cloudUndersideTint
  )
  const skyDomeMesh = new THREE.Mesh(skyDomeGeom, skyDomeMat)
  skyDomeMesh.name = 'NaHangSkyDomeMesh'
  skyDomeMesh.frustumCulled = false
  skyDomeMesh.renderOrder = 1
  skyDomeMesh.matrixAutoUpdate = false
  skyDomeMesh.updateMatrix()

  // 3. Towering 4-Band Kazuo Oga Cumulonimbus Cloud Cathedrals & Mid-Sky Cumulus Puffs
  //    Pre-baked once at startup into crisp 512x512 cel-stepped RGBA sprites + tight convex-hull cards
  const cloudCards = [
    createPainterlyCumulusCard(1),
    createPainterlyCumulusCard(2),
    createPainterlyCumulusCard(3),
  ]
  const cloudTextures = cloudCards.map((c) => c.texture)
  const cloudGeoms = cloudCards.map((c) => c.geometry)
  const cloudMaterials = cloudTextures.map((tex) =>
    createCumulusCloudMaterial(
      sharedUniforms,
      tex,
      currentState.cloudTopTint,
      currentState.cloudPearlTint,
      currentState.cloudPeriwinkleTint,
      currentState.cloudUndersideTint
    )
  )
  const cloudsGroup = new THREE.Group()
  cloudsGroup.name = 'NaHangPainterlyCumulusClouds'

  const cloudItems: CloudBillboardItem[] = []
  const cloudCount = 24
  for (let i = 0; i < cloudCount; i++) {
    const tier = i % 3 // 0 & 1 = grand towering horizon cumulonimbus cathedrals, 2 = high Kiki mid-sky puffs
    const angle = (i / cloudCount) * Math.PI * 2.0 + ((i * 19) % 5) * 0.065
    const radiusM =
      tier === 0
        ? 2760 + (i % 4) * 115
        : tier === 1
          ? 2560 + (i % 4) * 105
          : 1880 + (i % 4) * 110
    const altitudeM =
      tier === 0
        ? 445 + (i % 3) * 58
        : tier === 1
          ? 415 + (i % 3) * 52
          : 640 + (i % 3) * 48
    const widthM =
      tier === 0
        ? 1340 + (i % 4) * 155
        : tier === 1
          ? 1120 + (i % 3) * 130
          : 540 + (i % 3) * 85
    const heightM =
      tier === 2 ? widthM * (0.64 + (i % 2) * 0.06) : widthM * (0.88 + (i % 3) * 0.05)

    const mesh = new THREE.Mesh(cloudGeoms[tier], cloudMaterials[tier])
    mesh.scale.set(widthM, heightM, 1.0)
    mesh.renderOrder = 2
    cloudsGroup.add(mesh)

    cloudItems.push({
      mesh,
      angleRad: angle,
      radiusM,
      altitudeM,
      angularSpeed: (0.0038 + tier * 0.0018) * (i % 2 === 0 ? 1 : 0.84),
      bobPhase: i * 0.77,
    })
  }

  // 4. Rain Streaks, Volumetric Rain Ribbons & Nocturnal Cove Fireflies
  const {
    lines: rainLines,
    material: rainMaterial,
    ribbons: rainRibbons,
    ribbonMaterial: rainRibbonMaterial,
  } = buildTropicalRainLines(sharedUniforms)
  const { points: firefliesPoints, material: firefliesMaterial } = buildNocturnalFireflies(
    sharedUniforms,
    terrain
  )

  // Nocturnal emissive window & uniform-array lantern registries (zero PointLight shader recompiles!)
  const nocturnalMats: NocturnalMatEntry[] = []
  const nocturnalLanterns: NocturnalLanternEntry[] = []
  const lanternAmberCol = new THREE.Color(KAZUO_OGA_PALETTE.lanternAmber)
  let currentLightningFlash = 0.0

  let shadowFocusInitialized = false
  const lastShadowFocus = new THREE.Vector3(Infinity, Infinity, Infinity)
  const lastShadowSunDir = new THREE.Vector3(0, 1, 0)

  const syncNocturnalLanternUniforms = (): void => {
    const noc = currentState.nocturnalGlow
    const posRadArr = sharedUniforms.uLanternPosRad.value
    const colIntArr = sharedUniforms.uLanternColorInt.value
    const count = Math.min(nocturnalLanterns.length, MAX_NOCTURNAL_LANTERNS)
    sharedUniforms.uLanternCount.value = count
    for (let i = 0; i < count; i++) {
      const l = nocturnalLanterns[i]
      posRadArr[i].set(l.x, l.y, l.z, l.radius)
      colIntArr[i].set(l.r, l.g, l.b, noc * l.baseIntensity)
    }
    for (let i = count; i < MAX_NOCTURNAL_LANTERNS; i++) {
      posRadArr[i].set(0.0, 0.0, 0.0, 0.0)
      colIntArr[i].set(0.0, 0.0, 0.0, 0.0)
    }
  }

  const syncShadowCameraToFocus = (focus: THREE.Vector3, force = false): boolean => {
    const sunRotated =
      !shadowFocusInitialized || currentState.sunDir.dot(lastShadowSunDir) < SHADOW_SUN_COS_THRESH

    // On HIGH, keep the full ±480m valley shadow frustum anchored at valley origin (0,0,0)
    // so the entire Na Hang valley receives live soft shadows from Overview & gameplay angles.
    if (activeShadowTier === 'high') {
      if (!force && shadowFocusInitialized && !sunRotated) {
        return false
      }
      _shadowSunOffset.set(
        currentState.sunDir.x * SHADOW_SUN_DIST_M,
        Math.max(95.0, currentState.sunDir.y * SHADOW_SUN_DIST_M),
        currentState.sunDir.z * SHADOW_SUN_DIST_M
      )
      sunLight.target.position.set(0, 0, 0)
      sunLight.position.copy(_shadowSunOffset)
      sunLight.target.updateMatrixWorld()
      sunLight.updateMatrixWorld()
      lastShadowFocus.set(0, 0, 0)
      lastShadowSunDir.copy(currentState.sunDir)
      shadowFocusInitialized = true
      return true
    }

    const movedTooFar =
      !shadowFocusInitialized ||
      focus.distanceToSquared(lastShadowFocus) > SHADOW_FOCUS_MOVE_THRESH_SQ
    if (!force && !movedTooFar && !sunRotated) {
      return false
    }

    _shadowSunOffset.set(
      currentState.sunDir.x * SHADOW_SUN_DIST_M,
      Math.max(95.0, currentState.sunDir.y * SHADOW_SUN_DIST_M),
      currentState.sunDir.z * SHADOW_SUN_DIST_M
    )
    _shadowLightBack.copy(_shadowSunOffset).normalize()
    const upRef = Math.abs(_shadowLightBack.y) > 0.96 ? _shadowAltUp : _shadowWorldUp
    _shadowLightRight.crossVectors(upRef, _shadowLightBack).normalize()
    _shadowLightUp.crossVectors(_shadowLightBack, _shadowLightRight)

    const mapRes = Math.max(1, sunLight.shadow.mapSize.x || 1024)
    const texelWorldSize = (SHADOW_BALANCED_FRUSTUM_HALF_M * 2.0) / mapRes
    const uProj = Math.round(focus.dot(_shadowLightRight) / texelWorldSize) * texelWorldSize
    const vProj = Math.round(focus.dot(_shadowLightUp) / texelWorldSize) * texelWorldSize
    const dProj = focus.dot(_shadowLightBack)

    _shadowSnappedCenter
      .set(0, 0, 0)
      .addScaledVector(_shadowLightRight, uProj)
      .addScaledVector(_shadowLightUp, vProj)
      .addScaledVector(_shadowLightBack, dProj)

    sunLight.target.position.copy(_shadowSnappedCenter)
    sunLight.position.copy(_shadowSnappedCenter).add(_shadowSunOffset)
    sunLight.target.updateMatrixWorld()
    sunLight.updateMatrixWorld()

    lastShadowFocus.copy(focus)
    lastShadowSunDir.copy(currentState.sunDir)
    shadowFocusInitialized = true
    return true
  }

  const applyAtmosphereToScene = (timeSec: number, cameraFocus?: THREE.Vector3): void => {
    // Shared global uniforms (referenced by all terrain, gouache, foliage, grass & water shaders!)
    sharedUniforms.uTime.value = timeSec
    sharedUniforms.uSunDirection.value.copy(currentState.sunDir)
    sharedUniforms.uSunColor.value.copy(currentState.sunColor)
    sharedUniforms.uSkyZenithColor.value.copy(currentState.skyZenith)
    sharedUniforms.uSkyHorizonColor.value.copy(currentState.skyHorizon)
    sharedUniforms.uDayFactor.value = currentState.dayFactor
    sharedUniforms.uNightFactor.value = currentState.nocturnalGlow
    sharedUniforms.uWetness.value = currentState.wetness
    sharedUniforms.uWindStrength.value = currentState.windStrength
    sharedUniforms.uWindDir.value.copy(currentState.windDir)
    sharedUniforms.uMistDensity.value = currentState.mistDensity

    // Occasional soft distant monsoon sheet-lightning pulse (deterministic & smooth)
    let lightningFlash = 0.0
    if (currentState.lightningChance > 0.05) {
      const wave = Math.sin(timeSec * 1.37) * Math.sin(timeSec * 3.91 + 1.4)
      if (wave > 0.91) {
        lightningFlash = ((wave - 0.91) / 0.09) * currentState.lightningChance
      }
    }
    currentLightningFlash = lightningFlash

    // Scene lights (preserve texel-snapped sunLight.target offset!)
    const tx = sunLight.target.position.x
    const ty = sunLight.target.position.y
    const tz = sunLight.target.position.z
    sunLight.position.set(
      tx + currentState.sunDir.x * SHADOW_SUN_DIST_M,
      ty + Math.max(95.0, currentState.sunDir.y * SHADOW_SUN_DIST_M),
      tz + currentState.sunDir.z * SHADOW_SUN_DIST_M
    )
    sunLight.color.copy(currentState.sunColor)
    sunLight.intensity = currentState.sunIntensity + lightningFlash * 1.1

    hemiLight.color.copy(currentState.hemiSky)
    hemiLight.groundColor.copy(currentState.hemiGround)
    hemiLight.intensity = currentState.hemiIntensity

    skyBounceLight.position.set(
      -currentState.sunDir.x * 320.0,
      240.0,
      -currentState.sunDir.z * 320.0
    )
    skyBounceLight.color.copy(currentState.bounceColor)
    skyBounceLight.intensity = currentState.bounceIntensity

    // Sky Dome uniforms
    skyDomeMat.uniforms.uSkyMidColor.value.copy(currentState.skyMid)
    skyDomeMat.uniforms.uCloudTopTint.value.copy(currentState.cloudTopTint)
    skyDomeMat.uniforms.uCloudPearlTint.value.copy(currentState.cloudPearlTint)
    skyDomeMat.uniforms.uCloudPeriwinkleTint.value.copy(currentState.cloudPeriwinkleTint)
    skyDomeMat.uniforms.uCloudUndersideTint.value.copy(currentState.cloudUndersideTint)
    skyDomeMat.uniforms.uCloudOpacityScale.value = currentState.cloudOpacityScale
    skyDomeMat.uniforms.uStarIntensity.value = currentState.starIntensity
    skyDomeMat.uniforms.uRainbowIntensity.value = currentState.rainbowIntensity
    skyDomeMat.uniforms.uLightningFlash.value = lightningFlash

    // Cumulus Cloud uniforms & gentle horizon drift (skip CPU transform work when hidden on balanced/fast)
    if (cloudsGroup.visible) {
      const nightAlphaFade = 0.56 + 0.44 * lutSmoothstep(0.08, 0.45, currentState.dayFactor)
      const cloudAlphaScale = Math.min(0.92, currentState.cloudOpacityScale * 0.90 * nightAlphaFade)
      const sunRimWeight = lutSmoothstep(0.16, 0.72, currentState.dayFactor)
      const lightScale = lightningFlash * 0.5
      for (let m = 0; m < cloudMaterials.length; m++) {
        const cm = cloudMaterials[m]
        cm.uniforms.uCloudTopTint.value.copy(currentState.cloudTopTint)
        cm.uniforms.uCloudPearlTint.value.copy(currentState.cloudPearlTint)
        cm.uniforms.uCloudPeriwinkleTint.value.copy(currentState.cloudPeriwinkleTint)
        cm.uniforms.uCloudUndersideTint.value.copy(currentState.cloudUndersideTint)
        cm.uniforms.uCloudAlphaScale.value = cloudAlphaScale
        ;(cm.uniforms.uSunRimTint.value as THREE.Color)
          .copy(currentState.sunColor)
          .multiplyScalar(sunRimWeight)
        ;(cm.uniforms.uLightningBoost.value as THREE.Color).setRGB(
          0.75 * lightScale,
          0.84 * lightScale,
          1.0 * lightScale
        )
        ;(cm.uniforms.uSkyTieColor.value as THREE.Color)
          .copy(currentState.skyHorizon)
          .lerp(currentState.skyZenith, 0.32)
      }

      const driftScale = 0.45 + currentState.windStrength * 1.35
      for (let i = 0; i < cloudItems.length; i++) {
        const item = cloudItems[i]
        const ang = item.angleRad + timeSec * item.angularSpeed * driftScale
        const cx = Math.cos(ang) * item.radiusM
        const cz = Math.sin(ang) * item.radiusM
        const cy = item.altitudeM + Math.sin(timeSec * 0.18 + item.bobPhase) * 4.5
        item.mesh.position.set(cx, cy, cz)
        // Face smoothly inward toward the valley center without per-frame Vector3 allocations
        item.mesh.rotation.set(0.04, Math.atan2(-cx, -cz), 0.0)
      }
    }

    // Rain visibility & focus anchor
    if (currentState.rainIntensity > 0.02) {
      rainLines.visible = true
      rainMaterial.uniforms.uRainIntensity.value = currentState.rainIntensity
      rainMaterial.uniforms.uLightningFlash.value = lightningFlash
      rainRibbonMaterial.uniforms.uRainIntensity.value = currentState.rainIntensity
      rainRibbonMaterial.uniforms.uLightningFlash.value = lightningFlash
      if (cameraFocus) {
        ;(rainMaterial.uniforms.uRainCenter.value as THREE.Vector3).set(
          cameraFocus.x,
          cameraFocus.y + 18.0,
          cameraFocus.z
        )
      }
    } else {
      rainLines.visible = false
    }

    // Nocturnal cove fireflies
    if (currentState.fireflyFactor > 0.02) {
      firefliesPoints.visible = true
      firefliesMaterial.uniforms.uFireflyIntensity.value = currentState.fireflyFactor
    } else {
      firefliesPoints.visible = false
    }

    // Nocturnal windows & uniform-array warm amber lanterns (zero PointLight shader recompiles!)
    const noc = currentState.nocturnalGlow
    for (let i = 0; i < nocturnalMats.length; i++) {
      const entry = nocturnalMats[i]
      if (
        entry.material.emissive.r === 0 &&
        entry.material.emissive.g === 0 &&
        entry.material.emissive.b === 0
      ) {
        entry.material.emissive.copy(lanternAmberCol)
      }
      entry.material.emissiveIntensity = noc * entry.maxIntensity
    }
    syncNocturnalLanternUniforms()
  }

  // Apply initial state immediately on frame 0
  applyAtmosphereToScene(0.0)

  const group = new THREE.Group()
  group.name = 'NaHangSkyAndLighting'
  group.add(
    sunLight,
    sunLight.target,
    hemiLight,
    skyBounceLight,
    skyDomeMesh,
    cloudsGroup,
    rainLines,
    firefliesPoints
  )

  const triggerTransition = (immediate: boolean): void => {
    if (immediate) {
      computeTargetAtmosphereState(activeDiurnal, activeWeather, targetState)
      copyAtmosphereState(fromState, targetState)
      copyAtmosphereState(currentState, targetState)
      transitionProgress = 1.0
      applyAtmosphereToScene(sharedUniforms.uTime.value)
      return
    }
    copyAtmosphereState(fromState, currentState)
    computeTargetAtmosphereState(activeDiurnal, activeWeather, targetState)
    transitionProgress = 0.0
  }

  const setDiurnalPreset = (preset: DiurnalPresetId, immediate = false): void => {
    if (preset === activeDiurnal && !immediate) return
    activeDiurnal = preset
    triggerTransition(immediate)
  }

  const setWeather = (weather: NaHangWeatherId, immediate = false): void => {
    if (weather === activeWeather && !immediate) return
    activeWeather = weather
    triggerTransition(immediate)
  }

  const registerNocturnalMaterials = (
    materials: ReadonlyArray<THREE.MeshStandardMaterial>,
    maxEmissiveIntensity = 1.35
  ): void => {
    for (let i = 0; i < materials.length; i++) {
      nocturnalMats.push({ material: materials[i], maxIntensity: maxEmissiveIntensity })
    }
    applyAtmosphereToScene(sharedUniforms.uTime.value)
  }

  const registerNocturnalLantern = (
    pos: THREE.Vector3,
    colorHex: number | THREE.ColorRepresentation,
    baseIntensity = 2.2,
    radius = 45.0
  ): void => {
    if (nocturnalLanterns.length >= MAX_NOCTURNAL_LANTERNS) return
    _lanternScratchColor.set(colorHex)
    nocturnalLanterns.push({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      radius: Math.max(1.0, radius),
      r: _lanternScratchColor.r,
      g: _lanternScratchColor.g,
      b: _lanternScratchColor.b,
      baseIntensity,
    })
    syncNocturnalLanternUniforms()
  }

  const registerNocturnalPointLight = (light: THREE.PointLight, maxIntensity = 2.2): void => {
    // Permanently disable dynamic THREE.PointLight so diurnal transitions never recompile shaders;
    // route its parameters into the GPU uniform-array lantern table instead.
    light.intensity = 0.0
    light.visible = false
    registerNocturnalLantern(
      light.position,
      light.color,
      maxIntensity,
      light.distance > 0 ? light.distance : 45.0
    )
  }

  const update = (dt: number, timeSec: number, cameraFocus?: THREE.Vector3): void => {
    if (transitionProgress < 1.0) {
      const safeDt = Math.max(0.0, Math.min(0.25, dt))
      transitionProgress = Math.min(1.0, transitionProgress + safeDt / transitionDurationSec)
      lerpAtmosphereState(currentState, fromState, targetState, transitionProgress)
    }
    applyAtmosphereToScene(timeSec, cameraFocus)
  }

  const applyQualityTier = (tier: 'fast' | 'balanced' | 'high'): void => {
    activeShadowTier = tier
    const wasCloudsVisible = cloudsGroup.visible
    cloudsGroup.visible = tier === 'high'
    if (cloudsGroup.visible && !wasCloudsVisible) {
      applyAtmosphereToScene(sharedUniforms.uTime.value)
    }
    rainRibbons.count = tier === 'fast' ? 80 : tier === 'balanced' ? 160 : 240
    if (tier === 'fast') {
      sunLight.castShadow = false
      return
    }

    sunLight.castShadow = true
    const targetRes = tier === 'balanced' ? 1024 : 2048
    if (sunLight.shadow.mapSize.x !== targetRes || sunLight.shadow.mapSize.y !== targetRes) {
      sunLight.shadow.map?.dispose()
      sunLight.shadow.map = null
      sunLight.shadow.mapSize.set(targetRes, targetRes)
    }

    const halfShadow = tier === 'balanced' ? SHADOW_BALANCED_FRUSTUM_HALF_M : highHalfShadow
    sunLight.shadow.camera.near = 40
    sunLight.shadow.camera.far = 1650
    sunLight.shadow.camera.left = -halfShadow
    sunLight.shadow.camera.right = halfShadow
    sunLight.shadow.camera.top = halfShadow
    sunLight.shadow.camera.bottom = -halfShadow
    sunLight.shadow.camera.updateProjectionMatrix()
    if (tier === 'high') {
      sunLight.target.position.set(0, 0, 0)
      sunLight.target.updateMatrixWorld()
    }
    shadowFocusInitialized = false
  }

  const dispose = (): void => {
    skyDomeGeom.dispose()
    skyDomeMat.dispose()
    for (const geom of cloudGeoms) geom.dispose()
    for (const tex of cloudTextures) tex.dispose()
    for (const mat of cloudMaterials) mat.dispose()
    rainLines.geometry.dispose()
    rainMaterial.dispose()
    rainRibbons.geometry.dispose()
    rainRibbons.dispose()
    rainRibbonMaterial.dispose()
    firefliesPoints.geometry.dispose()
    firefliesMaterial.dispose()
    sunLight.shadow.map?.dispose()
  }

  return {
    group,
    sunLight,
    hemiLight,
    skyBounceLight,
    skyDomeMesh,
    cloudsGroup,
    rainLines,
    firefliesPoints,
    getDiurnalPreset: () => activeDiurnal,
    getWeather: () => activeWeather,
    getNocturnalFactor: () => currentState.nocturnalGlow,
    getRainIntensity: () => currentState.rainIntensity,
    getLightningFlash: () => currentLightningFlash,
    setDiurnalPreset,
    setWeather,
    registerNocturnalMaterials,
    registerNocturnalPointLight,
    registerNocturnalLantern,
    syncShadowCameraToFocus,
    applyQualityTier,
    update,
    dispose,
  }
}
