/**
 * Na Hang 3D Interactive Player Drop, Character Studio Avatar & Biomechanical Control System
 *
 * Implements:
 *  1. Curated Named Drop Places across Na Hang (guaranteed walkable & scenic)
 *  2. Bidirectional Reverie Tile `[0..139, 0..99]` <-> Diorama Meter `[-720..720, -560..560]` mapping
 *  3. Terrain, Bridge-Deck, Shoreline, Spillway & Cliff Walkability + Smooth Deflection Sliding
 *  4. Road- & Bridge-Aware Multi-Waypoint Path Planner for Click-to-Walk across rivers/gorges
 *  5. Consolidated 32-Joint Character Studio Avatar Builder (`assembleCharacterInStudio`),
 *     Curated Na Hang Cultural Archetypes (`DEFAULT_PLAYER_PRESETS`), Intelligent `/api/v1/characters/`
 *     7D+ Appearance Resolver, and Zero-GC Nintendo/Ghibli Biomechanical Locomotion (`solveCharacterMotionZeroGC`)
 */
import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KAZUO_OGA_PALETTE } from './contracts'
import type { LandmarkCategory, NaHangWorldModel, Vec2XZ } from './core/worldTypes'
import { sampleTravelingWindGust, type GhibliShaderUniforms } from './GhibliMaterials'
import { resolveAaaCastGlbUrlForSpec } from './AaaGlbRuntime'
import { GHIBLI_KIT_BASE_URL } from './SharedGlbAssetRegistry'
import {
  DEFAULT_GHIBLI_DIORAMA_SCALE,
  TWO_PI,
  seededUnit,
  type CharacterActivityPose,
  type GhibliAgeCharacter,
  type GhibliBodyBuild,
  type GhibliBrowArch,
  type GhibliCharacterSpec,
  type GhibliEarringStyle,
  type GhibliEyeShape,
  type GhibliFacialExpression,
  type GhibliFacialHairStyle,
  type GhibliGlassesStyle,
  type GhibliNoseProfile,
  type GhibliStature,
  type StudioCharacterRig,
  type StudioMotionParams,
} from './character_studio/CharacterStudioContracts'
import { solveCharacterMotionZeroGC } from './character_studio/MotionEngine'
import { assembleCharacterInStudio } from './character_studio/SkeletonRigStudio'
import {
  createVrmCharacterAdapter,
  type VrmCharacterAdapter,
} from './character_studio/VrmCharacterAdapter'

export const REVERIE_MAX_TILE_X = 139
export const REVERIE_MAX_TILE_Y = 99

/** Natural Studio Ghibli highland walk speed (`~3.1 m/s`, `runBlend = 0`) */
export const PLAYER_WALK_SPEED_MPS = 3.15
/** Energetic Studio Ghibli / Nintendo sprint & jog speed (`~5.4 m/s`, `runBlend -> 1`) */
export const PLAYER_RUN_SPEED_MPS = 5.45
/** Tightened per-frame step height limit (`0.75m`) preventing roof vaulting or stepping off bridge sides */
export const MAX_STEP_HEIGHT_DELTA_M = 0.75
/** Standard player collision capsule radius (`0.42m`) */
export const PLAYER_CAPSULE_RADIUS_M = 0.42

const PLAYER_SHOE_SOLE_OFFSET_M = 0.005
const MAX_FALLBACK_SUBSTEP_M = 0.42

export interface PlayerCollisionMoveOut {
  x: number
  y: number
  z: number
  blocked: boolean
  hitObstacleId: string | null
  hitTag: string | null
}

export interface PlayerCollisionAdapter {
  sampleGroundY(x: number, z: number, refY?: number): number
  isPointWalkable(x: number, z: number, radiusM: number, refY?: number): boolean
  isSegmentWalkable(ax: number, az: number, bx: number, bz: number, radiusM: number): boolean
  resolveCapsuleMove(
    curX: number,
    curY: number,
    curZ: number,
    targetX: number,
    targetZ: number,
    radiusM: number,
    out: {
      x: number
      y: number
      z: number
      blocked: boolean
      hitObstacleId: string | null
      hitTag: string | null
    },
  ): boolean
}

export interface PlayerFootstepOrLandEvent {
  kind: 'step' | 'run_step' | 'jump_land'
  x: number
  y: number
  z: number
}

export interface DropPlaceOption {
  id: string
  name: string
  shortName: string
  icon: string
  category: LandmarkCategory
  description: string
  x: number
  y: number
  z: number
  yawRad: number
  camPos: [number, number, number]
}

export interface PlayerStylePreset {
  index: number
  id: string
  label: string
  icon: string
  accentHex: string
  roleHint: string
  /** Secondary & trouser Kazuo Oga gouache swatch hexes for 7D Studio cards */
  secondaryHex: string
  trouserHex: string
  /** Crisp 7D Studio attire, headgear & held-prop badges */
  attireTag: string
  headgearTag: string
  propTag: string
  /** Role-matched interactive `KeyF` emote pose & HUD badge label */
  emotePose: CharacterActivityPose
  emoteLabel: string
  /** Stride cadence multiplier (`~0.92..1.14`) matching stature & personality */
  cadenceScale: number
  /** Full 7D+ Character Studio baseline specification */
  studioSpec: GhibliCharacterSpec
}

// ============================================================================
// Curated Na Hang 7D+ Studio Archetypes (100% Index-Compatible with Villagers 0..11 + Extended 12..13)
// ============================================================================

const ARCHETYPE_BY_STYLE_INDEX: Readonly<Record<number, PlayerStylePreset>> = {
  0: {
    index: 0,
    id: 'dam_engineer',
    label: 'EVN Hydro Engineer',
    icon: '📋',
    accentHex: KAZUO_OGA_PALETTE.lanternAmber,
    secondaryHex: KAZUO_OGA_PALETTE.steelBlueGrey,
    trouserHex: '#36414f',
    roleHint: 'Amber hard hat, hi-vis vest & piezometer gauge',
    attireTag: 'EVN Hi-Vis Vest',
    headgearTag: 'Safety Helmet',
    propTag: 'Dam Gauge Board',
    emotePose: 'inspecting_clipboard',
    emoteLabel: 'Check Gauge',
    cadenceScale: 0.98,
    studioSpec: {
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
        eyeShape: 'round_warm',
        browArch: 'determined',
        noseProfile: 'straight_bridge',
        ageCharacter: 'adult',
        earrings: 'none',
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
  1: {
    index: 1,
    id: 'tay_artisan',
    label: 'Tày Brocade Artisan',
    icon: '🧶',
    accentHex: KAZUO_OGA_PALETTE.tayIndigo,
    secondaryHex: KAZUO_OGA_PALETTE.terracottaRoof,
    trouserHex: '#253552',
    roleHint: 'Hand-dyed Áo chàm, Khăn chàm & brocade basket',
    attireTag: 'Tày Áo Chàm',
    headgearTag: 'Khăn Chàm',
    propTag: 'Brocade Basket',
    emotePose: 'waving',
    emoteLabel: 'Village Greeting',
    cadenceScale: 1.02,
    studioSpec: {
      stature: 'short',
      heightM: 1.54,
      bodyBuild: 'plump',
      widthScale: 1.11,
      face: {
        skinTone: '#e3b993',
        irisColor: '#322620',
        blushColor: '#dc9080',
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
  2: {
    index: 2,
    id: 'grid_specialist',
    label: '220kV Grid Engineer',
    icon: '⚡',
    accentHex: KAZUO_OGA_PALETTE.steelBlueGrey,
    secondaryHex: KAZUO_OGA_PALETTE.lanternAmber,
    trouserHex: '#384858',
    roleHint: 'Switchyard coveralls, helmet & HV thermal meter',
    attireTag: 'HV Coveralls',
    headgearTag: 'EVN Helmet',
    propTag: 'HV Meter',
    emotePose: 'inspecting_clipboard',
    emoteLabel: 'Log Telemetry',
    cadenceScale: 1.0,
    studioSpec: {
      stature: 'average',
      heightM: 1.69,
      bodyBuild: 'stocky',
      widthScale: 1.09,
      face: {
        skinTone: '#d6a47c',
        irisColor: '#2b221d',
        blushColor: '#cf8470',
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
  3: {
    index: 3,
    id: 'cafe_host',
    label: 'La Cà Quán Barista',
    icon: '☕',
    accentHex: KAZUO_OGA_PALETTE.richMoss,
    secondaryHex: KAZUO_OGA_PALETTE.tourBoatCream,
    trouserHex: '#473c35',
    roleHint: 'Moss linen apron & ceramic phin coffee tray',
    attireTag: 'Linen Apron',
    headgearTag: 'Wavy Bob',
    propTag: 'Phin Coffee Tray',
    emotePose: 'serving_phin_coffee',
    emoteLabel: 'Offer Phin Coffee',
    cadenceScale: 1.03,
    studioSpec: {
      stature: 'average',
      heightM: 1.61,
      bodyBuild: 'slender',
      widthScale: 0.94,
      face: {
        skinTone: '#ecc4a0',
        irisColor: '#362720',
        blushColor: '#e8968a',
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
  4: {
    index: 4,
    id: 'cove_angler',
    label: 'Sông Gâm Angler',
    icon: '🐟',
    accentHex: KAZUO_OGA_PALETTE.bambooJade,
    secondaryHex: KAZUO_OGA_PALETTE.agedBamboo,
    trouserHex: '#3c423b',
    roleHint: 'Conical Nón lá, rolled shirt & bamboo đó tre trap',
    attireTag: 'Fisher Shirt',
    headgearTag: 'Nón Lá',
    propTag: 'Đó Tre Trap',
    emotePose: 'fishing_trap',
    emoteLabel: 'Check Fish Trap',
    cadenceScale: 0.99,
    studioSpec: {
      stature: 'average',
      heightM: 1.64,
      bodyBuild: 'stocky',
      widthScale: 1.07,
      face: {
        skinTone: '#cf9a72',
        irisColor: '#2d231d',
        blushColor: '#c97f6c',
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
      hairColor: '#484442',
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
  5: {
    index: 5,
    id: 'river_skipper',
    label: 'Sông Gâm River Skipper',
    icon: '🛥️',
    accentHex: KAZUO_OGA_PALETTE.tourBoatTealTrim,
    secondaryHex: KAZUO_OGA_PALETTE.terracottaRoof,
    trouserHex: KAZUO_OGA_PALETTE.tayIndigo,
    roleHint: 'Visored skipper cap, life-vest & coiled mooring rope',
    attireTag: 'Skipper Vest',
    headgearTag: 'Visored Cap',
    propTag: 'Mooring Rope',
    emotePose: 'waving',
    emoteLabel: 'Skipper Wave',
    cadenceScale: 0.98,
    studioSpec: {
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
        eyeShape: 'round_warm',
        browArch: 'soft_arch',
        noseProfile: 'straight_bridge',
        ageCharacter: 'adult',
        earrings: 'none',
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
  6: {
    index: 6,
    id: 'explorer_artist',
    label: 'Plein-Air Sketch Artist',
    icon: '🎨',
    accentHex: KAZUO_OGA_PALETTE.strawOchre,
    secondaryHex: KAZUO_OGA_PALETTE.tourBoatTealTrim,
    trouserHex: '#4b5649',
    roleHint: 'Canvas sun hat, ochre field smock & gouache pad',
    attireTag: 'Field Smock',
    headgearTag: 'Canvas Sun Hat',
    propTag: 'Watercolor Pad',
    emotePose: 'sketching_easel',
    emoteLabel: 'Sketch Vista',
    cadenceScale: 1.02,
    studioSpec: {
      stature: 'average',
      heightM: 1.62,
      bodyBuild: 'slender',
      widthScale: 0.95,
      face: {
        skinTone: '#eac09c',
        irisColor: '#382820',
        blushColor: '#e59284',
        expression: 'serene',
        glasses: 'round_wire',
        facialHair: 'none',
        eyeShape: 'almond_gentle',
        browArch: 'soft_arch',
        noseProfile: 'button',
        ageCharacter: 'adult',
        earrings: 'none',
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
  7: {
    index: 7,
    id: 'valley_sprinter',
    label: 'Pinwheel Sprinter',
    icon: '🎐',
    accentHex: KAZUO_OGA_PALETTE.terracottaRoof,
    secondaryHex: KAZUO_OGA_PALETTE.tourBoatCream,
    trouserHex: KAZUO_OGA_PALETTE.tayIndigo,
    roleHint: 'Highland student red scarf & spinning wind pinwheel',
    attireTag: 'Red Scarf Shirt',
    headgearTag: 'Braided Pigtails',
    propTag: 'Bamboo Pinwheel',
    emotePose: 'waving',
    emoteLabel: 'Cheerful Wave',
    cadenceScale: 1.15,
    studioSpec: {
      stature: 'short',
      heightM: 1.3,
      bodyBuild: 'slender',
      widthScale: 0.91,
      face: {
        skinTone: '#eabfa0',
        irisColor: '#2e221c',
        blushColor: '#eb9488',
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
  8: {
    index: 8,
    id: 'red_dao_explorer',
    label: 'Red Dao Festival Explorer',
    icon: '🌺',
    accentHex: '#c8342d',
    secondaryHex: '#deb048',
    trouserHex: '#1f283d',
    roleHint: 'Scarlet Khăn đỏ turban, 7 silver nẹp bạc & brocade',
    attireTag: 'Dao Đỏ + Nẹp Bạc',
    headgearTag: 'Khăn Đỏ Turban',
    propTag: 'Brocade Basket',
    emotePose: 'waving',
    emoteLabel: 'Festival Wave',
    cadenceScale: 1.02,
    studioSpec: {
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
        secondaryColor: '#99282a',
        accentColor: '#deb048',
        trouserColor: '#1f283d',
        shoeColor: '#9c362e',
      },
      heldProp: 'woven_brocade_basket',
    },
  },
  9: {
    index: 9,
    id: 'tay_ruou_distiller',
    label: 'Rượu Men Lá Craftsman',
    icon: '🍶',
    accentHex: KAZUO_OGA_PALETTE.agedBamboo,
    secondaryHex: KAZUO_OGA_PALETTE.tayIndigo,
    trouserHex: '#23324d',
    roleHint: 'Indigo Áo chàm & forest-herb bamboo wine ladle',
    attireTag: 'Indigo Áo Chàm',
    headgearTag: 'Khăn Chàm',
    propTag: 'Bamboo Ladle',
    emotePose: 'distilling_wine',
    emoteLabel: 'Toast Men Lá',
    cadenceScale: 1.0,
    studioSpec: {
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
        eyeShape: 'round_warm',
        browArch: 'soft_arch',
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
  },
  10: {
    index: 10,
    id: 'shan_tea_trekker',
    label: 'Shan Tuyết Tea Trekker',
    icon: '🍵',
    accentHex: KAZUO_OGA_PALETTE.sunlitSage,
    secondaryHex: '#d8c189',
    trouserHex: '#263854',
    roleHint: 'Conical Nón lá, highland tunic & woven Gùi back-basket',
    attireTag: 'Shan Tea Tunic',
    headgearTag: 'Nón Lá',
    propTag: 'Woven Gùi Basket',
    emotePose: 'waving',
    emoteLabel: 'Highland Wave',
    cadenceScale: 1.03,
    studioSpec: {
      stature: 'average',
      heightM: 1.59,
      bodyBuild: 'athletic',
      widthScale: 0.97,
      face: {
        skinTone: '#dfb089',
        irisColor: '#38281d',
        blushColor: '#dc8f80',
        expression: 'warm_smile',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'round_warm',
        browArch: 'soft_arch',
        noseProfile: 'straight_bridge',
        ageCharacter: 'adult',
        earrings: 'silver_hoop',
      },
      hairStyle: 'tay_chignon_bun',
      hairColor: '#302926',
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
  11: {
    index: 11,
    id: 'dao_ritual_master',
    label: 'Dao Lễ Cấp Sắc Master',
    icon: '🥁',
    accentHex: '#dfc06b',
    secondaryHex: '#9e2a28',
    trouserHex: '#1f283b',
    roleHint: '5-peak ceremonial crown, tapestry robe & bronze bell',
    attireTag: 'Thầy Tào Robe',
    headgearTag: '5-Peak Crown',
    propTag: 'Chuông & Drumstick',
    emotePose: 'drumming_ritual',
    emoteLabel: 'Ring Chuông Dao',
    cadenceScale: 0.96,
    studioSpec: {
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
        eyeShape: 'wise_narrow',
        browArch: 'determined',
        noseProfile: 'straight_bridge',
        ageCharacter: 'elder',
        earrings: 'none',
      },
      hairStyle: 'elder_silver_bun',
      hairColor: '#3c3a40',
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
  12: {
    index: 12,
    id: 'tay_hat_then_traveler',
    label: 'Tày Hát Then Musician',
    icon: '🪕',
    accentHex: '#35507a',
    secondaryHex: KAZUO_OGA_PALETTE.terracottaRoof,
    trouserHex: '#22314c',
    roleHint: 'Indigo 5-panel Áo chàm, silver Kiềng cổ & Đàn tính lute',
    attireTag: '5-Panel Áo Chàm',
    headgearTag: 'Khăn Chàm',
    propTag: 'Đàn Tính Lute',
    emotePose: 'playing_dan_tinh',
    emoteLabel: 'Play Đàn Tính',
    cadenceScale: 1.02,
    studioSpec: {
      stature: 'average',
      heightM: 1.62,
      bodyBuild: 'slender',
      widthScale: 0.96,
      face: {
        skinTone: '#e8be9a',
        irisColor: '#33241d',
        blushColor: '#e49285',
        expression: 'serene',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'almond_gentle',
        browArch: 'soft_arch',
        noseProfile: 'button',
        ageCharacter: 'adult',
        earrings: 'silver_hoop',
      },
      hairStyle: 'long_indigo_braid',
      hairColor: '#242024',
      headgear: 'khan_cham_tay',
      headgearColor: KAZUO_OGA_PALETTE.tayIndigo,
      attire: {
        style: 'tay_cham_indigo_tunic',
        primaryColor: KAZUO_OGA_PALETTE.tayIndigo,
        secondaryColor: KAZUO_OGA_PALETTE.terracottaRoof,
        accentColor: KAZUO_OGA_PALETTE.creamMarking,
        trouserColor: '#22314c',
        shoeColor: '#422f24',
      },
      heldProp: 'dan_tinh_lute',
    },
  },
  13: {
    index: 13,
    id: 'highland_flute_wanderer',
    label: 'Highland Flute Traveler',
    icon: '🪈',
    accentHex: KAZUO_OGA_PALETTE.waterShallowJade,
    secondaryHex: KAZUO_OGA_PALETTE.agedBamboo,
    trouserHex: '#263652',
    roleHint: 'Conical Nón lá, indigo tunic & transverse bamboo sáo trúc',
    attireTag: 'Indigo Traveler',
    headgearTag: 'Nón Lá',
    propTag: 'Sáo Trúc Flute',
    emotePose: 'playing_flute',
    emoteLabel: 'Play Sáo Trúc',
    cadenceScale: 1.05,
    studioSpec: {
      stature: 'average',
      heightM: 1.56,
      bodyBuild: 'slender',
      widthScale: 0.94,
      face: {
        skinTone: '#e6bc98',
        irisColor: '#31231c',
        blushColor: '#e28f82',
        expression: 'warm_smile',
        glasses: 'none',
        facialHair: 'none',
        eyeShape: 'round_warm',
        browArch: 'soft_arch',
        noseProfile: 'button',
        ageCharacter: 'youth',
        earrings: 'none',
      },
      hairStyle: 'windswept_fringe',
      hairColor: '#28211e',
      headgear: 'non_la_conical',
      headgearColor: KAZUO_OGA_PALETTE.agedBamboo,
      attire: {
        style: 'tay_cham_indigo_tunic',
        primaryColor: '#2f466b',
        secondaryColor: KAZUO_OGA_PALETTE.waterShallowJade,
        accentColor: KAZUO_OGA_PALETTE.terracottaRoof,
        trouserColor: '#263652',
        shoeColor: '#483428',
      },
      heldProp: 'bamboo_flute_sao',
    },
  },
}

const ARCHETYPE_COUNT = 14

/**
 * Curated player presets showcased in `DropCharacterOverlay.tsx` Step 1, ordered with signature
 * Na Hang cultural travelers & explorers right up front.
 */
export const DEFAULT_PLAYER_PRESETS: readonly PlayerStylePreset[] = [
  ARCHETYPE_BY_STYLE_INDEX[6], // Plein-Air Sketch Artist / Valley Explorer
  ARCHETYPE_BY_STYLE_INDEX[12], // Tày Indigo Traveler / Hát Then Musician
  ARCHETYPE_BY_STYLE_INDEX[8], // Red Dao Festival Explorer (Khăn đỏ & silver nẹp bạc)
  ARCHETYPE_BY_STYLE_INDEX[10], // Shan Tuyết Highland Tea Trekker (Nón lá & Gùi basket)
  ARCHETYPE_BY_STYLE_INDEX[0], // EVN Hydro Engineer
  ARCHETYPE_BY_STYLE_INDEX[5], // Sông Gâm River Skipper
  ARCHETYPE_BY_STYLE_INDEX[3], // La Cà Quán Barista
  ARCHETYPE_BY_STYLE_INDEX[13], // Highland Flute Traveler
  ARCHETYPE_BY_STYLE_INDEX[1], // Tày Brocade Artisan
  ARCHETYPE_BY_STYLE_INDEX[4], // Sông Gâm Angler
  ARCHETYPE_BY_STYLE_INDEX[2], // 220kV Grid Engineer
  ARCHETYPE_BY_STYLE_INDEX[7], // Pinwheel Sprinter
]

/** Backward-compatible alias consumed by existing overlay imports */
export const PLAYER_STYLE_PRESETS: readonly PlayerStylePreset[] = DEFAULT_PLAYER_PRESETS

export interface PlayerCharacterSpec {
  /** Backend character PK if backed by `/api/v1/characters/`, else null */
  characterId?: number | null
  /** Simulation agent ID (usually character name) when inside `/simulate/:id` */
  agentId?: string | null
  name: string
  pronunciatio: string
  styleIndex: number
  traits?: string
  currently?: string
  /** Optional rich `/api/v1/characters/` biographical metadata for intelligent 7D+ Studio mapping */
  age?: number | null
  backstory?: string
  lifestyle?: string
  livingArea?: string
  dailyPlan?: string
  /** True when player explicitly picked a Studio outfit card in the overlay */
  styleManuallyChosen?: boolean
  /** Optional explicit 7D+ `GhibliCharacterSpec` override */
  studioSpecOverride?: GhibliCharacterSpec
}

export interface ResolvedPlayerStudioProfile {
  preset: PlayerStylePreset
  studioSpec: GhibliCharacterSpec
  emotePose: CharacterActivityPose
  emoteLabel: string
  seed: number
  cadenceScale: number
}

function hashPlayerSeed(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) % 9973 + 11
}

const WARM_SKIN_PALETTE = [
  '#ecc4a0',
  '#e6bc98',
  '#e2b38c',
  '#ddb18a',
  '#d9a77f',
  '#d5a077',
] as const

const WARM_BLUSH_PALETTE = [
  '#e8968a',
  '#e49285',
  '#e08d7f',
  '#d98a76',
  '#d48673',
  '#cf826f',
] as const

/**
 * Intelligently maps occupation, biography, traits & activity text (English + Vietnamese)
 * onto the best-fitting Na Hang 7D+ Studio archetype index (`0..13`).
 */
export function inferPlayerStyleIndexFromText(text: string, fallback = 6): number {
  const hay = text.toLowerCase()
  if (
    hay.includes('hát then') ||
    hay.includes('hat then') ||
    hay.includes('đàn tính') ||
    hay.includes('dan tinh') ||
    hay.includes('lute') ||
    hay.includes('singer') ||
    hay.includes('music') ||
    hay.includes('poet')
  ) {
    return 12
  }
  if (
    hay.includes('flute') ||
    hay.includes('sáo') ||
    hay.includes('piping') ||
    hay.includes('buffalo')
  ) {
    return 13
  }
  if (
    hay.includes('dao đỏ') ||
    hay.includes('red dao') ||
    hay.includes('khăn đỏ') ||
    hay.includes('khan do') ||
    hay.includes('nẹp bạc') ||
    hay.includes('triệu') ||
    hay.includes('festival')
  ) {
    return 8
  }
  if (
    hay.includes('thầy tào') ||
    hay.includes('shaman') ||
    hay.includes('cấp sắc') ||
    hay.includes('ritual') ||
    hay.includes('drum') ||
    hay.includes('chuông')
  ) {
    return 11
  }
  if (
    hay.includes('shan tuyết') ||
    hay.includes('shan tuyet') ||
    hay.includes('tea') ||
    hay.includes('chè') ||
    hay.includes('gùi') ||
    hay.includes('trekker') ||
    hay.includes('hiker') ||
    hay.includes('botan') ||
    hay.includes('herbal') ||
    hay.includes('forest')
  ) {
    return 10
  }
  if (
    hay.includes('rượu') ||
    hay.includes('men lá') ||
    hay.includes('distill') ||
    hay.includes('brew') ||
    hay.includes('wine')
  ) {
    return 9
  }
  if (
    hay.includes('dam') ||
    hay.includes('thủy điện') ||
    hay.includes('evn') ||
    hay.includes('inspect') ||
    hay.includes('spillway') ||
    hay.includes('hydro') ||
    hay.includes('civil')
  ) {
    return 0
  }
  if (
    hay.includes('weav') ||
    hay.includes('dệt') ||
    hay.includes('thổ cẩm') ||
    hay.includes('brocade') ||
    hay.includes('chàm') ||
    hay.includes('indigo') ||
    hay.includes('artisan')
  ) {
    return 1
  }
  if (
    hay.includes('220') ||
    hay.includes('grid') ||
    hay.includes('power') ||
    hay.includes('turbine') ||
    hay.includes('electric') ||
    hay.includes('tech')
  ) {
    return 2
  }
  if (
    hay.includes('cafe') ||
    hay.includes('cà phê') ||
    hay.includes('coffee') ||
    hay.includes('barista') ||
    hay.includes('phin') ||
    hay.includes('baker') ||
    hay.includes('cook') ||
    hay.includes('chef')
  ) {
    return 3
  }
  if (
    hay.includes('fish') ||
    hay.includes('angler') ||
    hay.includes('câu cá') ||
    hay.includes('chài') ||
    hay.includes('bè cá')
  ) {
    return 4
  }
  if (
    hay.includes('boat') ||
    hay.includes('thuyền') ||
    hay.includes('skipper') ||
    hay.includes('captain') ||
    hay.includes('sail') ||
    hay.includes('pier') ||
    hay.includes('cruise')
  ) {
    return 5
  }
  if (
    hay.includes('pinwheel') ||
    hay.includes('school') ||
    hay.includes('học sinh') ||
    hay.includes('student') ||
    hay.includes('runner') ||
    hay.includes('child')
  ) {
    return 7
  }
  if (
    hay.includes('paint') ||
    hay.includes('sketch') ||
    hay.includes('artist') ||
    hay.includes('họa sĩ') ||
    hay.includes('photo') ||
    hay.includes('writer') ||
    hay.includes('architect') ||
    hay.includes('explor')
  ) {
    return 6
  }
  return fallback
}

/**
 * Synthesizes a complete 7D+ `GhibliCharacterSpec` and signature `KeyF` emote from a
 * `PlayerCharacterSpec` (supporting both curated presets AND custom `/api/v1/characters/` records).
 */
export function resolvePlayerStudioProfile(spec: PlayerCharacterSpec): ResolvedPlayerStudioProfile {
  const bioCorpus = [
    spec.name,
    spec.traits ?? '',
    spec.backstory ?? '',
    spec.currently ?? '',
    spec.lifestyle ?? '',
    spec.livingArea ?? '',
    spec.dailyPlan ?? '',
  ]
    .join(' ')
    .trim()
  const hay = bioCorpus.toLowerCase()

  const seedKey = `${spec.characterId ?? ''}:${spec.agentId ?? ''}:${spec.name}:${spec.styleIndex}`
  const seed = hashPlayerSeed(seedKey)

  const resolvedIndex =
    spec.styleManuallyChosen || (!spec.characterId && !spec.traits && !spec.backstory)
      ? ((spec.styleIndex % ARCHETYPE_COUNT) + ARCHETYPE_COUNT) % ARCHETYPE_COUNT
      : inferPlayerStyleIndexFromText(
          bioCorpus,
          ((spec.styleIndex % ARCHETYPE_COUNT) + ARCHETYPE_COUNT) % ARCHETYPE_COUNT,
        )

  const preset = ARCHETYPE_BY_STYLE_INDEX[resolvedIndex] ?? ARCHETYPE_BY_STYLE_INDEX[6]
  if (spec.studioSpecOverride) {
    return {
      preset,
      studioSpec: spec.studioSpecOverride,
      emotePose: preset.emotePose,
      emoteLabel: preset.emoteLabel,
      seed,
      cadenceScale: preset.cadenceScale,
    }
  }

  const base = preset.studioSpec
  const hasRichCustomBio = Boolean(
    spec.characterId ||
      (spec.traits && spec.traits.trim().length > 0) ||
      (spec.backstory && spec.backstory.trim().length > 0) ||
      typeof spec.age === 'number',
  )

  if (!hasRichCustomBio) {
    return {
      preset,
      studioSpec: {
        ...base,
        face: { ...base.face },
        attire: { ...base.attire },
      },
      emotePose: preset.emotePose,
      emoteLabel: preset.emoteLabel,
      seed,
      cadenceScale: preset.cadenceScale,
    }
  }

  // Adapt age, stature, build, glasses, facial hair & expression from custom character profile!
  let ageCharacter: GhibliAgeCharacter = base.face.ageCharacter ?? 'adult'
  let stature: GhibliStature = base.stature
  let heightM = base.heightM
  let cadenceScale = preset.cadenceScale

  if (typeof spec.age === 'number' && Number.isFinite(spec.age)) {
    if (spec.age <= 12) {
      ageCharacter = 'child'
      stature = 'short'
      heightM = 1.26 + seededUnit(seed, 3.1) * 0.08
      cadenceScale = 1.14
    } else if (spec.age <= 17) {
      ageCharacter = 'youth'
      stature = 'short'
      heightM = 1.48 + seededUnit(seed, 3.7) * 0.08
      cadenceScale = 1.07
    } else if (spec.age >= 62) {
      ageCharacter = 'elder'
      heightM = Math.min(heightM, 1.62)
      cadenceScale = 0.96
    } else {
      ageCharacter = 'adult'
      heightM = THREE.MathUtils.clamp(
        base.heightM + (seededUnit(seed, 5.3) - 0.5) * 0.06,
        1.54,
        1.78,
      )
    }
  } else if (hay.includes('elder') || hay.includes('grandma') || hay.includes('grandpa') || hay.startsWith('ông ') || hay.startsWith('bà ')) {
    ageCharacter = 'elder'
    cadenceScale = 0.96
  } else if (hay.includes('child') || hay.startsWith('bé ')) {
    ageCharacter = 'child'
    stature = 'short'
    heightM = 1.3
    cadenceScale = 1.14
  }

  let bodyBuild: GhibliBodyBuild = base.bodyBuild
  let widthScale = base.widthScale
  if (hay.includes('athletic') || hay.includes('sporty') || hay.includes('strong') || hay.includes('fit')) {
    bodyBuild = 'athletic'
    widthScale = 1.04
  } else if (hay.includes('stocky') || hay.includes('sturdy') || hay.includes('broad')) {
    bodyBuild = 'stocky'
    widthScale = 1.09
  } else if (hay.includes('plump') || hay.includes('jolly') || hay.includes('round')) {
    bodyBuild = 'plump'
    widthScale = 1.13
  } else if (hay.includes('slender') || hay.includes('slim') || hay.includes('graceful')) {
    bodyBuild = 'slender'
    widthScale = 0.94
  }

  let expression: GhibliFacialExpression = base.face.expression
  let browArch: GhibliBrowArch = base.face.browArch ?? 'soft_arch'
  let eyeShape: GhibliEyeShape =
    ageCharacter === 'child'
      ? 'bright_child'
      : ageCharacter === 'elder'
        ? 'wise_narrow'
        : base.face.eyeShape ?? 'round_warm'

  if (hay.includes('cheerful') || hay.includes('energetic') || hay.includes('optimistic') || hay.includes('happy') || hay.includes('vui')) {
    expression = 'cheerful'
    browArch = 'soft_arch'
  } else if (hay.includes('focused') || hay.includes('analytical') || hay.includes('serious') || hay.includes('diligent')) {
    expression = 'focused'
    browArch = 'determined'
  } else if (hay.includes('serene') || hay.includes('calm') || hay.includes('gentle') || hay.includes('quiet') || hay.includes('poetic')) {
    expression = 'serene'
    eyeShape = ageCharacter === 'child' ? 'bright_child' : 'almond_gentle'
  } else if (hay.includes('kind') || hay.includes('warm') || hay.includes('friendly')) {
    expression = 'warm_smile'
    browArch = ageCharacter === 'elder' ? 'kind_droop' : 'soft_arch'
  }

  let glasses: GhibliGlassesStyle = base.face.glasses ?? 'none'
  if (
    hay.includes('glasses') ||
    hay.includes('spectacles') ||
    hay.includes('scholar') ||
    hay.includes('bookworm') ||
    hay.includes('professor') ||
    hay.includes('researcher') ||
    hay.includes('kính')
  ) {
    glasses = base.headgear === 'evn_hard_hat' ? 'safety_clear' : 'round_wire'
  }

  let facialHair: GhibliFacialHairStyle = base.face.facialHair ?? 'none'
  if (hay.includes('beard') || hay.includes('râu')) {
    facialHair = 'wispy_beard'
  } else if (hay.includes('mustache')) {
    facialHair = 'mustache'
  } else if (ageCharacter === 'child' || ageCharacter === 'youth') {
    facialHair = 'none'
  }

  const toneIdx = Math.floor(seededUnit(seed, 19.7) * WARM_SKIN_PALETTE.length) % WARM_SKIN_PALETTE.length
  const noseProfile: GhibliNoseProfile =
    ageCharacter === 'child' ? 'button' : base.face.noseProfile ?? 'straight_bridge'
  const earrings: GhibliEarringStyle = base.face.earrings ?? 'none'
  const hairColor = ageCharacter === 'elder' ? '#524f54' : base.hairColor

  return {
    preset,
    studioSpec: {
      ...base,
      stature,
      heightM,
      bodyBuild,
      widthScale,
      hairColor,
      face: {
        ...base.face,
        skinTone: WARM_SKIN_PALETTE[toneIdx],
        blushColor: WARM_BLUSH_PALETTE[toneIdx],
        expression,
        glasses,
        facialHair,
        eyeShape,
        browArch,
        noseProfile,
        ageCharacter,
        earrings,
      },
      attire: { ...base.attire },
    },
    emotePose: preset.emotePose,
    emoteLabel: preset.emoteLabel,
    seed,
    cadenceScale,
  }
}

export interface WalkablePointResult {
  x: number
  y: number
  z: number
  snapped: boolean
}

// ============================================================================
// Coordinate Conversions (Reverie Logical Tiles <-> Na Hang Diorama Meters)
// ============================================================================
export function worldXZToTile(
  world: Pick<NaHangWorldModel, 'HALF_WORLD_W' | 'HALF_WORLD_D' | 'WORLD_WIDTH_M' | 'WORLD_DEPTH_M'>,
  x: number,
  z: number,
): { x: number; y: number } {
  const u01 = THREE.MathUtils.clamp((x + world.HALF_WORLD_W) / world.WORLD_WIDTH_M, 0, 1)
  const v01 = THREE.MathUtils.clamp((z + world.HALF_WORLD_D) / world.WORLD_DEPTH_M, 0, 1)
  return {
    x: Math.round(u01 * REVERIE_MAX_TILE_X),
    y: Math.round(v01 * REVERIE_MAX_TILE_Y),
  }
}

export function tileToWorldXZ(
  world: Pick<NaHangWorldModel, 'HALF_WORLD_W' | 'HALF_WORLD_D' | 'WORLD_WIDTH_M' | 'WORLD_DEPTH_M'>,
  tileX: number,
  tileY: number,
): Vec2XZ {
  const u01 = THREE.MathUtils.clamp(tileX / REVERIE_MAX_TILE_X, 0, 1)
  const v01 = THREE.MathUtils.clamp(tileY / REVERIE_MAX_TILE_Y, 0, 1)
  return [
    u01 * world.WORLD_WIDTH_M - world.HALF_WORLD_W,
    v01 * world.WORLD_DEPTH_M - world.HALF_WORLD_D,
  ]
}

// ============================================================================
// Walkability, Shoreline Snapping & Smooth Obstacle Deflection
// ============================================================================
const SOLID_HOMESTEAD_IDS = [
  'tay_homestead_west_1',
  'tay_homestead_west_2',
  'tay_homestead_west_3',
  'tay_homestead_west_4',
  'tay_homestead_south_1',
  'tay_homestead_south_2',
  'tay_homestead_south_3',
] as const

/**
 * Evaluates whether `(x, z)` is a safe, dry walkable surface for a foot character,
 * including highway bridges (`gam_river_bridge_span`) and dam crest decks (`spillway_crest_bridge_span`).
 */
export function isPointWalkable(
  world: NaHangWorldModel,
  x: number,
  z: number,
  collisionWorld?: PlayerCollisionAdapter,
  radiusM = PLAYER_CAPSULE_RADIUS_M,
  refY?: number,
): boolean {
  if (collisionWorld) {
    return collisionWorld.isPointWalkable(x, z, radiusM, refY)
  }

  const margin = 10
  if (
    x < -world.HALF_WORLD_W + margin ||
    x > world.HALF_WORLD_W - margin ||
    z < -world.HALF_WORLD_D + margin ||
    z > world.HALF_WORLD_D - margin
  ) {
    return false
  }

  const roadHit = world.queryRoadNearest(x, z)
  if (roadHit.corridorId) {
    const rd = world.roads[roadHit.corridorId]
    const safeRoadHalfW = rd ? Math.min(rd.flatHalfW, 5.4) : 4.8
    if (roadHit.distanceM <= safeRoadHalfW) {
      const waterY = world.getWaterSurfaceY(x, z)
      if (
        roadHit.onDeck ||
        waterY === null ||
        world.getWalkableHeight(x, z) >= waterY + 0.15
      ) {
        return true
      }
    }
  }

  // Open water bodies are blocked when not on a bridge deck
  if (world.isReservoirWater(x, z) || world.isTailraceWater(x, z)) {
    return false
  }

  // Block the roaring concrete ski-jump spillway chute interior
  const sp = world.spillwayProfile
  const rxCh = x - sp.weirCenter[0]
  const rzCh = z - sp.weirCenter[1]
  const sCh = rxCh * sp.flowDir[0] + rzCh * sp.flowDir[1]
  const lCh = Math.abs(rxCh * sp.weirAxisDir[0] + rzCh * sp.weirAxisDir[1])
  if (sCh > 6.5 && sCh < sp.chuteLengthM + 22.0 && lCh < 29.0) {
    return false
  }

  // Block sheer karst cliffs
  if (world.getTerrainSlope(x, z) > 1.22) {
    return false
  }

  // Block inner solid walls of Powerhouse turbine hall (while keeping its forecourt deck open)
  const ph = world.landmarks.powerhouse
  const dxPh = x - ph.x
  const dzPh = z - ph.z
  const cosPh = Math.cos(ph.yawRad)
  const sinPh = Math.sin(ph.yawRad)
  const lxPh = Math.abs(dxPh * cosPh - dzPh * sinPh)
  const lzPh = Math.abs(dxPh * sinPh + dzPh * cosPh)
  if (lxPh < 34.0 && lzPh < 13.5) {
    return false
  }

  // Block tight central stilt-house cores while keeping courtyards & gardens open
  for (let i = 0; i < SOLID_HOMESTEAD_IDS.length; i++) {
    const lm = world.landmarks[SOLID_HOMESTEAD_IDS[i]]
    if (Math.hypot(x - lm.x, z - lm.z) < 5.6) {
      return false
    }
  }

  return true
}

/**
 * Resolves any map click or landmark coordinate `(x, z)` onto the nearest clean walkable surface.
 */
export function resolveNearestWalkablePoint(
  world: NaHangWorldModel,
  x: number,
  z: number,
  maxSearchRadiusM = 110,
  collisionWorld?: PlayerCollisionAdapter,
  refY?: number,
): WalkablePointResult {
  const clampedX = THREE.MathUtils.clamp(x, -world.HALF_WORLD_W + 12, world.HALF_WORLD_W - 12)
  const clampedZ = THREE.MathUtils.clamp(z, -world.HALF_WORLD_D + 12, world.HALF_WORLD_D - 12)

  const sampleY = (px: number, pz: number): number =>
    collisionWorld ? collisionWorld.sampleGroundY(px, pz, refY) : world.getWalkableHeight(px, pz)
  const walkableAt = (px: number, pz: number): boolean =>
    collisionWorld
      ? collisionWorld.isPointWalkable(px, pz, PLAYER_CAPSULE_RADIUS_M, refY)
      : isPointWalkable(world, px, pz)

  if (walkableAt(clampedX, clampedZ)) {
    return {
      x: clampedX,
      y: sampleY(clampedX, clampedZ),
      z: clampedZ,
      snapped: Math.hypot(clampedX - x, clampedZ - z) > 0.5,
    }
  }

  const angles = collisionWorld ? 24 : 20
  const startR = collisionWorld ? 1.5 : 3.0
  const stepR = collisionWorld ? 2.0 : 3.5
  for (let r = startR; r <= maxSearchRadiusM; r += stepR) {
    for (let k = 0; k < angles; k++) {
      const ang = (k / angles) * Math.PI * 2
      const tx = clampedX + Math.cos(ang) * r
      const tz = clampedZ + Math.sin(ang) * r
      if (walkableAt(tx, tz)) {
        return {
          x: tx,
          y: sampleY(tx, tz),
          z: tz,
          snapped: true,
        }
      }
    }
  }

  // Ultimate fallback: snap onto nearest road centerline (nudging clear of solid props if needed)
  const rd = world.queryRoadNearest(clampedX, clampedZ)
  let rx = rd.closestXZ[0]
  let rz = rd.closestXZ[1]
  if (collisionWorld && !walkableAt(rx, rz)) {
    for (let r = 1.5; r <= 6.0; r += 1.5) {
      let found = false
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2
        const tx = rx + Math.cos(ang) * r
        const tz = rz + Math.sin(ang) * r
        if (walkableAt(tx, tz)) {
          rx = tx
          rz = tz
          found = true
          break
        }
      }
      if (found) break
    }
  }
  return {
    x: rx,
    y: sampleY(rx, rz),
    z: rz,
    snapped: true,
  }
}

const DEFLECTION_ANGLES_RAD = [
  0,
  0.38,
  -0.38,
  0.78,
  -0.78,
  1.18,
  -1.18,
  1.45,
  -1.45,
] as const

const _stepCapsuleOut: PlayerCollisionMoveOut = {
  x: 0,
  y: 0,
  z: 0,
  blocked: false,
  hitObstacleId: null,
  hitTag: null,
}

/**
 * Advances `(curX, curZ)` by `(dx, dz)` while enforcing shoreline/cliff/bridge-parapet collision
 * and smoothly sliding along boundaries instead of snagging.
 */
export function stepWalkableMove(
  world: NaHangWorldModel,
  curX: number,
  curZ: number,
  dx: number,
  dz: number,
  outXZ: Vec2XZ,
  collisionWorld?: PlayerCollisionAdapter,
  curYOverride?: number,
): boolean {
  const stepLen = Math.hypot(dx, dz)
  if (stepLen < 1e-6) {
    outXZ[0] = curX
    outXZ[1] = curZ
    return false
  }

  if (collisionWorld) {
    const startY = curYOverride ?? collisionWorld.sampleGroundY(curX, curZ)
    _stepCapsuleOut.x = curX
    _stepCapsuleOut.y = startY
    _stepCapsuleOut.z = curZ
    _stepCapsuleOut.blocked = false
    _stepCapsuleOut.hitObstacleId = null
    _stepCapsuleOut.hitTag = null
    const ok = collisionWorld.resolveCapsuleMove(
      curX,
      startY,
      curZ,
      curX + dx,
      curZ + dz,
      PLAYER_CAPSULE_RADIUS_M,
      _stepCapsuleOut,
    )
    const movedDist = Math.hypot(_stepCapsuleOut.x - curX, _stepCapsuleOut.z - curZ)
    if (ok && movedDist > 1e-5) {
      outXZ[0] = _stepCapsuleOut.x
      outXZ[1] = _stepCapsuleOut.z
      return true
    }
    outXZ[0] = curX
    outXZ[1] = curZ
    return false
  }

  // Sub-step large synthetic displacements so per-step height delta (`<= 0.75m`) cannot tunnel
  // across walls/parapets or fail on moderate graded hillsides.
  const subSteps = Math.max(1, Math.ceil(stepLen / MAX_FALLBACK_SUBSTEP_M))
  const subLen = stepLen / subSteps
  const baseAng = Math.atan2(dz, dx)

  let runX = curX
  let runZ = curZ
  let runY = curYOverride ?? world.getWalkableHeight(curX, curZ)
  let anyMoved = false

  for (let s = 0; s < subSteps; s++) {
    let subMoved = false
    for (let i = 0; i < DEFLECTION_ANGLES_RAD.length; i++) {
      const deltaAng = DEFLECTION_ANGLES_RAD[i]
      const scale = i === 0 ? 1.0 : Math.max(0.35, Math.cos(deltaAng))
      const tryAng = baseAng + deltaAng
      const nx = runX + Math.cos(tryAng) * subLen * scale
      const nz = runZ + Math.sin(tryAng) * subLen * scale
      if (!isPointWalkable(world, nx, nz)) continue
      const ny = world.getWalkableHeight(nx, nz)
      // Prevent vaulting onto roofs or stepping off the side of a bridge deck (`> 0.75m`)
      if (Math.abs(ny - runY) > MAX_STEP_HEIGHT_DELTA_M) continue
      runX = nx
      runZ = nz
      runY = ny
      subMoved = true
      anyMoved = true
      break
    }
    if (!subMoved) break
  }

  outXZ[0] = runX
  outXZ[1] = runZ
  return anyMoved
}

// ============================================================================
// Curated Named Drop Places Across Na Hang
// ============================================================================
export function buildNaHangDropPlaces(
  world: NaHangWorldModel,
  collisionWorld?: PlayerCollisionAdapter,
): DropPlaceOption[] {
  const lm = world.landmarks
  const rawSpecs: Array<{
    id: string
    name: string
    shortName: string
    icon: string
    category: LandmarkCategory
    description: string
    targetXZ: Vec2XZ
    yawRad: number
    camOffset: [number, number, number]
  }> = [
    {
      id: 'la_ca_quan_cafe',
      name: 'La Cà Quán Riverside Café',
      shortName: 'La Cà Quán Café',
      icon: '☕',
      category: 'social_hub',
      description: 'Warm lantern-lit garden café overlooking Sông Gâm',
      targetXZ: [lm.la_ca_quan_cafe.x + 8, lm.la_ca_quan_cafe.z - 8],
      yawRad: -0.6,
      camOffset: [26, 14, -28],
    },
    {
      id: 'gam_river_bridge',
      name: 'Cầu Sông Gâm Highway Bridge',
      shortName: 'Sông Gâm Bridge',
      icon: '🌉',
      category: 'infrastructure',
      description: 'Multi-span bridge deck crossing the emerald Sông Gâm gorge',
      targetXZ: [lm.gam_river_bridge.x, lm.gam_river_bridge.z],
      yawRad: 0.42,
      camOffset: [32, 16, 26],
    },
    {
      id: 'na_hang_camping',
      name: 'Na Hang Riverside Camping',
      shortName: 'Riverside Camping',
      icon: '⛺',
      category: 'social_hub',
      description: 'Sunny riverside glamping meadow near SE bridgehead',
      targetXZ: [lm.na_hang_camping.x + 6, lm.na_hang_camping.z - 6],
      yawRad: 0.5,
      camOffset: [24, 13, -24],
    },
    {
      id: 'cfrd_dam_crest',
      name: 'Đập Thủy Điện Crest Promenade',
      shortName: 'Dam Crest Road',
      icon: '🏗️',
      category: 'hydro_engineering',
      description: 'Monumental 96.5m dam crest overlooking reservoir & valley',
      targetXZ: world.roads.dam_crest_road.samples[Math.floor(world.roads.dam_crest_road.samples.length * 0.42)]
        ? [
            world.roads.dam_crest_road.samples[Math.floor(world.roads.dam_crest_road.samples.length * 0.42)].x,
            world.roads.dam_crest_road.samples[Math.floor(world.roads.dam_crest_road.samples.length * 0.42)].z,
          ]
        : [lm.cfrd_dam.x, lm.cfrd_dam.z],
      yawRad: -0.85,
      camOffset: [-28, 15, 26],
    },
    {
      id: 'se_dam_viewpoint',
      name: 'SE Dam Panoramic Viewpoint',
      shortName: 'Dam Viewpoint',
      icon: '🏔️',
      category: 'social_hub',
      description: 'Stone balustrade overlook above the CFRD dam & island',
      targetXZ: [lm.se_dam_viewpoint.x - 6, lm.se_dam_viewpoint.z - 4],
      yawRad: -1.1,
      camOffset: [26, 15, 24],
    },
    {
      id: 'tay_village',
      name: 'Bản Tày Ven Đồi (Stilt Village)',
      shortName: 'Tày Stilt Village',
      icon: '🏡',
      category: 'vernacular_homestead',
      description: 'Indigo weaving stilt houses along Đường Trần Nhật Duật',
      targetXZ: lm.tay_homestead_west_2.accessXZ,
      yawRad: 0.45,
      camOffset: [26, 14, 24],
    },
    {
      id: 'hao_nam_pier',
      name: 'Bến Thuyền Du Lịch Hào Nam',
      shortName: 'Hào Nam Boat Pier',
      icon: '🛥️',
      category: 'waterfront',
      description: 'Sheltered NW reservoir cove landing for tour boats',
      targetXZ: lm.hao_nam_pier.accessXZ,
      yawRad: 0.72,
      camOffset: [-24, 14, -24],
    },
    {
      id: 'powerhouse_forecourt',
      name: '342 MW Powerhouse Forecourt',
      shortName: 'Powerhouse Deck',
      icon: '⚡',
      category: 'hydro_engineering',
      description: 'Downstream Francis turbine hall forecourt & tailrace deck',
      targetXZ: lm.powerhouse.accessXZ,
      yawRad: -0.3,
      camOffset: [-30, 15, 30],
    },
    {
      id: 'substation_220kv',
      name: 'Trạm Biến Áp 220kV Terrace',
      shortName: '220kV Switchyard',
      icon: '🔌',
      category: 'infrastructure',
      description: 'Southern hillside 220kV switchyard promenade off QL279',
      targetXZ: lm.substation_220kv.accessXZ,
      yawRad: 0.24,
      camOffset: [-28, 15, -26],
    },
    {
      id: 'diem_cau_ca',
      name: 'Điểm Câu Cá SE Cove',
      shortName: 'Fishing Cove',
      icon: '🎣',
      category: 'waterfront',
      description: 'Peaceful reed-lined reservoir angling spot off SE QL279',
      targetXZ: lm.diem_cau_ca_fishing_spot.accessXZ,
      yawRad: -0.35,
      camOffset: [-24, 14, -24],
    },
  ]

  return rawSpecs.map((sp) => {
    const resolved = resolveNearestWalkablePoint(
      world,
      sp.targetXZ[0],
      sp.targetXZ[1],
      80,
      collisionWorld,
    )
    const cx = THREE.MathUtils.clamp(resolved.x + sp.camOffset[0], -world.HALF_WORLD_W + 18, world.HALF_WORLD_W - 18)
    const cz = THREE.MathUtils.clamp(resolved.z + sp.camOffset[2], -world.HALF_WORLD_D + 18, world.HALF_WORLD_D - 18)
    const camGroundSample = collisionWorld
      ? collisionWorld.sampleGroundY(cx, cz)
      : world.getWalkableHeight(cx, cz)
    const groundAtCam = Math.max(
      camGroundSample,
      world.getWaterSurfaceY(cx, cz) ?? -Infinity,
    )
    const cy = Math.max(resolved.y + sp.camOffset[1], groundAtCam + 6.5)
    return {
      id: sp.id,
      name: sp.name,
      shortName: sp.shortName,
      icon: sp.icon,
      category: sp.category,
      description: sp.description,
      x: Math.round(resolved.x * 100) / 100,
      y: Math.round(resolved.y * 100) / 100,
      z: Math.round(resolved.z * 100) / 100,
      yawRad: sp.yawRad,
      camPos: [Math.round(cx * 10) / 10, Math.round(cy * 10) / 10, Math.round(cz * 10) / 10],
    }
  })
}

// ============================================================================
// Lightweight Road- & Bridge-Aware Waypoint Graph for Click-to-Walk
// ============================================================================
interface NavGraphNode {
  x: number
  y: number
  z: number
  edges: Array<{ to: number; cost: number }>
}

function isSegmentWalkable(
  world: NaHangWorldModel,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  sampleStepM = 2.6,
  collisionWorld?: PlayerCollisionAdapter,
): boolean {
  if (collisionWorld) {
    return collisionWorld.isSegmentWalkable(ax, az, bx, bz, PLAYER_CAPSULE_RADIUS_M)
  }
  const dist = Math.hypot(bx - ax, bz - az)
  if (dist < 0.25) return isPointWalkable(world, bx, bz)
  const steps = Math.max(1, Math.ceil(dist / sampleStepM))
  const actualStepM = dist / steps
  const maxSegmentStepY = Math.max(MAX_STEP_HEIGHT_DELTA_M, Math.min(2.4, actualStepM * 0.92))
  let prevY = world.getWalkableHeight(ax, az)
  for (let s = 1; s <= steps; s++) {
    const t = s / steps
    const px = ax + (bx - ax) * t
    const pz = az + (bz - az) * t
    if (!isPointWalkable(world, px, pz)) return false
    const py = world.getWalkableHeight(px, pz)
    if (Math.abs(py - prevY) > maxSegmentStepY) return false
    prevY = py
  }
  return true
}

export interface WalkableNavGraph {
  nodes: NavGraphNode[]
}

export function buildWalkableNavGraph(
  world: NaHangWorldModel,
  collisionWorld?: PlayerCollisionAdapter,
): WalkableNavGraph {
  const nodes: NavGraphNode[] = []
  const roadCorridors = Object.values(world.roads)

  const resolveRoadSample = (rx: number, rz: number): { x: number; y: number; z: number } | null => {
    if (!collisionWorld) {
      if (!isPointWalkable(world, rx, rz)) return null
      return { x: rx, y: world.getWalkableHeight(rx, rz), z: rz }
    }
    if (collisionWorld.isPointWalkable(rx, rz, PLAYER_CAPSULE_RADIUS_M)) {
      return { x: rx, y: collisionWorld.sampleGroundY(rx, rz), z: rz }
    }
    const nudged = resolveNearestWalkablePoint(world, rx, rz, 3.8, collisionWorld)
    if (
      Math.hypot(nudged.x - rx, nudged.z - rz) <= 4.0 &&
      collisionWorld.isPointWalkable(nudged.x, nudged.z, PLAYER_CAPSULE_RADIUS_M)
    ) {
      return { x: nudged.x, y: nudged.y, z: nudged.z }
    }
    return null
  }

  // 1. Sample nodes every ~22m along each road/bridge corridor and link sequential corridor samples
  for (const rd of roadCorridors) {
    const stride = Math.max(1, Math.round(22 / 2.5))
    let prevNodeIdx = -1
    for (let i = 0; i < rd.samples.length; i += stride) {
      const smp = rd.samples[i]
      const valid = resolveRoadSample(smp.x, smp.z)
      if (!valid) continue
      const idx = nodes.length
      nodes.push({ x: valid.x, y: valid.y, z: valid.z, edges: [] })
      if (prevNodeIdx >= 0) {
        const prev = nodes[prevNodeIdx]
        const d = Math.hypot(valid.x - prev.x, valid.z - prev.z)
        nodes[prevNodeIdx].edges.push({ to: idx, cost: d })
        nodes[idx].edges.push({ to: prevNodeIdx, cost: d })
      }
      prevNodeIdx = idx
    }
    // Always include the exact final sample of each corridor so junctions connect cleanly
    const lastSmp = rd.samples[rd.samples.length - 1]
    if (lastSmp) {
      const validLast = resolveRoadSample(lastSmp.x, lastSmp.z)
      if (validLast) {
        const prev = prevNodeIdx >= 0 ? nodes[prevNodeIdx] : null
        if (!prev || Math.hypot(validLast.x - prev.x, validLast.z - prev.z) > 3.0) {
          const idx = nodes.length
          nodes.push({
            x: validLast.x,
            y: validLast.y,
            z: validLast.z,
            edges: [],
          })
          if (prevNodeIdx >= 0 && prev) {
            const d = Math.hypot(validLast.x - prev.x, validLast.z - prev.z)
            nodes[prevNodeIdx].edges.push({ to: idx, cost: d })
            nodes[idx].edges.push({ to: prevNodeIdx, cost: d })
          }
        }
      }
    }
  }

  // 2. Link cross-corridor junctions where two nodes lie within 42m & walkable segment connects them
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z)
      if (d > 42.0) continue
      if (Math.abs(nodes[i].y - nodes[j].y) > 8.5) continue
      const alreadyLinked = nodes[i].edges.some((e) => e.to === j)
      if (alreadyLinked) continue
      if (isSegmentWalkable(world, nodes[i].x, nodes[i].z, nodes[j].x, nodes[j].z, 2.5, collisionWorld)) {
        nodes[i].edges.push({ to: j, cost: d })
        nodes[j].edges.push({ to: i, cost: d })
      }
    }
  }

  return { nodes }
}

/**
 * Computes a clean walkable `[x, z][]` waypoint path from `(startX, startZ)` to `(rawGoalX, rawGoalZ)`.
 * Uses direct line-of-sight when clear, or routes smoothly across Na Hang roads & bridges via Dijkstra.
 */
export function planWalkWaypoints(
  world: NaHangWorldModel,
  navGraph: WalkableNavGraph,
  startX: number,
  startZ: number,
  rawGoalX: number,
  rawGoalZ: number,
  collisionWorld?: PlayerCollisionAdapter,
  startRefY?: number,
): Vec2XZ[] {
  const goal = resolveNearestWalkablePoint(world, rawGoalX, rawGoalZ, 110, collisionWorld)

  if (isSegmentWalkable(world, startX, startZ, goal.x, goal.z, 2.5, collisionWorld)) {
    return [[goal.x, goal.z]]
  }

  const n = navGraph.nodes.length
  if (n === 0) {
    return [[goal.x, goal.z]]
  }

  // Virtual node `n` = start, `n + 1` = goal
  const total = n + 2
  const startIdx = n
  const goalIdx = n + 1
  const dist = new Float64Array(total).fill(Infinity)
  const prev = new Int32Array(total).fill(-1)
  const visited = new Uint8Array(total)
  dist[startIdx] = 0

  const startLinks: Array<{ to: number; cost: number }> = []
  const goalFromNodeCost = new Float64Array(n).fill(Infinity)

  for (let i = 0; i < n; i++) {
    const nd = navGraph.nodes[i]
    const ds = Math.hypot(nd.x - startX, nd.z - startZ)
    if (
      ds <= 165 &&
      (typeof startRefY !== 'number' || Math.abs(nd.y - startRefY) <= 18.0) &&
      isSegmentWalkable(world, startX, startZ, nd.x, nd.z, 3.0, collisionWorld)
    ) {
      startLinks.push({ to: i, cost: ds })
    }
    const dg = Math.hypot(nd.x - goal.x, nd.z - goal.z)
    if (dg <= 165 && isSegmentWalkable(world, nd.x, nd.z, goal.x, goal.z, 3.0, collisionWorld)) {
      goalFromNodeCost[i] = dg
    }
  }

  // Fallback if start or goal is deep in a meadow >165m from a road node: connect to closest node
  if (startLinks.length === 0) {
    let bestI = 0
    let bestD = Infinity
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(navGraph.nodes[i].x - startX, navGraph.nodes[i].z - startZ)
      if (d < bestD) {
        bestD = d
        bestI = i
      }
    }
    startLinks.push({ to: bestI, cost: bestD * 1.5 })
  }
  let hasGoalLink = false
  for (let i = 0; i < n; i++) {
    if (goalFromNodeCost[i] < Infinity) {
      hasGoalLink = true
      break
    }
  }
  if (!hasGoalLink) {
    let bestI = 0
    let bestD = Infinity
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(navGraph.nodes[i].x - goal.x, navGraph.nodes[i].z - goal.z)
      if (d < bestD) {
        bestD = d
        bestI = i
      }
    }
    goalFromNodeCost[bestI] = bestD * 1.5
  }

  for (let step = 0; step < total; step++) {
    let u = -1
    let best = Infinity
    for (let i = 0; i < total; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i]
        u = i
      }
    }
    if (u === -1 || u === goalIdx) break
    visited[u] = 1

    if (u === startIdx) {
      for (const e of startLinks) {
        const nd = best + e.cost
        if (nd < dist[e.to]) {
          dist[e.to] = nd
          prev[e.to] = startIdx
        }
      }
    } else if (u < n) {
      for (const e of navGraph.nodes[u].edges) {
        const nd = best + e.cost
        if (nd < dist[e.to]) {
          dist[e.to] = nd
          prev[e.to] = u
        }
      }
      if (goalFromNodeCost[u] < Infinity) {
        const ng = best + goalFromNodeCost[u]
        if (ng < dist[goalIdx]) {
          dist[goalIdx] = ng
          prev[goalIdx] = u
        }
      }
    }
  }

  if (prev[goalIdx] === -1) {
    return [[goal.x, goal.z]]
  }

  const rawPts: Vec2XZ[] = [[goal.x, goal.z]]
  let cur = prev[goalIdx]
  while (cur !== -1 && cur !== startIdx) {
    rawPts.push([navGraph.nodes[cur].x, navGraph.nodes[cur].z])
    cur = prev[cur]
  }
  rawPts.reverse()

  // String-pull redundant intermediate waypoints where direct walkable sightline exists
  const smoothed: Vec2XZ[] = []
  let anchorX = startX
  let anchorZ = startZ
  let idx = 0
  while (idx < rawPts.length) {
    let furthest = idx
    for (let probe = rawPts.length - 1; probe > idx; probe--) {
      if (
        isSegmentWalkable(world, anchorX, anchorZ, rawPts[probe][0], rawPts[probe][1], 2.5, collisionWorld)
      ) {
        furthest = probe
        break
      }
    }
    smoothed.push(rawPts[furthest])
    anchorX = rawPts[furthest][0]
    anchorZ = rawPts[furthest][1]
    idx = furthest + 1
  }

  return smoothed
}

// ============================================================================
// 3D Studio Player Avatar, Ground Beacon & Real-Time Biomechanical Controller
// ============================================================================
function createPlayerBadgeTexture(
  name: string,
  pronunciatio: string,
  roleLabel: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 104
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const w = canvas.width
  const h = canvas.height
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(22, 38, 44, 0.92)'
  ctx.strokeStyle = '#f6b94d'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.roundRect(4, 4, w - 8, h - 8, 44)
  ctx.fill()
  ctx.stroke()

  const shortName = name.length > 22 ? `${name.slice(0, 20)}…` : name
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '700 26px system-ui, sans-serif'
  ctx.fillStyle = '#fffaf0'
  ctx.fillText(`${pronunciatio} ${shortName}`, w * 0.5, h * 0.37)

  const subtitle = roleLabel ? `YOU • ${roleLabel.toUpperCase()}` : 'YOU • CONTROLLABLE'
  ctx.font = '600 16px system-ui, sans-serif'
  ctx.fillStyle = '#8ce6d4'
  ctx.fillText(subtitle.length > 34 ? `${subtitle.slice(0, 32)}…` : subtitle, w * 0.5, h * 0.73)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

export interface PlayerTelemetrySnapshot {
  x: number
  y: number
  z: number
  tileX: number
  tileY: number
  locationLabel: string
  isMoving: boolean
  isRunning: boolean
  hasDestination: boolean
  activeEmote?: CharacterActivityPose | null
  archetypeLabel?: string
}

export interface NaHangPlayerControllerOptions {
  world: NaHangWorldModel
  collisionWorld?: PlayerCollisionAdapter
  sharedUniforms?: GhibliShaderUniforms
  /** Enable automatic AAA 65-joint SkinnedMesh Cast upgrade for the Player avatar (default: true in browser, false in jsdom). */
  enableAaaCastGlbs?: boolean
  /** Base URL for AAA Cast GLBs (defaults to `GHIBLI_KIT_BASE_URL`). */
  aaaCastBaseUrl?: string
  /** Dependency-injected GLTF loader for deterministic unit tests. */
  vrmLoadGltf?: (url: string) => Promise<GLTF>
  onMaterialCreated?: (root: THREE.Object3D) => void
  onFootstepOrLand?: (event: PlayerFootstepOrLandEvent) => void
  onObstacleBump?: (
    hitId: string,
    hitTag: string | null,
    x: number,
    y: number,
    z: number,
  ) => void
}

export interface NaHangPlayerControllerHandle {
  readonly group: THREE.Group
  readonly navGraph: WalkableNavGraph
  readonly dropPlaces: readonly DropPlaceOption[]
  onFootstepOrLand?: (event: PlayerFootstepOrLandEvent) => void
  onObstacleBump?: (
    hitId: string,
    hitTag: string | null,
    x: number,
    y: number,
    z: number,
  ) => void
  hasActivePlayer(): boolean
  getPlayerSpec(): PlayerCharacterSpec | null
  getVrmAdapter?(): VrmCharacterAdapter | null
  getPosition(out: THREE.Vector3): boolean
  getHeadingYaw(): number
  /** Drops / spawns or teleports the player character onto the nearest walkable point around `(x, z)` */
  dropPlayerAt(
    spec: PlayerCharacterSpec,
    x: number,
    z: number,
    yawRad?: number,
  ): WalkablePointResult
  /** Updates live 3D drop-preview ring & light beam during "Pick a Place" mode */
  setDropPreviewPoint(point: { x: number; z: number } | null): WalkablePointResult | null
  /** Sets a click-to-walk target on the map (`run = true` for brisk jog) */
  setWalkDestination(x: number, z: number, run?: boolean): WalkablePointResult | null
  clearWalkDestination(): void
  /** Triggers an expressive `'waving'` greeting or the character's role-matched prop gesture */
  triggerEmote(poseOverride?: CharacterActivityPose): void
  /** Turns the player toward `(targetX, targetZ)` and triggers a contextual interaction/emote pose */
  faceTowardsAndEmote(
    targetX: number,
    targetZ: number,
    pose?: CharacterActivityPose,
  ): void
  removePlayer(): void
  /** Zero-GC per-frame update. When `acceptKeyboardInput` is true, WASD/Arrows/Shift/Space/F control the player. */
  update(
    dtSec: number,
    elapsedSec: number,
    camera: THREE.Camera,
    pressedKeys: ReadonlySet<string>,
    acceptKeyboardInput: boolean,
    windStrength: number,
  ): void
  sampleTelemetry(): PlayerTelemetrySnapshot | null
  dispose(): void
}

const _camFwdXZ = new THREE.Vector3()
const _camRightXZ = new THREE.Vector3()
const _worldUp = new THREE.Vector3(0, 1, 0)
const _stepOutXZ: Vec2XZ = [0, 0]
const _moveOut: PlayerCollisionMoveOut = {
  x: 0,
  y: 0,
  z: 0,
  blocked: false,
  hitObstacleId: null,
  hitTag: null,
}

function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  return current + (target - current) * (1.0 - Math.exp(-stiffness * dt))
}

function shortestAngleDiff(fromRad: number, toRad: number): number {
  return Math.atan2(Math.sin(toRad - fromRad), Math.cos(toRad - fromRad))
}

function expDampAngle(currentRad: number, targetRad: number, stiffness: number, dt: number): number {
  const diff = shortestAngleDiff(currentRad, targetRad)
  return currentRad + diff * (1.0 - Math.exp(-stiffness * dt))
}

export function createNaHangPlayerController(
  options: NaHangPlayerControllerOptions,
): NaHangPlayerControllerHandle {
  const { world, collisionWorld, sharedUniforms, onMaterialCreated } = options
  const navGraph = buildWalkableNavGraph(world, collisionWorld)
  const dropPlaces = buildNaHangDropPlaces(world, collisionWorld)

  const sampleGroundY = (x: number, z: number, refY?: number): number =>
    collisionWorld ? collisionWorld.sampleGroundY(x, z, refY) : world.getWalkableHeight(x, z)

  const sharedGeos: THREE.BufferGeometry[] = []
  const sharedMats: THREE.Material[] = []

  const group = new THREE.Group()
  group.name = 'na_hang_player_controller'

  // 1. 3D Drop Preview Beacon (shown while picking a place on the map)
  const previewGroup = new THREE.Group()
  previewGroup.name = 'drop_place_preview_beacon'
  previewGroup.visible = false
  const prevOuterGeo = new THREE.RingGeometry(1.15, 1.48, 32)
  prevOuterGeo.rotateX(-Math.PI * 0.5)
  sharedGeos.push(prevOuterGeo)
  const prevOuterMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  sharedMats.push(prevOuterMat)
  const prevOuterRing = new THREE.Mesh(prevOuterGeo, prevOuterMat)
  prevOuterRing.position.y = 0.08
  previewGroup.add(prevOuterRing)

  const prevBeamGeo = new THREE.CylinderGeometry(0.42, 0.92, 9.5, 20, 1, true)
  prevBeamGeo.translate(0, 4.75, 0)
  sharedGeos.push(prevBeamGeo)
  const prevBeamMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.waterShallowJade,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  sharedMats.push(prevBeamMat)
  const prevBeam = new THREE.Mesh(prevBeamGeo, prevBeamMat)
  previewGroup.add(prevBeam)

  const prevPinGeo = new THREE.ConeGeometry(0.55, 1.25, 6)
  prevPinGeo.rotateX(Math.PI)
  sharedGeos.push(prevPinGeo)
  const prevPinMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
  })
  sharedMats.push(prevPinMat)
  const prevPin = new THREE.Mesh(prevPinGeo, prevPinMat)
  prevPin.position.y = 3.2
  previewGroup.add(prevPin)
  group.add(previewGroup)

  // 2. 3D Click-to-Walk Destination Marker
  const waypointGroup = new THREE.Group()
  waypointGroup.name = 'player_walk_waypoint_marker'
  waypointGroup.visible = false
  const wpRingGeo = new THREE.RingGeometry(0.52, 0.74, 28)
  wpRingGeo.rotateX(-Math.PI * 0.5)
  sharedGeos.push(wpRingGeo)
  const wpRingMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.waterShallowJade,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  sharedMats.push(wpRingMat)
  const wpRing = new THREE.Mesh(wpRingGeo, wpRingMat)
  wpRing.position.y = 0.06
  waypointGroup.add(wpRing)

  const wpDiamondGeo = new THREE.OctahedronGeometry(0.28, 0)
  sharedGeos.push(wpDiamondGeo)
  const wpDiamondMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
  })
  sharedMats.push(wpDiamondMat)
  const wpDiamond = new THREE.Mesh(wpDiamondGeo, wpDiamondMat)
  wpDiamond.position.y = 1.15
  waypointGroup.add(wpDiamond)
  group.add(waypointGroup)

  // 3. Player Ground Aura Halo Geometry & Material (reused across character switches)
  const auraOuterGeo = new THREE.RingGeometry(0.54, 0.72, 28)
  auraOuterGeo.rotateX(-Math.PI * 0.5)
  sharedGeos.push(auraOuterGeo)
  const auraOuterMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  })
  sharedMats.push(auraOuterMat)

  const auraInnerGeo = new THREE.RingGeometry(0.36, 0.46, 24)
  auraInnerGeo.rotateX(-Math.PI * 0.5)
  sharedGeos.push(auraInnerGeo)
  const auraInnerMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.waterShallowJade,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  })
  sharedMats.push(auraInnerMat)

  // Pre-allocated zero-GC motion solver parameter block
  const motionParams: StudioMotionParams = {
    stridePhaseRad: 0,
    gaitBlend: 0,
    elapsedSec: 0,
    dt: 0.016,
    gust: 0,
    pauseGesturePhase: 0,
    gazeYawRad: 0,
    gazePitchRad: 0,
    speedMps: 0,
    runBlend: 0,
    turnRateRadPerSec: 0,
    groundSlopeRad: 0,
    footGroundOffsetYL: 0,
    footGroundOffsetYR: 0,
    activityPose: 'locomotion',
    activityPhase: 0,
    talkIntensity: 0,
  }

  let activeSpec: PlayerCharacterSpec | null = null
  let activeProfile: ResolvedPlayerStudioProfile | null = null
  let builtRig: StudioCharacterRig | null = null
  let playerVrmAdapter: VrmCharacterAdapter | null = null
  let badgeSprite: THREE.Sprite | null = null
  let badgeMat: THREE.SpriteMaterial | null = null
  let badgeTex: THREE.CanvasTexture | null = null
  let auraGroup: THREE.Group | null = null

  let posX = 0
  let posY = 0
  let posZ = 0
  let headingYaw = 0
  let targetYaw = 0
  let smoothedTurnRate = 0
  let currentSpeedMps = 0
  let moveDirX = 0
  let moveDirZ = 1
  let gaitBlend = 0
  let runBlend = 0
  let stridePhase = 0
  let gazeYaw = 0

  // Parachute/hop entrance & Spacebar jump physics
  let dropEntranceRemSec = 0
  const dropEntranceDurSec = 0.34
  let jumpOffsetY = 0
  let jumpVelY = 0
  let spaceWasDown = false

  // Expressive `KeyF` emote state (`'waving'` or role-matched prop gesture)
  let fWasDown = false
  let activeEmotePose: CharacterActivityPose = 'waving'
  let emoteRemSec = 0
  let emoteAgeSec = 0
  let emoteStartedWhileMoving = false
  let emoteToggleCounter = 0

  // Click-to-walk queue & tactile event state
  let waypoints: Vec2XZ[] = []
  let waypointIdx = 0
  let walkToRunMode = false
  let isCurrentlyMoving = false
  let isCurrentlyRunning = false
  let waypointBlockedFrames = 0
  let lastBumpObstacleId: string | null = null
  let bumpCooldownSec = 0

  function teardownActiveRig(): void {
    if (auraGroup && auraGroup.parent) {
      auraGroup.parent.remove(auraGroup)
    }
    auraGroup = null
    if (badgeSprite && badgeSprite.parent) {
      badgeSprite.parent.remove(badgeSprite)
    }
    badgeSprite = null
    if (badgeTex) {
      badgeTex.dispose()
      badgeTex = null
    }
    if (badgeMat) {
      badgeMat.dispose()
      badgeMat = null
    }
    if (playerVrmAdapter) {
      if (playerVrmAdapter.root.parent) {
        playerVrmAdapter.root.parent.remove(playerVrmAdapter.root)
      }
      playerVrmAdapter.dispose()
      playerVrmAdapter = null
    }
    if (builtRig) {
      if (builtRig.root.parent) builtRig.root.parent.remove(builtRig.root)
      builtRig.dispose()
      builtRig = null
    }
  }

  function rebuildPlayerRig(spec: PlayerCharacterSpec): void {
    teardownActiveRig()

    const profile = resolvePlayerStudioProfile(spec)
    activeProfile = profile

    const built = assembleCharacterInStudio(profile.studioSpec, {
      id: spec.agentId || `player_${spec.characterId ?? 'local'}`,
      seed: profile.seed,
      dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE,
      sharedUniforms,
    })
    onMaterialCreated?.(built.root)

    // Upgrade Player avatar to full 65-joint AAA Cast GLB with live Idle/Walk/Run/Wave/Work crossfades!
    const isJsdom =
      typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
    const enableAaaCast = options.enableAaaCastGlbs ?? (Boolean(options.vrmLoadGltf) || !isJsdom)
    if (enableAaaCast) {
      const castUrl = resolveAaaCastGlbUrlForSpec(
        profile.studioSpec,
        spec.agentId || profile.preset.id,
        profile.preset.label,
        options.aaaCastBaseUrl ?? GHIBLI_KIT_BASE_URL,
      )
      playerVrmAdapter = createVrmCharacterAdapter({
        spec: profile.studioSpec,
        existingProceduralRig: built,
        buildOptions: {
          id: spec.agentId || `player_${spec.characterId ?? 'local'}`,
          seed: profile.seed,
          dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE,
          sharedUniforms,
        },
        assetUrl: castUrl,
        expression: profile.studioSpec.face.expression,
        allowInJsdom: Boolean(options.enableAaaCastGlbs || options.vrmLoadGltf),
        loadGltf: options.vrmLoadGltf,
      })
      built.root.add(playerVrmAdapter.root)
    }

    auraGroup = new THREE.Group()
    auraGroup.position.y = 0.025
    auraGroup.add(new THREE.Mesh(auraOuterGeo, auraOuterMat))
    auraGroup.add(new THREE.Mesh(auraInnerGeo, auraInnerMat))
    built.root.add(auraGroup)

    badgeTex = createPlayerBadgeTexture(spec.name, spec.pronunciatio, profile.preset.label)
    badgeMat = new THREE.SpriteMaterial({
      ...(badgeTex ? { map: badgeTex } : {}),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      sizeAttenuation: true,
    })
    badgeSprite = new THREE.Sprite(badgeMat)
    badgeSprite.position.set(0, built.scaledHeightM + 0.68, 0)
    badgeSprite.scale.set(3.2, 0.7, 1)
    built.root.add(badgeSprite)

    group.add(built.root)
    builtRig = built
  }

  function dropPlayerAt(
    spec: PlayerCharacterSpec,
    x: number,
    z: number,
    yawRad?: number,
  ): WalkablePointResult {
    const resolved = resolveNearestWalkablePoint(world, x, z, 110, collisionWorld)
    const exactY = sampleGroundY(resolved.x, resolved.z, resolved.y)
    resolved.y = exactY

    const specChanged =
      !activeSpec ||
      activeSpec.name !== spec.name ||
      activeSpec.pronunciatio !== spec.pronunciatio ||
      activeSpec.styleIndex !== spec.styleIndex ||
      activeSpec.agentId !== spec.agentId ||
      activeSpec.characterId !== spec.characterId ||
      activeSpec.traits !== spec.traits ||
      activeSpec.currently !== spec.currently ||
      activeSpec.age !== spec.age ||
      activeSpec.backstory !== spec.backstory ||
      activeSpec.lifestyle !== spec.lifestyle ||
      activeSpec.styleManuallyChosen !== spec.styleManuallyChosen

    activeSpec = { ...spec }
    if (specChanged || !builtRig) {
      rebuildPlayerRig(activeSpec)
    }

    posX = resolved.x
    posY = exactY
    posZ = resolved.z
    if (typeof yawRad === 'number') {
      headingYaw = yawRad
      targetYaw = yawRad
    }
    moveDirX = Math.sin(headingYaw)
    moveDirZ = Math.cos(headingYaw)
    currentSpeedMps = 0
    smoothedTurnRate = 0
    gaitBlend = 0
    runBlend = 0
    stridePhase = 0
    emoteRemSec = 0
    emoteAgeSec = 0
    waypoints = []
    waypointIdx = 0
    waypointBlockedFrames = 0
    lastBumpObstacleId = null
    bumpCooldownSec = 0
    waypointGroup.visible = false
    previewGroup.visible = false
    dropEntranceRemSec = dropEntranceDurSec
    jumpOffsetY = 0
    jumpVelY = 0

    if (builtRig) {
      builtRig.root.visible = true
      builtRig.root.position.set(posX, posY + PLAYER_SHOE_SOLE_OFFSET_M + 2.8, posZ)
      builtRig.root.rotation.y = headingYaw
    }
    return resolved
  }

  function setDropPreviewPoint(point: { x: number; z: number } | null): WalkablePointResult | null {
    if (!point) {
      previewGroup.visible = false
      return null
    }
    const resolved = resolveNearestWalkablePoint(world, point.x, point.z, 110, collisionWorld)
    const exactY = sampleGroundY(resolved.x, resolved.z, resolved.y)
    resolved.y = exactY
    previewGroup.visible = true
    previewGroup.position.set(resolved.x, exactY, resolved.z)
    return resolved
  }

  function setWalkDestination(x: number, z: number, run = false): WalkablePointResult | null {
    if (!builtRig || !activeSpec) return null
    const resolved = resolveNearestWalkablePoint(world, x, z, 110, collisionWorld)
    resolved.y = sampleGroundY(resolved.x, resolved.z, resolved.y)
    waypoints = planWalkWaypoints(
      world,
      navGraph,
      posX,
      posZ,
      resolved.x,
      resolved.z,
      collisionWorld,
      posY,
    )
    waypointIdx = 0
    waypointBlockedFrames = 0
    walkToRunMode = run
    emoteRemSec = 0
    if (waypoints.length > 0) {
      const finalPt = waypoints[waypoints.length - 1]
      const fy = sampleGroundY(finalPt[0], finalPt[1], resolved.y)
      waypointGroup.position.set(finalPt[0], fy, finalPt[1])
      waypointGroup.visible = true
    }
    return resolved
  }

  function clearWalkDestination(): void {
    waypoints = []
    waypointIdx = 0
    waypointBlockedFrames = 0
    waypointGroup.visible = false
  }

  function triggerEmote(poseOverride?: CharacterActivityPose): void {
    if (!builtRig || !activeProfile) return
    const rolePose = activeProfile.emotePose
    let chosen: CharacterActivityPose
    if (poseOverride) {
      chosen = poseOverride
    } else if (isCurrentlyMoving) {
      // Strolling greeting wave keeps lower body comfortable while right hand waves warmly
      chosen = 'waving'
    } else if (rolePose !== 'waving' && emoteRemSec > 0.3 && activeEmotePose === rolePose) {
      // Pressing `F` again during a prop performance alternates to a warm `'waving'` greeting
      chosen = 'waving'
    } else {
      chosen = rolePose
      emoteToggleCounter++
    }
    activeEmotePose = chosen
    emoteStartedWhileMoving = isCurrentlyMoving
    emoteAgeSec = 0
    emoteRemSec = isCurrentlyMoving ? 1.65 : chosen === 'waving' ? 2.9 : 4.2
  }

  function faceTowardsAndEmote(
    targetX: number,
    targetZ: number,
    pose?: CharacterActivityPose,
  ): void {
    if (!builtRig || !activeProfile) return
    clearWalkDestination()
    currentSpeedMps = 0
    isCurrentlyMoving = false
    isCurrentlyRunning = false
    gaitBlend = 0
    runBlend = 0

    const dx = targetX - posX
    const dz = targetZ - posZ
    if (Math.hypot(dx, dz) > 1e-4) {
      const yaw = Math.atan2(dx, dz)
      targetYaw = yaw
      headingYaw = yaw
      moveDirX = Math.sin(yaw)
      moveDirZ = Math.cos(yaw)
      builtRig.root.rotation.y = yaw
    }
    gazeYaw = 0

    const chosenPose = pose ?? activeProfile.emotePose
    activeEmotePose = chosenPose
    emoteStartedWhileMoving = false
    emoteAgeSec = 0
    emoteRemSec = chosenPose === 'waving' ? 2.9 : 4.2
    emoteToggleCounter++

    motionParams.stridePhaseRad = stridePhase
    motionParams.gaitBlend = 0
    motionParams.dt = 0.016
    motionParams.gazeYawRad = 0
    motionParams.gazePitchRad = 0
    motionParams.speedMps = 0
    motionParams.runBlend = 0
    motionParams.turnRateRadPerSec = 0
    motionParams.activityPose = activeEmotePose
    motionParams.activityPhase = emoteToggleCounter * 0.7
    motionParams.talkIntensity =
      activeEmotePose === 'waving' ||
      activeEmotePose === 'conversing' ||
      activeEmotePose === 'playing_dan_tinh'
        ? 0.65
        : 0
    if (playerVrmAdapter && playerVrmAdapter.mode !== 'procedural_fallback') {
      builtRig.bodyGroup.visible = false
      playerVrmAdapter.update(motionParams)
    } else {
      solveCharacterMotionZeroGC(builtRig, motionParams)
    }
  }

  function removePlayer(): void {
    activeSpec = null
    activeProfile = null
    emoteRemSec = 0
    clearWalkDestination()
    previewGroup.visible = false
    teardownActiveRig()
  }

  function resolveLocationLabel(x: number, z: number): string {
    let bestName = ''
    let bestD = 92
    for (const lm of Object.values(world.landmarks)) {
      const d = Math.hypot(x - lm.x, z - lm.z)
      if (d < bestD) {
        bestD = d
        bestName = lm.realWorldName.split('(')[0].trim()
      }
    }
    if (bestName) return bestName
    const rd = world.queryRoadNearest(x, z)
    if (rd.corridorId && rd.distanceM < 28) {
      return world.roads[rd.corridorId].name.split('(')[0].trim()
    }
    return 'Na Hang Valley'
  }

  const handle: NaHangPlayerControllerHandle = {
    group,
    navGraph,
    dropPlaces,
    onFootstepOrLand: options.onFootstepOrLand,
    onObstacleBump: options.onObstacleBump,
    hasActivePlayer: () => Boolean(activeSpec && builtRig),
    getPlayerSpec: () => (activeSpec ? { ...activeSpec } : null),
    getVrmAdapter: () => playerVrmAdapter,
    getPosition: (out: THREE.Vector3) => {
      if (!activeSpec || !builtRig) return false
      out.set(posX, posY, posZ)
      return true
    },
    getHeadingYaw: () => headingYaw,
    dropPlayerAt,
    setDropPreviewPoint,
    setWalkDestination,
    clearWalkDestination,
    triggerEmote,
    faceTowardsAndEmote,
    removePlayer,
    update,
    sampleTelemetry,
    dispose,
  }

  function update(
    rawDtSec: number,
    elapsedSec: number,
    camera: THREE.Camera,
    pressedKeys: ReadonlySet<string>,
    acceptKeyboardInput: boolean,
    windStrength: number,
  ): void {
    const dt = Math.max(0.001, Math.min(0.08, rawDtSec))
    bumpCooldownSec = Math.max(0, bumpCooldownSec - dt)

    if (previewGroup.visible) {
      prevOuterRing.rotation.z = elapsedSec * 1.1
      const pulse = 1 + Math.sin(elapsedSec * 4.2) * 0.08
      prevOuterRing.scale.setScalar(pulse)
      prevPin.position.y = 3.1 + Math.sin(elapsedSec * 3.8) * 0.35
      prevPin.rotation.y = elapsedSec * 1.8
    }

    if (waypointGroup.visible) {
      const pulse = 1 + Math.sin(elapsedSec * 5.0) * 0.12
      wpRing.scale.setScalar(pulse)
      wpDiamond.position.y = 1.05 + Math.sin(elapsedSec * 4.4) * 0.18
      wpDiamond.rotation.y = elapsedSec * 2.4
    }

    if (!builtRig || !activeSpec || !activeProfile) return

    // 1. Directional & Action Input (WASD / Arrows, Shift Sprint, Space Hop, F Emote)
    let moveInX = 0
    let moveInZ = 0
    let shiftHeld = false
    let spaceDown = false
    let fDown = false

    if (acceptKeyboardInput) {
      if (pressedKeys.has('w') || pressedKeys.has('arrowup')) moveInZ += 1
      if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) moveInZ -= 1
      if (pressedKeys.has('d') || pressedKeys.has('arrowright')) moveInX += 1
      if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) moveInX -= 1
      shiftHeld = pressedKeys.has('shift')
      spaceDown = pressedKeys.has(' ')
      fDown = pressedKeys.has('f') || pressedKeys.has('keyf')
    }

    if (spaceDown && !spaceWasDown && jumpOffsetY <= 0.01 && dropEntranceRemSec <= 0) {
      jumpVelY = 6.2
      emoteRemSec = 0
    }
    spaceWasDown = spaceDown

    let desiredDirX = 0
    let desiredDirZ = 0
    let targetSpeedMps = 0
    let wantsRun = false
    const hasManualMoveInput = moveInX !== 0 || moveInZ !== 0

    if (hasManualMoveInput) {
      // Manual keyboard input cancels click-to-walk destination
      if (waypoints.length > 0) clearWalkDestination()

      camera.getWorldDirection(_camFwdXZ)
      _camFwdXZ.y = 0
      if (_camFwdXZ.lengthSq() > 1e-6) _camFwdXZ.normalize()
      else _camFwdXZ.set(0, 0, -1)
      _camRightXZ.crossVectors(_camFwdXZ, _worldUp).normalize()

      desiredDirX = _camFwdXZ.x * moveInZ + _camRightXZ.x * moveInX
      desiredDirZ = _camFwdXZ.z * moveInZ + _camRightXZ.z * moveInX
      const dirLen = Math.hypot(desiredDirX, desiredDirZ)
      if (dirLen > 1e-5) {
        desiredDirX /= dirLen
        desiredDirZ /= dirLen
      }
      wantsRun = shiftHeld
      targetSpeedMps = wantsRun ? PLAYER_RUN_SPEED_MPS : PLAYER_WALK_SPEED_MPS
    } else if (waypointIdx < waypoints.length) {
      const wp = waypoints[waypointIdx]
      const dx = wp[0] - posX
      const dz = wp[1] - posZ
      const dist = Math.hypot(dx, dz)
      const reachRadius = waypointIdx < waypoints.length - 1 ? 1.8 : 0.62
      if (dist <= reachRadius) {
        waypointIdx++
        waypointBlockedFrames = 0
        if (waypointIdx >= waypoints.length) {
          clearWalkDestination()
        }
      } else {
        desiredDirX = dx / dist
        desiredDirZ = dz / dist
        wantsRun = walkToRunMode || shiftHeld
        const baseSpd = wantsRun ? PLAYER_RUN_SPEED_MPS : PLAYER_WALK_SPEED_MPS
        // Smooth arrival deceleration into final waypoint
        const slowFactor =
          waypointIdx === waypoints.length - 1 ? Math.min(1, Math.max(0.32, dist / 2.6)) : 1
        targetSpeedMps = baseSpd * slowFactor
      }
    }

    // Smooth Nintendo-grade acceleration (`stiffness 14`) & crisp coast-stop deceleration (`stiffness 16`)
    if (targetSpeedMps > 0.01) {
      moveDirX = desiredDirX
      moveDirZ = desiredDirZ
      currentSpeedMps = expDamp(currentSpeedMps, targetSpeedMps, 14.0, dt)
    } else {
      currentSpeedMps = expDamp(currentSpeedMps, 0, 16.5, dt)
      if (currentSpeedMps < 0.14) currentSpeedMps = 0
    }

    let movedThisFrame = false
    let resolvedHintY = posY
    if (currentSpeedMps > 0.04 && dropEntranceRemSec <= 0.28) {
      const stepDist = currentSpeedMps * dt
      if (collisionWorld) {
        const prevX = posX
        const prevZ = posZ
        const targetX = posX + moveDirX * stepDist
        const targetZ = posZ + moveDirZ * stepDist
        _moveOut.x = posX
        _moveOut.y = posY
        _moveOut.z = posZ
        _moveOut.blocked = false
        _moveOut.hitObstacleId = null
        _moveOut.hitTag = null

        const resolvedOk = collisionWorld.resolveCapsuleMove(
          posX,
          posY,
          posZ,
          targetX,
          targetZ,
          PLAYER_CAPSULE_RADIUS_M,
          _moveOut,
        )
        const actualMoveDist = Math.hypot(_moveOut.x - prevX, _moveOut.z - prevZ)
        movedThisFrame = resolvedOk && actualMoveDist > 1e-5

        if (_moveOut.hitObstacleId) {
          const isNewHit = _moveOut.hitObstacleId !== lastBumpObstacleId
          if ((isNewHit && bumpCooldownSec <= 0.12) || bumpCooldownSec <= 0) {
            lastBumpObstacleId = _moveOut.hitObstacleId
            bumpCooldownSec = 0.5
            handle.onObstacleBump?.(
              _moveOut.hitObstacleId,
              _moveOut.hitTag,
              _moveOut.x,
              Number.isFinite(_moveOut.y) ? _moveOut.y : posY,
              _moveOut.z,
            )
          }
        }

        if (movedThisFrame) {
          posX = _moveOut.x
          posZ = _moveOut.z
          if (Number.isFinite(_moveOut.y)) resolvedHintY = _moveOut.y
          waypointBlockedFrames = 0
          if (targetSpeedMps > 0.01) {
            const slideX = (_moveOut.x - prevX) / actualMoveDist
            const slideZ = (_moveOut.z - prevZ) / actualMoveDist
            const blendSlide = _moveOut.hitObstacleId !== null || _moveOut.blocked
            const faceX = blendSlide ? moveDirX * 0.35 + slideX * 0.65 : moveDirX
            const faceZ = blendSlide ? moveDirZ * 0.35 + slideZ * 0.65 : moveDirZ
            if (Math.hypot(faceX, faceZ) > 1e-4) {
              targetYaw = Math.atan2(faceX, faceZ)
            }
          }
        } else {
          currentSpeedMps = 0
          if (waypointIdx < waypoints.length) {
            waypointBlockedFrames++
            if (waypointBlockedFrames >= 3) {
              clearWalkDestination()
            }
          }
        }
      } else {
        movedThisFrame = stepWalkableMove(
          world,
          posX,
          posZ,
          moveDirX * stepDist,
          moveDirZ * stepDist,
          _stepOutXZ,
          undefined,
          posY,
        )
        if (movedThisFrame) {
          posX = _stepOutXZ[0]
          posZ = _stepOutXZ[1]
          waypointBlockedFrames = 0
          if (targetSpeedMps > 0.01) {
            targetYaw = Math.atan2(moveDirX, moveDirZ)
          }
        } else {
          currentSpeedMps = 0
          if (waypointIdx < waypoints.length) {
            // Reached shoreline/guardrail boundary during click-to-walk — stop cleanly
            clearWalkDestination()
          }
        }
      }
    }

    isCurrentlyMoving = movedThisFrame && targetSpeedMps > 0.01
    isCurrentlyRunning = isCurrentlyMoving && wantsRun
    posY = sampleGroundY(posX, posZ, resolvedHintY)

    // 2. Expressive `KeyF` Emote Trigger & Instant Locomotion Blend-Out
    if (fDown && !fWasDown && dropEntranceRemSec <= 0 && jumpOffsetY <= 0.02) {
      if (shiftHeld) {
        triggerEmote('waving')
      } else {
        triggerEmote()
      }
    }
    fWasDown = fDown

    if (emoteRemSec > 0) {
      // Stationary emotes cancel immediately the instant the player starts walking/running;
      // strolling waves cancel immediately if the player sprints!
      if (
        (!emoteStartedWhileMoving && isCurrentlyMoving && emoteAgeSec > 0.06) ||
        isCurrentlyRunning
      ) {
        emoteRemSec = 0
      } else {
        emoteRemSec = Math.max(0, emoteRemSec - dt)
        emoteAgeSec += dt
      }
    }

    // 3. Drop-in entrance & Spacebar jump vertical arcs (+ landing event trigger)
    let extraLiftY = 0
    if (dropEntranceRemSec > 0) {
      dropEntranceRemSec = Math.max(0, dropEntranceRemSec - dt)
      const u = dropEntranceRemSec / dropEntranceDurSec // 1 -> 0
      extraLiftY = u * u * 2.8
      if (dropEntranceRemSec === 0) {
        handle.onFootstepOrLand?.({ kind: 'jump_land', x: posX, y: posY, z: posZ })
      }
    } else if (jumpOffsetY > 0 || jumpVelY > 0) {
      jumpOffsetY += jumpVelY * dt
      jumpVelY -= 21.5 * dt
      if (jumpOffsetY <= 0) {
        jumpOffsetY = 0
        jumpVelY = 0
        handle.onFootstepOrLand?.({ kind: 'jump_land', x: posX, y: posY, z: posZ })
      }
      extraLiftY = jumpOffsetY
    }

    builtRig.root.position.set(posX, posY + PLAYER_SHOE_SOLE_OFFSET_M + extraLiftY, posZ)

    // 4. Centripetal Turn Banking & Look-Ahead Head-Lead
    const prevHeadingYaw = headingYaw
    const yawStiffness = movedThisFrame ? (isCurrentlyRunning ? 11.8 : 10.2) : 7.5
    headingYaw = expDampAngle(headingYaw, targetYaw, yawStiffness, dt)
    builtRig.root.rotation.y = headingYaw

    const yawStepDelta = shortestAngleDiff(prevHeadingYaw, headingYaw)
    const instTurnRate = yawStepDelta / dt
    smoothedTurnRate = expDamp(smoothedTurnRate, instTurnRate, 12.0, dt)

    const remYawErr = shortestAngleDiff(headingYaw, targetYaw)
    const desiredGazeYaw = movedThisFrame
      ? THREE.MathUtils.clamp(remYawErr * 0.45 + smoothedTurnRate * 0.055, -0.44, 0.44)
      : emoteRemSec > 0
        ? 0
        : Math.sin(elapsedSec * 0.76 + activeProfile.seed * 0.23) * 0.14
    gazeYaw = expDamp(gazeYaw, desiredGazeYaw, movedThisFrame ? 9.5 : 4.2, dt)

    // 5. Live Terrain Slope (`groundSlopeRad`) & Bilateral Foot Grounding (`footGroundOffsetYL/R`)
    const sinYaw = Math.sin(headingYaw)
    const cosYaw = Math.cos(headingYaw)
    const probeFwdM = 0.44
    const hAhead = sampleGroundY(posX + sinYaw * probeFwdM, posZ + cosYaw * probeFwdM, posY)
    const hBehind = sampleGroundY(posX - sinYaw * probeFwdM, posZ - cosYaw * probeFwdM, posY)
    let dhFwd = 0
    const aheadValid = Math.abs(hAhead - posY) <= 0.85
    const behindValid = Math.abs(hBehind - posY) <= 0.85
    if (aheadValid && behindValid) {
      dhFwd = hAhead - hBehind
    } else if (aheadValid) {
      dhFwd = (hAhead - posY) * 2.0
    } else if (behindValid) {
      dhFwd = (posY - hBehind) * 2.0
    }
    const groundAirFade = Math.max(0, 1.0 - extraLiftY * 2.5)
    const rawSlopeRad = Math.atan2(dhFwd, probeFwdM * 2.0) * groundAirFade

    // In `StudioCharacterRig`, `hipL` sits at local `-X` (`(-cosYaw, +sinYaw)` world)
    // and `hipR` sits at local `+X` (`(+cosYaw, -sinYaw)` world)
    const footLatM = builtRig.hipHalfX * builtRig.dioramaScale
    const hFootL = sampleGroundY(posX - cosYaw * footLatM, posZ + sinYaw * footLatM, posY)
    const hFootR = sampleGroundY(posX + cosYaw * footLatM, posZ - sinYaw * footLatM, posY)
    const footOffYL =
      Math.abs(hFootL - posY) <= 0.52
        ? ((hFootL - posY) / builtRig.dioramaScale) * groundAirFade
        : 0
    const footOffYR =
      Math.abs(hFootR - posY) <= 0.52
        ? ((hFootR - posY) / builtRig.dioramaScale) * groundAirFade
        : 0

    // 6. Multi-Regime Gait Blending (`Walk <-> Sprint`), Stride Footsteps & Zero-GC `solveCharacterMotionZeroGC`
    const speedRatio = Math.min(1.0, currentSpeedMps / PLAYER_WALK_SPEED_MPS)
    const airbornePoseBoost = extraLiftY > 0.04 ? 0.52 : 0.0
    const targetGait = movedThisFrame ? Math.max(0.28, speedRatio) : airbornePoseBoost
    const targetRun =
      movedThisFrame && isCurrentlyRunning
        ? THREE.MathUtils.clamp(
            (currentSpeedMps - PLAYER_WALK_SPEED_MPS * 0.82) /
              (PLAYER_RUN_SPEED_MPS - PLAYER_WALK_SPEED_MPS * 0.82),
            0,
            1,
          )
        : extraLiftY > 0.08
          ? 0.42
          : 0.0

    gaitBlend = expDamp(gaitBlend, targetGait, 9.5, dt)
    runBlend = expDamp(runBlend, targetRun, 7.8, dt)

    const cadence =
      (6.6 * Math.max(0.32, speedRatio) + runBlend * 4.8) * activeProfile.cadenceScale
    const prevHalfStep = Math.floor(stridePhase / Math.PI)
    stridePhase = (stridePhase + dt * cadence * Math.max(0.08, gaitBlend)) % TWO_PI
    const nextHalfStep = Math.floor(stridePhase / Math.PI)
    if (movedThisFrame && extraLiftY <= 0.05 && dropEntranceRemSec <= 0 && nextHalfStep !== prevHalfStep) {
      handle.onFootstepOrLand?.({
        kind: isCurrentlyRunning ? 'run_step' : 'step',
        x: posX,
        y: posY,
        z: posZ,
      })
    }

    const windDirX = sharedUniforms?.uWindDir.value.x ?? 0.82
    const windDirZ = sharedUniforms?.uWindDir.value.y ?? 0.57
    const gust = sampleTravelingWindGust(posX, posZ, elapsedSec, windDirX, windDirZ, windStrength)

    // When strolling during a `KeyF` wave, soften `motionParams.gaitBlend` slightly so upper-body wave shines
    const effectiveGaitForRig =
      emoteRemSec > 0 && emoteStartedWhileMoving ? Math.min(gaitBlend, 0.36) : gaitBlend

    motionParams.stridePhaseRad = stridePhase
    motionParams.gaitBlend = effectiveGaitForRig
    motionParams.elapsedSec = elapsedSec
    motionParams.dt = dt
    motionParams.gust = gust
    motionParams.pauseGesturePhase = elapsedSec * 2.5 + activeProfile.seed * 0.13
    motionParams.gazeYawRad = gazeYaw
    motionParams.gazePitchRad = extraLiftY > 0.06 ? -0.08 : 0
    motionParams.speedMps = currentSpeedMps
    motionParams.runBlend = runBlend
    motionParams.turnRateRadPerSec = smoothedTurnRate
    motionParams.groundSlopeRad = rawSlopeRad
    motionParams.footGroundOffsetYL = footOffYL
    motionParams.footGroundOffsetYR = footOffYR
    motionParams.activityPose = emoteRemSec > 0 ? activeEmotePose : 'locomotion'
    motionParams.activityPhase =
      emoteRemSec > 0
        ? emoteAgeSec * 2.4 + emoteToggleCounter * 0.7
        : elapsedSec * 2.2
    motionParams.talkIntensity =
      emoteRemSec > 0 &&
      (activeEmotePose === 'waving' ||
        activeEmotePose === 'conversing' ||
        activeEmotePose === 'playing_dan_tinh')
        ? 0.65
        : 0

    if (playerVrmAdapter && playerVrmAdapter.mode !== 'procedural_fallback') {
      builtRig.bodyGroup.visible = false
      playerVrmAdapter.update(motionParams)
    } else {
      solveCharacterMotionZeroGC(builtRig, motionParams)
    }

    if (auraGroup) {
      auraGroup.rotation.z = elapsedSec * (0.85 + runBlend * 0.9)
      const s = 1 + Math.sin(elapsedSec * (3.2 + runBlend * 2.2)) * 0.045
      auraGroup.scale.setScalar(s)
    }

    // Distance-adaptive overhead badge scale so player remains easy to spot even from overview height
    if (badgeSprite) {
      const camDist = camera.position.distanceTo(builtRig.root.position)
      const scaleMul = THREE.MathUtils.clamp(camDist / 42, 0.85, 2.8)
      badgeSprite.scale.set(2.9 * scaleMul, 0.64 * scaleMul, 1)
      badgeSprite.position.y =
        builtRig.scaledHeightM + 0.62 + ((scaleMul - 1) * 0.35) / builtRig.dioramaScale
    }
  }

  function sampleTelemetry(): PlayerTelemetrySnapshot | null {
    if (!activeSpec || !builtRig) return null
    const tile = worldXZToTile(world, posX, posZ)
    return {
      x: Math.round(posX * 10) / 10,
      y: Math.round(posY * 10) / 10,
      z: Math.round(posZ * 10) / 10,
      tileX: tile.x,
      tileY: tile.y,
      locationLabel: resolveLocationLabel(posX, posZ),
      isMoving: isCurrentlyMoving,
      isRunning: isCurrentlyRunning,
      hasDestination: waypointIdx < waypoints.length,
      activeEmote: emoteRemSec > 0 ? activeEmotePose : null,
      archetypeLabel: activeProfile?.preset.label,
    }
  }

  function dispose(): void {
    teardownActiveRig()
    for (let i = 0; i < sharedGeos.length; i++) {
      sharedGeos[i].dispose()
    }
    for (let i = 0; i < sharedMats.length; i++) {
      sharedMats[i].dispose()
    }
    sharedGeos.length = 0
    sharedMats.length = 0
    group.clear()
    if (group.parent) group.parent.remove(group)
  }

  return handle
}
