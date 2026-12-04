import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  AUTO_ADAPTIVE_BALANCED_SUBSCALE_FPS,
  AUTO_DOWNGRADE_BALANCED_TO_FAST_FPS,
  AUTO_DOWNGRADE_HIGH_TO_BALANCED_FPS,
  RENDER_QUALITY_STORAGE_KEY,
  computeTargetPixelRatio,
  detectIntegratedGpu,
  detectSoftwareOrConstrainedGpu,
  evaluateAutoQualityStepDown,
  persistQualitySetting,
  qualityTierToShaderLevel,
  resetGpuProbeCache,
  resolveEffectiveQualityTier,
  resolveInitialQualitySetting,
} from './renderQuality'

interface MockWebGLConfig {
  webgl2Renderer?: string | null
  webglRenderer?: string | null
  unmaskedRenderer?: string | null
  hasDebugExtension?: boolean
  hasLoseContext?: boolean
  throwOnWebgl2?: boolean
}

function mockOffscreenWebGL(cfg: MockWebGLConfig) {
  const loseContextMock = vi.fn()
  const getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((
    contextId: string,
  ) => {
    if (contextId === 'webgl2') {
      if (cfg.throwOnWebgl2) {
        throw new Error('webgl2 unavailable')
      }
      if (cfg.webgl2Renderer === null || cfg.webgl2Renderer === undefined) {
        return null
      }
    } else if (contextId === 'webgl') {
      if (cfg.webglRenderer === null || cfg.webglRenderer === undefined) {
        return null
      }
    } else {
      return null
    }

    const rendererStr = contextId === 'webgl2' ? cfg.webgl2Renderer : cfg.webglRenderer
    const UNMASKED_RENDERER_WEBGL = 0x9246
    const RENDERER = 0x1f01

    return {
      RENDERER,
      getExtension: (name: string) => {
        if (name === 'WEBGL_debug_renderer_info' && cfg.hasDebugExtension !== false) {
          return { UNMASKED_RENDERER_WEBGL }
        }
        if (name === 'WEBGL_lose_context' && cfg.hasLoseContext !== false) {
          return { loseContext: loseContextMock }
        }
        return null
      },
      getParameter: (param: number) => {
        if (param === UNMASKED_RENDERER_WEBGL) {
          return cfg.unmaskedRenderer ?? rendererStr ?? null
        }
        if (param === RENDERER) {
          return rendererStr ?? ''
        }
        return null
      },
    } as unknown as WebGL2RenderingContext
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext)

  return { getContextSpy, loseContextMock }
}

describe('renderQuality', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    window.history.replaceState({}, '', '/')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    window.history.replaceState({}, '', '/')
  })

  describe('resolveInitialQualitySetting & persistQualitySetting', () => {
    it('prefers ?quality= query parameter over localStorage and normalizes case', () => {
      localStorage.setItem(RENDER_QUALITY_STORAGE_KEY, 'high')
      expect(resolveInitialQualitySetting('?quality=fast')).toBe('fast')
      expect(resolveInitialQualitySetting('?quality=BALANCED')).toBe('balanced')
      expect(resolveInitialQualitySetting('?quality=high')).toBe('high')
      expect(resolveInitialQualitySetting('?quality=auto')).toBe('auto')
    })

    it('falls back to localStorage when ?quality= is absent or invalid, and defaults to auto', () => {
      expect(resolveInitialQualitySetting('')).toBe('auto')

      persistQualitySetting('fast')
      expect(localStorage.getItem(RENDER_QUALITY_STORAGE_KEY)).toBe('fast')
      expect(resolveInitialQualitySetting('')).toBe('fast')
      expect(resolveInitialQualitySetting('?quality=ultra')).toBe('fast')

      localStorage.setItem(RENDER_QUALITY_STORAGE_KEY, 'garbage')
      expect(resolveInitialQualitySetting('')).toBe('auto')
    })

    it('handles window.location.search when search arg is omitted and tolerates localStorage errors', () => {
      window.history.replaceState({}, '', '/map3d?quality=high')
      expect(resolveInitialQualitySetting()).toBe('high')

      window.history.replaceState({}, '', '/map3d')
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('SecurityError')
      })
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })

      expect(() => persistQualitySetting('balanced')).not.toThrow()
      expect(resolveInitialQualitySetting()).toBe('auto')
    })
  })

  describe('detectSoftwareOrConstrainedGpu', () => {
    it('returns false safely in jsdom / when WebGL context is null', () => {
      mockOffscreenWebGL({ webgl2Renderer: null, webglRenderer: null })
      expect(detectSoftwareOrConstrainedGpu()).toBe(false)
    })

    it('detects SwiftShader via WEBGL_debug_renderer_info and immediately calls loseContext()', () => {
      const { getContextSpy, loseContextMock } = mockOffscreenWebGL({
        webgl2Renderer: 'WebKit WebGL',
        unmaskedRenderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))',
      })

      expect(detectSoftwareOrConstrainedGpu()).toBe(true)
      expect(getContextSpy).toHaveBeenCalledWith('webgl2')
      expect(loseContextMock).toHaveBeenCalledTimes(1)
    })

    it('falls back to webgl + gl.RENDERER to detect llvmpipe / software renderers and calls loseContext()', () => {
      const { getContextSpy, loseContextMock } = mockOffscreenWebGL({
        webgl2Renderer: null,
        webglRenderer: 'llvmpipe (LLVM 15.0.7, 256 bits)',
        hasDebugExtension: false,
      })

      expect(detectSoftwareOrConstrainedGpu()).toBe(true)
      expect(getContextSpy).toHaveBeenCalledWith('webgl2')
      expect(getContextSpy).toHaveBeenCalledWith('webgl')
      expect(loseContextMock).toHaveBeenCalledTimes(1)
    })

    it('returns false for hardware GPUs while still releasing the probe context', () => {
      const { loseContextMock } = mockOffscreenWebGL({
        webgl2Renderer: 'WebKit WebGL',
        unmaskedRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0)',
      })

      expect(detectSoftwareOrConstrainedGpu()).toBe(false)
      expect(loseContextMock).toHaveBeenCalledTimes(1)
    })
  })

  describe('resolveEffectiveQualityTier', () => {
    it('forces high in capture mode regardless of setting or software GPU', () => {
      mockOffscreenWebGL({
        webgl2Renderer: 'SwiftShader',
        unmaskedRenderer: 'Google SwiftShader',
      })
      expect(resolveEffectiveQualityTier('fast', true, 'fast')).toBe('high')
      expect(resolveEffectiveQualityTier('auto', true, null)).toBe('high')
    })

    it('uses explicit setting when not auto, and respects autoDowngradedTier in auto mode', () => {
      mockOffscreenWebGL({
        webgl2Renderer: 'WebKit WebGL',
        unmaskedRenderer: 'Apple M3 Pro',
      })
      expect(resolveEffectiveQualityTier('fast', false, null)).toBe('fast')
      expect(resolveEffectiveQualityTier('high', false, 'fast')).toBe('high')
      expect(resolveEffectiveQualityTier('auto', false, 'fast')).toBe('fast')
      expect(resolveEffectiveQualityTier('auto', false, null)).toBe('balanced')
    })

    it('resolves auto to fast when a software/constrained GPU is detected', () => {
      mockOffscreenWebGL({
        webgl2Renderer: 'Mesa',
        unmaskedRenderer: 'llvmpipe (LLVM 16, 256 bits)',
      })
      expect(resolveEffectiveQualityTier('auto', false, null)).toBe('fast')
    })
  })

  describe('qualityTierToShaderLevel & computeTargetPixelRatio', () => {
    it('maps quality tiers to shader levels 0, 1, 2', () => {
      expect(qualityTierToShaderLevel('fast')).toBe(0)
      expect(qualityTierToShaderLevel('balanced')).toBe(1)
      expect(qualityTierToShaderLevel('high')).toBe(2)
    })

    it('computes target DPR for capture, fast, balanced, and high tiers', () => {
      expect(computeTargetPixelRatio('fast', true, 2.5)).toBe(1)
      expect(computeTargetPixelRatio('high', true, 2.5)).toBe(1)

      expect(computeTargetPixelRatio('fast', false, 2)).toBe(0.75)
      expect(computeTargetPixelRatio('balanced', false, 2)).toBe(1.0)

      expect(computeTargetPixelRatio('high', false, 0.75)).toBe(1)
      expect(computeTargetPixelRatio('high', false, 1.25)).toBe(1.25)
      expect(computeTargetPixelRatio('high', false, 2)).toBe(1.5)
      expect(computeTargetPixelRatio('high', false, 3)).toBe(1.5)

      // Integrated/constrained GPU override caps high tier DPR to 1.0 to avoid 2.25x-4x fillrate tax
      expect(computeTargetPixelRatio('high', false, 2, true)).toBe(1.0)
      expect(computeTargetPixelRatio('high', false, 2, false)).toBe(1.5)
    })

    it('caches WebGL GPU capability probes across repeated calls and caps HiDPI DPR on iGPU', () => {
      resetGpuProbeCache()
      const { getContextSpy } = mockOffscreenWebGL({
        webgl2Renderer: 'WebKit WebGL',
        unmaskedRenderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics, OpenGL 4.6)',
      })

      expect(detectIntegratedGpu()).toBe(true)
      expect(detectSoftwareOrConstrainedGpu()).toBe(false)
      expect(detectIntegratedGpu()).toBe(true)
      expect(detectSoftwareOrConstrainedGpu()).toBe(false)
      // Only a single offscreen WebGL2 context probe should have been created across all 4 calls
      expect(getContextSpy).toHaveBeenCalledTimes(1)

      const originalDpr = window.devicePixelRatio
      Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true })
      try {
        expect(computeTargetPixelRatio('high', false)).toBe(1.0)
        expect(computeTargetPixelRatio('balanced', false)).toBe(1.0)
      } finally {
        Object.defineProperty(window, 'devicePixelRatio', {
          value: originalDpr,
          configurable: true,
        })
      }
    })
  })

  describe('evaluateAutoQualityStepDown', () => {
    it('exports expected FPS governor thresholds', () => {
      expect(AUTO_DOWNGRADE_HIGH_TO_BALANCED_FPS).toBe(38)
      expect(AUTO_ADAPTIVE_BALANCED_SUBSCALE_FPS).toBe(38)
      expect(AUTO_DOWNGRADE_BALANCED_TO_FAST_FPS).toBe(32)
    })

    it('steps down high -> balanced when rolling FPS is below 38 and stays none at >= 38 FPS', () => {
      expect(
        evaluateAutoQualityStepDown({
          currentTier: 'high',
          rollingFps: 37.9,
          isAutoMode: true,
          isCaptureMode: false,
        }),
      ).toEqual({ action: 'downgrade_balanced', targetTier: 'balanced' })

      expect(
        evaluateAutoQualityStepDown({
          currentTier: 'high',
          rollingFps: 38,
          isAutoMode: true,
          isCaptureMode: false,
        }),
      ).toEqual({ action: 'none', targetTier: 'high' })
    })

    it('subscales balanced -> balanced (0.85) at 35 FPS once and ignores repeat subscale', () => {
      expect(
        evaluateAutoQualityStepDown({
          currentTier: 'balanced',
          rollingFps: 35,
          isAutoMode: true,
          isCaptureMode: false,
        }),
      ).toEqual({
        action: 'subscale_balanced',
        targetTier: 'balanced',
        targetSubscale: 0.85,
      })

      expect(
        evaluateAutoQualityStepDown({
          currentTier: 'balanced',
          rollingFps: 35,
          isAutoMode: true,
          isCaptureMode: false,
          alreadySubscaled: true,
        }),
      ).toEqual({ action: 'none', targetTier: 'balanced' })
    })

    it('downgrades balanced -> fast at 22 FPS regardless of alreadySubscaled', () => {
      expect(
        evaluateAutoQualityStepDown({
          currentTier: 'balanced',
          rollingFps: 22,
          isAutoMode: true,
          isCaptureMode: false,
        }),
      ).toEqual({ action: 'downgrade_fast', targetTier: 'fast' })

      expect(
        evaluateAutoQualityStepDown({
          currentTier: 'balanced',
          rollingFps: 22,
          isAutoMode: true,
          isCaptureMode: false,
          alreadySubscaled: true,
        }),
      ).toEqual({ action: 'downgrade_fast', targetTier: 'fast' })
    })

    it('remains monotonic on fast and immune in capture mode, non-auto mode, or invalid FPS', () => {
      expect(
        evaluateAutoQualityStepDown({
          currentTier: 'fast',
          rollingFps: 18,
          isAutoMode: true,
          isCaptureMode: false,
        }),
      ).toEqual({ action: 'none', targetTier: 'fast' })

      expect(
        evaluateAutoQualityStepDown({
          currentTier: 'balanced',
          rollingFps: 15,
          isAutoMode: true,
          isCaptureMode: true,
        }),
      ).toEqual({ action: 'none', targetTier: 'balanced' })

      expect(
        evaluateAutoQualityStepDown({
          currentTier: 'balanced',
          rollingFps: 22,
          isAutoMode: false,
          isCaptureMode: false,
        }),
      ).toEqual({ action: 'none', targetTier: 'balanced' })

      for (const badFps of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(
          evaluateAutoQualityStepDown({
            currentTier: 'balanced',
            rollingFps: badFps,
            isAutoMode: true,
            isCaptureMode: false,
          }),
        ).toEqual({ action: 'none', targetTier: 'balanced' })
      }
    })
  })
})
