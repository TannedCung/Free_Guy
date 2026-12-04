import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { DiurnalPresetId } from './contracts'

export type GhibliPostQualityTier = 'fast' | 'balanced' | 'high'

export interface GhibliPostProcessingOptions {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.Camera
  width: number
  height: number
  pixelRatio: number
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
  setSize(width: number, height: number, pixelRatio: number): void
  updateAtmosphere(state: GhibliPostAtmosphereFrame): void
  isComposerActive(): boolean
  render(): void
  dispose(): void
  getCurrentBloomStrength(): number
  getCurrentVignette(): number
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

/**
 * Custom Kazuo Oga / Studio Ghibli linear-HDR filmic color-grading shader pass:
 * - Warm-ivory highlight / cool-cobalt shadow split-toning modulated by `uDayFactor` & `uMistDensity`
 * - Gentle cool-indigo optical vignette (`#1c2b47`, never muddy black)
 * - Subtle 8-bit anti-banding interleaved gradient noise dither (`< 0.006`)
 * Runs before `OutputPass` so ACESFilmic tone mapping + sRGB encoding happen cleanly at the end.
 */
export const GhibliFilmicGradeShader = {
  name: 'GhibliFilmicGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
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
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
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
  const maxSamples = typeof caps.maxSamples === 'number' && Number.isFinite(caps.maxSamples)
    ? caps.maxSamples
    : 4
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

/**
 * Creates the zero-per-frame-GC Studio Ghibli selective HDR Bloom + Kazuo Oga filmic grading
 * post-processing pipeline.
 *
 * Tier gating:
 * - Active ONLY when `!isConstrainedGpu && (tier === 'high' || isCaptureMode)`.
 * - On `fast`, `balanced`, or constrained software GPUs, bypasses `EffectComposer` entirely and
 *   disposes unused HalfFloat render targets cleanly to avoid VRAM leaks.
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

  let composer: EffectComposer | null = null
  let hdrTarget: THREE.WebGLRenderTarget | null = null
  let renderPass: RenderPass | null = null
  let bloomPass: UnrealBloomPass | null = null
  let gradePass: ShaderPass | null = null
  let outputPass: OutputPass | null = null

  let appliedWidth = 0
  let appliedHeight = 0
  let appliedPixelRatio = 0

  let composerActive = false

  const disposeComposerResources = (): void => {
    bloomPass?.dispose()
    gradePass?.dispose()
    outputPass?.dispose()
    renderPass?.dispose()
    composer?.dispose()
    hdrTarget?.dispose()

    bloomPass = null
    gradePass = null
    outputPass = null
    renderPass = null
    composer = null
    hdrTarget = null
    appliedWidth = 0
    appliedHeight = 0
    appliedPixelRatio = 0
  }

  const syncUniformsToPasses = (): void => {
    if (bloomPass) {
      bloomPass.threshold = GHIBLI_BLOOM_THRESHOLD
      bloomPass.radius = GHIBLI_BLOOM_RADIUS
      bloomPass.strength = currentBloomStrength
    }
    if (gradePass) {
      const u = gradePass.uniforms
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

  const syncSizeToComposer = (): void => {
    if (!composer) return
    const dprChanged = appliedPixelRatio !== currentPixelRatio
    const sizeChanged = appliedWidth !== currentWidth || appliedHeight !== currentHeight
    if (!dprChanged && !sizeChanged) return

    if (dprChanged) {
      composer.setPixelRatio(currentPixelRatio)
      appliedPixelRatio = currentPixelRatio
    }
    if (sizeChanged || dprChanged) {
      composer.setSize(currentWidth, currentHeight)
      appliedWidth = currentWidth
      appliedHeight = currentHeight
    }
  }

  const ensureComposer = (): void => {
    if (composer || disposed) return

    const msaaSamples = allowMsaa ? resolveMsaaSamples(renderer) : 0
    hdrTarget = new THREE.WebGLRenderTarget(currentWidth, currentHeight, {
      type: THREE.HalfFloatType,
      samples: msaaSamples,
    })
    hdrTarget.texture.name = 'GhibliPostProcessing.hdr'

    composer = new EffectComposer(renderer, hdrTarget)
    renderPass = new RenderPass(scene, camera)
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(currentWidth, currentHeight),
      currentBloomStrength,
      GHIBLI_BLOOM_RADIUS,
      GHIBLI_BLOOM_THRESHOLD
    )
    gradePass = new ShaderPass(GhibliFilmicGradeShader)
    outputPass = new OutputPass()

    composer.addPass(renderPass)
    composer.addPass(bloomPass)
    composer.addPass(gradePass)
    composer.addPass(outputPass)

    appliedWidth = 0
    appliedHeight = 0
    appliedPixelRatio = 0
    syncSizeToComposer()
    syncUniformsToPasses()
  }

  const refreshActivation = (): void => {
    if (disposed) {
      composerActive = false
      return
    }
    composerActive = shouldUseComposer(activeTier, constrainedGpu, captureMode)
    if (composerActive) {
      ensureComposer()
      syncSizeToComposer()
      syncUniformsToPasses()
    } else if (composer) {
      disposeComposerResources()
    }
  }

  // Initialize activation state (lazily creates composer ONLY when active)
  refreshActivation()

  const setQualityTier = (tier: GhibliPostQualityTier, nextConstrainedGpu?: boolean): void => {
    activeTier = tier
    if (nextConstrainedGpu !== undefined) {
      constrainedGpu = Boolean(nextConstrainedGpu)
    }
    refreshActivation()
  }

  const setSize = (width: number, height: number, pixelRatio: number): void => {
    currentWidth = sanitizeDimension(width)
    currentHeight = sanitizeDimension(height)
    currentPixelRatio = sanitizePixelRatio(pixelRatio)
    if (!disposed && composer) {
      syncSizeToComposer()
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

    if (!disposed && composer) {
      syncUniformsToPasses()
    }
  }

  const isComposerActive = (): boolean => composerActive && !disposed && composer !== null

  const render = (): void => {
    if (disposed) return
    if (composerActive && composer) {
      composer.render()
      return
    }
    renderer.render(scene, camera)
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
  }
}
