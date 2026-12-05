/**
 * Role-aware Studio Ghibli matte gouache material factory for Character Studio.
 *
 * Passes the shared `materialRole?: 'default' | 'skin' | 'cloth' | 'hair'` shader contract
 * into `createGhibliGouacheMaterial` via a forward-compatible typed helper so standalone
 * typechecks pass cleanly while seamlessly activating skin subsurface warmth, cloth Fresnel
 * sunlit rim lighting, and Miyazaki hair halo sheen when merged with `GhibliMaterials.ts`.
 */
import * as THREE from 'three'
import { createGhibliGouacheMaterial, type GhibliShaderUniforms } from '../GhibliMaterials'
import type { StudioGouacheMatOptions, StudioResourceTracker } from './CharacterStudioContracts'

export type GhibliCharacterMaterialRole = 'default' | 'skin' | 'cloth' | 'hair'

export interface StudioRoleGouacheMatOptions extends StudioGouacheMatOptions {
  materialRole?: GhibliCharacterMaterialRole
}

const _roleColorScratch = new THREE.Color()
const _roleEmissiveScratch = new THREE.Color()
const _roleSharedMatCacheByUniforms = new WeakMap<
  GhibliShaderUniforms,
  Map<string, THREE.MeshStandardMaterial>
>()
const _roleFallbackMatCache = new Map<string, THREE.MeshStandardMaterial>()

function getRoleStudioMatCache(
  sharedUniforms?: GhibliShaderUniforms,
): Map<string, THREE.MeshStandardMaterial> {
  if (!sharedUniforms) return _roleFallbackMatCache
  let cache = _roleSharedMatCacheByUniforms.get(sharedUniforms)
  if (!cache) {
    cache = new Map()
    _roleSharedMatCacheByUniforms.set(sharedUniforms, cache)
  }
  return cache
}

export function makeStudioRoleGouacheMat(
  tracker: StudioResourceTracker,
  color: THREE.ColorRepresentation,
  roughness = 0.84,
  opts?: StudioRoleGouacheMatOptions,
): THREE.MeshStandardMaterial {
  const materialRole: GhibliCharacterMaterialRole = opts?.materialRole ?? 'default'
  const clampedRoughness = Math.max(0.74, Math.min(1.0, opts?.roughness ?? roughness))
  const clampedMetalness = Math.max(0.0, Math.min(0.08, opts?.metalness ?? 0.03))
  const side = opts?.side ?? THREE.FrontSide
  const flatShading = opts?.flatShading ?? false
  const transparent = opts?.transparent ?? false
  const opacity = opts?.opacity ?? 1.0
  const alphaTest = opts?.alphaTest ?? 0.0
  const vertexColors = opts?.vertexColors ?? false
  const emissiveIntensity = opts?.emissiveIntensity ?? 0
  const brushScale = opts?.brushScale ?? 1.25
  const brushStrength = opts?.brushStrength ?? (opts?.map ? 0.045 : 0.075)
  const terminatorWarmth =
    opts?.terminatorWarmth ?? (materialRole === 'skin' ? 0.28 : materialRole === 'hair' ? 0.22 : 0.2)
  const shadowCoolTint =
    opts?.shadowCoolTint ?? (materialRole === 'skin' ? 0.14 : materialRole === 'cloth' ? 0.22 : 0.26)

  const canCache = Boolean(tracker.sharedUniforms) && !opts?.nocturnal
  let cacheKey = ''
  if (canCache) {
    _roleColorScratch.set(color)
    const emHex =
      opts?.emissive !== undefined && emissiveIntensity > 0
        ? _roleEmissiveScratch.set(opts.emissive).getHexString()
        : '0'
    cacheKey = `${materialRole}|${_roleColorScratch.getHexString()}|${Math.round(clampedRoughness * 100)}|${Math.round(clampedMetalness * 100)}|${opts?.map?.uuid ?? ''}|${opts?.alphaMap?.uuid ?? ''}|${emHex}|${Math.round(emissiveIntensity * 100)}|${vertexColors ? 1 : 0}|${transparent ? 1 : 0}|${Math.round(opacity * 100)}|${Math.round(alphaTest * 100)}|${side}|${flatShading ? 1 : 0}|${Math.round(brushScale * 100)}|${Math.round(brushStrength * 1000)}|${Math.round(terminatorWarmth * 100)}|${Math.round(shadowCoolTint * 100)}`
    const cached = getRoleStudioMatCache(tracker.sharedUniforms).get(cacheKey)
    if (cached) {
      return cached
    }
  }

  const roleExtension =
    materialRole !== 'default' ? ({ materialRole } as Record<string, unknown>) : {}

  const mat = createGhibliGouacheMaterial({
    color,
    sharedUniforms: tracker.sharedUniforms,
    roughness: clampedRoughness,
    metalness: clampedMetalness,
    map: opts?.map ?? null,
    alphaMap: opts?.alphaMap ?? null,
    emissive: opts?.emissive,
    emissiveIntensity,
    vertexColors,
    transparent,
    opacity,
    alphaTest,
    side,
    flatShading,
    brushScale,
    brushStrength,
    terminatorWarmth,
    shadowCoolTint,
    allowSmoothSpecular: false,
    name: opts?.name,
    ...roleExtension,
  })
  mat.fog = false
  mat.roughness = Math.max(0.74, mat.roughness)
  mat.metalness = Math.min(0.08, Math.max(0.0, mat.metalness))
  mat.userData.__ghibliMaterialRole = materialRole

  if (canCache) {
    mat.userData.__ghibliSharedPaletteMat = true
    getRoleStudioMatCache(tracker.sharedUniforms).set(cacheKey, mat)
  } else {
    tracker.materials.push(mat)
    tracker.nocturnalMaterials.push(mat)
  }
  return mat
}
