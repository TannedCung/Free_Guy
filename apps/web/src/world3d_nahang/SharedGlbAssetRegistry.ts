import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { GHIBLI_KIT_BASE_URL as ENV_GHIBLI_KIT_BASE_URL } from '../config/env'
import {
  bindLoadedGlbToGhibliPipeline,
  enforceGhibliGouacheMaterial,
  type BindLoadedGlbOptions,
  type GhibliShaderUniforms,
} from './GhibliMaterials'
import {
  bindAaaGlbToGhibliPipeline,
  cloneAaaPrototype,
  createAaaAnimationController,
  isAaaGltf,
  isAaaPbrMaterial,
  isGltfLike,
  setAaaClips,
  type AaaAnimationController,
  type AaaMotionState,
  type GltfLike,
} from './AaaGlbRuntime'

export const GHIBLI_KIT_BASE_URL = ENV_GHIBLI_KIT_BASE_URL
export const KAZUO_OGA_PALETTE_ATLAS_URL = `${GHIBLI_KIT_BASE_URL}/KazuoOgaPaletteAtlas.png`

export interface SharedGlbRegistryOptions {
  baseUrl?: string
  paletteAtlasUrl?: string
  sharedUniforms?: GhibliShaderUniforms
  /** Optional custom texture loader (mainly for unit tests) */
  loadTexture?: (url: string) => Promise<THREE.Texture>
  /** Optional custom glTF scene loader (mainly for unit tests) */
  loadGltfScene?: (url: string) => Promise<THREE.Object3D | GltfLike>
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
  const ctrl = _animCtrlByClone.get(root)
  if (ctrl) {
    ctrl.dispose()
    _animCtrlByClone.delete(root)
    const owner = _animOwnerByClone.get(root)
    owner?.unregisterAnimationController(ctrl)
    _animOwnerByClone.delete(root)
  }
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

const _animCtrlByClone = new WeakMap<THREE.Object3D, AaaAnimationController>()
const _animOwnerByClone = new WeakMap<THREE.Object3D, SharedGlbAssetRegistry>()

export function getHydratedCloneAnimationController(
  clone: THREE.Object3D | null | undefined
): AaaAnimationController | null {
  if (!clone) return null
  return _animCtrlByClone.get(clone) ?? null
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
  private readonly customLoadGltf?: (url: string) => Promise<THREE.Object3D | GltfLike>
  private readonly allowInJsdom: boolean

  private gltfLoader: GLTFLoader | null = null
  private textureLoader: THREE.TextureLoader | null = null
  private paletteAtlasPromise: Promise<THREE.Texture | null> | null = null
  private resolvedAtlas: THREE.Texture | null = null
  private readonly prototypePromises = new Map<string, Promise<THREE.Object3D | null>>()
  private readonly resolvedPrototypes = new Map<string, THREE.Object3D>()
  private readonly ownedMaterials = new Set<THREE.Material>()
  private readonly ownedTextures = new Set<THREE.Texture>()
  private readonly activeAnimControllers = new Set<AaaAnimationController>()
  private readonly animControllerAccumDt = new WeakMap<AaaAnimationController, number>()
  private animFrameTick = 0
  private readonly animWorldPosScratch = new THREE.Vector3()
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
    const loadGltf: (targetUrl: string) => Promise<THREE.Object3D | GltfLike> =
      this.customLoadGltf ??
      (async (targetUrl: string) => {
        if (!this.gltfLoader) {
          this.gltfLoader = new GLTFLoader()
        }
        return this.gltfLoader.loadAsync(targetUrl) as unknown as GltfLike
      })

    const promise = loadGltf(url)
      .then(async (loaded) => {
        const sceneRoot = isGltfLike(loaded) ? loaded.scene : loaded
        const animations = isGltfLike(loaded) ? loaded.animations : undefined
        if (this.disposed) {
          disposeObjectSubtreeResources(sceneRoot)
          return null
        }

        if (isAaaGltf(loaded)) {
          const aaaRes = bindAaaGlbToGhibliPipeline(sceneRoot, {
            sharedUniforms: this.sharedUniforms,
            castShadow: bindOptions?.castShadow,
            receiveShadow: bindOptions?.receiveShadow,
          })
          for (const m of aaaRes.materials) this.ownedMaterials.add(m)
          for (const t of aaaRes.textures) this.ownedTextures.add(t)
          setAaaClips(sceneRoot, animations)
          sceneRoot.userData.__fgAaaPrototype = true
          sceneRoot.userData.__ghibliPrototypeKey = glbFilename
          this.resolvedPrototypes.set(glbFilename, sceneRoot)
          return sceneRoot
        }

        const atlas = await this.loadPaletteAtlas()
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
    const clone = proto.userData?.__fgAaaPrototype ? cloneAaaPrototype(proto) : proto.clone(true)
    clone.userData.__ghibliSharedPrototypeClone = true
    clone.userData.__ghibliPrototypeKey = glbFilename
    if (proto.userData?.__fgAaaPrototype) {
      clone.userData.__fgAaaPrototype = true
    }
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
              if (!isAaaPbrMaterial(orig)) {
                delete nextMat.userData.__ghibliHooked
                delete nextMat.userData.__ghibliPackedHooked
                enforceGhibliGouacheMaterial(nextMat, this.sharedUniforms)
              }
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

  public registerAnimationController(ctrl: AaaAnimationController): void {
    if (this.disposed) {
      ctrl.dispose()
      return
    }
    this.activeAnimControllers.add(ctrl)
  }

  public unregisterAnimationController(ctrl: AaaAnimationController): void {
    this.activeAnimControllers.delete(ctrl)
  }

  public updateAnimations(deltaSeconds: number, cameraPos?: THREE.Vector3 | null): void {
    if (this.disposed || deltaSeconds <= 0 || this.activeAnimControllers.size === 0) return
    const clamped = Math.min(deltaSeconds, 0.1)
    this.animFrameTick = (this.animFrameTick + 1) & 0x3fff
    let idx = 0
    for (const ctrl of this.activeAnimControllers) {
      idx++
      const rootObj = ctrl.mixer.getRoot() as THREE.Object3D | null
      if (rootObj) {
        let cur: THREE.Object3D | null = rootObj
        let hidden = false
        while (cur) {
          if (!cur.visible) {
            hidden = true
            break
          }
          cur = cur.parent
        }
        if (hidden) continue
        if (cameraPos) {
          rootObj.getWorldPosition(this.animWorldPosScratch)
          const distSq = cameraPos.distanceToSquared(this.animWorldPosScratch)
          if (distSq > 240 * 240) {
            continue
          }
          if (distSq > 140 * 140) {
            const acc = Math.min(0.25, (this.animControllerAccumDt.get(ctrl) ?? 0) + clamped)
            if (((this.animFrameTick + idx) & 3) !== 0) {
              this.animControllerAccumDt.set(ctrl, acc)
              continue
            }
            this.animControllerAccumDt.set(ctrl, 0)
            ctrl.update(acc)
            continue
          }
          if (distSq > 65 * 65) {
            const acc = Math.min(0.2, (this.animControllerAccumDt.get(ctrl) ?? 0) + clamped)
            if (((this.animFrameTick + idx) & 1) !== 0) {
              this.animControllerAccumDt.set(ctrl, acc)
              continue
            }
            this.animControllerAccumDt.set(ctrl, 0)
            ctrl.update(acc)
            continue
          }
        }
      }
      const prevAcc = this.animControllerAccumDt.get(ctrl) ?? 0
      if (prevAcc > 0) {
        this.animControllerAccumDt.set(ctrl, 0)
        ctrl.update(Math.min(0.15, clamped + prevAcc))
      } else {
        ctrl.update(clamped)
      }
    }
  }

  public getActiveAnimationCount(): number {
    return this.activeAnimControllers.size
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true

    for (const ctrl of this.activeAnimControllers) {
      ctrl.dispose()
    }
    this.activeAnimControllers.clear()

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
    for (const t of this.ownedTextures) t.dispose()
    this.ownedMaterials.clear()
    this.ownedTextures.clear()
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

export interface HydrateAaaLandmarkOptions {
  registry?: SharedGlbAssetRegistry
  sharedUniforms?: GhibliShaderUniforms
  /** Mount parent (defaults to `root`) */
  mountParent?: THREE.Object3D
  /** Procedural children to hide once AAA GLB mounts (defaults to all pre-existing children of `mountParent`) */
  proceduralNodesToHide?: readonly THREE.Object3D[]
  /** When false, keeps procedural children visible (e.g., for additive detail overlays) */
  hideProceduralChildren?: boolean
  position?: readonly [number, number, number]
  rotationY?: number
  scale?: number | readonly [number, number, number]
  /** Optional initial motion state or clip name to auto-play via AnimationMixer */
  autoPlayMotion?: AaaMotionState | string
  /** Optional disposal guard */
  isDisposed?: () => boolean
  /** Optional callback after the AAA clone mounts */
  onHydrated?: (glbClone: THREE.Object3D, animController: AaaAnimationController | null) => void
}

/**
 * Non-blocking AAA GLB upgrade for any procedural landmark, building, boat, or fauna group.
 *  - Renders synchronous procedural fallback immediately on frame 0.
 *  - Hydrates `glbFilename` and ONLY swaps when the loaded GLB carries the AAA marker
 *    (`__fgAaaPrototype`), preserving 100% backward compatibility when AAA assets are absent.
 *  - Automatically attaches + registers an `AaaAnimationController` when embedded clips exist.
 */
export function hydrateAaaLandmarkGroup(
  root: THREE.Object3D,
  glbFilename: string,
  options?: HydrateAaaLandmarkOptions
): Promise<THREE.Object3D | null> {
  const mountParent = options?.mountParent ?? root
  const preExistingChildren =
    options?.proceduralNodesToHide ?? mountParent.children.slice()
  const registry = options?.registry ?? getSharedGlbAssetRegistry(options?.sharedUniforms)

  const promise = registry
    .hydratePrototypeClone(glbFilename)
    .then((glbClone) => {
      if (!glbClone) return null
      if (
        !glbClone.userData?.__fgAaaPrototype ||
        root.userData?.__aaaDisposed ||
        options?.isDisposed?.()
      ) {
        disposeHydratedGlbClone(glbClone)
        return null
      }

      if (options?.hideProceduralChildren !== false) {
        for (let i = 0; i < preExistingChildren.length; i++) {
          const child = preExistingChildren[i]
          if (child && !child.name.endsWith('Socket')) {
            child.visible = false
          }
        }
      }

      if (options?.position) {
        glbClone.position.set(options.position[0], options.position[1], options.position[2])
      }
      if (options?.rotationY !== undefined) {
        glbClone.rotation.y = options.rotationY
      }
      if (options?.scale !== undefined) {
        if (typeof options.scale === 'number') {
          glbClone.scale.setScalar(options.scale)
        } else {
          glbClone.scale.set(options.scale[0], options.scale[1], options.scale[2])
        }
      }

      glbClone.name = `AAA_${glbFilename.replace(/\.glb$/i, '')}`
      mountParent.add(glbClone)

      const animCtrl = createAaaAnimationController(glbClone)
      if (animCtrl) {
        _animCtrlByClone.set(glbClone, animCtrl)
        _animOwnerByClone.set(glbClone, registry)
        registry.registerAnimationController(animCtrl)
        const auto = options?.autoPlayMotion ?? 'idle'
        if (auto === 'idle' || auto === 'move' || auto === 'action') {
          animCtrl.setMotionState(auto, 0)
        } else {
          animCtrl.play(auto, 0)
        }
      }

      root.userData.__aaaGlbClone = glbClone
      root.userData.__aaaHydrated = true
      options?.onHydrated?.(glbClone, animCtrl)
      return glbClone
    })
    .catch(() => null)

  root.userData.__aaaHydrationPromise = promise
  return promise
}
