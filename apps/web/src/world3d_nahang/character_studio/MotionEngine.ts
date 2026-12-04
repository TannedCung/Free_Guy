/**
 * Na Hang Studio Ghibli 3D Character Studio — Biomechanical Locomotion, Analytical 2-Bone Leg IK,
 * 4-Phase Heel-Toe Foot Roll, Terrain/Turn Adaptation, 2nd-Order Cloth/Hair Spring-Damper,
 * Articulated Finger Grip & Cultural Craft/Social Choreography Engine (`MotionEngine.ts`).
 *
 * Strict runtime invariants:
 *  - 100% ZERO heap allocations per frame inside `solveCharacterMotionZeroGC`,
 *    `animateGhibliCharacterWalkZeroGC`, and `applyHandGripPoseZeroGC`.
 *  - Exact 3D `XYZ` Euler plantar sole grounding: across rest (`gaitBlend = 0`), stroll/walk
 *    (`gaitBlend = 0..1, runBlend = 0`), jog/sprint (`runBlend = 0..1`), slopes, stairs, and
 *    standing craft poses, the planted stance foot sole stays flush on `y = 0.000m` with zero
 *    floor penetration and zero floating.
 *  - Full backward compatibility with `BuiltGhibliCharacterRig` & `GhibliWalkAnimParams`.
 */
import * as THREE from 'three'
import {
  TWO_PI,
  expDamp,
  seededUnit,
  type BuiltGhibliCharacterRig,
  type CharacterActivityPose,
  type GhibliWalkAnimParams,
  type HandGripMode,
  type StudioCharacterRig,
  type StudioMotionParams,
} from './CharacterStudioContracts'

// ============================================================================
// 1. Module-Scope Zero-GC Scalar Scratch Registers & Math Primitives
// ============================================================================

let _ikHipRx = 0
let _ikKneeRx = 0

let _legHipRxL = 0
let _legKneeRxL = 0
let _legAnkleRxL = 0
let _legHeelRxL = 0
let _legToeRxL = 0
let _stanceWeightL = 1

let _legHipRxR = 0
let _legKneeRxR = 0
let _legAnkleRxR = 0
let _legHeelRxR = 0
let _legToeRxR = 0
let _stanceWeightR = 1

let _xformX = 0
let _xformY = 0
let _xformZ = 0

let _springOutPos = 0
let _springOutVel = 0

let _actLumbarRx = 0
let _actLumbarRy = 0
let _actLumbarRz = 0
let _actThoracicRx = 0
let _actThoracicRy = 0
let _actThoracicRz = 0
let _actHeadRx = 0
let _actHeadRy = 0
let _actHeadRz = 0
let _actJawRx = 0
let _actBrowTilt = 0

let _actShLRx = 0
let _actShLRy = 0
let _actShLRz = 0
let _actElLRx = 0
let _actWrLRx = 0
let _actWrLRy = 0
let _actWrLRz = 0

let _actShRRx = 0
let _actShRRy = 0
let _actShRRz = 0
let _actElRRx = 0
let _actWrRRx = 0
let _actWrRRy = 0
let _actWrRRz = 0

let _actGripL: HandGripMode = 'relaxed_open'
let _actGripR: HandGripMode = 'relaxed_open'
let _actFlexMod = 0

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function finiteOr(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? v : fallback
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0
  if (Math.abs(denom) < 1e-6) return x >= edge1 ? 1 : 0
  const t = clamp01((x - edge0) / denom)
  return t * t * (3.0 - 2.0 * t)
}

function dampOrSnap(current: number, target: number, stiffness: number, dt: number): number {
  if (dt <= 1e-6) return target
  return expDamp(current, target, stiffness, dt)
}

/**
 * Unconditionally stable implicit-Euler 2nd-order harmonic spring-damper integrator.
 * Produces genuine inertia, phase lag, and underdamped Ghibli follow-through (`zeta < 1`)
 * while remaining 100% stable for any frame delta `dt` with zero heap allocations.
 */
function stepSpringDamperZeroGC(
  pos: number,
  vel: number,
  target: number,
  omega: number,
  zeta: number,
  dt: number,
  minBound: number,
  maxBound: number,
): void {
  if (dt <= 1e-6) {
    _springOutPos = clamp(target, minBound, maxBound)
    _springOutVel = 0
    return
  }

  const steps = dt > 0.034 ? 2 : 1
  const h = dt / steps
  const w2 = omega * omega
  const denom = 1.0 + 2.0 * zeta * omega * h + w2 * h * h

  let x = pos
  let v = vel
  for (let i = 0; i < steps; i++) {
    v = (v + w2 * (target - x) * h) / denom
    x = x + v * h
    if (x < minBound) {
      x = minBound
      if (v < 0) v *= -0.18
    } else if (x > maxBound) {
      x = maxBound
      if (v > 0) v *= -0.18
    }
  }

  _springOutPos = x
  _springOutVel = v
}

/**
 * Exact Three.js `Euler('XYZ')` local-to-parent point transformation (`R = Rx * Ry * Rz`, plus translation).
 * Matches `THREE.Object3D.updateMatrix()` to machine precision (`1e-16`) with zero object allocations.
 */
function transformPointEulerXYZZeroGC(
  px: number,
  py: number,
  pz: number,
  rx: number,
  ry: number,
  rz: number,
  tx: number,
  ty: number,
  tz: number,
): void {
  const cz = Math.cos(rz)
  const sz = Math.sin(rz)
  const x1 = px * cz - py * sz
  const y1 = px * sz + py * cz
  const z1 = pz

  const cy = Math.cos(ry)
  const sy = Math.sin(ry)
  const x2 = x1 * cy + z1 * sy
  const y2 = y1
  const z2 = -x1 * sy + z1 * cy

  const cx = Math.cos(rx)
  const sx = Math.sin(rx)
  _xformX = x2 + tx
  _xformY = y2 * cx - z2 * sx + ty
  _xformZ = y2 * sx + z2 * cx + tz
}

export function isStudioCharacterRig(
  rig: BuiltGhibliCharacterRig | StudioCharacterRig,
): rig is StudioCharacterRig {
  return 'thoracicGroup' in rig && rig.thoracicGroup !== undefined
}

// ============================================================================
// 2. Blinking, Saccadic Eye Movement & Articulated Hand Grip Solver
// ============================================================================

/**
 * Natural periodic eyelid blink (`0.14s` smooth close-open every `3.1s–5.4s` offset by seed,
 * with an occasional quick double-blink every 3rd cycle). Zero heap allocations.
 */
function sampleOrganicBlinkClosureZeroGC(elapsedSec: number, seed: number, sideLagSec: number): number {
  const period = 3.1 + seededUnit(seed, 11.3) * 2.3
  const phaseTime = Math.max(0, elapsedSec - sideLagSec) + seededUnit(seed, 29.7) * period
  const cycleIndex = Math.floor(phaseTime / period)
  const localT = phaseTime - cycleIndex * period
  const dur = 0.14

  let closure = 0.0
  if (localT >= 0.0 && localT < dur) {
    closure = Math.sin((localT / dur) * Math.PI)
  } else if (cycleIndex % 3 === 1 && localT >= 0.21 && localT < 0.21 + dur * 0.9) {
    closure = Math.sin(((localT - 0.21) / (dur * 0.9)) * Math.PI) * 0.92
  }
  return closure
}

function applySingleHandGripZeroGC(
  sideSign: -1 | 1,
  thumbPivot: THREE.Group,
  fingersPivot: THREE.Group,
  mode: HandGripMode,
  flexMod: number,
): void {
  const fm = clamp(flexMod, -1, 1)
  switch (mode) {
    case 'cylindrical_grip':
      fingersPivot.rotation.set(-1.18 - fm * 0.14, 0, 0)
      thumbPivot.rotation.set(-0.62 - fm * 0.08, sideSign * 0.28, sideSign * (0.52 + fm * 0.05))
      break
    case 'pinch_delicate':
      fingersPivot.rotation.set(-0.72 - fm * 0.16, 0, sideSign * 0.08)
      thumbPivot.rotation.set(-0.54 - fm * 0.12, sideSign * 0.22, sideSign * (0.46 + fm * 0.06))
      break
    case 'tray_palm_up':
      fingersPivot.rotation.set(-0.18 - fm * 0.05, 0, 0)
      thumbPivot.rotation.set(-0.14, 0, sideSign * (0.16 + fm * 0.03))
      break
    case 'flute_fingered': {
      // Melodic highland flute trill across finger cluster & thumb support
      const trill = sideSign < 0 ? fm * 0.22 : -fm * 0.24
      fingersPivot.rotation.set(-0.56 + trill, 0, sideSign * (fm * 0.04))
      thumbPivot.rotation.set(-0.38, sideSign * 0.18, sideSign * 0.34)
      break
    }
    case 'lute_neck_pluck': {
      // Left (-1) frets & slides softly; Right (+1) plucks & flicks strings
      const pulse = sideSign > 0 ? fm * 0.28 : -fm * 0.14
      fingersPivot.rotation.set(-0.82 + pulse, 0, sideSign * 0.06)
      thumbPivot.rotation.set(-0.44 + pulse * 0.35, sideSign * 0.2, sideSign * 0.38)
      break
    }
    case 'relaxed_open':
    default:
      fingersPivot.rotation.set(-0.28 - fm * 0.1, 0, 0)
      thumbPivot.rotation.set(-0.18 - fm * 0.05, sideSign * 0.08, sideSign * 0.22)
      break
  }
}

/**
 * Applies zero-GC bilateral articulated thumb & 4-finger cluster poses for all `HandGripMode`s,
 * modulated continuously by `flexMod` (`-1..+1`) for musical trills, plucking, brushstrokes,
 * and natural breathing curl.
 */
export function applyHandGripPoseZeroGC(
  rig: StudioCharacterRig,
  gripL: HandGripMode,
  gripR: HandGripMode,
  flexMod = 0,
): void {
  rig.state.gripModeL = gripL
  rig.state.gripModeR = gripR
  applySingleHandGripZeroGC(-1, rig.thumbPivotL, rig.fingersPivotL, gripL, flexMod)
  applySingleHandGripZeroGC(1, rig.thumbPivotR, rig.fingersPivotR, gripR, flexMod)
}

// ============================================================================
// 3. Analytical 2-Bone Sagittal Leg IK + 4-Phase Foot Roll + Exact 3D Grounding
// ============================================================================

/**
 * Closed-form Law-of-Cosines 2-bone sagittal leg IK (`hip -> knee -> ankle`).
 *
 * Coordinate convention:
 *  - Downward-hanging thigh (`L1`) and shin (`L2`) along `-Y`, character facing `+Z`.
 *  - `hipRx < 0` swings thigh forward (`+Z`); `kneeRx >= 0` bends shin backward (`-Z`, never hyperextending).
 *  - Soft reach cap (`0.9965 * (L1 + L2)`) preserves natural physiological knee softness and eliminates IK pop.
 */
function solveSagittalTwoBoneLegIKZeroGC(
  L1: number,
  L2: number,
  targetAnkleY: number,
  targetAnkleZ: number,
): void {
  const maxReach = (L1 + L2) * 0.9965
  const minReach = Math.abs(L1 - L2) + 1e-4
  const rawDist = Math.hypot(targetAnkleY, targetAnkleZ)

  let yt = targetAnkleY
  let zt = targetAnkleZ
  let d = rawDist
  if (rawDist > maxReach && rawDist > 1e-6) {
    const s = maxReach / rawDist
    yt *= s
    zt *= s
    d = maxReach
  } else if (rawDist < minReach) {
    if (rawDist > 1e-6) {
      const s = minReach / rawDist
      yt *= s
      zt *= s
    } else {
      yt = -minReach
      zt = 0
    }
    d = minReach
  }

  const cosKnee = clamp((d * d - L1 * L1 - L2 * L2) / (2.0 * L1 * L2), -1.0, 1.0)
  const kneeRx = Math.acos(cosKnee)
  const psi = Math.atan2(-zt, -yt)
  const beta = Math.atan2(L2 * Math.sin(kneeRx), L1 + L2 * Math.cos(kneeRx))

  _ikHipRx = psi - beta
  _ikKneeRx = kneeRx
}

/**
 * Solves asymmetric human stance/swing kinematics (`~60%` stance / `~40%` swing in walk,
 * transitioning smoothly to `~45%` stance / `~55%` swing in sprint) with:
 *  - 4-Phase Foot Roll (`heel-strike` dorsiflexion -> `loading flat-foot` knee cushion ->
 *    `mid-stance` vault -> `heel-lift` around `ballToePivot` with flat forefoot -> `toe-off` -> `swing` clearance)
 *  - Analytical 2-Bone Sagittal Leg IK (`hipRx`, `kneeRx`, `ankleRx`, `heelRx`, `toeRx`).
 */
function solveSingleLegBiomechanicsZeroGC(
  rig: StudioCharacterRig,
  cycleU: number,
  gb: number,
  rb: number,
  pelvisRx: number,
  slopeRad: number,
  footOffsetY: number,
  nominalHipY: number,
  isLeft: boolean,
): void {
  const L1 = rig.thighLen
  const L2 = rig.shinLen
  const legBoneSum = L1 + L2
  const ankleH = rig.ankleHeight
  const heelOffZ = rig.heelOffsetZ
  const ballSpanZ = rig.ballOffsetZ - rig.heelOffsetZ
  const rearSpanZ = rig.shoeHeelZ - rig.heelOffsetZ
  const toeSpanZ = rig.shoeToeZ - rig.ballOffsetZ

  const stanceFrac = 0.6 - 0.14 * rb
  const slopeStrideMul = clamp(1.0 - Math.abs(slopeRad) * 0.28, 0.76, 1.04)
  const halfStrideZ = (0.285 + 0.175 * rb) * legBoneSum * slopeStrideMul * gb

  const strikeDorsiflex = (0.23 - 0.09 * rb) * gb
  const liftPlantarflex = (0.37 + 0.21 * rb) * gb

  let hindfootWorldPitch = 0
  let toeLocalRx = 0
  let footClearanceY = 0
  let stanceCushionDrop = 0
  let anchorFootZ = 0
  let stanceWeight = 1.0

  if (gb < 1e-4) {
    hindfootWorldPitch = 0
    toeLocalRx = 0
    footClearanceY = 0
    anchorFootZ = 0
    stanceWeight = 1.0
  } else if (cycleU < stanceFrac) {
    // ------------------------------------------------------------------------
    // STANCE PHASE (`s` in `[0, 1]`): foot sole remains glued to `y = 0.000m`
    // ------------------------------------------------------------------------
    const s = cycleU / stanceFrac
    stanceWeight = s < 0.86 ? 1.0 : 1.0 - smoothstep(0.86, 1.0, s)

    // Smooth constant-speed sweep from front heel-strike (`+halfStrideZ`) to rear push-off (`-halfStrideZ`)
    const linZ = 1.0 - 2.0 * s
    const cosZ = Math.cos(s * Math.PI)
    anchorFootZ = halfStrideZ * (0.78 * linZ + 0.22 * cosZ)

    // Phase 1 (`0..0.18`): Heel-strike dorsiflexion rolling down onto flat foot
    if (s < 0.18) {
      const rollIn = 1.0 - smoothstep(0.0, 0.18, s)
      hindfootWorldPitch = -strikeDorsiflex * rollIn
      toeLocalRx = -0.055 * gb * rollIn
    } else if (s < 0.52) {
      // Phase 2 (`0.18..0.52`): Loading response & mid-stance 100% flat-foot contact
      hindfootWorldPitch = 0
      toeLocalRx = 0
    } else {
      // Phase 3 (`0.52..0.88`): Heel peels upward around `ballToePivot` while forefoot stays flat (`a5 = 0`)
      // Phase 4 (`0.88..1.00`): Pre-swing toe push-off release
      const liftT = smoothstep(0.52, 0.92, s)
      hindfootWorldPitch = liftPlantarflex * liftT
      const pushRelease = s > 0.86 ? smoothstep(0.86, 1.0, s) * 0.28 : 0.0
      toeLocalRx = -hindfootWorldPitch * (1.0 - pushRelease)
    }

    // Loading-response knee shock absorption (`s ~ 0.18`), deeper on downhill & during running
    if (s < 0.54) {
      const loadEnv = Math.sin((s / 0.54) * Math.PI)
      const downhillShock = Math.max(0, -slopeRad) * 0.085 * legBoneSum
      stanceCushionDrop = ((0.018 + 0.044 * rb) * legBoneSum + downhillShock) * loadEnv * gb
    }

    footClearanceY = 0.0
  } else {
    // ------------------------------------------------------------------------
    // SWING PHASE (`w` in `[0, 1)`): dorsiflexed toe clearance & knee drive
    // ------------------------------------------------------------------------
    const w = (cycleU - stanceFrac) / (1.0 - stanceFrac)
    stanceWeight = 0.0

    // Forward swing progression with energetic mid-swing knee drive
    const swingEase = w * w * (3.0 - 2.0 * w)
    const driveBoost = Math.sin(w * Math.PI) * (0.06 + 0.11 * rb) * halfStrideZ
    anchorFootZ = -halfStrideZ + 2.0 * halfStrideZ * swingEase + driveBoost

    // Smooth hindfoot transition: push-off plantarflexion -> mid-swing dorsiflexion -> heel-strike poise
    const midSwingDorsi = -(0.19 + 0.06 * rb) * gb
    if (w < 0.44) {
      const t1 = smoothstep(0.0, 0.44, w)
      hindfootWorldPitch = liftPlantarflex * (1.0 - t1) + midSwingDorsi * t1
      const toeT = 1.0 - t1
      toeLocalRx = -liftPlantarflex * 0.72 * toeT - 0.05 * gb * t1
    } else {
      const t2 = smoothstep(0.44, 1.0, w)
      hindfootWorldPitch = midSwingDorsi * (1.0 - t2) - strikeDorsiflex * t2
      toeLocalRx = -0.05 * gb * (1.0 - t2) - 0.055 * gb * t2
    }

    // Positive-definite ground clearance envelope (`> 0` across entire swing `w in (0, 1)`)
    const uphillLift = Math.max(0, slopeRad) * 0.14 * legBoneSum
    const peakClearance = ((0.082 + 0.148 * rb) * legBoneSum + uphillLift) * gb
    const sinW = Math.sin(w * Math.PI)
    // Early-swing extra lift bias ensures toes clear ground immediately after toe-off
    const earlyLiftBias = Math.sin(Math.min(1.0, w * 1.45) * Math.PI) * 0.22
    footClearanceY = peakClearance * clamp01(sinW * 0.88 + earlyLiftBias)
  }

  // Split total hindfoot world pitch harmoniously across biological ankle (68%) & heel rocker (32%)
  const a4 = hindfootWorldPitch
  const a3 = a4 * 0.68
  const heelRx = a4 - a3
  const a5 = a4 + toeLocalRx

  // Exact sagittal offset from `ankle` down to the lowest plantar point of the split shoe at `(a3, a4, a5)`
  const cosA3 = Math.cos(a3)
  const sinA3 = Math.sin(a3)
  const cosA4 = Math.cos(a4)
  const sinA4 = Math.sin(a4)
  const cosA5 = Math.cos(a5)
  const sinA5 = Math.sin(a5)

  const isEmbroideredSlipper =
    rig.attireStyle === 'tay_cham_indigo_tunic' ||
    rig.attireStyle === 'dao_do_ceremonial_tunic' ||
    rig.attireStyle === 'dao_shaman_ritual_robe'
  const rearBevelY = 0.0052 * rig.heightM
  const toeTipBevelY = isEmbroideredSlipper ? ankleH * 0.25 : 0.003 * rig.heightM

  const yHeelPivRelAnkle = -ankleH * cosA3 - heelOffZ * sinA3
  const zHeelPivRelAnkle = -ankleH * sinA3 + heelOffZ * cosA3

  const yHeelBackRelAnkle = yHeelPivRelAnkle + rearBevelY * cosA4 - rearSpanZ * sinA4
  const yBallPivRelAnkle = yHeelPivRelAnkle - (ballSpanZ + 0.009 * rig.heightM) * sinA4
  const zBallPivRelAnkle = zHeelPivRelAnkle + ballSpanZ * cosA4
  const yForeBackRelAnkle = yHeelPivRelAnkle - ballSpanZ * sinA4 - -0.009 * rig.heightM * sinA5
  const yForeFlatRelAnkle = yHeelPivRelAnkle - ballSpanZ * sinA4 - toeSpanZ * 0.65 * sinA5
  const yToeTipRelAnkle =
    yHeelPivRelAnkle - ballSpanZ * sinA4 + toeTipBevelY * cosA5 - toeSpanZ * sinA5

  let minSoleRelAnkle = yHeelPivRelAnkle
  if (yHeelBackRelAnkle < minSoleRelAnkle) minSoleRelAnkle = yHeelBackRelAnkle
  if (yBallPivRelAnkle < minSoleRelAnkle) minSoleRelAnkle = yBallPivRelAnkle
  if (yForeBackRelAnkle < minSoleRelAnkle) minSoleRelAnkle = yForeBackRelAnkle
  if (yForeFlatRelAnkle < minSoleRelAnkle) minSoleRelAnkle = yForeFlatRelAnkle
  if (yToeTipRelAnkle < minSoleRelAnkle) minSoleRelAnkle = yToeTipRelAnkle

  // Blend horizontal reference from `heelPivot` (early stance) to `ballToePivot` (late stance) so planted foot never skates
  const contactBlendToBall = cycleU < stanceFrac ? smoothstep(0.18, 0.56, cycleU / stanceFrac) : 0.35
  const zContactRelAnkle =
    zHeelPivRelAnkle * (1.0 - contactBlendToBall) + zBallPivRelAnkle * contactBlendToBall

  const effectiveHipHeight = nominalHipY - stanceCushionDrop
  const worldAnkleTargetY = footOffsetY + footClearanceY - effectiveHipHeight - minSoleRelAnkle
  const worldAnkleTargetZ = anchorFootZ - zContactRelAnkle

  solveSagittalTwoBoneLegIKZeroGC(L1, L2, worldAnkleTargetY, worldAnkleTargetZ)

  // Convert world-space thigh pitch `_ikHipRx` into pelvis-local `hip.rotation.x`
  const hipRx = _ikHipRx - pelvisRx
  const kneeRx = _ikKneeRx
  const ankleRx = a3 - (_ikHipRx + kneeRx)

  if (isLeft) {
    _legHipRxL = hipRx
    _legKneeRxL = kneeRx
    _legAnkleRxL = ankleRx
    _legHeelRxL = heelRx
    _legToeRxL = toeLocalRx
    _stanceWeightL = stanceWeight
  } else {
    _legHipRxR = hipRx
    _legKneeRxR = kneeRx
    _legAnkleRxR = ankleRx
    _legHeelRxR = heelRx
    _legToeRxR = toeLocalRx
    _stanceWeightR = stanceWeight
  }
}

/**
 * Evaluates the exact 3D `bodyGroup`-space minimum plantar `Y` of a `StudioCharacterRig` leg
 * across 10 sculpted sole perimeter points (heel bevel, heel pivot, ball hinge, metatarsal pad,
 * and toe-spring tip, left & right edges) through the full 6-group `Euler('XYZ')` chain.
 */
function computeSingleFootMinYRelPelvisOriginZeroGC(
  rig: StudioCharacterRig,
  hip: THREE.Group,
  knee: THREE.Group,
  ankle: THREE.Group,
  heelPivot: THREE.Group,
  ballToePivot: THREE.Group,
  soleLocalY: number,
): number {
  const footW = rig.footHalfW * 1.04
  const ankleH = rig.ankleHeight
  const rearSpanZ = rig.shoeHeelZ - rig.heelOffsetZ
  const ballSpanZ = rig.ballOffsetZ - rig.heelOffsetZ
  const toeSpanZ = rig.shoeToeZ - rig.ballOffsetZ
  const isEmbroideredSlipper =
    rig.attireStyle === 'tay_cham_indigo_tunic' ||
    rig.attireStyle === 'dao_do_ceremonial_tunic' ||
    rig.attireStyle === 'dao_shaman_ritual_robe'
  const rearBevelY = 0.0052 * rig.heightM
  const toeTipBevelY = isEmbroideredSlipper ? ankleH * 0.25 : 0.003 * rig.heightM

  const pelRx = rig.pelvisGroup.rotation.x
  const pelRy = rig.pelvisGroup.rotation.y
  const pelRz = rig.pelvisGroup.rotation.z
  const pelTx = rig.pelvisGroup.position.x
  const pelTz = rig.pelvisGroup.position.z

  const hipRx = hip.rotation.x
  const hipRy = hip.rotation.y
  const hipRz = hip.rotation.z
  const hipTx = hip.position.x
  const hipTy = hip.position.y
  const hipTz = hip.position.z

  const kneeRx = knee.rotation.x
  const kneeRy = knee.rotation.y
  const kneeRz = knee.rotation.z
  const kneeTx = knee.position.x
  const kneeTy = knee.position.y
  const kneeTz = knee.position.z

  const ankRx = ankle.rotation.x
  const ankRy = ankle.rotation.y
  const ankRz = ankle.rotation.z
  const ankTx = ankle.position.x
  const ankTy = ankle.position.y
  const ankTz = ankle.position.z

  const heelRx = heelPivot.rotation.x
  const heelRy = heelPivot.rotation.y
  const heelRz = heelPivot.rotation.z
  const heelTx = heelPivot.position.x
  const heelTy = heelPivot.position.y
  const heelTz = heelPivot.position.z

  const toeRx = ballToePivot.rotation.x
  const toeRy = ballToePivot.rotation.y
  const toeRz = ballToePivot.rotation.z
  const toeTx = ballToePivot.position.x
  const toeTy = ballToePivot.position.y
  const toeTz = ballToePivot.position.z

  let minY = Infinity

  // Helper pass 1: 6 rear/midfoot sole points defined in `heelPivot` local space (`k = 0..5`)
  for (let k = 0; k < 6; k++) {
    const side = k % 2 === 0 ? -1 : 1
    let lx: number
    let ly: number
    let lz: number
    if (k < 2) {
      lx = side * footW * 0.78
      ly = soleLocalY + rearBevelY
      lz = rearSpanZ
    } else if (k < 4) {
      lx = side * footW * 0.88
      ly = soleLocalY
      lz = 0
    } else {
      lx = side * footW * 0.98
      ly = soleLocalY
      lz = ballSpanZ + 0.009 * rig.heightM
    }

    transformPointEulerXYZZeroGC(lx, ly, lz, heelRx, heelRy, heelRz, heelTx, heelTy, heelTz)
    transformPointEulerXYZZeroGC(_xformX, _xformY, _xformZ, ankRx, ankRy, ankRz, ankTx, ankTy, ankTz)
    transformPointEulerXYZZeroGC(_xformX, _xformY, _xformZ, kneeRx, kneeRy, kneeRz, kneeTx, kneeTy, kneeTz)
    transformPointEulerXYZZeroGC(_xformX, _xformY, _xformZ, hipRx, hipRy, hipRz, hipTx, hipTy, hipTz)
    transformPointEulerXYZZeroGC(_xformX, _xformY, _xformZ, pelRx, pelRy, pelRz, pelTx, 0, pelTz)
    if (_xformY < minY) minY = _xformY
  }

  // Helper pass 2: 6 forefoot/toe sole points defined in `ballToePivot` local space (`k = 0..5`)
  for (let k = 0; k < 6; k++) {
    const side = k % 2 === 0 ? -1 : 1
    let lx: number
    let ly: number
    let lz: number
    if (k < 2) {
      lx = side * footW * 0.96
      ly = soleLocalY
      lz = -0.009 * rig.heightM
    } else if (k < 4) {
      lx = side * footW * 0.84
      ly = soleLocalY
      lz = toeSpanZ * 0.65
    } else {
      lx = side * footW * 0.56
      ly = soleLocalY + toeTipBevelY
      lz = toeSpanZ
    }

    transformPointEulerXYZZeroGC(lx, ly, lz, toeRx, toeRy, toeRz, toeTx, toeTy, toeTz)
    transformPointEulerXYZZeroGC(_xformX, _xformY, _xformZ, heelRx, heelRy, heelRz, heelTx, heelTy, heelTz)
    transformPointEulerXYZZeroGC(_xformX, _xformY, _xformZ, ankRx, ankRy, ankRz, ankTx, ankTy, ankTz)
    transformPointEulerXYZZeroGC(_xformX, _xformY, _xformZ, kneeRx, kneeRy, kneeRz, kneeTx, kneeTy, kneeTz)
    transformPointEulerXYZZeroGC(_xformX, _xformY, _xformZ, hipRx, hipRy, hipRz, hipTx, hipTy, hipTz)
    transformPointEulerXYZZeroGC(_xformX, _xformY, _xformZ, pelRx, pelRy, pelRz, pelTx, 0, pelTz)
    if (_xformY < minY) minY = _xformY
  }

  return minY
}

// ============================================================================
// 4. Expressive Social & Cultural Craft Activity Choreography Solver
// ============================================================================

function evaluateActivityChoreographyZeroGC(
  rig: StudioCharacterRig,
  pose: CharacterActivityPose,
  ph: number,
  elapsedSec: number,
  talkIntensity: number,
): void {
  const seed = rig.seed
  _actLumbarRx = 0
  _actLumbarRy = 0
  _actLumbarRz = 0
  _actThoracicRx = 0
  _actThoracicRy = 0
  _actThoracicRz = 0
  _actHeadRx = 0
  _actHeadRy = 0
  _actHeadRz = 0
  _actJawRx = 0
  _actBrowTilt = 0

  _actShLRx = rig.restShoulderLPitch
  _actShLRy = 0
  _actShLRz = rig.restShoulderLRoll
  _actElLRx = rig.restElbowLPitch
  _actWrLRx = 0
  _actWrLRy = 0
  _actWrLRz = 0

  _actShRRx = rig.restShoulderRPitch
  _actShRRy = 0
  _actShRRz = rig.restShoulderRRoll
  _actElRRx = rig.restElbowRPitch
  _actWrRRx = 0
  _actWrRRy = 0
  _actWrRRz = 0

  _actGripL = rig.state.gripModeL
  _actGripR = rig.state.gripModeR
  _actFlexMod = 0

  switch (pose) {
    case 'conversing': {
      // Natural syllable-cadence jaw motion with phrase breathing pauses & expressive hand gestures
      const phraseGate = clamp01(Math.sin(elapsedSec * 0.85 + seed * 0.47) * 1.35 + 0.35)
      const sylA = Math.max(0, Math.sin(elapsedSec * 13.4 + seed * 1.1))
      const sylB = Math.max(0, Math.sin(elapsedSec * 8.7 + seed * 2.3))
      _actJawRx = (0.04 + 0.17 * sylA * (0.55 + 0.45 * sylB)) * talkIntensity * phraseGate
      _actBrowTilt = 0.08 * phraseGate + 0.04 * Math.sin(ph * 0.9)

      const gestureA = Math.sin(ph * 0.95)
      const gestureB = Math.cos(ph * 0.72 + 0.6)
      _actLumbarRy = gestureA * 0.05
      _actThoracicRx = 0.03 + Math.sin(ph * 0.6) * 0.025
      _actThoracicRy = gestureA * 0.07
      _actHeadRx = -0.02 + Math.sin(ph * 1.4) * 0.055 * phraseGate
      _actHeadRy = gestureB * 0.14
      _actHeadRz = Math.sin(ph * 0.65) * 0.065

      if (rig.propPivotL.children.length === 0) {
        _actShLRx = -0.42 + gestureA * 0.16
        _actShLRz = -0.14 - Math.max(0, gestureB) * 0.12
        _actElLRx = -0.92 + gestureB * 0.22
        _actWrLRy = -0.35
        _actWrLRz = gestureA * 0.18
        _actGripL = 'relaxed_open'
      } else {
        _actGripL = rig.state.gripModeL
      }

      if (rig.heldProp === 'none' || rig.heldProp === 'shan_tea_gui_basket') {
        _actShRRx = -0.48 - gestureB * 0.18
        _actShRRz = 0.16 + Math.max(0, -gestureA) * 0.14
        _actElRRx = -0.98 - gestureA * 0.24
        _actWrRRy = 0.38
        _actWrRRz = -gestureB * 0.2
        _actGripR = 'relaxed_open'
      } else {
        _actGripR = rig.state.gripModeR
      }
      _actFlexMod = gestureA * 0.45
      break
    }

    case 'waving': {
      // Warm Studio Ghibli highland greeting wave — wave with free hand when right hand carries a prop
      const wave = Math.sin(ph * 2.6)
      const rightHandHoldsProp =
        rig.heldProp !== 'none' &&
        rig.heldProp !== 'shan_tea_gui_basket' &&
        rig.propPivotL.children.length === 0

      if (rightHandHoldsProp) {
        _actLumbarRz = 0.045
        _actThoracicRx = -0.03
        _actThoracicRz = 0.06 - wave * 0.025
        _actHeadRx = -0.04
        _actHeadRy = -0.08
        _actHeadRz = -0.09 - wave * 0.04
        _actBrowTilt = 0.12
        _actJawRx = 0.06

        _actShLRx = -2.18 + wave * 0.08
        _actShLRz = -0.42 - wave * 0.24
        _actElLRx = -0.68 + wave * 0.22
        _actWrLRz = -wave * 0.34

        _actShRRx = rig.restShoulderRPitch
        _actShRRz = rig.restShoulderRRoll
        _actElRRx = rig.restElbowRPitch
        _actWrRRz = 0
        _actGripL = 'relaxed_open'
        _actGripR = rig.state.gripModeR
      } else {
        _actLumbarRz = -0.045
        _actThoracicRx = -0.03
        _actThoracicRz = -0.06 + wave * 0.025
        _actHeadRx = -0.04
        _actHeadRy = 0.08
        _actHeadRz = 0.09 + wave * 0.04
        _actBrowTilt = 0.12
        _actJawRx = 0.06

        _actShRRx = -2.18 + wave * 0.08
        _actShRRz = 0.42 + wave * 0.24
        _actElRRx = -0.68 + wave * 0.22
        _actWrRRz = wave * 0.34
        _actShLRx = rig.propPivotL.children.length > 0 ? rig.restShoulderLPitch : -0.14
        _actShLRz = rig.propPivotL.children.length > 0 ? rig.restShoulderLRoll : -0.1
        _actElLRx = rig.propPivotL.children.length > 0 ? rig.restElbowLPitch : -0.28
        _actGripL = rig.propPivotL.children.length > 0 ? rig.state.gripModeL : 'relaxed_open'
        _actGripR = 'relaxed_open'
      }
      _actFlexMod = -0.45
      break
    }

    case 'inspecting_clipboard': {
      // EVN dam/spillway engineer reading gauge & taking notes on clipboard
      const scanCycle = Math.sin(ph * 0.55)
      const lookUpAtGauge = smoothstep(0.35, 0.85, scanCycle)
      const writeStroke = Math.sin(ph * 3.4) * (1.0 - lookUpAtGauge)

      _actLumbarRx = 0.05 * (1.0 - lookUpAtGauge)
      _actThoracicRx = 0.08 * (1.0 - lookUpAtGauge)
      _actThoracicRy = 0.06 * lookUpAtGauge
      _actHeadRx = 0.24 * (1.0 - lookUpAtGauge) - 0.08 * lookUpAtGauge
      _actHeadRy = -0.06 * (1.0 - lookUpAtGauge) + 0.18 * lookUpAtGauge
      _actBrowTilt = -0.08

      // Left hand holds clipboard/meter steady; Right hand jots notes or points to spillway gauge
      _actShLRx = -0.56
      _actShLRy = 0.18
      _actShLRz = -0.14
      _actElLRx = -1.08
      _actWrLRx = -0.12

      _actShRRx = -0.62 - 0.42 * lookUpAtGauge + writeStroke * 0.04
      _actShRRy = -0.22 * (1.0 - lookUpAtGauge)
      _actShRRz = 0.12
      _actElRRx = -1.14 + 0.58 * lookUpAtGauge + Math.cos(ph * 3.4) * 0.06 * (1.0 - lookUpAtGauge)
      _actWrRRz = writeStroke * 0.16
      _actGripL = 'cylindrical_grip'
      _actGripR = 'pinch_delicate'
      _actFlexMod = writeStroke * 0.5
      break
    }

    case 'serving_phin_coffee': {
      // La Cà Quán garden barista balancing wooden phin tray palm-up on right hand
      const sway = Math.sin(ph * 0.85)
      const offer = Math.max(0, Math.sin(ph * 0.55))
      _actThoracicRx = 0.04 + offer * 0.05
      _actThoracicRy = sway * 0.07
      _actHeadRx = 0.05 + offer * 0.06
      _actHeadRy = sway * 0.12
      _actBrowTilt = 0.09

      _actShRRx = -0.58 - offer * 0.12
      _actShRRy = -0.1
      _actShRRz = 0.14
      _actElRRx = -1.02 + offer * 0.14
      // Keep tray palm supinated and level with horizon
      _actWrRRx = -(_actShRRx + _actElRRx + Math.PI * 0.5) * 0.35
      _actWrRRy = 0.45

      _actShLRx = -0.44 + sway * 0.12
      _actShLRz = -0.16
      _actElLRx = -0.78 + sway * 0.15
      _actGripL = 'relaxed_open'
      _actGripR = 'tray_palm_up'
      _actFlexMod = sway * 0.2
      break
    }

    case 'fishing_trap': {
      // Sông Gâm river fisher lifting & inspecting woven bamboo `đó tre` fish trap
      const lift = Math.sin(ph * 0.78)
      const shake = Math.sin(ph * 3.1) * Math.max(0, lift)
      _actLumbarRx = 0.16 - lift * 0.08
      _actThoracicRx = 0.14 - lift * 0.06
      _actThoracicRy = Math.cos(ph * 0.78) * 0.09
      _actHeadRx = 0.2 - lift * 0.12
      _actHeadRy = shake * 0.08

      _actShRRx = -0.68 - lift * 0.28
      _actShRRz = 0.16
      _actElRRx = -0.84 - lift * 0.22 + shake * 0.06
      _actWrRRz = shake * 0.14

      _actShLRx = -0.64 - lift * 0.24
      _actShLRz = -0.18
      _actElLRx = -0.82 - lift * 0.2
      _actGripL = 'cylindrical_grip'
      _actGripR = 'cylindrical_grip'
      _actFlexMod = 0.35 + lift * 0.25
      break
    }

    case 'fishing_rod_cast': {
      // Serene river-bank bamboo rod angling: natural two-hand rod grip + periodic gentle mend/cast lift
      const breathBob = Math.sin(ph * 0.65)
      const castCycle = Math.sin(ph * 0.34)
      const mendLift = smoothstep(0.32, 0.94, castCycle)
      const tipSettle = Math.sin(ph * 1.35) * 0.025 * (1.0 - mendLift * 0.5)

      _actLumbarRx = 0.05 - mendLift * 0.045 + breathBob * 0.015
      _actLumbarRy = Math.sin(ph * 0.28) * 0.035
      _actThoracicRx = 0.07 - mendLift * 0.055 + breathBob * 0.02
      _actThoracicRy = -0.05 + mendLift * 0.045
      _actHeadRx = 0.08 - mendLift * 0.075 + Math.sin(ph * 0.46) * 0.025
      _actHeadRy = Math.sin(ph * 0.34) * 0.13
      _actHeadRz = Math.cos(ph * 0.29) * 0.025
      _actBrowTilt = 0.04

      // Right hand holds rattan palm grip wrap; gentle cast/mend elbow & wrist lift
      _actShRRx = -0.54 - mendLift * 0.19 + breathBob * 0.025
      _actShRRy = 0.08
      _actShRRz = -0.08
      _actElRRx = -0.68 - mendLift * 0.22 + tipSettle
      _actWrRRx = -mendLift * 0.14 + tipSettle * 0.5
      _actWrRRz = breathBob * 0.03

      // Left hand reaches forward-medially onto fore-grip wrap / line tending
      _actShLRx = -0.78 - mendLift * 0.17 + breathBob * 0.02
      _actShLRy = -0.14
      _actShLRz = 0.24
      _actElLRx = -0.58 - mendLift * 0.19 + tipSettle * 0.8
      _actWrLRx = -mendLift * 0.09
      _actWrLRz = -0.08

      _actGripL = 'cylindrical_grip'
      _actGripR = 'cylindrical_grip'
      _actFlexMod = 0.25 + mendLift * 0.45 + breathBob * 0.12
      break
    }

    case 'sketching_easel': {
      // Plein-air painter glancing between Na Hang limestone peaks & watercolor sketchbook
      const observeCycle = Math.sin(ph * 0.48)
      const lookingAtVista = smoothstep(0.38, 0.82, observeCycle)
      const brushSweepX = Math.sin(ph * 2.7) * (1.0 - lookingAtVista)
      const brushSweepY = Math.cos(ph * 2.1) * (1.0 - lookingAtVista)

      _actLumbarRx = 0.04 * (1.0 - lookingAtVista)
      _actThoracicRx = 0.07 * (1.0 - lookingAtVista) - 0.02 * lookingAtVista
      _actThoracicRy = -0.06 + 0.12 * lookingAtVista
      _actHeadRx = 0.22 * (1.0 - lookingAtVista) - 0.11 * lookingAtVista
      _actHeadRy = 0.16 * lookingAtVista + brushSweepX * 0.04
      _actHeadRz = -0.05 * lookingAtVista

      // Left hand cradles open watercolor pad; Right hand sweeps gouache brush
      _actShLRx = -0.52
      _actShLRy = 0.2
      _actShLRz = -0.14
      _actElLRx = -1.04

      _actShRRx = -0.58 + brushSweepY * 0.09 - 0.08 * lookingAtVista
      _actShRRy = -0.18 + brushSweepX * 0.12
      _actShRRz = 0.14
      _actElRRx = -1.06 + brushSweepY * 0.12
      _actWrRRx = brushSweepY * 0.18
      _actWrRRz = brushSweepX * 0.22
      _actGripL = 'cylindrical_grip'
      _actGripR = 'pinch_delicate'
      _actFlexMod = brushSweepX * 0.65
      break
    }

    case 'playing_flute': {
      // Transverse highland bamboo `sáo trúc` held to lips with melodic sway & finger trill
      const melody = Math.sin(ph * 0.76)
      const phrase = Math.sin(ph * 0.38 + 0.5)
      const trill = Math.sin(elapsedSec * 9.4 + seed) * 0.65 + Math.cos(elapsedSec * 14.2) * 0.35

      _actLumbarRz = melody * 0.045
      _actThoracicRx = -0.03 + phrase * 0.035
      _actThoracicRy = Math.cos(ph * 0.55) * 0.085
      _actThoracicRz = melody * 0.065
      _actHeadRx = -0.05 + Math.sin(ph * 1.52) * 0.045
      _actHeadRy = -0.1 + phrase * 0.06
      _actHeadRz = melody * 0.085
      _actBrowTilt = 0.06

      // Both hands raised to transverse flute extending right from embouchure
      _actShRRx = -0.88 + phrase * 0.04
      _actShRRy = -0.14
      _actShRRz = -0.24
      _actElRRx = -1.26
      _actWrRRz = trill * 0.05

      _actShLRx = -0.82 + phrase * 0.04
      _actShLRy = 0.34
      _actShLRz = 0.28
      _actElLRx = -1.18
      _actWrLRz = -trill * 0.05

      _actGripL = 'flute_fingered'
      _actGripR = 'flute_fingered'
      _actFlexMod = trill
      break
    }

    case 'playing_dan_tinh': {
      // Tày Hát Then – Đàn Tính: ~2.1 Hz beat, singing jaw, L-hand `luyến láy` neck slide, R-hand plucking
      const xocAngle = elapsedSec * TWO_PI * 2.1 + seed * 0.37
      const strumWave = Math.sin(xocAngle)
      const pluckFlick = Math.sin(xocAngle * 2.0 + 0.4)
      const luyenLay = Math.sin(elapsedSec * 1.45 + seed * 0.53)
      const lyricSway = Math.sin(elapsedSec * 1.85 + seed * 0.29)
      const singGate = clamp01(Math.sin(elapsedSec * 0.72 + seed) * 1.4 + 0.45)

      _actLumbarRx = 0.03
      _actLumbarRy = lyricSway * 0.05
      _actThoracicRx = 0.04 + Math.sin(xocAngle * 0.5) * 0.038
      _actThoracicRy = lyricSway * 0.09
      _actThoracicRz = Math.cos(elapsedSec * 1.35 + seed) * 0.05
      _actHeadRx = 0.04 - strumWave * 0.05
      _actHeadRy = 0.1 + luyenLay * 0.12
      _actHeadRz = lyricSway * 0.07
      _actJawRx = (0.05 + Math.max(0, Math.sin(elapsedSec * 9.6 + seed)) * 0.15) * singGate
      _actBrowTilt = 0.09 * singGate

      // Right hand strums & plucks over gourd resonator
      _actShRRx = -0.64 + strumWave * 0.08
      _actShRRy = -0.12
      _actShRRz = -0.24 + strumWave * 0.05
      _actElRRx = -0.98 + pluckFlick * 0.14
      _actWrRRx = pluckFlick * 0.16
      _actWrRRz = strumWave * 0.22

      // Left hand slides gracefully along the long ironwood neck (`luyến láy`)
      _actShLRx = -0.64 - luyenLay * 0.12
      _actShLRy = 0.16
      _actShLRz = 0.16 + luyenLay * 0.16
      _actElLRx = -0.9 + luyenLay * 0.18
      _actWrLRz = -0.16 + Math.sin(xocAngle * 2.0) * 0.08

      _actGripL = 'lute_neck_pluck'
      _actGripR = 'lute_neck_pluck'
      _actFlexMod = pluckFlick * 0.8
      break
    }

    case 'weaving_loom': {
      // Tày brocade weaver: shuttle throw across warp shed + rhythmic batten pull toward chest
      const pass = Math.sin(ph * 1.15)
      const battenPull = Math.max(0, Math.cos(ph * 1.15))

      _actLumbarRx = 0.05 + battenPull * 0.05
      _actLumbarRy = -pass * 0.06
      _actThoracicRx = 0.07 + battenPull * 0.07
      _actThoracicRy = -pass * 0.11
      _actHeadRx = 0.22 - battenPull * 0.04
      _actHeadRy = -pass * 0.16
      _actBrowTilt = -0.04

      _actShLRx = -0.7 - battenPull * 0.18
      _actShLRy = 0.08 - pass * 0.12
      _actShLRz = 0.14 + pass * 0.22
      _actElLRx = -0.84 + battenPull * 0.24
      _actWrLRz = pass * 0.18

      _actShRRx = -0.7 - battenPull * 0.18
      _actShRRy = -0.08 - pass * 0.12
      _actShRRz = -0.14 + pass * 0.22
      _actElRRx = -0.84 + battenPull * 0.24
      _actWrRRz = pass * 0.18

      _actGripL = 'pinch_delicate'
      _actGripR = 'cylindrical_grip'
      _actFlexMod = battenPull * 0.6
      break
    }

    case 'distilling_wine': {
      // Tày `rượu ngô men lá` craft distiller: ladling into `chõ gỗ` still + periodic brow-wipe
      const cycle = ((ph % (TWO_PI * 2)) + TWO_PI * 2) % (TWO_PI * 2)
      const wipingBrow = cycle > TWO_PI * 1.55
      const ladle = Math.sin(ph)
      const pour = Math.cos(ph)

      _actLumbarRx = 0.08 + ladle * 0.04
      _actThoracicRx = 0.08 + ladle * 0.04
      _actThoracicRy = Math.cos(ph * 0.5) * 0.12
      _actHeadRx = 0.14 + ladle * 0.05
      _actHeadRy = Math.cos(ph * 0.5) * 0.08

      _actShRRx = -0.62 + ladle * 0.28
      _actShRRz = 0.12
      _actElRRx = -0.76 + pour * 0.22
      _actWrRRx = pour * 0.24

      if (wipingBrow) {
        const w = Math.sin(((cycle - TWO_PI * 1.55) / (TWO_PI * 0.45)) * Math.PI)
        _actShLRx = -1.42 * w - 0.18 * (1.0 - w)
        _actShLRz = 0.28 * w - 0.1 * (1.0 - w)
        _actElLRx = -0.22 - 1.18 * w
        _actHeadRz = 0.09 * w
        _actGripL = 'relaxed_open'
      } else {
        _actShLRx = -0.36 + ladle * 0.08
        _actShLRz = -0.12
        _actElLRx = -0.58
        _actGripL = 'relaxed_open'
      }
      _actGripR = 'cylindrical_grip'
      _actFlexMod = 0.4 + pour * 0.2
      break
    }

    case 'drumming_ritual': {
      // Red Dao / Tày `Thầy Tào` ceremonial drum strikes (R) + bronze `chuông Dao` bell shimmer (L)
      const beat = Math.sin(ph * 2.1)
      const strikeSnap = beat > 0 ? Math.pow(beat, 0.65) : beat
      const bellShimmer = Math.sin(ph * 4.2)

      _actLumbarRx = 0.06 + Math.max(0, strikeSnap) * 0.05
      _actLumbarRy = Math.sin(ph * 1.05) * 0.08
      _actThoracicRx = 0.05 + Math.max(0, strikeSnap) * 0.06
      _actThoracicRy = Math.sin(ph * 1.05) * 0.12
      _actHeadRx = 0.04 + Math.max(0, strikeSnap) * 0.07
      _actHeadRy = Math.sin(ph * 1.05) * 0.1
      _actBrowTilt = -0.09

      _actShRRx = -0.76 + strikeSnap * 0.46
      _actShRRz = 0.14
      _actElRRx = -0.82 - Math.max(0, -strikeSnap) * 0.36
      _actWrRRx = strikeSnap * 0.28

      _actShLRx = -0.68 + bellShimmer * 0.22
      _actShLRz = -0.16
      _actElLRx = -0.88 + Math.cos(ph * 4.2) * 0.18
      _actWrLRz = bellShimmer * 0.28

      _actGripL = 'cylindrical_grip'
      _actGripR = 'cylindrical_grip'
      _actFlexMod = 0.55
      break
    }

    case 'roasting_tea': {
      // Chè Shan Tuyết elder scooping & tossing fragrant tea buds over cast-iron wok
      const scoop = Math.sin(ph * 1.4)
      const toss = Math.max(0, Math.cos(ph * 1.4))

      _actLumbarRx = 0.11 - toss * 0.05
      _actThoracicRx = 0.1 - toss * 0.05
      _actThoracicRy = scoop * 0.06
      _actHeadRx = 0.2 - toss * 0.09
      _actHeadRy = scoop * 0.07

      _actShLRx = -0.68 - toss * 0.32
      _actShLRz = 0.16 - scoop * 0.14
      _actElLRx = -0.78 - toss * 0.26
      _actWrLRx = -toss * 0.22

      _actShRRx = -0.68 - toss * 0.32
      _actShRRz = -0.16 + scoop * 0.14
      _actElRRx = -0.78 - toss * 0.26
      _actWrRRx = -toss * 0.22

      _actGripL = 'tray_palm_up'
      _actGripR = rig.heldProp === 'tea_roasting_paddle' ? 'cylindrical_grip' : 'tray_palm_up'
      _actFlexMod = toss * 0.45
      break
    }

    case 'forging_iron': {
      // Highland blacksmith synced to `activityPhase`: crisp hammer blow (R) + billet tong turn (L)
      const cycle = ((ph % TWO_PI) + TWO_PI) % TWO_PI
      const u = cycle / TWO_PI // 0..1 hammer cycle
      // 0.00..0.58: wind-up lift; 0.58..0.76: crisp accelerated strike onto anvil; 0.76..1.00: rebound & billet turn
      let hammerLift01: number
      if (u < 0.58) {
        hammerLift01 = smoothstep(0.0, 0.58, u)
      } else if (u < 0.76) {
        const downT = (u - 0.58) / 0.18
        hammerLift01 = 1.0 - downT * downT
      } else {
        const rebT = (u - 0.76) / 0.24
        hammerLift01 = Math.sin(rebT * Math.PI) * 0.16
      }

      const billetTurn = u > 0.76 ? Math.sin(((u - 0.76) / 0.24) * Math.PI) : 0.0
      const impactFollow = u >= 0.72 && u < 0.88 ? Math.sin(((u - 0.72) / 0.16) * Math.PI) : 0.0

      _actLumbarRx = 0.09 - hammerLift01 * 0.07 + impactFollow * 0.06
      _actThoracicRx = 0.09 - hammerLift01 * 0.09 + impactFollow * 0.07
      _actThoracicRy = -hammerLift01 * 0.1 + billetTurn * 0.06
      _actHeadRx = 0.2 - hammerLift01 * 0.06 + impactFollow * 0.05
      _actBrowTilt = -0.1

      // Left hand grips iron tongs over anvil and rotates billet between hammer strikes
      _actShLRx = -0.72 + billetTurn * 0.05
      _actShLRz = 0.1
      _actElLRx = -0.68
      _actWrLRz = billetTurn * 0.42

      // Right hand raises cross-peen hammer high and snaps down onto glowing billet
      _actShRRx = -0.58 - hammerLift01 * 0.92 + impactFollow * 0.14
      _actShRRz = 0.14 + hammerLift01 * 0.08
      _actElRRx = -0.62 - hammerLift01 * 0.64 + impactFollow * 0.18
      _actWrRRx = -hammerLift01 * 0.28 + impactFollow * 0.34

      _actGripL = 'cylindrical_grip'
      _actGripR = 'cylindrical_grip'
      _actFlexMod = 0.45 + impactFollow * 0.5
      break
    }

    case 'riding_scooter': {
      // Na Hang valley scooter rider gripping handlebars with horizon-stabilized gaze
      const roadMicroVib = Math.sin(elapsedSec * 16.0 + seed) * 0.008
      _actLumbarRx = 0.08
      _actThoracicRx = 0.08 + roadMicroVib
      _actHeadRx = -0.12
      _actHeadRy = Math.sin(elapsedSec * 0.85 + seed) * 0.07

      _actShLRx = -0.76
      _actShLRy = 0.08
      _actShLRz = -0.08
      _actElLRx = -0.52
      _actWrLRx = 0.14

      _actShRRx = -0.76
      _actShRRy = -0.08
      _actShRRz = 0.08
      _actElRRx = -0.52
      _actWrRRx = 0.14 + Math.sin(ph * 0.8) * 0.05

      _actGripL = 'cylindrical_grip'
      _actGripR = 'cylindrical_grip'
      _actFlexMod = 0.4
      break
    }

    case 'seated_rest': {
      // Relaxed veranda / stilt-house bench / boat passenger rest pose
      const sway = Math.sin(ph * 0.52)
      _actLumbarRx = 0.03
      _actThoracicRx = 0.04 + Math.sin(ph * 0.7) * 0.02
      _actThoracicRy = sway * 0.05
      _actHeadRx = 0.02 + Math.cos(ph * 0.45) * 0.04
      _actHeadRy = sway * 0.16
      _actHeadRz = sway * 0.045

      _actShLRx = -0.34
      _actShLRz = -0.08
      _actElLRx = -0.62
      _actShRRx = -0.34
      _actShRRz = 0.08
      _actElRRx = -0.62

      _actGripL = 'relaxed_open'
      _actGripR = 'relaxed_open'
      _actFlexMod = sway * 0.15
      break
    }

    case 'locomotion':
    default:
      break
  }
}

// ============================================================================
// 5. Master Unified Studio Ghibli Biomechanical Solver (`solveCharacterMotionZeroGC`)
// ============================================================================

/**
 * Solves full 32-joint Studio Ghibli character motion with ZERO per-frame heap allocations:
 *  1. Multi-regime C1/C2 gait blending (`Living Idle` <-> `Stroll/Walk` <-> `Jog/Sprint`).
 *  2. Analytical 2-Bone Sagittal Leg IK + 4-Phase Heel-Toe Foot Roll + Exact 3D Euler Sole Grounding.
 *  3. Spinal/pelvic 3-plane biomechanics, clavicle protraction, elbow lag & wrist follow-through.
 *  4. Terrain slope (`groundSlopeRad`), stairs (`footGroundOffsetYL/R`) & centripetal turn banking.
 *  5. 2nd-order underdamped spring-damper solver for split tunic hems, sash, hair, tassels, torque & basket.
 *  6. Expressive saccadic 3D eyes, organic asymmetric/double blinks, jaw speech & all 16 `CharacterActivityPose`s.
 */
export function solveCharacterMotionZeroGC(
  rig: StudioCharacterRig,
  params: StudioMotionParams,
): void {
  const dt = clamp(finiteOr(params.dt, 0.016), 0, 0.1)
  const gb = clamp01(finiteOr(params.gaitBlend, 0))
  const t = finiteOr(params.elapsedSec, 0)
  const gust = clamp(finiteOr(params.gust, 0.22), -2.5, 3.0)
  const pL = finiteOr(params.stridePhaseRad, 0)
  const H = rig.heightM
  const st = rig.state
  const activityPose: CharacterActivityPose = params.activityPose ?? 'locomotion'

  // --------------------------------------------------------------------------
  // A. Speed, Run-Blend, Terrain Slope, Stairs & Centripetal Turn Banking
  // --------------------------------------------------------------------------
  const inferredSpeedMps =
    params.speedMps !== undefined && Number.isFinite(params.speedMps)
      ? Math.max(0, params.speedMps)
      : gb * (1.35 + (params.runBlend ?? 0) * 3.25)
  st.smoothedSpeedMps = dampOrSnap(st.smoothedSpeedMps, inferredSpeedMps, 10.0, dt)
  st.smoothedGaitBlend = dampOrSnap(st.smoothedGaitBlend, gb, 12.0, dt)

  let rb: number
  if (params.runBlend !== undefined && Number.isFinite(params.runBlend)) {
    rb = clamp01(params.runBlend)
    st.runBlend = rb
  } else {
    const autoRunTarget =
      params.speedMps !== undefined && params.speedMps > 2.6
        ? smoothstep(2.6, 5.4, params.speedMps) * gb
        : 0.0
    st.runBlend = dampOrSnap(st.runBlend, autoRunTarget, 8.5, dt)
    rb = st.runBlend
  }

  const rawSlope = clamp(finiteOr(params.groundSlopeRad, 0), -0.55, 0.55)
  st.slopePitchRad = dampOrSnap(st.slopePitchRad, rawSlope, 8.0, dt)
  const slope = st.slopePitchRad

  const rawTurnRate = clamp(finiteOr(params.turnRateRadPerSec, 0), -8.0, 8.0)
  const speedForBank = Math.max(st.smoothedSpeedMps, gb * (1.3 + rb * 3.0))
  const targetBankRad = clamp(-rawTurnRate * speedForBank * 0.048, -0.26, 0.26)
  st.turnBankRad = dampOrSnap(st.turnBankRad, targetBankRad, 9.0, dt)

  const maxStepOff = 0.32 * H
  const targetFootOffL = clamp(finiteOr(params.footGroundOffsetYL, 0), -maxStepOff, maxStepOff)
  const targetFootOffR = clamp(finiteOr(params.footGroundOffsetYR, 0), -maxStepOff, maxStepOff)
  st.footOffsetYL = dampOrSnap(st.footOffsetYL, targetFootOffL, 14.0, dt)
  st.footOffsetYR = dampOrSnap(st.footOffsetYR, targetFootOffR, 14.0, dt)

  // --------------------------------------------------------------------------
  // B. Thoracic Breathing & Contrapposto Idle Harmonics
  // --------------------------------------------------------------------------
  const breathRate = 1.95 + rb * 2.65 + gb * 0.55
  if (dt > 1e-6) {
    st.breathPhase = (st.breathPhase + dt * breathRate) % TWO_PI
  }
  const breathWave = Math.sin(st.breathPhase)
  const inhale01 = (breathWave + 1.0) * 0.5 * (1.0 - gb * 0.32)

  // Subtle ribcage expansion on inhalation
  const ribExpand = inhale01 * (activityPose === 'playing_flute' ? 0.026 : 0.015)
  rig.thoracicGroup.scale.set(1.0 + ribExpand * 0.85, 1.0 + ribExpand * 0.55, 1.0 + ribExpand * 1.15)

  const idleWeight = 1.0 - gb
  const contrapposto =
    (Math.sin(t * 0.72 + rig.seed * 1.13) * 0.68 + Math.sin(t * 0.31 + rig.seed * 2.41) * 0.32) *
    idleWeight

  // --------------------------------------------------------------------------
  // C. Lower-Limb Gait IK, Seated/Craft Leg Poses & Exact 3D Grounding
  // --------------------------------------------------------------------------
  const uL = (((pL / TWO_PI) % 1.0) + 1.0) % 1.0
  const uR = (uL + 0.5) % 1.0
  const sinPL = Math.sin(pL)
  const cosPL = Math.cos(pL)

  // Calibrated outsole thickness from `SkeletonRigStudio` (`localY` of actual shoe bottom)
  const geometricLegLen = rig.thighLen + rig.shinLen + rig.ankleHeight
  const outsoleThickness = rig.seatedPose ? 0 : Math.max(0, rig.hipRestY - geometricLegLen)
  const soleLocalY = -outsoleThickness

  const isSeatedMode =
    rig.seatedPose || activityPose === 'seated_rest' || activityPose === 'riding_scooter'

  let pelvisRx = 0
  let pelvisRy = 0
  let pelvisRz = 0

  if (isSeatedMode) {
    const isScooter = activityPose === 'riding_scooter'
    const baseHipBend = isScooter ? -Math.PI * 0.42 : -Math.PI * 0.47
    const baseKneeBend = isScooter ? Math.PI * 0.46 : Math.PI * 0.47
    const baseAnklePitch = isScooter ? -Math.PI * 0.04 : 0

    const hipL = baseHipBend
    const kneeL = baseKneeBend
    let ankleL = baseAnklePitch
    let toeL = 0

    let hipR = baseHipBend
    let kneeR = baseKneeBend
    let ankleR = baseAnklePitch
    let toeR = 0

    if (activityPose === 'playing_dan_tinh') {
      // ~2.1 Hz `Chùm Xóc Nhạc` brass ankle-ring pulse on right foot (upward lift, zero floor clip)
      const xocPulse = Math.max(0, Math.sin(t * TWO_PI * 2.1 + rig.seed * 0.37))
      hipR -= xocPulse * 0.068
      kneeR += xocPulse * 0.048
      ankleR -= xocPulse * 0.16
    } else if (activityPose === 'weaving_loom') {
      // Alternating left/right loom treadle pedal presses
      const actPh = params.activityPhase ?? t * 2.2 + rig.seed * 0.61
      const treadle = Math.sin(actPh * 1.15)
      toeL = Math.max(0, treadle) * 0.22
      toeR = Math.max(0, -treadle) * 0.22
      ankleL -= Math.max(0, -treadle) * 0.08
      ankleR -= Math.max(0, treadle) * 0.08
    }

    rig.pelvisGroup.rotation.set(0, 0, isScooter ? st.turnBankRad * 0.55 : 0)
    rig.pelvisGroup.position.x = 0
    rig.pelvisGroup.position.z = 0

    rig.hipL.rotation.set(hipL, isScooter ? 0.08 : 0.04, isScooter ? -0.05 : 0)
    rig.kneeL.rotation.set(kneeL, 0, 0)
    rig.ankleL.rotation.set(ankleL, 0, 0)
    rig.heelPivotL.rotation.set(0, 0, 0)
    rig.ballToePivotL.rotation.set(toeL, 0, 0)

    rig.hipR.rotation.set(hipR, isScooter ? -0.08 : -0.04, isScooter ? 0.05 : 0)
    rig.kneeR.rotation.set(kneeR, 0, 0)
    rig.ankleR.rotation.set(ankleR, 0, 0)
    rig.heelPivotR.rotation.set(0, 0, 0)
    rig.ballToePivotR.rotation.set(toeR, 0, 0)

    if (rig.seatedPose) {
      rig.pelvisGroup.position.y =
        rig.shinLen + rig.ankleHeight + rig.thighLen * Math.cos(Math.PI * 0.47)
    } else {
      const minYL = computeSingleFootMinYRelPelvisOriginZeroGC(
        rig,
        rig.hipL,
        rig.kneeL,
        rig.ankleL,
        rig.heelPivotL,
        rig.ballToePivotL,
        soleLocalY,
      )
      const minYR = computeSingleFootMinYRelPelvisOriginZeroGC(
        rig,
        rig.hipR,
        rig.kneeR,
        rig.ankleR,
        rig.heelPivotR,
        rig.ballToePivotR,
        soleLocalY,
      )
      rig.pelvisGroup.position.y = -(minYL < minYR ? minYL : minYR)
    }
  } else {
    // ------------------------------------------------------------------------
    // Standing, Walking, Running & Grounded Craft Stances (3-Plane Pelvis + IK)
    // ------------------------------------------------------------------------
    pelvisRx = (0.025 + 0.065 * rb) * gb + clamp(slope * 0.16, -0.08, 0.08)
    pelvisRy = cosPL * (0.105 + 0.035 * rb) * gb
    pelvisRz = sinPL * (0.042 + 0.016 * rb) * gb + contrapposto * 0.02 + st.turnBankRad * 0.34

    const targetSwayX =
      -sinPL * 0.018 * H * gb * (1.0 - 0.28 * rb) + contrapposto * 0.011 * H
    st.pelvisSwayX = dampOrSnap(st.pelvisSwayX, targetSwayX, 12.0, dt)

    rig.pelvisGroup.rotation.set(pelvisRx, pelvisRy, pelvisRz)
    rig.pelvisGroup.position.x = st.pelvisSwayX
    rig.pelvisGroup.position.z = 0

    // Nominal hip height profile (double-peaked mid-stance rise in walk; spring compression/rebound in run)
    const doubleHarmonic = Math.cos(pL * 2.0)
    const walkVaultDrop = (1.0 + doubleHarmonic) * 0.5 * 0.012 * geometricLegLen * gb * (1.0 - rb)
    const runSpringDrop = (0.028 + (1.0 + doubleHarmonic) * 0.022) * geometricLegLen * rb * gb
    const slopeCrouch = Math.abs(slope) * 0.075 * geometricLegLen
    const stepDiffCrouch = Math.abs(st.footOffsetYL - st.footOffsetYR) * 0.35

    let craftKneeCrouch = 0
    if (gb < 0.35) {
      const cw = 1.0 - gb / 0.35
      const actPh = params.activityPhase ?? t * 2.2 + rig.seed * 0.61
      if (activityPose === 'drumming_ritual') {
        craftKneeCrouch = (0.022 + Math.abs(Math.sin(actPh * 1.05)) * 0.045) * geometricLegLen * cw
      } else if (activityPose === 'fishing_trap') {
        craftKneeCrouch = (0.038 + Math.max(0, -Math.sin(actPh * 0.78)) * 0.025) * geometricLegLen * cw
      } else if (
        activityPose === 'fishing_rod_cast' ||
        activityPose === 'forging_iron' ||
        activityPose === 'roasting_tea'
      ) {
        craftKneeCrouch = 0.016 * geometricLegLen * cw
      }
    }

    const standingSoftness = 0.0032 * geometricLegLen
    const nominalHipY =
      geometricLegLen -
      standingSoftness -
      walkVaultDrop -
      runSpringDrop -
      slopeCrouch -
      stepDiffCrouch -
      craftKneeCrouch

    let extraClearanceR = 0
    let extraToeL = 0
    let extraToeR = 0
    if (gb < 0.25) {
      const cw = 1.0 - gb / 0.25
      if (activityPose === 'playing_dan_tinh') {
        const xocPulse = Math.max(0, Math.sin(t * TWO_PI * 2.1 + rig.seed * 0.37))
        extraClearanceR = xocPulse * 0.024 * H * cw
        extraToeR = -xocPulse * 0.14 * cw
      } else if (activityPose === 'weaving_loom') {
        const actPh = params.activityPhase ?? t * 2.2 + rig.seed * 0.61
        const treadle = Math.sin(actPh * 1.15)
        extraToeL = Math.max(0, treadle) * 0.16 * cw
        extraToeR = Math.max(0, -treadle) * 0.16 * cw
      }
    }

    solveSingleLegBiomechanicsZeroGC(
      rig,
      uL,
      gb,
      rb,
      pelvisRx,
      slope,
      st.footOffsetYL,
      nominalHipY,
      true,
    )
    solveSingleLegBiomechanicsZeroGC(
      rig,
      uR,
      gb,
      rb,
      pelvisRx,
      slope,
      st.footOffsetYR + extraClearanceR,
      nominalHipY,
      false,
    )

    // Counter-rotate stance hip yaw & ankle roll so planted shoe stays aligned & flat without scrubbing
    const hipRyL = -pelvisRy * _stanceWeightL
    const hipRyR = -pelvisRy * _stanceWeightR
    const hipRzL = -pelvisRz * 0.45 * _stanceWeightL - contrapposto * 0.014
    const hipRzR = -pelvisRz * 0.45 * _stanceWeightR - contrapposto * 0.014
    const ankleRzL = -(pelvisRz + hipRzL) * _stanceWeightL
    const ankleRzR = -(pelvisRz + hipRzR) * _stanceWeightR

    rig.hipL.rotation.set(_legHipRxL, hipRyL, hipRzL)
    rig.kneeL.rotation.set(_legKneeRxL, 0, 0)
    rig.ankleL.rotation.set(_legAnkleRxL, 0, ankleRzL)
    rig.heelPivotL.rotation.set(_legHeelRxL, 0, 0)
    rig.ballToePivotL.rotation.set(_legToeRxL + extraToeL, 0, 0)

    rig.hipR.rotation.set(_legHipRxR, hipRyR, hipRzR)
    rig.kneeR.rotation.set(_legKneeRxR, 0, 0)
    rig.ankleR.rotation.set(_legAnkleRxR, 0, ankleRzR)
    rig.heelPivotR.rotation.set(_legHeelRxR, 0, 0)
    rig.ballToePivotR.rotation.set(_legToeRxR + extraToeR, 0, 0)

    // Exact 3D Euler plantar sole grounding (`[-0.000m, +0.009m]` across walk & sprint!)
    const minFootYL = computeSingleFootMinYRelPelvisOriginZeroGC(
      rig,
      rig.hipL,
      rig.kneeL,
      rig.ankleL,
      rig.heelPivotL,
      rig.ballToePivotL,
      soleLocalY,
    )
    const minFootYR = computeSingleFootMinYRelPelvisOriginZeroGC(
      rig,
      rig.hipR,
      rig.kneeR,
      rig.ankleR,
      rig.heelPivotR,
      rig.ballToePivotR,
      soleLocalY,
    )

    // Subtle aerial spring peak strictly during brief running flight crossover (`<= 0.0055 * H`, inside `+0.015m`)
    const bothInAir = 1.0 - clamp01(_stanceWeightL + _stanceWeightR)
    const aerialLiftY = bothInAir * rb * gb * 0.0038 * H

    const reqPelvisYL = st.footOffsetYL - minFootYL
    const reqPelvisYR = st.footOffsetYR - minFootYR
    const groundedPelvisY = reqPelvisYL > reqPelvisYR ? reqPelvisYL : reqPelvisYR
    rig.pelvisGroup.position.y = groundedPelvisY + aerialLiftY
  }

  // Track vertical pelvis velocity for 2nd-order cloth/hair/tassel/basket inertia
  let pelvisAccelImpulse = 0
  if (dt > 1e-4) {
    const newVelY = (rig.pelvisGroup.position.y - st.prevPelvisY) / dt
    pelvisAccelImpulse = clamp((newVelY - st.pelvisVelY) * 0.045, -0.35, 0.35)
    st.pelvisVelY = expDamp(st.pelvisVelY, newVelY, 18.0, dt)
    st.prevPelvisY = rig.pelvisGroup.position.y
  } else {
    st.prevPelvisY = rig.pelvisGroup.position.y
    st.pelvisVelY = 0
  }

  // --------------------------------------------------------------------------
  // D. Axial Spine, Clavicles, Upper Limbs, Hands & Activity Choreography
  // --------------------------------------------------------------------------
  const actPh = params.activityPhase ?? t * 2.2 + rig.seed * 0.61
  const talkInt = clamp01(finiteOr(params.talkIntensity, 0.78))
  const isActivePose = activityPose !== 'locomotion'
  const rawPoseWeight = isActivePose
    ? activityPose === 'serving_phin_coffee'
      ? 1.0 - gb * 0.35
      : 1.0 - gb * 0.88
    : 0.0
  st.activityBlend = dampOrSnap(st.activityBlend, rawPoseWeight, 9.5, dt)
  const pw = isActivePose && dt <= 1e-6 ? rawPoseWeight : st.activityBlend

  if (pw > 0.001) {
    evaluateActivityChoreographyZeroGC(rig, activityPose, actPh, t, talkInt)
  }

  // Uphill forward lean (`+slope * 0.48`) vs downhill slight backward braking lean (`slope * 0.26`)
  const slopeTorsoLean = slope >= 0 ? slope * 0.48 : slope * 0.26
  // Walk subtle forward lean (`+2°`) -> Sprint forward thoracic lean (`+8°..14°` = `0.14..0.24 rad`)
  const locoLumbarRx = (0.018 + 0.078 * rb) * gb + slopeTorsoLean * 0.44 + breathWave * 0.008 * idleWeight
  const locoThoracicRx =
    rig.restThoracicKyphosisRad +
    (0.022 + 0.128 * rb) * gb +
    slopeTorsoLean * 0.56 +
    breathWave * 0.014 * (1.0 - gb * 0.4)

  // Transverse counter-twist opposing pelvic rotation (`±8°` chest counter-rotation)
  const targetChestTwistY = -cosPL * (0.135 + 0.045 * rb) * gb
  st.spineTwistY = dampOrSnap(st.spineTwistY, targetChestTwistY, 12.0, dt)
  const locoLumbarRy = st.spineTwistY * 0.42 - pelvisRy * 0.55
  const locoThoracicRy = st.spineTwistY * 0.76 - pelvisRy * 0.45

  // Frontal S-curve compensation + centripetal turn banking roll
  const locoLumbarRz = -pelvisRz * 0.52 + st.turnBankRad * 0.36
  const locoThoracicRz = -pelvisRz * 0.36 + st.turnBankRad * 0.32

  rig.lumbarGroup.rotation.set(
    locoLumbarRx * (1.0 - pw) + _actLumbarRx * pw,
    locoLumbarRy * (1.0 - pw) + _actLumbarRy * pw,
    locoLumbarRz * (1.0 - pw) + _actLumbarRz * pw,
  )
  rig.thoracicGroup.rotation.set(
    locoThoracicRx * (1.0 - pw) + (rig.restThoracicKyphosisRad + _actThoracicRx) * pw,
    locoThoracicRy * (1.0 - pw) + _actThoracicRy * pw,
    locoThoracicRz * (1.0 - pw) + _actThoracicRz * pw,
  )

  // Bilateral Clavicles: breathing rise + contralateral protraction/retraction during arm swing
  const armPhaseL = Math.cos(pL)
  const armPhaseR = -armPhaseL
  const clavProtract = (0.068 + 0.036 * rb) * gb * (1.0 - pw)
  rig.clavicleL.rotation.set(0, -armPhaseL * clavProtract, -inhale01 * 0.032)
  rig.clavicleR.rotation.set(0, armPhaseR * clavProtract, inhale01 * 0.032)

  // Locomotion 2-Joint Arm Pendulum + Phase-Lagged Elbow + Supple Wrist + Idle Role Micro-Gestures
  const targetIdle = gb < 0.25 && !isActivePose ? 1.0 - gb * 4.0 : 0.0
  st.idleBlend = dampOrSnap(st.idleBlend, targetIdle, 5.5, dt)
  const gPhase = params.pauseGesturePhase ?? t * 2.6 + rig.seed

  const propWeightR = rig.heldProp === 'none' || rig.heldProp === 'shan_tea_gui_basket' ? 1.0 : 0.32
  const propWeightL =
    rig.heldProp === 'plein_air_sketchbook' ||
    rig.heldProp === 'dao_drum_beater_bell' ||
    rig.heldProp === 'bamboo_flute_sao' ||
    rig.heldProp === 'dan_tinh_lute' ||
    rig.heldProp === 'forging_tongs_hammer'
      ? 0.26
      : 1.0

  // Walk arm swing (`~24°`) expanding in sprint (`~44°`), with `0.38 rad` phase-lagged elbow flexion
  const swingAmp = (0.4 + 0.36 * rb) * gb
  const armSwingL = armPhaseL * swingAmp * propWeightL
  const armSwingR = armPhaseR * swingAmp * propWeightR
  const elbowLagWaveL = Math.cos(pL - 0.38)
  const elbowLagWaveR = -elbowLagWaveL
  const wristLagWaveL = Math.cos(pL - 0.68)
  const wristLagWaveR = -wristLagWaveL

  let idleLPitch = breathWave * 0.022 * idleWeight
  let idleLElbow = 0
  let idleRPitch = -breathWave * 0.022 * idleWeight
  let idleRElbow = 0
  let idleRRoll = 0

  if (st.idleBlend > 0.01 && !isActivePose) {
    const ib = st.idleBlend
    const wave = Math.sin(gPhase)
    if (rig.heldProp === 'plein_air_sketchbook') {
      idleRPitch = -0.18 * ib + wave * 0.09 * ib
      idleRElbow = -0.22 * ib - Math.cos(gPhase * 1.6) * 0.12 * ib
    } else if (rig.heldProp === 'phin_coffee_tray') {
      idleRPitch = -0.14 * ib + wave * 0.05 * ib
      idleLPitch = -0.38 * ib
      idleLElbow = -0.52 * ib
    } else if (rig.heldProp === 'dam_clipboard_gauge' || rig.heldProp === 'hv_insulated_meter') {
      idleRPitch = -0.22 * ib
      idleRElbow = -0.26 * ib
      idleLPitch = -0.34 * ib + wave * 0.08 * ib
      idleLElbow = -0.58 * ib
    } else if (rig.heldProp === 'bamboo_flute_sao' || rig.heldProp === 'dan_tinh_lute') {
      idleRPitch = wave * 0.06 * ib
      idleLPitch = -wave * 0.06 * ib
    } else if (rig.heldProp === 'bamboo_fishing_rod') {
      idleLPitch = -0.18 * ib
      idleLElbow = -0.26 * ib
      idleRPitch = -0.06 * ib + wave * 0.04 * ib
      idleRElbow = -0.08 * ib
    } else if (rig.heldProp === 'dao_drum_beater_bell') {
      idleLPitch = -0.16 * ib + Math.sin(gPhase * 2.2) * 0.14 * ib
      idleRPitch = -0.16 * ib - Math.sin(gPhase * 2.2) * 0.14 * ib
    } else if (rig.headgear === 'non_la_conical') {
      idleLPitch = -0.68 * ib
      idleLElbow = -0.82 * ib
      idleRPitch = wave * 0.05 * ib
    } else {
      idleRPitch = -0.44 * ib
      idleRElbow = -0.58 * ib
      idleRRoll = (0.14 + wave * 0.13) * ib
    }
  }

  // Run flexed elbows (`~75°..95°` = `-1.31..-1.66 rad`) blended smoothly with walk elbow lag
  const walkShLRx = rig.restShoulderLPitch + armSwingL + idleLPitch
  const runShLRx = rig.restShoulderLPitch * (1.0 - propWeightL) + (-0.22 + armPhaseL * 0.72) * propWeightL
  const locoShLRx = walkShLRx * (1.0 - rb) + runShLRx * rb
  const locoShLRz = rig.restShoulderLRoll - 0.05 * rb * gb - gust * 0.028

  const walkElLRx =
    rig.restElbowLPitch - (0.08 + Math.max(0, -elbowLagWaveL) * 0.34) * gb * propWeightL + idleLElbow
  const runElLRx =
    rig.restElbowLPitch * (1.0 - propWeightL) + (-1.44 + elbowLagWaveL * 0.2) * propWeightL
  const locoElLRx = walkElLRx * (1.0 - rb) + runElLRx * rb
  const locoWrLRx = wristLagWaveL * (0.09 + 0.06 * rb) * gb * propWeightL

  const walkShRRx = rig.restShoulderRPitch + armSwingR + idleRPitch
  const runShRRx = rig.restShoulderRPitch * (1.0 - propWeightR) + (-0.22 + armPhaseR * 0.72) * propWeightR
  const locoShRRx = walkShRRx * (1.0 - rb) + runShRRx * rb
  const locoShRRz = rig.restShoulderRRoll + 0.05 * rb * gb + gust * 0.028 + idleRRoll

  const walkElRRx =
    rig.restElbowRPitch - (0.08 + Math.max(0, -elbowLagWaveR) * 0.34) * gb * propWeightR + idleRElbow
  const runElRRx =
    rig.restElbowRPitch * (1.0 - propWeightR) + (-1.44 + elbowLagWaveR * 0.2) * propWeightR
  const locoElRRx = walkElRRx * (1.0 - rb) + runElRRx * rb
  const locoWrRRx = wristLagWaveR * (0.09 + 0.06 * rb) * gb * propWeightR

  rig.shoulderL.rotation.set(
    locoShLRx * (1.0 - pw) + _actShLRx * pw,
    _actShLRy * pw,
    locoShLRz * (1.0 - pw) + _actShLRz * pw,
  )
  rig.elbowL.rotation.set(locoElLRx * (1.0 - pw) + _actElLRx * pw, 0, 0)
  rig.wristL.rotation.set(
    locoWrLRx * (1.0 - pw) + _actWrLRx * pw,
    _actWrLRy * pw,
    _actWrLRz * pw,
  )

  rig.shoulderR.rotation.set(
    locoShRRx * (1.0 - pw) + _actShRRx * pw,
    _actShRRy * pw,
    locoShRRz * (1.0 - pw) + _actShRRz * pw,
  )
  rig.elbowR.rotation.set(locoElRRx * (1.0 - pw) + _actElRRx * pw, 0, 0)
  rig.wristR.rotation.set(
    locoWrRRx * (1.0 - pw) + _actWrRRx * pw,
    _actWrRRy * pw,
    _actWrRRz * pw,
  )

  // Finger grip pose: live activity grip when active (preserving rest `st.gripModeL/R`), else prop rest grip
  if (pw > 0.35) {
    applySingleHandGripZeroGC(-1, rig.thumbPivotL, rig.fingersPivotL, _actGripL, _actFlexMod * pw)
    applySingleHandGripZeroGC(1, rig.thumbPivotR, rig.fingersPivotR, _actGripR, _actFlexMod * pw)
  } else {
    const idleFlex = breathWave * 0.08 * idleWeight + rb * 0.22 * gb
    applySingleHandGripZeroGC(-1, rig.thumbPivotL, rig.fingersPivotL, st.gripModeL, idleFlex)
    applySingleHandGripZeroGC(1, rig.thumbPivotR, rig.fingersPivotR, st.gripModeR, idleFlex)
  }

  if (rig.pinwheelRotor) {
    rig.pinwheelRotor.rotation.z =
      (rig.pinwheelRotor.rotation.z + dt * (2.6 + gb * 5.2 + rb * 6.5 + Math.abs(gust) * 6.4)) %
      TWO_PI
  }

  // --------------------------------------------------------------------------
  // E. Neck, Horizon-Stabilized Head, Saccadic 3D Eyes, Brows, Blinks & Jaw
  // --------------------------------------------------------------------------
  if (t >= st.nextSaccadeAt || st.nextSaccadeAt <= 0) {
    const stepHash = Math.floor(Math.max(0, t) * 1.41) + 17.3
    const interval = 1.4 + seededUnit(rig.seed, stepHash) * 2.4 // `1.4s..3.8s`
    st.nextSaccadeAt = t + interval
    const ampScale = 1.0 - gb * 0.45 - rb * 0.3
    st.saccadeTargetYaw = (seededUnit(rig.seed, stepHash + 53.7) * 2.0 - 1.0) * 0.16 * ampScale
    st.saccadeTargetPitch = (seededUnit(rig.seed, stepHash + 97.1) * 2.0 - 1.0) * 0.075 * ampScale
  }

  // Crisp ~40ms biological ocular saccade (`stiffness = 26`) vs softer lagging head follow (`stiffness = 5.2`)
  st.saccadeYaw = dampOrSnap(st.saccadeYaw, st.saccadeTargetYaw, 26.0, dt)
  st.saccadePitch = dampOrSnap(st.saccadePitch, st.saccadeTargetPitch, 26.0, dt)

  const callerYaw = finiteOr(params.gazeYawRad, 0)
  const callerPitch = finiteOr(params.gazePitchRad, 0)
  const turnHeadLeadYaw = clamp(rawTurnRate * 0.14, -0.32, 0.32)

  // Counter-pitch neck & head against sprint lean & uphill slope so gaze stays level with horizon
  const torsoNetForwardLean =
    rig.lumbarGroup.rotation.x + rig.thoracicGroup.rotation.x - rig.restThoracicKyphosisRad
  const horizonCounterPitch = -torsoNetForwardLean * 0.62 * (gb * 0.85 + 0.15)

  const targetHeadYaw =
    (callerYaw + turnHeadLeadYaw + st.saccadeYaw * 0.42 - st.spineTwistY * 0.35 * gb) * (1.0 - pw) +
    (callerYaw + _actHeadRy + st.saccadeYaw * 0.25) * pw
  const targetHeadPitch =
    (callerPitch +
      horizonCounterPitch +
      st.saccadePitch * 0.38 +
      breathWave * 0.018 * idleWeight +
      (st.idleBlend > 0.2 &&
      (rig.heldProp === 'dam_clipboard_gauge' || rig.heldProp === 'plein_air_sketchbook')
        ? 0.16 * st.idleBlend
        : 0)) *
      (1.0 - pw) +
    (callerPitch + _actHeadRx + st.saccadePitch * 0.22) * pw
  const targetHeadRoll =
    (-st.turnBankRad * 0.38 + contrapposto * 0.018 + gust * 0.022) * (1.0 - pw) + _actHeadRz * pw

  if (params.gazeYawRad !== undefined && dt <= 1e-6) {
    st.headYaw = targetHeadYaw
  } else {
    st.headYaw = dampOrSnap(st.headYaw, targetHeadYaw, 6.2, dt)
  }
  st.headPitch = dampOrSnap(st.headPitch, targetHeadPitch, 6.8, dt)
  st.headRoll = dampOrSnap(st.headRoll, targetHeadRoll, 7.2, dt)

  // Split neck (36%) & atlanto-occipital head pivot (64%) for organic cervical curve
  rig.neckGroup.rotation.set(
    -rig.restThoracicKyphosisRad * 0.78 + st.headPitch * 0.36,
    st.headYaw * 0.34,
    st.headRoll * 0.32,
  )
  rig.headPivot.rotation.set(st.headPitch * 0.64, st.headYaw * 0.66, st.headRoll * 0.68)

  if (params.skipMicroBones) {
    return
  }

  // Residual ocular gaze (eyes arrive on target ahead of lagging head)
  const eyeResidualYaw = clamp(st.saccadeYaw - (st.headYaw - callerYaw) * 0.35, -0.22, 0.22)
  const eyeResidualPitch = clamp(st.saccadePitch - (st.headPitch - callerPitch) * 0.35, -0.14, 0.14)
  const maxPupilShiftX = rig.headR * 0.026
  const maxPupilShiftY = rig.headR * 0.019
  const pupilShiftX = clamp(Math.sin(eyeResidualYaw) * rig.headR * 0.12, -maxPupilShiftX, maxPupilShiftX)
  const pupilShiftY = clamp(-Math.sin(eyeResidualPitch) * rig.headR * 0.11, -maxPupilShiftY, maxPupilShiftY)

  rig.pupilL.position.x = pupilShiftX
  rig.pupilL.position.y = pupilShiftY
  rig.pupilL.rotation.set(eyeResidualPitch * 0.45, eyeResidualYaw * 0.45, 0)

  rig.pupilR.position.x = pupilShiftX
  rig.pupilR.position.y = pupilShiftY
  rig.pupilR.rotation.set(eyeResidualPitch * 0.45, eyeResidualYaw * 0.45, 0)

  // Organic slightly-asymmetric & occasional double blinks (`9ms` natural bilateral lag)
  const rawBlinkL = sampleOrganicBlinkClosureZeroGC(t, rig.seed, 0.0)
  const rawBlinkR = sampleOrganicBlinkClosureZeroGC(t, rig.seed, 0.009)
  st.blinkAmount = dampOrSnap(st.blinkAmount, (rawBlinkL + rawBlinkR) * 0.5, 38.0, dt)
  const blinkL = dt <= 1e-6 ? rawBlinkL : clamp01(st.blinkAmount * 0.65 + rawBlinkL * 0.35)
  const blinkR = dt <= 1e-6 ? rawBlinkR : clamp01(st.blinkAmount * 0.65 + rawBlinkR * 0.35)

  rig.eyelidL.scale.y = 0.18 + blinkL * 0.9
  rig.eyelidR.scale.y = 0.18 + blinkR * 0.9
  rig.eyelidL.rotation.x = blinkL * 0.64
  rig.eyelidR.rotation.x = blinkR * 0.64

  // Expressive 3D eyebrows (gaze lift + blink micro-relax + activity expression)
  const browExpr = _actBrowTilt * pw - eyeResidualPitch * 0.35 - st.blinkAmount * 0.05
  rig.eyebrowL.rotation.z = browExpr
  rig.eyebrowR.rotation.z = -browExpr

  // Articulated jaw speech (`talkIntensity` override even during locomotion, or via `'conversing'` / `'playing_dan_tinh'`)
  let targetJawOpen = _actJawRx * pw
  if (params.talkIntensity !== undefined && params.talkIntensity > 0.02 && pw < 0.2) {
    const ti = clamp01(params.talkIntensity)
    const syl = Math.max(0, Math.sin(t * 12.8 + rig.seed * 1.7))
    targetJawOpen = Math.max(targetJawOpen, (0.03 + 0.15 * syl) * ti)
  }
  rig.jawGroup.rotation.x = dampOrSnap(rig.jawGroup.rotation.x, targetJawOpen, 24.0, dt)

  // --------------------------------------------------------------------------
  // F. 2nd-Order Underdamped Spring-Damper Cloth, Sash, Hair, Tassel & Basket Solver
  // --------------------------------------------------------------------------
  const windDrag = gust * 0.18 + speedForBank * 0.042 + rb * 0.16 * gb
  const flutterA = Math.sin(t * (3.8 + rb * 2.6) + rig.seed * 1.1) * (0.04 + Math.abs(gust) * 0.09 + rb * 0.05)
  const flutterB = Math.cos(t * (4.7 + rb * 2.9) + rig.seed * 2.3) * (0.035 + Math.abs(gust) * 0.08 + rb * 0.04)

  // 1. Split 4-Panel `Áo chàm` / Red Dao / Ritual Tunic Hems with strict anti-thigh-clipping bounds!
  if (isSeatedMode) {
    const scooterTrail = activityPose === 'riding_scooter' ? windDrag * 0.55 + flutterA : 0.06
    if (rig.tunicHemFront) {
      stepSpringDamperZeroGC(
        st.hemFrontPitch,
        st.hemFrontVel,
        -Math.PI * 0.38 + flutterA * 0.25,
        13.5,
        0.62,
        dt,
        -1.52,
        -0.95,
      )
      st.hemFrontPitch = _springOutPos
      st.hemFrontVel = _springOutVel
      rig.tunicHemFront.rotation.x = st.hemFrontPitch
    }
    if (rig.tunicHemBack) {
      stepSpringDamperZeroGC(
        st.hemBackPitch,
        st.hemBackVel,
        0.18 + scooterTrail,
        12.5,
        0.54,
        dt,
        0.04,
        1.15,
      )
      st.hemBackPitch = _springOutPos
      st.hemBackVel = _springOutVel
      rig.tunicHemBack.rotation.x = st.hemBackPitch
    }
    if (rig.tunicSideL) {
      stepSpringDamperZeroGC(
        st.hemSideLRoll,
        st.hemSideLVel,
        -0.2 - Math.abs(flutterB) * 0.4,
        12.0,
        0.58,
        dt,
        -0.85,
        -0.12,
      )
      st.hemSideLRoll = _springOutPos
      st.hemSideLVel = _springOutVel
      rig.tunicSideL.rotation.z = st.hemSideLRoll
    }
    if (rig.tunicSideR) {
      stepSpringDamperZeroGC(
        st.hemSideRRoll,
        st.hemSideRVel,
        0.2 + Math.abs(flutterB) * 0.4,
        12.0,
        0.58,
        dt,
        0.12,
        0.85,
      )
      st.hemSideRRoll = _springOutPos
      st.hemSideRVel = _springOutVel
      rig.tunicSideR.rotation.z = st.hemSideRRoll
    }
  } else {
    const minHipRx = Math.min(rig.hipL.rotation.x, rig.hipR.rotation.x, 0)
    const maxHipRx = Math.max(rig.hipL.rotation.x, rig.hipR.rotation.x, 0)

    // Strict thigh-clearance ceiling/floor so swinging knees/thighs NEVER penetrate front or back panels
    const frontThighClearCeiling = minHipRx * 1.06 - 0.03 * gb
    const targetFrontPitch =
      minHipRx * 1.12 - Math.max(0, -gust) * 0.1 + flutterA * 0.65 - pelvisAccelImpulse * 0.45
    stepSpringDamperZeroGC(
      st.hemFrontPitch,
      st.hemFrontVel,
      Math.min(frontThighClearCeiling, targetFrontPitch),
      14.5,
      0.56,
      dt,
      -1.35,
      frontThighClearCeiling,
    )
    st.hemFrontPitch = _springOutPos
    st.hemFrontVel = _springOutVel
    if (rig.tunicHemFront) {
      rig.tunicHemFront.rotation.x = st.hemFrontPitch
    }

    const backThighClearFloor = maxHipRx * 1.04 + 0.02 * gb
    const targetBackPitch =
      maxHipRx * 1.08 + windDrag * 0.72 - flutterA * 0.75 + pelvisAccelImpulse * 0.55
    stepSpringDamperZeroGC(
      st.hemBackPitch,
      st.hemBackVel,
      Math.max(backThighClearFloor, targetBackPitch),
      13.2,
      0.5,
      dt,
      backThighClearFloor,
      1.25,
    )
    st.hemBackPitch = _springOutPos
    st.hemBackVel = _springOutVel
    if (rig.tunicHemBack) {
      rig.tunicHemBack.rotation.x = st.hemBackPitch
    }

    // Side slit panels (`tunicSideL` flares `< 0`, `tunicSideR` flares `> 0`) driven by hip abduction, turn & wind
    const sideClearL = Math.min(-0.03, rig.hipL.rotation.z * 1.1 - Math.abs(rig.hipL.rotation.x) * 0.16)
    const targetSideL =
      sideClearL - Math.abs(gust) * 0.12 - Math.max(0, rawTurnRate) * 0.06 - Math.abs(flutterB) * 0.55 - rb * 0.09 * gb
    stepSpringDamperZeroGC(st.hemSideLRoll, st.hemSideLVel, targetSideL, 12.8, 0.52, dt, -0.95, sideClearL)
    st.hemSideLRoll = _springOutPos
    st.hemSideLVel = _springOutVel
    if (rig.tunicSideL) {
      rig.tunicSideL.rotation.z = st.hemSideLRoll
    }

    const sideClearR = Math.max(0.03, rig.hipR.rotation.z * 1.1 + Math.abs(rig.hipR.rotation.x) * 0.16)
    const targetSideR =
      sideClearR + Math.abs(gust) * 0.12 + Math.max(0, -rawTurnRate) * 0.06 + Math.abs(flutterB) * 0.55 + rb * 0.09 * gb
    stepSpringDamperZeroGC(st.hemSideRRoll, st.hemSideRVel, targetSideR, 12.8, 0.52, dt, sideClearR, 0.95)
    st.hemSideRRoll = _springOutPos
    st.hemSideRVel = _springOutVel
    if (rig.tunicSideR) {
      rig.tunicSideR.rotation.z = st.hemSideRRoll
    }
  }

  // 2. Knotted Silk Waist Sash (`sashTailPivot`) — lively trailing streamer in walk & sprint
  const targetSashPitch =
    0.06 + windDrag * (0.95 + 0.45 * rb) + flutterA * 1.15 + pelvisAccelImpulse * 0.7
  const targetSashRoll = -st.spineTwistY * 0.75 + rawTurnRate * 0.08 + flutterB * 1.25
  stepSpringDamperZeroGC(st.sashPitch, st.sashPitchVel, targetSashPitch, 10.8, 0.44, dt, -0.35, 1.35)
  st.sashPitch = _springOutPos
  st.sashPitchVel = _springOutVel
  stepSpringDamperZeroGC(st.sashRoll, st.sashRollVel, targetSashRoll, 10.4, 0.46, dt, -0.75, 0.75)
  st.sashRoll = _springOutPos
  st.sashRollVel = _springOutVel
  if (rig.sashTailPivot) {
    rig.sashTailPivot.rotation.x = st.sashPitch
    rig.sashTailPivot.rotation.z = st.sashRoll
  }

  // 3. Red Dao Scarlet Turban & Ceremonial Crown Side Tassels (`tasselL` / `tasselR`)
  const targetTasselPitch = windDrag * 0.78 + flutterB * 1.1 + pelvisAccelImpulse * 0.65
  const targetTasselRoll =
    Math.abs(gust) * 0.18 + Math.abs(cosPL) * (0.07 + 0.09 * rb) * gb + Math.abs(rawTurnRate) * 0.05
  stepSpringDamperZeroGC(
    st.tasselPitch,
    st.tasselPitchVel,
    targetTasselPitch,
    11.8,
    0.42,
    dt,
    -0.55,
    1.15,
  )
  st.tasselPitch = _springOutPos
  st.tasselPitchVel = _springOutVel
  stepSpringDamperZeroGC(st.tasselRoll, st.tasselRollVel, targetTasselRoll, 11.4, 0.45, dt, 0.0, 0.72)
  st.tasselRoll = _springOutPos
  st.tasselRollVel = _springOutVel
  if (rig.tasselL) {
    rig.tasselL.rotation.x = st.tasselPitch
    rig.tasselL.rotation.z = -0.06 - st.tasselRoll
  }
  if (rig.tasselR) {
    rig.tasselR.rotation.x = st.tasselPitch * 0.9 - flutterA * 0.35
    rig.tasselR.rotation.z = 0.06 + st.tasselRoll
  }

  // 4. Sculpted Hair Braids / Pigtails / Chignon Ribbons (`hairTailL` / `hairTailR`)
  const targetHairPitch =
    0.05 + windDrag * (0.85 + 0.5 * rb) + flutterA * 0.95 + pelvisAccelImpulse * 0.75 - st.headPitch * 0.45
  const targetHairRoll = rawTurnRate * 0.07 - st.headYaw * 0.25 + flutterB * 0.85
  stepSpringDamperZeroGC(st.hairPitch, st.hairPitchVel, targetHairPitch, 11.2, 0.44, dt, -0.25, 1.28)
  st.hairPitch = _springOutPos
  st.hairPitchVel = _springOutVel
  stepSpringDamperZeroGC(st.hairRoll, st.hairRollVel, targetHairRoll, 10.8, 0.46, dt, -0.65, 0.65)
  st.hairRoll = _springOutPos
  st.hairRollVel = _springOutVel
  if (rig.hairTailL) {
    rig.hairTailL.rotation.x = st.hairPitch
    rig.hairTailL.rotation.z = -0.05 - Math.max(0, -st.hairRoll) - rb * 0.06 * gb
  }
  if (rig.hairTailR) {
    rig.hairTailR.rotation.x = st.hairPitch * 0.94 + flutterB * 0.2
    rig.hairTailR.rotation.z = 0.05 + Math.max(0, st.hairRoll) + rb * 0.06 * gb
  }

  // 5. Silver `Kiềng cổ` Neck Torque (`necklaceTorquePivot`) & Woven `Gùi` Back-Basket (`backBasketPivot`)
  if (rig.necklaceTorquePivot) {
    const targetTorquePitch = -0.03 * rb * gb - Math.max(0, -pelvisAccelImpulse) * 0.55 + flutterA * 0.15
    stepSpringDamperZeroGC(
      st.necklacePitch,
      st.necklacePitchVel,
      targetTorquePitch,
      16.0,
      0.52,
      dt,
      -0.28,
      0.12,
    )
    st.necklacePitch = _springOutPos
    st.necklacePitchVel = _springOutVel
    rig.necklaceTorquePivot.rotation.x = st.necklacePitch
  }

  const targetBasketPitch =
    0.04 * rb * gb + pelvisAccelImpulse * 0.42 + Math.sin(pL * 2.0) * (0.025 + 0.04 * rb) * gb
  stepSpringDamperZeroGC(
    st.basketPitch,
    st.basketPitchVel,
    targetBasketPitch,
    14.0,
    0.58,
    dt,
    -0.18,
    0.26,
  )
  st.basketPitch = _springOutPos
  st.basketPitchVel = _springOutVel
  rig.backBasketPivot.rotation.x = st.basketPitch
  rig.backBasketPivot.rotation.z = -st.spineTwistY * 0.18
}

// ============================================================================
// 6. Legacy `BuiltGhibliCharacterRig` Fallback & Backward-Compatible Wrapper
// ============================================================================

function computeLegacyFootMinYRelHipZeroGC(
  rig: BuiltGhibliCharacterRig,
  hipRx: number,
  kneeRx: number,
  ankleRx: number,
): number {
  const a1 = hipRx
  const a2 = a1 + kneeRx
  const a3 = a2 + ankleRx
  const yAnkle = -rig.upperLegLen * Math.cos(a1) - rig.lowerLegLen * Math.cos(a2)
  const cosA3 = Math.cos(a3)
  const sinA3 = Math.sin(a3)
  const yToe = -rig.ankleHeight * cosA3 - rig.shoeToeZ * sinA3
  const yHeel = -rig.ankleHeight * cosA3 - rig.shoeHeelZ * sinA3
  return yAnkle + (yToe < yHeel ? yToe : yHeel)
}

function solveLegacyRigMotionZeroGC(
  rig: BuiltGhibliCharacterRig,
  params: GhibliWalkAnimParams,
): void {
  const dt = clamp(finiteOr(params.dt, 0.016), 0, 0.1)
  const gb = clamp01(finiteOr(params.gaitBlend, 0))
  const t = finiteOr(params.elapsedSec, 0)
  const gust = clamp(finiteOr(params.gust, 0.22), -2.5, 3.0)
  const pL = finiteOr(params.stridePhaseRad, 0)
  const pR = pL + Math.PI
  const H = rig.heightM
  const st = rig.state
  const breath = Math.sin(t * 2.15 + rig.seed * 0.73) * (1.0 - gb * 0.5)

  if (!rig.seatedPose) {
    const cosL = Math.cos(pL)
    const sinL = Math.sin(pL)
    const swingL = Math.max(0, -Math.sin(pL + 0.24))
    const cushL = sinL > 0 ? Math.sin(pL * 2.0) * 0.055 : 0
    _legHipRxL = -cosL * 0.46 * gb
    _legKneeRxL = Math.max(0, swingL * 0.58 + Math.max(0, cushL)) * gb
    _legAnkleRxL = (-0.14 * cosL - 0.16 * swingL) * gb

    const cosR = Math.cos(pR)
    const sinR = Math.sin(pR)
    const swingR = Math.max(0, -Math.sin(pR + 0.24))
    const cushR = sinR > 0 ? Math.sin(pR * 2.0) * 0.055 : 0
    _legHipRxR = -cosR * 0.46 * gb
    _legKneeRxR = Math.max(0, swingR * 0.58 + Math.max(0, cushR)) * gb
    _legAnkleRxR = (-0.14 * cosR - 0.16 * swingR) * gb

    rig.hipL.rotation.x = _legHipRxL
    rig.kneeL.rotation.x = _legKneeRxL
    rig.ankleL.rotation.x = _legAnkleRxL

    rig.hipR.rotation.x = _legHipRxR
    rig.kneeR.rotation.x = _legKneeRxR
    rig.ankleR.rotation.x = _legAnkleRxR

    const pelvisRz = sinL * 0.032 * gb
    st.pelvisSwayX = dampOrSnap(st.pelvisSwayX, -sinL * 0.018 * H * gb, 12.0, dt)
    rig.pelvisGroup.rotation.z = pelvisRz
    rig.pelvisGroup.position.x = st.pelvisSwayX

    const sinRz = Math.sin(pelvisRz)
    const minFootL =
      -rig.hipHalfX * sinRz +
      computeLegacyFootMinYRelHipZeroGC(rig, _legHipRxL, _legKneeRxL, _legAnkleRxL)
    const minFootR =
      rig.hipHalfX * sinRz +
      computeLegacyFootMinYRelHipZeroGC(rig, _legHipRxR, _legKneeRxR, _legAnkleRxR)
    rig.pelvisGroup.position.y = -(minFootL < minFootR ? minFootL : minFootR)
  }

  st.spineTwistY = dampOrSnap(st.spineTwistY, Math.cos(pL) * 0.16 * gb, 11.0, dt)
  rig.spineGroup.rotation.y = st.spineTwistY
  rig.spineGroup.rotation.x = 0.034 * gb + breath * 0.018

  const armSwingL = Math.cos(pL) * 0.38 * gb
  const armSwingR = -armSwingL
  const propWeightR = rig.heldProp === 'none' ? 1.0 : 0.32
  rig.shoulderL.rotation.x = rig.restShoulderLPitch + armSwingL
  rig.shoulderL.rotation.z = rig.restShoulderLRoll - gust * 0.035
  rig.elbowL.rotation.x = rig.restElbowLPitch - Math.max(0, -armSwingL) * 0.32

  rig.shoulderR.rotation.x = rig.restShoulderRPitch + armSwingR * propWeightR
  rig.shoulderR.rotation.z = rig.restShoulderRRoll + gust * 0.035
  rig.elbowR.rotation.x = rig.restElbowRPitch - Math.max(0, -armSwingR) * 0.32 * propWeightR

  if (rig.pinwheelRotor) {
    rig.pinwheelRotor.rotation.z =
      (rig.pinwheelRotor.rotation.z + dt * (2.5 + gb * 5.2 + Math.abs(gust) * 6.4)) % TWO_PI
  }

  if (params.gazeYawRad !== undefined) {
    rig.headPivot.rotation.y = params.gazeYawRad
  }
  rig.headPivot.rotation.x = (params.gazePitchRad ?? 0) + breath * 0.025

  const blink = sampleOrganicBlinkClosureZeroGC(t, rig.seed, 0)
  st.blinkAmount = dampOrSnap(st.blinkAmount, blink, 38.0, dt)
  const lidScaleY = 0.16 + st.blinkAmount * 0.92
  const lidRotX = st.blinkAmount * 0.62
  rig.eyelidL.scale.y = lidScaleY
  rig.eyelidR.scale.y = lidScaleY
  rig.eyelidL.rotation.x = lidRotX
  rig.eyelidR.rotation.x = lidRotX

  if (!rig.seatedPose && rig.tunicHemFront && rig.tunicHemBack) {
    const fwd = Math.min(_legHipRxL, _legHipRxR, 0)
    const bwd = Math.max(_legHipRxL, _legHipRxR, 0)
    const flutter = Math.sin(t * 4.2 + rig.seed) * gust * 0.09
    st.hemFrontPitch = dampOrSnap(st.hemFrontPitch, fwd * 0.92 - gust * 0.06 + flutter, 14.0, dt)
    st.hemBackPitch = dampOrSnap(st.hemBackPitch, bwd * 0.88 + gust * 0.14 - flutter, 13.0, dt)
    rig.tunicHemFront.rotation.x = st.hemFrontPitch
    rig.tunicHemBack.rotation.x = st.hemBackPitch
  }

  const swayWave = Math.sin(t * 3.6 + rig.seed * 1.3) * gust
  st.sashPitch = dampOrSnap(st.sashPitch, 0.08 * gb + gust * 0.22 + swayWave * 0.12, 9.5, dt)
  st.sashRoll = dampOrSnap(st.sashRoll, -st.spineTwistY * 0.65 + swayWave * 0.14, 9.5, dt)
  if (rig.sashTailPivot) {
    rig.sashTailPivot.rotation.x = st.sashPitch
    rig.sashTailPivot.rotation.z = st.sashRoll
  }

  st.tasselPitch = dampOrSnap(st.tasselPitch, 0.06 * gb + swayWave * 0.16, 10.5, dt)
  st.tasselRoll = dampOrSnap(st.tasselRoll, gust * 0.18 + Math.cos(pL) * 0.08 * gb, 10.5, dt)
  if (rig.tasselL) {
    rig.tasselL.rotation.x = st.tasselPitch
    rig.tasselL.rotation.z = -0.06 - Math.abs(st.tasselRoll)
  }
  if (rig.tasselR) {
    rig.tasselR.rotation.x = -st.tasselPitch * 0.8
    rig.tasselR.rotation.z = 0.06 + Math.abs(st.tasselRoll)
  }

  st.hairPitch = dampOrSnap(st.hairPitch, 0.07 * gb + gust * 0.16 + swayWave * 0.09, 10.0, dt)
  if (rig.hairTailL) rig.hairTailL.rotation.x = st.hairPitch
  if (rig.hairTailR) rig.hairTailR.rotation.x = st.hairPitch * 0.92
}

/**
 * Backward-compatible zero-GC entry point: automatically upgrades `StudioCharacterRig` callers
 * to the full 32-joint biomechanical IK & spring-damper solver while supporting legacy
 * `BuiltGhibliCharacterRig` instances seamlessly.
 */
export function animateGhibliCharacterWalkZeroGC(
  rig: BuiltGhibliCharacterRig | StudioCharacterRig,
  params: GhibliWalkAnimParams | StudioMotionParams,
): void {
  if (isStudioCharacterRig(rig)) {
    solveCharacterMotionZeroGC(rig, params)
  } else {
    solveLegacyRigMotionZeroGC(rig, params)
  }
}
