/**
 * Na Hang Hydroelectric Dam & Tày Valley — Phase 4A & 4B World Assembly & Vernacular Micro-Vibe
 *
 * Seats every hero engineering landmark, bridge, social hub, floating aquaculture compound,
 * 220kV overhead transmission corridor, and 7 Tày vernacular stilt homesteads with:
 *  - `0` floating foundations (deep foundation skirts / stilts & exact waterline datums)
 *  - `0.0m` air-gap between `DamAndSpillway` concrete chute and `WaterAndHydraulics` spillway sheet
 *  - `100%` matte Studio Ghibli gouache clamping (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`)
 *  - Full nocturnal emissive material & warm lantern light registration with `SkyAndLightingSystem`
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import rawVividPondsManifest from '@regions/na_hang/ghibli_vivid_ponds.json' with { type: 'json' }
import { KAZUO_OGA_PALETTE, type HeroObjectBuildResult } from './contracts'
import type { LandmarkAnchor, LandmarkId, NaHangWorldModel, Vec2XZ } from './core/worldTypes'
import {
  createGhibliGouacheMaterial,
  enforceGhibliGouacheMaterial,
  type GhibliShaderUniforms,
} from './GhibliMaterials'
import {
  batchStaticMeshesBySector,
  coalesceBelowJoints,
  coalesceRigToSkinnedMeshes,
  coalesceStaticGouacheLeafMeshes,
  collectCharacterJointRoots,
  mergeStaticInstancedMeshesAcrossRoots,
} from './GhibliMeshCoalescer'
import { disposeHydratedGlbClone } from './SharedGlbAssetRegistry'
import type { RenderQualityTier } from '../utils/renderQuality'
import type { CourtyardOverlayPatch, RoadOverlayPolyline } from './TerrainShader'
import type { SpillwayProfileSpec, SpillwayStation, WaterAndHydraulicsSystem } from './WaterAndHydraulics'
import type { MeadowClearingZone } from './ForestsAndMeadows'
import type { SkyAndLightingSystem } from './SkyAndLighting'
import {
  createDamAndSpillwayGroup,
  getSpillwayHydraulicsSpec,
  resolveDamSectionOffsets,
  setDamRadialGateOpening,
  type DamAndSpillwayOptions,
} from './objects/DamAndSpillway'
import {
  createLatticePylonGroup,
  createPowerhouseGroup,
  createSubstation220kVGroup,
  string220kVGridCorridor,
  updatePowerhouseMechanics,
} from './objects/PowerhouseAndGrid'
import {
  createNaHangCoupledMechanics,
  type NaHangCoupledMechanicsController,
} from './CoupledMechanics'
import {
  createTayWatermillAndForgeGroup,
  type TayWatermillForgeBuildResult,
} from './objects/TayWatermillAndForge'
import { createGamRiverBridgeGroup } from './objects/GamRiverBridge'
import {
  createLaCaQuanCafeGroup,
  createNaHangCampingClusterGroup,
  createTayStiltHouseGroup,
} from './objects/TayVernacularBuildings'
import {
  createFloatingFishCageVillageGroup,
  createNaHangTourBoatGroup,
  createTouristPierGroup,
} from './objects/FloatingVillageAndBoats'
import {
  createMenLaJarClusterPropGroup,
  createRuouMenLaDistilleryGroup,
} from './objects/RuouMenLaDistillery'
import {
  createCayNeuCeremonialPoleGroup,
  createDaoFestivalBellDrumGroup,
  createTayWaterwheelGroup,
  createThoCamBrocadeWorkshopGroup,
} from './objects/TayDaoCulturalProps'
import {
  createForestBeehiveAndSwarmGroup,
  createShanTuyetAncientTeaGroup,
} from './objects/ShanTuyetTeaAndBees'
import {
  createNaHangCraftArtisanGroup,
  type CraftArtisanRole,
} from './objects/GhibliCharacterRig'

export type { CraftArtisanRole }

export interface CraftArtisanInstance {
  id: string
  role: CraftArtisanRole
  name: string
  pronunciatio: string
  ethnicGroup: 'Tày Na Hang' | 'Dao Đỏ (Red Dao)'
  title: string
  stationLandmarkName: string
  activity: string
  heritageNote: string
  acousticCueSummary: string
  toolsAndAttire: string
  group: THREE.Object3D
  /** Computes exact world foot position, chest/craft look-at target, and unobstructed close-up camera pose (zero-GC) */
  getWorldFocusTarget: (
    outPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
    outCamPos: THREE.Vector3,
  ) => void
}

export type StructureSeatingMode = 'terrain' | 'reservoir_water' | 'tailrace_water'

export interface PlacedStructureRecord {
  id: string
  landmarkId?: LandmarkId
  realWorldName: string
  category: LandmarkAnchor['category'] | 'grid_pylon' | 'moored_vessel' | 'micro_courtyard'
  seatingMode: StructureSeatingMode
  group: THREE.Object3D
  worldX: number
  worldY: number
  worldZ: number
  yawRad: number
  footprintM: readonly [number, number]
  /** Vertical skirt / stilt / keel depth below `worldY` in meters (positive magnitude) */
  skirtDepthM: number
}

export type WorldSolidColliderTag =
  | 'building_wall'
  | 'railing_parapet'
  | 'craft_station'
  | 'infrastructure'
  | 'boulder'
  | 'vessel'

export interface WorldSolidColliderSpec {
  id: string
  parentStructureId: string
  kind: 'obb' | 'circle'
  x: number
  z: number
  yawRad: number
  halfExtentsXZ: readonly [number, number]
  radiusM: number
  bottomY: number
  topY: number
  tag: WorldSolidColliderTag
}

export type WalkableDeckKind = 'bridge_arch' | 'flat_plinth' | 'pier_deck' | 'footbridge_arch'

export interface WalkableDeckSurfaceSpec {
  id: string
  kind: WalkableDeckKind
  x: number
  z: number
  yawRad: number
  halfWidthX: number
  halfDepthZ: number
  sampleSurfaceY(worldX: number, worldZ: number): number | null
}

export interface WaterwheelIrrigationOutletSpec {
  id: string
  wheelXZ: Vec2XZ
  basinXZ: Vec2XZ
  paddySpoutXZ: Vec2XZ
  shoreDirXZ: Vec2XZ
}

export interface WorldAssemblyOptions {
  world: NaHangWorldModel
  sharedUniforms?: GhibliShaderUniforms
  skySys?: SkyAndLightingSystem
  waterSys?: WaterAndHydraulicsSystem
  qualityTier?: RenderQualityTier
  isCaptureMode?: boolean
  /** Optional contour-paddy parcel polygons (`verticesXZ`) from `nahang_fields_spec.json` for exact boulder/prop clearance */
  paddyPolygons?: ReadonlyArray<ReadonlyArray<readonly [number, number]>>
}

export interface WorldAssemblySystem {
  readonly group: THREE.Group
  readonly placedStructures: ReadonlyArray<PlacedStructureRecord>
  readonly placedColliders: ReadonlyArray<WorldSolidColliderSpec>
  readonly walkableDecks: ReadonlyArray<WalkableDeckSurfaceSpec>
  readonly waterwheelIrrigationOutlets: ReadonlyArray<WaterwheelIrrigationOutletSpec>
  readonly craftArtisans: CraftArtisanInstance[]
  readonly mechanics: NaHangCoupledMechanicsController
  readonly watermillForgeBuild: TayWatermillForgeBuildResult
  readonly damBuild: HeroObjectBuildResult
  readonly powerhouseBuild: HeroObjectBuildResult
  readonly substationBuild: HeroObjectBuildResult
  readonly bridgeBuild: HeroObjectBuildResult
  readonly spillwayProfileSpec: SpillwayProfileSpec
  readonly roadOverlays: ReadonlyArray<RoadOverlayPolyline>
  readonly courtyardOverlays: ReadonlyArray<CourtyardOverlayPatch>
  readonly meadowClearings: ReadonlyArray<MeadowClearingZone>
  readonly nocturnalMaterials: ReadonlyArray<THREE.MeshStandardMaterial>
  readonly nocturnalPointLights: ReadonlyArray<{ light: THREE.PointLight; maxIntensity: number }>
  update(dt: number, elapsed: number, cameraPos?: THREE.Vector3): void
  setQualityTier?(tier: RenderQualityTier): void
  isStructureFootprint(x: number, z: number): boolean
  getCraftArtisanById(id: string): CraftArtisanInstance | undefined
  pickCraftArtisanAtNDC(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist?: number,
  ): CraftArtisanInstance | null
  pickLandmarkAtNDC(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist?: number,
  ): LandmarkAnchor | null
  dispose(): void
}

const _pickProj = new THREE.Vector3()
const _artisanWorldQuat = new THREE.Quaternion()
const _artisanFwdProbe = new THREE.Vector3()
const _artisanPickWorldPos = new THREE.Vector3()
const _optWorldScale = new THREE.Vector3()
const _optInvGroupMat = new THREE.Matrix4()

interface StaticMergeCandidate {
  mesh: THREE.Mesh
  material: THREE.Material
  relMatrix: THREE.Matrix4
  castShadow: boolean
  receiveShadow: boolean
}

function isBranchVisibleToAncestor(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj
  while (cur) {
    if (!cur.visible) return false
    if (cur === stopAt) break
    cur = cur.parent
  }
  return true
}

/**
 * Collapses purely static, opaque, single-material descendant meshes inside `group`
 * into merged static draw calls, preserving any `InstancedMesh` or named `Group` sockets.
 * Also disables `castShadow` on tiny decorative child meshes (`worldRadius < 0.42m`).
 */
/**
 * Merges static single-material opaque mesh descendants inside a compound group while
 * keeping dynamic animated subtrees (and any nocturnal/protected materials + small lantern
 * pivot groups) intact, and strips shadows from tiny decorative parts (`< 0.42m`).
 */
function optimizePartiallyAnimatedGroup(
  group: THREE.Object3D,
  dynamicSubtrees: ReadonlyArray<THREE.Object3D | null | undefined>,
  protectedMaterials?: ReadonlySet<THREE.Material>
): void {
  group.updateMatrixWorld(true)
  if (_optInvGroupMat.copy(group.matrixWorld).determinant() === 0) return
  _optInvGroupMat.invert()

  const excludedNodes = new Set<THREE.Object3D>()
  const markExcludedSubtree = (node: THREE.Object3D): void => {
    node.traverse((child) => {
      excludedNodes.add(child)
    })
  }
  for (let i = 0; i < dynamicSubtrees.length; i++) {
    const subtree = dynamicSubtrees[i]
    if (subtree) {
      markExcludedSubtree(subtree)
    }
  }
  if (protectedMaterials && protectedMaterials.size > 0) {
    // Also preserve unnamed small swaying lantern pivot Groups (<= 5 direct children containing a protected bulb mesh)
    group.traverse((obj) => {
      if (obj === group || !(obj instanceof THREE.Group) || obj.children.length > 5) return
      for (let i = 0; i < obj.children.length; i++) {
        const c = obj.children[i]
        if (
          c instanceof THREE.Mesh &&
          !Array.isArray(c.material) &&
          protectedMaterials.has(c.material)
        ) {
          markExcludedSubtree(obj)
          break
        }
      }
    })
  }

  const buckets = new Map<string, StaticMergeCandidate[]>()
  const descendants: THREE.Object3D[] = []
  group.traverse((obj) => {
    if (obj !== group) descendants.push(obj)
  })

  for (let i = 0; i < descendants.length; i++) {
    const obj = descendants[i]
    if (excludedNodes.has(obj)) continue
    if (!(obj instanceof THREE.Mesh)) continue
    if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) continue
    if (!isBranchVisibleToAncestor(obj, group)) continue

    const geom = obj.geometry
    if (!geom || !geom.attributes.position) continue

    if (!geom.boundingSphere) {
      geom.computeBoundingSphere()
    }
    const baseRadius = geom.boundingSphere ? geom.boundingSphere.radius : 1.0
    obj.getWorldScale(_optWorldScale)
    const maxScale = Math.max(
      Math.abs(_optWorldScale.x),
      Math.abs(_optWorldScale.y),
      Math.abs(_optWorldScale.z),
    )
    if (baseRadius * maxScale < 0.42) {
      obj.castShadow = false
    }

    if (Array.isArray(obj.material) || !obj.material) continue
    if (protectedMaterials?.has(obj.material)) continue
    const mat = obj.material as THREE.Material & { transparent?: boolean; opacity?: number }
    if (mat.transparent || (typeof mat.opacity === 'number' && mat.opacity < 0.999)) {
      continue
    }

    const relMatrix = new THREE.Matrix4().multiplyMatrices(_optInvGroupMat, obj.matrixWorld)
    if (relMatrix.determinant() <= 0) continue

    const hasUv = Boolean(geom.attributes.uv)
    const hasColor = Boolean(geom.attributes.color)
    const key = `${mat.uuid}|uv:${hasUv ? 1 : 0}|col:${hasColor ? 1 : 0}|cs:${obj.castShadow ? 1 : 0}|rs:${obj.receiveShadow ? 1 : 0}`
    let list = buckets.get(key)
    if (!list) {
      list = []
      buckets.set(key, list)
    }
    list.push({
      mesh: obj,
      material: obj.material,
      relMatrix,
      castShadow: obj.castShadow,
      receiveShadow: obj.receiveShadow,
    })
  }

  let mergedIdx = 0
  buckets.forEach((entries) => {
    if (entries.length < 2) return

    const prepared: THREE.BufferGeometry[] = []
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]
      const g = entry.mesh.geometry.index
        ? entry.mesh.geometry.toNonIndexed()
        : entry.mesh.geometry.clone()
      g.applyMatrix4(entry.relMatrix)
      if (!g.attributes.normal) {
        g.computeVertexNormals()
      }
      prepared.push(g)
    }

    // Intersect attribute names with identical itemSize/normalized across the bucket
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
          if (!sharedAttrs.includes(attrName)) {
            g.deleteAttribute(attrName)
          }
        }
      }

      const merged = mergeGeometries(prepared, false)
      if (merged) {
        merged.computeBoundingBox()
        merged.computeBoundingSphere()
        const sample = entries[0]
        const mergedMesh = new THREE.Mesh(merged, sample.material)
        mergedMesh.name = `${group.name || 'static'}_merged_${mergedIdx++}`
        mergedMesh.castShadow = sample.castShadow
        mergedMesh.receiveShadow = sample.receiveShadow
        group.add(mergedMesh)

        for (let i = 0; i < entries.length; i++) {
          entries[i].mesh.removeFromParent()
        }
      }
    }

    for (let i = 0; i < prepared.length; i++) {
      prepared[i].dispose()
    }
  })
}

function optimizeStaticStructureGroup(group: THREE.Group): void {
  optimizePartiallyAnimatedGroup(group, [])
}

/**
 * Appends a local-space OBB solid sub-collider transformed cleanly into world coordinates.
 */
function pushLocalObbCollider(
  out: WorldSolidColliderSpec[],
  parentStructureId: string,
  idSuffix: string,
  originX: number,
  originY: number,
  originZ: number,
  originYaw: number,
  lx: number,
  lz: number,
  localYaw: number,
  hx: number,
  hz: number,
  localBottomY: number,
  localTopY: number,
  tag: WorldSolidColliderTag,
): void {
  const cosP = Math.cos(originYaw)
  const sinP = Math.sin(originYaw)
  const wx = originX + lx * cosP + lz * sinP
  const wz = originZ - lx * sinP + lz * cosP
  out.push({
    id: `${parentStructureId}__${idSuffix}`,
    parentStructureId,
    kind: 'obb',
    x: wx,
    z: wz,
    yawRad: originYaw + localYaw,
    halfExtentsXZ: [hx, hz],
    radiusM: Math.hypot(hx, hz),
    bottomY: originY + localBottomY,
    topY: originY + localTopY,
    tag,
  })
}

/**
 * Appends a local-space circular solid sub-collider transformed cleanly into world coordinates.
 */
function pushLocalCircleCollider(
  out: WorldSolidColliderSpec[],
  parentStructureId: string,
  idSuffix: string,
  originX: number,
  originY: number,
  originZ: number,
  originYaw: number,
  lx: number,
  lz: number,
  radiusM: number,
  localBottomY: number,
  localTopY: number,
  tag: WorldSolidColliderTag,
): void {
  const cosP = Math.cos(originYaw)
  const sinP = Math.sin(originYaw)
  const wx = originX + lx * cosP + lz * sinP
  const wz = originZ - lx * sinP + lz * cosP
  out.push({
    id: `${parentStructureId}__${idSuffix}`,
    parentStructureId,
    kind: 'circle',
    x: wx,
    z: wz,
    yawRad: originYaw,
    halfExtentsXZ: [radiusM, radiusM],
    radiusM,
    bottomY: originY + localBottomY,
    topY: originY + localTopY,
    tag,
  })
}

/**
 * Builds a zero-per-frame-GC `WalkableDeckSurfaceSpec` anchored at `(lxCenter, lzCenter, localYaw)`
 * inside a parent structure `(originX, originY, originZ, originYaw)`.
 * `evalDeckRelY(lxRel, lzRel)` receives deck-local offsets `lxRel in [-halfWidthX..+halfWidthX]`
 * and `lzRel in [-halfDepthZ..+halfDepthZ]` and returns elevation relative to `originY` (or `null`).
 */
function createLocalWalkableDeck(
  id: string,
  kind: WalkableDeckKind,
  originX: number,
  originY: number,
  originZ: number,
  originYaw: number,
  lxCenter: number,
  lzCenter: number,
  localYaw: number,
  halfWidthX: number,
  halfDepthZ: number,
  evalDeckRelY: (lxRel: number, lzRel: number) => number | null,
): WalkableDeckSurfaceSpec {
  const cosP = Math.cos(originYaw)
  const sinP = Math.sin(originYaw)
  const deckX = originX + lxCenter * cosP + lzCenter * sinP
  const deckZ = originZ - lxCenter * sinP + lzCenter * cosP
  const yawRad = originYaw + localYaw
  const cosY = Math.cos(yawRad)
  const sinY = Math.sin(yawRad)
  const boundR = halfWidthX + halfDepthZ
  return {
    id,
    kind,
    x: deckX,
    z: deckZ,
    yawRad,
    halfWidthX,
    halfDepthZ,
    sampleSurfaceY(worldX: number, worldZ: number): number | null {
      const dx = worldX - deckX
      const dz = worldZ - deckZ
      if (dx > boundR || dx < -boundR || dz > boundR || dz < -boundR) return null
      const lx = dx * cosY - dz * sinY
      if (lx < -halfWidthX || lx > halfWidthX) return null
      const lz = dx * sinY + dz * cosY
      if (lz < -halfDepthZ || lz > halfDepthZ) return null
      const relY = evalDeckRelY(lx, lz)
      return relY === null ? null : originY + relY
    },
  }
}

/**
 * Builds a zero-per-frame-GC `WalkableDeckSurfaceSpec` directly from a lofted 3D roadway/approach
 * slice strip (`slices`), pre-packing segment geometry into flat typed arrays so per-frame
 * `sampleSurfaceY(worldX, worldZ)` matches rendered 3D asphalt transition ramps to `0.000m` with zero GC.
 */
function createLoftedStripWalkableDeck(
  id: string,
  kind: WalkableDeckKind,
  slices: ReadonlyArray<{
    cx: number
    cz: number
    yTop: number
    halfTopW: number
  }>,
  extraHalfWidthM = 0.0,
): WalkableDeckSurfaceSpec | null {
  const segCount = slices.length - 1
  if (segCount < 1) return null

  const first = slices[0]
  const last = slices[slices.length - 1]
  const chordDx = last.cx - first.cx
  const chordDz = last.cz - first.cz
  const chordLen = Math.hypot(chordDx, chordDz)
  const yawRad = chordLen > 1e-4 ? Math.atan2(-chordDz, chordDx) : 0
  const cosY = Math.cos(yawRad)
  const sinY = Math.sin(yawRad)

  let minLx = Infinity
  let maxLx = -Infinity
  let minLz = Infinity
  let maxLz = -Infinity
  for (let i = 0; i < slices.length; i++) {
    const s = slices[i]
    const pad = s.halfTopW + extraHalfWidthM + 0.45
    const dx = s.cx - first.cx
    const dz = s.cz - first.cz
    const lx = dx * cosY - dz * sinY
    const lz = dx * sinY + dz * cosY
    if (lx - pad < minLx) minLx = lx - pad
    if (lx + pad > maxLx) maxLx = lx + pad
    if (lz - pad < minLz) minLz = lz - pad
    if (lz + pad > maxLz) maxLz = lz + pad
  }

  const midLx = 0.5 * (minLx + maxLx)
  const midLz = 0.5 * (minLz + maxLz)
  const deckX = first.cx + midLx * cosY + midLz * sinY
  const deckZ = first.cz - midLx * sinY + midLz * cosY
  const halfWidthX = 0.5 * (maxLx - minLx)
  const halfDepthZ = 0.5 * (maxLz - minLz)
  const boundR = halfWidthX + halfDepthZ

  const segAx = new Float64Array(segCount)
  const segAz = new Float64Array(segCount)
  const segVx = new Float64Array(segCount)
  const segVz = new Float64Array(segCount)
  const segInvLenSq = new Float64Array(segCount)
  const segY0 = new Float64Array(segCount)
  const segY1 = new Float64Array(segCount)
  const segW0 = new Float64Array(segCount)
  const segW1 = new Float64Array(segCount)

  for (let i = 0; i < segCount; i++) {
    const s0 = slices[i]
    const s1 = slices[i + 1]
    const vx = s1.cx - s0.cx
    const vz = s1.cz - s0.cz
    const lenSq = vx * vx + vz * vz
    segAx[i] = s0.cx
    segAz[i] = s0.cz
    segVx[i] = vx
    segVz[i] = vz
    segInvLenSq[i] = lenSq > 1e-8 ? 1.0 / lenSq : 0.0
    segY0[i] = s0.yTop
    segY1[i] = s1.yTop
    segW0[i] = s0.halfTopW + extraHalfWidthM
    segW1[i] = s1.halfTopW + extraHalfWidthM
  }

  return {
    id,
    kind,
    x: deckX,
    z: deckZ,
    yawRad,
    halfWidthX,
    halfDepthZ,
    sampleSurfaceY(worldX: number, worldZ: number): number | null {
      const dxB = worldX - deckX
      const dzB = worldZ - deckZ
      if (dxB > boundR || dxB < -boundR || dzB > boundR || dzB < -boundR) return null
      const lxB = dxB * cosY - dzB * sinY
      if (lxB < -halfWidthX || lxB > halfWidthX) return null
      const lzB = dxB * sinY + dzB * cosY
      if (lzB < -halfDepthZ || lzB > halfDepthZ) return null

      let bestD2 = Infinity
      let bestY: number | null = null
      for (let i = 0; i < segCount; i++) {
        const rx = worldX - segAx[i]
        const rz = worldZ - segAz[i]
        const vx = segVx[i]
        const vz = segVz[i]
        let t = (rx * vx + rz * vz) * segInvLenSq[i]
        if (t < 0) t = 0
        else if (t > 1) t = 1
        const px = rx - vx * t
        const pz = rz - vz * t
        const d2 = px * px + pz * pz
        const hw = segW0[i] + (segW1[i] - segW0[i]) * t
        if (d2 <= hw * hw && d2 < bestD2) {
          bestD2 = d2
          bestY = segY0[i] + (segY1[i] - segY0[i]) * t
        }
      }
      return bestY
    },
  }
}

/**
 * Computes Three.js `Object3D.rotation.y` so local `+X` aligns with unit vector `(ux, uz)`.
 * Under `R_y(theta)`, local `(1, 0, 0)` maps to `(cos(theta), 0, -sin(theta))`.
 */
function yawFromLocalPlusX(ux: number, uz: number): number {
  return Math.atan2(-uz, ux)
}

/**
 * Computes Three.js `Object3D.rotation.y` so local `+Z` aligns with vector `(dx, dz)`.
 * Under `R_y(theta)`, local `(0, 0, 1)` maps to `(sin(theta), 0, cos(theta))`.
 */
function yawFromLocalPlusZ(dx: number, dz: number): number {
  return Math.atan2(dx, dz)
}

/**
 * Finds the nearest water direction `(dx, dz)` from `(cx, cz)` within `[minR..maxR]`.
 */
function findWaterDirection(
  _world: NaHangWorldModel,
  cx: number,
  cz: number,
  waterPred: (x: number, z: number) => boolean,
  fallbackDx: number,
  fallbackDz: number,
  minR = 10,
  maxR = 76,
): Vec2XZ {
  let sumX = 0
  let sumZ = 0
  let weightSum = 0
  const dirs = 24
  for (let r = minR; r <= maxR; r += 6) {
    for (let i = 0; i < dirs; i++) {
      const ang = (i / dirs) * Math.PI * 2
      const sx = cx + Math.cos(ang) * r
      const sz = cz + Math.sin(ang) * r
      if (waterPred(sx, sz)) {
        const w = 1 / (r * 0.25 + 1)
        sumX += Math.cos(ang) * w
        sumZ += Math.sin(ang) * w
        weightSum += w
      }
    }
    if (weightSum > 1.5) break
  }
  if (weightSum < 1e-4) {
    const fl = Math.hypot(fallbackDx, fallbackDz) || 1
    return [fallbackDx / fl, fallbackDz / fl]
  }
  const len = Math.hypot(sumX, sumZ) || 1
  return [sumX / len, sumZ / len]
}

/**
 * Ensures floating aquaculture rafts sit strictly inside deep reservoir water (`depth >= minDepthM`)
 * across their entire rectangular footprint.
 */
function resolveSafeReservoirAnchor(
  world: NaHangWorldModel,
  startX: number,
  startZ: number,
  halfW: number,
  halfD: number,
  minDepthM = 3.3,
): Vec2XZ {
  const isFootprintValid = (cx: number, cz: number): boolean => {
    if (
      Math.abs(cx) > world.HALF_WORLD_W - halfW - 12 ||
      Math.abs(cz) > world.HALF_WORLD_D - halfD - 12
    ) {
      return false
    }
    const offsets: ReadonlyArray<Vec2XZ> = [
      [0, 0],
      [-halfW, -halfD],
      [halfW, -halfD],
      [-halfW, halfD],
      [halfW, halfD],
    ]
    for (const [ox, oz] of offsets) {
      const px = cx + ox
      const pz = cz + oz
      if (!world.isReservoirWater(px, pz) || world.getWaterDepth(px, pz) < minDepthM) {
        return false
      }
    }
    return true
  }

  if (isFootprintValid(startX, startZ)) return [startX, startZ]

  for (let radius = 6; radius <= 96; radius += 6) {
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2
      const tx = startX + Math.cos(ang) * radius
      const tz = startZ + Math.sin(ang) * radius
      if (isFootprintValid(tx, tz)) {
        return [tx, tz]
      }
    }
  }
  return [startX, startZ]
}

/**
 * Resolves exact shoreline docking coordinates for `Bến thuyền Hào Nam` so its `-Z` concrete slipway
 * tucks cleanly into the cove bank while its `+Z` pontoon dock (`z = +5m`) floats in deep reservoir water.
 */
function resolveShorelinePierPlacement(
  world: NaHangWorldModel,
  anchorX: number,
  anchorZ: number,
): { x: number; z: number; yawRad: number } {
  const [waterDx, waterDz] = findWaterDirection(
    world,
    anchorX,
    anchorZ,
    (x, z) => world.isReservoirWater(x, z) && world.getWaterDepth(x, z) >= 2.2,
    0.66,
    0.75,
    6,
    90,
  )
  const yawRad = yawFromLocalPlusZ(waterDx, waterDz)

  // March along water vector to straddle the exact 92.0m reservoir shoreline
  for (let s = -28; s <= 42; s += 2) {
    const cx = anchorX + waterDx * s
    const cz = anchorZ + waterDz * s
    const shoreX = cx - waterDx * 5.2
    const shoreZ = cz - waterDz * 5.2
    const dockX = cx + waterDx * 6.0
    const dockZ = cz + waterDz * 6.0
    const shoreH = world.getTerrainHeight(shoreX, shoreZ)
    if (
      shoreH >= world.RESERVOIR_WATER_Y - 1.4 &&
      world.isReservoirWater(dockX, dockZ) &&
      world.getWaterDepth(dockX, dockZ) >= 1.8
    ) {
      return { x: cx, z: cz, yawRad }
    }
  }
  return { x: anchorX, z: anchorZ, yawRad }
}

/**
 * Squared horizontal distance from `(px, pz)` to segment `(ax, az) -> (bx, bz)`.
 */
function distSqToSegmentXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax
  const vz = bz - az
  const lenSq = vx * vx + vz * vz
  if (lenSq < 1e-6) {
    const dx = px - ax
    const dz = pz - az
    return dx * dx + dz * dz
  }
  const t = THREE.MathUtils.clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1)
  const cx = ax + vx * t
  const cz = az + vz * t
  const dx = px - cx
  const dz = pz - cz
  return dx * dx + dz * dz
}

interface PreparedFieldPolygon {
  vertices: ReadonlyArray<readonly [number, number]>
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/**
 * Default verified Na Hang *Nà* valley agricultural field clearance envelopes (`three_right_handed_y_up`)
 * covering all 3 ethnographic Tày wet-rice & alluvial cropland zones so zero scattered boulders or
 * stray collar shrubs ever land inside paddy parcels even before caller-supplied `paddyPolygons`:
 *  1. Zone 1 — SW Sông Gâm Riverbend & `Cọn Nước` Bamboo Waterwheel Irrigated Alluvial Plain (`46.5m–50.5m`)
 *  2. Zone 2 — Downstream South Valley Alluvial Cropland Plain (South of confluence / West of `220kV` footslope & Bản Tày Nam bench)
 *  3. Zone 3 — Nà Tông Gentle Creek-Side & Valley-Margin Benches
 */
export const DEFAULT_NAHANG_FIELD_CLEARANCE_ZONES: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // Exact 29 contour-aligned *Nà* paddy & valley cropland parcels from `nahang_fields_spec.json`
  // Zone 1: `sw_song_gam_con_nuoc_alluvial` (p01..p11)
  [[-557.99, 426.39], [-555.85, 425.76], [-553.71, 425.30], [-551.61, 424.86], [-549.49, 424.84], [-549.40, 422.46], [-551.85, 422.18], [-554.32, 422.57], [-556.57, 423.17], [-558.73, 424.12]],
  [[-548.31, 427.05], [-546.19, 427.79], [-544.07, 428.62], [-541.69, 429.10], [-539.35, 429.13], [-538.78, 425.60], [-540.87, 425.15], [-542.98, 424.56], [-545.22, 423.88], [-547.58, 423.56]],
  [[-558.28, 448.33], [-559.27, 448.20], [-557.16, 449.87], [-554.60, 448.64], [-555.03, 448.72], [-554.17, 446.50], [-555.53, 446.12], [-556.84, 447.09], [-557.69, 446.02], [-559.26, 446.16]],
  [[-625.39, 450.04], [-623.88, 450.93], [-621.94, 452.98], [-619.93, 454.88], [-618.55, 457.17], [-616.45, 456.05], [-617.80, 453.23], [-620.00, 450.96], [-622.21, 448.82], [-624.25, 447.95]],
  [[-591.54, 450.83], [-590.39, 452.55], [-589.83, 453.21], [-588.02, 454.18], [-586.02, 454.84], [-585.05, 452.67], [-586.77, 451.80], [-588.25, 450.90], [-588.37, 450.77], [-589.73, 449.29]],
  [[-625.98, 455.18], [-624.56, 457.90], [-622.59, 460.24], [-621.09, 462.11], [-620.22, 464.57], [-616.82, 463.48], [-617.49, 460.29], [-619.28, 457.66], [-621.26, 455.58], [-622.92, 453.34]],
  [[-660.20, 467.71], [-660.79, 470.81], [-661.11, 474.00], [-660.97, 477.25], [-660.17, 480.33], [-656.64, 479.75], [-656.96, 476.84], [-656.91, 474.00], [-656.77, 471.16], [-656.66, 468.20]],
  [[-662.53, 482.19], [-661.93, 484.64], [-660.85, 487.14], [-658.91, 489.22], [-656.78, 490.74], [-654.45, 488.04], [-656.01, 486.42], [-657.28, 484.94], [-658.22, 483.05], [-659.22, 480.86]],
  [[-422.51, 402.97], [-419.23, 402.81], [-416.27, 402.13], [-413.46, 402.17], [-410.64, 402.17], [-410.45, 398.35], [-413.34, 397.85], [-416.75, 397.65], [-419.90, 398.55], [-422.85, 399.16]],
  [[-413.52, 407.58], [-411.58, 406.83], [-409.69, 406.38], [-407.82, 406.08], [-405.80, 406.01], [-405.63, 403.68], [-407.91, 403.44], [-410.29, 403.70], [-412.55, 404.38], [-414.52, 405.47]],
  [[-435.79, 407.55], [-433.57, 410.11], [-430.49, 412.04], [-426.99, 413.05], [-423.55, 413.09], [-423.31, 409.28], [-426.13, 408.82], [-428.53, 407.99], [-430.92, 406.70], [-433.16, 404.78]],
  // Zone 2: `south_valley_cropland_pocket` (p12..p23)
  [[-51.13, 310.40], [-52.57, 309.57], [-52.53, 311.58], [-52.40, 311.53], [-50.53, 311.97], [-49.44, 308.30], [-52.35, 307.21], [-55.60, 308.28], [-55.79, 312.45], [-53.03, 313.72]],
  [[101.51, 305.60], [99.86, 307.69], [98.54, 309.28], [99.49, 312.03], [102.16, 312.17], [102.51, 309.56], [100.58, 309.26], [101.32, 310.66], [102.31, 309.38], [103.71, 307.05]],
  [[72.94, 316.05], [75.70, 315.87], [78.48, 315.06], [80.96, 313.74], [83.33, 312.45], [82.27, 310.36], [79.78, 311.38], [77.50, 312.49], [75.18, 313.28], [72.65, 313.73]],
  [[85.55, 314.39], [86.52, 314.10], [88.64, 315.28], [92.26, 315.63], [95.70, 315.42], [95.68, 312.79], [92.37, 312.65], [89.38, 312.27], [87.06, 311.17], [84.90, 311.83]],
  [[-73.36, 315.17], [-72.78, 318.53], [-71.87, 321.85], [-70.55, 325.15], [-68.48, 327.83], [-66.55, 326.50], [-68.20, 323.96], [-69.26, 320.99], [-70.24, 317.83], [-71.09, 314.62]],
  [[-38.28, 324.14], [-34.87, 323.65], [-31.44, 322.59], [-28.41, 320.46], [-27.40, 317.56], [-29.61, 316.80], [-30.46, 318.79], [-32.61, 320.10], [-35.48, 321.08], [-38.69, 321.84]],
  [[-24.83, 316.23], [-23.25, 319.05], [-22.36, 321.70], [-22.15, 322.39], [-23.94, 323.31], [-22.96, 325.43], [-20.11, 324.07], [-19.67, 321.11], [-20.88, 317.88], [-22.84, 315.01]],
  [[-20.08, 318.36], [-18.33, 320.39], [-16.46, 322.44], [-14.21, 324.05], [-12.16, 325.72], [-10.58, 323.99], [-12.50, 322.05], [-14.59, 320.42], [-16.44, 318.55], [-18.44, 316.69]],
  [[1.10, 320.14], [3.48, 321.54], [6.11, 322.65], [8.98, 323.26], [11.66, 323.18], [11.67, 320.84], [9.26, 320.63], [6.93, 320.02], [4.63, 319.16], [2.22, 318.09]],
  [[74.80, 318.81], [76.00, 320.10], [76.66, 321.90], [77.27, 323.83], [77.67, 325.95], [80.00, 325.76], [79.87, 323.36], [79.24, 320.94], [78.15, 318.57], [76.39, 317.09]],
  [[83.51, 328.19], [84.22, 324.92], [84.79, 321.87], [85.70, 319.99], [88.22, 318.88], [87.32, 316.72], [84.00, 317.97], [82.21, 320.93], [81.62, 324.46], [81.20, 327.83]],
  [[-77.43, 320.65], [-77.44, 322.93], [-77.49, 325.29], [-77.14, 328.03], [-75.36, 329.78], [-73.47, 327.96], [-74.42, 326.81], [-74.39, 325.10], [-74.47, 322.88], [-74.79, 320.58]],
  // Zone 3: `na_tong_gentle_valley_bench` (p24..p29)
  [[-599.87, 208.22], [-596.97, 208.65], [-594.06, 208.91], [-591.14, 208.86], [-588.23, 208.62], [-588.17, 205.52], [-591.06, 205.35], [-593.95, 205.27], [-596.82, 205.15], [-599.71, 205.12]],
  [[-586.66, 208.57], [-584.34, 208.81], [-582.01, 208.77], [-579.67, 208.68], [-577.34, 208.56], [-577.38, 205.45], [-579.69, 205.18], [-581.99, 205.12], [-584.30, 205.30], [-586.62, 205.47]],
  [[-575.77, 208.40], [-572.90, 208.45], [-570.19, 208.62], [-568.11, 209.12], [-565.77, 210.37], [-564.27, 208.00], [-566.86, 206.21], [-569.80, 205.34], [-572.90, 205.28], [-575.82, 205.59]],
  [[-594.11, 213.97], [-592.19, 214.54], [-590.19, 214.90], [-588.11, 214.86], [-586.09, 214.65], [-586.03, 211.55], [-587.95, 211.36], [-589.83, 211.26], [-591.73, 211.07], [-593.69, 210.90]],
  [[-584.06, 214.01], [-581.14, 214.69], [-578.02, 214.91], [-574.93, 214.70], [-571.99, 214.19], [-572.45, 210.82], [-575.29, 210.87], [-577.98, 210.91], [-580.64, 210.88], [-583.46, 210.66]],
  [[-570.47, 214.98], [-568.18, 214.96], [-566.12, 215.03], [-564.67, 215.31], [-563.33, 215.60], [-561.89, 212.52], [-563.52, 211.64], [-565.88, 211.04], [-568.46, 211.13], [-570.79, 211.59]],
]

function prepareFieldPolygons(
  polys: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
): PreparedFieldPolygon[] {
  const out: PreparedFieldPolygon[] = []
  for (let i = 0; i < polys.length; i++) {
    const v = polys[i]
    if (!v || v.length < 3) continue
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (let k = 0; k < v.length; k++) {
      const [px, pz] = v[k]
      if (px < minX) minX = px
      if (px > maxX) maxX = px
      if (pz < minZ) minZ = pz
      if (pz > maxZ) maxZ = pz
    }
    out.push({ vertices: v, minX, maxX, minZ, maxZ })
  }
  return out
}

function isPointInsideOrNearFieldPolygons(
  wx: number,
  wz: number,
  marginM: number,
  prepared: ReadonlyArray<PreparedFieldPolygon>,
): boolean {
  const marginSq = marginM > 0 ? marginM * marginM : 0
  for (let p = 0; p < prepared.length; p++) {
    const poly = prepared[p]
    if (
      wx < poly.minX - marginM ||
      wx > poly.maxX + marginM ||
      wz < poly.minZ - marginM ||
      wz > poly.maxZ + marginM
    ) {
      continue
    }
    const verts = poly.vertices
    const n = verts.length
    let inside = false
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = verts[i][0]
      const zi = verts[i][1]
      const xj = verts[j][0]
      const zj = verts[j][1]
      const intersect =
        zi > wz !== zj > wz && wx < ((xj - xi) * (wz - zi)) / (zj - zi + 1e-12) + xi
      if (intersect) inside = !inside
    }
    if (inside) return true
    if (marginM > 0) {
      for (let i = 0; i < n; i++) {
        const a = verts[i]
        const b = verts[(i + 1) % n]
        if (distSqToSegmentXZ(wx, wz, a[0], a[1], b[0], b[1]) <= marginSq) {
          return true
        }
      }
    }
  }
  return false
}

interface WaterwheelBankPlacement {
  x: number
  z: number
  yawRad: number
  flowDirection: 1 | -1
  shoreDistM: number
  basinWorldX: number
  basinWorldZ: number
  paddySpoutWorldX: number
  paddySpoutWorldZ: number
  paddySpoutLocalX: number
  paddySpoutLocalZ: number
}

/**
 * Resolves shallow Sông Gâm riverbank placement for a Tày bamboo waterwheel (`Cọn nước`):
 *  - Strictly inside `isTailraceWater` with shallow depth `~1.1m–2.25m`
 *  - `3.1m–4.9m` off the dry riverbank along `local +Z`
 *  - Aligns wheel rim with true local Sông Gâm river flow vector (`world.getRiverFlowVector`)
 *    so `local +Z` projects the bamboo `Máng Nước` irrigation aqueduct naturally shoreward
 *    onto the fertile *Nà* alluvial paddy bench (`46.0m–48.2m`)
 *  - `>= minDistFromCafeM` clear of `La Cà Quán`, `>= 28m` clear of `Cầu Sông Gâm`,
 *    and `>= 20m` clear of any companion `Cọn Nước` wheel
 */
function resolveRiverbankWaterwheelPlacement(
  world: NaHangWorldModel,
  hintAlongX: number,
  hintAlongZ: number,
  bankSide: 'nw' | 'se',
  minDistFromCafeM: number,
  bridgeMidX: number,
  bridgeMidZ: number,
  avoidWheelXZ?: Vec2XZ,
  paddyAimTargetXZ?: Vec2XZ,
  isNearField?: (wx: number, wz: number, marginM: number) => boolean,
): WaterwheelBankPlacement {
  const [rawFlowX, rawFlowZ] = world.getRiverFlowVector(hintAlongX, hintAlongZ)
  const downLen = Math.hypot(rawFlowX, rawFlowZ) || Math.hypot(-0.88, 0.47)
  const downX = downLen > 1e-4 ? rawFlowX / downLen : -0.88
  const downZ = downLen > 1e-4 ? rawFlowZ / downLen : 0.47

  // NW wheel: local +X downstream -> local +Z faces NW bank
  // SE wheel: local -X downstream -> local +Z faces SE/South *Nà* paddy alluvial bench
  const flowDirection: 1 | -1 = bankSide === 'nw' ? 1 : -1
  const axisPlusX_X = bankSide === 'nw' ? downX : -downX
  const axisPlusX_Z = bankSide === 'nw' ? downZ : -downZ
  const yawRad = yawFromLocalPlusX(axisPlusX_X, axisPlusX_Z)
  const bankDirX = Math.sin(yawRad)
  const bankDirZ = Math.cos(yawRad)

  const cafeLm = world.landmarks.la_ca_quan_cafe

  const measureShoreDist = (wx: number, wz: number): number | null => {
    for (let d = 1.6; d <= 9.5; d += 0.3) {
      const sx = wx + bankDirX * d
      const sz = wz + bankDirZ * d
      if (!world.isTailraceWater(sx, sz) && world.getWaterSurfaceY(sx, sz) === null) {
        return d
      }
    }
    return null
  }

  let bestX = hintAlongX
  let bestZ = hintAlongZ
  let bestShoreDist = 3.8
  let bestScore = Infinity

  const cosY = Math.cos(yawRad)
  const sinY = Math.sin(yawRad)
  const landLx = 1.85 * flowDirection

  for (let along = -32; along <= 32; along += 1.5) {
    for (let cross = -20; cross <= 20; cross += 1.0) {
      const cx = hintAlongX + downX * along + bankDirX * cross
      const cz = hintAlongZ + downZ * along + bankDirZ * cross
      if (Math.abs(cx) > world.HALF_WORLD_W - 28 || Math.abs(cz) > world.HALF_WORLD_D - 28) continue
      if (!world.isTailraceWater(cx, cz)) continue
      // Ensure wheel riverward rim (-Z) also stays cleanly in tailrace water
      if (!world.isTailraceWater(cx - bankDirX * 2.2, cz - bankDirZ * 2.2)) continue

      if (avoidWheelXZ && Math.hypot(cx - avoidWheelXZ[0], cz - avoidWheelXZ[1]) < 20.5) continue
      const distCafe = Math.hypot(cx - cafeLm.x, cz - cafeLm.z)
      if (distCafe < minDistFromCafeM) continue
      const distBridge = Math.hypot(cx - bridgeMidX, cz - bridgeMidZ)
      if (distBridge < 28.0) continue

      const shoreDist = measureShoreDist(cx, cz)
      if (shoreDist === null || shoreDist < 3.0 || shoreDist > 5.2) continue

      const depth = world.getWaterDepth(cx, cz)
      if (depth < 0.95 || depth > 2.65) continue

      // Verify dry bank landing at `basinZ` is above tailrace water and below lower chute height
      const testBasinZ = THREE.MathUtils.clamp(shoreDist + 4.1, 6.2, 8.8)
      const landWx = cx + landLx * cosY + testBasinZ * sinY
      const landWz = cz - landLx * sinY + testBasinZ * cosY
      if (world.isTailraceWater(landWx, landWz)) continue
      const landH = world.getTerrainHeight(landWx, landWz)
      if (landH < world.TAILRACE_WATER_Y + 0.25 || landH > world.TAILRACE_WATER_Y + 4.05) continue

      // Verify ashore *Nà* paddy bench (`+14.8m` shoreward) stays below wheel apex (`48.4m`) for gravity irrigation!
      const testPaddyZ = THREE.MathUtils.clamp(testBasinZ + 6.8, 13.8, 15.8)
      const paddyWx = cx + landLx * 0.72 * cosY + testPaddyZ * sinY
      const paddyWz = cz - landLx * 0.72 * sinY + testPaddyZ * cosY
      if (world.isTailraceWater(paddyWx, paddyWz)) continue
      const paddyH = world.getTerrainHeight(paddyWx, paddyWz)
      if (paddyH < world.TAILRACE_WATER_Y + 1.5 || paddyH > world.TAILRACE_WATER_Y + 6.05) continue

      const depthPenalty =
        depth >= 1.2 && depth <= 2.2
          ? Math.abs(depth - 1.75) * 1.15
          : 5.5 + Math.min(Math.abs(depth - 1.2), Math.abs(depth - 2.2)) * 4.8
      const shorePenalty =
        shoreDist >= 3.2 && shoreDist <= 4.7
          ? Math.abs(shoreDist - 3.85) * 1.35
          : 4.5 + Math.abs(shoreDist - 3.85) * 3.8
      // Favor gentle fertile `46.2m–47.8m` *Nà* paddy terrace elevation ashore
      const paddyBenchPenalty = Math.max(0, Math.abs(paddyH - 47.0) - 0.85) * 1.8
      const driftPenalty = Math.abs(along) * 0.09 + Math.abs(cross) * 0.06
      const score = depthPenalty + shorePenalty + paddyBenchPenalty + driftPenalty

      if (score < bestScore) {
        bestScore = score
        bestX = cx
        bestZ = cz
        bestShoreDist = shoreDist
      }
    }
  }

  const finalBasinZ = THREE.MathUtils.clamp(bestShoreDist + 4.1, 6.2, 8.8)
  const flumeLx = 1.85 * flowDirection
  const basinWorldX = bestX + flumeLx * cosY + (finalBasinZ + 0.35) * sinY
  const basinWorldZ = bestZ - flumeLx * sinY + (finalBasinZ + 0.35) * cosY

  let paddySpoutLocalX = flumeLx * 0.72
  let paddySpoutLocalZ = THREE.MathUtils.clamp(finalBasinZ + 6.9, 13.8, 15.8)
  if (paddyAimTargetXZ) {
    const tdx = paddyAimTargetXZ[0] - bestX
    const tdz = paddyAimTargetXZ[1] - bestZ
    const targetLx = tdx * cosY - tdz * sinY
    const targetLz = tdx * sinY + tdz * cosY
    if (targetLz > finalBasinZ + 3.2) {
      const reachZ = THREE.MathUtils.clamp(targetLz - 3.4, finalBasinZ + 4.8, 15.8)
      const ratio = reachZ / targetLz
      paddySpoutLocalZ = reachZ
      paddySpoutLocalX = THREE.MathUtils.clamp(targetLx * ratio, -5.8, 5.8)
    }
  }
  // Ensure the stone distributor sill & 2.25m feeder trough stay strictly outside paddy interiors!
  if (isNearField) {
    while (paddySpoutLocalZ > finalBasinZ + 3.2) {
      const testEndZ = paddySpoutLocalZ + 2.25
      const wx0 = bestX + paddySpoutLocalX * cosY + paddySpoutLocalZ * sinY
      const wz0 = bestZ - paddySpoutLocalX * sinY + paddySpoutLocalZ * cosY
      const wx1 = bestX + paddySpoutLocalX * cosY + testEndZ * sinY
      const wz1 = bestZ - paddySpoutLocalX * sinY + testEndZ * cosY
      if (!isNearField(wx0, wz0, 1.35) && !isNearField(wx1, wz1, 0.35)) break
      paddySpoutLocalZ -= 0.55
    }
  }
  const paddySpoutWorldX = bestX + paddySpoutLocalX * cosY + paddySpoutLocalZ * sinY
  const paddySpoutWorldZ = bestZ - paddySpoutLocalX * sinY + paddySpoutLocalZ * cosY

  return {
    x: bestX,
    z: bestZ,
    yawRad,
    flowDirection,
    shoreDistM: bestShoreDist,
    basinWorldX,
    basinWorldZ,
    paddySpoutWorldX,
    paddySpoutWorldZ,
    paddySpoutLocalX,
    paddySpoutLocalZ,
  }
}

/**
 * Builds the vernacular Tày Two-Stage Bamboo Irrigation Flume & Paddy-Feeder Landing (`Hệ Máng Nước Cọn Tre Dẫn Vào Ruộng Nà`):
 *  - Stage 1 (Shoreline Settling Basin): Bridges from the built-in lower chute `(1.85 * flowDir, 4.45, 2.45)`
 *    onto a dressed-stone riverbank basin (`Bể Đá Đón Nước Ven Sông`) at `z = basinZ + 0.36`
 *  - Stage 2 (Elevated *Nà* Paddy Aqueduct): Carries apex water (`y = TAILRACE_WATER_Y + 6.36m`) along an overhead
 *    twin split-bamboo `Máng Nước` aqueduct supported on crossed bamboo X-frame crutches (`chân giá đỡ chữ X`,
 *    `-3.8m` embedded pilings) across `13.8m–15.8m` onto the SW Sông Gâm *Nà* paddy bench rim, pouring into a
 *    low fieldstone paddy-head distributor sill (`Bậc Đá Chia Nước Đầu Ruộng`) & bund-inlet bamboo trough!
 */
function buildWaterwheelBankFlumeLanding(
  world: NaHangWorldModel,
  placement: WaterwheelBankPlacement,
  seed: number,
  sharedUniforms?: GhibliShaderUniforms,
  isNearField?: (wx: number, wz: number, marginM: number) => boolean,
): THREE.Group {
  const {
    x: wwX,
    z: wwZ,
    yawRad,
    flowDirection: flowDir,
    shoreDistM,
    paddySpoutLocalX,
    paddySpoutLocalZ,
  } = placement
  const waterY = world.TAILRACE_WATER_Y
  const grp = new THREE.Group()
  grp.name = `waterwheel_bank_flume_landing_${seed}`
  grp.position.set(wwX, waterY, wwZ)
  grp.rotation.y = yawRad

  const bambooMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    roughness: 0.85,
    metalness: 0.02,
    sharedUniforms,
  })
  const greenBambooMat = createGhibliGouacheMaterial({
    color: '#7d8c54',
    roughness: 0.86,
    metalness: 0.02,
    sharedUniforms,
  })
  const rattanMat = createGhibliGouacheMaterial({
    color: '#9e7f52',
    roughness: 0.88,
    metalness: 0.01,
    sharedUniforms,
  })
  const timberMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.darkStiltTimber,
    roughness: 0.88,
    metalness: 0.02,
    sharedUniforms,
  })
  const stoneMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    roughness: 0.91,
    metalness: 0.02,
    sharedUniforms,
  })
  const warmGreyStoneMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.riprapWarmGrey,
    roughness: 0.91,
    metalness: 0.02,
    sharedUniforms,
  })
  const waterPoolMat = createGhibliGouacheMaterial({
    color: '#5eb6ab',
    roughness: 0.78,
    metalness: 0.03,
    sharedUniforms,
  })
  const waterStreamMat = createGhibliGouacheMaterial({
    color: '#d9f2ee',
    roughness: 0.76,
    metalness: 0.02,
    transparent: true,
    opacity: 0.84,
    sharedUniforms,
  })
  const mossBushMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.richMoss,
    roughness: 0.91,
    metalness: 0.01,
    sharedUniforms,
  })
  const sageBushMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.sunlitSage,
    roughness: 0.9,
    metalness: 0.01,
    sharedUniforms,
  })

  const cosY = Math.cos(yawRad)
  const sinY = Math.sin(yawRad)
  const toWorldXZ = (lx: number, lz: number): Vec2XZ => [
    wwX + lx * cosY + lz * sinY,
    wwZ - lx * sinY + lz * cosY,
  ]
  const localGroundRelY = (lx: number, lz: number): number => {
    const [wx, wz] = toWorldXZ(lx, lz)
    return world.getTerrainHeight(wx, wz) - waterY
  }

  const addStrut = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    rTop: number,
    rBot: number,
    mat: THREE.Material,
  ): void => {
    const delta = new THREE.Vector3().subVectors(p1, p0)
    const len = delta.length()
    if (len < 0.02) return
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 8), mat)
    cyl.position.copy(p0).addScaledVector(delta, 0.5)
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize())
    cyl.castShadow = true
    cyl.receiveShadow = true
    grp.add(cyl)
  }

  // 1. Upper High-Crest Collector Hood (`y = +6.42m`, `z = +1.05m`) & Lower Header Junction `(1.85 * flowDir, 4.40, 2.45)`
  const upperStart = new THREE.Vector3(0.55 * flowDir, 6.38, 1.08)
  const transferCenter = new THREE.Vector3(1.85 * flowDir, 4.4, 2.45)
  addStrut(upperStart, transferCenter, 0.11, 0.12, bambooMat)

  const upperHood = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.26, 0.48), timberMat)
  upperHood.position.set(0.55 * flowDir, 6.44, 1.08)
  upperHood.castShadow = true
  upperHood.receiveShadow = true
  grp.add(upperHood)

  // Timber & split-bamboo junction box (`Hộp Nối Máng Cọn`) uniting built-in lower chute tip
  const headerBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.68), timberMat)
  headerBox.position.copy(transferCenter)
  headerBox.castShadow = true
  headerBox.receiveShadow = true
  grp.add(headerBox)

  const headerWater = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.52), waterPoolMat)
  headerWater.position.set(transferCenter.x, transferCenter.y + 0.16, transferCenter.z)
  grp.add(headerWater)

  // 2. Stage 1 Shoreline Split-Bamboo Flume (`z = 2.45 .. basinZ`) -> Dressed-Stone Riverbank Basin
  const flumeLx = 1.85 * flowDir
  const basinZ = THREE.MathUtils.clamp(shoreDistM + 4.1, 6.2, 8.8)
  const bankRelY = Math.max(0.28, localGroundRelY(flumeLx, basinZ + 0.35))
  const spoutEnd = new THREE.Vector3(flumeLx, Math.min(4.22, Math.max(bankRelY + 0.88, 3.05)), basinZ)

  addStrut(
    new THREE.Vector3(flumeLx - 0.11, transferCenter.y - 0.02, transferCenter.z),
    new THREE.Vector3(flumeLx - 0.11, spoutEnd.y, spoutEnd.z),
    0.12,
    0.12,
    bambooMat,
  )
  addStrut(
    new THREE.Vector3(flumeLx + 0.11, transferCenter.y - 0.02, transferCenter.z),
    new THREE.Vector3(flumeLx + 0.11, spoutEnd.y, spoutEnd.z),
    0.12,
    0.12,
    greenBambooMat,
  )
  addStrut(
    new THREE.Vector3(flumeLx, transferCenter.y + 0.06, transferCenter.z + 0.15),
    new THREE.Vector3(flumeLx, spoutEnd.y + 0.06, spoutEnd.z - 0.05),
    0.09,
    0.09,
    waterPoolMat,
  )

  // 3. Crossed Bamboo A-Frame Trestle Supports (`Chân Giá Đỡ Máng Tre Chữ X`, grounded `-3.8m` deep!)
  const trestleCount = 3
  for (let ti = 0; ti < trestleCount; ti++) {
    const frac = ti / (trestleCount - 1)
    const tz = THREE.MathUtils.lerp(2.65, basinZ - 0.72, frac)
    const ty = THREE.MathUtils.lerp(transferCenter.y - 0.04, spoutEnd.y + 0.02, frac)
    const gRel = localGroundRelY(flumeLx, tz)
    const pileBotY = Math.min(-3.8, gRel - 3.6)
    const spreadX = 0.88 + (1.0 - frac * 0.25) * 0.28
    const spreadZ = 0.28

    addStrut(
      new THREE.Vector3(flumeLx - spreadX, pileBotY, tz - spreadZ),
      new THREE.Vector3(flumeLx + 0.26, ty + 0.34, tz + 0.05),
      0.068,
      0.095,
      bambooMat,
    )
    addStrut(
      new THREE.Vector3(flumeLx + spreadX, pileBotY, tz + spreadZ),
      new THREE.Vector3(flumeLx - 0.26, ty + 0.34, tz - 0.05),
      0.068,
      0.095,
      ti % 2 === 0 ? greenBambooMat : bambooMat,
    )

    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.96, 8), timberMat)
    crossbar.rotation.z = Math.PI * 0.5
    crossbar.position.set(flumeLx, ty - 0.12, tz)
    crossbar.castShadow = true
    grp.add(crossbar)

    const tieY = Math.max(0.45, gRel + 0.55)
    if (tieY < ty - 0.75) {
      const swayTie = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, spreadX * 1.55, 7), bambooMat)
      swayTie.rotation.z = Math.PI * 0.5
      swayTie.position.set(flumeLx, tieY, tz)
      grp.add(swayTie)
    }
  }
  const propGround = localGroundRelY(1.15 * flowDir, 1.45)
  addStrut(
    new THREE.Vector3(1.15 * flowDir - 0.45, Math.min(-3.8, propGround - 3.5), 1.45),
    new THREE.Vector3(1.15 * flowDir, 5.45, 1.72),
    0.068,
    0.095,
    bambooMat,
  )

  // 4. Riverbank Dressed-Stone Water Basin (`Bể Đá Đón Nước Ven Sông`)
  const basinCenterZ = basinZ + 0.36
  const basinBasePlinth = new THREE.Mesh(
    createBatteredBoxGeo(2.85, 2.55, 2.28, 1.98, Math.min(-3.8, bankRelY - 3.8), bankRelY + 0.24),
    stoneMat,
  )
  basinBasePlinth.position.set(flumeLx, 0, basinCenterZ)
  basinBasePlinth.castShadow = true
  basinBasePlinth.receiveShadow = true
  grp.add(basinBasePlinth)

  const rimH = 0.52
  const rimY = bankRelY + 0.24 + rimH * 0.5
  const frontBackWallGeo = new THREE.BoxGeometry(2.18, rimH, 0.26)
  const sideWallGeo = new THREE.BoxGeometry(0.26, rimH, 1.42)
  for (const dz of [-0.82, 0.82]) {
    const wMesh = new THREE.Mesh(frontBackWallGeo, warmGreyStoneMat)
    wMesh.position.set(flumeLx, rimY, basinCenterZ + dz)
    wMesh.castShadow = true
    wMesh.receiveShadow = true
    grp.add(wMesh)
  }
  for (const dx of [-0.96, 0.96]) {
    const wMesh = new THREE.Mesh(sideWallGeo, stoneMat)
    wMesh.position.set(flumeLx + dx, rimY, basinCenterZ)
    wMesh.castShadow = true
    wMesh.receiveShadow = true
    grp.add(wMesh)
  }

  const poolSurfaceY = bankRelY + 0.62
  const poolWater = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.12, 1.38), waterPoolMat)
  poolWater.position.set(flumeLx, poolSurfaceY, basinCenterZ)
  poolWater.receiveShadow = true
  grp.add(poolWater)

  addStrut(
    new THREE.Vector3(flumeLx, spoutEnd.y, spoutEnd.z),
    new THREE.Vector3(flumeLx, poolSurfaceY + 0.04, basinCenterZ - 0.12),
    0.075,
    0.115,
    waterStreamMat,
  )
  const splashDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.05, 10), waterStreamMat)
  splashDisc.position.set(flumeLx, poolSurfaceY + 0.07, basinCenterZ - 0.12)
  grp.add(splashDisc)

  // 5. Stage 2 — Overhead Tày `Máng Nước` Split-Bamboo Paddy-Feeder Aqueduct (`z = 1.15 .. paddySpoutLocalZ`)
  //    Monotonically slopes from wheel apex (`+6.34m` = `48.34m`) straight across the riverbank onto the
  //    fertile SW Sông Gâm *Nà* paddy bench rim, pouring into a fieldstone paddy-head distributor box!
  const paddyLx = paddySpoutLocalX
  const paddyBenchRelY = Math.max(0.45, localGroundRelY(paddyLx, paddySpoutLocalZ))
  const paddyPoolRelY = paddyBenchRelY + 0.24
  const paddySpoutRelY = THREE.MathUtils.clamp(Math.max(paddyPoolRelY + 0.62, 5.28), 5.2, 5.92)
  const highAqueductStart = new THREE.Vector3(0.68 * flowDir, 6.34, 1.15)
  const highAqueductEnd = new THREE.Vector3(paddyLx, paddySpoutRelY, paddySpoutLocalZ - 0.18)

  addStrut(
    new THREE.Vector3(highAqueductStart.x - 0.1, highAqueductStart.y, highAqueductStart.z),
    new THREE.Vector3(highAqueductEnd.x - 0.1, highAqueductEnd.y, highAqueductEnd.z),
    0.115,
    0.115,
    greenBambooMat,
  )
  addStrut(
    new THREE.Vector3(highAqueductStart.x + 0.1, highAqueductStart.y, highAqueductStart.z),
    new THREE.Vector3(highAqueductEnd.x + 0.1, highAqueductEnd.y, highAqueductEnd.z),
    0.115,
    0.115,
    bambooMat,
  )
  addStrut(
    new THREE.Vector3(highAqueductStart.x, highAqueductStart.y + 0.055, highAqueductStart.z + 0.18),
    new THREE.Vector3(highAqueductEnd.x, highAqueductEnd.y + 0.055, highAqueductEnd.z - 0.06),
    0.082,
    0.082,
    waterPoolMat,
  )

  // Four tall Tày crossed-bamboo X-crutches (`Chân Giá Đỡ Máng Nước Cao`) carrying the paddy flume ashore
  const paddyCrutchCount = 4
  for (let ci = 0; ci < paddyCrutchCount; ci++) {
    const u = (ci + 1) / (paddyCrutchCount + 0.28)
    const cx = THREE.MathUtils.lerp(highAqueductStart.x, highAqueductEnd.x, u)
    const cy = THREE.MathUtils.lerp(highAqueductStart.y, highAqueductEnd.y, u)
    const cz = THREE.MathUtils.lerp(highAqueductStart.z, highAqueductEnd.z, u)
    // Skip crutch if it sits directly inside the stone basin pool (`|cz - basinCenterZ| < 1.15`)
    if (Math.abs(cz - basinCenterZ) < 1.15 && Math.abs(cx - flumeLx) < 1.05) continue
    const gRel = localGroundRelY(cx, cz)
    const pileBot = Math.min(-3.8, gRel - 3.4)
    const spread = 0.72 + (1.0 - u * 0.35) * 0.26

    addStrut(
      new THREE.Vector3(cx - spread, pileBot, cz - 0.22),
      new THREE.Vector3(cx + 0.24, cy + 0.32, cz + 0.04),
      0.058,
      0.086,
      ci % 2 === 0 ? bambooMat : greenBambooMat,
    )
    addStrut(
      new THREE.Vector3(cx + spread, pileBot, cz + 0.22),
      new THREE.Vector3(cx - 0.24, cy + 0.32, cz - 0.04),
      0.058,
      0.086,
      ci % 2 === 0 ? greenBambooMat : bambooMat,
    )
    const saddle = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.84, 7), rattanMat)
    saddle.rotation.z = Math.PI * 0.5
    saddle.position.set(cx, cy - 0.1, cz)
    grp.add(saddle)
  }

  // Low fieldstone paddy-head distributor sill (`Bậc Đá Chia Nước Đầu Bờ Ruộng`) + pouring water jet
  const sillPlinth = new THREE.Mesh(
    createBatteredBoxGeo(1.56, 1.42, 1.24, 1.12, Math.min(-2.8, paddyBenchRelY - 2.8), paddyBenchRelY + 0.14),
    stoneMat,
  )
  sillPlinth.position.set(paddyLx, 0, paddySpoutLocalZ)
  sillPlinth.castShadow = true
  sillPlinth.receiveShadow = true
  grp.add(sillPlinth)

  const sillCurbH = 0.22
  const sillCurbY = paddyBenchRelY + 0.14 + sillCurbH * 0.5
  for (const dz of [-0.46, 0.46]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(1.16, sillCurbH, 0.16), warmGreyStoneMat)
    curb.position.set(paddyLx, sillCurbY, paddySpoutLocalZ + dz)
    curb.receiveShadow = true
    grp.add(curb)
  }
  for (const dx of [-0.52, 0.52]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.16, sillCurbH, 0.78), stoneMat)
    curb.position.set(paddyLx + dx, sillCurbY, paddySpoutLocalZ)
    curb.receiveShadow = true
    grp.add(curb)
  }
  const sillWater = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.08, 0.74), waterPoolMat)
  sillWater.position.set(paddyLx, paddyPoolRelY, paddySpoutLocalZ)
  grp.add(sillWater)

  addStrut(
    new THREE.Vector3(paddyLx, highAqueductEnd.y, highAqueductEnd.z),
    new THREE.Vector3(paddyLx, paddyPoolRelY + 0.03, paddySpoutLocalZ - 0.08),
    0.068,
    0.105,
    waterStreamMat,
  )
  const paddySplash = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.04, 10), waterStreamMat)
  paddySplash.position.set(paddyLx, paddyPoolRelY + 0.05, paddySpoutLocalZ - 0.08)
  grp.add(paddySplash)

  // Low onward split-bamboo bund-inlet feeder trough (`Máng Tre Vào Ruộng Nà`) delivering water into the paddies
  const feederEndZ = paddySpoutLocalZ + 2.25
  const feederEndGroundY = Math.max(0.35, localGroundRelY(paddyLx, feederEndZ))
  const feederStart = new THREE.Vector3(paddyLx, paddyBenchRelY + 0.2, paddySpoutLocalZ + 0.48)
  const feederEnd = new THREE.Vector3(
    paddyLx,
    Math.min(paddyBenchRelY + 0.18, feederEndGroundY + 0.15),
    feederEndZ,
  )
  addStrut(feederStart, feederEnd, 0.09, 0.09, greenBambooMat)
  addStrut(
    new THREE.Vector3(feederStart.x, feederStart.y + 0.045, feederStart.z + 0.08),
    new THREE.Vector3(feederEnd.x, feederEnd.y + 0.045, feederEnd.z - 0.06),
    0.062,
    0.062,
    waterPoolMat,
  )

  // Natural stepped mossy karst riverbank ledges & clustered leafy shrubs strictly at the riverward stone basin (never inside paddies!)
  const rockGeo = createSteppedKarstBoulderGeo(0.62, seed + 11)
  const bushGeo = createClusteredLeafyShrubTuftGeo(0.68, seed + 29)
  const rockOffsets: ReadonlyArray<readonly [number, number, number]> = [
    [-1.42, -0.55, 1.08],
    [1.45, -0.35, 0.96],
    [-1.28, 0.92, 0.88],
    [1.32, 0.98, 1.12],
  ]
  rockOffsets.forEach(([ox, oz, sc], idx) => {
    const [rwx, rwz] = toWorldXZ(flumeLx + ox, basinCenterZ + oz)
    if (isNearField?.(rwx, rwz, 1.35)) return
    const gy = localGroundRelY(flumeLx + ox, basinCenterZ + oz)
    const rock = new THREE.Mesh(rockGeo, idx % 2 === 0 ? stoneMat : warmGreyStoneMat)
    rock.position.set(flumeLx + ox, gy + 0.08, basinCenterZ + oz)
    rock.scale.set(sc * 1.15, sc * 0.72, sc)
    rock.rotation.y = (seed + idx) * 1.37
    rock.castShadow = true
    rock.receiveShadow = true
    grp.add(rock)
  })
  for (const [bx, bz, mat] of [
    [-1.58, 0.22, mossBushMat],
    [1.62, 0.34, sageBushMat],
  ] as const) {
    const [bwx, bwz] = toWorldXZ(flumeLx + bx, basinCenterZ + bz)
    if (isNearField?.(bwx, bwz, 1.25)) continue
    const gy = localGroundRelY(flumeLx + bx, basinCenterZ + bz)
    const bush = new THREE.Mesh(bushGeo, mat)
    bush.position.set(flumeLx + bx, gy + 0.26, basinCenterZ + bz)
    bush.scale.set(1.25, 0.78, 1.15)
    bush.receiveShadow = true
    grp.add(bush)
  }

  return grp
}

/**
 * Builds lived-in vernacular micro-courtyard props (maize/indigo drying rack, low stone wall,
 * stacked firewood/earthenware jar, and wooden village signpost) seated flush on local terrain.
 */
function buildVernacularCourtyardProps(
  world: NaHangWorldModel,
  centerX: number,
  centerZ: number,
  yawRad: number,
  seed: number,
  sharedUniforms?: GhibliShaderUniforms,
  isNearField?: (wx: number, wz: number, marginM: number) => boolean,
): THREE.Group {
  const grp = new THREE.Group()
  grp.name = `vernacular_courtyard_props_${seed}`

  const bambooMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    roughness: 0.85,
    metalness: 0.02,
    sharedUniforms,
  })
  const timberMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.darkStiltTimber,
    roughness: 0.88,
    metalness: 0.02,
    sharedUniforms,
  })
  const stoneMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    roughness: 0.91,
    metalness: 0.02,
    sharedUniforms,
  })
  const indigoMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.tayIndigo,
    roughness: 0.89,
    metalness: 0.01,
    side: THREE.DoubleSide,
    sharedUniforms,
  })
  const clayMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.weatheredClayTile,
    roughness: 0.8,
    metalness: 0.03,
    sharedUniforms,
  })

  const cosY = Math.cos(yawRad)
  const sinY = Math.sin(yawRad)
  const toWorldXZ = (lx: number, lz: number): Vec2XZ => [
    centerX + lx * cosY + lz * sinY,
    centerZ - lx * sinY + lz * cosY,
  ]

  // 1. Bamboo indigo-cloth & maize drying rack beside courtyard (`lx = +6.8, lz = +2.4`)
  const [rx, rz] = toWorldXZ(6.8, 2.4)
  if (!isNearField?.(rx, rz, 1.6)) {
    const ry = world.getTerrainHeight(rx, rz)
    const rack = new THREE.Group()
    rack.position.set(rx, ry, rz)
    rack.rotation.y = yawRad + 0.25
    for (const px of [-1.1, 1.1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 2.35, 7), bambooMat)
      post.position.set(px, 0.72, 0)
      post.castShadow = true
      post.receiveShadow = true
      rack.add(post)
    }
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.55, 7), bambooMat)
    crossbar.rotation.z = Math.PI * 0.5
    crossbar.position.set(0, 1.78, 0)
    rack.add(crossbar)

    for (const cx of [-0.52, 0.48]) {
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.95), indigoMat)
      cloth.position.set(cx, 1.28, 0.02)
      cloth.castShadow = true
      rack.add(cloth)
    }
    grp.add(rack)
  }

  // 2. Low dressed-limestone garden border ledges (`lx = -6.4, lz = +3.2..+6.2`)
  const stoneGeo = createSteppedKarstBoulderGeo(0.36, seed + 41)
  for (let s = 0; s < 5; s++) {
    const [sx, sz] = toWorldXZ(-6.2 + s * 0.42, 4.4 + (s % 2) * 0.22)
    if (isNearField?.(sx, sz, 1.25)) continue
    const sy = world.getTerrainHeight(sx, sz)
    const boulder = new THREE.Mesh(stoneGeo, stoneMat)
    boulder.position.set(sx, sy + 0.12, sz)
    boulder.scale.set(1.25, 0.68, 0.95)
    boulder.rotation.y = seed * 0.7 + s
    boulder.castShadow = true
    boulder.receiveShadow = true
    grp.add(boulder)
  }

  // 3. Turned earthenware rainwater chum jar near front steps (`lx = +4.4, lz = +4.8`)
  const [jx, jz] = toWorldXZ(4.4, 4.8)
  const jy = world.getTerrainHeight(jx, jz)
  const jarPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.55, 8), stoneMat)
  jarPlinth.position.set(jx, jy - 0.12, jz)
  grp.add(jarPlinth)
  const jar = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.24, 0.04),
    new THREE.Vector2(0.36, 0.38),
    new THREE.Vector2(0.31, 0.68),
    new THREE.Vector2(0.22, 0.82),
  ], 10), clayMat)
  jar.position.set(jx, jy + 0.14, jz)
  jar.castShadow = true
  jar.receiveShadow = true
  grp.add(jar)

  // 4. Timber directional village post at road edge (`lx = -4.2, lz = +6.6`)
  if (seed % 2 === 0) {
    const [px, pz] = toWorldXZ(-4.2, 6.6)
    const py = world.getTerrainHeight(px, pz)
    const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), timberMat)
    signPost.position.set(px, py + 0.75, pz)
    signPost.castShadow = true
    grp.add(signPost)
    const signBlade = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.26, 0.06), bambooMat)
    signBlade.position.set(px + 0.22 * cosY, py + 1.62, pz - 0.22 * sinY)
    signBlade.rotation.y = yawRad
    signBlade.castShadow = true
    grp.add(signBlade)
  }

  return grp
}
/**
 * Builds scenic timber angling deck & overlook pavilion props for `diem_cau_ca_fishing_spot`
 * and `se_dam_viewpoint` seated flush on terrain with deep pilings (`y = -4.5m`).
 */
function buildScenicSpotVignette(
  kind: 'fishing_spot' | 'overlook_pavilion',
  sharedUniforms?: GhibliShaderUniforms,
  shoreBankRiseM = 0.25,
): { group: THREE.Group; nocturnalMaterials: THREE.MeshStandardMaterial[] } {
  const grp = new THREE.Group()
  grp.name = `scenic_vignette_${kind}`
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  const timberMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.warmTimber,
    roughness: 0.84,
    metalness: 0.02,
    sharedUniforms,
  })
  const darkStiltMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.darkStiltTimber,
    roughness: 0.88,
    metalness: 0.02,
    sharedUniforms,
  })
  const thatchMat = createGhibliGouacheMaterial({
    color: kind === 'fishing_spot' ? KAZUO_OGA_PALETTE.palmThatch : KAZUO_OGA_PALETTE.terracottaRoof,
    roughness: 0.86,
    metalness: 0.02,
    sharedUniforms,
  })
  const stoneMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    roughness: 0.9,
    metalness: 0.02,
    sharedUniforms,
  })
  const lanternMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    emissive: KAZUO_OGA_PALETTE.lanternAmber,
    emissiveIntensity: 0.85,
    roughness: 0.76,
    metalness: 0.02,
    sharedUniforms,
  })
  nocturnalMaterials.push(lanternMat)

  const liftY = kind === 'fishing_spot' ? 0.55 : 0.0
  // Deep slope-safe foundation plinth / stilts (`y = -4.5m .. +0.3m + liftY`)
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 4.8 + liftY, 8), stoneMat)
  plinth.position.y = -2.1 + liftY * 0.5
  plinth.receiveShadow = true
  grp.add(plinth)

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.4, 0.22, 8), timberMat)
  deck.position.y = 0.32 + liftY
  deck.castShadow = true
  deck.receiveShadow = true
  grp.add(deck)

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.7, 8), darkStiltMat)
    col.position.set(Math.cos(ang) * 2.55, 1.72 + liftY, Math.sin(ang) * 2.55)
    col.castShadow = true
    grp.add(col)
  }

  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.65, 1.85, 8), thatchMat)
  roof.position.y = 3.85 + liftY
  roof.castShadow = true
  grp.add(roof)

  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.34, 8), lanternMat)
  lantern.position.set(0, 2.82 + liftY, 0)
  grp.add(lantern)

  if (kind === 'fishing_spot') {
    // Shoreward `-Z` timber boardwalk sloping DOWN from the octagonal pavilion deck (`yStart = 0.87m`)
    // onto a grounded dressed-stone beach landing step (`z = -11.6m, yEnd = shoreBankRiseM + 0.16m`)!
    const zPavilionEdge = -2.95
    const zShoreStep = -11.6
    const yStart = 0.32 + liftY
    const yEnd = Math.min(yStart - 0.04, Math.max(0.08, shoreBankRiseM + 0.16))
    const dz = zPavilionEdge - zShoreStep
    const dy = yEnd - yStart
    const gangLen = Math.hypot(dz, dy)
    // With Three.js Rx(alpha), `y' = -z * sin(alpha)`, so `y(z = -L/2) - y(z = +L/2) = L * sin(alpha) = dy`!
    const pitchX = Math.asin(THREE.MathUtils.clamp(dy / gangLen, -0.35, 0.35))

    const shoreGangway = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.2, gangLen), timberMat)
    shoreGangway.position.set(0, (yStart + yEnd) * 0.5 - 0.08, (zPavilionEdge + zShoreStep) * 0.5)
    shoreGangway.rotation.x = pitchX
    shoreGangway.castShadow = true
    shoreGangway.receiveShadow = true
    grp.add(shoreGangway)

    // Timber handrails along the boardwalk
    for (const sx of [-0.88, 0.88]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, gangLen - 0.4), timberMat)
      rail.position.set(sx, (yStart + yEnd) * 0.5 + 0.78, (zPavilionEdge + zShoreStep) * 0.5)
      rail.rotation.x = pitchX
      grp.add(rail)
      for (const uPost of [0.16, 0.5, 0.84]) {
        const pz = THREE.MathUtils.lerp(zPavilionEdge, zShoreStep, uPost)
        const py = THREE.MathUtils.lerp(yStart, yEnd, uPost)
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.96, 7), darkStiltMat)
        post.position.set(sx, py + 0.36, pz)
        grp.add(post)
      }
    }

    // Water-side lakebed pilings (`sz = -5.8m`, strictly over submerged water with tops tucked under planks)
    for (const sx of [-0.78, 0.78]) {
      const yDeckMid = THREE.MathUtils.lerp(yStart, yEnd, (-5.8 - zPavilionEdge) / (zShoreStep - zPavilionEdge))
      const gPile = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 4.8, 7), darkStiltMat)
      gPile.position.set(sx, yDeckMid - 2.52, -5.8)
      grp.add(gPile)
    }

    // Solid battered dressed-stone beach landing abutment & step buried into the dry sandy bank!
    const shoreLanding = new THREE.Mesh(
      createBatteredBoxGeo(2.8, 2.8, 2.35, 2.3, yEnd - 2.4, yEnd - 0.04),
      stoneMat,
    )
    shoreLanding.position.set(0, 0, zShoreStep - 0.45)
    shoreLanding.castShadow = true
    shoreLanding.receiveShadow = true
    grp.add(shoreLanding)

    const shoreStepLow = new THREE.Mesh(
      createBatteredBoxGeo(2.5, 1.3, 2.2, 1.0, yEnd - 2.2, yEnd - 0.18),
      stoneMat,
    )
    shoreStepLow.position.set(0, 0, zShoreStep - 1.75)
    shoreStepLow.receiveShadow = true
    grp.add(shoreStepLow)

    // Timber angling jetty extending +Z out over 92.0m reservoir water with deep lakebed pilings
    const stepDown = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.22, 1.1), timberMat)
    stepDown.position.set(0, 0.62, 3.15)
    stepDown.castShadow = true
    grp.add(stepDown)

    const jetty = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 4.8), timberMat)
    jetty.position.set(0, 0.42, 5.4)
    jetty.castShadow = true
    grp.add(jetty)
    for (const sx of [-0.75, 0.75]) {
      for (const sz of [3.8, 7.3]) {
        const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 5.6, 7), darkStiltMat)
        pile.position.set(sx, -2.35, sz)
        grp.add(pile)
      }
    }
  }

  return { group: grp, nocturnalMaterials }
}

/**
 * Transforms `DamAndSpillway`'s analytical chute flow ribbon into world space and compensates
 * for `WaterAndHydraulics`'s internal clearance lift so the water sheet hugs the concrete chute
 * (`0.0m` air gap) while strictly obeying monotonic gravity descent (`dy/ds < 0` everywhere).
 */
function buildAlignedWorldSpillwayProfile(
  world: NaHangWorldModel,
  damGroup: THREE.Group,
  damOptions: DamAndSpillwayOptions,
): SpillwayProfileSpec {
  damGroup.updateMatrixWorld(true)
  const spec = getSpillwayHydraulicsSpec(damOptions)
  const rawWorldPts = spec.flowRibbonPoints.map((pt) => pt.clone().applyMatrix4(damGroup.matrixWorld))
  const count = rawWorldPts.length
  const stations: SpillwayStation[] = []

  // Enforce strict monotonic target water surface from RESERVOIR_WATER_Y (92.0) -> TAILRACE_WATER_Y (42.0)
  let prevRenderedY = world.RESERVOIR_WATER_Y + 0.02
  for (let i = 0; i < count; i++) {
    const u = i / Math.max(1, count - 1)
    const wp = rawWorldPts[i]

    // `WaterAndHydraulics.buildSpillwaySheetGeometry` adds `+0.68 * (1 - u^3 * 0.76)` to `station.y`
    const internalLift = 0.68 * (1.0 - Math.pow(u, 3.0) * 0.76)

    let desiredSurfaceY = wp.y
    if (i === 0) {
      desiredSurfaceY = world.RESERVOIR_WATER_Y - 0.02
    } else if (i === count - 1) {
      desiredSurfaceY = world.TAILRACE_WATER_Y + 0.18
    } else {
      // Smoothly bridge the concave bucket so top surface clears the +1.15m ski-jump lip monotonically
      const bucketPad = u > 0.52 && u < 0.84 ? Math.sin(((u - 0.52) / 0.32) * Math.PI) * 1.18 : 0.0
      desiredSurfaceY = Math.min(world.RESERVOIR_WATER_Y - 0.05, wp.y + bucketPad)
    }

    // Guarantee strict monotonic descent at every station (`dy < -0.04m`)
    const minRemainingDrop = (count - 1 - i) * 0.05
    const clampedSurfaceY = Math.max(
      world.TAILRACE_WATER_Y + 0.18 + minRemainingDrop,
      Math.min(prevRenderedY - 0.05, desiredSurfaceY),
    )
    prevRenderedY = clampedSurfaceY

    const widthM =
      u < 0.18
        ? spec.chuteClearWidthM * 0.96
        : u < 0.78
          ? spec.chuteClearWidthM * 0.92
          : THREE.MathUtils.lerp(spec.chuteClearWidthM * 0.92, spec.chuteClearWidthM * 1.06, (u - 0.78) / 0.22)

    const aeration = THREE.MathUtils.clamp(
      u < 0.16 ? u * 0.85 : 0.18 + Math.pow((u - 0.16) / 0.84, 0.72) * 0.82,
      0.04,
      1.0,
    )

    stations.push({
      x: wp.x,
      y: clampedSurfaceY - internalLift,
      z: wp.z,
      widthM,
      aeration,
    })
  }

  // Ensure raw `station.y` values themselves are also strictly decreasing for programmatic audit
  for (let i = 1; i < stations.length; i++) {
    if (stations[i].y >= stations[i - 1].y - 0.02) {
      stations[i].y = stations[i - 1].y - 0.04
    }
  }

  const impactPt = stations[stations.length - 1]
  const sp = world.spillwayProfile
  const tailraceFoamPath: [number, number][] = [
    [impactPt.x, impactPt.z],
    [sp.plungePoolCenter[0], sp.plungePoolCenter[1]],
    [sp.tailraceMergeXZ[0], sp.tailraceMergeXZ[1]],
    [sp.tailraceMergeXZ[0] - 85.0, sp.tailraceMergeXZ[1] + 95.0],
  ]

  return {
    stations,
    tailraceFoamPath,
    tailraceFoamWidthM: 36.0,
  }
}

function hashGrounding(seed: number, idx: number): number {
  const s = Math.sin(seed * 12.9898 + idx * 78.233) * 43758.5453
  return s - Math.floor(s)
}

/**
 * Builds an angular, stepped Na Hang limestone karst ledge boulder (stratified horizontal
 * bedding shelves + fractured facets + flat top crown) instead of a smooth Easter-egg polyhedron.
 */
function createSteppedKarstBoulderGeo(radius: number, seed = 17): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 1)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const phaseA = hashGrounding(seed, 3) * Math.PI * 2
  const phaseB = hashGrounding(seed, 7) * Math.PI * 2
  const strataCount = 3.0

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    let y = pos.getY(i)
    let z = pos.getZ(i)
    const rXZ = Math.hypot(x, z)
    const ang = Math.atan2(z, x)
    const yn = y / Math.max(0.001, radius)

    // Angular karst facet planes + stepped sedimentary limestone shelves
    const facet =
      0.86 +
      0.16 * Math.cos(ang * 3.0 + phaseA) +
      0.11 * Math.sin(ang * 5.0 + phaseB)
    const stepT = (yn + 1.0) * 0.5 * strataCount
    const shelfIdx = Math.floor(stepT)
    const shelfFrac = stepT - shelfIdx
    const shelfRetract = 1.0 - shelfIdx * 0.09 - (shelfFrac > 0.72 ? 0.045 : 0.0)
    if (yn > 0.5) {
      y = radius * (0.5 + (yn - 0.5) * 0.36)
    } else if (yn < -0.25) {
      y = radius * (-0.25 + (yn + 0.25) * 0.56)
    }
    const radialScale = facet * shelfRetract * (yn < -0.1 ? 0.92 : 1.0)
    if (rXZ > 1e-4) {
      x *= radialScale
      z *= radialScale
    }
    pos.setXYZ(i, x, y, z)
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds a clustered, scalloped Studio Ghibli botanical shrub tuft (5 overlapping ruffled
 * foliage lobes with upward-biased Kazuo Oga canopy normal transfer) instead of a raw polyhedron.
 */
function createClusteredLeafyShrubTuftGeo(radius: number, seed = 23): THREE.BufferGeometry {
  const lobes: THREE.BufferGeometry[] = []
  const lobeSpecs: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [0.0, 0.14, 0.0, 0.68, 0.58, 0.66],
    [0.44, -0.04, 0.22, 0.54, 0.44, 0.52],
    [-0.42, -0.02, 0.26, 0.52, 0.46, 0.5],
    [0.14, 0.0, -0.44, 0.54, 0.44, 0.52],
    [-0.26, 0.08, -0.32, 0.46, 0.4, 0.46],
  ]

  for (let k = 0; k < lobeSpecs.length; k++) {
    const [ox, oy, oz, sx, sy, sz] = lobeSpecs[k]
    const sub = new THREE.IcosahedronGeometry(radius, 1)
    const p = sub.attributes.position as THREE.BufferAttribute
    const pA = hashGrounding(seed + k * 5, 11) * Math.PI * 2
    const pB = hashGrounding(seed + k * 7, 19) * Math.PI * 2
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i)
      const vy = p.getY(i)
      const vz = p.getZ(i)
      const ang = Math.atan2(vz, vx)
      // Scalloped leafy tuft margin displacement
      const ruffle =
        0.92 +
        0.13 * Math.sin(ang * 5.0 + pA) +
        0.08 * Math.cos((vy / Math.max(0.001, radius)) * 4.0 + pB)
      p.setXYZ(
        i,
        vx * sx * ruffle + ox * radius,
        vy * sy * ruffle + oy * radius,
        vz * sz * ruffle + oz * radius,
      )
    }
    sub.computeVertexNormals()
    lobes.push(sub)
  }

  const merged = mergeGeometries(lobes, false) ?? lobes[0].clone()
  for (let i = 0; i < lobes.length; i++) lobes[i].dispose()

  // Apply Kazuo Oga upward-biased canopy normal transfer so clustered foliage shades like gouache
  const pos = merged.attributes.position as THREE.BufferAttribute
  const norm = merged.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const rx = pos.getX(i)
    const ry = pos.getY(i) + radius * 0.42
    const rz = pos.getZ(i)
    const rLen = Math.hypot(rx, ry, rz) || 1
    const nx = norm.getX(i) * 0.35 + (rx / rLen) * 0.65
    const ny = norm.getY(i) * 0.35 + (ry / rLen) * 0.65
    const nz = norm.getZ(i) * 0.35 + (rz / rLen) * 0.65
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return merged
}

/**
 * Builds a battered rectangular frustum (wider base at `yBottom`, narrower cap at `yTop`)
 * for slope-safe civil stone plinths, retaining walls, and embankment shoulders.
 */
function createBatteredBoxGeo(
  bottomW: number,
  bottomD: number,
  topW: number,
  topD: number,
  yBottom: number,
  yTop: number,
): THREE.BufferGeometry {
  const bw = bottomW * 0.5
  const bd = bottomD * 0.5
  const tw = topW * 0.5
  const td = topD * 0.5
  const pos = new Float32Array([
    -bw, yBottom, -bd,
    bw, yBottom, -bd,
    bw, yBottom, bd,
    -bw, yBottom, bd,
    -tw, yTop, -td,
    tw, yTop, -td,
    tw, yTop, td,
    -tw, yTop, td,
  ])
  const idx = [
    3, 2, 6, 3, 6, 7, // +Z front (CCW outward)
    1, 0, 4, 1, 4, 5, // -Z back  (CCW outward)
    2, 1, 5, 2, 5, 6, // +X right (CCW outward)
    0, 3, 7, 0, 7, 4, // -X left  (CCW outward)
    7, 6, 5, 7, 5, 4, // +Y top   (CCW outward)
    0, 1, 2, 0, 2, 3, // -Y bottom(CCW outward)
  ]
  const indexed = new THREE.BufferGeometry()
  indexed.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  indexed.setIndex(idx)
  const uvs = new Float32Array(16)
  for (let i = 0; i < 8; i++) {
    uvs[i * 2] = (pos[i * 3] + pos[i * 3 + 2]) / 18.0
    uvs[i * 2 + 1] = pos[i * 3 + 1] / 12.0
  }
  indexed.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  const geo = indexed.toNonIndexed()
  geo.computeVertexNormals()
  return geo
}

/**
 * Fills the convex bend at `kneePt` (`connectorPts[2] -> kneePt -> seCrestEnd`) with a radial
 * swept `1:1.45` stone-riprap corner wedge + 3 curved concrete inspection berm arcs so `0%`
 * green DEM grass V-notch can appear at the dam dogleg knee.
 */
function buildMiteredKneeRiprapWedge(
  kneePt: Vec2XZ,
  prevPt: Vec2XZ,
  seEndPt: Vec2XZ,
  tailraceWaterY: number,
  crestHeightM: number,
  seToeBenchY: number,
  riprapMat: THREE.Material,
  concMat: THREE.Material,
): THREE.Group {
  const grp = new THREE.Group()
  grp.name = 'dam_knee_mitered_riprap_wedge'
  grp.position.set(kneePt[0], tailraceWaterY, kneePt[1])

  const dxA = kneePt[0] - prevPt[0]
  const dzA = kneePt[1] - prevPt[1]
  const lenA = Math.hypot(dxA, dzA) || 1
  const uxA = dxA / lenA
  const uzA = dzA / lenA
  const nDownAx = -uzA
  const nDownAz = uxA

  const dxB = seEndPt[0] - kneePt[0]
  const dzB = seEndPt[1] - kneePt[1]
  const lenB = Math.hypot(dxB, dzB) || 1
  const uxB = dxB / lenB
  const uzB = dzB / lenB
  const nDownBx = -uzB
  const nDownBz = uxB

  const thetaA = Math.atan2(nDownAz, nDownAx)
  const thetaB = Math.atan2(nDownBz, nDownBx)
  let delta = ((thetaB - thetaA + Math.PI * 3) % (Math.PI * 2)) - Math.PI
  if (Math.abs(delta) < 0.08) delta = delta >= 0 ? 0.28 : -0.28

  const slopeTopY = crestHeightM - 0.16
  const slopeBotY = seToeBenchY - tailraceWaterY - 1.5
  const skirtBotY = slopeBotY - 8.5
  const rTop = 5.9
  const rToe = rTop + (slopeTopY - slopeBotY) * 1.45 + 8.2

  // Piecewise G1-continuous spine+normal:
  //   t in [0.00..0.25]: 4.5m overlap back into NW wing along (-uxA, -uzA)
  //   t in [0.25..0.70]: smooth radial fan around kneePt (0, 0) from thetaA -> thetaB
  //   t in [0.70..1.00]: 9.5m extension along (+uxB, +uzB) past seOffsets.embankmentX0 (+6.0m) -> ZERO upper sliver!
  const evalKneeSlice = (t: number): { sx: number; sz: number; nx: number; nz: number } => {
    if (t <= 0.25) {
      const u = (0.25 - t) / 0.25
      return { sx: -uxA * (4.5 * u), sz: -uzA * (4.5 * u), nx: nDownAx, nz: nDownAz }
    }
    if (t < 0.70) {
      const u = (t - 0.25) / 0.45
      const ang = thetaA + delta * u
      return { sx: 0, sz: 0, nx: Math.cos(ang), nz: Math.sin(ang) }
    }
    const u = (t - 0.70) / 0.30
    return { sx: uxB * (9.5 * u), sz: uzB * (9.5 * u), nx: nDownBx, nz: nDownBz }
  }

  const slices = 22
  // 4 rings per slice: 0=coreTop, 1=lipTop, 2=slopeToe, 3=buriedSkirt
  const verts: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let s = 0; s <= slices; s++) {
    const t = s / slices
    const { sx, sz, nx, nz } = evalKneeSlice(t)
    const arcU = (t * (14.0 + Math.abs(delta) * (rTop + rToe) * 0.5)) / 56.0

    const ringR = [0.0, rTop, rToe, rToe + 1.2]
    const ringY = [slopeTopY, slopeTopY, slopeBotY, skirtBotY]
    for (let k = 0; k < 4; k++) {
      const vx = sx + nx * ringR[k]
      const vy = ringY[k]
      const vz = sz + nz * ringR[k]
      verts.push(vx, vy, vz)
      uvs.push(arcU, (ringR[k] - vy * 0.5) / 28.0)
    }
  }

  const flip = delta < 0
  for (let s = 0; s < slices; s++) {
    const b0 = s * 4
    const b1 = (s + 1) * 4
    for (let k = 0; k < 3; k++) {
      const i00 = b0 + k
      const i01 = b0 + k + 1
      const i10 = b1 + k
      const i11 = b1 + k + 1
      if (flip) {
        indices.push(i00, i10, i11, i00, i11, i01)
      } else {
        indices.push(i00, i11, i10, i00, i01, i11)
      }
    }
  }

  const wedgeGeo = new THREE.BufferGeometry()
  wedgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  wedgeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  wedgeGeo.setIndex(indices)
  wedgeGeo.computeVertexNormals()

  const wedgeMesh = new THREE.Mesh(wedgeGeo, riprapMat)
  wedgeMesh.castShadow = true
  wedgeMesh.receiveShadow = true
  grp.add(wedgeMesh)

  // Three curved horizontal concrete inspection berm arcs continuous across the entire extended knee
  for (const frac of [0.25, 0.5, 0.75]) {
    const by = THREE.MathUtils.lerp(slopeTopY, slopeBotY, frac)
    const br = THREE.MathUtils.lerp(rTop, rToe, frac)
    const arcSegs = 14
    for (let s = 0; s < arcSegs; s++) {
      const t0 = s / arcSegs
      const t1 = (s + 1) / arcSegs
      const s0 = evalKneeSlice(t0)
      const s1 = evalKneeSlice(t1)
      const p0x = s0.sx + s0.nx * br
      const p0z = s0.sz + s0.nz * br
      const p1x = s1.sx + s1.nx * br
      const p1z = s1.sz + s1.nz * br
      const chordLen = Math.hypot(p1x - p0x, p1z - p0z) + 0.85
      const sm = evalKneeSlice((t0 + t1) * 0.5)
      const bermSeg = new THREE.Mesh(new THREE.BoxGeometry(chordLen, 0.56, 3.65), concMat)
      bermSeg.position.set((p0x + p1x) * 0.5, by + 0.16, (p0z + p1z) * 0.5)
      bermSeg.rotation.y = yawFromLocalPlusZ(sm.nx, sm.nz)
      bermSeg.receiveShadow = true
      grp.add(bermSeg)
    }
  }

  return grp
}

/**
 * Surrounds the 342 MW Powerhouse with:
 *  1. A 3-tier Stepped Concrete & Dressed-Stone Intake Retaining Wall & Buttress Headwall Terrace
 *     behind the transformer deck (`Z = -54..-20m`), bridging `49.2m` -> `96.5m` (zero raw tan cliff pit!).
 *  2. Lush Grassy-Crowned Stone-Riprap Riverside Embankment Shoulders + Limestone Boulder Revetments
 *     against both the `+X` (SE valley bank) and `-X` (NW dividing mole) flanks.
 */
function buildPowerhouseCivilGroundingGroup(
  phWorldX: number,
  phWorldY: number,
  phWorldZ: number,
  phYaw: number,
  riprapMat: THREE.Material,
  sharedUniforms?: GhibliShaderUniforms,
): THREE.Group {
  const grp = new THREE.Group()
  grp.name = 'powerhouse_civil_grounding_and_intake_headwall'
  grp.position.set(phWorldX, phWorldY, phWorldZ)
  grp.rotation.y = phYaw

  const warmConcMat = createGhibliGouacheMaterial({
    color: '#e5ddca',
    roughness: 0.84,
    metalness: 0.02,
    sharedUniforms,
  })
  const trimConcMat = createGhibliGouacheMaterial({
    color: '#d4ccba',
    roughness: 0.86,
    metalness: 0.02,
    sharedUniforms,
  })
  const railMat = createGhibliGouacheMaterial({
    color: '#aeb6bc',
    roughness: 0.78,
    metalness: 0.06,
    sharedUniforms,
  })
  const grassCapMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.sunlitSage,
    roughness: 0.9,
    metalness: 0.01,
    sharedUniforms,
  })
  const mossShrubMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.richMoss,
    roughness: 0.9,
    metalness: 0.01,
    sharedUniforms,
  })
  const limestoneMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    roughness: 0.9,
    metalness: 0.02,
    sharedUniforms,
  })

  // --- 1. Three-Tier Stepped Intake Retaining Headwall (`Z in [-54, -20.2]`, `Y_local = -6..+47.2m`) ---
  // Tier 1: Lower dressed-stone retaining wall & drainage ledge right behind transformer deck
  const tier1 = new THREE.Mesh(createBatteredBoxGeo(96.0, 9.5, 93.0, 6.8, -8.0, 9.2), riprapMat)
  tier1.position.set(0.5, 0, -24.2)
  tier1.castShadow = true
  tier1.receiveShadow = true
  grp.add(tier1)

  const tier1Cap = new THREE.Mesh(new THREE.BoxGeometry(94.2, 0.65, 7.4), warmConcMat)
  tier1Cap.position.set(0.5, 9.45, -24.2)
  tier1Cap.receiveShadow = true
  grp.add(tier1Cap)

  const tier1Rail = new THREE.Mesh(new THREE.BoxGeometry(92.0, 0.92, 0.22), railMat)
  tier1Rail.position.set(0.5, 10.22, -20.8)
  grp.add(tier1Rail)

  // Tier 2: Middle sunlit-concrete buttressed penstock headwall terrace (`Y_local = 8.8..25.6m`)
  const tier2 = new THREE.Mesh(createBatteredBoxGeo(98.0, 15.0, 94.0, 10.5, 8.6, 25.4), warmConcMat)
  tier2.position.set(1.0, 0, -33.2)
  tier2.castShadow = true
  tier2.receiveShadow = true
  grp.add(tier2)

  const tier2Cap = new THREE.Mesh(new THREE.BoxGeometry(95.2, 0.75, 11.2), trimConcMat)
  tier2Cap.position.set(1.0, 25.7, -33.2)
  tier2Cap.receiveShadow = true
  grp.add(tier2Cap)

  // 8 rhythmic battered concrete counterfort pilasters matching the turbine hall structural bays
  for (let bi = 0; bi < 8; bi++) {
    const bx = -40.0 + bi * 11.6
    const buttress = new THREE.Mesh(createBatteredBoxGeo(2.3, 4.6, 1.7, 2.2, 9.2, 25.5), trimConcMat)
    buttress.position.set(bx, 0, -27.2)
    buttress.castShadow = true
    buttress.receiveShadow = true
    grp.add(buttress)
  }

  // 3 chamfered penstock gallery inspection portals aligned with the 3 Francis generating units
  for (const ux of [-31.0, -9.0, 13.0]) {
    const portalFrame = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.4, 1.4), trimConcMat)
    portalFrame.position.set(ux, 13.2, -26.5)
    grp.add(portalFrame)
  }

  // Tier 3: Upper stone-and-concrete intake monolith skirt rising cleanly into the `96.5m` (`+47.3m`) dam crest
  const tier3 = new THREE.Mesh(createBatteredBoxGeo(102.0, 19.0, 98.0, 13.5, 24.8, 47.0), riprapMat)
  tier3.position.set(2.0, 0, -45.2)
  tier3.castShadow = true
  tier3.receiveShadow = true
  grp.add(tier3)

  for (let ui = 0; ui < 6; ui++) {
    const ux = -36.0 + ui * 15.2
    const upperRib = new THREE.Mesh(createBatteredBoxGeo(2.6, 4.8, 1.9, 2.4, 25.5, 46.8), warmConcMat)
    upperRib.position.set(ux, 0, -37.8)
    upperRib.receiveShadow = true
    grp.add(upperRib)
  }

  // Cascading Ghibli moss/sage leafy shrub tufts softening both retaining wall ledges
  const shrubGeo = createClusteredLeafyShrubTuftGeo(1.45, 71)
  for (let si = 0; si < 14; si++) {
    const sx = -41.0 + si * 6.5 + (hashGrounding(71, si) - 0.5) * 2.2
    const onUpper = si % 2 === 1
    const sy = onUpper ? 26.2 : 9.9
    const sz = onUpper ? -28.6 : -21.4
    const bush = new THREE.Mesh(shrubGeo, si % 3 === 0 ? grassCapMat : mossShrubMat)
    bush.position.set(sx, sy, sz)
    bush.scale.set(1.35 + hashGrounding(73, si) * 0.6, 0.72, 1.05)
    bush.receiveShadow = true
    grp.add(bush)
  }

  // --- 2. Right (`+X`, SE Valley Bank) Tiered Dressed-Stone Wingwalls + Boulder Revetment ---
  // Tucked cleanly shoreward (`Z <= +14.8m` near hall, tapering back to `Z <= +8.5m` further SE — zero river overhang!)
  const seLowerRevet = new THREE.Mesh(createBatteredBoxGeo(26.0, 31.0, 21.5, 26.5, -12.5, 2.2), riprapMat)
  seLowerRevet.position.set(53.5, 0, -1.8)
  seLowerRevet.castShadow = true
  seLowerRevet.receiveShadow = true
  grp.add(seLowerRevet)

  const seGrassShoulder = new THREE.Mesh(createBatteredBoxGeo(22.0, 26.5, 18.5, 22.0, 2.0, 4.4), grassCapMat)
  seGrassShoulder.position.set(54.2, 0, -2.6)
  seGrassShoulder.receiveShadow = true
  grp.add(seGrassShoulder)

  // Upper SE flank retaining wingwall sealing raw orange bank slope (`Y_local = +3.8..+21.8m`, `Z = -26..+5m`)
  const seMidWing = new THREE.Mesh(createBatteredBoxGeo(20.5, 29.0, 16.5, 24.5, 3.8, 12.8), riprapMat)
  seMidWing.position.set(53.8, 0, -11.8)
  seMidWing.castShadow = true
  seMidWing.receiveShadow = true
  grp.add(seMidWing)

  const seMidWingCap = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.55, 24.8), warmConcMat)
  seMidWingCap.position.set(53.8, 13.05, -11.8)
  seMidWingCap.receiveShadow = true
  grp.add(seMidWingCap)

  const seUpperWing = new THREE.Mesh(createBatteredBoxGeo(19.0, 22.0, 14.8, 18.0, 12.6, 22.4), trimConcMat)
  seUpperWing.position.set(54.8, 0, -20.5)
  seUpperWing.castShadow = true
  seUpperWing.receiveShadow = true
  grp.add(seUpperWing)

  const seUpperWingCap = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.55, 18.4), warmConcMat)
  seUpperWingCap.position.set(54.8, 22.65, -20.5)
  seUpperWingCap.receiveShadow = true
  grp.add(seUpperWingCap)

  // --- 3. Left (`-X`, NW Spillway-to-Powerhouse Dividing-Mole Civil Wall) Tiered Wingwalls ---
  const nwLowerRevet = new THREE.Mesh(createBatteredBoxGeo(18.0, 32.0, 14.2, 27.5, -12.5, 2.6), riprapMat)
  nwLowerRevet.position.set(-50.8, 0, -0.5)
  nwLowerRevet.castShadow = true
  nwLowerRevet.receiveShadow = true
  grp.add(nwLowerRevet)

  const nwGrassShoulder = new THREE.Mesh(createBatteredBoxGeo(14.5, 27.0, 11.5, 22.5, 2.4, 4.6), grassCapMat)
  nwGrassShoulder.position.set(-51.4, 0, -1.5)
  nwGrassShoulder.receiveShadow = true
  grp.add(nwGrassShoulder)

  // NW spillway-to-powerhouse civil retaining wingwall (`Y_local = +2.2..+26.6m`, `Z = -28..+7m`)
  // Eliminates raw orange dirt triangles & diagonal grass slicing into the NW powerhouse gable!
  const nwMidCivilWall = new THREE.Mesh(createBatteredBoxGeo(17.5, 31.5, 13.8, 27.0, 2.2, 13.8), warmConcMat)
  nwMidCivilWall.position.set(-52.2, 0, -10.8)
  nwMidCivilWall.castShadow = true
  nwMidCivilWall.receiveShadow = true
  grp.add(nwMidCivilWall)

  const nwMidCivilCap = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.58, 27.4), trimConcMat)
  nwMidCivilCap.position.set(-52.2, 14.05, -10.8)
  nwMidCivilCap.receiveShadow = true
  grp.add(nwMidCivilCap)

  const nwUpperCivilWall = new THREE.Mesh(createBatteredBoxGeo(17.0, 23.5, 13.2, 19.2, 13.5, 26.8), riprapMat)
  nwUpperCivilWall.position.set(-52.8, 0, -21.2)
  nwUpperCivilWall.castShadow = true
  nwUpperCivilWall.receiveShadow = true
  grp.add(nwUpperCivilWall)

  const nwUpperCivilCap = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.6, 19.6), warmConcMat)
  nwUpperCivilCap.position.set(-52.8, 27.05, -21.2)
  nwUpperCivilCap.receiveShadow = true
  grp.add(nwUpperCivilCap)

  // Waterline & tiered wingwall stepped karst limestone ledges + cascading moss/sage shrubs on both flanks
  const boulderGeo = createSteppedKarstBoulderGeo(1.55, 83)
  for (let bi = 0; bi < 12; bi++) {
    const isRight = bi < 7
    const t = isRight ? bi / 6 : (bi - 7) / 4
    const bx = isRight ? 44.5 + t * 19.5 : -45.5 - t * 11.5
    const bz = isRight ? 13.8 - t * 6.5 : 15.2 - t * 5.0
    const by = -6.8 + hashGrounding(83, bi) * 1.6
    const rock = new THREE.Mesh(boulderGeo, limestoneMat)
    rock.position.set(bx, by, bz)
    rock.rotation.set(hashGrounding(89, bi), hashGrounding(97, bi) * 3.1, 0)
    rock.scale.set(1.2 + hashGrounding(101, bi) * 0.7, 0.78, 1.05 + hashGrounding(103, bi) * 0.5)
    rock.castShadow = true
    rock.receiveShadow = true
    grp.add(rock)

    const bankBush = new THREE.Mesh(shrubGeo, bi % 2 === 0 ? mossShrubMat : grassCapMat)
    bankBush.position.set(bx + (isRight ? 1.8 : -1.8), 4.5, bz - 5.5)
    bankBush.scale.set(1.4, 0.85, 1.25)
    grp.add(bankBush)
  }

  // Upper wingwall ledge boulders & shrubs softening the SE & NW civil transitions into hillside turf
  for (let wi = 0; wi < 10; wi++) {
    const isRight = wi < 5
    const u = (wi % 5) / 4
    const wx = isRight ? 49.5 + u * 10.5 : -48.5 - u * 8.5
    const wz = -6.5 - u * 18.0
    const wy = isRight ? 13.3 + (wi % 2) * 9.3 : 14.3 + (wi % 2) * 12.7
    const ledgeRock = new THREE.Mesh(boulderGeo, limestoneMat)
    ledgeRock.position.set(wx, wy, wz)
    ledgeRock.scale.set(1.05, 0.68, 0.92)
    ledgeRock.rotation.y = wi * 1.41
    ledgeRock.castShadow = true
    ledgeRock.receiveShadow = true
    grp.add(ledgeRock)

    const ledgeBush = new THREE.Mesh(shrubGeo, wi % 2 === 0 ? mossShrubMat : grassCapMat)
    ledgeBush.position.set(wx + (isRight ? 1.4 : -1.4), wy + 0.35, wz - 0.8)
    ledgeBush.scale.set(1.32, 0.76, 1.15)
    ledgeBush.receiveShadow = true
    grp.add(ledgeBush)
  }

  return grp
}

interface CraftCompoundPose {
  id: string
  x: number
  y: number
  z: number
  yaw: number
  rx: number
  rz: number
  withSteppingStones: boolean
  seed: number
}

interface GroundingSystemInputs {
  world: NaHangWorldModel
  riprapMat: THREE.Material
  weirCenter: Vec2XZ
  chuteEnd: Vec2XZ
  nwDamCrestEnd: Vec2XZ
  kneePt: Vec2XZ
  seCrestEnd: Vec2XZ
  seEmbankmentLengthM: number
  bridgeWest: { x: number; z: number }
  bridgeEast: { x: number; z: number }
  bridgeWestSocket: { x: number; y: number; z: number }
  bridgeEastSocket: { x: number; y: number; z: number }
  bridgeDeckY: number
  bridgeYaw: number
  cafePose: { x: number; y: number; z: number; yaw: number }
  campPose: { x: number; y: number; z: number; yaw: number }
  subPose: { x: number; y: number; z: number; yaw: number }
  pylonPoses: ReadonlyArray<{ x: number; y: number; z: number; yaw: number }>
  homesteadPoses: ReadonlyArray<{ id: LandmarkId; x: number; y: number; z: number; yaw: number; seed: number }>
  craftPoses: ReadonlyArray<CraftCompoundPose>
  overlookPose: { x: number; y: number; z: number; yaw: number }
  fishingPose: { x: number; y: number; z: number; yaw: number }
  collidersOut: WorldSolidColliderSpec[]
  decksOut: WalkableDeckSurfaceSpec[]
  sharedUniforms?: GhibliShaderUniforms
  isNearField?: (wx: number, wz: number, marginM: number) => boolean
  exclusionZones?: ReadonlyArray<{ x: number; z: number; radiusM: number }>
}

/**
 * Builds an irregular 8-sided natural flagstone geometry with a gentle `+0.042m` domed top crown
 * and a `-0.42m` recessed earth skirt so stepping stones never float or show rigid BoxGeometry edges.
 */
function createOrganicFlagstoneGeo(seed: number): THREE.BufferGeometry {
  const sides = 8
  const pos: number[] = [0, 0.042, 0] // 0: domed crown center
  const uvs: number[] = [0.5, 0.5]

  const radii: Array<readonly [number, number]> = []
  for (let k = 0; k < sides; k++) {
    const ang = (k / sides) * Math.PI * 2 + (hashGrounding(seed, k + 3) - 0.5) * 0.18
    const rx = (0.58 + hashGrounding(seed + 7, k) * 0.2) * 1.05
    const rz = (0.44 + hashGrounding(seed + 19, k) * 0.16) * 1.02
    const px = Math.cos(ang) * rx
    const pz = Math.sin(ang) * rz
    radii.push([px, pz])
    pos.push(px, 0.022 + (hashGrounding(seed + 31, k) - 0.5) * 0.008, pz)
    uvs.push(0.5 + px * 0.5, 0.5 + pz * 0.5)
  }
  for (let k = 0; k < sides; k++) {
    const [px, pz] = radii[k]
    pos.push(px * 0.84, -0.42, pz * 0.84)
    uvs.push(0.5 + px * 0.42, 0.5 + pz * 0.42)
  }

  const idx: number[] = []
  for (let k = 0; k < sides; k++) {
    const topK = 1 + k
    const topNext = 1 + ((k + 1) % sides)
    const botK = 1 + sides + k
    const botNext = 1 + sides + ((k + 1) % sides)
    // Upward crown triangle
    idx.push(0, topNext, topK)
    // Outward recessed stone skirt quad
    idx.push(topK, topNext, botNext, topK, botNext, botK)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

/**
 * Lofts a multi-slice battered roadway/embankment strip along `slices`, where each slice defines
 * center `(cx, cz)`, forward unit tangent `(tx, tz)`, top deck elevation `yTop`, bottom skirt `yBot`,
 * top half-width `halfTopW`, and bottom half-width `halfBotW`.
 */
function createLoftedRoadStripGeo(
  slices: ReadonlyArray<{
    cx: number
    cz: number
    tx: number
    tz: number
    yTop: number
    yBot: number
    halfTopW: number
    halfBotW: number
    arcM: number
  }>,
): THREE.BufferGeometry {
  const pos: number[] = []
  const uvs: number[] = []
  const idx: number[] = []

  for (let i = 0; i < slices.length; i++) {
    const s = slices[i]
    // Right-hand lateral vector R = T x Y_up = (-tz, 0, tx)
    const rx = -s.tz
    const rz = s.tx
    const lats = [-s.halfBotW, -s.halfTopW, s.halfTopW, s.halfBotW]
    const ys = [s.yBot, s.yTop, s.yTop, s.yBot]
    for (let k = 0; k < 4; k++) {
      pos.push(s.cx + rx * lats[k], ys[k], s.cz + rz * lats[k])
      uvs.push(s.arcM / 14.0, (lats[k] + s.halfBotW) / Math.max(1.0, s.halfBotW * 2.0))
    }
  }

  for (let i = 0; i < slices.length - 1; i++) {
    const b0 = i * 4
    const b1 = (i + 1) * 4
    for (let k = 0; k < 3; k++) {
      const i00 = b0 + k
      const i01 = b0 + k + 1
      const i10 = b1 + k
      const i11 = b1 + k + 1
      idx.push(i00, i01, i11, i00, i11, i10)
    }
  }

  // End caps at start (i = 0) and end (i = last)
  idx.push(0, 2, 1, 0, 3, 2)
  const last = (slices.length - 1) * 4
  idx.push(last + 0, last + 1, last + 2, last + 0, last + 2, last + 3)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

/**
 * Samples `(x, z)` and forward unit tangent `(tx, tz)` along a `RoadCorridor`'s polyline at `targetStationM`.
 */
function sampleRoadCorridorAtStation(
  samples: ReadonlyArray<{ x: number; z: number; stationM: number }>,
  targetStationM: number,
  stationDir: 1 | -1,
): { x: number; z: number; tx: number; tz: number } {
  if (samples.length === 0) {
    return { x: 0, z: 0, tx: 1, tz: 0 }
  }
  if (samples.length === 1) {
    return { x: samples[0].x, z: samples[0].z, tx: stationDir, tz: 0 }
  }
  const clamped = THREE.MathUtils.clamp(
    targetStationM,
    samples[0].stationM,
    samples[samples.length - 1].stationM,
  )
  let seg = 0
  for (let i = 0; i < samples.length - 1; i++) {
    if (clamped <= samples[i + 1].stationM || i === samples.length - 2) {
      seg = i
      break
    }
  }
  const s0 = samples[seg]
  const s1 = samples[seg + 1]
  const span = Math.max(1e-4, s1.stationM - s0.stationM)
  const f = THREE.MathUtils.clamp((clamped - s0.stationM) / span, 0, 1)
  const x = THREE.MathUtils.lerp(s0.x, s1.x, f)
  const z = THREE.MathUtils.lerp(s0.z, s1.z, f)
  const dx = (s1.x - s0.x) * stationDir
  const dz = (s1.z - s0.z) * stationDir
  const len = Math.hypot(dx, dz) || 1
  return { x, z, tx: dx / len, tz: dz / len }
}

/**
 * Hand-crafted 3D Studio Ghibli Terrain-Connection Collar System:
 * Grounds every civil & vernacular asset seamlessly into the Na Hang terrain with dressed-stone
 * wingwalls, sloped bridge & dam-crest approach transition aprons, curved dry-stone `bờ đá`
 * retaining walls, terrain-conforming natural stepping flagstones, and craft workshop boulder/fern collars.
 */
function buildGhibliTerrainGroundingSystem(inp: GroundingSystemInputs): THREE.Group {
  const { world, riprapMat, sharedUniforms } = inp
  const grp = new THREE.Group()
  grp.name = 'GhibliTerrainGroundingCollars'

  const dressedStoneMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    roughness: 0.9,
    metalness: 0.02,
    sharedUniforms,
  })
  const warmGreyStoneMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.riprapWarmGrey,
    roughness: 0.91,
    metalness: 0.02,
    sharedUniforms,
  })
  const sunlitConcMat = createGhibliGouacheMaterial({
    color: '#e6decc',
    roughness: 0.84,
    metalness: 0.02,
    sharedUniforms,
  })
  const weatheredAsphaltMat = createGhibliGouacheMaterial({
    color: '#6e706e',
    roughness: 0.89,
    metalness: 0.02,
    sharedUniforms,
  })
  const warmSandstoneFlagMat = createGhibliGouacheMaterial({
    color: '#b8a386',
    roughness: 0.9,
    metalness: 0.02,
    sharedUniforms,
  })
  const riverSlateFlagMat = createGhibliGouacheMaterial({
    color: '#928c7f',
    roughness: 0.91,
    metalness: 0.02,
    sharedUniforms,
  })
  const ochreCobbleFlagMat = createGhibliGouacheMaterial({
    color: '#c2af93',
    roughness: 0.89,
    metalness: 0.02,
    sharedUniforms,
  })
  const timberCurbMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.darkStiltTimber,
    roughness: 0.88,
    metalness: 0.02,
    sharedUniforms,
  })
  const bambooFenceMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    roughness: 0.86,
    metalness: 0.02,
    sharedUniforms,
  })
  const sageBushMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.sunlitSage,
    roughness: 0.9,
    metalness: 0.01,
    sharedUniforms,
  })
  const mossBushMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.richMoss,
    roughness: 0.91,
    metalness: 0.01,
    sharedUniforms,
  })
  const viridianBushMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.deepViridian,
    roughness: 0.91,
    metalness: 0.01,
    sharedUniforms,
  })
  const blossomAccentMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.hoaBanBlush,
    roughness: 0.86,
    metalness: 0.01,
    sharedUniforms,
  })

  // Shared organic Studio Ghibli geometries (disposed automatically via `root.traverse` on unmount)
  // Clustered scalloped leafy shrub tufts + angular stepped karst limestone ledges (zero Easter-egg balls!)
  const lobeGeo = createClusteredLeafyShrubTuftGeo(1.0, 107)
  const boulderGeo = createSteppedKarstBoulderGeo(1.0, 113)
  const flagstoneGeos = [
    createOrganicFlagstoneGeo(101),
    createOrganicFlagstoneGeo(211),
    createOrganicFlagstoneGeo(307),
  ]
  const flagstoneMats = [warmSandstoneFlagMat, riverSlateFlagMat, ochreCobbleFlagMat]

  // Mirror `World3DCanvas` perimeter terrace-pad easing so stepping stones, pebbles & shrubs
  // hug the exact rendered terrain mesh surface (`0.000m` step error!)
  const terracePadSpecs = [
    { x: world.landmarks.la_ca_quan_cafe.x, z: world.landmarks.la_ca_quan_cafe.z, rInner: 8.5, rOuter: 19.0, maxCut: 1.8 },
    { x: world.landmarks.na_hang_camping.x, z: world.landmarks.na_hang_camping.z, rInner: 10.5, rOuter: 22.0, maxCut: 1.2 },
    { x: world.landmarks.substation_220kv.x, z: world.landmarks.substation_220kv.z, rInner: 34.0, rOuter: 54.0, maxCut: 2.2 },
    { x: world.landmarks.tay_homestead_west_1.x, z: world.landmarks.tay_homestead_west_1.z, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { x: world.landmarks.tay_homestead_west_2.x, z: world.landmarks.tay_homestead_west_2.z, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { x: world.landmarks.tay_homestead_west_3.x, z: world.landmarks.tay_homestead_west_3.z, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { x: world.landmarks.tay_homestead_west_4.x, z: world.landmarks.tay_homestead_west_4.z, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { x: world.landmarks.tay_homestead_south_1.x, z: world.landmarks.tay_homestead_south_1.z, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { x: world.landmarks.tay_homestead_south_2.x, z: world.landmarks.tay_homestead_south_2.z, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { x: world.landmarks.tay_homestead_south_3.x, z: world.landmarks.tay_homestead_south_3.z, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { x: -584, z: 254, rInner: 8.5, rOuter: 17.0, maxCut: 1.4 },
    { x: -598, z: 274, rInner: 5.5, rOuter: 12.0, maxCut: 1.1 },
    { x: -622, z: 246, rInner: 5.5, rOuter: 12.0, maxCut: 1.1 },
    { x: -576, z: 236, rInner: 8.0, rOuter: 16.5, maxCut: 1.6 },
  ].map((p) => ({ ...p, centerY: world.getTerrainHeight(p.x, p.z) }))

  const sampleRenderedGroundY = (x: number, z: number): number => {
    let h = world.getTerrainHeight(x, z)
    if (world.isTailraceWater(x, z) || world.isReservoirWater(x, z)) return h
    for (let i = 0; i < terracePadSpecs.length; i++) {
      const tp = terracePadSpecs[i]
      const dxT = x - tp.x
      const dzT = z - tp.z
      if (Math.abs(dxT) > tp.rOuter || Math.abs(dzT) > tp.rOuter) continue
      const r = Math.hypot(dxT, dzT)
      if (r > 1.5 && r < tp.rOuter) {
        const wIn = THREE.MathUtils.smoothstep(r, 1.5, tp.rInner * 0.55)
        const wOut = 1.0 - THREE.MathUtils.smoothstep(r, tp.rInner, tp.rOuter)
        const wPad = wIn * wOut * 0.68
        if (wPad > 0.001) {
          const clampedTarget = THREE.MathUtils.clamp(tp.centerY, h - tp.maxCut, h + tp.maxCut * 0.65)
          h = THREE.MathUtils.lerp(h, clampedTarget, wPad)
        }
      }
    }
    return h
  }

  const resolveParentWorldXZ = (parent: THREE.Object3D, lx: number, lz: number): Vec2XZ => {
    if (parent === grp) return [lx, lz]
    const c = Math.cos(parent.rotation.y)
    const s = Math.sin(parent.rotation.y)
    return [parent.position.x + lx * c + lz * s, parent.position.z - lx * s + lz * c]
  }

  const isInsideExclusionZone = (wx: number, wz: number, objRadiusM: number): boolean => {
    const zones = inp.exclusionZones
    if (!zones) return false
    for (let i = 0; i < zones.length; i++) {
      const ez = zones[i]
      const minDist = ez.radiusM + objRadiusM
      const dx = wx - ez.x
      const dz = wz - ez.z
      if (dx * dx + dz * dz < minDist * minDist) return true
    }
    return false
  }

  const addGhibliShrubCluster = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    scale: number,
    seed: number,
    withBlossom = false,
  ): void => {
    const [swx, swz] = resolveParentWorldXZ(parent, x, z)
    if (inp.isNearField?.(swx, swz, scale * 1.15 + 0.9)) return
    if (isInsideExclusionZone(swx, swz, scale * 1.15)) return
    const cluster = new THREE.Group()
    cluster.position.set(x, y, z)
    const mats = [mossBushMat, sageBushMat, viridianBushMat]
    for (let k = 0; k < 3; k++) {
      const ang = seed * 2.1 + k * 2.09
      const rad = k === 0 ? 0.0 : 0.52 * scale
      const lobe = new THREE.Mesh(lobeGeo, mats[(seed + k) % 3])
      lobe.position.set(Math.cos(ang) * rad, (k === 0 ? 0.58 : 0.42) * scale, Math.sin(ang) * rad)
      lobe.scale.set(
        (k === 0 ? 1.18 : 0.88) * scale,
        (k === 0 ? 0.78 : 0.62) * scale,
        (k === 0 ? 1.12 : 0.86) * scale,
      )
      lobe.receiveShadow = true
      cluster.add(lobe)
    }
    if (withBlossom) {
      const tuft = new THREE.Mesh(lobeGeo, blossomAccentMat)
      tuft.position.set(0.18 * scale, 0.92 * scale, -0.12 * scale)
      tuft.scale.set(0.46 * scale, 0.34 * scale, 0.46 * scale)
      cluster.add(tuft)
    }
    parent.add(cluster)
  }

  let boulderColliderSeq = 0
  const addBoulder = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    seed: number,
    parentStructureId = 'terrain_grounding',
  ): void => {
    const [bwx, bwz] = resolveParentWorldXZ(parent, x, z)
    // Strictly prevent any boulder mesh or solid boulder collider inside or near *Nà* agricultural fields
    // or inside artisan / weir-pool exclusion pads!
    if (inp.isNearField?.(bwx, bwz, Math.max(rx, rz) + 1.35)) return
    if (isInsideExclusionZone(bwx, bwz, Math.max(rx, rz))) return

    const rock = new THREE.Mesh(boulderGeo, seed % 2 === 0 ? dressedStoneMat : warmGreyStoneMat)
    rock.position.set(x, y, z)
    rock.rotation.set(hashGrounding(seed, 1) * 0.6, hashGrounding(seed, 2) * 6.28, hashGrounding(seed, 3) * 0.5)
    rock.scale.set(rx, ry, rz)
    rock.castShadow = true
    rock.receiveShadow = true
    parent.add(rock)

    // Register solid circular boulder sub-collider for grounding rocks tall/wide enough to block walking (>= 0.62m high, >= 0.95m wide)
    // while keeping active road shoulders (`distanceM < 7.5m`) unobstructed for scooters, villagers, and road walking.
    if (
      ry >= 0.62 &&
      Math.max(rx, rz) >= 0.95 &&
      parentStructureId !== 'cay_neu_tay_village_plaza' &&
      parentStructureId !== 'cay_neu_riverside_festival'
    ) {
      const wx = bwx
      const wy = parent === grp ? y : parent.position.y + y
      const wz = bwz
      if (world.queryRoadNearest(wx, wz).distanceM >= 7.5) {
        const rad = Math.max(0.48, Math.sqrt(rx * rz) * 0.76)
        const bankGroundY = world.getTerrainHeight(wx, wz)
        inp.collidersOut.push({
          id: `${parentStructureId}__grounding_boulder_${++boulderColliderSeq}`,
          parentStructureId,
          kind: 'circle',
          x: wx,
          z: wz,
          yawRad: parent.rotation.y,
          halfExtentsXZ: [rad, rad],
          radiusM: rad,
          bottomY: Math.min(wy - ry - 0.6, bankGroundY - 1.5),
          topY: wy + ry + 0.35,
          tag: 'boulder',
        })
      }
    }
  }

  // Reusable world-space terrain-conforming natural stepping flagstone trail (`5-7` irregular warm sandstone/slate stones)
  const upVec = new THREE.Vector3(0, 1, 0)
  const slopeVec = new THREE.Vector3()
  const yawQuat = new THREE.Quaternion()
  const tiltQuat = new THREE.Quaternion()
  const placeNaturalSteppingStoneTrail = (
    originX: number,
    originZ: number,
    yaw: number,
    startLz: number,
    dirSignZ: 1 | -1,
    stoneCount: number,
    spacingM: number,
    seed: number,
  ): void => {
    const cosY = Math.cos(yaw)
    const sinY = Math.sin(yaw)
    for (let st = 0; st < stoneCount; st++) {
      const lz = startLz + dirSignZ * st * spacingM
      const lx = Math.sin(st * 1.05 + seed * 0.17) * 0.36
      const wx = originX + lx * cosY + lz * sinY
      const wz = originZ - lx * sinY + lz * cosY
      if (world.isTailraceWater(wx, wz) || world.isReservoirWater(wx, wz)) continue
      if (inp.isNearField?.(wx, wz, 1.15)) continue

      const wy = sampleRenderedGroundY(wx, wz)
      const eps = 0.55
      const dhx = sampleRenderedGroundY(wx + eps, wz) - sampleRenderedGroundY(wx - eps, wz)
      const dhz = sampleRenderedGroundY(wx, wz + eps) - sampleRenderedGroundY(wx, wz - eps)
      // Clamp subtle slope conformity (`<= 0.24 rad`) so stones hug hills naturally
      const nx = THREE.MathUtils.clamp(-dhx / (2 * eps), -0.24, 0.24)
      const nz = THREE.MathUtils.clamp(-dhz / (2 * eps), -0.24, 0.24)
      slopeVec.set(nx, 1.0, nz).normalize()
      tiltQuat.setFromUnitVectors(upVec, slopeVec)
      yawQuat.setFromAxisAngle(upVec, yaw + (hashGrounding(seed + st, 5) - 0.5) * 0.65)

      const stone = new THREE.Mesh(
        flagstoneGeos[(seed + st) % flagstoneGeos.length],
        flagstoneMats[(seed + st * 2) % flagstoneMats.length],
      )
      stone.position.set(wx, wy + 0.008, wz)
      stone.quaternion.copy(tiltQuat).multiply(yawQuat)
      const scXZ = 0.92 + hashGrounding(seed + st, 11) * 0.28
      stone.scale.set(scXZ, 1.0, scXZ * (0.88 + hashGrounding(seed + st, 17) * 0.22))
      stone.receiveShadow = true
      grp.add(stone)

      // Flanking mossy river pebbles & low cushion tufts along the stepping stone margin
      if (st % 2 === 0) {
        const side = st % 4 === 0 ? 1 : -1
        const px = wx + cosY * side * (0.78 + hashGrounding(seed, st + 21) * 0.22)
        const pz = wz - sinY * side * (0.78 + hashGrounding(seed, st + 21) * 0.22)
        const py = sampleRenderedGroundY(px, pz)
        addBoulder(grp, px, py + 0.03, pz, 0.28, 0.16, 0.23, seed + st * 7 + 3)
      } else if (st === 1 || st === stoneCount - 2) {
        const side = st === 1 ? -1 : 1
        const sx = wx + cosY * side * 0.98
        const sz = wz - sinY * side * 0.98
        const sy = sampleRenderedGroundY(sx, sz)
        addGhibliShrubCluster(grp, sx, sy + 0.04, sz, 0.46, seed + st * 13, false)
      }
    }
  }

  // ==========================================================================
  // A. NW Spillway Chute Outer Flanks, SE CFRD Dam Toe & Dam Crest Abutment Collars
  // ==========================================================================
  const dxCh = inp.chuteEnd[0] - inp.weirCenter[0]
  const dzCh = inp.chuteEnd[1] - inp.weirCenter[1]
  const lenCh = Math.hypot(dxCh, dzCh) || 1
  const uxCh = dxCh / lenCh
  const uzCh = dzCh / lenCh
  const nxCh = -uzCh
  const nzCh = uxCh

  const sampleOuterChuteShoulderY = (sCh: number, rawH: number): number => {
    let floorY = 80.0
    if (sCh > 8.0 && sCh <= 56.0) {
      floorY = THREE.MathUtils.lerp(80.0, 48.0, (sCh - 8.0) / 48.0)
    } else if (sCh > 56.0 && sCh <= 100.0) {
      floorY = 46.2
    } else if (sCh > 100.0) {
      floorY = THREE.MathUtils.lerp(46.2, 39.2, THREE.MathUtils.clamp((sCh - 100.0) / 38.0, 0, 1))
    }
    return THREE.MathUtils.lerp(rawH, Math.max(world.TAILRACE_WATER_Y + 0.8, floorY + 7.2), 0.72)
  }

  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const sCh = 10.0 + i * 10.2
      const lat = 40.6 + (i % 2) * 2.1
      const wx = inp.weirCenter[0] + uxCh * sCh + nxCh * side * lat
      const wz = inp.weirCenter[1] + uzCh * sCh + nzCh * side * lat
      if (world.isTailraceWater(wx, wz) || world.isReservoirWater(wx, wz)) continue
      const wy = sampleOuterChuteShoulderY(sCh, world.getTerrainHeight(wx, wz))
      const seed = 300 + i * 7 + (side > 0 ? 50 : 0)

      // Sloped mossy riprap collar block tucked right against the outer concrete training wall
      const collar = new THREE.Mesh(createBatteredBoxGeo(6.4, 11.2, 4.2, 9.6, -5.5, 1.35), riprapMat)
      collar.position.set(wx - nxCh * side * 1.4, wy, wz - nzCh * side * 1.4)
      collar.rotation.y = yawFromLocalPlusZ(uxCh, uzCh)
      collar.receiveShadow = true
      grp.add(collar)

      addBoulder(grp, wx + nxCh * side * 1.2, wy + 0.35, wz + nzCh * side * 1.2, 2.2, 1.45, 1.85, seed, 'cfrd_dam_nw_headworks')
      addGhibliShrubCluster(grp, wx + nxCh * side * 2.6, wy + 0.25, wz + nzCh * side * 2.6, 1.65, seed + 3, i % 4 === 0)
    }
  }

  // SE CFRD Dam Toe (`DL 279` side): Limestone boulder clusters, toe drainage curb & meadow shrubs
  const dxSe = inp.seCrestEnd[0] - inp.kneePt[0]
  const dzSe = inp.seCrestEnd[1] - inp.kneePt[1]
  const lenSe = Math.hypot(dxSe, dzSe) || 1
  const uxSe = dxSe / lenSe
  const uzSe = dzSe / lenSe
  const nDownSeX = -uzSe
  const nDownSeZ = uxSe
  for (let i = 0; i < 14; i++) {
    const sSe = 16.0 + (i / 13) * Math.max(80.0, inp.seEmbankmentLengthM - 36.0)
    const dToe = 46.8 + (hashGrounding(401, i) - 0.5) * 2.4
    const wx = inp.kneePt[0] + uxSe * sSe + nDownSeX * dToe
    const wz = inp.kneePt[1] + uzSe * sSe + nDownSeZ * dToe
    if (Math.abs(wx) > world.HALF_WORLD_W - 24 || Math.abs(wz) > world.HALF_WORLD_D - 24) continue
    const wy = Math.min(world.getTerrainHeight(wx, wz), 69.2)
    addBoulder(grp, wx, wy + 0.2, wz, 2.1, 1.25, 1.7, 420 + i, 'cfrd_dam_spillway')
    if (i % 2 === 0) {
      addGhibliShrubCluster(grp, wx + nDownSeX * 2.4, wy + 0.1, wz + nDownSeZ * 2.4, 1.45, 460 + i, i % 6 === 0)
    }
  }

  // Dam Crest Abutment Collars & Crest-to-Terrain Transition Aprons (`nwDamCrestEnd` & `seCrestEnd`)
  // Prevents hillside green grass/turf (`96.8m..98.8m`) from poking up above the `96.5m` dam crest road!
  {
    const crestSamples = world.roads.dam_crest_road?.samples ?? []
    const damEnds: ReadonlyArray<{
      pt: Vec2XZ
      outUx: number
      outUz: number
      crestDeckY: number
      tag: string
    }> = [
      {
        pt: inp.nwDamCrestEnd,
        outUx: -(world.damCrestPolyline[1][0] - inp.nwDamCrestEnd[0]) /
          (Math.hypot(
            world.damCrestPolyline[1][0] - inp.nwDamCrestEnd[0],
            world.damCrestPolyline[1][1] - inp.nwDamCrestEnd[1],
          ) || 1),
        outUz: -(world.damCrestPolyline[1][1] - inp.nwDamCrestEnd[1]) /
          (Math.hypot(
            world.damCrestPolyline[1][0] - inp.nwDamCrestEnd[0],
            world.damCrestPolyline[1][1] - inp.nwDamCrestEnd[1],
          ) || 1),
        crestDeckY: world.DAM_CREST_Y + 0.13,
        tag: 'nw',
      },
      {
        pt: inp.seCrestEnd,
        outUx: uxSe,
        outUz: uzSe,
        crestDeckY: world.DAM_CREST_Y + 0.055,
        tag: 'se',
      },
    ]

    for (const de of damEnds) {
      let bestIdx = 0
      let bestD2 = Infinity
      for (let i = 0; i < crestSamples.length; i++) {
        const d2 = (crestSamples[i].x - de.pt[0]) ** 2 + (crestSamples[i].z - de.pt[1]) ** 2
        if (d2 < bestD2) {
          bestD2 = d2
          bestIdx = i
        }
      }
      let stationDir: 1 | -1 = 1
      if (crestSamples.length >= 2) {
        const iNext = Math.min(crestSamples.length - 1, bestIdx + 1)
        const iPrev = Math.max(0, bestIdx - 1)
        const vx = crestSamples[iNext].x - crestSamples[iPrev].x
        const vz = crestSamples[iNext].z - crestSamples[iPrev].z
        stationDir = vx * de.outUx + vz * de.outUz >= 0 ? 1 : -1
      }
      const baseStation = crestSamples[bestIdx]?.stationM ?? 0

      const rampSlices: Array<{
        cx: number
        cz: number
        tx: number
        tz: number
        yTop: number
        yBot: number
        halfTopW: number
        halfBotW: number
        arcM: number
      }> = []
      const asphaltSlices: typeof rampSlices = []

      const startDistM = de.tag === 'nw' ? -72.0 : -6.0
      const endDistM = 24.0
      const sliceCount = de.tag === 'nw' ? 36 : 12
      for (let s = 0; s <= sliceCount; s++) {
        const u = s / sliceCount
        const distM = startDistM + u * (endDistM - startDistM)
        let cx = de.pt[0] + de.outUx * distM
        let cz = de.pt[1] + de.outUz * distM
        let tx = de.outUx
        let tz = de.outUz
        if (crestSamples.length >= 2 && bestD2 < 900) {
          const sampled = sampleRoadCorridorAtStation(crestSamples, baseStation + stationDir * distM, stationDir)
          cx = sampled.x
          cz = sampled.z
          tx = sampled.tx
          tz = sampled.tz
        }
        const rx = -tz
        const rz = tx
        const hC = world.getTerrainHeight(cx, cz)
        const hL = world.getTerrainHeight(cx - rx * 5.8, cz - rz * 5.8)
        const hR = world.getTerrainHeight(cx + rx * 5.8, cz + rz * 5.8)
        const maxTerrain = Math.max(hC, hL, hR)
        const outFrac = distM <= 0 ? 0 : Math.min(1, distM / endDistM)
        const blend = THREE.MathUtils.smoothstep(outFrac, 0.12, 1.0)
        const targetY = THREE.MathUtils.lerp(de.crestDeckY, hC + 0.06, blend)
        // Always stay >= +0.07m proud of underlying hillside terrain so ZERO green grass pokes up!
        const yTop = Math.max(targetY, maxTerrain + 0.07 * (1.0 - 0.35 * outFrac))

        rampSlices.push({
          cx,
          cz,
          tx,
          tz,
          yTop: yTop - 0.03,
          yBot: yTop - 5.2,
          halfTopW: 6.4,
          halfBotW: 8.8,
          arcM: distM - startDistM,
        })
        asphaltSlices.push({
          cx,
          cz,
          tx,
          tz,
          yTop: yTop + 0.02,
          yBot: yTop - 0.24,
          halfTopW: 5.5,
          halfBotW: 5.7,
          arcM: distM - startDistM,
        })
      }

      const stoneCollarMesh = new THREE.Mesh(createLoftedRoadStripGeo(rampSlices), dressedStoneMat)
      stoneCollarMesh.name = `dam_crest_abutment_collar_${de.tag}`
      stoneCollarMesh.receiveShadow = true
      stoneCollarMesh.castShadow = true
      grp.add(stoneCollarMesh)

      const roadCapMesh = new THREE.Mesh(createLoftedRoadStripGeo(asphaltSlices), weatheredAsphaltMat)
      roadCapMesh.name = `dam_crest_abutment_road_cap_${de.tag}`
      roadCapMesh.receiveShadow = true
      grp.add(roadCapMesh)

      const damRampDeck = createLoftedStripWalkableDeck(
        `cfrd_dam_abutment_ramp_${de.tag}`,
        'flat_plinth',
        asphaltSlices,
        0.35,
      )
      if (damRampDeck) inp.decksOut.push(damRampDeck)

      // Flanking natural hillside boulders & shrubs strictly clear of the turning roadway (`dist > 9.2m`)
      const midSlice = rampSlices[4]
      const rx = -midSlice.tz
      const rz = midSlice.tx
      for (const side of [-1, 1]) {
        const wx = midSlice.cx + rx * side * 9.8
        const wz = midSlice.cz + rz * side * 9.8
        if (
          world.isReservoirWater(wx, wz) ||
          world.isTailraceWater(wx, wz) ||
          world.queryRoadNearest(wx, wz).distanceM < 8.8
        ) {
          continue
        }
        const sideGround = world.getTerrainHeight(wx, wz)
        addBoulder(
          grp,
          wx,
          sideGround + 0.12,
          wz,
          1.55,
          0.98,
          1.3,
          480 + (side > 0 ? 7 : 0),
          de.tag === 'nw' ? 'cfrd_dam_nw_headworks' : 'cfrd_dam_spillway',
        )
        addGhibliShrubCluster(grp, wx + rx * side * 1.4, sideGround + 0.14, wz + rz * side * 1.4, 1.35, 492 + (side > 0 ? 7 : 0), false)
      }
    }
  }

  // ==========================================================================
  // B. `Cầu Sông Gâm` Bridge Portals & Smooth Zero-Step `QL279` Approach Ramps
  // ==========================================================================
  const bridgeEnds = [
    { pt: inp.bridgeWest, socket: inp.bridgeWestSocket, dirSign: -1 as const, tag: 'west' },
    { pt: inp.bridgeEast, socket: inp.bridgeEastSocket, dirSign: 1 as const, tag: 'east' },
  ]
  const brCos = Math.cos(inp.bridgeYaw)
  const brSin = Math.sin(inp.bridgeYaw)
  // Local +X of bridge points West->East: `(brCos, -brSin)`
  const brUx = brCos
  const brUz = -brSin
  const ql279Samples = world.roads.ql279_main?.samples ?? []

  for (let bi = 0; bi < bridgeEnds.length; bi++) {
    const be = bridgeEnds[bi]
    const outUx = be.dirSign * brUx
    const outUz = be.dirSign * brUz

    const portalGrp = new THREE.Group()
    portalGrp.name = `gam_bridge_portal_collar_${be.tag}`
    portalGrp.position.set(be.pt.x, inp.bridgeDeckY, be.pt.z)
    // Orient local +X outward into the bank (`outUx, outUz`)
    portalGrp.rotation.y = yawFromLocalPlusX(outUx, outUz)

    const bankDrop = Math.max(8.5, inp.bridgeDeckY - world.TAILRACE_WATER_Y + 4.0)
    // Central dressed-stone abutment sub-deck pier breastwall (strictly BELOW deck: `yTop = -0.18m` -> ZERO roadway lip!)
    const breastWall = new THREE.Mesh(
      createBatteredBoxGeo(8.2, 13.6, 6.4, 11.4, -bankDrop, -0.18),
      riprapMat,
    )
    breastWall.position.set(1.8, 0, 0)
    breastWall.castShadow = true
    breastWall.receiveShadow = true
    portalGrp.add(breastWall)
    grp.add(portalGrp)
    optimizeStaticStructureGroup(portalGrp)

    // Smooth 22m Lofted Asphalt + Battered Stone Embankment Transition Ramp outward from `be.socket`
    // Connects `inp.bridgeDeckY + 0.048m` seamlessly into `world.getTerrainHeight(x, z)` along `QL279` with `0.0m` step!
    let sockIdx = 0
    let sockBestD2 = Infinity
    for (let i = 0; i < ql279Samples.length; i++) {
      const d2 = (ql279Samples[i].x - be.socket.x) ** 2 + (ql279Samples[i].z - be.socket.z) ** 2
      if (d2 < sockBestD2) {
        sockBestD2 = d2
        sockIdx = i
      }
    }
    let qlDir: 1 | -1 = 1
    if (ql279Samples.length >= 2) {
      const iNext = Math.min(ql279Samples.length - 1, sockIdx + 1)
      const iPrev = Math.max(0, sockIdx - 1)
      const vx = ql279Samples[iNext].x - ql279Samples[iPrev].x
      const vz = ql279Samples[iNext].z - ql279Samples[iPrev].z
      qlDir = vx * outUx + vz * outUz >= 0 ? 1 : -1
    }
    const sockStation = ql279Samples[sockIdx]?.stationM ?? 0

    const subBaseSlices: Array<{
      cx: number
      cz: number
      tx: number
      tz: number
      yTop: number
      yBot: number
      halfTopW: number
      halfBotW: number
      arcM: number
    }> = []
    const carriageSlices: typeof subBaseSlices = []
    const curbLeftSlices: typeof subBaseSlices = []
    const curbRightSlices: typeof subBaseSlices = []

    const rampSegs = 16
    const rampLenM = 24.0
    for (let s = 0; s <= rampSegs; s++) {
      const u = s / rampSegs
      const distM = -1.8 + u * (rampLenM + 1.8) // 1.8m flush overlap inside 3.6m bridge collar -> 24m C1 QL279 transition
      let cx = be.socket.x + outUx * distM
      let cz = be.socket.z + outUz * distM
      let tx = outUx
      let tz = outUz
      if (ql279Samples.length >= 2 && sockBestD2 < 400) {
        const sampled = sampleRoadCorridorAtStation(ql279Samples, sockStation + qlDir * distM, qlDir)
        // Hold exact bridge centerline across the portal collar (`u <= 0.16`) so zero lateral jog occurs!
        const axisBlend = THREE.MathUtils.smoothstep(u, 0.16, 0.68)
        cx = THREE.MathUtils.lerp(be.socket.x + outUx * distM, sampled.x, axisBlend)
        cz = THREE.MathUtils.lerp(be.socket.z + outUz * distM, sampled.z, axisBlend)
        const btx = THREE.MathUtils.lerp(outUx, sampled.tx, axisBlend)
        const btz = THREE.MathUtils.lerp(outUz, sampled.tz, axisBlend)
        const bl = Math.hypot(btx, btz) || 1
        tx = btx / bl
        tz = btz / bl
      }
      const rx = -tz
      const rz = tx
      const hC = world.getTerrainHeight(cx, cz)
      const hL = world.getTerrainHeight(cx - rx * 5.2, cz - rz * 5.2)
      const hR = world.getTerrainHeight(cx + rx * 5.2, cz + rz * 5.2)
      const maxEdgeH = Math.max(hC, hL, hR)

      // Smooth C1 Hermite grade from exact `inp.bridgeDeckY + 0.055m` (`0.000m` step!) into `hC + 0.03m`
      const gradeU = THREE.MathUtils.clamp((distM - 0.0) / rampLenM, 0, 1)
      const hBlend = gradeU * gradeU * (3.0 - 2.0 * gradeU)
      let yRoad = THREE.MathUtils.lerp(inp.bridgeDeckY + 0.055, hC + 0.03, hBlend)
      if (distM > 1.2) {
        yRoad = Math.max(yRoad, maxEdgeH + 0.035 * (1.0 - 0.5 * gradeU))
      }

      const widthBlend = THREE.MathUtils.smoothstep(gradeU, 0.04, 0.48)
      const halfCarrW = THREE.MathUtils.lerp(4.06, 5.15, widthBlend)
      const shoulderW = THREE.MathUtils.lerp(1.52, 0.45, widthBlend)
      const shoulderCenter = halfCarrW + shoulderW * 0.5

      subBaseSlices.push({
        cx,
        cz,
        tx,
        tz,
        yTop: yRoad - 0.05,
        yBot: Math.min(world.TAILRACE_WATER_Y + 0.5, yRoad - 8.5),
        halfTopW: halfCarrW + shoulderW + 0.12,
        halfBotW: 8.6,
        arcM: distM + 2.0,
      })
      carriageSlices.push({
        cx,
        cz,
        tx,
        tz,
        yTop: yRoad,
        yBot: yRoad - 0.24,
        halfTopW: halfCarrW,
        halfBotW: halfCarrW + 0.18,
        arcM: distM + 2.0,
      })
      const curbH = 0.175 * (1.0 - THREE.MathUtils.smoothstep(gradeU, 0.08, 0.78))
      curbLeftSlices.push({
        cx: cx - rx * shoulderCenter,
        cz: cz - rz * shoulderCenter,
        tx,
        tz,
        yTop: yRoad + curbH,
        yBot: yRoad - 0.25,
        halfTopW: shoulderW * 0.5,
        halfBotW: shoulderW * 0.5 + 0.08,
        arcM: distM + 2.0,
      })
      curbRightSlices.push({
        cx: cx + rx * shoulderCenter,
        cz: cz + rz * shoulderCenter,
        tx,
        tz,
        yTop: yRoad + curbH,
        yBot: yRoad - 0.25,
        halfTopW: shoulderW * 0.5,
        halfBotW: shoulderW * 0.5 + 0.08,
        arcM: distM + 2.0,
      })
    }

    const rampEmbankment = new THREE.Mesh(createLoftedRoadStripGeo(subBaseSlices), riprapMat)
    rampEmbankment.name = `gam_bridge_approach_embankment_${be.tag}`
    rampEmbankment.castShadow = true
    rampEmbankment.receiveShadow = true
    grp.add(rampEmbankment)

    const rampCarriage = new THREE.Mesh(createLoftedRoadStripGeo(carriageSlices), weatheredAsphaltMat)
    rampCarriage.name = `gam_bridge_approach_asphalt_${be.tag}`
    rampCarriage.receiveShadow = true
    grp.add(rampCarriage)

    const leftCurb = new THREE.Mesh(createLoftedRoadStripGeo(curbLeftSlices), sunlitConcMat)
    leftCurb.receiveShadow = true
    grp.add(leftCurb)

    const rightCurb = new THREE.Mesh(createLoftedRoadStripGeo(curbRightSlices), sunlitConcMat)
    rightCurb.receiveShadow = true
    grp.add(rightCurb)

    const bridgeRampDeck = createLoftedStripWalkableDeck(
      `gam_river_bridge_approach_${be.tag}`,
      'bridge_arch',
      carriageSlices,
      1.45,
    )
    if (bridgeRampDeck) inp.decksOut.push(bridgeRampDeck)

    // Flared stone wing-collars & lush Ghibli shrubs flanking both approach embankments (strictly outside roadway!)
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const refSlice = subBaseSlices[Math.min(subBaseSlices.length - 1, 1 + k * 3)]
        const rx = -refSlice.tz
        const rz = refSlice.tx
        const bx = refSlice.cx + rx * side * (7.8 + k * 0.9)
        const bz = refSlice.cz + rz * side * (7.8 + k * 0.9)
        if (world.isTailraceWater(bx, bz)) continue
        const by = Math.max(world.TAILRACE_WATER_Y + 0.3, world.getTerrainHeight(bx, bz))
        addBoulder(grp, bx, by + 0.15, bz, 1.72, 1.12, 1.42, 510 + bi * 20 + k + (side > 0 ? 9 : 0), 'gam_river_bridge')
        addGhibliShrubCluster(
          grp,
          bx + refSlice.tx * 1.3,
          by + 0.15,
          bz + refSlice.tz * 1.3,
          1.42,
          540 + bi * 20 + k + (side > 0 ? 9 : 0),
          k === 1,
        )
      }
    }
  }

  // ==========================================================================
  // C. `La Cà Quán` Stepped Stone-and-Timber Garden Terrace Collar & Flowering Hedges
  // ==========================================================================
  {
    const cf = inp.cafePose
    const cafeCollar = new THREE.Group()
    cafeCollar.name = 'la_ca_quan_terrace_collar'
    cafeCollar.position.set(cf.x, cf.y, cf.z)
    cafeCollar.rotation.y = cf.yaw

    // Conceal 100% of the onshore/lateral (`-Z`, `-X`, `+X`) dark under-skirt with a 2-tier dressed-stone
    // & timber garden terrace while keeping `+Z` riverfront viewing stilts open to Sông Gâm!
    const onshoreUpper = new THREE.Mesh(
      createBatteredBoxGeo(18.6, 10.6, 16.8, 9.2, -5.8, 0.92),
      dressedStoneMat,
    )
    onshoreUpper.position.set(0, 0, -2.6)
    onshoreUpper.castShadow = true
    onshoreUpper.receiveShadow = true
    cafeCollar.add(onshoreUpper)

    const timberDeckEdge = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.24, 9.5), timberCurbMat)
    timberDeckEdge.position.set(0, 0.98, -2.6)
    timberDeckEdge.receiveShadow = true
    cafeCollar.add(timberDeckEdge)

    // Lower garden retaining terrace wrapping wider around `-X`, `-Z`, `+X`
    const gardenLower = new THREE.Mesh(
      createBatteredBoxGeo(22.4, 13.8, 20.2, 12.2, -6.2, 0.44),
      warmGreyStoneMat,
    )
    gardenLower.position.set(0, 0, -3.2)
    gardenLower.receiveShadow = true
    cafeCollar.add(gardenLower)

    // Lush flowering Ghibli hedges & mossy boulders hugging the terrace collar
    const hedgeOffsets: ReadonlyArray<readonly [number, number, number, boolean]> = [
      [-8.8, 0.55, -5.2, true],
      [-9.4, 0.48, -1.2, false],
      [-8.6, 0.35, 2.6, true],
      [8.8, 0.55, -5.0, true],
      [9.4, 0.48, -1.0, false],
      [8.5, 0.35, 2.5, false],
      [-5.2, 0.52, -8.2, true],
      [4.8, 0.52, -8.2, true],
    ]
    hedgeOffsets.forEach(([hx, hy, hz, fl], idx) => {
      addGhibliShrubCluster(cafeCollar, hx, hy, hz, 1.28, 610 + idx, fl)
      if (idx % 2 === 0) {
        addBoulder(cafeCollar, hx * 1.08, hy - 0.25, hz + 0.9, 1.15, 0.78, 0.95, 640 + idx, 'la_ca_quan_cafe')
      }
    })

    grp.add(cafeCollar)
    optimizeStaticStructureGroup(cafeCollar)

    // Terrain-conforming natural sandstone/slate stepping flagstones leading from onshore `-Z` road side
    placeNaturalSteppingStoneTrail(cf.x, cf.z, cf.yaw, -9.8, -1, 6, 1.28, 601)
  }

  // ==========================================================================
  // D. Seven `Nhà Sàn Tày` Homesteads + `Rượu Men Lá` (`Bờ Đá` Collars & Natural Stepping Stones)
  // ==========================================================================
  for (const hs of inp.homesteadPoses) {
    const hsParentId = hs.seed === 3101 ? 'ruou_men_la_distillery_hero' : hs.id
    const hsGrp = new THREE.Group()
    hsGrp.name = `tay_homestead_grounding_${hs.id}_${hs.seed}`
    hsGrp.position.set(hs.x, hs.y, hs.z)
    hsGrp.rotation.y = hs.yaw

    const cosY = Math.cos(hs.yaw)
    const sinY = Math.sin(hs.yaw)
    const localRenderedDelta = (lx: number, lz: number): number => {
      const wx = hs.x + lx * cosY + lz * sinY
      const wz = hs.z - lx * sinY + lz * cosY
      return sampleRenderedGroundY(wx, wz) - hs.y
    }

    // 1. Curved low dry-stone retaining wall (`bờ đá`) wrapping `240°` around side/rear perimeter
    const arcCount = 11
    for (let a = 0; a < arcCount; a++) {
      // Leave `+Z` (`ang ≈ 0`) open for organic stepping-stone courtyard entry!
      const ang = 0.62 + (a / (arcCount - 1)) * (Math.PI * 2.0 - 1.24)
      const radX = 9.4
      const radZ = 8.0
      const lx = Math.sin(ang) * radX
      const lz = Math.cos(ang) * radZ
      const dy = localRenderedDelta(lx, lz)
      const wallSeg = new THREE.Mesh(
        createBatteredBoxGeo(2.55, 1.35, 2.25, 0.88, Math.min(-4.6, dy - 2.2), Math.max(dy + 0.56, 0.36)),
        a % 2 === 0 ? dressedStoneMat : warmGreyStoneMat,
      )
      wallSeg.position.set(lx, 0, lz)
      wallSeg.rotation.y = yawFromLocalPlusZ(lx, lz)
      wallSeg.castShadow = true
      wallSeg.receiveShadow = true
      hsGrp.add(wallSeg)

      // Split-bamboo low garden fence rail along alternating upper segments
      if (a >= 2 && a <= 8) {
        const postH = 0.78
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.08), bambooFenceMat)
        rail.position.set(lx * 0.96, Math.max(dy + 0.56, 0.36) + postH * 0.62, lz * 0.96)
        rail.rotation.y = yawFromLocalPlusZ(lx, lz)
        hsGrp.add(rail)
      }
    }

    // 2. Organic terrain-conforming warm sandstone/slate stepping flagstones (`6` stones, zero rigid white planks!)
    placeNaturalSteppingStoneTrail(hs.x, hs.z, hs.yaw, 5.2, 1, 6, 1.24, hs.seed)

    // 3. Lush bush/fern clusters hugging stilt footings & courtyard stone collar
    const bushSpots: ReadonlyArray<readonly [number, number, boolean]> = [
      [-5.6, -3.6, false],
      [5.6, -3.6, true],
      [-6.8, 2.8, false],
      [6.8, 2.8, true],
      [0.0, -7.2, false],
      [-8.4, -1.2, false],
      [8.4, -1.2, false],
    ]
    bushSpots.forEach(([bx, bz, blossom], bi) => {
      const dy = localRenderedDelta(bx, bz)
      addGhibliShrubCluster(hsGrp, bx, dy + 0.1, bz, 1.12, hs.seed + bi * 13, blossom)
      if (bi < 3) {
        addBoulder(hsGrp, bx * 1.12, dy + 0.06, bz * 1.08, 0.95, 0.65, 0.82, hs.seed + bi * 29, hsParentId)
      }
    })

    grp.add(hsGrp)
    optimizeStaticStructureGroup(hsGrp)
  }

  // Soft mossy boulder + fern/shrub perimeter clusters & stepping stones around all Tày/Dao Craft Workshops & Beehives
  for (const cw of inp.craftPoses) {
    const cosY = Math.cos(cw.yaw)
    const sinY = Math.sin(cw.yaw)
    const ringCount = cw.rx > 4.5 ? 8 : 6
    for (let k = 0; k < ringCount; k++) {
      const ang = (k / ringCount) * Math.PI * 2
      // Keep `+Z` front entry open when stepping stones are present
      if (cw.withSteppingStones && Math.cos(ang) > 0.72) continue
      const lx = Math.sin(ang) * (cw.rx + 0.52)
      const lz = Math.cos(ang) * (cw.rz + 0.52)
      const wx = cw.x + lx * cosY + lz * sinY
      const wz = cw.z - lx * sinY + lz * cosY
      if (world.isTailraceWater(wx, wz) || world.isReservoirWater(wx, wz)) continue
      const wy = sampleRenderedGroundY(wx, wz)
      addBoulder(
        grp,
        wx,
        wy + 0.06,
        wz,
        0.72 + hashGrounding(cw.seed, k) * 0.42,
        0.46 + hashGrounding(cw.seed + 5, k) * 0.24,
        0.62 + hashGrounding(cw.seed + 11, k) * 0.34,
        cw.seed + k * 17,
        cw.id,
      )
      if (k % 2 === 0) {
        const sx = cw.x + lx * 1.14 * cosY + lz * 1.14 * sinY
        const sz = cw.z - lx * 1.14 * sinY + lz * 1.14 * cosY
        const sy = sampleRenderedGroundY(sx, sz)
        addGhibliShrubCluster(grp, sx, sy + 0.08, sz, 0.82, cw.seed + k * 23, k === 2)
      }
    }
    if (cw.withSteppingStones) {
      placeNaturalSteppingStoneTrail(cw.x, cw.z, cw.yaw, cw.rz + 0.55, 1, 5, 1.18, cw.seed + 77)
    }
  }

  // `Na hang Camping` riverside boulder & wildflower meadow border
  {
    const cp = inp.campPose
    const campCos = Math.cos(cp.yaw)
    const campSin = Math.sin(cp.yaw)
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2.0
      const lx = Math.sin(ang) * 12.8
      const lz = Math.cos(ang) * 10.6
      const wx = cp.x + lx * campCos + lz * campSin
      const wz = cp.z - lx * campSin + lz * campCos
      if (world.isTailraceWater(wx, wz)) continue
      const wy = sampleRenderedGroundY(wx, wz)
      addBoulder(grp, wx, wy + 0.12, wz, 1.25, 0.72, 1.02, 720 + i, 'na_hang_camping')
      if (i % 2 === 0) {
        addGhibliShrubCluster(grp, wx, wy + 0.14, wz, 1.22, 750 + i, i % 4 === 0)
      }
    }
  }

  // Scenic SE Overlook & Cove Fishing Spot stone curb boulders & shrubs
  for (const [idx, sp] of [inp.overlookPose, inp.fishingPose].entries()) {
    const spParentId = idx === 0 ? 'se_dam_viewpoint_pavilion' : 'diem_cau_ca_fishing_spot'
    for (let k = 0; k < 5; k++) {
      const ang = 1.1 + k * 0.95
      const wx = sp.x + Math.cos(ang) * 5.6
      const wz = sp.z + Math.sin(ang) * 5.6
      if (world.isReservoirWater(wx, wz) || world.isTailraceWater(wx, wz)) continue
      const wy = world.getTerrainHeight(wx, wz)
      addBoulder(grp, wx, wy + 0.1, wz, 1.05, 0.68, 0.9, 810 + idx * 15 + k, spParentId)
      addGhibliShrubCluster(grp, wx, wy + 0.12, wz, 1.08, 830 + idx * 15 + k, k === 2)
    }
  }

  // ==========================================================================
  // E. `Trạm 220kV` Substation Terrace Collar & Hillside Lattice Pylon Plinths
  // ==========================================================================
  {
    const sb = inp.subPose
    const subCollar = new THREE.Group()
    subCollar.name = 'substation_220kv_terrace_collar'
    subCollar.position.set(sb.x, sb.y, sb.z)
    subCollar.rotation.y = sb.yaw

    const subPlinth = new THREE.Mesh(
      createBatteredBoxGeo(94.0, 68.0, 87.2, 61.2, -9.0, 0.28),
      riprapMat,
    )
    subPlinth.receiveShadow = true
    subCollar.add(subPlinth)

    const subCurb = new THREE.Mesh(new THREE.BoxGeometry(87.6, 0.28, 61.6), sunlitConcMat)
    subCurb.position.set(0, 0.34, 0)
    subCurb.receiveShadow = true
    subCollar.add(subCurb)

    for (const cx of [-44.5, 44.5]) {
      for (const cz of [-31.5, 31.5]) {
        addBoulder(subCollar, cx, -0.35, cz, 2.1, 1.35, 1.8, Math.abs(cx * 3 + cz), 'substation_220kv')
        addGhibliShrubCluster(subCollar, cx * 1.03, -0.2, cz * 1.03, 1.65, Math.abs(cx + cz * 5), false)
      }
    }
    grp.add(subCollar)
    optimizeStaticStructureGroup(subCollar)
  }

  inp.pylonPoses.forEach((py, idx) => {
    const pyParentId = `hv_lattice_pylon_${idx + 1}`
    const pyCollar = new THREE.Group()
    pyCollar.name = `pylon_hillside_plinth_${idx + 1}`
    pyCollar.position.set(py.x, py.y, py.z)
    pyCollar.rotation.y = py.yaw

    // Battered stone-riprap hillside foundation pad (`-8.8m` deep skirt -> 0 floating pylon legs!)
    const stonePad = new THREE.Mesh(
      createBatteredBoxGeo(15.2, 15.2, 10.8, 10.8, -8.8, 0.24),
      riprapMat,
    )
    stonePad.castShadow = true
    stonePad.receiveShadow = true
    pyCollar.add(stonePad)

    const concCap = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.32, 10.4), sunlitConcMat)
    concCap.position.set(0, 0.34, 0)
    concCap.receiveShadow = true
    pyCollar.add(concCap)

    // 4 concrete corner leg-muff pedestals anchoring the steel lattice angles
    for (const lx of [-3.4, 3.4]) {
      for (const lz of [-3.4, 3.4]) {
        const ped = new THREE.Mesh(createBatteredBoxGeo(1.65, 1.65, 1.15, 1.15, 0.2, 1.15), sunlitConcMat)
        ped.position.set(lx, 0, lz)
        pyCollar.add(ped)
      }
    }

    for (let k = 0; k < 4; k++) {
      const ang = 0.78 + k * 1.57
      addBoulder(pyCollar, Math.cos(ang) * 6.2, -0.25, Math.sin(ang) * 6.2, 1.35, 0.88, 1.15, 910 + idx * 11 + k, pyParentId)
      addGhibliShrubCluster(
        pyCollar,
        Math.cos(ang + 0.45) * 6.6,
        -0.15,
        Math.sin(ang + 0.45) * 6.6,
        1.28,
        940 + idx * 11 + k,
        false,
      )
    }

    grp.add(pyCollar)
    optimizeStaticStructureGroup(pyCollar)
  })

  return grp
}

export function assembleNaHangWorld(options: WorldAssemblyOptions): WorldAssemblySystem {
  const { world, sharedUniforms, skySys, waterSys } = options
  const root = new THREE.Group()
  root.name = 'NaHangWorldAssembly'

  // Pre-pack canonical 29-parcel `nahang_fields_spec.json` polygons + any caller-supplied `paddyPolygons`
  // so zero scattered boulders, boulder colliders, or stray shrubs ever enter any *Nà* field parcel!
  const combinedFieldPolys = options.paddyPolygons
    ? [...DEFAULT_NAHANG_FIELD_CLEARANCE_ZONES, ...options.paddyPolygons]
    : DEFAULT_NAHANG_FIELD_CLEARANCE_ZONES
  const preparedFieldPolygons = prepareFieldPolygons(combinedFieldPolys)
  const isNearAgriculturalField = (wx: number, wz: number, marginM: number): boolean =>
    isPointInsideOrNearFieldPolygons(wx, wz, marginM, preparedFieldPolygons)

  const placedStructures: PlacedStructureRecord[] = []
  const placedColliders: WorldSolidColliderSpec[] = []
  const walkableDecks: WalkableDeckSurfaceSpec[] = []
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []
  const nocturnalPointLights: Array<{ light: THREE.PointLight; maxIntensity: number }> = []
  const staticStructureGroups: THREE.Group[] = []

  const registerHero = (
    rec: PlacedStructureRecord,
    mats?: ReadonlyArray<THREE.MeshStandardMaterial>,
  ): void => {
    rec.group.position.set(rec.worldX, rec.worldY, rec.worldZ)
    rec.group.rotation.y = rec.yawRad
    rec.group.updateMatrixWorld(true)
    root.add(rec.group)
    placedStructures.push(rec)
    if (mats) {
      for (const m of mats) nocturnalMaterials.push(m)
    }
  }

  // ==========================================================================
  // 1. Dogleg-Articulated CFRD Dam, NW 4-Bay Ski-Jump Spillway & Gravity Knee
  // ==========================================================================
  const weirCenter = world.spillwayProfile.weirCenter
  const chuteEnd = world.spillwayProfile.chuteEnd
  const dxChute = chuteEnd[0] - weirCenter[0]
  const dzChute = chuteEnd[1] - weirCenter[1]
  const lenChute = Math.hypot(dxChute, dzChute) || 1
  const cxDown = dxChute / lenChute
  const czDown = dzChute / lenChute
  const nwYaw = yawFromLocalPlusZ(cxDown, czDown)
  const uxNw = Math.cos(nwYaw)
  const uzNw = -Math.sin(nwYaw)

  const crestHeightM = world.DAM_CREST_Y - world.TAILRACE_WATER_Y // 54.5m

  // 1A. NW Spillway + Powerhouse Intake Headworks aligned co-axially with carved spillway chute
  const nwDamOptions: DamAndSpillwayOptions = {
    embankmentLengthM: 420.0,
    crestHeightM,
    spillwayDropM: 33.5,
    gateOpeningRatio: 0.3,
    segmentMode: 'nw_headworks',
    includeDividingMole: false,
    sharedUniforms,
  }
  const damHeadworksBuild = createDamAndSpillwayGroup(nwDamOptions)
  const nwOffsets = resolveDamSectionOffsets(nwDamOptions)
  const nwOriginX = weirCenter[0] - nwOffsets.chuteCenterX * uxNw
  const nwOriginZ = weirCenter[1] - nwOffsets.chuteCenterX * uzNw

  registerHero(
    {
      id: 'cfrd_dam_nw_headworks',
      landmarkId: 'spillway_chute',
      realWorldName: 'Đập Tràn Dốc Nước & Cửa Nhận Nước Tuyên Quang',
      category: 'hydro_engineering',
      seatingMode: 'tailrace_water',
      group: damHeadworksBuild.group,
      worldX: nwOriginX,
      worldY: world.TAILRACE_WATER_Y,
      worldZ: nwOriginZ,
      yawRad: nwYaw,
      footprintM: [nwOffsets.intakeX1 - nwOffsets.nwWingX0 + 16, 165],
      skirtDepthM: 8.0,
    },
    damHeadworksBuild.nocturnalMaterials,
  )

  // 1B. SE CFRD Rockfill Embankment + SE Belvedere aligned co-axially with damCrestPolyline[7..12]
  const kneePt = world.damCrestPolyline[7]
  const seCrestEnd = world.damCrestPolyline[world.damCrestPolyline.length - 1]
  const dxSe = seCrestEnd[0] - kneePt[0]
  const dzSe = seCrestEnd[1] - kneePt[1]
  const distKneeToSe = Math.hypot(dxSe, dzSe) || 1
  const uxSe = dxSe / distKneeToSe
  const uzSe = dzSe / distKneeToSe
  const seYaw = yawFromLocalPlusX(uxSe, uzSe)
  const seEmbankmentLengthM = THREE.MathUtils.clamp(distKneeToSe - 28.0, 260.0, 480.0)

  const seToeBenchY = 69.0
  // Lift SE dam crest deck +0.15m proud of 96.5m terrain plateau so zero green DEM grass z-fights the dam road
  const seCrestHeightM = world.DAM_CREST_Y - seToeBenchY + 0.15
  const seDamOptions: DamAndSpillwayOptions = {
    embankmentLengthM: seEmbankmentLengthM,
    crestHeightM: seCrestHeightM,
    spillwayDropM: 18.0,
    gateOpeningRatio: 0.3,
    segmentMode: 'se_embankment',
    includeDividingMole: false,
    sharedUniforms,
  }
  const damBuild = createDamAndSpillwayGroup(seDamOptions)
  const seOffsets = resolveDamSectionOffsets(seDamOptions)
  const seOriginX = kneePt[0] - seOffsets.embankmentX0 * uxSe
  const seOriginZ = kneePt[1] - seOffsets.embankmentX0 * uzSe
  const seMidX = 0.5 * (kneePt[0] + seCrestEnd[0])
  const seMidZ = 0.5 * (kneePt[1] + seCrestEnd[1])
  if (Math.abs(seMidX) <= world.HALF_WORLD_W && Math.abs(seMidZ) <= world.HALF_WORLD_D) {
    registerHero(
      {
        id: 'cfrd_dam_spillway',
        landmarkId: 'cfrd_dam',
        realWorldName: damBuild.spec.realWorldName,
        category: 'hydro_engineering',
        seatingMode: 'terrain',
        group: damBuild.group,
        worldX: seOriginX,
        worldY: seToeBenchY,
        worldZ: seOriginZ,
        yawRad: seYaw,
        footprintM: [distKneeToSe + 24, 150],
        skirtDepthM: 29.0,
      },
      damBuild.nocturnalMaterials,
    )
  }

  // 1C. Gravity Crest & Intake-to-Knee Connector Monolith bridging damCrestPolyline[5..7]
  const intakeEndX = nwOriginX + nwOffsets.intakeX1 * uxNw
  const intakeEndZ = nwOriginZ + nwOffsets.intakeX1 * uzNw
  const connectorPts: Vec2XZ[] = [
    [intakeEndX, intakeEndZ],
    world.damCrestPolyline[5],
    world.damCrestPolyline[6],
    kneePt,
  ]
  const connectorGroup = new THREE.Group()
  connectorGroup.name = 'dam_intake_knee_gravity_connector'
  const connConcMat = createGhibliGouacheMaterial({
    color: '#c8c3b6',
    roughness: 0.85,
    metalness: 0.02,
    sharedUniforms,
  })
  const connRoadMat = createGhibliGouacheMaterial({
    color: '#6e7274',
    roughness: 0.88,
    metalness: 0.02,
    sharedUniforms,
  })
  const connRailMat = createGhibliGouacheMaterial({
    color: '#b6bcc0',
    roughness: 0.78,
    metalness: 0.06,
    sharedUniforms,
  })
  // Grab the coursed stone riprap material from `damBuild.namedNodes.cfrdRockfillEmbankment` so the knee wing matches 100% seamlessly
  let connRiprapMat: THREE.Material = connConcMat
  const embNode = damBuild.namedNodes?.cfrdRockfillEmbankment ?? damBuild.group
  embNode.traverse((child) => {
    if (
      connRiprapMat === connConcMat &&
      child instanceof THREE.Mesh &&
      child.material instanceof THREE.MeshStandardMaterial &&
      child.material.map !== null
    ) {
      connRiprapMat = child.material
    }
  })

  for (let c = 0; c < connectorPts.length - 1; c++) {
    const [ax, az] = connectorPts[c]
    const [bx, bz] = connectorPts[c + 1]
    const segLen = Math.hypot(bx - ax, bz - az)
    if (segLen < 1.0) continue
    const segUx = (bx - ax) / segLen
    const segUz = (bz - az) / segLen
    const segYaw = yawFromLocalPlusX(segUx, segUz)
    const midX = 0.5 * (ax + bx)
    const midZ = 0.5 * (az + bz)

    const segNode = new THREE.Group()
    segNode.position.set(midX, world.TAILRACE_WATER_Y, midZ)
    segNode.rotation.y = segYaw

    const wallH = crestHeightM + 8.0
    const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(segLen + 6.0, wallH, 13.0), connConcMat)
    wallMesh.position.set(0, crestHeightM - wallH * 0.5, -0.4)
    wallMesh.castShadow = true
    wallMesh.receiveShadow = true
    segNode.add(wallMesh)

    // Continuous 1:1.45 sloped CFRD stone-riprap wing face from behind Powerhouse SE gable (c >= 1) to kneePt
    if (c >= 1) {
      const slopeTopY = crestHeightM - 0.18
      const slopeBotY = seToeBenchY - world.TAILRACE_WATER_Y - 1.2
      const slopeDrop = slopeTopY - slopeBotY
      const zTop = 6.0
      const zToe = zTop + slopeDrop * 1.45 + 7.6
      const zBack = -4.0
      const leftExt = c === 1 ? 6.0 : 18.0
      const rightExt = c === 2 ? 28.0 : 18.0
      const totalL = segLen + leftExt + rightExt

      const wingShape = new THREE.Shape()
      wingShape.moveTo(zBack, slopeBotY - 6.0)
      wingShape.lineTo(zToe, slopeBotY - 6.0)
      wingShape.lineTo(zToe, slopeBotY)
      wingShape.lineTo(zTop, slopeTopY)
      wingShape.lineTo(zBack, slopeTopY)
      wingShape.closePath()

      const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
        depth: totalL,
        bevelEnabled: false,
        steps: 1,
      })
      // Extrude runs along +Z `[0..totalL]`; rotateY(-PI/2) puts X' = -z_shape -> translate z_shape so X' spans [-segLen/2 - leftExt .. +segLen/2 + rightExt]!
      wingGeo.translate(0, 0, -(segLen * 0.5 + rightExt))
      wingGeo.rotateY(-Math.PI * 0.5)
      // Planar UV mapping matching DamAndSpillway riprap scale
      const posAttr = wingGeo.getAttribute('position')
      const uvArr = new Float32Array(posAttr.count * 2)
      for (let vi = 0; vi < posAttr.count; vi++) {
        uvArr[vi * 2] = posAttr.getX(vi) / 56.0
        uvArr[vi * 2 + 1] = (posAttr.getZ(vi) - posAttr.getY(vi) * 0.5) / 28.0
      }
      wingGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2))
      wingGeo.computeVertexNormals()

      const wingMesh = new THREE.Mesh(wingGeo, connRiprapMat)
      wingMesh.castShadow = true
      wingMesh.receiveShadow = true
      segNode.add(wingMesh)

      // Three horizontal concrete inspection berm ledges matching SE embankment 3-berm rhythm
      for (const frac of [0.25, 0.5, 0.75]) {
        const by = THREE.MathUtils.lerp(slopeTopY, slopeBotY, frac)
        const bz = THREE.MathUtils.lerp(zTop, zToe, frac)
        const bermStrip = new THREE.Mesh(new THREE.BoxGeometry(totalL, 0.55, 3.6), connConcMat)
        bermStrip.position.set(0.5 * (rightExt - leftExt), by + 0.15, bz)
        bermStrip.receiveShadow = true
        segNode.add(bermStrip)
      }

      // Battered sunlit-concrete training wall along the left (-X) flank of c === 1 (eliminates blue shadow crease!)
      if (c === 1) {
        const twShape = new THREE.Shape()
        twShape.moveTo(zBack, slopeBotY - 6.0)
        twShape.lineTo(zToe + 0.6, slopeBotY - 6.0)
        twShape.lineTo(zToe + 0.6, slopeBotY + 0.78)
        twShape.lineTo(zTop - 0.4, slopeTopY + 0.78)
        twShape.lineTo(zBack, slopeTopY + 0.78)
        twShape.closePath()
        const twGeo = new THREE.ExtrudeGeometry(twShape, { depth: 3.4, bevelEnabled: false, steps: 1 })
        twGeo.rotateY(-Math.PI * 0.5)
        twGeo.computeVertexNormals()
        const twMat = createGhibliGouacheMaterial({
          color: '#e4dcc8',
          roughness: 0.84,
          metalness: 0.02,
          sharedUniforms,
        })
        const leftTrainingWall = new THREE.Mesh(twGeo, twMat)
        leftTrainingWall.position.set(-(segLen * 0.5 + leftExt - 1.4), 0, 0)
        leftTrainingWall.castShadow = true
        leftTrainingWall.receiveShadow = true
        segNode.add(leftTrainingWall)
      }
    }

    const roadDeck = new THREE.Mesh(new THREE.BoxGeometry(segLen + 6.4, 0.42, 12.4), connRoadMat)
    roadDeck.position.set(0, crestHeightM + 0.18, 0)
    roadDeck.receiveShadow = true
    segNode.add(roadDeck)

    const upParapet = new THREE.Mesh(new THREE.BoxGeometry(segLen + 6.4, 1.25, 0.65), connConcMat)
    upParapet.position.set(0, crestHeightM + 0.82, -5.85)
    segNode.add(upParapet)

    const downRail = new THREE.Mesh(new THREE.BoxGeometry(segLen + 6.4, 0.95, 0.35), connRailMat)
    downRail.position.set(0, crestHeightM + 0.72, 5.85)
    segNode.add(downRail)

    connectorGroup.add(segNode)
  }

  // Sculpted mitered stone-riprap corner wedge + curved concrete berms filling 100% of convex knee bend
  connectorGroup.add(
    buildMiteredKneeRiprapWedge(
      kneePt,
      connectorPts[2],
      seCrestEnd,
      world.TAILRACE_WATER_Y,
      crestHeightM,
      seToeBenchY,
      connRiprapMat,
      connConcMat,
    ),
  )

  // Cylindrical concrete hinge bastion capped flush BELOW the 96.5m crest deck (zero pillbox protrusion!)
  const bastionH = crestHeightM + 7.6
  const kneeBastion = new THREE.Mesh(
    new THREE.CylinderGeometry(6.2, 11.5, bastionH, 14),
    connConcMat,
  )
  kneeBastion.position.set(kneePt[0], world.TAILRACE_WATER_Y + crestHeightM - 0.12 - bastionH * 0.5, kneePt[1])
  kneeBastion.castShadow = true
  kneeBastion.receiveShadow = true
  connectorGroup.add(kneeBastion)
  root.add(connectorGroup)
  staticStructureGroups.push(connectorGroup)

  const spillwayProfileSpec = buildAlignedWorldSpillwayProfile(world, damHeadworksBuild.group, nwDamOptions)
  if (waterSys) {
    waterSys.rebuildSpillway(spillwayProfileSpec)
  }

  // Helper: 2D OBB clearance & 5x5 footprint slope-burial / drop resolver so every terrestrial asset
  // seats with `maxBurial <= 0.36m`, `maxDrop <= 1.15m`, `0` water overlap, and `>= minObbClearanceM` from neighbors!
  const gridSampleFracs = [-0.5, -0.25, 0, 0.25, 0.5]
  const obbClearanceBetween = (
    ax: number,
    az: number,
    ayaw: number,
    afp: readonly [number, number],
    b: PlacedStructureRecord,
  ): number => {
    const buildObb = (cx: number, cz: number, yaw: number, fp: readonly [number, number]) => {
      const c = Math.cos(yaw)
      const s = Math.sin(yaw)
      const ux: Vec2XZ = [c, -s]
      const uz: Vec2XZ = [s, c]
      const hw = fp[0] * 0.5
      const hd = fp[1] * 0.5
      const corners: Vec2XZ[] = [
        [cx - ux[0] * hw - uz[0] * hd, cz - ux[1] * hw - uz[1] * hd],
        [cx + ux[0] * hw - uz[0] * hd, cz + ux[1] * hw - uz[1] * hd],
        [cx + ux[0] * hw + uz[0] * hd, cz + ux[1] * hw + uz[1] * hd],
        [cx - ux[0] * hw + uz[0] * hd, cz - ux[1] * hw + uz[1] * hd],
      ]
      return { axes: [ux, uz], corners }
    }
    const obbA = buildObb(ax, az, ayaw, afp)
    const obbB = buildObb(b.worldX, b.worldZ, b.yawRad, b.footprintM)
    const axes: Vec2XZ[] = [...obbA.axes, ...obbB.axes]
    const dx = b.worldX - ax
    const dz = b.worldZ - az
    const cd = Math.hypot(dx, dz)
    if (cd > 1e-5) axes.push([dx / cd, dz / cd])
    let maxGap = -Infinity
    for (const [nx, nz] of axes) {
      let minA = Infinity
      let maxA = -Infinity
      for (const [px, pz] of obbA.corners) {
        const pr = px * nx + pz * nz
        if (pr < minA) minA = pr
        if (pr > maxA) maxA = pr
      }
      let minB = Infinity
      let maxB = -Infinity
      for (const [px, pz] of obbB.corners) {
        const pr = px * nx + pz * nz
        if (pr < minB) minB = pr
        if (pr > maxB) maxB = pr
      }
      const gap = Math.max(minB - maxA, minA - maxB)
      if (gap > maxGap) maxGap = gap
    }
    return maxGap
  }

  const resolveSafeTerrestrialSpot = (
    hintX: number,
    hintZ: number,
    footprintM: readonly [number, number],
    skirtDepthM: number,
    yawRad: number,
    opts?: {
      minRadiusM?: number
      maxRadiusM?: number
      minObbClearanceM?: number
      maxBurialM?: number
      maxDropM?: number
      prefDx?: number
      prefDz?: number
      preferElevationNear?: number
      ignoreIds?: ReadonlySet<string>
    },
  ): Vec2XZ => {
    const minR = opts?.minRadiusM ?? 0
    const maxR = opts?.maxRadiusM ?? 18
    const minObb = opts?.minObbClearanceM ?? 2.2
    const maxBurialLimit = opts?.maxBurialM ?? 0.36
    const maxDropLimit = opts?.maxDropM ?? 1.15
    const prefDx = opts?.prefDx ?? 0
    const prefDz = opts?.prefDz ?? 0
    const prefLen = Math.hypot(prefDx, prefDz)
    const ignoreIds = opts?.ignoreIds

    const evalSpot = (
      cx: number,
      cz: number,
    ): { valid: boolean; maxBurial: number; maxDrop: number; centerY: number; minObbGap: number } => {
      if (Math.abs(cx) > world.HALF_WORLD_W - 22 || Math.abs(cz) > world.HALF_WORLD_D - 22) {
        return { valid: false, maxBurial: 99, maxDrop: 99, centerY: 0, minObbGap: -99 }
      }
      if (world.getWaterSurfaceY(cx, cz) !== null) {
        return { valid: false, maxBurial: 99, maxDrop: 99, centerY: 0, minObbGap: -99 }
      }
      const cos = Math.cos(yawRad)
      const sin = Math.sin(yawRad)
      const centerY = world.getTerrainHeight(cx, cz)
      let minRawY = centerY
      let maxRawY = centerY
      for (const fu of gridSampleFracs) {
        for (const fv of gridSampleFracs) {
          const lx = fu * footprintM[0]
          const lz = fv * footprintM[1]
          const wx = cx + lx * cos + lz * sin
          const wz = cz - lx * sin + lz * cos
          if (world.getWaterSurfaceY(wx, wz) !== null) {
            return { valid: false, maxBurial: 99, maxDrop: 99, centerY, minObbGap: -99 }
          }
          const h = world.getTerrainHeight(wx, wz)
          if (h < minRawY) minRawY = h
          if (h > maxRawY) maxRawY = h
        }
      }
      const maxBurial = maxRawY - centerY
      const maxDrop = centerY - minRawY
      const skirtClear = minRawY - (centerY - skirtDepthM)
      if (skirtClear < 0.22) {
        return { valid: false, maxBurial, maxDrop, centerY, minObbGap: -99 }
      }

      let minObbGap = Infinity
      for (let i = 0; i < placedStructures.length; i++) {
        const st = placedStructures[i]
        if (ignoreIds?.has(st.id)) continue
        const reach =
          0.5 * Math.hypot(footprintM[0], footprintM[1]) +
          0.5 * Math.hypot(st.footprintM[0], st.footprintM[1]) +
          minObb +
          2.0
        if (Math.hypot(cx - st.worldX, cz - st.worldZ) > reach) continue
        const gap = obbClearanceBetween(cx, cz, yawRad, footprintM, st)
        if (gap < minObbGap) minObbGap = gap
      }
      const valid = maxBurial <= maxBurialLimit && maxDrop <= maxDropLimit && minObbGap >= minObb
      return { valid, maxBurial, maxDrop, centerY, minObbGap }
    }

    if (minR <= 0.01) {
      const init = evalSpot(hintX, hintZ)
      if (init.valid) return [hintX, hintZ]
    }

    let bestPt: Vec2XZ = [hintX, hintZ]
    let bestScore = Infinity
    const startR = Math.max(1.5, minR)
    for (let r = startR; r <= maxR; r += 1.25) {
      const dirs = Math.max(24, Math.round(r * 2.8))
      for (let k = 0; k < dirs; k++) {
        const ang = (k / dirs) * Math.PI * 2
        const ux = Math.cos(ang)
        const uz = Math.sin(ang)
        const cx = hintX + ux * r
        const cz = hintZ + uz * r
        const ev = evalSpot(cx, cz)
        if (ev.minObbGap < minObb || ev.maxBurial === 99) continue

        let score = r * 0.14 + ev.maxBurial * 6.0 + ev.maxDrop * 3.2
        if (!ev.valid) {
          score += 50.0 + Math.max(0, ev.maxBurial - maxBurialLimit) * 30.0 + Math.max(0, ev.maxDrop - maxDropLimit) * 20.0
        }
        if (prefLen > 1e-4) {
          const align = (ux * prefDx + uz * prefDz) / prefLen
          score -= align * 2.4
        }
        if (opts?.preferElevationNear !== undefined) {
          const dy = Math.abs(ev.centerY - opts.preferElevationNear)
          score += dy <= 0.28 ? dy * 0.8 : 2.2 + dy * 0.45
        }
        if (score < bestScore) {
          bestScore = score
          bestPt = [cx, cz]
        }
      }
      if (bestScore < 12.0 && r >= minR + 3.0) break
    }
    return bestPt
  }

  // ==========================================================================
  // 2. 342 MW Powerhouse, Hillside 220kV Lattice Pylons & 220kV Substation
  // ==========================================================================
  const phLm = world.landmarks.powerhouse
  const powerhouseBuild = createPowerhouseGroup({
    cranePositionRatio: 0.16,
    nightGlowIntensity: 0.34,
    sharedUniforms,
  })
  // Seat machine-hall apron at 49.2m (`TAILRACE_WATER_Y + 7.2`) and align tailrace piers directly with river edge
  // while tucking the +X right-side revetment berm cleanly into the SE slope bank!
  const phYaw = nwYaw
  const phWorldX = phLm.x + cxDown * 8.5 + uxNw * 3.0
  const phWorldZ = phLm.z + czDown * 8.5 + uzNw * 3.0
  registerHero(
    {
      id: 'powerhouse_342mw',
      landmarkId: 'powerhouse',
      realWorldName: powerhouseBuild.spec.realWorldName,
      category: 'hydro_engineering',
      seatingMode: 'terrain',
      group: powerhouseBuild.group,
      worldX: phWorldX,
      worldY: world.TAILRACE_WATER_Y + 7.2,
      worldZ: phWorldZ,
      yawRad: phYaw,
      footprintM: [92, 42],
      skirtDepthM: 14.0,
    },
    powerhouseBuild.nocturnalMaterials,
  )
  const powerhouseCivilGroundingGroup = buildPowerhouseCivilGroundingGroup(
    phWorldX,
    world.TAILRACE_WATER_Y + 7.2,
    phWorldZ,
    phYaw,
    connRiprapMat,
    sharedUniforms,
  )
  root.add(powerhouseCivilGroundingGroup)
  staticStructureGroups.push(powerhouseCivilGroundingGroup)

  const subLm = world.landmarks.substation_220kv
  const substationBuild = createSubstation220kVGroup({ includeOutgoingPylon: true, nightGlowIntensity: 0.32 })
  const subRoadDir = findWaterDirection(
    world,
    subLm.x,
    subLm.z,
    (x, z) => world.queryRoadNearest(x, z).distanceM < 12.0,
    subLm.accessXZ[0] - subLm.x,
    subLm.accessXZ[1] - subLm.z,
    18,
    85,
  )
  const subYaw = yawFromLocalPlusZ(subRoadDir[0], subRoadDir[1])
  const subGroundY = world.getTerrainHeight(subLm.x, subLm.z)
  registerHero(
    {
      id: 'substation_220kv',
      landmarkId: 'substation_220kv',
      realWorldName: substationBuild.spec.realWorldName,
      category: 'infrastructure',
      seatingMode: 'terrain',
      group: substationBuild.group,
      worldX: subLm.x,
      worldY: subGroundY,
      worldZ: subLm.z,
      yawRad: subYaw,
      footprintM: [86, 60],
      skirtDepthM: 8.5,
    },
    substationBuild.nocturnalMaterials,
  )
  staticStructureGroups.push(substationBuild.group)

  // Place 3 hillside 220kV double-circuit lattice pylons safely inland on level SE ridge benches (>= 18m from water)
  const pylonFractions = [0.27, 0.56, 0.81]
  const pylonGroups: THREE.Group[] = []
  const pylonPoses: Array<{ x: number; y: number; z: number; yaw: number }> = []
  const gridDx = subLm.x - phLm.x
  const gridDz = subLm.z - phLm.z
  const pylonYaw = yawFromLocalPlusZ(gridDx, gridDz)
  const isNearWater = (wx: number, wz: number, bufM: number): boolean => {
    const checks: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [-bufM, 0],
      [bufM, 0],
      [0, -bufM],
      [0, bufM],
      [-bufM * 0.7, -bufM * 0.7],
      [bufM * 0.7, bufM * 0.7],
    ]
    return checks.some(([ox, oz]) => world.isTailraceWater(wx + ox, wz + oz) || world.isReservoirWater(wx + ox, wz + oz))
  }
  for (let i = 0; i < pylonFractions.length; i++) {
    const f = pylonFractions[i]
    const arcEast = Math.sin(f * Math.PI) * 74.0 + 18.0
    let px = phLm.x + gridDx * f + arcEast
    let pz = THREE.MathUtils.clamp(phLm.z + gridDz * f, -world.HALF_WORLD_D + 48, world.HALF_WORLD_D - 48)
    let guard = 0
    while (isNearWater(px, pz, 18.0) && guard < 12) {
      px += 12.0
      guard++
    }
    px = THREE.MathUtils.clamp(px, -world.HALF_WORLD_W + 48, world.HALF_WORLD_W - 48)
    const [safePx, safePz] = resolveSafeTerrestrialSpot(px, pz, [9.5, 9.5], 8.5, pylonYaw, {
      maxRadiusM: 28,
      minObbClearanceM: 8.0,
      maxBurialM: 0.36,
      maxDropM: 1.15,
      prefDx: 1.0,
      prefDz: 0.0,
    })
    if (!isNearWater(safePx, safePz, 16.0)) {
      px = safePx
      pz = safePz
    }
    const py = world.getTerrainHeight(px, pz)
    const pylon = createLatticePylonGroup({ heightM: 28.5, withFoundationSkirt: true })
    registerHero({
      id: `hv_lattice_pylon_${i + 1}`,
      realWorldName: `Cột Điện Cao Thế 220kV #${i + 1}`,
      category: 'grid_pylon',
      seatingMode: 'terrain',
      group: pylon,
      worldX: px,
      worldY: py,
      worldZ: pz,
      yawRad: pylonYaw,
      footprintM: [9.5, 9.5],
      skirtDepthM: 8.5,
    })
    pylonGroups.push(pylon)
    staticStructureGroups.push(pylon)
    pylonPoses.push({ x: px, y: py, z: pz, yaw: pylonYaw })
  }

  const gridSpanPointsXZ: Vec2XZ[] = [
    [phWorldX, phWorldZ],
    ...pylonPoses.map((p): Vec2XZ => [p.x, p.z]),
    [subLm.x, subLm.z],
  ]

  const hvConductors = string220kVGridCorridor(
    powerhouseBuild.group,
    pylonGroups,
    substationBuild.group,
    { sagRatio: 0.048, segments: 20, includeEarthWire: true },
  )
  root.add(hvConductors)

  // ==========================================================================
  // 3. Sông Gâm QL279 3-Span Haunched Box-Girder Bridge (`Cầu Sông Gâm`)
  // ==========================================================================
  const ql279 = world.roads.ql279_main
  const bridgeSpanSpec = ql279.deckSpans.find((d) => d.id === 'gam_river_bridge_span')
  let bridgeStartSample = ql279.samples[0]
  let bridgeEndSample = ql279.samples[ql279.samples.length - 1]
  if (bridgeSpanSpec) {
    for (const s of ql279.samples) {
      if (Math.abs(s.stationM - bridgeSpanSpec.fromStationM) < Math.abs(bridgeStartSample.stationM - bridgeSpanSpec.fromStationM)) {
        bridgeStartSample = s
      }
      if (Math.abs(s.stationM - bridgeSpanSpec.toStationM) < Math.abs(bridgeEndSample.stationM - bridgeSpanSpec.toStationM)) {
        bridgeEndSample = s
      }
    }
  }
  // Order West bank (-X) to East bank (+X)
  const westSample = bridgeStartSample.x <= bridgeEndSample.x ? bridgeStartSample : bridgeEndSample
  const eastSample = bridgeStartSample.x <= bridgeEndSample.x ? bridgeEndSample : bridgeStartSample
  const bDx = eastSample.x - westSample.x
  const bDz = eastSample.z - westSample.z
  const bridgeSpanM = Math.max(72.0, Math.hypot(bDx, bDz))
  const bridgeMidX = (westSample.x + eastSample.x) * 0.5
  const bridgeMidZ = (westSample.z + eastSample.z) * 0.5
  const bridgeDeckY = bridgeSpanSpec ? (bridgeSpanSpec.startDeckY + bridgeSpanSpec.endDeckY) * 0.5 : 50.2
  const bridgeYaw = yawFromLocalPlusX(bDx / bridgeSpanM, bDz / bridgeSpanM)

  const bridgeBuild = createGamRiverBridgeGroup({
    spanLengthM: bridgeSpanM,
    deckWidthM: 11.2,
    pierHeightM: Math.max(6.8, bridgeDeckY - world.TAILRACE_WATER_Y),
    approachLengthM: 3.6,
    originMode: 'waterline',
    nightGlowIntensity: 0.34,
  })
  registerHero(
    {
      id: 'gam_river_bridge',
      landmarkId: 'gam_river_bridge',
      realWorldName: bridgeBuild.spec.realWorldName,
      category: 'infrastructure',
      seatingMode: 'tailrace_water',
      group: bridgeBuild.group,
      worldX: bridgeMidX,
      worldY: world.TAILRACE_WATER_Y,
      worldZ: bridgeMidZ,
      yawRad: bridgeYaw,
      footprintM: [bridgeSpanM + 24, 14],
      skirtDepthM: 10.0,
    },
    bridgeBuild.nocturnalMaterials,
  )
  staticStructureGroups.push(bridgeBuild.group)

  const westSockVec = new THREE.Vector3(westSample.x, bridgeDeckY, westSample.z)
  if (bridgeBuild.namedNodes?.approachWestSocket) {
    bridgeBuild.namedNodes.approachWestSocket.getWorldPosition(westSockVec)
  }
  const eastSockVec = new THREE.Vector3(eastSample.x, bridgeDeckY, eastSample.z)
  if (bridgeBuild.namedNodes?.approachEastSocket) {
    bridgeBuild.namedNodes.approachEastSocket.getWorldPosition(eastSockVec)
  }

  // ==========================================================================
  // 4. Riverside Social Hubs (`La Cà Quán` & `Na hang Camping`)
  // ==========================================================================
  const cafeLm = world.landmarks.la_ca_quan_cafe
  const [cafeRivDx, cafeRivDz] = findWaterDirection(
    world,
    cafeLm.x,
    cafeLm.z,
    (x, z) => world.isTailraceWater(x, z),
    -0.55,
    -0.83,
  )
  const cafeYawInit = yawFromLocalPlusZ(cafeRivDx, cafeRivDz)
  const [cafePlaceX, cafePlaceZ] = resolveSafeTerrestrialSpot(cafeLm.x, cafeLm.z, [18, 15], 6.0, cafeYawInit, {
    maxRadiusM: 12,
    minObbClearanceM: 2.5,
    maxBurialM: 0.37,
    maxDropM: 1.18,
  })
  const cafeBuild = createLaCaQuanCafeGroup()
  registerHero(
    {
      id: 'la_ca_quan_cafe',
      landmarkId: 'la_ca_quan_cafe',
      realWorldName: cafeBuild.spec.realWorldName,
      category: 'social_hub',
      seatingMode: 'terrain',
      group: cafeBuild.group,
      worldX: cafePlaceX,
      worldY: world.getTerrainHeight(cafePlaceX, cafePlaceZ),
      worldZ: cafePlaceZ,
      yawRad: cafeYawInit,
      footprintM: [18, 15],
      skirtDepthM: 6.0,
    },
    cafeBuild.nocturnalMaterials,
  )
  staticStructureGroups.push(cafeBuild.group)

  const campLm = world.landmarks.na_hang_camping
  const [campRivDx, campRivDz] = findWaterDirection(
    world,
    campLm.x,
    campLm.z,
    (x, z) => world.isTailraceWater(x, z),
    -0.68,
    -0.73,
  )
  const campYawInit = yawFromLocalPlusZ(campRivDx, campRivDz)
  // Shift `na_hang_camping` ~5m-7m SE onto the open meadow bench so it clears `gam_river_bridge` East abutment OBB (`>= +3.5m`)!
  const [campPlaceX, campPlaceZ] = resolveSafeTerrestrialSpot(campLm.x, campLm.z, [22, 18], 6.0, campYawInit, {
    maxRadiusM: 18,
    minObbClearanceM: 3.5,
    maxBurialM: 0.36,
    maxDropM: 1.15,
    prefDx: 0.72,
    prefDz: 0.69,
  })
  const campBuild = createNaHangCampingClusterGroup()
  registerHero(
    {
      id: 'na_hang_camping',
      landmarkId: 'na_hang_camping',
      realWorldName: 'Na hang Camping — Riverside Glamping Meadow',
      category: 'social_hub',
      seatingMode: 'terrain',
      group: campBuild.group,
      worldX: campPlaceX,
      worldY: world.getTerrainHeight(campPlaceX, campPlaceZ),
      worldZ: campPlaceZ,
      yawRad: campYawInit,
      footprintM: [22, 18],
      skirtDepthM: 6.0,
    },
    campBuild.nocturnalMaterials,
  )
  staticStructureGroups.push(campBuild.group)

  // ==========================================================================
  // 5. Reservoir Waterfront (`Bến thuyền Hào Nam`, `Làng Chài`, `Bè cá` & Moored Boats)
  // ==========================================================================
  const pierLm = world.landmarks.hao_nam_pier
  const pierPlacement = resolveShorelinePierPlacement(world, pierLm.x, pierLm.z)
  const pierBuild = createTouristPierGroup()
  registerHero(
    {
      id: 'hao_nam_pier',
      landmarkId: 'hao_nam_pier',
      realWorldName: pierBuild.spec.realWorldName,
      category: 'waterfront',
      seatingMode: 'reservoir_water',
      group: pierBuild.group,
      worldX: pierPlacement.x,
      worldY: world.RESERVOIR_WATER_Y,
      worldZ: pierPlacement.z,
      yawRad: pierPlacement.yawRad,
      footprintM: [18, 16],
      skirtDepthM: 6.0,
    },
    pierBuild.nocturnalMaterials,
  )

  // Moor 1 `Hào Nam` tour cruiser & 1 wooden sampan alongside the floating pontoon dock
  const pierSin = Math.sin(pierPlacement.yawRad)
  const pierCos = Math.cos(pierPlacement.yawRad)
  const mooredCruiser = createNaHangTourBoatGroup({ variant: 'hao_nam_cruiser', sharedUniforms })
  const mcX = pierPlacement.x + 9.8 * pierSin + 4.8 * pierCos
  const mcZ = pierPlacement.z + 9.8 * pierCos - 4.8 * pierSin
  if (world.isReservoirWater(mcX, mcZ)) {
    registerHero(
      {
        id: 'moored_hao_nam_cruiser',
        realWorldName: 'Thuyền Du Lịch Hào Nam (Neo Bến)',
        category: 'moored_vessel',
        seatingMode: 'reservoir_water',
        group: mooredCruiser.group,
        worldX: mcX,
        worldY: world.RESERVOIR_WATER_Y,
        worldZ: mcZ,
        yawRad: pierPlacement.yawRad + Math.PI * 0.48,
        footprintM: [18.6, 3.9],
        skirtDepthM: 0.9,
      },
      mooredCruiser.nocturnalMaterials,
    )
  }

  const mooredSampan = createNaHangTourBoatGroup({ variant: 'wooden_sampan', sharedUniforms })
  const msX = pierPlacement.x + 8.6 * pierSin - 6.2 * pierCos
  const msZ = pierPlacement.z + 8.6 * pierCos + 6.2 * pierSin
  if (world.isReservoirWater(msX, msZ)) {
    registerHero(
      {
        id: 'moored_cove_sampan',
        realWorldName: 'Thuyền Nan Người Tày (Neo Bến)',
        category: 'moored_vessel',
        seatingMode: 'reservoir_water',
        group: mooredSampan.group,
        worldX: msX,
        worldY: world.RESERVOIR_WATER_Y,
        worldZ: msZ,
        yawRad: pierPlacement.yawRad - Math.PI * 0.42,
        footprintM: [8.4, 2.0],
        skirtDepthM: 0.55,
      },
      mooredSampan.nocturnalMaterials,
    )
  }

  const langChaiLm = world.landmarks.lang_chai_floating_village
  const [lcX, lcZ] = resolveSafeReservoirAnchor(world, langChaiLm.x, langChaiLm.z, 14, 12, 3.4)
  // Orient `+Z` toward deeper open reservoir water so `-Z` shore gangplank faces nearest cove bank
  const [lcOpenDx, lcOpenDz] = findWaterDirection(
    world,
    lcX,
    lcZ,
    (x, z) => world.isReservoirWater(x, z) && world.getWaterDepth(x, z) > 6.5,
    0.76,
    0.65,
    18,
    92,
  )
  const langChaiBuild = createFloatingFishCageVillageGroup({ variant: 'restaurant_raft' })
  registerHero(
    {
      id: 'lang_chai_floating_village',
      landmarkId: 'lang_chai_floating_village',
      realWorldName: langChaiBuild.spec.realWorldName,
      category: 'waterfront',
      seatingMode: 'reservoir_water',
      group: langChaiBuild.group,
      worldX: lcX,
      worldY: world.RESERVOIR_WATER_Y,
      worldZ: lcZ,
      yawRad: yawFromLocalPlusZ(lcOpenDx, lcOpenDz),
      footprintM: [26, 22],
      skirtDepthM: 3.2,
    },
    langChaiBuild.nocturnalMaterials,
  )

  const beCaLm = world.landmarks.be_ca_fish_cages
  const beCaYaw = beCaLm.yawRad + 0.22
  let [bcX, bcZ] = resolveSafeReservoirAnchor(world, beCaLm.x + 6, beCaLm.z - 3, 14, 12, 3.4)
  for (let rad = 0; rad <= 36; rad += 4) {
    let foundClear = false
    const steps = rad === 0 ? 1 : 20
    for (let k = 0; k < steps; k++) {
      const ang = (k / steps) * Math.PI * 2
      const [candX, candZ] = resolveSafeReservoirAnchor(
        world,
        beCaLm.x + 6 + Math.cos(ang) * rad,
        beCaLm.z - 3 + Math.sin(ang) * rad,
        14,
        12,
        3.4,
      )
      let minObb = Infinity
      for (const s of placedStructures) {
        minObb = Math.min(minObb, obbClearanceBetween(candX, candZ, beCaYaw, [26, 22], s))
      }
      if (minObb >= 4.5) {
        bcX = candX
        bcZ = candZ
        foundClear = true
        break
      }
    }
    if (foundClear) break
  }
  const beCaBuild = createFloatingFishCageVillageGroup({ variant: 'cage_grid' })
  registerHero(
    {
      id: 'be_ca_fish_cages',
      landmarkId: 'be_ca_fish_cages',
      realWorldName: 'Bè Cá Hồ Thủy Điện Na Hang',
      category: 'waterfront',
      seatingMode: 'reservoir_water',
      group: beCaBuild.group,
      worldX: bcX,
      worldY: world.RESERVOIR_WATER_Y,
      worldZ: bcZ,
      yawRad: beCaYaw,
      footprintM: [26, 22],
      skirtDepthM: 3.2,
    },
    beCaBuild.nocturnalMaterials,
  )

  // ==========================================================================
  // 6. Seven Terraced `Nhà Sàn Tày` Vernacular Homesteads & Micro-Courtyards
  // ==========================================================================
  const homesteadSpecs: ReadonlyArray<{
    id: LandmarkId
    variant: 'palm_thatch' | 'terracotta_tile' | 'homestay_lodge'
    seed: number
  }> = [
    { id: 'tay_homestead_west_1', variant: 'homestay_lodge', seed: 1101 },
    { id: 'tay_homestead_west_2', variant: 'palm_thatch', seed: 1207 },
    { id: 'tay_homestead_west_3', variant: 'terracotta_tile', seed: 1319 },
    { id: 'tay_homestead_west_4', variant: 'palm_thatch', seed: 1423 },
    { id: 'tay_homestead_south_1', variant: 'terracotta_tile', seed: 1531 },
    { id: 'tay_homestead_south_2', variant: 'palm_thatch', seed: 1649 },
    { id: 'tay_homestead_south_3', variant: 'homestay_lodge', seed: 1753 },
  ]

  const courtyardPropsGroup = new THREE.Group()
  courtyardPropsGroup.name = 'VernacularCourtyardProps'
  root.add(courtyardPropsGroup)

  const homesteadPoses: Array<{ id: LandmarkId; x: number; y: number; z: number; yaw: number; seed: number }> = []
  for (const hs of homesteadSpecs) {
    const lm = world.landmarks[hs.id]
    const houseBuild = createTayStiltHouseGroup({ variant: hs.variant, seed: hs.seed })
    const toRoadDx = lm.accessXZ[0] - lm.x
    const toRoadDz = lm.accessXZ[1] - lm.z
    const houseYaw =
      Math.hypot(toRoadDx, toRoadDz) > 2.0 ? yawFromLocalPlusZ(toRoadDx, toRoadDz) : lm.yawRad
    const [hx, hz] = resolveSafeTerrestrialSpot(lm.x, lm.z, [14.2, 10.8], 4.5, houseYaw, {
      maxRadiusM: 14,
      minObbClearanceM: 2.2,
      maxBurialM: 0.37,
      maxDropM: 1.18,
    })
    const houseY = world.getTerrainHeight(hx, hz)

    registerHero(
      {
        id: hs.id,
        landmarkId: hs.id,
        realWorldName: lm.realWorldName,
        category: 'vernacular_homestead',
        seatingMode: 'terrain',
        group: houseBuild.group,
        worldX: hx,
        worldY: houseY,
        worldZ: hz,
        yawRad: houseYaw,
        footprintM: [14.2, 10.8],
        skirtDepthM: 4.5,
      },
      houseBuild.nocturnalMaterials,
    )
    staticStructureGroups.push(houseBuild.group)
    homesteadPoses.push({ id: hs.id, x: hx, y: houseY, z: hz, yaw: houseYaw, seed: hs.seed })

    const homesteadCourtyard = buildVernacularCourtyardProps(
      world,
      hx,
      hz,
      houseYaw,
      hs.seed,
      sharedUniforms,
      isNearAgriculturalField,
    )
    staticStructureGroups.push(homesteadCourtyard)
    courtyardPropsGroup.add(homesteadCourtyard)
  }

  // ==========================================================================
  // 7. Scenic SE Overlook & Cove Angling Spot Vignettes + Terrain Grounding System
  // ==========================================================================
  const seViewLm = world.landmarks.se_dam_viewpoint
  const [seViewX, seViewZ] = resolveSafeTerrestrialSpot(seViewLm.x, seViewLm.z, [8.5, 8.5], 4.5, seViewLm.yawRad, {
    maxRadiusM: 12,
    minObbClearanceM: 2.0,
    maxBurialM: 0.37,
    maxDropM: 1.18,
    ignoreIds: new Set(['cfrd_dam_spillway']),
  })
  const seViewY = world.getTerrainHeight(seViewX, seViewZ)
  const overlookVig = buildScenicSpotVignette('overlook_pavilion', sharedUniforms)
  registerHero(
    {
      id: 'se_dam_viewpoint_pavilion',
      landmarkId: 'se_dam_viewpoint',
      realWorldName: seViewLm.realWorldName,
      category: 'social_hub',
      seatingMode: 'terrain',
      group: overlookVig.group,
      worldX: seViewX,
      worldY: seViewY,
      worldZ: seViewZ,
      yawRad: seViewLm.yawRad,
      footprintM: [8.5, 8.5],
      skirtDepthM: 4.5,
    },
    overlookVig.nocturnalMaterials,
  )
  staticStructureGroups.push(overlookVig.group)

  const fishLm = world.landmarks.diem_cau_ca_fishing_spot
  // Seat `Điểm Câu Cá` directly on the `92.0m` reservoir shoreline edge (`roadDist > 9.5m`) so its
  // `+Z` timber angling jetty projects cleanly out over deep turquoise reservoir water!
  let fishPlaceX = fishLm.x
  let fishPlaceZ = fishLm.z
  let fishYaw = fishLm.yawRad
  let foundShoreSpot = false
  for (let rad = 6; rad <= 56 && !foundShoreSpot; rad += 2.5) {
    const dirs = Math.max(20, Math.round(rad * 2.4))
    for (let k = 0; k < dirs; k++) {
      const ang = (k / dirs) * Math.PI * 2
      const cx = fishLm.x + Math.cos(ang) * rad
      const cz = fishLm.z + Math.sin(ang) * rad
      if (!world.isReservoirWater(cx, cz)) continue
      const centerDepth = world.getWaterDepth(cx, cz)
      if (centerDepth < 1.65 || centerDepth > 3.85) continue
      if (world.queryRoadNearest(cx, cz).distanceM < 13.0) continue
      for (let d = 0; d < 16; d++) {
        const wa = (d / 16) * Math.PI * 2
        const wdx = Math.cos(wa)
        const wdz = Math.sin(wa)
        const yawCand = yawFromLocalPlusZ(wdx, wdz)
        const cosC = Math.cos(yawCand)
        const sinC = Math.sin(yawCand)
        // Ensure all 5x5 footprint points of `[8.5, 11.5]` sit over submerged reservoir bed (`depth >= 0.45m`)
        let allSubmerged = true
        for (const fu of gridSampleFracs) {
          for (const fv of gridSampleFracs) {
            const wx = cx + fu * 8.5 * cosC + fv * 11.5 * sinC
            const wz = cz - fu * 8.5 * sinC + fv * 11.5 * cosC
            if (!world.isReservoirWater(wx, wz) || world.getTerrainHeight(wx, wz) > world.RESERVOIR_WATER_Y - 0.45) {
              allSubmerged = false
              break
            }
          }
          if (!allSubmerged) break
        }
        if (!allSubmerged) continue
        const shoreX = cx - wdx * 10.6
        const shoreZ = cz - wdz * 10.6
        const jx2 = cx + wdx * 8.2
        const jz2 = cz + wdz * 8.2
        if (
          !world.isReservoirWater(shoreX, shoreZ) &&
          world.getTerrainHeight(shoreX, shoreZ) <= world.RESERVOIR_WATER_Y + 4.5 &&
          world.isReservoirWater(jx2, jz2) &&
          world.getWaterDepth(jx2, jz2) > 2.2
        ) {
          fishPlaceX = cx
          fishPlaceZ = cz
          fishYaw = yawCand
          foundShoreSpot = true
          break
        }
      }
      if (foundShoreSpot) break
    }
  }
  const fishY = foundShoreSpot
    ? world.RESERVOIR_WATER_Y
    : world.getTerrainHeight(fishPlaceX, fishPlaceZ)
  const fishShoreX = fishPlaceX - Math.sin(fishYaw) * 11.6
  const fishShoreZ = fishPlaceZ - Math.cos(fishYaw) * 11.6
  const fishShoreRiseM = world.getTerrainHeight(fishShoreX, fishShoreZ) - fishY
  const fishVig = buildScenicSpotVignette('fishing_spot', sharedUniforms, fishShoreRiseM)
  registerHero(
    {
      id: 'diem_cau_ca_fishing_spot',
      landmarkId: 'diem_cau_ca_fishing_spot',
      realWorldName: fishLm.realWorldName,
      category: 'waterfront',
      seatingMode: foundShoreSpot ? 'reservoir_water' : 'terrain',
      group: fishVig.group,
      worldX: fishPlaceX,
      worldY: fishY,
      worldZ: fishPlaceZ,
      yawRad: fishYaw,
      footprintM: [8.5, 11.5],
      skirtDepthM: 4.5,
    },
    fishVig.nocturnalMaterials,
  )

  const cafeYaw = cafeYawInit
  const cafeY = world.getTerrainHeight(cafePlaceX, cafePlaceZ)
  const campYaw = campYawInit
  const campY = world.getTerrainHeight(campPlaceX, campPlaceZ)

  // ==========================================================================
  // 7B. Signature Na Hang Cultural & Ecological Craft Compounds (Tày & Dao Heritage)
  // ==========================================================================
  const animatedUpdaters: Array<(dt: number, elapsed: number) => void> = []
  const artisanUpdaters: Array<{
    group: THREE.Object3D
    update: (dt: number, elapsed: number) => void
    accumDt: number
    phase: number
    worldPos: THREE.Vector3
  }> = []
  const registerArtisanUpdater = (
    group: THREE.Object3D,
    updateFn: (dt: number, elapsed: number) => void,
  ): void => {
    artisanUpdaters.push({
      group,
      update: updateFn,
      accumDt: 0,
      phase: artisanUpdaters.length & 3,
      worldPos: new THREE.Vector3(),
    })
  }
  const craftPoses: CraftCompoundPose[] = []

  // (1) Two Spinning Tày Bamboo River Waterwheels (`Cọn nước người Tày`) + `Máng Nước` Paddy-Feeder Landings!
  // Both riverside `Cọn Nước` wheels sit along the Sông Gâm water's edge right adjacent to the
  // SW Sông Gâm *Nà* paddy alluvial bench (`bankSide = 'se'`, `flowDirection = -1` matching Sông Gâm flow),
  // orienting their overhead split-bamboo `Máng Nước` irrigation troughs directly toward the ashore paddies:
  //   - `tay_waterwheel_se_cafe` (upstream wheel near `(-573, 412)`) -> feeds upper *Nà* paddies `p01..p02` (`-558.7, 424.1`)
  //   - `tay_waterwheel_nw_bank` (companion downstream wheel near `(-603, 424.5)`) -> feeds central *Nà* paddy `p05` (`-589.7, 449.3`)
  const wwSePlace = resolveRiverbankWaterwheelPlacement(
    world,
    -573,
    412,
    'se',
    21.0,
    bridgeMidX,
    bridgeMidZ,
    undefined,
    [-558.73, 424.12],
    isNearAgriculturalField,
  )
  const wwNwPlace = resolveRiverbankWaterwheelPlacement(
    world,
    -603,
    424.5,
    'se',
    28.0,
    bridgeMidX,
    bridgeMidZ,
    [wwSePlace.x, wwSePlace.z],
    [-589.73, 449.29],
    isNearAgriculturalField,
  )
  const waterwheelNw = createTayWaterwheelGroup({
    seed: 2101,
    sharedUniforms,
    worldX: wwNwPlace.x,
    worldZ: wwNwPlace.z,
    wheelRpm: 3.1,
    flowDirection: wwNwPlace.flowDirection,
  })
  animatedUpdaters.push(waterwheelNw.update)
  registerHero(
    {
      id: 'tay_waterwheel_nw_bank',
      realWorldName: waterwheelNw.spec.realWorldName,
      category: 'waterfront',
      seatingMode: 'tailrace_water',
      group: waterwheelNw.group,
      worldX: wwNwPlace.x,
      worldY: world.TAILRACE_WATER_Y,
      worldZ: wwNwPlace.z,
      yawRad: wwNwPlace.yawRad,
      footprintM: [7.6, 5.8],
      skirtDepthM: 3.8,
    },
    waterwheelNw.nocturnalMaterials,
  )
  const flumeLandingNw = buildWaterwheelBankFlumeLanding(
    world,
    wwNwPlace,
    2101,
    sharedUniforms,
    isNearAgriculturalField,
  )
  root.add(flumeLandingNw)
  staticStructureGroups.push(flumeLandingNw)

  const waterwheelSe = createTayWaterwheelGroup({
    seed: 2207,
    sharedUniforms,
    worldX: wwSePlace.x,
    worldZ: wwSePlace.z,
    wheelRpm: 2.85,
    flowDirection: wwSePlace.flowDirection,
  })
  animatedUpdaters.push(waterwheelSe.update)
  registerHero(
    {
      id: 'tay_waterwheel_se_cafe',
      realWorldName: 'Cọn Nước Người Tày Bên Sông Gâm (La Cà Quán)',
      category: 'waterfront',
      seatingMode: 'tailrace_water',
      group: waterwheelSe.group,
      worldX: wwSePlace.x,
      worldY: world.TAILRACE_WATER_Y,
      worldZ: wwSePlace.z,
      yawRad: wwSePlace.yawRad,
      footprintM: [7.6, 5.8],
      skirtDepthM: 3.8,
    },
    waterwheelSe.nocturnalMaterials,
  )
  const flumeLandingSe = buildWaterwheelBankFlumeLanding(
    world,
    wwSePlace,
    2207,
    sharedUniforms,
    isNearAgriculturalField,
  )
  root.add(flumeLandingSe)
  staticStructureGroups.push(flumeLandingSe)

  // (2) Hero `Rượu Ngô Men Lá Na Hang` Brewing & 3-Tier `Chõ Gỗ` Distillation Facility
  const distYaw = yawFromLocalPlusZ(0.28, 0.96) // Front signboard & open chõ gỗ stills face plaza & Preset 6 camera!
  const [distX, distZ] = resolveSafeTerrestrialSpot(-584, 254, [14.0, 11.0], 4.2, distYaw, {
    maxRadiusM: 12,
    minObbClearanceM: 2.5,
    maxBurialM: 0.36,
    maxDropM: 1.15,
  })
  const distY = world.getTerrainHeight(distX, distZ)
  const distilleryBuild = createRuouMenLaDistilleryGroup({
    seed: 3101,
    sharedUniforms,
    worldX: distX,
    worldZ: distZ,
  })
  animatedUpdaters.push(distilleryBuild.update)
  registerHero(
    {
      id: 'ruou_men_la_distillery_hero',
      realWorldName: distilleryBuild.spec.realWorldName,
      category: 'vernacular_homestead',
      seatingMode: 'terrain',
      group: distilleryBuild.group,
      worldX: distX,
      worldY: distY,
      worldZ: distZ,
      yawRad: distYaw,
      footprintM: [14.0, 11.0],
      skirtDepthM: 4.2,
    },
    distilleryBuild.nocturnalMaterials,
  )
  homesteadPoses.push({
    id: 'tay_homestead_west_1',
    x: distX,
    y: distY,
    z: distZ,
    yaw: distYaw,
    seed: 3101,
  })

  // `Chum Sành Rượu Men Lá` at `La Cà Quán`: seat on flat dry landward garden terrace (`r = 11..16m` away from river drop-off!)
  const jarCafeYaw = cafeYaw + 0.35
  const [jarCafeX, jarCafeZ] = resolveSafeTerrestrialSpot(
    cafePlaceX,
    cafePlaceZ,
    [3.2, 2.6],
    2.8,
    jarCafeYaw,
    {
      minRadiusM: 11.2,
      maxRadiusM: 16.5,
      minObbClearanceM: 2.6,
      maxBurialM: 0.26,
      maxDropM: 0.32,
      prefDx: -cafeRivDx,
      prefDz: -cafeRivDz,
      preferElevationNear: cafeY,
    },
  )
  let jarCafeBuild: ReturnType<typeof createMenLaJarClusterPropGroup> | null = null
  if (!world.isTailraceWater(jarCafeX, jarCafeZ)) {
    const jarCafeY = world.getTerrainHeight(jarCafeX, jarCafeZ)
    const jarCafe = createMenLaJarClusterPropGroup({ seed: 3203, sharedUniforms, worldX: jarCafeX, worldZ: jarCafeZ })
    jarCafeBuild = jarCafe
    animatedUpdaters.push(jarCafe.update)
    registerHero(
      {
        id: 'men_la_jars_cafe',
        realWorldName: jarCafe.spec.realWorldName,
        category: 'micro_courtyard',
        seatingMode: 'terrain',
        group: jarCafe.group,
        worldX: jarCafeX,
        worldY: jarCafeY,
        worldZ: jarCafeZ,
        yawRad: jarCafeYaw,
        footprintM: [3.2, 2.6],
        skirtDepthM: 2.8,
      },
      jarCafe.nocturnalMaterials,
    )
    craftPoses.push({
      id: 'men_la_jars_cafe',
      x: jarCafeX,
      y: jarCafeY,
      z: jarCafeZ,
      yaw: jarCafeYaw,
      rx: 1.7,
      rz: 1.4,
      withSteppingStones: false,
      seed: 3203,
    })
  }

  const hsSouth1 = world.landmarks.tay_homestead_south_1
  const [jarSouthX, jarSouthZ] = resolveSafeTerrestrialSpot(
    hsSouth1.x - 11.5,
    hsSouth1.z - 8.0,
    [3.2, 2.6],
    2.8,
    0.42,
    {
      maxRadiusM: 14,
      minObbClearanceM: 2.4,
      maxBurialM: 0.32,
      maxDropM: 0.85,
    },
  )
  const jarSouthY = world.getTerrainHeight(jarSouthX, jarSouthZ)
  const jarSouth = createMenLaJarClusterPropGroup({ seed: 3309, sharedUniforms, worldX: jarSouthX, worldZ: jarSouthZ })
  animatedUpdaters.push(jarSouth.update)
  registerHero(
    {
      id: 'men_la_jars_tay_south',
      realWorldName: 'Chum Sành Rượu Men Lá Bản Tày Nam',
      category: 'micro_courtyard',
      seatingMode: 'terrain',
      group: jarSouth.group,
      worldX: jarSouthX,
      worldY: jarSouthY,
      worldZ: jarSouthZ,
      yawRad: 0.42,
      footprintM: [3.2, 2.6],
      skirtDepthM: 2.8,
    },
    jarSouth.nocturnalMaterials,
  )
  craftPoses.push({
    id: 'men_la_jars_tay_south',
    x: jarSouthX,
    y: jarSouthY,
    z: jarSouthZ,
    yaw: 0.42,
    rx: 1.7,
    rz: 1.4,
    withSteppingStones: false,
    seed: 3309,
  })

  // (3) `Cây Nêu` Ceremonial Tết / Lồng Tồng Bamboo Poles (Village Festival Plaza & Riverside Lawn)
  const [cayNeuWestX, cayNeuWestZ] = resolveSafeTerrestrialSpot(-604, 253, [3.8, 3.8], 3.5, 0.48, {
    maxRadiusM: 12,
    minObbClearanceM: 2.5,
    maxBurialM: 0.34,
    maxDropM: 0.9,
  })
  const cayNeuWestY = world.getTerrainHeight(cayNeuWestX, cayNeuWestZ)
  const cayNeuWest = createCayNeuCeremonialPoleGroup({
    seed: 4101,
    sharedUniforms,
    worldX: cayNeuWestX,
    worldZ: cayNeuWestZ,
  })
  animatedUpdaters.push(cayNeuWest.update)
  registerHero(
    {
      id: 'cay_neu_tay_village_plaza',
      realWorldName: cayNeuWest.spec.realWorldName,
      category: 'social_hub',
      seatingMode: 'terrain',
      group: cayNeuWest.group,
      worldX: cayNeuWestX,
      worldY: cayNeuWestY,
      worldZ: cayNeuWestZ,
      yawRad: 0.48,
      footprintM: [3.8, 3.8],
      skirtDepthM: 3.5,
    },
    cayNeuWest.nocturnalMaterials,
  )
  craftPoses.push({
    id: 'cay_neu_tay_village_plaza',
    x: cayNeuWestX,
    y: cayNeuWestY,
    z: cayNeuWestZ,
    yaw: 0.48,
    rx: 2.2,
    rz: 2.2,
    withSteppingStones: false,
    seed: 4101,
  })

  const [cayNeuCampX, cayNeuCampZ] = resolveSafeTerrestrialSpot(-600, 481, [3.8, 3.8], 3.5, campYaw + 0.25, {
    maxRadiusM: 14,
    minObbClearanceM: 2.8,
    maxBurialM: 0.34,
    maxDropM: 0.9,
  })
  const cayNeuCampY = world.getTerrainHeight(cayNeuCampX, cayNeuCampZ)
  const cayNeuCamp = createCayNeuCeremonialPoleGroup({
    seed: 4207,
    sharedUniforms,
    worldX: cayNeuCampX,
    worldZ: cayNeuCampZ,
  })
  animatedUpdaters.push(cayNeuCamp.update)
  registerHero(
    {
      id: 'cay_neu_riverside_festival',
      realWorldName: 'Cây Nêu Bãi Sông Gâm (Na Hang Camping)',
      category: 'social_hub',
      seatingMode: 'terrain',
      group: cayNeuCamp.group,
      worldX: cayNeuCampX,
      worldY: cayNeuCampY,
      worldZ: cayNeuCampZ,
      yawRad: campYaw + 0.25,
      footprintM: [3.8, 3.8],
      skirtDepthM: 3.5,
    },
    cayNeuCamp.nocturnalMaterials,
  )
  craftPoses.push({
    id: 'cay_neu_riverside_festival',
    x: cayNeuCampX,
    y: cayNeuCampY,
    z: cayNeuCampZ,
    yaw: campYaw + 0.25,
    rx: 2.2,
    rz: 2.2,
    withSteppingStones: false,
    seed: 4207,
  })

  // (4) `Vải Thổ Cẩm` Tày & Dao Handwoven Brocade Loom & Drying Racks
  const thoCamYaw = yawFromLocalPlusZ(0.55, 0.83)
  const [thoCamX, thoCamZ] = resolveSafeTerrestrialSpot(-598, 274, [6.8, 5.2], 3.6, thoCamYaw, {
    maxRadiusM: 12,
    minObbClearanceM: 2.5,
    maxBurialM: 0.36,
    maxDropM: 1.1,
  })
  const thoCamY = world.getTerrainHeight(thoCamX, thoCamZ)
  const thoCamBuild = createThoCamBrocadeWorkshopGroup({
    seed: 5101,
    sharedUniforms,
    worldX: thoCamX,
    worldZ: thoCamZ,
  })
  animatedUpdaters.push(thoCamBuild.update)
  registerHero(
    {
      id: 'tho_cam_brocade_workshop',
      realWorldName: thoCamBuild.spec.realWorldName,
      category: 'social_hub',
      seatingMode: 'terrain',
      group: thoCamBuild.group,
      worldX: thoCamX,
      worldY: thoCamY,
      worldZ: thoCamZ,
      yawRad: thoCamYaw,
      footprintM: [6.8, 5.2],
      skirtDepthM: 3.6,
    },
    thoCamBuild.nocturnalMaterials,
  )
  craftPoses.push({
    id: 'tho_cam_brocade_workshop',
    x: thoCamX,
    y: thoCamY,
    z: thoCamZ,
    yaw: thoCamYaw,
    rx: 3.8,
    rz: 3.0,
    withSteppingStones: true,
    seed: 5101,
  })

  // (5) `Chuông và Trống Lễ Hội Người Dao` Ceremonial Bronze Bells & Barrel Drum Courtyard
  const daoFestYaw = yawFromLocalPlusZ(0.76, 0.65)
  const [daoFestX, daoFestZ] = resolveSafeTerrestrialSpot(-622, 246, [6.4, 5.6], 3.6, daoFestYaw, {
    maxRadiusM: 12,
    minObbClearanceM: 2.5,
    maxBurialM: 0.36,
    maxDropM: 1.1,
  })
  const daoFestY = world.getTerrainHeight(daoFestX, daoFestZ)
  const daoFestBuild = createDaoFestivalBellDrumGroup({
    seed: 6101,
    sharedUniforms,
    worldX: daoFestX,
    worldZ: daoFestZ,
  })
  animatedUpdaters.push(daoFestBuild.update)
  registerHero(
    {
      id: 'dao_festival_bell_drum',
      realWorldName: daoFestBuild.spec.realWorldName,
      category: 'social_hub',
      seatingMode: 'terrain',
      group: daoFestBuild.group,
      worldX: daoFestX,
      worldY: daoFestY,
      worldZ: daoFestZ,
      yawRad: daoFestYaw,
      footprintM: [6.4, 5.6],
      skirtDepthM: 3.6,
    },
    daoFestBuild.nocturnalMaterials,
  )
  craftPoses.push({
    id: 'dao_festival_bell_drum',
    x: daoFestX,
    y: daoFestY,
    z: daoFestZ,
    yaw: daoFestYaw,
    rx: 3.6,
    rz: 3.2,
    withSteppingStones: true,
    seed: 6101,
  })

  // (6) `Chè Shan Tuyết Cổ Thụ` Ancient Highland Tea Grove & Cast-Iron Wok Tea Roaster
  const shanTeaYaw = yawFromLocalPlusZ(0.20, 0.98)
  const [shanTeaX, shanTeaZ] = resolveSafeTerrestrialSpot(-576, 236, [12.5, 10.5], 6.2, shanTeaYaw, {
    maxRadiusM: 14,
    minObbClearanceM: 2.5,
    maxBurialM: 0.36,
    maxDropM: 1.15,
  })
  const shanTeaY = world.getTerrainHeight(shanTeaX, shanTeaZ)
  const shanTeaBuild = createShanTuyetAncientTeaGroup({
    seed: 7101,
    sharedUniforms,
    worldX: shanTeaX,
    worldZ: shanTeaZ,
  })
  animatedUpdaters.push(shanTeaBuild.update)
  registerHero(
    {
      id: 'shan_tuyet_ancient_tea_grove',
      realWorldName: shanTeaBuild.spec.realWorldName,
      category: 'vernacular_homestead',
      seatingMode: 'terrain',
      group: shanTeaBuild.group,
      worldX: shanTeaX,
      worldY: shanTeaY,
      worldZ: shanTeaZ,
      yawRad: shanTeaYaw,
      footprintM: [12.5, 10.5],
      skirtDepthM: 6.2,
    },
    shanTeaBuild.nocturnalMaterials,
  )
  craftPoses.push({
    id: 'shan_tuyet_ancient_tea_grove',
    x: shanTeaX,
    y: shanTeaY,
    z: shanTeaZ,
    yaw: shanTeaYaw,
    rx: 6.5,
    rz: 5.5,
    withSteppingStones: true,
    seed: 7101,
  })

  // (7) `Ong Rừng Na Hang` Wild Giant Forest Honeycomb & Traditional Tày Hollowed-Log Hives + Bee Swarms
  const beeTeaYaw = yawFromLocalPlusZ(-0.55, 0.83)
  const [beeTeaX, beeTeaZ] = resolveSafeTerrestrialSpot(-572, 271, [5.6, 4.8], 3.2, beeTeaYaw, {
    maxRadiusM: 14,
    minObbClearanceM: 2.5,
    maxBurialM: 0.34,
    maxDropM: 0.95,
  })
  const beeTeaY = world.getTerrainHeight(beeTeaX, beeTeaZ)
  const beeTeaBuild = createForestBeehiveAndSwarmGroup({
    mode: 'both',
    beeCount: 28,
    seed: 8101,
    sharedUniforms,
    worldX: beeTeaX,
    worldZ: beeTeaZ,
  })
  animatedUpdaters.push(beeTeaBuild.update)
  registerHero(
    {
      id: 'forest_bees_tea_terrace',
      realWorldName: beeTeaBuild.spec.realWorldName,
      category: 'micro_courtyard',
      seatingMode: 'terrain',
      group: beeTeaBuild.group,
      worldX: beeTeaX,
      worldY: beeTeaY,
      worldZ: beeTeaZ,
      yawRad: beeTeaYaw,
      footprintM: [5.6, 4.8],
      skirtDepthM: 3.2,
    },
    beeTeaBuild.nocturnalMaterials,
  )
  craftPoses.push({
    id: 'forest_bees_tea_terrace',
    x: beeTeaX,
    y: beeTeaY,
    z: beeTeaZ,
    yaw: beeTeaYaw,
    rx: 3.0,
    rz: 2.6,
    withSteppingStones: false,
    seed: 8101,
  })

  const beeMeadowYaw = campYaw - 0.35
  const [beeMeadowX, beeMeadowZ] = resolveSafeTerrestrialSpot(-586, 468, [5.6, 4.8], 3.2, beeMeadowYaw, {
    maxRadiusM: 18,
    minObbClearanceM: 3.0,
    maxBurialM: 0.34,
    maxDropM: 0.95,
    prefDx: 0.5,
    prefDz: 0.5,
  })
  const beeMeadowY = world.getTerrainHeight(beeMeadowX, beeMeadowZ)
  const beeMeadowBuild = createForestBeehiveAndSwarmGroup({
    mode: 'both',
    beeCount: 24,
    seed: 8209,
    sharedUniforms,
    worldX: beeMeadowX,
    worldZ: beeMeadowZ,
  })
  animatedUpdaters.push(beeMeadowBuild.update)
  registerHero(
    {
      id: 'forest_bees_riverside_meadow',
      realWorldName: 'Tổ Ong Khoái Rừng & Đõ Ong Ven Rừng Sông Gâm',
      category: 'micro_courtyard',
      seatingMode: 'terrain',
      group: beeMeadowBuild.group,
      worldX: beeMeadowX,
      worldY: beeMeadowY,
      worldZ: beeMeadowZ,
      yawRad: beeMeadowYaw,
      footprintM: [5.6, 4.8],
      skirtDepthM: 3.2,
    },
    beeMeadowBuild.nocturnalMaterials,
  )
  craftPoses.push({
    id: 'forest_bees_riverside_meadow',
    x: beeMeadowX,
    y: beeMeadowY,
    z: beeMeadowZ,
    yaw: beeMeadowYaw,
    rx: 3.0,
    rz: 2.6,
    withSteppingStones: false,
    seed: 8209,
  })

  // (7B) Studio Ghibli × Tày–Dao Coupled Waterwheel Sawmill & Blacksmith Trip-Hammer Forge (`TayWatermillAndForge`)
  // Seated on the dead-level NW craft terrace (`y = 66.20m`) backed by the rising mountain gorge slope (`x < -645`)
  const mechanics = createNaHangCoupledMechanics({
    initialMillSluice01: 0.84,
    initialDamGate01: 0.85,
    initialCutawayOpen: false,
  })
  const millYaw = yawFromLocalPlusZ(0.62, 0.78)
  const [millX, millZ] = resolveSafeTerrestrialSpot(-633, 226, [11.8, 8.8], 4.6, millYaw, {
    maxRadiusM: 12,
    minObbClearanceM: 3.5,
    maxBurialM: 0.25,
    maxDropM: 0.85,
  })
  const millY = world.getTerrainHeight(millX, millZ)
  const watermillForgeBuild = createTayWatermillAndForgeGroup({
    seed: 8801,
    sharedUniforms,
    worldX: millX,
    worldZ: millZ,
  })
  watermillForgeBuild.updateMechanics(0, 0, mechanics.snapshot)
  setDamRadialGateOpening(damBuild, mechanics.snapshot.damGateLift01)
  updatePowerhouseMechanics(
    powerhouseBuild,
    mechanics.snapshot.turbineAngleRad,
    mechanics.snapshot.cutawayAmount01,
  )
  registerHero(
    {
      id: 'tay_watermill_forge',
      realWorldName: watermillForgeBuild.spec.realWorldName,
      category: 'vernacular_homestead',
      seatingMode: 'terrain',
      group: watermillForgeBuild.group,
      worldX: millX,
      worldY: millY,
      worldZ: millZ,
      yawRad: millYaw,
      footprintM: [11.8, 8.8],
      skirtDepthM: 4.6,
    },
    watermillForgeBuild.nocturnalMaterials,
  )
  craftPoses.push({
    id: 'tay_watermill_forge',
    x: millX,
    y: millY,
    z: millZ,
    yaw: millYaw,
    rx: 6.4,
    rz: 4.8,
    withSteppingStones: true,
    seed: 8801,
  })

  // (8) Seven Station-Bound `img2threejs` Articulated Craft Artisans (`GhibliCharacterRig`)
  const artisanDisposers: Array<() => void> = []
  const artisanBenchMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.warmTimber,
    roughness: 0.84,
    metalness: 0.02,
    sharedUniforms,
  })
  const weaverBenchGeo = new THREE.BoxGeometry(0.68, 0.42, 0.34)
  const weaverBenchMesh = new THREE.Mesh(weaverBenchGeo, artisanBenchMat)
  weaverBenchMesh.position.set(-1.55, 0.18 + 0.21, 0.66)
  weaverBenchMesh.castShadow = true
  weaverBenchMesh.receiveShadow = true
  thoCamBuild.group.add(weaverBenchMesh)

  const hatThenArtisan = createNaHangCraftArtisanGroup({
    role: 'tay_hat_then_singer',
    seed: 9100,
    sharedUniforms,
  })
  const hatThenLx = -1.46
  const hatThenLz = 1.48
  const hatThenYaw = 0.22
  const cosCayNeu = Math.cos(0.48)
  const sinCayNeu = Math.sin(0.48)
  const hatThenFootLx = hatThenLx + Math.sin(hatThenYaw) * 0.36
  const hatThenFootLz = hatThenLz + Math.cos(hatThenYaw) * 0.36
  const hatThenWorldX = cayNeuWestX + hatThenFootLx * cosCayNeu + hatThenFootLz * sinCayNeu
  const hatThenWorldZ = cayNeuWestZ - hatThenFootLx * sinCayNeu + hatThenFootLz * cosCayNeu
  const hatThenLocalGroundY = world.getTerrainHeight(hatThenWorldX, hatThenWorldZ) - cayNeuWestY
  hatThenArtisan.group.position.set(hatThenLx, hatThenLocalGroundY + 0.005, hatThenLz)
  hatThenArtisan.group.rotation.y = hatThenYaw
  cayNeuWest.group.add(hatThenArtisan.group)
  registerArtisanUpdater(hatThenArtisan.group, hatThenArtisan.update)
  nocturnalMaterials.push(...hatThenArtisan.nocturnalMaterials)
  artisanDisposers.push(hatThenArtisan.dispose)

  const hatThenSeatTop =
    (hatThenArtisan.rig.lowerLegLen + hatThenArtisan.rig.ankleHeight * 0.65) *
    hatThenArtisan.rig.dioramaScale
  const hatThenBenchSkirt = 0.32
  const hatThenBenchGeo = new THREE.BoxGeometry(0.7, hatThenSeatTop + hatThenBenchSkirt, 0.36)
  const hatThenBenchMesh = new THREE.Mesh(hatThenBenchGeo, artisanBenchMat)
  hatThenBenchMesh.position.set(
    hatThenLx - Math.sin(hatThenYaw) * 0.08,
    hatThenLocalGroundY + 0.005 + (hatThenSeatTop - hatThenBenchSkirt) * 0.5,
    hatThenLz - Math.cos(hatThenYaw) * 0.08,
  )
  hatThenBenchMesh.rotation.y = hatThenYaw
  hatThenBenchMesh.castShadow = true
  hatThenBenchMesh.receiveShadow = true
  cayNeuWest.group.add(hatThenBenchMesh)

  const distillerArtisan = createNaHangCraftArtisanGroup({
    role: 'tay_ruou_distiller',
    seed: 9101,
    sharedUniforms,
  })
  distillerArtisan.group.position.set(-2.35, 0.245, 0.42)
  distillerArtisan.group.rotation.y = Math.PI
  distilleryBuild.group.add(distillerArtisan.group)
  registerArtisanUpdater(distillerArtisan.group, distillerArtisan.update)
  nocturnalMaterials.push(...distillerArtisan.nocturnalMaterials)
  artisanDisposers.push(distillerArtisan.dispose)

  const weaverArtisan = createNaHangCraftArtisanGroup({
    role: 'tay_brocade_weaver',
    seed: 9102,
    sharedUniforms,
  })
  weaverArtisan.group.position.set(-1.55, 0.215, 0.58)
  weaverArtisan.group.rotation.y = Math.PI
  thoCamBuild.group.add(weaverArtisan.group)
  registerArtisanUpdater(weaverArtisan.group, weaverArtisan.update)
  nocturnalMaterials.push(...weaverArtisan.nocturnalMaterials)
  artisanDisposers.push(weaverArtisan.dispose)

  const drummerArtisan = createNaHangCraftArtisanGroup({
    role: 'dao_ritual_drummer',
    seed: 9103,
    sharedUniforms,
  })
  drummerArtisan.group.position.set(-0.72, 0.228, 1.08)
  drummerArtisan.group.rotation.y = Math.PI - 0.55
  daoFestBuild.group.add(drummerArtisan.group)
  registerArtisanUpdater(drummerArtisan.group, drummerArtisan.update)
  nocturnalMaterials.push(...drummerArtisan.nocturnalMaterials)
  artisanDisposers.push(drummerArtisan.dispose)

  const teaRoasterArtisan = createNaHangCraftArtisanGroup({
    role: 'shan_tea_roaster',
    seed: 9104,
    sharedUniforms,
  })
  // Step slightly inward & scale to 0.92 so Nón lá hat clears the low roasting pavilion roof beam cleanly
  teaRoasterArtisan.group.position.set(3.12, 0.22, -0.52)
  teaRoasterArtisan.group.scale.setScalar(0.92)
  teaRoasterArtisan.group.rotation.y = Math.PI
  shanTeaBuild.group.add(teaRoasterArtisan.group)
  // Offset rising cast-iron wok steam wisps clear of the roaster's face
  const roastingSteamWisps = shanTeaBuild.namedNodes.roastingSteamWisps
  if (roastingSteamWisps) {
    roastingSteamWisps.position.x -= 0.24
    roastingSteamWisps.position.y += 0.08
    roastingSteamWisps.position.z -= 0.18
  }
  registerArtisanUpdater(teaRoasterArtisan.group, teaRoasterArtisan.update)
  nocturnalMaterials.push(...teaRoasterArtisan.nocturnalMaterials)
  artisanDisposers.push(teaRoasterArtisan.dispose)

  const fluteChildLx = 1.58
  const fluteChildLz = 1.38
  const fluteChildArtisan = createNaHangCraftArtisanGroup({
    role: 'buffalo_flute_child',
    seed: 9105,
    sharedUniforms,
  })
  fluteChildArtisan.group.position.set(fluteChildLx, 0.005, fluteChildLz)
  fluteChildArtisan.group.rotation.y = 0.35
  cayNeuWest.group.add(fluteChildArtisan.group)
  registerArtisanUpdater(fluteChildArtisan.group, fluteChildArtisan.update)
  nocturnalMaterials.push(...fluteChildArtisan.nocturnalMaterials)
  artisanDisposers.push(fluteChildArtisan.dispose)

  // Compute exact world-space 3.5m boulder/flora exclusion pads around Artisan #0 (Hát Then),
  // Artisan #5 (flute child), and `tay_watermill_stream_weir_pool` so boulders/trees never clip them
  const hatThenCenterWorldX = cayNeuWestX + hatThenLx * cosCayNeu + hatThenLz * sinCayNeu
  const hatThenCenterWorldZ = cayNeuWestZ - hatThenLx * sinCayNeu + hatThenLz * cosCayNeu
  const fluteChildCenterWorldX = cayNeuWestX + fluteChildLx * cosCayNeu + fluteChildLz * sinCayNeu
  const fluteChildCenterWorldZ = cayNeuWestZ - fluteChildLx * sinCayNeu + fluteChildLz * cosCayNeu
  const weirPoolManifestEntry = rawVividPondsManifest.ponds.find(
    (p) => p.id === 'tay_watermill_stream_weir_pool',
  )
  const artisanAndWeirExclusionZones: Array<{ x: number; z: number; radiusM: number }> = [
    { x: hatThenCenterWorldX, z: hatThenCenterWorldZ, radiusM: 3.5 },
    { x: fluteChildCenterWorldX, z: fluteChildCenterWorldZ, radiusM: 3.5 },
  ]
  if (weirPoolManifestEntry) {
    const poolMaxR = Math.max(weirPoolManifestEntry.radiusXZ[0], weirPoolManifestEntry.radiusXZ[1])
    artisanAndWeirExclusionZones.push({
      x: weirPoolManifestEntry.centerXZ[0],
      z: weirPoolManifestEntry.centerXZ[1],
      radiusM: poolMaxR + 3.5,
    })
  }

  const blacksmithArtisan = createNaHangCraftArtisanGroup({
    role: 'tay_dao_blacksmith',
    seed: 9106,
    sharedUniforms,
  })
  blacksmithArtisan.group.position.set(2.74, 0.245, 0.56)
  blacksmithArtisan.group.rotation.y = Math.atan2(3.55 - 2.74, 0.45 - 0.56)
  watermillForgeBuild.group.add(blacksmithArtisan.group)
  registerArtisanUpdater(blacksmithArtisan.group, blacksmithArtisan.update)
  nocturnalMaterials.push(...blacksmithArtisan.nocturnalMaterials)
  artisanDisposers.push(blacksmithArtisan.dispose)

  const makeArtisanFocusSolver = (
    artisanGroup: THREE.Object3D,
    camMode:
      | 'outdoor_hat_then'
      | 'outdoor_front'
      | 'dao_courtyard'
      | 'roofed_side_left'
      | 'roofed_side_right',
  ): CraftArtisanInstance['getWorldFocusTarget'] => {
    return (outPos: THREE.Vector3, outLookAt: THREE.Vector3, outCamPos: THREE.Vector3): void => {
      artisanGroup.updateWorldMatrix(true, false)
      outPos.setFromMatrixPosition(artisanGroup.matrixWorld)
      artisanGroup.getWorldQuaternion(_artisanWorldQuat)
      _artisanFwdProbe.set(0, 0, 1).applyQuaternion(_artisanWorldQuat)
      const fLen = Math.hypot(_artisanFwdProbe.x, _artisanFwdProbe.z) || 1
      const fwdX = _artisanFwdProbe.x / fLen
      const fwdZ = _artisanFwdProbe.z / fLen
      const rightX = fwdZ
      const rightZ = -fwdX

      outLookAt.set(outPos.x, outPos.y + 1.15, outPos.z)

      let camX = 0
      let camY = 0
      let camZ = 0
      if (camMode === 'outdoor_hat_then') {
        // Clear plaza side (`-rightX`) so foreground courtyard bush never overlaps Dan Tinh or Xoc Nhac ankle jingles
        camX = outPos.x + fwdX * 4.45 - rightX * 1.65
        camZ = outPos.z + fwdZ * 4.45 - rightZ * 1.65
        camY = Math.max(outPos.y + 2.05, world.getWalkableHeight(camX, camZ) + 1.95)
      } else if (camMode === 'outdoor_front') {
        camX = outPos.x + fwdX * 4.75 + rightX * 1.85
        camZ = outPos.z + fwdZ * 4.75 + rightZ * 1.85
        camY = Math.max(outPos.y + 2.1, world.getWalkableHeight(camX, camZ) + 2.0)
      } else if (camMode === 'dao_courtyard') {
        const fSin = Math.sin(daoFestYaw)
        const fCos = Math.cos(daoFestYaw)
        camX = outPos.x + fSin * 3.85 + fCos * 3.35
        camZ = outPos.z + fCos * 3.85 - fSin * 3.35
        camY = Math.max(outPos.y + 2.05, world.getWalkableHeight(camX, camZ) + 1.95)
      } else if (camMode === 'roofed_side_left') {
        // Open side-3/4 oblique under pavilion eave so face profile, moving hands & craft station are all visible
        outLookAt.set(outPos.x + fwdX * 0.45, outPos.y + 1.12, outPos.z + fwdZ * 0.45)
        camX = outPos.x + fwdX * 1.35 + rightX * 4.35
        camZ = outPos.z + fwdZ * 1.35 + rightZ * 4.35
        camY = Math.max(outPos.y + 1.72, world.getWalkableHeight(camX, camZ) + 1.45)
      } else {
        // Open side-3/4 oblique on opposite pavilion eave (clearing signboard on `-X`)
        outLookAt.set(outPos.x + fwdX * 0.45, outPos.y + 1.12, outPos.z + fwdZ * 0.45)
        camX = outPos.x + fwdX * 1.35 - rightX * 4.25
        camZ = outPos.z + fwdZ * 1.35 - rightZ * 4.25
        camY = Math.max(outPos.y + 1.72, world.getWalkableHeight(camX, camZ) + 1.45)
      }
      outCamPos.set(camX, camY, camZ)
    }
  }

  const craftArtisans: CraftArtisanInstance[] = [
    {
      id: 'artisan_hat_then',
      role: 'tay_hat_then_singer',
      name: 'Bà Nông Thị Then',
      pronunciatio: '🎶',
      ethnicGroup: 'Tày Na Hang',
      title: 'Nghệ nhân Hát Then – Đàn Tính',
      stationLandmarkName: 'Sân Lễ Hội Cây Nêu Bản Tày',
      activity: 'Singing Hát Then & plucking the gourd-lute Đàn Tính with Chùm Xóc Nhạc jingles',
      heritageNote: 'UNESCO-inscribed Then ritual heritage of Tày people along Sông Gâm',
      acousticCueSummary: '3D Đàn Tính gourd lute + Chùm Xóc Nhạc brass jingles',
      toolsAndAttire:
        '3-string gourd Đàn Tính with crimson silk tassel, brass Chùm Xóc Nhạc ankle jingles, ceremonial chàm indigo Áo chàm & crimson sash',
      group: hatThenArtisan.group,
      getWorldFocusTarget: makeArtisanFocusSolver(hatThenArtisan.group, 'outdoor_hat_then'),
    },
    {
      id: 'artisan_ruou_men_la',
      role: 'tay_ruou_distiller',
      name: 'Ông Hoàng Văn Mèn',
      pronunciatio: '🍶',
      ethnicGroup: 'Tày Na Hang',
      title: 'Nghệ nhân Rượu Ngô Men Lá',
      stationLandmarkName: 'Lò Nấu Rượu Ngô Men Lá',
      activity:
        'Tending the wood-fired hearth & distilling mountain maize liquor over 20-herb forest yeast',
      heritageNote:
        'Traditional Na Hang highland corn liquor fermented with wild forest men lá cakes',
      acousticCueSummary: '3D wood hearth crackle + copper still simmer & liquor drip',
      toolsAndAttire:
        'Long bamboo wine ladle, 3-tier wooden chõ gỗ still, folded Khăn chàm turban & indigo Áo chàm tunic',
      group: distillerArtisan.group,
      getWorldFocusTarget: makeArtisanFocusSolver(distillerArtisan.group, 'roofed_side_left'),
    },
    {
      id: 'artisan_tho_cam',
      role: 'tay_brocade_weaver',
      name: 'Chị Ma Thị Chàm',
      pronunciatio: '🧶',
      ethnicGroup: 'Tày Na Hang',
      title: 'Nghệ nhân Dệt Thổ Cẩm',
      stationLandmarkName: 'Xưởng Dệt Vải Thổ Cẩm Tày – Dao',
      activity: 'Throwing the wooden shuttle & beating indigo geometric brocade on the timber loom',
      heritageNote: 'Hand-dyed natural chàm indigo & crimson brocade patterns of Na Hang',
      acousticCueSummary: '3D wooden loom shuttle slide & bamboo batten clack-thump',
      toolsAndAttire:
        'Carved hardwood boat shuttle (con thoi), mortised timber loom, silver Kiềng cổ torque & indigo Áo chàm',
      group: weaverArtisan.group,
      getWorldFocusTarget: makeArtisanFocusSolver(weaverArtisan.group, 'roofed_side_left'),
    },
    {
      id: 'artisan_dao_drummer',
      role: 'dao_ritual_drummer',
      name: 'Thầy Bàn Văn Lễ',
      pronunciatio: '🥁',
      ethnicGroup: 'Dao Đỏ (Red Dao)',
      title: 'Nghệ nhân Trống & Chuông Lễ Hội Dao',
      stationLandmarkName: 'Sân Chuông Trống Lễ Hội Người Dao',
      activity: 'Striking the crimson ceremonial barrel drum & bronze Chuông Dao festival bells',
      heritageNote: 'Sacred Red Dao Cap Sac & harvest festival drum-and-bell choreography',
      acousticCueSummary: '3D ceremonial leather drum thump & 3-bell bronze Chuông Dao',
      toolsAndAttire:
        'Padded wooden drum mallet, handheld bronze Chuông Dao bell, scalloped festival crown & golden-dragon ritual vestment',
      group: drummerArtisan.group,
      getWorldFocusTarget: makeArtisanFocusSolver(drummerArtisan.group, 'dao_courtyard'),
    },
    {
      id: 'artisan_shan_tea',
      role: 'shan_tea_roaster',
      name: 'Cụ Triệu Văn Tuyết',
      pronunciatio: '🍵',
      ethnicGroup: 'Tày Na Hang',
      title: 'Nghệ nhân Sao Chè Shan Tuyết Cổ Thụ',
      stationLandmarkName: 'Đồi Chè Shan Tuyết Cổ Thụ & Lò Sao',
      activity: 'Hand-roasting silver-bud Shan Tuyết mountain tea leaves in a cast-iron wok',
      heritageNote: 'Ancient high-mist Camellia sinensis trees with downy white silver-tip buds',
      acousticCueSummary: '3D cast-iron wok leaf-tossing sizzle & firewood crackle',
      toolsAndAttire:
        'Cast-iron roasting wok (chảo gang), woven bamboo Gùi back-basket of silver tea buds & palm-leaf Nón lá',
      group: teaRoasterArtisan.group,
      getWorldFocusTarget: makeArtisanFocusSolver(teaRoasterArtisan.group, 'roofed_side_right'),
    },
    {
      id: 'artisan_flute_child',
      role: 'buffalo_flute_child',
      name: 'Em Nông Văn Sáo',
      pronunciatio: '🪈',
      ethnicGroup: 'Tày Na Hang',
      title: 'Mục Đồng Thổi Sáo Trúc',
      stationLandmarkName: 'Sân Cây Nêu & Đồng Cỏ Bản Tày',
      activity: 'Playing pastoral highland melodies on a bamboo Sáo Trúc flute beside the Cây Nêu',
      heritageNote: 'Highland shepherd flute echoes across Tày stilt-house terraces at dusk',
      acousticCueSummary: '3D breathy bamboo Sáo Mục Đồng pentatonic flute phrases',
      toolsAndAttire:
        'Tassel-trimmed horizontal bamboo Sáo Trúc flute, braided pigtails & indigo Áo chàm with crimson sash',
      group: fluteChildArtisan.group,
      getWorldFocusTarget: makeArtisanFocusSolver(fluteChildArtisan.group, 'outdoor_front'),
    },
    {
      id: 'artisan_blacksmith',
      role: 'tay_dao_blacksmith',
      name: 'Ông Bàn Văn Rèn',
      pronunciatio: '⚒️',
      ethnicGroup: 'Dao Đỏ (Red Dao)',
      title: 'Nghệ nhân Lò Rèn Búa Nước & Cưa Khung',
      stationLandmarkName: 'Xưởng Cưa Nước & Lò Rèn Búa Máy Tày – Dao',
      activity:
        'Forging highland dao quắm blades on the anvil beneath the water-driven cam trip-hammer & bellows',
      heritageNote:
        'Waterwheel-coupled highland timber frame-sawing & blacksmithing of ironwood tools',
      acousticCueSummary:
        '3D cam-drop forged anvil strikes, pumping leather bellows & overshot millwheel gears',
      toolsAndAttire:
        'Forged soot-charcoal anvil tongs gripping glowing steel, hand hammer, leather smithy apron & Khăn chàm',
      group: blacksmithArtisan.group,
      getWorldFocusTarget: (outPos, outLookAt, outCamPos) => {
        blacksmithArtisan.group.updateWorldMatrix(true, false)
        outPos.setFromMatrixPosition(blacksmithArtisan.group.matrixWorld)
        watermillForgeBuild.getFocusPose('forge_anvil_closeup', outLookAt, outCamPos)
        // Raise look-at & camera Y so the Blacksmith's head, face & Khăn chàm stay cleanly framed above the anvil
        outLookAt.y = Math.max(outLookAt.y + 0.42, outPos.y + 1.38)
        outCamPos.y = Math.max(outCamPos.y + 0.34, outPos.y + 1.92)
      },
    },
  ]

  const groundingCollarsGroup = buildGhibliTerrainGroundingSystem({
    world,
    riprapMat: connRiprapMat,
    weirCenter,
    chuteEnd,
    nwDamCrestEnd: world.damCrestPolyline[0],
    kneePt,
    seCrestEnd,
    seEmbankmentLengthM,
    bridgeWest: { x: westSample.x, z: westSample.z },
    bridgeEast: { x: eastSample.x, z: eastSample.z },
    bridgeWestSocket: { x: westSockVec.x, y: westSockVec.y, z: westSockVec.z },
    bridgeEastSocket: { x: eastSockVec.x, y: eastSockVec.y, z: eastSockVec.z },
    bridgeDeckY,
    bridgeYaw,
    cafePose: { x: cafePlaceX, y: cafeY, z: cafePlaceZ, yaw: cafeYaw },
    campPose: { x: campPlaceX, y: campY, z: campPlaceZ, yaw: campYaw },
    subPose: { x: subLm.x, y: subGroundY, z: subLm.z, yaw: subYaw },
    pylonPoses,
    homesteadPoses,
    craftPoses,
    overlookPose: { x: seViewX, y: seViewY, z: seViewZ, yaw: seViewLm.yawRad },
    fishingPose: { x: fishPlaceX, y: fishY, z: fishPlaceZ, yaw: fishYaw },
    collidersOut: placedColliders,
    decksOut: walkableDecks,
    sharedUniforms,
    isNearField: isNearAgriculturalField,
    exclusionZones: artisanAndWeirExclusionZones,
  })
  root.add(groundingCollarsGroup)
  // Split terrain grounding collars into 220m XZ spatial cells so close-up frustum culling skips distant boulders
  groundingCollarsGroup.updateWorldMatrix(true, true)
  {
    const cellBuckets = new Map<string, THREE.Object3D[]>()
    const _cellBox = new THREE.Box3()
    const _cellCenter = new THREE.Vector3()
    for (let i = 0; i < groundingCollarsGroup.children.length; i++) {
      const ch = groundingCollarsGroup.children[i]
      _cellBox.setFromObject(ch)
      _cellBox.getCenter(_cellCenter)
      const cx = Math.floor(_cellCenter.x / 220)
      const cz = Math.floor(_cellCenter.z / 220)
      const key = `${cx}_${cz}`
      let list = cellBuckets.get(key)
      if (!list) {
        list = []
        cellBuckets.set(key, list)
      }
      list.push(ch)
    }
    cellBuckets.forEach((items, key) => {
      const cellGrp = new THREE.Group()
      cellGrp.name = `GhibliTerrainGroundingCollars_${key}`
      for (let i = 0; i < items.length; i++) {
        cellGrp.add(items[i])
      }
      groundingCollarsGroup.add(cellGrp)
      staticStructureGroups.push(cellGrp)
    })
  }

  // ==========================================================================
  // 7C. Solid Sub-Colliders & Elevated Walkable Deck Surfaces (All 37 Structures)
  // ==========================================================================
  {
    const structById = new Map<string, PlacedStructureRecord>()
    for (let i = 0; i < placedStructures.length; i++) {
      structById.set(placedStructures[i].id, placedStructures[i])
    }

    // 1. `gam_river_bridge`: Cambered box-girder deck + sidewalks + full-span side parapets + river piers & wingwalls
    const bridgeSt = structById.get('gam_river_bridge')
    if (bridgeSt) {
      const halfSpanL = bridgeSpanM * 0.5
      const pierX = bridgeSpanM * 0.24
      const pierHeightM = Math.max(6.8, bridgeDeckY - world.TAILRACE_WATER_Y)
      const camberCrownM = THREE.MathUtils.clamp(bridgeSpanM * 0.0052, 0.5, 1.15)
      const approachLenM = 3.6
      const halfDeckZ = 5.6
      const halfCarriagewayZ = 4.05

      walkableDecks.push(
        createLocalWalkableDeck(
          'gam_river_bridge_deck',
          'bridge_arch',
          bridgeSt.worldX,
          bridgeSt.worldY,
          bridgeSt.worldZ,
          bridgeSt.yawRad,
          0,
          0,
          0,
          halfSpanL + approachLenM,
          halfDeckZ - 0.12,
          (lxRel, lzRel) => {
            const absX = Math.abs(lxRel)
            const absZ = Math.abs(lzRel)
            const u = absX / halfSpanL
            const baseY =
              absX <= halfSpanL
                ? pierHeightM + camberCrownM * (1.0 - u * u)
                : pierHeightM
            if (absZ <= halfCarriagewayZ) {
              if (absX <= halfSpanL) return baseY
              const rampTie = THREE.MathUtils.smoothstep(absX, halfSpanL, halfSpanL + 1.8)
              return baseY + 0.055 * rampTie
            }
            return baseY + 0.215
          },
        ),
      )

      // Continuous left & right bridge New Jersey concrete parapets + tubular pedestrian guardrails
      for (const [sideZ, suffix] of [
        [-1, 'parapet_north'],
        [1, 'parapet_south'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          bridgeSt.id,
          suffix,
          bridgeSt.worldX,
          bridgeSt.worldY,
          bridgeSt.worldZ,
          bridgeSt.yawRad,
          0,
          sideZ * 5.36,
          0,
          halfSpanL + approachLenM + 1.2,
          0.32,
          pierHeightM - 1.2,
          pierHeightM + camberCrownM + 1.85,
          'railing_parapet',
        )
      }

      // Twin sub-deck river piers (`topY` strictly below bridge soffit so bridge roadway is 100% unobstructed)
      for (const [px, suffix] of [
        [-pierX, 'river_pier_west'],
        [pierX, 'river_pier_east'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          bridgeSt.id,
          suffix,
          bridgeSt.worldX,
          bridgeSt.worldY,
          bridgeSt.worldZ,
          bridgeSt.yawRad,
          px,
          0,
          0,
          1.75,
          3.95,
          -3.0,
          pierHeightM - 0.85,
          'infrastructure',
        )
      }

      // Four flared stone portal wing-walls outside the roadway shoulders
      for (const sx of [-1, 1] as const) {
        for (const sz of [-1, 1] as const) {
          pushLocalObbCollider(
            placedColliders,
            bridgeSt.id,
            `wingwall_${sx < 0 ? 'w' : 'e'}_${sz < 0 ? 'n' : 's'}`,
            bridgeSt.worldX,
            bridgeSt.worldY,
            bridgeSt.worldZ,
            bridgeSt.yawRad,
            sx * (halfSpanL + 5.2),
            sz * 7.45,
            -sx * sz * 0.42,
            4.6,
            0.65,
            -4.0,
            pierHeightM + 1.35,
            'infrastructure',
          )
        }
      }
    }

    // 2. `cfrd_dam_nw_headworks`, Gravity Knee Connector & `cfrd_dam_spillway`
    const nwDamSt = structById.get('cfrd_dam_nw_headworks')
    if (nwDamSt) {
      const crestX0 = nwOffsets.nwWingX0
      const crestX1 = nwOffsets.intakeX1
      const crestMidX = 0.5 * (crestX0 + crestX1)
      const crestHalfX = 0.5 * (crestX1 - crestX0)

      walkableDecks.push(
        createLocalWalkableDeck(
          'cfrd_dam_nw_crest_deck',
          'flat_plinth',
          nwDamSt.worldX,
          nwDamSt.worldY,
          nwDamSt.worldZ,
          nwDamSt.yawRad,
          crestMidX,
          0.1,
          0,
          crestHalfX,
          5.9,
          (_lxRel, lzRel) => {
            const lz = 0.1 + lzRel
            return lz <= 4.6 ? crestHeightM + 0.15 : crestHeightM + 0.26
          },
        ),
      )

      // Upstream concrete wave-deflector parapet & downstream galvanized crest guardrail
      pushLocalObbCollider(
        placedColliders,
        nwDamSt.id,
        'upstream_wave_parapet',
        nwDamSt.worldX,
        nwDamSt.worldY,
        nwDamSt.worldZ,
        nwDamSt.yawRad,
        crestMidX,
        -6.05,
        0,
        crestHalfX,
        0.52,
        crestHeightM - 1.5,
        crestHeightM + 1.65,
        'railing_parapet',
      )
      pushLocalObbCollider(
        placedColliders,
        nwDamSt.id,
        'downstream_crest_guardrail',
        nwDamSt.worldX,
        nwDamSt.worldY,
        nwDamSt.worldZ,
        nwDamSt.yawRad,
        crestMidX,
        7.65,
        0,
        crestHalfX,
        0.35,
        crestHeightM - 1.5,
        crestHeightM + 1.45,
        'railing_parapet',
      )

      // Sub-crest spillway weir piers & chute training walls (`topY` capped below crest roadway)
      for (let k = -2; k <= 2; k++) {
        pushLocalObbCollider(
          placedColliders,
          nwDamSt.id,
          `spillway_pier_${k + 3}`,
          nwDamSt.worldX,
          nwDamSt.worldY,
          nwDamSt.worldZ,
          nwDamSt.yawRad,
          nwOffsets.chuteCenterX + k * 18.6,
          8.0,
          0,
          2.2,
          18.0,
          -4.0,
          crestHeightM - 0.85,
          'infrastructure',
        )
      }
      for (const [sideX, suffix] of [
        [-37.2, 'chute_wall_west'],
        [37.2, 'chute_wall_east'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          nwDamSt.id,
          suffix,
          nwDamSt.worldX,
          nwDamSt.worldY,
          nwDamSt.worldZ,
          nwDamSt.yawRad,
          nwOffsets.chuteCenterX + sideX,
          58.0,
          0,
          2.5,
          38.0,
          -4.0,
          crestHeightM - 6.0,
          'infrastructure',
        )
      }

      // Gantry crane bogie sills tucked along the upstream parapet curb (clear of the 2-lane crest road)
      const intakeMidX = nwOffsets.intakeX1 - 39.0
      for (const [gx, hw, suffix] of [
        [nwOffsets.chuteCenterX + 9.0 - 6.6, 1.25, 'main_gantry_bogie_w'],
        [nwOffsets.chuteCenterX + 9.0 + 6.6, 1.25, 'main_gantry_bogie_e'],
        [intakeMidX - 5.2, 1.15, 'intake_gantry_bogie_w'],
        [intakeMidX + 5.2, 1.15, 'intake_gantry_bogie_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          nwDamSt.id,
          suffix,
          nwDamSt.worldX,
          nwDamSt.worldY,
          nwDamSt.worldZ,
          nwDamSt.yawRad,
          gx,
          -4.85,
          0,
          hw,
          0.58,
          crestHeightM,
          crestHeightM + 12.0,
          'infrastructure',
        )
      }

      // Gravity Intake-to-Knee Connector Monolith segments (`damCrestPolyline[5..7]`)
      for (let c = 0; c < connectorPts.length - 1; c++) {
        const [ax, az] = connectorPts[c]
        const [bx, bz] = connectorPts[c + 1]
        const segLen = Math.hypot(bx - ax, bz - az)
        if (segLen < 1.0) continue
        const segYaw = yawFromLocalPlusX((bx - ax) / segLen, (bz - az) / segLen)
        const midX = 0.5 * (ax + bx)
        const midZ = 0.5 * (az + bz)
        const halfLen = segLen * 0.5 + 3.2

        walkableDecks.push(
          createLocalWalkableDeck(
            `cfrd_dam_knee_connector_deck_${c}`,
            'flat_plinth',
            midX,
            world.TAILRACE_WATER_Y,
            midZ,
            segYaw,
            0,
            0,
            0,
            halfLen,
            5.65,
            () => crestHeightM + 0.39,
          ),
        )
        pushLocalObbCollider(
          placedColliders,
          nwDamSt.id,
          `knee_up_parapet_${c}`,
          midX,
          world.TAILRACE_WATER_Y,
          midZ,
          segYaw,
          0,
          -5.85,
          0,
          halfLen,
          0.42,
          crestHeightM - 1.5,
          crestHeightM + 1.65,
          'railing_parapet',
        )
        if (c !== 1) {
          pushLocalObbCollider(
            placedColliders,
            nwDamSt.id,
            `knee_down_guardrail_${c}`,
            midX,
            world.TAILRACE_WATER_Y,
            midZ,
            segYaw,
            0,
            6.85,
            0,
            Math.max(2.0, halfLen - 3.2),
            0.32,
            crestHeightM - 1.5,
            crestHeightM + 1.45,
            'railing_parapet',
          )
        }
      }
    }

    const seDamSt = structById.get('cfrd_dam_spillway')
    if (seDamSt) {
      const embX0 = seOffsets.embankmentX0
      const belvX0 = seOffsets.embankmentX1
      const belvX1 = seOffsets.belvedereX1
      const crestMidX = 0.5 * (embX0 + belvX1)
      const crestHalfX = 0.5 * (belvX1 - embX0)
      const belvMidX = 0.5 * (belvX0 + belvX1)
      const belvHalfX = 0.5 * (belvX1 - belvX0)

      walkableDecks.push(
        createLocalWalkableDeck(
          'cfrd_dam_se_crest_deck',
          'flat_plinth',
          seDamSt.worldX,
          seDamSt.worldY,
          seDamSt.worldZ,
          seDamSt.yawRad,
          crestMidX,
          0.1,
          0,
          crestHalfX,
          5.9,
          (_lxRel, lzRel) => {
            const lz = 0.1 + lzRel
            return lz <= 4.6 ? seCrestHeightM + 0.15 : seCrestHeightM + 0.26
          },
        ),
        createLocalWalkableDeck(
          'cfrd_dam_se_belvedere_plaza',
          'flat_plinth',
          seDamSt.worldX,
          seDamSt.worldY,
          seDamSt.worldZ,
          seDamSt.yawRad,
          belvMidX,
          14.4,
          0,
          belvHalfX,
          9.4,
          () => seCrestHeightM + 0.35,
        ),
      )

      // Upstream wave-deflector parapet & downstream crest guardrail (recessed 9m at SE abutment so QL279 turns onto crest cleanly!)
      const seParapetEndX = belvX1 - 9.5
      pushLocalObbCollider(
        placedColliders,
        seDamSt.id,
        'upstream_wave_parapet',
        seDamSt.worldX,
        seDamSt.worldY,
        seDamSt.worldZ,
        seDamSt.yawRad,
        0.5 * (embX0 + seParapetEndX),
        -6.05,
        0,
        0.5 * (seParapetEndX - embX0),
        0.52,
        seCrestHeightM - 1.5,
        seCrestHeightM + 1.65,
        'railing_parapet',
      )
      pushLocalObbCollider(
        placedColliders,
        seDamSt.id,
        'downstream_crest_guardrail',
        seDamSt.worldX,
        seDamSt.worldY,
        seDamSt.worldZ,
        seDamSt.yawRad,
        0.5 * (embX0 + belvX0),
        5.65,
        0,
        0.5 * (belvX0 - embX0),
        0.32,
        seCrestHeightM - 1.5,
        seCrestHeightM + 1.45,
        'railing_parapet',
      )

      // Sub-crest CFRD rockfill dam prism (`topY` strictly below crest road so valley walk-ins block cleanly)
      pushLocalObbCollider(
        placedColliders,
        seDamSt.id,
        'cfrd_rockfill_embankment_wall',
        seDamSt.worldX,
        seDamSt.worldY,
        seDamSt.worldZ,
        seDamSt.yawRad,
        crestMidX,
        24.0,
        0,
        crestHalfX - 6.0,
        19.5,
        -6.0,
        seCrestHeightM - 1.4,
        'infrastructure',
      )

      // Crest monitoring kiosk
      pushLocalObbCollider(
        placedColliders,
        seDamSt.id,
        'crest_monitoring_kiosk',
        seDamSt.worldX,
        seDamSt.worldY,
        seDamSt.worldZ,
        seDamSt.yawRad,
        embX0 + 14.0,
        5.1,
        0,
        2.15,
        1.35,
        seCrestHeightM,
        seCrestHeightM + 3.85,
        'building_wall',
      )

      // SE Belvedere carved stone balustrades & EVN landmark monument stele (east balustrade starts at z=+12.5 to keep QL279 portal clear)
      pushLocalObbCollider(
        placedColliders,
        seDamSt.id,
        'se_belvedere_balustrade_front',
        seDamSt.worldX,
        seDamSt.worldY,
        seDamSt.worldZ,
        seDamSt.yawRad,
        belvMidX,
        23.55,
        0,
        belvHalfX,
        0.35,
        seCrestHeightM - 1.0,
        seCrestHeightM + 1.65,
        'railing_parapet',
      )
      pushLocalObbCollider(
        placedColliders,
        seDamSt.id,
        'se_belvedere_balustrade_west',
        seDamSt.worldX,
        seDamSt.worldY,
        seDamSt.worldZ,
        seDamSt.yawRad,
        belvX0 + 0.25,
        14.5,
        0,
        0.35,
        9.1,
        seCrestHeightM - 1.0,
        seCrestHeightM + 1.65,
        'railing_parapet',
      )
      pushLocalObbCollider(
        placedColliders,
        seDamSt.id,
        'se_belvedere_balustrade_east',
        seDamSt.worldX,
        seDamSt.worldY,
        seDamSt.worldZ,
        seDamSt.yawRad,
        belvX1 - 0.25,
        18.2,
        0,
        0.35,
        5.4,
        seCrestHeightM - 1.0,
        seCrestHeightM + 1.65,
        'railing_parapet',
      )
      pushLocalCircleCollider(
        placedColliders,
        seDamSt.id,
        'evn_landmark_stele',
        seDamSt.worldX,
        seDamSt.worldY,
        seDamSt.worldZ,
        seDamSt.yawRad,
        belvMidX,
        15.8,
        3.65,
        seCrestHeightM,
        seCrestHeightM + 6.5,
        'infrastructure',
      )
    }

    // 3. `powerhouse_342mw`, `substation_220kv` & `hv_lattice_pylon_1..3`
    const phSt = structById.get('powerhouse_342mw')
    if (phSt) {
      // Solid 3-unit turbine machine hall + erection bay + administration wing (`lx = -44.1..+44.65, lz = -8.6..+13.1`)
      pushLocalObbCollider(
        placedColliders,
        phSt.id,
        'machine_hall_main',
        phSt.worldX,
        phSt.worldY,
        phSt.worldZ,
        phSt.yawRad,
        0.25,
        2.25,
        0,
        44.4,
        10.85,
        -4.0,
        23.5,
        'building_wall',
      )
      pushLocalObbCollider(
        placedColliders,
        phSt.id,
        'entry_guardhouse',
        phSt.worldX,
        phSt.worldY,
        phSt.worldZ,
        phSt.yawRad,
        27.8,
        14.8,
        0,
        2.3,
        1.8,
        -0.5,
        4.2,
        'building_wall',
      )
      // Upstream step-up transformer yard & 3-tier penstock retaining headwall (`topY` below 96.6m dam crest road; clear of SE access road!)
      pushLocalObbCollider(
        placedColliders,
        phSt.id,
        'transformer_yard_and_headwall',
        phSt.worldX,
        phSt.worldY,
        phSt.worldZ,
        phSt.yawRad,
        -16.0,
        -32.0,
        0,
        24.0,
        13.5,
        -4.0,
        45.5,
        'infrastructure',
      )
      // Walkable SE forecourt apron & downstream draft-tube tailrace inspection deck + river-edge safety railings
      walkableDecks.push(
        createLocalWalkableDeck(
          'powerhouse_forecourt_plinth',
          'flat_plinth',
          phSt.worldX,
          phSt.worldY,
          phSt.worldZ,
          phSt.yawRad,
          36.5,
          6.5,
          0,
          11.5,
          12.5,
          () => 0.18,
        ),
        createLocalWalkableDeck(
          'powerhouse_tailrace_deck',
          'flat_plinth',
          phSt.worldX,
          phSt.worldY,
          phSt.worldZ,
          phSt.yawRad,
          -9.0,
          17.9,
          0,
          36.0,
          4.75,
          () => 0.5,
        ),
      )
      pushLocalObbCollider(
        placedColliders,
        phSt.id,
        'tailrace_deck_front_railing',
        phSt.worldX,
        phSt.worldY,
        phSt.worldZ,
        phSt.yawRad,
        -9.2,
        22.65,
        0,
        36.0,
        0.26,
        -2.0,
        1.85,
        'railing_parapet',
      )
      pushLocalObbCollider(
        placedColliders,
        phSt.id,
        'tailrace_deck_nw_railing',
        phSt.worldX,
        phSt.worldY,
        phSt.worldZ,
        phSt.yawRad,
        -45.2,
        17.9,
        0,
        0.26,
        4.85,
        -2.0,
        1.85,
        'railing_parapet',
      )
      for (const [gz, suffix] of [
        [15.2, 'tailrace_gantry_sill_in'],
        [21.3, 'tailrace_gantry_sill_out'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          phSt.id,
          suffix,
          phSt.worldX,
          phSt.worldY,
          phSt.worldZ,
          phSt.yawRad,
          -5.66,
          gz,
          0,
          5.1,
          0.42,
          0.0,
          12.5,
          'infrastructure',
        )
      }
      // Flank limestone revetment boulders from `buildPowerhouseCivilGroundingGroup`
      for (let bi = 0; bi < 12; bi++) {
        const isRight = bi < 7
        const t = isRight ? bi / 6 : (bi - 7) / 4
        const bx = isRight ? 44.5 + t * 19.5 : -45.5 - t * 11.5
        const bz = isRight ? 13.8 - t * 6.5 : 15.2 - t * 5.0
        const by = -6.8 + hashGrounding(83, bi) * 1.6
        pushLocalCircleCollider(
          placedColliders,
          phSt.id,
          `flank_boulder_${bi + 1}`,
          phSt.worldX,
          phSt.worldY,
          phSt.worldZ,
          phSt.yawRad,
          bx,
          bz,
          1.75,
          by - 1.8,
          by + 2.2,
          'boulder',
        )
      }
    }

    const subSt = structById.get('substation_220kv')
    if (subSt) {
      pushLocalObbCollider(
        placedColliders,
        subSt.id,
        'fenced_switchgear_yard',
        subSt.worldX,
        subSt.worldY,
        subSt.worldZ,
        subSt.yawRad,
        0,
        0,
        0,
        42.0,
        29.0,
        -4.5,
        18.5,
        'infrastructure',
      )
    }

    for (let i = 1; i <= 3; i++) {
      const pySt = structById.get(`hv_lattice_pylon_${i}`)
      if (pySt) {
        pushLocalObbCollider(
          placedColliders,
          pySt.id,
          'lattice_tower_base',
          pySt.worldX,
          pySt.worldY,
          pySt.worldZ,
          pySt.yawRad,
          0,
          0,
          0,
          4.15,
          4.15,
          -3.5,
          28.5,
          'infrastructure',
        )
      }
    }

    // 4. Seven `tay_homestead_*` Stilt Houses (solid house core + staircase, open front courtyard!)
    for (const hs of homesteadSpecs) {
      const hsSt = structById.get(hs.id)
      if (!hsSt) continue
      const isLodge = hs.variant === 'homestay_lodge'
      const bodyW = isLodge ? 11.8 : 8.55
      const bodyD = isLodge ? 6.6 : 5.8
      const verandaFrontZ = bodyD * 0.5 + 1.85

      pushLocalObbCollider(
        placedColliders,
        hsSt.id,
        'stilt_house_core',
        hsSt.worldX,
        hsSt.worldY,
        hsSt.worldZ,
        hsSt.yawRad,
        0,
        0.925,
        0,
        bodyW * 0.5 + 0.2,
        (bodyD + 1.85) * 0.5 + 0.12,
        -2.5,
        7.8,
        'building_wall',
      )
      pushLocalObbCollider(
        placedColliders,
        hsSt.id,
        'exterior_timber_stairs',
        hsSt.worldX,
        hsSt.worldY,
        hsSt.worldZ,
        hsSt.yawRad,
        bodyW * 0.5 + 0.65,
        verandaFrontZ + 0.85,
        0,
        0.62,
        1.28,
        -1.2,
        3.6,
        'building_wall',
      )
      // Side courtyard drying rack & rainwater chum jar (keeping central `+Z` courtyard open!)
      pushLocalObbCollider(
        placedColliders,
        hsSt.id,
        'courtyard_drying_rack',
        hsSt.worldX,
        hsSt.worldY,
        hsSt.worldZ,
        hsSt.yawRad,
        6.8,
        2.4,
        0.25,
        1.2,
        0.22,
        -0.8,
        2.2,
        'craft_station',
      )
      pushLocalCircleCollider(
        placedColliders,
        hsSt.id,
        'courtyard_rainwater_jar',
        hsSt.worldX,
        hsSt.worldY,
        hsSt.worldZ,
        hsSt.yawRad,
        4.4,
        4.8,
        0.46,
        -0.5,
        1.15,
        'craft_station',
      )
    }

    // 5. `la_ca_quan_cafe` & `na_hang_camping`
    const cafeSt = structById.get('la_ca_quan_cafe')
    if (cafeSt) {
      // Walkable riverside patio + upper garden timber terrace + smooth onshore entry steps (`lz = -9.6..+5.55`)
      walkableDecks.push(
        createLocalWalkableDeck(
          'la_ca_quan_patio_plinth',
          'flat_plinth',
          cafeSt.worldX,
          cafeSt.worldY,
          cafeSt.worldZ,
          cafeSt.yawRad,
          0,
          -2.025,
          0,
          6.8,
          7.575,
          (_lxRel, lzRel) => {
            const lz = -2.025 + lzRel
            if (lz >= 2.3) return 0.96
            if (lz >= 2.15) return THREE.MathUtils.lerp(1.1, 0.96, (lz - 2.15) / 0.15)
            if (lz >= -7.35) return 1.1
            const u = THREE.MathUtils.clamp((lz + 9.6) / 2.25, 0, 1)
            return 0.04 + 1.06 * u * u * (3.0 - 2.0 * u)
          },
        ),
      )

      // Indoor espresso/tea counter & rear bamboo backdrop wall (`lx = -4.2..+2.8`, leaving `+3.6` entry stair lane open!)
      pushLocalObbCollider(
        placedColliders,
        cafeSt.id,
        'indoor_counter_and_backwall',
        cafeSt.worldX,
        cafeSt.worldY,
        cafeSt.worldZ,
        cafeSt.yawRad,
        -0.7,
        -4.15,
        0,
        3.55,
        1.25,
        -1.0,
        4.9,
        'building_wall',
      )
      // Cantilevered riverfront & side timber railings (`z = +5.5`, `x = ±6.72`)
      pushLocalObbCollider(
        placedColliders,
        cafeSt.id,
        'riverfront_railing',
        cafeSt.worldX,
        cafeSt.worldY,
        cafeSt.worldZ,
        cafeSt.yawRad,
        0,
        5.5,
        0,
        6.8,
        0.15,
        0.0,
        2.1,
        'railing_parapet',
      )
      for (const [sx, suffix] of [
        [-6.72, 'patio_railing_west'],
        [6.72, 'patio_railing_east'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          cafeSt.id,
          suffix,
          cafeSt.worldX,
          cafeSt.worldY,
          cafeSt.worldZ,
          cafeSt.yawRad,
          sx,
          0.9,
          0,
          0.15,
          4.65,
          0.0,
          2.1,
          'railing_parapet',
        )
      }
      // Four outdoor parasol café tables, rattan lounge nook & evening brazier
      const cafeTables: ReadonlyArray<readonly [number, number]> = [
        [-4.3, 3.1],
        [-1.4, 3.5],
        [1.6, 3.5],
        [4.5, 3.0],
      ]
      cafeTables.forEach(([tx, tz], idx) => {
        pushLocalCircleCollider(
          placedColliders,
          cafeSt.id,
          `parasol_table_${idx + 1}`,
          cafeSt.worldX,
          cafeSt.worldY,
          cafeSt.worldZ,
          cafeSt.yawRad,
          tx,
          tz,
          0.66,
          0.4,
          3.1,
          'craft_station',
        )
      })
      pushLocalCircleCollider(
        placedColliders,
        cafeSt.id,
        'rattan_lounge_nook',
        cafeSt.worldX,
        cafeSt.worldY,
        cafeSt.worldZ,
        cafeSt.yawRad,
        -5.1,
        -2.4,
        1.05,
        0.4,
        3.2,
        'craft_station',
      )
      pushLocalCircleCollider(
        placedColliders,
        cafeSt.id,
        'evening_brazier',
        cafeSt.worldX,
        cafeSt.worldY,
        cafeSt.worldZ,
        cafeSt.yawRad,
        5.1,
        1.3,
        0.45,
        0.4,
        1.9,
        'craft_station',
      )
    }

    const campSt = structById.get('na_hang_camping')
    if (campSt) {
      // Three A-frame glamping canvas tents on raised timber platforms
      const tentSpecs: ReadonlyArray<readonly [number, number, number]> = [
        [-5.4, -2.6, 0.28],
        [5.2, -2.2, -0.32],
        [-0.4, -5.2, 0.05],
      ]
      tentSpecs.forEach(([tx, tz, tyaw], idx) => {
        pushLocalObbCollider(
          placedColliders,
          campSt.id,
          `glamping_tent_${idx + 1}`,
          campSt.worldX,
          campSt.worldY,
          campSt.worldZ,
          campSt.yawRad,
          tx,
          tz,
          tyaw,
          2.25,
          2.35,
          -1.8,
          3.6,
          'building_wall',
        )
      })
      // Central river-stone campfire ring & 3 curved driftwood log benches
      pushLocalCircleCollider(
        placedColliders,
        campSt.id,
        'campfire_stone_ring',
        campSt.worldX,
        campSt.worldY,
        campSt.worldZ,
        campSt.yawRad,
        0,
        1.35,
        1.02,
        -0.8,
        1.45,
        'craft_station',
      )
      for (let b = 0; b < 3; b++) {
        const ang = -0.15 * Math.PI + b * 0.65 * Math.PI
        pushLocalObbCollider(
          placedColliders,
          campSt.id,
          `driftwood_bench_${b + 1}`,
          campSt.worldX,
          campSt.worldY,
          campSt.worldZ,
          campSt.yawRad,
          Math.cos(ang) * 2.35,
          1.35 + Math.sin(ang) * 2.35,
          -ang + Math.PI * 0.5,
          0.95,
          0.24,
          -0.8,
          0.95,
          'craft_station',
        )
      }
      for (const [gx, suffix] of [
        [-1.85, 'pergola_gate_post_w'],
        [1.85, 'pergola_gate_post_e'],
      ] as const) {
        pushLocalCircleCollider(
          placedColliders,
          campSt.id,
          suffix,
          campSt.worldX,
          campSt.worldY,
          campSt.worldZ,
          campSt.yawRad,
          gx,
          -7.2,
          0.24,
          -1.0,
          3.6,
          'infrastructure',
        )
      }
    }

    // 6. Craft Compounds: `tay_watermill_forge`, `ruou_men_la_distillery_hero`, `tho_cam_brocade_workshop`,
    //    `dao_festival_bell_drum`, `shan_tuyet_ancient_tea_grove`, `cay_neu_*`, `men_la_jars_*`, `forest_bees_*`, `tay_waterwheel_*`
    const millSt = structById.get('tay_watermill_forge')
    if (millSt) {
      // Open forge & terrace plinth (`+0.268m` cobble floor / `+0.24m` plinth stepping smoothly to ground at `z = +3.65m`)
      walkableDecks.push(
        createLocalWalkableDeck(
          'tay_watermill_forge_plinth',
          'flat_plinth',
          millSt.worldX,
          millSt.worldY,
          millSt.worldZ,
          millSt.yawRad,
          1.525,
          0.2,
          0,
          4.125,
          3.45,
          (_lxRel, lzRel) => {
            const lz = 0.2 + lzRel
            if (lz <= 2.54) return 0.268
            if (lz <= 2.85) return THREE.MathUtils.lerp(0.268, 0.24, (lz - 2.54) / 0.31)
            return THREE.MathUtils.lerp(0.24, 0.04, THREE.MathUtils.clamp((lz - 2.85) / 0.8, 0, 1))
          },
        ),
        // Arched stone-and-timber tailrace footbridge at local `(x = -3.55, z = +2.65)`
        createLocalWalkableDeck(
          'tay_watermill_tailrace_footbridge',
          'footbridge_arch',
          millSt.worldX,
          millSt.worldY,
          millSt.worldZ,
          millSt.yawRad,
          -3.55,
          2.65,
          0,
          1.5,
          0.72,
          (lxRel) => {
            const lx = -3.55 + lxRel
            if (lx >= -4.55 && lx <= -2.55) {
              const u = (lx + 4.55) * 0.5
              return 0.657 + Math.sin(u * Math.PI) * 0.34
            }
            if (lx > -2.55) {
              return THREE.MathUtils.lerp(0.657, 0.268, THREE.MathUtils.clamp((lx + 2.55) / 0.5, 0, 1))
            }
            return THREE.MathUtils.lerp(0.657, 0.32, THREE.MathUtils.clamp((-4.55 - lx) / 0.5, 0, 1))
          },
        ),
      )

      // Closed sawmill bay (`lx = -2.48..+1.52, lz = -3.16..+2.32`, recessed slightly at SW corner for >1.05m footbridge clearance!)
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'sawmill_closed_bay',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        -0.48,
        -0.42,
        0,
        2.0,
        2.74,
        -1.2,
        5.8,
        'building_wall',
      )
      // Overshot waterwheel pit, gorge headbox & wooden flume trestles (`lx = -5.65..-2.63, lz = -4.45..+1.85`)
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'waterwheel_pit_and_flume_trestles',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        -4.14,
        -1.3,
        0,
        1.51,
        3.15,
        -1.5,
        5.5,
        'infrastructure',
      )
      // South tailrace stream channel below footbridge (`lz = +3.42..+4.22`)
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'tailrace_stream_south',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        -3.55,
        3.82,
        0,
        1.0,
        0.4,
        -1.0,
        1.25,
        'infrastructure',
      )
      // Arched footbridge bamboo handrails (`lz = +1.96` and `lz = +3.35`, clear interior width `1.27m`)
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'footbridge_handrail_north',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        -3.59,
        1.96,
        0,
        0.91,
        0.06,
        0.3,
        1.85,
        'railing_parapet',
      )
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'footbridge_handrail_south',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        -3.625,
        3.35,
        0,
        0.875,
        0.06,
        0.3,
        1.85,
        'railing_parapet',
      )
      // Rear forge wall (`lz = -3.10`) + bellows/cam-shaft + stone coal hearth + anvil stump + workbench/quench barrel
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'forge_rear_wall',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        3.52,
        -3.1,
        0,
        2.0,
        0.15,
        -0.5,
        4.1,
        'building_wall',
      )
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'double_leather_bellows',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        2.55,
        -1.15,
        0,
        0.98,
        0.54,
        0.0,
        2.6,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'stone_coal_hearth_chimney',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        3.55,
        -1.65,
        0,
        1.05,
        0.68,
        0.0,
        6.35,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'anvil_stump_and_helve_hammer',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        3.55,
        0.02,
        0,
        0.36,
        0.62,
        0.0,
        2.05,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        millSt.id,
        'quench_barrel_and_workbench',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        4.84,
        0.48,
        0,
        0.5,
        1.08,
        0.0,
        1.45,
        'craft_station',
      )
      pushLocalCircleCollider(
        placedColliders,
        millSt.id,
        'gorge_boulder_nw',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        -5.18,
        -2.55,
        0.58,
        -0.6,
        1.35,
        'boulder',
      )
      pushLocalCircleCollider(
        placedColliders,
        millSt.id,
        'gorge_boulder_sw',
        millSt.worldX,
        millSt.worldY,
        millSt.worldZ,
        millSt.yawRad,
        -5.25,
        0.95,
        0.52,
        -0.6,
        1.3,
        'boulder',
      )
    }

    const distSt = structById.get('ruou_men_la_distillery_hero')
    if (distSt) {
      walkableDecks.push(
        createLocalWalkableDeck(
          'ruou_men_la_distillery_plinth',
          'flat_plinth',
          distSt.worldX,
          distSt.worldY,
          distSt.worldZ,
          distSt.yawRad,
          0,
          0.425,
          0,
          6.75,
          5.725,
          (_lxRel, lzRel) => {
            const lz = 0.425 + lzRel
            return lz <= 5.15
              ? 0.26
              : THREE.MathUtils.lerp(0.26, 0.03, THREE.MathUtils.clamp((lz - 5.15) / 1.0, 0, 1))
          },
        ),
      )
      pushLocalObbCollider(
        placedColliders,
        distSt.id,
        'brick_furnace_and_cho_go_stills',
        distSt.worldX,
        distSt.worldY,
        distSt.worldZ,
        distSt.yawRad,
        -2.45,
        -1.35,
        0,
        2.45,
        1.08,
        -0.5,
        2.85,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        distSt.id,
        'chum_sanh_jar_cellar',
        distSt.worldX,
        distSt.worldY,
        distSt.worldZ,
        distSt.yawRad,
        2.6,
        -2.42,
        0,
        2.22,
        0.82,
        -0.5,
        1.55,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        distSt.id,
        'men_la_yeast_bamboo_rack',
        distSt.worldX,
        distSt.worldY,
        distSt.worldZ,
        distSt.yawRad,
        3.45,
        0.95,
        0,
        1.28,
        0.52,
        -0.5,
        2.25,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        distSt.id,
        'herb_mortar_and_maize_baskets',
        distSt.worldX,
        distSt.worldY,
        distSt.worldZ,
        distSt.yawRad,
        0.45,
        2.4,
        0,
        1.05,
        0.52,
        -0.5,
        1.15,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        distSt.id,
        'tasting_table',
        distSt.worldX,
        distSt.worldY,
        distSt.worldZ,
        distSt.yawRad,
        3.25,
        3.25,
        0,
        0.82,
        0.78,
        -0.5,
        1.25,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        distSt.id,
        'rear_bamboo_screen_wall',
        distSt.worldX,
        distSt.worldY,
        distSt.worldZ,
        distSt.yawRad,
        0,
        -3.9,
        0,
        5.65,
        0.16,
        -0.8,
        3.8,
        'building_wall',
      )
      pushLocalObbCollider(
        placedColliders,
        distSt.id,
        'west_bamboo_screen_wall',
        distSt.worldX,
        distSt.worldY,
        distSt.worldZ,
        distSt.yawRad,
        -5.6,
        0,
        0,
        0.16,
        3.95,
        -0.8,
        3.8,
        'building_wall',
      )
    }

    const thoCamSt = structById.get('tho_cam_brocade_workshop')
    if (thoCamSt) {
      walkableDecks.push(
        createLocalWalkableDeck(
          'tho_cam_brocade_plinth',
          'flat_plinth',
          thoCamSt.worldX,
          thoCamSt.worldY,
          thoCamSt.worldZ,
          thoCamSt.yawRad,
          0,
          0.15,
          0,
          3.4,
          2.75,
          (_lxRel, lzRel) => {
            const lz = 0.15 + lzRel
            return lz <= 2.45
              ? 0.195
              : THREE.MathUtils.lerp(0.195, 0.03, THREE.MathUtils.clamp((lz - 2.45) / 0.45, 0, 1))
          },
        ),
      )
      pushLocalObbCollider(
        placedColliders,
        thoCamSt.id,
        'wooden_brocade_loom',
        thoCamSt.worldX,
        thoCamSt.worldY,
        thoCamSt.worldZ,
        thoCamSt.yawRad,
        -1.55,
        -0.68,
        0,
        0.66,
        0.74,
        -0.5,
        2.15,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        thoCamSt.id,
        'indigo_dye_vats',
        thoCamSt.worldX,
        thoCamSt.worldY,
        thoCamSt.worldZ,
        thoCamSt.yawRad,
        -2.32,
        1.52,
        0.33,
        0.66,
        0.34,
        -0.5,
        1.25,
        'craft_station',
      )
      for (const [idx, [rx, rz, ryaw]] of [
        [1.05, 0.95, -0.14],
        [1.62, -0.15, -0.1],
        [2.15, -1.25, -0.06],
      ].entries()) {
        pushLocalObbCollider(
          placedColliders,
          thoCamSt.id,
          `brocade_drying_rack_${idx + 1}`,
          thoCamSt.worldX,
          thoCamSt.worldY,
          thoCamSt.worldZ,
          thoCamSt.yawRad,
          rx,
          rz,
          ryaw,
          1.02,
          0.16,
          -0.5,
          3.2,
          'craft_station',
        )
      }
    }

    const daoFestSt = structById.get('dao_festival_bell_drum')
    if (daoFestSt) {
      walkableDecks.push(
        createLocalWalkableDeck(
          'dao_festival_courtyard_plinth',
          'flat_plinth',
          daoFestSt.worldX,
          daoFestSt.worldY,
          daoFestSt.worldZ,
          daoFestSt.yawRad,
          0,
          0.15,
          0,
          3.18,
          2.95,
          (_lxRel, lzRel) => {
            const lz = 0.15 + lzRel
            return lz <= 2.6
              ? 0.22
              : THREE.MathUtils.lerp(0.22, 0.03, THREE.MathUtils.clamp((lz - 2.6) / 0.5, 0, 1))
          },
        ),
      )
      pushLocalObbCollider(
        placedColliders,
        daoFestSt.id,
        'ceremonial_dragon_drum_frame',
        daoFestSt.worldX,
        daoFestSt.worldY,
        daoFestSt.worldZ,
        daoFestSt.yawRad,
        -1.52,
        0.18,
        0.24,
        0.88,
        0.52,
        -0.5,
        2.65,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        daoFestSt.id,
        'bronze_chuong_dao_bell_rack',
        daoFestSt.worldX,
        daoFestSt.worldY,
        daoFestSt.worldZ,
        daoFestSt.yawRad,
        1.38,
        0.32,
        -0.24,
        1.18,
        0.48,
        -0.5,
        2.65,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        daoFestSt.id,
        'ritual_altar_table',
        daoFestSt.worldX,
        daoFestSt.worldY,
        daoFestSt.worldZ,
        daoFestSt.yawRad,
        0,
        -0.42,
        0,
        0.68,
        0.42,
        -0.5,
        1.25,
        'craft_station',
      )
      for (const [gx, suffix] of [
        [-1.55, 'festival_arch_post_w'],
        [1.55, 'festival_arch_post_e'],
      ] as const) {
        pushLocalCircleCollider(
          placedColliders,
          daoFestSt.id,
          suffix,
          daoFestSt.worldX,
          daoFestSt.worldY,
          daoFestSt.worldZ,
          daoFestSt.yawRad,
          gx,
          -1.76,
          0.22,
          -0.6,
          3.65,
          'craft_station',
        )
      }
    }

    const shanTeaSt = structById.get('shan_tuyet_ancient_tea_grove')
    if (shanTeaSt) {
      walkableDecks.push(
        createLocalWalkableDeck(
          'shan_tuyet_tea_terrace_plinth',
          'flat_plinth',
          shanTeaSt.worldX,
          shanTeaSt.worldY,
          shanTeaSt.worldZ,
          shanTeaSt.yawRad,
          0,
          0.45,
          0,
          6.15,
          5.7,
          (_lxRel, lzRel) => {
            const lz = 0.45 + lzRel
            return lz <= 4.95
              ? 0.24
              : THREE.MathUtils.lerp(0.24, 0.03, THREE.MathUtils.clamp((lz - 4.95) / 1.2, 0, 1))
          },
        ),
      )
      for (const [idx, [tx, tz, tr]] of [
        [-2.85, -1.15, 0.65],
        [-3.55, 2.35, 0.52],
        [0.55, -2.65, 0.48],
      ].entries()) {
        pushLocalCircleCollider(
          placedColliders,
          shanTeaSt.id,
          `ancient_tea_trunk_${idx + 1}`,
          shanTeaSt.worldX,
          shanTeaSt.worldY,
          shanTeaSt.worldZ,
          shanTeaSt.yawRad,
          tx,
          tz,
          tr,
          -1.0,
          5.6,
          'craft_station',
        )
      }
      pushLocalObbCollider(
        placedColliders,
        shanTeaSt.id,
        'cast_iron_wok_stove',
        shanTeaSt.worldX,
        shanTeaSt.worldY,
        shanTeaSt.worldZ,
        shanTeaSt.yawRad,
        3.35,
        -1.92,
        0,
        0.95,
        0.58,
        -0.5,
        2.45,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        shanTeaSt.id,
        'bamboo_withering_trays',
        shanTeaSt.worldX,
        shanTeaSt.worldY,
        shanTeaSt.worldZ,
        shanTeaSt.yawRad,
        0.85,
        0.65,
        0,
        0.58,
        0.54,
        -0.5,
        1.65,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        shanTeaSt.id,
        'tea_tasting_table',
        shanTeaSt.worldX,
        shanTeaSt.worldY,
        shanTeaSt.worldZ,
        shanTeaSt.yawRad,
        3.15,
        2.05,
        0,
        0.95,
        0.78,
        -0.5,
        1.05,
        'craft_station',
      )
    }

    for (const cayId of ['cay_neu_tay_village_plaza', 'cay_neu_riverside_festival'] as const) {
      const caySt = structById.get(cayId)
      if (caySt) {
        pushLocalCircleCollider(
          placedColliders,
          caySt.id,
          'stone_pedestal_and_pole',
          caySt.worldX,
          caySt.worldY,
          caySt.worldZ,
          caySt.yawRad,
          0,
          0,
          1.36,
          -2.0,
          9.8,
          'craft_station',
        )
      }
    }

    for (const jarId of ['men_la_jars_cafe', 'men_la_jars_tay_south'] as const) {
      const jarSt = structById.get(jarId)
      if (jarSt) {
        pushLocalObbCollider(
          placedColliders,
          jarSt.id,
          'earthenware_jars_and_trestle',
          jarSt.worldX,
          jarSt.worldY,
          jarSt.worldZ,
          jarSt.yawRad,
          0,
          0,
          0,
          1.45,
          1.15,
          -1.2,
          1.68,
          'craft_station',
        )
      }
    }

    for (const beeId of ['forest_bees_tea_terrace', 'forest_bees_riverside_meadow'] as const) {
      const beeSt = structById.get(beeId)
      if (beeSt) {
        pushLocalCircleCollider(
          placedColliders,
          beeSt.id,
          'honeycomb_boulder_and_tree',
          beeSt.worldX,
          beeSt.worldY,
          beeSt.worldZ,
          beeSt.yawRad,
          -1.85,
          -0.35,
          1.05,
          -1.2,
          3.9,
          'craft_station',
        )
        pushLocalObbCollider(
          placedColliders,
          beeSt.id,
          'hollowed_log_beehive_cradle',
          beeSt.worldX,
          beeSt.worldY,
          beeSt.worldZ,
          beeSt.yawRad,
          1.15,
          0,
          0,
          0.78,
          1.02,
          -1.2,
          1.55,
          'craft_station',
        )
      }
    }

    for (const [wwId, wwPlace] of [
      ['tay_waterwheel_nw_bank', wwNwPlace],
      ['tay_waterwheel_se_cafe', wwSePlace],
    ] as const) {
      const wwSt = structById.get(wwId)
      if (!wwSt) continue
      const flowDir = wwPlace.flowDirection
      const basinZ = THREE.MathUtils.clamp(wwPlace.shoreDistM + 4.1, 6.2, 8.8)
      pushLocalObbCollider(
        placedColliders,
        wwSt.id,
        'bamboo_waterwheel_crib',
        wwSt.worldX,
        wwSt.worldY,
        wwSt.worldZ,
        wwSt.yawRad,
        0,
        0,
        0,
        3.45,
        1.18,
        -2.5,
        6.8,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        wwSt.id,
        'aqueduct_flume_trestles',
        wwSt.worldX,
        wwSt.worldY,
        wwSt.worldZ,
        wwSt.yawRad,
        1.85 * flowDir,
        0.5 * (2.45 + basinZ - 0.55),
        0,
        0.88,
        Math.max(1.2, 0.5 * (basinZ - 3.0)),
        -2.5,
        5.5,
        'infrastructure',
      )
      pushLocalObbCollider(
        placedColliders,
        wwSt.id,
        'riverbank_stone_basin',
        wwSt.worldX,
        wwSt.worldY,
        wwSt.worldZ,
        wwSt.yawRad,
        1.85 * flowDir,
        basinZ + 0.36,
        0,
        1.25,
        1.08,
        -2.0,
        6.2,
        'craft_station',
      )
      pushLocalObbCollider(
        placedColliders,
        wwSt.id,
        'paddy_intake_stone_sill',
        wwSt.worldX,
        wwSt.worldY,
        wwSt.worldZ,
        wwSt.yawRad,
        wwPlace.paddySpoutLocalX,
        wwPlace.paddySpoutLocalZ,
        0,
        0.68,
        0.62,
        -1.5,
        6.2,
        'craft_station',
      )
    }

    // 7. Waterfront, Scenic Pavilions & Moored / Floating Vessels
    const pierSt = structById.get('hao_nam_pier')
    if (pierSt) {
      const pCos = Math.cos(pierSt.yawRad)
      const pSin = Math.sin(pierSt.yawRad)
      const onshoreRelY =
        world.getTerrainHeight(pierSt.worldX - 7.8 * pSin, pierSt.worldZ - 7.8 * pCos) - pierSt.worldY

      walkableDecks.push(
        createLocalWalkableDeck(
          'hao_nam_pier_shore_plaza',
          'pier_deck',
          pierSt.worldX,
          pierSt.worldY,
          pierSt.worldZ,
          pierSt.yawRad,
          0,
          -4.0,
          0,
          4.3,
          3.8,
          (_lxRel, lzRel) => {
            const lz = -4.0 + lzRel
            if (lz < -6.8) {
              const u = THREE.MathUtils.clamp((lz + 7.8) / 1.0, 0, 1)
              return THREE.MathUtils.lerp(onshoreRelY + 0.04, 1.35, u)
            }
            if (lz <= -3.2) return 1.35
            return THREE.MathUtils.lerp(1.35, 0.538, THREE.MathUtils.clamp((lz + 3.2) / 3.0, 0, 1))
          },
        ),
        createLocalWalkableDeck(
          'hao_nam_pier_gangway',
          'pier_deck',
          pierSt.worldX,
          pierSt.worldY,
          pierSt.worldZ,
          pierSt.yawRad,
          0,
          1.3,
          0,
          1.02,
          1.55,
          (_lxRel, lzRel) => {
            const lz = 1.3 + lzRel
            const rawGangY = 0.46 - 0.05 * (lz - 1.35)
            if (lz > 2.55) {
              return THREE.MathUtils.lerp(rawGangY, 0.45, THREE.MathUtils.clamp((lz - 2.55) / 0.3, 0, 1))
            }
            return rawGangY
          },
        ),
        createLocalWalkableDeck(
          'hao_nam_pier_pontoon_deck',
          'pier_deck',
          pierSt.worldX,
          pierSt.worldY,
          pierSt.worldZ,
          pierSt.yawRad,
          0,
          5.0,
          0,
          7.95,
          2.2,
          () => 0.45,
        ),
      )

      // Shore slipway stone wing-walls + water-edge flank curbs + gangway handrails + pontoon perimeter guard edges
      for (const [sx, suffix] of [
        [-4.8, 'shore_wingwall_w'],
        [4.8, 'shore_wingwall_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          pierSt.id,
          suffix,
          pierSt.worldX,
          pierSt.worldY,
          pierSt.worldZ,
          pierSt.yawRad,
          sx,
          -3.3,
          0,
          0.55,
          3.5,
          -3.0,
          5.4,
          'railing_parapet',
        )
      }
      for (const [sx, suffix] of [
        [-2.68, 'slipway_water_edge_w'],
        [2.68, 'slipway_water_edge_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          pierSt.id,
          suffix,
          pierSt.worldX,
          pierSt.worldY,
          pierSt.worldZ,
          pierSt.yawRad,
          sx,
          -0.2,
          0,
          1.62,
          0.18,
          -1.5,
          2.1,
          'railing_parapet',
        )
      }
      for (const [sx, suffix] of [
        [-1.0, 'gangway_handrail_w'],
        [1.0, 'gangway_handrail_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          pierSt.id,
          suffix,
          pierSt.worldX,
          pierSt.worldY,
          pierSt.worldZ,
          pierSt.yawRad,
          sx,
          1.35,
          0,
          0.12,
          1.6,
          -0.5,
          1.95,
          'railing_parapet',
        )
      }
      pushLocalObbCollider(
        placedColliders,
        pierSt.id,
        'pontoon_outer_edge',
        pierSt.worldX,
        pierSt.worldY,
        pierSt.worldZ,
        pierSt.yawRad,
        0,
        7.15,
        0,
        8.0,
        0.18,
        -1.0,
        1.85,
        'railing_parapet',
      )
      for (const [sx, suffix] of [
        [-7.92, 'pontoon_end_w'],
        [7.92, 'pontoon_end_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          pierSt.id,
          suffix,
          pierSt.worldX,
          pierSt.worldY,
          pierSt.worldZ,
          pierSt.yawRad,
          sx,
          5.0,
          0,
          0.18,
          2.2,
          -1.0,
          1.85,
          'railing_parapet',
        )
      }
      for (const [sx, suffix] of [
        [-4.52, 'pontoon_inner_edge_w'],
        [4.52, 'pontoon_inner_edge_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          pierSt.id,
          suffix,
          pierSt.worldX,
          pierSt.worldY,
          pierSt.worldZ,
          pierSt.yawRad,
          sx,
          2.85,
          0,
          3.46,
          0.18,
          -1.0,
          1.85,
          'railing_parapet',
        )
      }
      pushLocalObbCollider(
        placedColliders,
        pierSt.id,
        'life_jacket_safety_rack',
        pierSt.worldX,
        pierSt.worldY,
        pierSt.worldZ,
        pierSt.yawRad,
        -4.8,
        3.7,
        0,
        1.05,
        0.32,
        0.2,
        2.15,
        'craft_station',
      )
      for (const [bx, suffix] of [
        [-1.4, 'waiting_bench_w'],
        [1.4, 'waiting_bench_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          pierSt.id,
          suffix,
          pierSt.worldX,
          pierSt.worldY,
          pierSt.worldZ,
          pierSt.yawRad,
          bx,
          -4.8,
          0,
          0.9,
          0.26,
          1.1,
          2.1,
          'craft_station',
        )
      }
    }

    const sePavSt = structById.get('se_dam_viewpoint_pavilion')
    if (sePavSt) {
      walkableDecks.push(
        createLocalWalkableDeck(
          'se_dam_viewpoint_pavilion_plinth',
          'flat_plinth',
          sePavSt.worldX,
          sePavSt.worldY,
          sePavSt.worldZ,
          sePavSt.yawRad,
          0,
          0,
          0,
          3.3,
          3.3,
          (lxRel, lzRel) => {
            const r = Math.hypot(lxRel, lzRel)
            if (r > 3.45) return null
            return r <= 2.95 ? 0.43 : THREE.MathUtils.lerp(0.43, 0.05, (r - 2.95) / 0.5)
          },
        ),
      )
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2
        pushLocalCircleCollider(
          placedColliders,
          sePavSt.id,
          `pavilion_column_${i + 1}`,
          sePavSt.worldX,
          sePavSt.worldY,
          sePavSt.worldZ,
          sePavSt.yawRad,
          Math.cos(ang) * 2.55,
          Math.sin(ang) * 2.55,
          0.24,
          -1.0,
          3.6,
          'building_wall',
        )
      }
      // Cliff-facing timber parapet rails on the `+Z` & side bays (leaving `-Z` entry open)
      for (const [rx, rz, ryaw, suffix] of [
        [0, 2.55, 0, 'cliff_rail_front'],
        [-2.2, 1.28, -Math.PI / 3, 'cliff_rail_west'],
        [2.2, 1.28, Math.PI / 3, 'cliff_rail_east'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          sePavSt.id,
          suffix,
          sePavSt.worldX,
          sePavSt.worldY,
          sePavSt.worldZ,
          sePavSt.yawRad,
          rx,
          rz,
          ryaw,
          1.28,
          0.14,
          -0.5,
          1.45,
          'railing_parapet',
        )
      }
    }

    const fishSt = structById.get('diem_cau_ca_fishing_spot')
    if (fishSt) {
      const yStart = 0.87
      const yEnd = Math.min(yStart - 0.04, Math.max(0.08, fishShoreRiseM + 0.16))
      walkableDecks.push(
        createLocalWalkableDeck(
          'diem_cau_ca_boardwalk',
          'pier_deck',
          fishSt.worldX,
          fishSt.worldY,
          fishSt.worldZ,
          fishSt.yawRad,
          0,
          -7.45,
          0,
          0.96,
          4.65,
          (_lxRel, lzRel) => {
            const lz = -7.45 + lzRel
            const u = THREE.MathUtils.clamp((lz - -2.95) / (-11.6 - -2.95), 0, 1)
            return THREE.MathUtils.lerp(yStart + 0.02, yEnd + 0.02, u)
          },
        ),
        createLocalWalkableDeck(
          'diem_cau_ca_pavilion_deck',
          'pier_deck',
          fishSt.worldX,
          fishSt.worldY,
          fishSt.worldZ,
          fishSt.yawRad,
          0,
          0,
          0,
          3.1,
          3.1,
          () => 0.98,
        ),
        createLocalWalkableDeck(
          'diem_cau_ca_angling_jetty',
          'pier_deck',
          fishSt.worldX,
          fishSt.worldY,
          fishSt.worldZ,
          fishSt.yawRad,
          0,
          5.3,
          0,
          0.9,
          2.55,
          (_lxRel, lzRel) => {
            const lz = 5.3 + lzRel
            return lz <= 3.65 ? 0.73 : 0.5
          },
        ),
      )

      for (const [sx, suffix] of [
        [-0.92, 'boardwalk_handrail_w'],
        [0.92, 'boardwalk_handrail_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          fishSt.id,
          suffix,
          fishSt.worldX,
          fishSt.worldY,
          fishSt.worldZ,
          fishSt.yawRad,
          sx,
          -7.28,
          0,
          0.12,
          4.35,
          -0.5,
          2.1,
          'railing_parapet',
        )
      }
      for (const [sx, suffix] of [
        [-2.85, 'pavilion_water_rail_w'],
        [2.85, 'pavilion_water_rail_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          fishSt.id,
          suffix,
          fishSt.worldX,
          fishSt.worldY,
          fishSt.worldZ,
          fishSt.yawRad,
          sx,
          0,
          0,
          0.15,
          2.75,
          -0.5,
          2.2,
          'railing_parapet',
        )
      }
      for (const [sx, suffix] of [
        [-0.94, 'jetty_edge_w'],
        [0.94, 'jetty_edge_e'],
      ] as const) {
        pushLocalObbCollider(
          placedColliders,
          fishSt.id,
          suffix,
          fishSt.worldX,
          fishSt.worldY,
          fishSt.worldZ,
          fishSt.yawRad,
          sx,
          5.4,
          0,
          0.12,
          2.45,
          -0.5,
          1.95,
          'railing_parapet',
        )
      }
      pushLocalObbCollider(
        placedColliders,
        fishSt.id,
        'jetty_tip_edge',
        fishSt.worldX,
        fishSt.worldY,
        fishSt.worldZ,
        fishSt.yawRad,
        0,
        7.78,
        0,
        0.95,
        0.14,
        -0.5,
        1.95,
        'railing_parapet',
      )
    }

    // Moored boats (`length` runs along local `Z`, `beam` along local `X` in `FloatingVillageAndBoats.ts`)
    const cruiserSt = structById.get('moored_hao_nam_cruiser')
    if (cruiserSt) {
      pushLocalObbCollider(
        placedColliders,
        cruiserSt.id,
        'tour_cruiser_hull',
        cruiserSt.worldX,
        cruiserSt.worldY,
        cruiserSt.worldZ,
        cruiserSt.yawRad,
        0,
        0,
        0,
        1.95,
        9.35,
        -1.2,
        5.5,
        'vessel',
      )
    }
    const sampanSt = structById.get('moored_cove_sampan')
    if (sampanSt) {
      pushLocalObbCollider(
        placedColliders,
        sampanSt.id,
        'wooden_sampan_hull',
        sampanSt.worldX,
        sampanSt.worldY,
        sampanSt.worldZ,
        sampanSt.yawRad,
        0,
        0,
        0,
        0.98,
        4.25,
        -0.8,
        2.1,
        'vessel',
      )
    }
    for (const raftId of ['lang_chai_floating_village', 'be_ca_fish_cages'] as const) {
      const raftSt = structById.get(raftId)
      if (raftSt) {
        pushLocalObbCollider(
          placedColliders,
          raftSt.id,
          'floating_raft_compound',
          raftSt.worldX,
          raftSt.worldY,
          raftSt.worldZ,
          raftSt.yawRad,
          0,
          0.8,
          0,
          7.6,
          9.2,
          -3.2,
          5.8,
          'vessel',
        )
      }
    }
  }

  // ==========================================================================
  // 8. Warm Nocturnal Accent Lanterns (GPU Uniform-Array via SkySys — Zero PointLights!)
  // ==========================================================================
  const addNocturnalLanternLight = (
    x: number,
    y: number,
    z: number,
    colorHex: string,
    maxIntensity: number,
    distanceM: number,
  ): void => {
    if (skySys && typeof skySys.registerNocturnalLantern === 'function') {
      skySys.registerNocturnalLantern(new THREE.Vector3(x, y, z), colorHex, maxIntensity, distanceM)
      return
    }
    const light = new THREE.PointLight(colorHex, 0.0, distanceM, 1.6)
    light.castShadow = false
    light.position.set(x, y, z)
    root.add(light)
    nocturnalPointLights.push({ light, maxIntensity })
  }

  addNocturnalLanternLight(cafePlaceX, cafeY + 3.6, cafePlaceZ, '#ffb854', 2.4, 42)
  addNocturnalLanternLight(campPlaceX, campY + 1.8, campPlaceZ, '#ff8e3c', 2.2, 38)
  addNocturnalLanternLight(phLm.x, world.TAILRACE_WATER_Y + 14.0, phLm.z, '#ffc36b', 2.8, 75)
  addNocturnalLanternLight(lcX, world.RESERVOIR_WATER_Y + 3.8, lcZ, '#ffb44c', 2.1, 48)
  addNocturnalLanternLight(pierPlacement.x, world.RESERVOIR_WATER_Y + 4.2, pierPlacement.z, '#ffbc59', 2.0, 42)
  addNocturnalLanternLight(distX, distY + 3.2, distZ, '#ff9c42', 2.5, 44)
  addNocturnalLanternLight(cayNeuWestX, cayNeuWestY + 4.8, cayNeuWestZ, '#ffb84d', 2.1, 40)

  // ==========================================================================
  // 9. Terrain Road Overlays (Split Cleanly at Elevated Bridge/Crest Decks)
  // ==========================================================================
  const roadOverlays: RoadOverlayPolyline[] = []
  for (const r of Object.values(world.roads)) {
    const style: RoadOverlayPolyline['style'] =
      r.roadClass === 'highway'
        ? 'ql279_highway'
        : r.roadClass === 'crest'
          ? 'cobble_apron'
          : 'secondary_asphalt'
    const shoulderM = r.roadClass === 'highway' ? 3.2 : 2.2
    let currentRun: Array<readonly [number, number]> = []
    let segIdx = 0
    for (const s of r.samples) {
      if (!s.onDeck) {
        currentRun.push([s.x, s.z] as const)
      } else if (currentRun.length > 0) {
        if (currentRun.length >= 2) {
          roadOverlays.push({
            id: `${r.id}_seg${segIdx++}`,
            style,
            points: currentRun,
            widthM: r.widthM,
            shoulderM,
          })
        }
        currentRun = []
      }
    }
    if (currentRun.length >= 2) {
      roadOverlays.push({
        id: segIdx === 0 ? r.id : `${r.id}_seg${segIdx}`,
        style,
        points: currentRun,
        widthM: r.widthM,
        shoulderM,
      })
    }
  }

  const courtyardOverlays: CourtyardOverlayPatch[] = [
    { id: 'cy_powerhouse', style: 'sandstone_cobble', center: [phLm.x, phLm.z], radiiM: [42, 22], rotationRad: phYaw },
    { id: 'cy_substation', style: 'sandstone_cobble', center: [subLm.x, subLm.z], radiiM: [44, 30], rotationRad: subYaw },
    { id: 'cy_cafe', style: 'sandstone_cobble', center: [cafePlaceX, cafePlaceZ], radiiM: [11.5, 9.5], rotationRad: cafeYaw },
    { id: 'cy_camping', style: 'compacted_earth', center: [campPlaceX, campPlaceZ], radiiM: [15.5, 13.0], rotationRad: campYaw },
    { id: 'cy_se_viewpoint', style: 'sandstone_cobble', center: [seViewX, seViewZ], radiiM: [12.5, 10.5], rotationRad: seViewLm.yawRad },
    { id: 'cy_ruou_men_la', style: 'sandstone_cobble', center: [distX, distZ], radiiM: [11.5, 9.5], rotationRad: distYaw },
    { id: 'cy_cay_neu_plaza', style: 'compacted_earth', center: [cayNeuWestX, cayNeuWestZ], radiiM: [10.5, 10.5], rotationRad: 0.48 },
    { id: 'cy_tho_cam', style: 'compacted_earth', center: [thoCamX, thoCamZ], radiiM: [7.2, 6.2], rotationRad: thoCamYaw },
    { id: 'cy_dao_festival', style: 'sandstone_cobble', center: [daoFestX, daoFestZ], radiiM: [7.5, 6.8], rotationRad: daoFestYaw },
    { id: 'cy_tay_watermill_forge', style: 'sandstone_cobble', center: [millX, millZ], radiiM: [7.6, 5.8], rotationRad: millYaw },
    { id: 'cy_shan_tea', style: 'compacted_earth', center: [shanTeaX, shanTeaZ], radiiM: [9.5, 8.2], rotationRad: shanTeaYaw },
    ...homesteadPoses.map((hp, idx) => ({
      id: `cy_${hp.id}_${idx}`,
      style: 'compacted_earth' as const,
      center: [hp.x, hp.z] as const,
      radiiM: [9.8, 8.4] as const,
      rotationRad: hp.yaw,
    })),
  ]

  const meadowClearings: MeadowClearingZone[] = [
    { id: 'meadow_camping', center: [campPlaceX, campPlaceZ], innerRadiusM: 18, outerRadiusM: 54, grassDensity: 1.3 },
    { id: 'meadow_cafe', center: [cafePlaceX, cafePlaceZ], innerRadiusM: 14, outerRadiusM: 42, grassDensity: 1.15 },
    { id: 'meadow_tay_west', center: [world.landmarks.tay_homestead_west_2.x, world.landmarks.tay_homestead_west_2.z], innerRadiusM: 16, outerRadiusM: 58, grassDensity: 1.2 },
    { id: 'meadow_tay_craft_plaza', center: [-594, 254], innerRadiusM: 28, outerRadiusM: 68, grassDensity: 1.25 },
    { id: 'meadow_tay_south', center: [world.landmarks.tay_homestead_south_1.x, world.landmarks.tay_homestead_south_1.z], innerRadiusM: 16, outerRadiusM: 56, grassDensity: 1.2 },
    { id: 'meadow_se_view', center: [seViewX, seViewZ], innerRadiusM: 14, outerRadiusM: 46, grassDensity: 1.05 },
  ]

  // ==========================================================================
  // 9B. Optimize Static Architectural Groups & Partial-Static Hero Compounds
  // ==========================================================================
  for (let i = 0; i < staticStructureGroups.length; i++) {
    optimizeStaticStructureGroup(staticStructureGroups[i])
  }

  const protectedMaterials = new Set<THREE.Material>(nocturnalMaterials)
  const damHeadworksPivots =
    (damHeadworksBuild.group.userData.__radialGatePivots as THREE.Object3D[] | undefined) ?? []
  const damBuildPivots =
    (damBuild.group.userData.__radialGatePivots as THREE.Object3D[] | undefined) ?? []
  const phRig = powerhouseBuild.group.userData.__powerhouseMechanicsRig as
    | {
        unitRotors?: THREE.Object3D[]
        downstreamRoofFlapPivot?: THREE.Object3D
        clerestoryShutterPivot?: THREE.Object3D
        lowerFrontCutawayGroup?: THREE.Object3D
      }
    | undefined

  optimizePartiallyAnimatedGroup(
    damHeadworksBuild.group,
    [
      damHeadworksBuild.namedNodes.radialTainterGates,
      damHeadworksBuild.namedNodes.radialGateLeaf_0,
      damHeadworksBuild.namedNodes.radialGateLeaf_1,
      damHeadworksBuild.namedNodes.radialGateLeaf_2,
      damHeadworksBuild.namedNodes.radialGateLeaf_3,
      ...damHeadworksPivots,
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    damBuild.group,
    [
      damBuild.namedNodes.radialTainterGates,
      damBuild.namedNodes.radialGateLeaf_0,
      damBuild.namedNodes.radialGateLeaf_1,
      damBuild.namedNodes.radialGateLeaf_2,
      damBuild.namedNodes.radialGateLeaf_3,
      ...damBuildPivots,
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    powerhouseBuild.group,
    [
      powerhouseBuild.namedNodes.unitRotor_0,
      powerhouseBuild.namedNodes.unitRotor_1,
      powerhouseBuild.namedNodes.unitRotor_2,
      powerhouseBuild.namedNodes.downstreamRoofFlapPivot,
      powerhouseBuild.namedNodes.clerestoryShutterPivot,
      powerhouseBuild.namedNodes.lowerFrontCutawayGroup,
      powerhouseBuild.namedNodes.indoorBridgeCraneGroup,
      powerhouseBuild.namedNodes.tailraceGantryCraneGroup,
      phRig?.downstreamRoofFlapPivot,
      phRig?.clerestoryShutterPivot,
      phRig?.lowerFrontCutawayGroup,
      ...(phRig?.unitRotors ?? []),
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    watermillForgeBuild.group,
    [
      watermillForgeBuild.namedNodes.sluiceGateLeaf,
      watermillForgeBuild.namedNodes.sluiceHandwheel,
      watermillForgeBuild.namedNodes.elevatedWoodenFlumeAndJet,
      watermillForgeBuild.namedNodes.overshotHardwoodBambooWheel,
      watermillForgeBuild.namedNodes.wheelRotor,
      watermillForgeBuild.namedNodes.meshedWoodenGearTrainAndShafts,
      watermillForgeBuild.namedNodes.verticalFrameSawAndLogCarriage,
      watermillForgeBuild.namedNodes.doubleChamberLeatherBellows,
      watermillForgeBuild.namedNodes.stoneCoalHearthAndChimney,
      watermillForgeBuild.namedNodes.camHelveTripHammerAndAnvil,
      watermillForgeBuild.namedNodes.cutawayRoofFrontGroup,
      watermillForgeBuild.namedNodes.shutterLeftGroup,
      watermillForgeBuild.namedNodes.shutterRightGroup,
      watermillForgeBuild.namedNodes.shutterWestGroup,
      blacksmithArtisan.group,
    ],
    protectedMaterials,
  )

  // Floating pier, moored vessels & fish-cage villages
  optimizePartiallyAnimatedGroup(pierBuild.group, [], protectedMaterials)
  if (mooredCruiser.group.parent) {
    optimizePartiallyAnimatedGroup(
      mooredCruiser.group,
      [mooredCruiser.namedNodes.flagNode],
      protectedMaterials,
    )
  }
  if (mooredSampan.group.parent) {
    optimizePartiallyAnimatedGroup(
      mooredSampan.group,
      [mooredSampan.namedNodes.flagNode],
      protectedMaterials,
    )
  }
  optimizePartiallyAnimatedGroup(
    langChaiBuild.group,
    [langChaiBuild.namedNodes.lanternGlow],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    beCaBuild.group,
    [beCaBuild.namedNodes.lanternGlow],
    protectedMaterials,
  )

  // Riverside waterwheels & cultural artisan workshops
  optimizePartiallyAnimatedGroup(
    waterwheelNw.group,
    [
      waterwheelNw.namedNodes.wheelRotor,
      waterwheelNw.namedNodes.pouringWaterArcDroplets,
      waterwheelNw.namedNodes.lanternGlow,
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    waterwheelSe.group,
    [
      waterwheelSe.namedNodes.wheelRotor,
      waterwheelSe.namedNodes.pouringWaterArcDroplets,
      waterwheelSe.namedNodes.lanternGlow,
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    distilleryBuild.group,
    [distilleryBuild.namedNodes.risingGhibliSteamPlumes, distillerArtisan.group],
    protectedMaterials,
  )
  if (jarCafeBuild) {
    optimizePartiallyAnimatedGroup(jarCafeBuild.group, [], protectedMaterials)
  }
  optimizePartiallyAnimatedGroup(jarSouth.group, [], protectedMaterials)
  optimizePartiallyAnimatedGroup(
    cayNeuWest.group,
    [
      cayNeuWest.namedNodes.whipPivot,
      cayNeuWest.namedNodes.cosmicSunMoonHoop,
      cayNeuWest.namedNodes.quaConAndFiveColorRibbons,
      cayNeuWest.namedNodes.festivalBannerAndLantern,
      cayNeuWest.namedNodes.lanternGlow,
      hatThenArtisan.group,
      fluteChildArtisan.group,
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    cayNeuCamp.group,
    [
      cayNeuCamp.namedNodes.whipPivot,
      cayNeuCamp.namedNodes.cosmicSunMoonHoop,
      cayNeuCamp.namedNodes.quaConAndFiveColorRibbons,
      cayNeuCamp.namedNodes.festivalBannerAndLantern,
      cayNeuCamp.namedNodes.lanternGlow,
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    thoCamBuild.group,
    [
      thoCamBuild.namedNodes.drapedBrocadeTextiles,
      thoCamBuild.namedNodes.lanternGlow,
      weaverArtisan.group,
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    daoFestBuild.group,
    [
      daoFestBuild.namedNodes.ceremonialBarrelDrum,
      daoFestBuild.namedNodes.graduatedBronzeBellRack,
      daoFestBuild.namedNodes.hangingBrassCymbals,
      daoFestBuild.namedNodes.redDaoCeremonialArchBanner,
      daoFestBuild.namedNodes.nocturnalFestivalLanterns,
      drummerArtisan.group,
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    shanTeaBuild.group,
    [
      shanTeaBuild.namedNodes.ogaGouacheTeaCrowns,
      shanTeaBuild.namedNodes.roastingSteamWisps,
      shanTeaBuild.namedNodes.roastingPavilionLantern,
      teaRoasterArtisan.group,
    ],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    beeTeaBuild.group,
    [beeTeaBuild.namedNodes.animatedGhibliHoneybeeSwarm],
    protectedMaterials,
  )
  optimizePartiallyAnimatedGroup(
    beeMeadowBuild.group,
    [beeMeadowBuild.namedNodes.animatedGhibliHoneybeeSwarm],
    protectedMaterials,
  )

  // ==========================================================================
  // 10. Enforce 100% Matte Studio Ghibli Gouache Gate & Coalesce Static Draw Calls
  // ==========================================================================
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mats) {
      if (m instanceof THREE.MeshStandardMaterial) {
        enforceGhibliGouacheMaterial(m, sharedUniforms)
      }
    }
  })
  root.updateMatrixWorld(true)

  const assemblyCoalescedGeos: THREE.BufferGeometry[] = []
  const assemblyCoalescedMats: THREE.Material[] = []
  const sharedAssemblyCoalesceMats = new Map<string, THREE.MeshStandardMaterial>()
  const craftArtisanRigs = [
    hatThenArtisan,
    distillerArtisan,
    weaverArtisan,
    drummerArtisan,
    teaRoasterArtisan,
    fluteChildArtisan,
    blacksmithArtisan,
  ]
  const useMacroArtisanJoints = !options.isCaptureMode
  const replacedAssemblyGeos = new Set<THREE.BufferGeometry>()
  const assemblySkeletons: THREE.Skeleton[] = []
  for (let i = 0; i < craftArtisanRigs.length; i++) {
    const ar = craftArtisanRigs[i]
    const joints: THREE.Object3D[] = collectCharacterJointRoots(ar.rig)
    if (ar.rig.pinwheelRotor) joints.push(ar.rig.pinwheelRotor)
    coalesceRigToSkinnedMeshes(ar.rig.bodyGroup, joints, {
      protectedMaterials,
      sharedUniforms,
      sharedMaterialCache: sharedAssemblyCoalesceMats,
      extraGeometries: assemblyCoalescedGeos,
      extraMaterials: assemblyCoalescedMats,
      extraSkeletons: assemblySkeletons,
      bakeProceduralMapsAndLowEmissive: false,
      mergeFrontWithDoubleSide: true,
      replacedGeometries: replacedAssemblyGeos,
      boundingSpherePadM: 0.75,
    })
  }

  const assemblyCoalesceExcludes = new Set<THREE.Object3D>()
  const addExcludeObj = (obj: THREE.Object3D | undefined | null): void => {
    if (obj) assemblyCoalesceExcludes.add(obj)
  }
  const addExcludeList = (objs: ReadonlyArray<THREE.Object3D | undefined | null>): void => {
    for (let i = 0; i < objs.length; i++) addExcludeObj(objs[i])
  }
  addExcludeList([
    damHeadworksBuild.namedNodes.radialTainterGates,
    damHeadworksBuild.namedNodes.radialGateLeaf_0,
    damHeadworksBuild.namedNodes.radialGateLeaf_1,
    damHeadworksBuild.namedNodes.radialGateLeaf_2,
    damHeadworksBuild.namedNodes.radialGateLeaf_3,
    ...damHeadworksPivots,
    damBuild.namedNodes.radialTainterGates,
    damBuild.namedNodes.radialGateLeaf_0,
    damBuild.namedNodes.radialGateLeaf_1,
    damBuild.namedNodes.radialGateLeaf_2,
    damBuild.namedNodes.radialGateLeaf_3,
    ...damBuildPivots,
    powerhouseBuild.namedNodes.unitRotor_0,
    powerhouseBuild.namedNodes.unitRotor_1,
    powerhouseBuild.namedNodes.unitRotor_2,
    powerhouseBuild.namedNodes.downstreamRoofFlapPivot,
    powerhouseBuild.namedNodes.clerestoryShutterPivot,
    powerhouseBuild.namedNodes.lowerFrontCutawayGroup,
    powerhouseBuild.namedNodes.indoorBridgeCraneGroup,
    powerhouseBuild.namedNodes.tailraceGantryCraneGroup,
    phRig?.downstreamRoofFlapPivot,
    phRig?.clerestoryShutterPivot,
    phRig?.lowerFrontCutawayGroup,
    ...(phRig?.unitRotors ?? []),
    watermillForgeBuild.namedNodes.sluiceGateLeaf,
    watermillForgeBuild.namedNodes.sluiceHandwheel,
    watermillForgeBuild.namedNodes.elevatedWoodenFlumeAndJet,
    watermillForgeBuild.namedNodes.overshotHardwoodBambooWheel,
    watermillForgeBuild.namedNodes.wheelRotor,
    watermillForgeBuild.namedNodes.meshedWoodenGearTrainAndShafts,
    watermillForgeBuild.namedNodes.verticalFrameSawAndLogCarriage,
    watermillForgeBuild.namedNodes.doubleChamberLeatherBellows,
    watermillForgeBuild.namedNodes.stoneCoalHearthAndChimney,
    watermillForgeBuild.namedNodes.camHelveTripHammerAndAnvil,
    watermillForgeBuild.namedNodes.cutawayRoofFrontGroup,
    watermillForgeBuild.namedNodes.shutterLeftGroup,
    watermillForgeBuild.namedNodes.shutterRightGroup,
    watermillForgeBuild.namedNodes.shutterWestGroup,
    watermillForgeBuild.namedNodes.frontPostsGroup,
    mooredCruiser.namedNodes.flagNode,
    mooredSampan.namedNodes.flagNode,
    langChaiBuild.namedNodes.lanternGlow,
    beCaBuild.namedNodes.lanternGlow,
    waterwheelNw.namedNodes.wheelRotor,
    waterwheelNw.namedNodes.pouringWaterArcDroplets,
    waterwheelNw.namedNodes.lanternGlow,
    waterwheelSe.namedNodes.wheelRotor,
    waterwheelSe.namedNodes.pouringWaterArcDroplets,
    waterwheelSe.namedNodes.lanternGlow,
    distilleryBuild.namedNodes.risingGhibliSteamPlumes,
    distilleryBuild.namedNodes.Cutaway_MonitorThatchRoof,
    distilleryBuild.namedNodes.LanternPivot_0,
    distilleryBuild.namedNodes.LanternPivot_1,
    cayNeuWest.namedNodes.whipPivot,
    cayNeuWest.namedNodes.cosmicSunMoonHoop,
    cayNeuWest.namedNodes.quaConAndFiveColorRibbons,
    cayNeuWest.namedNodes.festivalBannerAndLantern,
    cayNeuWest.namedNodes.lanternGlow,
    cayNeuCamp.namedNodes.whipPivot,
    cayNeuCamp.namedNodes.cosmicSunMoonHoop,
    cayNeuCamp.namedNodes.quaConAndFiveColorRibbons,
    cayNeuCamp.namedNodes.festivalBannerAndLantern,
    cayNeuCamp.namedNodes.lanternGlow,
    thoCamBuild.namedNodes.drapedBrocadeTextiles,
    thoCamBuild.namedNodes.lanternGlow,
    daoFestBuild.namedNodes.ceremonialBarrelDrum,
    daoFestBuild.namedNodes.graduatedBronzeBellRack,
    daoFestBuild.namedNodes.hangingBrassCymbals,
    daoFestBuild.namedNodes.redDaoCeremonialArchBanner,
    daoFestBuild.namedNodes.nocturnalFestivalLanterns,
    shanTeaBuild.namedNodes.ogaGouacheTeaCrowns,
    shanTeaBuild.namedNodes.roastingSteamWisps,
    shanTeaBuild.namedNodes.roastingPavilionLantern,
    beeTeaBuild.namedNodes.animatedGhibliHoneybeeSwarm,
    beeMeadowBuild.namedNodes.animatedGhibliHoneybeeSwarm,
  ])
  for (let i = 0; i < craftArtisanRigs.length; i++) {
    addExcludeObj(craftArtisanRigs[i].group)
  }

  const coalesceRoots = new Set<THREE.Object3D>()
  const addCoalesceRoot = (grp: THREE.Object3D | undefined | null): void => {
    if (grp && grp.parent) coalesceRoots.add(grp)
  }
  for (let i = 0; i < staticStructureGroups.length; i++) {
    addCoalesceRoot(staticStructureGroups[i])
  }
  addCoalesceRoot(hvConductors)
  addCoalesceRoot(fishVig.group)
  addCoalesceRoot(damHeadworksBuild.group)
  addCoalesceRoot(damBuild.group)
  addCoalesceRoot(powerhouseBuild.group)
  addCoalesceRoot(watermillForgeBuild.group)
  addCoalesceRoot(pierBuild.group)
  addCoalesceRoot(mooredCruiser.group)
  addCoalesceRoot(mooredSampan.group)
  addCoalesceRoot(langChaiBuild.group)
  addCoalesceRoot(beCaBuild.group)
  addCoalesceRoot(waterwheelNw.group)
  addCoalesceRoot(waterwheelSe.group)
  addCoalesceRoot(distilleryBuild.group)
  addCoalesceRoot(jarCafeBuild?.group)
  addCoalesceRoot(jarSouth.group)
  addCoalesceRoot(cayNeuWest.group)
  addCoalesceRoot(cayNeuCamp.group)
  addCoalesceRoot(thoCamBuild.group)
  addCoalesceRoot(daoFestBuild.group)
  addCoalesceRoot(shanTeaBuild.group)
  addCoalesceRoot(beeTeaBuild.group)
  addCoalesceRoot(beeMeadowBuild.group)

  coalesceRoots.forEach((structRoot) => {
    structRoot.traverse((obj) => {
      if (obj === structRoot || !(obj instanceof THREE.Group) || obj.children.length > 5) return
      for (let c = 0; c < obj.children.length; c++) {
        const ch = obj.children[c]
        if (ch instanceof THREE.Mesh) {
          const mat = Array.isArray(ch.material) ? ch.material[0] : ch.material
          if (mat && protectedMaterials.has(mat)) {
            assemblyCoalesceExcludes.add(obj)
            break
          }
        }
      }
    })
  })

  coalesceRoots.forEach((structRoot) => {
    coalesceStaticGouacheLeafMeshes(structRoot, {
      excludeObjects: assemblyCoalesceExcludes,
      skipExcludedSubtrees: true,
      flattenStaticSubtree: true,
      protectedMaterials,
      sharedUniforms,
      sharedMaterialCache: sharedAssemblyCoalesceMats,
      extraGeometries: assemblyCoalescedGeos,
      extraMaterials: assemblyCoalescedMats,
      bakeLowEmissive: useMacroArtisanJoints,
      mergeFrontWithDoubleSide: useMacroArtisanJoints,
      pruneEmptyGroups: true,
      freezeStaticMatrices: true,
      replacedGeometries: replacedAssemblyGeos,
    })
  })

  // Freeze matrices across purely static structure subtrees (skipping excluded/animated subtrees)
  // so scene.updateMatrixWorld() avoids recomputing static buildings/dam/bridge/pylons every frame.
  const freezeStaticSubtreeMatrices = (node: THREE.Object3D): void => {
    if (assemblyCoalesceExcludes.has(node)) return
    node.updateMatrix()
    node.matrixAutoUpdate = false
    for (let i = 0; i < node.children.length; i++) {
      freezeStaticSubtreeMatrices(node.children[i])
    }
  }
  root.updateWorldMatrix(true, true)
  for (let i = 0; i < staticStructureGroups.length; i++) {
    freezeStaticSubtreeMatrices(staticStructureGroups[i])
  }
  freezeStaticSubtreeMatrices(hvConductors)
  freezeStaticSubtreeMatrices(groundingCollarsGroup)
  // Ground-hugging stepping flagstones, pebbles & perimeter collars receive shadows from buildings/trees
  // without paying 18 extra directional shadow-map draw calls every shadow update.
  groundingCollarsGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false
    }
  })
  freezeStaticSubtreeMatrices(courtyardPropsGroup)
  freezeStaticSubtreeMatrices(flumeLandingNw)
  freezeStaticSubtreeMatrices(flumeLandingSe)
  for (const staticAnchoredRoot of [
    fishVig.group,
    damHeadworksBuild.group,
    damBuild.group,
    powerhouseBuild.group,
    watermillForgeBuild.group,
    waterwheelNw.group,
    waterwheelSe.group,
    distilleryBuild.group,
    jarCafeBuild?.group,
    jarSouth.group,
    cayNeuWest.group,
    cayNeuCamp.group,
    thoCamBuild.group,
    daoFestBuild.group,
    shanTeaBuild.group,
    beeTeaBuild.group,
    beeMeadowBuild.group,
  ]) {
    if (staticAnchoredRoot) freezeStaticSubtreeMatrices(staticAnchoredRoot)
  }

  // Flatten static leaf/culm/banner sub-parts inside excluded cultural animation pivots cleanly
  const collectChildGroups = (node: THREE.Object3D | undefined | null): THREE.Object3D[] => {
    if (!node) return []
    const out: THREE.Object3D[] = []
    for (let i = 0; i < node.children.length; i++) {
      if (node.children[i] instanceof THREE.Group) out.push(node.children[i])
    }
    return out
  }
  const perPivotCoalesceOpts = {
    excludeObjects: assemblyCoalesceExcludes,
    protectedMaterials,
    sharedUniforms,
    sharedMaterialCache: sharedAssemblyCoalesceMats,
    extraGeometries: assemblyCoalescedGeos,
    extraMaterials: assemblyCoalescedMats,
    mergeFrontWithDoubleSide: useMacroArtisanJoints,
    pruneEmptyGroups: true,
    replacedGeometries: replacedAssemblyGeos,
  }
  const teaCrownsGroup = shanTeaBuild.namedNodes.ogaGouacheTeaCrowns
  if (teaCrownsGroup) {
    const crownPivots = collectChildGroups(teaCrownsGroup)
    for (let i = 0; i < crownPivots.length; i++) {
      optimizeStaticStructureGroup(crownPivots[i] as THREE.Group)
      coalesceStaticGouacheLeafMeshes(crownPivots[i], {
        ...perPivotCoalesceOpts,
        skipExcludedSubtrees: true,
        flattenStaticSubtree: true,
        bakeProceduralMapsAndLowEmissive: useMacroArtisanJoints,
      })
    }
  }
  for (const cayNeu of [cayNeuWest, cayNeuCamp]) {
    const cayJoints: THREE.Object3D[] = [
      cayNeu.namedNodes.whipPivot,
      cayNeu.namedNodes.cosmicSunMoonHoop,
      cayNeu.namedNodes.festivalBannerAndLantern,
      cayNeu.namedNodes.lanternGlow,
      ...collectChildGroups(cayNeu.namedNodes.quaConAndFiveColorRibbons),
    ].filter((n): n is THREE.Object3D => Boolean(n))
    for (let i = 0; i < cayJoints.length; i++) {
      const jt = cayJoints[i]
      if (jt === cayNeu.namedNodes.whipPivot || jt === cayNeu.namedNodes.quaConAndFiveColorRibbons) continue
      coalesceStaticGouacheLeafMeshes(jt, {
        ...perPivotCoalesceOpts,
        skipExcludedSubtrees: true,
        flattenStaticSubtree: true,
        bakeProceduralMapsAndLowEmissive:
          useMacroArtisanJoints && jt === cayNeu.namedNodes.cosmicSunMoonHoop,
      })
    }
    if (cayNeu.namedNodes.whipPivot) {
      coalesceBelowJoints(
        cayNeu.namedNodes.whipPivot,
        [cayNeu.namedNodes.cosmicSunMoonHoop].filter((n): n is THREE.Object3D => Boolean(n)),
        {
          ...perPivotCoalesceOpts,
          bakeProceduralMapsAndLowEmissive: useMacroArtisanJoints,
        },
      )
    }
    if (cayNeu.namedNodes.quaConAndFiveColorRibbons) {
      coalesceBelowJoints(
        cayNeu.namedNodes.quaConAndFiveColorRibbons,
        collectChildGroups(cayNeu.namedNodes.quaConAndFiveColorRibbons),
        perPivotCoalesceOpts,
      )
    }
  }
  const daoAnimJoints = [
    daoFestBuild.namedNodes.ceremonialBarrelDrum,
    ...collectChildGroups(daoFestBuild.namedNodes.graduatedBronzeBellRack),
    ...collectChildGroups(daoFestBuild.namedNodes.hangingBrassCymbals),
    ...collectChildGroups(daoFestBuild.namedNodes.redDaoCeremonialArchBanner),
    ...collectChildGroups(daoFestBuild.namedNodes.nocturnalFestivalLanterns),
  ].filter((n): n is THREE.Object3D => Boolean(n))
  for (let i = 0; i < daoAnimJoints.length; i++) {
    coalesceStaticGouacheLeafMeshes(daoAnimJoints[i], {
      ...perPivotCoalesceOpts,
      skipExcludedSubtrees: true,
      flattenStaticSubtree: true,
    })
  }
  for (const bPivot of collectChildGroups(thoCamBuild.namedNodes.drapedBrocadeTextiles)) {
    coalesceStaticGouacheLeafMeshes(bPivot, {
      ...perPivotCoalesceOpts,
      skipExcludedSubtrees: true,
      flattenStaticSubtree: true,
    })
  }
  // Note: async-GLB `tay_watermill_forge.glb` pivot containers (`wheelRotor`, `overshotHardwoodBambooWheel`,
  // `meshedWoodenGearTrainAndShafts`, `verticalFrameSawAndLogCarriage`, `doubleChamberLeatherBellows`,
  // `stoneCoalHearthAndChimney`, `camHelveTripHammerAndAnvil`, `cutawayRoofFrontGroup`) are intentionally
  // omitted here so `pruneEmptyGroups: true` never detaches their empty child animation pivots before GLB hydration.
  for (const pivot of [
    waterwheelNw.namedNodes.wheelRotor,
    waterwheelSe.namedNodes.wheelRotor,
    damHeadworksBuild.namedNodes.radialGateLeaf_0,
    damHeadworksBuild.namedNodes.radialGateLeaf_1,
    damHeadworksBuild.namedNodes.radialGateLeaf_2,
    damHeadworksBuild.namedNodes.radialGateLeaf_3,
    damBuild.namedNodes.radialGateLeaf_0,
    damBuild.namedNodes.radialGateLeaf_1,
    damBuild.namedNodes.radialGateLeaf_2,
    damBuild.namedNodes.radialGateLeaf_3,
  ]) {
    if (!pivot) continue
    const isWaterwheelRotor =
      pivot === waterwheelNw.namedNodes.wheelRotor || pivot === waterwheelSe.namedNodes.wheelRotor
    coalesceStaticGouacheLeafMeshes(pivot, {
      ...perPivotCoalesceOpts,
      skipExcludedSubtrees: true,
      flattenStaticSubtree: true,
      bakeProceduralMapsAndLowEmissive: useMacroArtisanJoints && isWaterwheelRotor,
    })
  }

  // World-level static InstancedMesh deduplication + 320m spatial sector batching across purely
  // synchronous procedural structures (strictly excluding async-GLB hero shells, moored boats, and
  // all animated pivots in `assemblyCoalesceExcludes`). Preserves `setQualityTier` shadow gating!
  const highOnlyShadowBatchGroup = new THREE.Group()
  highOnlyShadowBatchGroup.name = 'NaHangWorldHighOnlyShadowBatches'
  highOnlyShadowBatchGroup.matrixAutoUpdate = false
  highOnlyShadowBatchGroup.updateMatrix()
  root.add(highOnlyShadowBatchGroup)

  const highOnlyShadowRootSet = new Set<THREE.Object3D>([
    hvConductors,
    courtyardPropsGroup,
    groundingCollarsGroup,
    flumeLandingNw,
    flumeLandingSe,
    jarSouth.group,
    beeTeaBuild.group,
    beeMeadowBuild.group,
  ])
  if (jarCafeBuild) highOnlyShadowRootSet.add(jarCafeBuild.group)
  for (let i = 0; i < placedStructures.length; i++) {
    const st = placedStructures[i]
    if (st.category === 'grid_pylon' || Math.hypot(st.worldX, st.worldZ) > 360) {
      highOnlyShadowRootSet.add(st.group)
    }
  }

  const worldBatchableRoots: THREE.Object3D[] = []
  const addBatchableRoot = (obj: THREE.Object3D | undefined | null): void => {
    if (obj) worldBatchableRoots.push(obj)
  }
  for (let i = 0; i < staticStructureGroups.length; i++) {
    addBatchableRoot(staticStructureGroups[i])
  }
  addBatchableRoot(hvConductors)
  addBatchableRoot(groundingCollarsGroup)
  addBatchableRoot(courtyardPropsGroup)
  addBatchableRoot(flumeLandingNw)
  addBatchableRoot(flumeLandingSe)
  addBatchableRoot(fishVig.group)
  addBatchableRoot(pierBuild.group)
  addBatchableRoot(langChaiBuild.group)
  addBatchableRoot(beCaBuild.group)
  addBatchableRoot(waterwheelNw.group)
  addBatchableRoot(waterwheelSe.group)
  addBatchableRoot(jarCafeBuild?.group)
  addBatchableRoot(jarSouth.group)
  addBatchableRoot(cayNeuWest.group)
  addBatchableRoot(cayNeuCamp.group)
  addBatchableRoot(thoCamBuild.group)
  addBatchableRoot(daoFestBuild.group)
  addBatchableRoot(shanTeaBuild.group)
  addBatchableRoot(beeTeaBuild.group)
  addBatchableRoot(beeMeadowBuild.group)

  const worldBatchOpts = {
    excludeObjects: assemblyCoalesceExcludes,
    protectedMaterials,
    sharedUniforms,
    sharedMaterialCache: sharedAssemblyCoalesceMats,
    extraGeometries: assemblyCoalescedGeos,
    extraMaterials: assemblyCoalescedMats,
    replacedGeometries: replacedAssemblyGeos,
    highOnlyShadowParent: highOnlyShadowBatchGroup,
    isHighOnlyShadowRoot: (rt: THREE.Object3D) => highOnlyShadowRootSet.has(rt),
    sectorSizeM: 320,
  }
  mergeStaticInstancedMeshesAcrossRoots(root, worldBatchableRoots, worldBatchOpts)
  batchStaticMeshesBySector(root, worldBatchableRoots, worldBatchOpts)

  // Safely dispose pre-coalesced geometries that are no longer referenced by any live mesh in `root`
  if (replacedAssemblyGeos.size > 0) {
    const liveAssemblyGeos = new Set<THREE.BufferGeometry>()
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        liveAssemblyGeos.add(obj.geometry)
      }
    })
    replacedAssemblyGeos.forEach((g) => {
      if (!liveAssemblyGeos.has(g)) {
        g.dispose()
      }
    })
    replacedAssemblyGeos.clear()
  }

  if (skySys) {
    skySys.registerNocturnalMaterials(nocturnalMaterials, 1.15)
    for (const np of nocturnalPointLights) {
      skySys.registerNocturnalPointLight(np.light, np.maxIntensity)
    }
  }

  const plungeCenter = world.spillwayProfile.plungePoolCenter
  const dxSpill = plungeCenter[0] - weirCenter[0]
  const dzSpill = plungeCenter[1] - weirCenter[1]
  const lenSpill = Math.hypot(dxSpill, dzSpill) || 1
  const uxSpill = dxSpill / lenSpill
  const uzSpill = dzSpill / lenSpill
  const damCrestRoadSamples = world.roads.dam_crest_road?.samples ?? []

  const isStructureFootprint = (x: number, z: number): boolean => {
    // 1. Explicit spillway chute + plunge-pool corridor exclusion (`0` bamboo/trees in whitewater!)
    const relSpillX = x - weirCenter[0]
    const relSpillZ = z - weirCenter[1]
    const sAlongSpill = relSpillX * uxSpill + relSpillZ * uzSpill
    const sLatSpill = Math.abs(-relSpillX * uzSpill + relSpillZ * uxSpill)
    if (sAlongSpill >= -24 && sAlongSpill <= lenSpill + 28 && sLatSpill <= 52) {
      return true
    }

    // 2. Explicit SE CFRD rockfill dam prism & upstream concrete slab exclusion (`knee -> seCrestEnd`)
    const relSeX = x - kneePt[0]
    const relSeZ = z - kneePt[1]
    const sAlongSe = relSeX * uxSe + relSeZ * uzSe
    const sDownSe = -relSeX * uzSe + relSeZ * uxSe // +Z downstream SW, -Z upstream NE
    if (sAlongSe >= -24 && sAlongSe <= distKneeToSe + 18 && sDownSe >= -56 && sDownSe <= 116) {
      return true
    }

    // 3. Explicit NW headworks + intake-to-knee gravity crest + radial knee wedge + Powerhouse intake headwall exclusion
    if (Math.hypot(x - kneePt[0], z - kneePt[1]) <= 60.0) {
      return true
    }
    const relPhX = x - phWorldX
    const relPhZ = z - phWorldZ
    const phCos = Math.cos(phYaw)
    const phSin = Math.sin(phYaw)
    const phLx = relPhX * phCos - relPhZ * phSin
    const phLz = relPhX * phSin + relPhZ * phCos
    if (phLx >= -64.0 && phLx <= 68.0 && phLz >= -56.0 && phLz <= 24.0) {
      return true
    }
    const relConnX = x - weirCenter[0]
    const relConnZ = z - weirCenter[1]
    const dxWeirKnee = kneePt[0] - weirCenter[0]
    const dzWeirKnee = kneePt[1] - weirCenter[1]
    const lenWeirKnee = Math.hypot(dxWeirKnee, dzWeirKnee) || 1
    const sAlongHead = (relConnX * dxWeirKnee + relConnZ * dzWeirKnee) / lenWeirKnee
    const sPerpHead = Math.abs((-relConnX * dzWeirKnee + relConnZ * dxWeirKnee) / lenWeirKnee)
    if (sAlongHead >= -52 && sAlongHead <= lenWeirKnee + 18 && sPerpHead <= 64) {
      return true
    }

    // 4. Explicit 16.0m exclusion around EVERY 220kV steel lattice pylon AND 8.2m half-width beneath overhead takeoff spans!
    for (let i = 0; i < pylonPoses.length; i++) {
      const py = pylonPoses[i]
      const dxP = x - py.x
      const dzP = z - py.z
      if (dxP * dxP + dzP * dzP <= 16.0 * 16.0) {
        return true
      }
    }
    for (let i = 0; i < gridSpanPointsXZ.length - 1; i++) {
      const [ax, az] = gridSpanPointsXZ[i]
      const [bx, bz] = gridSpanPointsXZ[i + 1]
      if (distSqToSegmentXZ(x, z, ax, az, bx, bz) <= 8.2 * 8.2) {
        return true
      }
    }

    // 5. Explicit >= 14.5m exclusion along `world.damCrestPolyline` & `dam_crest_road` (`0` grass/shrubs on dam road!)
    for (let i = 0; i < world.damCrestPolyline.length - 1; i++) {
      const [ax, az] = world.damCrestPolyline[i]
      const [bx, bz] = world.damCrestPolyline[i + 1]
      if (distSqToSegmentXZ(x, z, ax, az, bx, bz) <= 15.0 * 15.0) {
        return true
      }
    }
    for (let i = 0; i < damCrestRoadSamples.length - 1; i += 2) {
      const s0 = damCrestRoadSamples[i]
      const s1 = damCrestRoadSamples[Math.min(damCrestRoadSamples.length - 1, i + 2)]
      if (distSqToSegmentXZ(x, z, s0.x, s0.z, s1.x, s1.z) <= 14.8 * 14.8) {
        return true
      }
    }

    // 6. Explicit 100% exclusion of ALL `courtyardOverlays` ellipses (looms, drying racks, Cây Nêu, Dao bells, Rượu men lá!)
    for (let i = 0; i < courtyardOverlays.length; i++) {
      const cy = courtyardOverlays[i]
      const dxC = x - cy.center[0]
      const dzC = z - cy.center[1]
      const rx = cy.radiiM[0] + 2.0
      const rz = cy.radiiM[1] + 2.0
      if (Math.abs(dxC) > rx + 2.0 && Math.abs(dzC) > rz + 2.0) continue
      const rot = cy.rotationRad ?? 0
      const c = Math.cos(rot)
      const s = Math.sin(rot)
      const lx = dxC * c - dzC * s
      const lz = dxC * s + dzC * c
      if ((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1.0) {
        return true
      }
    }

    // 6b. Explicit 3.5m flora/boulder exclusion pads around Artisan #0 (Hát Then), Artisan #5 (flute child),
    // and `tay_watermill_stream_weir_pool` so trees/bamboo never clip artisans or grow inside the weir pool!
    for (let i = 0; i < artisanAndWeirExclusionZones.length; i++) {
      const ez = artisanAndWeirExclusionZones[i]
      const dxE = x - ez.x
      const dzE = z - ez.z
      if (dxE * dxE + dzE * dzE <= ez.radiusM * ez.radiusM) {
        return true
      }
    }

    // 7. Both waterwheel bamboo irrigation flume & riverbank stone basin corridors
    if (
      distSqToSegmentXZ(x, z, wwNwPlace.x, wwNwPlace.z, wwNwPlace.basinWorldX, wwNwPlace.basinWorldZ) <= 5.0 * 5.0 ||
      distSqToSegmentXZ(x, z, wwSePlace.x, wwSePlace.z, wwSePlace.basinWorldX, wwSePlace.basinWorldZ) <= 5.0 * 5.0
    ) {
      return true
    }

    // 8. All assembled terrestrial & civil water structures (skipping only small moored boats)
    for (let i = 0; i < placedStructures.length; i++) {
      const st = placedStructures[i]
      if (st.category === 'moored_vessel') continue
      if (st.id === 'cfrd_dam_nw_headworks' || st.id === 'cfrd_dam_spillway') continue
      const dx = x - st.worldX
      const dz = z - st.worldZ
      const cos = Math.cos(st.yawRad)
      const sin = Math.sin(st.yawRad)
      const lx = Math.abs(dx * cos - dz * sin)
      const lz = Math.abs(dx * sin + dz * cos)
      if (lx <= st.footprintM[0] * 0.56 + 4.5 && lz <= st.footprintM[1] * 0.56 + 4.5) {
        return true
      }
    }
    return false
  }

  const craftArtisanMap = new Map<string, CraftArtisanInstance>()
  for (let i = 0; i < craftArtisans.length; i++) {
    craftArtisanMap.set(craftArtisans[i].id, craftArtisans[i])
  }

  const getCraftArtisanById = (id: string): CraftArtisanInstance | undefined =>
    craftArtisanMap.get(id)

  const pickCraftArtisanAtNDC = (
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist = 0.068,
  ): CraftArtisanInstance | null => {
    let best: CraftArtisanInstance | null = null
    let bestD2 = maxNdcDist * maxNdcDist
    for (let i = 0; i < craftArtisans.length; i++) {
      const ca = craftArtisans[i]
      if (!ca.group.visible) continue
      ca.group.updateWorldMatrix(true, false)
      _artisanPickWorldPos.setFromMatrixPosition(ca.group.matrixWorld)
      _pickProj
        .set(_artisanPickWorldPos.x, _artisanPickWorldPos.y + 1.05, _artisanPickWorldPos.z)
        .project(camera)
      if (_pickProj.z < -1 || _pickProj.z > 1) continue
      const dx = _pickProj.x - ndcX
      const dy = _pickProj.y - ndcY
      const d2 = dx * dx + dy * dy
      if (d2 < bestD2) {
        bestD2 = d2
        best = ca
      }
    }
    return best
  }

  const pickLandmarkAtNDC = (
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist = 0.085,
  ): LandmarkAnchor | null => {
    let best: LandmarkAnchor | null = null
    let bestD2 = maxNdcDist * maxNdcDist
    for (const lm of Object.values(world.landmarks)) {
      _pickProj.set(lm.x, lm.y + 4.5, lm.z).project(camera)
      if (_pickProj.z < -1 || _pickProj.z > 1) continue
      const dx = _pickProj.x - ndcX
      const dy = _pickProj.y - ndcY
      const d2 = dx * dx + dy * dy
      if (d2 < bestD2) {
        bestD2 = d2
        best = lm
      }
    }
    return best
  }

  const dispose = (): void => {
    powerhouseBuild.group.userData.__powerhouseDisposed = true
    damHeadworksBuild.group.userData.__damDisposed = true
    damBuild.group.userData.__damDisposed = true
    watermillForgeBuild.dispose()
    distilleryBuild.dispose()
    disposeHydratedGlbClone(
      powerhouseBuild.group.userData.__powerhouseGlbShell as THREE.Object3D | undefined,
    )
    disposeHydratedGlbClone(
      damHeadworksBuild.group.userData.__damGlbClone as THREE.Object3D | undefined,
    )
    disposeHydratedGlbClone(damBuild.group.userData.__damGlbClone as THREE.Object3D | undefined)
    for (let i = 0; i < artisanDisposers.length; i++) {
      artisanDisposers[i]()
    }
    craftArtisanMap.clear()
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    root.traverse((obj) => {
      let cur: THREE.Object3D | null = obj
      while (cur) {
        if (cur.userData?.__ghibliSharedPrototypeClone || cur.userData?.__ghibliHydratedNode) {
          return
        }
        cur = cur.parent
      }
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry)
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mList) {
          if (m && !m.userData?.__ghibliSharedPaletteMat) materials.add(m)
        }
      }
    })
    for (let i = 0; i < assemblySkeletons.length; i++) {
      assemblySkeletons[i].dispose()
    }
    assemblySkeletons.length = 0
    for (let i = 0; i < assemblyCoalescedGeos.length; i++) geometries.add(assemblyCoalescedGeos[i])
    for (let i = 0; i < assemblyCoalescedMats.length; i++) materials.add(assemblyCoalescedMats[i])
    for (const g of geometries) g.dispose()
    for (const m of materials) m.dispose()
    root.clear()
    if (root.parent) root.parent.remove(root)
  }

  let currentQualityTier: RenderQualityTier = options.qualityTier ?? 'high'
  const isCaptureMode = Boolean(options.isCaptureMode)

  const applyShadowGate = (target: THREE.Object3D, allowShadow: boolean): void => {
    target.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.userData.__baseCastShadow === undefined) {
          obj.userData.__baseCastShadow = obj.castShadow
        }
        obj.castShadow = allowShadow ? Boolean(obj.userData.__baseCastShadow) : false
      }
    })
  }

  const setQualityTier = (tier: RenderQualityTier): void => {
    currentQualityTier = tier
    const allowHighShadows = tier === 'high'
    for (let i = 0; i < craftArtisanRigs.length; i++) {
      applyShadowGate(craftArtisanRigs[i].group, allowHighShadows)
    }
    applyShadowGate(hvConductors, allowHighShadows)
    applyShadowGate(courtyardPropsGroup, allowHighShadows)
    applyShadowGate(groundingCollarsGroup, allowHighShadows)
    applyShadowGate(flumeLandingNw, allowHighShadows)
    applyShadowGate(flumeLandingSe, allowHighShadows)
    if (jarCafeBuild) {
      applyShadowGate(jarCafeBuild.group, allowHighShadows)
    }
    applyShadowGate(jarSouth.group, allowHighShadows)
    applyShadowGate(beeTeaBuild.group, allowHighShadows)
    applyShadowGate(beeMeadowBuild.group, allowHighShadows)
    applyShadowGate(highOnlyShadowBatchGroup, allowHighShadows)
    for (let i = 0; i < placedStructures.length; i++) {
      const st = placedStructures[i]
      if (st.category === 'grid_pylon' || Math.hypot(st.worldX, st.worldZ) > 360) {
        applyShadowGate(st.group, allowHighShadows)
      }
    }
  }
  setQualityTier(currentQualityTier)

  const ARTISAN_THROTTLE_DIST_SQ_M = 180 * 180
  const WATERMILL_THROTTLE_DIST_SQ_M = 220 * 220
  const _tmpWatermillPos = new THREE.Vector3()
  const _tmpPowerhousePos = new THREE.Vector3(phLm.x, phLm.y, phLm.z)
  let artisanFrameCounter = 0
  let watermillAccumDt = 0

  const powerhouseInteriorNodes: THREE.Object3D[] = [
    powerhouseBuild.namedNodes.unitRotor_0,
    powerhouseBuild.namedNodes.unitRotor_1,
    powerhouseBuild.namedNodes.unitRotor_2,
    powerhouseBuild.namedNodes.indoorBridgeCraneGroup,
    ...(phRig?.unitRotors ?? []),
  ].filter((n): n is THREE.Object3D => Boolean(n))
  const watermillInteriorNodes: THREE.Object3D[] = [
    watermillForgeBuild.namedNodes.meshedWoodenGearTrainAndShafts,
    watermillForgeBuild.namedNodes.verticalFrameSawAndLogCarriage,
    watermillForgeBuild.namedNodes.doubleChamberLeatherBellows,
    watermillForgeBuild.namedNodes.camHelveTripHammerAndAnvil,
  ].filter((n): n is THREE.Object3D => Boolean(n))

  const update = (dt: number, elapsed: number, cameraPos?: THREE.Vector3): void => {
    const snap = mechanics.step(dt)
    const cutawayClosed = snap.cutawayAmount01 <= 0.005
    if (!cameraPos) {
      watermillAccumDt = 0
      watermillForgeBuild.updateMechanics(dt, elapsed, snap)
      for (let i = 0; i < powerhouseInteriorNodes.length; i++) powerhouseInteriorNodes[i].visible = true
      for (let i = 0; i < watermillInteriorNodes.length; i++) watermillInteriorNodes[i].visible = true
    } else {
      watermillForgeBuild.group.getWorldPosition(_tmpWatermillPos)
      const wmDistSq = _tmpWatermillPos.distanceToSquared(cameraPos)
      const showWmInterior = isCaptureMode || !cutawayClosed || wmDistSq <= 110 * 110
      for (let i = 0; i < watermillInteriorNodes.length; i++) {
        watermillInteriorNodes[i].visible = showWmInterior
      }
      if (wmDistSq <= WATERMILL_THROTTLE_DIST_SQ_M) {
        const stepDt = watermillAccumDt > 0 ? Math.min(0.1, dt + watermillAccumDt) : dt
        watermillAccumDt = 0
        watermillForgeBuild.updateMechanics(stepDt, elapsed, snap)
      } else {
        watermillAccumDt += dt
        if ((artisanFrameCounter & 3) === 0) {
          const stepDt = Math.min(0.1, watermillAccumDt)
          watermillAccumDt = 0
          watermillForgeBuild.updateMechanics(stepDt, elapsed, snap)
        }
      }

      const phDistSq = _tmpPowerhousePos.distanceToSquared(cameraPos)
      const showPhInterior = isCaptureMode || !cutawayClosed || phDistSq <= 65 * 65
      for (let i = 0; i < powerhouseInteriorNodes.length; i++) {
        powerhouseInteriorNodes[i].visible = showPhInterior
      }
    }
    setDamRadialGateOpening(damBuild, snap.damGateLift01)
    updatePowerhouseMechanics(powerhouseBuild, snap.turbineAngleRad, snap.cutawayAmount01)
    waterwheelNw.setRiverFlowFactor?.(snap.riverWheelSpeedFactor)
    waterwheelSe.setRiverFlowFactor?.(snap.riverWheelSpeedFactor)
    waterSys?.setSpillwayFlowRate(0.05 + 0.92 * snap.spillwayDischarge01)

    for (let i = 0; i < animatedUpdaters.length; i++) {
      animatedUpdaters[i](dt, elapsed)
    }

    const artisanCullSq = isCaptureMode
      ? 420 * 420
      : currentQualityTier === 'high'
        ? 165 * 165
        : currentQualityTier === 'balanced'
          ? 80 * 80
          : 68 * 68
    for (let i = 0; i < artisanUpdaters.length; i++) {
      const entry = artisanUpdaters[i]
      if (!cameraPos) {
        entry.group.visible = true
        entry.update(dt, elapsed)
        continue
      }
      entry.group.getWorldPosition(entry.worldPos)
      const distSq = entry.worldPos.distanceToSquared(cameraPos)
      if (distSq > artisanCullSq) {
        entry.group.visible = false
        entry.accumDt = 0
        continue
      }
      entry.group.visible = true
      if (distSq <= ARTISAN_THROTTLE_DIST_SQ_M) {
        const stepDt = entry.accumDt > 0 ? Math.min(0.1, dt + entry.accumDt) : dt
        entry.accumDt = 0
        entry.update(stepDt, elapsed)
      } else {
        entry.accumDt += dt
        if (((artisanFrameCounter + entry.phase) & 3) === 0) {
          const stepDt = Math.min(0.1, entry.accumDt)
          entry.accumDt = 0
          entry.update(stepDt, elapsed)
        }
      }
    }
    artisanFrameCounter = (artisanFrameCounter + 1) | 0
  }

  const waterwheelIrrigationOutlets: ReadonlyArray<WaterwheelIrrigationOutletSpec> = [
    {
      id: 'tay_waterwheel_se_cafe',
      wheelXZ: [wwSePlace.x, wwSePlace.z],
      basinXZ: [wwSePlace.basinWorldX, wwSePlace.basinWorldZ],
      paddySpoutXZ: [wwSePlace.paddySpoutWorldX, wwSePlace.paddySpoutWorldZ],
      shoreDirXZ: [Math.sin(wwSePlace.yawRad), Math.cos(wwSePlace.yawRad)],
    },
    {
      id: 'tay_waterwheel_nw_bank',
      wheelXZ: [wwNwPlace.x, wwNwPlace.z],
      basinXZ: [wwNwPlace.basinWorldX, wwNwPlace.basinWorldZ],
      paddySpoutXZ: [wwNwPlace.paddySpoutWorldX, wwNwPlace.paddySpoutWorldZ],
      shoreDirXZ: [Math.sin(wwNwPlace.yawRad), Math.cos(wwNwPlace.yawRad)],
    },
  ]

  return {
    group: root,
    placedStructures,
    placedColliders,
    walkableDecks,
    waterwheelIrrigationOutlets,
    craftArtisans,
    mechanics,
    watermillForgeBuild,
    damBuild,
    powerhouseBuild,
    substationBuild,
    bridgeBuild,
    spillwayProfileSpec,
    roadOverlays,
    courtyardOverlays,
    meadowClearings,
    nocturnalMaterials,
    nocturnalPointLights,
    update,
    setQualityTier,
    isStructureFootprint,
    getCraftArtisanById,
    pickCraftArtisanAtNDC,
    pickLandmarkAtNDC,
    dispose,
  }
}
