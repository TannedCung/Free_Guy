import * as THREE from 'three'

export interface RendererBundle {
  renderer: THREE.WebGLRenderer
  backendName: 'WebGPU-ready WebGL2' | 'WebGL2'
}

/**
 * Creates a stylized Three.js renderer configured for Studio Ghibli & Nintendo-style
 * cel-shaded outdoor environments (soft PCF shadows, ACES Filmic tone mapping, warm exposure).
 * Detects WebGPU availability and falls back cleanly to WebGL2.
 */
export function createStylizedRenderer(
  width: number,
  height: number,
  pixelRatio: number = Math.min(window.devicePixelRatio || 1, 2),
): RendererBundle {
  const hasWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true, // Required for visual inspection screenshot capture
  })

  renderer.setSize(width, height)
  renderer.setPixelRatio(pixelRatio)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.outputColorSpace = THREE.SRGBColorSpace

  return {
    renderer,
    backendName: hasWebGPU ? 'WebGPU-ready WebGL2' : 'WebGL2',
  }
}
