import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { GHIBLI_KIT_BASE_URL as ENV_GHIBLI_KIT_BASE_URL } from '../config/env'
import {
  bindLoadedGlbToGhibliPipeline,
  enforceGhibliGouacheMaterial,
  type BindLoadedGlbOptions,
  type GhibliShaderUniforms,
} from './GhibliMaterials'

export const GHIBLI_KIT_BASE_URL = ENV_GHIBLI_KIT_BASE_URL
export const KAZUO_OGA_PALETTE_ATLAS_URL = `${GHIBLI_KIT_BASE_URL}/KazuoOgaPaletteAtlas.png`

export interface SharedGlbRegistryOptions {
  baseUrl?: string
  paletteAtlasUrl?: string
  sharedUniforms?: GhibliShaderUniforms
  /** Optional custom texture loader (mainly for unit tests) */
  loadTexture?: (url: string) => Promise<THREE.Texture>
  /** Optional custom glTF scene loader (mainly for unit tests) */
  loadGltfScene?: (url: string) => Promise<THREE.Object3D>
  /** Force network/loader calls even in jsdom when testing loader paths */
  allowInJsdom?: boolean
}

export interface HydrateGlbOptions extends BindLoadedGlbOptions {
  /** Clone swapped materials per instance (default false: share bound prototype materials) */
  cloneMaterials?: boolean
}

function isJsdomEnvironment(): boolean {
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
    return true
  }
  return typeof window === 'undefined' || typeof fetch !== 'function'
}

function disposeObjectSubtreeResources(root: THREE.Object3D): void {
  const mats = new Set<THREE.Material>()
  const geoms = new Set<THREE.BufferGeometry>()
  const texs = new Set<THREE.Texture>()
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) geoms.add(obj.geometry)
      const list = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of list) {
        if (!m) continue
        mats.add(m)
        const std = m as unknown as Record<string, unknown>
        if (std.map instanceof THREE.Texture) texs.add(std.map)
      }
    }
  })
  for (const g of geoms) g.dispose()
  for (const t of texs) t.dispose()
  for (const m of mats) m.dispose()
}

/**
 * Safely disposes a hydrated `.glb` clone without touching prototype geometries/materials/atlas
 * owned by `SharedGlbAssetRegistry`. Safe for local per-instance materials when `cloneMaterials: true`.
 */
export function disposeHydratedGlbClone(root: THREE.Object3D | null | undefined): void {
  if (!root) return
  if (root.userData?.__ghibliSharedPrototypeClone) {
    root.removeFromParent()
    if (root.userData.__ghibliClonedMaterials) {
      const localMats = new Set<THREE.Material>()
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const m of list) {
            if (m) localMats.add(m)
          }
        }
      })
      for (const m of localMats) m.dispose()
    }
    return
  }
  disposeObjectSubtreeResources(root)
}

/**
 * Case-sensitive lookup first, falling back cleanly across Blender/glTF sanitized names.
 */
export function findGlbNodeByName(root: THREE.Object3D, name: string): THREE.Object3D | null {
  const direct = root.getObjectByName(name)
  if (direct) return direct
  let match: THREE.Object3D | null = null
  const lower = name.toLowerCase()
  root.traverse((node) => {
    if (!match && node.name && node.name.toLowerCase() === lower) {
      match = node
    }
  })
  return match
}

/**
 * Mounts a `.glb` sub-node (Group or Mesh) onto a pre-allocated synchronous pivot `targetPivot`.
 * Clears any prior children marked `__ghibliHydratedNode` and normalizes root offset unless
 * `preserveLocalOffset` is true.
 */
export function mountGlbNodeAtPivot(
  glbNode: THREE.Object3D | null | undefined,
  targetPivot: THREE.Object3D,
  opts?: { preserveLocalOffset?: boolean; markTag?: string }
): boolean {
  if (!glbNode) return false
  for (let i = targetPivot.children.length - 1; i >= 0; i--) {
    const ch = targetPivot.children[i]
    if (ch.userData?.__ghibliHydratedNode) {
      targetPivot.remove(ch)
    }
  }
  glbNode.removeFromParent()
  if (!opts?.preserveLocalOffset) {
    glbNode.position.set(0, 0, 0)
    glbNode.rotation.set(0, 0, 0)
    glbNode.scale.set(1, 1, 1)
  }
  glbNode.userData.__ghibliHydratedNode = opts?.markTag ?? true
  targetPivot.add(glbNode)
  return true
}

/**
 * Caching singleton/registry for Kazuo Oga Palette Atlas + M2/M3 `.glb` prototypes.
 * Automatically executes the M1 Shader-Swap (`bindLoadedGlbToGhibliPipeline`) once per loaded
 * prototype, shares geometries/materials/atlas across cloned instances, and guards cleanly
 * against jsdom test environments and mid-flight `dispose()` cancellation.
 */
export class SharedGlbAssetRegistry {
  private readonly baseUrl: string
  private readonly paletteAtlasUrl: string
  private readonly sharedUniforms?: GhibliShaderUniforms
  private readonly customLoadTexture?: (url: string) => Promise<THREE.Texture>
  private readonly customLoadGltf?: (url: string) => Promise<THREE.Object3D>
  private readonly allowInJsdom: boolean

  private gltfLoader: GLTFLoader | null = null
  private textureLoader: THREE.TextureLoader | null = null
  private paletteAtlasPromise: Promise<THREE.Texture | null> | null = null
  private resolvedAtlas: THREE.Texture | null = null
  private readonly prototypePromises = new Map<string, Promise<THREE.Object3D | null>>()
  private readonly resolvedPrototypes = new Map<string, THREE.Object3D>()
  private readonly ownedMaterials = new Set<THREE.Material>()
  private disposed = false

  constructor(options?: SharedGlbRegistryOptions) {
    this.baseUrl = (options?.baseUrl ?? GHIBLI_KIT_BASE_URL).replace(/\/+$/, '')
    this.paletteAtlasUrl = options?.paletteAtlasUrl ?? KAZUO_OGA_PALETTE_ATLAS_URL
    this.sharedUniforms = options?.sharedUniforms
    this.customLoadTexture = options?.loadTexture
    this.customLoadGltf = options?.loadGltfScene
    this.allowInJsdom = Boolean(
      options?.allowInJsdom || options?.loadGltfScene || options?.loadTexture
    )
  }

  public isDisposed(): boolean {
    return this.disposed
  }

  private canLoadInEnvironment(): boolean {
    if (this.disposed) return false
    if (this.allowInJsdom) return true
    return !isJsdomEnvironment()
  }

  public loadPaletteAtlas(): Promise<THREE.Texture | null> {
    if (this.disposed) return Promise.resolve(null)
    if (this.resolvedAtlas) return Promise.resolve(this.resolvedAtlas)
    if (this.paletteAtlasPromise) return this.paletteAtlasPromise
    if (!this.canLoadInEnvironment()) return Promise.resolve(null)

    const loadTex =
      this.customLoadTexture ??
      ((url: string) => {
        if (!this.textureLoader) {
          this.textureLoader = new THREE.TextureLoader()
        }
        return this.textureLoader.loadAsync(url)
      })

    this.paletteAtlasPromise = loadTex(this.paletteAtlasUrl)
      .then((tex) => {
        if (this.disposed) {
          tex.dispose()
          return null
        }
        tex.flipY = false
        tex.colorSpace = THREE.SRGBColorSpace
        tex.needsUpdate = true
        this.resolvedAtlas = tex
        return tex
      })
      .catch(() => null)

    return this.paletteAtlasPromise
  }

  public loadPrototype(
    glbFilename: string,
    bindOptions?: BindLoadedGlbOptions
  ): Promise<THREE.Object3D | null> {
    if (this.disposed) return Promise.resolve(null)
    const cached = this.resolvedPrototypes.get(glbFilename)
    if (cached) return Promise.resolve(cached)
    const inflight = this.prototypePromises.get(glbFilename)
    if (inflight) return inflight
    if (!this.canLoadInEnvironment()) return Promise.resolve(null)

    const url = glbFilename.startsWith('/') ? glbFilename : `${this.baseUrl}/${glbFilename}`
    const loadScene =
      this.customLoadGltf ??
      (async (targetUrl: string) => {
        if (!this.gltfLoader) {
          this.gltfLoader = new GLTFLoader()
        }
        const gltf = await this.gltfLoader.loadAsync(targetUrl)
        return gltf.scene
      })

    const promise = Promise.all([loadScene(url), this.loadPaletteAtlas()])
      .then(([sceneRoot, atlas]) => {
        if (this.disposed || !atlas) {
          disposeObjectSubtreeResources(sceneRoot)
          return null
        }
        const bindRes = bindLoadedGlbToGhibliPipeline(sceneRoot, atlas, {
          sharedUniforms: this.sharedUniforms,
          ...bindOptions,
        })
        for (const m of bindRes.swappedMaterials) {
          this.ownedMaterials.add(m)
        }
        sceneRoot.userData.__ghibliPrototypeKey = glbFilename
        this.resolvedPrototypes.set(glbFilename, sceneRoot)
        return sceneRoot
      })
      .catch(() => null)

    this.prototypePromises.set(glbFilename, promise)
    return promise
  }

  public async hydratePrototypeClone(
    glbFilename: string,
    options?: HydrateGlbOptions
  ): Promise<THREE.Object3D | null> {
    const proto = await this.loadPrototype(glbFilename, options)
    if (!proto || this.disposed) return null
    const clone = proto.clone(true)
    clone.userData.__ghibliSharedPrototypeClone = true
    clone.userData.__ghibliPrototypeKey = glbFilename
    if (options?.cloneMaterials) {
      clone.userData.__ghibliClonedMaterials = true
      const mapCache = new Map<THREE.Material, THREE.Material>()
      clone.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          const orig = node.material
          if (!Array.isArray(orig) && orig) {
            let clonedMat = mapCache.get(orig)
            if (!clonedMat) {
              const nextMat = orig.clone()
              nextMat.defines = { ...(orig.defines ?? {}) }
              nextMat.userData = { ...orig.userData }
              delete nextMat.userData.__ghibliHooked
              delete nextMat.userData.__ghibliPackedHooked
              enforceGhibliGouacheMaterial(nextMat, this.sharedUniforms)
              mapCache.set(orig, nextMat)
              clonedMat = nextMat
            }
            node.material = clonedMat
          }
        }
      })
    }
    return clone
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true

    const geoms = new Set<THREE.BufferGeometry>()
    for (const proto of this.resolvedPrototypes.values()) {
      proto.traverse((node) => {
        if (node instanceof THREE.Mesh && node.geometry) {
          geoms.add(node.geometry)
        }
      })
    }
    for (const g of geoms) g.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    this.ownedMaterials.clear()
    this.resolvedPrototypes.clear()
    this.prototypePromises.clear()

    if (this.resolvedAtlas) {
      this.resolvedAtlas.dispose()
      this.resolvedAtlas = null
    }
    this.paletteAtlasPromise = null
  }
}

const _sharedRegistries = new WeakMap<GhibliShaderUniforms, SharedGlbAssetRegistry>()
let _defaultRegistry: SharedGlbAssetRegistry | null = null

export function getSharedGlbAssetRegistry(
  sharedUniforms?: GhibliShaderUniforms
): SharedGlbAssetRegistry {
  if (!sharedUniforms) {
    if (!_defaultRegistry || _defaultRegistry.isDisposed()) {
      _defaultRegistry = new SharedGlbAssetRegistry()
    }
    return _defaultRegistry
  }
  let reg = _sharedRegistries.get(sharedUniforms)
  if (!reg || reg.isDisposed()) {
    reg = new SharedGlbAssetRegistry({ sharedUniforms })
    _sharedRegistries.set(sharedUniforms, reg)
  }
  return reg
}
