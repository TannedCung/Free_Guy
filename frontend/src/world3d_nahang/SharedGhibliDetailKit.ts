import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import rawPlacements from './data/ghibli_detail_placements.json' with { type: 'json' }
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

export const GHIBLI_DETAIL_ASSET_IDS: readonly GhibliDetailAssetId[] = [
  'ghibli_poppy_cosmos_tapestry',
  'ghibli_daylily_clump',
  'ghibli_sunflower_cluster',
  'ghibli_weeping_willow',
  'ghibli_slender_cypress',
  'ghibli_rice_seedling_row',
  'ghibli_countryside_utility_pole',
  'ghibli_flower_pond_islet_and_steps',
] as const

export type GhibliDetailCategory = 'botanical' | 'tree' | 'utility_pole' | 'waterfront'
export type GhibliBotanicalZoneMode = 'ring_cluster' | 'roadside_border' | 'terrace_grid'
export type GhibliHeroSeatingMode = 'terrain' | 'water_surface' | 'shoreline'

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

const BOTANICAL_INSTANCE_TINTS: Readonly<Record<GhibliDetailAssetId, readonly string[]>> = {
  ghibli_poppy_cosmos_tapestry: ['#ffffff', '#fffaf2', '#f7fdf0', '#fff5f2'],
  ghibli_daylily_clump: ['#ffffff', '#fff9ee', '#f6fce8'],
  ghibli_sunflower_cluster: ['#ffffff', '#fffbe8', '#f9fcea'],
  ghibli_weeping_willow: ['#ffffff', '#f8fde8', '#eef9e4'],
  ghibli_slender_cypress: ['#ffffff', '#eef8f0', '#f4fbf0'],
  ghibli_rice_seedling_row: ['#ffffff', '#f4fde8', '#ecfae8'],
  ghibli_countryside_utility_pole: ['#ffffff', '#faf5ee'],
  ghibli_flower_pond_islet_and_steps: ['#ffffff', '#f7fbf2'],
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
  terrain?: NaHangTerrainAccess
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
  }

  const assetSpecs = new Map<GhibliDetailAssetId, GhibliDetailAssetSpec>()
  for (let i = 0; i < manifest.assets.length; i++) {
    assetSpecs.set(manifest.assets[i].id, manifest.assets[i])
  }

  const isDryAndClear = (px: number, pz: number, extraClearM: number): boolean => {
    if (isPointBlockedByManifestClearance(px, pz, manifest, extraClearM)) return false
    if (isPointInsideWaterAvoidCircles(px, pz, manifest.waterAvoidCircles)) return false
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
  const utilityPoles = byAsset.ghibli_countryside_utility_pole.length
  const pondIslets = byAsset.ghibli_flower_pond_islet_and_steps.length

  return {
    byAsset,
    catenarySpans,
    counts: {
      botanicalTotal,
      willows,
      cypresses,
      utilityPoles,
      pondIslets,
      catenarySpans: catenarySpans.length,
      totalInstances: botanicalTotal + willows + cypresses + utilityPoles + pondIslets,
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
      appendTaperedCylinder(acc, 0.0, -2.0, 2.2, 0.0, 0.34, 0.20, 7, 'dark_teak_timber', 0.0, 0.0)
      const tiers = [
        [2.6, 1.35, 1.6],
        [4.5, 1.15, 1.7],
        [6.4, 0.92, 1.6],
        [8.2, 0.68, 1.5],
        [9.8, 0.38, 1.3],
      ] as const
      for (let t = 0; t < tiers.length; t++) {
        const [cy, r, ry] = tiers[t]
        appendCrownEllipsoid(acc, 0.0, cy, 0.0, r, ry, r, 4, 7, 'deep_viridian', t * 0.18, 0.22 + t * 0.16)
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

  material.customProgramCacheKey = () =>
    `${baseCacheKey()}_ghibli_detail_kit_v1_${swayAmp.toFixed(3)}_${enableParting}_${sssStrength.toFixed(2)}`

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
  tubularSegments = 12,
  radialSegments = 5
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

function extractPrototypeGeometryAndSocketsFromGltf(gltf: GLTF): {
  geometry: THREE.BufferGeometry | null
  wireSocketsXYZ: number[] | null
} {
  const root = gltf.scene
  root.updateMatrixWorld(true)
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld)
  if (Math.abs(invRoot.determinant()) > 1e-8) {
    invRoot.invert()
  } else {
    invRoot.identity()
  }

  const socketByIndex = new Map<number, [number, number, number]>()
  const parts: THREE.BufferGeometry[] = []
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

    // Lift glTF COLOR_0 (`color` attribute) into `aGhibliColor0` (`vec4: [AO, 0, windPhase, tipFlutter]`)
    const colorAttr = g.getAttribute('color')
    const col4 = new Float32Array(vertCount * 4)
    if (colorAttr) {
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

  let merged: THREE.BufferGeometry | null = null
  if (parts.length === 1) {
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

  return { geometry: merged, wireSocketsXYZ }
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

  const placements = expandGhibliDetailPlacements(manifest, options.terrain)
  const fallbackAtlas = createProceduralFallbackPaletteAtlas()
  let activeAtlas: THREE.Texture = fallbackAtlas
  let loadedAtlas: THREE.Texture | null = null

  let disposed = false
  let glbHydrated = false
  let currentTier: 'fast' | 'balanced' | 'high' = options.qualityTier ?? 'high'

  const materials: THREE.MeshStandardMaterial[] = []
  const instancedMeshes = {} as Record<GhibliDetailAssetId, THREE.InstancedMesh>
  const assetSpecMap = new Map<GhibliDetailAssetId, GhibliDetailAssetSpec>()
  for (let i = 0; i < manifest.assets.length; i++) {
    assetSpecMap.set(manifest.assets[i].id, manifest.assets[i])
  }

  for (let aIdx = 0; aIdx < GHIBLI_DETAIL_ASSET_IDS.length; aIdx++) {
    const assetId = GHIBLI_DETAIL_ASSET_IDS[aIdx]
    const spec = assetSpecMap.get(assetId)!
    const list = placements.byAsset[assetId]
    const fallbackGeom = createProceduralDetailPrototype(assetId)
    const isBotanicalOrTree = spec.category === 'botanical' || spec.category === 'tree'
    const doubleSided =
      spec.category === 'botanical' || assetId === 'ghibli_weeping_willow'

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

    const capacity = Math.max(1, list.length)
    const im = new THREE.InstancedMesh(fallbackGeom, mat, capacity)
    im.name = `Instanced_${assetId}`
    im.castShadow = spec.castShadow
    im.receiveShadow = true
    im.frustumCulled = true

    for (let i = 0; i < list.length; i++) {
      const item = list[i]
      _tmpPos.set(item.x, item.y, item.z)
      _tmpQuat.setFromAxisAngle(_upAxis, item.yawRad)
      _tmpScale.setScalar(item.scale)
      _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale)
      im.setMatrixAt(i, _tmpMat4)
      _tmpColor.set(item.tintHex)
      im.setColorAt(i, _tmpColor)
    }

    im.count = list.length
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) {
      im.instanceColor.needsUpdate = true
    }
    im.computeBoundingSphere()

    instancedMeshes[assetId] = im
    group.add(im)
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
  group.add(catenaryWireMesh)

  const applyQualityTier = (tier: 'fast' | 'balanced' | 'high'): void => {
    if (disposed) return
    currentTier = tier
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
      im.visible = im.count > 0
    }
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
    await Promise.all(
      GHIBLI_DETAIL_ASSET_IDS.map(async (assetId) => {
        if (disposed) return
        const spec = assetSpecMap.get(assetId)!
        try {
          const gltf = await gltfLoader.loadAsync(`${baseUrl}/${spec.glbFile}`)
          const extracted = extractPrototypeGeometryAndSocketsFromGltf(gltf)
          if (disposed) {
            extracted.geometry?.dispose()
            return
          }
          if (extracted.geometry) {
            const im = instancedMeshes[assetId]
            const prevGeom = im.geometry
            im.geometry = extracted.geometry
            im.computeBoundingSphere()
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
    const utilityPolesActive = instancedMeshes.ghibli_countryside_utility_pole.count
    const pondIsletsActive = instancedMeshes.ghibli_flower_pond_islet_and_steps.count
    return {
      tier: currentTier,
      botanicalActive,
      willowsActive,
      cypressesActive,
      utilityPolesActive,
      pondIsletsActive,
      totalActive:
        botanicalActive + willowsActive + cypressesActive + utilityPolesActive + pondIsletsActive,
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

  const update = (_dt: number, timeSec: number): void => {
    if (disposed) return
    sharedUniforms.uTime.value = timeSec
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true

    for (let i = 0; i < GHIBLI_DETAIL_ASSET_IDS.length; i++) {
      const im = instancedMeshes[GHIBLI_DETAIL_ASSET_IDS[i]]
      im.geometry.dispose()
      im.dispose()
    }
    catenaryWireMesh.geometry.dispose()
    for (let i = 0; i < materials.length; i++) {
      materials[i].dispose()
    }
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
