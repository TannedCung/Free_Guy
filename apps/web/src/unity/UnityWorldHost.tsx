import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import cameraPresetsJson from '@regions/na_hang/camera_presets.json' with { type: 'json' }
import {
  CAMERA_PRESET_BUTTONS,
  CRAFT_STATION_METAS,
  DEFAULT_NA_HANG_ROSTER,
  DIURNAL_PRESETS,
  SIM_PACE_BUTTONS,
  WEATHER_PRESETS,
  findCraftStationMeta,
  type CinematicShotSpec,
  type CraftStationMeta,
  type CraftTourStationId,
  type DiurnalPresetId,
  type FreeGuyPendingListenerPoseState,
  type FreeGuyPendingSoundscapeState,
  type FreeGuyPendingWorkshopState,
  type FreeGuyWebAudioHandle,
  type NaHangPresetId,
  type NaHangWeatherId,
  type RenderQualityTier,
  type SelectedUnityVillager,
  type SimulationPaceMultiplier,
  type UnityGraphicsApiKind,
  type UnityMusicMode,
  type UnitySimRosterEntry,
  type UnityVillagerBubble,
  type World3DCanvasProps,
} from '../world_shared/contracts'
import { WorldHudShell } from '../world_shared/WorldHudShell'
import { apiFetch } from '../api/client'
import {
  buildV2SimulationWsUrl,
  UNITY_ADDRESSABLES_URL,
  UNITY_BUILD_BASE_URL,
} from '../config/env'
import {
  installUnityWebAudioBridge,
  type UnityWebAudioBridgeHandle,
} from '../world_shared/unityWebAudioBridge'
import {
  AUTO_ADAPTIVE_BALANCED_SUBSCALE_FPS,
  AUTO_DOWNGRADE_BALANCED_TO_FAST_FPS,
  AUTO_IGPU_SUBSCALE_FPS,
  AUTO_TARGET_FPS,
  computeTargetPixelRatio,
} from '../utils/renderQuality'
import { UnityOverlayBubbles, UnityTelemetrySync } from './UnityOverlayBubbles'
import { createUnityLiveStore, formatUnityTelemetryText } from './unityLiveStore'

export type {
  CraftStationMeta,
  CraftTourStationId,
  SelectedUnityVillager,
  SimulationPaceMultiplier,
  UnityGraphicsApiKind,
  UnityMusicMode,
  UnitySimRosterEntry,
  UnityVillagerBubble,
}

export interface UnityInstanceHandle {
  SendMessage(gameObjectName: string, methodName: string, value?: string | number): void
  Quit(): Promise<void>
}

interface UnityInstanceConfig {
  dataUrl: string
  frameworkUrl: string
  codeUrl: string
  streamingAssetsUrl?: string
  companyName?: string
  productName?: string
  productVersion?: string
  devicePixelRatio?: number
}

declare global {
  interface Window {
    createUnityInstance?: (
      canvas: HTMLCanvasElement,
      config: UnityInstanceConfig,
      onProgress?: (progress: number) => void,
    ) => Promise<UnityInstanceHandle>
    __freeGuyUnityInstance?: UnityInstanceHandle | null
    __freeGuyEnsureWebAudio?: () => FreeGuyWebAudioHandle
    __freeGuyWebAudioEngine?: FreeGuyWebAudioHandle | null
    __freeGuyPendingMusicMode?: string
    __freeGuyPendingAudioUnlock?: boolean
    __freeGuyPendingWorkshop?: FreeGuyPendingWorkshopState
    __freeGuyPendingSoundscape?: FreeGuyPendingSoundscapeState
    __freeGuyPendingListenerPose?: FreeGuyPendingListenerPoseState
  }
}

interface UnityCustomEventDetail {
  type: string
  payload: Record<string, unknown>
}

const UNITY_LOADER_URL = `${UNITY_BUILD_BASE_URL}/FreeGuyWeb.loader.js?v=2.11.0`

const CINEMATIC_REEL_SHOTS: ReadonlyArray<CinematicShotSpec> = (
  (cameraPresetsJson as { cinematicReelShots?: unknown[] }).cinematicReelShots ?? []
).map((raw) => {
  const s = raw as Record<string, unknown>
  const vec3 = (v: unknown): readonly [number, number, number] => {
    const arr = Array.isArray(v) ? v : [0, 0, 0]
    return [Number(arr[0] ?? 0), Number(arr[1] ?? 0), Number(arr[2] ?? 0)]
  }
  return {
    id: String(s.id ?? ''),
    title: String(s.title ?? ''),
    subtitle: String(s.subtitle ?? ''),
    corner: String(s.corner ?? ''),
    shotType: String(s.shotType ?? ''),
    posStart: vec3(s.posStart),
    posEnd: vec3(s.posEnd),
    targetStart: vec3(s.targetStart),
    targetEnd: vec3(s.targetEnd),
    fovDeg: Number(s.fovDeg ?? 36),
    durationSec: Number(s.durationSec ?? 5),
    dofFocusM: Number(s.dofFocusM ?? 12),
    dofAperture: Number(s.dofAperture ?? 3.2),
    diurnal: String(s.diurnal ?? 'day'),
    stationId: s.stationId ? String(s.stationId) : null,
    focusPersonaId: s.focusPersonaId ? String(s.focusPersonaId) : null,
  }
})

function normalizeCinemaParam(raw: string | null | undefined): boolean | null {
  if (raw === null || raw === undefined || raw.trim() === '') return null
  const trimmed = raw.trim().toLowerCase()
  if (trimmed === '1' || trimmed === 'true' || trimmed === 'on') return true
  if (trimmed === '0' || trimmed === 'false' || trimmed === 'off') return false
  return null
}

function normalizeShotParam(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw.trim() === '') return null
  const parsed = Number(raw.trim())
  if (!Number.isFinite(parsed) || CINEMATIC_REEL_SHOTS.length === 0) return null
  const idx = Math.trunc(parsed)
  return Math.max(0, Math.min(CINEMATIC_REEL_SHOTS.length - 1, idx))
}

function normalizePresetParam(raw: string | null | undefined): NaHangPresetId | null {
  if (!raw) return null
  const trimmed = raw.trim().toLowerCase()
  const byIdOrKey = CAMERA_PRESET_BUTTONS.find(
    (p) => p.id === trimmed || p.key === trimmed,
  )
  return byIdOrKey ? byIdOrKey.id : null
}

function normalizeDiurnalParam(raw: string | null | undefined): DiurnalPresetId | null {
  if (!raw) return null
  const trimmed = raw.trim().toLowerCase()
  if (trimmed === 'sunset') return 'golden_sunset'
  const match = DIURNAL_PRESETS.find((d) => d.id === trimmed)
  return match ? match.id : null
}

function normalizeWeatherParam(raw: string | null | undefined): NaHangWeatherId | null {
  if (!raw) return null
  const trimmed = raw.trim().toLowerCase()
  const aliases: Record<string, NaHangWeatherId> = {
    breeze: 'sunny_breeze',
    mist: 'morning_valley_mist',
    rainbow: 'sun_shower_rainbow',
    rain: 'tropical_rain',
    storm: 'monsoon_storm',
  }
  if (trimmed in aliases) return aliases[trimmed]
  const match = WEATHER_PRESETS.find((w) => w.id === trimmed)
  return match ? match.id : null
}

function normalizeCutawayParam(raw: boolean | string | null | undefined): boolean | null {
  if (typeof raw === 'boolean') return raw
  if (raw === null || raw === undefined) return null
  const trimmed = String(raw).trim().toLowerCase()
  if (trimmed === '1' || trimmed === 'true' || trimmed === 'open' || trimmed === 'on') return true
  if (trimmed === '0' || trimmed === 'false' || trimmed === 'closed' || trimmed === 'off') return false
  return null
}

function normalizeSluiceParam(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim())
  if (!Number.isFinite(num)) return null
  const ratio = num > 1.001 && num <= 100 ? num / 100 : num
  return Math.max(0, Math.min(1, ratio))
}

const CRAFT_TOUR_STATIONS: ReadonlyArray<CraftStationMeta> = [
  ...CRAFT_STATION_METAS,
  {
    id: 'dam_intake_spillway' as CraftTourStationId,
    shortLabel: 'Dam Intake & Spillway',
    personaId: 'ky_su_minh',
    name: 'Kỹ Sư Minh',
    occupation: 'Kỹ sư Vận hành Đập & Tràn Xả Lũ',
    ethnicGroup: 'EVN Tuyên Quang',
    stationName: 'Đập Dâng Cửa Nhận Nước & Tràn Mũi Phun 4 Khoang',
    activity:
      'Inspecting 6-buttress gravity intake headwall, 8 deep sluices & parabolic ski-jump trajectory jet',
    pronunciatio: '🌊',
    utterance:
      'Tràn xả lũ mũi phun phóng vòm nước trắng xóa ra xa 34 mét xuống bể tiêu năng!',
    heritageNote:
      'Smooth-walled 4-bay / 8-deep-sluice WES ogee spillway and 6-buttress reinforced-concrete gravity intake dam.',
    acousticCue: 'Roaring parabolic ski-jump cascade & 64-puff plunge cauldron mist',
  },
  {
    id: 'dam_crest_emblem' as CraftTourStationId,
    shortLabel: 'CFRD Crest & Emblem',
    personaId: 'ky_su_minh',
    name: 'Kỹ Sư Minh',
    occupation: 'Kỹ sư Quan trắc Thân Đập Đá Đổ Bản Mặt',
    ethnicGroup: 'EVN Tuyên Quang',
    stationName: 'Đập Đá Đổ Bản Mặt Bê Tông — THỦY ĐIỆN TUYÊN QUANG',
    activity:
      'Surveying quarry-granite 3D boulder riprap tiers, white berm gutters & framed slope emblem',
    pronunciatio: '🏔️',
    utterance:
      'Mái đập đá đổ granit xám bạc vững chãi giữ trọn mặt hồ Na Hang xanh ngọc!',
    heritageNote:
      '718m-long concrete-faced quarry-granite rockfill dam (CFRD) with 3 drainage berms and monumental slope emblem.',
    acousticCue: 'Reservoir breeze across 96.5m crest parapet & distant valley echoes',
  },
]

function findTourStationMeta(
  stationId: CraftTourStationId | string | null | undefined,
): CraftStationMeta | null {
  if (!stationId) return null
  return CRAFT_TOUR_STATIONS.find((s) => s.id === stationId) ?? findCraftStationMeta(stationId)
}

function normalizeStationParam(raw: string | null | undefined): CraftTourStationId | null {
  if (!raw) return null
  const trimmed = raw.trim().toLowerCase().replace(/:immediate$/, '')
  const aliases: Record<string, CraftTourStationId> = {
    sawmill: 'watermill_sawmill',
    watermill: 'watermill_sawmill',
    watermill_forge: 'watermill_sawmill',
    sawmill_cutaway: 'watermill_sawmill',
    watermill_sawmill: 'watermill_sawmill',
    powerhouse: 'powerhouse_rotors',
    turbines: 'powerhouse_rotors',
    powerhouse_cutaway: 'powerhouse_rotors',
    powerhouse_rotors: 'powerhouse_rotors',
    brocade: 'artisan_brocade',
    artisan_tho_cam: 'artisan_brocade',
    artisan_brocade: 'artisan_brocade',
    distillery: 'artisan_distillery',
    artisan_ruou_men_la: 'artisan_distillery',
    artisan_distillery: 'artisan_distillery',
    tea: 'artisan_tea',
    artisan_shan_tea: 'artisan_tea',
    artisan_tea: 'artisan_tea',
    dao: 'artisan_dao_ritual',
    artisan_dao_drummer: 'artisan_dao_ritual',
    artisan_dao_ritual: 'artisan_dao_ritual',
    hat_then: 'artisan_hat_then',
    artisan_hat_then: 'artisan_hat_then',
    blacksmith: 'artisan_blacksmith',
    forge_anvil: 'artisan_blacksmith',
    artisan_blacksmith: 'artisan_blacksmith',
    cafe_waterwheel: 'cafe_waterwheel',
    con_nuoc_cafe: 'cafe_waterwheel',
    la_ca_quan_waterwheel: 'cafe_waterwheel',
    wildflower_meadow: 'wildflower_meadow',
    firefly_meadow: 'wildflower_meadow',
    dam_intake_spillway: 'dam_intake_spillway' as CraftTourStationId,
    dam_intake: 'dam_intake_spillway' as CraftTourStationId,
    spillway_ski_jump: 'dam_intake_spillway' as CraftTourStationId,
    dam_crest_emblem: 'dam_crest_emblem' as CraftTourStationId,
    dam_crest: 'dam_crest_emblem' as CraftTourStationId,
    dam_emblem: 'dam_crest_emblem' as CraftTourStationId,
  }
  return aliases[trimmed] ?? null
}

function buildSelectedFromStationMeta(meta: CraftStationMeta): SelectedUnityVillager {
  return {
    id: meta.personaId,
    name: meta.name,
    occupation: meta.occupation,
    activity: meta.activity,
    pronunciatio: meta.pronunciatio,
    utterance: meta.utterance,
    ethnicGroup: meta.ethnicGroup,
    stationId: meta.id,
    stationName: meta.stationName,
    heritageNote: meta.heritageNote,
    acousticCue: meta.acousticCue,
    isArtisan: true,
  }
}

function normalizeSimSpeedParam(raw: number | string | null | undefined): SimulationPaceMultiplier | null {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null
  const cleaned = String(raw).trim().toLowerCase().replace(/x$/, '')
  if (cleaned === '0' || cleaned === 'pause' || cleaned === 'paused') return 0
  if (cleaned === '1' || cleaned === 'normal') return 1
  if (cleaned === '2' || cleaned === 'fast') return 2
  const num = Number(cleaned)
  if (!Number.isFinite(num)) return null
  if (num <= 0.01) return 0
  if (num >= 1.5) return 2
  return 1
}

function parseVillagerBubbles(rawList: unknown): UnityVillagerBubble[] {
  if (!Array.isArray(rawList)) return []
  const out: UnityVillagerBubble[] = []
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const id = String(rec.id ?? rec.persona_id ?? '').trim()
    const nx = Number(rec.nx)
    const ny = Number(rec.ny)
    if (!id || !Number.isFinite(nx) || !Number.isFinite(ny)) continue
    out.push({
      id,
      name: String(rec.name ?? id),
      emoji: String(rec.emoji || '🌿'),
      activity: String(rec.activity ?? ''),
      utterance: String(rec.utterance ?? ''),
      chattingWith: String(rec.chattingWith ?? rec.chatting_with ?? ''),
      nx: Math.max(0.04, Math.min(0.96, nx)),
      ny: Math.max(0.06, Math.min(0.92, ny)),
      dist: Number(rec.dist ?? 50),
      isArtisan: Boolean(rec.isArtisan),
      isWhispered: Boolean(rec.isWhispered),
    })
  }
  return out
}

function simRosterShallowEqual(
  prev: ReadonlyArray<UnitySimRosterEntry>,
  next: ReadonlyArray<UnitySimRosterEntry>,
): boolean {
  if (prev === next) return true
  if (prev.length !== next.length) return false
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i]
    const b = next[i]
    if (
      a.id !== b.id ||
      a.name !== b.name ||
      a.role !== b.role ||
      a.emoji !== b.emoji ||
      a.activity !== b.activity ||
      a.utterance !== b.utterance ||
      a.chattingWith !== b.chattingWith ||
      a.stationId !== b.stationId ||
      a.isArtisan !== b.isArtisan
    ) {
      return false
    }
  }
  return true
}

function parseSimRosterEntries(rawList: unknown): UnitySimRosterEntry[] {
  if (!Array.isArray(rawList)) return []
  const out: UnitySimRosterEntry[] = []
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const id = String(rec.id ?? rec.persona_id ?? '').trim()
    if (!id) continue
    out.push({
      id,
      name: String(rec.name ?? id),
      role: String(rec.role ?? rec.occupation ?? 'Na Hang Villager'),
      emoji: String(rec.emoji || '🌿'),
      activity: String(rec.activity ?? ''),
      utterance: String(rec.utterance ?? ''),
      chattingWith: String(rec.chattingWith ?? rec.chatting_with ?? ''),
      stationId: String(rec.stationId ?? ''),
      isArtisan: Boolean(rec.isArtisan),
    })
  }
  return out
}

interface ParsedUrlBootParams {
  capture: boolean
  simHud: boolean
  simSpeed: SimulationPaceMultiplier | null
  preset: NaHangPresetId | null
  diurnal: DiurnalPresetId | null
  weather: NaHangWeatherId | null
  cutaway: boolean | null
  sluice: number | null
  station: CraftTourStationId | null
  cinema: boolean
  shot: number | null
}

function readUrlBootParams(
  propCapture?: boolean,
  propPreset?: string | null,
  propDiurnal?: string | null,
  propWeather?: string | null,
  propCutaway?: boolean | string | null,
  propSluice?: number | string | null,
  propStation?: string | null,
): ParsedUrlBootParams {
  const search = typeof window !== 'undefined' ? window.location.search : ''
  const params = new URLSearchParams(search)
  const rawSimHud = (params.get('simhud') || '').trim().toLowerCase()
  const parsedShot = normalizeShotParam(params.get('shot'))
  const parsedCinema = normalizeCinemaParam(params.get('cinema'))
  const cinema = parsedCinema !== null ? parsedCinema : parsedShot !== null
  return {
    capture: Boolean(propCapture) || params.get('capture') === '1',
    simHud: rawSimHud === '1' || rawSimHud === 'true',
    simSpeed: normalizeSimSpeedParam(params.get('speed')),
    preset: normalizePresetParam(propPreset ?? params.get('preset')),
    diurnal: normalizeDiurnalParam(propDiurnal ?? params.get('diurnal')),
    weather: normalizeWeatherParam(propWeather ?? params.get('weather')),
    cutaway: normalizeCutawayParam(propCutaway ?? params.get('cutaway')),
    sluice: normalizeSluiceParam(propSluice ?? params.get('sluice')),
    station: normalizeStationParam(propStation ?? params.get('station')),
    cinema,
    shot: parsedShot,
  }
}

function detectInitialGraphicsApi(): UnityGraphicsApiKind {
  if (typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean(navigator.gpu)) {
    return 'WebGPU'
  }
  return 'WebGL2'
}

function parseGraphicsApi(raw: unknown, fallback: UnityGraphicsApiKind): UnityGraphicsApiKind {
  if (typeof raw !== 'string') return fallback
  return raw.toLowerCase().includes('webgpu') ? 'WebGPU' : 'WebGL2'
}

function parseVillagerPayload(payload: Record<string, unknown>): SelectedUnityVillager | null {
  const rawId = payload.persona_id ?? payload.personaId ?? payload.id ?? payload.station_id ?? payload.stationId
  if (rawId === undefined || rawId === null || String(rawId).trim() === '') {
    return null
  }
  const id = String(rawId).trim()
  const rawTileX = payload.tile_x ?? payload.tileX
  const rawTileY = payload.tile_y ?? payload.tileY
  const heritageRaw = payload.heritage_note ?? payload.heritageNote
  const acousticRaw = payload.acoustic_cue ?? payload.acousticCue
  const ethnicRaw = payload.ethnic_group ?? payload.ethnicGroup
  const stationIdRaw = payload.station_id ?? payload.stationId
  const stationNameRaw = payload.station_name ?? payload.stationName
  const chattingRaw = payload.chatting_with ?? payload.chattingWith

  return {
    id,
    name: String(payload.name ?? payload.displayName ?? id),
    occupation: String(payload.occupation ?? payload.role ?? 'Na Hang Villager'),
    activity: String(
      payload.current_activity ?? payload.currentActivity ?? payload.activity ?? 'Exploring Na Hang valley',
    ),
    pronunciatio: String(payload.pronunciatio || '🌿'),
    utterance: String(payload.latest_utterance ?? payload.latestUtterance ?? payload.utterance ?? ''),
    chattingWith: chattingRaw ? String(chattingRaw) : undefined,
    tileX: typeof rawTileX === 'number' && Number.isFinite(rawTileX) ? rawTileX : undefined,
    tileY: typeof rawTileY === 'number' && Number.isFinite(rawTileY) ? rawTileY : undefined,
    ethnicGroup: ethnicRaw ? String(ethnicRaw) : undefined,
    stationId: stationIdRaw ? String(stationIdRaw) : undefined,
    stationName: stationNameRaw ? String(stationNameRaw) : undefined,
    heritageNote: heritageRaw ? String(heritageRaw) : undefined,
    acousticCue: acousticRaw ? String(acousticRaw) : undefined,
    isArtisan: Boolean(payload.is_artisan ?? Boolean(heritageRaw)),
  }
}

async function probeUnityBundleAvailable(): Promise<boolean> {
  try {
    const res = await fetch(UNITY_LOADER_URL, { method: 'HEAD', cache: 'no-store' })
    if (!res.ok) return false
    const contentType = (res.headers.get('content-type') || '').toLowerCase()
    // Guard against SPA index.html fallback when /unity-build is not populated yet
    if (contentType.includes('text/html')) return false
    return true
  } catch {
    return false
  }
}

function loadUnityScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window.createUnityInstance === 'function') {
      resolve()
      return
    }
    const existing = document.querySelector<HTMLScriptElement>(`script[data-unity-loader="${src}"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), {
        once: true,
      })
      return
    }
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.dataset.unityLoader = src
    script.onload = () => resolve()
    script.onerror = () => reject(new Error(`Failed to load Unity loader script: ${src}`))
    document.body.appendChild(script)
  })
}

export interface UnityWorldHostProps extends World3DCanvasProps {
  onSwitchToThree?: () => void
  captureMode?: boolean
  initialPreset?: NaHangPresetId | string | null
  initialDiurnal?: DiurnalPresetId | string | null
  initialWeather?: NaHangWeatherId | string | null
  initialCutaway?: boolean | string | null
  initialSluice?: number | string | null
  initialStation?: CraftTourStationId | string | null
  qualityTier?: RenderQualityTier
  onAutoDowngradeQuality?: () => void
}

export default function UnityWorldHost({
  className = 'w-full h-full',
  agents,
  dropMode = false,
  onMapClick,
  simId,
  isSimAdmin = false,
  externalControlRequest,
  onPlayerTileChange,
  onSwitchToThree,
  captureMode,
  initialPreset,
  initialDiurnal,
  initialWeather,
  initialCutaway,
  initialSluice,
  initialStation,
  qualityTier,
  onAutoDowngradeQuality,
  headless = false,
}: UnityWorldHostProps) {
  const hostRootRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const instanceRef = useRef<UnityInstanceHandle | null>(null)
  const installedBridgeRef = useRef<UnityWebAudioBridgeHandle | null>(null)
  const unityReadyPendingRef = useRef<boolean>(false)
  const unityReadyCompletedRef = useRef<boolean>(false)
  const qualityTierRef = useRef<RenderQualityTier>(qualityTier ?? 'balanced')
  const lastSentQualityTierRef = useRef<RenderQualityTier | null>(null)
  const telemetryTickCountRef = useRef<number>(0)
  const consecutiveLowFpsTicksRef = useRef<number>(0)
  const consecutiveSubscaleTicksRef = useRef<number>(0)
  const consecutiveIgpuSubscaleTicksRef = useRef<number>(0)
  const consecutiveRecoveryTicksRef = useRef<number>(0)
  const dynamicRenderScaleRef = useRef<number>(1.0)
  const autoDowngradeTriggeredRef = useRef<boolean>(false)
  const subscaledBalancedRef = useRef<boolean>(false)
  const onAutoDowngradeQualityRef = useRef<(() => void) | undefined>(onAutoDowngradeQuality)

  const [initialBoot] = useState<ParsedUrlBootParams>(() =>
    readUrlBootParams(
      captureMode,
      initialPreset,
      initialDiurnal,
      initialWeather,
      initialCutaway,
      initialSluice,
      initialStation,
    ),
  )
  const [isCaptureMode] = useState<boolean>(
    () => Boolean(captureMode) || readUrlBootParams(captureMode).capture,
  )
  const isSimHudMode = initialBoot.simHud
  const isCaptureModeRef = useRef<boolean>(isCaptureMode)
  const headlessRef = useRef<boolean>(Boolean(headless) && !isCaptureMode)
  const lastSentHeadlessRef = useRef<boolean>(false)
  const postHeadlessGraceTicksRef = useRef<number>(0)

  const [status, setStatus] = useState<'probing' | 'loading' | 'ready' | 'missing_bundle' | 'error'>(
    'probing',
  )
  const [loadProgress, setLoadProgress] = useState(0)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [diurnal, setDiurnal] = useState<DiurnalPresetId>(initialBoot.diurnal ?? 'day')
  const [weather, setWeather] = useState<NaHangWeatherId>(initialBoot.weather ?? 'clear')
  const [activePreset, setActivePreset] = useState<NaHangPresetId>(
    initialBoot.preset ?? 'overview',
  )
  const [cutawayOpen, setCutawayOpen] = useState<boolean>(initialBoot.cutaway ?? false)
  const [sluiceRatio, setSluiceRatio] = useState<number>(initialBoot.sluice ?? 0.85)
  const [activeStationId, setActiveStationId] = useState<CraftTourStationId | null>(
    initialBoot.station,
  )
  const [cinematicActive, setCinematicActive] = useState<boolean>(initialBoot.cinema)
  const [cinematicShotIndex, setCinematicShotIndex] = useState<number>(initialBoot.shot ?? 0)
  const cinematicActiveRef = useRef<boolean>(cinematicActive)
  const cinematicShotIndexRef = useRef<number>(cinematicShotIndex)
  const unityCinemaStateSyncedRef = useRef<boolean>(false)
  const [graphicsApi, setGraphicsApi] = useState<UnityGraphicsApiKind>(detectInitialGraphicsApi)
  const [musicMode, setMusicMode] = useState<UnityMusicMode>(isCaptureMode ? 'muted' : 'auto')
  const [audioUnlocked, setAudioUnlocked] = useState(false)
  const [selectedVillager, setSelectedVillager] = useState<SelectedUnityVillager | null>(() => {
    const bootMeta = findTourStationMeta(initialBoot.station)
    return bootMeta ? buildSelectedFromStationMeta(bootMeta) : null
  })
  const [controlledPersonaId, setControlledPersonaId] = useState<string | null>(null)
  const [followedPersonaId, setFollowedPersonaId] = useState<string | null>(null)
  const [simSpeed, setSimSpeed] = useState<SimulationPaceMultiplier>(initialBoot.simSpeed ?? 1)
  const simSpeedRef = useRef<SimulationPaceMultiplier>(simSpeed)
  const [simDrawerOpen, setSimDrawerOpen] = useState<boolean>(initialBoot.simHud && !initialBoot.cinema)
  const simDrawerOpenRef = useRef<boolean>(simDrawerOpen)
  const [simRoster, setSimRoster] = useState<UnitySimRosterEntry[]>(() => [...DEFAULT_NA_HANG_ROSTER])
  const latestSimRosterRef = useRef<UnitySimRosterEntry[]>(simRoster)
  const [activeChatCount, setActiveChatCount] = useState<number>(0)
  const activeChatCountRef = useRef<number>(0)
  const [whisperTargetId, setWhisperTargetId] = useState<string>('ba_luyen')
  const [whisperDraft, setWhisperDraft] = useState<string>('')
  const [liveStore] = useState(() =>
    createUnityLiveStore({
      fps: 60,
      agents: agents?.length || DEFAULT_NA_HANG_ROSTER.length,
      spatialVoices: 0,
    }),
  )

  const sendToBridge = useCallback((methodName: string, payload: string) => {
    if (instanceRef.current) {
      instanceRef.current.SendMessage('SimulationBridge', methodName, payload)
    }
  }, [])

  useEffect(() => {
    qualityTierRef.current = qualityTier ?? 'balanced'
    consecutiveLowFpsTicksRef.current = 0
    consecutiveSubscaleTicksRef.current = 0
    consecutiveIgpuSubscaleTicksRef.current = 0
    consecutiveRecoveryTicksRef.current = 0
    dynamicRenderScaleRef.current = 1.0
    autoDowngradeTriggeredRef.current = false
    subscaledBalancedRef.current = false
  }, [qualityTier])

  useEffect(() => {
    isCaptureModeRef.current = isCaptureMode
  }, [isCaptureMode])

  useEffect(() => {
    onAutoDowngradeQualityRef.current = onAutoDowngradeQuality
  }, [onAutoDowngradeQuality])

  useEffect(() => {
    cinematicActiveRef.current = cinematicActive
  }, [cinematicActive])

  useEffect(() => {
    simDrawerOpenRef.current = simDrawerOpen
    if (simDrawerOpen) {
      const latest = latestSimRosterRef.current
      setSimRoster((prev) => (simRosterShallowEqual(prev, latest) ? prev : latest))
    }
  }, [simDrawerOpen])

  useEffect(() => {
    cinematicShotIndexRef.current = cinematicShotIndex
  }, [cinematicShotIndex])

  const applyBootQueryPresetsToUnity = useCallback(() => {
    const bp = readUrlBootParams(
      captureMode,
      initialPreset,
      initialDiurnal,
      initialWeather,
      initialCutaway,
      initialSluice,
      initialStation,
    )
    const effectiveTier: RenderQualityTier =
      bp.capture || isCaptureModeRef.current ? 'high' : qualityTierRef.current
    lastSentQualityTierRef.current = effectiveTier
    sendToBridge('SetQualityTier', effectiveTier)
    if (bp.preset) {
      setActivePreset(bp.preset)
      sendToBridge('FlyToCameraPreset', bp.preset)
    }
    if (bp.diurnal) {
      setDiurnal(bp.diurnal)
      sendToBridge('SetDiurnalPreset', bp.diurnal)
    }
    if (bp.weather) {
      setWeather(bp.weather)
      sendToBridge('SetWeatherPreset', bp.weather)
    }
    if (bp.cutaway !== null) {
      setCutawayOpen(bp.cutaway)
      sendToBridge('SetCutawayMode', bp.cutaway ? '1' : '0')
    }
    if (bp.sluice !== null) {
      setSluiceRatio(bp.sluice)
      sendToBridge('SetSluiceOpening', bp.sluice.toFixed(2))
    }
    if (bp.simSpeed !== null) {
      simSpeedRef.current = bp.simSpeed
      setSimSpeed(bp.simSpeed)
      sendToBridge('SetSimulationSpeed', String(bp.simSpeed))
    }
    if (bp.station) {
      setActiveStationId(bp.station)
      const meta = findTourStationMeta(bp.station)
      if (meta) {
        setSelectedVillager(buildSelectedFromStationMeta(meta))
      }
      sendToBridge('FocusCraftStation', bp.station)
    }
    if (bp.cinema) {
      const targetShot = bp.shot ?? 0
      setCinematicActive(true)
      cinematicActiveRef.current = true
      setCinematicShotIndex(targetShot)
      cinematicShotIndexRef.current = targetShot
      setActiveStationId(null)
      setControlledPersonaId(null)
      setFollowedPersonaId(null)
      setSimDrawerOpen(false)
      sendToBridge('SetCinematicMode', '1')
      if (bp.shot !== null) {
        sendToBridge('JumpToCinematicShot', String(targetShot))
      }
    }
    if (bp.capture) {
      sendToBridge('SetMusicMode', 'muted')
    } else if (headlessRef.current) {
      lastSentHeadlessRef.current = true
      sendToBridge('SetHeadlessMode', '1')
    }
  }, [
    captureMode,
    initialPreset,
    initialDiurnal,
    initialWeather,
    initialCutaway,
    initialSluice,
    initialStation,
    sendToBridge,
  ])

  // Mount Unity 6 Web (WebGPU primary + WebGL2 fallback) instance + shared 5-specialist WebAudio bridge
  useEffect(() => {
    let cancelled = false

    if (!window.__freeGuyWebAudioEngine) {
      installedBridgeRef.current = installUnityWebAudioBridge({
        isCaptureMode: isCaptureModeRef.current,
      })
    }
    ;(installedBridgeRef.current ?? window.__freeGuyWebAudioEngine)?.setHeadless?.(
      headlessRef.current,
    )

    async function bootUnity() {
      const available = await probeUnityBundleAvailable()
      if (cancelled) return
      if (!available) {
        setStatus('missing_bundle')
        return
      }

      setStatus('loading')
      try {
        await loadUnityScript(UNITY_LOADER_URL)
        if (cancelled || !canvasRef.current || typeof window.createUnityInstance !== 'function') {
          return
        }

        const instance = await window.createUnityInstance(
          canvasRef.current,
          {
            dataUrl: `${UNITY_BUILD_BASE_URL}/FreeGuyWeb.data.unityweb?v=2.11.0`,
            frameworkUrl: `${UNITY_BUILD_BASE_URL}/FreeGuyWeb.framework.js.unityweb?v=2.11.0`,
            codeUrl: `${UNITY_BUILD_BASE_URL}/FreeGuyWeb.wasm.unityweb?v=2.11.0`,
            streamingAssetsUrl: UNITY_ADDRESSABLES_URL,
            companyName: 'FreeGuy',
            productName: 'NaHangGhibliWorld',
            productVersion: '2.11.0',
            devicePixelRatio: computeTargetPixelRatio(
              qualityTierRef.current,
              isCaptureModeRef.current,
            ),
          },
          (progress) => {
            if (!cancelled) {
              setLoadProgress(Math.round(progress * 100))
            }
          },
        )

        if (cancelled) {
          await instance.Quit()
          return
        }

        instanceRef.current = instance
        window.__freeGuyUnityInstance = instance
        setStatus('ready')

        // Flush immediately if SimulationBridgeController.Start() emitted unity_ready before Promise resolved
        if (unityReadyPendingRef.current) {
          unityReadyPendingRef.current = false
          unityReadyCompletedRef.current = true
          applyBootQueryPresetsToUnity()
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : 'Failed to initialize Unity 6 Web')
          setStatus('error')
        }
      }
    }

    void bootUnity()

    return () => {
      cancelled = true
      unityReadyPendingRef.current = false
      unityReadyCompletedRef.current = false
      lastSentQualityTierRef.current = null
      lastSentHeadlessRef.current = false
      postHeadlessGraceTicksRef.current = 0
      telemetryTickCountRef.current = 0
      consecutiveLowFpsTicksRef.current = 0
      consecutiveSubscaleTicksRef.current = 0
      autoDowngradeTriggeredRef.current = false
      subscaledBalancedRef.current = false
      const active = instanceRef.current
      instanceRef.current = null
      window.__freeGuyUnityInstance = null
      if (installedBridgeRef.current) {
        installedBridgeRef.current.dispose()
        installedBridgeRef.current = null
        delete window.__freeGuyEnsureWebAudio
      } else if (window.__freeGuyWebAudioEngine) {
        window.__freeGuyWebAudioEngine.dispose()
        window.__freeGuyWebAudioEngine = null
      }
      if (active) {
        void active.Quit().catch(() => undefined)
      }
    }
  }, [applyBootQueryPresetsToUnity])

  // Listen for custom DOM events emitted by FreeGuyWebBridge.jslib
  useEffect(() => {
    const handleUnityEvent = (ev: Event) => {
      const custom = ev as CustomEvent<UnityCustomEventDetail>
      const detail = custom.detail
      if (!detail || typeof detail.type !== 'string') return

      const payload =
        detail.payload && typeof detail.payload === 'object' ? detail.payload : {}

      if (detail.type === 'unity_ready') {
        if (payload.graphicsApi) {
          setGraphicsApi((prev) => parseGraphicsApi(payload.graphicsApi, prev))
        }
        if (instanceRef.current) {
          unityReadyCompletedRef.current = true
          applyBootQueryPresetsToUnity()
        } else {
          unityReadyPendingRef.current = true
        }
      } else if (detail.type === 'villager_selected') {
        const villager = parseVillagerPayload(payload)
        setSelectedVillager(villager)
        if (villager) {
          setWhisperTargetId(villager.id)
        }
      } else if (detail.type === 'artisan_focused') {
        const focused = parseVillagerPayload(payload)
        if (focused) {
          setSelectedVillager(focused)
          setWhisperTargetId(focused.id)
          const normStation = normalizeStationParam(focused.stationId)
          if (normStation) {
            setActiveStationId(normStation)
          }
        }
      } else if (detail.type === 'villager_bubbles') {
        liveStore.setBubbles(parseVillagerBubbles(payload.bubbles))
        if (typeof payload.activeChats === 'number' && Number.isFinite(payload.activeChats)) {
          const nextChats = Math.max(0, Math.round(payload.activeChats))
          if (activeChatCountRef.current !== nextChats) {
            activeChatCountRef.current = nextChats
            setActiveChatCount(nextChats)
          }
        }
        const parsedSpeed = normalizeSimSpeedParam(payload.speed as number | string | undefined)
        if (parsedSpeed !== null && simSpeedRef.current !== parsedSpeed) {
          simSpeedRef.current = parsedSpeed
          setSimSpeed(parsedSpeed)
        }
      } else if (detail.type === 'sim_roster') {
        const parsedRoster = parseSimRosterEntries(payload.villagers)
        if (parsedRoster.length > 0) {
          const prevLatest = latestSimRosterRef.current
          const rosterChanged = !simRosterShallowEqual(prevLatest, parsedRoster)
          if (rosterChanged) {
            const countChanged = prevLatest.length !== parsedRoster.length
            latestSimRosterRef.current = parsedRoster
            if (simDrawerOpenRef.current || countChanged) {
              setSimRoster((prev) => (simRosterShallowEqual(prev, parsedRoster) ? prev : parsedRoster))
            }
          }
        }
        if (typeof payload.activeChats === 'number' && Number.isFinite(payload.activeChats)) {
          const nextChats = Math.max(0, Math.round(payload.activeChats))
          if (activeChatCountRef.current !== nextChats) {
            activeChatCountRef.current = nextChats
            setActiveChatCount(nextChats)
          }
        }
        const parsedSpeed = normalizeSimSpeedParam(payload.speed as number | string | undefined)
        if (parsedSpeed !== null && simSpeedRef.current !== parsedSpeed) {
          simSpeedRef.current = parsedSpeed
          setSimSpeed(parsedSpeed)
        }
      } else if (detail.type === 'sim_state') {
        const parsedSpeed = normalizeSimSpeedParam(payload.speed as number | string | undefined)
        if (parsedSpeed !== null && simSpeedRef.current !== parsedSpeed) {
          simSpeedRef.current = parsedSpeed
          setSimSpeed(parsedSpeed)
        }
        if (typeof payload.activeChats === 'number' && Number.isFinite(payload.activeChats)) {
          const nextChats = Math.max(0, Math.round(payload.activeChats))
          if (activeChatCountRef.current !== nextChats) {
            activeChatCountRef.current = nextChats
            setActiveChatCount(nextChats)
          }
        }
      } else if (detail.type === 'mechanics_state') {
        if (typeof payload.cutawayOpen === 'boolean') {
          setCutawayOpen(payload.cutawayOpen)
        }
        if (typeof payload.sluiceOpening === 'number' && Number.isFinite(payload.sluiceOpening)) {
          setSluiceRatio(Math.max(0, Math.min(1, payload.sluiceOpening)))
        }
      } else if (detail.type === 'cinematic_state') {
        unityCinemaStateSyncedRef.current = true
        if (typeof payload.active === 'boolean') {
          setCinematicActive(payload.active)
          cinematicActiveRef.current = payload.active
        }
        if (
          typeof payload.shotIndex === 'number' &&
          Number.isFinite(payload.shotIndex) &&
          CINEMATIC_REEL_SHOTS.length > 0
        ) {
          const total = CINEMATIC_REEL_SHOTS.length
          const clamped = ((Math.trunc(payload.shotIndex) % total) + total) % total
          setCinematicShotIndex(clamped)
          cinematicShotIndexRef.current = clamped
        }
      } else if (detail.type === 'player_control_changed') {
        const controlled = Boolean(payload.controlled)
        const pid = String(payload.persona_id ?? '')
        setControlledPersonaId(controlled && pid ? pid : null)
      } else if (detail.type === 'audio_state') {
        const nextMode: UnityMusicMode =
          payload.musicMode === 'muted' || payload.musicMode === 'off' ? 'muted' : 'auto'
        setMusicMode(nextMode)
        if (typeof payload.unlocked === 'boolean') {
          setAudioUnlocked(payload.unlocked)
        }
      } else if (detail.type === 'map_click' && onMapClick) {
        const tx = Number(payload.tileX ?? 70)
        const ty = Number(payload.tileY ?? 50)
        onMapClick(tx, ty)
      } else if (detail.type === 'player_tile_change' && onPlayerTileChange) {
        const personaId = String(payload.persona_id ?? 'explorer')
        const tx = Number(payload.tile_x ?? 70)
        const ty = Number(payload.tile_y ?? 50)
        onPlayerTileChange(personaId, { x: tx, y: ty })
      } else if (detail.type === 'telemetry') {
        if (payload.graphicsApi) {
          setGraphicsApi((prev) => parseGraphicsApi(payload.graphicsApi, prev))
        }
        const fpsValue = Number(payload.fps ?? 60)
        liveStore.setTelemetry({
          fps: fpsValue,
          agents: Number(payload.agents ?? 0),
          spatialVoices: Number(payload.spatialVoices ?? 0),
        })
        telemetryTickCountRef.current += 1
        if (headlessRef.current) {
          consecutiveLowFpsTicksRef.current = 0
          consecutiveSubscaleTicksRef.current = 0
          consecutiveIgpuSubscaleTicksRef.current = 0
          consecutiveRecoveryTicksRef.current = 0
        } else if (postHeadlessGraceTicksRef.current > 0) {
          postHeadlessGraceTicksRef.current -= 1
          consecutiveLowFpsTicksRef.current = 0
          consecutiveSubscaleTicksRef.current = 0
          consecutiveIgpuSubscaleTicksRef.current = 0
          consecutiveRecoveryTicksRef.current = 0
        } else if (
          !isCaptureModeRef.current &&
          telemetryTickCountRef.current > 3 &&
          Number.isFinite(fpsValue) &&
          fpsValue > 0
        ) {
          if (
            onAutoDowngradeQualityRef.current &&
            fpsValue < AUTO_DOWNGRADE_BALANCED_TO_FAST_FPS &&
            qualityTierRef.current !== 'fast'
          ) {
            consecutiveSubscaleTicksRef.current = 0
            consecutiveIgpuSubscaleTicksRef.current = 0
            consecutiveRecoveryTicksRef.current = 0
            consecutiveLowFpsTicksRef.current += 1
            if (consecutiveLowFpsTicksRef.current >= 2 && !autoDowngradeTriggeredRef.current) {
              autoDowngradeTriggeredRef.current = true
              if (instanceRef.current) {
                lastSentQualityTierRef.current = 'fast'
                sendToBridge('SetQualityTier', 'fast')
              }
              onAutoDowngradeQualityRef.current()
            }
          } else if (
            onAutoDowngradeQualityRef.current &&
            fpsValue < AUTO_ADAPTIVE_BALANCED_SUBSCALE_FPS &&
            qualityTierRef.current === 'balanced'
          ) {
            consecutiveLowFpsTicksRef.current = 0
            consecutiveIgpuSubscaleTicksRef.current = 0
            consecutiveRecoveryTicksRef.current = 0
            if (!subscaledBalancedRef.current) {
              consecutiveSubscaleTicksRef.current += 1
              if (consecutiveSubscaleTicksRef.current >= 2) {
                subscaledBalancedRef.current = true
                consecutiveSubscaleTicksRef.current = 0
                dynamicRenderScaleRef.current = 0.85
                if (instanceRef.current) {
                  sendToBridge('SetQualityTier', 'balanced_low')
                }
              }
            }
          } else if (
            fpsValue < AUTO_IGPU_SUBSCALE_FPS &&
            qualityTierRef.current === 'balanced'
          ) {
            // Smooth dynamic renderScale governor (0.85..1.0) on balanced only; HIGH always stays at full renderScale 1.0
            consecutiveLowFpsTicksRef.current = 0
            consecutiveSubscaleTicksRef.current = 0
            consecutiveRecoveryTicksRef.current = 0
            if (dynamicRenderScaleRef.current > 0.85 + 1e-3) {
              consecutiveIgpuSubscaleTicksRef.current += 1
              if (consecutiveIgpuSubscaleTicksRef.current >= 2) {
                consecutiveIgpuSubscaleTicksRef.current = 0
                const nextScale = Math.max(0.85, Math.round((dynamicRenderScaleRef.current - 0.05) * 100) / 100)
                dynamicRenderScaleRef.current = nextScale
                if (instanceRef.current) {
                  sendToBridge('SetDynamicRenderScale', nextScale.toFixed(2))
                }
              }
            }
          } else if (
            fpsValue >= AUTO_TARGET_FPS - 1 &&
            qualityTierRef.current === 'balanced' &&
            dynamicRenderScaleRef.current < 1.0 - 1e-3 &&
            !subscaledBalancedRef.current
          ) {
            consecutiveLowFpsTicksRef.current = 0
            consecutiveSubscaleTicksRef.current = 0
            consecutiveIgpuSubscaleTicksRef.current = 0
            consecutiveRecoveryTicksRef.current += 1
            if (consecutiveRecoveryTicksRef.current >= 4) {
              consecutiveRecoveryTicksRef.current = 0
              const nextScale = Math.min(1.0, Math.round((dynamicRenderScaleRef.current + 0.05) * 100) / 100)
              dynamicRenderScaleRef.current = nextScale
              if (instanceRef.current) {
                sendToBridge('SetDynamicRenderScale', nextScale.toFixed(2))
              }
            }
          } else {
            consecutiveLowFpsTicksRef.current = 0
            consecutiveSubscaleTicksRef.current = 0
            consecutiveIgpuSubscaleTicksRef.current = 0
            consecutiveRecoveryTicksRef.current = 0
          }
        } else {
          consecutiveLowFpsTicksRef.current = 0
          consecutiveSubscaleTicksRef.current = 0
          consecutiveIgpuSubscaleTicksRef.current = 0
          consecutiveRecoveryTicksRef.current = 0
        }
      }
    }

    window.addEventListener('freeguy:unity-event', handleUnityEvent)
    return () => window.removeEventListener('freeguy:unity-event', handleUnityEvent)
  }, [onMapClick, onPlayerTileChange, applyBootQueryPresetsToUnity, sendToBridge, liveStore])

  // Forward dynamic quality tier changes to Unity bridge after unity_ready
  useEffect(() => {
    if (status !== 'ready' || !unityReadyCompletedRef.current) return
    const effectiveTier: RenderQualityTier = isCaptureMode ? 'high' : (qualityTier ?? 'balanced')
    if (lastSentQualityTierRef.current === effectiveTier) return
    lastSentQualityTierRef.current = effectiveTier
    sendToBridge('SetQualityTier', effectiveTier)
  }, [status, qualityTier, isCaptureMode, sendToBridge])

  // Sync Headless Audio-Only Mode state to WebAudio bridge and Unity bridge after unity_ready
  useEffect(() => {
    const effective = Boolean(headless) && !isCaptureMode
    headlessRef.current = effective
    ;(installedBridgeRef.current ?? window.__freeGuyWebAudioEngine)?.setHeadless?.(effective)
    if (status !== 'ready' || !unityReadyCompletedRef.current) return
    if (lastSentHeadlessRef.current === effective) return
    lastSentHeadlessRef.current = effective
    consecutiveLowFpsTicksRef.current = 0
    consecutiveSubscaleTicksRef.current = 0
    if (!effective) {
      postHeadlessGraceTicksRef.current = 2
    }
    sendToBridge('SetHeadlessMode', effective ? '1' : '0')
  }, [status, headless, isCaptureMode, sendToBridge])

  // Forward subsequent URL prop changes to Unity bridge after unity_ready
  useEffect(() => {
    if (status !== 'ready' || !unityReadyCompletedRef.current) return
    const nextPreset = normalizePresetParam(initialPreset)
    if (nextPreset) {
      sendToBridge('FlyToCameraPreset', nextPreset)
    }
    const nextDiurnal = normalizeDiurnalParam(initialDiurnal)
    if (nextDiurnal) {
      sendToBridge('SetDiurnalPreset', nextDiurnal)
    }
    const nextWeather = normalizeWeatherParam(initialWeather)
    if (nextWeather) {
      sendToBridge('SetWeatherPreset', nextWeather)
    }
    const nextCutaway = normalizeCutawayParam(initialCutaway)
    if (nextCutaway !== null) {
      sendToBridge('SetCutawayMode', nextCutaway ? '1' : '0')
    }
    const nextSluice = normalizeSluiceParam(initialSluice)
    if (nextSluice !== null) {
      sendToBridge('SetSluiceOpening', nextSluice.toFixed(2))
    }
    const nextStation = normalizeStationParam(initialStation)
    if (nextStation) {
      sendToBridge('FocusCraftStation', nextStation)
    }
  }, [
    status,
    initialPreset,
    initialDiurnal,
    initialWeather,
    initialCutaway,
    initialSluice,
    initialStation,
    sendToBridge,
  ])

  // Sync simulation context & FastAPI v2 WebSocket endpoint using short-lived WS ticket
  useEffect(() => {
    if (status !== 'ready') return
    let cancelled = false
    const targetSimId = simId || 'na-hang-3d'

    const syncContext = async () => {
      let ticket = ''
      if (simId) {
        try {
          const ticketRes = await apiFetch(
            `/simulations/${encodeURIComponent(simId)}/ws-ticket/`,
            { method: 'POST' },
          )
          if (ticketRes.ok) {
            const body = (await ticketRes.json()) as { ticket?: string }
            ticket = body.ticket || ''
          }
        } catch {
          // Public/demo mode falls back to ticketless URL when allowed
        }
      }
      if (cancelled) return
      const wsUrl = buildV2SimulationWsUrl(targetSimId, ticket || undefined)
      sendToBridge(
        'SetSimulationContext',
        JSON.stringify({
          simId: targetSimId,
          jwtToken: '',
          wsUrl,
          isSimAdmin,
        }),
      )
    }

    void syncContext()
    return () => {
      cancelled = true
    }
  }, [status, simId, isSimAdmin, sendToBridge])

  // Forward legacy/parent agent list snapshots when provided by SimulatePage
  useEffect(() => {
    if (status !== 'ready' || !agents || agents.length === 0) return
    const mapped = agents.map((a) => ({
      persona_id: a.id,
      name: a.name,
      occupation: 'Villager',
      x: 0,
      y: 0,
      z: 0,
      yaw_rad: 0,
      speed_m_per_s: 1.8,
      tile_x: a.location?.x ?? 70,
      tile_y: a.location?.y ?? 50,
      is_player_controlled: false,
      current_activity: a.currently ?? '',
      pronunciatio: '',
    }))
    sendToBridge('SyncAgentsJson', JSON.stringify({ agents: mapped }))
  }, [status, agents, sendToBridge])

  // Sync drop mode toggle
  useEffect(() => {
    if (status !== 'ready') return
    sendToBridge('EnterDropMode', dropMode ? '1' : '0')
  }, [status, dropMode, sendToBridge])

  // Sync sidebar "Control Agent" request
  useEffect(() => {
    if (status !== 'ready' || !externalControlRequest) return
    sendToBridge('TakeControlOfAgent', externalControlRequest.agent.id)
  }, [status, externalControlRequest, sendToBridge])

  const unlockBrowserWebAudio = useCallback(() => {
    if (isCaptureMode) return
    setAudioUnlocked(true)
    try {
      const handle = window.__freeGuyEnsureWebAudio?.() ?? window.__freeGuyWebAudioEngine
      handle?.unlock()
    } catch {
      // Safe no-op in non-WebAudio test environments
    }
  }, [isCaptureMode])

  const handleToggleCutaway = useCallback(() => {
    unlockBrowserWebAudio()
    setCutawayOpen((prev) => {
      const next = !prev
      sendToBridge('SetCutawayMode', next ? '1' : '0')
      return next
    })
  }, [unlockBrowserWebAudio, sendToBridge])

  const handleToggleCinematic = useCallback(() => {
    unlockBrowserWebAudio()
    const next = !cinematicActiveRef.current
    cinematicActiveRef.current = next
    setCinematicActive(next)
    if (next) {
      setActiveStationId(null)
      setControlledPersonaId(null)
      setFollowedPersonaId(null)
      setSimDrawerOpen(false)
    }
    sendToBridge('SetCinematicMode', next ? '1' : '0')
  }, [unlockBrowserWebAudio, sendToBridge])

  const handleStepCinematic = useCallback(
    (delta: number) => {
      if (CINEMATIC_REEL_SHOTS.length === 0) return
      unlockBrowserWebAudio()
      const total = CINEMATIC_REEL_SHOTS.length
      setActiveStationId(null)
      setControlledPersonaId(null)
      setFollowedPersonaId(null)
      setSimDrawerOpen(false)
      if (!cinematicActiveRef.current) {
        const startIdx = delta >= 0 ? 0 : total - 1
        cinematicActiveRef.current = true
        cinematicShotIndexRef.current = startIdx
        setCinematicActive(true)
        setCinematicShotIndex(startIdx)
        sendToBridge('SetCinematicMode', '1')
        sendToBridge('JumpToCinematicShot', String(startIdx))
        return
      }
      const nextIdx = (((cinematicShotIndexRef.current + delta) % total) + total) % total
      cinematicShotIndexRef.current = nextIdx
      setCinematicShotIndex(nextIdx)
      sendToBridge('StepCinematicShot', String(delta))
    },
    [unlockBrowserWebAudio, sendToBridge],
  )

  // Auto-advance across all 12 @Hmdnshi_Yuri cinematic reel shots when active
  useEffect(() => {
    if (status !== 'ready' || !cinematicActive || isCaptureMode || CINEMATIC_REEL_SHOTS.length === 0) {
      return
    }
    const shot = CINEMATIC_REEL_SHOTS[cinematicShotIndex] ?? CINEMATIC_REEL_SHOTS[0]
    const baseMs = Math.max(500, Math.round((shot?.durationSec ?? 5.0) * 1000))
    const delayMs = unityCinemaStateSyncedRef.current ? baseMs + 250 : baseMs
    const timerId = window.setTimeout(() => {
      const total = CINEMATIC_REEL_SHOTS.length
      const nextIdx = (cinematicShotIndexRef.current + 1) % total
      cinematicShotIndexRef.current = nextIdx
      setCinematicShotIndex(nextIdx)
      sendToBridge('JumpToCinematicShot', String(nextIdx))
    }, delayMs)
    return () => window.clearTimeout(timerId)
  }, [status, cinematicActive, isCaptureMode, cinematicShotIndex, sendToBridge])

  // Keep HUD preset, [C] cutaway & [V] cinema synchronized when user presses [1]..[7], [C], [V], or [Escape]
  useEffect(() => {
    if (status !== 'ready') return
    const handleKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) {
        return
      }
      const presetMatch = CAMERA_PRESET_BUTTONS.find((p) => p.key === ev.key)
      if (presetMatch) {
        setActivePreset(presetMatch.id)
        setActiveStationId(null)
        setControlledPersonaId(null)
        setFollowedPersonaId(null)
        if (cinematicActiveRef.current) {
          cinematicActiveRef.current = false
          setCinematicActive(false)
        }
      } else if (ev.key === 'c' || ev.key === 'C') {
        handleToggleCutaway()
      } else if (ev.key === 'v' || ev.key === 'V') {
        handleToggleCinematic()
      } else if (ev.key === 'Escape') {
        if (cinematicActiveRef.current) {
          cinematicActiveRef.current = false
          setCinematicActive(false)
          sendToBridge('SetCinematicMode', '0')
        }
        setControlledPersonaId(null)
        setFollowedPersonaId(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [status, handleToggleCutaway, handleToggleCinematic, sendToBridge])

  const handleSelectDiurnal = (next: DiurnalPresetId) => {
    unlockBrowserWebAudio()
    setDiurnal(next)
    sendToBridge('SetDiurnalPreset', next)
  }

  const handleSelectWeather = (next: NaHangWeatherId) => {
    unlockBrowserWebAudio()
    setWeather(next)
    sendToBridge('SetWeatherPreset', next)
  }

  const handleSelectCameraPreset = (next: NaHangPresetId) => {
    unlockBrowserWebAudio()
    setActivePreset(next)
    setActiveStationId(null)
    setControlledPersonaId(null)
    setFollowedPersonaId(null)
    cinematicActiveRef.current = false
    setCinematicActive(false)
    sendToBridge('FlyToCameraPreset', next)
  }

  const handleSluiceChange = (nextPct: number) => {
    unlockBrowserWebAudio()
    const clampedPct = Math.max(0, Math.min(100, Math.round(nextPct)))
    const ratio = clampedPct / 100
    setSluiceRatio(ratio)
    try {
      window.__freeGuyWebAudioEngine?.updateWorkshop?.(
        activeStationId === 'watermill_sawmill' || activeStationId === 'artisan_blacksmith' ? 1.0 : 0.35,
        ratio,
        ratio,
        -1,
        cutawayOpen,
      )
    } catch {
      // Safe no-op in non-WebAudio test environments
    }
    sendToBridge('SetSluiceOpening', ratio.toFixed(2))
  }

  const handleFocusCraftStation = (stationMeta: CraftStationMeta) => {
    unlockBrowserWebAudio()
    cinematicActiveRef.current = false
    setCinematicActive(false)
    setActiveStationId(stationMeta.id)
    setControlledPersonaId(null)
    setFollowedPersonaId(null)
    setSelectedVillager(buildSelectedFromStationMeta(stationMeta))
    if (stationMeta.autoCutaway && !cutawayOpen) {
      setCutawayOpen(true)
      sendToBridge('SetCutawayMode', '1')
    }
    sendToBridge('FocusCraftStation', stationMeta.id)
  }

  const handleCycleCraftTour = (delta: number) => {
    const total = CRAFT_TOUR_STATIONS.length
    const curIdx = activeStationId
      ? CRAFT_TOUR_STATIONS.findIndex((s) => s.id === activeStationId)
      : -1
    const nextIdx =
      curIdx < 0
        ? delta >= 0
          ? 0
          : total - 1
        : (((curIdx + delta) % total) + total) % total
    handleFocusCraftStation(CRAFT_TOUR_STATIONS[nextIdx])
  }

  const handleToggleMusicMode = () => {
    const nextMode: UnityMusicMode = musicMode === 'auto' ? 'muted' : 'auto'
    setMusicMode(nextMode)
    window.__freeGuyPendingMusicMode = nextMode
    if (nextMode === 'auto') {
      unlockBrowserWebAudio()
    }
    try {
      const handle = window.__freeGuyEnsureWebAudio?.() ?? window.__freeGuyWebAudioEngine
      handle?.setMode(nextMode)
    } catch {
      // Safe no-op in non-WebAudio test environments
    }
    sendToBridge('SetMusicMode', nextMode)
  }

  const handleFollowVillagerOnly = (personaId: string) => {
    unlockBrowserWebAudio()
    cinematicActiveRef.current = false
    setCinematicActive(false)
    setFollowedPersonaId(personaId)
    setControlledPersonaId(null)
    setActiveStationId(null)
    sendToBridge('FollowVillager', personaId)
  }

  const handleStopFollowVillager = () => {
    setFollowedPersonaId(null)
    sendToBridge('FollowVillager', '')
  }

  const handleFollowOrControlVillager = (personaId: string) => {
    unlockBrowserWebAudio()
    cinematicActiveRef.current = false
    setCinematicActive(false)
    setFollowedPersonaId(null)
    setControlledPersonaId(personaId)
    setActiveStationId(null)
    sendToBridge('TakeControlOfAgent', personaId)
  }

  const handleReleaseVillagerControl = () => {
    setControlledPersonaId(null)
    setFollowedPersonaId(null)
    sendToBridge('TakeControlOfAgent', '')
  }

  const handleSetSimulationPace = (nextPace: SimulationPaceMultiplier) => {
    unlockBrowserWebAudio()
    simSpeedRef.current = nextPace
    setSimSpeed(nextPace)
    sendToBridge('SetSimulationSpeed', String(nextPace))
  }

  const handleSelectBubbleVillager = useCallback(
    (bubble: UnityVillagerBubble) => {
      unlockBrowserWebAudio()
      setWhisperTargetId(bubble.id)
      setSelectedVillager((prev) => ({
        id: bubble.id,
        name: bubble.name,
        occupation:
          prev?.id === bubble.id
            ? prev.occupation
            : bubble.isArtisan
              ? 'Master Craft Artisan'
              : 'Na Hang Villager',
        activity: bubble.activity || 'Exploring Na Hang valley',
        pronunciatio: bubble.emoji || '🌿',
        utterance: bubble.utterance,
        chattingWith: bubble.chattingWith || undefined,
        isArtisan: bubble.isArtisan,
      }))
      sendToBridge('SelectVillager', bubble.id)
    },
    [unlockBrowserWebAudio, sendToBridge],
  )

  const handleFocusRosterVillager = (entry: UnitySimRosterEntry, flyCamera: boolean) => {
    unlockBrowserWebAudio()
    setWhisperTargetId(entry.id)
    const stationMeta = entry.stationId ? findTourStationMeta(entry.stationId) : null
    if (flyCamera && stationMeta && entry.isArtisan) {
      handleFocusCraftStation(stationMeta)
      return
    }
    setSelectedVillager({
      id: entry.id,
      name: entry.name,
      occupation: entry.role,
      activity: entry.activity || 'Exploring Na Hang valley',
      pronunciatio: entry.emoji || '🌿',
      utterance: entry.utterance,
      chattingWith: entry.chattingWith || undefined,
      isArtisan: entry.isArtisan,
    })
    if (flyCamera) {
      cinematicActiveRef.current = false
      setCinematicActive(false)
      setControlledPersonaId(null)
      setFollowedPersonaId(null)
      setActiveStationId(null)
      sendToBridge('FocusVillager', entry.id)
    } else {
      sendToBridge('SelectVillager', entry.id)
    }
  }

  const handleWhisperSubmit = (ev: React.FormEvent) => {
    ev.preventDefault()
    const cleanThought = whisperDraft.trim()
    if (!cleanThought) return
    unlockBrowserWebAudio()
    const targetId = selectedVillager?.id || whisperTargetId || 'ba_luyen'
    sendToBridge(
      'WhisperToVillager',
      JSON.stringify({ persona_id: targetId, thought: cleanThought }),
    )
    liveStore.applyWhisperToBubble(targetId, cleanThought)
    setSimRoster((prev) => {
      const next = prev.map((r) =>
        r.id === targetId
          ? {
              ...r,
              emoji: '💭',
              utterance: cleanThought,
              activity: `Pondering whisper: ${cleanThought}`,
            }
          : r,
      )
      latestSimRosterRef.current = next
      return next
    })
    setSelectedVillager((prev) =>
      prev && prev.id === targetId
        ? {
            ...prev,
            pronunciatio: '💭',
            utterance: cleanThought,
            activity: `Pondering whisper: ${cleanThought}`,
          }
        : prev,
    )
    setWhisperDraft('')
  }

  const activeStationMeta = findTourStationMeta(activeStationId)
  const activeCinemaShot = CINEMATIC_REEL_SHOTS[cinematicShotIndex] ?? null
  const sluicePct = Math.round(sluiceRatio * 100)
  const showHud = status === 'ready' && (!isCaptureMode || isSimHudMode)
  const effectiveHeadless = Boolean(headless) && !isCaptureMode
  const selectedVillagerId = selectedVillager?.id ?? null
  const worldBubblesSlot = useMemo(
    () => (
      <UnityOverlayBubbles
        store={liveStore}
        visible={showHud && !effectiveHeadless}
        selectedVillagerId={selectedVillagerId}
        onSelectBubble={handleSelectBubbleVillager}
      />
    ),
    [liveStore, showHud, effectiveHeadless, selectedVillagerId, handleSelectBubbleVillager],
  )
  const effectiveWhisperTargetId = selectedVillager?.id || whisperTargetId || 'ba_luyen'
  const villagerTotal = simRoster.length || 14
  const initialTelemetrySnapshot = liveStore.getTelemetry()

  return (
    <div
      ref={hostRootRef}
      className={`relative overflow-hidden bg-[#1b2c33] text-[#f2ecdc] ${className}`}
      onPointerDown={unlockBrowserWebAudio}
    >
      <canvas
        ref={canvasRef}
        id="freeguy-unity-canvas"
        tabIndex={0}
        className="block h-full w-full outline-none"
      />

      {/* Loading Gouache Overlay (suppressed in ?capture=1 once canvas boots) */}
      {(status === 'probing' || status === 'loading') && !isCaptureMode && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#1b2c33]/95 p-6 text-center">
          <div className="max-w-md rounded-2xl border border-[#e6dfd0]/20 bg-[#233840]/95 p-6 shadow-2xl">
            <div className="text-xs font-semibold uppercase tracking-widest text-[#8bc44a]">
              Unity 6 LTS · URP {graphicsApi}
            </div>
            <h2 className="mt-1 text-lg font-bold text-[#f5efe0]">
              Hồ Thủy Điện Tuyên Quang (Na Hang)
            </h2>
            <p className="mt-2 text-xs text-[#d6cebc]">
              Streaming Kazuo Oga gouache shaders, 513×513 DEM terrain, and generative villagers…
            </p>
            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#152227]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#4cb8a8] to-[#8bc44a] transition-all duration-200"
                style={{ width: `${Math.max(8, loadProgress)}%` }}
              />
            </div>
            <div className="mt-2 text-[11px] font-medium text-[#b9c7c2]">{loadProgress}%</div>
          </div>
        </div>
      )}

      {/* Missing Local Unity Web Artifact Card */}
      {(status === 'missing_bundle' || status === 'error') && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#1b2c33]/95 p-6">
          <div className="max-w-lg rounded-2xl border border-[#e6dfd0]/25 bg-[#233840] p-6 shadow-2xl">
            <div className="inline-block rounded-full bg-[#4cb8a8]/20 px-3 py-0.5 text-[11px] font-semibold text-[#7ce0cf]">
              Unity 6 Web Bundle Not Staged Locally
            </div>
            <h2 className="mt-2 text-lg font-bold text-[#f6f0e2]">
              Unity 6 LTS (6000.0.85f2) WebGPU + WebGL2 Target
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#d7cfc0]">
              {errorMessage
                ? errorMessage
                : `Unity Web bundle (${UNITY_LOADER_URL}) is not staged yet. Build locally via the headless CLI script (or set VITE_UNITY_BUILD_BASE_URL to S3/CDN), or use the retained Three.js renderer:`}
            </p>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-[#142025] p-3 text-[11px] text-[#a6cf52]">
              ./scripts/build_unity_web_headless.sh
            </pre>
            {onSwitchToThree && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onSwitchToThree}
                  className="rounded-lg bg-[#8bc44a] px-4 py-2 text-xs font-bold text-[#152319] shadow transition hover:bg-[#a6cf52]"
                >
                  Switch to Retained Three.js Renderer (?renderer=three)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Shared Studio Ghibli HUD & World-Space Parchment Thought/Speech Bubbles (hidden when ?capture=1 UNLESS ?simhud=1) */}
      <WorldHudShell
        visible={showHud}
        rendererName="Unity 6 URP"
        graphicsApi={graphicsApi}
        diurnal={diurnal}
        onSelectDiurnal={handleSelectDiurnal}
        weather={weather}
        onSelectWeather={handleSelectWeather}
        musicMuted={musicMode === 'muted'}
        audioUnlocked={audioUnlocked}
        onToggleMusic={handleToggleMusicMode}
        cutawayOpen={cutawayOpen}
        onToggleCutaway={handleToggleCutaway}
        sluicePct={sluicePct}
        onSluiceChange={handleSluiceChange}
        activeStationId={activeStationId}
        activeStationLabel={activeStationMeta?.shortLabel ?? null}
        craftStations={CRAFT_TOUR_STATIONS}
        onCycleCraftTour={handleCycleCraftTour}
        onClickCraftTour={() =>
          activeStationMeta
            ? handleFocusCraftStation(activeStationMeta)
            : handleCycleCraftTour(1)
        }
        cinematicActive={cinematicActive}
        cinematicShotIndex={cinematicShotIndex}
        cinematicShotCount={CINEMATIC_REEL_SHOTS.length}
        cinematicShotTitle={activeCinemaShot?.title ?? null}
        cinematicShotSubtitle={activeCinemaShot?.subtitle ?? null}
        onToggleCinematic={handleToggleCinematic}
        onStepCinematic={handleStepCinematic}
        activePreset={activePreset}
        suppressPresetHighlight={Boolean(
          controlledPersonaId || followedPersonaId || activeStationId || cinematicActive,
        )}
        onSelectPreset={handleSelectCameraPreset}
        telemetry={initialTelemetrySnapshot}
        telemetryText={formatUnityTelemetryText(
          'Unity 6 URP',
          graphicsApi,
          effectiveHeadless,
          initialTelemetrySnapshot,
        )}
        worldBubblesSlot={worldBubblesSlot}
        topLeftExtraSlot={
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#e6dfd0]/15 pt-1">
            <div className="flex items-center gap-1">
              <span className="mr-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#b9c7c2]">
                Pace
              </span>
              {SIM_PACE_BUTTONS.map((btn) => (
                <button
                  key={btn.mult}
                  type="button"
                  data-testid={`unity-sim-speed-${btn.mult}`}
                  title={btn.title}
                  onClick={() => handleSetSimulationPace(btn.mult)}
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold transition ${
                    simSpeed === btn.mult
                      ? 'bg-[#f7f0dc] text-[#23333d] shadow-sm'
                      : 'bg-[#263d46] text-[#e6dfd0] hover:bg-[#314f5b]'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="unity-sim-drawer-toggle"
              onClick={() => setSimDrawerOpen((prev) => !prev)}
              title="Open Studio Ghibli Generative Village Field-Journal & Whisper Prompt"
              className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[9.5px] font-bold transition ${
                simDrawerOpen
                  ? 'border-[#8c6d46] bg-[#f7f0dc] text-[#23333d]'
                  : 'border-[#e6dfd0]/25 bg-[#263d46] text-[#f7f0dc] hover:bg-[#314f5b]'
              }`}
            >
              <span>🏘️ Village Sim ({villagerTotal})</span>
              {activeChatCount > 0 && (
                <span className="rounded-full bg-[#bd563e] px-1.5 text-[8.5px] text-[#fff8eb]">
                  💬 {activeChatCount}
                </span>
              )}
            </button>
          </div>
        }
        leftDrawerSlot={
          simDrawerOpen ? (
            <div
              data-testid="unity-sim-drawer"
              style={{ contain: 'layout style paint' }}
              className="pointer-events-auto absolute top-[168px] left-3 z-10 flex w-76 flex-col gap-1.5 rounded-xl border-[1.5px] border-[#8c6d46]/85 bg-[#f7f0dc]/97 p-2.5 text-[10px] text-[#23333d] shadow-md"
            >
              <div className="flex items-center justify-between border-b border-[#8c6d46]/30 pb-1">
                <div>
                  <div className="text-[10.5px] font-extrabold tracking-tight text-[#23333d]">
                    📖 Sổ Tay Bản Nà Hang · Village Sim
                  </div>
                  <div className="text-[9px] font-medium text-[#56646b]">
                    {simSpeed === 0 ? '⏸ Paused' : `${simSpeed}× Live`} · {villagerTotal} Agents
                    {activeChatCount > 0 ? ` · ${activeChatCount} Chatting` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close village simulation journal"
                  onClick={() => setSimDrawerOpen(false)}
                  className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[#5a4a34] hover:bg-[#e8dec3]"
                >
                  ✕
                </button>
              </div>

              <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
                {simRoster.map((entry) => {
                  const activeRow = effectiveWhisperTargetId === entry.id
                  return (
                    <div
                      key={entry.id}
                      className={`flex items-start justify-between gap-1 rounded-lg border px-2 py-1 transition ${
                        activeRow
                          ? 'border-[#8c6d46] bg-[#ede2c4]'
                          : 'border-[#8c6d46]/25 bg-[#fbf7eb]/85 hover:bg-[#f1e8cf]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleFocusRosterVillager(entry, false)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] leading-none">{entry.emoji}</span>
                          <span className="truncate font-bold text-[#23333d]">{entry.name}</span>
                          {entry.chattingWith && (
                            <span className="shrink-0 rounded bg-[#bd563e]/18 px-1 text-[8.5px] font-bold text-[#8f2d2d]">
                              💬 {entry.chattingWith}
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[9px] text-[#475863]">
                          {entry.utterance ? `“${entry.utterance}”` : entry.activity}
                        </div>
                      </button>
                      <button
                        type="button"
                        title={`Fly camera to ${entry.name}`}
                        aria-label={`Locate ${entry.name}`}
                        onClick={() => handleFocusRosterVillager(entry, true)}
                        className="shrink-0 rounded border border-[#8c6d46]/40 bg-[#f7f0dc] px-1.5 py-0.5 text-[9px] font-bold text-[#23333d] hover:bg-[#e6d8b5]"
                      >
                        🎯
                      </button>
                    </div>
                  )
                })}
              </div>

              <form
                data-testid="unity-whisper-form"
                onSubmit={handleWhisperSubmit}
                className="flex flex-col gap-1 border-t border-[#8c6d46]/30 pt-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <label
                    htmlFor="unity-whisper-target-select"
                    className="text-[9px] font-bold uppercase tracking-wider text-[#5a4a34]"
                  >
                    💭 Whisper Thought
                  </label>
                  <select
                    id="unity-whisper-target-select"
                    data-testid="unity-whisper-target"
                    value={effectiveWhisperTargetId}
                    onChange={(e) => setWhisperTargetId(e.target.value)}
                    className="max-w-[155px] truncate rounded border border-[#8c6d46]/50 bg-[#fbf7eb] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#23333d]"
                  >
                    {simRoster.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.emoji} {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    data-testid="unity-whisper-input"
                    value={whisperDraft}
                    onChange={(e) => setWhisperDraft(e.target.value)}
                    placeholder="Suggest an idea or greeting…"
                    maxLength={140}
                    className="min-w-0 flex-1 rounded-md border border-[#8c6d46]/55 bg-[#fffdf7] px-2 py-1 text-[10px] text-[#23333d] placeholder-[#857968] outline-none focus:border-[#bd563e]"
                  />
                  <button
                    type="submit"
                    data-testid="unity-whisper-submit"
                    className="shrink-0 rounded-md bg-[#23333d] px-2.5 py-1 text-[9.5px] font-bold text-[#f7f0dc] transition hover:bg-[#314856]"
                  >
                    Whisper
                  </button>
                </div>
              </form>
            </div>
          ) : null
        }
        topRightSlot={
          selectedVillager ? (
            <div
              data-testid="unity-villager-card"
              style={{ contain: 'layout style paint' }}
              className="pointer-events-auto absolute top-2.5 right-3 z-10 flex w-68 flex-col gap-1 rounded-xl border border-[#e6dfd0]/25 bg-[#1d2b32]/96 px-3 py-2 text-[10.5px] shadow-md"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate font-bold text-[#ffe29e]">
                  {selectedVillager.pronunciatio} {selectedVillager.name}
                </span>
                <div className="flex shrink-0 items-center gap-0.5">
                  {selectedVillager.isArtisan && (
                    <>
                      <button
                        type="button"
                        aria-label="Previous artisan"
                        onClick={() => handleCycleCraftTour(-1)}
                        className="rounded bg-[#263d46] px-1 py-0.5 text-[9px] text-[#e6dfd0] hover:bg-[#314f5b]"
                      >
                        ◀
                      </button>
                      <button
                        type="button"
                        aria-label="Next artisan"
                        onClick={() => handleCycleCraftTour(1)}
                        className="rounded bg-[#263d46] px-1 py-0.5 text-[9px] text-[#e6dfd0] hover:bg-[#314f5b]"
                      >
                        ▶
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-label="Close villager card"
                    onClick={() => {
                      setSelectedVillager(null)
                      setActiveStationId(null)
                    }}
                    className="rounded px-1 text-[10px] text-[#cbbfa8] hover:bg-[#2a424c] hover:text-white"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1 text-[9.5px] font-medium text-[#8fd4c8]">
                <span className="truncate">{selectedVillager.occupation}</span>
                {selectedVillager.ethnicGroup ? (
                  <span className="shrink-0 rounded bg-[#28424c] px-1.5 py-0.5 text-[9px] font-semibold text-[#ffe29e]">
                    {selectedVillager.ethnicGroup}
                  </span>
                ) : (
                  selectedVillager.tileX !== undefined &&
                  selectedVillager.tileY !== undefined && (
                    <span className="shrink-0 font-mono text-[9px] text-[#b9c7c2]">
                      [{selectedVillager.tileX}, {selectedVillager.tileY}]
                    </span>
                  )
                )}
              </div>

              {selectedVillager.chattingWith && (
                <div className="truncate rounded bg-[#bd563e]/25 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#ffd7cc]">
                  💬 Chatting warmly with {selectedVillager.chattingWith}
                </div>
              )}

              {selectedVillager.stationName && (
                <div className="truncate text-[9.5px] text-[#cbbfa8]">
                  📍 {selectedVillager.stationName}
                </div>
              )}

              <div className="text-[10px] leading-snug text-[#f2ece0]">
                {selectedVillager.activity}
              </div>

              {selectedVillager.heritageNote && (
                <div
                  data-testid="unity-heritage-note"
                  className="rounded border border-[#ffb65c]/25 bg-[#26353c]/85 px-2 py-1 text-[9.5px] leading-snug text-[#f5e7c6]"
                >
                  📜 {selectedVillager.heritageNote}
                </div>
              )}

              {selectedVillager.acousticCue && (
                <div className="truncate text-[9px] text-[#9de7da]">
                  🔊 {selectedVillager.acousticCue}
                </div>
              )}

              {selectedVillager.utterance && (
                <div className="rounded border border-[#e6dfd0]/15 bg-[#152227]/80 px-2 py-1 text-[9.5px] italic text-[#d8e8e4]">
                  “{selectedVillager.utterance}”
                </div>
              )}

              <div className="mt-0.5 flex items-center gap-1.5">
                {controlledPersonaId === selectedVillager.id ? (
                  <>
                    <span className="flex-1 rounded-md bg-[#ffb65c]/20 px-2 py-1 text-center text-[10px] font-semibold text-[#ffe29e]">
                      🎮 Controlling (WASD)
                    </span>
                    <button
                      type="button"
                      onClick={handleReleaseVillagerControl}
                      className="rounded-md bg-[#2c434d] px-2 py-1 text-[10px] font-semibold text-[#f6f1e3] transition hover:bg-[#395663]"
                    >
                      Release
                    </button>
                  </>
                ) : followedPersonaId === selectedVillager.id ? (
                  <>
                    <span className="flex-1 rounded-md bg-[#4cb8a8]/20 px-2 py-1 text-center text-[10px] font-semibold text-[#9ff0e2]">
                      🎥 Following (360° Audio)
                    </span>
                    <button
                      type="button"
                      data-testid="unity-stop-follow-villager-btn"
                      onClick={handleStopFollowVillager}
                      className="rounded-md bg-[#2c434d] px-2 py-1 text-[10px] font-semibold text-[#f6f1e3] transition hover:bg-[#395663]"
                    >
                      Stop Follow
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFollowOrControlVillager(selectedVillager.id)}
                      className="rounded-md bg-[#4cb8a8] px-2 py-1 text-[10px] font-bold text-[#102126] transition hover:bg-[#5ec8b8]"
                    >
                      Control
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="unity-follow-villager-btn"
                      onClick={() => handleFollowVillagerOnly(selectedVillager.id)}
                      className="rounded-md border border-[#4cb8a8]/55 bg-[#203c42] px-2 py-1 text-[10px] font-bold text-[#9ff0e2] shadow transition hover:bg-[#2a4f56]"
                    >
                      🎥 Follow
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFollowOrControlVillager(selectedVillager.id)}
                      className="flex-1 rounded-md bg-[#4cb8a8] px-2.5 py-1 text-[10px] font-bold text-[#102126] shadow transition hover:bg-[#5ec8b8]"
                    >
                      Follow / Control Villager
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : null
        }
      />
      <UnityTelemetrySync
        store={liveStore}
        containerRef={hostRootRef}
        rendererName="Unity 6 URP"
        graphicsApi={graphicsApi}
        effectiveHeadless={effectiveHeadless}
        visible={showHud}
      />
    </div>
  )
}
