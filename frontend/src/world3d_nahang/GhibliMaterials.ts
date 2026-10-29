import * as THREE from 'three'
import type { BiomeSample } from './contracts'
import { GHIBLI_BREEZE_AND_KOMOREBI_SPEC } from './GhibliBreezeKomorebiSpec'

const SHARED_WIND_SPEC = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField

/**
 * Lightweight structural interface for Na Hang terrain & hydrological queries.
 * Designed so all Phase 2 shader, foliage, water, and sky modules decouple cleanly
 * from `core/worldModel.ts` with zero circular imports.
 */
export interface NaHangTerrainAccess {
  readonly worldWidthM: number
  readonly worldDepthM: number
  readonly reservoirWaterY: number
  readonly spillwayWeirY: number
  readonly tailraceWaterY: number
  getTerrainHeight(x: number, z: number): number
  getSkirtTerrainHeight?(x: number, z: number): number
  getTerrainNormal(x: number, z: number, out?: THREE.Vector3): THREE.Vector3
  getBiomeSample(x: number, z: number): BiomeSample
  isReservoirWater(x: number, z: number): boolean
  isTailraceWater(x: number, z: number): boolean
  getRoadDistance?(x: number, z: number): number
  isStructureFootprint?(x: number, z: number): boolean
}

export const DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M = 1.65

const GHIBLI_NOISE_LUT_RES = 256
const GHIBLI_NOISE_LUT_PERIOD = 32
let cachedGhibliNoiseLutTexture: THREE.DataTexture | null = null

function wrapPeriodicLattice(ix: number, iy: number, freqX: number, freqY: number, seed: number): number {
  const wx = ((ix % freqX) + freqX) % freqX
  const wy = ((iy % freqY) + freqY) % freqY
  let n =
    Math.imul(wx + 374761393, 668265263) ^
    Math.imul(wy + 1274126177, 2246822519) ^
    Math.imul(seed, 3266489917)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  n = (n ^ (n >>> 16)) >>> 0
  return n / 4294967295
}

function samplePeriodicNoiseAniso(
  u: number,
  v: number,
  freqX: number,
  freqY: number,
  seed: number
): number {
  const gx = u * freqX
  const gy = v * freqY
  const ix = Math.floor(gx)
  const iy = Math.floor(gy)
  const fx = gx - ix
  const fy = gy - iy
  const sx = fx * fx * (3.0 - 2.0 * fx)
  const sy = fy * fy * (3.0 - 2.0 * fy)

  const a = wrapPeriodicLattice(ix, iy, freqX, freqY, seed)
  const b = wrapPeriodicLattice(ix + 1, iy, freqX, freqY, seed)
  const c = wrapPeriodicLattice(ix, iy + 1, freqX, freqY, seed)
  const d = wrapPeriodicLattice(ix + 1, iy + 1, freqX, freqY, seed)

  const ab = a + (b - a) * sx
  const cd = c + (d - c) * sx
  return ab + (cd - ab) * sy
}

function samplePeriodicNoise(u: number, v: number, freq: number, seed: number): number {
  return samplePeriodicNoiseAniso(u, v, freq, freq, seed)
}

function samplePeriodicVoronoi(u: number, v: number, freq: number, jitter: number): number {
  const gx = u * freq
  const gy = v * freq
  const ix = Math.floor(gx)
  const iy = Math.floor(gy)
  const fx = gx - ix
  const fy = gy - iy
  let minDist = 1.0

  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const jx = wrapPeriodicLattice(ix + di, iy + dj, freq, freq, 307)
      const jy = wrapPeriodicLattice(ix + di, iy + dj, freq, freq, 419)
      const px = di + 0.5 + (jx - 0.5) * jitter
      const py = dj + 0.5 + (jy - 0.5) * jitter
      const dx = px - fx
      const dy = py - fy
      const dist = Math.sqrt(dx * dx + dy * dy)
      if (dist < minDist) {
        minDist = dist
      }
    }
  }

  return minDist < 0 ? 0 : minDist > 1 ? 1 : minDist
}

/**
 * Returns a module-cached `256×256` RGBA `DataTexture` packing 100%-periodic
 * value noise (`R`), 3-octave FBM (`G`), dry-brush paper grain (`B`), and
 * cellular Voronoi (`A`) over `[0, 1)²` UV = domain `[0, 32)²`.
 */
export function getSharedGhibliNoiseLutTexture(): THREE.DataTexture {
  if (cachedGhibliNoiseLutTexture) {
    return cachedGhibliNoiseLutTexture
  }

  const res = GHIBLI_NOISE_LUT_RES
  const data = new Uint8Array(res * res * 4)

  for (let y = 0; y < res; y++) {
    const v = (y + 0.5) / res
    for (let x = 0; x < res; x++) {
      const u = (x + 0.5) / res

      const rVal = samplePeriodicNoise(u, v, GHIBLI_NOISE_LUT_PERIOD, 11)
      const gVal =
        0.54 * samplePeriodicNoise(u, v, 32, 23) +
        0.29 * samplePeriodicNoise(u, v, 64, 59) +
        0.17 * samplePeriodicNoise(u, v, 128, 97)
      const bVal =
        0.62 *
          (0.58 * samplePeriodicNoise(u, v, 32, 131) +
            0.42 * samplePeriodicNoise(u, v, 64, 173)) +
        0.38 * samplePeriodicNoiseAniso(u, v, 256, 128, 211)
      const aVal = samplePeriodicVoronoi(u, v, GHIBLI_NOISE_LUT_PERIOD, 0.78)

      const idx = (y * res + x) * 4
      data[idx] = Math.round(Math.min(1, Math.max(0, rVal)) * 255)
      data[idx + 1] = Math.round(Math.min(1, Math.max(0, gVal)) * 255)
      data[idx + 2] = Math.round(Math.min(1, Math.max(0, bVal)) * 255)
      data[idx + 3] = Math.round(Math.min(1, Math.max(0, aVal)) * 255)
    }
  }

  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  cachedGhibliNoiseLutTexture = tex
  return tex
}

/**
 * Shared global Studio Ghibli / Kazuo Oga shader uniforms referenced by reference
 * across terrain, gouache architecture, normal-transferred foliage, ribbon meadows,
 * Beer-Lambert water, and sky/cloud shaders (`O(1)` per-frame update).
 */
export interface GhibliShaderUniforms {
  uTime: THREE.IUniform<number>
  uSunDirection: THREE.IUniform<THREE.Vector3>
  uSunColor: THREE.IUniform<THREE.Color>
  uSkyZenithColor: THREE.IUniform<THREE.Color>
  uSkyHorizonColor: THREE.IUniform<THREE.Color>
  uDayFactor: THREE.IUniform<number>
  uWetness: THREE.IUniform<number>
  uWindStrength: THREE.IUniform<number>
  uWindDir: THREE.IUniform<THREE.Vector2>
  uMistDensity: THREE.IUniform<number>
  uRiverBaseY: THREE.IUniform<number>
  /** Reactive foliage/grass interactor (`xyz` = character world pos, `w` = bend radius ~1.65m, `0` when inactive) */
  uInteractorPos: THREE.IUniform<THREE.Vector4>
  uNoiseLut: THREE.IUniform<THREE.DataTexture>
  uQualityLevel: THREE.IUniform<number>
}

export function createGhibliShaderUniforms(initialRiverBaseY = 42.0): GhibliShaderUniforms {
  return {
    uTime: { value: 0.0 },
    uSunDirection: { value: new THREE.Vector3(0.54, 0.72, 0.43).normalize() },
    uSunColor: { value: new THREE.Color('#fff3d1') },
    uSkyZenithColor: { value: new THREE.Color('#2c80d4') },
    uSkyHorizonColor: { value: new THREE.Color('#d2f0f7') },
    uDayFactor: { value: 1.0 },
    uWetness: { value: 0.0 },
    uWindStrength: { value: SHARED_WIND_SPEC.clearWindStrength },
    uWindDir: {
      value: new THREE.Vector2(
        SHARED_WIND_SPEC.defaultDirXZ[0],
        SHARED_WIND_SPEC.defaultDirXZ[1]
      ).normalize(),
    },
    uMistDensity: { value: 0.03 },
    uRiverBaseY: { value: initialRiverBaseY },
    uInteractorPos: { value: new THREE.Vector4(0.0, 0.0, 0.0, 0.0) },
    uNoiseLut: { value: getSharedGhibliNoiseLutTexture() },
    uQualityLevel: { value: 2.0 },
  }
}

/**
 * Updates `uInteractorPos` in place with zero heap allocations.
 */
export function setGhibliFoliageInteractor(
  shared: GhibliShaderUniforms,
  x: number,
  y: number,
  z: number,
  active: boolean,
  radiusM = DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M
): void {
  shared.uInteractorPos.value.set(x, y, z, active ? Math.max(0.0, radiusM) : 0.0)
}

export function bindSharedGhibliUniforms(
  targetUniforms: Record<string, THREE.IUniform>,
  shared: GhibliShaderUniforms
): void {
  targetUniforms.uTime = shared.uTime
  targetUniforms.uSunDirection = shared.uSunDirection
  targetUniforms.uSunColor = shared.uSunColor
  targetUniforms.uSkyZenithColor = shared.uSkyZenithColor
  targetUniforms.uSkyHorizonColor = shared.uSkyHorizonColor
  targetUniforms.uDayFactor = shared.uDayFactor
  targetUniforms.uWetness = shared.uWetness
  targetUniforms.uWindStrength = shared.uWindStrength
  targetUniforms.uWindDir = shared.uWindDir
  targetUniforms.uMistDensity = shared.uMistDensity
  targetUniforms.uRiverBaseY = shared.uRiverBaseY
  targetUniforms.uInteractorPos = shared.uInteractorPos
  targetUniforms.uNoiseLut = shared.uNoiseLut
  targetUniforms.uQualityLevel = shared.uQualityLevel
}

/**
 * CPU evaluation of the coherent traveling wind field `gust(x, z, t)`.
 * Matches `GHIBLI_WIND_GLSL` so CPU-simulated props (banners, lanterns, moored boats)
 * move in exact lockstep with GPU-instanced grass meadows, bamboo culms, and tree crowns.
 * Pure scalar arithmetic — zero heap allocations.
 */
export function sampleTravelingWindGust(
  x: number,
  z: number,
  timeSec: number,
  windDirX = SHARED_WIND_SPEC.defaultDirXZ[0],
  windDirZ = SHARED_WIND_SPEC.defaultDirXZ[1],
  windStrength = SHARED_WIND_SPEC.clearWindStrength
): number {
  const dirLen = Math.hypot(windDirX, windDirZ) || 1.0
  const dx = windDirX / dirLen
  const dz = windDirZ / dirLen

  const along = x * dx + z * dz
  const across = -x * dz + z * dx

  const warp =
    Math.sin(across * SHARED_WIND_SPEC.warpSpatialFreq + timeSec * SHARED_WIND_SPEC.warpTimeFreq) *
    SHARED_WIND_SPEC.warpAmp
  const primaryWave = Math.sin(
    along * SHARED_WIND_SPEC.primarySpatialFreq - timeSec * SHARED_WIND_SPEC.primaryTimeFreq + warp
  )
  const secondaryWave = Math.sin(
    along * SHARED_WIND_SPEC.secondarySpatialFreq -
      timeSec * SHARED_WIND_SPEC.secondaryTimeFreq +
      across * SHARED_WIND_SPEC.secondaryCrossFreq
  )
  const microFlutter = Math.sin(
    along * SHARED_WIND_SPEC.microSpatialFreq -
      timeSec * SHARED_WIND_SPEC.microTimeFreq +
      across * SHARED_WIND_SPEC.microCrossFreq
  )

  const rawEnvelope = Math.max(
    0.0,
    Math.min(
      1.0,
      0.5 +
        0.5 *
          (primaryWave * SHARED_WIND_SPEC.primaryWeight +
            secondaryWave * SHARED_WIND_SPEC.secondaryWeight)
    )
  )
  // Smoothstep swell + rolling hillside crest surge (*My Neighbor Totoro* / *The Wind Rises*)
  const gustSwell = rawEnvelope * rawEnvelope * (3.0 - 2.0 * rawEnvelope)
  const crestSurge = gustSwell * gustSwell * 0.26
  const strengthScale = Math.max(SHARED_WIND_SPEC.minWindStrength, windStrength)

  return (
    (0.2 + 0.84 * gustSwell + crestSurge + 0.16 * microFlutter * (0.25 + 0.75 * gustSwell)) *
    strengthScale
  )
}

/**
 * CPU mirror of `sampleGhibliWindSheen` in `GHIBLI_WIND_GLSL`, returning `[0, 1]`
 * Kazuo Oga sunlit wind-crest sheen intensity across meadows and hillsides.
 * Pure scalar arithmetic — zero heap allocations.
 */
export function sampleGhibliWindSheen(
  x: number,
  z: number,
  timeSec: number,
  windDirX = SHARED_WIND_SPEC.defaultDirXZ[0],
  windDirZ = SHARED_WIND_SPEC.defaultDirXZ[1],
  windStrength = SHARED_WIND_SPEC.clearWindStrength
): number {
  const dirLen = Math.hypot(windDirX, windDirZ) || 1.0
  const dx = windDirX / dirLen
  const dz = windDirZ / dirLen

  const along = x * dx + z * dz
  const across = -x * dz + z * dx

  const warp =
    Math.sin(across * SHARED_WIND_SPEC.warpSpatialFreq + timeSec * SHARED_WIND_SPEC.warpTimeFreq) *
    SHARED_WIND_SPEC.warpAmp
  const primaryWave = Math.sin(
    along * SHARED_WIND_SPEC.primarySpatialFreq - timeSec * SHARED_WIND_SPEC.primaryTimeFreq + warp
  )
  const secondaryWave = Math.sin(
    along * SHARED_WIND_SPEC.secondarySpatialFreq -
      timeSec * SHARED_WIND_SPEC.secondaryTimeFreq +
      across * SHARED_WIND_SPEC.secondaryCrossFreq
  )
  const microFlutter = Math.sin(
    along * SHARED_WIND_SPEC.microSpatialFreq -
      timeSec * SHARED_WIND_SPEC.microTimeFreq +
      across * SHARED_WIND_SPEC.microCrossFreq
  )

  const rawCrest = Math.max(
    0.0,
    Math.min(
      1.0,
      0.5 + 0.5 * (primaryWave * 0.5 + secondaryWave * 0.34 + microFlutter * 0.16)
    )
  )
  const t = Math.max(0.0, Math.min(1.0, (rawCrest - 0.44) / (0.84 - 0.44)))
  const crestBand = t * t * (3.0 - 2.0 * t)
  const strengthGain = Math.max(0.0, Math.min(1.0, windStrength * 1.55))

  return Math.max(0.0, Math.min(1.0, crestBand * strengthGain))
}

/**
 * Shared GLSL snippet implementing the exact coherent traveling wind wave
 * `sampleTravelingWindGust` and Kazuo Oga wind-crest sheen `sampleGhibliWindSheen`.
 */
export const GHIBLI_WIND_GLSL = /* glsl */ `
float sampleTravelingWindGust(vec2 worldXZ, float timeSec, vec2 windDir, float windStrength) {
  float dirLen = max(length(windDir), 0.0001);
  vec2 d = windDir / dirLen;
  float along = dot(worldXZ, d);
  float across = worldXZ.x * (-d.y) + worldXZ.y * d.x;

  float warp = sin(across * 0.026 + timeSec * 0.42) * 1.35;
  float primaryWave = sin(along * 0.038 - timeSec * 1.65 + warp);
  float secondaryWave = sin(along * 0.089 - timeSec * 2.75 + across * 0.034);
  float microFlutter = sin(along * 0.22 - timeSec * 4.4 + across * 0.17);

  float rawEnvelope = clamp(0.5 + 0.5 * (primaryWave * 0.62 + secondaryWave * 0.38), 0.0, 1.0);
  float gustSwell = rawEnvelope * rawEnvelope * (3.0 - 2.0 * rawEnvelope);
  float crestSurge = gustSwell * gustSwell * 0.26;
  float strengthScale = max(0.05, windStrength);

  return (0.20 + 0.84 * gustSwell + crestSurge + 0.16 * microFlutter * (0.25 + 0.75 * gustSwell)) * strengthScale;
}

float sampleGhibliWindSheen(vec2 worldXZ, float timeSec, vec2 windDir, float windStrength) {
  float dirLen = max(length(windDir), 0.0001);
  vec2 d = windDir / dirLen;
  float along = dot(worldXZ, d);
  float across = worldXZ.x * (-d.y) + worldXZ.y * d.x;

  float warp = sin(across * 0.026 + timeSec * 0.42) * 1.35;
  float primaryWave = sin(along * 0.038 - timeSec * 1.65 + warp);
  float secondaryWave = sin(along * 0.089 - timeSec * 2.75 + across * 0.034);
  float microFlutter = sin(along * 0.22 - timeSec * 4.4 + across * 0.17);

  float rawCrest = clamp(0.5 + 0.5 * (primaryWave * 0.50 + secondaryWave * 0.34 + microFlutter * 0.16), 0.0, 1.0);
  float crestBand = smoothstep(0.44, 0.84, rawCrest);
  float strengthGain = clamp(windStrength * 1.55, 0.0, 1.0);

  return clamp(crestBand * strengthGain, 0.0, 1.0);
}
`

/**
 * Shared GLSL noise, Kazuo Oga gouache brush-grain, warm apricot halftone terminator,
 * cool cobalt sky-lifted shadow, and dual-tone aerial perspective (`valleyMist` + `mieScatter`).
 */
export const GHIBLI_COMMON_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uSkyZenithColor;
uniform vec3 uSkyHorizonColor;
uniform float uDayFactor;
uniform float uWetness;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uMistDensity;
uniform float uRiverBaseY;
uniform vec4 uInteractorPos;
uniform sampler2D uNoiseLut;
uniform float uQualityLevel;

float ghibliHash21(vec2 p) {
  vec2 q = fract(p * vec2(127.1, 311.7));
  q += dot(q, q + 34.23);
  return fract(q.x * q.y);
}

float ghibliNoise2D(vec2 p) {
  return texture2D(uNoiseLut, p * 0.03125).r;
}

// Precomputed periodic 3-octave FBM LUT lookup for hand-painted gouache brush breakup
float ghibliFbm2D(vec2 p) {
  return texture2D(uNoiseLut, p * 0.03125).g;
}

// Precomputed Kazuo Oga dry-brush canvas paper grain LUT lookup
float ghibliBrushGrain(vec2 p) {
  return texture2D(uNoiseLut, p * 0.03125).b;
}

vec3 computeGhibliTerminatorAndShadowLift(
  vec3 worldNormal,
  vec3 worldPos,
  vec3 baseAlbedo,
  float terminatorStrength,
  float shadowLiftStrength
) {
  vec3 sunDir = normalize(uSunDirection);
  float ndl = dot(worldNormal, sunDir);

  // 1. Crisp warm ivory-gold cel-gouache sunlit highlight step (Kazuo Oga poster-color sunlight)
  float celSunStep = smoothstep(0.18, 0.56, ndl) * uDayFactor;
  vec3 sunHighlightTint = mix(uSunColor, vec3(1.0, 0.96, 0.80), 0.48);
  vec3 celHighlight = sunHighlightTint * baseAlbedo * celSunStep * (0.14 + 0.25 * terminatorStrength);

  // 2. Refined peach-apricot halftone shadow terminator along the light-to-shadow edge
  float terminator = smoothstep(-0.14, 0.05, ndl) * (1.0 - smoothstep(0.05, 0.30, ndl)) * uDayFactor;
  float paperGrain = ghibliBrushGrain(worldPos.xz * 0.42 + worldNormal.xz * 1.25);
  float halftoneTerm = terminator * (0.76 + 0.44 * paperGrain);
  vec3 warmBand = vec3(1.0, 0.68, 0.38) * halftoneTerm * (terminatorStrength * 0.65) * (0.35 + 0.65 * baseAlbedo);

  // 3. Generous cool sky-cerulean / periwinkle gouache fill lift on shaded vertical walls & hillsides
  //    Prevents shaded Powerhouse concrete & stilt timber walls from turning muddy dark brown!
  float shadowMask = smoothstep(0.22, -0.26, ndl);
  vec3 skyCerulean = mix(vec3(0.22, 0.52, 0.72), mix(uSkyZenithColor, uSkyHorizonColor, 0.38), 0.58);
  float lowSunContrast = 1.0 + 0.36 * clamp(1.0 - abs(uDayFactor - 0.60) * 2.2, 0.0, 1.0);
  // Daytime fill 0.24-0.30 scaled cleanly by uDayFactor, with soft moonlit cobalt lift at night
  float fillAmount = mix(0.08, 0.24 + shadowLiftStrength * 0.28, uDayFactor) * lowSunContrast;
  vec3 liftedAlbedo = mix(vec3(0.46, 0.58, 0.68), baseAlbedo * vec3(0.84, 1.06, 1.24), 0.66);
  vec3 coolShadow = skyCerulean * liftedAlbedo * shadowMask * fillAmount;

  return celHighlight + warmBand + coolShadow;
}

// Lifts cast tree/cliff/building shadows toward luminous Ghibli cerulean-cobalt / viridian-teal (#2a6c72 / #357482)
vec3 applyGhibliCastShadowCoolTint(
  vec3 outgoingRadiance,
  vec3 directDiffuse,
  vec3 baseAlbedo,
  float strength
) {
  float directLum = dot(directDiffuse, vec3(0.2126, 0.7152, 0.0722));
  float castShadowMask = (1.0 - smoothstep(0.008, 0.14, directLum)) * uDayFactor;
  if (castShadowMask <= 0.001) return outgoingRadiance;

  // Cool cerulean-teal gouache shadow wash (#2a6c72 -> #357482)
  vec3 coolTealWash = mix(vec3(0.038, 0.165, 0.195), vec3(0.058, 0.205, 0.265), 0.52);
  vec3 skyLift = mix(coolTealWash, uSkyZenithColor * 0.28, 0.32);
  vec3 targetShadow = skyLift * (0.42 + 0.88 * baseAlbedo) + outgoingRadiance * vec3(0.72, 0.96, 1.14);

  return mix(outgoingRadiance, max(outgoingRadiance * vec3(0.78, 0.98, 1.12), targetShadow), castShadowMask * strength);
}

vec3 applyGhibliAerialPerspective(vec3 litRadiance, vec3 worldPos, float mistScale) {
  vec3 camToFrag = worldPos - cameraPosition;
  float distToCam = length(camToFrag);
  vec3 viewDir = camToFrag / max(distToCam, 0.001);

  // Keep 0m-400m foreground & midground crisp and vibrant in clear / sunny_breeze;
  // Layer distant karst ridges (400m-1800m) into luminous azure-teal mountain silhouettes!
  float midMountainLayer = smoothstep(400.0, 1150.0, distToCam) * 0.42 * mistScale;
  float farHorizonLayer = smoothstep(820.0, 1850.0, distToCam) * (0.46 + 0.22 * uMistDensity) * mistScale;
  float farAerial = clamp(midMountainLayer + farHorizonLayer, 0.0, 0.88);

  // Stratified low river-gorge mist activates strongly ONLY in misty/rainy weather (uMistDensity > 0.16)
  float gorgeMistEnable = smoothstep(0.16, 0.78, uMistDensity);
  float heightAboveRiver = max(0.0, worldPos.y - uRiverBaseY);
  float gorgeLayer = exp(-heightAboveRiver * 0.030);
  float gorgeDist = smoothstep(135.0, 880.0, distToCam);
  float valleyMist = gorgeDist * gorgeLayer * gorgeMistEnable * 0.72 * mistScale;

  float totalMist = clamp(farAerial + valleyMist * (1.0 - farAerial), 0.0, 0.92);
  if (totalMist <= 0.001) return litRadiance;

  // Warm golden solar Mie scatter focused toward the sun on distant ridges
  float sunAlign = max(dot(viewDir, normalize(uSunDirection)), 0.0);
  float mieScatter = pow(sunAlign, 4.5) * (0.25 + 0.75 * uDayFactor) * smoothstep(360.0, 1200.0, distToCam);

  // Layered azure-teal distant karst tint (#3d8fa8 -> #74c2db -> uSkyHorizonColor)
  vec3 azureKarstTint = mix(vec3(0.08, 0.30, 0.42), uSkyHorizonColor, smoothstep(480.0, 1650.0, distToCam));
  vec3 dayAerialTint = mix(uSkyHorizonColor * 0.55, azureKarstTint, uDayFactor);
  vec3 jadeMistTint = mix(dayAerialTint, vec3(0.76, 0.92, 0.90), 0.34 * gorgeMistEnable * uDayFactor);
  vec3 solarMieTint = mix(uSunColor, vec3(1.0, 0.80, 0.52), 0.36);
  vec3 mistColor = mix(jadeMistTint, solarMieTint, clamp(mieScatter * 0.68, 0.0, 0.78));

  return mix(litRadiance, mistColor, totalMist);
}
`

export interface GhibliGouacheMaterialParams {
  color: THREE.ColorRepresentation
  sharedUniforms?: GhibliShaderUniforms
  roughness?: number
  metalness?: number
  map?: THREE.Texture | null
  alphaMap?: THREE.Texture | null
  emissive?: THREE.ColorRepresentation
  emissiveIntensity?: number
  vertexColors?: boolean
  transparent?: boolean
  opacity?: number
  alphaTest?: number
  side?: THREE.Side
  flatShading?: boolean
  /** World-space frequency of gouache brush-grain breakup (default: 0.55) */
  brushScale?: number
  /** Strength of gouache pigment variation (default: 0.09) */
  brushStrength?: number
  /** Strength of warm apricot halftone shadow terminator (default: 0.18) */
  terminatorWarmth?: number
  /** Strength of cool cobalt sky shadow lift (default: 0.24) */
  shadowCoolTint?: number
  /** Multiplier on valleyMist + solar Mie aerial perspective (default: 1.0) */
  aerialPerspectiveScale?: number
  /** Keep false for all static gouache assets; set true only for glass/water surfaces */
  allowSmoothSpecular?: boolean
  name?: string
}

let _fallbackSharedUniforms: GhibliShaderUniforms | null = null

function getFallbackGhibliShaderUniforms(): GhibliShaderUniforms {
  if (!_fallbackSharedUniforms) {
    _fallbackSharedUniforms = createGhibliShaderUniforms(42.0)
  }
  return _fallbackSharedUniforms
}

/**
 * Builds a Studio Ghibli / Kazuo Oga matte gouache `MeshStandardMaterial`:
 *  - Clamps `roughness >= 0.74` and `metalness <= 0.08` on all static surfaces
 *  - Bans Three.js uniform grey `FogExp2` (`fog: false`), replacing it with dual-tone
 *    `valleyMist` + warm solar `mieScatter`
 *  - Injects procedural hand-painted gouache brush-grain breakup, rain wetness sheen,
 *    apricot halftone shadow terminator, and cobalt sky-lifted shadows.
 */
export function createGhibliGouacheMaterial(
  params: GhibliGouacheMaterialParams
): THREE.MeshStandardMaterial {
  const resolvedSharedUniforms = params.sharedUniforms ?? getFallbackGhibliShaderUniforms()
  const clampedRoughness = params.allowSmoothSpecular
    ? Math.max(0.08, Math.min(1.0, params.roughness ?? 0.25))
    : Math.max(0.74, Math.min(1.0, params.roughness ?? 0.85))

  const clampedMetalness = params.allowSmoothSpecular
    ? Math.max(0.0, Math.min(1.0, params.metalness ?? 0.05))
    : Math.max(0.0, Math.min(0.08, params.metalness ?? 0.02))

  const material = new THREE.MeshStandardMaterial({
    color: params.color,
    roughness: clampedRoughness,
    metalness: clampedMetalness,
    map: params.map ?? null,
    alphaMap: params.alphaMap ?? null,
    emissive:
      params.emissive !== undefined ? new THREE.Color(params.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: params.emissiveIntensity ?? 0.0,
    vertexColors: params.vertexColors ?? false,
    transparent: params.transparent ?? false,
    opacity: params.opacity ?? 1.0,
    alphaTest: params.alphaTest ?? 0.0,
    side: params.side ?? THREE.FrontSide,
    flatShading: params.flatShading ?? false,
    fog: false,
  })

  if (params.name) {
    material.name = params.name
  }

  const brushScale = params.brushScale ?? 0.55
  const brushStrength = params.brushStrength ?? 0.09
  const terminatorWarmth = params.terminatorWarmth ?? 0.18
  const shadowCoolTint = params.shadowCoolTint ?? 0.24
  const aerialScale = params.aerialPerspectiveScale ?? 1.0

  material.userData.__ghibliUniforms = resolvedSharedUniforms
  attachGhibliGouacheShader(material, {
    brushScale,
    brushStrength,
    terminatorWarmth,
    shadowCoolTint,
    aerialScale,
    vertexColors: Boolean(params.vertexColors),
    flatShading: Boolean(params.flatShading),
    alphaTest: Boolean(params.alphaTest),
  })

  return material
}

function attachGhibliGouacheShader(
  material: THREE.MeshStandardMaterial,
  opts: {
    brushScale: number
    brushStrength: number
    terminatorWarmth: number
    shadowCoolTint: number
    aerialScale: number
    vertexColors: boolean
    flatShading: boolean
    alphaTest: boolean
  }
): void {
  if (material.userData.__ghibliHooked) {
    return
  }
  material.userData.__ghibliHooked = true

  const hasMap = material.map ? 1 : 0
  const hasEmissive = material.emissiveIntensity > 0 ? 1 : 0
  const isMatteGouache = material.roughness >= 0.72 && material.metalness <= 0.09
  material.customProgramCacheKey = () =>
    `ghibli_gouache_v5_${opts.vertexColors ? 1 : 0}_${opts.flatShading ? 1 : 0}_${opts.alphaTest ? 1 : 0}_${hasMap}_${hasEmissive}_${isMatteGouache ? 1 : 0}`

  material.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    const activeUniforms =
      (material.userData.__ghibliUniforms as GhibliShaderUniforms | undefined) ??
      getFallbackGhibliShaderUniforms()
    bindSharedGhibliUniforms(shader.uniforms, activeUniforms)
    shader.uniforms.uBrushScale = { value: opts.brushScale }
    shader.uniforms.uBrushStrength = { value: opts.brushStrength }
    shader.uniforms.uTerminatorWarmth = { value: opts.terminatorWarmth }
    shader.uniforms.uShadowCoolTint = { value: opts.shadowCoolTint }
    shader.uniforms.uAerialScale = { value: opts.aerialScale }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 ghibliLocalPos = vec4(transformed, 1.0);
        vec3 ghibliLocalNormal = objectNormal;
        #ifdef USE_INSTANCING
          ghibliLocalPos = instanceMatrix * ghibliLocalPos;
          ghibliLocalNormal = mat3(instanceMatrix) * ghibliLocalNormal;
        #endif
        vGhibliWorldPos = (modelMatrix * ghibliLocalPos).xyz;
        vGhibliWorldNormal = normalize(mat3(modelMatrix) * ghibliLocalNormal);
        `
      )

    let frag = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        uniform float uBrushScale;
        uniform float uBrushStrength;
        uniform float uTerminatorWarmth;
        uniform float uShadowCoolTint;
        uniform float uAerialScale;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          vec3 ghibliToCam = vGhibliWorldPos - cameraPosition;
          if (uQualityLevel > 0.5 && dot(ghibliToCam, ghibliToCam) < 34225.0) {
            vec2 canvasCoord = vGhibliWorldPos.xz * uBrushScale + vec2(vGhibliWorldPos.y * 0.37, -vGhibliWorldPos.y * 0.29);
            float grain = ghibliBrushGrain(canvasCoord);
            float warmCoolShift = ghibliNoise2D(canvasCoord * 0.35 + vec2(7.1, 3.9)) - 0.5;
            vec3 strokeShift = vec3(1.0 + warmCoolShift * 0.05, 1.0 + warmCoolShift * 0.02, 1.0 - warmCoolShift * 0.04);
            diffuseColor.rgb *= strokeShift * (1.0 + (grain - 0.5) * 2.0 * uBrushStrength);
          }
          // Rain wetness gently deepens matte gouache pigment value
          diffuseColor.rgb *= mix(1.0, 0.82, uWetness * 0.75);
        }
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        isMatteGouache
          ? /* glsl */ `
        #include <roughnessmap_fragment>
        {
          if (uQualityLevel > 1.5 && uWetness > 0.02) {
            float paperMicro = ghibliNoise2D(vGhibliWorldPos.xz * (uBrushScale * 2.4));
            roughnessFactor = clamp(roughnessFactor + (paperMicro - 0.5) * 0.06, 0.74, 1.0);
          }
          if (uWetness > 0.005) {
            float upwardFacing = clamp(normalize(vGhibliWorldNormal).y, 0.0, 1.0);
            roughnessFactor = mix(roughnessFactor, max(0.34, roughnessFactor * 0.52), uWetness * (0.35 + 0.65 * upwardFacing));
          }
        }
        `
          : /* glsl */ `
        #include <roughnessmap_fragment>
        {
          float paperMicro = ghibliNoise2D(vGhibliWorldPos.xz * (uBrushScale * 2.4));
          roughnessFactor = clamp(roughnessFactor + (paperMicro - 0.5) * 0.06, 0.74, 1.0);
          float upwardFacing = clamp(normalize(vGhibliWorldNormal).y, 0.0, 1.0);
          roughnessFactor = mix(roughnessFactor, max(0.34, roughnessFactor * 0.52), uWetness * (0.35 + 0.65 * upwardFacing));
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(vGhibliWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.58
          );
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            uTerminatorWarmth,
            uShadowCoolTint
          );
          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, uAerialScale);
        }
        #include <opaque_fragment>
        `
      )

    if (isMatteGouache) {
      frag = frag
        .replace(
          '#include <lights_physical_pars_fragment>',
          /* glsl */ `
        #include <lights_physical_pars_fragment>
        void RE_Direct_GhibliMatte(
          const in IncidentLight directLight,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
          vec3 irradiance = dotNL * directLight.color;
          reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectDiffuse_GhibliMatte(
          const in vec3 irradiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectSpecular_GhibliMatte(
          const in vec3 radiance,
          const in vec3 irradiance,
          const in vec3 clearcoatRadiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;
          reflectedLight.indirectDiffuse += material.diffuseContribution * ( cosineWeightedIrradiance * 0.94 + radiance * 0.04 );
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_GhibliMatte
        #undef RE_IndirectDiffuse
        #define RE_IndirectDiffuse RE_IndirectDiffuse_GhibliMatte
        #undef RE_IndirectSpecular
        #define RE_IndirectSpecular RE_IndirectSpecular_GhibliMatte
        `
        )
        .replace(
          '#include <lights_physical_fragment>',
          /* glsl */ `
        PhysicalMaterial material;
        material.diffuseColor = diffuseColor.rgb;
        material.diffuseContribution = diffuseColor.rgb * ( 1.0 - metalnessFactor );
        material.metalness = metalnessFactor;
        material.roughness = clamp( roughnessFactor, 0.045, 1.0 );
        material.specularColor = vec3( 0.04 );
        material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
        material.specularF90 = 1.0;
        material.dispersion = 0.0;
        material.dfg = vec2( 0.04, 0.0 );
        material.multiScatteringCompensation = vec3( 1.0 );
        `
        )
    }

    shader.fragmentShader = frag
  }
}

/**
 * Clamps any external/procedural material to Kazuo Oga matte gouache rules (`roughness >= 0.74`,
 * `metalness <= 0.08`, `fog = false`) AND binds live `sharedUniforms` + Ghibli gouache shader
 * (`computeGhibliTerminatorAndShadowLift` + `applyGhibliAerialPerspective`) so hero meshes
 * never render as dark un-fogged cutouts in Dawn Mist, Rain, or Sunset!
 */
export function enforceGhibliGouacheMaterial(
  material: THREE.Material,
  sharedUniforms?: GhibliShaderUniforms
): void {
  if (material instanceof THREE.MeshStandardMaterial) {
    material.fog = false
    const craftKind = material.userData?.ghibliCraftMaterial as
      | 'wet_flume'
      | 'forged_iron'
      | undefined
    if (craftKind === 'wet_flume') {
      // Close-up Miyazaki wet flume / splashed millwheel timber sheen (coupled to flow, never plastic)
      material.roughness = Math.max(0.3, material.roughness)
      material.metalness = Math.min(0.08, Math.max(0.0, material.metalness))
    } else if (craftKind === 'forged_iron') {
      // Hand-forged soot-charcoal iron (anvils, trip-hammer heads, cams, sawblades — never mirror chrome)
      material.roughness = Math.max(0.52, material.roughness)
      material.metalness = Math.min(0.22, Math.max(0.0, material.metalness))
    } else {
      material.roughness = Math.max(0.74, material.roughness)
      material.metalness = Math.min(0.08, Math.max(0.0, material.metalness))
    }
    if (sharedUniforms) {
      material.userData.__ghibliUniforms = sharedUniforms
    }
    attachGhibliGouacheShader(material, {
      brushScale: 0.48,
      brushStrength: material.map ? 0.05 : 0.085,
      terminatorWarmth: 0.2,
      shadowCoolTint: 0.28,
      aerialScale: 1.0,
      vertexColors: Boolean(material.vertexColors),
      flatShading: Boolean(material.flatShading),
      alphaTest: material.alphaTest > 0,
    })
    material.needsUpdate = true
  } else if (
    material instanceof THREE.MeshBasicMaterial ||
    material instanceof THREE.MeshLambertMaterial ||
    material instanceof THREE.MeshPhongMaterial ||
    material instanceof THREE.ShaderMaterial
  ) {
    material.fog = false
  }
}

// Pre-allocated linear palette colors synced with upgraded Kazuo Oga TerrainShader.ts greens!
const _colGoldenChartreuse = new THREE.Color('#a6cf52')
const _colSpringMeadow = new THREE.Color('#8bc44a')
const _colEmeraldSlope = new THREE.Color('#479c4f')
const _colDeepViridian = new THREE.Color('#348552')
const _colWarmStraw = new THREE.Color('#e2ca68')
const _scratchNormal = new THREE.Vector3()

function cpuHash21(x: number, z: number): number {
  const qx = (((x * 0.1271) % 1) + 1) % 1
  const qz = (((z * 0.3117) % 1) + 1) % 1
  const d = qx * (qx + 34.23) + qz * (qz + 34.23)
  const v = (qx + d) * (qz + d)
  return v - Math.floor(v)
}

function cpuSmoothNoise2D(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * (3.0 - 2.0 * fx)
  const uz = fz * fz * (3.0 - 2.0 * fz)

  const a = cpuHash21(ix, iz)
  const b = cpuHash21(ix + 1, iz)
  const c = cpuHash21(ix, iz + 1)
  const d = cpuHash21(ix + 1, iz + 1)

  const ab = a + (b - a) * ux
  const cd = c + (d - c) * ux
  return ab + (cd - ab) * uz
}

export function sampleCpuGouacheFbm(x: number, z: number): number {
  let val = 0.0
  let amp = 0.52
  let qx = x
  let qz = z
  for (let i = 0; i < 3; i++) {
    val += amp * cpuSmoothNoise2D(qx, qz)
    const rx = (0.8 * qx - 0.6 * qz) * 2.07 + 13.7
    const rz = (0.6 * qx + 0.8 * qz) * 2.07 + 29.3
    qx = rx
    qz = rz
    amp *= 0.5
  }
  return val
}

/**
 * Samples the exact underlying Kazuo Oga gouache meadow pigment at `(x, z)` so instanced
 * ribbon grass tufts in `ForestsAndMeadows.ts` melt seamlessly into `TerrainShader.ts`
 * like *My Neighbor Totoro* / *Breath of the Wild*.
 * Mutates `outColor` in place with zero heap allocations.
 */
export function computeGhibliMeadowBaseColor(
  terrain: NaHangTerrainAccess,
  x: number,
  z: number,
  outColor: THREE.Color
): THREE.Color {
  const biome = terrain.getBiomeSample(x, z)
  const n = terrain.getTerrainNormal(x, z, _scratchNormal)
  const slope = 1.0 - Math.max(0.0, Math.min(1.0, n.y))

  const macroPatch = sampleCpuGouacheFbm(x * 0.011, z * 0.011)
  const brushPatch = sampleCpuGouacheFbm(x * 0.042 + 7.3, z * 0.042 - 4.1)

  // Vibrant Kazuo Oga spring meadow (#8bc44a) -> sunlit golden-chartreuse (#a6cf52)
  const sunlitMix = Math.max(
    0.0,
    Math.min(1.0, 0.52 + biome.meadow * 0.38 + (macroPatch - 0.5) * 0.68 - biome.forest * 0.26)
  )
  outColor.copy(_colEmeraldSlope).lerp(_colSpringMeadow, Math.min(1.0, sunlitMix * 1.18))
  outColor.lerp(_colGoldenChartreuse, Math.max(0.0, sunlitMix - 0.28) * 0.92)

  // Deepen toward saturated emerald-viridian (#348552) under dense forest canopy
  const forestShade = Math.max(
    0.0,
    Math.min(0.62, biome.forest * 0.5 + Math.max(0.0, biome.ndvi - 0.66) * 0.34)
  )
  outColor.lerp(_colDeepViridian, forestShade * 0.48)

  // Warm golden butter-straw gouache patches in sunlit clearings
  const strawWeight = Math.max(
    0.0,
    Math.min(
      0.34,
      (1.0 - biome.forest) * 0.22 * Math.max(0.0, brushPatch - 0.48) * 2.1 + slope * 0.08
    )
  )
  outColor.lerp(_colWarmStraw, strawWeight)

  return outColor
}
