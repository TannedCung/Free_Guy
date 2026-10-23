import * as THREE from 'three'
import {
  BELLOWS_GEAR_TEETH,
  CAM_GEAR_TEETH,
  CAM_WIPER_COUNT,
  CROWN_GEAR_TEETH,
  SAW_CRANK_RADIUS_M,
  SAW_PINION_TEETH,
  SAW_ROD_LENGTH_M,
  createNaHangCoupledMechanics,
  type NaHangCoupledMechanicsSnapshot,
} from '../CoupledMechanics'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import {
  createGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'

// ============================================================================
// Phase 3 & Coupled Mechanics ObjectSculptSpec (1:1 mapped to child nodes)
// ============================================================================

const WATERMILL_FORGE_REF_PHOTOS = [
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_01.jpg',
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_02.jpg',
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_03.jpg',
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_04.jpg',
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_05.jpg',
]

export const TAY_WATERMILL_FORGE_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'tay_watermill_and_forge',
  realWorldName:
    'Xưởng Cưa Nước & Lò Rèn Búa Máy Bản Tày–Dao Na Hang (Highland Overshot Watermill Sawmill & Blacksmith Trip-Hammer Forge)',
  boundsM: [11.8, 7.6, 8.8],
  topologyClasses: {
    batteredStonePlinthAndTailrace: 'lofted-embankment',
    gorgeHeadboxAndSluiceGate: 'articulated-truss',
    elevatedWoodenFlumeAndJet: 'swept-channel',
    overshotHardwoodBambooWheel: 'lathe-cylindrical',
    archedTailraceFootbridge: 'curved-ribbon',
    taySawmillAndForgeTimberHall: 'sloped-prism',
    meshedWoodenGearTrainAndShafts: 'instanced-repetition',
    verticalFrameSawAndLogCarriage: 'articulated-truss',
    doubleChamberLeatherBellows: 'articulated-truss',
    stoneCoalHearthAndChimney: 'sloped-prism',
    camHelveTripHammerAndAnvil: 'articulated-truss',
    blacksmithQuenchAndToolBench: 'lathe-cylindrical',
  },
  detailInventory: {
    batteredStonePlinthAndTailrace:
      'Deep battered mossy limestone plinth skirt (y = -4.60m .. +0.24m) with carved green-slate tailrace wheel-pit channel, gorge boulders, and stepped flagstone threshold for zero-gap hillside seating',
    gorgeHeadboxAndSluiceGate:
      'Mossy limestone gorge intake headbox pier, mortised ironwood sluice gate frame, forged-iron rack & spoked handwheel, and vertical sliding wooden sluiceGateLeaf lifting +0.00m .. +0.62m',
    elevatedWoodenFlumeAndJet:
      'Cross-braced timber trestle flume sloping monotonically onto the wheel crown with close-up wet_flume sheen, animated jade-and-foam water sheet, parabolic lip pour jet, and bucket splash droplets',
    overshotHardwoodBambooWheel:
      '3.2m-diameter overshot hardwood & braided-bamboo millwheel (width 0.95m, 20 angled water buckets) rotating around the continuous X-axis oak main shaft in strict hydraulic phase with the +Z flume pour',
    archedTailraceFootbridge:
      'Arched dressed-limestone voussoir & cambered hardwood plank footbridge spanning the tailrace stream at z = +2.65m with bamboo handrails and swaying corner lantern',
    taySawmillAndForgeTimberHall:
      'Two-bay Tày–Dao nhà sàn ironwood post-and-beam sawmill & open blacksmith hall with pegged collar-tie trusses, clay-tile roof, [C] hinged cutaway front roof flap, and strap-hinged wall shutters',
    meshedWoodenGearTrainAndShafts:
      'Continuous 8.57m horizontal oak main shaft on 5 pillow-block bearings driving real tooth-meshed wooden gears (24T drivers -> 10T saw pinion, 16T bellows gear, 18T cam gear, module m = 0.048m)',
    verticalFrameSawAndLogCarriage:
      'Exact 0.000m-pinned vertical slider-crank frame-saw with forged charcoal-iron toothed blade, ratchet timber log carriage, golden concentric growth-ring gỗ nghiến log, sawn lumber stack, and ochre sawdust puffs',
    doubleChamberLeatherBellows:
      'Tatara-inspired alternating double-chamber pleated leather & hardwood forge bellows driven by 180°-opposed crank pitmans feeding a forged-iron Y-tuyere into the coal hearth',
    stoneCoalHearthAndChimney:
      'Battered mountain-stone coal hearth & 6.3m chimney hood with Miyazaki gouache blackbody coal bed (#4a160c -> #e85618 -> #ffd875), warm hearthPointLight, and 14 rising ember motes',
    camHelveTripHammerAndAnvil:
      '4-wiper cam drum lifting an iron-banded hardwood helve trip-hammer onto a glowing hot iron billet atop a horned forged-iron anvil, bursting 28 ballistic gouache streak sparks on impact',
    blacksmithQuenchAndToolBench:
      'Hooped wooden water quench barrel (thùng tôi thép), hardwood workbench displaying forged anvil tongs, hand hammers, curved Tày dao quắm bush knives, and woven lump-charcoal basket',
  },
  unseenSidesNote:
    'All four sides (-X gorge stream bank & outboard shaft pier, -Z stone headbox & rear wainscot, +X open blacksmith bay, +Z footbridge & cutaway timber façade) and the complete interior roof truss & shaft bearing structure are sculpted in 3D above a solid battered stone skirt reaching y = -4.60m so orbit, street-level, and [C] cutaway cameras see zero hollow shells or floating gaps.',
  referencePhotos: WATERMILL_FORGE_REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 28, elevationDeg: 20, distanceScale: 1.48 },
}

// ============================================================================
// Public Options & Result Interfaces
// ============================================================================

export interface TayForgeArtisanSyncState {
  camShaftAngleRad: number
  wheelOmegaRadS: number
  hammerAngleRad: number
  hammerIsFreeFalling: boolean
  billetGlow01: number
  hearthGlow01: number
  anvilImpactVelocity: number
}

export interface TayWatermillForgeOptions {
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
  worldX?: number
  worldZ?: number
}

export interface TayWatermillForgeBuildResult extends HeroObjectBuildResult {
  readonly hearthPointLight: THREE.PointLight
  readonly forgeArtisanSync: Readonly<TayForgeArtisanSyncState>
  /** Updates all coupled shafts, gears, pinned saw linkage, bellows, hearth glow, cam hammer, sparks & cutaway shutters (zero GC!) */
  updateMechanics(dt: number, elapsed: number, snap: Readonly<NaHangCoupledMechanicsSnapshot>): void
  /** World-space focus helpers for presets (1: sluice & wheel, 2: cutaway sawmill gears, 3: trip-hammer & anvil close-up) */
  getFocusPose(
    view: 'sluice_wheel' | 'sawmill_cutaway' | 'forge_anvil_closeup',
    outTarget: THREE.Vector3,
    outCamPos: THREE.Vector3,
  ): void
  dispose(): void
}

// ============================================================================
// Mechanical Constants & Layout Coordinates
// ============================================================================

const GEAR_MODULE_M = 0.048
const MAIN_SHAFT_Y = 2.05
const MAIN_SHAFT_Z = -0.55

const WHEEL_CENTER_X = -3.55
const WHEEL_RADIUS_M = 1.6
const WHEEL_WIDTH_M = 0.95

const CROWN_PITCH_R = 0.5 * GEAR_MODULE_M * CROWN_GEAR_TEETH // 0.576m
const SAW_PITCH_R = 0.5 * GEAR_MODULE_M * SAW_PINION_TEETH // 0.240m
const BELLOWS_PITCH_R = 0.5 * GEAR_MODULE_M * BELLOWS_GEAR_TEETH // 0.384m
const CAM_PITCH_R = 0.5 * GEAR_MODULE_M * CAM_GEAR_TEETH // 0.432m

const SAW_SUBSHAFT_Y = MAIN_SHAFT_Y - (CROWN_PITCH_R + SAW_PITCH_R) // 1.234m
const BELLOWS_SUBSHAFT_Y = MAIN_SHAFT_Y - (CROWN_PITCH_R + BELLOWS_PITCH_R) // 1.090m
const CAM_SUBSHAFT_Y = MAIN_SHAFT_Y - (CROWN_PITCH_R + CAM_PITCH_R) // 1.042m

const SAW_GEAR_X = -1.82
const SAW_CRANK_X = -1.62
const SAW_CRANK_Z = 0.2
const SAW_LOG_X = -1.05
const SAW_BLADE_Z = 0.2

const BELLOWS_GEAR_X = 2.15
const BELLOWS_LEFT_X = 1.86
const BELLOWS_RIGHT_X = 2.44

const HEARTH_X = 3.35
const HEARTH_Z = -1.55

const CAM_GEAR_X = 3.18
const HAMMER_X = 3.55
const HAMMER_PIVOT_Y = 1.28
const HAMMER_PIVOT_Z = -1.15
const ANVIL_Z = 0.45
const HAMMER_HEAD_LOCAL_Z = ANVIL_Z - HAMMER_PIVOT_Z // +1.60m

const SPARK_COUNT = 28
const SAWDUST_COUNT = 14
const EMBER_MOTE_COUNT = 14
const SPLASH_DROP_COUNT = 10

// ============================================================================
// Zero-GC Module Scratch Objects & Gouache Blackbody Color Ramp
// ============================================================================

const _scratchDummy = new THREE.Object3D()
const _scratchDir = new THREE.Vector3()
const _scratchUp = new THREE.Vector3(0, 1, 0)
const _scratchQuat = new THREE.Quaternion()
const _scratchColor = new THREE.Color()

const _colCherryUmber = new THREE.Color('#4a160c')
const _colVermilion = new THREE.Color('#e85618')
const _colMarigold = new THREE.Color('#ffd875')
const _colCoalBaseCold = new THREE.Color('#5a2618')
const _colCoalBaseHot = new THREE.Color('#ffae4a')
const _colWetWoodDry = new THREE.Color('#6e4c31')
const _colWetWoodSoaked = new THREE.Color('#442e1d')
const _colSparkHot = new THREE.Color('#ffd875')
const _colSparkMid = new THREE.Color('#ffae38')
const _colSparkCool = new THREE.Color('#ff5912')

const _textureCache = new Map<string, THREE.Texture>()

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function sampleGouacheBlackbody(glow01: number, out: THREE.Color): THREE.Color {
  const u = clamp01((glow01 - 0.14) / 0.86)
  if (u < 0.5) {
    return out.copy(_colCherryUmber).lerp(_colVermilion, u * 2.0)
  }
  return out.copy(_colVermilion).lerp(_colMarigold, (u - 0.5) * 2.0)
}

// ============================================================================
// Procedural Hand-Painted Gouache CanvasTextures (SSR-Safe)
// ============================================================================

function makeSolidFallbackTexture(hex: string): THREE.DataTexture {
  const c = new THREE.Color(hex)
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ])
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function getCachedCanvasTexture(
  key: string,
  width: number,
  height: number,
  fallbackHex: string,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.Texture {
  const cached = _textureCache.get(key)
  if (cached) return cached
  if (typeof document === 'undefined') {
    const fb = makeSolidFallbackTexture(fallbackHex)
    _textureCache.set(key, fb)
    return fb
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fb = makeSolidFallbackTexture(fallbackHex)
    _textureCache.set(key, fb)
    return fb
  }
  draw(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  if (repeatX > 1 || repeatY > 1) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(repeatX, repeatY)
  }
  tex.needsUpdate = true
  _textureCache.set(key, tex)
  return tex
}

function getMossyLimestoneTexture(): THREE.Texture {
  return getCachedCanvasTexture(
    'tay_mill_mossy_stone_v1',
    256,
    256,
    '#948e80',
    (ctx, w, h) => {
      ctx.fillStyle = '#666258'
      ctx.fillRect(0, 0, w, h)
      const rng = mulberry32(7103)
      const rows = 7
      const rowH = h / rows
      for (let r = 0; r < rows; r++) {
        let x = (r % 2) * -22
        while (x < w) {
          const bw = 30 + rng() * 34
          const tone = rng()
          ctx.fillStyle = tone > 0.64 ? '#b3aa96' : tone > 0.3 ? '#8e887a' : '#73787e'
          ctx.beginPath()
          ctx.roundRect(x + 2, r * rowH + 2, bw - 4, rowH - 4, 5)
          ctx.fill()
          if (rng() > 0.56) {
            ctx.fillStyle = 'rgba(79, 121, 66, 0.34)'
            ctx.fillRect(x + 4, r * rowH + rowH - 8, bw - 8, 5)
          }
          x += bw
        }
      }
    },
    4,
    2,
  )
}

function getDressedTimberGrainTexture(): THREE.Texture {
  return getCachedCanvasTexture(
    'tay_mill_timber_grain_v1',
    256,
    256,
    '#7c5437',
    (ctx, w, h) => {
      ctx.fillStyle = '#7a5236'
      ctx.fillRect(0, 0, w, h)
      const rng = mulberry32(7209)
      const planks = 6
      const pw = w / planks
      for (let p = 0; p < planks; p++) {
        const shade = rng()
        ctx.fillStyle = shade > 0.6 ? '#895e3f' : shade > 0.25 ? '#785035' : '#68442c'
        ctx.fillRect(p * pw + 1, 0, pw - 2, h)
        ctx.fillStyle = 'rgba(45, 27, 16, 0.38)'
        ctx.fillRect(p * pw, 0, 2, h)
        for (let g = 0; g < 14; g++) {
          const gx = p * pw + 4 + rng() * (pw - 8)
          ctx.strokeStyle = rng() > 0.5 ? 'rgba(168,122,82,0.22)' : 'rgba(54,33,19,0.24)'
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.moveTo(gx, 0)
          ctx.bezierCurveTo(gx + 3, h * 0.33, gx - 3, h * 0.66, gx + 1, h)
          ctx.stroke()
        }
      }
    },
    2,
    2,
  )
}

function getGoldenLogEndGrainTexture(): THREE.Texture {
  return getCachedCanvasTexture('tay_mill_log_endgrain_v1', 256, 256, '#d8b47c', (ctx, w, h) => {
    const cx = w * 0.5
    const cy = h * 0.5
    ctx.fillStyle = '#6c492e'
    ctx.fillRect(0, 0, w, h)

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.48)
    grad.addColorStop(0.0, '#8d5b34')
    grad.addColorStop(0.18, '#c79759')
    grad.addColorStop(0.68, '#d8b47c')
    grad.addColorStop(0.92, '#e6cb99')
    grad.addColorStop(1.0, '#6a462b')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(cx, cy, w * 0.48, 0, Math.PI * 2)
    ctx.fill()

    // Concentric annual growth rings
    for (let r = 10; r < w * 0.46; r += 7.5) {
      ctx.strokeStyle = r % 15 < 7.5 ? 'rgba(122, 78, 40, 0.46)' : 'rgba(156, 106, 58, 0.30)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      for (let a = 0; a <= 48; a++) {
        const ang = (a / 48) * Math.PI * 2
        const wobble = Math.sin(ang * 3 + r * 0.12) * 1.8 + Math.cos(ang * 5) * 1.1
        const px = cx + Math.cos(ang) * (r + wobble)
        const py = cy + Math.sin(ang) * (r + wobble)
        if (a === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.stroke()
    }

    // Subtle radial heartwood checks
    ctx.strokeStyle = 'rgba(78, 46, 22, 0.55)'
    ctx.lineWidth = 2.0
    for (const checkAng of [0.42, 2.35, 4.48]) {
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(checkAng) * 5, cy + Math.sin(checkAng) * 5)
      ctx.lineTo(cx + Math.cos(checkAng) * (w * 0.34), cy + Math.sin(checkAng) * (h * 0.34))
      ctx.stroke()
    }
  })
}

function getCoalEmberBedTexture(): THREE.Texture {
  return getCachedCanvasTexture('tay_forge_coal_bed_v1', 256, 256, '#d9541a', (ctx, w, h) => {
    const cx = w * 0.5
    const cy = h * 0.5
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, w * 0.52)
    grad.addColorStop(0.0, '#fff2ad')
    grad.addColorStop(0.38, '#ff8d2b')
    grad.addColorStop(0.76, '#a83214')
    grad.addColorStop(1.0, '#2e221f')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)

    const rng = mulberry32(7331)
    for (let i = 0; i < 54; i++) {
      const x = rng() * w
      const y = rng() * h
      const dist01 = Math.hypot(x - cx, y - cy) / (w * 0.5)
      ctx.fillStyle =
        dist01 < 0.42 && rng() > 0.35
          ? 'rgba(255, 232, 138, 0.62)'
          : 'rgba(42, 30, 27, 0.64)'
      ctx.beginPath()
      ctx.roundRect(x - 6, y - 5, 10 + rng() * 12, 8 + rng() * 10, 3)
      ctx.fill()
    }
  })
}

function getWorkshopSignboardTexture(): THREE.Texture {
  return getCachedCanvasTexture('tay_mill_forge_sign_v1', 512, 128, '#543824', (ctx, w, h) => {
    ctx.fillStyle = '#4a3120'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#c89b54'
    ctx.lineWidth = 5
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.strokeStyle = '#a83c2c'
    ctx.lineWidth = 2.5
    ctx.strokeRect(15, 15, w - 30, h - 30)

    ctx.fillStyle = '#f3e7cf'
    ctx.font = 'bold 31px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('CƯA NƯỚC & LÒ RÈN BẢN TÀY', w * 0.5, h * 0.52)
  })
}

// ============================================================================
// Miyazaki Close-Up Craft Materials (Gouache + Wet Flume + Forged Charcoal Iron)
// ============================================================================

interface MillForgeMaterials {
  mossyStone: THREE.MeshStandardMaterial
  greenSlate: THREE.MeshStandardMaterial
  cobbleFloor: THREE.MeshStandardMaterial
  ironwoodDark: THREE.MeshStandardMaterial
  warmTimber: THREE.MeshStandardMaterial
  goldenPlankWood: THREE.MeshStandardMaterial
  logBark: THREE.MeshStandardMaterial
  logEndGrain: THREE.MeshStandardMaterial
  cogHardwood: THREE.MeshStandardMaterial
  bambooCulm: THREE.MeshStandardMaterial
  clayTileUpper: THREE.MeshStandardMaterial
  clayTileWeathered: THREE.MeshStandardMaterial
  wetFlumeWood: THREE.MeshStandardMaterial
  flumeJadeWater: THREE.MeshStandardMaterial
  waterFoamCream: THREE.MeshStandardMaterial
  forgedIron: THREE.MeshStandardMaterial
  forgedIronWornEdge: THREE.MeshStandardMaterial
  oiledLeather: THREE.MeshStandardMaterial
  leatherPleatDark: THREE.MeshStandardMaterial
  hearthBrick: THREE.MeshStandardMaterial
  sootCharcoal: THREE.MeshStandardMaterial
  coalBedEmbers: THREE.MeshStandardMaterial
  hotBillet: THREE.MeshStandardMaterial
  forgeSpark: THREE.MeshStandardMaterial
  emberMote: THREE.MeshStandardMaterial
  sawdustOchre: THREE.MeshStandardMaterial
  signboardFace: THREE.MeshStandardMaterial
  amberLantern: THREE.MeshStandardMaterial
  nocturnalMaterials: THREE.MeshStandardMaterial[]
}

function createMillForgeMaterials(sharedUniforms?: GhibliShaderUniforms): MillForgeMaterials {
  const gouache = (
    color: string,
    roughness = 0.85,
    extra: Partial<Parameters<typeof createGhibliGouacheMaterial>[0]> = {},
  ): THREE.MeshStandardMaterial =>
    createGhibliGouacheMaterial({
      color,
      roughness: Math.max(0.76, roughness),
      metalness: Math.min(0.06, extra.metalness ?? 0.02),
      sharedUniforms,
      ...extra,
    })

  // Section 5.2: Controlled wet-surface sheen coupled live to flumeFlowAtWheel01
  const wetFlumeWood = createGhibliGouacheMaterial({
    color: '#4c3422',
    roughness: 0.34,
    metalness: 0.04,
    allowSmoothSpecular: true,
    sharedUniforms,
    map: getDressedTimberGrainTexture(),
    name: 'tayMillWetFlumeWood',
  })
  wetFlumeWood.userData.ghibliCraftMaterial = 'wet_flume'

  // Section 5.3: Hand-forged charcoal iron (matte soot-slate, never mirror chrome)
  const forgedIron = createGhibliGouacheMaterial({
    color: '#343941',
    roughness: 0.56,
    metalness: 0.18,
    allowSmoothSpecular: true,
    sharedUniforms,
    brushScale: 0.9,
    brushStrength: 0.07,
    name: 'tayForgeCharcoalIron',
  })
  forgedIron.userData.ghibliCraftMaterial = 'forged_iron'

  const forgedIronWornEdge = createGhibliGouacheMaterial({
    color: '#737b86',
    roughness: 0.52,
    metalness: 0.2,
    allowSmoothSpecular: true,
    sharedUniforms,
    name: 'tayForgeWornIronFace',
  })
  forgedIronWornEdge.userData.ghibliCraftMaterial = 'forged_iron'

  // Section 5.4: Gouache blackbody coal bed, hot billet & ballistic streak sparks
  const coalBedEmbers = gouache('#d9541a', 0.86, {
    map: getCoalEmberBedTexture(),
    emissive: '#e85618',
    emissiveIntensity: 1.45,
    name: 'tayForgeCoalBedEmbers',
  })

  const hotBillet = gouache('#eb6820', 0.78, {
    emissive: '#ff8a24',
    emissiveIntensity: 1.65,
    name: 'tayForgeHotBillet',
  })

  const forgeSpark = gouache('#ffd875', 0.76, {
    emissive: '#ff9429',
    emissiveIntensity: 2.15,
    name: 'tayForgeBallisticSpark',
  })

  const emberMote = gouache('#ffb347', 0.8, {
    emissive: '#ff6e1a',
    emissiveIntensity: 1.75,
    name: 'tayForgeEmberMote',
  })

  // Nocturnal workshop lanterns (registered in nocturnalMaterials so SkyAndLighting dims by day)
  const amberLantern = gouache(KAZUO_OGA_PALETTE.lanternAmber, 0.78, {
    emissive: '#ffad3b',
    emissiveIntensity: 1.22,
    name: 'tayMillForgeAmberLantern',
  })

  return {
    mossyStone: gouache(KAZUO_OGA_PALETTE.buffLimestone, 0.9, {
      map: getMossyLimestoneTexture(),
      brushScale: 0.65,
    }),
    greenSlate: gouache(KAZUO_OGA_PALETTE.slateIndigo, 0.85),
    cobbleFloor: gouache(KAZUO_OGA_PALETTE.sandstoneCobble, 0.91, { brushScale: 0.78 }),
    ironwoodDark: gouache(KAZUO_OGA_PALETTE.darkStiltTimber, 0.86),
    warmTimber: gouache(KAZUO_OGA_PALETTE.warmTimber, 0.83, {
      map: getDressedTimberGrainTexture(),
    }),
    goldenPlankWood: gouache('#c89d66', 0.82, {
      map: getDressedTimberGrainTexture(),
    }),
    logBark: gouache('#593d28', 0.9),
    logEndGrain: gouache('#ffffff', 0.82, {
      map: getGoldenLogEndGrainTexture(),
    }),
    cogHardwood: gouache('#9e7147', 0.81),
    bambooCulm: gouache(KAZUO_OGA_PALETTE.agedBamboo, 0.81),
    clayTileUpper: gouache(KAZUO_OGA_PALETTE.terracottaRoof, 0.87, { side: THREE.DoubleSide }),
    clayTileWeathered: gouache(KAZUO_OGA_PALETTE.weatheredClayTile, 0.89, {
      side: THREE.DoubleSide,
    }),
    wetFlumeWood,
    flumeJadeWater: gouache(KAZUO_OGA_PALETTE.waterShallowJade, 0.76, {
      transparent: true,
      opacity: 0.84,
    }),
    waterFoamCream: gouache(KAZUO_OGA_PALETTE.foamCream, 0.82, {
      transparent: true,
      opacity: 0.88,
    }),
    forgedIron,
    forgedIronWornEdge,
    oiledLeather: gouache('#613f29', 0.82),
    leatherPleatDark: gouache('#452c1d', 0.86),
    hearthBrick: gouache('#8f4c38', 0.9, { brushScale: 0.84 }),
    sootCharcoal: gouache('#2e2a28', 0.93),
    coalBedEmbers,
    hotBillet,
    forgeSpark,
    emberMote,
    sawdustOchre: gouache('#cfa45e', 0.9, { terminatorWarmth: 0.24 }),
    signboardFace: gouache('#ffffff', 0.84, { map: getWorkshopSignboardTexture() }),
    amberLantern,
    nocturnalMaterials: [amberLantern],
  }
}

// ============================================================================
// Shared Structural & Mechanical Geometry Builders
// ============================================================================

function createLoftedBatteredEmbankmentGeometry(
  topW: number,
  topD: number,
  botW: number,
  botD: number,
  yBot: number,
  yTop: number,
): THREE.BufferGeometry {
  const tw = topW * 0.5
  const td = topD * 0.5
  const bw = botW * 0.5
  const bd = botD * 0.5
  const pts = [
    [-bw, yBot, bd],
    [bw, yBot, bd],
    [bw, yBot, -bd],
    [-bw, yBot, -bd],
    [-tw, yTop, td],
    [tw, yTop, td],
    [tw, yTop, -td],
    [-tw, yTop, -td],
  ]
  const quads = [
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
    [4, 5, 6, 7],
  ]
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  let vBase = 0
  for (let q = 0; q < quads.length; q++) {
    const [a, b, c, d] = quads[q]
    for (const idx of [a, b, c, d]) {
      positions.push(pts[idx][0], pts[idx][1], pts[idx][2])
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1)
    indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3)
    vBase += 4
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds a traditional timber-and-forged-iron pillow-block shaft bearing (`gối đỡ trục`)
 * anchored down to `anchorFloorY` so ZERO axles ever float in mid-air.
 */
function buildPillowBlockBearing(
  x: number,
  shaftY: number,
  shaftZ: number,
  anchorFloorY: number,
  mats: MillForgeMaterials,
  alongZShaft = false,
): THREE.Group {
  const grp = new THREE.Group()
  grp.position.set(x, 0, shaftZ)

  const stanchionH = Math.max(0.16, shaftY - 0.11 - anchorFloorY)
  const stanchion = new THREE.Mesh(
    new THREE.BoxGeometry(alongZShaft ? 0.28 : 0.2, stanchionH, alongZShaft ? 0.18 : 0.3),
    mats.ironwoodDark,
  )
  stanchion.position.y = anchorFloorY + stanchionH * 0.5
  stanchion.castShadow = true
  stanchion.receiveShadow = true
  grp.add(stanchion)

  // Stone sole plate at floor
  const sole = new THREE.Mesh(
    new THREE.BoxGeometry(alongZShaft ? 0.36 : 0.26, 0.08, alongZShaft ? 0.24 : 0.38),
    mats.greenSlate,
  )
  sole.position.y = anchorFloorY + 0.04
  grp.add(sole)

  // Lower hardwood bearing saddle + forged-iron cap strap & bolts
  const saddle = new THREE.Mesh(
    new THREE.BoxGeometry(alongZShaft ? 0.32 : 0.22, 0.14, alongZShaft ? 0.2 : 0.34),
    mats.warmTimber,
  )
  saddle.position.y = shaftY - 0.05
  saddle.castShadow = true
  grp.add(saddle)

  const ironCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.105, alongZShaft ? 0.14 : 0.16, 12, 1, false, 0, Math.PI),
    mats.forgedIron,
  )
  if (alongZShaft) {
    ironCap.rotation.x = Math.PI * 0.5
    ironCap.rotation.y = Math.PI * 0.5
  } else {
    ironCap.rotation.z = Math.PI * 0.5
  }
  ironCap.position.y = shaftY
  grp.add(ironCap)

  return grp
}

/**
 * Sculpts a wooden mortise-cog spur gear rotating around the local `X` axis.
 * Tooth `j` sits at `(y = R * cos(j * 2π/N), z = R * sin(j * 2π/N))`, guaranteeing exact
 * tooth-space interleaving for `θ_driven = -(N1/N2)*θ0 + π/N2` when `N1` is even.
 */
function buildWoodenSpurGear(
  teeth: number,
  moduleM: number,
  faceWidth: number,
  mats: MillForgeMaterials,
): THREE.Group {
  const gear = new THREE.Group()
  const pitchR = 0.5 * moduleM * teeth
  const rootR = pitchR - 1.12 * moduleM
  const rimInnerR = Math.max(0.085, rootR - 0.068)

  // Outer hardwood felloe rim cylinder
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(rootR, rootR, faceWidth, Math.max(18, teeth)),
    mats.warmTimber,
  )
  rim.rotation.z = Math.PI * 0.5
  rim.castShadow = true
  gear.add(rim)

  // Forged-iron hub collar
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, faceWidth + 0.04, 12),
    mats.forgedIron,
  )
  hub.rotation.z = Math.PI * 0.5
  gear.add(hub)

  // 4 mortised hardwood cross-arms
  const armSpan = Math.max(0.12, rootR * 1.88)
  for (let a = 0; a < 2; a++) {
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(faceWidth * 0.72, armSpan, 0.068),
      mats.ironwoodDark,
    )
    arm.rotation.x = a * Math.PI * 0.5
    gear.add(arm)
  }

  // Iron reinforcing sidecheek ring
  if (rimInnerR > 0.12) {
    for (const sx of [-1, 1]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry((rootR + rimInnerR) * 0.5, 0.012, 6, 20),
        mats.forgedIron,
      )
      ring.rotation.y = Math.PI * 0.5
      ring.position.x = sx * (faceWidth * 0.5 + 0.005)
      gear.add(ring)
    }
  }

  // Individually pegged hardwood cogs (trapezoidal radial tooth profile)
  const toothHeight = 2.05 * moduleM
  const toothThick = 0.44 * Math.PI * moduleM
  const cogGeo = new THREE.BoxGeometry(faceWidth * 0.88, toothHeight, toothThick)
  const tipWearGeo = new THREE.BoxGeometry(faceWidth * 0.86, 0.014, toothThick * 0.76)

  for (let j = 0; j < teeth; j++) {
    const psi = (j / teeth) * Math.PI * 2
    const rCenter = rootR + toothHeight * 0.42
    const cogPivot = new THREE.Group()
    cogPivot.rotation.x = psi

    const cog = new THREE.Mesh(cogGeo, mats.cogHardwood)
    cog.position.set(0, rCenter, 0)
    cog.castShadow = true
    cogPivot.add(cog)

    const tip = new THREE.Mesh(tipWearGeo, mats.goldenPlankWood)
    tip.position.set(0, rootR + toothHeight * 0.86, 0)
    cogPivot.add(tip)

    gear.add(cogPivot)
  }

  return gear
}

function buildBambooLanternNode(mats: MillForgeMaterials, scale = 1.0): THREE.Group {
  const pivot = new THREE.Group()
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6), mats.forgedIron)
  cord.position.y = -0.11 * scale
  cord.scale.setScalar(scale)
  pivot.add(cord)

  const capTop = new THREE.Mesh(new THREE.ConeGeometry(0.14 * scale, 0.08 * scale, 8), mats.forgedIron)
  capTop.position.y = -0.22 * scale
  pivot.add(capTop)

  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088 * scale, 0.078 * scale, 0.21 * scale, 10),
    mats.amberLantern,
  )
  core.position.y = -0.34 * scale
  pivot.add(core)

  const botRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085 * scale, 0.068 * scale, 0.04 * scale, 8),
    mats.ironwoodDark,
  )
  botRing.position.y = -0.46 * scale
  pivot.add(botRing)

  return pivot
}

// ============================================================================
// Sub-Assembly 1: Deep Battered Stone Plinth Skirt, Tailrace & Gorge Boulders
// ============================================================================

interface TailraceAnimRefs {
  boilPuffs: THREE.Mesh[]
  tailraceStream: THREE.Mesh
}

function buildBatteredStonePlinthAndTailrace(
  mats: MillForgeMaterials,
  rng: () => number,
): { group: THREE.Group; anim: TailraceAnimRefs } {
  const group = new THREE.Group()
  group.name = 'batteredStonePlinthAndTailrace'

  // Solid deep battered stone-and-moss skirt down to y = -4.60m (ZERO hillside gaps)
  const mainSkirt = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(11.5, 8.4, 13.2, 10.1, -4.6, 0.02),
    mats.mossyStone,
  )
  mainSkirt.castShadow = true
  mainSkirt.receiveShadow = true
  group.add(mainSkirt)

  // Raised East/Center Workshop Terrace Plinth (x = -2.62 .. +5.65, z = -3.35 .. +2.85, y = 0.02 .. 0.24)
  const workshopPad = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(8.26, 6.2, 8.48, 6.42, 0.01, 0.24),
    mats.mossyStone,
  )
  workshopPad.position.set(1.52, 0, -0.25)
  workshopPad.castShadow = true
  workshopPad.receiveShadow = true
  group.add(workshopPad)

  // Sawmill seasoned plank floor (x = -2.56 .. +1.58, z = -3.12 .. +2.54)
  const sawmillFloor = new THREE.Mesh(new THREE.BoxGeometry(4.14, 0.045, 5.66), mats.warmTimber)
  sawmillFloor.position.set(-0.49, 0.245, -0.29)
  sawmillFloor.receiveShadow = true
  group.add(sawmillFloor)

  // Forge fireproof sandstone & slate cobble floor (x = +1.58 .. +5.54, z = -3.05 .. +2.54)
  const forgeFloor = new THREE.Mesh(new THREE.BoxGeometry(3.96, 0.045, 5.58), mats.cobbleFloor)
  forgeFloor.position.set(3.56, 0.245, -0.25)
  forgeFloor.receiveShadow = true
  group.add(forgeFloor)

  // Stepped green-slate front courtyard apron & stairs
  for (let s = 0; s < 2; s++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.1, 0.44),
      s === 0 ? mats.greenSlate : mats.mossyStone,
    )
    step.position.set(1.2, 0.17 - s * 0.09, 3.02 + s * 0.4)
    step.receiveShadow = true
    group.add(step)
  }

  // Carved stone tailrace channel walls flanking x = -3.55m (z = -3.95 .. +4.20)
  const westBankWall = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(1.18, 8.2, 1.45, 8.45, 0.01, 0.36),
    mats.mossyStone,
  )
  westBankWall.position.set(-5.05, 0, 0.1)
  westBankWall.castShadow = true
  westBankWall.receiveShadow = true
  group.add(westBankWall)

  const wheelPitEastCheek = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 8.1), mats.greenSlate)
  wheelPitEastCheek.position.set(-2.72, 0.22, 0.1)
  wheelPitEastCheek.receiveShadow = true
  group.add(wheelPitEastCheek)

  const tailraceBed = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.04, 8.15), mats.greenSlate)
  tailraceBed.position.set(WHEEL_CENTER_X, 0.03, 0.1)
  tailraceBed.receiveShadow = true
  group.add(tailraceBed)

  const tailraceStream = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 0.12, 8.05),
    mats.flumeJadeWater,
  )
  tailraceStream.position.set(WHEEL_CENTER_X, 0.12, 0.12)
  group.add(tailraceStream)

  // Painterly tailrace whitewater boil puffs below the overshot wheel
  const boilPuffs: THREE.Mesh[] = []
  const boilGeo = new THREE.IcosahedronGeometry(0.18, 1)
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(boilGeo, mats.waterFoamCream)
    puff.position.set(
      WHEEL_CENTER_X + (i % 2 === 0 ? -0.24 : 0.24) + (rng() - 0.5) * 0.14,
      0.2,
      -0.35 + i * 0.32,
    )
    puff.scale.set(1.25, 0.42, 1.15)
    group.add(puff)
    boilPuffs.push(puff)
  }

  // Mossy gorge limestone boulders nested along the west bank & tailrace mouth
  const boulderSpecs: [number, number, number, number, number][] = [
    [-5.18, 0.48, -2.55, 0.56, 0.72],
    [-4.88, 0.38, -1.42, 0.42, 0.68],
    [-5.25, 0.42, 0.95, 0.48, 0.74],
    [-4.72, 0.3, 3.68, 0.38, 0.66],
    [-2.42, 0.32, 3.74, 0.36, 0.65],
  ]
  for (const [bx, by, bz, r, sy] of boulderSpecs) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mats.mossyStone)
    rock.position.set(bx, by, bz)
    rock.scale.set(1.15, sy, 0.96)
    rock.rotation.set(rng() * 0.5, rng() * 3.1, rng() * 0.4)
    rock.castShadow = true
    rock.receiveShadow = true
    group.add(rock)
  }

  return { group, anim: { boilPuffs, tailraceStream } }
}

// ============================================================================
// Sub-Assembly 2 & 3: Gorge Headbox, Sluice Gate & Elevated Wet Flume + Jet
// ============================================================================

interface SluiceAndFlumeRefs {
  sluiceGateLeaf: THREE.Group
  sluiceGateBaseY: number
  sluiceHandwheel: THREE.Group
  flumeWaterSheet: THREE.Mesh
  flumeFoamRibbon: THREE.Mesh
  lipPourJetMesh: THREE.Mesh
  lipFoamCrestMesh: THREE.Mesh
  splashDropInst: THREE.InstancedMesh
}

function buildSluiceFlumeAndHeadbox(mats: MillForgeMaterials): {
  headboxGroup: THREE.Group
  flumeGroup: THREE.Group
  refs: SluiceAndFlumeRefs
} {
  const headboxGroup = new THREE.Group()
  headboxGroup.name = 'gorgeHeadboxAndSluiceGate'

  // Rising mossy gorge limestone intake pier from y = -4.60m up to y = +4.26m
  const gorgeIntakePier = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(2.55, 1.15, 3.35, 1.85, -4.6, 4.24),
    mats.mossyStone,
  )
  gorgeIntakePier.position.set(-4.48, 0, -3.92)
  gorgeIntakePier.castShadow = true
  gorgeIntakePier.receiveShadow = true
  headboxGroup.add(gorgeIntakePier)

  // Stone spring feeder basin walls & calm jade headwater pool at y = 4.26m
  for (const dz of [-4.38, -3.52]) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.34, 0.18), mats.greenSlate)
    rim.position.set(-4.48, 4.38, dz)
    rim.castShadow = true
    headboxGroup.add(rim)
  }
  const westEndWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.36, 0.98), mats.greenSlate)
  westEndWall.position.set(-5.64, 4.38, -3.95)
  headboxGroup.add(westEndWall)

  const headwaterPool = new THREE.Mesh(
    new THREE.BoxGeometry(2.26, 0.18, 0.68),
    mats.flumeJadeWater,
  )
  headwaterPool.position.set(-4.46, 4.34, -3.95)
  headboxGroup.add(headwaterPool)

  // Mortised Ironwood Sluice Gate Frame at (x = -3.55m, z = -3.52m, sill y = 4.06m)
  const gateZ = -3.52
  const sillY = 4.06
  for (const sx of [-0.41, 0.41]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.38, 0.14), mats.ironwoodDark)
    post.position.set(WHEEL_CENTER_X + sx, sillY + 0.64, gateZ)
    post.castShadow = true
    headboxGroup.add(post)
  }
  const capBeam = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.14, 0.18), mats.ironwoodDark)
  capBeam.position.set(WHEEL_CENTER_X, sillY + 1.32, gateZ)
  capBeam.castShadow = true
  headboxGroup.add(capBeam)

  // Sliding Wooden Sluice Gate Leaf + Forged-Iron Vertical Rack
  const sluiceGateLeaf = new THREE.Group()
  sluiceGateLeaf.name = 'sluiceGateLeaf'
  sluiceGateLeaf.userData.interactiveActuator = 'mill_sluice'
  const sluiceGateBaseY = sillY + 0.34
  sluiceGateLeaf.position.set(WHEEL_CENTER_X, sluiceGateBaseY, gateZ)

  const gatePanel = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.065), mats.wetFlumeWood)
  gatePanel.castShadow = true
  sluiceGateLeaf.add(gatePanel)

  for (const sy of [-0.22, 0.22]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.045, 0.082), mats.forgedIron)
    strap.position.y = sy
    sluiceGateLeaf.add(strap)
  }
  const rackStem = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.98, 0.048), mats.forgedIron)
  rackStem.position.set(0, 0.56, 0.02)
  sluiceGateLeaf.add(rackStem)
  headboxGroup.add(sluiceGateLeaf)

  // Forged-Iron Pinion Axle & Spoked Handwheel
  const handwheelAxle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.62, 8),
    mats.forgedIron,
  )
  handwheelAxle.rotation.z = Math.PI * 0.5
  handwheelAxle.position.set(WHEEL_CENTER_X + 0.24, sillY + 1.42, gateZ + 0.06)
  headboxGroup.add(handwheelAxle)

  const sluiceHandwheel = new THREE.Group()
  sluiceHandwheel.name = 'sluiceHandwheel'
  sluiceHandwheel.userData.interactiveActuator = 'mill_sluice'
  sluiceHandwheel.position.set(WHEEL_CENTER_X + 0.54, sillY + 1.42, gateZ + 0.06)
  const hwRim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 8, 20), mats.forgedIron)
  hwRim.rotation.y = Math.PI * 0.5
  sluiceHandwheel.add(hwRim)
  for (let s = 0; s < 4; s++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), mats.forgedIron)
    spoke.rotation.x = (s / 4) * Math.PI
    sluiceHandwheel.add(spoke)
  }
  headboxGroup.add(sluiceHandwheel)

  // --------------------------------------------------------------------------
  // Elevated Split-Timber Flume (z = -3.50m -> -0.72m, y = 4.06m -> 3.72m)
  // --------------------------------------------------------------------------
  const flumeGroup = new THREE.Group()
  flumeGroup.name = 'elevatedWoodenFlumeAndJet'

  const zStart = -3.5
  const zEnd = -0.72
  const yStart = 4.06
  const yEnd = 3.72
  const dzFlume = zEnd - zStart
  const dyFlume = yEnd - yStart
  const flumeLen = Math.hypot(dzFlume, dyFlume)
  const flumePitch = Math.atan2(-dyFlume, dzFlume) // Tilts forward & downward along +Z

  const troughSlopePivot = new THREE.Group()
  troughSlopePivot.position.set(WHEEL_CENTER_X, (yStart + yEnd) * 0.5, (zStart + zEnd) * 0.5)
  troughSlopePivot.rotation.x = flumePitch

  // Wet interior trough sole & inner cheeks (wet_flume sheen!)
  const troughSole = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.055, flumeLen),
    mats.wetFlumeWood,
  )
  troughSole.castShadow = true
  troughSole.receiveShadow = true
  troughSlopePivot.add(troughSole)

  for (const sx of [-0.34, 0.34]) {
    const innerSide = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.34, flumeLen),
      mats.wetFlumeWood,
    )
    innerSide.position.set(sx, 0.17, 0)
    innerSide.castShadow = true
    troughSlopePivot.add(innerSide)

    const outerTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.36, flumeLen),
      mats.warmTimber,
    )
    outerTrim.position.set(sx + Math.sign(sx) * 0.04, 0.17, 0)
    troughSlopePivot.add(outerTrim)
  }

  // Timber yoke collars along the trough
  for (const fz of [-1.05, -0.35, 0.35, 1.05]) {
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.07, 0.08), mats.ironwoodDark)
    yoke.position.set(0, -0.05, fz)
    troughSlopePivot.add(yoke)
  }

  // Flowing Jade Water Sheet + Foam Streak inside the flume trough
  const flumeWaterSheet = new THREE.Mesh(
    new THREE.BoxGeometry(0.57, 0.18, flumeLen - 0.04),
    mats.flumeJadeWater,
  )
  flumeWaterSheet.position.set(0, 0.11, 0)
  troughSlopePivot.add(flumeWaterSheet)

  const flumeFoamRibbon = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.025, flumeLen - 0.08),
    mats.waterFoamCream,
  )
  flumeFoamRibbon.position.set(0, 0.205, 0)
  troughSlopePivot.add(flumeFoamRibbon)

  flumeGroup.add(troughSlopePivot)

  // Cross-braced timber trestle bents supporting the flume down to channel walls
  for (const tz of [-2.95, -2.02]) {
    const tFrac = (tz - zStart) / dzFlume
    const topY = yStart + dyFlume * tFrac - 0.08
    const legH = topY - 0.32
    for (const sx of [-0.46, 0.46]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, legH, 0.11), mats.ironwoodDark)
      post.position.set(WHEEL_CENTER_X + sx, 0.32 + legH * 0.5, tz)
      post.castShadow = true
      flumeGroup.add(post)
    }
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.11, 0.13), mats.ironwoodDark)
    cap.position.set(WHEEL_CENTER_X, topY, tz)
    flumeGroup.add(cap)

    for (const sign of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.065, 1.28, 0.065), mats.warmTimber)
      brace.position.set(WHEEL_CENTER_X, topY - 0.72, tz)
      brace.rotation.z = sign * 0.62
      flumeGroup.add(brace)
    }
  }

  // Parabolic Lip Pour Jet curving from (z = -0.72, y = 3.74) onto top wheel buckets (z = +0.02, y = 3.38)
  const jetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(WHEEL_CENTER_X, 3.74, -0.74),
    new THREE.Vector3(WHEEL_CENTER_X, 3.7, -0.46),
    new THREE.Vector3(WHEEL_CENTER_X, 3.59, -0.2),
    new THREE.Vector3(WHEEL_CENTER_X, 3.4, 0.04),
  ])
  const lipPourJetMesh = new THREE.Mesh(
    new THREE.TubeGeometry(jetCurve, 14, 0.11, 8, false),
    mats.flumeJadeWater,
  )
  lipPourJetMesh.scale.set(2.35, 0.65, 1.0)
  lipPourJetMesh.position.x = WHEEL_CENTER_X * (1 - 2.35)
  flumeGroup.add(lipPourJetMesh)

  const lipFoamCrestMesh = new THREE.Mesh(
    new THREE.TubeGeometry(jetCurve, 12, 0.065, 6, false),
    mats.waterFoamCream,
  )
  lipFoamCrestMesh.scale.set(2.6, 0.42, 1.0)
  lipFoamCrestMesh.position.set(WHEEL_CENTER_X * (1 - 2.6), 0.045, 0.01)
  flumeGroup.add(lipFoamCrestMesh)

  // Splash droplets bursting off the top buckets
  const dropGeo = new THREE.IcosahedronGeometry(0.042, 0)
  const splashDropInst = new THREE.InstancedMesh(dropGeo, mats.waterFoamCream, SPLASH_DROP_COUNT)
  splashDropInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  splashDropInst.frustumCulled = false
  flumeGroup.add(splashDropInst)

  return {
    headboxGroup,
    flumeGroup,
    refs: {
      sluiceGateLeaf,
      sluiceGateBaseY,
      sluiceHandwheel,
      flumeWaterSheet,
      flumeFoamRibbon,
      lipPourJetMesh,
      lipFoamCrestMesh,
      splashDropInst,
    },
  }
}

// ============================================================================
// Sub-Assembly 4 & 5: 3.2m Overshot Millwheel & Arched Tailrace Footbridge
// ============================================================================

function buildOvershotWaterwheel(mats: MillForgeMaterials): {
  group: THREE.Group
  wheelRotor: THREE.Group
  descendingCascadeVeil: THREE.Mesh
} {
  const group = new THREE.Group()
  group.name = 'overshotHardwoodBambooWheel'

  // West outboard stone pier + pillow-block shaft bearing at x = -4.38m
  const westPier = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(0.46, 0.72, 0.68, 0.98, 0.02, 1.48),
    mats.mossyStone,
  )
  westPier.position.set(-4.38, 0, MAIN_SHAFT_Z)
  westPier.castShadow = true
  westPier.receiveShadow = true
  group.add(westPier)

  group.add(buildPillowBlockBearing(-4.38, MAIN_SHAFT_Y, MAIN_SHAFT_Z, 1.48, mats))

  // Wheel Rotor centered at (-3.55, 2.05, -0.55) rotating around +X
  const wheelRotor = new THREE.Group()
  wheelRotor.name = 'wheelRotor'
  wheelRotor.position.set(WHEEL_CENTER_X, MAIN_SHAFT_Y, MAIN_SHAFT_Z)

  const halfW = WHEEL_WIDTH_M * 0.5
  const innerShroudR = WHEEL_RADIUS_M - 0.3

  // Heavy iron-banded hardwood hub
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.23, 0.23, WHEEL_WIDTH_M + 0.16, 14),
    mats.ironwoodDark,
  )
  hub.rotation.z = Math.PI * 0.5
  hub.castShadow = true
  wheelRotor.add(hub)

  for (const hx of [-halfW - 0.03, 0, halfW + 0.03]) {
    const hoop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.245, 0.245, 0.045, 14),
      mats.forgedIron,
    )
    hoop.rotation.z = Math.PI * 0.5
    hoop.position.x = hx
    wheelRotor.add(hoop)
  }

  // Twin side shroud rims + braided bamboo hoop ties
  for (const sx of [-halfW + 0.035, halfW - 0.035]) {
    const shroudRing = new THREE.Mesh(
      new THREE.RingGeometry(innerShroudR, WHEEL_RADIUS_M, 28),
      mats.wetFlumeWood,
    )
    shroudRing.rotation.y = sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5
    shroudRing.position.x = sx
    wheelRotor.add(shroudRing)

    const outerFelloe = new THREE.Mesh(
      new THREE.TorusGeometry(WHEEL_RADIUS_M - 0.03, 0.036, 8, 28),
      mats.warmTimber,
    )
    outerFelloe.rotation.y = Math.PI * 0.5
    outerFelloe.position.x = sx + Math.sign(sx) * 0.015
    outerFelloe.castShadow = true
    wheelRotor.add(outerFelloe)

    const bambooHoop = new THREE.Mesh(
      new THREE.TorusGeometry(innerShroudR + 0.02, 0.022, 6, 28),
      mats.bambooCulm,
    )
    bambooHoop.rotation.y = Math.PI * 0.5
    bambooHoop.position.x = sx + Math.sign(sx) * 0.02
    wheelRotor.add(bambooHoop)

    // 8 radial hardwood spokes per side
    for (let s = 0; s < 8; s++) {
      const ang = (s / 8) * Math.PI * 2
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, WHEEL_RADIUS_M * 1.92, 0.085),
        mats.warmTimber,
      )
      spoke.position.x = sx
      spoke.rotation.x = ang
      if (s < 4) {
        wheelRotor.add(spoke)
      }
    }
  }

  // Drum sole backing cylinder sealing the inner bucket floor
  const drumBacking = new THREE.Mesh(
    new THREE.CylinderGeometry(innerShroudR, innerShroudR, WHEEL_WIDTH_M - 0.08, 24, 1, true),
    mats.wetFlumeWood,
  )
  drumBacking.rotation.z = Math.PI * 0.5
  wheelRotor.add(drumBacking)

  // 20 Angled Overshot Buckets (opening toward +Y/-Z at the crown to catch +Z flume jet!)
  const bucketCount = 20
  const soleGeo = new THREE.BoxGeometry(WHEEL_WIDTH_M - 0.09, 0.24, 0.032)
  const lipGeo = new THREE.BoxGeometry(WHEEL_WIDTH_M - 0.09, 0.14, 0.028)
  const bambooTieGeo = new THREE.CylinderGeometry(0.016, 0.016, WHEEL_WIDTH_M - 0.05, 6)
  bambooTieGeo.rotateZ(Math.PI * 0.5)

  for (let b = 0; b < bucketCount; b++) {
    const psi = (b / bucketCount) * Math.PI * 2
    const bucketPivot = new THREE.Group()
    bucketPivot.rotation.x = psi

    const sole = new THREE.Mesh(soleGeo, mats.wetFlumeWood)
    sole.position.set(0, innerShroudR + 0.12, 0.05)
    sole.rotation.x = 0.58 // Tilts toward -Z outward so pocket cradles water on +Z descent
    sole.castShadow = true
    bucketPivot.add(sole)

    const outerLip = new THREE.Mesh(lipGeo, mats.warmTimber)
    outerLip.position.set(0, WHEEL_RADIUS_M - 0.05, -0.02)
    outerLip.rotation.x = -0.24
    outerLip.castShadow = true
    bucketPivot.add(outerLip)

    const bambooRod = new THREE.Mesh(bambooTieGeo, mats.bambooCulm)
    bambooRod.position.set(0, WHEEL_RADIUS_M - 0.02, 0.04)
    bucketPivot.add(bambooRod)

    wheelRotor.add(bucketPivot)
  }

  group.add(wheelRotor)

  // Shimmering descending water cascade hugging the +Z front rim quadrant
  const cascadeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(WHEEL_CENTER_X, MAIN_SHAFT_Y + 1.38, MAIN_SHAFT_Z + 0.55),
    new THREE.Vector3(WHEEL_CENTER_X, MAIN_SHAFT_Y + 0.65, MAIN_SHAFT_Z + 1.48),
    new THREE.Vector3(WHEEL_CENTER_X, MAIN_SHAFT_Y - 0.35, MAIN_SHAFT_Z + 1.56),
    new THREE.Vector3(WHEEL_CENTER_X, 0.25, MAIN_SHAFT_Z + 1.15),
  ])
  const descendingCascadeVeil = new THREE.Mesh(
    new THREE.TubeGeometry(cascadeCurve, 14, 0.075, 7, false),
    mats.flumeJadeWater,
  )
  descendingCascadeVeil.scale.set(4.2, 1.0, 1.0)
  descendingCascadeVeil.position.x = WHEEL_CENTER_X * (1 - 4.2)
  group.add(descendingCascadeVeil)

  return { group, wheelRotor, descendingCascadeVeil }
}

function buildArchedTailraceFootbridge(
  mats: MillForgeMaterials,
  lanternPivots: THREE.Group[],
): THREE.Group {
  const group = new THREE.Group()
  group.name = 'archedTailraceFootbridge'
  const bz = 2.65

  // Stone abutment piers on west & east banks of the tailrace
  for (const ax of [-4.58, -2.52]) {
    const abutment = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.54, 1.52), mats.mossyStone)
    abutment.position.set(ax, 0.34, bz)
    abutment.castShadow = true
    abutment.receiveShadow = true
    group.add(abutment)
  }

  // Arched limestone voussoirs + cambered timber deck planks across x = -4.55 .. -2.55
  const segs = 9
  for (let i = 0; i < segs; i++) {
    const u0 = i / segs
    const u1 = (i + 1) / segs
    const um = (u0 + u1) * 0.5
    const x = -4.55 + um * 2.0
    const archY = 0.52 + Math.sin(um * Math.PI) * 0.34
    const slopeZ = Math.atan2(Math.cos(um * Math.PI) * Math.PI * 0.34, 2.0)

    const stoneArchSeg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.16, 1.36), mats.mossyStone)
    stoneArchSeg.position.set(x, archY, bz)
    stoneArchSeg.rotation.z = slopeZ
    stoneArchSeg.castShadow = true
    group.add(stoneArchSeg)

    const deckPlank = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.055, 1.44), mats.warmTimber)
    deckPlank.position.set(x, archY + 0.11, bz)
    deckPlank.rotation.z = slopeZ
    deckPlank.castShadow = true
    deckPlank.receiveShadow = true
    group.add(deckPlank)
  }

  // Mortised timber & bamboo handrails + corner lantern
  for (const sz of [-0.64, 0.64]) {
    for (const px of [-4.45, -3.55, -2.65]) {
      const u = (px - -4.55) / 2.0
      const baseY = 0.62 + Math.sin(Math.max(0, Math.min(1, u)) * Math.PI) * 0.34
      const newel = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.72, 0.075), mats.ironwoodDark)
      newel.position.set(px, baseY + 0.34, bz + sz)
      newel.castShadow = true
      group.add(newel)
    }
    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.52, 1.28, bz + sz),
      new THREE.Vector3(-3.55, 1.62, bz + sz),
      new THREE.Vector3(-2.58, 1.28, bz + sz),
    ])
    const topRail = new THREE.Mesh(
      new THREE.TubeGeometry(railCurve, 12, 0.032, 7, false),
      mats.bambooCulm,
    )
    topRail.castShadow = true
    group.add(topRail)
  }

  const bridgeLanternArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.92, 0.055),
    mats.ironwoodDark,
  )
  bridgeLanternArm.position.set(-2.65, 1.65, bz + 0.64)
  group.add(bridgeLanternArm)

  const bridgeLantern = buildBambooLanternNode(mats, 0.85)
  bridgeLantern.position.set(-2.65, 2.08, bz + 0.78)
  group.add(bridgeLantern)
  lanternPivots.push(bridgeLantern)

  return group
}

// ============================================================================
// Sub-Assembly 6: Tày–Dao Timber Hall + [C] Hinged Roof & Shutter Cutaway
// ============================================================================

interface CutawayShellRefs {
  cutawayRoofFrontGroup: THREE.Group
  shutterLeftGroup: THREE.Group
  shutterRightGroup: THREE.Group
  shutterWestGroup: THREE.Group
}

function buildTaySawmillAndForgeTimberHall(
  mats: MillForgeMaterials,
  lanternPivots: THREE.Group[],
): { group: THREE.Group; cutawayRefs: CutawayShellRefs } {
  const group = new THREE.Group()
  group.name = 'taySawmillAndForgeTimberHall'

  const floorY = 0.24
  const eaveY = 3.68
  const ridgeY = 5.76
  const ridgeZ = -0.3

  // 1. Stone wainscot along rear (-Z) wall & sawmill west lower bay
  const rearWainscot = new THREE.Mesh(new THREE.BoxGeometry(8.06, 0.72, 0.22), mats.mossyStone)
  rearWainscot.position.set(1.48, floorY + 0.36, -3.1)
  rearWainscot.castShadow = true
  rearWainscot.receiveShadow = true
  group.add(rearWainscot)

  const westRearWainscot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 2.15), mats.mossyStone)
  westRearWainscot.position.set(-2.55, floorY + 0.36, -2.02)
  group.add(westRearWainscot)

  const westFrontWainscot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 2.2), mats.mossyStone)
  westFrontWainscot.position.set(-2.55, floorY + 0.36, 1.42)
  group.add(westFrontWainscot)

  // Rear seasoned timber plank wall with barred ventilation clerestory
  const rearTimberWall = new THREE.Mesh(new THREE.BoxGeometry(7.96, 1.85, 0.08), mats.warmTimber)
  rearTimberWall.position.set(1.48, floorY + 1.64, -3.1)
  rearTimberWall.castShadow = true
  rearTimberWall.receiveShadow = true
  group.add(rearTimberWall)

  // 2. Honest Nhà Sàn Ironwood Columns, Tie-Beams, Knee Braces & Collar-Tie Roof Trusses
  const postXs = [-2.55, -0.5, 1.55, 3.55, 5.48]
  const postZs = [-3.1, 2.5]
  const postH = eaveY - floorY

  for (const px of postXs) {
    for (const pz of postZs) {
      const stoneBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.17, 0.14, 8),
        mats.greenSlate,
      )
      stoneBase.position.set(px, floorY + 0.07, pz)
      group.add(stoneBase)

      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.105, 0.12, postH, 10),
        mats.ironwoodDark,
      )
      col.position.set(px, floorY + postH * 0.5, pz)
      col.castShadow = true
      col.receiveShadow = true
      group.add(col)

      // Diagonal timber knee braces along X
      for (const sx of [-1, 1]) {
        if ((px === postXs[0] && sx < 0) || (px === postXs[postXs.length - 1] && sx > 0)) continue
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.72, 0.075), mats.warmTimber)
        brace.position.set(px + sx * 0.28, eaveY - 0.32, pz)
        brace.rotation.z = sx * 0.72
        group.add(brace)
      }
    }

    // Transverse tie-beam (xà ngang), king-post (trụ trổng), collar-tie & rafters per truss bent
    const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 5.86), mats.ironwoodDark)
    tieBeam.position.set(px, eaveY, ridgeZ)
    tieBeam.castShadow = true
    group.add(tieBeam)

    const kingPostH = ridgeY - eaveY
    const kingPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, kingPostH, 0.12),
      mats.ironwoodDark,
    )
    kingPost.position.set(px, eaveY + kingPostH * 0.5, ridgeZ)
    group.add(kingPost)

    const collarTie = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 2.95), mats.warmTimber)
    collarTie.position.set(px, eaveY + kingPostH * 0.48, ridgeZ)
    group.add(collarTie)

    // Rear fixed rafter (z = -3.45 -> ridgeZ)
    const rearSpanZ = ridgeZ - -3.48
    const rearRafterLen = Math.hypot(rearSpanZ, kingPostH + 0.22)
    const rearRafterPitch = Math.atan2(kingPostH + 0.22, rearSpanZ)
    const rearRafter = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.11, rearRafterLen),
      mats.warmTimber,
    )
    rearRafter.position.set(px, (eaveY - 0.22 + ridgeY) * 0.5, (-3.48 + ridgeZ) * 0.5)
    rearRafter.rotation.x = -rearRafterPitch
    group.add(rearRafter)
  }

  // Longitudinal eave plates & ridge beam
  for (const pz of postZs) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(8.38, 0.15, 0.15), mats.ironwoodDark)
    plate.position.set(1.46, eaveY + 0.08, pz)
    plate.castShadow = true
    group.add(plate)
  }
  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(8.56, 0.16, 0.16), mats.ironwoodDark)
  ridgeBeam.position.set(1.46, ridgeY, ridgeZ)
  ridgeBeam.castShadow = true
  group.add(ridgeBeam)

  // Rear fixed clay-tile roof slope + raised smoke/vent monitor ridge
  const rearSlopeSpanZ = ridgeZ - -3.55
  const rearSlopeRiseY = ridgeY - (eaveY - 0.24)
  const rearSlopeLen = Math.hypot(rearSlopeSpanZ, rearSlopeRiseY)
  const rearSlopeAngle = Math.atan2(rearSlopeRiseY, rearSlopeSpanZ)

  const rearRoofPanel = new THREE.Mesh(
    new THREE.BoxGeometry(8.64, 0.085, rearSlopeLen),
    mats.clayTileWeathered,
  )
  rearRoofPanel.position.set(1.46, (eaveY - 0.24 + ridgeY) * 0.5 + 0.06, (-3.55 + ridgeZ) * 0.5)
  rearRoofPanel.rotation.x = -rearSlopeAngle
  rearRoofPanel.castShadow = true
  rearRoofPanel.receiveShadow = true
  group.add(rearRoofPanel)

  // Raised monitor ridge cap (lỗ thông gió & thoát khói)
  const monitorCap = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.07, 0.92), mats.clayTileUpper)
  monitorCap.position.set(0.85, ridgeY + 0.34, ridgeZ)
  monitorCap.castShadow = true
  group.add(monitorCap)

  // --------------------------------------------------------------------------
  // 3. Articulated [C] Hinged Front Roof Flap (`cutawayRoofFrontGroup`)
  //    Pivoted along the ridge `(1.46, ridgeY, ridgeZ)` so `rotation.x = -1.38 * c`
  //    lifts and folds the front roof cleanly UP and BACK above the ridge!
  // --------------------------------------------------------------------------
  const cutawayRoofFrontGroup = new THREE.Group()
  cutawayRoofFrontGroup.name = 'cutawayRoofFrontGroup'
  cutawayRoofFrontGroup.position.set(1.46, ridgeY, ridgeZ)

  const frontSpanZ = 2.95 - ridgeZ
  const frontDropY = ridgeY - (eaveY - 0.24)
  const frontSlopeLen = Math.hypot(frontSpanZ, frontDropY)
  const frontSlopeAngle = Math.atan2(frontDropY, frontSpanZ)

  const frontRoofSlab = new THREE.Mesh(
    new THREE.BoxGeometry(8.64, 0.085, frontSlopeLen),
    mats.clayTileUpper,
  )
  frontRoofSlab.position.set(0, -frontDropY * 0.5 + 0.05, frontSpanZ * 0.5)
  frontRoofSlab.rotation.x = frontSlopeAngle
  frontRoofSlab.castShadow = true
  frontRoofSlab.receiveShadow = true
  cutawayRoofFrontGroup.add(frontRoofSlab)

  // Exposed underside purlins & rafters on the hinged front roof so it looks rich when lifted!
  for (const px of postXs) {
    const raf = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.1, frontSlopeLen - 0.1),
      mats.warmTimber,
    )
    raf.position.set(px - 1.46, -frontDropY * 0.5 - 0.02, frontSpanZ * 0.5)
    raf.rotation.x = frontSlopeAngle
    cutawayRoofFrontGroup.add(raf)
  }
  for (const frac of [0.28, 0.62, 0.92]) {
    const purlin = new THREE.Mesh(new THREE.BoxGeometry(8.52, 0.07, 0.08), mats.ironwoodDark)
    purlin.position.set(0, -frontDropY * frac - 0.04, frontSpanZ * frac)
    purlin.rotation.x = frontSlopeAngle
    cutawayRoofFrontGroup.add(purlin)
  }

  // Forged-iron ridge strap hinges along the ridge pivot
  for (const hx of [-3.4, -1.2, 1.2, 3.4]) {
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.42), mats.forgedIron)
    hinge.position.set(hx, 0.07, 0.14)
    cutawayRoofFrontGroup.add(hinge)
  }
  group.add(cutawayRoofFrontGroup)

  // --------------------------------------------------------------------------
  // 4. Strap-Hinged Cutaway Wall Shutters (`shutterLeftGroup`, `shutterRightGroup`, `shutterWestGroup`)
  // --------------------------------------------------------------------------
  const buildStrapHingedShutter = (
    name: string,
    hingeX: number,
    hingeY: number,
    hingeZ: number,
    panelW: number,
    panelH: number,
    extendDir: 1 | -1,
    alongZ = false,
  ): THREE.Group => {
    const piv = new THREE.Group()
    piv.name = name
    piv.position.set(hingeX, hingeY, hingeZ)

    const panel = new THREE.Mesh(
      alongZ
        ? new THREE.BoxGeometry(0.065, panelH, panelW)
        : new THREE.BoxGeometry(panelW, panelH, 0.065),
      mats.warmTimber,
    )
    if (alongZ) {
      panel.position.z = extendDir * (panelW * 0.5)
    } else {
      panel.position.x = extendDir * (panelW * 0.5)
    }
    panel.castShadow = true
    panel.receiveShadow = true
    piv.add(panel)

    // Forged-iron strap hinges & Z-brace
    for (const hy of [-panelH * 0.34, panelH * 0.34]) {
      const strap = new THREE.Mesh(
        alongZ
          ? new THREE.BoxGeometry(0.085, 0.055, panelW * 0.68)
          : new THREE.BoxGeometry(panelW * 0.68, 0.055, 0.085),
        mats.forgedIron,
      )
      if (alongZ) {
        strap.position.set(0, hy, extendDir * panelW * 0.34)
      } else {
        strap.position.set(extendDir * panelW * 0.34, hy, 0)
      }
      piv.add(strap)
    }
    return piv
  }

  // Left front sawmill shutter (hinged at front-west post x = -2.55, swings outward -2.0 rad)
  const shutterLeftGroup = buildStrapHingedShutter(
    'shutterLeftGroup',
    -2.55,
    2.02,
    2.52,
    1.95,
    2.52,
    1,
    false,
  )
  group.add(shutterLeftGroup)

  // Right front sawmill shutter (hinged at bay-divider post x = +1.55, swings outward +2.0 rad)
  const shutterRightGroup = buildStrapHingedShutter(
    'shutterRightGroup',
    1.55,
    2.02,
    2.52,
    1.95,
    2.52,
    -1,
    false,
  )
  group.add(shutterRightGroup)

  // West gable inspection shutter (0.42m narrow leaf clearing the waterwheel rim at x = -3.075m)
  const shutterWestGroup = buildStrapHingedShutter(
    'shutterWestGroup',
    -2.58,
    2.78,
    -3.05,
    0.42,
    1.45,
    1,
    true,
  )
  group.add(shutterWestGroup)

  // Carved wooden signboard mounted on front face of open forge eave fascia + 4 nocturnal workshop lanterns
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.62, 0.075), mats.ironwoodDark)
  signFrame.position.set(3.52, 3.38, 2.75)
  signFrame.castShadow = true
  group.add(signFrame)

  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.5), mats.signboardFace)
  signFace.position.set(3.52, 3.38, 2.792)
  group.add(signFace)

  const lanternPositions: [number, number, number][] = [
    [-1.45, 3.52, 2.58],
    [0.52, 3.52, -0.35],
    [2.55, 3.52, 2.58],
    [4.65, 3.52, 0.85],
  ]
  for (const [lx, ly, lz] of lanternPositions) {
    const lNode = buildBambooLanternNode(mats, 0.92)
    lNode.position.set(lx, ly, lz)
    group.add(lNode)
    lanternPivots.push(lNode)
  }

  return {
    group,
    cutawayRefs: {
      cutawayRoofFrontGroup,
      shutterLeftGroup,
      shutterRightGroup,
      shutterWestGroup,
    },
  }
}

// ============================================================================
// Sub-Assembly 7: Continuous Main Shaft, Pillow Bearings & Meshed Wooden Gears
// ============================================================================

interface GearTrainRefs {
  mainDriveShaft: THREE.Group
  sawCounterShaft: THREE.Group
  sawZCrankShaft: THREE.Group
  bellowsSubShaft: THREE.Group
  camSubShaft: THREE.Group
  camDrumRotor: THREE.Group
}

function buildMeshedWoodenGearTrainAndShafts(mats: MillForgeMaterials): {
  group: THREE.Group
  refs: GearTrainRefs
} {
  const group = new THREE.Group()
  group.name = 'meshedWoodenGearTrainAndShafts'
  const floorY = 0.24

  // 1. Interior Pillow-Block Bearings for Main Shaft (west outboard is in waterwheel group)
  for (const bx of [-2.55, -0.35, 1.55, 4.05]) {
    group.add(buildPillowBlockBearing(bx, MAIN_SHAFT_Y, MAIN_SHAFT_Z, floorY, mats))
  }

  // Continuous 8.57m Horizontal Oak Main Drive Shaft (x = -4.45m .. +4.12m)
  const mainDriveShaft = new THREE.Group()
  mainDriveShaft.name = 'mainDriveShaft'
  mainDriveShaft.position.set(0, MAIN_SHAFT_Y, MAIN_SHAFT_Z)

  const mainLen = 8.57
  const mainMidX = (-4.45 + 4.12) * 0.5
  const oakShaftMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.088, mainLen, 8),
    mats.ironwoodDark,
  )
  oakShaftMesh.rotation.z = Math.PI * 0.5
  oakShaftMesh.position.x = mainMidX
  oakShaftMesh.castShadow = true
  mainDriveShaft.add(oakShaftMesh)

  for (const bandX of [-3.02, -2.15, -1.25, 0.65, 1.85, 2.75, 3.78]) {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.098, 0.098, 0.05, 12),
      mats.forgedIron,
    )
    band.rotation.z = Math.PI * 0.5
    band.position.x = bandX
    mainDriveShaft.add(band)
  }

  // Three 24-tooth wooden driver gears (`CROWN_GEAR_TEETH = 24`) on the main shaft
  const sawDriverGear = buildWoodenSpurGear(CROWN_GEAR_TEETH, GEAR_MODULE_M, 0.14, mats)
  sawDriverGear.position.x = SAW_GEAR_X
  mainDriveShaft.add(sawDriverGear)

  const bellowsDriverGear = buildWoodenSpurGear(CROWN_GEAR_TEETH, GEAR_MODULE_M, 0.14, mats)
  bellowsDriverGear.position.x = BELLOWS_GEAR_X
  mainDriveShaft.add(bellowsDriverGear)

  const camDriverGear = buildWoodenSpurGear(CROWN_GEAR_TEETH, GEAR_MODULE_M, 0.15, mats)
  camDriverGear.position.x = CAM_GEAR_X
  mainDriveShaft.add(camDriverGear)

  group.add(mainDriveShaft)

  // --------------------------------------------------------------------------
  // 2. Saw Pinion Sub-Shaft (`10` teeth at y = 1.234m) + 1:1 90° Bevel to Z Crank Shaft
  // --------------------------------------------------------------------------
  group.add(buildPillowBlockBearing(-2.02, SAW_SUBSHAFT_Y, MAIN_SHAFT_Z, floorY, mats))
  group.add(buildPillowBlockBearing(-1.48, SAW_SUBSHAFT_Y, MAIN_SHAFT_Z, floorY, mats))

  const sawCounterShaft = new THREE.Group()
  sawCounterShaft.position.set(SAW_GEAR_X, SAW_SUBSHAFT_Y, MAIN_SHAFT_Z)

  const sawAxle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.058, 0.72, 10),
    mats.ironwoodDark,
  )
  sawAxle.rotation.z = Math.PI * 0.5
  sawAxle.position.x = 0.1
  sawCounterShaft.add(sawAxle)

  const sawPinionGear = buildWoodenSpurGear(SAW_PINION_TEETH, GEAR_MODULE_M, 0.14, mats)
  sawCounterShaft.add(sawPinionGear)

  // 1:1 45° wooden bevel wheel on east end of countershaft (`x = -1.41m`)
  const xBevel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.22, 0.09, 14),
    mats.cogHardwood,
  )
  xBevel.rotation.z = Math.PI * 0.5
  xBevel.position.x = 0.41
  sawCounterShaft.add(xBevel)
  group.add(sawCounterShaft)

  // Z-axis Saw Crank Shaft (`x = -1.62m, y = 1.234m, z = -0.36m .. +0.20m`)
  group.add(buildPillowBlockBearing(SAW_CRANK_X, SAW_SUBSHAFT_Y, -0.24, floorY, mats, true))
  group.add(buildPillowBlockBearing(SAW_CRANK_X, SAW_SUBSHAFT_Y, 0.08, floorY, mats, true))

  const sawZCrankShaft = new THREE.Group()
  sawZCrankShaft.position.set(SAW_CRANK_X, SAW_SUBSHAFT_Y, 0)

  const zShaftMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.056, 0.58, 10),
    mats.forgedIron,
  )
  zShaftMesh.rotation.x = Math.PI * 0.5
  zShaftMesh.position.z = -0.08
  sawZCrankShaft.add(zShaftMesh)

  const zBevel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.22, 0.09, 14),
    mats.cogHardwood,
  )
  zBevel.rotation.x = -Math.PI * 0.5
  zBevel.position.z = -0.34
  sawZCrankShaft.add(zBevel)

  // Forged-Iron Crank Disk & Crankpin at z = SAW_CRANK_Z (+0.20m)
  const crankDisk = new THREE.Mesh(
    new THREE.CylinderGeometry(SAW_CRANK_RADIUS_M + 0.06, SAW_CRANK_RADIUS_M + 0.06, 0.048, 20),
    mats.forgedIron,
  )
  crankDisk.rotation.x = Math.PI * 0.5
  crankDisk.position.z = SAW_CRANK_Z - 0.035
  crankDisk.castShadow = true
  sawZCrankShaft.add(crankDisk)

  const crankRimHighlight = new THREE.Mesh(
    new THREE.TorusGeometry(SAW_CRANK_RADIUS_M + 0.052, 0.012, 6, 22),
    mats.forgedIronWornEdge,
  )
  crankRimHighlight.position.z = SAW_CRANK_Z - 0.01
  sawZCrankShaft.add(crankRimHighlight)

  const crankPinJournal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.085, 10),
    mats.forgedIronWornEdge,
  )
  crankPinJournal.rotation.x = Math.PI * 0.5
  crankPinJournal.position.set(0, SAW_CRANK_RADIUS_M, SAW_CRANK_Z)
  sawZCrankShaft.add(crankPinJournal)

  group.add(sawZCrankShaft)

  // --------------------------------------------------------------------------
  // 3. Bellows Sub-Shaft (`16` teeth at y = 1.090m) + 180°-Opposed Eccentric Cranks
  // --------------------------------------------------------------------------
  group.add(buildPillowBlockBearing(1.68, BELLOWS_SUBSHAFT_Y, MAIN_SHAFT_Z, floorY, mats))
  group.add(buildPillowBlockBearing(2.62, BELLOWS_SUBSHAFT_Y, MAIN_SHAFT_Z, floorY, mats))

  const bellowsSubShaft = new THREE.Group()
  bellowsSubShaft.position.set(BELLOWS_GEAR_X, BELLOWS_SUBSHAFT_Y, MAIN_SHAFT_Z)

  const belAxle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 1.04, 10),
    mats.ironwoodDark,
  )
  belAxle.rotation.z = Math.PI * 0.5
  bellowsSubShaft.add(belAxle)

  const bellowsDrivenGear = buildWoodenSpurGear(BELLOWS_GEAR_TEETH, GEAR_MODULE_M, 0.14, mats)
  bellowsSubShaft.add(bellowsDrivenGear)

  // Left & Right 180°-opposed crank arms (r = 0.13m)
  for (const [cx, signY] of [
    [BELLOWS_LEFT_X - BELLOWS_GEAR_X, -1],
    [BELLOWS_RIGHT_X - BELLOWS_GEAR_X, 1],
  ] as const) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.065), mats.forgedIron)
    arm.position.set(cx, signY * 0.065, 0)
    bellowsSubShaft.add(arm)

    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.09, 8),
      mats.forgedIronWornEdge,
    )
    pin.rotation.z = Math.PI * 0.5
    pin.position.set(cx, signY * 0.13, 0)
    bellowsSubShaft.add(pin)
  }
  group.add(bellowsSubShaft)

  // --------------------------------------------------------------------------
  // 4. Trip-Hammer Cam Sub-Shaft (`18` teeth at y = 1.042m) + 4-Wiper Cam Drum
  // --------------------------------------------------------------------------
  group.add(buildPillowBlockBearing(2.96, CAM_SUBSHAFT_Y, MAIN_SHAFT_Z, floorY, mats))
  group.add(buildPillowBlockBearing(3.94, CAM_SUBSHAFT_Y, MAIN_SHAFT_Z, floorY, mats))

  const camSubShaft = new THREE.Group()
  camSubShaft.position.set(CAM_GEAR_X, CAM_SUBSHAFT_Y, MAIN_SHAFT_Z)

  const camAxle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 1.08, 10),
    mats.ironwoodDark,
  )
  camAxle.rotation.z = Math.PI * 0.5
  camAxle.position.x = 0.27
  camSubShaft.add(camAxle)

  const camDrivenGear = buildWoodenSpurGear(CAM_GEAR_TEETH, GEAR_MODULE_M, 0.15, mats)
  camSubShaft.add(camDrivenGear)

  // Heavy iron-hooped 4-wiper cam drum at x = HAMMER_X (+3.55m)
  const camDrumRotor = new THREE.Group()
  camDrumRotor.name = 'camDrumRotor'
  camDrumRotor.position.x = HAMMER_X - CAM_GEAR_X

  const drumBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.165, 0.34, 16),
    mats.ironwoodDark,
  )
  drumBody.rotation.z = Math.PI * 0.5
  drumBody.castShadow = true
  camDrumRotor.add(drumBody)

  for (const dx of [-0.14, 0.14]) {
    const hoop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.176, 0.176, 0.042, 16),
      mats.forgedIron,
    )
    hoop.rotation.z = Math.PI * 0.5
    hoop.position.x = dx
    camDrumRotor.add(hoop)
  }

  // 4 Forged-Iron Cam Wipers aligned to evaluateCamWiperSupportRad pickup/release phase!
  for (let w = 0; w < CAM_WIPER_COUNT; w++) {
    const wiperPivot = new THREE.Group()
    wiperPivot.rotation.x = 1.18 + (w / CAM_WIPER_COUNT) * Math.PI * 2

    const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.085), mats.forgedIron)
    wiperArm.position.set(0, 0.28, -0.02)
    wiperArm.rotation.x = 0.22
    wiperArm.castShadow = true
    wiperPivot.add(wiperArm)

    const wiperNose = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.142, 10),
      mats.forgedIronWornEdge,
    )
    wiperNose.rotation.z = Math.PI * 0.5
    wiperNose.position.set(0, 0.445, -0.055)
    wiperPivot.add(wiperNose)

    camDrumRotor.add(wiperPivot)
  }

  camSubShaft.add(camDrumRotor)
  group.add(camSubShaft)

  return {
    group,
    refs: {
      mainDriveShaft,
      sawCounterShaft,
      sawZCrankShaft,
      bellowsSubShaft,
      camSubShaft,
      camDrumRotor,
    },
  }
}

// ============================================================================
// Sub-Assembly 8: Exact-Pinned Vertical Frame-Saw & Ratchet Log Carriage
// ============================================================================

interface FrameSawRefs {
  sawConnectingRod: THREE.Group
  sawFrameSash: THREE.Group
  logCarriageGroup: THREE.Group
  ratchetWheel: THREE.Mesh
  feedPawlPivot: THREE.Group
  sawdustInst: THREE.InstancedMesh
  sawdustHeap: THREE.Mesh
}

function buildVerticalFrameSawAndLogCarriage(mats: MillForgeMaterials): {
  group: THREE.Group
  refs: FrameSawRefs
} {
  const group = new THREE.Group()
  group.name = 'verticalFrameSawAndLogCarriage'
  const floorY = 0.24

  // Twin vertical ironwood guide posts (`x = -1.46m` & `x = -0.64m`, `z = +0.20m`)
  for (const gx of [-1.46, -0.64]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.44, 0.14), mats.ironwoodDark)
    post.position.set(gx, floorY + 1.72, SAW_BLADE_Z)
    post.castShadow = true
    post.receiveShadow = true
    group.add(post)

    const guideSlot = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 2.25, 0.045),
      mats.forgedIronWornEdge,
    )
    guideSlot.position.set(gx + (gx < SAW_LOG_X ? 0.06 : -0.06), 1.62, SAW_BLADE_Z)
    group.add(guideSlot)
  }

  // Exact `SAW_ROD_LENGTH_M = 0.78m` Connecting Rod (origin at rod midpoint!)
  const sawConnectingRod = new THREE.Group()
  sawConnectingRod.name = 'sawConnectingRod'

  const pitmanBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.052, SAW_ROD_LENGTH_M, 0.038),
    mats.warmTimber,
  )
  pitmanBody.castShadow = true
  sawConnectingRod.add(pitmanBody)

  for (const endY of [-SAW_ROD_LENGTH_M * 0.5, SAW_ROD_LENGTH_M * 0.5]) {
    const strap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046, 0.046, 0.052, 12),
      mats.forgedIron,
    )
    strap.rotation.x = Math.PI * 0.5
    strap.position.y = endY
    sawConnectingRod.add(strap)
  }
  group.add(sawConnectingRod)

  // Vertical Timber Saw Sash (`sawFrameSash`) — origin at top header Y (`y_top = 1.234 + sawCrossheadY`)
  const sawFrameSash = new THREE.Group()
  sawFrameSash.name = 'sawFrameSash'
  const sashH = 1.18

  // Top header beam with extended left horn (`x = -1.62m`) for exact pin-lock to connecting rod!
  const topHeader = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.075, 0.085), mats.cogHardwood)
  topHeader.position.set(-1.14, 0, 0)
  topHeader.castShadow = true
  sawFrameSash.add(topHeader)

  const crossheadPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.12, 10),
    mats.forgedIronWornEdge,
  )
  crossheadPin.rotation.x = Math.PI * 0.5
  crossheadPin.position.set(SAW_CRANK_X, 0, 0)
  sawFrameSash.add(crossheadPin)

  const botFooter = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.075, 0.085), mats.cogHardwood)
  botFooter.position.set(SAW_LOG_X, -sashH, 0)
  botFooter.castShadow = true
  sawFrameSash.add(botFooter)

  for (const stileX of [-1.4, -0.7]) {
    const stile = new THREE.Mesh(new THREE.BoxGeometry(0.062, sashH, 0.07), mats.warmTimber)
    stile.position.set(stileX, -sashH * 0.5, 0)
    stile.castShadow = true
    sawFrameSash.add(stile)
  }

  // Forged Charcoal-Iron Toothed Sawblade (`ghibliCraftMaterial: 'forged_iron'`)
  const bladeH = sashH - 0.08
  const bladeBody = new THREE.Mesh(new THREE.BoxGeometry(0.012, bladeH, 0.095), mats.forgedIron)
  bladeBody.position.set(SAW_LOG_X, -sashH * 0.5, -0.01)
  bladeBody.castShadow = true
  sawFrameSash.add(bladeBody)

  // 18 sculpted rip-saw teeth along the front/cutting edge
  const toothGeo = new THREE.ConeGeometry(0.022, 0.036, 4)
  toothGeo.rotateX(Math.PI * 0.5)
  for (let t = 0; t < 18; t++) {
    const ty = -0.1 - (t / 17) * (bladeH - 0.14)
    const tooth = new THREE.Mesh(toothGeo, mats.forgedIronWornEdge)
    tooth.position.set(SAW_LOG_X, ty, 0.048)
    sawFrameSash.add(tooth)
  }

  // Top tension buckle
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.11), mats.forgedIron)
  buckle.position.set(SAW_LOG_X, 0.04, 0)
  sawFrameSash.add(buckle)

  group.add(sawFrameSash)

  // --------------------------------------------------------------------------
  // Log Carriage Rail Trestle, Ratchet Wheel & Advancing Gỗ Nghiến Log
  // --------------------------------------------------------------------------
  const railTopY = 0.8
  for (const rx of [-1.32, -0.78]) {
    const timberRail = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 4.1), mats.ironwoodDark)
    timberRail.position.set(rx, railTopY - 0.055, 0.18)
    timberRail.castShadow = true
    timberRail.receiveShadow = true
    group.add(timberRail)

    const ironTrack = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.018, 4.08),
      mats.forgedIronWornEdge,
    )
    ironTrack.position.set(rx, railTopY + 0.008, 0.18)
    group.add(ironTrack)

    for (const sz of [-1.65, -0.45, 0.75, 1.95]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, railTopY - floorY - 0.1, 0.1),
        mats.warmTimber,
      )
      leg.position.set(rx, floorY + (railTopY - floorY - 0.1) * 0.5, sz)
      group.add(leg)
    }
  }

  // Forged Ratchet Feed Wheel & Oscillating Pawl beside the right guide post
  const ratchetWheel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.036, 16),
    mats.forgedIron,
  )
  ratchetWheel.rotation.z = Math.PI * 0.5
  ratchetWheel.position.set(-0.56, 0.88, SAW_BLADE_Z)
  group.add(ratchetWheel)

  const feedPawlPivot = new THREE.Group()
  feedPawlPivot.position.set(-0.56, 1.18, SAW_BLADE_Z - 0.12)
  const pawlBar = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.032, 0.28), mats.forgedIronWornEdge)
  pawlBar.position.z = 0.12
  pawlBar.rotation.x = 0.55
  feedPawlPivot.add(pawlBar)
  group.add(feedPawlPivot)

  // Moving Log Carriage + Peeled Gỗ Nghiến Log with Golden Concentric Growth Rings
  const logCarriageGroup = new THREE.Group()
  logCarriageGroup.name = 'logCarriageGroup'
  logCarriageGroup.position.set(SAW_LOG_X, railTopY, -0.62)

  for (const bz of [-0.82, 0, 0.82]) {
    const bunk = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.12), mats.ironwoodDark)
    bunk.position.set(0, 0.09, bz)
    bunk.castShadow = true
    logCarriageGroup.add(bunk)

    for (const wx of [-0.27, 0.27]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.038, 12),
        mats.forgedIron,
      )
      wheel.rotation.z = Math.PI * 0.5
      wheel.position.set(wx, 0.055, bz)
      logCarriageGroup.add(wheel)
    }
  }

  const logLen = 2.08
  const logRadius = 0.22
  const logY = 0.34
  const logBody = new THREE.Mesh(
    new THREE.CylinderGeometry(logRadius, logRadius * 1.04, logLen, 18, 1, true),
    mats.logBark,
  )
  logBody.rotation.x = Math.PI * 0.5
  logBody.position.y = logY
  logBody.castShadow = true
  logBody.receiveShadow = true
  logCarriageGroup.add(logBody)

  // Peeled golden sapwood strip + end-grain growth-ring discs at both ends
  const peeledTopStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.04, logLen - 0.02),
    mats.goldenPlankWood,
  )
  peeledTopStrip.position.set(0, logY + logRadius - 0.015, 0)
  logCarriageGroup.add(peeledTopStrip)

  for (const ez of [-1, 1]) {
    const rEnd = ez < 0 ? logRadius * 1.04 : logRadius
    const endCap = new THREE.Mesh(new THREE.CircleGeometry(rEnd, 20), mats.logEndGrain)
    if (ez < 0) endCap.rotation.y = Math.PI
    endCap.position.set(0, logY, ez * (logLen * 0.5 + 0.002))
    logCarriageGroup.add(endCap)
  }

  // Dark sawn kerf slot cut into the +Z front half of the log
  const kerfSlot = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.45, 1.15), mats.sootCharcoal)
  kerfSlot.position.set(0, logY, 0.48)
  logCarriageGroup.add(kerfSlot)

  // Forged iron log dogging clamps
  for (const cz of [-0.78, 0.78]) {
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.26, 0.04), mats.forgedIron)
    clamp.position.set(0.23, logY - 0.04, cz)
    logCarriageGroup.add(clamp)
  }
  group.add(logCarriageGroup)

  // Conical ochre sawdust pile on floor below kerf + 14 animated sawdust puffs
  const sawdustHeap = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 0.22, 12),
    mats.sawdustOchre,
  )
  sawdustHeap.position.set(SAW_LOG_X, floorY + 0.1, SAW_BLADE_Z)
  sawdustHeap.receiveShadow = true
  group.add(sawdustHeap)

  const dustGeo = new THREE.DodecahedronGeometry(0.032, 0)
  const sawdustInst = new THREE.InstancedMesh(dustGeo, mats.sawdustOchre, SAWDUST_COUNT)
  sawdustInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  sawdustInst.frustumCulled = false
  group.add(sawdustInst)

  // Stacked freshly sawn golden planks & 3 reserve logs beside the bay (x = +0.25 .. +1.25)
  for (let layer = 0; layer < 5; layer++) {
    for (let p = 0; p < 3; p++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.042, 1.68), mats.goldenPlankWood)
      plank.position.set(0.28 + p * 0.24, floorY + 0.08 + layer * 0.068, 1.28)
      plank.castShadow = true
      plank.receiveShadow = true
      group.add(plank)
    }
  }
  for (const [lx, ly, lr] of [
    [1.12, floorY + 0.17, 0.15],
    [1.38, floorY + 0.16, 0.14],
    [1.25, floorY + 0.41, 0.14],
  ] as const) {
    const spareLog = new THREE.Mesh(
      new THREE.CylinderGeometry(lr, lr, 1.52, 14, 1, true),
      mats.logBark,
    )
    spareLog.rotation.x = Math.PI * 0.5
    spareLog.position.set(lx, ly, -1.65)
    spareLog.castShadow = true
    group.add(spareLog)
    for (const ez of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(lr, 14), mats.logEndGrain)
      if (ez < 0) cap.rotation.y = Math.PI
      cap.position.set(lx, ly, -1.65 + ez * 0.762)
      group.add(cap)
    }
  }

  return {
    group,
    refs: {
      sawConnectingRod,
      sawFrameSash,
      logCarriageGroup,
      ratchetWheel,
      feedPawlPivot,
      sawdustInst,
      sawdustHeap,
    },
  }
}

// ============================================================================
// Sub-Assembly 9 & 10: Double-Chamber Forge Bellows & Stone Coal Hearth
// ============================================================================

interface BellowsAndHearthRefs {
  bellowsLeftLeaf: THREE.Group
  bellowsRightLeaf: THREE.Group
  bellowsLeftAccordion: THREE.Group
  bellowsRightAccordion: THREE.Group
  bellowsLeftRod: THREE.Mesh
  bellowsRightRod: THREE.Mesh
  coalBedMesh: THREE.Mesh
  hearthPointLight: THREE.PointLight
  emberMoteInst: THREE.InstancedMesh
}

function buildSingleBellowsChamber(
  x: number,
  name: string,
  mats: MillForgeMaterials,
): { chamber: THREE.Group; leafPivot: THREE.Group; accordionGroup: THREE.Group } {
  const chamber = new THREE.Group()
  chamber.position.set(x, 0.72, -1.18)

  // Fixed inclined top hardwood board (nose at -Z toward hearth, tail at +Z toward shaft)
  const topBoard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.84), mats.warmTimber)
  topBoard.position.set(0, 0.28, 0)
  topBoard.rotation.x = 0.14
  topBoard.castShadow = true
  chamber.add(topBoard)

  // Multi-rib pleated leather accordion bag
  const accordionGroup = new THREE.Group()
  accordionGroup.position.set(0, 0.25, 0.02)
  for (let r = 0; r < 5; r++) {
    const frac = (r + 0.5) / 5
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.41 - r * 0.008, 0.052, 0.74),
      r % 2 === 0 ? mats.oiledLeather : mats.leatherPleatDark,
    )
    rib.position.y = -frac * 0.28
    rib.castShadow = true
    accordionGroup.add(rib)
  }
  chamber.add(accordionGroup)

  // Hinged bottom hardwood leaf pivoted at front nose (z = -0.38m)
  const leafPivot = new THREE.Group()
  leafPivot.name = name
  leafPivot.position.set(0, 0.18, -0.38)

  const botBoard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.84), mats.ironwoodDark)
  botBoard.position.set(0, -0.02, 0.4)
  botBoard.castShadow = true
  leafPivot.add(botBoard)

  const lug = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.08), mats.forgedIron)
  lug.position.set(0, 0.02, 0.76)
  leafPivot.add(lug)

  chamber.add(leafPivot)
  return { chamber, leafPivot, accordionGroup }
}

function buildBellowsAndCoalHearth(mats: MillForgeMaterials): {
  bellowsGroup: THREE.Group
  hearthGroup: THREE.Group
  refs: BellowsAndHearthRefs
} {
  const bellowsGroup = new THREE.Group()
  bellowsGroup.name = 'doubleChamberLeatherBellows'
  const floorY = 0.24

  // Timber frame supporting the twin bellows chambers
  for (const fx of [1.62, 2.68]) {
    for (const fz of [-1.52, -0.82]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.86, 0.09), mats.ironwoodDark)
      post.position.set(fx, floorY + 0.43, fz)
      post.castShadow = true
      bellowsGroup.add(post)
    }
  }
  const crossRail = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.08, 0.1), mats.ironwoodDark)
  crossRail.position.set(2.15, 1.04, -1.52)
  bellowsGroup.add(crossRail)

  const left = buildSingleBellowsChamber(BELLOWS_LEFT_X, 'bellowsLeftLeaf', mats)
  const right = buildSingleBellowsChamber(BELLOWS_RIGHT_X, 'bellowsRightLeaf', mats)
  bellowsGroup.add(left.chamber, right.chamber)

  // Pitman links aligned dynamically in updateMechanics (unit length Y-cylinder scaled cleanly)
  const rodGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.0, 8)
  const bellowsLeftRod = new THREE.Mesh(rodGeo, mats.forgedIron)
  const bellowsRightRod = new THREE.Mesh(rodGeo, mats.forgedIron)
  bellowsGroup.add(bellowsLeftRod, bellowsRightRod)

  // Forged-iron Y-tuyere blast pipes feeding from both bellows noses into the stone hearth
  for (const bx of [BELLOWS_LEFT_X, BELLOWS_RIGHT_X]) {
    const tuyere = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bx, 0.9, -1.56),
      new THREE.Vector3((bx + 2.55) * 0.5, 0.88, -1.66),
      new THREE.Vector3(2.68, 0.88, HEARTH_Z),
    ])
    const pipe = new THREE.Mesh(
      new THREE.TubeGeometry(tuyere, 10, 0.042, 8, false),
      mats.forgedIron,
    )
    pipe.castShadow = true
    bellowsGroup.add(pipe)
  }

  // --------------------------------------------------------------------------
  // Stone Coal Hearth, Chimney Hood, Glowing Coal Bed & Forge PointLight
  // --------------------------------------------------------------------------
  const hearthGroup = new THREE.Group()
  hearthGroup.name = 'stoneCoalHearthAndChimney'

  const hearthBase = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(1.48, 1.32, 1.66, 1.48, floorY, 0.96),
    mats.mossyStone,
  )
  hearthBase.position.set(HEARTH_X, 0, HEARTH_Z)
  hearthBase.castShadow = true
  hearthBase.receiveShadow = true
  hearthGroup.add(hearthBase)

  // Firebrick curb surrounding the coal pit
  for (const [dx, dz, w, d] of [
    [0, -0.54, 1.42, 0.18],
    [0, 0.54, 1.42, 0.16],
    [-0.62, 0, 0.18, 0.94],
    [0.62, 0, 0.18, 0.94],
  ] as const) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), mats.hearthBrick)
    curb.position.set(HEARTH_X + dx, 1.02, HEARTH_Z + dz)
    curb.castShadow = true
    hearthGroup.add(curb)
  }

  // Glowing Sculpted Coal Bed (`coalBedMesh`) + surrounding dark lump charcoal
  const coalBedMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.52, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
    mats.coalBedEmbers,
  )
  coalBedMesh.name = 'coalBedMesh'
  coalBedMesh.scale.set(1.02, 0.36, 0.88)
  coalBedMesh.position.set(HEARTH_X, 0.94, HEARTH_Z)
  hearthGroup.add(coalBedMesh)

  for (let c = 0; c < 12; c++) {
    const ang = (c / 12) * Math.PI * 2
    const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.068, 0), mats.sootCharcoal)
    lump.position.set(
      HEARTH_X + Math.cos(ang) * 0.44,
      1.03,
      HEARTH_Z + Math.sin(ang) * 0.36,
    )
    lump.rotation.set(c * 0.7, c * 1.1, 0)
    hearthGroup.add(lump)
  }

  // Stone hood & tall tapered chimney rising to y = 6.32m through the forge roof
  const rearBackwall = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.15, 0.24), mats.hearthBrick)
  rearBackwall.position.set(HEARTH_X, 1.54, HEARTH_Z - 0.52)
  rearBackwall.castShadow = true
  hearthGroup.add(rearBackwall)

  const hoodCanopy = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(0.76, 0.72, 1.46, 1.32, 1.88, 2.75),
    mats.hearthBrick,
  )
  hoodCanopy.position.set(HEARTH_X, 0, HEARTH_Z - 0.06)
  hoodCanopy.castShadow = true
  hearthGroup.add(hoodCanopy)

  const chimneyFlue = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(0.56, 0.54, 0.76, 0.72, 2.74, 6.22),
    mats.mossyStone,
  )
  chimneyFlue.position.set(HEARTH_X, 0, HEARTH_Z - 0.1)
  chimneyFlue.castShadow = true
  hearthGroup.add(chimneyFlue)

  const sootCrown = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.66), mats.sootCharcoal)
  sootCrown.position.set(HEARTH_X, 6.28, HEARTH_Z - 0.1)
  hearthGroup.add(sootCrown)

  // Warm Forge Hearth PointLight (coupled to snap.hearthGlow01, castShadow = false)
  const hearthPointLight = new THREE.PointLight('#ff842e', 2.4, 16, 1.6)
  hearthPointLight.castShadow = false
  hearthPointLight.position.set(HEARTH_X, 1.38, HEARTH_Z + 0.18)
  hearthGroup.add(hearthPointLight)

  // 14 Rising Warm Gouache Ember Motes
  const moteGeo = new THREE.OctahedronGeometry(0.022, 0)
  const emberMoteInst = new THREE.InstancedMesh(moteGeo, mats.emberMote, EMBER_MOTE_COUNT)
  emberMoteInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  emberMoteInst.frustumCulled = false
  hearthGroup.add(emberMoteInst)

  return {
    bellowsGroup,
    hearthGroup,
    refs: {
      bellowsLeftLeaf: left.leafPivot,
      bellowsRightLeaf: right.leafPivot,
      bellowsLeftAccordion: left.accordionGroup,
      bellowsRightAccordion: right.accordionGroup,
      bellowsLeftRod,
      bellowsRightRod,
      coalBedMesh,
      hearthPointLight,
      emberMoteInst,
    },
  }
}

// ============================================================================
// Sub-Assembly 11 & 12: 4-Wiper Helve Trip-Hammer, Anvil, Sparks & Tool Bench
// ============================================================================

interface HammerAndSparksRefs {
  tripHammerHelvePivot: THREE.Group
  hotBilletMesh: THREE.Mesh
  sparkInst: THREE.InstancedMesh
}

function buildTripHammerAnvilAndTools(mats: MillForgeMaterials): {
  hammerGroup: THREE.Group
  benchGroup: THREE.Group
  refs: HammerAndSparksRefs
} {
  const hammerGroup = new THREE.Group()
  hammerGroup.name = 'camHelveTripHammerAndAnvil'
  const floorY = 0.24

  // 1. Timber Fulcrum Stanchion at (x = +3.55m, z = -1.15m, trunnion y = 1.28m)
  for (const sx of [-0.2, 0.2]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.26, 0.26), mats.ironwoodDark)
    cheek.position.set(HAMMER_X + sx, floorY + 0.63, HAMMER_PIVOT_Z)
    cheek.castShadow = true
    cheek.receiveShadow = true
    hammerGroup.add(cheek)

    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.68, 0.1), mats.warmTimber)
    brace.position.set(HAMMER_X + sx, floorY + 0.34, HAMMER_PIVOT_Z - 0.22)
    brace.rotation.x = 0.56
    hammerGroup.add(brace)
  }

  const trunnionPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.048, 0.58, 12),
    mats.forgedIron,
  )
  trunnionPin.rotation.z = Math.PI * 0.5
  trunnionPin.position.set(HAMMER_X, HAMMER_PIVOT_Y, HAMMER_PIVOT_Z)
  hammerGroup.add(trunnionPin)

  // 2. Iron-Banded Hardwood Helve Beam + Heavy Forged-Iron Hammer Head
  //    At gamma = 0, hammer face rests flush at y = 0.945m atop the hot billet!
  const tripHammerHelvePivot = new THREE.Group()
  tripHammerHelvePivot.name = 'tripHammerHelvePivot'
  tripHammerHelvePivot.position.set(HAMMER_X, HAMMER_PIVOT_Y, HAMMER_PIVOT_Z)

  const helveBeam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.19, 2.02), mats.cogHardwood)
  helveBeam.position.set(0, 0, 0.82)
  helveBeam.castShadow = true
  tripHammerHelvePivot.add(helveBeam)

  for (const bz of [0.12, 0.58, 1.08, 1.48]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.198, 0.208, 0.055), mats.forgedIron)
    band.position.set(0, 0, bz)
    tripHammerHelvePivot.add(band)
  }

  // Forged-iron belly cam wear-shoe engaged by the 4-wiper cam drum
  const wearShoe = new THREE.Mesh(
    new THREE.BoxGeometry(0.19, 0.045, 0.36),
    mats.forgedIronWornEdge,
  )
  wearShoe.position.set(0, -0.105, 0.76)
  tripHammerHelvePivot.add(wearShoe)

  // Massive forged-iron hammer head (`z_local = +1.60m`, striking face at `y_local = -0.335m` -> world `y = 0.945m`)
  const hammerHeadBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.42, 0.25),
    mats.forgedIron,
  )
  hammerHeadBody.position.set(0, -0.11, HAMMER_HEAD_LOCAL_Z)
  hammerHeadBody.castShadow = true
  tripHammerHelvePivot.add(hammerHeadBody)

  const strikingFace = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.035, 0.22),
    mats.forgedIronWornEdge,
  )
  strikingFace.position.set(0, -0.318, HAMMER_HEAD_LOCAL_Z)
  tripHammerHelvePivot.add(strikingFace)

  hammerGroup.add(tripHammerHelvePivot)

  // 3. Banded Ironwood Stump + Horned Forged-Iron Anvil + Glowing Billet (`x = +3.55, z = +0.45`)
  const anvilStump = new THREE.Mesh(
    new THREE.CylinderGeometry(0.29, 0.33, 0.46, 14),
    mats.ironwoodDark,
  )
  anvilStump.position.set(HAMMER_X, floorY + 0.23, ANVIL_Z)
  anvilStump.castShadow = true
  anvilStump.receiveShadow = true
  hammerGroup.add(anvilStump)

  const stumpHoop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.305, 0.305, 0.045, 14),
    mats.forgedIron,
  )
  stumpHoop.position.set(HAMMER_X, floorY + 0.38, ANVIL_Z)
  hammerGroup.add(stumpHoop)

  const anvilFoot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.28), mats.forgedIron)
  anvilFoot.position.set(HAMMER_X, 0.73, ANVIL_Z)
  anvilFoot.castShadow = true
  hammerGroup.add(anvilFoot)

  const anvilWaist = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.19), mats.forgedIron)
  anvilWaist.position.set(HAMMER_X, 0.8, ANVIL_Z)
  anvilWaist.castShadow = true
  hammerGroup.add(anvilWaist)

  const anvilTopBody = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.22), mats.forgedIron)
  anvilTopBody.position.set(HAMMER_X + 0.03, 0.865, ANVIL_Z)
  anvilTopBody.castShadow = true
  hammerGroup.add(anvilTopBody)

  const anvilFacePlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.47, 0.016, 0.21),
    mats.forgedIronWornEdge,
  )
  anvilFacePlate.position.set(HAMMER_X + 0.03, 0.896, ANVIL_Z)
  hammerGroup.add(anvilFacePlate)

  // Tapered conical round horn pointing -X (`mũi đe tròn`)
  const anvilHorn = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.28, 12), mats.forgedIron)
  anvilHorn.rotation.z = Math.PI * 0.5
  anvilHorn.position.set(HAMMER_X - 0.33, 0.865, ANVIL_Z)
  anvilHorn.castShadow = true
  hammerGroup.add(anvilHorn)

  // Glowing Hot Iron Billet (`y = 0.904 .. 0.945m`) + Blacksmith Tongs gripping it
  const hotBilletMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.042, 0.085),
    mats.hotBillet,
  )
  hotBilletMesh.name = 'hotBilletMesh'
  hotBilletMesh.position.set(HAMMER_X, 0.924, ANVIL_Z)
  hotBilletMesh.rotation.y = 0.18
  hammerGroup.add(hotBilletMesh)

  for (const sy of [-0.012, 0.012]) {
    const tongRein = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.62, 6),
      mats.forgedIron,
    )
    tongRein.rotation.x = Math.PI * 0.5 - 0.14
    tongRein.rotation.z = -0.22
    tongRein.position.set(HAMMER_X + 0.16, 0.88 + sy, ANVIL_Z + 0.34)
    hammerGroup.add(tongRein)
  }

  // 28 Pre-Allocated Ballistic Gouache Streak Sparks (`InstancedMesh`)
  const sparkGeo = new THREE.OctahedronGeometry(0.016, 0)
  sparkGeo.scale(0.85, 4.2, 0.85) // Elongated along +Y so quaternion alignment stretches along velocity!
  const sparkInst = new THREE.InstancedMesh(sparkGeo, mats.forgeSpark, SPARK_COUNT)
  sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  sparkInst.frustumCulled = false
  // Pre-allocate instanceColor buffer once so sparks cool marigold -> vermilion with zero GC
  for (let i = 0; i < SPARK_COUNT; i++) {
    sparkInst.setColorAt(i, _colSparkHot)
  }
  if (sparkInst.instanceColor) {
    sparkInst.instanceColor.setUsage(THREE.DynamicDrawUsage)
  }
  hammerGroup.add(sparkInst)

  // --------------------------------------------------------------------------
  // Sub-Assembly 12: Quench Barrel, Workbench, Tongs, Hand Hammers & Dao Quắm
  // --------------------------------------------------------------------------
  const benchGroup = new THREE.Group()
  benchGroup.name = 'blacksmithQuenchAndToolBench'

  // Hooped wooden water quench barrel (`thùng tôi thép`) at (x = +4.48, z = +0.55)
  const qx = 4.48
  const qz = 0.55
  const barrelBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.31, 0.27, 0.72, 16, 1, true),
    mats.wetFlumeWood,
  )
  barrelBody.position.set(qx, floorY + 0.36, qz)
  barrelBody.castShadow = true
  benchGroup.add(barrelBody)

  const barrelRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.305, 0.02, 7, 18),
    mats.wetFlumeWood,
  )
  barrelRim.rotation.x = Math.PI * 0.5
  barrelRim.position.set(qx, floorY + 0.72, qz)
  benchGroup.add(barrelRim)

  for (const hy of [0.16, 0.42, 0.64]) {
    const r = 0.27 + (hy / 0.72) * 0.042
    const hoop = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, 0.032, 16, 1, true),
      mats.forgedIron,
    )
    hoop.position.set(qx, floorY + hy, qz)
    benchGroup.add(hoop)
  }

  const quenchWater = new THREE.Mesh(new THREE.CircleGeometry(0.29, 16), mats.flumeJadeWater)
  quenchWater.rotation.x = -Math.PI * 0.5
  quenchWater.position.set(qx, floorY + 0.65, qz)
  benchGroup.add(quenchWater)

  // Heavy hardwood blacksmith workbench (`x = +4.95, z = -0.65 .. +1.55`)
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 2.15), mats.warmTimber)
  benchTop.position.set(4.95, floorY + 0.78, 0.45)
  benchTop.castShadow = true
  benchTop.receiveShadow = true
  benchGroup.add(benchTop)

  for (const lz of [-0.5, 1.4]) {
    for (const lx of [4.68, 5.22]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.76, 0.085), mats.ironwoodDark)
      leg.position.set(lx, floorY + 0.38, lz)
      leg.castShadow = true
      benchGroup.add(leg)
    }
  }

  // Forged Tày `dao quắm` curved bush knives on the workbench
  for (let k = 0; k < 3; k++) {
    const knife = new THREE.Group()
    knife.position.set(4.88 + (k % 2) * 0.08, floorY + 0.83, -0.22 + k * 0.34)
    knife.rotation.y = 0.35 - k * 0.22

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.022, 0.16, 8),
      mats.ironwoodDark,
    )
    handle.rotation.z = Math.PI * 0.5
    knife.add(handle)

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.008, 0.052), mats.forgedIron)
    blade.position.set(0.2, 0, 0.01)
    knife.add(blade)

    const curvedHookTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.008, 0.048),
      mats.forgedIronWornEdge,
    )
    curvedHookTip.position.set(0.36, 0, 0.032)
    curvedHookTip.rotation.y = -0.48
    knife.add(curvedHookTip)

    benchGroup.add(knife)
  }

  // Forged hand hammers & tongs on the bench
  for (let h = 0; h < 2; h++) {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.018, 0.38, 7),
      mats.cogHardwood,
    )
    shaft.rotation.x = Math.PI * 0.5
    shaft.rotation.z = 0.25 - h * 0.4
    shaft.position.set(4.92, floorY + 0.835, 0.85 + h * 0.32)
    benchGroup.add(shaft)

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.052, 0.052), mats.forgedIron)
    head.position.set(4.95, floorY + 0.845, 1.02 + h * 0.32)
    benchGroup.add(head)
  }

  // Woven bamboo lump-charcoal basket beside the hearth (`x = +4.42, z = -1.48`)
  const charBasket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.22, 0.42, 12),
    mats.bambooCulm,
  )
  charBasket.position.set(4.42, floorY + 0.21, -1.48)
  charBasket.castShadow = true
  benchGroup.add(charBasket)

  const charMound = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mats.sootCharcoal,
  )
  charMound.position.set(4.42, floorY + 0.4, -1.48)
  charMound.scale.y = 0.55
  benchGroup.add(charMound)

  return {
    hammerGroup,
    benchGroup,
    refs: {
      tripHammerHelvePivot,
      hotBilletMesh,
      sparkInst,
    },
  }
}

// ============================================================================
// Disposal Helper (Preserves Shared Cached CanvasTextures)
// ============================================================================

function disposeWorkshopGroup(root: THREE.Group, light: THREE.PointLight): void {
  const seenGeos = new Set<THREE.BufferGeometry>()
  const seenMats = new Set<THREE.Material>()
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !seenGeos.has(obj.geometry)) {
        seenGeos.add(obj.geometry)
        obj.geometry.dispose()
      }
      const mList = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mList) {
        if (m && !seenMats.has(m)) {
          seenMats.add(m)
          m.dispose()
        }
      }
    }
  })
  light.dispose()
}

// ============================================================================
// Main Public Builder: `createTayWatermillAndForgeGroup`
// ============================================================================

export function createTayWatermillAndForgeGroup(
  options: TayWatermillForgeOptions = {},
): TayWatermillForgeBuildResult {
  const rng = mulberry32(options.seed ?? 20261116)
  const mats = createMillForgeMaterials(options.sharedUniforms)
  const worldX = options.worldX ?? 0
  const worldZ = options.worldZ ?? 0

  const root = new THREE.Group()
  root.name = 'tay_watermill_and_forge'

  const lanternPivots: THREE.Group[] = []

  const { group: batteredStonePlinthAndTailrace, anim: tailraceAnim } =
    buildBatteredStonePlinthAndTailrace(mats, rng)
  const {
    headboxGroup: gorgeHeadboxAndSluiceGate,
    flumeGroup: elevatedWoodenFlumeAndJet,
    refs: sluiceRefs,
  } = buildSluiceFlumeAndHeadbox(mats)
  const {
    group: overshotHardwoodBambooWheel,
    wheelRotor,
    descendingCascadeVeil,
  } = buildOvershotWaterwheel(mats)
  const archedTailraceFootbridge = buildArchedTailraceFootbridge(mats, lanternPivots)
  const { group: taySawmillAndForgeTimberHall, cutawayRefs } = buildTaySawmillAndForgeTimberHall(
    mats,
    lanternPivots,
  )
  const { group: meshedWoodenGearTrainAndShafts, refs: gearRefs } =
    buildMeshedWoodenGearTrainAndShafts(mats)
  const { group: verticalFrameSawAndLogCarriage, refs: sawRefs } =
    buildVerticalFrameSawAndLogCarriage(mats)
  const {
    bellowsGroup: doubleChamberLeatherBellows,
    hearthGroup: stoneCoalHearthAndChimney,
    refs: hearthRefs,
  } = buildBellowsAndCoalHearth(mats)
  const {
    hammerGroup: camHelveTripHammerAndAnvil,
    benchGroup: blacksmithQuenchAndToolBench,
    refs: hammerRefs,
  } = buildTripHammerAnvilAndTools(mats)

  root.add(
    batteredStonePlinthAndTailrace,
    gorgeHeadboxAndSluiceGate,
    elevatedWoodenFlumeAndJet,
    overshotHardwoodBambooWheel,
    archedTailraceFootbridge,
    taySawmillAndForgeTimberHall,
    meshedWoodenGearTrainAndShafts,
    verticalFrameSawAndLogCarriage,
    doubleChamberLeatherBellows,
    stoneCoalHearthAndChimney,
    camHelveTripHammerAndAnvil,
    blacksmithQuenchAndToolBench,
  )

  const namedNodes: Record<string, THREE.Object3D> = {
    batteredStonePlinthAndTailrace,
    gorgeHeadboxAndSluiceGate,
    elevatedWoodenFlumeAndJet,
    overshotHardwoodBambooWheel,
    archedTailraceFootbridge,
    taySawmillAndForgeTimberHall,
    meshedWoodenGearTrainAndShafts,
    verticalFrameSawAndLogCarriage,
    doubleChamberLeatherBellows,
    stoneCoalHearthAndChimney,
    camHelveTripHammerAndAnvil,
    blacksmithQuenchAndToolBench,
    sluiceGateLeaf: sluiceRefs.sluiceGateLeaf,
    sluiceHandwheel: sluiceRefs.sluiceHandwheel,
    wheelRotor,
    mainDriveShaft: gearRefs.mainDriveShaft,
    sawFrameSash: sawRefs.sawFrameSash,
    logCarriageGroup: sawRefs.logCarriageGroup,
    bellowsLeftLeaf: hearthRefs.bellowsLeftLeaf,
    bellowsRightLeaf: hearthRefs.bellowsRightLeaf,
    coalBedMesh: hearthRefs.coalBedMesh,
    camDrumRotor: gearRefs.camDrumRotor,
    tripHammerHelvePivot: hammerRefs.tripHammerHelvePivot,
    hotBilletMesh: hammerRefs.hotBilletMesh,
    cutawayRoofFrontGroup: cutawayRefs.cutawayRoofFrontGroup,
    shutterLeftGroup: cutawayRefs.shutterLeftGroup,
    shutterRightGroup: cutawayRefs.shutterRightGroup,
    shutterWestGroup: cutawayRefs.shutterWestGroup,
  }

  // --------------------------------------------------------------------------
  // Pre-Allocated Zero-GC Particle Buffers (Sparks, Sawdust, Embers, Splash)
  // --------------------------------------------------------------------------
  const sparkActive = new Uint8Array(SPARK_COUNT)
  const sparkAge = new Float32Array(SPARK_COUNT)
  const sparkLife = new Float32Array(SPARK_COUNT)
  const sparkPx = new Float32Array(SPARK_COUNT)
  const sparkPy = new Float32Array(SPARK_COUNT)
  const sparkPz = new Float32Array(SPARK_COUNT)
  const sparkVx = new Float32Array(SPARK_COUNT)
  const sparkVy = new Float32Array(SPARK_COUNT)
  const sparkVz = new Float32Array(SPARK_COUNT)
  let sparkCursor = 0
  let sparkSeedState = (options.seed ?? 20261116) ^ 0x51a7c3

  const nextSparkRand = (): number => {
    sparkSeedState = (sparkSeedState + 0x6d2b79f5) | 0
    let t = Math.imul(sparkSeedState ^ (sparkSeedState >>> 15), 1 | sparkSeedState)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  let swayX = 0
  let swayZ = 0

  const forgeArtisanSync: TayForgeArtisanSyncState = {
    camShaftAngleRad: 0,
    wheelOmegaRadS: 0,
    hammerAngleRad: 0,
    hammerIsFreeFalling: false,
    billetGlow01: 0,
    hearthGlow01: 0,
    anvilImpactVelocity: 0,
  }
  root.userData.tayForgeLiveSync = forgeArtisanSync

  const alignPitmanLink = (
    mesh: THREE.Mesh,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
  ): void => {
    mesh.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5)
    _scratchDir.set(x2 - x1, y2 - y1, z2 - z1)
    const len = Math.max(0.01, _scratchDir.length())
    _scratchDir.multiplyScalar(1 / len)
    _scratchQuat.setFromUnitVectors(_scratchUp, _scratchDir)
    mesh.quaternion.copy(_scratchQuat)
    mesh.scale.set(1, len, 1)
  }

  // --------------------------------------------------------------------------
  // Zero-GC Per-Frame Coupled Mechanics Updater
  // --------------------------------------------------------------------------
  const updateMechanics = (
    rawDt: number,
    elapsed: number,
    snap: Readonly<NaHangCoupledMechanicsSnapshot>,
  ): void => {
    const dt = Math.max(0, Math.min(0.1, rawDt))

    // 1. Sluice Gate Leaf, Handwheel & Advected Flume / Pour Jet / Wet Sheen
    sluiceRefs.sluiceGateLeaf.position.y =
      sluiceRefs.sluiceGateBaseY + snap.sluiceGateLift01 * 0.62
    sluiceRefs.sluiceHandwheel.rotation.x = snap.sluiceGateLift01 * Math.PI * 3.5

    const flow = clamp01(snap.flumeFlowAtWheel01)
    mats.wetFlumeWood.roughness = 0.54 - 0.2 * flow
    mats.wetFlumeWood.color.copy(_colWetWoodDry).lerp(_colWetWoodSoaked, 0.35 + 0.65 * flow)

    const sheetScaleY = 0.06 + 0.94 * flow
    sluiceRefs.flumeWaterSheet.scale.y = sheetScaleY
    sluiceRefs.flumeWaterSheet.position.y = 0.03 + 0.085 * sheetScaleY
    sluiceRefs.flumeFoamRibbon.visible = flow > 0.03
    sluiceRefs.flumeFoamRibbon.position.y = 0.035 + 0.17 * sheetScaleY
    sluiceRefs.flumeFoamRibbon.scale.x = 0.35 + 0.65 * flow

    const jetVisible = flow > 0.012
    sluiceRefs.lipPourJetMesh.visible = jetVisible
    sluiceRefs.lipFoamCrestMesh.visible = flow > 0.04
    descendingCascadeVeil.visible = flow > 0.03
    if (jetVisible) {
      const jThickness = 0.18 + 0.82 * flow
      sluiceRefs.lipPourJetMesh.scale.set(2.35 * (0.55 + 0.45 * flow), 0.65 * jThickness, 1.0)
      sluiceRefs.lipPourJetMesh.position.x =
        WHEEL_CENTER_X * (1 - sluiceRefs.lipPourJetMesh.scale.x)
      sluiceRefs.lipFoamCrestMesh.scale.set(2.6 * (0.45 + 0.55 * flow), 0.42 * jThickness, 1.0)
      sluiceRefs.lipFoamCrestMesh.position.x =
        WHEEL_CENTER_X * (1 - sluiceRefs.lipFoamCrestMesh.scale.x)
      descendingCascadeVeil.scale.set(4.2 * (0.4 + 0.6 * flow), jThickness, jThickness)
      descendingCascadeVeil.position.x = WHEEL_CENTER_X * (1 - descendingCascadeVeil.scale.x)
    }

    // Top-of-wheel splash droplets & tailrace whitewater boil
    for (let i = 0; i < SPLASH_DROP_COUNT; i++) {
      if (flow <= 0.03) {
        _scratchDummy.position.set(WHEEL_CENTER_X, 0.1, MAIN_SHAFT_Z)
        _scratchDummy.scale.setScalar(0)
      } else {
        const u = (elapsed * (1.8 + (i % 3) * 0.35) + i / SPLASH_DROP_COUNT) % 1
        const side = i % 2 === 0 ? -1 : 1
        _scratchDummy.position.set(
          WHEEL_CENTER_X + side * (0.14 + (i % 4) * 0.08 + u * 0.18),
          3.48 + u * 0.26 - u * u * 0.52,
          -0.08 + u * 0.46,
        )
        const s = Math.sin(u * Math.PI) * (0.5 + 0.65 * flow)
        _scratchDummy.scale.setScalar(s)
      }
      _scratchDummy.rotation.set(0, 0, 0)
      _scratchDummy.updateMatrix()
      sluiceRefs.splashDropInst.setMatrixAt(i, _scratchDummy.matrix)
    }
    sluiceRefs.splashDropInst.instanceMatrix.needsUpdate = true

    for (let i = 0; i < tailraceAnim.boilPuffs.length; i++) {
      const pulse = 1.0 + 0.16 * Math.sin(elapsed * 4.2 + i * 1.1)
      const boilScale = (0.35 + 0.72 * flow) * pulse
      tailraceAnim.boilPuffs[i].scale.set(1.25 * boilScale, 0.42 * boilScale, 1.15 * boilScale)
    }

    // 2. Overshot Millwheel, Continuous Main Shaft & Meshed Gear Train
    wheelRotor.rotation.x = snap.wheelAngleRad
    gearRefs.mainDriveShaft.rotation.x = snap.mainShaftAngleRad
    gearRefs.sawCounterShaft.rotation.x = snap.sawPinionAngleRad
    gearRefs.sawZCrankShaft.rotation.z = -snap.sawPinionAngleRad
    gearRefs.bellowsSubShaft.rotation.x = snap.bellowsShaftAngleRad
    gearRefs.camSubShaft.rotation.x = snap.camShaftAngleRad

    // 3. Exact `0.000m`-Pinned Vertical Slider-Crank Frame-Saw & Log Carriage
    const pinWorldX = SAW_CRANK_X + snap.sawCrankPinX
    const pinWorldY = SAW_SUBSHAFT_Y + snap.sawCrankPinY
    const crossWorldY = SAW_SUBSHAFT_Y + snap.sawCrossheadY

    sawRefs.sawConnectingRod.position.set(
      (pinWorldX + SAW_CRANK_X) * 0.5,
      (pinWorldY + crossWorldY) * 0.5,
      SAW_CRANK_Z,
    )
    sawRefs.sawConnectingRod.rotation.z = snap.sawRodTiltRad

    sawRefs.sawFrameSash.position.set(0, crossWorldY, SAW_BLADE_Z)
    sawRefs.logCarriageGroup.position.z = -0.62 + snap.logCarriageAdvanceM * 0.62
    sawRefs.ratchetWheel.rotation.x = -snap.logCarriageAdvanceM * 6.5
    sawRefs.feedPawlPivot.rotation.x = snap.sawIsCuttingDownstroke ? 0.14 : -0.1

    const dustIntensity = clamp01(snap.sawdustIntensity01)
    for (let i = 0; i < SAWDUST_COUNT; i++) {
      if (dustIntensity <= 0.02) {
        _scratchDummy.position.set(SAW_LOG_X, 0.28, SAW_BLADE_Z)
        _scratchDummy.scale.setScalar(0)
      } else {
        const u = (elapsed * (2.2 + (i % 4) * 0.3) + i / SAWDUST_COUNT) % 1
        const spreadX = ((i % 5) - 2) * 0.045 * u
        const spreadZ = ((i % 3) - 1) * 0.055 * u + 0.04
        _scratchDummy.position.set(
          SAW_LOG_X + spreadX,
          1.06 - u * u * 0.72,
          SAW_BLADE_Z + spreadZ,
        )
        const s = Math.sin(u * Math.PI) * (0.45 + 0.75 * dustIntensity)
        _scratchDummy.scale.setScalar(s)
      }
      _scratchDummy.rotation.set(elapsed * 2.0 + i, i * 0.8, 0)
      _scratchDummy.updateMatrix()
      sawRefs.sawdustInst.setMatrixAt(i, _scratchDummy.matrix)
    }
    sawRefs.sawdustInst.instanceMatrix.needsUpdate = true

    // 4. Double-Chamber Pleated Leather Bellows -> Hearth Blackbody Glow & PointLight
    const leftComp = clamp01(snap.bellowsLeftCompression01)
    const rightComp = clamp01(snap.bellowsRightCompression01)

    hearthRefs.bellowsLeftLeaf.rotation.x = -0.28 + leftComp * 0.3
    hearthRefs.bellowsRightLeaf.rotation.x = -0.28 + rightComp * 0.3
    hearthRefs.bellowsLeftAccordion.scale.y = 1.0 - 0.56 * leftComp
    hearthRefs.bellowsRightAccordion.scale.y = 1.0 - 0.56 * rightComp

    const phiBel = snap.bellowsShaftAngleRad
    const cosBel = Math.cos(phiBel)
    const sinBel = Math.sin(phiBel)
    alignPitmanLink(
      hearthRefs.bellowsLeftRod,
      BELLOWS_LEFT_X,
      BELLOWS_SUBSHAFT_Y - 0.13 * cosBel,
      MAIN_SHAFT_Z - 0.13 * sinBel,
      BELLOWS_LEFT_X,
      0.72 + 0.18 + Math.sin(hearthRefs.bellowsLeftLeaf.rotation.x) * 0.76,
      -1.18 - 0.38 + Math.cos(hearthRefs.bellowsLeftLeaf.rotation.x) * 0.76,
    )
    alignPitmanLink(
      hearthRefs.bellowsRightRod,
      BELLOWS_RIGHT_X,
      BELLOWS_SUBSHAFT_Y + 0.13 * cosBel,
      MAIN_SHAFT_Z + 0.13 * sinBel,
      BELLOWS_RIGHT_X,
      0.72 + 0.18 + Math.sin(hearthRefs.bellowsRightLeaf.rotation.x) * 0.76,
      -1.18 - 0.38 + Math.cos(hearthRefs.bellowsRightLeaf.rotation.x) * 0.76,
    )

    // Miyazaki Gouache Blackbody Hearth Embers + Forge PointLight
    const hGlow = clamp01(snap.hearthGlow01)
    sampleGouacheBlackbody(hGlow, mats.coalBedEmbers.emissive)
    mats.coalBedEmbers.color.copy(_colCoalBaseCold).lerp(_colCoalBaseHot, hGlow)
    mats.coalBedEmbers.emissiveIntensity = 0.55 + 1.85 * hGlow

    const draftShimmer = 0.96 + 0.04 * Math.sin(elapsed * 10.7) * Math.cos(elapsed * 6.9)
    hearthRefs.hearthPointLight.intensity = (0.45 + 3.2 * hGlow) * draftShimmer

    for (let i = 0; i < EMBER_MOTE_COUNT; i++) {
      const u = (elapsed * (0.34 + 0.45 * hGlow + (i % 3) * 0.06) + i / EMBER_MOTE_COUNT) % 1
      const swirl = elapsed * 1.9 + i * 1.7
      const rad = 0.12 + 0.14 * (1 - u * 0.5)
      _scratchDummy.position.set(
        HEARTH_X + Math.cos(swirl) * rad,
        1.04 + u * 1.55,
        HEARTH_Z + Math.sin(swirl) * rad * 0.85,
      )
      const s = Math.sin(u * Math.PI) * (0.3 + 0.85 * hGlow)
      _scratchDummy.scale.setScalar(s)
      _scratchDummy.rotation.set(swirl, u * 3.1, 0)
      _scratchDummy.updateMatrix()
      hearthRefs.emberMoteInst.setMatrixAt(i, _scratchDummy.matrix)
    }
    hearthRefs.emberMoteInst.instanceMatrix.needsUpdate = true

    // 5. 4-Wiper Cam-Driven Helve Trip-Hammer, Glowing Billet & 28 Ballistic Sparks
    hammerRefs.tripHammerHelvePivot.rotation.x = -Math.max(0, snap.hammerAngleRad)

    const bGlow = clamp01(snap.billetGlow01)
    sampleGouacheBlackbody(bGlow, mats.hotBillet.emissive)
    mats.hotBillet.color.copy(_colCoalBaseCold).lerp(_colMarigold, bGlow)
    mats.hotBillet.emissiveIntensity = 0.48 + 2.05 * bGlow

    // Sync anvil billet micro-turn during cam-wiper lift window & publish live state to child blacksmith artisan
    const camSectorSpan = (Math.PI * 2) / CAM_WIPER_COUNT
    const camSectorU =
      (((Math.abs(snap.camShaftAngleRad) % camSectorSpan) + camSectorSpan) % camSectorSpan) /
      camSectorSpan
    if (snap.wheelOmegaRadS > 0.04 && camSectorU > 0.04 && camSectorU < 0.34) {
      const turnPulse = Math.sin(((camSectorU - 0.04) / 0.3) * Math.PI)
      hammerRefs.hotBilletMesh.rotation.y = 0.18 + turnPulse * 0.16
      hammerRefs.hotBilletMesh.rotation.z = turnPulse * 0.06
    } else {
      hammerRefs.hotBilletMesh.rotation.y = 0.18
      hammerRefs.hotBilletMesh.rotation.z = 0
    }

    forgeArtisanSync.camShaftAngleRad = snap.camShaftAngleRad
    forgeArtisanSync.wheelOmegaRadS = snap.wheelOmegaRadS
    forgeArtisanSync.hammerAngleRad = snap.hammerAngleRad
    forgeArtisanSync.hammerIsFreeFalling = snap.hammerIsFreeFalling
    forgeArtisanSync.billetGlow01 = bGlow
    forgeArtisanSync.hearthGlow01 = hGlow
    forgeArtisanSync.anvilImpactVelocity = snap.anvilImpactVelocity

    if (snap.anvilImpactVelocity > 0) {
      const burstCount = Math.min(
        SPARK_COUNT,
        Math.max(14, Math.round(12 + snap.anvilImpactVelocity * 3.6)),
      )
      const speedScale = 0.85 + Math.min(1.6, snap.anvilImpactVelocity * 0.24)
      for (let b = 0; b < burstCount; b++) {
        const idx = sparkCursor
        sparkCursor = (sparkCursor + 1) % SPARK_COUNT
        const az = (b / burstCount) * Math.PI * 2 + (nextSparkRand() - 0.5) * 0.45
        const hSpeed = (1.35 + nextSparkRand() * 2.45) * speedScale
        sparkActive[idx] = 1
        sparkAge[idx] = 0
        sparkLife[idx] = 0.28 + nextSparkRand() * 0.34
        sparkPx[idx] = HAMMER_X + (nextSparkRand() - 0.5) * 0.1
        sparkPy[idx] = 0.945
        sparkPz[idx] = ANVIL_Z + (nextSparkRand() - 0.5) * 0.08
        sparkVx[idx] = Math.cos(az) * hSpeed
        sparkVy[idx] = (0.75 + nextSparkRand() * 1.85) * speedScale
        sparkVz[idx] = Math.sin(az) * hSpeed
      }
    }

    let colorDirty = false
    for (let i = 0; i < SPARK_COUNT; i++) {
      if (sparkActive[i] === 0) {
        _scratchDummy.position.set(HAMMER_X, 0.5, ANVIL_Z)
        _scratchDummy.scale.setScalar(0)
        _scratchDummy.updateMatrix()
        hammerRefs.sparkInst.setMatrixAt(i, _scratchDummy.matrix)
        continue
      }
      sparkAge[i] += dt
      if (sparkAge[i] >= sparkLife[i]) {
        sparkActive[i] = 0
        _scratchDummy.position.set(HAMMER_X, 0.5, ANVIL_Z)
        _scratchDummy.scale.setScalar(0)
        _scratchDummy.updateMatrix()
        hammerRefs.sparkInst.setMatrixAt(i, _scratchDummy.matrix)
        continue
      }

      sparkVy[i] -= 9.8 * dt
      sparkPx[i] += sparkVx[i] * dt
      sparkPy[i] += sparkVy[i] * dt
      sparkPz[i] += sparkVz[i] * dt

      // Floor bounce across the sandstone forge cobbles
      if (sparkPy[i] < 0.265 && sparkVy[i] < 0) {
        sparkPy[i] = 0.265
        sparkVy[i] = -sparkVy[i] * 0.3
        sparkVx[i] *= 0.78
        sparkVz[i] *= 0.78
      }

      const life01 = sparkAge[i] / sparkLife[i]
      const fade = 1.0 - life01
      _scratchDir.set(sparkVx[i], sparkVy[i], sparkVz[i])
      const speed = _scratchDir.length()
      if (speed > 1e-3) {
        _scratchDir.multiplyScalar(1 / speed)
        _scratchQuat.setFromUnitVectors(_scratchUp, _scratchDir)
      } else {
        _scratchQuat.identity()
      }

      _scratchDummy.position.set(sparkPx[i], sparkPy[i], sparkPz[i])
      _scratchDummy.quaternion.copy(_scratchQuat)
      const streakStretch = Math.min(2.1, 0.55 + speed * 0.28) * fade
      _scratchDummy.scale.set(0.85 * fade, streakStretch, 0.85 * fade)
      _scratchDummy.updateMatrix()
      hammerRefs.sparkInst.setMatrixAt(i, _scratchDummy.matrix)

      if (life01 < 0.45) {
        _scratchColor.copy(_colSparkHot).lerp(_colSparkMid, life01 / 0.45)
      } else {
        _scratchColor.copy(_colSparkMid).lerp(_colSparkCool, (life01 - 0.45) / 0.55)
      }
      hammerRefs.sparkInst.setColorAt(i, _scratchColor)
      colorDirty = true
    }
    hammerRefs.sparkInst.instanceMatrix.needsUpdate = true
    if (colorDirty && hammerRefs.sparkInst.instanceColor) {
      hammerRefs.sparkInst.instanceColor.needsUpdate = true
    }

    // 6. [C] Smooth Architectural Cutaway Roof Flap & Strap-Hinged Wall Shutters
    const cut = clamp01(snap.cutawayAmount01)
    cutawayRefs.cutawayRoofFrontGroup.rotation.x = -1.38 * cut
    cutawayRefs.shutterLeftGroup.rotation.y = -2.0 * cut
    cutawayRefs.shutterRightGroup.rotation.y = 2.0 * cut
    cutawayRefs.shutterWestGroup.rotation.y = 2.0 * cut

    // 7. Coherent Traveling Wind Sway on Workshop Bamboo Lanterns
    const gust = sampleTravelingWindGust(worldX, worldZ, elapsed)
    const damp = 1.0 - Math.exp(-7.0 * Math.max(0.001, dt || 0.016))
    swayX += (Math.sin(elapsed * 2.05) * 0.075 * gust - swayX) * damp
    swayZ += (Math.cos(elapsed * 1.65) * 0.1 * gust - swayZ) * damp
    for (let i = 0; i < lanternPivots.length; i++) {
      const sign = i % 2 === 0 ? 1 : -0.85
      lanternPivots[i].rotation.x = swayX * sign
      lanternPivots[i].rotation.z = swayZ * sign
    }
  }

  // Initialize all kinematic nodes & InstancedMesh matrices immediately at build time
  const initController = createNaHangCoupledMechanics()
  updateMechanics(0.016, 0, initController.snapshot)

  // --------------------------------------------------------------------------
  // World-Space Camera Focus Presets (1: Sluice & Wheel, 2: Cutaway Gears, 3: Anvil Close-Up)
  // --------------------------------------------------------------------------
  const getFocusPose = (
    view: 'sluice_wheel' | 'sawmill_cutaway' | 'forge_anvil_closeup',
    outTarget: THREE.Vector3,
    outCamPos: THREE.Vector3,
  ): void => {
    root.updateWorldMatrix(true, false)
    if (view === 'sluice_wheel') {
      outTarget.set(-3.55, 2.35, -1.05)
      outCamPos.set(-8.15, 4.35, 4.25)
    } else if (view === 'sawmill_cutaway') {
      outTarget.set(0.15, 1.52, -0.25)
      outCamPos.set(-1.32, 2.55, 4.48)
    } else {
      // 2.28m close-up framing horned anvil, hot billet, striking hammer, 4-wiper cam, hearth & blacksmith
      outTarget.set(3.35, 1.08, 0.25)
      outCamPos.set(3.75, 1.62, 2.48)
    }
    root.localToWorld(outTarget)
    root.localToWorld(outCamPos)
  }

  return {
    spec: TAY_WATERMILL_FORGE_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials: mats.nocturnalMaterials,
    hearthPointLight: hearthRefs.hearthPointLight,
    forgeArtisanSync,
    updateMechanics,
    getFocusPose,
    dispose: () => disposeWorkshopGroup(root, hearthRefs.hearthPointLight),
  }
}
