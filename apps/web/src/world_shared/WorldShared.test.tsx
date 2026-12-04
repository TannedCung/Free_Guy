import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import blueprintRaw from '@regions/na_hang/nahang_blueprint.json' with { type: 'json' }
import coupledMechanicsSpec from '@regions/na_hang/coupled_mechanics.json' with { type: 'json' }
import {
  LANDMARK_ANCHORS,
  getNaHangWorldModel,
  projectRealMetersToDiorama as worldProjectRealMetersToDiorama,
} from '../world3d_nahang/core/worldModel'
import {
  CAMERA_PRESET_BUTTONS,
  CRAFT_STATION_METAS,
  DIURNAL_PRESETS,
  WEATHER_PRESETS,
  findCraftStationMeta,
  type CraftStationMeta,
} from './contracts'
import { WorldHudShell } from './WorldHudShell'
import {
  UNITY_BRIDGE_BLUEPRINT_META,
  createAudioSceneAdapters,
  getUnityWatermillPoseRH,
  installUnityWebAudioBridge,
  projectRealMetersToDiorama,
  unityLhToThreeRhPose,
  type BridgeWindow,
  type UnityWebAudioBridgeHandle,
} from './unityWebAudioBridge'

function makeMockAudioParam(initial = 0) {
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
      positionX: makeMockAudioParam(0),
      positionY: makeMockAudioParam(0),
      positionZ: makeMockAudioParam(0),
      forwardX: makeMockAudioParam(0),
      forwardY: makeMockAudioParam(0),
      forwardZ: makeMockAudioParam(-1),
      upX: makeMockAudioParam(0),
      upY: makeMockAudioParam(1),
      upZ: makeMockAudioParam(0),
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
      return { ...baseNode(), gain: makeMockAudioParam(1) }
    },
    createBiquadFilter() {
      return {
        ...baseNode(),
        type: 'lowpass',
        frequency: makeMockAudioParam(2000),
        Q: makeMockAudioParam(1),
        gain: makeMockAudioParam(0),
        detune: makeMockAudioParam(0),
      }
    },
    createOscillator() {
      return {
        ...baseNode(),
        type: 'sine',
        frequency: makeMockAudioParam(440),
        detune: makeMockAudioParam(0),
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
        playbackRate: makeMockAudioParam(1),
        detune: makeMockAudioParam(0),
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
      return { ...baseNode(), delayTime: makeMockAudioParam(0) }
    },
    createDynamicsCompressor() {
      return {
        ...baseNode(),
        threshold: makeMockAudioParam(-6),
        knee: makeMockAudioParam(8),
        ratio: makeMockAudioParam(6),
        attack: makeMockAudioParam(0.003),
        release: makeMockAudioParam(0.18),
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
        positionX: makeMockAudioParam(0),
        positionY: makeMockAudioParam(0),
        positionZ: makeMockAudioParam(0),
        orientationX: makeMockAudioParam(1),
        orientationY: makeMockAudioParam(0),
        orientationZ: makeMockAudioParam(0),
        setPosition() {},
        setOrientation() {},
      }
    },
    createStereoPanner() {
      return {
        ...baseNode(),
        pan: makeMockAudioParam(0),
      }
    },
    createConstantSource() {
      return {
        ...baseNode(),
        offset: makeMockAudioParam(1),
        start() {},
        stop() {},
      }
    },
  }
  return ctx
}

describe('world_shared contracts, <WorldHudShell>, and unityWebAudioBridge', () => {
  const handlesToDispose: UnityWebAudioBridgeHandle[] = []
  const bWin = () => window as BridgeWindow

  beforeEach(() => {
    window.history.replaceState({}, '', '/')
    const w = bWin()
    delete w.__freeGuyEnsureWebAudio
    delete w.__freeGuyPendingMusicMode
    delete w.__freeGuyPendingAudioUnlock
    delete w.__freeGuyPendingSoundscape
    delete w.__freeGuyPendingWorkshop
    delete w.__freeGuyPendingListenerPose
    w.__freeGuyWebAudioEngine = null
  })

  afterEach(() => {
    while (handlesToDispose.length > 0) {
      handlesToDispose.pop()?.dispose()
    }
    window.history.replaceState({}, '', '/')
    const w = bWin()
    delete w.__freeGuyEnsureWebAudio
    delete w.__freeGuyPendingMusicMode
    delete w.__freeGuyPendingAudioUnlock
    delete w.__freeGuyPendingSoundscape
    delete w.__freeGuyPendingWorkshop
    delete w.__freeGuyPendingListenerPose
    w.__freeGuyWebAudioEngine = null
  })

  it('maintains parity for diurnal, subtropical weather, camera presets, and craft tour stations', () => {
    expect(DIURNAL_PRESETS.map((d) => d.id)).toEqual(['dawn', 'day', 'golden_sunset', 'night'])
    expect(DIURNAL_PRESETS.find((d) => d.id === 'golden_sunset')?.label).toBe('Sunset')

    expect(WEATHER_PRESETS.map((w) => w.id)).toEqual([
      'clear',
      'sunny_breeze',
      'morning_valley_mist',
      'sun_shower_rainbow',
      'tropical_rain',
      'monsoon_storm',
    ])
    expect(WEATHER_PRESETS.some((w) => /snow|blizzard/i.test(w.id))).toBe(false)

    expect(CAMERA_PRESET_BUTTONS[0]).toMatchObject({ id: 'overview', key: '1', label: 'Overview' })
    expect(CAMERA_PRESET_BUTTONS[1]).toMatchObject({
      id: 'dam_spillway',
      key: '2',
      label: 'Dam & Spillway',
    })
    expect(CAMERA_PRESET_BUTTONS.map((p) => p.id)).toContain('watermill_forge')

    expect(CRAFT_STATION_METAS.map((s) => s.id)).toEqual([
      'watermill_sawmill',
      'powerhouse_rotors',
      'artisan_brocade',
      'artisan_distillery',
      'artisan_tea',
      'artisan_dao_ritual',
    ])
    expect(findCraftStationMeta('artisan_hat_then')?.name).toBe('Bà Nông Thị Then')
    expect(findCraftStationMeta('artisan_blacksmith')?.autoCutaway).toBe(true)
  })

  it('renders <WorldHudShell> controls, routes interactions, and hides cleanly when visible=false', () => {
    const onSelectDiurnal = vi.fn()
    const onSelectWeather = vi.fn()
    const onSelectPreset = vi.fn()
    const onSelectQuality = vi.fn()
    const onToggleMusic = vi.fn()
    const onChangeMusicMode = vi.fn()
    const onToggleCutaway = vi.fn()
    const onSluiceChange = vi.fn()
    const onCycleCraftTour = vi.fn()
    const onSelectCraftStation = vi.fn()

    const { rerender } = render(
      <WorldHudShell
        visible={true}
        graphicsApi="WebGPU"
        diurnal="day"
        onSelectDiurnal={onSelectDiurnal}
        weather="clear"
        onSelectWeather={onSelectWeather}
        qualitySetting="balanced"
        onSelectQuality={onSelectQuality}
        musicMuted={false}
        audioUnlocked={true}
        musicMode="auto_diurnal"
        onToggleMusic={onToggleMusic}
        onChangeMusicMode={onChangeMusicMode}
        cutawayOpen={false}
        onToggleCutaway={onToggleCutaway}
        sluicePct={85}
        onSluiceChange={onSluiceChange}
        showCraftStationChips={true}
        onCycleCraftTour={onCycleCraftTour}
        onSelectCraftStation={onSelectCraftStation}
        activePreset="overview"
        onSelectPreset={onSelectPreset}
        telemetry={{ fps: 61.4, agents: 14, spatialVoices: 5 }}
        leftDrawerSlot={<div data-testid="slot-left-drawer">Journal</div>}
        topRightSlot={<div data-testid="slot-top-right">Inspector</div>}
      />,
    )

    expect(screen.getByTestId('unity-graphics-api')).toHaveTextContent('WebGPU')
    expect(screen.getByTestId('unity-telemetry-pill')).toHaveTextContent(
      'Unity 6 URP (WebGPU) · 61 FPS · 14 Villagers · 5/24 Voices',
    )
    expect(screen.getByTestId('slot-left-drawer')).toBeInTheDocument()
    expect(screen.getByTestId('slot-top-right')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sunset' }))
    expect(onSelectDiurnal).toHaveBeenCalledWith('golden_sunset')

    fireEvent.click(screen.getByRole('button', { name: 'Valley Mist' }))
    expect(onSelectWeather).toHaveBeenCalledWith('morning_valley_mist')

    fireEvent.click(screen.getByRole('button', { name: /Dam & Spillway/i }))
    expect(onSelectPreset).toHaveBeenCalledWith('dam_spillway')

    fireEvent.click(screen.getByRole('button', { name: 'High' }))
    expect(onSelectQuality).toHaveBeenCalledWith('high')

    fireEvent.click(screen.getByTestId('unity-music-toggle'))
    expect(onToggleMusic).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('hud-music-mode-toggle'))
    expect(onChangeMusicMode).toHaveBeenCalledWith('hat_then_dan_tinh')

    const cutawayBtn = screen.getByTestId('unity-cutaway-toggle')
    expect(cutawayBtn).toHaveTextContent(/\[C\] Cutaway$/i)
    fireEvent.click(cutawayBtn)
    expect(onToggleCutaway).toHaveBeenCalledTimes(1)

    fireEvent.change(screen.getByTestId('unity-sluice-slider'), { target: { value: '40' } })
    expect(onSluiceChange).toHaveBeenCalledWith(40)
    expect(screen.getByTestId('unity-sluice-value')).toHaveTextContent('85%')

    fireEvent.click(screen.getByTestId('unity-craft-next'))
    expect(onCycleCraftTour).toHaveBeenCalledWith(1)
    fireEvent.click(screen.getByTestId('unity-craft-prev'))
    expect(onCycleCraftTour).toHaveBeenCalledWith(-1)

    const brocadeChip = screen.getByTestId('hud-craft-chip-artisan_brocade')
    fireEvent.click(brocadeChip)
    expect(onSelectCraftStation).toHaveBeenCalledWith(
      expect.objectContaining<Partial<CraftStationMeta>>({ id: 'artisan_brocade' }),
    )

    // Cutaway active state + capture hidden state
    rerender(
      <WorldHudShell
        visible={false}
        diurnal="day"
        onSelectDiurnal={onSelectDiurnal}
        weather="clear"
        onSelectWeather={onSelectWeather}
        musicMuted={true}
        onToggleMusic={onToggleMusic}
        cutawayOpen={true}
        onToggleCutaway={onToggleCutaway}
        sluicePct={0}
        onSluiceChange={onSluiceChange}
        activePreset="overview"
        onSelectPreset={onSelectPreset}
      />,
    )
    expect(screen.queryByTestId('unity-telemetry-pill')).toBeNull()
    expect(screen.queryByTestId('unity-cutaway-toggle')).toBeNull()
  })

  it('degrades gracefully in jsdom without AudioContext and converts Unity LH pose to Three RH (z -> -z)', () => {
    const pose = unityLhToThreeRhPose(18, 54, -92, 0.6, 0, 0.8)
    expect(pose.x).toBe(18)
    expect(pose.y).toBe(54)
    expect(pose.z).toBe(92)
    expect(pose.forwardX).toBeCloseTo(0.6, 5)
    expect(pose.forwardY).toBeCloseTo(0, 5)
    expect(pose.forwardZ).toBeCloseTo(-0.8, 5)

    // No window.AudioContext in jsdom -> 0 exceptions across full bridge lifecycle
    const handle = installUnityWebAudioBridge({ disableAutoLoop: true })
    handlesToDispose.push(handle)

    expect(window.__freeGuyEnsureWebAudio?.()).toBe(handle)
    expect(window.__freeGuyWebAudioEngine).toBe(handle)
    expect(handle.unlock()).toBe(false)
    expect(handle.isUnlocked()).toBe(false)

    handle.setMode('hat_then_dan_tinh')
    expect(handle.getMode()).toBe('hat_then_dan_tinh')

    handle.updateParams(0.75, 0.45, false, 2)
    handle.updateWorkshop?.(0.9, 0.85, 0.85, 3, true)
    handle.updateListenerPose?.(-12, 48, 30, 0, 0, -1, 4, 0.78)
    expect(handle.getLastListenerPoseRH()).toMatchObject({
      x: -12,
      y: 48,
      z: -30,
      forwardX: 0,
      forwardY: 0,
      forwardZ: 1,
    })
    expect(handle.getWeatherState()).toEqual({
      weather: 'tropical_rain',
      rainIntensity: 0.78,
      diurnal: 'golden_sunset',
    })
  })

  it('drives 5-specialist NaHangSpatialAudioEngine with exact LH->RH listener pose, workshop foley & cutaway occlusion', () => {
    const mockCtx = createMockAudioContext()
    const handle = installUnityWebAudioBridge({
      createAudioContext: () => mockCtx as unknown as AudioContext,
      assetBankOptions: { disableNetworkFetch: true },
      disableAutoLoop: true,
    })
    handlesToDispose.push(handle)

    expect(handle.unlock()).toBe(true)
    expect(handle.isUnlocked()).toBe(true)

    // Position listener right beside Unity watermill (-492, 44, -380 LH -> -492, 44, +380 RH)
    handle.updateListenerPose?.(-492, 44, -380, 0.6, 0, 0.8, 5, 0.92)
    expect(mockCtx.listener.positionX.value).toBeCloseTo(-492, 4)
    expect(mockCtx.listener.positionY.value).toBeCloseTo(44, 4)
    expect(mockCtx.listener.positionZ.value).toBeCloseTo(380, 4)
    expect(mockCtx.listener.forwardX.value).toBeCloseTo(0.6, 4)
    expect(mockCtx.listener.forwardY.value).toBeCloseTo(0, 4)
    expect(mockCtx.listener.forwardZ.value).toBeCloseTo(-0.8, 4)
    expect(handle.getWeatherState()).toMatchObject({
      weather: 'monsoon_storm',
      rainIntensity: 0.92,
    })

    // Cutaway closed (1850 Hz) -> initial hammer strike count baseline (0)
    mockCtx.advanceTime(0.05)
    handle.updateWorkshop?.(1.0, 0.85, 0.85, 0, false)
    const diagClosed = handle.getDiagnostics()
    expect(diagClosed?.cutawayOcclusionHz).toBe(1850)
    expect(diagClosed?.millWheelOmegaRadS).toBeGreaterThan(1.5)

    // Cutaway open (14500 Hz) + new hammer strike (0 -> 1) triggers 3D anvil strike
    mockCtx.advanceTime(0.05)
    handle.updateWorkshop?.(1.0, 0.85, 0.85, 1, true)
    const diagOpen = handle.getDiagnostics()
    expect(diagOpen?.cutawayOcclusionHz).toBe(14500)
    expect(diagOpen?.anvilStrikeCount).toBe(1)

    // Closing sluice to 0% zeroes wheel angular velocity and suppresses anvil strikes
    mockCtx.advanceTime(0.05)
    handle.updateWorkshop?.(1.0, 0, 0, 2, true)
    const diagStopped = handle.getDiagnostics()
    expect(diagStopped?.millWheelOmegaRadS).toBe(0)
    expect(diagStopped?.anvilStrikeCount).toBe(1)
  })

  it('enforces capture mode mute gate (?capture=1 / isCaptureMode) and replays pending jslib state', () => {
    window.history.replaceState({}, '', '/map3d?renderer=unity&capture=1')
    const mockCtx = createMockAudioContext()
    const handle = installUnityWebAudioBridge({
      createAudioContext: () => mockCtx as unknown as AudioContext,
      assetBankOptions: { disableNetworkFetch: true },
      disableAutoLoop: true,
    })
    handlesToDispose.push(handle)

    expect(handle.getMode()).toBe('muted')
    expect(handle.unlock()).toBe(false)
    expect(handle.isUnlocked()).toBe(false)
    expect(handle.getMixerState()?.muted).toBe(true)

    handle.setMode('auto')
    expect(handle.getMode()).toBe('muted')
    expect(handle.getMixerState()?.muted).toBe(true)
    handle.dispose()

    // Now test normal non-capture replay of pending .jslib state set before bridge mounted
    window.history.replaceState({}, '', '/map3d?renderer=unity')
    const w = bWin()
    w.__freeGuyPendingMusicMode = 'hat_then_dan_tinh'
    w.__freeGuyPendingAudioUnlock = true
    w.__freeGuyPendingSoundscape = {
      spillway01: 0.65,
      wind01: 0.5,
      submerged: false,
      diurnalCode: 0,
    }
    w.__freeGuyPendingListenerPose = {
      px: 10,
      py: 70,
      pz: -25,
      fx: 0,
      fy: 0,
      fz: 1,
      weatherCode: 2,
      rain01: 0.1,
    }

    const mockCtx2 = createMockAudioContext()
    const handle2 = installUnityWebAudioBridge({
      createAudioContext: () => mockCtx2 as unknown as AudioContext,
      assetBankOptions: { disableNetworkFetch: true },
      disableAutoLoop: true,
    })
    handlesToDispose.push(handle2)

    expect(handle2.getMode()).toBe('hat_then_dan_tinh')
    expect(handle2.isUnlocked()).toBe(true)
    expect(mockCtx2.listener.positionZ.value).toBeCloseTo(25, 4)
    expect(handle2.getWeatherState()).toEqual({
      weather: 'morning_valley_mist',
      rainIntensity: 0.1,
      diurnal: 'dawn',
    })
    expect(handle2.getDiagnostics()?.musicMode).toBe('hat_then_dan_tinh')
  })

  it('sources world landmarks, warp projection, and Unity watermill RH pose from @regions specs', () => {
    expect(UNITY_BRIDGE_BLUEPRINT_META).toEqual(blueprintRaw.meta)
    expect(projectRealMetersToDiorama(-118.5, -198.0)).toEqual(
      worldProjectRealMetersToDiorama(-118.5, -198.0),
    )

    const [lx, ly, lz] = coupledMechanicsSpec.worldPlacements.unity_lh
    expect(getUnityWatermillPoseRH()).toEqual([lx, ly, -lz])

    const adapters = createAudioSceneAdapters()
    const canonicalWorld = getNaHangWorldModel()
    expect(Object.keys(adapters.world.landmarks)).toEqual(Object.keys(LANDMARK_ANCHORS))
    expect(Object.keys(adapters.world.landmarks)).toHaveLength(21)
    expect(adapters.world.landmarks.cfrd_dam).toEqual(LANDMARK_ANCHORS.cfrd_dam)
    expect(adapters.world.landmarks.tay_homestead_south_3).toEqual(
      LANDMARK_ANCHORS.tay_homestead_south_3,
    )
    expect(adapters.world.damCrestPolyline).toEqual(canonicalWorld.damCrestPolyline)
    expect(adapters.world.spillwayProfile.weirCenter).toEqual(
      canonicalWorld.spillwayProfile.weirCenter,
    )

    const millRecord = adapters.placedStructures.find((s) => s.id === 'tay_watermill_forge')
    expect(millRecord).toBeDefined()
    expect([millRecord!.worldX, millRecord!.worldY, millRecord!.worldZ]).toEqual([lx, ly, -lz])

    const thoCamRecord = adapters.placedStructures.find((s) => s.id === 'tho_cam_brocade_workshop')
    expect(thoCamRecord?.worldY).toBeCloseTo(canonicalWorld.getTerrainHeight(-598, 274), 4)
  })
})
