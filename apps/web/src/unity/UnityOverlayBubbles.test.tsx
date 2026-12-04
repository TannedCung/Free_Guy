import { useEffect } from 'react'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import type { UnityVillagerBubble } from '../world_shared/contracts'
import { UnityOverlayBubbles } from './UnityOverlayBubbles'
import {
  createUnityLiveStore,
  deoverlapViewportBubbles,
  formatUnityTelemetryText,
  type UnityLiveStore,
} from './unityLiveStore'

function makeBubble(overrides: Partial<UnityVillagerBubble> = {}): UnityVillagerBubble {
  return {
    id: 'ba_luyen',
    name: 'Bà Luyến',
    emoji: '🍵',
    activity: 'Picking tea',
    utterance: 'Chè ngon!',
    chattingWith: '',
    nx: 0.5,
    ny: 0.5,
    dist: 20,
    isArtisan: false,
    isWhispered: false,
    ...overrides,
  }
}

function MockHost({
  store,
  onHostCommit,
  onSelectBubble,
}: {
  store: UnityLiveStore
  onHostCommit: () => void
  onSelectBubble: (bubble: UnityVillagerBubble) => void
}) {
  useEffect(() => {
    onHostCommit()
  })
  return (
    <UnityOverlayBubbles
      store={store}
      visible={true}
      selectedVillagerId={null}
      onSelectBubble={onSelectBubble}
    />
  )
}

describe('UnityOverlayBubbles & UnityLiveStore', () => {
  it('returns shared empty array for 0 bubbles and uses fast path for 1 bubble', () => {
    const empty1 = deoverlapViewportBubbles([], null)
    const empty2 = deoverlapViewportBubbles([], 'ba_luyen')
    expect(empty1).toHaveLength(0)
    expect(empty1).toBe(empty2)

    const single = deoverlapViewportBubbles([makeBubble({ id: 'ba_luyen', ny: 0.42 })], 'ba_luyen')
    expect(single).toHaveLength(1)
    expect(single[0].renderNy).toBe(0.42)
    expect(single[0].expanded).toBe(true)
  })

  it('deoverlaps colliding bubbles by priority without mutating inputs', () => {
    const b1 = makeBubble({ id: 'near', nx: 0.5, ny: 0.5, dist: 10 })
    const b2 = makeBubble({ id: 'far', nx: 0.51, ny: 0.5, dist: 30 })
    const out = deoverlapViewportBubbles([b2, b1], null)
    expect(out[0].id).toBe('near')
    expect(out[0].renderNy).toBe(0.5)
    expect(out[1].id).toBe('far')
    expect(out[1].renderNy).toBeCloseTo(0.46, 5)
    expect(b2.ny).toBe(0.5)
  })

  it('deduplicates unchanged 10 Hz bubbles and rounded telemetry ticks in createUnityLiveStore', () => {
    const store = createUnityLiveStore({ fps: 60, agents: 14, spatialVoices: 0 })
    const onBubbles = vi.fn()
    const onTelemetry = vi.fn()
    store.subscribeBubbles(onBubbles)
    store.subscribeTelemetry(onTelemetry)

    // Empty -> empty should not notify
    store.setBubbles([])
    expect(onBubbles).toHaveBeenCalledTimes(0)

    store.setBubbles([makeBubble({ nx: 0.4, ny: 0.5 })])
    expect(onBubbles).toHaveBeenCalledTimes(1)

    // Sub-epsilon movement should not notify
    store.setBubbles([makeBubble({ nx: 0.40001, ny: 0.50001 })])
    expect(onBubbles).toHaveBeenCalledTimes(1)

    // Real movement notifies
    store.setBubbles([makeBubble({ nx: 0.45, ny: 0.52 })])
    expect(onBubbles).toHaveBeenCalledTimes(2)

    // Telemetry with same rounded FPS / agents / voices should not notify
    store.setTelemetry({ fps: 60.2, agents: 14, spatialVoices: 0 })
    expect(onTelemetry).toHaveBeenCalledTimes(0)

    store.setTelemetry({ fps: 58.6, agents: 14, spatialVoices: 2 })
    expect(onTelemetry).toHaveBeenCalledTimes(1)
  })

  it('updates bubble positions via GPU translate3d without re-rendering the host parent', () => {
    const onHostCommit = vi.fn()
    const onSelectBubble = vi.fn()
    const store = createUnityLiveStore({ fps: 60, agents: 14, spatialVoices: 0 })

    render(<MockHost store={store} onHostCommit={onHostCommit} onSelectBubble={onSelectBubble} />)
    expect(onHostCommit).toHaveBeenCalledTimes(1)

    act(() => {
      for (let i = 0; i < 10; i += 1) {
        store.setBubbles([
          makeBubble({
            id: 'ba_luyen',
            nx: 0.2 + i * 0.05,
            ny: 0.4 + i * 0.02,
          }),
        ])
      }
    })

    // Host parent never re-rendered across 10 bubble updates
    expect(onHostCommit).toHaveBeenCalledTimes(1)

    const pill = screen.getByTestId('unity-villager-bubble-ba_luyen')
    expect(pill.style.left).toBe('0px')
    expect(pill.style.top).toBe('0px')
    expect(pill.style.willChange).toBe('')
    expect(pill.className).not.toContain('transition-transform')
    expect(pill.style.transform).toContain('translate3d(')
    expect(pill.style.transform).toContain('translate(-50%, -100%)')

    fireEvent.click(pill)
    expect(onSelectBubble).toHaveBeenCalledTimes(1)
  })

  it('caps visible floating DOM bubbles to 8 highest-priority villagers to minimize compositor layers', () => {
    const onHostCommit = vi.fn()
    const onSelectBubble = vi.fn()
    const store = createUnityLiveStore({ fps: 60, agents: 14, spatialVoices: 0 })

    render(<MockHost store={store} onHostCommit={onHostCommit} onSelectBubble={onSelectBubble} />)

    act(() => {
      const fourteenBubbles: UnityVillagerBubble[] = Array.from({ length: 14 }, (_, idx) =>
        makeBubble({
          id: `villager_${idx}`,
          name: `Villager ${idx}`,
          nx: 0.12 + (idx % 7) * 0.12,
          ny: 0.25 + Math.floor(idx / 7) * 0.35,
          dist: 10 + idx * 5,
          isWhispered: idx === 13,
        }),
      )
      store.setBubbles(fourteenBubbles)
    })

    const renderedPills = screen.getAllByTestId(/^unity-villager-bubble-/)
    expect(renderedPills).toHaveLength(8)
    // Whispered villager gets top priority even though dist is farthest
    expect(screen.getByTestId('unity-villager-bubble-villager_13')).toBeTruthy()
    // Closest villagers fill the remaining 7 slots
    expect(screen.getByTestId('unity-villager-bubble-villager_0')).toBeTruthy()
    expect(screen.queryByTestId('unity-villager-bubble-villager_12')).toBeNull()
  })

  it('formats active and headless telemetry strings consistently', () => {
    expect(
      formatUnityTelemetryText('Unity 6 URP', 'WebGPU', false, {
        fps: 61.4,
        agents: 14,
        spatialVoices: 5,
      }),
    ).toBe('Unity 6 URP (WebGPU) · 61 FPS · 14 Villagers · 5/24 Voices')

    expect(
      formatUnityTelemetryText('Unity 6 URP', 'WebGPU', true, {
        fps: 10,
        agents: 14,
        spatialVoices: 5,
      }),
    ).toBe('Unity 6 URP (WebGPU) · Headless 10 Hz (0 GPU) · 14 Villagers · 5/24 Voices')
  })
})
