/**
 * Na Hang Studio Ghibli 3D Character Studio — Bespoke 7D+ Villager Personas Catalog,
 * Individual Biomechanical Motion Signatures & Dynamic Simulation Agent Resolver
 * (`HeroPersonasCatalog.ts`).
 *
 * Crafts all 31 Na Hang villagers (8 core signature personas + 23 all-corner villagers from
 * `regions/na_hang/ghibli_villagers_every_corner.json`) with distinct Studio Ghibli facial physiognomy
 * (`eyeShape`, `browArch`, `noseProfile`, `ageCharacter`, `earrings`), Kazuo Oga matte gouache
 * vernacular/occupational attire, authentic 3D held props, individual `strideCadenceScale` &
 * `postureWarmth`, and station-pause `CharacterActivityPose` choreography — plus deterministic
 * cultural/occupational mapping (`resolveSimulationAgentStudioSpec`) for arbitrary Django/Reverie
 * and FastAPI simulation agents (Tày, Red Dao `Khăn đỏ`, Shan Tuyết tea harvesters, Hát Then
 * musicians, Rượu men lá distillers, Thầy Tào ritual masters, and valley artisans).
 */
import rawCornerVillagers from '@regions/na_hang/ghibli_villagers_every_corner.json' with { type: 'json' }
import { KAZUO_OGA_PALETTE } from '../contracts'
import type { Agent } from '../../api/simulations'
import type {
  CharacterActivityPose,
  GhibliAgeCharacter,
  GhibliAttireSpec,
  GhibliAttireStyle,
  GhibliBodyBuild,
  GhibliBrowArch,
  GhibliCharacterSpec,
  GhibliEarringStyle,
  GhibliEyeShape,
  GhibliFaceSpec,
  GhibliFacialExpression,
  GhibliFacialHairStyle,
  GhibliGlassesStyle,
  GhibliHairStyle,
  GhibliHeadgear,
  GhibliHeldProp,
  GhibliNoseProfile,
  GhibliStature,
} from './CharacterStudioContracts'

export type HeroCorridorFocalId =
  | 'town_cafe_promenade'
  | 'bridge_pier_waterfront'
  | 'dam_spillway_grid'
  | 'camping_meadow_overlook'

export type StationGazeScanPattern =
  | 'social_horizon'
  | 'dam_gates_and_gauge'
  | 'hv_busbar_and_meter'
  | 'cafe_terrace_offer'
  | 'pier_water_and_trap'
  | 'waterward_bobber_gaze'
  | 'vista_and_sketchpad'
  | 'child_curious_upward'

/**
 * Individual biomechanical & social motion signature per villager so every character moves,
 * turns, pauses, gazes, and greets with unmistakable human personality.
 */
export interface HeroPersonaMotionSignature {
  /** Multiplier on stride frequency (`0.84` dignified elder .. `1.32` lively 5.2-head child) */
  strideCadenceScale: number
  /** Open-hearted social warmth (`0..1`): modulates greeting eagerness, head tilt & smile cadence */
  postureWarmth: number
  /** Primary station-pause activity choreography */
  stationPose: CharacterActivityPose
  /** Optional alternating station-pause pose (e.g., `'waving'` <-> `'conversing'`) */
  secondaryStationPose: CharacterActivityPose
  /** Characteristic station pause duration in seconds */
  stationPauseDurationSec: number
  /** Baseline pitch bias (`rad`; `< 0` looks upward, `> 0` looks downward) during station work */
  stationGazePitchRad: number
  /** Horizontal observation sweep amplitude (`rad`) during station work */
  stationGazeSweepRad: number
  /** Eye/head scan rhythm linking prop & environment during station pauses */
  gazeScanPattern: StationGazeScanPattern
  /** Baseline jog/skip gait blend (`0` for calm adults, `~0.14` for energetic child skip) */
  locomotionRunBlendBase: number
  /** Periodic joyful skip/jog burst amplitude (`~0.24` -> `runBlend ~ 0.35..0.38` bursts for Bé Hà) */
  skipBurstAmplitude: number
  /** Keeps upper-body roll/pitch damped & right palm supinated while carrying a level tray */
  trayStabilizeUpperBody: boolean
  /** Velocity-to-rotor spin coupling factor (`rad/s` per `m/s`) for handheld pinwheels */
  pinwheelVelocitySpinGain: number
}

export interface HeroPersonaCatalogEntry {
  id: string
  name: string
  shortName: string
  fullName: string
  roleTitle: string
  corridorId: string
  focalZone: HeroCorridorFocalId
  homeHub: string
  pronunciatio: string
  currently: string
  walkSpeedMps: number
  initialU: number
  routePoints: readonly [number, number][]
  routeClosed?: boolean
  laneOffsetM?: number
  pauseStations: readonly number[]
  appearance: GhibliCharacterSpec
  motionSignature: HeroPersonaMotionSignature
}

export interface ResolvedSimulationAgentStudioSpec extends GhibliCharacterSpec {
  /** Canonical archetype ID matched or deterministically hashed for this simulation agent */
  archetypeId: string
  roleTitle: string
  corridorId: string
  focalZone: HeroCorridorFocalId
  homeHub: string
  pronunciatio: string
  walkSpeedMps: number
  routePoints: readonly [number, number][]
  routeClosed?: boolean
  laneOffsetM?: number
  pauseStations: readonly number[]
  motionSignature: HeroPersonaMotionSignature
  /** Direct `GhibliCharacterSpec` view for callers destructuring `{ spec }` or `{ appearance }` */
  spec: GhibliCharacterSpec
  appearance: GhibliCharacterSpec
}

export function hashPersonaSeedFNV1a(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

// ============================================================================
// 1. All 8 Core Signature + 23 All-Corner Na Hang 7D+ Villagers (`HERO_PERSONAS_CATALOG` = 31)
// ============================================================================

const CORE_HERO_PERSONAS: readonly HeroPersonaCatalogEntry[] = [
  // 1. Kỹ sư Minh — EVN Tuyên Quang Dam & Spillway Inspector
  {
    id: 'nahang_evn_inspector',
    name: 'Kỹ sư Minh',
    shortName: 'Kỹ sư Minh',
    fullName: 'Kỹ sư Trần Quang Minh',
    roleTitle: 'EVN Tuyên Quang Dam & Spillway Inspector',
    corridorId: 'dam_spillway_grid',
    focalZone: 'dam_spillway_grid',
    homeHub: 'Đập Thủy điện & Cầu Tràn Xả Lũ',
    pronunciatio: '📋',
    currently: 'Checking radial-gate piezometer gauges along the CFRD dam crest',
    walkSpeedMps: 1.42,
    initialU: 0.08,
    routePoints: [
      [265.0, 148.0],
      [205.0, 51.1],
      [125.8, -72.9],
      [58.9, -89.3],
      [9.5, -91.5],
      [-57.4, -118.8],
      [-110.0, -162.0],
    ],
    laneOffsetM: 1.65,
    pauseStations: [0.34, 0.48],
    appearance: {
      stature: 'tall',
      heightM: 1.76,
      bodyBuild: 'athletic',
      widthScale: 1.06,
      face: {
        skinTone: '#ddb089',
        irisColor: '#2b211b',
        blushColor: '#d68873',
        expression: 'focused',
        glasses: 'safety_clear',
        facialHair: 'none',
        eyeShape: 'almond_gentle',
        browArch: 'determined',
        noseProfile: 'straight_bridge',
        ageCharacter: 'adult',
        earrings: 'none',
      },
      hairStyle: 'short_parted',
      hairColor: '#261f1c',
      headgear: 'evn_hard_hat',
      headgearColor: KAZUO_OGA_PALETTE.lanternAmber,
      attire: {
        style: 'evn_inspector_vest',
        primaryColor: KAZUO_OGA_PALETTE.steelBlueGrey,
        secondaryColor: '#d98c2b',
        accentColor: KAZUO_OGA_PALETTE.creamMarking,
        trouserColor: '#333f4d',
        shoeColor: '#382920',
      },
      heldProp: 'dam_clipboard_gauge',
    },
    motionSignature: {
      strideCadenceScale: 1.08,
      postureWarmth: 0.58,
      stationPose: 'inspecting_clipboard',
      secondaryStationPose: 'inspecting_clipboard',
      stationPauseDurationSec: 3.8,
      stationGazePitchRad: -0.09,
      stationGazeSweepRad: 0.26,
      gazeScanPattern: 'dam_gates_and_gauge',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // 2. Bà Liên — Tày Brocade Elder / Master Weaver (`Khăn Chàm`)
  {
    id: 'nahang_tay_weaver',
    name: 'Bà Liên',
    shortName: 'Bà Liên',
    fullName: 'Bà Nông Thị Liên',
    roleTitle: 'Tày Brocade Elder & Master Weaver (Khăn Chàm)',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Bản Tày Ven Đồi Tây (Trần Nhật Duật)',
    pronunciatio: '🧶',
    currently: 'Carrying hand-dyed indigo brocade rolls & greeting neighbors along Trần Nhật Duật',
    walkSpeedMps: 1.08,
    initialU: 0.14,
    routePoints: [
      [-517.2, 291.0],
      [-568.3, 317.1],
      [-594.3, 329.7],
      [-617.4, 341.6],
      [-670.2, 364.2],
    ],
    laneOffsetM: 1.45,
    pauseStations: [0.22, 0.72],
    appearance: {
      stature: 'short',
      heightM: 1.52,
      bodyBuild: 'plump',
      widthScale: 1.12,
      face: {
        skinTone: '#e4ba94',
        irisColor: '#362820',
        blushColor: '#de9080',
        expression: 'warm_smile',
        glasses: 'round_wire',
        facialHair: 'none',
        eyeShape: 'wise_narrow',
        browArch: 'kind_droop',
        noseProfile: 'broad_warm',
        ageCharacter: 'elder',
        earrings: 'silver_hoop',
      },
      hairStyle: 'tay_chignon_bun',
      hairColor: '#524d4a',
      headgear: 'khan_cham_tay',
      headgearColor: KAZUO_OGA_PALETTE.tayIndigo,
      attire: {
        style: 'tay_cham_indigo_tunic',
        primaryColor: KAZUO_OGA_PALETTE.tayIndigo,
        secondaryColor: KAZUO_OGA_PALETTE.terracottaRoof,
        accentColor: KAZUO_OGA_PALETTE.creamMarking,
        trouserColor: '#243450',
        shoeColor: '#3d2c22',
      },
      heldProp: 'woven_brocade_basket',
    },
    motionSignature: {
      strideCadenceScale: 0.86,
      postureWarmth: 0.96,
      stationPose: 'waving',
      secondaryStationPose: 'conversing',
      stationPauseDurationSec: 3.5,
      stationGazePitchRad: -0.02,
      stationGazeSweepRad: 0.3,
      gazeScanPattern: 'social_horizon',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // 3. Anh Tuấn — 220kV Switchyard & Powerhouse Grid Engineer
  {
    id: 'nahang_grid_tech',
    name: 'Anh Tuấn',
    shortName: 'Anh Tuấn',
    fullName: 'Anh Lê Quốc Tuấn',
    roleTitle: '220kV Switchyard & Powerhouse Grid Engineer',
    corridorId: 'dam_spillway_grid',
    focalZone: 'dam_spillway_grid',
    homeHub: 'Trạm Biến Áp 220kV TĐ Tuyên Quang',
    pronunciatio: '⚡',
    currently: 'Inspecting 220kV busbar transformer thermals & HV telemetry along QL279',
    walkSpeedMps: 1.36,
    initialU: 0.42,
    routePoints: [
      [-219.8, 354.9],
      [-175.0, 361.5],
      [-125.9, 368.9],
      [-35.1, 386.2],
      [59.0, 392.1],
    ],
    laneOffsetM: 1.55,
    pauseStations: [0.18, 0.64],
    appearance: {
      stature: 'average',
      heightM: 1.7,
      bodyBuild: 'athletic',
      widthScale: 1.07,
      face: {
        skinTone: '#d5a37b',
        irisColor: '#2a201b',
        blushColor: '#cf836f',
        expression: 'focused',
        glasses: 'none',
        facialHair: 'mustache',
        eyeShape: 'round_warm',
        browArch: 'determined',
        noseProfile: 'straight_bridge',
        ageCharacter: 'adult',
        earrings: 'none',
      },
      hairStyle: 'cropped_neat',
      hairColor: '#251f1c',
      headgear: 'evn_hard_hat',
      headgearColor: KAZUO_OGA_PALETTE.tourBoatCream,
      attire: {
        style: 'hv_grid_coveralls',
        primaryColor: '#445a6f',
        secondaryColor: KAZUO_OGA_PALETTE.darkStiltTimber,
        accentColor: KAZUO_OGA_PALETTE.lanternAmber,
        trouserColor: '#354656',
        shoeColor: '#30241d',
      },
      heldProp: 'hv_insulated_meter',
    },
    motionSignature: {
      strideCadenceScale: 1.04,
      postureWarmth: 0.62,
      stationPose: 'inspecting_clipboard',
      secondaryStationPose: 'inspecting_clipboard',
      stationPauseDurationSec: 3.6,
      stationGazePitchRad: -0.11,
      stationGazeSweepRad: 0.24,
      gazeScanPattern: 'hv_busbar_and_meter',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // 4. Chị Hương — La Cà Quán Lakeview Barista
  {
    id: 'nahang_barista',
    name: 'Chị Hương',
    shortName: 'Chị Hương',
    fullName: 'Chị Hoàng Thu Hương',
    roleTitle: 'La Cà Quán Lakeview Café Barista',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'La Cà Quán Riverside Garden Café',
    pronunciatio: '☕',
    currently: 'Serving hot phin drip coffee & Shan Tuyết tea on the lakeview terrace',
    walkSpeedMps: 1.24,
    initialU: 0.31,
    routePoints: [
      [-551.6, 405.3],
      [-537.5, 441.0],
      [-526.2, 475.8],
      [-556.0, 505.0],
      [-581.5, 529.9],
    ],
    laneOffsetM: 1.3,
    pauseStations: [0.06, 0.52],
    appearance: {
      stature: 'average',
      heightM: 1.61,
      bodyBuild: 'slender',
      widthScale: 0.93,
      face: {
        skinTone: '#edc5a2',
        irisColor: '#38271f',
        blushColor: '#e99589',
        expression: 'cheerful',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'almond_gentle',
        browArch: 'soft_arch',
        noseProfile: 'button',
        ageCharacter: 'adult',
        earrings: 'silver_hoop',
      },
      hairStyle: 'wavy_bob',
      hairColor: '#3c291f',
      headgear: 'none',
      headgearColor: KAZUO_OGA_PALETTE.hoaBanBlush,
      attire: {
        style: 'barista_linen_apron',
        primaryColor: KAZUO_OGA_PALETTE.richMoss,
        secondaryColor: KAZUO_OGA_PALETTE.tourBoatCream,
        accentColor: KAZUO_OGA_PALETTE.warmTimber,
        trouserColor: '#463b34',
        shoeColor: '#5b3d2a',
      },
      heldProp: 'phin_coffee_tray',
    },
    motionSignature: {
      strideCadenceScale: 0.97,
      postureWarmth: 0.9,
      stationPose: 'serving_phin_coffee',
      secondaryStationPose: 'serving_phin_coffee',
      stationPauseDurationSec: 3.4,
      stationGazePitchRad: 0.04,
      stationGazeSweepRad: 0.22,
      gazeScanPattern: 'cafe_terrace_offer',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: true,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // 5. Ông Páo — Làng Chài Sông Gâm Fisherman (`Nón Lá`)
  {
    id: 'nahang_fisherman',
    name: 'Ông Páo',
    shortName: 'Ông Páo',
    fullName: 'Ông Ma Văn Páo',
    roleTitle: 'Làng Chài Sông Gâm Fisherman (Nón Lá)',
    corridorId: 'bridge_pier_waterfront',
    focalZone: 'bridge_pier_waterfront',
    homeHub: 'Bè Cá & Bến Làng Chài Hồ Na Hang',
    pronunciatio: '🐟',
    currently: 'Checking woven bamboo đó tre fish traps along the Sông Gâm cage rafts',
    walkSpeedMps: 1.13,
    initialU: 0.55,
    routePoints: [
      [-84.8, -433.2],
      [-68.0, -440.5],
      [-45.8, -449.6],
      [-18.7, -446.5],
    ],
    laneOffsetM: 1.25,
    pauseStations: [0.25, 0.76],
    appearance: {
      stature: 'average',
      heightM: 1.62,
      bodyBuild: 'stocky',
      widthScale: 1.09,
      face: {
        skinTone: '#c99268',
        irisColor: '#2c221c',
        blushColor: '#c47a66',
        expression: 'serene',
        glasses: 'none',
        facialHair: 'wispy_beard',
        eyeShape: 'wise_narrow',
        browArch: 'kind_droop',
        noseProfile: 'broad_warm',
        ageCharacter: 'elder',
        earrings: 'none',
      },
      hairStyle: 'cropped_neat',
      hairColor: '#5c5854',
      headgear: 'non_la_conical',
      headgearColor: KAZUO_OGA_PALETTE.agedBamboo,
      attire: {
        style: 'river_fisher_shirt',
        primaryColor: KAZUO_OGA_PALETTE.bambooJade,
        secondaryColor: KAZUO_OGA_PALETTE.agedBamboo,
        accentColor: KAZUO_OGA_PALETTE.palmThatch,
        trouserColor: '#3b423a',
        shoeColor: '#4c3423',
      },
      heldProp: 'bamboo_fish_trap',
    },
    motionSignature: {
      strideCadenceScale: 0.89,
      postureWarmth: 0.78,
      stationPose: 'fishing_trap',
      secondaryStationPose: 'fishing_trap',
      stationPauseDurationSec: 3.9,
      stationGazePitchRad: 0.15,
      stationGazeSweepRad: 0.18,
      gazeScanPattern: 'pier_water_and_trap',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // 6. Anh Đức — Na Hang Tourist Boat Skipper
  {
    id: 'nahang_boat_skipper',
    name: 'Anh Đức',
    shortName: 'Anh Đức',
    fullName: 'Anh Nguyễn Minh Đức',
    roleTitle: 'Na Hang Tourist Boat Skipper',
    corridorId: 'bridge_pier_waterfront',
    focalZone: 'bridge_pier_waterfront',
    homeHub: 'Bến Thuyền Du Lịch Hào Nam',
    pronunciatio: '🛥️',
    currently: 'Coiling mooring lines & waving welcome to reservoir cruise passengers',
    walkSpeedMps: 1.38,
    initialU: 0.2,
    routePoints: [
      [-371.8, -188.8],
      [-364.0, -195.0],
      [-357.2, -200.7],
      [-345.0, -240.0],
      [-334.4, -265.9],
    ],
    laneOffsetM: 1.35,
    pauseStations: [0.05, 0.5],
    appearance: {
      stature: 'tall',
      heightM: 1.73,
      bodyBuild: 'stocky',
      widthScale: 1.08,
      face: {
        skinTone: '#d6a278',
        irisColor: '#2b211b',
        blushColor: '#d38572',
        expression: 'cheerful',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'round_warm',
        browArch: 'determined',
        noseProfile: 'broad_warm',
        ageCharacter: 'adult',
        earrings: 'none',
      },
      hairStyle: 'windswept_fringe',
      hairColor: '#2c221c',
      headgear: 'skipper_visored_cap',
      headgearColor: KAZUO_OGA_PALETTE.tourBoatTealTrim,
      attire: {
        style: 'skipper_life_vest',
        primaryColor: KAZUO_OGA_PALETTE.tourBoatCream,
        secondaryColor: KAZUO_OGA_PALETTE.terracottaRoof,
        accentColor: KAZUO_OGA_PALETTE.tourBoatTealTrim,
        trouserColor: KAZUO_OGA_PALETTE.tayIndigo,
        shoeColor: '#352922',
      },
      heldProp: 'coiled_mooring_rope',
    },
    motionSignature: {
      strideCadenceScale: 1.14,
      postureWarmth: 0.92,
      stationPose: 'waving',
      secondaryStationPose: 'conversing',
      stationPauseDurationSec: 3.1,
      stationGazePitchRad: -0.04,
      stationGazeSweepRad: 0.34,
      gazeScanPattern: 'social_horizon',
      locomotionRunBlendBase: 0.04,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // 7. Cô Mai — Plein-Air Landscape Painter
  {
    id: 'nahang_sketch_artist',
    name: 'Cô Mai',
    shortName: 'Cô Mai',
    fullName: 'Cô Vũ Thanh Mai',
    roleTitle: 'Na Hang Plein-Air Landscape Painter',
    corridorId: 'camping_meadow_overlook',
    focalZone: 'camping_meadow_overlook',
    homeHub: 'Na Hang Camping SE Bridgehead Meadow',
    pronunciatio: '🎨',
    currently: 'Painting gouache studies of Sông Gâm mist and limestone peaks',
    walkSpeedMps: 1.1,
    initialU: 0.66,
    routePoints: [
      [-617.2, 487.1],
      [-605.5, 497.5],
      [-611.8, 512.5],
      [-628.2, 505.2],
      [-627.4, 490.4],
    ],
    routeClosed: true,
    laneOffsetM: 0.0,
    pauseStations: [0.12, 0.62],
    appearance: {
      stature: 'average',
      heightM: 1.61,
      bodyBuild: 'slender',
      widthScale: 0.93,
      face: {
        skinTone: '#ebc19d',
        irisColor: '#3b2a21',
        blushColor: '#e69284',
        expression: 'serene',
        glasses: 'round_wire',
        facialHair: 'none',
        eyeShape: 'almond_gentle',
        browArch: 'soft_arch',
        noseProfile: 'straight_bridge',
        ageCharacter: 'adult',
        earrings: 'silver_hoop',
      },
      hairStyle: 'long_indigo_braid',
      hairColor: '#432d22',
      headgear: 'canvas_sun_hat',
      headgearColor: KAZUO_OGA_PALETTE.sandstoneCobble,
      attire: {
        style: 'plein_air_smock',
        primaryColor: KAZUO_OGA_PALETTE.strawOchre,
        secondaryColor: KAZUO_OGA_PALETTE.tourBoatTealTrim,
        accentColor: KAZUO_OGA_PALETTE.terracottaRoof,
        trouserColor: '#4a5548',
        shoeColor: '#573d2b',
      },
      heldProp: 'plein_air_sketchbook',
    },
    motionSignature: {
      strideCadenceScale: 0.92,
      postureWarmth: 0.84,
      stationPose: 'sketching_easel',
      secondaryStationPose: 'sketching_easel',
      stationPauseDurationSec: 4.2,
      stationGazePitchRad: -0.06,
      stationGazeSweepRad: 0.28,
      gazeScanPattern: 'vista_and_sketchpad',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // 8. Bé Hà — Highland Student (`5.2`-head child canon + velocity-coupled 6-vane pinwheel!)
  {
    id: 'nahang_tay_schoolchild',
    name: 'Bé Hà',
    shortName: 'Bé Hà',
    fullName: 'Bé Nông Thu Hà',
    roleTitle: 'Tày Valley Highland Student',
    corridorId: 'bridge_pier_waterfront',
    focalZone: 'bridge_pier_waterfront',
    homeHub: 'Cầu Sông Gâm & Bản Tày Ven Đồi',
    pronunciatio: '🎐',
    currently: 'Skipping across Cầu Sông Gâm with a spinning 6-vane bamboo pinwheel',
    walkSpeedMps: 1.48,
    initialU: 0.78,
    routePoints: [
      [-688.5, 375.8],
      [-671.0, 404.0],
      [-653.9, 432.6],
      [-638.5, 469.0],
      [-623.6, 506.5],
    ],
    laneOffsetM: 1.4,
    pauseStations: [0.46],
    appearance: {
      stature: 'short',
      heightM: 1.26,
      bodyBuild: 'slender',
      widthScale: 0.9,
      face: {
        skinTone: '#ecc1a1',
        irisColor: '#2f221b',
        blushColor: '#ee9286',
        expression: 'cheerful',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'bright_child',
        browArch: 'soft_arch',
        noseProfile: 'button',
        ageCharacter: 'child',
        earrings: 'none',
      },
      hairStyle: 'braided_pigtails',
      hairColor: '#241d1a',
      headgear: 'none',
      headgearColor: KAZUO_OGA_PALETTE.terracottaRoof,
      attire: {
        style: 'school_scarf_uniform',
        primaryColor: KAZUO_OGA_PALETTE.tourBoatCream,
        secondaryColor: KAZUO_OGA_PALETTE.terracottaRoof,
        accentColor: KAZUO_OGA_PALETTE.tayIndigo,
        trouserColor: KAZUO_OGA_PALETTE.tayIndigo,
        shoeColor: '#3d2f28',
      },
      heldProp: 'school_satchel_pinwheel',
    },
    motionSignature: {
      strideCadenceScale: 1.32,
      postureWarmth: 0.95,
      stationPose: 'waving',
      secondaryStationPose: 'conversing',
      stationPauseDurationSec: 2.5,
      stationGazePitchRad: -0.08,
      stationGazeSweepRad: 0.36,
      gazeScanPattern: 'child_curious_upward',
      locomotionRunBlendBase: 0.14,
      skipBurstAmplitude: 0.24,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 4.4,
    },
  },
]

interface RawCornerVillagerJson {
  id: string
  name: string
  shortName: string
  fullName: string
  occupation: string
  cornerId: string
  landmarkId: string
  corridorId: string
  focalZone: string
  homeHub: string
  emoji: string
  walkActivity: string
  stationActivity: string
  utterance: string
  ageTier: string
  heightM: number
  bodyBuild: string
  widthScale: number
  glasses: string
  hatType: string
  hatColorHex: string
  attireStyle: string
  primaryClothHex: string
  secondaryClothHex: string
  accentClothHex: string
  trouserHex: string
  shoeHex: string
  heldProp: string
  stationPose: string
  walkSpeedMps: number
  initialU: number
  waypointsXZ: number[][]
}

const VALID_FOCAL_ZONES: ReadonlySet<string> = new Set<HeroCorridorFocalId>([
  'town_cafe_promenade',
  'bridge_pier_waterfront',
  'dam_spillway_grid',
  'camping_meadow_overlook',
])

const CORNER_SKIN_PALETTE = [
  '#e7bc96',
  '#dfb289',
  '#d6a279',
  '#cd966d',
  '#ecc4a2',
  '#e2b58e',
] as const

const CORNER_IRIS_PALETTE = ['#2b211b', '#35251d', '#3c2b21', '#271e19'] as const

const CORNER_BLUSH_PALETTE = ['#e59082', '#dc8776', '#d27f6d', '#eb988a'] as const

function normalizeCornerFocalZone(rawZone: string | undefined): HeroCorridorFocalId {
  if (rawZone && VALID_FOCAL_ZONES.has(rawZone)) {
    return rawZone as HeroCorridorFocalId
  }
  return 'town_cafe_promenade'
}

function normalizeCornerAgeTier(ageTier: string): GhibliAgeCharacter {
  if (ageTier === 'child' || ageTier === 'youth' || ageTier === 'elder') return ageTier
  return 'adult'
}

function normalizeCornerBodyBuild(build: string, widthScale: number): GhibliBodyBuild {
  if (build === 'slender' || build === 'athletic' || build === 'stocky' || build === 'plump') {
    return build
  }
  if (build === 'petite') return 'slender'
  return widthScale < 0.97 ? 'slender' : 'athletic'
}

function normalizeCornerGlasses(glasses: string): GhibliGlassesStyle {
  if (glasses === 'round_wire' || glasses === 'safety_clear') return glasses
  return 'none'
}

function normalizeCornerHeadgear(hatType: string): GhibliHeadgear {
  switch (hatType) {
    case 'conical_non_la':
      return 'non_la_conical'
    case 'engineer_helmet':
      return 'evn_hard_hat'
    case 'tay_indigo_headscarf':
    case 'khan_cham_tay':
      return 'khan_cham_tay'
    case 'khan_do_dao_turban':
      return 'khan_do_dao_turban'
    case 'canvas_sun_hat':
      return 'canvas_sun_hat'
    case 'skipper_visored_cap':
    case 'cap_beret_youth':
      return 'skipper_visored_cap'
    default:
      return 'none'
  }
}

function normalizeCornerAttireStyle(attireStyle: string): GhibliAttireStyle {
  switch (attireStyle) {
    case 'evn_inspector_vest':
    case 'tay_cham_indigo_tunic':
    case 'dao_do_ceremonial_tunic':
    case 'dao_shaman_ritual_robe':
    case 'shan_tea_harvester_tunic':
    case 'hv_grid_coveralls':
    case 'barista_linen_apron':
    case 'river_fisher_shirt':
    case 'skipper_life_vest':
    case 'plein_air_smock':
    case 'school_scarf_uniform':
      return attireStyle
    default:
      return 'tay_cham_indigo_tunic'
  }
}

function normalizeCornerHeldProp(heldProp: string): GhibliHeldProp {
  switch (heldProp) {
    case 'dam_clipboard_gauge':
    case 'woven_brocade_basket':
    case 'hv_insulated_meter':
    case 'phin_coffee_tray':
    case 'bamboo_fish_trap':
    case 'coiled_mooring_rope':
    case 'plein_air_sketchbook':
    case 'school_satchel_pinwheel':
    case 'bamboo_wine_ladle':
    case 'dao_drum_beater_bell':
    case 'shan_tea_gui_basket':
    case 'bamboo_flute_sao':
    case 'dan_tinh_lute':
    case 'loom_shuttle_beater':
    case 'forging_tongs_hammer':
    case 'tea_roasting_paddle':
    case 'bamboo_fishing_rod':
      return heldProp
    default:
      return 'none'
  }
}

function isLikelyFemaleVillager(v: RawCornerVillagerJson): boolean {
  const nameLower = `${v.name} ${v.fullName}`.toLowerCase()
  return (
    nameLower.startsWith('bà ') ||
    nameLower.startsWith('cô ') ||
    nameLower.startsWith('chị ') ||
    v.id.includes('wife') ||
    v.id.includes('tea_girl') ||
    v.id.includes('grandmother') ||
    v.id.includes('herbalist') ||
    v.id.includes('weaver')
  )
}

function resolveCornerHairSpec(
  v: RawCornerVillagerJson,
  age: GhibliAgeCharacter,
  female: boolean,
  hash: number,
): { hairStyle: GhibliHairStyle; hairColor: string } {
  if (v.hatType === 'khan_do_dao_turban' || v.attireStyle === 'dao_do_ceremonial_tunic') {
    return {
      hairStyle: 'dao_shaved_forehead',
      hairColor: age === 'elder' ? '#585452' : '#211d22',
    }
  }
  if (age === 'elder') {
    if (female) {
      return { hairStyle: 'elder_silver_bun', hairColor: '#66625e' }
    }
    return {
      hairStyle: hash % 2 === 0 ? 'cropped_neat' : 'short_parted',
      hairColor: '#5c5854',
    }
  }
  if (female) {
    if (age === 'youth' || age === 'child') {
      return {
        hairStyle: hash % 2 === 0 ? 'braided_pigtails' : 'wavy_bob',
        hairColor: '#29201c',
      }
    }
    const femaleStyles: readonly GhibliHairStyle[] = [
      'tay_chignon_bun',
      'long_indigo_braid',
      'wavy_bob',
    ]
    return {
      hairStyle: femaleStyles[hash % femaleStyles.length],
      hairColor: hash % 3 === 0 ? '#3a271e' : '#261e1b',
    }
  }
  if (age === 'child' || age === 'youth') {
    return {
      hairStyle: hash % 2 === 0 ? 'windswept_fringe' : 'cropped_neat',
      hairColor: '#251e1a',
    }
  }
  const maleStyles: readonly GhibliHairStyle[] = [
    'short_parted',
    'cropped_neat',
    'windswept_fringe',
  ]
  return {
    hairStyle: maleStyles[(hash >>> 2) % maleStyles.length],
    hairColor: hash % 4 === 0 ? '#352821' : '#261f1c',
  }
}

function resolveCornerMotionSignature(
  v: RawCornerVillagerJson,
  age: GhibliAgeCharacter,
  heldProp: GhibliHeldProp,
): HeroPersonaMotionSignature {
  const isChild = age === 'child'
  const strideCadenceScale = isChild
    ? 1.28
    : age === 'elder'
      ? 0.89
      : age === 'youth'
        ? 1.12
        : 1.02

  let stationPose: CharacterActivityPose = 'waving'
  let secondaryStationPose: CharacterActivityPose = 'conversing'
  let gazeScanPattern: StationGazeScanPattern = isChild ? 'child_curious_upward' : 'social_horizon'
  let stationGazePitchRad = isChild ? -0.07 : 0.0
  let stationGazeSweepRad = 0.26
  let stationPauseDurationSec = 3.5

  switch (v.stationPose) {
    case 'fishing_rod_cast':
      stationPose = 'fishing_rod_cast'
      secondaryStationPose = 'fishing_rod_cast'
      gazeScanPattern = 'waterward_bobber_gaze'
      stationGazePitchRad = 0.08
      stationGazeSweepRad = 0.24
      stationPauseDurationSec = 4.4
      break
    case 'fishing_trap':
      stationPose = 'fishing_trap'
      secondaryStationPose = 'fishing_trap'
      gazeScanPattern = 'pier_water_and_trap'
      stationGazePitchRad = 0.14
      stationGazeSweepRad = 0.2
      stationPauseDurationSec = 3.9
      break
    case 'forging_blacksmith':
      stationPose = 'forging_iron'
      secondaryStationPose = 'waving'
      stationGazePitchRad = 0.12
      stationGazeSweepRad = 0.2
      stationPauseDurationSec = 3.6
      break
    case 'inspecting_clipboard':
      stationPose = 'inspecting_clipboard'
      secondaryStationPose = 'inspecting_clipboard'
      gazeScanPattern =
        heldProp === 'hv_insulated_meter' ? 'hv_busbar_and_meter' : 'dam_gates_and_gauge'
      stationGazePitchRad = -0.09
      stationPauseDurationSec = 3.7
      break
    case 'playing_dan_tinh':
      stationPose = 'playing_dan_tinh'
      secondaryStationPose = 'waving'
      stationGazePitchRad = 0.02
      stationPauseDurationSec = 4.2
      break
    case 'playing_flute_sao':
      stationPose = 'playing_flute'
      secondaryStationPose = 'waving'
      stationGazePitchRad = -0.04
      stationPauseDurationSec = 4.0
      break
    case 'sketching_easel':
      stationPose = 'sketching_easel'
      secondaryStationPose = 'sketching_easel'
      gazeScanPattern = 'vista_and_sketchpad'
      stationGazePitchRad = -0.06
      stationPauseDurationSec = 4.2
      break
    case 'tea_plucking':
      stationPose = 'roasting_tea'
      secondaryStationPose = 'waving'
      stationGazePitchRad = 0.08
      stationPauseDurationSec = 3.4
      break
    case 'weaving_loom':
      stationPose = 'weaving_loom'
      secondaryStationPose = 'conversing'
      stationGazePitchRad = 0.08
      stationPauseDurationSec = 3.5
      break
    case 'waving':
    default:
      stationPose = 'waving'
      secondaryStationPose = 'conversing'
      break
  }

  return {
    strideCadenceScale,
    postureWarmth: heldProp === 'dam_clipboard_gauge' || heldProp === 'hv_insulated_meter' ? 0.64 : 0.88,
    stationPose,
    secondaryStationPose,
    stationPauseDurationSec,
    stationGazePitchRad,
    stationGazeSweepRad,
    gazeScanPattern,
    locomotionRunBlendBase: isChild ? 0.12 : 0,
    skipBurstAmplitude: isChild ? 0.22 : 0,
    trayStabilizeUpperBody: heldProp === 'phin_coffee_tray',
    pinwheelVelocitySpinGain: heldProp === 'school_satchel_pinwheel' ? 4.4 : 0,
  }
}

function hydrateCornerVillagerToCatalogEntry(
  v: RawCornerVillagerJson,
  idx: number,
): HeroPersonaCatalogEntry {
  const hash = hashPersonaSeedFNV1a(`${v.id}:${idx}`)
  const ageCharacter = normalizeCornerAgeTier(v.ageTier)
  const female = isLikelyFemaleVillager(v)
  const heightM = Math.max(1.15, Math.min(1.85, Number(v.heightM) || 1.62))
  const stature: GhibliStature =
    ageCharacter === 'child' || heightM < 1.48 ? 'short' : heightM >= 1.71 ? 'tall' : 'average'
  const bodyBuild = normalizeCornerBodyBuild(v.bodyBuild, v.widthScale)
  const heldProp = normalizeCornerHeldProp(v.heldProp)
  const headgear = normalizeCornerHeadgear(v.hatType)
  const attireStyle = normalizeCornerAttireStyle(v.attireStyle)
  const { hairStyle, hairColor } = resolveCornerHairSpec(v, ageCharacter, female, hash)

  const expression: GhibliFacialExpression =
    ageCharacter === 'child' || ageCharacter === 'youth'
      ? 'cheerful'
      : heldProp === 'dam_clipboard_gauge' ||
          heldProp === 'hv_insulated_meter' ||
          heldProp === 'forging_tongs_hammer'
        ? 'focused'
        : heldProp === 'bamboo_fishing_rod' ||
            heldProp === 'bamboo_flute_sao' ||
            heldProp === 'dan_tinh_lute' ||
            heldProp === 'plein_air_sketchbook'
          ? 'serene'
          : 'warm_smile'

  const eyeShape: GhibliEyeShape =
    ageCharacter === 'child' || ageCharacter === 'youth'
      ? 'bright_child'
      : ageCharacter === 'elder'
        ? 'wise_narrow'
        : hash % 2 === 0
          ? 'almond_gentle'
          : 'round_warm'

  const browArch: GhibliBrowArch =
    expression === 'focused'
      ? 'determined'
      : ageCharacter === 'elder'
        ? 'kind_droop'
        : 'soft_arch'

  const noseProfile: GhibliNoseProfile =
    ageCharacter === 'child' || ageCharacter === 'youth'
      ? 'button'
      : bodyBuild === 'stocky'
        ? 'broad_warm'
        : 'straight_bridge'

  const facialHair: GhibliFacialHairStyle =
    female || ageCharacter === 'child' || ageCharacter === 'youth'
      ? 'none'
      : ageCharacter === 'elder'
        ? 'wispy_beard'
        : hash % 3 === 0
          ? 'mustache'
          : 'none'

  const earrings: GhibliEarringStyle =
    attireStyle === 'dao_do_ceremonial_tunic' || headgear === 'khan_do_dao_turban'
      ? 'dao_tassel_stud'
      : female && ageCharacter !== 'child'
        ? 'silver_hoop'
        : 'none'

  const focalZone = normalizeCornerFocalZone(v.focalZone)
  const corridorId =
    v.corridorId && v.corridorId.trim().length > 0 ? v.corridorId.trim() : focalZone
  const routePoints: readonly [number, number][] = v.waypointsXZ.map((pt) => [pt[0], pt[1]])

  return {
    id: v.id,
    name: v.name,
    shortName: v.shortName || v.name,
    fullName: v.fullName || v.name,
    roleTitle: v.occupation,
    corridorId,
    focalZone,
    homeHub: v.homeHub,
    pronunciatio: v.emoji || '🌿',
    currently: v.walkActivity || v.stationActivity,
    walkSpeedMps: v.walkSpeedMps,
    initialU: v.initialU,
    routePoints,
    routeClosed: true,
    laneOffsetM: 0.0,
    pauseStations: [0.2 + (idx % 3) * 0.05, 0.7 + (idx % 2) * 0.05],
    appearance: {
      stature,
      heightM,
      bodyBuild,
      widthScale: v.widthScale,
      face: {
        skinTone: CORNER_SKIN_PALETTE[hash % CORNER_SKIN_PALETTE.length],
        irisColor: CORNER_IRIS_PALETTE[(hash >>> 3) % CORNER_IRIS_PALETTE.length],
        blushColor: CORNER_BLUSH_PALETTE[(hash >>> 5) % CORNER_BLUSH_PALETTE.length],
        expression,
        glasses: normalizeCornerGlasses(v.glasses),
        facialHair,
        eyeShape,
        browArch,
        noseProfile,
        ageCharacter,
        earrings,
      },
      hairStyle,
      hairColor,
      headgear,
      headgearColor: v.hatColorHex || KAZUO_OGA_PALETTE.agedBamboo,
      attire: {
        style: attireStyle,
        primaryColor: v.primaryClothHex,
        secondaryColor: v.secondaryClothHex,
        accentColor: v.accentClothHex,
        trouserColor: v.trouserHex,
        shoeColor: v.shoeHex,
      },
      heldProp,
    },
    motionSignature: resolveCornerMotionSignature(v, ageCharacter, heldProp),
  }
}

const CORNER_HERO_PERSONAS: readonly HeroPersonaCatalogEntry[] = (
  rawCornerVillagers.villagers as RawCornerVillagerJson[]
).map((v, idx) => hydrateCornerVillagerToCatalogEntry(v, idx))

export const HERO_PERSONAS_CATALOG: readonly HeroPersonaCatalogEntry[] = [
  ...CORE_HERO_PERSONAS,
  ...CORNER_HERO_PERSONAS,
]

// ============================================================================
// 2. Extended Vernacular Highland Archetypes for Dynamic LLM Simulation Agents
//    (Red Dao `Khăn đỏ`, Shan Tuyết Tea Harvesters, Hát Then Musicians,
//     Rượu Men Lá Distillers, Thầy Tào Ritual Masters & Highland Artisans)
// ============================================================================

export const EXTENDED_SIMULATION_ARCHETYPES: readonly HeroPersonaCatalogEntry[] = [
  // A. Red Dao Brocade & Herbalist Woman (`khan_do_dao_turban` + `dao_do_ceremonial_tunic`)
  {
    id: 'sim_archetype_red_dao_woman',
    name: 'Chị Triệu Thị Hồng',
    shortName: 'Thị Hồng',
    fullName: 'Chị Triệu Thị Hồng',
    roleTitle: 'Red Dao Brocade & Forest Herbalist (Khăn Đỏ)',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Không Gian Văn Hóa Tày – Dao Ven Đồi Tây',
    pronunciatio: '🌺',
    currently: 'Sharing Red Dao embroidered brocade & forest herbs along Trần Nhật Duật',
    walkSpeedMps: 1.16,
    initialU: 0.28,
    routePoints: [
      [-616.0, 250.0],
      [-596.0, 246.0],
      [-578.0, 254.0],
      [-584.0, 272.0],
      [-608.0, 270.0],
    ],
    routeClosed: true,
    laneOffsetM: 0.0,
    pauseStations: [0.24, 0.72],
    appearance: {
      stature: 'average',
      heightM: 1.59,
      bodyBuild: 'slender',
      widthScale: 0.96,
      face: {
        skinTone: '#e2b38c',
        irisColor: '#35241b',
        blushColor: '#e58c82',
        expression: 'warm_smile',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'almond_gentle',
        browArch: 'soft_arch',
        noseProfile: 'button',
        ageCharacter: 'adult',
        earrings: 'dao_tassel_stud',
      },
      hairStyle: 'dao_shaved_forehead',
      hairColor: '#211f25',
      headgear: 'khan_do_dao_turban',
      headgearColor: '#c82624',
      attire: {
        style: 'dao_do_ceremonial_tunic',
        primaryColor: '#232c43',
        secondaryColor: '#8f2224',
        accentColor: '#deb048',
        trouserColor: '#1f283d',
        shoeColor: '#9c362e',
      },
      heldProp: 'woven_brocade_basket',
    },
    motionSignature: {
      strideCadenceScale: 0.95,
      postureWarmth: 0.91,
      stationPose: 'waving',
      secondaryStationPose: 'conversing',
      stationPauseDurationSec: 3.3,
      stationGazePitchRad: -0.02,
      stationGazeSweepRad: 0.28,
      gazeScanPattern: 'social_horizon',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // B. Shan Tuyết Ancient Tea Harvester (`shan_tea_harvester_tunic` + `shan_tea_gui_basket`)
  {
    id: 'sim_archetype_shan_tea_harvester',
    name: 'Bà Hoàng Thị Ngân',
    shortName: 'Bà Ngân',
    fullName: 'Bà Hoàng Thị Ngân',
    roleTitle: 'Chè Shan Tuyết Cổ Thụ Harvester',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Đồi Chè Shan Tuyết Cổ Thụ Na Hang',
    pronunciatio: '🍵',
    currently: 'Carrying silvery Shan Tuyết tea buds in a woven bamboo Gùi back-basket',
    walkSpeedMps: 1.09,
    initialU: 0.62,
    routePoints: [
      [-622.0, 242.0],
      [-604.0, 248.0],
      [-586.0, 262.0],
      [-574.0, 278.0],
    ],
    laneOffsetM: 1.05,
    pauseStations: [0.18, 0.66],
    appearance: {
      stature: 'short',
      heightM: 1.55,
      bodyBuild: 'slender',
      widthScale: 0.96,
      face: {
        skinTone: '#dba980',
        irisColor: '#38281d',
        blushColor: '#d88c7e',
        expression: 'warm_smile',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'round_warm',
        browArch: 'soft_arch',
        noseProfile: 'button',
        ageCharacter: 'adult',
        earrings: 'silver_hoop',
      },
      hairStyle: 'tay_chignon_bun',
      hairColor: '#353136',
      headgear: 'non_la_conical',
      headgearColor: '#d8c189',
      attire: {
        style: 'shan_tea_harvester_tunic',
        primaryColor: '#31496b',
        secondaryColor: '#4c3828',
        accentColor: '#88a86c',
        trouserColor: '#263854',
        shoeColor: '#574131',
      },
      heldProp: 'shan_tea_gui_basket',
    },
    motionSignature: {
      strideCadenceScale: 0.91,
      postureWarmth: 0.88,
      stationPose: 'roasting_tea',
      secondaryStationPose: 'waving',
      stationPauseDurationSec: 3.4,
      stationGazePitchRad: 0.08,
      stationGazeSweepRad: 0.24,
      gazeScanPattern: 'social_horizon',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // C. Tày Hát Then & Đàn Tính Musician (`tay_cham_indigo_tunic` + `dan_tinh_lute`)
  {
    id: 'sim_archetype_hat_then_musician',
    name: 'Nghệ nhân Anh Đạo',
    shortName: 'Anh Đạo',
    fullName: 'Nghệ nhân Nông Văn Đạo',
    roleTitle: 'Tày Hát Then & Đàn Tính Musician',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Bản Tày Homestay & Sân Cây Nêu',
    pronunciatio: '🪕',
    currently: 'Performing Hát Then melodies on a two-stringed gourd Đàn Tính lute',
    walkSpeedMps: 1.18,
    initialU: 0.38,
    routePoints: [
      [-517.2, 291.0],
      [-568.3, 317.1],
      [-617.4, 341.6],
      [-670.2, 364.2],
    ],
    laneOffsetM: 1.35,
    pauseStations: [0.28, 0.74],
    appearance: {
      stature: 'average',
      heightM: 1.67,
      bodyBuild: 'slender',
      widthScale: 0.97,
      face: {
        skinTone: '#e2b58e',
        irisColor: '#32231b',
        blushColor: '#df8c7d',
        expression: 'serene',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'almond_gentle',
        browArch: 'soft_arch',
        noseProfile: 'straight_bridge',
        ageCharacter: 'adult',
        earrings: 'none',
      },
      hairStyle: 'short_parted',
      hairColor: '#231e21',
      headgear: 'khan_cham_tay',
      headgearColor: KAZUO_OGA_PALETTE.tayIndigo,
      attire: {
        style: 'tay_cham_indigo_tunic',
        primaryColor: '#273a5c',
        secondaryColor: '#b5443a',
        accentColor: KAZUO_OGA_PALETTE.lanternAmber,
        trouserColor: '#1f2e49',
        shoeColor: '#3c2c22',
      },
      heldProp: 'dan_tinh_lute',
    },
    motionSignature: {
      strideCadenceScale: 0.96,
      postureWarmth: 0.93,
      stationPose: 'playing_dan_tinh',
      secondaryStationPose: 'waving',
      stationPauseDurationSec: 4.4,
      stationGazePitchRad: 0.02,
      stationGazeSweepRad: 0.25,
      gazeScanPattern: 'social_horizon',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // D. Tày Rượu Men Lá Master Distiller (`tay_cham_indigo_tunic` + `bamboo_wine_ladle`)
  {
    id: 'sim_archetype_ruou_distiller',
    name: 'Ông Nông Văn Phúc',
    shortName: 'Ông Phúc',
    fullName: 'Ông Nông Văn Phúc',
    roleTitle: 'Tày Rượu Men Lá Master Distiller',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Xưởng Chưng Cất Rượu Men Lá Na Hang',
    pronunciatio: '🍶',
    currently: 'Delivering forest-herb men lá corn wine from the stilt distillery',
    walkSpeedMps: 1.16,
    initialU: 0.44,
    routePoints: [
      [-618.0, 260.0],
      [-592.0, 268.0],
      [-568.3, 292.0],
      [-545.0, 304.0],
    ],
    laneOffsetM: 1.15,
    pauseStations: [0.12, 0.58],
    appearance: {
      stature: 'average',
      heightM: 1.66,
      bodyBuild: 'stocky',
      widthScale: 1.07,
      face: {
        skinTone: '#d9a982',
        irisColor: '#36261c',
        blushColor: '#d98a7c',
        expression: 'warm_smile',
        glasses: 'none',
        facialHair: 'mustache',
        eyeShape: 'round_warm',
        browArch: 'kind_droop',
        noseProfile: 'broad_warm',
        ageCharacter: 'adult',
        earrings: 'none',
      },
      hairStyle: 'cropped_neat',
      hairColor: '#2a2729',
      headgear: 'khan_cham_tay',
      headgearColor: KAZUO_OGA_PALETTE.tayIndigo,
      attire: {
        style: 'tay_cham_indigo_tunic',
        primaryColor: '#2d4163',
        secondaryColor: '#1d2536',
        accentColor: KAZUO_OGA_PALETTE.agedBamboo,
        trouserColor: '#23324d',
        shoeColor: '#4a382b',
      },
      heldProp: 'bamboo_wine_ladle',
    },
    motionSignature: {
      strideCadenceScale: 0.94,
      postureWarmth: 0.85,
      stationPose: 'distilling_wine',
      secondaryStationPose: 'conversing',
      stationPauseDurationSec: 3.6,
      stationGazePitchRad: 0.09,
      stationGazeSweepRad: 0.22,
      gazeScanPattern: 'social_horizon',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // E. Dao Lễ Cấp Sắc Ritual & Temple Master (`dao_ritual_crown` + `dao_shaman_ritual_robe`)
  {
    id: 'sim_archetype_dao_ritual_master',
    name: 'Thầy Tào Bàn Văn Lý',
    shortName: 'Thầy Bàn Lý',
    fullName: 'Thầy Tào Bàn Văn Lý',
    roleTitle: 'Dao Lễ Cấp Sắc Bell & Drum Master',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Sân Lễ Hội Chuông Trống Người Dao & Đền Pác Tạ',
    pronunciatio: '🥁',
    currently: 'Leading the bronze chuông Dao bell & festival drum procession around Cây Nêu',
    walkSpeedMps: 1.12,
    initialU: 0.81,
    routePoints: [
      [-594.0, 250.0],
      [-578.0, 248.0],
      [-574.0, 264.0],
      [-590.0, 266.0],
    ],
    routeClosed: true,
    laneOffsetM: 0.0,
    pauseStations: [0.3, 0.8],
    appearance: {
      stature: 'tall',
      heightM: 1.7,
      bodyBuild: 'athletic',
      widthScale: 1.03,
      face: {
        skinTone: '#dba980',
        irisColor: '#332319',
        blushColor: '#d68576',
        expression: 'serene',
        glasses: 'none',
        facialHair: 'wispy_beard',
        eyeShape: 'wise_narrow',
        browArch: 'kind_droop',
        noseProfile: 'straight_bridge',
        ageCharacter: 'elder',
        earrings: 'none',
      },
      hairStyle: 'elder_silver_bun',
      hairColor: '#666368',
      headgear: 'dao_ritual_crown',
      headgearColor: '#d8b45c',
      attire: {
        style: 'dao_shaman_ritual_robe',
        primaryColor: '#222838',
        secondaryColor: '#9e2a28',
        accentColor: '#dfc06b',
        trouserColor: '#1f283b',
        shoeColor: '#8c352d',
      },
      heldProp: 'dao_drum_beater_bell',
    },
    motionSignature: {
      strideCadenceScale: 0.88,
      postureWarmth: 0.76,
      stationPose: 'drumming_ritual',
      secondaryStationPose: 'conversing',
      stationPauseDurationSec: 4.0,
      stationGazePitchRad: 0.03,
      stationGazeSweepRad: 0.22,
      gazeScanPattern: 'social_horizon',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // F. Highland Bamboo Flute Youth (`bamboo_flute_sao`)
  {
    id: 'sim_archetype_flute_youth',
    name: 'Em Hoàng Văn Sính',
    shortName: 'Em Sính',
    fullName: 'Em Hoàng Văn Sính',
    roleTitle: 'Sông Gâm Valley Bamboo Flute Player',
    corridorId: 'camping_meadow_overlook',
    focalZone: 'camping_meadow_overlook',
    homeHub: 'Bãi Bồi Sông Gâm & Đồng Cỏ Bản Tày',
    pronunciatio: '🪈',
    currently: 'Playing highland Sáo Trúc bamboo flute melodies across the riverside meadow',
    walkSpeedMps: 1.28,
    initialU: 0.45,
    routePoints: [
      [-617.2, 487.1],
      [-605.5, 497.5],
      [-611.8, 512.5],
      [-628.2, 505.2],
      [-627.4, 490.4],
    ],
    routeClosed: true,
    laneOffsetM: 0.0,
    pauseStations: [0.28, 0.78],
    appearance: {
      stature: 'short',
      heightM: 1.44,
      bodyBuild: 'slender',
      widthScale: 0.91,
      face: {
        skinTone: '#e5b68f',
        irisColor: '#2d2119',
        blushColor: '#e48f80',
        expression: 'cheerful',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'bright_child',
        browArch: 'soft_arch',
        noseProfile: 'button',
        ageCharacter: 'youth',
        earrings: 'none',
      },
      hairStyle: 'windswept_fringe',
      hairColor: '#251e1b',
      headgear: 'none',
      headgearColor: KAZUO_OGA_PALETTE.tayIndigo,
      attire: {
        style: 'tay_cham_indigo_tunic',
        primaryColor: KAZUO_OGA_PALETTE.tayIndigo,
        secondaryColor: KAZUO_OGA_PALETTE.bambooJade,
        accentColor: KAZUO_OGA_PALETTE.creamMarking,
        trouserColor: '#253552',
        shoeColor: '#443225',
      },
      heldProp: 'bamboo_flute_sao',
    },
    motionSignature: {
      strideCadenceScale: 1.15,
      postureWarmth: 0.9,
      stationPose: 'playing_flute',
      secondaryStationPose: 'waving',
      stationPauseDurationSec: 4.1,
      stationGazePitchRad: -0.05,
      stationGazeSweepRad: 0.25,
      gazeScanPattern: 'social_horizon',
      locomotionRunBlendBase: 0.06,
      skipBurstAmplitude: 0.12,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },

  // G. Highland Watermill & Iron Forge Blacksmith (`forging_tongs_hammer`)
  {
    id: 'sim_archetype_blacksmith',
    name: 'Bác Đặng Văn Cường',
    shortName: 'Bác Cường',
    fullName: 'Bác Đặng Văn Cường',
    roleTitle: 'Tày–Dao Agricultural Tool Blacksmith',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Lò Rèn Cọn Nước Ven Suối Bản Tày',
    pronunciatio: '⚒️',
    currently: 'Forging tempered highland sickles & ploughshares by the waterwheel trip-hammer',
    walkSpeedMps: 1.2,
    initialU: 0.52,
    routePoints: [
      [-618.0, 260.0],
      [-592.0, 268.0],
      [-568.3, 292.0],
      [-545.0, 304.0],
    ],
    laneOffsetM: 1.2,
    pauseStations: [0.22, 0.68],
    appearance: {
      stature: 'average',
      heightM: 1.69,
      bodyBuild: 'stocky',
      widthScale: 1.14,
      face: {
        skinTone: '#ce9970',
        irisColor: '#2a1f19',
        blushColor: '#c97b68',
        expression: 'focused',
        glasses: 'none',
        facialHair: 'mustache',
        eyeShape: 'round_warm',
        browArch: 'determined',
        noseProfile: 'broad_warm',
        ageCharacter: 'adult',
        earrings: 'none',
      },
      hairStyle: 'cropped_neat',
      hairColor: '#2b2421',
      headgear: 'khan_cham_tay',
      headgearColor: '#3a2d26',
      attire: {
        style: 'river_fisher_shirt',
        primaryColor: '#4a3a30',
        secondaryColor: '#7a4b2b',
        accentColor: KAZUO_OGA_PALETTE.lanternAmber,
        trouserColor: '#2d333b',
        shoeColor: '#33251d',
      },
      heldProp: 'forging_tongs_hammer',
    },
    motionSignature: {
      strideCadenceScale: 0.96,
      postureWarmth: 0.72,
      stationPose: 'forging_iron',
      secondaryStationPose: 'waving',
      stationPauseDurationSec: 3.7,
      stationGazePitchRad: 0.14,
      stationGazeSweepRad: 0.18,
      gazeScanPattern: 'social_horizon',
      locomotionRunBlendBase: 0,
      skipBurstAmplitude: 0,
      trayStabilizeUpperBody: false,
      pinwheelVelocitySpinGain: 0,
    },
  },
]

const SKIN_TONE_VARIATIONS = [
  '#ecc3a0',
  '#e4b992',
  '#ddb089',
  '#d6a37a',
  '#cf996f',
  '#e8bda0',
] as const

const IRIS_TONE_VARIATIONS = [
  '#2b211b',
  '#35251d',
  '#3c2b21',
  '#261e1a',
] as const

interface OptionalRichAgentFields {
  occupation?: string | null
  learned?: string | null
  lifestyle?: string | null
  act_description?: string | null
  bio?: string | null
}

function selectArchetypeForAgent(
  hay: string,
  age: number | null,
  hash: number,
): HeroPersonaCatalogEntry {
  // 1. Explicit child / school student detection (`5.2`-head child canon!)
  if (
    (age !== null && age > 0 && age <= 13) ||
    hay.includes('bé ') ||
    hay.includes('be ha') ||
    hay.includes('bé hà') ||
    hay.includes('school') ||
    hay.includes('student') ||
    hay.includes('học sinh') ||
    hay.includes('pinwheel') ||
    hay.includes('chong chóng')
  ) {
    return HERO_PERSONAS_CATALOG[7] // Bé Hà
  }

  // 2. Red Dao (`Khăn đỏ` + `dao_do_ceremonial_tunic`)
  if (
    hay.includes('dao đỏ') ||
    hay.includes('red dao') ||
    hay.includes('khăn đỏ') ||
    hay.includes('khan do') ||
    hay.includes('em pà') ||
    hay.includes('em_pa') ||
    hay.includes('nẹp bạc') ||
    hay.includes('chùm bông') ||
    hay.includes('triệu thị') ||
    (hay.includes('dao') &&
      (hay.includes('thêu') || hay.includes('herbal') || hay.includes('thuốc') || hay.includes('turban')))
  ) {
    return EXTENDED_SIMULATION_ARCHETYPES[0] // Red Dao Woman
  }

  // 3. Dao / Temple Ritual Master (`Thầy Tào`, `Lễ Cấp Sắc`, `Đền Pác Tạ`)
  if (
    hay.includes('thầy tào') ||
    hay.includes('thay tao') ||
    hay.includes('thầy tâm') ||
    hay.includes('thay_tam') ||
    hay.includes('cấp sắc') ||
    hay.includes('ritual') ||
    hay.includes('shaman') ||
    hay.includes('chuông') ||
    hay.includes('trống') ||
    hay.includes('pác tạ') ||
    hay.includes('pac ta')
  ) {
    return EXTENDED_SIMULATION_ARCHETYPES[4] // Dao Ritual Master
  }

  // 4. Hát Then & Đàn Tính Musician
  if (
    hay.includes('hát then') ||
    hay.includes('hat then') ||
    hay.includes('đàn tính') ||
    hay.includes('dan tinh') ||
    hay.includes('anh đạo') ||
    hay.includes('anh_dao') ||
    hay.includes('lute') ||
    hay.includes('musician') ||
    hay.includes('nghệ nhân then')
  ) {
    return EXTENDED_SIMULATION_ARCHETYPES[2] // Hát Then Musician
  }

  // 5. Bamboo Flute Player (`Sáo trúc`)
  if (
    hay.includes('sáo trúc') ||
    hay.includes('sao truc') ||
    hay.includes('flute') ||
    hay.includes('chăn trâu')
  ) {
    return EXTENDED_SIMULATION_ARCHETYPES[5] // Highland Flute Youth
  }

  // 6. Shan Tuyết Tea Harvester / Roaster
  if (
    hay.includes('shan tuyết') ||
    hay.includes('shan tuyet') ||
    hay.includes('đồi chè') ||
    hay.includes('hái chè') ||
    hay.includes('sao chè') ||
    hay.includes('tea harvest') ||
    hay.includes('tea roast') ||
    hay.includes('linh tày') ||
    hay.includes('linh_tay') ||
    hay.includes('gùi')
  ) {
    return EXTENDED_SIMULATION_ARCHETYPES[1] // Shan Tuyết Tea Harvester
  }

  // 7. Tày Rượu Men Lá Distiller
  if (
    hay.includes('rượu') ||
    hay.includes('men lá') ||
    hay.includes('men la') ||
    hay.includes('distill') ||
    hay.includes('chưng cất')
  ) {
    return EXTENDED_SIMULATION_ARCHETYPES[3] // Rượu Men Lá Distiller
  }

  // 8. Highland Blacksmith / Forge
  if (
    hay.includes('lò rèn') ||
    hay.includes('thợ rèn') ||
    hay.includes('blacksmith') ||
    hay.includes('forge') ||
    hay.includes('anvil')
  ) {
    return EXTENDED_SIMULATION_ARCHETYPES[6] // Blacksmith
  }

  // 9. 220kV Grid / Switchyard / Turbine Engineer
  if (
    hay.includes('220kv') ||
    hay.includes('220') ||
    hay.includes('switchyard') ||
    hay.includes('trạm biến áp') ||
    hay.includes('grid') ||
    hay.includes('anh tuấn') ||
    hay.includes('multimeter') ||
    hay.includes('busbar')
  ) {
    return HERO_PERSONAS_CATALOG[2] // Anh Tuấn
  }

  // 10. EVN Dam & Spillway Inspector
  if (
    hay.includes('dam') ||
    hay.includes('spillway') ||
    hay.includes('đập') ||
    hay.includes('xả lũ') ||
    hay.includes('evn') ||
    hay.includes('piezometer') ||
    hay.includes('kỹ sư minh') ||
    hay.includes('kien_kysu') ||
    hay.includes('kiên kỹ sư') ||
    hay.includes('hydro') ||
    hay.includes('powerhouse') ||
    hay.includes('turbine')
  ) {
    return HERO_PERSONAS_CATALOG[0] // Kỹ sư Minh
  }

  // 11. Tày Brocade Weaver / Indigo Artisan
  if (
    hay.includes('weav') ||
    hay.includes('thổ cẩm') ||
    hay.includes('tho cam') ||
    hay.includes('dệt') ||
    hay.includes('khung cửi') ||
    hay.includes('loom') ||
    hay.includes('bà liên') ||
    hay.includes('chàm') ||
    hay.includes('indigo') ||
    hay.includes('tày')
  ) {
    return HERO_PERSONAS_CATALOG[1] // Bà Liên
  }

  // 12. Lakeview Café Barista / Baker
  if (
    hay.includes('barista') ||
    hay.includes('cà phê') ||
    hay.includes('ca phe') ||
    hay.includes('coffee') ||
    hay.includes('cafe') ||
    hay.includes('café') ||
    hay.includes('phin') ||
    hay.includes('la cà') ||
    hay.includes('chị hương') ||
    hay.includes('mai_cafe') ||
    hay.includes('co_lan') ||
    hay.includes('cô lan') ||
    hay.includes('bánh ngô') ||
    hay.includes('baker')
  ) {
    return HERO_PERSONAS_CATALOG[3] // Chị Hương
  }

  // 13. Bamboo Rod Angler vs Sông Gâm Basket Fisherman
  if (
    hay.includes('bamboo rod') ||
    hay.includes('bamboo pole') ||
    hay.includes('bobber') ||
    hay.includes('cần câu') ||
    hay.includes('casting')
  ) {
    return HERO_PERSONAS_CATALOG[9] ?? HERO_PERSONAS_CATALOG[4] // Chú Thuận (`bamboo_fishing_rod`)
  }

  if (
    hay.includes('fish') ||
    hay.includes('làng chài') ||
    hay.includes('bè cá') ||
    hay.includes('đó tre') ||
    hay.includes('angler') ||
    hay.includes('ông páo') ||
    hay.includes('ngư dân')
  ) {
    return HERO_PERSONAS_CATALOG[4] // Ông Páo
  }

  // 14. Tour Boat Skipper / Captain
  if (
    hay.includes('boat') ||
    hay.includes('skipper') ||
    hay.includes('captain') ||
    hay.includes('thuyền') ||
    hay.includes('bến') ||
    hay.includes('marina') ||
    hay.includes('anh đức') ||
    hay.includes('bac_hung') ||
    hay.includes('bác hùng')
  ) {
    return HERO_PERSONAS_CATALOG[5] // Anh Đức
  }

  // 15. Plein-Air Landscape Painter / Sketch Artist
  if (
    hay.includes('paint') ||
    hay.includes('sketch') ||
    hay.includes('artist') ||
    hay.includes('họa sĩ') ||
    hay.includes('gouache') ||
    hay.includes('watercolor') ||
    hay.includes('easel') ||
    hay.includes('cô mai') ||
    hay.includes('camp')
  ) {
    return HERO_PERSONAS_CATALOG[6] // Cô Mai
  }

  // 16. Deterministic fallback across all 15 rich Na Hang + Tày–Dao archetypes
  const combinedPoolSize = HERO_PERSONAS_CATALOG.length + EXTENDED_SIMULATION_ARCHETYPES.length
  const pick = hash % combinedPoolSize
  return pick < HERO_PERSONAS_CATALOG.length
    ? HERO_PERSONAS_CATALOG[pick]
    : EXTENDED_SIMULATION_ARCHETYPES[pick - HERO_PERSONAS_CATALOG.length]
}

/**
 * Deterministically maps any Django/Reverie or FastAPI simulation `Agent` onto a rich 7D+
 * `GhibliCharacterSpec` + `HeroPersonaMotionSignature` using name, occupation, innate traits,
 * age, and live activity keywords.
 */
export function resolveSimulationAgentStudioSpec(
  agent: Agent,
  index: number,
): ResolvedSimulationAgentStudioSpec {
  const extra = agent as Agent & OptionalRichAgentFields
  const hay = [
    agent.id,
    agent.name,
    agent.first_name ?? '',
    agent.last_name ?? '',
    agent.innate ?? '',
    agent.currently ?? '',
    extra.occupation ?? '',
    extra.learned ?? '',
    extra.lifestyle ?? '',
    extra.act_description ?? '',
    extra.bio ?? '',
  ]
    .join(' ')
    .toLowerCase()

  const seedKey = `${agent.id || agent.name || 'agent'}:${index}`
  const hash = hashPersonaSeedFNV1a(seedKey)
  const archetype = selectArchetypeForAgent(hay, agent.age, hash)
  const baseApp = archetype.appearance

  // Resolve age character & stature adaptation when simulation supplies explicit `agent.age`
  let ageCharacter: GhibliAgeCharacter = baseApp.face.ageCharacter ?? 'adult'
  let stature: GhibliStature = baseApp.stature
  let heightM = baseApp.heightM

  if (agent.age !== null && Number.isFinite(agent.age) && agent.age > 0) {
    if (agent.age <= 13) {
      ageCharacter = 'child'
      stature = 'short'
      heightM = 1.22 + ((hash % 9) / 8) * 0.1
    } else if (agent.age <= 19) {
      ageCharacter = 'youth'
      stature = 'short'
      heightM = 1.46 + ((hash % 9) / 8) * 0.1
    } else if (agent.age >= 60) {
      ageCharacter = 'elder'
      if (stature === 'tall') stature = 'average'
      heightM = Math.min(heightM, 1.62) - ((hash % 5) * 0.01)
    } else {
      // Subtle ±2.5cm deterministic variation so multiple agents sharing an archetype stay unique
      heightM = Math.max(1.48, Math.min(1.82, heightM + (((hash >>> 3) % 11) - 5) * 0.005))
    }
  }

  // Keyword overrides for specific cultural props/details mentioned in live LLM activity text
  let heldProp: GhibliHeldProp = baseApp.heldProp
  let headgear: GhibliHeadgear = baseApp.headgear
  let headgearColor = baseApp.headgearColor
  const hairStyle: GhibliHairStyle =
    ageCharacter === 'elder' && baseApp.hairStyle === 'wavy_bob'
      ? 'elder_silver_bun'
      : baseApp.hairStyle
  const hairColor =
    ageCharacter === 'elder' && !baseApp.hairColor.startsWith('#5') && !baseApp.hairColor.startsWith('#6')
      ? '#595552'
      : baseApp.hairColor

  if (hay.includes('sao chè') || hay.includes('tea roast')) {
    heldProp = 'tea_roasting_paddle'
  } else if (hay.includes('khung cửi') || hay.includes('weaving loom')) {
    heldProp = 'loom_shuttle_beater'
  } else if (
    hay.includes('bamboo rod') ||
    hay.includes('bamboo pole') ||
    hay.includes('cần câu')
  ) {
    heldProp = 'bamboo_fishing_rod'
  } else if (hay.includes('sáo') || hay.includes('flute')) {
    heldProp = 'bamboo_flute_sao'
  } else if (hay.includes('đàn tính') || hay.includes('dan tinh')) {
    heldProp = 'dan_tinh_lute'
  } else if (hay.includes('khăn chàm') && headgear === 'non_la_conical') {
    headgear = 'khan_cham_tay'
    headgearColor = KAZUO_OGA_PALETTE.tayIndigo
  }

  const expression: GhibliFacialExpression =
    hay.includes('chat') || hay.includes('convers') || hay.includes('greet') || hay.includes('trò chuyện')
      ? 'warm_smile'
      : baseApp.face.expression

  const glasses: GhibliGlassesStyle =
    hay.includes('glasses') || hay.includes('kính')
      ? baseApp.headgear === 'evn_hard_hat'
        ? 'safety_clear'
        : 'round_wire'
      : (baseApp.face.glasses ?? 'none')

  const facialHair: GhibliFacialHairStyle =
    ageCharacter === 'child' || ageCharacter === 'youth'
      ? 'none'
      : (baseApp.face.facialHair ?? 'none')

  const eyeShape: GhibliEyeShape =
    ageCharacter === 'child'
      ? 'bright_child'
      : ageCharacter === 'elder'
        ? 'wise_narrow'
        : (baseApp.face.eyeShape ?? 'round_warm')

  const browArch: GhibliBrowArch = baseApp.face.browArch ?? 'soft_arch'
  const noseProfile: GhibliNoseProfile = baseApp.face.noseProfile ?? 'straight_bridge'
  const earrings: GhibliEarringStyle = baseApp.face.earrings ?? 'none'

  // Subtle deterministic skin/iris variation only for generic un-named simulation agents
  const isCanonicalHeroMatch = HERO_PERSONAS_CATALOG.some(
    (p) => p.id === agent.id || hay.includes(p.name.toLowerCase()),
  )
  const skinTone = isCanonicalHeroMatch
    ? baseApp.face.skinTone
    : SKIN_TONE_VARIATIONS[(hash >>> 5) % SKIN_TONE_VARIATIONS.length]
  const irisColor = isCanonicalHeroMatch
    ? baseApp.face.irisColor
    : IRIS_TONE_VARIATIONS[(hash >>> 8) % IRIS_TONE_VARIATIONS.length]

  const face: GhibliFaceSpec = {
    skinTone,
    irisColor,
    blushColor: baseApp.face.blushColor,
    expression,
    glasses,
    facialHair,
    eyeShape,
    browArch,
    noseProfile,
    ageCharacter,
    earrings,
  }

  const attire: GhibliAttireSpec = { ...baseApp.attire }
  const bodyBuild: GhibliBodyBuild = baseApp.bodyBuild
  const widthScale = baseApp.widthScale

  const spec: GhibliCharacterSpec = {
    stature,
    heightM,
    bodyBuild,
    widthScale,
    face,
    hairStyle,
    hairColor,
    headgear,
    headgearColor,
    attire,
    heldProp,
  }

  const motionSignature: HeroPersonaMotionSignature = {
    ...archetype.motionSignature,
    strideCadenceScale:
      ageCharacter === 'child'
        ? 1.3
        : ageCharacter === 'elder'
          ? Math.min(0.9, archetype.motionSignature.strideCadenceScale)
          : archetype.motionSignature.strideCadenceScale,
    locomotionRunBlendBase:
      ageCharacter === 'child' ? Math.max(0.12, archetype.motionSignature.locomotionRunBlendBase) : 0,
    skipBurstAmplitude:
      ageCharacter === 'child' ? Math.max(0.22, archetype.motionSignature.skipBurstAmplitude) : 0,
    trayStabilizeUpperBody: heldProp === 'phin_coffee_tray',
    pinwheelVelocitySpinGain: heldProp === 'school_satchel_pinwheel' ? 4.4 : 0,
  }

  return {
    ...spec,
    archetypeId: archetype.id,
    roleTitle: extra.occupation?.trim() || archetype.roleTitle,
    corridorId: archetype.corridorId,
    focalZone: archetype.focalZone,
    homeHub: archetype.homeHub,
    pronunciatio:
      agent.pronunciatio && agent.pronunciatio.trim().length > 0
        ? agent.pronunciatio.trim()
        : archetype.pronunciatio,
    walkSpeedMps:
      ageCharacter === 'child'
        ? 1.46
        : ageCharacter === 'elder'
          ? Math.min(1.12, archetype.walkSpeedMps)
          : archetype.walkSpeedMps,
    routePoints: archetype.routePoints,
    routeClosed: archetype.routeClosed,
    laneOffsetM: archetype.laneOffsetM,
    pauseStations: archetype.pauseStations,
    motionSignature,
    spec,
    appearance: spec,
  }
}
