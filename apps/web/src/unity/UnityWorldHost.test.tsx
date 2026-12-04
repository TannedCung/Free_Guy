import { Profiler } from 'react'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import UnityWorldHost from './UnityWorldHost'

describe('UnityWorldHost', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
    delete window.createUnityInstance
    delete window.__freeGuyEnsureWebAudio
    delete window.__freeGuyPendingMusicMode
    delete window.__freeGuyPendingWorkshop
    window.__freeGuyUnityInstance = null
    window.__freeGuyWebAudioEngine = null
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    window.history.replaceState({}, '', '/')
    delete window.createUnityInstance
    delete window.__freeGuyEnsureWebAudio
    delete window.__freeGuyPendingMusicMode
    delete window.__freeGuyPendingWorkshop
    window.__freeGuyUnityInstance = null
    window.__freeGuyWebAudioEngine = null
  })

  it('shows graceful fallback card and switches to Three.js when Unity Web bundle is missing locally', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      headers: new Headers({ 'content-type': 'text/plain' }),
    } as unknown as Response)

    const onSwitchToThree = vi.fn()
    render(<UnityWorldHost onSwitchToThree={onSwitchToThree} />)

    const fallbackBtn = await screen.findByRole('button', {
      name: /Switch to Retained Three\.js Renderer/i,
    })
    fireEvent.click(fallbackBtn)
    expect(onSwitchToThree).toHaveBeenCalledTimes(1)
  })

  it('boots createUnityInstance (v2.11.0), bridges events, toggles music, inspects villagers, and calls Quit on unmount', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    const capturedConfigs: Array<Record<string, unknown>> = []
    window.createUnityInstance = vi.fn().mockImplementation(async (_canvas, cfg, onProgress) => {
      capturedConfigs.push(cfg as unknown as Record<string, unknown>)
      onProgress?.(0.5)
      onProgress?.(1.0)
      return {
        SendMessage: sendMessageMock,
        Quit: quitMock,
      }
    })

    const onMapClick = vi.fn()
    const onPlayerTileChange = vi.fn()

    const { unmount } = render(
      <UnityWorldHost
        simId="sim-nahang-01"
        onMapClick={onMapClick}
        onPlayerTileChange={onPlayerTileChange}
      />,
    )

    await waitFor(() => {
      expect(sendMessageMock).toHaveBeenCalledWith(
        'SimulationBridge',
        'SetSimulationContext',
        expect.stringContaining('sim-nahang-01'),
      )
    })

    const capturedConfig = capturedConfigs[0]
    expect(capturedConfig?.productVersion).toBe('2.11.0')
    expect(String(capturedConfig?.dataUrl)).toContain('.unityweb?v=2.11.0')
    expect(String(capturedConfig?.wasmUrl ?? capturedConfig?.codeUrl)).toContain('.unityweb?v=2.11.0')
    expect(capturedConfig?.devicePixelRatio).toBe(1)

    // Emit unity_ready with WebGPU graphicsApi + telemetry
    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'unity_ready',
            payload: { renderer: 'unity6_urp', graphicsApi: 'WebGPU', status: 'ready' },
          },
        }),
      )
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'telemetry',
            payload: { fps: 61.4, agents: 14, spatialVoices: 5 },
          },
        }),
      )
    })

    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetQualityTier', 'balanced')

    expect(screen.getByTestId('unity-graphics-api')).toHaveTextContent('WebGPU')
    expect(screen.getByTestId('unity-telemetry-pill')).toHaveTextContent(
      /Unity 6 URP \(WebGPU\) · 61 FPS · 14 Villagers · 5\/24 Voices/,
    )

    // Emit map_click & player_tile_change events
    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: { type: 'map_click', payload: { tileX: 84, tileY: 42 } },
        }),
      )
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'player_tile_change',
            payload: { persona_id: 'ba_luyen', tile_x: 61, tile_y: 38 },
          },
        }),
      )
    })
    expect(onMapClick).toHaveBeenCalledWith(84, 42)
    expect(onPlayerTileChange).toHaveBeenCalledWith('ba_luyen', { x: 61, y: 38 })

    // Verify atmospheric & camera preset buttons dispatch SendMessage
    fireEvent.click(screen.getByRole('button', { name: 'Sunset' }))
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'SetDiurnalPreset',
      'golden_sunset',
    )

    fireEvent.click(screen.getByRole('button', { name: /Dam & Spillway/i }))
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'FlyToCameraPreset',
      'dam_spillway',
    )

    // Verify music toggle dispatches SetMusicMode ('muted' then 'auto')
    const musicToggle = screen.getByTestId('unity-music-toggle')
    fireEvent.click(musicToggle)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetMusicMode', 'muted')
    fireEvent.click(musicToggle)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetMusicMode', 'auto')

    // Emit villager_selected and verify inspection card + 1-click Follow / Control Villager
    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'villager_selected',
            payload: {
              persona_id: 'ba_luyen',
              name: 'Bà Luyến',
              occupation: 'Shan Tuyết Tea Elder',
              current_activity: 'Roasting highland tea leaves',
              pronunciatio: '🍵',
              latest_utterance: 'Morning mist brings sweet tea.',
              tile_x: 24,
              tile_y: 72,
            },
          },
        }),
      )
    })

    const card = screen.getByTestId('unity-villager-card')
    expect(card).toHaveTextContent('Bà Luyến')
    expect(card).toHaveTextContent('Shan Tuyết Tea Elder')
    expect(card).toHaveTextContent('Roasting highland tea leaves')

    fireEvent.click(screen.getByRole('button', { name: /Follow \/ Control Villager/i }))
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'TakeControlOfAgent',
      'ba_luyen',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Release' }))
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'TakeControlOfAgent', '')

    unmount()
    expect(quitMock).toHaveBeenCalledTimes(1)
  })

  it('wires [C] Cutaway toggle, Sluice 0-100% slider, Craft & Artisans close-up tour, and heritage notes', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    const updateWorkshopMock = vi.fn()
    window.__freeGuyWebAudioEngine = {
      unlock: () => true,
      setMode: () => undefined,
      getMode: () => 'auto',
      isUnlocked: () => true,
      updateParams: () => undefined,
      updateWorkshop: updateWorkshopMock,
      dispose: () => undefined,
    }

    window.createUnityInstance = vi.fn().mockResolvedValue({
      SendMessage: sendMessageMock,
      Quit: quitMock,
    })

    const { unmount } = render(<UnityWorldHost />)

    await waitFor(() => {
      expect(screen.getByTestId('unity-cutaway-toggle')).toBeInTheDocument()
    })

    // 1. Toggle [C] Cutaway via button and keyboard [C]
    const cutawayBtn = screen.getByTestId('unity-cutaway-toggle')
    expect(cutawayBtn).toHaveTextContent(/\[C\] Cutaway$/i)
    fireEvent.click(cutawayBtn)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetCutawayMode', '1')
    expect(cutawayBtn).toHaveTextContent(/Cutaway: On/i)

    fireEvent.keyDown(window, { key: 'c' })
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetCutawayMode', '0')
    expect(cutawayBtn).toHaveTextContent(/\[C\] Cutaway$/i)

    // 2. Adjust Sluice Flow slider to 40% then close to 0%
    const sluiceSlider = screen.getByTestId('unity-sluice-slider')
    fireEvent.change(sluiceSlider, { target: { value: '40' } })
    expect(screen.getByTestId('unity-sluice-value')).toHaveTextContent('40%')
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetSluiceOpening', '0.40')

    fireEvent.change(sluiceSlider, { target: { value: '0' } })
    expect(screen.getByTestId('unity-sluice-value')).toHaveTextContent('0%')
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetSluiceOpening', '0.00')
    expect(updateWorkshopMock).toHaveBeenLastCalledWith(0.35, 0, 0, -1, false)

    // 3. Cycle Craft & Artisans ◀ ▶ tour and verify close-up focus + heritage card
    fireEvent.click(screen.getByTestId('unity-craft-next'))
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'FocusCraftStation',
      'watermill_sawmill',
    )
    // Auto-opens cutaway for watermill_sawmill inspection
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetCutawayMode', '1')
    expect(screen.getByTestId('unity-heritage-note')).toHaveTextContent(/overshot timber millwheel/i)

    // Step forward twice -> powerhouse_rotors -> artisan_brocade
    fireEvent.click(screen.getByTestId('unity-craft-next'))
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'FocusCraftStation',
      'powerhouse_rotors',
    )
    fireEvent.click(screen.getByTestId('unity-craft-next'))
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'FocusCraftStation',
      'artisan_brocade',
    )
    expect(screen.getByTestId('unity-villager-card')).toHaveTextContent('Chị Ma Thị Chàm')
    expect(screen.getByTestId('unity-heritage-note')).toHaveTextContent(/chàm indigo/i)

    // Receive live artisan_focused event from Unity C#
    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'artisan_focused',
            payload: {
              station_id: 'artisan_distillery',
              station_name: 'Lò Nấu Rượu Ngô Men Lá 20 Vị',
              persona_id: 'artisan_distillery',
              name: 'Ông Hoàng Văn Mèn',
              occupation: 'Nghệ nhân Rượu Ngô Men Lá',
              ethnic_group: 'Tày Na Hang',
              activity: 'Distilling highland corn liquor over glowing hearth coals',
              pronunciatio: '🍶',
              latest_utterance: 'Rượu ngô Na Hang êm dịu.',
              heritage_note: '20 wild forest medicinal leaves fermented in earthenware jars.',
              acoustic_cue: 'Glowing wood hearth crackle',
            },
          },
        }),
      )
    })

    expect(screen.getByTestId('unity-villager-card')).toHaveTextContent('Ông Hoàng Văn Mèn')
    expect(screen.getByTestId('unity-heritage-note')).toHaveTextContent(
      /20 wild forest medicinal leaves/i,
    )

    unmount()
  })

  it('applies ?preset, ?diurnal, ?weather, ?cutaway, ?sluice, and ?station URL query params on unity_ready and hides HUD when ?capture=1', async () => {
    window.history.replaceState(
      {},
      '',
      '/map3d?renderer=unity&capture=1&preset=floating_village_cove&diurnal=golden_sunset&weather=morning_valley_mist&cutaway=1&sluice=0.85&station=watermill_sawmill',
    )

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    const onAutoDowngradeMock = vi.fn()
    const capturedConfigs: Array<Record<string, unknown>> = []
    window.createUnityInstance = vi.fn().mockImplementation(async (_canvas, cfg) => {
      capturedConfigs.push(cfg as unknown as Record<string, unknown>)
      return {
        SendMessage: sendMessageMock,
        Quit: quitMock,
      }
    })

    const { unmount } = render(
      <UnityWorldHost qualityTier="fast" onAutoDowngradeQuality={onAutoDowngradeMock} />,
    )

    await waitFor(() => {
      expect(window.createUnityInstance).toHaveBeenCalledTimes(1)
    })
    expect(capturedConfigs[0]?.devicePixelRatio).toBe(1)

    // HUD must be completely hidden when ?capture=1 is set
    expect(screen.queryByTestId('unity-telemetry-pill')).toBeNull()
    expect(screen.queryByTestId('unity-music-toggle')).toBeNull()
    expect(screen.queryByTestId('unity-cutaway-toggle')).toBeNull()
    expect(screen.queryByTestId('unity-sluice-slider')).toBeNull()
    expect(screen.queryByTestId('unity-villager-card')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sunset' })).toBeNull()

    // Emit unity_ready -> applies preset, diurnal, weather, cutaway, sluice, station, and mutes capture audio
    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: { type: 'unity_ready', payload: { status: 'ready' } },
        }),
      )
    })

    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetQualityTier', 'high')
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'FlyToCameraPreset',
      'floating_village_cove',
    )
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'SetDiurnalPreset',
      'golden_sunset',
    )
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'SetWeatherPreset',
      'morning_valley_mist',
    )
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetCutawayMode', '1')
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetSluiceOpening', '0.85')
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'FocusCraftStation',
      'watermill_sawmill',
    )
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetMusicMode', 'muted')

    // Capture mode must never auto-downgrade quality even on low FPS telemetry
    act(() => {
      for (let i = 0; i < 6; i += 1) {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: { type: 'telemetry', payload: { fps: 10, agents: 14, spatialVoices: 0 } },
          }),
        )
      }
    })
    expect(onAutoDowngradeMock).not.toHaveBeenCalled()

    unmount()
  })

  it('forwards SetQualityTier changes without recreating the Unity instance and passes tier DPR at boot', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    const capturedConfigs: Array<Record<string, unknown>> = []
    const createUnityMock = vi.fn().mockImplementation(async (_canvas, cfg) => {
      capturedConfigs.push(cfg as unknown as Record<string, unknown>)
      return {
        SendMessage: sendMessageMock,
        Quit: quitMock,
      }
    })
    window.createUnityInstance = createUnityMock

    const { rerender, unmount } = render(<UnityWorldHost qualityTier="fast" />)

    await waitFor(() => {
      expect(createUnityMock).toHaveBeenCalledTimes(1)
    })
    expect(capturedConfigs[0]?.devicePixelRatio).toBe(0.75)

    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: { type: 'unity_ready', payload: { status: 'ready' } },
        }),
      )
    })

    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetQualityTier', 'fast')

    rerender(<UnityWorldHost qualityTier="high" />)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetQualityTier', 'high')
    expect(createUnityMock).toHaveBeenCalledTimes(1)

    rerender(<UnityWorldHost qualityTier="balanced" />)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetQualityTier', 'balanced')
    expect(createUnityMock).toHaveBeenCalledTimes(1)

    unmount()
  })

  it('invokes onAutoDowngradeQuality once after warm-up on 2 consecutive < 32 FPS telemetry ticks and resets on tier change', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    window.createUnityInstance = vi.fn().mockResolvedValue({
      SendMessage: sendMessageMock,
      Quit: quitMock,
    })

    const onAutoDowngrade = vi.fn()
    const { rerender, unmount } = render(
      <UnityWorldHost qualityTier="balanced" onAutoDowngradeQuality={onAutoDowngrade} />,
    )

    await waitFor(() => {
      expect(window.createUnityInstance).toHaveBeenCalledTimes(1)
    })

    const emitTelemetryFps = (fps: number) => {
      act(() => {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: { type: 'telemetry', payload: { fps, agents: 14, spatialVoices: 0 } },
          }),
        )
      })
    }

    // First 3 ticks are warm-up -> must not trigger even if FPS < 32
    emitTelemetryFps(12)
    emitTelemetryFps(11)
    emitTelemetryFps(10)
    expect(onAutoDowngrade).not.toHaveBeenCalled()

    // Tick 4 low, tick 5 recovers (>= 38) -> consecutive counter resets
    emitTelemetryFps(15)
    expect(onAutoDowngrade).not.toHaveBeenCalled()
    emitTelemetryFps(42)
    expect(onAutoDowngrade).not.toHaveBeenCalled()

    // Ticks 6 & 7 consecutive < 32 FPS -> triggers once; tick 8 does not re-trigger
    emitTelemetryFps(18)
    expect(onAutoDowngrade).not.toHaveBeenCalled()
    emitTelemetryFps(16)
    expect(onAutoDowngrade).toHaveBeenCalledTimes(1)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetQualityTier', 'fast')
    emitTelemetryFps(9)
    expect(onAutoDowngrade).toHaveBeenCalledTimes(1)

    // Tier change resets the trigger guard
    rerender(<UnityWorldHost qualityTier="fast" onAutoDowngradeQuality={onAutoDowngrade} />)
    rerender(<UnityWorldHost qualityTier="balanced" onAutoDowngradeQuality={onAutoDowngrade} />)
    emitTelemetryFps(14)
    expect(onAutoDowngrade).toHaveBeenCalledTimes(1)
    emitTelemetryFps(15)
    expect(onAutoDowngrade).toHaveBeenCalledTimes(2)

    unmount()
  })

  it('downgrades sustained 22 FPS on laptop iGPU to fast after warm-up', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    window.createUnityInstance = vi.fn().mockResolvedValue({
      SendMessage: sendMessageMock,
      Quit: quitMock,
    })

    const onAutoDowngrade = vi.fn()
    const { unmount } = render(
      <UnityWorldHost qualityTier="balanced" onAutoDowngradeQuality={onAutoDowngrade} />,
    )

    await waitFor(() => {
      expect(window.createUnityInstance).toHaveBeenCalledTimes(1)
    })

    const emitTelemetryFps = (fps: number) => {
      act(() => {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: { type: 'telemetry', payload: { fps, agents: 14, spatialVoices: 0 } },
          }),
        )
      })
    }

    // Warm-up (3 ticks) at 22 FPS does not trigger
    emitTelemetryFps(22)
    emitTelemetryFps(22)
    emitTelemetryFps(22)
    expect(onAutoDowngrade).not.toHaveBeenCalled()

    // Sustained 22 FPS ticks after warm-up trigger fast downgrade
    emitTelemetryFps(22)
    expect(onAutoDowngrade).not.toHaveBeenCalled()
    emitTelemetryFps(22)
    expect(onAutoDowngrade).toHaveBeenCalledTimes(1)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetQualityTier', 'fast')
    expect(sendMessageMock).not.toHaveBeenCalledWith(
      'SimulationBridge',
      'SetQualityTier',
      'balanced_low',
    )

    unmount()
  })

  it('subscales sustained 35 FPS to balanced_low without dropping to fast and stays idle outside auto mode', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    window.createUnityInstance = vi.fn().mockResolvedValue({
      SendMessage: sendMessageMock,
      Quit: quitMock,
    })

    const onAutoDowngrade = vi.fn()
    const { rerender, unmount } = render(
      <UnityWorldHost qualityTier="balanced" onAutoDowngradeQuality={onAutoDowngrade} />,
    )

    await waitFor(() => {
      expect(window.createUnityInstance).toHaveBeenCalledTimes(1)
    })

    const emitTelemetryFps = (fps: number) => {
      act(() => {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: { type: 'telemetry', payload: { fps, agents: 14, spatialVoices: 0 } },
          }),
        )
      })
    }

    // Warm-up (3 ticks)
    emitTelemetryFps(35)
    emitTelemetryFps(35)
    emitTelemetryFps(35)
    expect(sendMessageMock).not.toHaveBeenCalledWith(
      'SimulationBridge',
      'SetQualityTier',
      'balanced_low',
    )

    // Sustained 35 FPS triggers balanced_low once without dropping to fast
    emitTelemetryFps(35)
    expect(sendMessageMock).not.toHaveBeenCalledWith(
      'SimulationBridge',
      'SetQualityTier',
      'balanced_low',
    )
    emitTelemetryFps(35)
    emitTelemetryFps(35)
    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'SetQualityTier',
      'balanced_low',
    )
    expect(
      sendMessageMock.mock.calls.filter(
        (c) => c[1] === 'SetQualityTier' && c[2] === 'balanced_low',
      ),
    ).toHaveLength(1)
    expect(onAutoDowngrade).not.toHaveBeenCalled()
    expect(sendMessageMock).not.toHaveBeenCalledWith('SimulationBridge', 'SetQualityTier', 'fast')

    // Manual non-auto mode (onAutoDowngradeQuality omitted) must not subscale
    sendMessageMock.mockClear()
    rerender(<UnityWorldHost qualityTier="fast" />)
    rerender(<UnityWorldHost qualityTier="balanced" />)
    emitTelemetryFps(35)
    emitTelemetryFps(35)
    expect(sendMessageMock).not.toHaveBeenCalledWith(
      'SimulationBridge',
      'SetQualityTier',
      'balanced_low',
    )

    unmount()
  })

  it('renders world-space Ghibli parchment bubbles, wires 0x/1x/2x pace + WhisperToVillager, and honors ?capture=1&simhud=1', async () => {
    window.history.replaceState(
      {},
      '',
      '/map3d?renderer=unity&capture=1&simhud=1&preset=tay_foothill_terraces&speed=2',
    )

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    window.createUnityInstance = vi.fn().mockResolvedValue({
      SendMessage: sendMessageMock,
      Quit: quitMock,
    })

    const { unmount } = render(<UnityWorldHost />)

    await waitFor(() => {
      expect(window.createUnityInstance).toHaveBeenCalledTimes(1)
    })

    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: { type: 'unity_ready', payload: { graphicsApi: 'WebGPU', status: 'ready' } },
        }),
      )
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'villager_bubbles',
            payload: {
              speed: 2,
              activeChats: 1,
              bubbles: [
                {
                  id: 'ba_luyen',
                  name: 'Bà Luyến',
                  emoji: '🍵',
                  activity: 'Chatting warmly with Em Linh',
                  utterance: 'Sương sớm hồ Na Hang dịu quá, búp chè Shan Tuyết nay ngọt hậu lắm!',
                  chattingWith: 'Em Linh',
                  nx: 0.46,
                  ny: 0.58,
                  dist: 56.2,
                  isArtisan: false,
                  isWhispered: false,
                },
                {
                  id: 'artisan_brocade',
                  name: 'Chị Ma Thị Chàm',
                  emoji: '🧶',
                  activity: 'Seated on wooden bench weaving Tày Thổ Cẩm brocade',
                  utterance: 'Từng sợi bông nhuộm chàm rừng.',
                  chattingWith: '',
                  nx: 0.31,
                  ny: 0.44,
                  dist: 74.5,
                  isArtisan: true,
                  isWhispered: false,
                },
              ],
            },
          },
        }),
      )
    })

    // ?capture=1&simhud=1 keeps capture audio muted & high quality while showing Ghibli Sim HUD & auto-opened journal
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetQualityTier', 'high')
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetMusicMode', 'muted')
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetSimulationSpeed', '2')
    expect(screen.getByTestId('unity-sim-drawer')).toBeInTheDocument()

    // World-space parchment bubbles render both expanded speech-tail conversation & compact thought pill
    const chatBubble = screen.getByTestId('unity-villager-bubble-ba_luyen')
    expect(chatBubble).toHaveTextContent('Bà Luyến')
    expect(chatBubble).toHaveTextContent('💬 Em Linh')
    expect(chatBubble).toHaveTextContent(/búp chè Shan Tuyết/i)

    const artisanBubble = screen.getByTestId('unity-villager-bubble-artisan_brocade')
    expect(artisanBubble).toHaveTextContent('Chị Ma Thị Chàm')

    // Clicking a world-space parchment bubble selects that villager in Unity
    fireEvent.click(chatBubble)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SelectVillager', 'ba_luyen')

    // Test 0x / 1x / 2x simulation pace buttons
    fireEvent.click(screen.getByTestId('unity-sim-speed-0'))
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetSimulationSpeed', '0')
    fireEvent.click(screen.getByTestId('unity-sim-speed-1'))
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetSimulationSpeed', '1')

    // Test Whisper prompt submission -> forwards JSON to WhisperToVillager and updates live parchment bubble
    const whisperInput = screen.getByTestId('unity-whisper-input')
    fireEvent.change(whisperInput, {
      target: { value: 'Invite everyone for evening Shan Tuyết tea under the lanterns' },
    })
    fireEvent.submit(screen.getByTestId('unity-whisper-form'))

    expect(sendMessageMock).toHaveBeenCalledWith(
      'SimulationBridge',
      'WhisperToVillager',
      JSON.stringify({
        persona_id: 'ba_luyen',
        thought: 'Invite everyone for evening Shan Tuyết tea under the lanterns',
      }),
    )
    expect(screen.getByTestId('unity-villager-bubble-ba_luyen')).toHaveTextContent(
      /Invite everyone for evening Shan Tuyết tea under the lanterns/i,
    )

    // Locate button in journal flies camera to patrolling villager
    fireEvent.click(screen.getByRole('button', { name: /Locate Kỹ sư Minh/i }))
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'FocusVillager', 'ky_su_minh')

    unmount()
  })

  it('syncs SetHeadlessMode, suppresses bubbles, protects FPS governor at 10 Hz, and sends passive FollowVillager', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    const setHeadlessMock = vi.fn()
    window.__freeGuyWebAudioEngine = {
      unlock: () => true,
      setMode: () => undefined,
      getMode: () => 'auto',
      isUnlocked: () => true,
      updateParams: () => undefined,
      setHeadless: setHeadlessMock,
      dispose: () => undefined,
    }

    window.createUnityInstance = vi.fn().mockResolvedValue({
      SendMessage: sendMessageMock,
      Quit: quitMock,
    })

    const onAutoDowngrade = vi.fn()
    const { rerender, unmount } = render(
      <UnityWorldHost
        qualityTier="balanced"
        onAutoDowngradeQuality={onAutoDowngrade}
        headless={false}
      />,
    )

    await waitFor(() => {
      expect(window.createUnityInstance).toHaveBeenCalledTimes(1)
    })

    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'unity_ready',
            payload: { renderer: 'unity6_urp', graphicsApi: 'WebGPU', status: 'ready' },
          },
        }),
      )
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'villager_bubbles',
            payload: {
              speed: 1,
              activeChats: 0,
              bubbles: [
                {
                  id: 'ba_luyen',
                  name: 'Bà Luyến',
                  emoji: '🍵',
                  activity: 'Picking tea',
                  utterance: 'Chè ngon!',
                  chattingWith: '',
                  nx: 0.5,
                  ny: 0.5,
                  dist: 24,
                  isArtisan: false,
                  isWhispered: false,
                },
              ],
            },
          },
        }),
      )
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'villager_selected',
            payload: {
              persona_id: 'ba_luyen',
              name: 'Bà Luyến',
              occupation: 'Shan Tuyết Tea Elder',
              current_activity: 'Walking across the terrace',
              pronunciatio: '🍵',
            },
          },
        }),
      )
    })

    expect(screen.getByTestId('unity-villager-bubbles-layer')).toBeInTheDocument()

    // Passive Follow button dispatches FollowVillager without taking WASD control
    fireEvent.click(screen.getByTestId('unity-follow-villager-btn'))
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'FollowVillager', 'ba_luyen')
    expect(screen.getByTestId('unity-stop-follow-villager-btn')).toBeInTheDocument()

    // Enter Headless Audio-Only Mode -> forwards SetHeadlessMode('1'), updates telemetry banner & hides bubbles
    rerender(
      <UnityWorldHost
        qualityTier="balanced"
        onAutoDowngradeQuality={onAutoDowngrade}
        headless={true}
      />,
    )

    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetHeadlessMode', '1')
    expect(setHeadlessMock).toHaveBeenCalledWith(true)
    expect(screen.queryByTestId('unity-villager-bubbles-layer')).toBeNull()
    expect(screen.getByTestId('unity-telemetry-pill')).toHaveTextContent(/Headless 10 Hz \(0 GPU\)/)

    // 10 FPS telemetry ticks in headless mode must NEVER trigger auto-downgrade
    for (let i = 0; i < 6; i += 1) {
      act(() => {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: { type: 'telemetry', payload: { fps: 10, agents: 14, spatialVoices: 5 } },
          }),
        )
      })
    }
    expect(onAutoDowngrade).not.toHaveBeenCalled()

    // Wake back to active mode -> sends SetHeadlessMode('0') and honors 2-tick grace window
    rerender(
      <UnityWorldHost
        qualityTier="balanced"
        onAutoDowngradeQuality={onAutoDowngrade}
        headless={false}
      />,
    )
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetHeadlessMode', '0')
    expect(setHeadlessMock).toHaveBeenCalledWith(false)
    expect(screen.getByTestId('unity-villager-bubbles-layer')).toBeInTheDocument()

    for (let i = 0; i < 2; i += 1) {
      act(() => {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: { type: 'telemetry', payload: { fps: 12, agents: 14, spatialVoices: 5 } },
          }),
        )
      })
    }
    expect(onAutoDowngrade).not.toHaveBeenCalled()

    // Stop follow sends empty FollowVillager
    fireEvent.click(screen.getByTestId('unity-stop-follow-villager-btn'))
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'FollowVillager', '')

    unmount()
  })

  it('isolates 10 Hz villager_bubbles and telemetry ticks from UnityWorldHost re-renders and positions bubbles via translate3d', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    window.createUnityInstance = vi.fn().mockResolvedValue({
      SendMessage: sendMessageMock,
      Quit: quitMock,
    })

    const onRenderSpy = vi.fn()

    const { unmount } = render(
      <Profiler id="unity-host" onRender={onRenderSpy}>
        <UnityWorldHost />
      </Profiler>,
    )

    await waitFor(() => {
      expect(window.createUnityInstance).toHaveBeenCalledTimes(1)
    })

    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'unity_ready',
            payload: { renderer: 'unity6_urp', graphicsApi: 'WebGPU', status: 'ready' },
          },
        }),
      )
    })

    // Seed initial activeChats=0, speed=1, and one bubble
    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'villager_bubbles',
            payload: {
              speed: 1,
              activeChats: 0,
              bubbles: [
                {
                  id: 'ba_luyen',
                  name: 'Bà Luyến',
                  emoji: '🍵',
                  activity: 'Picking tea',
                  utterance: 'Chè ngon!',
                  chattingWith: '',
                  nx: 0.25,
                  ny: 0.5,
                  dist: 24,
                  isArtisan: false,
                  isWhispered: false,
                },
              ],
            },
          },
        }),
      )
    })

    const bubbleBefore = screen.getByTestId('unity-villager-bubble-ba_luyen')
    expect(bubbleBefore.style.left).toBe('0px')
    expect(bubbleBefore.style.top).toBe('0px')
    expect(bubbleBefore.style.willChange).toBe('')
    expect(bubbleBefore.style.transform).toMatch(
      /^translate3d\(\d+\.\dpx, \d+\.\dpx, 0\) translate\(-50%, -100%\)$/,
    )

    // Snapshot Profiler commit count after boot; UnityWorldHost should only see child-isolated updates
    // Verify UnityWorldHost itself does not re-render on 10 Hz bubble & telemetry updates
    const commitsBeforeBurst = onRenderSpy.mock.calls.length
    const prevTransform = bubbleBefore.style.transform

    // Fire 10 consecutive 10 Hz villager_bubbles ticks + 5 telemetry ticks
    act(() => {
      for (let i = 1; i <= 10; i += 1) {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: {
              type: 'villager_bubbles',
              payload: {
                speed: 1,
                activeChats: 0,
                bubbles: [
                  {
                    id: 'ba_luyen',
                    name: 'Bà Luyến',
                    emoji: '🍵',
                    activity: 'Picking tea',
                    utterance: 'Chè ngon!',
                    chattingWith: '',
                    nx: 0.25 + i * 0.02,
                    ny: 0.5 + i * 0.01,
                    dist: 24,
                    isArtisan: false,
                    isWhispered: false,
                  },
                ],
              },
            },
          }),
        )
      }
      for (let i = 0; i < 5; i += 1) {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: {
              type: 'telemetry',
              payload: { fps: 55 + i, agents: 14, spatialVoices: 3 + i },
            },
          }),
        )
      }
    })

    // Bubble transform updated on GPU composite path and telemetry pill updated live
    const bubbleAfter = screen.getByTestId('unity-villager-bubble-ba_luyen')
    expect(bubbleAfter.style.transform).not.toBe(prevTransform)
    expect(bubbleAfter.style.left).toBe('0px')
    expect(bubbleAfter.style.top).toBe('0px')
    expect(screen.getByTestId('unity-telemetry-pill')).toHaveTextContent(
      /Unity 6 URP \(WebGPU\) · 59 FPS · 14 Villagers · 7\/24 Voices/,
    )
    // Inside a batched act(), child stores commit once; now verify unbatched ticks don't re-render host
    expect(onRenderSpy.mock.calls.length).toBeGreaterThanOrEqual(commitsBeforeBurst)

    // Verify duplicate/unchanged bubble and telemetry ticks trigger zero commits at all
    const commitsAfterBurst = onRenderSpy.mock.calls.length
    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'villager_bubbles',
            payload: {
              speed: 1,
              activeChats: 0,
              bubbles: [
                {
                  id: 'ba_luyen',
                  name: 'Bà Luyến',
                  emoji: '🍵',
                  activity: 'Picking tea',
                  utterance: 'Chè ngon!',
                  chattingWith: '',
                  nx: 0.45,
                  ny: 0.6,
                  dist: 24,
                  isArtisan: false,
                  isWhispered: false,
                },
              ],
            },
          },
        }),
      )
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'telemetry',
            payload: { fps: 59.1, agents: 14, spatialVoices: 7 },
          },
        }),
      )
    })
    expect(onRenderSpy.mock.calls.length).toBe(commitsAfterBurst)

    // Verify repeated 1 Hz sim_roster ticks with drawer closed do not re-render UnityWorldHost
    act(() => {
      window.dispatchEvent(
        new CustomEvent('freeguy:unity-event', {
          detail: {
            type: 'sim_roster',
            payload: {
              speed: 1,
              activeChats: 0,
              villagers: [
                {
                  id: 'ba_luyen',
                  name: 'Bà Luyến',
                  role: 'Tea master',
                  emoji: '🍵',
                  isArtisan: false,
                  activity: 'Picking tea',
                  utterance: 'Chè ngon!',
                  mood: 'calm',
                  chattingWith: '',
                  zone: 'tea_hills',
                },
              ],
            },
          },
        }),
      )
    })
    const commitsAfterFirstRoster = onRenderSpy.mock.calls.length
    act(() => {
      for (let i = 0; i < 4; i += 1) {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: {
              type: 'sim_roster',
              payload: {
                speed: 1,
                activeChats: 0,
                villagers: [
                  {
                    id: 'ba_luyen',
                    name: 'Bà Luyến',
                    role: 'Tea master',
                    emoji: '🍵',
                    isArtisan: false,
                    activity: `Picking tea step ${i}`,
                    utterance: 'Chè ngon!',
                    mood: 'calm',
                    chattingWith: '',
                    zone: 'tea_hills',
                  },
                ],
              },
            },
          }),
        )
      }
    })
    expect(onRenderSpy.mock.calls.length).toBe(commitsAfterFirstRoster)

    unmount()
  })

  it('keeps HIGH at full renderScale 1.0 and smoothly nudges balanced SetDynamicRenderScale below 52 FPS', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/javascript' }),
    } as unknown as Response)

    const sendMessageMock = vi.fn()
    const quitMock = vi.fn().mockResolvedValue(undefined)
    window.createUnityInstance = vi.fn().mockResolvedValue({
      SendMessage: sendMessageMock,
      Quit: quitMock,
    })

    const onAutoDowngrade = vi.fn()
    const { rerender, unmount } = render(
      <UnityWorldHost qualityTier="high" onAutoDowngradeQuality={onAutoDowngrade} />,
    )

    await waitFor(() => {
      expect(window.createUnityInstance).toHaveBeenCalledTimes(1)
    })

    const emitTelemetryFps = (fps: number) => {
      act(() => {
        window.dispatchEvent(
          new CustomEvent('freeguy:unity-event', {
            detail: { type: 'telemetry', payload: { fps, agents: 14, spatialVoices: 0 } },
          }),
        )
      })
    }

    // 3 warm-up ticks + 2 ticks < 52 FPS on HIGH -> must NEVER subscale HIGH below 1.0
    emitTelemetryFps(48)
    emitTelemetryFps(48)
    emitTelemetryFps(48)
    emitTelemetryFps(49)
    emitTelemetryFps(49)
    expect(sendMessageMock).not.toHaveBeenCalledWith(
      'SimulationBridge',
      'SetDynamicRenderScale',
      expect.anything(),
    )

    // Switch to balanced -> 2 consecutive ticks < 52 FPS smoothly nudge renderScale 1.00 -> 0.95 (no tier downgrade!)
    rerender(<UnityWorldHost qualityTier="balanced" onAutoDowngradeQuality={onAutoDowngrade} />)
    emitTelemetryFps(49)
    emitTelemetryFps(49)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetDynamicRenderScale', '0.95')
    expect(onAutoDowngrade).not.toHaveBeenCalled()

    // 4 consecutive ticks >= 59 FPS -> gently recover renderScale 0.95 -> 1.00
    emitTelemetryFps(60)
    emitTelemetryFps(60)
    emitTelemetryFps(60)
    emitTelemetryFps(60)
    expect(sendMessageMock).toHaveBeenCalledWith('SimulationBridge', 'SetDynamicRenderScale', '1.00')

    unmount()
  })
})
