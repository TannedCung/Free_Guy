/**
 * Na Hang Hydroelectric Dam & Tày Valley — Specialist 2: Avian & Ecological Fauna Bio-Acoustics
 * (`FaunaSpatialAudio.ts`)
 *
 * Asset-First (`.ogg` 48 kHz dry mono field recordings) + Real-Time 3D `HRTF` Spatial Audio
 * with seamless procedural Web Audio bio-acoustic fallback before decode / in offline tests:
 *
 *  1. Forest Canopy Songbirds (`32` deterministic `ForestsAndMeadows` tree-crown perches):
 *     3D `HRTF` one-shots playing `bird_hoami_01/02` (*Họa Mi*), `bird_chichchoe_01` (*Chích Chòe*),
 *     `bird_chaomao_01` (*Chào Mào*), and nocturnal `owl_night_01` (*Cú Mèo*), with `±6%` natural
 *     pitch variation and dual-operator syrinx FM procedural fallback.
 *  2. Wheeling Overhead Birds (`kineticEntities.soaringBirds`):
 *     Live 3D overhead `eagle_soar_01` cries (`<= 150m`) and close-pass `wing_flap_01` feathered
 *     wingbeats (`<= 55m`) with radial-velocity Doppler `playbackRate` modulation.
 *  3. Shoreline Wading Egrets, Stream Ducks (`Vịt Bầu Suối`), Homestead Chickens (`Đàn Gà Bản`) & Fish:
 *     `duck_quack_01`, dawn `rooster_crow_01`, daytime `chicken_cluck_01`, and river-fish splashes.
 *  4. Grazing `Trâu Bản` Water Buffalo & `Chó Bắc Hà` Dogs:
 *     `buffalo_bell_01` hollow bamboo/bronze neck bells, rare bovine snorts, and `dog_bark_01` (`<= 120m`).
 *  5. Wild Forest Honeybee Log Hives (`forest_bees`) & Dusk/Night Cove Ecology:
 *     Continuous 3D gapless loops (`beehive_hum_loop`, `cicada_dusk_loop`, `cricket_frog_night_loop`)
 *     hot-swapping via `assetBank.bindManagedLoop` over procedural `fallbackGainNode` beds.
 */
import type * as THREE from 'three'
import type { DiurnalPresetId, NaHangWeatherId } from '../contracts'
import type { LandmarkId, NaHangWorldModel } from '../core/worldTypes'
import type {
  AudioFrameContext,
  ContinuousSpatialVoiceHandle,
  ManagedAssetLoopHandle,
  OneShotSpatialSlot,
  SpatialAudioSpecialistModule,
  SpecialistWorldInitDeps,
} from './audioContracts'
import { computeRadialDopplerRatio, setAudioParamTargetPruned } from './spatialPool'

// ============================================================================
// Constants & Internal Types (Strict Erasable Syntax — Zero `enum`, Zero `any`)
// ============================================================================
type SongbirdSpeciesId = 'hoa_mi' | 'chich_choe' | 'chao_mao'

interface CanopyPerchPoint {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly species: SongbirdSpeciesId
  readonly pitchScale: number
  readonly forestDensity: number
}

interface BeehiveVoiceNodeSet {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly phaseSeed: number
  readonly voice: ContinuousSpatialVoiceHandle
  readonly loopHandle: ManagedAssetLoopHandle | null
  readonly oscillators: ReadonlyArray<OscillatorNode>
  readonly noiseSource: AudioBufferSourceNode
  readonly disconnectables: ReadonlyArray<AudioNode>
}

interface CoveEcologyNodeSet {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly waterY: number
  readonly phaseSeed: number
  readonly voice: ContinuousSpatialVoiceHandle
  readonly cicadaOutGain: GainNode
  readonly cricketOutGain: GainNode
  readonly cicadaLoop: ManagedAssetLoopHandle | null
  readonly cricketFrogLoop: ManagedAssetLoopHandle | null
  readonly oscillators: ReadonlyArray<OscillatorNode>
  readonly noiseSources: ReadonlyArray<AudioBufferSourceNode>
  readonly disconnectables: ReadonlyArray<AudioNode>
}

interface SoaringWingbeatNodeSet {
  readonly voice: ContinuousSpatialVoiceHandle
  readonly noiseSource: AudioBufferSourceNode
  readonly primaryBandpass: BiquadFilterNode
  readonly tipBandpass: BiquadFilterNode
  readonly disconnectables: ReadonlyArray<AudioNode>
}

interface ReusableSlotOptions {
  refDistance: number
  maxDistance: number
  rolloffFactor: number
  enableOcclusion: boolean
  gainScale: number
}

interface ReusableAssetShotOptions {
  assetId: string
  destination: AudioNode
  startTime: number
  gain: number
  playbackRate: number
}

interface TrackedOneShotCleanup {
  source: AudioScheduledSourceNode | null
  outGain: GainNode | null
  endTime: number
}

interface Vec3Mut {
  x: number
  y: number
  z: number
}

const TARGET_CANOPY_PERCH_COUNT = 32
const MIN_CANOPY_PERCH_COUNT = 28
const MAX_CANOPY_PERCH_COUNT = 36
const ONE_SHOT_CLEANUP_RING_SIZE = 32

const HOA_MI_ASSET_IDS: readonly [string, string] = ['bird_hoami_01', 'bird_hoami_02']

// Melodic contour tables for procedural fallback (before .ogg decode or in offline unit tests)
const HOA_MI_PHRASES: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [
    [2160, 2580, 0.19],
    [2640, 3060, 0.21],
    [3180, 3710, 0.2],
    [3480, 2820, 0.21],
    [2660, 2230, 0.25],
  ],
  [
    [2320, 2880, 0.17],
    [2940, 3520, 0.18],
    [3690, 3240, 0.17],
    [3120, 3640, 0.19],
    [3380, 2710, 0.19],
    [2510, 2140, 0.24],
  ],
  [
    [2140, 2690, 0.22],
    [2810, 3490, 0.22],
    [3660, 2940, 0.21],
    [2750, 2290, 0.27],
  ],
]

const CHICH_CHOE_PHRASES: ReadonlyArray<ReadonlyArray<readonly [number, number, number, boolean]>> = [
  [
    [2920, 4410, 0.11, false],
    [4660, 3360, 0.11, false],
    [3880, 4940, 0.19, true],
    [4340, 3020, 0.13, false],
  ],
  [
    [3080, 4560, 0.1, false],
    [3390, 4840, 0.1, false],
    [4080, 5030, 0.18, true],
    [4450, 3260, 0.11, false],
    [3620, 2860, 0.14, false],
  ],
  [
    [2860, 4340, 0.12, false],
    [3940, 4960, 0.21, true],
    [4510, 3110, 0.14, false],
  ],
]

const CHAO_MAO_PHRASES: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = [
  [
    [2440, 3890, 0.13],
    [4020, 2880, 0.14],
    [3180, 2360, 0.21],
  ],
  [
    [2560, 4040, 0.12],
    [3840, 2760, 0.14],
    [3290, 2480, 0.2],
  ],
  [
    [2350, 3680, 0.13],
    [3960, 3040, 0.13],
    [3360, 2420, 0.22],
  ],
]

// ============================================================================
// Pure Zero-GC Math & Safe Web Audio Parameter Helpers
// ============================================================================
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function paramSet(param: AudioParam, value: number, time: number): void {
  if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(value, time)
  } else {
    param.value = value
  }
}

function paramLin(param: AudioParam, value: number, endTime: number): void {
  if (typeof param.linearRampToValueAtTime === 'function') {
    param.linearRampToValueAtTime(value, endTime)
  } else {
    param.value = value
  }
}

function paramExp(param: AudioParam, value: number, endTime: number): void {
  const safeVal = value < 0.0001 ? 0.0001 : value
  if (typeof param.exponentialRampToValueAtTime === 'function') {
    param.exponentialRampToValueAtTime(safeVal, endTime)
  } else if (typeof param.linearRampToValueAtTime === 'function') {
    param.linearRampToValueAtTime(safeVal, endTime)
  } else {
    param.value = safeVal
  }
}

function paramTarget(param: AudioParam, target: number, startTime: number, tau: number): void {
  setAudioParamTargetPruned(param, target, startTime, tau, 0.004)
}

function connectToParam(source: AudioNode, targetParam: AudioParam): void {
  source.connect(targetParam)
}

function startNoiseSlice(
  src: AudioBufferSourceNode,
  buf: AudioBuffer,
  startTime: number,
  offsetHintSec: number,
  durationSec: number,
): void {
  src.buffer = buf
  src.loop = true
  const bufDur = buf && buf.duration > 0.02 ? buf.duration : 4.0
  const safeOffset = ((offsetHintSec % bufDur) + bufDur) % bufDur
  src.start(startTime, safeOffset)
  src.stop(startTime + Math.max(0.01, durationSec))
}

/**
 * Reads the live 3D world position of a kinetic entity or cluster root into `out` with zero allocations.
 * Handles both directly positioned `Object3D` roots (`soaringBirds`, `wadingEgrets`, `buffaloes`, `dogs`)
 * and group containers (`duckFlocks`, `chickenFlocks`, `fishSchools`) whose individual animal child rigs
 * carry the world-space `(x, y, z)` coordinates while `root.position` sits at `(0, 0, 0)`.
 */
function readEntityWorldPosition(root: THREE.Object3D, childIdxHint: number, out: Vec3Mut): void {
  const rx = root.position.x
  const ry = root.position.y
  const rz = root.position.z
  const children = (root as { children?: ReadonlyArray<THREE.Object3D> }).children
  if (rx === 0 && ry === 0 && rz === 0 && children && children.length > 0) {
    const idx = ((childIdxHint % children.length) + children.length) % children.length
    const child = children[idx]
    if (
      child &&
      child.position &&
      (Math.abs(child.position.x) > 1.5 ||
        Math.abs(child.position.y) > 1.5 ||
        Math.abs(child.position.z) > 1.5)
    ) {
      out.x = rx + child.position.x
      out.y = ry + child.position.y
      out.z = rz + child.position.z
      return
    }
  }
  out.x = rx
  out.y = ry
  out.z = rz
}

// ============================================================================
// Deterministic Init Spatial Anchors (Canopy Perches & Cove Margins)
// ============================================================================
const FOCAL_GROVE_LANDMARK_IDS: ReadonlyArray<LandmarkId> = [
  'la_ca_quan_cafe',
  'na_hang_camping',
  'hao_nam_pier',
  'gam_river_bridge',
  'forested_eastern_island',
  'se_dam_viewpoint',
  'tay_homestead_west_1',
  'tay_homestead_west_3',
  'tay_homestead_south_1',
  'tay_homestead_south_3',
  'diem_cau_ca_fishing_spot',
]

function sampleCanopyPerchesDeterministically(world: NaHangWorldModel): CanopyPerchPoint[] {
  const rng = mulberry32(20260602)
  const perches: CanopyPerchPoint[] = []
  const speciesCycle: ReadonlyArray<SongbirdSpeciesId> = ['hoa_mi', 'chich_choe', 'chao_mao']

  const halfW = Math.max(120, (world.HALF_WORLD_W || 720) - 24)
  const halfD = Math.max(120, (world.HALF_WORLD_D || 560) - 24)

  const isEligibleForestCrown = (x: number, z: number): number => {
    if (Math.abs(x) > halfW || Math.abs(z) > halfD) return -1
    if (world.isReservoirWater(x, z) || world.isTailraceWater(x, z)) return -1
    const biome = world.biomeSampler.sampleBiome(x, z)
    return biome.forest > 0.42 ? biome.forest : -1
  }

  const isFarEnough = (x: number, z: number, minDistM: number): boolean => {
    const minD2 = minDistM * minDistM
    for (let i = 0; i < perches.length; i++) {
      const dx = perches[i].x - x
      const dz = perches[i].z - z
      if (dx * dx + dz * dz < minD2) return false
    }
    return true
  }

  const pushPerch = (x: number, z: number, forestDensity: number): void => {
    const crownOffsetM = 8.5 + rng() * 6.0 // Strictly [8.5..14.5]m above terrain
    const y = world.getTerrainHeight(x, z) + crownOffsetM
    const speciesIdx = (perches.length + Math.floor(rng() * 3)) % 3
    perches.push({
      x,
      y,
      z,
      species: speciesCycle[speciesIdx],
      pitchScale: 0.94 + rng() * 0.12,
      forestDensity,
    })
  }

  // Pass 1: Sample forested groves framing focal explorer corridors & Tày homesteads
  if (world.landmarks) {
    for (let lIdx = 0; lIdx < FOCAL_GROVE_LANDMARK_IDS.length; lIdx++) {
      if (perches.length >= 18) break
      const lm = world.landmarks[FOCAL_GROVE_LANDMARK_IDS[lIdx]]
      if (!lm) continue
      let addedNearLandmark = 0
      for (let r = 26; r <= 108 && addedNearLandmark < 2; r += 20) {
        const baseAng = rng() * Math.PI * 2
        for (let k = 0; k < 10 && addedNearLandmark < 2; k++) {
          const ang = baseAng + (k / 10) * Math.PI * 2
          const cx = lm.x + Math.cos(ang) * r
          const cz = lm.z + Math.sin(ang) * r
          const fScore = isEligibleForestCrown(cx, cz)
          if (fScore > 0.42 && isFarEnough(cx, cz, 28)) {
            pushPerch(cx, cz, fScore)
            addedNearLandmark++
            if (perches.length >= 18) break
          }
        }
      }
    }
  }

  // Pass 2: Deterministic R2 low-discrepancy valley-wide sweep up to TARGET_CANOPY_PERCH_COUNT (32)
  const alpha1 = 0.7548776662466927
  const alpha2 = 0.5698402909980532
  const spacingPasses = [34, 20, 10]
  for (let p = 0; p < spacingPasses.length && perches.length < TARGET_CANOPY_PERCH_COUNT; p++) {
    const minSpacing = spacingPasses[p]
    const maxCandidates = p === 0 ? 900 : 500
    for (let i = 0; i < maxCandidates && perches.length < TARGET_CANOPY_PERCH_COUNT; i++) {
      const u = (0.5 + (i + p * 313) * alpha1) % 1.0
      const v = (0.5 + (i + p * 313) * alpha2) % 1.0
      const cx = (u * 2.0 - 1.0) * halfW
      const cz = (v * 2.0 - 1.0) * halfD
      const fScore = isEligibleForestCrown(cx, cz)
      if (fScore > 0.42 && isFarEnough(cx, cz, minSpacing)) {
        pushPerch(cx, cz, fScore)
      }
    }
    if (perches.length >= MIN_CANOPY_PERCH_COUNT) break
  }

  if (perches.length > MAX_CANOPY_PERCH_COUNT) {
    perches.length = MAX_CANOPY_PERCH_COUNT
  }
  return perches
}

function resolveCoveMarginAnchor(
  world: NaHangWorldModel,
  hintX: number,
  hintZ: number,
  waterY: number,
  isWaterFn: (x: number, z: number) => boolean,
): { x: number; y: number; z: number; waterY: number } {
  for (let r = 8; r <= 44; r += 6) {
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2
      const sx = hintX + Math.cos(ang) * r
      const sz = hintZ + Math.sin(ang) * r
      if (!isWaterFn(sx, sz)) {
        const nearWater =
          isWaterFn(sx + 7, sz) ||
          isWaterFn(sx - 7, sz) ||
          isWaterFn(sx, sz + 7) ||
          isWaterFn(sx, sz - 7)
        if (nearWater) {
          const groundY = Math.max(waterY, world.getTerrainHeight(sx, sz))
          return { x: sx, y: groundY + 1.5, z: sz, waterY }
        }
      }
    }
  }
  const fallbackY = Math.max(waterY, world.getTerrainHeight(hintX, hintZ))
  return { x: hintX, y: fallbackY + 1.5, z: hintZ, waterY }
}

// ============================================================================
// Diurnal & Weather Bio-Acoustic Modifiers
// ============================================================================
function computeSongbirdRateMultiplier(
  diurnal: DiurnalPresetId,
  weather: NaHangWeatherId,
  rainIntensity: number,
): number {
  if (diurnal === 'night') return 0
  if (weather === 'monsoon_storm') return 0

  let diurnalMult = 1.0
  if (diurnal === 'dawn') diurnalMult = 1.6
  else if (diurnal === 'day') diurnalMult = 1.0
  else if (diurnal === 'golden_sunset') diurnalMult = 0.54

  let weatherMult = 1.0
  if (weather === 'tropical_rain') {
    weatherMult = rainIntensity > 0.72 ? 0 : 0.12
  } else if (weather === 'sun_shower_rainbow') {
    weatherMult = 0.78
  } else if (weather === 'morning_valley_mist') {
    weatherMult = 0.9
  }

  return diurnalMult * weatherMult * clamp(1.0 - rainIntensity * 1.15, 0, 1)
}

function computeDaytimeDryActivity(
  diurnal: DiurnalPresetId,
  nocturnalFactor: number,
  weather: NaHangWeatherId,
  rainIntensity: number,
): number {
  if (diurnal === 'night' || weather === 'monsoon_storm') return 0
  const baseDiurnal =
    diurnal === 'day' ? 1.0 : diurnal === 'golden_sunset' ? 0.76 : diurnal === 'dawn' ? 0.56 : 0.0
  const weatherScale =
    weather === 'tropical_rain'
      ? 0.04
      : weather === 'sun_shower_rainbow'
        ? 0.42
        : weather === 'morning_valley_mist'
          ? 0.72
          : 1.0
  const daylightBlend = clamp(1.0 - nocturnalFactor * 1.18, 0, 1)
  const dryBlend = clamp(1.0 - rainIntensity * 1.45, 0, 1)
  return baseDiurnal * weatherScale * daylightBlend * dryBlend
}

// ============================================================================
// Main Specialist Factory: `createFaunaSpatialAudio`
// ============================================================================
export function createFaunaSpatialAudio(
  deps: SpecialistWorldInitDeps,
): SpatialAudioSpecialistModule {
  const { ctx, pool, assetBank, world, placedStructures, kineticEntities } = deps
  const sharedBuffers = pool.sharedBuffers
  const rng = mulberry32(20261118)

  let disposed = false
  const managedLoops: ManagedAssetLoopHandle[] = []

  // --------------------------------------------------------------------------
  // Pre-Allocated Cleanup Ring & Zero-GC Scratch Structs
  // --------------------------------------------------------------------------
  const cleanupRing: TrackedOneShotCleanup[] = []
  for (let i = 0; i < ONE_SHOT_CLEANUP_RING_SIZE; i++) {
    cleanupRing.push({ source: null, outGain: null, endTime: 0 })
  }
  let cleanupCursor = 0

  const registerOneShotCleanup = (
    primarySource: AudioScheduledSourceNode,
    outGain: GainNode,
    endTime: number,
    now: number,
  ): void => {
    const slot = cleanupRing[cleanupCursor]
    cleanupCursor = (cleanupCursor + 1) % ONE_SHOT_CLEANUP_RING_SIZE
    if (slot.outGain && slot.endTime <= now) {
      try {
        slot.outGain.disconnect()
      } catch {
        // Ignore already disconnected
      }
      slot.outGain = null
      slot.source = null
    }
    slot.source = primarySource
    slot.outGain = outGain
    slot.endTime = endTime
    primarySource.onended = () => {
      try {
        outGain.disconnect()
      } catch {
        // Ignore already disconnected
      }
      if (slot.outGain === outGain) {
        slot.outGain = null
        slot.source = null
      }
    }
  }

  // Reusable zero-GC option structs for `acquireOneShotSlot` & `assetBank.playOneShot`
  const canopySlotOpts: ReusableSlotOptions = {
    refDistance: 14,
    maxDistance: 260,
    rolloffFactor: 1.12,
    enableOcclusion: true,
    gainScale: 1.0,
  }
  const owlSlotOpts: ReusableSlotOptions = {
    refDistance: 16,
    maxDistance: 260,
    rolloffFactor: 1.05,
    enableOcclusion: true,
    gainScale: 1.0,
  }
  const soaringCallOpts: ReusableSlotOptions = {
    refDistance: 16,
    maxDistance: 165,
    rolloffFactor: 1.08,
    enableOcclusion: true,
    gainScale: 1.0,
  }
  const soaringFlapOpts: ReusableSlotOptions = {
    refDistance: 9.5,
    maxDistance: 62,
    rolloffFactor: 1.18,
    enableOcclusion: false,
    gainScale: 1.0,
  }
  const duckSlotOpts: ReusableSlotOptions = {
    refDistance: 8.5,
    maxDistance: 125,
    rolloffFactor: 1.18,
    enableOcclusion: true,
    gainScale: 1.0,
  }
  const roosterSlotOpts: ReusableSlotOptions = {
    refDistance: 14,
    maxDistance: 240,
    rolloffFactor: 1.08,
    enableOcclusion: true,
    gainScale: 1.0,
  }
  const henSlotOpts: ReusableSlotOptions = {
    refDistance: 6.5,
    maxDistance: 95,
    rolloffFactor: 1.22,
    enableOcclusion: true,
    gainScale: 1.0,
  }
  const splashSlotOpts: ReusableSlotOptions = {
    refDistance: 7.5,
    maxDistance: 105,
    rolloffFactor: 1.2,
    enableOcclusion: true,
    gainScale: 1.0,
  }
  const buffaloSlotOpts: ReusableSlotOptions = {
    refDistance: 9.5,
    maxDistance: 145,
    rolloffFactor: 1.14,
    enableOcclusion: true,
    gainScale: 1.0,
  }
  const dogSlotOpts: ReusableSlotOptions = {
    refDistance: 10.5,
    maxDistance: 130,
    rolloffFactor: 1.15,
    enableOcclusion: true,
    gainScale: 1.0,
  }
  const frogSlotOpts: ReusableSlotOptions = {
    refDistance: 11,
    maxDistance: 185,
    rolloffFactor: 1.12,
    enableOcclusion: true,
    gainScale: 1.0,
  }

  const reusableAssetShotOpts: ReusableAssetShotOptions = {
    assetId: '',
    destination: pool.spatialDestination,
    startTime: 0,
    gain: 0.45,
    playbackRate: 1.0,
  }

  /**
   * Triggers a decoded `.ogg` one-shot buffer into `slot.input` with zero heap allocations.
   */
  const triggerDecodedAssetOneShot = (
    assetId: string,
    slot: OneShotSpatialSlot,
    gain: number,
    playbackRate: number,
  ): boolean => {
    if (!assetBank) return false
    reusableAssetShotOpts.assetId = assetId
    reusableAssetShotOpts.destination = slot.input
    reusableAssetShotOpts.startTime = slot.startTime
    reusableAssetShotOpts.gain = gain
    reusableAssetShotOpts.playbackRate = playbackRate
    return assetBank.playOneShot(reusableAssetShotOpts) !== null
  }

  /**
   * Returns a natural `±6%` pitch multiplier `[0.94..1.06]`.
   */
  const nextNaturalPitchVariation = (): number => 0.94 + rng() * 0.12

  const scratchPos: Vec3Mut = { x: 0, y: 0, z: 0 }

  // --------------------------------------------------------------------------
  // 1. Sample 28–36 Forest Canopy Perches
  // --------------------------------------------------------------------------
  const canopyPerches = sampleCanopyPerchesDeterministically(world)
  const candidatePerchIndices = new Int32Array(Math.max(1, canopyPerches.length))
  let lastCanopyPerchIdx = -1

  // --------------------------------------------------------------------------
  // 2. Pre-Allocate Soaring Bird Velocity & Procedural Fallback Wingbeat Voice
  // --------------------------------------------------------------------------
  const maxBirds = Math.max(1, kineticEntities.soaringBirds.length)
  const birdPrevX = new Float32Array(maxBirds)
  const birdPrevY = new Float32Array(maxBirds)
  const birdPrevZ = new Float32Array(maxBirds)
  const birdHasPrev = new Uint8Array(maxBirds)

  const buildSoaringWingbeatVoice = (): SoaringWingbeatNodeSet => {
    const voice = pool.acquireContinuousVoice({
      id: 'fauna_soaring_wingbeat',
      category: 'fauna',
      refDistance: 9.5,
      maxDistance: 62,
      rolloffFactor: 1.18,
      enableOcclusion: false,
    })

    const noiseSource = ctx.createBufferSource()
    noiseSource.buffer = sharedBuffers.pinkNoise
    noiseSource.loop = true

    const primaryBandpass = ctx.createBiquadFilter()
    primaryBandpass.type = 'bandpass'
    primaryBandpass.frequency.value = 540
    primaryBandpass.Q.value = 1.3

    const tipBandpass = ctx.createBiquadFilter()
    tipBandpass.type = 'bandpass'
    tipBandpass.frequency.value = 790
    tipBandpass.Q.value = 2.1

    const primaryGain = ctx.createGain()
    primaryGain.gain.value = 0.68
    const tipGain = ctx.createGain()
    tipGain.gain.value = 0.32

    noiseSource.connect(primaryBandpass)
    noiseSource.connect(tipBandpass)
    primaryBandpass.connect(primaryGain)
    tipBandpass.connect(tipGain)
    primaryGain.connect(voice.input)
    tipGain.connect(voice.input)

    const bufDur = Math.max(0.5, sharedBuffers.pinkNoise.duration || 4.0)
    noiseSource.start(ctx.currentTime, 0.63 % bufDur)
    voice.updatePoseAndGain(0, 120, 0, 0, ctx.currentTime, 1200)

    return {
      voice,
      noiseSource,
      primaryBandpass,
      tipBandpass,
      disconnectables: [noiseSource, primaryBandpass, tipBandpass, primaryGain, tipGain],
    }
  }

  const soaringWingbeat = buildSoaringWingbeatVoice()

  // Pre-allocate buffalo previous XZ tracking for stride-sensitive cowbell cadence
  const maxBuffaloes = Math.max(1, kineticEntities.buffaloes.length)
  const bufPrevX = new Float32Array(maxBuffaloes)
  const bufPrevZ = new Float32Array(maxBuffaloes)
  const bufHasPrev = new Uint8Array(maxBuffaloes)

  // --------------------------------------------------------------------------
  // 3. Build Wild Forest Honeybee Hive Continuous Voices (`beehive_hum_loop`)
  // --------------------------------------------------------------------------
  const beehiveSets: BeehiveVoiceNodeSet[] = []
  const beehiveStructures = placedStructures.filter((s) => s.id.includes('forest_bees'))

  for (let i = 0; i < beehiveStructures.length; i++) {
    const st = beehiveStructures[i]
    const hiveX = st.worldX
    const hiveY = st.worldY + 1.15
    const hiveZ = st.worldZ
    const voice = pool.acquireContinuousVoice({
      id: `fauna_beehive_${st.id}`,
      category: 'fauna',
      refDistance: 4.5,
      maxDistance: 48,
      rolloffFactor: 1.22,
      enableOcclusion: true,
    })

    // Procedural synth routed through `fallbackGainNode` -> hot-swapped out once `beehive_hum_loop` decodes
    const fallbackGainNode = ctx.createGain()
    fallbackGainNode.gain.value = 1.0
    fallbackGainNode.connect(voice.input)

    const baseFreqs = [192 + i * 1.2, 199 - i * 0.8, 207 + i * 1.5]
    const swarmBodyFilter = ctx.createBiquadFilter()
    swarmBodyFilter.type = 'bandpass'
    swarmBodyFilter.frequency.value = 395
    swarmBodyFilter.Q.value = 0.85

    const swarmCoreGain = ctx.createGain()
    swarmCoreGain.gain.value = 0.24

    const wanderLfo = ctx.createOscillator()
    wanderLfo.type = 'sine'
    wanderLfo.frequency.value = 0.37 + i * 0.19
    const wanderGain = ctx.createGain()
    wanderGain.gain.value = 3.4
    wanderLfo.connect(wanderGain)

    const oscs: OscillatorNode[] = [wanderLfo]
    const disconnectables: AudioNode[] = [
      fallbackGainNode,
      swarmBodyFilter,
      swarmCoreGain,
      wanderLfo,
      wanderGain,
    ]

    for (let k = 0; k < baseFreqs.length; k++) {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = baseFreqs[k]
      const oscGain = ctx.createGain()
      oscGain.gain.value = k === 1 ? 0.38 : 0.31
      connectToParam(wanderGain, osc.frequency)
      osc.connect(oscGain)
      oscGain.connect(swarmBodyFilter)
      osc.start(ctx.currentTime)
      oscs.push(osc)
      disconnectables.push(osc, oscGain)
    }
    wanderLfo.start(ctx.currentTime)
    swarmBodyFilter.connect(swarmCoreGain)
    swarmCoreGain.connect(fallbackGainNode)

    const wingNoise = ctx.createBufferSource()
    wingNoise.buffer = sharedBuffers.pinkNoise
    wingNoise.loop = true

    const wingBp = ctx.createBiquadFilter()
    wingBp.type = 'bandpass'
    wingBp.frequency.value = 960 + i * 45
    wingBp.Q.value = 1.18

    const wingGain = ctx.createGain()
    wingGain.gain.value = 0.19

    const shimmerLfo = ctx.createOscillator()
    shimmerLfo.type = 'sine'
    shimmerLfo.frequency.value = 26.5 + i * 3.1
    const shimmerDepth = ctx.createGain()
    shimmerDepth.gain.value = 0.055
    shimmerLfo.connect(shimmerDepth)
    connectToParam(shimmerDepth, wingGain.gain)
    shimmerLfo.start(ctx.currentTime)
    oscs.push(shimmerLfo)

    wingNoise.connect(wingBp)
    wingBp.connect(wingGain)
    wingGain.connect(fallbackGainNode)

    const bufDur = Math.max(0.5, sharedBuffers.pinkNoise.duration || 4.0)
    wingNoise.start(ctx.currentTime, (1.13 + i * 1.58) % bufDur)
    disconnectables.push(wingNoise, wingBp, wingGain, shimmerLfo, shimmerDepth)

    const loopHandle =
      assetBank?.bindManagedLoop({
        assetId: 'beehive_hum_loop',
        destination: voice.input,
        fallbackGainNode,
        fallbackSources: [...oscs, wingNoise],
        offsetRatio: (0.17 + i * 0.41) % 1.0,
        playbackRate: 0.97 + i * 0.05,
        trimGain: 0.72,
      }) ?? null
    if (loopHandle) {
      managedLoops.push(loopHandle)
    }

    voice.updatePoseAndGain(hiveX, hiveY, hiveZ, 0, ctx.currentTime, 3800)

    beehiveSets.push({
      id: st.id,
      x: hiveX,
      y: hiveY,
      z: hiveZ,
      phaseSeed: i * 2.35 + 0.7,
      voice,
      loopHandle,
      oscillators: oscs,
      noiseSource: wingNoise,
      disconnectables,
    })
  }

  // --------------------------------------------------------------------------
  // 4. Build 3 Dusk & Nocturnal Cove Ecology Emitters (`cicada_dusk_loop` + `cricket_frog_night_loop`)
  // --------------------------------------------------------------------------
  const cafeLm = world.landmarks?.la_ca_quan_cafe
  const campLm = world.landmarks?.na_hang_camping
  const pierLm = world.landmarks?.hao_nam_pier

  const coveSpecs = [
    {
      id: 'la_ca_quan_shore',
      anchor: resolveCoveMarginAnchor(
        world,
        (cafeLm?.x ?? -565) - 12,
        (cafeLm?.z ?? 235) - 8,
        world.TAILRACE_WATER_Y,
        (x, z) => world.isTailraceWater(x, z),
      ),
      cicadaCenterHz: 4380,
      cricketCenterHz: 4220,
      offsetSec: 0.23,
    },
    {
      id: 'na_hang_camping_meadow',
      anchor: resolveCoveMarginAnchor(
        world,
        (campLm?.x ?? -590) - 10,
        (campLm?.z ?? 455) + 10,
        world.TAILRACE_WATER_Y,
        (x, z) => world.isTailraceWater(x, z),
      ),
      cicadaCenterHz: 4540,
      cricketCenterHz: 4250,
      offsetSec: 1.51,
    },
    {
      id: 'hao_nam_pier_cove',
      anchor: resolveCoveMarginAnchor(
        world,
        (pierLm?.x ?? 210) + 12,
        (pierLm?.z ?? -145) + 10,
        world.RESERVOIR_WATER_Y,
        (x, z) => world.isReservoirWater(x, z),
      ),
      cicadaCenterHz: 4690,
      cricketCenterHz: 4285,
      offsetSec: 2.87,
    },
  ]

  const coveEcologySets: CoveEcologyNodeSet[] = []
  for (let i = 0; i < coveSpecs.length; i++) {
    const spec = coveSpecs[i]
    const voice = pool.acquireContinuousVoice({
      id: `fauna_cove_ecology_${spec.id}`,
      category: 'fauna',
      refDistance: 18,
      maxDistance: 245,
      rolloffFactor: 1.05,
      enableOcclusion: true,
    })

    const oscs: OscillatorNode[] = []
    const noiseSources: AudioBufferSourceNode[] = []
    const disconnectables: AudioNode[] = []

    // Procedural fallback gain nodes — smoothly muted once gapless .ogg loops decode
    const cicadaFallbackGain = ctx.createGain()
    cicadaFallbackGain.gain.value = 1.0
    cicadaFallbackGain.connect(voice.input)

    const cricketFallbackGain = ctx.createGain()
    cricketFallbackGain.gain.value = 1.0
    cricketFallbackGain.connect(voice.input)

    // Sub-layer A: Tropical Valley Cicadas (3.9–5.1 kHz rhythmic AM tymbal shimmer)
    const cicadaNoise = ctx.createBufferSource()
    cicadaNoise.buffer = sharedBuffers.pinkNoise
    cicadaNoise.loop = true
    noiseSources.push(cicadaNoise)

    const cicadaTymbalOsc = ctx.createOscillator()
    cicadaTymbalOsc.type = 'sine'
    cicadaTymbalOsc.frequency.value = spec.cicadaCenterHz
    const cicadaFmOsc = ctx.createOscillator()
    cicadaFmOsc.type = 'sine'
    cicadaFmOsc.frequency.value = 132 + i * 9
    const cicadaFmGain = ctx.createGain()
    cicadaFmGain.gain.value = 260
    cicadaFmOsc.connect(cicadaFmGain)
    connectToParam(cicadaFmGain, cicadaTymbalOsc.frequency)

    const cicadaToneGain = ctx.createGain()
    cicadaToneGain.gain.value = 0.085
    cicadaTymbalOsc.connect(cicadaToneGain)

    const cicadaBp = ctx.createBiquadFilter()
    cicadaBp.type = 'bandpass'
    cicadaBp.frequency.value = spec.cicadaCenterHz
    cicadaBp.Q.value = 3.6

    const cicadaPulseGain = ctx.createGain()
    cicadaPulseGain.gain.value = 0.22
    const cicadaPulseLfo = ctx.createOscillator()
    cicadaPulseLfo.type = 'sine'
    cicadaPulseLfo.frequency.value = 11.4 + i * 0.85
    const cicadaPulseDepth = ctx.createGain()
    cicadaPulseDepth.gain.value = 0.11
    cicadaPulseLfo.connect(cicadaPulseDepth)
    connectToParam(cicadaPulseDepth, cicadaPulseGain.gain)

    const cicadaOutGain = ctx.createGain()
    cicadaOutGain.gain.value = 0.0001

    cicadaNoise.connect(cicadaBp)
    cicadaToneGain.connect(cicadaBp)
    cicadaBp.connect(cicadaPulseGain)
    cicadaPulseGain.connect(cicadaOutGain)
    cicadaOutGain.connect(cicadaFallbackGain)

    // Sub-layer B: Crystalline Bamboo Crickets (4.25 kHz pulsed stridulation trill)
    const cricketCarrier = ctx.createOscillator()
    cricketCarrier.type = 'sine'
    cricketCarrier.frequency.value = spec.cricketCenterHz

    const cricketToothMod = ctx.createOscillator()
    cricketToothMod.type = 'sine'
    cricketToothMod.frequency.value = 56 + i * 3.5
    const cricketToothGain = ctx.createGain()
    cricketToothGain.gain.value = 88
    cricketToothMod.connect(cricketToothGain)
    connectToParam(cricketToothGain, cricketCarrier.frequency)

    const cricketBp = ctx.createBiquadFilter()
    cricketBp.type = 'bandpass'
    cricketBp.frequency.value = spec.cricketCenterHz
    cricketBp.Q.value = 6.2

    const cricketTrillGain = ctx.createGain()
    cricketTrillGain.gain.value = 0.14
    const cricketTrillLfo = ctx.createOscillator()
    cricketTrillLfo.type = 'sine'
    cricketTrillLfo.frequency.value = 15.6 + i * 0.9
    const cricketTrillDepth = ctx.createGain()
    cricketTrillDepth.gain.value = 0.11
    cricketTrillLfo.connect(cricketTrillDepth)
    connectToParam(cricketTrillDepth, cricketTrillGain.gain)

    const cricketOutGain = ctx.createGain()
    cricketOutGain.gain.value = 0.0001

    cricketCarrier.connect(cricketBp)
    cricketBp.connect(cricketTrillGain)
    cricketTrillGain.connect(cricketOutGain)
    cricketOutGain.connect(cricketFallbackGain)

    const bufDur = Math.max(0.5, sharedBuffers.pinkNoise.duration || 4.0)
    const tNow = ctx.currentTime
    cicadaNoise.start(tNow, spec.offsetSec % bufDur)
    cicadaTymbalOsc.start(tNow)
    cicadaFmOsc.start(tNow)
    cicadaPulseLfo.start(tNow)
    cricketCarrier.start(tNow)
    cricketToothMod.start(tNow)
    cricketTrillLfo.start(tNow)

    // Bind gapless .ogg dusk cicada & night cricket-frog chorus loops directly into `voice.input`
    const cicadaLoop =
      assetBank?.bindManagedLoop({
        assetId: 'cicada_dusk_loop',
        destination: voice.input,
        fallbackGainNode: cicadaFallbackGain,
        fallbackSources: [cicadaNoise, cicadaTymbalOsc, cicadaFmOsc, cicadaPulseLfo],
        offsetRatio: (0.13 + i * 0.31) % 1.0,
        playbackRate: 0.96 + i * 0.04,
        trimGain: 0.0001,
      }) ?? null

    const cricketFrogLoop =
      assetBank?.bindManagedLoop({
        assetId: 'cricket_frog_night_loop',
        destination: voice.input,
        fallbackGainNode: cricketFallbackGain,
        fallbackSources: [cricketCarrier, cricketToothMod, cricketTrillLfo],
        offsetRatio: (0.29 + i * 0.37) % 1.0,
        playbackRate: 0.97 + i * 0.03,
        trimGain: 0.0001,
      }) ?? null

    if (cicadaLoop) managedLoops.push(cicadaLoop)
    if (cricketFrogLoop) managedLoops.push(cricketFrogLoop)

    oscs.push(
      cicadaTymbalOsc,
      cicadaFmOsc,
      cicadaPulseLfo,
      cricketCarrier,
      cricketToothMod,
      cricketTrillLfo,
    )
    disconnectables.push(
      cicadaFallbackGain,
      cricketFallbackGain,
      cicadaNoise,
      cicadaTymbalOsc,
      cicadaFmOsc,
      cicadaFmGain,
      cicadaToneGain,
      cicadaBp,
      cicadaPulseGain,
      cicadaPulseLfo,
      cicadaPulseDepth,
      cicadaOutGain,
      cricketCarrier,
      cricketToothMod,
      cricketToothGain,
      cricketBp,
      cricketTrillGain,
      cricketTrillLfo,
      cricketTrillDepth,
      cricketOutGain,
    )

    voice.updatePoseAndGain(spec.anchor.x, spec.anchor.y, spec.anchor.z, 0, tNow, 8200)

    coveEcologySets.push({
      id: spec.id,
      x: spec.anchor.x,
      y: spec.anchor.y,
      z: spec.anchor.z,
      waterY: spec.anchor.waterY,
      phaseSeed: i * 2.09 + 0.4,
      voice,
      cicadaOutGain,
      cricketOutGain,
      cicadaLoop,
      cricketFrogLoop,
      oscillators: oscs,
      noiseSources,
      disconnectables,
    })
  }

  // ==========================================================================
  // Procedural Bio-Acoustic Fallback Synthesizers (Used Only When `.ogg` Null)
  // ==========================================================================

  const playHoaMiSong = (slot: OneShotSpatialSlot, pitchScale: number, phraseIdx: number): void => {
    const t0 = slot.startTime
    const notes = HOA_MI_PHRASES[phraseIdx % HOA_MI_PHRASES.length]

    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.22
    voiceOut.connect(slot.input)

    const formant1 = ctx.createBiquadFilter()
    formant1.type = 'bandpass'
    formant1.frequency.value = clamp(2820 * pitchScale, 2050, 4600)
    formant1.Q.value = 2.35

    const formant2 = ctx.createBiquadFilter()
    formant2.type = 'bandpass'
    formant2.frequency.value = clamp(3540 * pitchScale, 2400, 5100)
    formant2.Q.value = 3.1
    const formant2Gain = ctx.createGain()
    formant2Gain.gain.value = 0.42

    const syrinxEnv = ctx.createGain()
    paramSet(syrinxEnv.gain, 0.0001, t0)

    const carrier = ctx.createOscillator()
    carrier.type = 'sine'
    const modOsc = ctx.createOscillator()
    modOsc.type = 'sine'
    const modGain = ctx.createGain()
    paramSet(modGain.gain, 0.0001, t0)

    const vibOsc = ctx.createOscillator()
    vibOsc.type = 'sine'
    vibOsc.frequency.value = 6.2
    const vibGain = ctx.createGain()
    vibGain.gain.value = 24 * pitchScale

    modOsc.connect(modGain)
    connectToParam(modGain, carrier.frequency)
    vibOsc.connect(vibGain)
    connectToParam(vibGain, carrier.frequency)

    carrier.connect(syrinxEnv)
    syrinxEnv.connect(formant1)
    syrinxEnv.connect(formant2)
    formant1.connect(voiceOut)
    formant2.connect(formant2Gain)
    formant2Gain.connect(voiceOut)

    let cursor = t0 + 0.005
    for (let i = 0; i < notes.length; i++) {
      const [rawF0, rawF1, dur] = notes[i]
      const f0 = clamp(rawF0 * pitchScale, 2100, 3800)
      const f1 = clamp(rawF1 * pitchScale, 2100, 3800)
      const midF = Math.sqrt(f0 * f1)

      paramSet(carrier.frequency, f0, cursor)
      paramExp(carrier.frequency, midF, cursor + dur * 0.45)
      paramExp(carrier.frequency, f1, cursor + dur * 0.92)

      paramSet(modOsc.frequency, f0 * 2.0, cursor)
      paramExp(modOsc.frequency, f1 * 2.0, cursor + dur * 0.92)

      paramSet(modGain.gain, 85, cursor)
      paramLin(modGain.gain, 240, cursor + dur * 0.35)
      paramExp(modGain.gain, 70, cursor + dur * 0.92)

      const notePeak = i === Math.floor(notes.length * 0.5) ? 0.96 : 0.78
      paramSet(syrinxEnv.gain, 0.0002, cursor)
      paramLin(syrinxEnv.gain, notePeak, cursor + 0.018)
      paramLin(syrinxEnv.gain, notePeak * 0.76, cursor + dur * 0.72)
      paramExp(syrinxEnv.gain, 0.0002, cursor + dur)

      cursor += dur + 0.032
    }

    const stopAt = cursor + 0.025
    carrier.start(t0)
    modOsc.start(t0)
    vibOsc.start(t0)
    carrier.stop(stopAt)
    modOsc.stop(stopAt)
    vibOsc.stop(stopAt)
    registerOneShotCleanup(carrier, voiceOut, stopAt, t0)
  }

  const playChichChoeSong = (
    slot: OneShotSpatialSlot,
    pitchScale: number,
    phraseIdx: number,
  ): void => {
    const t0 = slot.startTime
    const syllables = CHICH_CHOE_PHRASES[phraseIdx % CHICH_CHOE_PHRASES.length]

    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.2
    voiceOut.connect(slot.input)

    const vocalBp = ctx.createBiquadFilter()
    vocalBp.type = 'bandpass'
    vocalBp.frequency.value = clamp(3880 * pitchScale, 2800, 5100)
    vocalBp.Q.value = 2.85

    const syrinxEnv = ctx.createGain()
    paramSet(syrinxEnv.gain, 0.0001, t0)

    const carrier = ctx.createOscillator()
    carrier.type = 'sine'
    const modOsc = ctx.createOscillator()
    modOsc.type = 'sine'
    const modGain = ctx.createGain()
    paramSet(modGain.gain, 0.0001, t0)

    modOsc.connect(modGain)
    connectToParam(modGain, carrier.frequency)
    carrier.connect(syrinxEnv)
    syrinxEnv.connect(vocalBp)
    vocalBp.connect(voiceOut)

    let cursor = t0 + 0.004
    for (let i = 0; i < syllables.length; i++) {
      const [rawF0, rawF1, dur, isTrill] = syllables[i]
      const f0 = clamp(rawF0 * pitchScale, 2800, 5100)
      const f1 = clamp(rawF1 * pitchScale, 2800, 5100)

      paramSet(carrier.frequency, f0, cursor)
      paramExp(carrier.frequency, f1, cursor + dur * 0.9)

      if (isTrill) {
        paramSet(modOsc.frequency, 48, cursor)
        paramLin(modOsc.frequency, 54, cursor + dur * 0.9)
        paramSet(modGain.gain, 420, cursor)
        paramExp(modGain.gain, 220, cursor + dur * 0.9)
      } else {
        paramSet(modOsc.frequency, f0 * 1.5, cursor)
        paramExp(modOsc.frequency, f1 * 1.5, cursor + dur * 0.9)
        paramSet(modGain.gain, 290, cursor)
        paramExp(modGain.gain, 95, cursor + dur * 0.9)
      }

      paramSet(syrinxEnv.gain, 0.0002, cursor)
      paramLin(syrinxEnv.gain, 0.92, cursor + 0.007)
      paramLin(syrinxEnv.gain, 0.68, cursor + dur * 0.65)
      paramExp(syrinxEnv.gain, 0.0002, cursor + dur)

      cursor += dur + 0.036
    }

    const stopAt = cursor + 0.02
    carrier.start(t0)
    modOsc.start(t0)
    carrier.stop(stopAt)
    modOsc.stop(stopAt)
    registerOneShotCleanup(carrier, voiceOut, stopAt, t0)
  }

  const playChaoMaoSong = (
    slot: OneShotSpatialSlot,
    pitchScale: number,
    phraseIdx: number,
  ): void => {
    const t0 = slot.startTime
    const notes = CHAO_MAO_PHRASES[phraseIdx % CHAO_MAO_PHRASES.length]

    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.21
    voiceOut.connect(slot.input)

    const vocalBp = ctx.createBiquadFilter()
    vocalBp.type = 'bandpass'
    vocalBp.frequency.value = clamp(3160 * pitchScale, 2300, 4150)
    vocalBp.Q.value = 2.55
    vocalBp.connect(voiceOut)

    const syrinxEnv = ctx.createGain()
    paramSet(syrinxEnv.gain, 0.0001, t0)

    const carrier = ctx.createOscillator()
    carrier.type = 'sine'
    const modOsc = ctx.createOscillator()
    modOsc.type = 'sine'
    const modGain = ctx.createGain()
    paramSet(modGain.gain, 0.0001, t0)

    modOsc.connect(modGain)
    connectToParam(modGain, carrier.frequency)
    carrier.connect(syrinxEnv)
    syrinxEnv.connect(vocalBp)

    const chiffSrc = ctx.createBufferSource()
    const chiffEnv = ctx.createGain()
    paramSet(chiffEnv.gain, 0.0001, t0)
    paramLin(chiffEnv.gain, 0.09, t0 + 0.006)
    paramExp(chiffEnv.gain, 0.0001, t0 + 0.028)
    chiffSrc.connect(chiffEnv)
    chiffEnv.connect(vocalBp)

    let cursor = t0 + 0.005
    for (let i = 0; i < notes.length; i++) {
      const [rawF0, rawF1, dur] = notes[i]
      const f0 = clamp(rawF0 * pitchScale, 2300, 4100)
      const f1 = clamp(rawF1 * pitchScale, 2300, 4100)

      paramSet(carrier.frequency, f0, cursor)
      if (i === notes.length - 1) {
        paramExp(carrier.frequency, f1, cursor + dur * 0.58)
        paramExp(carrier.frequency, clamp(f1 * 1.13, 2300, 4100), cursor + dur * 0.94)
      } else {
        paramExp(carrier.frequency, f1, cursor + dur * 0.92)
      }

      paramSet(modOsc.frequency, f0 * 1.98, cursor)
      paramExp(modOsc.frequency, f1 * 1.98, cursor + dur * 0.92)
      paramSet(modGain.gain, 210, cursor)
      paramExp(modGain.gain, 85, cursor + dur * 0.92)

      paramSet(syrinxEnv.gain, 0.0002, cursor)
      paramLin(syrinxEnv.gain, 0.9, cursor + 0.01)
      paramLin(syrinxEnv.gain, 0.72, cursor + dur * 0.68)
      paramExp(syrinxEnv.gain, 0.0002, cursor + dur)

      cursor += dur + 0.028
    }

    const stopAt = cursor + 0.025
    startNoiseSlice(chiffSrc, sharedBuffers.pinkNoise, t0, phraseIdx * 0.73, 0.05)
    carrier.start(t0)
    modOsc.start(t0)
    carrier.stop(stopAt)
    modOsc.stop(stopAt)
    registerOneShotCleanup(carrier, voiceOut, stopAt, t0)
  }

  const playNocturnalOwlCall = (slot: OneShotSpatialSlot, pitchScale: number): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.2
    voiceOut.connect(slot.input)

    const throatBp = ctx.createBiquadFilter()
    throatBp.type = 'bandpass'
    throatBp.frequency.value = 450 * pitchScale
    throatBp.Q.value = 3.8
    throatBp.connect(voiceOut)

    const env = ctx.createGain()
    paramSet(env.gain, 0.0001, t0)

    const carrier = ctx.createOscillator()
    carrier.type = 'sine'
    const modOsc = ctx.createOscillator()
    modOsc.type = 'sine'
    const modGain = ctx.createGain()
    modGain.gain.value = 22

    modOsc.connect(modGain)
    connectToParam(modGain, carrier.frequency)
    carrier.connect(env)
    env.connect(throatBp)

    const breathSrc = ctx.createBufferSource()
    const breathGain = ctx.createGain()
    breathGain.gain.value = 0.14
    breathSrc.connect(breathGain)
    breathGain.connect(env)

    const c1 = t0 + 0.008
    paramSet(carrier.frequency, 480 * pitchScale, c1)
    paramExp(carrier.frequency, 414 * pitchScale, c1 + 0.34)
    paramSet(modOsc.frequency, 480 * pitchScale, c1)
    paramExp(modOsc.frequency, 414 * pitchScale, c1 + 0.34)
    paramSet(env.gain, 0.0002, c1)
    paramLin(env.gain, 0.85, c1 + 0.045)
    paramExp(env.gain, 0.0002, c1 + 0.36)

    const c2 = c1 + 0.56
    paramSet(carrier.frequency, 472 * pitchScale, c2)
    paramExp(carrier.frequency, 410 * pitchScale, c2 + 0.44)
    paramSet(modOsc.frequency, 472 * pitchScale, c2)
    paramExp(modOsc.frequency, 410 * pitchScale, c2 + 0.44)
    paramSet(env.gain, 0.0002, c2)
    paramLin(env.gain, 0.72, c2 + 0.05)
    paramExp(env.gain, 0.0001, c2 + 0.46)

    const stopAt = c2 + 0.49
    startNoiseSlice(breathSrc, sharedBuffers.pinkNoise, t0, 0.31, 1.08)
    carrier.start(t0)
    modOsc.start(t0)
    carrier.stop(stopAt)
    modOsc.stop(stopAt)
    registerOneShotCleanup(carrier, voiceOut, stopAt, t0)
  }

  const playSoaringEgretContactCall = (slot: OneShotSpatialSlot, doppler: number): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.2
    voiceOut.connect(slot.input)

    const f1 = ctx.createBiquadFilter()
    f1.type = 'bandpass'
    f1.frequency.value = clamp(890 * doppler, 500, 1800)
    f1.Q.value = 3.4

    const f2 = ctx.createBiquadFilter()
    f2.type = 'bandpass'
    f2.frequency.value = clamp(2160 * doppler, 1200, 3800)
    f2.Q.value = 4.1
    const f2Gain = ctx.createGain()
    f2Gain.gain.value = 0.55

    const env = ctx.createGain()
    paramSet(env.gain, 0.0001, t0)
    paramLin(env.gain, 0.88, t0 + 0.022)
    paramLin(env.gain, 0.58, t0 + 0.14)
    paramExp(env.gain, 0.0001, t0 + 0.33)

    const carrier = ctx.createOscillator()
    carrier.type = 'sine'
    paramSet(carrier.frequency, 935 * doppler, t0)
    paramExp(carrier.frequency, 745 * doppler, t0 + 0.16)
    paramExp(carrier.frequency, 665 * doppler, t0 + 0.32)

    const reedMod = ctx.createOscillator()
    reedMod.type = 'sine'
    paramSet(reedMod.frequency, 192 * doppler, t0)
    paramExp(reedMod.frequency, 158 * doppler, t0 + 0.32)
    const reedGain = ctx.createGain()
    paramSet(reedGain.gain, 255 * doppler, t0)
    paramExp(reedGain.gain, 95 * doppler, t0 + 0.32)

    const airNoise = ctx.createBufferSource()
    const airGain = ctx.createGain()
    airGain.gain.value = 0.24

    reedMod.connect(reedGain)
    connectToParam(reedGain, carrier.frequency)
    carrier.connect(env)
    airNoise.connect(airGain)
    airGain.connect(env)

    env.connect(f1)
    env.connect(f2)
    f1.connect(voiceOut)
    f2.connect(f2Gain)
    f2Gain.connect(voiceOut)

    const stopAt = t0 + 0.35
    startNoiseSlice(airNoise, sharedBuffers.pinkNoise, t0, 0.91, 0.35)
    carrier.start(t0)
    reedMod.start(t0)
    carrier.stop(stopAt)
    reedMod.stop(stopAt)
    registerOneShotCleanup(carrier, voiceOut, stopAt, t0)
  }

  const playStreamDuckQuackAndPaddle = (slot: OneShotSpatialSlot, pitchScale: number): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.21
    voiceOut.connect(slot.input)

    const f1 = ctx.createBiquadFilter()
    f1.type = 'bandpass'
    f1.frequency.value = 620 * pitchScale
    f1.Q.value = 4.6

    const f2 = ctx.createBiquadFilter()
    f2.type = 'bandpass'
    f2.frequency.value = 1480 * pitchScale
    f2.Q.value = 5.4
    const f2Gain = ctx.createGain()
    f2Gain.gain.value = 0.78

    const quackEnv = ctx.createGain()
    paramSet(quackEnv.gain, 0.0001, t0)

    const glottal1 = ctx.createOscillator()
    glottal1.type = 'triangle'
    const glottal2 = ctx.createOscillator()
    glottal2.type = 'sine'
    const glottalMod = ctx.createOscillator()
    glottalMod.type = 'sine'
    const glottalModGain = ctx.createGain()
    glottalModGain.gain.value = 240 * pitchScale

    glottalMod.connect(glottalModGain)
    connectToParam(glottalModGain, glottal1.frequency)
    connectToParam(glottalModGain, glottal2.frequency)

    const g2Mix = ctx.createGain()
    g2Mix.gain.value = 0.55
    glottal1.connect(quackEnv)
    glottal2.connect(g2Mix)
    g2Mix.connect(quackEnv)

    const nasalAir = ctx.createBufferSource()
    const nasalAirGain = ctx.createGain()
    nasalAirGain.gain.value = 0.18
    nasalAir.connect(nasalAirGain)
    nasalAirGain.connect(quackEnv)

    quackEnv.connect(f1)
    quackEnv.connect(f2)
    f1.connect(voiceOut)
    f2.connect(f2Gain)
    f2Gain.connect(voiceOut)

    for (let q = 0; q < 2; q++) {
      const qs = t0 + 0.006 + q * 0.205
      const qDur = q === 0 ? 0.135 : 0.165
      const baseF = (q === 0 ? 218 : 202) * pitchScale

      paramSet(glottal1.frequency, baseF, qs)
      paramExp(glottal1.frequency, baseF * 0.83, qs + qDur)
      paramSet(glottal2.frequency, baseF * 2.0, qs)
      paramExp(glottal2.frequency, baseF * 1.66, qs + qDur)
      paramSet(glottalMod.frequency, baseF, qs)
      paramExp(glottalMod.frequency, baseF * 0.83, qs + qDur)

      paramSet(f1.frequency, 645 * pitchScale, qs)
      paramExp(f1.frequency, 590 * pitchScale, qs + qDur)
      paramSet(f2.frequency, 1540 * pitchScale, qs)
      paramExp(f2.frequency, 1410 * pitchScale, qs + qDur)

      paramSet(quackEnv.gain, 0.0002, qs)
      paramLin(quackEnv.gain, q === 0 ? 0.92 : 0.82, qs + 0.014)
      paramExp(quackEnv.gain, 0.0002, qs + qDur)
    }

    const rippleSrc = ctx.createBufferSource()
    const rippleBp = ctx.createBiquadFilter()
    rippleBp.type = 'bandpass'
    rippleBp.frequency.value = 840
    rippleBp.Q.value = 1.65
    const rippleEnv = ctx.createGain()
    paramSet(rippleEnv.gain, 0.0001, t0)
    paramLin(rippleEnv.gain, 0.26, t0 + 0.14)
    paramLin(rippleEnv.gain, 0.12, t0 + 0.28)
    paramLin(rippleEnv.gain, 0.24, t0 + 0.38)
    paramExp(rippleEnv.gain, 0.0001, t0 + 0.56)

    rippleSrc.connect(rippleBp)
    rippleBp.connect(rippleEnv)
    rippleEnv.connect(voiceOut)

    const stopAt = t0 + 0.58
    startNoiseSlice(nasalAir, sharedBuffers.pinkNoise, t0, 0.42, 0.45)
    startNoiseSlice(rippleSrc, sharedBuffers.waterTextureNoise, t0, 1.18, 0.58)
    glottal1.start(t0)
    glottal2.start(t0)
    glottalMod.start(t0)
    glottal1.stop(stopAt)
    glottal2.stop(stopAt)
    glottalMod.stop(stopAt)
    registerOneShotCleanup(glottal1, voiceOut, stopAt, t0)
  }

  const playRoosterCrow = (slot: OneShotSpatialSlot, pitchScale: number): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.23
    voiceOut.connect(slot.input)

    const f1 = ctx.createBiquadFilter()
    f1.type = 'bandpass'
    f1.frequency.value = 830 * pitchScale
    f1.Q.value = 3.1

    const f2 = ctx.createBiquadFilter()
    f2.type = 'bandpass'
    f2.frequency.value = 1860 * pitchScale
    f2.Q.value = 3.8
    const f2Gain = ctx.createGain()
    f2Gain.gain.value = 0.65

    const f3 = ctx.createBiquadFilter()
    f3.type = 'bandpass'
    f3.frequency.value = 2890 * pitchScale
    f3.Q.value = 4.2
    const f3Gain = ctx.createGain()
    f3Gain.gain.value = 0.34

    const env = ctx.createGain()
    paramSet(env.gain, 0.0001, t0)

    const carrier = ctx.createOscillator()
    carrier.type = 'sine'
    const octHarm = ctx.createOscillator()
    octHarm.type = 'triangle'
    const octMix = ctx.createGain()
    octMix.gain.value = 0.45

    const syrinxMod = ctx.createOscillator()
    syrinxMod.type = 'sine'
    const syrinxModGain = ctx.createGain()
    syrinxModGain.gain.value = 290 * pitchScale

    const vibOsc = ctx.createOscillator()
    vibOsc.type = 'sine'
    vibOsc.frequency.value = 6.5
    const vibGain = ctx.createGain()
    vibGain.gain.value = 14 * pitchScale

    syrinxMod.connect(syrinxModGain)
    connectToParam(syrinxModGain, carrier.frequency)
    connectToParam(syrinxModGain, octHarm.frequency)
    vibOsc.connect(vibGain)
    connectToParam(vibGain, carrier.frequency)

    carrier.connect(env)
    octHarm.connect(octMix)
    octMix.connect(env)
    env.connect(f1)
    env.connect(f2)
    env.connect(f3)
    f1.connect(voiceOut)
    f2.connect(f2Gain)
    f2Gain.connect(voiceOut)
    f3.connect(f3Gain)
    f3Gain.connect(voiceOut)

    const syllables: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [520, 585, 0.006, 0.17, 0.68],
      [615, 780, 0.21, 0.2, 0.88],
      [785, 860, 0.44, 0.25, 1.0],
      [850, 640, 0.72, 0.56, 0.86],
    ]

    for (let i = 0; i < syllables.length; i++) {
      const [sHz, eHz, off, dur, pk] = syllables[i]
      const st = t0 + off
      paramSet(carrier.frequency, sHz * pitchScale, st)
      paramExp(carrier.frequency, eHz * pitchScale, st + dur)
      paramSet(octHarm.frequency, sHz * 2.0 * pitchScale, st)
      paramExp(octHarm.frequency, eHz * 2.0 * pitchScale, st + dur)
      paramSet(syrinxMod.frequency, sHz * pitchScale, st)
      paramExp(syrinxMod.frequency, eHz * pitchScale, st + dur)

      paramSet(env.gain, 0.0003, st)
      paramLin(env.gain, pk, st + 0.024)
      paramLin(env.gain, pk * 0.76, st + dur * 0.68)
      paramExp(env.gain, 0.0002, st + dur)
    }

    const stopAt = t0 + 1.32
    carrier.start(t0)
    octHarm.start(t0)
    syrinxMod.start(t0)
    vibOsc.start(t0)
    carrier.stop(stopAt)
    octHarm.stop(stopAt)
    syrinxMod.stop(stopAt)
    vibOsc.stop(stopAt)
    registerOneShotCleanup(carrier, voiceOut, stopAt, t0)
  }

  const playHenCluckBurst = (slot: OneShotSpatialSlot, count: number, pitchScale: number): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.19
    voiceOut.connect(slot.input)

    const f1 = ctx.createBiquadFilter()
    f1.type = 'bandpass'
    f1.frequency.value = 710 * pitchScale
    f1.Q.value = 3.5

    const f2 = ctx.createBiquadFilter()
    f2.type = 'bandpass'
    f2.frequency.value = 1510 * pitchScale
    f2.Q.value = 4.0
    const f2Gain = ctx.createGain()
    f2Gain.gain.value = 0.48

    const env = ctx.createGain()
    paramSet(env.gain, 0.0001, t0)

    const carrier = ctx.createOscillator()
    carrier.type = 'triangle'
    const modOsc = ctx.createOscillator()
    modOsc.type = 'sine'
    const modGain = ctx.createGain()
    modGain.gain.value = 145 * pitchScale

    modOsc.connect(modGain)
    connectToParam(modGain, carrier.frequency)
    carrier.connect(env)
    env.connect(f1)
    env.connect(f2)
    f1.connect(voiceOut)
    f2.connect(f2Gain)
    f2Gain.connect(voiceOut)

    let cursor = t0 + 0.005
    for (let i = 0; i < count; i++) {
      const dur = 0.052
      const peakF = (375 + (i % 2) * 28) * pitchScale
      paramSet(carrier.frequency, 265 * pitchScale, cursor)
      paramExp(carrier.frequency, peakF, cursor + 0.016)
      paramExp(carrier.frequency, 245 * pitchScale, cursor + dur)

      paramSet(modOsc.frequency, 410 * pitchScale, cursor)
      paramExp(modOsc.frequency, 280 * pitchScale, cursor + dur)

      paramSet(env.gain, 0.0002, cursor)
      paramLin(env.gain, 0.85, cursor + 0.006)
      paramExp(env.gain, 0.0002, cursor + dur)

      cursor += dur + 0.058 + (i % 2) * 0.018
    }

    const stopAt = cursor + 0.02
    carrier.start(t0)
    modOsc.start(t0)
    carrier.stop(stopAt)
    modOsc.stop(stopAt)
    registerOneShotCleanup(carrier, voiceOut, stopAt, t0)
  }

  const playWaterFaunaSplash = (slot: OneShotSpatialSlot, isFishTailSplash: boolean): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = isFishTailSplash ? 0.19 : 0.16
    voiceOut.connect(slot.input)

    const bubbleOsc = ctx.createOscillator()
    bubbleOsc.type = 'sine'
    const bubbleMod = ctx.createOscillator()
    bubbleMod.type = 'sine'
    bubbleMod.frequency.value = isFishTailSplash ? 520 : 680
    const bubbleModGain = ctx.createGain()
    bubbleModGain.gain.value = 65
    bubbleMod.connect(bubbleModGain)
    connectToParam(bubbleModGain, bubbleOsc.frequency)

    const bStart = isFishTailSplash ? 340 : 430
    const bEnd = isFishTailSplash ? 850 : 1090
    const bDur = isFishTailSplash ? 0.072 : 0.056
    paramSet(bubbleOsc.frequency, bStart, t0 + 0.005)
    paramExp(bubbleOsc.frequency, bEnd, t0 + 0.005 + bDur)

    const bubbleEnv = ctx.createGain()
    paramSet(bubbleEnv.gain, 0.0001, t0)
    paramLin(bubbleEnv.gain, 0.65, t0 + 0.009)
    paramExp(bubbleEnv.gain, 0.0001, t0 + 0.01 + bDur)
    bubbleOsc.connect(bubbleEnv)
    bubbleEnv.connect(voiceOut)

    const splashSrc = ctx.createBufferSource()
    const splashBp = ctx.createBiquadFilter()
    splashBp.type = 'bandpass'
    splashBp.frequency.value = isFishTailSplash ? 1280 : 1680
    splashBp.Q.value = isFishTailSplash ? 1.15 : 1.75

    const splashDur = isFishTailSplash ? 0.24 : 0.12
    const splashEnv = ctx.createGain()
    paramSet(splashEnv.gain, 0.0001, t0)
    paramLin(splashEnv.gain, isFishTailSplash ? 0.78 : 0.52, t0 + 0.012)
    paramExp(splashEnv.gain, 0.0001, t0 + splashDur)

    splashSrc.connect(splashBp)
    splashBp.connect(splashEnv)
    splashEnv.connect(voiceOut)

    const stopAt = t0 + splashDur + 0.03
    startNoiseSlice(
      splashSrc,
      sharedBuffers.waterTextureNoise,
      t0,
      isFishTailSplash ? 0.55 : 1.92,
      splashDur + 0.02,
    )
    bubbleOsc.start(t0)
    bubbleMod.start(t0)
    bubbleOsc.stop(stopAt)
    bubbleMod.stop(stopAt)
    registerOneShotCleanup(bubbleOsc, voiceOut, stopAt, t0)
  }

  const playBuffaloModalBell = (slot: OneShotSpatialSlot, bellPitchScale: number): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.21
    voiceOut.connect(slot.input)

    const modalPartials: ReadonlyArray<readonly [number, number, number]> = [
      [690 * bellPitchScale, 0.44, 0.72],
      [1145 * bellPitchScale, 0.27, 0.46],
      [1720 * bellPitchScale, 0.15, 0.26],
    ]

    let primaryOsc: OscillatorNode | null = null
    const stopAt = t0 + 0.54

    for (let m = 0; m < modalPartials.length; m++) {
      const [freq, decay, relGain] = modalPartials[m]
      const osc = ctx.createOscillator()
      osc.type = m === 0 ? 'triangle' : 'sine'
      osc.frequency.value = freq

      const pEnv = ctx.createGain()
      paramSet(pEnv.gain, 0.0001, t0)
      paramLin(pEnv.gain, relGain, t0 + 0.005)
      paramExp(pEnv.gain, relGain * 0.24, t0 + 0.062)
      paramLin(pEnv.gain, relGain * 0.34, t0 + 0.068)
      paramExp(pEnv.gain, 0.0001, t0 + 0.068 + decay)

      osc.connect(pEnv)
      pEnv.connect(voiceOut)
      osc.start(t0)
      osc.stop(stopAt)
      if (m === 0) primaryOsc = osc
    }

    const knockSrc = ctx.createBufferSource()
    const knockBp = ctx.createBiquadFilter()
    knockBp.type = 'bandpass'
    knockBp.frequency.value = 1340 * bellPitchScale
    knockBp.Q.value = 3.2
    const knockEnv = ctx.createGain()
    paramSet(knockEnv.gain, 0.0001, t0)
    paramLin(knockEnv.gain, 0.45, t0 + 0.004)
    paramExp(knockEnv.gain, 0.0001, t0 + 0.024)

    knockSrc.connect(knockBp)
    knockBp.connect(knockEnv)
    knockEnv.connect(voiceOut)
    startNoiseSlice(knockSrc, sharedBuffers.pinkNoise, t0, 0.77, 0.04)

    if (primaryOsc) {
      registerOneShotCleanup(primaryOsc, voiceOut, stopAt, t0)
    }
  }

  const playBuffaloGrazingSnort = (slot: OneShotSpatialSlot): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.22
    voiceOut.connect(slot.input)

    const breathBrown = ctx.createBufferSource()
    const breathPink = ctx.createBufferSource()

    const nostrilBp1 = ctx.createBiquadFilter()
    nostrilBp1.type = 'bandpass'
    nostrilBp1.frequency.value = 136
    nostrilBp1.Q.value = 2.5

    const nostrilBp2 = ctx.createBiquadFilter()
    nostrilBp2.type = 'bandpass'
    nostrilBp2.frequency.value = 216
    nostrilBp2.Q.value = 2.3

    const env = ctx.createGain()
    paramSet(env.gain, 0.0001, t0)
    paramLin(env.gain, 0.85, t0 + 0.045)
    paramLin(env.gain, 0.52, t0 + 0.19)
    paramExp(env.gain, 0.0001, t0 + 0.39)

    breathBrown.connect(nostrilBp1)
    breathPink.connect(nostrilBp2)
    nostrilBp1.connect(env)
    nostrilBp2.connect(env)
    env.connect(voiceOut)

    startNoiseSlice(breathBrown, sharedBuffers.brownNoise, t0, 0.44, 0.42)
    startNoiseSlice(breathPink, sharedBuffers.pinkNoise, t0, 1.33, 0.42)
    registerOneShotCleanup(breathBrown, voiceOut, t0 + 0.42, t0)
  }

  const playBacHaDogDoubleWoof = (slot: OneShotSpatialSlot, pitchScale: number): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.21
    voiceOut.connect(slot.input)

    const f1 = ctx.createBiquadFilter()
    f1.type = 'bandpass'
    f1.frequency.value = 565 * pitchScale
    f1.Q.value = 3.1

    const f2 = ctx.createBiquadFilter()
    f2.type = 'bandpass'
    f2.frequency.value = 1190 * pitchScale
    f2.Q.value = 3.5
    const f2Gain = ctx.createGain()
    f2Gain.gain.value = 0.52

    const env = ctx.createGain()
    paramSet(env.gain, 0.0001, t0)

    const vocal = ctx.createOscillator()
    vocal.type = 'triangle'
    const foldMod = ctx.createOscillator()
    foldMod.type = 'sine'
    const foldGain = ctx.createGain()
    foldGain.gain.value = 185 * pitchScale

    foldMod.connect(foldGain)
    connectToParam(foldGain, vocal.frequency)
    vocal.connect(env)

    const puff = ctx.createBufferSource()
    const puffGain = ctx.createGain()
    puffGain.gain.value = 0.22
    puff.connect(puffGain)
    puffGain.connect(env)

    env.connect(f1)
    env.connect(f2)
    f1.connect(voiceOut)
    f2.connect(f2Gain)
    f2Gain.connect(voiceOut)

    for (let b = 0; b < 2; b++) {
      const bs = t0 + 0.005 + b * 0.215
      const bDur = b === 0 ? 0.115 : 0.135
      const topHz = (b === 0 ? 340 : 328) * pitchScale
      const endHz = (b === 0 ? 252 : 244) * pitchScale

      paramSet(vocal.frequency, 295 * pitchScale, bs)
      paramExp(vocal.frequency, topHz, bs + 0.018)
      paramExp(vocal.frequency, endHz, bs + bDur)

      paramSet(foldMod.frequency, topHz, bs)
      paramExp(foldMod.frequency, endHz, bs + bDur)

      paramSet(env.gain, 0.0002, bs)
      paramLin(env.gain, b === 0 ? 0.88 : 0.94, bs + 0.012)
      paramExp(env.gain, 0.0002, bs + bDur)
    }

    const stopAt = t0 + 0.39
    startNoiseSlice(puff, sharedBuffers.pinkNoise, t0, 1.62, 0.39)
    vocal.start(t0)
    foldMod.start(t0)
    vocal.stop(stopAt)
    foldMod.stop(stopAt)
    registerOneShotCleanup(vocal, voiceOut, stopAt, t0)
  }

  const playShorelineFrogCroak = (slot: OneShotSpatialSlot, pitchScale: number): void => {
    const t0 = slot.startTime
    const voiceOut = ctx.createGain()
    voiceOut.gain.value = 0.2
    voiceOut.connect(slot.input)

    const sacBp = ctx.createBiquadFilter()
    sacBp.type = 'bandpass'
    sacBp.frequency.value = clamp(305 * pitchScale, 240, 360)
    sacBp.Q.value = 4.2

    const nasalBp = ctx.createBiquadFilter()
    nasalBp.type = 'bandpass'
    nasalBp.frequency.value = 690 * pitchScale
    nasalBp.Q.value = 3.6
    const nasalGain = ctx.createGain()
    nasalGain.gain.value = 0.42

    const env = ctx.createGain()
    paramSet(env.gain, 0.0001, t0)

    const carrier = ctx.createOscillator()
    carrier.type = 'triangle'

    const ribOsc = ctx.createOscillator()
    ribOsc.type = 'sine'
    ribOsc.frequency.value = 38 * pitchScale
    const ribFmGain = ctx.createGain()
    ribFmGain.gain.value = 92 * pitchScale
    ribOsc.connect(ribFmGain)
    connectToParam(ribFmGain, carrier.frequency)

    const ribGate = ctx.createGain()
    ribGate.gain.value = 0.62
    const ribAmDepth = ctx.createGain()
    ribAmDepth.gain.value = 0.36
    ribOsc.connect(ribAmDepth)
    connectToParam(ribAmDepth, ribGate.gain)

    carrier.connect(ribGate)
    ribGate.connect(env)
    env.connect(sacBp)
    env.connect(nasalBp)
    sacBp.connect(voiceOut)
    nasalBp.connect(nasalGain)
    nasalGain.connect(voiceOut)

    const s1 = t0 + 0.006
    paramSet(carrier.frequency, clamp(248 * pitchScale, 240, 360), s1)
    paramExp(carrier.frequency, clamp(312 * pitchScale, 240, 360), s1 + 0.14)
    paramSet(env.gain, 0.0002, s1)
    paramLin(env.gain, 0.78, s1 + 0.018)
    paramExp(env.gain, 0.0002, s1 + 0.15)

    const s2 = s1 + 0.2
    paramSet(carrier.frequency, clamp(268 * pitchScale, 240, 360), s2)
    paramExp(carrier.frequency, clamp(354 * pitchScale, 240, 360), s2 + 0.11)
    paramExp(carrier.frequency, clamp(282 * pitchScale, 240, 360), s2 + 0.19)
    paramSet(sacBp.frequency, clamp(335 * pitchScale, 240, 360), s2)
    paramSet(env.gain, 0.0002, s2)
    paramLin(env.gain, 0.94, s2 + 0.018)
    paramExp(env.gain, 0.0001, s2 + 0.2)

    const stopAt = s2 + 0.23
    carrier.start(t0)
    ribOsc.start(t0)
    carrier.stop(stopAt)
    ribOsc.stop(stopAt)
    registerOneShotCleanup(carrier, voiceOut, stopAt, t0)
  }

  // ==========================================================================
  // Deterministic Scheduling Timers (Zero-GC State Variables)
  // ==========================================================================
  let canopySongTimer = 0.24
  let nocturnalOwlTimer = 3.2
  let soaringCallTimer = 0.4
  let soaringFlapTimer = 0.2
  let duckCallTimer = 1.15
  let roosterCrowTimer = 0.85
  let henCluckTimer = 1.9
  let waterSplashTimer = 2.4
  let buffaloBellTimer = 0.95
  let buffaloSnortTimer = 12.0
  let dogBarkTimer = 4.2
  let frogCroakTimer = 1.4

  let phraseCounter = 0
  let duckRoundRobin = 0
  let chickenRoundRobin = 0
  let splashRoundRobin = 0
  let buffaloRoundRobin = 0
  let dogRoundRobin = 0
  let frogRoundRobin = 0

  // ==========================================================================
  // Per-Frame Zero-GC `update(frame)`
  // ==========================================================================
  const update = (frame: AudioFrameContext): void => {
    if (disposed || ctx.state === 'closed') return

    const dt = clamp(frame.dt, 0.0, 0.35)
    if (dt <= 0) return

    const lx = frame.listener.x
    const ly = frame.listener.y
    const lz = frame.listener.z
    const audioTime = frame.audioTime
    const elapsed = frame.elapsedSec
    const diurnal = frame.diurnal
    const weather = frame.weather
    const rain = frame.rainIntensity
    const nocturnal = clamp(frame.nocturnalFactor, 0, 1)
    const isStorm = weather === 'monsoon_storm'

    // ------------------------------------------------------------------------
    // 1. Forest Canopy Songbirds (`32` perches) & Nocturnal Owl (`owl_night_01`)
    // ------------------------------------------------------------------------
    const songRateMult = computeSongbirdRateMultiplier(diurnal, weather, rain)
    if (songRateMult > 0.02 && canopyPerches.length > 0) {
      canopySongTimer -= dt * songRateMult
      if (canopySongTimer <= 0) {
        canopySongTimer = 1.18 + rng() * 1.32

        let candCount = 0
        for (let i = 0; i < canopyPerches.length; i++) {
          if (i === lastCanopyPerchIdx && canopyPerches.length > 1) continue
          const p = canopyPerches[i]
          const d = Math.hypot(p.x - lx, p.y - ly, p.z - lz)
          if (d <= 255) {
            candidatePerchIndices[candCount++] = i
          }
        }

        if (candCount > 0) {
          const pickedIdx = candidatePerchIndices[Math.floor(rng() * candCount)]
          lastCanopyPerchIdx = pickedIdx
          const perch = canopyPerches[pickedIdx]
          phraseCounter++

          let species: SongbirdSpeciesId = perch.species
          if (diurnal === 'golden_sunset' && species === 'chich_choe' && rng() < 0.55) {
            species = 'hoa_mi'
          }

          let assetId: string
          if (species === 'hoa_mi') {
            const primaryHoami = HOA_MI_ASSET_IDS[phraseCounter & 1]
            const altHoami = HOA_MI_ASSET_IDS[(phraseCounter + 1) & 1]
            assetId =
              assetBank && !assetBank.getBuffer(primaryHoami) && assetBank.getBuffer(altHoami)
                ? altHoami
                : primaryHoami
          } else if (species === 'chich_choe') {
            assetId = 'bird_chichchoe_01'
          } else {
            assetId = 'bird_chaomao_01'
          }

          const pitchRate = clamp(
            0.5 * perch.pitchScale + 0.5 * nextNaturalPitchVariation(),
            0.94,
            1.06,
          )
          const assetBuf = assetBank ? assetBank.getBuffer(assetId) : null
          const fallbackDur = species === 'hoa_mi' ? 1.38 : species === 'chich_choe' ? 0.86 : 0.66
          const durSec = assetBuf ? assetBuf.duration / pitchRate : fallbackDur

          canopySlotOpts.gainScale = diurnal === 'dawn' ? 1.08 : 0.96
          const slot = pool.acquireOneShotSlot(
            'fauna',
            perch.x,
            perch.y,
            perch.z,
            durSec,
            canopySlotOpts,
          )
          if (slot) {
            if (!assetBuf || !triggerDecodedAssetOneShot(assetId, slot, 0.46, pitchRate)) {
              if (species === 'hoa_mi') {
                playHoaMiSong(slot, perch.pitchScale, phraseCounter)
              } else if (species === 'chich_choe') {
                playChichChoeSong(slot, perch.pitchScale, phraseCounter)
              } else {
                playChaoMaoSong(slot, perch.pitchScale, phraseCounter)
              }
            }
          }
        }
      }
    } else if (diurnal === 'night' && !isStorm && rain < 0.65 && canopyPerches.length > 0) {
      nocturnalOwlTimer -= dt
      if (nocturnalOwlTimer <= 0) {
        nocturnalOwlTimer = 9.5 + rng() * 8.5
        let bestIdx = -1
        let bestScore = -1
        for (let i = 0; i < canopyPerches.length; i++) {
          const p = canopyPerches[i]
          const d = Math.hypot(p.x - lx, p.y - ly, p.z - lz)
          if (d >= 38 && d <= 250) {
            const score = p.forestDensity + rng() * 0.25
            if (score > bestScore) {
              bestScore = score
              bestIdx = i
            }
          }
        }
        if (bestIdx >= 0) {
          const perch = canopyPerches[bestIdx]
          const pitchRate = nextNaturalPitchVariation()
          const owlBuf = assetBank ? assetBank.getBuffer('owl_night_01') : null
          const durSec = owlBuf ? owlBuf.duration / pitchRate : 1.15

          owlSlotOpts.gainScale = 0.92
          const slot = pool.acquireOneShotSlot(
            'fauna',
            perch.x,
            perch.y,
            perch.z,
            durSec,
            owlSlotOpts,
          )
          if (slot) {
            if (!owlBuf || !triggerDecodedAssetOneShot('owl_night_01', slot, 0.44, pitchRate)) {
              playNocturnalOwlCall(slot, perch.pitchScale)
            }
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // 2. Wheeling Overhead Birds (`eagle_soar_01` <= 150m & `wing_flap_01` <= 55m + Doppler)
    // ------------------------------------------------------------------------
    const birds = kineticEntities.soaringBirds
    let closestBirdIdx = -1
    let closestBirdDist = Infinity
    let closestVx = 0
    let closestVy = 0
    let closestVz = 0

    for (let i = 0; i < birds.length; i++) {
      const b = birds[i]
      const bx = b.root.position.x
      const by = b.root.position.y
      const bz = b.root.position.z

      let vx = 0
      let vy = 0
      let vz = 0
      if (i < maxBirds && birdHasPrev[i] === 1) {
        vx = clamp((bx - birdPrevX[i]) / dt, -28, 28)
        vy = clamp((by - birdPrevY[i]) / dt, -18, 18)
        vz = clamp((bz - birdPrevZ[i]) / dt, -28, 28)
      }
      if (Math.hypot(vx, vz) < 0.25) {
        const yaw = b.getYawRad()
        vx = Math.sin(yaw) * b.speedMps
        vz = Math.cos(yaw) * b.speedMps
      }
      if (i < maxBirds) {
        birdPrevX[i] = bx
        birdPrevY[i] = by
        birdPrevZ[i] = bz
        birdHasPrev[i] = 1
      }

      const d = Math.hypot(bx - lx, by - ly, bz - lz)
      if (d < closestBirdDist) {
        closestBirdDist = d
        closestBirdIdx = i
        closestVx = vx
        closestVy = vy
        closestVz = vz
      }
    }

    // 2A. Close-pass feathered wingbeats (`wing_flap_01` with Doppler playbackRate <= 55m)
    if (closestBirdIdx >= 0 && closestBirdDist <= 55.0 && !isStorm) {
      const cb = birds[closestBirdIdx]
      const bx = cb.root.position.x
      const by = cb.root.position.y
      const bz = cb.root.position.z
      const doppler = computeRadialDopplerRatio(
        lx,
        ly,
        lz,
        bx,
        by,
        bz,
        closestVx,
        closestVy,
        closestVz,
      )
      const wingFlapBuf = assetBank ? assetBank.getBuffer('wing_flap_01') : null

      if (wingFlapBuf) {
        // Mute procedural continuous wingbeat synth when real `wing_flap_01.ogg` is active
        soaringWingbeat.voice.updatePoseAndGain(bx, by, bz, 0, audioTime, 950)
        soaringFlapTimer -= dt
        if (soaringFlapTimer <= 0) {
          soaringFlapTimer = 1.05 + rng() * 0.65
          const flapRate = clamp(doppler * nextNaturalPitchVariation(), 0.78, 1.32)
          const proximity = clamp(1.0 - closestBirdDist / 55.0, 0.15, 1.0)
          const nocturnalWingScale = diurnal === 'night' ? 0.45 : 1.0
          soaringFlapOpts.gainScale = 0.92 * proximity * nocturnalWingScale
          const slot = pool.acquireOneShotSlot(
            'fauna',
            bx,
            by,
            bz,
            wingFlapBuf.duration / flapRate,
            soaringFlapOpts,
          )
          if (slot) {
            triggerDecodedAssetOneShot('wing_flap_01', slot, 0.44, flapRate)
          }
        }
      } else {
        const flapWave = 0.5 - 0.5 * Math.cos(elapsed * 7.2 + closestBirdIdx * 0.72)
        const downstrokePulse = flapWave * flapWave
        const proximity = clamp(1.0 - closestBirdDist / 55.0, 0, 1)
        const nocturnalWingScale = diurnal === 'night' ? 0.35 : 1.0
        const targetWingGain = (0.03 + 0.22 * downstrokePulse) * proximity * nocturnalWingScale

        const bpHz = clamp((380 + 440 * downstrokePulse) * doppler, 320, 950)
        const tipHz = clamp((640 + 260 * downstrokePulse) * doppler, 360, 950)

        paramTarget(soaringWingbeat.noiseSource.playbackRate, doppler, audioTime, 0.04)
        paramTarget(soaringWingbeat.primaryBandpass.frequency, bpHz, audioTime, 0.035)
        paramTarget(soaringWingbeat.tipBandpass.frequency, tipHz, audioTime, 0.035)
        soaringWingbeat.voice.updatePoseAndGain(bx, by, bz, targetWingGain, audioTime, 950)
      }
    } else {
      soaringWingbeat.voice.updatePoseAndGain(lx, ly + 40, lz, 0, audioTime, 950)
    }

    // 2B. High-flying soaring bird cry (`eagle_soar_01` with Doppler playbackRate <= 150m)
    if (
      closestBirdIdx >= 0 &&
      closestBirdDist <= 150.0 &&
      diurnal !== 'night' &&
      !isStorm &&
      rain < 0.7
    ) {
      soaringCallTimer -= dt
      if (soaringCallTimer <= 0) {
        soaringCallTimer = 3.6 + rng() * 4.6
        const cb = birds[closestBirdIdx]
        const bx = cb.root.position.x
        const by = cb.root.position.y
        const bz = cb.root.position.z
        const doppler = computeRadialDopplerRatio(
          lx,
          ly,
          lz,
          bx,
          by,
          bz,
          closestVx,
          closestVy,
          closestVz,
        )
        const soarRate = clamp(doppler * nextNaturalPitchVariation(), 0.78, 1.32)
        const soarBuf = assetBank ? assetBank.getBuffer('eagle_soar_01') : null
        const durSec = soarBuf ? soarBuf.duration / soarRate : 0.38

        soaringCallOpts.gainScale = 0.95
        const slot = pool.acquireOneShotSlot('fauna', bx, by, bz, durSec, soaringCallOpts)
        if (slot) {
          if (!soarBuf || !triggerDecodedAssetOneShot('eagle_soar_01', slot, 0.44, soarRate)) {
            playSoaringEgretContactCall(slot, doppler)
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // 3A. Stream Ducks (`duck_quack_01` + procedural quack-paddle fallback)
    // ------------------------------------------------------------------------
    const ducks = kineticEntities.duckFlocks
    if (ducks.length > 0 && diurnal !== 'night' && !isStorm) {
      duckCallTimer -= dt * (diurnal === 'dawn' ? 1.25 : 1.0)
      if (duckCallTimer <= 0) {
        duckCallTimer = 3.6 + rng() * 4.2
        const dIdx = duckRoundRobin % ducks.length
        duckRoundRobin++
        readEntityWorldPosition(ducks[dIdx].root, duckRoundRobin, scratchPos)
        const dist = Math.hypot(scratchPos.x - lx, scratchPos.y - ly, scratchPos.z - lz)
        if (dist <= 125) {
          const pitchRate = nextNaturalPitchVariation()
          const duckBuf = assetBank ? assetBank.getBuffer('duck_quack_01') : null
          const durSec = duckBuf ? duckBuf.duration / pitchRate : 0.62

          duckSlotOpts.gainScale = 0.94
          const slot = pool.acquireOneShotSlot(
            'fauna',
            scratchPos.x,
            scratchPos.y + 0.25,
            scratchPos.z,
            durSec,
            duckSlotOpts,
          )
          if (slot) {
            if (!duckBuf || !triggerDecodedAssetOneShot('duck_quack_01', slot, 0.45, pitchRate)) {
              playStreamDuckQuackAndPaddle(slot, pitchRate)
            }
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // 3B. Homestead Chickens (`rooster_crow_01` at dawn + `chicken_cluck_01` daytime)
    // ------------------------------------------------------------------------
    const chickens = kineticEntities.chickenFlocks
    if (chickens.length > 0 && diurnal !== 'night' && !isStorm && rain < 0.65) {
      const roosterRate = diurnal === 'dawn' ? 1.0 : diurnal === 'day' ? 0.26 : 0.12
      roosterCrowTimer -= dt * roosterRate
      if (roosterCrowTimer <= 0) {
        roosterCrowTimer = 7.6 + rng() * 6.8
        const cIdx = chickenRoundRobin % chickens.length
        chickenRoundRobin++
        readEntityWorldPosition(chickens[cIdx].root, 0, scratchPos)
        const dist = Math.hypot(scratchPos.x - lx, scratchPos.y - ly, scratchPos.z - lz)
        if (dist <= 240) {
          const pitchRate = nextNaturalPitchVariation()
          const roosterBuf = assetBank ? assetBank.getBuffer('rooster_crow_01') : null
          const durSec = roosterBuf ? roosterBuf.duration / pitchRate : 1.36

          roosterSlotOpts.gainScale = diurnal === 'dawn' ? 1.04 : 0.88
          const slot = pool.acquireOneShotSlot(
            'fauna',
            scratchPos.x,
            scratchPos.y + 0.42,
            scratchPos.z,
            durSec,
            roosterSlotOpts,
          )
          if (slot) {
            if (
              !roosterBuf ||
              !triggerDecodedAssetOneShot('rooster_crow_01', slot, 0.48, pitchRate)
            ) {
              playRoosterCrow(slot, pitchRate)
            }
          }
        }
      }

      henCluckTimer -= dt
      if (henCluckTimer <= 0) {
        henCluckTimer = 3.8 + rng() * 4.2
        const cIdx = (chickenRoundRobin + 1) % chickens.length
        readEntityWorldPosition(chickens[cIdx].root, 1 + (chickenRoundRobin % 2), scratchPos)
        const dist = Math.hypot(scratchPos.x - lx, scratchPos.y - ly, scratchPos.z - lz)
        if (dist <= 95) {
          const pitchRate = nextNaturalPitchVariation()
          const cluckBuf = assetBank ? assetBank.getBuffer('chicken_cluck_01') : null
          const durSec = cluckBuf ? cluckBuf.duration / pitchRate : 0.65

          henSlotOpts.gainScale = 0.9
          const cluckCount = 3 + Math.floor(rng() * 3)
          const slot = pool.acquireOneShotSlot(
            'fauna',
            scratchPos.x,
            scratchPos.y + 0.3,
            scratchPos.z,
            durSec,
            henSlotOpts,
          )
          if (slot) {
            if (
              !cluckBuf ||
              !triggerDecodedAssetOneShot('chicken_cluck_01', slot, 0.44, pitchRate)
            ) {
              playHenCluckBurst(slot, cluckCount, pitchRate)
            }
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // 3C. Shoreline Wading Egrets (`duck_quack_01` / beak plop) & River Fish Splashes
    // ------------------------------------------------------------------------
    const egrets = kineticEntities.wadingEgrets
    const fishSchools = kineticEntities.fishSchools
    if (!isStorm && (egrets.length > 0 || fishSchools.length > 0)) {
      waterSplashTimer -= dt
      if (waterSplashTimer <= 0) {
        waterSplashTimer = 4.6 + rng() * 5.2
        splashRoundRobin++
        const preferFish = diurnal === 'night' || splashRoundRobin % 2 === 0

        if (preferFish && fishSchools.length > 0) {
          const fIdx = splashRoundRobin % fishSchools.length
          readEntityWorldPosition(fishSchools[fIdx].root, splashRoundRobin, scratchPos)
          const surfaceY = world.getWaterSurfaceY(scratchPos.x, scratchPos.z) ?? scratchPos.y + 0.3
          const dist = Math.hypot(scratchPos.x - lx, surfaceY - ly, scratchPos.z - lz)
          if (dist <= 105) {
            splashSlotOpts.gainScale = 0.92
            const slot = pool.acquireOneShotSlot(
              'fauna',
              scratchPos.x,
              surfaceY + 0.05,
              scratchPos.z,
              0.3,
              splashSlotOpts,
            )
            if (slot) playWaterFaunaSplash(slot, true)
          }
        } else if (egrets.length > 0 && diurnal !== 'night') {
          const eIdx = splashRoundRobin % egrets.length
          readEntityWorldPosition(egrets[eIdx].root, 0, scratchPos)
          const dist = Math.hypot(scratchPos.x - lx, scratchPos.y - ly, scratchPos.z - lz)
          if (dist <= 105) {
            const pitchRate = nextNaturalPitchVariation()
            const waterfowlBuf = assetBank ? assetBank.getBuffer('duck_quack_01') : null
            const durSec = waterfowlBuf ? waterfowlBuf.duration / pitchRate : 0.2

            splashSlotOpts.gainScale = 0.88
            const slot = pool.acquireOneShotSlot(
              'fauna',
              scratchPos.x,
              scratchPos.y + 0.2,
              scratchPos.z,
              durSec,
              splashSlotOpts,
            )
            if (slot) {
              if (
                !waterfowlBuf ||
                !triggerDecodedAssetOneShot('duck_quack_01', slot, 0.4, pitchRate)
              ) {
                playWaterFaunaSplash(slot, false)
              }
            }
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // 4A. Grazing `Trâu Bản` Water Buffalo (`buffalo_bell_01` + rare bovine snort)
    // ------------------------------------------------------------------------
    const buffaloes = kineticEntities.buffaloes
    if (buffaloes.length > 0 && !isStorm) {
      let anyWalking = false
      for (let i = 0; i < buffaloes.length && i < maxBuffaloes; i++) {
        const bx = buffaloes[i].root.position.x
        const bz = buffaloes[i].root.position.z
        if (bufHasPrev[i] === 1) {
          const spd = Math.hypot(bx - bufPrevX[i], bz - bufPrevZ[i]) / dt
          if (spd > 0.1) anyWalking = true
        }
        bufPrevX[i] = bx
        bufPrevZ[i] = bz
        bufHasPrev[i] = 1
      }

      const bellRate = (diurnal === 'night' ? 0.25 : 1.0) * (anyWalking ? 1.35 : 0.72)
      buffaloBellTimer -= dt * bellRate
      if (buffaloBellTimer <= 0) {
        buffaloBellTimer = 2.6 + rng() * 3.4
        const bIdx = buffaloRoundRobin % buffaloes.length
        buffaloRoundRobin++
        readEntityWorldPosition(buffaloes[bIdx].root, 0, scratchPos)
        const dist = Math.hypot(scratchPos.x - lx, scratchPos.y - ly, scratchPos.z - lz)
        if (dist <= 145) {
          const pitchRate = nextNaturalPitchVariation()
          const bellBuf = assetBank ? assetBank.getBuffer('buffalo_bell_01') : null
          const durSec = bellBuf ? bellBuf.duration / pitchRate : 0.58

          buffaloSlotOpts.gainScale = 0.94
          const slot = pool.acquireOneShotSlot(
            'fauna',
            scratchPos.x,
            scratchPos.y + 0.95,
            scratchPos.z,
            durSec,
            buffaloSlotOpts,
          )
          if (slot) {
            if (
              !bellBuf ||
              !triggerDecodedAssetOneShot('buffalo_bell_01', slot, 0.46, pitchRate)
            ) {
              const bellPitch = (bIdx % 2 === 0 ? 0.97 : 1.09) + (rng() - 0.5) * 0.03
              playBuffaloModalBell(slot, bellPitch)
            }
          }
        }
      }

      if (diurnal !== 'night') {
        buffaloSnortTimer -= dt
        if (buffaloSnortTimer <= 0) {
          buffaloSnortTimer = 14.5 + rng() * 11.0
          const bIdx = buffaloRoundRobin % buffaloes.length
          readEntityWorldPosition(buffaloes[bIdx].root, 0, scratchPos)
          const dist = Math.hypot(scratchPos.x - lx, scratchPos.y - ly, scratchPos.z - lz)
          if (dist <= 90) {
            buffaloSlotOpts.gainScale = 0.84
            const slot = pool.acquireOneShotSlot(
              'fauna',
              scratchPos.x,
              scratchPos.y + 0.95,
              scratchPos.z,
              0.46,
              buffaloSlotOpts,
            )
            if (slot) playBuffaloGrazingSnort(slot)
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // 4B. `Chó Bắc Hà` Highland Dogs (`dog_bark_01` during daytime <= 120m)
    // ------------------------------------------------------------------------
    const dogs = kineticEntities.dogs
    if (dogs.length > 0 && diurnal !== 'night' && !isStorm && rain < 0.6) {
      dogBarkTimer -= dt
      if (dogBarkTimer <= 0) {
        dogBarkTimer = 10.5 + rng() * 10.5
        const dIdx = dogRoundRobin % dogs.length
        dogRoundRobin++
        readEntityWorldPosition(dogs[dIdx].root, 0, scratchPos)
        const dist = Math.hypot(scratchPos.x - lx, scratchPos.y - ly, scratchPos.z - lz)
        if (dist <= 120.0) {
          const pitchRate = nextNaturalPitchVariation()
          const barkBuf = assetBank ? assetBank.getBuffer('dog_bark_01') : null
          const durSec = barkBuf ? barkBuf.duration / pitchRate : 0.44

          dogSlotOpts.gainScale = 0.92
          const slot = pool.acquireOneShotSlot(
            'fauna',
            scratchPos.x,
            scratchPos.y + 0.45,
            scratchPos.z,
            durSec,
            dogSlotOpts,
          )
          if (slot) {
            if (!barkBuf || !triggerDecodedAssetOneShot('dog_bark_01', slot, 0.46, pitchRate)) {
              playBacHaDogDoubleWoof(slot, pitchRate)
            }
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // 5A. Wild Forest Honeybee Log Hives (`beehive_hum_loop`, refDistance: 4.5, maxDistance: 48)
    // ------------------------------------------------------------------------
    const beeActivity = computeDaytimeDryActivity(diurnal, nocturnal, weather, rain)
    for (let i = 0; i < beehiveSets.length; i++) {
      const hive = beehiveSets[i]
      const dist = Math.hypot(hive.x - lx, hive.y - ly, hive.z - lz)
      if (beeActivity <= 0.01 || dist > 50.0) {
        hive.voice.updatePoseAndGain(hive.x, hive.y, hive.z, 0, audioTime, 3800)
      } else {
        const organicBreath = 0.86 + 0.14 * Math.sin(elapsed * 1.65 + hive.phaseSeed)
        const gainMul = hive.loopHandle?.isAssetActive() ? 0.36 : 0.24
        const baseGain = gainMul * beeActivity * organicBreath
        hive.voice.updatePoseAndGain(hive.x, hive.y, hive.z, baseGain, audioTime, 3800)
      }
    }

    // ------------------------------------------------------------------------
    // 5B. Dusk Cicadas (`cicada_dusk_loop`) & Night Cricket-Frog Chorus (`cricket_frog_night_loop`)
    // ------------------------------------------------------------------------
    const rainCicadaDamp = isStorm ? 0 : clamp(1.0 - rain * 1.35, 0, 1)
    const cicadaDiurnalTarget =
      diurnal === 'golden_sunset'
        ? 1.0
        : diurnal === 'day'
          ? 0.16
          : diurnal === 'dawn'
            ? 0.06
            : 0.0
    const cicadaBase = cicadaDiurnalTarget * clamp(1.0 - nocturnal * 0.92, 0, 1) * rainCicadaDamp

    const rainCricketDamp = isStorm ? 0.18 : clamp(1.0 - rain * 0.65, 0.25, 1.0)
    const cricketDiurnalTarget =
      diurnal === 'night'
        ? 1.0
        : diurnal === 'golden_sunset'
          ? Math.max(0.28, nocturnal * 0.85)
          : diurnal === 'dawn'
            ? 0.14
            : 0.0
    const cricketBase = Math.max(cricketDiurnalTarget, nocturnal * 0.95) * rainCricketDamp

    for (let i = 0; i < coveEcologySets.length; i++) {
      const cove = coveEcologySets[i]
      const dist = Math.hypot(cove.x - lx, cove.y - ly, cove.z - lz)
      if (dist > 250.0 || (cicadaBase < 0.005 && cricketBase < 0.005)) {
        if (!cove.cicadaLoop?.isAssetActive()) {
          paramTarget(cove.cicadaOutGain.gain, 0.0001, audioTime, 0.08)
        }
        if (!cove.cricketFrogLoop?.isAssetActive()) {
          paramTarget(cove.cricketOutGain.gain, 0.0001, audioTime, 0.08)
        }
        cove.cicadaLoop?.setTrimGain(0.0001, audioTime, 0.08)
        cove.cricketFrogLoop?.setTrimGain(0.0001, audioTime, 0.08)
        cove.voice.updatePoseAndGain(cove.x, cove.y, cove.z, 0, audioTime, 8200)
        continue
      }

      const cicadaWave = 0.54 + 0.46 * Math.sin(elapsed * (0.46 + i * 0.08) + cove.phaseSeed)
      const cricketPhrase =
        0.5 + 0.5 * Math.sin(elapsed * (1.85 + i * 0.21) + cove.phaseSeed * 1.7)
      const cricketGate = cricketPhrase > 0.22 ? 0.45 + 0.55 * cricketPhrase : 0.12

      const cicadaGainVal = clamp(cicadaBase * cicadaWave * 0.95, 0.0001, 1.2)
      const cricketGainVal = clamp(cricketBase * cricketGate * 0.9, 0.0001, 1.2)

      if (!cove.cicadaLoop?.isAssetActive()) {
        paramTarget(cove.cicadaOutGain.gain, cicadaGainVal, audioTime, 0.075)
      }
      if (!cove.cricketFrogLoop?.isAssetActive()) {
        paramTarget(cove.cricketOutGain.gain, cricketGainVal, audioTime, 0.065)
      }

      cove.cicadaLoop?.setTrimGain(
        clamp(cicadaBase * (0.72 + 0.28 * cicadaWave) * 0.72, 0.0001, 1.0),
        audioTime,
        0.08,
      )
      cove.cricketFrogLoop?.setTrimGain(
        clamp(cricketBase * 0.72, 0.0001, 1.0),
        audioTime,
        0.08,
      )

      const anyOggActive =
        (cove.cicadaLoop?.isAssetActive() ?? false) ||
        (cove.cricketFrogLoop?.isAssetActive() ?? false)
      const voiceGainScale = anyOggActive ? 0.42 : 0.24
      const combinedVoiceGain = clamp(voiceGainScale * Math.max(cicadaBase, cricketBase), 0, 0.55)
      cove.voice.updatePoseAndGain(cove.x, cove.y, cove.z, combinedVoiceGain, audioTime, 8200)
    }

    // Procedural nocturnal shoreline frog one-shot fallback when `cricket_frog_night_loop` is not yet decoded
    const hasNightLoopBuffer = Boolean(assetBank?.getBuffer('cricket_frog_night_loop'))
    const frogActive =
      !hasNightLoopBuffer &&
      !isStorm &&
      (diurnal === 'night' || nocturnal > 0.55 || (diurnal === 'golden_sunset' && nocturnal > 0.3))
    if (frogActive && coveEcologySets.length > 0) {
      const frogRate = (0.7 + 0.6 * nocturnal) * (rain > 0.1 && rain < 0.6 ? 1.25 : 1.0)
      frogCroakTimer -= dt * frogRate
      if (frogCroakTimer <= 0) {
        frogCroakTimer = 1.9 + rng() * 2.8
        const coveIdx = frogRoundRobin % coveEcologySets.length
        frogRoundRobin++
        const cove = coveEcologySets[coveIdx]

        const ang = (frogRoundRobin * 2.39996) % (Math.PI * 2)
        const rad = 4.0 + (frogRoundRobin % 4) * 2.5
        const fx = cove.x + Math.cos(ang) * rad
        const fz = cove.z + Math.sin(ang) * rad
        const fy = cove.waterY + 0.18
        const dist = Math.hypot(fx - lx, fy - ly, fz - lz)

        if (dist <= 185.0) {
          frogSlotOpts.gainScale = 0.92
          const slot = pool.acquireOneShotSlot('fauna', fx, fy, fz, 0.48, frogSlotOpts)
          if (slot) {
            playShorelineFrogCroak(slot, 0.95 + rng() * 0.13)
          }
        }
      }
    }
  }

  // ==========================================================================
  // Clean Graph Teardown (`dispose()`)
  // ==========================================================================
  const dispose = (): void => {
    if (disposed) return
    disposed = true
    const tNow = ctx.currentTime

    // 1. Dispose all `ManagedAssetLoopHandle`s bound to `assetBank`
    for (let i = 0; i < managedLoops.length; i++) {
      managedLoops[i].dispose()
    }
    managedLoops.length = 0

    // 2. Stop & disconnect any in-flight ephemeral procedural one-shots
    for (let i = 0; i < cleanupRing.length; i++) {
      const item = cleanupRing[i]
      if (item.source) {
        try {
          item.source.stop()
        } catch {
          // Ignore already stopped
        }
        item.source = null
      }
      if (item.outGain) {
        try {
          item.outGain.disconnect()
        } catch {
          // Ignore already disconnected
        }
        item.outGain = null
      }
    }

    // 3. Release overhead soaring wingbeat continuous voice
    try {
      soaringWingbeat.noiseSource.stop()
    } catch {
      // Ignore already stopped
    }
    for (let i = 0; i < soaringWingbeat.disconnectables.length; i++) {
      try {
        soaringWingbeat.disconnectables[i].disconnect()
      } catch {
        // Ignore already disconnected
      }
    }
    soaringWingbeat.voice.release(tNow)

    // 4. Release beehive continuous voices
    for (let i = 0; i < beehiveSets.length; i++) {
      const hive = beehiveSets[i]
      for (let k = 0; k < hive.oscillators.length; k++) {
        try {
          hive.oscillators[k].stop()
        } catch {
          // Ignore already stopped
        }
      }
      try {
        hive.noiseSource.stop()
      } catch {
        // Ignore already stopped
      }
      for (let k = 0; k < hive.disconnectables.length; k++) {
        try {
          hive.disconnectables[k].disconnect()
        } catch {
          // Ignore already disconnected
        }
      }
      hive.voice.release(tNow)
    }

    // 5. Release dusk/nocturnal cove ecology continuous voices
    for (let i = 0; i < coveEcologySets.length; i++) {
      const cove = coveEcologySets[i]
      for (let k = 0; k < cove.oscillators.length; k++) {
        try {
          cove.oscillators[k].stop()
        } catch {
          // Ignore already stopped
        }
      }
      for (let k = 0; k < cove.noiseSources.length; k++) {
        try {
          cove.noiseSources[k].stop()
        } catch {
          // Ignore already stopped
        }
      }
      for (let k = 0; k < cove.disconnectables.length; k++) {
        try {
          cove.disconnectables[k].disconnect()
        } catch {
          // Ignore already disconnected
        }
      }
      cove.voice.release(tNow)
    }
  }

  return {
    name: 'FaunaSpatialAudio',
    update,
    dispose,
  }
}
