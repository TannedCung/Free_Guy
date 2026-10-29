import * as THREE from 'three'
import {
  bindSharedGhibliUniforms,
  computeGhibliMeadowBaseColor,
  createGhibliGouacheMaterial,
  DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M,
  GHIBLI_COMMON_GLSL,
  GHIBLI_WIND_GLSL,
  sampleCpuGouacheFbm,
  sampleGhibliWindSheen,
  sampleTravelingWindGust,
  setGhibliFoliageInteractor,
} from './GhibliMaterials'
import type { GhibliShaderUniforms, NaHangTerrainAccess } from './GhibliMaterials'
import { GHIBLI_BREEZE_AND_KOMOREBI_SPEC } from './GhibliBreezeKomorebiSpec'

export interface MeadowClearingZone {
  id: string
  /** World-space center [x, z] */
  center: readonly [number, number]
  /** Inner tree-free meadow radius and outer grove-margin feather radius in meters */
  innerRadiusM: number
  outerRadiusM: number
  /** Relative ribbon grass tuft density in [0.4, 1.5] */
  grassDensity?: number
}

export interface CanopySunbeamAnchor {
  x: number
  y: number
  z: number
  crownRadiusM: number
  kind: 'broadleaf' | 'hoa_ban' | 'bamboo'
}

export interface ForestsAndMeadowsOptions {
  terrain: NaHangTerrainAccess
  sharedUniforms: GhibliShaderUniforms
  /** Optional custom sunlit meadow clearing definitions */
  meadowClearings?: ReadonlyArray<MeadowClearingZone>
  /** Optional paved/compacted courtyard ellipses to keep 100% clear of trees, shrubs & grass */
  courtyards?: ReadonlyArray<{
    center: readonly [number, number]
    radiiM: readonly [number, number]
    rotationRad?: number
    style?: 'sandstone_cobble' | 'compacted_earth'
  }>
  /** Maximum instanced grass tufts across clearings, hillsides, verges & banks (default: 28000) */
  maxGrassTufts?: number
}

export interface ForestsAndMeadowsSystem {
  readonly group: THREE.Group
  readonly broadleafCanopyA: THREE.InstancedMesh
  readonly broadleafCanopyB: THREE.InstancedMesh
  readonly floweringCanopy: THREE.InstancedMesh
  readonly bambooLeaves: THREE.InstancedMesh
  readonly bambooCulms: THREE.InstancedMesh
  readonly bananaFronds: THREE.InstancedMesh
  readonly bananaStems: THREE.InstancedMesh
  readonly grassMeadowMesh: THREE.InstancedMesh
  readonly meadowWildflowerMesh: THREE.InstancedMesh
  readonly meadowFernMesh: THREE.InstancedMesh
  readonly canopySunbeamAnchors: ReadonlyArray<CanopySunbeamAnchor>
  setInteractor(x: number, y: number, z: number, active: boolean, radiusM?: number): void
  applyQualityTier?: (tier: 'fast' | 'balanced' | 'high') => void
  update(dt: number, timeSec: number, cameraPos?: THREE.Vector3): void
  dispose(): void
}

function glslSmoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0
  if (Math.abs(denom) < 1e-7) return x >= edge1 ? 1.0 : 0.0
  const t = Math.max(0.0, Math.min(1.0, (x - edge0) / denom))
  return t * t * (3.0 - 2.0 * t)
}

/**
 * Pure zero-GC CPU evaluation of the coherent traveling wind displacement on a ribbon grass,
 * wildflower, or meadow fern vertex, matching `createRibbonGrassMaterial`'s vertex shader:
 *  - `bladeHeight01 == 0` stays 100% locked at `(0, 0, 0)` on the ground (`0.00m` root lock!)
 *  - Upper blades bend along `(windDirX, windDirZ)` with a smooth quadratic arc (`h * h`)
 *    plus `-dy` arc foreshortening (so blades curve instead of stretching) and tip flutter.
 * Returns scalar traveling wind gust magnitude and writes `(dx, dy, dz)` into `outWorldDisp`.
 */
export function evaluateRibbonGrassWindDisplacement(
  bladeWorldX: number,
  bladeWorldZ: number,
  bladeHeight01: number,
  timeSec: number,
  windDirX: number,
  windDirZ: number,
  windStrength: number,
  bladeHash: number,
  outWorldDisp: THREE.Vector3,
  isFernShrub = false
): number {
  const h = Math.max(0.0, Math.min(1.0, bladeHeight01))
  if (h <= 0.0) {
    outWorldDisp.set(0, 0, 0)
    return 0
  }
  const dirLen = Math.hypot(windDirX, windDirZ) || 1.0
  const wx = windDirX / dirLen
  const wz = windDirZ / dirLen
  const px = -wz
  const pz = wx

  const gust = sampleTravelingWindGust(bladeWorldX, bladeWorldZ, timeSec, wx, wz, windStrength)
  const gustCrest = sampleGhibliWindSheen(bladeWorldX, bladeWorldZ, timeSec, wx, wz, windStrength)
  const bend = h * h
  const bendScale = isFernShrub ? 0.44 : 0.64
  const arcReach = gust * bendScale * bend

  const flutterPhase =
    timeSec * 5.6 + bladeHash * 23.0 + (bladeWorldX * 0.47 - bladeWorldZ * 0.39)
  const flutterAmp = (0.015 + 0.062 * gust + 0.032 * gustCrest) * bend
  const flutterAlong = Math.sin(flutterPhase) * flutterAmp
  const flutterAcross = Math.cos(flutterPhase * 1.27 + 1.1) * flutterAmp * 0.68

  const dx = wx * (arcReach + flutterAlong) + px * flutterAcross
  const dz = wz * (arcReach + flutterAlong) + pz * flutterAcross
  const horizSq = dx * dx + dz * dz
  const foreshortenScale = isFernShrub ? 0.18 : 0.24
  const dy = -(foreshortenScale * bend * gust + 0.36 * horizSq)

  outWorldDisp.set(dx, dy, dz)
  return gust
}

/**
 * Pure zero-GC CPU evaluation of the reactive meadow grass & low fern parting vector
 * matching `createRibbonGrassMaterial`'s vertex shader (`smoothstep(radius, 0.15, distXZ) * bladeHeightFactor`).
 * Returns scalar bend factor in `[0, 1]` and writes world displacement `(dx, dy, dz)` into `outWorldDisp`.
 */
export function evaluateFoliagePartingDisplacement(
  bladeWorldX: number,
  anchorWorldY: number,
  bladeWorldZ: number,
  bladeHeight01: number,
  interactorPos: THREE.Vector4,
  outWorldDisp: THREE.Vector3,
  isFernShrub = false
): number {
  const radius = interactorPos.w
  if (radius <= 0.05) {
    outWorldDisp.set(0, 0, 0)
    return 0
  }
  const dx = bladeWorldX - interactorPos.x
  const dz = bladeWorldZ - interactorPos.z
  const distXZ = Math.hypot(dx, dz)
  if (distXZ >= radius) {
    outWorldDisp.set(0, 0, 0)
    return 0
  }
  const verticalProximity = glslSmoothstep(3.2, 0.75, Math.abs(anchorWorldY - interactorPos.y))
  if (verticalProximity <= 0.0005) {
    outWorldDisp.set(0, 0, 0)
    return 0
  }
  const h = Math.max(0.0, Math.min(1.0, bladeHeight01))
  const bladeHeightFactor = h * (0.35 + 0.65 * h)
  const partBend = glslSmoothstep(radius, 0.15, distXZ) * bladeHeightFactor * verticalProximity
  if (partBend <= 0.0005) {
    outWorldDisp.set(0, 0, 0)
    return 0
  }
  const dirX = distXZ > 0.001 ? dx / distXZ : 0.821
  const dirZ = distXZ > 0.001 ? dz / distXZ : 0.571
  const radialScale = isFernShrub ? 0.62 : 0.72
  const downScale = isFernShrub ? 0.22 : 0.28
  outWorldDisp.set(dirX * partBend * radialScale, -partBend * downScale, dirZ * partBend * radialScale)
  return partBend
}

const UP = new THREE.Vector3(0, 1, 0)
const _tmpPos = new THREE.Vector3()
const _tmpNormal = new THREE.Vector3()
const _tmpQuat = new THREE.Quaternion()
const _tmpEuler = new THREE.Euler()
const _tmpScale = new THREE.Vector3()
const _tmpMatrix = new THREE.Matrix4()
const _tmpColor = new THREE.Color()
const _tmpColor2 = new THREE.Color()

/**
 * Low-discrepancy radical-inverse Halton sequence in `(0, 1)`.
 * Eliminates all rectilinear and diagonal grid-row artifacts in tree & grass scatter!
 */
function halton(index: number, base: number): number {
  let result = 0.0
  let f = 1.0 / base
  let i = index
  while (i > 0) {
    result += f * (i % base)
    i = Math.floor(i / base)
    f /= base
  }
  return result
}

/** Uncorrelated deterministic scalar hash in `[0, 1)` */
function hash11(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

interface GeometryChunk {
  positions: number[]
  normals: number[]
  uvs: number[]
  meta: number[] // [contactAO, rimExposure, toneShift]
  indices: number[]
}

function createEmptyChunk(): GeometryChunk {
  return { positions: [], normals: [], uvs: [], meta: [], indices: [] }
}

/**
 * Merges a sub-geometry into `chunk` with an offset/scale and organic 3D FBM silhouette perturbation
 * so foliage puffs never look like smooth geometric spheres.
 */
let cachedPuffIcoGeometry: THREE.IcosahedronGeometry | null = null
let cachedPuffIcoLod1Geometry: THREE.IcosahedronGeometry | null = null

function getSharedPuffIcoGeometry(lod: 0 | 1 = 0): THREE.IcosahedronGeometry {
  if (lod === 1) {
    if (!cachedPuffIcoLod1Geometry) {
      cachedPuffIcoLod1Geometry = new THREE.IcosahedronGeometry(1.0, 0)
    }
    return cachedPuffIcoLod1Geometry
  }
  if (!cachedPuffIcoGeometry) {
    cachedPuffIcoGeometry = new THREE.IcosahedronGeometry(1.0, 1)
  }
  return cachedPuffIcoGeometry
}

function appendOrganicPuffToChunk(
  chunk: GeometryChunk,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
  radiusX: number,
  radiusY: number,
  radiusZ: number,
  puffSeed: number,
  puffToneShift: number,
  lod: 0 | 1 = 0
): void {
  const ico = getSharedPuffIcoGeometry(lod)
  const posAttr = ico.attributes.position as THREE.BufferAttribute
  const uvAttr = ico.attributes.uv as THREE.BufferAttribute
  const baseVertex = chunk.positions.length / 3

  for (let i = 0; i < posAttr.count; i++) {
    const ux = posAttr.getX(i)
    const uy = posAttr.getY(i)
    const uz = posAttr.getZ(i)

    // Asymmetric Kazuo Oga cumulus-leaf silhouette breakup (flat-ish underside, billowy upper lobes)
    const n1 = sampleCpuGouacheFbm(ux * 1.45 + puffSeed * 3.7, uz * 1.45 - puffSeed * 2.3)
    const n2 = sampleCpuGouacheFbm(uy * 1.8 - puffSeed * 1.9, (ux + uz) * 1.2 + 5.1)
    const lobe = 0.82 + n1 * 0.34 + (n2 - 0.5) * 0.22
    const undersideFlatten = uy < -0.15 ? 0.74 : 1.05

    const px = offsetX + ux * radiusX * lobe
    const py = offsetY + uy * radiusY * lobe * undersideFlatten
    const pz = offsetZ + uz * radiusZ * lobe

    chunk.positions.push(px, py, pz)
    chunk.normals.push(0, 1, 0) // Overridden by crown-center normal transfer below
    chunk.uvs.push(uvAttr ? uvAttr.getX(i) : 0.5, uvAttr ? uvAttr.getY(i) : 0.5)
    chunk.meta.push(1.0, 0.5, puffToneShift)
  }

  if (ico.index) {
    const idxArr = ico.index.array
    for (let i = 0; i < idxArr.length; i++) {
      chunk.indices.push(baseVertex + idxArr[i])
    }
  } else {
    for (let i = 0; i < posAttr.count; i++) {
      chunk.indices.push(baseVertex + i)
    }
  }
}

/**
 * CRITICAL PHASE 2 GATE REQUIREMENT:
 * Overrides every vertex normal on a multi-puff tree crown to blend 75% outward radial vector
 * from `crownCenter` + 25% `UP` `(0, 1, 0)`:
 *   `normal.copy(pos).sub(crownCenter).normalize().lerp(UP, 0.25).normalize()`
 * Also bakes interior `contactAO` (0 = deep lower interior, 1 = sunlit upper exterior)
 * and `rimExposure` (0..1 outer silhouette thickness for backlit chartreuse `foliageSSS`).
 */
function finalizeNormalTransferredCrownGeometry(
  chunk: GeometryChunk,
  crownCenter: THREE.Vector3
): THREE.BufferGeometry {
  const vertCount = chunk.positions.length / 3
  let maxRadius = 0.001
  let minY = Infinity
  let maxY = -Infinity

  for (let i = 0; i < vertCount; i++) {
    const px = chunk.positions[i * 3]
    const py = chunk.positions[i * 3 + 1]
    const pz = chunk.positions[i * 3 + 2]
    const dist = Math.hypot(px - crownCenter.x, py - crownCenter.y, pz - crownCenter.z)
    if (dist > maxRadius) maxRadius = dist
    if (py < minY) minY = py
    if (py > maxY) maxY = py
  }

  const heightSpan = Math.max(0.1, maxY - minY)
  const posVec = new THREE.Vector3()
  const normVec = new THREE.Vector3()

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3
    posVec.set(chunk.positions[i3], chunk.positions[i3 + 1], chunk.positions[i3 + 2])

    // Exact 75% radial from crown centroid + 25% UP normal transfer
    normVec.copy(posVec).sub(crownCenter)
    if (normVec.lengthSq() < 1e-6) {
      normVec.set(0, 1, 0)
    } else {
      normVec.normalize()
    }
    normVec.lerp(UP, 0.25).normalize()

    chunk.normals[i3] = normVec.x
    chunk.normals[i3 + 1] = normVec.y
    chunk.normals[i3 + 2] = normVec.z

    const radialNorm = Math.min(1.0, posVec.distanceTo(crownCenter) / maxRadius)
    const verticalNorm = Math.max(0.0, Math.min(1.0, (posVec.y - minY) / heightSpan))

    // Interior & underside puffs receive darker cool viridian contactAO (#22422d)
    const contactAO = Math.max(0.12, Math.min(1.0, radialNorm * 0.56 + verticalNorm * 0.56 - 0.04))
    const rimExposure = Math.max(0.0, Math.min(1.0, Math.pow(radialNorm, 1.25)))

    chunk.meta[i3] = contactAO
    chunk.meta[i3 + 1] = rimExposure
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(chunk.positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(chunk.normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(chunk.uvs, 2))
  geom.setAttribute('aCrownMeta', new THREE.Float32BufferAttribute(chunk.meta, 3))
  geom.setIndex(chunk.indices)
  geom.computeBoundingBox()
  geom.computeBoundingSphere()

  return geom
}

/**
 * Archetype (a): Lush Tropical Broadleaf Canopy (`Chò chỉ / Nghiến`) — 9 to 10 asymmetric puffs.
 * Base crown width ~11.2m at scale 1.0 so scales 1.0..1.95 produce lush 11m-22m overlapping canopies!
 */
function buildBroadleafCrownGeometry(
  variant: 'cho_chi_wide' | 'nghien_tall'
): THREE.BufferGeometry {
  const chunk = createEmptyChunk()

  if (variant === 'cho_chi_wide') {
    // 9 asymmetrically massed spreading banyan / Chò chỉ canopy puffs (~11.4m diameter at scale 1.0)
    const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> =
      [
        [0.0, 7.6, 0.0, 3.45, 2.55, 3.35, 0.08],
        [-2.65, 6.65, 1.05, 3.05, 2.25, 2.95, -0.04],
        [2.75, 6.8, -0.85, 3.15, 2.35, 2.9, 0.05],
        [0.65, 6.45, 2.75, 2.95, 2.15, 2.85, -0.05],
        [-0.95, 6.55, -2.65, 3.0, 2.2, 2.85, 0.03],
        [-3.15, 5.65, -1.55, 2.55, 1.9, 2.5, -0.09],
        [2.95, 5.75, 1.9, 2.65, 1.95, 2.55, -0.06],
        [-1.15, 8.65, -0.55, 2.65, 2.05, 2.5, 0.12],
        [1.45, 8.4, 0.95, 2.45, 1.95, 2.4, 0.1],
      ]
    puffs.forEach((p, idx) => {
      appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 1.3, p[6])
    })
    return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 6.6, 0))
  }

  // 10 asymmetrically massed emergent highland Nghiến canopy puffs (~10.4m diameter at scale 1.0)
  const tallPuffs: ReadonlyArray<
    readonly [number, number, number, number, number, number, number]
  > = [
    [0.0, 9.2, 0.0, 2.95, 2.65, 2.9, 0.1],
    [-2.15, 8.25, 1.15, 2.7, 2.3, 2.6, 0.02],
    [2.25, 8.4, -0.95, 2.75, 2.35, 2.65, 0.06],
    [0.55, 7.9, 2.35, 2.55, 2.15, 2.5, -0.04],
    [-0.8, 8.05, -2.25, 2.6, 2.2, 2.45, -0.02],
    [-2.55, 6.65, -0.95, 2.45, 2.0, 2.3, -0.09],
    [2.4, 6.75, 1.4, 2.45, 2.0, 2.35, -0.07],
    [0.2, 6.35, -1.8, 2.25, 1.85, 2.2, -0.11],
    [-0.65, 10.45, -0.3, 2.35, 1.95, 2.25, 0.14],
    [1.05, 10.1, 0.65, 2.1, 1.8, 2.1, 0.11],
  ]
  tallPuffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 11.7, p[6])
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 8.1, 0))
}

/**
 * Archetype (b): Flowering *Hoa Ban* / *Muồng Hoàng Yến* Accent Crown — 9 airy puffs (~9.2m wide).
 */
function buildFloweringCrownGeometry(): THREE.BufferGeometry {
  const chunk = createEmptyChunk()
  const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    [0.0, 6.1, 0.0, 2.55, 1.8, 2.45, 0.12],
    [-2.05, 5.5, 0.8, 2.2, 1.6, 2.05, 0.04],
    [2.15, 5.6, -0.7, 2.25, 1.65, 2.1, 0.08],
    [0.55, 5.25, 2.05, 2.05, 1.55, 2.0, -0.03],
    [-0.7, 5.35, -1.95, 2.1, 1.58, 2.05, 0.02],
    [-2.25, 4.7, -1.15, 1.8, 1.38, 1.75, -0.08],
    [2.05, 4.8, 1.4, 1.85, 1.42, 1.8, -0.06],
    [-0.8, 6.85, -0.35, 1.95, 1.5, 1.85, 0.15],
    [1.05, 6.65, 0.7, 1.8, 1.42, 1.75, 0.13],
  ]
  puffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 24.5, p[6])
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 5.6, 0))
}

/**
 * Low-poly LOD1 normal-transferred canopy builders (`IcosahedronGeometry(1.0, 0)`, 40-60 tris vs 720-800 in LOD0).
 */
function buildBroadleafCrownLod1Geometry(
  variant: 'cho_chi_wide' | 'nghien_tall'
): THREE.BufferGeometry {
  const chunk = createEmptyChunk()
  if (variant === 'cho_chi_wide') {
    const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> =
      [
        [0.0, 7.2, 0.0, 4.9, 2.9, 4.7, 0.08],
        [-2.1, 6.3, 0.8, 3.6, 2.3, 3.5, -0.04],
        [2.2, 6.5, -0.6, 3.6, 2.4, 3.4, 0.05],
      ]
    puffs.forEach((p, idx) => {
      appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 1.3, p[6], 1)
    })
    return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 6.6, 0))
  }
  const tallPuffs: ReadonlyArray<
    readonly [number, number, number, number, number, number, number]
  > = [
    [0.0, 8.7, 0.0, 4.1, 3.1, 4.0, 0.1],
    [-1.6, 7.6, 0.9, 3.3, 2.4, 3.2, 0.02],
    [1.7, 7.8, -0.8, 3.3, 2.5, 3.2, 0.06],
  ]
  tallPuffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 11.7, p[6], 1)
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 8.1, 0))
}

function buildFloweringCrownLod1Geometry(): THREE.BufferGeometry {
  const chunk = createEmptyChunk()
  const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    [0.0, 5.8, 0.0, 3.85, 2.15, 3.65, 0.1],
    [1.4, 5.3, 0.6, 2.9, 1.75, 2.8, -0.02],
  ]
  puffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 24.5, p[6], 1)
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 5.6, 0))
}

function buildBambooLeafCrownLod1Geometry(): THREE.BufferGeometry {
  const chunk = createEmptyChunk()
  const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    [0.0, 6.8, 0.0, 3.8, 1.55, 3.7, 0.08],
    [0.6, 6.2, -0.5, 3.2, 1.35, 3.2, -0.04],
  ]
  puffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 30.0, p[6], 1)
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 6.5, 0))
}

/**
 * Sculpted timber trunk with root flare & forked primary limbs (zero bare cylinder sticks).
 */
function buildSculptedTreeTrunkGeometry(height: number, baseRadius: number): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const appendCurvedBranch = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    r0: number,
    r1: number,
    radialSegs: number,
    heightSegs: number
  ): void => {
    const startVert = positions.length / 3
    const pt = new THREE.Vector3()
    const tang = new THREE.Vector3()
    const right = new THREE.Vector3()
    const binorm = new THREE.Vector3()

    for (let j = 0; j <= heightSegs; j++) {
      const t = j / heightSegs
      const omt = 1.0 - t
      pt.set(
        omt * omt * p0.x + 2 * omt * t * p1.x + t * t * p2.x,
        omt * omt * p0.y + 2 * omt * t * p1.y + t * t * p2.y,
        omt * omt * p0.z + 2 * omt * t * p1.z + t * t * p2.z
      )
      tang
        .set(
          2 * omt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
          2 * omt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
          2 * omt * (p1.z - p0.z) + 2 * t * (p2.z - p1.z)
        )
        .normalize()

      right.crossVectors(tang, new THREE.Vector3(0, 0, 1))
      if (right.lengthSq() < 0.01) right.set(1, 0, 0)
      right.normalize()
      binorm.crossVectors(right, tang).normalize()

      const rootFlare = j === 0 ? 1.48 : j === 1 ? 1.18 : 1.0
      const rad = (r0 + (r1 - r0) * t) * rootFlare

      for (let i = 0; i <= radialSegs; i++) {
        const ang = (i / radialSegs) * Math.PI * 2
        const ca = Math.cos(ang)
        const sa = Math.sin(ang)
        const nx = right.x * ca + binorm.x * sa
        const ny = right.y * ca + binorm.y * sa
        const nz = right.z * ca + binorm.z * sa
        positions.push(pt.x + nx * rad, pt.y + ny * rad, pt.z + nz * rad)
        normals.push(nx, ny, nz)
        uvs.push(i / radialSegs, t)
      }
    }

    const rowStride = radialSegs + 1
    for (let j = 0; j < heightSegs; j++) {
      for (let i = 0; i < radialSegs; i++) {
        const a = startVert + j * rowStride + i
        const b = a + 1
        const c = a + rowStride
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
  }

  // Main trunk sunk -0.65m into terrain so steep slopes never expose floating trunk bases
  appendCurvedBranch(
    new THREE.Vector3(0, -0.65, 0),
    new THREE.Vector3(0.16, height * 0.45, -0.1),
    new THREE.Vector3(-0.06, height * 0.86, 0.08),
    baseRadius,
    baseRadius * 0.48,
    7,
    6
  )

  // Three forked primary limbs reaching up into the foliage puffs
  appendCurvedBranch(
    new THREE.Vector3(0.04, height * 0.62, -0.02),
    new THREE.Vector3(-0.9, height * 0.82, 0.42),
    new THREE.Vector3(-1.75, height * 0.98, 0.78),
    baseRadius * 0.46,
    baseRadius * 0.2,
    5,
    4
  )
  appendCurvedBranch(
    new THREE.Vector3(0.02, height * 0.66, 0.02),
    new THREE.Vector3(1.0, height * 0.84, -0.42),
    new THREE.Vector3(1.85, height * 1.0, -0.65),
    baseRadius * 0.44,
    baseRadius * 0.19,
    5,
    4
  )
  appendCurvedBranch(
    new THREE.Vector3(-0.02, height * 0.7, 0.04),
    new THREE.Vector3(0.28, height * 0.88, 0.92),
    new THREE.Vector3(0.45, height * 1.02, 1.6),
    baseRadius * 0.4,
    baseRadius * 0.18,
    5,
    4
  )

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * Archetype (c): Graceful Feathered Bamboo Clumps (`Tre / Nứa`):
 *  - 8 arched segmented culms with node rings + 9 normal-transferred feathery leaf-spray puffs!
 */
function buildBambooGeometries(): {
  culmGeometry: THREE.BufferGeometry
  leafCrownGeometry: THREE.BufferGeometry
} {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const culmCount = 8
  const radialSegs = 6
  const heightSegs = 8

  const leafChunk = createEmptyChunk()

  for (let k = 0; k < culmCount; k++) {
    const angle = (k / culmCount) * Math.PI * 2 + (k % 2) * 0.24
    const baseDist = 0.28 + (k % 3) * 0.2
    const culmH = 7.4 + (k % 3) * 1.15
    const archReach = 2.05 + (k % 2) * 0.78

    const dirX = Math.cos(angle)
    const dirZ = Math.sin(angle)
    const startVert = positions.length / 3

    for (let j = 0; j <= heightSegs; j++) {
      const t = j / heightSegs
      const arch = t * t * archReach
      const cx = dirX * (baseDist + arch)
      const cy = -0.45 + t * culmH - t * t * 0.52
      const cz = dirZ * (baseDist + arch)

      // Subtle bamboo node ring bulge at each segment joint
      const nodeBulge = j > 0 && j < heightSegs ? 1.12 : 1.0
      const rad = 0.095 * (1.0 - t * 0.6) * nodeBulge

      for (let i = 0; i <= radialSegs; i++) {
        const a = (i / radialSegs) * Math.PI * 2
        const nx = Math.cos(a)
        const nz = Math.sin(a)
        positions.push(cx + nx * rad, cy, cz + nz * rad)
        normals.push(nx, 0.15, nz)
        uvs.push(i / radialSegs, t)
      }
    }

    const stride = radialSegs + 1
    for (let j = 0; j < heightSegs; j++) {
      for (let i = 0; i < radialSegs; i++) {
        const a = startVert + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }

    // Add feathery layered bamboo leaf spray puffs along upper arched culms (8 outer + 1 crown top = 9 puffs)
    const tipX = dirX * (baseDist + archReach * 0.88)
    const tipY = culmH * 0.84
    const tipZ = dirZ * (baseDist + archReach * 0.88)
    appendOrganicPuffToChunk(
      leafChunk,
      tipX,
      tipY,
      tipZ,
      2.05,
      1.02,
      1.95,
      30.0 + k * 2.1,
      ((k % 3) - 1) * 0.06
    )
  }

  // Central upper feathery plume puff (total = 9 puffs)
  appendOrganicPuffToChunk(leafChunk, 0.0, 7.85, 0.0, 2.35, 1.15, 2.35, 49.3, 0.1)

  const culmGeometry = new THREE.BufferGeometry()
  culmGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  culmGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  culmGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  culmGeometry.setIndex(indices)
  culmGeometry.computeBoundingSphere()

  const leafCrownGeometry = finalizeNormalTransferredCrownGeometry(
    leafChunk,
    new THREE.Vector3(0, 6.5, 0)
  )

  return { culmGeometry, leafCrownGeometry }
}

/**
 * Archetype (d): Broad-Leaf Banana Palms (`Chuối rừng`):
 *  - Paired pseudostems + 9 radiating arched broad banana fronds with crown-transferred normals!
 */
function buildBananaPalmGeometries(): {
  stemGeometry: THREE.BufferGeometry
  frondCrownGeometry: THREE.BufferGeometry
} {
  const stemPositions: number[] = []
  const stemNormals: number[] = []
  const stemUvs: number[] = []
  const stemIndices: number[] = []

  const stems: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.0, 0.0, 2.85, 0.22],
    [0.62, 0.4, 1.85, 0.15],
  ]

  for (const [ox, oz, sh, sr] of stems) {
    const baseV = stemPositions.length / 3
    const rSegs = 7
    const hSegs = 4
    for (let j = 0; j <= hSegs; j++) {
      const t = j / hSegs
      const y = -0.45 + t * sh
      const r = sr * (1.15 - t * 0.32)
      for (let i = 0; i <= rSegs; i++) {
        const a = (i / rSegs) * Math.PI * 2
        const nx = Math.cos(a)
        const nz = Math.sin(a)
        stemPositions.push(ox + nx * r + t * ox * 0.15, y, oz + nz * r + t * oz * 0.15)
        stemNormals.push(nx, 0.1, nz)
        stemUvs.push(i / rSegs, t)
      }
    }
    const stride = rSegs + 1
    for (let j = 0; j < hSegs; j++) {
      for (let i = 0; i < rSegs; i++) {
        const a = baseV + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        stemIndices.push(a, c, b, b, c, d)
      }
    }
  }

  const stemGeometry = new THREE.BufferGeometry()
  stemGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stemPositions, 3))
  stemGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(stemNormals, 3))
  stemGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(stemUvs, 2))
  stemGeometry.setIndex(stemIndices)
  stemGeometry.computeBoundingSphere()

  const frondChunk = createEmptyChunk()
  const addFrond = (
    originX: number,
    originY: number,
    originZ: number,
    azimuth: number,
    lengthM: number,
    widthM: number,
    archLift: number,
    droopM: number,
    tone: number
  ): void => {
    const startV = frondChunk.positions.length / 3
    const lenSegs = 7
    const widSegs = 2

    const dirX = Math.cos(azimuth)
    const dirZ = Math.sin(azimuth)
    const perpX = -dirZ
    const perpZ = dirX

    for (let j = 0; j <= lenSegs; j++) {
      const u = j / lenSegs
      const reach = u * lengthM
      const y = originY + Math.sin(u * Math.PI * 0.68) * archLift - u * u * droopM
      const notch = j === 4 ? 0.84 : 1.0
      const halfW = widthM * 0.5 * Math.sin(Math.pow(u, 0.72) * Math.PI) * notch

      for (let i = 0; i <= widSegs; i++) {
        const s = (i / widSegs) * 2.0 - 1.0
        const foldDrop = Math.abs(s) * halfW * 0.28
        const px = originX + dirX * reach + perpX * (s * halfW)
        const py = y - foldDrop
        const pz = originZ + dirZ * reach + perpZ * (s * halfW)

        frondChunk.positions.push(px, py, pz)
        frondChunk.normals.push(0, 1, 0)
        frondChunk.uvs.push(0.5 + s * 0.5, u)
        frondChunk.meta.push(0.35 + u * 0.65, u, tone)
      }
    }

    const stride = widSegs + 1
    for (let j = 0; j < lenSegs; j++) {
      for (let i = 0; i < widSegs; i++) {
        const a = startV + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        frondChunk.indices.push(a, b, c, b, d, c)
      }
    }
  }

  for (let f = 0; f < 6; f++) {
    const az = (f / 6) * Math.PI * 2 + (f % 2) * 0.22
    const upper = f % 2 === 0
    addFrond(
      0.0,
      2.45,
      0.0,
      az,
      upper ? 2.85 : 3.2,
      0.88,
      upper ? 1.4 : 0.95,
      upper ? 0.75 : 1.25,
      upper ? 0.08 : -0.04
    )
  }
  for (let f = 0; f < 3; f++) {
    const az = (f / 3) * Math.PI * 2 + 0.55
    addFrond(0.68, 1.5, 0.44, az, 2.05, 0.66, 0.95, 0.62, 0.1)
  }

  const frondCrownGeometry = finalizeNormalTransferredCrownGeometry(
    frondChunk,
    new THREE.Vector3(0.14, 2.3, 0.1)
  )

  return { stemGeometry, frondCrownGeometry }
}

/**
 * Builds a lush 8-blade curved ribbon grass tuft geometry for Ghibli foreground & hillside meadows.
 * Root vertices (`j == 0`, `aBladeMeta.x == 0`) sit strictly at `y = 0.00m` on the ground!
 */
function buildRibbonGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const bladeMeta: number[] = [] // [heightFraction, bladeHash]
  const indices: number[] = []

  const bladeCount = 8
  const segs = 3

  for (let b = 0; b < bladeCount; b++) {
    const az = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.41
    const radialOffset = b === 0 ? 0.02 : 0.08 + (b % 3) * 0.055
    const bladeH = 0.64 + ((b * 37) % 5) * 0.105
    const bladeW = 0.115 + (b % 2) * 0.03
    const droop = 0.22 + (b % 3) * 0.095

    const dirX = Math.cos(az)
    const dirZ = Math.sin(az)
    const perpX = -dirZ
    const perpZ = dirX
    const startV = positions.length / 3
    const bHash = ((b * 3 + 1) % 8) / 8 + 0.07

    for (let j = 0; j <= segs; j++) {
      const t = j / segs
      const reach = radialOffset + t * t * droop
      // Strictly 0.00m root height at t == 0 so tufts sit flush on ground without floating
      const y = t * bladeH * (1.0 - t * 0.09)
      const halfW = bladeW * 0.5 * (1.0 - Math.pow(t, 1.38) * 0.88)

      const nx = dirX * 0.2
      const ny = 0.98
      const nz = dirZ * 0.2

      for (let side = -1; side <= 1; side += 2) {
        const px = dirX * reach + perpX * (side * halfW)
        const pz = dirZ * reach + perpZ * (side * halfW)
        positions.push(px, y, pz)
        normals.push(nx, ny, nz)
        uvs.push(side < 0 ? 0 : 1, t)
        bladeMeta.push(t, bHash)
      }
    }

    for (let j = 0; j < segs; j++) {
      const a = startV + j * 2
      const b1 = a + 1
      const c = a + 2
      const d = a + 3
      indices.push(a, b1, c, b1, d, c)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setAttribute('aBladeMeta', new THREE.Float32BufferAttribute(bladeMeta, 2))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * Builds a delicate 3D Studio Ghibli wildflower tuft cluster (*My Neighbor Totoro* / *Howl's Moving Castle*):
 *  - 4 arched basal stem-leaves rooted strictly at `y = 0.00m` (`aFlowerMeta = [t, hash, 0.0]`)
 *  - 3 cupped 5-petal star blossoms perched at `0.46m–0.68m` (`aFlowerMeta = [t, hash, 1.0]` on petals,
 *    `[t, hash, 0.5]` on warm golden stamen centers) swaying in exact phase with ribbon grass!
 */
function buildGhibliWildflowerTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const flowerMeta: number[] = [] // [heightFraction, partHash, partKind(0=leaf, 0.5=center, 1.0=petal)]
  const indices: number[] = []

  const stemLeafCount = 4
  const leafSegs = 2
  for (let s = 0; s < stemLeafCount; s++) {
    const az = (s / stemLeafCount) * Math.PI * 2 + 0.35
    const dirX = Math.cos(az)
    const dirZ = Math.sin(az)
    const perpX = -dirZ
    const perpZ = dirX
    const leafH = 0.44 + (s % 2) * 0.1
    const droop = 0.17 + (s % 2) * 0.06
    const startV = positions.length / 3
    const pHash = 0.13 + s * 0.21

    for (let j = 0; j <= leafSegs; j++) {
      const t = j / leafSegs
      const reach = 0.03 + t * t * droop
      const y = t * leafH * (1.0 - t * 0.08)
      const halfW = 0.042 * (1.0 - t * 0.78)
      for (let side = -1; side <= 1; side += 2) {
        positions.push(dirX * reach + perpX * (side * halfW), y, dirZ * reach + perpZ * (side * halfW))
        normals.push(dirX * 0.18, 0.98, dirZ * 0.18)
        uvs.push(side < 0 ? 0 : 1, t)
        flowerMeta.push(t * 0.72, pHash, 0.0)
      }
    }
    for (let j = 0; j < leafSegs; j++) {
      const a = startV + j * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }

  const blossomSpecs: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [0.02, 0.64, -0.01, 0.095, 0.96],
    [-0.14, 0.53, 0.11, 0.084, 0.84],
    [0.13, 0.48, -0.1, 0.078, 0.78],
  ]

  const petalCount = 5
  for (let f = 0; f < blossomSpecs.length; f++) {
    const [cx, cy, cz, radius, swayH] = blossomSpecs[f]
    const fHash = 0.19 + f * 0.29
    const centerIdx = positions.length / 3
    positions.push(cx, cy + 0.012, cz)
    normals.push(0, 1, 0)
    uvs.push(0.5, 0.5)
    flowerMeta.push(swayH, fHash, 0.5)

    for (let p = 0; p < petalCount; p++) {
      const a0 = (p / petalCount) * Math.PI * 2 + f * 0.45 - 0.26
      const a1 = a0 + 0.52
      const v0 = positions.length / 3
      const cupLift = radius * 0.26
      positions.push(
        cx + Math.cos(a0) * radius,
        cy + cupLift,
        cz + Math.sin(a0) * radius,
        cx + Math.cos(a1) * radius,
        cy + cupLift,
        cz + Math.sin(a1) * radius
      )
      normals.push(0, 0.96, 0.28, 0, 0.96, 0.28)
      uvs.push(0, 1, 1, 1)
      flowerMeta.push(swayH, fHash, 1.0, swayH, fHash, 1.0)
      indices.push(centerIdx, v0, v0 + 1)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setAttribute('aFlowerMeta', new THREE.Float32BufferAttribute(flowerMeta, 3))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * Builds an arched 7-frond Ghibli meadow fern & low woodland shrub rosette (`Dương xỉ / Bụi cỏ rừng`).
 * Uses `aBladeMeta` (`[reachFraction, frondHash]`) with `0.00m` ground-planted root at `t == 0`!
 */
function buildMeadowFernRosetteGeometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const bladeMeta: number[] = []
  const indices: number[] = []

  const frondCount = 7
  const segs = 5

  for (let f = 0; f < frondCount; f++) {
    const az = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.29
    const frondLen = 0.68 + ((f * 23) % 4) * 0.09
    const frondRise = 0.52 + (f % 3) * 0.1
    const maxHalfW = 0.165 + (f % 2) * 0.032

    const dirX = Math.cos(az)
    const dirZ = Math.sin(az)
    const perpX = -dirZ
    const perpZ = dirX
    const startV = positions.length / 3

    for (let j = 0; j <= segs; j++) {
      const t = j / segs
      const reach = 0.04 + t * frondLen
      // Strictly 0.00m root at t == 0
      const archY = Math.sin(t * Math.PI * 0.72) * frondRise - t * t * 0.16
      // Diamond-lanceolate fern frond silhouette
      const profile = Math.sin(Math.pow(t, 0.68) * Math.PI) * (1.0 - t * 0.15)
      const halfW = j === 0 ? 0.012 : Math.max(0.014, maxHalfW * profile)

      const nx = dirX * 0.34
      const ny = 0.94
      const nz = dirZ * 0.34

      for (let side = -1; side <= 1; side += 2) {
        const cupY = j === 0 ? 0.0 : Math.abs(side) * halfW * 0.16
        const px = dirX * reach + perpX * (side * halfW)
        const pz = dirZ * reach + perpZ * (side * halfW)
        positions.push(px, archY - cupY, pz)
        normals.push(nx, ny, nz)
        uvs.push(side < 0 ? 0 : 1, t)
        bladeMeta.push(t, (f + 1) * 0.13)
      }
    }

    for (let j = 0; j < segs; j++) {
      const a = startV + j * 2
      const b1 = a + 1
      const c = a + 2
      const d = a + 3
      indices.push(a, b1, c, b1, d, c)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setAttribute('aBladeMeta', new THREE.Float32BufferAttribute(bladeMeta, 2))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * Custom Painterly Normal-Transferred Canopy Material:
 *  - Coherent world-space traveling wind sway + individual leaf-tuft cluster rustle (`GHIBLI_WIND_GLSL`)
 *  - Interior `contactAO` (`#22422d`)
 *  - Backlit warm chartreuse `foliageSSS` (`#b9e35b` / soft blossom glow) with breeze shimmer
 *  - Warm apricot terminator + cool cobalt shadow lift + dual-tone `valleyMist` / `mieScatter`
 */
function createPainterlyCanopyMaterial(
  sharedUniforms: GhibliShaderUniforms,
  options: {
    name: string
    isBlossom?: boolean
    doubleSided?: boolean
    swayScale?: number
  }
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.01,
    side: options.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    fog: false,
    name: options.name,
  })

  const swayScale = options.swayScale ?? 1.0
  const isBlossom = options.isBlossom ?? false

  mat.customProgramCacheKey = () =>
    `nahang_painterly_canopy_v5_${isBlossom ? 'blossom' : 'leaf'}_${options.doubleSided ? '2s' : '1s'}`

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uSwayScale = { value: swayScale }
    shader.uniforms.uIsBlossom = { value: isBlossom ? 1.0 : 0.0 }
    shader.uniforms.uColInteriorAO = {
      value: new THREE.Color(isBlossom ? '#8f5e84' : '#2a6e6d'),
    }
    shader.uniforms.uColFoliageSSS = {
      value: new THREE.Color(isBlossom ? '#ffe6f0' : '#c8eb59'),
    }
    shader.uniforms.uColSunlitRim = {
      value: new THREE.Color(isBlossom ? '#fff7fb' : '#b8dc56'),
    }
    shader.uniforms.uColUndersideWrap = {
      value: new THREE.Color(isBlossom ? '#7c6fa8' : '#2a6e6d'),
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec3 aCrownMeta;
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec3 vCrownMeta;
        varying float vCanopyGustSheen;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        uniform float uSwayScale;
        uniform vec4 uInteractorPos;
        ${GHIBLI_WIND_GLSL}
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        {
          vec3 instOrigin = vec3(0.0);
          mat3 instLinear = mat3(1.0);
          #ifdef USE_INSTANCING
            instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            instLinear = mat3(instanceMatrix);
          #endif
          mat3 worldLinear = mat3(modelMatrix) * instLinear;
          vec3 worldAnchor = (modelMatrix * vec4(instOrigin, 1.0)).xyz;
          vec3 worldVertBefore = worldAnchor + worldLinear * transformed;
          float gust = sampleTravelingWindGust(worldVertBefore.xz, uTime, uWindDir, uWindStrength);
          float gustSheen = sampleGhibliWindSheen(worldVertBefore.xz, uTime, uWindDir, uWindStrength);
          float heightWeight = smoothstep(0.7, 7.8, transformed.y);
          vec2 wDir = normalize(uWindDir + vec2(0.0001, 0.0));
          vec2 wPerp = vec2(-wDir.y, wDir.x);

          // Per-puff leaf-tuft cluster rustle in phase with traveling hillside breeze
          float puffPhase = aCrownMeta.z * 31.0 + dot(transformed.xyz, vec3(1.35, 0.92, -1.18)) + worldAnchor.x * 0.31 + worldAnchor.z * 0.23;
          float clusterRustleA = sin(uTime * 3.85 + puffPhase);
          float clusterRustleB = cos(uTime * 6.35 - puffPhase * 1.27);
          float rustleAmp = (0.055 + 0.115 * gust) * (0.30 + 0.70 * clamp(aCrownMeta.y, 0.0, 1.0));

          vec3 worldNormalApprox = normalize(worldLinear * objectNormal + vec3(0.0, 0.0001, 0.0));
          vec3 worldSway = vec3(
            (wDir.x * (gust * 0.62 * heightWeight + clusterRustleA * rustleAmp) + wPerp.x * clusterRustleB * rustleAmp * 0.65 + worldNormalApprox.x * clusterRustleA * rustleAmp * 0.45) * uSwayScale,
            (-gust * 0.10 * heightWeight + clusterRustleB * rustleAmp * 0.28) * uSwayScale,
            (wDir.y * (gust * 0.62 * heightWeight + clusterRustleA * rustleAmp) + wPerp.y * clusterRustleB * rustleAmp * 0.65 + worldNormalApprox.z * clusterRustleA * rustleAmp * 0.45) * uSwayScale
          );

          vec3 colX = worldLinear[0];
          vec3 colY = worldLinear[1];
          vec3 colZ = worldLinear[2];
          transformed += vec3(
            dot(worldSway, colX) / max(dot(colX, colX), 1e-5),
            dot(worldSway, colY) / max(dot(colY, colY), 1e-5),
            dot(worldSway, colZ) / max(dot(colZ, colZ), 1e-5)
          );

          // Low banana fronds & low shrub foliage gently brush aside when characters walk close
          if (uInteractorPos.w > 0.05 && transformed.y < 3.2) {
            vec2 toLeafXZ = worldVertBefore.xz - uInteractorPos.xz;
            float distXZ = length(toLeafXZ);
            float lowHeightMask = (1.0 - smoothstep(1.8, 3.2, transformed.y)) * smoothstep(2.8, 0.8, abs(worldVertBefore.y - (uInteractorPos.y + 1.0)));
            float frondPart = smoothstep(uInteractorPos.w * 1.15, 0.20, distXZ) * lowHeightMask * clamp(aCrownMeta.y, 0.2, 1.0);
            if (frondPart > 0.001) {
              vec2 radialXZ = distXZ > 0.001 ? (toLeafXZ / distXZ) : wDir;
              vec3 worldPush = vec3(radialXZ.x * frondPart * 0.48, -frondPart * 0.14, radialXZ.y * frondPart * 0.48);
              transformed += vec3(
                dot(worldPush, colX) / max(dot(colX, colX), 1e-5),
                dot(worldPush, colY) / max(dot(colY, colY), 1e-5),
                dot(worldPush, colZ) / max(dot(colZ, colZ), 1e-5)
              );
            }
          }
          vCanopyGustSheen = gustSheen;
        }
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 ghibliLocalPos = vec4(transformed, 1.0);
        vec3 ghibliLocalNormal = objectNormal;
        #ifdef USE_INSTANCING
          ghibliLocalPos = instanceMatrix * ghibliLocalPos;
          ghibliLocalNormal = mat3(instanceMatrix) * ghibliLocalNormal;
        #endif
        vGhibliWorldPos = (modelMatrix * ghibliLocalPos).xyz;
        vGhibliWorldNormal = normalize(mat3(modelMatrix) * ghibliLocalNormal);
        vCrownMeta = aCrownMeta;
        `
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec3 vCrownMeta;
        varying float vCanopyGustSheen;
        uniform float uIsBlossom;
        uniform vec3 uColInteriorAO;
        uniform vec3 uColFoliageSSS;
        uniform vec3 uColSunlitRim;
        uniform vec3 uColUndersideWrap;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float contactAO = clamp(vCrownMeta.x, 0.0, 1.0);
          float puffTone = vCrownMeta.z;
          vec3 nCrown = normalize(vGhibliWorldNormal);

          // Multi-scale painterly gouache bristle-brush leaf dabs so puffs read as hand-dabbed clusters
          float leafCluster = ghibliFbm2D(vGhibliWorldPos.xz * 0.56 + vec2(vGhibliWorldPos.y * 0.62));
          float leafBrush = ghibliBrushGrain(vGhibliWorldPos.xz * 0.92 + vec2(-vGhibliWorldPos.y * 0.54));
          float dabStep = smoothstep(0.32, 0.68, leafCluster + (leafBrush - 0.5) * 0.28);
          vec3 col = diffuseColor.rgb * (0.88 + 0.24 * dabStep + puffTone * 0.85);

          // Radiant lime-gold sunlit crown tops (#b8dc56) + subtle Kazuo Oga wind-crest leaf shimmer
          float topSun = smoothstep(-0.08, 0.72, nCrown.y);
          col = mix(col, mix(col, uColSunlitRim, 0.52), topSun * contactAO * (0.58 + 0.35 * dabStep));
          col = mix(col, vec3(0.86, 0.93, 0.54), vCanopyGustSheen * topSun * contactAO * 0.16 * uDayFactor * (1.0 - uIsBlossom * 0.55));

          // Cool viridian-teal underside wrap (#2a6e6d) — eliminates dark olive/brown canopy bellies!
          float underBelly = smoothstep(0.24, -0.58, nCrown.y);
          col = mix(col, mix(col, uColUndersideWrap, 0.58), underBelly * 0.68);

          // Luminous cool viridian-teal interior contactAO (#2a6e6d)
          col = mix(uColInteriorAO, col, smoothstep(0.0, 0.82, contactAO));
          col *= mix(1.0, 0.85, uWetness * 0.65);
          diffuseColor.rgb = col;
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(vGhibliWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          float contactAO = clamp(vCrownMeta.x, 0.0, 1.0);
          float rimExposure = clamp(vCrownMeta.y, 0.0, 1.0);
          vec3 sunDir = normalize(uSunDirection);
          float ndl = dot(normalW, sunDir);

          // 1. Lift cast shadows on foliage toward cool cerulean-teal (#2a6e6d / #357482)
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.70
          );

          // 2. Crisp Kazuo Oga golden-lime cel-gouache sunlit crown highlight (NO muddy orange terminator on leaves!)
          float celCrown = smoothstep(0.14, 0.56, ndl) * uDayFactor;
          vec3 crownHighlight = mix(uColSunlitRim, uSunColor, 0.35) * diffuseColor.rgb * celCrown * 0.28;
          outgoingLight += crownHighlight;

          // 3. Generous sky-hemisphere cool viridian-teal wrap fill on canopy undersides (NEVER dark brown/black!)
          float shadeWrap = smoothstep(0.32, -0.45, ndl);
          float bellyWrap = smoothstep(0.28, -0.55, normalW.y);
          vec3 skyTealFill = mix(uColUndersideWrap, mix(uSkyZenithColor, uSkyHorizonColor, 0.35), 0.36);
          float wrapStrength = mix(0.08, 0.28, uDayFactor) * max(shadeWrap, bellyWrap * 0.85);
          outgoingLight += skyTealFill * (0.36 + 0.64 * diffuseColor.rgb) * wrapStrength;

          // 4. Backlit warm chartreuse foliageSSS (#c8eb59) + rustling Komorebi leaf-gap shimmer
          vec3 viewToCam = normalize(cameraPosition - vGhibliWorldPos);
          float backScatter = pow(max(dot(viewToCam, -sunDir), 0.0), 2.0);
          float grazRim = pow(1.0 - abs(dot(normalW, viewToCam)), 2.1) * max(ndl * 0.5 + 0.5, 0.0);
          float leafShimmer = 0.5 + 0.5 * sin(uTime * 4.35 + dot(vGhibliWorldPos.xz, uWindDir * 1.9) + vGhibliWorldPos.y * 1.45 + vCrownMeta.z * 23.0);
          float sssShimmerBoost = 1.0 + 0.26 * vCanopyGustSheen + 0.20 * leafShimmer * (0.35 + 0.65 * vCanopyGustSheen);
          float sssWeight = (backScatter * (0.38 + 0.62 * rimExposure) + grazRim * 0.30) * uDayFactor * (0.42 + 0.58 * contactAO) * sssShimmerBoost;
          outgoingLight += uColFoliageSSS * sssWeight * mix(0.44, 0.30, uIsBlossom);

          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);
        }
        #include <opaque_fragment>
        `
      )
  }

  return mat
}

/**
 * Self-contained wind-swaying gouache material for bamboo culms (`Tre / Nứa`) & banana stems.
 * Explicitly binds & declares `uTime`, `uWindDir`, `uWindStrength`, and `GHIBLI_WIND_GLSL` in vertex
 * shader and `GHIBLI_COMMON_GLSL` in fragment shader (zero chained `onBeforeCompile` hazards!).
 */
function createBambooCulmMaterial(
  sharedUniforms: GhibliShaderUniforms
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.79,
    metalness: 0.02,
    fog: false,
    name: 'NaHangBambooCulmGouache',
  })

  mat.customProgramCacheKey = () => 'nahang_bamboo_culm_wind_v3'

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        ${GHIBLI_WIND_GLSL}
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        {
          vec3 instOrigin = vec3(0.0);
          mat3 instLinear = mat3(1.0);
          #ifdef USE_INSTANCING
            instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            instLinear = mat3(instanceMatrix);
          #endif
          mat3 worldLinear = mat3(modelMatrix) * instLinear;
          vec3 worldAnchor = (modelMatrix * vec4(instOrigin, 1.0)).xyz;
          float gust = sampleTravelingWindGust(worldAnchor.xz, uTime, uWindDir, uWindStrength);
          float hWeight = smoothstep(0.4, 7.6, transformed.y);
          vec2 wDir = normalize(uWindDir + vec2(0.0001, 0.0));
          vec3 worldCulmSway = vec3(wDir.x * gust * 0.62 * hWeight, -gust * 0.08 * hWeight, wDir.y * gust * 0.62 * hWeight);
          vec3 colX = worldLinear[0];
          vec3 colY = worldLinear[1];
          vec3 colZ = worldLinear[2];
          transformed += vec3(
            dot(worldCulmSway, colX) / max(dot(colX, colX), 1e-5),
            dot(worldCulmSway, colY) / max(dot(colY, colY), 1e-5),
            dot(worldCulmSway, colZ) / max(dot(colZ, colZ), 1e-5)
          );
        }
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 ghibliLocalPos = vec4(transformed, 1.0);
        vec3 ghibliLocalNormal = objectNormal;
        #ifdef USE_INSTANCING
          ghibliLocalPos = instanceMatrix * ghibliLocalPos;
          ghibliLocalNormal = mat3(instanceMatrix) * ghibliLocalNormal;
        #endif
        vGhibliWorldPos = (modelMatrix * ghibliLocalPos).xyz;
        vGhibliWorldNormal = normalize(mat3(modelMatrix) * ghibliLocalNormal);
        `
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float culmGrain = ghibliBrushGrain(vGhibliWorldPos.xz * 1.1 + vec2(vGhibliWorldPos.y * 0.85));
          diffuseColor.rgb *= (0.92 + 0.16 * culmGrain) * mix(1.0, 0.84, uWetness * 0.7);
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(vGhibliWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            0.18,
            0.25
          );
          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);
        }
        #include <opaque_fragment>
        `
      )
  }

  return mat
}

/**
 * Ground-Blended Ribbon Grass & Low Fern/Shrub Meadow Shader:
 *  - Root (`bladeHeight01 == 0`) stays 100% locked at `0.00m` and blends seamlessly into `computeGhibliMeadowBaseColor`
 *  - Coherent world-space quadratic breeze arc + `-dy` foreshortening + tip flutter (`sampleTravelingWindGust`)
 *  - Kazuo Oga Wind-Crest Sheen (`sampleGhibliWindSheen` -> `mix(albedo, vec3(0.86, 0.93, 0.54), gustCrest * bladeHeightFactor * 0.34 * uDayFactor)`)
 *  - Reactive player/character grass & fern parting (`uInteractorPos`: `smoothstep(interactorRadius, 0.15, distXZ) * bladeHeightFactor`)!
 */
function createRibbonGrassMaterial(
  sharedUniforms: GhibliShaderUniforms,
  options?: { isFernShrub?: boolean }
): THREE.MeshStandardMaterial {
  const isFern = Boolean(options?.isFernShrub)
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: isFern ? 0.83 : 0.86,
    metalness: 0.01,
    side: THREE.DoubleSide,
    fog: false,
    name: isFern ? 'NaHangMeadowFernShrubGouache' : 'NaHangRibbonGrassMeadowGouache',
  })

  mat.customProgramCacheKey = () =>
    `nahang_ribbon_grass_meadow_v5_${isFern ? 'fern' : 'grass'}`

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uColTipSage = {
      value: new THREE.Color(isFern ? '#8ec44d' : '#a4cc52'),
    }
    shader.uniforms.uColTipGold = {
      value: new THREE.Color(isFern ? '#cfd462' : '#e5d46a'),
    }
    shader.uniforms.uColFlowerIvory = { value: new THREE.Color('#fbf6e4') }
    shader.uniforms.uColFlowerButtercup = { value: new THREE.Color('#f5c84c') }
    shader.uniforms.uColFlowerLavender = { value: new THREE.Color('#b8a9de') }
    shader.uniforms.uColGrassSSS = {
      value: new THREE.Color(isFern ? '#b4e058' : '#c6ea5c'),
    }
    shader.uniforms.uWindBendScale = { value: isFern ? 0.44 : 0.64 }
    shader.uniforms.uForeshortenScale = { value: isFern ? 0.18 : 0.24 }
    shader.uniforms.uIsFernShrub = { value: isFern ? 1.0 : 0.0 }
    shader.uniforms.uRadialPartScale = { value: isFern ? 0.62 : 0.72 }
    shader.uniforms.uDownPartScale = { value: isFern ? 0.22 : 0.28 }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec2 aBladeMeta;
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec2 vBladeMeta;
        varying float vWindGust;
        varying float vGustCrest;
        varying float vInteractorBend;
        varying vec2 vWorldAnchorXZ;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        uniform vec4 uInteractorPos;
        uniform float uWindBendScale;
        uniform float uForeshortenScale;
        uniform float uRadialPartScale;
        uniform float uDownPartScale;
        ${GHIBLI_WIND_GLSL}
        `
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        // Align grass lighting normal smoothly upward so blades share exact ground luminance (zero dark stipple!)
        objectNormal = normalize(vec3(objectNormal.x * 0.14, 0.99, objectNormal.z * 0.14));
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        {
          vec3 instOrigin = vec3(0.0);
          mat3 instLinear = mat3(1.0);
          #ifdef USE_INSTANCING
            instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            instLinear = mat3(instanceMatrix);
          #endif
          mat3 worldLinear = mat3(modelMatrix) * instLinear;
          vec3 worldAnchor = (modelMatrix * vec4(instOrigin, 1.0)).xyz;
          vec3 worldBladeBefore = worldAnchor + worldLinear * transformed;

          float h = clamp(aBladeMeta.x, 0.0, 1.0);
          float bend = h * h;
          vec2 wDir = normalize(uWindDir + vec2(0.0001, 0.0));
          vec2 wPerp = vec2(-wDir.y, wDir.x);

          float gust = sampleTravelingWindGust(worldBladeBefore.xz, uTime, uWindDir, uWindStrength);
          float gustCrest = sampleGhibliWindSheen(worldBladeBefore.xz, uTime, uWindDir, uWindStrength);

          // Quadratic world-space bend + tip flutter + -dy arc foreshortening (strictly 0.00m at h == 0!)
          float arcReach = gust * uWindBendScale * bend;
          float flutterPhase = uTime * 5.6 + aBladeMeta.y * 23.0 + dot(worldBladeBefore.xz, vec2(0.47, -0.39));
          float flutterAmp = (0.015 + 0.062 * gust + 0.032 * gustCrest) * bend;
          float flutterAlong = sin(flutterPhase) * flutterAmp;
          float flutterAcross = cos(flutterPhase * 1.27 + 1.1) * flutterAmp * 0.68;

          float windDx = wDir.x * (arcReach + flutterAlong) + wPerp.x * flutterAcross;
          float windDz = wDir.y * (arcReach + flutterAlong) + wPerp.y * flutterAcross;
          float horizSq = windDx * windDx + windDz * windDz;
          float windDy = -(uForeshortenScale * bend * gust + 0.36 * horizSq);
          vec3 worldWindDisp = vec3(windDx, windDy, windDz);

          vec3 colX = worldLinear[0];
          vec3 colY = worldLinear[1];
          vec3 colZ = worldLinear[2];
          transformed += vec3(
            dot(worldWindDisp, colX) / max(dot(colX, colX), 1e-5),
            dot(worldWindDisp, colY) / max(dot(colY, colY), 1e-5),
            dot(worldWindDisp, colZ) / max(dot(colZ, colZ), 1e-5)
          );

          // Reactive Studio Ghibli / Nintendo meadow parting around walking/running character
          float partBend = 0.0;
          float interactorRadius = uInteractorPos.w;
          if (interactorRadius > 0.05) {
            vec2 toBladeXZ = worldBladeBefore.xz - uInteractorPos.xz;
            float distXZ = length(toBladeXZ);
            float verticalProximity = smoothstep(3.2, 0.75, abs(worldAnchor.y - uInteractorPos.y));
            float bladeHeightFactor = h * (0.35 + 0.65 * h);
            partBend = smoothstep(interactorRadius, 0.15, distXZ) * bladeHeightFactor * verticalProximity;
            if (partBend > 0.0005) {
              vec2 radialDirXZ = distXZ > 0.001 ? (toBladeXZ / distXZ) : wDir;
              vec3 worldPush = vec3(
                radialDirXZ.x * partBend * uRadialPartScale,
                -partBend * uDownPartScale,
                radialDirXZ.y * partBend * uRadialPartScale
              );
              transformed += vec3(
                dot(worldPush, colX) / max(dot(colX, colX), 1e-5),
                dot(worldPush, colY) / max(dot(colY, colY), 1e-5),
                dot(worldPush, colZ) / max(dot(colZ, colZ), 1e-5)
              );
            }
          }

          vWindGust = gust;
          vGustCrest = gustCrest;
          vInteractorBend = partBend;
          vWorldAnchorXZ = worldAnchor.xz;
        }
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 ghibliLocalPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ghibliLocalPos = instanceMatrix * ghibliLocalPos;
        #endif
        vGhibliWorldPos = (modelMatrix * ghibliLocalPos).xyz;
        vGhibliWorldNormal = vec3(0.0, 1.0, 0.0);
        vBladeMeta = aBladeMeta;
        `
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec2 vBladeMeta;
        varying float vWindGust;
        varying float vGustCrest;
        varying float vInteractorBend;
        varying vec2 vWorldAnchorXZ;
        uniform vec3 uColTipSage;
        uniform vec3 uColTipGold;
        uniform vec3 uColFlowerIvory;
        uniform vec3 uColFlowerButtercup;
        uniform vec3 uColFlowerLavender;
        uniform vec3 uColGrassSSS;
        uniform float uIsFernShrub;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float h = clamp(vBladeMeta.x, 0.0, 1.0);
          float bladeHeightFactor = h * (0.35 + 0.65 * h);

          // Ground-matched base melts 100% seamlessly into computeGhibliMeadowBaseColor at (x, z)
          vec3 warmBase = diffuseColor.rgb * 1.02;
          vec3 tipCol = mix(uColTipSage, uColTipGold, clamp(vBladeMeta.y * 0.76, 0.0, 0.66));

          // Subtle Kazuo Oga hillside wildflower tip dabs (#fbf6e4, #f5c84c, #b8a9de) for 180m drift readability
          if (uIsFernShrub < 0.5) {
            float tuftHash = ghibliHash21(floor(vWorldAnchorXZ * 1.25));
            float driftPatch = ghibliFbm2D(vWorldAnchorXZ * 0.055 + vec2(4.2, -7.8));
            float isFlowerBlade = step(0.84, vBladeMeta.y) * step(0.82, tuftHash) * smoothstep(0.74, 0.98, h);
            vec3 flowerCol = driftPatch < 0.42
              ? uColFlowerIvory
              : (driftPatch < 0.76 ? uColFlowerButtercup : uColFlowerLavender);
            tipCol = mix(tipCol, flowerCol, isFlowerBlade * 0.85);
          }

          vec3 bladeCol = mix(warmBase, mix(warmBase, tipCol, 0.68), smoothstep(0.08, 0.96, h));

          // Kazuo Oga Wind-Crest Sheen: warm sunlit chartreuse-ivory highlight sweeping across hillsides!
          float gustCrest = clamp(vGustCrest, 0.0, 1.0);
          bladeCol = mix(
            bladeCol,
            vec3(0.86, 0.93, 0.54),
            gustCrest * bladeHeightFactor * 0.34 * uDayFactor
          );
          bladeCol *= 1.0 + vInteractorBend * 0.10 * uDayFactor;

          diffuseColor.rgb = bladeCol * mix(1.0, 0.86, uWetness * 0.65);
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(vGhibliWorldNormal);
          float h = clamp(vBladeMeta.x, 0.0, 1.0);
          float bladeHeightFactor = h * (0.35 + 0.65 * h);

          // Match cast tree/cliff shadows on grass tufts to terrain's cool cerulean-teal shadow wash!
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.74
          );
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            0.22,
            0.28
          );
          vec3 viewToCam = normalize(cameraPosition - vGhibliWorldPos);
          float backSun = pow(max(dot(viewToCam, -normalize(uSunDirection)), 0.0), 2.0);
          outgoingLight += uColGrassSSS * backSun * h * 0.30 * uDayFactor;
          outgoingLight += vec3(0.86, 0.93, 0.54) * clamp(vGustCrest, 0.0, 1.0) * bladeHeightFactor * 0.12 * uDayFactor;
          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);
        }
        #include <opaque_fragment>
        `
      )
  }

  return mat
}

/**
 * Kazuo Oga Matte Gouache 3D Wildflower Tuft Material:
 *  - Renders warm ivory daisies (`#fbf6e4`), golden buttercups (`#f5c84c`), and soft highland lavender (`#b8a9de`)
 *  - Shares exact world-space quadratic wind arc, `-dy` foreshortening, and character parting with `createRibbonGrassMaterial`!
 */
function createWildflowerTuftMaterial(
  sharedUniforms: GhibliShaderUniforms
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.01,
    side: THREE.DoubleSide,
    fog: false,
    name: 'NaHangGhibliWildflowerGouache',
  })

  mat.customProgramCacheKey = () => 'nahang_ghibli_wildflower_v2'

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uColStemBase = { value: new THREE.Color('#4d8f44') }
    shader.uniforms.uColStemTip = { value: new THREE.Color('#83be4d') }
    shader.uniforms.uColStamenGold = { value: new THREE.Color('#f0b636') }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec3 aFlowerMeta;
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec3 vFlowerMeta;
        varying float vGustCrest;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        uniform vec4 uInteractorPos;
        ${GHIBLI_WIND_GLSL}
        `
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        objectNormal = normalize(vec3(objectNormal.x * 0.16, 0.985, objectNormal.z * 0.16));
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        {
          vec3 instOrigin = vec3(0.0);
          mat3 instLinear = mat3(1.0);
          #ifdef USE_INSTANCING
            instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            instLinear = mat3(instanceMatrix);
          #endif
          mat3 worldLinear = mat3(modelMatrix) * instLinear;
          vec3 worldAnchor = (modelMatrix * vec4(instOrigin, 1.0)).xyz;
          vec3 worldVertBefore = worldAnchor + worldLinear * transformed;

          float h = clamp(aFlowerMeta.x, 0.0, 1.0);
          float bend = h * h;
          vec2 wDir = normalize(uWindDir + vec2(0.0001, 0.0));
          vec2 wPerp = vec2(-wDir.y, wDir.x);

          float gust = sampleTravelingWindGust(worldVertBefore.xz, uTime, uWindDir, uWindStrength);
          float gustCrest = sampleGhibliWindSheen(worldVertBefore.xz, uTime, uWindDir, uWindStrength);

          float arcReach = gust * 0.64 * bend;
          float flutterPhase = uTime * 5.6 + aFlowerMeta.y * 23.0 + dot(worldVertBefore.xz, vec2(0.47, -0.39));
          float flutterAmp = (0.015 + 0.062 * gust + 0.032 * gustCrest) * bend;
          float flutterAlong = sin(flutterPhase) * flutterAmp;
          float flutterAcross = cos(flutterPhase * 1.27 + 1.1) * flutterAmp * 0.68;

          float windDx = wDir.x * (arcReach + flutterAlong) + wPerp.x * flutterAcross;
          float windDz = wDir.y * (arcReach + flutterAlong) + wPerp.y * flutterAcross;
          float horizSq = windDx * windDx + windDz * windDz;
          float windDy = -(0.24 * bend * gust + 0.36 * horizSq);
          vec3 worldWindDisp = vec3(windDx, windDy, windDz);

          vec3 colX = worldLinear[0];
          vec3 colY = worldLinear[1];
          vec3 colZ = worldLinear[2];
          transformed += vec3(
            dot(worldWindDisp, colX) / max(dot(colX, colX), 1e-5),
            dot(worldWindDisp, colY) / max(dot(colY, colY), 1e-5),
            dot(worldWindDisp, colZ) / max(dot(colZ, colZ), 1e-5)
          );

          float interactorRadius = uInteractorPos.w;
          if (interactorRadius > 0.05) {
            vec2 toBladeXZ = worldVertBefore.xz - uInteractorPos.xz;
            float distXZ = length(toBladeXZ);
            float verticalProximity = smoothstep(3.2, 0.75, abs(worldAnchor.y - uInteractorPos.y));
            float bladeHeightFactor = h * (0.35 + 0.65 * h);
            float partBend = smoothstep(interactorRadius, 0.15, distXZ) * bladeHeightFactor * verticalProximity;
            if (partBend > 0.0005) {
              vec2 radialDirXZ = distXZ > 0.001 ? (toBladeXZ / distXZ) : wDir;
              vec3 worldPush = vec3(radialDirXZ.x * partBend * 0.72, -partBend * 0.28, radialDirXZ.y * partBend * 0.72);
              transformed += vec3(
                dot(worldPush, colX) / max(dot(colX, colX), 1e-5),
                dot(worldPush, colY) / max(dot(colY, colY), 1e-5),
                dot(worldPush, colZ) / max(dot(colZ, colZ), 1e-5)
              );
            }
          }
          vGustCrest = gustCrest;
        }
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 ghibliLocalPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ghibliLocalPos = instanceMatrix * ghibliLocalPos;
        #endif
        vGhibliWorldPos = (modelMatrix * ghibliLocalPos).xyz;
        vGhibliWorldNormal = vec3(0.0, 1.0, 0.0);
        vFlowerMeta = aFlowerMeta;
        `
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec3 vFlowerMeta;
        varying float vGustCrest;
        uniform vec3 uColStemBase;
        uniform vec3 uColStemTip;
        uniform vec3 uColStamenGold;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float h = clamp(vFlowerMeta.x, 0.0, 1.0);
          float partKind = vFlowerMeta.z;
          vec3 stemCol = mix(uColStemBase, uColStemTip, smoothstep(0.0, 0.75, h));
          vec3 petalCol = diffuseColor.rgb;
          vec3 col = partKind < 0.25
            ? stemCol
            : (partKind < 0.75 ? uColStamenGold : mix(uColStamenGold, petalCol, 0.88));
          col = mix(col, vec3(0.95, 0.97, 0.78), clamp(vGustCrest, 0.0, 1.0) * h * 0.22 * uDayFactor);
          diffuseColor.rgb = col * mix(1.0, 0.86, uWetness * 0.6);
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(vGhibliWorldNormal);
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.68
          );
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            0.22,
            0.28
          );
          outgoingLight += diffuseColor.rgb * smoothstep(0.4, 1.0, vFlowerMeta.z) * 0.14 * uDayFactor;
          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);
        }
        #include <opaque_fragment>
        `
      )
  }

  return mat
}

function buildDefaultMeadowClearings(
  worldWidthM: number,
  worldDepthM: number
): MeadowClearingZone[] {
  const sx = worldWidthM / 1440.0
  const sz = worldDepthM / 1120.0
  const scaleR = 0.5 * (sx + sz)

  return [
    {
      id: 'la_ca_quan_riverside_lawn',
      center: [-395 * sx, 285 * sz],
      innerRadiusM: 54 * scaleR,
      outerRadiusM: 92 * scaleR,
      grassDensity: 1.35,
    },
    {
      id: 'na_hang_camping_meadow',
      center: [-485 * sx, 368 * sz],
      innerRadiusM: 58 * scaleR,
      outerRadiusM: 98 * scaleR,
      grassDensity: 1.3,
    },
    {
      id: 'dividing_mole_and_tailrace_lawn',
      center: [-168 * sx, 138 * sz],
      innerRadiusM: 46 * scaleR,
      outerRadiusM: 78 * scaleR,
      grassDensity: 1.25,
    },
    {
      id: 'south_bank_meadow_terrace',
      center: [-18 * sx, 196 * sz],
      innerRadiusM: 58 * scaleR,
      outerRadiusM: 98 * scaleR,
      grassDensity: 1.3,
    },
    {
      id: 'dam_se_overlook_meadow',
      center: [315 * sx, 185 * sz],
      innerRadiusM: 44 * scaleR,
      outerRadiusM: 76 * scaleR,
      grassDensity: 1.2,
    },
    {
      id: 'nw_foothill_homestead_clearing',
      center: [-310 * sx, -110 * sz],
      innerRadiusM: 42 * scaleR,
      outerRadiusM: 74 * scaleR,
      grassDensity: 1.15,
    },
  ]
}

/**
 * Expands meadow scatter beyond the small inner tree-free clearings to clothe terraced rice/tea
 * bund margins, Tày foothill hillsides, riverside festival banks, and cove slopes in lush grass!
 */
function buildExpandedMeadowScatterZones(
  worldWidthM: number,
  worldDepthM: number,
  baseClearings: ReadonlyArray<MeadowClearingZone>
): MeadowClearingZone[] {
  const sx = worldWidthM / 1440.0
  const sz = worldDepthM / 1120.0
  const scaleR = 0.5 * (sx + sz)

  const expanded: MeadowClearingZone[] = baseClearings.map((c) => ({
    ...c,
    innerRadiusM: c.innerRadiusM * 1.15,
    outerRadiusM: c.outerRadiusM * 1.48,
    grassDensity: Math.max(1.15, (c.grassDensity ?? 1.0) * 1.15),
  }))

  const hillsideAndTerraceZones: ReadonlyArray<MeadowClearingZone> = [
    {
      id: 'tay_foothill_terraces_and_tea_bunds',
      center: [-588 * sx, 252 * sz],
      innerRadiusM: 68 * scaleR,
      outerRadiusM: 142 * scaleR,
      grassDensity: 1.45,
    },
    {
      id: 'watermill_gorge_sunny_banks',
      center: [-628 * sx, 224 * sz],
      innerRadiusM: 38 * scaleR,
      outerRadiusM: 88 * scaleR,
      grassDensity: 1.3,
    },
    {
      id: 'riverside_cay_neu_festival_banks',
      center: [-575 * sx, 445 * sz],
      innerRadiusM: 62 * scaleR,
      outerRadiusM: 128 * scaleR,
      grassDensity: 1.4,
    },
    {
      id: 'west_contour_homestead_slopes',
      center: [-525 * sx, 42 * sz],
      innerRadiusM: 56 * scaleR,
      outerRadiusM: 124 * scaleR,
      grassDensity: 1.25,
    },
    {
      id: 'south_ql279_valley_hillside',
      center: [-365 * sx, 385 * sz],
      innerRadiusM: 64 * scaleR,
      outerRadiusM: 136 * scaleR,
      grassDensity: 1.32,
    },
    {
      id: 'hao_nam_cove_sunny_slope',
      center: [-340 * sx, -230 * sz],
      innerRadiusM: 48 * scaleR,
      outerRadiusM: 108 * scaleR,
      grassDensity: 1.22,
    },
    {
      id: 'east_overlook_rolling_hillside',
      center: [245 * sx, 245 * sz],
      innerRadiusM: 58 * scaleR,
      outerRadiusM: 128 * scaleR,
      grassDensity: 1.28,
    },
  ]

  for (let i = 0; i < hillsideAndTerraceZones.length; i++) {
    expanded.push(hillsideAndTerraceZones[i])
  }
  return expanded
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(a) | 0
  let y = Math.abs(b) | 0
  while (y !== 0) {
    const t = x % y
    x = y
    y = t
  }
  return x
}

/**
 * Deterministically permutes an instance array via a coprime golden-ratio stride so that
 * any prefix `[0 .. Math.round(N * tierScale))` (`100%`, `65%`, `32%`) preserves uniform
 * spatial density across clearings, hillsides, footpath verges, and riverbanks!
 */
function permuteForUniformTierScaling(
  items: ReadonlyArray<InstanceTransformColor>
): InstanceTransformColor[] {
  const n = items.length
  if (n <= 2) return items.slice()
  let stride = Math.max(1, Math.floor(n * 0.61803398875))
  while (gcdInt(stride, n) !== 1) {
    stride = (stride + 1) % n
    if (stride === 0) stride = 1
  }
  const out = new Array<InstanceTransformColor>(n)
  let idx = 0
  for (let i = 0; i < n; i++) {
    out[i] = items[idx]
    idx = (idx + stride) % n
  }
  return out
}

function buildCanopySunbeamAnchors(
  terrain: NaHangTerrainAccess,
  clearings: ReadonlyArray<MeadowClearingZone>,
  broadleafAList: ReadonlyArray<InstanceTransformColor>,
  broadleafBList: ReadonlyArray<InstanceTransformColor>,
  floweringList: ReadonlyArray<InstanceTransformColor>,
  bambooLeafList: ReadonlyArray<InstanceTransformColor>
): CanopySunbeamAnchor[] {
  const sx = terrain.worldWidthM / 1440.0
  const sz = terrain.worldDepthM / 1120.0
  const scaleR = 0.5 * (sx + sz)

  const heroFocalSpots: ReadonlyArray<readonly [number, number, number]> = [
    [-632 * sx, 226 * sz, 95 * scaleR], // Tày Watermill & Forge gorge
    [-598 * sx, 254 * sz, 125 * scaleR], // Tày Foothill Terraces & Nà Tông stilt village
    [-622 * sx, 246 * sz, 85 * scaleR], // Chuông & Trống Dao sacred grove
    [-576 * sx, 236 * sz, 90 * scaleR], // Shan Tuyết ancient tea grove
    [-548 * sx, 404 * sz, 115 * scaleR], // La Cà Quán riverside garden
    [-593 * sx, 474 * sz, 110 * scaleR], // Cây Nêu riverside festival margin
    [-485 * sx, 368 * sz, 115 * scaleR], // Na Hang Camping bridgehead grove
    [-345 * sx, -255 * sz, 105 * scaleR], // Hào Nam cove slope
    [315 * sx, 185 * sz, 95 * scaleR], // SE Dam Overlook grove
  ]

  interface ScoredCandidate {
    anchor: CanopySunbeamAnchor
    score: number
    orderIdx: number
  }
  const candidates: ScoredCandidate[] = []
  let orderCounter = 0

  const pushCandidates = (
    list: ReadonlyArray<InstanceTransformColor>,
    kind: CanopySunbeamAnchor['kind'],
    baseCrownY: number,
    baseCrownRadiusM: number,
    speciesBonus: number
  ): void => {
    for (let i = 0; i < list.length; i++) {
      const it = list[i]
      const crownY = it.y + baseCrownY * it.scaleY
      const crownRadiusM = baseCrownRadiusM * it.scaleXZ
      const { marginBand } = evaluateClearingFactor(it.x, it.z, clearings)
      const roadDist = terrain.getRoadDistance?.(it.x, it.z) ?? 999.0
      const pathBonus = roadDist >= 10.0 && roadDist <= 42.0 ? 0.34 : 0.0
      const riverBonus =
        it.y < terrain.tailraceWaterY + 15.0 ||
        (it.y >= terrain.reservoirWaterY + 0.8 && it.y < terrain.reservoirWaterY + 13.0)
          ? 0.26
          : 0.0

      let heroBonus = 0.0
      for (let h = 0; h < heroFocalSpots.length; h++) {
        const spot = heroFocalSpots[h]
        const d = Math.hypot(it.x - spot[0], it.z - spot[1])
        if (d < spot[2]) {
          const w = 1.0 - d / Math.max(1.0, spot[2])
          if (w * 0.95 > heroBonus) heroBonus = w * 0.95
        }
      }

      const jitter = hash11((orderCounter + 1) * 3.71 + 19.3) * 0.22
      const score = heroBonus + marginBand * 0.58 + pathBonus + riverBonus + speciesBonus + jitter
      candidates.push({
        anchor: {
          x: it.x,
          y: crownY,
          z: it.z,
          crownRadiusM,
          kind,
        },
        score,
        orderIdx: orderCounter++,
      })
    }
  }

  pushCandidates(broadleafAList, 'broadleaf', 6.2, 5.6, 0.12)
  pushCandidates(broadleafBList, 'broadleaf', 7.4, 5.1, 0.1)
  pushCandidates(floweringList, 'hoa_ban', 5.3, 4.5, 0.32)
  pushCandidates(bambooLeafList, 'bamboo', 6.0, 4.4, 0.28)

  candidates.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.orderIdx - b.orderIdx))

  const targetMaxAnchors = 148
  const minTargetAnchors = 128
  const selected: CanopySunbeamAnchor[] = []
  const used = new Uint8Array(candidates.length)

  const selectWithSpacing = (minDistM: number): void => {
    const minDistSq = minDistM * minDistM
    for (let i = 0; i < candidates.length && selected.length < targetMaxAnchors; i++) {
      if (used[i]) continue
      const cand = candidates[i].anchor
      let tooClose = false
      for (let j = 0; j < selected.length; j++) {
        const dx = cand.x - selected[j].x
        const dz = cand.z - selected[j].z
        if (dx * dx + dz * dz < minDistSq) {
          tooClose = true
          break
        }
      }
      if (!tooClose) {
        used[i] = 1
        selected.push(cand)
      }
    }
  }

  selectWithSpacing(Math.max(5.5, 14.5 * scaleR))
  if (selected.length < minTargetAnchors) {
    selectWithSpacing(Math.max(3.2, 8.2 * scaleR))
  }
  if (selected.length < 120) {
    selectWithSpacing(1.5)
  }

  return selected
}

function evaluateClearingFactor(
  x: number,
  z: number,
  clearings: ReadonlyArray<MeadowClearingZone>
): { clearingOpenness: number; marginBand: number; grassBoost: number } {
  let maxOpen = 0.0
  let maxMargin = 0.0
  let maxGrass = 0.0

  for (let i = 0; i < clearings.length; i++) {
    const c = clearings[i]
    const dist = Math.hypot(x - c.center[0], z - c.center[1])
    if (dist >= c.outerRadiusM) continue

    const t = Math.max(
      0.0,
      Math.min(1.0, (dist - c.innerRadiusM) / Math.max(1.0, c.outerRadiusM - c.innerRadiusM))
    )
    const smoothOpen = 1.0 - t * t * (3.0 - 2.0 * t)
    if (smoothOpen > maxOpen) maxOpen = smoothOpen

    const margin = Math.sin(t * Math.PI)
    if (margin > maxMargin) maxMargin = margin

    const g = (c.grassDensity ?? 1.0) * (0.35 + 0.65 * smoothOpen)
    if (g > maxGrass) maxGrass = g
  }

  return { clearingOpenness: maxOpen, marginBand: maxMargin, grassBoost: maxGrass }
}

const DIAG_INV_SQRT2 = Math.SQRT1_2

function isInsideCourtyardOverlay(
  x: number,
  z: number,
  courtyards: ForestsAndMeadowsOptions['courtyards'],
  padM: number
): boolean {
  if (!courtyards) return false
  for (let i = 0; i < courtyards.length; i++) {
    const cy = courtyards[i]
    const dx = x - cy.center[0]
    const dz = z - cy.center[1]
    const maxR = Math.max(cy.radiiM[0], cy.radiiM[1]) + padM
    if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) continue
    const rot = cy.rotationRad ?? 0
    const c = Math.cos(rot)
    const s = Math.sin(rot)
    const lx = dx * c + dz * s
    const lz = -dx * s + dz * c
    const rx = Math.max(1.0, cy.radiiM[0] + padM)
    const rz = Math.max(1.0, cy.radiiM[1] + padM)
    if ((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1.0) {
      return true
    }
  }
  return false
}

function isClearOfWaterAndStructures(
  terrain: NaHangTerrainAccess,
  x: number,
  z: number,
  waterPadM: number,
  structPadM: number,
  courtyards?: ForestsAndMeadowsOptions['courtyards']
): boolean {
  const wd = waterPadM * DIAG_INV_SQRT2
  if (
    terrain.isReservoirWater(x, z) ||
    terrain.isTailraceWater(x, z) ||
    terrain.isReservoirWater(x + waterPadM, z) ||
    terrain.isReservoirWater(x - waterPadM, z) ||
    terrain.isReservoirWater(x, z + waterPadM) ||
    terrain.isReservoirWater(x, z - waterPadM) ||
    terrain.isReservoirWater(x + wd, z + wd) ||
    terrain.isReservoirWater(x - wd, z + wd) ||
    terrain.isReservoirWater(x + wd, z - wd) ||
    terrain.isReservoirWater(x - wd, z - wd) ||
    terrain.isTailraceWater(x + waterPadM, z) ||
    terrain.isTailraceWater(x - waterPadM, z) ||
    terrain.isTailraceWater(x, z + waterPadM) ||
    terrain.isTailraceWater(x, z - waterPadM) ||
    terrain.isTailraceWater(x + wd, z + wd) ||
    terrain.isTailraceWater(x - wd, z + wd) ||
    terrain.isTailraceWater(x + wd, z - wd) ||
    terrain.isTailraceWater(x - wd, z - wd)
  ) {
    return false
  }

  if (isInsideCourtyardOverlay(x, z, courtyards, structPadM * 0.65)) {
    return false
  }

  const checkStruct = terrain.isStructureFootprint
  if (checkStruct) {
    const sd = structPadM * DIAG_INV_SQRT2
    if (
      checkStruct(x, z) ||
      checkStruct(x + structPadM, z) ||
      checkStruct(x - structPadM, z) ||
      checkStruct(x, z + structPadM) ||
      checkStruct(x, z - structPadM) ||
      checkStruct(x + sd, z + sd) ||
      checkStruct(x - sd, z + sd) ||
      checkStruct(x + sd, z - sd) ||
      checkStruct(x - sd, z - sd)
    ) {
      return false
    }

    // Inner half-radius ring prevents narrow workshops, pylons, or 220kV corridors from slipping between center & outer probes
    if (structPadM > 3.2) {
      const mid = structPadM * 0.48
      const md = mid * DIAG_INV_SQRT2
      if (
        checkStruct(x + mid, z) ||
        checkStruct(x - mid, z) ||
        checkStruct(x, z + mid) ||
        checkStruct(x, z - mid) ||
        checkStruct(x + md, z + md) ||
        checkStruct(x - md, z + md) ||
        checkStruct(x + md, z - md) ||
        checkStruct(x - md, z - md)
      ) {
        return false
      }
    }
  }

  return true
}

interface InstanceTransformColor {
  x: number
  y: number
  z: number
  yaw: number
  tiltX: number
  tiltZ: number
  scaleXZ: number
  scaleY: number
  r: number
  g: number
  b: number
}

function populateInstancedMesh(
  geom: THREE.BufferGeometry,
  mat: THREE.Material,
  items: ReadonlyArray<InstanceTransformColor>,
  name: string,
  castShadow: boolean
): THREE.InstancedMesh {
  const count = Math.max(1, items.length)
  const mesh = new THREE.InstancedMesh(geom, mat, count)
  mesh.name = name
  mesh.castShadow = castShadow
  mesh.receiveShadow = true
  mesh.frustumCulled = true
  mesh.matrixAutoUpdate = false

  if (items.length === 0) {
    mesh.count = 0
    mesh.visible = false
    return mesh
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    _tmpPos.set(it.x, it.y, it.z)
    _tmpEuler.set(it.tiltX, it.yaw, it.tiltZ)
    _tmpQuat.setFromEuler(_tmpEuler)
    _tmpScale.set(it.scaleXZ, it.scaleY, it.scaleXZ)
    _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale)
    mesh.setMatrixAt(i, _tmpMatrix)
    _tmpColor.setRGB(it.r, it.g, it.b)
    mesh.setColorAt(i, _tmpColor)
  }

  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.updateMatrix()
  mesh.computeBoundingBox()
  mesh.computeBoundingSphere()
  return mesh
}

const FOLIAGE_CHUNK_SIZE_M = 360
type FoliageChunkKind = 'canopy' | 'trunk'

interface FoliageChunkRecord {
  mesh: THREE.InstancedMesh
  kind: FoliageChunkKind
  baseCastShadow: boolean
  lod0Geom: THREE.BufferGeometry
  lod1Geom?: THREE.BufferGeometry
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

function buildSpatialChunkedInstancedLayer(
  geom: THREE.BufferGeometry,
  mat: THREE.Material,
  items: ReadonlyArray<InstanceTransformColor>,
  baseName: string,
  castShadow: boolean,
  kind: FoliageChunkKind,
  group: THREE.Group,
  chunkRecords: FoliageChunkRecord[],
  lod1Geom?: THREE.BufferGeometry
): THREE.InstancedMesh {
  if (items.length === 0) {
    const fallback = populateInstancedMesh(geom, mat, items, baseName, castShadow)
    group.add(fallback)
    chunkRecords.push({
      mesh: fallback,
      kind,
      baseCastShadow: castShadow,
      lod0Geom: geom,
      lod1Geom,
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
      minZ: 0,
      maxZ: 0,
    })
    return fallback
  }

  const buckets = new Map<string, { cx: number; cz: number; list: InstanceTransformColor[] }>()
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const cx = Math.floor(it.x / FOLIAGE_CHUNK_SIZE_M)
    const cz = Math.floor(it.z / FOLIAGE_CHUNK_SIZE_M)
    const key = `${cx}:${cz}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = { cx, cz, list: [] }
      buckets.set(key, bucket)
    }
    bucket.list.push(it)
  }

  let primaryMesh: THREE.InstancedMesh | null = null
  buckets.forEach((bucket) => {
    const chunkName = `${baseName}_c${bucket.cx}_${bucket.cz}`
    const mesh = populateInstancedMesh(geom, mat, bucket.list, chunkName, castShadow)
    group.add(mesh)
    if (!primaryMesh) {
      primaryMesh = mesh
    }

    const bb = mesh.boundingBox
    chunkRecords.push({
      mesh,
      kind,
      baseCastShadow: castShadow,
      lod0Geom: geom,
      lod1Geom,
      minX: bb ? bb.min.x : bucket.cx * FOLIAGE_CHUNK_SIZE_M,
      maxX: bb ? bb.max.x : (bucket.cx + 1) * FOLIAGE_CHUNK_SIZE_M,
      minY: bb ? bb.min.y : 0,
      maxY: bb ? bb.max.y : 200,
      minZ: bb ? bb.min.z : bucket.cz * FOLIAGE_CHUNK_SIZE_M,
      maxZ: bb ? bb.max.z : (bucket.cz + 1) * FOLIAGE_CHUNK_SIZE_M,
    })
  })

  return primaryMesh!
}

/**
 * Builds the Studio Ghibli / Kazuo Oga Na Hang Forests, Bamboo Groves, Banana Palms,
 * Flowering *Hoa Ban* / *Muồng Hoàng Yến* Accents, Ground-Matched Ribbon Grass Meadows,
 * Ghibli Wildflower Tufts, and Komorebi Canopy Sunbeam Anchors.
 */
export function createNaHangForestsAndMeadows(
  options: ForestsAndMeadowsOptions
): ForestsAndMeadowsSystem {
  const { terrain, sharedUniforms, courtyards } = options
  const clearings =
    options.meadowClearings ?? buildDefaultMeadowClearings(terrain.worldWidthM, terrain.worldDepthM)
  const meadowScatterZones = buildExpandedMeadowScatterZones(
    terrain.worldWidthM,
    terrain.worldDepthM,
    clearings
  )
  const maxGrassTufts =
    options.maxGrassTufts ?? GHIBLI_BREEZE_AND_KOMOREBI_SPEC.meadowScatter.highMaxGrassTufts

  // Upgraded multi-hue Kazuo Oga Northern Vietnam botanical palette in linear space
  const colLimeGold = new THREE.Color('#b8dc56')
  const colSpringCanopy = new THREE.Color('#84c74c')
  const colLushEmerald = new THREE.Color('#469e4d')
  const colCoolViridian = new THREE.Color('#2b855d')
  const colSauSauAmber = new THREE.Color('#e8b442')
  const colSauSauCopper = new THREE.Color('#db8d3a')
  const colBambooJade = new THREE.Color('#54bd64')
  const colAgedBamboo = new THREE.Color('#b5b864')
  const colBananaEmerald = new THREE.Color('#5cc24e')
  const colHoaBan = new THREE.Color('#f59ec0')
  const colHoaBanIvory = new THREE.Color('#ffe8f1')
  const colMuongGold = new THREE.Color('#f5cf4e')
  const colWarmTimber = new THREE.Color('#7a5b47')
  const colDarkTimber = new THREE.Color('#4d3c34')

  // Studio Ghibli / Kazuo Oga Wildflower Accent Pigments
  const colWildflowerDaisyIvory = new THREE.Color('#fbf6e4')
  const colWildflowerButtercup = new THREE.Color('#f5c84c')
  const colWildflowerLavender = new THREE.Color('#b8a9de')

  const broadleafAList: InstanceTransformColor[] = []
  const broadleafBList: InstanceTransformColor[] = []
  const trunkAList: InstanceTransformColor[] = []
  const trunkBList: InstanceTransformColor[] = []
  const floweringList: InstanceTransformColor[] = []
  const floweringTrunkList: InstanceTransformColor[] = []
  const bambooLeafList: InstanceTransformColor[] = []
  const bambooCulmList: InstanceTransformColor[] = []
  const bananaFrondList: InstanceTransformColor[] = []
  const bananaStemList: InstanceTransformColor[] = []

  const halfW = terrain.worldWidthM * 0.5 - 14.0
  const halfD = terrain.worldDepthM * 0.5 - 14.0
  const spanX = halfW * 2.0
  const spanZ = halfD * 2.0

  // 1. Halton (2, 3) Quasi-Random Multi-Tier Tropical Forest & Margin Placement
  //    Target: ~2,700-3,300 overlapping 10m-22m canopies across forested hills & the eastern island!
  const treeCandidates = 13500
  const maxTotalTrees = 3250
  let totalTreesPlaced = 0

  for (let idx = 1; idx <= treeCandidates && totalTreesPlaced < maxTotalTrees; idx++) {
    const x = -halfW + halton(idx, 2) * spanX
    const z = -halfD + halton(idx, 3) * spanZ

    // Strict >= 10.0m road clearance & 100% 8-directional water + structure/pylon/courtyard clearance!
    const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (roadDist < 10.0) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 4.8, 10.2, courtyards)) continue

    const y = terrain.getTerrainHeight(x, z)
    if (y < terrain.tailraceWaterY + 1.4) continue
    // Extra dam-crest highway corridor buffer (>= 14.5m clear of elevated crest roads)
    if (roadDist < 14.5 && y >= terrain.reservoirWaterY + 2.5) continue

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    const slope = 1.0 - Math.max(0.0, Math.min(1.0, n.y))
    if (slope > 0.64) continue

    const biome = terrain.getBiomeSample(x, z)
    // Reject bare concrete spillway chute, rockfill dam slope, gravel pads, and built courtyards
    if (biome.built > 0.16 || biome.rock > 0.54) continue
    if (biome.ndvi < 0.38 || (biome.ndvi < 0.44 && biome.forest < 0.38)) continue

    const { clearingOpenness, marginBand } = evaluateClearingFactor(x, z, clearings)
    if (clearingOpenness > 0.62) continue

    const h1 = hash11(idx * 1.73 + 13.1)
    const h2 = hash11(idx * 3.19 + 47.7)

    // Ecological grove clustering: blankets real forested ridges & eastern reservoir island in lush continuous canopy
    const groveMacro = sampleCpuGouacheFbm(x * 0.011 + 2.5, z * 0.011 - 6.2)
    const forestAffinity =
      biome.forest * 0.68 +
      Math.max(0.0, (biome.ndvi - 0.36) * 0.85) +
      groveMacro * 0.42 -
      clearingOpenness * 0.85

    const nearTailraceBank = y < terrain.tailraceWaterY + 13.5
    const nearReservoirBank =
      y >= terrain.reservoirWaterY + 0.8 && y < terrain.reservoirWaterY + 11.0

    const yaw = h1 * Math.PI * 2.0
    const tiltX = (h2 - 0.5) * 0.08
    const tiltZ = (h1 - 0.5) * 0.08

    // (c) Graceful Feathered Bamboo Clumps (`Tre / Nứa`) along riverbanks, island coves & grove margins
    if (
      (nearTailraceBank || nearReservoirBank || marginBand > 0.45) &&
      h1 > 0.62 &&
      slope < 0.46 &&
      bambooLeafList.length < 320
    ) {
      const sc = 0.95 + h2 * 0.52 // ~8m-12.5m wide feathery clump
      _tmpColor.copy(colBambooJade).lerp(colLimeGold, h1 * 0.48)
      bambooLeafList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc * (0.94 + h1 * 0.16),
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      })
      _tmpColor2.copy(colBambooJade).lerp(colAgedBamboo, 0.42 + h2 * 0.35)
      bambooCulmList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc * (0.94 + h1 * 0.16),
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      })
      totalTreesPlaced++
      continue
    }

    // (d) Broad-Leaf Banana Palms (`Chuối rừng`) in damp ravines, village edges & lower slopes
    if (
      (nearTailraceBank || marginBand > 0.42) &&
      h2 > 0.72 &&
      slope < 0.38 &&
      bananaFrondList.length < 180
    ) {
      const sc = 0.95 + h1 * 0.48
      _tmpColor.copy(colBananaEmerald).lerp(colLimeGold, 0.18 + h1 * 0.34)
      bananaFrondList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc,
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      })
      _tmpColor2.copy(colBambooJade).lerp(colAgedBamboo, 0.3)
      bananaStemList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc,
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      })
      totalTreesPlaced++
      continue
    }

    // (b) Flowering *Hoa Ban* (`#f59ec0`) & *Muồng Hoàng Yến* (`#f5cf4e`) accent trees along forest margins & viewpoints
    if (
      (marginBand > 0.32 || (forestAffinity > 0.45 && h2 > 0.86)) &&
      h1 > 0.54 &&
      slope < 0.46 &&
      floweringList.length < 210
    ) {
      const sc = 1.02 + h2 * 0.54 // ~9.5m-14.4m wide blossom crown
      const isHoaBan = h2 > 0.36
      if (isHoaBan) {
        _tmpColor.copy(colHoaBan).lerp(colHoaBanIvory, Math.max(0.0, (h1 - 0.45) * 0.65))
      } else {
        _tmpColor.copy(colMuongGold).lerp(colLimeGold, 0.1)
      }
      floweringList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc,
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      })
      _tmpColor2.copy(colWarmTimber).lerp(colDarkTimber, 0.35)
      floweringTrunkList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc,
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      })
      totalTreesPlaced++
      continue
    }

    // (a) Dense Interlocking Tropical Broadleaf Groves (`Chò chỉ / Nghiến`) on ridges, gorge slopes & eastern island!
    if (forestAffinity > 0.44 && h1 < Math.min(0.95, (forestAffinity - 0.32) * 1.45)) {
      // Generous 1.0x..1.92x scale -> 10.5m..21.8m wide overlapping multi-puff canopies!
      const sc = 1.0 + Math.min(0.92, (forestAffinity - 0.44) * 0.82 + h2 * 0.52)
      const tallVariant = h2 + slope * 0.3 > 0.58

      // Multi-hue Kazuo Oga botanical tapestry: lime-gold tops, lush emerald midtones, cool viridian depth,
      // plus warm golden-amber Northern Vietnam *Sau sau* (Liquidambar formosana) accent crowns!
      const sauSauRoll = hash11(idx * 5.47 + 91.3)
      if (sauSauRoll > 0.91 && (marginBand > 0.18 || y - terrain.tailraceWaterY > 18.0)) {
        _tmpColor.copy(colSauSauAmber).lerp(colSauSauCopper, h2 * 0.55)
      } else if (h1 > 0.72) {
        _tmpColor.copy(colSpringCanopy).lerp(colLimeGold, 0.32 + h2 * 0.52)
      } else if (h1 > 0.34) {
        _tmpColor.copy(colLushEmerald).lerp(colSpringCanopy, 0.28 + h2 * 0.52)
      } else {
        _tmpColor.copy(colLushEmerald).lerp(colCoolViridian, 0.38 + (1.0 - h2) * 0.42)
      }

      _tmpColor2.copy(colWarmTimber).lerp(colDarkTimber, h2 * 0.55)

      const entry: InstanceTransformColor = {
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc * (0.92 + h1 * 0.2),
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      }
      const trunkEntry: InstanceTransformColor = {
        ...entry,
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      }

      if (tallVariant) {
        broadleafBList.push(entry)
        trunkBList.push(trunkEntry)
      } else {
        broadleafAList.push(entry)
        trunkAList.push(trunkEntry)
      }
      totalTreesPlaced++
    }
  }

  // Build deterministic Komorebi canopy sunbeam anchors (~120-160 well-spaced anchors)
  const canopySunbeamAnchors = buildCanopySunbeamAnchors(
    terrain,
    clearings,
    broadleafAList,
    broadleafBList,
    floweringList,
    bambooLeafList
  )

  // 2. Organic Halton-Sampled Ground-Matched Ribbon Grass & Wildflower Meadows
  //    Strictly 100% clear of roads (>= 4.85m), water, structures, and paved courtyards!
  const rawGrassList: InstanceTransformColor[] = []
  const rawWildflowerList: InstanceTransformColor[] = []
  const maxWildflowerTufts = Math.max(16, Math.round(maxGrassTufts * 0.16))

  const pushWildflowerIfEligible = (
    x: number,
    y: number,
    z: number,
    nx: number,
    nz: number,
    seedVal: number
  ): void => {
    if (rawWildflowerList.length >= maxWildflowerTufts) return
    const wfChance = hash11(seedVal * 6.13 + 41.9)
    if (wfChance > 0.24) return
    const drift = sampleCpuGouacheFbm(x * 0.038 + 6.4, z * 0.038 - 5.1)
    const mixJitter = (hash11(seedVal * 2.77 + 11.5) - 0.5) * 0.18
    const speciesSelector = drift + mixJitter
    if (speciesSelector < 0.44) {
      _tmpColor2.copy(colWildflowerDaisyIvory)
    } else if (speciesSelector < 0.76) {
      _tmpColor2.copy(colWildflowerButtercup)
    } else {
      _tmpColor2.copy(colWildflowerLavender)
    }
    const wfScale = 0.88 + hash11(seedVal * 4.37 + 8.1) * 0.46
    rawWildflowerList.push({
      x,
      y,
      z,
      yaw: wfChance * Math.PI * 8.0,
      tiltX: nz * 0.26,
      tiltZ: -nx * 0.26,
      scaleXZ: wfScale * 1.12,
      scaleY: wfScale,
      r: _tmpColor2.r,
      g: _tmpColor2.g,
      b: _tmpColor2.b,
    })
  }

  // Pass A: Focal clearings, Tày terraced rice/tea bund margins, watermill gorge & village lawns
  let haltonSeed = 1
  const passACap = Math.max(Math.min(maxGrassTufts, 64), Math.round(maxGrassTufts * 0.5))
  const densityScale = Math.min(1.8, Math.max(0.25, maxGrassTufts / 28000))

  for (
    let cIdx = 0;
    cIdx < meadowScatterZones.length && rawGrassList.length < passACap;
    cIdx++
  ) {
    const zone = meadowScatterZones[cIdx]
    const rMax = zone.outerRadiusM * 0.98
    const areaSamples = Math.max(
      24,
      Math.round(rMax * rMax * 0.82 * (zone.grassDensity ?? 1.0) * densityScale)
    )

    for (let s = 0; s < areaSamples && rawGrassList.length < passACap; s++, haltonSeed++) {
      const ux = halton(haltonSeed, 2) * 2.0 - 1.0
      const uz = halton(haltonSeed, 3) * 2.0 - 1.0
      const dx = ux * rMax
      const dz = uz * rMax
      const dist = Math.hypot(dx, dz)
      if (dist > rMax) continue

      const x = zone.center[0] + dx
      const z = zone.center[1] + dz
      if (Math.abs(x) > halfW || Math.abs(z) > halfD) continue

      const r1 = hash11(haltonSeed * 2.17 + 5.3)
      const r2 = hash11(haltonSeed * 4.91 + 19.7)

      const patchFbm = sampleCpuGouacheFbm(x * 0.042 + 3.1, z * 0.042 - 2.7)
      const edgeT = Math.max(
        0.0,
        (dist - zone.innerRadiusM * 0.78) / Math.max(1.0, rMax - zone.innerRadiusM * 0.78)
      )
      const keepProb = (1.0 - edgeT * edgeT * 0.92) * (0.58 + 0.52 * patchFbm)
      if (r1 > keepProb) continue

      const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
      if (roadDist < 4.9) continue
      if (!isClearOfWaterAndStructures(terrain, x, z, 2.2, 2.5, courtyards)) continue

      const y = terrain.getTerrainHeight(x, z)
      if (y < terrain.tailraceWaterY + 0.5) continue
      if (roadDist < 14.8 && y >= terrain.reservoirWaterY + 2.5) continue

      const n = terrain.getTerrainNormal(x, z, _tmpNormal)
      if (1.0 - n.y > 0.46) continue

      const biome = terrain.getBiomeSample(x, z)
      if (biome.rock > 0.46 || biome.built > 0.18) continue

      computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)

      const edgeTaper = 1.0 - edgeT * 0.32
      const tuftScale = (0.94 + r2 * 0.68) * edgeTaper
      rawGrassList.push({
        x,
        y,
        z,
        yaw: r1 * Math.PI * 2.0,
        tiltX: n.z * 0.28,
        tiltZ: -n.x * 0.28,
        scaleXZ: tuftScale * 1.28,
        scaleY: tuftScale * (0.95 + r1 * 0.38),
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      })
      pushWildflowerIfEligible(x, y, z, n.x, n.z, haltonSeed)
    }
  }

  // Pass B: Village footpath verges & scenic hillside road borders (4.9m..16.5m road shoulder band)
  const passBCap = Math.round(maxGrassTufts * 0.64)
  const vergeCandidates = Math.min(42000, Math.max(240, maxGrassTufts * 2))
  for (let v = 1; v <= vergeCandidates && rawGrassList.length < passBCap; v++, haltonSeed++) {
    const x = -halfW + halton(haltonSeed, 2) * spanX
    const z = -halfD + halton(haltonSeed, 3) * spanZ

    const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (roadDist < 4.9 || roadDist > 16.5) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 2.2, 2.6, courtyards)) continue

    const y = terrain.getTerrainHeight(x, z)
    if (y < terrain.tailraceWaterY + 0.5) continue
    if (roadDist < 14.8 && y >= terrain.reservoirWaterY + 2.5) continue

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    if (1.0 - n.y > 0.44) continue

    const biome = terrain.getBiomeSample(x, z)
    if (biome.rock > 0.45 || biome.built > 0.18 || biome.ndvi < 0.26) continue

    const vergeFade = 1.0 - Math.max(0.0, (roadDist - 8.5) / 8.0) * 0.55
    const r1 = hash11(haltonSeed * 1.91 + 7.4)
    if (r1 > vergeFade * 0.85) continue

    computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)
    const r2 = hash11(haltonSeed * 3.47 + 15.2)
    const sc = 0.86 + r2 * 0.58
    rawGrassList.push({
      x,
      y,
      z,
      yaw: r2 * Math.PI * 2.0,
      tiltX: n.z * 0.28,
      tiltZ: -n.x * 0.28,
      scaleXZ: sc * 1.22,
      scaleY: sc * (0.94 + r1 * 0.34),
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
    pushWildflowerIfEligible(x, y, z, n.x, n.z, haltonSeed)
  }

  // Pass C: Sunlit riverside & reservoir cove grassy banks
  const passCCap = Math.round(maxGrassTufts * 0.78)
  const bankCandidates = Math.min(36000, Math.max(240, Math.round(maxGrassTufts * 1.6)))
  for (let b = 1; b <= bankCandidates && rawGrassList.length < passCCap; b++, haltonSeed++) {
    const x = -halfW + halton(haltonSeed, 2) * spanX
    const z = -halfD + halton(haltonSeed, 3) * spanZ

    const y = terrain.getTerrainHeight(x, z)
    const onTailraceBank = y >= terrain.tailraceWaterY + 0.55 && y <= terrain.tailraceWaterY + 13.5
    const onReservoirBank =
      y >= terrain.reservoirWaterY + 0.75 && y <= terrain.reservoirWaterY + 12.0
    if (!onTailraceBank && !onReservoirBank) continue

    const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (roadDist < 4.9) continue
    if (roadDist < 14.8 && y >= terrain.reservoirWaterY + 2.5) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 2.2, 2.6, courtyards)) continue

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    if (1.0 - n.y > 0.45) continue

    const biome = terrain.getBiomeSample(x, z)
    if (biome.rock > 0.44 || biome.built > 0.16 || biome.ndvi < 0.28) continue

    const bankPatch = sampleCpuGouacheFbm(x * 0.034 + 9.2, z * 0.034 - 4.6)
    const r1 = hash11(haltonSeed * 2.33 + 13.8)
    if (r1 > 0.38 + bankPatch * 0.62) continue

    computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)
    const r2 = hash11(haltonSeed * 4.09 + 21.6)
    const sc = 0.9 + r2 * 0.62
    rawGrassList.push({
      x,
      y,
      z,
      yaw: r2 * Math.PI * 2.0,
      tiltX: n.z * 0.28,
      tiltZ: -n.x * 0.28,
      scaleXZ: sc * 1.24,
      scaleY: sc * (0.96 + r1 * 0.36),
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
    pushWildflowerIfEligible(x, y, z, n.x, n.z, haltonSeed)
  }

  // Pass D: Rolling sunlit hillsides & terraced contour benches across the entire valley
  const hillsideCandidates = Math.min(140000, Math.max(600, maxGrassTufts * 5))
  for (
    let k = 1;
    k <= hillsideCandidates && rawGrassList.length < maxGrassTufts;
    k++, haltonSeed++
  ) {
    const x = -halfW + halton(haltonSeed, 2) * spanX
    const z = -halfD + halton(haltonSeed, 3) * spanZ

    const patchVal = sampleCpuGouacheFbm(x * 0.024 + 11.4, z * 0.024 - 7.9)
    if (patchVal < 0.28) continue

    const r1 = hash11(haltonSeed * 1.63 + 9.2)
    if (r1 > (patchVal - 0.22) * 1.75) continue

    const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (roadDist < 4.95) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 2.2, 2.8, courtyards)) continue

    const biome = terrain.getBiomeSample(x, z)
    if (
      biome.ndvi < 0.28 ||
      biome.rock > 0.45 ||
      biome.built > 0.16 ||
      biome.forest > 0.8 ||
      (biome.meadow < 0.18 && biome.forest > 0.62)
    ) {
      continue
    }

    const y = terrain.getTerrainHeight(x, z)
    if (y < terrain.tailraceWaterY + 0.55) continue
    if (roadDist < 14.8 && y >= terrain.reservoirWaterY + 2.5) continue

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    if (1.0 - n.y > 0.46) continue

    computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)
    const r2 = hash11(haltonSeed * 3.71 + 2.8)
    const sc = 0.86 + r2 * 0.62
    rawGrassList.push({
      x,
      y,
      z,
      yaw: r2 * Math.PI * 2.0,
      tiltX: n.z * 0.28,
      tiltZ: -n.x * 0.28,
      scaleXZ: sc * 1.2,
      scaleY: sc * (0.94 + r1 * 0.34),
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
    pushWildflowerIfEligible(x, y, z, n.x, n.z, haltonSeed)
  }

  // Pass E: Low Ghibli meadow fern & woodland edge shrub rosettes along grove margins & damp clearings
  const rawFernList: InstanceTransformColor[] = []
  const maxFernRosettes = Math.max(24, Math.min(1080, Math.round(maxGrassTufts * 0.038)))
  const fernCandidates = Math.min(9600, maxFernRosettes * 10)
  for (let m = 1; m <= fernCandidates && rawFernList.length < maxFernRosettes; m++, haltonSeed++) {
    const x = -halfW + halton(haltonSeed, 2) * spanX
    const z = -halfD + halton(haltonSeed, 3) * spanZ

    const fernRoadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (fernRoadDist < 6.2) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 2.5, 3.4, courtyards)) continue

    const y = terrain.getTerrainHeight(x, z)
    if (y < terrain.tailraceWaterY + 0.65) continue
    if (fernRoadDist < 14.8 && y >= terrain.reservoirWaterY + 2.5) continue

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    if (1.0 - n.y > 0.44) continue

    const biome = terrain.getBiomeSample(x, z)
    if (biome.ndvi < 0.36 || biome.rock > 0.38 || biome.built > 0.16) continue

    const { marginBand, clearingOpenness } = evaluateClearingFactor(x, z, clearings)
    const patchFbm = sampleCpuGouacheFbm(x * 0.036 + 5.7, z * 0.036 - 9.3)
    const fernAffinity =
      marginBand * 0.65 + biome.forest * 0.32 + clearingOpenness * 0.25 + patchFbm * 0.35
    const r1 = hash11(haltonSeed * 2.93 + 17.1)
    if (fernAffinity < 0.58 || r1 > (fernAffinity - 0.46) * 1.45) continue

    computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)
    _tmpColor.lerp(colBambooJade, 0.26)
    const r2 = hash11(haltonSeed * 4.13 + 31.4)
    const sc = 0.85 + r2 * 0.52
    rawFernList.push({
      x,
      y,
      z,
      yaw: r2 * Math.PI * 2.0,
      tiltX: n.z * 0.26,
      tiltZ: -n.x * 0.26,
      scaleXZ: sc * 1.12,
      scaleY: sc,
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
  }

  const grassList = permuteForUniformTierScaling(rawGrassList)
  const wildflowerList = permuteForUniformTierScaling(rawWildflowerList)
  const fernList = permuteForUniformTierScaling(rawFernList)

  // Build Geometries & Materials
  const crownGeomA = buildBroadleafCrownGeometry('cho_chi_wide')
  const crownGeomALod1 = buildBroadleafCrownLod1Geometry('cho_chi_wide')
  const crownGeomB = buildBroadleafCrownGeometry('nghien_tall')
  const crownGeomBLod1 = buildBroadleafCrownLod1Geometry('nghien_tall')
  const trunkGeomA = buildSculptedTreeTrunkGeometry(6.2, 0.44)
  const trunkGeomB = buildSculptedTreeTrunkGeometry(7.6, 0.48)

  const flowerCrownGeom = buildFloweringCrownGeometry()
  const flowerCrownGeomLod1 = buildFloweringCrownLod1Geometry()
  const flowerTrunkGeom = buildSculptedTreeTrunkGeometry(5.0, 0.3)

  const { culmGeometry, leafCrownGeometry } = buildBambooGeometries()
  const bambooLeafCrownLod1 = buildBambooLeafCrownLod1Geometry()
  const { stemGeometry, frondCrownGeometry } = buildBananaPalmGeometries()
  const grassGeom = buildRibbonGrassTuftGeometry()
  const wildflowerGeom = buildGhibliWildflowerTuftGeometry()
  const fernGeom = buildMeadowFernRosetteGeometry()

  const canopyLeafMaterial = createPainterlyCanopyMaterial(sharedUniforms, {
    name: 'NaHangBroadleafCanopyGouache',
    isBlossom: false,
    doubleSided: false,
    swayScale: 1.0,
  })
  const blossomCanopyMaterial = createPainterlyCanopyMaterial(sharedUniforms, {
    name: 'NaHangHoaBanBlossomCanopyGouache',
    isBlossom: true,
    doubleSided: false,
    swayScale: 0.9,
  })
  const frondCanopyMaterial = createPainterlyCanopyMaterial(sharedUniforms, {
    name: 'NaHangBananaAndBambooFoliageGouache',
    isBlossom: false,
    doubleSided: true,
    swayScale: 1.25,
  })
  const barkMaterial = createGhibliGouacheMaterial({
    color: 0xffffff,
    roughness: 0.89,
    metalness: 0.01,
    brushScale: 0.95,
    brushStrength: 0.11,
    sharedUniforms,
    name: 'NaHangTreeBarkGouache',
  })
  const bambooCulmMaterial = createBambooCulmMaterial(sharedUniforms)
  const grassMaterial = createRibbonGrassMaterial(sharedUniforms)
  const wildflowerMaterial = createWildflowerTuftMaterial(sharedUniforms)
  const fernMaterial = createRibbonGrassMaterial(sharedUniforms, { isFernShrub: true })

  const group = new THREE.Group()
  group.name = 'NaHangForestsAndMeadows'
  const chunkRecords: FoliageChunkRecord[] = []

  // 360m × 360m spatial chunks for tree canopies & trunks (tight frustum, LOD1, & shadow-distance culling)
  const broadleafCanopyA = buildSpatialChunkedInstancedLayer(
    crownGeomA,
    canopyLeafMaterial,
    broadleafAList,
    'NaHangBroadleafChoChiCanopy',
    true,
    'canopy',
    group,
    chunkRecords,
    crownGeomALod1
  )
  buildSpatialChunkedInstancedLayer(
    trunkGeomA,
    barkMaterial,
    trunkAList,
    'NaHangBroadleafChoChiTrunks',
    true,
    'trunk',
    group,
    chunkRecords
  )

  const broadleafCanopyB = buildSpatialChunkedInstancedLayer(
    crownGeomB,
    canopyLeafMaterial,
    broadleafBList,
    'NaHangBroadleafNghienCanopy',
    true,
    'canopy',
    group,
    chunkRecords,
    crownGeomBLod1
  )
  buildSpatialChunkedInstancedLayer(
    trunkGeomB,
    barkMaterial,
    trunkBList,
    'NaHangBroadleafNghienTrunks',
    true,
    'trunk',
    group,
    chunkRecords
  )

  const floweringCanopy = buildSpatialChunkedInstancedLayer(
    flowerCrownGeom,
    blossomCanopyMaterial,
    floweringList,
    'NaHangFloweringHoaBanCanopy',
    true,
    'canopy',
    group,
    chunkRecords,
    flowerCrownGeomLod1
  )
  buildSpatialChunkedInstancedLayer(
    flowerTrunkGeom,
    barkMaterial,
    floweringTrunkList,
    'NaHangFloweringHoaBanTrunks',
    true,
    'trunk',
    group,
    chunkRecords
  )

  const bambooLeaves = buildSpatialChunkedInstancedLayer(
    leafCrownGeometry,
    frondCanopyMaterial,
    bambooLeafList,
    'NaHangBambooFeatheredLeaves',
    true,
    'canopy',
    group,
    chunkRecords,
    bambooLeafCrownLod1
  )
  const bambooCulms = buildSpatialChunkedInstancedLayer(
    culmGeometry,
    bambooCulmMaterial,
    bambooCulmList,
    'NaHangBambooSegmentedCulms',
    true,
    'trunk',
    group,
    chunkRecords
  )

  const bananaFronds = buildSpatialChunkedInstancedLayer(
    frondCrownGeometry,
    frondCanopyMaterial,
    bananaFrondList,
    'NaHangBananaPalmFronds',
    true,
    'canopy',
    group,
    chunkRecords
  )
  const bananaStems = buildSpatialChunkedInstancedLayer(
    stemGeometry,
    bambooCulmMaterial,
    bananaStemList,
    'NaHangBananaPseudostems',
    false,
    'trunk',
    group,
    chunkRecords
  )

  // Single 1-draw-call GPU-instanced meadow layers (permits O(1) zero-GC quality tier count scaling: 100% / 65% / 32%)
  const grassMeadowMesh = populateInstancedMesh(
    grassGeom,
    grassMaterial,
    grassList,
    'NaHangGroundBlendedRibbonGrass',
    false
  )
  group.add(grassMeadowMesh)

  const meadowWildflowerMesh = populateInstancedMesh(
    wildflowerGeom,
    wildflowerMaterial,
    wildflowerList,
    'NaHangMeadowWildflowers',
    false
  )
  group.add(meadowWildflowerMesh)

  const meadowFernMesh = populateInstancedMesh(
    fernGeom,
    fernMaterial,
    fernList,
    'NaHangMeadowFernAndShrubs',
    false
  )
  group.add(meadowFernMesh)

  const baseGrassCount = grassList.length
  const baseWildflowerCount = wildflowerList.length
  const baseFernCount = fernList.length

  group.matrixAutoUpdate = false
  group.updateMatrix()

  let qualityTier: 'fast' | 'balanced' | 'high' = 'high'
  let hasCameraPos = false
  let camX = 0
  let camY = 0
  let camZ = 0

  const syncMeadowQualityScale = (): void => {
    const ms = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.meadowScatter
    const tierScale =
      qualityTier === 'high' ? 1.0 : qualityTier === 'balanced' ? ms.balancedScale : ms.fastScale
    grassMeadowMesh.count =
      baseGrassCount === 0 ? 0 : Math.max(1, Math.round(baseGrassCount * tierScale))
    grassMeadowMesh.visible = grassMeadowMesh.count > 0

    meadowWildflowerMesh.count =
      baseWildflowerCount === 0 ? 0 : Math.max(1, Math.round(baseWildflowerCount * tierScale))
    meadowWildflowerMesh.visible = meadowWildflowerMesh.count > 0

    meadowFernMesh.count =
      baseFernCount === 0 ? 0 : Math.max(1, Math.round(baseFernCount * tierScale))
    meadowFernMesh.visible = meadowFernMesh.count > 0
  }

  const syncChunksToCamera = (): void => {
    const isFast = qualityTier === 'fast'
    const isBalanced = qualityTier === 'balanced'
    const treeCullSq = isFast ? 920 * 920 : isBalanced ? 1350 * 1350 : 1750 * 1750
    const trunkCullSq = isFast ? 165 * 165 : isBalanced ? 260 * 260 : 400 * 400
    const lodSplitSq = isFast ? 115 * 115 : isBalanced ? 190 * 190 : 260 * 260
    const canopyShadowSq = isBalanced ? 210 * 210 : 460 * 460
    const trunkShadowSq = isBalanced ? 140 * 140 : 460 * 460

    for (let i = 0; i < chunkRecords.length; i++) {
      const rec = chunkRecords[i]
      if (rec.mesh.count === 0) {
        rec.mesh.visible = false
        continue
      }

      if (!hasCameraPos) {
        rec.mesh.visible = true
        rec.mesh.castShadow = isFast ? false : rec.baseCastShadow
        if (rec.kind === 'canopy' && rec.mesh.geometry !== rec.lod0Geom) {
          rec.mesh.geometry = rec.lod0Geom
        }
        continue
      }

      let dx = 0
      if (camX < rec.minX) dx = rec.minX - camX
      else if (camX > rec.maxX) dx = camX - rec.maxX

      let dy = 0
      if (camY < rec.minY) dy = rec.minY - camY
      else if (camY > rec.maxY) dy = camY - rec.maxY

      let dz = 0
      if (camZ < rec.minZ) dz = rec.minZ - camZ
      else if (camZ > rec.maxZ) dz = camZ - rec.maxZ

      const distSq = dx * dx + dy * dy + dz * dz
      const visible = rec.kind === 'trunk' ? distSq <= trunkCullSq : distSq <= treeCullSq
      rec.mesh.visible = visible
      if (rec.kind === 'canopy') {
        const targetGeom = rec.lod1Geom && distSq > lodSplitSq ? rec.lod1Geom : rec.lod0Geom
        if (rec.mesh.geometry !== targetGeom) {
          rec.mesh.geometry = targetGeom
        }
      }
      if (isFast || !visible || !rec.baseCastShadow) {
        rec.mesh.castShadow = false
      } else if (rec.kind === 'trunk') {
        rec.mesh.castShadow = distSq <= trunkShadowSq
      } else {
        rec.mesh.castShadow = distSq <= canopyShadowSq
      }
    }
  }

  const applyQualityTier = (tier: 'fast' | 'balanced' | 'high'): void => {
    qualityTier = tier
    syncMeadowQualityScale()
    syncChunksToCamera()
  }

  const setInteractor = (
    x: number,
    y: number,
    z: number,
    active: boolean,
    radiusM = DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M
  ): void => {
    setGhibliFoliageInteractor(sharedUniforms, x, y, z, active, radiusM)
  }

  const update = (_dt: number, timeSec: number, cameraPos?: THREE.Vector3): void => {
    sharedUniforms.uTime.value = timeSec
    if (cameraPos) {
      hasCameraPos = true
      camX = cameraPos.x
      camY = cameraPos.y
      camZ = cameraPos.z
      syncChunksToCamera()
    }
  }

  const dispose = (): void => {
    for (let i = 0; i < chunkRecords.length; i++) {
      chunkRecords[i].mesh.dispose()
    }
    grassMeadowMesh.dispose()
    meadowWildflowerMesh.dispose()
    meadowFernMesh.dispose()

    crownGeomA.dispose()
    crownGeomALod1.dispose()
    crownGeomB.dispose()
    crownGeomBLod1.dispose()
    trunkGeomA.dispose()
    trunkGeomB.dispose()
    flowerCrownGeom.dispose()
    flowerCrownGeomLod1.dispose()
    flowerTrunkGeom.dispose()
    culmGeometry.dispose()
    leafCrownGeometry.dispose()
    bambooLeafCrownLod1.dispose()
    stemGeometry.dispose()
    frondCrownGeometry.dispose()
    grassGeom.dispose()
    wildflowerGeom.dispose()
    fernGeom.dispose()

    canopyLeafMaterial.dispose()
    blossomCanopyMaterial.dispose()
    frondCanopyMaterial.dispose()
    barkMaterial.dispose()
    bambooCulmMaterial.dispose()
    grassMaterial.dispose()
    wildflowerMaterial.dispose()
    fernMaterial.dispose()
  }

  return {
    group,
    broadleafCanopyA,
    broadleafCanopyB,
    floweringCanopy,
    bambooLeaves,
    bambooCulms,
    bananaFronds,
    bananaStems,
    grassMeadowMesh,
    meadowWildflowerMesh,
    meadowFernMesh,
    canopySunbeamAnchors,
    setInteractor,
    applyQualityTier,
    update,
    dispose,
  }
}
