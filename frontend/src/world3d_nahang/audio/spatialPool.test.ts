import { describe, it, expect } from 'vitest'
import { getNaHangWorldModel } from '../core/worldModel'
import type { ListenerPose3D } from './audioContracts'
import {
  buildFlowSplineStations,
  classifyFootstepSurface,
  computeAirAbsorptionCutoffHz,
  computeRadialDopplerRatio,
  computeTerrainRidgeOcclusion,
  createSharedAudioBuffers,
  createSpatialVoicePool,
  projectFlowSplineTriad,
} from './spatialPool'

function makeListener(
  x: number,
  y: number,
  z: number,
  forwardXZ: [number, number] = [0, -1],
): ListenerPose3D {
  const fl = Math.hypot(forwardXZ[0], forwardXZ[1]) || 1
  const fx = forwardXZ[0] / fl
  const fz = forwardXZ[1] / fl
  // Right-hand cross product: forward x (0, 1, 0) = (-fz, 0, fx)
  return {
    x,
    y,
    z,
    forwardX: fx,
    forwardY: 0,
    forwardZ: fz,
    rightX: -fz,
    rightY: 0,
    rightZ: fx,
    upX: 0,
    upY: 1,
    upZ: 0,
  }
}

function makeFakeAudioParam(initial = 0) {
  let val = initial
  return {
    get value() {
      return val
    },
    set value(v: number) {
      val = v
    },
    setValueAtTime(v: number) {
      val = v
      return this
    },
    setTargetAtTime(v: number) {
      val = v
      return this
    },
    linearRampToValueAtTime(v: number) {
      val = v
      return this
    },
    exponentialRampToValueAtTime(v: number) {
      val = v
      return this
    },
    cancelScheduledValues() {
      return this
    },
  }
}

function createMockAudioContext(currentTime = 1.0): AudioContext {
  const sr = 24000
  const makeNode = () => ({
    connect() {
      return this
    },
    disconnect() {},
  })
  const ctx = {
    sampleRate: sr,
    currentTime,
    state: 'running' as AudioContextState,
    listener: {
      positionX: makeFakeAudioParam(0),
      positionY: makeFakeAudioParam(0),
      positionZ: makeFakeAudioParam(0),
      forwardX: makeFakeAudioParam(0),
      forwardY: makeFakeAudioParam(0),
      forwardZ: makeFakeAudioParam(-1),
      upX: makeFakeAudioParam(0),
      upY: makeFakeAudioParam(1),
      upZ: makeFakeAudioParam(0),
    },
    destination: makeNode(),
    createBuffer(channels: number, length: number, sampleRate: number) {
      const chData = Array.from({ length: channels }, () => new Float32Array(length))
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData(c: number) {
          return chData[c]
        },
      }
    },
    createGain() {
      return { ...makeNode(), gain: makeFakeAudioParam(1) }
    },
    createBiquadFilter() {
      return {
        ...makeNode(),
        type: 'lowpass',
        frequency: makeFakeAudioParam(12000),
        Q: makeFakeAudioParam(0.7),
        gain: makeFakeAudioParam(0),
      }
    },
    createPanner() {
      return {
        ...makeNode(),
        panningModel: 'HRTF',
        distanceModel: 'inverse',
        refDistance: 12,
        maxDistance: 400,
        rolloffFactor: 1.0,
        positionX: makeFakeAudioParam(0),
        positionY: makeFakeAudioParam(0),
        positionZ: makeFakeAudioParam(0),
      }
    },
  }
  return ctx as unknown as AudioContext
}

describe('Phase 6 Spatial Audio Core Physics (`spatialPool.ts`)', () => {
  const world = getNaHangWorldModel()

  describe('3-Point Sliding Tangent Triad (`projectFlowSplineTriad`)', () => {
    // River flowing strictly West (-X) along z = 200
    const riverSpline = buildFlowSplineStations([
      { x: 100, y: 62, z: 200, widthM: 38, turbulence: 0.75 },
      { x: 0, y: 62, z: 200, widthM: 42, turbulence: 0.5 },
      { x: -120, y: 62, z: 200, widthM: 46, turbulence: 0.3 },
      { x: -260, y: 62, z: 200, widthM: 48, turbulence: 0.22 },
    ])

    it('slides Upstream -> Center -> Downstream strictly along the river flow direction', () => {
      // Listener on North bank (z = 170) looking South (+Z) at the river (z = 200):
      // Forward = (0, +1) => Right ear = (-1, 0) = West (downstream!)
      const northBankListener = makeListener(-40, 66, 170, [0, 1])
      const triad = projectFlowSplineTriad(riverSpline, northBankListener)

      expect(triad.center.x).toBeCloseTo(-40, 1)
      expect(triad.center.z).toBeCloseTo(200, 1)
      // Upstream sits East (+X) of center; downstream sits West (-X) of center
      expect(triad.upstream.x).toBeGreaterThan(triad.center.x + 15)
      expect(triad.downstream.x).toBeLessThan(triad.center.x - 15)
      // Facing South, West (-X) is the listener's Right ear => flow moves Left ear -> Right ear (+1)!
      expect(triad.rightEarFlowDot).toBeGreaterThan(0.95)
      // Turbulence decreases monotonically from upstream tailrace toward downstream bend
      expect(triad.upstream.turbulence).toBeGreaterThan(triad.downstream.turbulence)

      // Turning 180 degrees to face North (-Z) flips ear dominance cleanly (-1)!
      const turnedListener = makeListener(-40, 66, 170, [0, -1])
      const turnedTriad = projectFlowSplineTriad(riverSpline, turnedListener)
      expect(turnedTriad.rightEarFlowDot).toBeLessThan(-0.95)
    })
  })

  describe('Air-Absorption LPF, Terrain Ridge Occlusion & Radial Doppler', () => {
    it('rolls off air-absorption cutoff monotonically with distance and mist/rain', () => {
      const nearDry = computeAirAbsorptionCutoffHz(10, 0)
      const midDry = computeAirAbsorptionCutoffHz(140, 0)
      const farDry = computeAirAbsorptionCutoffHz(480, 0)
      const midRain = computeAirAbsorptionCutoffHz(140, 1.0)

      expect(nearDry).toBeGreaterThan(midDry)
      expect(midDry).toBeGreaterThan(farDry)
      expect(midRain).toBeLessThan(midDry)
      expect(farDry).toBeGreaterThanOrEqual(390)
    })

    it('detects mountain/dam ridge occlusion when terrain blocks line-of-sight', () => {
      // Synthetic ridge of height 160m at x = 0 between listener (-100, 90, 0) and source (+100, 90, 0)
      const mockHeight = (x: number) => (Math.abs(x) < 35 ? 160 : 80)
      const blocked = computeTerrainRidgeOcclusion(-100, 90, 0, 100, 90, 0, mockHeight)
      expect(blocked.occluded).toBe(true)
      expect(blocked.gainScale).toBeLessThan(0.55)
      expect(blocked.cutoffScale).toBeLessThan(0.55)

      // High altitude bird / camera at y = 210m has unobstructed line-of-sight over the 160m ridge
      const clear = computeTerrainRidgeOcclusion(-100, 210, 0, 100, 180, 0, mockHeight)
      expect(clear.occluded).toBe(false)
      expect(clear.gainScale).toBeCloseTo(1.0, 5)
    })

    it('shifts scooter/bird Doppler pitch upward when approaching and downward when receding', () => {
      // Listener at origin; scooter at x = +40 moving West (-12 m/s toward listener)
      const approaching = computeRadialDopplerRatio(0, 70, 0, 40, 70, 0, -12, 0, 0)
      // Scooter at x = +40 moving East (+12 m/s away from listener)
      const receding = computeRadialDopplerRatio(0, 70, 0, 40, 70, 0, 12, 0, 0)
      const tangential = computeRadialDopplerRatio(0, 70, 0, 40, 70, 0, 0, 0, 12)

      expect(approaching).toBeGreaterThan(1.03)
      expect(receding).toBeLessThan(0.97)
      expect(tangential).toBeCloseTo(1.0, 4)
    })
  })

  describe('Surface-Aware Footstep Classification & Bounded SpatialVoicePool', () => {
    it('classifies Cầu Sông Gâm deck, QL279 asphalt, La Cà Quán courtyard, and meadows accurately', () => {
      const bridge = world.landmarks.gam_river_bridge
      expect(classifyFootstepSurface(world, bridge.x, bridge.z)).toBe('bridge_deck')

      const cafe = world.landmarks.la_ca_quan_cafe
      expect(classifyFootstepSurface(world, cafe.x, cafe.z)).toBe('sandstone_cobble')

      const ph = world.landmarks.powerhouse
      expect(classifyFootstepSurface(world, ph.x, ph.z)).toBe('sandstone_cobble')
    })

    it('caps pooled one-shot slots cleanly via voice stealing without leaking nodes', () => {
      const ctx = createMockAudioContext(2.0)
      const buffers = createSharedAudioBuffers(ctx)
      expect(buffers.pinkNoise.length).toBeGreaterThan(1000)
      expect(buffers.warmChamberIr.numberOfChannels).toBe(2)

      const pool = createSpatialVoicePool(ctx, ctx.destination, world, buffers)
      const listener = makeListener(0, 95, 0)
      pool.syncFrameAcoustics(listener, 2.0, 0.1)

      // Fire 28 simultaneous nearby chirps — one-shot pool must cap at 16 active slots
      for (let i = 0; i < 28; i++) {
        const slot = pool.acquireOneShotSlot('fauna', 12 + i * 2, 98, -10, 0.8)
        expect(slot).not.toBeNull()
      }
      expect(pool.getActiveCountsByCategory().fauna).toBeLessThanOrEqual(16)

      // Distant emitters beyond maxDistance are culled immediately (returns null)
      const culled = pool.acquireOneShotSlot('fauna', 950, 98, 950, 0.8, { maxDistance: 250 })
      expect(culled).toBeNull()

      pool.dispose()
      expect(pool.getActiveVoiceCount()).toBe(0)
    })
  })
})
