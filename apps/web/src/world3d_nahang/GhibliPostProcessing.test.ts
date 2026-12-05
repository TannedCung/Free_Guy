import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { createGhibliShaderUniforms } from './GhibliMaterials'
import {
  createGhibliPostProcessing,
  evaluateDiurnalPostPreset,
  GHIBLI_BLOOM_RADIUS,
  GHIBLI_BLOOM_THRESHOLD,
  GHIBLI_DITHER_AMPLITUDE,
  GHIBLI_LIGHTNING_BLOOM_BOOST,
  GHIBLI_VIGNETTE_TINT_HEX,
  GhibliFilmicGradeShader,
} from './GhibliPostProcessing'
import { createNaHangSkyAndLighting } from './SkyAndLighting'

interface MockWebGLRendererHandle {
  renderer: THREE.WebGLRenderer
  renderSpy: ReturnType<typeof vi.fn>
  setRenderTargetSpy: ReturnType<typeof vi.fn>
  clearSpy: ReturnType<typeof vi.fn>
}

function createMockWebGLRenderer(options?: {
  width?: number
  height?: number
  pixelRatio?: number
  isWebGL2?: boolean
  maxSamples?: number
  omitCapabilities?: boolean
}): MockWebGLRendererHandle {
  const width = options?.width ?? 1280
  const height = options?.height ?? 720
  const pixelRatio = options?.pixelRatio ?? 1.25
  let currentRenderTarget: THREE.WebGLRenderTarget | null = null
  const clearColor = new THREE.Color(0x000000)
  let clearAlpha = 1

  const renderSpy = vi.fn()
  const setRenderTargetSpy = vi.fn((rt: THREE.WebGLRenderTarget | null) => {
    currentRenderTarget = rt
  })
  const clearSpy = vi.fn()

  const mock: Record<string, unknown> = {
    autoClear: true,
    autoClearColor: true,
    autoClearDepth: true,
    autoClearStencil: true,
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.06,
    outputColorSpace: THREE.SRGBColorSpace,
    getPixelRatio: () => pixelRatio,
    getSize: (target: THREE.Vector2) => target.set(width, height),
    getRenderTarget: () => currentRenderTarget,
    setRenderTarget: setRenderTargetSpy,
    render: renderSpy,
    clear: clearSpy,
    clearDepth: vi.fn(),
    getClearColor: (target: THREE.Color) => target.copy(clearColor),
    getClearAlpha: () => clearAlpha,
    setClearColor: (col: THREE.ColorRepresentation, alpha?: number) => {
      clearColor.set(col)
      if (alpha !== undefined) clearAlpha = alpha
    },
    setClearAlpha: (alpha: number) => {
      clearAlpha = alpha
    },
  }

  if (!options?.omitCapabilities) {
    mock.capabilities = {
      isWebGL2: options?.isWebGL2 ?? true,
      maxSamples: options?.maxSamples ?? 4,
    }
  }

  return {
    renderer: mock as unknown as THREE.WebGLRenderer,
    renderSpy,
    setRenderTargetSpy,
    clearSpy,
  }
}

describe('GhibliPostProcessing — Selective HDR Bloom & Kazuo Oga Filmic Grade', () => {
  it('enforces strict quality-tier and constrained-GPU gating for 60 FPS', () => {
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 4000)

    // 1. fast tier bypasses composer completely
    const fastMock = createMockWebGLRenderer()
    const fastPost = createGhibliPostProcessing({
      renderer: fastMock.renderer,
      scene,
      camera,
      width: 1280,
      height: 720,
      pixelRatio: 1,
      initialTier: 'fast',
      isConstrainedGpu: false,
    })
    expect(fastPost.isComposerActive()).toBe(false)
    fastPost.render()
    expect(fastMock.renderSpy).toHaveBeenCalledTimes(1)
    expect(fastMock.renderSpy).toHaveBeenCalledWith(scene, camera)
    expect(fastMock.setRenderTargetSpy).not.toHaveBeenCalled()
    fastPost.dispose()

    // 2. balanced tier bypasses composer completely
    const balancedMock = createMockWebGLRenderer()
    const balancedPost = createGhibliPostProcessing({
      renderer: balancedMock.renderer,
      scene,
      camera,
      width: 1280,
      height: 720,
      pixelRatio: 1,
      initialTier: 'balanced',
      isConstrainedGpu: false,
    })
    expect(balancedPost.isComposerActive()).toBe(false)
    balancedPost.render()
    expect(balancedMock.renderSpy).toHaveBeenCalledTimes(1)
    expect(balancedMock.renderSpy).toHaveBeenCalledWith(scene, camera)
    expect(balancedMock.setRenderTargetSpy).not.toHaveBeenCalled()

    // Promoting balanced -> high activates composer dynamically
    balancedPost.setQualityTier('high', false)
    expect(balancedPost.isComposerActive()).toBe(true)
    balancedMock.renderSpy.mockClear()
    balancedMock.setRenderTargetSpy.mockClear()
    balancedPost.render()
    expect(balancedMock.setRenderTargetSpy).toHaveBeenCalled()
    expect(balancedMock.renderSpy).toHaveBeenCalled()

    // Marking constrained GPU immediately bypasses composer even on high tier
    balancedPost.setQualityTier('high', true)
    expect(balancedPost.isComposerActive()).toBe(false)
    balancedMock.renderSpy.mockClear()
    balancedMock.setRenderTargetSpy.mockClear()
    balancedPost.render()
    expect(balancedMock.renderSpy).toHaveBeenCalledTimes(1)
    expect(balancedMock.renderSpy).toHaveBeenCalledWith(scene, camera)
    expect(balancedMock.setRenderTargetSpy).not.toHaveBeenCalled()
    balancedPost.dispose()

    // 3. high tier on unconstrained GPU activates composer immediately
    const highMock = createMockWebGLRenderer({ isWebGL2: true, maxSamples: 4 })
    const highPost = createGhibliPostProcessing({
      renderer: highMock.renderer,
      scene,
      camera,
      width: 1280,
      height: 720,
      pixelRatio: 1.25,
      initialTier: 'high',
      isConstrainedGpu: false,
    })
    expect(highPost.isComposerActive()).toBe(true)
    highPost.render()
    expect(highMock.setRenderTargetSpy).toHaveBeenCalled()
    highPost.dispose()

    // 4. capture mode enables composer on balanced unless GPU is constrained
    const captureMock = createMockWebGLRenderer()
    const capturePost = createGhibliPostProcessing({
      renderer: captureMock.renderer,
      scene,
      camera,
      width: 1280,
      height: 720,
      pixelRatio: 1,
      initialTier: 'balanced',
      isConstrainedGpu: false,
      isCaptureMode: true,
    })
    expect(capturePost.isComposerActive()).toBe(true)
    capturePost.setQualityTier('balanced', true)
    expect(capturePost.isComposerActive()).toBe(false)
    capturePost.dispose()

    // 5. Toggling high -> balanced -> high disposes HalfFloat composer targets cleanly and recreates without throwing
    const toggleMock = createMockWebGLRenderer()
    const togglePost = createGhibliPostProcessing({
      renderer: toggleMock.renderer,
      scene,
      camera,
      width: 1280,
      height: 720,
      pixelRatio: 1.5,
      initialTier: 'high',
      isConstrainedGpu: false,
      isCaptureMode: false,
    })
    expect(togglePost.isComposerActive()).toBe(true)
    togglePost.setQualityTier('balanced', false)
    expect(togglePost.isComposerActive()).toBe(false)
    toggleMock.renderSpy.mockClear()
    toggleMock.setRenderTargetSpy.mockClear()
    togglePost.render()
    expect(toggleMock.renderSpy).toHaveBeenCalledTimes(1)
    expect(toggleMock.setRenderTargetSpy).not.toHaveBeenCalled()
    togglePost.setQualityTier('high', false)
    expect(togglePost.isComposerActive()).toBe(true)
    toggleMock.renderSpy.mockClear()
    toggleMock.setRenderTargetSpy.mockClear()
    togglePost.render()
    // Fused pipeline: 1 scene + 7 quarter-res Dual-Kawase bloom + 1 fused Grade/ACES/sRGB output = 9 renders
    expect(toggleMock.renderSpy).toHaveBeenCalledTimes(9)
    expect(toggleMock.setRenderTargetSpy).toHaveBeenCalled()
    togglePost.dispose()

    // 6. Decoupled internalPixelRatio & AMD CAS sharpening (strictly disabled on capture mode)
    const casMock = createMockWebGLRenderer()
    const casPost = createGhibliPostProcessing({
      renderer: casMock.renderer,
      scene,
      camera,
      width: 1920,
      height: 1200,
      pixelRatio: 1.5,
      internalPixelRatio: 1.1,
      casSharpness: 0.55,
      initialTier: 'high',
      isConstrainedGpu: false,
      isCaptureMode: false,
      useMsaa: false,
    })
    expect(casPost.isComposerActive()).toBe(true)
    expect(casPost.getInternalPixelRatio()).toBeCloseTo(1.1, 4)
    expect(casPost.getCasSharpness()).toBeCloseTo(0.55, 4)
    casPost.setSize(1920, 1200, 1.5, 1.0, 0.4)
    expect(casPost.getInternalPixelRatio()).toBeCloseTo(1.0, 4)
    expect(casPost.getCasSharpness()).toBeCloseTo(0.4, 4)
    casPost.dispose()

    const capCasMock = createMockWebGLRenderer()
    const capCasPost = createGhibliPostProcessing({
      renderer: capCasMock.renderer,
      scene,
      camera,
      width: 1280,
      height: 720,
      pixelRatio: 1.0,
      internalPixelRatio: 1.0,
      casSharpness: 0.75,
      initialTier: 'high',
      isCaptureMode: true,
    })
    expect(capCasPost.getCasSharpness()).toBe(0)
    capCasPost.dispose()
  })

  it('modulates selective HDR bloom, cool-indigo vignette, and lightning boost across diurnal presets', () => {
    const dayPreset = evaluateDiurnalPostPreset('day')
    const dawnPreset = evaluateDiurnalPostPreset('dawn')
    const sunsetPreset = evaluateDiurnalPostPreset('golden_sunset')
    const nightPreset = evaluateDiurnalPostPreset('night')

    // Zero-allocation frozen lookup stability
    expect(evaluateDiurnalPostPreset('day')).toBe(dayPreset)

    // Studio Ghibli selective bloom restraint
    expect(dayPreset.bloomThreshold).toBeCloseTo(GHIBLI_BLOOM_THRESHOLD, 5)
    expect(dayPreset.bloomRadius).toBeCloseTo(GHIBLI_BLOOM_RADIUS, 5)
    expect(dayPreset.bloomStrength).toBeCloseTo(0.24, 5)
    expect(dawnPreset.bloomStrength).toBeCloseTo(0.3, 5)
    expect(sunsetPreset.bloomStrength).toBeCloseTo(0.34, 5)
    expect(nightPreset.bloomStrength).toBeCloseTo(0.42, 5)

    // Monotonic nocturnal progression: night > golden_sunset > dawn > day
    expect(nightPreset.bloomStrength).toBeGreaterThan(sunsetPreset.bloomStrength)
    expect(sunsetPreset.bloomStrength).toBeGreaterThan(dawnPreset.bloomStrength)
    expect(dawnPreset.bloomStrength).toBeGreaterThan(dayPreset.bloomStrength)

    expect(dayPreset.vignette).toBeCloseTo(0.12, 5)
    expect(nightPreset.vignette).toBeCloseTo(0.22, 5)
    expect(nightPreset.vignette).toBeGreaterThan(dayPreset.vignette)

    // Anti-banding dither stays strictly < 0.006 & vignette tint is cool indigo (#1c2b47)
    expect(GHIBLI_DITHER_AMPLITUDE).toBeLessThan(0.006)
    expect(GHIBLI_VIGNETTE_TINT_HEX).toBe('#1c2b47')
    expect(GhibliFilmicGradeShader.fragmentShader).toContain('uDayFactor')
    expect(GhibliFilmicGradeShader.fragmentShader).toContain('uMistDensity')
    expect(GhibliFilmicGradeShader.fragmentShader).toContain('uVignetteColor')
    expect(GhibliFilmicGradeShader.fragmentShader).not.toContain('Math.')

    // Live system updateAtmosphere checks
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 4000)
    const mock = createMockWebGLRenderer()
    const post = createGhibliPostProcessing({
      renderer: mock.renderer,
      scene,
      camera,
      width: 1280,
      height: 720,
      pixelRatio: 1,
      initialTier: 'high',
    })

    post.updateAtmosphere({
      diurnal: 'day',
      dayFactor: 1.0,
      nocturnalGlow: 0.0,
      mistDensity: 0.04,
      lightningFlash: 0.0,
      timeSec: 1.0,
    })
    const dayBloom = post.getCurrentBloomStrength()
    const dayVignette = post.getCurrentVignette()
    expect(dayBloom).toBeCloseTo(0.24, 5)
    expect(dayVignette).toBeCloseTo(0.12, 5)

    // Lightning pulse boosts bloom cleanly by +lightningFlash * 0.12
    post.updateAtmosphere({
      diurnal: 'day',
      dayFactor: 0.78,
      nocturnalGlow: 0.18,
      mistDensity: 0.68,
      lightningFlash: 1.0,
      timeSec: 2.0,
    })
    expect(post.getCurrentBloomStrength()).toBeCloseTo(
      0.24 + GHIBLI_LIGHTNING_BLOOM_BOOST,
      5
    )

    // Night increases both bloom strength and optical indigo vignette
    post.updateAtmosphere({
      diurnal: 'night',
      dayFactor: 0.06,
      nocturnalGlow: 1.0,
      mistDensity: 0.06,
      lightningFlash: 0.0,
      timeSec: 3.0,
    })
    expect(post.getCurrentBloomStrength()).toBeCloseTo(0.42, 5)
    expect(post.getCurrentBloomStrength()).toBeGreaterThan(dayBloom)
    expect(post.getCurrentVignette()).toBeCloseTo(0.22, 5)
    expect(post.getCurrentVignette()).toBeGreaterThan(dayVignette)

    post.dispose()
  })

  it('handles setSize, missing WebGL2 capabilities, and idempotent dispose() safely in headless environments', () => {
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 4000)

    // Mock renderer with omitted capabilities (simulates minimal jsdom/headless mock)
    const minimalMock = createMockWebGLRenderer({ omitCapabilities: true })
    const post = createGhibliPostProcessing({
      renderer: minimalMock.renderer,
      scene,
      camera,
      width: 640,
      height: 360,
      pixelRatio: 1,
      initialTier: 'high',
    })

    expect(post.isComposerActive()).toBe(true)

    // Resize across normal, HiDPI, and edge-case degenerate inputs without throwing
    expect(() => post.setSize(1920, 1080, 1.5)).not.toThrow()
    expect(() => post.setSize(0, 0, 0)).not.toThrow()
    expect(() => post.setSize(Number.NaN, -100, Number.POSITIVE_INFINITY)).not.toThrow()
    expect(() => post.render()).not.toThrow()

    // Idempotent dispose() deactivates composer and makes subsequent render/setSize safe no-ops
    expect(() => post.dispose()).not.toThrow()
    expect(post.isComposerActive()).toBe(false)
    expect(() => post.dispose()).not.toThrow()

    minimalMock.renderSpy.mockClear()
    expect(() => post.setSize(1280, 720, 1)).not.toThrow()
    expect(() => post.render()).not.toThrow()
    expect(minimalMock.renderSpy).not.toHaveBeenCalled()
  })
})

describe('SkyAndLighting — Atmosphere VFX Getters & Volumetric Rain Upgrade', () => {
  it('exposes live getRainIntensity() & getLightningFlash() and preserves rainLines with volumetric ribbons', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    const sky = createNaHangSkyAndLighting({
      sharedUniforms,
      initialDiurnal: 'day',
      initialWeather: 'clear',
    })

    // Contract preservation: rainLines is still a THREE.LineSegments with volumetric ribbon child
    expect(sky.rainLines).toBeInstanceOf(THREE.LineSegments)
    expect(sky.rainLines.matrixAutoUpdate).toBe(false)
    const ribbonChild = sky.rainLines.children.find(
      (child) => child.name === 'NaHangTropicalRainRibbons'
    )
    expect(ribbonChild).toBeInstanceOf(THREE.InstancedMesh)
    const ribbonMesh = ribbonChild as THREE.InstancedMesh
    expect(ribbonMesh.matrixAutoUpdate).toBe(false)

    // Pre-baked crisp 512x512 painterly cumulus cloud sprites use tight convex-hull cards and 1-tap shader
    expect(sky.cloudsGroup.children.length).toBe(24)
    const firstCloud = sky.cloudsGroup.children[0] as THREE.Mesh
    const cloudMat = firstCloud.material as THREE.ShaderMaterial
    const cloudTex = cloudMat.uniforms.uCloudMap.value as THREE.DataTexture
    expect(cloudTex).toBeInstanceOf(THREE.DataTexture)
    expect(cloudTex.image.width).toBe(512)
    expect(cloudTex.image.height).toBe(512)
    expect(cloudMat.fragmentShader).toContain('texture2D(uCloudMap, vUv)')
    expect(cloudMat.fragmentShader).not.toContain('smoothstep(')
    expect(firstCloud.geometry.getAttribute('position').count).toBeGreaterThanOrEqual(4)

    // HIGH tier restores full-valley ±480m shadow frustum (near=40, far=1650, 2048x2048) centered at (0,0,0)
    sky.applyQualityTier('high')
    expect(sky.sunLight.shadow.mapSize.x).toBe(2048)
    expect(sky.sunLight.shadow.camera.near).toBe(40)
    expect(sky.sunLight.shadow.camera.far).toBe(1650)
    expect(sky.sunLight.shadow.camera.right).toBe(480)
    expect(sky.sunLight.shadow.camera.left).toBe(-480)
    sky.syncShadowCameraToFocus(new THREE.Vector3(-420, 68, 280), true)
    expect(sky.sunLight.target.position.x).toBe(0)
    expect(sky.sunLight.target.position.z).toBe(0)

    // Quality tier scales volumetric ribbon count without breaking rainLines
    sky.applyQualityTier('fast')
    expect(ribbonMesh.count).toBe(80)
    sky.applyQualityTier('balanced')
    expect(ribbonMesh.count).toBe(160)
    sky.applyQualityTier('high')
    expect(ribbonMesh.count).toBe(240)

    // Clear weather: 0 rain, 0 lightning
    expect(sky.getRainIntensity()).toBe(0)
    expect(sky.getLightningFlash()).toBe(0)
    expect(sky.rainLines.visible).toBe(false)

    // Tropical rain: rainIntensity = 0.78, lightning = 0
    sky.setWeather('tropical_rain', true)
    expect(sky.getRainIntensity()).toBeCloseTo(0.78, 4)
    expect(sky.getLightningFlash()).toBe(0)
    expect(sky.rainLines.visible).toBe(true)

    // Monsoon storm: rainIntensity = 1.0, deterministic lightning flash peaks > 0
    sky.setWeather('monsoon_storm', true)
    expect(sky.getRainIntensity()).toBeCloseTo(1.0, 4)
    const camFocus = new THREE.Vector3(-120, 58, 140)
    let peakLightning = 0
    for (let i = 0; i < 600; i++) {
      sky.update(0.016, i * 0.05, camFocus)
      const flash = sky.getLightningFlash()
      if (flash > peakLightning) peakLightning = flash
    }
    expect(peakLightning).toBeGreaterThan(0.1)
    expect(peakLightning).toBeLessThanOrEqual(1.0)

    expect(() => sky.dispose()).not.toThrow()
  })
})
