import { useEffect, useRef, useState, useCallback } from 'react'
import type { World3DCanvasProps, NaHangPresetId } from '../world3d_nahang/World3DCanvas'
import type { DiurnalPresetId, NaHangWeatherId } from '../world3d_nahang/contracts'
import {
  AUTO_ADAPTIVE_BALANCED_SUBSCALE_FPS,
  AUTO_DOWNGRADE_BALANCED_TO_FAST_FPS,
  computeTargetPixelRatio,
  type RenderQualityTier,
} from '../utils/renderQuality'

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

interface FreeGuyWebAudioHandle {
  unlock: () => boolean
  setMode: (mode: string) => void
  getMode: () => string
  isUnlocked: () => boolean
  updateParams: (
    spillway01: number,
    wind01: number,
    submerged: boolean,
    diurnalCode: number,
  ) => void
  updateWorkshop?: (
    proximity01: number,
    sluice01: number,
    wheelSpeed01: number,
    hammerStrikeCount: number,
    cutawayOpen: boolean,
  ) => void
  setHeadless?: (headless: boolean) => void
  dispose: () => void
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
    __freeGuyPendingWorkshop?: {
      proximity01: number
      sluice01: number
      wheelSpeed01: number
      hammerStrikeCount: number
      cutawayOpen: boolean
    }
  }
}

export type UnityGraphicsApiKind = 'WebGPU' | 'WebGL2'
export type UnityMusicMode = 'auto' | 'muted'

export type CraftTourStationId =
  | 'watermill_sawmill'
  | 'powerhouse_rotors'
  | 'artisan_brocade'
  | 'artisan_distillery'
  | 'artisan_tea'
  | 'artisan_dao_ritual'
  | 'artisan_hat_then'
  | 'artisan_blacksmith'
  | 'cafe_waterwheel'
  | 'wildflower_meadow'

interface UnityCustomEventDetail {
  type: string
  payload: Record<string, unknown>
}

interface UnityTelemetryState {
  fps: number
  agents: number
  spatialVoices: number
}

export interface SelectedUnityVillager {
  id: string
  name: string
  occupation: string
  activity: string
  pronunciatio: string
  utterance: string
  chattingWith?: string
  tileX?: number
  tileY?: number
  ethnicGroup?: string
  stationId?: string
  stationName?: string
  heritageNote?: string
  acousticCue?: string
  isArtisan?: boolean
}

export type SimulationPaceMultiplier = 0 | 1 | 2

export interface UnityVillagerBubble {
  id: string
  name: string
  emoji: string
  activity: string
  utterance: string
  chattingWith: string
  nx: number
  ny: number
  dist: number
  isArtisan: boolean
  isWhispered: boolean
}

export interface UnitySimRosterEntry {
  id: string
  name: string
  role: string
  emoji: string
  activity: string
  utterance: string
  chattingWith: string
  stationId: string
  isArtisan: boolean
}

interface CraftStationMeta {
  id: CraftTourStationId
  shortLabel: string
  personaId: string
  name: string
  occupation: string
  ethnicGroup: string
  stationName: string
  activity: string
  pronunciatio: string
  utterance: string
  heritageNote: string
  acousticCue: string
  autoCutaway?: boolean
}

const DIURNAL_BUTTONS: ReadonlyArray<{ id: DiurnalPresetId; label: string }> = [
  { id: 'dawn', label: 'Dawn' },
  { id: 'day', label: 'Day' },
  { id: 'golden_sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
]

const WEATHER_BUTTONS: ReadonlyArray<{ id: NaHangWeatherId; label: string }> = [
  { id: 'clear', label: 'Clear' },
  { id: 'sunny_breeze', label: 'Breeze' },
  { id: 'morning_valley_mist', label: 'Valley Mist' },
  { id: 'sun_shower_rainbow', label: 'Sun Shower' },
  { id: 'tropical_rain', label: 'Tropical Rain' },
  { id: 'monsoon_storm', label: 'Monsoon' },
]

const CAMERA_PRESETS: ReadonlyArray<{ id: NaHangPresetId; key: string; label: string }> = [
  { id: 'overview', key: '1', label: 'Overview' },
  { id: 'dam_spillway', key: '2', label: 'Dam & Spillway' },
  { id: 'powerhouse_grid', key: '3', label: '220kV Grid' },
  { id: 'riverside_bridge_cafe', key: '4', label: 'Bridge & Cafe' },
  { id: 'floating_village_cove', key: '5', label: 'Floating Cove' },
  { id: 'tay_foothill_terraces', key: '6', label: 'Tày Terraces' },
]

const CRAFT_TOUR_STATIONS: ReadonlyArray<CraftStationMeta> = [
  {
    id: 'watermill_sawmill',
    shortLabel: 'Watermill & Forge',
    personaId: 'artisan_blacksmith',
    name: 'Ông Bàn Văn Rèn',
    occupation: 'Nghệ nhân Lò Rèn Búa Nước & Cưa Khung',
    ethnicGroup: 'Dao Đỏ (Red Dao)',
    stationName: 'Xưởng Cưa Nước & Lò Rèn Búa Máy Tày – Dao',
    activity: 'Coupled overshot waterwheel driving 24T-to-10T frame-saw, bellows & 4-cam trip-hammer',
    pronunciatio: '🪚',
    utterance: 'Nước Sông Gâm quay bánh xe gỗ, kéo cưa xẻ ván nghiến và giã búa máy rèn thép sắc bền!',
    heritageNote:
      'Ingenious highland waterpower coupling an overshot timber millwheel to pegged gears, a frame-saw, and a 4-cam trip-hammer.',
    acousticCue: 'Wooden waterwheel splash, frame-saw swish & cam-drop anvil chime',
    autoCutaway: true,
  },
  {
    id: 'powerhouse_rotors',
    shortLabel: '342MW Rotors',
    personaId: 'chu_hung',
    name: 'Chú Hùng',
    occupation: '342 MW Hydro Turbine Hall',
    ethnicGroup: 'EVN Tuyên Quang',
    stationName: 'Nhà máy Thủy điện Tuyên Quang (3 × 114 MW)',
    activity: 'Three vertical-shaft Francis hydro-generators spinning in phase with penstock discharge',
    pronunciatio: '⚡',
    utterance: 'Ba tổ máy Francis 342 MW vận hành đồng bộ đưa điện sạch lên lưới 220kV!',
    heritageNote:
      'Three 114 MW vertical Francis turbines on the Gâm River pair flood regulation with clean Northern Vietnam hydropower.',
    acousticCue: '342 MW Francis generator hum & tailrace draft-tube surge',
    autoCutaway: true,
  },
  {
    id: 'artisan_brocade',
    shortLabel: 'Brocade Loom',
    personaId: 'artisan_brocade',
    name: 'Chị Ma Thị Chàm',
    occupation: 'Nghệ nhân Dệt Thổ Cẩm',
    ethnicGroup: 'Tày Na Hang',
    stationName: 'Xưởng Dệt Vải Thổ Cẩm Tày – Dao',
    activity: 'Weaving geometric Tày Thổ Cẩm indigo brocade & throwing wooden boat shuttle on the frame loom',
    pronunciatio: '🧶',
    utterance: 'Từng sợi bông nhuộm chàm rừng Na Hang dệt nên hoa văn mặt trời của người Tày mình đấy!',
    heritageNote:
      'Hand-spun cotton dyed in wild forest chàm indigo vats and woven into sacred Tày sun-and-diamond brocade.',
    acousticCue: 'Wooden boat shuttle slide & bamboo loom-beater clack',
  },
  {
    id: 'artisan_distillery',
    shortLabel: 'Men Lá Still',
    personaId: 'artisan_distillery',
    name: 'Ông Hoàng Văn Mèn',
    occupation: 'Nghệ nhân Rượu Ngô Men Lá',
    ethnicGroup: 'Tày Na Hang',
    stationName: 'Lò Nấu Rượu Ngô Men Lá 20 Vị',
    activity: 'Distilling highland corn liquor over glowing hearth coals & tending 20-herb forest men lá cakes',
    pronunciatio: '🍶',
    utterance: 'Rượu ngô Na Hang êm dịu nhờ hai mươi lá thuốc rừng ủ men truyền đời bên bếp củi hồng.',
    heritageNote:
      'Slow wood-fired copper-and-timber chõ still distilling mountain maize fermented with 20 wild forest medicinal leaves.',
    acousticCue: 'Glowing wood hearth crackle & copper condenser trickle',
  },
  {
    id: 'artisan_tea',
    shortLabel: 'Shan Tuyết Tea',
    personaId: 'artisan_tea',
    name: 'Cụ Triệu Văn Tuyết',
    occupation: 'Nghệ nhân Sao Chè Shan Tuyết Cổ Thụ',
    ethnicGroup: 'Tày Na Hang',
    stationName: 'Lò Sao Chè Shan Tuyết & Đõ Ong Rừng',
    activity: 'Hand-roasting silver-tip Shan Tuyết ancient mountain tea leaves in a cast-iron wok',
    pronunciatio: '🍵',
    utterance: 'Búp chè Shan Tuyết ngậm sương núi Sinh Long sao trên chảo gang giữ trọn hương cốm non.',
    heritageNote:
      'Centuries-old high-mist Camellia sinensis buds hand-tossed in cast-iron woks and cooled on woven bamboo mẹt trays.',
    acousticCue: 'Cast-iron wok leaf-tossing sizzle & mountain breeze',
  },
  {
    id: 'artisan_dao_ritual',
    shortLabel: 'Red Dao Drum',
    personaId: 'artisan_dao_ritual',
    name: 'Thầy Bàn Văn Lễ',
    occupation: 'Nghệ nhân Trống & Chuông Lễ Hội Dao Đỏ',
    ethnicGroup: 'Dao Đỏ (Red Dao)',
    stationName: 'Sân Chuông Trống Lễ Hội Người Dao',
    activity: 'Striking crimson cowhide festival barrel drum & ringing bronze Chuông Dao ceremonial bells',
    pronunciatio: '🥁',
    utterance: 'Tiếng trống lễ Cấp Sắc hòa nhịp chuông đồng cầu mùa màng bình an cho khắp bản làng Na Hang!',
    heritageNote:
      'Sacred Red Dao Cấp Sắc & harvest festival choreography uniting painted barrel drums, bronze bells, and embroidered vestments.',
    acousticCue: 'Ceremonial cowhide barrel drum & bronze Chuông Dao chime',
  },
]

const EXTRA_STATION_META: Readonly<Record<string, CraftStationMeta>> = {
  artisan_hat_then: {
    id: 'artisan_hat_then',
    shortLabel: 'Hát Then Lute',
    personaId: 'artisan_hat_then',
    name: 'Bà Nông Thị Then',
    occupation: 'Nghệ nhân Hát Then – Đàn Tính',
    ethnicGroup: 'Tày Na Hang',
    stationName: 'Sân Lễ Hội Cây Nêu Bản Tày',
    activity: 'Playing two-string gourd Đàn Tính lute & singing UNESCO Hát Then ballad beneath the Cây Nêu',
    pronunciatio: '🎶',
    utterance: 'Điệu Then bên cây nêu ngày hội đưa lời chúc phúc vượt núi vượt sông Gâm xanh biếc.',
    heritageNote:
      'UNESCO-inscribed Intangible Cultural Heritage: Tày Hát Then ritual poetry accompanied by the gourd-resonator Đàn Tính.',
    acousticCue: 'Pentatonic Đàn Tính gourd lute & Chùm Xóc Nhạc brass jingles',
  },
  artisan_blacksmith: {
    id: 'artisan_blacksmith',
    shortLabel: 'Trip-Hammer Anvil',
    personaId: 'artisan_blacksmith',
    name: 'Ông Bàn Văn Rèn',
    occupation: 'Nghệ nhân Lò Rèn Búa Nước & Cưa Khung',
    ethnicGroup: 'Dao Đỏ (Red Dao)',
    stationName: 'Xưởng Cưa Nước & Lò Rèn Búa Máy Tày – Dao',
    activity: 'Forging highland dao quắm blades on the iron anvil beside the water-driven cam trip-hammer',
    pronunciatio: '⚒️',
    utterance: 'Nước Sông Gâm quay bánh xe gỗ, kéo cưa xẻ ván nghiến và giã búa máy rèn thép sắc bền!',
    heritageNote:
      'Waterwheel-coupled highland blacksmithing forging tempered mountain tools beneath a 4-cam helve hammer.',
    acousticCue: 'Wooden waterwheel splash, frame-saw swish & cam-drop anvil chime',
    autoCutaway: true,
  },
}

const UNITY_BUILD_BASE_URL = (
  (import.meta.env.VITE_UNITY_BUILD_BASE_URL as string | undefined) || '/unity-build'
).replace(/\/+$/, '')

const UNITY_ADDRESSABLES_URL = (
  (import.meta.env.VITE_UNITY_ADDRESSABLES_URL as string | undefined) || '/unity-addressables'
).replace(/\/+$/, '')

const UNITY_LOADER_URL = `${UNITY_BUILD_BASE_URL}/FreeGuyWeb.loader.js?v=2.10.0`

function normalizePresetParam(raw: string | null | undefined): NaHangPresetId | null {
  if (!raw) return null
  const trimmed = raw.trim().toLowerCase()
  const byIdOrKey = CAMERA_PRESETS.find(
    (p) => p.id === trimmed || p.key === trimmed,
  )
  return byIdOrKey ? byIdOrKey.id : null
}

function normalizeDiurnalParam(raw: string | null | undefined): DiurnalPresetId | null {
  if (!raw) return null
  const trimmed = raw.trim().toLowerCase()
  if (trimmed === 'sunset') return 'golden_sunset'
  const match = DIURNAL_BUTTONS.find((d) => d.id === trimmed)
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
  const match = WEATHER_BUTTONS.find((w) => w.id === trimmed)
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
  }
  return aliases[trimmed] ?? null
}

function findStationMeta(stationId: string | null | undefined): CraftStationMeta | null {
  if (!stationId) return null
  const fromTour = CRAFT_TOUR_STATIONS.find((s) => s.id === stationId)
  if (fromTour) return fromTour
  return EXTRA_STATION_META[stationId] ?? null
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

const DEFAULT_NA_HANG_ROSTER: ReadonlyArray<UnitySimRosterEntry> = [
  {
    id: 'ba_luyen',
    name: 'Bà Luyến',
    role: 'Shan Tuyết Tea Elder',
    emoji: '🍵',
    activity: 'Carrying fresh Shan Tuyết tea buds across the Tày terrace',
    utterance: 'Chè Shan Tuyết cổ thụ sương sớm nay thơm ngọt lắm cháu ơi!',
    chattingWith: '',
    stationId: '',
    isArtisan: false,
  },
  {
    id: 'em_linh',
    name: 'Em Linh',
    role: 'Tày Indigo Brocade Weaver',
    emoji: '🧶',
    activity: 'Bringing hand-dyed chàm indigo cloth rolls to the drying rack',
    utterance: 'Vải chàm phơi nắng chiều Na Hang lên màu xanh thẫm đẹp lắm.',
    chattingWith: '',
    stationId: '',
    isArtisan: false,
  },
  {
    id: 'artisan_brocade',
    name: 'Chị Ma Thị Chàm',
    role: 'Nghệ nhân Dệt Thổ Cẩm',
    emoji: '🧶',
    activity: 'Weaving geometric Tày Thổ Cẩm indigo brocade & throwing boat shuttle',
    utterance: 'Từng sợi bông nhuộm chàm rừng Na Hang dệt nên hoa văn mặt trời!',
    chattingWith: '',
    stationId: 'artisan_brocade',
    isArtisan: true,
  },
  {
    id: 'artisan_distillery',
    name: 'Ông Hoàng Văn Mèn',
    role: 'Nghệ nhân Rượu Ngô Men Lá',
    emoji: '🍶',
    activity: 'Distilling highland corn liquor over glowing hearth coals',
    utterance: 'Rượu ngô Na Hang êm dịu nhờ hai mươi lá thuốc rừng ủ men.',
    chattingWith: '',
    stationId: 'artisan_distillery',
    isArtisan: true,
  },
  {
    id: 'artisan_tea',
    name: 'Cụ Triệu Văn Tuyết',
    role: 'Nghệ nhân Sao Chè Shan Tuyết Cổ Thụ',
    emoji: '🍵',
    activity: 'Hand-roasting silver-tip Shan Tuyết mountain tea leaves',
    utterance: 'Búp chè Shan Tuyết ngậm sương núi Sinh Long sao trên chảo gang.',
    chattingWith: '',
    stationId: 'artisan_tea',
    isArtisan: true,
  },
  {
    id: 'artisan_dao_ritual',
    name: 'Thầy Bàn Văn Lễ',
    role: 'Nghệ nhân Trống & Chuông Lễ Hội Dao Đỏ',
    emoji: '🥁',
    activity: 'Striking crimson cowhide festival drum & bronze Chuông Dao bells',
    utterance: 'Tiếng trống lễ Cấp Sắc hòa nhịp chuông đồng cầu mùa màng bình an!',
    chattingWith: '',
    stationId: 'artisan_dao_ritual',
    isArtisan: true,
  },
  {
    id: 'artisan_hat_then',
    name: 'Bà Nông Thị Then',
    role: 'Nghệ nhân Hát Then – Đàn Tính',
    emoji: '🎶',
    activity: 'Playing gourd Đàn Tính lute & singing UNESCO Hát Then ballad',
    utterance: 'Điệu Then bên cây nêu ngày hội đưa lời chúc phúc vượt sông Gâm.',
    chattingWith: '',
    stationId: 'artisan_hat_then',
    isArtisan: true,
  },
  {
    id: 'artisan_blacksmith',
    name: 'Ông Bàn Văn Rèn',
    role: 'Nghệ nhân Lò Rèn Búa Nước & Cưa Khung',
    emoji: '⚒️',
    activity: 'Forging highland blades beside the water-driven cam trip-hammer',
    utterance: 'Nước Sông Gâm quay bánh xe gỗ, kéo cưa và giã búa máy rèn thép!',
    chattingWith: '',
    stationId: 'watermill_sawmill',
    isArtisan: true,
  },
  {
    id: 'chi_ha',
    name: 'Chị Hà',
    role: 'La Cà Quán Riverside Barista',
    emoji: '☕',
    activity: 'Serving fragrant mountain phin coffee by the Sông Gâm river',
    utterance: 'Mời bạn ghé La Cà Quán thưởng thức cà phê phin bên bờ Sông Gâm!',
    chattingWith: '',
    stationId: '',
    isArtisan: false,
  },
  {
    id: 'co_mai',
    name: 'Cô Mai',
    role: 'Hát Then Musician & Cove Guide',
    emoji: '🪕',
    activity: 'Strolling from Na Hang Camping onto Cầu Sông Gâm bridge',
    utterance: 'Tiếng đàn Tính vang trên mặt nước Sông Gâm nghe bình yên quá!',
    chattingWith: '',
    stationId: '',
    isArtisan: false,
  },
  {
    id: 'ong_phuc',
    name: 'Ông Phúc',
    role: 'Rượu Men Lá Master',
    emoji: '🍶',
    activity: 'Tending 20-leaf forest men lá trays in the stilt courtyard',
    utterance: 'Men lá rừng ủ đủ hai mươi vị thảo mộc vùng cao Na Hang đấy!',
    chattingWith: '',
    stationId: '',
    isArtisan: false,
  },
  {
    id: 'anh_tuan',
    name: 'Anh Tuấn',
    role: 'Hào Nam Boat Skipper',
    emoji: '🛥️',
    activity: 'Walking Hào Nam pier overlook before reservoir cruise departure',
    utterance: 'Tàu du lịch Hào Nam sắp rời bến đi thăm Cọc Vài Phạ rồi nhé!',
    chattingWith: '',
    stationId: '',
    isArtisan: false,
  },
  {
    id: 'ky_su_minh',
    name: 'Kỹ sư Minh',
    role: 'EVN Dam & Spillway Inspector',
    emoji: '📋',
    activity: 'Walking CFRD dam crest toward radial floodgates',
    utterance: 'Mực nước hồ 92m ổn định, cửa xả tràn vận hành êm!',
    chattingWith: '',
    stationId: '',
    isArtisan: false,
  },
  {
    id: 'chu_hung',
    name: 'Chú Hùng',
    role: '220kV Grid Technician',
    emoji: '⚡',
    activity: 'Patrolling 342 MW turbine hall & 220kV switchyard road',
    utterance: 'Ba tổ máy phát đủ công suất lên lưới 220kV Tuyên Quang.',
    chattingWith: '',
    stationId: 'powerhouse_rotors',
    isArtisan: false,
  },
]

const SIM_PACE_BUTTONS: ReadonlyArray<{ mult: SimulationPaceMultiplier; label: string; title: string }> = [
  { mult: 0, label: '⏸', title: 'Pause Generative Agent Simulation (0×)' },
  { mult: 1, label: '1×', title: 'Normal Village Simulation Pace (1×)' },
  { mult: 2, label: '2×', title: 'Brisk Double Simulation Pace (2×)' },
]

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

function deoverlapViewportBubbles(
  bubbles: ReadonlyArray<UnityVillagerBubble>,
  selectedId: string | null,
): Array<UnityVillagerBubble & { renderNy: number; expanded: boolean }> {
  if (bubbles.length === 0) return []
  const decorated = bubbles.map((b) => {
    const expanded = Boolean(b.chattingWith) || b.isWhispered || b.id === selectedId
    const priority = (b.id === selectedId ? 1000 : 0) + (b.isWhispered ? 500 : 0) + (b.chattingWith ? 250 : 0) - b.dist
    return { ...b, renderNy: b.ny, expanded, priority }
  })
  decorated.sort((a, b) => b.priority - a.priority)

  for (let i = 1; i < decorated.length; i += 1) {
    const cur = decorated[i]
    for (let j = 0; j < i; j += 1) {
      const placed = decorated[j]
      const minDx = cur.expanded || placed.expanded ? 0.145 : 0.085
      const minDy = cur.expanded || placed.expanded ? 0.068 : 0.040
      if (Math.abs(cur.nx - placed.nx) < minDx && Math.abs(cur.renderNy - placed.renderNy) < minDy) {
        cur.renderNy = Math.max(0.055, placed.renderNy - minDy)
      }
    }
  }
  return decorated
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const instanceRef = useRef<UnityInstanceHandle | null>(null)
  const unityReadyPendingRef = useRef<boolean>(false)
  const unityReadyCompletedRef = useRef<boolean>(false)
  const qualityTierRef = useRef<RenderQualityTier>(qualityTier ?? 'balanced')
  const lastSentQualityTierRef = useRef<RenderQualityTier | null>(null)
  const telemetryTickCountRef = useRef<number>(0)
  const consecutiveLowFpsTicksRef = useRef<number>(0)
  const consecutiveSubscaleTicksRef = useRef<number>(0)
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
  const isCaptureMode = Boolean(captureMode) || initialBoot.capture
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
  const [graphicsApi, setGraphicsApi] = useState<UnityGraphicsApiKind>(detectInitialGraphicsApi)
  const [musicMode, setMusicMode] = useState<UnityMusicMode>(isCaptureMode ? 'muted' : 'auto')
  const [audioUnlocked, setAudioUnlocked] = useState(false)
  const [selectedVillager, setSelectedVillager] = useState<SelectedUnityVillager | null>(() => {
    const bootMeta = findStationMeta(initialBoot.station)
    return bootMeta ? buildSelectedFromStationMeta(bootMeta) : null
  })
  const [controlledPersonaId, setControlledPersonaId] = useState<string | null>(null)
  const [followedPersonaId, setFollowedPersonaId] = useState<string | null>(null)
  const [simSpeed, setSimSpeed] = useState<SimulationPaceMultiplier>(initialBoot.simSpeed ?? 1)
  const [simDrawerOpen, setSimDrawerOpen] = useState<boolean>(initialBoot.simHud)
  const [villagerBubbles, setVillagerBubbles] = useState<UnityVillagerBubble[]>([])
  const [simRoster, setSimRoster] = useState<UnitySimRosterEntry[]>(() => [...DEFAULT_NA_HANG_ROSTER])
  const [activeChatCount, setActiveChatCount] = useState<number>(0)
  const [whisperTargetId, setWhisperTargetId] = useState<string>('ba_luyen')
  const [whisperDraft, setWhisperDraft] = useState<string>('')
  const [telemetry, setTelemetry] = useState<UnityTelemetryState>({
    fps: 60,
    agents: agents?.length ?? 14,
    spatialVoices: 0,
  })

  const sendToBridge = useCallback((methodName: string, payload: string) => {
    if (instanceRef.current) {
      instanceRef.current.SendMessage('SimulationBridge', methodName, payload)
    }
  }, [])

  useEffect(() => {
    qualityTierRef.current = qualityTier ?? 'balanced'
    consecutiveLowFpsTicksRef.current = 0
    consecutiveSubscaleTicksRef.current = 0
    autoDowngradeTriggeredRef.current = false
    subscaledBalancedRef.current = false
  }, [qualityTier])

  useEffect(() => {
    isCaptureModeRef.current = isCaptureMode
  }, [isCaptureMode])

  useEffect(() => {
    onAutoDowngradeQualityRef.current = onAutoDowngradeQuality
  }, [onAutoDowngradeQuality])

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
      setSimSpeed(bp.simSpeed)
      sendToBridge('SetSimulationSpeed', String(bp.simSpeed))
    }
    if (bp.station) {
      setActiveStationId(bp.station)
      const meta = findStationMeta(bp.station)
      if (meta) {
        setSelectedVillager(buildSelectedFromStationMeta(meta))
      }
      sendToBridge('FocusCraftStation', bp.station)
    }
    if (bp.capture) {
      sendToBridge('SetMusicMode', 'muted')
    } else if (headlessRef.current) {
      lastSentHeadlessRef.current = true
      sendToBridge('SetHeadlessMode', '1')
    }
    window.__freeGuyWebAudioEngine?.setHeadless?.(headlessRef.current)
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

  // Mount Unity 6 Web (WebGPU primary + WebGL2 fallback) instance
  useEffect(() => {
    let cancelled = false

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
            dataUrl: `${UNITY_BUILD_BASE_URL}/FreeGuyWeb.data.unityweb?v=2.10.0`,
            frameworkUrl: `${UNITY_BUILD_BASE_URL}/FreeGuyWeb.framework.js.unityweb?v=2.10.0`,
            codeUrl: `${UNITY_BUILD_BASE_URL}/FreeGuyWeb.wasm.unityweb?v=2.10.0`,
            streamingAssetsUrl: UNITY_ADDRESSABLES_URL,
            companyName: 'FreeGuy',
            productName: 'NaHangGhibliWorld',
            productVersion: '2.10.0',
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
      if (window.__freeGuyWebAudioEngine) {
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
        setVillagerBubbles(parseVillagerBubbles(payload.bubbles))
        if (typeof payload.activeChats === 'number' && Number.isFinite(payload.activeChats)) {
          setActiveChatCount(Math.max(0, Math.round(payload.activeChats)))
        }
        const parsedSpeed = normalizeSimSpeedParam(payload.speed as number | string | undefined)
        if (parsedSpeed !== null) {
          setSimSpeed(parsedSpeed)
        }
      } else if (detail.type === 'sim_roster') {
        const parsedRoster = parseSimRosterEntries(payload.villagers)
        if (parsedRoster.length > 0) {
          setSimRoster(parsedRoster)
        }
        if (typeof payload.activeChats === 'number' && Number.isFinite(payload.activeChats)) {
          setActiveChatCount(Math.max(0, Math.round(payload.activeChats)))
        }
        const parsedSpeed = normalizeSimSpeedParam(payload.speed as number | string | undefined)
        if (parsedSpeed !== null) {
          setSimSpeed(parsedSpeed)
        }
      } else if (detail.type === 'sim_state') {
        const parsedSpeed = normalizeSimSpeedParam(payload.speed as number | string | undefined)
        if (parsedSpeed !== null) {
          setSimSpeed(parsedSpeed)
        }
        if (typeof payload.activeChats === 'number' && Number.isFinite(payload.activeChats)) {
          setActiveChatCount(Math.max(0, Math.round(payload.activeChats)))
        }
      } else if (detail.type === 'mechanics_state') {
        if (typeof payload.cutawayOpen === 'boolean') {
          setCutawayOpen(payload.cutawayOpen)
        }
        if (typeof payload.sluiceOpening === 'number' && Number.isFinite(payload.sluiceOpening)) {
          setSluiceRatio(Math.max(0, Math.min(1, payload.sluiceOpening)))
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
        setTelemetry({
          fps: fpsValue,
          agents: Number(payload.agents ?? 0),
          spatialVoices: Number(payload.spatialVoices ?? 0),
        })
        telemetryTickCountRef.current += 1
        if (headlessRef.current) {
          consecutiveLowFpsTicksRef.current = 0
          consecutiveSubscaleTicksRef.current = 0
        } else if (postHeadlessGraceTicksRef.current > 0) {
          postHeadlessGraceTicksRef.current -= 1
          consecutiveLowFpsTicksRef.current = 0
          consecutiveSubscaleTicksRef.current = 0
        } else if (
          !isCaptureModeRef.current &&
          onAutoDowngradeQualityRef.current &&
          telemetryTickCountRef.current > 3 &&
          Number.isFinite(fpsValue) &&
          fpsValue > 0
        ) {
          if (
            fpsValue < AUTO_DOWNGRADE_BALANCED_TO_FAST_FPS &&
            qualityTierRef.current !== 'fast'
          ) {
            consecutiveSubscaleTicksRef.current = 0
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
            fpsValue < AUTO_ADAPTIVE_BALANCED_SUBSCALE_FPS &&
            qualityTierRef.current === 'balanced'
          ) {
            consecutiveLowFpsTicksRef.current = 0
            if (!subscaledBalancedRef.current) {
              consecutiveSubscaleTicksRef.current += 1
              if (consecutiveSubscaleTicksRef.current >= 2) {
                subscaledBalancedRef.current = true
                consecutiveSubscaleTicksRef.current = 0
                if (instanceRef.current) {
                  sendToBridge('SetQualityTier', 'balanced_low')
                }
              }
            }
          } else {
            consecutiveLowFpsTicksRef.current = 0
            consecutiveSubscaleTicksRef.current = 0
          }
        } else {
          consecutiveLowFpsTicksRef.current = 0
          consecutiveSubscaleTicksRef.current = 0
        }
      }
    }

    window.addEventListener('freeguy:unity-event', handleUnityEvent)
    return () => window.removeEventListener('freeguy:unity-event', handleUnityEvent)
  }, [onMapClick, onPlayerTileChange, applyBootQueryPresetsToUnity, sendToBridge])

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
    window.__freeGuyWebAudioEngine?.setHeadless?.(effective)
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

  // Sync simulation context & FastAPI v2 WebSocket endpoint
  useEffect(() => {
    if (status !== 'ready') return
    const targetSimId = simId || 'na-hang-3d'
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const jwtToken = window.localStorage.getItem('access_token') || ''
    const query = jwtToken ? `?token=${encodeURIComponent(jwtToken)}` : ''
    const wsUrl = `${proto}//${window.location.host}/api/v2/simulations/${encodeURIComponent(targetSimId)}/ws${query}`

    sendToBridge(
      'SetSimulationContext',
      JSON.stringify({
        simId: targetSimId,
        jwtToken,
        wsUrl,
        isSimAdmin,
      }),
    )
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
      const handle = window.__freeGuyEnsureWebAudio?.()
      handle?.unlock()
      handle?.setHeadless?.(headlessRef.current)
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

  // Keep HUD preset & [C] cutaway synchronized when user presses [1]..[6], [C], or [Escape]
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
      const presetMatch = CAMERA_PRESETS.find((p) => p.key === ev.key)
      if (presetMatch) {
        setActivePreset(presetMatch.id)
        setActiveStationId(null)
        setControlledPersonaId(null)
        setFollowedPersonaId(null)
      } else if (ev.key === 'c' || ev.key === 'C') {
        handleToggleCutaway()
      } else if (ev.key === 'Escape') {
        setControlledPersonaId(null)
        setFollowedPersonaId(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [status, handleToggleCutaway])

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
      window.__freeGuyEnsureWebAudio?.().setMode(nextMode)
    } catch {
      // Safe no-op in non-WebAudio test environments
    }
    sendToBridge('SetMusicMode', nextMode)
  }

  const handleFollowVillagerOnly = (personaId: string) => {
    unlockBrowserWebAudio()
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
    setSimSpeed(nextPace)
    sendToBridge('SetSimulationSpeed', String(nextPace))
  }

  const handleSelectBubbleVillager = (bubble: UnityVillagerBubble) => {
    unlockBrowserWebAudio()
    setWhisperTargetId(bubble.id)
    setSelectedVillager((prev) => ({
      id: bubble.id,
      name: bubble.name,
      occupation: prev?.id === bubble.id ? prev.occupation : bubble.isArtisan ? 'Master Craft Artisan' : 'Na Hang Villager',
      activity: bubble.activity || 'Exploring Na Hang valley',
      pronunciatio: bubble.emoji || '🌿',
      utterance: bubble.utterance,
      chattingWith: bubble.chattingWith || undefined,
      isArtisan: bubble.isArtisan,
    }))
    sendToBridge('SelectVillager', bubble.id)
  }

  const handleFocusRosterVillager = (entry: UnitySimRosterEntry, flyCamera: boolean) => {
    unlockBrowserWebAudio()
    setWhisperTargetId(entry.id)
    const stationMeta = entry.stationId ? findStationMeta(entry.stationId) : null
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
    setVillagerBubbles((prev) =>
      prev.map((b) =>
        b.id === targetId
          ? {
              ...b,
              emoji: '💭',
              utterance: cleanThought,
              activity: `Pondering whisper: ${cleanThought}`,
              isWhispered: true,
            }
          : b,
      ),
    )
    setSimRoster((prev) =>
      prev.map((r) =>
        r.id === targetId
          ? {
              ...r,
              emoji: '💭',
              utterance: cleanThought,
              activity: `Pondering whisper: ${cleanThought}`,
            }
          : r,
      ),
    )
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

  const activeStationMeta = findStationMeta(activeStationId)
  const sluicePct = Math.round(sluiceRatio * 100)
  const effectiveHeadless = Boolean(headless) && !isCaptureMode
  const showHud = status === 'ready' && (!isCaptureMode || isSimHudMode)
  const renderedBubbles =
    showHud && !effectiveHeadless
      ? deoverlapViewportBubbles(villagerBubbles, selectedVillager?.id ?? null)
      : []
  const effectiveWhisperTargetId = selectedVillager?.id || whisperTargetId || 'ba_luyen'
  const villagerTotal = simRoster.length || telemetry.agents || 14

  return (
    <div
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

      {/* Studio Ghibli HUD & World-Space Parchment Thought/Speech Bubbles (hidden when ?capture=1 UNLESS ?simhud=1) */}
      {showHud && (
        <>
          {/* World-Space Studio Ghibli Parchment Thought & Speech Bubbles (< 105m viewport-projected) */}
          {renderedBubbles.length > 0 && (
            <div
              data-testid="unity-villager-bubbles-layer"
              className="pointer-events-none absolute inset-0 z-[8] overflow-hidden"
            >
              {renderedBubbles.map((b) => {
                const isSelected = selectedVillager?.id === b.id
                const quoteText = b.utterance || b.activity
                return (
                  <button
                    key={b.id}
                    type="button"
                    data-testid={`unity-villager-bubble-${b.id}`}
                    onClick={() => handleSelectBubbleVillager(b)}
                    style={{
                      left: `${(b.nx * 100).toFixed(2)}%`,
                      top: `${(b.renderNy * 100).toFixed(2)}%`,
                      zIndex: b.expanded ? 14 : 9,
                    }}
                    className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-full text-left transition-[left,top,transform] duration-75 ${
                      b.expanded
                        ? 'max-w-[242px] rounded-xl border-[1.5px] border-[#8c6d46] bg-[#f7f0dc]/96 px-2.5 py-1.5 text-[#23333d] shadow-[0_4px_14px_rgba(20,30,36,0.38)]'
                        : 'max-w-[168px] rounded-full border border-[#8c6d46]/80 bg-[#f7f0dc]/93 px-2 py-0.5 text-[#23333d] shadow-[0_2px_8px_rgba(20,30,36,0.30)] hover:bg-[#fbf6e8]'
                    } ${isSelected ? 'ring-2 ring-[#d98c2b]' : ''}`}
                  >
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] leading-none">{b.emoji}</span>
                      <span className="truncate text-[10px] font-bold tracking-tight text-[#23333d]">
                        {b.name}
                      </span>
                      {b.chattingWith && (
                        <span className="shrink-0 rounded-full bg-[#bd563e]/18 px-1.5 py-0.2 text-[8.5px] font-bold text-[#8f2d2d]">
                          💬 {b.chattingWith}
                        </span>
                      )}
                      {b.isWhispered && !b.chattingWith && (
                        <span className="shrink-0 rounded-full bg-[#334b78]/15 px-1.5 py-0.2 text-[8.5px] font-bold text-[#283c5e]">
                          Whisper
                        </span>
                      )}
                    </div>
                    {b.expanded && quoteText && (
                      <div className="mt-0.5 line-clamp-2 border-t border-[#8c6d46]/25 pt-0.5 text-[9.5px] italic leading-snug text-[#2d404d]">
                        “{quoteText}”
                      </div>
                    )}
                    {/* Hand-cut parchment speech pointer tail */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-[5px] left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-r border-b border-[#8c6d46] bg-[#f7f0dc]"
                    />
                  </button>
                )
              })}
            </div>
          )}

          {/* Top-Left Compact Atmosphere, Audio, [C] Cutaway, Sluice Flow, Craft Tour & Village Sim Bar */}
          <div className="pointer-events-auto absolute top-2.5 left-3 z-10 flex max-w-[496px] flex-col gap-1 rounded-xl border border-[#e6dfd0]/20 bg-[#1b2c33]/94 px-2.5 py-1.5 text-[10px] shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#b9c7c2]">
                  Sun
                </span>
                {DIURNAL_BUTTONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectDiurnal(opt.id)}
                    className={`rounded px-1.5 py-0.5 font-semibold transition ${
                      diurnal === opt.id
                        ? 'bg-[#ffb65c] text-[#1d2b32]'
                        : 'bg-[#263d46] text-[#e6dfd0] hover:bg-[#314f5b]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <span
                  data-testid="unity-graphics-api"
                  className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${
                    graphicsApi === 'WebGPU'
                      ? 'border-[#8bc44a]/45 bg-[#243b27]/85 text-[#b8eb7c]'
                      : 'border-[#4cb8a8]/45 bg-[#1d393c]/85 text-[#8ce8d8]'
                  }`}
                  title="Active Unity 6 Web Graphics Backend"
                >
                  {graphicsApi}
                </span>

                <button
                  type="button"
                  data-testid="unity-music-toggle"
                  onClick={handleToggleMusicMode}
                  title="Toggle Regional Tày Đàn Tính & Sáo Trúc Soundscape [M]"
                  className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold transition ${
                    musicMode === 'auto'
                      ? 'border-[#4cb8a8]/50 bg-[#21454a]/90 text-[#9ff0e2] hover:bg-[#2a575d]'
                      : 'border-[#e6dfd0]/20 bg-[#263840]/80 text-[#b9ae98] hover:bg-[#324954]'
                  }`}
                >
                  {musicMode === 'muted'
                    ? '🔇 Muted'
                    : audioUnlocked
                      ? '🔊 Tày: Auto'
                      : '🔈 Tày: Auto'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#b9c7c2]">
                Sky
              </span>
              {WEATHER_BUTTONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectWeather(opt.id)}
                  className={`rounded px-1.5 py-0.5 font-semibold transition ${
                    weather === opt.id
                      ? 'bg-[#4cb8a8] text-[#132524]'
                      : 'bg-[#263d46] text-[#e6dfd0] hover:bg-[#314f5b]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Row 3: [C] Architectural Cutaway + Sluice Flow 0-100% + Craft & Artisans ◀ ▶ Tour */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#e6dfd0]/15 pt-1">
              <button
                type="button"
                data-testid="unity-cutaway-toggle"
                onClick={handleToggleCutaway}
                title="Toggle Open-Shell Architectural Cutaway [C]"
                className={`rounded border px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                  cutawayOpen
                    ? 'border-[#ffb65c]/70 bg-[#ffb65c] text-[#1d2b32]'
                    : 'border-[#e6dfd0]/20 bg-[#263d46] text-[#f2ecdc] hover:bg-[#314f5b]'
                }`}
              >
                {cutawayOpen ? '🪟 [C] Cutaway: On' : '🏠 [C] Cutaway'}
              </button>

              <label className="flex items-center gap-1 text-[9.5px] font-medium text-[#b9c7c2]">
                <span className="text-[#8ce8d8]">Sluice</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sluicePct}
                  aria-label="Sluice Flow"
                  data-testid="unity-sluice-slider"
                  onChange={(e) => handleSluiceChange(Number(e.target.value))}
                  className="h-1.5 w-16 cursor-pointer accent-[#4cb8a8]"
                />
                <span
                  data-testid="unity-sluice-value"
                  className="w-7 text-right font-mono text-[9px] text-[#f2ecdc]"
                >
                  {sluicePct}%
                </span>
              </label>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  data-testid="unity-craft-prev"
                  aria-label="Previous craft station"
                  onClick={() => handleCycleCraftTour(-1)}
                  className="rounded-l border border-[#e6dfd0]/20 bg-[#263d46] px-1.5 py-0.5 text-[9.5px] font-bold text-[#ffe29e] hover:bg-[#314f5b]"
                >
                  ◀
                </button>
                <button
                  type="button"
                  data-testid="unity-craft-tour"
                  onClick={() =>
                    activeStationMeta
                      ? handleFocusCraftStation(activeStationMeta)
                      : handleCycleCraftTour(1)
                  }
                  title="1.8m Close-Up Master Artisans & Cutaway Workshops Tour"
                  className={`border-y px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                    activeStationMeta
                      ? 'border-[#8bc44a]/60 bg-[#2c472c] text-[#d6f5a6]'
                      : 'border-[#e6dfd0]/20 bg-[#263d46] text-[#ffe29e] hover:bg-[#314f5b]'
                  }`}
                >
                  {activeStationMeta ? activeStationMeta.shortLabel : 'Craft & Artisans'}
                </button>
                <button
                  type="button"
                  data-testid="unity-craft-next"
                  aria-label="Next craft station"
                  onClick={() => handleCycleCraftTour(1)}
                  className="rounded-r border border-[#e6dfd0]/20 bg-[#263d46] px-1.5 py-0.5 text-[9.5px] font-bold text-[#ffe29e] hover:bg-[#314f5b]"
                >
                  ▶
                </button>
              </div>
            </div>

            {/* Row 4: Generative Village Sim Pace (⏸ / 1× / 2×) + Collapsible Field-Journal Drawer Toggle */}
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
          </div>

          {/* Collapsible Studio Ghibli Field-Journal Drawer (Roster + Social Pulse + Whisper Prompt) */}
          {simDrawerOpen && (
            <div
              data-testid="unity-sim-drawer"
              className="pointer-events-auto absolute top-[168px] left-3 z-10 flex w-76 flex-col gap-1.5 rounded-xl border-[1.5px] border-[#8c6d46]/85 bg-[#f7f0dc]/96 p-2.5 text-[10px] text-[#23333d] shadow-[0_8px_24px_rgba(18,28,34,0.42)]"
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
          )}

          {/* Top-Right Selected Villager / Master Artisan & Workshop Heritage Card */}
          {selectedVillager && (
            <div
              data-testid="unity-villager-card"
              className="pointer-events-auto absolute top-2.5 right-3 z-10 flex w-68 flex-col gap-1 rounded-xl border border-[#e6dfd0]/25 bg-[#1d2b32]/94 px-3 py-2 text-[10.5px] shadow-xl"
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
          )}

          {/* Bottom-Center [1]..[6] Camera Preset Dock */}
          <div className="pointer-events-auto absolute bottom-2.5 left-1/2 z-10 flex -translate-x-1/2 flex-wrap items-center gap-1 rounded-xl border border-[#e6dfd0]/20 bg-[#1b2c33]/94 px-2.5 py-1 text-[10.5px] shadow-lg">
            {CAMERA_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectCameraPreset(p.id)}
                className={`rounded-md px-2 py-0.5 font-semibold transition ${
                  activePreset === p.id &&
                  !controlledPersonaId &&
                  !followedPersonaId &&
                  !activeStationId
                    ? 'bg-[#8bc44a] text-[#172617]'
                    : 'bg-[#253b44] text-[#ece5d5] hover:bg-[#32505c]'
                }`}
              >
                <span className="mr-1 opacity-70">[{p.key}]</span>
                {p.label}
              </button>
            ))}
          </div>

          {/* Bottom-Right Live Telemetry Pill */}
          <div
            data-testid="unity-telemetry-pill"
            className="pointer-events-none absolute bottom-2.5 right-3 z-10 rounded-lg border border-[#e6dfd0]/15 bg-[#1b2c33]/92 px-2.5 py-1 text-[10px] text-[#cfd8d3]"
          >
            {effectiveHeadless
              ? `Unity 6 URP (${graphicsApi}) · Headless 10 Hz (0 GPU) · ${telemetry.agents} Villagers · ${telemetry.spatialVoices}/24 Voices`
              : `Unity 6 URP (${graphicsApi}) · ${Math.round(telemetry.fps)} FPS · ${telemetry.agents} Villagers · ${telemetry.spatialVoices}/24 Voices`}
          </div>
        </>
      )}
    </div>
  )
}
