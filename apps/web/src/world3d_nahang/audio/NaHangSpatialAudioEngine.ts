/**
 * Na Hang Hydroelectric Dam & Tày Valley — Phase 6 Master Spatial Audio & Music Engine
 *
 * Unites the 5 domain-specialist audio & music modules:
 *   1. `HydraulicsAndRiverAudio` — 3-Point Sliding Tangent Triad river flow, CFRD spillway cascade & cove lapping
 *   2. `FaunaSpatialAudio` — 3D canopy songbirds, soaring flocks, egrets, ducks, chickens, buffalo bells, beehives & night chorus
 *   3. `VillageAndMechanicalAudio` — Cruisers/sampans, Doppler scooters, bamboo waterwheels, 342MW powerhouse/grid, Tày crafts & footsteps
 *   4. `WeatherAndAmbienceAudio` — Traveling wind-gust grove rustle, bamboo chimes, multi-surface rain & 3D gorge thunder
 *   5. `GhibliTayMusicScore` — Strictly NON-SPATIAL stereo Studio Ghibli × Tày (*Đàn Tính*, *Sáo Trúc*, Felt Piano, Strings) score
 */
import type { DiurnalPresetId, NaHangWeatherId } from '../contracts'
import type { NaHangWorldModel } from '../core/worldTypes'
import type { PlacedStructureRecord } from '../WorldAssembly'
import type { SpillwayProfileSpec } from '../WaterAndHydraulics'
import type { KineticAcousticEntities } from '../KineticCorridors'
import type { AgentAvatarInstance } from '../AgentAvatar3D'
import type { NaHangCoupledMechanicsSnapshot } from '../CoupledMechanics'
import type {
  AudioAssetBankApi,
  AudioFrameContext,
  ListenerPose3D,
  NaHangAudioDiagnostics,
  NaHangAudioMixerState,
  NaHangMusicMode,
  NonSpatialMusicModule,
  PlayerAudioFrameState,
  SpatialAudioSpecialistModule,
  SpatialEmitterDebugPoint,
  SpatialSoundCategory,
} from './audioContracts'
import {
  createAudioAssetBank,
  warmPrefetchAudioAssetBytes,
  type CreateAudioAssetBankOptions,
} from './audioAssetBank'
import {
  createSharedAudioBuffers,
  createSpatialVoicePool,
  type SpatialVoicePoolController,
} from './spatialPool'
import {
  createHydraulicsAndRiverAudio,
  type HydraulicsAndRiverAudioController,
} from './HydraulicsAndRiverAudio'
import { createFaunaSpatialAudio } from './FaunaSpatialAudio'
import {
  createVillageAndMechanicalAudio,
  type VillageAndMechanicalAudioController,
} from './VillageAndMechanicalAudio'
import { createWeatherAndAmbienceAudio } from './WeatherAndAmbienceAudio'
import { createGhibliTayMusicScore } from './GhibliTayMusicScore'

export interface NaHangSpatialAudioEngineOptions {
  world: NaHangWorldModel
  placedStructures: ReadonlyArray<PlacedStructureRecord>
  spillwayProfileSpec: SpillwayProfileSpec
  kineticEntities: KineticAcousticEntities
  getAvatars: () => ReadonlyArray<AgentAvatarInstance>
  /** Suppresses automatic gesture unlock during deterministic screenshot/video capture (`?capture=1`) */
  isCaptureMode?: boolean
  /** Optional custom AudioContext factory for deterministic unit/integration tests */
  createAudioContext?: () => AudioContext
  /** Optional custom AudioAssetBank options (e.g. pre-seeded buffers or offline unit tests) */
  assetBankOptions?: CreateAudioAssetBankOptions
  onStateChange?: (state: NaHangAudioMixerState) => void
}

export interface AudioListenerCameraLike {
  readonly position: { readonly x: number; readonly y: number; readonly z: number }
  readonly up: { readonly x: number; readonly y: number; readonly z: number }
  getWorldDirection(target: {
    x: number
    y: number
    z: number
    set: (x: number, y: number, z: number) => unknown
  }): unknown
}

export interface NaHangSpatialAudioFrameInput {
  dt: number
  elapsedSec: number
  camera: AudioListenerCameraLike
  diurnal: DiurnalPresetId
  nocturnalFactor: number
  weather: NaHangWeatherId
  windStrength: number
  windDirX: number
  windDirZ: number
  rainIntensity: number
  spillwayFlowRate: number
  player: PlayerAudioFrameState
  coupledMechanics?: Readonly<NaHangCoupledMechanicsSnapshot>
}

export interface NaHangSpatialAudioEngine {
  unlock(): Promise<boolean>
  toggleMute(): boolean
  setMuted(muted: boolean): void
  setMasterVolume(volume01: number): void
  setSpatialVolume(volume01: number): void
  setMusicVolume(volume01: number): void
  setMusicMode(mode: NaHangMusicMode): void
  getMusicMode(): NaHangMusicMode
  /** Zero-allocation hot-path check for 60 Hz host rAF bridges. */
  isRunningAndUnmuted(assumeUnlocked?: boolean): boolean
  getMixerState(): NaHangAudioMixerState
  getDiagnostics(): NaHangAudioDiagnostics
  getDebugEmittersSnapshot(): ReadonlyArray<SpatialEmitterDebugPoint>
  playInteractionCue(cueKind: string, x: number, y: number, z: number): boolean
  update(input: NaHangSpatialAudioFrameInput): void
  dispose(): void
}

// Pre-allocated zero-GC math scratch vector for listener orientation extraction (zero `three` runtime import)
const _camForward = {
  x: 0,
  y: 0,
  z: -1,
  set(x: number, y: number, z: number) {
    this.x = x
    this.y = y
    this.z = z
    return this
  },
  divideScalar(scalar: number) {
    if (scalar !== 0) {
      this.x /= scalar
      this.y /= scalar
      this.z /= scalar
    } else {
      this.x = 0
      this.y = 0
      this.z = 0
    }
    return this
  },
  normalize() {
    const len = Math.hypot(this.x, this.y, this.z)
    if (len > 1e-12) {
      this.x /= len
      this.y /= len
      this.z /= len
    }
    return this
  },
  negate() {
    this.x = -this.x
    this.y = -this.y
    this.z = -this.z
    return this
  },
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function resolveBrowserAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null
  const w = window as Window & { webkitAudioContext?: new () => AudioContext }
  return window.AudioContext ?? w.webkitAudioContext ?? null
}

export function createNaHangSpatialAudioEngine(
  options: NaHangSpatialAudioEngineOptions,
): NaHangSpatialAudioEngine {
  let ctx: AudioContext | null = null
  let masterGain: GainNode | null = null
  let masterCompressor: DynamicsCompressorNode | null = null
  let spatialSubmix: GainNode | null = null
  let gorgeDelay: DelayNode | null = null
  let gorgeFilter: BiquadFilterNode | null = null
  let gorgeWetGain: GainNode | null = null
  let musicSubmix: GainNode | null = null
  let pool: SpatialVoicePoolController | null = null
  let assetBank: AudioAssetBankApi | null = null

  let hydraulicsMod: HydraulicsAndRiverAudioController | null = null
  let faunaMod: SpatialAudioSpecialistModule | null = null
  let villageMod: VillageAndMechanicalAudioController | null = null
  let weatherMod: SpatialAudioSpecialistModule | null = null
  let musicMod: NonSpatialMusicModule | null = null

  let disposed = false
  let unlocked = false
  let muted = Boolean(options.isCaptureMode)
  let masterVolume = 0.85
  let spatialVolume = 0.92
  let musicVolume = 0.68
  let musicMode: NaHangMusicMode = 'auto_diurnal'

  let lastDiurnal: DiurnalPresetId = 'day'

  // Pre-allocated mutable frame context & listener structs (zero per-frame heap allocations!)
  const listenerPose: ListenerPose3D = {
    x: 0,
    y: 120,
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
  }

  const playerState: PlayerAudioFrameState = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    isMoving: false,
    isRunning: false,
  }

  const mutableFrame: {
    dt: number
    elapsedSec: number
    audioTime: number
    listener: ListenerPose3D
    diurnal: DiurnalPresetId
    nocturnalFactor: number
    weather: NaHangWeatherId
    windStrength: number
    windDirX: number
    windDirZ: number
    rainIntensity: number
    spillwayFlowRate: number
    cascadeRoarProximity: number
    player: PlayerAudioFrameState
    coupledMechanics?: Readonly<NaHangCoupledMechanicsSnapshot>
  } = {
    dt: 1 / 60,
    elapsedSec: 0,
    audioTime: 0,
    listener: listenerPose,
    diurnal: 'day',
    nocturnalFactor: 0,
    weather: 'sunny_breeze',
    windStrength: 0.42,
    windDirX: 0.82,
    windDirZ: 0.57,
    rainIntensity: 0,
    spillwayFlowRate: 0.88,
    cascadeRoarProximity: 0,
    player: playerState,
    coupledMechanics: undefined,
  }

  const notifyState = (): void => {
    options.onStateChange?.(getMixerState())
  }

  const syncBusGains = (): void => {
    if (!ctx || !masterGain || !spatialSubmix || !musicSubmix) return
    const now = ctx.currentTime
    const targetMaster = muted ? 0.0 : masterVolume
    masterGain.gain.setTargetAtTime(targetMaster, now, 0.035)
    spatialSubmix.gain.setTargetAtTime(spatialVolume, now, 0.035)
    musicSubmix.gain.setTargetAtTime(musicVolume, now, 0.045)
  }

  const ensureGraphInitialized = (): boolean => {
    if (disposed) return false
    if (ctx) return true

    let created: AudioContext | null = null
    if (options.createAudioContext) {
      created = options.createAudioContext()
    } else {
      const Ctor = resolveBrowserAudioContextCtor()
      if (!Ctor) return false
      try {
        created = new Ctor()
      } catch {
        return false
      }
    }

    ctx = created
    const sharedBuffers = createSharedAudioBuffers(ctx)

    // Master protective soft limiter (-6 dBFS) -> masterGain -> destination
    masterGain = ctx.createGain()
    masterGain.gain.value = muted ? 0.0 : masterVolume

    if (typeof ctx.createDynamicsCompressor === 'function') {
      masterCompressor = ctx.createDynamicsCompressor()
      masterCompressor.threshold.value = -6.0
      masterCompressor.knee.value = 8.0
      masterCompressor.ratio.value = 6.0
      masterCompressor.attack.value = 0.003
      masterCompressor.release.value = 0.18
      masterCompressor.connect(masterGain)
    }
    const limiterEntry: AudioNode = masterCompressor ?? masterGain
    masterGain.connect(ctx.destination)

    // 1. 3D Spatial World Bus + Zero-FFT Limestone Gorge Slapback Delay (115ms, 2.1kHz LPF, 12% wet)
    spatialSubmix = ctx.createGain()
    spatialSubmix.gain.value = spatialVolume
    spatialSubmix.connect(limiterEntry)

    if (typeof ctx.createDelay === 'function') {
      gorgeDelay = ctx.createDelay(0.5)
      gorgeDelay.delayTime.value = 0.115
      gorgeFilter = ctx.createBiquadFilter()
      gorgeFilter.type = 'lowpass'
      gorgeFilter.frequency.value = 2100
      gorgeFilter.Q.value = 0.5
      gorgeWetGain = ctx.createGain()
      gorgeWetGain.gain.value = 0.12
      spatialSubmix.connect(gorgeDelay)
      gorgeDelay.connect(gorgeFilter)
      gorgeFilter.connect(gorgeWetGain)
      gorgeWetGain.connect(limiterEntry)
    }

    // 2. Strictly Non-Spatial Stereo Musical Score Bus
    musicSubmix = ctx.createGain()
    musicSubmix.gain.value = musicVolume
    musicSubmix.connect(limiterEntry)

    // 3. Bounded HRTF Spatial Voice Pool + Shared Gapless .ogg AudioAssetBank
    pool = createSpatialVoicePool(ctx, spatialSubmix, options.world, sharedBuffers)
    assetBank = createAudioAssetBank(ctx, options.assetBankOptions)
    void assetBank.preloadAll()

    const specialistDeps = {
      ctx,
      pool,
      assetBank,
      world: options.world,
      placedStructures: options.placedStructures,
      spillwayProfileSpec: options.spillwayProfileSpec,
      kineticEntities: options.kineticEntities,
      getAvatars: options.getAvatars,
    }

    // 4. Instantiate all 5 specialist audio & music crafts
    hydraulicsMod = createHydraulicsAndRiverAudio(specialistDeps)
    faunaMod = createFaunaSpatialAudio(specialistDeps)
    villageMod = createVillageAndMechanicalAudio(specialistDeps)
    weatherMod = createWeatherAndAmbienceAudio(specialistDeps)
    musicMod = createGhibliTayMusicScore(ctx, musicSubmix, sharedBuffers, assetBank)
    musicMod.setMusicMode(musicMode)

    unlocked = ctx.state === 'running'
    syncBusGains()
    notifyState()
    return true
  }

  const unlock = async (): Promise<boolean> => {
    if (disposed) return false
    if (!ensureGraphInitialized() || !ctx) return false
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        await ctx.resume()
      } catch {
        // Still waiting on trusted user gesture
      }
    }
    unlocked = ctx.state === 'running'
    syncBusGains()
    notifyState()
    return unlocked
  }

  const setMuted = (nextMuted: boolean): void => {
    muted = nextMuted
    if (!muted && !ctx) {
      void unlock()
      return
    }
    if (!muted && ctx && ctx.state === 'suspended') {
      void unlock()
      return
    }
    syncBusGains()
    notifyState()
  }

  const toggleMute = (): boolean => {
    setMuted(!muted)
    return muted
  }

  const setMasterVolume = (volume01: number): void => {
    masterVolume = clamp01(volume01)
    if (masterVolume > 0 && muted) {
      muted = false
    }
    if (masterVolume > 0 && !muted && (!ctx || ctx.state === 'suspended')) {
      void unlock()
      return
    }
    syncBusGains()
    notifyState()
  }

  const setSpatialVolume = (volume01: number): void => {
    spatialVolume = clamp01(volume01)
    if (spatialVolume > 0 && !muted && (!ctx || ctx.state === 'suspended')) {
      void unlock()
      return
    }
    syncBusGains()
    notifyState()
  }

  const setMusicVolume = (volume01: number): void => {
    musicVolume = clamp01(volume01)
    if (musicVolume > 0 && !muted && (!ctx || ctx.state === 'suspended')) {
      void unlock()
      return
    }
    syncBusGains()
    notifyState()
  }

  const setMusicMode = (mode: NaHangMusicMode): void => {
    musicMode = mode
    musicMod?.setMusicMode(mode)
    notifyState()
  }

  const getMusicMode = (): NaHangMusicMode => musicMode

  const isRunningAndUnmuted = (assumeUnlocked = false): boolean =>
    !muted && (assumeUnlocked || Boolean(ctx && ctx.state === 'running'))

  const getMixerState = (): NaHangAudioMixerState => ({
    unlocked: Boolean(ctx && ctx.state === 'running'),
    muted,
    masterVolume,
    spatialVolume,
    musicVolume,
    musicMode,
  })

  let firstAcousticTickDone = false
  let acousticAccumSec = 0

  const update = (input: NaHangSpatialAudioFrameInput): void => {
    lastDiurnal = input.diurnal
    if (disposed || !ctx || !pool) return
    const nowUnlocked = ctx.state === 'running'
    if (nowUnlocked !== unlocked) {
      unlocked = nowUnlocked
      notifyState()
    }
    if (ctx.state !== 'running' || muted) return

    // Cap JS acoustic raycasting/modulation at ~30 Hz on 60-144 Hz screens (unit tests with dt >= 0.032 run every step)
    acousticAccumSec += Math.max(0.001, Math.min(0.1, input.dt))
    if (firstAcousticTickDone && input.dt < 0.031 && acousticAccumSec < 0.031) {
      return
    }
    const effectiveDt = Math.max(0.001, Math.min(0.12, acousticAccumSec))
    acousticAccumSec = 0
    firstAcousticTickDone = true

    // Extract orthonormal 3D listener basis from active camera (zero heap allocations, zero `three` runtime)
    input.camera.getWorldDirection(_camForward)
    const fLen = Math.hypot(_camForward.x, _camForward.y, _camForward.z)
    const fx = fLen > 1e-6 ? _camForward.x / fLen : 0
    const fy = fLen > 1e-6 ? _camForward.y / fLen : 0
    const fz = fLen > 1e-6 ? _camForward.z / fLen : -1

    const rawUx = input.camera.up.x
    const rawUy = input.camera.up.y
    const rawUz = input.camera.up.z
    const uLen = Math.hypot(rawUx, rawUy, rawUz)
    let ux = uLen > 1e-6 ? rawUx / uLen : 0
    let uy = uLen > 1e-6 ? rawUy / uLen : 1
    let uz = uLen > 1e-6 ? rawUz / uLen : 0

    let rx = fy * uz - fz * uy
    let ry = fz * ux - fx * uz
    let rz = fx * uy - fy * ux
    const rLenSq = rx * rx + ry * ry + rz * rz
    if (rLenSq < 1e-6) {
      rx = 1
      ry = 0
      rz = 0
    } else {
      const invR = 1 / Math.sqrt(rLenSq)
      rx *= invR
      ry *= invR
      rz *= invR
    }

    ux = ry * fz - rz * fy
    uy = rz * fx - rx * fz
    uz = rx * fy - ry * fx
    const orthoULen = Math.hypot(ux, uy, uz)
    if (orthoULen > 1e-6) {
      ux /= orthoULen
      uy /= orthoULen
      uz /= orthoULen
    }

    listenerPose.x = input.camera.position.x
    listenerPose.y = input.camera.position.y
    listenerPose.z = input.camera.position.z
    listenerPose.forwardX = fx
    listenerPose.forwardY = fy
    listenerPose.forwardZ = fz
    listenerPose.rightX = rx
    listenerPose.rightY = ry
    listenerPose.rightZ = rz
    listenerPose.upX = ux
    listenerPose.upY = uy
    listenerPose.upZ = uz

    playerState.active = input.player.active
    playerState.x = input.player.x
    playerState.y = input.player.y
    playerState.z = input.player.z
    playerState.isMoving = input.player.isMoving
    playerState.isRunning = input.player.isRunning

    const mistOrRain =
      input.weather === 'morning_valley_mist'
        ? Math.max(0.45, input.rainIntensity)
        : input.rainIntensity

    const audioTime = ctx.currentTime
    pool.syncFrameAcoustics(listenerPose, audioTime, mistOrRain)

    mutableFrame.dt = effectiveDt
    mutableFrame.elapsedSec = input.elapsedSec
    mutableFrame.audioTime = audioTime
    mutableFrame.diurnal = input.diurnal
    mutableFrame.nocturnalFactor = input.nocturnalFactor
    mutableFrame.weather = input.weather
    mutableFrame.windStrength = input.windStrength
    mutableFrame.windDirX = input.windDirX
    mutableFrame.windDirZ = input.windDirZ
    mutableFrame.rainIntensity = input.rainIntensity
    mutableFrame.spillwayFlowRate = input.spillwayFlowRate
    mutableFrame.coupledMechanics = input.coupledMechanics

    const frameView = mutableFrame as AudioFrameContext

    // Step Hydraulics first so live cascadeRoarProximity feeds BGM ducking on the exact same frame
    if (hydraulicsMod) {
      hydraulicsMod.update(frameView)
      mutableFrame.cascadeRoarProximity = hydraulicsMod.getTelemetry().cascadeRoarProximity
    }
    faunaMod?.update(frameView)
    villageMod?.update(frameView)
    weatherMod?.update(frameView)
    musicMod?.update(frameView)
  }

  const getDiagnostics = (): NaHangAudioDiagnostics => {
    const emptyCounts: Record<SpatialSoundCategory, number> = {
      hydraulics: 0,
      fauna: 0,
      village_craft: 0,
      vehicles: 0,
      footsteps: 0,
      weather: 0,
    }
    if (!ctx || !pool) {
      return {
        contextState: 'uninitialized',
        unlocked: false,
        muted,
        activeSpatialVoices: 0,
        countsByCategory: emptyCounts,
        dominantHydraulicZone: 'uninitialized',
        cascadeRoarProximity: 0,
        riverFlowAlignmentDot: 0,
        musicMode,
        musicSuite:
          musicMode === 'hat_then_dan_tinh'
            ? 'hat_then_dan_tinh'
            : musicMode === 'signature_theme'
              ? 'signature_theme'
              : lastDiurnal,
        musicCueName: 'awaiting_unlock',
        musicIsResting: false,
        musicDuckingDb: 0,
        musicUsingAsset: false,
        assetBankLoadedCount: 0,
        assetBankTotalCount: 0,
        assetBankReady: false,
        millWheelOmegaRadS: 0,
        cutawayOcclusionHz: 1850,
        anvilStrikeCount: 0,
        emitters: [],
      }
    }
    const assetStats = assetBank?.getStats() ?? {
      loadedCount: 0,
      totalCount: 0,
      ready: false,
      failedCount: 0,
    }
    const hydroTel = hydraulicsMod?.getTelemetry() ?? {
      dominantZone: 'song_gam_river',
      cascadeRoarProximity: 0,
      riverFlowAlignmentDot: 0,
    }
    const villageTel = villageMod?.getTelemetry()
    const musicStatus = musicMod?.getMusicStatus() ?? {
      suite:
        musicMode === 'hat_then_dan_tinh'
          ? 'hat_then_dan_tinh'
          : musicMode === 'signature_theme'
            ? 'signature_theme'
            : lastDiurnal,
      isResting: false,
      activeCueName: 'none',
      duckingDb: 0,
      usingAsset: false,
      assetId: undefined,
    }
    return {
      contextState: ctx.state,
      unlocked: ctx.state === 'running',
      muted,
      activeSpatialVoices: pool.getActiveVoiceCount(),
      countsByCategory: pool.getActiveCountsByCategory(),
      dominantHydraulicZone: hydroTel.dominantZone,
      cascadeRoarProximity: Math.round(hydroTel.cascadeRoarProximity * 1000) / 1000,
      riverFlowAlignmentDot: Math.round(hydroTel.riverFlowAlignmentDot * 1000) / 1000,
      musicMode: musicMod?.getMusicMode() ?? musicMode,
      musicSuite: musicStatus.suite,
      musicCueName: musicStatus.activeCueName,
      musicIsResting: musicStatus.isResting,
      musicDuckingDb: Math.round(musicStatus.duckingDb * 100) / 100,
      musicUsingAsset: Boolean(musicStatus.usingAsset),
      musicAssetId: musicStatus.assetId,
      assetBankLoadedCount: assetStats.loadedCount,
      assetBankTotalCount: assetStats.totalCount,
      assetBankReady: assetStats.ready,
      millWheelOmegaRadS:
        villageTel !== undefined
          ? Math.round(villageTel.millWheelOmegaRadS * 1000) / 1000
          : 0,
      cutawayOcclusionHz:
        villageTel !== undefined ? Math.round(villageTel.cutawayOcclusionHz) : 1850,
      anvilStrikeCount: villageTel?.anvilStrikeCount ?? 0,
      emitters: pool.getDebugEmittersSnapshot(),
    }
  }

  const getDebugEmittersSnapshot = (): ReadonlyArray<SpatialEmitterDebugPoint> =>
    pool?.getDebugEmittersSnapshot() ?? []

  const playInteractionCue = (cueKind: string, x: number, y: number, z: number): boolean => {
    if (disposed || muted || !ctx || ctx.state !== 'running' || !villageMod) return false
    return villageMod.playInteractionCue(cueKind, x, y, z)
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    hydraulicsMod?.dispose()
    faunaMod?.dispose()
    villageMod?.dispose()
    weatherMod?.dispose()
    musicMod?.dispose()
    assetBank?.dispose()
    pool?.dispose()

    try {
      spatialSubmix?.disconnect()
      gorgeDelay?.disconnect()
      gorgeFilter?.disconnect()
      gorgeWetGain?.disconnect()
      musicSubmix?.disconnect()
      masterCompressor?.disconnect()
      masterGain?.disconnect()
    } catch {
      // Ignore already disconnected
    }

    if (ctx && typeof ctx.close === 'function' && ctx.state !== 'closed') {
      void ctx.close().catch(() => {})
    }
    ctx = null
    pool = null
    hydraulicsMod = null
    faunaMod = null
    villageMod = null
    weatherMod = null
    musicMod = null
  }

  // Warm-fetch .ogg bytes over HTTP on mount (zero AudioContext creation -> zero Chrome console warnings),
  // and auto-unlock immediately if the document already has user activation (e.g. switched to Three.js tab)!
  if (!options.isCaptureMode && !options.createAudioContext && typeof window !== 'undefined') {
    warmPrefetchAudioAssetBytes(options.assetBankOptions?.manifestUrl)
    const navWithActivation = navigator as Navigator & {
      userActivation?: { hasBeenActive?: boolean; isActive?: boolean }
    }
    if (
      navWithActivation.userActivation?.hasBeenActive ||
      navWithActivation.userActivation?.isActive
    ) {
      void unlock()
    }
  }

  return {
    unlock,
    toggleMute,
    setMuted,
    setMasterVolume,
    setSpatialVolume,
    setMusicVolume,
    setMusicMode,
    getMusicMode,
    isRunningAndUnmuted,
    getMixerState,
    getDiagnostics,
    getDebugEmittersSnapshot,
    playInteractionCue,
    update,
    dispose,
  }
}
