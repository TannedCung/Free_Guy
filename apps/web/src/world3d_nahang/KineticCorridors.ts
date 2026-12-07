/**
 * Na Hang Hydroelectric Dam & Tày Valley — Phase 5A & 5B Concentrated Kinetic Corridors
 * & World-Space Ecological Animal Movement (`KineticCorridors.ts`)
 *
 * Concentrates `>= 85%` (~98%) of all dynamic environmental & wildlife life into the 4 primary focal zones:
 *  1. `dam_spillway_grid` — Upstream reservoir cruisers, dam-crest scooters, spillway-updraft thermal bird flock
 *  2. `bridge_pier_waterfront` — `Hào Nam` cove cruisers/sampans, cove stream ducks, burst-and-coast carp & `Cá Lăng`
 *  3. `town_cafe_promenade` — `QL279` scooters, Sông Gâm sampans, stealth-stalking shore egrets, Tày buffalo/dog herd,
 *     foraging mother-hen + chicks, dabbling stream ducks, `Voọc Mũi Hếch` hillside troop & `Papilio paris` butterflies
 *  4. `camping_meadow_overlook` — Meadow buffalo/calf/dog herd, `Voọc Mũi Hếch` karst overlook troop, foraging poultry,
 *     stealth-wading shore egrets, cliff-thermal soaring egret flock, Sông Gâm fish school & meadow butterflies
 *
 * Strictly zero per-frame heap allocations inside `update(dtSec, elapsedSec)`, arc-length parameterized
 * `THREE.CatmullRomCurve3(..., true, 'centripetal')` routes with corner fillets, frame-rate-independent
 * exponential damping `1 - Math.exp(-stiffness * dt)`, and 100% Kazuo Oga matte gouache materials.
 */
import * as THREE from 'three'
import rawKineticCorridors from '@regions/na_hang/kinetic_corridors.json' with { type: 'json' }
import type { NaHangWorldModel, Vec2XZ } from './core/worldTypes'
import {
  bindSharedGhibliUniforms,
  createGhibliGouacheMaterial,
  enforceGhibliGouacheMaterial,
  getSharedGhibliNoiseLutTexture,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from './GhibliMaterials'
import {
  coalesceBelowJoints,
  coalesceRigToSkinnedMeshes,
  coalesceStaticGouacheLeafMeshes,
  collectCharacterJointRoots,
} from './GhibliMeshCoalescer'
import {
  disposeHydratedGlbClone,
  findGlbNodeByName,
  getSharedGlbAssetRegistry,
  GHIBLI_KIT_BASE_URL,
  mountGlbNodeAtPivot,
  type SharedGlbAssetRegistry,
} from './SharedGlbAssetRegistry'
import {
  createAaaAnimationController,
  resolveAaaCastGlbUrlForSpec,
  type AaaAnimationController,
} from './AaaGlbRuntime'
import {
  createVrmCharacterAdapter,
  RED_DAO_HERO_SPEC,
  type VrmCharacterAdapter,
} from './character_studio/VrmCharacterAdapter'
import type { StudioMotionParams } from './character_studio/CharacterStudioContracts'
import type { RenderQualityTier } from '../utils/renderQuality'
import type { SkyAndLightingSystem } from './SkyAndLighting'
import type { CorridorFocalId } from './AgentAvatar3D'
import {
  enforceFaunaGouache,
  type AvianAnatomicalLeg,
  type AvianStudioRig,
  type AvianWingChain,
  type BurstAndCoastFishMemberState,
  type ButterflyLepidopteraRig,
  type CarangiformFishRig,
  type QuadrupedStudioRig,
  type ThermalBirdFlockMemberState,
} from './fauna_studio/FaunaStudioContracts'
import {
  createBurstAndCoastFishMemberState,
  createThermalBirdMemberState,
  stepSingleBurstAndCoastFishZeroGC,
  stepThermalBirdFlockZeroGC,
  type BurstAndCoastFishStepParams,
  type ThermalBirdFlockStepParams,
} from './fauna_studio/FaunaMovementEcology'
import { createNaHangTourBoatGroup } from './objects/FloatingVillageAndBoats'
import {
  createArticulatedScooterRiderGroup,
  type ArticulatedScooterRiderResult,
} from './objects/GhibliCharacterRig'
import {
  createNaHangMammalHerdPack,
  createTonkinMonkeyCanopyTroop,
  type BacHaVillageDogRigResult,
  type NaHangMammalHerdPackResult,
  type TonkinMonkeyCanopyTroopResult,
  type WaterBuffaloRigResult,
} from './objects/NaHangMammals'
import {
  createHighlandChickenFlockGroup,
  createSculptedWhiteEgretRig,
  createSinuousRiverFishSchoolGroup,
  createSoaringEgretBirdRig,
  createStreamDuckFlockGroup,
  createSwallowtailButterflySwarmGroup,
  type HighlandChickenFlockResult,
  type SculptedWhiteEgretRig,
  type SinuousRiverFishSchoolResult,
  type SoaringEgretBirdRig,
  type StreamDuckFlockResult,
  type SwallowtailButterflySwarmResult,
} from './objects/NaHangBirdsAndFauna'

export interface KineticAuditStats {
  totalDynamicEntities: number
  focalZoneEntities: number
  concentrationRatio: number
  countsByCategory: {
    boats: number
    scooters: number
    carp: number
    egrets: number
    birds: number
    mammals?: number
    poultry?: number
    ducks?: number
    butterflies?: number
  }
  countsByFocalZone: Record<CorridorFocalId | 'background', number>
}

/** Forward spline lookahead distance (`7.5m`) within which road scooters brake smoothly and sound a gentle horn */
export const SCOOTER_YIELD_LOOKAHEAD_M = 7.5

export interface KineticCorridorsOptions {
  world: NaHangWorldModel
  sampleGroundY?: (x: number, z: number, refY?: number) => number
  getPlayerPosition?: (out: THREE.Vector3) => boolean
  isRoadPointBlocked?: (x: number, z: number, radiusM: number) => boolean
  onScooterYieldHorn?: (scooterId: string, x: number, y: number, z: number) => void
  sharedUniforms?: GhibliShaderUniforms
  glbRegistry?: SharedGlbAssetRegistry
  skySys?: SkyAndLightingSystem
  qualityTier?: RenderQualityTier
  isCaptureMode?: boolean
  showDebugRoutes?: boolean
}

export interface KineticObstacleCircle {
  readonly id: string
  readonly tag: 'scooter' | 'buffalo' | 'dog'
  x: number
  y: number
  z: number
  readonly radiusM: number
}

export interface StaticCircleObstacleSpec {
  id: string
  x: number
  z: number
  radiusM: number
  bottomY: number
  topY: number
  tag: string
}

export interface KineticAcousticBoatView {
  readonly id: string
  readonly variant: 'hao_nam_cruiser' | 'wooden_sampan'
  readonly root: THREE.Object3D
  readonly speedMps: number
  readonly getYawRad: () => number
}

export interface KineticAcousticScooterView {
  readonly id: string
  readonly root: THREE.Object3D
  readonly speedMps: number
  readonly baseSpeedMps?: number
  readonly speedFactor?: number
  readonly hornActive?: boolean
  readonly getYawRad: () => number
  readonly consumeHornTrigger?: () => boolean
}

export interface KineticAcousticBirdView {
  readonly id: string
  readonly focalZone: CorridorFocalId
  readonly root: THREE.Object3D
  readonly speedMps: number
  readonly getYawRad: () => number
}

export interface KineticAcousticStaticClusterView {
  readonly id: string
  readonly focalZone: CorridorFocalId | 'background'
  readonly root: THREE.Object3D
}

export interface KineticAcousticEntities {
  readonly boats: ReadonlyArray<KineticAcousticBoatView>
  readonly scooters: ReadonlyArray<KineticAcousticScooterView>
  readonly soaringBirds: ReadonlyArray<KineticAcousticBirdView>
  readonly wadingEgrets: ReadonlyArray<KineticAcousticStaticClusterView>
  readonly buffaloes: ReadonlyArray<KineticAcousticStaticClusterView>
  readonly dogs: ReadonlyArray<KineticAcousticStaticClusterView>
  readonly chickenFlocks: ReadonlyArray<KineticAcousticStaticClusterView>
  readonly duckFlocks: ReadonlyArray<KineticAcousticStaticClusterView>
  readonly fishSchools: ReadonlyArray<KineticAcousticStaticClusterView>
  readonly monkeyTroops?: ReadonlyArray<KineticAcousticStaticClusterView>
}

export interface KineticCorridorsSystem {
  readonly group: THREE.Group
  readonly nocturnalMaterials: ReadonlyArray<THREE.MeshStandardMaterial>
  readonly acousticEntities: KineticAcousticEntities
  update(
    dtSec: number,
    elapsedSec: number,
    cameraPos?: THREE.Vector3,
    headlessOnly?: boolean,
  ): void
  /** Returns live zero-GC circle obstacles for scooters, water buffaloes & village dogs */
  getDynamicObstacles(): ReadonlyArray<KineticObstacleCircle>
  /** Triggers an enthusiastic tail-wag / playful hop (`Chó Bắc Hà`) or head-nod (`Trâu Bản`) by fauna ID */
  triggerFaunaInteraction(id: string): boolean
  /** Triggers fauna reaction on the closest `Trâu Bản` or `Chó Bắc Hà` within `radiusM` (`5.0m` default) */
  triggerFaunaInteractionNear(x: number, z: number, radiusM?: number): string | null
  setDebugRoutesVisible(visible: boolean): void
  setQualityTier?(tier: RenderQualityTier): void
  getKineticAuditStats(): KineticAuditStats
  dispose(): void
}

interface MutableAcousticBirdView {
  readonly id: string
  readonly focalZone: CorridorFocalId
  readonly root: THREE.Object3D
  speedMps: number
  readonly getYawRad: () => number
}

// Pre-allocated scratch math objects — ZERO heap allocations inside `update(dtSec, elapsedSec)`!
const _ptA = new THREE.Vector3()
const _ptB = new THREE.Vector3()
const _ptC = new THREE.Vector3()
const _tanA = new THREE.Vector3()
const _tanB = new THREE.Vector3()
const _playerPos = new THREE.Vector3()
const _laneProbePt = new THREE.Vector3()
const _fishPos = new THREE.Vector3()
const _fishEuler = new THREE.Euler()
const _fishQuat = new THREE.Quaternion()
const _fishScale = new THREE.Vector3()
const _fishMat4 = new THREE.Matrix4()
const _instMat4 = new THREE.Matrix4()
const _instPos = new THREE.Vector3()
const _instQuat = new THREE.Quaternion()
const _instScale = new THREE.Vector3()

const _boatCrewMotionParams: StudioMotionParams = {
  stridePhaseRad: 0,
  gaitBlend: 0,
  elapsedSec: 0,
  dt: 1 / 60,
  gust: 0.25,
  gazeYawRad: 0,
  gazePitchRad: 0,
  turnRateRadPerSec: 0,
  activityPose: 'seated_rest',
  activityPhase: 0,
  talkIntensity: 0,
}

/**
 * Extracts static trunk, bamboo clump, or boulder circle colliders from `InstancedMesh` hierarchies
 * (e.g. `foliageSys.group`) at startup so characters smoothly slide around major tree trunks & boulders.
 */
export function extractStaticTrunkAndBoulderCircles(
  root: THREE.Object3D,
  options?: { minRadiusM?: number; maxRadiusM?: number; tag?: string },
): StaticCircleObstacleSpec[] {
  const minR = options?.minRadiusM ?? 0.28
  const maxR = options?.maxRadiusM ?? 2.6
  const defaultTag = options?.tag ?? 'tree_trunk'
  const out: StaticCircleObstacleSpec[] = []
  root.updateMatrixWorld(true)

  let meshCounter = 0
  root.traverse((obj) => {
    if (!(obj instanceof THREE.InstancedMesh)) return
    const lname = obj.name.toLowerCase()
    const isTrunkOrBoulder =
      lname.includes('trunk') ||
      lname.includes('culm') ||
      lname.includes('stem') ||
      lname.includes('boulder') ||
      lname.includes('rock')
    if (!isTrunkOrBoulder && obj.name.length > 0) return

    obj.geometry.computeBoundingBox()
    const bbox = obj.geometry.boundingBox
    const baseHalfW = bbox ? Math.max(0.18, (bbox.max.x - bbox.min.x) * 0.24) : 0.34
    const baseHeight = bbox ? Math.max(1.8, bbox.max.y - bbox.min.y) : 4.2
    const tag = lname.includes('boulder') || lname.includes('rock') ? 'boulder' : defaultTag
    const count = obj.count

    for (let i = 0; i < count; i++) {
      obj.getMatrixAt(i, _instMat4)
      _instMat4.multiplyMatrices(obj.matrixWorld, _instMat4)
      _instMat4.decompose(_instPos, _instQuat, _instScale)
      const horizScale = Math.max(Math.abs(_instScale.x), Math.abs(_instScale.z))
      const radiusM = THREE.MathUtils.clamp(baseHalfW * horizScale, minR, maxR)
      if (radiusM < minR) continue
      out.push({
        id: `${obj.name || `inst_${meshCounter}`}_${i}`,
        x: _instPos.x,
        z: _instPos.z,
        radiusM,
        bottomY: _instPos.y - 0.5,
        topY: _instPos.y + baseHeight * Math.abs(_instScale.y),
        tag,
      })
    }
    meshCounter++
  })

  return out
}

function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  const alpha = 1.0 - Math.exp(-stiffness * dt)
  return current + (target - current) * alpha
}

function expDampAngle(currentRad: number, targetRad: number, stiffness: number, dt: number): number {
  let diff = ((targetRad - currentRad + Math.PI) % (Math.PI * 2)) - Math.PI
  if (diff < -Math.PI) diff += Math.PI * 2
  return currentRad + diff * (1.0 - Math.exp(-stiffness * dt))
}

function sampleClosedCurveTangentAndCurvatureZeroGC(
  curve: THREE.CatmullRomCurve3,
  u: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3,
): number {
  const eps = 0.0035
  const u1 = ((u % 1.0) + 1.0) % 1.0
  const u0 = (u1 - eps + 1.0) % 1.0
  const u2 = (u1 + eps) % 1.0
  curve.getPointAt(u0, _ptA)
  curve.getPointAt(u1, outPos)
  curve.getPointAt(u2, _ptC)

  _tanA.subVectors(outPos, _ptA)
  _tanB.subVectors(_ptC, outPos)
  const lenA = _tanA.length() || 1e-5
  const lenB = _tanB.length() || 1e-5
  _tanA.divideScalar(lenA)
  _tanB.divideScalar(lenB)

  outTan.subVectors(_ptC, _ptA)
  const chordLen = outTan.length() || 1e-5
  outTan.divideScalar(chordLen)

  // Signed 2D horizontal turning curvature (1/m)
  const crossY = _tanA.z * _tanB.x - _tanA.x * _tanB.z
  return crossY / Math.max(0.5, 0.5 * (lenA + lenB))
}

/**
 * Applies quadratic Bezier corner fillets at interior vertices of a 2D `[x, z]` loop
 * so trajectories never exhibit sharp C^0 kinks at road or waterway turns.
 */
function filletClosedLoopXZ(points: ReadonlyArray<Vec2XZ>, filletRadiusM: number): Vec2XZ[] {
  const n = points.length
  if (n < 3) return [...points]
  const out: Vec2XZ[] = []
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n]
    const curr = points[i]
    const next = points[(i + 1) % n]
    const vInX = prev[0] - curr[0]
    const vInZ = prev[1] - curr[1]
    const vOutX = next[0] - curr[0]
    const vOutZ = next[1] - curr[1]
    const lenIn = Math.hypot(vInX, vInZ)
    const lenOut = Math.hypot(vOutX, vOutZ)
    if (lenIn < 1.0 || lenOut < 1.0) {
      out.push(curr)
      continue
    }
    const r = Math.min(filletRadiusM, lenIn * 0.36, lenOut * 0.36)
    const pStart: Vec2XZ = [curr[0] + (vInX / lenIn) * r, curr[1] + (vInZ / lenIn) * r]
    const pEnd: Vec2XZ = [curr[0] + (vOutX / lenOut) * r, curr[1] + (vOutZ / lenOut) * r]
    for (let s = 0; s <= 3; s++) {
      const t = s / 3
      const omt = 1 - t
      out.push([
        omt * omt * pStart[0] + 2 * omt * t * curr[0] + t * t * pEnd[0],
        omt * omt * pStart[1] + 2 * omt * t * curr[1] + t * t * pEnd[1],
      ])
    }
  }
  return out
}

/**
 * Converts an open road sample slice into a smooth closed two-way right-hand-traffic loop
 * with rounded turnaround bulbs at both ends (zero 180-degree instant flips).
 */
function buildTwoWayRoadLoopCurve(
  world: NaHangWorldModel,
  rawPoints: ReadonlyArray<Vec2XZ>,
  laneOffsetM: number,
  filletRadiusM: number,
  sampleGroundY?: (x: number, z: number, refY?: number) => number,
): { curve: THREE.CatmullRomCurve3; lengthM: number } {
  const forwardPts: Vec2XZ[] = []
  const returnPts: Vec2XZ[] = []
  const n = rawPoints.length
  for (let i = 0; i < n; i++) {
    const p0 = rawPoints[Math.max(0, i - 1)]
    const p1 = rawPoints[Math.min(n - 1, i + 1)]
    const dx = p1[0] - p0[0]
    const dz = p1[1] - p0[1]
    const l = Math.hypot(dx, dz) || 1
    // Right-hand normal in XZ (+X East, +Z South): (-dz/l, dx/l)
    const rx = -dz / l
    const rz = dx / l
    forwardPts.push([rawPoints[i][0] + rx * laneOffsetM, rawPoints[i][1] + rz * laneOffsetM])
    returnPts.push([rawPoints[i][0] - rx * laneOffsetM, rawPoints[i][1] - rz * laneOffsetM])
  }

  // Smooth semicircular turnaround teardrops at end & start
  const endA = rawPoints[n - 1]
  const endPrev = rawPoints[Math.max(0, n - 2)]
  const edx = (endA[0] - endPrev[0]) / (Math.hypot(endA[0] - endPrev[0], endA[1] - endPrev[1]) || 1)
  const edz = (endA[1] - endPrev[1]) / (Math.hypot(endA[0] - endPrev[0], endA[1] - endPrev[1]) || 1)

  const startA = rawPoints[0]
  const startNext = rawPoints[Math.min(n - 1, 1)]
  const sdx = (startA[0] - startNext[0]) / (Math.hypot(startA[0] - startNext[0], startA[1] - startNext[1]) || 1)
  const sdz = (startA[1] - startNext[1]) / (Math.hypot(startA[0] - startNext[0], startA[1] - startNext[1]) || 1)

  const loop2D: Vec2XZ[] = [
    ...forwardPts,
    [endA[0] + edx * (laneOffsetM * 1.8), endA[1] + edz * (laneOffsetM * 1.8)],
    ...returnPts.reverse(),
    [startA[0] + sdx * (laneOffsetM * 1.8), startA[1] + sdz * (laneOffsetM * 1.8)],
  ]

  const filleted = filletClosedLoopXZ(loop2D, filletRadiusM)
  const getH = (x: number, z: number): number =>
    sampleGroundY ? sampleGroundY(x, z) : world.getWalkableHeight(x, z)
  const pts3D = filleted.map(([x, z]) => new THREE.Vector3(x, getH(x, z), z))
  const curve = new THREE.CatmullRomCurve3(pts3D, true, 'centripetal')
  curve.arcLengthDivisions = Math.max(240, pts3D.length * 10)
  curve.updateArcLengths()
  return { curve, lengthM: Math.max(20, curve.getLength()) }
}

/**
 * Projects every waypoint of a water loop strictly into valid water (`isWater(x, z) && depth >= minDepth`).
 */
function buildValidatedWaterLoopCurve(
  world: NaHangWorldModel,
  seedWaypoints: ReadonlyArray<Vec2XZ>,
  waterY: number,
  isWaterFn: (x: number, z: number) => boolean,
  minDepthM: number,
): { curve: THREE.CatmullRomCurve3; lengthM: number } {
  const safePts: Vec2XZ[] = seedWaypoints.map(([wx, wz]) => {
    const cx = THREE.MathUtils.clamp(wx, -world.HALF_WORLD_W + 28, world.HALF_WORLD_W - 28)
    const cz = THREE.MathUtils.clamp(wz, -world.HALF_WORLD_D + 28, world.HALF_WORLD_D - 28)
    if (isWaterFn(cx, cz) && world.getWaterDepth(cx, cz) >= minDepthM) {
      return [cx, cz]
    }
    for (let r = 8; r <= 140; r += 8) {
      for (let k = 0; k < 24; k++) {
        const ang = (k / 24) * Math.PI * 2
        const tx = THREE.MathUtils.clamp(cx + Math.cos(ang) * r, -world.HALF_WORLD_W + 28, world.HALF_WORLD_W - 28)
        const tz = THREE.MathUtils.clamp(cz + Math.sin(ang) * r, -world.HALF_WORLD_D + 28, world.HALF_WORLD_D - 28)
        if (isWaterFn(tx, tz) && world.getWaterDepth(tx, tz) >= minDepthM) {
          return [tx, tz]
        }
      }
    }
    return [cx, cz]
  })

  const filleted = filletClosedLoopXZ(safePts, 14.0)
  const pts3D = filleted.map(([x, z]) => new THREE.Vector3(x, waterY, z))
  const curve = new THREE.CatmullRomCurve3(pts3D, true, 'centripetal')
  curve.arcLengthDivisions = 280
  curve.updateArcLengths()
  return { curve, lengthM: Math.max(30, curve.getLength()) }
}

/**
 * Resolves a calm cove loop pocket where center and all 4 loop corners sit strictly inside valid water
 * (`isWaterFn(x, z) && getWaterDepth(x, z) >= minDepthM`) so ducks and fish never clip dry banks.
 */
function resolveCalmWaterLoopPocket(
  world: NaHangWorldModel,
  hintX: number,
  hintZ: number,
  radiusM: number,
  fallbackWaterY: number,
  isWaterFn: (x: number, z: number) => boolean,
  minDepthM: number,
): { centerXZ: [number, number]; loopPointsXZ: [number, number][]; waterY: number } {
  const margin = radiusM + 22
  const makeLoop = (cx: number, cz: number): [number, number][] => [
    [cx - radiusM * 0.72, cz - radiusM * 0.58],
    [cx + radiusM * 0.68, cz - radiusM * 0.46],
    [cx + radiusM * 0.78, cz + radiusM * 0.58],
    [cx - radiusM * 0.58, cz + radiusM * 0.66],
  ]

  const isPocketValid = (cx: number, cz: number): boolean => {
    if (Math.abs(cx) > world.HALF_WORLD_W - margin || Math.abs(cz) > world.HALF_WORLD_D - margin) {
      return false
    }
    if (!isWaterFn(cx, cz) || world.getWaterDepth(cx, cz) < minDepthM) return false
    const pts = makeLoop(cx, cz)
    for (let i = 0; i < pts.length; i++) {
      if (!isWaterFn(pts[i][0], pts[i][1]) || world.getWaterDepth(pts[i][0], pts[i][1]) < minDepthM) {
        return false
      }
    }
    return true
  }

  if (isPocketValid(hintX, hintZ)) {
    return {
      centerXZ: [hintX, hintZ],
      loopPointsXZ: makeLoop(hintX, hintZ),
      waterY: world.getWaterSurfaceY(hintX, hintZ) ?? fallbackWaterY,
    }
  }

  for (let r = 6; r <= 128; r += 6) {
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2
      const tx = hintX + Math.cos(ang) * r
      const tz = hintZ + Math.sin(ang) * r
      if (isPocketValid(tx, tz)) {
        return {
          centerXZ: [tx, tz],
          loopPointsXZ: makeLoop(tx, tz),
          waterY: world.getWaterSurfaceY(tx, tz) ?? fallbackWaterY,
        }
      }
    }
  }

  return {
    centerXZ: [hintX, hintZ],
    loopPointsXZ: makeLoop(hintX, hintZ),
    waterY: world.getWaterSurfaceY(hintX, hintZ) ?? fallbackWaterY,
  }
}

/**
 * Resolves a shallow shoreline point where `|walkableHeight - waterY| <= 0.32m` for wading egrets
 * (strictly off elevated bridge/road decks where `getWalkableHeight > getTerrainHeight + 0.15m`).
 */
function resolveShallowShorePoint(
  world: NaHangWorldModel,
  hintX: number,
  hintZ: number,
  waterY: number,
  isWaterFn: (x: number, z: number) => boolean,
): { x: number; y: number; z: number; yawRad: number } {
  for (let r = 4; r <= 88; r += 4) {
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2
      const sx = hintX + Math.cos(ang) * r
      const sz = hintZ + Math.sin(ang) * r
      if (Math.abs(sx) > world.HALF_WORLD_W - 18 || Math.abs(sz) > world.HALF_WORLD_D - 18) continue
      const th = world.getTerrainHeight(sx, sz)
      const wh = world.getWalkableHeight(sx, sz)
      if (wh - th > 0.15) continue
      if (wh >= waterY - 0.24 && wh <= waterY + 0.30) {
        const wx = sx + Math.cos(ang) * 6
        const wz = sz + Math.sin(ang) * 6
        const yaw = isWaterFn(wx, wz) ? Math.atan2(Math.cos(ang), Math.sin(ang)) : ang
        return { x: sx, y: Math.max(wh, waterY - 0.18), z: sz, yawRad: yaw }
      }
    }
  }
  const fallbackY = world.getWalkableHeight(hintX, hintZ)
  return { x: hintX, y: fallbackY, z: hintZ, yawRad: 0.4 }
}

/**
 * Builds a shallow-water `1.5m–3.5m` shoreline contour stealth-stalking arc for a wading egret
 * so every step follows flat shore contours (`waterY - 0.24m .. waterY + 0.28m`) and faces water on strikes.
 */
function buildShallowWadingContourArc(
  world: NaHangWorldModel,
  hintX: number,
  hintZ: number,
  waterY: number,
  isWaterFn: (x: number, z: number) => boolean,
  variantIdx: number,
): {
  curve: THREE.CatmullRomCurve3
  lengthM: number
  anchorX: number
  anchorY: number
  anchorZ: number
  waterFacingYawRad: number
} {
  const anchor = resolveShallowShorePoint(world, hintX, hintZ, waterY, isWaterFn)
  const anchorH = world.getWalkableHeight(anchor.x, anchor.z)

  // Terrain gradient points uphill (landward); -gradient points into shallow water
  const gx =
    (world.getTerrainHeight(anchor.x + 2.0, anchor.z) -
      world.getTerrainHeight(anchor.x - 2.0, anchor.z)) *
    0.25
  const gz =
    (world.getTerrainHeight(anchor.x, anchor.z + 2.0) -
      world.getTerrainHeight(anchor.x, anchor.z - 2.0)) *
    0.25
  const gLen = Math.hypot(gx, gz)

  let wx = Math.sin(anchor.yawRad)
  let wz = Math.cos(anchor.yawRad)
  if (gLen > 1e-4) {
    wx = -gx / gLen
    wz = -gz / gLen
    if (
      !isWaterFn(anchor.x + wx * 5.5, anchor.z + wz * 5.5) &&
      isWaterFn(anchor.x - wx * 5.5, anchor.z - wz * 5.5)
    ) {
      wx = -wx
      wz = -wz
    }
  }
  // Unit tangent parallel to the shoreline contour (`h ≈ waterY`)
  const tx = -wz
  const tz = wx
  const waterFacingYawRad = Math.atan2(wx, wz)

  // Half-span `1.02m .. 1.65m` -> total shoreline contour diameter `2.04m .. 3.30m` (strictly in `1.5m–3.5m`!)
  const halfSpanAlongM = 1.02 + (variantIdx % 4) * 0.21
  const halfSpanCrossM = 0.24
  const minAllowH = Math.min(waterY - 0.24, anchorH - 0.18)
  const maxAllowH = Math.max(waterY + 0.30, anchorH + 0.22)
  const targetContourH = THREE.MathUtils.clamp(anchorH, waterY - 0.08, waterY + 0.08)
  const pts3D: THREE.Vector3[] = []

  for (let k = 0; k < 6; k++) {
    const ang = (k / 6) * Math.PI * 2
    const along = Math.cos(ang) * halfSpanAlongM
    const across = Math.sin(ang) * halfSpanCrossM
    const baseX = anchor.x + tx * along + wx * across
    const baseZ = anchor.z + tz * along + wz * across

    let bestX = baseX
    let bestZ = baseZ
    let bestErr = Infinity

    for (let step = 0; step <= 18; step++) {
      const sMag = Math.ceil(step * 0.5) * 0.32
      const s = step === 0 ? 0 : step % 2 === 1 ? -sMag : sMag
      const rx = THREE.MathUtils.clamp(
        baseX + wx * s,
        -world.HALF_WORLD_W + 18,
        world.HALF_WORLD_W - 18,
      )
      const rz = THREE.MathUtils.clamp(
        baseZ + wz * s,
        -world.HALF_WORLD_D + 18,
        world.HALF_WORLD_D - 18,
      )
      const th = world.getTerrainHeight(rx, rz)
      const wh = world.getWalkableHeight(rx, rz)
      if (wh - th > 0.15) continue
      if (wh >= minAllowH && wh <= maxAllowH) {
        const err = Math.abs(wh - targetContourH) + Math.abs(s) * 0.04
        if (err < bestErr) {
          bestErr = err
          bestX = rx
          bestZ = rz
        }
      }
    }

    const py = THREE.MathUtils.clamp(
      world.getWalkableHeight(bestX, bestZ),
      waterY - 0.18,
      waterY + 0.26,
    )
    pts3D.push(new THREE.Vector3(bestX, py, bestZ))
  }

  const curve = new THREE.CatmullRomCurve3(pts3D, true, 'centripetal')
  curve.arcLengthDivisions = 96
  curve.updateArcLengths()
  return {
    curve,
    lengthM: Math.max(0.8, curve.getLength()),
    anchorX: anchor.x,
    anchorY: anchor.y,
    anchorZ: anchor.z,
    waterFacingYawRad,
  }
}

/**
 * Resolves a dry, gentle-slope forested hillside/karst perch spot clear of roads and water
 * for `Voọc Mũi Hếch` (Tonkin Snub-Nosed Monkey) canopy troops overlooking focal meadows/promenades.
 */
function resolveForestedHillsidePerchSpot(
  world: NaHangWorldModel,
  hintX: number,
  hintZ: number,
  lookTargetX: number,
  lookTargetZ: number,
): { x: number; y: number; z: number; yawRad: number } {
  const isSpotSafe = (x: number, z: number): boolean => {
    if (Math.abs(x) > world.HALF_WORLD_W - 24 || Math.abs(z) > world.HALF_WORLD_D - 24) {
      return false
    }
    const probes: ReadonlyArray<Vec2XZ> = [
      [0, 0],
      [-2.5, -2.5],
      [2.5, -2.5],
      [-2.5, 2.5],
      [2.5, 2.5],
    ]
    for (let i = 0; i < probes.length; i++) {
      const px = x + probes[i][0]
      const pz = z + probes[i][1]
      if (world.getWaterSurfaceY(px, pz) !== null) return false
    }
    const rd = world.queryRoadNearest(x, z)
    if (rd.distanceM < 13.5) return false
    if (world.getTerrainSlope(x, z) > 0.34) return false
    const biome = world.biomeSampler.sampleBiome(x, z)
    return biome.forest >= 0.32 && world.getWalkableHeight(x, z) > world.TAILRACE_WATER_Y + 2.0
  }

  if (isSpotSafe(hintX, hintZ)) {
    const y = world.getWalkableHeight(hintX, hintZ)
    return {
      x: hintX,
      y,
      z: hintZ,
      yawRad: Math.atan2(lookTargetX - hintX, lookTargetZ - hintZ),
    }
  }

  for (let r = 4; r <= 44; r += 4) {
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2
      const sx = hintX + Math.cos(ang) * r
      const sz = hintZ + Math.sin(ang) * r
      if (isSpotSafe(sx, sz)) {
        const y = world.getWalkableHeight(sx, sz)
        return {
          x: sx,
          y,
          z: sz,
          yawRad: Math.atan2(lookTargetX - sx, lookTargetZ - sz),
        }
      }
    }
  }

  const fallbackY = world.getWalkableHeight(hintX, hintZ)
  return {
    x: hintX,
    y: fallbackY,
    z: hintZ,
    yawRad: Math.atan2(lookTargetX - hintX, lookTargetZ - hintZ),
  }
}

/**
 * Builds soft-feathered Studio Ghibli painterly curved water-ribbon wakes hugging bow-to-beam
 * and dissolving smoothly aft (-Z) behind a cruising vessel (zero rigid white V-line whiskers!).
 */
function createBoatWakeChevronMesh(
  lengthM: number,
  spreadWidthM: number,
  wakeMat: THREE.Material,
  variant: 'hao_nam_cruiser' | 'wooden_sampan' = 'wooden_sampan',
): THREE.Mesh {
  const isCruiser = variant === 'hao_nam_cruiser'
  const zBow = isCruiser ? 9.15 : 4.18
  const zStern = isCruiser ? -9.1 : -4.2
  const halfBeamM = isCruiser ? 1.88 : 0.85

  const posArr: number[] = []
  const uvArr: number[] = []
  const idxArr: number[] = []

  const pushCurvedRibbon = (
    pts: ReadonlyArray<readonly [number, number]>,
    peakHalfW: number,
  ): void => {
    const segs = pts.length - 1
    if (segs < 1) return
    const baseV = posArr.length / 3
    for (let i = 0; i <= segs; i++) {
      const t = i / segs
      const [px, pz] = pts[i]
      const prev = pts[Math.max(0, i - 1)]
      const next = pts[Math.min(segs, i + 1)]
      let tx = next[0] - prev[0]
      let tz = next[1] - prev[1]
      const tl = Math.hypot(tx, tz) || 1.0
      tx /= tl
      tz /= tl
      const nx = -tz
      const nz = tx

      const taper = Math.pow(Math.sin(t * Math.PI), 0.65) * (0.65 + 0.55 * t)
      const hw = Math.max(0.04, peakHalfW * taper)

      posArr.push(px - nx * hw, 0.0, pz - nz * hw)
      uvArr.push(0.0, t)
      posArr.push(px + nx * hw, 0.0, pz + nz * hw)
      uvArr.push(1.0, t)

      if (i < segs) {
        const b = baseV + i * 2
        idxArr.push(b, b + 1, b + 3, b, b + 3, b + 2)
      }
    }
  }

  const arcSteps = 16
  for (const side of [-1, 1]) {
    // 1. Soft feathered bow-to-quarter water ribbon with gentle organic wave curvature
    const innerPts: Array<readonly [number, number]> = []
    for (let i = 0; i <= arcSteps; i++) {
      const t = i / arcSteps
      const z = zBow + 0.12 - t * (zBow - zStern + lengthM * 0.42)
      const bowBulge = Math.sin(Math.min(1.0, t * 1.45) * Math.PI * 0.5)
      const waveUndulate = Math.sin(t * Math.PI * 2.2) * (isCruiser ? 0.24 : 0.11) * t
      const xMag =
        0.04 +
        bowBulge * (halfBeamM + (isCruiser ? 0.34 : 0.22)) +
        Math.pow(Math.max(0.0, t - 0.16), 1.45) * (spreadWidthM * 0.58) +
        waveUndulate
      innerPts.push([side * xMag, z])
    }
    pushCurvedRibbon(innerPts, isCruiser ? 0.68 : 0.38)

    // 2. Outer painterly diffusing ripple arc
    const outerPts: Array<readonly [number, number]> = []
    for (let i = 0; i <= arcSteps; i++) {
      const t = i / arcSteps
      const z = zBow - lengthM * 0.16 - t * (zBow - zStern + lengthM * 0.48)
      const bowBulge = Math.sin(Math.min(1.0, t * 1.35) * Math.PI * 0.5)
      const waveUndulate = Math.cos(t * Math.PI * 2.0) * (isCruiser ? 0.30 : 0.14) * t
      const xMag =
        halfBeamM * 0.46 +
        bowBulge * (halfBeamM + (isCruiser ? 0.96 : 0.56)) +
        Math.pow(t, 1.48) * (spreadWidthM * 0.78) +
        waveUndulate
      outerPts.push([side * xMag, z])
    }
    pushCurvedRibbon(outerPts, isCruiser ? 0.56 : 0.32)
  }

  // 3. Soft crescent stern ripple arc trailing aft of transom
  const sternPts: Array<readonly [number, number]> = []
  const arcHalfW = halfBeamM + 0.65
  const zBase = zStern - (isCruiser ? 0.85 : 0.48)
  const curveBack = isCruiser ? 1.35 : 0.72
  const sternSteps = 12
  for (let i = 0; i <= sternSteps; i++) {
    const u = (i / sternSteps) * 2.0 - 1.0
    const x = u * arcHalfW
    const z = zBase - (1.0 - u * u) * curveBack
    sternPts.push([x, z])
  }
  pushCurvedRibbon(sternPts, isCruiser ? 0.46 : 0.26)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
  geo.setIndex(idxArr)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()

  const mesh = new THREE.Mesh(geo, wakeMat)
  mesh.position.y = 0.052
  mesh.renderOrder = 14
  mesh.receiveShadow = false
  mesh.castShadow = false
  return mesh
}

/**
 * Custom zero-GC Kazuo Oga scrolling lacy-foam shader for soft feathered painterly boat wakes.
 */
function createBoatTrailingWakeShaderMaterial(
  sharedUniforms?: GhibliShaderUniforms,
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uTime: sharedUniforms ? sharedUniforms.uTime : { value: 0.0 },
    uDayFactor: sharedUniforms ? sharedUniforms.uDayFactor : { value: 1.0 },
    uSunColor: sharedUniforms ? sharedUniforms.uSunColor : { value: new THREE.Color('#fff3d1') },
    uNoiseLut: sharedUniforms
      ? sharedUniforms.uNoiseLut
      : { value: getSharedGhibliNoiseLutTexture() },
  }
  if (sharedUniforms) {
    bindSharedGhibliUniforms(uniforms, sharedUniforms)
  }

  const mat = new THREE.ShaderMaterial({
    name: 'ghibliBoatTrailingVWakeFoamMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDayFactor;
      uniform vec3 uSunColor;
      uniform sampler2D uNoiseLut;

      varying vec2 vUv;

      void main() {
        // Organic scrolling watercolor foam breakup along feathered ribbon UVs (zero rigid lines!)
        vec2 scrollA = vec2(vUv.x * 1.45, vUv.y * 2.4 - uTime * 0.40);
        vec2 scrollB = vec2(vUv.x * 2.8 + 0.37, vUv.y * 4.0 - uTime * 0.62);
        float fbm = texture2D(uNoiseLut, scrollA).g;
        float vor = texture2D(uNoiseLut, scrollB).a;

        // Warp transverse profile with FBM so edges dissolve organically into turquoise water
        float uWarp = clamp(vUv.x + (fbm - 0.5) * 0.28, 0.0, 1.0);
        float acrossFade = pow(sin(uWarp * 3.14159265), 1.85);
        float aftFade = smoothstep(0.0, 0.16, vUv.y) * pow(1.0 - clamp(vUv.y, 0.0, 1.0), 1.65);
        float lacyPattern = smoothstep(0.28, 0.80, fbm * 0.60 + (1.0 - vor) * 0.40);
        float foamDissolve = smoothstep(0.20 + vUv.y * 0.36, 0.84, fbm * 0.72 + acrossFade * 0.48);

        float alpha = acrossFade * aftFade * (0.38 + 0.62 * lacyPattern) * foamDissolve * 0.54;
        if (alpha <= 0.008) discard;

        vec3 creamFoam = vec3(0.95, 0.98, 0.96);
        vec3 aquaRim = vec3(0.44, 0.80, 0.78);
        vec3 col = mix(aquaRim, creamFoam, clamp(lacyPattern * 0.65 + (1.0 - vUv.y) * 0.22, 0.0, 1.0));
        vec3 nightTint = vec3(0.18, 0.28, 0.40);
        vec3 dayTint = mix(vec3(0.92, 0.96, 0.98), uSunColor, 0.24);
        vec3 lit = col * mix(nightTint, dayTint, clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(lit, alpha);
      }
    `,
  })
  return mat
}

/**
 * Builds soft curving feathered wake ribbons + central stern wash extending aft (-Z).
 */
function createBoatTrailingVWakeMesh(
  lengthM: number,
  spreadWidthM: number,
  trailingWakeMat: THREE.ShaderMaterial,
  variant: 'hao_nam_cruiser' | 'wooden_sampan' = 'wooden_sampan',
): THREE.Mesh {
  const isCruiser = variant === 'hao_nam_cruiser'
  const zStern = isCruiser ? -8.6 : -3.9
  const halfBeamM = isCruiser ? 1.82 : 0.82
  const trailLen = lengthM * (isCruiser ? 0.95 : 0.88)

  const posArr: number[] = []
  const uvArr: number[] = []
  const idxArr: number[] = []

  const pushUvRibbon = (
    steps: number,
    evalCenter: (t: number) => [number, number],
    evalHalfWidth: (t: number) => number,
  ): void => {
    const baseV = posArr.length / 3
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const [cx, cz] = evalCenter(t)
      const hw = Math.max(0.08, evalHalfWidth(t))
      posArr.push(cx - hw, 0.0, cz)
      uvArr.push(0.0, t)
      posArr.push(cx + hw, 0.0, cz)
      uvArr.push(1.0, t)
      if (i < steps) {
        const b = baseV + i * 2
        idxArr.push(b, b + 1, b + 3, b, b + 3, b + 2)
      }
    }
  }

  const segs = 16
  // Port & Starboard gently curving feathered watercolor wake ribbons (no rigid straight V-lines)
  for (const side of [-1, 1]) {
    pushUvRibbon(
      segs,
      (t) => [
        side *
          (halfBeamM * 0.72 +
            Math.pow(t, 0.82) * spreadWidthM * 1.18 +
            Math.sin(t * Math.PI * 1.8) * (isCruiser ? 0.36 : 0.16)),
        zStern + (isCruiser ? 2.0 : 0.9) - t * trailLen,
      ],
      (t) => (isCruiser ? 0.88 : 0.48) * (0.48 + 1.45 * t),
    )
  }

  // Central churning stern-wash ribbon fading smoothly behind transom
  pushUvRibbon(
    12,
    (t) => [Math.sin(t * Math.PI * 2.0) * (isCruiser ? 0.18 : 0.08), zStern - t * trailLen * 0.82],
    (t) => halfBeamM * (0.52 + 0.65 * t),
  )

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
  geo.setIndex(idxArr)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()

  const mesh = new THREE.Mesh(geo, trailingWakeMat)
  mesh.name = 'boatTrailingVWake'
  mesh.position.y = 0.048
  mesh.renderOrder = 14
  mesh.receiveShadow = false
  mesh.castShadow = false
  return mesh
}

/**
 * Builds a stylized Studio Ghibli mountain scooter + rider with conical/helmet hat and nocturnal headlamp.
 */
function buildGhibliScooterWithRider(
  riderShirtHex: string,
  riderHeadgear: 'non_la_conical' | 'khan_cham_tay' | 'khan_do_dao_turban' | 'evn_hard_hat',
  seed: number,
  sharedUniforms?: GhibliShaderUniforms,
): {
  root: THREE.Group
  bankGroup: THREE.Group
  wheelFront: THREE.Group
  wheelRear: THREE.Group
  rider: ArticulatedScooterRiderResult
} {
  const root = new THREE.Group()
  root.name = 'ghibli_village_scooter'
  const bankGroup = new THREE.Group()
  root.add(bankGroup)

  const wheelFront = new THREE.Group()
  wheelFront.name = 'WheelFront'
  wheelFront.position.set(0, 0.273, 0.64)
  bankGroup.add(wheelFront)

  const wheelRear = new THREE.Group()
  wheelRear.name = 'WheelRear'
  wheelRear.position.set(0, 0.273, -0.62)
  bankGroup.add(wheelRear)

  // Articulated `img2threejs` Ghibli Villager Rider seated on synchronous `RiderSeatSocket` pose
  const rider = createArticulatedScooterRiderGroup({
    headgear: riderHeadgear,
    shirtColor: riderShirtHex,
    seed,
    sharedUniforms,
  })
  rider.group.position.set(0, 0.12, -0.14)
  bankGroup.add(rider.group)

  return { root, bankGroup, wheelFront, wheelRear, rider }
}

interface CruisingBoatState {
  variant: 'hao_nam_cruiser' | 'wooden_sampan'
  focalZone: CorridorFocalId
  root: THREE.Group
  hullNode: THREE.Object3D
  flagNode: THREE.Object3D | null
  wakeMesh: THREE.Mesh
  trailingWakeMesh: THREE.Mesh
  bowSprayInst: THREE.InstancedMesh
  zBowLocal: number
  curve: THREE.CatmullRomCurve3
  lengthM: number
  waterY: number
  speedMps: number
  u: number
  yawRad: number
  rollRad: number
  pitchRad: number
  phaseOffset: number
  aaaAnimCtrl: AaaAnimationController | null
  crewAdapter: VrmCharacterAdapter | null
}

interface CruisingScooterState {
  id: string
  focalZone: CorridorFocalId
  root: THREE.Group
  bankGroup: THREE.Group
  wheelFront: THREE.Object3D
  wheelRear: THREE.Object3D
  rider: ArticulatedScooterRiderResult
  curve: THREE.CatmullRomCurve3
  lengthM: number
  speedMps: number
  liveSpeedMps: number
  speedFactor: number
  hornActive: boolean
  hornPendingTrigger: boolean
  hornCooldownSec: number
  u: number
  yawRad: number
  bankRad: number
  pitchRad: number
  aaaAnimCtrl: AaaAnimationController | null
}

interface FaunaReactionRecord {
  readonly id: string
  readonly kind: 'buffalo' | 'dog'
  readonly packIndex: number
  readonly group: THREE.Group
  readonly buffaloRig?: WaterBuffaloRigResult
  readonly dogRig?: BacHaVillageDogRigResult
  interactRemSec: number
  interactAgeSec: number
}

interface CarpAgentState {
  focalZone: CorridorFocalId
  waterY: number
  burstState: BurstAndCoastFishMemberState
  stepParams: BurstAndCoastFishStepParams
  lateralPhase: number
  scale: number
}

interface WadingEgretState {
  focalZone: CorridorFocalId | 'background'
  rig: SculptedWhiteEgretRig
  curve: THREE.CatmullRomCurve3
  lengthM: number
  waterY: number
  waterFacingYawRad: number
  u: number
  x: number
  z: number
  yawRad: number
  speedMps: number
  stalkCruiseSpeedMps: number
  phaseOffset: number
  rigPhaseSeed: number
  accumRigDt: number
}

interface BirdAgentState {
  focalZone: CorridorFocalId
  flockIdx: 0 | 1
  root: THREE.Group
  bankNode: THREE.Group
  egretRig: SoaringEgretBirdRig
  thermalState: ThermalBirdFlockMemberState
  speedMps: number
  yawRad: number
  rollRad: number
  accumRigDt: number
  acousticView: MutableAcousticBirdView
}

interface MonkeyTroopEntry {
  focalZone: CorridorFocalId
  worldX: number
  worldZ: number
  accumRigDt: number
  troop: TonkinMonkeyCanopyTroopResult
}

export function createNaHangKineticCorridors(
  options: KineticCorridorsOptions,
): KineticCorridorsSystem {
  const { world, sharedUniforms, skySys, getPlayerPosition, isRoadPointBlocked, onScooterYieldHorn } = options
  const sampleWalkableY = (x: number, z: number, refY?: number): number =>
    options.sampleGroundY ? options.sampleGroundY(x, z, refY) : world.getWalkableHeight(x, z)
  const root = new THREE.Group()
  root.name = 'NaHangKineticCorridors'
  root.userData.__corridorsDisposed = false
  root.userData.__kineticCorridorsManifest = rawKineticCorridors.corridors

  const registry = options.glbRegistry ?? getSharedGlbAssetRegistry(sharedUniforms)
  const hydratedGlbClones: THREE.Object3D[] = []

  const debugRouteGroup = new THREE.Group()
  debugRouteGroup.name = 'kinetic_debug_routes'
  debugRouteGroup.visible = Boolean(options.showDebugRoutes) // 0 debug route lines visible by default
  root.add(debugRouteGroup)

  const debugLineMat = new THREE.LineBasicMaterial({
    color: '#6ec4b8',
    transparent: true,
    opacity: 0.4,
  })

  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  const addDebugCurve = (curve: THREE.CatmullRomCurve3, divisions = 84): void => {
    const pts = curve.getSpacedPoints(divisions)
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    debugRouteGroup.add(new THREE.LineLoop(geo, debugLineMat))
  }

  // ==========================================================================
  // 1. Cruising `Hào Nam` Tour Boats & Wooden Sampans (6 Vessels + Curved C-Arc Wakes)
  // ==========================================================================
  const trailingWakeMat = createBoatTrailingWakeShaderMaterial(sharedUniforms)
  // Share soft-feathered painterly water-ribbon shader across bow & trailing wakes (no sharp rigid whiskers!)
  const wakeMat = trailingWakeMat
  const bowSprayGeo = new THREE.IcosahedronGeometry(0.16, 1)
  const bowSprayMat = createGhibliGouacheMaterial({
    color: '#f6fbfa',
    roughness: 0.86,
    metalness: 0.01,
    transparent: true,
    opacity: 0.78,
    sharedUniforms,
  })
  bowSprayMat.depthWrite = false

  const pierLm = world.landmarks.hao_nam_pier
  const lcLm = world.landmarks.lang_chai_floating_village
  const bcLm = world.landmarks.be_ca_fish_cages
  const damLm = world.landmarks.cfrd_dam
  const cafeLm = world.landmarks.la_ca_quan_cafe
  const bridgeLm = world.landmarks.gam_river_bridge
  const campLm = world.landmarks.na_hang_camping

  const isCanonicalNaHang = Math.hypot(damLm.x - 10, damLm.z + 90) < 350
  const resolveManifestCorridorXZ = (id: string, stride = 1): Vec2XZ[] | null => {
    if (!isCanonicalNaHang) return null
    const spec = rawKineticCorridors.corridors.find((c) => c.id === id)
    if (!spec || spec.knots.length < 3) return null
    const out: Vec2XZ[] = []
    for (let i = 0; i < spec.knots.length; i += Math.max(1, stride)) {
      const k = spec.knots[i]
      out.push([k.x, k.z])
    }
    return out.length >= 3 ? out : null
  }

  // Loop A: Northern Reservoir Cove (`Hào Nam Pier` <-> `Làng Chài` <-> `Bè cá`)
  const resCoveLoop = buildValidatedWaterLoopCurve(
    world,
    [
      [pierLm.x + 38, pierLm.z - 16],
      [lcLm.x - 36, lcLm.z + 28],
      [bcLm.x - 18, bcLm.z + 36],
      [lcLm.x + 48, lcLm.z + 18],
      [pierLm.x + 92, pierLm.z + 12],
    ],
    world.RESERVOIR_WATER_Y,
    (x, z) => world.isReservoirWater(x, z),
    2.4,
  )
  addDebugCurve(resCoveLoop.curve)

  // Loop B: Upstream Reservoir Panorama (`corridor_hao_nam_reservoir_cruisers` C² spline when canonical)
  const resDamLoop = buildValidatedWaterLoopCurve(
    world,
    resolveManifestCorridorXZ('corridor_hao_nam_reservoir_cruisers', 1) ?? [
      [lcLm.x + 55, lcLm.z + 45],
      [damLm.x + 95, damLm.z - 145],
      [damLm.x + 165, damLm.z - 55],
      [damLm.x + 135, damLm.z - 185],
      [pierLm.x + 125, pierLm.z - 25],
    ],
    world.RESERVOIR_WATER_Y,
    (x, z) => world.isReservoirWater(x, z),
    2.6,
  )
  addDebugCurve(resDamLoop.curve)

  // Loop C: Placid Downstream Sông Gâm (`corridor_song_gam_sampan_loop` C² spline when canonical)
  const gamRiverLoop = buildValidatedWaterLoopCurve(
    world,
    resolveManifestCorridorXZ('corridor_song_gam_sampan_loop', 1) ?? [
      [cafeLm.x - 32, cafeLm.z - 24],
      [bridgeLm.x + 18, bridgeLm.z - 12],
      [bridgeLm.x - 24, bridgeLm.z + 14],
      [campLm.x - 28, campLm.z - 18],
      [cafeLm.x - 12, cafeLm.z + 12],
    ],
    world.TAILRACE_WATER_Y,
    (x, z) => world.isTailraceWater(x, z),
    1.5,
  )
  addDebugCurve(gamRiverLoop.curve)

  const boatStates: CruisingBoatState[] = []
  const spawnCruisingBoat = (
    variant: 'hao_nam_cruiser' | 'wooden_sampan',
    focalZone: CorridorFocalId,
    loop: { curve: THREE.CatmullRomCurve3; lengthM: number },
    waterY: number,
    u0: number,
    speedMps: number,
    phaseOffset: number,
  ): void => {
    const built = createNaHangTourBoatGroup({
      variant,
      sharedUniforms,
      skipInternalAaaHydration: true,
    })
    for (const m of built.nocturnalMaterials) nocturnalMaterials.push(m)
    const isCruiser = variant === 'hao_nam_cruiser'
    const wakeMesh = createBoatWakeChevronMesh(
      isCruiser ? 18.6 : 8.4,
      isCruiser ? 4.2 : 2.05,
      wakeMat,
      variant,
    )
    built.group.add(wakeMesh)

    const trailingWakeMesh = createBoatTrailingVWakeMesh(
      isCruiser ? 18.6 : 8.4,
      isCruiser ? 4.2 : 2.05,
      trailingWakeMat,
      variant,
    )
    built.group.add(trailingWakeMesh)

    const bowSprayCount = isCruiser ? 8 : 6
    const bowSprayInst = new THREE.InstancedMesh(bowSprayGeo, bowSprayMat, bowSprayCount)
    bowSprayInst.name = 'boatBowSprayPuffs'
    bowSprayInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    bowSprayInst.frustumCulled = false
    bowSprayInst.renderOrder = 15
    built.group.add(bowSprayInst)

    loop.curve.getPointAt(u0, _ptB)
    const initCurv = sampleClosedCurveTangentAndCurvatureZeroGC(loop.curve, u0, _ptB, _tanA)
    const initYaw = Math.atan2(_tanA.x, _tanA.z)
    built.group.position.set(_ptB.x, waterY, _ptB.z)
    built.group.rotation.y = initYaw
    root.add(built.group)

    const hullNode = built.namedNodes.boatHull ?? built.group
    const flagNode = built.namedNodes.flagNode ?? null
    const boatEntry: CruisingBoatState = {
      variant,
      focalZone,
      root: built.group,
      hullNode,
      flagNode,
      wakeMesh,
      trailingWakeMesh,
      bowSprayInst,
      zBowLocal: isCruiser ? 9.15 : 4.18,
      curve: loop.curve,
      lengthM: loop.lengthM,
      waterY,
      speedMps,
      u: u0,
      yawRad: initYaw,
      rollRad: -initCurv * 2.0,
      pitchRad: 0,
      phaseOffset,
      aaaAnimCtrl: null,
      crewAdapter: null,
    }
    boatStates.push(boatEntry)

    const glbFile = isCruiser ? 'boat_hao_nam_cruiser.glb' : 'boat_wooden_sampan.glb'
    const isJsdomCorridor =
      typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
    void registry
      .hydratePrototypeClone(glbFile)
      .then((glbRoot) => {
        if (!glbRoot) return null
        if (root.userData.__corridorsDisposed) {
          disposeHydratedGlbClone(glbRoot)
          return null
        }
        hydratedGlbClones.push(glbRoot)
        const disposeDetached = (target: THREE.Object3D): void => {
          const dGeos = new Set<THREE.BufferGeometry>()
          const dMats = new Set<THREE.Material>()
          target.traverse((node) => {
            if (
              node === wakeMesh ||
              node === trailingWakeMesh ||
              node === bowSprayInst ||
              node === flagNode
            ) {
              return
            }
            if (node instanceof THREE.Mesh) {
              if (node.geometry) dGeos.add(node.geometry)
              const mList = Array.isArray(node.material) ? node.material : [node.material]
              for (const m of mList) {
                if (m) dMats.add(m)
              }
            }
          })
          for (const g of dGeos) g.dispose()
          for (const m of dMats) {
            m.dispose()
            const nIdx = nocturnalMaterials.indexOf(m as THREE.MeshStandardMaterial)
            if (nIdx >= 0) nocturnalMaterials.splice(nIdx, 1)
          }
        }
        for (let i = built.group.children.length - 1; i >= 0; i--) {
          const ch = built.group.children[i]
          if (
            ch !== wakeMesh &&
            ch !== trailingWakeMesh &&
            ch !== bowSprayInst &&
            ch !== flagNode &&
            ch !== hullNode
          ) {
            disposeDetached(ch)
            built.group.remove(ch)
          }
        }
        if (hullNode !== built.group) {
          for (let i = hullNode.children.length - 1; i >= 0; i--) {
            if (hullNode.children[i] !== flagNode) disposeDetached(hullNode.children[i])
          }
          hullNode.clear()
          if (hullNode.parent !== built.group) built.group.add(hullNode)
        }
        if (flagNode) {
          for (let i = flagNode.children.length - 1; i >= 0; i--) {
            disposeDetached(flagNode.children[i])
          }
          flagNode.clear()
          const glbFlag = findGlbNodeByName(glbRoot, 'FlagPivot')
          if (glbFlag) {
            flagNode.position.copy(glbFlag.position)
            mountGlbNodeAtPivot(glbFlag, flagNode)
          }
          if (hullNode !== built.group) hullNode.add(flagNode)
        }
        mountGlbNodeAtPivot(glbRoot, hullNode, { markTag: glbFile })

        // Attach & register live boat AnimationController (`Cruise_Lake` / `Helm_Turn` / `Row_Scull`)
        const boatAnimCtrl = createAaaAnimationController(glbRoot)
        if (boatAnimCtrl) {
          registry.registerAnimationController(boatAnimCtrl)
          boatAnimCtrl.setMotionState('move', 0)
          boatEntry.aaaAnimCtrl = boatAnimCtrl
        }

        // Mount live AAA Cast skipper/boatman onto the vessel's helm/rower socket
        if (!isJsdomCorridor) {
          const crewId = isCruiser ? 'cruiser_skipper' : 'sampan_boatman'
          const crewAdapter = createVrmCharacterAdapter({
            spec: RED_DAO_HERO_SPEC,
            buildOptions: {
              id: `cruising_${crewId}_${boatStates.length}`,
              dioramaScale: isCruiser ? 0.96 : 0.94,
              seed: 410 + boatStates.length * 19,
              sharedUniforms,
            },
            assetUrl: resolveAaaCastGlbUrlForSpec(
              null,
              crewId,
              isCruiser ? 'Boat Skipper' : 'Sampan Boatman',
              GHIBLI_KIT_BASE_URL,
            ),
            expression: 'warm_smile',
            materialOptions: {
              sharedUniforms,
              enableOutlines: false,
            },
            seatedPosture: 'boat',
            castShadow: false,
          })
          const seatSocket = findGlbNodeByName(
            glbRoot,
            isCruiser ? 'CaptainHelmSocket' : 'RowerSeatSocket',
          )
          if (seatSocket) {
            crewAdapter.root.position.copy(seatSocket.position)
            crewAdapter.root.position.y -= isCruiser ? 0.36 : 0.34
            seatSocket.parent?.add(crewAdapter.root)
          } else {
            crewAdapter.root.position.set(0, isCruiser ? 2.45 : 0.14, isCruiser ? 0.57 : -2.08)
            hullNode.add(crewAdapter.root)
          }
          boatEntry.crewAdapter = crewAdapter
        }

        return glbRoot
      })
      .catch(() => null)
  }

  spawnCruisingBoat('hao_nam_cruiser', 'bridge_pier_waterfront', resCoveLoop, world.RESERVOIR_WATER_Y, 0.08, 3.4, 0.0)
  spawnCruisingBoat('wooden_sampan', 'bridge_pier_waterfront', resCoveLoop, world.RESERVOIR_WATER_Y, 0.56, 2.1, 1.9)
  spawnCruisingBoat('hao_nam_cruiser', 'dam_spillway_grid', resDamLoop, world.RESERVOIR_WATER_Y, 0.22, 3.6, 0.8)
  spawnCruisingBoat('wooden_sampan', 'dam_spillway_grid', resDamLoop, world.RESERVOIR_WATER_Y, 0.71, 2.2, 2.7)
  spawnCruisingBoat('wooden_sampan', 'town_cafe_promenade', gamRiverLoop, world.TAILRACE_WATER_Y, 0.15, 2.0, 1.2)
  spawnCruisingBoat('wooden_sampan', 'camping_meadow_overlook', gamRiverLoop, world.TAILRACE_WATER_Y, 0.64, 1.9, 3.4)

  // ==========================================================================
  // 2. Smooth Mountain Scooters on `QL279` & `Dam Crest` (`kinetic_corridors.json` C² Splines)
  // ==========================================================================
  const qlSamples = world.roads.ql279_main.samples
  const qlStride = Math.max(2, Math.floor(qlSamples.length / 26))
  const qlSlicePts: Vec2XZ[] = []
  for (let i = Math.floor(qlSamples.length * 0.22); i < qlSamples.length - 3; i += qlStride) {
    qlSlicePts.push([qlSamples[i].x, qlSamples[i].z])
  }
  const qlScooterLoop = buildTwoWayRoadLoopCurve(
    world,
    resolveManifestCorridorXZ('corridor_town_bridge_cafe_promenade', 2) ?? qlSlicePts,
    1.85,
    4.5,
    sampleWalkableY,
  )
  addDebugCurve(qlScooterLoop.curve)

  const crestSamples = world.roads.dam_crest_road.samples
  const crestStride = Math.max(2, Math.floor(crestSamples.length / 20))
  const crestSlicePts: Vec2XZ[] = []
  for (let i = 4; i < crestSamples.length - 4; i += crestStride) {
    crestSlicePts.push([crestSamples[i].x, crestSamples[i].z])
  }
  const crestScooterLoop = buildTwoWayRoadLoopCurve(
    world,
    resolveManifestCorridorXZ('corridor_dam_crest_scooters', 3) ?? crestSlicePts,
    1.65,
    4.2,
    sampleWalkableY,
  )
  addDebugCurve(crestScooterLoop.curve)

  const scooterPalette: ReadonlyArray<{
    body: string
    shirt: string
    headgear: 'non_la_conical' | 'khan_cham_tay' | 'khan_do_dao_turban' | 'evn_hard_hat'
    loop: { curve: THREE.CatmullRomCurve3; lengthM: number }
    focal: CorridorFocalId
    u0: number
    speed: number
  }> = [
    { body: '#3d7d7a', shirt: '#31496b', headgear: 'khan_cham_tay', loop: qlScooterLoop, focal: 'town_cafe_promenade', u0: 0.06, speed: 6.4 },
    { body: '#c25943', shirt: '#ebe4d4', headgear: 'non_la_conical', loop: qlScooterLoop, focal: 'bridge_pier_waterfront', u0: 0.31, speed: 6.8 },
    { body: '#d99e3e', shirt: '#232c43', headgear: 'khan_do_dao_turban', loop: qlScooterLoop, focal: 'camping_meadow_overlook', u0: 0.58, speed: 6.1 },
    { body: '#5c7c58', shirt: '#d87a56', headgear: 'non_la_conical', loop: qlScooterLoop, focal: 'town_cafe_promenade', u0: 0.82, speed: 6.6 },
    { body: '#3a6a8c', shirt: '#4c6885', headgear: 'evn_hard_hat', loop: crestScooterLoop, focal: 'dam_spillway_grid', u0: 0.18, speed: 5.8 },
    { body: '#b84c3e', shirt: '#eef0ec', headgear: 'evn_hard_hat', loop: crestScooterLoop, focal: 'dam_spillway_grid', u0: 0.67, speed: 6.0 },
  ]

  const scooterStates: CruisingScooterState[] = scooterPalette.map((cfg, idx) => {
    const built = buildGhibliScooterWithRider(
      cfg.shirt,
      cfg.headgear,
      701 + idx * 31,
      sharedUniforms,
    )
    cfg.loop.curve.getPointAt(cfg.u0, _ptB)
    sampleClosedCurveTangentAndCurvatureZeroGC(cfg.loop.curve, cfg.u0, _ptB, _tanA)
    const y0 = sampleWalkableY(_ptB.x, _ptB.z, _ptB.y) + 0.005
    const initYaw = Math.atan2(_tanA.x, _tanA.z)
    built.root.position.set(_ptB.x, y0, _ptB.z)
    built.root.rotation.y = initYaw
    root.add(built.root)

    const scooterEntry: CruisingScooterState = {
      id: `scooter_${idx}`,
      focalZone: cfg.focal,
      root: built.root,
      bankGroup: built.bankGroup,
      wheelFront: built.wheelFront,
      wheelRear: built.wheelRear,
      rider: built.rider,
      curve: cfg.loop.curve,
      lengthM: cfg.loop.lengthM,
      speedMps: cfg.speed,
      liveSpeedMps: cfg.speed,
      speedFactor: 1.0,
      hornActive: false,
      hornPendingTrigger: false,
      hornCooldownSec: 0,
      u: cfg.u0,
      yawRad: initYaw,
      bankRad: 0,
      pitchRad: 0,
      aaaAnimCtrl: null,
    }

    void registry
      .hydratePrototypeClone('vehicle_mountain_scooter.glb')
      .then((glbRoot) => {
        if (!glbRoot) return null
        if (root.userData.__corridorsDisposed) {
          disposeHydratedGlbClone(glbRoot)
          return null
        }
        hydratedGlbClones.push(glbRoot)
        const wf = findGlbNodeByName(glbRoot, 'WheelFront')
        if (wf) {
          built.wheelFront.position.copy(wf.position)
          mountGlbNodeAtPivot(wf, built.wheelFront)
        }
        const wr = findGlbNodeByName(glbRoot, 'WheelRear')
        if (wr) {
          built.wheelRear.position.copy(wr.position)
          mountGlbNodeAtPivot(wr, built.wheelRear)
        }
        const seatSock = findGlbNodeByName(glbRoot, 'RiderSeatSocket')
        if (seatSock) {
          built.rider.group.position.set(seatSock.position.x, seatSock.position.y - 0.72, seatSock.position.z)
          seatSock.removeFromParent()
        }
        mountGlbNodeAtPivot(glbRoot, built.bankGroup, { markTag: 'vehicle_mountain_scooter.glb' })

        // Attach & register live scooter AnimationController (`Drive_Cruise` / `Steer_Turn` / `Idle_Engine`)
        const scooterAnimCtrl = createAaaAnimationController(glbRoot)
        if (scooterAnimCtrl) {
          registry.registerAnimationController(scooterAnimCtrl)
          scooterAnimCtrl.setMotionState('move', 0)
          scooterEntry.aaaAnimCtrl = scooterAnimCtrl
        }
        return glbRoot
      })
      .catch(() => null)
    return scooterEntry
  })

  // ==========================================================================
  // 3. Burst-and-Coast Golden Carp & Cá Lăng Schools (`InstancedMesh`, 24 Fish in 3 Focal Coves)
  // ==========================================================================
  const carpGeo = new THREE.ConeGeometry(0.14, 0.68, 7)
  carpGeo.rotateX(Math.PI * 0.5)
  const carpMat = createGhibliGouacheMaterial({
    color: '#e58734',
    roughness: 0.78,
    metalness: 0.02,
    sharedUniforms,
  })
  const carpCount = 24
  const carpInstanced = new THREE.InstancedMesh(carpGeo, carpMat, carpCount)
  carpInstanced.name = 'golden_carp_schools'
  carpInstanced.renderOrder = 5
  carpInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(carpInstanced)

  const carpLoops: Array<{
    focal: CorridorFocalId
    loop: { curve: THREE.CatmullRomCurve3; lengthM: number }
    waterY: number
    centerX: number
    centerZ: number
    stepParams: BurstAndCoastFishStepParams
  }> = [
    (() => {
      const loop = buildValidatedWaterLoopCurve(
        world,
        [
          [bcLm.x - 16, bcLm.z + 18],
          [bcLm.x - 6, bcLm.z + 26],
          [bcLm.x + 8, bcLm.z + 20],
          [bcLm.x - 2, bcLm.z + 12],
        ],
        world.RESERVOIR_WATER_Y - 0.36,
        (x, z) => world.isReservoirWater(x, z),
        1.6,
      )
      return {
        focal: 'bridge_pier_waterfront' as CorridorFocalId,
        waterY: world.RESERVOIR_WATER_Y,
        loop,
        centerX: bcLm.x - 4,
        centerZ: bcLm.z + 19,
        // Pre-allocated zero-GC step params object reused every frame
        stepParams: {
          dt: 0.016,
          elapsed: 0,
          curve: loop.curve,
          curveLengthM: loop.lengthM,
          baseSwimSpeedMps: 1.05,
          waterCeilingY: world.RESERVOIR_WATER_Y - 0.12,
          laneAmplitudeM: 0.46,
        },
      }
    })(),
    (() => {
      const loop = buildValidatedWaterLoopCurve(
        world,
        [
          [pierLm.x + 14, pierLm.z + 6],
          [pierLm.x + 24, pierLm.z - 2],
          [pierLm.x + 22, pierLm.z - 12],
          [pierLm.x + 12, pierLm.z - 6],
        ],
        world.RESERVOIR_WATER_Y - 0.34,
        (x, z) => world.isReservoirWater(x, z),
        1.4,
      )
      return {
        focal: 'bridge_pier_waterfront' as CorridorFocalId,
        waterY: world.RESERVOIR_WATER_Y,
        loop,
        centerX: pierLm.x + 18,
        centerZ: pierLm.z - 3.5,
        stepParams: {
          dt: 0.016,
          elapsed: 0,
          curve: loop.curve,
          curveLengthM: loop.lengthM,
          baseSwimSpeedMps: 1.0,
          waterCeilingY: world.RESERVOIR_WATER_Y - 0.12,
          laneAmplitudeM: 0.42,
        },
      }
    })(),
    (() => {
      const loop = buildValidatedWaterLoopCurve(
        world,
        [
          [cafeLm.x - 18, cafeLm.z - 14],
          [cafeLm.x - 26, cafeLm.z - 6],
          [cafeLm.x - 20, cafeLm.z + 4],
          [cafeLm.x - 12, cafeLm.z - 4],
        ],
        world.TAILRACE_WATER_Y - 0.32,
        (x, z) => world.isTailraceWater(x, z),
        1.1,
      )
      return {
        focal: 'town_cafe_promenade' as CorridorFocalId,
        waterY: world.TAILRACE_WATER_Y,
        loop,
        centerX: cafeLm.x - 19,
        centerZ: cafeLm.z - 5,
        stepParams: {
          dt: 0.016,
          elapsed: 0,
          curve: loop.curve,
          curveLengthM: loop.lengthM,
          baseSwimSpeedMps: 0.96,
          waterCeilingY: world.TAILRACE_WATER_Y - 0.12,
          laneAmplitudeM: 0.38,
        },
      }
    })(),
  ]

  const carpColor = new THREE.Color()
  const carpPalette = ['#e58734', '#f0aa3c', '#d95d39', '#e8c56b']
  const carpStates: CarpAgentState[] = []
  for (let i = 0; i < carpCount; i++) {
    const groupSpec = carpLoops[i % carpLoops.length]
    carpColor.set(carpPalette[i % carpPalette.length])
    carpInstanced.setColorAt(i, carpColor)
    const schoolRank = Math.floor(i / carpLoops.length)
    const laneOffsetM = ((schoolRank % 5) - 2) * 0.28
    const depthOffsetM = -(i % 3) * 0.06
    const burstState = createBurstAndCoastFishMemberState(groupSpec.loop.curve, {
      initialU: (i / carpCount) % 1.0,
      baseSwimSpeedMps: 0.92 + (i % 5) * 0.12,
      laneOffsetM,
      depthOffsetM,
      seed: 4401 + i * 37,
    })
    carpStates.push({
      focalZone: groupSpec.focal,
      waterY: groupSpec.waterY,
      burstState,
      stepParams: groupSpec.stepParams,
      lateralPhase: i * 1.37,
      scale: 0.82 + (i % 4) * 0.14,
    })
  }
  if (carpInstanced.instanceColor) carpInstanced.instanceColor.needsUpdate = true

  // ==========================================================================
  // 4. Stealth-Stalking & Foraging Shoreline Wading Egrets (8 Egrets, `1.5m–3.5m` Shore Arcs)
  // ==========================================================================
  const fishSpotLm = world.landmarks.diem_cau_ca_fishing_spot
  const egretHints: ReadonlyArray<{
    x: number
    z: number
    waterY: number
    isWater: (x: number, z: number) => boolean
    focal: CorridorFocalId | 'background'
  }> = [
    { x: cafeLm.x - 12, z: cafeLm.z - 10, waterY: world.TAILRACE_WATER_Y, isWater: (x, z) => world.isTailraceWater(x, z), focal: 'town_cafe_promenade' },
    { x: cafeLm.x - 22, z: cafeLm.z + 4, waterY: world.TAILRACE_WATER_Y, isWater: (x, z) => world.isTailraceWater(x, z), focal: 'town_cafe_promenade' },
    { x: campLm.x - 14, z: campLm.z - 12, waterY: world.TAILRACE_WATER_Y, isWater: (x, z) => world.isTailraceWater(x, z), focal: 'camping_meadow_overlook' },
    { x: campLm.x - 8, z: campLm.z + 10, waterY: world.TAILRACE_WATER_Y, isWater: (x, z) => world.isTailraceWater(x, z), focal: 'camping_meadow_overlook' },
    { x: pierLm.x - 8, z: pierLm.z + 10, waterY: world.RESERVOIR_WATER_Y, isWater: (x, z) => world.isReservoirWater(x, z), focal: 'bridge_pier_waterfront' },
    { x: pierLm.x + 10, z: pierLm.z + 14, waterY: world.RESERVOIR_WATER_Y, isWater: (x, z) => world.isReservoirWater(x, z), focal: 'bridge_pier_waterfront' },
    { x: fishSpotLm.x + 6, z: fishSpotLm.z - 8, waterY: world.RESERVOIR_WATER_Y, isWater: (x, z) => world.isReservoirWater(x, z), focal: 'background' },
    { x: fishSpotLm.x - 8, z: fishSpotLm.z - 6, waterY: world.RESERVOIR_WATER_Y, isWater: (x, z) => world.isReservoirWater(x, z), focal: 'background' },
  ]

  const egretStates: WadingEgretState[] = egretHints.map((eh, idx) => {
    const egSeed = 601 + idx * 37
    const rig = createSculptedWhiteEgretRig({
      scale: 1.48,
      seed: egSeed,
      sharedUniforms,
    })
    rig.strikeRippleRing.renderOrder = 14
    const contourArc = buildShallowWadingContourArc(world, eh.x, eh.z, eh.waterY, eh.isWater, idx)
    addDebugCurve(contourArc.curve, 36)

    const u0 = (idx * 0.17) % 1.0
    sampleClosedCurveTangentAndCurvatureZeroGC(contourArc.curve, u0, _ptB, _tanA)
    const initYaw = Math.atan2(_tanA.x, _tanA.z)
    const wadeY =
      THREE.MathUtils.clamp(
        world.getWalkableHeight(_ptB.x, _ptB.z),
        eh.waterY - 0.18,
        eh.waterY + 0.24,
      ) + 0.003

    rig.group.position.set(_ptB.x, wadeY, _ptB.z)
    rig.group.rotation.y = initYaw
    root.add(rig.group)

    return {
      focalZone: eh.focal,
      rig,
      curve: contourArc.curve,
      lengthM: contourArc.lengthM,
      waterY: eh.waterY,
      waterFacingYawRad: contourArc.waterFacingYawRad,
      u: u0,
      x: _ptB.x,
      z: _ptB.z,
      yawRad: initYaw,
      speedMps: 0.36,
      stalkCruiseSpeedMps: 0.38 + (idx % 3) * 0.05,
      phaseOffset: idx * 2.15,
      rigPhaseSeed: (egSeed % 89) * 0.23,
      accumRigDt: 0,
    }
  })

  // ==========================================================================
  // 5. Two Thermal-Gliding & Flap-Climbing Soaring Bird Flocks (18 3-Joint Cambered-Wing Birds)
  // ==========================================================================
  const spillWeir = world.spillwayProfile.weirCenter
  const spillPool = world.spillwayProfile.plungePoolCenter
  const flockCurveDam = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(spillWeir[0] - 25, world.DAM_CREST_Y + 24, spillWeir[1] + 25),
      new THREE.Vector3(spillPool[0] - 35, world.TAILRACE_WATER_Y + 46, spillPool[1] + 15),
      new THREE.Vector3(world.landmarks.powerhouse.x - 15, world.TAILRACE_WATER_Y + 52, world.landmarks.powerhouse.z + 55),
      new THREE.Vector3(damLm.x + 45, world.DAM_CREST_Y + 28, damLm.z - 55),
      new THREE.Vector3(spillWeir[0] + 55, world.DAM_CREST_Y + 32, spillWeir[1] - 45),
    ],
    true,
    'centripetal',
  )
  flockCurveDam.arcLengthDivisions = 240
  flockCurveDam.updateArcLengths()
  const flockLenDam = flockCurveDam.getLength()
  addDebugCurve(flockCurveDam)

  const flockCurveBridge = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(bridgeLm.x + 25, world.TAILRACE_WATER_Y + 34, bridgeLm.z - 25),
      new THREE.Vector3(cafeLm.x - 18, world.TAILRACE_WATER_Y + 38, cafeLm.z - 12),
      new THREE.Vector3(campLm.x + 12, world.TAILRACE_WATER_Y + 44, campLm.z - 8),
      new THREE.Vector3(bridgeLm.x - 35, world.TAILRACE_WATER_Y + 36, bridgeLm.z + 28),
    ],
    true,
    'centripetal',
  )
  flockCurveBridge.arcLengthDivisions = 240
  flockCurveBridge.updateArcLengths()
  const flockLenBridge = flockCurveBridge.getLength()
  addDebugCurve(flockCurveBridge)

  const birdStates: BirdAgentState[] = []
  const damFlockThermalStates: ThermalBirdFlockMemberState[] = []
  const bridgeFlockThermalStates: ThermalBirdFlockMemberState[] = []

  // Pre-allocated zero-GC thermal step parameter structs reused every frame in `update()`
  const damFlockStepParams: ThermalBirdFlockStepParams = {
    dt: 0.016,
    elapsed: 0,
    curve: flockCurveDam,
    curveLengthM: flockLenDam,
    cruiseSpeedMps: 9.0,
    cyclePeriodSec: 8.6,
    climbAltitudeAmpM: 2.35,
    bankScale: 1.0,
  }
  const bridgeFlockStepParams: ThermalBirdFlockStepParams = {
    dt: 0.016,
    elapsed: 0,
    curve: flockCurveBridge,
    curveLengthM: flockLenBridge,
    cruiseSpeedMps: 8.6,
    cyclePeriodSec: 9.2,
    climbAltitudeAmpM: 2.15,
    bankScale: 1.0,
  }

  const spawnThermalFlock = (
    flockIdx: 0 | 1,
    curve: THREE.CatmullRomCurve3,
    lengthM: number,
    focalZone: CorridorFocalId,
    count: number,
    baseU: number,
    seedBase: number,
    baseCruiseSpeedMps: number,
    flockArrayOut: ThermalBirdFlockMemberState[],
  ): void => {
    for (let i = 0; i < count; i++) {
      const birdRoot = new THREE.Group()
      const bankNode = new THREE.Group()
      birdRoot.add(bankNode)

      const rank = Math.floor((i + 1) / 2)
      const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1
      // Cohesive V/echelon seed ripple so flap-climb -> thermal-glide cascades gracefully down the V-formation
      const formationSeed = seedBase + rank * 2 + (side > 0 ? 1 : 0)

      const egretRig = createSoaringEgretBirdRig({
        scale: 1.55,
        seed: seedBase + i * 19,
        sharedUniforms,
      })
      bankNode.add(egretRig.group)
      root.add(birdRoot)

      const u = (baseU - rank * (4.35 / lengthM) + 1.0) % 1.0
      const slotRightM = side * rank * 2.15
      // Wingtip vortex upwash spacing: trailing wingmen ride slightly higher along the V arms
      const slotUpM = rank * 0.34 + (i % 2) * 0.28

      const thermalState = createThermalBirdMemberState(curve, {
        initialU: u,
        cruiseSpeedMps: baseCruiseSpeedMps,
        slotRightM,
        slotUpM,
        seed: formationSeed,
      })
      flockArrayOut.push(thermalState)

      birdRoot.position.set(thermalState.x, thermalState.y, thermalState.z)
      birdRoot.rotation.y = thermalState.yawRad

      const birdIdx = birdStates.length
      const acousticView: MutableAcousticBirdView = {
        id: `soaring_bird_${birdIdx}`,
        focalZone,
        root: birdRoot,
        speedMps: thermalState.speedMps,
        getYawRad: () => thermalState.yawRad,
      }

      birdStates.push({
        focalZone,
        flockIdx,
        root: birdRoot,
        bankNode,
        egretRig,
        thermalState,
        speedMps: thermalState.speedMps,
        yawRad: thermalState.yawRad,
        rollRad: thermalState.rollRad,
        accumRigDt: 0,
        acousticView,
      })
    }
  }

  spawnThermalFlock(0, flockCurveDam, flockLenDam, 'dam_spillway_grid', 9, 0.14, 1404, 9.0, damFlockThermalStates)
  spawnThermalFlock(1, flockCurveBridge, flockLenBridge, 'camping_meadow_overlook', 9, 0.52, 1612, 8.6, bridgeFlockThermalStates)

  // ==========================================================================
  // ==========================================================================
  // 6. Highland Mammals, Endemic `Voọc Mũi Hếch` Troops, Poultry, Ducks, Sinuous Fish & Butterflies
  // ==========================================================================
  const walkableHeightFn = (x: number, z: number): number => sampleWalkableY(x, z)

  // 6A. Two Grazing/Herding `Trâu Bản` + Trailing `Nghé Con` + Perched Cattle Egret + `Chó Bắc Hà` Packs
  const mammalPacks: Array<{
    focalZone: CorridorFocalId
    pack: NaHangMammalHerdPackResult
    count: number
    accumRigDt: number
  }> = []
  const craftMeadowPack = createNaHangMammalHerdPack({
    sharedUniforms,
    seed: 2101,
    getWalkableHeight: walkableHeightFn,
    buffaloRouteXZ: [
      [-618.0, 282.0],
      [-600.0, 279.0],
      [-592.0, 294.0],
      [-612.0, 302.0],
    ],
    dogRouteXZ: [
      [-606.0, 250.0],
      [-584.0, 252.0],
      [-580.0, 268.0],
      [-602.0, 266.0],
    ],
  })
  root.add(craftMeadowPack.group)
  mammalPacks.push({
    focalZone: 'town_cafe_promenade',
    pack: craftMeadowPack,
    count: craftMeadowPack.buffaloes.length + craftMeadowPack.dogs.length,
    accumRigDt: 0,
  })

  const campingMeadowPack = createNaHangMammalHerdPack({
    sharedUniforms,
    seed: 2309,
    getWalkableHeight: walkableHeightFn,
    buffaloRouteXZ: [
      [campLm.x + 14.0, campLm.z - 12.0],
      [campLm.x + 28.0, campLm.z - 8.0],
      [campLm.x + 26.0, campLm.z + 12.0],
      [campLm.x + 12.0, campLm.z + 10.0],
    ],
    dogRouteXZ: [
      [campLm.x - 4.0, campLm.z + 6.0],
      [campLm.x + 10.0, campLm.z + 8.0],
      [campLm.x + 8.0, campLm.z + 18.0],
      [campLm.x - 6.0, campLm.z + 16.0],
    ],
  })
  root.add(campingMeadowPack.group)
  mammalPacks.push({
    focalZone: 'camping_meadow_overlook',
    pack: campingMeadowPack,
    count: campingMeadowPack.buffaloes.length + campingMeadowPack.dogs.length,
    accumRigDt: 0,
  })

  // Pre-register fauna reaction records & zero-GC dynamic collision circles (`scooters`, `buffaloes`, `dogs`)
  const faunaRecords: FaunaReactionRecord[] = []
  const faunaMap = new Map<string, FaunaReactionRecord>()
  const dynamicObstacles: KineticObstacleCircle[] = []

  for (let i = 0; i < scooterStates.length; i++) {
    const sc = scooterStates[i]
    dynamicObstacles.push({
      id: sc.id,
      tag: 'scooter',
      x: sc.root.position.x,
      y: sc.root.position.y,
      z: sc.root.position.z,
      radiusM: 0.72,
    })
  }

  mammalPacks.forEach((mp, pIdx) => {
    mp.pack.buffaloes.forEach((bf, bIdx) => {
      const id = `buffalo_${pIdx}_${bIdx}`
      const rec: FaunaReactionRecord = {
        id,
        kind: 'buffalo',
        packIndex: pIdx,
        group: bf.group,
        buffaloRig: bf,
        interactRemSec: 0,
        interactAgeSec: 0,
      }
      faunaRecords.push(rec)
      faunaMap.set(id, rec)
      dynamicObstacles.push({
        id,
        tag: 'buffalo',
        x: bf.group.position.x,
        y: bf.group.position.y,
        z: bf.group.position.z,
        radiusM: bIdx === 0 ? 1.05 : 0.78,
      })
    })
    mp.pack.dogs.forEach((dg, dIdx) => {
      const id = `dog_${pIdx}_${dIdx}`
      const rec: FaunaReactionRecord = {
        id,
        kind: 'dog',
        packIndex: pIdx,
        group: dg.group,
        dogRig: dg,
        interactRemSec: 0,
        interactAgeSec: 0,
      }
      faunaRecords.push(rec)
      faunaMap.set(id, rec)
      dynamicObstacles.push({
        id,
        tag: 'dog',
        x: dg.group.position.x,
        y: dg.group.position.y,
        z: dg.group.position.z,
        radiusM: 0.48,
      })
    })
  })

  // 6B. Two Endemic `Voọc Mũi Hếch` (Tonkin Snub-Nosed Monkey) Karst/Canopy Focal Troops
  const campMonkeySpot = resolveForestedHillsidePerchSpot(
    world,
    campLm.x - 4.1,
    campLm.z - 15.5,
    campLm.x + 6.0,
    campLm.z + 4.0,
  )
  const cafeMonkeySpot = resolveForestedHillsidePerchSpot(
    world,
    cafeLm.x - 13.4,
    cafeLm.z + 13.5,
    cafeLm.x,
    cafeLm.z,
  )

  const monkeyTroops: MonkeyTroopEntry[] = [
    (() => {
      const troop = createTonkinMonkeyCanopyTroop({
        count: 4,
        centerXZ: [campMonkeySpot.x, campMonkeySpot.z],
        getWalkableHeight: walkableHeightFn,
        includeCanopyPerch: true,
        dioramaScale: 1.28,
        seed: 2609,
        sharedUniforms,
      })
      troop.group.rotation.y = campMonkeySpot.yawRad
      root.add(troop.group)
      return {
        focalZone: 'camping_meadow_overlook' as CorridorFocalId,
        worldX: campMonkeySpot.x,
        worldZ: campMonkeySpot.z,
        accumRigDt: 0,
        troop,
      }
    })(),
    (() => {
      const troop = createTonkinMonkeyCanopyTroop({
        count: 3,
        centerXZ: [cafeMonkeySpot.x, cafeMonkeySpot.z],
        getWalkableHeight: walkableHeightFn,
        includeCanopyPerch: true,
        dioramaScale: 1.24,
        seed: 2741,
        sharedUniforms,
      })
      troop.group.rotation.y = cafeMonkeySpot.yawRad
      root.add(troop.group)
      return {
        focalZone: 'town_cafe_promenade' as CorridorFocalId,
        worldX: cafeMonkeySpot.x,
        worldZ: cafeMonkeySpot.z,
        accumRigDt: 0,
        troop,
      }
    })(),
  ]

  // 6C. Two `Đàn Gà Bản` Homestead Chicken Flocks (Crowing Rooster + Foraging Hens + Boid-Lite Chicks)
  const chickenFlocks: Array<{
    focalZone: CorridorFocalId
    centerX: number
    centerZ: number
    flock: HighlandChickenFlockResult
  }> = [
    {
      focalZone: 'town_cafe_promenade',
      centerX: -584.5,
      centerZ: 253.5,
      flock: createHighlandChickenFlockGroup({
        centerXZ: [-584.5, 253.5],
        radiusM: 2.6,
        getGroundY: walkableHeightFn,
        roosterCount: 1,
        henCount: 2,
        chickCount: 5,
        dioramaScale: 1.38,
        seed: 3107,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'camping_meadow_overlook',
      centerX: campLm.x - 9.0,
      centerZ: campLm.z + 11.0,
      flock: createHighlandChickenFlockGroup({
        centerXZ: [campLm.x - 9.0, campLm.z + 11.0],
        radiusM: 2.4,
        getGroundY: walkableHeightFn,
        roosterCount: 1,
        henCount: 2,
        chickCount: 4,
        dioramaScale: 1.36,
        seed: 3209,
        sharedUniforms,
      }),
    },
  ]
  for (const cf of chickenFlocks) root.add(cf.flock.group)

  // 6D. Two `Vịt Bầu Suối` Paddling & Dabbling Stream Duck Flocks (Validated Calm Water Pockets)
  const cafeDuckPocket = resolveCalmWaterLoopPocket(
    world,
    cafeLm.x - 19.5,
    cafeLm.z - 8.0,
    3.1,
    world.TAILRACE_WATER_Y,
    (x, z) => world.isTailraceWater(x, z),
    0.45,
  )
  const pierDuckPocket = resolveCalmWaterLoopPocket(
    world,
    pierLm.x + 22.0,
    pierLm.z - 8.0,
    3.0,
    world.RESERVOIR_WATER_Y,
    (x, z) => world.isReservoirWater(x, z),
    0.55,
  )
  const duckFlocks: Array<{
    focalZone: CorridorFocalId
    waterY: number
    centerX: number
    centerZ: number
    accumRigDt: number
    flock: StreamDuckFlockResult
  }> = [
    {
      focalZone: 'town_cafe_promenade',
      waterY: cafeDuckPocket.waterY,
      centerX: cafeDuckPocket.centerXZ[0],
      centerZ: cafeDuckPocket.centerXZ[1],
      accumRigDt: 0,
      flock: createStreamDuckFlockGroup({
        centerXZ: cafeDuckPocket.centerXZ,
        loopPointsXZ: cafeDuckPocket.loopPointsXZ,
        radiusM: 3.1,
        waterY: cafeDuckPocket.waterY,
        count: 4,
        dioramaScale: 1.35,
        seed: 4111,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'bridge_pier_waterfront',
      waterY: pierDuckPocket.waterY,
      centerX: pierDuckPocket.centerXZ[0],
      centerZ: pierDuckPocket.centerXZ[1],
      accumRigDt: 0,
      flock: createStreamDuckFlockGroup({
        centerXZ: pierDuckPocket.centerXZ,
        loopPointsXZ: pierDuckPocket.loopPointsXZ,
        radiusM: 3.0,
        waterY: pierDuckPocket.waterY,
        count: 4,
        dioramaScale: 1.35,
        seed: 4219,
        sharedUniforms,
      }),
    },
  ]
  for (const df of duckFlocks) {
    for (const dk of df.flock.ducks) {
      dk.wakeRipple.renderOrder = 14
      dk.wakeRippleOuter.renderOrder = 14
    }
    root.add(df.flock.group)
  }

  // 6E. Three 5-Segment Carangiform Burst-and-Coast `Cá Lăng` & `Cá Chép Vàng` Schools in Crystal Shallows
  const cafeFishPocket = resolveCalmWaterLoopPocket(
    world,
    cafeLm.x - 21.0,
    cafeLm.z - 9.0,
    3.6,
    world.TAILRACE_WATER_Y,
    (x, z) => world.isTailraceWater(x, z),
    0.9,
  )
  const cageFishPocket = resolveCalmWaterLoopPocket(
    world,
    bcLm.x - 10.0,
    bcLm.z + 18.0,
    4.0,
    world.RESERVOIR_WATER_Y,
    (x, z) => world.isReservoirWater(x, z),
    1.2,
  )
  const campFishPocket = resolveCalmWaterLoopPocket(
    world,
    campLm.x - 32.0,
    campLm.z - 22.0,
    3.5,
    world.TAILRACE_WATER_Y,
    (x, z) => world.isTailraceWater(x, z),
    0.85,
  )

  const sinuousFishSchools: Array<{
    focalZone: CorridorFocalId
    waterY: number
    centerX: number
    centerZ: number
    school: SinuousRiverFishSchoolResult
  }> = [
    {
      focalZone: 'town_cafe_promenade',
      waterY: cafeFishPocket.waterY,
      centerX: cafeFishPocket.centerXZ[0],
      centerZ: cafeFishPocket.centerXZ[1],
      school: createSinuousRiverFishSchoolGroup({
        centerXZ: cafeFishPocket.centerXZ,
        loopPointsXZ: cafeFishPocket.loopPointsXZ,
        radiusM: 3.6,
        swimY: cafeFishPocket.waterY - 0.28,
        waterCeilingY: cafeFishPocket.waterY,
        variants: ['ca_lang_catfish', 'golden_carp', 'golden_carp'],
        dioramaScale: 1.42,
        seed: 5101,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'bridge_pier_waterfront',
      waterY: cageFishPocket.waterY,
      centerX: cageFishPocket.centerXZ[0],
      centerZ: cageFishPocket.centerXZ[1],
      school: createSinuousRiverFishSchoolGroup({
        centerXZ: cageFishPocket.centerXZ,
        loopPointsXZ: cageFishPocket.loopPointsXZ,
        radiusM: 4.0,
        swimY: cageFishPocket.waterY - 0.30,
        waterCeilingY: cageFishPocket.waterY,
        variants: ['ca_lang_catfish', 'ca_lang_catfish', 'golden_carp'],
        dioramaScale: 1.45,
        seed: 5203,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'camping_meadow_overlook',
      waterY: campFishPocket.waterY,
      centerX: campFishPocket.centerXZ[0],
      centerZ: campFishPocket.centerXZ[1],
      school: createSinuousRiverFishSchoolGroup({
        centerXZ: campFishPocket.centerXZ,
        loopPointsXZ: campFishPocket.loopPointsXZ,
        radiusM: 3.5,
        swimY: campFishPocket.waterY - 0.28,
        waterCeilingY: campFishPocket.waterY,
        variants: ['ca_lang_catfish', 'golden_carp', 'golden_carp'],
        dioramaScale: 1.4,
        seed: 5309,
        sharedUniforms,
      }),
    },
  ]
  for (const sf of sinuousFishSchools) {
    sf.school.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.renderOrder = 5
    })
    root.add(sf.school.group)
  }

  // 6F. Three `Bướm Phượng Xanh` (`Papilio paris`) Swallowtail Butterfly Swarms (Flower-Hop & Lissajous Flight)
  const butterflySwarms: Array<{
    focalZone: CorridorFocalId
    centerX: number
    centerZ: number
    swarm: SwallowtailButterflySwarmResult
  }> = [
    {
      focalZone: 'town_cafe_promenade',
      centerX: -576.0,
      centerZ: 241.0,
      swarm: createSwallowtailButterflySwarmGroup({
        count: 7,
        centerXZ: [-576.0, 241.0],
        radiusM: 3.4,
        heightRangeM: [0.65, 2.1],
        getGroundY: walkableHeightFn,
        dioramaScale: 1.45,
        seed: 6101,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'town_cafe_promenade',
      centerX: cafeLm.x + 5.5,
      centerZ: cafeLm.z - 5.5,
      swarm: createSwallowtailButterflySwarmGroup({
        count: 6,
        centerXZ: [cafeLm.x + 5.5, cafeLm.z - 5.5],
        radiusM: 2.8,
        heightRangeM: [0.6, 1.9],
        getGroundY: walkableHeightFn,
        dioramaScale: 1.42,
        seed: 6203,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'camping_meadow_overlook',
      centerX: campLm.x + 6.0,
      centerZ: campLm.z + 5.0,
      swarm: createSwallowtailButterflySwarmGroup({
        count: 6,
        centerXZ: [campLm.x + 6.0, campLm.z + 5.0],
        radiusM: 3.2,
        heightRangeM: [0.55, 1.85],
        getGroundY: walkableHeightFn,
        dioramaScale: 1.42,
        seed: 6307,
        sharedUniforms,
      }),
    },
  ]
  for (const bs of butterflySwarms) root.add(bs.swarm.group)

  // Enforce 100% Matte Gouache material rules across all kinetic meshes
  enforceFaunaGouache(root, sharedUniforms)
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const mList = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mList) {
      if (m instanceof THREE.MeshStandardMaterial) {
        enforceGhibliGouacheMaterial(m, sharedUniforms)
      }
    }
  })

  if (skySys) {
    skySys.registerNocturnalMaterials(nocturnalMaterials, 1.15)
  }

  let currentQualityTier: RenderQualityTier = options.qualityTier ?? 'high'
  const isCaptureMode = Boolean(options.isCaptureMode)
  const useMacroFaunaJoints = !isCaptureMode

  // Coalesce static solid-color gouache leaf meshes inside every kinetic Group/joint pivot
  // without altering any bone Groups or directly mutated leaf Mesh refs (`eyelids`, `hooves`, `wheels`).
  const coalescedGeos: THREE.BufferGeometry[] = []
  const coalescedMats: THREE.Material[] = []
  const protectedKineticMats = new Set<THREE.Material>(nocturnalMaterials)
  const kineticExcludedMeshes = new Set<THREE.Object3D>()

  for (let i = 0; i < boatStates.length; i++) {
    const b = boatStates[i]
    if (b.flagNode) kineticExcludedMeshes.add(b.flagNode)
    kineticExcludedMeshes.add(b.wakeMesh)
    kineticExcludedMeshes.add(b.trailingWakeMesh)
    kineticExcludedMeshes.add(b.bowSprayInst)
  }
  for (let i = 0; i < scooterStates.length; i++) {
    const sc = scooterStates[i]
    kineticExcludedMeshes.add(sc.wheelFront)
    kineticExcludedMeshes.add(sc.wheelRear)
    if (!useMacroFaunaJoints) {
      if (sc.rider.rig.eyelidL) kineticExcludedMeshes.add(sc.rider.rig.eyelidL)
      if (sc.rider.rig.eyelidR) kineticExcludedMeshes.add(sc.rider.rig.eyelidR)
    }
    if (sc.rider.rig.pinwheelRotor) kineticExcludedMeshes.add(sc.rider.rig.pinwheelRotor)
  }
  for (let i = 0; i < egretStates.length; i++) {
    const er = egretStates[i].rig
    if (!useMacroFaunaJoints) {
      if (er.eyelidL) kineticExcludedMeshes.add(er.eyelidL)
      if (er.eyelidR) kineticExcludedMeshes.add(er.eyelidR)
    }
    kineticExcludedMeshes.add(er.strikeRippleRing)
  }
  for (let i = 0; i < birdStates.length; i++) {
    const sr = birdStates[i].egretRig.studioRig
    if (!useMacroFaunaJoints) {
      if (sr.eyelidL) kineticExcludedMeshes.add(sr.eyelidL)
      if (sr.eyelidR) kineticExcludedMeshes.add(sr.eyelidR)
      if (sr.beakLower) kineticExcludedMeshes.add(sr.beakLower)
    }
  }
  for (let i = 0; i < mammalPacks.length; i++) {
    const pack = mammalPacks[i].pack
    if (useMacroFaunaJoints) continue
    for (let b = 0; b < pack.buffaloes.length; b++) {
      const bf = pack.buffaloes[b]
      kineticExcludedMeshes.add(bf.eyelidL)
      kineticExcludedMeshes.add(bf.eyelidR)
      const qLegs = bf.studioRig.legs
      kineticExcludedMeshes.add(qLegs.frontL.hoofMesh)
      kineticExcludedMeshes.add(qLegs.frontR.hoofMesh)
      kineticExcludedMeshes.add(qLegs.hindL.hoofMesh)
      kineticExcludedMeshes.add(qLegs.hindR.hoofMesh)
    }
    for (let d = 0; d < pack.dogs.length; d++) {
      const dg = pack.dogs[d]
      kineticExcludedMeshes.add(dg.eyelidL)
      kineticExcludedMeshes.add(dg.eyelidR)
      const qLegs = dg.studioRig.legs
      kineticExcludedMeshes.add(qLegs.frontL.hoofMesh)
      kineticExcludedMeshes.add(qLegs.frontR.hoofMesh)
      kineticExcludedMeshes.add(qLegs.hindL.hoofMesh)
      kineticExcludedMeshes.add(qLegs.hindR.hoofMesh)
    }
  }
  for (let i = 0; i < monkeyTroops.length; i++) {
    if (useMacroFaunaJoints) continue
    const monkeys = monkeyTroops[i].troop.monkeys
    for (let m = 0; m < monkeys.length; m++) {
      const mk = monkeys[m]
      if (mk.eyelidL) kineticExcludedMeshes.add(mk.eyelidL)
      if (mk.eyelidR) kineticExcludedMeshes.add(mk.eyelidR)
      const qLegs = mk.studioRig?.legs
      if (qLegs?.frontL?.hoofMesh) kineticExcludedMeshes.add(qLegs.frontL.hoofMesh)
      if (qLegs?.frontR?.hoofMesh) kineticExcludedMeshes.add(qLegs.frontR.hoofMesh)
      if (qLegs?.hindL?.hoofMesh) kineticExcludedMeshes.add(qLegs.hindL.hoofMesh)
      if (qLegs?.hindR?.hoofMesh) kineticExcludedMeshes.add(qLegs.hindR.hoofMesh)
    }
  }
  for (let i = 0; i < chickenFlocks.length; i++) {
    if (useMacroFaunaJoints) continue
    const birds = chickenFlocks[i].flock.birds
    for (let b = 0; b < birds.length; b++) {
      const ch = birds[b]
      if (ch.eyelidL) kineticExcludedMeshes.add(ch.eyelidL)
      if (ch.eyelidR) kineticExcludedMeshes.add(ch.eyelidR)
      if (ch.beakLower) kineticExcludedMeshes.add(ch.beakLower)
    }
  }
  for (let i = 0; i < duckFlocks.length; i++) {
    const ducks = duckFlocks[i].flock.ducks
    for (let d = 0; d < ducks.length; d++) {
      const dk = ducks[d]
      kineticExcludedMeshes.add(dk.wakeRipple)
      kineticExcludedMeshes.add(dk.wakeRippleOuter)
      if (!useMacroFaunaJoints) {
        if (dk.studioRig.eyelidL) kineticExcludedMeshes.add(dk.studioRig.eyelidL)
        if (dk.studioRig.eyelidR) kineticExcludedMeshes.add(dk.studioRig.eyelidR)
        if (dk.studioRig.beakLower) kineticExcludedMeshes.add(dk.studioRig.beakLower)
      }
    }
  }

  const pushDefined = (
    out: THREE.Object3D[],
    objs: ReadonlyArray<THREE.Object3D | null | undefined>,
  ): void => {
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i]
      if (o) out.push(o)
    }
  }

  const collectQuadrupedJointRoots = (
    sr: QuadrupedStudioRig,
    extra: ReadonlyArray<THREE.Object3D | null | undefined> = [],
  ): THREE.Object3D[] => {
    const out: THREE.Object3D[] = []
    pushDefined(out, [
      sr.bodyGroup,
      sr.pelvisGroup,
      sr.lumbarGroup,
      sr.thoracicGroup,
      sr.spineGroup,
      sr.cervicalBasePivot,
      sr.neckPivot,
      sr.cervicalUpperPivot,
      sr.headPivot,
      sr.jawPivot,
      sr.tongueMesh,
      sr.earL,
      sr.earR,
      sr.eyelidL,
      sr.eyelidR,
      sr.tailBase,
      sr.tailMid,
      sr.tailTip,
      sr.cattleEgretNode,
      sr.egretNeckPivot,
      sr.egretWingL,
      sr.egretWingR,
    ])
    const legs = [sr.legs.frontL, sr.legs.frontR, sr.legs.hindL, sr.legs.hindR]
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i]
      pushDefined(out, [
        l.upperPivot,
        l.lowerPivot,
        l.hockCarpusPivot,
        l.fetlockPasternPivot,
        l.hoofMesh,
      ])
    }
    pushDefined(out, extra)
    return out
  }

  const collectAvianJointRoots = (
    sr: AvianStudioRig,
    extra: ReadonlyArray<THREE.Object3D | null | undefined> = [],
  ): THREE.Object3D[] => {
    const out: THREE.Object3D[] = []
    pushDefined(out, [
      sr.keelBodyGroup,
      sr.neckBase,
      sr.neckMid,
      sr.neckUpper,
      sr.headPivot,
      sr.beakUpper,
      sr.beakLower,
      sr.eyelidL,
      sr.eyelidR,
      sr.tailFanPivot,
      sr.wattlePivotL,
      sr.wattlePivotR,
      sr.breastPlumesPivot,
      sr.backPlumesPivot,
      sr.trailingLegsPivot,
      sr.paddleL,
      sr.paddleR,
      sr.wakeRipple,
    ])
    const wings: ReadonlyArray<AvianWingChain> = [sr.wingL, sr.wingR]
    for (let i = 0; i < wings.length; i++) {
      const w = wings[i]
      out.push(w.shoulderPivot, w.ulnaElbowPivot, w.handCarpusPivot)
      for (let c = 0; c < w.handCarpusPivot.children.length; c++) {
        const ch = w.handCarpusPivot.children[c]
        if (ch instanceof THREE.Group) out.push(ch)
      }
    }
    const legs: ReadonlyArray<AvianAnatomicalLeg | null> = [sr.legL, sr.legR]
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i]
      if (!l) continue
      out.push(
        l.hipPivot,
        l.tibiotarsusPivot,
        l.hockPivot,
        l.tarsusPivot,
        l.footPivot,
        l.toesSplayPivot,
      )
    }
    pushDefined(out, extra)
    return out
  }

  const collectFishJointRoots = (sr: CarangiformFishRig): THREE.Object3D[] => {
    const out: THREE.Object3D[] = []
    pushDefined(out, [
      sr.headOperculum,
      sr.gillL,
      sr.gillR,
      sr.barbelL,
      sr.barbelR,
      sr.chinBarbelL,
      sr.chinBarbelR,
      sr.trunkAnt,
      sr.pectoralL,
      sr.pectoralR,
      sr.trunkMid,
      sr.dorsalFin,
      sr.caudalPeduncle,
      sr.caudalFin,
    ])
    return out
  }

  const collectButterflyJointRoots = (
    sr: ButterflyLepidopteraRig,
    extra: ReadonlyArray<THREE.Object3D | null | undefined> = [],
  ): THREE.Object3D[] => {
    const out: THREE.Object3D[] = []
    pushDefined(out, [
      sr.thoraxPivot,
      sr.abdomenPivot,
      sr.forewingL,
      sr.forewingR,
      sr.hindwingL,
      sr.hindwingR,
      sr.proboscisPivot,
      sr.antennaL,
      sr.antennaR,
      ...extra,
    ])
    return out
  }

  const sharedFaunaCoalesceMats = new Map<string, THREE.MeshStandardMaterial>()
  const coalescedSkeletons: THREE.Skeleton[] = []

  for (let i = 0; i < boatStates.length; i++) {
    const b = boatStates[i]
    kineticExcludedMeshes.add(b.wakeMesh)
    kineticExcludedMeshes.add(b.trailingWakeMesh)
    kineticExcludedMeshes.add(b.bowSprayInst)
    if (b.flagNode) kineticExcludedMeshes.add(b.flagNode)
    coalesceBelowJoints(b.root, b.hullNode !== b.root ? [b.hullNode] : [], {
      excludeObjects: kineticExcludedMeshes,
      protectedMaterials: protectedKineticMats,
      sharedUniforms,
      sharedMaterialCache: sharedFaunaCoalesceMats,
      extraGeometries: coalescedGeos,
      extraMaterials: coalescedMats,
    })
  }
  for (let i = 0; i < scooterStates.length; i++) {
    const sc = scooterStates[i]
    const scooterJoints: THREE.Object3D[] = [
      sc.bankGroup,
      sc.wheelFront,
      sc.wheelRear,
      sc.rider.group,
      ...collectCharacterJointRoots(sc.rider.rig),
    ]
    coalesceRigToSkinnedMeshes(sc.root, scooterJoints, {
      excludeObjects: kineticExcludedMeshes,
      protectedMaterials: protectedKineticMats,
      sharedUniforms,
      sharedMaterialCache: sharedFaunaCoalesceMats,
      extraGeometries: coalescedGeos,
      extraMaterials: coalescedMats,
      extraSkeletons: coalescedSkeletons,
      bakeProceduralMapsAndLowEmissive: false,
      mergeFrontWithDoubleSide: true,
      boundingSpherePadM: 1.2,
    })
  }
  for (let i = 0; i < egretStates.length; i++) {
    const er = egretStates[i].rig
    const egretJoints = collectAvianJointRoots(er.studioRig, [
      er.pelvisPivot,
      er.headNode,
      er.lowerMandible,
      er.wingL,
      er.wingR,
      er.strikeRippleRing,
    ])
    coalesceRigToSkinnedMeshes(er.group, egretJoints, {
      excludeObjects: kineticExcludedMeshes,
      protectedMaterials: protectedKineticMats,
      sharedUniforms,
      sharedMaterialCache: sharedFaunaCoalesceMats,
      extraGeometries: coalescedGeos,
      extraMaterials: coalescedMats,
      extraSkeletons: coalescedSkeletons,
      bakeProceduralMapsAndLowEmissive: false,
      mergeFrontWithDoubleSide: true,
      boundingSpherePadM: 0.9,
    })
  }
  for (let i = 0; i < birdStates.length; i++) {
    const er = birdStates[i].egretRig
    const birdJoints = collectAvianJointRoots(er.studioRig, [
      er.fuselagePivot,
      er.shoulderL,
      er.ulnaL,
      er.handWingL,
      er.shoulderR,
      er.ulnaR,
      er.handWingR,
      er.tailPivot,
      er.trailingLegsPivot,
    ])
    coalesceRigToSkinnedMeshes(er.group, birdJoints, {
      excludeObjects: kineticExcludedMeshes,
      protectedMaterials: protectedKineticMats,
      sharedUniforms,
      sharedMaterialCache: sharedFaunaCoalesceMats,
      extraGeometries: coalescedGeos,
      extraMaterials: coalescedMats,
      extraSkeletons: coalescedSkeletons,
      bakeProceduralMapsAndLowEmissive: false,
      mergeFrontWithDoubleSide: true,
      boundingSpherePadM: 1.4,
    })
  }
  for (let i = 0; i < mammalPacks.length; i++) {
    const pack = mammalPacks[i].pack
    for (let b = 0; b < pack.buffaloes.length; b++) {
      const bf = pack.buffaloes[b]
      const joints = collectQuadrupedJointRoots(bf.studioRig, [bf.bodyGroup])
      coalesceRigToSkinnedMeshes(bf.group, joints, {
        excludeObjects: kineticExcludedMeshes,
        protectedMaterials: protectedKineticMats,
        sharedUniforms,
        sharedMaterialCache: sharedFaunaCoalesceMats,
        extraGeometries: coalescedGeos,
        extraMaterials: coalescedMats,
        extraSkeletons: coalescedSkeletons,
        bakeProceduralMapsAndLowEmissive: false,
        mergeFrontWithDoubleSide: true,
        boundingSpherePadM: 1.5,
      })
    }
    for (let d = 0; d < pack.dogs.length; d++) {
      const dg = pack.dogs[d]
      const joints = collectQuadrupedJointRoots(dg.studioRig, [
        dg.bodyGroup,
        dg.neckRuffGroup,
        dg.tailPivot,
      ])
      coalesceRigToSkinnedMeshes(dg.group, joints, {
        excludeObjects: kineticExcludedMeshes,
        protectedMaterials: protectedKineticMats,
        sharedUniforms,
        sharedMaterialCache: sharedFaunaCoalesceMats,
        extraGeometries: coalescedGeos,
        extraMaterials: coalescedMats,
        extraSkeletons: coalescedSkeletons,
        bakeProceduralMapsAndLowEmissive: false,
        mergeFrontWithDoubleSide: true,
        boundingSpherePadM: 0.9,
      })
    }
  }
  for (let i = 0; i < monkeyTroops.length; i++) {
    const troop = monkeyTroops[i].troop
    const monkeys = troop.monkeys
    for (let m = 0; m < monkeys.length; m++) {
      const mk = monkeys[m]
      const joints = collectQuadrupedJointRoots(mk.studioRig, [
        mk.bodyGroup,
        mk.armL.shoulderPivot,
        mk.armL.elbowPivot,
        mk.armL.wristHandPivot,
        mk.armL.heldLeafMesh,
        mk.armR.shoulderPivot,
        mk.armR.elbowPivot,
        mk.armR.wristHandPivot,
        mk.armR.heldLeafMesh,
        mk.infantNode,
      ])
      coalesceRigToSkinnedMeshes(mk.group, joints, {
        excludeObjects: kineticExcludedMeshes,
        protectedMaterials: protectedKineticMats,
        sharedUniforms,
        sharedMaterialCache: sharedFaunaCoalesceMats,
        extraGeometries: coalescedGeos,
        extraMaterials: coalescedMats,
        extraSkeletons: coalescedSkeletons,
        bakeProceduralMapsAndLowEmissive: false,
        mergeFrontWithDoubleSide: true,
        boundingSpherePadM: 0.9,
      })
    }
    // Also flatten static karst rocks & canopy perch branches inside the troop container (`mossyKarstAndCanopyPerchCluster`)
    coalesceStaticGouacheLeafMeshes(troop.group, {
      excludeObjects: new Set<THREE.Object3D>(monkeys.map((mk) => mk.group)),
      skipExcludedSubtrees: true,
      flattenStaticSubtree: true,
      protectedMaterials: protectedKineticMats,
      sharedUniforms,
      sharedMaterialCache: sharedFaunaCoalesceMats,
      extraGeometries: coalescedGeos,
      extraMaterials: coalescedMats,
      bakeProceduralMapsAndLowEmissive: useMacroFaunaJoints,
    })
  }
  for (let i = 0; i < chickenFlocks.length; i++) {
    const birds = chickenFlocks[i].flock.birds
    for (let b = 0; b < birds.length; b++) {
      const ch = birds[b]
      const joints = collectAvianJointRoots(ch.studioRig, [
        ch.bodyPivot,
        ch.wingL,
        ch.wingR,
        ch.tailPivot,
      ])
      coalesceRigToSkinnedMeshes(ch.group, joints, {
        excludeObjects: kineticExcludedMeshes,
        protectedMaterials: protectedKineticMats,
        sharedUniforms,
        sharedMaterialCache: sharedFaunaCoalesceMats,
        extraGeometries: coalescedGeos,
        extraMaterials: coalescedMats,
        extraSkeletons: coalescedSkeletons,
        bakeProceduralMapsAndLowEmissive: false,
        mergeFrontWithDoubleSide: true,
        boundingSpherePadM: 0.5,
      })
    }
  }
  for (let i = 0; i < duckFlocks.length; i++) {
    const ducks = duckFlocks[i].flock.ducks
    for (let d = 0; d < ducks.length; d++) {
      const dk = ducks[d]
      const joints = collectAvianJointRoots(dk.studioRig, [
        dk.bodyPivot,
        dk.neckPivot,
        dk.headPivot,
        dk.tailPivot,
        dk.wingL,
        dk.wingR,
        dk.paddleL,
        dk.paddleR,
        dk.wakeRipple,
        dk.wakeRippleOuter,
      ])
      coalesceRigToSkinnedMeshes(dk.group, joints, {
        excludeObjects: kineticExcludedMeshes,
        protectedMaterials: protectedKineticMats,
        sharedUniforms,
        sharedMaterialCache: sharedFaunaCoalesceMats,
        extraGeometries: coalescedGeos,
        extraMaterials: coalescedMats,
        extraSkeletons: coalescedSkeletons,
        bakeProceduralMapsAndLowEmissive: false,
        mergeFrontWithDoubleSide: true,
        boundingSpherePadM: 0.55,
      })
    }
  }
  for (let i = 0; i < sinuousFishSchools.length; i++) {
    const fishes = sinuousFishSchools[i].school.fish
    for (let f = 0; f < fishes.length; f++) {
      const sf = fishes[f]
      const joints = collectFishJointRoots(sf.studioRig)
      coalesceRigToSkinnedMeshes(sf.group, joints, {
        excludeObjects: kineticExcludedMeshes,
        protectedMaterials: protectedKineticMats,
        sharedUniforms,
        sharedMaterialCache: sharedFaunaCoalesceMats,
        extraGeometries: coalescedGeos,
        extraMaterials: coalescedMats,
        extraSkeletons: coalescedSkeletons,
        bakeProceduralMapsAndLowEmissive: false,
        mergeFrontWithDoubleSide: true,
        boundingSpherePadM: 0.5,
      })
    }
  }
  for (let i = 0; i < butterflySwarms.length; i++) {
    const bfs = butterflySwarms[i].swarm.butterflies
    for (let b = 0; b < bfs.length; b++) {
      const bf = bfs[b]
      const joints = collectButterflyJointRoots(bf.studioRig, [bf.wingPivotL, bf.wingPivotR])
      coalesceRigToSkinnedMeshes(bf.group, joints, {
        excludeObjects: kineticExcludedMeshes,
        protectedMaterials: protectedKineticMats,
        sharedUniforms,
        sharedMaterialCache: sharedFaunaCoalesceMats,
        extraGeometries: coalescedGeos,
        extraMaterials: coalescedMats,
        extraSkeletons: coalescedSkeletons,
        bakeProceduralMapsAndLowEmissive: false,
        mergeFrontWithDoubleSide: true,
        boundingSpherePadM: 0.35,
      })
    }
  }

  // ==========================================================================
  // Zero-GC Per-Frame Update (`dtSec`, `elapsedSec`)
  // ==========================================================================
  const applyKineticSmallFaunaShadows = (tier: RenderQualityTier): void => {
    const allowSmallShadows = isCaptureMode || tier === 'high'
    const gateGroup = (grp: THREE.Object3D): void => {
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.userData.__baseCastShadow === undefined) {
            obj.userData.__baseCastShadow = obj.castShadow
          }
          obj.castShadow = allowSmallShadows ? Boolean(obj.userData.__baseCastShadow) : false
        }
      })
    }
    for (let i = 0; i < egretStates.length; i++) gateGroup(egretStates[i].rig.group)
    for (let i = 0; i < birdStates.length; i++) gateGroup(birdStates[i].root)
    for (let i = 0; i < monkeyTroops.length; i++) gateGroup(monkeyTroops[i].troop.group)
    for (let i = 0; i < chickenFlocks.length; i++) gateGroup(chickenFlocks[i].flock.group)
    for (let i = 0; i < duckFlocks.length; i++) gateGroup(duckFlocks[i].flock.group)
    for (let i = 0; i < sinuousFishSchools.length; i++) gateGroup(sinuousFishSchools[i].school.group)
    for (let i = 0; i < butterflySwarms.length; i++) gateGroup(butterflySwarms[i].swarm.group)
  }
  applyKineticSmallFaunaShadows(currentQualityTier)
  let kineticFrameCounter = 0

  const update = (
    rawDtSec: number,
    elapsedSec: number,
    cameraPos?: THREE.Vector3,
    headlessOnly = false,
  ): void => {
    const dt = Math.max(0.001, Math.min(0.1, rawDtSec))
    const camX = cameraPos ? cameraPos.x : 0
    const camY = cameraPos ? cameraPos.y : 0
    const camZ = cameraPos ? cameraPos.z : 0
    const hasCamPos = Boolean(cameraPos)
    const isHighOrCapture = isCaptureMode || currentQualityTier === 'high'
    const isBalancedTier = !isCaptureMode && currentQualityTier === 'balanced'
    const microFaunaCullSq = isHighOrCapture
      ? 200 * 200
      : isBalancedTier
        ? 62 * 62
        : 45 * 45
    const smallFaunaCullSq = isHighOrCapture
      ? 260 * 260
      : isBalancedTier
        ? 92 * 92
        : 72 * 72
    const medFaunaCullSq = isHighOrCapture
      ? 420 * 420
      : isBalancedTier
        ? 135 * 135
        : 100 * 100
    const throttleDistSq = isHighOrCapture
      ? 190 * 190
      : isBalancedTier
        ? 115 * 115
        : 75 * 75
    const scooterCullSq = isHighOrCapture
      ? 540 * 540
      : isBalancedTier
        ? 185 * 185
        : 140 * 140
    const boatCullSq = isHighOrCapture
      ? 950 * 950
      : isBalancedTier
        ? 520 * 520
        : 350 * 350
    const windStrength = sharedUniforms?.uWindStrength.value ?? 0.42
    const windDirX = sharedUniforms?.uWindDir.value.x ?? 0.82
    const windDirZ = sharedUniforms?.uWindDir.value.y ?? 0.57
    const hasPlayer = Boolean(getPlayerPosition && getPlayerPosition(_playerPos))

    if (!sharedUniforms) {
      trailingWakeMat.uniforms.uTime.value = elapsedSec
    }

    // 1. Boats: arc-length cruise + damped yaw + wave heave/pitch/roll + flag flutter + wake/spray VFX
    for (let i = 0; i < boatStates.length; i++) {
      const b = boatStates[i]
      b.u = (b.u + (b.speedMps * dt) / b.lengthM) % 1.0
      const curv = sampleClosedCurveTangentAndCurvatureZeroGC(b.curve, b.u, _ptB, _tanA)

      const targetYaw = Math.atan2(_tanA.x, _tanA.z)
      b.yawRad = expDampAngle(b.yawRad, targetYaw, 3.6, dt)

      const liveWaterY = world.getWaterSurfaceY(_ptB.x, _ptB.z) ?? b.waterY
      if (headlessOnly) {
        b.root.position.set(_ptB.x, liveWaterY, _ptB.z)
        b.root.rotation.y = b.yawRad
        continue
      }

      const gust = sampleTravelingWindGust(_ptB.x, _ptB.z, elapsedSec, windDirX, windDirZ, windStrength)
      const waveHeave = Math.sin(elapsedSec * 1.45 + b.phaseOffset) * (0.032 + 0.025 * windStrength)
      const targetPitch = Math.sin(elapsedSec * 1.18 + b.phaseOffset + 0.7) * 0.022
      const targetRoll =
        Math.cos(elapsedSec * 1.32 + b.phaseOffset) * (0.024 + 0.02 * gust) +
        THREE.MathUtils.clamp(-curv * b.speedMps * 3.5, -0.08, 0.08)

      b.pitchRad = expDamp(b.pitchRad, targetPitch, 4.2, dt)
      b.rollRad = expDamp(b.rollRad, targetRoll, 4.0, dt)

      b.root.position.set(_ptB.x, liveWaterY + waveHeave, _ptB.z)
      b.root.rotation.y = b.yawRad
      b.hullNode.rotation.x = b.pitchRad
      b.hullNode.rotation.z = b.rollRad

      if (b.flagNode) {
        b.flagNode.rotation.y = Math.sin(elapsedSec * 5.8 + b.phaseOffset) * (0.14 + 0.18 * gust)
      }
      b.wakeMesh.position.y = Math.max(0.035, 0.055 - waveHeave)
      b.wakeMesh.scale.x = 0.96 + Math.sin(elapsedSec * 2.4 + b.phaseOffset) * 0.04
      b.wakeMesh.scale.z = 0.98 + Math.cos(elapsedSec * 2.1 + b.phaseOffset) * 0.03

      // Speed-coupled trailing V-wake foam ribbon & bow spray puffs (zero per-frame GC)
      const boatSpeed01 = THREE.MathUtils.clamp(b.speedMps / 3.8, 0.0, 1.0)
      const boatWakeActive = boatSpeed01 > 0.04
      b.trailingWakeMesh.visible = boatWakeActive
      b.bowSprayInst.visible = boatWakeActive
      if (boatWakeActive) {
        b.trailingWakeMesh.position.y = Math.max(0.032, 0.048 - waveHeave)
        b.trailingWakeMesh.scale.x =
          (0.72 + 0.34 * boatSpeed01) * (0.97 + Math.sin(elapsedSec * 2.6 + b.phaseOffset) * 0.035)
        b.trailingWakeMesh.scale.z =
          (0.55 + 0.58 * boatSpeed01) * (0.98 + Math.cos(elapsedSec * 2.2 + b.phaseOffset) * 0.03)
        b.trailingWakeMesh.rotation.y = THREE.MathUtils.clamp(curv * b.speedMps * 4.5, -0.18, 0.18)

        const isCruiser = b.variant === 'hao_nam_cruiser'
        const sprayCount = b.bowSprayInst.count
        for (let k = 0; k < sprayCount; k++) {
          const side = k % 2 === 0 ? -1 : 1
          const rate = 1.35 + 0.85 * boatSpeed01 + (k % 3) * 0.18
          const u = (elapsedSec * rate + b.phaseOffset + k / sprayCount) % 1.0
          const arcEnv = Math.sin(u * Math.PI)
          const px = side * (0.14 + u * (isCruiser ? 1.48 : 0.78) * (0.55 + 0.55 * boatSpeed01))
          const py = Math.max(
            0.03,
            0.08 -
              waveHeave +
              arcEnv * (isCruiser ? 0.62 : 0.32) * (0.45 + 0.65 * boatSpeed01) * (0.85 + 0.22 * gust),
          )
          const pz = b.zBowLocal - 0.15 - u * (isCruiser ? 3.2 : 1.55) * (0.6 + 0.5 * boatSpeed01)
          const puffS = arcEnv * (isCruiser ? 1.15 : 0.68) * (0.35 + 0.75 * boatSpeed01)
          _instPos.set(px, py, pz)
          _instQuat.identity()
          _instScale.set(puffS * 1.15, puffS * 0.65, puffS * 1.35)
          _instMat4.compose(_instPos, _instQuat, _instScale)
          b.bowSprayInst.setMatrixAt(k, _instMat4)
        }
        b.bowSprayInst.instanceMatrix.needsUpdate = true
      }

      if (hasCamPos) {
        const dxB = camX - _ptB.x
        const dzB = camZ - _ptB.z
        b.root.visible = dxB * dxB + dzB * dzB <= boatCullSq
      } else {
        b.root.visible = true
      }

      if (b.root.visible) {
        if (b.aaaAnimCtrl) {
          if (b.variant === 'hao_nam_cruiser' && Math.abs(curv) > 0.012) {
            b.aaaAnimCtrl.play('Helm_Turn', 0.28)
          } else {
            b.aaaAnimCtrl.setMotionState('move', 0.28)
          }
          b.aaaAnimCtrl.setTimeScale(THREE.MathUtils.clamp(b.speedMps / 2.6, 0.65, 1.55))
        }
        if (b.crewAdapter && b.crewAdapter.mode !== 'procedural_fallback') {
          const crewDistSq = hasCamPos
            ? (camX - _ptB.x) * (camX - _ptB.x) + (camZ - _ptB.z) * (camZ - _ptB.z)
            : 0
          const crewVisible = !hasCamPos || crewDistSq <= 150 * 150
          b.crewAdapter.root.visible = crewVisible
          if (crewVisible) {
            _boatCrewMotionParams.dt = dt
            _boatCrewMotionParams.elapsedSec = elapsedSec
            _boatCrewMotionParams.gust = gust
            _boatCrewMotionParams.gazeYawRad = THREE.MathUtils.clamp(-curv * 14.0, -0.42, 0.42)
            _boatCrewMotionParams.turnRateRadPerSec = THREE.MathUtils.clamp(
              -curv * b.speedMps * 2.5,
              -1.5,
              1.5,
            )
            _boatCrewMotionParams.activityPose =
              b.variant === 'wooden_sampan' ? 'fishing_trap' : 'seated_rest'
            _boatCrewMotionParams.activityPhase = elapsedSec * 1.6 + b.phaseOffset
            b.crewAdapter.update(_boatCrewMotionParams)
          }
        }
      }
    }

    // 2. Scooters: `7.5m` player/obstacle yield braking + gentle horn flag + exact road seating (+0.005m)
    for (let i = 0; i < scooterStates.length; i++) {
      const sc = scooterStates[i]
      sc.hornCooldownSec = Math.max(0, sc.hornCooldownSec - dt)

      // Evaluate forward tangent at current `sc.u` to check `<= 7.5m` ahead along spline lane
      sampleClosedCurveTangentAndCurvatureZeroGC(sc.curve, sc.u, _ptB, _tanA)
      let targetSpeedFactor = 1.0
      let urgentBrake = false

      if (hasPlayer) {
        const dy = Math.abs(_playerPos.y - sc.root.position.y)
        if (dy <= 2.8) {
          const dx = _playerPos.x - _ptB.x
          const dz = _playerPos.z - _ptB.z
          const aheadLinear = dx * _tanA.x + dz * _tanA.z
          const latLinear = Math.abs(-dx * _tanA.z + dz * _tanA.x)
          const directDist = Math.hypot(dx, dz)

          if (directDist <= 2.55 && aheadLinear >= -0.9) {
            targetSpeedFactor = 0.0
            urgentBrake = true
          } else if (aheadLinear >= -0.6 && aheadLinear <= SCOOTER_YIELD_LOOKAHEAD_M && latLinear <= 2.15) {
            if (aheadLinear <= 3.35) {
              targetSpeedFactor = 0.0
              urgentBrake = true
            } else {
              const t = (aheadLinear - 3.35) / (SCOOTER_YIELD_LOOKAHEAD_M - 3.35)
              targetSpeedFactor = Math.min(targetSpeedFactor, t * 0.45)
            }
          }

          // Also probe curved spline points (+2.4m, +4.8m, +7.3m) so road turns/bridges never miss a player ahead
          if (targetSpeedFactor > 0.0 && directDist <= SCOOTER_YIELD_LOOKAHEAD_M + 2.2) {
            for (let pStep = 1; pStep <= 3; pStep++) {
              const lookM = pStep * 2.45
              const uAhead = (sc.u + lookM / sc.lengthM) % 1.0
              sc.curve.getPointAt(uAhead, _laneProbePt)
              const dProbe = Math.hypot(_playerPos.x - _laneProbePt.x, _playerPos.z - _laneProbePt.z)
              if (dProbe <= 2.05) {
                if (lookM <= 3.4 || dProbe <= 1.55) {
                  targetSpeedFactor = 0.0
                  urgentBrake = true
                  break
                } else {
                  const t = (lookM - 3.0) / (SCOOTER_YIELD_LOOKAHEAD_M - 3.0)
                  targetSpeedFactor = Math.min(targetSpeedFactor, Math.max(0, t * 0.4))
                }
              }
            }
          }
        }
      }

      if (isRoadPointBlocked && targetSpeedFactor > 0.0) {
        for (let pStep = 1; pStep <= 2; pStep++) {
          const lookM = pStep * 3.5
          const uAhead = (sc.u + lookM / sc.lengthM) % 1.0
          sc.curve.getPointAt(uAhead, _laneProbePt)
          if (isRoadPointBlocked(_laneProbePt.x, _laneProbePt.z, 0.72)) {
            targetSpeedFactor = lookM <= 3.6 ? 0.0 : Math.min(targetSpeedFactor, 0.25)
            if (lookM <= 3.6) urgentBrake = true
            break
          }
        }
      }

      // Queue cleanly behind another stopped scooter on the same road loop
      for (let j = 0; j < scooterStates.length; j++) {
        if (j === i) continue
        const other = scooterStates[j]
        if (other.curve !== sc.curve) continue
        const du = ((other.u - sc.u) % 1.0 + 1.0) % 1.0
        const arcGapM = du * sc.lengthM
        if (arcGapM > 0.2 && arcGapM <= 6.8) {
          if (arcGapM <= 3.8) {
            targetSpeedFactor = 0.0
            urgentBrake = true
          } else {
            targetSpeedFactor = Math.min(targetSpeedFactor, ((arcGapM - 3.8) / 3.0) * other.speedFactor)
          }
        }
      }

      const brakeStiffness =
        targetSpeedFactor < sc.speedFactor ? (urgentBrake ? 20.0 : 11.5) : 4.2
      sc.speedFactor = expDamp(sc.speedFactor, targetSpeedFactor, brakeStiffness, dt)
      if (targetSpeedFactor === 0.0 && sc.speedFactor < 0.035) {
        sc.speedFactor = 0.0
      }

      if (targetSpeedFactor < 0.65) {
        if (!sc.hornActive && sc.hornCooldownSec <= 0) {
          sc.hornActive = true
          sc.hornPendingTrigger = true
          sc.hornCooldownSec = 4.5
          onScooterYieldHorn?.(
            sc.id,
            sc.root.position.x,
            sc.root.position.y + 0.85,
            sc.root.position.z,
          )
        }
      } else if (targetSpeedFactor >= 0.92) {
        sc.hornActive = false
      }

      sc.liveSpeedMps = sc.speedMps * sc.speedFactor
      sc.u = (sc.u + (sc.liveSpeedMps * dt) / sc.lengthM) % 1.0
      const curv = sampleClosedCurveTangentAndCurvatureZeroGC(sc.curve, sc.u, _ptB, _tanA)

      const prevRoadRefY = sc.root.position.y - 0.005
      const roadY = sampleWalkableY(_ptB.x, _ptB.z, prevRoadRefY) + 0.005
      const targetYaw = Math.atan2(_tanA.x, _tanA.z)
      sc.yawRad = expDampAngle(sc.yawRad, targetYaw, 8.5, dt)

      sc.root.position.set(_ptB.x, roadY, _ptB.z)
      sc.root.rotation.y = sc.yawRad

      if (!headlessOnly) {
        const aheadY =
          sampleWalkableY(_ptB.x + _tanA.x * 1.6, _ptB.z + _tanA.z * 1.6, roadY) + 0.005
        const targetSlopePitch = THREE.MathUtils.clamp(-Math.atan2(aheadY - roadY, 1.6), -0.26, 0.26)
        const targetBank = THREE.MathUtils.clamp(-curv * sc.liveSpeedMps * 2.6, -0.28, 0.28)

        sc.pitchRad = expDamp(sc.pitchRad, targetSlopePitch, 7.0, dt)
        sc.bankRad = expDamp(sc.bankRad, targetBank, 6.5, dt)
        sc.bankGroup.rotation.x = sc.pitchRad
        sc.bankGroup.rotation.z = sc.bankRad

        const dxSc = camX - _ptB.x
        const dySc = camY - roadY
        const dzSc = camZ - _ptB.z
        const scooterVisible =
          !hasCamPos || dxSc * dxSc + dySc * dySc + dzSc * dzSc <= scooterCullSq
        sc.root.visible = scooterVisible
        if (scooterVisible) {
          const wheelStep = (sc.liveSpeedMps * dt) / 0.24
          sc.wheelFront.rotation.x += wheelStep
          sc.wheelRear.rotation.x += wheelStep
          const scGust = sampleTravelingWindGust(_ptB.x, _ptB.z, elapsedSec, windDirX, windDirZ, windStrength)
          sc.rider.update(dt, elapsedSec, sc.bankRad, sc.liveSpeedMps, scGust)
          if (sc.aaaAnimCtrl) {
            if (sc.liveSpeedMps < 0.25) {
              sc.aaaAnimCtrl.setMotionState('idle', 0.22)
              sc.aaaAnimCtrl.setTimeScale(1.0)
            } else if (Math.abs(sc.bankRad) > 0.1) {
              sc.aaaAnimCtrl.play('Steer_Turn', 0.2)
              sc.aaaAnimCtrl.setTimeScale(THREE.MathUtils.clamp(sc.liveSpeedMps / 5.5, 0.7, 1.45))
            } else {
              sc.aaaAnimCtrl.setMotionState('move', 0.22)
              sc.aaaAnimCtrl.setTimeScale(THREE.MathUtils.clamp(sc.liveSpeedMps / 5.5, 0.65, 1.6))
            }
          }
        }
      }

      dynamicObstacles[i].x = _ptB.x
      dynamicObstacles[i].y = roadY - 0.005
      dynamicObstacles[i].z = _ptB.z
    }

    // 3. Burst-and-Coast Cove Carp Schools: full-valley on HIGH/capture, distance-culled on balanced/fast
    if (!headlessOnly) {
      let anyCarpNear = !hasCamPos || isHighOrCapture
      if (!anyCarpNear) {
        const carpCullDist = 420
        const carpCullSq = carpCullDist * carpCullDist
        for (let c = 0; c < carpLoops.length; c++) {
          const cl = carpLoops[c]
          const dxC = camX - cl.centerX
          const dzC = camZ - cl.centerZ
          if (dxC * dxC + dzC * dzC <= carpCullSq) {
            anyCarpNear = true
            break
          }
        }
      }
      carpInstanced.visible = anyCarpNear
      if (anyCarpNear) {
        for (let c = 0; c < carpLoops.length; c++) {
          carpLoops[c].stepParams.dt = dt
          carpLoops[c].stepParams.elapsed = elapsedSec
        }
        for (let i = 0; i < carpStates.length; i++) {
          const cf = carpStates[i]
          stepSingleBurstAndCoastFishZeroGC(cf.burstState, cf.stepParams)

          const st = cf.burstState
          const liveSurfaceY = world.getWaterSurfaceY(st.x, st.z) ?? cf.waterY
          const swimY = Math.min(liveSurfaceY - 0.16, st.y)
          // Tail-kick wiggle surges during `dart` bursts and relaxes during viscous `coast`
          const wiggleOmega = 4.2 + st.speedScale * 4.4
          const wiggleAmp = 0.08 + st.speedScale * 0.11
          const swimWiggle = Math.sin(elapsedSec * wiggleOmega + cf.lateralPhase) * wiggleAmp

          _fishPos.set(st.x, swimY, st.z)
          _fishEuler.set(st.pitchRad, st.yawRad + swimWiggle, st.rollRad)
          _fishQuat.setFromEuler(_fishEuler)
          _fishScale.setScalar(cf.scale)
          _fishMat4.compose(_fishPos, _fishQuat, _fishScale)
          carpInstanced.setMatrixAt(i, _fishMat4)
        }
        carpInstanced.instanceMatrix.needsUpdate = true
      }
    }

    // 4. Stealth-Stalking & Foraging Shoreline Wading Egrets (`1.5m–3.5m` shallow contour arcs + S-neck spear strike)
    for (let i = 0; i < egretStates.length; i++) {
      const eg = egretStates[i]
      const egElapsed = elapsedSec + eg.phaseOffset
      const cyc = (((egElapsed + eg.rigPhaseSeed) % 9.2) + 9.2) % 9.2

      if (cyc < 4.45) {
        // Stealthy shallow-water stalking window along shoreline contour (tapers smoothly to 0 before S-neck coil)
        const windowEnv = cyc < 3.95 ? 1.0 : (4.45 - cyc) / 0.5
        const stridePulse = 0.68 + 0.32 * Math.sin((egElapsed + eg.rigPhaseSeed) * 4.8)
        const targetSpd = eg.stalkCruiseSpeedMps * stridePulse * windowEnv
        eg.speedMps = expDamp(eg.speedMps, targetSpd, 7.5, dt)

        eg.u = (eg.u + (eg.speedMps * dt) / eg.lengthM) % 1.0
        sampleClosedCurveTangentAndCurvatureZeroGC(eg.curve, eg.u, _ptB, _tanA)
        eg.x = expDamp(eg.x, _ptB.x, 8.5, dt)
        eg.z = expDamp(eg.z, _ptB.z, 8.5, dt)
        const contourYaw = Math.atan2(_tanA.x, _tanA.z)
        eg.yawRad = expDampAngle(eg.yawRad, contourYaw, 6.2, dt)
      } else {
        // Planted feet during S-neck coil -> lightning fish-spear strike -> swallow -> lookout, angled toward shallow water
        eg.speedMps = expDamp(eg.speedMps, 0.0, 11.0, dt)
        if (cyc < 6.8) {
          eg.yawRad = expDampAngle(eg.yawRad, eg.waterFacingYawRad, 3.4, dt)
        }
      }

      const walkH = world.getWalkableHeight(eg.x, eg.z)
      const wadeY = THREE.MathUtils.clamp(walkH, eg.waterY - 0.18, eg.waterY + 0.24) + 0.003
      eg.rig.group.position.set(eg.x, wadeY, eg.z)
      eg.rig.group.rotation.y = eg.yawRad

      if (headlessOnly) {
        continue
      }

      if (!hasCamPos) {
        eg.rig.group.visible = true
        const stepDt = eg.accumRigDt > 0 ? Math.min(0.1, dt + eg.accumRigDt) : dt
        eg.accumRigDt = 0
        eg.rig.update(stepDt, egElapsed)
      } else {
        const dxEg = camX - eg.x
        const dyEg = camY - wadeY
        const dzEg = camZ - eg.z
        const distSqEg = dxEg * dxEg + dyEg * dyEg + dzEg * dzEg
        if (distSqEg > smallFaunaCullSq) {
          eg.rig.group.visible = false
          eg.accumRigDt = 0
        } else {
          eg.rig.group.visible = true
          if (distSqEg > throttleDistSq) {
            eg.accumRigDt = Math.min(0.1, eg.accumRigDt + dt)
            if ((kineticFrameCounter + i) % 3 === 0) {
              eg.rig.update(eg.accumRigDt, egElapsed)
              eg.accumRigDt = 0
            }
          } else {
            const stepDt = eg.accumRigDt > 0 ? Math.min(0.1, dt + eg.accumRigDt) : dt
            eg.accumRigDt = 0
            eg.rig.update(stepDt, egElapsed)
          }
        }
      }
    }

    // 5. Thermal-Gliding & Flap-Climbing Soaring Bird Flocks (`stepThermalBirdFlockZeroGC` + live `speedMps`)
    damFlockStepParams.dt = dt
    damFlockStepParams.elapsed = elapsedSec
    damFlockStepParams.climbAltitudeAmpM = 2.05 + 0.65 * windStrength
    stepThermalBirdFlockZeroGC(damFlockThermalStates, damFlockStepParams)

    bridgeFlockStepParams.dt = dt
    bridgeFlockStepParams.elapsed = elapsedSec
    bridgeFlockStepParams.climbAltitudeAmpM = 1.9 + 0.6 * windStrength
    stepThermalBirdFlockZeroGC(bridgeFlockThermalStates, bridgeFlockStepParams)

    for (let i = 0; i < birdStates.length; i++) {
      const bd = birdStates[i]
      const ts = bd.thermalState

      // Curvature-coupled bank roll strictly clamped to `[-0.38, 0.38]` rad
      const curv = sampleClosedCurveTangentAndCurvatureZeroGC(
        bd.flockIdx === 0 ? flockCurveDam : flockCurveBridge,
        ts.u,
        _ptB,
        _tanA,
      )
      // Combine direct `-curv * speed` banking with mountain-gorge updraft turn response inside `[-0.38, 0.38]`
      const targetBankRoll = THREE.MathUtils.clamp(-curv * ts.speedMps * 1.45, -0.38, 0.38)
      bd.rollRad = expDamp(bd.rollRad, targetBankRoll, 5.6, dt)
      bd.yawRad = ts.yawRad
      bd.speedMps = ts.speedMps
      // Live `speedMps` update on `KineticAcousticBirdView` for real-time 3D HRTF Doppler & foley!
      bd.acousticView.speedMps = ts.speedMps

      if (headlessOnly) {
        bd.root.position.set(ts.x, ts.y, ts.z)
        bd.root.rotation.y = bd.yawRad
        continue
      }

      const birdGust = sampleTravelingWindGust(ts.x, ts.z, elapsedSec, windDirX, windDirZ, windStrength)
      bd.root.position.set(ts.x, ts.y + birdGust * 0.18, ts.z)
      bd.root.rotation.y = bd.yawRad
      bd.bankNode.rotation.z = bd.rollRad
      bd.bankNode.rotation.x = THREE.MathUtils.clamp(ts.pitchRad - _tanA.y * 0.45, -0.25, 0.25)

      // Drive 3-joint cambered wings: `glideBlend = 0` during active flap-climb, `1` during outstretched thermal glide
      const glideBlend = THREE.MathUtils.clamp(1.0 - ts.flapEnvelope, 0.0, 1.0)
      if (!hasCamPos) {
        bd.root.visible = true
        const stepDt = bd.accumRigDt > 0 ? Math.min(0.1, dt + bd.accumRigDt) : dt
        bd.accumRigDt = 0
        bd.egretRig.update(stepDt, elapsedSec, glideBlend)
      } else {
        const dxBd = camX - ts.x
        const dyBd = camY - ts.y
        const dzBd = camZ - ts.z
        const distSqBd = dxBd * dxBd + dyBd * dyBd + dzBd * dzBd
        if (distSqBd > medFaunaCullSq || (isBalancedTier && (i & 1) !== 0)) {
          bd.root.visible = false
          bd.accumRigDt = 0
        } else {
          bd.root.visible = true
          if (distSqBd > throttleDistSq) {
            bd.accumRigDt = Math.min(0.1, bd.accumRigDt + dt)
            if ((kineticFrameCounter + i) % 3 === 0) {
              bd.egretRig.update(bd.accumRigDt, elapsedSec, glideBlend)
              bd.accumRigDt = 0
            }
          } else {
            const stepDt = bd.accumRigDt > 0 ? Math.min(0.1, dt + bd.accumRigDt) : dt
            bd.accumRigDt = 0
            bd.egretRig.update(stepDt, elapsedSec, glideBlend)
          }
        }
      }
    }

    // 6. Highland Mammals (`Trâu Bản`, `Nghé Con`, Perched Egret, `Chó Bắc Hà`), `[E]` Pet/Greet Reactions, `Voọc Mũi Hếch`, Poultry, Ducks, Fish & Butterflies
    for (let pIdx = 0; pIdx < mammalPacks.length; pIdx++) {
      const mp = mammalPacks[pIdx]
      let packYieldOrReact = false
      for (let f = 0; f < faunaRecords.length; f++) {
        const rec = faunaRecords[f]
        if (rec.packIndex !== pIdx) continue
        if (rec.interactRemSec > 0) {
          packYieldOrReact = true
          break
        }
        if (
          hasPlayer &&
          Math.abs(_playerPos.y - rec.group.position.y) <= 2.2 &&
          Math.hypot(_playerPos.x - rec.group.position.x, _playerPos.z - rec.group.position.z) <= 2.25
        ) {
          packYieldOrReact = true
          break
        }
      }
      if (!hasCamPos) {
        mp.pack.group.visible = true
        const stepDt = mp.accumRigDt > 0 ? Math.min(0.1, dt + mp.accumRigDt) : dt
        mp.accumRigDt = 0
        mp.pack.update(packYieldOrReact ? 0 : stepDt, elapsedSec)
      } else {
        let minPackDistSq = Infinity
        const buffalos = mp.pack.buffaloes
        for (let b = 0; b < buffalos.length; b++) {
          const pos = buffalos[b].group.position
          const dxM = camX - pos.x
          const dyM = camY - pos.y
          const dzM = camZ - pos.z
          const dSq = dxM * dxM + dyM * dyM + dzM * dzM
          if (dSq < minPackDistSq) minPackDistSq = dSq
        }
        const dogs = mp.pack.dogs
        for (let d = 0; d < dogs.length; d++) {
          const pos = dogs[d].group.position
          const dxM = camX - pos.x
          const dyM = camY - pos.y
          const dzM = camZ - pos.z
          const dSq = dxM * dxM + dyM * dyM + dzM * dzM
          if (dSq < minPackDistSq) minPackDistSq = dSq
        }

        if (headlessOnly) {
          if (minPackDistSq <= 140 * 140) {
            const stepDt = mp.accumRigDt > 0 ? Math.min(0.1, dt + mp.accumRigDt) : dt
            mp.accumRigDt = 0
            mp.pack.update(packYieldOrReact ? 0 : stepDt, elapsedSec)
          }
          continue
        }

        if (minPackDistSq > medFaunaCullSq && !packYieldOrReact) {
          mp.pack.group.visible = false
          mp.accumRigDt = 0
        } else {
          mp.pack.group.visible = true
          const maxBuff =
            isBalancedTier && !packYieldOrReact ? (minPackDistSq > 55 * 55 ? 1 : 2) : buffalos.length
          for (let b = 0; b < buffalos.length; b++) {
            buffalos[b].group.visible = b < maxBuff
          }
          const maxDogs =
            isBalancedTier && !packYieldOrReact ? (minPackDistSq > 55 * 55 ? 0 : 1) : dogs.length
          for (let d = 0; d < dogs.length; d++) {
            dogs[d].group.visible = d < maxDogs
          }
          if (minPackDistSq > throttleDistSq && !packYieldOrReact) {
            mp.accumRigDt = Math.min(0.1, mp.accumRigDt + dt)
            if ((kineticFrameCounter + pIdx) % 3 === 0) {
              mp.pack.update(mp.accumRigDt, elapsedSec)
              mp.accumRigDt = 0
            }
          } else {
            const stepDt = mp.accumRigDt > 0 ? Math.min(0.1, dt + mp.accumRigDt) : dt
            mp.accumRigDt = 0
            // Pause route advancement (`dt = 0`) when yielding/reacting so animals never trample through the player!
            mp.pack.update(packYieldOrReact ? 0 : stepDt, elapsedSec)
          }
        }
      }
    }

    const obsBase = scooterStates.length
    for (let f = 0; f < faunaRecords.length; f++) {
      const rec = faunaRecords[f]
      if (rec.interactRemSec > 0) {
        rec.interactRemSec = Math.max(0, rec.interactRemSec - dt)
        rec.interactAgeSec += dt
        const env = Math.min(1, rec.interactRemSec / 0.45)

        if (hasPlayer) {
          const dxP = _playerPos.x - rec.group.position.x
          const dzP = _playerPos.z - rec.group.position.z
          if (Math.hypot(dxP, dzP) > 0.25) {
            const targetYaw = Math.atan2(dxP, dzP)
            rec.group.rotation.y = expDampAngle(
              rec.group.rotation.y,
              targetYaw,
              rec.kind === 'dog' ? 9.5 : 4.2,
              dt,
            )
          }
        }

        if (!headlessOnly) {
          if (rec.kind === 'dog' && rec.dogRig) {
            rec.dogRig.update(dt, elapsedSec * 1.65, 0, 'play_bow')
            // Joyful playful hop + rapid plumed spitz tail wag + perked ears!
            const hop = Math.abs(Math.sin(rec.interactAgeSec * 7.6)) * 0.16 * env
            rec.dogRig.bodyGroup.position.y += hop
            rec.dogRig.tailPivot.rotation.z = Math.sin(rec.interactAgeSec * 20.0) * 0.56 * env
            rec.dogRig.headPivot.rotation.z = Math.sin(rec.interactAgeSec * 6.2) * 0.14 * env
          } else if (rec.kind === 'buffalo' && rec.buffaloRig) {
            rec.buffaloRig.update(dt, elapsedSec, 0, false)
            // Warm gentle bovine head-nod, ear flicks & happy tail swish!
            const nod = Math.sin(rec.interactAgeSec * 4.8) * 0.22 * env
            rec.buffaloRig.neckPivot.rotation.x = -0.06 + nod
            rec.buffaloRig.headPivot.rotation.x = Math.sin(rec.interactAgeSec * 4.8 - 0.45) * 0.18 * env
            rec.buffaloRig.earL.rotation.z = 0.28 + Math.sin(rec.interactAgeSec * 11.0) * 0.18 * env
            rec.buffaloRig.earR.rotation.z = -0.28 - Math.sin(rec.interactAgeSec * 11.0 + 0.6) * 0.18 * env
            rec.buffaloRig.tailBase.rotation.z = Math.sin(rec.interactAgeSec * 10.5) * 0.34 * env
          }
        }
      } else if (
        !headlessOnly &&
        hasPlayer &&
        Math.abs(_playerPos.y - rec.group.position.y) <= 2.2 &&
        Math.hypot(_playerPos.x - rec.group.position.x, _playerPos.z - rec.group.position.z) <= 2.25
      ) {
        // Idle calmly when standing right beside the player without trampling forward
        if (rec.kind === 'dog' && rec.dogRig) {
          rec.dogRig.update(dt, elapsedSec, 0, 'happy_sniff_wag')
        } else if (rec.kind === 'buffalo' && rec.buffaloRig) {
          rec.buffaloRig.update(dt, elapsedSec, 0, false)
        }
      }

      const obs = dynamicObstacles[obsBase + f]
      obs.x = rec.group.position.x
      obs.y = rec.group.position.y - 0.005
      obs.z = rec.group.position.z
    }

    if (headlessOnly) {
      kineticFrameCounter = (kineticFrameCounter + 1) | 0
      return
    }

    for (let i = 0; i < monkeyTroops.length; i++) {
      const mt = monkeyTroops[i]
      if (hasCamPos) {
        const dxMk = camX - mt.worldX
        const dyMk = camY - mt.troop.group.position.y
        const dzMk = camZ - mt.worldZ
        const distSqMk = dxMk * dxMk + dyMk * dyMk + dzMk * dzMk
        if (distSqMk > smallFaunaCullSq) {
          mt.troop.group.visible = false
          mt.accumRigDt = 0
          continue
        }
        mt.troop.group.visible = true
        const maxMonkeys = isBalancedTier ? 2 : mt.troop.monkeys.length
        for (let m = 0; m < mt.troop.monkeys.length; m++) {
          mt.troop.monkeys[m].group.visible = m < maxMonkeys
        }
        if (distSqMk > throttleDistSq) {
          mt.accumRigDt = Math.min(0.1, mt.accumRigDt + dt)
          if ((kineticFrameCounter + i) % 3 !== 0) {
            continue
          }
          const troopGust = sampleTravelingWindGust(
            mt.worldX,
            mt.worldZ,
            elapsedSec,
            windDirX,
            windDirZ,
            windStrength,
          )
          mt.troop.group.position.y = sampleWalkableY(mt.worldX, mt.worldZ)
          mt.troop.update(mt.accumRigDt, elapsedSec, troopGust)
          mt.accumRigDt = 0
          continue
        }
      } else {
        mt.troop.group.visible = true
        const maxMonkeys = isBalancedTier ? 2 : mt.troop.monkeys.length
        for (let m = 0; m < mt.troop.monkeys.length; m++) {
          mt.troop.monkeys[m].group.visible = m < maxMonkeys
        }
      }
      const stepDt = mt.accumRigDt > 0 ? Math.min(0.1, dt + mt.accumRigDt) : dt
      mt.accumRigDt = 0
      const troopGust = sampleTravelingWindGust(
        mt.worldX,
        mt.worldZ,
        elapsedSec,
        windDirX,
        windDirZ,
        windStrength,
      )
      mt.troop.group.position.y = sampleWalkableY(mt.worldX, mt.worldZ)
      mt.troop.update(stepDt, elapsedSec, troopGust)
    }

    for (let i = 0; i < chickenFlocks.length; i++) {
      const cf = chickenFlocks[i]
      if (hasCamPos) {
        const dxCk = camX - cf.centerX
        const dyCk = camY - cf.flock.group.position.y
        const dzCk = camZ - cf.centerZ
        if (dxCk * dxCk + dyCk * dyCk + dzCk * dzCk > smallFaunaCullSq) {
          cf.flock.group.visible = false
          continue
        }
      }
      cf.flock.group.visible = true
      const maxChickens = isBalancedTier ? 3 : cf.flock.birds.length
      for (let b = 0; b < cf.flock.birds.length; b++) {
        cf.flock.birds[b].group.visible = b < maxChickens
      }
      cf.flock.update(dt, elapsedSec)
    }

    for (let i = 0; i < duckFlocks.length; i++) {
      const df = duckFlocks[i]
      let runDuckStep = true
      let duckDt = df.accumRigDt > 0 ? Math.min(0.1, dt + df.accumRigDt) : dt
      if (hasCamPos) {
        const dxDk = camX - df.centerX
        const dyDk = camY - df.waterY
        const dzDk = camZ - df.centerZ
        const distSqDk = dxDk * dxDk + dyDk * dyDk + dzDk * dzDk
        if (distSqDk > smallFaunaCullSq) {
          df.flock.group.visible = false
          df.accumRigDt = 0
          runDuckStep = false
        } else {
          df.flock.group.visible = true
          const maxDucks = isBalancedTier ? 2 : df.flock.ducks.length
          for (let d = 0; d < df.flock.ducks.length; d++) {
            df.flock.ducks[d].group.visible = d < maxDucks
          }
          if (distSqDk > throttleDistSq) {
            df.accumRigDt = Math.min(0.1, df.accumRigDt + dt)
            if ((kineticFrameCounter + i) % 3 !== 0) {
              runDuckStep = false
            } else {
              duckDt = df.accumRigDt
              df.accumRigDt = 0
            }
          } else {
            df.accumRigDt = 0
          }
        }
      } else {
        df.flock.group.visible = true
        df.accumRigDt = 0
      }

      if (!runDuckStep) continue
      df.flock.update(duckDt, elapsedSec)
      // Keep every paddling & dabbling duck buoyant at live reservoir/tailrace surface + gentle wind ripple heave
      const ducks = df.flock.ducks
      for (let d = 0; d < ducks.length; d++) {
        const dk = ducks[d]
        const dx = dk.group.position.x
        const dz = dk.group.position.z
        const liveSurfY = world.getWaterSurfaceY(dx, dz) ?? df.waterY
        const windRippleY = Math.sin(elapsedSec * 2.15 + d * 1.4) * 0.01 * windStrength
        dk.group.position.y = liveSurfY + windRippleY
      }
    }

    for (let i = 0; i < sinuousFishSchools.length; i++) {
      const sf = sinuousFishSchools[i]
      if (hasCamPos) {
        const dxSf = camX - sf.centerX
        const dySf = camY - world.TAILRACE_WATER_Y
        const dzSf = camZ - sf.centerZ
        if (dxSf * dxSf + dySf * dySf + dzSf * dzSf > microFaunaCullSq) {
          sf.school.group.visible = false
          continue
        }
      }
      sf.school.group.visible = true
      sf.school.update(dt, elapsedSec)
    }

    for (let i = 0; i < butterflySwarms.length; i++) {
      const bs = butterflySwarms[i]
      if (hasCamPos) {
        const dxBs = camX - bs.centerX
        const dyBs = camY - sampleWalkableY(bs.centerX, bs.centerZ)
        const dzBs = camZ - bs.centerZ
        if (dxBs * dxBs + dyBs * dyBs + dzBs * dzBs > microFaunaCullSq) {
          bs.swarm.group.visible = false
          continue
        }
      }
      bs.swarm.group.visible = true
      const maxBf = isBalancedTier ? 3 : bs.swarm.butterflies.length
      for (let b = 0; b < bs.swarm.butterflies.length; b++) {
        bs.swarm.butterflies[b].group.visible = b < maxBf
      }
      bs.swarm.update(dt, elapsedSec)
    }
    kineticFrameCounter = (kineticFrameCounter + 1) | 0
  }

  const triggerFaunaInteraction = (id: string): boolean => {
    let target = faunaMap.get(id)
    if (!target) {
      for (let i = 0; i < faunaRecords.length; i++) {
        const rec = faunaRecords[i]
        if (id.includes(rec.id) || rec.id.includes(id)) {
          target = rec
          break
        }
      }
    }
    if (!target) return false
    target.interactRemSec = 3.2
    target.interactAgeSec = 0
    return true
  }

  const triggerFaunaInteractionNear = (x: number, z: number, radiusM = 5.0): string | null => {
    let best: FaunaReactionRecord | null = null
    let bestD2 = radiusM * radiusM
    for (let i = 0; i < faunaRecords.length; i++) {
      const rec = faunaRecords[i]
      const dx = rec.group.position.x - x
      const dz = rec.group.position.z - z
      const d2 = dx * dx + dz * dz
      if (d2 <= bestD2) {
        bestD2 = d2
        best = rec
      }
    }
    if (!best) return null
    best.interactRemSec = 3.2
    best.interactAgeSec = 0
    return best.id
  }

  // Run one initial zero-step pose sync
  update(0.016, 0.0)

  const getKineticAuditStats = (): KineticAuditStats => {
    const countsByFocalZone: Record<CorridorFocalId | 'background', number> = {
      town_cafe_promenade: 0,
      bridge_pier_waterfront: 0,
      dam_spillway_grid: 0,
      camping_meadow_overlook: 0,
      background: 0,
    }
    for (const b of boatStates) countsByFocalZone[b.focalZone]++
    for (const s of scooterStates) countsByFocalZone[s.focalZone]++
    for (const c of carpStates) countsByFocalZone[c.focalZone]++
    for (const e of egretStates) countsByFocalZone[e.focalZone]++
    for (const bd of birdStates) countsByFocalZone[bd.focalZone]++

    let mammalTotal = 0
    for (const mp of mammalPacks) {
      countsByFocalZone[mp.focalZone] += mp.count
      mammalTotal += mp.count
    }
    for (const mt of monkeyTroops) {
      const mCount = mt.troop.monkeys.length
      countsByFocalZone[mt.focalZone] += mCount
      mammalTotal += mCount
    }

    let poultryTotal = 0
    for (const cf of chickenFlocks) {
      countsByFocalZone[cf.focalZone] += cf.flock.birds.length
      poultryTotal += cf.flock.birds.length
    }
    let duckTotal = 0
    for (const df of duckFlocks) {
      countsByFocalZone[df.focalZone] += df.flock.ducks.length
      duckTotal += df.flock.ducks.length
    }
    let sinuousFishTotal = 0
    for (const sf of sinuousFishSchools) {
      countsByFocalZone[sf.focalZone] += sf.school.fish.length
      sinuousFishTotal += sf.school.fish.length
    }
    let butterflyTotal = 0
    for (const bs of butterflySwarms) {
      countsByFocalZone[bs.focalZone] += bs.swarm.butterflies.length
      butterflyTotal += bs.swarm.butterflies.length
    }

    const totalDynamicEntities =
      boatStates.length +
      scooterStates.length +
      carpStates.length +
      sinuousFishTotal +
      egretStates.length +
      birdStates.length +
      mammalTotal +
      poultryTotal +
      duckTotal +
      butterflyTotal
    const focalZoneEntities = totalDynamicEntities - countsByFocalZone.background
    return {
      totalDynamicEntities,
      focalZoneEntities,
      concentrationRatio: totalDynamicEntities > 0 ? focalZoneEntities / totalDynamicEntities : 1,
      countsByCategory: {
        boats: boatStates.length,
        scooters: scooterStates.length,
        carp: carpStates.length + sinuousFishTotal,
        egrets: egretStates.length,
        birds: birdStates.length,
        mammals: mammalTotal,
        poultry: poultryTotal,
        ducks: duckTotal,
        butterflies: butterflyTotal,
      },
      countsByFocalZone,
    }
  }

  const dispose = (): void => {
    root.userData.__corridorsDisposed = true
    for (let i = 0; i < boatStates.length; i++) {
      const b = boatStates[i]
      if (b.aaaAnimCtrl) {
        registry.unregisterAnimationController(b.aaaAnimCtrl)
        b.aaaAnimCtrl.dispose()
        b.aaaAnimCtrl = null
      }
      if (b.crewAdapter) {
        b.crewAdapter.root.removeFromParent()
        b.crewAdapter.dispose()
        b.crewAdapter = null
      }
    }
    for (let i = 0; i < scooterStates.length; i++) {
      const sc = scooterStates[i]
      if (sc.aaaAnimCtrl) {
        registry.unregisterAnimationController(sc.aaaAnimCtrl)
        sc.aaaAnimCtrl.dispose()
        sc.aaaAnimCtrl = null
      }
    }
    for (let i = 0; i < hydratedGlbClones.length; i++) {
      disposeHydratedGlbClone(hydratedGlbClones[i])
    }
    hydratedGlbClones.length = 0
    const geos = new Set<THREE.BufferGeometry>()
    const mats = new Set<THREE.Material>()
    root.traverse((obj) => {
      let cur: THREE.Object3D | null = obj
      while (cur) {
        if (cur.userData?.__ghibliSharedPrototypeClone || cur.userData?.__ghibliHydratedNode) {
          return
        }
        cur = cur.parent
      }
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineLoop) {
        geos.add(obj.geometry)
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mList) {
          if (m) mats.add(m)
        }
      }
    })
    for (let i = 0; i < mammalPacks.length; i++) mammalPacks[i].pack.dispose()
    for (let i = 0; i < monkeyTroops.length; i++) monkeyTroops[i].troop.dispose()
    for (let i = 0; i < chickenFlocks.length; i++) chickenFlocks[i].flock.dispose()
    for (let i = 0; i < duckFlocks.length; i++) duckFlocks[i].flock.dispose()
    for (let i = 0; i < sinuousFishSchools.length; i++) sinuousFishSchools[i].school.dispose()
    for (let i = 0; i < butterflySwarms.length; i++) butterflySwarms[i].swarm.dispose()
    for (let i = 0; i < egretStates.length; i++) egretStates[i].rig.dispose()
    for (let i = 0; i < birdStates.length; i++) birdStates[i].egretRig.dispose()

    for (let i = 0; i < coalescedSkeletons.length; i++) coalescedSkeletons[i].dispose()
    coalescedSkeletons.length = 0
    for (let i = 0; i < coalescedGeos.length; i++) geos.add(coalescedGeos[i])
    for (let i = 0; i < coalescedMats.length; i++) mats.add(coalescedMats[i])
    for (const g of geos) g.dispose()
    for (const m of mats) m.dispose()
    root.clear()
    if (root.parent) root.parent.remove(root)
  }

  const acousticBuffaloes: KineticAcousticStaticClusterView[] = []
  const acousticDogs: KineticAcousticStaticClusterView[] = []
  mammalPacks.forEach((mp, pIdx) => {
    mp.pack.buffaloes.forEach((bf, bIdx) => {
      acousticBuffaloes.push({
        id: `buffalo_${pIdx}_${bIdx}`,
        focalZone: mp.focalZone,
        root: bf.group,
      })
    })
    mp.pack.dogs.forEach((dg, dIdx) => {
      acousticDogs.push({
        id: `dog_${pIdx}_${dIdx}`,
        focalZone: mp.focalZone,
        root: dg.group,
      })
    })
  })

  const acousticEntities: KineticAcousticEntities = {
    boats: boatStates.map((b, idx) => ({
      id: `boat_${idx}_${b.variant}`,
      variant: b.variant,
      root: b.root,
      speedMps: b.speedMps,
      getYawRad: () => b.yawRad,
    })),
    scooters: scooterStates.map((sc) => ({
      id: sc.id,
      root: sc.root,
      get speedMps(): number {
        return sc.liveSpeedMps
      },
      baseSpeedMps: sc.speedMps,
      get speedFactor(): number {
        return sc.speedFactor
      },
      get hornActive(): boolean {
        return sc.hornActive
      },
      getYawRad: () => sc.yawRad,
      consumeHornTrigger: () => {
        if (!sc.hornPendingTrigger) return false
        sc.hornPendingTrigger = false
        return true
      },
    })),
    soaringBirds: birdStates.map((bd) => bd.acousticView),
    wadingEgrets: egretStates.map((eg, idx) => ({
      id: `wading_egret_${idx}`,
      focalZone: eg.focalZone,
      root: eg.rig.group,
    })),
    buffaloes: acousticBuffaloes,
    dogs: acousticDogs,
    chickenFlocks: chickenFlocks.map((cf, idx) => ({
      id: `chicken_flock_${idx}`,
      focalZone: cf.focalZone,
      root: cf.flock.group,
    })),
    duckFlocks: duckFlocks.map((df, idx) => ({
      id: `duck_flock_${idx}`,
      focalZone: df.focalZone,
      root: df.flock.group,
    })),
    fishSchools: sinuousFishSchools.map((sf, idx) => ({
      id: `fish_school_${idx}`,
      focalZone: sf.focalZone,
      root: sf.school.group,
    })),
    monkeyTroops: monkeyTroops.map((mt, idx) => ({
      id: `monkey_troop_${idx}`,
      focalZone: mt.focalZone,
      root: mt.troop.group,
    })),
  }

  return {
    group: root,
    nocturnalMaterials,
    acousticEntities,
    update,
    getDynamicObstacles: () => dynamicObstacles,
    triggerFaunaInteraction,
    triggerFaunaInteractionNear,
    setDebugRoutesVisible: (visible: boolean) => {
      debugRouteGroup.visible = visible
    },
    setQualityTier: (tier: RenderQualityTier) => {
      currentQualityTier = tier
      applyKineticSmallFaunaShadows(tier)
    },
    getKineticAuditStats,
    dispose,
  }
}
