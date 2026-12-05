/**
 * Zero-Three.js Studio Ghibli Character Profile & Cultural Archetype Resolver.
 *
 * Shared by 2D UI routes (`CharactersPage.tsx`, `GhibliCharacterPortrait.tsx`,
 * `DropCharacterOverlay.tsx`) so rendering hand-crafted Tày–Dao SVG portraits never
 * drags Three.js (`630+ kB`) or 3D mesh builders into non-3D route bundles.
 */
import { KAZUO_OGA_PALETTE } from '../world3d_nahang/contracts'
import type {
  CharacterActivityPose,
  GhibliAgeCharacter,
  GhibliBodyBuild,
  GhibliBrowArch,
  GhibliCharacterSpec,
  GhibliEarringStyle,
  GhibliEyeShape,
  GhibliFacialExpression,
  GhibliFacialHairStyle,
  GhibliGlassesStyle,
  GhibliNoseProfile,
  GhibliStature,
} from '../world3d_nahang/character_studio/CharacterStudioContracts'

export interface PlayerStylePreset {
  index: number
  id: string
  label: string
  icon: string
  accentHex: string
  secondaryHex: string
  trouserHex: string
  roleHint: string
  attireTag: string
  headgearTag: string
  propTag: string
  emotePose: CharacterActivityPose
  emoteLabel: string
  cadenceScale: number
  studioSpec: GhibliCharacterSpec
}

export interface PlayerCharacterSpec {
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

function seededUnit(seed: number, salt: number): number {
  const s = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function clampNum(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function hashPlayerSeed(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 9973) + 11
}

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

export const DEFAULT_PLAYER_PRESETS: readonly PlayerStylePreset[] = [
  ARCHETYPE_BY_STYLE_INDEX[6],
  ARCHETYPE_BY_STYLE_INDEX[12],
  ARCHETYPE_BY_STYLE_INDEX[8],
  ARCHETYPE_BY_STYLE_INDEX[10],
  ARCHETYPE_BY_STYLE_INDEX[0],
  ARCHETYPE_BY_STYLE_INDEX[5],
  ARCHETYPE_BY_STYLE_INDEX[3],
  ARCHETYPE_BY_STYLE_INDEX[13],
  ARCHETYPE_BY_STYLE_INDEX[1],
  ARCHETYPE_BY_STYLE_INDEX[4],
  ARCHETYPE_BY_STYLE_INDEX[2],
  ARCHETYPE_BY_STYLE_INDEX[7],
]

export const PLAYER_STYLE_PRESETS: readonly PlayerStylePreset[] = DEFAULT_PLAYER_PRESETS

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
  if (hay.includes('flute') || hay.includes('sáo') || hay.includes('piping') || hay.includes('buffalo')) {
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
      heightM = clampNum(base.heightM + (seededUnit(seed, 5.3) - 0.5) * 0.06, 1.54, 1.78)
    }
  } else if (
    hay.includes('elder') ||
    hay.includes('grandma') ||
    hay.includes('grandpa') ||
    hay.startsWith('ông ') ||
    hay.startsWith('bà ')
  ) {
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

  if (
    hay.includes('cheerful') ||
    hay.includes('energetic') ||
    hay.includes('optimistic') ||
    hay.includes('happy') ||
    hay.includes('vui')
  ) {
    expression = 'cheerful'
    browArch = 'soft_arch'
  } else if (
    hay.includes('focused') ||
    hay.includes('analytical') ||
    hay.includes('serious') ||
    hay.includes('diligent')
  ) {
    expression = 'focused'
    browArch = 'determined'
  } else if (
    hay.includes('serene') ||
    hay.includes('calm') ||
    hay.includes('gentle') ||
    hay.includes('quiet') ||
    hay.includes('poetic')
  ) {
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

  const toneIdx =
    Math.floor(seededUnit(seed, 19.7) * WARM_SKIN_PALETTE.length) % WARM_SKIN_PALETTE.length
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
