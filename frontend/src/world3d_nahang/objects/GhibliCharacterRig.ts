/**
 * Na Hang Hydroelectric Dam & Tày–Dao Valley — `img2threejs` 4-Pass Organic Character Sculptor
 * & Multi-Joint Biomechanical Gait / Craft-Artisan Rigging Library (`GhibliCharacterRig.ts`).
 *
 * Reconstructed directly from `docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_01.jpg..ref_04.jpg`:
 *  - `ref_01.jpg`: Tày women's 5-panel side-slit indigo `Áo chàm`, wide black sash, folded `Khăn chàm`,
 *    wide indigo trousers, and upturned embroidered floral cloth slippers (`hài thêu`).
 *  - `ref_02.jpg`: Red Dao woman with wide folded scarlet `Khăn đỏ` turban, crimson side tassels,
 *    7 square embossed silver chest clasps (`nẹp bạc`), geometric cross-stitch lapels & striped cuffs.
 *  - `ref_03.jpg`: Close-up of `Khăn đỏ` black-and-white striped inner arch band & 18 crimson wool
 *    pom-poms (`chùm bông đỏ`) lining the geometric embroidered collar.
 *  - `ref_04.jpg`: Ceremonial Dao/Tày `Thầy Tào / Lễ Cấp Sắc` tapestry robe (golden dragons, phoenixes,
 *    sacred oval medallion) & upturned scalloped festival crown with spire finial & brocade streamers.
 *
 * Strict invariants:
 *  - 100% Matte Kazuo Oga Gouache (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`).
 *  - Rest-pose shoe soles sit at exact `y = 0.000m` inside `bodyGroup`; dynamic walking solver glues
 *    the planted stance foot flush at `y = 0.000m` with zero sinking and zero floating.
 *  - Zero per-frame heap allocations inside `animateGhibliCharacterWalkZeroGC` and `update(dt, elapsed)`.
 */
import * as THREE from 'three'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import {
  createGhibliGouacheMaterial,
  enforceGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'

// ============================================================================
// Phase 3 ObjectSculptSpec (1:1 Mapped to sculpt_spec.json & Showcase Nodes)
// ============================================================================

const CHARACTER_REF_PHOTOS = [
  'docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_01.jpg',
  'docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_02.jpg',
  'docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_03.jpg',
  'docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_04.jpg',
]

export const GHIBLI_CHARACTERS_SHOWCASE_SPEC: ObjectSculptSpec = {
  objectId: 'ghibli_tay_dao_characters',
  realWorldName:
    'Nhân Vật & Nghệ Nhân Văn Hóa Tày – Dao Đỏ Na Hang (Studio Ghibli Articulated Highland Villagers & Craft Artisans)',
  boundsM: [7.6, 2.85, 5.8],
  topologyClasses: {
    sandstoneTerraceStage: 'lofted-embankment',
    latheTunicTorsoAndSleeves: 'lathe-cylindrical',
    splitAoChamSkirtPanels: 'curved-ribbon',
    articulatedMultiJointLimbs: 'articulated-truss',
    khanDoDaoFoldedTurban: 'curved-ribbon',
    daoRitualScallopedCrown: 'sloped-prism',
    silverTorqueAndTasselCurves: 'swept-channel',
    wovenBambooGuiAndNonLa: 'lathe-cylindrical',
  },
  detailInventory: {
    sandstoneTerraceStage:
      'Battered sandstone-cobble & mossy limestone highland terrace stage (7.6m x 5.8m, y = -2.2m .. 0.0m skirt) with warm flagstone curb stones, low ironwood weaver bench, and carved wooden ritual drum stand',
    tayBrocadeWeaverHero:
      'Seated Tày brocade artisan woman in side-slit indigo Áo chàm (getTayIndigoWeaveTexture), folded Khăn chàm headscarf, wide black waist sash, silver Kiềng cổ neck torque & Xà tích side chain, passing a wooden shuttle across her lap',
    redDaoFestivalWomanHero:
      'Red Dao festival woman in deep-indigo ceremonial tunic with getRedDaoBrocadeTexture cross-stitch lapels & striped cuffs, 18 crimson wool collar pom-poms (chùm bông đỏ), 7 embossed square silver chest clasps (nẹp bạc), and wide folded scarlet Khăn đỏ turban with black-white striped arch band & swinging red yarn tassels',
    daoRitualDrummerHero:
      'Ceremonial Dao/Tày Thầy Tào ritual master in getRitualRobeTapestryTexture golden-dragon & phoenix vestment with hanging brocade streamers, upturned scalloped festival crown with turned spire finial, bronze chuông Dao bell in left hand, and wooden drumstick in right hand',
    shanTeaHarvesterElderHero:
      'Tày highland tea elder in weathered indigo harvester tunic, lathe-turned Nón lá conical palm hat, and diagonal-weave bamboo Gùi back-basket (getWovenBambooGuiTexture) brimming with silvery-white Chè Shan Tuyết tea buds on twin curved shoulder straps',
    evnEngineerAndFluteChildPair:
      'Tall athletic EVN dam inspector in safety hard hat & reflective vest holding piezometer gauge clipboard beside a cheerful highland child playing a horizontal bamboo sáo trúc flute with gentle melodic sway',
    articulatedTwoJointLegGait:
      'Multi-joint hip -> LatheGeometry tapered trouser thigh -> knee -> flared trouser calf -> ankle -> upturned embroidered Tày cloth slipper / rounded Ghibli shoe seated 100% flush at y = 0.000m',
    splitAoChamSkirtAndSash:
      'Articulated front/back curved-ribbon Áo chàm & Dao tunic skirt panels (tunicHemFront, tunicHemBack) plus knotted waist sash with spring-damped trailing sash ribbons (sashTailPivot)',
    expressiveBlinkingGhibliHead:
      'Vertex-sculpted normal-softened Studio Ghibli face with 3D nose bridge, rosy gouache cheeks, sclera + iris + ivory catchlight eyes, crescent blinking eyelids (eyelidL/eyelidR), silver hoop earrings, and spring-pivoted hair braids',
    proceduralTextileCanvasSuite:
      'Four cached SSR-safe procedural gouache CanvasTextures: getRedDaoBrocadeTexture, getTayIndigoWeaveTexture, getRitualRobeTapestryTexture, and getWovenBambooGuiTexture',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_03 show front and 3/4 views of the Tày 5-panel side-slit Áo chàm, wide sash, embroidered slippers, and Red Dao folded scarlet Khăn đỏ turban, pom-pom collar, silver nẹp bạc clasps, and striped cuffs, while ref_04 shows the full flat dorsal ceremonial Thầy Tào tapestry panel and scalloped crowns. Unseen rear garment backs, chignon hair buns beneath folded headscarves, knotted rear sash tails, Gùi basket shoulder-strap anchor loops, and curved rear skirt panels (tunicHemBack) are reconstructed using authentic Tày/Dao tailoring symmetry so all 4 turntable azimuths (0°/90°/180°/270°) read cleanly in full 3D.',
  referencePhotos: CHARACTER_REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 24, elevationDeg: 19, distanceScale: 1.62 },
}

// ============================================================================
// Superset 7D Character & Cultural Rig Schema (`GhibliCharacterSpec`)
// ============================================================================

export const DEFAULT_GHIBLI_DIORAMA_SCALE = 1.38

export type GhibliStature = 'short' | 'average' | 'tall'
export type GhibliBodyBuild = 'slender' | 'athletic' | 'stocky' | 'plump'

export interface GhibliFaceSpec {
  skinTone: string
  irisColor: string
  blushColor: string
  expression: 'warm_smile' | 'focused' | 'cheerful' | 'serene'
  glasses?: 'round_wire' | 'safety_clear' | 'none'
  facialHair?: 'wispy_beard' | 'mustache' | 'none'
}

export type GhibliHairStyle =
  | 'tay_chignon_bun'
  | 'short_parted'
  | 'cropped_neat'
  | 'wavy_bob'
  | 'braided_pigtails'
  | 'windswept_fringe'

export type GhibliHeadgear =
  | 'evn_hard_hat'
  | 'khan_cham_tay'
  | 'non_la_conical'
  | 'skipper_visored_cap'
  | 'canvas_sun_hat'
  | 'khan_do_dao_turban'
  | 'dao_ritual_crown'
  | 'none'

export type GhibliAttireStyle =
  | 'evn_inspector_vest'
  | 'tay_cham_indigo_tunic'
  | 'dao_do_ceremonial_tunic'
  | 'dao_shaman_ritual_robe'
  | 'shan_tea_harvester_tunic'
  | 'hv_grid_coveralls'
  | 'barista_linen_apron'
  | 'river_fisher_shirt'
  | 'skipper_life_vest'
  | 'plein_air_smock'
  | 'school_scarf_uniform'

export interface GhibliAttireSpec {
  style: GhibliAttireStyle
  primaryColor: string
  secondaryColor: string
  accentColor: string
  trouserColor: string
  shoeColor: string
}

export type GhibliHeldProp =
  | 'dam_clipboard_gauge'
  | 'woven_brocade_basket'
  | 'hv_insulated_meter'
  | 'phin_coffee_tray'
  | 'bamboo_fish_trap'
  | 'coiled_mooring_rope'
  | 'plein_air_sketchbook'
  | 'school_satchel_pinwheel'
  | 'bamboo_wine_ladle'
  | 'dao_drum_beater_bell'
  | 'shan_tea_gui_basket'
  | 'bamboo_flute_sao'
  | 'none'

export interface GhibliCharacterSpec {
  stature: GhibliStature
  heightM: number
  bodyBuild: GhibliBodyBuild
  widthScale: number
  face: GhibliFaceSpec
  hairStyle: GhibliHairStyle
  hairColor: string
  headgear: GhibliHeadgear
  headgearColor: string
  attire: GhibliAttireSpec
  heldProp: GhibliHeldProp
}

export interface GhibliCharacterBuildOptions {
  id?: string
  seed?: number
  dioramaScale?: number
  seatedPose?: boolean
  wearSilverEarrings?: boolean
  sharedUniforms?: GhibliShaderUniforms
}

export interface GhibliCharacterMotionState {
  hemFrontPitch: number
  hemBackPitch: number
  sashPitch: number
  sashRoll: number
  tasselPitch: number
  tasselRoll: number
  hairPitch: number
  pelvisSwayX: number
  spineTwistY: number
  blinkAmount: number
  idleBlend: number
}

export interface BuiltGhibliCharacterRig {
  root: THREE.Group
  bodyGroup: THREE.Group
  pelvisGroup: THREE.Group
  spineGroup: THREE.Group
  headPivot: THREE.Group
  hipL: THREE.Group
  kneeL: THREE.Group
  ankleL: THREE.Group
  hipR: THREE.Group
  kneeR: THREE.Group
  ankleR: THREE.Group
  shoulderL: THREE.Group
  elbowL: THREE.Group
  handL: THREE.Group
  propPivotL: THREE.Group
  shoulderR: THREE.Group
  elbowR: THREE.Group
  handR: THREE.Group
  propPivotR: THREE.Group
  /** Compatibility aliases for single-pivot callers (`AgentAvatar3D.ts`) */
  legL: THREE.Group
  legR: THREE.Group
  armL: THREE.Group
  armR: THREE.Group
  propPivot: THREE.Group
  pinwheelRotor: THREE.Object3D | null
  eyelidL: THREE.Object3D
  eyelidR: THREE.Object3D
  tunicHemFront: THREE.Group | null
  tunicHemBack: THREE.Group | null
  sashTailPivot: THREE.Group | null
  hairTailL: THREE.Group | null
  hairTailR: THREE.Group | null
  tasselL: THREE.Group | null
  tasselR: THREE.Group | null
  heightM: number
  scaledHeightM: number
  dioramaScale: number
  hipRestY: number
  hipHalfX: number
  upperLegLen: number
  lowerLegLen: number
  ankleHeight: number
  shoeToeZ: number
  shoeHeelZ: number
  restShoulderLPitch: number
  restShoulderLRoll: number
  restElbowLPitch: number
  restShoulderRPitch: number
  restShoulderRRoll: number
  restElbowRPitch: number
  restArmRPitchRad: number
  restArmRRollRad: number
  seed: number
  heldProp: GhibliHeldProp
  attireStyle: GhibliAttireStyle
  headgear: GhibliHeadgear
  seatedPose: boolean
  state: GhibliCharacterMotionState
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  dispose: () => void
}

export interface GhibliWalkAnimParams {
  stridePhaseRad: number
  gaitBlend: number
  elapsedSec: number
  dt: number
  gust?: number
  pauseGesturePhase?: number
  gazeYawRad?: number
  gazePitchRad?: number
}

export type CraftArtisanRole =
  | 'tay_hat_then_singer'
  | 'tay_ruou_distiller'
  | 'tay_brocade_weaver'
  | 'dao_ritual_drummer'
  | 'shan_tea_roaster'
  | 'buffalo_flute_child'
  | 'tay_dao_blacksmith'

export type NaHangCraftArtisanRole = CraftArtisanRole

export interface NaHangCraftArtisanOptions {
  role: CraftArtisanRole
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface NaHangCraftArtisanResult {
  group: THREE.Group
  rig: BuiltGhibliCharacterRig
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  update: (dt: number, elapsed: number) => void
  dispose: () => void
}

export interface ArticulatedScooterRiderOptions {
  shirtColor: string
  trouserColor?: string
  headgear: 'non_la_conical' | 'khan_cham_tay' | 'khan_do_dao_turban' | 'evn_hard_hat'
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface ArticulatedScooterRiderResult {
  group: THREE.Group
  headPivot: THREE.Group
  spineGroup: THREE.Group
  scarfPivot: THREE.Group
  update: (dt: number, elapsed: number, bankRad: number, speedMps: number, gust: number) => void
  dispose: () => void
}

export interface GhibliCharactersShowcaseResult extends HeroObjectBuildResult {
  update: (dt: number, elapsed: number) => void
  dispose: () => void
}

// ============================================================================
// Zero-GC Scalar Math Helpers & Per-Rig Resource Tracker
// ============================================================================

const TWO_PI = Math.PI * 2

function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  const alpha = 1.0 - Math.exp(-stiffness * Math.max(0, dt))
  return current + (target - current) * alpha
}

function seededUnit(seed: number, salt: number): number {
  const s = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453
  return s - Math.floor(s)
}

/**
 * Natural periodic eyelid blink (`0.14s` smooth close-open every `3.1–5.4s` offset by seed,
 * with an occasional quick double-blink every 3rd cycle). Zero heap allocations.
 */
function sampleBlinkClosureZeroGC(elapsedSec: number, seed: number): number {
  const period = 3.1 + seededUnit(seed, 11.3) * 2.3
  const phaseTime = elapsedSec + seededUnit(seed, 29.7) * period
  const cycleIndex = Math.floor(phaseTime / period)
  const localT = phaseTime - cycleIndex * period
  const dur = 0.14

  let closure = 0.0
  if (localT >= 0.0 && localT < dur) {
    closure = Math.sin((localT / dur) * Math.PI)
  } else if (cycleIndex % 3 === 1 && localT >= 0.22 && localT < 0.22 + dur) {
    closure = Math.sin(((localT - 0.22) / dur) * Math.PI)
  }
  return closure
}

interface CharacterResourceTracker {
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  sharedUniforms?: GhibliShaderUniforms
}

function trackGeo<T extends THREE.BufferGeometry>(
  tracker: CharacterResourceTracker,
  geo: T,
): T {
  tracker.geometries.push(geo)
  return geo
}

function makeRigMat(
  tracker: CharacterResourceTracker,
  color: THREE.ColorRepresentation,
  roughness = 0.84,
  opts?: {
    map?: THREE.Texture | null
    emissive?: THREE.ColorRepresentation
    emissiveIntensity?: number
    side?: THREE.Side
    nocturnal?: boolean
  },
): THREE.MeshStandardMaterial {
  const mat = createGhibliGouacheMaterial({
    color,
    sharedUniforms: tracker.sharedUniforms,
    roughness: Math.max(0.74, roughness),
    metalness: 0.03,
    map: opts?.map ?? null,
    emissive: opts?.emissive,
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
    side: opts?.side ?? THREE.FrontSide,
    brushScale: 1.25,
    brushStrength: opts?.map ? 0.045 : 0.075,
  })
  tracker.materials.push(mat)
  if (opts?.nocturnal) {
    tracker.nocturnalMaterials.push(mat)
  }
  return mat
}

// ============================================================================
// 1. Procedural Hand-Painted Gouache `CanvasTexture`s (Cached & SSR-Safe)
// ============================================================================

let _redDaoBrocadeTex: THREE.Texture | null = null
let _tayIndigoWeaveTex: THREE.Texture | null = null
let _ritualRobeTapestryTex: THREE.Texture | null = null
let _wovenBambooGuiTex: THREE.Texture | null = null

function createSsrFallbackTexture(hexA: string, hexB: string): THREE.DataTexture {
  const cA = new THREE.Color(hexA)
  const cB = new THREE.Color(hexB)
  const data = new Uint8Array(16 * 4)
  for (let i = 0; i < 16; i++) {
    const c = (Math.floor(i / 4) + (i % 4)) % 2 === 0 ? cA : cB
    data[i * 4] = Math.round(c.r * 255)
    data[i * 4 + 1] = Math.round(c.g * 255)
    data[i * 4 + 2] = Math.round(c.b * 255)
    data[i * 4 + 3] = 255
  }
  const tex = new THREE.DataTexture(data, 4, 4, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

/**
 * Red Dao (`Người Dao Đỏ`) crimson-madder, ivory, and golden-ochre geometric cross-stitch
 * lapel & striped cuff embroidery pattern (`ref_02.jpg`, `ref_03.jpg`).
 */
export function getRedDaoBrocadeTexture(): THREE.Texture {
  if (_redDaoBrocadeTex) return _redDaoBrocadeTex
  if (typeof document === 'undefined') {
    _redDaoBrocadeTex = createSsrFallbackTexture('#8c2224', '#d8a642')
    return _redDaoBrocadeTex
  }
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _redDaoBrocadeTex = createSsrFallbackTexture('#8c2224', '#d8a642')
    return _redDaoBrocadeTex
  }

  ctx.fillStyle = '#222638'
  ctx.fillRect(0, 0, 256, 256)

  // Upper 65%: crimson-madder cross-stitch geometric lapel motifs (`họa tiết chữ vạn / cây thông`)
  ctx.fillStyle = '#731d22'
  ctx.fillRect(14, 0, 228, 168)
  ctx.strokeStyle = '#efe6d2'
  ctx.lineWidth = 4
  ctx.strokeRect(20, 4, 216, 160)
  ctx.strokeStyle = '#d9a43d'
  ctx.lineWidth = 2.5
  ctx.strokeRect(28, 10, 200, 148)

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const cx = 56 + col * 48
      const cy = 32 + row * 36
      ctx.strokeStyle = (row + col) % 2 === 0 ? '#f3ebd8' : '#e2ae48'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(cx - 14, cy)
      ctx.lineTo(cx, cy - 12)
      ctx.lineTo(cx + 14, cy)
      ctx.lineTo(cx, cy + 12)
      ctx.closePath()
      ctx.stroke()
      // Hooked cross-stitch arms (`ref_03.jpg`)
      ctx.fillStyle = '#c8342d'
      ctx.fillRect(cx - 4, cy - 4, 8, 8)
      ctx.fillStyle = '#f3ebd8'
      ctx.fillRect(cx - 16, cy - 11, 5, 4)
      ctx.fillRect(cx + 11, cy - 11, 5, 4)
      ctx.fillRect(cx - 16, cy + 7, 5, 4)
      ctx.fillRect(cx + 11, cy + 7, 5, 4)
    }
  }

  // Lower 35%: striped sleeve cuff bands (`ref_02.jpg`: ochre lattice + crimson/white/indigo stripes)
  const stripes: [number, number, string][] = [
    [168, 18, '#d8a23b'],
    [186, 8, '#23283c'],
    [194, 10, '#c8322b'],
    [204, 6, '#f2ead7'],
    [210, 10, '#8d2326'],
    [220, 6, '#e2b24c'],
    [226, 8, '#f2ead7'],
    [234, 10, '#c8322b'],
    [244, 12, '#1f263a'],
  ]
  for (let i = 0; i < stripes.length; i++) {
    ctx.fillStyle = stripes[i][2]
    ctx.fillRect(0, stripes[i][0], 256, stripes[i][1])
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  _redDaoBrocadeTex = tex
  return tex
}

/**
 * Hand-dyed Tày deep indigo `vải chàm` linen weave with subtle warp/weft slubbing
 * and pale-blue selvedge stitch border (`ref_01.jpg`).
 */
export function getTayIndigoWeaveTexture(): THREE.Texture {
  if (_tayIndigoWeaveTex) return _tayIndigoWeaveTex
  if (typeof document === 'undefined') {
    _tayIndigoWeaveTex = createSsrFallbackTexture('#2b3e5e', '#364e73')
    return _tayIndigoWeaveTex
  }
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _tayIndigoWeaveTex = createSsrFallbackTexture('#2b3e5e', '#364e73')
    return _tayIndigoWeaveTex
  }

  const grad = ctx.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0.0, '#253754')
  grad.addColorStop(0.65, '#2f4568')
  grad.addColorStop(1.0, '#3a5379')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)

  // Hand-spun cotton warp & weft linen grain
  for (let y = 0; y < 256; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(210, 224, 245, 0.05)' : 'rgba(14, 22, 38, 0.08)'
    ctx.fillRect(0, y, 256, 2)
  }
  for (let x = 0; x < 256; x += 4) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(195, 214, 240, 0.055)' : 'rgba(16, 24, 42, 0.06)'
    ctx.fillRect(x, 0, 2, 256)
  }

  // Subtle pale-indigo double selvedge cuff/hem stitch lines (`ref_01.jpg`)
  ctx.fillStyle = '#6f89ab'
  ctx.fillRect(0, 236, 256, 3)
  ctx.fillRect(0, 244, 256, 4)
  ctx.fillStyle = '#8da6c4'
  for (let x = 4; x < 256; x += 10) {
    ctx.fillRect(x, 230, 5, 2)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  _tayIndigoWeaveTex = tex
  return tex
}

/**
 * Ceremonial Dao/Tày `Thầy Tào / Lễ Cấp Sắc` tapestry texture (`ref_04.jpg`):
 * deep charcoal-indigo robe bordered in slate-indigo, central sacred coral-gold oval medallion,
 * twin ascending golden-ochre dragons, flanking phoenixes, celestial figures, and wave trigrams.
 */
export function getRitualRobeTapestryTexture(): THREE.Texture {
  if (_ritualRobeTapestryTex) return _ritualRobeTapestryTex
  if (typeof document === 'undefined') {
    _ritualRobeTapestryTex = createSsrFallbackTexture('#1f2430', '#deb152')
    return _ritualRobeTapestryTex
  }
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _ritualRobeTapestryTex = createSsrFallbackTexture('#1f2430', '#deb152')
    return _ritualRobeTapestryTex
  }

  // Faded indigo outer border + deep charcoal-indigo sacred panel (`ref_04.jpg`)
  ctx.fillStyle = '#4f657d'
  ctx.fillRect(0, 0, 256, 256)
  ctx.fillStyle = '#1d212b'
  ctx.fillRect(16, 10, 224, 230)

  // Central coral-terracotta & gold sacred oval medallion
  ctx.save()
  ctx.translate(128, 86)
  ctx.scale(0.76, 1.08)
  ctx.beginPath()
  ctx.arc(0, 0, 34, 0, TWO_PI)
  ctx.fillStyle = '#c86a4b'
  ctx.fill()
  ctx.lineWidth = 5
  ctx.strokeStyle = '#ebd089'
  ctx.stroke()
  ctx.restore()

  // Central sacred script strokes inside medallion
  ctx.fillStyle = '#1f232e'
  ctx.fillRect(120, 62, 16, 48)
  ctx.strokeStyle = '#f4e6be'
  ctx.lineWidth = 2.5
  for (let sy = 68; sy <= 102; sy += 11) {
    ctx.beginPath()
    ctx.moveTo(122, sy)
    ctx.lineTo(134, sy)
    ctx.stroke()
  }

  // Symmetrical twin ascending golden dragons & flanking phoenix wings (`ref_04.jpg`)
  for (const dir of [-1, 1]) {
    ctx.strokeStyle = '#e5bc63'
    ctx.lineWidth = 7
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(128 + dir * 48, 142)
    ctx.bezierCurveTo(128 + dir * 72, 118, 128 + dir * 36, 84, 128 + dir * 56, 52)
    ctx.stroke()

    // Phoenix silhouette on upper outer flank
    ctx.strokeStyle = '#f0d58c'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(128 + dir * 74, 78)
    ctx.quadraticCurveTo(128 + dir * 98, 58, 128 + dir * 88, 40)
    ctx.moveTo(128 + dir * 74, 78)
    ctx.quadraticCurveTo(128 + dir * 96, 82, 128 + dir * 92, 98)
    ctx.stroke()
  }

  // Celestial court figures row (`ref_04.jpg` lower register)
  for (let i = 0; i < 8; i++) {
    const fx = 40 + i * 25
    ctx.fillStyle = i % 2 === 0 ? '#dfc072' : '#c97d5d'
    ctx.fillRect(fx - 5, 164, 10, 24)
    ctx.beginPath()
    ctx.arc(fx, 157, 5, 0, TWO_PI)
    ctx.fill()
  }

  // Sacred wave & mountain arcs along bottom hem
  ctx.strokeStyle = '#e2ba64'
  ctx.lineWidth = 3
  for (let wx = 32; wx <= 224; wx += 32) {
    ctx.beginPath()
    ctx.arc(wx, 232, 16, Math.PI, 0)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  _ritualRobeTapestryTex = tex
  return tex
}

/**
 * Diagonal twill split-bamboo basketry weave for highland `Gùi` back-baskets & `Nón lá` hats.
 */
export function getWovenBambooGuiTexture(): THREE.Texture {
  if (_wovenBambooGuiTex) return _wovenBambooGuiTex
  if (typeof document === 'undefined') {
    _wovenBambooGuiTex = createSsrFallbackTexture('#c2a368', '#96763f')
    return _wovenBambooGuiTex
  }
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _wovenBambooGuiTex = createSsrFallbackTexture('#c2a368', '#96763f')
    return _wovenBambooGuiTex
  }

  ctx.fillStyle = '#b9995e'
  ctx.fillRect(0, 0, 256, 256)

  const cell = 16
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const diag = ((x / cell + y / cell) | 0) % 3
      ctx.fillStyle = diag === 0 ? '#d2b67c' : diag === 1 ? '#ae8d52' : '#8f6f39'
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2)
      ctx.fillStyle = 'rgba(62, 42, 18, 0.22)'
      ctx.fillRect(x, y + cell - 2, cell, 2)
    }
  }

  // Dark rattan rim & middle reinforcement bands
  ctx.fillStyle = '#5e4024'
  ctx.fillRect(0, 0, 256, 14)
  ctx.fillRect(0, 122, 256, 10)
  ctx.fillRect(0, 244, 256, 12)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  _wovenBambooGuiTex = tex
  return tex
}

// ============================================================================
// 2. Pass 1–3 Organic `img2threejs` Sculpted Geometry Builders
// ============================================================================

/**
 * Contoured `LatheGeometry` limb segment extending downward from joint origin (`y = +topCap`)
 * to `y = -segLen`, eliminating rigid cylinder/box-soup silhouettes on trousers & sleeves.
 */
function createLatheLimbSegmentGeo(
  tracker: CharacterResourceTracker,
  segLen: number,
  topR: number,
  midR: number,
  botR: number,
  scaleZ = 0.94,
  radialSegs = 12,
): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0001, segLen * 0.08),
    new THREE.Vector2(topR * 0.82, segLen * 0.05),
    new THREE.Vector2(topR, 0.0),
    new THREE.Vector2(midR, -segLen * 0.48),
    new THREE.Vector2(botR * 1.03, -segLen * 0.88),
    new THREE.Vector2(botR, -segLen),
    new THREE.Vector2(0.0001, -segLen),
  ]
  const geo = new THREE.LatheGeometry(pts, radialSegs)
  geo.scale(1.0, 1.0, scaleZ)
  geo.computeVertexNormals()
  return trackGeo(tracker, geo)
}

/**
 * Sculpted Studio Ghibli shoe / upturned embroidered Tày cloth slipper (`hài thêu`, `ref_01.jpg`).
 * Every sole-contact vertex sits at exact `y = -ankleHeight` so rest-pose grounding is `y = 0.000m`.
 */
function createSculptedGhibliShoeGeo(
  tracker: CharacterResourceTracker,
  ankleHeight: number,
  shoeHalfW: number,
  heelZ: number,
  toeZ: number,
  upturnedSlipper: boolean,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 14, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const midZ = (heelZ + toeZ) * 0.5
  const halfLen = (toeZ - heelZ) * 0.5

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)

    const foreT = Math.max(0, Math.min(1, (uz + 1) * 0.5))
    const widthProfile = 0.82 + 0.24 * Math.sin(foreT * Math.PI * 0.85) - (upturnedSlipper ? 0.22 * foreT * foreT : 0.06 * foreT)
    const px = ux * shoeHalfW * widthProfile
    const pz = midZ + uz * halfLen

    let py: number
    if (uy <= 0.0) {
      // Flat bottom sole clamped strictly at `y = -ankleHeight`
      py = -ankleHeight
    } else {
      const archFactor = 1.0 - 0.34 * foreT
      py = -ankleHeight + uy * ankleHeight * 1.08 * archFactor
    }

    // Traditional Tày embroidered cloth slipper (`ref_01.jpg`) gentle upturned prow at very tip
    if (upturnedSlipper && foreT > 0.82 && uy > -0.15) {
      const tipCurl = (foreT - 0.82) / 0.18
      py += tipCurl * tipCurl * ankleHeight * 0.42
    }
    pos.setXYZ(i, px, Math.max(-ankleHeight, py), pz)
  }
  geo.computeVertexNormals()
  return trackGeo(tracker, geo)
}

/**
 * `LatheGeometry` contoured waist-to-chest torso sculpted by `bodyBuild`.
 */
function createContouredTorsoLatheGeo(
  tracker: CharacterResourceTracker,
  torsoH: number,
  halfTorsoW: number,
  bodyBuild: GhibliBodyBuild,
): THREE.BufferGeometry {
  const waistMul =
    bodyBuild === 'slender'
      ? 0.72
      : bodyBuild === 'athletic'
        ? 0.78
        : bodyBuild === 'stocky'
          ? 0.94
          : 1.06
  const chestMul =
    bodyBuild === 'athletic'
      ? 1.08
      : bodyBuild === 'stocky'
        ? 1.04
        : bodyBuild === 'plump'
          ? 1.02
          : 0.92
  const depthScale =
    bodyBuild === 'plump' ? 0.86 : bodyBuild === 'stocky' ? 0.78 : bodyBuild === 'athletic' ? 0.72 : 0.66

  const pts = [
    new THREE.Vector2(0.0001, -torsoH * 0.06),
    new THREE.Vector2(halfTorsoW * 0.82 * waistMul, -torsoH * 0.02),
    new THREE.Vector2(halfTorsoW * 0.78 * waistMul, torsoH * 0.18),
    new THREE.Vector2(halfTorsoW * 0.92 * chestMul, torsoH * 0.56),
    new THREE.Vector2(halfTorsoW * 0.96 * chestMul, torsoH * 0.82),
    new THREE.Vector2(halfTorsoW * 0.52, torsoH * 0.98),
    new THREE.Vector2(0.0001, torsoH * 1.01),
  ]
  const geo = new THREE.LatheGeometry(pts, 16)
  geo.scale(1.0, 1.0, depthScale)
  geo.computeVertexNormals()
  return trackGeo(tracker, geo)
}

/**
 * Curved split skirt panel (`tunicHemFront` / `tunicHemBack`) for 5-panel Tày `Áo chàm` (`ref_01.jpg`),
 * Red Dao ceremonial tunic (`ref_02.jpg`), and `Thầy Tào` ritual robe (`ref_04.jpg`).
 * Origin sits at the waist crease (`y = 0`) and drapes to `y = -panelLen` with soft pleats & rounded corners.
 */
function createCurvedSkirtPanelGeo(
  tracker: CharacterResourceTracker,
  topHalfW: number,
  botHalfW: number,
  panelLen: number,
  curveDepthZ: number,
  sideSign: 1 | -1,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 12, 8)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2.0 // -1 .. +1
    const v = 0.5 - pos.getY(i) // 0 (waist) .. 1 (hem)
    const halfW = topHalfW + (botHalfW - topHalfW) * Math.pow(v, 0.85)
    // Rounded lower corners matching `ref_01.jpg` split `Áo chàm` flap!
    const cornerRound = v > 0.82 ? Math.pow((v - 0.82) / 0.18, 2) * Math.pow(Math.abs(u), 3) * panelLen * 0.11 : 0
    const px = u * halfW
    const py = -v * panelLen + cornerRound
    const archZ = Math.cos(u * Math.PI * 0.46) * curveDepthZ * (1.0 + v * 0.22)
    const pleatZ = Math.sin(u * Math.PI * 3.0) * 0.006 * v
    pos.setXYZ(i, px, py, sideSign * (archZ + pleatZ))
  }
  if (sideSign < 0) {
    // Flip winding when facing -Z so FrontSide/DoubleSide normals point outward from back!
    const idx = geo.index
    if (idx) {
      const arr = idx.array as Uint16Array | Uint32Array
      for (let k = 0; k < arr.length; k += 3) {
        const tmp = arr[k + 1]
        arr[k + 1] = arr[k + 2]
        arr[k + 2] = tmp
      }
      idx.needsUpdate = true
    }
  }
  geo.computeVertexNormals()
  return trackGeo(tracker, geo)
}

/**
 * Vertex-sculpted Studio Ghibli head (`SphereGeometry` with soft Ghibli cheek fullness,
 * gentle chin taper, and normal-transfer softening for warm Kazuo Oga lighting).
 */
function createSculptedGhibliHeadGeo(
  tracker: CharacterResourceTracker,
  headR: number,
  plump: boolean,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(headR, 18, 14)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    const y = pos.getY(i)
    let z = pos.getZ(i)
    const ny = y / headR

    // Full Ghibli cheeks below eye line + gentle jaw taper at chin
    const cheekBulge = ny < 0.05 && ny > -0.68 ? 1.0 + (plump ? 0.11 : 0.065) * Math.cos(((ny + 0.3) / 0.38) * Math.PI * 0.5) : 1.0
    const chinTaper = ny < -0.55 ? 1.0 - 0.14 * ((-0.55 - ny) / 0.45) : 1.0
    x *= cheekBulge * chinTaper * (plump ? 1.05 : 1.0)
    z *= 0.96 * chinTaper
    if (z > 0 && ny < -0.25) {
      z += headR * 0.035 * (1.0 - Math.abs(ny + 0.55))
    }
    pos.setXYZ(i, x, y * 1.02, z)
  }
  geo.computeVertexNormals()
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const rx = pos.getX(i)
    const ry = pos.getY(i) - headR * 0.05
    const rz = pos.getZ(i)
    const rLen = Math.hypot(rx, ry, rz) || 1
    const nx = norm.getX(i) * 0.45 + (rx / rLen) * 0.55
    const ny = norm.getY(i) * 0.45 + (ry / rLen) * 0.55
    const nz = norm.getZ(i) * 0.45 + (rz / rLen) * 0.55
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return trackGeo(tracker, geo)
}

function createSoftHairPuffGeo(
  tracker: CharacterResourceTracker,
  radius: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 12, 9)
  geo.scale(sx, sy, sz)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i) + radius * 0.12
    const pz = pos.getZ(i)
    const len = Math.hypot(px, py, pz) || 1
    const nx = norm.getX(i) * 0.3 + (px / len) * 0.7
    const ny = norm.getY(i) * 0.3 + (py / len) * 0.7
    const nz = norm.getZ(i) * 0.3 + (pz / len) * 0.7
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return trackGeo(tracker, geo)
}

function buildCharacterHairstyle(
  tracker: CharacterResourceTracker,
  headPivot: THREE.Group,
  headR: number,
  hairStyle: GhibliHairStyle,
  hairMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
): { hairTailL: THREE.Group | null; hairTailR: THREE.Group | null } {
  const hairGroup = new THREE.Group()
  hairGroup.name = 'sculptedHairGroup'
  headPivot.add(hairGroup)

  // Base cranial hair cap
  const cap = new THREE.Mesh(createSoftHairPuffGeo(tracker, headR * 1.04, 1.02, 0.96, 1.03), hairMat)
  cap.position.set(0, headR * 0.16, -headR * 0.08)
  cap.castShadow = true
  hairGroup.add(cap)

  let hairTailL: THREE.Group | null = null
  let hairTailR: THREE.Group | null = null

  if (hairStyle === 'tay_chignon_bun') {
    const bunPivot = new THREE.Group()
    bunPivot.position.set(0, -headR * 0.08, -headR * 0.96)
    const bun = new THREE.Mesh(createSoftHairPuffGeo(tracker, headR * 0.44, 1.06, 0.92, 0.96), hairMat)
    bun.position.set(0, 0, -headR * 0.18)
    bunPivot.add(bun)
    const pin = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(headR * 0.025, headR * 0.02, headR * 0.95, 6)),
      accentMat,
    )
    pin.rotation.z = Math.PI * 0.44
    pin.position.set(0, headR * 0.04, -headR * 0.22)
    bunPivot.add(pin)
    hairGroup.add(bunPivot)
    hairTailL = bunPivot
  } else if (hairStyle === 'braided_pigtails' || hairStyle === 'wavy_bob') {
    for (const s of [-1, 1] as const) {
      const tailPivot = new THREE.Group()
      tailPivot.position.set(s * headR * 0.86, -headR * 0.24, -headR * 0.18)
      const segCount = hairStyle === 'braided_pigtails' ? 3 : 2
      for (let k = 0; k < segCount; k++) {
        const puff = new THREE.Mesh(
          createSoftHairPuffGeo(tracker, headR * (0.28 - k * 0.04), 0.85, 1.18, 0.85),
          hairMat,
        )
        puff.position.set(s * headR * 0.05 * k, -headR * (0.24 + k * 0.34), 0)
        tailPivot.add(puff)
      }
      if (hairStyle === 'braided_pigtails') {
        const tie = new THREE.Mesh(
          trackGeo(tracker, new THREE.TorusGeometry(headR * 0.12, headR * 0.038, 6, 10)),
          accentMat,
        )
        tie.rotation.x = Math.PI * 0.5
        tie.position.set(s * headR * 0.08, -headR * 0.78, 0)
        tailPivot.add(tie)
      }
      hairGroup.add(tailPivot)
      if (s < 0) hairTailL = tailPivot
      else hairTailR = tailPivot
    }
  } else {
    // Sculpted Ghibli forehead fringe tufts (`short_parted`, `cropped_neat`, `windswept_fringe`)
    const tuftCount = hairStyle === 'windswept_fringe' ? 4 : 3
    for (let t = 0; t < tuftCount; t++) {
      const frac = (t / (tuftCount - 1)) * 2 - 1
      const tuft = new THREE.Mesh(
        createSoftHairPuffGeo(tracker, headR * 0.32, 0.82, 0.62, 0.72),
        hairMat,
      )
      tuft.position.set(frac * headR * 0.46, headR * 0.58, headR * 0.74)
      tuft.rotation.z = hairStyle === 'windswept_fringe' ? 0.28 : frac * -0.15
      hairGroup.add(tuft)
    }
  }

  return { hairTailL, hairTailR }
}

function buildCharacterHeadgear(
  tracker: CharacterResourceTracker,
  headPivot: THREE.Group,
  headR: number,
  headgear: GhibliHeadgear,
  headgearColor: string,
): { tasselL: THREE.Group | null; tasselR: THREE.Group | null } {
  if (headgear === 'none') return { tasselL: null, tasselR: null }

  const gearGroup = new THREE.Group()
  gearGroup.name = `headgear_${headgear}`
  headPivot.add(gearGroup)

  let tasselL: THREE.Group | null = null
  let tasselR: THREE.Group | null = null
  const mainMat = makeRigMat(tracker, headgearColor, 0.84)

  if (headgear === 'khan_do_dao_turban') {
    // Iconic wide folded scarlet Red Dao headdress (`ref_02.jpg`, `ref_03.jpg`)
    const scarletMat = makeRigMat(tracker, '#c82624', 0.85)
    const deepFoldMat = makeRigMat(tracker, '#9e1b1b', 0.88)
    const stripeTrimMat = makeRigMat(tracker, '#f2ead8', 0.82, { map: getRedDaoBrocadeTexture() })
    const goldYarnMat = makeRigMat(tracker, '#e2b244', 0.82)

    // Voluminous central crown fold (`LatheGeometry`)
    const domePts = [
      new THREE.Vector2(headR * 0.88, headR * 0.15),
      new THREE.Vector2(headR * 1.48, headR * 0.52),
      new THREE.Vector2(headR * 1.62, headR * 0.96),
      new THREE.Vector2(headR * 1.18, headR * 1.28),
      new THREE.Vector2(0.0001, headR * 1.34),
    ]
    const dome = new THREE.Mesh(trackGeo(tracker, new THREE.LatheGeometry(domePts, 18)), scarletMat)
    dome.scale.set(1.16, 0.92, 1.05)
    dome.position.set(0, headR * 0.04, -headR * 0.06)
    dome.castShadow = true
    gearGroup.add(dome)

    // Twin sculpted overarching side wing folds (`ref_02.jpg` asymmetric voluminous wings)
    for (const s of [-1, 1] as const) {
      const wingCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.12, headR * 1.12, headR * 0.52),
        new THREE.Vector3(s * headR * 1.18, headR * 0.86, headR * 0.34),
        new THREE.Vector3(s * headR * 1.78, headR * (s > 0 ? 0.24 : 0.38), -headR * 0.08),
        new THREE.Vector3(s * headR * 1.32, headR * 0.12, -headR * 0.68),
      ])
      const wing = new THREE.Mesh(
        trackGeo(tracker, new THREE.TubeGeometry(wingCurve, 14, headR * 0.44, 10, false)),
        s > 0 ? scarletMat : deepFoldMat,
      )
      wing.scale.set(1.0, 0.78, 0.94)
      wing.castShadow = true
      gearGroup.add(wing)

      // Black-and-white crisscrossing inner arch band (`ref_03.jpg`)
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.82, -headR * 0.18, headR * 0.55),
        new THREE.Vector3(s * headR * 0.62, headR * 0.66, headR * 0.82),
        new THREE.Vector3(-s * headR * 0.18, headR * 1.14, headR * 0.68),
      ])
      const archTrim = new THREE.Mesh(
        trackGeo(tracker, new THREE.TubeGeometry(archCurve, 12, headR * 0.095, 7, false)),
        stripeTrimMat,
      )
      gearGroup.add(archTrim)

      // Swinging multi-strand crimson & golden yarn side tassels (`tua chỉ đỏ`, `ref_02.jpg`, `ref_03.jpg`)
      const tPivot = new THREE.Group()
      tPivot.position.set(s * headR * 1.24, headR * 0.08, -headR * 0.04)
      for (let j = 0; j < 4; j++) {
        const ang = (j - 1.5) * 0.24
        const strandCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(s * headR * 0.12, -headR * 0.38, Math.sin(ang) * headR * 0.14),
          new THREE.Vector3(s * headR * 0.06, -headR * 0.76, Math.sin(ang) * headR * 0.22),
        ])
        const strand = new THREE.Mesh(
          trackGeo(tracker, new THREE.TubeGeometry(strandCurve, 7, headR * 0.055, 6, false)),
          j === 2 ? goldYarnMat : scarletMat,
        )
        tPivot.add(strand)
      }
      gearGroup.add(tPivot)
      if (s < 0) tasselL = tPivot
      else tasselR = tPivot
    }
  } else if (headgear === 'dao_ritual_crown') {
    // Upturned scalloped golden-brocade `Thầy Tào / Lễ Cấp Sắc` crown (`ref_04.jpg`)
    const crownTapestryMat = makeRigMat(tracker, '#e6c473', 0.8, {
      map: getRitualRobeTapestryTexture(),
      side: THREE.DoubleSide,
    })
    const darkBorderMat = makeRigMat(tracker, '#212634', 0.86)
    const finialMat = makeRigMat(tracker, '#d8aa4b', 0.76)

    const baseBand = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(headR * 1.12, headR * 1.04, headR * 0.42, 16)),
      darkBorderMat,
    )
    baseBand.position.y = headR * 0.52
    gearGroup.add(baseBand)

    // Scalloped upturned front/side/back brocade crest (`LatheGeometry` flared bowl + scalloped wave)
    const crestGeo = new THREE.CylinderGeometry(headR * 1.62, headR * 1.05, headR * 0.68, 24, 3, true)
    const cPos = crestGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < cPos.count; i++) {
      const x = cPos.getX(i)
      const y = cPos.getY(i)
      const z = cPos.getZ(i)
      const theta = Math.atan2(x, z)
      if (y > 0) {
        const scallop = Math.cos(theta * 5) * headR * 0.14 + Math.cos(theta) * headR * 0.12
        cPos.setY(i, y + scallop)
      }
    }
    crestGeo.computeVertexNormals()
    const crest = new THREE.Mesh(trackGeo(tracker, crestGeo), crownTapestryMat)
    crest.position.y = headR * 0.84
    crest.castShadow = true
    gearGroup.add(crest)

    // Turned wooden/brass spire finial (`chóp mũ`, `ref_04.jpg`)
    const finialPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(headR * 0.22, headR * 0.08),
      new THREE.Vector2(headR * 0.15, headR * 0.28),
      new THREE.Vector2(headR * 0.2, headR * 0.42),
      new THREE.Vector2(headR * 0.06, headR * 0.72),
      new THREE.Vector2(0.001, headR * 0.82),
    ]
    const finial = new THREE.Mesh(trackGeo(tracker, new THREE.LatheGeometry(finialPts, 12)), finialMat)
    finial.position.y = headR * 0.96
    gearGroup.add(finial)

    // Hanging crimson side ribbons (`ref_04.jpg`)
    const ribbonMat = makeRigMat(tracker, '#b8322c', 0.84, { side: THREE.DoubleSide })
    for (const s of [-1, 1] as const) {
      const rPivot = new THREE.Group()
      rPivot.position.set(s * headR * 1.06, headR * 0.36, -headR * 0.12)
      const rib = new THREE.Mesh(
        trackGeo(tracker, new THREE.PlaneGeometry(headR * 0.18, headR * 1.05, 1, 4)),
        ribbonMat,
      )
      rib.position.y = -headR * 0.52
      rPivot.add(rib)
      gearGroup.add(rPivot)
      if (s < 0) tasselL = rPivot
      else tasselR = rPivot
    }
  } else if (headgear === 'khan_cham_tay') {
    // Folded indigo Tày headscarf (`ref_01.jpg`) with asymmetric right-side folded ear drape
    const chamMat = makeRigMat(tracker, headgearColor || KAZUO_OGA_PALETTE.tayIndigo, 0.86, {
      map: getTayIndigoWeaveTexture(),
      side: THREE.DoubleSide,
    })
    const wrap = new THREE.Mesh(createSoftHairPuffGeo(tracker, headR * 1.16, 1.08, 1.05, 1.12), chamMat)
    wrap.position.set(-headR * 0.04, headR * 0.32, -headR * 0.06)
    wrap.castShadow = true
    gearGroup.add(wrap)

    const sideFlap = new THREE.Group()
    sideFlap.position.set(headR * 0.96, headR * 0.18, headR * 0.08)
    const flapMesh = new THREE.Mesh(
      trackGeo(tracker, new THREE.ConeGeometry(headR * 0.36, headR * 0.78, 8)),
      chamMat,
    )
    flapMesh.rotation.z = Math.PI * 0.88
    flapMesh.scale.set(0.45, 1.0, 1.12)
    flapMesh.position.set(headR * 0.08, -headR * 0.32, 0)
    sideFlap.add(flapMesh)
    gearGroup.add(sideFlap)
    tasselR = sideFlap
  } else if (headgear === 'non_la_conical') {
    const bambooMat = makeRigMat(tracker, '#d8c28a', 0.84, {
      map: getWovenBambooGuiTexture(),
      side: THREE.DoubleSide,
    })
    const conePts = [
      new THREE.Vector2(headR * 2.28, 0),
      new THREE.Vector2(headR * 1.15, headR * 0.62),
      new THREE.Vector2(0.001, headR * 1.18),
    ]
    const hat = new THREE.Mesh(trackGeo(tracker, new THREE.LatheGeometry(conePts, 20)), bambooMat)
    hat.position.y = headR * 0.42
    hat.rotation.x = -0.08
    hat.castShadow = true
    gearGroup.add(hat)
  } else if (headgear === 'evn_hard_hat') {
    const shell = new THREE.Mesh(
      trackGeo(tracker, new THREE.SphereGeometry(headR * 1.14, 16, 10, 0, TWO_PI, 0, Math.PI * 0.56)),
      mainMat,
    )
    shell.position.y = headR * 0.24
    shell.castShadow = true
    gearGroup.add(shell)
    const visor = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(headR * 1.16, headR * 1.24, headR * 0.08, 16)),
      mainMat,
    )
    visor.scale.set(1.0, 1.0, 1.18)
    visor.position.set(0, headR * 0.26, headR * 0.14)
    gearGroup.add(visor)
  } else {
    // `skipper_visored_cap` or `canvas_sun_hat`
    const crown = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(headR * 1.04, headR * 1.08, headR * 0.46, 16)),
      mainMat,
    )
    crown.position.y = headR * 0.54
    gearGroup.add(crown)
    const brimR = headgear === 'canvas_sun_hat' ? headR * 1.72 : headR * 1.26
    const brim = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(brimR * 0.92, brimR, headR * 0.06, 18)),
      mainMat,
    )
    brim.position.set(0, headR * 0.34, headgear === 'skipper_visored_cap' ? headR * 0.28 : 0)
    gearGroup.add(brim)
  }

  return { tasselL, tasselR }
}

interface AttireBuildOutput {
  tunicHemFront: THREE.Group | null
  tunicHemBack: THREE.Group | null
  sashTailPivot: THREE.Group | null
  cuffMatOverride: THREE.MeshStandardMaterial | null
}

function addShanTeaGuiBackBasket(
  tracker: CharacterResourceTracker,
  spineGroup: THREE.Group,
  H: number,
  torsoH: number,
  halfTorsoW: number,
): void {
  const guiGroup = new THREE.Group()
  guiGroup.name = 'shanTeaGuiBackBasket'
  spineGroup.add(guiGroup)

  const guiMat = makeRigMat(tracker, '#c8a96e', 0.84, {
    map: getWovenBambooGuiTexture(),
    side: THREE.DoubleSide,
  })
  const rattanMat = makeRigMat(tracker, '#614126', 0.86)
  const teaBudMat = makeRigMat(tracker, '#dce5c8', 0.82)
  const teaLeafMat = makeRigMat(tracker, '#6e9453', 0.84)

  // Flared highland bamboo `Gùi` basket (`LatheGeometry`)
  const guiPts = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.072 * H, 0.01 * H),
    new THREE.Vector2(0.095 * H, 0.14 * H),
    new THREE.Vector2(0.132 * H, 0.31 * H),
  ]
  const basket = new THREE.Mesh(trackGeo(tracker, new THREE.LatheGeometry(guiPts, 14)), guiMat)
  basket.position.set(0, torsoH * 0.12, -halfTorsoW * 0.98)
  basket.rotation.x = -0.08
  basket.castShadow = true
  guiGroup.add(basket)

  const rim = new THREE.Mesh(
    trackGeo(tracker, new THREE.TorusGeometry(0.132 * H, 0.011 * H, 6, 16)),
    rattanMat,
  )
  rim.rotation.x = Math.PI * 0.5 - 0.08
  rim.position.set(0, torsoH * 0.12 + 0.308 * H, -halfTorsoW * 0.98 - 0.024 * H)
  guiGroup.add(rim)

  // Mound of freshly plucked silvery-white `Chè Shan Tuyết` buds (`búp trà tuyết trắng`)
  for (let b = 0; b < 7; b++) {
    const ang = (b / 6) * TWO_PI
    const r = b === 0 ? 0 : 0.062 * H
    const puff = new THREE.Mesh(
      createSoftHairPuffGeo(tracker, (b === 0 ? 0.068 : 0.048) * H, 1.05, 0.72, 1.05),
      b % 2 === 0 ? teaBudMat : teaLeafMat,
    )
    puff.position.set(
      Math.cos(ang) * r,
      torsoH * 0.12 + 0.305 * H + (b === 0 ? 0.022 * H : 0),
      -halfTorsoW * 0.98 - 0.02 * H + Math.sin(ang) * r,
    )
    guiGroup.add(puff)
  }

  // Twin curved woven rattan shoulder straps (`TubeGeometry` along `CatmullRomCurve3`)
  for (const s of [-1, 1] as const) {
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.062 * H, torsoH * 0.78, -halfTorsoW * 0.62),
      new THREE.Vector3(s * 0.085 * H, torsoH * 0.95, 0.01 * H),
      new THREE.Vector3(s * 0.088 * H, torsoH * 0.55, halfTorsoW * 0.68),
      new THREE.Vector3(s * 0.065 * H, torsoH * 0.2, -halfTorsoW * 0.58),
    ])
    const strap = new THREE.Mesh(
      trackGeo(tracker, new THREE.TubeGeometry(strapCurve, 12, 0.011 * H, 6, false)),
      rattanMat,
    )
    guiGroup.add(strap)
  }
}

function buildAttireLayersAndOrnament(
  tracker: CharacterResourceTracker,
  pelvisGroup: THREE.Group,
  spineGroup: THREE.Group,
  spec: GhibliCharacterSpec,
  H: number,
  torsoH: number,
  halfTorsoW: number,
  primMat: THREE.MeshStandardMaterial,
  secMat: THREE.MeshStandardMaterial,
  accMat: THREE.MeshStandardMaterial,
): AttireBuildOutput {
  const style = spec.attire.style
  let tunicHemFront: THREE.Group | null = null
  let tunicHemBack: THREE.Group | null = null
  let sashTailPivot: THREE.Group | null = null
  let cuffMatOverride: THREE.MeshStandardMaterial | null = null

  const silverMat = makeRigMat(tracker, '#dde2e8', 0.75)

  // Long split-skirt panels for Tày & Dao vernacular tunics/robes
  const isLongSplitTunic =
    style === 'tay_cham_indigo_tunic' ||
    style === 'dao_do_ceremonial_tunic' ||
    style === 'dao_shaman_ritual_robe' ||
    style === 'shan_tea_harvester_tunic'

  if (isLongSplitTunic) {
    const panelLen =
      style === 'tay_cham_indigo_tunic' || style === 'dao_shaman_ritual_robe'
        ? 0.28 * H
        : style === 'dao_do_ceremonial_tunic'
          ? 0.24 * H
          : 0.19 * H

    const panelTex =
      style === 'dao_shaman_ritual_robe'
        ? getRitualRobeTapestryTexture()
        : getTayIndigoWeaveTexture()
    const panelMat = makeRigMat(
      tracker,
      style === 'dao_shaman_ritual_robe' ? '#d8c9a8' : spec.attire.primaryColor,
      0.85,
      { map: panelTex, side: THREE.DoubleSide },
    )

    tunicHemFront = new THREE.Group()
    tunicHemFront.name = 'tunicHemFront'
    tunicHemFront.position.set(0, torsoH * 0.08, 0)
    const frontMesh = new THREE.Mesh(
      createCurvedSkirtPanelGeo(tracker, halfTorsoW * 0.78, halfTorsoW * 1.02, panelLen, halfTorsoW * 0.64, 1),
      panelMat,
    )
    frontMesh.castShadow = true
    tunicHemFront.add(frontMesh)
    pelvisGroup.add(tunicHemFront)

    tunicHemBack = new THREE.Group()
    tunicHemBack.name = 'tunicHemBack'
    tunicHemBack.position.set(0, torsoH * 0.08, 0)
    const backMesh = new THREE.Mesh(
      createCurvedSkirtPanelGeo(tracker, halfTorsoW * 0.78, halfTorsoW * 1.04, panelLen, halfTorsoW * 0.64, -1),
      panelMat,
    )
    backMesh.castShadow = true
    tunicHemBack.add(backMesh)
    pelvisGroup.add(tunicHemBack)
  }

  // Contoured waist sash (`thắt lưng`) + spring-pivoted trailing sash ribbons (`sashTailPivot`)
  const sashGeo = trackGeo(
    tracker,
    new THREE.CylinderGeometry(halfTorsoW * 0.82, halfTorsoW * 0.85, 0.056 * H, 16),
  )
  const sash = new THREE.Mesh(sashGeo, secMat)
  sash.scale.set(1.0, 1.0, 0.74)
  sash.position.y = torsoH * 0.12
  spineGroup.add(sash)

  if (isLongSplitTunic || style === 'river_fisher_shirt') {
    sashTailPivot = new THREE.Group()
    sashTailPivot.name = 'sashTailPivot'
    sashTailPivot.position.set(halfTorsoW * 0.54, torsoH * 0.09, -halfTorsoW * 0.48)
    for (let r = 0; r < 2; r++) {
      const tail = new THREE.Mesh(
        trackGeo(tracker, new THREE.PlaneGeometry(0.038 * H, 0.19 * H, 1, 4)),
        makeRigMat(tracker, spec.attire.secondaryColor, 0.86, { side: THREE.DoubleSide }),
      )
      tail.position.set((r - 0.5) * 0.026 * H, -0.095 * H, -r * 0.012 * H)
      tail.rotation.z = (r - 0.5) * 0.14
      sashTailPivot.add(tail)
    }
    spineGroup.add(sashTailPivot)
  }

  if (style === 'tay_cham_indigo_tunic' || style === 'shan_tea_harvester_tunic') {
    // Silver `Kiềng cổ` neck torque (`TorusGeometry`) + `Xà tích` side silver waist chain (`TubeGeometry`)
    const torque = new THREE.Mesh(
      trackGeo(tracker, new THREE.TorusGeometry(0.062 * H, 0.0075 * H, 7, 18)),
      silverMat,
    )
    torque.rotation.x = Math.PI * 0.54
    torque.position.set(0, torsoH * 0.95, 0.008 * H)
    spineGroup.add(torque)

    // Diagonal right-shoulder button placket (`ref_01.jpg`)
    const placketCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.01 * H, torsoH * 0.93, halfTorsoW * 0.44),
      new THREE.Vector3(halfTorsoW * 0.52, torsoH * 0.72, halfTorsoW * 0.56),
      new THREE.Vector3(halfTorsoW * 0.74, torsoH * 0.22, halfTorsoW * 0.36),
    ])
    const placket = new THREE.Mesh(
      trackGeo(tracker, new THREE.TubeGeometry(placketCurve, 8, 0.005 * H, 5, false)),
      makeRigMat(tracker, '#1b273d', 0.88),
    )
    spineGroup.add(placket)

    const chainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(halfTorsoW * 0.76, torsoH * 0.1, halfTorsoW * 0.18),
      new THREE.Vector3(halfTorsoW * 0.88, -0.05 * H, 0.02 * H),
      new THREE.Vector3(halfTorsoW * 0.74, -0.14 * H, -halfTorsoW * 0.2),
    ])
    const xaTich = new THREE.Mesh(
      trackGeo(tracker, new THREE.TubeGeometry(chainCurve, 10, 0.0055 * H, 6, false)),
      silverMat,
    )
    spineGroup.add(xaTich)

    if (style === 'shan_tea_harvester_tunic') {
      addShanTeaGuiBackBasket(tracker, spineGroup, H, torsoH, halfTorsoW)
    }
  } else if (style === 'dao_do_ceremonial_tunic') {
    // Red Dao brocade V-lapels + 18 crimson wool pom-poms (`chùm bông đỏ`, `ref_03.jpg`) + 7 silver `nẹp bạc` clasps (`ref_02.jpg`)
    const brocadeMat = makeRigMat(tracker, '#f4ecdc', 0.82, {
      map: getRedDaoBrocadeTexture(),
      side: THREE.DoubleSide,
    })
    cuffMatOverride = brocadeMat
    const pomMat = makeRigMat(tracker, '#cf2424', 0.9)

    for (const s of [-1, 1] as const) {
      const lapelCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.048 * H, torsoH * 0.96, halfTorsoW * 0.38),
        new THREE.Vector3(s * 0.044 * H, torsoH * 0.56, halfTorsoW * 0.68),
        new THREE.Vector3(s * 0.036 * H, torsoH * 0.14, halfTorsoW * 0.62),
      ])
      const lapel = new THREE.Mesh(
        trackGeo(tracker, new THREE.TubeGeometry(lapelCurve, 10, 0.021 * H, 6, false)),
        brocadeMat,
      )
      lapel.scale.set(1.15, 1.0, 0.42)
      spineGroup.add(lapel)

      // 9 soft crimson wool pom-poms (`chùm bông đỏ`) + silver spacer beads per lapel = 18 pom-poms!
      for (let p = 0; p < 9; p++) {
        const t = p / 8
        const pt = lapelCurve.getPoint(t)
        const pom = new THREE.Mesh(
          createSoftHairPuffGeo(tracker, 0.0155 * H, 1.05, 0.95, 1.05),
          pomMat,
        )
        pom.position.set(pt.x + s * 0.022 * H, pt.y, pt.z + 0.01 * H)
        spineGroup.add(pom)
      }
    }

    // 7 rectangular embossed silver chest clasps (`nẹp bạc`, `ref_02.jpg`)
    for (let c = 0; c < 7; c++) {
      const cy = torsoH * (0.82 - c * 0.105)
      const clasp = new THREE.Mesh(
        trackGeo(tracker, new THREE.BoxGeometry(0.036 * H, 0.026 * H, 0.012 * H)),
        silverMat,
      )
      clasp.position.set(0, cy, halfTorsoW * 0.66)
      spineGroup.add(clasp)
    }

    // Diagonal woven cross-body satchel strap (`ref_02.jpg`)
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-halfTorsoW * 0.62, torsoH * 0.94, 0.02 * H),
      new THREE.Vector3(0.01 * H, torsoH * 0.54, halfTorsoW * 0.72),
      new THREE.Vector3(halfTorsoW * 0.78, torsoH * 0.14, halfTorsoW * 0.24),
    ])
    const crossStrap = new THREE.Mesh(
      trackGeo(tracker, new THREE.TubeGeometry(strapCurve, 10, 0.011 * H, 6, false)),
      makeRigMat(tracker, '#5e6b62', 0.86),
    )
    spineGroup.add(crossStrap)
  } else if (style === 'dao_shaman_ritual_robe') {
    const tapestryMat = makeRigMat(tracker, '#eee2c6', 0.82, {
      map: getRitualRobeTapestryTexture(),
      side: THREE.DoubleSide,
    })
    // Wide embroidered dorsal & chest ceremonial vestment tabard (`ref_04.jpg`)
    for (const faceSign of [-1, 1] as const) {
      const tabard = new THREE.Mesh(
        trackGeo(tracker, new THREE.PlaneGeometry(halfTorsoW * 1.92, torsoH * 0.92, 4, 4)),
        tapestryMat,
      )
      tabard.position.set(0, torsoH * 0.52, faceSign * halfTorsoW * 0.68)
      if (faceSign < 0) tabard.rotation.y = Math.PI
      spineGroup.add(tabard)
    }
    // Hanging multi-colored brocade streamers (`dải phướn thêu`, `ref_04.jpg`)
    sashTailPivot = new THREE.Group()
    sashTailPivot.name = 'sashTailPivot'
    sashTailPivot.position.set(0, torsoH * 0.1, halfTorsoW * 0.66)
    const streamerCols = ['#d9ae52', '#c44638', '#4b6c8c', '#d9ae52']
    for (let st = 0; st < 4; st++) {
      const sx = (st - 1.5) * 0.048 * H
      const streamer = new THREE.Mesh(
        trackGeo(tracker, new THREE.PlaneGeometry(0.032 * H, 0.26 * H, 1, 4)),
        makeRigMat(tracker, streamerCols[st], 0.84, { side: THREE.DoubleSide }),
      )
      streamer.position.set(sx, -0.13 * H, 0.008 * H)
      sashTailPivot.add(streamer)
    }
    spineGroup.add(sashTailPivot)
  } else if (style === 'evn_inspector_vest' || style === 'skipper_life_vest') {
    const vest = new THREE.Mesh(
      createContouredTorsoLatheGeo(tracker, torsoH * 0.74, halfTorsoW * 1.07, spec.bodyBuild),
      secMat,
    )
    vest.position.y = torsoH * 0.18
    spineGroup.add(vest)
    const reflStripe = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(halfTorsoW * 1.02, halfTorsoW * 1.02, 0.026 * H, 16)),
      accMat,
    )
    reflStripe.scale.set(1.0, 1.0, 0.76)
    reflStripe.position.y = torsoH * 0.42
    spineGroup.add(reflStripe)
  } else if (style === 'barista_linen_apron') {
    const apron = new THREE.Mesh(
      createCurvedSkirtPanelGeo(tracker, halfTorsoW * 0.66, halfTorsoW * 0.78, 0.22 * H, halfTorsoW * 0.64, 1),
      secMat,
    )
    apron.position.y = torsoH * 0.24
    spineGroup.add(apron)
  } else if (style === 'school_scarf_uniform' || style === 'plein_air_smock') {
    const scarf = new THREE.Mesh(
      trackGeo(tracker, new THREE.ConeGeometry(0.082 * H, 0.12 * H, 8)),
      secMat,
    )
    scarf.rotation.x = Math.PI
    scarf.position.set(0, torsoH * 0.86, halfTorsoW * 0.42)
    spineGroup.add(scarf)
  } else if (style === 'hv_grid_coveralls') {
    const beltPouch = new THREE.Mesh(
      trackGeo(tracker, new THREE.BoxGeometry(0.072 * H, 0.068 * H, 0.046 * H)),
      accMat,
    )
    beltPouch.position.set(halfTorsoW * 0.82, torsoH * 0.14, 0.02 * H)
    spineGroup.add(beltPouch)
  }

  void primMat
  return { tunicHemFront, tunicHemBack, sashTailPivot, cuffMatOverride }
}

interface PropBuildOutput {
  restShoulderLPitch: number
  restShoulderLRoll: number
  restElbowLPitch: number
  restShoulderRPitch: number
  restShoulderRRoll: number
  restElbowRPitch: number
  pinwheelRotor: THREE.Object3D | null
}

function buildHeldAndWornProps(
  tracker: CharacterResourceTracker,
  spineGroup: THREE.Group,
  propPivotL: THREE.Group,
  propPivotR: THREE.Group,
  spec: GhibliCharacterSpec,
  H: number,
  torsoH: number,
  halfTorsoW: number,
): PropBuildOutput {
  const out: PropBuildOutput = {
    restShoulderLPitch: 0,
    restShoulderLRoll: -0.06,
    restElbowLPitch: -0.18,
    restShoulderRPitch: 0,
    restShoulderRRoll: 0.06,
    restElbowRPitch: -0.18,
    pinwheelRotor: null,
  }

  const prop = spec.heldProp
  if (prop === 'none') return out

  const woodMat = makeRigMat(tracker, KAZUO_OGA_PALETTE.warmTimber, 0.85)
  const bambooMat = makeRigMat(tracker, KAZUO_OGA_PALETTE.agedBamboo, 0.84, {
    map: getWovenBambooGuiTexture(),
    side: THREE.DoubleSide,
  })
  const creamMat = makeRigMat(tracker, KAZUO_OGA_PALETTE.tourBoatCream, 0.82)
  const brassMat = makeRigMat(tracker, '#d8aa4b', 0.76)
  const silverMat = makeRigMat(tracker, '#cfd6de', 0.76)

  if (prop === 'shan_tea_gui_basket') {
    if (spec.attire.style !== 'shan_tea_harvester_tunic') {
      addShanTeaGuiBackBasket(tracker, spineGroup, H, torsoH, halfTorsoW)
    }
    // Small hand-held bamboo tea-plucking tray in right hand
    const tray = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.085 * H, 0.065 * H, 0.025 * H, 14)),
      bambooMat,
    )
    tray.position.set(0, -0.01 * H, 0.075 * H)
    propPivotR.add(tray)
    out.restShoulderRPitch = -0.32
    out.restElbowRPitch = -0.58
  } else if (prop === 'dam_clipboard_gauge') {
    const board = new THREE.Mesh(
      trackGeo(tracker, new THREE.BoxGeometry(0.11 * H, 0.012 * H, 0.145 * H)),
      woodMat,
    )
    board.position.set(0, 0.01 * H, 0.065 * H)
    propPivotR.add(board)
    const sheet = new THREE.Mesh(
      trackGeo(tracker, new THREE.BoxGeometry(0.095 * H, 0.006 * H, 0.125 * H)),
      creamMat,
    )
    sheet.position.set(0, 0.018 * H, 0.065 * H)
    propPivotR.add(sheet)
    out.restShoulderRPitch = -0.38
    out.restElbowRPitch = -0.72
  } else if (prop === 'woven_brocade_basket') {
    const bPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.065 * H, 0.01 * H),
      new THREE.Vector2(0.092 * H, 0.095 * H),
    ]
    const basket = new THREE.Mesh(trackGeo(tracker, new THREE.LatheGeometry(bPts, 14)), bambooMat)
    basket.position.set(0, -0.09 * H, 0.04 * H)
    propPivotR.add(basket)
    const handle = new THREE.Mesh(
      trackGeo(tracker, new THREE.TorusGeometry(0.082 * H, 0.009 * H, 6, 14, Math.PI)),
      woodMat,
    )
    handle.position.set(0, 0.005 * H, 0.04 * H)
    propPivotR.add(handle)
    const roll = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.028 * H, 0.028 * H, 0.12 * H, 10)),
      makeRigMat(tracker, '#d84a3c', 0.82, { map: getRedDaoBrocadeTexture() }),
    )
    roll.rotation.z = Math.PI * 0.42
    roll.position.set(0, -0.02 * H, 0.045 * H)
    propPivotR.add(roll)
    out.restShoulderRPitch = -0.26
    out.restElbowRPitch = -0.62
  } else if (prop === 'phin_coffee_tray') {
    const tray = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.115 * H, 0.105 * H, 0.016 * H, 16)),
      woodMat,
    )
    tray.position.set(0, 0.022 * H, 0.08 * H)
    propPivotR.add(tray)
    const cup = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.026 * H, 0.022 * H, 0.048 * H, 10)),
      creamMat,
    )
    cup.position.set(-0.025 * H, 0.052 * H, 0.08 * H)
    propPivotR.add(cup)
    const phin = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.028 * H, 0.024 * H, 0.036 * H, 10)),
      silverMat,
    )
    phin.position.set(-0.025 * H, 0.092 * H, 0.08 * H)
    propPivotR.add(phin)
    out.restShoulderRPitch = -0.44
    out.restElbowRPitch = -0.88
  } else if (prop === 'bamboo_wine_ladle') {
    // Long bamboo distillate/mash ladle (`gáo tre múc rượu`)
    const handle = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.009 * H, 0.01 * H, 0.46 * H, 8)),
      bambooMat,
    )
    handle.rotation.x = Math.PI * 0.46
    handle.position.set(0, -0.01 * H, 0.18 * H)
    propPivotR.add(handle)
    const cup = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.034 * H, 0.028 * H, 0.068 * H, 12)),
      bambooMat,
    )
    cup.position.set(0, -0.045 * H, 0.39 * H)
    propPivotR.add(cup)
    out.restShoulderRPitch = -0.36
    out.restElbowRPitch = -0.64
  } else if (prop === 'dao_drum_beater_bell') {
    // Right hand: turned wooden drumstick (`dùi trống`); Left hand: bronze Dao ritual bell (`chuông Dao`)
    const stick = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.009 * H, 0.012 * H, 0.28 * H, 8)),
      woodMat,
    )
    stick.rotation.x = Math.PI * 0.48
    stick.position.set(0, 0, 0.12 * H)
    propPivotR.add(stick)
    const malletTip = new THREE.Mesh(
      createSoftHairPuffGeo(tracker, 0.024 * H, 1, 1, 1.15),
      makeRigMat(tracker, '#c8322c', 0.85),
    )
    malletTip.position.set(0, 0.008 * H, 0.255 * H)
    propPivotR.add(malletTip)

    const bellPts = [
      new THREE.Vector2(0.048 * H, 0),
      new THREE.Vector2(0.034 * H, 0.055 * H),
      new THREE.Vector2(0.014 * H, 0.095 * H),
      new THREE.Vector2(0.012 * H, 0.135 * H),
    ]
    const bell = new THREE.Mesh(trackGeo(tracker, new THREE.LatheGeometry(bellPts, 14)), brassMat)
    bell.rotation.x = Math.PI
    bell.position.set(0, 0.04 * H, 0.04 * H)
    propPivotL.add(bell)

    out.restShoulderRPitch = -0.42
    out.restElbowRPitch = -0.68
    out.restShoulderLPitch = -0.46
    out.restElbowLPitch = -0.76
  } else if (prop === 'bamboo_flute_sao') {
    // Horizontal highland bamboo transverse flute (`sáo trúc`)
    const flute = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.011 * H, 0.011 * H, 0.36 * H, 10)),
      bambooMat,
    )
    flute.rotation.z = Math.PI * 0.5
    flute.position.set(-0.08 * H, 0.01 * H, 0.035 * H)
    propPivotR.add(flute)
    const tassel = new THREE.Mesh(
      trackGeo(tracker, new THREE.ConeGeometry(0.016 * H, 0.075 * H, 6)),
      makeRigMat(tracker, '#c82e29', 0.86),
    )
    tassel.position.set(-0.25 * H, -0.035 * H, 0.035 * H)
    propPivotR.add(tassel)

    out.restShoulderRPitch = -0.78
    out.restShoulderRRoll = -0.22
    out.restElbowRPitch = -1.18
    out.restShoulderLPitch = -0.72
    out.restShoulderLRoll = 0.28
    out.restElbowLPitch = -1.12
  } else if (prop === 'school_satchel_pinwheel') {
    const satchel = new THREE.Mesh(
      trackGeo(tracker, new THREE.BoxGeometry(0.16 * H, 0.17 * H, 0.085 * H)),
      makeRigMat(tracker, '#b84b39', 0.84),
    )
    satchel.position.set(0, torsoH * 0.52, -halfTorsoW * 0.86)
    spineGroup.add(satchel)

    const stick = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.006 * H, 0.006 * H, 0.24 * H, 6)),
      bambooMat,
    )
    stick.rotation.x = Math.PI * 0.32
    stick.position.set(0, 0.06 * H, 0.07 * H)
    propPivotR.add(stick)

    const rotor = new THREE.Group()
    rotor.position.set(0, 0.155 * H, 0.145 * H)
    const bladeCols = ['#e25344', '#f0c24b', '#4ba69c', '#5a8ad4']
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(
        trackGeo(tracker, new THREE.ConeGeometry(0.026 * H, 0.065 * H, 4)),
        makeRigMat(tracker, bladeCols[b], 0.8),
      )
      const a = (b * Math.PI) / 2
      blade.position.set(Math.cos(a) * 0.032 * H, Math.sin(a) * 0.032 * H, 0)
      blade.rotation.z = a - Math.PI * 0.5
      rotor.add(blade)
    }
    propPivotR.add(rotor)
    out.pinwheelRotor = rotor
    out.restShoulderRPitch = -0.45
    out.restElbowRPitch = -0.68
  } else if (prop === 'bamboo_fish_trap') {
    const trapPts = [
      new THREE.Vector2(0.015 * H, 0),
      new THREE.Vector2(0.068 * H, 0.08 * H),
      new THREE.Vector2(0.048 * H, 0.22 * H),
      new THREE.Vector2(0.028 * H, 0.28 * H),
    ]
    const trap = new THREE.Mesh(trackGeo(tracker, new THREE.LatheGeometry(trapPts, 12)), bambooMat)
    trap.rotation.z = Math.PI * 0.45
    trap.position.set(0.04 * H, -0.03 * H, 0.04 * H)
    propPivotR.add(trap)
    out.restShoulderRPitch = -0.22
    out.restElbowRPitch = -0.45
  } else if (prop === 'coiled_mooring_rope') {
    const coil = new THREE.Mesh(
      trackGeo(tracker, new THREE.TorusGeometry(0.068 * H, 0.022 * H, 8, 16)),
      makeRigMat(tracker, '#b89b67', 0.88),
    )
    coil.position.set(0, -0.03 * H, 0.03 * H)
    propPivotR.add(coil)
    out.restShoulderRPitch = -0.24
    out.restElbowRPitch = -0.48
  } else if (prop === 'plein_air_sketchbook') {
    const book = new THREE.Mesh(
      trackGeo(tracker, new THREE.BoxGeometry(0.13 * H, 0.016 * H, 0.16 * H)),
      creamMat,
    )
    book.position.set(0, 0.012 * H, 0.075 * H)
    propPivotL.add(book)
    const brush = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.005 * H, 0.007 * H, 0.14 * H, 6)),
      woodMat,
    )
    brush.rotation.x = Math.PI * 0.42
    brush.position.set(0, 0.01 * H, 0.055 * H)
    propPivotR.add(brush)
    out.restShoulderLPitch = -0.38
    out.restElbowLPitch = -0.74
    out.restShoulderRPitch = -0.34
    out.restElbowRPitch = -0.68
  } else if (prop === 'hv_insulated_meter') {
    const meter = new THREE.Mesh(
      trackGeo(tracker, new THREE.BoxGeometry(0.078 * H, 0.042 * H, 0.125 * H)),
      makeRigMat(tracker, '#e2a83b', 0.8),
    )
    meter.position.set(0, 0.01 * H, 0.06 * H)
    propPivotR.add(meter)
    out.restShoulderRPitch = -0.35
    out.restElbowRPitch = -0.68
  }

  return out
}

// ============================================================================
// 3. Master 4-Pass `img2threejs` Character Builder (`buildGhibliCharacterRig`)
// ============================================================================

export function buildGhibliCharacterRig(
  spec: GhibliCharacterSpec,
  options?: GhibliCharacterBuildOptions,
): BuiltGhibliCharacterRig {
  const tracker: CharacterResourceTracker = {
    geometries: [],
    materials: [],
    nocturnalMaterials: [],
    sharedUniforms: options?.sharedUniforms,
  }

  const dioramaScale = options?.dioramaScale ?? DEFAULT_GHIBLI_DIORAMA_SCALE
  const seed = options?.seed ?? 17
  const seatedPose = Boolean(options?.seatedPose)
  const H = Math.max(1.05, spec.heightM)
  const ws = spec.widthScale

  const root = new THREE.Group()
  root.name = options?.id ? `ghibli_char_${options.id}` : 'ghibli_char_rig'

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'bodyGroup'
  bodyGroup.scale.setScalar(dioramaScale)
  root.add(bodyGroup)

  // Exact ground-flush leg proportions: `upperLegLen + lowerLegLen + ankleHeight === legLen`
  const legLen = 0.45 * H
  const ankleHeight = 0.052 * H
  const upperLegLen = (legLen - ankleHeight) * 0.52
  const lowerLegLen = (legLen - ankleHeight) * 0.48
  const torsoH = 0.315 * H
  const headR = (spec.stature === 'short' && H < 1.38 ? 0.104 : 0.09) * H
  const halfTorsoW = 0.142 * H * ws
  const hipHalfX = halfTorsoW * 0.48
  const limbScale =
    spec.bodyBuild === 'slender'
      ? 0.88
      : spec.bodyBuild === 'stocky'
        ? 1.12
        : spec.bodyBuild === 'plump'
          ? 1.16
          : 1.0
  const shoeHeelZ = -0.044 * H
  const shoeToeZ = 0.114 * H

  const isIndigoVernacular =
    spec.attire.style === 'tay_cham_indigo_tunic' ||
    spec.attire.style === 'dao_do_ceremonial_tunic' ||
    spec.attire.style === 'shan_tea_harvester_tunic'

  const skinMat = makeRigMat(tracker, spec.face.skinTone, 0.82)
  const hairMat = makeRigMat(tracker, spec.hairColor, 0.88)
  const primMat = makeRigMat(tracker, spec.attire.primaryColor, 0.85, {
    map: isIndigoVernacular ? getTayIndigoWeaveTexture() : null,
  })
  const secMat = makeRigMat(tracker, spec.attire.secondaryColor, 0.84)
  const accMat = makeRigMat(tracker, spec.attire.accentColor, 0.8)
  const trouserMat = makeRigMat(tracker, spec.attire.trouserColor, 0.86, {
    map: isIndigoVernacular ? getTayIndigoWeaveTexture() : null,
  })
  const isEmbroideredSlipper =
    spec.attire.style === 'tay_cham_indigo_tunic' || spec.attire.style === 'dao_do_ceremonial_tunic'
  const shoeMat = makeRigMat(tracker, spec.attire.shoeColor, 0.84, {
    map: isEmbroideredSlipper ? getRedDaoBrocadeTexture() : null,
  })

  // Pelvis root (`y = legLen` at rest so `ankle.y - ankleHeight === 0.000m`!)
  const pelvisGroup = new THREE.Group()
  pelvisGroup.name = 'pelvisGroup'
  pelvisGroup.position.set(0, legLen, 0)
  bodyGroup.add(pelvisGroup)

  const pelvisCap = new THREE.Mesh(
    trackGeo(tracker, new THREE.SphereGeometry(halfTorsoW * 0.76, 12, 8)),
    trouserMat,
  )
  pelvisCap.scale.set(1.0, 0.55, 0.72)
  pelvisCap.position.y = -0.01 * H
  pelvisGroup.add(pelvisCap)

  // 2-Joint Articulated Legs (`hip -> thigh -> knee -> flared trouser calf -> ankle -> ground-flush shoe`)
  const wideTrouserFlare = isIndigoVernacular || spec.attire.style === 'dao_shaman_ritual_robe' ? 1.28 : 1.02
  const thighGeo = createLatheLimbSegmentGeo(
    tracker,
    upperLegLen,
    0.056 * H * limbScale,
    0.05 * H * limbScale,
    0.044 * H * limbScale,
    0.95,
  )
  const calfGeo = createLatheLimbSegmentGeo(
    tracker,
    lowerLegLen,
    0.045 * H * limbScale,
    0.048 * H * limbScale * wideTrouserFlare,
    0.052 * H * limbScale * wideTrouserFlare,
    0.96,
  )
  const shoeGeo = createSculptedGhibliShoeGeo(
    tracker,
    ankleHeight,
    0.044 * H * limbScale,
    shoeHeelZ,
    shoeToeZ,
    isEmbroideredSlipper,
  )

  const makeLegChain = (sideSign: -1 | 1): { hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group } => {
    const hip = new THREE.Group()
    hip.name = sideSign < 0 ? 'hipL' : 'hipR'
    hip.position.set(sideSign * hipHalfX, 0, 0)
    const thigh = new THREE.Mesh(thighGeo, trouserMat)
    thigh.castShadow = true
    hip.add(thigh)

    const knee = new THREE.Group()
    knee.name = sideSign < 0 ? 'kneeL' : 'kneeR'
    knee.position.set(0, -upperLegLen, 0)
    const calf = new THREE.Mesh(calfGeo, trouserMat)
    calf.castShadow = true
    knee.add(calf)
    hip.add(knee)

    const ankle = new THREE.Group()
    ankle.name = sideSign < 0 ? 'ankleL' : 'ankleR'
    ankle.position.set(0, -lowerLegLen, 0)
    const shoe = new THREE.Mesh(shoeGeo, shoeMat)
    shoe.castShadow = true
    ankle.add(shoe)
    knee.add(ankle)

    pelvisGroup.add(hip)
    return { hip, knee, ankle }
  }
  const leftLeg = makeLegChain(-1)
  const rightLeg = makeLegChain(1)

  // Spine & Contoured `LatheGeometry` Torso + Cultural Attire Layers
  const spineGroup = new THREE.Group()
  spineGroup.name = 'spineGroup'
  pelvisGroup.add(spineGroup)

  const torsoMesh = new THREE.Mesh(
    createContouredTorsoLatheGeo(tracker, torsoH, halfTorsoW, spec.bodyBuild),
    primMat,
  )
  torsoMesh.castShadow = true
  spineGroup.add(torsoMesh)

  const attireOut = buildAttireLayersAndOrnament(
    tracker,
    pelvisGroup,
    spineGroup,
    spec,
    H,
    torsoH,
    halfTorsoW,
    primMat,
    secMat,
    accMat,
  )

  // 2-Joint Articulated Arms (`shoulder -> upper sleeve -> elbow -> flared cuff -> mitten-thumb hand -> propPivot`)
  const upperArmLen = 0.165 * H
  const forearmLen = 0.155 * H
  const upperSleeveGeo = createLatheLimbSegmentGeo(
    tracker,
    upperArmLen,
    0.042 * H * limbScale,
    0.039 * H * limbScale,
    0.036 * H * limbScale,
    0.94,
  )
  const cuffFlare =
    spec.attire.style === 'dao_do_ceremonial_tunic' || spec.attire.style === 'dao_shaman_ritual_robe'
      ? 1.26
      : 1.08
  const forearmSleeveGeo = createLatheLimbSegmentGeo(
    tracker,
    forearmLen * 0.88,
    0.036 * H * limbScale,
    0.039 * H * limbScale * cuffFlare,
    0.043 * H * limbScale * cuffFlare,
    0.94,
  )

  const makeArmChain = (sideSign: -1 | 1) => {
    const shoulder = new THREE.Group()
    shoulder.name = sideSign < 0 ? 'shoulderL' : 'shoulderR'
    shoulder.position.set(sideSign * (halfTorsoW * 0.92), torsoH * 0.86, 0)
    const upperMesh = new THREE.Mesh(upperSleeveGeo, primMat)
    upperMesh.castShadow = true
    shoulder.add(upperMesh)

    const elbow = new THREE.Group()
    elbow.name = sideSign < 0 ? 'elbowL' : 'elbowR'
    elbow.position.set(0, -upperArmLen, 0)
    const foreMesh = new THREE.Mesh(forearmSleeveGeo, attireOut.cuffMatOverride ?? primMat)
    foreMesh.castShadow = true
    elbow.add(foreMesh)
    shoulder.add(elbow)

    const hand = new THREE.Group()
    hand.name = sideSign < 0 ? 'handL' : 'handR'
    hand.position.set(0, -forearmLen, 0)
    const palm = new THREE.Mesh(
      trackGeo(tracker, new THREE.SphereGeometry(0.029 * H * limbScale, 10, 8)),
      skinMat,
    )
    palm.scale.set(0.86, 1.12, 0.72)
    hand.add(palm)
    const thumb = new THREE.Mesh(
      trackGeo(tracker, new THREE.SphereGeometry(0.013 * H * limbScale, 7, 6)),
      skinMat,
    )
    thumb.position.set(-sideSign * 0.018 * H, 0.006 * H, 0.016 * H)
    hand.add(thumb)
    elbow.add(hand)

    const propPivot = new THREE.Group()
    propPivot.name = sideSign < 0 ? 'propPivotL' : 'propPivotR'
    hand.add(propPivot)

    spineGroup.add(shoulder)
    return { shoulder, elbow, hand, propPivot }
  }
  const leftArm = makeArmChain(-1)
  const rightArm = makeArmChain(1)

  const propOut = buildHeldAndWornProps(
    tracker,
    spineGroup,
    leftArm.propPivot,
    rightArm.propPivot,
    spec,
    H,
    torsoH,
    halfTorsoW,
  )

  // Expressive Studio Ghibli Head, Blinking Crescent Eyelids, Earrings, Hair & Headgear
  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, torsoH + headR * 0.84, 0)
  spineGroup.add(headPivot)

  const neck = new THREE.Mesh(
    trackGeo(tracker, new THREE.CylinderGeometry(headR * 0.31, headR * 0.36, headR * 0.48, 10)),
    skinMat,
  )
  neck.position.y = -headR * 0.7
  headPivot.add(neck)

  const headMesh = new THREE.Mesh(
    createSculptedGhibliHeadGeo(tracker, headR, spec.bodyBuild === 'plump'),
    skinMat,
  )
  headMesh.castShadow = true
  headPivot.add(headMesh)

  const wearEarrings =
    options?.wearSilverEarrings ??
    (spec.attire.style === 'tay_cham_indigo_tunic' || spec.attire.style === 'dao_do_ceremonial_tunic')
  const earringMat = makeRigMat(tracker, '#dde3ea', 0.75)

  for (const s of [-1, 1] as const) {
    const ear = new THREE.Mesh(
      trackGeo(tracker, new THREE.SphereGeometry(headR * 0.21, 8, 7)),
      skinMat,
    )
    ear.scale.set(0.54, 0.96, 0.74)
    ear.position.set(s * headR * 0.95, -headR * 0.04, -headR * 0.04)
    headPivot.add(ear)

    if (wearEarrings) {
      const hoop = new THREE.Mesh(
        trackGeo(tracker, new THREE.TorusGeometry(headR * 0.11, headR * 0.018, 6, 12)),
        earringMat,
      )
      hoop.rotation.y = Math.PI * 0.5
      hoop.position.set(s * headR * 0.98, -headR * 0.24, -headR * 0.04)
      headPivot.add(hoop)
    }
  }

  // Sculpted 3D nose bridge
  const nose = new THREE.Mesh(
    trackGeo(tracker, new THREE.ConeGeometry(headR * 0.11, headR * 0.22, 8)),
    skinMat,
  )
  nose.rotation.x = Math.PI * 0.42
  nose.position.set(0, -headR * 0.03, headR * 0.95)
  headPivot.add(nose)

  const scleraMat = makeRigMat(tracker, '#f7f4ec', 0.8)
  const irisMat = makeRigMat(tracker, spec.face.irisColor, 0.78)
  const catchMat = makeRigMat(tracker, KAZUO_OGA_PALETTE.cumulusIvory, 0.76, {
    emissive: KAZUO_OGA_PALETTE.cumulusIvory,
    emissiveIntensity: 0.16,
  })
  const blushMat = makeRigMat(tracker, spec.face.blushColor, 0.9)
  const browTilt =
    spec.face.expression === 'focused' ? -0.14 : spec.face.expression === 'cheerful' ? 0.11 : 0.03

  let eyelidL!: THREE.Object3D
  let eyelidR!: THREE.Object3D
  const eyelidGeo = trackGeo(
    tracker,
    new THREE.SphereGeometry(headR * 0.135, 10, 7, 0, Math.PI, 0, Math.PI * 0.62),
  )

  for (const s of [-1, 1] as const) {
    const ex = s * headR * 0.34
    const ey = headR * 0.08
    const ez = headR * 0.86

    const sclera = new THREE.Mesh(
      trackGeo(tracker, new THREE.SphereGeometry(headR * 0.125, 9, 8)),
      scleraMat,
    )
    sclera.scale.set(0.95, 1.12, 0.48)
    sclera.position.set(ex, ey, ez)
    headPivot.add(sclera)

    const iris = new THREE.Mesh(
      trackGeo(tracker, new THREE.SphereGeometry(headR * 0.095, 8, 7)),
      irisMat,
    )
    iris.scale.set(0.88, 1.14, 0.52)
    iris.position.set(ex, ey, ez + headR * 0.032)
    headPivot.add(iris)

    const catchlight = new THREE.Mesh(
      trackGeo(tracker, new THREE.SphereGeometry(headR * 0.038, 6, 5)),
      catchMat,
    )
    catchlight.position.set(ex + headR * 0.03, ey + headR * 0.042, ez + headR * 0.075)
    headPivot.add(catchlight)

    // Crescent upper eyelid cap (`eyelidL` / `eyelidR`) that sweeps closed during periodic blinks
    const lidPivot = new THREE.Group()
    lidPivot.name = s < 0 ? 'eyelidL' : 'eyelidR'
    lidPivot.position.set(ex, ey + headR * 0.01, ez + headR * 0.01)
    const lidMesh = new THREE.Mesh(eyelidGeo, skinMat)
    lidMesh.rotation.x = -Math.PI * 0.42
    lidPivot.add(lidMesh)
    lidPivot.scale.set(1.0, 0.18, 1.0)
    headPivot.add(lidPivot)
    if (s < 0) eyelidL = lidPivot
    else eyelidR = lidPivot

    const brow = new THREE.Mesh(
      trackGeo(tracker, new THREE.BoxGeometry(headR * 0.24, headR * 0.042, headR * 0.045)),
      hairMat,
    )
    brow.position.set(ex, headR * 0.27, headR * 0.87)
    brow.rotation.z = s * browTilt
    headPivot.add(brow)

    const cheek = new THREE.Mesh(
      trackGeo(tracker, new THREE.SphereGeometry(headR * 0.13, 8, 6)),
      blushMat,
    )
    cheek.scale.set(1.15, 0.68, 0.35)
    cheek.position.set(s * headR * 0.52, -headR * 0.12, headR * 0.81)
    headPivot.add(cheek)
  }

  // Gentle Ghibli mouth curve + optional glasses & facial hair
  const mouth = new THREE.Mesh(
    trackGeo(tracker, new THREE.TorusGeometry(headR * 0.11, headR * 0.022, 5, 10, Math.PI * 0.78)),
    makeRigMat(tracker, '#a85a4c', 0.86),
  )
  mouth.rotation.z = spec.face.expression === 'focused' ? Math.PI * 0.12 : Math.PI * 1.11
  mouth.position.set(0, -headR * (spec.face.expression === 'focused' ? 0.32 : 0.22), headR * 0.89)
  headPivot.add(mouth)

  if (spec.face.glasses && spec.face.glasses !== 'none') {
    const frameMat = makeRigMat(tracker, '#4a4e56', 0.78)
    for (const s of [-1, 1] as const) {
      const rim = new THREE.Mesh(
        trackGeo(tracker, new THREE.TorusGeometry(headR * 0.17, headR * 0.02, 6, 14)),
        frameMat,
      )
      rim.position.set(s * headR * 0.34, headR * 0.09, headR * 0.94)
      headPivot.add(rim)
    }
  }
  if (spec.face.facialHair === 'wispy_beard' || spec.face.facialHair === 'mustache') {
    const beard = new THREE.Mesh(
      createSoftHairPuffGeo(tracker, headR * 0.22, 1.15, spec.face.facialHair === 'wispy_beard' ? 1.25 : 0.45, 0.65),
      hairMat,
    )
    beard.position.set(0, -headR * (spec.face.facialHair === 'wispy_beard' ? 0.48 : 0.19), headR * 0.86)
    headPivot.add(beard)
  }

  const hairOut = buildCharacterHairstyle(tracker, headPivot, headR, spec.hairStyle, hairMat, accMat)
  const gearOut = buildCharacterHeadgear(tracker, headPivot, headR, spec.headgear, spec.headgearColor)

  // Apply initial rest or seated posture
  leftArm.shoulder.rotation.set(propOut.restShoulderLPitch, 0, propOut.restShoulderLRoll)
  leftArm.elbow.rotation.x = propOut.restElbowLPitch
  rightArm.shoulder.rotation.set(propOut.restShoulderRPitch, 0, propOut.restShoulderRRoll)
  rightArm.elbow.rotation.x = propOut.restElbowRPitch

  if (seatedPose) {
    leftLeg.hip.rotation.x = -Math.PI * 0.47
    rightLeg.hip.rotation.x = -Math.PI * 0.47
    leftLeg.knee.rotation.x = Math.PI * 0.47
    rightLeg.knee.rotation.x = Math.PI * 0.47
    pelvisGroup.position.y = lowerLegLen + ankleHeight + upperLegLen * Math.cos(Math.PI * 0.47)
    if (attireOut.tunicHemFront) attireOut.tunicHemFront.rotation.x = -Math.PI * 0.36
  }

  // Enforce 100% Matte Kazuo Oga Gouache (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`)
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (Array.isArray(obj.material)) {
        for (let m = 0; m < obj.material.length; m++) {
          enforceGhibliGouacheMaterial(obj.material[m], tracker.sharedUniforms)
        }
      } else if (obj.material) {
        enforceGhibliGouacheMaterial(obj.material, tracker.sharedUniforms)
      }
    }
  })

  return {
    root,
    bodyGroup,
    pelvisGroup,
    spineGroup,
    headPivot,
    hipL: leftLeg.hip,
    kneeL: leftLeg.knee,
    ankleL: leftLeg.ankle,
    hipR: rightLeg.hip,
    kneeR: rightLeg.knee,
    ankleR: rightLeg.ankle,
    shoulderL: leftArm.shoulder,
    elbowL: leftArm.elbow,
    handL: leftArm.hand,
    propPivotL: leftArm.propPivot,
    shoulderR: rightArm.shoulder,
    elbowR: rightArm.elbow,
    handR: rightArm.hand,
    propPivotR: rightArm.propPivot,
    legL: leftLeg.hip,
    legR: rightLeg.hip,
    armL: leftArm.shoulder,
    armR: rightArm.shoulder,
    propPivot: rightArm.propPivot,
    pinwheelRotor: propOut.pinwheelRotor,
    eyelidL,
    eyelidR,
    tunicHemFront: attireOut.tunicHemFront,
    tunicHemBack: attireOut.tunicHemBack,
    sashTailPivot: attireOut.sashTailPivot,
    hairTailL: hairOut.hairTailL,
    hairTailR: hairOut.hairTailR,
    tasselL: gearOut.tasselL,
    tasselR: gearOut.tasselR,
    heightM: H,
    scaledHeightM: H * dioramaScale,
    dioramaScale,
    hipRestY: legLen,
    hipHalfX,
    upperLegLen,
    lowerLegLen,
    ankleHeight,
    shoeToeZ,
    shoeHeelZ,
    restShoulderLPitch: propOut.restShoulderLPitch,
    restShoulderLRoll: propOut.restShoulderLRoll,
    restElbowLPitch: propOut.restElbowLPitch,
    restShoulderRPitch: propOut.restShoulderRPitch,
    restShoulderRRoll: propOut.restShoulderRRoll,
    restElbowRPitch: propOut.restElbowRPitch,
    restArmRPitchRad: propOut.restShoulderRPitch,
    restArmRRollRad: propOut.restShoulderRRoll,
    seed,
    heldProp: spec.heldProp,
    attireStyle: spec.attire.style,
    headgear: spec.headgear,
    seatedPose,
    state: {
      hemFrontPitch: 0,
      hemBackPitch: 0,
      sashPitch: 0,
      sashRoll: 0,
      tasselPitch: 0,
      tasselRoll: 0,
      hairPitch: 0,
      pelvisSwayX: 0,
      spineTwistY: 0,
      blinkAmount: 0,
      idleBlend: 0,
    },
    nocturnalMaterials: tracker.nocturnalMaterials,
    dispose: () => {
      for (let i = 0; i < tracker.geometries.length; i++) tracker.geometries[i].dispose()
      for (let i = 0; i < tracker.materials.length; i++) tracker.materials[i].dispose()
      tracker.geometries.length = 0
      tracker.materials.length = 0
    },
  }
}

// ============================================================================
// 4. Zero-GC Biomechanical Locomotion & Secondary Motion Solver
// ============================================================================

function computeFootMinYRelHipZeroGC(
  rig: BuiltGhibliCharacterRig,
  hipRx: number,
  kneeRx: number,
  ankleRx: number,
): number {
  const a1 = hipRx
  const a2 = a1 + kneeRx
  const a3 = a2 + ankleRx
  const yAnkle = -rig.upperLegLen * Math.cos(a1) - rig.lowerLegLen * Math.cos(a2)
  const cosA3 = Math.cos(a3)
  const sinA3 = Math.sin(a3)
  const yToe = -rig.ankleHeight * cosA3 - rig.shoeToeZ * sinA3
  const yHeel = -rig.ankleHeight * cosA3 - rig.shoeHeelZ * sinA3
  return yAnkle + (yToe < yHeel ? yToe : yHeel)
}

function computeLegKinematicsZeroGC(
  phaseRad: number,
  gaitBlend: number,
  outIdx: 0 | 1,
): void {
  const cosP = Math.cos(phaseRad)
  const sinP = Math.sin(phaseRad)
  // Stance: phase in [0, pi] (front heel-strike -A -> rear toe-off +A); Swing: [pi, 2pi]
  const hipRx = -cosP * 0.46 * gaitBlend
  const swingArc = Math.max(0, -Math.sin(phaseRad + 0.24))
  const stanceCushion = sinP > 0 ? Math.sin(phaseRad * 2.0) * 0.055 : 0
  const kneeRx = Math.max(0, swingArc * 0.58 + Math.max(0, stanceCushion)) * gaitBlend
  const ankleRx = (-0.14 * cosP - 0.16 * swingArc) * gaitBlend

  if (outIdx === 0) {
    _legScratchL0 = hipRx
    _legScratchL1 = kneeRx
    _legScratchL2 = ankleRx
  } else {
    _legScratchR0 = hipRx
    _legScratchR1 = kneeRx
    _legScratchR2 = ankleRx
  }
}

let _legScratchL0 = 0
let _legScratchL1 = 0
let _legScratchL2 = 0
let _legScratchR0 = 0
let _legScratchR1 = 0
let _legScratchR2 = 0

/**
 * Animates full 2-joint leg gait, exact ground-flush pelvic height compensation, hip weight-shift,
 * spine counter-twist, 2-joint arm pendulum, role-specific pause gestures, natural periodic blinks,
 * and spring-damped cloth/tassel/braid secondary follow-through with ZERO heap allocations.
 */
export function animateGhibliCharacterWalkZeroGC(
  rig: BuiltGhibliCharacterRig,
  params: GhibliWalkAnimParams,
): void {
  const dt = Math.max(0, Math.min(0.1, params.dt))
  const gb = Math.max(0, Math.min(1, params.gaitBlend))
  const t = params.elapsedSec
  const gust = params.gust ?? 0.22
  const pL = params.stridePhaseRad
  const pR = pL + Math.PI
  const H = rig.heightM
  const st = rig.state

  const breath = Math.sin(t * 2.15 + rig.seed * 0.73) * (1.0 - gb * 0.5)

  if (!rig.seatedPose) {
    computeLegKinematicsZeroGC(pL, gb, 0)
    computeLegKinematicsZeroGC(pR, gb, 1)

    rig.hipL.rotation.x = _legScratchL0
    rig.kneeL.rotation.x = _legScratchL1
    rig.ankleL.rotation.x = _legScratchL2

    rig.hipR.rotation.x = _legScratchR0
    rig.kneeR.rotation.x = _legScratchR1
    rig.ankleR.rotation.x = _legScratchR2

    // Hip weight-shift over planted stance leg + subtle pelvic roll
    const sinPL = Math.sin(pL)
    const pelvisRz = sinPL * 0.032 * gb
    const targetSwayX = -sinPL * 0.018 * H * gb
    st.pelvisSwayX = expDamp(st.pelvisSwayX, targetSwayX, 12.0, dt)
    rig.pelvisGroup.rotation.z = pelvisRz
    rig.pelvisGroup.position.x = st.pelvisSwayX

    // Exact closed-form stance-foot grounding (`y = 0.000m`, zero sinking & zero floating!)
    const sinRz = Math.sin(pelvisRz)
    const minFootL = -rig.hipHalfX * sinRz + computeFootMinYRelHipZeroGC(rig, _legScratchL0, _legScratchL1, _legScratchL2)
    const minFootR = rig.hipHalfX * sinRz + computeFootMinYRelHipZeroGC(rig, _legScratchR0, _legScratchR1, _legScratchR2)
    const lowestSoleRelPelvis = minFootL < minFootR ? minFootL : minFootR
    rig.pelvisGroup.position.y = -lowestSoleRelPelvis + 0.0009 * H * gb
  }

  // Opposite-phase chest counter-rotation (`spineGroup.rotation.y`) & breathing pitch
  const targetTwistY = Math.cos(pL) * 0.16 * gb
  st.spineTwistY = expDamp(st.spineTwistY, targetTwistY, 11.0, dt)
  rig.spineGroup.rotation.y = st.spineTwistY
  rig.spineGroup.rotation.x = 0.034 * gb + breath * 0.018

  // 2-Joint Arm Pendulum + Role-Specific Pause Gestures (`gb < 0.25`)
  const targetIdle = gb < 0.25 ? 1.0 - gb * 4.0 : 0.0
  st.idleBlend = expDamp(st.idleBlend, targetIdle, 5.5, dt)
  const gPhase = params.pauseGesturePhase ?? t * 2.6 + rig.seed

  const armSwingL = Math.cos(pL) * 0.38 * gb
  const armSwingR = -Math.cos(pL) * 0.38 * gb
  const propWeightR = rig.heldProp === 'none' ? 1.0 : 0.32
  const propWeightL =
    rig.heldProp === 'plein_air_sketchbook' ||
    rig.heldProp === 'dao_drum_beater_bell' ||
    rig.heldProp === 'bamboo_flute_sao'
      ? 0.25
      : 1.0

  let idleLPitch = breath * 0.025
  let idleLElbow = 0
  let idleRPitch = -breath * 0.025
  let idleRElbow = 0
  let idleRRoll = 0

  if (st.idleBlend > 0.01) {
    const ib = st.idleBlend
    const wave = Math.sin(gPhase)
    if (rig.heldProp === 'plein_air_sketchbook') {
      idleRPitch = -0.18 * ib + wave * 0.09 * ib
      idleRElbow = -0.22 * ib - Math.cos(gPhase * 1.6) * 0.12 * ib
    } else if (rig.heldProp === 'phin_coffee_tray') {
      idleRPitch = -0.14 * ib + wave * 0.05 * ib
      idleLPitch = -0.42 * ib
      idleLElbow = -0.58 * ib
    } else if (rig.heldProp === 'dam_clipboard_gauge' || rig.heldProp === 'hv_insulated_meter') {
      idleRPitch = -0.24 * ib
      idleRElbow = -0.28 * ib
      idleLPitch = -0.35 * ib + wave * 0.08 * ib
      idleLElbow = -0.62 * ib
    } else if (rig.heldProp === 'bamboo_flute_sao') {
      idleRPitch = wave * 0.06 * ib
      idleLPitch = -wave * 0.06 * ib
    } else if (rig.heldProp === 'dao_drum_beater_bell') {
      idleLPitch = -0.18 * ib + Math.sin(gPhase * 2.4) * 0.18 * ib
      idleRPitch = -0.16 * ib - Math.sin(gPhase * 2.4) * 0.16 * ib
    } else if (rig.headgear === 'non_la_conical') {
      idleLPitch = -0.82 * ib
      idleLElbow = -0.95 * ib
      idleRPitch = wave * 0.06 * ib
    } else {
      // Friendly highland greeting / brow-wipe gesture
      idleRPitch = -0.55 * ib
      idleRElbow = -0.72 * ib
      idleRRoll = (0.18 + wave * 0.16) * ib
    }
  }

  const shLPitch = rig.restShoulderLPitch + armSwingL * propWeightL + idleLPitch
  const shRPitch = rig.restShoulderRPitch + armSwingR * propWeightR + idleRPitch
  rig.shoulderL.rotation.x = shLPitch
  rig.shoulderL.rotation.z = rig.restShoulderLRoll - gust * 0.035
  rig.elbowL.rotation.x = rig.restElbowLPitch - Math.max(0, -armSwingL) * 0.32 * propWeightL + idleLElbow

  rig.shoulderR.rotation.x = shRPitch
  rig.shoulderR.rotation.z = rig.restShoulderRRoll + gust * 0.035 + idleRRoll
  rig.elbowR.rotation.x = rig.restElbowRPitch - Math.max(0, -armSwingR) * 0.32 * propWeightR + idleRElbow

  if (rig.pinwheelRotor) {
    rig.pinwheelRotor.rotation.z = (rig.pinwheelRotor.rotation.z + dt * (2.5 + gb * 5.2 + gust * 6.4)) % TWO_PI
  }

  // Head gaze + Natural Periodic Eyelid Blinking (`0.14s` smooth close-open)
  if (params.gazeYawRad !== undefined) {
    rig.headPivot.rotation.y = params.gazeYawRad
  }
  rig.headPivot.rotation.x =
    (params.gazePitchRad ?? 0) +
    (st.idleBlend > 0.2 && (rig.heldProp === 'dam_clipboard_gauge' || rig.heldProp === 'plein_air_sketchbook')
      ? 0.16 * st.idleBlend
      : breath * 0.025)

  const blink = sampleBlinkClosureZeroGC(t, rig.seed)
  st.blinkAmount = expDamp(st.blinkAmount, blink, 38.0, dt)
  const lidScaleY = 0.16 + st.blinkAmount * 0.92
  const lidRotX = st.blinkAmount * 0.62
  rig.eyelidL.scale.y = lidScaleY
  rig.eyelidR.scale.y = lidScaleY
  rig.eyelidL.rotation.x = lidRotX
  rig.eyelidR.rotation.x = lidRotX

  // Spring-Damped Secondary Cloth / Sash / Tassel / Braid Follow-Through (`1 - exp(-k * dt)`)
  if (!rig.seatedPose && rig.tunicHemFront && rig.tunicHemBack) {
    // Drape front/back split `Áo chàm` panels cleanly ahead of swinging thighs so legs never clip!
    const forwardThighPitch = Math.min(_legScratchL0, _legScratchR0, 0)
    const backwardThighPitch = Math.max(_legScratchL0, _legScratchR0, 0)
    const gustFlutter = Math.sin(t * 4.2 + rig.seed) * gust * 0.09
    st.hemFrontPitch = expDamp(st.hemFrontPitch, forwardThighPitch * 0.92 - gust * 0.06 + gustFlutter, 14.0, dt)
    st.hemBackPitch = expDamp(st.hemBackPitch, backwardThighPitch * 0.88 + gust * 0.14 - gustFlutter, 13.0, dt)
    rig.tunicHemFront.rotation.x = st.hemFrontPitch
    rig.tunicHemBack.rotation.x = st.hemBackPitch
  }

  const swayWave = Math.sin(t * 3.6 + rig.seed * 1.3) * gust
  st.sashPitch = expDamp(st.sashPitch, 0.08 * gb + gust * 0.22 + swayWave * 0.12, 9.5, dt)
  st.sashRoll = expDamp(st.sashRoll, -st.spineTwistY * 0.65 + swayWave * 0.14, 9.5, dt)
  if (rig.sashTailPivot) {
    rig.sashTailPivot.rotation.x = st.sashPitch
    rig.sashTailPivot.rotation.z = st.sashRoll
  }

  st.tasselPitch = expDamp(st.tasselPitch, 0.06 * gb + swayWave * 0.16, 10.5, dt)
  st.tasselRoll = expDamp(st.tasselRoll, gust * 0.18 + Math.cos(pL) * 0.08 * gb, 10.5, dt)
  if (rig.tasselL) {
    rig.tasselL.rotation.x = st.tasselPitch
    rig.tasselL.rotation.z = -0.06 - Math.abs(st.tasselRoll)
  }
  if (rig.tasselR) {
    rig.tasselR.rotation.x = -st.tasselPitch * 0.8
    rig.tasselR.rotation.z = 0.06 + Math.abs(st.tasselRoll)
  }

  st.hairPitch = expDamp(st.hairPitch, 0.07 * gb + gust * 0.16 + swayWave * 0.09, 10.0, dt)
  if (rig.hairTailL) rig.hairTailL.rotation.x = st.hairPitch
  if (rig.hairTailR) rig.hairTailR.rotation.x = st.hairPitch * 0.92
}

// ============================================================================
// 5. Active Craft-Village Artisans (`createNaHangCraftArtisanGroup`)
// ============================================================================

function getCraftArtisanSpec(role: CraftArtisanRole): GhibliCharacterSpec {
  switch (role) {
    case 'tay_hat_then_singer':
      return {
        stature: 'average',
        heightM: 1.59,
        bodyBuild: 'slender',
        widthScale: 0.98,
        face: {
          skinTone: '#e3b58f',
          irisColor: '#35241b',
          blushColor: '#e68e84',
          expression: 'cheerful',
        },
        hairStyle: 'tay_chignon_bun',
        hairColor: '#34323a',
        headgear: 'khan_cham_tay',
        headgearColor: KAZUO_OGA_PALETTE.tayIndigo,
        attire: {
          style: 'tay_cham_indigo_tunic',
          primaryColor: KAZUO_OGA_PALETTE.tayIndigo,
          secondaryColor: '#c4322b',
          accentColor: '#e2b24a',
          trouserColor: '#22334f',
          shoeColor: '#9c3b32',
        },
        heldProp: 'none',
      }
    case 'tay_ruou_distiller':
      return {
        stature: 'average',
        heightM: 1.66,
        bodyBuild: 'stocky',
        widthScale: 1.06,
        face: {
          skinTone: '#d9a982',
          irisColor: '#36261c',
          blushColor: '#d98a7c',
          expression: 'warm_smile',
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
      }
    case 'tay_brocade_weaver':
      return {
        stature: 'average',
        heightM: 1.58,
        bodyBuild: 'slender',
        widthScale: 0.96,
        face: {
          skinTone: '#e5ba96',
          irisColor: '#34241b',
          blushColor: '#e4938c',
          expression: 'serene',
        },
        hairStyle: 'tay_chignon_bun',
        hairColor: '#201e24',
        headgear: 'khan_cham_tay',
        headgearColor: '#2a3d5e',
        attire: {
          style: 'tay_cham_indigo_tunic',
          primaryColor: '#2c4266',
          secondaryColor: '#1b2230',
          accentColor: '#c94038',
          trouserColor: '#22314a',
          shoeColor: '#9e4438',
        },
        heldProp: 'none',
      }
    case 'dao_ritual_drummer':
      return {
        stature: 'tall',
        heightM: 1.71,
        bodyBuild: 'athletic',
        widthScale: 1.04,
        face: {
          skinTone: '#dba980',
          irisColor: '#332319',
          blushColor: '#d68576',
          expression: 'focused',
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
      }
    case 'shan_tea_roaster':
      return {
        stature: 'average',
        heightM: 1.62,
        bodyBuild: 'slender',
        widthScale: 0.98,
        face: {
          skinTone: '#d8a67e',
          irisColor: '#38281d',
          blushColor: '#d88c7e',
          expression: 'warm_smile',
          facialHair: 'wispy_beard',
        },
        hairStyle: 'short_parted',
        hairColor: '#59585e',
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
        heldProp: 'none',
      }
    case 'buffalo_flute_child':
      return {
        stature: 'short',
        heightM: 1.28,
        bodyBuild: 'slender',
        widthScale: 0.94,
        face: {
          skinTone: '#e4b790',
          irisColor: '#35241a',
          blushColor: '#e8948c',
          expression: 'cheerful',
        },
        hairStyle: 'braided_pigtails',
        hairColor: '#232026',
        headgear: 'none',
        headgearColor: '#c8342d',
        attire: {
          style: 'tay_cham_indigo_tunic',
          primaryColor: '#344e75',
          secondaryColor: '#c43b33',
          accentColor: '#e2b24a',
          trouserColor: '#263957',
          shoeColor: '#694c38',
        },
        heldProp: 'bamboo_flute_sao',
      }
    case 'tay_dao_blacksmith':
      return {
        stature: 'tall',
        heightM: 1.69,
        bodyBuild: 'stocky',
        widthScale: 1.08,
        face: {
          skinTone: '#d4a079',
          irisColor: '#35241a',
          blushColor: '#d98474',
          expression: 'focused',
          facialHair: 'mustache',
        },
        hairStyle: 'cropped_neat',
        hairColor: '#272428',
        headgear: 'khan_cham_tay',
        headgearColor: '#293c5c',
        attire: {
          style: 'barista_linen_apron', // Heavy leather smithy apron over highland indigo shirt
          primaryColor: '#2c3f5e',
          secondaryColor: '#6b442a',
          accentColor: '#c4833d',
          trouserColor: '#222f46',
          shoeColor: '#423226',
        },
        heldProp: 'none',
      }
  }
}

export function createNaHangCraftArtisanGroup(
  options: NaHangCraftArtisanOptions,
): NaHangCraftArtisanResult {
  const seed = options.seed ?? 41
  const spec = getCraftArtisanSpec(options.role)
  const rig = buildGhibliCharacterRig(spec, {
    id: options.role,
    seed,
    dioramaScale: options.dioramaScale ?? DEFAULT_GHIBLI_DIORAMA_SCALE,
    seatedPose: options.role === 'tay_brocade_weaver' || options.role === 'tay_hat_then_singer',
    sharedUniforms: options.sharedUniforms,
  })

  const artisanExtraGeos: THREE.BufferGeometry[] = []
  const artisanExtraMats: THREE.MeshStandardMaterial[] = []
  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    artisanExtraGeos.push(g)
    return g
  }
  const regMat = (
    color: string,
    roughness = 0.82,
    metalness = 0.03,
    side: THREE.Side = THREE.FrontSide,
  ): THREE.MeshStandardMaterial => {
    const m = createGhibliGouacheMaterial({
      color,
      sharedUniforms: options.sharedUniforms,
      roughness: Math.max(0.76, roughness),
      metalness: Math.min(0.08, metalness),
      side,
    })
    enforceGhibliGouacheMaterial(m, options.sharedUniforms)
    artisanExtraMats.push(m)
    return m
  }

  // Weaver wooden brocade shuttle (`con thoi thổ cẩm`) held on right hand
  if (options.role === 'tay_brocade_weaver') {
    const shuttleGeo = regGeo(new THREE.ConeGeometry(0.022 * rig.heightM, 0.19 * rig.heightM, 8))
    shuttleGeo.rotateZ(Math.PI * 0.5)
    const shuttleMat = regMat('#a86438', 0.82, 0.03)
    const shuttleMesh = new THREE.Mesh(shuttleGeo, shuttleMat)
    shuttleMesh.position.set(-0.04 * rig.heightM, 0, 0.04 * rig.heightM)
    rig.propPivotR.add(shuttleMesh)
  }

  // Highland Blacksmith forged iron tongs + glowing `dao quắm` blank (left hand) & hammer (right hand)
  if (options.role === 'tay_dao_blacksmith') {
    const H = rig.heightM
    const ironMat = regMat('#363b42', 0.78, 0.06)
    const handleMat = regMat('#6d482d', 0.84, 0.02)
    const hotTipMat = createGhibliGouacheMaterial({
      color: '#e85b1a',
      emissive: '#ff6e1f',
      emissiveIntensity: 0.75,
      sharedUniforms: options.sharedUniforms,
      roughness: 0.78,
      metalness: 0.04,
    })
    enforceGhibliGouacheMaterial(hotTipMat, options.sharedUniforms)
    artisanExtraMats.push(hotTipMat)

    const tongsGroup = new THREE.Group()
    tongsGroup.name = 'forgedBlacksmithTongs'
    const jawGeo = regGeo(new THREE.CylinderGeometry(0.006 * H, 0.008 * H, 0.34 * H, 7))
    jawGeo.rotateX(Math.PI * 0.5)
    for (const sx of [-0.011, 0.011]) {
      const jaw = new THREE.Mesh(jawGeo, ironMat)
      jaw.position.set(sx * H, 0, 0.14 * H)
      jaw.rotation.y = sx > 0 ? -0.06 : 0.06
      tongsGroup.add(jaw)
    }
    const hotBlank = new THREE.Mesh(
      regGeo(new THREE.BoxGeometry(0.028 * H, 0.012 * H, 0.13 * H)),
      hotTipMat,
    )
    hotBlank.position.set(0, 0, 0.34 * H)
    tongsGroup.add(hotBlank)
    rig.propPivotL.add(tongsGroup)

    const hammerGroup = new THREE.Group()
    hammerGroup.name = 'blacksmithHandHammer'
    const haft = new THREE.Mesh(
      regGeo(new THREE.CylinderGeometry(0.008 * H, 0.01 * H, 0.24 * H, 7)),
      handleMat,
    )
    haft.rotation.x = Math.PI * 0.5
    haft.position.z = 0.09 * H
    const head = new THREE.Mesh(
      regGeo(new THREE.BoxGeometry(0.036 * H, 0.078 * H, 0.036 * H)),
      ironMat,
    )
    head.position.set(0, 0, 0.2 * H)
    hammerGroup.add(haft, head)
    rig.propPivotR.add(hammerGroup)
  }

  // `Đàn Tính` (Tày hollow gourd 3-string lute) + `Chùm Xóc Nhạc` brass ankle jingles
  let danTinhTasselPivot: THREE.Group | null = null
  let tasselSwayPitch = 0
  let tasselSwayRoll = 0
  if (options.role === 'tay_hat_then_singer') {
    const H = rig.heightM
    const gourdMat = regMat('#d79438', 0.78, 0.03)
    const soundboardMat = regMat('#e6cea2', 0.84, 0.02)
    const ironwoodMat = regMat('#422a1c', 0.84, 0.03)
    const pegWoodMat = regMat('#6e472b', 0.82, 0.03)
    const stringMat = regMat('#f2e7cc', 0.78, 0.04)
    const crimsonSilkMat = regMat('#c82c28', 0.84, 0.02, THREE.DoubleSide)
    const brassJingleMat = regMat('#cfa246', 0.78, 0.06)

    const danTinhGroup = new THREE.Group()
    danTinhGroup.name = 'danTinhLute'
    // Seated across right lap/lower chest, neck angled ~55° upward toward left shoulder
    const neckTiltZ = 0.96
    danTinhGroup.position.set(0.082 * H, 0.088 * H, 0.145 * H)
    danTinhGroup.rotation.set(0.05, 0.18, neckTiltZ)
    rig.spineGroup.add(danTinhGroup)

    // 1. Hollow dried bottle-gourd resonator (`~0.20m` diameter) with flat soundboard face
    const gourdR = 0.063 * H
    const gourdProfile = [
      new THREE.Vector2(0.0, -0.092 * H),
      new THREE.Vector2(gourdR * 0.56, -0.084 * H),
      new THREE.Vector2(gourdR * 0.92, -0.054 * H),
      new THREE.Vector2(gourdR, -0.014 * H),
      new THREE.Vector2(gourdR * 0.94, 0.028 * H),
    ]
    const gourdGeo = regGeo(new THREE.LatheGeometry(gourdProfile, 18))
    gourdGeo.rotateX(Math.PI * 0.5)
    const gourdMesh = new THREE.Mesh(gourdGeo, gourdMat)
    gourdMesh.castShadow = true
    danTinhGroup.add(gourdMesh)

    const faceZ = 0.0285 * H
    const faceGeo = regGeo(new THREE.CircleGeometry(gourdR * 0.94, 18))
    const faceMesh = new THREE.Mesh(faceGeo, soundboardMat)
    faceMesh.position.z = faceZ
    danTinhGroup.add(faceMesh)

    // Decorative soundhole rosette ring & hardwood bridge (`ngựa đàn`)
    const rosetteRing = new THREE.Mesh(
      regGeo(new THREE.TorusGeometry(gourdR * 0.24, 0.0024 * H, 6, 14)),
      ironwoodMat,
    )
    rosetteRing.position.set(0, 0.012 * H, faceZ + 0.0015 * H)
    danTinhGroup.add(rosetteRing)

    const bridgeMesh = new THREE.Mesh(
      regGeo(new THREE.BoxGeometry(0.032 * H, 0.006 * H, 0.009 * H)),
      ironwoodMat,
    )
    bridgeMesh.position.set(0, -0.022 * H, faceZ + 0.0045 * H)
    danTinhGroup.add(bridgeMesh)

    // 2. Slender `0.78m` dark ironwood neck (`cần đàn`) + curved scroll peghead + 3 tuning pegs
    const neckLen = 0.49 * H
    const neckGeo = regGeo(new THREE.CylinderGeometry(0.0085 * H, 0.0115 * H, neckLen, 10))
    const neckMesh = new THREE.Mesh(neckGeo, ironwoodMat)
    neckMesh.position.set(0, neckLen * 0.5 - 0.035 * H, 0.012 * H)
    neckMesh.castShadow = true
    danTinhGroup.add(neckMesh)

    const neckTopY = neckLen - 0.035 * H
    const scrollCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, neckTopY - 0.01 * H, 0.012 * H),
      new THREE.Vector3(0, neckTopY + 0.032 * H, 0.018 * H),
      new THREE.Vector3(0, neckTopY + 0.056 * H, 0.042 * H),
      new THREE.Vector3(0, neckTopY + 0.044 * H, 0.058 * H),
    ])
    const pegheadMesh = new THREE.Mesh(
      regGeo(new THREE.TubeGeometry(scrollCurve, 10, 0.0078 * H, 7, false)),
      ironwoodMat,
    )
    pegheadMesh.castShadow = true
    danTinhGroup.add(pegheadMesh)

    const pegGeo = regGeo(new THREE.CylinderGeometry(0.0026 * H, 0.0038 * H, 0.046 * H, 7))
    pegGeo.rotateZ(Math.PI * 0.5)
    const knobGeo = regGeo(new THREE.SphereGeometry(0.0052 * H, 7, 6))
    for (let p = 0; p < 3; p++) {
      const side = p === 1 ? -1 : 1
      const py = neckTopY - (0.048 - p * 0.022) * H
      const peg = new THREE.Mesh(pegGeo, pegWoodMat)
      peg.position.set(side * 0.021 * H, py, 0.013 * H)
      const knob = new THREE.Mesh(knobGeo, pegWoodMat)
      knob.position.set(side * 0.043 * H, py, 0.013 * H)
      danTinhGroup.add(peg, knob)
    }

    // 3. Three taut silk/nylon strings spanning bridge to pegbox
    const strLen = neckTopY - 0.018 * H - -0.022 * H
    const strGeo = regGeo(new THREE.CylinderGeometry(0.0011 * H, 0.0011 * H, strLen, 5))
    for (let s = -1; s <= 1; s++) {
      const strMesh = new THREE.Mesh(strGeo, stringMat)
      strMesh.position.set(s * 0.0065 * H, (neckTopY - 0.04 * H) * 0.5, faceZ + 0.008 * H)
      strMesh.rotation.x = -0.032
      danTinhGroup.add(strMesh)
    }

    // 4. Swaying crimson silk tassel (`quả tua đỏ`) hanging vertically from headstock
    const tasselMount = new THREE.Group()
    tasselMount.position.set(0, neckTopY + 0.042 * H, 0.054 * H)
    tasselMount.rotation.z = -neckTiltZ
    danTinhGroup.add(tasselMount)

    danTinhTasselPivot = new THREE.Group()
    danTinhTasselPivot.name = 'danTinhCrimsonTassel'
    tasselMount.add(danTinhTasselPivot)

    const cordMesh = new THREE.Mesh(
      regGeo(new THREE.CylinderGeometry(0.0018 * H, 0.0018 * H, 0.036 * H, 5)),
      crimsonSilkMat,
    )
    cordMesh.position.y = -0.018 * H
    const goldKnot = new THREE.Mesh(
      regGeo(new THREE.SphereGeometry(0.0085 * H, 8, 6)),
      brassJingleMat,
    )
    goldKnot.position.y = -0.038 * H
    const pomCap = new THREE.Mesh(
      regGeo(new THREE.SphereGeometry(0.013 * H, 8, 7)),
      crimsonSilkMat,
    )
    pomCap.position.y = -0.052 * H
    const fringeCone = new THREE.Mesh(
      regGeo(new THREE.ConeGeometry(0.021 * H, 0.095 * H, 9)),
      crimsonSilkMat,
    )
    fringeCone.position.y = -0.098 * H
    danTinhTasselPivot.add(cordMesh, goldKnot, pomCap, fringeCone)

    // 5. Brass `Chùm Xóc Nhạc` jingle ring + 3 tiny brass beads around right ankle
    const xocNhacGroup = new THREE.Group()
    xocNhacGroup.name = 'chumXocNhacAnkleRing'
    xocNhacGroup.position.set(0, 0.008 * H, 0.01 * H)
    const xocRingGeo = regGeo(new THREE.TorusGeometry(0.046 * H, 0.0062 * H, 7, 16))
    xocRingGeo.rotateX(Math.PI * 0.5)
    const xocRingMesh = new THREE.Mesh(xocRingGeo, brassJingleMat)
    xocNhacGroup.add(xocRingMesh)

    const beadGeo = regGeo(new THREE.SphereGeometry(0.0125 * H, 8, 7))
    for (let b = -1; b <= 1; b++) {
      const ang = b * 0.46
      const bead = new THREE.Mesh(beadGeo, brassJingleMat)
      bead.position.set(Math.sin(ang) * 0.051 * H, -0.002 * H, Math.cos(ang) * 0.051 * H)
      xocNhacGroup.add(bead)
    }
    const tieKnot = new THREE.Mesh(
      regGeo(new THREE.SphereGeometry(0.0085 * H, 6, 5)),
      crimsonSilkMat,
    )
    tieKnot.position.set(0.046 * H, 0.004 * H, 0)
    xocNhacGroup.add(tieKnot)
    rig.ankleR.add(xocNhacGroup)
  }

  const update = (rawDt: number, elapsed: number): void => {
    const dt = Math.max(0, Math.min(0.1, rawDt))
    const windDirX = options.sharedUniforms?.uWindDir.value.x ?? 0.82
    const windDirZ = options.sharedUniforms?.uWindDir.value.y ?? 0.57
    const windStrength = options.sharedUniforms?.uWindStrength.value ?? 0.36
    const gust = sampleTravelingWindGust(
      rig.root.position.x,
      rig.root.position.z,
      elapsed,
      windDirX,
      windDirZ,
      windStrength,
    )

    // Base blink & secondary cloth/tassel simulation
    animateGhibliCharacterWalkZeroGC(rig, {
      stridePhaseRad: 0,
      gaitBlend: 0,
      elapsedSec: elapsed,
      dt,
      gust,
    })

    const ph = elapsed * 2.2 + seed * 0.61
    if (options.role === 'tay_hat_then_singer') {
      // Hát Then – Đàn Tính: ~2.1 Hz Xóc Nhạc pulse, strumming right hand, luyến láy left hand!
      const xocAngle = elapsed * TWO_PI * 2.1 + seed * 0.37
      const xocPulse = Math.max(0, Math.sin(xocAngle))
      const strumWave = Math.sin(xocAngle)
      const pluckFlick = Math.sin(xocAngle * 2.0 + 0.4)
      const luyenLay = Math.sin(elapsed * 1.45 + seed * 0.53)
      const lyricSway = Math.sin(elapsed * 1.85 + seed * 0.29)

      // Expressive Hát Then singing spine sway & joyful head nod
      rig.spineGroup.rotation.x = 0.06 + Math.sin(xocAngle * 0.5) * 0.045
      rig.spineGroup.rotation.y = lyricSway * 0.11
      rig.spineGroup.rotation.z = Math.cos(elapsed * 1.35 + seed) * 0.055
      rig.headPivot.rotation.x = 0.05 - Math.sin(xocAngle) * 0.055
      rig.headPivot.rotation.y = 0.12 + luyenLay * 0.13
      rig.headPivot.rotation.z = lyricSway * 0.075

      // Right arm/hand strums & plucks rhythmically over the gourd soundboard
      rig.shoulderR.rotation.set(-0.64 + strumWave * 0.08, 0, -0.26 + strumWave * 0.05)
      rig.elbowR.rotation.x = -0.96 + pluckFlick * 0.14
      rig.handR.rotation.z = strumWave * 0.22
      rig.handR.rotation.x = pluckFlick * 0.16

      // Left arm/hand slides gracefully along the Đàn Tính neck (`luyến láy` phrasing)
      rig.shoulderL.rotation.set(-0.62 - luyenLay * 0.11, 0, 0.15 + luyenLay * 0.16)
      rig.elbowL.rotation.x = -0.88 + luyenLay * 0.18
      rig.handL.rotation.z = -0.18 + Math.sin(xocAngle * 2.0) * 0.08

      // Right knee/ankle taps ~2.1 Hz Chùm Xóc Nhạc pulse (strictly >= 0m clearance, zero ground clip!)
      rig.hipR.rotation.x = -Math.PI * 0.47 - xocPulse * 0.068
      rig.kneeR.rotation.x = Math.PI * 0.47 + xocPulse * 0.068
      rig.ankleR.rotation.x = -xocPulse * 0.17

      if (danTinhTasselPivot) {
        const targetPitch = gust * 0.24 + strumWave * 0.14 + Math.sin(elapsed * 3.8 + seed) * 0.08
        const targetRoll = -lyricSway * 0.18 + Math.cos(xocAngle) * 0.12 + gust * 0.12
        tasselSwayPitch = expDamp(tasselSwayPitch, targetPitch, 10.5, dt)
        tasselSwayRoll = expDamp(tasselSwayRoll, targetRoll, 10.5, dt)
        danTinhTasselPivot.rotation.x = tasselSwayPitch
        danTinhTasselPivot.rotation.z = tasselSwayRoll
      }
    } else if (options.role === 'tay_ruou_distiller') {
      // Rhythmic ladling into `chõ gỗ` still + periodic brow-wipe every ~6s
      const cycle = ph % (TWO_PI * 2)
      const wipingBrow = cycle > TWO_PI * 1.55
      rig.spineGroup.rotation.x = 0.14 + Math.sin(ph) * 0.07
      rig.spineGroup.rotation.y = Math.cos(ph * 0.5) * 0.14
      rig.shoulderR.rotation.x = -0.58 + Math.sin(ph) * 0.28
      rig.elbowR.rotation.x = -0.72 + Math.cos(ph) * 0.22
      if (wipingBrow) {
        const w = Math.sin(((cycle - TWO_PI * 1.55) / (TWO_PI * 0.45)) * Math.PI)
        rig.shoulderL.rotation.x = -1.35 * w
        rig.shoulderL.rotation.z = 0.28 * w
        rig.elbowL.rotation.x = -0.18 - 1.12 * w
        rig.headPivot.rotation.z = 0.08 * w
      }
    } else if (options.role === 'tay_brocade_weaver') {
      // Seated weaver passing wooden brocade shuttle left-to-right & pulling loom batten
      const pass = Math.sin(ph * 1.15)
      const battenPull = Math.max(0, Math.cos(ph * 1.15))
      rig.spineGroup.rotation.x = 0.1 + battenPull * 0.11
      rig.spineGroup.rotation.y = -pass * 0.14
      rig.shoulderL.rotation.x = -0.68 - battenPull * 0.18
      rig.shoulderL.rotation.z = 0.16 + pass * 0.22
      rig.elbowL.rotation.x = -0.82 + battenPull * 0.24
      rig.shoulderR.rotation.x = -0.68 - battenPull * 0.18
      rig.shoulderR.rotation.z = -0.16 + pass * 0.22
      rig.elbowR.rotation.x = -0.82 + battenPull * 0.24
      rig.headPivot.rotation.x = 0.22
      rig.headPivot.rotation.y = -pass * 0.16
    } else if (options.role === 'dao_ritual_drummer') {
      // Ceremonial drum strikes (right hand), bronze bell shakes (left hand), knees-bent ritual dance!
      const beat = Math.sin(ph * 2.1)
      const kneeBend = 0.16 + Math.abs(Math.sin(ph * 1.05)) * 0.22
      rig.hipL.rotation.x = -kneeBend * 0.52
      rig.hipR.rotation.x = -kneeBend * 0.52
      rig.kneeL.rotation.x = kneeBend
      rig.kneeR.rotation.x = kneeBend
      rig.ankleL.rotation.x = -kneeBend * 0.48
      rig.ankleR.rotation.x = -kneeBend * 0.48
      const minY = computeFootMinYRelHipZeroGC(rig, -kneeBend * 0.52, kneeBend, -kneeBend * 0.48)
      rig.pelvisGroup.position.y = -minY

      rig.spineGroup.rotation.y = Math.sin(ph * 1.05) * 0.18
      rig.shoulderR.rotation.x = -0.72 + beat * 0.44
      rig.elbowR.rotation.x = -0.78 - Math.max(0, -beat) * 0.34
      rig.shoulderL.rotation.x = -0.66 + Math.sin(ph * 4.2) * 0.22
      rig.elbowL.rotation.x = -0.86 + Math.cos(ph * 4.2) * 0.18
    } else if (options.role === 'shan_tea_roaster') {
      // Scooping and tossing Shan Tuyết tea leaves with both hands over the cast-iron wok
      const scoop = Math.sin(ph * 1.4)
      const toss = Math.max(0, Math.cos(ph * 1.4))
      rig.spineGroup.rotation.x = 0.18 - toss * 0.08
      rig.shoulderL.rotation.x = -0.68 - toss * 0.32
      rig.shoulderR.rotation.x = -0.68 - toss * 0.32
      rig.shoulderL.rotation.z = 0.18 - scoop * 0.14
      rig.shoulderR.rotation.z = -0.18 + scoop * 0.14
      rig.elbowL.rotation.x = -0.76 - toss * 0.26
      rig.elbowR.rotation.x = -0.76 - toss * 0.26
      rig.headPivot.rotation.x = 0.18
    } else if (options.role === 'buffalo_flute_child') {
      // Playing horizontal bamboo `sáo trúc` flute held to lips with gentle melodic sway
      const melody = Math.sin(elapsed * 1.65 + seed)
      rig.spineGroup.rotation.z = melody * 0.08
      rig.spineGroup.rotation.y = Math.cos(elapsed * 1.1 + seed) * 0.1
      rig.headPivot.rotation.z = melody * 0.09
      rig.headPivot.rotation.x = -0.05 + Math.sin(elapsed * 3.3) * 0.04
      rig.shoulderR.rotation.set(-0.84, 0, -0.24)
      rig.elbowR.rotation.x = -1.24
      rig.shoulderL.rotation.set(-0.78, 0, 0.32)
      rig.elbowL.rotation.x = -1.16
    } else if (options.role === 'tay_dao_blacksmith') {
      // Master blacksmith turning glowing billet with tongs (left hand) & shaping taps (right hand)
      const turn = Math.sin(ph * 0.95)
      const tap = Math.sin(ph * 1.9)
      rig.spineGroup.rotation.x = 0.16 + Math.max(0, tap) * 0.06
      rig.spineGroup.rotation.y = turn * 0.1
      rig.shoulderL.rotation.set(-0.72 + turn * 0.06, 0, 0.12)
      rig.elbowL.rotation.x = -0.68
      rig.handL.rotation.z = turn * 0.38
      rig.shoulderR.rotation.set(-0.66 + tap * 0.34, 0, -0.14)
      rig.elbowR.rotation.x = -0.84 - Math.max(0, -tap) * 0.28
      rig.headPivot.rotation.x = 0.18
      rig.headPivot.rotation.y = turn * 0.08
    }
  }

  return {
    group: rig.root,
    rig,
    nocturnalMaterials: rig.nocturnalMaterials,
    update,
    dispose: () => {
      for (let i = 0; i < artisanExtraGeos.length; i++) artisanExtraGeos[i].dispose()
      for (let i = 0; i < artisanExtraMats.length; i++) artisanExtraMats[i].dispose()
      artisanExtraGeos.length = 0
      artisanExtraMats.length = 0
      rig.dispose()
    },
  }
}

// ============================================================================
// 6. Articulated Scooter Rider (`createArticulatedScooterRiderGroup`)
// ============================================================================

export function createArticulatedScooterRiderGroup(
  options: ArticulatedScooterRiderOptions,
): ArticulatedScooterRiderResult {
  const seed = options.seed ?? 73
  const attireStyle: GhibliAttireStyle =
    options.headgear === 'khan_do_dao_turban'
      ? 'dao_do_ceremonial_tunic'
      : options.headgear === 'khan_cham_tay'
        ? 'tay_cham_indigo_tunic'
        : options.headgear === 'evn_hard_hat'
          ? 'evn_inspector_vest'
          : 'river_fisher_shirt'

  const rig = buildGhibliCharacterRig(
    {
      stature: 'average',
      heightM: 1.64,
      bodyBuild: 'athletic',
      widthScale: 1.0,
      face: {
        skinTone: '#dfa982',
        irisColor: '#35241a',
        blushColor: '#df8c80',
        expression: 'warm_smile',
      },
      hairStyle: options.headgear === 'khan_cham_tay' || options.headgear === 'khan_do_dao_turban'
        ? 'tay_chignon_bun'
        : 'short_parted',
      hairColor: '#252328',
      headgear: options.headgear,
      headgearColor:
        options.headgear === 'evn_hard_hat'
          ? '#eab63e'
          : options.headgear === 'khan_do_dao_turban'
            ? '#c82624'
            : options.headgear === 'khan_cham_tay'
              ? KAZUO_OGA_PALETTE.tayIndigo
              : '#d8c28a',
      attire: {
        style: attireStyle,
        primaryColor: options.shirtColor,
        secondaryColor: options.headgear === 'evn_hard_hat' ? '#d97634' : '#232d42',
        accentColor: '#e6d8b5',
        trouserColor: options.trouserColor ?? '#2a384f',
        shoeColor: '#4a3a2e',
      },
      heldProp: 'none',
    },
    {
      id: `scooter_rider_${seed}`,
      seed,
      dioramaScale: 1.0,
      seatedPose: true,
      sharedUniforms: options.sharedUniforms,
    },
  )

  // Seated scooter geometry: thighs forward onto saddle, knees bent onto footboard, arms reaching handlebars
  rig.hipL.rotation.set(-Math.PI * 0.42, 0.08, -0.06)
  rig.hipR.rotation.set(-Math.PI * 0.42, -0.08, 0.06)
  rig.kneeL.rotation.x = Math.PI * 0.46
  rig.kneeR.rotation.x = Math.PI * 0.46
  rig.ankleL.rotation.x = -0.06
  rig.ankleR.rotation.x = -0.06
  rig.shoulderL.rotation.set(-0.74, 0.08, -0.08)
  rig.shoulderR.rotation.set(-0.74, -0.08, 0.08)
  rig.elbowL.rotation.x = -0.52
  rig.elbowR.rotation.x = -0.52

  // Trailing wind-fluttering neck scarf (`scarfPivot`)
  const scarfPivot = new THREE.Group()
  scarfPivot.name = 'scarfPivot'
  scarfPivot.position.set(0, 0.28 * rig.heightM, -0.08 * rig.heightM)
  const scarfGeo = new THREE.PlaneGeometry(0.085 * rig.heightM, 0.34 * rig.heightM, 2, 6)
  const scarfMat = createGhibliGouacheMaterial({
    color: options.headgear === 'khan_do_dao_turban' ? '#cf2c28' : '#d96548',
    sharedUniforms: options.sharedUniforms,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  })
  const scarfTail = new THREE.Mesh(scarfGeo, scarfMat)
  scarfTail.position.set(0, -0.16 * rig.heightM, -0.04 * rig.heightM)
  scarfTail.rotation.x = 0.55
  scarfPivot.add(scarfTail)
  rig.spineGroup.add(scarfPivot)

  let dampedLean = 0
  let dampedScarfPitch = 0.45

  const update = (
    rawDt: number,
    elapsed: number,
    bankRad: number,
    speedMps: number,
    gust: number,
  ): void => {
    const dt = Math.max(0, Math.min(0.1, rawDt))
    dampedLean = expDamp(dampedLean, bankRad, 8.5, dt)

    rig.spineGroup.rotation.z = dampedLean * 0.68
    rig.spineGroup.rotation.x = 0.14 + Math.min(0.12, speedMps * 0.012)
    rig.headPivot.rotation.z = -dampedLean * 0.35
    rig.headPivot.rotation.y = -dampedLean * 0.42 + Math.sin(elapsed * 0.9 + seed) * 0.06

    const windLift = Math.min(1.15, 0.32 + speedMps * 0.085 + gust * 0.38)
    const flutter = Math.sin(elapsed * (7.5 + speedMps * 0.8) + seed) * (0.08 + gust * 0.1)
    dampedScarfPitch = expDamp(dampedScarfPitch, windLift + flutter, 12.0, dt)
    scarfPivot.rotation.x = dampedScarfPitch
    scarfPivot.rotation.z = -dampedLean * 0.8 + Math.cos(elapsed * 6.2 + seed) * 0.09

    if (rig.tunicHemBack) {
      rig.tunicHemBack.rotation.x = 0.25 + windLift * 0.35 + flutter * 0.4
    }
    if (rig.tasselL) rig.tasselL.rotation.x = windLift * 0.45 + flutter * 0.35
    if (rig.tasselR) rig.tasselR.rotation.x = windLift * 0.45 - flutter * 0.35

    const blink = sampleBlinkClosureZeroGC(elapsed, seed)
    rig.state.blinkAmount = expDamp(rig.state.blinkAmount, blink, 38.0, dt)
    const lidY = 0.16 + rig.state.blinkAmount * 0.92
    rig.eyelidL.scale.y = lidY
    rig.eyelidR.scale.y = lidY
  }

  return {
    group: rig.root,
    headPivot: rig.headPivot,
    spineGroup: rig.spineGroup,
    scarfPivot,
    update,
    dispose: () => {
      scarfGeo.dispose()
      scarfMat.dispose()
      rig.dispose()
    },
  }
}

// ============================================================================
// 7. 4-Angle Turntable Showcase (`createGhibliCharactersShowcaseGroup`)
// ============================================================================

export function createGhibliCharactersShowcaseGroup(
  sharedUniforms?: GhibliShaderUniforms,
): GhibliCharactersShowcaseResult {
  const tracker: CharacterResourceTracker = {
    geometries: [],
    materials: [],
    nocturnalMaterials: [],
    sharedUniforms,
  }

  const group = new THREE.Group()
  group.name = 'ghibli_tay_dao_characters_showcase'

  // 1. `sandstoneTerraceStage`: 7.6m x 5.8m sandstone-cobble & mossy terrace (`y = -2.2m .. 0.0m` skirt)
  const sandstoneTerraceStage = new THREE.Group()
  sandstoneTerraceStage.name = 'sandstoneTerraceStage'
  group.add(sandstoneTerraceStage)

  const cobbleMat = makeRigMat(tracker, KAZUO_OGA_PALETTE.sandstoneCobble, 0.88)
  const stoneSkirtMat = makeRigMat(tracker, KAZUO_OGA_PALETTE.riprapWarmGrey, 0.9)
  const mossTrimMat = makeRigMat(tracker, KAZUO_OGA_PALETTE.richMoss, 0.88)
  const timberMat = makeRigMat(tracker, KAZUO_OGA_PALETTE.darkStiltTimber, 0.86)
  const lanternGlowMat = makeRigMat(tracker, KAZUO_OGA_PALETTE.lanternAmber, 0.78, {
    emissive: KAZUO_OGA_PALETTE.lanternAmber,
    emissiveIntensity: 0.55,
    nocturnal: true,
  })

  // Battered foundation skirt (`y = -2.2m .. -0.08m`) + top sandstone deck (`y = -0.08m .. 0.00m`)
  const skirtShape = new THREE.Shape()
  const hw = 3.8
  const hd = 2.9
  skirtShape.moveTo(-hw, -hd)
  skirtShape.lineTo(hw, -hd)
  skirtShape.lineTo(hw, hd)
  skirtShape.lineTo(-hw, hd)
  skirtShape.closePath()

  const skirtGeo = trackGeo(
    tracker,
    new THREE.ExtrudeGeometry(skirtShape, {
      depth: 2.12,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.14,
      bevelSegments: 2,
    }),
  )
  skirtGeo.rotateX(Math.PI * 0.5)
  const skirtMesh = new THREE.Mesh(skirtGeo, stoneSkirtMat)
  skirtMesh.position.y = -0.08
  skirtMesh.receiveShadow = true
  sandstoneTerraceStage.add(skirtMesh)

  const deckMesh = new THREE.Mesh(
    trackGeo(tracker, new THREE.BoxGeometry(7.52, 0.08, 5.72)),
    cobbleMat,
  )
  deckMesh.position.y = -0.04
  deckMesh.receiveShadow = true
  sandstoneTerraceStage.add(deckMesh)

  // Mossy limestone border stones & warm courtyard bamboo lantern post
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * TWO_PI
    const curb = new THREE.Mesh(
      trackGeo(tracker, new THREE.DodecahedronGeometry(0.24, 1)),
      i % 2 === 0 ? mossTrimMat : stoneSkirtMat,
    )
    curb.scale.set(1.3, 0.42, 0.95)
    curb.position.set(Math.cos(ang) * 3.45, 0.03, Math.sin(ang) * 2.55)
    curb.receiveShadow = true
    sandstoneTerraceStage.add(curb)
  }

  const post = new THREE.Mesh(
    trackGeo(tracker, new THREE.CylinderGeometry(0.045, 0.055, 1.85, 8)),
    timberMat,
  )
  post.position.set(-3.15, 0.92, -2.05)
  post.castShadow = true
  sandstoneTerraceStage.add(post)
  const lantern = new THREE.Mesh(
    trackGeo(tracker, new THREE.CylinderGeometry(0.11, 0.09, 0.24, 10)),
    lanternGlowMat,
  )
  lantern.position.set(-3.15, 1.72, -1.92)
  sandstoneTerraceStage.add(lantern)

  // 2. `tayBrocadeWeaverHero` (Seated Tày brocade artisan on low ironwood bench)
  const tayBrocadeWeaverHero = new THREE.Group()
  tayBrocadeWeaverHero.name = 'tayBrocadeWeaverHero'
  tayBrocadeWeaverHero.position.set(-2.1, 0.005, 1.05)
  tayBrocadeWeaverHero.rotation.y = 0.38
  group.add(tayBrocadeWeaverHero)

  const weaver = createNaHangCraftArtisanGroup({
    role: 'tay_brocade_weaver',
    seed: 101,
    sharedUniforms,
  })
  tayBrocadeWeaverHero.add(weaver.group)

  const seatTopY =
    (weaver.rig.lowerLegLen + weaver.rig.ankleHeight * 0.65) * weaver.rig.dioramaScale
  const bench = new THREE.Mesh(
    trackGeo(tracker, new THREE.BoxGeometry(0.76, seatTopY, 0.38)),
    timberMat,
  )
  bench.position.set(0, seatTopY * 0.5, -0.18)
  bench.castShadow = true
  tayBrocadeWeaverHero.add(bench)

  // 3. `redDaoFestivalWomanHero` (Red Dao woman in scarlet `Khăn đỏ` turban, 18 pom-poms & 7 silver clasps)
  const redDaoFestivalWomanHero = new THREE.Group()
  redDaoFestivalWomanHero.name = 'redDaoFestivalWomanHero'
  redDaoFestivalWomanHero.position.set(0.05, 0.005, 1.35)
  redDaoFestivalWomanHero.rotation.y = -0.18
  group.add(redDaoFestivalWomanHero)

  const redDaoRig = buildGhibliCharacterRig(
    {
      stature: 'average',
      heightM: 1.61,
      bodyBuild: 'slender',
      widthScale: 0.99,
      face: {
        skinTone: '#e2b38c',
        irisColor: '#35241b',
        blushColor: '#e58c82',
        expression: 'cheerful',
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
    { id: 'red_dao_festival_woman', seed: 202, sharedUniforms },
  )
  redDaoFestivalWomanHero.add(redDaoRig.root)

  // 4. `daoRitualDrummerHero` (Ceremonial `Thầy Tào` master + carved ritual drum on stand)
  const daoRitualDrummerHero = new THREE.Group()
  daoRitualDrummerHero.name = 'daoRitualDrummerHero'
  daoRitualDrummerHero.position.set(-0.55, 0.005, -1.15)
  daoRitualDrummerHero.rotation.y = 0.22
  group.add(daoRitualDrummerHero)

  const drummer = createNaHangCraftArtisanGroup({
    role: 'dao_ritual_drummer',
    seed: 303,
    sharedUniforms,
  })
  daoRitualDrummerHero.add(drummer.group)

  const drumBody = new THREE.Mesh(
    trackGeo(tracker, new THREE.CylinderGeometry(0.32, 0.32, 0.42, 16)),
    makeRigMat(tracker, '#a8322a', 0.84),
  )
  drumBody.rotation.x = Math.PI * 0.36
  drumBody.position.set(0.24, 0.92, 0.62)
  drumBody.castShadow = true
  daoRitualDrummerHero.add(drumBody)
  const drumStand = new THREE.Mesh(
    trackGeo(tracker, new THREE.CylinderGeometry(0.05, 0.22, 0.86, 8)),
    timberMat,
  )
  drumStand.position.set(0.24, 0.43, 0.62)
  daoRitualDrummerHero.add(drumStand)

  // 5. `shanTeaHarvesterElderHero` (Tày tea elder with `Nón lá` & back `Gùi` basket of Shan Tuyết buds)
  const shanTeaHarvesterElderHero = new THREE.Group()
  shanTeaHarvesterElderHero.name = 'shanTeaHarvesterElderHero'
  shanTeaHarvesterElderHero.position.set(2.15, 0.005, 0.95)
  shanTeaHarvesterElderHero.rotation.y = -0.45
  group.add(shanTeaHarvesterElderHero)

  const teaElder = createNaHangCraftArtisanGroup({
    role: 'shan_tea_roaster',
    seed: 404,
    sharedUniforms,
  })
  shanTeaHarvesterElderHero.add(teaElder.group)

  // 6. `evnEngineerAndFluteChildPair` (EVN Dam Inspector + Highland Flute Child)
  const evnEngineerAndFluteChildPair = new THREE.Group()
  evnEngineerAndFluteChildPair.name = 'evnEngineerAndFluteChildPair'
  evnEngineerAndFluteChildPair.position.set(1.65, 0.005, -1.15)
  group.add(evnEngineerAndFluteChildPair)

  const evnRig = buildGhibliCharacterRig(
    {
      stature: 'tall',
      heightM: 1.75,
      bodyBuild: 'athletic',
      widthScale: 1.05,
      face: {
        skinTone: '#ddb18a',
        irisColor: '#36261b',
        blushColor: '#d98a7a',
        expression: 'warm_smile',
        glasses: 'safety_clear',
      },
      hairStyle: 'short_parted',
      hairColor: '#26242a',
      headgear: 'evn_hard_hat',
      headgearColor: '#efb83c',
      attire: {
        style: 'evn_inspector_vest',
        primaryColor: '#4c6885',
        secondaryColor: '#de6f35',
        accentColor: '#efe6c8',
        trouserColor: '#2f3d4f',
        shoeColor: '#42352c',
      },
      heldProp: 'dam_clipboard_gauge',
    },
    { id: 'evn_dam_inspector', seed: 505, sharedUniforms },
  )
  evnRig.root.position.set(-0.42, 0, -0.15)
  evnRig.root.rotation.y = -0.28
  evnEngineerAndFluteChildPair.add(evnRig.root)

  const fluteChild = createNaHangCraftArtisanGroup({
    role: 'buffalo_flute_child',
    seed: 606,
    sharedUniforms,
  })
  fluteChild.group.position.set(0.52, 0, 0.25)
  fluteChild.group.rotation.y = -0.35
  evnEngineerAndFluteChildPair.add(fluteChild.group)

  // 7. `proceduralTextileCanvasSuite`: Wooden textile rack displaying all 4 procedural `CanvasTexture`s
  const proceduralTextileCanvasSuite = new THREE.Group()
  proceduralTextileCanvasSuite.name = 'proceduralTextileCanvasSuite'
  proceduralTextileCanvasSuite.position.set(-2.65, 0, -0.75)
  proceduralTextileCanvasSuite.rotation.y = 0.42
  group.add(proceduralTextileCanvasSuite)

  const rackBar = new THREE.Mesh(
    trackGeo(tracker, new THREE.CylinderGeometry(0.03, 0.03, 1.35, 8)),
    timberMat,
  )
  rackBar.rotation.z = Math.PI * 0.5
  rackBar.position.y = 1.08
  proceduralTextileCanvasSuite.add(rackBar)

  const swatchTextures = [
    getRedDaoBrocadeTexture(),
    getTayIndigoWeaveTexture(),
    getRitualRobeTapestryTexture(),
    getWovenBambooGuiTexture(),
  ]
  for (let s = 0; s < 4; s++) {
    const swatch = new THREE.Mesh(
      trackGeo(tracker, new THREE.PlaneGeometry(0.24, 0.62)),
      makeRigMat(tracker, '#f5efe2', 0.84, {
        map: swatchTextures[s],
        side: THREE.DoubleSide,
      }),
    )
    swatch.position.set((s - 1.5) * 0.3, 0.74, 0)
    swatch.castShadow = true
    proceduralTextileCanvasSuite.add(swatch)
  }

  for (const px of [-0.62, 0.62]) {
    const leg = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.032, 0.04, 1.12, 8)),
      timberMat,
    )
    leg.position.set(px, 0.56, 0)
    proceduralTextileCanvasSuite.add(leg)
  }

  // Enforce matte Kazuo Oga gouache across the entire showcase stage
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material) {
      if (Array.isArray(obj.material)) {
        for (let i = 0; i < obj.material.length; i++) {
          enforceGhibliGouacheMaterial(obj.material[i], sharedUniforms)
        }
      } else {
        enforceGhibliGouacheMaterial(obj.material, sharedUniforms)
      }
    }
  })

  const allNocturnals = [
    ...tracker.nocturnalMaterials,
    ...weaver.nocturnalMaterials,
    ...redDaoRig.nocturnalMaterials,
    ...drummer.nocturnalMaterials,
    ...teaElder.nocturnalMaterials,
    ...evnRig.nocturnalMaterials,
    ...fluteChild.nocturnalMaterials,
  ]

  let daoWalkPhase = 0.55
  let evnWalkPhase = 2.1

  const update = (rawDt: number, elapsed: number): void => {
    const dt = Math.max(0, Math.min(0.1, rawDt))
    const gust = sampleTravelingWindGust(0, 0, elapsed, 0.82, 0.57, 0.38)

    weaver.update(dt, elapsed)
    drummer.update(dt, elapsed)
    teaElder.update(dt, elapsed)
    fluteChild.update(dt, elapsed)

    daoWalkPhase = (daoWalkPhase + dt * 4.2) % TWO_PI
    animateGhibliCharacterWalkZeroGC(redDaoRig, {
      stridePhaseRad: daoWalkPhase,
      gaitBlend: 0.82,
      elapsedSec: elapsed,
      dt,
      gust,
      gazeYawRad: Math.sin(elapsed * 0.7) * 0.14,
    })

    evnWalkPhase = (evnWalkPhase + dt * 1.4) % TWO_PI
    animateGhibliCharacterWalkZeroGC(evnRig, {
      stridePhaseRad: evnWalkPhase,
      gaitBlend: 0.15,
      elapsedSec: elapsed,
      dt,
      gust,
      gazeYawRad: 0.18 + Math.sin(elapsed * 0.6) * 0.12,
    })
  }

  // Prime animated joints so turntable static renders capture lively mid-craft & mid-stride poses
  update(1 / 30, 1.8)

  const namedNodes: Record<string, THREE.Object3D> = {
    sandstoneTerraceStage,
    tayBrocadeWeaverHero,
    redDaoFestivalWomanHero,
    daoRitualDrummerHero,
    shanTeaHarvesterElderHero,
    evnEngineerAndFluteChildPair,
    articulatedTwoJointLegGait: redDaoRig.pelvisGroup,
    splitAoChamSkirtAndSash: redDaoRig.tunicHemFront ?? redDaoRig.spineGroup,
    expressiveBlinkingGhibliHead: redDaoRig.headPivot,
    proceduralTextileCanvasSuite,
  }

  return {
    spec: GHIBLI_CHARACTERS_SHOWCASE_SPEC,
    group,
    namedNodes,
    nocturnalMaterials: allNocturnals,
    update,
    dispose: () => {
      weaver.dispose()
      redDaoRig.dispose()
      drummer.dispose()
      teaElder.dispose()
      evnRig.dispose()
      fluteChild.dispose()
      for (let i = 0; i < tracker.geometries.length; i++) tracker.geometries[i].dispose()
      for (let i = 0; i < tracker.materials.length; i++) tracker.materials[i].dispose()
      tracker.geometries.length = 0
      tracker.materials.length = 0
    },
  }
}
