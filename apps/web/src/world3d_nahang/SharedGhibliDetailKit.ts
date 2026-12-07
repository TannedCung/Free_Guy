import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import rawPlacements from '@regions/na_hang/ghibli_detail_placements.json' with { type: 'json' }
import rawFieldsSpec from '@regions/na_hang/nahang_fields_spec.json' with { type: 'json' }
import {
  bindAaaGlbToGhibliPipeline,
  isAaaGltf,
  type GltfLike,
} from './AaaGlbRuntime'
import {
  createGhibliGouacheMaterial,
  createGhibliShaderUniforms,
  DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M,
  GHIBLI_WIND_GLSL,
  setGhibliFoliageInteractor,
  type GhibliShaderUniforms,
  type NaHangTerrainAccess,
} from './GhibliMaterials'

export type GhibliDetailAssetId =
  | 'ghibli_poppy_cosmos_tapestry'
  | 'ghibli_daylily_clump'
  | 'ghibli_sunflower_cluster'
  | 'ghibli_weeping_willow'
  | 'ghibli_slender_cypress'
  | 'ghibli_rice_seedling_row'
  | 'ghibli_countryside_utility_pole'
  | 'ghibli_flower_pond_islet_and_steps'
  | 'vn_banana_grove_fruiting'
  | 'vn_livistona_fan_palm'
  | 'vn_papaya_fruiting_tree'

export const GHIBLI_CORE_DETAIL_ASSET_IDS: readonly GhibliDetailAssetId[] = [
  'ghibli_poppy_cosmos_tapestry',
  'ghibli_daylily_clump',
  'ghibli_sunflower_cluster',
  'ghibli_weeping_willow',
  'ghibli_slender_cypress',
  'ghibli_rice_seedling_row',
  'ghibli_countryside_utility_pole',
  'ghibli_flower_pond_islet_and_steps',
] as const

export const VN_TROPICAL_DETAIL_ASSET_IDS: readonly GhibliDetailAssetId[] = [
  'vn_banana_grove_fruiting',
  'vn_livistona_fan_palm',
  'vn_papaya_fruiting_tree',
] as const

export const GHIBLI_DETAIL_ASSET_IDS: readonly GhibliDetailAssetId[] = [
  ...GHIBLI_CORE_DETAIL_ASSET_IDS,
  ...VN_TROPICAL_DETAIL_ASSET_IDS,
] as const

export type GhibliDetailCategory = 'botanical' | 'tree' | 'utility_pole' | 'waterfront'
export type GhibliBotanicalZoneMode =
  | 'ring_cluster'
  | 'roadside_border'
  | 'terrace_grid'
  | 'paddy_parcel_rows'
export type GhibliHeroSeatingMode = 'terrain' | 'water_surface' | 'shoreline'

export type NaHangFieldZoneId =
  | 'sw_song_gam_con_nuoc_alluvial'
  | 'south_valley_cropland_pocket'
  | 'na_tong_gentle_valley_bench'

export type NaHangFieldCropStage = 'mirror_water_seedlings' | 'lush_young_rice'

export interface NaHangFieldParcelSpec {
  readonly id: string
  readonly zoneId: NaHangFieldZoneId
  readonly seed: number
  readonly cropStage: NaHangFieldCropStage
  readonly esaWorldCoverClass: number
  readonly sentinel2Ndvi: number
  readonly contourTangentXZ: readonly [number, number]
  readonly centerXZ: readonly [number, number]
  readonly bboxXZ: readonly [number, number, number, number]
  readonly lengthM: number
  readonly widthM: number
  readonly minGroundY: number
  readonly maxGroundY: number
  readonly waterSurfaceY: number
  readonly bundRiseM: number
  readonly bundTopWidthM: number
  readonly maxBundWallHeightM: number
  readonly upperRailXZ: ReadonlyArray<readonly [number, number]>
  readonly lowerRailXZ: ReadonlyArray<readonly [number, number]>
  readonly verticesXZ: ReadonlyArray<readonly [number, number]>
  readonly flatVerticesXZ: readonly number[]
}

export interface NaHangFieldZoneSummarySpec {
  readonly id: NaHangFieldZoneId
  readonly name: string
  readonly vietnameseName: string
  readonly parcelCount: number
  readonly bboxXZ: readonly [number, number, number, number]
}

export interface NaHangFieldsManifest {
  readonly schemaVersion: string
  readonly coordinateSystem: string
  readonly unityHandednessRule: string
  readonly ethnographicNote: string
  readonly invariants: {
    readonly maxParcelGroundSpanM: number
    readonly waterDepthAboveMaxGroundM: number
    readonly bundRiseMinM: number
    readonly bundRiseMaxM: number
    readonly maxExteriorBundWallHeightM: number
    readonly minRoadCenterlineClearanceM: number
    readonly minNaTongStructureClearanceM: number
  }
  readonly zones: readonly NaHangFieldZoneSummarySpec[]
  readonly parcels: readonly NaHangFieldParcelSpec[]
}

export const NAHANG_FIELDS_SPEC = rawFieldsSpec as unknown as NaHangFieldsManifest

export interface GhibliDetailQualityScaling {
  readonly highScale: number
  readonly balancedScale: number
  readonly fastScale: number
}

export interface GhibliDetailClearanceRules {
  readonly ql279MinCenterlineClearanceM: number
  readonly secondaryRoadMinClearanceM: number
  readonly bridgeDeckClearanceM: number
  readonly structureFootprintPaddingM: number
}

export interface GhibliDetailAssetSpec {
  readonly id: GhibliDetailAssetId
  readonly glbFile: string
  readonly category: GhibliDetailCategory
  readonly yEmbedOffsetM: number
  readonly swayAmplitudeM: number
  readonly enableInteractorParting: boolean
  readonly castShadow: boolean
  readonly cullDistanceM: number
}

export interface GhibliBridgeDeckSpec {
  readonly id: string
  readonly ax: number
  readonly az: number
  readonly bx: number
  readonly bz: number
  readonly halfClearanceM: number
}

export interface GhibliRoadCorridorSpec {
  readonly id: string
  readonly roadClass: string
  readonly minClearanceM: number
  readonly pointsXZ: readonly number[]
}

export interface GhibliWaterAvoidCircleSpec {
  readonly id: string
  readonly x: number
  readonly z: number
  readonly radiusM: number
}

export interface GhibliExclusionBoxSpec {
  readonly id: string
  readonly x: number
  readonly z: number
  readonly yawRad: number
  readonly halfWidthM: number
  readonly halfDepthM: number
}

export interface GhibliBotanicalZoneSpec {
  readonly id: string
  readonly assetId: GhibliDetailAssetId
  readonly zoneTag: string
  readonly mode: GhibliBotanicalZoneMode
  readonly seed: number
  readonly targetCount: number
  readonly centerX: number
  readonly centerZ: number
  readonly baseY: number
  readonly innerRadiusM: number
  readonly outerRadiusM: number
  readonly yawRad: number
  readonly gridRows: number
  readonly gridCols: number
  readonly rowSpacingM: number
  readonly colSpacingM: number
  readonly lateralOffsetMinM: number
  readonly lateralOffsetMaxM: number
  readonly bothSides: boolean
  readonly scaleMin: number
  readonly scaleMax: number
  readonly waypointsXZ: readonly number[]
}

export interface GhibliHeroPlacementSpec {
  readonly id: string
  readonly assetId: GhibliDetailAssetId
  readonly zoneTag: string
  readonly x: number
  readonly groundY: number
  readonly z: number
  readonly yOffsetM: number
  readonly yawRad: number
  readonly scale: number
  readonly seatingMode: GhibliHeroSeatingMode
}

export interface GhibliUtilityPoleNodeSpec {
  readonly poleId: string
  readonly x: number
  readonly groundY: number
  readonly z: number
  readonly yOffsetM: number
  readonly yawRad: number
  readonly scale: number
}

export interface GhibliUtilityPoleLineSpec {
  readonly id: string
  readonly label: string
  readonly sagRatio: number
  readonly minSagM: number
  readonly maxSagM: number
  readonly wireRadiusM: number
  readonly socketsLocalXYZ: readonly number[]
  readonly poles: readonly GhibliUtilityPoleNodeSpec[]
}

export interface GhibliDetailPlacementManifest {
  readonly schemaVersion: string
  readonly coordinateSystem: string
  readonly unityHandednessRule: string
  readonly kitBaseUrl: string
  readonly paletteAtlasFile: string
  readonly qualityScaling: GhibliDetailQualityScaling
  readonly clearanceRules: GhibliDetailClearanceRules
  readonly assets: readonly GhibliDetailAssetSpec[]
  readonly bridgeDecks: readonly GhibliBridgeDeckSpec[]
  readonly roadCorridors: readonly GhibliRoadCorridorSpec[]
  readonly waterAvoidCircles: readonly GhibliWaterAvoidCircleSpec[]
  readonly exclusionBoxes: readonly GhibliExclusionBoxSpec[]
  readonly botanicalZones: readonly GhibliBotanicalZoneSpec[]
  readonly heroPlacements: readonly GhibliHeroPlacementSpec[]
  readonly utilityPoleLines: readonly GhibliUtilityPoleLineSpec[]
}

export const SHARED_GHIBLI_DETAIL_PLACEMENTS =
  rawPlacements as unknown as GhibliDetailPlacementManifest

export interface ExpandedDetailInstance {
  readonly assetId: GhibliDetailAssetId
  readonly sourceId: string
  readonly zoneTag: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yawRad: number
  readonly scale: number
  readonly scaleXZ?: number
  readonly scaleY?: number
  readonly tintHex: string
}

export interface ExpandedCatenarySpan {
  readonly lineId: string
  readonly poleFromIndex: number
  readonly poleToIndex: number
  readonly socketIndex: number
  readonly p0: readonly [number, number, number]
  readonly p1: readonly [number, number, number]
  readonly midPoint: readonly [number, number, number]
  readonly spanLengthM: number
  readonly sagM: number
  readonly wireRadiusM: number
}

export interface ExpandedGhibliDetailCounts {
  readonly botanicalTotal: number
  readonly willows: number
  readonly cypresses: number
  readonly bananaGroves: number
  readonly livistonaPalms: number
  readonly papayaTrees: number
  readonly utilityPoles: number
  readonly pondIslets: number
  readonly catenarySpans: number
  readonly totalInstances: number
}

export interface ExpandedGhibliDetailSet {
  readonly byAsset: Readonly<Record<GhibliDetailAssetId, readonly ExpandedDetailInstance[]>>
  readonly catenarySpans: readonly ExpandedCatenarySpan[]
  readonly counts: ExpandedGhibliDetailCounts
}

export interface SharedGhibliDetailActiveCounts {
  readonly tier: 'fast' | 'balanced' | 'high'
  readonly botanicalActive: number
  readonly willowsActive: number
  readonly cypressesActive: number
  readonly bananaGrovesActive: number
  readonly livistonaPalmsActive: number
  readonly papayaTreesActive: number
  readonly utilityPolesActive: number
  readonly pondIsletsActive: number
  readonly totalActive: number
}

export interface CustomGlbLoaderLike {
  loadAsync(url: string): Promise<GLTF>
}

export interface CustomTextureLoaderLike {
  loadAsync(url: string): Promise<THREE.Texture>
}

export interface SharedGhibliDetailKitOptions {
  readonly terrain?: NaHangTerrainAccess
  readonly sharedUniforms?: GhibliShaderUniforms
  readonly manifest?: GhibliDetailPlacementManifest
  readonly qualityTier?: 'fast' | 'balanced' | 'high'
  readonly isCaptureMode?: boolean
  readonly kitBaseUrl?: string
  /** Set false to keep synchronous procedural fallback only; true (default) loads `/ghibli-kit/*.glb` asynchronously */
  readonly autoLoadGlb?: boolean
  /** Optional loader override for deterministic unit tests */
  readonly gltfLoader?: CustomGlbLoaderLike
  /** Optional texture loader override for deterministic unit tests */
  readonly textureLoader?: CustomTextureLoaderLike
}

export interface SharedGhibliDetailKitSystem {
  readonly group: THREE.Group
  readonly instancedMeshes: Readonly<Record<GhibliDetailAssetId, THREE.InstancedMesh>>
  readonly catenaryWireMesh: THREE.Mesh
  readonly placements: ExpandedGhibliDetailSet
  readonly readyPromise: Promise<void>
  isDisposed(): boolean
  isGlbHydrated(): boolean
  getActiveCounts(): SharedGhibliDetailActiveCounts
  setInteractor(x: number, y: number, z: number, active: boolean, radiusM?: number): void
  applyQualityTier(tier: 'fast' | 'balanced' | 'high'): void
  update(dt: number, timeSec: number, cameraPos?: THREE.Vector3): void
  dispose(): void
}

// ============================================================================
// Pure Cross-Engine Deterministic Math (Shared 1:1 with SharedGhibliDetailDirector.cs)
// ============================================================================

/**
 * Deterministic 32-bit Mulberry32 PRNG matching `SharedGhibliDetailDirector.cs` bit-for-bit.
 */
export function createMulberry32Rng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Exact handedness flip from Three.js (`+X East, +Y Up, +Z South` RH)
 * into Unity 6 URP (`+X East, +Y Up, +Z North` LH):
 *   `x_unity = x_three`, `y_unity = y_three`, `z_unity = -z_three`, `yaw_unity = -yaw_three`.
 */
export function convertThreePlacementToUnity(
  xThree: number,
  yThree: number,
  zThree: number,
  yawThreeRad: number
): { x: number; y: number; z: number; yawRad: number } {
  return {
    x: xThree,
    y: yThree,
    z: -zThree,
    yawRad: -yawThreeRad,
  }
}

/**
 * Evaluates a sagging parabolic catenary point at normalized arc parameter `t` in `[0, 1]`.
 * Endpoints (`t = 0` and `t = 1`) are locked `0.000m` to `p0` and `p1`, while `t = 0.5`
 * drops by `sagM` below the chord midpoint. Mutates `out` with zero heap allocations.
 */
export function sampleParabolicCatenaryPoint(
  p0: readonly [number, number, number],
  p1: readonly [number, number, number],
  t: number,
  sagM: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const u = Math.max(0.0, Math.min(1.0, t))
  const sagDrop = 4.0 * Math.max(0.0, sagM) * u * (1.0 - u)
  out.set(
    p0[0] + (p1[0] - p0[0]) * u,
    p0[1] + (p1[1] - p0[1]) * u - sagDrop,
    p0[2] + (p1[2] - p0[2]) * u
  )
  return out
}

export function distanceToPolylineXZ(
  px: number,
  pz: number,
  flatPointsXZ: readonly number[]
): number {
  let bestD2 = Infinity
  for (let i = 0; i + 3 < flatPointsXZ.length; i += 2) {
    const ax = flatPointsXZ[i]
    const az = flatPointsXZ[i + 1]
    const bx = flatPointsXZ[i + 2]
    const bz = flatPointsXZ[i + 3]
    const vx = bx - ax
    const vz = bz - az
    const l2 = vx * vx + vz * vz
    const t = l2 > 1e-6 ? Math.max(0.0, Math.min(1.0, ((px - ax) * vx + (pz - az) * vz) / l2)) : 0.0
    const dx = px - (ax + vx * t)
    const dz = pz - (az + vz * t)
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) bestD2 = d2
  }
  return Math.sqrt(bestD2)
}

export function isPointBlockedByManifestClearance(
  px: number,
  pz: number,
  manifest: GhibliDetailPlacementManifest,
  extraClearanceM = 0.0
): boolean {
  if (Math.abs(px) > 696.0 || Math.abs(pz) > 540.0) return true

  for (let i = 0; i < manifest.bridgeDecks.length; i++) {
    const d = manifest.bridgeDecks[i]
    const vx = d.bx - d.ax
    const vz = d.bz - d.az
    const l2 = vx * vx + vz * vz
    const t = l2 > 1e-6 ? Math.max(0.0, Math.min(1.0, ((px - d.ax) * vx + (pz - d.az) * vz) / l2)) : 0.0
    const dx = px - (d.ax + vx * t)
    const dz = pz - (d.az + vz * t)
    if (Math.hypot(dx, dz) < d.halfClearanceM + extraClearanceM) return true
  }

  for (let i = 0; i < manifest.exclusionBoxes.length; i++) {
    const b = manifest.exclusionBoxes[i]
    const dx = px - b.x
    const dz = pz - b.z
    const c = Math.cos(b.yawRad)
    const s = Math.sin(b.yawRad)
    const lx = Math.abs(dx * c - dz * s)
    const lz = Math.abs(dx * s + dz * c)
    if (lx <= b.halfWidthM + extraClearanceM && lz <= b.halfDepthM + extraClearanceM) return true
  }

  for (let i = 0; i < manifest.roadCorridors.length; i++) {
    const rc = manifest.roadCorridors[i]
    if (distanceToPolylineXZ(px, pz, rc.pointsXZ) < rc.minClearanceM + extraClearanceM) {
      return true
    }
  }

  return false
}

function isPointInsideWaterAvoidCircles(
  px: number,
  pz: number,
  circles: readonly GhibliWaterAvoidCircleSpec[]
): boolean {
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i]
    const dx = px - c.x
    const dz = pz - c.z
    if (dx * dx + dz * dz < c.radiusM * c.radiusM) return true
  }
  return false
}

export function isPointInsidePolygonXZ(
  px: number,
  pz: number,
  poly: ReadonlyArray<readonly [number, number]>
): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0]
    const zi = poly[i][1]
    const xj = poly[j][0]
    const zj = poly[j][1]
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside
    }
  }
  return inside
}

export function distanceToPolygonEdgesXZ(
  px: number,
  pz: number,
  poly: ReadonlyArray<readonly [number, number]>
): number {
  let bestD2 = Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const vx = b[0] - a[0]
    const vz = b[1] - a[1]
    const l2 = vx * vx + vz * vz
    const t = l2 > 1e-6 ? Math.max(0.0, Math.min(1.0, ((px - a[0]) * vx + (pz - a[1]) * vz) / l2)) : 0.0
    const dx = px - (a[0] + vx * t)
    const dz = pz - (a[1] + vz * t)
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) bestD2 = d2
  }
  return Math.sqrt(bestD2)
}

export function findContainingNaHangPaddyParcel(
  px: number,
  pz: number,
  fieldsSpec: NaHangFieldsManifest = NAHANG_FIELDS_SPEC
): NaHangFieldParcelSpec | null {
  for (let i = 0; i < fieldsSpec.parcels.length; i++) {
    const p = fieldsSpec.parcels[i]
    const [minX, minZ, maxX, maxZ] = p.bboxXZ
    if (px < minX || px > maxX || pz < minZ || pz > maxZ) continue
    if (isPointInsidePolygonXZ(px, pz, p.verticesXZ)) return p
  }
  return null
}

function isPointInsideOrNearFloodedPaddy(
  px: number,
  pz: number,
  marginM: number,
  fieldsSpec: NaHangFieldsManifest = NAHANG_FIELDS_SPEC
): boolean {
  for (let i = 0; i < fieldsSpec.parcels.length; i++) {
    const p = fieldsSpec.parcels[i]
    const [minX, minZ, maxX, maxZ] = p.bboxXZ
    if (
      px < minX - marginM ||
      px > maxX + marginM ||
      pz < minZ - marginM ||
      pz > maxZ + marginM
    ) {
      continue
    }
    if (isPointInsidePolygonXZ(px, pz, p.verticesXZ)) return true
    if (marginM > 0.0 && distanceToPolygonEdgesXZ(px, pz, p.verticesXZ) < marginM) return true
  }
  return false
}

const BOTANICAL_INSTANCE_TINTS: Readonly<Record<GhibliDetailAssetId, readonly string[]>> = {
  ghibli_poppy_cosmos_tapestry: ['#ffffff', '#fffaf2', '#f7fdf0', '#fff5f2'],
  ghibli_daylily_clump: ['#ffffff', '#fff9ee', '#f6fce8'],
  ghibli_sunflower_cluster: ['#ffffff', '#fffbe8', '#f9fcea'],
  ghibli_weeping_willow: ['#ffffff', '#f8fde8', '#eef9e4'],
  ghibli_slender_cypress: ['#ffffff', '#eef8f0', '#f4fbf0'],
  ghibli_rice_seedling_row: ['#ffffff', '#f4fde8', '#ecfae8'],
  ghibli_countryside_utility_pole: ['#ffffff', '#faf5ee'],
  ghibli_flower_pond_islet_and_steps: ['#ffffff', '#f7fbf2'],
  vn_banana_grove_fruiting: ['#ffffff', '#f6fde8', '#eefae2'],
  vn_livistona_fan_palm: ['#ffffff', '#eef7eb', '#f5fbf0'],
  vn_papaya_fruiting_tree: ['#ffffff', '#f8fde9', '#fffbe8'],
}

function pickSubtleTint(assetId: GhibliDetailAssetId, idx: number): string {
  const list = BOTANICAL_INSTANCE_TINTS[assetId]
  return list[idx % list.length]
}

export function buildPoleCatenarySpans(
  poleLines: readonly GhibliUtilityPoleLineSpec[],
  polePlacements: readonly ExpandedDetailInstance[],
  overrideSocketsLocalXYZ?: readonly number[]
): ExpandedCatenarySpan[] {
  const spans: ExpandedCatenarySpan[] = []
  let globalPoleOffset = 0

  for (let lIdx = 0; lIdx < poleLines.length; lIdx++) {
    const line = poleLines[lIdx]
    const sockets =
      overrideSocketsLocalXYZ && overrideSocketsLocalXYZ.length >= 3
        ? overrideSocketsLocalXYZ
        : line.socketsLocalXYZ
    const socketCount = Math.floor(sockets.length / 3)
    const poleCount = line.poles.length

    for (let p = 0; p < poleCount - 1; p++) {
      const a = polePlacements[globalPoleOffset + p]
      const b = polePlacements[globalPoleOffset + p + 1]
      if (!a || !b) continue

      const cosA = Math.cos(a.yawRad)
      const sinA = Math.sin(a.yawRad)
      const cosB = Math.cos(b.yawRad)
      const sinB = Math.sin(b.yawRad)

      for (let s = 0; s < socketCount; s++) {
        const sx = sockets[s * 3]
        const sy = sockets[s * 3 + 1]
        const sz = sockets[s * 3 + 2]

        // Three.js RH rotation around +Y by yawRad:
        // x' = sx * cos(yaw) + sz * sin(yaw), z' = -sx * sin(yaw) + sz * cos(yaw)
        const p0: readonly [number, number, number] = [
          a.x + (sx * cosA + sz * sinA) * a.scale,
          a.y + sy * a.scale,
          a.z + (-sx * sinA + sz * cosA) * a.scale,
        ]
        const p1: readonly [number, number, number] = [
          b.x + (sx * cosB + sz * sinB) * b.scale,
          b.y + sy * b.scale,
          b.z + (-sx * sinB + sz * cosB) * b.scale,
        ]

        const spanLengthM = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
        const sagM = Math.max(
          line.minSagM,
          Math.min(line.maxSagM, spanLengthM * line.sagRatio + (s === 2 ? 0.08 : 0.0))
        )
        const midPoint: readonly [number, number, number] = [
          (p0[0] + p1[0]) * 0.5,
          (p0[1] + p1[1]) * 0.5 - sagM,
          (p0[2] + p1[2]) * 0.5,
        ]

        spans.push({
          lineId: line.id,
          poleFromIndex: globalPoleOffset + p,
          poleToIndex: globalPoleOffset + p + 1,
          socketIndex: s,
          p0,
          p1,
          midPoint,
          spanLengthM,
          sagM,
          wireRadiusM: line.wireRadiusM,
        })
      }
    }
    globalPoleOffset += poleCount
  }

  return spans
}

/**
 * Deterministically expands `ghibli_detail_placements.json` into concrete world transforms
 * and pole-to-pole catenary spans, enforcing road, bridge-deck, water, and building clearances.
 */
export function expandGhibliDetailPlacements(
  manifest: GhibliDetailPlacementManifest = SHARED_GHIBLI_DETAIL_PLACEMENTS,
  terrain?: NaHangTerrainAccess,
  qualityOptions?: {
    readonly qualityTier?: 'fast' | 'balanced' | 'high'
    readonly isCaptureMode?: boolean
  },
): ExpandedGhibliDetailSet {
  const byAsset: Record<GhibliDetailAssetId, ExpandedDetailInstance[]> = {
    ghibli_poppy_cosmos_tapestry: [],
    ghibli_daylily_clump: [],
    ghibli_sunflower_cluster: [],
    ghibli_weeping_willow: [],
    ghibli_slender_cypress: [],
    ghibli_rice_seedling_row: [],
    ghibli_countryside_utility_pole: [],
    ghibli_flower_pond_islet_and_steps: [],
    vn_banana_grove_fruiting: [],
    vn_livistona_fan_palm: [],
    vn_papaya_fruiting_tree: [],
  }

  const assetSpecs = new Map<GhibliDetailAssetId, GhibliDetailAssetSpec>()
  for (let i = 0; i < manifest.assets.length; i++) {
    assetSpecs.set(manifest.assets[i].id, manifest.assets[i])
  }

  const isDryAndClear = (px: number, pz: number, extraClearM: number): boolean => {
    if (isPointBlockedByManifestClearance(px, pz, manifest, extraClearM)) return false
    if (isPointInsideWaterAvoidCircles(px, pz, manifest.waterAvoidCircles)) return false
    if (isPointInsideOrNearFloodedPaddy(px, pz, 0.35)) return false
    if (terrain) {
      if (terrain.isReservoirWater(px, pz) || terrain.isTailraceWater(px, pz)) return false
      if (terrain.isStructureFootprint?.(px, pz)) return false
      if (terrain.getRoadDistance && terrain.getRoadDistance(px, pz) < 4.3 + extraClearM) {
        return false
      }
    }
    return true
  }

  const sampleGroundY = (px: number, pz: number, fallbackY: number): number => {
    return terrain ? terrain.getTerrainHeight(px, pz) : fallbackY
  }

  // 1. Expand compact botanical zones (poppy/cosmos tapestry, rice seedling rows, daylilies, sunflowers)
  for (let zIdx = 0; zIdx < manifest.botanicalZones.length; zIdx++) {
    const z = manifest.botanicalZones[zIdx]
    const spec = assetSpecs.get(z.assetId)
    const yEmbed = spec ? spec.yEmbedOffsetM : -0.03
    const bucket = byAsset[z.assetId]
    const rng = createMulberry32Rng(z.seed)
    let placed = 0

    if (z.mode === 'ring_cluster') {
      const maxAttempts = z.targetCount * 12
      const rInSq = z.innerRadiusM * z.innerRadiusM
      const rSpanSq = Math.max(0.01, z.outerRadiusM * z.outerRadiusM - rInSq)
      for (let attempt = 0; attempt < maxAttempts && placed < z.targetCount; attempt++) {
        const u1 = rng()
        const u2 = rng()
        const uYaw = rng()
        const uScale = rng()
        const ang = u1 * Math.PI * 2.0
        const rad = Math.sqrt(rInSq + u2 * rSpanSq)
        const px = z.centerX + Math.cos(ang) * rad
        const pz = z.centerZ + Math.sin(ang) * rad
        if (!isDryAndClear(px, pz, 0.25)) continue

        const py = sampleGroundY(px, pz, z.baseY) + yEmbed
        const scale = z.scaleMin + uScale * (z.scaleMax - z.scaleMin)
        bucket.push({
          assetId: z.assetId,
          sourceId: z.id,
          zoneTag: z.zoneTag,
          x: px,
          y: py,
          z: pz,
          yawRad: uYaw * Math.PI * 2.0,
          scale,
          tintHex: pickSubtleTint(z.assetId, bucket.length),
        })
        placed++
      }
    } else if (z.mode === 'roadside_border') {
      const pts = z.waypointsXZ
      const segLengths: number[] = []
      let totalLen = 0.0
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const len = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1])
        segLengths.push(len)
        totalLen += len
      }
      if (totalLen > 0.01) {
        const maxAttempts = z.targetCount * 12
        for (let attempt = 0; attempt < maxAttempts && placed < z.targetCount; attempt++) {
          const distAlong = rng() * totalLen
          const side = z.bothSides ? (rng() < 0.5 ? -1.0 : 1.0) : 1.0
          const lat = z.lateralOffsetMinM + rng() * (z.lateralOffsetMaxM - z.lateralOffsetMinM)
          const uYaw = rng()
          const uScale = rng()

          let acc = 0.0
          let segIdx = 0
          for (let s = 0; s < segLengths.length; s++) {
            if (distAlong <= acc + segLengths[s] || s === segLengths.length - 1) {
              segIdx = s
              break
            }
            acc += segLengths[s]
          }
          const segLen = Math.max(1e-4, segLengths[segIdx])
          const t = Math.max(0.0, Math.min(1.0, (distAlong - acc) / segLen))
          const ax = pts[segIdx * 2]
          const az = pts[segIdx * 2 + 1]
          const bx = pts[segIdx * 2 + 2]
          const bz = pts[segIdx * 2 + 3]
          const tx = (bx - ax) / segLen
          const tz = (bz - az) / segLen
          const nx = -tz * side
          const nz = tx * side
          const px = ax + (bx - ax) * t + nx * lat
          const pz = az + (bz - az) * t + nz * lat
          if (!isDryAndClear(px, pz, 0.25)) continue

          const py = sampleGroundY(px, pz, z.baseY) + yEmbed
          const scale = z.scaleMin + uScale * (z.scaleMax - z.scaleMin)
          bucket.push({
            assetId: z.assetId,
            sourceId: z.id,
            zoneTag: z.zoneTag,
            x: px,
            y: py,
            z: pz,
            yawRad: uYaw * Math.PI * 2.0,
            scale,
            tintHex: pickSubtleTint(z.assetId, bucket.length),
          })
          placed++
        }
      }
    } else if (z.mode === 'terrace_grid') {
      const cosY = Math.cos(z.yawRad)
      const sinY = Math.sin(z.yawRad)
      for (let r = 0; r < z.gridRows; r++) {
        for (let col = 0; col < z.gridCols; col++) {
          const jx = (rng() - 0.5) * 0.28
          const jz = (rng() - 0.5) * 0.28
          const uYaw = rng()
          const uScale = rng()
          const lx = (col - (z.gridCols - 1) * 0.5) * z.colSpacingM + jx
          const lz = (r - (z.gridRows - 1) * 0.5) * z.rowSpacingM + jz
          const px = z.centerX + lx * cosY + lz * sinY
          const pz = z.centerZ - lx * sinY + lz * cosY
          if (!isDryAndClear(px, pz, 0.25)) continue

          const py = sampleGroundY(px, pz, z.baseY) + yEmbed
          const scale = z.scaleMin + uScale * (z.scaleMax - z.scaleMin)
          bucket.push({
            assetId: z.assetId,
            sourceId: z.id,
            zoneTag: z.zoneTag,
            x: px,
            y: py,
            z: pz,
            yawRad: z.yawRad + (uYaw - 0.5) * 0.22,
            scale,
            tintHex: pickSubtleTint(z.assetId, bucket.length),
          })
          placed++
        }
      }
    } else if (z.mode === 'paddy_parcel_rows' && z.waypointsXZ.length >= 20) {
      // 5 upperRailXZ stations [0..9] + 5 lowerRailXZ stations [10..19] from `nahang_fields_spec.json`
      const wp = z.waypointsXZ
      const stationCount = Math.floor(wp.length / 4)
      const lowerOffset = stationCount * 2

      let parcelWaterY = z.baseY
      if (terrain) {
        let maxG = -Infinity
        for (let s = 0; s < stationCount; s++) {
          const ux0 = wp[s * 2]
          const uz0 = wp[s * 2 + 1]
          const lx0 = wp[lowerOffset + s * 2]
          const lz0 = wp[lowerOffset + s * 2 + 1]
          for (let k = 0; k <= 2; k++) {
            const fk = k * 0.5
            const gh = terrain.getTerrainHeight(ux0 + (lx0 - ux0) * fk, uz0 + (lz0 - uz0) * fk)
            if (gh > maxG) maxG = gh
          }
        }
        if (Number.isFinite(maxG)) {
          parcelWaterY = maxG + 0.07
        }
      }

      const thinBalancedPaddy =
        qualityOptions?.qualityTier === 'balanced' && !qualityOptions?.isCaptureMode
      const rawRows = Math.max(1, z.gridRows)
      const rawCols = Math.max(1, z.gridCols)
      const rows = thinBalancedPaddy ? Math.max(2, Math.round(rawRows * 0.62)) : rawRows
      const cols = thinBalancedPaddy ? Math.max(2, Math.round(rawCols * 0.62)) : rawCols
      for (let r = 0; r < rows; r++) {
        const baseV = rows === 1 ? 0.5 : 0.27 + (r / (rows - 1)) * 0.46
        for (let col = 0; col < cols; col++) {
          const baseU = cols === 1 ? 0.5 : 0.18 + (col / (cols - 1)) * 0.64
          const jU = (rng() - 0.5) * 0.03
          const jV = (rng() - 0.5) * 0.035
          const uYaw = rng()
          const uScale = rng()

          const fu = Math.max(0.16, Math.min(0.84, baseU + jU))
          const fv = Math.max(0.25, Math.min(0.75, baseV + jV))

          const sFloat = fu * (stationCount - 1)
          const s0 = Math.min(stationCount - 2, Math.max(0, Math.floor(sFloat)))
          const ft = sFloat - s0

          const uAx = wp[s0 * 2]
          const uAz = wp[s0 * 2 + 1]
          const uBx = wp[(s0 + 1) * 2]
          const uBz = wp[(s0 + 1) * 2 + 1]

          const lAx = wp[lowerOffset + s0 * 2]
          const lAz = wp[lowerOffset + s0 * 2 + 1]
          const lBx = wp[lowerOffset + (s0 + 1) * 2]
          const lBz = wp[lowerOffset + (s0 + 1) * 2 + 1]

          const topX = uAx + (uBx - uAx) * ft
          const topZ = uAz + (uBz - uAz) * ft
          const botX = lAx + (lBx - lAx) * ft
          const botZ = lAz + (lBz - lAz) * ft

          const px = topX + (botX - topX) * fv
          const pz = topZ + (botZ - topZ) * fv

          // Blend parcel chord tangent (z.yawRad) with local contour rail tangent so mạ non rows stay crisp & parallel to contourTangentXZ!
          const chordTx = Math.cos(z.yawRad)
          const chordTz = -Math.sin(z.yawRad)
          let rTx = (uBx - uAx) * (1.0 - fv) + (lBx - lAx) * fv
          let rTz = (uBz - uAz) * (1.0 - fv) + (lBz - lAz) * fv
          const rLen = Math.hypot(rTx, rTz)
          if (rLen > 1e-4) {
            rTx /= rLen
            rTz /= rLen
            if (rTx * chordTx + rTz * chordTz < 0.0) {
              rTx = -rTx
              rTz = -rTz
            }
          } else {
            rTx = chordTx
            rTz = chordTz
          }
          const mixTx = chordTx * 0.68 + rTx * 0.32
          const mixTz = chordTz * 0.68 + rTz * 0.32
          const localYaw =
            Math.hypot(mixTx, mixTz) > 1e-4 ? Math.atan2(-mixTz, mixTx) : z.yawRad

          const scale = z.scaleMin + uScale * (z.scaleMax - z.scaleMin)
          // Seat roots (-0.09m) into submerged puddled loam while 0.33m emerald blades rise cleanly above mirror water!
          const py = parcelWaterY - 0.05

          bucket.push({
            assetId: z.assetId,
            sourceId: z.id,
            zoneTag: z.zoneTag,
            x: px,
            y: py,
            z: pz,
            yawRad: localYaw + (uYaw - 0.5) * 0.08,
            scale,
            scaleXZ: thinBalancedPaddy ? scale * 1.22 : undefined,
            scaleY: thinBalancedPaddy ? scale : undefined,
            tintHex: pickSubtleTint(z.assetId, bucket.length),
          })
          placed++
        }
      }
    }
  }

  // 2. Curated Hero Placements (18 weeping willows, 28 slender cypresses, 12 flower islets & waterfront stone steps)
  for (let hIdx = 0; hIdx < manifest.heroPlacements.length; hIdx++) {
    const h = manifest.heroPlacements[hIdx]
    const bucket = byAsset[h.assetId]
    let resolvedY = h.groundY
    if (terrain) {
      if (h.seatingMode === 'water_surface') {
        if (terrain.isReservoirWater(h.x, h.z)) {
          resolvedY = terrain.reservoirWaterY
        } else if (terrain.isTailraceWater(h.x, h.z)) {
          resolvedY = terrain.tailraceWaterY
        }
      } else {
        resolvedY = terrain.getTerrainHeight(h.x, h.z)
      }
    }
    bucket.push({
      assetId: h.assetId,
      sourceId: h.id,
      zoneTag: h.zoneTag,
      x: h.x,
      y: resolvedY + h.yOffsetM,
      z: h.z,
      yawRad: h.yawRad,
      scale: h.scale,
      tintHex: pickSubtleTint(h.assetId, bucket.length),
    })
  }

  // 3. Connected Countryside Utility Pole Corridors (14 poles + 3-wire sagging catenary spans)
  const poleBucket = byAsset.ghibli_countryside_utility_pole
  for (let lIdx = 0; lIdx < manifest.utilityPoleLines.length; lIdx++) {
    const line = manifest.utilityPoleLines[lIdx]
    for (let pIdx = 0; pIdx < line.poles.length; pIdx++) {
      const pole = line.poles[pIdx]
      const baseY = terrain ? terrain.getTerrainHeight(pole.x, pole.z) : pole.groundY
      poleBucket.push({
        assetId: 'ghibli_countryside_utility_pole',
        sourceId: pole.poleId,
        zoneTag: line.id,
        x: pole.x,
        y: baseY + pole.yOffsetM,
        z: pole.z,
        yawRad: pole.yawRad,
        scale: pole.scale,
        tintHex: pickSubtleTint('ghibli_countryside_utility_pole', poleBucket.length),
      })
    }
  }

  const catenarySpans = buildPoleCatenarySpans(manifest.utilityPoleLines, poleBucket)

  const botanicalTotal =
    byAsset.ghibli_poppy_cosmos_tapestry.length +
    byAsset.ghibli_daylily_clump.length +
    byAsset.ghibli_sunflower_cluster.length +
    byAsset.ghibli_rice_seedling_row.length
  const willows = byAsset.ghibli_weeping_willow.length
  const cypresses = byAsset.ghibli_slender_cypress.length
  const bananaGroves = byAsset.vn_banana_grove_fruiting.length
  const livistonaPalms = byAsset.vn_livistona_fan_palm.length
  const papayaTrees = byAsset.vn_papaya_fruiting_tree.length
  const utilityPoles = byAsset.ghibli_countryside_utility_pole.length
  const pondIslets = byAsset.ghibli_flower_pond_islet_and_steps.length

  return {
    byAsset,
    catenarySpans,
    counts: {
      botanicalTotal,
      willows,
      cypresses,
      bananaGroves,
      livistonaPalms,
      papayaTrees,
      utilityPoles,
      pondIslets,
      catenarySpans: catenarySpans.length,
      totalInstances:
        botanicalTotal +
        willows +
        cypresses +
        bananaGroves +
        livistonaPalms +
        papayaTrees +
        utilityPoles +
        pondIslets,
    },
  }
}

// ============================================================================
// Kazuo Oga Palette Atlas Fallback & Procedural Prototype Builders (for jsdom / pre-GLB hydration)
// ============================================================================

// Matches tools/dcc_blender/generate_clean_glb_kit.py 4x4 top-left (v=0 at row 0) swatch layout + floral sub-cells
const FALLBACK_ATLAS_SWATCHES_HEX = [
  '#8bc44a', '#a6cf52', '#348552', '#b9e35b',
  '#d8d0be', '#8e938d', '#5e412c', '#c7a263',
  '#b89655', '#b85c3e', '#d9922e', '#4d5d6b',
  '#293b63', '#b83232', '#eac09e', '#ffb65c',
] as const

const SWATCH_TOP_LEFT_UV: Readonly<Record<string, readonly [number, number]>> = {
  spring_meadow: [0.125, 0.125],
  golden_chartreuse: [0.375, 0.125],
  deep_viridian: [0.625, 0.125],
  backlit_foliage: [0.875, 0.125],
  weathered_concrete: [0.125, 0.375],
  karst_limestone: [0.375, 0.375],
  dark_teak_timber: [0.625, 0.375],
  warm_bamboo: [0.875, 0.375],
  palm_thatch: [0.125, 0.625],
  terracotta_roof: [0.375, 0.625],
  industrial_ochre: [0.625, 0.625],
  oxide_steel: [0.875, 0.625],
  tay_indigo_cloth: [0.125, 0.875],
  dao_crimson_trim: [0.375, 0.875],
  warm_skin_tone: [0.625, 0.875],
  lantern_amber: [0.875, 0.875],
}

function createProceduralFallbackPaletteAtlas(): THREE.DataTexture {
  const size = 64
  const cell = size / 4
  const data = new Uint8Array(size * size * 4)
  const tmpCol = new THREE.Color()

  for (let idx = 0; idx < FALLBACK_ATLAS_SWATCHES_HEX.length; idx++) {
    const col = idx % 4
    const row = Math.floor(idx / 4)
    tmpCol.set(FALLBACK_ATLAS_SWATCHES_HEX[idx])
    const r8 = Math.round(tmpCol.r * 255)
    const g8 = Math.round(tmpCol.g * 255)
    const b8 = Math.round(tmpCol.b * 255)
    for (let y = row * cell; y < (row + 1) * cell; y++) {
      for (let x = col * cell; x < (col + 1) * cell; x++) {
        const p = (y * size + x) * 4
        data[p] = r8
        data[p + 1] = g8
        data[p + 2] = b8
        data[p + 3] = 255
      }
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.flipY = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

interface ProtoAccum {
  positions: number[]
  normals: number[]
  uvs: number[]
  color0: number[] // [AO, 0.0, windPhase, tipFlutter]
  indices: number[]
}

function createProtoAccum(): ProtoAccum {
  return { positions: [], normals: [], uvs: [], color0: [], indices: [] }
}

function appendCurvedRibbon(
  acc: ProtoAccum,
  root: readonly [number, number, number],
  tip: readonly [number, number, number],
  archY: number,
  baseHalfW: number,
  tipHalfW: number,
  segments: number,
  swatch: keyof typeof SWATCH_TOP_LEFT_UV,
  windPhase: number,
  tipFlutterMax: number
): void {
  const [ux, uy] = SWATCH_TOP_LEFT_UV[swatch]
  const dx = tip[0] - root[0]
  const dz = tip[2] - root[2]
  const horizLen = Math.hypot(dx, dz) || 1.0
  const px = (-dz / horizLen)
  const pz = (dx / horizLen)
  const baseV = acc.positions.length / 3

  for (let s = 0; s <= segments; s++) {
    const t = s / segments
    const cx = root[0] + dx * t
    const cy = root[1] + (tip[1] - root[1]) * t + Math.sin(t * Math.PI) * archY
    const cz = root[2] + dz * t
    const hw = baseHalfW + (tipHalfW - baseHalfW) * t
    const flutter = cy <= 0.001 ? 0.0 : t * t * tipFlutterMax
    const ao = 0.55 + 0.45 * t

    // Spherized upward Kazuo Oga normal so blades never facet sharply
    const nx = (dx / horizLen) * 0.22
    const ny = 0.95
    const nz = (dz / horizLen) * 0.22
    const nLen = Math.hypot(nx, ny, nz)

    acc.positions.push(cx - px * hw, cy, cz - pz * hw, cx + px * hw, cy, cz + pz * hw)
    acc.normals.push(nx / nLen, ny / nLen, nz / nLen, nx / nLen, ny / nLen, nz / nLen)
    acc.uvs.push(ux - 0.02, uy, ux + 0.02, uy)
    acc.color0.push(ao, 0.0, windPhase, flutter, ao, 0.0, windPhase, flutter)
  }

  for (let s = 0; s < segments; s++) {
    const i0 = baseV + s * 2
    const i1 = i0 + 1
    const i2 = i0 + 2
    const i3 = i0 + 3
    // Double-sided ribbon triangles so all viewing angles stay lush
    acc.indices.push(i0, i1, i3, i0, i3, i2, i0, i3, i1, i0, i2, i3)
  }
}

function appendTaperedCylinder(
  acc: ProtoAccum,
  cx: number,
  y0: number,
  y1: number,
  cz: number,
  r0: number,
  r1: number,
  sectors: number,
  swatch: keyof typeof SWATCH_TOP_LEFT_UV,
  windPhase: number,
  topFlutter: number
): void {
  const [ux, uy] = SWATCH_TOP_LEFT_UV[swatch]
  const baseV = acc.positions.length / 3
  for (let ring = 0; ring <= 1; ring++) {
    const y = ring === 0 ? y0 : y1
    const r = ring === 0 ? r0 : r1
    const flutter = y <= 0.001 ? 0.0 : ring * topFlutter
    const ao = ring === 0 ? 0.52 : 0.92
    for (let s = 0; s <= sectors; s++) {
      const ang = (s / sectors) * Math.PI * 2.0
      const ca = Math.cos(ang)
      const sa = Math.sin(ang)
      acc.positions.push(cx + ca * r, y, cz + sa * r)
      acc.normals.push(ca, 0.18, sa)
      acc.uvs.push(ux, uy)
      acc.color0.push(ao, 0.0, windPhase, flutter)
    }
  }
  const stride = sectors + 1
  for (let s = 0; s < sectors; s++) {
    const i0 = baseV + s
    const i1 = i0 + 1
    const i2 = i0 + stride + 1
    const i3 = i0 + stride
    acc.indices.push(i0, i3, i2, i0, i2, i1)
  }
}

function appendCrownEllipsoid(
  acc: ProtoAccum,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  rings: number,
  sectors: number,
  swatch: keyof typeof SWATCH_TOP_LEFT_UV,
  windPhase: number,
  flutterMax: number
): void {
  const [ux, uy] = SWATCH_TOP_LEFT_UV[swatch]
  const baseV = acc.positions.length / 3
  for (let r = 0; r <= rings; r++) {
    const vAng = (r / rings) * Math.PI
    const sinV = Math.sin(vAng)
    const cosV = Math.cos(vAng)
    for (let s = 0; s <= sectors; s++) {
      const uAng = (s / sectors) * Math.PI * 2.0
      const dx = sinV * Math.cos(uAng)
      const dy = cosV
      const dz = sinV * Math.sin(uAng)
      const px = cx + dx * rx
      const py = cy + dy * ry
      const pz = cz + dz * rz
      const nx = 0.75 * dx
      const ny = 0.75 * dy + 0.25
      const nz = 0.75 * dz
      const nLen = Math.max(1e-5, Math.hypot(nx, ny, nz))
      const ao = Math.max(0.42, Math.min(1.0, 0.62 + 0.38 * dy))
      const flutter = py <= 0.001 ? 0.0 : flutterMax * Math.max(0.15, sinV)
      acc.positions.push(px, py, pz)
      acc.normals.push(nx / nLen, ny / nLen, nz / nLen)
      acc.uvs.push(ux, uy)
      acc.color0.push(ao, 0.0, windPhase, flutter)
    }
  }
  const stride = sectors + 1
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < sectors; s++) {
      const i0 = baseV + r * stride + s
      const i1 = i0 + 1
      const i2 = i0 + stride + 1
      const i3 = i0 + stride
      acc.indices.push(i0, i3, i2, i0, i2, i1)
    }
  }
}

function finalizeProtoGeometry(acc: ProtoAccum, name: string): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry()
  geom.name = name
  geom.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uvs, 2))
  geom.setAttribute('aGhibliColor0', new THREE.Float32BufferAttribute(acc.color0, 4))
  geom.setIndex(acc.indices)
  geom.computeBoundingBox()
  geom.computeBoundingSphere()
  return geom
}

function createProceduralDetailPrototype(assetId: GhibliDetailAssetId): THREE.BufferGeometry {
  const acc = createProtoAccum()
  switch (assetId) {
    case 'ghibli_poppy_cosmos_tapestry': {
      const blossomSwatches: Array<keyof typeof SWATCH_TOP_LEFT_UV> = [
        'dao_crimson_trim',
        'terracotta_roof',
        'lantern_amber',
        'tay_indigo_cloth',
        'weathered_concrete',
      ]
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2.0
        const rad = 0.18 + (i % 3) * 0.24
        const hx = Math.cos(ang) * rad
        const hz = Math.sin(ang) * rad
        const hy = 0.36 + (i % 4) * 0.08
        const phase = (i * 0.13) % 1.0
        appendCurvedRibbon(acc, [hx * 0.5, 0.0, hz * 0.5], [hx, hy, hz], 0.05, 0.022, 0.008, 3, 'spring_meadow', phase, 0.85)
        appendCrownEllipsoid(acc, hx, hy + 0.02, hz, 0.09, 0.05, 0.09, 3, 5, blossomSwatches[i % blossomSwatches.length], phase, 0.98)
      }
      break
    }
    case 'ghibli_daylily_clump': {
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2.0
        appendCurvedRibbon(
          acc,
          [0.0, 0.0, 0.0],
          [Math.cos(ang) * 0.42, 0.24, Math.sin(ang) * 0.42],
          0.16,
          0.032,
          0.006,
          4,
          'spring_meadow',
          (i * 0.17) % 1.0,
          0.8
        )
      }
      for (let f = 0; f < 5; f++) {
        const ang = (f / 5) * Math.PI * 2.0 + 0.3
        const tx = Math.cos(ang) * 0.22
        const tz = Math.sin(ang) * 0.22
        const ty = 0.56 + (f % 2) * 0.09
        const ph = (f * 0.21) % 1.0
        appendCurvedRibbon(acc, [0.0, 0.0, 0.0], [tx, ty, tz], 0.04, 0.016, 0.01, 3, 'deep_viridian', ph, 0.9)
        appendCrownEllipsoid(acc, tx, ty + 0.03, tz, 0.085, 0.065, 0.085, 3, 6, 'industrial_ochre', ph, 1.0)
      }
      break
    }
    case 'ghibli_sunflower_cluster': {
      for (let s = 0; s < 3; s++) {
        const ox = (s - 1) * 0.24
        const oz = (s % 2 === 0 ? 1 : -1) * 0.12
        const h = 1.45 + s * 0.16
        const ph = (s * 0.31) % 1.0
        appendTaperedCylinder(acc, ox, -0.15, h, oz, 0.032, 0.018, 6, 'deep_viridian', ph, 0.72)
        appendCrownEllipsoid(acc, ox, h + 0.04, oz + 0.04, 0.20, 0.18, 0.06, 4, 8, 'lantern_amber', ph, 0.95)
        appendCrownEllipsoid(acc, ox, h + 0.04, oz + 0.08, 0.09, 0.08, 0.04, 3, 6, 'dark_teak_timber', ph, 0.95)
      }
      break
    }
    case 'ghibli_weeping_willow': {
      appendTaperedCylinder(acc, 0.0, -2.5, 4.4, 0.0, 0.46, 0.24, 8, 'dark_teak_timber', 0.0, 0.05)
      appendCrownEllipsoid(acc, 0.0, 5.4, 0.0, 2.8, 1.9, 2.8, 5, 9, 'golden_chartreuse', 0.25, 0.45)
      for (let c = 0; c < 12; c++) {
        const ang = (c / 12) * Math.PI * 2.0
        const rx = Math.cos(ang) * 2.35
        const rz = Math.sin(ang) * 2.35
        appendCurvedRibbon(
          acc,
          [rx * 0.78, 5.1, rz * 0.78],
          [rx * 1.06, 1.45, rz * 1.06],
          0.12,
          0.22,
          0.08,
          4,
          'backlit_foliage',
          (c * 0.19) % 1.0,
          1.0
        )
      }
      break
    }
    case 'ghibli_slender_cypress': {
      // Authentic Vietnamese Cây Cau (Areca catechu betel-nut palm): slender ringed trunk, jade crownshaft & arched fronds
      appendTaperedCylinder(acc, 0.0, -2.0, 6.8, 0.0, 0.16, 0.10, 7, 'weathered_concrete', 0.0, 0.04)
      appendTaperedCylinder(acc, 0.0, 6.75, 7.85, 0.0, 0.12, 0.14, 7, 'deep_viridian', 0.05, 0.10)
      appendCrownEllipsoid(acc, 0.16, 6.65, 0.06, 0.22, 0.28, 0.20, 3, 6, 'lantern_amber', 0.18, 0.25)
      for (let f = 0; f < 9; f++) {
        const ang = (f / 9) * Math.PI * 2.0
        const rx = Math.cos(ang) * 1.95
        const rz = Math.sin(ang) * 1.95
        appendCurvedRibbon(
          acc,
          [0.0, 7.75, 0.0],
          [rx, 7.15 + (f % 3) * 0.32, rz],
          0.62,
          0.20,
          0.04,
          4,
          f % 2 === 0 ? 'spring_meadow' : 'deep_viridian',
          (f * 0.17) % 1.0,
          0.92
        )
      }
      break
    }
    case 'vn_banana_grove_fruiting': {
      // Clumping Vietnamese Banana Grove (Bụi Chuối Tiêu): 3 staggered green pseudostems, 12 paddle fronds, banana bunch & crimson bắp chuối
      const stems = [
        [0.0, 0.0, 3.65, 0.15, 0.11],
        [-0.38, 0.28, 2.75, 0.12, 0.09],
        [0.34, -0.26, 2.05, 0.10, 0.075],
      ] as const
      for (let s = 0; s < stems.length; s++) {
        const [sx, sz, sh, r0, r1] = stems[s]
        appendTaperedCylinder(acc, sx, -1.6, sh, sz, r0, r1, 7, 'spring_meadow', s * 0.23, 0.08)
        const frondCount = s === 0 ? 6 : 3
        for (let f = 0; f < frondCount; f++) {
          const ang = (f / frondCount) * Math.PI * 2.0 + s * 0.85
          const reach = (1.65 + (f % 2) * 0.42) * (sh / 3.65)
          appendCurvedRibbon(
            acc,
            [sx, sh - 0.08, sz],
            [sx + Math.cos(ang) * reach, sh - 0.35 + (f % 3) * 0.22, sz + Math.sin(ang) * reach],
            0.55,
            0.28,
            0.12,
            4,
            f % 2 === 0 ? 'backlit_foliage' : 'spring_meadow',
            ((s * 5 + f) * 0.13) % 1.0,
            1.0
          )
        }
      }
      // Hanging golden-green banana bunch (buồng chuối) + crimson-burgundy flower bell (bắp chuối)
      appendCrownEllipsoid(acc, 0.32, 3.12, 0.18, 0.20, 0.34, 0.20, 4, 6, 'golden_chartreuse', 0.4, 0.45)
      appendCrownEllipsoid(acc, 0.38, 2.62, 0.22, 0.11, 0.20, 0.11, 3, 6, 'dao_crimson_trim', 0.4, 0.65)
      break
    }
    case 'vn_livistona_fan_palm': {
      // Tuyên Quang Cây Cọ Fan Palm: textured dark-teak trunk + 14-frond spherical fan rosette
      appendTaperedCylinder(acc, 0.0, -1.8, 6.2, 0.0, 0.22, 0.14, 8, 'dark_teak_timber', 0.0, 0.05)
      appendCrownEllipsoid(acc, 0.0, 6.35, 0.0, 0.65, 0.55, 0.65, 3, 7, 'deep_viridian', 0.12, 0.25)
      for (let f = 0; f < 14; f++) {
        const ang = (f / 14) * Math.PI * 2.0
        const elev = f < 7 ? 0.55 : -0.18
        const reach = f < 7 ? 1.55 : 1.85
        appendCurvedRibbon(
          acc,
          [0.0, 6.25, 0.0],
          [Math.cos(ang) * reach, 6.25 + elev, Math.sin(ang) * reach],
          0.34,
          0.14,
          0.38,
          3,
          f % 2 === 0 ? 'spring_meadow' : 'deep_viridian',
          (f * 0.11) % 1.0,
          0.88
        )
      }
      break
    }
    case 'vn_papaya_fruiting_tree': {
      // Homestead Fruiting Papaya Tree (Cây Đu Đủ): tapered trunk, cluster of golden-amber papayas & star umbrella of palmate leaves
      appendTaperedCylinder(acc, 0.0, -1.2, 3.6, 0.0, 0.13, 0.075, 7, 'palm_thatch', 0.0, 0.06)
      for (let p = 0; p < 6; p++) {
        const ang = (p / 6) * Math.PI * 2.0
        appendCrownEllipsoid(
          acc,
          Math.cos(ang) * 0.13,
          3.25 + (p % 2) * 0.14,
          Math.sin(ang) * 0.13,
          0.09,
          0.14,
          0.09,
          3,
          6,
          p % 2 === 0 ? 'lantern_amber' : 'golden_chartreuse',
          0.2,
          0.18
        )
      }
      for (let l = 0; l < 10; l++) {
        const ang = (l / 10) * Math.PI * 2.0
        appendCurvedRibbon(
          acc,
          [0.0, 3.55, 0.0],
          [Math.cos(ang) * 1.15, 3.65 + (l % 2) * 0.24, Math.sin(ang) * 1.15],
          0.22,
          0.08,
          0.26,
          3,
          l % 2 === 0 ? 'spring_meadow' : 'backlit_foliage',
          (l * 0.19) % 1.0,
          0.90
        )
      }
      break
    }
    case 'ghibli_rice_seedling_row': {
      for (let c = 0; c < 8; c++) {
        const cx = (c - 3.5) * 0.19
        const ph = (c * 0.14) % 1.0
        for (let b = 0; b < 4; b++) {
          const ang = (b / 4) * Math.PI * 2.0 + c * 0.5
          appendCurvedRibbon(
            acc,
            [cx, -0.04, 0.0],
            [cx + Math.cos(ang) * 0.09, 0.36, Math.sin(ang) * 0.09],
            0.04,
            0.015,
            0.004,
            3,
            'spring_meadow',
            ph,
            0.92
          )
        }
      }
      break
    }
    case 'ghibli_countryside_utility_pole': {
      appendTaperedCylinder(acc, 0.0, -2.5, 7.8, 0.0, 0.15, 0.10, 8, 'dark_teak_timber', 0.0, 0.0)
      // Cross-arms matching WireSocket_0 (-0.72, 7.32, 0), WireSocket_1 (0.72, 7.32, 0), WireSocket_2 (0, 6.52, 0.14)
      appendCrownEllipsoid(acc, 0.0, 7.24, 0.0, 0.88, 0.06, 0.07, 2, 6, 'warm_bamboo', 0.0, 0.0)
      appendCrownEllipsoid(acc, 0.0, 6.44, 0.08, 0.42, 0.05, 0.07, 2, 6, 'warm_bamboo', 0.0, 0.0)
      appendTaperedCylinder(acc, -0.72, 7.26, 7.38, 0.0, 0.035, 0.028, 6, 'weathered_concrete', 0.0, 0.0)
      appendTaperedCylinder(acc, 0.72, 7.26, 7.38, 0.0, 0.035, 0.028, 6, 'weathered_concrete', 0.0, 0.0)
      appendTaperedCylinder(acc, 0.0, 6.46, 6.58, 0.14, 0.035, 0.028, 6, 'weathered_concrete', 0.0, 0.0)
      break
    }
    case 'ghibli_flower_pond_islet_and_steps': {
      appendTaperedCylinder(acc, 0.0, -2.0, 0.22, 0.0, 1.35, 1.12, 8, 'karst_limestone', 0.0, 0.0)
      appendCrownEllipsoid(acc, 0.0, 0.34, 0.0, 1.05, 0.26, 0.92, 4, 8, 'spring_meadow', 0.15, 0.15)
      appendCrownEllipsoid(acc, -0.25, 0.56, 0.12, 0.24, 0.12, 0.24, 3, 6, 'dao_crimson_trim', 0.35, 0.55)
      appendCrownEllipsoid(acc, 0.28, 0.54, -0.14, 0.22, 0.11, 0.22, 3, 6, 'lantern_amber', 0.62, 0.55)
      break
    }
  }
  return finalizeProtoGeometry(acc, `Procedural_${assetId}`)
}

/**
 * Lightweight 12-48 tri rounded/crossed gouache LOD1 prototypes for dense botanical scatter
 * (`poppy_cosmos`, `daylily`, `sunflower_cluster`, `rice_seedling_row`) and high-poly tropical `.glb`s
 * (`vn_banana_grove_fruiting` 1,740t, `vn_livistona_fan_palm` 1,238t, `vn_papaya_fruiting_tree` 1,079t)
 * swapped cleanly by nearest-edge distance so foreground keeps 100% GLB detail while slashing distant tris.
 */
function createBotanicalLod1Prototype(assetId: GhibliDetailAssetId): THREE.BufferGeometry | null {
  if (
    assetId !== 'ghibli_poppy_cosmos_tapestry' &&
    assetId !== 'ghibli_daylily_clump' &&
    assetId !== 'ghibli_sunflower_cluster' &&
    assetId !== 'ghibli_rice_seedling_row' &&
    assetId !== 'vn_banana_grove_fruiting' &&
    assetId !== 'vn_livistona_fan_palm' &&
    assetId !== 'vn_papaya_fruiting_tree'
  ) {
    return null
  }
  const acc = createProtoAccum()
  if (assetId === 'ghibli_poppy_cosmos_tapestry') {
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI
      const r = 0.56
      appendCurvedRibbon(
        acc,
        [-Math.cos(ang) * r, 0.0, -Math.sin(ang) * r],
        [Math.cos(ang) * r, 0.62, Math.sin(ang) * r],
        0.18,
        0.48,
        0.42,
        1,
        i === 0 ? 'spring_meadow' : i === 1 ? 'dao_crimson_trim' : 'lantern_amber',
        i * 0.31,
        0.85
      )
    }
  } else if (assetId === 'ghibli_daylily_clump') {
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI + 0.25
      const r = 0.36
      appendCurvedRibbon(
        acc,
        [-Math.cos(ang) * r, 0.0, -Math.sin(ang) * r],
        [Math.cos(ang) * r, 0.54, Math.sin(ang) * r],
        0.14,
        0.34,
        0.26,
        1,
        i === 0 ? 'spring_meadow' : 'lantern_amber',
        i * 0.29,
        0.82
      )
    }
  } else if (assetId === 'ghibli_sunflower_cluster') {
    // 2 crossed foliage stalks + 2 golden disc blossoms (~28 tris vs 776 GLB tris)
    for (let i = 0; i < 2; i++) {
      const offX = (i - 0.5) * 0.32
      appendCurvedRibbon(
        acc,
        [offX - 0.22, 0.0, 0.0],
        [offX + 0.22, 1.38 + i * 0.14, 0.0],
        0.12,
        0.28,
        0.18,
        1,
        'spring_meadow',
        i * 0.37,
        0.72
      )
      appendCrownEllipsoid(
        acc,
        offX,
        1.42 + i * 0.14,
        0.04,
        0.24,
        0.22,
        0.12,
        2,
        5,
        'lantern_amber',
        i * 0.41,
        0.65
      )
    }
  } else if (assetId === 'vn_banana_grove_fruiting') {
    // Tapered pseudostem + 4 broad arching paddle fronds (~44 tris vs 1,740 GLB tris)
    appendTaperedCylinder(acc, 0.0, 0.0, 2.5, 0.0, 0.24, 0.14, 5, 'deep_viridian', 0.12, 0.15)
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.35
      appendCurvedRibbon(
        acc,
        [Math.cos(ang) * 0.12, 2.35, Math.sin(ang) * 0.12],
        [Math.cos(ang) * 1.95, 2.15, Math.sin(ang) * 1.95],
        0.72,
        0.58,
        0.34,
        1,
        i % 2 === 0 ? 'spring_meadow' : 'deep_viridian',
        i * 0.23,
        0.92
      )
    }
  } else if (assetId === 'vn_livistona_fan_palm') {
    // Slender palm trunk + 5 sunlit fan-frond cards (~48 tris vs 1,238 GLB tris)
    appendTaperedCylinder(acc, 0.0, 0.0, 4.6, 0.0, 0.19, 0.11, 5, 'dark_teak_timber', 0.1, 0.1)
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.2
      appendCurvedRibbon(
        acc,
        [Math.cos(ang) * 0.1, 4.45, Math.sin(ang) * 0.1],
        [Math.cos(ang) * 1.65, 4.25, Math.sin(ang) * 1.65],
        0.62,
        0.78,
        0.48,
        1,
        'spring_meadow',
        i * 0.19,
        0.88
      )
    }
  } else if (assetId === 'vn_papaya_fruiting_tree') {
    // Slender trunk + rounded leafy umbrella crown (~44 tris vs 1,079 GLB tris)
    appendTaperedCylinder(acc, 0.0, 0.0, 2.8, 0.0, 0.15, 0.09, 5, 'warm_bamboo', 0.1, 0.1)
    appendCrownEllipsoid(acc, 0.0, 3.05, 0.0, 1.15, 0.65, 1.15, 3, 6, 'spring_meadow', 0.2, 0.85)
  } else {
    // ghibli_rice_seedling_row: 3 lightweight emerald ribbon tufts across the row
    for (let i = 0; i < 3; i++) {
      const cx = (i - 1) * 0.34
      appendCurvedRibbon(
        acc,
        [cx, -0.04, -0.06],
        [cx + 0.04, 0.36, 0.06],
        0.05,
        0.26,
        0.14,
        1,
        'spring_meadow',
        i * 0.27,
        0.92
      )
    }
  }
  return finalizeProtoGeometry(acc, `ProceduralLod1_${assetId}`)
}

// ============================================================================
// Kazuo Oga Gouache + GHIBLI_WIND_GLSL + uInteractorPos Material Builder
// ============================================================================

function createSharedDetailGouacheMaterial(opts: {
  name: string
  atlasMap: THREE.Texture
  sharedUniforms: GhibliShaderUniforms
  swayAmplitudeM: number
  enableInteractorParting: boolean
  isBotanicalOrTree: boolean
  doubleSided: boolean
}): THREE.MeshStandardMaterial {
  const material = createGhibliGouacheMaterial({
    name: opts.name,
    color: '#ffffff',
    map: opts.atlasMap,
    roughness: 0.82,
    metalness: 0.02,
    vertexColors: false,
    side: opts.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    sharedUniforms: opts.sharedUniforms,
    brushScale: 0.52,
    brushStrength: 0.065,
    terminatorWarmth: 0.22,
    shadowCoolTint: 0.26,
  })

  const baseOnBeforeCompile = material.onBeforeCompile.bind(material)
  const baseCacheKey = material.customProgramCacheKey.bind(material)

  const swayAmp = opts.swayAmplitudeM
  const enableParting = opts.enableInteractorParting ? 1.0 : 0.0
  const sssStrength = opts.isBotanicalOrTree ? 0.28 : 0.0

  // All per-asset parameters (`uDetailSwayAmp`, `uDetailEnableParting`, `uDetailSssStrength`) are
  // uniforms, NOT shader #defines — omit them from cache key so 12 assets share 2 WebGL programs!
  material.customProgramCacheKey = () => `${baseCacheKey()}_ghibli_detail_kit_v1`

  material.onBeforeCompile = (shader, renderer) => {
    baseOnBeforeCompile(shader, renderer)
    shader.uniforms.uDetailSwayAmp = { value: swayAmp }
    shader.uniforms.uDetailEnableParting = { value: enableParting }
    shader.uniforms.uDetailSssStrength = { value: sssStrength }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec4 aGhibliColor0;
        varying vec4 vGhibliColor0;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        uniform vec4 uInteractorPos;
        uniform float uDetailSwayAmp;
        uniform float uDetailEnableParting;
        ${GHIBLI_WIND_GLSL}
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vGhibliColor0 = aGhibliColor0;
        {
          float tipFlutter = clamp(aGhibliColor0.a, 0.0, 1.0);
          float windPhase = aGhibliColor0.b;
          if (tipFlutter > 0.001 && (uDetailSwayAmp > 0.001 || uDetailEnableParting > 0.5)) {
            mat4 instMat = mat4(1.0);
            #ifdef USE_INSTANCING
              instMat = instanceMatrix;
            #endif
            mat4 worldM = modelMatrix * instMat;
            vec3 instOriginWS = worldM[3].xyz;
            vec3 vertWS = (worldM * vec4(transformed, 1.0)).xyz;

            vec2 wDir = normalize(length(uWindDir) > 0.0001 ? uWindDir : vec2(0.82, 0.57));
            vec2 crossDir = vec2(-wDir.y, wDir.x);

            float gust = sampleTravelingWindGust(instOriginWS.xz, uTime + windPhase * 0.65, wDir, uWindStrength);
            float sheen = sampleGhibliWindSheen(instOriginWS.xz, uTime, wDir, uWindStrength);
            vGhibliColor0.y = sheen;

            vec3 worldDisp = vec3(0.0);
            if (uDetailSwayAmp > 0.001) {
              float flutterWave = sin(uTime * 5.2 + windPhase * 19.4 + dot(instOriginWS.xz, vec2(0.41, -0.37)))
                * 0.055 * (0.30 + 0.70 * sheen) * tipFlutter;
              float crossSway = cos(uTime * 2.8 + windPhase * 12.6 + instOriginWS.x * 0.19)
                * 0.045 * gust * tipFlutter;
              float mainReach = gust * uDetailSwayAmp * tipFlutter + flutterWave;
              vec2 horizWind = wDir * mainReach + crossDir * crossSway;
              worldDisp.xz += horizWind;
              worldDisp.y -= length(horizWind) * 0.20 * tipFlutter;
            }

            if (uDetailEnableParting > 0.5 && uInteractorPos.w > 0.05) {
              vec2 toVertXZ = vertWS.xz - uInteractorPos.xz;
              float distXZ = length(toVertXZ);
              float vertProx = smoothstep(3.2, 0.75, abs(instOriginWS.y - uInteractorPos.y));
              if (distXZ < uInteractorPos.w && vertProx > 0.001) {
                float partFactor = smoothstep(uInteractorPos.w, 0.16, distXZ) * tipFlutter * vertProx;
                vec2 pushDir = distXZ > 0.001 ? (toVertXZ / distXZ) : vec2(0.82, 0.57);
                worldDisp.xz += pushDir * (partFactor * 0.66);
                worldDisp.y -= partFactor * 0.24;
              }
            }

            // Exact orthogonal column projection M3^(-1) * worldDisp into local instance space
            vec3 c0 = worldM[0].xyz;
            vec3 c1 = worldM[1].xyz;
            vec3 c2 = worldM[2].xyz;
            transformed += vec3(
              dot(c0, worldDisp) / max(dot(c0, c0), 0.0001),
              dot(c1, worldDisp) / max(dot(c1, c1), 0.0001),
              dot(c2, worldDisp) / max(dot(c2, c2), 0.0001)
            );
          }
        }
        `
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec4 vGhibliColor0;
        uniform float uDetailSssStrength;
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float bakedAo = mix(0.52, 1.0, clamp(vGhibliColor0.r, 0.0, 1.0));
          float windCrestLift = 1.0 + vGhibliColor0.y * clamp(vGhibliColor0.a, 0.0, 1.0) * 0.14;
          diffuseColor.rgb *= bakedAo * windCrestLift;
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        if (uDetailSssStrength > 0.001) {
          vec3 fragViewDir = normalize(vGhibliWorldPos - cameraPosition);
          float backSun = pow(max(dot(fragViewDir, normalize(uSunDirection)), 0.0), 2.4) * uDayFactor;
          float petalMask = clamp(vGhibliColor0.a, 0.0, 1.0);
          vec3 sssTint = mix(diffuseColor.rgb * 1.25, vec3(0.82, 0.94, 0.42), 0.38);
          outgoingLight += sssTint * backSun * petalMask * uDetailSssStrength;
        }
        #include <opaque_fragment>
        `
      )
  }

  return material
}

// ============================================================================
// Sagging TubeGeometry Catenary Builder & GLB Extraction Helpers
// ============================================================================

class ParabolicCatenaryCurve3 extends THREE.Curve<THREE.Vector3> {
  private readonly p0: readonly [number, number, number]
  private readonly p1: readonly [number, number, number]
  private readonly sagM: number

  constructor(
    p0: readonly [number, number, number],
    p1: readonly [number, number, number],
    sagM: number
  ) {
    super()
    this.p0 = p0
    this.p1 = p1
    this.sagM = sagM
  }

  override getPoint(t: number, optionalTarget = new THREE.Vector3()): THREE.Vector3 {
    return sampleParabolicCatenaryPoint(this.p0, this.p1, t, this.sagM, optionalTarget)
  }
}

export function buildCombinedCatenaryWireGeometry(
  spans: readonly ExpandedCatenarySpan[],
  tubularSegments = 6,
  radialSegments = 3
): THREE.BufferGeometry {
  if (spans.length === 0) {
    return new THREE.BufferGeometry()
  }

  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < spans.length; i++) {
    const sp = spans[i]
    const curve = new ParabolicCatenaryCurve3(sp.p0, sp.p1, sp.sagM)
    const tube = new THREE.TubeGeometry(curve, tubularSegments, sp.wireRadiusM, radialSegments, false)
    const nonIdx = tube.index ? tube.toNonIndexed() : tube
    if (nonIdx !== tube) tube.dispose()
    // Remove UV2/tangent if any so mergeGeometries attributes match 100%
    for (const key of Object.keys(nonIdx.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        nonIdx.deleteAttribute(key)
      }
    }
    parts.push(nonIdx)
  }

  const merged = mergeGeometries(parts, false)
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose()
  }
  const out = merged ?? new THREE.BufferGeometry()
  out.name = 'SharedGhibliUtilityCatenaryWires'
  out.computeBoundingBox()
  out.computeBoundingSphere()
  return out
}

export function extractPrototypeGeometryAndSocketsFromGltf(
  gltf: GLTF,
  sharedUniforms?: GhibliShaderUniforms
): {
  geometry: THREE.BufferGeometry | null
  wireSocketsXYZ: number[] | null
  materials?: THREE.Material[]
  textures?: THREE.Texture[]
} {
  const root = gltf.scene
  root.updateMatrixWorld(true)
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld)
  if (Math.abs(invRoot.determinant()) > 1e-8) {
    invRoot.invert()
  } else {
    invRoot.identity()
  }

  const isAaa = isAaaGltf(gltf as unknown as GltfLike)
  let aaaTextures: THREE.Texture[] | undefined
  if (isAaa) {
    const aaaBind = bindAaaGlbToGhibliPipeline(root, { sharedUniforms })
    aaaTextures = aaaBind.textures
  }

  const socketByIndex = new Map<number, [number, number, number]>()
  const parts: THREE.BufferGeometry[] = []
  const partMaterials: THREE.Material[] = []
  const relMat = new THREE.Matrix4()
  const tmpSocketPos = new THREE.Vector3()

  root.traverse((node) => {
    if (node.name.startsWith('WireSocket_')) {
      const idx = Number.parseInt(node.name.slice('WireSocket_'.length), 10)
      if (Number.isFinite(idx) && idx >= 0 && idx < 8) {
        relMat.multiplyMatrices(invRoot, node.matrixWorld)
        tmpSocketPos.setFromMatrixPosition(relMat)
        socketByIndex.set(idx, [tmpSocketPos.x, tmpSocketPos.y, tmpSocketPos.z])
      }
    }

    if (!(node instanceof THREE.Mesh) || !node.geometry) return
    const srcGeom = node.geometry as THREE.BufferGeometry
    if (!srcGeom.attributes.position) return

    const g = srcGeom.index ? srcGeom.toNonIndexed() : srcGeom.clone()
    relMat.multiplyMatrices(invRoot, node.matrixWorld)
    g.applyMatrix4(relMat)
    if (!g.attributes.normal) {
      g.computeVertexNormals()
    }

    const vertCount = g.attributes.position.count
    if (!g.attributes.uv) {
      const uvs = new Float32Array(vertCount * 2)
      uvs.fill(0.125)
      g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    }

    if (isAaa) {
      // Preserve custom spherical/skyward normals & UVs untouched for AAA baked PBR materials
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          g.deleteAttribute(attrName)
        }
      }
      const origMat = Array.isArray(node.material) ? node.material[0] : node.material
      if (origMat) {
        parts.push(g)
        partMaterials.push(origMat)
      } else {
        g.dispose()
      }
      return
    }

    // Lift glTF COLOR_0 (`color`) + optional TEXCOORD_1 (`uv1`) into `aGhibliColor0`:
    // - v2 .glb with `uv1`: [color.x (bakedAO), color.z (subsurface), uv1.x (windPhase), color.y (windWeight)]
    // - legacy / mock mesh without `uv1`: [color.x, color.y, color.z, color.w]
    const colorAttr = g.getAttribute('color')
    const uv1Attr = g.getAttribute('uv1')
    const col4 = new Float32Array(vertCount * 4)
    if (uv1Attr) {
      for (let v = 0; v < vertCount; v++) {
        col4[v * 4] = colorAttr ? colorAttr.getX(v) : 0.88
        col4[v * 4 + 1] = colorAttr && colorAttr.itemSize >= 3 ? colorAttr.getZ(v) : 0.0
        col4[v * 4 + 2] = uv1Attr.getX(v)
        col4[v * 4 + 3] = colorAttr && colorAttr.itemSize >= 2 ? colorAttr.getY(v) : 0.0
      }
      if (colorAttr) g.deleteAttribute('color')
    } else if (colorAttr) {
      for (let v = 0; v < vertCount; v++) {
        col4[v * 4] = colorAttr.getX(v)
        col4[v * 4 + 1] = colorAttr.itemSize >= 2 ? colorAttr.getY(v) : 0.0
        col4[v * 4 + 2] = colorAttr.itemSize >= 3 ? colorAttr.getZ(v) : 0.0
        col4[v * 4 + 3] = colorAttr.itemSize >= 4 ? colorAttr.getW(v) : 0.0
      }
      g.deleteAttribute('color')
    } else {
      for (let v = 0; v < vertCount; v++) {
        col4[v * 4] = 0.88
      }
    }
    g.setAttribute('aGhibliColor0', new THREE.BufferAttribute(col4, 4))

    for (const attrName of Object.keys(g.attributes)) {
      if (
        attrName !== 'position' &&
        attrName !== 'normal' &&
        attrName !== 'uv' &&
        attrName !== 'aGhibliColor0'
      ) {
        g.deleteAttribute(attrName)
      }
    }
    parts.push(g)
  })

  if (!isAaa) {
    // Dispose temporary materials/textures created internally by GLTFLoader so nothing leaks!
    root.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        const mats = Array.isArray(node.material) ? node.material : [node.material]
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i] as THREE.MeshStandardMaterial | undefined
          if (!m) continue
          if (m.map) m.map.dispose()
          m.dispose()
        }
      }
    })
  }

  let merged: THREE.BufferGeometry | null = null
  let preservedMaterials: THREE.Material[] | undefined
  if (isAaa && parts.length > 0) {
    // Group geometries sharing the same material so InstancedMesh emits minimal draw calls
    const uniqueMats: THREE.Material[] = []
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
    for (let i = 0; i < parts.length; i++) {
      const m = partMaterials[i]
      let bucket = byMat.get(m)
      if (!bucket) {
        bucket = []
        byMat.set(m, bucket)
        uniqueMats.push(m)
      }
      bucket.push(parts[i])
    }
    const groupedParts: THREE.BufferGeometry[] = []
    for (let i = 0; i < uniqueMats.length; i++) {
      const bucket = byMat.get(uniqueMats[i])!
      if (bucket.length === 1) {
        groupedParts.push(bucket[0])
      } else {
        const combined = mergeGeometries(bucket, false)
        for (let j = 0; j < bucket.length; j++) bucket[j].dispose()
        if (combined) groupedParts.push(combined)
      }
    }
    if (groupedParts.length === 1) {
      merged = groupedParts[0]
    } else if (groupedParts.length > 1) {
      merged = mergeGeometries(groupedParts, true)
      for (let i = 0; i < groupedParts.length; i++) groupedParts[i].dispose()
    }
    preservedMaterials = uniqueMats
  } else if (parts.length === 1) {
    merged = parts[0]
  } else if (parts.length > 1) {
    merged = mergeGeometries(parts, false)
    for (let i = 0; i < parts.length; i++) {
      parts[i].dispose()
    }
  }

  if (merged) {
    merged.computeBoundingBox()
    merged.computeBoundingSphere()
  }

  let wireSocketsXYZ: number[] | null = null
  if (socketByIndex.size > 0) {
    const orderedKeys = Array.from(socketByIndex.keys()).sort((a, b) => a - b)
    wireSocketsXYZ = []
    for (let i = 0; i < orderedKeys.length; i++) {
      const s = socketByIndex.get(orderedKeys[i])!
      wireSocketsXYZ.push(s[0], s[1], s[2])
    }
  }

  return {
    geometry: merged,
    wireSocketsXYZ,
    materials: preservedMaterials,
    textures: aaaTextures,
  }
}

// ============================================================================
// Main Runtime Factory: createSharedGhibliDetailKit
// ============================================================================

const _tmpPos = new THREE.Vector3()
const _tmpQuat = new THREE.Quaternion()
const _tmpScale = new THREE.Vector3()
const _tmpMat4 = new THREE.Matrix4()
const _tmpColor = new THREE.Color()
const _upAxis = new THREE.Vector3(0, 1, 0)

export function createSharedGhibliDetailKit(
  options: SharedGhibliDetailKitOptions = {}
): SharedGhibliDetailKitSystem {
  const manifest = options.manifest ?? SHARED_GHIBLI_DETAIL_PLACEMENTS
  const sharedUniforms = options.sharedUniforms ?? createGhibliShaderUniforms(42.0)
  const baseUrl = (options.kitBaseUrl ?? manifest.kitBaseUrl).replace(/\/+$/, '')

  const group = new THREE.Group()
  group.name = 'SharedGhibliDetailKit'

  const isCaptureMode = Boolean(options.isCaptureMode)
  let currentTier: 'fast' | 'balanced' | 'high' = options.qualityTier ?? 'high'
  const paddyThinnedAtExpansion = currentTier === 'balanced' && !isCaptureMode
  const placements = expandGhibliDetailPlacements(manifest, options.terrain, {
    qualityTier: currentTier,
    isCaptureMode,
  })
  const fallbackAtlas = createProceduralFallbackPaletteAtlas()
  let activeAtlas: THREE.Texture = fallbackAtlas
  let loadedAtlas: THREE.Texture | null = null

  let disposed = false
  let glbHydrated = false
  let hasCameraPos = false
  let camX = 0
  let camY = 0
  let camZ = 0

  interface DetailChunkRecord {
    readonly assetId: GhibliDetailAssetId
    readonly spec: GhibliDetailAssetSpec
    readonly mesh: THREE.InstancedMesh
    readonly fullCount: number
    lod0Geom: THREE.BufferGeometry
    readonly lod1Geom: THREE.BufferGeometry | null
    lod0Material: THREE.Material | THREE.Material[]
    readonly lod1Material: THREE.Material
    readonly minX: number
    readonly maxX: number
    readonly minY: number
    readonly maxY: number
    readonly minZ: number
    readonly maxZ: number
    readonly centerX: number
    readonly centerY: number
    readonly centerZ: number
  }

  const materials: THREE.MeshStandardMaterial[] = []
  const aaaOwnedMaterials = new Set<THREE.Material>()
  const aaaOwnedTextures = new Set<THREE.Texture>()
  const lod1Geometries: THREE.BufferGeometry[] = []
  const instancedMeshes = {} as Record<GhibliDetailAssetId, THREE.InstancedMesh>
  const detailChunksByAsset = new Map<GhibliDetailAssetId, DetailChunkRecord[]>()
  const detailChunkRecords: DetailChunkRecord[] = []
  const assetSpecMap = new Map<GhibliDetailAssetId, GhibliDetailAssetSpec>()
  for (let i = 0; i < manifest.assets.length; i++) {
    assetSpecMap.set(manifest.assets[i].id, manifest.assets[i])
  }

  const DETAIL_CHUNK_SIZE_M = 180

  for (let aIdx = 0; aIdx < GHIBLI_DETAIL_ASSET_IDS.length; aIdx++) {
    const assetId = GHIBLI_DETAIL_ASSET_IDS[aIdx]
    const spec = assetSpecMap.get(assetId)!
    const list = placements.byAsset[assetId]
    const fallbackGeom = createProceduralDetailPrototype(assetId)
    const lod1Geom = createBotanicalLod1Prototype(assetId)
    if (lod1Geom) lod1Geometries.push(lod1Geom)
    const isBotanicalOrTree = spec.category === 'botanical' || spec.category === 'tree'
    const doubleSided =
      spec.category === 'botanical' ||
      assetId === 'ghibli_weeping_willow' ||
      assetId === 'ghibli_slender_cypress' ||
      assetId === 'vn_banana_grove_fruiting' ||
      assetId === 'vn_livistona_fan_palm' ||
      assetId === 'vn_papaya_fruiting_tree'

    const mat = createSharedDetailGouacheMaterial({
      name: `SharedGhibliDetailMat_${assetId}`,
      atlasMap: activeAtlas,
      sharedUniforms,
      swayAmplitudeM: spec.swayAmplitudeM,
      enableInteractorParting: spec.enableInteractorParting,
      isBotanicalOrTree,
      doubleSided,
    })
    materials.push(mat)

    // Lightweight 1-slot metadata stub (never added to scene graph — spatial chunks own all GPU buffers!)
    const im = new THREE.InstancedMesh(fallbackGeom, mat, 1)
    im.name = `Instanced_${assetId}`
    im.count = list.length
    im.visible = false
    im.castShadow = false
    im.receiveShadow = true
    im.matrixAutoUpdate = false

    const chunkCellM = DETAIL_CHUNK_SIZE_M
    const chunkBuckets = new Map<string, ExpandedDetailInstance[]>()
    for (let i = 0; i < list.length; i++) {
      const item = list[i]
      const cx = Math.floor(item.x / chunkCellM)
      const cz = Math.floor(item.z / chunkCellM)
      const cellKey = `${cx}_${cz}`
      let cellList = chunkBuckets.get(cellKey)
      if (!cellList) {
        cellList = []
        chunkBuckets.set(cellKey, cellList)
      }
      cellList.push(item)
    }

    instancedMeshes[assetId] = im

    const assetChunks: DetailChunkRecord[] = []
    chunkBuckets.forEach((cellItems, cellKey) => {
      const chunkMesh = new THREE.InstancedMesh(fallbackGeom, mat, Math.max(1, cellItems.length))
      chunkMesh.name = `InstancedChunk_${assetId}_${cellKey}`
      chunkMesh.castShadow = spec.castShadow
      chunkMesh.receiveShadow = true
      chunkMesh.frustumCulled = true
      chunkMesh.visible = true
      chunkMesh.matrixAutoUpdate = false

      let minX = Infinity
      let maxX = -Infinity
      let minY = Infinity
      let maxY = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity

      for (let i = 0; i < cellItems.length; i++) {
        const item = cellItems[i]
        _tmpPos.set(item.x, item.y, item.z)
        _tmpQuat.setFromAxisAngle(_upAxis, item.yawRad)
        _tmpScale.set(item.scaleXZ ?? item.scale, item.scaleY ?? item.scale, item.scaleXZ ?? item.scale)
        _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale)
        chunkMesh.setMatrixAt(i, _tmpMat4)
        _tmpColor.set(item.tintHex)
        chunkMesh.setColorAt(i, _tmpColor)

        if (item.x < minX) minX = item.x
        if (item.x > maxX) maxX = item.x
        if (item.y < minY) minY = item.y
        if (item.y > maxY) maxY = item.y
        if (item.z < minZ) minZ = item.z
        if (item.z > maxZ) maxZ = item.z
      }
      chunkMesh.count = cellItems.length
      chunkMesh.instanceMatrix.needsUpdate = true
      if (chunkMesh.instanceColor) {
        chunkMesh.instanceColor.needsUpdate = true
      }
      chunkMesh.updateMatrix()
      chunkMesh.computeBoundingSphere()
      group.add(chunkMesh)

      const rec: DetailChunkRecord = {
        assetId,
        spec,
        mesh: chunkMesh,
        fullCount: cellItems.length,
        lod0Geom: fallbackGeom,
        lod1Geom,
        lod0Material: mat,
        lod1Material: mat,
        minX,
        maxX,
        minY: minY - 2,
        maxY: maxY + 14,
        minZ,
        maxZ,
        centerX: 0.5 * (minX + maxX),
        centerY: 0.5 * (minY + maxY),
        centerZ: 0.5 * (minZ + maxZ),
      }
      assetChunks.push(rec)
      detailChunkRecords.push(rec)
    })
    detailChunksByAsset.set(assetId, assetChunks)
  }

  // Sagging TubeGeometry Catenary Wires across all utility pole spans
  const catenaryWireMat = createGhibliGouacheMaterial({
    name: 'SharedGhibliDetailMat_CatenaryWire',
    color: '#2e363d',
    roughness: 0.84,
    metalness: 0.03,
    sharedUniforms,
    brushScale: 0.4,
    brushStrength: 0.04,
  })
  materials.push(catenaryWireMat)

  const catenaryWireGeom = buildCombinedCatenaryWireGeometry(placements.catenarySpans)
  const catenaryWireMesh = new THREE.Mesh(catenaryWireGeom, catenaryWireMat)
  catenaryWireMesh.name = 'SharedGhibliUtilityCatenaryWiresMesh'
  catenaryWireMesh.castShadow = false
  catenaryWireMesh.receiveShadow = false
  catenaryWireMesh.updateMatrix()
  catenaryWireMesh.matrixAutoUpdate = false
  group.add(catenaryWireMesh)
  group.updateMatrix()
  group.matrixAutoUpdate = false

  const BALANCED_MICRO_CHUNK_CULL_240M = new Set<GhibliDetailAssetId>([
    'ghibli_rice_seedling_row',
    'ghibli_poppy_cosmos_tapestry',
    'ghibli_daylily_clump',
    'ghibli_sunflower_cluster',
    'vn_banana_grove_fruiting',
    'vn_livistona_fan_palm',
    'vn_papaya_fruiting_tree',
  ])

  const CAMERA_SYNC_EPS_SQ = 0.01
  const BOTANICAL_LOD1_DIST_SQ = 42 * 42
  const TROPICAL_TREE_LOD1_DIST_SQ = 55 * 55
  let lastSyncHasCam = false
  let lastSyncX = NaN
  let lastSyncY = NaN
  let lastSyncZ = NaN
  let lastSyncTier: 'fast' | 'balanced' | 'high' | null = null
  let detailChunksDirty = true

  const syncChunksToCamera = (force = false): void => {
    if (
      !force &&
      !detailChunksDirty &&
      lastSyncHasCam === hasCameraPos &&
      lastSyncTier === currentTier &&
      (!hasCameraPos ||
        (camX - lastSyncX) * (camX - lastSyncX) +
          (camY - lastSyncY) * (camY - lastSyncY) +
          (camZ - lastSyncZ) * (camZ - lastSyncZ) <
          CAMERA_SYNC_EPS_SQ)
    ) {
      return
    }
    detailChunksDirty = false
    lastSyncHasCam = hasCameraPos
    lastSyncX = camX
    lastSyncY = camY
    lastSyncZ = camZ
    lastSyncTier = currentTier

    const botScale =
      currentTier === 'high'
        ? manifest.qualityScaling.highScale
        : currentTier === 'balanced'
          ? manifest.qualityScaling.balancedScale
          : manifest.qualityScaling.fastScale

    if (!hasCameraPos) {
      for (let i = 0; i < detailChunkRecords.length; i++) {
        const rec = detailChunkRecords[i]
        rec.mesh.count =
          rec.spec.category === 'botanical'
            ? rec.fullCount === 0
              ? 0
              : Math.max(1, Math.round(rec.fullCount * botScale))
            : rec.fullCount
        rec.mesh.visible = rec.mesh.count > 0
        if (rec.mesh.geometry !== rec.lod0Geom) rec.mesh.geometry = rec.lod0Geom
        if (rec.mesh.material !== rec.lod0Material) rec.mesh.material = rec.lod0Material
      }
      return
    }

    const tierDistScale = currentTier === 'high' ? 1.0 : currentTier === 'balanced' ? 0.72 : 0.48
    const isBalancedActive = currentTier === 'balanced' && !isCaptureMode
    for (let i = 0; i < detailChunkRecords.length; i++) {
      const rec = detailChunkRecords[i]
      let scaledCount: number
      if (rec.assetId === 'ghibli_rice_seedling_row' && isBalancedActive) {
        scaledCount =
          rec.fullCount === 0
            ? 0
            : paddyThinnedAtExpansion
              ? rec.fullCount
              : Math.max(1, Math.round(rec.fullCount * 0.42))
      } else if (
        isBalancedActive &&
        (rec.assetId === 'ghibli_poppy_cosmos_tapestry' ||
          rec.assetId === 'ghibli_daylily_clump' ||
          rec.assetId === 'ghibli_sunflower_cluster')
      ) {
        scaledCount = rec.fullCount === 0 ? 0 : Math.max(1, Math.round(rec.fullCount * 0.14))
      } else {
        scaledCount =
          rec.spec.category === 'botanical'
            ? rec.fullCount === 0
              ? 0
              : Math.max(1, Math.round(rec.fullCount * botScale))
            : rec.fullCount
      }
      rec.mesh.count = scaledCount
      if (scaledCount === 0) {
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
      let cullDistM = rec.spec.cullDistanceM * tierDistScale
      if (isBalancedActive && BALANCED_MICRO_CHUNK_CULL_240M.has(rec.assetId)) {
        const balancedMicroCapM =
          rec.assetId === 'ghibli_rice_seedling_row'
            ? 135
            : rec.spec.category === 'botanical'
              ? 78
              : 175
        cullDistM = Math.min(cullDistM, balancedMicroCapM)
      }
      const visible = distSq <= cullDistM * cullDistM
      rec.mesh.visible = visible
      if (visible && rec.lod1Geom) {
        // HIGH always preserves 100% full 3D .glb LOD0 geometry; LOD1 cards apply only on balanced/fast.
        const lodSplitSq =
          rec.spec.category === 'botanical' ? BOTANICAL_LOD1_DIST_SQ : TROPICAL_TREE_LOD1_DIST_SQ
        const useLod1 = currentTier !== 'high' && distSq > lodSplitSq
        const targetGeom = useLod1 ? rec.lod1Geom : rec.lod0Geom
        const targetMat = useLod1 ? rec.lod1Material : rec.lod0Material
        if (rec.mesh.geometry !== targetGeom) {
          rec.mesh.geometry = targetGeom
        }
        if (rec.mesh.material !== targetMat) {
          rec.mesh.material = targetMat
        }
      }
      if (!visible || !rec.spec.castShadow || currentTier === 'fast') {
        rec.mesh.castShadow = false
      } else if (currentTier === 'high') {
        rec.mesh.castShadow = true
      } else {
        rec.mesh.castShadow = rec.spec.category !== 'botanical' && distSq <= 165 * 165
      }
    }
  }

  const applyQualityTier = (tier: 'fast' | 'balanced' | 'high'): void => {
    if (disposed) return
    currentTier = tier
    detailChunksDirty = true
    const botScale =
      tier === 'high'
        ? manifest.qualityScaling.highScale
        : tier === 'balanced'
          ? manifest.qualityScaling.balancedScale
          : manifest.qualityScaling.fastScale

    for (let aIdx = 0; aIdx < GHIBLI_DETAIL_ASSET_IDS.length; aIdx++) {
      const assetId = GHIBLI_DETAIL_ASSET_IDS[aIdx]
      const spec = assetSpecMap.get(assetId)!
      const fullCount = placements.byAsset[assetId].length
      const im = instancedMeshes[assetId]
      if (spec.category === 'botanical') {
        im.count = fullCount === 0 ? 0 : Math.max(1, Math.round(fullCount * botScale))
        im.castShadow = tier === 'high' ? spec.castShadow : false
      } else {
        // Keep hero trees, utility poles (with connected wires!) & pond islets intact across tiers
        im.count = fullCount
        im.castShadow = tier === 'fast' ? false : spec.castShadow
      }
    }
    syncChunksToCamera(true)
  }

  applyQualityTier(currentTier)

  // Asynchronous Shared `.glb` + `KazuoOgaPaletteAtlas.png` Hydration (with jsdom safety & disposed guard!)
  const isJsdomEnv =
    typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
  const shouldLoadGlb =
    options.autoLoadGlb !== undefined
      ? options.autoLoadGlb
      : !isJsdomEnv || Boolean(options.gltfLoader) || Boolean(options.textureLoader)

  const hydrateFromSharedGlbKit = async (): Promise<void> => {
    if (!shouldLoadGlb || disposed) return

    const texLoader: CustomTextureLoaderLike = options.textureLoader ?? new THREE.TextureLoader()
    const gltfLoader: CustomGlbLoaderLike = options.gltfLoader ?? new GLTFLoader()

    try {
      const atlasTex = await texLoader.loadAsync(`${baseUrl}/${manifest.paletteAtlasFile}`)
      if (disposed) {
        atlasTex.dispose()
        return
      }
      // Standard glTF 2.0 top-left UV origin (`v = 0` at top row) matching Unity glTFast 1:1
      atlasTex.flipY = false
      atlasTex.colorSpace = THREE.SRGBColorSpace
      atlasTex.wrapS = THREE.RepeatWrapping
      atlasTex.wrapT = THREE.RepeatWrapping
      atlasTex.needsUpdate = true

      loadedAtlas = atlasTex
      activeAtlas = atlasTex
      for (let i = 0; i < materials.length; i++) {
        if (materials[i] !== catenaryWireMat) {
          materials[i].map = activeAtlas
          materials[i].needsUpdate = true
        }
      }
    } catch {
      // Keep crisp procedural fallback palette atlas if offline / jsdom
      if (disposed) return
    }

    let hydratedCount = 0
    const hydrateAssetBatch = async (batchIds: readonly GhibliDetailAssetId[]): Promise<void> => {
      await Promise.all(
        batchIds.map(async (assetId) => {
          if (disposed) return
          const spec = assetSpecMap.get(assetId)
          if (!spec) return
          try {
            const gltf = await gltfLoader.loadAsync(`${baseUrl}/${spec.glbFile}`)
            const extracted = extractPrototypeGeometryAndSocketsFromGltf(gltf, sharedUniforms)
            if (disposed) {
              extracted.geometry?.dispose()
              if (extracted.materials) {
                for (const m of extracted.materials) m.dispose()
              }
              if (extracted.textures) {
                for (const t of extracted.textures) t.dispose()
              }
              return
            }
            if (extracted.geometry) {
              const nextAaaMat: THREE.Material | THREE.Material[] | null =
                extracted.materials && extracted.materials.length > 0
                  ? extracted.materials.length === 1
                    ? extracted.materials[0]
                    : extracted.materials
                  : null
              if (extracted.materials) {
                for (const m of extracted.materials) aaaOwnedMaterials.add(m)
              }
              if (extracted.textures) {
                for (const t of extracted.textures) aaaOwnedTextures.add(t)
              }
              const im = instancedMeshes[assetId]
              const prevGeom = im.geometry
              im.geometry = extracted.geometry
              if (nextAaaMat) {
                im.material = nextAaaMat
              }
              im.computeBoundingSphere()
              const chunks = detailChunksByAsset.get(assetId)
              if (chunks) {
                for (let c = 0; c < chunks.length; c++) {
                  const rec = chunks[c]
                  const wasLod0 = rec.mesh.geometry === rec.lod0Geom
                  rec.lod0Geom = extracted.geometry
                  if (nextAaaMat) {
                    rec.lod0Material = nextAaaMat
                  }
                  if (wasLod0) {
                    rec.mesh.geometry = extracted.geometry
                    if (nextAaaMat) {
                      rec.mesh.material = nextAaaMat
                    }
                    rec.mesh.computeBoundingSphere()
                  }
                }
              }
              prevGeom.dispose()
              hydratedCount++
            }
            if (
              assetId === 'ghibli_countryside_utility_pole' &&
              extracted.wireSocketsXYZ &&
              extracted.wireSocketsXYZ.length >= 3
            ) {
              const updatedSpans = buildPoleCatenarySpans(
                manifest.utilityPoleLines,
                placements.byAsset.ghibli_countryside_utility_pole,
                extracted.wireSocketsXYZ
              )
              const nextWireGeom = buildCombinedCatenaryWireGeometry(updatedSpans)
              if (disposed) {
                nextWireGeom.dispose()
                return
              }
              const prevWireGeom = catenaryWireMesh.geometry
              catenaryWireMesh.geometry = nextWireGeom
              prevWireGeom.dispose()
            }
          } catch {
            // Keep procedural prototype geometry when running in unit tests or before asset generation
          }
        })
      )
    }

    await hydrateAssetBatch(GHIBLI_CORE_DETAIL_ASSET_IDS)
    if (!disposed) {
      await hydrateAssetBatch(VN_TROPICAL_DETAIL_ASSET_IDS)
    }

    if (!disposed && hydratedCount > 0) {
      glbHydrated = true
    }
  }

  const readyPromise = hydrateFromSharedGlbKit()

  const getActiveCounts = (): SharedGhibliDetailActiveCounts => {
    const botanicalActive =
      instancedMeshes.ghibli_poppy_cosmos_tapestry.count +
      instancedMeshes.ghibli_daylily_clump.count +
      instancedMeshes.ghibli_sunflower_cluster.count +
      instancedMeshes.ghibli_rice_seedling_row.count
    const willowsActive = instancedMeshes.ghibli_weeping_willow.count
    const cypressesActive = instancedMeshes.ghibli_slender_cypress.count
    const bananaGrovesActive = instancedMeshes.vn_banana_grove_fruiting?.count ?? 0
    const livistonaPalmsActive = instancedMeshes.vn_livistona_fan_palm?.count ?? 0
    const papayaTreesActive = instancedMeshes.vn_papaya_fruiting_tree?.count ?? 0
    const utilityPolesActive = instancedMeshes.ghibli_countryside_utility_pole.count
    const pondIsletsActive = instancedMeshes.ghibli_flower_pond_islet_and_steps.count
    return {
      tier: currentTier,
      botanicalActive,
      willowsActive,
      cypressesActive,
      bananaGrovesActive,
      livistonaPalmsActive,
      papayaTreesActive,
      utilityPolesActive,
      pondIsletsActive,
      totalActive:
        botanicalActive +
        willowsActive +
        cypressesActive +
        bananaGrovesActive +
        livistonaPalmsActive +
        papayaTreesActive +
        utilityPolesActive +
        pondIsletsActive,
    }
  }

  const setInteractor = (
    x: number,
    y: number,
    z: number,
    active: boolean,
    radiusM = DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M
  ): void => {
    if (disposed) return
    setGhibliFoliageInteractor(sharedUniforms, x, y, z, active, radiusM)
  }

  const update = (_dt: number, timeSec: number, cameraPos?: THREE.Vector3): void => {
    if (disposed) return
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
    if (disposed) return
    disposed = true

    for (let i = 0; i < GHIBLI_DETAIL_ASSET_IDS.length; i++) {
      const im = instancedMeshes[GHIBLI_DETAIL_ASSET_IDS[i]]
      im.geometry.dispose()
      im.dispose()
    }
    for (let i = 0; i < detailChunkRecords.length; i++) {
      detailChunkRecords[i].mesh.dispose()
    }
    for (let i = 0; i < lod1Geometries.length; i++) {
      lod1Geometries[i].dispose()
    }
    lod1Geometries.length = 0
    detailChunkRecords.length = 0
    detailChunksByAsset.clear()
    catenaryWireMesh.geometry.dispose()
    for (let i = 0; i < materials.length; i++) {
      materials[i].dispose()
    }
    for (const m of aaaOwnedMaterials) m.dispose()
    for (const t of aaaOwnedTextures) t.dispose()
    aaaOwnedMaterials.clear()
    aaaOwnedTextures.clear()
    fallbackAtlas.dispose()
    if (loadedAtlas) {
      loadedAtlas.dispose()
      loadedAtlas = null
    }
    group.clear()
  }

  return {
    group,
    instancedMeshes,
    catenaryWireMesh,
    placements,
    readyPromise,
    isDisposed: () => disposed,
    isGlbHydrated: () => glbHydrated,
    getActiveCounts,
    setInteractor,
    applyQualityTier,
    update,
    dispose,
  }
}
