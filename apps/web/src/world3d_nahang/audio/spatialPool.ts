/**
 * Na Hang Spatial Audio Physics & Bounded HRTF Voice Pool (`spatialPool.ts`)
 *
 * Provides:
 *  1. Pure zero-GC acoustic math (3-Point Sliding Tangent Triad along river/spillway splines,
 *     air-absorption LPF curve, 5-tap terrain ridge occlusion ray-march, radial Doppler,
 *     and footstep surface classification) — 100% deterministic & unit-testable in Node/Vitest.
 *  2. Shared seamless procedural noise & impulse-response `AudioBuffer` bakers.
 *  3. Bounded `SpatialVoicePool` (`<= 28` active Web Audio panners, smooth click-free `setTargetAtTime`
 *     parameter ramping, distance culling, and emitter diagnostics).
 */
import type { NaHangWorldModel } from '../core/worldTypes'
import type {
  ContinuousSpatialVoiceHandle,
  FootstepSurfaceKind,
  ListenerPose3D,
  OneShotSpatialSlot,
  SharedAudioBuffers,
  SpatialEmitterDebugPoint,
  SpatialSoundCategory,
  SpatialVoicePoolApi,
  SpatialVoiceSpec,
} from './audioContracts'

export const SPEED_OF_SOUND_MPS = 343.0
export const MAX_POOLED_ONE_SHOT_SLOTS = 16
const MAX_ACTIVE_HRTF_CONTINUOUS = 8
const HRTF_DISTANCE_THRESHOLD_M = 60.0

interface TrackedAudioParamState {
  lastVal: number
  eventCount: number
}

const _prunedParamStates = new WeakMap<AudioParam, TrackedAudioParamState>()

/**
 * Schedules a smooth `setTargetAtTime` update with dirty-threshold skipping and periodic
 * `cancelScheduledValues` pruning so Chromium's `AudioParamTimeline` stays strictly O(1).
 */
export function setAudioParamTargetPruned(
  param: AudioParam | null | undefined,
  target: number,
  audioTime: number,
  tauSec: number,
  epsilon = 0.0025,
): void {
  if (!param) return
  if (typeof param.setTargetAtTime !== 'function') {
    param.value = target
    return
  }
  let st = _prunedParamStates.get(param)
  if (st) {
    if (Math.abs(target - st.lastVal) <= epsilon) {
      return
    }
    if (++st.eventCount >= 48) {
      st.eventCount = 0
      param.cancelScheduledValues?.(audioTime)
    }
    st.lastVal = target
  } else {
    st = { lastVal: target, eventCount: 1 }
    _prunedParamStates.set(param, st)
  }
  param.setTargetAtTime(target, audioTime, Math.max(0.004, tauSec))
}

export interface FlowSplineStation3D {
  x: number
  y: number
  z: number
  /** Cumulative arc length in meters from start of spline */
  s: number
  /** Unit flow direction tangent along the current */
  tx: number
  ty: number
  tz: number
  /** Relative channel width in meters */
  widthM: number
  /** Normalized whitewater turbulence / aeration in [0, 1] */
  turbulence: number
}

export interface FlowTriadProjectionResult {
  /** Nearest arc-length station `s*` along the spline */
  nearestS: number
  /** Perpendicular 3D distance from listener to `center` */
  perpDistanceM: number
  /** Adaptive longitudinal spread `Delta s` separating upstream, center, and downstream emitters */
  spreadM: number
  upstream: { x: number; y: number; z: number; turbulence: number }
  center: { x: number; y: number; z: number; tx: number; ty: number; tz: number; widthM: number; turbulence: number }
  downstream: { x: number; y: number; z: number; turbulence: number }
  /**
   * Signed alignment of `(downstream - upstream)` with the listener's `+right` ear axis in `[-1, 1]`:
   *  - `+1`: river flows cleanly from Left ear (upstream) -> Right ear (downstream)
   *  - `-1`: river flows cleanly from Right ear (upstream) -> Left ear (downstream)
   */
  rightEarFlowDot: number
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * Builds an arc-length parameterized 3D flow spline from ordered `[x, y, z, widthM, turbulence]` waypoints.
 */
export function buildFlowSplineStations(
  waypoints: ReadonlyArray<{ x: number; y: number; z: number; widthM?: number; turbulence?: number }>,
): FlowSplineStation3D[] {
  const n = waypoints.length
  if (n === 0) return []
  const stations: FlowSplineStation3D[] = []
  let cumS = 0
  for (let i = 0; i < n; i++) {
    const cur = waypoints[i]
    if (i > 0) {
      const prev = waypoints[i - 1]
      cumS += Math.hypot(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z)
    }
    const pA = waypoints[Math.max(0, i - 1)]
    const pB = waypoints[Math.min(n - 1, i + 1)]
    const dx = pB.x - pA.x
    const dy = pB.y - pA.y
    const dz = pB.z - pA.z
    const len = Math.hypot(dx, dy, dz) || 1
    stations.push({
      x: cur.x,
      y: cur.y,
      z: cur.z,
      s: cumS,
      tx: dx / len,
      ty: dy / len,
      tz: dz / len,
      widthM: cur.widthM ?? 24,
      turbulence: clamp(cur.turbulence ?? 0.25, 0, 1),
    })
  }
  return stations
}

/**
 * Samples a `FlowSplineStation3D[]` at arc-length `targetS` into `out` (zero-GC when `out` is reused).
 */
export function sampleFlowSplineAtArcLength(
  stations: ReadonlyArray<FlowSplineStation3D>,
  targetS: number,
  out: FlowSplineStation3D,
): FlowSplineStation3D {
  const n = stations.length
  if (n === 0) {
    out.x = 0
    out.y = 0
    out.z = 0
    out.s = 0
    out.tx = 1
    out.ty = 0
    out.tz = 0
    out.widthM = 20
    out.turbulence = 0
    return out
  }
  if (n === 1 || targetS <= stations[0].s) {
    Object.assign(out, stations[0])
    return out
  }
  const last = stations[n - 1]
  if (targetS >= last.s) {
    Object.assign(out, last)
    return out
  }
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (stations[mid].s <= targetS) lo = mid
    else hi = mid
  }
  const a = stations[lo]
  const b = stations[hi]
  const span = Math.max(1e-5, b.s - a.s)
  const t = clamp((targetS - a.s) / span, 0, 1)
  const tx = a.tx + (b.tx - a.tx) * t
  const ty = a.ty + (b.ty - a.ty) * t
  const tz = a.tz + (b.tz - a.tz) * t
  const tLen = Math.hypot(tx, ty, tz) || 1
  out.x = a.x + (b.x - a.x) * t
  out.y = a.y + (b.y - a.y) * t
  out.z = a.z + (b.z - a.z) * t
  out.s = targetS
  out.tx = tx / tLen
  out.ty = ty / tLen
  out.tz = tz / tLen
  out.widthM = a.widthM + (b.widthM - a.widthM) * t
  out.turbulence = a.turbulence + (b.turbulence - a.turbulence) * t
  return out
}

const _sampleUp: FlowSplineStation3D = { x: 0, y: 0, z: 0, s: 0, tx: 1, ty: 0, tz: 0, widthM: 20, turbulence: 0 }
const _sampleCtr: FlowSplineStation3D = { x: 0, y: 0, z: 0, s: 0, tx: 1, ty: 0, tz: 0, widthM: 20, turbulence: 0 }
const _sampleDn: FlowSplineStation3D = { x: 0, y: 0, z: 0, s: 0, tx: 1, ty: 0, tz: 0, widthM: 20, turbulence: 0 }

/**
 * Projects `listener` onto an ordered 3D flow spline and resolves the **3-Point Sliding Tangent Triad**
 * (`Upstream -> Center -> Downstream`) so flowing water audibly moves along the true river/chute curve.
 */
export function projectFlowSplineTriad(
  stations: ReadonlyArray<FlowSplineStation3D>,
  listener: ListenerPose3D,
  out?: FlowTriadProjectionResult,
): FlowTriadProjectionResult {
  const dst: FlowTriadProjectionResult = out ?? {
    nearestS: 0,
    perpDistanceM: Infinity,
    spreadM: 24,
    upstream: { x: 0, y: 0, z: 0, turbulence: 0 },
    center: { x: 0, y: 0, z: 0, tx: 1, ty: 0, tz: 0, widthM: 20, turbulence: 0 },
    downstream: { x: 0, y: 0, z: 0, turbulence: 0 },
    rightEarFlowDot: 0,
  }

  const n = stations.length
  if (n === 0) return dst
  if (n === 1) {
    const st = stations[0]
    dst.nearestS = 0
    dst.perpDistanceM = Math.hypot(listener.x - st.x, listener.y - st.y, listener.z - st.z)
    dst.spreadM = 18
    dst.upstream.x = st.x - st.tx * 18
    dst.upstream.y = st.y
    dst.upstream.z = st.z - st.tz * 18
    dst.upstream.turbulence = st.turbulence
    dst.center.x = st.x
    dst.center.y = st.y
    dst.center.z = st.z
    dst.center.tx = st.tx
    dst.center.ty = st.ty
    dst.center.tz = st.tz
    dst.center.widthM = st.widthM
    dst.center.turbulence = st.turbulence
    dst.downstream.x = st.x + st.tx * 18
    dst.downstream.y = st.y
    dst.downstream.z = st.z + st.tz * 18
    dst.downstream.turbulence = st.turbulence
    dst.rightEarFlowDot = st.tx * listener.rightX + st.ty * listener.rightY + st.tz * listener.rightZ
    return dst
  }

  let bestD2 = Infinity
  let bestS = 0
  for (let i = 0; i < n - 1; i++) {
    const a = stations[i]
    const b = stations[i + 1]
    const abx = b.x - a.x
    const aby = b.y - a.y
    const abz = b.z - a.z
    const abLen2 = abx * abx + aby * aby + abz * abz
    const t =
      abLen2 > 1e-6
        ? clamp(((listener.x - a.x) * abx + (listener.y - a.y) * aby + (listener.z - a.z) * abz) / abLen2, 0, 1)
        : 0
    const px = a.x + abx * t
    const py = a.y + aby * t
    const pz = a.z + abz * t
    const dx = listener.x - px
    const dy = listener.y - py
    const dz = listener.z - pz
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      bestS = a.s + (b.s - a.s) * t
    }
  }

  const totalLen = stations[n - 1].s
  const perpDist = Math.sqrt(bestD2)
  const spreadM = clamp(0.85 * perpDist + 18.0, 18.0, Math.min(68.0, Math.max(18.0, totalLen * 0.42)))

  sampleFlowSplineAtArcLength(stations, Math.max(0, bestS - spreadM), _sampleUp)
  sampleFlowSplineAtArcLength(stations, bestS, _sampleCtr)
  sampleFlowSplineAtArcLength(stations, Math.min(totalLen, bestS + spreadM), _sampleDn)

  // Guarantee non-zero separation even when clamped near spline endpoints
  if (Math.hypot(_sampleDn.x - _sampleUp.x, _sampleDn.z - _sampleUp.z) < 4.0) {
    _sampleUp.x = _sampleCtr.x - _sampleCtr.tx * spreadM
    _sampleUp.y = _sampleCtr.y - _sampleCtr.ty * spreadM
    _sampleUp.z = _sampleCtr.z - _sampleCtr.tz * spreadM
    _sampleDn.x = _sampleCtr.x + _sampleCtr.tx * spreadM
    _sampleDn.y = _sampleCtr.y + _sampleCtr.ty * spreadM
    _sampleDn.z = _sampleCtr.z + _sampleCtr.tz * spreadM
  }

  dst.nearestS = bestS
  dst.perpDistanceM = perpDist
  dst.spreadM = spreadM

  dst.upstream.x = _sampleUp.x
  dst.upstream.y = _sampleUp.y
  dst.upstream.z = _sampleUp.z
  dst.upstream.turbulence = _sampleUp.turbulence

  dst.center.x = _sampleCtr.x
  dst.center.y = _sampleCtr.y
  dst.center.z = _sampleCtr.z
  dst.center.tx = _sampleCtr.tx
  dst.center.ty = _sampleCtr.ty
  dst.center.tz = _sampleCtr.tz
  dst.center.widthM = _sampleCtr.widthM
  dst.center.turbulence = _sampleCtr.turbulence

  dst.downstream.x = _sampleDn.x
  dst.downstream.y = _sampleDn.y
  dst.downstream.z = _sampleDn.z
  dst.downstream.turbulence = _sampleDn.turbulence

  const chordX = dst.downstream.x - dst.upstream.x
  const chordY = dst.downstream.y - dst.upstream.y
  const chordZ = dst.downstream.z - dst.upstream.z
  const chordLen = Math.hypot(chordX, chordY, chordZ) || 1
  dst.rightEarFlowDot =
    (chordX / chordLen) * listener.rightX +
    (chordY / chordLen) * listener.rightY +
    (chordZ / chordLen) * listener.rightZ

  return dst
}

/**
 * Humid mountain-valley air high-frequency absorption curve `fc(d)` in Hz.
 */
export function computeAirAbsorptionCutoffHz(distanceM: number, mistOrRainFactor = 0): number {
  const safeD = Math.max(0, distanceM)
  const decayScale = 175.0 / (1.0 + 0.28 * clamp(mistOrRainFactor, 0, 1))
  return clamp(16800.0 * Math.exp(-safeD / decayScale) + 390.0, 390.0, 18500.0)
}

export interface RidgeOcclusionSample {
  occluded: boolean
  gainScale: number
  cutoffScale: number
}

const _occPoolScratch: RidgeOcclusionSample = { occluded: false, gainScale: 1.0, cutoffScale: 1.0 }

/**
 * Evaluates 5 interior sample points along the segment `Listener <-> Source` against `getTerrainHeight`
 * so karst hills and the CFRD rockfill dam embankment naturally muffle occluded sounds behind them.
 */
export function computeTerrainRidgeOcclusion(
  lx: number,
  ly: number,
  lz: number,
  sx: number,
  sy: number,
  sz: number,
  getTerrainHeight: (x: number, z: number) => number,
  out?: RidgeOcclusionSample,
): RidgeOcclusionSample {
  const dst = out ?? { occluded: false, gainScale: 1.0, cutoffScale: 1.0 }
  const distXZ = Math.hypot(sx - lx, sz - lz)
  if (distXZ < 22.0) {
    dst.occluded = false
    dst.gainScale = 1.0
    dst.cutoffScale = 1.0
    return dst
  }
  let maxIntrusionM = 0
  for (let k = 1; k <= 5; k++) {
    const frac = k / 6
    const px = lx + (sx - lx) * frac
    const py = ly + (sy - ly) * frac
    const pz = lz + (sz - lz) * frac
    const terrainY = getTerrainHeight(px, pz)
    const intrusion = terrainY - py
    if (intrusion > maxIntrusionM) {
      maxIntrusionM = intrusion
    }
  }
  if (maxIntrusionM <= 3.2) {
    dst.occluded = false
    dst.gainScale = 1.0
    dst.cutoffScale = 1.0
    return dst
  }
  const severity = clamp((maxIntrusionM - 3.2) / 26.0, 0, 1)
  dst.occluded = true
  dst.gainScale = 1.0 - 0.66 * severity
  dst.cutoffScale = 1.0 - 0.64 * severity
  return dst
}

/**
 * Computes clamped radial-velocity Doppler pitch multiplier for moving scooters, cruisers & bird flocks.
 * Returns `> 1.0` when approaching the listener and `< 1.0` when receding.
 */
export function computeRadialDopplerRatio(
  lx: number,
  ly: number,
  lz: number,
  sx: number,
  sy: number,
  sz: number,
  vx: number,
  vy: number,
  vz: number,
): number {
  const dx = sx - lx
  const dy = sy - ly
  const dz = sz - lz
  const dist = Math.hypot(dx, dy, dz)
  if (dist < 1.5) return 1.0
  // Positive `radialVelAway` means moving away from listener; negative means approaching
  const radialVelAway = (dx * vx + dy * vy + dz * vz) / dist
  const raw = SPEED_OF_SOUND_MPS / Math.max(240.0, SPEED_OF_SOUND_MPS + radialVelAway)
  return clamp(raw, 0.87, 1.15)
}

/**
 * Classifies ground material under `(x, z)` for surface-authentic player & villager footsteps.
 */
export function classifyFootstepSurface(world: NaHangWorldModel, x: number, z: number): FootstepSurfaceKind {
  const roadHit = world.queryRoadNearest(x, z)
  if (roadHit.corridorId && roadHit.distanceM <= 6.2) {
    if (roadHit.onDeck) return 'bridge_deck'
    return roadHit.corridorId === 'pier_access_road' ? 'sandstone_cobble' : 'asphalt'
  }
  // Check paved courtyards around Powerhouse, Substation, Cafe & Tày village
  const ph = world.landmarks.powerhouse
  if (Math.hypot(x - ph.x, z - ph.z) < 42) return 'sandstone_cobble'
  const cafe = world.landmarks.la_ca_quan_cafe
  if (Math.hypot(x - cafe.x, z - cafe.z) < 22) return 'sandstone_cobble'

  const biome = world.biomeSampler.sampleBiome(x, z)
  if (biome.built > 0.35 || biome.rock > 0.45) return 'earth'
  if (biome.meadow > 0.32 || biome.forest > 0.38) return 'grass'
  return 'earth'
}

// ============================================================================
// Deterministic Shared Noise & Impulse-Response `AudioBuffer` Bakers
// ============================================================================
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

function applySeamlessLoopCrossfade(samples: Float32Array, fadeSamples = 2048): void {
  const n = samples.length
  const m = Math.min(fadeSamples, Math.floor(n * 0.1))
  for (let i = 0; i < m; i++) {
    const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / m)
    samples[i] = samples[i] * w + samples[n - m + i] * (1.0 - w)
  }
}

export function createSharedAudioBuffers(ctx: BaseAudioContext): SharedAudioBuffers {
  const sr = ctx.sampleRate
  // Compact 1.8s noise buffers + 0.35s IRs keep startup synthesis < 6ms on the main thread
  const loopLen = Math.floor(sr * 1.8)
  const rng = mulberry32(20261112)

  // 1. Paul Kellet 7-pole Pink Noise (-3 dB/oct)
  const pinkBuf = ctx.createBuffer(1, loopLen, sr)
  const pink = pinkBuf.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let b2 = 0
  let b3 = 0
  let b4 = 0
  let b5 = 0
  let b6 = 0
  for (let i = 0; i < loopLen; i++) {
    const white = rng() * 2.0 - 1.0
    b0 = 0.99886 * b0 + white * 0.0555179
    b1 = 0.99332 * b1 + white * 0.0750759
    b2 = 0.96900 * b2 + white * 0.1538520
    b3 = 0.86650 * b3 + white * 0.3104856
    b4 = 0.55000 * b4 + white * 0.5329522
    b5 = -0.7616 * b5 - white * 0.0168980
    pink[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11
    b6 = white * 0.115926
  }
  applySeamlessLoopCrossfade(pink, 1600)

  // 2. leaky-integrator Brown Noise (-6 dB/oct, warm sub-rumble for plunge pool & distant thunder)
  const brownBuf = ctx.createBuffer(1, loopLen, sr)
  const brown = brownBuf.getChannelData(0)
  let brownAcc = 0
  for (let i = 0; i < loopLen; i++) {
    const white = rng() * 2.0 - 1.0
    brownAcc = (brownAcc + 0.024 * white) / 1.024
    brown[i] = clamp(brownAcc * 3.1, -0.98, 0.98)
  }
  applySeamlessLoopCrossfade(brown, 1600)

  // 3. Organic Water-Rush Texture (pink noise + micro-bubble velvet droplet transients)
  const waterBuf = ctx.createBuffer(1, loopLen, sr)
  const water = waterBuf.getChannelData(0)
  let lp = 0
  for (let i = 0; i < loopLen; i++) {
    const base = pink[(i + 5501) % loopLen] * 0.72
    const droplet = rng() > 0.9945 ? (rng() * 2.0 - 1.0) * 0.55 : 0
    lp = lp * 0.72 + droplet * 0.28
    water[i] = clamp(base + lp * 1.35, -0.98, 0.98)
  }
  applySeamlessLoopCrossfade(water, 1600)

  // 4. Compact Outdoor Limestone Early-Reflection Impulse (0.35s stereo)
  const gorgeLen = Math.floor(sr * 0.35)
  const gorgeIr = ctx.createBuffer(2, gorgeLen, sr)
  const gL = gorgeIr.getChannelData(0)
  const gR = gorgeIr.getChannelData(1)
  for (let i = 0; i < gorgeLen; i++) {
    const t = i / sr
    const env = Math.exp(-t * 8.5)
    gL[i] = (rng() * 2 - 1) * env * 0.14
    gR[i] = (rng() * 2 - 1) * env * 0.14
  }

  // 5. Compact Warm Chamber Stereo Impulse Response (0.45s, used only by offline synth fallback)
  const chamberLen = Math.floor(sr * 0.45)
  const chamberIr = ctx.createBuffer(2, chamberLen, sr)
  const cL = chamberIr.getChannelData(0)
  const cR = chamberIr.getChannelData(1)
  let dampL = 0
  let dampR = 0
  for (let i = 0; i < chamberLen; i++) {
    const t = i / sr
    const env = Math.exp(-t * 5.2)
    const rawL = (rng() * 2 - 1) * env * 0.22
    const rawR = (rng() * 2 - 1) * env * 0.22
    dampL = dampL * 0.65 + rawL * 0.35
    dampR = dampR * 0.65 + rawR * 0.35
    cL[i] = dampL * 1.8
    cR[i] = dampR * 1.8
  }

  return {
    pinkNoise: pinkBuf,
    brownNoise: brownBuf,
    waterTextureNoise: waterBuf,
    gorgeSlapbackIr: gorgeIr,
    warmChamberIr: chamberIr,
  }
}

// ============================================================================
// Bounded HRTF Spatial Voice Pool (`SpatialVoicePool`)
// ============================================================================
interface ManagedContinuousVoice {
  id: string
  category: SpatialSoundCategory
  enableOcclusion: boolean
  input: GainNode
  airFilter: BiquadFilterNode
  occGain: GainNode
  panner: PannerNode
  pannerConnected: boolean
  isHrtf: boolean
  x: number
  y: number
  z: number
  lastPosX: number
  lastPosY: number
  lastPosZ: number
  baseGain: number
  effectiveGain: number
  lastAppliedGain: number
  cutoffHz: number
  lastCutoffHz: number
  paramEventCount: number
  occValid: boolean
  lastOccLx: number
  lastOccLy: number
  lastOccLz: number
  lastOccSx: number
  lastOccSy: number
  lastOccSz: number
  cachedOccGainScale: number
  cachedOccCutoffScale: number
  occluded: boolean
  released: boolean
}

interface PooledOneShotNode {
  input: GainNode
  airFilter: BiquadFilterNode
  panner: PannerNode
  connected: boolean
  disconnectTimer: ReturnType<typeof setTimeout> | null
  busyUntil: number
  category: SpatialSoundCategory
  x: number
  y: number
  z: number
  effectiveGain: number
  cutoffHz: number
  occluded: boolean
}

export interface SpatialVoicePoolController extends SpatialVoicePoolApi {
  syncFrameAcoustics(listener: ListenerPose3D, audioTime: number, mistOrRainFactor: number): void
  dispose(): void
}

export function createSpatialVoicePool(
  ctx: AudioContext,
  spatialDestination: AudioNode,
  world: Pick<NaHangWorldModel, 'getTerrainHeight'>,
  sharedBuffers?: SharedAudioBuffers,
): SpatialVoicePoolController {
  const buffers = sharedBuffers ?? createSharedAudioBuffers(ctx)
  const continuousVoices = new Map<string, ManagedContinuousVoice>()
  const oneShotPool: PooledOneShotNode[] = []
  let activeHrtfContinuousCount = 0

  let cachedListener: ListenerPose3D = {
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
  let cachedMistFactor = 0

  for (let i = 0; i < MAX_POOLED_ONE_SHOT_SLOTS; i++) {
    const input = ctx.createGain()
    const airFilter = ctx.createBiquadFilter()
    airFilter.type = 'lowpass'
    airFilter.frequency.value = 14000
    airFilter.Q.value = 0.5
    const panner = ctx.createPanner()
    panner.panningModel = 'equalpower'
    panner.distanceModel = 'inverse'
    panner.refDistance = 12
    panner.maxDistance = 420
    panner.rolloffFactor = 1.15

    input.connect(airFilter)
    airFilter.connect(panner)
    // Start DISCONNECTED from spatialDestination until acquireOneShotSlot() connects it,
    // preventing 16 idle HRTF convolvers from running on the audio render thread!

    oneShotPool.push({
      input,
      airFilter,
      panner,
      connected: false,
      disconnectTimer: null,
      busyUntil: 0,
      category: 'fauna',
      x: 0,
      y: 0,
      z: 0,
      effectiveGain: 0,
      cutoffHz: 14000,
      occluded: false,
    })
  }

  const setPannerPositionSmooth = (panner: PannerNode, x: number, y: number, z: number, t: number): void => {
    if (panner.positionX) {
      panner.positionX.setTargetAtTime(x, t, 0.028)
      panner.positionY.setTargetAtTime(y, t, 0.028)
      panner.positionZ.setTargetAtTime(z, t, 0.028)
    } else {
      panner.setPosition(x, y, z)
    }
  }

  const acquireContinuousVoice = (spec: SpatialVoiceSpec): ContinuousSpatialVoiceHandle => {
    const existing = continuousVoices.get(spec.id)
    if (existing && !existing.released) {
      return {
        id: existing.id,
        category: existing.category,
        input: existing.input,
        panner: existing.panner,
        airFilter: existing.airFilter,
        updatePoseAndGain: (x, y, z, baseGain, audioTime, customCutoffCapHz) =>
          updateVoice(existing, x, y, z, baseGain, audioTime, customCutoffCapHz),
        release: (audioTime) => releaseVoice(existing, audioTime),
      }
    }

    const input = ctx.createGain()
    input.gain.value = 1.0
    const airFilter = ctx.createBiquadFilter()
    airFilter.type = 'lowpass'
    airFilter.frequency.value = 15000
    airFilter.Q.value = 0.55

    const occGain = ctx.createGain()
    occGain.gain.value = 0.0

    const panner = ctx.createPanner()
    const initialModel: PanningModelType =
      spec.category === 'weather' ? 'equalpower' : (spec.panningModel ?? 'equalpower')
    panner.panningModel = initialModel
    panner.distanceModel = 'inverse'
    panner.refDistance = spec.refDistance ?? 16
    panner.maxDistance = spec.maxDistance ?? 650
    panner.rolloffFactor = spec.rolloffFactor ?? 1.05

    input.connect(airFilter)
    airFilter.connect(occGain)
    occGain.connect(panner)
    // Panner starts DISCONNECTED from spatialDestination until effectiveGain > 0.001,
    // putting silent emitters + their HRTF FFT convolvers into 100% WebAudio pull-sleep!

    const record: ManagedContinuousVoice = {
      id: spec.id,
      category: spec.category,
      enableOcclusion: spec.enableOcclusion ?? true,
      input,
      airFilter,
      occGain,
      panner,
      pannerConnected: false,
      isHrtf: false,
      x: 0,
      y: 0,
      z: 0,
      lastPosX: 1e9,
      lastPosY: 1e9,
      lastPosZ: 1e9,
      baseGain: 0,
      effectiveGain: 0,
      lastAppliedGain: 0,
      cutoffHz: 15000,
      lastCutoffHz: 15000,
      paramEventCount: 0,
      occValid: false,
      lastOccLx: 1e9,
      lastOccLy: 1e9,
      lastOccLz: 1e9,
      lastOccSx: 1e9,
      lastOccSy: 1e9,
      lastOccSz: 1e9,
      cachedOccGainScale: 1.0,
      cachedOccCutoffScale: 1.0,
      occluded: false,
      released: false,
    }
    continuousVoices.set(spec.id, record)

    return {
      id: record.id,
      category: record.category,
      input,
      panner,
      airFilter,
      updatePoseAndGain: (x, y, z, baseGain, audioTime, customCutoffCapHz) =>
        updateVoice(record, x, y, z, baseGain, audioTime, customCutoffCapHz),
      release: (audioTime) => releaseVoice(record, audioTime),
    }
  }

  const updateVoice = (
    v: ManagedContinuousVoice,
    x: number,
    y: number,
    z: number,
    baseGain: number,
    audioTime: number,
    customCutoffCapHz?: number,
  ): void => {
    if (v.released) return
    v.x = x
    v.y = y
    v.z = z
    v.baseGain = clamp(baseGain, 0, 2.5)

    // Fast-cull silent voices: disconnect HRTF panner so WebAudio skips FFT convolution & upstream pull!
    if (v.baseGain <= 0.001) {
      v.effectiveGain = 0
      v.occluded = false
      if (v.pannerConnected) {
        v.pannerConnected = false
        if (v.isHrtf) {
          v.isHrtf = false
          activeHrtfContinuousCount = Math.max(0, activeHrtfContinuousCount - 1)
        }
        v.lastAppliedGain = 0
        try {
          v.occGain.gain.cancelScheduledValues?.(audioTime)
          v.occGain.gain.value = 0
          v.panner.disconnect()
        } catch {
          // Ignore disconnect errors
        }
      }
      return
    }

    const dist = Math.hypot(x - cachedListener.x, y - cachedListener.y, z - cachedListener.z)
    let cutoff = computeAirAbsorptionCutoffHz(dist, cachedMistFactor)
    if (customCutoffCapHz !== undefined) {
      cutoff = Math.min(cutoff, customCutoffCapHz)
    }

    let occScale = 1.0
    let occluded = false
    if (v.enableOcclusion && v.baseGain > 0.002) {
      const movedM =
        Math.abs(cachedListener.x - v.lastOccLx) +
        Math.abs(cachedListener.y - v.lastOccLy) +
        Math.abs(cachedListener.z - v.lastOccLz) +
        Math.abs(x - v.lastOccSx) +
        Math.abs(y - v.lastOccSy) +
        Math.abs(z - v.lastOccSz)
      if (!v.occValid || movedM >= 0.75) {
        const occ = computeTerrainRidgeOcclusion(
          cachedListener.x,
          cachedListener.y,
          cachedListener.z,
          x,
          y,
          z,
          world.getTerrainHeight,
          _occPoolScratch,
        )
        v.occValid = true
        v.lastOccLx = cachedListener.x
        v.lastOccLy = cachedListener.y
        v.lastOccLz = cachedListener.z
        v.lastOccSx = x
        v.lastOccSy = y
        v.lastOccSz = z
        v.occluded = occ.occluded
        v.cachedOccGainScale = occ.gainScale
        v.cachedOccCutoffScale = occ.cutoffScale
      }
      occluded = v.occluded
      occScale = v.cachedOccGainScale
      cutoff *= v.cachedOccCutoffScale
    }

    const finalCutoff = clamp(cutoff, 280, 18500)
    const finalGain = v.baseGain * occScale
    v.effectiveGain = finalGain
    v.cutoffHz = finalCutoff
    v.occluded = occluded

    if (finalGain <= 0.001) {
      if (v.pannerConnected) {
        v.pannerConnected = false
        if (v.isHrtf) {
          v.isHrtf = false
          activeHrtfContinuousCount = Math.max(0, activeHrtfContinuousCount - 1)
        }
        v.lastAppliedGain = 0
        try {
          v.occGain.gain.cancelScheduledValues?.(audioTime)
          v.occGain.gain.value = 0
          v.panner.disconnect()
        } catch {
          // Ignore disconnect errors
        }
      }
      return
    }

    // Reserve HRTF FFT convolution strictly for <= 8 close foreground voices (<= 60m, non-weather);
    // distant (> 60m) and ambient weather beds use lightweight equalpower panning with zero audible loss.
    const wantsHrtf = v.category !== 'weather' && dist <= HRTF_DISTANCE_THRESHOLD_M
    const shouldUseHrtf =
      wantsHrtf && (v.isHrtf || activeHrtfContinuousCount < MAX_ACTIVE_HRTF_CONTINUOUS)
    if (shouldUseHrtf !== v.isHrtf) {
      v.isHrtf = shouldUseHrtf
      activeHrtfContinuousCount = shouldUseHrtf
        ? activeHrtfContinuousCount + 1
        : Math.max(0, activeHrtfContinuousCount - 1)
      v.panner.panningModel = shouldUseHrtf ? 'HRTF' : 'equalpower'
    } else if (v.panner.panningModel !== (shouldUseHrtf ? 'HRTF' : 'equalpower')) {
      v.panner.panningModel = shouldUseHrtf ? 'HRTF' : 'equalpower'
    }

    const justConnected = !v.pannerConnected
    if (justConnected) {
      v.panner.connect(spatialDestination)
      v.pannerConnected = true
    }

    const posDirty =
      justConnected ||
      Math.abs(x - v.lastPosX) + Math.abs(y - v.lastPosY) + Math.abs(z - v.lastPosZ) > 0.14
    const cutoffDirty = justConnected || Math.abs(finalCutoff - v.lastCutoffHz) > 18
    const gainDirty = justConnected || Math.abs(finalGain - v.lastAppliedGain) > 0.0025

    // Prune accumulated AudioParam timeline events periodically ONLY when params are actually written
    const anyParamWrite = posDirty || cutoffDirty || gainDirty
    const shouldPrune = anyParamWrite && ++v.paramEventCount >= 48
    if (shouldPrune) {
      v.paramEventCount = 0
      v.panner.positionX?.cancelScheduledValues?.(audioTime)
      v.panner.positionY?.cancelScheduledValues?.(audioTime)
      v.panner.positionZ?.cancelScheduledValues?.(audioTime)
      v.airFilter.frequency.cancelScheduledValues?.(audioTime)
      v.occGain.gain.cancelScheduledValues?.(audioTime)
    }

    if (posDirty || shouldPrune) {
      v.lastPosX = x
      v.lastPosY = y
      v.lastPosZ = z
      setPannerPositionSmooth(v.panner, x, y, z, audioTime)
    }

    if (cutoffDirty || shouldPrune) {
      v.lastCutoffHz = finalCutoff
      v.airFilter.frequency.setTargetAtTime(finalCutoff, audioTime, 0.045)
    }

    if (gainDirty || shouldPrune) {
      v.lastAppliedGain = finalGain
      v.occGain.gain.setTargetAtTime(finalGain, audioTime, 0.035)
    }
  }

  const releaseVoice = (v: ManagedContinuousVoice, audioTime: number): void => {
    if (v.released) return
    v.released = true
    if (v.isHrtf) {
      v.isHrtf = false
      activeHrtfContinuousCount = Math.max(0, activeHrtfContinuousCount - 1)
    }
    v.occGain.gain.setTargetAtTime(0.0, audioTime, 0.03)
    continuousVoices.delete(v.id)
    setTimeout(() => {
      try {
        v.input.disconnect()
        v.airFilter.disconnect()
        v.occGain.disconnect()
        v.panner.disconnect()
      } catch {
        // Safe cleanup if context already closed
      }
    }, 180)
  }

  const acquireOneShotSlot = (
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
  ): OneShotSpatialSlot | null => {
    const now = ctx.currentTime
    const maxDist = options?.maxDistance ?? 380
    const dist = Math.hypot(x - cachedListener.x, y - cachedListener.y, z - cachedListener.z)
    if (dist > maxDist) return null

    let chosen: PooledOneShotNode | null = null
    for (let i = 0; i < oneShotPool.length; i++) {
      if (oneShotPool[i].busyUntil <= now) {
        chosen = oneShotPool[i]
        break
      }
    }
    // Voice-steal the slot closest to finishing if all 16 one-shot slots are busy
    if (!chosen) {
      let earliest = oneShotPool[0]
      for (let i = 1; i < oneShotPool.length; i++) {
        if (oneShotPool[i].busyUntil < earliest.busyUntil) {
          earliest = oneShotPool[i]
        }
      }
      chosen = earliest
    }

    chosen.panner.panningModel = dist <= HRTF_DISTANCE_THRESHOLD_M ? 'HRTF' : 'equalpower'
    chosen.panner.refDistance = options?.refDistance ?? 11
    chosen.panner.maxDistance = maxDist
    chosen.panner.rolloffFactor = options?.rolloffFactor ?? 1.15
    if (chosen.disconnectTimer !== null) {
      clearTimeout(chosen.disconnectTimer)
      chosen.disconnectTimer = null
    }
    if (!chosen.connected) {
      chosen.panner.connect(spatialDestination)
      chosen.connected = true
    }
    if (chosen.panner.positionX) {
      chosen.panner.positionX.setValueAtTime(x, now)
      chosen.panner.positionY.setValueAtTime(y, now)
      chosen.panner.positionZ.setValueAtTime(z, now)
    } else {
      chosen.panner.setPosition(x, y, z)
    }

    let cutoff = computeAirAbsorptionCutoffHz(dist, cachedMistFactor)
    let occScale = 1.0
    let occluded = false
    if (options?.enableOcclusion ?? true) {
      const occ = computeTerrainRidgeOcclusion(
        cachedListener.x,
        cachedListener.y,
        cachedListener.z,
        x,
        y,
        z,
        world.getTerrainHeight,
        _occPoolScratch,
      )
      occluded = occ.occluded
      occScale = occ.gainScale
      cutoff *= occ.cutoffScale
    }

    const finalCutoff = clamp(cutoff, 320, 18500)
    const gainVal = clamp((options?.gainScale ?? 1.0) * occScale, 0, 2.5)
    chosen.airFilter.frequency.setValueAtTime(finalCutoff, now)
    chosen.input.gain.setValueAtTime(gainVal, now)
    const safeDuration = Math.max(0.05, durationSec)
    chosen.busyUntil = now + safeDuration + 0.08
    chosen.category = category
    chosen.x = x
    chosen.y = y
    chosen.z = z
    chosen.effectiveGain = gainVal
    chosen.cutoffHz = finalCutoff
    chosen.occluded = occluded

    const slotRef = chosen
    slotRef.disconnectTimer = setTimeout(() => {
      slotRef.disconnectTimer = null
      if (slotRef.connected && ctx.currentTime >= slotRef.busyUntil - 0.01) {
        slotRef.connected = false
        try {
          slotRef.panner.disconnect()
        } catch {
          // Ignore already disconnected
        }
      }
    }, Math.ceil((safeDuration + 0.16) * 1000))

    return {
      input: chosen.input,
      panner: chosen.panner,
      startTime: now,
    }
  }

  let listenerEventCount = 0
  let lastLx = 1e9
  let lastLy = 1e9
  let lastLz = 1e9
  let lastFx = 0
  let lastFy = 0
  let lastFz = 0

  const syncFrameAcoustics = (
    listener: ListenerPose3D,
    audioTime: number,
    mistOrRainFactor: number,
  ): void => {
    cachedListener = listener
    cachedMistFactor = mistOrRainFactor

    // Disconnect any expired pooled one-shot panners synchronously so idle convolvers stay asleep
    for (let i = 0; i < oneShotPool.length; i++) {
      const os = oneShotPool[i]
      if (os.connected && os.busyUntil <= audioTime) {
        os.connected = false
        if (os.disconnectTimer !== null) {
          clearTimeout(os.disconnectTimer)
          os.disconnectTimer = null
        }
        try {
          os.panner.disconnect()
        } catch {
          // Ignore already disconnected
        }
      }
    }

    const moved =
      Math.abs(listener.x - lastLx) +
      Math.abs(listener.y - lastLy) +
      Math.abs(listener.z - lastLz) +
      Math.abs(listener.forwardX - lastFx) * 8 +
      Math.abs(listener.forwardY - lastFy) * 8 +
      Math.abs(listener.forwardZ - lastFz) * 8
    if (moved < 0.02) return
    lastLx = listener.x
    lastLy = listener.y
    lastLz = listener.z
    lastFx = listener.forwardX
    lastFy = listener.forwardY
    lastFz = listener.forwardZ

    const l = ctx.listener
    if (l.positionX) {
      if (++listenerEventCount >= 48) {
        listenerEventCount = 0
        l.positionX.cancelScheduledValues?.(audioTime)
        l.positionY.cancelScheduledValues?.(audioTime)
        l.positionZ.cancelScheduledValues?.(audioTime)
        l.forwardX.cancelScheduledValues?.(audioTime)
        l.forwardY.cancelScheduledValues?.(audioTime)
        l.forwardZ.cancelScheduledValues?.(audioTime)
        l.upX.cancelScheduledValues?.(audioTime)
        l.upY.cancelScheduledValues?.(audioTime)
        l.upZ.cancelScheduledValues?.(audioTime)
      }
      l.positionX.setTargetAtTime(listener.x, audioTime, 0.022)
      l.positionY.setTargetAtTime(listener.y, audioTime, 0.022)
      l.positionZ.setTargetAtTime(listener.z, audioTime, 0.022)
      l.forwardX.setTargetAtTime(listener.forwardX, audioTime, 0.022)
      l.forwardY.setTargetAtTime(listener.forwardY, audioTime, 0.022)
      l.forwardZ.setTargetAtTime(listener.forwardZ, audioTime, 0.022)
      l.upX.setTargetAtTime(listener.upX, audioTime, 0.022)
      l.upY.setTargetAtTime(listener.upY, audioTime, 0.022)
      l.upZ.setTargetAtTime(listener.upZ, audioTime, 0.022)
    } else {
      l.setPosition(listener.x, listener.y, listener.z)
      l.setOrientation(
        listener.forwardX,
        listener.forwardY,
        listener.forwardZ,
        listener.upX,
        listener.upY,
        listener.upZ,
      )
    }
  }

  const getActiveCountsByCategory = (): Record<SpatialSoundCategory, number> => {
    const counts: Record<SpatialSoundCategory, number> = {
      hydraulics: 0,
      fauna: 0,
      village_craft: 0,
      vehicles: 0,
      footsteps: 0,
      weather: 0,
    }
    const now = ctx.currentTime
    for (const v of continuousVoices.values()) {
      if (!v.released && v.effectiveGain > 0.002) counts[v.category]++
    }
    for (let i = 0; i < oneShotPool.length; i++) {
      if (oneShotPool[i].busyUntil > now) counts[oneShotPool[i].category]++
    }
    return counts
  }

  const getActiveVoiceCount = (): number => {
    let total = 0
    const now = ctx.currentTime
    for (const v of continuousVoices.values()) {
      if (!v.released && v.effectiveGain > 0.002) total++
    }
    for (let i = 0; i < oneShotPool.length; i++) {
      if (oneShotPool[i].busyUntil > now) total++
    }
    return total
  }

  const getDebugEmittersSnapshot = (): ReadonlyArray<SpatialEmitterDebugPoint> => {
    const out: SpatialEmitterDebugPoint[] = []
    const now = ctx.currentTime
    for (const v of continuousVoices.values()) {
      if (!v.released && v.effectiveGain > 0.002) {
        out.push({
          id: v.id,
          category: v.category,
          x: Math.round(v.x * 10) / 10,
          y: Math.round(v.y * 10) / 10,
          z: Math.round(v.z * 10) / 10,
          effectiveGain: Math.round(v.effectiveGain * 1000) / 1000,
          cutoffHz: Math.round(v.cutoffHz),
          occluded: v.occluded,
        })
      }
    }
    for (let i = 0; i < oneShotPool.length; i++) {
      const os = oneShotPool[i]
      if (os.busyUntil > now) {
        out.push({
          id: `oneshot_${i}_${os.category}`,
          category: os.category,
          x: Math.round(os.x * 10) / 10,
          y: Math.round(os.y * 10) / 10,
          z: Math.round(os.z * 10) / 10,
          effectiveGain: Math.round(os.effectiveGain * 1000) / 1000,
          cutoffHz: Math.round(os.cutoffHz),
          occluded: os.occluded,
        })
      }
    }
    return out
  }

  const dispose = (): void => {
    for (const v of continuousVoices.values()) {
      v.released = true
      try {
        v.input.disconnect()
        v.airFilter.disconnect()
        v.occGain.disconnect()
        v.panner.disconnect()
      } catch {
        // Ignore already closed
      }
    }
    continuousVoices.clear()
    activeHrtfContinuousCount = 0
    for (const os of oneShotPool) {
      if (os.disconnectTimer !== null) {
        clearTimeout(os.disconnectTimer)
        os.disconnectTimer = null
      }
      os.connected = false
      os.busyUntil = 0
      os.effectiveGain = 0
      try {
        os.input.disconnect()
        os.airFilter.disconnect()
        os.panner.disconnect()
      } catch {
        // Ignore already closed
      }
    }
  }

  return {
    ctx,
    spatialDestination,
    sharedBuffers: buffers,
    acquireContinuousVoice,
    acquireOneShotSlot,
    getActiveVoiceCount,
    getActiveCountsByCategory,
    getDebugEmittersSnapshot,
    syncFrameAcoustics,
    dispose,
  }
}
