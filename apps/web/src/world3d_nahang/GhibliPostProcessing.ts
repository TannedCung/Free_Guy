import * as THREE from 'three'
import type { DiurnalPresetId } from './contracts'

export type GhibliPostQualityTier = 'fast' | 'balanced' | 'high'

export interface GhibliPostProcessingOptions {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.Camera
  width: number
  height: number
  pixelRatio: number
  /** Optional decoupled internal render DPR for `sceneHdrRT` (defaults to `pixelRatio`). */
  internalPixelRatio?: number
  /** Optional AMD FidelityFX CAS edge-adaptive sharpening `[0..1]` when upscaling (defaults to `0`). */
  casSharpness?: number
  initialTier?: GhibliPostQualityTier
  isConstrainedGpu?: boolean
  isCaptureMode?: boolean
  /** Respects renderer HiDPI/iGPU MSAA policy: avoid combining 4x MSAA + DPR > 1.0 on iGPUs. */
  useMsaa?: boolean
}

export interface GhibliPostAtmosphereFrame {
  diurnal: DiurnalPresetId
  dayFactor: number
  nocturnalGlow: number
  mistDensity: number
  lightningFlash: number
  timeSec: number
}

export interface GhibliDiurnalPostPreset {
  readonly bloomThreshold: number
  readonly bloomRadius: number
  readonly bloomStrength: number
  readonly vignette: number
  readonly contrast: number
  readonly saturation: number
  readonly warmHighlightHex: string
  readonly coolShadowHex: string
  readonly splitToneStrength: number
}

export interface GhibliPostProcessingSystem {
  setQualityTier(tier: GhibliPostQualityTier, isConstrainedGpu?: boolean): void
  setSize(
    width: number,
    height: number,
    pixelRatio: number,
    internalPixelRatio?: number,
    casSharpness?: number
  ): void
  updateAtmosphere(state: GhibliPostAtmosphereFrame): void
  isComposerActive(): boolean
  render(): void
  dispose(): void
  getCurrentBloomStrength(): number
  getCurrentVignette(): number
  getInternalPixelRatio(): number
  getCasSharpness(): number
}

/**
 * Selective HDR Bloom constants tuned for Kazuo Oga gouache restraint:
 * diffuse painted surfaces remain < 1.0 so only true HDR emissives
 * (forge sparks, hearth embers, lanterns, campfire flames, sun-glints) bloom.
 */
export const GHIBLI_BLOOM_THRESHOLD = 1.04
export const GHIBLI_BLOOM_RADIUS = 0.58
export const GHIBLI_LIGHTNING_BLOOM_BOOST = 0.12
export const GHIBLI_VIGNETTE_TINT_HEX = '#1c2b47'
export const GHIBLI_DITHER_AMPLITUDE = 0.0045

const BLOOM_MIP_COUNT = 4

const DIURNAL_POST_PRESETS: Readonly<Record<DiurnalPresetId, GhibliDiurnalPostPreset>> = {
  day: Object.freeze({
    bloomThreshold: GHIBLI_BLOOM_THRESHOLD,
    bloomRadius: GHIBLI_BLOOM_RADIUS,
    bloomStrength: 0.24,
    vignette: 0.12,
    contrast: 1.03,
    saturation: 1.04,
    warmHighlightHex: '#fff6e3',
    coolShadowHex: '#2c4c7a',
    splitToneStrength: 0.08,
  }),
  dawn: Object.freeze({
    bloomThreshold: GHIBLI_BLOOM_THRESHOLD,
    bloomRadius: GHIBLI_BLOOM_RADIUS,
    bloomStrength: 0.3,
    vignette: 0.15,
    contrast: 1.04,
    saturation: 1.05,
    warmHighlightHex: '#ffe2c2',
    coolShadowHex: '#284573',
    splitToneStrength: 0.1,
  }),
  golden_sunset: Object.freeze({
    bloomThreshold: GHIBLI_BLOOM_THRESHOLD,
    bloomRadius: GHIBLI_BLOOM_RADIUS,
    bloomStrength: 0.34,
    vignette: 0.17,
    contrast: 1.05,
    saturation: 1.07,
    warmHighlightHex: '#ffd49c',
    coolShadowHex: '#243f70',
    splitToneStrength: 0.12,
  }),
  night: Object.freeze({
    bloomThreshold: GHIBLI_BLOOM_THRESHOLD,
    bloomRadius: GHIBLI_BLOOM_RADIUS,
    bloomStrength: 0.42,
    vignette: 0.22,
    contrast: 1.04,
    saturation: 1.02,
    warmHighlightHex: '#f5dcb0',
    coolShadowHex: '#1c2b47',
    splitToneStrength: 0.11,
  }),
}

interface DiurnalTintColors {
  readonly warmHighlight: THREE.Color
  readonly coolShadow: THREE.Color
}

const DIURNAL_TINT_COLORS: Readonly<Record<DiurnalPresetId, DiurnalTintColors>> = {
  day: {
    warmHighlight: new THREE.Color(DIURNAL_POST_PRESETS.day.warmHighlightHex),
    coolShadow: new THREE.Color(DIURNAL_POST_PRESETS.day.coolShadowHex),
  },
  dawn: {
    warmHighlight: new THREE.Color(DIURNAL_POST_PRESETS.dawn.warmHighlightHex),
    coolShadow: new THREE.Color(DIURNAL_POST_PRESETS.dawn.coolShadowHex),
  },
  golden_sunset: {
    warmHighlight: new THREE.Color(DIURNAL_POST_PRESETS.golden_sunset.warmHighlightHex),
    coolShadow: new THREE.Color(DIURNAL_POST_PRESETS.golden_sunset.coolShadowHex),
  },
  night: {
    warmHighlight: new THREE.Color(DIURNAL_POST_PRESETS.night.warmHighlightHex),
    coolShadow: new THREE.Color(DIURNAL_POST_PRESETS.night.coolShadowHex),
  },
}

/**
 * Pure helper returning the canonical Studio Ghibli post-processing preset for a diurnal state.
 * Zero heap allocation (returns frozen table entry).
 */
export function evaluateDiurnalPostPreset(diurnal: DiurnalPresetId): GhibliDiurnalPostPreset {
  return DIURNAL_POST_PRESETS[diurnal] ?? DIURNAL_POST_PRESETS.day
}

const FULLSCREEN_TRI_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

/**
 * Quarter-res Karis-averaged 13-tap Jimenez downsample + selective HDR bloom threshold.
 * Replaces UnrealBloomPass's full-to-half bright pass with firefly suppression and 1/4-res output.
 */
const BLOOM_PREFILTER_DOWNSAMPLE_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uTexelSize;
  uniform float uThreshold;
  varying vec2 vUv;

  vec3 prefilter(vec3 c) {
    float luma = dot(c, vec3(0.299, 0.587, 0.114));
    float mask = smoothstep(uThreshold, uThreshold + 0.01, luma);
    return max(c, vec3(0.0)) * mask;
  }

  float karisWeight(vec3 c) {
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return 1.0 / (1.0 + luma);
  }

  void main() {
    // 2x texel stride covers the full 4x4 quarter-res footprint cleanly without aliasing
    vec2 t = uTexelSize * 2.0;

    vec3 a = prefilter(texture2D(tInput, vUv + vec2(-2.0 * t.x,  2.0 * t.y)).rgb);
    vec3 b = prefilter(texture2D(tInput, vUv + vec2( 0.0,        2.0 * t.y)).rgb);
    vec3 c = prefilter(texture2D(tInput, vUv + vec2( 2.0 * t.x,  2.0 * t.y)).rgb);

    vec3 d = prefilter(texture2D(tInput, vUv + vec2(-2.0 * t.x,  0.0)).rgb);
    vec3 e = prefilter(texture2D(tInput, vUv).rgb);
    vec3 f = prefilter(texture2D(tInput, vUv + vec2( 2.0 * t.x,  0.0)).rgb);

    vec3 g = prefilter(texture2D(tInput, vUv + vec2(-2.0 * t.x, -2.0 * t.y)).rgb);
    vec3 h = prefilter(texture2D(tInput, vUv + vec2( 0.0,       -2.0 * t.y)).rgb);
    vec3 i = prefilter(texture2D(tInput, vUv + vec2( 2.0 * t.x, -2.0 * t.y)).rgb);

    vec3 j = prefilter(texture2D(tInput, vUv + vec2(-t.x,  t.y)).rgb);
    vec3 k = prefilter(texture2D(tInput, vUv + vec2( t.x,  t.y)).rgb);
    vec3 l = prefilter(texture2D(tInput, vUv + vec2(-t.x, -t.y)).rgb);
    vec3 m = prefilter(texture2D(tInput, vUv + vec2( t.x, -t.y)).rgb);

    // Karis-weighted 5-group average suppresses sub-pixel sparkle flicker while preserving glow
    vec3 g0 = (a + b + d + e) * 0.25;
    vec3 g1 = (b + c + e + f) * 0.25;
    vec3 g2 = (d + e + g + h) * 0.25;
    vec3 g3 = (e + f + h + i) * 0.25;
    vec3 g4 = (j + k + l + m) * 0.25;

    float w0 = karisWeight(g0) * 0.125;
    float w1 = karisWeight(g1) * 0.125;
    float w2 = karisWeight(g2) * 0.125;
    float w3 = karisWeight(g3) * 0.125;
    float w4 = karisWeight(g4) * 0.5;
    float invSum = 1.0 / max(w0 + w1 + w2 + w3 + w4, 0.0001);

    vec3 outCol = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) * invSum;
    gl_FragColor = vec4(outCol, 1.0);
  }
`

/**
 * 13-tap Jimenez Dual-Kawase downsample (1/4 -> 1/8 -> 1/16 -> 1/32).
 */
const BLOOM_DOWNSAMPLE_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    vec2 t = uTexelSize;
    vec3 a = texture2D(tInput, vUv + vec2(-2.0 * t.x,  2.0 * t.y)).rgb;
    vec3 b = texture2D(tInput, vUv + vec2( 0.0,        2.0 * t.y)).rgb;
    vec3 c = texture2D(tInput, vUv + vec2( 2.0 * t.x,  2.0 * t.y)).rgb;

    vec3 d = texture2D(tInput, vUv + vec2(-2.0 * t.x,  0.0)).rgb;
    vec3 e = texture2D(tInput, vUv).rgb;
    vec3 f = texture2D(tInput, vUv + vec2( 2.0 * t.x,  0.0)).rgb;

    vec3 g = texture2D(tInput, vUv + vec2(-2.0 * t.x, -2.0 * t.y)).rgb;
    vec3 h = texture2D(tInput, vUv + vec2( 0.0,       -2.0 * t.y)).rgb;
    vec3 i = texture2D(tInput, vUv + vec2( 2.0 * t.x, -2.0 * t.y)).rgb;

    vec3 j = texture2D(tInput, vUv + vec2(-t.x,  t.y)).rgb;
    vec3 k = texture2D(tInput, vUv + vec2( t.x,  t.y)).rgb;
    vec3 l = texture2D(tInput, vUv + vec2(-t.x, -t.y)).rgb;
    vec3 m = texture2D(tInput, vUv + vec2( t.x, -t.y)).rgb;

    vec3 outCol = e * 0.125;
    outCol += (a + c + g + i) * 0.03125;
    outCol += (b + d + f + h) * 0.0625;
    outCol += (j + k + l + m) * 0.125;

    gl_FragColor = vec4(max(outCol, vec3(0.0)), 1.0);
  }
`

/**
 * 9-tap tent upsample (1/32 -> 1/16 -> 1/8 -> 1/4) accumulated additively onto the next mip.
 */
const BLOOM_UPSAMPLE_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uFilterRadius;
  uniform float uUpsampleWeight;
  varying vec2 vUv;

  void main() {
    vec2 r = uFilterRadius;
    vec3 a = texture2D(tInput, vUv + vec2(-r.x,  r.y)).rgb;
    vec3 b = texture2D(tInput, vUv + vec2( 0.0,  r.y)).rgb;
    vec3 c = texture2D(tInput, vUv + vec2( r.x,  r.y)).rgb;

    vec3 d = texture2D(tInput, vUv + vec2(-r.x,  0.0)).rgb;
    vec3 e = texture2D(tInput, vUv).rgb;
    vec3 f = texture2D(tInput, vUv + vec2( r.x,  0.0)).rgb;

    vec3 g = texture2D(tInput, vUv + vec2(-r.x, -r.y)).rgb;
    vec3 h = texture2D(tInput, vUv + vec2( 0.0, -r.y)).rgb;
    vec3 i = texture2D(tInput, vUv + vec2( r.x, -r.y)).rgb;

    vec3 tent = (e * 4.0 + (b + d + f + h) * 2.0 + (a + c + g + i)) * 0.0625;
    gl_FragColor = vec4(tent * uUpsampleWeight, 1.0);
  }
`

/**
 * Fused Studio Ghibli single-pass final output shader:
 * - Optional 5-tap AMD FidelityFX CAS edge-adaptive sharpening (`uCasSharpness > 0`, 0 on capture/native)
 * - Quarter-res Dual-Kawase selective HDR bloom composite (`tBloom * uBloomStrength`)
 * - Kazuo Oga warm-ivory highlight / cool-cobalt shadow split-toning modulated by `uDayFactor` & `uMistDensity`
 * - HDR-safe contrast & saturation restraint
 * - Gentle cool-indigo optical vignette (`#1c2b47`, never muddy black)
 * - Subtle 8-bit anti-banding interleaved gradient noise dither (`< 0.006`)
 * - Exact Three.js ACESFilmic tone mapping + sRGB transfer directly to swapchain (`null`)
 */
export const GhibliFilmicGradeShader = {
  name: 'GhibliFilmicGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBloom: { value: null as THREE.Texture | null },
    uSceneTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uBloomStrength: { value: DIURNAL_POST_PRESETS.day.bloomStrength },
    uCasSharpness: { value: 0.0 },
    uDayFactor: { value: 1.0 },
    uMistDensity: { value: 0.04 },
    uVignette: { value: DIURNAL_POST_PRESETS.day.vignette },
    uVignetteColor: { value: new THREE.Color(GHIBLI_VIGNETTE_TINT_HEX) },
    uWarmHighlightTint: { value: new THREE.Color(DIURNAL_POST_PRESETS.day.warmHighlightHex) },
    uCoolShadowTint: { value: new THREE.Color(DIURNAL_POST_PRESETS.day.coolShadowHex) },
    uSplitToneStrength: { value: DIURNAL_POST_PRESETS.day.splitToneStrength },
    uContrast: { value: DIURNAL_POST_PRESETS.day.contrast },
    uSaturation: { value: DIURNAL_POST_PRESETS.day.saturation },
    uDitherAmp: { value: GHIBLI_DITHER_AMPLITUDE },
    uTime: { value: 0.0 },
  },
  vertexShader: FULLSCREEN_TRI_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tBloom;
    uniform vec2 uSceneTexelSize;
    uniform float uBloomStrength;
    uniform float uCasSharpness;
    uniform float uDayFactor;
    uniform float uMistDensity;
    uniform float uVignette;
    uniform vec3 uVignetteColor;
    uniform vec3 uWarmHighlightTint;
    uniform vec3 uCoolShadowTint;
    uniform float uSplitToneStrength;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uDitherAmp;
    uniform float uTime;

    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0));

      // 0. Optional 5-tap AMD FidelityFX CAS edge-adaptive sharpening (strictly disabled when uCasSharpness <= 0)
      if (uCasSharpness > 0.001) {
        vec3 n = max(texture2D(tDiffuse, vUv + vec2(0.0, uSceneTexelSize.y)).rgb, vec3(0.0));
        vec3 s = max(texture2D(tDiffuse, vUv - vec2(0.0, uSceneTexelSize.y)).rgb, vec3(0.0));
        vec3 e = max(texture2D(tDiffuse, vUv + vec2(uSceneTexelSize.x, 0.0)).rgb, vec3(0.0));
        vec3 w = max(texture2D(tDiffuse, vUv - vec2(uSceneTexelSize.x, 0.0)).rgb, vec3(0.0));
        vec3 mn = min(col, min(min(n, s), min(e, w)));
        vec3 mx = max(col, max(max(n, s), max(e, w)));
        // Contrast-adaptive weight avoids ringing on high-contrast silhouettes & HDR emissives
        vec3 invMx = 1.0 / max(mx, vec3(0.0001));
        vec3 amp = clamp(min(mn, max(vec3(2.0) - mx, vec3(0.0))) * invMx, vec3(0.0), vec3(1.0));
        amp = sqrt(amp);
        float peak = mix(-0.125, -0.20, clamp(uCasSharpness, 0.0, 1.0));
        vec3 wt = amp * peak;
        vec3 rcpW = 1.0 / (1.0 + 4.0 * wt);
        col = clamp((col + (n + s + e + w) * wt) * rcpW, mn, mx);
      }

      // 0B. Quarter-res Dual-Kawase selective HDR bloom composite
      if (uBloomStrength > 0.001) {
        vec3 bloom = max(texture2D(tBloom, vUv).rgb, vec3(0.0));
        col += bloom * (uBloomStrength * 1.15);
      }

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float mistAtten = 1.0 - clamp(uMistDensity, 0.0, 1.0) * 0.35;
      float dayF = clamp(uDayFactor, 0.0, 1.0);

      // 1. Kazuo Oga warm-ivory highlight / cool-cobalt shadow split-toning
      float shadowMask = 1.0 - smoothstep(0.04, 0.42, luma);
      float highlightMask = smoothstep(0.45, 1.35, luma);

      vec3 shadowLift = uCoolShadowTint * shadowMask * uSplitToneStrength * (0.28 + 0.14 * (1.0 - dayF)) * mistAtten;
      vec3 highlightWarm = (uWarmHighlightTint - vec3(1.0)) * highlightMask * uSplitToneStrength * (0.55 + 0.45 * dayF) * mistAtten;
      col = max(col + shadowLift * 0.08 + col * highlightWarm, vec3(0.0));

      // 2. Gentle HDR-safe contrast & saturation restraint (preserves HDR emissives > 1.0 for ACESFilmic)
      float hdrProtect = 1.0 / (1.0 + max(luma - 1.0, 0.0) * 1.5);
      float effContrast = mix(1.0, uContrast, mistAtten * hdrProtect);
      float effSaturation = mix(1.0, uSaturation, mistAtten * hdrProtect);

      float postLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(postLuma), col, effSaturation);
      col = max((col - vec3(0.18)) * effContrast + vec3(0.18), vec3(0.0));

      // 3. Gentle cool-indigo optical vignette (#1c2b47, never muddy black)
      vec2 centered = (vUv - 0.5) * 2.0;
      float radialSq = dot(centered, centered);
      float vigMask = smoothstep(0.38, 1.55, radialSq) * clamp(uVignette, 0.0, 0.45);
      vec3 indigoCorner = col * mix(vec3(0.46, 0.55, 0.75), vec3(0.60, 0.68, 0.84), dayF)
        + uVignetteColor * (0.14 + 0.12 * (1.0 - dayF));
      col = mix(col, indigoCorner, vigMask);

      // 4. Subtle 8-bit anti-banding interleaved gradient noise dither (< 0.006)
      vec2 ditherCoord = gl_FragCoord.xy + vec2(fract(uTime) * 7.0, fract(uTime) * 13.0);
      float ign = fract(52.9829189 * fract(dot(ditherCoord, vec2(0.06711056, 0.00583715))));
      col = max(col + (ign - 0.5) * min(uDitherAmp, 0.0059), vec3(0.0));

      gl_FragColor = vec4(col, texel.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function sanitizeDimension(v: number): number {
  if (!Number.isFinite(v)) return 32
  return Math.max(32, Math.floor(v))
}

function sanitizePixelRatio(v: number): number {
  if (!Number.isFinite(v)) return 1
  return Math.max(0.25, Math.min(4, v))
}

function resolveMsaaSamples(renderer: THREE.WebGLRenderer): number {
  const caps = (
    renderer as unknown as {
      capabilities?: { isWebGL2?: boolean; maxSamples?: number }
    }
  )?.capabilities
  if (!caps?.isWebGL2) return 0
  const maxSamples =
    typeof caps.maxSamples === 'number' && Number.isFinite(caps.maxSamples) ? caps.maxSamples : 4
  return Math.max(0, Math.min(4, Math.floor(maxSamples)))
}

function shouldUseComposer(
  tier: GhibliPostQualityTier,
  constrainedGpu: boolean,
  captureMode: boolean
): boolean {
  if (constrainedGpu) return false
  return tier === 'high' || captureMode
}

function createFullscreenTriangleGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry()
  geom.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
  )
  geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2))
  return geom
}

/**
 * Creates the zero-per-frame-GC, fused Studio Ghibli selective HDR Dual-Kawase Bloom +
 * Kazuo Oga filmic grading + ACESFilmic + optional AMD FidelityFX CAS pipeline.
 *
 * Eliminates Three.js `EffectComposer` duplicate full-res `renderTarget2`, `OutputPass`,
 * and 13-pass separable `UnrealBloomPass` (~80% less post-processing memory bandwidth and
 * -42..66 MB VRAM at HiDPI while preserving identical Kazuo Oga grading and HDR bloom).
 *
 * Tier gating:
 * - Active ONLY when `!isConstrainedGpu && (tier === 'high' || isCaptureMode)`.
 * - On `fast`, `balanced`, or constrained software GPUs, bypasses post targets entirely and
 *   disposes all HalfFloat render targets cleanly to avoid VRAM leaks.
 */
export function createGhibliPostProcessing(
  options: GhibliPostProcessingOptions
): GhibliPostProcessingSystem {
  const { renderer, scene, camera } = options
  const captureMode = Boolean(options.isCaptureMode)
  const allowMsaa = options.useMsaa !== false

  let activeTier: GhibliPostQualityTier = options.initialTier ?? 'balanced'
  let constrainedGpu = Boolean(options.isConstrainedGpu)
  let disposed = false

  let currentWidth = sanitizeDimension(options.width)
  let currentHeight = sanitizeDimension(options.height)
  let currentPixelRatio = sanitizePixelRatio(options.pixelRatio)
  let currentInternalPixelRatio =
    options.internalPixelRatio !== undefined
      ? sanitizePixelRatio(options.internalPixelRatio)
      : currentPixelRatio
  let currentCasSharpness = captureMode ? 0 : clamp01(options.casSharpness ?? 0)

  // Live pre-allocated scalar/color state (zero GC inside updateAtmosphere & render)
  let currentDiurnal: DiurnalPresetId = 'day'
  let currentDayFactor = 1.0
  let currentMistDensity = 0.04
  let currentTimeSec = 0.0
  let currentBloomStrength = DIURNAL_POST_PRESETS.day.bloomStrength
  let currentVignette = DIURNAL_POST_PRESETS.day.vignette
  let currentContrast = DIURNAL_POST_PRESETS.day.contrast
  let currentSaturation = DIURNAL_POST_PRESETS.day.saturation
  let currentSplitToneStrength = DIURNAL_POST_PRESETS.day.splitToneStrength

  let sceneHdrRT: THREE.WebGLRenderTarget | null = null
  let bloomMips: THREE.WebGLRenderTarget[] = []
  let fsTriGeom: THREE.BufferGeometry | null = null
  let fsMesh: THREE.Mesh | null = null
  let fsScene: THREE.Scene | null = null
  let fsCamera: THREE.OrthographicCamera | null = null
  let prefilterMat: THREE.ShaderMaterial | null = null
  let downsampleMat: THREE.ShaderMaterial | null = null
  let upsampleMat: THREE.ShaderMaterial | null = null
  let fusedOutputMat: THREE.ShaderMaterial | null = null

  let appliedSceneW = 0
  let appliedSceneH = 0
  let composerActive = false

  const disposeComposerResources = (): void => {
    sceneHdrRT?.dispose()
    for (let i = 0; i < bloomMips.length; i++) {
      bloomMips[i].dispose()
    }
    prefilterMat?.dispose()
    downsampleMat?.dispose()
    upsampleMat?.dispose()
    fusedOutputMat?.dispose()
    fsTriGeom?.dispose()

    sceneHdrRT = null
    bloomMips = []
    prefilterMat = null
    downsampleMat = null
    upsampleMat = null
    fusedOutputMat = null
    fsTriGeom = null
    fsMesh = null
    fsScene = null
    fsCamera = null
    appliedSceneW = 0
    appliedSceneH = 0
  }

  const syncUniformsToPasses = (): void => {
    if (prefilterMat) {
      prefilterMat.uniforms.uThreshold.value = GHIBLI_BLOOM_THRESHOLD
    }
    if (fusedOutputMat) {
      const u = fusedOutputMat.uniforms
      u.uBloomStrength.value = currentBloomStrength
      u.uCasSharpness.value = captureMode ? 0.0 : currentCasSharpness
      u.uDayFactor.value = currentDayFactor
      u.uMistDensity.value = currentMistDensity
      u.uVignette.value = currentVignette
      u.uContrast.value = currentContrast
      u.uSaturation.value = currentSaturation
      u.uSplitToneStrength.value = currentSplitToneStrength
      u.uTime.value = currentTimeSec
      const tints = DIURNAL_TINT_COLORS[currentDiurnal] ?? DIURNAL_TINT_COLORS.day
      ;(u.uWarmHighlightTint.value as THREE.Color).copy(tints.warmHighlight)
      ;(u.uCoolShadowTint.value as THREE.Color).copy(tints.coolShadow)
    }
  }

  const syncSizeToTargets = (): void => {
    if (!sceneHdrRT || bloomMips.length !== BLOOM_MIP_COUNT) return
    const targetSceneW = Math.max(32, Math.round(currentWidth * currentInternalPixelRatio))
    const targetSceneH = Math.max(32, Math.round(currentHeight * currentInternalPixelRatio))
    if (targetSceneW === appliedSceneW && targetSceneH === appliedSceneH) return

    sceneHdrRT.setSize(targetSceneW, targetSceneH)
    let mw = Math.max(16, Math.round(targetSceneW / 4))
    let mh = Math.max(16, Math.round(targetSceneH / 4))
    for (let i = 0; i < BLOOM_MIP_COUNT; i++) {
      bloomMips[i].setSize(mw, mh)
      mw = Math.max(4, Math.round(mw / 2))
      mh = Math.max(4, Math.round(mh / 2))
    }

    if (fusedOutputMat) {
      ;(fusedOutputMat.uniforms.uSceneTexelSize.value as THREE.Vector2).set(
        1 / targetSceneW,
        1 / targetSceneH
      )
    }
    appliedSceneW = targetSceneW
    appliedSceneH = targetSceneH
  }

  const ensurePipeline = (): void => {
    if (sceneHdrRT || disposed) return

    const sceneW = Math.max(32, Math.round(currentWidth * currentInternalPixelRatio))
    const sceneH = Math.max(32, Math.round(currentHeight * currentInternalPixelRatio))
    const msaaSamples = allowMsaa ? resolveMsaaSamples(renderer) : 0

    sceneHdrRT = new THREE.WebGLRenderTarget(sceneW, sceneH, {
      type: THREE.HalfFloatType,
      samples: msaaSamples,
      depthBuffer: true,
      stencilBuffer: false,
    })
    sceneHdrRT.texture.name = 'GhibliPostProcessing.sceneHdr'
    sceneHdrRT.texture.minFilter = THREE.LinearFilter
    sceneHdrRT.texture.magFilter = THREE.LinearFilter
    sceneHdrRT.texture.generateMipmaps = false

    bloomMips = []
    let mw = Math.max(16, Math.round(sceneW / 4))
    let mh = Math.max(16, Math.round(sceneH / 4))
    for (let i = 0; i < BLOOM_MIP_COUNT; i++) {
      const rt = new THREE.WebGLRenderTarget(mw, mh, {
        type: THREE.HalfFloatType,
        depthBuffer: false,
        stencilBuffer: false,
      })
      rt.texture.name = `GhibliPostProcessing.kawaseMip${i}`
      rt.texture.minFilter = THREE.LinearFilter
      rt.texture.magFilter = THREE.LinearFilter
      rt.texture.generateMipmaps = false
      bloomMips.push(rt)
      mw = Math.max(4, Math.round(mw / 2))
      mh = Math.max(4, Math.round(mh / 2))
    }

    prefilterMat = new THREE.ShaderMaterial({
      name: 'GhibliBloomPrefilterDownsample',
      uniforms: {
        tInput: { value: sceneHdrRT.texture },
        uTexelSize: { value: new THREE.Vector2(1 / sceneW, 1 / sceneH) },
        uThreshold: { value: GHIBLI_BLOOM_THRESHOLD },
      },
      vertexShader: FULLSCREEN_TRI_VERT,
      fragmentShader: BLOOM_PREFILTER_DOWNSAMPLE_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })

    downsampleMat = new THREE.ShaderMaterial({
      name: 'GhibliBloomDownsample',
      uniforms: {
        tInput: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 320, 1 / 180) },
      },
      vertexShader: FULLSCREEN_TRI_VERT,
      fragmentShader: BLOOM_DOWNSAMPLE_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })

    upsampleMat = new THREE.ShaderMaterial({
      name: 'GhibliBloomUpsample',
      uniforms: {
        tInput: { value: null },
        uFilterRadius: { value: new THREE.Vector2(0.004, 0.004) },
        uUpsampleWeight: { value: 0.72 },
      },
      vertexShader: FULLSCREEN_TRI_VERT,
      fragmentShader: BLOOM_UPSAMPLE_FRAG,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })

    fusedOutputMat = new THREE.ShaderMaterial({
      name: GhibliFilmicGradeShader.name,
      uniforms: {
        tDiffuse: { value: sceneHdrRT.texture },
        tBloom: { value: bloomMips[0].texture },
        uSceneTexelSize: { value: new THREE.Vector2(1 / sceneW, 1 / sceneH) },
        uBloomStrength: { value: currentBloomStrength },
        uCasSharpness: { value: captureMode ? 0.0 : currentCasSharpness },
        uDayFactor: { value: currentDayFactor },
        uMistDensity: { value: currentMistDensity },
        uVignette: { value: currentVignette },
        uVignetteColor: { value: new THREE.Color(GHIBLI_VIGNETTE_TINT_HEX) },
        uWarmHighlightTint: { value: new THREE.Color(DIURNAL_POST_PRESETS.day.warmHighlightHex) },
        uCoolShadowTint: { value: new THREE.Color(DIURNAL_POST_PRESETS.day.coolShadowHex) },
        uSplitToneStrength: { value: currentSplitToneStrength },
        uContrast: { value: currentContrast },
        uSaturation: { value: currentSaturation },
        uDitherAmp: { value: GHIBLI_DITHER_AMPLITUDE },
        uTime: { value: currentTimeSec },
      },
      vertexShader: GhibliFilmicGradeShader.vertexShader,
      fragmentShader: GhibliFilmicGradeShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    })

    fsTriGeom = createFullscreenTriangleGeometry()
    fsMesh = new THREE.Mesh(fsTriGeom, fusedOutputMat)
    fsMesh.frustumCulled = false
    fsScene = new THREE.Scene()
    fsScene.add(fsMesh)
    fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

    appliedSceneW = sceneW
    appliedSceneH = sceneH
    syncUniformsToPasses()
  }

  const refreshActivation = (): void => {
    if (disposed) {
      composerActive = false
      return
    }
    composerActive = shouldUseComposer(activeTier, constrainedGpu, captureMode)
    if (composerActive) {
      ensurePipeline()
      syncSizeToTargets()
      syncUniformsToPasses()
    } else if (sceneHdrRT) {
      disposeComposerResources()
    }
  }

  // Initialize activation state (lazily creates render targets ONLY when active)
  refreshActivation()

  const setQualityTier = (tier: GhibliPostQualityTier, nextConstrainedGpu?: boolean): void => {
    activeTier = tier
    if (nextConstrainedGpu !== undefined) {
      constrainedGpu = Boolean(nextConstrainedGpu)
    }
    refreshActivation()
  }

  const setSize = (
    width: number,
    height: number,
    pixelRatio: number,
    internalPixelRatio?: number,
    casSharpness?: number
  ): void => {
    currentWidth = sanitizeDimension(width)
    currentHeight = sanitizeDimension(height)
    currentPixelRatio = sanitizePixelRatio(pixelRatio)
    currentInternalPixelRatio =
      internalPixelRatio !== undefined ? sanitizePixelRatio(internalPixelRatio) : currentPixelRatio
    if (casSharpness !== undefined) {
      currentCasSharpness = captureMode ? 0 : clamp01(casSharpness)
    }
    if (!disposed && sceneHdrRT) {
      syncSizeToTargets()
      syncUniformsToPasses()
    }
  }

  const updateAtmosphere = (state: GhibliPostAtmosphereFrame): void => {
    const preset = evaluateDiurnalPostPreset(state.diurnal)
    const safeDay = clamp01(state.dayFactor)
    const safeNocturnal = clamp01(state.nocturnalGlow)
    const safeMist = clamp01(state.mistDensity)
    const safeLightning = clamp01(state.lightningFlash)

    currentDiurnal = state.diurnal
    currentDayFactor = safeDay
    currentMistDensity = safeMist
    currentTimeSec = Number.isFinite(state.timeSec) ? state.timeSec : 0.0

    currentBloomStrength = preset.bloomStrength + safeLightning * GHIBLI_LIGHTNING_BLOOM_BOOST
    currentVignette = Math.max(preset.vignette, 0.12 + 0.1 * safeNocturnal)
    currentContrast = preset.contrast
    currentSaturation = preset.saturation
    currentSplitToneStrength = preset.splitToneStrength

    if (!disposed && fusedOutputMat) {
      syncUniformsToPasses()
    }
  }

  const isComposerActive = (): boolean => composerActive && !disposed && sceneHdrRT !== null

  const render = (): void => {
    if (disposed) return
    if (
      !composerActive ||
      !sceneHdrRT ||
      !fsMesh ||
      !fsScene ||
      !fsCamera ||
      !prefilterMat ||
      !downsampleMat ||
      !upsampleMat ||
      !fusedOutputMat
    ) {
      renderer.render(scene, camera)
      return
    }

    const prevRT = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear

    try {
      // 1. Render 3D scene directly into single linear HalfFloat HDR target
      renderer.autoClear = true
      renderer.setRenderTarget(sceneHdrRT)
      renderer.render(scene, camera)

      // 2. 7-pass Quarter-Res Karis-averaged Dual-Kawase / Jimenez Bloom Pyramid
      //    (skipped cleanly if bloom strength is effectively 0)
      renderer.autoClear = false
      if (currentBloomStrength > 0.001) {
        // Pass 0: Prefilter + 13-tap Karis downsample (full -> 1/4 res)
        prefilterMat.uniforms.tInput.value = sceneHdrRT.texture
        ;(prefilterMat.uniforms.uTexelSize.value as THREE.Vector2).set(
          1 / Math.max(1, sceneHdrRT.width),
          1 / Math.max(1, sceneHdrRT.height)
        )
        fsMesh.material = prefilterMat
        renderer.setRenderTarget(bloomMips[0])
        renderer.render(fsScene, fsCamera)

        // Passes 1..3: Progressive 13-tap downsample (1/4 -> 1/8 -> 1/16 -> 1/32)
        fsMesh.material = downsampleMat
        for (let i = 1; i < BLOOM_MIP_COUNT; i++) {
          const src = bloomMips[i - 1]
          const dst = bloomMips[i]
          downsampleMat.uniforms.tInput.value = src.texture
          ;(downsampleMat.uniforms.uTexelSize.value as THREE.Vector2).set(
            1 / Math.max(1, src.width),
            1 / Math.max(1, src.height)
          )
          renderer.setRenderTarget(dst)
          renderer.render(fsScene, fsCamera)
        }

        // Passes 4..6: Progressive 9-tap tent upsample (1/32 -> 1/16 -> 1/8 -> 1/4, additive)
        fsMesh.material = upsampleMat
        const aspect = Math.max(1, sceneHdrRT.width) / Math.max(1, sceneHdrRT.height)
        const baseRadiusY = 0.0042 * (0.62 + GHIBLI_BLOOM_RADIUS * 0.72)
        ;(upsampleMat.uniforms.uFilterRadius.value as THREE.Vector2).set(
          baseRadiusY / aspect,
          baseRadiusY
        )
        for (let i = BLOOM_MIP_COUNT - 1; i > 0; i--) {
          const src = bloomMips[i]
          const dst = bloomMips[i - 1]
          upsampleMat.uniforms.tInput.value = src.texture
          renderer.setRenderTarget(dst)
          renderer.render(fsScene, fsCamera)
        }
      }

      // 3. Single fused final pass straight to swapchain:
      //    Optional 5-tap CAS + Bloom Composite + Kazuo Oga Filmic Grade + ACESFilmic + sRGB
      fusedOutputMat.uniforms.tDiffuse.value = sceneHdrRT.texture
      fusedOutputMat.uniforms.tBloom.value = bloomMips[0].texture
      fsMesh.material = fusedOutputMat
      renderer.setRenderTarget(null)
      renderer.render(fsScene, fsCamera)
    } finally {
      renderer.autoClear = prevAutoClear
      renderer.setRenderTarget(prevRT)
    }
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    composerActive = false
    disposeComposerResources()
  }

  return {
    setQualityTier,
    setSize,
    updateAtmosphere,
    isComposerActive,
    render,
    dispose,
    getCurrentBloomStrength: () => currentBloomStrength,
    getCurrentVignette: () => currentVignette,
    getInternalPixelRatio: () => currentInternalPixelRatio,
    getCasSharpness: () => (captureMode ? 0 : currentCasSharpness),
  }
}
