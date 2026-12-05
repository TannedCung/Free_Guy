import blueprintRaw from '@regions/na_hang/nahang_blueprint.json' with { type: 'json' }
import coupledMechanicsSpec from '@regions/na_hang/coupled_mechanics.json' with { type: 'json' }
import type {
  DiurnalPresetId,
  FreeGuyPendingListenerPoseState,
  FreeGuyPendingSoundscapeState,
  FreeGuyPendingWorkshopState,
  FreeGuyWebAudioHandle,
  NaHangMusicMode,
  NaHangWeatherId,
} from './contracts'
import {
  createNaHangSpatialAudioEngine,
  type AudioListenerCameraLike,
  type NaHangSpatialAudioEngine,
  type NaHangSpatialAudioEngineOptions,
} from '../world3d_nahang/audio/NaHangSpatialAudioEngine'
import type {
  NaHangAudioDiagnostics,
  NaHangAudioMixerState,
  PlayerAudioFrameState,
} from '../world3d_nahang/audio/audioContracts'
import type { CreateAudioAssetBankOptions } from '../world3d_nahang/audio/audioAssetBank'
import {
  createNaHangWorldModel,
  getNaHangWorldModel,
  projectRealMetersToDiorama,
} from '../world3d_nahang/core/worldModel'
import type { BlueprintJsonData, NaHangWorldModel } from '../world3d_nahang/core/worldTypes'
import type { PlacedStructureRecord } from '../world3d_nahang/WorldAssembly'
import type { SpillwayProfileSpec } from '../world3d_nahang/WaterAndHydraulics'
import type { KineticAcousticEntities } from '../world3d_nahang/KineticCorridors'
import type { NaHangCoupledMechanicsSnapshot } from '../world3d_nahang/CoupledMechanics'

const CROWN_GEAR_TEETH = coupledMechanicsSpec.gearTrain.crownGearTeeth
const SAW_PINION_TEETH = coupledMechanicsSpec.gearTrain.sawPinionTeeth
const BELLOWS_GEAR_TEETH = coupledMechanicsSpec.gearTrain.bellowsGearTeeth
const CAM_GEAR_TEETH = coupledMechanicsSpec.gearTrain.camGearTeeth
const SAW_CRANK_RADIUS_M = coupledMechanicsSpec.physics.sawCrankRadiusM
const SAW_ROD_LENGTH_M = coupledMechanicsSpec.physics.sawRodLengthM

export const UNITY_BRIDGE_BLUEPRINT_META = blueprintRaw.meta

export { projectRealMetersToDiorama }

export type BridgeWindow = Window & {
  __freeGuyEnsureWebAudio?: () => FreeGuyWebAudioHandle
  __freeGuyWebAudioEngine?: FreeGuyWebAudioHandle | null
  __freeGuyPendingMusicMode?: string
  __freeGuyPendingAudioUnlock?: boolean
  __freeGuyPendingWorkshop?: FreeGuyPendingWorkshopState
  __freeGuyPendingSoundscape?: FreeGuyPendingSoundscapeState
  __freeGuyPendingListenerPose?: FreeGuyPendingListenerPoseState
}

function getBridgeWindow(): BridgeWindow | null {
  return typeof window !== 'undefined' ? (window as BridgeWindow) : null
}

export interface ConvertedListenerPoseRH {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly forwardX: number
  readonly forwardY: number
  readonly forwardZ: number
}

export interface UnityWebAudioBridgeHandle extends FreeGuyWebAudioHandle {
  getDiagnostics: () => NaHangAudioDiagnostics | null
  getMixerState: () => NaHangAudioMixerState | null
  getLastListenerPoseRH: () => ConvertedListenerPoseRH
  getWeatherState: () => { weather: NaHangWeatherId; rainIntensity: number; diurnal: DiurnalPresetId }
  isHeadless: () => boolean
  setHeadless: (headless: boolean) => void
}

export interface InstallUnityWebAudioBridgeOptions {
  isCaptureMode?: boolean
  createAudioContext?: () => AudioContext
  assetBankOptions?: CreateAudioAssetBankOptions
  world?: NaHangWorldModel
  blueprint?: BlueprintJsonData
  onStateChange?: (state: NaHangAudioMixerState) => void
  createEngine?: (opts: NaHangSpatialAudioEngineOptions) => NaHangSpatialAudioEngine
  /** Disable automatic rAF audio pumping (useful for deterministic unit tests) */
  disableAutoLoop?: boolean
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/**
 * Reads Unity's LH watermill workshop world coordinate from `@regions/na_hang/coupled_mechanics.json`
 * (`worldPlacements.unity_lh`) and mirrors Z into Three RH `(x, y, -z)`.
 */
export function getUnityWatermillPoseRH(): readonly [number, number, number] {
  const [lx, ly, lz] = coupledMechanicsSpec.worldPlacements.unity_lh
  const rh = unityLhToThreeRhPose(lx, ly, lz, 0, 0, -1)
  return [rh.x, rh.y, rh.z]
}

/**
 * Converts Unity Left-Handed Y-up (+X East, +Y Up, +Z North) camera pose
 * into Three.js Right-Handed Y-up (+X East, +Y Up, -Z North) coordinates via `z -> -z`.
 */
export function unityLhToThreeRhPose(
  px: number,
  py: number,
  pz: number,
  fx: number,
  fy: number,
  fz: number,
): ConvertedListenerPoseRH {
  const rawFx = Number.isFinite(fx) ? fx : 0
  const rawFy = Number.isFinite(fy) ? fy : 0
  const rawFz = Number.isFinite(fz) ? -fz : -1
  const len = Math.hypot(rawFx, rawFy, rawFz)
  const inv = len > 1e-6 ? 1 / len : 0
  return {
    x: Number.isFinite(px) ? px : 0,
    y: Number.isFinite(py) ? py : 120,
    z: Number.isFinite(pz) ? -pz : 0,
    forwardX: inv > 0 ? rawFx * inv : 0,
    forwardY: inv > 0 ? rawFy * inv : 0,
    forwardZ: inv > 0 ? rawFz * inv : -1,
  }
}

export function diurnalCodeToPreset(code: number): DiurnalPresetId {
  switch (Math.round(code)) {
    case 0:
      return 'dawn'
    case 2:
      return 'golden_sunset'
    case 3:
      return 'night'
    default:
      return 'day'
  }
}

export function weatherCodeToId(code: number): NaHangWeatherId {
  switch (Math.round(code)) {
    case 1:
      return 'sunny_breeze'
    case 2:
      return 'morning_valley_mist'
    case 3:
      return 'sun_shower_rainbow'
    case 4:
      return 'tropical_rain'
    case 5:
      return 'monsoon_storm'
    default:
      return 'clear'
  }
}

function resolveNocturnalFactor(diurnal: DiurnalPresetId): number {
  switch (diurnal) {
    case 'dawn':
      return 0.32
    case 'golden_sunset':
      return 0.56
    case 'night':
      return 1.0
    default:
      return 0.0
  }
}

function detectCaptureQueryFlag(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return new URLSearchParams(window.location.search).get('capture') === '1'
  } catch {
    return false
  }
}

function hasBrowserAudioContextCtor(): boolean {
  if (typeof window === 'undefined') return false
  const w = window as Window & { webkitAudioContext?: new () => AudioContext }
  return Boolean(window.AudioContext ?? w.webkitAudioContext)
}

export function createAudioSceneAdapters(
  overrideWorld?: NaHangWorldModel,
  overrideBlueprint?: BlueprintJsonData,
): {
  world: NaHangWorldModel
  placedStructures: PlacedStructureRecord[]
  spillwayProfileSpec: SpillwayProfileSpec
  kineticEntities: KineticAcousticEntities
} {
  const world =
    overrideWorld ??
    (overrideBlueprint ? createNaHangWorldModel(overrideBlueprint) : getNaHangWorldModel())

  const sp = world.spillwayProfile
  const spillwayProfileSpec: SpillwayProfileSpec = {
    stations: [0, 0.25, 0.5, 0.75, 1.0].map((t) => ({
      x: sp.weirCenter[0] + sp.flowDir[0] * sp.chuteLengthM * t,
      y: sp.sampleChuteY(t),
      z: sp.weirCenter[1] + sp.flowDir[1] * sp.chuteLengthM * t,
      widthM: lerp(sp.weirWidthM, sp.chuteEndWidthM, t),
      aeration: 0.14 + 0.84 * t,
    })),
    tailraceFoamPath: [
      sp.plungePoolCenter,
      sp.tailraceMergeXZ,
      [world.landmarks.la_ca_quan_cafe.x - 24, world.landmarks.la_ca_quan_cafe.z - 14],
      [world.landmarks.gam_river_bridge.x, world.landmarks.gam_river_bridge.z],
    ],
  }

  return {
    world,
    placedStructures: buildPlacedStructuresFromWorld(world),
    spillwayProfileSpec,
    kineticEntities: buildEmptyKineticEntities(),
  }
}

function buildPlacedStructuresFromWorld(world: NaHangWorldModel): PlacedStructureRecord[] {
  const mk = (
    id: string,
    x: number,
    y: number,
    z: number,
    category: PlacedStructureRecord['category'] = 'social_hub',
  ): PlacedStructureRecord => ({
    id,
    realWorldName: id,
    category,
    seatingMode: 'terrain',
    group: { position: { x, y, z } } as unknown as PlacedStructureRecord['group'],
    worldX: x,
    worldY: y,
    worldZ: z,
    yawRad: 0,
    footprintM: [12, 12],
    skirtDepthM: 2,
  })

  const lm = world.landmarks
  const [unityMillX, unityMillY, unityMillZ] = getUnityWatermillPoseRH()
  return [
    mk('powerhouse_342mw', lm.powerhouse.x, lm.powerhouse.y, lm.powerhouse.z, 'hydro_engineering'),
    mk(
      'substation_220kv',
      lm.substation_220kv.x,
      lm.substation_220kv.y,
      lm.substation_220kv.z,
      'infrastructure',
    ),
    mk('la_ca_quan_cafe', lm.la_ca_quan_cafe.x, lm.la_ca_quan_cafe.y, lm.la_ca_quan_cafe.z),
    mk('na_hang_camping', lm.na_hang_camping.x, lm.na_hang_camping.y, lm.na_hang_camping.z),
    mk(
      'tay_waterwheel_se_cafe',
      lm.la_ca_quan_cafe.x - 14,
      world.TAILRACE_WATER_Y,
      lm.la_ca_quan_cafe.z - 8,
    ),
    // Exact RH mirror of `coupled_mechanics.json` `worldPlacements.unity_lh`
    mk('tay_watermill_forge', unityMillX, unityMillY, unityMillZ, 'vernacular_homestead'),
    mk('tho_cam_brocade_workshop', -598, world.getTerrainHeight(-598, 274), 274, 'vernacular_homestead'),
    mk('ruou_men_la_distillery_hero', -584, world.getTerrainHeight(-584, 254), 254, 'vernacular_homestead'),
    mk('shan_tuyet_ancient_tea_grove', -576, world.getTerrainHeight(-576, 236), 236, 'vernacular_homestead'),
    mk('cay_neu_tay_village_plaza', -604, world.getTerrainHeight(-604, 253), 253, 'social_hub'),
    mk('dao_festival_bell_drum', -622, world.getTerrainHeight(-622, 246), 246, 'social_hub'),
    mk('forest_bees_tea_terrace', -572, world.getTerrainHeight(-572, 271), 271, 'natural_feature'),
  ]
}

function buildEmptyKineticEntities(): KineticAcousticEntities {
  return {
    boats: [],
    scooters: [],
    soaringBirds: [],
    wadingEgrets: [],
    buffaloes: [],
    dogs: [],
    chickenFlocks: [],
    duckFlocks: [],
    fishSchools: [],
  }
}

export function installUnityWebAudioBridge(
  opts?: InstallUnityWebAudioBridgeOptions,
): UnityWebAudioBridgeHandle {
  const bWin = getBridgeWindow()
  if (bWin?.__freeGuyWebAudioEngine) {
    try {
      bWin.__freeGuyWebAudioEngine.dispose()
    } catch {
      // Ignore cleanup failures on prior bridge instance
    }
    bWin.__freeGuyWebAudioEngine = null
  }

  const isCaptureMode = Boolean(opts?.isCaptureMode) || detectCaptureQueryFlag()
  const hasAudioCtor =
    Boolean(opts?.createEngine) ||
    Boolean(opts?.createAudioContext) ||
    hasBrowserAudioContextCtor()

  // Defer building the 257x257 JS world heightfield + spatial audio graph until audio is actually unlocked
  // (or immediately when unit tests supply createEngine/createAudioContext/world/blueprint).
  let engine: NaHangSpatialAudioEngine | null = null
  const ensureEngineCreated = (): NaHangSpatialAudioEngine | null => {
    if (engine) return engine
    if (disposed || !hasAudioCtor) return null
    const { world, placedStructures, spillwayProfileSpec, kineticEntities } =
      createAudioSceneAdapters(opts?.world, opts?.blueprint)
    engine = (opts?.createEngine ?? createNaHangSpatialAudioEngine)({
      world,
      placedStructures,
      spillwayProfileSpec,
      kineticEntities,
      getAvatars: () => [],
      isCaptureMode,
      createAudioContext: opts?.createAudioContext,
      assetBankOptions: opts?.assetBankOptions,
      onStateChange: opts?.onStateChange,
    })
    return engine
  }

  // Plain zero-GC listener pose struct (no `THREE.PerspectiveCamera` -> keeps `three` out of Unity bundle)
  const listenerPos = { x: -295, y: 202, z: 342 }
  const listenerUp = { x: 0, y: 1, z: 0 }
  let rhX = -295
  let rhY = 202
  let rhZ = 342
  let rhFx = 0
  let rhFy = 0
  let rhFz = -1
  {
    const dx = 44 - rhX
    const dy = 68 - rhY
    const dz = -32 - rhZ
    const dLen = Math.hypot(dx, dy, dz) || 1
    rhFx = dx / dLen
    rhFy = dy / dLen
    rhFz = dz / dLen
  }
  const listenerCamera: AudioListenerCameraLike = {
    position: listenerPos,
    up: listenerUp,
    getWorldDirection(target) {
      target.set(rhFx, rhFy, rhFz)
      return target
    },
  }

  const playerScratch: PlayerAudioFrameState = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    isMoving: false,
    isRunning: false,
  }

  const coupledSnap: NaHangCoupledMechanicsSnapshot = {
    millSluiceTarget01: 0.85,
    sluiceGateLift01: 0.85,
    flumeFlowAtWheel01: 0.85,
    damGateTarget01: 0.85,
    damGateLift01: 0.85,
    spillwayDischarge01: 0.85,
    cutawayTarget01: 0,
    cutawayAmount01: 0,
    wheelOmegaRadS: 2.08,
    wheelRpm: (2.08 * 60) / (Math.PI * 2),
    wheelAngleRad: 0,
    turbineOmegaRadS: 12.5,
    turbineRpm: (12.5 * 60) / (Math.PI * 2),
    turbineAngleRad: 0,
    riverWheelSpeedFactor: 1.0,
    mainShaftAngleRad: 0,
    crownGearAngleRad: 0,
    sawPinionAngleRad: 0,
    bellowsShaftAngleRad: 0,
    camShaftAngleRad: 0,
    sawCrankPinX: 0,
    sawCrankPinY: SAW_CRANK_RADIUS_M,
    sawCrossheadY: SAW_CRANK_RADIUS_M + SAW_ROD_LENGTH_M,
    sawRodTiltRad: 0,
    sawIsCuttingDownstroke: false,
    logCarriageAdvanceM: 0.18,
    sawdustIntensity01: 0,
    bellowsLeftCompression01: 0.5,
    bellowsRightCompression01: 0.5,
    bellowsAirflow01: 0.65,
    hearthGlow01: 0.72,
    hearthTempCelsius: 980,
    hammerAngleRad: 0,
    hammerAngularVelRadS: 0,
    hammerIsFreeFalling: false,
    billetGlow01: 0.72,
    anvilImpactVelocity: 0,
    anvilImpactCount: 0,
    bellowsBreathTrigger: false,
    sawBiteTrigger: false,
  }

  let disposed = false
  let rawMode: string = isCaptureMode ? 'muted' : 'auto'
  let unlockedFlag = false
  let unlockRequested = false
  let headlessMode = false
  let diurnal: DiurnalPresetId = 'day'
  let weather: NaHangWeatherId = 'clear'
  let rainIntensity = 0.0
  let windStrength = 0.42
  let spillwayFlowRate = 0.85
  let submergedState = false
  let lastHammerStrikeCount = -1
  let wheelPhaseRad = 0
  let lastSawStrokeIdx = 0
  let lastBellowsIdx = 0

  let elapsedSec = 0
  let lastWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
  let lastPumpFlushMs = 0
  // Cap 120-240 Hz displays at <= 60 Hz here while NaHangSpatialAudioEngine's 31ms accumulator
  // throttles heavy acoustic raycasting/DSP modulation to ~30 Hz (and 3x sync flushes stay eliminated).
  const MIN_PUMP_INTERVAL_MS = 15
  let rafId: number | null = null
  let headlessIntervalId: number | null = null

  // Instantiate immediately only when tests inject an explicit engine/AudioContext/world
  if (
    hasAudioCtor &&
    (Boolean(opts?.createEngine) ||
      Boolean(opts?.createAudioContext) ||
      Boolean(opts?.world) ||
      Boolean(opts?.blueprint))
  ) {
    ensureEngineCreated()
  }

  const applyModeToEngine = (nextMode: string): void => {
    const normalized = (nextMode || 'auto').trim().toLowerCase()
    rawMode = isCaptureMode ? 'muted' : normalized || 'auto'
    if (isCaptureMode || rawMode === 'muted' || rawMode === 'off') {
      engine?.setMuted(true)
      return
    }
    const eng = ensureEngineCreated()
    if (!eng) return
    const targetScoreMode: NaHangMusicMode =
      rawMode === 'hat_then_dan_tinh'
        ? 'hat_then_dan_tinh'
        : rawMode === 'signature_theme'
          ? 'signature_theme'
          : 'auto_diurnal'
    eng.setMusicMode(targetScoreMode)
    eng.setMuted(false)
  }

  const flushFrame = (forcedDtSec?: number): void => {
    if (disposed || !engine) return
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const wallDt = Math.max(0.001, Math.min(0.1, (nowMs - lastWallMs) / 1000))
    lastWallMs = nowMs
    const dt = forcedDtSec !== undefined ? forcedDtSec : wallDt
    elapsedSec += dt

    if (coupledSnap.wheelOmegaRadS > 0.05) {
      wheelPhaseRad += coupledSnap.wheelOmegaRadS * dt
      const sawStep = (Math.PI * 2) / (CROWN_GEAR_TEETH / SAW_PINION_TEETH)
      const curSawIdx = Math.floor(wheelPhaseRad / sawStep)
      if (curSawIdx > lastSawStrokeIdx) {
        lastSawStrokeIdx = curSawIdx
        coupledSnap.sawBiteTrigger = true
      }
      const belStep = (Math.PI * 2) / (CROWN_GEAR_TEETH / BELLOWS_GEAR_TEETH)
      const curBelIdx = Math.floor(wheelPhaseRad / belStep)
      if (curBelIdx > lastBellowsIdx) {
        lastBellowsIdx = curBelIdx
        coupledSnap.bellowsBreathTrigger = true
      }
      coupledSnap.wheelAngleRad = wheelPhaseRad
      coupledSnap.mainShaftAngleRad = wheelPhaseRad
      coupledSnap.crownGearAngleRad = wheelPhaseRad
      coupledSnap.sawPinionAngleRad = wheelPhaseRad * (CROWN_GEAR_TEETH / SAW_PINION_TEETH)
      coupledSnap.bellowsShaftAngleRad = wheelPhaseRad * (CROWN_GEAR_TEETH / BELLOWS_GEAR_TEETH)
      coupledSnap.camShaftAngleRad = wheelPhaseRad * (CROWN_GEAR_TEETH / CAM_GEAR_TEETH)
    }

    engine.update({
      dt,
      elapsedSec,
      camera: listenerCamera,
      diurnal,
      nocturnalFactor: resolveNocturnalFactor(diurnal),
      weather,
      windStrength,
      windDirX: 0.82,
      windDirZ: 0.57,
      rainIntensity,
      spillwayFlowRate,
      player: playerScratch,
      coupledMechanics: coupledSnap,
    })

    // Clear one-frame pulse triggers immediately after engine consumption
    coupledSnap.anvilImpactVelocity = 0
    coupledSnap.sawBiteTrigger = false
    coupledSnap.bellowsBreathTrigger = false
  }

  const isAudioActive = (): boolean => {
    if (disposed || isCaptureMode || !engine) return false
    if (typeof engine.isRunningAndUnmuted === 'function') {
      return engine.isRunningAndUnmuted(unlockedFlag)
    }
    const mixer = engine.getMixerState()
    return Boolean(mixer.unlocked || unlockedFlag) && !mixer.muted
  }

  const stopRafLoop = (): void => {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId)
    }
    rafId = null
  }

  const stopBackgroundInterval = (): void => {
    if (headlessIntervalId !== null && typeof window !== 'undefined') {
      window.clearInterval(headlessIntervalId)
    }
    headlessIntervalId = null
  }

  const shouldUseBackgroundTimer = (): boolean =>
    headlessMode || (typeof document !== 'undefined' && Boolean(document.hidden))

  const pumpBackgroundTick = (): void => {
    if (disposed) return
    if (isAudioActive()) {
      flushFrame()
    }
  }

  const pumpLoop = (nowMs?: number): void => {
    if (disposed || shouldUseBackgroundTimer()) {
      rafId = null
      if (!disposed) {
        ensureLoopRunning()
      }
      return
    }
    if (isAudioActive()) {
      const ts =
        typeof nowMs === 'number'
          ? nowMs
          : typeof performance !== 'undefined'
            ? performance.now()
            : Date.now()
      if (ts - lastPumpFlushMs >= MIN_PUMP_INTERVAL_MS || coupledSnap.anvilImpactVelocity > 0) {
        lastPumpFlushMs = ts
        flushFrame()
      }
    }
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(pumpLoop)
    } else {
      rafId = null
    }
  }

  const ensureLoopRunning = (): void => {
    if (disposed || opts?.disableAutoLoop || isCaptureMode || !engine) {
      stopRafLoop()
      stopBackgroundInterval()
      return
    }
    const mixer = engine.getMixerState()
    const canPump = !mixer.muted && (unlockRequested || mixer.unlocked || unlockedFlag)
    if (!canPump) {
      stopRafLoop()
      stopBackgroundInterval()
      return
    }

    if (shouldUseBackgroundTimer()) {
      stopRafLoop()
      if (headlessIntervalId === null && typeof window !== 'undefined') {
        headlessIntervalId = window.setInterval(pumpBackgroundTick, 100)
      }
      return
    }

    stopBackgroundInterval()
    if (rafId === null && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(pumpLoop)
    }
  }

  const onVisibilityChange = (): void => {
    ensureLoopRunning()
  }

  if (typeof document !== 'undefined' && !opts?.disableAutoLoop && !isCaptureMode) {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  const handle: UnityWebAudioBridgeHandle = {
    unlock: () => {
      if (disposed || isCaptureMode) {
        unlockedFlag = false
        return false
      }
      const eng = ensureEngineCreated()
      if (!eng) {
        unlockedFlag = false
        return false
      }
      applyModeToEngine(rawMode)
      unlockRequested = true
      void eng.unlock().then((ok) => {
        if (!disposed && ok) {
          unlockedFlag = true
          ensureLoopRunning()
        }
      })
      const mixer = eng.getMixerState()
      unlockedFlag = mixer.unlocked
      if (!mixer.muted) {
        ensureLoopRunning()
        flushFrame(0.035)
      }
      return unlockedFlag
    },

    setMode: (nextMode: string) => {
      if (disposed) return
      applyModeToEngine(nextMode)
      if (!isCaptureMode && rawMode !== 'muted' && rawMode !== 'off' && (unlockedFlag || unlockRequested)) {
        ensureLoopRunning()
        if (opts?.disableAutoLoop) {
          flushFrame(0.035)
        }
      } else {
        ensureLoopRunning()
      }
    },

    setHeadless: (nextHeadless: boolean) => {
      if (disposed) return
      headlessMode = Boolean(nextHeadless) && !isCaptureMode
      ensureLoopRunning()
    },

    isHeadless: () => headlessMode,

    getMode: () => rawMode,

    isUnlocked: () => {
      if (disposed || isCaptureMode || !engine) return false
      return engine.getMixerState().unlocked || unlockedFlag
    },

    updateParams: (
      spillway01: number,
      wind01: number,
      submerged: boolean,
      diurnalCode: number,
    ) => {
      if (disposed) return
      spillwayFlowRate = clamp01(Number.isFinite(spillway01) ? spillway01 : 0.85)
      windStrength = clamp01(Number.isFinite(wind01) ? wind01 : 0.42)
      const nextSubmerged = Boolean(submerged)
      if (nextSubmerged !== submergedState && engine) {
        submergedState = nextSubmerged
        engine.setSpatialVolume(submergedState ? 0.28 : 0.92)
        engine.setMusicVolume(submergedState ? 0.34 : 0.68)
      } else {
        submergedState = nextSubmerged
      }
      if (Number.isFinite(diurnalCode) && diurnalCode >= 0) {
        diurnal = diurnalCodeToPreset(diurnalCode)
      }
      coupledSnap.damGateTarget01 = spillwayFlowRate
      coupledSnap.damGateLift01 = spillwayFlowRate
      coupledSnap.spillwayDischarge01 = spillwayFlowRate
      coupledSnap.riverWheelSpeedFactor = 0.72 + 0.52 * spillwayFlowRate
      coupledSnap.turbineOmegaRadS = 12.5 * (0.45 + 0.55 * spillwayFlowRate)
      coupledSnap.turbineRpm = (coupledSnap.turbineOmegaRadS * 60) / (Math.PI * 2)
      if (opts?.disableAutoLoop) {
        flushFrame(0.035)
      }
    },

    updateWorkshop: (
      _proximity01: number,
      sluice01: number,
      wheelSpeed01: number,
      hammerStrikeCount: number,
      cutawayOpen: boolean,
    ) => {
      if (disposed) return
      const cleanSluice = clamp01(Number.isFinite(sluice01) ? sluice01 : 0)
      const cleanWheel = clamp01(Number.isFinite(wheelSpeed01) ? wheelSpeed01 : 0)
      const cutawayVal = cutawayOpen ? 1 : 0

      coupledSnap.millSluiceTarget01 = cleanSluice
      coupledSnap.sluiceGateLift01 = cleanSluice
      coupledSnap.flumeFlowAtWheel01 = cleanSluice
      coupledSnap.cutawayTarget01 = cutawayVal
      coupledSnap.cutawayAmount01 = cutawayVal
      coupledSnap.wheelOmegaRadS =
        cleanSluice <= 0.001 && cleanWheel <= 0.012 ? 0 : cleanWheel * 2.45
      coupledSnap.wheelRpm = (coupledSnap.wheelOmegaRadS * 60) / (Math.PI * 2)
      coupledSnap.bellowsAirflow01 = cleanWheel * 0.85
      coupledSnap.hearthGlow01 = cleanSluice > 0.02 ? 0.16 + 0.72 * cleanWheel : 0.14
      coupledSnap.hearthTempCelsius = Math.round(480 + coupledSnap.hearthGlow01 * 700)

      if (typeof hammerStrikeCount === 'number' && hammerStrikeCount >= 0) {
        if (
          lastHammerStrikeCount >= 0 &&
          hammerStrikeCount > lastHammerStrikeCount &&
          coupledSnap.wheelOmegaRadS > 0.02 &&
          (cleanSluice > 0.001 || cleanWheel > 0.04)
        ) {
          coupledSnap.anvilImpactVelocity = 2.4 + 0.8 * cleanWheel
          coupledSnap.anvilImpactCount += 1
        }
        lastHammerStrikeCount = hammerStrikeCount
      }

      if (opts?.disableAutoLoop) {
        flushFrame(0.035)
      }
    },

    updateListenerPose: (
      px: number,
      py: number,
      pz: number,
      fx: number,
      fy: number,
      fz: number,
      weatherCode: number,
      rain01: number,
    ) => {
      if (disposed) return
      const rh = unityLhToThreeRhPose(px, py, pz, fx, fy, fz)
      rhX = rh.x
      rhY = rh.y
      rhZ = rh.z
      rhFx = rh.forwardX
      rhFy = rh.forwardY
      rhFz = rh.forwardZ

      listenerPos.x = rhX
      listenerPos.y = rhY
      listenerPos.z = rhZ
      if (Math.abs(rhFy) > 0.995) {
        listenerUp.x = 0
        listenerUp.y = 0
        listenerUp.z = -1
      } else {
        listenerUp.x = 0
        listenerUp.y = 1
        listenerUp.z = 0
      }

      weather = weatherCodeToId(weatherCode)
      rainIntensity = clamp01(Number.isFinite(rain01) ? rain01 : 0)

      if (opts?.disableAutoLoop) {
        flushFrame(0.035)
      }
    },

    dispose: () => {
      if (disposed) return
      disposed = true
      unlockedFlag = false
      unlockRequested = false
      if (typeof document !== 'undefined' && !opts?.disableAutoLoop && !isCaptureMode) {
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
      stopRafLoop()
      stopBackgroundInterval()
      engine?.dispose()
      const curWin = getBridgeWindow()
      if (curWin && curWin.__freeGuyWebAudioEngine === handle) {
        curWin.__freeGuyWebAudioEngine = null
      }
    },

    getDiagnostics: () => engine?.getDiagnostics() ?? null,
    getMixerState: () => engine?.getMixerState() ?? null,
    getLastListenerPoseRH: () => ({
      x: rhX,
      y: rhY,
      z: rhZ,
      forwardX: rhFx,
      forwardY: rhFy,
      forwardZ: rhFz,
    }),
    getWeatherState: () => ({ weather, rainIntensity, diurnal }),
  }

  if (bWin) {
    bWin.__freeGuyWebAudioEngine = handle
    bWin.__freeGuyEnsureWebAudio = () => handle

    // Replay any pending state recorded by FreeGuyWebBridge.jslib prior to bridge installation
    if (bWin.__freeGuyPendingMusicMode) {
      applyModeToEngine(bWin.__freeGuyPendingMusicMode)
    }
    if (bWin.__freeGuyPendingSoundscape) {
      const s = bWin.__freeGuyPendingSoundscape
      handle.updateParams(s.spillway01, s.wind01, s.submerged, s.diurnalCode)
    }
    if (bWin.__freeGuyPendingListenerPose) {
      const lp = bWin.__freeGuyPendingListenerPose
      handle.updateListenerPose?.(
        lp.px,
        lp.py,
        lp.pz,
        lp.fx,
        lp.fy,
        lp.fz,
        lp.weatherCode,
        lp.rain01,
      )
    }
    if (bWin.__freeGuyPendingWorkshop) {
      const ws = bWin.__freeGuyPendingWorkshop
      handle.updateWorkshop?.(
        ws.proximity01,
        ws.sluice01,
        ws.wheelSpeed01,
        ws.hammerStrikeCount,
        ws.cutawayOpen,
      )
    }
    if (bWin.__freeGuyPendingAudioUnlock && !isCaptureMode) {
      handle.unlock()
    }
  }

  return handle
}
