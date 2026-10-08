/**
 * Na Hang Hydroelectric Dam & Tày Valley — Phase 5A & 5B Concentrated Kinetic Corridors
 *
 * Concentrates `>= 85%` (~95%) of all dynamic environmental life into the 4 primary focal zones:
 *  1. `dam_spillway_grid` — Upstream reservoir cruisers, dam-crest scooters, spillway mist birds
 *  2. `bridge_pier_waterfront` — `Hào Nam` cove cruisers/sampans, aquaculture carp schools
 *  3. `town_cafe_promenade` — `QL279` bridge/café scooters, Sông Gâm sampans, riverside egrets & carp
 *  4. `camping_meadow_overlook` — Glamping meadow egrets, Sông Gâm wheeling bird flock
 *
 * Strictly zero per-frame heap allocations inside `update(dt, timeSec)`, arc-length parameterized
 * `THREE.CatmullRomCurve3(..., true, 'centripetal')` routes with corner fillets, and frame-rate-
 * independent exponential damping `1 - Math.exp(-stiffness * dt)`.
 */
import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from './contracts'
import type { NaHangWorldModel, Vec2XZ } from './core/worldTypes'
import {
  createGhibliGouacheMaterial,
  enforceGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from './GhibliMaterials'
import type { SkyAndLightingSystem } from './SkyAndLighting'
import type { CorridorFocalId } from './AgentAvatar3D'
import { createNaHangTourBoatGroup } from './objects/FloatingVillageAndBoats'
import {
  createArticulatedScooterRiderGroup,
  type ArticulatedScooterRiderResult,
} from './objects/GhibliCharacterRig'
import {
  createNaHangMammalHerdPack,
  type NaHangMammalHerdPackResult,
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

export interface KineticCorridorsOptions {
  world: NaHangWorldModel
  sharedUniforms?: GhibliShaderUniforms
  skySys?: SkyAndLightingSystem
  showDebugRoutes?: boolean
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
  readonly getYawRad: () => number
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
}

export interface KineticCorridorsSystem {
  readonly group: THREE.Group
  readonly nocturnalMaterials: ReadonlyArray<THREE.MeshStandardMaterial>
  readonly acousticEntities: KineticAcousticEntities
  update(dtSec: number, elapsedSec: number): void
  setDebugRoutesVisible(visible: boolean): void
  getKineticAuditStats(): KineticAuditStats
  dispose(): void
}

// Pre-allocated scratch math objects — ZERO heap allocations inside `update(dt, elapsedSec)`!
const _ptA = new THREE.Vector3()
const _ptB = new THREE.Vector3()
const _ptC = new THREE.Vector3()
const _tanA = new THREE.Vector3()
const _tanB = new THREE.Vector3()
const _fishPos = new THREE.Vector3()
const _fishEuler = new THREE.Euler()
const _fishQuat = new THREE.Quaternion()
const _fishScale = new THREE.Vector3()
const _fishMat4 = new THREE.Matrix4()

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
  const u0 = (u - eps + 1.0) % 1.0
  const u1 = u % 1.0
  const u2 = (u + eps) % 1.0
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
  const pts3D = filleted.map(([x, z]) => new THREE.Vector3(x, world.getWalkableHeight(x, z), z))
  const curve = new THREE.CatmullRomCurve3(pts3D, true, 'centripetal')
  curve.arcLengthDivisions = Math.max(240, pts3D.length * 10)
  curve.updateArcLengths()
  return { curve, lengthM: Math.max(20, curve.getLength()) }
}

/**
 * Projects every waypoint of a water loop strictly into deep valid water (`isWater(x, z) && depth >= minDepth`).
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
 * Builds a painterly Studio Ghibli V-wake foam chevron ribbon trailing aft (-Z) behind a cruising vessel.
 */
function createBoatWakeChevronMesh(
  lengthM: number,
  spreadWidthM: number,
  wakeMat: THREE.MeshStandardMaterial,
): THREE.Mesh {
  const geo = new THREE.BufferGeometry()
  // Twin feathered V-arms starting near bow (`z = +lengthM * 0.28`) flaring aft to `z = -lengthM * 0.95`
  const zBow = lengthM * 0.26
  const zStern = -lengthM * 0.95
  const positions = new Float32Array([
    // Port V-wake arm
    0.0, 0.0, zBow,
    -0.38, 0.0, zBow - 1.1,
    -spreadWidthM, 0.0, zStern,
    -spreadWidthM * 0.62, 0.0, zStern,
    // Starboard V-wake arm
    0.0, 0.0, zBow,
    0.38, 0.0, zBow - 1.1,
    spreadWidthM * 0.62, 0.0, zStern,
    spreadWidthM, 0.0, zStern,
  ])
  const indices = [0, 1, 2, 0, 2, 3, 4, 6, 5, 5, 6, 7]
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()

  const mesh = new THREE.Mesh(geo, wakeMat)
  mesh.position.y = 0.045
  mesh.receiveShadow = false
  mesh.castShadow = false
  return mesh
}

/**
 * Builds a stylized Studio Ghibli mountain scooter + rider with conical/helmet hat and nocturnal headlamp.
 */
function buildGhibliScooterWithRider(
  bodyColorHex: string,
  riderShirtHex: string,
  riderHeadgear: 'non_la_conical' | 'khan_cham_tay' | 'khan_do_dao_turban' | 'evn_hard_hat',
  seed: number,
  sharedUniforms: GhibliShaderUniforms | undefined,
  nocturnalMaterials: THREE.MeshStandardMaterial[],
): {
  root: THREE.Group
  bankGroup: THREE.Group
  wheelFront: THREE.Mesh
  wheelRear: THREE.Mesh
  rider: ArticulatedScooterRiderResult
} {
  const root = new THREE.Group()
  root.name = 'ghibli_village_scooter'
  const bankGroup = new THREE.Group()
  root.add(bankGroup)

  const bodyMat = createGhibliGouacheMaterial({ color: bodyColorHex, roughness: 0.78, metalness: 0.05, sharedUniforms })
  const trimMat = createGhibliGouacheMaterial({ color: KAZUO_OGA_PALETTE.tourBoatCream, roughness: 0.82, sharedUniforms })
  const tireMat = createGhibliGouacheMaterial({ color: '#2d3339', roughness: 0.9, sharedUniforms })
  const seatMat = createGhibliGouacheMaterial({ color: KAZUO_OGA_PALETTE.darkStiltTimber, roughness: 0.86, sharedUniforms })
  const hatMat = createGhibliGouacheMaterial({ color: KAZUO_OGA_PALETTE.agedBamboo, roughness: 0.86, sharedUniforms })

  const headlampMat = createGhibliGouacheMaterial({
    color: '#fff2c2',
    emissive: KAZUO_OGA_PALETTE.lanternAmber,
    emissiveIntensity: 1.15,
    roughness: 0.76,
    sharedUniforms,
  })
  nocturnalMaterials.push(headlampMat)

  const wheelGeo = new THREE.TorusGeometry(0.24, 0.085, 8, 14)
  wheelGeo.rotateY(Math.PI * 0.5)
  const wheelFront = new THREE.Mesh(wheelGeo, tireMat)
  wheelFront.position.set(0, 0.32, 0.66)
  wheelFront.castShadow = true
  bankGroup.add(wheelFront)

  const wheelRear = new THREE.Mesh(wheelGeo, tireMat)
  wheelRear.position.set(0, 0.32, -0.62)
  wheelRear.castShadow = true
  bankGroup.add(wheelRear)

  // Step-through retro Super-Cub / Vespa fairing (+Z forward)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 1.32), bodyMat)
  chassis.position.set(0, 0.52, -0.06)
  chassis.castShadow = true
  bankGroup.add(chassis)

  const legShield = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.68, 0.16), trimMat)
  legShield.position.set(0, 0.72, 0.46)
  legShield.rotation.x = -0.18
  legShield.castShadow = true
  bankGroup.add(legShield)

  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.68, 7), seatMat)
  handlebar.rotation.z = Math.PI * 0.5
  handlebar.position.set(0, 1.06, 0.42)
  bankGroup.add(handlebar)

  const headlamp = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.12, 8), headlampMat)
  headlamp.rotation.x = Math.PI * 0.5
  headlamp.position.set(0, 1.06, 0.52)
  bankGroup.add(headlamp)

  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.66), seatMat)
  saddle.position.set(0, 0.76, -0.18)
  bankGroup.add(saddle)

  // Articulated `img2threejs` Ghibli Villager Rider with thighs on saddle, knees on footboard & fluttering scarf
  const rider = createArticulatedScooterRiderGroup({
    headgear: riderHeadgear,
    shirtColor: riderShirtHex,
    seed,
    sharedUniforms,
  })
  rider.group.position.set(0, 0.12, -0.14)
  bankGroup.add(rider.group)

  // Rear woven bamboo market basket
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.3, 8), hatMat)
  basket.position.set(0, 0.92, -0.62)
  basket.castShadow = true
  bankGroup.add(basket)

  return { root, bankGroup, wheelFront, wheelRear, rider }
}

/**
 * Resolves a shallow shoreline point where `|terrainHeight - waterY| <= 0.45m` for wading egrets.
 */
function resolveShallowShorePoint(
  world: NaHangWorldModel,
  hintX: number,
  hintZ: number,
  waterY: number,
  isWaterFn: (x: number, z: number) => boolean,
): { x: number; y: number; z: number; yawRad: number } {
  for (let r = 4; r <= 78; r += 4) {
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2
      const sx = hintX + Math.cos(ang) * r
      const sz = hintZ + Math.sin(ang) * r
      if (Math.abs(sx) > world.HALF_WORLD_W - 18 || Math.abs(sz) > world.HALF_WORLD_D - 18) continue
      const h = world.getTerrainHeight(sx, sz)
      if (h >= waterY - 0.26 && h <= waterY + 0.34) {
        const wx = sx + Math.cos(ang) * 6
        const wz = sz + Math.sin(ang) * 6
        const yaw = isWaterFn(wx, wz) ? Math.atan2(Math.cos(ang), Math.sin(ang)) : ang
        return { x: sx, y: Math.max(h, waterY - 0.18), z: sz, yawRad: yaw }
      }
    }
  }
  const fallbackY = world.getTerrainHeight(hintX, hintZ)
  return { x: hintX, y: fallbackY, z: hintZ, yawRad: 0.4 }
}

interface CruisingBoatState {
  variant: 'hao_nam_cruiser' | 'wooden_sampan'
  focalZone: CorridorFocalId
  root: THREE.Group
  hullNode: THREE.Object3D
  flagNode: THREE.Object3D | null
  wakeMesh: THREE.Mesh
  curve: THREE.CatmullRomCurve3
  lengthM: number
  waterY: number
  speedMps: number
  u: number
  yawRad: number
  rollRad: number
  pitchRad: number
  phaseOffset: number
}

interface CruisingScooterState {
  focalZone: CorridorFocalId
  root: THREE.Group
  bankGroup: THREE.Group
  wheelFront: THREE.Mesh
  wheelRear: THREE.Mesh
  rider: ArticulatedScooterRiderResult
  curve: THREE.CatmullRomCurve3
  lengthM: number
  speedMps: number
  u: number
  yawRad: number
  bankRad: number
  pitchRad: number
}

interface CarpAgentState {
  focalZone: CorridorFocalId
  curve: THREE.CatmullRomCurve3
  lengthM: number
  waterY: number
  speedMps: number
  u: number
  lateralPhase: number
  scale: number
}

interface WadingEgretState {
  focalZone: CorridorFocalId | 'background'
  rig: SculptedWhiteEgretRig
  phaseOffset: number
}

interface BirdAgentState {
  focalZone: CorridorFocalId
  root: THREE.Group
  bankNode: THREE.Group
  egretRig: SoaringEgretBirdRig
  curve: THREE.CatmullRomCurve3
  lengthM: number
  speedMps: number
  u: number
  offsetRightM: number
  offsetUpM: number
  yawRad: number
  rollRad: number
  flapPhase: number
}

export function createNaHangKineticCorridors(
  options: KineticCorridorsOptions,
): KineticCorridorsSystem {
  const { world, sharedUniforms, skySys } = options
  const root = new THREE.Group()
  root.name = 'NaHangKineticCorridors'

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

  const addDebugCurve = (curve: THREE.CatmullRomCurve3): void => {
    const pts = curve.getSpacedPoints(84)
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    debugRouteGroup.add(new THREE.LineLoop(geo, debugLineMat))
  }

  // ==========================================================================
  // 1. Cruising `Hào Nam` Tour Boats & Wooden Sampans (6 Vessels + V-Wakes)
  // ==========================================================================
  const wakeMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.foamCream,
    roughness: 0.88,
    metalness: 0.01,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    sharedUniforms,
  })
  wakeMat.depthWrite = false

  const pierLm = world.landmarks.hao_nam_pier
  const lcLm = world.landmarks.lang_chai_floating_village
  const bcLm = world.landmarks.be_ca_fish_cages
  const damLm = world.landmarks.cfrd_dam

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

  // Loop B: Upstream Reservoir Panorama (`Làng Chài` <-> Upstream CFRD Dam Forebay <-> Eastern Island Channel)
  const resDamLoop = buildValidatedWaterLoopCurve(
    world,
    [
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

  // Loop C: Placid Downstream Sông Gâm (`La Cà Quán` <-> `Cầu Sông Gâm` <-> `Na hang Camping`)
  const cafeLm = world.landmarks.la_ca_quan_cafe
  const bridgeLm = world.landmarks.gam_river_bridge
  const campLm = world.landmarks.na_hang_camping
  const gamRiverLoop = buildValidatedWaterLoopCurve(
    world,
    [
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
    const built = createNaHangTourBoatGroup({ variant })
    for (const m of built.nocturnalMaterials) nocturnalMaterials.push(m)
    const isCruiser = variant === 'hao_nam_cruiser'
    const wakeMesh = createBoatWakeChevronMesh(isCruiser ? 15.5 : 7.4, isCruiser ? 3.8 : 1.75, wakeMat)
    built.group.add(wakeMesh)

    loop.curve.getPointAt(u0, _ptB)
    const initCurv = sampleClosedCurveTangentAndCurvatureZeroGC(loop.curve, u0, _ptB, _tanA)
    const initYaw = Math.atan2(_tanA.x, _tanA.z)
    built.group.position.set(_ptB.x, waterY, _ptB.z)
    built.group.rotation.y = initYaw
    root.add(built.group)

    boatStates.push({
      variant,
      focalZone,
      root: built.group,
      hullNode: built.namedNodes.boatHull ?? built.group,
      flagNode: built.namedNodes.flagNode ?? null,
      wakeMesh,
      curve: loop.curve,
      lengthM: loop.lengthM,
      waterY,
      speedMps,
      u: u0,
      yawRad: initYaw,
      rollRad: -initCurv * 2.0,
      pitchRad: 0,
      phaseOffset,
    })
  }

  spawnCruisingBoat('hao_nam_cruiser', 'bridge_pier_waterfront', resCoveLoop, world.RESERVOIR_WATER_Y, 0.08, 3.4, 0.0)
  spawnCruisingBoat('wooden_sampan', 'bridge_pier_waterfront', resCoveLoop, world.RESERVOIR_WATER_Y, 0.56, 2.1, 1.9)
  spawnCruisingBoat('hao_nam_cruiser', 'dam_spillway_grid', resDamLoop, world.RESERVOIR_WATER_Y, 0.22, 3.6, 0.8)
  spawnCruisingBoat('wooden_sampan', 'dam_spillway_grid', resDamLoop, world.RESERVOIR_WATER_Y, 0.71, 2.2, 2.7)
  spawnCruisingBoat('wooden_sampan', 'town_cafe_promenade', gamRiverLoop, world.TAILRACE_WATER_Y, 0.15, 2.0, 1.2)
  spawnCruisingBoat('wooden_sampan', 'camping_meadow_overlook', gamRiverLoop, world.TAILRACE_WATER_Y, 0.64, 1.9, 3.4)

  // ==========================================================================
  // 2. Smooth Mountain Scooters on `QL279` & `Dam Crest` (6 Scooters)
  // ==========================================================================
  const qlSamples = world.roads.ql279_main.samples
  const qlStride = Math.max(2, Math.floor(qlSamples.length / 26))
  const qlSlicePts: Vec2XZ[] = []
  for (let i = Math.floor(qlSamples.length * 0.22); i < qlSamples.length - 3; i += qlStride) {
    qlSlicePts.push([qlSamples[i].x, qlSamples[i].z])
  }
  const qlScooterLoop = buildTwoWayRoadLoopCurve(world, qlSlicePts, 1.85, 4.5)
  addDebugCurve(qlScooterLoop.curve)

  const crestSamples = world.roads.dam_crest_road.samples
  const crestStride = Math.max(2, Math.floor(crestSamples.length / 20))
  const crestSlicePts: Vec2XZ[] = []
  for (let i = 4; i < crestSamples.length - 4; i += crestStride) {
    crestSlicePts.push([crestSamples[i].x, crestSamples[i].z])
  }
  const crestScooterLoop = buildTwoWayRoadLoopCurve(world, crestSlicePts, 1.65, 4.2)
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
      cfg.body,
      cfg.shirt,
      cfg.headgear,
      701 + idx * 31,
      sharedUniforms,
      nocturnalMaterials,
    )
    cfg.loop.curve.getPointAt(cfg.u0, _ptB)
    sampleClosedCurveTangentAndCurvatureZeroGC(cfg.loop.curve, cfg.u0, _ptB, _tanA)
    const y0 = world.getWalkableHeight(_ptB.x, _ptB.z) + 0.005
    const initYaw = Math.atan2(_tanA.x, _tanA.z)
    built.root.position.set(_ptB.x, y0, _ptB.z)
    built.root.rotation.y = initYaw
    root.add(built.root)
    return {
      focalZone: cfg.focal,
      root: built.root,
      bankGroup: built.bankGroup,
      wheelFront: built.wheelFront,
      wheelRear: built.wheelRear,
      rider: built.rider,
      curve: cfg.loop.curve,
      lengthM: cfg.loop.lengthM,
      speedMps: cfg.speed,
      u: cfg.u0,
      yawRad: initYaw,
      bankRad: 0,
      pitchRad: 0,
    }
  })

  // ==========================================================================
  // 3. Golden Carp & Cá Lăng Schools (`InstancedMesh`, 24 Fish in 3 Focal Coves)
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
  carpInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(carpInstanced)

  const carpLoops: Array<{
    focal: CorridorFocalId
    loop: { curve: THREE.CatmullRomCurve3; lengthM: number }
    waterY: number
  }> = [
    {
      focal: 'bridge_pier_waterfront',
      waterY: world.RESERVOIR_WATER_Y,
      loop: buildValidatedWaterLoopCurve(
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
      ),
    },
    {
      focal: 'bridge_pier_waterfront',
      waterY: world.RESERVOIR_WATER_Y,
      loop: buildValidatedWaterLoopCurve(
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
      ),
    },
    {
      focal: 'town_cafe_promenade',
      waterY: world.TAILRACE_WATER_Y,
      loop: buildValidatedWaterLoopCurve(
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
      ),
    },
  ]

  const carpColor = new THREE.Color()
  const carpPalette = ['#e58734', '#f0aa3c', '#d95d39', '#e8c56b']
  const carpStates: CarpAgentState[] = []
  for (let i = 0; i < carpCount; i++) {
    const groupSpec = carpLoops[i % carpLoops.length]
    carpColor.set(carpPalette[i % carpPalette.length])
    carpInstanced.setColorAt(i, carpColor)
    carpStates.push({
      focalZone: groupSpec.focal,
      curve: groupSpec.loop.curve,
      lengthM: groupSpec.loop.lengthM,
      waterY: groupSpec.waterY,
      speedMps: 0.85 + (i % 5) * 0.14,
      u: (i / carpCount) % 1.0,
      lateralPhase: i * 1.37,
      scale: 0.82 + (i % 4) * 0.14,
    })
  }
  if (carpInstanced.instanceColor) carpInstanced.instanceColor.needsUpdate = true

  // ==========================================================================
  // 4. Wading White Egrets Along Shallows (8 Egrets)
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
    const rig = createSculptedWhiteEgretRig({
      scale: 1.48,
      seed: 601 + idx * 37,
      sharedUniforms,
    })
    const placed = resolveShallowShorePoint(world, eh.x, eh.z, eh.waterY, eh.isWater)
    rig.group.position.set(placed.x, placed.y + 0.003, placed.z)
    rig.group.rotation.y = placed.yawRad
    root.add(rig.group)
    return {
      focalZone: eh.focal,
      rig,
      phaseOffset: idx * 2.15,
    }
  })

  // ==========================================================================
  // 5. Two Cohesive Wheeling Egret Flocks (18 2-Joint Cambered-Wing Birds)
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
  flockCurveDam.updateArcLengths()
  const flockLenDam = flockCurveDam.getLength()
  addDebugCurve(flockCurveDam)

  const flockCurveBridge = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(bridgeLm.x + 25, world.TAILRACE_WATER_Y + 34, bridgeLm.z - 25),
      new THREE.Vector3(cafeLm.x - 18, world.TAILRACE_WATER_Y + 38, cafeLm.z - 12),
      new THREE.Vector3(campLm.x + 12, world.TAILRACE_WATER_Y + 42, campLm.z - 8),
      new THREE.Vector3(bridgeLm.x - 35, world.TAILRACE_WATER_Y + 36, bridgeLm.z + 28),
    ],
    true,
    'centripetal',
  )
  flockCurveBridge.updateArcLengths()
  const flockLenBridge = flockCurveBridge.getLength()
  addDebugCurve(flockCurveBridge)

  const birdStates: BirdAgentState[] = []
  const spawnFlock = (
    curve: THREE.CatmullRomCurve3,
    lengthM: number,
    focalZone: CorridorFocalId,
    count: number,
    baseU: number,
    seedBase: number,
  ): void => {
    for (let i = 0; i < count; i++) {
      const birdRoot = new THREE.Group()
      const bankNode = new THREE.Group()
      birdRoot.add(bankNode)
      const egretRig = createSoaringEgretBirdRig({
        scale: 1.55,
        seed: seedBase + i * 19,
        sharedUniforms,
      })
      bankNode.add(egretRig.group)
      root.add(birdRoot)
      const rank = Math.floor((i + 1) / 2)
      const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1
      const u = (baseU - rank * (4.2 / lengthM) + 1.0) % 1.0
      curve.getPointAt(u, _ptB)
      sampleClosedCurveTangentAndCurvatureZeroGC(curve, u, _ptB, _tanA)
      const initYaw = Math.atan2(_tanA.x, _tanA.z)
      birdRoot.position.copy(_ptB)
      birdRoot.rotation.y = initYaw
      birdStates.push({
        focalZone,
        root: birdRoot,
        bankNode,
        egretRig,
        curve,
        lengthM,
        speedMps: 9.2,
        u,
        offsetRightM: side * rank * 2.1,
        offsetUpM: (i % 3) * 0.85,
        yawRad: initYaw,
        rollRad: 0,
        flapPhase: i * 0.72,
      })
    }
  }

  spawnFlock(flockCurveDam, flockLenDam, 'dam_spillway_grid', 9, 0.14, 1400)
  spawnFlock(flockCurveBridge, flockLenBridge, 'camping_meadow_overlook', 9, 0.52, 1600)

  // ==========================================================================
  // 6. `img2threejs` Highland Mammals, Poultry, Stream Ducks, Sinuous Fish & Butterflies
  // ==========================================================================
  // 6A. Two Grazing/Walking `Trâu Bản` + `Nghé Con` + Perched Cattle Egret + `Chó Bắc Hà` Packs
  const mammalPacks: Array<{ focalZone: CorridorFocalId; pack: NaHangMammalHerdPackResult; count: number }> = []
  const craftMeadowPack = createNaHangMammalHerdPack({
    sharedUniforms,
    seed: 2101,
    getWalkableHeight: (x, z) => world.getWalkableHeight(x, z),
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
  })

  const campingMeadowPack = createNaHangMammalHerdPack({
    sharedUniforms,
    seed: 2309,
    getWalkableHeight: (x, z) => world.getWalkableHeight(x, z),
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
  })

  // 6B. Two `Đàn Gà Bản` Homestead Chicken Flocks (Rooster + Hens + Golden Chicks, 7 Hz Pecking)
  const chickenFlocks: Array<{ focalZone: CorridorFocalId; flock: HighlandChickenFlockResult }> = [
    {
      focalZone: 'town_cafe_promenade',
      flock: createHighlandChickenFlockGroup({
        centerXZ: [-584.5, 253.5],
        radiusM: 2.6,
        getGroundY: (x, z) => world.getTerrainHeight(x, z),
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
      flock: createHighlandChickenFlockGroup({
        centerXZ: [campLm.x - 9.0, campLm.z + 11.0],
        radiusM: 2.4,
        getGroundY: (x, z) => world.getTerrainHeight(x, z),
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

  // 6C. Two `Vịt Bầu Suối` Paddling Stream Duck Flocks (Submerged Webbed Paddles + V-Ripples)
  const cafeDuckAnchor = resolveShallowShorePoint(
    world,
    cafeLm.x - 16,
    cafeLm.z - 6,
    world.TAILRACE_WATER_Y,
    (x, z) => world.isTailraceWater(x, z),
  )
  const bridgeDuckAnchor = resolveShallowShorePoint(
    world,
    -594.0,
    376.0,
    world.TAILRACE_WATER_Y,
    (x, z) => world.isTailraceWater(x, z),
  )
  const duckFlocks: Array<{ focalZone: CorridorFocalId; flock: StreamDuckFlockResult }> = [
    {
      focalZone: 'town_cafe_promenade',
      flock: createStreamDuckFlockGroup({
        centerXZ: [cafeDuckAnchor.x - 3.5, cafeDuckAnchor.z - 2.0],
        radiusM: 3.2,
        waterY: world.TAILRACE_WATER_Y,
        count: 4,
        dioramaScale: 1.35,
        seed: 4111,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'bridge_pier_waterfront',
      flock: createStreamDuckFlockGroup({
        centerXZ: [bridgeDuckAnchor.x + 3.0, bridgeDuckAnchor.z + 2.5],
        radiusM: 3.0,
        waterY: world.TAILRACE_WATER_Y,
        count: 3,
        dioramaScale: 1.35,
        seed: 4219,
        sharedUniforms,
      }),
    },
  ]
  for (const df of duckFlocks) root.add(df.flock.group)

  // 6D. Three Sinuous 3-Segment `Cá Lăng` & `Cá Chép` River Fish Schools in Crystal Shallows
  const sinuousFishSchools = [
    {
      focalZone: 'town_cafe_promenade' as CorridorFocalId,
      school: createSinuousRiverFishSchoolGroup({
        centerXZ: [cafeLm.x - 20, cafeLm.z - 8],
        radiusM: 3.6,
        swimY: world.TAILRACE_WATER_Y - 0.28,
        variants: ['ca_lang_catfish', 'golden_carp', 'golden_carp'],
        dioramaScale: 1.42,
        seed: 5101,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'bridge_pier_waterfront' as CorridorFocalId,
      school: createSinuousRiverFishSchoolGroup({
        centerXZ: [bcLm.x - 10, bcLm.z + 18],
        radiusM: 4.0,
        swimY: world.RESERVOIR_WATER_Y - 0.3,
        variants: ['ca_lang_catfish', 'ca_lang_catfish', 'golden_carp'],
        dioramaScale: 1.45,
        seed: 5203,
        sharedUniforms,
      }),
    },
  ]
  for (const sf of sinuousFishSchools) root.add(sf.school.group)

  // 6E. Three `Bướm Phượng Xanh` (`Papilio paris`) Swallowtail Butterfly Swarms (3D Lissajous Flight)
  const butterflySwarms: Array<{ focalZone: CorridorFocalId; swarm: SwallowtailButterflySwarmResult }> = [
    {
      focalZone: 'town_cafe_promenade',
      swarm: createSwallowtailButterflySwarmGroup({
        count: 7,
        centerXZ: [-576.0, 241.0],
        radiusM: 3.4,
        heightRangeM: [0.65, 2.1],
        getGroundY: (x, z) => world.getTerrainHeight(x, z),
        dioramaScale: 1.45,
        seed: 6101,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'town_cafe_promenade',
      swarm: createSwallowtailButterflySwarmGroup({
        count: 6,
        centerXZ: [cafeLm.x + 5.5, cafeLm.z - 5.5],
        radiusM: 2.8,
        heightRangeM: [0.6, 1.9],
        getGroundY: (x, z) => world.getTerrainHeight(x, z),
        dioramaScale: 1.42,
        seed: 6203,
        sharedUniforms,
      }),
    },
    {
      focalZone: 'camping_meadow_overlook',
      swarm: createSwallowtailButterflySwarmGroup({
        count: 6,
        centerXZ: [campLm.x + 6.0, campLm.z + 5.0],
        radiusM: 3.2,
        heightRangeM: [0.55, 1.85],
        getGroundY: (x, z) => world.getTerrainHeight(x, z),
        dioramaScale: 1.42,
        seed: 6307,
        sharedUniforms,
      }),
    },
  ]
  for (const bs of butterflySwarms) root.add(bs.swarm.group)

  // Enforce 100% Matte Gouache material rules across all kinetic meshes
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const mList = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mList) {
      if (m instanceof THREE.MeshStandardMaterial) {
        enforceGhibliGouacheMaterial(m)
      }
    }
  })

  if (skySys) {
    skySys.registerNocturnalMaterials(nocturnalMaterials, 1.15)
  }

  // ==========================================================================
  // Zero-GC Per-Frame Update (`dtSec`, `elapsedSec`)
  // ==========================================================================
  const update = (rawDtSec: number, elapsedSec: number): void => {
    const dt = Math.max(0.001, Math.min(0.1, rawDtSec))
    const windStrength = sharedUniforms?.uWindStrength.value ?? 0.42
    const windDirX = sharedUniforms?.uWindDir.value.x ?? 0.82
    const windDirZ = sharedUniforms?.uWindDir.value.y ?? 0.57

    // 1. Boats: arc-length cruise + damped yaw + wave heave/pitch/roll + flag flutter + wake pulse
    for (let i = 0; i < boatStates.length; i++) {
      const b = boatStates[i]
      b.u = (b.u + (b.speedMps * dt) / b.lengthM) % 1.0
      const curv = sampleClosedCurveTangentAndCurvatureZeroGC(b.curve, b.u, _ptB, _tanA)

      const targetYaw = Math.atan2(_tanA.x, _tanA.z)
      b.yawRad = expDampAngle(b.yawRad, targetYaw, 3.6, dt)

      const gust = sampleTravelingWindGust(_ptB.x, _ptB.z, elapsedSec, windDirX, windDirZ, windStrength)
      const waveHeave = Math.sin(elapsedSec * 1.45 + b.phaseOffset) * (0.032 + 0.025 * windStrength)
      const targetPitch = Math.sin(elapsedSec * 1.18 + b.phaseOffset + 0.7) * 0.022
      const targetRoll =
        Math.cos(elapsedSec * 1.32 + b.phaseOffset) * (0.024 + 0.02 * gust) +
        THREE.MathUtils.clamp(-curv * b.speedMps * 3.5, -0.08, 0.08)

      b.pitchRad = expDamp(b.pitchRad, targetPitch, 4.2, dt)
      b.rollRad = expDamp(b.rollRad, targetRoll, 4.0, dt)

      b.root.position.set(_ptB.x, b.waterY + waveHeave, _ptB.z)
      b.root.rotation.y = b.yawRad
      b.hullNode.rotation.x = b.pitchRad
      b.hullNode.rotation.z = b.rollRad

      if (b.flagNode) {
        b.flagNode.rotation.y = Math.sin(elapsedSec * 5.8 + b.phaseOffset) * (0.14 + 0.18 * gust)
      }
      b.wakeMesh.scale.x = 0.94 + Math.sin(elapsedSec * 2.6 + b.phaseOffset) * 0.06
    }

    // 2. Scooters: flush walkable seating (+0.005m) + slope pitch + damped turn banking + wheel spin
    for (let i = 0; i < scooterStates.length; i++) {
      const sc = scooterStates[i]
      sc.u = (sc.u + (sc.speedMps * dt) / sc.lengthM) % 1.0
      const curv = sampleClosedCurveTangentAndCurvatureZeroGC(sc.curve, sc.u, _ptB, _tanA)

      const roadY = world.getWalkableHeight(_ptB.x, _ptB.z) + 0.005
      const aheadY = world.getWalkableHeight(_ptB.x + _tanA.x * 1.6, _ptB.z + _tanA.z * 1.6) + 0.005
      const targetSlopePitch = THREE.MathUtils.clamp(-Math.atan2(aheadY - roadY, 1.6), -0.26, 0.26)
      const targetYaw = Math.atan2(_tanA.x, _tanA.z)
      const targetBank = THREE.MathUtils.clamp(-curv * sc.speedMps * 2.6, -0.28, 0.28)

      sc.yawRad = expDampAngle(sc.yawRad, targetYaw, 8.5, dt)
      sc.pitchRad = expDamp(sc.pitchRad, targetSlopePitch, 7.0, dt)
      sc.bankRad = expDamp(sc.bankRad, targetBank, 6.5, dt)

      sc.root.position.set(_ptB.x, roadY, _ptB.z)
      sc.root.rotation.y = sc.yawRad
      sc.bankGroup.rotation.x = sc.pitchRad
      sc.bankGroup.rotation.z = sc.bankRad

      const wheelStep = (sc.speedMps * dt) / 0.24
      sc.wheelFront.rotation.x += wheelStep
      sc.wheelRear.rotation.x += wheelStep
      const scGust = sampleTravelingWindGust(_ptB.x, _ptB.z, elapsedSec, windDirX, windDirZ, windStrength)
      sc.rider.update(dt, elapsedSec, sc.bankRad, sc.speedMps, scGust)
    }

    // 3. Golden Carp Schools: instanced matrix updates (`0` allocations)
    for (let i = 0; i < carpStates.length; i++) {
      const cf = carpStates[i]
      cf.u = (cf.u + (cf.speedMps * dt) / cf.lengthM) % 1.0
      sampleClosedCurveTangentAndCurvatureZeroGC(cf.curve, cf.u, _ptB, _tanA)

      const swimWiggle = Math.sin(elapsedSec * 5.2 + cf.lateralPhase) * 0.16
      const perpX = -_tanA.z
      const perpZ = _tanA.x
      const lateralWeave = Math.sin(elapsedSec * 1.4 + cf.lateralPhase) * 0.55

      _fishPos.set(
        _ptB.x + perpX * lateralWeave,
        cf.waterY - 0.35 + Math.sin(elapsedSec * 1.8 + cf.lateralPhase) * 0.05,
        _ptB.z + perpZ * lateralWeave,
      )
      _fishEuler.set(0, Math.atan2(_tanA.x, _tanA.z) + swimWiggle, 0)
      _fishQuat.setFromEuler(_fishEuler)
      _fishScale.setScalar(cf.scale)
      _fishMat4.compose(_fishPos, _fishQuat, _fishScale)
      carpInstanced.setMatrixAt(i, _fishMat4)
    }
    carpInstanced.instanceMatrix.needsUpdate = true

    // 4. Wading Egrets: 3-joint S-curve neck foraging strike & 2-joint wading posture
    for (let i = 0; i < egretStates.length; i++) {
      const eg = egretStates[i]
      eg.rig.update(dt, elapsedSec + eg.phaseOffset)
    }

    // 5. Cohesive Egret Flocks: V-echelon offsets + curvature-driven banking roll + 2-joint cambered wingbeats
    for (let i = 0; i < birdStates.length; i++) {
      const bd = birdStates[i]
      bd.u = (bd.u + (bd.speedMps * dt) / bd.lengthM) % 1.0
      const curv = sampleClosedCurveTangentAndCurvatureZeroGC(bd.curve, bd.u, _ptB, _tanA)

      const rightX = -_tanA.z
      const rightZ = _tanA.x
      const targetYaw = Math.atan2(_tanA.x, _tanA.z)
      const targetRoll = THREE.MathUtils.clamp(-curv * bd.speedMps * 14.0, -0.44, 0.44)

      bd.yawRad = expDampAngle(bd.yawRad, targetYaw, 5.8, dt)
      bd.rollRad = expDamp(bd.rollRad, targetRoll, 5.2, dt)

      const glideLift = Math.sin(elapsedSec * 1.3 + bd.flapPhase) * 0.45
      bd.root.position.set(
        _ptB.x + rightX * bd.offsetRightM,
        _ptB.y + bd.offsetUpM + glideLift,
        _ptB.z + rightZ * bd.offsetRightM,
      )
      bd.root.rotation.y = bd.yawRad
      bd.bankNode.rotation.z = bd.rollRad
      bd.bankNode.rotation.x = THREE.MathUtils.clamp(-_tanA.y * 0.85, -0.25, 0.25)

      const glideGate = 0.55 + 0.45 * Math.sin(elapsedSec * 0.75 + bd.flapPhase * 0.4)
      bd.egretRig.applyWingbeatPhase(elapsedSec * 7.2 + bd.flapPhase, glideGate)
    }

    // 6. Highland Mammals (`Trâu Bản`, `Nghé Con`, Perched Egret, `Chó Bắc Hà`), Poultry, Ducks, Fish & Butterflies
    for (let i = 0; i < mammalPacks.length; i++) mammalPacks[i].pack.update(dt, elapsedSec)
    for (let i = 0; i < chickenFlocks.length; i++) chickenFlocks[i].flock.update(dt, elapsedSec)
    for (let i = 0; i < duckFlocks.length; i++) duckFlocks[i].flock.update(dt, elapsedSec)
    for (let i = 0; i < sinuousFishSchools.length; i++) sinuousFishSchools[i].school.update(dt, elapsedSec)
    for (let i = 0; i < butterflySwarms.length; i++) butterflySwarms[i].swarm.update(dt, elapsedSec)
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
    const geos = new Set<THREE.BufferGeometry>()
    const mats = new Set<THREE.Material>()
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineLoop) {
        geos.add(obj.geometry)
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mList) {
          if (m) mats.add(m)
        }
      }
    })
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
    scooters: scooterStates.map((sc, idx) => ({
      id: `scooter_${idx}`,
      root: sc.root,
      speedMps: sc.speedMps,
      getYawRad: () => sc.yawRad,
    })),
    soaringBirds: birdStates.map((bd, idx) => ({
      id: `soaring_bird_${idx}`,
      focalZone: bd.focalZone,
      root: bd.root,
      speedMps: bd.speedMps,
      getYawRad: () => bd.yawRad,
    })),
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
  }

  return {
    group: root,
    nocturnalMaterials,
    acousticEntities,
    update,
    setDebugRoutesVisible: (visible: boolean) => {
      debugRouteGroup.visible = visible
    },
    getKineticAuditStats,
    dispose,
  }
}
