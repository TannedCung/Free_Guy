/**
 * Na Hang Hydroelectric Dam & Tày Valley — Specialist 1: Hydraulic & River Flow Spatial Audio
 * (`HydraulicsAndRiverAudio.ts`)
 *
 * Asset-First (`.ogg` 48 kHz dry mono) + Real-Time 3D `HRTF` Spatial Audio implementation:
 *  1. Continuous Sông Gâm River Flow Triad (`river_flow_upstream`, `river_flow_center`,
 *     `river_flow_downstream`) sliding silkily along the true river channel spline with
 *     decorrelated `.ogg` loops (`river_gentle_loop`, `river_riffle_loop`, `river_rapids_loop`)
 *     so flowing water audibly approaches from the upstream ear, rushes past center, and washes
 *     away downstream with zero comb filtering.
 *  2. End-to-End CFRD Spillway Cascade (`spillway_crest_chute` -> `spillway_chute_loop`) along
 *     strictly monotonic decreasing `Y` + Plunge-Pool Sub-Bass Boil (`spillway_plunge_boil` ->
 *     `spillway_plunge_loop`), driving smooth BGM ducking via `cascadeRoarProximity`.
 *  3. Calm Reservoir Shoreline & Floating Village Cove Lapping (`reservoir_cove_lap` ->
 *     `cove_lapping_loop`) around `hao_nam_pier`, `lang_chai_floating_village`,
 *     `be_ca_fish_cages`, `cfrd_dam` waterproof face, and `forested_eastern_island`.
 *  4. Downstream-drifting `water_bubble_01` and floating-dock `wooden_pontoon_bump_01` spatial
 *     one-shots within `65m` of the river shore or floating reservoir coves.
 *
 * Each continuous voice routes procedural synthesis through a per-voice `fallbackGainNode`
 * (`gain = 1.0`) that automatically crossfades to `0` the instant its `.ogg` loop decodes,
 * keeping offline `vitest` unit tests 100% functional while delivering real field-recorded
 * timbre in the browser. Zero per-frame heap allocations inside `update(frame)`.
 */
import type {
  AudioFrameContext,
  ContinuousSpatialVoiceHandle,
  ManagedAssetLoopHandle,
  SpatialAudioSpecialistModule,
  SpecialistWorldInitDeps,
} from './audioContracts'
import {
  buildFlowSplineStations,
  projectFlowSplineTriad,
  setAudioParamTargetPruned,
  type FlowSplineStation3D,
  type FlowTriadProjectionResult,
} from './spatialPool'
import type { NaHangWorldModel } from '../core/worldTypes'
import type { PlacedStructureRecord } from '../WorldAssembly'
import type { SpillwayProfileSpec } from '../WaterAndHydraulics'

export interface HydraulicsAudioTelemetry {
  dominantZone:
    | 'reservoir_cove'
    | 'spillway_weir'
    | 'spillway_chute'
    | 'plunge_pool'
    | 'tailrace_rapids'
    | 'song_gam_river'
  /** [0..1] loudness proximity of the roaring spillway chute & plunge pool (used to duck BGM) */
  cascadeRoarProximity: number
  /** [-1..1] dot product of river/tailrace flow chord with listener right-ear vector */
  riverFlowAlignmentDot: number
}

export interface HydraulicsAndRiverAudioController extends SpatialAudioSpecialistModule {
  getTelemetry(): HydraulicsAudioTelemetry
}

interface ReservoirShoreAnchor {
  x: number
  z: number
  /** [0..1] wooden pontoon / floating raft proximity weight */
  pontoonWeight: number
}

interface ActiveOneShotCleanup {
  endTime: number
  sources: AudioScheduledSourceNode[]
  nodes: AudioNode[]
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1)
  return t * t * (3.0 - 2.0 * t)
}

function smoothFalloff(dist: number, innerR: number, outerR: number): number {
  return 1.0 - smoothstep(innerR, outerR, dist)
}

function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  const alpha = 1.0 - Math.exp(-stiffness * Math.max(0, dt))
  return current + (target - current) * alpha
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

function setParamSmooth(param: AudioParam, value: number, audioTime: number, tauSec: number): void {
  setAudioParamTargetPruned(param, value, audioTime, tauSec, 0.005)
}

function safeConnectModulator(modulator: AudioNode, target: AudioParam): void {
  try {
    modulator.connect(target)
  } catch {
    // Graceful no-op in minimal headless unit-test mocks that only connect AudioNode -> AudioNode
  }
}

/**
 * Centers a candidate `[seedX, seedZ]` onto the deepest true `world.isTailraceWater` channel
 * along the cross-river normal `(-flowZ, flowX)` and measures true physical channel width.
 */
function centerInRiverChannel(
  world: NaHangWorldModel,
  seedX: number,
  seedZ: number,
  flowX: number,
  flowZ: number,
): { x: number; z: number; widthM: number } {
  const nx = -flowZ
  const nz = flowX

  const scanCrossSection = (maxHalfSpanM: number, stepM: number): { x: number; z: number; widthM: number } | null => {
    let minOff = Infinity
    let maxOff = -Infinity
    let weightedOffSum = 0
    let weightSum = 0

    for (let off = -maxHalfSpanM; off <= maxHalfSpanM; off += stepM) {
      const tx = seedX + nx * off
      const tz = seedZ + nz * off
      if (world.isTailraceWater(tx, tz)) {
        if (off < minOff) minOff = off
        if (off > maxOff) maxOff = off
        const depth = Math.max(0.15, world.getWaterDepth(tx, tz))
        const w = 0.4 + depth
        weightedOffSum += off * w
        weightSum += w
      }
    }

    if (weightSum <= 0) return null
    const bestOff = weightedOffSum / weightSum
    const widthM = clamp(maxOff - minOff + stepM, 18, 92)
    return {
      x: seedX + nx * bestOff,
      z: seedZ + nz * bestOff,
      widthM,
    }
  }

  return (
    scanCrossSection(64, 4) ??
    scanCrossSection(112, 6) ?? {
      x: seedX,
      z: seedZ,
      widthM: 34,
    }
  )
}

/**
 * Builds the continuous ordered 3D river spline from the powerhouse tailrace & `tailraceFoamPath`
 * merge all the way downstream along Sông Gâm past `powerhouse`, `la_ca_quan_cafe`,
 * `gam_river_bridge`, and `na_hang_camping` at `y = world.TAILRACE_WATER_Y`, with `turbulence`
 * monotonically relaxing from `0.78` in the foaming tailrace down to `0.26` along the placid bend.
 */
function buildSongGamRiverSpline(
  world: NaHangWorldModel,
  spillwaySpec: SpillwayProfileSpec,
): FlowSplineStation3D[] {
  const waterY = world.TAILRACE_WATER_Y
  const ph = world.landmarks.powerhouse
  const mergeXZ = world.spillwayProfile.tailraceMergeXZ
  const bridge = world.landmarks.gam_river_bridge

  const guideDx = bridge.x - mergeXZ[0]
  const guideDz = bridge.z - mergeXZ[1]
  const guideLen = Math.hypot(guideDx, guideDz) || 1
  const guideUx = guideDx / guideLen
  const guideUz = guideDz / guideLen

  const rawSeedsXZ: Array<[number, number]> = [
    [ph.x - 16.0, ph.z + 36.0],
    [lerp(ph.x - 18.0, mergeXZ[0], 0.48) + 22.0, lerp(ph.z + 36.0, mergeXZ[1], 0.48)],
    [mergeXZ[0], mergeXZ[1]],
  ]

  const foamPath = spillwaySpec.tailraceFoamPath
  for (let i = 0; i < foamPath.length; i++) {
    const fx = foamPath[i][0]
    const fz = foamPath[i][1]
    const projFromMerge = (fx - mergeXZ[0]) * guideUx + (fz - mergeXZ[1]) * guideUz
    if (projFromMerge >= -12.0) {
      rawSeedsXZ.push([fx, fz])
    }
  }

  const orderedChannelPts: Array<{ x: number; z: number; widthM: number }> = []
  for (let i = 0; i < rawSeedsXZ.length; i++) {
    const sx = rawSeedsXZ[i][0]
    const sz = rawSeedsXZ[i][1]
    const fv = world.getRiverFlowVector(sx, sz)
    const fLen = Math.hypot(fv[0], fv[1]) || 1
    const fx = fv[0] / fLen
    const fz = fv[1] / fLen
    const centered = centerInRiverChannel(world, sx, sz, fx, fz)

    if (orderedChannelPts.length > 0) {
      const prev = orderedChannelPts[orderedChannelPts.length - 1]
      const stepDx = centered.x - prev.x
      const stepDz = centered.z - prev.z
      const stepDist = Math.hypot(stepDx, stepDz)
      const forwardDot = stepDx * fx + stepDz * fz
      if (stepDist < 14.0 || forwardDot <= 4.0) {
        continue
      }
    }
    orderedChannelPts.push(centered)
  }

  let cur =
    orderedChannelPts.length > 0
      ? orderedChannelPts[orderedChannelPts.length - 1]
      : { x: mergeXZ[0], z: mergeXZ[1], widthM: 36 }

  const stepM = 38.0
  for (let step = 0; step < 26; step++) {
    const fv = world.getRiverFlowVector(cur.x, cur.z)
    const fLen = Math.hypot(fv[0], fv[1]) || 1
    const fx = fv[0] / fLen
    const fz = fv[1] / fLen
    const nextSeedX = cur.x + fx * stepM
    const nextSeedZ = cur.z + fz * stepM

    if (
      nextSeedX < -world.HALF_WORLD_W - 55.0 ||
      nextSeedX > world.HALF_WORLD_W + 55.0 ||
      nextSeedZ < -world.HALF_WORLD_D - 55.0 ||
      nextSeedZ > world.HALF_WORLD_D + 55.0
    ) {
      break
    }

    const nextFv = world.getRiverFlowVector(nextSeedX, nextSeedZ)
    const nfLen = Math.hypot(nextFv[0], nextFv[1]) || 1
    const centered = centerInRiverChannel(world, nextSeedX, nextSeedZ, nextFv[0] / nfLen, nextFv[1] / nfLen)
    const dx = centered.x - cur.x
    const dz = centered.z - cur.z
    if (Math.hypot(dx, dz) < 10.0) break

    orderedChannelPts.push(centered)
    cur = centered
  }

  const totalPts = orderedChannelPts.length
  const cumLengths: number[] = [0]
  for (let i = 1; i < totalPts; i++) {
    const d = Math.hypot(
      orderedChannelPts[i].x - orderedChannelPts[i - 1].x,
      orderedChannelPts[i].z - orderedChannelPts[i - 1].z,
    )
    cumLengths.push(cumLengths[i - 1] + d)
  }
  const totalRiverLen = Math.max(1.0, cumLengths[cumLengths.length - 1] ?? 1.0)

  const waypoints = orderedChannelPts.map((pt, idx) => {
    const u = cumLengths[idx] / totalRiverLen
    const turbulence = lerp(0.78, 0.26, Math.pow(u, 0.82))
    return {
      x: pt.x,
      y: waterY,
      z: pt.z,
      widthM: pt.widthM,
      turbulence,
    }
  })

  return buildFlowSplineStations(waypoints)
}

/**
 * Builds the 3D CFRD spillway cascade spline directly from `deps.spillwayProfileSpec.stations`
 * (`reservoir forebay -> weir crest -> inclined ski-jump chute -> flip-bucket -> plunge pool`),
 * guaranteeing strictly monotonic decreasing `Y` at every station.
 */
function buildSpillwayCascadeSpline(
  world: NaHangWorldModel,
  spillwaySpec: SpillwayProfileSpec,
): FlowSplineStation3D[] {
  const src = spillwaySpec.stations
  const waypoints: Array<{ x: number; y: number; z: number; widthM: number; turbulence: number }> = []

  if (src.length >= 2) {
    let prevY = Infinity
    for (let i = 0; i < src.length; i++) {
      const st = src[i]
      const monotonicY = i === 0 ? st.y : Math.min(prevY - 0.03, st.y)
      prevY = monotonicY
      waypoints.push({
        x: st.x,
        y: monotonicY,
        z: st.z,
        widthM: st.widthM,
        turbulence: clamp(st.aeration, 0.04, 1.0),
      })
    }
  } else {
    const sp = world.spillwayProfile
    const steps = 12
    let prevY = world.RESERVOIR_WATER_Y
    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const x = lerp(sp.weirCenter[0], sp.plungePoolCenter[0], u)
      const z = lerp(sp.weirCenter[1], sp.plungePoolCenter[1], u)
      const rawY = u === 0 ? world.RESERVOIR_WATER_Y - 0.05 : sp.sampleChuteY(clamp(u * 1.08, 0, 1))
      const y = i === 0 ? rawY : Math.min(prevY - 0.05, rawY)
      prevY = y
      waypoints.push({
        x,
        y,
        z,
        widthM: lerp(sp.weirWidthM, sp.chuteEndWidthM, u),
        turbulence: clamp(0.08 + u * 0.92, 0.05, 1.0),
      })
    }
  }

  return buildFlowSplineStations(waypoints)
}

/**
 * Probes radial directions around `(cx, cz)` to locate shallow reservoir shoreline points
 * where `world.isReservoirWater` meets the bank (`RESERVOIR_WATER_Y`).
 */
function collectShorelineRingAnchors(
  world: NaHangWorldModel,
  cx: number,
  cz: number,
  minR: number,
  maxR: number,
  radialDirs: number,
  pontoonWeight: number,
  out: ReservoirShoreAnchor[],
): void {
  const waterY = world.RESERVOIR_WATER_Y
  for (let d = 0; d < radialDirs; d++) {
    const ang = (d / radialDirs) * Math.PI * 2
    const cosA = Math.cos(ang)
    const sinA = Math.sin(ang)
    for (let r = minR; r <= maxR; r += 8) {
      const px = cx + cosA * r
      const pz = cz + sinA * r
      if (Math.abs(px) > world.HALF_WORLD_W - 16 || Math.abs(pz) > world.HALF_WORLD_D - 16) break
      if (!world.isReservoirWater(px, pz)) continue
      const h = world.getTerrainHeight(px, pz)
      if (h >= waterY - 3.2 && h <= waterY - 0.08) {
        out.push({ x: px, z: pz, pontoonWeight })
        break
      }
    }
  }
}

/**
 * Pre-bakes reservoir shoreline & floating-village pontoon anchors around `hao_nam_pier`,
 * `lang_chai_floating_village`, `be_ca_fish_cages`, `cfrd_dam` upstream waterproof face,
 * `forested_eastern_island`, and moored reservoir structures at `y = world.RESERVOIR_WATER_Y`.
 */
function buildReservoirShoreAnchors(
  world: NaHangWorldModel,
  placedStructures: ReadonlyArray<PlacedStructureRecord>,
): ReservoirShoreAnchor[] {
  const anchors: ReservoirShoreAnchor[] = []
  const lm = world.landmarks

  const pontoonHubs: Array<{ x: number; z: number; weight: number }> = [
    { x: lm.hao_nam_pier.x, z: lm.hao_nam_pier.z, weight: 1.0 },
    { x: lm.lang_chai_floating_village.x, z: lm.lang_chai_floating_village.z, weight: 1.0 },
    { x: lm.be_ca_fish_cages.x, z: lm.be_ca_fish_cages.z, weight: 0.9 },
  ]
  for (let i = 0; i < pontoonHubs.length; i++) {
    const hub = pontoonHubs[i]
    anchors.push({ x: hub.x, z: hub.z, pontoonWeight: hub.weight })
    collectShorelineRingAnchors(world, hub.x, hub.z, 12, 76, 8, hub.weight * 0.85, anchors)
  }

  for (let i = 0; i < placedStructures.length; i++) {
    const st = placedStructures[i]
    if (st.seatingMode === 'reservoir_water') {
      anchors.push({ x: st.worldX, z: st.worldZ, pontoonWeight: 0.92 })
    }
  }

  const wpPoly = world.damWaterproofPolyline
  const weirXZ = world.spillwayProfile.weirCenter
  for (let i = 0; i < wpPoly.length - 1; i++) {
    const ax = wpPoly[i][0]
    const az = wpPoly[i][1]
    const bx = wpPoly[i + 1][0]
    const bz = wpPoly[i + 1][1]
    const segLen = Math.hypot(bx - ax, bz - az)
    const subSteps = Math.max(1, Math.ceil(segLen / 34.0))
    for (let s = 0; s <= subSteps; s++) {
      const t = s / subSteps
      const px = lerp(ax, bx, t)
      const pz = lerp(az, bz, t)
      if (Math.hypot(px - weirXZ[0], pz - weirXZ[1]) > 38.0) {
        anchors.push({ x: px, z: pz, pontoonWeight: 0.0 })
      }
    }
  }

  collectShorelineRingAnchors(
    world,
    lm.forested_eastern_island.x,
    lm.forested_eastern_island.z,
    36,
    210,
    14,
    0.0,
    anchors,
  )
  collectShorelineRingAnchors(
    world,
    lm.diem_cau_ca_fishing_spot.x,
    lm.diem_cau_ca_fishing_spot.z,
    8,
    72,
    8,
    0.15,
    anchors,
  )

  if (anchors.length === 0) {
    anchors.push({ x: lm.hao_nam_pier.x, z: lm.hao_nam_pier.z, pontoonWeight: 1.0 })
  }
  return anchors
}

export function createHydraulicsAndRiverAudio(
  deps: SpecialistWorldInitDeps,
): HydraulicsAndRiverAudioController {
  const { ctx, pool, assetBank, world, placedStructures, spillwayProfileSpec } = deps
  const buffers = pool.sharedBuffers

  const riverStations = buildSongGamRiverSpline(world, spillwayProfileSpec)
  const spillwayStations = buildSpillwayCascadeSpline(world, spillwayProfileSpec)
  const totalSpillwayLen =
    spillwayStations.length > 0 ? Math.max(1.0, spillwayStations[spillwayStations.length - 1].s) : 1.0
  const reservoirAnchors = buildReservoirShoreAnchors(world, placedStructures)

  const plungeAnchorX = world.spillwayProfile.plungePoolCenter[0]
  const plungeAnchorY = world.TAILRACE_WATER_Y + 2.5
  const plungeAnchorZ = world.spillwayProfile.plungePoolCenter[1]

  const continuousSources: AudioScheduledSourceNode[] = []
  const internalNodes: AudioNode[] = []
  const continuousVoices: ContinuousSpatialVoiceHandle[] = []
  const managedLoops: ManagedAssetLoopHandle[] = []
  const activeOneShots: ActiveOneShotCleanup[] = []

  const startLoopingBuffer = (buffer: AudioBuffer, offsetSec: number, playbackRate = 1.0): AudioBufferSourceNode => {
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.playbackRate.value = playbackRate
    const safeDur = buffer.duration > 0.01 ? buffer.duration : 4.0
    const safeOffset = ((offsetSec % safeDur) + safeDur) % safeDur
    src.start(ctx.currentTime, safeOffset)
    continuousSources.push(src)
    internalNodes.push(src)
    return src
  }

  const startSineLfo = (freqHz: number, depth: number, targetParam: AudioParam): OscillatorNode => {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = freqHz
    const depthGain = ctx.createGain()
    depthGain.gain.value = depth
    osc.connect(depthGain)
    safeConnectModulator(depthGain, targetParam)
    osc.start(ctx.currentTime)
    continuousSources.push(osc)
    internalNodes.push(osc, depthGain)
    return osc
  }

  const createFilter = (type: BiquadFilterType, freqHz: number, q: number): BiquadFilterNode => {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freqHz
    f.Q.value = q
    internalNodes.push(f)
    return f
  }

  const createGain = (initialGain: number): GainNode => {
    const g = ctx.createGain()
    g.gain.value = initialGain
    internalNodes.push(g)
    return g
  }

  const attachLoop = (
    assetId: string,
    destination: AudioNode,
    fallbackGainNode: GainNode,
    playbackRate: number,
    offsetRatio: number,
    trimGain: number,
    fallbackSources?: ReadonlyArray<AudioScheduledSourceNode>,
  ): ManagedAssetLoopHandle | null => {
    if (!assetBank) return null
    const handle = assetBank.bindManagedLoop({
      assetId,
      destination,
      fallbackGainNode,
      fallbackSources,
      playbackRate,
      offsetRatio,
      trimGain,
    })
    managedLoops.push(handle)
    return handle
  }

  // ==========================================================================
  // 1. Sông Gâm River Flow Triad Voices (`Upstream -> Center -> Downstream`)
  // ==========================================================================
  // 1a. `river_flow_upstream`:
  //   - Asset-first: `river_gentle_loop` (offsetRatio 0.05, rate 1.04) + `river_riffle_loop` (offsetRatio 0.52, rate 1.02)
  //   - Fallback: `waterTextureNoise` @ 0.00s -> resonant bandpass 780-2200 Hz -> `fallbackRiverUpGain`
  const voiceRiverUp = pool.acquireContinuousVoice({
    id: 'river_flow_upstream',
    category: 'hydraulics',
    refDistance: 20,
    maxDistance: 460,
    rolloffFactor: 1.05,
    enableOcclusion: true,
  })
  continuousVoices.push(voiceRiverUp)

  const fallbackRiverUpGain = createGain(1.0)
  fallbackRiverUpGain.connect(voiceRiverUp.input)

  const srcRiverUp = startLoopingBuffer(buffers.waterTextureNoise, 0.0, 1.04)
  const upBandLow = createFilter('bandpass', 960, 1.15)
  const upBandHigh = createFilter('bandpass', 1680, 1.42)
  const upGainLow = createGain(0.56)
  const upGainHigh = createGain(0.42)
  srcRiverUp.connect(upBandLow)
  upBandLow.connect(upGainLow)
  upGainLow.connect(fallbackRiverUpGain)
  srcRiverUp.connect(upBandHigh)
  upBandHigh.connect(upGainHigh)
  upGainHigh.connect(fallbackRiverUpGain)
  const upLfo = startSineLfo(0.37, 0.07, upGainHigh.gain)

  const loopUpGentle = attachLoop(
    'river_gentle_loop',
    voiceRiverUp.input,
    fallbackRiverUpGain,
    1.04,
    0.05,
    0.62,
    [srcRiverUp, upLfo],
  )
  const loopUpRiffle = attachLoop(
    'river_riffle_loop',
    voiceRiverUp.input,
    fallbackRiverUpGain,
    1.02,
    0.52,
    0.42,
  )

  // 1b. `river_flow_center`:
  //   - Asset-first: `river_riffle_loop` (offsetRatio 0.37, rate 1.00) + `river_rapids_loop` (offsetRatio 0.19, rate 1.00)
  //   - Fallback: `pinkNoise` + `waterTextureNoise` @ 1.13s -> 210-820 Hz + 0.31 Hz eddy LFO -> `fallbackRiverCtrGain`
  const voiceRiverCtr = pool.acquireContinuousVoice({
    id: 'river_flow_center',
    category: 'hydraulics',
    refDistance: 24,
    maxDistance: 520,
    rolloffFactor: 1.0,
    enableOcclusion: true,
  })
  continuousVoices.push(voiceRiverCtr)

  const fallbackRiverCtrGain = createGain(1.0)
  fallbackRiverCtrGain.connect(voiceRiverCtr.input)

  const srcRiverCtrPink = startLoopingBuffer(buffers.pinkNoise, 1.13, 0.98)
  const srcRiverCtrWater = startLoopingBuffer(buffers.waterTextureNoise, 1.13, 1.0)
  const ctrBodyFilter = createFilter('bandpass', 310, 0.92)
  const ctrCurrentFilter = createFilter('bandpass', 580, 1.08)
  const ctrBodyGain = createGain(0.62)
  const ctrCurrentGain = createGain(0.52)
  srcRiverCtrPink.connect(ctrBodyFilter)
  ctrBodyFilter.connect(ctrBodyGain)
  ctrBodyGain.connect(fallbackRiverCtrGain)
  srcRiverCtrWater.connect(ctrCurrentFilter)
  ctrCurrentFilter.connect(ctrCurrentGain)
  ctrCurrentGain.connect(fallbackRiverCtrGain)
  const ctrLfo1 = startSineLfo(0.31, 52.0, ctrCurrentFilter.frequency)
  const ctrLfo2 = startSineLfo(0.31, 0.09, ctrCurrentGain.gain)

  const loopCtrRiffle = attachLoop(
    'river_riffle_loop',
    voiceRiverCtr.input,
    fallbackRiverCtrGain,
    1.0,
    0.37,
    0.66,
    [srcRiverCtrPink, srcRiverCtrWater, ctrLfo1, ctrLfo2],
  )
  const loopCtrRapids = attachLoop(
    'river_rapids_loop',
    voiceRiverCtr.input,
    fallbackRiverCtrGain,
    1.0,
    0.19,
    0.38,
  )

  // 1c. `river_flow_downstream`:
  //   - Asset-first: `river_riffle_loop` (offsetRatio 0.79, rate 0.96)
  //   - Fallback: `waterTextureNoise` @ 2.47s -> receding tail-wash 340-1350 Hz + 0.23 Hz LFO -> `fallbackRiverDnGain`
  const voiceRiverDn = pool.acquireContinuousVoice({
    id: 'river_flow_downstream',
    category: 'hydraulics',
    refDistance: 20,
    maxDistance: 460,
    rolloffFactor: 1.05,
    enableOcclusion: true,
  })
  continuousVoices.push(voiceRiverDn)

  const fallbackRiverDnGain = createGain(1.0)
  fallbackRiverDnGain.connect(voiceRiverDn.input)

  const srcRiverDn = startLoopingBuffer(buffers.waterTextureNoise, 2.47, 0.95)
  const dnWashLow = createFilter('bandpass', 470, 0.95)
  const dnWashHigh = createFilter('bandpass', 960, 1.18)
  const dnGainLow = createGain(0.58)
  const dnGainHigh = createGain(0.38)
  srcRiverDn.connect(dnWashLow)
  dnWashLow.connect(dnGainLow)
  dnGainLow.connect(fallbackRiverDnGain)
  srcRiverDn.connect(dnWashHigh)
  dnWashHigh.connect(dnGainHigh)
  dnGainHigh.connect(fallbackRiverDnGain)
  const dnLfo1 = startSineLfo(0.23, 46.0, dnWashHigh.frequency)
  const dnLfo2 = startSineLfo(0.23, 0.08, dnGainLow.gain)

  const loopDnRiffle = attachLoop(
    'river_riffle_loop',
    voiceRiverDn.input,
    fallbackRiverDnGain,
    0.96,
    0.79,
    0.85,
    [srcRiverDn, dnLfo1, dnLfo2],
  )

  // ==========================================================================
  // 2. CFRD Spillway Crest-Chute Sliding Voice & Plunge-Pool Sub-Bass Boil
  // ==========================================================================
  // 2a. `spillway_crest_chute`:
  //   - Asset-first: `spillway_chute_loop` (offsetRatio 0.11, rate 1.00)
  //   - Fallback: laminar weir draw 320-1450 Hz -> aerated chute 1.1-4.8 kHz + 220-620 Hz roar -> `fallbackSpillChuteGain`
  const voiceSpillChute = pool.acquireContinuousVoice({
    id: 'spillway_crest_chute',
    category: 'hydraulics',
    refDistance: 28,
    maxDistance: 640,
    rolloffFactor: 0.98,
    enableOcclusion: true,
  })
  continuousVoices.push(voiceSpillChute)

  const fallbackSpillChuteGain = createGain(1.0)
  fallbackSpillChuteGain.connect(voiceSpillChute.input)

  const srcChuteWater = startLoopingBuffer(buffers.waterTextureNoise, 0.61, 1.06)
  const srcChutePink = startLoopingBuffer(buffers.pinkNoise, 1.93, 0.97)
  const weirLaminarFilter = createFilter('bandpass', 680, 1.12)
  const weirLaminarGain = createGain(0.45)
  const chuteFoamFilter = createFilter('bandpass', 2400, 0.82)
  const chuteFoamGain = createGain(0.55)
  const chuteRoarFilter = createFilter('bandpass', 380, 0.88)
  const chuteRoarGain = createGain(0.52)

  srcChuteWater.connect(weirLaminarFilter)
  weirLaminarFilter.connect(weirLaminarGain)
  weirLaminarGain.connect(fallbackSpillChuteGain)

  srcChuteWater.connect(chuteFoamFilter)
  chuteFoamFilter.connect(chuteFoamGain)
  chuteFoamGain.connect(fallbackSpillChuteGain)

  srcChutePink.connect(chuteRoarFilter)
  chuteRoarFilter.connect(chuteRoarGain)
  chuteRoarGain.connect(fallbackSpillChuteGain)
  const chuteLfo = startSineLfo(0.34, 145.0, chuteFoamFilter.frequency)

  const loopSpillChute = attachLoop(
    'spillway_chute_loop',
    voiceSpillChute.input,
    fallbackSpillChuteGain,
    1.0,
    0.11,
    0.92,
    [srcChuteWater, srcChutePink, chuteLfo],
  )

  // 2b. `spillway_plunge_boil`:
  //   - Asset-first: `spillway_plunge_loop` (offsetRatio 0.29, rate 0.98)
  //   - Fallback: cavernous brownNoise boil 55-135 Hz + 0.42 Hz surge LFO + 2.6-6.2 kHz mist -> `fallbackPlungeBoilGain`
  const voicePlungeBoil = pool.acquireContinuousVoice({
    id: 'spillway_plunge_boil',
    category: 'hydraulics',
    refDistance: 32,
    maxDistance: 720,
    rolloffFactor: 0.92,
    enableOcclusion: true,
  })
  continuousVoices.push(voicePlungeBoil)

  const fallbackPlungeBoilGain = createGain(1.0)
  fallbackPlungeBoilGain.connect(voicePlungeBoil.input)

  const srcPlungeBrown = startLoopingBuffer(buffers.brownNoise, 0.43, 0.92)
  const srcPlungePink = startLoopingBuffer(buffers.pinkNoise, 3.19, 1.02)
  const plungeSubFilter = createFilter('lowpass', 96, 1.28)
  const plungeSubGain = createGain(0.88)
  const plungeCavernFilter = createFilter('bandpass', 195, 0.86)
  const plungeCavernGain = createGain(0.42)
  const plungeMistFilter = createFilter('bandpass', 4100, 0.72)
  const plungeMistGain = createGain(0.32)

  srcPlungeBrown.connect(plungeSubFilter)
  plungeSubFilter.connect(plungeSubGain)
  plungeSubGain.connect(fallbackPlungeBoilGain)

  srcPlungePink.connect(plungeCavernFilter)
  plungeCavernFilter.connect(plungeCavernGain)
  plungeCavernGain.connect(fallbackPlungeBoilGain)

  srcPlungePink.connect(plungeMistFilter)
  plungeMistFilter.connect(plungeMistGain)
  plungeMistGain.connect(fallbackPlungeBoilGain)

  const plungeLfo1 = startSineLfo(0.42, 18.0, plungeSubFilter.frequency)
  const plungeLfo2 = startSineLfo(0.42, 0.14, plungeSubGain.gain)
  const plungeLfo3 = startSineLfo(0.19, 0.06, plungeMistGain.gain)

  const loopPlungeBoil = attachLoop(
    'spillway_plunge_loop',
    voicePlungeBoil.input,
    fallbackPlungeBoilGain,
    0.98,
    0.29,
    0.95,
    [srcPlungeBrown, srcPlungePink, plungeLfo1, plungeLfo2, plungeLfo3],
  )

  // ==========================================================================
  // 3. Calm Reservoir Shoreline & Floating Village Cove Lapping
  // ==========================================================================
  // `reservoir_cove_lap`:
  //   - Asset-first: `cove_lapping_loop` (offsetRatio 0.17, rate 0.98)
  //   - Fallback: 0.28 Hz + 0.41 Hz dual sine LFO -> 220-680 Hz waterTextureNoise + pontoon slap -> `fallbackCoveLapGain`
  const voiceCoveLap = pool.acquireContinuousVoice({
    id: 'reservoir_cove_lap',
    category: 'hydraulics',
    refDistance: 16,
    maxDistance: 340,
    rolloffFactor: 1.12,
    enableOcclusion: true,
  })
  continuousVoices.push(voiceCoveLap)

  const fallbackCoveLapGain = createGain(1.0)
  fallbackCoveLapGain.connect(voiceCoveLap.input)

  const srcCoveWater = startLoopingBuffer(buffers.waterTextureNoise, 3.41, 0.86)
  const srcCovePontoon = startLoopingBuffer(buffers.pinkNoise, 1.79, 0.9)
  const coveLapFilter = createFilter('bandpass', 420, 0.96)
  const coveWarmCap = createFilter('lowpass', 740, 0.65)
  const coveLapGain = createGain(0.52)

  const pontoonTimberFilter = createFilter('bandpass', 245, 2.55)
  const pontoonSlapFilter = createFilter('bandpass', 515, 1.75)
  const pontoonGain = createGain(0.16)

  srcCoveWater.connect(coveLapFilter)
  coveLapFilter.connect(coveWarmCap)
  coveWarmCap.connect(coveLapGain)
  coveLapGain.connect(fallbackCoveLapGain)

  srcCovePontoon.connect(pontoonTimberFilter)
  pontoonTimberFilter.connect(pontoonGain)
  srcCovePontoon.connect(pontoonSlapFilter)
  pontoonSlapFilter.connect(pontoonGain)
  pontoonGain.connect(fallbackCoveLapGain)

  const coveLfo1 = startSineLfo(0.28, 0.13, coveLapGain.gain)
  const coveLfo2 = startSineLfo(0.41, 0.1, coveLapGain.gain)
  const coveLfo3 = startSineLfo(0.28, 72.0, coveLapFilter.frequency)
  const coveLfo4 = startSineLfo(0.41, 54.0, coveLapFilter.frequency)
  const coveLfo5 = startSineLfo(0.41, 0.06, pontoonGain.gain)

  const loopCoveLap = attachLoop(
    'cove_lapping_loop',
    voiceCoveLap.input,
    fallbackCoveLapGain,
    0.98,
    0.17,
    0.9,
    [srcCoveWater, srcCovePontoon, coveLfo1, coveLfo2, coveLfo3, coveLfo4, coveLfo5],
  )

  // ==========================================================================
  // Pre-allocated Zero-GC Scratch State & Telemetry
  // ==========================================================================
  const _riverTriad: FlowTriadProjectionResult = {
    nearestS: 0,
    perpDistanceM: Infinity,
    spreadM: 24,
    upstream: { x: 0, y: 0, z: 0, turbulence: 0.4 },
    center: { x: 0, y: 0, z: 0, tx: -0.8, ty: 0, tz: 0.6, widthM: 32, turbulence: 0.4 },
    downstream: { x: 0, y: 0, z: 0, turbulence: 0.4 },
    rightEarFlowDot: 0,
  }

  const _spillTriad: FlowTriadProjectionResult = {
    nearestS: 0,
    perpDistanceM: Infinity,
    spreadM: 20,
    upstream: { x: 0, y: 0, z: 0, turbulence: 0.2 },
    center: { x: 0, y: 0, z: 0, tx: -0.5, ty: -0.4, tz: 0.7, widthM: 50, turbulence: 0.5 },
    downstream: { x: 0, y: 0, z: 0, turbulence: 0.8 },
    rightEarFlowDot: 0,
  }

  const _oneShotOpts = {
    refDistance: 9,
    maxDistance: 78,
    rolloffFactor: 1.28,
    enableOcclusion: true,
    gainScale: 0.65,
  }

  const _assetOneShotArgs = {
    assetId: 'water_bubble_01',
    destination: fallbackRiverCtrGain as AudioNode,
    startTime: 0,
    gain: 0.75,
    playbackRate: 1.0,
    maxDurationSec: 1.6,
  }

  const telemetry: HydraulicsAudioTelemetry = {
    dominantZone: 'song_gam_river',
    cascadeRoarProximity: 0,
    riverFlowAlignmentDot: 0,
  }

  const rng = mulberry32(9472613)
  let initialized = false
  let disposed = false

  let prevListenerX = 0
  let prevListenerY = 0
  let prevListenerZ = 0

  let dampRiverUpX = 0
  let dampRiverUpY = world.TAILRACE_WATER_Y
  let dampRiverUpZ = 0

  let dampRiverCtrX = 0
  let dampRiverCtrY = world.TAILRACE_WATER_Y
  let dampRiverCtrZ = 0

  let dampRiverDnX = 0
  let dampRiverDnY = world.TAILRACE_WATER_Y
  let dampRiverDnZ = 0

  let dampSpillX = world.spillwayProfile.weirCenter[0]
  let dampSpillY = world.SPILLWAY_WEIR_Y
  let dampSpillZ = world.spillwayProfile.weirCenter[1]

  let dampCoveX = world.landmarks.hao_nam_pier.x
  let dampCoveY = world.RESERVOIR_WATER_Y
  let dampCoveZ = world.landmarks.hao_nam_pier.z

  let smoothedCascadeProximity = 0
  let gurgleCooldownSec = 0.85

  const pruneFinishedOneShots = (nowAudioTime: number): void => {
    let writeIdx = 0
    for (let i = 0; i < activeOneShots.length; i++) {
      const item = activeOneShots[i]
      if (item.endTime <= nowAudioTime) {
        for (let k = 0; k < item.nodes.length; k++) {
          try {
            item.nodes[k].disconnect()
          } catch {
            // Ignore already disconnected node
          }
        }
      } else {
        activeOneShots[writeIdx++] = item
      }
    }
    activeOneShots.length = writeIdx
  }

  /**
   * Triggers a downstream-drifting spatial water bubble (`water_bubble_01`) or floating-cove
   * wooden pontoon bump (`wooden_pontoon_bump_01`) via `deps.assetBank?.playOneShot(...)`,
   * falling back to procedural Minnaert bubble / hollow-cavity synthesis only when `playOneShot`
   * returns `null`.
   */
  const triggerSpatialWaterGurgleOneShot = (
    spawnX: number,
    spawnY: number,
    spawnZ: number,
    flowX: number,
    flowZ: number,
    turbulence: number,
    isCoveLap: boolean,
    pontoonFactor: number,
  ): void => {
    if (activeOneShots.length >= 2) return

    const usePontoonBump = isCoveLap && pontoonFactor > 0.35 && rng() < 0.56
    const assetId = usePontoonBump ? 'wooden_pontoon_bump_01' : 'water_bubble_01'
    const assetRate = usePontoonBump
      ? 0.93 + rng() * 0.14
      : 0.92 + turbulence * 0.12 + rng() * 0.16

    const preloadedBuf = assetBank ? assetBank.getBuffer(assetId) : null
    const dropletCount = isCoveLap ? (rng() > 0.62 ? 2 : 1) : rng() > 0.45 ? 3 : 2
    const fallbackDurSec = 0.12 + dropletCount * 0.085
    const slotDurSec = preloadedBuf
      ? clamp(preloadedBuf.duration / assetRate, 0.2, 1.6)
      : fallbackDurSec

    _oneShotOpts.gainScale = isCoveLap ? 0.38 : 0.42 + 0.34 * turbulence

    const slot = pool.acquireOneShotSlot(
      'hydraulics',
      spawnX,
      spawnY,
      spawnZ,
      slotDurSec,
      _oneShotOpts,
    )
    if (!slot) return

    const t0 = slot.startTime
    const driftSpeedMps = usePontoonBump ? 0.12 : isCoveLap ? 0.45 : 1.35 + 2.4 * turbulence
    const endX = spawnX + flowX * driftSpeedMps * slotDurSec
    const endZ = spawnZ + flowZ * driftSpeedMps * slotDurSec

    if (slot.panner.positionX && typeof slot.panner.positionX.linearRampToValueAtTime === 'function') {
      slot.panner.positionX.setValueAtTime(spawnX, t0)
      slot.panner.positionY.setValueAtTime(spawnY, t0)
      slot.panner.positionZ.setValueAtTime(spawnZ, t0)
      slot.panner.positionX.linearRampToValueAtTime(endX, t0 + slotDurSec)
      slot.panner.positionZ.linearRampToValueAtTime(endZ, t0 + slotDurSec)
    }

    // 1. Asset-First Playback (`water_bubble_01` or `wooden_pontoon_bump_01`)
    if (assetBank) {
      _assetOneShotArgs.assetId = assetId
      _assetOneShotArgs.destination = slot.input
      _assetOneShotArgs.startTime = t0
      _assetOneShotArgs.gain = usePontoonBump
        ? (0.58 + 0.28 * pontoonFactor) * (0.9 + rng() * 0.2)
        : (0.62 + 0.26 * turbulence) * (0.88 + rng() * 0.24)
      _assetOneShotArgs.playbackRate = assetRate
      _assetOneShotArgs.maxDurationSec = 1.6

      const playedDur = assetBank.playOneShot(_assetOneShotArgs)
      if (playedDur !== null) {
        return
      }
    }

    // 2. Procedural Fallback (offline / pre-decode Minnaert bubble & droplet splash)
    const sources: AudioScheduledSourceNode[] = []
    const nodes: AudioNode[] = []

    const cavityFilter = ctx.createBiquadFilter()
    cavityFilter.type = 'bandpass'
    cavityFilter.frequency.setValueAtTime(
      usePontoonBump ? 265 : isCoveLap ? 460 : 680 + turbulence * 280,
      t0,
    )
    cavityFilter.Q.setValueAtTime(usePontoonBump ? 3.4 : 2.9, t0)
    cavityFilter.connect(slot.input)
    nodes.push(cavityFilter)

    for (let b = 0; b < dropletCount; b++) {
      const bt = t0 + b * (0.058 + rng() * 0.026)
      const bDur = 0.055 + rng() * 0.032
      const fStart = (usePontoonBump ? 195 : isCoveLap ? 310 : 410 + turbulence * 210) * (0.88 + rng() * 0.34)
      const fPeak = usePontoonBump ? fStart * 0.86 : fStart * (1.48 + rng() * 0.34)

      const modOsc = ctx.createOscillator()
      modOsc.type = 'sine'
      modOsc.frequency.setValueAtTime(fStart * 2.14, bt)

      const modGain = ctx.createGain()
      modGain.gain.setValueAtTime(Math.max(0.001, fStart * 0.14), bt)
      if (typeof modGain.gain.exponentialRampToValueAtTime === 'function') {
        modGain.gain.exponentialRampToValueAtTime(0.01, bt + bDur)
      }

      const carrier = ctx.createOscillator()
      carrier.type = 'sine'
      carrier.frequency.setValueAtTime(fStart, bt)
      if (typeof carrier.frequency.exponentialRampToValueAtTime === 'function') {
        carrier.frequency.exponentialRampToValueAtTime(Math.max(40, fPeak), bt + bDur * 0.92)
      }

      const env = ctx.createGain()
      const peakAmp = (isCoveLap ? 0.065 : 0.085) * (1.0 - b * 0.16)
      env.gain.setValueAtTime(0.0001, bt)
      if (typeof env.gain.linearRampToValueAtTime === 'function') {
        env.gain.linearRampToValueAtTime(peakAmp, bt + 0.006)
      } else {
        env.gain.setValueAtTime(peakAmp, bt + 0.006)
      }
      if (typeof env.gain.exponentialRampToValueAtTime === 'function') {
        env.gain.exponentialRampToValueAtTime(0.0001, bt + bDur)
      }

      modOsc.connect(modGain)
      safeConnectModulator(modGain, carrier.frequency)
      carrier.connect(env)
      env.connect(cavityFilter)

      modOsc.start(bt)
      carrier.start(bt)
      modOsc.stop(bt + bDur + 0.012)
      carrier.stop(bt + bDur + 0.012)

      sources.push(modOsc, carrier)
      nodes.push(modOsc, modGain, carrier, env)
    }

    const splashSrc = ctx.createBufferSource()
    splashSrc.buffer = buffers.waterTextureNoise
    splashSrc.playbackRate.value = 1.08 + rng() * 0.18
    const splashFilter = ctx.createBiquadFilter()
    splashFilter.type = 'bandpass'
    splashFilter.frequency.setValueAtTime(
      usePontoonBump ? 520 : isCoveLap ? 1180 : 1450 + turbulence * 850,
      t0,
    )
    splashFilter.Q.setValueAtTime(1.65, t0)
    const splashEnv = ctx.createGain()
    const splashPeak = isCoveLap ? 0.05 : 0.075 + 0.05 * turbulence
    splashEnv.gain.setValueAtTime(0.0001, t0)
    if (typeof splashEnv.gain.linearRampToValueAtTime === 'function') {
      splashEnv.gain.linearRampToValueAtTime(splashPeak, t0 + 0.007)
    }
    if (typeof splashEnv.gain.exponentialRampToValueAtTime === 'function') {
      splashEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + fallbackDurSec)
    }

    splashSrc.connect(splashFilter)
    splashFilter.connect(splashEnv)
    splashEnv.connect(slot.input)

    const safeDur = buffers.waterTextureNoise.duration > 0.2 ? buffers.waterTextureNoise.duration - 0.15 : 0
    const randOff = safeDur > 0 ? rng() * safeDur : 0
    splashSrc.start(t0, randOff, fallbackDurSec + 0.02)
    sources.push(splashSrc)
    nodes.push(splashSrc, splashFilter, splashEnv)

    activeOneShots.push({
      endTime: t0 + fallbackDurSec + 0.06,
      sources,
      nodes,
    })
  }

  const update = (frame: AudioFrameContext): void => {
    if (disposed) return

    const dt = Number.isFinite(frame.dt) ? clamp(frame.dt, 0, 0.25) : 0.016
    const audioTime = Number.isFinite(frame.audioTime) ? Math.max(0, frame.audioTime) : ctx.currentTime
    const lx = frame.listener.x
    const ly = frame.listener.y
    const lz = frame.listener.z

    pruneFinishedOneShots(audioTime)

    const listenerJumpDist = initialized
      ? Math.hypot(lx - prevListenerX, ly - prevListenerY, lz - prevListenerZ)
      : Infinity
    const snapPositions = !initialized || listenerJumpDist > 85.0
    prevListenerX = lx
    prevListenerY = ly
    prevListenerZ = lz
    initialized = true

    const rain = clamp(frame.rainIntensity, 0, 1)
    const wind = clamp(frame.windStrength, 0, 1.5)
    const spillFlow = clamp(frame.spillwayFlowRate, 0, 1.25)

    // ========================================================================
    // 1. Project & Update Continuous Sông Gâm River Flow Triad
    // ========================================================================
    projectFlowSplineTriad(riverStations, frame.listener, _riverTriad)

    if (snapPositions) {
      dampRiverUpX = _riverTriad.upstream.x
      dampRiverUpY = _riverTriad.upstream.y
      dampRiverUpZ = _riverTriad.upstream.z

      dampRiverCtrX = _riverTriad.center.x
      dampRiverCtrY = _riverTriad.center.y
      dampRiverCtrZ = _riverTriad.center.z

      dampRiverDnX = _riverTriad.downstream.x
      dampRiverDnY = _riverTriad.downstream.y
      dampRiverDnZ = _riverTriad.downstream.z
    } else {
      const triadStiffness = 9.5
      dampRiverUpX = expDamp(dampRiverUpX, _riverTriad.upstream.x, triadStiffness, dt)
      dampRiverUpY = expDamp(dampRiverUpY, _riverTriad.upstream.y, triadStiffness, dt)
      dampRiverUpZ = expDamp(dampRiverUpZ, _riverTriad.upstream.z, triadStiffness, dt)

      dampRiverCtrX = expDamp(dampRiverCtrX, _riverTriad.center.x, triadStiffness, dt)
      dampRiverCtrY = expDamp(dampRiverCtrY, _riverTriad.center.y, triadStiffness, dt)
      dampRiverCtrZ = expDamp(dampRiverCtrZ, _riverTriad.center.z, triadStiffness, dt)

      dampRiverDnX = expDamp(dampRiverDnX, _riverTriad.downstream.x, triadStiffness, dt)
      dampRiverDnY = expDamp(dampRiverDnY, _riverTriad.downstream.y, triadStiffness, dt)
      dampRiverDnZ = expDamp(dampRiverDnZ, _riverTriad.downstream.z, triadStiffness, dt)
    }

    const chordX = dampRiverDnX - dampRiverUpX
    const chordY = dampRiverDnY - dampRiverUpY
    const chordZ = dampRiverDnZ - dampRiverUpZ
    const chordLen = Math.hypot(chordX, chordY, chordZ)
    const flowAlignmentDot =
      chordLen > 1e-4
        ? clamp(
            (chordX / chordLen) * frame.listener.rightX +
              (chordY / chordLen) * frame.listener.rightY +
              (chordZ / chordLen) * frame.listener.rightZ,
            -1,
            1,
          )
        : clamp(_riverTriad.rightEarFlowDot, -1, 1)

    const riverDist = _riverTriad.perpDistanceM
    const riverEnv = smoothFalloff(riverDist, 42.0, 390.0)
    const stormSwell = 1.0 + 0.34 * rain
    const widthFactor = clamp(_riverTriad.center.widthM / 36.0, 0.78, 1.24)

    const upTurb = clamp(_riverTriad.upstream.turbulence + 0.16 * rain, 0, 1)
    const ctrTurb = clamp(_riverTriad.center.turbulence + 0.16 * rain, 0, 1)
    const dnTurb = clamp(_riverTriad.downstream.turbulence + 0.16 * rain, 0, 1)

    // Modulate asset-loop trims across the 3-Point Sliding Tangent Triad by local turbulence/rapids
    if (loopUpGentle) {
      loopUpGentle.setTrimGain(lerp(0.84, 0.34, upTurb), audioTime, 0.05)
    }
    if (loopUpRiffle) {
      loopUpRiffle.setTrimGain(lerp(0.22, 0.78, upTurb), audioTime, 0.05)
    }
    if (loopCtrRiffle) {
      loopCtrRiffle.setTrimGain(lerp(0.88, 0.42, ctrTurb), audioTime, 0.05)
    }
    if (loopCtrRapids) {
      loopCtrRapids.setTrimGain(lerp(0.14, 0.86, smoothstep(0.3, 0.82, ctrTurb)), audioTime, 0.05)
    }
    if (loopDnRiffle) {
      loopDnRiffle.setTrimGain(lerp(0.72, 0.96, dnTurb), audioTime, 0.05)
      loopDnRiffle.setPlaybackRate(lerp(0.94, 0.98, dnTurb), audioTime, 0.06)
    }

    // Keep fallback procedural filters responsive whenever `.ogg` buffers have not yet loaded
    if (!loopUpGentle?.isAssetActive() && !loopUpRiffle?.isAssetActive()) {
      setParamSmooth(upBandLow.frequency, lerp(780, 1260, upTurb), audioTime, 0.045)
      setParamSmooth(upBandHigh.frequency, lerp(1320, 2200, upTurb), audioTime, 0.045)
      setParamSmooth(upGainHigh.gain, lerp(0.24, 0.54, upTurb), audioTime, 0.045)
    }
    if (!loopCtrRiffle?.isAssetActive() && !loopCtrRapids?.isAssetActive()) {
      setParamSmooth(ctrBodyFilter.frequency, lerp(210, 415, ctrTurb), audioTime, 0.045)
      setParamSmooth(ctrCurrentFilter.frequency, lerp(430, 820, ctrTurb), audioTime, 0.045)
      setParamSmooth(ctrBodyGain.gain, lerp(0.48, 0.72, ctrTurb) * widthFactor, audioTime, 0.045)
    }
    if (!loopDnRiffle?.isAssetActive()) {
      setParamSmooth(dnWashLow.frequency, lerp(340, 680, dnTurb), audioTime, 0.045)
      setParamSmooth(dnWashHigh.frequency, lerp(710, 1350, dnTurb), audioTime, 0.045)
      setParamSmooth(dnGainHigh.gain, lerp(0.22, 0.48, dnTurb), audioTime, 0.045)
    }

    const riverUpGain = riverEnv * lerp(0.2, 0.48, upTurb) * stormSwell
    const riverCtrGain = riverEnv * lerp(0.28, 0.64, ctrTurb) * widthFactor * stormSwell
    const riverDnGain = riverEnv * lerp(0.2, 0.46, dnTurb) * stormSwell

    voiceRiverUp.updatePoseAndGain(dampRiverUpX, dampRiverUpY, dampRiverUpZ, riverUpGain, audioTime)
    voiceRiverCtr.updatePoseAndGain(dampRiverCtrX, dampRiverCtrY, dampRiverCtrZ, riverCtrGain, audioTime)
    voiceRiverDn.updatePoseAndGain(dampRiverDnX, dampRiverDnY, dampRiverDnZ, riverDnGain, audioTime)

    // ========================================================================
    // 2. CFRD Spillway Cascade Sliding Voice & Plunge-Pool Sub-Bass Boil
    // ========================================================================
    projectFlowSplineTriad(spillwayStations, frame.listener, _spillTriad)

    if (snapPositions) {
      dampSpillX = _spillTriad.center.x
      dampSpillY = _spillTriad.center.y
      dampSpillZ = _spillTriad.center.z
    } else {
      dampSpillX = expDamp(dampSpillX, _spillTriad.center.x, 10.5, dt)
      dampSpillY = expDamp(dampSpillY, _spillTriad.center.y, 10.5, dt)
      dampSpillZ = expDamp(dampSpillZ, _spillTriad.center.z, 10.5, dt)
    }

    const uSpill = clamp(_spillTriad.nearestS / totalSpillwayLen, 0, 1)
    const totalHeadM = Math.max(1.0, world.RESERVOIR_WATER_Y - world.TAILRACE_WATER_Y)
    const headDropFrac = clamp((world.RESERVOIR_WATER_Y - _spillTriad.center.y) / totalHeadM, 0, 1)
    const chuteAeration = clamp(Math.max(_spillTriad.center.turbulence, headDropFrac), 0, 1)

    const flowEnergy =
      spillFlow <= 0.002 ? 0.0 : clamp(Math.pow(spillFlow, 0.72) + 0.14 * rain, 0, 1.25)

    if (loopSpillChute) {
      loopSpillChute.setPlaybackRate(lerp(0.92, 1.07, chuteAeration), audioTime, 0.05)
      loopSpillChute.setTrimGain(lerp(0.8, 1.04, headDropFrac), audioTime, 0.05)
    }

    if (!loopSpillChute?.isAssetActive()) {
      const weirWeight = 1.0 - smoothstep(0.14, 0.56, uSpill)
      const chuteRushWeight = smoothstep(0.08, 0.48, uSpill)
      setParamSmooth(weirLaminarFilter.frequency, lerp(320, 1450, clamp(uSpill * 2.2, 0, 1)), audioTime, 0.04)
      setParamSmooth(weirLaminarGain.gain, 0.58 * weirWeight, audioTime, 0.04)
      setParamSmooth(chuteFoamFilter.frequency, lerp(1100, 4800, chuteAeration), audioTime, 0.04)
      setParamSmooth(chuteFoamGain.gain, lerp(0.18, 0.76, chuteAeration) * chuteRushWeight, audioTime, 0.04)
      setParamSmooth(chuteRoarFilter.frequency, lerp(220, 620, chuteAeration), audioTime, 0.04)
      setParamSmooth(chuteRoarGain.gain, lerp(0.24, 0.68, headDropFrac) * (0.35 + 0.65 * chuteRushWeight), audioTime, 0.04)
    }

    const dChute = _spillTriad.perpDistanceM
    const chuteEnv = smoothFalloff(dChute, 26.0, 440.0)
    const chuteBaseGain = chuteEnv * flowEnergy * lerp(0.62, 1.18, headDropFrac)
    const chuteCutoffCap = loopSpillChute?.isAssetActive() ? lerp(3800, 17500, chuteAeration) : undefined
    voiceSpillChute.updatePoseAndGain(
      dampSpillX,
      dampSpillY,
      dampSpillZ,
      chuteBaseGain,
      audioTime,
      chuteCutoffCap,
    )

    const dPlunge = Math.hypot(lx - plungeAnchorX, ly - plungeAnchorY, lz - plungeAnchorZ)
    const plungeEnv = smoothFalloff(dPlunge, 34.0, 480.0)
    const boilIntensity = clamp(flowEnergy * 0.92, 0, 1.15)

    if (loopPlungeBoil) {
      loopPlungeBoil.setPlaybackRate(lerp(0.94, 1.03, clamp(boilIntensity, 0, 1)), audioTime, 0.06)
      loopPlungeBoil.setTrimGain(lerp(0.84, 1.06, clamp(boilIntensity, 0, 1)), audioTime, 0.06)
    }
    if (!loopPlungeBoil?.isAssetActive()) {
      setParamSmooth(plungeSubFilter.frequency, lerp(55, 135, clamp(boilIntensity, 0, 1)), audioTime, 0.05)
      setParamSmooth(plungeMistFilter.frequency, lerp(2600, 6200, clamp(0.35 + 0.55 * boilIntensity, 0, 1)), audioTime, 0.05)
      setParamSmooth(plungeMistGain.gain, lerp(0.16, 0.42, clamp(boilIntensity, 0, 1)), audioTime, 0.05)
    }

    const plungeBaseGain = plungeEnv * flowEnergy * 1.28
    voicePlungeBoil.updatePoseAndGain(
      plungeAnchorX,
      plungeAnchorY,
      plungeAnchorZ,
      plungeBaseGain,
      audioTime,
    )

    const chuteRoarProx = smoothFalloff(dChute, 20.0, 245.0) * lerp(0.58, 0.96, headDropFrac)
    const plungeRoarProx = smoothFalloff(dPlunge, 30.0, 285.0)
    const targetCascadeProx = clamp(Math.max(chuteRoarProx, plungeRoarProx) * clamp(flowEnergy, 0, 1), 0, 1)

    smoothedCascadeProximity = snapPositions
      ? targetCascadeProx
      : expDamp(smoothedCascadeProximity, targetCascadeProx, 7.5, dt)

    // ========================================================================
    // 3. Calm Reservoir Shoreline & Floating Village Cove Lapping
    // ========================================================================
    const resWaterY = world.RESERVOIR_WATER_Y
    let bestAnchorIdx = 0
    let bestAnchorD2 = Infinity
    for (let i = 0; i < reservoirAnchors.length; i++) {
      const a = reservoirAnchors[i]
      const dx = lx - a.x
      const dy = ly - resWaterY
      const dz = lz - a.z
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 < bestAnchorD2) {
        bestAnchorD2 = d2
        bestAnchorIdx = i
      }
    }

    const nearestAnchor = reservoirAnchors[bestAnchorIdx]
    const coveDist = Math.sqrt(bestAnchorD2)

    if (snapPositions) {
      dampCoveX = nearestAnchor.x
      dampCoveY = resWaterY
      dampCoveZ = nearestAnchor.z
    } else {
      dampCoveX = expDamp(dampCoveX, nearestAnchor.x, 8.0, dt)
      dampCoveY = resWaterY
      dampCoveZ = expDamp(dampCoveZ, nearestAnchor.z, 8.0, dt)
    }

    const windEnergy = clamp(0.42 + 0.72 * wind + 0.22 * rain, 0.36, 1.35)
    const pontoonFactor = nearestAnchor.pontoonWeight * smoothFalloff(coveDist, 18.0, 95.0)

    if (loopCoveLap) {
      loopCoveLap.setPlaybackRate(lerp(0.94, 1.05, clamp(wind * 0.85, 0, 1)), audioTime, 0.06)
      loopCoveLap.setTrimGain(lerp(0.8, 1.05, clamp(wind * 0.85, 0, 1)), audioTime, 0.06)
    }
    if (!loopCoveLap?.isAssetActive()) {
      setParamSmooth(coveLapFilter.frequency, clamp(lerp(280, 560, clamp(wind * 0.85, 0, 1)), 220, 680), audioTime, 0.05)
      setParamSmooth(pontoonGain.gain, 0.03 + 0.24 * pontoonFactor * windEnergy, audioTime, 0.05)
    }

    const overReservoirBoost = world.isReservoirWater(lx, lz) ? 1.15 : 1.0
    const coveEnv = smoothFalloff(coveDist, 24.0, 265.0)
    const coveBaseGain = clamp(coveEnv * 0.26 * windEnergy * overReservoirBoost, 0, 0.42)
    const coveCutoffCap = loopCoveLap?.isAssetActive() ? 9200 : 1650
    voiceCoveLap.updatePoseAndGain(dampCoveX, dampCoveY, dampCoveZ, coveBaseGain, audioTime, coveCutoffCap)

    // ========================================================================
    // 4. Occasional Spatial River Bubble & Cove Pontoon One-Shots (<= 65m)
    // ========================================================================
    const nearRiverForGurgle = riverDist <= 65.0
    const nearCoveForGurgle = coveDist <= 65.0
    if ((nearRiverForGurgle || nearCoveForGurgle) && dt > 0) {
      gurgleCooldownSec -= dt
      if (gurgleCooldownSec <= 0) {
        if (nearRiverForGurgle && (!nearCoveForGurgle || riverDist <= coveDist)) {
          const localTurb = _riverTriad.center.turbulence
          const jitterAlong = (rng() * 2.0 - 1.0) * 14.0
          const jitterCross = (rng() * 2.0 - 1.0) * Math.min(8.0, _riverTriad.center.widthM * 0.28)
          const tx = _riverTriad.center.tx
          const tz = _riverTriad.center.tz
          const spawnX = _riverTriad.center.x + tx * jitterAlong - tz * jitterCross
          const spawnZ = _riverTriad.center.z + tz * jitterAlong + tx * jitterCross
          const fv = world.getRiverFlowVector(spawnX, spawnZ)
          const fvLen = Math.hypot(fv[0], fv[1]) || 1
          triggerSpatialWaterGurgleOneShot(
            spawnX,
            world.TAILRACE_WATER_Y + 0.08,
            spawnZ,
            fv[0] / fvLen,
            fv[1] / fvLen,
            localTurb,
            false,
            0.0,
          )
          gurgleCooldownSec = lerp(2.15, 0.72, localTurb) * (0.78 + rng() * 0.55)
        } else {
          const jitterX = (rng() * 2.0 - 1.0) * 7.5
          const jitterZ = (rng() * 2.0 - 1.0) * 7.5
          const spawnX = nearestAnchor.x + jitterX
          const spawnZ = nearestAnchor.z + jitterZ
          const fv = world.getRiverFlowVector(spawnX, spawnZ)
          const fvLen = Math.hypot(fv[0], fv[1]) || 1
          triggerSpatialWaterGurgleOneShot(
            spawnX,
            resWaterY + 0.05,
            spawnZ,
            fv[0] / fvLen,
            fv[1] / fvLen,
            0.18,
            true,
            pontoonFactor,
          )
          gurgleCooldownSec = (2.1 + rng() * 1.85) / Math.max(0.65, windEnergy)
        }
      }
    }

    // ========================================================================
    // 5. Resolve Dominant Hydraulic Zone & Telemetry
    // ========================================================================
    const waterKind = world.getWaterKind(lx, lz)
    let dominantZone: HydraulicsAudioTelemetry['dominantZone']

    if (flowEnergy > 0.05 && dChute < 58.0 && uSpill <= 0.24 && ly >= world.SPILLWAY_WEIR_Y - 8.0) {
      dominantZone = 'spillway_weir'
    } else if (
      flowEnergy > 0.05 &&
      dChute < 58.0 &&
      uSpill > 0.24 &&
      uSpill < 0.82 &&
      ly > world.TAILRACE_WATER_Y + 9.5
    ) {
      dominantZone = 'spillway_chute'
    } else if (
      flowEnergy > 0.05 &&
      ((waterKind === 'plunge_pool' && ly <= world.TAILRACE_WATER_Y + 12.0) ||
        (dPlunge < 68.0 && (ly <= world.TAILRACE_WATER_Y + 12.0 || uSpill >= 0.82)))
    ) {
      dominantZone = 'plunge_pool'
    } else if (flowEnergy > 0.05 && dChute < 58.0) {
      dominantZone = uSpill <= 0.25 ? 'spillway_weir' : uSpill < 0.84 ? 'spillway_chute' : 'plunge_pool'
    } else if (waterKind === 'reservoir') {
      dominantZone = 'reservoir_cove'
    } else if (waterKind === 'tailrace') {
      dominantZone = 'tailrace_rapids'
    } else if (waterKind === 'gam_river') {
      dominantZone = _riverTriad.center.turbulence >= 0.52 ? 'tailrace_rapids' : 'song_gam_river'
    } else {
      if (flowEnergy > 0.05 && dChute < 82.0 && dChute < coveDist && dChute < riverDist) {
        dominantZone = uSpill <= 0.25 ? 'spillway_weir' : 'spillway_chute'
      } else if (flowEnergy > 0.05 && dPlunge < 88.0 && dPlunge < riverDist) {
        dominantZone = 'plunge_pool'
      } else if (coveDist < riverDist * 0.92) {
        dominantZone = 'reservoir_cove'
      } else {
        dominantZone = _riverTriad.center.turbulence >= 0.52 ? 'tailrace_rapids' : 'song_gam_river'
      }
    }

    telemetry.dominantZone = dominantZone
    telemetry.cascadeRoarProximity = smoothedCascadeProximity
    telemetry.riverFlowAlignmentDot = flowAlignmentDot
  }

  const getTelemetry = (): HydraulicsAudioTelemetry => telemetry

  const dispose = (): void => {
    if (disposed) return
    disposed = true

    const now = ctx.currentTime
    for (let i = 0; i < managedLoops.length; i++) {
      managedLoops[i].dispose()
    }
    managedLoops.length = 0

    for (let i = 0; i < continuousSources.length; i++) {
      try {
        continuousSources[i].stop()
      } catch {
        // Ignore if already stopped
      }
    }
    for (let i = 0; i < internalNodes.length; i++) {
      try {
        internalNodes[i].disconnect()
      } catch {
        // Ignore if already disconnected
      }
    }
    for (let i = 0; i < activeOneShots.length; i++) {
      const os = activeOneShots[i]
      for (let s = 0; s < os.sources.length; s++) {
        try {
          os.sources[s].stop()
        } catch {
          // Ignore if already stopped
        }
      }
      for (let n = 0; n < os.nodes.length; n++) {
        try {
          os.nodes[n].disconnect()
        } catch {
          // Ignore if already disconnected
        }
      }
    }
    activeOneShots.length = 0

    for (let i = 0; i < continuousVoices.length; i++) {
      continuousVoices[i].release(now)
    }
  }

  return {
    name: 'hydraulics_and_river',
    update,
    getTelemetry,
    dispose,
  }
}
