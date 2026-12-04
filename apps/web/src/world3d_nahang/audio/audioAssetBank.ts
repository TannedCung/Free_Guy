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
import { resolveAssetUrl } from '../../config/env'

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

const DEFAULT_MANIFEST_URL = resolveAssetUrl('/assets/na_hang_audio/manifest.json')
const DECODE_CONCURRENCY = 3
let _cachedSupportsOggStream: boolean | null = null

export function canPlayOggVorbisInBrowser(): boolean {
  if (_cachedSupportsOggStream !== null) return _cachedSupportsOggStream
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    _cachedSupportsOggStream = false
    return false
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : ''
  if (/jsdom/i.test(ua)) {
    _cachedSupportsOggStream = false
    return false
  }
  try {
    const probe = new Audio()
    if (typeof probe.canPlayType === 'function') {
      const vorbisSupport = probe.canPlayType('audio/ogg; codecs="vorbis"')
      const oggSupport = probe.canPlayType('audio/ogg')
      _cachedSupportsOggStream = Boolean(vorbisSupport || oggSupport)
      return _cachedSupportsOggStream
    }
  } catch {
    _cachedSupportsOggStream = false
    return false
  }
  _cachedSupportsOggStream = true
  return true
}

function supportsStreamingMediaElementBgm(): boolean {
  return canPlayOggVorbisInBrowser()
}

// Module-level HTTP byte cache so StrictMode remounts & pre-gesture warm-fetches never re-download .ogg bytes
let _cachedManifestPromise: Promise<ManifestJsonShape | null> | null = null
let _cachedManifestUrl = ''
const _rawOggBytesCache = new Map<string, Promise<ArrayBuffer | null>>()

function fetchManifestCached(manifestUrl: string): Promise<ManifestJsonShape | null> {
  if (_cachedManifestPromise && _cachedManifestUrl === manifestUrl) {
    return _cachedManifestPromise
  }
  _cachedManifestUrl = manifestUrl
  _cachedManifestPromise = (async () => {
    try {
      const res = await fetch(manifestUrl)
      if (!res.ok) return null
      return (await res.json()) as ManifestJsonShape
    } catch {
      return null
    }
  })()
  return _cachedManifestPromise
}

function fetchRawBytesCached(url: string): Promise<ArrayBuffer | null> {
  const existing = _rawOggBytesCache.get(url)
  if (existing) return existing
  const job = (async () => {
    try {
      const resp = await fetch(url)
      if (!resp.ok) {
        _rawOggBytesCache.delete(url)
        return null
      }
      const arr = await resp.arrayBuffer()
      if (arr.byteLength < 64) {
        _rawOggBytesCache.delete(url)
        return null
      }
      return arr
    } catch {
      _rawOggBytesCache.delete(url)
      return null
    }
  })()
  _rawOggBytesCache.set(url, job)
  return job
}

/**
 * Warm-fetches manifest.json + short 3D SFX .ogg bytes over HTTP WITHOUT creating an AudioContext
 * (long-form 4-minute BGM tracks stream natively via HTMLAudioElement with zero PCM buffer decode!).
 */
export function warmPrefetchAudioAssetBytes(manifestUrl = DEFAULT_MANIFEST_URL): void {
  if (typeof fetch !== 'function') return
  void (async () => {
    const manifest = await fetchManifestCached(manifestUrl)
    if (!manifest || !Array.isArray(manifest.assets)) return
    const eager = manifest.assets
      .filter((a) => a.kind !== 'bgm_track')
      .sort((a, b) => (a.kind === 'sfx_loop' ? 0 : 1) - (b.kind === 'sfx_loop' ? 0 : 1))
    let cursor = 0
    const worker = async (): Promise<void> => {
      while (cursor < eager.length) {
        const item = eager[cursor++]
        await fetchRawBytesCached(item.url)
      }
    }
    const workers: Array<Promise<void>> = []
    for (let w = 0; w < Math.min(4, eager.length); w++) {
      workers.push(worker())
    }
    await Promise.all(workers)
  })()
}

export function createAudioAssetBank(
  ctx: AudioContext,
  options?: CreateAudioAssetBankOptions,
): AudioAssetBankApi {
  const manifestUrl = options?.manifestUrl ?? DEFAULT_MANIFEST_URL
  const buffers = new Map<string, AudioBuffer>()
  const manifestEntries = new Map<string, AudioManifestAssetEntry>()
  const inFlightDecodes = new Map<string, Promise<void>>()
  const bgmLruOrder: string[] = []
  const listeners = new Map<string, Array<(buffer: AudioBuffer) => void>>()
  const activeHandles = new Set<ManagedAssetLoopHandle>()

  const MAX_RESIDENT_BGM_BUFFERS = 4

  let disposed = false
  let preloadPromise: Promise<void> | null = null
  let initialPreloadDone = Boolean(options?.initialBuffers)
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

  const touchBgmLru = (id: string): void => {
    const existingIdx = bgmLruOrder.indexOf(id)
    if (existingIdx >= 0) {
      bgmLruOrder.splice(existingIdx, 1)
    }
    bgmLruOrder.push(id)
    while (bgmLruOrder.length > MAX_RESIDENT_BGM_BUFFERS) {
      const evictedId = bgmLruOrder.shift()
      if (evictedId && evictedId !== id) {
        buffers.delete(evictedId)
      }
    }
  }

  const decodeSingleAsset = (entry: AudioManifestAssetEntry): Promise<void> => {
    if (disposed || buffers.has(entry.id)) return Promise.resolve()
    const inFlight = inFlightDecodes.get(entry.id)
    if (inFlight) return inFlight

    const job = (async () => {
      try {
        const rawArr = await fetchRawBytesCached(resolveAssetUrl(entry.url))
        if (disposed || !rawArr || rawArr.byteLength < 64) {
          failedCount++
          return
        }
        // Pass a copy `.slice(0)` because browser decodeAudioData detaches the input ArrayBuffer!
        const decoded = await ctx.decodeAudioData(rawArr.slice(0))
        if (disposed) return
        const isFirstLoad = !buffers.has(entry.id)
        buffers.set(entry.id, decoded)
        if (entry.kind === 'bgm_track') {
          touchBgmLru(entry.id)
        }
        if (isFirstLoad) {
          loadedCount++
          options?.onProgress?.(loadedCount, totalCount)
        }
        notifyAssetReady(entry.id, decoded)
      } catch {
        failedCount++
      } finally {
        inFlightDecodes.delete(entry.id)
      }
    })()

    inFlightDecodes.set(entry.id, job)
    return job
  }

  const triggerLazyDecodeIfKnown = (id: string): void => {
    if (disposed || buffers.has(id) || inFlightDecodes.has(id)) return
    const entry = manifestEntries.get(id)
    if (!entry) return
    // Long-form BGM tracks stream via HTMLAudioElement in real browsers (zero 92MB AudioBuffer decode!)
    if (entry.kind === 'bgm_track' && supportsStreamingMediaElementBgm()) return
    if (!options?.disableNetworkFetch && typeof fetch === 'function') {
      void decodeSingleAsset(entry)
    }
  }

  const preloadAll = (): Promise<void> => {
    if (disposed) return Promise.resolve()
    if (preloadPromise) return preloadPromise
    if (options?.disableNetworkFetch || typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') {
      initialPreloadDone = true
      preloadPromise = Promise.resolve()
      return preloadPromise
    }

    preloadPromise = (async () => {
      try {
        const manifest = await fetchManifestCached(manifestUrl)
        if (disposed || !manifest || !Array.isArray(manifest.assets)) return
        for (let i = 0; i < manifest.assets.length; i++) {
          const a = manifest.assets[i]
          manifestEntries.set(a.id, a)
        }
        const loopItems = manifest.assets.filter((a) => a.kind === 'sfx_loop')
        const oneShotItems = manifest.assets.filter((a) => a.kind === 'sfx_oneshot')
        totalCount = Math.max(totalCount, manifest.assets.length)

        // 1. Decode only the 17 tiny continuous 3D SFX loops (~1.1 MB total) first -> ready in <40ms!
        let cursor = 0
        const worker = async (): Promise<void> => {
          while (!disposed && cursor < loopItems.length) {
            const idx = cursor++
            await decodeSingleAsset(loopItems[idx])
          }
        }
        const workers: Array<Promise<void>> = []
        const workerCount = Math.min(DECODE_CONCURRENCY, loopItems.length)
        for (let w = 0; w < workerCount; w++) {
          workers.push(worker())
        }
        await Promise.all(workers)
        initialPreloadDone = true

        // 2. Trickle-decode one-shot SFX 1-by-1 in the background with frame-friendly yields
        //    so Three.js requestAnimationFrame never drops a frame!
        void (async () => {
          for (let i = 0; i < oneShotItems.length; i++) {
            if (disposed) break
            await new Promise<void>((r) => setTimeout(r, 24))
            if (disposed) break
            await decodeSingleAsset(oneShotItems[i])
          }
        })()
      } catch {
        // Silently allow procedural fallback in headless/offline unit tests
      }
    })()

    return preloadPromise
  }

  const getBuffer = (id: string): AudioBuffer | null => {
    const existing = buffers.get(id)
    if (existing) {
      const entry = manifestEntries.get(id)
      if (entry?.kind === 'bgm_track') {
        touchBgmLru(id)
      }
      return existing
    }
    triggerLazyDecodeIfKnown(id)
    return null
  }

  const pickBuffer = (ids: ReadonlyArray<string>, seedIndex: number): AudioBuffer | null => {
    const n = ids.length
    if (n === 0) return null
    const start = ((seedIndex % n) + n) % n
    for (let k = 0; k < n; k++) {
      const candidateId = ids[(start + k) % n]
      const candidate = buffers.get(candidateId)
      if (candidate) return candidate
      triggerLazyDecodeIfKnown(candidateId)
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
    triggerLazyDecodeIfKnown(id)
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

      // Smoothly crossfade out procedural fallback synthesis, then sever its graph connection
      // and `.stop()` fallback oscillators/buffer sources so WebAudio frees them completely!
      const fbNode = loopOpts.fallbackGainNode
      const fbSources = loopOpts.fallbackSources
      if (fbNode || (fbSources && fbSources.length > 0)) {
        if (fbNode) {
          fbNode.gain.setTargetAtTime(0.0, now, 0.14)
        }
        setTimeout(() => {
          if (handleDisposed || disposed) return
          if (fbNode) {
            try {
              fbNode.disconnect()
            } catch {
              // Ignore already disconnected
            }
          }
          if (fbSources) {
            for (let i = 0; i < fbSources.length; i++) {
              try {
                fbSources[i].stop()
              } catch {
                // Ignore already stopped
              }
              try {
                fbSources[i].disconnect()
              } catch {
                // Ignore already disconnected
              }
            }
          }
        }, 620)
      }
    }

    onAssetReady(loopOpts.assetId, startWithBuffer)

    let rateEventCount = 0
    let trimEventCount = 0

    const handle: ManagedAssetLoopHandle = {
      setPlaybackRate(rate: number, audioTime: number, timeConstant = 0.045): void {
        const next = Math.max(0.25, Math.min(4.0, rate))
        if (Math.abs(next - currentRate) < 0.0025) return
        currentRate = next
        if (source) {
          if (++rateEventCount >= 48) {
            rateEventCount = 0
            source.playbackRate.cancelScheduledValues?.(audioTime)
          }
          source.playbackRate.setTargetAtTime(currentRate, audioTime, timeConstant)
        }
      },
      setTrimGain(gain: number, audioTime: number, timeConstant = 0.05): void {
        const next = Math.max(0, gain)
        if (Math.abs(next - currentTrim) < 0.0025) return
        currentTrim = next
        if (assetGain) {
          if (++trimEventCount >= 48) {
            trimEventCount = 0
            assetGain.gain.cancelScheduledValues?.(audioTime)
          }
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
    if (!buf || buf.duration <= 0.02) {
      triggerLazyDecodeIfKnown(shotOpts.assetId)
      return null
    }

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
    ready: initialPreloadDone && loadedCount > 0,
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
