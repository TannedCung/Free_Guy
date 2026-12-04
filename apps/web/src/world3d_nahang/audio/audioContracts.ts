/**
 * Na Hang Hydroelectric Dam & Tày Valley — Phase 6 Spatial Soundscape & Musical Score Contracts
 *
 * Shared read-only types, bus contracts, and frame-context snapshots consumed by the
 * 5 domain-specialist audio & music modules:
 *   1. `HydraulicsAndRiverAudio.ts` — 3-Point Sliding Tangent Triad river flow, spillway cascade & cove lapping
 *   2. `FaunaSpatialAudio.ts` — Entity-attached 3D canopy songbirds, soaring flocks, egrets, ducks, buffalo, bees & dusk/night chorus
 *   3. `VillageAndMechanicalAudio.ts` — Cruisers/sampans, Doppler scooters, bamboo waterwheels, 342MW powerhouse/grid, Tày crafts & footsteps
 *   4. `WeatherAndAmbienceAudio.ts` — Wind-gust synchronized grove rustle, bamboo chimes, multi-surface rain & 3D gorge thunder
 *   5. `GhibliTayMusicScore.ts` — Strictly NON-SPATIAL stereo Studio Ghibli × Tày (*Đàn Tính*, *Sáo Trúc*, Felt Piano, Strings) score
 */
import type { DiurnalPresetId, NaHangWeatherId } from '../contracts'
import type { NaHangWorldModel } from '../core/worldTypes'
import type { PlacedStructureRecord } from '../WorldAssembly'
import type { SpillwayProfileSpec } from '../WaterAndHydraulics'
import type { KineticAcousticEntities } from '../KineticCorridors'
import type { AgentAvatarInstance } from '../AgentAvatar3D'
import type { NaHangCoupledMechanicsSnapshot } from '../CoupledMechanics'

export type SpatialSoundCategory =
  | 'hydraulics'
  | 'fauna'
  | 'village_craft'
  | 'vehicles'
  | 'footsteps'
  | 'weather'

export type FootstepSurfaceKind =
  | 'bridge_deck'
  | 'asphalt'
  | 'sandstone_cobble'
  | 'earth'
  | 'grass'

export interface ListenerPose3D {
  x: number
  y: number
  z: number
  /** Unit camera/listener forward vector */
  forwardX: number
  forwardY: number
  forwardZ: number
  /** Unit camera/listener right vector (`forward x up`) */
  rightX: number
  rightY: number
  rightZ: number
  /** Unit camera/listener up vector */
  upX: number
  upY: number
  upZ: number
}

export interface PlayerAudioFrameState {
  active: boolean
  x: number
  y: number
  z: number
  isMoving: boolean
  isRunning: boolean
}

export interface AudioFrameContext {
  readonly dt: number
  readonly elapsedSec: number
  readonly audioTime: number
  readonly listener: ListenerPose3D
  readonly diurnal: DiurnalPresetId
  /** Smooth [0..1] nocturnal blend from SkyAndLighting */
  readonly nocturnalFactor: number
  readonly weather: NaHangWeatherId
  readonly windStrength: number
  readonly windDirX: number
  readonly windDirZ: number
  readonly rainIntensity: number
  readonly spillwayFlowRate: number
  /** Instantaneous [0..1] loudness proximity of roaring spillway / thunder for BGM ducking */
  readonly cascadeRoarProximity: number
  readonly player: PlayerAudioFrameContextPlayer
  readonly coupledMechanics?: Readonly<NaHangCoupledMechanicsSnapshot>
}

export type PlayerAudioFrameContextPlayer = PlayerAudioFrameState

export interface SharedAudioBuffers {
  /** 4.0s seamless zero-crossing pink noise (-3 dB/oct) */
  readonly pinkNoise: AudioBuffer
  /** 4.0s seamless zero-crossing brown/red noise (-6 dB/oct, warm sub-rumble & deep flow) */
  readonly brownNoise: AudioBuffer
  /** 4.0s decorrelated velvet/droplet water-rush texture */
  readonly waterTextureNoise: AudioBuffer
  /** Short outdoor limestone gorge early-reflection impulse response (for spatial SFX send) */
  readonly gorgeSlapbackIr: AudioBuffer
  /** Warm timber & concert-chamber stereo impulse response (for non-spatial Ghibli × Tày score) */
  readonly warmChamberIr: AudioBuffer
}

export interface ContinuousSpatialVoiceHandle {
  readonly id: string
  readonly category: SpatialSoundCategory
  /** Connect procedural source nodes into `input` (automatically routed -> AirAbsorption LPF -> Occlusion Gain -> HRTF Panner -> SpatialBus) */
  readonly input: GainNode
  readonly panner: PannerNode
  readonly airFilter: BiquadFilterNode
  /** Updates 3D world position, base linear gain [0..2], optional extra LPF cutoff cap, and velocity */
  updatePoseAndGain(
    x: number,
    y: number,
    z: number,
    baseGain: number,
    audioTime: number,
    customCutoffCapHz?: number,
  ): void
  release(audioTime: number): void
}

export interface SpatialVoiceSpec {
  id: string
  category: SpatialSoundCategory
  refDistance?: number
  maxDistance?: number
  rolloffFactor?: number
  panningModel?: PanningModelType
  /** True when mountain/dam terrain occlusion should be evaluated along Listener<->Source */
  enableOcclusion?: boolean
}

export interface OneShotSpatialSlot {
  /** Connect ephemeral oscillator/buffer envelope output here; automatically disconnects after `durationSec + 0.15s` */
  readonly input: GainNode
  readonly panner: PannerNode
  readonly startTime: number
}

export interface SpatialVoicePoolApi {
  readonly ctx: AudioContext
  readonly spatialDestination: AudioNode
  readonly sharedBuffers: SharedAudioBuffers
  acquireContinuousVoice(spec: SpatialVoiceSpec): ContinuousSpatialVoiceHandle
  /** Claims a pooled 3D HRTF slot at `(x, y, z)` for a discrete chirp, clink, bell, thunder, or footstep */
  acquireOneShotSlot(
    category: SpatialSoundCategory,
    x: number,
    y: number,
    z: number,
    durationSec: number,
    options?: {
      refDistance?: number
      maxDistance?: number
      rolloffFactor?: number
      enableOcclusion?: boolean
      gainScale?: number
    },
  ): OneShotSpatialSlot | null
  getActiveVoiceCount(): number
  getActiveCountsByCategory(): Record<SpatialSoundCategory, number>
  getDebugEmittersSnapshot(): ReadonlyArray<SpatialEmitterDebugPoint>
}

export interface SpatialEmitterDebugPoint {
  id: string
  category: SpatialSoundCategory
  x: number
  y: number
  z: number
  effectiveGain: number
  cutoffHz: number
  occluded: boolean
}

export interface AudioManifestAssetEntry {
  readonly id: string
  readonly domain: string
  readonly kind: 'sfx_loop' | 'sfx_oneshot' | 'bgm_track'
  readonly url: string
  readonly loop: boolean
  readonly spatial: boolean
  readonly channels: number
  readonly sampleRate: number
  readonly durationSec: number
}

export interface ManagedAssetLoopHandle {
  /** Updates loop playbackRate (e.g. for Doppler or RPM scaling) without clicks */
  setPlaybackRate(rate: number, audioTime: number, timeConstant?: number): void
  /** Updates internal trim gain on the asset loop */
  setTrimGain(gain: number, audioTime: number, timeConstant?: number): void
  /** True once the real decoded .ogg AudioBuffer is actively playing */
  isAssetActive(): boolean
  dispose(): void
}

export interface AudioAssetBankApi {
  /** Kick off async fetch + decodeAudioData of manifest.json & .ogg files (idempotent) */
  preloadAll(): Promise<void>
  /** Zero-GC O(1) lookup of a decoded .ogg AudioBuffer (null if still loading or unavailable) */
  getBuffer(id: string): AudioBuffer | null
  /** Deterministic/round-robin variant lookup across candidate IDs */
  pickBuffer(ids: ReadonlyArray<string>, seedIndex: number): AudioBuffer | null
  /** Subscribe to when a specific asset ID finishes decoding */
  onAssetReady(id: string, cb: (buffer: AudioBuffer) => void): void
  /**
   * Binds a gapless .ogg loop (`loop = true`) into `destination`, automatically crossfading out
   * an optional `fallbackGainNode` the instant the .ogg buffer finishes decoding.
   */
  bindManagedLoop(options: {
    assetId: string
    destination: AudioNode
    fallbackGainNode?: GainNode | null
    /** Optional procedural fallback sources to `.stop()` & disconnect once crossfade finishes */
    fallbackSources?: ReadonlyArray<AudioScheduledSourceNode>
    playbackRate?: number
    offsetRatio?: number
    trimGain?: number
  }): ManagedAssetLoopHandle
  /** Plays a decoded one-shot .ogg buffer into `destination` (e.g. `slot.input`); returns durationSec or null */
  playOneShot(options: {
    assetId: string
    destination: AudioNode
    startTime: number
    gain?: number
    playbackRate?: number
    maxDurationSec?: number
  }): number | null
  getStats(): {
    loadedCount: number
    totalCount: number
    ready: boolean
    failedCount: number
  }
  dispose(): void
}

export interface SpecialistWorldInitDeps {
  readonly ctx: AudioContext
  readonly pool: SpatialVoicePoolApi
  readonly assetBank?: AudioAssetBankApi
  readonly world: NaHangWorldModel
  readonly placedStructures: ReadonlyArray<PlacedStructureRecord>
  readonly spillwayProfileSpec: SpillwayProfileSpec
  readonly kineticEntities: KineticAcousticEntities
  readonly getAvatars: () => ReadonlyArray<AgentAvatarInstance>
}

export interface SpatialAudioSpecialistModule {
  readonly name: string
  update(frame: AudioFrameContext): void
  dispose(): void
}

export type NaHangMusicMode = 'auto_diurnal' | 'signature_theme' | 'hat_then_dan_tinh'

export type NaHangMusicSuiteId = DiurnalPresetId | 'signature_theme' | 'hat_then_dan_tinh'

export interface NonSpatialMusicModule {
  readonly name: string
  update(frame: AudioFrameContext): void
  setMusicMode(mode: NaHangMusicMode): void
  getMusicMode(): NaHangMusicMode
  /** Returns current active musical suite & phrase state for HUD / diagnostics */
  getMusicStatus(): {
    suite: NaHangMusicSuiteId
    isResting: boolean
    activeCueName: string
    duckingDb: number
    usingAsset?: boolean
    assetId?: string
  }
  dispose(): void
}

export interface NaHangAudioMixerState {
  unlocked: boolean
  muted: boolean
  masterVolume: number
  spatialVolume: number
  musicVolume: number
  musicMode?: NaHangMusicMode
}

export interface NaHangAudioDiagnostics {
  contextState: AudioContextState | 'uninitialized'
  unlocked: boolean
  muted: boolean
  activeSpatialVoices: number
  countsByCategory: Record<SpatialSoundCategory, number>
  dominantHydraulicZone: string
  cascadeRoarProximity: number
  riverFlowAlignmentDot: number
  musicMode?: NaHangMusicMode
  musicSuite: NaHangMusicSuiteId
  musicCueName: string
  musicIsResting: boolean
  musicDuckingDb: number
  musicUsingAsset?: boolean
  musicAssetId?: string
  assetBankLoadedCount?: number
  assetBankTotalCount?: number
  assetBankReady?: boolean
  millWheelOmegaRadS?: number
  cutawayOcclusionHz?: number
  anvilStrikeCount?: number
  emitters: ReadonlyArray<SpatialEmitterDebugPoint>
}
