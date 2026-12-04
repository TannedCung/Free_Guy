import { describe, it, expect, vi, afterEach } from 'vitest'
import * as THREE from 'three'
import { AgentAvatarManager } from './AgentAvatar3D'
import { createNaHangKineticCorridors } from './KineticCorridors'
import { getNaHangWorldModel } from './core/worldModel'
import { createNaHangSpatialAudioEngine } from './audio/NaHangSpatialAudioEngine'
import { installUnityWebAudioBridge } from '../world_shared/unityWebAudioBridge'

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

function createMockAudioContext() {
  let now = 0.5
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

describe('Headless Audio-Only Mode (Three.js kinematics, acoustic follow & 10 Hz bridge)', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('advances villager route kinematics and follow-listener audio pose without solving 32-joint limb rigs', () => {
    const mockCtx = createMockAudioContext()
    const world = getNaHangWorldModel()
    const avatarMgr = new AgentAvatarManager({
      getWalkableHeight: (x, z) => world.getWalkableHeight(x, z),
      sampleGroundY: (x, z) => world.getWalkableHeight(x, z),
      corridors: [
        {
          id: 'headless_follow_corridor',
          name: 'Headless Follow Test',
          focalZone: 'town_cafe_promenade',
          points: [
            [-620, 420],
            [-540, 420],
            [-540, 480],
            [-620, 480],
          ],
          closed: true,
          defaultSpeedMps: 3.4,
        },
      ],
    })

    const kinetic = createNaHangKineticCorridors({
      world,
      qualityTier: 'fast',
    })

    const audioEngine = createNaHangSpatialAudioEngine({
      world,
      placedStructures: [],
      spillwayProfileSpec: { stations: [], tailraceFoamPath: [] },
      kineticEntities: kinetic.acousticEntities,
      getAvatars: () => avatarMgr.avatars,
      createAudioContext: () => mockCtx as unknown as AudioContext,
      assetBankOptions: { disableNetworkFetch: true },
    })

    try {
      void audioEngine.unlock()
      const followed = avatarMgr.avatars[0]
      expect(followed).toBeDefined()

      // Clear any station pause so the avatar actively walks forward along the corridor
      followed.pauseRemainingSec = 0
      const startPos = followed.root.position.clone()
      const initialLegRotX = followed.characterRig.legL.rotation.x
      const initialArmRotX = followed.characterRig.armL.rotation.x

      const followCam = new THREE.PerspectiveCamera(46, 16 / 9, 0.3, 5400)
      const followPosScratch = new THREE.Vector3()
      const followLookScratch = new THREE.Vector3()

      // 15 ticks at 10 Hz (1.5s total) strictly in kinematics-only headless mode
      let elapsed = 0
      for (let i = 0; i < 15; i++) {
        const dt = 0.1
        elapsed += dt
        mockCtx.advanceTime(dt)
        avatarMgr.updateKinematicsOnly(dt, elapsed)

        expect(avatarMgr.getFollowTarget(followed.id, followPosScratch, followLookScratch)).toBe(
          true,
        )
        followCam.position.copy(followPosScratch)
        followCam.lookAt(followLookScratch)
        followCam.updateMatrixWorld(true)

        audioEngine.update({
          dt,
          elapsedSec: elapsed,
          camera: followCam,
          diurnal: 'day',
          nocturnalFactor: 0,
          weather: 'clear',
          windStrength: 0.4,
          windDirX: 0.82,
          windDirZ: 0.57,
          rainIntensity: 0,
          spillwayFlowRate: 0.85,
          player: {
            active: false,
            x: 0,
            y: 0,
            z: 0,
            isMoving: false,
            isRunning: false,
          },
        })
      }

      const endPos = followed.root.position.clone()
      expect(endPos.distanceTo(startPos)).toBeGreaterThan(1.0)
      // 32-joint skeletal limb rigs were NOT touched during headless kinematics-only steps
      expect(followed.characterRig.legL.rotation.x).toBe(initialLegRotX)
      expect(followed.characterRig.armL.rotation.x).toBe(initialArmRotX)

      // 3D WebAudio AudioListener followed the moving villager via followCam without rendering
      expect(mockCtx.listener.positionX.value).toBeCloseTo(followCam.position.x, 3)
      expect(mockCtx.listener.positionZ.value).toBeCloseTo(followCam.position.z, 3)
    } finally {
      audioEngine.dispose()
      kinetic.dispose()
      avatarMgr.dispose()
    }
  })

  it('KineticCorridors.update(headlessOnly=true) advances acoustic boats/scooters while skipping carp matrix uploads', () => {
    const world = getNaHangWorldModel()
    const kinetic = createNaHangKineticCorridors({
      world,
      qualityTier: 'fast',
    })

    try {
      const instancedMeshes: THREE.InstancedMesh[] = []
      kinetic.group.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          instancedMeshes.push(obj)
        }
      })
      expect(instancedMeshes.length).toBeGreaterThan(0)
      const spies = instancedMeshes.map((m) => vi.spyOn(m, 'setMatrixAt'))

      const boat0 = kinetic.acousticEntities.boats[0]
      const scooter0 = kinetic.acousticEntities.scooters[0]
      expect(boat0).toBeDefined()
      expect(scooter0).toBeDefined()

      const startBoatPos = boat0.root.position.clone()
      const startScooterPos = scooter0.root.position.clone()
      const camPos = new THREE.Vector3(-250, 120, 260)

      // Step in acoustic-only headless mode -> boats & scooters advance, 0 carp matrix updates
      for (let i = 0; i < 10; i++) {
        kinetic.update(0.1, 1.0 + i * 0.1, camPos, true)
      }

      expect(boat0.root.position.distanceTo(startBoatPos)).toBeGreaterThan(0.5)
      expect(scooter0.root.position.distanceTo(startScooterPos)).toBeGreaterThan(0.5)
      for (const s of spies) {
        expect(s).not.toHaveBeenCalled()
      }

      // Contrast with full video update -> instanced carp matrices update normally
      kinetic.update(0.05, 2.2, camPos, false)
      expect(spies.some((s) => s.mock.calls.length > 0)).toBe(true)
    } finally {
      kinetic.dispose()
    }
  })

  it('unityWebAudioBridge switches to a 10 Hz (100ms) setInterval when headless is enabled and resumes rAF on wake', () => {
    vi.useFakeTimers()
    const setIntervalSpy = vi.spyOn(window, 'setInterval')
    const clearIntervalSpy = vi.spyOn(window, 'clearInterval')
    const engineUpdateSpy = vi.fn()
    let mutedState = false
    const fakeEngine = {
      unlock: vi.fn().mockResolvedValue(true),
      toggleMute: vi.fn(),
      setMuted: vi.fn((m: boolean) => {
        mutedState = m
      }),
      setMasterVolume: vi.fn(),
      setSpatialVolume: vi.fn(),
      setMusicVolume: vi.fn(),
      setMusicMode: vi.fn(),
      getMusicMode: () => 'auto_diurnal' as const,
      getMixerState: () => ({
        unlocked: true,
        muted: mutedState,
        masterVolume: 0.85,
        spatialVolume: 0.92,
        musicVolume: 0.68,
        musicMode: 'auto_diurnal' as const,
      }),
      getDiagnostics: () => ({
        unlocked: true,
        muted: mutedState,
        activeSpatialVoices: 4,
        voiceBudgetMax: 24,
        isSubmerged: false,
        dominantHydraulicZone: 'song_gam_river',
        spillwayDuckingDb: 0,
        diurnal: 'day' as const,
        musicMode: 'auto_diurnal' as const,
        musicSuite: 'Na Hang Dawn',
        musicCueName: 'Morning Mist',
        musicTempoBpm: 72,
        musicIsResting: false,
        activeVoices: [],
      }),
      triggerCue: vi.fn(),
      playInteractionCue: vi.fn(),
      update: engineUpdateSpy,
      dispose: vi.fn(),
    }

    const handle = installUnityWebAudioBridge({
      createEngine: () => fakeEngine as unknown as ReturnType<typeof createNaHangSpatialAudioEngine>,
    })

    try {
      handle.unlock()
      engineUpdateSpy.mockClear()

      handle.setHeadless(true)
      expect(handle.isHeadless()).toBe(true)
      expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 100)

      // 350ms at 10 Hz (100ms interval) -> exactly 3 background audio frames (not 21+ 60 Hz rAF frames)
      vi.advanceTimersByTime(350)
      expect(engineUpdateSpy).toHaveBeenCalledTimes(3)

      // Update listener pose for a moving followed villager while headless
      handle.updateListenerPose?.(-120, 52, 85, 0, 0, 1, 1, 0.2)
      expect(handle.getLastListenerPoseRH()).toMatchObject({
        x: -120,
        y: 52,
        z: -85,
      })

      handle.setHeadless(false)
      expect(handle.isHeadless()).toBe(false)
      expect(clearIntervalSpy).toHaveBeenCalled()

      // Resumes ~60 Hz requestAnimationFrame loop on wake
      const countAtWake = engineUpdateSpy.mock.calls.length
      vi.advanceTimersByTime(250)
      expect(engineUpdateSpy.mock.calls.length - countAtWake).toBeGreaterThanOrEqual(10)

      handle.dispose()
      const countAtDispose = engineUpdateSpy.mock.calls.length
      vi.advanceTimersByTime(300)
      expect(engineUpdateSpy).toHaveBeenCalledTimes(countAtDispose)
    } finally {
      handle.dispose()
    }
  })
})
