import { describe, expect, it, vi } from 'vitest'
import { createAudioAssetBank } from './audioAssetBank'

function createMockAudioContext() {
  const createdSources: Array<{
    buffer: AudioBuffer | null
    loop: boolean
    started: boolean
    stopped: boolean
    playbackRate: { value: number; setValueAtTime: ReturnType<typeof vi.fn>; setTargetAtTime: ReturnType<typeof vi.fn> }
    connect: ReturnType<typeof vi.fn>
    disconnect: ReturnType<typeof vi.fn>
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    onended: (() => void) | null
  }> = []

  const makeParam = (initial = 1) => ({
    value: initial,
    setValueAtTime: vi.fn(function (this: { value: number }, v: number) {
      this.value = v
    }),
    setTargetAtTime: vi.fn(function (this: { value: number }, v: number) {
      this.value = v
    }),
    linearRampToValueAtTime: vi.fn(function (this: { value: number }, v: number) {
      this.value = v
    }),
    exponentialRampToValueAtTime: vi.fn(function (this: { value: number }, v: number) {
      this.value = v
    }),
  })

  const makeGain = () => ({
    gain: makeParam(1),
    connect: vi.fn(),
    disconnect: vi.fn(),
  })

  const makeBuffer = (durationSec: number, channels = 1): AudioBuffer =>
    ({
      duration: durationSec,
      numberOfChannels: channels,
      sampleRate: 48000,
      length: Math.round(durationSec * 48000),
    }) as unknown as AudioBuffer

  const ctx = {
    currentTime: 2.5,
    createGain: vi.fn(makeGain),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null as AudioBuffer | null,
        loop: false,
        started: false,
        stopped: false,
        playbackRate: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(function (this: { started: boolean }) {
          this.started = true
        }),
        stop: vi.fn(function (this: { stopped: boolean }) {
          this.stopped = true
        }),
        onended: null as (() => void) | null,
      }
      createdSources.push(src)
      return src
    }),
    decodeAudioData: vi.fn(),
  }

  return {
    ctx: ctx as unknown as AudioContext,
    createdSources,
    makeGain,
    makeBuffer,
  }
}

describe('audioAssetBank (.ogg buffer cache, managed loops & one-shots)', () => {
  it('binds gapless .ogg loop, mutes procedural fallbackGainNode, and updates Doppler playbackRate', () => {
    const { ctx, createdSources, makeGain, makeBuffer } = createMockAudioContext()
    const riverBuf = makeBuffer(8.0, 1)
    const bank = createAudioAssetBank(ctx, {
      initialBuffers: { river_riffle_loop: riverBuf },
      disableNetworkFetch: true,
    })

    expect(bank.getStats()).toEqual({
      loadedCount: 1,
      totalCount: 1,
      ready: true,
      failedCount: 0,
    })

    const destination = makeGain() as unknown as AudioNode
    const fallbackGain = makeGain() as unknown as GainNode

    const handle = bank.bindManagedLoop({
      assetId: 'river_riffle_loop',
      destination,
      fallbackGainNode: fallbackGain,
      playbackRate: 1.03,
      offsetRatio: 0.37,
      trimGain: 0.9,
    })

    expect(handle.isAssetActive()).toBe(true)
    expect(createdSources.length).toBe(1)
    expect(createdSources[0].loop).toBe(true)
    expect(createdSources[0].started).toBe(true)
    // Fallback procedural synth gain smoothly damped toward 0 once .ogg buffer plays
    expect(fallbackGain.gain.setTargetAtTime).toHaveBeenCalledWith(0.0, 2.5, 0.14)

    handle.setPlaybackRate(1.11, 3.0)
    expect(createdSources[0].playbackRate.setTargetAtTime).toHaveBeenCalledWith(1.11, 3.0, 0.045)

    handle.dispose()
    expect(createdSources[0].stopped).toBe(true)
    expect(handle.isAssetActive()).toBe(false)
  })

  it('plays pitch-varied one-shot .ogg buffers and returns scaled natural duration', () => {
    const { ctx, createdSources, makeGain, makeBuffer } = createMockAudioContext()
    const birdBuf = makeBuffer(2.4, 1)
    const bank = createAudioAssetBank(ctx, {
      initialBuffers: { bird_hoami_01: birdBuf },
      disableNetworkFetch: true,
    })

    const slotInput = makeGain() as unknown as AudioNode
    const missing = bank.playOneShot({
      assetId: 'non_existent_clip',
      destination: slotInput,
      startTime: 2.5,
    })
    expect(missing).toBeNull()

    const dur = bank.playOneShot({
      assetId: 'bird_hoami_01',
      destination: slotInput,
      startTime: 2.6,
      gain: 0.85,
      playbackRate: 1.2,
    })
    expect(dur).toBeCloseTo(2.0, 3)
    expect(createdSources.length).toBe(1)
    expect(createdSources[0].loop).toBe(false)
    expect(createdSources[0].started).toBe(true)

    bank.dispose()
  })
})
