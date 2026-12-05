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
  getRiverFlowVector?(x: number, z: number): readonly [number, number]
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
export const MAX_NOCTURNAL_LANTERNS = 7

export interface GhibliShaderUniforms {
  uTime: THREE.IUniform<number>
  uSunDirection: THREE.IUniform<THREE.Vector3>
  uSunColor: THREE.IUniform<THREE.Color>
  uSkyZenithColor: THREE.IUniform<THREE.Color>
  uSkyHorizonColor: THREE.IUniform<THREE.Color>
  uDayFactor: THREE.IUniform<number>
  uNightFactor: THREE.IUniform<number>
  uWetness: THREE.IUniform<number>
  uWindStrength: THREE.IUniform<number>
  uWindDir: THREE.IUniform<THREE.Vector2>
  uMistDensity: THREE.IUniform<number>
  uRiverBaseY: THREE.IUniform<number>
  /** Reactive foliage/grass interactor (`xyz` = character world pos, `w` = bend radius ~1.65m, `0` when inactive) */
  uInteractorPos: THREE.IUniform<THREE.Vector4>
  uNoiseLut: THREE.IUniform<THREE.DataTexture>
  uQualityLevel: THREE.IUniform<number>
  /** Uniform-array nocturnal lanterns (`xyz` = world pos, `w` = radius) replacing dynamic PointLights */
  uLanternPosRad: THREE.IUniform<THREE.Vector4[]>
  /** Uniform-array nocturnal lantern linear RGB + effective intensity in `.w` */
  uLanternColorInt: THREE.IUniform<THREE.Vector4[]>
  /** Active nocturnal lantern count (`0..7`) */
  uLanternCount: THREE.IUniform<number>
}

export function createGhibliShaderUniforms(initialRiverBaseY = 42.0): GhibliShaderUniforms {
  const lanternPosRad: THREE.Vector4[] = []
  const lanternColorInt: THREE.Vector4[] = []
  for (let i = 0; i < MAX_NOCTURNAL_LANTERNS; i++) {
    lanternPosRad.push(new THREE.Vector4(0.0, 0.0, 0.0, 0.0))
    lanternColorInt.push(new THREE.Vector4(0.0, 0.0, 0.0, 0.0))
  }
  return {
    uTime: { value: 0.0 },
    uSunDirection: { value: new THREE.Vector3(0.54, 0.72, 0.43).normalize() },
    uSunColor: { value: new THREE.Color('#fff3d1') },
    uSkyZenithColor: { value: new THREE.Color('#2c80d4') },
    uSkyHorizonColor: { value: new THREE.Color('#d2f0f7') },
    uDayFactor: { value: 1.0 },
    uNightFactor: { value: 0.0 },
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
    uLanternPosRad: { value: lanternPosRad },
    uLanternColorInt: { value: lanternColorInt },
    uLanternCount: { value: 0 },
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
  targetUniforms.uNightFactor = shared.uNightFactor
  targetUniforms.uWetness = shared.uWetness
  targetUniforms.uWindStrength = shared.uWindStrength
  targetUniforms.uWindDir = shared.uWindDir
  targetUniforms.uMistDensity = shared.uMistDensity
  targetUniforms.uRiverBaseY = shared.uRiverBaseY
  targetUniforms.uInteractorPos = shared.uInteractorPos
  targetUniforms.uNoiseLut = shared.uNoiseLut
  targetUniforms.uQualityLevel = shared.uQualityLevel
  targetUniforms.uLanternPosRad = shared.uLanternPosRad
  targetUniforms.uLanternColorInt = shared.uLanternColorInt
  targetUniforms.uLanternCount = shared.uLanternCount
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
uniform float uNightFactor;
uniform float uWetness;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uMistDensity;
uniform float uRiverBaseY;
uniform vec4 uInteractorPos;
uniform sampler2D uNoiseLut;
uniform float uQualityLevel;
uniform vec4 uLanternPosRad[7];
uniform vec4 uLanternColorInt[7];
uniform float uLanternCount;

vec3 computeGhibliNocturnalLanternLight(vec3 worldNormal, vec3 worldPos, vec3 baseAlbedo) {
  if (uNightFactor <= 0.01 || uLanternCount <= 0.5) return vec3(0.0);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    if (float(i) >= uLanternCount) break;
    vec4 posRad = uLanternPosRad[i];
    float radius = posRad.w;
    if (radius <= 0.01) continue;
    vec3 toLight = posRad.xyz - worldPos;
    float distSq = dot(toLight, toLight);
    float radSq = radius * radius;
    if (distSq >= radSq) continue;
    vec4 colInt = uLanternColorInt[i];
    if (colInt.w <= 0.005) continue;
    float invDist = inversesqrt(max(distSq, 0.04));
    float dist = distSq * invDist;
    float normD = clamp(dist / radius, 0.0, 1.0);
    float atten = pow(1.0 - normD, 1.6) * (1.0 / (1.0 + distSq * 0.008));
    float ndl = max(dot(worldNormal, toLight * invDist), 0.16);
    acc += colInt.rgb * (colInt.w * atten * ndl);
  }
  return acc * baseAlbedo * 0.31830989;
}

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
  vec3 warmBand = vec3(0.0);
  if (terminator > 0.005) {
    float paperGrain = ghibliBrushGrain(worldPos.xz * 0.42 + worldNormal.xz * 1.25);
    float halftoneTerm = terminator * (0.76 + 0.44 * paperGrain);
    warmBand = vec3(1.0, 0.68, 0.38) * halftoneTerm * (terminatorStrength * 0.65) * (0.35 + 0.65 * baseAlbedo);
  }

  // 3. Refined Kazuo Oga slate-indigo shadow lift on shaded vertical walls & hillsides
  //    Preserves warm umber/terracotta shadow richness on timber, thatch & stone without cyan tinting!
  float shadowMask = smoothstep(0.20, -0.28, ndl);
  vec3 ogaSlateIndigo = mix(
    vec3(0.18, 0.30, 0.52),
    mix(uSkyZenithColor, uSkyHorizonColor, 0.25) * vec3(0.76, 0.84, 1.02),
    0.34
  );
  float lowSunContrast = 1.0 + 0.28 * clamp(1.0 - abs(uDayFactor - 0.60) * 2.2, 0.0, 1.0);
  // Daytime fill scaled cleanly by uDayFactor, with calm deep moonlit indigo lift at night
  float fillAmount = mix(0.055, 0.155 + shadowLiftStrength * 0.22, uDayFactor) * lowSunContrast;
  vec3 liftedAlbedo = mix(vec3(0.30, 0.34, 0.42), baseAlbedo * vec3(0.97, 0.98, 1.03), 0.78);
  vec3 coolShadow = ogaSlateIndigo * liftedAlbedo * shadowMask * fillAmount;

  return celHighlight + warmBand + coolShadow;
}

// Lifts cast tree/cliff/building shadows toward refined Kazuo Oga slate-indigo (preserving warm wood/thatch)
vec3 applyGhibliCastShadowCoolTint(
  vec3 outgoingRadiance,
  vec3 directDiffuse,
  vec3 baseAlbedo,
  float strength
) {
  float directLum = dot(directDiffuse, vec3(0.2126, 0.7152, 0.0722));
  float castShadowMask = (1.0 - smoothstep(0.008, 0.14, directLum)) * uDayFactor;
  if (castShadowMask <= 0.001) return outgoingRadiance;

  // Refined Kazuo Oga slate-indigo wash (replaces overly aqua-cyan cast shadows)
  vec3 slateIndigoWash = vec3(0.055, 0.095, 0.175);
  vec3 skyLift = mix(slateIndigoWash, uSkyZenithColor * vec3(0.18, 0.22, 0.30), 0.28);
  vec3 targetShadow = skyLift * (0.34 + 0.82 * baseAlbedo) + outgoingRadiance * vec3(0.88, 0.93, 1.05);

  return mix(outgoingRadiance, max(outgoingRadiance * vec3(0.90, 0.94, 1.04), targetShadow), castShadowMask * strength);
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

  // Warm golden solar Mie scatter ONLY during daytime/twilight (clamped off at night so distant peaks never glow white)
  float dayAerialGate = smoothstep(0.10, 0.58, uDayFactor);
  float sunAlign = max(dot(viewDir, normalize(uSunDirection)), 0.0);
  float mieScatter = pow(sunAlign, 4.5) * dayAerialGate * smoothstep(360.0, 1200.0, distToCam);

  // Layered azure-teal distant karst tint by day, clamped dark midnight-indigo by night
  vec3 azureKarstTint = mix(vec3(0.08, 0.30, 0.42), uSkyHorizonColor, smoothstep(480.0, 1650.0, distToCam));
  vec3 nightIndigoTint = min(uSkyHorizonColor * 0.40, vec3(0.028, 0.056, 0.118));
  vec3 dayAerialTint = mix(nightIndigoTint, azureKarstTint, dayAerialGate);
  vec3 jadeMistTint = mix(dayAerialTint, vec3(0.76, 0.92, 0.90), 0.34 * gorgeMistEnable * dayAerialGate);
  vec3 solarMieTint = mix(uSunColor, vec3(1.0, 0.80, 0.52), 0.36);
  vec3 mistColor = mix(jadeMistTint, solarMieTint, clamp(mieScatter * 0.65, 0.0, 0.74));
  // Hard midnight-indigo ceiling at night so distant skirt peaks never glow snowy white
  vec3 nightCap = mix(vec3(0.038, 0.075, 0.155), vec3(10.0), dayAerialGate);
  mistColor = min(mistColor, nightCap);

  return mix(litRadiance, mistColor, totalMist);
}
`

export type GhibliMaterialRole = 'default' | 'skin' | 'cloth' | 'hair'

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
  /** Enables v2.0 `.glb` packed attributes (`aGhibliColor0` + `aGhibliMeta1`) */
  usePackedAttrs?: boolean
  /** Semantic character/surface role: 'skin' (apricot-peach SSS), 'cloth' (warm Fresnel rim), 'hair' (Miyazaki halo sheen) */
  materialRole?: GhibliMaterialRole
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
  const materialRole: GhibliMaterialRole = params.materialRole ?? 'default'

  material.userData.__ghibliUniforms = resolvedSharedUniforms
  material.userData.__ghibliMaterialRole = materialRole
  if (params.usePackedAttrs) {
    material.defines = { ...(material.defines ?? {}), USE_GHIBLI_PACKED_ATTRS: 1 }
  }
  attachGhibliGouacheShader(material, {
    brushScale,
    brushStrength,
    terminatorWarmth,
    shadowCoolTint,
    aerialScale,
    vertexColors: Boolean(params.vertexColors),
    flatShading: Boolean(params.flatShading),
    alphaTest: Boolean(params.alphaTest),
    usePackedAttrs: Boolean(params.usePackedAttrs),
    materialRole,
  })

  return material
}

function encodeMaterialRole(role?: GhibliMaterialRole): number {
  if (role === 'skin') return 1.0
  if (role === 'cloth') return 2.0
  if (role === 'hair') return 3.0
  return 0.0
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
    usePackedAttrs?: boolean
    materialRole?: GhibliMaterialRole
  }
): void {
  const usePackedAttrs = Boolean(opts.usePackedAttrs || material.defines?.USE_GHIBLI_PACKED_ATTRS)
  if (material.userData.__ghibliHooked && (!usePackedAttrs || material.userData.__ghibliPackedHooked)) {
    return
  }
  material.userData.__ghibliHooked = true
  if (usePackedAttrs) {
    material.userData.__ghibliPackedHooked = true
    material.defines = { ...(material.defines ?? {}), USE_GHIBLI_PACKED_ATTRS: 1 }
  }

  const hasMap = material.map ? 1 : 0
  const hasEmissive = material.emissiveIntensity > 0 ? 1 : 0
  const isMatteGouache = material.roughness >= 0.72 && material.metalness <= 0.09
  const effectiveRole: GhibliMaterialRole =
    opts.materialRole ??
    (material.userData.__ghibliMaterialRole as GhibliMaterialRole | undefined) ??
    'default'
  const roleCode = encodeMaterialRole(effectiveRole)
  material.customProgramCacheKey = () =>
    `ghibli_gouache_v6_${opts.vertexColors ? 1 : 0}_${opts.flatShading ? 1 : 0}_${opts.alphaTest ? 1 : 0}_${hasMap}_${hasEmissive}_${isMatteGouache ? 1 : 0}_${roleCode}_${usePackedAttrs ? 1 : 0}`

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

    const vert = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        #ifdef USE_GHIBLI_PACKED_ATTRS
          attribute vec4 aGhibliColor0;
          attribute vec2 aGhibliMeta1;
          varying float vBakedAO;
          varying float vSubsurfaceWeight;
          varying float vNightGlow;
          varying float vCraftMatId;
          uniform float uTime;
          uniform float uWindStrength;
          uniform vec2 uWindDir;
          ${GHIBLI_WIND_GLSL}
        #endif
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        #ifdef USE_GHIBLI_PACKED_ATTRS
          vBakedAO = max(0.38, aGhibliColor0.r);
          float ghibliWindWeight = clamp(aGhibliColor0.g, 0.0, 1.0);
          vSubsurfaceWeight = clamp(aGhibliColor0.b, 0.0, 1.0);
          vNightGlow = clamp(aGhibliColor0.a, 0.0, 1.0);
          float ghibliWindPhase = aGhibliMeta1.x;
          vCraftMatId = aGhibliMeta1.y;
          if (ghibliWindWeight > 0.001) {
            vec4 ghibliWindOrigin = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              ghibliWindOrigin = instanceMatrix * ghibliWindOrigin;
            #endif
            ghibliWindOrigin = modelMatrix * ghibliWindOrigin;
            float ghibliGust = sampleTravelingWindGust(
              ghibliWindOrigin.xz + vec2(ghibliWindPhase * 11.3, ghibliWindPhase * 7.7),
              uTime,
              uWindDir,
              uWindStrength
            );
            vec2 ghibliWindN = length(uWindDir) > 0.0001 ? normalize(uWindDir) : vec2(0.7071, 0.7071);
            float ghibliMicroSway = sin(uTime * 2.8 + ghibliWindPhase * 6.283185 + transformed.y * 1.4);
            float ghibliDisp = ghibliWindWeight * (0.045 * ghibliGust + 0.015 * uWindStrength * ghibliMicroSway);
            transformed.x += ghibliWindN.x * ghibliDisp;
            transformed.z += ghibliWindN.y * ghibliDisp;
            transformed.y -= abs(ghibliDisp) * 0.14;
          }
        #endif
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
    shader.vertexShader = vert

    let frag = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        #ifdef USE_GHIBLI_PACKED_ATTRS
          varying float vBakedAO;
          varying float vSubsurfaceWeight;
          varying float vNightGlow;
          varying float vCraftMatId;
        #endif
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
          #ifdef USE_GHIBLI_PACKED_ATTRS
            diffuseColor.rgb *= vBakedAO;
            // Daytime sky-slate glass override (matches Unity GhibliGouacheLit 0.45 < vNightGlow < 0.92)
            // so Powerhouse & stilt-house windows reflect sky in midday and glow warm amber at dusk/night!
            if (vNightGlow > 0.45 && vNightGlow < 0.92) {
              float ghibliGlassNight = max(uNightFactor, 1.0 - smoothstep(0.18, 0.58, uDayFactor));
              vec3 dayGlassSlate = mix(vec3(0.0433, 0.0932, 0.1643), uSkyHorizonColor * 0.55, 0.35);
              diffuseColor.rgb = mix(dayGlassSlate, diffuseColor.rgb, clamp(ghibliGlassNight * 1.35 + 0.12, 0.0, 1.0));
            }
          #endif
          vec3 ghibliToCam = vGhibliWorldPos - cameraPosition;
          if (uQualityLevel > 0.5 && dot(ghibliToCam, ghibliToCam) < 34225.0) {
            vec2 canvasCoord = vGhibliWorldPos.xz * uBrushScale + vec2(vGhibliWorldPos.y * 0.37, -vGhibliWorldPos.y * 0.29);
            float grain = ghibliBrushGrain(canvasCoord);
            float warmCoolShift = ghibliNoise2D(canvasCoord * 0.35 + vec2(7.1, 3.9)) - 0.5;
            ${
              effectiveRole === 'skin'
                ? `vec3 strokeShift = vec3(1.0 + warmCoolShift * 0.0075, 1.0 + warmCoolShift * 0.003, 1.0 - warmCoolShift * 0.006);
            diffuseColor.rgb *= strokeShift * (1.0 + (grain - 0.5) * 0.30 * uBrushStrength);`
                : `vec3 strokeShift = vec3(1.0 + warmCoolShift * 0.05, 1.0 + warmCoolShift * 0.02, 1.0 - warmCoolShift * 0.04);
            diffuseColor.rgb *= strokeShift * (1.0 + (grain - 0.5) * 2.0 * uBrushStrength);`
            }
          }
          // Rain wetness gently deepens matte gouache pigment value
          diffuseColor.rgb *= mix(1.0, 0.82, uWetness * 0.75);
        }
        `
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        #ifdef USE_GHIBLI_PACKED_ATTRS
          {
            float ghibliNight = max(uNightFactor, 1.0 - smoothstep(0.18, 0.58, uDayFactor));
            // Keep midday windows reflective sky-slate (no mustard glow in daylight) and ignite warm amber at dusk/night
            if (vNightGlow > 0.45 && vNightGlow < 0.92) {
              vec3 viewW = normalize(cameraPosition - vGhibliWorldPos);
              vec3 nGlass = normalize(vGhibliWorldNormal);
              float fresnelBase = 1.0 - max(dot(nGlass, viewW), 0.0);
              float fresnelSky = fresnelBase * fresnelBase * fresnelBase;
              vec3 skyReflect = mix(uSkyZenithColor * 0.38, uSkyHorizonColor * 0.62, clamp(0.35 + nGlass.y * 0.45 + fresnelSky * 0.5, 0.0, 1.0));
              totalEmissiveRadiance += skyReflect * (0.20 + 0.32 * fresnelSky) * uDayFactor * (1.0 - ghibliNight * 0.85);
            }
            vec3 ghibliGlowTint = mix(diffuseColor.rgb, vec3(1.0, 0.76, 0.34), 0.72);
            totalEmissiveRadiance += ghibliGlowTint * (vNightGlow * ghibliNight * 1.45);
          }
        #endif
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
          #ifdef USE_GHIBLI_PACKED_ATTRS
            float wetFlumeMask = 1.0 - smoothstep(0.08, 0.16, abs(vCraftMatId - 0.25));
            float forgedIronMask = 1.0 - smoothstep(0.08, 0.16, abs(vCraftMatId - 0.50));
            roughnessFactor = mix(roughnessFactor, 0.30, wetFlumeMask);
            roughnessFactor = mix(roughnessFactor, 0.50, forgedIronMask);
          #endif
        }
        `
          : /* glsl */ `
        #include <roughnessmap_fragment>
        {
          float paperMicro = ghibliNoise2D(vGhibliWorldPos.xz * (uBrushScale * 2.4));
          roughnessFactor = clamp(roughnessFactor + (paperMicro - 0.5) * 0.06, 0.74, 1.0);
          float upwardFacing = clamp(normalize(vGhibliWorldNormal).y, 0.0, 1.0);
          roughnessFactor = mix(roughnessFactor, max(0.34, roughnessFactor * 0.52), uWetness * (0.35 + 0.65 * upwardFacing));
          #ifdef USE_GHIBLI_PACKED_ATTRS
            float wetFlumeMask = 1.0 - smoothstep(0.08, 0.16, abs(vCraftMatId - 0.25));
            float forgedIronMask = 1.0 - smoothstep(0.08, 0.16, abs(vCraftMatId - 0.50));
            roughnessFactor = mix(roughnessFactor, 0.30, wetFlumeMask);
            roughnessFactor = mix(roughnessFactor, 0.50, forgedIronMask);
          #endif
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(vGhibliWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          #ifdef USE_GHIBLI_PACKED_ATTRS
            if (vSubsurfaceWeight > 0.001) {
              vec3 sunDirW = normalize(uSunDirection);
              vec3 viewToCamW = normalize(cameraPosition - vGhibliWorldPos);
              float backBase = clamp(dot(viewToCamW, -sunDirW), 0.0, 1.0);
              float backLight = backBase * backBase * backBase;
              float grazingSss = 0.28 + 0.72 * backLight;
              vec3 sssTint = mix(diffuseColor.rgb, vec3(0.86, 1.0, 0.48) * uSunColor, 0.42);
              outgoingLight += sssTint * (vSubsurfaceWeight * grazingSss * 0.42 * uDayFactor);
            }
          #endif
          ${
            effectiveRole === 'skin'
              ? /* glsl */ `
          // Warm apricot-peach subsurface shadow lift for Studio Ghibli skin (never grey-blue chins!)
          float ndlRole = dot(normalW, normalize(uSunDirection));
          float skinShadow = smoothstep(0.24, -0.30, ndlRole);
          float skinDay = mix(0.28, 1.0, uDayFactor);
          vec3 skinSssTint = vec3(0.86, 0.56, 0.44);
          vec3 skinWarmShadow = skinSssTint * mix(vec3(0.42, 0.28, 0.22), diffuseColor.rgb, 0.72) * skinShadow * (0.20 + uShadowCoolTint * 0.28) * skinDay;
          float skinSunStep = smoothstep(0.16, 0.58, ndlRole) * uDayFactor;
          vec3 skinHighlight = mix(uSunColor, vec3(1.0, 0.95, 0.84), 0.52) * diffuseColor.rgb * skinSunStep * (0.10 + 0.18 * uTerminatorWarmth);
          float skinTerm = smoothstep(-0.18, 0.08, ndlRole) * (1.0 - smoothstep(0.08, 0.36, ndlRole)) * uDayFactor;
          vec3 skinBlush = skinSssTint * diffuseColor.rgb * skinTerm * 0.24;
          outgoingLight += skinHighlight + skinBlush + skinWarmShadow;`
              : effectiveRole === 'cloth'
                ? /* glsl */ `
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.36
          );
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            uTerminatorWarmth,
            uShadowCoolTint * 0.78
          );
          // Subtle warm sunlit Fresnel rim to separate dark Tày indigo tunics from shadow
          vec3 viewToCamRole = normalize(cameraPosition - vGhibliWorldPos);
          float ndlRole = dot(normalW, normalize(uSunDirection));
          float clothFresnel = pow(1.0 - max(dot(normalW, viewToCamRole), 0.0), 2.5);
          float clothSunWrap = 0.32 + 0.68 * smoothstep(-0.25, 0.60, ndlRole);
          vec3 clothRimTint = mix(uSkyHorizonColor * 0.42, mix(uSunColor, vec3(1.0, 0.92, 0.76), 0.45), uDayFactor);
          outgoingLight += clothRimTint * (0.35 + 0.65 * diffuseColor.rgb) * clothFresnel * clothSunWrap * mix(0.14, 0.26, uDayFactor);`
                : effectiveRole === 'hair'
                  ? /* glsl */ `
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.48
          );
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            uTerminatorWarmth,
            uShadowCoolTint
          );
          // Soft anisotropic Miyazaki halo sheen across hair crown & grazing silhouette
          vec3 viewToCamRole = normalize(cameraPosition - vGhibliWorldPos);
          vec3 sunDirRole = normalize(uSunDirection);
          float ndlRole = dot(normalW, sunDirRole);
          vec3 halfVec = normalize(sunDirRole + viewToCamRole);
          float crownDelta = (normalW.y - 0.52) * 3.2;
          float crownBand = exp(-(crownDelta * crownDelta));
          float anisoSpec = pow(max(dot(normalW, halfVec), 0.0), 14.0) * (0.45 + 0.55 * crownBand);
          float hairRim = pow(1.0 - max(dot(normalW, viewToCamRole), 0.0), 2.8) * smoothstep(-0.15, 0.55, ndlRole);
          vec3 haloTint = mix(vec3(0.55, 0.68, 0.88), mix(uSunColor, vec3(1.0, 0.94, 0.82), 0.55), uDayFactor);
          outgoingLight += haloTint * (anisoSpec * 0.26 + hairRim * 0.16) * mix(0.35, 1.0, uDayFactor);`
                  : /* glsl */ `
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.48
          );
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            uTerminatorWarmth,
            uShadowCoolTint
          );`
          }
          outgoingLight += computeGhibliNocturnalLanternLight(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb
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
          #ifdef USE_GHIBLI_PACKED_ATTRS
            if (vCraftMatId > 0.14 && vCraftMatId < 0.64) {
              RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
              return;
            }
          #endif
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
          #ifdef USE_GHIBLI_PACKED_ATTRS
            if (vCraftMatId > 0.14 && vCraftMatId < 0.64) {
              RE_IndirectSpecular_Physical( radiance, irradiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
              return;
            }
          #endif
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
        float packedMetalness = metalnessFactor;
        vec3 packedSpecular = vec3( 0.04 );
        #ifdef USE_GHIBLI_PACKED_ATTRS
          float wetFlumePhys = 1.0 - smoothstep(0.08, 0.16, abs(vCraftMatId - 0.25));
          float forgedIronPhys = 1.0 - smoothstep(0.08, 0.16, abs(vCraftMatId - 0.50));
          packedMetalness = clamp(metalnessFactor + forgedIronPhys * 0.20, 0.0, 0.24);
          packedSpecular = vec3(mix(0.04, 0.09, max(wetFlumePhys, forgedIronPhys)));
        #endif
        material.diffuseColor = diffuseColor.rgb;
        material.diffuseContribution = diffuseColor.rgb * ( 1.0 - packedMetalness );
        material.metalness = packedMetalness;
        material.roughness = clamp( roughnessFactor, 0.045, 1.0 );
        material.specularColor = packedSpecular;
        material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, packedMetalness );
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

// Pre-allocated linear palette colors synced with *The Wind Rises* / Kazuo Oga hillside greens!
const _colRootViridian = new THREE.Color('#356f30')
const _colTroughEmerald = new THREE.Color('#448537')
const _colMidMeadow = new THREE.Color('#5ea43d')
const _colLushMeadow = new THREE.Color('#72b844')
const _colGoldenChartreuse = new THREE.Color('#ace05e')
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
 * Samples the exact underlying Kazuo Oga / *The Wind Rises* gouache meadow pigment at `(x, z)`
 * (`#356f30` -> `#448537` -> `#5ea43d` -> `#72b844` -> `#ace05e`) so instanced grass tufts in
 * `ForestsAndMeadows.ts` melt seamlessly into hillside terrain with zero color seam!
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

  // *The Wind Rises* fresh spring hillside ramp: #448537 -> #5ea43d -> #72b844 -> #ace05e
  const sunlitMix = Math.max(
    0.0,
    Math.min(1.0, 0.5 + biome.meadow * 0.4 + (macroPatch - 0.5) * 0.62 - biome.forest * 0.24)
  )
  outColor.copy(_colTroughEmerald).lerp(_colMidMeadow, Math.min(1.0, sunlitMix * 1.35))
  outColor.lerp(_colLushMeadow, Math.max(0.0, Math.min(1.0, (sunlitMix - 0.18) * 1.15)))
  outColor.lerp(
    _colGoldenChartreuse,
    Math.max(0.0, Math.min(0.42, (sunlitMix - 0.44) * 0.68 + (brushPatch - 0.5) * 0.18))
  )

  // Deepen toward cool viridian (#356f30) under dense forest canopy & steep shaded hollows
  const forestShade = Math.max(
    0.0,
    Math.min(
      0.64,
      biome.forest * 0.48 + Math.max(0.0, biome.ndvi - 0.68) * 0.3 + slope * 0.14
    )
  )
  outColor.lerp(_colRootViridian, forestShade * 0.52)

  return outColor
}

export interface BindLoadedGlbOptions {
  sharedUniforms?: GhibliShaderUniforms
  side?: THREE.Side
  alphaTest?: number
  transparent?: boolean
  opacity?: number
  flatShading?: boolean
  castShadow?: boolean
  receiveShadow?: boolean
  materialName?: string
  keepOriginalAttributes?: boolean
  disposeOriginalTextures?: boolean
}

export interface BindLoadedGlbResult {
  swappedMaterials: THREE.MeshStandardMaterial[]
  depthMaterial: THREE.MeshDepthMaterial | null
  meshCount: number
  disposedMaterialCount: number
}

const _packedWindDepthMatCache = new WeakMap<
  GhibliShaderUniforms,
  Map<string, THREE.MeshDepthMaterial>
>()

/**
 * Disposes and clears cached wind-synced `MeshDepthMaterial`s bound to `sharedUniforms`
 * so unmount/renderer switches never leak WebGL shader programs.
 */
export function disposeGhibliPackedWindDepthMaterials(
  sharedUniforms?: GhibliShaderUniforms
): void {
  const active = sharedUniforms ?? _fallbackSharedUniforms
  if (!active) return
  const bucket = _packedWindDepthMatCache.get(active)
  if (!bucket) return
  bucket.forEach((mat) => mat.dispose())
  bucket.clear()
  _packedWindDepthMatCache.delete(active)
}

/**
 * Returns a cached `THREE.MeshDepthMaterial` whose vertex shader applies the exact
 * `aGhibliColor0.g` / `aGhibliMeta1.x` breeze sway as `USE_GHIBLI_PACKED_ATTRS`,
 * ensuring dynamic wind-animated `.glb` foliage/banners cast wind-synced shadows.
 */
export function createGhibliPackedWindDepthMaterial(
  sharedUniforms?: GhibliShaderUniforms,
  opts?: { side?: THREE.Side; alphaTest?: number }
): THREE.MeshDepthMaterial {
  const active = sharedUniforms ?? getFallbackGhibliShaderUniforms()
  const side = opts?.side ?? THREE.FrontSide
  const alphaTest = opts?.alphaTest ?? 0
  const key = `${side}_${alphaTest.toFixed(2)}`
  let bucket = _packedWindDepthMatCache.get(active)
  if (!bucket) {
    bucket = new Map()
    _packedWindDepthMatCache.set(active, bucket)
  }
  const existing = bucket.get(key)
  if (existing) return existing

  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side,
    alphaTest,
  })
  depthMat.defines = { ...(depthMat.defines ?? {}), USE_GHIBLI_PACKED_ATTRS: 1 }
  depthMat.customProgramCacheKey = () => `ghibli_packed_depth_v1_${key}`
  depthMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = active.uTime
    shader.uniforms.uWindStrength = active.uWindStrength
    shader.uniforms.uWindDir = active.uWindDir
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        #ifdef USE_GHIBLI_PACKED_ATTRS
          attribute vec4 aGhibliColor0;
          attribute vec2 aGhibliMeta1;
          uniform float uTime;
          uniform float uWindStrength;
          uniform vec2 uWindDir;
          ${GHIBLI_WIND_GLSL}
        #endif
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        #ifdef USE_GHIBLI_PACKED_ATTRS
          float ghibliWindWeight = clamp(aGhibliColor0.g, 0.0, 1.0);
          float ghibliWindPhase = aGhibliMeta1.x;
          if (ghibliWindWeight > 0.001) {
            vec4 ghibliWindOrigin = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              ghibliWindOrigin = instanceMatrix * ghibliWindOrigin;
            #endif
            ghibliWindOrigin = modelMatrix * ghibliWindOrigin;
            float ghibliGust = sampleTravelingWindGust(
              ghibliWindOrigin.xz + vec2(ghibliWindPhase * 11.3, ghibliWindPhase * 7.7),
              uTime,
              uWindDir,
              uWindStrength
            );
            vec2 ghibliWindN = length(uWindDir) > 0.0001 ? normalize(uWindDir) : vec2(0.7071, 0.7071);
            float ghibliMicroSway = sin(uTime * 2.8 + ghibliWindPhase * 6.283185 + transformed.y * 1.4);
            float ghibliDisp = ghibliWindWeight * (0.045 * ghibliGust + 0.015 * uWindStrength * ghibliMicroSway);
            transformed.x += ghibliWindN.x * ghibliDisp;
            transformed.z += ghibliWindN.y * ghibliDisp;
            transformed.y -= abs(ghibliDisp) * 0.14;
          }
        #endif
        `
      )
  }
  bucket.set(key, depthMat)
  return depthMat
}

function collectMaterialTextures(mat: THREE.Material, out: Set<THREE.Texture>): void {
  const candidate = mat as unknown as Record<string, unknown>
  for (const key of [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'aoMap',
    'alphaMap',
  ]) {
    const tex = candidate[key]
    if (tex instanceof THREE.Texture) {
      out.add(tex)
    }
  }
}

/**
 * M1 Shader-Swap Loader for `schema_version: "2.0.0"` `.glb` assets:
 *  - Avoids Three.js r187 `WebGLProgram` stripping `color` (`vertexColors === false`) and
 *    `uv1` (`map` channel 0) by promoting them into `aGhibliColor0` (`vec4`) & `aGhibliMeta1` (`vec2`).
 *  - Replaces `GLTFLoader` temporary `MeshStandardMaterial`s with matte Kazuo Oga gouache
 *    materials (`vertexColors: false`, `map: paletteAtlas`, `USE_GHIBLI_PACKED_ATTRS: 1`).
 *  - Disposes temporary PBR materials & duplicate textures to eliminate GPU/heap leaks.
 */
export function bindLoadedGlbToGhibliPipeline(
  root: THREE.Object3D,
  paletteAtlas: THREE.Texture,
  options?: BindLoadedGlbOptions
): BindLoadedGlbResult {
  if (paletteAtlas.flipY || paletteAtlas.colorSpace !== THREE.SRGBColorSpace) {
    paletteAtlas.flipY = false
    paletteAtlas.colorSpace = THREE.SRGBColorSpace
    paletteAtlas.needsUpdate = true
  }

  const sharedUniforms = options?.sharedUniforms ?? getFallbackGhibliShaderUniforms()
  const disposeTextures = options?.disposeOriginalTextures ?? true
  const noiseLut = getSharedGhibliNoiseLutTexture()

  const swappedByKey = new Map<string, THREE.MeshStandardMaterial>()
  const swappedMaterials: THREE.MeshStandardMaterial[] = []
  const oldMaterials = new Set<THREE.Material>()
  const oldTextures = new Set<THREE.Texture>()
  const windDepthMatByKey = new Map<string, THREE.MeshDepthMaterial>()
  let firstDepthMaterial: THREE.MeshDepthMaterial | null = null
  let meshCount = 0

  const getOrCreateSwappedMaterial = (
    origMat: THREE.Material | undefined
  ): THREE.MeshStandardMaterial => {
    const std = origMat instanceof THREE.MeshStandardMaterial ? origMat : undefined
    const side = options?.side ?? std?.side ?? THREE.FrontSide
    const alphaTest = options?.alphaTest ?? std?.alphaTest ?? 0.0
    const transparent = options?.transparent ?? (std ? std.transparent && std.opacity < 0.999 : false)
    const opacity = options?.opacity ?? std?.opacity ?? 1.0
    const flatShading = options?.flatShading ?? std?.flatShading ?? false
    const key = `${side}_${transparent ? 1 : 0}_${alphaTest.toFixed(2)}_${flatShading ? 1 : 0}_${Math.round(opacity * 100)}`
    const cached = swappedByKey.get(key)
    if (cached) return cached

    const swapped = createGhibliGouacheMaterial({
      color: 0xffffff,
      sharedUniforms,
      map: paletteAtlas,
      roughness: 0.86,
      metalness: 0.02,
      vertexColors: false,
      side,
      transparent,
      opacity,
      alphaTest,
      flatShading,
      brushScale: 0.44,
      brushStrength: 0.045,
      terminatorWarmth: 0.2,
      shadowCoolTint: 0.28,
      usePackedAttrs: true,
      name: options?.materialName ?? 'GhibliPaletteAtlasPackedMat',
    })
    swappedByKey.set(key, swapped)
    swappedMaterials.push(swapped)
    return swapped
  }

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    meshCount++
    const geom = node.geometry
    const posAttr = geom.getAttribute('position')
    const vertCount = posAttr ? posAttr.count : 0

    if (vertCount > 0) {
      const colorAttr = geom.getAttribute('color')
      if (colorAttr) {
        const col4 = new Float32Array(vertCount * 4)
        for (let v = 0; v < vertCount; v++) {
          col4[v * 4] = colorAttr.getX(v)
          col4[v * 4 + 1] = colorAttr.itemSize >= 2 ? colorAttr.getY(v) : 0.0
          col4[v * 4 + 2] = colorAttr.itemSize >= 3 ? colorAttr.getZ(v) : 0.0
          col4[v * 4 + 3] = colorAttr.itemSize >= 4 ? colorAttr.getW(v) : 0.0
        }
        geom.setAttribute('aGhibliColor0', new THREE.Float32BufferAttribute(col4, 4))
        if (!options?.keepOriginalAttributes) {
          geom.deleteAttribute('color')
        }
      } else if (!geom.getAttribute('aGhibliColor0')) {
        const col4 = new Float32Array(vertCount * 4)
        for (let v = 0; v < vertCount; v++) {
          col4[v * 4] = 1.0
        }
        geom.setAttribute('aGhibliColor0', new THREE.Float32BufferAttribute(col4, 4))
      }

      const uv1Attr = geom.getAttribute('uv1')
      if (uv1Attr) {
        const meta2 = new Float32Array(vertCount * 2)
        for (let v = 0; v < vertCount; v++) {
          meta2[v * 2] = uv1Attr.getX(v)
          meta2[v * 2 + 1] = uv1Attr.itemSize >= 2 ? uv1Attr.getY(v) : 0.0
        }
        geom.setAttribute('aGhibliMeta1', new THREE.Float32BufferAttribute(meta2, 2))
        if (!options?.keepOriginalAttributes) {
          geom.deleteAttribute('uv1')
        }
      } else if (!geom.getAttribute('aGhibliMeta1')) {
        geom.setAttribute('aGhibliMeta1', new THREE.Float32BufferAttribute(new Float32Array(vertCount * 2), 2))
      }
    }

    const prevMats = Array.isArray(node.material) ? node.material : [node.material]
    const firstOrig = prevMats[0]
    for (let i = 0; i < prevMats.length; i++) {
      const m = prevMats[i]
      if (!m) continue
      if (m.userData?.__ghibliPackedHooked && m instanceof THREE.MeshStandardMaterial) {
        continue
      }
      oldMaterials.add(m)
      if (disposeTextures) {
        collectMaterialTextures(m, oldTextures)
      }
    }

    const nextMat = getOrCreateSwappedMaterial(firstOrig)
    node.material = nextMat
    node.castShadow = options?.castShadow ?? true
    node.receiveShadow = options?.receiveShadow ?? true

    const packedColor = geom.getAttribute('aGhibliColor0')
    if (packedColor && vertCount > 0) {
      let hasWind = false
      for (let v = 0; v < vertCount; v++) {
        if (packedColor.getY(v) > 0.001) {
          hasWind = true
          break
        }
      }
      if (hasWind) {
        const dKey = `${nextMat.side}_${nextMat.alphaTest.toFixed(2)}`
        let depthMat = windDepthMatByKey.get(dKey)
        if (!depthMat) {
          depthMat = createGhibliPackedWindDepthMaterial(sharedUniforms, {
            side: nextMat.side,
            alphaTest: nextMat.alphaTest,
          })
          windDepthMatByKey.set(dKey, depthMat)
          if (!firstDepthMaterial) firstDepthMaterial = depthMat
        }
        node.customDepthMaterial = depthMat
      }
    }
  })

  for (const tex of oldTextures) {
    if (tex !== paletteAtlas && tex !== noiseLut) {
      tex.dispose()
    }
  }
  let disposedMaterialCount = 0
  for (const mat of oldMaterials) {
    if (!swappedMaterials.includes(mat as THREE.MeshStandardMaterial)) {
      mat.dispose()
      disposedMaterialCount++
    }
  }

  root.userData.__ghibliSwapped = true
  return {
    swappedMaterials,
    depthMaterial: firstDepthMaterial,
    meshCount,
    disposedMaterialCount,
  }
}
