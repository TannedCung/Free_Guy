/**
 * Na Hang Hydroelectric Dam & Tày Valley — Specialist 4: Diurnal & Weather Acoustic Atmosphere
 * (`WeatherAndAmbienceAudio.ts`)
 *
 * Asset-First (`.ogg` 48 kHz dry mono field recordings via `AudioAssetBankApi`) + Real-Time 3D
 * `HRTF` Spatial Audio with seamless zero-click crossfade from procedural synthesis fallback:
 *  1. Traveling Wind-Gust Synchronized 3D Canopy Rustle (`wind_canopy_loop` at decorrelated
 *     `offsetRatio: 0.0, 0.27, 0.53, 0.81` & gust-driven `playbackRate: 0.94..1.10` across 4
 *     orbiting NE/NW/SE/SW canopy anchors coupled to `sampleTravelingWindGust`).
 *  2. Elevation-Aware Ridge Breeze (`wind_ridge_loop` above `DAM_CREST_Y - 8` upwind of listener)
 *     & Morning Valley Mist Hush (`morning_valley_mist` HF softening + `mist_drip_01` forest dew-drips).
 *  3. Wind-Driven Bamboo Culm Knocks & `Cây Nêu` Ceremonial Wind Chimes (`bamboo_chime_01` at 4
 *     bamboo groves and exact `Cây Nêu` pole tops when `sampleTravelingWindGust > 0.48`).
 *  4. Multi-Surface 3D Spatialized Rainfall (`rain_canopy_loop` on 3-point canopy triad & `<= 55m`
 *     water-surface shimmer; `rain_eaves_loop` + `mist_drip_01` within `38m` of village eaves).
 *  5. Spatialized 3D Karst Gorge Rolling Thunder (`monsoon_storm` every `9–19s`): high-altitude
 *     storm-cell `thunder_close_01` + 2 delayed opposite-azimuth gorge echoes (`+0.55s`, `+1.25s`)
 *     using `thunder_distant_01` across the Sông Gâm mountains.
 */
import { GHIBLI_BREEZE_AND_KOMOREBI_SPEC } from '../GhibliBreezeKomorebiSpec'
import type { LandmarkId, NaHangWorldModel } from '../core/worldTypes'
import type { PlacedStructureRecord } from '../WorldAssembly'
import { setAudioParamTargetPruned } from './spatialPool'

const SHARED_WIND_SPEC = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField
import type {
  AudioFrameContext,
  ContinuousSpatialVoiceHandle,
  ManagedAssetLoopHandle,
  OneShotSpatialSlot,
  SpatialAudioSpecialistModule,
  SpecialistWorldInitDeps,
} from './audioContracts'

// ============================================================================
// Acoustic & Geometric Constants (Pre-allocated at module load — Zero GC)
// ============================================================================

const INV_SQRT2 = Math.SQRT1_2
const CANOPY_ORBIT_RADIUS_M = 32.0
const CANOPY_FALLBACK_RADIUS_M = 46.0
const WIND_GUST_TRIGGER_THRESHOLD = 0.48
const WATER_SHIMMER_MAX_DIST_M = 55.0
const ROOF_EAVES_MAX_DIST_M = 38.0

/** 4 directional canopy-wind quadrants: NE (+X,-Z), NW (-X,-Z), SE (+X,+Z), SW (-X,+Z) */
const CANOPY_QUADRANT_SPECS: ReadonlyArray<{
  readonly id: string
  readonly dirX: number
  readonly dirZ: number
  readonly startOffsetSec: number
  readonly playbackRate: number
  readonly assetOffsetRatio: number
}> = [
  {
    id: 'weather_canopy_wind_ne',
    dirX: INV_SQRT2,
    dirZ: -INV_SQRT2,
    startOffsetSec: 0.1,
    playbackRate: 0.98,
    assetOffsetRatio: 0.0,
  },
  {
    id: 'weather_canopy_wind_nw',
    dirX: -INV_SQRT2,
    dirZ: -INV_SQRT2,
    startOffsetSec: 1.05,
    playbackRate: 1.02,
    assetOffsetRatio: 0.27,
  },
  {
    id: 'weather_canopy_wind_se',
    dirX: INV_SQRT2,
    dirZ: INV_SQRT2,
    startOffsetSec: 2.15,
    playbackRate: 0.99,
    assetOffsetRatio: 0.53,
  },
  {
    id: 'weather_canopy_wind_sw',
    dirX: -INV_SQRT2,
    dirZ: INV_SQRT2,
    startOffsetSec: 3.25,
    playbackRate: 1.03,
    assetOffsetRatio: 0.81,
  },
]

/** 3-point enveloping rainfall triad offsets & prime-decorrelated buffer start offsets */
const RAIN_TRIAD_SPECS: ReadonlyArray<{
  readonly id: string
  readonly dirX: number
  readonly dirZ: number
  readonly waterOffsetSec: number
  readonly pinkOffsetSec: number
  readonly leafCenterHz: number
  readonly bodyCenterHz: number
  readonly assetOffsetRatio: number
  readonly assetBaseRate: number
}> = [
  {
    id: 'weather_rain_triad_0',
    dirX: 0.0,
    dirZ: -1.0,
    waterOffsetSec: 0.23,
    pinkOffsetSec: 0.71,
    leafCenterHz: 1720,
    bodyCenterHz: 640,
    assetOffsetRatio: 0.0,
    assetBaseRate: 0.97,
  },
  {
    id: 'weather_rain_triad_1',
    dirX: 0.8660254,
    dirZ: 0.5,
    waterOffsetSec: 1.61,
    pinkOffsetSec: 2.09,
    leafCenterHz: 2480,
    bodyCenterHz: 780,
    assetOffsetRatio: 0.37,
    assetBaseRate: 1.0,
  },
  {
    id: 'weather_rain_triad_2',
    dirX: -0.8660254,
    dirZ: 0.5,
    waterOffsetSec: 2.93,
    pinkOffsetSec: 3.47,
    leafCenterHz: 3360,
    bodyCenterHz: 920,
    assetOffsetRatio: 0.71,
    assetBaseRate: 1.04,
  },
]

/** Ceremonial Tày / Studio Ghibli pentatonic scale (`D5, E5, G5, A5, B5`) in Hz */
const CAY_NEU_PENTATONIC_HZ: readonly number[] = [587.33, 659.25, 783.99, 880.0, 987.77]

/** Hollow bamboo culm modal frequencies (`390 Hz / 610 Hz / 940 Hz`) */
const BAMBOO_MODAL_HZ: readonly [number, number, number] = [390.0, 610.0, 940.0]

/** Precomputed 12-direction unit circle table for zero-GC water-surface proximity probing */
const WATER_PROBE_DIRS_COUNT = 12
const WATER_PROBE_COS = new Float32Array(WATER_PROBE_DIRS_COUNT)
const WATER_PROBE_SIN = new Float32Array(WATER_PROBE_DIRS_COUNT)
for (let i = 0; i < WATER_PROBE_DIRS_COUNT; i++) {
  const angle = (i / WATER_PROBE_DIRS_COUNT) * Math.PI * 2.0
  WATER_PROBE_COS[i] = Math.cos(angle)
  WATER_PROBE_SIN[i] = Math.sin(angle)
}
const WATER_PROBE_RADII_M: readonly number[] = [11.0, 23.0, 38.0, 53.0]

const FALLBACK_ROOF_LANDMARK_IDS: ReadonlyArray<LandmarkId> = [
  'la_ca_quan_cafe',
  'tay_homestead_west_1',
  'tay_homestead_west_2',
  'tay_homestead_west_3',
  'tay_homestead_west_4',
  'tay_homestead_south_1',
  'tay_homestead_south_2',
  'tay_homestead_south_3',
]

// ============================================================================
// Pure Scalar & Web Audio Envelope Helpers
// ============================================================================

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0.0, 1.0)
  return t * t * (3.0 - 2.0 * t)
}

function createDeterministicRng(seed: number): () => number {
  let state = seed >>> 0
  return (): number => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function safeBufferOffset(buffer: AudioBuffer, requestedSec: number): number {
  const dur =
    buffer.duration > 0.2 ? buffer.duration : buffer.length / Math.max(8000, buffer.sampleRate)
  if (dur <= 0.15) return 0
  return ((requestedSec % dur) + dur) % dur
}

function paramSetValue(param: AudioParam, value: number, t: number): void {
  if (typeof param.setValueAtTime === 'function') {
    param.setValueAtTime(value, t)
  } else {
    param.value = value
  }
}

function paramLinearRamp(param: AudioParam, value: number, t: number): void {
  if (typeof param.linearRampToValueAtTime === 'function') {
    param.linearRampToValueAtTime(value, t)
  } else {
    paramSetValue(param, value, t)
  }
}

function paramExpRamp(param: AudioParam, value: number, t: number): void {
  const safeVal = Math.max(0.0001, value)
  if (typeof param.exponentialRampToValueAtTime === 'function') {
    param.exponentialRampToValueAtTime(safeVal, t)
  } else {
    paramLinearRamp(param, safeVal, t)
  }
}

function sampleTravelingWindGust(
  x: number,
  z: number,
  timeSec: number,
  windDirX = SHARED_WIND_SPEC.defaultDirXZ[0],
  windDirZ = SHARED_WIND_SPEC.defaultDirXZ[1],
  windStrength = SHARED_WIND_SPEC.clearWindStrength,
): number {
  const dirLen = Math.hypot(windDirX, windDirZ) || 1.0
  const dx = windDirX / dirLen
  const dz = windDirZ / dirLen
  const along = x * dx + z * dz
  const across = -x * dz + z * dx
  const warp =
    Math.sin(across * SHARED_WIND_SPEC.warpSpatialFreq + timeSec * SHARED_WIND_SPEC.warpTimeFreq) *
    SHARED_WIND_SPEC.warpAmp
  const primaryWave = Math.sin(
    along * SHARED_WIND_SPEC.primarySpatialFreq - timeSec * SHARED_WIND_SPEC.primaryTimeFreq + warp,
  )
  const secondaryWave = Math.sin(
    along * SHARED_WIND_SPEC.secondarySpatialFreq -
      timeSec * SHARED_WIND_SPEC.secondaryTimeFreq +
      across * SHARED_WIND_SPEC.secondaryCrossFreq,
  )
  const microFlutter = Math.sin(
    along * SHARED_WIND_SPEC.microSpatialFreq -
      timeSec * SHARED_WIND_SPEC.microTimeFreq +
      across * SHARED_WIND_SPEC.microCrossFreq,
  )
  const rawEnvelope = clamp(
    0.5 +
      0.5 *
        (primaryWave * SHARED_WIND_SPEC.primaryWeight +
          secondaryWave * SHARED_WIND_SPEC.secondaryWeight),
    0.0,
    1.0,
  )
  const gustSwell = rawEnvelope * rawEnvelope * (3.0 - 2.0 * rawEnvelope)
  const crestSurge = gustSwell * gustSwell * 0.26
  const strengthScale = Math.max(SHARED_WIND_SPEC.minWindStrength, windStrength)
  return (
    (0.2 + 0.84 * gustSwell + crestSurge + 0.16 * microFlutter * (0.25 + 0.75 * gustSwell)) *
    strengthScale
  )
}

function paramSetTarget(param: AudioParam, target: number, t: number, timeConstant: number): void {
  setAudioParamTargetPruned(param, target, t, timeConstant, 0.005)
}

// ============================================================================
// Internal Pre-Allocated Voice & Anchor Structs
// ============================================================================

interface CanopyWindVoiceState {
  readonly voice: ContinuousSpatialVoiceHandle
  readonly dirX: number
  readonly dirZ: number
  readonly leafBandFilter: BiquadFilterNode
  readonly boughWarmFilter: BiquadFilterNode
  readonly tipFlutterFilter: BiquadFilterNode
  readonly tipFlutterGain: GainNode
  readonly assetGustFilter: BiquadFilterNode
  readonly assetLoop: ManagedAssetLoopHandle | null
  x: number
  y: number
  z: number
  initialized: boolean
}

interface RidgeBreezeVoiceState {
  readonly voice: ContinuousSpatialVoiceHandle
  readonly washFilter: BiquadFilterNode
  readonly whistleFilter: BiquadFilterNode
  readonly whistleGain: GainNode
  readonly assetFilter: BiquadFilterNode
  readonly assetLoop: ManagedAssetLoopHandle | null
  x: number
  y: number
  z: number
  initialized: boolean
}

interface RainTriadVoiceState {
  readonly voice: ContinuousSpatialVoiceHandle
  readonly dirX: number
  readonly dirZ: number
  readonly leafCenterHz: number
  readonly assetBaseRate: number
  readonly leafFilter: BiquadFilterNode
  readonly leafGain: GainNode
  readonly bodyFilter: BiquadFilterNode
  readonly bodyGain: GainNode
  readonly assetBodyShelf: BiquadFilterNode
  readonly assetLoop: ManagedAssetLoopHandle | null
  x: number
  y: number
  z: number
  initialized: boolean
}

interface WaterRainVoiceState {
  readonly voice: ContinuousSpatialVoiceHandle
  readonly shimmerFilterA: BiquadFilterNode
  readonly shimmerFilterB: BiquadFilterNode
  readonly assetLoop: ManagedAssetLoopHandle | null
  x: number
  y: number
  z: number
  smoothedProx: number
  initialized: boolean
}

interface RoofRainVoiceState {
  readonly voice: ContinuousSpatialVoiceHandle
  readonly thatchFilter: BiquadFilterNode
  readonly tileFilter: BiquadFilterNode
  readonly assetResonator: BiquadFilterNode
  readonly assetLoop: ManagedAssetLoopHandle | null
  x: number
  y: number
  z: number
  smoothedProx: number
  initialized: boolean
}

interface WindTriggeredAnchor {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly pitchScale: number
  prevGust: number
  nextAllowedSec: number
}

interface VillageRoofAnchor {
  readonly id: string
  readonly x: number
  readonly eaveY: number
  readonly groundY: number
  readonly z: number
  readonly isTerracotta: boolean
}

interface ActiveOneShotCleanup {
  disposeNow(): void
}

// ============================================================================
// World Anchor Discovery (Runs ONCE at initialization)
// ============================================================================

function resolveDryVegetatedBambooSpot(
  world: NaHangWorldModel,
  seedX: number,
  seedZ: number,
): { x: number; y: number; z: number } {
  let bestX = clamp(seedX, -world.HALF_WORLD_W + 24, world.HALF_WORLD_W - 24)
  let bestZ = clamp(seedZ, -world.HALF_WORLD_D + 24, world.HALF_WORLD_D - 24)
  let bestScore = -1e9

  const radii = [0, 12, 24, 36]
  for (let rIdx = 0; rIdx < radii.length; rIdx++) {
    const r = radii[rIdx]
    const steps = r === 0 ? 1 : 12
    for (let k = 0; k < steps; k++) {
      const ang = (k / steps) * Math.PI * 2.0
      const cx = clamp(seedX + Math.cos(ang) * r, -world.HALF_WORLD_W + 24, world.HALF_WORLD_W - 24)
      const cz = clamp(seedZ + Math.sin(ang) * r, -world.HALF_WORLD_D + 24, world.HALF_WORLD_D - 24)
      if (world.isReservoirWater(cx, cz) || world.isTailraceWater(cx, cz)) continue
      const biome = world.biomeSampler.sampleBiome(cx, cz)
      if (biome.built > 0.35 || biome.rock > 0.6) continue
      const score = biome.forest * 1.1 + biome.meadow * 0.65 + biome.ndvi * 0.5 - r * 0.004
      if (score > bestScore) {
        bestScore = score
        bestX = cx
        bestZ = cz
      }
    }
  }

  const terrainY = world.getTerrainHeight(bestX, bestZ)
  return {
    x: bestX,
    y: terrainY + 4.8,
    z: bestZ,
  }
}

function discoverCayNeuAnchors(
  world: NaHangWorldModel,
  placedStructures: ReadonlyArray<PlacedStructureRecord>,
): WindTriggeredAnchor[] {
  const anchors: WindTriggeredAnchor[] = []
  const targetIds = ['cay_neu_tay_village_plaza', 'cay_neu_riverside_festival']

  for (let t = 0; t < targetIds.length; t++) {
    const wantedId = targetIds[t]
    for (let i = 0; i < placedStructures.length; i++) {
      const rec = placedStructures[i]
      if (rec.id === wantedId) {
        anchors.push({
          id: rec.id,
          x: rec.worldX,
          // Exact 3D top of the 9.8m curved Cây Nêu pole where ceremonial khánh tre chimes hang (~8.8m)
          y: rec.worldY + 8.8,
          z: rec.worldZ,
          pitchScale: t === 0 ? 1.0 : 1.035,
          prevGust: 0,
          nextAllowedSec: 0.4 + t * 0.7,
        })
        break
      }
    }
  }

  // Fallback if partial/synthetic test fixtures omit placedStructures entries
  if (anchors.length === 0) {
    for (let i = 0; i < placedStructures.length; i++) {
      const rec = placedStructures[i]
      if (rec.id.includes('cay_neu')) {
        anchors.push({
          id: rec.id,
          x: rec.worldX,
          y: rec.worldY + 8.8,
          z: rec.worldZ,
          pitchScale: 1.0 + anchors.length * 0.03,
          prevGust: 0,
          nextAllowedSec: 0.5,
        })
      }
    }
  }
  if (anchors.length === 0) {
    const westLm = world.landmarks.tay_homestead_west_2
    const campLm = world.landmarks.na_hang_camping
    const westX = westLm.x + 14.0
    const westZ = westLm.z + 10.0
    const campX = campLm.x + 12.0
    const campZ = campLm.z - 8.0
    anchors.push(
      {
        id: 'cay_neu_tay_village_plaza',
        x: westX,
        y: world.getTerrainHeight(westX, westZ) + 8.8,
        z: westZ,
        pitchScale: 1.0,
        prevGust: 0,
        nextAllowedSec: 0.4,
      },
      {
        id: 'cay_neu_riverside_festival',
        x: campX,
        y: world.getTerrainHeight(campX, campZ) + 8.8,
        z: campZ,
        pitchScale: 1.035,
        prevGust: 0,
        nextAllowedSec: 1.1,
      },
    )
  }

  return anchors
}

function discoverBambooGroveAnchors(world: NaHangWorldModel): WindTriggeredAnchor[] {
  const lm = world.landmarks
  const seeds: ReadonlyArray<{ id: string; x: number; z: number; pitchScale: number }> = [
    // 1. Western Tày hillside bamboo margin above stilt homesteads
    {
      id: 'bamboo_grove_tay_hillside_west',
      x: lm.tay_homestead_west_2.x - 24.0,
      z: lm.tay_homestead_west_2.z - 18.0,
      pitchScale: 0.96,
    },
    // 2. Sông Gâm NW riverbank bamboo grove between La Cà Quán & Gâm River Bridge
    {
      id: 'bamboo_grove_gam_riverbank_nw',
      x: (lm.la_ca_quan_cafe.x + lm.gam_river_bridge.x) * 0.5 - 14.0,
      z: (lm.la_ca_quan_cafe.z + lm.gam_river_bridge.z) * 0.5 + 10.0,
      pitchScale: 1.04,
    },
    // 3. Southern riverside & foothill bamboo grove between Na Hang Camping & South Homesteads
    {
      id: 'bamboo_grove_riverside_south',
      x: (lm.na_hang_camping.x + lm.tay_homestead_south_1.x) * 0.5 + 12.0,
      z: (lm.na_hang_camping.z + lm.tay_homestead_south_1.z) * 0.5 - 12.0,
      pitchScale: 0.92,
    },
    // 4. Reservoir cove hillside bamboo clump near Hào Nam Pier / Eastern Island
    {
      id: 'bamboo_grove_reservoir_cove_east',
      x: lm.hao_nam_pier.x + 28.0,
      z: lm.hao_nam_pier.z - 22.0,
      pitchScale: 1.08,
    },
  ]

  const out: WindTriggeredAnchor[] = []
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i]
    const pos = resolveDryVegetatedBambooSpot(world, s.x, s.z)
    out.push({
      id: s.id,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      pitchScale: s.pitchScale,
      prevGust: 0,
      nextAllowedSec: 0.6 + i * 0.55,
    })
  }
  return out
}

function discoverVillageRoofAnchors(
  world: NaHangWorldModel,
  placedStructures: ReadonlyArray<PlacedStructureRecord>,
): VillageRoofAnchor[] {
  const roofs: VillageRoofAnchor[] = []

  const pushUniqueRoof = (
    id: string,
    x: number,
    groundY: number,
    z: number,
    eaveOffsetY: number,
    isTerracotta: boolean,
  ): void => {
    for (let i = 0; i < roofs.length; i++) {
      if (Math.hypot(roofs[i].x - x, roofs[i].z - z) < 5.5) return
    }
    roofs.push({
      id,
      x,
      groundY,
      eaveY: groundY + eaveOffsetY,
      z,
      isTerracotta,
    })
  }

  for (let i = 0; i < placedStructures.length; i++) {
    const rec = placedStructures[i]
    const lmId = rec.landmarkId ?? ''
    const isCafe = rec.id === 'la_ca_quan_cafe' || lmId === 'la_ca_quan_cafe'
    const isTayHomestead =
      rec.id.startsWith('tay_homestead_') || lmId.startsWith('tay_homestead_')
    if (!isCafe && !isTayHomestead) continue

    const isTerracotta =
      isCafe ||
      rec.id.includes('west_1') ||
      rec.id.includes('west_3') ||
      rec.id.includes('south_1') ||
      rec.id.includes('south_3')
    pushUniqueRoof(rec.id, rec.worldX, rec.worldY, rec.worldZ, isCafe ? 3.25 : 4.35, isTerracotta)
  }

  if (roofs.length === 0) {
    for (let i = 0; i < FALLBACK_ROOF_LANDMARK_IDS.length; i++) {
      const id = FALLBACK_ROOF_LANDMARK_IDS[i]
      const lm = world.landmarks[id]
      const isCafe = id === 'la_ca_quan_cafe'
      const isTerracotta = isCafe || (i & 1) === 1
      pushUniqueRoof(id, lm.x, lm.y, lm.z, isCafe ? 3.25 : 4.35, isTerracotta)
    }
  }

  return roofs
}

// ============================================================================
// Main Specialist Factory
// ============================================================================

export function createWeatherAndAmbienceAudio(
  deps: SpecialistWorldInitDeps,
): SpatialAudioSpecialistModule {
  const { ctx, pool, assetBank, world, placedStructures } = deps
  const { pinkNoise, brownNoise, waterTextureNoise } = pool.sharedBuffers
  const rng = createDeterministicRng(20261114)

  let disposed = false
  const continuousSources: AudioBufferSourceNode[] = []
  const internalNodes: AudioNode[] = []
  const managedLoops: ManagedAssetLoopHandle[] = []
  const activeOneShots = new Set<ActiveOneShotCleanup>()

  /** Generates a natural ±6% (`[0.94..1.06]`) pitch multiplier for organic `.ogg` one-shot variety */
  const samplePitchJitter6Pct = (): number => 0.94 + rng() * 0.12

  const bindAssetLoop = (options: {
    assetId: string
    destination: AudioNode
    fallbackGainNode: GainNode
    fallbackSources?: ReadonlyArray<AudioScheduledSourceNode>
    playbackRate?: number
    offsetRatio?: number
    trimGain?: number
  }): ManagedAssetLoopHandle | null => {
    if (!assetBank) return null
    const handle = assetBank.bindManagedLoop(options)
    managedLoops.push(handle)
    return handle
  }

  const spawnLoopingNoise = (
    buffer: AudioBuffer,
    offsetSec: number,
    playbackRate = 1.0,
  ): AudioBufferSourceNode => {
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.playbackRate.value = playbackRate
    src.start(ctx.currentTime, safeBufferOffset(buffer, offsetSec))
    continuousSources.push(src)
    return src
  }

  const registerEphemeralChain = (
    primarySource: AudioScheduledSourceNode,
    allSources: ReadonlyArray<AudioScheduledSourceNode>,
    nodesToDisconnect: ReadonlyArray<AudioNode>,
  ): void => {
    let cleaned = false
    const handle: ActiveOneShotCleanup = {
      disposeNow: () => {
        if (cleaned) return
        cleaned = true
        activeOneShots.delete(handle)
        for (let i = 0; i < allSources.length; i++) {
          try {
            allSources[i].stop()
          } catch {
            // Already stopped
          }
          try {
            allSources[i].disconnect()
          } catch {
            // Ignore
          }
        }
        for (let i = 0; i < nodesToDisconnect.length; i++) {
          try {
            nodesToDisconnect[i].disconnect()
          } catch {
            // Ignore
          }
        }
      },
    }
    activeOneShots.add(handle)
    primarySource.onended = () => {
      if (cleaned) return
      cleaned = true
      activeOneShots.delete(handle)
      for (let i = 0; i < allSources.length; i++) {
        try {
          allSources[i].disconnect()
        } catch {
          // Ignore
        }
      }
      for (let i = 0; i < nodesToDisconnect.length; i++) {
        try {
          nodesToDisconnect[i].disconnect()
        } catch {
          // Ignore
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 1. Four Orbiting 3D Canopy-Wind Emitters (`wind_canopy_loop` + `sampleTravelingWindGust`)
  // --------------------------------------------------------------------------
  const canopyVoices: CanopyWindVoiceState[] = []
  for (let i = 0; i < CANOPY_QUADRANT_SPECS.length; i++) {
    const spec = CANOPY_QUADRANT_SPECS[i]
    const voice = pool.acquireContinuousVoice({
      id: spec.id,
      category: 'weather',
      panningModel: 'HRTF',
      refDistance: 24,
      maxDistance: 320,
      rolloffFactor: 1.0,
      enableOcclusion: false,
    })

    // Procedural fallback bus (automatically crossfaded to 0 once `wind_canopy_loop.ogg` decodes)
    const fallbackGain = ctx.createGain()
    fallbackGain.gain.value = 1.0
    fallbackGain.connect(voice.input)

    const noiseSrc = spawnLoopingNoise(pinkNoise, spec.startOffsetSec, spec.playbackRate)

    // Primary resonant broadleaf rustle band (`520 -> 1850 Hz` driven by exact shader wind gust)
    const leafBandFilter = ctx.createBiquadFilter()
    leafBandFilter.type = 'bandpass'
    leafBandFilter.frequency.value = 720
    leafBandFilter.Q.value = 1.25
    const leafGain = ctx.createGain()
    leafGain.gain.value = 0.78

    // Warm bough & grass under-swell (`280–460 Hz` so foliage feels lush & wooden, never thin)
    const boughWarmFilter = ctx.createBiquadFilter()
    boughWarmFilter.type = 'bandpass'
    boughWarmFilter.frequency.value = 330
    boughWarmFilter.Q.value = 0.85
    const boughGain = ctx.createGain()
    boughGain.gain.value = 0.42

    // Delicate sunlit leaf-tip shimmer on stronger gust crests (`2.2–3.3 kHz`)
    const tipFlutterFilter = ctx.createBiquadFilter()
    tipFlutterFilter.type = 'bandpass'
    tipFlutterFilter.frequency.value = 2550
    tipFlutterFilter.Q.value = 1.4
    const tipFlutterGain = ctx.createGain()
    tipFlutterGain.gain.value = 0.08

    noiseSrc.connect(leafBandFilter)
    leafBandFilter.connect(leafGain)
    leafGain.connect(fallbackGain)

    noiseSrc.connect(boughWarmFilter)
    boughWarmFilter.connect(boughGain)
    boughGain.connect(fallbackGain)

    noiseSrc.connect(tipFlutterFilter)
    tipFlutterFilter.connect(tipFlutterGain)
    tipFlutterGain.connect(fallbackGain)

    // Real 48 kHz `.ogg` canopy-leaf field recording shaped dynamically by traveling wind gusts
    const assetGustFilter = ctx.createBiquadFilter()
    assetGustFilter.type = 'lowpass'
    assetGustFilter.frequency.value = 4600
    assetGustFilter.Q.value = 0.65
    assetGustFilter.connect(voice.input)

    const assetLoop = bindAssetLoop({
      assetId: 'wind_canopy_loop',
      destination: assetGustFilter,
      fallbackGainNode: fallbackGain,
      fallbackSources: [noiseSrc],
      playbackRate: 1.0,
      offsetRatio: spec.assetOffsetRatio,
      trimGain: 0.96,
    })

    internalNodes.push(
      fallbackGain,
      leafBandFilter,
      leafGain,
      boughWarmFilter,
      boughGain,
      tipFlutterFilter,
      tipFlutterGain,
      assetGustFilter,
    )

    canopyVoices.push({
      voice,
      dirX: spec.dirX,
      dirZ: spec.dirZ,
      leafBandFilter,
      boughWarmFilter,
      tipFlutterFilter,
      tipFlutterGain,
      assetGustFilter,
      assetLoop,
      x: 0,
      y: 100,
      z: 0,
      initialized: false,
    })
  }

  // --------------------------------------------------------------------------
  // 2. Elevation-Aware Open-Altitude Ridge Breeze (`wind_ridge_loop`, `> world.DAM_CREST_Y - 8`)
  // --------------------------------------------------------------------------
  const ridgeVoiceHandle = pool.acquireContinuousVoice({
    id: 'weather_ridge_breeze',
    category: 'weather',
    panningModel: 'HRTF',
    refDistance: 28,
    maxDistance: 360,
    rolloffFactor: 0.88,
    enableOcclusion: false,
  })
  const ridgeFallbackGain = ctx.createGain()
  ridgeFallbackGain.gain.value = 1.0
  ridgeFallbackGain.connect(ridgeVoiceHandle.input)

  const ridgeBrownSrc = spawnLoopingNoise(brownNoise, 1.73, 0.96)
  const ridgePinkSrc = spawnLoopingNoise(pinkNoise, 2.89, 1.01)

  const ridgeWashFilter = ctx.createBiquadFilter()
  ridgeWashFilter.type = 'bandpass'
  ridgeWashFilter.frequency.value = 340
  ridgeWashFilter.Q.value = 1.15
  const ridgeWashGain = ctx.createGain()
  ridgeWashGain.gain.value = 0.68

  // Airy Aeolian mountain-crest whistle resonance (`420–680 Hz`, soft musical Q)
  const ridgeWhistleFilter = ctx.createBiquadFilter()
  ridgeWhistleFilter.type = 'bandpass'
  ridgeWhistleFilter.frequency.value = 510
  ridgeWhistleFilter.Q.value = 3.8
  const ridgeWhistleGain = ctx.createGain()
  ridgeWhistleGain.gain.value = 0.22

  ridgeBrownSrc.connect(ridgeWashFilter)
  ridgePinkSrc.connect(ridgeWashFilter)
  ridgeWashFilter.connect(ridgeWashGain)
  ridgeWashGain.connect(ridgeFallbackGain)

  ridgePinkSrc.connect(ridgeWhistleFilter)
  ridgeWhistleFilter.connect(ridgeWhistleGain)
  ridgeWhistleGain.connect(ridgeFallbackGain)

  const ridgeAssetFilter = ctx.createBiquadFilter()
  ridgeAssetFilter.type = 'lowpass'
  ridgeAssetFilter.frequency.value = 4800
  ridgeAssetFilter.Q.value = 0.65
  ridgeAssetFilter.connect(ridgeVoiceHandle.input)

  const ridgeAssetLoop = bindAssetLoop({
    assetId: 'wind_ridge_loop',
    destination: ridgeAssetFilter,
    fallbackGainNode: ridgeFallbackGain,
    fallbackSources: [ridgeBrownSrc, ridgePinkSrc],
    playbackRate: 0.98,
    offsetRatio: 0.19,
    trimGain: 0.95,
  })

  internalNodes.push(
    ridgeFallbackGain,
    ridgeWashFilter,
    ridgeWashGain,
    ridgeWhistleFilter,
    ridgeWhistleGain,
    ridgeAssetFilter,
  )

  const ridgeState: RidgeBreezeVoiceState = {
    voice: ridgeVoiceHandle,
    washFilter: ridgeWashFilter,
    whistleFilter: ridgeWhistleFilter,
    whistleGain: ridgeWhistleGain,
    assetFilter: ridgeAssetFilter,
    assetLoop: ridgeAssetLoop,
    x: 0,
    y: world.DAM_CREST_Y + 4,
    z: 0,
    initialized: false,
  }

  // --------------------------------------------------------------------------
  // 3. Multi-Surface 3D Spatialized Rainfall Continuous Voices
  // --------------------------------------------------------------------------
  // 3A. Overhead / Surrounding Canopy & Ground Rain-Patter Triad (`rain_canopy_loop`)
  const rainTriadVoices: RainTriadVoiceState[] = []
  for (let i = 0; i < RAIN_TRIAD_SPECS.length; i++) {
    const spec = RAIN_TRIAD_SPECS[i]
    const voice = pool.acquireContinuousVoice({
      id: spec.id,
      category: 'weather',
      panningModel: 'HRTF',
      refDistance: 18,
      maxDistance: 220,
      rolloffFactor: 0.95,
      enableOcclusion: false,
    })

    const triadFallbackGain = ctx.createGain()
    triadFallbackGain.gain.value = 1.0
    triadFallbackGain.connect(voice.input)

    const waterSrc = spawnLoopingNoise(waterTextureNoise, spec.waterOffsetSec, 0.98 + i * 0.03)
    const pinkSrc = spawnLoopingNoise(pinkNoise, spec.pinkOffsetSec, 1.01 - i * 0.02)

    // Gentle sunlit leaf-patter band (`1.1–4.2 kHz`, prominent in `sun_shower_rainbow`)
    const leafFilter = ctx.createBiquadFilter()
    leafFilter.type = 'bandpass'
    leafFilter.frequency.value = spec.leafCenterHz
    leafFilter.Q.value = 0.88
    const leafGain = ctx.createGain()
    leafGain.gain.value = 0.65

    // Deep tropical downpour curtain body (`450–1200 Hz`, swells in `tropical_rain` & `monsoon_storm`)
    const bodyFilter = ctx.createBiquadFilter()
    bodyFilter.type = 'bandpass'
    bodyFilter.frequency.value = spec.bodyCenterHz
    bodyFilter.Q.value = 0.78
    const bodyGain = ctx.createGain()
    bodyGain.gain.value = 0.08

    waterSrc.connect(leafFilter)
    leafFilter.connect(leafGain)
    leafGain.connect(triadFallbackGain)

    pinkSrc.connect(bodyFilter)
    waterSrc.connect(bodyFilter)
    bodyFilter.connect(bodyGain)
    bodyGain.connect(triadFallbackGain)

    // Shapes `.ogg` canopy-rain weight from airy sun-shower patter to full monsoon body
    const assetBodyShelf = ctx.createBiquadFilter()
    assetBodyShelf.type = 'lowshelf'
    assetBodyShelf.frequency.value = 620
    assetBodyShelf.gain.value = -1.5
    assetBodyShelf.connect(voice.input)

    const assetLoop = bindAssetLoop({
      assetId: 'rain_canopy_loop',
      destination: assetBodyShelf,
      fallbackGainNode: triadFallbackGain,
      fallbackSources: [waterSrc, pinkSrc],
      playbackRate: spec.assetBaseRate,
      offsetRatio: spec.assetOffsetRatio,
      trimGain: 0.94,
    })

    internalNodes.push(
      triadFallbackGain,
      leafFilter,
      leafGain,
      bodyFilter,
      bodyGain,
      assetBodyShelf,
    )

    rainTriadVoices.push({
      voice,
      dirX: spec.dirX,
      dirZ: spec.dirZ,
      leafCenterHz: spec.leafCenterHz,
      assetBaseRate: spec.assetBaseRate,
      leafFilter,
      leafGain,
      bodyFilter,
      bodyGain,
      assetBodyShelf,
      assetLoop,
      x: 0,
      y: 100,
      z: 0,
      initialized: false,
    })
  }

  // 3B. Water-Surface Rain Shimmer (`rain_canopy_loop` high-passed for silky droplet-on-water hiss within `55m`)
  const waterRainHandle = pool.acquireContinuousVoice({
    id: 'weather_rain_water_shimmer',
    category: 'weather',
    panningModel: 'HRTF',
    refDistance: 16,
    maxDistance: 155,
    rolloffFactor: 1.05,
    enableOcclusion: false,
  })
  const waterFallbackGain = ctx.createGain()
  waterFallbackGain.gain.value = 1.0
  waterFallbackGain.connect(waterRainHandle.input)

  const waterShimmerSrc = spawnLoopingNoise(waterTextureNoise, 1.37, 1.06)
  const waterHp = ctx.createBiquadFilter()
  waterHp.type = 'highpass'
  waterHp.frequency.value = 2380
  waterHp.Q.value = 0.65
  const shimmerFilterA = ctx.createBiquadFilter()
  shimmerFilterA.type = 'bandpass'
  shimmerFilterA.frequency.value = 3450
  shimmerFilterA.Q.value = 0.82
  const shimmerFilterB = ctx.createBiquadFilter()
  shimmerFilterB.type = 'bandpass'
  shimmerFilterB.frequency.value = 5150
  shimmerFilterB.Q.value = 0.95
  const waterLp = ctx.createBiquadFilter()
  waterLp.type = 'lowpass'
  waterLp.frequency.value = 6450
  waterLp.Q.value = 0.6
  const waterMixGain = ctx.createGain()
  waterMixGain.gain.value = 0.72

  waterShimmerSrc.connect(waterHp)
  waterHp.connect(shimmerFilterA)
  waterHp.connect(shimmerFilterB)
  shimmerFilterA.connect(waterLp)
  shimmerFilterB.connect(waterLp)
  waterLp.connect(waterMixGain)
  waterMixGain.connect(waterFallbackGain)

  const waterAssetHp = ctx.createBiquadFilter()
  waterAssetHp.type = 'highpass'
  waterAssetHp.frequency.value = 1480
  waterAssetHp.Q.value = 0.65
  waterAssetHp.connect(waterRainHandle.input)

  const waterAssetLoop = bindAssetLoop({
    assetId: 'rain_canopy_loop',
    destination: waterAssetHp,
    fallbackGainNode: waterFallbackGain,
    fallbackSources: [waterShimmerSrc],
    playbackRate: 1.06,
    offsetRatio: 0.53,
    trimGain: 0.92,
  })

  internalNodes.push(
    waterFallbackGain,
    waterHp,
    shimmerFilterA,
    shimmerFilterB,
    waterLp,
    waterMixGain,
    waterAssetHp,
  )

  const waterRainState: WaterRainVoiceState = {
    voice: waterRainHandle,
    shimmerFilterA,
    shimmerFilterB,
    assetLoop: waterAssetLoop,
    x: 0,
    y: world.TAILRACE_WATER_Y,
    z: 0,
    smoothedProx: 0,
    initialized: false,
  }

  // 3C. Cozy Village Roof Eaves Rain Patter (`rain_eaves_loop` within `38m` of village buildings)
  const roofRainHandle = pool.acquireContinuousVoice({
    id: 'weather_rain_roof_eaves',
    category: 'weather',
    panningModel: 'HRTF',
    refDistance: 9,
    maxDistance: 68,
    rolloffFactor: 1.15,
    enableOcclusion: false,
  })
  const roofFallbackGain = ctx.createGain()
  roofFallbackGain.gain.value = 1.0
  roofFallbackGain.connect(roofRainHandle.input)

  const roofWaterSrc = spawnLoopingNoise(waterTextureNoise, 3.11, 0.95)
  const roofPinkSrc = spawnLoopingNoise(pinkNoise, 0.53, 0.99)

  const roofThatchFilter = ctx.createBiquadFilter()
  roofThatchFilter.type = 'bandpass'
  roofThatchFilter.frequency.value = 840
  roofThatchFilter.Q.value = 1.2
  const roofThatchGain = ctx.createGain()
  roofThatchGain.gain.value = 0.58

  const roofTileFilter = ctx.createBiquadFilter()
  roofTileFilter.type = 'bandpass'
  roofTileFilter.frequency.value = 1580
  roofTileFilter.Q.value = 1.12
  const roofTileGain = ctx.createGain()
  roofTileGain.gain.value = 0.52

  const roofCapLp = ctx.createBiquadFilter()
  roofCapLp.type = 'lowpass'
  roofCapLp.frequency.value = 2100
  roofCapLp.Q.value = 0.65

  roofPinkSrc.connect(roofThatchFilter)
  roofWaterSrc.connect(roofThatchFilter)
  roofThatchFilter.connect(roofThatchGain)
  roofThatchGain.connect(roofCapLp)

  roofWaterSrc.connect(roofTileFilter)
  roofTileFilter.connect(roofTileGain)
  roofTileGain.connect(roofCapLp)

  roofCapLp.connect(roofFallbackGain)

  const roofAssetResonator = ctx.createBiquadFilter()
  roofAssetResonator.type = 'peaking'
  roofAssetResonator.frequency.value = 1360
  roofAssetResonator.Q.value = 0.9
  roofAssetResonator.gain.value = 2.0
  roofAssetResonator.connect(roofRainHandle.input)

  const roofAssetLoop = bindAssetLoop({
    assetId: 'rain_eaves_loop',
    destination: roofAssetResonator,
    fallbackGainNode: roofFallbackGain,
    fallbackSources: [roofWaterSrc, roofPinkSrc],
    playbackRate: 1.0,
    offsetRatio: 0.17,
    trimGain: 0.96,
  })

  internalNodes.push(
    roofFallbackGain,
    roofThatchFilter,
    roofThatchGain,
    roofTileFilter,
    roofTileGain,
    roofCapLp,
    roofAssetResonator,
  )

  const roofRainState: RoofRainVoiceState = {
    voice: roofRainHandle,
    thatchFilter: roofThatchFilter,
    tileFilter: roofTileFilter,
    assetResonator: roofAssetResonator,
    assetLoop: roofAssetLoop,
    x: 0,
    y: 50,
    z: 0,
    smoothedProx: 0,
    initialized: false,
  }

  // --------------------------------------------------------------------------
  // 4. Discover World Anchors (`Cây Nêu`, 4 Bamboo Groves, Village Roofs)
  // --------------------------------------------------------------------------
  const cayNeuAnchors = discoverCayNeuAnchors(world, placedStructures)
  const bambooGroveAnchors = discoverBambooGroveAnchors(world)
  const villageRoofAnchors = discoverVillageRoofAnchors(world, placedStructures)

  // --------------------------------------------------------------------------
  // 5. Discrete 3D HRTF One-Shot Triggers (Asset-First `.ogg` + Procedural Fallback)
  // --------------------------------------------------------------------------

  /**
   * Triggers `mist_drip_01` (`±6%` pitch variation) into a 3D HRTF slot for `morning_valley_mist`
   * forest dew-drips and cozy roof-eave raindrop plinks, falling back to Minnaert droplet synthesis
   * only when `playOneShot` returns `null`.
   */
  const triggerDropletPlink = (
    x: number,
    y: number,
    z: number,
    baseHz: number,
    gainLevel: number,
    isCeramicEave: boolean,
  ): void => {
    const hasDripAsset = assetBank?.getBuffer('mist_drip_01') !== null && assetBank !== undefined
    const slot = pool.acquireOneShotSlot('weather', x, y, z, hasDripAsset ? 1.08 : 0.42, {
      refDistance: isCeramicEave ? 5.5 : 6.5,
      maxDistance: isCeramicEave ? 42 : 52,
      rolloffFactor: 1.25,
      enableOcclusion: !isCeramicEave,
    })
    if (!slot) return

    const t0 = slot.startTime + 0.004
    const assetPlayed =
      assetBank?.playOneShot({
        assetId: 'mist_drip_01',
        destination: slot.input,
        startTime: t0,
        gain: clamp(gainLevel * 2.1, 0.14, 0.5),
        playbackRate: samplePitchJitter6Pct(),
        maxDurationSec: 1.05,
      }) ?? null
    if (assetPlayed !== null) return

    const nyquistSafe = Math.min(ctx.sampleRate * 0.44, 16000)

    const outGain = ctx.createGain()
    paramSetValue(outGain.gain, 0.0001, t0)
    paramLinearRamp(outGain.gain, gainLevel, t0 + 0.0055)
    paramExpRamp(outGain.gain, 0.0001, t0 + 0.24)
    paramLinearRamp(outGain.gain, 0.0, t0 + 0.26)

    const bodyResonator = ctx.createBiquadFilter()
    bodyResonator.type = 'bandpass'
    paramSetValue(bodyResonator.frequency, clamp(baseHz * 1.22, 420, nyquistSafe), t0)
    bodyResonator.Q.value = isCeramicEave ? 2.4 : 1.75

    // Primary Minnaert air-bubble cavity resonance (characteristic upward pitch sweep!)
    const osc1 = ctx.createOscillator()
    osc1.type = 'triangle'
    const fStart = clamp(baseHz, 420, nyquistSafe * 0.65)
    const fEnd = clamp(baseHz * 1.38, 520, nyquistSafe)
    paramSetValue(osc1.frequency, fStart, t0)
    paramExpRamp(osc1.frequency, fEnd, t0 + 0.036)

    // Secondary modal water/jar ring partial
    const osc2 = ctx.createOscillator()
    osc2.type = 'sine'
    const f2 = clamp(baseHz * (isCeramicEave ? 2.18 : 2.46), 800, nyquistSafe)
    paramSetValue(osc2.frequency, f2, t0)
    paramExpRamp(osc2.frequency, clamp(f2 * 1.12, 900, nyquistSafe), t0 + 0.028)
    const osc2Gain = ctx.createGain()
    paramSetValue(osc2Gain.gain, 0.0001, t0)
    paramLinearRamp(osc2Gain.gain, 0.24, t0 + 0.0045)
    paramExpRamp(osc2Gain.gain, 0.0001, t0 + 0.075)

    // Micro-droplet surface impact velvet transient
    const tapSrc = ctx.createBufferSource()
    tapSrc.buffer = waterTextureNoise
    const tapFilter = ctx.createBiquadFilter()
    tapFilter.type = 'bandpass'
    tapFilter.frequency.value = isCeramicEave ? 1320 : 1780
    tapFilter.Q.value = 1.9
    const tapGain = ctx.createGain()
    paramSetValue(tapGain.gain, 0.0001, t0)
    paramLinearRamp(tapGain.gain, 0.26, t0 + 0.0042)
    paramExpRamp(tapGain.gain, 0.0001, t0 + 0.026)

    osc1.connect(bodyResonator)
    osc2.connect(osc2Gain)
    osc2Gain.connect(bodyResonator)
    tapSrc.connect(tapFilter)
    tapFilter.connect(tapGain)
    tapGain.connect(bodyResonator)

    bodyResonator.connect(outGain)
    outGain.connect(slot.input)

    osc1.start(t0)
    osc2.start(t0)
    tapSrc.start(t0, safeBufferOffset(waterTextureNoise, rng() * 3.5), 0.05)

    osc1.stop(t0 + 0.28)
    osc2.stop(t0 + 0.11)
    tapSrc.stop(t0 + 0.045)

    registerEphemeralChain(
      osc1,
      [osc1, osc2, tapSrc],
      [osc2Gain, tapFilter, tapGain, bodyResonator, outGain],
    )
  }

  /**
   * Hollow Bamboo Culm Knock (`bamboo_chime_01` with `±6%` pitch variation, falling back to
   * `390 / 610 / 940 Hz` woody cylindrical tube modal synthesis when `null`) triggered when
   * `sampleTravelingWindGust` peaks > 0.48.
   */
  const triggerBambooCulmKnock = (anchor: WindTriggeredAnchor, gustStrength: number): void => {
    const hasBambooAsset = assetBank?.getBuffer('bamboo_chime_01') !== null && assetBank !== undefined
    const slot = pool.acquireOneShotSlot('weather', anchor.x, anchor.y, anchor.z, hasBambooAsset ? 2.35 : 0.62, {
      refDistance: 12,
      maxDistance: 148,
      rolloffFactor: 1.12,
      enableOcclusion: true,
    })
    if (!slot) return

    const baseNow = slot.startTime + 0.004
    const intensity = clamp((gustStrength - 0.44) / 0.52, 0.28, 1.0)

    const assetPlayed =
      assetBank?.playOneShot({
        assetId: 'bamboo_chime_01',
        destination: slot.input,
        startTime: baseNow,
        gain: 0.42 * intensity,
        playbackRate: samplePitchJitter6Pct(),
        maxDurationSec: 2.3,
      }) ?? null
    if (assetPlayed !== null) return

    const hasReboundTok = gustStrength > 0.56 && rng() > 0.32
    const strikeCount = hasReboundTok ? 2 : 1

    const sources: AudioScheduledSourceNode[] = []
    const nodes: AudioNode[] = []

    const masterOut = ctx.createGain()
    masterOut.gain.value = 1.0
    const woodyBodyLp = ctx.createBiquadFilter()
    woodyBodyLp.type = 'lowpass'
    woodyBodyLp.frequency.value = 1780
    woodyBodyLp.Q.value = 0.85
    woodyBodyLp.connect(masterOut)
    masterOut.connect(slot.input)
    nodes.push(woodyBodyLp, masterOut)

    let lastPrimaryOsc: OscillatorNode | null = null

    for (let sIdx = 0; sIdx < strikeCount; sIdx++) {
      const strikeDelay = sIdx === 0 ? 0 : 0.115 + rng() * 0.065
      const t0 = baseNow + strikeDelay
      const strikeScale = sIdx === 0 ? 1.0 : 0.54 + rng() * 0.16
      const culmPitch = anchor.pitchScale * (sIdx === 0 ? 0.97 + rng() * 0.06 : 1.04 + rng() * 0.06)

      // 1. Dry woody bamboo-rind contact transient (`pinkNoise` bandpass)
      const barkSrc = ctx.createBufferSource()
      barkSrc.buffer = pinkNoise
      const barkBp = ctx.createBiquadFilter()
      barkBp.type = 'bandpass'
      barkBp.frequency.value = 790 * culmPitch
      barkBp.Q.value = 2.9
      const barkGain = ctx.createGain()
      paramSetValue(barkGain.gain, 0.0001, t0)
      paramLinearRamp(barkGain.gain, 0.24 * intensity * strikeScale, t0 + 0.0042)
      paramExpRamp(barkGain.gain, 0.0001, t0 + 0.024)

      barkSrc.connect(barkBp)
      barkBp.connect(barkGain)
      barkGain.connect(woodyBodyLp)
      barkSrc.start(t0, safeBufferOffset(pinkNoise, rng() * 3.6), 0.04)
      barkSrc.stop(t0 + 0.035)
      sources.push(barkSrc)
      nodes.push(barkBp, barkGain)

      // 2. Three Hollow Cylindrical Tube Modes (`390 Hz / 610 Hz / 940 Hz`)
      const modeWeights: readonly [number, number, number] = [0.24, 0.155, 0.085]
      const modeDecays: readonly [number, number, number] = [0.115, 0.078, 0.052]

      for (let m = 0; m < 3; m++) {
        const freq = BAMBOO_MODAL_HZ[m] * culmPitch
        const decay = modeDecays[m]
        const peak = modeWeights[m] * intensity * strikeScale

        const osc = ctx.createOscillator()
        osc.type = m === 0 ? 'triangle' : 'sine'
        paramSetValue(osc.frequency, freq * 1.032, t0)
        paramExpRamp(osc.frequency, freq, t0 + 0.016)

        const modeBp = ctx.createBiquadFilter()
        modeBp.type = 'bandpass'
        modeBp.frequency.value = freq
        modeBp.Q.value = 5.5 + m * 1.5

        const mGain = ctx.createGain()
        paramSetValue(mGain.gain, 0.0001, t0)
        paramLinearRamp(mGain.gain, Math.max(0.0002, peak), t0 + 0.0045)
        paramExpRamp(mGain.gain, 0.0001, t0 + decay)
        paramLinearRamp(mGain.gain, 0.0, t0 + decay + 0.008)

        osc.connect(modeBp)
        modeBp.connect(mGain)
        mGain.connect(woodyBodyLp)

        osc.start(t0)
        osc.stop(t0 + decay + 0.016)

        sources.push(osc)
        nodes.push(modeBp, mGain)
        if (m === 0) {
          lastPrimaryOsc = osc
        }
      }
    }

    if (lastPrimaryOsc) {
      registerEphemeralChain(lastPrimaryOsc, sources, nodes)
    }
  }

  /**
   * `Cây Nêu` Ceremonial Bamboo Wind Chimes (`bamboo_chime_01` with `±6%` pitch variation at exact
   * `worldY + 8.8m` pole tops, falling back to `D5, E5, G5, A5, B5` pentatonic synthesis when `null`).
   */
  const triggerCayNeuPentatonicChimes = (
    anchor: WindTriggeredAnchor,
    gustStrength: number,
  ): void => {
    const hasChimeAsset = assetBank?.getBuffer('bamboo_chime_01') !== null && assetBank !== undefined
    const slot = pool.acquireOneShotSlot('weather', anchor.x, anchor.y, anchor.z, hasChimeAsset ? 2.4 : 1.95, {
      refDistance: 11,
      maxDistance: 160,
      rolloffFactor: 1.08,
      enableOcclusion: true,
    })
    if (!slot) return

    const baseNow = slot.startTime + 0.005
    const intensity = clamp((gustStrength - 0.44) / 0.52, 0.32, 1.0)

    const assetPlayed =
      assetBank?.playOneShot({
        assetId: 'bamboo_chime_01',
        destination: slot.input,
        startTime: baseNow,
        gain: 0.48 * intensity,
        playbackRate: samplePitchJitter6Pct(),
        maxDurationSec: 2.35,
      }) ?? null
    if (assetPlayed !== null) return

    const noteCount = gustStrength > 0.68 ? 3 : 2
    const nyquistSafe = Math.min(ctx.sampleRate * 0.44, 15000)

    const sources: AudioScheduledSourceNode[] = []
    const nodes: AudioNode[] = []

    const warmChimeLp = ctx.createBiquadFilter()
    warmChimeLp.type = 'lowpass'
    warmChimeLp.frequency.value = 3950
    warmChimeLp.Q.value = 0.72
    warmChimeLp.connect(slot.input)
    nodes.push(warmChimeLp)

    let startIdx = Math.floor(rng() * CAY_NEU_PENTATONIC_HZ.length)
    let longestOsc: OscillatorNode | null = null

    for (let n = 0; n < noteCount; n++) {
      const stepOffset = n === 0 ? 0 : 1 + Math.floor(rng() * 2)
      const noteIdx = (startIdx + stepOffset) % CAY_NEU_PENTATONIC_HZ.length
      startIdx = noteIdx
      const f0 = CAY_NEU_PENTATONIC_HZ[noteIdx] * anchor.pitchScale
      const t0 = baseNow + n * (0.105 + rng() * 0.068)
      const noteVel = intensity * (1.0 - n * 0.14)
      const ringDur = 1.05 + rng() * 0.28

      // 1. Soft wooden clapper brush exciter (`pinkNoise` bandpass)
      const clapperSrc = ctx.createBufferSource()
      clapperSrc.buffer = pinkNoise
      const clapperBp = ctx.createBiquadFilter()
      clapperBp.type = 'bandpass'
      clapperBp.frequency.value = clamp(f0 * 2.1, 900, nyquistSafe)
      clapperBp.Q.value = 2.8
      const clapperGain = ctx.createGain()
      paramSetValue(clapperGain.gain, 0.0001, t0)
      paramLinearRamp(clapperGain.gain, 0.08 * noteVel, t0 + 0.0045)
      paramExpRamp(clapperGain.gain, 0.0001, t0 + 0.022)

      clapperSrc.connect(clapperBp)
      clapperBp.connect(clapperGain)
      clapperGain.connect(warmChimeLp)
      clapperSrc.start(t0, safeBufferOffset(pinkNoise, rng() * 3.4), 0.035)
      clapperSrc.stop(t0 + 0.03)
      sources.push(clapperSrc)
      nodes.push(clapperBp, clapperGain)

      // 2. Dual-operator warm FM + free-free tube/bronze modal partials (1.0x, 2.756x, 4.18x)
      const carrier = ctx.createOscillator()
      carrier.type = 'triangle'
      paramSetValue(carrier.frequency, f0, t0)

      const fmMod = ctx.createOscillator()
      fmMod.type = 'sine'
      paramSetValue(fmMod.frequency, clamp(f0 * 2.756, 600, nyquistSafe), t0)
      const fmDepth = ctx.createGain()
      paramSetValue(fmDepth.gain, f0 * 0.22 * noteVel, t0)
      paramExpRamp(fmDepth.gain, 0.01, t0 + 0.22)
      fmMod.connect(fmDepth)
      fmDepth.connect(carrier.frequency)

      const fundGain = ctx.createGain()
      paramSetValue(fundGain.gain, 0.0001, t0)
      paramLinearRamp(fundGain.gain, 0.145 * noteVel, t0 + 0.0055)
      paramExpRamp(fundGain.gain, 0.0001, t0 + ringDur)
      paramLinearRamp(fundGain.gain, 0.0, t0 + ringDur + 0.01)

      const mode2 = ctx.createOscillator()
      mode2.type = 'sine'
      paramSetValue(mode2.frequency, clamp(f0 * 2.756 + 1.8, 900, nyquistSafe), t0)
      const mode2Gain = ctx.createGain()
      paramSetValue(mode2Gain.gain, 0.0001, t0)
      paramLinearRamp(mode2Gain.gain, 0.048 * noteVel, t0 + 0.0045)
      paramExpRamp(mode2Gain.gain, 0.0001, t0 + ringDur * 0.44)

      const mode3 = ctx.createOscillator()
      mode3.type = 'sine'
      paramSetValue(mode3.frequency, clamp(f0 * 4.18, 1200, nyquistSafe), t0)
      const mode3Gain = ctx.createGain()
      paramSetValue(mode3Gain.gain, 0.0001, t0)
      paramLinearRamp(mode3Gain.gain, 0.018 * noteVel, t0 + 0.0042)
      paramExpRamp(mode3Gain.gain, 0.0001, t0 + ringDur * 0.22)

      carrier.connect(fundGain)
      fundGain.connect(warmChimeLp)
      mode2.connect(mode2Gain)
      mode2Gain.connect(warmChimeLp)
      mode3.connect(mode3Gain)
      mode3Gain.connect(warmChimeLp)

      carrier.start(t0)
      fmMod.start(t0)
      mode2.start(t0)
      mode3.start(t0)

      carrier.stop(t0 + ringDur + 0.02)
      fmMod.stop(t0 + 0.26)
      mode2.stop(t0 + ringDur * 0.46 + 0.02)
      mode3.stop(t0 + ringDur * 0.24 + 0.02)

      sources.push(carrier, fmMod, mode2, mode3)
      nodes.push(fmDepth, fundGain, mode2Gain, mode3Gain)
      longestOsc = carrier
    }

    if (longestOsc) {
      registerEphemeralChain(longestOsc, sources, nodes)
    }
  }

  /**
   * Schedules a single karst-ridge gorge reflection echo (`+0.55s` or `+1.25s`) at an opposite
   * valley azimuth using `thunder_distant_01` (`±6%` pitch variation), falling back to synthesis
   * only when `playOneShot` returns `null`.
   */
  const scheduleKarstGorgeEcho = (
    echoSlot: OneShotSpatialSlot,
    delaySec: number,
    echoGainScale: number,
    crackCenterHz: number,
    rumbleLowpassHz: number,
    tailDurationSec: number,
  ): void => {
    const tBase = echoSlot.startTime
    const tStart = tBase + delaySec

    const distantEchoPlayed =
      assetBank?.playOneShot({
        assetId: 'thunder_distant_01',
        destination: echoSlot.input,
        startTime: tStart,
        gain: echoGainScale,
        playbackRate: samplePitchJitter6Pct(),
        maxDurationSec: 5.2,
      }) ?? null
    if (distantEchoPlayed !== null) return

    const tEnd = tStart + tailDurationSec
    const sources: AudioScheduledSourceNode[] = []
    const nodes: AudioNode[] = []

    const echoMaster = ctx.createGain()
    echoMaster.gain.value = echoGainScale
    echoMaster.connect(echoSlot.input)
    nodes.push(echoMaster)

    // Reflected cliff-face mid-low roll (`95–340 Hz` darkened crack reflection)
    const cliffSrc = ctx.createBufferSource()
    cliffSrc.buffer = pinkNoise
    cliffSrc.loop = true
    cliffSrc.playbackRate.value = 0.86 + rng() * 0.1
    const cliffBp = ctx.createBiquadFilter()
    cliffBp.type = 'bandpass'
    paramSetValue(cliffBp.frequency, crackCenterHz * 1.18, tStart)
    paramExpRamp(cliffBp.frequency, Math.max(85, crackCenterHz * 0.62), tStart + 0.95)
    cliffBp.Q.value = 1.15
    const cliffEnv = ctx.createGain()
    paramSetValue(cliffEnv.gain, 0.0001, tBase)
    paramSetValue(cliffEnv.gain, 0.0001, tStart)
    paramLinearRamp(cliffEnv.gain, 0.34, tStart + 0.095)
    paramExpRamp(cliffEnv.gain, 0.0001, tStart + Math.min(1.45, tailDurationSec * 0.55))

    cliffSrc.connect(cliffBp)
    cliffBp.connect(cliffEnv)
    cliffEnv.connect(echoMaster)

    // Deep canyon sub-bass rumble tail (`42–105 Hz` `brownNoise`)
    const rumbleSrc = ctx.createBufferSource()
    rumbleSrc.buffer = brownNoise
    rumbleSrc.loop = true
    rumbleSrc.playbackRate.value = 0.76 + rng() * 0.14
    const rumbleHp = ctx.createBiquadFilter()
    rumbleHp.type = 'highpass'
    rumbleHp.frequency.value = 38
    rumbleHp.Q.value = 0.7
    const rumbleLp = ctx.createBiquadFilter()
    rumbleLp.type = 'lowpass'
    paramSetValue(rumbleLp.frequency, rumbleLowpassHz, tStart)
    paramExpRamp(rumbleLp.frequency, 48, tEnd)
    rumbleLp.Q.value = 1.35

    const rumbleEnv = ctx.createGain()
    paramSetValue(rumbleEnv.gain, 0.0001, tBase)
    paramSetValue(rumbleEnv.gain, 0.0001, tStart)
    paramLinearRamp(rumbleEnv.gain, 0.76, tStart + 0.28)
    paramExpRamp(rumbleEnv.gain, 0.32, tStart + tailDurationSec * 0.46)
    paramExpRamp(rumbleEnv.gain, 0.0001, tEnd)
    paramLinearRamp(rumbleEnv.gain, 0.0, tEnd + 0.015)

    rumbleSrc.connect(rumbleHp)
    rumbleHp.connect(rumbleLp)
    rumbleLp.connect(rumbleEnv)
    rumbleEnv.connect(echoMaster)

    cliffSrc.start(tStart, safeBufferOffset(pinkNoise, rng() * 3.7))
    cliffSrc.stop(tStart + 1.55)
    rumbleSrc.start(tStart, safeBufferOffset(brownNoise, rng() * 3.7))
    rumbleSrc.stop(tEnd + 0.03)

    sources.push(cliffSrc, rumbleSrc)
    nodes.push(cliffBp, cliffEnv, rumbleHp, rumbleLp, rumbleEnv)
    registerEphemeralChain(rumbleSrc, sources, nodes)
  }

  /**
   * 3D High-Altitude Storm-Cell Thunderclap (`monsoon_storm`):
   *  - Primary storm cell at `distance 180–420m`, `y = 240–360m` playing `thunder_close_01`
   *    (or `thunder_distant_01` on very distant cells, `±6%` pitch variation), falling back
   *    to procedural crack + `brownNoise` swell when `null`.
   *  - 2 delayed karst-ridge gorge echoes (`+0.55s` and `+1.25s`) at opposite valley azimuths
   *    playing `thunder_distant_01` (`±6%` pitch variation).
   */
  const triggerKarstGorgeThunder = (lx: number, lz: number): void => {
    const stormAz = rng() * Math.PI * 2.0
    const stormDist = 180.0 + rng() * 240.0 // [180..420m]
    const tx = lx + Math.cos(stormAz) * stormDist
    const ty = 240.0 + rng() * 120.0 // [240..360m]
    const tz = lz + Math.sin(stormAz) * stormDist

    const primaryAssetId = stormDist > 350.0 ? 'thunder_distant_01' : 'thunder_close_01'
    const hasPrimaryThunderAsset =
      assetBank !== undefined &&
      (assetBank.getBuffer(primaryAssetId) !== null || assetBank.getBuffer('thunder_close_01') !== null)

    const primarySlot = pool.acquireOneShotSlot(
      'weather',
      tx,
      ty,
      tz,
      hasPrimaryThunderAsset ? 5.6 : 4.8,
      {
        refDistance: 65,
        maxDistance: 950,
        rolloffFactor: 0.75,
        enableOcclusion: false,
      },
    )
    if (!primarySlot) return

    const t0 = primarySlot.startTime + 0.005
    const primaryAssetPlayed =
      assetBank?.playOneShot({
        assetId: primaryAssetId,
        destination: primarySlot.input,
        startTime: t0,
        gain: 0.92,
        playbackRate: samplePitchJitter6Pct(),
        maxDurationSec: 5.4,
      }) ??
      assetBank?.playOneShot({
        assetId: 'thunder_close_01',
        destination: primarySlot.input,
        startTime: t0,
        gain: 0.88,
        playbackRate: samplePitchJitter6Pct(),
        maxDurationSec: 5.2,
      }) ??
      null

    if (primaryAssetPlayed === null) {
      const sources: AudioScheduledSourceNode[] = []
      const nodes: AudioNode[] = []

      // Stage 1: Initial Distant Cloud Crack (`180–650 Hz` branched lightning-leader burst)
      const crackSrc = ctx.createBufferSource()
      crackSrc.buffer = pinkNoise
      crackSrc.loop = true
      crackSrc.playbackRate.value = 0.94 + rng() * 0.12

      const crackHp = ctx.createBiquadFilter()
      crackHp.type = 'highpass'
      crackHp.frequency.value = 175
      crackHp.Q.value = 0.75

      const crackBp = ctx.createBiquadFilter()
      crackBp.type = 'bandpass'
      paramSetValue(crackBp.frequency, 620, t0)
      paramExpRamp(crackBp.frequency, 205, t0 + 0.62)
      crackBp.Q.value = 1.25

      const crackLp = ctx.createBiquadFilter()
      crackLp.type = 'lowpass'
      crackLp.frequency.value = 660
      crackLp.Q.value = 0.8

      const crackEnv = ctx.createGain()
      paramSetValue(crackEnv.gain, 0.0001, t0)
      paramLinearRamp(crackEnv.gain, 0.56, t0 + 0.018)
      paramExpRamp(crackEnv.gain, 0.22, t0 + 0.085)
      paramLinearRamp(crackEnv.gain, 0.64, t0 + 0.135)
      paramExpRamp(crackEnv.gain, 0.14, t0 + 0.36)
      paramExpRamp(crackEnv.gain, 0.0001, t0 + 0.88)

      crackSrc.connect(crackHp)
      crackHp.connect(crackBp)
      crackBp.connect(crackLp)
      crackLp.connect(crackEnv)
      crackEnv.connect(primarySlot.input)

      crackSrc.start(t0, safeBufferOffset(pinkNoise, rng() * 3.8))
      crackSrc.stop(t0 + 0.92)
      sources.push(crackSrc)
      nodes.push(crackHp, crackBp, crackLp, crackEnv)

      // Stage 2: Deep Rolling `42–115 Hz` `brownNoise` Rumble Swell
      const rumbleSrc = ctx.createBufferSource()
      rumbleSrc.buffer = brownNoise
      rumbleSrc.loop = true
      rumbleSrc.playbackRate.value = 0.82 + rng() * 0.14

      const rumbleHp = ctx.createBiquadFilter()
      rumbleHp.type = 'highpass'
      rumbleHp.frequency.value = 40
      rumbleHp.Q.value = 0.85

      const subLp = ctx.createBiquadFilter()
      subLp.type = 'lowpass'
      paramSetValue(subLp.frequency, 112, t0 + 0.04)
      paramExpRamp(subLp.frequency, 52, t0 + 4.45)
      subLp.Q.value = 1.55

      const growlBp = ctx.createBiquadFilter()
      growlBp.type = 'bandpass'
      paramSetValue(growlBp.frequency, 96, t0 + 0.04)
      paramExpRamp(growlBp.frequency, 56, t0 + 4.1)
      growlBp.Q.value = 1.35
      const growlGain = ctx.createGain()
      growlGain.gain.value = 0.58

      const rumbleEnv = ctx.createGain()
      paramSetValue(rumbleEnv.gain, 0.0001, t0)
      paramLinearRamp(rumbleEnv.gain, 0.82, t0 + 0.24)
      paramExpRamp(rumbleEnv.gain, 0.48, t0 + 0.78)
      paramLinearRamp(rumbleEnv.gain, 0.92, t0 + 1.18)
      paramExpRamp(rumbleEnv.gain, 0.34, t0 + 2.45)
      paramExpRamp(rumbleEnv.gain, 0.0001, t0 + 4.62)
      paramLinearRamp(rumbleEnv.gain, 0.0, t0 + 4.68)

      rumbleSrc.connect(rumbleHp)
      rumbleHp.connect(subLp)
      subLp.connect(rumbleEnv)

      rumbleHp.connect(growlBp)
      growlBp.connect(growlGain)
      growlGain.connect(rumbleEnv)

      rumbleEnv.connect(primarySlot.input)

      rumbleSrc.start(t0 + 0.03, safeBufferOffset(brownNoise, rng() * 3.8))
      rumbleSrc.stop(t0 + 4.72)
      sources.push(rumbleSrc)
      nodes.push(rumbleHp, subLp, growlBp, growlGain, rumbleEnv)

      registerEphemeralChain(rumbleSrc, sources, nodes)
    }

    // Stage 3: Two Delayed Karst-Ridge Gorge Echoes (`+0.55s` and `+1.25s` at opposite valley azimuths!)
    const hasDistantEchoAsset =
      assetBank !== undefined && assetBank.getBuffer('thunder_distant_01') !== null

    const echo1Az = stormAz + Math.PI * (0.76 + rng() * 0.14)
    const echo1Dist = 235.0 + rng() * 115.0
    const e1x = lx + Math.cos(echo1Az) * echo1Dist
    const e1y = 195.0 + rng() * 75.0
    const e1z = lz + Math.sin(echo1Az) * echo1Dist

    const echo1Slot = pool.acquireOneShotSlot(
      'weather',
      e1x,
      e1y,
      e1z,
      hasDistantEchoAsset ? 5.85 : 4.15,
      {
        refDistance: 65,
        maxDistance: 950,
        rolloffFactor: 0.78,
        enableOcclusion: false,
      },
    )
    if (echo1Slot) {
      scheduleKarstGorgeEcho(echo1Slot, 0.55, 0.54, 245, 98, 3.35)
    }

    const echo2Az = stormAz - Math.PI * (0.78 + rng() * 0.14)
    const echo2Dist = 290.0 + rng() * 135.0
    const e2x = lx + Math.cos(echo2Az) * echo2Dist
    const e2y = 180.0 + rng() * 68.0
    const e2z = lz + Math.sin(echo2Az) * echo2Dist

    const echo2Slot = pool.acquireOneShotSlot(
      'weather',
      e2x,
      e2y,
      e2z,
      hasDistantEchoAsset ? 6.55 : 4.65,
      {
        refDistance: 65,
        maxDistance: 950,
        rolloffFactor: 0.82,
        enableOcclusion: false,
      },
    )
    if (echo2Slot) {
      scheduleKarstGorgeEcho(echo2Slot, 1.25, 0.36, 175, 84, 3.25)
    }
  }

  // --------------------------------------------------------------------------
  // 6. Zero-GC Per-Frame State Variables
  // --------------------------------------------------------------------------
  let mistHushBlend = 0.0
  let smoothedRain = 0.0
  let nextDewDripElapsedSec = 1.5
  let nextRoofDripElapsedSec = 0.8
  let wasMonsoonStorm = false
  let nextThunderElapsedSec = 3.2

  // --------------------------------------------------------------------------
  // 7. Per-Frame Zero-GC Update (`update(frame)`)
  // --------------------------------------------------------------------------
  const update = (frame: AudioFrameContext): void => {
    if (disposed) return

    const dt = clamp(frame.dt, 0.001, 0.25)
    const elapsedSec = frame.elapsedSec
    const audioTime = Number.isFinite(frame.audioTime) ? frame.audioTime : ctx.currentTime
    const lx = frame.listener.x
    const ly = frame.listener.y
    const lz = frame.listener.z

    const posAlpha = 1.0 - Math.exp(-5.8 * dt)
    const slowAlpha = 1.0 - Math.exp(-2.6 * dt)

    // Smooth atmospheric mist-hush & rainfall envelopes
    const targetMistHush = frame.weather === 'morning_valley_mist' ? 1.0 : 0.0
    mistHushBlend += (targetMistHush - mistHushBlend) * slowAlpha

    const targetRain = clamp(frame.rainIntensity, 0.0, 1.0)
    smoothedRain += (targetRain - smoothedRain) * slowAlpha

    const windLen = Math.hypot(frame.windDirX, frame.windDirZ) || 1.0
    const windUx = frame.windDirX / windLen
    const windUz = frame.windDirZ / windLen
    const windStrength = Math.max(0.0, frame.windStrength)

    // ========================================================================
    // A. 4 Orbiting Canopy-Wind Emitters Synchronized to `sampleTravelingWindGust`
    // ========================================================================
    // Soften HF brightness in `morning_valley_mist` for an intimate hushed gorge atmosphere
    const mistCutoffCapHz = 15500.0 - mistHushBlend * 13100.0 // -> ~2400 Hz in full mist
    const maxRustleSweepHz = 1850.0 - mistHushBlend * 690.0 // 1850 Hz -> 1160 Hz in mist

    for (let i = 0; i < canopyVoices.length; i++) {
      const cv = canopyVoices[i]
      let targetX = lx + cv.dirX * CANOPY_ORBIT_RADIUS_M
      let targetZ = lz + cv.dirZ * CANOPY_ORBIT_RADIUS_M

      let biome = world.biomeSampler.sampleBiome(targetX, targetZ)
      let vegWeight = biome.forest + biome.meadow

      // If ~32m orbit spot falls over open water/rock, check nearby bank along quadrant ray
      if (vegWeight <= 0.25) {
        const altX = lx + cv.dirX * CANOPY_FALLBACK_RADIUS_M
        const altZ = lz + cv.dirZ * CANOPY_FALLBACK_RADIUS_M
        const altBiome = world.biomeSampler.sampleBiome(altX, altZ)
        const altVeg = altBiome.forest + altBiome.meadow
        if (altVeg > 0.25) {
          targetX = altX
          targetZ = altZ
          biome = altBiome
          vegWeight = altVeg
        }
      }

      const terrainY = world.getTerrainHeight(targetX, targetZ)
      const targetY = Math.max(terrainY + 9.0, ly)

      if (!cv.initialized) {
        cv.x = targetX
        cv.y = targetY
        cv.z = targetZ
        cv.initialized = true
      } else {
        cv.x += (targetX - cv.x) * posAlpha
        cv.y += (targetY - cv.y) * posAlpha
        cv.z += (targetZ - cv.z) * posAlpha
      }

      // Evaluate exact visual shader traveling wind wave at this 3D canopy point `(gx, gz)`!
      const gust = sampleTravelingWindGust(
        cv.x,
        cv.z,
        elapsedSec,
        frame.windDirX,
        frame.windDirZ,
        windStrength,
      )
      const gustNorm = clamp(gust / 0.92, 0.0, 1.15)
      const swellCurve = Math.pow(clamp(gustNorm, 0.0, 1.0), 0.85)

      // Drive `.ogg` `wind_canopy_loop` playbackRate across `0.94..1.10` + dynamic brightness
      const gustPlaybackRate = clamp(0.94 + 0.16 * clamp(gustNorm, 0.0, 1.0), 0.94, 1.1)
      cv.assetLoop?.setPlaybackRate(gustPlaybackRate, audioTime, 0.048)
      const assetGustHz = (2100.0 + 7600.0 * swellCurve) * (1.0 - 0.65 * mistHushBlend)
      paramSetTarget(cv.assetGustFilter.frequency, clamp(assetGustHz, 1200.0, 11000.0), audioTime, 0.05)

      // Sweep procedural fallback filters only while `.ogg` buffer has not yet taken over
      if (!cv.assetLoop?.isAssetActive()) {
        const targetLeafHz = clamp(520.0 + (maxRustleSweepHz - 520.0) * swellCurve, 520.0, 1850.0)
        const targetLeafQ = 1.15 + 0.45 * swellCurve
        const targetBoughHz = 270.0 + 185.0 * swellCurve
        const targetTipHz = 2150.0 + 1150.0 * swellCurve
        const targetTipGain =
          clamp((gustNorm - 0.28) * 0.24, 0.015, 0.22) * (1.0 - 0.76 * mistHushBlend)

        paramSetTarget(cv.leafBandFilter.frequency, targetLeafHz, audioTime, 0.042)
        paramSetTarget(cv.leafBandFilter.Q, targetLeafQ, audioTime, 0.055)
        paramSetTarget(cv.boughWarmFilter.frequency, targetBoughHz, audioTime, 0.05)
        paramSetTarget(cv.tipFlutterFilter.frequency, targetTipHz, audioTime, 0.045)
        paramSetTarget(cv.tipFlutterGain.gain, targetTipGain, audioTime, 0.045)
      }

      // Gate cleanly where `biome.forest + biome.meadow > 0.25`, gently attenuating over bare dam/reservoir
      const canopyPresence =
        vegWeight > 0.25
          ? 0.68 + 0.32 * clamp((vegWeight - 0.25) / 0.75, 0.0, 1.0)
          : 0.06 * smoothstep(0.05, 0.25, vegWeight)

      const mistGainScale = 1.0 - 0.34 * mistHushBlend
      const voiceGain =
        canopyPresence * mistGainScale * (0.025 + 0.31 * Math.pow(clamp(gust, 0.0, 1.2), 1.12))

      cv.voice.updatePoseAndGain(cv.x, cv.y, cv.z, voiceGain, audioTime, mistCutoffCapHz)
    }

    // ========================================================================
    // B. Elevation-Aware Ridge Breeze (`> world.DAM_CREST_Y - 8`) & Mist Dew Drips
    // ========================================================================
    const ridgeElevFactor = smoothstep(
      world.DAM_CREST_Y - 8.0,
      world.DAM_CREST_Y + 20.0,
      ly,
    )
    const targetRidgeX = lx - windUx * 26.0
    const targetRidgeY = ly + 3.6
    const targetRidgeZ = lz - windUz * 26.0

    if (!ridgeState.initialized) {
      ridgeState.x = targetRidgeX
      ridgeState.y = targetRidgeY
      ridgeState.z = targetRidgeZ
      ridgeState.initialized = true
    } else {
      ridgeState.x += (targetRidgeX - ridgeState.x) * posAlpha
      ridgeState.y += (targetRidgeY - ridgeState.y) * posAlpha
      ridgeState.z += (targetRidgeZ - ridgeState.z) * posAlpha
    }

    if (ridgeElevFactor > 0.002) {
      const ridgeGust = sampleTravelingWindGust(
        ridgeState.x,
        ridgeState.z,
        elapsedSec,
        frame.windDirX,
        frame.windDirZ,
        windStrength,
      )
      const rNorm = clamp(ridgeGust / 0.9, 0.0, 1.1)

      // Modulate `.ogg` `wind_ridge_loop` rate & open-air brightness
      const ridgeRate = clamp(0.94 + 0.16 * clamp(rNorm, 0.0, 1.0), 0.94, 1.1)
      ridgeState.assetLoop?.setPlaybackRate(ridgeRate, audioTime, 0.055)
      const ridgeAssetCutoff = (2600.0 + 4200.0 * clamp(rNorm, 0.0, 1.0)) * (1.0 - 0.55 * mistHushBlend)
      paramSetTarget(
        ridgeState.assetFilter.frequency,
        clamp(ridgeAssetCutoff, 1100.0, 7200.0),
        audioTime,
        0.055,
      )

      // Procedural fallback wash + whistle strictly within `260–680 Hz` (skipped once `.ogg` is active)
      if (!ridgeState.assetLoop?.isAssetActive()) {
        const washHz = clamp(260.0 + 185.0 * rNorm, 260.0, 460.0)
        const whistleHz = clamp(420.0 + 260.0 * rNorm * (1.0 - 0.35 * mistHushBlend), 400.0, 680.0)
        const whistleGain = (0.12 + 0.24 * rNorm) * (1.0 - 0.55 * mistHushBlend)

        paramSetTarget(ridgeState.washFilter.frequency, washHz, audioTime, 0.055)
        paramSetTarget(ridgeState.whistleFilter.frequency, whistleHz, audioTime, 0.06)
        paramSetTarget(ridgeState.whistleGain.gain, whistleGain, audioTime, 0.055)
      }

      const ridgeGain =
        ridgeElevFactor *
        (0.055 + 0.24 * clamp(ridgeGust, 0.08, 1.15)) *
        (1.0 - 0.28 * mistHushBlend)
      ridgeState.voice.updatePoseAndGain(
        ridgeState.x,
        ridgeState.y,
        ridgeState.z,
        ridgeGain,
        audioTime,
        mistCutoffCapHz,
      )
    } else {
      ridgeState.voice.updatePoseAndGain(
        ridgeState.x,
        ridgeState.y,
        ridgeState.z,
        0.0,
        audioTime,
      )
    }

    // Occasional delicate forest dew-drip plinks (`mist_drip_01`) during `morning_valley_mist`
    if (mistHushBlend > 0.35 && smoothedRain < 0.05 && elapsedSec >= nextDewDripElapsedSec) {
      nextDewDripElapsedSec = elapsedSec + 1.55 + rng() * 2.35
      const ang = rng() * Math.PI * 2.0
      const dist = 6.5 + rng() * 14.5
      const dx = lx + Math.cos(ang) * dist
      const dz = lz + Math.sin(ang) * dist
      if (!world.isReservoirWater(dx, dz) && !world.isTailraceWater(dx, dz)) {
        const dBiome = world.biomeSampler.sampleBiome(dx, dz)
        if (dBiome.forest > 0.26 || (dBiome.forest + dBiome.meadow > 0.45 && dBiome.ndvi > 0.42)) {
          const dy = world.getTerrainHeight(dx, dz) + 1.1 + rng() * 2.2
          const dewHz = 1020.0 + rng() * 640.0
          triggerDropletPlink(dx, dy, dz, dewHz, 0.14 * mistHushBlend, false)
        }
      }
    }

    // ========================================================================
    // C. Wind-Driven Bamboo Culm Knocks & `Cây Nêu` Ceremonial Chimes (`gust > 0.48`)
    // ========================================================================
    for (let i = 0; i < bambooGroveAnchors.length; i++) {
      const anchor = bambooGroveAnchors[i]
      const gust = sampleTravelingWindGust(
        anchor.x,
        anchor.z,
        elapsedSec,
        frame.windDirX,
        frame.windDirZ,
        windStrength,
      )
      const dist = Math.hypot(anchor.x - lx, anchor.y - ly, anchor.z - lz)
      const risingOrCresting = gust > WIND_GUST_TRIGGER_THRESHOLD && gust >= anchor.prevGust - 0.02
      if (risingOrCresting && elapsedSec >= anchor.nextAllowedSec && dist <= 148.0) {
        triggerBambooCulmKnock(anchor, gust)
        anchor.nextAllowedSec = elapsedSec + 2.15 + rng() * 2.45
      }
      anchor.prevGust = gust
    }

    for (let i = 0; i < cayNeuAnchors.length; i++) {
      const pole = cayNeuAnchors[i]
      const gust = sampleTravelingWindGust(
        pole.x,
        pole.z,
        elapsedSec,
        frame.windDirX,
        frame.windDirZ,
        windStrength,
      )
      const dist = Math.hypot(pole.x - lx, pole.y - ly, pole.z - lz)
      const risingOrCresting = gust > WIND_GUST_TRIGGER_THRESHOLD && gust >= pole.prevGust - 0.02
      if (risingOrCresting && elapsedSec >= pole.nextAllowedSec && dist <= 160.0) {
        triggerCayNeuPentatonicChimes(pole, gust)
        pole.nextAllowedSec = elapsedSec + 1.95 + rng() * 2.25
      }
      pole.prevGust = gust
    }

    // ========================================================================
    // D. Multi-Surface 3D Spatialized Rainfall (`sun_shower_rainbow`, `tropical_rain`, `monsoon_storm`)
    // ========================================================================
    if (smoothedRain > 0.004) {
      // D1. 3-Point Canopy & Ground Rain-Patter Triad (`rain_canopy_loop`)
      const heavyStormMix = smoothstep(0.38, 0.88, smoothedRain)
      const bodySubGain = 0.06 + 0.68 * heavyStormMix
      const leafSubGain = 0.68 - 0.12 * heavyStormMix
      const assetShelfDb = -2.4 + 5.8 * heavyStormMix

      for (let i = 0; i < rainTriadVoices.length; i++) {
        const rv = rainTriadVoices[i]
        const tx = lx + rv.dirX * 15.5
        const tz = lz + rv.dirZ * 15.5
        const ty = Math.max(world.getTerrainHeight(tx, tz) + 4.2, ly + 5.2)

        if (!rv.initialized) {
          rv.x = tx
          rv.y = ty
          rv.z = tz
          rv.initialized = true
        } else {
          rv.x += (tx - rv.x) * posAlpha
          rv.y += (ty - rv.y) * posAlpha
          rv.z += (tz - rv.z) * posAlpha
        }

        rv.assetLoop?.setPlaybackRate(
          rv.assetBaseRate * (0.96 + 0.08 * smoothedRain),
          audioTime,
          0.065,
        )
        paramSetTarget(rv.assetBodyShelf.gain, assetShelfDb, audioTime, 0.065)

        // Procedural fallback leaf-patter & storm body shaping (skipped once `.ogg` is active)
        if (!rv.assetLoop?.isAssetActive()) {
          const leafHz = rv.leafCenterHz * (1.06 - 0.14 * heavyStormMix)
          paramSetTarget(rv.leafFilter.frequency, leafHz, audioTime, 0.06)
          paramSetTarget(rv.leafGain.gain, leafSubGain, audioTime, 0.06)
          paramSetTarget(rv.bodyGain.gain, bodySubGain, audioTime, 0.06)
        }

        const triadGain = 0.29 * Math.pow(smoothedRain, 0.85)
        rv.voice.updatePoseAndGain(rv.x, rv.y, rv.z, triadGain, audioTime)
      }

      // D2. Water-Surface Rain Shimmer (`<= 55m` of reservoir or tailrace/river water)
      let foundWater = false
      let nearestWaterDist = 999.0
      let waterTargetX = lx
      let waterTargetY = world.TAILRACE_WATER_Y
      let waterTargetZ = lz

      if (world.isReservoirWater(lx, lz) || world.isTailraceWater(lx, lz)) {
        foundWater = true
        nearestWaterDist = 0.0
        waterTargetX = lx + frame.listener.forwardX * 9.0
        waterTargetZ = lz + frame.listener.forwardZ * 9.0
        waterTargetY =
          (world.getWaterSurfaceY(lx, lz) ??
            (world.isReservoirWater(lx, lz) ? world.RESERVOIR_WATER_Y : world.TAILRACE_WATER_Y)) +
          0.35
      } else {
        for (let rIdx = 0; rIdx < WATER_PROBE_RADII_M.length; rIdx++) {
          const r = WATER_PROBE_RADII_M[rIdx]
          let sumX = 0.0
          let sumZ = 0.0
          let sumY = 0.0
          let count = 0
          for (let dIdx = 0; dIdx < WATER_PROBE_DIRS_COUNT; dIdx++) {
            const sx = lx + WATER_PROBE_COS[dIdx] * r
            const sz = lz + WATER_PROBE_SIN[dIdx] * r
            const isRes = world.isReservoirWater(sx, sz)
            const isTail = !isRes && world.isTailraceWater(sx, sz)
            if (isRes || isTail) {
              sumX += sx
              sumZ += sz
              sumY +=
                world.getWaterSurfaceY(sx, sz) ??
                (isRes ? world.RESERVOIR_WATER_Y : world.TAILRACE_WATER_Y)
              count++
            }
          }
          if (count > 0) {
            foundWater = true
            nearestWaterDist = r
            waterTargetX = sumX / count
            waterTargetZ = sumZ / count
            waterTargetY = sumY / count + 0.35
            break
          }
        }
      }

      const rawWaterProx = foundWater
        ? 1.0 - smoothstep(10.0, WATER_SHIMMER_MAX_DIST_M, nearestWaterDist)
        : 0.0
      waterRainState.smoothedProx += (rawWaterProx - waterRainState.smoothedProx) * posAlpha

      if (foundWater) {
        if (!waterRainState.initialized) {
          waterRainState.x = waterTargetX
          waterRainState.y = waterTargetY
          waterRainState.z = waterTargetZ
          waterRainState.initialized = true
        } else {
          waterRainState.x += (waterTargetX - waterRainState.x) * posAlpha
          waterRainState.y += (waterTargetY - waterRainState.y) * posAlpha
          waterRainState.z += (waterTargetZ - waterRainState.z) * posAlpha
        }
      }

      const waterShimmerGain = 0.32 * smoothedRain * waterRainState.smoothedProx
      if (waterShimmerGain > 0.002) {
        waterRainState.assetLoop?.setPlaybackRate(1.04 + 0.08 * smoothedRain, audioTime, 0.065)
        if (!waterRainState.assetLoop?.isAssetActive()) {
          paramSetTarget(
            waterRainState.shimmerFilterA.frequency,
            3180.0 + 540.0 * smoothedRain,
            audioTime,
            0.065,
          )
          paramSetTarget(
            waterRainState.shimmerFilterB.frequency,
            4820.0 + 680.0 * smoothedRain,
            audioTime,
            0.065,
          )
        }
      }
      waterRainState.voice.updatePoseAndGain(
        waterRainState.x,
        waterRainState.y,
        waterRainState.z,
        waterShimmerGain,
        audioTime,
      )

      // D3. Cozy Roof Eaves Rain Patter (`rain_eaves_loop` `<= 38m` of `la_ca_quan_cafe` or `tay_homestead_*`)
      let nearestRoofIdx = -1
      let bestRoofDistSq = ROOF_EAVES_MAX_DIST_M * ROOF_EAVES_MAX_DIST_M
      for (let i = 0; i < villageRoofAnchors.length; i++) {
        const b = villageRoofAnchors[i]
        const dx = lx - b.x
        const dz = lz - b.z
        const d2 = dx * dx + dz * dz
        if (d2 <= bestRoofDistSq) {
          bestRoofDistSq = d2
          nearestRoofIdx = i
        }
      }

      let rawRoofProx = 0.0
      let nearestRoof: VillageRoofAnchor | null = null
      if (nearestRoofIdx >= 0) {
        nearestRoof = villageRoofAnchors[nearestRoofIdx]
        const roofDist = Math.sqrt(bestRoofDistSq)
        rawRoofProx = 1.0 - smoothstep(7.0, ROOF_EAVES_MAX_DIST_M, roofDist)

        const toLx = lx - nearestRoof.x
        const toLz = lz - nearestRoof.z
        const toLen = Math.hypot(toLx, toLz) || 1.0
        const eaveReach = Math.min(4.2, toLen * 0.65)
        const rx = nearestRoof.x + (toLx / toLen) * eaveReach
        const rz = nearestRoof.z + (toLz / toLen) * eaveReach
        const ry = nearestRoof.eaveY

        if (!roofRainState.initialized) {
          roofRainState.x = rx
          roofRainState.y = ry
          roofRainState.z = rz
          roofRainState.initialized = true
        } else {
          roofRainState.x += (rx - roofRainState.x) * posAlpha
          roofRainState.y += (ry - roofRainState.y) * posAlpha
          roofRainState.z += (rz - roofRainState.z) * posAlpha
        }

        // Tailor warm terracotta clay-tile vs palm-thatch eave resonance on both `.ogg` & synth fallback
        roofRainState.assetLoop?.setPlaybackRate(
          (nearestRoof.isTerracotta ? 1.03 : 0.96) + 0.04 * smoothedRain,
          audioTime,
          0.07,
        )
        paramSetTarget(
          roofRainState.assetResonator.frequency,
          nearestRoof.isTerracotta ? 1520 : 920,
          audioTime,
          0.07,
        )
        if (!roofRainState.assetLoop?.isAssetActive()) {
          paramSetTarget(
            roofRainState.thatchFilter.frequency,
            nearestRoof.isTerracotta ? 920 : 760,
            audioTime,
            0.07,
          )
          paramSetTarget(
            roofRainState.tileFilter.frequency,
            nearestRoof.isTerracotta ? 1760 : 1380,
            audioTime,
            0.07,
          )
        }

        // Occasional cozy eaves water-drop plink (`mist_drip_01`) into courtyard cobbles / earthenware jar
        if (smoothedRain > 0.08 && elapsedSec >= nextRoofDripElapsedSec) {
          const meanInterval = 1.85 - 1.15 * smoothedRain
          nextRoofDripElapsedSec = elapsedSec + Math.max(0.42, meanInterval * (0.65 + rng() * 0.75))
          const jitterAng = rng() * Math.PI * 2.0
          const dripX = roofRainState.x + Math.cos(jitterAng) * 1.1
          const dripZ = roofRainState.z + Math.sin(jitterAng) * 1.1
          const dripY = nearestRoof.groundY + 0.45
          const dripHz = (nearestRoof.isTerracotta ? 820.0 : 690.0) + rng() * 360.0
          triggerDropletPlink(
            dripX,
            dripY,
            dripZ,
            dripHz,
            0.16 * clamp(smoothedRain + 0.25, 0.3, 1.0),
            true,
          )
        }
      }

      roofRainState.smoothedProx += (rawRoofProx - roofRainState.smoothedProx) * posAlpha
      const roofPatterGain = 0.34 * smoothedRain * roofRainState.smoothedProx
      roofRainState.voice.updatePoseAndGain(
        roofRainState.x,
        roofRainState.y,
        roofRainState.z,
        roofPatterGain,
        audioTime,
      )
    } else {
      // Dry weather: smoothly silence all 5 continuous rain voices (`effectiveGain -> 0`, freeing active count)
      for (let i = 0; i < rainTriadVoices.length; i++) {
        const rv = rainTriadVoices[i]
        rv.voice.updatePoseAndGain(rv.x, rv.y, rv.z, 0.0, audioTime)
      }
      waterRainState.smoothedProx = 0.0
      waterRainState.voice.updatePoseAndGain(
        waterRainState.x,
        waterRainState.y,
        waterRainState.z,
        0.0,
        audioTime,
      )
      roofRainState.smoothedProx = 0.0
      roofRainState.voice.updatePoseAndGain(
        roofRainState.x,
        roofRainState.y,
        roofRainState.z,
        0.0,
        audioTime,
      )
    }

    // ========================================================================
    // E. Spatialized 3D Karst Gorge Rolling Thunder (`monsoon_storm`, every `9–19s`)
    // ========================================================================
    if (frame.weather === 'monsoon_storm') {
      if (!wasMonsoonStorm) {
        wasMonsoonStorm = true
        // First distant thunderclap rolls in shortly after storm onset, then every `9–19s`
        nextThunderElapsedSec = elapsedSec + 2.4 + rng() * 3.2
      } else if (elapsedSec >= nextThunderElapsedSec) {
        triggerKarstGorgeThunder(lx, lz)
        nextThunderElapsedSec = elapsedSec + 9.0 + rng() * 10.0
      }
    } else {
      wasMonsoonStorm = false
    }
  }

  // --------------------------------------------------------------------------
  // 8. Clean Resource Disposal (`dispose()`)
  // --------------------------------------------------------------------------
  const dispose = (): void => {
    if (disposed) return
    disposed = true

    for (let i = 0; i < managedLoops.length; i++) {
      managedLoops[i].dispose()
    }
    managedLoops.length = 0

    const now = ctx.currentTime
    for (let i = 0; i < canopyVoices.length; i++) {
      canopyVoices[i].voice.release(now)
    }
    ridgeState.voice.release(now)
    for (let i = 0; i < rainTriadVoices.length; i++) {
      rainTriadVoices[i].voice.release(now)
    }
    waterRainState.voice.release(now)
    roofRainState.voice.release(now)

    for (let i = 0; i < continuousSources.length; i++) {
      try {
        continuousSources[i].stop()
      } catch {
        // Ignore already stopped
      }
      try {
        continuousSources[i].disconnect()
      } catch {
        // Ignore
      }
    }
    continuousSources.length = 0

    for (let i = 0; i < internalNodes.length; i++) {
      try {
        internalNodes[i].disconnect()
      } catch {
        // Ignore
      }
    }
    internalNodes.length = 0

    for (const active of activeOneShots) {
      active.disposeNow()
    }
    activeOneShots.clear()
  }

  return {
    name: 'WeatherAndAmbienceAudio',
    update,
    dispose,
  }
}
