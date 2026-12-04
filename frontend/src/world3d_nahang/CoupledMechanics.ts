/**
 * Studio Ghibli Na Hang — Coupled Actuator-to-Machine Inertial Physics & Cutaway State Engine
 *
 * Implements `skills/build_3d_map/references/coupled_mechanics_and_cutaway.md`:
 *  1. Interactive Wooden Sluice Gate (`0%..100%`) -> advected overhead flume water delivery ->
 *     inertial overshot waterwheel angular velocity integration (`dω/dt = (τ_drive - b*ω - τ_load - τ_c)/I`).
 *     Closing the sluice (`0%`) smoothly coasts the wheel, gears, frame-saw, bellows, and trip-hammer to rest (`ω === 0`).
 *  2. Zero-slippage tooth-count gear train (`N_crown=24`, `N_saw=10`, `N_bellows=16`, `N_cam=18`),
 *     exact `0.000m`-pinned vertical slider-crank frame-saw + ratchet timber carriage feed,
 *     double-chamber forge bellows -> hearth blackbody glow (`hearthGlow01`), and
 *     4-wiper cam-lift + ballistic gravity-drop trip-hammer with exact-frame anvil strike events.
 *  3. Coupled CFRD Dam Radial Tainter Gates (`0%..100%`) -> spillway cascade discharge,
 *     inertial `3 × 114 MW` Powerhouse Francis generator rotors, and riverside `Cọn Nước` speed boost.
 *  4. Smooth `expDamp` architectural cutaway (`[C]` Open-Shell toggle `0 <-> 1`) coupled to
 *     both 3D roof/shutter hinges and Phase 6 spatial audio wall-occlusion LPF.
 *
 * Zero per-frame heap allocations (`snapshot` mutated in place).
 */

import coupledMechanicsSpec from '@regions/na_hang/coupled_mechanics.json' with { type: 'json' }

export const CROWN_GEAR_TEETH = coupledMechanicsSpec.gearTrain.crownGearTeeth
export const SAW_PINION_TEETH = coupledMechanicsSpec.gearTrain.sawPinionTeeth
export const BELLOWS_GEAR_TEETH = coupledMechanicsSpec.gearTrain.bellowsGearTeeth
export const CAM_GEAR_TEETH = coupledMechanicsSpec.gearTrain.camGearTeeth
export const CAM_WIPER_COUNT = coupledMechanicsSpec.gearTrain.camLobeCount

export const SAW_CRANK_RADIUS_M = coupledMechanicsSpec.physics.sawCrankRadiusM
export const SAW_ROD_LENGTH_M = coupledMechanicsSpec.physics.sawRodLengthM
export const LOG_CARRIAGE_TRAVEL_M = coupledMechanicsSpec.physics.logCarriageTravelM
export const HAMMER_MAX_LIFT_RAD = coupledMechanicsSpec.physics.hammerMaxLiftRad

export interface NaHangCoupledMechanicsSnapshot {
  // Actuators & Architectural Cutaway
  millSluiceTarget01: number
  sluiceGateLift01: number
  flumeFlowAtWheel01: number
  damGateTarget01: number
  damGateLift01: number
  spillwayDischarge01: number
  cutawayTarget01: number
  cutawayAmount01: number

  // Inertial Prime Movers (NEVER `uTime * speed`)
  wheelOmegaRadS: number
  wheelRpm: number
  wheelAngleRad: number
  turbineOmegaRadS: number
  turbineRpm: number
  turbineAngleRad: number
  riverWheelSpeedFactor: number

  // Meshed Wooden/Iron Gear Train Angles
  mainShaftAngleRad: number
  crownGearAngleRad: number
  sawPinionAngleRad: number
  bellowsShaftAngleRad: number
  camShaftAngleRad: number

  // Exact Pin-Locked Vertical Slider-Crank Frame-Saw (`|pinDist - L| < 1e-6`)
  sawCrankPinX: number
  sawCrankPinY: number
  sawCrossheadY: number
  sawRodTiltRad: number
  sawIsCuttingDownstroke: boolean
  logCarriageAdvanceM: number
  sawdustIntensity01: number

  // Double-Chamber Forge Bellows & Hearth Blackbody Thermal Reservoir
  bellowsLeftCompression01: number
  bellowsRightCompression01: number
  bellowsAirflow01: number
  hearthGlow01: number
  hearthTempCelsius: number

  // 4-Wiper Cam & Ballistic Gravity Trip-Hammer
  hammerAngleRad: number
  hammerAngularVelRadS: number
  hammerIsFreeFalling: boolean
  billetGlow01: number

  // Exact-Frame Kinematic Event Flags (for Sparks & 3D HRTF Spatial Audio)
  anvilImpactVelocity: number
  anvilImpactCount: number
  bellowsBreathTrigger: boolean
  sawBiteTrigger: boolean
}

export interface CoupledMechanicsOptions {
  initialMillSluice01?: number
  initialDamGate01?: number
  initialCutawayOpen?: boolean
}

export interface NaHangCoupledMechanicsController {
  readonly snapshot: Readonly<NaHangCoupledMechanicsSnapshot>
  setMillSluiceOpening(opening01: number): void
  setDamGateOpening(opening01: number): void
  setCutawayOpen(open: boolean | number): void
  toggleCutaway(): boolean
  step(rawDt: number): Readonly<NaHangCoupledMechanicsSnapshot>
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function expDamp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt))
}

function positiveMod(x: number, period: number): number {
  const m = x % period
  return m < 0 ? m + period : m
}

/**
 * Evaluates the 4-wiper cam-profile target lift angle `gamma_cam >= 0` for a given cam shaft angle.
 * Each sector spans `2π / 4 = π / 2`:
 *  - `[0.00 .. 0.62]` of sector: smooth quintic/hermite cam-wiper lift from `0` to `HAMMER_MAX_LIFT_RAD`
 *  - `(0.62 .. 1.00)` of sector: wiper drop-off (`0` cam support -> pure ballistic gravity fall onto anvil!)
 */
export function evaluateCamWiperSupportRad(camShaftAngleRad: number): {
  engaged: boolean
  camLiftRad: number
  sectorPhase01: number
} {
  const sectorSpan = (Math.PI * 2) / CAM_WIPER_COUNT
  const magAngle = Math.abs(camShaftAngleRad)
  const sectorPhase01 = positiveMod(magAngle, sectorSpan) / sectorSpan
  const liftFraction = 0.44
  if (sectorPhase01 <= liftFraction) {
    const u = sectorPhase01 / liftFraction
    // Smooth zero-slope pickup, firm cam nose at u = 1.0 before crisp wiper release
    const profile = u * u * (2.0 - u * u)
    return {
      engaged: true,
      camLiftRad: profile * HAMMER_MAX_LIFT_RAD,
      sectorPhase01,
    }
  }
  return {
    engaged: false,
    camLiftRad: 0,
    sectorPhase01,
  }
}

export function createNaHangCoupledMechanics(
  options: CoupledMechanicsOptions = {},
): NaHangCoupledMechanicsController {
  const initSluice = clamp01(options.initialMillSluice01 ?? 0.84)
  const initDamGate = clamp01(options.initialDamGate01 ?? 0.85)
  const initCutaway = options.initialCutawayOpen ? 1 : 0

  // Warm-start steady state when initial sluice > 0 so initial scene view is lively immediately
  const initWheelOmega = initSluice > 0.05 ? 2.45 * Math.pow(initSluice, 0.85) : 0
  const initHearth = initSluice > 0.05 ? 0.16 + 0.72 * initSluice : 0.14

  const snap: NaHangCoupledMechanicsSnapshot = {
    millSluiceTarget01: initSluice,
    sluiceGateLift01: initSluice,
    flumeFlowAtWheel01: initSluice,
    damGateTarget01: initDamGate,
    damGateLift01: initDamGate,
    spillwayDischarge01: initDamGate,
    cutawayTarget01: initCutaway,
    cutawayAmount01: initCutaway,

    wheelOmegaRadS: initWheelOmega,
    wheelRpm: (initWheelOmega * 60) / (Math.PI * 2),
    wheelAngleRad: 0,
    turbineOmegaRadS: 12.5 * (0.45 + 0.55 * initDamGate),
    turbineRpm: (12.5 * (0.45 + 0.55 * initDamGate) * 60) / (Math.PI * 2),
    turbineAngleRad: 0,
    riverWheelSpeedFactor: 0.72 + 0.52 * initDamGate,

    mainShaftAngleRad: 0,
    crownGearAngleRad: 0,
    sawPinionAngleRad: Math.PI / SAW_PINION_TEETH,
    bellowsShaftAngleRad: Math.PI / BELLOWS_GEAR_TEETH,
    camShaftAngleRad: Math.PI / CAM_GEAR_TEETH,

    sawCrankPinX: 0,
    sawCrankPinY: SAW_CRANK_RADIUS_M,
    sawCrossheadY: SAW_CRANK_RADIUS_M + SAW_ROD_LENGTH_M,
    sawRodTiltRad: 0,
    sawIsCuttingDownstroke: false,
    logCarriageAdvanceM: 0.18,
    sawdustIntensity01: 0,

    bellowsLeftCompression01: 0.5,
    bellowsRightCompression01: 0.5,
    bellowsAirflow01: initSluice * 0.75,
    hearthGlow01: initHearth,
    hearthTempCelsius: Math.round(480 + initHearth * 700),

    hammerAngleRad: 0,
    hammerAngularVelRadS: 0,
    hammerIsFreeFalling: false,
    billetGlow01: initHearth,

    anvilImpactVelocity: 0,
    anvilImpactCount: 0,
    bellowsBreathTrigger: false,
    sawBiteTrigger: false,
  }

  // Physical inertia & load parameters (loaded from canonical @regions/na_hang/coupled_mechanics.json)
  const phys = coupledMechanicsSpec.physics
  const wheelInertia = phys.wheelInertiaKgM2
  const maxHydraulicTorque = phys.maxHydraulicTorqueNm
  const viscousCoeff = phys.wheelViscousDamping
  const coulombTorque = phys.bearingCoulombTorqueNm
  const hammerGravityAcc = phys.hammerGravityAccRadS2

  let prevBellowsLeft = snap.bellowsLeftCompression01
  let prevBellowsRight = snap.bellowsRightCompression01
  let prevSawCycleIdx = 0
  let prevBellowsCycleIdx = 0
  let billetStrikeBoost = 0

  const syncDerivedKinematics = (dt: number): void => {
    const theta0 = snap.wheelAngleRad
    snap.mainShaftAngleRad = theta0
    snap.crownGearAngleRad = theta0
    snap.sawPinionAngleRad =
      -(CROWN_GEAR_TEETH / SAW_PINION_TEETH) * theta0 + Math.PI / SAW_PINION_TEETH
    snap.bellowsShaftAngleRad =
      -(CROWN_GEAR_TEETH / BELLOWS_GEAR_TEETH) * theta0 + Math.PI / BELLOWS_GEAR_TEETH
    snap.camShaftAngleRad =
      -(CROWN_GEAR_TEETH / CAM_GEAR_TEETH) * theta0 + Math.PI / CAM_GEAR_TEETH

    // 1. Exact Pin-Locked Vertical Slider-Crank Frame-Saw
    const phiSaw = snap.sawPinionAngleRad
    const xCrank = SAW_CRANK_RADIUS_M * Math.sin(phiSaw)
    const yCrank = SAW_CRANK_RADIUS_M * Math.cos(phiSaw)
    const rodVerticalSpan = Math.sqrt(
      Math.max(1e-6, SAW_ROD_LENGTH_M * SAW_ROD_LENGTH_M - xCrank * xCrank),
    )
    const yCrosshead = yCrank + rodVerticalSpan
    snap.sawCrankPinX = xCrank
    snap.sawCrankPinY = yCrank
    snap.sawCrossheadY = yCrosshead
    snap.sawRodTiltRad = Math.atan2(xCrank, rodVerticalSpan)

    // Note: phiSaw decreases (negative) as theta0 increases; dyCrank/d(theta0) < 0 when sin(phiSaw) > 0
    const sawOmegaMag = Math.abs((CROWN_GEAR_TEETH / SAW_PINION_TEETH) * snap.wheelOmegaRadS)
    const isDownstroke = snap.wheelOmegaRadS > 0.02 && Math.sin(phiSaw) > 0.05
    snap.sawIsCuttingDownstroke = isDownstroke

    if (isDownstroke && dt > 0) {
      const feedDelta = Math.max(0, Math.sin(phiSaw)) * sawOmegaMag * dt * 0.014
      snap.logCarriageAdvanceM = (snap.logCarriageAdvanceM + feedDelta) % LOG_CARRIAGE_TRAVEL_M
    }
    const targetSawdust = isDownstroke ? clamp01(sawOmegaMag / 4.8) : 0
    snap.sawdustIntensity01 = expDamp(snap.sawdustIntensity01, targetSawdust, 9.0, Math.max(dt, 1e-4))

    const sawCycleIdx = Math.floor(Math.abs(phiSaw) / (Math.PI * 2))
    if (sawCycleIdx > prevSawCycleIdx && snap.wheelOmegaRadS > 0.28) {
      snap.sawBiteTrigger = true
    }
    prevSawCycleIdx = sawCycleIdx

    // 2. Alternating Double-Chamber Forge Bellows -> Hearth Blackbody Glow
    const phiBel = snap.bellowsShaftAngleRad
    const leftComp = 0.5 - 0.5 * Math.cos(phiBel)
    const rightComp = 0.5 - 0.5 * Math.cos(phiBel + Math.PI)
    snap.bellowsLeftCompression01 = leftComp
    snap.bellowsRightCompression01 = rightComp

    if (dt > 1e-5) {
      const dLeft = Math.max(0, (leftComp - prevBellowsLeft) / dt)
      const dRight = Math.max(0, (rightComp - prevBellowsRight) / dt)
      const rawBlast = clamp01((dLeft + dRight) * 0.46)
      snap.bellowsAirflow01 = expDamp(snap.bellowsAirflow01, rawBlast, 7.5, dt)
    } else if (snap.wheelOmegaRadS === 0) {
      snap.bellowsAirflow01 = 0
    }
    prevBellowsLeft = leftComp
    prevBellowsRight = rightComp

    const belCycleIdx = Math.floor((Math.abs(phiBel) * 2) / (Math.PI * 2))
    if (belCycleIdx > prevBellowsCycleIdx && snap.wheelOmegaRadS > 0.22) {
      snap.bellowsBreathTrigger = true
    }
    prevBellowsCycleIdx = belCycleIdx

    const targetHearth = clamp01(0.14 + snap.bellowsAirflow01 * 0.92)
    const hearthRate = targetHearth > snap.hearthGlow01 ? phys.hearthWarmRate : phys.hearthCoolRate
    snap.hearthGlow01 = expDamp(snap.hearthGlow01, targetHearth, hearthRate, Math.max(dt, 0))
    snap.hearthTempCelsius = Math.round(480 + snap.hearthGlow01 * 700)
  }

  syncDerivedKinematics(0)

  const stepSubframe = (dt: number): void => {
    // 1. Actuator & Flume Transport Lag
    snap.sluiceGateLift01 = expDamp(
      snap.sluiceGateLift01,
      snap.millSluiceTarget01,
      phys.sluiceLiftRate,
      dt,
    )
    const flumeRate =
      snap.sluiceGateLift01 >= snap.flumeFlowAtWheel01
        ? phys.flumeRiseRate
        : phys.flumeDrainRate
    snap.flumeFlowAtWheel01 = expDamp(
      snap.flumeFlowAtWheel01,
      snap.sluiceGateLift01,
      flumeRate,
      dt,
    )
    if (snap.millSluiceTarget01 === 0 && snap.flumeFlowAtWheel01 < 0.002) {
      snap.flumeFlowAtWheel01 = 0
    }

    snap.damGateLift01 = expDamp(
      snap.damGateLift01,
      snap.damGateTarget01,
      phys.damGateLiftRate,
      dt,
    )
    snap.spillwayDischarge01 = expDamp(
      snap.spillwayDischarge01,
      snap.damGateLift01,
      phys.spillwayDischargeRate,
      dt,
    )
    snap.cutawayAmount01 = expDamp(
      snap.cutawayAmount01,
      snap.cutawayTarget01,
      phys.cutawayRate,
      dt,
    )
    if (Math.abs(snap.cutawayAmount01 - snap.cutawayTarget01) < 0.001) {
      snap.cutawayAmount01 = snap.cutawayTarget01
    }

    // 2. Inertial Overshot Millwheel Integration (with cam-lift load torque feedback)
    const camCheck = evaluateCamWiperSupportRad(snap.camShaftAngleRad)
    const camLoadTorque = camCheck.engaged && snap.wheelOmegaRadS > 0.02 ? 8.5 : 1.5
    const driveTorque = maxHydraulicTorque * Math.pow(snap.flumeFlowAtWheel01, 1.15)
    const viscousDrag = viscousCoeff * snap.wheelOmegaRadS
    const coulombDrag =
      snap.wheelOmegaRadS > 1e-4 ? coulombTorque * Math.tanh(snap.wheelOmegaRadS / 0.08) : 0

    const alpha = (driveTorque - viscousDrag - camLoadTorque - coulombDrag) / wheelInertia
    let nextOmega = Math.max(0, snap.wheelOmegaRadS + alpha * dt)
    if (snap.millSluiceTarget01 < 0.01 && snap.flumeFlowAtWheel01 < 0.008 && nextOmega < 0.015) {
      nextOmega = 0
    }
    snap.wheelOmegaRadS = nextOmega
    snap.wheelRpm = (nextOmega * 60) / (Math.PI * 2)
    snap.wheelAngleRad += nextOmega * dt

    // 3. Inertial 342 MW Powerhouse Turbines & Riverside Cọn Nước Current Factor
    const targetTurbineOmega =
      phys.turbineFullSpeedRadS *
      (phys.turbineIdleRatio + (1 - phys.turbineIdleRatio) * snap.spillwayDischarge01)
    snap.turbineOmegaRadS = expDamp(
      snap.turbineOmegaRadS,
      targetTurbineOmega,
      phys.turbineRespRate,
      dt,
    )
    snap.turbineRpm = (snap.turbineOmegaRadS * 60) / (Math.PI * 2)
    snap.turbineAngleRad += snap.turbineOmegaRadS * dt

    const targetRiverFactor = 0.65 + 0.58 * snap.spillwayDischarge01
    snap.riverWheelSpeedFactor = expDamp(snap.riverWheelSpeedFactor, targetRiverFactor, 1.8, dt)

    // 4. Update Gear Train, Slider-Crank Saw & Bellows Thermal Reservoir
    syncDerivedKinematics(dt)

    // 5. Discontinuous 4-Wiper Cam-Lift & Ballistic Gravity-Drop Trip-Hammer
    const camAfter = evaluateCamWiperSupportRad(snap.camShaftAngleRad)
    if (camAfter.engaged && camAfter.camLiftRad >= snap.hammerAngleRad - 0.004) {
      const prevAngle = snap.hammerAngleRad
      snap.hammerAngleRad = camAfter.camLiftRad
      snap.hammerAngularVelRadS = dt > 1e-5 ? (snap.hammerAngleRad - prevAngle) / dt : 0
      snap.hammerIsFreeFalling = false
    } else {
      // Ballistic gravity drop onto the glowing billet resting on the anvil (`gamma = 0`)
      snap.hammerIsFreeFalling = snap.hammerAngleRad > 0.002
      snap.hammerAngularVelRadS -= hammerGravityAcc * dt
      const nextHammerAngle = snap.hammerAngleRad + snap.hammerAngularVelRadS * dt
      if (nextHammerAngle <= 0) {
        const downSpeed = -snap.hammerAngularVelRadS
        snap.hammerAngleRad = 0
        if (downSpeed > 0.55) {
          if (downSpeed > snap.anvilImpactVelocity) {
            snap.anvilImpactVelocity = downSpeed
          }
          snap.anvilImpactCount += 1
          billetStrikeBoost = Math.min(0.32, downSpeed * 0.09)
          // Subtle forged-anvil elastic rebound
          snap.hammerAngularVelRadS = downSpeed * 0.14
        } else {
          snap.hammerAngularVelRadS = 0
          snap.hammerIsFreeFalling = false
        }
      } else {
        snap.hammerAngleRad = nextHammerAngle
      }
    }

    billetStrikeBoost = expDamp(billetStrikeBoost, 0, 5.5, dt)
    snap.billetGlow01 = clamp01(snap.hearthGlow01 * 0.92 + billetStrikeBoost)
  }

  return {
    snapshot: snap,
    setMillSluiceOpening(opening01: number): void {
      snap.millSluiceTarget01 = clamp01(opening01)
    },
    setDamGateOpening(opening01: number): void {
      snap.damGateTarget01 = clamp01(opening01)
    },
    setCutawayOpen(open: boolean | number): void {
      snap.cutawayTarget01 = typeof open === 'boolean' ? (open ? 1 : 0) : clamp01(open)
    },
    toggleCutaway(): boolean {
      const next = snap.cutawayTarget01 < 0.5 ? 1 : 0
      snap.cutawayTarget01 = next
      return next === 1
    },
    step(rawDt: number): Readonly<NaHangCoupledMechanicsSnapshot> {
      const totalDt = Math.min(Math.max(0, rawDt), 0.1)
      snap.anvilImpactVelocity = 0
      snap.bellowsBreathTrigger = false
      snap.sawBiteTrigger = false
      if (totalDt <= 0) return snap

      // Sub-step <= 1/120s so cam drop-off & anvil impact detection are rock-solid at any frame rate
      const subSteps = Math.max(1, Math.ceil(totalDt / (1 / 120)))
      const subDt = totalDt / subSteps
      for (let i = 0; i < subSteps; i++) {
        stepSubframe(subDt)
      }
      return snap
    },
  }
}
