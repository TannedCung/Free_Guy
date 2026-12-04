import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { getNaHangWorldModel } from '../core/worldModel'
import type { PlacedStructureRecord } from '../WorldAssembly'
import type { SpillwayProfileSpec } from '../WaterAndHydraulics'
import type { KineticAcousticEntities } from '../KineticCorridors'
import { createNaHangCoupledMechanics } from '../CoupledMechanics'
import { createNaHangSpatialAudioEngine } from './NaHangSpatialAudioEngine'
import { createGhibliTayMusicScore } from './GhibliTayMusicScore'
import { createSharedAudioBuffers } from './spatialPool'

function makeParam(initial = 0) {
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
    cancelAndHoldAtTime() {
      return this
    },
    connect() {
      return this
    },
    disconnect() {},
  }
}

function createFullMockAudioContext() {
  let now = 0.5
  let panner3dCount = 0
  let stereoPannerCount = 0
  const sr = 24000

  const baseNode = () => ({
    connect(dest?: unknown) {
      return dest ?? this
    },
    disconnect() {},
  })

  const ctx = {
    sampleRate: sr,
    get currentTime() {
      return now
    },
    advanceTime(dt: number) {
      now += dt
    },
    getPanner3dCount() {
      return panner3dCount
    },
    getStereoPannerCount() {
      return stereoPannerCount
    },
    state: 'running' as AudioContextState,
    async resume() {
      ctx.state = 'running'
    },
    async close() {
      ctx.state = 'closed'
    },
    listener: {
      positionX: makeParam(0),
      positionY: makeParam(0),
      positionZ: makeParam(0),
      forwardX: makeParam(0),
      forwardY: makeParam(0),
      forwardZ: makeParam(-1),
      upX: makeParam(0),
      upY: makeParam(1),
      upZ: makeParam(0),
    },
    destination: baseNode(),
    createBuffer(channels: number, length: number, sampleRate: number) {
      const chs = Array.from({ length: channels }, () => new Float32Array(length))
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData(c: number) {
          return chs[c]
        },
      }
    },
    createGain() {
      return { ...baseNode(), gain: makeParam(1) }
    },
    createBiquadFilter() {
      return {
        ...baseNode(),
        type: 'lowpass',
        frequency: makeParam(2000),
        Q: makeParam(1),
        gain: makeParam(0),
        detune: makeParam(0),
      }
    },
    createOscillator() {
      return {
        ...baseNode(),
        type: 'sine',
        frequency: makeParam(440),
        detune: makeParam(0),
        onended: null as (() => void) | null,
        start() {},
        stop() {},
      }
    },
    createBufferSource() {
      let assignedBuffer: AudioBuffer | null = null
      return {
        ...baseNode(),
        get buffer() {
          return assignedBuffer
        },
        set buffer(next: AudioBuffer | null) {
          if (assignedBuffer !== null && next !== null) {
            throw new Error(
              'InvalidStateError: Cannot reassign buffer on AudioBufferSourceNode once set',
            )
          }
          assignedBuffer = next
        },
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: makeParam(1),
        detune: makeParam(0),
        onended: null as (() => void) | null,
        start() {},
        stop() {},
      }
    },
    createWaveShaper() {
      return { ...baseNode(), curve: null, oversample: 'none' }
    },
    createConvolver() {
      return { ...baseNode(), buffer: null, normalize: true }
    },
    createDelay() {
      return { ...baseNode(), delayTime: makeParam(0) }
    },
    createDynamicsCompressor() {
      return {
        ...baseNode(),
        threshold: makeParam(-6),
        knee: makeParam(8),
        ratio: makeParam(6),
        attack: makeParam(0.003),
        release: makeParam(0.18),
      }
    },
    createPanner() {
      panner3dCount++
      return {
        ...baseNode(),
        panningModel: 'HRTF',
        distanceModel: 'inverse',
        refDistance: 12,
        maxDistance: 500,
        rolloffFactor: 1,
        coneInnerAngle: 360,
        coneOuterAngle: 360,
        coneOuterGain: 0,
        positionX: makeParam(0),
        positionY: makeParam(0),
        positionZ: makeParam(0),
        orientationX: makeParam(1),
        orientationY: makeParam(0),
        orientationZ: makeParam(0),
        setPosition() {},
        setOrientation() {},
      }
    },
    createStereoPanner() {
      stereoPannerCount++
      return {
        ...baseNode(),
        pan: makeParam(0),
      }
    },
    createConstantSource() {
      return {
        ...baseNode(),
        offset: makeParam(1),
        start() {},
        stop() {},
      }
    },
  }

  return ctx
}

describe('Phase 6 Multi-Specialist Spatial Soundscape & Musical Score Integration', () => {
  const world = getNaHangWorldModel()

  const sp = world.spillwayProfile
  const spillwaySpec: SpillwayProfileSpec = {
    stations: [0, 0.25, 0.5, 0.75, 1.0].map((t) => ({
      x: sp.weirCenter[0] + sp.flowDir[0] * sp.chuteLengthM * t,
      y: sp.sampleChuteY(t),
      z: sp.weirCenter[1] + sp.flowDir[1] * sp.chuteLengthM * t,
      widthM: sp.weirWidthM * (1 - t) + sp.chuteEndWidthM * t,
      aeration: 0.18 + 0.78 * t,
    })),
    tailraceFoamPath: [
      sp.plungePoolCenter,
      sp.tailraceMergeXZ,
      [world.landmarks.la_ca_quan_cafe.x - 24, world.landmarks.la_ca_quan_cafe.z - 14],
      [world.landmarks.gam_river_bridge.x, world.landmarks.gam_river_bridge.z],
    ],
  }

  const makePlaced = (id: string, x: number, y: number, z: number): PlacedStructureRecord => {
    const grp = new THREE.Group()
    grp.position.set(x, y, z)
    return {
      id,
      realWorldName: id,
      category: 'social_hub',
      seatingMode: 'terrain',
      group: grp,
      worldX: x,
      worldY: y,
      worldZ: z,
      yawRad: 0,
      footprintM: [12, 12],
      skirtDepthM: 2,
    }
  }

  const placedStructures: PlacedStructureRecord[] = [
    makePlaced('powerhouse_342mw', world.landmarks.powerhouse.x, world.landmarks.powerhouse.y, world.landmarks.powerhouse.z),
    makePlaced('substation_220kv', world.landmarks.substation_220kv.x, world.landmarks.substation_220kv.y, world.landmarks.substation_220kv.z),
    makePlaced('la_ca_quan_cafe', world.landmarks.la_ca_quan_cafe.x, world.landmarks.la_ca_quan_cafe.y, world.landmarks.la_ca_quan_cafe.z),
    makePlaced('na_hang_camping', world.landmarks.na_hang_camping.x, world.landmarks.na_hang_camping.y, world.landmarks.na_hang_camping.z),
    makePlaced('tay_waterwheel_se_cafe', world.landmarks.la_ca_quan_cafe.x - 14, world.TAILRACE_WATER_Y, world.landmarks.la_ca_quan_cafe.z - 8),
    makePlaced('tho_cam_brocade_workshop', -592, world.getTerrainHeight(-592, 252), 252),
    makePlaced('ruou_men_la_distillery_hero', -580, world.getTerrainHeight(-580, 246), 246),
    makePlaced('shan_tuyet_ancient_tea_grove', -608, world.getTerrainHeight(-608, 266), 266),
    makePlaced('cay_neu_tay_village_plaza', -595, world.getTerrainHeight(-595, 258), 258),
    makePlaced('dao_festival_bell_drum', -602, world.getTerrainHeight(-602, 260), 260),
    makePlaced('forest_bees_tea_terrace', -612, world.getTerrainHeight(-612, 270), 270),
  ]

  const makeObj = (x: number, y: number, z: number) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    return g
  }

  const kineticEntities: KineticAcousticEntities = {
    boats: [
      {
        id: 'boat_0',
        variant: 'hao_nam_cruiser',
        root: makeObj(world.landmarks.hao_nam_pier.x + 25, world.RESERVOIR_WATER_Y, world.landmarks.hao_nam_pier.z),
        speedMps: 3.4,
        getYawRad: () => 0.4,
      },
    ],
    scooters: [
      {
        id: 'scooter_0',
        root: makeObj(world.landmarks.gam_river_bridge.x + 6, world.getWalkableHeight(world.landmarks.gam_river_bridge.x + 6, world.landmarks.gam_river_bridge.z), world.landmarks.gam_river_bridge.z),
        speedMps: 8.5,
        getYawRad: () => 1.2,
      },
    ],
    soaringBirds: [
      {
        id: 'bird_0',
        focalZone: 'camping_meadow_overlook',
        root: makeObj(world.landmarks.gam_river_bridge.x, world.TAILRACE_WATER_Y + 32, world.landmarks.gam_river_bridge.z - 8),
        speedMps: 9.2,
        getYawRad: () => 0.8,
      },
    ],
    wadingEgrets: [
      {
        id: 'egret_0',
        focalZone: 'town_cafe_promenade',
        root: makeObj(world.landmarks.la_ca_quan_cafe.x - 14, world.TAILRACE_WATER_Y, world.landmarks.la_ca_quan_cafe.z - 6),
      },
    ],
    buffaloes: [
      {
        id: 'buffalo_0',
        focalZone: 'camping_meadow_overlook',
        root: makeObj(world.landmarks.na_hang_camping.x + 16, world.landmarks.na_hang_camping.y, world.landmarks.na_hang_camping.z),
      },
    ],
    dogs: [
      {
        id: 'dog_0',
        focalZone: 'camping_meadow_overlook',
        root: makeObj(world.landmarks.na_hang_camping.x + 8, world.landmarks.na_hang_camping.y, world.landmarks.na_hang_camping.z + 6),
      },
    ],
    chickenFlocks: [
      {
        id: 'chickens_0',
        focalZone: 'camping_meadow_overlook',
        root: makeObj(world.landmarks.na_hang_camping.x - 8, world.landmarks.na_hang_camping.y, world.landmarks.na_hang_camping.z + 8),
      },
    ],
    duckFlocks: [
      {
        id: 'ducks_0',
        focalZone: 'town_cafe_promenade',
        root: makeObj(world.landmarks.la_ca_quan_cafe.x - 18, world.TAILRACE_WATER_Y, world.landmarks.la_ca_quan_cafe.z - 4),
      },
    ],
    fishSchools: [
      {
        id: 'fish_0',
        focalZone: 'town_cafe_promenade',
        root: makeObj(world.landmarks.la_ca_quan_cafe.x - 20, world.TAILRACE_WATER_Y - 0.3, world.landmarks.la_ca_quan_cafe.z - 8),
      },
    ],
  }

  it('keeps Ghibli × Tày musical score 100% NON-SPATIAL stereo (0 3D PannerNodes) while supporting diurnal suites, rests & ducking', () => {
    const mockCtx = createFullMockAudioContext()
    const rawCtx = mockCtx as unknown as AudioContext
    const buffers = createSharedAudioBuffers(rawCtx)

    const music = createGhibliTayMusicScore(rawCtx, rawCtx.destination, buffers)
    expect(mockCtx.getPanner3dCount()).toBe(0)
    expect(mockCtx.getStereoPannerCount()).toBeGreaterThanOrEqual(4)

    // Advance 32s in calm daytime -> plays pastoral day cue then enters breathing rest (`isResting === true`)
    let sawPlaying = false
    let sawResting = false
    for (let step = 0; step < 360; step++) {
      mockCtx.advanceTime(0.1)
      music.update({
        dt: 0.1,
        elapsedSec: step * 0.1,
        audioTime: mockCtx.currentTime,
        listener: {
          x: 0,
          y: 120,
          z: 0,
          forwardX: Math.cos(step * 0.2),
          forwardY: 0,
          forwardZ: Math.sin(step * 0.2),
          rightX: -Math.sin(step * 0.2),
          rightY: 0,
          rightZ: Math.cos(step * 0.2),
          upX: 0,
          upY: 1,
          upZ: 0,
        },
        diurnal: 'day',
        nocturnalFactor: 0,
        weather: 'sunny_breeze',
        windStrength: 0.4,
        windDirX: 0.8,
        windDirZ: 0.6,
        rainIntensity: 0,
        spillwayFlowRate: 0.85,
        cascadeRoarProximity: 0,
        player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
      })
      const st = music.getMusicStatus()
      if (!st.isResting) sawPlaying = true
      if (st.isResting) sawResting = true
    }
    expect(sawPlaying).toBe(true)
    expect(sawResting).toBe(true)
    // Still ZERO 3D PannerNodes even after rotating listener 360 degrees & scheduling hundreds of notes!
    expect(mockCtx.getPanner3dCount()).toBe(0)

    // Verify cascade + monsoon storm ducking
    for (let k = 0; k < 25; k++) {
      mockCtx.advanceTime(0.1)
      music.update({
        dt: 0.1,
        elapsedSec: 40 + k * 0.1,
        audioTime: mockCtx.currentTime,
        listener: {
          x: 0,
          y: 80,
          z: 0,
          forwardX: 0,
          forwardY: 0,
          forwardZ: -1,
          rightX: 1,
          rightY: 0,
          rightZ: 0,
          upX: 0,
          upY: 1,
          upZ: 0,
        },
        diurnal: 'golden_sunset',
        nocturnalFactor: 0.5,
        weather: 'monsoon_storm',
        windStrength: 0.92,
        windDirX: 0.8,
        windDirZ: 0.6,
        rainIntensity: 1.0,
        spillwayFlowRate: 0.95,
        cascadeRoarProximity: 0.92,
        player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
      })
    }
    expect(Math.abs(music.getMusicStatus().duckingDb)).toBeGreaterThan(4.0)
    music.dispose()
  })

  it('runs all 5 specialist modules in NaHangSpatialAudioEngine with directional river flow & cascade monotonicity', async () => {
    const mockCtx = createFullMockAudioContext()
    const engine = createNaHangSpatialAudioEngine({
      world,
      placedStructures,
      spillwayProfileSpec: spillwaySpec,
      kineticEntities,
      getAvatars: () => [],
      createAudioContext: () => mockCtx as unknown as AudioContext,
    })

    const unlocked = await engine.unlock()
    expect(unlocked).toBe(true)

    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 4000)

    // 1. Place listener right beside CFRD Spillway Plunge Pool -> roaring cascade dominates!
    const poolXZ = world.spillwayProfile.plungePoolCenter
    cam.position.set(poolXZ[0] - 18, world.TAILRACE_WATER_Y + 9, poolXZ[1] + 18)
    cam.lookAt(poolXZ[0], world.TAILRACE_WATER_Y + 4, poolXZ[1])
    cam.updateMatrixWorld()

    for (let i = 0; i < 18; i++) {
      mockCtx.advanceTime(0.05)
      engine.update({
        dt: 0.05,
        elapsedSec: i * 0.05,
        camera: cam,
        diurnal: 'dawn',
        nocturnalFactor: 0.1,
        weather: 'sunny_breeze',
        windStrength: 0.45,
        windDirX: 0.82,
        windDirZ: 0.57,
        rainIntensity: 0,
        spillwayFlowRate: 0.9,
        player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
      })
    }
    const plungeDiag = engine.getDiagnostics()
    expect(plungeDiag.cascadeRoarProximity).toBeGreaterThan(0.55)
    expect(plungeDiag.activeSpatialVoices).toBeGreaterThan(6)

    // 2. Move listener to Cầu Sông Gâm Bridge with active running player & flip camera 180 deg!
    const bridge = world.landmarks.gam_river_bridge
    const bridgeDeckY = world.getWalkableHeight(bridge.x, bridge.z)
    cam.position.set(bridge.x, bridgeDeckY + 4, bridge.z - 12)
    cam.lookAt(bridge.x, bridgeDeckY + 2, bridge.z + 25) // Looking South (+Z) across river
    cam.updateMatrixWorld()

    for (let i = 0; i < 20; i++) {
      mockCtx.advanceTime(0.05)
      engine.update({
        dt: 0.05,
        elapsedSec: 2.0 + i * 0.05,
        camera: cam,
        diurnal: 'day',
        nocturnalFactor: 0,
        weather: 'tropical_rain',
        windStrength: 0.68,
        windDirX: 0.82,
        windDirZ: 0.57,
        rainIntensity: 0.78,
        spillwayFlowRate: 0.88,
        player: {
          active: true,
          x: bridge.x,
          y: bridgeDeckY,
          z: bridge.z,
          isMoving: true,
          isRunning: true,
        },
      })
    }
    const southFacingDiag = engine.getDiagnostics()
    expect(southFacingDiag.cascadeRoarProximity).toBeLessThan(plungeDiag.cascadeRoarProximity)

    // Rotate camera 180 degrees to face North (-Z) -> river ear alignment reverses sign!
    cam.lookAt(bridge.x, bridgeDeckY + 2, bridge.z - 40)
    cam.updateMatrixWorld()
    mockCtx.advanceTime(0.05)
    engine.update({
      dt: 0.05,
      elapsedSec: 3.5,
      camera: cam,
      diurnal: 'day',
      nocturnalFactor: 0,
      weather: 'tropical_rain',
      windStrength: 0.68,
      windDirX: 0.82,
      windDirZ: 0.57,
      rainIntensity: 0.78,
      spillwayFlowRate: 0.88,
      player: {
        active: true,
        x: bridge.x,
        y: bridgeDeckY,
        z: bridge.z,
        isMoving: true,
        isRunning: false,
      },
    })
    const northFacingDiag = engine.getDiagnostics()
    expect(Math.abs(southFacingDiag.riverFlowAlignmentDot)).toBeGreaterThan(0.5)
    expect(Math.sign(southFacingDiag.riverFlowAlignmentDot)).toBe(
      -Math.sign(northFacingDiag.riverFlowAlignmentDot),
    )

    engine.dispose()
    expect(engine.getDiagnostics().activeSpatialVoices).toBe(0)
  })

  it('activates close-up Tày Craft Village artisan foley & highland fauna within <= 28 SpatialVoicePool cap and keeps hat_then_dan_tinh music 0-PannerNode stereo', async () => {
    const mockCtx = createFullMockAudioContext()
    const craftVillageKinetic: KineticAcousticEntities = {
      ...kineticEntities,
      buffaloes: [
        ...kineticEntities.buffaloes,
        {
          id: 'buffalo_craft_plaza',
          focalZone: 'camping_meadow_overlook',
          root: makeObj(-599, world.getTerrainHeight(-599, 270), 270),
        },
      ],
      dogs: [
        ...kineticEntities.dogs,
        {
          id: 'dog_craft_plaza',
          focalZone: 'camping_meadow_overlook',
          root: makeObj(-589, world.getTerrainHeight(-589, 254), 254),
        },
      ],
    }

    const engine = createNaHangSpatialAudioEngine({
      world,
      placedStructures,
      spillwayProfileSpec: spillwaySpec,
      kineticEntities: craftVillageKinetic,
      getAvatars: () => [],
      createAudioContext: () => mockCtx as unknown as AudioContext,
    })

    const unlocked = await engine.unlock()
    expect(unlocked).toBe(true)

    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 4000)
    const plazaY = world.getTerrainHeight(-595, 256)
    cam.position.set(-595, plazaY + 2.2, 256)
    cam.lookAt(-595, plazaY + 1.8, 260)
    cam.updateMatrixWorld()

    let maxVillageCraftVoices = 0
    let maxFaunaVoices = 0
    let peakActiveVoices = 0

    // Step forward over 12.0s (`120 * 0.1s`) in the Tày Craft Village Plaza
    const dt = 0.1
    for (let step = 0; step < 120; step++) {
      mockCtx.advanceTime(dt)
      engine.update({
        dt,
        elapsedSec: (step + 1) * dt,
        camera: cam,
        diurnal: 'day',
        nocturnalFactor: 0,
        weather: 'sunny_breeze',
        windStrength: 0.38,
        windDirX: 0.82,
        windDirZ: 0.57,
        rainIntensity: 0,
        spillwayFlowRate: 0.85,
        player: {
          active: true,
          x: -595,
          y: plazaY,
          z: 256 + Math.min(3.0, step * 0.025),
          isMoving: step < 40,
          isRunning: false,
        },
      })

      const diag = engine.getDiagnostics()
      expect(diag.activeSpatialVoices).toBeLessThanOrEqual(28)
      peakActiveVoices = Math.max(peakActiveVoices, diag.activeSpatialVoices)
      maxVillageCraftVoices = Math.max(maxVillageCraftVoices, diag.countsByCategory.village_craft)
      maxFaunaVoices = Math.max(maxFaunaVoices, diag.countsByCategory.fauna)
    }

    expect(maxVillageCraftVoices).toBeGreaterThan(0)
    expect(maxFaunaVoices).toBeGreaterThan(0)
    expect(peakActiveVoices).toBeLessThanOrEqual(28)

    // Verify switching music mode to `hat_then_dan_tinh` creates ZERO 3D PannerNodes
    if (
      'setMusicMode' in engine &&
      typeof (engine as { setMusicMode?: (mode: 'hat_then_dan_tinh') => void }).setMusicMode ===
        'function'
    ) {
      const pannersBeforeSwitch = mockCtx.getPanner3dCount()
      engine.setMusicMode('hat_then_dan_tinh')

      for (let step = 0; step < 40; step++) {
        mockCtx.advanceTime(dt)
        engine.update({
          dt,
          elapsedSec: 12.0 + (step + 1) * dt,
          camera: cam,
          diurnal: 'golden_sunset',
          nocturnalFactor: 0.15,
          weather: 'sunny_breeze',
          windStrength: 0.35,
          windDirX: 0.82,
          windDirZ: 0.57,
          rainIntensity: 0,
          spillwayFlowRate: 0.85,
          player: { active: false, x: -595, y: plazaY, z: 259, isMoving: false, isRunning: false },
        })
        expect(engine.getDiagnostics().activeSpatialVoices).toBeLessThanOrEqual(28)
      }

      expect(mockCtx.getPanner3dCount()).toBe(pannersBeforeSwitch)
      expect(engine.getDiagnostics().musicSuite).toBe('hat_then_dan_tinh')

      // Direct standalone check on GhibliTayMusicScore in `hat_then_dan_tinh` mode -> strictly 0 3D PannerNodes
      const musicOnlyMockCtx = createFullMockAudioContext()
      const rawMusicCtx = musicOnlyMockCtx as unknown as AudioContext
      const musicBuffers = createSharedAudioBuffers(rawMusicCtx)
      const standaloneMusic = createGhibliTayMusicScore(
        rawMusicCtx,
        rawMusicCtx.destination,
        musicBuffers,
      )
      standaloneMusic.setMusicMode('hat_then_dan_tinh')
      for (let k = 0; k < 30; k++) {
        musicOnlyMockCtx.advanceTime(0.1)
        standaloneMusic.update({
          dt: 0.1,
          elapsedSec: k * 0.1,
          audioTime: musicOnlyMockCtx.currentTime,
          listener: {
            x: -595,
            y: plazaY + 2.2,
            z: 256,
            forwardX: 0,
            forwardY: 0,
            forwardZ: 1,
            rightX: -1,
            rightY: 0,
            rightZ: 0,
            upX: 0,
            upY: 1,
            upZ: 0,
          },
          diurnal: 'day',
          nocturnalFactor: 0,
          weather: 'sunny_breeze',
          windStrength: 0.35,
          windDirX: 0.82,
          windDirZ: 0.57,
          rainIntensity: 0,
          spillwayFlowRate: 0.85,
          cascadeRoarProximity: 0,
          player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
        })
      }
      expect(musicOnlyMockCtx.getPanner3dCount()).toBe(0)
      standaloneMusic.dispose()
    }

    engine.dispose()
    expect(engine.getDiagnostics().activeSpatialVoices).toBe(0)
  })

  it('drives all 5 specialist domains from decoded .ogg AudioAssetBank buffers with seamless Dual-Deck multi-movement BGM rotation', async () => {
    const mockCtx = createFullMockAudioContext()
    const rawCtx = mockCtx as unknown as AudioContext
    const monoLoop = (sec: number) => rawCtx.createBuffer(1, Math.round(sec * 24000), 24000)
    const stereoBgm = (sec: number) => rawCtx.createBuffer(2, Math.round(sec * 24000), 24000)

    const initialBuffers: Record<string, AudioBuffer> = {
      river_gentle_loop: monoLoop(7.6),
      river_riffle_loop: monoLoop(7.6),
      river_rapids_loop: monoLoop(7.6),
      spillway_chute_loop: monoLoop(7.6),
      spillway_plunge_loop: monoLoop(7.6),
      cove_lapping_loop: monoLoop(7.6),
      water_bubble_01: monoLoop(1.2),
      bird_hoami_01: monoLoop(2.4),
      beehive_hum_loop: monoLoop(5.6),
      boat_diesel_loop: monoLoop(5.6),
      scooter_engine_loop: monoLoop(5.1),
      waterwheel_loop: monoLoop(6.6),
      cafe_murmur_loop: monoLoop(7.6),
      step_bridge_01: monoLoop(0.6),
      wind_canopy_loop: monoLoop(7.6),
      bamboo_chime_01: monoLoop(2.2),
      bgm_day_terraces: stereoBgm(8.0),
      bgm_day_river_breeze: stereoBgm(8.0),
      bgm_hat_then_dan_tinh: stereoBgm(8.0),
      bgm_hat_then_moon_dance: stereoBgm(8.0),
    }

    const engine = createNaHangSpatialAudioEngine({
      world,
      placedStructures,
      spillwayProfileSpec: spillwaySpec,
      kineticEntities,
      getAvatars: () => [],
      createAudioContext: () => rawCtx,
      assetBankOptions: {
        initialBuffers,
        disableNetworkFetch: true,
      },
    })

    const unlocked = await engine.unlock()
    expect(unlocked).toBe(true)

    const bridge = world.landmarks.gam_river_bridge
    const deckY = world.getWalkableHeight(bridge.x, bridge.z)
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 4000)
    cam.position.set(bridge.x, deckY + 3.5, bridge.z - 10)
    cam.lookAt(bridge.x, deckY + 1.5, bridge.z + 20)
    cam.updateMatrixWorld()

    const seenBgmAssets = new Set<string>()
    for (let step = 0; step < 160; step++) {
      mockCtx.advanceTime(0.1)
      engine.update({
        dt: 0.1,
        elapsedSec: (step + 1) * 0.1,
        camera: cam,
        diurnal: 'day',
        nocturnalFactor: 0,
        weather: 'sunny_breeze',
        windStrength: 0.52,
        windDirX: 0.82,
        windDirZ: 0.57,
        rainIntensity: 0,
        spillwayFlowRate: 0.88,
        player: {
          active: true,
          x: bridge.x,
          y: deckY,
          z: bridge.z,
          isMoving: step < 25,
          isRunning: false,
        },
      })
      const d = engine.getDiagnostics()
      expect(d.musicUsingAsset).toBe(true)
      expect(d.musicIsResting).toBe(false)
      if (d.musicAssetId) {
        seenBgmAssets.add(d.musicAssetId)
      }
    }

    const finalDiag = engine.getDiagnostics()
    expect(finalDiag.assetBankReady).toBe(true)
    expect(finalDiag.assetBankLoadedCount).toBe(Object.keys(initialBuffers).length)
    expect(seenBgmAssets.has('bgm_day_terraces')).toBe(true)
    expect(seenBgmAssets.has('bgm_day_river_breeze')).toBe(true)

    engine.dispose()
    expect(engine.getDiagnostics().activeSpatialVoices).toBe(0)
  })

  it('couples overshot watermill gears & phase-locked anvil strikes to wheelOmegaRadS and drops cleanly to 0 voices & 0 strikes on sluice coast-down', async () => {
    const mockCtx = createFullMockAudioContext()
    const rawCtx = mockCtx as unknown as AudioContext
    const monoBuf = (sec: number) => rawCtx.createBuffer(1, Math.round(sec * 24000), 24000)

    const engine = createNaHangSpatialAudioEngine({
      world,
      placedStructures,
      spillwayProfileSpec: spillwaySpec,
      kineticEntities,
      getAvatars: () => [],
      createAudioContext: () => rawCtx,
      assetBankOptions: {
        initialBuffers: {
          waterwheel_loop: monoBuf(6.4),
          temple_bell_01: monoBuf(2.8),
          wooden_loom_01: monoBuf(1.5),
        },
        disableNetworkFetch: true,
      },
    })

    const unlocked = await engine.unlock()
    expect(unlocked).toBe(true)

    const coupled = createNaHangCoupledMechanics({
      initialMillSluice01: 0.92,
      initialDamGate01: 0.85,
      initialCutawayOpen: false,
    })

    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 4000)
    cam.position.set(-625, 69.2, 231)
    cam.lookAt(-634, 67.4, 224)
    cam.updateMatrixWorld()

    // 1. Active sluice (`wheelOmegaRadS > 2.0`) -> activates 3D mill emitter near (-634, 67, 224) & fires anvil strikes
    const dt = 0.05
    let elapsed = 0
    for (let step = 0; step < 80; step++) {
      elapsed += dt
      mockCtx.advanceTime(dt)
      const cmSnap = coupled.step(dt)
      engine.update({
        dt,
        elapsedSec: elapsed,
        camera: cam,
        diurnal: 'day',
        nocturnalFactor: 0,
        weather: 'sunny_breeze',
        windStrength: 0.36,
        windDirX: 0.82,
        windDirZ: 0.57,
        rainIntensity: 0,
        spillwayFlowRate: cmSnap.spillwayDischarge01,
        player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
        coupledMechanics: cmSnap,
      })
    }

    const activeDiag = engine.getDiagnostics()
    expect(coupled.snapshot.wheelOmegaRadS).toBeGreaterThan(2.0)
    expect(activeDiag.millWheelOmegaRadS).toBeGreaterThan(2.0)
    expect(activeDiag.anvilStrikeCount).toBeGreaterThan(0)

    const activeMillEmitter = engine
      .getDebugEmittersSnapshot()
      .find((e) => e.id === 'tay_watermill_gears')
    expect(activeMillEmitter).toBeDefined()
    expect(activeMillEmitter!.effectiveGain).toBeGreaterThan(0.2)
    expect(Math.abs(activeMillEmitter!.x - -634)).toBeLessThan(1.5)
    expect(Math.abs(activeMillEmitter!.y - 67.4)).toBeLessThan(1.5)
    expect(Math.abs(activeMillEmitter!.z - 224)).toBeLessThan(1.5)

    // 2. Close sluice (`0%`) and coast completely to rest (`wheelOmegaRadS = 0, flumeFlowAtWheel01 = 0, anvilImpactVelocity = 0`)
    coupled.setMillSluiceOpening(0)
    for (let step = 0; step < 140; step++) {
      elapsed += dt
      mockCtx.advanceTime(dt)
      const cmSnap = coupled.step(dt)
      engine.update({
        dt,
        elapsedSec: elapsed,
        camera: cam,
        diurnal: 'day',
        nocturnalFactor: 0,
        weather: 'sunny_breeze',
        windStrength: 0.36,
        windDirX: 0.82,
        windDirZ: 0.57,
        rainIntensity: 0,
        spillwayFlowRate: cmSnap.spillwayDischarge01,
        player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
        coupledMechanics: cmSnap,
      })
    }

    expect(coupled.snapshot.wheelOmegaRadS).toBe(0)
    expect(coupled.snapshot.flumeFlowAtWheel01).toBe(0)
    expect(coupled.snapshot.anvilImpactVelocity).toBe(0)

    const strikesOnceStopped = engine.getDiagnostics().anvilStrikeCount ?? 0

    // Run 60 additional frames at rest -> 0 active mill voices and 0 new anvil strikes
    for (let step = 0; step < 60; step++) {
      elapsed += dt
      mockCtx.advanceTime(dt)
      const cmSnap = coupled.step(dt)
      engine.update({
        dt,
        elapsedSec: elapsed,
        camera: cam,
        diurnal: 'day',
        nocturnalFactor: 0,
        weather: 'sunny_breeze',
        windStrength: 0.36,
        windDirX: 0.82,
        windDirZ: 0.57,
        rainIntensity: 0,
        spillwayFlowRate: cmSnap.spillwayDischarge01,
        player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
        coupledMechanics: cmSnap,
      })
    }

    const restDiag = engine.getDiagnostics()
    expect(restDiag.millWheelOmegaRadS).toBe(0)
    expect(restDiag.anvilStrikeCount).toBe(strikesOnceStopped)
    const stoppedMillEmitter = engine
      .getDebugEmittersSnapshot()
      .find((e) => e.id === 'tay_watermill_gears')
    expect(stoppedMillEmitter).toBeUndefined()

    engine.dispose()
  })

  it('opens acoustic wall-shutter occlusion LPF cutoffHz (> +3000 Hz) on mill and 342 MW powerhouse when cutawayAmount01 toggles 0 -> 1', async () => {
    const mockCtx = createFullMockAudioContext()
    const engine = createNaHangSpatialAudioEngine({
      world,
      placedStructures,
      spillwayProfileSpec: spillwaySpec,
      kineticEntities,
      getAvatars: () => [],
      createAudioContext: () => mockCtx as unknown as AudioContext,
    })

    const unlocked = await engine.unlock()
    expect(unlocked).toBe(true)

    const coupled = createNaHangCoupledMechanics({
      initialMillSluice01: 0.9,
      initialDamGate01: 0.88,
      initialCutawayOpen: false,
    })

    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 4000)
    let elapsed = 0
    const stepEngine = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        elapsed += 0.05
        mockCtx.advanceTime(0.05)
        const cmSnap = coupled.step(0.05)
        engine.update({
          dt: 0.05,
          elapsedSec: elapsed,
          camera: cam,
          diurnal: 'day',
          nocturnalFactor: 0,
          weather: 'sunny_breeze',
          windStrength: 0.35,
          windDirX: 0.82,
          windDirZ: 0.57,
          rainIntensity: 0,
          spillwayFlowRate: cmSnap.spillwayDischarge01,
          player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
          coupledMechanics: cmSnap,
        })
      }
    }

    // 1. Check `tay_watermill_gears` closed (cutawayAmount01 = 0) vs open (cutawayAmount01 = 1)
    cam.position.set(-624, 69.2, 232)
    cam.lookAt(-634, 67.4, 224)
    cam.updateMatrixWorld()

    coupled.setCutawayOpen(0)
    stepEngine(30)
    expect(coupled.snapshot.cutawayAmount01).toBe(0)
    const millClosed = engine
      .getDebugEmittersSnapshot()
      .find((e) => e.id === 'tay_watermill_gears')
    expect(millClosed).toBeDefined()

    coupled.setCutawayOpen(1)
    stepEngine(35)
    expect(coupled.snapshot.cutawayAmount01).toBe(1)
    const millOpen = engine
      .getDebugEmittersSnapshot()
      .find((e) => e.id === 'tay_watermill_gears')
    expect(millOpen).toBeDefined()
    expect(millOpen!.cutoffHz).toBeGreaterThan(millClosed!.cutoffHz + 3000)
    expect(engine.getDiagnostics().cutawayOcclusionHz).toBe(14500)

    // 2. Check `village_powerhouse_342mw` closed (cutawayAmount01 = 0) vs open (cutawayAmount01 = 1)
    const ph = world.landmarks.powerhouse
    cam.position.set(ph.x + 12, ph.y + 6, ph.z + 10)
    cam.lookAt(ph.x, ph.y + 4.5, ph.z)
    cam.updateMatrixWorld()

    coupled.setCutawayOpen(0)
    stepEngine(35)
    expect(coupled.snapshot.cutawayAmount01).toBe(0)
    const phClosed = engine
      .getDebugEmittersSnapshot()
      .find((e) => e.id === 'village_powerhouse_342mw')
    expect(phClosed).toBeDefined()

    coupled.setCutawayOpen(1)
    stepEngine(35)
    expect(coupled.snapshot.cutawayAmount01).toBe(1)
    const phOpen = engine
      .getDebugEmittersSnapshot()
      .find((e) => e.id === 'village_powerhouse_342mw')
    expect(phOpen).toBeDefined()
    expect(phOpen!.cutoffHz).toBeGreaterThan(phClosed!.cutoffHz + 3000)

    engine.dispose()
  })

  it('opens daytime score with bgm_nahang_signature_theme and pins signature_theme mode across diurnal presets with 0 3D PannerNodes', async () => {
    const mockCtx = createFullMockAudioContext()
    const rawCtx = mockCtx as unknown as AudioContext
    const stereoBgm = (sec: number) => rawCtx.createBuffer(2, Math.round(sec * 24000), 24000)

    const engine = createNaHangSpatialAudioEngine({
      world,
      placedStructures,
      spillwayProfileSpec: spillwaySpec,
      kineticEntities,
      getAvatars: () => [],
      createAudioContext: () => rawCtx,
      assetBankOptions: {
        initialBuffers: {
          bgm_nahang_signature_theme: stereoBgm(12.0),
          bgm_day_terraces: stereoBgm(10.0),
          bgm_night_starlight: stereoBgm(10.0),
        },
        disableNetworkFetch: true,
      },
    })

    expect(await engine.unlock()).toBe(true)

    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 4000)
    cam.position.set(0, 120, 0)
    cam.lookAt(0, 100, -100)
    cam.updateMatrixWorld()

    for (let i = 0; i < 6; i++) {
      mockCtx.advanceTime(0.1)
      engine.update({
        dt: 0.1,
        elapsedSec: (i + 1) * 0.1,
        camera: cam,
        diurnal: 'day',
        nocturnalFactor: 0,
        weather: 'sunny_breeze',
        windStrength: 0.35,
        windDirX: 0.82,
        windDirZ: 0.57,
        rainIntensity: 0,
        spillwayFlowRate: 0.85,
        player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
      })
    }

    const dayDiag = engine.getDiagnostics()
    expect(dayDiag.musicMode).toBe('auto_diurnal')
    expect(dayDiag.musicSuite).toBe('day')
    expect(dayDiag.musicUsingAsset).toBe(true)
    expect(dayDiag.musicAssetId).toBe('bgm_nahang_signature_theme')

    // Switch to `signature_theme` mode while sky is `night` -> keeps playing `bgm_nahang_signature_theme`
    const pannersBefore = mockCtx.getPanner3dCount()
    engine.setMusicMode('signature_theme')
    for (let i = 0; i < 20; i++) {
      mockCtx.advanceTime(0.1)
      engine.update({
        dt: 0.1,
        elapsedSec: 1.0 + i * 0.1,
        camera: cam,
        diurnal: 'night',
        nocturnalFactor: 1,
        weather: 'clear',
        windStrength: 0.2,
        windDirX: 0.82,
        windDirZ: 0.57,
        rainIntensity: 0,
        spillwayFlowRate: 0.85,
        player: { active: false, x: 0, y: 0, z: 0, isMoving: false, isRunning: false },
      })
    }

    const sigDiag = engine.getDiagnostics()
    expect(sigDiag.musicMode).toBe('signature_theme')
    expect(sigDiag.musicSuite).toBe('signature_theme')
    expect(sigDiag.musicUsingAsset).toBe(true)
    expect(sigDiag.musicAssetId).toBe('bgm_nahang_signature_theme')
    expect(mockCtx.getPanner3dCount()).toBe(pannersBefore)

    engine.dispose()
  })
})
