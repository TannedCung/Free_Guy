import { describe, expect, it } from 'vitest'
import {
  BELLOWS_GEAR_TEETH,
  CAM_GEAR_TEETH,
  CROWN_GEAR_TEETH,
  SAW_CRANK_RADIUS_M,
  SAW_PINION_TEETH,
  SAW_ROD_LENGTH_M,
  createNaHangCoupledMechanics,
} from './CoupledMechanics'

describe('NaHangCoupledMechanics (Inertial Sluice-to-Machine Kinematics & Cutaway)', () => {
  it('spins up smoothly from rest when sluice opens and coasts smoothly to 0 rad/s when closed', () => {
    const mech = createNaHangCoupledMechanics({
      initialMillSluice01: 0,
      initialDamGate01: 0.5,
      initialCutawayOpen: false,
    })

    expect(mech.snapshot.wheelOmegaRadS).toBe(0)

    // Open sluice to 100%: flume advects water to wheel (~0.25s) and accelerates smoothly (no instant jump)
    mech.setMillSluiceOpening(1.0)
    mech.step(1 / 60)
    expect(mech.snapshot.wheelOmegaRadS).toBeLessThan(0.1)
    for (let i = 0; i < 18; i++) {
      mech.step(1 / 60)
    }
    expect(mech.snapshot.wheelOmegaRadS).toBeGreaterThan(0.02)
    expect(mech.snapshot.wheelOmegaRadS).toBeLessThan(0.9)

    let prevAngle = mech.snapshot.wheelAngleRad
    for (let i = 0; i < 300; i++) {
      mech.step(1 / 60)
      expect(mech.snapshot.wheelAngleRad).toBeGreaterThanOrEqual(prevAngle)
      prevAngle = mech.snapshot.wheelAngleRad
    }
    const steadyOmega = mech.snapshot.wheelOmegaRadS
    expect(steadyOmega).toBeGreaterThan(2.1)
    expect(mech.snapshot.hearthGlow01).toBeGreaterThan(0.55)

    // Close sluice to 0%: wheel must coast gradually (> 1.5s) to exact 0 rad/s without phase reversal
    mech.setMillSluiceOpening(0.0)
    mech.step(0.5)
    expect(mech.snapshot.wheelOmegaRadS).toBeGreaterThan(0.4)
    expect(mech.snapshot.wheelOmegaRadS).toBeLessThan(steadyOmega)

    let coastSeconds = 0.5
    while (mech.snapshot.wheelOmegaRadS > 0 && coastSeconds < 8.0) {
      const before = mech.snapshot.wheelAngleRad
      mech.step(1 / 60)
      expect(mech.snapshot.wheelAngleRad).toBeGreaterThanOrEqual(before)
      coastSeconds += 1 / 60
    }

    expect(coastSeconds).toBeGreaterThan(1.8)
    expect(coastSeconds).toBeLessThan(7.0)
    expect(mech.snapshot.wheelOmegaRadS).toBe(0)
    expect(mech.snapshot.wheelRpm).toBe(0)

    // Once coasted to rest, zero additional anvil impacts or saw bites may fire!
    const impactsAtRest = mech.snapshot.anvilImpactCount
    for (let i = 0; i < 120; i++) {
      const s = mech.step(1 / 60)
      expect(s.anvilImpactVelocity).toBe(0)
      expect(s.sawBiteTrigger).toBe(false)
      expect(s.bellowsBreathTrigger).toBe(false)
    }
    expect(mech.snapshot.anvilImpactCount).toBe(impactsAtRest)
    expect(mech.snapshot.hammerAngleRad).toBe(0)
  })

  it('maintains 0.000m slider-crank pin distance and exact tooth-count gear ratios across variable dt', () => {
    const mech = createNaHangCoupledMechanics({ initialMillSluice01: 0.92 })

    for (let i = 0; i < 240; i++) {
      const dt = i % 3 === 0 ? 1 / 30 : i % 3 === 1 ? 1 / 60 : 1 / 90
      const s = mech.step(dt)

      // Exact gear tooth ratios
      expect(s.sawPinionAngleRad).toBeCloseTo(
        -(CROWN_GEAR_TEETH / SAW_PINION_TEETH) * s.crownGearAngleRad + Math.PI / SAW_PINION_TEETH,
        6,
      )
      expect(s.bellowsShaftAngleRad).toBeCloseTo(
        -(CROWN_GEAR_TEETH / BELLOWS_GEAR_TEETH) * s.crownGearAngleRad +
          Math.PI / BELLOWS_GEAR_TEETH,
        6,
      )
      expect(s.camShaftAngleRad).toBeCloseTo(
        -(CROWN_GEAR_TEETH / CAM_GEAR_TEETH) * s.crownGearAngleRad + Math.PI / CAM_GEAR_TEETH,
        6,
      )

      // Crankpin radius === SAW_CRANK_RADIUS_M and connecting-rod length === SAW_ROD_LENGTH_M
      const crankR = Math.hypot(s.sawCrankPinX, s.sawCrankPinY)
      expect(crankR).toBeCloseTo(SAW_CRANK_RADIUS_M, 6)

      const rodDist = Math.hypot(0 - s.sawCrankPinX, s.sawCrossheadY - s.sawCrankPinY)
      expect(rodDist).toBeCloseTo(SAW_ROD_LENGTH_M, 6)
    }
  })

  it('fires discrete cam-drop trip-hammer anvil strikes and damps cutaway toggle smoothly', () => {
    const mech = createNaHangCoupledMechanics({ initialMillSluice01: 1.0, initialCutawayOpen: false })
    let impactEvents = 0
    let sawMaxLift = 0

    mech.toggleCutaway()
    expect(mech.snapshot.cutawayTarget01).toBe(1)

    for (let i = 0; i < 360; i++) {
      const s = mech.step(1 / 60)
      if (s.hammerAngleRad > sawMaxLift) sawMaxLift = s.hammerAngleRad
      if (s.anvilImpactVelocity > 0) impactEvents += 1
    }

    expect(sawMaxLift).toBeGreaterThan(0.32)
    expect(impactEvents).toBeGreaterThanOrEqual(4)
    expect(mech.snapshot.cutawayAmount01).toBeCloseTo(1, 2)
  })
})
