import type { Agent } from '../api/simulations'
import type { RenderQualitySetting, RenderQualityTier } from '../utils/renderQuality'

export type { RenderQualitySetting, RenderQualityTier }

export type NaHangPresetId =
  | 'overview'
  | 'dam_spillway'
  | 'powerhouse_grid'
  | 'riverside_bridge_cafe'
  | 'floating_village_cove'
  | 'tay_foothill_terraces'
  | 'watermill_forge'

export type DiurnalPresetId = 'dawn' | 'day' | 'golden_sunset' | 'night'

/** Climate-authentic Northern Vietnam weather states (zero snow/blizzard) */
export type NaHangWeatherId =
  | 'clear'
  | 'sunny_breeze'
  | 'morning_valley_mist'
  | 'sun_shower_rainbow'
  | 'tropical_rain'
  | 'monsoon_storm'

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

export type UnityGraphicsApiKind = 'WebGPU' | 'WebGL2'
export type UnityMusicMode = 'auto' | 'muted'
export type NaHangMusicMode = 'auto_diurnal' | 'signature_theme' | 'hat_then_dan_tinh'
export type SimulationPaceMultiplier = 0 | 1 | 2

export interface NewSimCharacterForm {
  name: string
  age?: number
  traits: string
  backstory: string
  currently: string
}

export interface SharedPlayerCharacterSpec {
  characterId?: number | null
  agentId?: string | null
  name: string
  pronunciatio: string
  styleIndex: number
  traits?: string
  currently?: string
  age?: number | null
  backstory?: string
  lifestyle?: string
  livingArea?: string
  dailyPlan?: string
  styleManuallyChosen?: boolean
}

export interface World3DCanvasProps {
  className?: string
  agents?: Agent[]
  dropMode?: boolean
  onMapClick?: (tileX: number, tileY: number) => void
  /** Pre-selected character ID (e.g. `/map3d?characterId=3`) */
  initialCharacterId?: number | null
  /** Open the Drop Character wizard immediately on mount */
  initialOpenDropWizard?: boolean
  /** Optional simulation context when rendered inside `/simulate/:id` */
  simId?: string
  isSimAdmin?: boolean
  isAuthenticated?: boolean
  defaultExplorerName?: string
  /** Incrementing nonce to open the Drop Character wizard from a parent toolbar */
  openDropWizardNonce?: number
  /** Incrementing nonce + agent to take control of a simulation agent from a parent sidebar */
  externalControlRequest?: { nonce: number; agent: Agent } | null
  /** Persist a dropped character into the simulation backend when inside `/simulate/:id` */
  onDropCharacterToSimulation?: (params: {
    spec: SharedPlayerCharacterSpec
    tilePos: { x: number; y: number }
    worldPos: { x: number; z: number }
    newSimCharForm?: NewSimCharacterForm
  }) => Promise<{ agentId?: string; characterId?: number | null } | void>
  /** Throttled callback as the controlled player moves across Reverie tiles */
  onPlayerTileChange?: (agentId: string, tilePos: { x: number; y: number }) => void
  /** Dynamic 3-tier rendering quality level (ignored in `?capture=1` mode, which forces `'high'`) */
  qualityTier?: RenderQualityTier
  /** Invoked once when rolling FPS falls below threshold across consecutive windows */
  onAutoDowngradeQuality?: () => void
  /** Headless Audio-Only Mode: pauses all 3D GPU video rendering while running 10 Hz spatial acoustics & follow tracking */
  headless?: boolean
}

export interface DiurnalPresetButton {
  readonly id: DiurnalPresetId
  readonly label: string
}

export interface WeatherPresetButton {
  readonly id: NaHangWeatherId
  readonly label: string
  readonly shortLabel: string
}

export interface CameraPresetButton {
  readonly id: NaHangPresetId
  readonly key: string
  readonly label: string
  readonly shortLabel: string
}

export interface CraftStationMeta {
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

export interface UnityTelemetryState {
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

export interface FreeGuyPendingWorkshopState {
  proximity01: number
  sluice01: number
  wheelSpeed01: number
  hammerStrikeCount: number
  cutawayOpen: boolean
}

export interface FreeGuyPendingSoundscapeState {
  spillway01: number
  wind01: number
  submerged: boolean
  diurnalCode: number
}

export interface FreeGuyPendingListenerPoseState {
  px: number
  py: number
  pz: number
  fx: number
  fy: number
  fz: number
  weatherCode: number
  rain01: number
}

export interface FreeGuyWebAudioHandle {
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
  updateListenerPose?: (
    px: number,
    py: number,
    pz: number,
    fx: number,
    fy: number,
    fz: number,
    weatherCode: number,
    rain01: number,
  ) => void
  setHeadless?: (headless: boolean) => void
  dispose: () => void
}

export const DIURNAL_PRESETS: ReadonlyArray<DiurnalPresetButton> = [
  { id: 'dawn', label: 'Dawn' },
  { id: 'day', label: 'Day' },
  { id: 'golden_sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
]

export const WEATHER_PRESETS: ReadonlyArray<WeatherPresetButton> = [
  { id: 'clear', label: 'Clear', shortLabel: 'Clear' },
  { id: 'sunny_breeze', label: 'Breeze', shortLabel: 'Breeze' },
  { id: 'morning_valley_mist', label: 'Valley Mist', shortLabel: 'Mist' },
  { id: 'sun_shower_rainbow', label: 'Sun Shower', shortLabel: 'Rainbow' },
  { id: 'tropical_rain', label: 'Tropical Rain', shortLabel: 'Rain' },
  { id: 'monsoon_storm', label: 'Monsoon', shortLabel: 'Storm' },
]

export const CAMERA_PRESET_BUTTONS: ReadonlyArray<CameraPresetButton> = [
  { id: 'overview', key: '1', label: 'Overview', shortLabel: 'Overview' },
  { id: 'dam_spillway', key: '2', label: 'Dam & Spillway', shortLabel: 'Spillway' },
  { id: 'powerhouse_grid', key: '3', label: '220kV Grid', shortLabel: 'Powerhouse' },
  { id: 'riverside_bridge_cafe', key: '4', label: 'Bridge & Cafe', shortLabel: 'Bridge & Café' },
  { id: 'floating_village_cove', key: '5', label: 'Floating Cove', shortLabel: 'Floating Cove' },
  { id: 'tay_foothill_terraces', key: '6', label: 'Tày Terraces', shortLabel: 'Tày Terraces' },
  { id: 'watermill_forge', key: '7', label: 'Mill & Forge', shortLabel: 'Mill & Forge' },
]

export const CRAFT_STATION_METAS: ReadonlyArray<CraftStationMeta> = [
  {
    id: 'watermill_sawmill',
    shortLabel: 'Watermill & Forge',
    personaId: 'artisan_blacksmith',
    name: 'Ông Bàn Văn Rèn',
    occupation: 'Nghệ nhân Lò Rèn Búa Nước & Cưa Khung',
    ethnicGroup: 'Dao Đỏ (Red Dao)',
    stationName: 'Xưởng Cưa Nước & Lò Rèn Búa Máy Tày – Dao',
    activity:
      'Coupled overshot waterwheel driving 24T-to-10T frame-saw, bellows & 4-cam trip-hammer',
    pronunciatio: '🪚',
    utterance:
      'Nước Sông Gâm quay bánh xe gỗ, kéo cưa xẻ ván nghiến và giã búa máy rèn thép sắc bền!',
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
    activity:
      'Weaving geometric Tày Thổ Cẩm indigo brocade & throwing wooden boat shuttle on the frame loom',
    pronunciatio: '🧶',
    utterance:
      'Từng sợi bông nhuộm chàm rừng Na Hang dệt nên hoa văn mặt trời của người Tày mình đấy!',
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
    activity:
      'Distilling highland corn liquor over glowing hearth coals & tending 20-herb forest men lá cakes',
    pronunciatio: '🍶',
    utterance:
      'Rượu ngô Na Hang êm dịu nhờ hai mươi lá thuốc rừng ủ men truyền đời bên bếp củi hồng.',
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
    utterance:
      'Búp chè Shan Tuyết ngậm sương núi Sinh Long sao trên chảo gang giữ trọn hương cốm non.',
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
    activity:
      'Striking crimson cowhide festival barrel drum & ringing bronze Chuông Dao ceremonial bells',
    pronunciatio: '🥁',
    utterance:
      'Tiếng trống lễ Cấp Sắc hòa nhịp chuông đồng cầu mùa màng bình an cho khắp bản làng Na Hang!',
    heritageNote:
      'Sacred Red Dao Cấp Sắc & harvest festival choreography uniting painted barrel drums, bronze bells, and embroidered vestments.',
    acousticCue: 'Ceremonial cowhide barrel drum & bronze Chuông Dao chime',
  },
]

export const EXTRA_CRAFT_STATION_METAS: Readonly<Record<string, CraftStationMeta>> = {
  artisan_hat_then: {
    id: 'artisan_hat_then',
    shortLabel: 'Hát Then Lute',
    personaId: 'artisan_hat_then',
    name: 'Bà Nông Thị Then',
    occupation: 'Nghệ nhân Hát Then – Đàn Tính',
    ethnicGroup: 'Tày Na Hang',
    stationName: 'Sân Lễ Hội Cây Nêu Bản Tày',
    activity:
      'Playing two-string gourd Đàn Tính lute & singing UNESCO Hát Then ballad beneath the Cây Nêu',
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
    activity:
      'Forging highland dao quắm blades on the iron anvil beside the water-driven cam trip-hammer',
    pronunciatio: '⚒️',
    utterance:
      'Nước Sông Gâm quay bánh xe gỗ, kéo cưa xẻ ván nghiến và giã búa máy rèn thép sắc bền!',
    heritageNote:
      'Waterwheel-coupled highland blacksmithing forging tempered mountain tools beneath a 4-cam helve hammer.',
    acousticCue: 'Wooden waterwheel splash, frame-saw swish & cam-drop anvil chime',
    autoCutaway: true,
  },
}

export function findCraftStationMeta(
  stationId: string | null | undefined,
): CraftStationMeta | null {
  if (!stationId) return null
  const fromTour = CRAFT_STATION_METAS.find((s) => s.id === stationId)
  if (fromTour) return fromTour
  return EXTRA_CRAFT_STATION_METAS[stationId] ?? null
}

export const SIM_PACE_BUTTONS: ReadonlyArray<{
  readonly mult: SimulationPaceMultiplier
  readonly label: string
  readonly title: string
}> = [
  { mult: 0, label: '⏸', title: 'Pause Generative Agent Simulation (0×)' },
  { mult: 1, label: '1×', title: 'Normal Village Simulation Pace (1×)' },
  { mult: 2, label: '2×', title: 'Brisk Double Simulation Pace (2×)' },
]

export const DEFAULT_NA_HANG_ROSTER: ReadonlyArray<UnitySimRosterEntry> = [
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
