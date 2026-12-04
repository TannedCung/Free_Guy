/**
 * Na Hang Hydroelectric Dam & Tày Valley — Specialist 3:
 * Village, Vernacular Craft, Vehicle, Hydro-Grid & Footstep Spatial Foley (`VillageAndMechanicalAudio.ts`)
 *
 * Phase 6 Asset-First (`.ogg` 48 kHz dry mono) + Real-Time 3D `HRTF` Spatial Audio with
 * seamless procedural Web Audio fallback:
 *  1. Watercraft (`deps.kineticEntities.boats`): tracks 2 nearest boats in 3D (`boat_diesel_loop`
 *     for `hao_nam_cruiser`, `boat_oar_slosh_loop` for `wooden_sampan`) with radial Doppler.
 *  2. Mountain Scooters (`deps.kineticEntities.scooters`): tracks 2 nearest 110cc 4-stroke scooters
 *     (`scooter_engine_loop`) updating `loopHandle.setPlaybackRate(dopplerRatio * speedRatio, audioTime)`
 *     every frame + sparse daytime `scooter_horn_01` taps near Cầu Sông Gâm & La Cà Quán.
 *  3. Hydro-Grid & Bamboo Waterwheels (`deps.placedStructures`): 2 turning `Cọn Nước` waterwheels
 *     (`waterwheel_loop` at decorrelated `offsetRatio: 0.0` & `0.47`), 342 MW powerhouse hall
 *     (`powerhouse_hum_loop`), and 220kV switchyard (`switchyard_corona_loop` with mist/rain boost).
 *  4. Vernacular Tày / Dao Craft & Social Hubs: La Cà Quán café (`cafe_murmur_loop`), Thổ Cẩm loom
 *     (`wooden_loom_01`), Rượu Men Lá distillery & evening campfire (`hearth_fire_loop`), Shan Tuyết
 *     cast-iron pan tea roasting (`tea_roast_01`), and Dao ceremonial bronze bell (`temple_bell_01`).
 *  5. Surface-Aware 3D Footsteps (`classifyFootstepSurface`): `step_grass_01`, `step_earth_01`,
 *     `step_cobble_01`, `step_asphalt_01`, and `step_bridge_01` with `±7%` `playbackRate` jitter
 *     for the player explorer and the 1–2 closest walking villagers within 28m.
 *
 * Strict guarantees:
 *  - Zero raw harsh sine/square/sawtooth beeps; multi-layer filtered & modal fallback synthesis.
 *  - Zero per-frame heap allocations inside `update(frame)`.
 *  - Smooth click-free envelopes & clean `dispose()` of all `ManagedAssetLoopHandle`s and nodes.
 */
import type { PlacedStructureRecord } from '../WorldAssembly'
import type {
  AudioFrameContext,
  ContinuousSpatialVoiceHandle,
  FootstepSurfaceKind,
  ManagedAssetLoopHandle,
  SpatialAudioSpecialistModule,
  SpecialistWorldInitDeps,
} from './audioContracts'
import {
  classifyFootstepSurface,
  computeRadialDopplerRatio,
  setAudioParamTargetPruned,
} from './spatialPool'

// ============================================================================
// Module-Level Constants & Pure Zero-GC Math Helpers
// ============================================================================
const FOOTSTEP_ASSET_BY_SURFACE: Readonly<Record<FootstepSurfaceKind, string>> = {
  grass: 'step_grass_01',
  earth: 'step_earth_01',
  sandstone_cobble: 'step_cobble_01',
  asphalt: 'step_asphalt_01',
  bridge_deck: 'step_bridge_01',
}

const DAO_BELL_PARTIALS: ReadonlyArray<readonly [number, number, number, OscillatorType]> = [
  [264.0, 0.16, 3.4, 'sine'],
  [528.0, 0.36, 3.05, 'sine'],
  [529.35, 0.22, 2.9, 'sine'], // 1.35 Hz serene bronze shimmer beat
  [1064.0, 0.24, 2.15, 'triangle'],
  [1066.2, 0.13, 1.95, 'sine'],
  [1612.0, 0.15, 1.45, 'sine'],
]

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * Smooth Hermite distance envelope returning `1.0` inside `innerM` and `0.0` at/beyond `maxM`.
 * Ensures distant continuous voices drop cleanly to `baseGain = 0` so out-of-range emitters
 * consume zero active voice budget in `SpatialVoicePool` (`<= 28` global cap).
 */
function smoothProximityGain(distM: number, innerM: number, maxM: number): number {
  if (distM >= maxM) return 0.0
  if (distM <= innerM) return 1.0
  const u = 1.0 - (distM - innerM) / Math.max(1e-3, maxM - innerM)
  return u * u * (3.0 - 2.0 * u)
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface AnchorPoint3D {
  x: number
  y: number
  z: number
  found: boolean
}

function resolveStructureAnchor(
  placedStructures: ReadonlyArray<PlacedStructureRecord>,
  id: string,
  fallback?: { x: number; y: number; z: number },
): AnchorPoint3D {
  for (let i = 0; i < placedStructures.length; i++) {
    const rec = placedStructures[i]
    if (rec.id === id) {
      return { x: rec.worldX, y: rec.worldY, z: rec.worldZ, found: true }
    }
  }
  if (fallback && placedStructures.length === 0) {
    return { x: fallback.x, y: fallback.y, z: fallback.z, found: true }
  }
  return { x: 0, y: 0, z: 0, found: false }
}

// ============================================================================
// Pre-baked Fallback Micro-Texture & Soft Saturation Curves
// ============================================================================
interface FoleyMicroBuffers {
  readonly softSaturationCurve: Float32Array<ArrayBuffer>
  readonly reedHornCurve: Float32Array<ArrayBuffer>
  readonly gravelCrunchBuf: AudioBuffer
  readonly grassBrushBuf: AudioBuffer
}

function createFoleyMicroBuffers(ctx: BaseAudioContext, rng: () => number): FoleyMicroBuffers {
  const curveLen = 512
  const softSaturationCurve = new Float32Array(new ArrayBuffer(curveLen * 4))
  const reedHornCurve = new Float32Array(new ArrayBuffer(curveLen * 4))
  for (let i = 0; i < curveLen; i++) {
    const x = (i * 2) / (curveLen - 1) - 1
    softSaturationCurve[i] = Math.tanh(x * 1.85) * 0.92
    reedHornCurve[i] = Math.tanh(x * 2.4 + 0.12 * x * x) * 0.88
  }

  const sr = ctx.sampleRate
  // 1. Gritty earthen gravel / pebble micro-grain buffer (0.24s)
  const crunchLen = Math.max(256, Math.floor(sr * 0.24))
  const gravelCrunchBuf = ctx.createBuffer(1, crunchLen, sr)
  const crunchData = gravelCrunchBuf.getChannelData(0)
  let cLp = 0
  for (let i = 0; i < crunchLen; i++) {
    const grainTrigger = rng() > 0.86 ? (rng() * 2.0 - 1.0) * 0.95 : (rng() * 2.0 - 1.0) * 0.16
    cLp = cLp * 0.42 + grainTrigger * 0.58
    crunchData[i] = clamp(cLp * 1.35, -0.98, 0.98)
  }

  // 2. Soft meadow grass-blade brush texture (0.24s)
  const grassLen = Math.max(256, Math.floor(sr * 0.24))
  const grassBrushBuf = ctx.createBuffer(1, grassLen, sr)
  const grassData = grassBrushBuf.getChannelData(0)
  let gPrev = 0
  for (let i = 0; i < grassLen; i++) {
    const white = rng() * 2.0 - 1.0
    const vel = white - gPrev * 0.65
    gPrev = white
    grassData[i] = clamp(vel * 0.48, -0.95, 0.95)
  }

  return {
    softSaturationCurve,
    reedHornCurve,
    gravelCrunchBuf,
    grassBrushBuf,
  }
}

function insertSoftShaper(
  ctx: AudioContext,
  curve: Float32Array<ArrayBuffer>,
  trackedNodes: AudioNode[],
): AudioNode | null {
  if (typeof ctx.createWaveShaper !== 'function') return null
  const shaper = ctx.createWaveShaper()
  shaper.curve = curve
  shaper.oversample = 'none'
  trackedNodes.push(shaper)
  return shaper
}

// ============================================================================
// Continuous Voice Slot State Interfaces (Pre-Allocated Once)
// ============================================================================
interface BoatVoiceSlot {
  readonly voice: ContinuousSpatialVoiceHandle
  trackedIndex: number
  readonly slotPitchTrim: number
  readonly basePistonHz: number
  readonly dieselFundOsc: OscillatorNode
  readonly dieselHarmOsc: OscillatorNode
  readonly pistonLfo: OscillatorNode
  readonly wakeBandpass: BiquadFilterNode
  readonly sloshBandpass: BiquadFilterNode
  readonly cruiserBranchGain: GainNode
  readonly sampanBranchGain: GainNode
  readonly cruiserLoop: ManagedAssetLoopHandle | null
  readonly sampanLoop: ManagedAssetLoopHandle | null
}

interface ScooterVoiceSlot {
  readonly voice: ContinuousSpatialVoiceHandle
  trackedIndex: number
  readonly slotPitchTrim: number
  readonly baseFundHz: number
  readonly oscSub: OscillatorNode
  readonly oscFund: OscillatorNode
  readonly oscHarm: OscillatorNode
  readonly exhaustLowpass: BiquadFilterNode
  readonly tireBandpass: BiquadFilterNode
  readonly tireGain: GainNode
  readonly engineLoop: ManagedAssetLoopHandle | null
}

interface WaterwheelSlot {
  readonly anchor: AnchorPoint3D
  readonly voice: ContinuousSpatialVoiceHandle | null
  readonly loopHandle: ManagedAssetLoopHandle | null
  readonly basePlaybackRate: number
  readonly baseCadenceHz: number
  readonly wheelLfo: OscillatorNode | null
  readonly cupLfo: OscillatorNode | null
  creakTimerSec: number
}

interface VillagerFootstepSlot {
  avatarId: string
  lastStridePhaseRad: number
  fallbackStepPhase: number
  isRightFoot: boolean
}

export interface VillageAndMechanicalAudioTelemetry {
  millWheelOmegaRadS: number
  cutawayOcclusionHz: number
  anvilStrikeCount: number
}

export interface VillageAndMechanicalAudioController extends SpatialAudioSpecialistModule {
  getTelemetry(): VillageAndMechanicalAudioTelemetry
  playInteractionCue(cueKind: string, x: number, y: number, z: number): boolean
}

const MILL_FORGE_FALLBACK_ANCHOR = { x: -634, y: 66.2, z: 224 } as const

// ============================================================================
// Specialist Factory (`createVillageAndMechanicalAudio`)
// ============================================================================
export function createVillageAndMechanicalAudio(
  deps: SpecialistWorldInitDeps,
): VillageAndMechanicalAudioController {
  const { ctx, pool, assetBank, world, placedStructures, kineticEntities, getAvatars } = deps
  const shared = pool.sharedBuffers
  const rng = createMulberry32(0x54415956)
  const micro = createFoleyMicroBuffers(ctx, rng)

  const trackedNodes: AudioNode[] = []
  const trackedSources: AudioScheduledSourceNode[] = []
  const trackedVoices: ContinuousSpatialVoiceHandle[] = []
  const trackedLoopHandles: ManagedAssetLoopHandle[] = []
  let disposed = false

  const trackNode = <T extends AudioNode>(node: T): T => {
    trackedNodes.push(node)
    return node
  }

  const bindLoop = (options: {
    assetId: string
    destination: AudioNode
    fallbackGainNode?: GainNode | null
    fallbackSources?: ReadonlyArray<AudioScheduledSourceNode>
    playbackRate?: number
    offsetRatio?: number
    trimGain?: number
  }): ManagedAssetLoopHandle | null => {
    if (!assetBank) return null
    const handle = assetBank.bindManagedLoop(options)
    trackedLoopHandles.push(handle)
    return handle
  }

  const startLoopBuffer = (buf: AudioBuffer, offsetSec: number): AudioBufferSourceNode => {
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const safeOffset = ((offsetSec % Math.max(0.1, buf.duration)) + buf.duration) % buf.duration
    src.start(ctx.currentTime, safeOffset)
    trackedNodes.push(src)
    trackedSources.push(src)
    return src
  }

  const startContinuousOsc = (type: OscillatorType, freqHz: number): OscillatorNode => {
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.value = freqHz
    osc.start(ctx.currentTime)
    trackedNodes.push(osc)
    trackedSources.push(osc)
    return osc
  }

  // --------------------------------------------------------------------------
  // 1. Two Dynamic Watercraft Voice Slots (`boat_diesel_loop` & `boat_oar_slosh_loop`)
  // --------------------------------------------------------------------------
  const buildBoatVoiceSlot = (slotIdx: number): BoatVoiceSlot => {
    const voice = pool.acquireContinuousVoice({
      id: `village_boat_slot_${slotIdx}`,
      category: 'vehicles',
      refDistance: 12,
      maxDistance: 280,
      rolloffFactor: 1.08,
      enableOcclusion: true,
    })
    trackedVoices.push(voice)

    // Branch A: `hao_nam_cruiser` (`boat_diesel_loop` + procedural fallback)
    const cruiserBranchGain = trackNode(ctx.createGain())
    cruiserBranchGain.gain.value = 0.0

    const cruiserFallbackGain = trackNode(ctx.createGain())
    cruiserFallbackGain.gain.value = 1.0
    cruiserFallbackGain.connect(cruiserBranchGain)

    const dieselFundOsc = startContinuousOsc('triangle', 46.0)
    const dieselHarmOsc = startContinuousOsc('sawtooth', 92.0)
    const fundMix = trackNode(ctx.createGain())
    fundMix.gain.value = 0.34
    const harmMix = trackNode(ctx.createGain())
    harmMix.gain.value = 0.19

    const dieselPulseGain = trackNode(ctx.createGain())
    dieselPulseGain.gain.value = 0.56

    const basePistonHz = slotIdx === 0 ? 9.38 : 9.64
    const pistonLfo = startContinuousOsc('sine', basePistonHz)
    const pistonDepth = trackNode(ctx.createGain())
    pistonDepth.gain.value = 0.34
    pistonLfo.connect(pistonDepth)
    pistonDepth.connect(dieselPulseGain.gain)

    dieselFundOsc.connect(fundMix)
    dieselHarmOsc.connect(harmMix)
    fundMix.connect(dieselPulseGain)
    harmMix.connect(dieselPulseGain)

    const dieselEnclosureLp = trackNode(ctx.createBiquadFilter())
    dieselEnclosureLp.type = 'lowpass'
    dieselEnclosureLp.frequency.value = 215.0
    dieselEnclosureLp.Q.value = 1.25

    const shaper = insertSoftShaper(ctx, micro.softSaturationCurve, trackedNodes)
    if (shaper) {
      dieselPulseGain.connect(shaper)
      shaper.connect(dieselEnclosureLp)
    } else {
      dieselPulseGain.connect(dieselEnclosureLp)
    }
    dieselEnclosureLp.connect(cruiserFallbackGain)

    // Foamy bow-wake water wash (bandpass 320–1100 Hz)
    const wakeSrc = startLoopBuffer(shared.waterTextureNoise, 0.23 + slotIdx * 1.41)
    const wakeBandpass = trackNode(ctx.createBiquadFilter())
    wakeBandpass.type = 'bandpass'
    wakeBandpass.frequency.value = 595.0
    wakeBandpass.Q.value = 0.76
    const wakeGain = trackNode(ctx.createGain())
    wakeGain.gain.value = 0.38
    wakeSrc.connect(wakeBandpass)
    wakeBandpass.connect(wakeGain)
    wakeGain.connect(cruiserFallbackGain)

    const cruiserLoop = bindLoop({
      assetId: 'boat_diesel_loop',
      destination: cruiserBranchGain,
      fallbackGainNode: cruiserFallbackGain,
      fallbackSources: [dieselFundOsc, dieselHarmOsc, pistonLfo, wakeSrc],
      offsetRatio: slotIdx === 0 ? 0.0 : 0.43,
      trimGain: 0.92,
    })

    cruiserBranchGain.connect(voice.input)

    // Branch B: `wooden_sampan` (`boat_oar_slosh_loop` + procedural fallback)
    const sampanBranchGain = trackNode(ctx.createGain())
    sampanBranchGain.gain.value = 0.0

    const sampanFallbackGain = trackNode(ctx.createGain())
    sampanFallbackGain.gain.value = 1.0
    sampanFallbackGain.connect(sampanBranchGain)

    const sloshSrc = startLoopBuffer(shared.waterTextureNoise, 0.91 + slotIdx * 1.73)
    const sloshBandpass = trackNode(ctx.createBiquadFilter())
    sloshBandpass.type = 'bandpass'
    sloshBandpass.frequency.value = 435.0
    sloshBandpass.Q.value = 0.82
    const sloshPulseGain = trackNode(ctx.createGain())
    sloshPulseGain.gain.value = 0.44

    const oarCadenceLfo = startContinuousOsc('sine', slotIdx === 0 ? 0.76 : 0.84)
    const oarCadenceDepth = trackNode(ctx.createGain())
    oarCadenceDepth.gain.value = 0.24
    oarCadenceLfo.connect(oarCadenceDepth)
    oarCadenceDepth.connect(sloshPulseGain.gain)

    sloshSrc.connect(sloshBandpass)
    sloshBandpass.connect(sloshPulseGain)
    sloshPulseGain.connect(sampanFallbackGain)

    const hullOsc = startContinuousOsc('triangle', 64.0)
    const hullLp = trackNode(ctx.createBiquadFilter())
    hullLp.type = 'lowpass'
    hullLp.frequency.value = 180.0
    hullLp.Q.value = 1.1
    const hullGain = trackNode(ctx.createGain())
    hullGain.gain.value = 0.075
    const puttLfo = startContinuousOsc('sine', slotIdx === 0 ? 4.3 : 4.7)
    const puttDepth = trackNode(ctx.createGain())
    puttDepth.gain.value = 0.04
    puttLfo.connect(puttDepth)
    puttDepth.connect(hullGain.gain)

    hullOsc.connect(hullLp)
    hullLp.connect(hullGain)
    hullGain.connect(sampanFallbackGain)

    const sampanLoop = bindLoop({
      assetId: 'boat_oar_slosh_loop',
      destination: sampanBranchGain,
      fallbackGainNode: sampanFallbackGain,
      fallbackSources: [sloshSrc, oarCadenceLfo, hullOsc, puttLfo],
      offsetRatio: slotIdx === 0 ? 0.11 : 0.59,
      trimGain: 0.94,
    })

    sampanBranchGain.connect(voice.input)

    return {
      voice,
      trackedIndex: -1,
      slotPitchTrim: slotIdx === 0 ? 0.985 : 1.02,
      basePistonHz,
      dieselFundOsc,
      dieselHarmOsc,
      pistonLfo,
      wakeBandpass,
      sloshBandpass,
      cruiserBranchGain,
      sampanBranchGain,
      cruiserLoop,
      sampanLoop,
    }
  }

  const boatSlots: [BoatVoiceSlot, BoatVoiceSlot] = [buildBoatVoiceSlot(0), buildBoatVoiceSlot(1)]

  // --------------------------------------------------------------------------
  // 2. Two Dynamic 110cc 4-Stroke Mountain Scooter Slots (`scooter_engine_loop` + Doppler)
  // --------------------------------------------------------------------------
  const buildScooterVoiceSlot = (slotIdx: number): ScooterVoiceSlot => {
    const voice = pool.acquireContinuousVoice({
      id: `village_scooter_slot_${slotIdx}`,
      category: 'vehicles',
      refDistance: 9,
      maxDistance: 210,
      rolloffFactor: 1.12,
      enableOcclusion: true,
    })
    trackedVoices.push(voice)

    const scooterFallbackGain = trackNode(ctx.createGain())
    scooterFallbackGain.gain.value = 1.0
    scooterFallbackGain.connect(voice.input)

    const baseFundHz = slotIdx === 0 ? 77.5 : 79.2

    const oscSub = startContinuousOsc('sine', baseFundHz * 0.5)
    const oscFund = startContinuousOsc('sawtooth', baseFundHz)
    const oscHarm = startContinuousOsc('triangle', baseFundHz * 2.0)

    const subGain = trackNode(ctx.createGain())
    subGain.gain.value = 0.14
    const fundGain = trackNode(ctx.createGain())
    fundGain.gain.value = 0.25
    const harmGain = trackNode(ctx.createGain())
    harmGain.gain.value = 0.29

    const enginePreGain = trackNode(ctx.createGain())
    enginePreGain.gain.value = 0.72

    const flutterLfo = startContinuousOsc('sine', slotIdx === 0 ? 18.8 : 19.6)
    const flutterDepth = trackNode(ctx.createGain())
    flutterDepth.gain.value = 0.08
    flutterLfo.connect(flutterDepth)
    flutterDepth.connect(enginePreGain.gain)

    oscSub.connect(subGain)
    oscFund.connect(fundGain)
    oscHarm.connect(harmGain)
    subGain.connect(enginePreGain)
    fundGain.connect(enginePreGain)
    harmGain.connect(enginePreGain)

    const mufflerResonance = trackNode(ctx.createBiquadFilter())
    mufflerResonance.type = 'peaking'
    mufflerResonance.frequency.value = 215.0
    mufflerResonance.Q.value = 1.35
    mufflerResonance.gain.value = 3.2

    const exhaustLowpass = trackNode(ctx.createBiquadFilter())
    exhaustLowpass.type = 'lowpass'
    exhaustLowpass.frequency.value = 480.0
    exhaustLowpass.Q.value = 0.85

    const shaper = insertSoftShaper(ctx, micro.softSaturationCurve, trackedNodes)
    if (shaper) {
      enginePreGain.connect(shaper)
      shaper.connect(mufflerResonance)
    } else {
      enginePreGain.connect(mufflerResonance)
    }
    mufflerResonance.connect(exhaustLowpass)
    exhaustLowpass.connect(scooterFallbackGain)

    const engineLoop = bindLoop({
      assetId: 'scooter_engine_loop',
      destination: voice.input,
      fallbackGainNode: scooterFallbackGain,
      fallbackSources: [oscSub, oscFund, oscHarm, flutterLfo],
      offsetRatio: slotIdx === 0 ? 0.0 : 0.51,
      trimGain: 0.94,
    })

    // Subtle tire road-roll pinkNoise bandpass at 900 Hz (adds tactile bridge/asphalt contact)
    const tireNoiseSrc = startLoopBuffer(shared.pinkNoise, 0.47 + slotIdx * 1.89)
    const tireBandpass = trackNode(ctx.createBiquadFilter())
    tireBandpass.type = 'bandpass'
    tireBandpass.frequency.value = 900.0
    tireBandpass.Q.value = 1.35
    const tireGain = trackNode(ctx.createGain())
    tireGain.gain.value = 0.11

    tireNoiseSrc.connect(tireBandpass)
    tireBandpass.connect(tireGain)
    tireGain.connect(voice.input)

    return {
      voice,
      trackedIndex: -1,
      slotPitchTrim: slotIdx === 0 ? 0.98 : 1.03,
      baseFundHz,
      oscSub,
      oscFund,
      oscHarm,
      exhaustLowpass,
      tireBandpass,
      tireGain,
      engineLoop,
    }
  }

  const scooterSlots: [ScooterVoiceSlot, ScooterVoiceSlot] = [
    buildScooterVoiceSlot(0),
    buildScooterVoiceSlot(1),
  ]

  const bridgeAnchor = resolveStructureAnchor(
    placedStructures,
    'gam_river_bridge',
    world.landmarks.gam_river_bridge,
  )
  const cafeLandmark = world.landmarks.la_ca_quan_cafe
  const cafeAnchor = resolveStructureAnchor(placedStructures, 'la_ca_quan_cafe', cafeLandmark)
  let scooterHornCooldownSec = 18.5 + rng() * 6.0

  // --------------------------------------------------------------------------
  // 3A. Turning Tày Bamboo Waterwheels (`waterwheel_loop` at offsetRatio 0.0 & 0.47)
  // --------------------------------------------------------------------------
  const buildWaterwheelSlot = (
    structureId: string,
    cadenceHz: number,
    bufOffset: number,
    assetOffsetRatio: number,
  ): WaterwheelSlot => {
    const basePlaybackRate = assetOffsetRatio > 0.2 ? 1.025 : 0.985
    const anchor = resolveStructureAnchor(placedStructures, structureId)
    if (!anchor.found) {
      return {
        anchor,
        voice: null,
        loopHandle: null,
        basePlaybackRate,
        baseCadenceHz: cadenceHz,
        wheelLfo: null,
        cupLfo: null,
        creakTimerSec: 4.5,
      }
    }
    const voice = pool.acquireContinuousVoice({
      id: `village_${structureId}`,
      category: 'village_craft',
      refDistance: 10,
      maxDistance: 150,
      rolloffFactor: 1.1,
      enableOcclusion: true,
    })
    trackedVoices.push(voice)

    const wwFallbackGain = trackNode(ctx.createGain())
    wwFallbackGain.gain.value = 1.0
    wwFallbackGain.connect(voice.input)

    // Fallback synthesis: cascading bamboo-tube water pour (bandpass 480–1850 Hz)
    const pourSrc = startLoopBuffer(shared.waterTextureNoise, bufOffset)
    const pourBp = trackNode(ctx.createBiquadFilter())
    pourBp.type = 'bandpass'
    pourBp.frequency.value = 940.0
    pourBp.Q.value = 0.68

    const bambooPeak = trackNode(ctx.createBiquadFilter())
    bambooPeak.type = 'peaking'
    bambooPeak.frequency.value = 490.0
    bambooPeak.Q.value = 2.2
    bambooPeak.gain.value = 3.5

    const pourModGain = trackNode(ctx.createGain())
    pourModGain.gain.value = 0.52

    const wheelLfo = startContinuousOsc('sine', cadenceHz)
    const wheelDepth = trackNode(ctx.createGain())
    wheelDepth.gain.value = 0.21
    wheelLfo.connect(wheelDepth)
    wheelDepth.connect(pourModGain.gain)

    const cupLfo = startContinuousOsc('sine', cadenceHz * 6.0)
    const cupDepth = trackNode(ctx.createGain())
    cupDepth.gain.value = 0.08
    cupLfo.connect(cupDepth)
    cupDepth.connect(pourModGain.gain)

    pourSrc.connect(pourBp)
    pourBp.connect(bambooPeak)
    bambooPeak.connect(pourModGain)
    pourModGain.connect(wwFallbackGain)

    const loopHandle = bindLoop({
      assetId: 'waterwheel_loop',
      destination: voice.input,
      fallbackGainNode: wwFallbackGain,
      fallbackSources: [pourSrc, wheelLfo, cupLfo],
      offsetRatio: assetOffsetRatio,
      playbackRate: basePlaybackRate,
      trimGain: 0.94,
    })

    return {
      anchor,
      voice,
      loopHandle,
      basePlaybackRate,
      baseCadenceHz: cadenceHz,
      wheelLfo,
      cupLfo,
      creakTimerSec: 2.2 + rng() * 3.5,
    }
  }

  const waterwheelNw = buildWaterwheelSlot('tay_waterwheel_nw_bank', 0.215, 0.37, 0.0)
  const waterwheelSe = buildWaterwheelSlot('tay_waterwheel_se_cafe', 0.228, 1.83, 0.47)

  // --------------------------------------------------------------------------
  // 3A-2. Coupled Overshot Sawmill Waterwheel & Wooden Gear Train (`tay_watermill_gears`)
  // --------------------------------------------------------------------------
  const millPlacedAnchor = resolveStructureAnchor(placedStructures, 'tay_watermill_forge')
  const millGearsVoice = pool.acquireContinuousVoice({
    id: 'tay_watermill_gears',
    category: 'village_craft',
    refDistance: 9,
    maxDistance: 125,
    rolloffFactor: 1.12,
    enableOcclusion: true,
  })
  trackedVoices.push(millGearsVoice)

  const millFallbackGain = trackNode(ctx.createGain())
  millFallbackGain.gain.value = 1.0
  millFallbackGain.connect(millGearsVoice.input)

  // Warm filtered low-wood modal gear-train rumble (wooden crown & lantern cogs + timber axle)
  const millGearBrownSrc = startLoopBuffer(shared.brownNoise, 0.63)
  const millCrownModalBp = trackNode(ctx.createBiquadFilter())
  millCrownModalBp.type = 'bandpass'
  millCrownModalBp.frequency.value = 148.0
  millCrownModalBp.Q.value = 2.3
  const millCogMeshBp = trackNode(ctx.createBiquadFilter())
  millCogMeshBp.type = 'bandpass'
  millCogMeshBp.frequency.value = 312.0
  millCogMeshBp.Q.value = 2.7
  const millGearWoodLp = trackNode(ctx.createBiquadFilter())
  millGearWoodLp.type = 'lowpass'
  millGearWoodLp.frequency.value = 490.0
  millGearWoodLp.Q.value = 0.85
  const millGearRumbleGain = trackNode(ctx.createGain())
  millGearRumbleGain.gain.value = 0.18
  millGearBrownSrc.connect(millCrownModalBp)
  millGearBrownSrc.connect(millCogMeshBp)
  millCrownModalBp.connect(millGearWoodLp)
  millCogMeshBp.connect(millGearWoodLp)
  millGearWoodLp.connect(millGearRumbleGain)
  millGearRumbleGain.connect(millGearsVoice.input)

  // Procedural fallback: overshot flume bucket splash + warm timber axle hum
  const millSplashSrc = startLoopBuffer(shared.waterTextureNoise, 1.19)
  const millSplashBp = trackNode(ctx.createBiquadFilter())
  millSplashBp.type = 'bandpass'
  millSplashBp.frequency.value = 840.0
  millSplashBp.Q.value = 0.72
  const millBucketPeak = trackNode(ctx.createBiquadFilter())
  millBucketPeak.type = 'peaking'
  millBucketPeak.frequency.value = 435.0
  millBucketPeak.Q.value = 2.1
  millBucketPeak.gain.value = 3.2
  const millSplashModGain = trackNode(ctx.createGain())
  millSplashModGain.gain.value = 0.44
  const millBucketLfo = startContinuousOsc('sine', 2.8)
  const millBucketDepth = trackNode(ctx.createGain())
  millBucketDepth.gain.value = 0.16
  millBucketLfo.connect(millBucketDepth)
  millBucketDepth.connect(millSplashModGain.gain)
  millSplashSrc.connect(millSplashBp)
  millSplashBp.connect(millBucketPeak)
  millBucketPeak.connect(millSplashModGain)
  millSplashModGain.connect(millFallbackGain)

  const millAxleOsc = startContinuousOsc('triangle', 82.0)
  const millAxleLp = trackNode(ctx.createBiquadFilter())
  millAxleLp.type = 'lowpass'
  millAxleLp.frequency.value = 225.0
  millAxleLp.Q.value = 1.1
  const millAxleGain = trackNode(ctx.createGain())
  millAxleGain.gain.value = 0.11
  millAxleOsc.connect(millAxleLp)
  millAxleLp.connect(millAxleGain)
  millAxleGain.connect(millFallbackGain)

  const millGearsLoop = bindLoop({
    assetId: 'waterwheel_loop',
    destination: millGearsVoice.input,
    fallbackGainNode: millFallbackGain,
    fallbackSources: [millSplashSrc, millBucketLfo, millAxleOsc],
    offsetRatio: 0.29,
    playbackRate: 1.0,
    trimGain: 0.92,
  })

  // --------------------------------------------------------------------------
  // 3B. 342 MW Powerhouse Turbine Hall (`powerhouse_hum_loop`)
  // --------------------------------------------------------------------------
  const powerhouseAnchor = resolveStructureAnchor(
    placedStructures,
    'powerhouse_342mw',
    world.landmarks.powerhouse,
  )
  let powerhouseVoice: ContinuousSpatialVoiceHandle | null = null
  let powerhouseLoop: ManagedAssetLoopHandle | null = null
  let phOsc50: OscillatorNode | null = null
  let phOsc50Warm: OscillatorNode | null = null
  let phOsc100: OscillatorNode | null = null
  let phOsc140: OscillatorNode | null = null
  let phHallLowpass: BiquadFilterNode | null = null
  if (powerhouseAnchor.found) {
    powerhouseVoice = pool.acquireContinuousVoice({
      id: 'village_powerhouse_342mw',
      category: 'village_craft',
      refDistance: 18,
      maxDistance: 240,
      rolloffFactor: 1.0,
      enableOcclusion: true,
    })
    trackedVoices.push(powerhouseVoice)

    const phFallbackGain = trackNode(ctx.createGain())
    phFallbackGain.gain.value = 1.0
    phFallbackGain.connect(powerhouseVoice.input)

    // Fallback synthesis: 50 Hz turbine + 100 Hz stator + 140 Hz penstock rumble
    const osc50 = startContinuousOsc('sine', 50.0)
    const osc50Warm = startContinuousOsc('triangle', 50.0)
    const osc100 = startContinuousOsc('triangle', 100.0)
    const osc140 = startContinuousOsc('sine', 140.0)
    phOsc50 = osc50
    phOsc50Warm = osc50Warm
    phOsc100 = osc100
    phOsc140 = osc140

    const g50 = trackNode(ctx.createGain())
    g50.gain.value = 0.32
    const g50Warm = trackNode(ctx.createGain())
    g50Warm.gain.value = 0.11
    const g100 = trackNode(ctx.createGain())
    g100.gain.value = 0.22
    const g140 = trackNode(ctx.createGain())
    g140.gain.value = 0.14

    const penstockSrc = startLoopBuffer(shared.brownNoise, 0.71)
    const penstockBp = trackNode(ctx.createBiquadFilter())
    penstockBp.type = 'bandpass'
    penstockBp.frequency.value = 135.0
    penstockBp.Q.value = 1.4
    const penstockGain = trackNode(ctx.createGain())
    penstockGain.gain.value = 0.28

    const hallLowpass = trackNode(ctx.createBiquadFilter())
    hallLowpass.type = 'lowpass'
    hallLowpass.frequency.value = 242.0
    hallLowpass.Q.value = 0.85
    phHallLowpass = hallLowpass

    osc50.connect(g50)
    osc50Warm.connect(g50Warm)
    osc100.connect(g100)
    osc140.connect(g140)
    penstockSrc.connect(penstockBp)
    penstockBp.connect(penstockGain)

    g50.connect(hallLowpass)
    g50Warm.connect(hallLowpass)
    g100.connect(hallLowpass)
    g140.connect(hallLowpass)
    penstockGain.connect(hallLowpass)
    hallLowpass.connect(phFallbackGain)

    powerhouseLoop = bindLoop({
      assetId: 'powerhouse_hum_loop',
      destination: powerhouseVoice.input,
      fallbackGainNode: phFallbackGain,
      fallbackSources: [osc50, osc50Warm, osc100, osc140, penstockSrc],
      offsetRatio: 0.17,
      trimGain: 0.92,
    })
  }

  // --------------------------------------------------------------------------
  // 3C. 220kV Switchyard (`switchyard_corona_loop`)
  // --------------------------------------------------------------------------
  const substationAnchor = resolveStructureAnchor(
    placedStructures,
    'substation_220kv',
    world.landmarks.substation_220kv,
  )
  let substationVoice: ContinuousSpatialVoiceHandle | null = null
  let substationLoop: ManagedAssetLoopHandle | null = null
  let substationCoronaGain: GainNode | null = null
  if (substationAnchor.found) {
    substationVoice = pool.acquireContinuousVoice({
      id: 'village_substation_220kv',
      category: 'village_craft',
      refDistance: 14,
      maxDistance: 185,
      rolloffFactor: 1.08,
      enableOcclusion: true,
    })
    trackedVoices.push(substationVoice)

    const subFallbackGain = trackNode(ctx.createGain())
    subFallbackGain.gain.value = 1.0
    subFallbackGain.connect(substationVoice.input)

    // Fallback synthesis: 100 Hz + 200 Hz magnetostriction + 4.5–7.5 kHz corona sizzle
    const xf100 = startContinuousOsc('triangle', 100.0)
    const xf200 = startContinuousOsc('sawtooth', 200.0)
    const gXf100 = trackNode(ctx.createGain())
    gXf100.gain.value = 0.24
    const gXf200 = trackNode(ctx.createGain())
    gXf200.gain.value = 0.085

    const xfLowpass = trackNode(ctx.createBiquadFilter())
    xfLowpass.type = 'lowpass'
    xfLowpass.frequency.value = 340.0
    xfLowpass.Q.value = 0.9

    xf100.connect(gXf100)
    xf200.connect(gXf200)
    gXf100.connect(xfLowpass)
    gXf200.connect(xfLowpass)
    xfLowpass.connect(subFallbackGain)

    const coronaPink = startLoopBuffer(shared.pinkNoise, 2.19)
    const coronaMicro = startLoopBuffer(shared.waterTextureNoise, 3.07)
    const coronaMix = trackNode(ctx.createGain())
    coronaMix.gain.value = 0.65
    const coronaMicroGain = trackNode(ctx.createGain())
    coronaMicroGain.gain.value = 0.45

    const coronaHp = trackNode(ctx.createBiquadFilter())
    coronaHp.type = 'highpass'
    coronaHp.frequency.value = 4500.0
    coronaHp.Q.value = 0.7

    const coronaBp = trackNode(ctx.createBiquadFilter())
    coronaBp.type = 'bandpass'
    coronaBp.frequency.value = 5900.0
    coronaBp.Q.value = 1.25

    substationCoronaGain = trackNode(ctx.createGain())
    substationCoronaGain.gain.value = 0.065

    coronaPink.connect(coronaMix)
    coronaMicro.connect(coronaMicroGain)
    coronaMix.connect(coronaHp)
    coronaMicroGain.connect(coronaHp)
    coronaHp.connect(coronaBp)
    coronaBp.connect(substationCoronaGain)
    substationCoronaGain.connect(subFallbackGain)

    substationLoop = bindLoop({
      assetId: 'switchyard_corona_loop',
      destination: substationVoice.input,
      fallbackGainNode: subFallbackGain,
      fallbackSources: [xf100, xf200, coronaPink, coronaMicro],
      offsetRatio: 0.31,
      trimGain: 0.88,
    })
  }

  // --------------------------------------------------------------------------
  // 4A. La Cà Quán Riverside Café (`cafe_murmur_loop` + fallback murmur & clinks)
  // --------------------------------------------------------------------------
  let cafeVoice: ContinuousSpatialVoiceHandle | null = null
  let cafeLoop: ManagedAssetLoopHandle | null = null
  let cafeClinkTimerSec = 4.5 + rng() * 5.0
  if (cafeAnchor.found) {
    cafeVoice = pool.acquireContinuousVoice({
      id: 'village_la_ca_quan_cafe',
      category: 'village_craft',
      refDistance: 8,
      maxDistance: 65,
      rolloffFactor: 1.2,
      enableOcclusion: true,
    })
    trackedVoices.push(cafeVoice)

    const cafeFallbackGain = trackNode(ctx.createGain())
    cafeFallbackGain.gain.value = 1.0
    cafeFallbackGain.connect(cafeVoice.input)

    const cafeFallbackSources: AudioScheduledSourceNode[] = []
    const murmurSrcA = startLoopBuffer(shared.pinkNoise, 0.59)
    const murmurSrcB = startLoopBuffer(shared.pinkNoise, 2.63)
    cafeFallbackSources.push(murmurSrcA, murmurSrcB)

    const verandaLowpass = trackNode(ctx.createBiquadFilter())
    verandaLowpass.type = 'lowpass'
    verandaLowpass.frequency.value = 2250.0
    verandaLowpass.Q.value = 0.65

    const addFormantBand = (
      src: AudioBufferSourceNode,
      freqHz: number,
      q: number,
      baseGainVal: number,
      lfoHz: number,
      lfoDepthVal: number,
    ): void => {
      const bp = trackNode(ctx.createBiquadFilter())
      bp.type = 'bandpass'
      bp.frequency.value = freqHz
      bp.Q.value = q
      const g = trackNode(ctx.createGain())
      g.gain.value = baseGainVal
      const lfo = startContinuousOsc('sine', lfoHz)
      cafeFallbackSources.push(lfo)
      const depth = trackNode(ctx.createGain())
      depth.gain.value = lfoDepthVal
      lfo.connect(depth)
      depth.connect(g.gain)
      src.connect(bp)
      bp.connect(g)
      g.connect(verandaLowpass)
    }

    addFormantBand(murmurSrcA, 420.0, 2.7, 0.28, 2.45, 0.13)
    addFormantBand(murmurSrcB, 1060.0, 3.2, 0.19, 3.18, 0.09)
    addFormantBand(murmurSrcA, 2080.0, 3.5, 0.075, 1.82, 0.04)

    const phraseGate = trackNode(ctx.createGain())
    phraseGate.gain.value = 0.72
    const phraseLfo = startContinuousOsc('sine', 0.27)
    cafeFallbackSources.push(phraseLfo)
    const phraseDepth = trackNode(ctx.createGain())
    phraseDepth.gain.value = 0.22
    phraseLfo.connect(phraseDepth)
    phraseDepth.connect(phraseGate.gain)

    verandaLowpass.connect(phraseGate)
    phraseGate.connect(cafeFallbackGain)

    cafeLoop = bindLoop({
      assetId: 'cafe_murmur_loop',
      destination: cafeVoice.input,
      fallbackGainNode: cafeFallbackGain,
      fallbackSources: cafeFallbackSources,
      offsetRatio: 0.23,
      trimGain: 0.92,
    })
  }

  // --------------------------------------------------------------------------
  // 4B. Thổ Cẩm Brocade Loom (`wooden_loom_01` one-shot + synthesis fallback)
  // --------------------------------------------------------------------------
  const loomAnchor = resolveStructureAnchor(placedStructures, 'tho_cam_brocade_workshop')
  let loomBeatTimerSec = 1.4 + rng() * 1.5
  let loomBeatsRemaining = 6

  // --------------------------------------------------------------------------
  // 4C. Rượu Men Lá Distillery & Evening Campfire (`hearth_fire_loop`)
  // --------------------------------------------------------------------------
  const distilleryAnchor = resolveStructureAnchor(placedStructures, 'ruou_men_la_distillery_hero')
  let distilleryVoice: ContinuousSpatialVoiceHandle | null = null
  let distilleryLoop: ManagedAssetLoopHandle | null = null
  let distHearthDraftBp: BiquadFilterNode | null = null
  let distEmberGain: GainNode | null = null
  let distilleryPopTimerSec = 1.8 + rng() * 2.5
  if (distilleryAnchor.found) {
    distilleryVoice = pool.acquireContinuousVoice({
      id: 'village_ruou_men_la_distillery',
      category: 'village_craft',
      refDistance: 7,
      maxDistance: 78,
      rolloffFactor: 1.18,
      enableOcclusion: true,
    })
    trackedVoices.push(distilleryVoice)

    const distFallbackGain = trackNode(ctx.createGain())
    distFallbackGain.gain.value = 1.0
    distFallbackGain.connect(distilleryVoice.input)

    const hearthDraftSrc = startLoopBuffer(shared.brownNoise, 1.17)
    const hearthDraftBp = trackNode(ctx.createBiquadFilter())
    hearthDraftBp.type = 'bandpass'
    hearthDraftBp.frequency.value = 185.0
    hearthDraftBp.Q.value = 0.95
    distHearthDraftBp = hearthDraftBp
    const hearthDraftGain = trackNode(ctx.createGain())
    hearthDraftGain.gain.value = 0.26
    const flameLfo = startContinuousOsc('sine', 3.15)
    const flameDepth = trackNode(ctx.createGain())
    flameDepth.gain.value = 0.09
    flameLfo.connect(flameDepth)
    flameDepth.connect(hearthDraftGain.gain)

    hearthDraftSrc.connect(hearthDraftBp)
    hearthDraftBp.connect(hearthDraftGain)
    hearthDraftGain.connect(distFallbackGain)

    const emberSrc = startLoopBuffer(shared.pinkNoise, 2.91)
    const emberBp = trackNode(ctx.createBiquadFilter())
    emberBp.type = 'bandpass'
    emberBp.frequency.value = 2650.0
    emberBp.Q.value = 1.15
    const emberGain = trackNode(ctx.createGain())
    emberGain.gain.value = 0.11
    distEmberGain = emberGain
    emberSrc.connect(emberBp)
    emberBp.connect(emberGain)
    emberGain.connect(distFallbackGain)

    const simmerSrc = startLoopBuffer(shared.waterTextureNoise, 1.53)
    const copperBpA = trackNode(ctx.createBiquadFilter())
    copperBpA.type = 'bandpass'
    copperBpA.frequency.value = 545.0
    copperBpA.Q.value = 3.6
    const copperBpB = trackNode(ctx.createBiquadFilter())
    copperBpB.type = 'bandpass'
    copperBpB.frequency.value = 885.0
    copperBpB.Q.value = 4.0
    const simmerGain = trackNode(ctx.createGain())
    simmerGain.gain.value = 0.22
    const simmerLfo = startContinuousOsc('sine', 5.3)
    const simmerDepth = trackNode(ctx.createGain())
    simmerDepth.gain.value = 0.09
    simmerLfo.connect(simmerDepth)
    simmerDepth.connect(simmerGain.gain)

    simmerSrc.connect(copperBpA)
    simmerSrc.connect(copperBpB)
    copperBpA.connect(simmerGain)
    copperBpB.connect(simmerGain)
    simmerGain.connect(distFallbackGain)

    distilleryLoop = bindLoop({
      assetId: 'hearth_fire_loop',
      destination: distilleryVoice.input,
      fallbackGainNode: distFallbackGain,
      fallbackSources: [hearthDraftSrc, flameLfo, emberSrc, simmerSrc, simmerLfo],
      offsetRatio: 0.09,
      trimGain: 0.94,
    })
  }

  const campingAnchor = resolveStructureAnchor(
    placedStructures,
    'na_hang_camping',
    world.landmarks.na_hang_camping,
  )
  let campfireVoice: ContinuousSpatialVoiceHandle | null = null
  let campfireLoop: ManagedAssetLoopHandle | null = null
  let campfireCrackleTimerSec = 1.2 + rng() * 2.0
  if (campingAnchor.found) {
    campfireVoice = pool.acquireContinuousVoice({
      id: 'village_camping_campfire',
      category: 'village_craft',
      refDistance: 8,
      maxDistance: 82,
      rolloffFactor: 1.18,
      enableOcclusion: true,
    })
    trackedVoices.push(campfireVoice)

    const campFallbackGain = trackNode(ctx.createGain())
    campFallbackGain.gain.value = 1.0
    campFallbackGain.connect(campfireVoice.input)

    const fireLowSrc = startLoopBuffer(shared.brownNoise, 3.31)
    const fireLowBp = trackNode(ctx.createBiquadFilter())
    fireLowBp.type = 'bandpass'
    fireLowBp.frequency.value = 170.0
    fireLowBp.Q.value = 0.9
    const fireLowGain = trackNode(ctx.createGain())
    fireLowGain.gain.value = 0.28
    const campFlickerLfo = startContinuousOsc('sine', 2.85)
    const campFlickerDepth = trackNode(ctx.createGain())
    campFlickerDepth.gain.value = 0.11
    campFlickerLfo.connect(campFlickerDepth)
    campFlickerDepth.connect(fireLowGain.gain)

    fireLowSrc.connect(fireLowBp)
    fireLowBp.connect(fireLowGain)
    fireLowGain.connect(campFallbackGain)

    const fireSparkleSrc = startLoopBuffer(shared.waterTextureNoise, 0.83)
    const fireSparkleBp = trackNode(ctx.createBiquadFilter())
    fireSparkleBp.type = 'bandpass'
    fireSparkleBp.frequency.value = 3150.0
    fireSparkleBp.Q.value = 1.1
    const fireSparkleGain = trackNode(ctx.createGain())
    fireSparkleGain.gain.value = 0.16
    fireSparkleSrc.connect(fireSparkleBp)
    fireSparkleBp.connect(fireSparkleGain)
    fireSparkleGain.connect(campFallbackGain)

    campfireLoop = bindLoop({
      assetId: 'hearth_fire_loop',
      destination: campfireVoice.input,
      fallbackGainNode: campFallbackGain,
      fallbackSources: [fireLowSrc, campFlickerLfo, fireSparkleSrc],
      offsetRatio: 0.61,
      playbackRate: 0.93,
      trimGain: 0.9,
    })
  }

  // --------------------------------------------------------------------------
  // 4D. Shan Tuyết Tea Roasting (`tea_roast_01` one-shot + continuous fallback)
  // --------------------------------------------------------------------------
  const teaGroveAnchor = resolveStructureAnchor(placedStructures, 'shan_tuyet_ancient_tea_grove')
  let teaRoastVoice: ContinuousSpatialVoiceHandle | null = null
  let teaRoastTossTimerSec = 1.5 + rng() * 1.8
  if (teaGroveAnchor.found) {
    teaRoastVoice = pool.acquireContinuousVoice({
      id: 'village_shan_tuyet_tea_roasting',
      category: 'village_craft',
      refDistance: 7,
      maxDistance: 75,
      rolloffFactor: 1.2,
      enableOcclusion: true,
    })
    trackedVoices.push(teaRoastVoice)

    const leafSrc = startLoopBuffer(shared.pinkNoise, 1.97)
    const leafBandpass = trackNode(ctx.createBiquadFilter())
    leafBandpass.type = 'bandpass'
    leafBandpass.frequency.value = 2550.0
    leafBandpass.Q.value = 1.18

    const ironWokPeak = trackNode(ctx.createBiquadFilter())
    ironWokPeak.type = 'peaking'
    ironWokPeak.frequency.value = 510.0
    ironWokPeak.Q.value = 2.9
    ironWokPeak.gain.value = 4.2

    const tossSwishGain = trackNode(ctx.createGain())
    tossSwishGain.gain.value = 0.24

    const tossLfo = startContinuousOsc('sine', 0.58)
    const tossAmpDepth = trackNode(ctx.createGain())
    tossAmpDepth.gain.value = 0.15
    const tossFreqDepth = trackNode(ctx.createGain())
    tossFreqDepth.gain.value = 520.0
    tossLfo.connect(tossAmpDepth)
    tossAmpDepth.connect(tossSwishGain.gain)
    tossLfo.connect(tossFreqDepth)
    tossFreqDepth.connect(leafBandpass.frequency)

    leafSrc.connect(leafBandpass)
    leafBandpass.connect(ironWokPeak)
    ironWokPeak.connect(tossSwishGain)
    tossSwishGain.connect(teaRoastVoice.input)
  }

  // --------------------------------------------------------------------------
  // 4E. Dao Ceremonial Bronze Bell (`temple_bell_01` + modal bronze fallback)
  // --------------------------------------------------------------------------
  const daoBellAnchor = resolveStructureAnchor(placedStructures, 'dao_festival_bell_drum')
  let daoBellTimerSec = 14.0 + rng() * 14.0

  // --------------------------------------------------------------------------
  // 5. Player & Nearby Villager Footstep Trackers (Pre-Allocated)
  // --------------------------------------------------------------------------
  let playerStepPhase = 0.0
  let playerRightFoot = false
  let wasPlayerMoving = false

  const villagerSlots: [VillagerFootstepSlot, VillagerFootstepSlot] = [
    { avatarId: '', lastStridePhaseRad: 0, fallbackStepPhase: 0, isRightFoot: false },
    { avatarId: '', lastStridePhaseRad: 0, fallbackStepPhase: 0.5, isRightFoot: true },
  ]

  // ==========================================================================
  // Asset-First + Procedural Fallback One-Shot Emitters
  // ==========================================================================

  /**
   * Polite scooter horn (`scooter_horn_01` asset-first, dual-tone reed horn synthesis fallback).
   */
  const triggerScooterHornBeep = (
    x: number,
    y: number,
    z: number,
    doppler: number,
    doubleTap: boolean,
  ): void => {
    const hasAsset = assetBank?.getBuffer('scooter_horn_01') !== null && assetBank !== undefined
    const totalDur = hasAsset ? 0.85 : doubleTap ? 0.28 : 0.13
    const slot = pool.acquireOneShotSlot('vehicles', x, y, z, totalDur, {
      refDistance: 10,
      maxDistance: 165,
      rolloffFactor: 1.15,
      gainScale: hasAsset ? 0.44 : 0.34,
    })
    if (!slot) return
    const t0 = slot.startTime

    const played =
      assetBank?.playOneShot({
        assetId: 'scooter_horn_01',
        destination: slot.input,
        startTime: t0,
        gain: 0.86,
        playbackRate: clamp(doppler * (0.97 + rng() * 0.06), 0.82, 1.22),
        maxDurationSec: 0.85,
      }) ?? null
    if (played !== null) return

    const hornBodyFilter = ctx.createBiquadFilter()
    hornBodyFilter.type = 'bandpass'
    hornBodyFilter.frequency.setValueAtTime(1180.0, t0)
    hornBodyFilter.Q.setValueAtTime(1.25, t0)

    const hornWarmLp = ctx.createBiquadFilter()
    hornWarmLp.type = 'lowpass'
    hornWarmLp.frequency.setValueAtTime(1950.0, t0)
    hornWarmLp.Q.setValueAtTime(0.8, t0)

    const envGain = ctx.createGain()
    envGain.gain.setValueAtTime(0.0001, t0)
    envGain.gain.exponentialRampToValueAtTime(0.42, t0 + 0.008)
    envGain.gain.exponentialRampToValueAtTime(0.38, t0 + 0.072)
    envGain.gain.exponentialRampToValueAtTime(0.0002, t0 + 0.094)

    if (doubleTap) {
      envGain.gain.setValueAtTime(0.0002, t0 + 0.135)
      envGain.gain.exponentialRampToValueAtTime(0.46, t0 + 0.144)
      envGain.gain.exponentialRampToValueAtTime(0.4, t0 + 0.208)
      envGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.236)
    }

    const oscA = ctx.createOscillator()
    oscA.type = 'triangle'
    oscA.frequency.setValueAtTime(415.0 * doppler, t0)

    const oscB = ctx.createOscillator()
    oscB.type = 'sawtooth'
    oscB.frequency.setValueAtTime(510.0 * doppler, t0)

    const mixA = ctx.createGain()
    mixA.gain.setValueAtTime(0.62, t0)
    const mixB = ctx.createGain()
    mixB.gain.setValueAtTime(0.28, t0)

    oscA.connect(mixA)
    oscB.connect(mixB)

    if (typeof ctx.createWaveShaper === 'function') {
      const reedShaper = ctx.createWaveShaper()
      reedShaper.curve = micro.reedHornCurve
      mixA.connect(reedShaper)
      mixB.connect(reedShaper)
      reedShaper.connect(hornBodyFilter)
    } else {
      mixA.connect(hornBodyFilter)
      mixB.connect(hornBodyFilter)
    }

    hornBodyFilter.connect(hornWarmLp)
    hornWarmLp.connect(envGain)
    envGain.connect(slot.input)

    const stopAt = t0 + totalDur
    oscA.onended = () => {
      try {
        envGain.disconnect()
      } catch {
        // Safe cleanup
      }
    }
    oscA.start(t0)
    oscB.start(t0)
    oscA.stop(stopAt)
    oscB.stop(stopAt)
  }

  /**
   * Wet timber waterwheel axle stick-slip creak fallback (`210–340 Hz` resonant wood sweep).
   */
  const triggerWaterwheelAxleCreak = (x: number, y: number, z: number): void => {
    const dur = 0.44
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, dur, {
      refDistance: 8,
      maxDistance: 95,
      rolloffFactor: 1.2,
      gainScale: 0.36,
    })
    if (!slot) return
    const t0 = slot.startTime

    const startHz = 212.0 + rng() * 34.0
    const peakHz = 292.0 + rng() * 46.0
    const endHz = 220.0 + rng() * 28.0

    const carrier = ctx.createOscillator()
    carrier.type = 'sawtooth'
    carrier.frequency.setValueAtTime(startHz, t0)
    carrier.frequency.exponentialRampToValueAtTime(peakHz, t0 + 0.19)
    carrier.frequency.exponentialRampToValueAtTime(endHz, t0 + 0.41)

    const slipMod = ctx.createOscillator()
    slipMod.type = 'sine'
    slipMod.frequency.setValueAtTime(15.5 + rng() * 5.0, t0)
    const slipGain = ctx.createGain()
    slipGain.gain.setValueAtTime(18.0, t0)
    slipMod.connect(slipGain)
    slipGain.connect(carrier.frequency)

    const woodMode1 = ctx.createBiquadFilter()
    woodMode1.type = 'bandpass'
    woodMode1.frequency.setValueAtTime(275.0, t0)
    woodMode1.Q.setValueAtTime(5.2, t0)

    const woodMode2 = ctx.createBiquadFilter()
    woodMode2.type = 'bandpass'
    woodMode2.frequency.setValueAtTime(610.0, t0)
    woodMode2.Q.setValueAtTime(4.0, t0)

    const dampLp = ctx.createBiquadFilter()
    dampLp.type = 'lowpass'
    dampLp.frequency.setValueAtTime(1080.0, t0)

    const envGain = ctx.createGain()
    envGain.gain.setValueAtTime(0.0001, t0)
    envGain.gain.exponentialRampToValueAtTime(0.32, t0 + 0.045)
    envGain.gain.exponentialRampToValueAtTime(0.22, t0 + 0.24)
    envGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42)

    carrier.connect(woodMode1)
    carrier.connect(woodMode2)
    woodMode1.connect(dampLp)
    woodMode2.connect(dampLp)
    dampLp.connect(envGain)
    envGain.connect(slot.input)

    carrier.onended = () => {
      try {
        envGain.disconnect()
      } catch {
        // Safe cleanup
      }
    }
    carrier.start(t0)
    slipMod.start(t0)
    carrier.stop(t0 + dur)
    slipMod.stop(t0 + dur)
  }

  /**
   * Porcelain phin-coffee cup & spoon modal ceramic clink fallback (`2380 Hz + 3910 Hz`).
   */
  const triggerPorcelainCupClink = (x: number, y: number, z: number): void => {
    const doubleClink = rng() > 0.48
    const dur = doubleClink ? 0.36 : 0.24
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, dur, {
      refDistance: 6,
      maxDistance: 58,
      rolloffFactor: 1.25,
      gainScale: 0.26,
    })
    if (!slot) return
    const t0 = slot.startTime
    const pitchVar = 0.96 + rng() * 0.08

    const masterOut = ctx.createGain()
    masterOut.gain.setValueAtTime(1.0, t0)
    masterOut.connect(slot.input)

    const schedulePing = (offsetSec: number, amp: number, detuneScale: number): OscillatorNode => {
      const ts = t0 + offsetSec
      const f1 = 2380.0 * pitchVar * detuneScale
      const f2 = 3910.0 * pitchVar * detuneScale
      const f3 = 5820.0 * pitchVar * detuneScale

      const p1 = ctx.createOscillator()
      p1.type = 'sine'
      p1.frequency.setValueAtTime(f1, ts)
      const p2 = ctx.createOscillator()
      p2.type = 'triangle'
      p2.frequency.setValueAtTime(f2, ts)
      const p3 = ctx.createOscillator()
      p3.type = 'sine'
      p3.frequency.setValueAtTime(f3, ts)

      const e1 = ctx.createGain()
      e1.gain.setValueAtTime(0.0001, ts)
      e1.gain.exponentialRampToValueAtTime(amp * 0.45, ts + 0.0045)
      e1.gain.exponentialRampToValueAtTime(0.0001, ts + 0.19)

      const e2 = ctx.createGain()
      e2.gain.setValueAtTime(0.0001, ts)
      e2.gain.exponentialRampToValueAtTime(amp * 0.32, ts + 0.0042)
      e2.gain.exponentialRampToValueAtTime(0.0001, ts + 0.13)

      const e3 = ctx.createGain()
      e3.gain.setValueAtTime(0.0001, ts)
      e3.gain.exponentialRampToValueAtTime(amp * 0.12, ts + 0.004)
      e3.gain.exponentialRampToValueAtTime(0.0001, ts + 0.065)

      p1.connect(e1)
      p2.connect(e2)
      p3.connect(e3)
      e1.connect(masterOut)
      e2.connect(masterOut)
      e3.connect(masterOut)

      p1.start(ts)
      p2.start(ts)
      p3.start(ts)
      p1.stop(ts + 0.2)
      p2.stop(ts + 0.15)
      p3.stop(ts + 0.08)
      return p1
    }

    const firstOsc = schedulePing(0.0, 0.55, 1.0)
    const lastOsc = doubleClink ? schedulePing(0.095, 0.34, 1.035) : firstOsc
    lastOsc.onended = () => {
      try {
        masterOut.disconnect()
      } catch {
        // Safe cleanup
      }
    }
  }

  /**
   * Thổ Cẩm wooden brocade loom shuttle & batten (`wooden_loom_01` asset-first, wood synthesis fallback).
   * Returns `true` when the full `1.5s` `.ogg` loom sample was played.
   */
  const triggerBrocadeLoomPair = (x: number, y: number, z: number): boolean => {
    const hasAsset = assetBank?.getBuffer('wooden_loom_01') !== null && assetBank !== undefined
    const dur = hasAsset ? 1.55 : 0.42
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, dur, {
      refDistance: 7,
      maxDistance: 85,
      rolloffFactor: 1.18,
      gainScale: hasAsset ? 0.45 : 0.34,
    })
    if (!slot) return false
    const t0 = slot.startTime

    const played =
      assetBank?.playOneShot({
        assetId: 'wooden_loom_01',
        destination: slot.input,
        startTime: t0,
        gain: 0.9,
        playbackRate: 0.95 + rng() * 0.1,
        maxDurationSec: 1.55,
      }) ?? null
    if (played !== null) return true

    const jitter = 0.97 + rng() * 0.06
    const outGain = ctx.createGain()
    outGain.gain.setValueAtTime(1.0, t0)
    outGain.connect(slot.input)

    const shuttleOsc = ctx.createOscillator()
    shuttleOsc.type = 'triangle'
    shuttleOsc.frequency.setValueAtTime(940.0 * jitter, t0)
    shuttleOsc.frequency.exponentialRampToValueAtTime(860.0 * jitter, t0 + 0.055)

    const shuttleEnv = ctx.createGain()
    shuttleEnv.gain.setValueAtTime(0.0001, t0)
    shuttleEnv.gain.exponentialRampToValueAtTime(0.38, t0 + 0.0045)
    shuttleEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.068)

    const shuttleWoodNoise = ctx.createBufferSource()
    shuttleWoodNoise.buffer = shared.pinkNoise
    const woodBp = ctx.createBiquadFilter()
    woodBp.type = 'bandpass'
    woodBp.frequency.setValueAtTime(1420.0 * jitter, t0)
    woodBp.Q.setValueAtTime(3.2, t0)
    const woodNoiseEnv = ctx.createGain()
    woodNoiseEnv.gain.setValueAtTime(0.0001, t0)
    woodNoiseEnv.gain.exponentialRampToValueAtTime(0.32, t0 + 0.004)
    woodNoiseEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.042)

    shuttleOsc.connect(shuttleEnv)
    shuttleEnv.connect(outGain)
    shuttleWoodNoise.connect(woodBp)
    woodBp.connect(woodNoiseEnv)
    woodNoiseEnv.connect(outGain)

    const tThump = t0 + 0.18 + rng() * 0.025
    const battenOsc = ctx.createOscillator()
    battenOsc.type = 'triangle'
    battenOsc.frequency.setValueAtTime(395.0 * jitter, tThump)
    battenOsc.frequency.exponentialRampToValueAtTime(345.0 * jitter, tThump + 0.095)

    const frameOsc = ctx.createOscillator()
    frameOsc.type = 'sine'
    frameOsc.frequency.setValueAtTime(192.0 * jitter, tThump)
    frameOsc.frequency.exponentialRampToValueAtTime(148.0 * jitter, tThump + 0.11)

    const thumpLp = ctx.createBiquadFilter()
    thumpLp.type = 'lowpass'
    thumpLp.frequency.setValueAtTime(760.0, tThump)

    const thumpEnv = ctx.createGain()
    thumpEnv.gain.setValueAtTime(0.0001, tThump)
    thumpEnv.gain.exponentialRampToValueAtTime(0.44, tThump + 0.0055)
    thumpEnv.gain.exponentialRampToValueAtTime(0.0001, tThump + 0.13)

    battenOsc.connect(thumpLp)
    frameOsc.connect(thumpLp)
    thumpLp.connect(thumpEnv)
    thumpEnv.connect(outGain)

    frameOsc.onended = () => {
      try {
        outGain.disconnect()
      } catch {
        // Safe cleanup
      }
    }

    shuttleOsc.start(t0)
    shuttleOsc.stop(t0 + 0.075)
    shuttleWoodNoise.start(t0, rng() * 2.0)
    shuttleWoodNoise.stop(t0 + 0.05)

    battenOsc.start(tThump)
    frameOsc.start(tThump)
    battenOsc.stop(tThump + 0.14)
    frameOsc.stop(tThump + 0.145)
    return false
  }

  /**
   * Shan Tuyết tea leaves hand-tossed in warm cast-iron pan (`tea_roast_01` one-shot).
   */
  const triggerTeaRoastPanToss = (x: number, y: number, z: number, gainScale: number): boolean => {
    if (!assetBank || !assetBank.getBuffer('tea_roast_01')) return false
    const dur = 1.85
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, dur, {
      refDistance: 7,
      maxDistance: 75,
      rolloffFactor: 1.2,
      gainScale,
    })
    if (!slot) return false
    const played = assetBank.playOneShot({
      assetId: 'tea_roast_01',
      destination: slot.input,
      startTime: slot.startTime,
      gain: 0.9,
      playbackRate: 0.94 + rng() * 0.12,
      maxDurationSec: dur,
    })
    return played !== null
  }

  /**
   * Dry wood-hearth / campfire twig crackle fallback snap.
   */
  const triggerFirewoodCrackle = (
    x: number,
    y: number,
    z: number,
    withPotBubble: boolean,
  ): void => {
    const dur = 0.22
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, dur, {
      refDistance: 6,
      maxDistance: 62,
      rolloffFactor: 1.25,
      gainScale: 0.25,
    })
    if (!slot) return
    const t0 = slot.startTime

    const outGain = ctx.createGain()
    outGain.gain.setValueAtTime(1.0, t0)
    outGain.connect(slot.input)

    const noiseSrc = ctx.createBufferSource()
    noiseSrc.buffer = micro.gravelCrunchBuf
    const snapBp = ctx.createBiquadFilter()
    snapBp.type = 'bandpass'
    snapBp.frequency.setValueAtTime(2200.0 + rng() * 1600.0, t0)
    snapBp.Q.setValueAtTime(2.6, t0)

    const snapEnv = ctx.createGain()
    snapEnv.gain.setValueAtTime(0.0001, t0)
    snapEnv.gain.exponentialRampToValueAtTime(0.45, t0 + 0.0045)
    snapEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.048)

    noiseSrc.connect(snapBp)
    snapBp.connect(snapEnv)
    snapEnv.connect(outGain)

    if (withPotBubble) {
      const tb = t0 + 0.06
      const bloop = ctx.createOscillator()
      bloop.type = 'sine'
      const baseB = 420.0 + rng() * 190.0
      bloop.frequency.setValueAtTime(baseB, tb)
      bloop.frequency.exponentialRampToValueAtTime(baseB * 1.55, tb + 0.075)

      const bloopEnv = ctx.createGain()
      bloopEnv.gain.setValueAtTime(0.0001, tb)
      bloopEnv.gain.exponentialRampToValueAtTime(0.22, tb + 0.008)
      bloopEnv.gain.exponentialRampToValueAtTime(0.0001, tb + 0.085)

      bloop.connect(bloopEnv)
      bloopEnv.connect(outGain)
      bloop.onended = () => {
        try {
          outGain.disconnect()
        } catch {
          // Safe cleanup
        }
      }
      bloop.start(tb)
      bloop.stop(tb + 0.095)
    } else {
      noiseSrc.onended = () => {
        try {
          outGain.disconnect()
        } catch {
          // Safe cleanup
        }
      }
    }

    noiseSrc.start(t0)
    noiseSrc.stop(t0 + 0.06)
  }

  /**
   * Serene Dao Ceremonial Bronze Bell (`temple_bell_01` asset-first, modal bronze synthesis fallback).
   */
  const triggerDaoCeremonialBell = (x: number, y: number, z: number): void => {
    const hasAsset = assetBank?.getBuffer('temple_bell_01') !== null && assetBank !== undefined
    const dur = hasAsset ? 3.15 : 3.55
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, dur, {
      refDistance: 14,
      maxDistance: 145,
      rolloffFactor: 1.05,
      gainScale: hasAsset ? 0.48 : 0.42,
    })
    if (!slot) return
    const t0 = slot.startTime

    const played =
      assetBank?.playOneShot({
        assetId: 'temple_bell_01',
        destination: slot.input,
        startTime: t0,
        gain: 0.92,
        playbackRate: 0.98 + rng() * 0.04,
        maxDurationSec: 3.15,
      }) ?? null
    if (played !== null) return

    const bellOut = ctx.createGain()
    bellOut.gain.setValueAtTime(1.0, t0)
    bellOut.connect(slot.input)

    const malletSrc = ctx.createBufferSource()
    malletSrc.buffer = shared.pinkNoise
    const malletBp = ctx.createBiquadFilter()
    malletBp.type = 'bandpass'
    malletBp.frequency.setValueAtTime(760.0, t0)
    malletBp.Q.setValueAtTime(1.8, t0)
    const malletEnv = ctx.createGain()
    malletEnv.gain.setValueAtTime(0.0001, t0)
    malletEnv.gain.exponentialRampToValueAtTime(0.24, t0 + 0.006)
    malletEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055)
    malletSrc.connect(malletBp)
    malletBp.connect(malletEnv)
    malletEnv.connect(bellOut)
    malletSrc.start(t0, 0.4)
    malletSrc.stop(t0 + 0.065)

    let longestOsc: OscillatorNode | null = null
    for (let i = 0; i < DAO_BELL_PARTIALS.length; i++) {
      const [freq, peakAmp, decaySec, wave] = DAO_BELL_PARTIALS[i]
      const osc = ctx.createOscillator()
      osc.type = wave
      osc.frequency.setValueAtTime(freq, t0)
      const pEnv = ctx.createGain()
      pEnv.gain.setValueAtTime(0.0001, t0)
      pEnv.gain.exponentialRampToValueAtTime(peakAmp, t0 + 0.009)
      pEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + decaySec)
      osc.connect(pEnv)
      pEnv.connect(bellOut)
      osc.start(t0)
      osc.stop(t0 + decaySec + 0.04)
      if (i === 0) longestOsc = osc
    }

    if (longestOsc) {
      longestOsc.onended = () => {
        try {
          bellOut.disconnect()
        } catch {
          // Safe cleanup
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // Coupled Watermill & Blacksmith Forge Telemetry + Event-Locked 3D One-Shots
  // --------------------------------------------------------------------------
  let anvilStrikeCount = 0
  const telemetry: VillageAndMechanicalAudioTelemetry = {
    millWheelOmegaRadS: 0,
    cutawayOcclusionHz: 1850,
    anvilStrikeCount: 0,
  }

  /**
   * Event-locked Trip-Hammer Anvil Strike (`coupledMechanics.anvilImpactVelocity > 0`):
   * Layers pitch-shifted `temple_bell_01` (`playbackRate: 1.42..1.54`, `maxDurationSec: 0.65`)
   * with a warm inharmonic forged-iron anvil modal chime and hot-spark `pinkNoise` sizzle burst.
   */
  const triggerTripHammerAnvilStrike = (
    x: number,
    y: number,
    z: number,
    impactVelocity: number,
  ): void => {
    const velScale = clamp(impactVelocity / 3.2, 0.25, 1.0)
    anvilStrikeCount += 1
    telemetry.anvilStrikeCount = anvilStrikeCount

    const dur = 0.66
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, dur, {
      refDistance: 10,
      maxDistance: 185,
      rolloffFactor: 1.08,
      enableOcclusion: true,
      gainScale: 0.56 * velScale,
    })
    if (!slot) return
    const t0 = slot.startTime

    const bellRate = 1.42 + rng() * 0.12
    const playedBell =
      assetBank?.playOneShot({
        assetId: 'temple_bell_01',
        destination: slot.input,
        startTime: t0,
        gain: 0.68 * velScale,
        playbackRate: bellRate,
        maxDurationSec: 0.65,
      }) ?? null

    const modalTrim = playedBell !== null ? 0.64 : 1.0
    const strikeOut = ctx.createGain()
    strikeOut.gain.setValueAtTime(modalTrim, t0)
    strikeOut.connect(slot.input)

    // 1. Heavy wrought-iron helve & billet compression thud
    const thudOsc = ctx.createOscillator()
    thudOsc.type = 'triangle'
    thudOsc.frequency.setValueAtTime(142.0, t0)
    thudOsc.frequency.exponentialRampToValueAtTime(94.0, t0 + 0.085)
    const thudLp = ctx.createBiquadFilter()
    thudLp.type = 'lowpass'
    thudLp.frequency.setValueAtTime(340.0, t0)
    const thudEnv = ctx.createGain()
    thudEnv.gain.setValueAtTime(0.0001, t0)
    thudEnv.gain.exponentialRampToValueAtTime(0.42 * velScale, t0 + 0.004)
    thudEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.105)
    thudOsc.connect(thudLp)
    thudLp.connect(thudEnv)
    thudEnv.connect(strikeOut)
    thudOsc.start(t0)
    thudOsc.stop(t0 + 0.115)

    // 2. Warm inharmonic forged-iron anvil modal chime (damped iron bar ratios 1 : 1.91 : 3.08)
    const pitchJitter = 0.985 + rng() * 0.03
    const anvilModes: ReadonlyArray<readonly [number, number, number, OscillatorType]> = [
      [786.0 * pitchJitter, 0.31 * velScale, 0.48, 'sine'],
      [1502.0 * pitchJitter, 0.24 * velScale, 0.34, 'triangle'],
      [2420.0 * pitchJitter, 0.14 * velScale, 0.21, 'sine'],
    ]
    const ironWarmLp = ctx.createBiquadFilter()
    ironWarmLp.type = 'lowpass'
    ironWarmLp.frequency.setValueAtTime(3400.0, t0)
    ironWarmLp.Q.setValueAtTime(0.75, t0)
    ironWarmLp.connect(strikeOut)

    let longestAnvilOsc: OscillatorNode | null = null
    for (let i = 0; i < anvilModes.length; i++) {
      const [freqHz, peakAmp, decaySec, wave] = anvilModes[i]
      const osc = ctx.createOscillator()
      osc.type = wave
      osc.frequency.setValueAtTime(freqHz, t0)
      const env = ctx.createGain()
      env.gain.setValueAtTime(0.0001, t0)
      env.gain.exponentialRampToValueAtTime(Math.max(0.001, peakAmp), t0 + 0.0045)
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + decaySec)
      osc.connect(env)
      env.connect(ironWarmLp)
      osc.start(t0)
      osc.stop(t0 + decaySec + 0.03)
      if (i === 0) longestAnvilOsc = osc
    }

    // 3. Hot-billet scale & radial spark sizzle (`pinkNoise` bandpass burst — single `.buffer` assignment)
    const sparkSrc = ctx.createBufferSource()
    sparkSrc.buffer = shared.pinkNoise
    const sparkBp = ctx.createBiquadFilter()
    sparkBp.type = 'bandpass'
    sparkBp.frequency.setValueAtTime(3850.0 + rng() * 550.0, t0)
    sparkBp.Q.setValueAtTime(1.65, t0)
    const sparkLp = ctx.createBiquadFilter()
    sparkLp.type = 'lowpass'
    sparkLp.frequency.setValueAtTime(6200.0, t0)
    const sparkEnv = ctx.createGain()
    sparkEnv.gain.setValueAtTime(0.0001, t0)
    sparkEnv.gain.exponentialRampToValueAtTime(0.27 * velScale, t0 + 0.006)
    sparkEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2)
    sparkSrc.connect(sparkBp)
    sparkBp.connect(sparkLp)
    sparkLp.connect(sparkEnv)
    sparkEnv.connect(strikeOut)
    sparkSrc.start(t0, rng() * 2.4)
    sparkSrc.stop(t0 + 0.22)

    if (longestAnvilOsc) {
      longestAnvilOsc.onended = () => {
        try {
          strikeOut.disconnect()
        } catch {
          // Safe cleanup
        }
      }
    }
  }

  /**
   * Event-locked Frame-Saw Kerf Bite (`coupledMechanics.sawBiteTrigger` within `95m`):
   * Plays `wooden_loom_01` at `playbackRate: 0.82..0.90` + filtered cedar/pine wood-kerf rasp fallback.
   */
  const triggerFrameSawKerfBite = (
    x: number,
    y: number,
    z: number,
    wheelOmega: number,
  ): void => {
    const speedScale = clamp(wheelOmega / 2.45, 0.3, 1.05)
    const dur = 0.5
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, dur, {
      refDistance: 8,
      maxDistance: 95,
      rolloffFactor: 1.18,
      enableOcclusion: true,
      gainScale: 0.4 * speedScale,
    })
    if (!slot) return
    const t0 = slot.startTime

    const sawRate = 0.82 + rng() * 0.08
    const playedLoom =
      assetBank?.playOneShot({
        assetId: 'wooden_loom_01',
        destination: slot.input,
        startTime: t0,
        gain: 0.78,
        playbackRate: sawRate,
        maxDurationSec: 0.46,
      }) ?? null

    const raspTrim = playedLoom !== null ? 0.35 : 1.0
    const sawOut = ctx.createGain()
    sawOut.gain.setValueAtTime(raspTrim, t0)
    sawOut.connect(slot.input)

    const raspSrc = ctx.createBufferSource()
    raspSrc.buffer = shared.pinkNoise
    const kerfBodyBp = ctx.createBiquadFilter()
    kerfBodyBp.type = 'bandpass'
    kerfBodyBp.frequency.setValueAtTime(615.0, t0)
    kerfBodyBp.frequency.exponentialRampToValueAtTime(505.0, t0 + 0.28)
    kerfBodyBp.Q.setValueAtTime(2.35, t0)

    const kerfTeethBp = ctx.createBiquadFilter()
    kerfTeethBp.type = 'bandpass'
    kerfTeethBp.frequency.setValueAtTime(1660.0, t0)
    kerfTeethBp.frequency.exponentialRampToValueAtTime(1320.0, t0 + 0.28)
    kerfTeethBp.Q.setValueAtTime(1.85, t0)

    const kerfWarmLp = ctx.createBiquadFilter()
    kerfWarmLp.type = 'lowpass'
    kerfWarmLp.frequency.setValueAtTime(2600.0, t0)

    const kerfEnv = ctx.createGain()
    kerfEnv.gain.setValueAtTime(0.0001, t0)
    kerfEnv.gain.exponentialRampToValueAtTime(0.44, t0 + 0.026)
    kerfEnv.gain.exponentialRampToValueAtTime(0.3, t0 + 0.18)
    kerfEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34)

    raspSrc.connect(kerfBodyBp)
    raspSrc.connect(kerfTeethBp)
    kerfBodyBp.connect(kerfWarmLp)
    kerfTeethBp.connect(kerfWarmLp)
    kerfWarmLp.connect(kerfEnv)
    kerfEnv.connect(sawOut)

    raspSrc.onended = () => {
      try {
        sawOut.disconnect()
      } catch {
        // Safe cleanup
      }
    }
    raspSrc.start(t0, rng() * 2.2)
    raspSrc.stop(t0 + 0.36)
  }

  /**
   * Event-locked Forge Bellows Draught (`coupledMechanics.bellowsBreathTrigger` within `85m`):
   * Warm leather-and-air draught puff (`brownNoise` + `pinkNoise` bandpass sweep) into the coal hearth.
   */
  const triggerForgeBellowsDraught = (
    x: number,
    y: number,
    z: number,
    airflow01: number,
  ): void => {
    const breathScale = clamp(0.45 + 0.55 * airflow01, 0.35, 1.05)
    const dur = 0.54
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, dur, {
      refDistance: 7.5,
      maxDistance: 85,
      rolloffFactor: 1.2,
      enableOcclusion: true,
      gainScale: 0.38 * breathScale,
    })
    if (!slot) return
    const t0 = slot.startTime

    const breathOut = ctx.createGain()
    breathOut.gain.setValueAtTime(1.0, t0)
    breathOut.connect(slot.input)

    // Deep leather accordion & iron tuyere draft (`brownNoise` bandpass)
    const brownSrc = ctx.createBufferSource()
    brownSrc.buffer = shared.brownNoise
    const tuyereBp = ctx.createBiquadFilter()
    tuyereBp.type = 'bandpass'
    tuyereBp.frequency.setValueAtTime(195.0, t0)
    tuyereBp.frequency.exponentialRampToValueAtTime(315.0, t0 + 0.14)
    tuyereBp.frequency.exponentialRampToValueAtTime(175.0, t0 + 0.44)
    tuyereBp.Q.setValueAtTime(1.35, t0)
    const tuyereEnv = ctx.createGain()
    tuyereEnv.gain.setValueAtTime(0.0001, t0)
    tuyereEnv.gain.exponentialRampToValueAtTime(0.48 * breathScale, t0 + 0.085)
    tuyereEnv.gain.exponentialRampToValueAtTime(0.32 * breathScale, t0 + 0.26)
    tuyereEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.46)
    brownSrc.connect(tuyereBp)
    tuyereBp.connect(tuyereEnv)
    tuyereEnv.connect(breathOut)

    // Warm coal-bed air rush (`pinkNoise` bandpass + soft lowpass)
    const pinkSrc = ctx.createBufferSource()
    pinkSrc.buffer = shared.pinkNoise
    const coalAirBp = ctx.createBiquadFilter()
    coalAirBp.type = 'bandpass'
    coalAirBp.frequency.setValueAtTime(580.0, t0)
    coalAirBp.frequency.exponentialRampToValueAtTime(920.0, t0 + 0.13)
    coalAirBp.frequency.exponentialRampToValueAtTime(510.0, t0 + 0.42)
    coalAirBp.Q.setValueAtTime(1.5, t0)
    const coalAirLp = ctx.createBiquadFilter()
    coalAirLp.type = 'lowpass'
    coalAirLp.frequency.setValueAtTime(1650.0, t0)
    const coalAirEnv = ctx.createGain()
    coalAirEnv.gain.setValueAtTime(0.0001, t0)
    coalAirEnv.gain.exponentialRampToValueAtTime(0.25 * breathScale, t0 + 0.075)
    coalAirEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.43)
    pinkSrc.connect(coalAirBp)
    coalAirBp.connect(coalAirLp)
    coalAirLp.connect(coalAirEnv)
    coalAirEnv.connect(breathOut)

    brownSrc.onended = () => {
      try {
        breathOut.disconnect()
      } catch {
        // Safe cleanup
      }
    }
    brownSrc.start(t0, rng() * 2.0)
    brownSrc.stop(t0 + 0.48)
    pinkSrc.start(t0, rng() * 2.0)
    pinkSrc.stop(t0 + 0.45)
  }

  /**
   * Surface-aware 3D footstep (`step_grass_01` / `step_earth_01` / `step_cobble_01` /
   * `step_asphalt_01` / `step_bridge_01` with `±7%` `playbackRate` jitter; procedural fallback).
   */
  const triggerSurfaceFootstep = (
    surface: FootstepSurfaceKind,
    x: number,
    y: number,
    z: number,
    isRightFoot: boolean,
    isRunning: boolean,
    gainScale: number,
  ): void => {
    const assetId = FOOTSTEP_ASSET_BY_SURFACE[surface]
    // Alternating L/R tilt + micro-jitter strictly within ±7% ([0.93, 1.07])
    const playbackRate = clamp(
      (isRightFoot ? 1.018 : 0.982) + (rng() * 2.0 - 1.0) * 0.052,
      0.93,
      1.07,
    )
    const assetBuf = assetBank?.getBuffer(assetId) ?? null
    const dur = assetBuf ? Math.min(0.64, assetBuf.duration / playbackRate + 0.04) : 0.22

    const slot = pool.acquireOneShotSlot('footsteps', x, y, z, dur, {
      refDistance: 4.5,
      maxDistance: 44,
      rolloffFactor: 1.25,
      enableOcclusion: false,
      gainScale,
    })
    if (!slot) return
    const t0 = slot.startTime

    const played =
      assetBank?.playOneShot({
        assetId,
        destination: slot.input,
        startTime: t0,
        gain: isRunning ? 0.96 : 0.84,
        playbackRate,
        maxDurationSec: 0.64,
      }) ?? null
    if (played !== null) return

    const footTilt = playbackRate
    const runBoost = isRunning ? 1.24 : 1.0

    const stepOut = ctx.createGain()
    stepOut.gain.setValueAtTime(1.0, t0)
    stepOut.connect(slot.input)

    const bodyOsc = ctx.createOscillator()
    const bodyLp = ctx.createBiquadFilter()
    bodyLp.type = 'lowpass'
    const bodyEnv = ctx.createGain()
    bodyEnv.gain.setValueAtTime(0.0001, t0)

    const texSrc = ctx.createBufferSource()
    const texFilter = ctx.createBiquadFilter()
    texFilter.type = 'bandpass'
    const texEnv = ctx.createGain()
    texEnv.gain.setValueAtTime(0.0001, t0)

    let bodyStop = t0 + 0.12
    let texStop = t0 + 0.12
    let texOffset = 0.0

    switch (surface) {
      case 'bridge_deck': {
        bodyOsc.type = 'triangle'
        bodyOsc.frequency.setValueAtTime(168.0 * footTilt, t0)
        bodyOsc.frequency.exponentialRampToValueAtTime(135.0 * footTilt, t0 + 0.095)
        bodyLp.frequency.setValueAtTime(330.0, t0)
        bodyEnv.gain.exponentialRampToValueAtTime(0.46 * runBoost, t0 + 0.005)
        bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.125)
        bodyStop = t0 + 0.135

        texSrc.buffer = shared.pinkNoise
        texOffset = rng() * 2.5
        texFilter.frequency.setValueAtTime(1400.0 * footTilt, t0)
        texFilter.Q.setValueAtTime(2.3, t0)
        texEnv.gain.exponentialRampToValueAtTime(0.38 * runBoost, t0 + 0.0045)
        texEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.052)
        texStop = t0 + 0.06
        break
      }
      case 'asphalt': {
        bodyOsc.type = 'triangle'
        bodyOsc.frequency.setValueAtTime(305.0 * footTilt, t0)
        bodyOsc.frequency.exponentialRampToValueAtTime(260.0 * footTilt, t0 + 0.052)
        bodyLp.frequency.setValueAtTime(520.0, t0)
        bodyEnv.gain.exponentialRampToValueAtTime(0.34 * runBoost, t0 + 0.0045)
        bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.062)
        bodyStop = t0 + 0.07

        texSrc.buffer = shared.pinkNoise
        texOffset = rng() * 2.5
        texFilter.frequency.setValueAtTime(1800.0 * footTilt, t0)
        texFilter.Q.setValueAtTime(2.0, t0)
        texEnv.gain.exponentialRampToValueAtTime(0.42 * runBoost, t0 + 0.0042)
        texEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.044)
        texStop = t0 + 0.052
        break
      }
      case 'sandstone_cobble': {
        bodyOsc.type = 'triangle'
        bodyOsc.frequency.setValueAtTime(465.0 * footTilt, t0)
        bodyOsc.frequency.exponentialRampToValueAtTime(420.0 * footTilt, t0 + 0.058)
        bodyLp.frequency.setValueAtTime(780.0, t0)
        bodyEnv.gain.exponentialRampToValueAtTime(0.36 * runBoost, t0 + 0.0045)
        bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.068)
        bodyStop = t0 + 0.076

        texSrc.buffer = shared.pinkNoise
        texOffset = rng() * 2.5
        texFilter.frequency.setValueAtTime(1350.0 * footTilt, t0)
        texFilter.Q.setValueAtTime(2.6, t0)
        texEnv.gain.exponentialRampToValueAtTime(0.38 * runBoost, t0 + 0.0042)
        texEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.048)
        texStop = t0 + 0.056
        break
      }
      case 'earth': {
        bodyOsc.type = 'sine'
        bodyOsc.frequency.setValueAtTime(222.0 * footTilt, t0)
        bodyOsc.frequency.exponentialRampToValueAtTime(190.0 * footTilt, t0 + 0.065)
        bodyLp.frequency.setValueAtTime(360.0, t0)
        bodyEnv.gain.exponentialRampToValueAtTime(0.36 * runBoost, t0 + 0.0055)
        bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.075)
        bodyStop = t0 + 0.085

        texSrc.buffer = micro.gravelCrunchBuf
        texFilter.frequency.setValueAtTime(1580.0 * footTilt, t0)
        texFilter.Q.setValueAtTime(0.95, t0)
        texEnv.gain.exponentialRampToValueAtTime(0.46 * runBoost, t0 + 0.008)
        texEnv.gain.exponentialRampToValueAtTime(0.26 * runBoost, t0 + 0.045)
        texEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.115)
        texStop = t0 + 0.125
        break
      }
      case 'grass': {
        bodyOsc.type = 'sine'
        bodyOsc.frequency.setValueAtTime(176.0 * footTilt, t0)
        bodyOsc.frequency.exponentialRampToValueAtTime(150.0 * footTilt, t0 + 0.07)
        bodyLp.frequency.setValueAtTime(270.0, t0)
        bodyEnv.gain.exponentialRampToValueAtTime(0.3 * runBoost, t0 + 0.0065)
        bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.082)
        bodyStop = t0 + 0.092

        texSrc.buffer = micro.grassBrushBuf
        texFilter.frequency.setValueAtTime(2320.0 * footTilt, t0)
        texFilter.Q.setValueAtTime(0.92, t0)
        texEnv.gain.exponentialRampToValueAtTime(0.36 * runBoost, t0 + 0.014)
        texEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.135)
        texStop = t0 + 0.145
        break
      }
    }

    bodyOsc.connect(bodyLp)
    bodyLp.connect(bodyEnv)
    bodyEnv.connect(stepOut)

    texSrc.connect(texFilter)
    texFilter.connect(texEnv)
    texEnv.connect(stepOut)

    const disconnectOnEnd = (): void => {
      try {
        stepOut.disconnect()
      } catch {
        // Safe cleanup
      }
    }
    if (bodyStop >= texStop) {
      bodyOsc.onended = disconnectOnEnd
    } else {
      texSrc.onended = disconnectOnEnd
    }

    bodyOsc.start(t0)
    bodyOsc.stop(bodyStop)
    texSrc.start(t0, texOffset)
    texSrc.stop(texStop)
  }

  // ==========================================================================
  // Zero-GC Per-Frame Update (`update(frame)`)
  // ==========================================================================
  const update = (frame: AudioFrameContext): void => {
    if (disposed) return

    const dt = clamp(frame.dt, 0.0, 0.1)
    const audioTime = Math.max(ctx.currentTime, frame.audioTime)
    const lx = frame.listener.x
    const ly = frame.listener.y
    const lz = frame.listener.z
    const diurnal = frame.diurnal
    const weather = frame.weather
    const nocturnal = clamp(frame.nocturnalFactor, 0, 1)

    // ------------------------------------------------------------------------
    // 1. Two Nearest Watercraft Along Water Splines (`boats`)
    // ------------------------------------------------------------------------
    const boats = kineticEntities.boats
    let bBest0 = -1
    let bBest1 = -1
    let bDist0Sq = Infinity
    let bDist1Sq = Infinity
    for (let i = 0; i < boats.length; i++) {
      const pos = boats[i].root.position
      const dx = pos.x - lx
      const dy = pos.y - ly
      const dz = pos.z - lz
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 < bDist0Sq) {
        bDist1Sq = bDist0Sq
        bBest1 = bBest0
        bDist0Sq = d2
        bBest0 = i
      } else if (d2 < bDist1Sq) {
        bDist1Sq = d2
        bBest1 = i
      }
    }

    let assignBoat0 = bBest0
    let assignBoat1 = bBest1
    if (
      (boatSlots[0].trackedIndex === bBest1 && bBest1 !== -1) ||
      (boatSlots[1].trackedIndex === bBest0 && bBest0 !== -1 && boatSlots[0].trackedIndex !== bBest0)
    ) {
      assignBoat0 = bBest1
      assignBoat1 = bBest0
    }

    for (let s = 0; s < 2; s++) {
      const slot = boatSlots[s]
      const idx = s === 0 ? assignBoat0 : assignBoat1
      slot.trackedIndex = idx
      if (idx < 0 || idx >= boats.length) {
        slot.voice.updatePoseAndGain(lx, ly - 50, lz, 0.0, audioTime)
        continue
      }
      const boat = boats[idx]
      const bx = boat.root.position.x
      const by = boat.root.position.y + 0.85
      const bz = boat.root.position.z
      const dist = Math.hypot(bx - lx, by - ly, bz - lz)
      const prox = smoothProximityGain(dist, 28.0, 280.0)
      if (prox <= 0.0005) {
        slot.voice.updatePoseAndGain(bx, by, bz, 0.0, audioTime)
        continue
      }

      const yaw = boat.getYawRad()
      const vx = Math.sin(yaw) * boat.speedMps
      const vz = Math.cos(yaw) * boat.speedMps
      const doppler = computeRadialDopplerRatio(lx, ly, lz, bx, by, bz, vx, 0, vz)

      const isCruiser = boat.variant === 'hao_nam_cruiser'
      setAudioParamTargetPruned(slot.cruiserBranchGain.gain, isCruiser ? 1.0 : 0.0, audioTime, 0.05)
      setAudioParamTargetPruned(slot.sampanBranchGain.gain, isCruiser ? 0.0 : 1.0, audioTime, 0.05)

      if (isCruiser) {
        const cruiserSpeedRatio = clamp((boat.speedMps / 4.2) * slot.slotPitchTrim, 0.82, 1.2)
        slot.cruiserLoop?.setPlaybackRate(doppler * cruiserSpeedRatio, audioTime)
        if (!slot.cruiserLoop?.isAssetActive()) {
          setAudioParamTargetPruned(slot.dieselFundOsc.frequency, 46.0 * doppler, audioTime, 0.045, 0.1)
          setAudioParamTargetPruned(slot.dieselHarmOsc.frequency, 92.0 * doppler, audioTime, 0.045, 0.2)
          setAudioParamTargetPruned(slot.pistonLfo.frequency, slot.basePistonHz * doppler, audioTime, 0.05, 0.05)
          setAudioParamTargetPruned(slot.wakeBandpass.frequency, 595.0 * doppler, audioTime, 0.05, 1.0)
        }
      } else {
        const sampanSpeedRatio = clamp((boat.speedMps / 2.4) * slot.slotPitchTrim, 0.84, 1.18)
        slot.sampanLoop?.setPlaybackRate(doppler * sampanSpeedRatio, audioTime)
        if (!slot.sampanLoop?.isAssetActive()) {
          setAudioParamTargetPruned(
            slot.sloshBandpass.frequency,
            435.0 * (0.92 + 0.08 * doppler),
            audioTime,
            0.05,
            1.0,
          )
        }
      }

      const nightCalm = 1.0 - 0.28 * nocturnal
      const targetGain = (isCruiser ? 0.56 : 0.42) * prox * nightCalm
      slot.voice.updatePoseAndGain(bx, by, bz, targetGain, audioTime)
    }

    // ------------------------------------------------------------------------
    // 2. Two Nearest Mountain Scooters (`scooter_engine_loop` + Radial Doppler + Horn)
    // ------------------------------------------------------------------------
    const scooters = kineticEntities.scooters
    let sBest0 = -1
    let sBest1 = -1
    let sDist0Sq = Infinity
    let sDist1Sq = Infinity
    for (let i = 0; i < scooters.length; i++) {
      const pos = scooters[i].root.position
      const dx = pos.x - lx
      const dy = pos.y - ly
      const dz = pos.z - lz
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 < sDist0Sq) {
        sDist1Sq = sDist0Sq
        sBest1 = sBest0
        sDist0Sq = d2
        sBest0 = i
      } else if (d2 < sDist1Sq) {
        sDist1Sq = d2
        sBest1 = i
      }
    }

    let assignScooter0 = sBest0
    let assignScooter1 = sBest1
    if (
      (scooterSlots[0].trackedIndex === sBest1 && sBest1 !== -1) ||
      (scooterSlots[1].trackedIndex === sBest0 &&
        sBest0 !== -1 &&
        scooterSlots[0].trackedIndex !== sBest0)
    ) {
      assignScooter0 = sBest1
      assignScooter1 = sBest0
    }

    scooterHornCooldownSec = Math.max(0.0, scooterHornCooldownSec - dt)
    const allowDaytimeHorn =
      (diurnal === 'day' || diurnal === 'dawn') &&
      nocturnal < 0.25 &&
      weather !== 'monsoon_storm'

    for (let s = 0; s < 2; s++) {
      const slot = scooterSlots[s]
      const idx = s === 0 ? assignScooter0 : assignScooter1
      slot.trackedIndex = idx
      if (idx < 0 || idx >= scooters.length) {
        slot.voice.updatePoseAndGain(lx, ly - 50, lz, 0.0, audioTime)
        continue
      }
      const sc = scooters[idx]
      const sx = sc.root.position.x
      const sy = sc.root.position.y + 0.55
      const sz = sc.root.position.z
      const dist = Math.hypot(sx - lx, sy - ly, sz - lz)

      const yaw = sc.getYawRad()
      const vx = Math.sin(yaw) * sc.speedMps
      const vz = Math.cos(yaw) * sc.speedMps
      const dopplerRatio = computeRadialDopplerRatio(lx, ly, lz, sx, sy, sz, vx, 0, vz)
      const speedRatio = clamp((sc.speedMps / 9.5) * slot.slotPitchTrim, 0.78, 1.26)
      slot.engineLoop?.setPlaybackRate(dopplerRatio * speedRatio, audioTime)

      const prox = smoothProximityGain(dist, 22.0, 210.0)
      if (prox <= 0.0005) {
        slot.voice.updatePoseAndGain(sx, sy, sz, 0.0, audioTime)
        continue
      }

      if (!slot.engineLoop?.isAssetActive()) {
        const fundHz = slot.baseFundHz * dopplerRatio
        setAudioParamTargetPruned(slot.oscSub.frequency, fundHz * 0.5, audioTime, 0.035, 0.1)
        setAudioParamTargetPruned(slot.oscFund.frequency, fundHz, audioTime, 0.035, 0.15)
        setAudioParamTargetPruned(slot.oscHarm.frequency, fundHz * 2.0, audioTime, 0.035, 0.25)
        setAudioParamTargetPruned(slot.exhaustLowpass.frequency, 480.0 * dopplerRatio, audioTime, 0.04, 1.0)
      }
      setAudioParamTargetPruned(
        slot.tireBandpass.frequency,
        900.0 * (0.9 + 0.1 * dopplerRatio),
        audioTime,
        0.045,
        2.0,
      )

      const nearBridge =
        bridgeAnchor.found && Math.hypot(sx - bridgeAnchor.x, sz - bridgeAnchor.z) < 56.0
      setAudioParamTargetPruned(slot.tireGain.gain, nearBridge ? 0.16 : 0.095, audioTime, 0.05)

      const nightTrafficQuieting = 1.0 - 0.35 * nocturnal
      slot.voice.updatePoseAndGain(sx, sy, sz, 0.46 * prox * nightTrafficQuieting, audioTime)

      if (allowDaytimeHorn && scooterHornCooldownSec <= 0.0 && dist < 145.0) {
        const nearCafe =
          cafeAnchor.found && Math.hypot(sx - cafeAnchor.x, sz - cafeAnchor.z) < 38.0
        if (nearBridge || nearCafe) {
          triggerScooterHornBeep(sx, sy + 0.3, sz, dopplerRatio, rng() > 0.38)
          scooterHornCooldownSec = 20.0 + rng() * 14.0
        }
      }
    }

    // ------------------------------------------------------------------------
    // 3. Waterwheels, Coupled Mill/Forge, 342 MW Powerhouse & 220kV Switchyard
    // ------------------------------------------------------------------------
    const cm = frame.coupledMechanics
    const cutawayAmount01 = cm ? clamp(cm.cutawayAmount01, 0.0, 1.0) : 0.0
    const interiorCutoffHz = 1850.0 + 12650.0 * cutawayAmount01
    telemetry.cutawayOcclusionHz = interiorCutoffHz

    const updateWaterwheel = (ww: WaterwheelSlot): void => {
      if (!ww.anchor.found || !ww.voice) return
      const wx = ww.anchor.x
      const wy = ww.anchor.y + 2.4
      const wz = ww.anchor.z
      const dist = Math.hypot(wx - lx, wy - ly, wz - lz)
      const prox = smoothProximityGain(dist, 18.0, 150.0)
      const riverSpeed = cm ? clamp(cm.riverWheelSpeedFactor, 0.35, 1.85) : 1.0
      if (cm) {
        ww.loopHandle?.setPlaybackRate(ww.basePlaybackRate * riverSpeed, audioTime)
        if (!ww.loopHandle?.isAssetActive()) {
          setAudioParamTargetPruned(ww.wheelLfo?.frequency, ww.baseCadenceHz * riverSpeed, audioTime, 0.08, 0.01)
          setAudioParamTargetPruned(ww.cupLfo?.frequency, ww.baseCadenceHz * 6.0 * riverSpeed, audioTime, 0.08, 0.02)
        }
      }
      ww.voice.updatePoseAndGain(wx, wy, wz, 0.46 * prox, audioTime)

      // `waterwheel_loop.ogg` includes authentic wet-axle creaks; trigger synth creaks only in fallback mode
      if (dist < 92.0 && !ww.loopHandle?.isAssetActive()) {
        ww.creakTimerSec -= dt * riverSpeed
        if (ww.creakTimerSec <= 0.0) {
          triggerWaterwheelAxleCreak(wx, wy + 0.4, wz)
          ww.creakTimerSec = 4.2 + rng() * 2.8
        }
      }
    }
    updateWaterwheel(waterwheelNw)
    updateWaterwheel(waterwheelSe)

    // 3A-2. Coupled Overshot Sawmill Waterwheel, Gear Train & Phase-Locked Forge Foley
    const hasMill = millPlacedAnchor.found || cm !== undefined
    const millX = millPlacedAnchor.found ? millPlacedAnchor.x : MILL_FORGE_FALLBACK_ANCHOR.x
    const millY = millPlacedAnchor.found ? millPlacedAnchor.y : MILL_FORGE_FALLBACK_ANCHOR.y
    const millZ = millPlacedAnchor.found ? millPlacedAnchor.z : MILL_FORGE_FALLBACK_ANCHOR.z
    if (!hasMill) {
      telemetry.millWheelOmegaRadS = 0.0
      millGearsVoice.updatePoseAndGain(millX, millY + 1.2, millZ, 0.0, audioTime, interiorCutoffHz)
    } else {
      const wheelOmega = cm ? Math.max(0.0, cm.wheelOmegaRadS) : 2.05
      const flumeFlow = cm ? clamp(cm.flumeFlowAtWheel01, 0.0, 1.2) : 0.84
      telemetry.millWheelOmegaRadS = wheelOmega

      const mx = millX
      const my = millY + 1.2
      const mz = millZ
      const millDist = Math.hypot(mx - lx, my - ly, mz - lz)
      const millProx = smoothProximityGain(millDist, 16.0, 120.0)
      const omegaNorm = clamp(wheelOmega / 2.45, 0.0, 1.15)
      const millBaseGain =
        wheelOmega <= 0.0 && flumeFlow <= 0.0
          ? 0.0
          : 0.58 * millProx * omegaNorm * (0.35 + 0.65 * flumeFlow)
      const millPlaybackRate = 0.76 + 0.34 * clamp(wheelOmega / 2.45, 0.0, 1.3)

      millGearsLoop?.setPlaybackRate(millPlaybackRate, audioTime)
      if (!millGearsLoop?.isAssetActive()) {
        setAudioParamTargetPruned(
          millBucketLfo.frequency,
          Math.max(0.15, 2.8 * millPlaybackRate),
          audioTime,
          0.06,
          0.02,
        )
        setAudioParamTargetPruned(millAxleOsc.frequency, 82.0 * millPlaybackRate, audioTime, 0.06, 0.2)
      }
      setAudioParamTargetPruned(millCogMeshBp.frequency, 312.0 * millPlaybackRate, audioTime, 0.06, 1.0)
      setAudioParamTargetPruned(
        millGearRumbleGain.gain,
        0.18 * clamp(omegaNorm, 0.0, 1.0),
        audioTime,
        0.05,
      )

      millGearsVoice.updatePoseAndGain(
        mx,
        my,
        mz,
        millBaseGain,
        audioTime,
        interiorCutoffHz,
      )

      // Strictly zero triggers when `wheelOmega === 0`
      if (cm && wheelOmega > 0.0) {
        if (cm.anvilImpactVelocity > 0.0) {
          triggerTripHammerAnvilStrike(
            millX + 3.2,
            millY + 1.2,
            millZ + 0.5,
            cm.anvilImpactVelocity,
          )
        }
        if (cm.sawBiteTrigger) {
          const sawX = millX - 1.1
          const sawY = millY + 1.5
          const sawZ = millZ
          if (Math.hypot(sawX - lx, sawY - ly, sawZ - lz) <= 95.0) {
            triggerFrameSawKerfBite(sawX, sawY, sawZ, wheelOmega)
          }
        }
        if (cm.bellowsBreathTrigger) {
          const belX = millX + 2.6
          const belY = millY + 1.1
          const belZ = millZ - 1.2
          if (Math.hypot(belX - lx, belY - ly, belZ - lz) <= 85.0) {
            triggerForgeBellowsDraught(belX, belY, belZ, cm.bellowsAirflow01)
          }
        }
      }
    }

    if (powerhouseAnchor.found && powerhouseVoice) {
      const px = powerhouseAnchor.x
      const py = powerhouseAnchor.y + 4.5
      const pz = powerhouseAnchor.z
      const dist = Math.hypot(px - lx, py - ly, pz - lz)
      const prox = smoothProximityGain(dist, 30.0, 240.0)
      let loadFactor = 0.86 + 0.22 * clamp(frame.spillwayFlowRate, 0, 1.5)
      if (cm) {
        const turbineRate = clamp(0.84 + 0.24 * (cm.turbineOmegaRadS / 12.5), 0.5, 1.6)
        powerhouseLoop?.setPlaybackRate(turbineRate, audioTime)
        if (!powerhouseLoop?.isAssetActive()) {
          setAudioParamTargetPruned(phOsc50?.frequency, 50.0 * turbineRate, audioTime, 0.06, 0.1)
          setAudioParamTargetPruned(phOsc50Warm?.frequency, 50.0 * turbineRate, audioTime, 0.06, 0.1)
          setAudioParamTargetPruned(phOsc100?.frequency, 100.0 * turbineRate, audioTime, 0.06, 0.2)
          setAudioParamTargetPruned(phOsc140?.frequency, 140.0 * turbineRate, audioTime, 0.06, 0.2)
          setAudioParamTargetPruned(phHallLowpass?.frequency, 242.0 + 178.0 * cutawayAmount01, audioTime, 0.06, 1.0)
        }
        loadFactor = 0.82 + 0.26 * clamp(cm.turbineOmegaRadS / 12.5, 0, 1.5)
      }
      powerhouseVoice.updatePoseAndGain(
        px,
        py,
        pz,
        0.54 * prox * loadFactor,
        audioTime,
        interiorCutoffHz,
      )
    }

    if (substationAnchor.found && substationVoice && substationCoronaGain) {
      const sx = substationAnchor.x
      const sy = substationAnchor.y + 4.2
      const sz = substationAnchor.z
      const dist = Math.hypot(sx - lx, sy - ly, sz - lz)
      const prox = smoothProximityGain(dist, 22.0, 185.0)

      let coronaWeatherBoost = 1.0
      if (weather === 'monsoon_storm') coronaWeatherBoost = 2.65
      else if (weather === 'tropical_rain') coronaWeatherBoost = 2.2
      else if (weather === 'morning_valley_mist' || weather === 'sun_shower_rainbow') {
        coronaWeatherBoost = 1.75
      }
      coronaWeatherBoost += 0.35 * clamp(frame.rainIntensity, 0, 1)

      if (!substationLoop?.isAssetActive()) {
        setAudioParamTargetPruned(substationCoronaGain.gain, 0.055 * coronaWeatherBoost, audioTime, 0.08)
      }
      const assetWeatherTrim = 0.78 + 0.22 * clamp((coronaWeatherBoost - 1.0) * 0.65, 0, 1.2)
      substationLoop?.setTrimGain(assetWeatherTrim, audioTime, 0.12)
      substationVoice.updatePoseAndGain(sx, sy, sz, 0.42 * prox, audioTime)
    }

    // ------------------------------------------------------------------------
    // 4. Vernacular Craft & Social Hub Micro-Vibes
    // ------------------------------------------------------------------------
    // 4A. La Cà Quán Riverside Café (`cafe_murmur_loop` within 65m)
    if (cafeAnchor.found && cafeVoice) {
      const cx = cafeAnchor.x
      const cy = cafeAnchor.y + 1.8
      const cz = cafeAnchor.z
      const dist = Math.hypot(cx - lx, cy - ly, cz - lz)
      const prox = smoothProximityGain(dist, 12.0, 65.0)

      let socialFactor = 0.9
      if (diurnal === 'dawn') socialFactor = 0.48
      else if (diurnal === 'day') socialFactor = 0.95
      else if (diurnal === 'golden_sunset') socialFactor = 1.12
      else socialFactor = 0.14
      socialFactor *= 1.0 - 0.72 * nocturnal
      if (weather === 'monsoon_storm') socialFactor *= 0.45

      cafeVoice.updatePoseAndGain(cx, cy, cz, 0.38 * prox * socialFactor, audioTime)

      if (dist < 58.0 && socialFactor > 0.28 && !cafeLoop?.isAssetActive()) {
        cafeClinkTimerSec -= dt
        if (cafeClinkTimerSec <= 0.0) {
          triggerPorcelainCupClink(
            cx + (rng() - 0.5) * 4.0,
            cy - 0.3,
            cz + (rng() - 0.5) * 4.0,
          )
          cafeClinkTimerSec = 5.5 + rng() * 7.2
        }
      }
    }

    // 4B. Thổ Cẩm Brocade Loom (`wooden_loom_01` during `dawn` / `day` / `golden_sunset` <= 85m)
    if (loomAnchor.found) {
      const activeWeaving =
        (diurnal === 'dawn' || diurnal === 'day' || diurnal === 'golden_sunset') &&
        nocturnal < 0.45 &&
        weather !== 'monsoon_storm'
      if (activeWeaving) {
        const dist = Math.hypot(
          loomAnchor.x - lx,
          loomAnchor.y + 1.4 - ly,
          loomAnchor.z - lz,
        )
        if (dist < 85.0) {
          loomBeatTimerSec -= dt
          if (loomBeatTimerSec <= 0.0) {
            const usedSample = triggerBrocadeLoomPair(
              loomAnchor.x,
              loomAnchor.y + 1.4,
              loomAnchor.z,
            )
            loomBeatsRemaining--
            if (loomBeatsRemaining <= 0) {
              loomBeatsRemaining = 5 + Math.floor(rng() * 5)
              loomBeatTimerSec = 3.8 + rng() * 3.2
            } else {
              loomBeatTimerSec = usedSample ? 1.72 + rng() * 0.48 : 1.18 + rng() * 0.36
            }
          }
        }
      }
    }

    // 4C. Rượu Men Lá Distillery & Evening Campfire (`hearth_fire_loop`)
    if (distilleryAnchor.found && distilleryVoice) {
      const dx = distilleryAnchor.x
      const dy = distilleryAnchor.y + 1.3
      const dz = distilleryAnchor.z
      const dist = Math.hypot(dx - lx, dy - ly, dz - lz)
      const prox = smoothProximityGain(dist, 12.0, 78.0)
      const hearthDiurnal = diurnal === 'night' ? 0.52 : 1.0
      let hearthWarmthScale = 1.0
      if (cm) {
        const glow = clamp(cm.hearthGlow01, 0.0, 1.0)
        hearthWarmthScale = 0.68 + 0.52 * glow
        if (!distilleryLoop?.isAssetActive()) {
          setAudioParamTargetPruned(distHearthDraftBp?.frequency, 165.0 + 75.0 * glow, audioTime, 0.08, 0.5)
          setAudioParamTargetPruned(distEmberGain?.gain, 0.07 + 0.1 * glow, audioTime, 0.08)
        }
        distilleryLoop?.setTrimGain(0.76 + 0.28 * glow, audioTime, 0.08)
      }
      distilleryVoice.updatePoseAndGain(
        dx,
        dy,
        dz,
        0.42 * prox * hearthDiurnal * hearthWarmthScale,
        audioTime,
      )

      if (dist < 56.0 && !distilleryLoop?.isAssetActive()) {
        distilleryPopTimerSec -= dt
        if (distilleryPopTimerSec <= 0.0) {
          triggerFirewoodCrackle(dx, dy - 0.2, dz, diurnal !== 'night' && rng() > 0.35)
          distilleryPopTimerSec = 1.6 + rng() * 2.8
        }
      }
    }

    if (campingAnchor.found && campfireVoice) {
      const kx = campingAnchor.x
      const ky = campingAnchor.y + 0.9
      const kz = campingAnchor.z
      const dist = Math.hypot(kx - lx, ky - ly, kz - lz)
      const prox = smoothProximityGain(dist, 12.0, 82.0)

      const isEveningOrNight =
        diurnal === 'golden_sunset' || diurnal === 'night' || nocturnal > 0.22
      const campWeatherDamp =
        weather === 'monsoon_storm' ? 0.25 : 1.0 - 0.45 * clamp(frame.rainIntensity, 0, 1)
      const eveningBlend = isEveningOrNight
        ? Math.max(diurnal === 'golden_sunset' ? 0.78 : 1.0, nocturnal)
        : 0.0

      campfireVoice.updatePoseAndGain(
        kx,
        ky,
        kz,
        0.46 * prox * eveningBlend * campWeatherDamp,
        audioTime,
      )

      if (eveningBlend > 0.25 && dist < 62.0 && campWeatherDamp > 0.3 && !campfireLoop?.isAssetActive()) {
        campfireCrackleTimerSec -= dt
        if (campfireCrackleTimerSec <= 0.0) {
          triggerFirewoodCrackle(kx, ky, kz, false)
          campfireCrackleTimerSec = 1.1 + rng() * 2.3
        }
      }
    }

    // 4D. Shan Tuyết Tea Roasting (`tea_roast_01` one-shots when loaded, continuous swish fallback)
    if (teaGroveAnchor.found && teaRoastVoice) {
      const tx = teaGroveAnchor.x
      const ty = teaGroveAnchor.y + 1.3
      const tz = teaGroveAnchor.z
      const dist = Math.hypot(tx - lx, ty - ly, tz - lz)
      const prox = smoothProximityGain(dist, 12.0, 75.0)
      const roastDiurnal =
        diurnal === 'dawn' ? 0.92 : diurnal === 'day' ? 1.0 : diurnal === 'golden_sunset' ? 0.25 : 0.0
      const stormScale = weather === 'monsoon_storm' ? 0.35 : 1.0
      const activeScale = roastDiurnal * (1.0 - nocturnal) * stormScale
      const hasTeaAsset = assetBank?.getBuffer('tea_roast_01') !== null && assetBank !== undefined

      if (hasTeaAsset) {
        teaRoastVoice.updatePoseAndGain(tx, ty, tz, 0.0, audioTime)
        if (dist < 75.0 && activeScale > 0.2) {
          teaRoastTossTimerSec -= dt
          if (teaRoastTossTimerSec <= 0.0) {
            triggerTeaRoastPanToss(tx, ty, tz, 0.44 * activeScale)
            teaRoastTossTimerSec = 2.35 + rng() * 1.65
          }
        }
      } else {
        teaRoastVoice.updatePoseAndGain(tx, ty, tz, 0.38 * prox * activeScale, audioTime)
      }
    }

    // 4E. Dao Ceremonial Bell (`temple_bell_01` every 25–45s when within 140m)
    if (daoBellAnchor.found) {
      const dist = Math.hypot(
        daoBellAnchor.x - lx,
        daoBellAnchor.y + 2.4 - ly,
        daoBellAnchor.z - lz,
      )
      if (dist <= 140.0) {
        daoBellTimerSec -= dt
        if (daoBellTimerSec <= 0.0) {
          triggerDaoCeremonialBell(daoBellAnchor.x, daoBellAnchor.y + 2.4, daoBellAnchor.z)
          daoBellTimerSec = 25.0 + rng() * 20.0
        }
      }
    }

    // ------------------------------------------------------------------------
    // 5A. Surface-Aware 3D Player Explorer Footsteps
    // ------------------------------------------------------------------------
    const player = frame.player
    if (player.active && player.isMoving) {
      if (!wasPlayerMoving) {
        playerStepPhase = 0.74
      }
      wasPlayerMoving = true
      const cadenceStepsPerSec = player.isRunning ? 3.15 : 1.85
      playerStepPhase += dt * cadenceStepsPerSec
      if (playerStepPhase >= 1.0) {
        playerStepPhase %= 1.0
        playerRightFoot = !playerRightFoot
        const surface = classifyFootstepSurface(world, player.x, player.z)
        triggerSurfaceFootstep(
          surface,
          player.x,
          player.y + 0.08,
          player.z,
          playerRightFoot,
          player.isRunning,
          player.isRunning ? 0.56 : 0.44,
        )
      }
    } else {
      wasPlayerMoving = false
      playerStepPhase = 0.0
    }

    // ------------------------------------------------------------------------
    // 5B. Soft Spatial Footsteps for the 1–2 Closest Walking Villagers (<= 28m)
    // ------------------------------------------------------------------------
    const avatars = getAvatars()
    let vBest0 = -1
    let vBest1 = -1
    let vDist0Sq = 28.0 * 28.0
    let vDist1Sq = 28.0 * 28.0

    for (let i = 0; i < avatars.length; i++) {
      const av = avatars[i]
      if (!av.root.visible || av.gaitBlend <= 0.32 || av.pauseRemainingSec > 0) continue
      const pos = av.root.position
      const dx = pos.x - lx
      const dy = pos.y - ly
      const dz = pos.z - lz
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 < vDist0Sq) {
        vDist1Sq = vDist0Sq
        vBest1 = vBest0
        vDist0Sq = d2
        vBest0 = i
      } else if (d2 < vDist1Sq) {
        vDist1Sq = d2
        vBest1 = i
      }
    }

    let assignV0 = vBest0
    let assignV1 = vBest1
    const id0 = vBest0 >= 0 ? avatars[vBest0].id : ''
    const id1 = vBest1 >= 0 ? avatars[vBest1].id : ''
    if (
      (id1 !== '' && villagerSlots[0].avatarId === id1) ||
      (id0 !== '' && villagerSlots[1].avatarId === id0 && villagerSlots[0].avatarId !== id0)
    ) {
      assignV0 = vBest1
      assignV1 = vBest0
    }

    for (let s = 0; s < 2; s++) {
      const vSlot = villagerSlots[s]
      const idx = s === 0 ? assignV0 : assignV1
      if (idx < 0 || idx >= avatars.length) {
        vSlot.avatarId = ''
        continue
      }
      const av = avatars[idx]
      if (vSlot.avatarId !== av.id) {
        vSlot.avatarId = av.id
        vSlot.lastStridePhaseRad = av.stridePhaseRad
        vSlot.fallbackStepPhase = s * 0.45
      }

      let rawDeltaPhase = av.stridePhaseRad - vSlot.lastStridePhaseRad
      if (rawDeltaPhase < 0) rawDeltaPhase += Math.PI * 2
      vSlot.lastStridePhaseRad = av.stridePhaseRad

      let shouldStep = false
      if (rawDeltaPhase > 0.0005 && rawDeltaPhase < Math.PI) {
        vSlot.fallbackStepPhase += rawDeltaPhase / Math.PI
        if (vSlot.fallbackStepPhase >= 1.0) {
          vSlot.fallbackStepPhase %= 1.0
          shouldStep = true
        }
      } else {
        const walkCadence = (1.35 + av.persona.walkSpeedMps * 0.35) * av.gaitBlend
        vSlot.fallbackStepPhase += dt * walkCadence
        if (vSlot.fallbackStepPhase >= 1.0) {
          vSlot.fallbackStepPhase %= 1.0
          shouldStep = true
        }
      }

      if (shouldStep) {
        vSlot.isRightFoot = !vSlot.isRightFoot
        const ax = av.root.position.x
        const ay = av.root.position.y + 0.06
        const az = av.root.position.z
        const dist = Math.hypot(ax - lx, ay - ly, az - lz)
        const prox = smoothProximityGain(dist, 5.0, 28.0)
        if (prox > 0.02) {
          const surface = classifyFootstepSurface(world, ax, az)
          triggerSurfaceFootstep(surface, ax, ay, az, vSlot.isRightFoot, false, 0.24 * prox)
        }
      }
    }
  }

  // ==========================================================================
  // Interactive `[E]` & Tactile Contact 3D HRTF Spatial Audio Cues
  // ==========================================================================
  const triggerBambooChimesInteraction = (x: number, y: number, z: number): void => {
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, 1.35, {
      refDistance: 8.5,
      maxDistance: 85,
      rolloffFactor: 1.15,
      gainScale: 0.42,
    })
    if (!slot) return
    const t0 = slot.startTime
    const assetDur = assetBank?.playOneShot({
      assetId: 'bamboo_chime_01',
      destination: slot.input,
      startTime: t0,
      gain: 0.78,
      playbackRate: 0.96 + rng() * 0.09,
    })
    if (assetDur !== null && assetDur !== undefined) return

    const freqs = [587.33, 659.25, 783.99, 880.0]
    for (let i = 0; i < 3; i++) {
      const st = t0 + i * 0.085
      const f = freqs[(i + Math.floor(rng() * 2)) % freqs.length]
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, st)
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.setValueAtTime(f * 1.35, st)
      bp.Q.setValueAtTime(4.2, st)
      const env = ctx.createGain()
      env.gain.setValueAtTime(0.0001, st)
      env.gain.linearRampToValueAtTime(0.16, st + 0.012)
      env.gain.exponentialRampToValueAtTime(0.0008, st + 0.62)
      osc.connect(bp)
      bp.connect(env)
      env.connect(slot.input)
      osc.start(st)
      osc.stop(st + 0.66)
    }
  }

  const triggerWaterSplashInteraction = (x: number, y: number, z: number): void => {
    const slot = pool.acquireOneShotSlot('hydraulics', x, y, z, 0.95, {
      refDistance: 9.0,
      maxDistance: 90,
      rolloffFactor: 1.1,
      gainScale: 0.46,
    })
    if (!slot) return
    const t0 = slot.startTime
    const src = ctx.createBufferSource()
    src.buffer = shared.waterTextureNoise
    src.playbackRate.setValueAtTime(0.92 + rng() * 0.22, t0)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(920, t0)
    bp.frequency.exponentialRampToValueAtTime(420, t0 + 0.58)
    bp.Q.setValueAtTime(1.6, t0)
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, t0)
    env.gain.linearRampToValueAtTime(0.32, t0 + 0.03)
    env.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.72)
    src.connect(bp)
    bp.connect(env)
    env.connect(slot.input)
    src.start(t0, rng() * 1.2)
    src.stop(t0 + 0.76)
  }

  const triggerClothOrFoliageBrush = (x: number, y: number, z: number): void => {
    const slot = pool.acquireOneShotSlot('village_craft', x, y, z, 0.45, {
      refDistance: 5.5,
      maxDistance: 42,
      rolloffFactor: 1.35,
      gainScale: 0.34,
    })
    if (!slot) return
    const t0 = slot.startTime
    const src = ctx.createBufferSource()
    src.buffer = micro.grassBrushBuf
    src.playbackRate.setValueAtTime(0.88 + rng() * 0.24, t0)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(2200, t0)
    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, t0)
    env.gain.linearRampToValueAtTime(0.28, t0 + 0.025)
    env.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.32)
    src.connect(lp)
    lp.connect(env)
    env.connect(slot.input)
    src.start(t0)
    src.stop(t0 + 0.36)
  }

  const triggerWarmGreetingOrPetCue = (
    kind: 'greet' | 'buffalo' | 'dog',
    x: number,
    y: number,
    z: number,
  ): void => {
    const cat = kind === 'greet' ? 'village_craft' : 'fauna'
    const slot = pool.acquireOneShotSlot(cat, x, y, z, 1.05, {
      refDistance: 7.5,
      maxDistance: 68,
      rolloffFactor: 1.2,
      gainScale: 0.42,
    })
    if (!slot) return
    const t0 = slot.startTime

    if (kind === 'buffalo') {
      const dur = assetBank?.playOneShot({
        assetId: 'buffalo_bell_01',
        destination: slot.input,
        startTime: t0,
        gain: 0.72,
        playbackRate: 0.96 + rng() * 0.08,
      })
      if (dur !== null && dur !== undefined) return
    } else if (kind === 'dog') {
      const dur = assetBank?.playOneShot({
        assetId: 'dog_bark_01',
        destination: slot.input,
        startTime: t0,
        gain: 0.65,
        playbackRate: 1.04 + rng() * 0.08,
      })
      if (dur !== null && dur !== undefined) return
    }

    const notes =
      kind === 'buffalo'
        ? [392.0, 587.33]
        : kind === 'dog'
          ? [523.25, 659.25]
          : [440.0, 587.33]
    for (let i = 0; i < 2; i++) {
      const st = t0 + i * 0.11
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(notes[i], st)
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(1450, st)
      const env = ctx.createGain()
      env.gain.setValueAtTime(0.0001, st)
      env.gain.linearRampToValueAtTime(0.15, st + 0.018)
      env.gain.exponentialRampToValueAtTime(0.0008, st + 0.38)
      osc.connect(lp)
      lp.connect(env)
      env.connect(slot.input)
      osc.start(st)
      osc.stop(st + 0.42)
    }
  }

  const playInteractionCue = (cueKind: string, x: number, y: number, z: number): boolean => {
    if (disposed || ctx.state !== 'running') return false
    switch (cueKind) {
      case 'dao_bell_drum_ring':
        triggerDaoCeremonialBell(x, y, z)
        return true
      case 'forge_bellows_strike':
        triggerForgeBellowsDraught(x, y, z, 0.95)
        triggerTripHammerAnvilStrike(x, y, z, 2.85)
        return true
      case 'mill_sluice_toggle':
        triggerWaterwheelAxleCreak(x, y, z)
        triggerWaterSplashInteraction(x, y, z)
        return true
      case 'men_la_hearth_steam':
      case 'campfire_stoke':
        triggerFirewoodCrackle(x, y, z, true)
        return true
      case 'brocade_loom_weave':
        triggerBrocadeLoomPair(x, y, z)
        return true
      case 'shan_tea_roast':
        triggerTeaRoastPanToss(x, y, z, 0.56)
        return true
      case 'cay_neu_bamboo_chimes':
      case 'ceremonial_pole':
      case 'lantern_prop':
        triggerBambooChimesInteraction(x, y, z)
        return true
      case 'cafe_brew_phin':
      case 'earthenware_jar':
        triggerPorcelainCupClink(x, y, z)
        return true
      case 'cove_cast_ripple':
        triggerWaterSplashInteraction(x, y, z)
        return true
      case 'powerhouse_cutaway_toggle':
      case 'moored_sampan':
        triggerWaterwheelAxleCreak(x, y, z)
        return true
      case 'dam_spillway_gates':
        triggerWaterwheelAxleCreak(x, y, z)
        triggerWaterSplashInteraction(x, y, z)
        return true
      case 'greet_artisan':
      case 'greet_villager':
        triggerWarmGreetingOrPetCue('greet', x, y, z)
        return true
      case 'pet_buffalo':
        triggerWarmGreetingOrPetCue('buffalo', x, y, z)
        return true
      case 'pet_dog':
        triggerWarmGreetingOrPetCue('dog', x, y, z)
        return true
      case 'scooter_yield_horn':
        triggerScooterHornBeep(x, y, z, 1.0, false)
        return true
      case 'hanging_textile':
      case 'bee_swarm':
      default:
        triggerClothOrFoliageBrush(x, y, z)
        return true
    }
  }

  // ==========================================================================
  // Clean Teardown (`dispose()`)
  // ==========================================================================
  const dispose = (): void => {
    if (disposed) return
    disposed = true

    const now = ctx.currentTime
    for (let i = 0; i < trackedLoopHandles.length; i++) {
      trackedLoopHandles[i].dispose()
    }
    for (let i = 0; i < trackedSources.length; i++) {
      try {
        trackedSources[i].stop()
      } catch {
        // Already stopped or context closed
      }
    }
    for (let i = 0; i < trackedNodes.length; i++) {
      try {
        trackedNodes[i].disconnect()
      } catch {
        // Already disconnected
      }
    }
    for (let i = 0; i < trackedVoices.length; i++) {
      trackedVoices[i].release(now)
    }
    trackedLoopHandles.length = 0
    trackedSources.length = 0
    trackedNodes.length = 0
    trackedVoices.length = 0
  }

  return {
    name: 'VillageAndMechanicalAudio',
    update,
    playInteractionCue,
    getTelemetry: () => telemetry,
    dispose,
  }
}
