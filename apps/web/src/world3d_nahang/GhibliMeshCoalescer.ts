import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  createGhibliGouacheMaterial,
  type GhibliShaderUniforms,
} from './GhibliMaterials'

export interface CoalesceStaticGouacheOptions {
  /** Direct mesh instances to keep separate (e.g., eyelid meshes animated directly rather than via a parent Group). */
  excludeObjects?: ReadonlySet<THREE.Object3D>
  /** Materials to keep separate (e.g., nocturnal emissive materials registered for twilight glow). */
  protectedMaterials?: ReadonlySet<THREE.Material>
  /** Shared live Ghibli shader uniforms bound onto coalesced vertex-colored gouache materials. */
  sharedUniforms?: GhibliShaderUniforms
  /** Optional arrays collecting newly created BufferGeometries and Materials for deterministic disposal. */
  extraGeometries?: THREE.BufferGeometry[]
  extraMaterials?: THREE.Material[]
  /** Optional shared material cache reused across multiple coalesceStaticGouacheLeafMeshes calls. */
  sharedMaterialCache?: Map<string, THREE.MeshStandardMaterial>
  /** When true, excluded objects skip traversal of their entire subtree (for animated hero pivots). */
  skipExcludedSubtrees?: boolean
  /**
   * When true, recursively traverses static descendants under `root`, transforming eligible leaf
   * meshes into `root`-local space via `inv(root.matrixWorld) * mesh.matrixWorld` and merging onto `root`.
   */
  flattenStaticSubtree?: boolean
  /**
   * When true (for `'balanced'`/`'fast'` articulated character & fauna bone flattening), samples
   * procedural `CanvasTexture`/`DataTexture` fabric/fur maps and low non-nocturnal emissives
   * (`<= 0.25`) into vertex colors so all sub-meshes on a bone collapse into a single draw call.
   */
  bakeProceduralMapsAndLowEmissive?: boolean
  /**
   * When true, folds low non-nocturnal emissives (`<= 0.25`) into vertex colors while keeping
   * procedural/canvas textures untouched.
   */
  bakeLowEmissive?: boolean
  /**
   * When true (e.g., `'balanced'` articulated character/fauna bones), merges `THREE.FrontSide`
   * closed-limb meshes into the bone's `THREE.DoubleSide` bucket (leaving `THREE.BackSide` separate).
   */
  mergeFrontWithDoubleSide?: boolean
  /** When true, removes empty non-excluded `THREE.Group` shells left behind after flattening. */
  pruneEmptyGroups?: boolean
  /** When true, marks newly created coalesced meshes as static (`matrixAutoUpdate = false`). */
  freezeStaticMatrices?: boolean
  /** Optional set collecting geometries from removed leaf meshes for safe deferred disposal. */
  replacedGeometries?: Set<THREE.BufferGeometry>
}

const _tmpNormMat = new THREE.Matrix3()
const _tmpVec = new THREE.Vector3()
const _tmpNorm = new THREE.Vector3()
const _tmpInvRoot = new THREE.Matrix4()
const _tmpRelMat = new THREE.Matrix4()
const _tmpTexColor = new THREE.Color()
const _blackColor = new THREE.Color(0x000000)

interface CachedTexturePixels {
  data: Uint8Array | Uint8ClampedArray
  width: number
  height: number
  flipY: boolean
  isSrgb: boolean
}

const _proceduralTexPixelCache = new WeakMap<THREE.Texture, CachedTexturePixels | null>()

function getProceduralTexturePixels(tex: THREE.Texture | null): CachedTexturePixels | null {
  if (!tex) return null
  if (_proceduralTexPixelCache.has(tex)) {
    return _proceduralTexPixelCache.get(tex) ?? null
  }
  let res: CachedTexturePixels | null = null
  const isSrgb = tex.colorSpace === THREE.SRGBColorSpace
  if (tex instanceof THREE.DataTexture) {
    const img = tex.image as { data?: Uint8Array | Uint8ClampedArray; width?: number; height?: number } | null
    if (img?.data && img.width && img.height) {
      res = {
        data: img.data,
        width: img.width,
        height: img.height,
        flipY: tex.flipY,
        isSrgb,
      }
    }
  } else if (tex instanceof THREE.CanvasTexture) {
    const canvas = tex.image as HTMLCanvasElement | null
    if (canvas && canvas.width > 0 && canvas.height > 0 && typeof canvas.getContext === 'function') {
      try {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
          res = {
            data: imgData.data,
            width: canvas.width,
            height: canvas.height,
            flipY: tex.flipY,
            isSrgb,
          }
        }
      } catch {
        res = null
      }
    }
  }
  _proceduralTexPixelCache.set(tex, res)
  return res
}

function isProtectedOrNonCoalescibleMesh(
  obj: THREE.Object3D,
  protectedMaterials?: ReadonlySet<THREE.Material>,
  bakeProceduralMapsAndLowEmissive = false,
  bakeLowEmissive = false,
): boolean {
  if (!(obj instanceof THREE.Mesh)) return false
  if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) return true
  if (obj.userData?.dynamicMesh) return true
  if (Array.isArray(obj.material) || !obj.material) return true
  const mat = obj.material
  if (!(mat instanceof THREE.MeshStandardMaterial)) return true
  if (protectedMaterials?.has(mat)) return true
  if (mat.userData?.__ghibliPackedHooked) return true
  if (mat.alphaMap) return true
  if (mat.map) {
    if (!bakeProceduralMapsAndLowEmissive || !getProceduralTexturePixels(mat.map)) {
      return true
    }
  }
  if (mat.transparent || mat.opacity < 0.999 || mat.alphaTest > 0) return true
  if (mat.emissiveIntensity > 0 && !mat.emissive.equals(_blackColor)) {
    if ((!bakeProceduralMapsAndLowEmissive && !bakeLowEmissive) || mat.emissiveIntensity > 0.25) {
      return true
    }
  }
  return false
}

function isSameMaterialTexturedMergeCandidate(
  obj: THREE.Object3D,
  excludeObjects?: ReadonlySet<THREE.Object3D>,
  protectedMaterials?: ReadonlySet<THREE.Material>,
): obj is THREE.Mesh & { material: THREE.MeshStandardMaterial } {
  if (!(obj instanceof THREE.Mesh)) return false
  if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) return false
  if (obj.children.length > 0) return false
  if (!obj.visible) return false
  if (excludeObjects?.has(obj)) return false
  if (obj.userData?.dynamicMesh) return false
  const geom = obj.geometry
  if (!geom || !geom.attributes.position) return false
  if (Array.isArray(obj.material) || !obj.material) return false
  const mat = obj.material
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false
  if (protectedMaterials?.has(mat)) return false
  if (mat.userData?.__ghibliPackedHooked) return false
  if (!mat.map && !mat.alphaMap) return false
  if (mat.transparent || mat.opacity < 0.999 || mat.alphaTest > 0) return false
  if (mat.emissiveIntensity > 0 && !mat.emissive.equals(_blackColor)) return false
  return true
}

function mergeSameMaterialTexturedBucketsIntoTarget(
  target: THREE.Object3D,
  texBuckets: Map<string, Array<{ mesh: THREE.Mesh & { material: THREE.MeshStandardMaterial }; relMatrix: THREE.Matrix4 }>>,
  extraGeometries?: THREE.BufferGeometry[],
  freezeStaticMatrices = false,
  replacedGeometries?: Set<THREE.BufferGeometry>,
): number {
  let removed = 0
  texBuckets.forEach((entries) => {
    if (entries.length < 2) return
    const prepared: THREE.BufferGeometry[] = []
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]
      const g = e.mesh.geometry.clone()
      g.applyMatrix4(e.relMatrix)
      if (!g.attributes.normal) g.computeVertexNormals()
      // Ensure every bucket member is indexed so merged output preserves GPU post-transform vertex cache
      if (!g.index) {
        const count = g.attributes.position.count
        const seq = count <= 65535 ? new Uint16Array(count) : new Uint32Array(count)
        for (let k = 0; k < count; k++) seq[k] = k
        g.setIndex(new THREE.BufferAttribute(seq, 1))
      }
      prepared.push(g)
    }

    const baseAttrNames = Object.keys(prepared[0].attributes)
    const sharedAttrs = baseAttrNames.filter((attrName) => {
      const refAttr = prepared[0].attributes[attrName]
      for (let j = 1; j < prepared.length; j++) {
        const other = prepared[j].attributes[attrName]
        if (!other || other.itemSize !== refAttr.itemSize || other.normalized !== refAttr.normalized) {
          return false
        }
      }
      return true
    })

    if (sharedAttrs.includes('position')) {
      for (let i = 0; i < prepared.length; i++) {
        const g = prepared[i]
        for (const attrName of Object.keys(g.attributes)) {
          if (!sharedAttrs.includes(attrName)) g.deleteAttribute(attrName)
        }
      }
      const mergedGeo = mergeGeometries(prepared, false)
      if (mergedGeo) {
        mergedGeo.computeBoundingBox()
        mergedGeo.computeBoundingSphere()
        extraGeometries?.push(mergedGeo)
        const refMesh = entries[0].mesh
        const mergedMesh = new THREE.Mesh(mergedGeo, refMesh.material)
        mergedMesh.name = `${target.name || 'group'}_tex_coalesced`
        mergedMesh.castShadow = entries.some((e) => e.mesh.castShadow)
        mergedMesh.receiveShadow = entries.some((e) => e.mesh.receiveShadow)
        if (freezeStaticMatrices) {
          mergedMesh.updateMatrix()
          mergedMesh.matrixAutoUpdate = false
        }
        for (let i = 0; i < entries.length; i++) {
          replacedGeometries?.add(entries[i].mesh.geometry)
          entries[i].mesh.removeFromParent()
        }
        target.add(mergedMesh)
        removed += entries.length - 1
      }
    }

    for (let i = 0; i < prepared.length; i++) {
      prepared[i].dispose()
    }
  })
  return removed
}

function isEligibleStaticLeafMesh(
  obj: THREE.Object3D,
  excludeObjects?: ReadonlySet<THREE.Object3D>,
  protectedMaterials?: ReadonlySet<THREE.Material>,
  bakeProceduralMapsAndLowEmissive = false,
  bakeLowEmissive = false,
): obj is THREE.Mesh & { material: THREE.MeshStandardMaterial } {
  if (!(obj instanceof THREE.Mesh)) return false
  if (obj.children.length > 0) return false
  if (!obj.visible) return false
  if (excludeObjects?.has(obj)) return false
  if (
    isProtectedOrNonCoalescibleMesh(
      obj,
      protectedMaterials,
      bakeProceduralMapsAndLowEmissive,
      bakeLowEmissive,
    )
  ) {
    return false
  }

  const geom = obj.geometry
  if (!geom || !geom.attributes.position) return false

  const mat = obj.material as THREE.MeshStandardMaterial
  if (mat.roughness < 0.74 || mat.metalness > 0.08) return false

  return true
}

function buildVertexColoredTransformedGeo(
  mesh: THREE.Mesh,
  mat: THREE.MeshStandardMaterial,
  transformMatrix?: THREE.Matrix4,
  bakeProceduralMapsAndLowEmissive = false,
  bakeLowEmissive = false,
): {
  pos: Float32Array
  norm: Float32Array
  col: Float32Array
  idx: Uint32Array
  vertCount: number
  indexCount: number
} | null {
  if (!transformMatrix) {
    mesh.updateMatrix()
  }
  const rawGeo = mesh.geometry
  const posAttr = rawGeo.getAttribute('position')
  if (!posAttr || posAttr.count === 0) {
    return null
  }

  let normAttr = rawGeo.getAttribute('normal')
  let computedNormalsGeo: THREE.BufferGeometry | null = null
  if (!normAttr) {
    computedNormalsGeo = rawGeo.clone()
    computedNormalsGeo.computeVertexNormals()
    normAttr = computedNormalsGeo.getAttribute('normal')
  }

  const activeGeo = computedNormalsGeo ?? rawGeo
  const existingColorAttr = activeGeo.getAttribute('color')
  const hasExistingColor = Boolean(mat.vertexColors && existingColorAttr)
  const texPixels =
    bakeProceduralMapsAndLowEmissive && mat.map ? getProceduralTexturePixels(mat.map) : null
  const uvAttr = texPixels ? activeGeo.getAttribute('uv') : undefined

  const vertCount = posAttr.count
  const posOut = new Float32Array(vertCount * 3)
  const normOut = new Float32Array(vertCount * 3)
  const colOut = new Float32Array(vertCount * 3)

  const m = transformMatrix ?? mesh.matrix
  const flipWinding = m.determinant() < 0
  _tmpNormMat.getNormalMatrix(m)

  const mr = mat.color.r
  const mg = mat.color.g
  const mb = mat.color.b
  const bakeEmissive =
    (bakeProceduralMapsAndLowEmissive || bakeLowEmissive) &&
    mat.emissiveIntensity > 0 &&
    !mat.emissive.equals(_blackColor)
  const er = bakeEmissive ? mat.emissive.r * mat.emissiveIntensity : 0
  const eg = bakeEmissive ? mat.emissive.g * mat.emissiveIntensity : 0
  const eb = bakeEmissive ? mat.emissive.b * mat.emissiveIntensity : 0

  for (let i = 0; i < vertCount; i++) {
    const o3 = i * 3

    _tmpVec.fromBufferAttribute(posAttr, i).applyMatrix4(m)
    posOut[o3] = _tmpVec.x
    posOut[o3 + 1] = _tmpVec.y
    posOut[o3 + 2] = _tmpVec.z

    if (normAttr) {
      _tmpNorm.fromBufferAttribute(normAttr, i).applyMatrix3(_tmpNormMat).normalize()
      if (!Number.isFinite(_tmpNorm.x)) _tmpNorm.set(0, 1, 0)
    } else {
      _tmpNorm.set(0, 1, 0)
    }
    normOut[o3] = _tmpNorm.x
    normOut[o3 + 1] = _tmpNorm.y
    normOut[o3 + 2] = _tmpNorm.z

    let tr = 1.0
    let tg = 1.0
    let tb = 1.0
    if (texPixels && uvAttr) {
      const u = ((uvAttr.getX(i) % 1) + 1) % 1
      const v = ((uvAttr.getY(i) % 1) + 1) % 1
      const px = Math.min(texPixels.width - 1, Math.max(0, Math.floor(u * texPixels.width)))
      const py = Math.min(
        texPixels.height - 1,
        Math.max(0, Math.floor((texPixels.flipY ? 1 - v : v) * texPixels.height)),
      )
      const pIdx = (py * texPixels.width + px) * 4
      _tmpTexColor.setRGB(
        texPixels.data[pIdx] / 255,
        texPixels.data[pIdx + 1] / 255,
        texPixels.data[pIdx + 2] / 255,
        texPixels.isSrgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace,
      )
      tr = _tmpTexColor.r
      tg = _tmpTexColor.g
      tb = _tmpTexColor.b
    }

    if (hasExistingColor && existingColorAttr) {
      colOut[o3] = Math.min(1, mr * tr * existingColorAttr.getX(i) + er)
      colOut[o3 + 1] = Math.min(1, mg * tg * existingColorAttr.getY(i) + eg)
      colOut[o3 + 2] = Math.min(1, mb * tb * existingColorAttr.getZ(i) + eb)
    } else {
      colOut[o3] = Math.min(1, mr * tr + er)
      colOut[o3 + 1] = Math.min(1, mg * tg + eg)
      colOut[o3 + 2] = Math.min(1, mb * tb + eb)
    }
  }

  // Preserve indexing (100% indexed output -> 2-3x smaller GPU VBOs & intact post-transform vertex cache)
  const rawIndex = rawGeo.index
  const indexCount = rawIndex ? rawIndex.count : vertCount
  const idxOut = new Uint32Array(indexCount)
  if (rawIndex) {
    const srcIdx = rawIndex.array
    if (flipWinding) {
      for (let i = 0; i + 2 < indexCount; i += 3) {
        idxOut[i] = srcIdx[i]
        idxOut[i + 1] = srcIdx[i + 2]
        idxOut[i + 2] = srcIdx[i + 1]
      }
    } else {
      for (let i = 0; i < indexCount; i++) {
        idxOut[i] = srcIdx[i]
      }
    }
  } else if (flipWinding) {
    for (let i = 0; i + 2 < indexCount; i += 3) {
      idxOut[i] = i
      idxOut[i + 1] = i + 2
      idxOut[i + 2] = i + 1
    }
  } else {
    for (let i = 0; i < indexCount; i++) {
      idxOut[i] = i
    }
  }

  if (computedNormalsGeo) computedNormalsGeo.dispose()

  return { pos: posOut, norm: normOut, col: colOut, idx: idxOut, vertCount, indexCount }
}

type CoalescibleMesh = THREE.Mesh & { material: THREE.MeshStandardMaterial }

function mergeBucketsIntoTarget(
  target: THREE.Object3D,
  buckets: Map<string, CoalescibleMesh[]>,
  getTransformMatrix: ((mesh: CoalescibleMesh) => THREE.Matrix4 | undefined) | undefined,
  getSharedVertexColorMat: (
    side: THREE.Side,
    flatShading: boolean,
  ) => THREE.MeshStandardMaterial,
  extraGeometries?: THREE.BufferGeometry[],
  bakeProceduralMapsAndLowEmissive = false,
  bakeLowEmissive = false,
  mergeFrontWithDoubleSide = false,
  freezeStaticMatrices = false,
  replacedGeometries?: Set<THREE.BufferGeometry>,
): number {
  let mergedMeshesRemoved = 0

  buckets.forEach((bucket) => {
    if (bucket.length < 2) return

    const parts: Array<{
      pos: Float32Array
      norm: Float32Array
      col: Float32Array
      idx: Uint32Array
      vertCount: number
      indexCount: number
    }> = []
    let totalVerts = 0
    let totalIndices = 0
    for (let i = 0; i < bucket.length; i++) {
      const m = bucket[i]
      const baked = buildVertexColoredTransformedGeo(
        m,
        m.material,
        getTransformMatrix ? getTransformMatrix(m) : undefined,
        bakeProceduralMapsAndLowEmissive,
        bakeLowEmissive,
      )
      if (!baked) continue
      parts.push(baked)
      totalVerts += baked.vertCount
      totalIndices += baked.indexCount
    }
    if (parts.length < 2 || totalVerts === 0 || totalIndices === 0) return

    const mergedPos = new Float32Array(totalVerts * 3)
    const mergedNorm = new Float32Array(totalVerts * 3)
    const mergedCol = new Float32Array(totalVerts * 3)
    const mergedIdx =
      totalVerts <= 65535 ? new Uint16Array(totalIndices) : new Uint32Array(totalIndices)
    let offsetVerts = 0
    let offsetIdx = 0
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]
      const offsetFloats = offsetVerts * 3
      mergedPos.set(p.pos, offsetFloats)
      mergedNorm.set(p.norm, offsetFloats)
      mergedCol.set(p.col, offsetFloats)
      const pIdx = p.idx
      for (let k = 0; k < p.indexCount; k++) {
        mergedIdx[offsetIdx + k] = pIdx[k] + offsetVerts
      }
      offsetVerts += p.vertCount
      offsetIdx += p.indexCount
    }

    const mergedGeo = new THREE.BufferGeometry()
    mergedGeo.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3))
    mergedGeo.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3))
    mergedGeo.setAttribute('color', new THREE.BufferAttribute(mergedCol, 3))
    mergedGeo.setIndex(new THREE.BufferAttribute(mergedIdx, 1))
    mergedGeo.computeBoundingBox()
    mergedGeo.computeBoundingSphere()
    extraGeometries?.push(mergedGeo)

    const refMat = bucket[0].material
    const targetSide =
      mergeFrontWithDoubleSide &&
      refMat.side !== THREE.BackSide &&
      bucket.some((m) => m.material.side === THREE.DoubleSide)
        ? THREE.DoubleSide
        : refMat.side
    const sharedMat = getSharedVertexColorMat(targetSide, Boolean(refMat.flatShading))
    const mergedMesh = new THREE.Mesh(mergedGeo, sharedMat)
    mergedMesh.name = `${target.name || 'group'}_coalesced`
    mergedMesh.castShadow = bucket.some((m) => m.castShadow)
    mergedMesh.receiveShadow = bucket.some((m) => m.receiveShadow)
    if (freezeStaticMatrices) {
      mergedMesh.updateMatrix()
      mergedMesh.matrixAutoUpdate = false
    }

    for (let i = 0; i < bucket.length; i++) {
      replacedGeometries?.add(bucket[i].geometry)
      bucket[i].removeFromParent()
    }
    target.add(mergedMesh)
    mergedMeshesRemoved += bucket.length - 1
  })

  return mergedMeshesRemoved
}

function pruneEmptyUnexcludedGroups(
  root: THREE.Object3D,
  excludeObjects?: ReadonlySet<THREE.Object3D>,
): void {
  const walk = (node: THREE.Object3D): void => {
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i]
      if (excludeObjects?.has(child)) continue
      walk(child)
      if (child.type === 'Group' && child.children.length === 0) {
        node.remove(child)
      }
    }
  }
  walk(root)
}

/**
 * Merges sibling static, opaque, untextured Kazuo Oga matte gouache leaf `THREE.Mesh`es within each
 * `THREE.Group` (bone/joint/sub-assembly pivot) into single vertex-colored draw calls without moving or
 * altering any `THREE.Group` transforms or directly excluded meshes.
 *
 * When `opts.flattenStaticSubtree` is true, recursively traverses non-excluded descendants under `root`
 * and bakes them directly onto `root` via `inv(root.matrixWorld) * mesh.matrixWorld`.
 *
 * Call ONLY on runtime instances in scene assembly (never inside standalone studio unit-test constructors).
 */
export function coalesceStaticGouacheLeafMeshes(
  root: THREE.Object3D,
  opts?: CoalesceStaticGouacheOptions,
): number {
  const excludeObjects = opts?.excludeObjects
  const protectedMaterials = opts?.protectedMaterials
  const sharedUniforms = opts?.sharedUniforms
  const extraGeometries = opts?.extraGeometries
  const extraMaterials = opts?.extraMaterials
  const skipExcludedSubtrees = Boolean(opts?.skipExcludedSubtrees)
  const flattenStaticSubtree = Boolean(opts?.flattenStaticSubtree)
  const bakeProceduralMapsAndLowEmissive = Boolean(opts?.bakeProceduralMapsAndLowEmissive)
  const bakeLowEmissive = Boolean(opts?.bakeLowEmissive)
  const mergeFrontWithDoubleSide = Boolean(opts?.mergeFrontWithDoubleSide)
  const pruneEmptyGroups = Boolean(opts?.pruneEmptyGroups)
  const freezeStaticMatrices = Boolean(opts?.freezeStaticMatrices)
  const replacedGeometries = opts?.replacedGeometries

  const sharedMatCache =
    opts?.sharedMaterialCache ?? new Map<string, THREE.MeshStandardMaterial>()
  const getSharedVertexColorMat = (
    side: THREE.Side,
    flatShading: boolean,
  ): THREE.MeshStandardMaterial => {
    const key = `${side}|${flatShading ? 1 : 0}`
    let cached = sharedMatCache.get(key)
    if (!cached) {
      cached = createGhibliGouacheMaterial({
        name: `CoalescedGouacheVCol_${side}_${flatShading ? 'flat' : 'smooth'}`,
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.02,
        side,
        flatShading,
        sharedUniforms,
      })
      sharedMatCache.set(key, cached)
      extraMaterials?.push(cached)
    }
    return cached
  }

  if (flattenStaticSubtree) {
    root.updateWorldMatrix(true, true)
    if (Math.abs(root.matrixWorld.determinant()) < 1e-12) return 0
    _tmpInvRoot.copy(root.matrixWorld).invert()

    const buckets = new Map<string, CoalescibleMesh[]>()
    const texBuckets = new Map<
      string,
      Array<{ mesh: CoalescibleMesh; relMatrix: THREE.Matrix4 }>
    >()
    const collectSubtreeMeshes = (obj: THREE.Object3D): void => {
      if (obj !== root) {
        if (skipExcludedSubtrees && excludeObjects?.has(obj)) return
        if (!obj.visible) return
        if (obj.userData?.dynamicMesh) return
        if (
          isEligibleStaticLeafMesh(
            obj,
            excludeObjects,
            protectedMaterials,
            bakeProceduralMapsAndLowEmissive,
            bakeLowEmissive,
          )
        ) {
          const bucketSide =
            mergeFrontWithDoubleSide && obj.material.side === THREE.FrontSide
              ? THREE.DoubleSide
              : obj.material.side
          const key = `${bucketSide}|${obj.material.flatShading ? 1 : 0}`
          let list = buckets.get(key)
          if (!list) {
            list = []
            buckets.set(key, list)
          }
          list.push(obj)
          return
        }
        if (isSameMaterialTexturedMergeCandidate(obj, excludeObjects, protectedMaterials)) {
          const relMatrix = new THREE.Matrix4().multiplyMatrices(_tmpInvRoot, obj.matrixWorld)
          if (relMatrix.determinant() > 1e-12) {
            const g = obj.geometry
            const key = `${obj.material.uuid}|${g.attributes.uv ? 1 : 0}|${g.attributes.color ? 1 : 0}`
            let list = texBuckets.get(key)
            if (!list) {
              list = []
              texBuckets.set(key, list)
            }
            list.push({ mesh: obj, relMatrix })
          }
          return
        }
        if (
          isProtectedOrNonCoalescibleMesh(
            obj,
            protectedMaterials,
            bakeProceduralMapsAndLowEmissive,
            bakeLowEmissive,
          )
        ) {
          return
        }
      }
      for (let i = 0; i < obj.children.length; i++) {
        collectSubtreeMeshes(obj.children[i])
      }
    }
    collectSubtreeMeshes(root)

    let totalRemoved = mergeBucketsIntoTarget(
      root,
      buckets,
      (mesh) => _tmpRelMat.multiplyMatrices(_tmpInvRoot, mesh.matrixWorld),
      getSharedVertexColorMat,
      extraGeometries,
      bakeProceduralMapsAndLowEmissive,
      bakeLowEmissive,
      mergeFrontWithDoubleSide,
      freezeStaticMatrices,
      replacedGeometries,
    )
    totalRemoved += mergeSameMaterialTexturedBucketsIntoTarget(
      root,
      texBuckets,
      extraGeometries,
      freezeStaticMatrices,
      replacedGeometries,
    )
    if (pruneEmptyGroups) {
      pruneEmptyUnexcludedGroups(root, excludeObjects)
    }
    return totalRemoved
  }

  const groupsToProcess: THREE.Object3D[] = []
  const collectGroups = (obj: THREE.Object3D): void => {
    if (skipExcludedSubtrees && excludeObjects?.has(obj)) return
    if (obj.children.length >= 2) {
      groupsToProcess.push(obj)
    }
    for (let i = 0; i < obj.children.length; i++) {
      collectGroups(obj.children[i])
    }
  }
  collectGroups(root)

  let mergedMeshesRemoved = 0

  for (let gIdx = 0; gIdx < groupsToProcess.length; gIdx++) {
    const parent = groupsToProcess[gIdx]
    const buckets = new Map<string, CoalescibleMesh[]>()

    for (let c = 0; c < parent.children.length; c++) {
      const child = parent.children[c]
      if (!isEligibleStaticLeafMesh(child, excludeObjects, protectedMaterials)) continue
      const key = `${child.material.side}|${child.material.flatShading ? 1 : 0}`
      let list = buckets.get(key)
      if (!list) {
        list = []
        buckets.set(key, list)
      }
      list.push(child)
    }

    mergedMeshesRemoved += mergeBucketsIntoTarget(
      parent,
      buckets,
      undefined,
      getSharedVertexColorMat,
      extraGeometries,
      false,
      false,
      false,
      freezeStaticMatrices,
      replacedGeometries,
    )
  }

  if (pruneEmptyGroups) {
    pruneEmptyUnexcludedGroups(root, excludeObjects)
  }
  return mergedMeshesRemoved
}

/**
 * Flattens static decorative sub-groups (e.g., `hatGroup`, `hairGroup`, `attireGroup`, `propGroup`)
 * directly below each articulated joint/bone pivot while excluding all sibling/child joints and
 * animated leaf meshes from merging across moving bone boundaries.
 */
export function coalesceBelowJoints(
  root: THREE.Object3D,
  jointRoots: ReadonlyArray<THREE.Object3D>,
  opts?: CoalesceStaticGouacheOptions,
): number {
  const allExcluded = new Set<THREE.Object3D>(opts?.excludeObjects)
  for (let i = 0; i < jointRoots.length; i++) {
    const joint = jointRoots[i]
    if (joint) allExcluded.add(joint)
  }

  const perJointOpts: CoalesceStaticGouacheOptions = {
    ...opts,
    excludeObjects: allExcluded,
    skipExcludedSubtrees: true,
    flattenStaticSubtree: true,
  }

  let totalRemoved = 0
  const visited = new Set<THREE.Object3D>()
  for (let i = 0; i < jointRoots.length; i++) {
    const joint = jointRoots[i]
    if (!joint || visited.has(joint)) continue
    visited.add(joint)
    totalRemoved += coalesceStaticGouacheLeafMeshes(joint, perJointOpts)
  }
  if (!visited.has(root)) {
    totalRemoved += coalesceStaticGouacheLeafMeshes(root, perJointOpts)
  }
  return totalRemoved
}

export interface CharacterJointRigLike {
  pelvisGroup?: THREE.Object3D | null
  spineGroup?: THREE.Object3D | null
  lumbarGroup?: THREE.Object3D | null
  thoracicGroup?: THREE.Object3D | null
  neckGroup?: THREE.Object3D | null
  headPivot?: THREE.Object3D | null
  eyeGroupL?: THREE.Object3D | null
  eyeGroupR?: THREE.Object3D | null
  pupilL?: THREE.Object3D | null
  pupilR?: THREE.Object3D | null
  eyelidL?: THREE.Object3D | null
  eyelidR?: THREE.Object3D | null
  eyebrowL?: THREE.Object3D | null
  eyebrowR?: THREE.Object3D | null
  jawGroup?: THREE.Object3D | null
  clavicleL?: THREE.Object3D | null
  clavicleR?: THREE.Object3D | null
  shoulderL?: THREE.Object3D | null
  shoulderR?: THREE.Object3D | null
  armL?: THREE.Object3D | null
  armR?: THREE.Object3D | null
  elbowL?: THREE.Object3D | null
  elbowR?: THREE.Object3D | null
  handL?: THREE.Object3D | null
  handR?: THREE.Object3D | null
  wristL?: THREE.Object3D | null
  wristR?: THREE.Object3D | null
  thumbPivotL?: THREE.Object3D | null
  thumbPivotR?: THREE.Object3D | null
  fingersPivotL?: THREE.Object3D | null
  fingersPivotR?: THREE.Object3D | null
  propPivotL?: THREE.Object3D | null
  propPivotR?: THREE.Object3D | null
  propPivot?: THREE.Object3D | null
  hipL?: THREE.Object3D | null
  hipR?: THREE.Object3D | null
  legL?: THREE.Object3D | null
  legR?: THREE.Object3D | null
  kneeL?: THREE.Object3D | null
  kneeR?: THREE.Object3D | null
  ankleL?: THREE.Object3D | null
  ankleR?: THREE.Object3D | null
  heelPivotL?: THREE.Object3D | null
  heelPivotR?: THREE.Object3D | null
  ballToePivotL?: THREE.Object3D | null
  ballToePivotR?: THREE.Object3D | null
  tunicHemFront?: THREE.Object3D | null
  tunicHemBack?: THREE.Object3D | null
  tunicSideL?: THREE.Object3D | null
  tunicSideR?: THREE.Object3D | null
  sashTailPivot?: THREE.Object3D | null
  hairTailL?: THREE.Object3D | null
  hairTailR?: THREE.Object3D | null
  tasselL?: THREE.Object3D | null
  tasselR?: THREE.Object3D | null
  necklaceTorquePivot?: THREE.Object3D | null
  backBasketPivot?: THREE.Object3D | null
}

const CHARACTER_JOINT_KEYS: ReadonlyArray<keyof CharacterJointRigLike> = [
  'pelvisGroup',
  'spineGroup',
  'lumbarGroup',
  'thoracicGroup',
  'neckGroup',
  'headPivot',
  'eyeGroupL',
  'eyeGroupR',
  'pupilL',
  'pupilR',
  'eyelidL',
  'eyelidR',
  'eyebrowL',
  'eyebrowR',
  'jawGroup',
  'clavicleL',
  'clavicleR',
  'shoulderL',
  'shoulderR',
  'armL',
  'armR',
  'elbowL',
  'elbowR',
  'handL',
  'handR',
  'wristL',
  'wristR',
  'thumbPivotL',
  'thumbPivotR',
  'fingersPivotL',
  'fingersPivotR',
  'propPivotL',
  'propPivotR',
  'propPivot',
  'hipL',
  'hipR',
  'legL',
  'legR',
  'kneeL',
  'kneeR',
  'ankleL',
  'ankleR',
  'heelPivotL',
  'heelPivotR',
  'ballToePivotL',
  'ballToePivotR',
  'tunicHemFront',
  'tunicHemBack',
  'tunicSideL',
  'tunicSideR',
  'sashTailPivot',
  'hairTailL',
  'hairTailR',
  'tasselL',
  'tasselR',
  'necklaceTorquePivot',
  'backBasketPivot',
]

const MACRO_CHARACTER_JOINT_KEYS: ReadonlyArray<keyof CharacterJointRigLike> = [
  'pelvisGroup',
  'thoracicGroup',
  'headPivot',
  'shoulderL',
  'elbowL',
  'shoulderR',
  'elbowR',
  'hipL',
  'kneeL',
  'hipR',
  'kneeR',
]

/** Collects all defined articulated bone/spring `Group` roots on a Ghibli character rig for `coalesceBelowJoints`. */
export function collectCharacterJointRoots(rig: CharacterJointRigLike): THREE.Object3D[] {
  const joints: THREE.Object3D[] = []
  for (let i = 0; i < CHARACTER_JOINT_KEYS.length; i++) {
    const obj = rig[CHARACTER_JOINT_KEYS[i]]
    if (obj) joints.push(obj)
  }
  return joints
}

/** Collects primary silhouette bone roots (`11` joints) for `'balanced'` tier joint consolidation. */
export function collectMacroCharacterJointRoots(rig: CharacterJointRigLike): THREE.Object3D[] {
  const joints: THREE.Object3D[] = []
  for (let i = 0; i < MACRO_CHARACTER_JOINT_KEYS.length; i++) {
    const obj = rig[MACRO_CHARACTER_JOINT_KEYS[i]]
    if (obj) joints.push(obj)
  }
  return joints
}
