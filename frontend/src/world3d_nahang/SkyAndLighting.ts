import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from './contracts'
import type { DiurnalPresetId, NaHangWeatherId } from './contracts'
import { bindSharedGhibliUniforms, sampleCpuGouacheFbm } from './GhibliMaterials'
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
  setDiurnalPreset(preset: DiurnalPresetId, immediate?: boolean): void
  setWeather(weather: NaHangWeatherId, immediate?: boolean): void
  registerNocturnalMaterials(
    materials: ReadonlyArray<THREE.MeshStandardMaterial>,
    maxEmissiveIntensity?: number
  ): void
  registerNocturnalPointLight(light: THREE.PointLight, maxIntensity?: number): void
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
    skyZenith: '#2c62ab',
    skyMid: '#6ea8de',
    skyHorizon: '#ffd2b3',
    hemiSky: '#7ab2eb',
    hemiGround: '#3b7362',
    hemiIntensity: 0.94,
    bounceColor: '#5d98de',
    bounceIntensity: 0.56,
    cloudTopTint: '#ffefe0',
    cloudUndersideTint: '#8da4d4',
    dayFactor: 0.74,
    starIntensity: 0.12,
    nocturnalGlow: 0.3,
    fireflyFactor: 0.14,
    baseMist: 0.12,
  },
  day: {
    // Radiant Ghibli summer sky: deep cerulean-cobalt (#2c80d4 -> #5db4f0) grading to creamy-aqua (#d2f0f7)
    sunDirection: [0.54, 0.72, 0.43],
    sunColor: '#fff3d1',
    sunIntensity: 2.55,
    skyZenith: '#2172cc',
    skyMid: '#5db4f0',
    skyHorizon: '#d2f0f7',
    hemiSky: '#6ec2f7',
    hemiGround: '#3d8768',
    hemiIntensity: 1.08,
    bounceColor: '#56a6e8',
    bounceIntensity: 0.64,
    cloudTopTint: '#fffdf6',
    cloudUndersideTint: '#94aee0',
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
    cloudUndersideTint: '#7f93c7',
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
    cloudTopTint: '#6482b0',
    cloudUndersideTint: '#2d426b',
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
    sunColor: new THREE.Color('#fff5e0'),
    sunIntensity: 2.35,
    skyZenith: new THREE.Color('#2d68b8'),
    skyMid: new THREE.Color('#6ba6d9'),
    skyHorizon: new THREE.Color('#cbe2e8'),
    hemiSky: new THREE.Color('#7fb5e6'),
    hemiGround: new THREE.Color('#687d4f'),
    hemiIntensity: 0.92,
    bounceColor: new THREE.Color('#6d9ad4'),
    bounceIntensity: 0.42,
    cloudTopTint: new THREE.Color(KAZUO_OGA_PALETTE.cumulusIvory),
    cloudUndersideTint: new THREE.Color(KAZUO_OGA_PALETTE.cumulusPeriwinkle),
    dayFactor: 1.0,
    starIntensity: 0.0,
    nocturnalGlow: 0.0,
    fireflyFactor: 0.0,
    windStrength: GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.clearWindStrength,
    windDir: new THREE.Vector2(
      GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.defaultDirXZ[0],
      GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.defaultDirXZ[1]
    ),
    mistDensity: 0.22,
    wetness: 0.0,
    rainIntensity: 0.0,
    rainbowIntensity: 0.0,
    cloudOpacityScale: 0.9,
    lightningChance: 0.0,
  }
}

const _overcastSlateZenith = new THREE.Color('#4a5f78')
const _overcastSlateMid = new THREE.Color('#6c8296')
const _overcastJadeHorizon = new THREE.Color('#9ab0b5')
const _overcastCloudTop = new THREE.Color('#aebbc9')
const _overcastCloudBase = new THREE.Color('#5a6b82')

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

  out.cloudTopTint
    .set(d.cloudTopTint)
    .lerp(_overcastCloudTop, w.skyOvercastDesat * 0.72 * d.dayFactor)
  out.cloudUndersideTint
    .set(d.cloudUndersideTint)
    .lerp(_overcastCloudBase, w.skyOvercastDesat * 0.72 * d.dayFactor)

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

/**
 * Generates a `512×256` Studio Ghibli / Kazuo Oga flat-bottomed towering cumulus cloud texture.
 * Encodes:
 *  - Alpha: soft flat-bottomed billowing cumulus silhouette
 *  - Red: sunlit upper billow weight (0 = flat lavender-periwinkle underside, 1 = cream-ivory dome top)
 *  - Green: inner fold highlight breakup
 */
function createPainterlyCumulusTexture(variantSeed: number): THREE.Texture {
  if (typeof document !== 'undefined') {
    const w = 512
    const h = 300
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.clearRect(0, 0, w, h)

      // Multi-tiered Studio Ghibli summer cumulonimbus billows:
      // crisp cauliflower gouache domes (#fffdf6) + soft periwinkle-lavender shadow bellies (#94aee0)
      interface Lobe {
        x: number
        y: number
        r: number
        topWeight: number
      }
      const sA = (variantSeed % 3) * 16 - 14
      const sB = ((variantSeed + 1) % 3) * 14 - 12
      const lobes: Lobe[] = [
        // Wide flat condensation base tier (periwinkle-lavender belly)
        { x: 92, y: 218, r: 54, topWeight: 0.14 },
        { x: 152, y: 212, r: 66, topWeight: 0.18 },
        { x: 224, y: 208, r: 74, topWeight: 0.2 },
        { x: 298, y: 210, r: 72, topWeight: 0.19 },
        { x: 368, y: 214, r: 62, topWeight: 0.16 },
        { x: 422, y: 220, r: 48, topWeight: 0.14 },
        // Sculpted mid-cloud billow folds
        { x: 136 + sA, y: 170, r: 62, topWeight: 0.54 },
        { x: 206 - sB, y: 156, r: 76, topWeight: 0.64 },
        { x: 286 + sB, y: 158, r: 74, topWeight: 0.62 },
        { x: 356 - sA, y: 172, r: 58, topWeight: 0.52 },
        // Upper cauliflower cumulonimbus turret lobes (crisp sunlit ivory-cream)
        { x: 178 + sB, y: 118, r: 58, topWeight: 0.88 },
        { x: 244 + sA, y: 98, r: 70, topWeight: 0.96 },
        { x: 312 - sB, y: 112, r: 62, topWeight: 0.91 },
        // Crisp sunlit crown cauliflower buds
        { x: 216 + sA, y: 68, r: 46, topWeight: 1.0 },
        { x: 268 - sA, y: 64, r: 50, topWeight: 1.0 },
        { x: 304 + sB * 0.6, y: 82, r: 42, topWeight: 0.97 },
      ]

      // Pass 1: Crisp-edged gouache lobes (solid interior alpha out to 0.76*r, clean feather 0.76..1.0)
      for (const lobe of lobes) {
        const shade = Math.round(45 + lobe.topWeight * 210)
        const highlight = Math.min(255, shade + 28)
        const grad = ctx.createRadialGradient(
          lobe.x - lobe.r * 0.18,
          lobe.y - lobe.r * 0.24,
          lobe.r * 0.1,
          lobe.x,
          lobe.y,
          lobe.r
        )
        grad.addColorStop(0.0, `rgba(${highlight}, ${shade}, 235, 0.97)`)
        grad.addColorStop(0.74, `rgba(${shade}, ${Math.max(38, shade - 14)}, 215, 0.92)`)
        grad.addColorStop(
          0.91,
          `rgba(${Math.max(40, shade - 28)}, ${Math.max(36, shade - 28)}, 195, 0.42)`
        )
        grad.addColorStop(1.0, 'rgba(50, 58, 175, 0.0)')
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(lobe.x, lobe.y, lobe.r, 0, Math.PI * 2)
        ctx.fill()
      }

      // Pass 2: Flat horizontal condensation base below y = 228 for signature Ghibli cumulus silhouette!
      ctx.globalCompositeOperation = 'destination-out'
      const baseCut = ctx.createLinearGradient(0, 224, 0, 266)
      baseCut.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)')
      baseCut.addColorStop(0.5, 'rgba(0, 0, 0, 0.82)')
      baseCut.addColorStop(1.0, 'rgba(0, 0, 0, 1.0)')
      ctx.fillStyle = baseCut
      ctx.fillRect(0, 224, w, h - 224)
      ctx.globalCompositeOperation = 'source-over'

      const tex = new THREE.CanvasTexture(canvas)
      tex.wrapS = THREE.ClampToEdgeWrapping
      tex.wrapT = THREE.ClampToEdgeWrapping
      tex.needsUpdate = true
      return tex
    }
  }

  // Headless / JSDOM fallback cumulus silhouette
  const rw = 64
  const rh = 32
  const data = new Uint8Array(rw * rh * 4)
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const u = x / (rw - 1)
      const v = 1.0 - y / (rh - 1) // 0 bottom, 1 top
      const dome = Math.sin(u * Math.PI) * 0.85
      const inside = v > 0.2 && v < 0.2 + dome * 0.72 ? 1.0 : 0.0
      const shade = Math.round(Math.min(1.0, (v - 0.2) / 0.65) * 255)
      const idx = (y * rw + x) * 4
      data[idx] = shade
      data[idx + 1] = shade
      data[idx + 2] = 210
      data[idx + 3] = Math.round(inside * 220)
    }
  }
  const fallback = new THREE.DataTexture(data, rw, rh, THREE.RGBAFormat)
  fallback.needsUpdate = true
  return fallback
}

function createSkyDomeMaterial(
  sharedUniforms: GhibliShaderUniforms,
  skyMidColor: THREE.Color
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uSkyMidColor: { value: skyMidColor },
    uStarIntensity: { value: 0.0 },
    uRainbowIntensity: { value: 0.0 },
    uLightningFlash: { value: 0.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangKazuoOgaSkyDome',
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vSkyDir;
      void main() {
        vSkyDir = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vSkyDir;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenithColor;
      uniform vec3 uSkyMidColor;
      uniform vec3 uSkyHorizonColor;
      uniform float uDayFactor;
      uniform float uTime;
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

      void main() {
        vec3 dir = normalize(vSkyDir);
        float elev = clamp(dir.y, -0.15, 1.0);

        // 1. Multi-band Radiant Ghibli Summer Sky Gouache Gradient:
        //    creamy-aqua horizon (#d2f0f7) -> summer azure (#5db4f0) -> deep cerulean-cobalt (#2172cc)
        float lowerMix = smoothstep(-0.02, 0.19, elev);
        float upperMix = smoothstep(0.14, 0.68, elev);
        vec3 skyCol = mix(uSkyHorizonColor, uSkyMidColor, lowerMix);
        skyCol = mix(skyCol, uSkyZenithColor, upperMix);

        // 2. Directional Solar Mie Aureole & Crisp-Soft Sun / Moon Disc
        vec3 sunDir = normalize(uSunDirection);
        float sunCos = max(dot(dir, sunDir), 0.0);
        float mieGlow = pow(sunCos, 5.5) * 0.42 + pow(sunCos, 24.0) * 0.32;
        float disc = smoothstep(0.9982, 0.9994, sunCos);
        skyCol += uSunColor * (mieGlow * (0.28 + 0.72 * uDayFactor) + disc * mix(0.85, 1.65, uDayFactor));

        // Warm horizon band near sunrise / sunset
        float horizonGlow = (1.0 - smoothstep(0.0, 0.32, abs(elev))) * pow(sunCos, 2.2) * (1.0 - abs(uDayFactor - 0.62));
        skyCol += uSunColor * horizonGlow * 0.26;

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
          // Primary rainbow forms around cos(42 deg) ~= 0.743
          float bandT = (antiCos - 0.726) / 0.034;
          if (bandT > 0.0 && bandT < 1.0) {
            float bell = sin(bandT * 3.14159265);
            float aboveHorizon = smoothstep(-0.01, 0.16, elev);
            vec3 bowCol = rainbowSpectrum(bandT);
            skyCol += bowCol * bell * aboveHorizon * uRainbowIntensity * 0.28;
          }
        }

        // 5. Distant Monsoon Sheet-Lightning Cloud Illumination
        skyCol += vec3(0.55, 0.66, 0.85) * uLightningFlash * (0.25 + 0.75 * smoothstep(0.0, 0.5, elev));

        gl_FragColor = vec4(skyCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

function createCumulusCloudMaterial(
  sharedUniforms: GhibliShaderUniforms,
  cloudTexture: THREE.Texture,
  cloudTopTint: THREE.Color,
  cloudUndersideTint: THREE.Color
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uCloudMap: { value: cloudTexture },
    uCloudTopTint: { value: cloudTopTint },
    uCloudUndersideTint: { value: cloudUndersideTint },
    uCloudOpacityScale: { value: 0.92 },
    uLightningFlash: { value: 0.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangPainterlyCumulusCloud',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform sampler2D uCloudMap;
      uniform vec3 uCloudTopTint;
      uniform vec3 uCloudUndersideTint;
      uniform float uCloudOpacityScale;
      uniform float uLightningFlash;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uSkyHorizonColor;
      uniform float uDayFactor;

      void main() {
        vec4 tex = texture2D(uCloudMap, vUv);
        float alpha = clamp(smoothstep(0.04, 0.68, tex.a) * uCloudOpacityScale, 0.0, 0.98);
        if (alpha < 0.015) discard;

        // Crisp 2-tone + sunlit rim Kazuo Oga cumulonimbus gouache shading:
        // soft periwinkle-lavender belly -> sculpted midtone -> radiant ivory-cream (#fffdf6) cauliflower dome!
        float domeWeight = smoothstep(0.24, 0.78, tex.r);
        float crownHighlight = smoothstep(0.72, 0.94, tex.r);
        vec3 cloudCol = mix(uCloudUndersideTint, uCloudTopTint, domeWeight);
        cloudCol = mix(cloudCol, uCloudTopTint * 1.06, crownHighlight * 0.65);

        // Warm golden sunlight rim lining
        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        float sunRim = pow(max(dot(viewDir, normalize(uSunDirection)), 0.0), 3.6);
        cloudCol += uSunColor * sunRim * (0.10 + 0.22 * domeWeight) * (0.3 + 0.7 * uDayFactor);
        cloudCol += vec3(0.75, 0.84, 1.0) * uLightningFlash * domeWeight * 0.55;

        // Gentle horizon atmospheric blend while keeping towering cumulonimbus crowns crisp ivory!
        float dist = length(vWorldPos.xz - cameraPosition.xz);
        float horizonBlend = smoothstep(1650.0, 3100.0, dist) * 0.26 * (1.0 - crownHighlight * 0.55);
        cloudCol = mix(cloudCol, uSkyHorizonColor, horizonBlend);

        gl_FragColor = vec4(cloudCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * GPU-animated slanted tropical rain streaks centered smoothly around camera focus (zero CPU loop!).
 */
function buildTropicalRainLines(sharedUniforms: GhibliShaderUniforms): {
  lines: THREE.LineSegments
  material: THREE.ShaderMaterial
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

  const uniforms: Record<string, THREE.IUniform> = {
    uRainIntensity: { value: 0.0 },
    uRainCenter: { value: new THREE.Vector3(0, 80, 0) },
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
      uniform float uTime;
      uniform float uWindStrength;
      uniform vec2 uWindDir;
      uniform float uRainIntensity;
      uniform vec3 uRainCenter;

      void main() {
        float fallSpeed = 42.0 + 18.0 * uRainIntensity;
        float hSpan = 95.0;
        float yLocal = mod(position.y - uTime * fallSpeed, hSpan) - 20.0;
        float streakLen = (2.2 + 2.4 * uRainIntensity) * aRainSeed.y;

        vec2 slant = normalize(uWindDir + vec2(0.0001)) * (0.32 + 0.65 * uWindStrength) * streakLen;
        vec3 worldPos = vec3(
          uRainCenter.x + position.x - slant.x,
          uRainCenter.y + yLocal + streakLen,
          uRainCenter.z + position.z - slant.y
        );

        vTipFlag = aRainSeed.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vTipFlag;
      uniform float uRainIntensity;
      uniform vec3 uSkyHorizonColor;
      uniform float uDayFactor;

      void main() {
        if (uRainIntensity <= 0.02) discard;
        vec3 col = mix(vec3(0.58, 0.70, 0.86), mix(vec3(0.86, 0.93, 0.96), uSkyHorizonColor, 0.4), uDayFactor);
        float alpha = (1.0 - vTipFlag * 0.72) * 0.34 * uRainIntensity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })

  const lines = new THREE.LineSegments(geom, material)
  lines.name = 'NaHangTropicalRainLines'
  lines.frustumCulled = false
  lines.visible = false
  lines.renderOrder = 8

  return { lines, material }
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

interface NocturnalLightEntry {
  light: THREE.PointLight
  maxIntensity: number
}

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
  sunLight.shadow.mapSize.set(initialMapRes, initialMapRes)
  const initialHalfShadow = Math.max(460, (terrain?.worldWidthM ?? 1000) * 0.48)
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

  // 2. Sky Dome
  const skyDomeGeom = new THREE.SphereGeometry(3600, 48, 32)
  const skyDomeMat = createSkyDomeMaterial(sharedUniforms, currentState.skyMid)
  const skyDomeMesh = new THREE.Mesh(skyDomeGeom, skyDomeMat)
  skyDomeMesh.name = 'NaHangSkyDomeMesh'
  skyDomeMesh.frustumCulled = false
  skyDomeMesh.renderOrder = -10
  skyDomeMesh.matrixAutoUpdate = false
  skyDomeMesh.updateMatrix()

  // 3. Painterly Flat-Bottomed Multi-Layered Cumulus Clouds (3 textures × 26 horizon/mid-sky billows)
  const cloudTextures = [
    createPainterlyCumulusTexture(1),
    createPainterlyCumulusTexture(2),
    createPainterlyCumulusTexture(3),
  ]
  const cloudMaterials = cloudTextures.map((tex) =>
    createCumulusCloudMaterial(
      sharedUniforms,
      tex,
      currentState.cloudTopTint,
      currentState.cloudUndersideTint
    )
  )
  const cloudCardGeom = new THREE.PlaneGeometry(1.0, 0.58)
  const cloudsGroup = new THREE.Group()
  cloudsGroup.name = 'NaHangPainterlyCumulusClouds'

  const cloudItems: CloudBillboardItem[] = []
  const cloudCount = 30
  for (let i = 0; i < cloudCount; i++) {
    const tier = i % 3 // 0 = grand towering horizon cumulonimbus, 1 = mid-sky billows, 2 = high puffs
    const angle = (i / cloudCount) * Math.PI * 2.0 + ((i * 17) % 5) * 0.08
    const radiusM =
      tier === 0 ? 2220 + (i % 4) * 135 : tier === 1 ? 1560 + (i % 5) * 110 : 1080 + (i % 4) * 95
    const altitudeM =
      tier === 0 ? 395 + (i % 3) * 52 : tier === 1 ? 475 + (i % 4) * 46 : 560 + (i % 3) * 38
    const widthM =
      tier === 0 ? 960 + (i % 4) * 145 : tier === 1 ? 610 + (i % 3) * 95 : 410 + (i % 3) * 70
    const heightM = widthM * (0.56 + (i % 3) * 0.05)

    const mesh = new THREE.Mesh(cloudCardGeom, cloudMaterials[i % cloudMaterials.length])
    mesh.scale.set(widthM, heightM, 1.0)
    mesh.renderOrder = -5
    cloudsGroup.add(mesh)

    cloudItems.push({
      mesh,
      angleRad: angle,
      radiusM,
      altitudeM,
      angularSpeed: (0.0045 + tier * 0.0022) * (i % 2 === 0 ? 1 : 0.82),
      bobPhase: i * 0.77,
    })
  }

  // 4. Rain Streaks & Nocturnal Cove Fireflies
  const { lines: rainLines, material: rainMaterial } = buildTropicalRainLines(sharedUniforms)
  const { points: firefliesPoints, material: firefliesMaterial } = buildNocturnalFireflies(
    sharedUniforms,
    terrain
  )

  // Nocturnal emissive window & lantern registries
  const nocturnalMats: NocturnalMatEntry[] = []
  const nocturnalLights: NocturnalLightEntry[] = []
  const lanternAmberCol = new THREE.Color(KAZUO_OGA_PALETTE.lanternAmber)

  const applyAtmosphereToScene = (timeSec: number, cameraFocus?: THREE.Vector3): void => {
    // Shared global uniforms (referenced by all terrain, gouache, foliage, grass & water shaders!)
    sharedUniforms.uTime.value = timeSec
    sharedUniforms.uSunDirection.value.copy(currentState.sunDir)
    sharedUniforms.uSunColor.value.copy(currentState.sunColor)
    sharedUniforms.uSkyZenithColor.value.copy(currentState.skyZenith)
    sharedUniforms.uSkyHorizonColor.value.copy(currentState.skyHorizon)
    sharedUniforms.uDayFactor.value = currentState.dayFactor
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

    // Scene lights
    const sunDist = 680.0
    sunLight.position.set(
      currentState.sunDir.x * sunDist,
      Math.max(95.0, currentState.sunDir.y * sunDist),
      currentState.sunDir.z * sunDist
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
    skyDomeMat.uniforms.uStarIntensity.value = currentState.starIntensity
    skyDomeMat.uniforms.uRainbowIntensity.value = currentState.rainbowIntensity
    skyDomeMat.uniforms.uLightningFlash.value = lightningFlash

    // Cumulus Cloud uniforms & gentle horizon drift
    for (let m = 0; m < cloudMaterials.length; m++) {
      const cm = cloudMaterials[m]
      cm.uniforms.uCloudTopTint.value.copy(currentState.cloudTopTint)
      cm.uniforms.uCloudUndersideTint.value.copy(currentState.cloudUndersideTint)
      cm.uniforms.uCloudOpacityScale.value = currentState.cloudOpacityScale
      cm.uniforms.uLightningFlash.value = lightningFlash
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
      item.mesh.rotation.set(0.06, Math.atan2(-cx, -cz), 0.0)
    }

    // Rain visibility & focus anchor
    if (currentState.rainIntensity > 0.02) {
      rainLines.visible = true
      rainMaterial.uniforms.uRainIntensity.value = currentState.rainIntensity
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

    // Nocturnal windows & warm amber lanterns (hide zero-intensity PointLights during daytime for 60 FPS!)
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
    for (let i = 0; i < nocturnalLights.length; i++) {
      const entry = nocturnalLights[i]
      const intensity = noc * entry.maxIntensity
      entry.light.intensity = intensity
      entry.light.visible = intensity > 0.015
    }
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

  const registerNocturnalPointLight = (light: THREE.PointLight, maxIntensity = 2.2): void => {
    nocturnalLights.push({ light, maxIntensity })
    const intensity = currentState.nocturnalGlow * maxIntensity
    light.intensity = intensity
    light.visible = intensity > 0.015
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

    const halfShadow = tier === 'balanced' ? 280 : 480
    sunLight.shadow.camera.left = -halfShadow
    sunLight.shadow.camera.right = halfShadow
    sunLight.shadow.camera.top = halfShadow
    sunLight.shadow.camera.bottom = -halfShadow
    sunLight.shadow.camera.updateProjectionMatrix()
  }

  const dispose = (): void => {
    skyDomeGeom.dispose()
    skyDomeMat.dispose()
    cloudCardGeom.dispose()
    for (const tex of cloudTextures) tex.dispose()
    for (const mat of cloudMaterials) mat.dispose()
    rainLines.geometry.dispose()
    rainMaterial.dispose()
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
    setDiurnalPreset,
    setWeather,
    registerNocturnalMaterials,
    registerNocturnalPointLight,
    applyQualityTier,
    update,
    dispose,
  }
}
