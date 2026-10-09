/**
 * Na Hang Hydroelectric Dam & Tày Valley — Phase 6 Shared `.ogg` Audio Asset Bank
 *
 * Fetches `/assets/na_hang_audio/manifest.json`, decodes gapless 48 kHz OGG Vorbis assets
 * (`1ch` dry mono for 3D HRTF spatial emitters, `2ch` stereo for non-spatial BGM suites),
 * and provides zero-GC `O(1)` buffer lookups, hot-swapping continuous loop handles,
 * and pitch/gain-varied one-shot playback.
 */
import type {
  AudioAssetBankApi,
  AudioManifestAssetEntry,
  ManagedAssetLoopHandle,
} from './audioContracts'

export interface CreateAudioAssetBankOptions {
  manifestUrl?: string
  /** Optional pre-decoded buffers for deterministic unit/integration tests */
  initialBuffers?: Record<string, AudioBuffer>
  /** Disable network fetch (e.g. unit test environment without HTTP server) */
  disableNetworkFetch?: boolean
  onProgress?: (loaded: number, total: number) => void
}

interface ManifestJsonShape {
  version: number
  format: string
  totalAssets: number
  assets: AudioManifestAssetEntry[]
}

const DEFAULT_MANIFEST_URL = '/assets/na_hang_audio/manifest.json'
const DECODE_CONCURRENCY = 6

export function createAudioAssetBank(
  ctx: AudioContext,
  options?: CreateAudioAssetBankOptions,
): AudioAssetBankApi {
  const manifestUrl = options?.manifestUrl ?? DEFAULT_MANIFEST_URL
  const buffers = new Map<string, AudioBuffer>()
  const listeners = new Map<string, Array<(buffer: AudioBuffer) => void>>()
  const activeHandles = new Set<ManagedAssetLoopHandle>()

  let disposed = false
  let preloadPromise: Promise<void> | null = null
  let totalCount = 0
  let loadedCount = 0
  let failedCount = 0

  if (options?.initialBuffers) {
    const entries = Object.entries(options.initialBuffers)
    totalCount = entries.length
    for (let i = 0; i < entries.length; i++) {
      const [id, buf] = entries[i]
      buffers.set(id, buf)
      loadedCount++
    }
  }

  const notifyAssetReady = (id: string, buf: AudioBuffer): void => {
    const cbs = listeners.get(id)
    if (!cbs) return
    listeners.delete(id)
    for (let i = 0; i < cbs.length; i++) {
      try {
        cbs[i](buf)
      } catch {
        // Guard listener errors
      }
    }
  }

  const decodeSingleAsset = async (entry: AudioManifestAssetEntry): Promise<void> => {
    if (disposed || buffers.has(entry.id)) return
    try {
      const resp = await fetch(entry.url)
      if (!resp.ok) {
        failedCount++
        return
      }
      const arr = await resp.arrayBuffer()
      if (disposed || arr.byteLength < 64) {
        failedCount++
        return
      }
      const decoded = await ctx.decodeAudioData(arr)
      if (disposed) return
      buffers.set(entry.id, decoded)
      loadedCount++
      options?.onProgress?.(loadedCount, totalCount)
      notifyAssetReady(entry.id, decoded)
    } catch {
      failedCount++
    }
  }

  const preloadAll = (): Promise<void> => {
    if (disposed) return Promise.resolve()
    if (preloadPromise) return preloadPromise
    if (options?.disableNetworkFetch || typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') {
      preloadPromise = Promise.resolve()
      return preloadPromise
    }

    preloadPromise = (async () => {
      try {
        const res = await fetch(manifestUrl)
        if (!res.ok) return
        const manifest = (await res.json()) as ManifestJsonShape
        if (disposed || !Array.isArray(manifest.assets)) return
        // Prioritize stereo BGM suites & core continuous loops FIRST so BGM .ogg is ready at t=0
        const priorityRank = (a: AudioManifestAssetEntry): number =>
          a.kind === 'bgm_track' ? 0 : a.kind === 'sfx_loop' ? 1 : 2
        const items = [...manifest.assets].sort((a, b) => priorityRank(a) - priorityRank(b))
        totalCount = Math.max(totalCount, items.length)

        let cursor = 0
        const worker = async (): Promise<void> => {
          while (!disposed && cursor < items.length) {
            const idx = cursor++
            await decodeSingleAsset(items[idx])
          }
        }
        const workers: Array<Promise<void>> = []
        const workerCount = Math.min(DECODE_CONCURRENCY, items.length)
        for (let w = 0; w < workerCount; w++) {
          workers.push(worker())
        }
        await Promise.all(workers)
      } catch {
        // Silently allow procedural fallback in headless/offline unit tests
      }
    })()

    return preloadPromise
  }

  const getBuffer = (id: string): AudioBuffer | null => buffers.get(id) ?? null

  const pickBuffer = (ids: ReadonlyArray<string>, seedIndex: number): AudioBuffer | null => {
    const n = ids.length
    if (n === 0) return null
    const start = ((seedIndex % n) + n) % n
    for (let k = 0; k < n; k++) {
      const candidate = buffers.get(ids[(start + k) % n])
      if (candidate) return candidate
    }
    return null
  }

  const onAssetReady = (id: string, cb: (buffer: AudioBuffer) => void): void => {
    if (disposed) return
    const existing = buffers.get(id)
    if (existing) {
      cb(existing)
      return
    }
    let list = listeners.get(id)
    if (!list) {
      list = []
      listeners.set(id, list)
    }
    list.push(cb)
  }

  const bindManagedLoop: AudioAssetBankApi['bindManagedLoop'] = (loopOpts) => {
    let source: AudioBufferSourceNode | null = null
    let assetGain: GainNode | null = null
    let currentRate = loopOpts.playbackRate ?? 1.0
    let currentTrim = loopOpts.trimGain ?? 1.0
    let handleDisposed = false
    let active = false

    const startWithBuffer = (buf: AudioBuffer): void => {
      if (handleDisposed || disposed || active) return
      active = true
      const now = ctx.currentTime

      assetGain = ctx.createGain()
      assetGain.gain.setValueAtTime(0.0001, now)
      assetGain.gain.setTargetAtTime(Math.max(0.0001, currentTrim), now, 0.14)
      assetGain.connect(loopOpts.destination)

      source = ctx.createBufferSource()
      source.buffer = buf
      source.loop = true
      source.playbackRate.setValueAtTime(Math.max(0.25, Math.min(4.0, currentRate)), now)
      source.connect(assetGain)

      const offsetRatio = ((loopOpts.offsetRatio ?? 0) % 1 + 1) % 1
      const offsetSec = buf.duration > 0.05 ? offsetRatio * (buf.duration - 0.02) : 0
      source.start(now, offsetSec)

      // Smoothly crossfade out procedural fallback synthesis once real .ogg loop is running
      if (loopOpts.fallbackGainNode) {
        loopOpts.fallbackGainNode.gain.setTargetAtTime(0.0, now, 0.14)
      }
    }

    onAssetReady(loopOpts.assetId, startWithBuffer)

    const handle: ManagedAssetLoopHandle = {
      setPlaybackRate(rate: number, audioTime: number, timeConstant = 0.045): void {
        currentRate = Math.max(0.25, Math.min(4.0, rate))
        if (source) {
          source.playbackRate.setTargetAtTime(currentRate, audioTime, timeConstant)
        }
      },
      setTrimGain(gain: number, audioTime: number, timeConstant = 0.05): void {
        currentTrim = Math.max(0, gain)
        if (assetGain) {
          assetGain.gain.setTargetAtTime(currentTrim, audioTime, timeConstant)
        }
      },
      isAssetActive(): boolean {
        return active
      },
      dispose(): void {
        if (handleDisposed) return
        handleDisposed = true
        activeHandles.delete(handle)
        try {
          source?.stop()
        } catch {
          // Ignore already stopped
        }
        try {
          source?.disconnect()
          assetGain?.disconnect()
        } catch {
          // Ignore already disconnected
        }
        source = null
        assetGain = null
        active = false
      },
    }

    activeHandles.add(handle)
    return handle
  }

  const playOneShot: AudioAssetBankApi['playOneShot'] = (shotOpts) => {
    if (disposed) return null
    const buf = buffers.get(shotOpts.assetId)
    if (!buf || buf.duration <= 0.02) return null

    const rate = Math.max(0.35, Math.min(2.8, shotOpts.playbackRate ?? 1.0))
    const naturalDur = buf.duration / rate
    const playDur =
      shotOpts.maxDurationSec !== undefined
        ? Math.min(naturalDur, Math.max(0.05, shotOpts.maxDurationSec))
        : naturalDur
    const t0 = Math.max(ctx.currentTime, shotOpts.startTime)
    const peakGain = Math.max(0.0001, shotOpts.gain ?? 1.0)

    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, t0)
    env.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.008, playDur * 0.15))
    const fadeStart = Math.max(t0 + 0.01, t0 + playDur - Math.min(0.045, playDur * 0.22))
    env.gain.setValueAtTime(peakGain, fadeStart)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + playDur)
    env.connect(shotOpts.destination)

    const src = ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.setValueAtTime(rate, t0)
    src.connect(env)
    src.start(t0, 0, Math.min(buf.duration, playDur * rate + 0.02))
    src.onended = () => {
      try {
        src.disconnect()
        env.disconnect()
      } catch {
        // Ignore already disconnected
      }
    }

    return playDur
  }

  const getStats = () => ({
    loadedCount,
    totalCount,
    ready: totalCount > 0 && loadedCount + failedCount >= totalCount && loadedCount > 0,
    failedCount,
  })

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    for (const h of Array.from(activeHandles)) {
      h.dispose()
    }
    activeHandles.clear()
    listeners.clear()
    buffers.clear()
  }

  return {
    preloadAll,
    getBuffer,
    pickBuffer,
    onAssetReady,
    bindManagedLoop,
    playOneShot,
    getStats,
    dispose,
  }
}
