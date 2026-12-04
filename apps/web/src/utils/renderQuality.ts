export type RenderQualityTier = 'fast' | 'balanced' | 'high'
export type RenderQualitySetting = 'auto' | RenderQualityTier

export const RENDER_QUALITY_STORAGE_KEY = 'freeguy:render-quality'

export const AUTO_DOWNGRADE_HIGH_TO_BALANCED_FPS = 38
export const AUTO_ADAPTIVE_BALANCED_SUBSCALE_FPS = 38
export const AUTO_DOWNGRADE_BALANCED_TO_FAST_FPS = 32

export type AutoQualityStepDownAction =
  | 'none'
  | 'downgrade_balanced'
  | 'subscale_balanced'
  | 'downgrade_fast'

export interface AutoQualityStepDownInput {
  currentTier: RenderQualityTier
  rollingFps: number
  isAutoMode: boolean
  isCaptureMode: boolean
  alreadySubscaled?: boolean
}

export interface AutoQualityStepDownDecision {
  action: AutoQualityStepDownAction
  targetTier: RenderQualityTier
  targetSubscale?: number
}

const SOFTWARE_OR_CONSTRAINED_GPU_RE =
  /swiftshader|llvmpipe|software|basic render|virgl|lavapipe|subzero|vmware|virtualbox/i

function normalizeQualitySetting(raw: string | null | undefined): RenderQualitySetting | null {
  if (!raw) return null
  const normalized = raw.trim().toLowerCase()
  if (
    normalized === 'auto' ||
    normalized === 'fast' ||
    normalized === 'balanced' ||
    normalized === 'high'
  ) {
    return normalized
  }
  return null
}

/**
 * Probes an offscreen WebGL2/WebGL context for software rasterizers or virtual GPUs
 * (SwiftShader, llvmpipe, VirtualBox, etc.) and immediately releases the probe context.
 */
export function detectSoftwareOrConstrainedGpu(): boolean {
  if (typeof document === 'undefined') return false

  let canvas: HTMLCanvasElement
  try {
    canvas = document.createElement('canvas')
  } catch {
    return false
  }
  if (!canvas || typeof canvas.getContext !== 'function') return false

  let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null
  try {
    gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl') as WebGLRenderingContext | null)
  } catch {
    return false
  }
  if (!gl) return false

  try {
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info')
    const unmasked = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : null
    const rawRenderer =
      typeof unmasked === 'string' && unmasked.trim().length > 0
        ? unmasked
        : gl.getParameter(gl.RENDERER)
    const renderer = typeof rawRenderer === 'string' ? rawRenderer : String(rawRenderer ?? '')
    return SOFTWARE_OR_CONSTRAINED_GPU_RE.test(renderer)
  } catch {
    return false
  } finally {
    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    } catch {
      // Safe no-op if lose_context extension is unavailable or throws
    }
  }
}

export function resolveInitialQualitySetting(search?: string): RenderQualitySetting {
  const effectiveSearch =
    search !== undefined ? search : typeof window !== 'undefined' ? window.location.search : ''
  try {
    const params = new URLSearchParams(effectiveSearch)
    const fromUrl = normalizeQualitySetting(params.get('quality'))
    if (fromUrl !== null) return fromUrl
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const fromStorage = normalizeQualitySetting(localStorage.getItem(RENDER_QUALITY_STORAGE_KEY))
      if (fromStorage !== null) return fromStorage
    }
  } catch {
    // Ignore storage access failures in restricted contexts
  }

  return 'auto'
}

export function persistQualitySetting(setting: RenderQualitySetting): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RENDER_QUALITY_STORAGE_KEY, setting)
    }
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function resolveEffectiveQualityTier(
  setting: RenderQualitySetting,
  isCaptureMode: boolean,
  autoDowngradedTier: RenderQualityTier | null = null,
): RenderQualityTier {
  if (isCaptureMode) return 'high'
  if (setting !== 'auto') return setting
  if (autoDowngradedTier) return autoDowngradedTier
  return detectSoftwareOrConstrainedGpu() ? 'fast' : 'balanced'
}

export function qualityTierToShaderLevel(tier: RenderQualityTier): number {
  switch (tier) {
    case 'fast':
      return 0
    case 'balanced':
      return 1
    case 'high':
      return 2
  }
}

export function computeTargetPixelRatio(
  tier: RenderQualityTier,
  isCaptureMode: boolean,
  deviceDpr?: number,
): number {
  if (isCaptureMode) return 1
  if (tier === 'fast') return 0.75
  if (tier === 'balanced') return 1.0
  const rawDpr = deviceDpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
  const safeDpr = Number.isFinite(rawDpr) ? rawDpr : 1
  return Math.min(Math.max(1, safeDpr), 1.5)
}

/**
 * Evaluates a monotonic auto-quality step-down decision targeting smooth >=45 FPS
 * playback while respecting capture-mode and explicit user quality overrides.
 */
export function evaluateAutoQualityStepDown({
  currentTier,
  rollingFps,
  isAutoMode,
  isCaptureMode,
  alreadySubscaled = false,
}: AutoQualityStepDownInput): AutoQualityStepDownDecision {
  if (isCaptureMode || !isAutoMode || !Number.isFinite(rollingFps) || rollingFps <= 0) {
    return { action: 'none', targetTier: currentTier }
  }

  if (currentTier === 'high' && rollingFps < AUTO_DOWNGRADE_HIGH_TO_BALANCED_FPS) {
    return { action: 'downgrade_balanced', targetTier: 'balanced' }
  }

  if (currentTier === 'balanced') {
    if (rollingFps < AUTO_DOWNGRADE_BALANCED_TO_FAST_FPS) {
      return { action: 'downgrade_fast', targetTier: 'fast' }
    }
    if (!alreadySubscaled && rollingFps < AUTO_ADAPTIVE_BALANCED_SUBSCALE_FPS) {
      return { action: 'subscale_balanced', targetTier: 'balanced', targetSubscale: 0.85 }
    }
  }

  return { action: 'none', targetTier: currentTier }
}
