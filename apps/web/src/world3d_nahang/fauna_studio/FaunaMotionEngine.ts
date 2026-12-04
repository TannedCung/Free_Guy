/**
 * Na Hang Studio Ghibli 3D Fauna Studio — Zero-GC Biomechanical In-Place Motion Engine.
 *
 * Implements comparative vertebrate & invertebrate locomotion with zero per-frame heap allocations:
 *  1. `solveQuadrupedGaitZeroGC`: True Hildebrand footfall phase solver (`lateral_walk_4beat` duty ~0.68,
 *     `diagonal_trot_2beat` duty ~0.48, `playful_canter` duty ~0.46), 4-joint ungulate/digitigrade limb
 *     articulation (with true forward-flexing fore-carpus & backward-angled hind-tarsus hock + fetlock
 *     cushioning), closed-form plantar sole grounding at `y = 0.000m` + 4-point hillside slope pitch,
 *     3-segment flexing/breathing spine, figure-8 cud chewing, asymmetric ear fly-flicks, blinks,
 *     3-segment harmonic tail wave, and symbiotic perched cattle-egret counter-balance.
 *  2. `solveAvianMotionZeroGC`: True avian head-fixation thrust-and-hold (stationary lock phase + crisp
 *     ballistic thrust), reversed-hock 3-joint leg with swing toe-curl & `y = 0.000m` stance toe-splay,
 *     rooster chest-swell crow, hen ground-scratch + 7 Hz grain peck, wading egret stealth-stalk ->
 *     S-neck coil -> lightning fish-spear strike & swallow, soaring 3-joint cambered wingbeat with
 *     upstroke wrist-fold & primary feather negative aero-twist, and stream duck paddling/dabbling.
 *  3. `solveCarangiformFishZeroGC`: 5-segment quadratic nose-to-tail (`0.04 -> 1.0`) carangiform axial
 *     wave + opercular gill breathing, pectoral sculling, and catfish whisker barbel trail.
 *  4. `solveButterflyMotionZeroGC`: Lepidoptera clap-and-fling asymmetric stroke with hindwing swallowtail
 *     phase lag, thorax/abdomen counter-pitch, and wildflower nectar-basking pauses.
 */
import * as THREE from 'three'
import {
  FAUNA_TWO_PI,
  type AvianAnatomicalLeg,
  type AvianBehaviorMode,
  type AvianMotionParams,
  type AvianStudioRig,
  type ButterflyLepidopteraRig,
  type ButterflyMotionParams,
  type CarangiformFishMotionParams,
  type CarangiformFishRig,
  type QuadrupedAnatomicalLeg,
  type QuadrupedBehaviorMode,
  type QuadrupedGaitType,
  type QuadrupedMotionParams,
  type QuadrupedStudioRig,
} from './FaunaStudioContracts'

// ============================================================================
// 1. Zero-GC Module Scratch Buffers & Pure Scalar Kinematics Helpers
// ============================================================================

const _scratchVecA = new THREE.Vector3()
const _legArrayScratch: [
  QuadrupedAnatomicalLeg | null,
  QuadrupedAnatomicalLeg | null,
  QuadrupedAnatomicalLeg | null,
  QuadrupedAnatomicalLeg | null,
] = [null, null, null, null]
const _footPhaseOffsets = new Float64Array(4)
const _swingEnvelopes = new Float64Array(4)
const _footGroundOffsets = new Float64Array(4)
const _measuredSoleY = new Float64Array(4)

// Hildebrand footfall phase offsets in `[frontL, frontR, hindL, hindR]` order:
// - `lateral_walk_4beat`: `[hindL: 0.00, frontL: 0.25, hindR: 0.50, frontR: 0.75]`
const HILDEBRAND_LATERAL_WALK_4BEAT = [0.25, 0.75, 0.0, 0.5] as const
// - `diagonal_trot_2beat`: `[frontL+hindR: 0.00, frontR+hindL: 0.50]`
const HILDEBRAND_DIAGONAL_TROT_2BEAT = [0.0, 0.5, 0.5, 0.0] as const
// - `playful_canter`: 3-beat `[hindR: 0.00, hindL: 0.28, frontR: 0.32, frontL: 0.64]`
const HILDEBRAND_PLAYFUL_CANTER = [0.64, 0.32, 0.28, 0.0] as const

export function faunaClamp(val: number, minVal: number, maxVal: number): number {
  return val < minVal ? minVal : val > maxVal ? maxVal : val
}

export function faunaExpDamp(
  current: number,
  target: number,
  stiffness: number,
  dt: number,
): number {
  const safeDt = faunaClamp(dt, 0, 0.12)
  const alpha = 1.0 - Math.exp(-stiffness * safeDt)
  return current + (target - current) * alpha
}

export function faunaExpDampAngle(
  currentRad: number,
  targetRad: number,
  stiffness: number,
  dt: number,
): number {
  let diff = ((targetRad - currentRad + Math.PI) % FAUNA_TWO_PI) - Math.PI
  if (diff < -Math.PI) diff += FAUNA_TWO_PI
  const safeDt = faunaClamp(dt, 0, 0.12)
  return currentRad + diff * (1.0 - Math.exp(-stiffness * safeDt))
}

export function faunaSeededUnit(seed: number, salt: number): number {
  const x = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453123
  return x - Math.floor(x)
}

/**
 * Exact zero-GC 3D point transformation from `node` local `(0, localY, 0)` up to `ancestor` local space
 * (matching Three.js `'XYZ'` Euler matrices bit-for-bit without `updateMatrixWorld` or heap allocations).
 */
function computeNodePositionInAncestorZeroGC(
  node: THREE.Object3D,
  ancestor: THREE.Object3D,
  localY: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  let x = 0.0
  let y = localY
  let z = 0.0

  let cur: THREE.Object3D | null = node
  let guard = 0
  while (cur !== null && cur !== ancestor && guard < 14) {
    guard++
    // 1. Local scale
    x *= cur.scale.x
    y *= cur.scale.y
    z *= cur.scale.z

    // 2. Local Euler rotation ('XYZ' intrinsic: R_x * R_y * R_z * v)
    const rx = cur.rotation.x
    const ry = cur.rotation.y
    const rz = cur.rotation.z

    if (rz !== 0) {
      const cz = Math.cos(rz)
      const sz = Math.sin(rz)
      const nx = x * cz - y * sz
      const ny = x * sz + y * cz
      x = nx
      y = ny
    }
    if (ry !== 0) {
      const cy = Math.cos(ry)
      const sy = Math.sin(ry)
      const nx = x * cy + z * sy
      const nz = -x * sy + z * cy
      x = nx
      z = nz
    }
    if (rx !== 0) {
      const cx = Math.cos(rx)
      const sx = Math.sin(rx)
      const ny = y * cx - z * sx
      const nz = y * sx + z * cx
      y = ny
      z = nz
    }

    // 3. Local translation
    x += cur.position.x
    y += cur.position.y
    z += cur.position.z

    cur = cur.parent
  }

  out.set(x, y, z)
  return out
}

/**
 * Computes the vertical derivative `d(ancestorY) / d(pivot.position.y)` so adjusting a hip/shoulder
 * pivot lands the plantar sole at the exact target height even under parent scale or spine pitch/roll.
 */
function computeParentVerticalGainZeroGC(
  pivot: THREE.Object3D,
  ancestor: THREE.Object3D,
): number {
  let x = 0.0
  let y = 1.0
  let z = 0.0
  let cur: THREE.Object3D | null = pivot.parent
  let guard = 0
  while (cur !== null && cur !== ancestor && guard < 14) {
    guard++
    x *= cur.scale.x
    y *= cur.scale.y
    z *= cur.scale.z

    const rx = cur.rotation.x
    const ry = cur.rotation.y
    const rz = cur.rotation.z
    if (rz !== 0) {
      const cz = Math.cos(rz)
      const sz = Math.sin(rz)
      const nx = x * cz - y * sz
      const ny = x * sz + y * cz
      x = nx
      y = ny
    }
    if (ry !== 0) {
      const cy = Math.cos(ry)
      const sy = Math.sin(ry)
      const nx = x * cy + z * sy
      const nz = -x * sy + z * cy
      x = nx
      z = nz
    }
    if (rx !== 0) {
      const cx = Math.cos(rx)
      const sx = Math.sin(rx)
      const ny = y * cx - z * sx
      const nz = y * sx + z * cx
      y = ny
      z = nz
    }
    cur = cur.parent
  }
  return Math.max(0.25, y)
}

/**
 * Applies smooth eyelid blink compatible with both `visible`-toggled lids and `scale.y`-animated lids.
 */
function applyEyelidBlinkZeroGC(lid: THREE.Object3D | null | undefined, blinkAmount: number): void {
  if (!lid) return
  const ud = lid.userData
  if (ud.__faunaInitVis === undefined) {
    ud.__faunaInitVis = lid.visible
    ud.__faunaInitScaleY = lid.scale.y
  }
  if (ud.__faunaInitVis === false) {
    // Hidden-when-open cap style: reveal and sweep down during blink
    lid.visible = blinkAmount > 0.15
    const baseSy = Math.max(0.12, Number(ud.__faunaInitScaleY) || 1.0)
    lid.scale.y = baseSy * (0.35 + 0.65 * blinkAmount)
  } else {
    // Always-visible upper eyelid style: scale or pitch closed on blink
    const baseSy = Number(ud.__faunaInitScaleY) || 1.0
    lid.scale.y = baseSy * (1.0 + blinkAmount * 0.85)
    lid.rotation.x = blinkAmount * 0.55
  }
}

function stepBlinkEnvelopeZeroGC(
  elapsed: number,
  dt: number,
  seed: number,
  currentBlink: number,
  nextBlinkAt: number,
  outState: { blinkAmount: number; nextBlinkAtSec: number },
): void {
  if (elapsed >= nextBlinkAt) {
    const windowProgress = (elapsed - nextBlinkAt) / 0.15
    if (windowProgress <= 1.0) {
      outState.blinkAmount = Math.sin(windowProgress * Math.PI)
      outState.nextBlinkAtSec = nextBlinkAt
      return
    }
    const interval = 2.6 + faunaSeededUnit(seed, Math.floor(elapsed * 1.7) + 13) * 3.1
    outState.nextBlinkAtSec = elapsed + interval
    outState.blinkAmount = 0
    return
  }
  outState.blinkAmount = faunaExpDamp(currentBlink, 0, 22.0, dt)
}

// ============================================================================
// 2. Quadruped 4-Joint Hildebrand Gait & Plantar Grounding Solver
// ============================================================================

interface RestSpineSnapshot {
  pelvisY: number
  pelvisRotX: number
  lumbarY: number
  lumbarRotX: number
  thoracicY: number
  thoracicRotX: number
  thoracicScaleX: number
  thoracicScaleY: number
  thoracicScaleZ: number
}

function ensureQuadrupedRestSnapshot(rig: QuadrupedStudioRig): RestSpineSnapshot {
  const ud = rig.root.userData
  if (!ud.__faunaRestSpine) {
    const snap: RestSpineSnapshot = {
      pelvisY: rig.pelvisGroup.position.y,
      pelvisRotX: rig.pelvisGroup.rotation.x,
      lumbarY: rig.lumbarGroup.position.y,
      lumbarRotX: rig.lumbarGroup.rotation.x,
      thoracicY: rig.thoracicGroup.position.y,
      thoracicRotX: rig.thoracicGroup.rotation.x,
      thoracicScaleX: rig.thoracicGroup.scale.x,
      thoracicScaleY: rig.thoracicGroup.scale.y,
      thoracicScaleZ: rig.thoracicGroup.scale.z,
    }
    ud.__faunaRestSpine = snap
  }

  _legArrayScratch[0] = rig.legs.frontL
  _legArrayScratch[1] = rig.legs.frontR
  _legArrayScratch[2] = rig.legs.hindL
  _legArrayScratch[3] = rig.legs.hindR
  for (let i = 0; i < 4; i++) {
    const leg = _legArrayScratch[i]!
    if (leg.restHipY === undefined) leg.restHipY = leg.upperPivot.position.y
    if (leg.restUpperRotX === undefined) leg.restUpperRotX = leg.upperPivot.rotation.x
    if (leg.restLowerRotX === undefined) leg.restLowerRotX = leg.lowerPivot.rotation.x
    if (leg.restHockRotX === undefined) leg.restHockRotX = leg.hockCarpusPivot.rotation.x
    if (leg.restFetlockRotX === undefined) leg.restFetlockRotX = leg.fetlockPasternPivot.rotation.x
    if (leg.isFront === undefined) leg.isFront = i < 2
  }

  return ud.__faunaRestSpine as RestSpineSnapshot
}

/**
 * Solves zero-GC 4-joint quadrupedal biomechanics, behavioral poses, 3-segment spinal undulation,
 * facial expressions, and exact plantar hoof/paw grounding (`y = 0.000m` within `[-0.006m, +0.012m]`).
 */
export function solveQuadrupedGaitZeroGC(
  rig: QuadrupedStudioRig,
  params: QuadrupedMotionParams,
): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const st = rig.state
  const seed = st.seed

  const restSpine = ensureQuadrupedRestSnapshot(rig)

  const isDog = rig.speciesKind === 'bac_ha_dog'
  const isMonkey = rig.speciesKind === 'tonkin_monkey'
  const isCalf = Boolean(params.isCalf || rig.speciesKind === 'buffalo_calf')
  const isPuppy = Boolean(params.isPuppy)

  const rawSpeed = Math.max(0, params.speedMps ?? 0)
  const behavior: QuadrupedBehaviorMode =
    params.behavior ??
    (rawSpeed > 0.04 ? (isDog ? 'trotting' : 'walking') : isDog ? 'happy_sniff_wag' : 'looking_chewing')

  // Resolve primary Hildebrand gait pattern
  const gait: QuadrupedGaitType =
    params.gait ??
    (behavior === 'cantering'
      ? 'playful_canter'
      : behavior === 'trotting' || (isDog && rawSpeed > 0.35) || (isCalf && rawSpeed > 1.05)
        ? 'diagonal_trot_2beat'
        : 'lateral_walk_4beat')

  const isLocomoting =
    (behavior === 'locomotion' ||
      behavior === 'walking' ||
      behavior === 'trotting' ||
      behavior === 'cantering' ||
      (behavior === 'grazing' && rawSpeed > 0.02)) &&
    rawSpeed > 0.015

  const targetWalk = isLocomoting && gait === 'lateral_walk_4beat' ? 1.0 : 0.0
  const targetTrot = isLocomoting && gait === 'diagonal_trot_2beat' ? 1.0 : 0.0
  const targetCanter = isLocomoting && gait === 'playful_canter' ? 1.0 : 0.0
  const targetGraze = behavior === 'grazing' ? 1.0 : 0.0
  const targetBow = behavior === 'play_bow' ? 1.0 : 0.0
  const targetSit = behavior === 'sit_scratch' ? 1.0 : 0.0

  st.walkBlend = faunaExpDamp(st.walkBlend, targetWalk, 5.5, safeDt)
  st.trotBlend = faunaExpDamp(st.trotBlend, targetTrot, 6.8, safeDt)
  st.canterBlend = faunaExpDamp(st.canterBlend, targetCanter, 6.8, safeDt)
  st.grazeBlend = faunaExpDamp(st.grazeBlend, targetGraze, 4.2, safeDt)
  st.bowBlend = faunaExpDamp(st.bowBlend, targetBow, 6.5, safeDt)
  st.sitBlend = faunaExpDamp(st.sitBlend, targetSit, 6.0, safeDt)
  st.smoothedSpeedMps = faunaExpDamp(st.smoothedSpeedMps, isLocomoting ? rawSpeed : 0, 7.5, safeDt)

  const locoBlend = faunaClamp(st.walkBlend + st.trotBlend + st.canterBlend, 0.0, 1.0)
  const poseSuppression = faunaClamp(1.0 - Math.max(st.bowBlend, st.sitBlend), 0.0, 1.0)
  const activeGaitBlend = locoBlend * poseSuppression

  const defaultStride =
    params.strideLengthM ??
    (isDog
      ? isPuppy
        ? 0.42
        : 0.56
      : isMonkey
        ? 0.48
        : isCalf
          ? 0.72
          : 1.06)
  const safeStride = Math.max(0.18, defaultStride)

  // Advance continuous Hildebrand gait phase
  if (safeDt > 0 && rawSpeed > 0.005) {
    st.gaitPhaseRad = (st.gaitPhaseRad + (rawSpeed / safeStride) * FAUNA_TWO_PI * safeDt) % FAUNA_TWO_PI
  }
  const cycleU = ((st.gaitPhaseRad / FAUNA_TWO_PI) % 1.0 + 1.0) % 1.0

  // Smooth terrain slope & turning bank
  const targetSlope = faunaClamp(params.groundSlopeRad ?? 0.0, -0.42, 0.42)
  const prevSlope = st.slopePitchRad
  st.slopePitchRad = faunaExpDamp(st.slopePitchRad, targetSlope, 7.0, safeDt)
  const targetTurnRate = faunaClamp(params.turnRateRadPerSec ?? 0.0, -3.0, 3.0)
  st.turnBankRad = faunaExpDamp(
    st.turnBankRad,
    faunaClamp(-targetTurnRate * st.smoothedSpeedMps * 0.065, -0.18, 0.18),
    6.5,
    safeDt,
  )

  // Select Hildebrand footfall phases & duty factor
  const dutyFactor =
    gait === 'lateral_walk_4beat'
      ? 0.68
      : gait === 'diagonal_trot_2beat'
        ? 0.5
        : 0.47

  for (let i = 0; i < 4; i++) {
    const wOff = HILDEBRAND_LATERAL_WALK_4BEAT[i]
    const tOff = HILDEBRAND_DIAGONAL_TROT_2BEAT[i]
    const cOff = HILDEBRAND_PLAYFUL_CANTER[i]
    _footPhaseOffsets[i] =
      gait === 'playful_canter'
        ? cOff
        : gait === 'diagonal_trot_2beat'
          ? tOff
          : wOff
  }

  _footGroundOffsets[0] = params.footGroundOffsetFL ?? 0.0
  _footGroundOffsets[1] = params.footGroundOffsetFR ?? 0.0
  _footGroundOffsets[2] = params.footGroundOffsetHL ?? 0.0
  _footGroundOffsets[3] = params.footGroundOffsetHR ?? 0.0

  // Reset baseline vertical positions before solving spine & 4-joint limbs
  rig.bodyGroup.position.y = 0.0
  _legArrayScratch[0] = rig.legs.frontL
  _legArrayScratch[1] = rig.legs.frontR
  _legArrayScratch[2] = rig.legs.hindL
  _legArrayScratch[3] = rig.legs.hindR
  for (let i = 0; i < 4; i++) {
    const leg = _legArrayScratch[i]!
    leg.upperPivot.position.y = leg.restHipY!
  }

  // --------------------------------------------------------------------------
  // A. 3-Segment Axial Spine (`pelvisGroup -> lumbarGroup -> thoracicGroup`)
  // --------------------------------------------------------------------------
  const breathHz = isDog ? (activeGaitBlend > 0.3 ? 1.05 : 0.65) : isCalf ? 0.52 : 0.36
  st.breathPhaseRad = (st.breathPhaseRad + safeDt * FAUNA_TWO_PI * breathHz) % FAUNA_TWO_PI
  const breathWave = Math.sin(st.breathPhaseRad)

  // Scapular & pelvic weight-shift roll over the loaded limb
  const loadedForeDiff =
    Math.cos((cycleU - _footPhaseOffsets[0]) * FAUNA_TWO_PI) -
    Math.cos((cycleU - _footPhaseOffsets[1]) * FAUNA_TWO_PI)
  const loadedHindDiff =
    Math.cos((cycleU - _footPhaseOffsets[2]) * FAUNA_TWO_PI) -
    Math.cos((cycleU - _footPhaseOffsets[3]) * FAUNA_TWO_PI)

  const rollScale = (isDog ? 0.028 : isCalf ? 0.032 : 0.036) * activeGaitBlend
  const targetThoracicRoll = loadedForeDiff * 0.5 * rollScale + st.turnBankRad * 0.45
  const targetPelvisRoll = loadedHindDiff * 0.5 * rollScale * 0.85

  // Lateral lumbar S-wave undulation during walk/trot + turn curvature bend
  const sWave = Math.sin(cycleU * FAUNA_TWO_PI) * (isDog ? 0.042 : 0.034) * activeGaitBlend
  const turnSpineBend = faunaClamp(targetTurnRate * 0.065, -0.14, 0.14)
  st.spineRollRad = faunaExpDamp(st.spineRollRad, targetThoracicRoll, 8.0, safeDt)
  st.lumbarYawRad = faunaExpDamp(st.lumbarYawRad, sWave + turnSpineBend * 0.55, 7.5, safeDt)
  st.thoracicYawRad = faunaExpDamp(st.thoracicYawRad, -sWave * 0.65 + turnSpineBend * 0.45, 7.5, safeDt)

  // Play-bow drops forequarters onto elbows (`spinePitch > 0` pitches +Z chest down);
  // Sit-scratch drops hindquarters (`spinePitch < 0` pitches +Z chest proud & high);
  // Uphill terrain (`slopePitchRad > 0`) pitches +Z chest upward (`-slopePitchRad`).
  const bowChestDropM = rig.shoulderHeightM * 0.42 * st.bowBlend
  const sitHaunchDropM = rig.hipHeightM * 0.44 * st.sitBlend
  const posturePitchRad =
    Math.atan2(bowChestDropM - sitHaunchDropM, Math.max(0.28, rig.bodyLengthM * 0.68)) -
    st.slopePitchRad

  const canterPitchWave =
    Math.sin(cycleU * FAUNA_TWO_PI - 0.5) * 0.055 * st.canterBlend * poseSuppression

  // Apply cleanly whether `pelvisGroup`, `lumbarGroup`, and `thoracicGroup` are nested OR aliased!
  const distinctLumbar = rig.lumbarGroup !== rig.pelvisGroup
  const distinctThoracic =
    rig.thoracicGroup !== rig.lumbarGroup && rig.thoracicGroup !== rig.pelvisGroup

  rig.pelvisGroup.position.y = restSpine.pelvisY - sitHaunchDropM * 0.82
  rig.pelvisGroup.rotation.x = restSpine.pelvisRotX + posturePitchRad + canterPitchWave
  rig.pelvisGroup.rotation.z = targetPelvisRoll

  if (distinctLumbar) {
    rig.lumbarGroup.position.y = restSpine.lumbarY
    rig.lumbarGroup.rotation.x =
      restSpine.lumbarRotX + breathWave * 0.008 - st.bowBlend * 0.08 + st.sitBlend * 0.06
    rig.lumbarGroup.rotation.y = st.lumbarYawRad
  } else {
    rig.pelvisGroup.rotation.y = st.lumbarYawRad
  }

  if (distinctThoracic) {
    rig.thoracicGroup.position.y = restSpine.thoracicY
    rig.thoracicGroup.rotation.x = restSpine.thoracicRotX - st.bowBlend * 0.06
    rig.thoracicGroup.rotation.y = st.thoracicYawRad
    rig.thoracicGroup.rotation.z = st.spineRollRad - targetPelvisRoll
  } else {
    rig.pelvisGroup.rotation.z = st.spineRollRad
  }

  // Subtle ribcage breathing expansion on thoracicGroup (only when legs are not children of thoracicGroup,
  // or kept tiny so proportions stay crisp)
  const breathAmp = isDog ? 0.014 : 0.012
  rig.thoracicGroup.scale.set(
    restSpine.thoracicScaleX * (1.0 + breathWave * breathAmp),
    restSpine.thoracicScaleY * (1.0 + breathWave * breathAmp * 0.7),
    restSpine.thoracicScaleZ,
  )

  // --------------------------------------------------------------------------
  // B. 4-Joint Limb Kinematics (`upperPivot -> lowerPivot -> hockCarpusPivot -> fetlockPasternPivot -> hoofMesh`)
  // --------------------------------------------------------------------------
  const baseStrideAmp =
    (isDog
      ? 0.42 * st.trotBlend + 0.32 * st.walkBlend + 0.48 * st.canterBlend
      : isCalf
        ? 0.33 * st.walkBlend + 0.42 * st.trotBlend + 0.46 * st.canterBlend
        : 0.28 * st.walkBlend + 0.36 * st.trotBlend + 0.40 * st.canterBlend) * poseSuppression

  const swingFlexScale =
    (isDog
      ? 0.62 * st.trotBlend + 0.48 * st.walkBlend + 0.68 * st.canterBlend
      : isCalf
        ? 0.54 * st.walkBlend + 0.64 * st.trotBlend + 0.68 * st.canterBlend
        : 0.48 * st.walkBlend + 0.58 * st.trotBlend + 0.62 * st.canterBlend) * poseSuppression

  for (let i = 0; i < 4; i++) {
    const leg = _legArrayScratch[i]!
    const isFront = i < 2
    const phi = ((cycleU - _footPhaseOffsets[i]) % 1.0 + 1.0) % 1.0

    let upperDelta = 0.0
    let lowerDelta = 0.0
    let hockCarpusDelta = 0.0
    let fetlockDelta = 0.0
    let swingEnv = 0.0

    if (phi < dutyFactor) {
      // STANCE PHASE (`s`: 0.0 anterior touchdown `+Z` -> 0.5 mid-stance -> 1.0 posterior push-off `-Z`)
      // Recall: rotation.x < 0 swings a hanging limb FORWARD (+Z); rotation.x > 0 swings it BACKWARD (-Z)!
      const s = phi / dutyFactor
      swingEnv = 0.0
      upperDelta = -baseStrideAmp * Math.cos(s * Math.PI)

      const midLoadBell = Math.sin(s * Math.PI)
      const pushOffDrive = s > 0.65 ? Math.sin(((s - 0.65) / 0.35) * Math.PI * 0.5) : 0.0
      const uphillCrouch = Math.max(0, st.slopePitchRad) * 0.32
      const downhillBrake = Math.max(0, -st.slopePitchRad) * 0.28

      if (isFront) {
        // Forelimb stance: slight elbow yield under mid-stance weight + firm carpus column + fetlock cushion
        lowerDelta = (-0.09 * midLoadBell - downhillBrake * 0.45) * activeGaitBlend
        hockCarpusDelta = (0.06 * midLoadBell + downhillBrake * 0.35) * activeGaitBlend
        fetlockDelta = (-0.13 * midLoadBell + 0.10 * pushOffDrive) * activeGaitBlend
      } else {
        // Hindlimb stance: stifle yield + true backward-angled hock loading & powerful toe-off extension!
        lowerDelta = (-0.11 * midLoadBell - uphillCrouch * 0.45 + 0.08 * pushOffDrive) * activeGaitBlend
        hockCarpusDelta = (0.16 * midLoadBell + uphillCrouch * 0.55 - 0.18 * pushOffDrive) * activeGaitBlend
        fetlockDelta = (-0.14 * midLoadBell + 0.14 * pushOffDrive) * activeGaitBlend
      }
    } else {
      // SWING PHASE (`w`: 0.0 posterior liftoff `-Z` -> 0.5 peak protraction lift -> 1.0 anterior touchdown `+Z`)
      const w = (phi - dutyFactor) / Math.max(0.05, 1.0 - dutyFactor)
      const liftBell = Math.sin(w * Math.PI)
      const earlyFold = Math.sin(Math.pow(w, 0.78) * Math.PI)
      swingEnv = liftBell * activeGaitBlend

      upperDelta = baseStrideAmp * Math.cos(w * Math.PI) - 0.12 * liftBell * activeGaitBlend

      if (isFront) {
        // Forelimb swing: humerus protracts forward, fore-carpus (`hockCarpusPivot`) flexes strongly caudally (+X rot),
        // and fetlock/pastern hangs relaxed before extending cleanly into touchdown!
        lowerDelta = -0.22 * earlyFold * swingFlexScale
        hockCarpusDelta = 0.82 * earlyFold * swingFlexScale
        fetlockDelta = 0.28 * Math.sin(Math.min(1.0, w * 1.15) * Math.PI) * swingFlexScale
      } else {
        // Hindlimb swing: hip & stifle fold while true backward-angled hock (`hockCarpusPivot`) dorsiflexes
        // crisply forward (-X rot), lifting cannon & hoof cleanly clear of the turf!
        lowerDelta = 0.62 * earlyFold * swingFlexScale
        hockCarpusDelta = -0.68 * earlyFold * swingFlexScale
        fetlockDelta = 0.26 * earlyFold * swingFlexScale
      }
    }

    // Grazing staggered foreleg stance (`frontL` reaches forward, `frontR` braces back)
    if (st.grazeBlend > 0.001) {
      const grazeStagger = i === 0 ? -0.11 : i === 1 ? 0.08 : i === 2 ? 0.04 : -0.04
      upperDelta += grazeStagger * st.grazeBlend * (1.0 - activeGaitBlend * 0.5)
    }

    // Canine Play-Bow override: forequarters crouched low onto elbows with forepaws stretched forward,
    // hindquarters standing tall & proud!
    if (st.bowBlend > 0.001) {
      if (isFront) {
        upperDelta = upperDelta * (1.0 - st.bowBlend) + -0.82 * st.bowBlend
        lowerDelta = lowerDelta * (1.0 - st.bowBlend) + -0.18 * st.bowBlend
        hockCarpusDelta = hockCarpusDelta * (1.0 - st.bowBlend) + 0.56 * st.bowBlend
        fetlockDelta = fetlockDelta * (1.0 - st.bowBlend) + -0.12 * st.bowBlend
      } else {
        upperDelta = upperDelta * (1.0 - st.bowBlend) + 0.14 * st.bowBlend
        lowerDelta = lowerDelta * (1.0 - st.bowBlend) + -0.10 * st.bowBlend
        hockCarpusDelta = hockCarpusDelta * (1.0 - st.bowBlend) + 0.12 * st.bowBlend
      }
      swingEnv *= 1.0 - st.bowBlend
    }

    // Sit-Scratch override: haunches tucked cleanly while hindR optionally scratches ear!
    if (st.sitBlend > 0.001) {
      if (isFront) {
        upperDelta = upperDelta * (1.0 - st.sitBlend) + -0.12 * st.sitBlend
        lowerDelta = lowerDelta * (1.0 - st.sitBlend) + 0.08 * st.sitBlend
      } else if (i === 3) {
        // Scratching right hind leg rhythm
        const scratchKick = Math.sin(elapsed * FAUNA_TWO_PI * 5.8) * 0.22 * st.sitBlend
        upperDelta = upperDelta * (1.0 - st.sitBlend) + (-0.95 + scratchKick) * st.sitBlend
        lowerDelta = lowerDelta * (1.0 - st.sitBlend) + 1.15 * st.sitBlend
        hockCarpusDelta = hockCarpusDelta * (1.0 - st.sitBlend) + -0.65 * st.sitBlend
        swingEnv = Math.max(swingEnv, 0.65 * st.sitBlend)
      } else {
        upperDelta = upperDelta * (1.0 - st.sitBlend) + -0.76 * st.sitBlend
        lowerDelta = lowerDelta * (1.0 - st.sitBlend) + 1.28 * st.sitBlend
        hockCarpusDelta = hockCarpusDelta * (1.0 - st.sitBlend) + -0.52 * st.sitBlend
      }
    }

    _swingEnvelopes[i] = swingEnv

    const uRot = leg.restUpperRotX! + upperDelta
    const lRot = leg.restLowerRotX! + lowerDelta
    const hRot = leg.restHockRotX! + hockCarpusDelta
    const fRot = leg.restFetlockRotX! + fetlockDelta

    leg.upperPivot.rotation.x = uRot
    leg.lowerPivot.rotation.x = lRot
    leg.hockCarpusPivot.rotation.x = hRot
    leg.fetlockPasternPivot.rotation.x = fRot

    // Compensate parent spine pitch if leg is parented inside pelvis/thoracic chain
    let parentPitch = 0.0
    let anc: THREE.Object3D | null = leg.upperPivot.parent
    while (anc && anc !== rig.root) {
      parentPitch += anc.rotation.x
      anc = anc.parent
    }

    // Plantar-flat sole alignment during stance (`sumPitch = -groundSlope`), relaxing into natural toe hang in swing
    const totalChainPitch = parentPitch + uRot + lRot + hRot + fRot
    const stanceAlignWeight = 1.0 - 0.42 * swingEnv * swingEnv
    const desiredWorldSolePitch = -st.slopePitchRad * stanceAlignWeight
    leg.hoofMesh.rotation.x = desiredWorldSolePitch - totalChainPitch * stanceAlignWeight
  }

  // --------------------------------------------------------------------------
  // C. Exact Closed-Form Plantar Grounding (`y = 0.000m`) + 4-Point Slope Lock
  // --------------------------------------------------------------------------
  // Step C1: Measure raw sole Y in `rig.root` space for all 4 legs
  let minStanceDelta = Infinity
  let minAnyDelta = Infinity
  for (let i = 0; i < 4; i++) {
    const leg = _legArrayScratch[i]!
    computeNodePositionInAncestorZeroGC(leg.hoofMesh, rig.root, 0.0, _scratchVecA)
    const soleY = _scratchVecA.y
    _measuredSoleY[i] = soleY
    const delta = soleY - _footGroundOffsets[i]
    if (delta < minAnyDelta) minAnyDelta = delta
    if (_swingEnvelopes[i] < 0.12 && delta < minStanceDelta) {
      minStanceDelta = delta
    }
  }

  // Subtle positive gait bounce (kept <= 0.005m at changeover so stance feet stay strictly in [0.000m, 0.009m])
  const trotCanterBounce =
    Math.abs(Math.sin(cycleU * FAUNA_TWO_PI)) *
    0.0045 *
    Math.max(st.trotBlend, st.canterBlend) *
    poseSuppression
  const refDelta = Number.isFinite(minStanceDelta) ? minStanceDelta : minAnyDelta
  const rootScaleY = Math.max(0.2, rig.root.scale.y)
  const targetSolePadRoot = 0.0015 / rootScaleY

  rig.bodyGroup.position.y = targetSolePadRoot - refDelta + trotCanterBounce

  // Step C2: Per-limb stance plantar lock & strict non-penetration clamp across all 64 phases!
  for (let i = 0; i < 4; i++) {
    const leg = _legArrayScratch[i]!
    computeNodePositionInAncestorZeroGC(leg.hoofMesh, rig.root, 0.0, _scratchVecA)
    const curSoleY = _scratchVecA.y
    const groundRefY = _footGroundOffsets[i] + targetSolePadRoot
    const swing = _swingEnvelopes[i]
    const vGain = computeParentVerticalGainZeroGC(leg.upperPivot, rig.root)

    if (swing < 0.28) {
      // Smoothly lock stance foot flush onto terrain surface (`0.0015m` above `y = 0`)
      const lockWeight = 1.0 - swing / 0.28
      const desiredY = groundRefY + trotCanterBounce * 0.35
      const corr = ((desiredY - curSoleY) * lockWeight) / vGain
      leg.upperPivot.position.y += faunaClamp(corr, -0.26, 0.26)
    }

    // Guarantee ZERO underground penetration (`soleY >= groundOffset + 0.0004m`) even at swing transitions
    computeNodePositionInAncestorZeroGC(leg.hoofMesh, rig.root, 0.0, _scratchVecA)
    const minAllowedY = _footGroundOffsets[i] + 0.0004 / rootScaleY
    if (_scratchVecA.y < minAllowedY) {
      leg.upperPivot.position.y += (minAllowedY - _scratchVecA.y) / vGain
    }
  }

  // --------------------------------------------------------------------------
  // D. Cervical Chain, Head Counter-Nod, Grass-Tug Grazing, Cud Chew / Pant, Ears & Blinks
  // --------------------------------------------------------------------------
  const walkHeadNod = Math.sin(cycleU * FAUNA_TWO_PI * 2.0) * (isDog ? 0.038 : 0.048) * activeGaitBlend
  const distinctUpperNeck = rig.cervicalUpperPivot !== rig.cervicalBasePivot

  let tgtNeckBase = 0.06
  let tgtNeckUpper = 0.03
  let tgtHeadPitch = 0.02
  let tgtHeadYaw = Math.sin(elapsed * 0.55 + seed) * 0.10
  let tgtHeadRoll = 0.0

  if (isDog) {
    const tiltSign = (seed % 2 === 0 ? 1 : -1)
    if (behavior === 'play_bow') {
      tgtNeckBase = -0.18
      tgtNeckUpper = -0.12
      tgtHeadPitch = -0.24
      tgtHeadYaw = Math.sin(elapsed * 1.4 + seed) * 0.14
      tgtHeadRoll = 0.22 * tiltSign * Math.cos(elapsed * 1.5)
    } else if (behavior === 'happy_sniff_wag') {
      const sniffBob = Math.sin(elapsed * 6.8) * 0.045
      tgtNeckBase = 0.22 + sniffBob * 0.5
      tgtNeckUpper = 0.12 + sniffBob * 0.5
      tgtHeadPitch = 0.14 + sniffBob
      tgtHeadYaw = Math.sin(elapsed * 1.85 + seed) * 0.28
      tgtHeadRoll = 0.16 * tiltSign * Math.sin(elapsed * 2.1 + seed)
    } else if (behavior === 'sit_scratch') {
      tgtNeckBase = -0.14
      tgtHeadPitch = 0.08
      tgtHeadRoll = 0.24 * tiltSign
    } else {
      tgtNeckBase = -0.04 + walkHeadNod
      tgtNeckUpper = -0.02
      tgtHeadPitch = -0.04 - walkHeadNod * 0.45
      tgtHeadYaw = faunaClamp(targetTurnRate * 0.14, -0.28, 0.28)
    }
  } else {
    // Ungulates (Water Buffalo & Calf) & Monkeys
    if (behavior === 'grazing') {
      // Deep turf reach + periodic 2.3 Hz grass-cropping micro-tug!
      const tugPulse = Math.pow(Math.max(0, Math.sin(elapsed * 2.3 + seed * 0.7)), 8)
      tgtNeckBase = (isCalf ? 0.54 : 0.60) - tugPulse * 0.07
      tgtNeckUpper = 0.24 - tugPulse * 0.05
      tgtHeadPitch = 0.34 - tugPulse * 0.09
      tgtHeadYaw = Math.sin(elapsed * 1.15 + seed) * 0.24 + tugPulse * 0.06
    } else if (behavior === 'looking_chewing') {
      tgtNeckBase = 0.04
      tgtNeckUpper = 0.02
      tgtHeadPitch = 0.02 + Math.sin(elapsed * 1.4 + seed) * 0.03
      tgtHeadYaw = Math.sin(elapsed * 0.72 + seed * 1.7) * 0.32
    } else {
      tgtNeckBase = 0.14 + walkHeadNod
      tgtNeckUpper = 0.05 + walkHeadNod * 0.35
      tgtHeadPitch = 0.05 - walkHeadNod * 0.55
      tgtHeadYaw =
        Math.sin(elapsed * 0.48 + seed) * 0.08 + faunaClamp(targetTurnRate * 0.16, -0.26, 0.26)
    }
  }

  st.neckPitchRad = faunaExpDamp(st.neckPitchRad, tgtNeckBase, 4.8, safeDt)
  st.neckUpperPitchRad = faunaExpDamp(st.neckUpperPitchRad, tgtNeckUpper, 5.5, safeDt)
  st.headPitchRad = faunaExpDamp(st.headPitchRad, tgtHeadPitch, 5.8, safeDt)
  st.headYawRad = faunaExpDampAngle(st.headYawRad, tgtHeadYaw, 4.8, safeDt)
  st.headRollRad = faunaExpDamp(st.headRollRad, tgtHeadRoll, 6.5, safeDt)

  if (distinctUpperNeck) {
    rig.cervicalBasePivot.rotation.x = st.neckPitchRad
    rig.cervicalUpperPivot.rotation.x = st.neckUpperPitchRad
  } else {
    rig.cervicalBasePivot.rotation.x = st.neckPitchRad + st.neckUpperPitchRad
  }
  rig.headPivot.rotation.set(st.headPitchRad, st.headYawRad, st.headRollRad)

  // Jaw & Tongue: Dog happy open-mouth panting vs. Buffalo figure-8 lateral cud chewing!
  if (isDog) {
    const pantHz = behavior === 'play_bow' ? 5.4 : 4.3
    const pantWave = 0.5 + 0.5 * Math.sin(elapsed * FAUNA_TWO_PI * pantHz + seed)
    st.jawPitchRad = 0.09 + st.bowBlend * 0.14 + pantWave * 0.12
    st.jawYawRad = 0.0
    rig.jawPivot.rotation.set(st.jawPitchRad, 0, 0)
    if (rig.tongueMesh) {
      rig.tongueMesh.rotation.x = 0.08 + pantWave * 0.18
    }
  } else {
    const chewHz = behavior === 'grazing' ? 3.1 : behavior === 'looking_chewing' ? 2.25 : 0.85
    const chewAmp = activeGaitBlend > 0.5 ? 0.035 : 0.115
    const chewPhase = elapsed * FAUNA_TWO_PI * chewHz + seed
    // True bovine lateral figure-8 molar grind: vertical open + 90-degree phase-shifted lateral sweep!
    st.jawPitchRad = Math.max(0, Math.sin(chewPhase)) * chewAmp
    st.jawYawRad = Math.cos(chewPhase) * chewAmp * 0.58
    rig.jawPivot.rotation.set(st.jawPitchRad, st.jawYawRad, 0)
  }

  // Asymmetric ear fly-flicks (ungulate) or alert ear swivels (dog)
  if (isDog) {
    const perk = st.bowBlend * 0.18 + Math.sin(elapsed * 3.8 + seed) * 0.07
    const swivelL = Math.sin(elapsed * 2.3 + seed) * 0.14
    const swivelR = Math.cos(elapsed * 2.7 + seed * 1.3) * 0.14
    rig.earL.rotation.set(-perk, swivelL, 0)
    rig.earR.rotation.set(-perk, swivelR, 0)
  } else {
    const flickL = Math.pow(Math.max(0, Math.sin(elapsed * 2.85 + seed * 1.3)), 12)
    const flickR = Math.pow(Math.max(0, Math.sin(elapsed * 3.35 + seed * 2.7 + 1.9)), 12)
    rig.earL.rotation.y = -0.12 + flickL * 0.48
    rig.earL.rotation.z = -0.06 + flickL * 0.24
    rig.earR.rotation.y = 0.12 - flickR * 0.48
    rig.earR.rotation.z = 0.06 - flickR * 0.24
  }

  // Smooth natural blinks on `eyelidL` & `eyelidR`
  stepBlinkEnvelopeZeroGC(elapsed, safeDt, seed, st.blinkAmount, st.nextBlinkAtSec, st)
  applyEyelidBlinkZeroGC(rig.eyelidL, st.blinkAmount)
  applyEyelidBlinkZeroGC(rig.eyelidR, st.blinkAmount)

  // --------------------------------------------------------------------------
  // E. 3-Segment Harmonic Tail Wave (`tailBase -> tailMid -> tailTip`)
  // --------------------------------------------------------------------------
  const distinctTailMid = rig.tailMid !== rig.tailBase && rig.tailMid !== rig.tailTip
  const distinctTailTip = rig.tailTip !== rig.tailBase

  if (isDog) {
    const wagHz =
      behavior === 'play_bow' ? 8.5 : behavior === 'happy_sniff_wag' ? 6.8 : 4.6
    const wagAmp =
      behavior === 'play_bow' ? 0.44 : behavior === 'happy_sniff_wag' ? 0.35 : 0.22
    const wagPhase = elapsed * FAUNA_TWO_PI * wagHz + seed
    rig.tailBase.rotation.z = Math.sin(wagPhase) * wagAmp
    rig.tailBase.rotation.x = -posturePitchRad * 0.55 + 0.08 * st.bowBlend
    if (distinctTailMid) {
      rig.tailMid.rotation.z = Math.sin(wagPhase - 0.55) * wagAmp * 0.55
    }
    if (distinctTailTip) {
      rig.tailTip.rotation.z = Math.sin(wagPhase - 1.1) * wagAmp * 0.45
    }
  } else {
    const swishHz = isMonkey ? 0.65 : 0.42
    const swishPhi = elapsed * FAUNA_TWO_PI * swishHz + seed
    const flyBurst = isMonkey
      ? 0.0
      : Math.sin(elapsed * 5.8 + seed) * 0.11 * Math.max(0, Math.sin(elapsed * 0.9 + seed))
    const baseAmp = isMonkey ? 0.22 : 0.26
    rig.tailBase.rotation.z = Math.sin(swishPhi) * baseAmp + flyBurst
    rig.tailBase.rotation.x = 0.08 + activeGaitBlend * 0.12
    if (distinctTailMid) {
      rig.tailMid.rotation.z = Math.sin(swishPhi - 0.65) * baseAmp * 0.85 + flyBurst * 0.8
    }
    if (distinctTailTip) {
      rig.tailTip.rotation.z = Math.sin(swishPhi - 1.3) * baseAmp * 1.15 + flyBurst * 1.1
    }
  }

  // --------------------------------------------------------------------------
  // F. Symbiotic Perched Cattle Egret Active Spine Counter-Balance
  // --------------------------------------------------------------------------
  if (rig.cattleEgretNode) {
    const slopeRate = safeDt > 1e-4 ? (st.slopePitchRad - prevSlope) / safeDt : 0.0
    const tgtEgretRoll = -st.spineRollRad * 0.94
    const tgtEgretPitch = -posturePitchRad * 0.85 - walkHeadNod * 0.65
    st.egretRollRad = faunaExpDamp(st.egretRollRad, tgtEgretRoll, 9.0, safeDt)
    st.egretPitchRad = faunaExpDamp(st.egretPitchRad, tgtEgretPitch, 8.0, safeDt)
    rig.cattleEgretNode.rotation.z = st.egretRollRad
    rig.cattleEgretNode.rotation.x = st.egretPitchRad

    if (rig.egretNeckPivot) {
      const egretThrust =
        Math.sin(cycleU * FAUNA_TWO_PI * 2.0 - 0.45) * 0.12 * activeGaitBlend +
        Math.sin(elapsed * 1.65 + seed) * 0.05
      // Occasional quick insect-peck down toward buffalo hide!
      const hidePeck = Math.pow(Math.max(0, Math.sin(elapsed * 0.95 + seed * 2.1)), 18) * 0.42
      st.egretNeckPitchRad = faunaExpDamp(
        st.egretNeckPitchRad,
        egretThrust + hidePeck,
        12.0,
        safeDt,
      )
      st.egretNeckYawRad = faunaExpDampAngle(
        st.egretNeckYawRad,
        Math.sin(elapsed * 0.85 + seed * 0.7) * 0.38,
        6.0,
        safeDt,
      )
      rig.egretNeckPivot.rotation.x = st.egretNeckPitchRad
      rig.egretNeckPivot.rotation.y = st.egretNeckYawRad
    }

    // Subtle balance wing-flutter when the buffalo rolls or pitches over uneven ground
    const balanceDemand = faunaClamp(
      Math.abs(st.spineRollRad) * 6.0 + Math.abs(slopeRate) * 0.8,
      0.0,
      1.0,
    )
    const wingLift = balanceDemand * (0.28 + 0.22 * Math.abs(Math.sin(elapsed * 9.5)))
    if (rig.egretWingL) rig.egretWingL.rotation.z = -wingLift
    if (rig.egretWingR) rig.egretWingR.rotation.z = wingLift
  }
}

// ============================================================================
// 3. Avian Head-Fixation, Reversed-Hock Leg, 3-Joint Wing & Aquatic Duck Solver
// ============================================================================

interface AvianRestSnapshot {
  keelY: number
  keelRotX: number
  legLRestHipY: number
  legRRestHipY: number
  legLRestSoleY: number
  legRRestSoleY: number
}

function ensureAvianRestSnapshot(rig: AvianStudioRig): AvianRestSnapshot {
  const ud = rig.root.userData
  if (!ud.__faunaAvianRest) {
    let legLSole = 0.002
    let legRSole = 0.002
    if (rig.legL) {
      if (rig.legL.restHipY === undefined) rig.legL.restHipY = rig.legL.hipPivot.position.y
      computeNodePositionInAncestorZeroGC(rig.legL.toesSplayPivot, rig.root, 0.0, _scratchVecA)
      legLSole = faunaClamp(_scratchVecA.y, 0.001, 0.006)
    }
    if (rig.legR) {
      if (rig.legR.restHipY === undefined) rig.legR.restHipY = rig.legR.hipPivot.position.y
      computeNodePositionInAncestorZeroGC(rig.legR.toesSplayPivot, rig.root, 0.0, _scratchVecA)
      legRSole = faunaClamp(_scratchVecA.y, 0.001, 0.006)
    }
    const snap: AvianRestSnapshot = {
      keelY: rig.keelBodyGroup.position.y,
      keelRotX: rig.keelBodyGroup.rotation.x,
      legLRestHipY: rig.legL ? rig.legL.restHipY! : 0,
      legRRestHipY: rig.legR ? rig.legR.restHipY! : 0,
      legLRestSoleY: legLSole,
      legRRestSoleY: legRSole,
    }
    ud.__faunaAvianRest = snap
  }
  return ud.__faunaAvianRest as AvianRestSnapshot
}

function solveSingleAvianLegZeroGC(
  leg: AvianAnatomicalLeg,
  legPhase01: number,
  dutyFactor: number,
  walkBlend: number,
  isWadingEgret: boolean,
  scratchKickRad: number,
  groundSlopeRad: number,
): number {
  const phi = ((legPhase01 % 1.0) + 1.0) % 1.0
  let tibioRot = 0.0
  let hockRot = 0.0
  let tarsusRot = 0.0
  let toeCurl = 0.0
  let swingEnv = 0.0

  if (Math.abs(scratchKickRad) > 0.001) {
    // Hen earth-scratching stroke: brisk backward kick + lifted flexed recovery!
    const lift = Math.max(0, -scratchKickRad)
    tibioRot = -0.34 + scratchKickRad * 0.55
    hockRot = 0.68 * lift + 0.18
    toeCurl = 0.55 * lift
    swingEnv = 0.85
  } else if (phi < dutyFactor) {
    // STANCE (`s`: 0.0 touchdown `+Z` -> 1.0 toe-off `-Z`)
    const s = phi / dutyFactor
    const strideAmp = (isWadingEgret ? 0.30 : 0.38) * walkBlend
    const midYield = Math.sin(s * Math.PI) * (isWadingEgret ? 0.08 : 0.11) * walkBlend
    tibioRot = -strideAmp * Math.cos(s * Math.PI) - midYield * 0.5
    // Reversed intertarsal hock yields backward slightly under mid-stance load
    hockRot = midYield * 1.15
    tarsusRot = 0.0
    toeCurl = 0.0
    swingEnv = 0.0
  } else {
    // SWING (`w`: 0.0 liftoff -> 0.5 high-stepped hock flexion & curled toes -> 1.0 splay touchdown)
    const w = (phi - dutyFactor) / Math.max(0.05, 1.0 - dutyFactor)
    const liftBell = Math.sin(w * Math.PI)
    const earlyLift = Math.sin(Math.pow(w, 0.75) * Math.PI)
    const strideAmp = (isWadingEgret ? 0.30 : 0.38) * walkBlend
    swingEnv = liftBell * walkBlend

    // High-stepping heron knee lift vs brisk poultry scurry
    const kneeHighLift = (isWadingEgret ? 0.52 : 0.34) * earlyLift * walkBlend
    const reversedHockFlex = (isWadingEgret ? 1.04 : 0.76) * earlyLift * walkBlend

    tibioRot = strideAmp * Math.cos(w * Math.PI) - kneeHighLift
    hockRot = reversedHockFlex
    tarsusRot = 0.0
    // Toes curl inward/downward during swing lift and splay flat just before touchdown!
    toeCurl = (isWadingEgret ? 0.68 : 0.52) * Math.sin(Math.min(1.0, w * 1.12) * Math.PI) * walkBlend
  }

  const distinctTibio = leg.tibiotarsusPivot !== leg.hipPivot
  const distinctTarsus = leg.tarsusPivot !== leg.hockPivot
  const distinctToes = leg.toesSplayPivot !== leg.footPivot

  if (distinctTibio) {
    leg.hipPivot.rotation.x = 0.0
    leg.tibiotarsusPivot.rotation.x = tibioRot
  } else {
    leg.hipPivot.rotation.x = tibioRot
  }

  if (distinctTarsus) {
    leg.hockPivot.rotation.x = hockRot
    leg.tarsusPivot.rotation.x = tarsusRot
  } else {
    leg.hockPivot.rotation.x = hockRot + tarsusRot
  }

  // Keep foot parallel to terrain in stance; curl toes inward during swing!
  const totalLegPitch = tibioRot + hockRot + tarsusRot
  const stanceFlatWeight = 1.0 - 0.55 * swingEnv
  const footLevelRot = -groundSlopeRad * stanceFlatWeight - totalLegPitch * stanceFlatWeight

  if (distinctToes) {
    leg.footPivot.rotation.x = footLevelRot
    leg.toesSplayPivot.rotation.x = toeCurl
    // Subtle plantar toe splay widening under body weight in stance (`1.05x`), gathering (`0.88x`) in swing!
    const splayX = 1.0 + 0.05 * (1.0 - swingEnv) * walkBlend - 0.12 * swingEnv
    leg.toesSplayPivot.scale.x = splayX
  } else {
    leg.footPivot.rotation.x = footLevelRot + toeCurl * 0.65
  }

  return swingEnv
}

/**
 * Solves zero-GC avian terrestrial, wading, soaring, and aquatic duck biomechanics.
 */
export function solveAvianMotionZeroGC(rig: AvianStudioRig, params: AvianMotionParams): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const st = rig.state
  const seed = st.seed
  const species = rig.species
  const rest = ensureAvianRestSnapshot(rig)

  // --------------------------------------------------------------------------
  // Branch 1: Soaring Cambered Flight (`soaring_egret`)
  // --------------------------------------------------------------------------
  if (species === 'soaring_egret') {
    const flapEnv = faunaClamp(
      params.flapEnvelope ?? (params.behavior === 'thermal_glide' ? 0.06 : 1.0),
      0.0,
      1.0,
    )
    st.glideBlend = faunaExpDamp(st.glideBlend, 1.0 - flapEnv, 6.0, safeDt)
    const activeFlap = 1.0 - st.glideBlend

    if (params.wingPhaseOverrideRad !== undefined) {
      st.wingPhaseRad = params.wingPhaseOverrideRad
    } else {
      st.wingPhaseRad = (st.wingPhaseRad + safeDt * 7.2) % FAUNA_TWO_PI
    }
    const phi = st.wingPhaseRad

    // Asymmetric avian wingbeat:
    // - Downstroke (`sin(phi) < 0`): outstretched wing sweeps down powerfully with cambered lift.
    // - Upstroke (`sin(phi) > 0`): shoulder rises while elbow & carpus/hand fold (`upstrokeFold`)
    //   with negative primary-feather aero-twist (`wristTwistX`) to slice upward with minimal drag!
    const strokeSin = Math.sin(phi)
    const upstrokeMask = Math.max(0, strokeSin)
    const lagSin = Math.sin(phi - 0.65)
    const tipLagSin = Math.sin(phi - 1.15)

    // Glide dihedral arch when `activeFlap -> 0`: shoulder +0.09, ulna -0.05, hand -0.06 + subtle thermal wind tremor
    const glideTremor = Math.sin(elapsed * 5.8 + seed) * 0.018 * st.glideBlend
    const shoulderZ = strokeSin * 0.54 * activeFlap + 0.09 * st.glideBlend
    const ulnaFoldZ =
      (lagSin * 0.34 - upstrokeMask * 0.38) * activeFlap - 0.05 * st.glideBlend
    const handFoldZ =
      (tipLagSin * 0.42 - upstrokeMask * 0.46) * activeFlap -
      0.06 * st.glideBlend +
      glideTremor
    // Negative pitch twist on upstroke (`rotation.x > 0` pitches leading edge down / feathers feathered)
    const aeroTwistX =
      (upstrokeMask * 0.32 - Math.max(0, -strokeSin) * 0.08) * activeFlap -
      0.03 * st.glideBlend

    const distinctUlnaR = rig.wingR.ulnaElbowPivot !== rig.wingR.shoulderPivot
    const distinctHandR = rig.wingR.handCarpusPivot !== rig.wingR.ulnaElbowPivot

    // Right wing (+X span: +Z rotation lifts wingtip UP, -Z sweeps wingtip DOWN)
    rig.wingR.shoulderPivot.rotation.z = shoulderZ
    rig.wingL.shoulderPivot.rotation.z = -shoulderZ

    if (distinctUlnaR) {
      rig.wingR.ulnaElbowPivot.rotation.z = ulnaFoldZ
      rig.wingL.ulnaElbowPivot.rotation.z = -ulnaFoldZ
      if (distinctHandR) {
        rig.wingR.handCarpusPivot.rotation.z = handFoldZ
        rig.wingR.handCarpusPivot.rotation.x = aeroTwistX
        rig.wingL.handCarpusPivot.rotation.z = -handFoldZ
        rig.wingL.handCarpusPivot.rotation.x = aeroTwistX
      } else {
        rig.wingR.ulnaElbowPivot.rotation.x = aeroTwistX
        rig.wingL.ulnaElbowPivot.rotation.x = aeroTwistX
      }
    } else {
      // 2-joint fallback (`shoulderPivot -> handCarpusPivot`)
      rig.wingR.handCarpusPivot.rotation.z = ulnaFoldZ + handFoldZ * 0.7
      rig.wingR.handCarpusPivot.rotation.x = aeroTwistX
      rig.wingL.handCarpusPivot.rotation.z = -(ulnaFoldZ + handFoldZ * 0.7)
      rig.wingL.handCarpusPivot.rotation.x = aeroTwistX
    }

    // Fuselage counter-heave & trailing heron legs stream
    rig.keelBodyGroup.position.y = rest.keelY - strokeSin * 0.024 * activeFlap
    rig.keelBodyGroup.rotation.x = rest.keelRotX + Math.cos(phi) * 0.035 * activeFlap
    rig.tailFanPivot.rotation.x = Math.sin(phi - 0.9) * 0.06 * activeFlap
    // Fan tail slightly wider during slow flap climbs, sleeker in fast glide
    rig.tailFanPivot.scale.x = 1.0 + 0.14 * activeFlap
    if (rig.trailingLegsPivot) {
      rig.trailingLegsPivot.rotation.x = Math.sin(phi - 0.85) * 0.065 * activeFlap
    }
    return
  }

  // --------------------------------------------------------------------------
  // Branch 2: Buoyant Northern Stream Duck (`stream_duck`)
  // --------------------------------------------------------------------------
  if (species === 'stream_duck') {
    const mode = params.behavior ?? 'duck_swim'
    const timer = params.modeTimerSec ?? elapsed
    const targetDabble =
      mode === 'duck_dabble' ? Math.sin(faunaClamp(timer / 1.7, 0.0, 1.0) * Math.PI) : 0.0
    st.dabbleBlend = faunaExpDamp(st.dabbleBlend, targetDabble, 7.5, safeDt)

    const isShaking = mode === 'duck_tail_shake'
    const waterBob = Math.sin(elapsed * 2.9 + seed) * 0.0075
    const waterPitch = Math.sin(elapsed * 2.5 + seed * 1.3) * 0.035
    const waterRoll = Math.cos(elapsed * 2.1 + seed * 0.7) * 0.032

    rig.keelBodyGroup.position.y = rest.keelY + waterBob - st.dabbleBlend * 0.026
    rig.keelBodyGroup.rotation.x = rest.keelRotX + waterPitch + st.dabbleBlend * 1.30
    rig.keelBodyGroup.rotation.z = waterRoll * (1.0 - st.dabbleBlend * 0.6)

    rig.neckBase.rotation.x = st.dabbleBlend * 0.34 + Math.sin(elapsed * 3.3 + seed) * 0.045
    rig.headPivot.rotation.y =
      st.dabbleBlend < 0.15 ? Math.sin(elapsed * 1.75 + seed * 1.9) * 0.24 : 0.0

    // Tail water-shake wag (`18 Hz`) vs calm swimming rudder sway
    rig.tailFanPivot.rotation.y =
      Math.sin(elapsed * (isShaking ? 19.0 : 4.2) + seed) * (isShaking ? 0.38 : 0.045)

    // Alternating submerged webbed paddles with asymmetric power vs. feathered return stroke!
    const padOmega = st.dabbleBlend > 0.2 ? 12.0 : 6.8
    const padPhi = elapsed * padOmega + seed
    const sL = Math.sin(padPhi)
    const sR = -sL
    if (rig.paddleL) {
      rig.paddleL.rotation.x = sL * 0.68
      // Feather webbed foot sideways/folded during forward recovery (`cos < 0`)
      rig.paddleL.rotation.z = Math.max(0, -Math.cos(padPhi)) * 0.25
    }
    if (rig.paddleR) {
      rig.paddleR.rotation.x = sR * 0.68
      rig.paddleR.rotation.z = -Math.max(0, Math.cos(padPhi)) * 0.25
    }
    if (rig.wakeRipple) {
      const pulse = 0.9 + 0.16 * Math.sin(elapsed * 4.1 + seed) + st.dabbleBlend * 0.22
      rig.wakeRipple.scale.set(pulse, 1.0, pulse)
    }

    stepBlinkEnvelopeZeroGC(elapsed, safeDt, seed, st.blinkAmount, st.nextBlinkAtSec, st)
    applyEyelidBlinkZeroGC(rig.eyelidL, st.blinkAmount)
    applyEyelidBlinkZeroGC(rig.eyelidR, st.blinkAmount)
    return
  }

  // --------------------------------------------------------------------------
  // Branch 3: Terrestrial Poultry (`rooster`, `hen`, `chick`) & Wading Egret (`wading_egret`)
  // --------------------------------------------------------------------------
  const isWadingEgret = species === 'wading_egret'
  const isChick = species === 'chick'
  const isRooster = species === 'rooster'
  const rawSpeed = Math.max(0, params.speedMps ?? 0)
  const mode: AvianBehaviorMode =
    params.behavior ??
    (rawSpeed > 0.02 ? (isWadingEgret ? 'wading_stalk' : 'walking') : 'idle_lookout')
  const modeTimer = params.modeTimerSec ?? elapsed
  const slopeRad = faunaClamp(params.groundSlopeRad ?? 0.0, -0.35, 0.35)

  const isWalking =
    mode === 'walking' || mode === 'wading_stalk' || (mode === 'idle_lookout' && rawSpeed > 0.025)
  st.walkBlend = faunaExpDamp(st.walkBlend, isWalking ? 1.0 : 0.0, 9.0, safeDt)
  st.peckBlend = faunaExpDamp(st.peckBlend, mode === 'foraging_peck' ? 1.0 : 0.0, 12.0, safeDt)
  st.scratchBlend = faunaExpDamp(st.scratchBlend, mode === 'ground_scratch' ? 1.0 : 0.0, 12.0, safeDt)
  st.crowBlend = faunaExpDamp(st.crowBlend, mode === 'rooster_crow' ? 1.0 : 0.0, 10.0, safeDt)

  const safeStride = Math.max(0.08, rig.strideLengthM || (isChick ? 0.11 : isWadingEgret ? 0.42 : 0.24))
  if (isWalking) {
    const effSpeed =
      rawSpeed > 0.01
        ? rawSpeed
        : isWadingEgret
          ? 0.18
          : isChick
            ? 0.32
            : 0.38
    st.gaitPhaseRad = (st.gaitPhaseRad + (effSpeed / safeStride) * FAUNA_TWO_PI * safeDt) % FAUNA_TWO_PI
  }
  const cycleU = ((st.gaitPhaseRad / FAUNA_TWO_PI) % 1.0 + 1.0) % 1.0

  // Reset leg hip baselines before solving
  if (rig.legL) rig.legL.hipPivot.position.y = rest.legLRestHipY
  if (rig.legR) rig.legR.hipPivot.position.y = rest.legRRestHipY
  rig.keelBodyGroup.position.y = rest.keelY

  const dutyFactor = isWadingEgret ? 0.64 : 0.58
  const isScratchKicking = mode === 'ground_scratch' && (modeTimer % 1.5) < 0.68
  const scratchWave = isScratchKicking ? Math.sin(modeTimer * Math.PI * 6.8) : 0.0

  let swingL = 0.0
  let swingR = 0.0
  if (rig.legL) {
    swingL = solveSingleAvianLegZeroGC(
      rig.legL,
      cycleU,
      dutyFactor,
      st.walkBlend,
      isWadingEgret,
      0.0,
      slopeRad,
    )
  }
  if (rig.legR) {
    swingR = solveSingleAvianLegZeroGC(
      rig.legR,
      cycleU + 0.5,
      dutyFactor,
      st.walkBlend,
      isWadingEgret,
      scratchWave,
      slopeRad,
    )
  }

  // Exact zero-GC avian plantar foot grounding (`y = 0.000m` within `[-0.006m, +0.012m]` across all 64 phases!)
  const rootScaleY = Math.max(0.2, rig.root.scale.y)
  if (rig.legL && rig.legR) {
    computeNodePositionInAncestorZeroGC(rig.legL.toesSplayPivot, rig.root, 0.0, _scratchVecA)
    const soleYL = _scratchVecA.y
    computeNodePositionInAncestorZeroGC(rig.legR.toesSplayPivot, rig.root, 0.0, _scratchVecA)
    const soleYR = _scratchVecA.y

    const targetYL = rest.legLRestSoleY
    const targetYR = rest.legRRestSoleY
    const errL = soleYL - targetYL
    const errR = soleYR - targetYR

    // Shift body & hips together by supporting stance foot delta so hip-to-body join never separates!
    const stanceErr =
      swingL < 0.12 && swingR < 0.12
        ? Math.min(errL, errR)
        : swingL < 0.12
          ? errL
          : swingR < 0.12
            ? errR
            : Math.min(errL, errR)

    const bodyShiftY = -stanceErr
    rig.keelBodyGroup.position.y = rest.keelY + bodyShiftY + st.crowBlend * 0.012

    // If limbs are direct children of `rig.root` (as in poultry & wading egret), shift their hips by the same delta
    // and lock each planted stance foot strictly onto `targetY`!
    const gainL = computeParentVerticalGainZeroGC(rig.legL.hipPivot, rig.root)
    const gainR = computeParentVerticalGainZeroGC(rig.legR.hipPivot, rig.root)
    if (rig.legL.hipPivot.parent === rig.root) {
      rig.legL.hipPivot.position.y += bodyShiftY / gainL
    }
    if (rig.legR.hipPivot.parent === rig.root) {
      rig.legR.hipPivot.position.y += bodyShiftY / gainR
    }

    // Fine per-foot stance lock + strict non-penetration floor
    computeNodePositionInAncestorZeroGC(rig.legL.toesSplayPivot, rig.root, 0.0, _scratchVecA)
    if (swingL < 0.22) {
      const wLock = 1.0 - swingL / 0.22
      rig.legL.hipPivot.position.y += ((targetYL - _scratchVecA.y) * wLock) / gainL
    } else if (_scratchVecA.y < 0.0005 / rootScaleY) {
      rig.legL.hipPivot.position.y += (0.0005 / rootScaleY - _scratchVecA.y) / gainL
    }

    computeNodePositionInAncestorZeroGC(rig.legR.toesSplayPivot, rig.root, 0.0, _scratchVecA)
    if (swingR < 0.22) {
      const wLock = 1.0 - swingR / 0.22
      rig.legR.hipPivot.position.y += ((targetYR - _scratchVecA.y) * wLock) / gainR
    } else if (_scratchVecA.y < 0.0005 / rootScaleY) {
      rig.legR.hipPivot.position.y += (0.0005 / rootScaleY - _scratchVecA.y) / gainR
    }
  }

  // --------------------------------------------------------------------------
  // True Avian Head-Fixation Thrust-and-Hold + Species Behavior Poses
  // --------------------------------------------------------------------------
  // Two footsteps per stride (`stepU` in `[0, 1)`):
  // - `0.00 .. 0.56` = HOLD/LOCK phase (neck retracts smoothly backward as body advances so head stays fixed in space!)
  // - `0.56 .. 1.00` = THRUST phase (neck snaps forward cleanly before locking again!)
  const stepU = (cycleU * 2.0) % 1.0
  let thrustHoldWave = 0.0
  if (stepU < 0.56) {
    // Smooth backward retraction from +1 (post-thrust) down to -1 (end of hold)
    const h = stepU / 0.56
    thrustHoldWave = 1.0 - 2.0 * (h * h * (3.0 - 2.0 * h))
  } else {
    // Crisp forward ballistic thrust from -1 up to +1
    const tr = (stepU - 0.56) / 0.44
    const snap = 1.0 - Math.pow(1.0 - tr, 2.4)
    thrustHoldWave = -1.0 + 2.0 * snap
  }

  let tgtBodyPitch = 0.02 - slopeRad
  let tgtBodyRoll = Math.sin(cycleU * FAUNA_TWO_PI) * (isWadingEgret ? 0.042 : 0.055) * st.walkBlend
  let tgtNeckBase = -0.04
  let tgtNeckMid = 0.0
  let tgtNeckUpper = 0.0
  let tgtHeadPitch = 0.0
  let tgtHeadYaw = 0.0
  let tgtWingFlap = 0.0
  let tgtBeakOpen = 0.0
  let neckStiffness = 16.0

  if (mode === 'walking' || mode === 'wading_stalk') {
    const thrustAmp = (isWadingEgret ? 0.14 : isChick ? 0.18 : 0.24) * st.walkBlend
    tgtBodyPitch = (isWadingEgret ? 0.05 : 0.07) - slopeRad
    tgtNeckBase = (isWadingEgret ? 0.08 : 0.12) + thrustHoldWave * thrustAmp
    tgtNeckMid = (isWadingEgret ? -0.10 : 0.04) - thrustHoldWave * thrustAmp * 0.35
    tgtNeckUpper = -thrustHoldWave * thrustAmp * 0.35
    tgtHeadPitch = -tgtBodyPitch * 0.35 - thrustHoldWave * thrustAmp * 0.25
    tgtHeadYaw = isWadingEgret ? Math.sin(elapsed * 1.2 + seed) * 0.22 : 0.0
  } else if (mode === 'foraging_peck') {
    // Rapid 7 Hz multi-tap grain pecking!
    const burstEnv = (modeTimer % 0.95) < 0.68 ? 1.0 : 0.18
    const peckTap = Math.abs(Math.sin(modeTimer * Math.PI * 7.0)) * burstEnv
    tgtBodyPitch = (isChick ? 0.34 : 0.42) + peckTap * 0.14 - slopeRad
    tgtNeckBase = 0.48 + peckTap * 0.36
    tgtNeckMid = 0.16 + peckTap * 0.14
    tgtHeadPitch = 0.14 + peckTap * 0.12
    tgtHeadYaw = Math.sin(modeTimer * 4.2 + seed) * 0.08
    tgtBeakOpen = peckTap * 0.16
    neckStiffness = 28.0
  } else if (mode === 'ground_scratch') {
    if (isScratchKicking) {
      tgtBodyRoll = -0.08
      tgtBodyPitch = 0.18 - slopeRad
      tgtNeckBase = 0.24
      tgtHeadPitch = 0.12
    } else {
      // Alert saccadic courtyard scan after scratching earth!
      tgtBodyPitch = -0.06 - slopeRad
      tgtNeckBase = -0.16
      const saccadeStep = Math.floor(modeTimer * 3.1)
      tgtHeadYaw = ((saccadeStep % 3) - 1) * 0.42
    }
  } else if (mode === 'rooster_crow') {
    // Proud highland rooster chest-swell crow + 4-beat celebratory wing-flap!
    const crowEnv = Math.sin(faunaClamp((modeTimer % 1.8) / 1.8, 0.0, 1.0) * Math.PI)
    tgtBodyPitch = -0.26 - crowEnv * 0.08
    tgtNeckBase = -0.28 - crowEnv * 0.10
    tgtNeckMid = -0.12
    tgtHeadPitch = -0.18 + Math.sin(modeTimer * 16.0) * 0.03 * crowEnv
    tgtBeakOpen = 0.34 * crowEnv
    tgtWingFlap = 0.32 + Math.abs(Math.sin(modeTimer * Math.PI * 7.8)) * 0.86
  } else if (mode === 'egret_coil') {
    // Laser-aimed S-neck coil over shallow Sông Gâm water before strike!
    tgtBodyPitch = 0.18
    tgtNeckBase = 0.38
    tgtNeckMid = -0.56
    tgtNeckUpper = -0.18
    tgtHeadPitch = 0.64
    neckStiffness = 14.0
  } else if (mode === 'egret_spear_strike') {
    // Ballistic lightning S-neck uncoil fish-spear strike!
    tgtBodyPitch = 0.38
    tgtNeckBase = 0.94
    tgtNeckMid = 0.38
    tgtNeckUpper = 0.16
    tgtHeadPitch = 0.26
    tgtBeakOpen = 0.24
    neckStiffness = 38.0
  } else if (mode === 'egret_swallow') {
    // Skyward head-toss & 14 Hz throat gulp!
    const gulp = Math.sin(modeTimer * 14.0) * 0.08
    tgtBodyPitch = -0.10
    tgtNeckBase = -0.24 + gulp
    tgtNeckMid = 0.14
    tgtHeadPitch = -0.46 + gulp
    tgtBeakOpen = 0.09
  } else {
    // Calm poised S-curve lookout / idle breathe + saccadic bird head scan
    const saccadeIdx = Math.floor(elapsed * 0.9 + (seed % 7))
    tgtBodyPitch = Math.sin(elapsed * 2.4 + seed) * 0.025 - slopeRad
    tgtNeckBase = isWadingEgret ? 0.03 : -0.05 + Math.sin(elapsed * 2.8 + seed) * 0.03
    tgtNeckMid = isWadingEgret ? -0.08 : 0.0
    tgtHeadPitch = isWadingEgret ? 0.06 : 0.02
    tgtHeadYaw = (faunaSeededUnit(seed, saccadeIdx) - 0.5) * 0.62
  }

  st.bodyPitchRad = faunaExpDamp(st.bodyPitchRad, tgtBodyPitch, 14.0, safeDt)
  st.bodyRollRad = faunaExpDamp(st.bodyRollRad, tgtBodyRoll, 12.0, safeDt)
  st.neckBasePitchRad = faunaExpDamp(st.neckBasePitchRad, tgtNeckBase, neckStiffness, safeDt)
  st.neckMidPitchRad = faunaExpDamp(st.neckMidPitchRad, tgtNeckMid, neckStiffness, safeDt)
  st.neckUpperPitchRad = faunaExpDamp(st.neckUpperPitchRad, tgtNeckUpper, neckStiffness, safeDt)
  st.headPitchRad = faunaExpDamp(st.headPitchRad, tgtHeadPitch, neckStiffness, safeDt)
  st.headYawRad = faunaExpDampAngle(st.headYawRad, tgtHeadYaw, 15.0, safeDt)
  st.beakOpenRad = faunaExpDamp(st.beakOpenRad, tgtBeakOpen, 24.0, safeDt)

  rig.keelBodyGroup.rotation.set(rest.keelRotX + st.bodyPitchRad, 0, st.bodyRollRad)

  const distinctMid = rig.neckMid !== rig.neckBase
  const distinctUpper = rig.neckUpper !== rig.neckMid && rig.neckUpper !== rig.neckBase

  if (distinctMid && distinctUpper) {
    rig.neckBase.rotation.x = st.neckBasePitchRad
    rig.neckMid.rotation.x = st.neckMidPitchRad
    rig.neckUpper.rotation.x = st.neckUpperPitchRad
  } else if (distinctMid) {
    rig.neckBase.rotation.x = st.neckBasePitchRad
    rig.neckMid.rotation.x = st.neckMidPitchRad + st.neckUpperPitchRad
  } else {
    rig.neckBase.rotation.x = st.neckBasePitchRad + st.neckMidPitchRad + st.neckUpperPitchRad
  }

  rig.headPivot.rotation.set(st.headPitchRad, st.headYawRad, 0)
  if (rig.beakLower) {
    rig.beakLower.rotation.x = st.beakOpenRad
  }

  // Rooster crimson wattles swing with head thrust & crow!
  if (rig.wattlePivotL && rig.wattlePivotR) {
    const wattleSwing = -st.headPitchRad * 0.55 + Math.sin(elapsed * 8.5 + seed) * 0.08 * (st.walkBlend + st.crowBlend)
    rig.wattlePivotL.rotation.x = wattleSwing
    rig.wattlePivotR.rotation.x = wattleSwing
  }

  // Folded / flapping terrestrial wings (`wingL`, `wingR`)
  const wingFlap = faunaExpDamp(rig.wingR.shoulderPivot.rotation.z, tgtWingFlap, 20.0, safeDt)
  rig.wingR.shoulderPivot.rotation.z = wingFlap
  rig.wingL.shoulderPivot.rotation.z = -wingFlap
  if (rig.wingR.ulnaElbowPivot !== rig.wingR.shoulderPivot) {
    rig.wingR.ulnaElbowPivot.rotation.z = wingFlap * 0.35
    rig.wingL.ulnaElbowPivot.rotation.z = -wingFlap * 0.35
  }

  // Sickle / fan tail counter-pitch & sway + egret lacy breeding plumes
  st.tailSwayYawRad = faunaExpDamp(
    st.tailSwayYawRad,
    Math.sin(elapsed * 3.4 + seed) * 0.065 + st.bodyRollRad * 0.85,
    10.0,
    safeDt,
  )
  rig.tailFanPivot.rotation.set(
    -st.bodyPitchRad * 0.35 + Math.sin(elapsed * 4.1 + seed) * 0.04,
    st.tailSwayYawRad,
    0,
  )

  if (rig.breastPlumesPivot) {
    rig.breastPlumesPivot.rotation.x = Math.sin(elapsed * 2.8 + seed) * 0.06 - st.bodyPitchRad * 0.45
  }
  if (rig.backPlumesPivot) {
    rig.backPlumesPivot.rotation.x = Math.sin(elapsed * 2.4 + seed + 1.1) * 0.05
  }
  if (isRooster && mode === 'rooster_crow') {
    // Subtle chest-swell scale during crow
    const swell = 1.0 + 0.045 * st.crowBlend
    rig.keelBodyGroup.scale.set(swell, swell, 1.0)
  } else if (isRooster) {
    rig.keelBodyGroup.scale.set(1.0, 1.0, 1.0)
  }

  stepBlinkEnvelopeZeroGC(elapsed, safeDt, seed, st.blinkAmount, st.nextBlinkAtSec, st)
  applyEyelidBlinkZeroGC(rig.eyelidL, st.blinkAmount)
  applyEyelidBlinkZeroGC(rig.eyelidR, st.blinkAmount)
}

// ============================================================================
// 4. 5-Segment Carangiform Fish Quadratic Wave & Opercular Gill Breathing
// ============================================================================

/**
 * Solves a 5-segment carangiform piscine axial traveling wave (`headOperculum -> trunkAnt ->
 * trunkMid -> caudalPeduncle -> caudalFin`) with a strict quadratic nose-to-tail amplitude
 * envelope (`0.04 -> 1.0`, guaranteeing `amp(caudalFin) > 8.0 * amp(headOperculum)`),
 * rhythmic opercular gill breathing, pectoral sculling, and catfish barbel trail.
 */
export function solveCarangiformFishZeroGC(
  rig: CarangiformFishRig,
  params: CarangiformFishMotionParams,
): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const st = rig.state
  const isCatfish = rig.variant === 'ca_lang_catfish'

  const targetSpeedScale = faunaClamp(params.speedScale ?? 1.0, 0.15, 3.2)
  st.smoothedSpeedScale = faunaExpDamp(st.smoothedSpeedScale, targetSpeedScale, 7.5, safeDt)
  st.turnCurvatureBias = faunaExpDamp(
    st.turnCurvatureBias,
    faunaClamp(params.turnCurvature ?? 0.0, -0.8, 0.8),
    6.5,
    safeDt,
  )

  const baseOmega = isCatfish ? 6.8 : 7.8
  if (safeDt > 0) {
    st.swimPhaseRad = (st.swimPhaseRad + baseOmega * st.smoothedSpeedScale * safeDt) % FAUNA_TWO_PI
    st.gillPhaseRad = (st.gillPhaseRad + FAUNA_TWO_PI * (1.55 + 0.45 * st.smoothedSpeedScale) * safeDt) % FAUNA_TWO_PI
  } else {
    st.swimPhaseRad = (baseOmega * st.smoothedSpeedScale * elapsed + (st.seed % 79) * 0.37) % FAUNA_TWO_PI
    st.gillPhaseRad = (FAUNA_TWO_PI * 1.8 * elapsed + st.seed) % FAUNA_TWO_PI
  }

  const phi = st.swimPhaseRad
  const ampScale = faunaClamp(0.68 + 0.34 * st.smoothedSpeedScale, 0.65, 1.55)
  const cBias = st.turnCurvatureBias

  // Quadratic nose-to-tail carangiform envelope (`0.04 -> 0.19 -> 0.44 -> 0.74 -> 1.00`):
  // Steady anterior head (`0.036 * ampScale`) vs fluid high-amplitude caudal fin (`0.365 * ampScale` = 10.1x head!)
  const maxTailAmp = (isCatfish ? 0.35 : 0.37) * ampScale
  rig.headOperculum.rotation.y = -0.04 * maxTailAmp * Math.sin(phi) + cBias * 0.05
  rig.trunkAnt.rotation.y = 0.19 * maxTailAmp * Math.sin(phi - 0.68) + cBias * 0.16
  rig.trunkMid.rotation.y = 0.44 * maxTailAmp * Math.sin(phi - 1.36) + cBias * 0.24
  rig.caudalPeduncle.rotation.y = 0.74 * maxTailAmp * Math.sin(phi - 2.04) + cBias * 0.30
  rig.caudalFin.rotation.y = 1.0 * maxTailAmp * Math.sin(phi - 2.72) + cBias * 0.34

  // Opercular gill plate breathing (`gillL` flares `-Y` yaw outward, `gillR` flares `+Y` yaw outward)
  const gillFlare = 0.045 + 0.055 * (0.5 + 0.5 * Math.sin(st.gillPhaseRad))
  rig.gillL.rotation.y = -gillFlare
  rig.gillR.rotation.y = gillFlare

  // Pectoral fins: active sculling during slow coasting, tucked sleekly back during fast burst darts!
  const coastFactor = faunaClamp(1.45 - st.smoothedSpeedScale * 0.55, 0.25, 1.25)
  const scullWave = Math.sin(phi * 0.85) * 0.22 * coastFactor
  rig.pectoralL.rotation.z = -0.18 * coastFactor + scullWave
  rig.pectoralR.rotation.z = 0.18 * coastFactor - scullWave
  rig.pectoralL.rotation.y = -0.12 * (1.3 - coastFactor)
  rig.pectoralR.rotation.y = 0.12 * (1.3 - coastFactor)

  // Secondary dorsal fin & Cá Lăng maxillary whisker barbel fluid trail
  rig.dorsalFin.rotation.z = Math.sin(phi - 1.55) * 0.08 * ampScale
  if (rig.barbelL) {
    rig.barbelL.rotation.y = 0.06 * Math.sin(phi - 0.45) - cBias * 0.18
    rig.barbelL.rotation.z = 0.04 * Math.cos(phi * 0.7)
  }
  if (rig.barbelR) {
    rig.barbelR.rotation.y = 0.06 * Math.sin(phi - 0.45) - cBias * 0.18
    rig.barbelR.rotation.z = -0.04 * Math.cos(phi * 0.7)
  }
  if (rig.chinBarbelL) rig.chinBarbelL.rotation.x = 0.05 * Math.sin(phi - 0.3)
  if (rig.chinBarbelR) rig.chinBarbelR.rotation.x = 0.05 * Math.cos(phi - 0.3)
}

// ============================================================================
// 5. Lepidoptera Clap-and-Fling Wingbeat & Thorax/Abdomen Counter-Pitch Solver
// ============================================================================

/**
 * Solves `Papilio paris` swallowtail butterfly biomechanics:
 *  - Asymmetric high dorsal clap (`+1.16 rad`) & ventral cambered fling (`-0.52 rad`),
 *  - Phase-lagged hindwing swallowtail ripple (`-0.36 rad` lag behind forewings),
 *  - Thorax & segmented abdomen aerodynamic counter-pitch,
 *  - Serene slow wing-basking & nectar-sipping proboscis uncoil when perched on wildflowers.
 */
export function solveButterflyMotionZeroGC(
  rig: ButterflyLepidopteraRig,
  params: ButterflyMotionParams,
): void {
  const safeDt = faunaClamp(params.dt, 0.0, 0.1)
  const elapsed = params.elapsed
  const st = rig.state

  const targetBask = params.isPerchedBasking ? 1.0 : 0.0
  st.baskBlend = faunaExpDamp(st.baskBlend, targetBask, 6.0, safeDt)
  const flightBlend = 1.0 - st.baskBlend

  const flapHz = params.flapHz ?? 11.2
  if (safeDt > 0) {
    st.wingPhaseRad = (st.wingPhaseRad + FAUNA_TWO_PI * flapHz * safeDt) % FAUNA_TWO_PI
  } else {
    st.wingPhaseRad = (FAUNA_TWO_PI * flapHz * elapsed + st.seed) % FAUNA_TWO_PI
  }

  const glideFactor = faunaClamp(params.glideFactor ?? 0.0, 0.0, 1.0)
  const activeStrokeWeight = (1.0 - glideFactor * 0.82) * flightBlend

  // Asymmetric clap-and-fling forewing & phase-lagged swallowtail hindwing waves
  const foreSin = Math.sin(st.wingPhaseRad)
  const hindSin = Math.sin(st.wingPhaseRad - 0.38)

  const shapedFore = foreSin >= 0 ? Math.pow(foreSin, 0.72) * 1.16 : foreSin * 0.54
  const shapedHind = hindSin >= 0 ? Math.pow(hindSin, 0.76) * 1.08 : hindSin * 0.48

  // Sunlit cambered glide angle (`+0.18 rad` V-dihedral) + slow perched flower-basking (`0.55 Hz`)
  const glideAngle = 0.18 + Math.sin(elapsed * 4.8 + st.seed) * 0.06
  const baskAngle = 0.24 + (0.5 + 0.5 * Math.sin(elapsed * FAUNA_TWO_PI * 0.52 + st.seed)) * 0.78

  const foreAngle =
    (shapedFore * activeStrokeWeight + glideAngle * glideFactor * flightBlend) +
    baskAngle * st.baskBlend
  const hindAngle =
    (shapedHind * activeStrokeWeight + (glideAngle - 0.04) * glideFactor * flightBlend) +
    (baskAngle - 0.05) * st.baskBlend

  rig.forewingR.rotation.z = foreAngle
  rig.forewingL.rotation.z = -foreAngle

  if (rig.hindwingR !== rig.forewingR) {
    rig.hindwingR.rotation.z = hindAngle
    rig.hindwingL.rotation.z = -hindAngle
    // Subtle aero feathering pitch on forewing vs hindwing
    const featherPitch = Math.cos(st.wingPhaseRad) * 0.12 * activeStrokeWeight
    rig.forewingR.rotation.x = featherPitch
    rig.forewingL.rotation.x = featherPitch
  }

  // Thorax & abdomen counter-pitch during powerful clap-and-fling downstrokes!
  const tgtThoraxPitch = (-0.12 - foreSin * 0.09 * activeStrokeWeight) * flightBlend - 0.06 * st.baskBlend
  const tgtAbdomenPitch = (0.14 + Math.sin(st.wingPhaseRad - 0.85) * 0.22 * activeStrokeWeight) * flightBlend
  st.thoraxPitchRad = faunaExpDamp(st.thoraxPitchRad, tgtThoraxPitch, 18.0, safeDt)
  st.abdomenPitchRad = faunaExpDamp(st.abdomenPitchRad, tgtAbdomenPitch, 16.0, safeDt)

  rig.thoraxPivot.rotation.x = st.thoraxPitchRad
  if (rig.abdomenPivot !== rig.thoraxPivot) {
    rig.abdomenPivot.rotation.x = st.abdomenPitchRad
  }

  // Proboscis uncoils gently to sip wildflower nectar while perched!
  if (rig.proboscisPivot) {
    rig.proboscisPivot.rotation.x = st.baskBlend * (0.55 + Math.sin(elapsed * 5.2) * 0.08)
  }
  if (rig.antennaL && rig.antennaR) {
    const antTwitch = Math.sin(elapsed * 6.4 + st.seed) * 0.08
    rig.antennaL.rotation.x = antTwitch
    rig.antennaR.rotation.x = -antTwitch
  }
}
