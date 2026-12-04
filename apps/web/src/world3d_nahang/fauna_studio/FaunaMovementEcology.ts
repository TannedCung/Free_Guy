/**
 * Na Hang Studio Ghibli 3D Fauna Studio — Zero-GC World-Space Ecological Movement,
 * Mother–Calf Herding, Boid-Lite Poultry Foraging, Thermal Bird Flocking,
 * Piscine Burst-and-Coast Schooling & Lepidoptera Flower-Hop Controllers.
 *
 * Strict invariants:
 *  - ZERO heap allocations per frame inside every `step*ZeroGC` function.
 *  - $C^1/C^2$-continuous spline sampling (`THREE.CatmullRomCurve3`), exponential angle/scalar
 *    damping, 4-point terrain slope evaluation, and coherent traveling wind coupling.
 */
import * as THREE from 'three'
import { sampleTravelingWindGust } from '../GhibliMaterials'
import {
  FAUNA_TWO_PI,
  type AvianBehaviorMode,
  type BurstAndCoastFishMemberState,
  type CuriousDogMovementState,
  type FlowerHopButterflyMemberState,
  type HenAndChicksForagingState,
  type HenChickAgentSlot,
  type MotherCalfHerdingState,
  type ThermalBirdFlockMemberState,
} from './FaunaStudioContracts'
import {
  faunaClamp,
  faunaExpDamp,
  faunaExpDampAngle,
  faunaSeededUnit,
} from './FaunaMotionEngine'

// ============================================================================
// 1. Pre-Allocated Module Scratch Vectors (100% Zero Heap Allocations!)
// ============================================================================

const _posA = new THREE.Vector3()
const _posB = new THREE.Vector3()
const _posC = new THREE.Vector3()
const _tanA = new THREE.Vector3()
const _tanB = new THREE.Vector3()
const _motherPos = new THREE.Vector3()
const _motherTan = new THREE.Vector3()

/**
 * Evaluates position, unit tangent, and signed horizontal curvature (`1/m`) along a closed
 * `CatmullRomCurve3` with zero heap allocations.
 */
export function sampleClosedSplineCurvatureZeroGC(
  curve: THREE.CatmullRomCurve3,
  u: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3,
): number {
  const eps = 0.0038
  const u1 = ((u % 1.0) + 1.0) % 1.0
  const u0 = (u1 - eps + 1.0) % 1.0
  const u2 = (u1 + eps) % 1.0

  curve.getPointAt(u0, _posA)
  curve.getPointAt(u1, outPos)
  curve.getPointAt(u2, _posC)

  _tanA.subVectors(outPos, _posA)
  _tanB.subVectors(_posC, outPos)
  const lenA = _tanA.length() || 1e-5
  const lenB = _tanB.length() || 1e-5
  _tanA.divideScalar(lenA)
  _tanB.divideScalar(lenB)

  outTan.subVectors(_posC, _posA)
  const chord = outTan.length() || 1e-5
  outTan.divideScalar(chord)

  const crossY = _tanA.z * _tanB.x - _tanA.x * _tanB.z
  return crossY / Math.max(0.25, 0.5 * (lenA + lenB))
}

/**
 * Samples front-axle vs. rear-axle terrain height along heading `yawRad` to compute exact
 * hillside pitch slope (`> 0` = walking uphill, `< 0` = walking downhill). Zero allocations.
 */
export function computeTerrainAxleSlopeZeroGC(
  x: number,
  z: number,
  yawRad: number,
  wheelbaseM: number,
  getWalkableHeight?: (x: number, z: number) => number,
): number {
  if (!getWalkableHeight) return 0.0
  const halfBase = Math.max(0.18, wheelbaseM * 0.5)
  const fwdX = Math.sin(yawRad) * halfBase
  const fwdZ = Math.cos(yawRad) * halfBase
  const hFront = getWalkableHeight(x + fwdX, z + fwdZ)
  const hRear = getWalkableHeight(x - fwdX, z - fwdZ)
  return faunaClamp(Math.atan2(hFront - hRear, halfBase * 2.0), -0.4, 0.4)
}

// ============================================================================
// 2. Mother–Calf Water Buffalo Herding + Perched Cattle Egret Balance Controller
// ============================================================================

export interface MotherCalfHerdingStepParams {
  dt: number
  elapsed: number
  curve: THREE.CatmullRomCurve3
  curveLengthM?: number
  getWalkableHeight?: (x: number, z: number) => number
  motherCruiseSpeedMps?: number
  motherBodyLengthM?: number
  calfBodyLengthM?: number
  followBehindM?: number
  followLateralM?: number
  trotCatchupThresholdM?: number
  groundClearanceOffsetM?: number
}

export function createMotherCalfHerdingState(
  curve: THREE.CatmullRomCurve3,
  options: {
    initialU?: number
    seed?: number
    getWalkableHeight?: (x: number, z: number) => number
    followBehindM?: number
    followLateralM?: number
  } = {},
): MotherCalfHerdingState {
  const u0 = ((options.initialU ?? 0.08) % 1.0 + 1.0) % 1.0
  const seed = options.seed ?? 107
  const behindM = options.followBehindM ?? 1.55
  const latM = options.followLateralM ?? 0.88

  sampleClosedSplineCurvatureZeroGC(curve, u0, _motherPos, _motherTan)
  const initYaw = Math.atan2(_motherTan.x, _motherTan.z)
  const getH = options.getWalkableHeight

  const mx = _motherPos.x
  const mz = _motherPos.z
  const my = getH ? getH(mx, mz) : _motherPos.y

  // Right-hand lateral normal `(-tanZ, +tanX)`
  const cx = mx - _motherTan.x * behindM - _motherTan.z * latM
  const cz = mz - _motherTan.z * behindM + _motherTan.x * latM
  const cy = getH ? getH(cx, cz) : _motherPos.y

  return {
    motherU: u0,
    motherX: mx,
    motherY: my,
    motherZ: mz,
    motherYawRad: initYaw,
    motherSpeedMps: 0.56,
    motherSlopeRad: 0,
    motherTurnRateRad: 0,
    motherBehavior: 'walking',
    motherTimerSec: 4.8 + faunaSeededUnit(seed, 3) * 2.5,

    calfX: cx,
    calfY: cy,
    calfZ: cz,
    calfVx: 0,
    calfVz: 0,
    calfYawRad: initYaw,
    calfSpeedMps: 0.56,
    calfSlopeRad: 0,
    calfTurnRateRad: 0,
    calfGait: 'lateral_walk_4beat',
    calfBehavior: 'walking',
    calfWanderPhase: faunaSeededUnit(seed, 19) * FAUNA_TWO_PI,

    egretPitchRad: 0,
    egretRollRad: 0,
    egretWingBalance: 0,
    seed,
  }
}

/**
 * Steps a mother water buffalo and her spring-lagged `Nghé con` calf along a meadow loop:
 *  - Mother alternates naturally between slow grazing walks, deep turf-cropping pauses, and calm cud-chewing scans.
 *  - Calf wanders curiously beside/behind its mother, pausing to graze when close and breaking into
 *    a cheerful 2-beat diagonal trot catch-up burst whenever distance exceeds `trotCatchupThresholdM`!
 */
export function stepMotherCalfHerdingZeroGC(
  state: MotherCalfHerdingState,
  params: MotherCalfHerdingStepParams,
): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const curveLen = Math.max(1.0, params.curveLengthM ?? params.curve.getLength())
  const cruiseSpeed = params.motherCruiseSpeedMps ?? 0.58
  const getH = params.getWalkableHeight
  const groundPad = params.groundClearanceOffsetM ?? 0.002

  // 1. Mother buffalo walk -> graze -> chew-scan ecological state machine
  state.motherTimerSec -= safeDt
  if (state.motherTimerSec <= 0) {
    const salt = Math.floor(elapsed * 1.3) + 7
    if (state.motherBehavior === 'walking') {
      state.motherBehavior = 'grazing'
      state.motherTimerSec = 4.5 + faunaSeededUnit(state.seed, salt) * 2.8
    } else if (state.motherBehavior === 'grazing') {
      state.motherBehavior = 'looking_chewing'
      state.motherTimerSec = 2.6 + faunaSeededUnit(state.seed, salt + 13) * 1.8
    } else {
      state.motherBehavior = 'walking'
      state.motherTimerSec = 6.2 + faunaSeededUnit(state.seed, salt + 29) * 3.4
    }
  }

  // Occasional slow forward grazing step (`0.06 m/s` creep) vs brisk meadow walk (`cruiseSpeed`)
  const targetMotherSpeed =
    state.motherBehavior === 'walking'
      ? cruiseSpeed
      : state.motherBehavior === 'grazing' && Math.sin(elapsed * 0.9 + state.seed) > 0.72
        ? 0.07
        : 0.0

  state.motherSpeedMps = faunaExpDamp(state.motherSpeedMps, targetMotherSpeed, 3.8, safeDt)
  state.motherU = (state.motherU + (state.motherSpeedMps * safeDt) / curveLen) % 1.0

  sampleClosedSplineCurvatureZeroGC(params.curve, state.motherU, _motherPos, _motherTan)
  const mx = _motherPos.x
  const mz = _motherPos.z
  const my = (getH ? getH(mx, mz) : _motherPos.y) + groundPad

  const targetMotherYaw = Math.atan2(_motherTan.x, _motherTan.z)
  const prevMotherYaw = state.motherYawRad
  state.motherYawRad = faunaExpDampAngle(state.motherYawRad, targetMotherYaw, 4.2, safeDt)
  state.motherTurnRateRad =
    safeDt > 1e-4
      ? faunaClamp(
          (((state.motherYawRad - prevMotherYaw + Math.PI) % FAUNA_TWO_PI) - Math.PI) / safeDt,
          -2.0,
          2.0,
        )
      : 0.0

  state.motherX = mx
  state.motherY = my
  state.motherZ = mz
  state.motherSlopeRad = computeTerrainAxleSlopeZeroGC(
    mx,
    mz,
    state.motherYawRad,
    params.motherBodyLengthM ?? 1.55,
    getH,
  )

  // 2. Spring-lagged calf following + curiosity wander + playful trot catch-up bursts!
  const behindM = params.followBehindM ?? 1.55
  const baseLatM = params.followLateralM ?? 0.88
  const catchupThresh = params.trotCatchupThresholdM ?? 1.65

  state.calfWanderPhase = (state.calfWanderPhase + safeDt * 0.55) % FAUNA_TWO_PI
  const wanderLat = Math.sin(state.calfWanderPhase) * 0.42
  const wanderLag = Math.cos(state.calfWanderPhase * 0.7) * 0.35

  const fwdX = Math.sin(state.motherYawRad)
  const fwdZ = Math.cos(state.motherYawRad)
  const rightX = -fwdZ
  const rightZ = fwdX

  const desiredCalfX = mx - fwdX * (behindM + wanderLag) + rightX * (baseLatM + wanderLat)
  const desiredCalfZ = mz - fwdZ * (behindM + wanderLag) + rightZ * (baseLatM + wanderLat)

  const dx = desiredCalfX - state.calfX
  const dz = desiredCalfZ - state.calfZ
  const distToSlot = Math.hypot(dx, dz)

  let desiredCalfSpeed = 0.0
  if (distToSlot > catchupThresh) {
    // Playful Nghé con trot catch-up burst!
    state.calfBehavior = 'trotting'
    state.calfGait = 'diagonal_trot_2beat'
    desiredCalfSpeed = faunaClamp(0.95 + (distToSlot - catchupThresh) * 0.55, 0.95, 1.55)
  } else if (distToSlot > 0.28 || state.motherSpeedMps > 0.12) {
    state.calfBehavior = 'walking'
    state.calfGait = 'lateral_walk_4beat'
    desiredCalfSpeed = faunaClamp(state.motherSpeedMps * 0.92 + distToSlot * 0.42, 0.28, 0.92)
  } else {
    state.calfGait = 'lateral_walk_4beat'
    state.calfBehavior =
      Math.sin(elapsed * 0.52 + state.seed) > -0.15 ? 'grazing' : 'looking_chewing'
    desiredCalfSpeed = 0.0
  }

  state.calfSpeedMps = faunaExpDamp(state.calfSpeedMps, desiredCalfSpeed, 5.2, safeDt)
  const prevCalfYaw = state.calfYawRad

  if (state.calfSpeedMps > 0.03 && distToSlot > 0.05) {
    const dirX = dx / distToSlot
    const dirZ = dz / distToSlot
    const steerYaw = Math.atan2(dirX, dirZ)
    state.calfYawRad = faunaExpDampAngle(state.calfYawRad, steerYaw, 5.8, safeDt)
    state.calfVx = Math.sin(state.calfYawRad) * state.calfSpeedMps
    state.calfVz = Math.cos(state.calfYawRad) * state.calfSpeedMps
    state.calfX += state.calfVx * safeDt
    state.calfZ += state.calfVz * safeDt
  } else {
    state.calfYawRad = faunaExpDampAngle(state.calfYawRad, state.motherYawRad, 2.4, safeDt)
    state.calfVx = 0
    state.calfVz = 0
  }

  // Soft pairwise separation so calf never clips inside mother's barrel torso (`minSep = 1.15m`)
  const sepDx = state.calfX - mx
  const sepDz = state.calfZ - mz
  const sepDist = Math.hypot(sepDx, sepDz)
  const minSep = 1.15
  if (sepDist < minSep && sepDist > 1e-4) {
    const push = (minSep - sepDist) / sepDist
    state.calfX += sepDx * push
    state.calfZ += sepDz * push
  }

  state.calfY = (getH ? getH(state.calfX, state.calfZ) : _motherPos.y) + groundPad
  state.calfTurnRateRad =
    safeDt > 1e-4
      ? faunaClamp(
          (((state.calfYawRad - prevCalfYaw + Math.PI) % FAUNA_TWO_PI) - Math.PI) / safeDt,
          -2.8,
          2.8,
        )
      : 0.0
  state.calfSlopeRad = computeTerrainAxleSlopeZeroGC(
    state.calfX,
    state.calfZ,
    state.calfYawRad,
    params.calfBodyLengthM ?? 0.95,
    getH,
  )

  // 3. Symbiotic Perched Cattle Egret Spine Counter-Balance
  const targetEgretPitch = state.motherSlopeRad * 0.85
  const targetEgretRoll = faunaClamp(state.motherTurnRateRad * 0.12, -0.22, 0.22)
  state.egretPitchRad = faunaExpDamp(state.egretPitchRad, targetEgretPitch, 8.0, safeDt)
  state.egretRollRad = faunaExpDamp(state.egretRollRad, targetEgretRoll, 8.5, safeDt)
  state.egretWingBalance = faunaClamp(
    Math.abs(state.motherTurnRateRad) * 0.35 + Math.abs(state.motherSlopeRad) * 0.8,
    0.0,
    1.0,
  )
}

// ============================================================================
// 3. Curious Bắc Hà Spitz Dog Patrol, Sniff-Pause & Play-Bow Controller
// ============================================================================

export interface CuriousDogMovementStepParams {
  dt: number
  elapsed: number
  curve: THREE.CatmullRomCurve3
  curveLengthM?: number
  getWalkableHeight?: (x: number, z: number) => number
  trotSpeedMps?: number
  bodyLengthM?: number
  groundClearanceOffsetM?: number
}

export function createCuriousDogMovementState(
  curve: THREE.CatmullRomCurve3,
  options: {
    initialU?: number
    seed?: number
    getWalkableHeight?: (x: number, z: number) => number
  } = {},
): CuriousDogMovementState {
  const u0 = ((options.initialU ?? 0.18) % 1.0 + 1.0) % 1.0
  const seed = options.seed ?? 303
  sampleClosedSplineCurvatureZeroGC(curve, u0, _posB, _tanA)
  const yaw = Math.atan2(_tanA.x, _tanA.z)
  const y = options.getWalkableHeight ? options.getWalkableHeight(_posB.x, _posB.z) : _posB.y

  return {
    u: u0,
    x: _posB.x,
    y,
    z: _posB.z,
    yawRad: yaw,
    bankRollRad: 0,
    slopePitchRad: 0,
    turnRateRad: 0,
    speedMps: 1.35,
    behavior: 'trotting',
    timerSec: 3.4 + faunaSeededUnit(seed, 7) * 2.2,
    seed,
  }
}

export function stepCuriousDogMovementZeroGC(
  state: CuriousDogMovementState,
  params: CuriousDogMovementStepParams,
): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const curveLen = Math.max(1.0, params.curveLengthM ?? params.curve.getLength())
  const trotSpeed = params.trotSpeedMps ?? 1.38
  const getH = params.getWalkableHeight

  state.timerSec -= safeDt
  if (state.timerSec <= 0) {
    const salt = Math.floor(elapsed * 1.9) + 11
    if (state.behavior === 'trotting') {
      state.behavior = 'happy_sniff_wag'
      state.timerSec = 2.1 + faunaSeededUnit(state.seed, salt) * 1.6
    } else if (state.behavior === 'happy_sniff_wag') {
      state.behavior = faunaSeededUnit(state.seed, salt + 5) > 0.35 ? 'play_bow' : 'trotting'
      state.timerSec =
        state.behavior === 'play_bow'
          ? 2.2 + faunaSeededUnit(state.seed, salt + 9) * 1.4
          : 3.8 + faunaSeededUnit(state.seed, salt + 17) * 2.6
    } else {
      state.behavior = 'trotting'
      state.timerSec = 4.0 + faunaSeededUnit(state.seed, salt + 23) * 2.6
    }
  }

  // Lively canine speed modulation during trot (brisk bursts & gentle slowing into sniff spots)
  const speedPulse = 1.0 + Math.sin(elapsed * 1.3 + state.seed) * 0.14
  const targetSpeed = state.behavior === 'trotting' ? trotSpeed * speedPulse : 0.0
  state.speedMps = faunaExpDamp(state.speedMps, targetSpeed, 6.5, safeDt)

  state.u = (state.u + (state.speedMps * safeDt) / curveLen) % 1.0
  const curv = sampleClosedSplineCurvatureZeroGC(params.curve, state.u, _posB, _tanA)

  const prevYaw = state.yawRad
  const targetYaw = Math.atan2(_tanA.x, _tanA.z)
  state.yawRad = faunaExpDampAngle(state.yawRad, targetYaw, 7.5, safeDt)
  state.turnRateRad =
    safeDt > 1e-4
      ? faunaClamp(
          (((state.yawRad - prevYaw + Math.PI) % FAUNA_TWO_PI) - Math.PI) / safeDt,
          -4.0,
          4.0,
        )
      : 0.0

  // Smooth corner banking into turns
  const targetBank = faunaClamp(-curv * state.speedMps * 0.28, -0.22, 0.22)
  state.bankRollRad = faunaExpDamp(state.bankRollRad, targetBank, 7.0, safeDt)

  state.x = _posB.x
  state.z = _posB.z
  state.y =
    (getH ? getH(state.x, state.z) : _posB.y) + (params.groundClearanceOffsetM ?? 0.002)
  state.slopePitchRad = computeTerrainAxleSlopeZeroGC(
    state.x,
    state.z,
    state.yawRad,
    params.bodyLengthM ?? 0.54,
    getH,
  )
}

// ============================================================================
// 4. Mother Hen Courtyard Foraging Arcs + Cohesive Boid-Lite Trailing Chicks
// ============================================================================

export interface HenAndChicksForagingStepParams {
  dt: number
  elapsed: number
  getGroundY?: (x: number, z: number) => number
  dioramaScale?: number
}

export function createHenAndChicksForagingState(options: {
  centerXZ?: [number, number]
  radiusM?: number
  chickCount?: number
  dioramaScale?: number
  seed?: number
  getGroundY?: (x: number, z: number) => number
} = {}): HenAndChicksForagingState {
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const radiusM = options.radiusM ?? 1.45
  const chickCount = Math.max(0, options.chickCount ?? 4)
  const scale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 307
  const getY = options.getGroundY ?? (() => 0)

  const henAng = faunaSeededUnit(seed, 1) * FAUNA_TWO_PI
  const henR = 0.35 * radiusM
  const hx = cx + Math.cos(henAng) * henR
  const hz = cz + Math.sin(henAng) * henR
  const nextAng = henAng + 1.8
  const tx = cx + Math.cos(nextAng) * (0.6 * radiusM)
  const tz = cz + Math.sin(nextAng) * (0.6 * radiusM)
  const hyaw = Math.atan2(tx - hx, tz - hz)

  const chicks: HenChickAgentSlot[] = []
  for (let i = 0; i < chickCount; i++) {
    const cSeed = seed + (i + 1) * 43
    const fanAng = hyaw + Math.PI + (i - (chickCount - 1) * 0.5) * 0.48
    const dist = (0.24 + (i % 2) * 0.12) * scale
    const bx = hx + Math.sin(fanAng) * dist
    const bz = hz + Math.cos(fanAng) * dist
    chicks.push({
      x: bx,
      y: getY(bx, bz),
      z: bz,
      vx: 0,
      vz: 0,
      yawRad: hyaw,
      speedMps: 0,
      behavior: 'walking',
      modeTimerSec: faunaSeededUnit(cSeed, 5) * 0.6,
      modeDurationSec: 1.1 + faunaSeededUnit(cSeed, 9) * 0.8,
      seed: cSeed,
    })
  }

  return {
    centerX: cx,
    centerZ: cz,
    radiusM,
    henX: hx,
    henY: getY(hx, hz),
    henZ: hz,
    henTargetX: tx,
    henTargetZ: tz,
    henYawRad: hyaw,
    henSpeedMps: 0.36 * scale,
    henBehavior: 'walking',
    henTimerSec: 0,
    henDurationSec: 2.1,
    chicks,
    seed,
  }
}

/**
 * Steps a mother hen along courtyard foraging arcs (`walking -> ground_scratch -> foraging_peck`)
 * while her downy golden chicks trail behind in a cohesive, non-overlapping boid-lite cluster
 * with scurrying catch-up sprints!
 */
export function stepHenAndChicksForagingZeroGC(
  state: HenAndChicksForagingState,
  params: HenAndChicksForagingStepParams,
): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const scale = params.dioramaScale ?? 1.0
  const getY = params.getGroundY

  // 1. Mother Hen Foraging State Machine
  state.henTimerSec += safeDt
  if (state.henTimerSec >= state.henDurationSec) {
    state.henTimerSec = 0
    const salt = Math.floor(elapsed * 2.3) + 17
    if (state.henBehavior === 'walking') {
      state.henBehavior = 'ground_scratch'
      state.henDurationSec = 1.35 + faunaSeededUnit(state.seed, salt) * 0.55
    } else if (state.henBehavior === 'ground_scratch') {
      state.henBehavior = 'foraging_peck'
      state.henDurationSec = 1.25 + faunaSeededUnit(state.seed, salt + 7) * 0.75
    } else {
      state.henBehavior = 'walking'
      state.henDurationSec = 2.0 + faunaSeededUnit(state.seed, salt + 19) * 1.4
      const nextAng = faunaSeededUnit(state.seed, salt + 31) * FAUNA_TWO_PI
      const nextR = (0.22 + faunaSeededUnit(state.seed, salt + 41) * 0.68) * state.radiusM
      state.henTargetX = state.centerX + Math.cos(nextAng) * nextR
      state.henTargetZ = state.centerZ + Math.sin(nextAng) * nextR
    }
  }

  if (state.henBehavior === 'walking') {
    const dx = state.henTargetX - state.henX
    const dz = state.henTargetZ - state.henZ
    const dist = Math.hypot(dx, dz)
    if (dist < 0.14 * scale) {
      const salt = Math.floor(elapsed * 3.7) + 53
      const nextAng = faunaSeededUnit(state.seed, salt) * FAUNA_TWO_PI
      const nextR = (0.25 + faunaSeededUnit(state.seed, salt + 3) * 0.65) * state.radiusM
      state.henTargetX = state.centerX + Math.cos(nextAng) * nextR
      state.henTargetZ = state.centerZ + Math.sin(nextAng) * nextR
    } else {
      const desiredYaw = Math.atan2(dx, dz)
      state.henYawRad = faunaExpDampAngle(state.henYawRad, desiredYaw, 7.5, safeDt)
      const walkSpd = 0.38 * scale
      state.henSpeedMps = faunaExpDamp(state.henSpeedMps, walkSpd, 8.0, safeDt)
      state.henX += Math.sin(state.henYawRad) * state.henSpeedMps * safeDt
      state.henZ += Math.cos(state.henYawRad) * state.henSpeedMps * safeDt
    }
  } else {
    state.henSpeedMps = faunaExpDamp(state.henSpeedMps, 0.0, 10.0, safeDt)
  }
  state.henY = getY ? getY(state.henX, state.henZ) : state.henY

  // 2. Cohesive Boid-Lite Trailing Chicks (`separation + mother trailing slot + catch-up sprint`)
  const chickCount = state.chicks.length
  const henFwdX = Math.sin(state.henYawRad)
  const henFwdZ = Math.cos(state.henYawRad)
  const henRightX = -henFwdZ
  const henRightZ = henFwdX
  const minChickSep = 0.16 * scale
  const minHenSep = 0.24 * scale

  for (let i = 0; i < chickCount; i++) {
    const ch = state.chicks[i]
    ch.modeTimerSec += safeDt

    // Trailing V/arc slot behind mother hen
    const spreadIdx = i - (chickCount - 1) * 0.5
    const slotBack = (0.26 + Math.abs(spreadIdx) * 0.09) * scale
    const slotSide = spreadIdx * 0.17 * scale + Math.sin(elapsed * 1.9 + ch.seed) * 0.06 * scale
    const slotX = state.henX - henFwdX * slotBack + henRightX * slotSide
    const slotZ = state.henZ - henFwdZ * slotBack + henRightZ * slotSide

    let forceX = slotX - ch.x
    let forceZ = slotZ - ch.z
    const distToSlot = Math.hypot(forceX, forceZ)

    // Boid separation from siblings
    for (let j = 0; j < chickCount; j++) {
      if (i === j) continue
      const other = state.chicks[j]
      const sx = ch.x - other.x
      const sz = ch.z - other.z
      const sd = Math.hypot(sx, sz)
      if (sd < minChickSep && sd > 1e-4) {
        const push = ((minChickSep - sd) / sd) * 0.85
        forceX += sx * push
        forceZ += sz * push
      }
    }

    // Boid separation from mother hen's feet
    const mDx = ch.x - state.henX
    const mDz = ch.z - state.henZ
    const mDist = Math.hypot(mDx, mDz)
    if (mDist < minHenSep && mDist > 1e-4) {
      const push = ((minHenSep - mDist) / mDist) * 1.15
      forceX += mDx * push
      forceZ += mDz * push
    }

    const steerMag = Math.hypot(forceX, forceZ)
    let targetSpd = 0.0
    let nextBehavior: AvianBehaviorMode = ch.behavior

    if (distToSlot > 0.52 * scale) {
      // Excited chick catch-up sprint!
      nextBehavior = 'walking'
      targetSpd = faunaClamp((0.46 + (distToSlot - 0.52 * scale) * 0.55) * scale, 0.35 * scale, 0.68 * scale)
    } else if (distToSlot > 0.13 * scale || state.henSpeedMps > 0.08 * scale) {
      nextBehavior = 'walking'
      targetSpd = faunaClamp((0.26 + distToSlot * 0.4) * scale, 0.18 * scale, 0.44 * scale)
    } else {
      // Close to mother: alternate cute 7 Hz grain pecking & alert tiny head scans!
      if (ch.modeTimerSec >= ch.modeDurationSec) {
        ch.modeTimerSec = 0
        ch.modeDurationSec = 0.85 + faunaSeededUnit(ch.seed, Math.floor(elapsed * 3.1) + i) * 0.75
        nextBehavior = ch.behavior === 'foraging_peck' ? 'idle_lookout' : 'foraging_peck'
      } else if (nextBehavior === 'walking') {
        nextBehavior = 'foraging_peck'
      }
      targetSpd = 0.0
    }

    ch.behavior = nextBehavior
    ch.speedMps = faunaExpDamp(ch.speedMps, targetSpd, 10.0, safeDt)

    if (ch.speedMps > 0.02 && steerMag > 1e-4) {
      const desiredYaw = Math.atan2(forceX / steerMag, forceZ / steerMag)
      ch.yawRad = faunaExpDampAngle(ch.yawRad, desiredYaw, 11.0, safeDt)
      ch.vx = Math.sin(ch.yawRad) * ch.speedMps
      ch.vz = Math.cos(ch.yawRad) * ch.speedMps
      ch.x += ch.vx * safeDt
      ch.z += ch.vz * safeDt
    } else {
      ch.vx = 0
      ch.vz = 0
    }

    // Keep chicks inside courtyard radius
    const cDx = ch.x - state.centerX
    const cDz = ch.z - state.centerZ
    const cDist = Math.hypot(cDx, cDz)
    if (cDist > state.radiusM * 0.96 && cDist > 1e-4) {
      const clampR = (state.radiusM * 0.96) / cDist
      ch.x = state.centerX + cDx * clampR
      ch.z = state.centerZ + cDz * clampR
    }

    ch.y = getY ? getY(ch.x, ch.z) : ch.y
  }
}

// ============================================================================
// 5. Thermal-Gliding & Flap-Climbing Soaring Bird Flock Controller
// ============================================================================

export interface ThermalBirdFlockStepParams {
  dt: number
  elapsed: number
  curve: THREE.CatmullRomCurve3
  curveLengthM?: number
  cruiseSpeedMps?: number
  cyclePeriodSec?: number
  climbAltitudeAmpM?: number
  bankScale?: number
}

export function createThermalBirdMemberState(
  curve: THREE.CatmullRomCurve3,
  options: {
    initialU?: number
    cruiseSpeedMps?: number
    slotRightM?: number
    slotUpM?: number
    seed?: number
  } = {},
): ThermalBirdFlockMemberState {
  const u0 = ((options.initialU ?? 0.0) % 1.0 + 1.0) % 1.0
  const seed = options.seed ?? 701
  const curv = sampleClosedSplineCurvatureZeroGC(curve, u0, _posB, _tanA)
  const yaw = Math.atan2(_tanA.x, _tanA.z)
  const spd = options.cruiseSpeedMps ?? 7.8

  return {
    u: u0,
    x: _posB.x,
    y: _posB.y + (options.slotUpM ?? 0),
    z: _posB.z,
    yawRad: yaw,
    pitchRad: 0,
    rollRad: faunaClamp(-curv * spd * 0.25, -0.36, 0.36),
    speedMps: spd,
    flapEnvelope: 1.0,
    wingPhaseRad: faunaSeededUnit(seed, 11) * FAUNA_TWO_PI,
    slotRightM: options.slotRightM ?? 0,
    slotUpM: options.slotUpM ?? 0,
    seed,
  }
}

/**
 * Steps a single soaring bird through alternating active flap-climb and cambered thermal-glide
 * phases with curvature-coupled roll banking and subtle echelon weave. Zero heap allocations.
 */
export function stepSingleThermalBirdZeroGC(
  bird: ThermalBirdFlockMemberState,
  params: ThermalBirdFlockStepParams,
): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const curveLen = Math.max(1.0, params.curveLengthM ?? params.curve.getLength())
  const baseSpeed = params.cruiseSpeedMps ?? 7.8
  const period = Math.max(3.5, params.cyclePeriodSec ?? 8.2)
  const altAmp = params.climbAltitudeAmpM ?? 1.85
  const bankScale = params.bankScale ?? 0.28

  // Phase-staggered flap-climb (0..54% of cycle) vs serene cambered thermal-glide (54%..100%)
  const phaseOffsetSec = (bird.seed % 53) * 0.19
  const cycU = (((elapsed + phaseOffsetSec) / period) % 1.0 + 1.0) % 1.0
  const isFlapClimb = cycU < 0.54
  const targetFlapEnv = isFlapClimb ? 1.0 : 0.04
  bird.flapEnvelope = faunaExpDamp(bird.flapEnvelope, targetFlapEnv, 3.6, safeDt)

  // Aerodynamic energy exchange: climbing flap is slightly slower (`0.88x`), thermal glide accelerates (`1.16x`)!
  const windUpdraft = sampleTravelingWindGust(bird.x, bird.z, elapsed)
  const targetSpeed = baseSpeed * (1.16 - 0.28 * bird.flapEnvelope) + windUpdraft * 0.45
  bird.speedMps = faunaExpDamp(bird.speedMps, targetSpeed, 3.2, safeDt)

  // Advance wingbeat phase faster during active climb, coasting slowly at transition
  const wingOmega = 6.2 + 2.4 * bird.flapEnvelope
  bird.wingPhaseRad = (bird.wingPhaseRad + wingOmega * safeDt) % FAUNA_TWO_PI

  bird.u = (bird.u + (bird.speedMps * safeDt) / curveLen) % 1.0
  const curv = sampleClosedSplineCurvatureZeroGC(params.curve, bird.u, _posB, _tanA)

  const rightX = -_tanA.z
  const rightZ = _tanA.x
  const echelonWeaveRight =
    bird.slotRightM + Math.sin(elapsed * 0.62 + bird.seed * 0.4) * 0.65
  const thermalClimbY =
    bird.slotUpM -
    Math.cos(cycU * FAUNA_TWO_PI) * altAmp * 0.5 +
    windUpdraft * 0.35

  const prevY = bird.y
  bird.x = _posB.x + rightX * echelonWeaveRight
  bird.z = _posB.z + rightZ * echelonWeaveRight
  bird.y = faunaExpDamp(bird.y, _posB.y + thermalClimbY, 2.8, safeDt)

  const targetYaw = Math.atan2(_tanA.x, _tanA.z)
  bird.yawRad = faunaExpDampAngle(bird.yawRad, targetYaw, 5.2, safeDt)

  // Climb/glide flight-path pitch (`rotation.x < 0` pitches nose UP during climb!)
  const climbVelY = safeDt > 1e-4 ? (bird.y - prevY) / safeDt : 0.0
  const targetPitch = faunaClamp(-Math.atan2(climbVelY, Math.max(1.0, bird.speedMps)), -0.24, 0.2)
  bird.pitchRad = faunaExpDamp(bird.pitchRad, targetPitch, 5.0, safeDt)

  // Curvature-coupled bank roll (`roll = clamp(-curvature * speed * scale, -0.38, 0.38)`)
  const targetRoll = faunaClamp(-curv * bird.speedMps * bankScale, -0.38, 0.38)
  bird.rollRad = faunaExpDamp(bird.rollRad, targetRoll, 5.5, safeDt)
}

export function stepThermalBirdFlockZeroGC(
  flock: readonly ThermalBirdFlockMemberState[],
  params: ThermalBirdFlockStepParams,
): void {
  for (let i = 0; i < flock.length; i++) {
    stepSingleThermalBirdZeroGC(flock[i], params)
  }
}

// ============================================================================
// 6. Burst-and-Coast Piscine Schooling (`dart -> coast -> swirl`) Controller
// ============================================================================

export interface BurstAndCoastFishStepParams {
  dt: number
  elapsed: number
  curve: THREE.CatmullRomCurve3
  curveLengthM?: number
  baseSwimSpeedMps?: number
  waterCeilingY?: number
  laneAmplitudeM?: number
}

export function createBurstAndCoastFishMemberState(
  curve: THREE.CatmullRomCurve3,
  options: {
    initialU?: number
    baseSwimSpeedMps?: number
    laneOffsetM?: number
    depthOffsetM?: number
    seed?: number
  } = {},
): BurstAndCoastFishMemberState {
  const u0 = ((options.initialU ?? 0.0) % 1.0 + 1.0) % 1.0
  const seed = options.seed ?? 809
  sampleClosedSplineCurvatureZeroGC(curve, u0, _posB, _tanA)
  const yaw = Math.atan2(_tanA.x, _tanA.z)

  return {
    u: u0,
    x: _posB.x,
    y: _posB.y + (options.depthOffsetM ?? 0),
    z: _posB.z,
    yawRad: yaw,
    pitchRad: 0,
    rollRad: 0,
    speedMps: options.baseSwimSpeedMps ?? 0.62,
    speedScale: 1.0,
    turnCurvature: 0,
    burstPhaseSec: faunaSeededUnit(seed, 5) * 2.4,
    burstCycleSec: 2.3 + faunaSeededUnit(seed, 17) * 1.3,
    laneOffsetM: options.laneOffsetM ?? 0,
    depthOffsetM: options.depthOffsetM ?? 0,
    seed,
  }
}

/**
 * Steps a fish with authentic `dart -> coast -> swirl` hydrodynamics:
 *  - `0.00..0.22` of cycle: rapid caudal **dart burst** (`speedScale ~ 1.95x`)
 *  - `0.22..0.76` of cycle: exponential **hydrodynamic coast** (`speedScale` glides down to `0.58x`)
 *  - `0.76..1.00` of cycle: calm **eddy swirl** (`0.48x`) with lateral schooling lane weave.
 */
export function stepSingleBurstAndCoastFishZeroGC(
  fish: BurstAndCoastFishMemberState,
  params: BurstAndCoastFishStepParams,
): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const curveLen = Math.max(0.5, params.curveLengthM ?? params.curve.getLength())
  const baseSpeed = params.baseSwimSpeedMps ?? 0.62
  const laneAmp = params.laneAmplitudeM ?? 0.11

  fish.burstPhaseSec += safeDt
  if (fish.burstPhaseSec >= fish.burstCycleSec) {
    fish.burstPhaseSec -= fish.burstCycleSec
    fish.burstCycleSec =
      2.2 + faunaSeededUnit(fish.seed, Math.floor(elapsed * 1.7) + 9) * 1.4
  }

  const cFrac = fish.burstPhaseSec / Math.max(0.5, fish.burstCycleSec)
  let targetScale = 1.0
  if (cFrac < 0.22) {
    // Energetic tail-kick dart!
    const b = Math.sin((cFrac / 0.22) * Math.PI * 0.5)
    targetScale = 0.65 + 1.35 * b
  } else if (cFrac < 0.78) {
    // Smooth viscous water coast decay
    const decayT = (cFrac - 0.22) / 0.56
    targetScale = 0.55 + 1.45 * Math.exp(-3.1 * decayT)
  } else {
    // Gentle current hover/swirl before next dart
    targetScale = 0.48 + 0.12 * Math.sin(elapsed * 3.2 + fish.seed)
  }

  fish.speedScale = faunaExpDamp(fish.speedScale, targetScale, 8.5, safeDt)
  fish.speedMps = baseSpeed * fish.speedScale

  fish.u = (fish.u + (fish.speedMps * safeDt) / curveLen) % 1.0
  const curv = sampleClosedSplineCurvatureZeroGC(params.curve, fish.u, _posB, _tanA)
  fish.turnCurvature = curv

  const rightX = -_tanA.z
  const rightZ = _tanA.x
  const swirlWeave =
    fish.laneOffsetM + Math.sin(elapsed * 1.45 + fish.seed * 0.7) * laneAmp
  const depthWave =
    fish.depthOffsetM + Math.sin(elapsed * 1.85 + fish.seed * 1.1) * 0.018

  const rawY = _posB.y + depthWave
  fish.x = _posB.x + rightX * swirlWeave
  fish.z = _posB.z + rightZ * swirlWeave
  fish.y =
    params.waterCeilingY !== undefined ? Math.min(params.waterCeilingY - 0.04, rawY) : rawY

  const targetYaw = Math.atan2(_tanA.x, _tanA.z)
  fish.yawRad = faunaExpDampAngle(fish.yawRad, targetYaw, 8.0, safeDt)
  fish.rollRad = faunaExpDamp(
    fish.rollRad,
    faunaClamp(-curv * fish.speedMps * 0.45, -0.26, 0.26),
    7.0,
    safeDt,
  )
}

export function stepBurstAndCoastFishZeroGC(
  school: readonly BurstAndCoastFishMemberState[],
  params: BurstAndCoastFishStepParams,
): void {
  for (let i = 0; i < school.length; i++) {
    stepSingleBurstAndCoastFishZeroGC(school[i], params)
  }
}

// ============================================================================
// 7. 3D Lissajous Meadow Flight & Wildflower Landing Butterfly Controller
// ============================================================================

export interface FlowerHopButterflyStepParams {
  dt: number
  elapsed: number
  centerX: number
  centerZ: number
  heightRangeM?: [number, number]
  getGroundY?: (x: number, z: number) => number
  windInfluence?: number
}

export function createFlowerHopButterflyMemberState(options: {
  centerXZ?: [number, number]
  radiusM?: number
  heightRangeM?: [number, number]
  getGroundY?: (x: number, z: number) => number
  seed?: number
} = {}): FlowerHopButterflyMemberState {
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const radiusM = options.radiusM ?? 1.45
  const [minH, maxH] = options.heightRangeM ?? [0.42, 1.48]
  const seed = options.seed ?? 1207
  const getY = options.getGroundY ?? (() => 0)

  const p0 = faunaSeededUnit(seed, 3) * FAUNA_TWO_PI
  const rx = (0.45 + faunaSeededUnit(seed, 7) * 0.55) * radiusM
  const rz = (0.45 + faunaSeededUnit(seed, 11) * 0.55) * radiusM
  const x0 = cx + Math.sin(p0) * rx
  const z0 = cz + Math.sin(p0 * 1.5 + 0.8) * rz
  const y0 = getY(x0, z0) + 0.5 * (minH + maxH)

  const perchAng = faunaSeededUnit(seed, 29) * FAUNA_TWO_PI
  const perchR = (0.2 + faunaSeededUnit(seed, 37) * 0.65) * radiusM

  return {
    x: x0,
    y: y0,
    z: z0,
    prevX: x0,
    prevZ: z0,
    yawRad: p0,
    pitchRad: -0.12,
    rollRad: 0,
    isPerchedBasking: false,
    glideFactor: 0,
    flapHz: 10.2 + faunaSeededUnit(seed, 19) * 3.4,
    cycleTimerSec: faunaSeededUnit(seed, 23) * 5.5,
    flightDurationSec: 5.5 + faunaSeededUnit(seed, 41) * 3.5,
    perchDurationSec: 1.8 + faunaSeededUnit(seed, 47) * 1.3,
    perchX: cx + Math.cos(perchAng) * perchR,
    perchZ: cz + Math.sin(perchAng) * perchR,
    perchHeightM: 0.14 + faunaSeededUnit(seed, 53) * 0.18,
    freqX: 0.42 + faunaSeededUnit(seed, 59) * 0.34,
    freqY: 1.15 + faunaSeededUnit(seed, 61) * 0.65,
    freqZ: 0.64 + faunaSeededUnit(seed, 67) * 0.42,
    radX: rx,
    radZ: rz,
    phaseOffset: p0,
    seed,
  }
}

/**
 * Steps a swallowtail butterfly through buoyant 3D Lissajous meadow orbits punctuated by
 * gentle wildflower landings & slow sunlit wing-basking pauses. Zero heap allocations.
 */
export function stepSingleFlowerHopButterflyZeroGC(
  bf: FlowerHopButterflyMemberState,
  params: FlowerHopButterflyStepParams,
): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const minH = params.heightRangeM ? params.heightRangeM[0] : 0.42
  const maxH = params.heightRangeM ? params.heightRangeM[1] : 1.48
  const midH = 0.5 * (minH + maxH)
  const halfSpanH = 0.5 * (maxH - minH)
  const getY = params.getGroundY
  const windScale = params.windInfluence ?? 0.14

  bf.cycleTimerSec += safeDt
  const totalCycle = bf.flightDurationSec + bf.perchDurationSec
  if (bf.cycleTimerSec >= totalCycle) {
    bf.cycleTimerSec -= totalCycle
    const salt = Math.floor(elapsed * 1.7) + 13
    const ang = faunaSeededUnit(bf.seed, salt) * FAUNA_TWO_PI
    const r = (0.2 + faunaSeededUnit(bf.seed, salt + 5) * 0.7) * Math.max(bf.radX, bf.radZ)
    bf.perchX = params.centerX + Math.cos(ang) * r
    bf.perchZ = params.centerZ + Math.sin(ang) * r
  }

  const p = bf.phaseOffset
  const windPush = sampleTravelingWindGust(bf.x, bf.z, elapsed) * windScale

  // Smooth Lissajous meadow target
  const lissX =
    params.centerX +
    Math.sin(elapsed * bf.freqX + p) * bf.radX +
    Math.cos(elapsed * bf.freqX * 0.5 - p) * bf.radX * 0.24 +
    windPush
  const lissZ =
    params.centerZ +
    Math.sin(elapsed * bf.freqZ + p * 1.7) * bf.radZ +
    windPush * 0.6
  const lissGroundY = getY ? getY(lissX, lissZ) : 0
  const lissY =
    lissGroundY +
    midH +
    Math.sin(elapsed * bf.freqY + p) * halfSpanH

  // Blend smoothly into wildflower perch during `[flightDurationSec - 0.65 .. totalCycle]`
  let perchBlend = 0.0
  const tInCycle = bf.cycleTimerSec
  if (tInCycle > bf.flightDurationSec - 0.65) {
    const intoPerch = (tInCycle - (bf.flightDurationSec - 0.65)) / 0.65
    const outOfPerch = (totalCycle - tInCycle) / 0.55
    const raw = Math.min(faunaClamp(intoPerch, 0, 1), faunaClamp(outOfPerch, 0, 1))
    perchBlend = raw * raw * (3.0 - 2.0 * raw)
  }

  bf.isPerchedBasking = perchBlend > 0.78
  const perchGroundY = getY ? getY(bf.perchX, bf.perchZ) : 0
  const perchY = perchGroundY + bf.perchHeightM

  bf.prevX = bf.x
  bf.prevZ = bf.z
  bf.x = lissX * (1.0 - perchBlend) + bf.perchX * perchBlend
  bf.z = lissZ * (1.0 - perchBlend) + bf.perchZ * perchBlend
  bf.y = lissY * (1.0 - perchBlend) + perchY * perchBlend

  // Brief sunlit glide windows during active meadow flight
  const glideWave = 0.5 + 0.5 * Math.sin(elapsed * 1.35 + p)
  bf.glideFactor = glideWave < 0.22 && !bf.isPerchedBasking ? 1.0 - glideWave / 0.22 : 0.0

  const vx = bf.x - bf.prevX
  const vz = bf.z - bf.prevZ
  if (!bf.isPerchedBasking && vx * vx + vz * vz > 1e-7) {
    bf.yawRad = faunaExpDampAngle(bf.yawRad, Math.atan2(vx, vz), 8.5, safeDt)
  }
  bf.pitchRad =
    (-0.15 + Math.sin(elapsed * 3.8 + p) * 0.08) * (1.0 - perchBlend) - 0.06 * perchBlend
  bf.rollRad = Math.sin(elapsed * 2.4 + p) * 0.14 * (1.0 - perchBlend)
}

export function stepFlowerHopButterflyZeroGC(
  swarm: readonly FlowerHopButterflyMemberState[],
  params: FlowerHopButterflyStepParams,
): void {
  for (let i = 0; i < swarm.length; i++) {
    stepSingleFlowerHopButterflyZeroGC(swarm[i], params)
  }
}
