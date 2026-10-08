/**
 * Na Hang Hydroelectric Dam & Tày Valley — Phase 5B & Phase 5C
 * - Phase 5B: Arc-length C² centripetal Catmull-Rom routes, cubic/quadratic road-junction fillets,
 *   frame-rate-independent exponential damping (`1 - Math.exp(-stiffness * dt)`), zero-GC loop.
 * - Phase 5C: 7-dimension individualized Studio Ghibli / Nintendo 3D personas walking flush
 *   (`shoeSoleOffset = +0.005m`) on `world.getWalkableHeight(x, z)`, concentrated 100% (>= 85%)
 *   into the 4 primary kinetic corridors of Na Hang.
 */
import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from './contracts'
import {
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from './GhibliMaterials'
import {
  animateGhibliCharacterWalkZeroGC,
  buildGhibliCharacterRig,
  type BuiltGhibliCharacterRig,
  type GhibliAttireStyle,
  type GhibliHeadgear,
  type GhibliHeldProp,
} from './objects/GhibliCharacterRig'
import type { Agent } from '../api/simulations'

export const SHOE_SOLE_OFFSET_M = 0.005
/** Readable Ghibli/Nintendo diorama scale — strictly shorter than 2.6m–3.2m doorways & boat cabins */
export const PERSONA_DIORAMA_SCALE = 1.38

export type CorridorFocalId =
  | 'town_cafe_promenade'
  | 'bridge_pier_waterfront'
  | 'dam_spillway_grid'
  | 'camping_meadow_overlook'

export interface PersonaCorridorDef {
  id: string
  name: string
  focalZone?: CorridorFocalId
  /** 2D horizontal diorama waypoints `[x, z]` in meters */
  points: readonly [number, number][]
  /** True when `points` already form a non-crossing closed loop; false for two-way street/bridge spines */
  closed?: boolean
  /** Corner-rounding fillet radius (`3.0m–5.0m`) at polyline junctions */
  filletRadiusM?: number
  /** Lane separation from road centerline (`m`) when turning an open road into a smooth two-way loop */
  laneOffsetM?: number
  defaultSpeedMps?: number
}

export interface PersonaWorldAccess {
  getWalkableHeight(x: number, z: number): number
  corridors?: PersonaCorridorDef[]
}

export type BadgeLodTier = 'near' | 'mid' | 'far'

// ============================================================================
// Phase 5C: 7-Dimension Individualized Persona Schema
// ============================================================================
export type PersonaStature = 'short' | 'average' | 'tall'
export type PersonaBodyBuild = 'slender' | 'athletic' | 'stocky' | 'plump'

export interface PersonaFaceSpec {
  skinTone: string
  irisColor: string
  blushColor: string
  expression: 'warm_smile' | 'focused' | 'cheerful' | 'serene'
  glasses?: 'round_wire' | 'safety_clear' | 'none'
  facialHair?: 'wispy_beard' | 'mustache' | 'none'
}

export type PersonaHairStyle =
  | 'tay_chignon_bun'
  | 'short_parted'
  | 'cropped_neat'
  | 'wavy_bob'
  | 'braided_pigtails'
  | 'windswept_fringe'

export type PersonaHeadgear = GhibliHeadgear

export type PersonaAttireStyle = GhibliAttireStyle

export interface PersonaAttireSpec {
  style: PersonaAttireStyle
  primaryColor: string
  secondaryColor: string
  accentColor: string
  trouserColor: string
  shoeColor: string
}

export type PersonaHeldProp = GhibliHeldProp

export interface PersonaAppearance7D {
  /** 1. Stature */
  stature: PersonaStature
  heightM: number
  /** 2. Body build */
  bodyBuild: PersonaBodyBuild
  widthScale: number
  /** 3. Warm skin tone & expressive 3D face */
  face: PersonaFaceSpec
  /** 4. Sculpted normal-softened 3D hairstyle */
  hairStyle: PersonaHairStyle
  hairColor: string
  /** 5. Regional / occupational 3D headgear */
  headgear: PersonaHeadgear
  headgearColor: string
  /** 6. Layered matte gouache vernacular/occupational attire */
  attire: PersonaAttireSpec
  /** 7. 3D held / worn daily-role prop */
  heldProp: PersonaHeldProp
}

export interface NaHangPersonaDef {
  id: string
  name: string
  shortName: string
  roleTitle: string
  corridorId: string
  focalZone: CorridorFocalId
  homeHub: string
  pronunciatio: string
  currently: string
  walkSpeedMps: number
  initialU: number
  /** Curated walkable `[x, z]` spine or closed loop inside one of the 4 primary focal corridors */
  routePoints: readonly [number, number][]
  routeClosed?: boolean
  laneOffsetM?: number
  /** Optional normalized arc-length stations `[0..1)` where the persona briefly pauses for local life */
  pauseStations: readonly number[]
  appearance: PersonaAppearance7D
}

// ============================================================================
// 4 Primary Kinetic Corridors (100% >= 85% Motion Concentration)
// ============================================================================
export const DEFAULT_NA_HANG_CORRIDORS: PersonaCorridorDef[] = [
  {
    id: 'town_cafe_promenade',
    name: 'Đường Trần Nhật Duật & La Cà Quán Promenade',
    focalZone: 'town_cafe_promenade',
    points: [
      [-517.2, 291.0],
      [-568.3, 317.1],
      [-617.4, 341.6],
      [-670.2, 364.2],
      [-653.9, 432.6],
      [-623.6, 506.5],
      [-581.5, 529.9],
      [-526.2, 475.8],
    ],
    closed: false,
    filletRadiusM: 4.2,
    laneOffsetM: 1.5,
    defaultSpeedMps: 1.28,
  },
  {
    id: 'bridge_pier_waterfront',
    name: 'Cầu Sông Gâm, Bến Hào Nam & Bè Cá Waterfront',
    focalZone: 'bridge_pier_waterfront',
    points: [
      [-371.8, -188.8],
      [-364.0, -195.0],
      [-357.2, -200.7],
      [-345.0, -240.0],
      [-334.4, -265.9],
    ],
    closed: false,
    filletRadiusM: 3.8,
    laneOffsetM: 1.35,
    defaultSpeedMps: 1.32,
  },
  {
    id: 'dam_spillway_grid',
    name: 'Đỉnh Đập Thủy Điện, Cầu Tràn & Trạm 220kV',
    focalZone: 'dam_spillway_grid',
    points: [
      [265.0, 148.0],
      [205.0, 51.1],
      [125.8, -72.9],
      [58.9, -89.3],
      [9.5, -91.5],
      [-57.4, -118.8],
      [-110.0, -162.0],
    ],
    closed: false,
    filletRadiusM: 4.5,
    laneOffsetM: 1.6,
    defaultSpeedMps: 1.38,
  },
  {
    id: 'camping_meadow_overlook',
    name: 'Na Hang Camping & Sông Gâm Riverside Meadow',
    focalZone: 'camping_meadow_overlook',
    points: [
      [-617.2, 487.1],
      [-605.5, 497.5],
      [-611.8, 512.5],
      [-628.2, 505.2],
      [-627.4, 490.4],
    ],
    closed: true,
    filletRadiusM: 3.6,
    laneOffsetM: 0.0,
    defaultSpeedMps: 1.12,
  },
]

// ============================================================================
// 8 Authentic Na Hang / Tuyên Quang 7D Personas
// ============================================================================
export const NA_HANG_PERSONAS: readonly NaHangPersonaDef[] = [
  {
    id: 'nahang_evn_inspector',
    name: 'Kỹ sư Trần Minh Đức',
    shortName: 'KS. Minh Đức',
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
      heightM: 1.75,
      bodyBuild: 'athletic',
      widthScale: 1.05,
      face: {
        skinTone: '#ddb18a',
        irisColor: '#2d231e',
        blushColor: '#d98a76',
        expression: 'focused',
        glasses: 'safety_clear',
        facialHair: 'none',
      },
      hairStyle: 'short_parted',
      hairColor: '#2a221f',
      headgear: 'evn_hard_hat',
      headgearColor: KAZUO_OGA_PALETTE.lanternAmber,
      attire: {
        style: 'evn_inspector_vest',
        primaryColor: KAZUO_OGA_PALETTE.steelBlueGrey,
        secondaryColor: '#d8963a',
        accentColor: KAZUO_OGA_PALETTE.creamMarking,
        trouserColor: '#36414f',
        shoeColor: '#3b2b22',
      },
      heldProp: 'dam_clipboard_gauge',
    },
  },
  {
    id: 'nahang_tay_weaver',
    name: 'Bà Nông Thị Mây',
    shortName: 'Bà Thị Mây',
    roleTitle: 'Tày Elder Brocade Weaver (Khăn Chàm)',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Bản Tày Ven Đồi Tây (Trần Nhật Duật)',
    pronunciatio: '🧶',
    currently: 'Carrying hand-dyed indigo brocade rolls from the Tày stilt loom',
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
      heightM: 1.51,
      bodyBuild: 'plump',
      widthScale: 1.13,
      face: {
        skinTone: '#e3b993',
        irisColor: '#322620',
        blushColor: '#dc9080',
        expression: 'warm_smile',
        glasses: 'round_wire',
        facialHair: 'none',
      },
      hairStyle: 'tay_chignon_bun',
      hairColor: '#4c4744',
      headgear: 'khan_cham_tay',
      headgearColor: KAZUO_OGA_PALETTE.tayIndigo,
      attire: {
        style: 'tay_cham_indigo_tunic',
        primaryColor: KAZUO_OGA_PALETTE.tayIndigo,
        secondaryColor: KAZUO_OGA_PALETTE.terracottaRoof,
        accentColor: KAZUO_OGA_PALETTE.creamMarking,
        trouserColor: '#253552',
        shoeColor: '#3d2c22',
      },
      heldProp: 'woven_brocade_basket',
    },
  },
  {
    id: 'nahang_grid_tech',
    name: 'Anh Lê Hoàng Nam',
    shortName: 'Anh Hoàng Nam',
    roleTitle: '220kV Switchyard & Turbine Grid Technician',
    corridorId: 'dam_spillway_grid',
    focalZone: 'dam_spillway_grid',
    homeHub: 'Trạm Biến Áp 220kV TĐ Tuyên Quang',
    pronunciatio: '⚡',
    currently: 'Logging 220kV busbar transformer thermals along DL 279',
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
      heightM: 1.68,
      bodyBuild: 'stocky',
      widthScale: 1.1,
      face: {
        skinTone: '#d6a47c',
        irisColor: '#2b221d',
        blushColor: '#cf8470',
        expression: 'focused',
        glasses: 'none',
        facialHair: 'mustache',
      },
      hairStyle: 'cropped_neat',
      hairColor: '#26201d',
      headgear: 'evn_hard_hat',
      headgearColor: KAZUO_OGA_PALETTE.tourBoatCream,
      attire: {
        style: 'hv_grid_coveralls',
        primaryColor: '#485c70',
        secondaryColor: KAZUO_OGA_PALETTE.darkStiltTimber,
        accentColor: KAZUO_OGA_PALETTE.lanternAmber,
        trouserColor: '#384858',
        shoeColor: '#33261f',
      },
      heldProp: 'hv_insulated_meter',
    },
  },
  {
    id: 'nahang_barista',
    name: 'Chị Hoàng Thu Thảo',
    shortName: 'Thu Thảo',
    roleTitle: 'La Cà Quán Garden Café Barista',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'La Cà Quán Riverside Garden Café',
    pronunciatio: '☕',
    currently: 'Serving hot phin drip coffee & Shan Tuyết tea on the riverside terrace',
    walkSpeedMps: 1.26,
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
      heightM: 1.6,
      bodyBuild: 'slender',
      widthScale: 0.93,
      face: {
        skinTone: '#ecc4a0',
        irisColor: '#362720',
        blushColor: '#e8968a',
        expression: 'cheerful',
        glasses: 'none',
        facialHair: 'none',
      },
      hairStyle: 'wavy_bob',
      hairColor: '#3b2920',
      headgear: 'none',
      headgearColor: KAZUO_OGA_PALETTE.hoaBanBlush,
      attire: {
        style: 'barista_linen_apron',
        primaryColor: KAZUO_OGA_PALETTE.richMoss,
        secondaryColor: KAZUO_OGA_PALETTE.tourBoatCream,
        accentColor: KAZUO_OGA_PALETTE.warmTimber,
        trouserColor: '#473c35',
        shoeColor: '#5c3e2b',
      },
      heldProp: 'phin_coffee_tray',
    },
  },
  {
    id: 'nahang_fisherman',
    name: 'Bác Ma Văn Sơn',
    shortName: 'Bác Văn Sơn',
    roleTitle: 'Bè Cá Cove Fisherman (Nón Lá)',
    corridorId: 'bridge_pier_waterfront',
    focalZone: 'bridge_pier_waterfront',
    homeHub: 'Bè Cá & Bến Làng Chài Hồ Na Hang',
    pronunciatio: '🐟',
    currently: 'Mending bamboo fish traps for the Sông Gâm specialty cage rafts',
    walkSpeedMps: 1.15,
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
      heightM: 1.63,
      bodyBuild: 'stocky',
      widthScale: 1.07,
      face: {
        skinTone: '#cf9a72',
        irisColor: '#2d231d',
        blushColor: '#c97f6c',
        expression: 'serene',
        glasses: 'none',
        facialHair: 'wispy_beard',
      },
      hairStyle: 'cropped_neat',
      hairColor: '#3e3a37',
      headgear: 'non_la_conical',
      headgearColor: KAZUO_OGA_PALETTE.agedBamboo,
      attire: {
        style: 'river_fisher_shirt',
        primaryColor: KAZUO_OGA_PALETTE.bambooJade,
        secondaryColor: KAZUO_OGA_PALETTE.agedBamboo,
        accentColor: KAZUO_OGA_PALETTE.palmThatch,
        trouserColor: '#3c423b',
        shoeColor: '#4d3524',
      },
      heldProp: 'bamboo_fish_trap',
    },
  },
  {
    id: 'nahang_boat_skipper',
    name: 'Anh Nguyễn Văn Hải',
    shortName: 'Thuyền trưởng Hải',
    roleTitle: 'Hào Nam Cove Tour Boat Skipper',
    corridorId: 'bridge_pier_waterfront',
    focalZone: 'bridge_pier_waterfront',
    homeHub: 'Bến Thuyền Du Lịch Hào Nam',
    pronunciatio: '🛥️',
    currently: 'Preparing mooring lines & welcoming reservoir cruise passengers',
    walkSpeedMps: 1.34,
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
      bodyBuild: 'athletic',
      widthScale: 1.04,
      face: {
        skinTone: '#d9a77f',
        irisColor: '#2b211b',
        blushColor: '#d48673',
        expression: 'cheerful',
        glasses: 'none',
        facialHair: 'none',
      },
      hairStyle: 'windswept_fringe',
      hairColor: '#2e241e',
      headgear: 'skipper_visored_cap',
      headgearColor: KAZUO_OGA_PALETTE.tourBoatTealTrim,
      attire: {
        style: 'skipper_life_vest',
        primaryColor: KAZUO_OGA_PALETTE.tourBoatCream,
        secondaryColor: KAZUO_OGA_PALETTE.terracottaRoof,
        accentColor: KAZUO_OGA_PALETTE.tourBoatTealTrim,
        trouserColor: KAZUO_OGA_PALETTE.tayIndigo,
        shoeColor: '#362a23',
      },
      heldProp: 'coiled_mooring_rope',
    },
  },
  {
    id: 'nahang_sketch_artist',
    name: 'Bạn Vũ Minh Châu',
    shortName: 'Minh Châu',
    roleTitle: 'Na Hang Camping Plein-Air Sketch Artist',
    corridorId: 'camping_meadow_overlook',
    focalZone: 'camping_meadow_overlook',
    homeHub: 'Na Hang Camping SE Bridgehead Meadow',
    pronunciatio: '🎨',
    currently: 'Painting gouache studies of Sông Gâm mist and the distant dam gorge',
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
      widthScale: 0.94,
      face: {
        skinTone: '#eac09c',
        irisColor: '#382820',
        blushColor: '#e59284',
        expression: 'serene',
        glasses: 'round_wire',
        facialHair: 'none',
      },
      hairStyle: 'windswept_fringe',
      hairColor: '#452f24',
      headgear: 'canvas_sun_hat',
      headgearColor: KAZUO_OGA_PALETTE.sandstoneCobble,
      attire: {
        style: 'plein_air_smock',
        primaryColor: KAZUO_OGA_PALETTE.strawOchre,
        secondaryColor: KAZUO_OGA_PALETTE.tourBoatTealTrim,
        accentColor: KAZUO_OGA_PALETTE.terracottaRoof,
        trouserColor: '#4b5649',
        shoeColor: '#573d2b',
      },
      heldProp: 'plein_air_sketchbook',
    },
  },
  {
    id: 'nahang_tay_schoolchild',
    name: 'Em Nông Thảo Linh',
    shortName: 'Bé Thảo Linh',
    roleTitle: 'Tày Valley Schoolchild',
    corridorId: 'bridge_pier_waterfront',
    focalZone: 'bridge_pier_waterfront',
    homeHub: 'Cầu Sông Gâm & Bản Tày Ven Đồi',
    pronunciatio: '🎐',
    currently: 'Skipping across Cầu Sông Gâm with a spinning bamboo pinwheel',
    walkSpeedMps: 1.46,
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
      heightM: 1.28,
      bodyBuild: 'slender',
      widthScale: 0.9,
      face: {
        skinTone: '#eabfa0',
        irisColor: '#2e221c',
        blushColor: '#eb9488',
        expression: 'cheerful',
        glasses: 'none',
        facialHair: 'none',
      },
      hairStyle: 'braided_pigtails',
      hairColor: '#261f1c',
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
  },
  {
    id: 'nahang_red_dao_festival_woman',
    name: 'Chị Triệu Thị Hồng',
    shortName: 'Thị Hồng',
    roleTitle: 'Red Dao Brocade & Festival Woman (Khăn Đỏ)',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Không Gian Văn Hóa Tày – Dao Ven Đồi Tây',
    pronunciatio: '🌺',
    currently: 'Strolling through the Tày–Dao craft courtyard in scarlet Khăn Đỏ & silver clasps',
    walkSpeedMps: 1.14,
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
      heightM: 1.61,
      bodyBuild: 'slender',
      widthScale: 0.98,
      face: {
        skinTone: '#e2b38c',
        irisColor: '#35241b',
        blushColor: '#e58c82',
        expression: 'cheerful',
        glasses: 'none',
        facialHair: 'none',
      },
      hairStyle: 'tay_chignon_bun',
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
  },
  {
    id: 'nahang_tay_ruou_distiller',
    name: 'Ông Nông Văn Phúc',
    shortName: 'Ông Văn Phúc',
    roleTitle: 'Tày Rượu Men Lá Master Distiller',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Xưởng Chưng Cất Rượu Men Lá Na Hang',
    pronunciatio: '🍶',
    currently: 'Delivering forest-herb men lá corn wine between the stilt distillery and Trần Nhật Duật',
    walkSpeedMps: 1.18,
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
      widthScale: 1.06,
      face: {
        skinTone: '#d9a982',
        irisColor: '#36261c',
        blushColor: '#d98a7c',
        expression: 'warm_smile',
        glasses: 'none',
        facialHair: 'mustache',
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
  },
  {
    id: 'nahang_shan_tea_elder',
    name: 'Bà Hoàng Thị Ngân',
    shortName: 'Bà Thị Ngân',
    roleTitle: 'Chè Shan Tuyết Cổ Thụ Harvester',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Đồi Chè Shan Tuyết Cổ Thụ Na Hang',
    pronunciatio: '🍵',
    currently: 'Carrying silvery Shan Tuyết tea buds in a woven bamboo Gùi back-basket',
    walkSpeedMps: 1.06,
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
      },
      hairStyle: 'tay_chignon_bun',
      hairColor: '#56555c',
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
  },
  {
    id: 'nahang_dao_ritual_master',
    name: 'Thầy Tào Bàn Văn Lý',
    shortName: 'Thầy Bàn Lý',
    roleTitle: 'Dao Lễ Cấp Sắc Bell & Drum Master',
    corridorId: 'town_cafe_promenade',
    focalZone: 'town_cafe_promenade',
    homeHub: 'Sân Lễ Hội Chuông Trống Người Dao & Cây Nêu',
    pronunciatio: '🥁',
    currently: 'Performing the bronze chuông Dao bell & festival drum procession around Cây Nêu',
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
        expression: 'focused',
        glasses: 'none',
        facialHair: 'wispy_beard',
      },
      hairStyle: 'tay_chignon_bun',
      hairColor: '#242226',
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
  },
]

function hashStringFNV1a(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * Dynamic fallback mapper for external `Agent[]` from `src/api/simulations`.
 * Preserves live simulation IDs, names, emoji `pronunciatio`, and `currently` descriptions
 * while deterministically assigning rich 7D Ghibli/Tày appearances & concentrated focal corridors.
 */
export function resolvePersonasFromAgents(
  externalAgents?: readonly Agent[] | null,
  corridors?: readonly PersonaCorridorDef[],
): NaHangPersonaDef[] {
  const activeCorridors = corridors && corridors.length > 0 ? corridors : DEFAULT_NA_HANG_CORRIDORS

  const bindCorridorOverride = (base: NaHangPersonaDef, idx: number): NaHangPersonaDef => {
    if (!corridors || corridors.length === 0) return base
    const matched =
      corridors.find((c) => c.id === base.corridorId || c.focalZone === base.focalZone) ??
      corridors[idx % corridors.length]
    if (!matched || matched.points.length < 2) return base
    return {
      ...base,
      corridorId: matched.id,
      routePoints: matched.points,
      routeClosed: matched.closed,
      laneOffsetM: matched.laneOffsetM ?? base.laneOffsetM,
    }
  }

  if (!externalAgents || externalAgents.length === 0) {
    return NA_HANG_PERSONAS.map((p, idx) => bindCorridorOverride(p, idx))
  }

  return externalAgents.map((agent, index) => {
    const hay = `${agent.name} ${agent.innate ?? ''} ${agent.currently ?? ''}`.toLowerCase()
    let templateIdx = hashStringFNV1a(agent.id || agent.name || String(index)) % NA_HANG_PERSONAS.length
    if (hay.includes('dam') || hay.includes('evn') || hay.includes('inspect')) templateIdx = 0
    else if (hay.includes('weav') || hay.includes('thổ cẩm') || hay.includes('elder')) templateIdx = 1
    else if (hay.includes('220') || hay.includes('grid') || hay.includes('power')) templateIdx = 2
    else if (hay.includes('cafe') || hay.includes('cà phê') || hay.includes('barista')) templateIdx = 3
    else if (hay.includes('fish') || hay.includes('cá')) templateIdx = 4
    else if (hay.includes('boat') || hay.includes('thuyền') || hay.includes('skipper')) templateIdx = 5
    else if (hay.includes('art') || hay.includes('sketch') || hay.includes('camp')) templateIdx = 6
    else if (hay.includes('school') || hay.includes('child') || (agent.age !== null && agent.age < 15)) {
      templateIdx = 7
    } else if (hay.includes('dao') && (hay.includes('khăn đỏ') || hay.includes('red') || hay.includes('thêu'))) {
      templateIdx = 8
    } else if (hay.includes('rượu') || hay.includes('men lá') || hay.includes('distill')) {
      templateIdx = 9
    } else if (hay.includes('shan') || hay.includes('chè') || hay.includes('tea')) {
      templateIdx = 10
    } else if (hay.includes('trống') || hay.includes('chuông') || hay.includes('ritual') || hay.includes('tào')) {
      templateIdx = 11
    }

    const base = bindCorridorOverride(NA_HANG_PERSONAS[templateIdx], index)
    const h = hashStringFNV1a(`${agent.id}:${index}`)
    const statureOverride: PersonaStature =
      agent.age !== null && agent.age < 14
        ? 'short'
        : agent.age !== null && agent.age > 62
          ? 'short'
          : base.appearance.stature
    const heightM =
      statureOverride === 'short' && (agent.age ?? 30) < 14
        ? 1.28
        : statureOverride === 'short'
          ? 1.52
          : base.appearance.heightM
    const shortName =
      agent.first_name && agent.first_name.trim().length > 0
        ? agent.first_name.trim()
        : agent.name.split(/\s+/).slice(-2).join(' ')

    const assignedCorridor = activeCorridors[index % activeCorridors.length]
    const useCustomCorridor = Boolean(corridors && corridors.length > 0 && assignedCorridor.points.length >= 2)

    return {
      ...base,
      id: agent.id || `${base.id}_${index}`,
      name: agent.name || base.name,
      shortName: shortName || base.shortName,
      pronunciatio:
        agent.pronunciatio && agent.pronunciatio.trim().length > 0
          ? agent.pronunciatio.trim()
          : base.pronunciatio,
      currently:
        agent.currently && agent.currently.trim().length > 0 ? agent.currently.trim() : base.currently,
      initialU: ((h % 97) / 97 + index * 0.137) % 1.0,
      corridorId: useCustomCorridor ? assignedCorridor.id : base.corridorId,
      routePoints: useCustomCorridor ? assignedCorridor.points : base.routePoints,
      routeClosed: useCustomCorridor ? assignedCorridor.closed : base.routeClosed,
      appearance: {
        ...base.appearance,
        stature: statureOverride,
        heightM,
      },
    }
  })
}

// ============================================================================
// GPU Resource Registry & Matte Gouache Material Pool (roughness >= 0.78)
// ============================================================================
export interface PersonaResourceRegistry {
  geometries: Set<THREE.BufferGeometry>
  materials: Map<string, THREE.MeshStandardMaterial>
  spriteMaterials: Set<THREE.SpriteMaterial>
  basicMaterials: Set<THREE.Material>
  badgeTextures: Map<string, THREE.CanvasTexture>
  childDisposers?: Array<() => void>
  sharedUniforms?: GhibliShaderUniforms
}

export function createPersonaResourceRegistry(
  sharedUniforms?: GhibliShaderUniforms,
): PersonaResourceRegistry {
  return {
    geometries: new Set(),
    materials: new Map(),
    spriteMaterials: new Set(),
    basicMaterials: new Set(),
    badgeTextures: new Map(),
    childDisposers: [],
    sharedUniforms,
  }
}

export function disposePersonaResourceRegistry(reg: PersonaResourceRegistry): void {
  if (reg.childDisposers) {
    for (let i = 0; i < reg.childDisposers.length; i++) {
      reg.childDisposers[i]()
    }
    reg.childDisposers.length = 0
  }
  for (const geo of reg.geometries) geo.dispose()
  reg.geometries.clear()
  for (const mat of reg.materials.values()) mat.dispose()
  reg.materials.clear()
  for (const sm of reg.spriteMaterials) sm.dispose()
  reg.spriteMaterials.clear()
  for (const bm of reg.basicMaterials) bm.dispose()
  reg.basicMaterials.clear()
  for (const tex of reg.badgeTextures.values()) tex.dispose()
  reg.badgeTextures.clear()
}

function trackGeo<T extends THREE.BufferGeometry>(reg: PersonaResourceRegistry, geo: T): T {
  reg.geometries.add(geo)
  return geo
}

export interface BuiltPersonaRig {
  characterRig: BuiltGhibliCharacterRig
  root: THREE.Group
  bodyGroup: THREE.Group
  headPivot: THREE.Group
  legL: THREE.Group
  legR: THREE.Group
  armL: THREE.Group
  armR: THREE.Group
  propPivot: THREE.Group
  pinwheelRotor: THREE.Object3D | null
  restArmRPitchRad: number
  restArmRRollRad: number
  scaledHeightM: number
}

/**
 * Sculpted `img2threejs` 7-Dimension Studio Ghibli / Tày–Dao 3D Villager Builder.
 * Delegates to `buildGhibliCharacterRig` (`LatheGeometry` multi-joint hip->knee->ankle->slipper limbs,
 * split `Áo chàm` / Red Dao brocade tunic skirt panels, blinking Ghibli eyes, procedural cultural textiles).
 * Inside `bodyGroup`, the shoe sole bottom sits at exact `y = 0.000m` so setting
 * `root.position.y = getWalkableHeight(x, z) + 0.005` seats soles 100% flush (`+0.005m`).
 */
export function buildPersonaRig3D(
  persona: NaHangPersonaDef,
  reg: PersonaResourceRegistry,
  seedOverride?: number,
): BuiltPersonaRig {
  const seed = seedOverride ?? (hashStringFNV1a(persona.id) % 10000) + 17
  const characterRig = buildGhibliCharacterRig(persona.appearance, {
    id: persona.id,
    seed,
    dioramaScale: PERSONA_DIORAMA_SCALE,
    sharedUniforms: reg.sharedUniforms,
  })
  characterRig.root.name = `persona_${persona.id}`
  characterRig.root.userData.agentId = persona.id
  if (!reg.childDisposers) reg.childDisposers = []
  reg.childDisposers.push(characterRig.dispose)

  return {
    characterRig,
    root: characterRig.root,
    bodyGroup: characterRig.bodyGroup,
    headPivot: characterRig.headPivot,
    legL: characterRig.legL,
    legR: characterRig.legR,
    armL: characterRig.armL,
    armR: characterRig.armR,
    propPivot: characterRig.propPivot,
    pinwheelRotor: characterRig.pinwheelRotor,
    restArmRPitchRad: characterRig.restArmRPitchRad,
    restArmRRollRad: characterRig.restArmRRollRad,
    scaledHeightM: characterRig.scaledHeightM,
  }
}

// ============================================================================
// 3-Tier Distance LOD Name / Activity Sprite Badge ('near' | 'mid' | 'far')
// ============================================================================
function getOrCreateBadgeTexture(
  reg: PersonaResourceRegistry,
  persona: NaHangPersonaDef,
  tier: BadgeLodTier,
  pronunciatio: string,
  activity: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const shortAct = activity.length > 34 ? `${activity.slice(0, 32)}…` : activity
  const cacheKey = `${persona.id}|${tier}|${pronunciatio}|${tier === 'near' ? shortAct : ''}`
  const hit = reg.badgeTextures.get(cacheKey)
  if (hit) return hit

  const canvas = document.createElement('canvas')
  canvas.width = tier === 'near' ? 512 : tier === 'mid' ? 288 : 96
  canvas.height = tier === 'near' ? 108 : tier === 'mid' ? 68 : 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const w = canvas.width
  const h = canvas.height
  const r = h * 0.44
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(34, 44, 54, 0.84)'
  ctx.strokeStyle = 'rgba(239, 232, 216, 0.72)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(4, 4, w - 8, h - 8, r)
  ctx.fill()
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (tier === 'far') {
    ctx.font = '32px sans-serif'
    ctx.fillStyle = '#fffaf0'
    ctx.fillText(pronunciatio, w * 0.5, h * 0.52)
  } else if (tier === 'mid') {
    ctx.font = '600 26px system-ui, sans-serif'
    ctx.fillStyle = '#fffaf0'
    ctx.fillText(`${pronunciatio} ${persona.shortName}`, w * 0.5, h * 0.52)
  } else {
    ctx.font = '700 26px system-ui, sans-serif'
    ctx.fillStyle = '#fffaf0'
    ctx.fillText(`${pronunciatio} ${persona.name}`, w * 0.5, h * 0.36)
    ctx.font = '500 19px system-ui, sans-serif'
    ctx.fillStyle = '#dfd8c8'
    ctx.fillText(shortAct, w * 0.5, h * 0.71)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  reg.badgeTextures.set(cacheKey, tex)
  return tex
}

// ============================================================================
// Phase 5B: Filleted C² Centripetal Catmull-Rom Routes & Exponential Damping
// ============================================================================
const _tmpCurvePos = new THREE.Vector3()
const _tmpTanA = new THREE.Vector3()
const _tmpTanB = new THREE.Vector3()
const _tmpTan = new THREE.Vector3()
const _tmpCamPos = new THREE.Vector3()
const _tmpPickProj = new THREE.Vector3()

function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  const alpha = 1.0 - Math.exp(-stiffness * dt)
  return current + (target - current) * alpha
}

function expDampAngle(currentRad: number, targetRad: number, stiffness: number, dt: number): number {
  const diff = Math.atan2(Math.sin(targetRad - currentRad), Math.cos(targetRad - currentRad))
  const alpha = 1.0 - Math.exp(-stiffness * dt)
  return currentRad + diff * alpha
}

/** Quadratic Bezier corner filleting (3m–5m) around polyline junctions so agents never snap 90° */
export function filletPolylineCornersXZ(
  pts: readonly [number, number][],
  filletRadiusM = 4.0,
  closed = false,
): [number, number][] {
  const n = pts.length
  if (n < 3) return pts.map((p) => [p[0], p[1]])
  const out: [number, number][] = []
  const count = closed ? n : n

  for (let i = 0; i < count; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      out.push([pts[i][0], pts[i][1]])
      continue
    }
    const prev = pts[(i - 1 + n) % n]
    const curr = pts[i]
    const next = pts[(i + 1) % n]
    const vax = prev[0] - curr[0]
    const vaz = prev[1] - curr[1]
    const vbx = next[0] - curr[0]
    const vbz = next[1] - curr[1]
    const lenA = Math.hypot(vax, vaz)
    const lenB = Math.hypot(vbx, vbz)
    if (lenA < 0.5 || lenB < 0.5) {
      out.push([curr[0], curr[1]])
      continue
    }
    const r = Math.min(filletRadiusM, lenA * 0.36, lenB * 0.36)
    const pStartX = curr[0] + (vax / lenA) * r
    const pStartZ = curr[1] + (vaz / lenA) * r
    const pEndX = curr[0] + (vbx / lenB) * r
    const pEndZ = curr[1] + (vbz / lenB) * r

    for (let s = 0; s <= 3; s++) {
      const t = s / 3
      const omt = 1 - t
      const qx = omt * omt * pStartX + 2 * omt * t * curr[0] + t * t * pEndX
      const qz = omt * omt * pStartZ + 2 * omt * t * curr[1] + t * t * pEndZ
      out.push([qx, qz])
    }
  }
  return out
}

/**
 * Converts an open street/bridge/crest promenade spine into a closed two-way sidewalk loop
 * with smooth semicircular end turnarounds so `CatmullRomCurve3(..., true, 'centripetal')`
 * stays 100% on the graded road/deck surface and never cuts chords across water or gorges.
 */
function buildClosedCentripetalRouteCurve(
  rawPoints: readonly [number, number][],
  world: PersonaWorldAccess,
  closed = false,
  laneOffsetM = 1.4,
  filletRadiusM = 4.0,
): { curve: THREE.CatmullRomCurve3; totalLengthM: number } {
  const filleted = filletPolylineCornersXZ(rawPoints, filletRadiusM, closed)
  let loopXZ: [number, number][] = []

  if (closed || laneOffsetM <= 0.05 || filleted.length < 2) {
    loopXZ = filleted
  } else {
    const m = filleted.length
    const normals: [number, number][] = []
    for (let i = 0; i < m; i++) {
      const a = filleted[Math.max(0, i - 1)]
      const b = filleted[Math.min(m - 1, i + 1)]
      const dx = b[0] - a[0]
      const dz = b[1] - a[1]
      const len = Math.hypot(dx, dz) || 1
      normals.push([-dz / len, dx / len])
    }
    for (let i = 0; i < m; i++) {
      loopXZ.push([
        filleted[i][0] + normals[i][0] * laneOffsetM,
        filleted[i][1] + normals[i][1] * laneOffsetM,
      ])
    }
    // Smooth semicircular turnaround bulb at end
    const endP = filleted[m - 1]
    const prevP = filleted[m - 2]
    const edx = (endP[0] - prevP[0]) / (Math.hypot(endP[0] - prevP[0], endP[1] - prevP[1]) || 1)
    const edz = (endP[1] - prevP[1]) / (Math.hypot(endP[0] - prevP[0], endP[1] - prevP[1]) || 1)
    const endN = normals[m - 1]
    for (const ang of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
      const c = Math.cos(ang)
      const s = Math.sin(ang)
      loopXZ.push([
        endP[0] + endN[0] * laneOffsetM * c + edx * laneOffsetM * s,
        endP[1] + endN[1] * laneOffsetM * c + edz * laneOffsetM * s,
      ])
    }
    for (let i = m - 1; i >= 0; i--) {
      loopXZ.push([
        filleted[i][0] - normals[i][0] * laneOffsetM,
        filleted[i][1] - normals[i][1] * laneOffsetM,
      ])
    }
    // Smooth semicircular turnaround bulb at start
    const startP = filleted[0]
    const nextP = filleted[1]
    const sdx = (startP[0] - nextP[0]) / (Math.hypot(startP[0] - nextP[0], startP[1] - nextP[1]) || 1)
    const sdz = (startP[1] - nextP[1]) / (Math.hypot(startP[0] - nextP[0], startP[1] - nextP[1]) || 1)
    const startN = normals[0]
    for (const ang of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
      const c = -Math.cos(ang)
      const s = Math.sin(ang)
      loopXZ.push([
        startP[0] + startN[0] * laneOffsetM * c + sdx * laneOffsetM * s,
        startP[1] + startN[1] * laneOffsetM * c + sdz * laneOffsetM * s,
      ])
    }
  }

  // Deduplicate near-coincident consecutive control points so centripetal parameterization stays well-conditioned
  const clean3D: THREE.Vector3[] = []
  for (let i = 0; i < loopXZ.length; i++) {
    const x = loopXZ[i][0]
    const z = loopXZ[i][1]
    if (clean3D.length > 0) {
      const prev = clean3D[clean3D.length - 1]
      if (Math.hypot(x - prev.x, z - prev.z) < 0.35) continue
    }
    clean3D.push(new THREE.Vector3(x, world.getWalkableHeight(x, z), z))
  }
  if (clean3D.length > 2) {
    const first = clean3D[0]
    const last = clean3D[clean3D.length - 1]
    if (Math.hypot(first.x - last.x, first.z - last.z) < 0.35) clean3D.pop()
  }

  const curve = new THREE.CatmullRomCurve3(clean3D, true, 'centripetal', 0.5)
  curve.arcLengthDivisions = 240
  curve.updateArcLengths()
  const totalLengthM = Math.max(8.0, curve.getLength())
  return { curve, totalLengthM }
}

/** Zero-GC arc-length tangent evaluation (`Curve.getTangentAt` allocates internally in Three.js) */
function sampleCurveTangentZeroGC(
  curve: THREE.CatmullRomCurve3,
  u: number,
  outTan: THREE.Vector3,
): THREE.Vector3 {
  const eps = 0.0015
  const u1 = (((u - eps) % 1) + 1) % 1
  const u2 = (((u + eps) % 1) + 1) % 1
  curve.getPointAt(u1, _tmpTanA)
  curve.getPointAt(u2, _tmpTanB)
  outTan.subVectors(_tmpTanB, _tmpTanA)
  const horiz = Math.hypot(outTan.x, outTan.z)
  if (horiz > 1e-6) {
    outTan.x /= horiz
    outTan.z /= horiz
  } else {
    outTan.set(0, 0, 1)
  }
  return outTan
}

export interface AgentAvatarInstance {
  readonly id: string
  readonly persona: NaHangPersonaDef
  readonly characterRig: BuiltGhibliCharacterRig
  readonly root: THREE.Group
  readonly bodyGroup: THREE.Group
  readonly headPivot: THREE.Group
  readonly legL: THREE.Group
  readonly legR: THREE.Group
  readonly armL: THREE.Group
  readonly armR: THREE.Group
  readonly propPivot: THREE.Group
  readonly pinwheelRotor: THREE.Object3D | null
  readonly badge: THREE.Sprite
  readonly badgeMaterial: THREE.SpriteMaterial
  readonly selectionRing: THREE.Mesh
  readonly curve: THREE.CatmullRomCurve3
  readonly curveLengthM: number
  readonly position: THREE.Vector3
  readonly scaledHeightM: number
  readonly restArmRPitchRad: number
  readonly restArmRRollRad: number
  uStation: number
  headingYawRad: number
  targetYawRad: number
  gazeYawRad: number
  gaitBlend: number
  stridePhaseRad: number
  pauseCooldownSec: number
  pauseRemainingSec: number
  badgeTier: BadgeLodTier
  badgeDirty: boolean
  pronunciatio: string
  currentActivity: string
}

export interface CreateNaHangAgentAvatarsOptions {
  world: PersonaWorldAccess
  externalAgents?: readonly Agent[] | null
  sharedUniforms?: GhibliShaderUniforms
  /** Strictly false by default (`0` debug route lines visible by default) */
  showDebugRoutes?: boolean
}

export interface NaHangAgentAvatarsHandle {
  readonly group: THREE.Group
  readonly avatars: readonly AgentAvatarInstance[]
  readonly rigs: readonly AgentAvatarInstance[]
  update(
    dtSec: number,
    camera?: THREE.Camera | null,
    selectedId?: string | null,
    windStrength?: number,
  ): void
  update(
    dtSec: number,
    elapsedSec: number,
    camera?: THREE.Camera | null,
    selectedId?: string | null,
    windStrength?: number,
  ): void
  syncExternalAgents(agents: readonly Agent[]): void
  getAvatarById(id: string): AgentAvatarInstance | undefined
  getFollowTarget(id: string, outPosition: THREE.Vector3, outLookAt?: THREE.Vector3): boolean
  pickAvatarAtNDC(ndcX: number, ndcY: number, camera: THREE.Camera, maxNdcDist?: number): AgentAvatarInstance | null
  setHiddenAvatarId(id: string | null): void
  setDebugRoutesVisible(visible: boolean): void
  dispose(): void
}

export function createNaHangAgentAvatars(
  world: PersonaWorldAccess,
  options?: Omit<CreateNaHangAgentAvatarsOptions, 'world'>,
): NaHangAgentAvatarsHandle
export function createNaHangAgentAvatars(
  options: CreateNaHangAgentAvatarsOptions,
): NaHangAgentAvatarsHandle
export function createNaHangAgentAvatars(
  worldOrOptions: PersonaWorldAccess | CreateNaHangAgentAvatarsOptions,
  maybeOptions?: Omit<CreateNaHangAgentAvatarsOptions, 'world'>,
): NaHangAgentAvatarsHandle {
  const opts: CreateNaHangAgentAvatarsOptions =
    'getWalkableHeight' in worldOrOptions
      ? { world: worldOrOptions, ...maybeOptions }
      : worldOrOptions
  const { world } = opts

  const reg: PersonaResourceRegistry = createPersonaResourceRegistry(opts.sharedUniforms)

  const group = new THREE.Group()
  group.name = 'na_hang_agent_avatars'

  const debugRouteGroup = new THREE.Group()
  debugRouteGroup.name = 'persona_debug_routes'
  debugRouteGroup.visible = Boolean(opts.showDebugRoutes) // 0 debug route lines visible by default
  group.add(debugRouteGroup)

  const personas = resolvePersonasFromAgents(opts.externalAgents, world.corridors)
  const avatars: AgentAvatarInstance[] = []
  const avatarMap = new Map<string, AgentAvatarInstance>()

  const ringGeo = trackGeo(reg, new THREE.RingGeometry(0.42, 0.58, 24))
  ringGeo.rotateX(-Math.PI * 0.5)
  const ringMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  })
  reg.basicMaterials.add(ringMat)

  const debugLineMat = new THREE.LineBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    transparent: true,
    opacity: 0.45,
  })
  reg.basicMaterials.add(debugLineMat)

  let hiddenAvatarId: string | null = null

  function spawnPersonaInstance(persona: NaHangPersonaDef, idx: number): AgentAvatarInstance {
    const built = buildPersonaRig3D(persona, reg, idx * 37 + 19)
    const { curve, totalLengthM } = buildClosedCentripetalRouteCurve(
      persona.routePoints,
      world,
      Boolean(persona.routeClosed),
      persona.laneOffsetM ?? 1.4,
      4.0,
    )

    // Optional hidden debug loop (`visible = false` by default)
    const samplePts = curve.getSpacedPoints(96)
    for (let k = 0; k < samplePts.length; k++) {
      samplePts[k].y = world.getWalkableHeight(samplePts[k].x, samplePts[k].z) + 0.06
    }
    const lineGeo = trackGeo(reg, new THREE.BufferGeometry().setFromPoints(samplePts))
    debugRouteGroup.add(new THREE.LineLoop(lineGeo, debugLineMat))

    // Ground selection aura ring at +0.022m (hidden unless selected)
    const selectionRing = new THREE.Mesh(ringGeo, ringMat)
    selectionRing.position.y = 0.022
    selectionRing.visible = false
    built.root.add(selectionRing)

    // 3-tier LOD sprite badge
    const initialTier: BadgeLodTier = 'mid'
    const initialTex = getOrCreateBadgeTexture(
      reg,
      persona,
      initialTier,
      persona.pronunciatio,
      persona.currently,
    )
    const badgeMaterial = new THREE.SpriteMaterial({
      ...(initialTex ? { map: initialTex } : {}),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      sizeAttenuation: true,
    })
    reg.spriteMaterials.add(badgeMaterial)
    const badge = new THREE.Sprite(badgeMaterial)
    badge.position.set(0, built.scaledHeightM + 0.58, 0)
    badge.scale.set(2.35, 0.56, 1)
    built.root.add(badge)

    // Seat initial pose flush (+0.005m) on walkable surface
    const u0 = ((persona.initialU % 1) + 1) % 1
    curve.getPointAt(u0, _tmpCurvePos)
    sampleCurveTangentZeroGC(curve, u0, _tmpTan)
    const initYaw = Math.atan2(_tmpTan.x, _tmpTan.z)
    const groundY = world.getWalkableHeight(_tmpCurvePos.x, _tmpCurvePos.z)
    built.root.position.set(_tmpCurvePos.x, groundY + SHOE_SOLE_OFFSET_M, _tmpCurvePos.z)
    built.root.rotation.y = initYaw
    built.root.visible = hiddenAvatarId !== persona.id

    group.add(built.root)

    const inst: AgentAvatarInstance = {
      id: persona.id,
      persona,
      characterRig: built.characterRig,
      root: built.root,
      bodyGroup: built.bodyGroup,
      headPivot: built.headPivot,
      legL: built.legL,
      legR: built.legR,
      armL: built.armL,
      armR: built.armR,
      propPivot: built.propPivot,
      pinwheelRotor: built.pinwheelRotor,
      badge,
      badgeMaterial,
      selectionRing,
      curve,
      curveLengthM: totalLengthM,
      position: built.root.position,
      scaledHeightM: built.scaledHeightM,
      restArmRPitchRad: built.restArmRPitchRad,
      restArmRRollRad: built.restArmRRollRad,
      uStation: u0,
      headingYawRad: initYaw,
      targetYawRad: initYaw,
      gazeYawRad: 0,
      gaitBlend: 1.0,
      stridePhaseRad: idx * 1.15,
      pauseCooldownSec: 4.0 + (idx % 4) * 2.2,
      pauseRemainingSec: 0,
      badgeTier: initialTier,
      badgeDirty: false,
      pronunciatio: persona.pronunciatio,
      currentActivity: persona.currently,
    }
    avatars.push(inst)
    avatarMap.set(inst.id, inst)
    return inst
  }

  for (let i = 0; i < personas.length; i++) {
    spawnPersonaInstance(personas[i], i)
  }

  let internalElapsedSec = 0

  function updateImpl(
    rawDtSec: number,
    arg2?: number | THREE.Camera | null,
    arg3?: THREE.Camera | string | null,
    arg4?: string | number | null,
    arg5?: number,
  ): void {
    const dt = Math.max(0, Math.min(0.1, rawDtSec))
    let elapsedSec: number
    let camera: THREE.Camera | null = null
    let selectedId: string | null = null
    let windStrength = reg.sharedUniforms?.uWindStrength.value ?? 0.42

    if (typeof arg2 === 'number') {
      elapsedSec = arg2
      internalElapsedSec = arg2
      camera = (arg3 as THREE.Camera | null | undefined) ?? null
      selectedId = (arg4 as string | null | undefined) ?? null
      if (typeof arg5 === 'number') windStrength = arg5
    } else {
      internalElapsedSec += dt
      elapsedSec = internalElapsedSec
      camera = arg2 ?? null
      selectedId = (arg3 as string | null | undefined) ?? null
      if (typeof arg4 === 'number') windStrength = arg4
    }

    if (camera) {
      camera.getWorldPosition(_tmpCamPos)
    }
    const windDirX = reg.sharedUniforms?.uWindDir.value.x ?? 0.82
    const windDirZ = reg.sharedUniforms?.uWindDir.value.y ?? 0.57

    for (let i = 0; i < avatars.length; i++) {
      const av = avatars[i]
      const p = av.persona

      // Check brief local-life activity pauses at designated stations
      if (av.pauseRemainingSec > 0) {
        av.pauseRemainingSec = Math.max(0, av.pauseRemainingSec - dt)
      } else {
        av.pauseCooldownSec = Math.max(0, av.pauseCooldownSec - dt)
        if (av.pauseCooldownSec <= 0 && p.pauseStations.length > 0) {
          for (let s = 0; s < p.pauseStations.length; s++) {
            const distU = Math.abs(av.uStation - p.pauseStations[s])
            if (distU < 0.012 || distU > 0.988) {
              av.pauseRemainingSec = 2.6 + (i % 3) * 0.8
              av.pauseCooldownSec = 14.0
              break
            }
          }
        }
      }

      const targetGait = av.pauseRemainingSec > 0 ? 0.0 : 1.0
      av.gaitBlend = expDamp(av.gaitBlend, targetGait, 6.2, dt)

      const stepDist = p.walkSpeedMps * av.gaitBlend * dt
      av.uStation = (av.uStation + stepDist / av.curveLengthM) % 1.0

      av.curve.getPointAt(av.uStation, _tmpCurvePos)
      sampleCurveTangentZeroGC(av.curve, av.uStation, _tmpTan)

      // Seat 100% flush (+0.005m) on walkable terrain / bridge / dam-crest surface
      const walkableY = world.getWalkableHeight(_tmpCurvePos.x, _tmpCurvePos.z)
      av.root.position.set(_tmpCurvePos.x, walkableY + SHOE_SOLE_OFFSET_M, _tmpCurvePos.z)

      // Exponentially damped heading yaw (`1 - exp(-stiffness * dt)`)
      av.targetYawRad = Math.atan2(_tmpTan.x, _tmpTan.z)
      av.headingYawRad = expDampAngle(av.headingYawRad, av.targetYawRad, 7.8, dt)
      av.root.rotation.y = av.headingYawRad

      // Synchronized traveling wind gust (`O(1)` zero-GC scalar math)
      const gust = sampleTravelingWindGust(
        av.root.position.x,
        av.root.position.z,
        elapsedSec,
        windDirX,
        windDirZ,
        windStrength,
      )

      // Multi-joint 2-joint leg gait, exact stance-foot y=0.000m grounding, spine counter-twist,
      // blinking Studio Ghibli eyelids, role-specific pause gestures & spring-damped cloth/tassels!
      av.stridePhaseRad = (av.stridePhaseRad + dt * (2.6 + p.walkSpeedMps * 3.1) * av.gaitBlend) % (Math.PI * 2)

      const targetGaze =
        av.pauseRemainingSec > 0
          ? Math.sin(elapsedSec * 1.15 + i * 1.7) * 0.34
          : Math.sin(elapsedSec * 0.55 + i * 2.3) * 0.14
      av.gazeYawRad = expDamp(av.gazeYawRad, targetGaze, 4.2, dt)

      animateGhibliCharacterWalkZeroGC(av.characterRig, {
        stridePhaseRad: av.stridePhaseRad,
        gaitBlend: av.gaitBlend,
        elapsedSec,
        dt,
        gust,
        gazeYawRad: av.gazeYawRad,
        gazePitchRad: av.pauseRemainingSec > 0 ? 0.08 : 0,
        pauseGesturePhase: elapsedSec * 2.6 + i * 1.3,
      })
      av.headPivot.rotation.z = gust * 0.035

      const isSelected = selectedId !== null && selectedId === av.id
      av.selectionRing.visible = isSelected
      if (isSelected) {
        av.selectionRing.rotation.z = elapsedSec * 0.9
      }

      // 3-Tier Distance LOD Badge ('near' | 'mid' | 'far') — zero per-frame allocations
      if (camera) {
        const dist = _tmpCamPos.distanceTo(av.root.position)
        const visibleBadge = isSelected || dist < 330
        av.badge.visible = visibleBadge
        if (visibleBadge) {
          const nextTier: BadgeLodTier =
            isSelected || dist < 88 ? 'near' : dist < 210 ? 'mid' : 'far'
          if (nextTier !== av.badgeTier || av.badgeDirty) {
            const tex = getOrCreateBadgeTexture(reg, p, nextTier, av.pronunciatio, av.currentActivity)
            if (tex) av.badgeMaterial.map = tex
            av.badgeMaterial.needsUpdate = true
            av.badgeTier = nextTier
            av.badgeDirty = false
          }
          if (nextTier === 'near') {
            av.badge.scale.set(3.4, 0.72, 1)
            av.badgeMaterial.opacity = isSelected ? 0.98 : 0.92
          } else if (nextTier === 'mid') {
            av.badge.scale.set(2.35, 0.56, 1)
            av.badgeMaterial.opacity = 0.84
          } else {
            av.badge.scale.set(0.95, 0.64, 1)
            av.badgeMaterial.opacity = 0.72
          }
        }
      }
    }
  }

  function syncExternalAgents(agents: readonly Agent[]): void {
    const corridorPool = world.corridors && world.corridors.length > 0 ? world.corridors : DEFAULT_NA_HANG_CORRIDORS
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i]
      let target = avatarMap.get(a.id)
      if (!target) {
        const resolved = resolvePersonasFromAgents([a], world.corridors)[0]
        if (resolved) {
          let routePoints = resolved.routePoints
          let routeClosed = resolved.routeClosed
          let corridorId = resolved.corridorId
          if (a.location) {
            const wx = (Math.max(0, Math.min(139, a.location.x)) / 139) * 1440 - 720
            const wz = (Math.max(0, Math.min(99, a.location.y)) / 99) * 1120 - 560
            let bestDist = Infinity
            for (const c of corridorPool) {
              for (const pt of c.points) {
                const d = Math.hypot(pt[0] - wx, pt[1] - wz)
                if (d < bestDist && c.points.length >= 2) {
                  bestDist = d
                  routePoints = c.points
                  routeClosed = c.closed
                  corridorId = c.id
                }
              }
            }
          }
          target = spawnPersonaInstance(
            {
              ...resolved,
              corridorId,
              routePoints,
              routeClosed,
            },
            avatars.length,
          )
        }
      }
      if (!target) continue
      const nextPron = a.pronunciatio && a.pronunciatio.trim().length > 0 ? a.pronunciatio.trim() : target.pronunciatio
      const nextAct = a.currently && a.currently.trim().length > 0 ? a.currently.trim() : target.currentActivity
      if (nextPron !== target.pronunciatio || nextAct !== target.currentActivity) {
        target.pronunciatio = nextPron
        target.currentActivity = nextAct
        target.badgeDirty = true
      }
    }
  }

  function setHiddenAvatarId(id: string | null): void {
    hiddenAvatarId = id
    for (let i = 0; i < avatars.length; i++) {
      const av = avatars[i]
      av.root.visible = hiddenAvatarId !== av.id
    }
  }

  function getFollowTarget(id: string, outPosition: THREE.Vector3, outLookAt?: THREE.Vector3): boolean {
    const av = avatarMap.get(id)
    if (!av || !av.root.visible) return false
    outPosition.copy(av.root.position)
    if (outLookAt) {
      outLookAt.set(
        av.root.position.x + Math.sin(av.headingYawRad) * 2.2,
        av.root.position.y + av.scaledHeightM * 0.78,
        av.root.position.z + Math.cos(av.headingYawRad) * 2.2,
      )
    }
    return true
  }

  function pickAvatarAtNDC(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist = 0.065,
  ): AgentAvatarInstance | null {
    let best: AgentAvatarInstance | null = null
    let bestD2 = maxNdcDist * maxNdcDist
    for (let i = 0; i < avatars.length; i++) {
      const av = avatars[i]
      if (!av.root.visible) continue
      _tmpPickProj.set(av.root.position.x, av.root.position.y + av.scaledHeightM * 0.55, av.root.position.z)
      _tmpPickProj.project(camera)
      if (_tmpPickProj.z < -1 || _tmpPickProj.z > 1) continue
      const dx = _tmpPickProj.x - ndcX
      const dy = _tmpPickProj.y - ndcY
      const d2 = dx * dx + dy * dy
      if (d2 < bestD2) {
        bestD2 = d2
        best = av
      }
    }
    return best
  }

  function dispose(): void {
    disposePersonaResourceRegistry(reg)
    avatarMap.clear()
    group.clear()
    if (group.parent) group.parent.remove(group)
  }

  return {
    group,
    avatars,
    rigs: avatars,
    update: updateImpl,
    syncExternalAgents,
    getAvatarById: (id: string) => avatarMap.get(id),
    getFollowTarget,
    pickAvatarAtNDC,
    setHiddenAvatarId,
    setDebugRoutesVisible: (visible: boolean) => {
      debugRouteGroup.visible = visible
    },
    dispose,
  }
}
