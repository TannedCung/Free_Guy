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

export type PaddyPolygonXZ = ReadonlyArray<readonly [number, number]>

export interface NaHangFieldParcelLike {
  readonly id?: string
  readonly zoneId?: string
  readonly verticesXZ: ReadonlyArray<readonly [number, number]>
  readonly contourTangentXZ?: readonly [number, number]
}

export interface NaHangFieldsSpecLike {
  readonly parcels?: ReadonlyArray<NaHangFieldParcelLike>
}

export interface PaddySignedDistanceHit {
  /**
   * Signed inward distance from the polygon boundary in meters:
   *  - `> 0`: inside a paddy parcel (`> 0.35m` = flooded mirror paddy interior)
   *  - `0`: right on the polygon boundary (`bờ ruộng` bund centerline)
   *  - `< 0`: outside all paddy parcels (`-distToPolygonEdgeM`)
   */
  signedInsideM: number
  /** Unsigned Euclidean distance to the closest paddy polygon edge in meters */
  distToPolygonEdgeM: number
  /** True when `signedInsideM > 0.35` (flooded paddy water interior) */
  isPaddyInterior: boolean
  /** True when `signedInsideM <= 0.35 && distToPolygonEdgeM <= 0.65` (`bờ ruộng` bund rim) */
  isBundPerimeter: boolean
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
  /**
   * Optional contour-aligned Na Hang *Nà* rice-paddy parcel polygons in Three.js world XZ
   * (`+X = East`, `+Z = South`). Clears all trees, bamboo, banana palms, ferns & 0.9m wild
   * meadow grass inside flooded paddy interiors (`signedInside > 0.35m`) while boosting short
   * (`0.55x`) grassy tufts + yellow buttercup (`#f5cc54`) & ivory daisy (`#f8faf0`) specks
   * along `bờ ruộng` bund perimeters (`|distToPolygonEdge| <= 0.65m`).
   */
  paddyPolygons?: ReadonlyArray<PaddyPolygonXZ>
  /** Optional `nahang_fields_spec.json` convenience payload (used if `paddyPolygons` is omitted) */
  fieldsSpec?: NaHangFieldsSpecLike
  /** Maximum instanced grass tufts across clearings, hillsides, verges & banks (default: 52000) */
  maxGrassTufts?: number
  /**
   * When true (live camera-culled runtime such as `World3DCanvas`), skip allocating
   * redundant monolithic `grassMeadowMesh`/`meadowWildflowerMesh`/`meadowFernMesh` GPU buffers
   * (~63k matrices & colors) because spatial `meadowChunkRecords` render all meadows once
   * `cameraPos` is supplied. Defaults to `false` so unit tests inspecting global meshes remain exact.
   */
  chunkedMeadowsOnly?: boolean
}

interface SharedMeadowPaletteSpec {
  readonly rootViridianHex: string
  readonly troughEmeraldHex: string
  readonly midMeadowHex: string
  readonly lushMeadowHex: string
  readonly gustCrestSheenHex: string
  readonly rimTipHex: string
}

interface SharedBladeProfileSpec {
  readonly highMaxGrassTufts: number
  readonly bladesPerTuft: number
  readonly bladeBaseWidthM: number
  readonly bladeHeightMinM: number
  readonly bladeHeightMaxM: number
  readonly steadyPrevailingLeanM: number
  readonly grassQuadraticBendM: number
  readonly normalTransferUpBlend: number
}

interface SharedWildflowerDriftsSpec {
  readonly driftFreqXZ: readonly [number, number]
  readonly crestWhiteHex: string
  readonly salmonRoseHex: string
  readonly coralPeachHex: string
  readonly buttercupHex: string
  readonly whiteTipHeightScale: number
}

interface Round2BreezeSpecExtension {
  readonly meadowPalette?: Partial<SharedMeadowPaletteSpec>
  readonly bladeProfile?: Partial<SharedBladeProfileSpec>
  readonly wildflowerDrifts?: Partial<SharedWildflowerDriftsSpec>
}

let _cachedWindRisesMeadowConfig: {
  palette: SharedMeadowPaletteSpec
  blade: SharedBladeProfileSpec
  wildflowers: SharedWildflowerDriftsSpec
} | null = null

function getWindRisesMeadowConfig(): {
  palette: SharedMeadowPaletteSpec
  blade: SharedBladeProfileSpec
  wildflowers: SharedWildflowerDriftsSpec
} {
  if (_cachedWindRisesMeadowConfig) return _cachedWindRisesMeadowConfig
  const ext = GHIBLI_BREEZE_AND_KOMOREBI_SPEC as unknown as Round2BreezeSpecExtension
  const mp = ext.meadowPalette
  const bp = ext.bladeProfile
  const wd = ext.wildflowerDrifts
  _cachedWindRisesMeadowConfig = {
    palette: {
      rootViridianHex: mp?.rootViridianHex ?? '#356f30',
      troughEmeraldHex: mp?.troughEmeraldHex ?? '#448537',
      midMeadowHex: mp?.midMeadowHex ?? '#5ea43d',
      lushMeadowHex: mp?.lushMeadowHex ?? '#72b844',
      gustCrestSheenHex: mp?.gustCrestSheenHex ?? '#ace05e',
      rimTipHex: mp?.rimTipHex ?? '#c6eb75',
    },
    blade: {
      highMaxGrassTufts: bp?.highMaxGrassTufts ?? 52000,
      bladesPerTuft: bp?.bladesPerTuft ?? 15,
      bladeBaseWidthM: bp?.bladeBaseWidthM ?? 0.03,
      bladeHeightMinM: bp?.bladeHeightMinM ?? 0.52,
      bladeHeightMaxM: bp?.bladeHeightMaxM ?? 0.92,
      steadyPrevailingLeanM: bp?.steadyPrevailingLeanM ?? 0.28,
      grassQuadraticBendM: bp?.grassQuadraticBendM ?? 0.46,
      normalTransferUpBlend: bp?.normalTransferUpBlend ?? 0.86,
    },
    wildflowers: {
      driftFreqXZ: wd?.driftFreqXZ ?? [0.055, 0.11],
      crestWhiteHex: wd?.crestWhiteHex ?? '#f8faf0',
      salmonRoseHex: wd?.salmonRoseHex ?? '#f29b8e',
      coralPeachHex: wd?.coralPeachHex ?? '#eb867a',
      buttercupHex: wd?.buttercupHex ?? '#f5cc54',
      whiteTipHeightScale: wd?.whiteTipHeightScale ?? 1.15,
    },
  }
  return _cachedWindRisesMeadowConfig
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
  getChunkSyncStats?: () => { runs: number; skips: number }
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
 * Pure zero-GC CPU evaluation of the coherent *The Wind Rises* wind displacement on a grass,
 * wildflower, or meadow fern vertex, matching `createRibbonGrassMaterial`'s vertex shader:
 *  - `bladeHeight01 == 0` stays 100% locked at `(0, 0, 0)` on the ground (`0.00m` root lock!)
 *  - Upper blades combine a steady prevailing downwind lean (`~0.28m`) + traveling gust wave bow
 *    (`+0.46m`) along `(windDirX, windDirZ)` with a smooth quadratic arc (`h * h`), `-dy` arc
 *    foreshortening (so blades curve instead of stretching), and fine tip flutter.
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
  const cfg = getWindRisesMeadowConfig().blade
  const dirLen = Math.hypot(windDirX, windDirZ) || 1.0
  const wx = windDirX / dirLen
  const wz = windDirZ / dirLen
  const px = -wz
  const pz = wx

  const gust = sampleTravelingWindGust(bladeWorldX, bladeWorldZ, timeSec, wx, wz, windStrength)
  const gustCrest = sampleGhibliWindSheen(bladeWorldX, bladeWorldZ, timeSec, wx, wz, windStrength)
  const bend = h * h

  const prevailingGain = Math.max(0.25, Math.min(1.15, 0.48 + 0.78 * windStrength))
  const steadyLeanM = (isFernShrub ? cfg.steadyPrevailingLeanM * 0.55 : cfg.steadyPrevailingLeanM) * prevailingGain
  const gustBowScale = isFernShrub ? cfg.grassQuadraticBendM * 0.72 : cfg.grassQuadraticBendM
  const arcReach = (steadyLeanM + gust * gustBowScale) * bend

  const flutterPhase =
    timeSec * 5.6 + bladeHash * 23.0 + (bladeWorldX * 0.47 - bladeWorldZ * 0.39)
  const flutterAmp = (0.012 + 0.048 * gust + 0.028 * gustCrest) * bend
  const flutterAlong = Math.sin(flutterPhase) * flutterAmp
  const flutterAcross = Math.cos(flutterPhase * 1.27 + 1.1) * flutterAmp * 0.62

  const dx = wx * (arcReach + flutterAlong) + px * flutterAcross
  const dz = wz * (arcReach + flutterAlong) + pz * flutterAcross
  const horizSq = dx * dx + dz * dz
  const foreshortenScale = isFernShrub ? 0.14 : 0.18
  const dy = -(foreshortenScale * bend * gust + 0.38 * horizSq)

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
let cachedPuffIcoGeometry: THREE.BufferGeometry | null = null
let cachedPuffIcoLod1Geometry: THREE.BufferGeometry | null = null

function getSharedPuffIcoGeometry(lod: 0 | 1 = 0): THREE.BufferGeometry {
  if (lod === 1) {
    if (!cachedPuffIcoLod1Geometry) {
      // Rounded 7x5 sphere puffs (~56 tris/puff) keep mid/far tree canopies lush & smooth (never blocky!)
      cachedPuffIcoLod1Geometry = new THREE.SphereGeometry(1.0, 7, 5)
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

    // Scalloped Kazuo Oga foliage-tuft silhouette breakup (distinct leaf-cluster scallops, flat-ish shaded underside)
    const n1 = sampleCpuGouacheFbm(ux * 1.65 + puffSeed * 3.7, uz * 1.65 - puffSeed * 2.3)
    const n2 = sampleCpuGouacheFbm(uy * 2.1 - puffSeed * 1.9, (ux + uz) * 1.45 + 5.1)
    const az = Math.atan2(uz, ux)
    const elev = Math.asin(Math.max(-1, Math.min(1, uy)))
    const scallop =
      Math.sin(az * 5.0 + puffSeed * 2.7 + elev * 2.4) * 0.11 +
      Math.cos(az * 8.0 - puffSeed * 4.1 - elev * 3.2) * 0.065
    const lobe = 0.78 + n1 * 0.34 + (n2 - 0.5) * 0.24 + scallop * (0.55 + 0.45 * Math.cos(elev))
    const undersideFlatten = uy < -0.12 ? 0.68 : 1.04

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
 * Archetype (a): Lush Tropical Broadleaf Canopy (`Chò chỉ / Nghiến`) — 14 billowing asymmetric puffs.
 * Expanded ~1.44x wider in XZ (~17m base width at scale 1.0) so scales 1.24..2.22 produce grand
 * 21m-38m overlapping Studio Ghibli Totoro / Mononoke canopies with ~45% fewer GPU tree instances!
 */
function buildBroadleafCrownGeometry(
  variant: 'cho_chi_wide' | 'nghien_tall'
): THREE.BufferGeometry {
  const chunk = createEmptyChunk()

  if (variant === 'cho_chi_wide') {
    // 14 tiered scalloped banyan / Chò chỉ leaf-tuft clusters (grand billowing horizontal umbrella clouds)
    const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> =
      [
        // Upper sunlit crown clusters
        [0.0, 8.35, 0.0, 4.1, 2.25, 3.95, 0.12],
        [-2.08, 9.05, -0.78, 3.12, 1.78, 2.98, 0.15],
        [2.22, 8.75, 1.22, 2.98, 1.68, 2.84, 0.13],
        // Mid-tier spreading bough canopies forming a continuous undulating canopy blanket
        [-4.1, 7.05, 1.65, 3.68, 1.86, 3.55, -0.02],
        [4.25, 7.22, -1.36, 3.82, 1.94, 3.54, 0.06],
        [1.08, 6.82, 4.24, 3.54, 1.8, 3.4, -0.04],
        [-1.5, 6.95, -4.1, 3.6, 1.82, 3.44, 0.04],
        // Outer scalloped perimeter & lower-skirt sub-tufts (eliminate lollipop gaps between neighboring trees)
        [-5.65, 5.95, -2.38, 2.88, 1.52, 2.76, -0.09],
        [5.4, 6.08, 2.8, 3.0, 1.58, 2.86, -0.06],
        [-2.65, 5.85, 4.82, 2.72, 1.44, 2.62, -0.1],
        [3.1, 6.12, -4.52, 2.78, 1.48, 2.68, -0.05],
        [-4.95, 7.62, 0.22, 2.62, 1.5, 2.52, 0.04],
        [4.82, 7.72, 0.94, 2.54, 1.46, 2.46, 0.07],
        [0.22, 9.75, 0.36, 2.42, 1.38, 2.34, 0.17],
      ]
    puffs.forEach((p, idx) => {
      appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 1.3, p[6])
    })
    return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 7.0, 0))
  }

  // 14 tiered emergent highland Nghiến canopy clusters with grand billowing outer leaf clouds
  const tallPuffs: ReadonlyArray<
    readonly [number, number, number, number, number, number, number]
  > = [
    [0.0, 9.85, 0.0, 3.58, 2.25, 3.5, 0.12],
    [-3.28, 8.6, 1.75, 3.34, 1.9, 3.22, 0.03],
    [3.42, 8.78, -1.46, 3.4, 1.94, 3.25, 0.07],
    [0.88, 8.18, 3.58, 3.16, 1.8, 3.08, -0.03],
    [-1.24, 8.32, -3.44, 3.22, 1.84, 3.04, -0.01],
    [-4.16, 6.82, -1.52, 3.02, 1.68, 2.86, -0.09],
    [3.95, 6.95, 2.2, 3.02, 1.7, 2.92, -0.07],
    [0.36, 6.52, -3.0, 2.8, 1.56, 2.7, -0.11],
    [-1.1, 11.05, -0.5, 2.86, 1.66, 2.76, 0.15],
    [1.68, 10.68, 1.02, 2.58, 1.54, 2.56, 0.12],
    [-4.3, 8.02, 0.22, 2.42, 1.42, 2.32, 0.01],
    [4.16, 8.18, 0.94, 2.36, 1.4, 2.28, 0.04],
    [-2.04, 7.12, 3.72, 2.32, 1.36, 2.24, -0.06],
    [0.22, 11.75, 0.15, 2.12, 1.24, 2.06, 0.18],
  ]
  tallPuffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 11.7, p[6])
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 8.45, 0))
}

/**
 * Archetype (b): Flowering *Hoa Ban* / *Muồng Hoàng Yến* Accent Crown — 13 airy tiered blossom clusters.
 */
function buildFloweringCrownGeometry(): THREE.BufferGeometry {
  const chunk = createEmptyChunk()
  const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    [0.0, 6.55, 0.0, 2.72, 1.52, 2.6, 0.13],
    [-2.72, 5.8, 1.08, 2.44, 1.34, 2.28, 0.04],
    [2.84, 5.9, -0.95, 2.48, 1.38, 2.34, 0.08],
    [0.76, 5.52, 2.72, 2.32, 1.28, 2.22, -0.03],
    [-0.95, 5.65, -2.58, 2.34, 1.32, 2.26, 0.02],
    [-3.34, 4.92, -1.58, 1.98, 1.14, 1.88, -0.08],
    [3.1, 5.02, 1.9, 2.04, 1.18, 1.94, -0.06],
    [-1.08, 7.3, -0.5, 2.06, 1.24, 1.96, 0.16],
    [1.38, 7.08, 0.95, 1.94, 1.18, 1.86, 0.14],
    [-3.6, 5.58, 0.12, 1.76, 1.04, 1.68, 0.02],
    [3.48, 5.68, 0.7, 1.72, 1.02, 1.66, 0.06],
    [-1.38, 5.18, 3.02, 1.68, 0.98, 1.64, -0.05],
    [1.58, 5.3, -2.9, 1.72, 1.02, 1.66, 0.01],
  ]
  puffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 24.5, p[6])
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 5.9, 0))
}

/**
 * Low-poly LOD1 normal-transferred canopy builders matched 1:1 in silhouette width to expanded LOD0 crowns.
 */
function buildBroadleafCrownLod1Geometry(
  variant: 'cho_chi_wide' | 'nghien_tall'
): THREE.BufferGeometry {
  const chunk = createEmptyChunk()
  if (variant === 'cho_chi_wide') {
    const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> =
      [
        [0.0, 7.35, 0.0, 7.05, 3.55, 6.75, 0.08],
        [-3.05, 6.35, 1.15, 5.2, 2.85, 5.05, -0.04],
        [3.18, 6.55, -0.88, 5.2, 2.95, 4.92, 0.05],
      ]
    puffs.forEach((p, idx) => {
      appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 1.3, p[6], 1)
    })
    return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 6.75, 0))
  }
  const tallPuffs: ReadonlyArray<
    readonly [number, number, number, number, number, number, number]
  > = [
    [0.0, 8.95, 0.0, 5.98, 3.78, 5.84, 0.1],
    [-2.35, 7.75, 1.32, 4.82, 2.96, 4.68, 0.02],
    [2.48, 7.95, -1.16, 4.82, 3.06, 4.68, 0.06],
  ]
  tallPuffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 11.7, p[6], 1)
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 8.3, 0))
}

function buildFloweringCrownLod1Geometry(): THREE.BufferGeometry {
  const chunk = createEmptyChunk()
  const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    [0.0, 5.95, 0.0, 4.85, 2.52, 4.6, 0.1],
    [1.76, 5.42, 0.76, 3.66, 2.06, 3.54, -0.02],
  ]
  puffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 24.5, p[6], 1)
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 5.75, 0))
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

  // Main trunk sunk -0.65m into terrain with buttress root fins & visible forked interior boughs
  appendCurvedBranch(
    new THREE.Vector3(0, -0.65, 0),
    new THREE.Vector3(0.22, height * 0.42, -0.14),
    new THREE.Vector3(-0.08, height * 0.82, 0.10),
    baseRadius * 1.12,
    baseRadius * 0.50,
    8,
    7
  )

  // 4 flared tropical buttress roots gripping slopes naturally
  for (let br = 0; br < 4; br++) {
    const ba = br * (Math.PI * 0.5) + 0.38
    const bx = Math.cos(ba)
    const bz = Math.sin(ba)
    appendCurvedBranch(
      new THREE.Vector3(bx * baseRadius * 0.25, height * 0.24, bz * baseRadius * 0.25),
      new THREE.Vector3(bx * baseRadius * 1.25, height * 0.04, bz * baseRadius * 1.25),
      new THREE.Vector3(bx * baseRadius * 2.15, -0.65, bz * baseRadius * 2.15),
      baseRadius * 0.34,
      baseRadius * 0.18,
      4,
      3
    )
  }

  // 4 primary spreading interior limbs + secondary sub-forks supporting grander billowing Ghibli canopies
  const limbs: ReadonlyArray<[THREE.Vector3, THREE.Vector3, THREE.Vector3, number]> = [
    [
      new THREE.Vector3(0.05, height * 0.54, -0.02),
      new THREE.Vector3(-1.42, height * 0.76, 0.64),
      new THREE.Vector3(-2.9, height * 0.94, 1.28),
      0.52,
    ],
    [
      new THREE.Vector3(0.02, height * 0.58, 0.02),
      new THREE.Vector3(1.52, height * 0.78, -0.64),
      new THREE.Vector3(3.0, height * 0.96, -1.04),
      0.5,
    ],
    [
      new THREE.Vector3(-0.02, height * 0.62, 0.04),
      new THREE.Vector3(0.42, height * 0.82, 1.42),
      new THREE.Vector3(0.76, height * 0.98, 2.75),
      0.46,
    ],
    [
      new THREE.Vector3(-0.04, height * 0.60, -0.04),
      new THREE.Vector3(-0.58, height * 0.80, -1.35),
      new THREE.Vector3(-1.12, height * 0.96, -2.62),
      0.44,
    ],
  ]
  for (const [p0, p1, p2, rFrac] of limbs) {
    appendCurvedBranch(p0, p1, p2, baseRadius * rFrac, baseRadius * 0.16, 5, 4)
    // Secondary fork off the limb midpoint so open canopy undersides read as real branched trees
    const forkMid = new THREE.Vector3().lerpVectors(p1, p2, 0.35)
    const sideDir = new THREE.Vector3(-p2.z, 0, p2.x).normalize()
    const forkCtrl = forkMid.clone().addScaledVector(sideDir, 0.72).add(new THREE.Vector3(0, 0.45, 0))
    const forkTip = forkMid.clone().addScaledVector(sideDir, 1.38).add(new THREE.Vector3(0, 0.78, 0))
    appendCurvedBranch(forkMid, forkCtrl, forkTip, baseRadius * (rFrac * 0.55), baseRadius * 0.11, 4, 3)
  }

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
 *  - 10 gracefully arching segmented culms with distinct node rings + drooping feathery hanging leaf sprays
 *    distributed along the upper 55% of each arching culm (ZERO toothpick-and-pancake silhouettes!).
 */
function buildBambooGeometries(): {
  culmGeometry: THREE.BufferGeometry
  leafCrownGeometry: THREE.BufferGeometry
} {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const culmCount = 10
  const radialSegs = 6
  const heightSegs = 10

  const leafChunk = createEmptyChunk()

  const appendFeatheryLeafSpray = (
    originX: number,
    originY: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    lengthM: number,
    widthM: number,
    droopM: number,
    toneShift: number
  ): void => {
    const sideX = -dirZ
    const sideZ = dirX
    const segs = 3
    const baseV = leafChunk.positions.length / 3
    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      const reach = t * lengthM
      const drop = t * t * droopM
      const halfW = widthM * Math.sin(Math.max(0.08, t) * Math.PI) * (1.0 - t * 0.18)
      const cx = originX + dirX * reach
      const cy = originY - drop + Math.sin(t * Math.PI) * 0.14
      const cz = originZ + dirZ * reach
      // Left, center-spine, right vertices for delicate curved hanging leaf frond
      leafChunk.positions.push(
        cx - sideX * halfW, cy - halfW * 0.24, cz - sideZ * halfW,
        cx, cy + halfW * 0.10, cz,
        cx + sideX * halfW, cy - halfW * 0.24, cz + sideZ * halfW
      )
      leafChunk.normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0)
      leafChunk.uvs.push(0, t, 0.5, t, 1, t)
      leafChunk.meta.push(1.0, 0.5, toneShift, 1.0, 0.5, toneShift + 0.04, 1.0, 0.5, toneShift)
    }
    for (let s = 0; s < segs; s++) {
      const r0 = baseV + s * 3
      const r1 = r0 + 3
      // frondCanopyMaterial is already THREE.DoubleSide; single-sided winding avoids 2x wasted back-face tris
      leafChunk.indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1)
      leafChunk.indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2)
    }
  }

  for (let k = 0; k < culmCount; k++) {
    const angle = (k / culmCount) * Math.PI * 2 + (k % 3) * 0.22
    const baseDist = 0.22 + (k % 3) * 0.22
    const culmH = 7.6 + (k % 4) * 0.95
    const archReach = 2.65 + (k % 3) * 0.72

    const dirX = Math.cos(angle)
    const dirZ = Math.sin(angle)
    const startVert = positions.length / 3

    for (let j = 0; j <= heightSegs; j++) {
      const t = j / heightSegs
      // Graceful parabolic arch that droops gently at the slender tip
      const arch = Math.pow(t, 1.85) * archReach
      const cx = dirX * (baseDist + arch)
      const cy = -0.5 + t * culmH - Math.pow(t, 2.7) * 1.35
      const cz = dirZ * (baseDist + arch)

      // Distinct bamboo node ring bulge at each segment joint
      const nodeBulge = j > 0 && j < heightSegs ? 1.16 : 1.0
      const rad = 0.112 * (1.0 - t * 0.76) * nodeBulge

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

    // Feathery hanging leaf sprays at 3 staggered nodes along upper 55% of each arching culm
    const nodeFracs = [0.58, 0.78, 0.95]
    for (let ni = 0; ni < nodeFracs.length; ni++) {
      const nt = nodeFracs[ni]
      const nArch = Math.pow(nt, 1.85) * archReach
      const nx = dirX * (baseDist + nArch)
      const ny = -0.5 + nt * culmH - Math.pow(nt, 2.7) * 1.35
      const nz = dirZ * (baseDist + nArch)
      const sprayCount = ni === 2 ? 4 : 3
      for (let si = 0; si < sprayCount; si++) {
        const fanAng = angle + (si - (sprayCount - 1) * 0.5) * 0.68 + ni * 0.35
        const fx = Math.cos(fanAng)
        const fz = Math.sin(fanAng)
        const len = 1.65 + (ni === 1 ? 0.45 : 0.15) + ((k + si) % 3) * 0.22
        const wid = 0.52 + ((k + ni) % 2) * 0.16
        const droop = 0.95 + ni * 0.32 + (si % 2) * 0.25
        appendFeatheryLeafSpray(
          nx,
          ny,
          nz,
          fx,
          fz,
          len,
          wid,
          droop,
          ((k + ni + si) % 3 - 1) * 0.06
        )
      }
      // Small airy scalloped leaf tuft tucked at node base for rich mid-distance silhouette density
      appendOrganicPuffToChunk(
        leafChunk,
        nx + dirX * 0.45,
        ny - 0.18,
        nz + dirZ * 0.45,
        0.95,
        0.58,
        0.92,
        30.0 + k * 3.1 + ni * 1.7,
        ((k + ni) % 3 - 1) * 0.05,
        1
      )
    }
  }

  const culmGeometry = new THREE.BufferGeometry()
  culmGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  culmGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  culmGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  culmGeometry.setIndex(indices)
  culmGeometry.computeBoundingSphere()

  const leafCrownGeometry = finalizeNormalTransferredCrownGeometry(
    leafChunk,
    new THREE.Vector3(0, 6.2, 0)
  )

  return { culmGeometry, leafCrownGeometry }
}

/**
 * Archetype (d): Authentic Vietnamese Clumping Banana Grove (*Bụi Chuối Tiêu / Chuối Rừng — Musa balbisiana*):
 *  - `3` staggered layered green-ochre pseudostems (`thân chuối`: `3.35m`, `2.65m`, `1.92m`) + `1` young sucker shoot (`chuối con`),
 *    embedded `-0.65m` into hillside banks so steep embankments never expose floating bases!
 *  - Curved arching fruiting stalk (`cuống buồng`) bearing stacked crescent hands of ripening golden-green bananas
 *    (`buồng chuối`) + hanging crimson-burgundy teardrop banana flower bell (`bắp chuối / hoa chuối`)!
 *  - `13` broad, arched, wind-split tropical paddle fronds (`tàu lá chuối` with leaflet V-cleft notches & pale-chartreuse
 *    central midrib `sống lá`) + `1` upright unfurling spear leaf (`lá nõn`), normal-transferred for lush Kazuo Oga volume!
 */
function buildBananaPalmGeometries(): {
  stemGeometry: THREE.BufferGeometry
  stemLod1Geometry: THREE.BufferGeometry
  frondCrownGeometry: THREE.BufferGeometry
  frondCrownLod1Geometry: THREE.BufferGeometry
} {
  const stemPositions: number[] = []
  const stemNormals: number[] = []
  const stemUvs: number[] = []
  const stemColors: number[] = []
  const stemIndices: number[] = []

  const colSheathBase = new THREE.Color('#7c6e46')
  const colSheathMid = new THREE.Color('#8ba653')
  const colCrownShaft = new THREE.Color('#64b552')
  const colPeduncle = new THREE.Color('#6da842')
  const colBananaGreen = new THREE.Color('#8ac444')
  const colBananaGold = new THREE.Color('#f0cf46')
  const colBellBurgundy = new THREE.Color('#9e2636')
  const colBellCrimson = new THREE.Color('#cd3c4d')
  const colBellTip = new THREE.Color('#f2d699')
  const vCol = new THREE.Color()

  // [offsetX, offsetZ, stemHeightM, baseRadiusM, leanX, leanZ]
  const stems: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [0.0, 0.0, 3.35, 0.23, 0.06, -0.04], // Tall fruiting mother pseudostem
    [0.58, 0.36, 2.65, 0.185, 0.22, 0.14], // Medium secondary pseudostem
    [-0.48, 0.42, 1.92, 0.145, -0.18, 0.16], // Third staggered young stem
    [0.14, -0.52, 0.98, 0.095, 0.08, -0.12], // Small sucker shoot (chuối con)
  ]

  for (const [ox, oz, sh, sr, lx, lz] of stems) {
    const baseV = stemPositions.length / 3
    const rSegs = sh > 1.2 ? 6 : 5
    const hSegs = sh > 1.2 ? 4 : 2
    const embedY = -0.65
    for (let j = 0; j <= hSegs; j++) {
      const t = j / hSegs
      const y = embedY + t * (sh - embedY)
      const rootFlare = j === 0 ? 1.32 : 1.0
      const sheathRing = j > 0 && j < hSegs ? 1.0 + (j % 2) * 0.045 : 1.0
      const r = sr * (1.14 - t * 0.36) * rootFlare * sheathRing
      const cx = ox + t * t * lx
      const cz = oz + t * t * lz

      vCol
        .copy(colSheathBase)
        .lerp(colSheathMid, Math.min(1.0, t * 1.35))
        .lerp(colCrownShaft, Math.max(0.0, (t - 0.45) / 0.55))

      for (let i = 0; i <= rSegs; i++) {
        const a = (i / rSegs) * Math.PI * 2
        const nx = Math.cos(a)
        const nz = Math.sin(a)
        stemPositions.push(cx + nx * r, y, cz + nz * r)
        stemNormals.push(nx, 0.12, nz)
        stemUvs.push(i / rSegs, t)
        stemColors.push(vCol.r, vCol.g, vCol.b)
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

  // Arching fruiting peduncle stalk (cuống buồng chuối) emerging from mother crown at (0, 3.22, 0) -> (0.50, 2.18, 0.34)
  {
    const baseV = stemPositions.length / 3
    const p0x = 0.04
    const p0y = 3.22
    const p0z = 0.02
    const p1x = 0.38
    const p1y = 3.36
    const p1z = 0.25
    const p2x = 0.50
    const p2y = 2.18
    const p2z = 0.34
    const rSegs = 5
    const sSegs = 4
    for (let j = 0; j <= sSegs; j++) {
      const t = j / sSegs
      const omt = 1.0 - t
      const cx = omt * omt * p0x + 2 * omt * t * p1x + t * t * p2x
      const cy = omt * omt * p0y + 2 * omt * t * p1y + t * t * p2y
      const cz = omt * omt * p0z + 2 * omt * t * p1z + t * t * p2z
      const rad = 0.048 * (1.0 - t * 0.34)
      for (let i = 0; i <= rSegs; i++) {
        const a = (i / rSegs) * Math.PI * 2
        const nx = Math.cos(a)
        const nz = Math.sin(a)
        stemPositions.push(cx + nx * rad, cy, cz + nz * rad)
        stemNormals.push(nx, 0.2, nz)
        stemUvs.push(i / rSegs, t)
        stemColors.push(colPeduncle.r, colPeduncle.g, colPeduncle.b)
      }
    }
    const stride = rSegs + 1
    for (let j = 0; j < sSegs; j++) {
      for (let i = 0; i < rSegs; i++) {
        const a = baseV + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        stemIndices.push(a, c, b, b, c, d)
      }
    }
  }

  // Stacked hands of curved ripening golden-green bananas (buồng chuối — 4 tiered crescent hands)
  for (let hIdx = 0; hIdx < 4; hIdx++) {
    const baseV = stemPositions.length / 3
    const handT = hIdx / 3
    const hx = 0.45 + handT * 0.05
    const hy = 2.94 - hIdx * 0.145
    const hz = 0.30 + handT * 0.04
    const handRad = 0.205 - hIdx * 0.018
    const handH = 0.125
    const rSegs = 6
    const vSegs = 2
    // Upper hands ripen golden-amber (#f0cf46); lower hands transition to fresh chartreuse-green (#8ac444)
    vCol.copy(colBananaGold).lerp(colBananaGreen, 0.22 + handT * 0.58)

    for (let j = 0; j <= vSegs; j++) {
      const vt = j / vSegs
      const ringR = j === 0 ? handRad * 0.38 : j === 1 ? handRad : handRad * 0.62
      const ry = hy - (vt - 0.35) * handH + (j === 1 ? 0.025 : 0.0)
      for (let i = 0; i <= rSegs; i++) {
        const a = (i / rSegs) * Math.PI * 2 + hIdx * 0.45
        const fingerRib = 0.88 + (i % 2) * 0.18
        const nx = Math.cos(a)
        const nz = Math.sin(a)
        stemPositions.push(hx + nx * ringR * fingerRib, ry, hz + nz * ringR * fingerRib)
        stemNormals.push(nx * 0.85, 0.52 - vt * 0.35, nz * 0.85)
        stemUvs.push(i / rSegs, vt)
        stemColors.push(vCol.r, vCol.g, vCol.b)
      }
    }
    const stride = rSegs + 1
    for (let j = 0; j < vSegs; j++) {
      for (let i = 0; i < rSegs; i++) {
        const a = baseV + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        stemIndices.push(a, c, b, b, c, d)
      }
    }
  }

  // Hanging crimson-burgundy teardrop banana flower bell (bắp chuối / hoa chuối) at stalk tip (y = 2.22 -> 1.80m)
  {
    const baseV = stemPositions.length / 3
    const bx = 0.50
    const bz = 0.34
    const bellProfile: ReadonlyArray<readonly [number, number]> = [
      [2.22, 0.042],
      [2.11, 0.118],
      [1.96, 0.086],
      [1.80, 0.012],
    ]
    const rSegs = 6
    for (let j = 0; j < bellProfile.length; j++) {
      const [by, br] = bellProfile[j]
      const bt = j / (bellProfile.length - 1)
      if (j === bellProfile.length - 1) {
        vCol.copy(colBellCrimson).lerp(colBellTip, 0.55)
      } else if (j === 1) {
        vCol.copy(colBellCrimson)
      } else {
        vCol.copy(colBellBurgundy)
      }
      for (let i = 0; i <= rSegs; i++) {
        const a = (i / rSegs) * Math.PI * 2
        const nx = Math.cos(a)
        const nz = Math.sin(a)
        const ny = j === 0 ? 0.55 : j === bellProfile.length - 1 ? -0.75 : 0.1
        stemPositions.push(bx + nx * br, by, bz + nz * br)
        stemNormals.push(nx, ny, nz)
        stemUvs.push(i / rSegs, bt)
        stemColors.push(vCol.r, vCol.g, vCol.b)
      }
    }
    const stride = rSegs + 1
    for (let j = 0; j < bellProfile.length - 1; j++) {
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
  stemGeometry.setAttribute('color', new THREE.Float32BufferAttribute(stemColors, 3))
  stemGeometry.setIndex(stemIndices)
  stemGeometry.computeBoundingSphere()

  // Low-poly 24-tri LOD1 pseudostem cluster (3 tapered 4-sided stems, identical silhouette >45m)
  const lod1Pos: number[] = []
  const lod1Norm: number[] = []
  const lod1Uv: number[] = []
  const lod1Col: number[] = []
  const lod1Idx: number[] = []
  const lod1Stems: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    stems[0],
    stems[1],
    stems[2],
  ]
  for (const [ox, oz, sh, sr, lx, lz] of lod1Stems) {
    const baseV = lod1Pos.length / 3
    const rSegs = 4
    const embedY = -0.65
    for (let j = 0; j <= 1; j++) {
      const t = j
      const y = embedY + t * (sh - embedY)
      const r = sr * (1.2 - t * 0.42)
      const cx = ox + t * lx
      const cz = oz + t * lz
      vCol.copy(j === 0 ? colSheathBase : colCrownShaft)
      for (let i = 0; i <= rSegs; i++) {
        const a = (i / rSegs) * Math.PI * 2
        const nx = Math.cos(a)
        const nz = Math.sin(a)
        lod1Pos.push(cx + nx * r, y, cz + nz * r)
        lod1Norm.push(nx, 0.12, nz)
        lod1Uv.push(i / rSegs, t)
        lod1Col.push(vCol.r, vCol.g, vCol.b)
      }
    }
    const stride = rSegs + 1
    for (let i = 0; i < rSegs; i++) {
      const a = baseV + i
      const b = a + 1
      const c = a + stride
      const d = c + 1
      lod1Idx.push(a, c, b, b, c, d)
    }
  }
  const stemLod1Geometry = new THREE.BufferGeometry()
  stemLod1Geometry.setAttribute('position', new THREE.Float32BufferAttribute(lod1Pos, 3))
  stemLod1Geometry.setAttribute('normal', new THREE.Float32BufferAttribute(lod1Norm, 3))
  stemLod1Geometry.setAttribute('uv', new THREE.Float32BufferAttribute(lod1Uv, 2))
  stemLod1Geometry.setAttribute('color', new THREE.Float32BufferAttribute(lod1Col, 3))
  stemLod1Geometry.setIndex(lod1Idx)
  stemLod1Geometry.computeBoundingSphere()

  const populateFrondChunk = (chunk: GeometryChunk, lod: 0 | 1): void => {
    const lenSegs = lod === 0 ? 8 : 4
    const widSegs = lod === 0 ? 4 : 2

    const addPaddleFrond = (
      originX: number,
      originY: number,
      originZ: number,
      azimuth: number,
      lengthM: number,
      widthM: number,
      archLift: number,
      droopM: number,
      tone: number,
      seedIdx: number
    ): void => {
      const startV = chunk.positions.length / 3
      const dirX = Math.cos(azimuth)
      const dirZ = Math.sin(azimuth)
      const perpX = -dirZ
      const perpZ = dirX

      for (let j = 0; j <= lenSegs; j++) {
        const u = j / lenSegs
        const reach = u * lengthM
        const y = originY + Math.sin(u * Math.PI * 0.66) * archLift - u * u * droopM
        // Broad oblong tropical banana-paddle envelope (petiole -> wide paddle -> rounded tip)
        const petioleTaper = u < 0.14 ? 0.18 + (u / 0.14) * 0.82 : 1.0
        const paddleEnv = Math.sin(Math.pow(u, 0.58) * Math.PI * 0.94) * petioleTaper
        const baseHalfW = widthM * 0.5 * paddleEnv

        for (let i = 0; i <= widSegs; i++) {
          const s = (i / widSegs) * 2.0 - 1.0
          const absS = Math.abs(s)
          // Wind-torn tropical leaflet V-cleft splits (lá chuối rách gió) on left & right margins
          let splitNotch = 1.0
          if (lod === 0 && absS > 0.35) {
            if ((s < 0 && (j === 3 || j === 6)) || (s > 0 && (j === 4 || j === 7))) {
              splitNotch = ((seedIdx + j) % 2 === 0 ? 0.58 : 0.72) + (1.0 - absS) * 0.25
            }
          } else if (lod === 1 && j === 2 && absS > 0.4) {
            splitNotch = 0.76
          }

          const halfW = baseHalfW * splitNotch
          // Raised central midrib (s == 0) with cambered V-drooping outer paddle lamina
          const foldDrop = absS * absS * halfW * 0.34
          const midribLift = (1.0 - absS) * 0.035 * petioleTaper
          const px = originX + dirX * reach + perpX * (s * halfW)
          const py = y + midribLift - foldDrop
          const pz = originZ + dirZ * reach + perpZ * (s * halfW)

          // Pale-chartreuse midrib boost along s == 0 (`meta.z > 0.12`)
          const midribTone = tone + (1.0 - absS) * 0.14 - absS * 0.04

          chunk.positions.push(px, py, pz)
          chunk.normals.push(0, 1, 0)
          chunk.uvs.push(0.5 + s * 0.5, u)
          chunk.meta.push(0.32 + u * 0.68, Math.min(1.0, 0.25 + u * 0.75), midribTone)
        }
      }

      const stride = widSegs + 1
      for (let j = 0; j < lenSegs; j++) {
        for (let i = 0; i < widSegs; i++) {
          const a = startV + j * stride + i
          const b = a + 1
          const c = a + stride
          const d = c + 1
          chunk.indices.push(a, b, c, b, d, c)
        }
      }
    }

    // 1. Tall Mother Stem Crown (6 grand arching paddle fronds + 1 upright unfurling spear leaf `lá nõn`)
    const motherCount = lod === 0 ? 6 : 4
    for (let f = 0; f < motherCount; f++) {
      const az = (f / motherCount) * Math.PI * 2 + (f % 2) * 0.19
      const upper = f % 2 === 0
      addPaddleFrond(
        0.06,
        3.28,
        -0.04,
        az,
        upper ? 3.05 : 3.45,
        upper ? 0.98 : 1.08,
        upper ? 1.55 : 1.08,
        upper ? 0.82 : 1.42,
        upper ? 0.09 : -0.02,
        f + 1
      )
    }
    if (lod === 0) {
      // Upright unfurling chartreuse central cigar/spear leaf (lá nõn chuối)
      addPaddleFrond(0.06, 3.32, -0.04, 0.85, 1.85, 0.42, 1.68, 0.18, 0.16, 19)
    }

    // 2. Medium Secondary Stem Crown (4 arched paddle fronds at (0.80, 2.62, 0.50))
    const medCount = lod === 0 ? 4 : 2
    for (let f = 0; f < medCount; f++) {
      const az = (f / medCount) * Math.PI * 2 + 0.48
      addPaddleFrond(
        0.78,
        2.62,
        0.48,
        az,
        2.35 + (f % 2) * 0.28,
        0.84,
        1.12,
        0.78 + (f % 2) * 0.24,
        0.07,
        f + 7
      )
    }

    // 3. Third Staggered Young Stem Crown (2-3 fresh fronds at (-0.66, 1.88, 0.58))
    const youngCount = lod === 0 ? 3 : 1
    for (let f = 0; f < youngCount; f++) {
      const az = (f / Math.max(1, youngCount)) * Math.PI * 2 + 1.15
      addPaddleFrond(-0.64, 1.88, 0.56, az, 1.85, 0.68, 0.96, 0.52, 0.11, f + 13)
    }
  }

  const frondChunk = createEmptyChunk()
  populateFrondChunk(frondChunk, 0)
  const frondCrownGeometry = finalizeNormalTransferredCrownGeometry(
    frondChunk,
    new THREE.Vector3(0.08, 2.75, 0.18)
  )

  const frondLod1Chunk = createEmptyChunk()
  populateFrondChunk(frondLod1Chunk, 1)
  const frondCrownLod1Geometry = finalizeNormalTransferredCrownGeometry(
    frondLod1Chunk,
    new THREE.Vector3(0.08, 2.75, 0.18)
  )

  return { stemGeometry, stemLod1Geometry, frondCrownGeometry, frondCrownLod1Geometry }
}

/**
 * Builds a lush 15-blade slender curved painterly brush-stroke grass tuft (*The Wind Rises*):
 *  - `15` slender multi-segment curved blades (`~2.8–3.4cm` base tapering to a single pointed brush tip!)
 *  - `0.52m–0.92m` natural blade heights distributed on a golden-angle spiral (`0.02..0.38m` tuft spread)
 *    so neighboring tufts interleave into a continuous velvety sea of grass with zero bare gaps!
 *  - Root vertices (`j == 0`, `aBladeMeta.x == 0`) sit strictly at `y = 0.00m` on the ground!
 */
function buildRibbonGrassTuftGeometry(): THREE.BufferGeometry {
  const cfg = getWindRisesMeadowConfig().blade
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const bladeMeta: number[] = [] // [heightFraction, bladeHash]
  const indices: number[] = []

  const bladeCount = cfg.bladesPerTuft
  const segs = 4
  const goldenAngle = 2.399963229728653
  const heightSpan = Math.max(0.1, cfg.bladeHeightMaxM - cfg.bladeHeightMinM)

  for (let b = 0; b < bladeCount; b++) {
    const frac = b / Math.max(1, bladeCount - 1)
    const az = b * goldenAngle + ((b % 3) - 1) * 0.14
    const radialOffset = b === 0 ? 0.015 : 0.055 + Math.sqrt(frac) * 0.31
    const hHash = (((b * 41 + 7) % 15) + 0.5) / 15
    const bladeH = cfg.bladeHeightMinM + hHash * heightSpan
    const bladeW = cfg.bladeBaseWidthM * (0.92 + (b % 3) * 0.08) // ~2.8cm - 3.4cm slender base!
    const gracefulCurve = 0.14 + ((b * 19) % 5) * 0.032

    const dirX = Math.cos(az)
    const dirZ = Math.sin(az)
    const perpX = -dirZ
    const perpZ = dirX
    const startV = positions.length / 3
    const bHash = (((b * 7 + 3) % bladeCount) + 0.5) / bladeCount

    // Stations 0..segs-1 are tapered ribbon pairs; station `segs` (t = 1.0) is a single pointed brush tip!
    for (let j = 0; j < segs; j++) {
      const t = j / segs
      const reach = radialOffset + t * t * gracefulCurve
      const y = t * bladeH * (1.0 - t * 0.07)
      const halfW = bladeW * 0.5 * (1.0 - Math.pow(t, 1.18) * 0.82)

      for (let side = -1; side <= 1; side += 2) {
        const px = dirX * reach + perpX * (side * halfW)
        const pz = dirZ * reach + perpZ * (side * halfW)
        positions.push(px, y, pz)
        normals.push(0, 1, 0)
        uvs.push(side < 0 ? 0 : 1, t)
        bladeMeta.push(t, bHash)
      }
    }

    // Fine pointed painter's brush-stroke tip at t = 1.0 (zero blunt polygon sword ends!)
    const tipReach = radialOffset + gracefulCurve
    const tipY = bladeH * 0.93
    const tipIdx = positions.length / 3
    positions.push(dirX * tipReach, tipY, dirZ * tipReach)
    normals.push(0, 1, 0)
    uvs.push(0.5, 1.0)
    bladeMeta.push(1.0, bHash)

    for (let j = 0; j < segs - 1; j++) {
      const a = startV + j * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    const lastPair = startV + (segs - 1) * 2
    indices.push(lastPair, lastPair + 1, tipIdx)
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
 * Midground LOD1 broad gouache grass clump (`3` wide `~9.6cm` blades × `2` segments = `15` verts, `9` tris)
 * used beyond the `LOD0` close-up ring so hillsides eliminate `<1px` sub-pixel quad overshading while keeping
 * seamless wind wave motion, FBM flower tips, and ground-normal continuity.
 */
function buildRibbonGrassTuftLod1Geometry(): THREE.BufferGeometry {
  const cfg = getWindRisesMeadowConfig().blade
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const bladeMeta: number[] = []
  const indices: number[] = []

  const bladeCount = 3
  const segs = 2
  const heightSpan = Math.max(0.1, cfg.bladeHeightMaxM - cfg.bladeHeightMinM)

  for (let b = 0; b < bladeCount; b++) {
    const az = (b / bladeCount) * Math.PI * 2.0 + 0.37
    const radialOffset = 0.06 + (b / Math.max(1, bladeCount - 1)) * 0.16
    const hHash = (((b * 41 + 7) % 15) + 0.5) / 15
    const bladeH = cfg.bladeHeightMinM + hHash * heightSpan
    const bladeW = cfg.bladeBaseWidthM * 3.2 * (0.94 + (b % 3) * 0.06)
    const gracefulCurve = 0.16

    const dirX = Math.cos(az)
    const dirZ = Math.sin(az)
    const perpX = -dirZ
    const perpZ = dirX
    const startV = positions.length / 3
    const bHash = (((b * 7 + 3) % bladeCount) + 0.5) / bladeCount

    for (let j = 0; j < segs; j++) {
      const t = j / segs
      const reach = radialOffset + t * t * gracefulCurve
      const y = t * bladeH * (1.0 - t * 0.07)
      const halfW = bladeW * 0.5 * (1.0 - Math.pow(t, 1.18) * 0.72)

      for (let side = -1; side <= 1; side += 2) {
        const px = dirX * reach + perpX * (side * halfW)
        const pz = dirZ * reach + perpZ * (side * halfW)
        positions.push(px, y, pz)
        normals.push(0, 1, 0)
        uvs.push(side < 0 ? 0 : 1, t)
        bladeMeta.push(t, bHash)
      }
    }

    const tipReach = radialOffset + gracefulCurve
    const tipY = bladeH * 0.93
    const tipIdx = positions.length / 3
    positions.push(dirX * tipReach, tipY, dirZ * tipReach)
    normals.push(0, 1, 0)
    uvs.push(0.5, 1.0)
    bladeMeta.push(1.0, bHash)

    for (let j = 0; j < segs - 1; j++) {
      const a = startV + j * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    const lastPair = startV + (segs - 1) * 2
    indices.push(lastPair, lastPair + 1, tipIdx)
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
 * Builds an airy, lacy 3D Studio Ghibli wildflower panicle (*The Wind Rises* hilltop blossoms):
 *  - 5 slender curved stem-leaves (`~2.4cm` wide) rooted strictly at `y = 0.00m` (`aFlowerMeta = [t, hash, 0.0]`)
 *  - 7 delicate tilted 4-petal gouache florets (`0.54m–0.84m` height) angled outward/upward across 360°
 *    so lacy creamy-white crest blossoms (`#f8faf0` at `1.15x` height) and diagonal salmon-pink / coral-peach
 *    drifts (`#f29b8e` / `#eb867a`) read vividly from low grazing hilltop angles AND overhead views!
 */
function buildGhibliWildflowerTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const flowerMeta: number[] = [] // [heightFraction, partHash, partKind(0=leaf, 0.5=center, 1.0=petal)]
  const indices: number[] = []

  const stemLeafCount = 5
  const leafSegs = 3
  for (let s = 0; s < stemLeafCount; s++) {
    const az = (s / stemLeafCount) * Math.PI * 2 + 0.31
    const dirX = Math.cos(az)
    const dirZ = Math.sin(az)
    const perpX = -dirZ
    const perpZ = dirX
    const leafH = 0.52 + (s % 3) * 0.09
    const droop = 0.13 + (s % 2) * 0.05
    const startV = positions.length / 3
    const pHash = 0.11 + s * 0.17

    for (let j = 0; j < leafSegs; j++) {
      const t = j / leafSegs
      const reach = 0.025 + t * t * droop
      const y = t * leafH * (1.0 - t * 0.07)
      const halfW = 0.013 * (1.0 - t * 0.72)
      for (let side = -1; side <= 1; side += 2) {
        positions.push(
          dirX * reach + perpX * (side * halfW),
          y,
          dirZ * reach + perpZ * (side * halfW)
        )
        normals.push(0, 1, 0)
        uvs.push(side < 0 ? 0 : 1, t)
        flowerMeta.push(t * 0.76, pHash, 0.0)
      }
    }
    const tipIdx = positions.length / 3
    positions.push(dirX * (0.025 + droop), leafH * 0.93, dirZ * (0.025 + droop))
    normals.push(0, 1, 0)
    uvs.push(0.5, 1.0)
    flowerMeta.push(0.78, pHash, 0.0)

    for (let j = 0; j < leafSegs - 1; j++) {
      const a = startV + j * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    const last = startV + (leafSegs - 1) * 2
    indices.push(last, last + 1, tipIdx)
  }

  // 7 airy lacy panicle florets tilted outward (35°-45°) so grazing hilltop cameras see lush painted dabs!
  const floretSpecs: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [0.01, 0.83, 0.0, 0.048, 0.98, 0.35],
    [-0.12, 0.76, 0.09, 0.044, 0.91, 1.42],
    [0.13, 0.73, -0.08, 0.045, 0.88, 2.68],
    [-0.07, 0.67, -0.14, 0.042, 0.82, 3.85],
    [0.1, 0.64, 0.13, 0.041, 0.79, 5.02],
    [-0.18, 0.59, -0.03, 0.038, 0.74, 0.95],
    [0.17, 0.56, 0.04, 0.038, 0.71, 4.25],
  ]

  const petalCount = 4
  for (let f = 0; f < floretSpecs.length; f++) {
    const [cx, cy, cz, radius, swayH, tiltAz] = floretSpecs[f]
    const fHash = 0.14 + f * 0.12
    const tx = Math.cos(tiltAz)
    const tz = Math.sin(tiltAz)
    // Outward-tilted tangent basis so florets face both grazing horizon cameras and sky
    const uAxisX = -tz
    const uAxisZ = tx
    const vAxisX = tx * 0.74
    const vAxisY = 0.67
    const vAxisZ = tz * 0.74

    const centerIdx = positions.length / 3
    positions.push(cx + tx * 0.008, cy + 0.01, cz + tz * 0.008)
    normals.push(0, 1, 0)
    uvs.push(0.5, 0.5)
    flowerMeta.push(swayH, fHash, 0.5)

    for (let p = 0; p < petalCount; p++) {
      const a0 = (p / petalCount) * Math.PI * 2 + f * 0.37 - 0.34
      const a1 = a0 + 0.68
      const c0 = Math.cos(a0) * radius
      const s0 = Math.sin(a0) * radius
      const c1 = Math.cos(a1) * radius
      const s1 = Math.sin(a1) * radius
      const v0 = positions.length / 3
      positions.push(
        cx + uAxisX * c0 + vAxisX * s0,
        cy + vAxisY * s0 + radius * 0.18,
        cz + uAxisZ * c0 + vAxisZ * s0,
        cx + uAxisX * c1 + vAxisX * s1,
        cy + vAxisY * s1 + radius * 0.18,
        cz + uAxisZ * c1 + vAxisZ * s1
      )
      normals.push(0, 1, 0, 0, 1, 0)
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

function buildGhibliWildflowerTuftLod1Geometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const flowerMeta: number[] = []
  const indices: number[] = []

  for (let s = 0; s < 2; s++) {
    const az = s * 1.57 + 0.35
    const dx = Math.cos(az) * 0.08
    const dz = Math.sin(az) * 0.08
    const px = -Math.sin(az) * 0.025
    const pz = Math.cos(az) * 0.025
    const v = positions.length / 3
    const h = 0.56 + s * 0.06
    const pHash = 0.15 + s * 0.35
    positions.push(-px, 0, -pz, px, 0, pz, dx, h, dz)
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0)
    uvs.push(0, 0, 1, 0, 0.5, 1)
    flowerMeta.push(0, pHash, 0, 0, pHash, 0, 0.72, pHash, 0)
    indices.push(v, v + 1, v + 2)
  }

  const florets: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [0.0, 0.82, 0.0, 0.062, 0.96],
    [-0.12, 0.72, 0.08, 0.056, 0.88],
    [0.12, 0.68, -0.09, 0.056, 0.84],
    [0.02, 0.61, 0.12, 0.052, 0.76],
  ]
  for (let f = 0; f < florets.length; f++) {
    const [cx, cy, cz, r, swayH] = florets[f]
    const fHash = 0.14 + f * 0.2
    const v = positions.length / 3
    positions.push(
      cx - r,
      cy,
      cz + r * 0.5,
      cx + r,
      cy,
      cz + r * 0.5,
      cx,
      cy + r * 0.85,
      cz - r * 0.7,
    )
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0)
    uvs.push(0, 0, 1, 0, 0.5, 1)
    flowerMeta.push(swayH, fHash, 1.0, swayH, fHash, 1.0, swayH, fHash, 1.0)
    indices.push(v, v + 1, v + 2)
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
    sssColorHex?: string
    sunlitRimHex?: string
    sssStrength?: number
    /** When true, preserves unflipped upward-transferred vertex normals on DoubleSide back faces (0-diff bamboo -50% tris). */
    keepUnflippedBackfaceNormal?: boolean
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
  const keepUnflippedBackfaceNormal = options.keepUnflippedBackfaceNormal ?? false
  const sssHex = options.sssColorHex ?? (isBlossom ? '#ffe6f0' : '#c8eb59')
  const rimHex = options.sunlitRimHex ?? (isBlossom ? '#fff7fb' : '#b8dc56')
  const sssStrength = options.sssStrength ?? (isBlossom ? 0.30 : 0.44)

  mat.customProgramCacheKey = () =>
    `nahang_painterly_canopy_v7_${isBlossom ? 'blossom' : 'leaf'}_${options.doubleSided ? '2s' : '1s'}${keepUnflippedBackfaceNormal ? '_nf' : ''}`

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uSwayScale = { value: swayScale }
    shader.uniforms.uIsBlossom = { value: isBlossom ? 1.0 : 0.0 }
    shader.uniforms.uFoliageSssStrength = { value: sssStrength }
    shader.uniforms.uColInteriorAO = {
      value: new THREE.Color(isBlossom ? '#8f5e84' : '#2a6e6d'),
    }
    shader.uniforms.uColFoliageSSS = {
      value: new THREE.Color(sssHex),
    }
    shader.uniforms.uColSunlitRim = {
      value: new THREE.Color(rimHex),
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
        uniform float uFoliageSssStrength;
        uniform vec3 uColInteriorAO;
        uniform vec3 uColFoliageSSS;
        uniform vec3 uColSunlitRim;
        uniform vec3 uColUndersideWrap;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <normal_fragment_begin>',
        keepUnflippedBackfaceNormal
          ? /* glsl */ `
          #include <normal_fragment_begin>
          // Preserve upward-transferred canopy normal on DoubleSide back faces (matches explicit back-face tris 1:1!)
          normal = normalize( vNormal );
          nonPerturbedNormal = normal;
          `
          : '#include <normal_fragment_begin>'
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
          ${
            keepUnflippedBackfaceNormal
              ? 'vec3 normalW = normalize(vGhibliWorldNormal);'
              : 'vec3 normalW = normalize(vGhibliWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);'
          }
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
          float sssWeight = (backScatter * (0.38 + 0.62 * rimExposure) + grazRim * 0.34) * uDayFactor * (0.42 + 0.58 * contactAO) * sssShimmerBoost;
          outgoingLight += uColFoliageSSS * sssWeight * uFoliageSssStrength;

          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);
        }
        #include <opaque_fragment>
        `
      )
      .replace(
        '#include <lights_physical_pars_fragment>',
        /* glsl */ `
        #include <lights_physical_pars_fragment>
        void RE_Direct_GhibliCanopyMatte(
          const in IncidentLight directLight,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
          reflectedLight.directDiffuse += dotNL * directLight.color * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectDiffuse_GhibliCanopyMatte(
          const in vec3 irradiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectSpecular_GhibliCanopyMatte(
          const in vec3 radiance,
          const in vec3 irradiance,
          const in vec3 clearcoatRadiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          reflectedLight.indirectDiffuse += material.diffuseContribution * ( irradiance * RECIPROCAL_PI * 0.94 + radiance * 0.03 );
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_GhibliCanopyMatte
        #undef RE_IndirectDiffuse
        #define RE_IndirectDiffuse RE_IndirectDiffuse_GhibliCanopyMatte
        #undef RE_IndirectSpecular
        #define RE_IndirectSpecular RE_IndirectSpecular_GhibliCanopyMatte
        `
      )
      .replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `
        PhysicalMaterial material;
        material.diffuseColor = diffuseColor.rgb;
        material.diffuseContribution = diffuseColor.rgb;
        material.metalness = 0.0;
        material.roughness = 0.88;
        material.specularColor = vec3( 0.04 );
        material.specularColorBlended = vec3( 0.04 );
        material.specularF90 = 1.0;
        material.dispersion = 0.0;
        material.dfg = vec2( 0.04, 0.0 );
        material.multiScatteringCompensation = vec3( 1.0 );
        `
      )
  }

  return mat
}

/**
 * Self-contained wind-swaying gouache material for bamboo culms (`Tre / Nứa`) & multi-hue banana stems/fruit.
 * Explicitly binds & declares `uTime`, `uWindDir`, `uWindStrength`, and `GHIBLI_WIND_GLSL` in vertex
 * shader and `GHIBLI_COMMON_GLSL` in fragment shader (zero chained `onBeforeCompile` hazards!).
 */
function createBambooCulmMaterial(
  sharedUniforms: GhibliShaderUniforms,
  options?: { vertexColors?: boolean; name?: string }
): THREE.MeshStandardMaterial {
  const useVertexColors = Boolean(options?.vertexColors)
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: useVertexColors,
    roughness: 0.79,
    metalness: 0.02,
    fog: false,
    name: options?.name ?? 'NaHangBambooCulmGouache',
  })

  mat.customProgramCacheKey = () =>
    `nahang_bamboo_culm_wind_v5_${useVertexColors ? 'vc' : 'plain'}`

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
      .replace(
        '#include <lights_physical_pars_fragment>',
        /* glsl */ `
        #include <lights_physical_pars_fragment>
        void RE_Direct_GhibliCulmMatte(
          const in IncidentLight directLight,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
          reflectedLight.directDiffuse += dotNL * directLight.color * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectDiffuse_GhibliCulmMatte(
          const in vec3 irradiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectSpecular_GhibliCulmMatte(
          const in vec3 radiance,
          const in vec3 irradiance,
          const in vec3 clearcoatRadiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          reflectedLight.indirectDiffuse += material.diffuseContribution * ( irradiance * RECIPROCAL_PI * 0.94 + radiance * 0.03 );
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_GhibliCulmMatte
        #undef RE_IndirectDiffuse
        #define RE_IndirectDiffuse RE_IndirectDiffuse_GhibliCulmMatte
        #undef RE_IndirectSpecular
        #define RE_IndirectSpecular RE_IndirectSpecular_GhibliCulmMatte
        `
      )
      .replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `
        PhysicalMaterial material;
        material.diffuseColor = diffuseColor.rgb;
        material.diffuseContribution = diffuseColor.rgb;
        material.metalness = 0.0;
        material.roughness = 0.84;
        material.specularColor = vec3( 0.04 );
        material.specularColorBlended = vec3( 0.04 );
        material.specularF90 = 1.0;
        material.dispersion = 0.0;
        material.dfg = vec2( 0.04, 0.0 );
        material.multiScatteringCompensation = vec3( 1.0 );
        `
      )
  }

  return mat
}

/**
 * *The Wind Rises* Ground-Normal-Transferred Velvety Grass & Fern Meadow Shader:
 *  - CRITICAL Ground-Normal Transfer: `normalize(mix(terrainNormal, vec3(0.0, 1.0, 0.0), 0.30))`
 *    overriding `DoubleSide` `faceDirection` flip + pure matte gouache Lambert BRDF (zero polygon sword facets!)
 *  - Smooth root-to-tip gouache gradient (`#356f30` cool viridian root -> `#448537` trough emerald ->
 *    `#5ea43d`/`#72b844` fresh spring green -> `#ace05e`/`#c6eb75` sunlit crest & rim sheen)
 *  - Steady prevailing downwind lean (`~28cm`) + traveling gust wave bow (`+46cm`) + `-dy` foreshortening
 *  - Reactive player/character grass & fern parting (`uInteractorPos`: `smoothstep(interactorRadius, 0.15, distXZ) * bladeHeightFactor`)!
 */
function createRibbonGrassMaterial(
  sharedUniforms: GhibliShaderUniforms,
  options?: { isFernShrub?: boolean }
): THREE.MeshStandardMaterial {
  const isFern = Boolean(options?.isFernShrub)
  const cfg = getWindRisesMeadowConfig()
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: isFern ? 0.83 : 0.86,
    metalness: 0.01,
    side: THREE.DoubleSide,
    fog: false,
    name: isFern ? 'NaHangMeadowFernShrubGouache' : 'NaHangRibbonGrassMeadowGouache',
  })

  mat.customProgramCacheKey = () =>
    `nahang_ribbon_grass_meadow_v6_wind_rises_${isFern ? 'fern' : 'grass'}`

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uColRootViridian = { value: new THREE.Color(cfg.palette.rootViridianHex) }
    shader.uniforms.uColTroughEmerald = { value: new THREE.Color(cfg.palette.troughEmeraldHex) }
    shader.uniforms.uColMidMeadow = {
      value: new THREE.Color(isFern ? '#529c42' : cfg.palette.midMeadowHex),
    }
    shader.uniforms.uColLushMeadow = {
      value: new THREE.Color(isFern ? '#6ab048' : cfg.palette.lushMeadowHex),
    }
    shader.uniforms.uColGustCrest = { value: new THREE.Color(cfg.palette.gustCrestSheenHex) }
    shader.uniforms.uColRimTip = { value: new THREE.Color(cfg.palette.rimTipHex) }
    shader.uniforms.uColCrestWhite = { value: new THREE.Color(cfg.wildflowers.crestWhiteHex) }
    shader.uniforms.uColSalmonRose = { value: new THREE.Color(cfg.wildflowers.salmonRoseHex) }
    shader.uniforms.uColCoralPeach = { value: new THREE.Color(cfg.wildflowers.coralPeachHex) }
    shader.uniforms.uColGrassSSS = {
      value: new THREE.Color(isFern ? '#a8de58' : cfg.palette.rimTipHex),
    }
    shader.uniforms.uDriftFreqXZ = {
      value: new THREE.Vector2(cfg.wildflowers.driftFreqXZ[0], cfg.wildflowers.driftFreqXZ[1]),
    }
    shader.uniforms.uSteadyLeanM = {
      value: isFern ? cfg.blade.steadyPrevailingLeanM * 0.55 : cfg.blade.steadyPrevailingLeanM,
    }
    shader.uniforms.uWindBendScale = {
      value: isFern ? cfg.blade.grassQuadraticBendM * 0.72 : cfg.blade.grassQuadraticBendM,
    }
    shader.uniforms.uForeshortenScale = { value: isFern ? 0.14 : 0.18 }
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
        uniform float uSteadyLeanM;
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
        // Local Up vector maps through slope-aligned instanceMatrix directly to terrainNormal!
        objectNormal = vec3(0.0, 1.0, 0.0);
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

          // Steady prevailing downwind lean (~28cm) + traveling gust wave bow (+46cm) — strictly 0.00m at h == 0!
          float prevailingGain = clamp(0.48 + 0.78 * uWindStrength, 0.25, 1.15);
          float steadyLean = uSteadyLeanM * prevailingGain;
          float arcReach = (steadyLean + gust * uWindBendScale) * bend;

          float flutterPhase = uTime * 5.6 + aBladeMeta.y * 23.0 + dot(worldBladeBefore.xz, vec2(0.47, -0.39));
          float flutterAmp = (0.012 + 0.048 * gust + 0.028 * gustCrest) * bend;
          float flutterAlong = sin(flutterPhase) * flutterAmp;
          float flutterAcross = cos(flutterPhase * 1.27 + 1.1) * flutterAmp * 0.62;

          float windDx = wDir.x * (arcReach + flutterAlong) + wPerp.x * flutterAcross;
          float windDz = wDir.y * (arcReach + flutterAlong) + wPerp.y * flutterAcross;
          float horizSq = windDx * windDx + windDz * windDz;
          float windDy = -(uForeshortenScale * bend * gust + 0.38 * horizSq);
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

          // Ground-Normal Shading Transfer: normalize(mix(terrainNormal, vec3(0.0, 1.0, 0.0), 0.30))
          vec3 terrainNormal = normalize(colY + vec3(0.0, 0.0001, 0.0));
          vGhibliWorldNormal = normalize(mix(terrainNormal, vec3(0.0, 1.0, 0.0), 0.30));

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
        uniform vec3 uColRootViridian;
        uniform vec3 uColTroughEmerald;
        uniform vec3 uColMidMeadow;
        uniform vec3 uColLushMeadow;
        uniform vec3 uColGustCrest;
        uniform vec3 uColRimTip;
        uniform vec3 uColCrestWhite;
        uniform vec3 uColSalmonRose;
        uniform vec3 uColCoralPeach;
        uniform vec3 uColGrassSSS;
        uniform vec2 uDriftFreqXZ;
        uniform float uIsFernShrub;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <lights_physical_pars_fragment>',
        /* glsl */ `
        #include <lights_physical_pars_fragment>
        void RE_Direct_GhibliGrassMatte(
          const in IncidentLight directLight,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
          reflectedLight.directDiffuse += dotNL * directLight.color * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectSpecular_GhibliGrassMatte(
          const in vec3 radiance,
          const in vec3 irradiance,
          const in vec3 clearcoatRadiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          reflectedLight.indirectDiffuse += material.diffuseContribution * ( irradiance * RECIPROCAL_PI * 0.94 + radiance * 0.03 );
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_GhibliGrassMatte
        #undef RE_IndirectSpecular
        #define RE_IndirectSpecular RE_IndirectSpecular_GhibliGrassMatte
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        // Prevent DoubleSide gl_FrontFacing from flipping back-facing blades into upside-down shadow!
        normal = normalize(mat3(viewMatrix) * normalize(vGhibliWorldNormal));
        nonPerturbedNormal = normal;
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float h = clamp(vBladeMeta.x, 0.0, 1.0);
          float bladeHeightFactor = h * (0.35 + 0.65 * h);
          float gustCrest = clamp(vGustCrest, 0.0, 1.0);

          // *The Wind Rises* velvety gouache gradient:
          // #356f30 cool viridian root -> #448537 trough -> #5ea43d/#72b844 spring green -> #ace05e/#c6eb75 sunlit crest!
          vec3 groundBase = diffuseColor.rgb;
          vec3 deepRoot = mix(groundBase, mix(uColRootViridian, uColTroughEmerald, smoothstep(0.0, 0.30, h)), 0.46 * (1.0 - 0.32 * gustCrest));
          vec3 springMid = mix(groundBase, mix(uColMidMeadow, uColLushMeadow, clamp(vBladeMeta.y * 0.85 + 0.12, 0.0, 1.0)), 0.64);
          vec3 sunlitTip = mix(uColLushMeadow, uColGustCrest, 0.56);

          vec3 bladeCol = mix(deepRoot, springMid, smoothstep(0.06, 0.58, h));
          bladeCol = mix(bladeCol, sunlitTip, smoothstep(0.54, 0.98, h) * 0.68);

          // Wind-combed FBM wildflower drift washes (#f8faf0 white crests + #f29b8e/#eb867a salmon-coral swaths)
          // Early-out skips both LUT fetches on ~95% of grass pixels outside blade tip/drift selection!
          if (uIsFernShrub < 0.5 && vBladeMeta.y >= 0.80 && h > 0.76) {
            vec2 wDirF = normalize(uWindDir + vec2(0.0001, 0.0));
            float alongW = dot(vWorldAnchorXZ, wDirF);
            float acrossW = vWorldAnchorXZ.x * (-wDirF.y) + vWorldAnchorXZ.y * wDirF.x;
            float crestSwath = ghibliFbm2D(vec2(alongW * (uDriftFreqXZ.x * 0.86) + 3.7, acrossW * (uDriftFreqXZ.y * 0.86) - 6.2));
            float salmonSwath = ghibliFbm2D(vec2(alongW * uDriftFreqXZ.x - 8.4, acrossW * uDriftFreqXZ.y + 4.9));
            float bladeSel = smoothstep(0.76, 0.99, h);

            float whiteMask = smoothstep(0.58, 0.74, crestSwath) * bladeSel;
            float salmonMask = smoothstep(0.57, 0.73, salmonSwath) * (1.0 - whiteMask * 0.75) * bladeSel;
            vec3 salmonCol = mix(uColSalmonRose, uColCoralPeach, clamp(vBladeMeta.y, 0.0, 1.0));

            bladeCol = mix(bladeCol, salmonCol, salmonMask * 0.72);
            bladeCol = mix(bladeCol, uColCrestWhite, whiteMask * 0.78);
          }

          // Kazuo Oga Wind-Crest Sheen (#ace05e -> #c6eb75 / vec3(0.86, 0.93, 0.54)) sweeping across hillsides!
          bladeCol = mix(
            bladeCol,
            vec3(0.86, 0.93, 0.54),
            gustCrest * bladeHeightFactor * 0.34 * uDayFactor
          );
          bladeCol = mix(
            bladeCol,
            uColRimTip,
            gustCrest * smoothstep(0.66, 1.0, h) * 0.28 * uDayFactor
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
            0.20,
            0.28
          );
          vec3 viewToCam = normalize(cameraPosition - vGhibliWorldPos);
          float backSun = pow(max(dot(viewToCam, -normalize(uSunDirection)), 0.0), 2.0);
          float grazRim = pow(1.0 - clamp(viewToCam.y, 0.0, 1.0), 2.2) * smoothstep(0.55, 1.0, h);
          outgoingLight += uColGrassSSS * (backSun * h * 0.28 + grazRim * 0.16) * uDayFactor;
          outgoingLight += uColRimTip * clamp(vGustCrest, 0.0, 1.0) * bladeHeightFactor * 0.12 * uDayFactor;
          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);
        }
        #include <opaque_fragment>
        `
      )
  }

  return mat
}

/**
 * *The Wind Rises* Lacy Gouache 3D Wildflower Drift Material:
 *  - Renders creamy-white crest blossoms (`#f8faf0`), salmon-rose (`#f29b8e`), coral-peach (`#eb867a`),
 *    and sunlit buttercups (`#f5cc54`) with ground-transferred normals & pure matte gouache BRDF!
 *  - Shares exact steady prevailing lean (`28cm`) + gust bow (`+46cm`) + character parting with grass!
 */
function createWildflowerTuftMaterial(
  sharedUniforms: GhibliShaderUniforms
): THREE.MeshStandardMaterial {
  const cfg = getWindRisesMeadowConfig()
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.01,
    side: THREE.DoubleSide,
    fog: false,
    name: 'NaHangGhibliWildflowerGouache',
  })

  mat.customProgramCacheKey = () => 'nahang_ghibli_wildflower_v3_wind_rises'

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uColStemBase = { value: new THREE.Color(cfg.palette.troughEmeraldHex) }
    shader.uniforms.uColStemTip = { value: new THREE.Color(cfg.palette.lushMeadowHex) }
    shader.uniforms.uColStamenGold = { value: new THREE.Color('#f4c64e') }
    shader.uniforms.uSteadyLeanM = { value: cfg.blade.steadyPrevailingLeanM }
    shader.uniforms.uWindBendScale = { value: cfg.blade.grassQuadraticBendM }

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
        uniform float uSteadyLeanM;
        uniform float uWindBendScale;
        ${GHIBLI_WIND_GLSL}
        `
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        objectNormal = vec3(0.0, 1.0, 0.0);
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

          float prevailingGain = clamp(0.48 + 0.78 * uWindStrength, 0.25, 1.15);
          float arcReach = (uSteadyLeanM * prevailingGain + gust * uWindBendScale) * bend;
          float flutterPhase = uTime * 5.6 + aFlowerMeta.y * 23.0 + dot(worldVertBefore.xz, vec2(0.47, -0.39));
          float flutterAmp = (0.012 + 0.048 * gust + 0.028 * gustCrest) * bend;
          float flutterAlong = sin(flutterPhase) * flutterAmp;
          float flutterAcross = cos(flutterPhase * 1.27 + 1.1) * flutterAmp * 0.62;

          float windDx = wDir.x * (arcReach + flutterAlong) + wPerp.x * flutterAcross;
          float windDz = wDir.y * (arcReach + flutterAlong) + wPerp.y * flutterAcross;
          float horizSq = windDx * windDx + windDz * windDz;
          float windDy = -(0.18 * bend * gust + 0.38 * horizSq);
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

          vec3 terrainNormal = normalize(colY + vec3(0.0, 0.0001, 0.0));
          vGhibliWorldNormal = normalize(mix(terrainNormal, vec3(0.0, 1.0, 0.0), 0.30));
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
        '#include <lights_physical_pars_fragment>',
        /* glsl */ `
        #include <lights_physical_pars_fragment>
        void RE_Direct_GhibliWildflowerMatte(
          const in IncidentLight directLight,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
          reflectedLight.directDiffuse += dotNL * directLight.color * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectSpecular_GhibliWildflowerMatte(
          const in vec3 radiance,
          const in vec3 irradiance,
          const in vec3 clearcoatRadiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          reflectedLight.indirectDiffuse += material.diffuseContribution * ( irradiance * RECIPROCAL_PI * 0.94 + radiance * 0.03 );
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_GhibliWildflowerMatte
        #undef RE_IndirectSpecular
        #define RE_IndirectSpecular RE_IndirectSpecular_GhibliWildflowerMatte
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        normal = normalize(mat3(viewMatrix) * normalize(vGhibliWorldNormal));
        nonPerturbedNormal = normal;
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float h = clamp(vFlowerMeta.x, 0.0, 1.0);
          float partKind = vFlowerMeta.z;
          vec3 stemCol = mix(uColStemBase, uColStemTip, smoothstep(0.0, 0.78, h));
          vec3 petalCol = diffuseColor.rgb;
          vec3 coreCol = mix(uColStamenGold, petalCol, 0.35);
          vec3 col = partKind < 0.25
            ? stemCol
            : (partKind < 0.75 ? coreCol : mix(coreCol, petalCol, 0.92));
          col = mix(col, vec3(0.97, 0.98, 0.90), clamp(vGustCrest, 0.0, 1.0) * h * 0.20 * uDayFactor);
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
            0.20,
            0.28
          );
          outgoingLight += diffuseColor.rgb * smoothstep(0.4, 1.0, vFlowerMeta.z) * 0.18 * uDayFactor;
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
      // Centered on actual `tay_homestead_west_4` ridge saddle so the forested NW slope behind
      // the spillway chute stays clothed in continuous natural forest canopy!
      id: 'nw_foothill_homestead_clearing',
      center: [-438 * sx, -268 * sz],
      innerRadiusM: 28 * scaleR,
      outerRadiusM: 52 * scaleR,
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
      const crownY = Math.min(it.y + 16.5, it.y + baseCrownY * it.scaleY)
      const crownRadiusM = Math.min(12.6, baseCrownRadiusM * it.scaleXZ)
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

/**
 * Extracts valid `>= 3`-vertex Three.js XZ polygons from a `nahang_fields_spec.json`-shaped payload,
 * optionally scaling coordinates if `(worldWidthM, worldDepthM)` differ from `(1440, 1120)`.
 */
export function extractPaddyPolygonsFromFieldsSpec(
  spec?: NaHangFieldsSpecLike | null,
  worldWidthM = 1440,
  worldDepthM = 1120
): PaddyPolygonXZ[] {
  if (!spec?.parcels || spec.parcels.length === 0) return []
  const sx = worldWidthM / 1440.0
  const sz = worldDepthM / 1120.0
  const isUnitScale = Math.abs(sx - 1.0) < 1e-6 && Math.abs(sz - 1.0) < 1e-6
  const out: PaddyPolygonXZ[] = []
  for (let i = 0; i < spec.parcels.length; i++) {
    const verts = spec.parcels[i]?.verticesXZ
    if (!verts || verts.length < 3) continue
    if (isUnitScale) {
      out.push(verts)
    } else {
      out.push(verts.map(([x, z]) => [x * sx, z * sz] as const))
    }
  }
  return out
}

/**
 * Even-odd 2D ray-casting point-in-polygon check in Three.js world XZ (`+X = East`, `+Z = South`).
 */
export function isPointInPolygonXZ(x: number, z: number, polygon: PaddyPolygonXZ): boolean {
  const n = polygon.length
  if (n < 3) return false
  let inside = false
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i][0]
    const zi = polygon[i][1]
    const xj = polygon[j][0]
    const zj = polygon[j][1]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/**
 * Exact minimum Euclidean distance in meters from `(x, z)` to the closed boundary segments of `polygon`.
 */
export function distanceToPolygonEdgeXZ(x: number, z: number, polygon: PaddyPolygonXZ): number {
  const n = polygon.length
  if (n === 0) return Infinity
  if (n === 1) return Math.hypot(x - polygon[0][0], z - polygon[0][1])
  let minDistSq = Infinity
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = polygon[j][0]
    const az = polygon[j][1]
    const bx = polygon[i][0]
    const bz = polygon[i][1]
    const dx = bx - ax
    const dz = bz - az
    const lenSq = dx * dx + dz * dz
    let dSq: number
    if (lenSq <= 1e-10) {
      const ex = x - ax
      const ez = z - az
      dSq = ex * ex + ez * ez
    } else {
      const t = Math.max(0.0, Math.min(1.0, ((x - ax) * dx + (z - az) * dz) / lenSq))
      const ex = x - (ax + dx * t)
      const ez = z - (az + dz * t)
      dSq = ex * ex + ez * ez
    }
    if (dSq < minDistSq) minDistSq = dSq
  }
  return Math.sqrt(minDistSq)
}

/**
 * Pure zero-GC static signed-distance & `bờ ruộng` bund-perimeter evaluator across a list of paddy polygons:
 *  - `isPaddyInterior`: `signedInsideM > 0.35` (flooded mirror water interior — clear all trees & tall grass)
 *  - `isBundPerimeter`: `signedInsideM <= 0.35 && distToPolygonEdgeM <= 0.65` (`bờ ruộng` bund rim)
 */
export function evaluatePaddyPolygonSignedDistance(
  x: number,
  z: number,
  paddyPolygons: ReadonlyArray<PaddyPolygonXZ>,
  out?: PaddySignedDistanceHit
): PaddySignedDistanceHit {
  const dst: PaddySignedDistanceHit = out ?? {
    signedInsideM: -Infinity,
    distToPolygonEdgeM: Infinity,
    isPaddyInterior: false,
    isBundPerimeter: false,
  }
  if (!paddyPolygons || paddyPolygons.length === 0) {
    dst.signedInsideM = -Infinity
    dst.distToPolygonEdgeM = Infinity
    dst.isPaddyInterior = false
    dst.isBundPerimeter = false
    return dst
  }

  let maxSignedInside = -Infinity
  let minEdgeDist = Infinity
  for (let p = 0; p < paddyPolygons.length; p++) {
    const poly = paddyPolygons[p]
    if (poly.length < 3) continue
    const edgeDist = distanceToPolygonEdgeXZ(x, z, poly)
    if (edgeDist < minEdgeDist) minEdgeDist = edgeDist
    const inside = isPointInPolygonXZ(x, z, poly)
    const signed = inside ? edgeDist : -edgeDist
    if (signed > maxSignedInside) maxSignedInside = signed
  }

  dst.signedInsideM = maxSignedInside
  dst.distToPolygonEdgeM = minEdgeDist
  dst.isPaddyInterior = maxSignedInside > 0.35
  dst.isBundPerimeter = maxSignedInside <= 0.35 && minEdgeDist <= 0.65
  return dst
}

interface PrecomputedPaddyParcel {
  vx: Float64Array
  vz: Float64Array
  count: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  maxGroundY: number
}

interface PrecomputedPaddyFieldSet {
  parcels: PrecomputedPaddyParcel[]
  globalMinX: number
  globalMaxX: number
  globalMinZ: number
  globalMaxZ: number
}

function buildPrecomputedPaddyFieldSet(
  terrain: NaHangTerrainAccess,
  rawPolygons: ReadonlyArray<PaddyPolygonXZ>
): PrecomputedPaddyFieldSet {
  const parcels: PrecomputedPaddyParcel[] = []
  let globalMinX = Infinity
  let globalMaxX = -Infinity
  let globalMinZ = Infinity
  let globalMaxZ = -Infinity

  for (let p = 0; p < rawPolygons.length; p++) {
    const poly = rawPolygons[p]
    if (!poly || poly.length < 3) continue
    let effectiveLen = poly.length
    if (
      effectiveLen > 3 &&
      Math.hypot(
        poly[effectiveLen - 1][0] - poly[0][0],
        poly[effectiveLen - 1][1] - poly[0][1]
      ) < 1e-4
    ) {
      effectiveLen--
    }
    if (effectiveLen < 3) continue

    const vx = new Float64Array(effectiveLen)
    const vz = new Float64Array(effectiveLen)
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    let maxGroundY = -Infinity
    let sumX = 0
    let sumZ = 0

    for (let i = 0; i < effectiveLen; i++) {
      const px = poly[i][0]
      const pz = poly[i][1]
      vx[i] = px
      vz[i] = pz
      sumX += px
      sumZ += pz
      if (px < minX) minX = px
      if (px > maxX) maxX = px
      if (pz < minZ) minZ = pz
      if (pz > maxZ) maxZ = pz
      const gh = terrain.getTerrainHeight(px, pz)
      if (gh > maxGroundY) maxGroundY = gh
    }
    const cgh = terrain.getTerrainHeight(sumX / effectiveLen, sumZ / effectiveLen)
    if (cgh > maxGroundY) maxGroundY = cgh

    parcels.push({ vx, vz, count: effectiveLen, minX, maxX, minZ, maxZ, maxGroundY })
    if (minX < globalMinX) globalMinX = minX
    if (maxX > globalMaxX) globalMaxX = maxX
    if (minZ < globalMinZ) globalMinZ = minZ
    if (maxZ > globalMaxZ) globalMaxZ = maxZ
  }

  return { parcels, globalMinX, globalMaxX, globalMinZ, globalMaxZ }
}

/**
 * Zero-allocation AABB-culled signed inward distance (`+` inside parcel, `-` outside parcel)
 * across all precomputed paddy parcels within `queryPadM` of `(x, z)`.
 */
function samplePrecomputedPaddySignedInside(
  fieldSet: PrecomputedPaddyFieldSet,
  x: number,
  z: number,
  queryPadM: number
): number {
  const parcels = fieldSet.parcels
  if (parcels.length === 0) return -Infinity
  if (
    x < fieldSet.globalMinX - queryPadM ||
    x > fieldSet.globalMaxX + queryPadM ||
    z < fieldSet.globalMinZ - queryPadM ||
    z > fieldSet.globalMaxZ + queryPadM
  ) {
    return -Infinity
  }

  let bestSigned = -Infinity
  for (let p = 0; p < parcels.length; p++) {
    const pc = parcels[p]
    if (
      x < pc.minX - queryPadM ||
      x > pc.maxX + queryPadM ||
      z < pc.minZ - queryPadM ||
      z > pc.maxZ + queryPadM
    ) {
      continue
    }

    const n = pc.count
    const vx = pc.vx
    const vz = pc.vz
    let inside = false
    let minDistSq = Infinity

    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = vx[j]
      const az = vz[j]
      const bx = vx[i]
      const bz = vz[i]
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) {
        inside = !inside
      }
      const dx = bx - ax
      const dz = bz - az
      const lenSq = dx * dx + dz * dz
      let dSq: number
      if (lenSq <= 1e-10) {
        const ex = x - ax
        const ez = z - az
        dSq = ex * ex + ez * ez
      } else {
        const t = Math.max(0.0, Math.min(1.0, ((x - ax) * dx + (z - az) * dz) / lenSq))
        const ex = x - (ax + dx * t)
        const ez = z - (az + dz * t)
        dSq = ex * ex + ez * ez
      }
      if (dSq < minDistSq) minDistSq = dSq
    }

    const edgeDist = Math.sqrt(minDistSq)
    const signed = inside ? edgeDist : -edgeDist
    if (signed > bestSigned) bestSigned = signed
  }

  return bestSigned
}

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
  nx?: number
  ny?: number
  nz?: number
  scaleXZ: number
  scaleY: number
  r: number
  g: number
  b: number
}

const _tmpSlopeNorm = new THREE.Vector3()
const _tmpQuatYaw = new THREE.Quaternion()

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
    if (it.ny !== undefined) {
      _tmpSlopeNorm.set(it.nx ?? 0, it.ny, it.nz ?? 0).normalize()
      _tmpQuat.setFromUnitVectors(UP, _tmpSlopeNorm)
      _tmpQuatYaw.setFromAxisAngle(UP, it.yaw)
      _tmpQuat.multiply(_tmpQuatYaw)
    } else {
      _tmpEuler.set(it.tiltX, it.yaw, it.tiltZ)
      _tmpQuat.setFromEuler(_tmpEuler)
    }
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

const FOLIAGE_CHUNK_SIZE_M = 200
const BANANA_CHUNK_SIZE_M = 80
type FoliageChunkKind = 'canopy' | 'trunk' | 'banana_canopy' | 'banana_trunk'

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
  centerX: number
  centerY: number
  centerZ: number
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
  lod1Geom?: THREE.BufferGeometry,
  chunkSizeM = FOLIAGE_CHUNK_SIZE_M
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
      centerX: 0,
      centerY: 0,
      centerZ: 0,
    })
    return fallback
  }

  const buckets = new Map<number, { cx: number; cz: number; list: InstanceTransformColor[] }>()
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const cx = Math.floor(it.x / chunkSizeM)
    const cz = Math.floor(it.z / chunkSizeM)
    const key = (cx + 4096) * 8192 + (cz + 4096)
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
    const minX = bb ? bb.min.x : bucket.cx * chunkSizeM
    const maxX = bb ? bb.max.x : (bucket.cx + 1) * chunkSizeM
    const minY = bb ? bb.min.y : 0
    const maxY = bb ? bb.max.y : 200
    const minZ = bb ? bb.min.z : bucket.cz * chunkSizeM
    const maxZ = bb ? bb.max.z : (bucket.cz + 1) * chunkSizeM
    chunkRecords.push({
      mesh,
      kind,
      baseCastShadow: castShadow,
      lod0Geom: geom,
      lod1Geom,
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      centerX: (minX + maxX) * 0.5,
      centerY: (minY + maxY) * 0.5,
      centerZ: (minZ + maxZ) * 0.5,
    })
  })

  return primaryMesh!
}

const MEADOW_CHUNK_SIZE_M = 48
type MeadowChunkKind = 'grass' | 'wildflower' | 'fern'

interface MeadowChunkRecord {
  mesh: THREE.InstancedMesh
  kind: MeadowChunkKind
  baseCount: number
  lod0Geom: THREE.BufferGeometry
  lod1Geom?: THREE.BufferGeometry
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
  centerX: number
  centerY: number
  centerZ: number
}

function buildMeadowChunkedLayer(
  lod0Geom: THREE.BufferGeometry,
  mat: THREE.Material,
  items: ReadonlyArray<InstanceTransformColor>,
  baseName: string,
  kind: MeadowChunkKind,
  group: THREE.Group,
  meadowChunkRecords: MeadowChunkRecord[],
  lod1Geom?: THREE.BufferGeometry,
  initialVisible = false
): void {
  if (items.length === 0) return

  const buckets = new Map<number, { cx: number; cz: number; list: InstanceTransformColor[] }>()
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const cx = Math.floor(it.x / MEADOW_CHUNK_SIZE_M)
    const cz = Math.floor(it.z / MEADOW_CHUNK_SIZE_M)
    const key = (cx + 4096) * 8192 + (cz + 4096)
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = { cx, cz, list: [] }
      buckets.set(key, bucket)
    }
    bucket.list.push(it)
  }

  buckets.forEach((bucket) => {
    const permutedBucket = permuteForUniformTierScaling(bucket.list)
    const chunkName = `${baseName}_c${bucket.cx}_${bucket.cz}`
    const mesh = populateInstancedMesh(lod0Geom, mat, permutedBucket, chunkName, false)
    // Stay hidden until cameraPos arrives unless running in chunkedMeadowsOnly mode
    mesh.visible = initialVisible
    group.add(mesh)

    const bb = mesh.boundingBox
    const minX = bb ? bb.min.x : bucket.cx * MEADOW_CHUNK_SIZE_M
    const maxX = bb ? bb.max.x : (bucket.cx + 1) * MEADOW_CHUNK_SIZE_M
    const minY = bb ? bb.min.y : 0
    const maxY = bb ? bb.max.y : 200
    const minZ = bb ? bb.min.z : bucket.cz * MEADOW_CHUNK_SIZE_M
    const maxZ = bb ? bb.max.z : (bucket.cz + 1) * MEADOW_CHUNK_SIZE_M
    meadowChunkRecords.push({
      mesh,
      kind,
      baseCount: permutedBucket.length,
      lod0Geom,
      lod1Geom,
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      centerX: (minX + maxX) * 0.5,
      centerY: (minY + maxY) * 0.5,
      centerZ: (minZ + maxZ) * 0.5,
    })
  })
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
  const resolvedPaddyPolygons =
    options.paddyPolygons ??
    extractPaddyPolygonsFromFieldsSpec(options.fieldsSpec, terrain.worldWidthM, terrain.worldDepthM)
  const paddyFieldSet = buildPrecomputedPaddyFieldSet(terrain, resolvedPaddyPolygons)
  const hasPaddyPolygons = paddyFieldSet.parcels.length > 0

  const clearings =
    options.meadowClearings ?? buildDefaultMeadowClearings(terrain.worldWidthM, terrain.worldDepthM)
  const meadowScatterZones = buildExpandedMeadowScatterZones(
    terrain.worldWidthM,
    terrain.worldDepthM,
    clearings
  )
  const windRisesCfg = getWindRisesMeadowConfig()
  const defaultMaxGrassTufts = Math.max(
    windRisesCfg.blade.highMaxGrassTufts,
    GHIBLI_BREEZE_AND_KOMOREBI_SPEC.meadowScatter.highMaxGrassTufts
  )
  const maxGrassTufts = options.maxGrassTufts ?? defaultMaxGrassTufts

  // Upgraded multi-hue Kazuo Oga Northern Vietnam botanical palette in linear space
  const colLimeGold = new THREE.Color('#a9d44e')
  const colSpringCanopy = new THREE.Color('#6db846')
  const colLushEmerald = new THREE.Color('#3b8f48')
  const colCoolViridian = new THREE.Color('#247551')
  const colDeepCanopyViridian = new THREE.Color('#1d5e43')
  const colSauSauAmber = new THREE.Color('#e8b442')
  const colSauSauCopper = new THREE.Color('#db8d3a')
  const colBambooJade = new THREE.Color('#54bd64')
  const colAgedBamboo = new THREE.Color('#b5b864')
  const colBananaEmerald = new THREE.Color('#5ec74c')
  const colBananaChartreuse = new THREE.Color('#a8df4e')
  const colHoaBan = new THREE.Color('#f59ec0')
  const colHoaBanIvory = new THREE.Color('#ffe8f1')
  const colMuongGold = new THREE.Color('#f5cf4e')
  const colWarmTimber = new THREE.Color('#7a5b47')
  const colDarkTimber = new THREE.Color('#4d3c34')

  // *The Wind Rises* Sweeping FBM Wildflower Drift Pigments
  const colWildflowerCrestWhite = new THREE.Color(windRisesCfg.wildflowers.crestWhiteHex)
  const colWildflowerSalmonRose = new THREE.Color(windRisesCfg.wildflowers.salmonRoseHex)
  const colWildflowerCoralPeach = new THREE.Color(windRisesCfg.wildflowers.coralPeachHex)
  const colWildflowerButtercup = new THREE.Color(windRisesCfg.wildflowers.buttercupHex)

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

  const pushBananaClump = (
    x: number,
    y: number,
    z: number,
    yaw: number,
    tiltX: number,
    tiltZ: number,
    h1: number,
    h2: number
  ): void => {
    const sc = 0.92 + h1 * 0.48
    _tmpColor.copy(colBananaEmerald).lerp(colBananaChartreuse, 0.22 + h2 * 0.42)
    bananaFrondList.push({
      x,
      y,
      z,
      yaw,
      tiltX,
      tiltZ,
      scaleXZ: sc,
      scaleY: sc * (0.94 + h2 * 0.14),
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
    // Neutral warm-white tint preserves stemGeometry's multi-hue vertex colors (pseudostems + golden bananas + crimson bell)
    const stemTint = 0.94 + h1 * 0.12
    bananaStemList.push({
      x,
      y,
      z,
      yaw,
      tiltX,
      tiltZ,
      scaleXZ: sc,
      scaleY: sc * (0.94 + h2 * 0.14),
      r: stemTint,
      g: stemTint,
      b: stemTint * 0.98,
    })
  }

  const pushBambooClump = (
    x: number,
    y: number,
    z: number,
    yaw: number,
    tiltX: number,
    tiltZ: number,
    h1: number,
    h2: number
  ): void => {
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
  }

  const halfW = terrain.worldWidthM * 0.5 - 14.0
  const halfD = terrain.worldDepthM * 0.5 - 14.0
  const spanX = halfW * 2.0
  const spanZ = halfD * 2.0

  // 1. Halton (2, 3) Quasi-Random Multi-Tier Vietnamese Tropical Forest, Bamboo & Banana Grove Placement
  //    Uses spatial minimum-spacing Poisson filtering + ~1.75x-1.95x wider billowing multi-lobe canopies
  //    so ~45% fewer broadleaf GPU instances weave into a denser, continuous *Totoro*/*Mononoke* forest
  //    blanket while keeping roads, village courtyards, stilt houses, ponds, and flooded paddies cleanly clear!
  const treeCandidates = 22000
  const maxBroadleafTrees = 1020
  const maxFloweringTrees = 95
  const maxBambooClumps = 480
  const targetBananaClumps = 1450
  const maxTotalTrees = maxBroadleafTrees + maxFloweringTrees + maxBambooClumps + targetBananaClumps
  let totalTreesPlaced = 0

  // O(1) spatial hash grid enforcing organic minimum spacing between canopy trees (fewer overlapping trunks,
  // fuller continuous overlapping canopy blanket, ~45% fewer GPU draw/shadow instances!)
  const canopyGridCellM = 14.0
  const canopyGrid = new Map<number, number[]>()
  const canopyPtsX: number[] = []
  const canopyPtsZ: number[] = []
  const canopyPtsR: number[] = []

  const isTooCloseToCanopyTree = (x: number, z: number, reqSpacingM: number): boolean => {
    const cx = Math.floor(x / canopyGridCellM)
    const cz = Math.floor(z / canopyGridCellM)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = (cx + dx + 2048) * 4096 + (cz + dz + 2048)
        const bucket = canopyGrid.get(key)
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) {
          const pIdx = bucket[i]
          const dX = x - canopyPtsX[pIdx]
          const dZ = z - canopyPtsZ[pIdx]
          const minD = Math.max(reqSpacingM, canopyPtsR[pIdx])
          if (dX * dX + dZ * dZ < minD * minD) return true
        }
      }
    }
    return false
  }

  const recordCanopyTree = (x: number, z: number, spacingM: number): void => {
    const pIdx = canopyPtsX.length
    canopyPtsX.push(x)
    canopyPtsZ.push(z)
    canopyPtsR.push(spacingM)
    const cx = Math.floor(x / canopyGridCellM)
    const cz = Math.floor(z / canopyGridCellM)
    const key = (cx + 2048) * 4096 + (cz + 2048)
    let bucket = canopyGrid.get(key)
    if (!bucket) {
      bucket = []
      canopyGrid.set(key, bucket)
    }
    bucket.push(pIdx)
  }

  for (let idx = 1; idx <= treeCandidates && totalTreesPlaced < maxTotalTrees; idx++) {
    const x = -halfW + halton(idx, 2) * spanX
    const z = -halfD + halton(idx, 3) * spanZ

    // Strict >= 10.0m road clearance & 100% 8-directional water + structure/pylon/courtyard clearance!
    const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (roadDist < 10.0) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 4.8, 10.2, courtyards)) continue

    // Keep flooded *Nà* paddy interiors & narrow bờ ruộng bunds (+3.25m outer root/frond buffer) 100% tree-free!
    const paddySigned = hasPaddyPolygons
      ? samplePrecomputedPaddySignedInside(paddyFieldSet, x, z, 15.0)
      : -Infinity
    if (paddySigned > -3.25) continue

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
    if (biome.ndvi < 0.36 || (biome.ndvi < 0.42 && biome.forest < 0.36)) continue

    const { clearingOpenness, marginBand } = evaluateClearingFactor(x, z, clearings)
    if (clearingOpenness > 0.62) continue

    const h1 = hash11(idx * 1.73 + 13.1)
    const h2 = hash11(idx * 3.19 + 47.7)
    const hTrop = hash11(idx * 4.63 + 29.5)

    // Ecological grove clustering: blankets real forested ridges & eastern reservoir island in lush continuous canopy
    const groveMacro = sampleCpuGouacheFbm(x * 0.011 + 2.5, z * 0.011 - 6.2)
    const bananaGroveFbm = sampleCpuGouacheFbm(x * 0.028 - 4.3, z * 0.028 + 7.1)
    const forestAffinity =
      biome.forest * 0.68 +
      Math.max(0.0, (biome.ndvi - 0.36) * 0.85) +
      groveMacro * 0.42 -
      clearingOpenness * 0.85

    const nearTailraceBank = y < terrain.tailraceWaterY + 16.5
    const nearReservoirBank =
      y >= terrain.reservoirWaterY + 0.8 && y < terrain.reservoirWaterY + 11.0
    const inLowerMoistValley = y < 82.0
    const nearRoadEmbankment = roadDist <= 28.0 && y < terrain.reservoirWaterY - 2.0
    const nearPaddyOuterMargin = paddySigned >= -14.5 && paddySigned <= -3.25

    const yaw = h1 * Math.PI * 2.0
    const tiltX = (h2 - 0.5) * 0.08
    const tiltZ = (h1 - 0.5) * 0.08

    // (c) Graceful Feathered Bamboo Clumps (`Tre / Bương / Nứa`) along riverbanks, stream gorges, island coves & grove margins
    if (
      (nearTailraceBank || nearReservoirBank || marginBand > 0.38 || nearPaddyOuterMargin) &&
      h1 > 0.56 &&
      slope < 0.48 &&
      bambooLeafList.length < maxBambooClumps
    ) {
      pushBambooClump(x, y, z, yaw, tiltX, tiltZ, h1, h2)
      totalTreesPlaced++
      continue
    }

    // (d) Clumping Vietnamese Banana Groves (`Bụi Chuối`) — strictly sheltered riverbanks, paddy edges,
    //     or forested grove margins (never lonely isolated palms on bare open hillsides!)
    const shelteredBananaNiche =
      nearTailraceBank ||
      nearPaddyOuterMargin ||
      (marginBand > 0.34 && biome.forest > 0.24) ||
      (nearRoadEmbankment && biome.forest > 0.26) ||
      (inLowerMoistValley && bananaGroveFbm > 0.56 && biome.forest > 0.28)
    if (
      shelteredBananaNiche &&
      clearingOpenness < 0.42 &&
      hTrop > 0.44 &&
      slope < 0.38 &&
      bananaFrondList.length < targetBananaClumps
    ) {
      pushBananaClump(x, y, z, yaw, tiltX, tiltZ, h1, h2)
      totalTreesPlaced++
      continue
    }

    // (b) Flowering *Hoa Ban* (`#f59ec0`) & *Muồng Hoàng Yến* (`#f5cf4e`) accent trees along forest margins & viewpoints
    if (
      (marginBand > 0.32 || (forestAffinity > 0.45 && h2 > 0.86)) &&
      h1 > 0.54 &&
      slope < 0.46 &&
      roadDist >= 12.2 &&
      floweringList.length < maxFloweringTrees &&
      !isTooCloseToCanopyTree(x, z, 12.6) &&
      isClearOfWaterAndStructures(terrain, x, z, 5.0, 12.0, courtyards)
    ) {
      const edgeTaper = Math.min(1.0, Math.max(0.8, (roadDist - 10.5) / 10.0))
      const sc = (1.15 + h2 * 0.58) * edgeTaper // ~12m-19m wide blossom crown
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
        scaleY: sc * (0.94 + h1 * 0.14),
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
        scaleY: sc * (0.94 + h1 * 0.14),
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      })
      recordCanopyTree(x, z, 12.6)
      totalTreesPlaced++
      continue
    }

    // (a) Dense Interlocking Tropical Broadleaf Groves (`Chò chỉ / Nghiến`) — fewer, grander overlapping canopies!
    const currentBroadleafCount = broadleafAList.length + broadleafBList.length
    if (
      currentBroadleafCount < maxBroadleafTrees &&
      forestAffinity > 0.42 &&
      h1 < Math.min(0.95, (forestAffinity - 0.30) * 1.48)
    ) {
      const inTropicalBananaZone =
        inLowerMoistValley || nearReservoirBank || marginBand > 0.16 || roadDist <= 30.0
      if (inTropicalBananaZone && slope < 0.48 && bananaFrondList.length < targetBananaClumps) {
        const replaceBias =
          (inLowerMoistValley ? 0.36 : 0.24) +
          (nearRoadEmbankment ? 0.14 : 0.0) +
          (marginBand > 0.18 ? 0.12 : 0.0) +
          (bananaGroveFbm > 0.44 ? 0.12 : 0.0)
        if (hTrop < Math.min(0.56, replaceBias)) {
          if (hTrop < 0.08 && bambooLeafList.length < maxBambooClumps) {
            pushBambooClump(x, y, z, yaw, tiltX, tiltZ, h1, h2)
          } else {
            pushBananaClump(x, y, z, yaw, tiltX, tiltZ, h1, h2)
          }
          totalTreesPlaced++
          continue
        }
      }

      // Keep oversized billowing canopies cleanly off roads, courtyards, stilt houses, ponds & hero landmarks
      if (roadDist < 13.8) continue
      const reqSpacingM = marginBand > 0.22 ? 12.2 : 13.4
      if (isTooCloseToCanopyTree(x, z, reqSpacingM)) continue
      if (!isClearOfWaterAndStructures(terrain, x, z, 5.2, 13.4, courtyards)) continue

      // Taper crown radius gently near road/clearing margins so grand canopies frame villages without swallowing them
      const roadEdgeFactor = Math.min(1.0, Math.max(0.76, (roadDist - 12.0) / 12.0))
      const clearingEdgeFactor = 1.0 - Math.max(0.0, clearingOpenness - 0.22) * 0.42
      const edgeTaper = Math.min(roadEdgeFactor, clearingEdgeFactor)

      // Grand 1.24x..2.22x scale on 1.44x expanded crown geometry (~1.75x-1.95x wider overall -> 21m..38m crowns!)
      const rawScaleXZ = 1.24 + Math.min(0.98, (forestAffinity - 0.42) * 0.86 + h2 * 0.56)
      const scaleXZ = rawScaleXZ * edgeTaper
      // Organic undulating forest canopy height variation (broad umbrella silhouette, zero spiky lollipops)
      const scaleY = (1.06 + Math.min(0.64, (forestAffinity - 0.42) * 0.48 + h1 * 0.36)) * (0.88 + 0.12 * edgeTaper)
      const tallVariant = h2 + slope * 0.3 > 0.58

      // Rich Studio Ghibli *Totoro*/*Mononoke* emerald & viridian forest tapestry with sunlit crests
      const sauSauRoll = hash11(idx * 5.47 + 91.3)
      if (sauSauRoll > 0.93 && (marginBand > 0.18 || y - terrain.tailraceWaterY > 18.0)) {
        _tmpColor.copy(colSauSauAmber).lerp(colSauSauCopper, h2 * 0.55)
      } else if (h1 > 0.76) {
        _tmpColor.copy(colSpringCanopy).lerp(colLimeGold, 0.25 + h2 * 0.45)
      } else if (h1 > 0.40) {
        _tmpColor.copy(colLushEmerald).lerp(colSpringCanopy, 0.22 + h2 * 0.46)
      } else if (h1 > 0.16) {
        _tmpColor.copy(colLushEmerald).lerp(colCoolViridian, 0.38 + (1.0 - h2) * 0.44)
      } else {
        _tmpColor.copy(colCoolViridian).lerp(colDeepCanopyViridian, 0.35 + (1.0 - h2) * 0.45)
      }

      _tmpColor2.copy(colWarmTimber).lerp(colDarkTimber, h2 * 0.55)

      const entry: InstanceTransformColor = {
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ,
        scaleY,
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      }
      const trunkEntry: InstanceTransformColor = {
        ...entry,
        scaleXZ: scaleXZ * 0.88,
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
      recordCanopyTree(x, z, reqSpacingM)
      totalTreesPlaced++
    }
  }

  // Pass T-VN: Clustered Vietnamese Homestead, Roadside-Embankment, Stream-Bank & Paddy-Corner Banana Groves
  //            Ensures rich ~1,450 multi-stem banana clumps (`vườn chuối quanh bản & bờ suối`) on full valley maps!
  if (terrain.worldWidthM >= 750 && bananaFrondList.length < targetBananaClumps) {
    const bananaTopUpCandidates = 38000
    for (
      let bIdx = 1;
      bIdx <= bananaTopUpCandidates && bananaFrondList.length < targetBananaClumps;
      bIdx++
    ) {
      const seedIdx = treeCandidates + bIdx
      const x = -halfW + halton(seedIdx, 2) * spanX
      const z = -halfD + halton(seedIdx, 3) * spanZ

      const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
      if (roadDist < 8.2) continue
      if (!isClearOfWaterAndStructures(terrain, x, z, 4.8, 10.2, courtyards)) continue

      const paddySigned = hasPaddyPolygons
        ? samplePrecomputedPaddySignedInside(paddyFieldSet, x, z, 15.0)
        : -Infinity
      if (paddySigned > -3.25) continue

      const y = terrain.getTerrainHeight(x, z)
      const nearCoveShore =
        y >= terrain.reservoirWaterY + 0.8 && y <= terrain.reservoirWaterY + 12.5
      if (y < terrain.tailraceWaterY + 1.2 || (y > 82.0 && !nearCoveShore)) continue
      if (roadDist < 14.5 && y >= terrain.reservoirWaterY + 2.5) continue

      const n = terrain.getTerrainNormal(x, z, _tmpNormal)
      const slope = 1.0 - Math.max(0.0, Math.min(1.0, n.y))
      if (slope > 0.46) continue

      const biome = terrain.getBiomeSample(x, z)
      if (biome.built > 0.16 || biome.rock > 0.48 || biome.ndvi < 0.28) continue

      const { clearingOpenness, marginBand } = evaluateClearingFactor(x, z, clearings)
      // Keep banana groves clustered in sheltered moist niches & forest edges — never lonely on bare open hillsides!
      if (clearingOpenness > 0.48 || slope > 0.38) continue

      const grovePatch = sampleCpuGouacheFbm(x * 0.032 - 6.1, z * 0.032 + 4.8)
      const nearStreamOrRiver = y < terrain.tailraceWaterY + 18.0 || nearCoveShore
      const nearLaneEmbankment = roadDist <= 26.0 && biome.forest > 0.24
      const nearPaddyCorner = paddySigned >= -15.0 && paddySigned <= -3.25
      const nearVillageEdge = marginBand > 0.24 && biome.forest > 0.22
      if (!nearStreamOrRiver && !nearPaddyCorner && biome.forest < 0.26) continue

      const habitatScore =
        grovePatch * 0.58 +
        (nearStreamOrRiver ? 0.34 : 0.0) +
        (nearLaneEmbankment ? 0.26 : 0.0) +
        (nearPaddyCorner ? 0.44 : 0.0) +
        (nearVillageEdge ? 0.32 : 0.0)
      const h1 = hash11(seedIdx * 2.13 + 7.9)
      const h2 = hash11(seedIdx * 3.87 + 31.4)
      if (habitatScore < 0.42 || h1 > Math.min(0.95, (habitatScore - 0.26) * 1.65)) continue

      const yaw = h1 * Math.PI * 2.0
      const tiltX = (h2 - 0.5) * 0.08
      const tiltZ = (h1 - 0.5) * 0.08
      pushBananaClump(x, y, z, yaw, tiltX, tiltZ, h1, h2)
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

  // 2. *The Wind Rises* 52,000-Tuft Velvety Sea of Grass & Sweeping FBM Wildflower Drifts
  //    Strictly 100% clear of roadbeds (>= 4.45m), water, structures, paved courtyards, and flooded *Nà* paddies!
  const rawGrassList: InstanceTransformColor[] = []
  const rawWildflowerList: InstanceTransformColor[] = []
  const maxWildflowerTufts = Math.max(24, Math.round(maxGrassTufts * 0.19))

  const wDefX = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.defaultDirXZ[0]
  const wDefZ = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField.defaultDirXZ[1]
  const wDefLen = Math.hypot(wDefX, wDefZ) || 1.0
  const windUx = wDefX / wDefLen
  const windUz = wDefZ / wDefLen
  const driftFreqX = windRisesCfg.wildflowers.driftFreqXZ[0]
  const driftFreqZ = windRisesCfg.wildflowers.driftFreqXZ[1]
  const whiteTipHeightScale = windRisesCfg.wildflowers.whiteTipHeightScale

  const pushBundPerimeterWildflower = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    seedVal: number
  ): void => {
    if (rawWildflowerList.length >= maxWildflowerTufts) return
    const wfRoll = hash11(seedVal * 5.71 + 23.4)
    const clusterFbm = sampleCpuGouacheFbm(x * 0.22 + 4.3, z * 0.22 - 7.1)
    // Yellow buttercup (#f5cc54) & ivory daisy (#f8faf0) specks right along bờ ruộng bunds (Ref 4 Totoro!)
    const isIvoryDaisy = clusterFbm + (wfRoll - 0.5) * 0.35 > 0.54
    const wfBundScale = 0.48 + hash11(seedVal * 3.91 + 12.7) * 0.14
    if (isIvoryDaisy) {
      _tmpColor2.copy(colWildflowerCrestWhite)
      rawWildflowerList.push({
        x,
        y,
        z,
        yaw: wfRoll * Math.PI * 8.0,
        tiltX: nz * 0.22,
        tiltZ: -nx * 0.22,
        nx,
        ny,
        nz,
        scaleXZ: wfBundScale * 1.18,
        scaleY: wfBundScale * whiteTipHeightScale,
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      })
    } else {
      _tmpColor2.copy(colWildflowerButtercup)
      rawWildflowerList.push({
        x,
        y,
        z,
        yaw: wfRoll * Math.PI * 8.0,
        tiltX: nz * 0.22,
        tiltZ: -nx * 0.22,
        nx,
        ny,
        nz,
        scaleXZ: wfBundScale * 1.14,
        scaleY: wfBundScale * 0.58,
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      })
    }
  }

  const pushWildflowerIfEligible = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    seedVal: number,
    onBundRim = false
  ): void => {
    if (rawWildflowerList.length >= maxWildflowerTufts) return
    if (onBundRim) {
      if (hash11(seedVal * 7.13 + 3.7) < 0.52) {
        pushBundPerimeterWildflower(x, y, z, nx, ny, nz, seedVal)
      }
      return
    }

    // Project into wind-combed hillside coordinates so flowers form sweeping painted ribbons!
    const alongW = x * windUx + z * windUz
    const acrossW = -x * windUz + z * windUx
    const crestElevBoost = Math.min(0.08, Math.max(0.0, (y - terrain.tailraceWaterY - 8.0) * 0.0022))
    const crestSwath =
      sampleCpuGouacheFbm(alongW * (driftFreqX * 0.86) + 3.7, acrossW * (driftFreqZ * 0.86) - 6.2) +
      crestElevBoost
    const salmonSwath = sampleCpuGouacheFbm(alongW * driftFreqX - 8.4, acrossW * driftFreqZ + 4.9)
    const buttercupSwath = sampleCpuGouacheFbm(
      alongW * (driftFreqX * 1.12) + 14.1,
      acrossW * (driftFreqZ * 0.95) + 9.3
    )

    const wfRoll = hash11(seedVal * 6.13 + 41.9)
    const toneMix = hash11(seedVal * 2.77 + 11.5)
    let heightBoost = 1.0

    if (crestSwath > 0.51 && wfRoll < Math.min(0.68, (crestSwath - 0.46) * 2.4)) {
      // Lacy creamy-white blossom clusters (#f8faf0) rising 1.15x above grass tips along sunlit crests!
      _tmpColor2.copy(colWildflowerCrestWhite)
      heightBoost = whiteTipHeightScale
    } else if (salmonSwath > 0.51 && wfRoll < Math.min(0.64, (salmonSwath - 0.46) * 2.3)) {
      // Diagonal salmon-pink / coral-peach wildflower drifts (#f29b8e / #eb867a) sweeping through green grass!
      _tmpColor2.copy(colWildflowerSalmonRose).lerp(colWildflowerCoralPeach, toneMix)
      heightBoost = 0.96 + toneMix * 0.08
    } else if (buttercupSwath > 0.57 && wfRoll < Math.min(0.45, (buttercupSwath - 0.52) * 1.9)) {
      // Warm sunlit buttercup accents (#f5cc54)
      _tmpColor2.copy(colWildflowerButtercup)
      heightBoost = 0.92 + toneMix * 0.08
    } else {
      return
    }

    const wfScale = 0.88 + hash11(seedVal * 4.37 + 8.1) * 0.36
    rawWildflowerList.push({
      x,
      y,
      z,
      yaw: wfRoll * Math.PI * 8.0,
      tiltX: nz * 0.26,
      tiltZ: -nx * 0.26,
      nx,
      ny,
      nz,
      scaleXZ: wfScale * 1.18,
      scaleY: wfScale * heightBoost,
      r: _tmpColor2.r,
      g: _tmpColor2.g,
      b: _tmpColor2.b,
    })
  }

  // Pass P0: Dedicated Contour `Bờ Ruộng` Bund Perimeter Ribbon (`|distToPolygonEdge| <= 0.65m`, `signedInside <= 0.35m`)
  //          Plants short (`0.55x` height) ground-matched grassy bund tufts + yellow buttercup (#f5cc54) &
  //          ivory daisy (#f8faf0) wildflower specks right along every paddy bund (Ref 4 Totoro)!
  if (hasPaddyPolygons) {
    const bundGrassCap = Math.min(3600, Math.max(24, Math.round(maxGrassTufts * 0.08)))
    const bundFlowerCap = Math.min(900, Math.max(8, Math.round(maxWildflowerTufts * 0.14)))
    let bundSeed = 90001
    for (
      let pIdx = 0;
      pIdx < paddyFieldSet.parcels.length && rawGrassList.length < bundGrassCap;
      pIdx++
    ) {
      const pc = paddyFieldSet.parcels[pIdx]
      const nVerts = pc.count
      for (
        let eIdx = 0, prevIdx = nVerts - 1;
        eIdx < nVerts && rawGrassList.length < bundGrassCap;
        prevIdx = eIdx++
      ) {
        const ax = pc.vx[prevIdx]
        const az = pc.vz[prevIdx]
        const bx = pc.vx[eIdx]
        const bz = pc.vz[eIdx]
        const dx = bx - ax
        const dz = bz - az
        const segLen = Math.hypot(dx, dz)
        if (segLen < 0.2) continue
        const tx = dx / segLen
        const tz = dz / segLen
        const nxEdge = -tz
        const nzEdge = tx
        const steps = Math.max(1, Math.round(segLen / 0.62))

        for (let st = 0; st < steps && rawGrassList.length < bundGrassCap; st++, bundSeed++) {
          const rAlong = hash11(bundSeed * 1.79 + 4.1)
          const rLat = hash11(bundSeed * 3.31 + 17.6)
          const rKeep = hash11(bundSeed * 5.17 + 29.3)
          if (rKeep > 0.86) continue

          const t = (st + 0.15 + rAlong * 0.7) / steps
          // Span [-0.58m, +0.58m] across edge normal; exact signedInside check below enforces [-0.65m, +0.35m]!
          const latOff = (rLat - 0.5) * 1.12
          const x = ax + dx * t + nxEdge * latOff
          const z = az + dz * t + nzEdge * latOff
          if (Math.abs(x) > halfW || Math.abs(z) > halfD) continue

          const sIn = samplePrecomputedPaddySignedInside(paddyFieldSet, x, z, 0.85)
          if (sIn > 0.35 || sIn < -0.65) continue

          const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
          if (roadDist < 4.45) continue
          if (!isClearOfWaterAndStructures(terrain, x, z, 2.1, 2.4, courtyards)) continue

          const groundY = terrain.getTerrainHeight(x, z)
          if (groundY < terrain.tailraceWaterY + 0.45) continue
          if (roadDist < 14.8 && groundY >= terrain.reservoirWaterY + 2.5) continue

          const n = terrain.getTerrainNormal(x, z, _tmpNormal)
          if (1.0 - n.y > 0.48) continue

          computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)
          // Gentle bund-crown seating (0.00..0.22m) so short 0.55x tufts sit cleanly atop the low earthen bờ ruộng
          const crownFrac = Math.max(0.0, 1.0 - Math.abs(sIn) / 0.34)
          const bundLift =
            Math.min(0.22, Math.max(0.0, pc.maxGroundY - groundY) * 0.5 + 0.08) *
            crownFrac *
            crownFrac
          const y = groundY + bundLift

          const baseSc = 0.88 + rLat * 0.34
          rawGrassList.push({
            x,
            y,
            z,
            yaw: rAlong * Math.PI * 2.0,
            tiltX: n.z * 0.24,
            tiltZ: -n.x * 0.24,
            nx: n.x,
            ny: n.y,
            nz: n.z,
            scaleXZ: baseSc * 0.88,
            scaleY: baseSc * 0.55 * (0.94 + rKeep * 0.14),
            r: _tmpColor.r,
            g: _tmpColor.g,
            b: _tmpColor.b,
          })

          if (rawWildflowerList.length < bundFlowerCap && hash11(bundSeed * 6.43 + 8.9) < 0.34) {
            pushBundPerimeterWildflower(x, y, z, n.x, n.y, n.z, bundSeed)
          }
        }
      }
    }
  }

  // Helper returning `[heightScale, widthScale, onBundRim]` for global grass passes (`0` = inside flooded paddy!)
  const evaluateGrassPaddyScale = (
    x: number,
    z: number
  ): readonly [number, number, boolean] | null => {
    if (!hasPaddyPolygons) return null
    const sIn = samplePrecomputedPaddySignedInside(paddyFieldSet, x, z, 1.5)
    if (sIn > 0.35) return [0.0, 0.0, false]
    if (sIn >= -0.65) return [0.55, 0.72, true]
    if (sIn > -1.45) {
      const ft = (-0.65 - sIn) / 0.8
      const sm = ft * ft * (3.0 - 2.0 * ft)
      return [0.55 + 0.45 * sm, 0.72 + 0.28 * sm, false]
    }
    return null
  }

  // Pass A: Dense velvety sea across focal clearings, Tày foothill terraces, watermill gorge & village lawns
  let haltonSeed = 1
  const passACap = Math.max(Math.min(maxGrassTufts, 64), Math.round(maxGrassTufts * 0.54))
  const densityScale = Math.min(2.2, Math.max(0.25, maxGrassTufts / 32000))

  for (
    let cIdx = 0;
    cIdx < meadowScatterZones.length && rawGrassList.length < passACap;
    cIdx++
  ) {
    const zone = meadowScatterZones[cIdx]
    const rMax = zone.outerRadiusM * 0.99
    const areaSamples = Math.max(
      32,
      Math.round(rMax * rMax * 1.12 * (zone.grassDensity ?? 1.0) * densityScale)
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

      const paddyMod = evaluateGrassPaddyScale(x, z)
      if (paddyMod && paddyMod[0] <= 0.0) continue
      const pHeightMul = paddyMod ? paddyMod[0] : 1.0
      const pWidthMul = paddyMod ? paddyMod[1] : 1.0
      const onBundRim = paddyMod ? paddyMod[2] : false

      const r1 = hash11(haltonSeed * 2.17 + 5.3)
      const r2 = hash11(haltonSeed * 4.91 + 19.7)

      const patchFbm = sampleCpuGouacheFbm(x * 0.042 + 3.1, z * 0.042 - 2.7)
      const edgeT = Math.max(
        0.0,
        (dist - zone.innerRadiusM * 0.84) / Math.max(1.0, rMax - zone.innerRadiusM * 0.84)
      )
      const keepProb = onBundRim ? 1.0 : (1.0 - edgeT * edgeT * 0.85) * (0.72 + 0.36 * patchFbm)
      if (r1 > keepProb) continue

      const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
      if (roadDist < 4.45) continue
      if (!isClearOfWaterAndStructures(terrain, x, z, 2.1, 2.4, courtyards)) continue

      const y = terrain.getTerrainHeight(x, z)
      if (y < terrain.tailraceWaterY + 0.5) continue
      if (roadDist < 14.8 && y >= terrain.reservoirWaterY + 2.5) continue

      const n = terrain.getTerrainNormal(x, z, _tmpNormal)
      if (1.0 - n.y > 0.48) continue

      const biome = terrain.getBiomeSample(x, z)
      if (biome.rock > 0.46 || biome.built > 0.18) continue

      computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)

      const trailSoftTaper = Math.min(1.0, 0.58 + Math.max(0.0, roadDist - 4.45) * 0.12)
      const edgeTaper = (1.0 - edgeT * 0.26) * trailSoftTaper
      const tuftScale = (0.96 + r2 * 0.54) * edgeTaper
      rawGrassList.push({
        x,
        y,
        z,
        yaw: r1 * Math.PI * 2.0,
        tiltX: n.z * 0.28,
        tiltZ: -n.x * 0.28,
        nx: n.x,
        ny: n.y,
        nz: n.z,
        scaleXZ: tuftScale * 1.38 * pWidthMul,
        scaleY: tuftScale * (0.92 + r1 * 0.28) * pHeightMul,
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      })
      pushWildflowerIfEligible(x, y, z, n.x, n.y, n.z, haltonSeed, onBundRim)
    }
  }

  // Pass B: Soft grass blades leaning gently along dirt trail & hillside road margins (4.45m..16.5m)
  const passBCap = Math.round(maxGrassTufts * 0.70)
  const vergeCandidates = Math.min(82000, Math.max(320, maxGrassTufts * 2))
  for (let v = 1; v <= vergeCandidates && rawGrassList.length < passBCap; v++, haltonSeed++) {
    const x = -halfW + halton(haltonSeed, 2) * spanX
    const z = -halfD + halton(haltonSeed, 3) * spanZ

    const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (roadDist < 4.45 || roadDist > 16.5) continue
    const paddyMod = evaluateGrassPaddyScale(x, z)
    if (paddyMod && paddyMod[0] <= 0.0) continue
    const pHeightMul = paddyMod ? paddyMod[0] : 1.0
    const pWidthMul = paddyMod ? paddyMod[1] : 1.0
    const onBundRim = paddyMod ? paddyMod[2] : false

    if (!isClearOfWaterAndStructures(terrain, x, z, 2.1, 2.5, courtyards)) continue

    const y = terrain.getTerrainHeight(x, z)
    if (y < terrain.tailraceWaterY + 0.5) continue
    if (roadDist < 14.8 && y >= terrain.reservoirWaterY + 2.5) continue

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    if (1.0 - n.y > 0.46) continue

    const biome = terrain.getBiomeSample(x, z)
    if (biome.rock > 0.46 || biome.built > 0.18 || biome.ndvi < 0.25) continue

    const vergeFade = 1.0 - Math.max(0.0, (roadDist - 8.5) / 8.0) * 0.45
    const r1 = hash11(haltonSeed * 1.91 + 7.4)
    if (!onBundRim && r1 > vergeFade * 0.92) continue

    computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)
    const r2 = hash11(haltonSeed * 3.47 + 15.2)
    const trailSoftTaper = Math.min(1.0, 0.56 + Math.max(0.0, roadDist - 4.45) * 0.12)
    const sc = (0.90 + r2 * 0.48) * trailSoftTaper
    rawGrassList.push({
      x,
      y,
      z,
      yaw: r2 * Math.PI * 2.0,
      tiltX: n.z * 0.28,
      tiltZ: -n.x * 0.28,
      nx: n.x,
      ny: n.y,
      nz: n.z,
      scaleXZ: sc * 1.35 * pWidthMul,
      scaleY: sc * (0.90 + r1 * 0.28) * pHeightMul,
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
    pushWildflowerIfEligible(x, y, z, n.x, n.y, n.z, haltonSeed, onBundRim)
  }

  // Pass C: Sunlit riverside & reservoir cove grassy banks
  const passCCap = Math.round(maxGrassTufts * 0.82)
  const bankCandidates = Math.min(64000, Math.max(320, Math.round(maxGrassTufts * 1.6)))
  for (let b = 1; b <= bankCandidates && rawGrassList.length < passCCap; b++, haltonSeed++) {
    const x = -halfW + halton(haltonSeed, 2) * spanX
    const z = -halfD + halton(haltonSeed, 3) * spanZ

    const y = terrain.getTerrainHeight(x, z)
    const onTailraceBank = y >= terrain.tailraceWaterY + 0.55 && y <= terrain.tailraceWaterY + 13.5
    const onReservoirBank =
      y >= terrain.reservoirWaterY + 0.75 && y <= terrain.reservoirWaterY + 12.0
    if (!onTailraceBank && !onReservoirBank) continue

    const paddyMod = evaluateGrassPaddyScale(x, z)
    if (paddyMod && paddyMod[0] <= 0.0) continue
    const pHeightMul = paddyMod ? paddyMod[0] : 1.0
    const pWidthMul = paddyMod ? paddyMod[1] : 1.0
    const onBundRim = paddyMod ? paddyMod[2] : false

    const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (roadDist < 4.45) continue
    if (roadDist < 14.8 && y >= terrain.reservoirWaterY + 2.5) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 2.1, 2.5, courtyards)) continue

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    if (1.0 - n.y > 0.46) continue

    const biome = terrain.getBiomeSample(x, z)
    if (biome.rock > 0.44 || biome.built > 0.16 || biome.ndvi < 0.26) continue

    const bankPatch = sampleCpuGouacheFbm(x * 0.034 + 9.2, z * 0.034 - 4.6)
    const r1 = hash11(haltonSeed * 2.33 + 13.8)
    if (!onBundRim && r1 > 0.48 + bankPatch * 0.55) continue

    computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)
    const r2 = hash11(haltonSeed * 4.09 + 21.6)
    const sc = 0.94 + r2 * 0.54
    rawGrassList.push({
      x,
      y,
      z,
      yaw: r2 * Math.PI * 2.0,
      tiltX: n.z * 0.28,
      tiltZ: -n.x * 0.28,
      nx: n.x,
      ny: n.y,
      nz: n.z,
      scaleXZ: sc * 1.36 * pWidthMul,
      scaleY: sc * (0.94 + r1 * 0.28) * pHeightMul,
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
    pushWildflowerIfEligible(x, y, z, n.x, n.y, n.z, haltonSeed, onBundRim)
  }

  // Pass D: Continuous velvety hillsides & terraced contour benches across the valley
  const hillsideCandidates = Math.min(280000, Math.max(800, maxGrassTufts * 6))
  for (
    let k = 1;
    k <= hillsideCandidates && rawGrassList.length < maxGrassTufts;
    k++, haltonSeed++
  ) {
    const x = -halfW + halton(haltonSeed, 2) * spanX
    const z = -halfD + halton(haltonSeed, 3) * spanZ

    const paddyMod = evaluateGrassPaddyScale(x, z)
    if (paddyMod && paddyMod[0] <= 0.0) continue
    const pHeightMul = paddyMod ? paddyMod[0] : 1.0
    const pWidthMul = paddyMod ? paddyMod[1] : 1.0
    const onBundRim = paddyMod ? paddyMod[2] : false

    const patchVal = sampleCpuGouacheFbm(x * 0.024 + 11.4, z * 0.024 - 7.9)
    if (!onBundRim && patchVal < 0.20) continue

    const r1 = hash11(haltonSeed * 1.63 + 9.2)
    if (!onBundRim && r1 > (patchVal - 0.14) * 1.95) continue

    const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (roadDist < 4.5) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 2.1, 2.7, courtyards)) continue

    const biome = terrain.getBiomeSample(x, z)
    if (
      biome.ndvi < 0.26 ||
      biome.rock > 0.46 ||
      biome.built > 0.16 ||
      biome.forest > 0.84 ||
      (biome.meadow < 0.14 && biome.forest > 0.68)
    ) {
      continue
    }

    const y = terrain.getTerrainHeight(x, z)
    if (y < terrain.tailraceWaterY + 0.55) continue
    if (roadDist < 14.8 && y >= terrain.reservoirWaterY + 2.5) continue

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    if (1.0 - n.y > 0.48) continue

    computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)
    const r2 = hash11(haltonSeed * 3.71 + 2.8)
    const sc = 0.90 + r2 * 0.54
    rawGrassList.push({
      x,
      y,
      z,
      yaw: r2 * Math.PI * 2.0,
      tiltX: n.z * 0.28,
      tiltZ: -n.x * 0.28,
      nx: n.x,
      ny: n.y,
      nz: n.z,
      scaleXZ: sc * 1.34 * pWidthMul,
      scaleY: sc * (0.92 + r1 * 0.28) * pHeightMul,
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
    pushWildflowerIfEligible(x, y, z, n.x, n.y, n.z, haltonSeed, onBundRim)
  }

  // Pass E: Low Ghibli meadow fern & woodland edge shrub rosettes along grove margins & damp clearings
  const rawFernList: InstanceTransformColor[] = []
  const maxFernRosettes = Math.max(24, Math.min(1150, Math.round(maxGrassTufts * 0.024)))
  const fernCandidates = Math.min(10800, maxFernRosettes * 10)
  for (let m = 1; m <= fernCandidates && rawFernList.length < maxFernRosettes; m++, haltonSeed++) {
    const x = -halfW + halton(haltonSeed, 2) * spanX
    const z = -halfD + halton(haltonSeed, 3) * spanZ

    const fernRoadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (fernRoadDist < 6.2) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 2.5, 3.4, courtyards)) continue
    if (hasPaddyPolygons && samplePrecomputedPaddySignedInside(paddyFieldSet, x, z, 1.2) > -0.75) {
      continue
    }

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
      nx: n.x,
      ny: n.y,
      nz: n.z,
      scaleXZ: sc * 1.12,
      scaleY: sc,
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
  }

  const chunkedMeadowsOnly = options.chunkedMeadowsOnly ?? false
  const grassList = chunkedMeadowsOnly ? rawGrassList : permuteForUniformTierScaling(rawGrassList)
  const wildflowerList = chunkedMeadowsOnly
    ? rawWildflowerList
    : permuteForUniformTierScaling(rawWildflowerList)
  const fernList = chunkedMeadowsOnly ? rawFernList : permuteForUniformTierScaling(rawFernList)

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
  const { stemGeometry, stemLod1Geometry, frondCrownGeometry, frondCrownLod1Geometry } =
    buildBananaPalmGeometries()
  const grassGeom = buildRibbonGrassTuftGeometry()
  const grassGeomLod1 = buildRibbonGrassTuftLod1Geometry()
  const wildflowerGeom = buildGhibliWildflowerTuftGeometry()
  const wildflowerGeomLod1 = buildGhibliWildflowerTuftLod1Geometry()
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
    name: 'NaHangBambooFeatheredFoliageGouache',
    isBlossom: false,
    doubleSided: true,
    swayScale: 1.25,
    keepUnflippedBackfaceNormal: true,
  })
  const bananaFrondMaterial = createPainterlyCanopyMaterial(sharedUniforms, {
    name: 'NaHangVietnameseBananaFrondGouache',
    isBlossom: false,
    doubleSided: true,
    swayScale: 1.32,
    sssColorHex: '#a8df4e',
    sunlitRimHex: '#b4e458',
    sssStrength: 0.62,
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
  const bananaStemMaterial = createBambooCulmMaterial(sharedUniforms, {
    vertexColors: true,
    name: 'NaHangVietnameseBananaStemAndBunchGouache',
  })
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
    bananaFrondMaterial,
    bananaFrondList,
    'NaHangBananaPalmFronds',
    true,
    'banana_canopy',
    group,
    chunkRecords,
    frondCrownLod1Geometry,
    BANANA_CHUNK_SIZE_M
  )
  const bananaStems = buildSpatialChunkedInstancedLayer(
    stemGeometry,
    bananaStemMaterial,
    bananaStemList,
    'NaHangBananaPseudostems',
    false,
    'banana_trunk',
    group,
    chunkRecords,
    stemLod1Geometry,
    BANANA_CHUNK_SIZE_M
  )

  const baseGrassCount = grassList.length
  const baseWildflowerCount = wildflowerList.length
  const baseFernCount = fernList.length

  const createMeadowMetadataStub = (
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    reportedCount: number
  ): THREE.InstancedMesh => {
    const stub = new THREE.InstancedMesh(geom, mat, 1)
    stub.name = name
    stub.count = reportedCount
    stub.visible = false
    stub.castShadow = false
    stub.receiveShadow = true
    stub.matrixAutoUpdate = false
    return stub
  }

  // Monolithic meadow InstancedMeshes are skipped when `chunkedMeadowsOnly` is enabled (live camera-culled runtime),
  // saving ~4.2 MB of duplicate Float32Array/GPU instance buffers and ~63k matrix compositions during boot.
  const grassMeadowMesh = chunkedMeadowsOnly
    ? createMeadowMetadataStub(grassGeom, grassMaterial, 'NaHangGroundBlendedRibbonGrass', baseGrassCount)
    : populateInstancedMesh(
        grassGeom,
        grassMaterial,
        grassList,
        'NaHangGroundBlendedRibbonGrass',
        false
      )
  if (!chunkedMeadowsOnly) {
    group.add(grassMeadowMesh)
  }

  const meadowWildflowerMesh = chunkedMeadowsOnly
    ? createMeadowMetadataStub(wildflowerGeom, wildflowerMaterial, 'NaHangMeadowWildflowers', baseWildflowerCount)
    : populateInstancedMesh(
        wildflowerGeom,
        wildflowerMaterial,
        wildflowerList,
        'NaHangMeadowWildflowers',
        false
      )
  if (!chunkedMeadowsOnly) {
    group.add(meadowWildflowerMesh)
  }

  const meadowFernMesh = chunkedMeadowsOnly
    ? createMeadowMetadataStub(fernGeom, fernMaterial, 'NaHangMeadowFernAndShrubs', baseFernCount)
    : populateInstancedMesh(
        fernGeom,
        fernMaterial,
        fernList,
        'NaHangMeadowFernAndShrubs',
        false
      )
  if (!chunkedMeadowsOnly) {
    group.add(meadowFernMesh)
  }

  // 48m × 48m spatial meadow chunks (LOD0 15-blade close-up, LOD1 3-blade midground, far culled)
  const meadowChunkRecords: MeadowChunkRecord[] = []
  buildMeadowChunkedLayer(
    grassGeom,
    grassMaterial,
    grassList,
    'NaHangMeadowGrassChunk',
    'grass',
    group,
    meadowChunkRecords,
    grassGeomLod1,
    chunkedMeadowsOnly
  )
  buildMeadowChunkedLayer(
    wildflowerGeom,
    wildflowerMaterial,
    wildflowerList,
    'NaHangMeadowWildflowerChunk',
    'wildflower',
    group,
    meadowChunkRecords,
    wildflowerGeomLod1,
    chunkedMeadowsOnly
  )
  buildMeadowChunkedLayer(
    fernGeom,
    fernMaterial,
    fernList,
    'NaHangMeadowFernChunk',
    'fern',
    group,
    meadowChunkRecords,
    undefined,
    chunkedMeadowsOnly
  )

  group.matrixAutoUpdate = false
  group.updateMatrix()

  let qualityTier: 'fast' | 'balanced' | 'high' = 'high'
  let hasCameraPos = false
  let camX = 0
  let camY = 0
  let camZ = 0

  // Camera-motion dirty tracking: skip scanning all meadow/canopy chunks when camera is stationary
  // (0.10m squared threshold is sub-pixel against 48m-200m chunks and 23m-320m LOD thresholds).
  const CAMERA_SYNC_EPS_SQ = 0.01
  let lastSyncHasCam = false
  let lastSyncX = NaN
  let lastSyncY = NaN
  let lastSyncZ = NaN
  let lastSyncTier: 'fast' | 'balanced' | 'high' | null = null
  let chunksDirty = true
  let chunkSyncRuns = 0
  let chunkSyncSkips = 0

  const syncMeadowQualityScale = (): void => {
    const ms = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.meadowScatter
    const tierScale =
      qualityTier === 'high' ? 1.0 : qualityTier === 'balanced' ? ms.balancedScale : ms.fastScale
    grassMeadowMesh.count =
      baseGrassCount === 0 ? 0 : Math.max(1, Math.round(baseGrassCount * tierScale))
    meadowWildflowerMesh.count =
      baseWildflowerCount === 0 ? 0 : Math.max(1, Math.round(baseWildflowerCount * tierScale))
    meadowFernMesh.count =
      baseFernCount === 0 ? 0 : Math.max(1, Math.round(baseFernCount * tierScale))

    if (!hasCameraPos && !chunkedMeadowsOnly) {
      grassMeadowMesh.visible = grassMeadowMesh.count > 0
      meadowWildflowerMesh.visible = meadowWildflowerMesh.count > 0
      meadowFernMesh.visible = meadowFernMesh.count > 0
    } else {
      grassMeadowMesh.visible = false
      meadowWildflowerMesh.visible = false
      meadowFernMesh.visible = false
    }
  }

  const syncChunksToCamera = (force = false): void => {
    if (
      !force &&
      !chunksDirty &&
      lastSyncHasCam === hasCameraPos &&
      lastSyncTier === qualityTier &&
      (!hasCameraPos ||
        (camX - lastSyncX) * (camX - lastSyncX) +
          (camY - lastSyncY) * (camY - lastSyncY) +
          (camZ - lastSyncZ) * (camZ - lastSyncZ) <
          CAMERA_SYNC_EPS_SQ)
    ) {
      chunkSyncSkips++
      return
    }
    chunkSyncRuns++
    chunksDirty = false
    lastSyncHasCam = hasCameraPos
    lastSyncX = camX
    lastSyncY = camY
    lastSyncZ = camZ
    lastSyncTier = qualityTier

    const ms = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.meadowScatter
    const tierScale =
      qualityTier === 'high' ? 1.0 : qualityTier === 'balanced' ? ms.balancedScale : ms.fastScale
    const isFast = qualityTier === 'fast'
    const isBalanced = qualityTier === 'balanced'
    const treeCullSq = isFast ? 290 * 290 : isBalanced ? 320 * 320 : 1750 * 1750
    const trunkCullSq = isFast ? 75 * 75 : isBalanced ? 85 * 85 : 400 * 400
    const bananaCullSq = isFast ? 90 * 90 : isBalanced ? 110 * 110 : 1400 * 1400
    const lodSplitSq = isFast ? 64 * 64 : isBalanced ? 72 * 72 : 320 * 320
    const bananaLodSplitSq = isFast ? 32 * 32 : isBalanced ? 32 * 32 : 320 * 320
    const bananaStemLodSplitSq = isFast ? 35 * 35 : isBalanced ? 45 * 45 : 320 * 320
    const canopyShadowSq = isBalanced ? 90 * 90 : 460 * 460
    const trunkShadowSq = isBalanced ? 65 * 65 : 460 * 460
    const bananaShadowSq = isBalanced ? 70 * 70 : 380 * 380

    const grassLod0Sq = isFast ? -1 : isBalanced ? 23 * 23 : 68 * 68
    const grassMaxSq = isFast ? 50 * 50 : isBalanced ? 54 * 54 : 215 * 215
    const wildflowerLod0Sq = isFast ? -1 : isBalanced ? 23 * 23 : 105 * 105
    const wildflowerMaxSq = isFast ? 44 * 44 : isBalanced ? 48 * 48 : 195 * 195
    const fernMaxSq = isFast ? 56 * 56 : isBalanced ? 60 * 60 : 240 * 240

    if (!hasCameraPos) {
      if (chunkedMeadowsOnly) {
        grassMeadowMesh.visible = false
        meadowWildflowerMesh.visible = false
        meadowFernMesh.visible = false
        for (let i = 0; i < meadowChunkRecords.length; i++) {
          const rec = meadowChunkRecords[i]
          rec.mesh.visible = rec.baseCount > 0
          if (rec.baseCount > 0) {
            rec.mesh.count = Math.max(1, Math.round(rec.baseCount * tierScale))
          }
        }
      } else {
        grassMeadowMesh.visible = grassMeadowMesh.count > 0
        meadowWildflowerMesh.visible = meadowWildflowerMesh.count > 0
        meadowFernMesh.visible = meadowFernMesh.count > 0
        for (let i = 0; i < meadowChunkRecords.length; i++) {
          meadowChunkRecords[i].mesh.visible = false
        }
      }
    } else {
      grassMeadowMesh.visible = false
      meadowWildflowerMesh.visible = false
      meadowFernMesh.visible = false
      for (let i = 0; i < meadowChunkRecords.length; i++) {
        const rec = meadowChunkRecords[i]
        if (rec.baseCount === 0) {
          rec.mesh.visible = false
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
        const dcx = camX - rec.centerX
        const dcy = camY - rec.centerY
        const dcz = camZ - rec.centerZ
        const centerDistSq = dcx * dcx + dcy * dcy + dcz * dcz
        if (rec.kind === 'grass') {
          if (distSq > grassMaxSq) {
            rec.mesh.visible = false
          } else if (centerDistSq <= grassLod0Sq) {
            if (rec.mesh.geometry !== rec.lod0Geom) {
              rec.mesh.geometry = rec.lod0Geom
            }
            const lod0TierMult = isBalanced ? 0.55 : 1.0
            rec.mesh.count = Math.max(1, Math.round(rec.baseCount * tierScale * lod0TierMult))
            rec.mesh.visible = true
          } else {
            const targetGeom = rec.lod1Geom ?? rec.lod0Geom
            if (rec.mesh.geometry !== targetGeom) {
              rec.mesh.geometry = targetGeom
            }
            const lod1TierMult = isBalanced ? 0.68 : 0.8
            rec.mesh.count = Math.max(1, Math.round(rec.baseCount * tierScale * lod1TierMult))
            rec.mesh.visible = true
          }
        } else {
          const maxSq = rec.kind === 'wildflower' ? wildflowerMaxSq : fernMaxSq
          const visible = distSq <= maxSq
          rec.mesh.visible = visible
          if (visible) {
            if (rec.kind === 'wildflower' && rec.lod1Geom) {
              const targetGeom = centerDistSq <= wildflowerLod0Sq ? rec.lod0Geom : rec.lod1Geom
              if (rec.mesh.geometry !== targetGeom) {
                rec.mesh.geometry = targetGeom
              }
            }
            rec.mesh.count = Math.max(1, Math.round(rec.baseCount * tierScale))
          }
        }
      }
    }

    for (let i = 0; i < chunkRecords.length; i++) {
      const rec = chunkRecords[i]
      if (rec.mesh.count === 0) {
        rec.mesh.visible = false
        continue
      }

      if (!hasCameraPos) {
        rec.mesh.visible = true
        rec.mesh.castShadow = isFast ? false : rec.baseCastShadow
        if ((rec.kind === 'canopy' || rec.kind === 'banana_canopy') && rec.mesh.geometry !== rec.lod0Geom) {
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
      const visible =
        rec.kind === 'trunk'
          ? distSq <= trunkCullSq
          : rec.kind === 'banana_canopy' || rec.kind === 'banana_trunk'
            ? distSq <= bananaCullSq
            : distSq <= treeCullSq
      rec.mesh.visible = visible
      if (rec.kind === 'canopy' || rec.kind === 'banana_canopy' || rec.kind === 'banana_trunk') {
        const splitSq =
          rec.kind === 'banana_canopy'
            ? bananaLodSplitSq
            : rec.kind === 'banana_trunk'
              ? bananaStemLodSplitSq
              : lodSplitSq
        // Nearest-edge distSq guarantees near/midground trees inside 200m chunks ALWAYS stay full LOD0!
        const targetGeom = rec.lod1Geom && distSq > splitSq ? rec.lod1Geom : rec.lod0Geom
        if (rec.mesh.geometry !== targetGeom) {
          rec.mesh.geometry = targetGeom
        }
      }
      if (isFast || !visible || !rec.baseCastShadow) {
        rec.mesh.castShadow = false
      } else if (rec.kind === 'trunk' || rec.kind === 'banana_trunk') {
        rec.mesh.castShadow = distSq <= trunkShadowSq
      } else if (rec.kind === 'banana_canopy') {
        rec.mesh.castShadow = distSq <= bananaShadowSq
      } else {
        rec.mesh.castShadow = distSq <= canopyShadowSq
      }
    }
  }

  const applyQualityTier = (tier: 'fast' | 'balanced' | 'high'): void => {
    qualityTier = tier
    chunksDirty = true
    syncMeadowQualityScale()
    syncChunksToCamera(true)
  }

  const getChunkSyncStats = (): { runs: number; skips: number } => ({
    runs: chunkSyncRuns,
    skips: chunkSyncSkips,
  })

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
    for (let i = 0; i < meadowChunkRecords.length; i++) {
      meadowChunkRecords[i].mesh.dispose()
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
    stemLod1Geometry.dispose()
    frondCrownGeometry.dispose()
    frondCrownLod1Geometry.dispose()
    grassGeom.dispose()
    grassGeomLod1.dispose()
    wildflowerGeom.dispose()
    wildflowerGeomLod1.dispose()
    fernGeom.dispose()

    canopyLeafMaterial.dispose()
    blossomCanopyMaterial.dispose()
    frondCanopyMaterial.dispose()
    bananaFrondMaterial.dispose()
    barkMaterial.dispose()
    bambooCulmMaterial.dispose()
    bananaStemMaterial.dispose()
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
    getChunkSyncStats,
    update,
    dispose,
  }
}
