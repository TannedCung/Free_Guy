import * as THREE from 'three'
import {
  disposeHydratedGlbClone,
  hydrateAaaLandmarkGroup,
} from '../SharedGlbAssetRegistry'
import type { AaaAnimationController } from '../AaaGlbRuntime'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import {
  createGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliGouacheMaterialParams,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'

// ============================================================================
// Phase 3 ObjectSculptSpec Constants (1:1 mapped to sculpt_spec.json)
// ============================================================================

const REF_PHOTOS = [
  'docs/na_hang_ghibli_refs/tay_dao_cultural_props/ref_01.jpg',
  'docs/na_hang_ghibli_refs/tay_dao_cultural_props/ref_02.jpg',
  'docs/na_hang_ghibli_refs/tay_dao_cultural_props/ref_03.jpg',
  'docs/na_hang_ghibli_refs/tay_dao_cultural_props/ref_04.jpg',
  'docs/na_hang_ghibli_refs/tay_dao_cultural_props/ref_05.jpg',
]

export const TAY_WATERWHEEL_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'tay_waterwheel_con_nuoc',
  realWorldName: 'Cọn nước người Tày Na Hang (Giant Bamboo River Waterwheel & Aqueduct)',
  boundsM: [7.6, 10.2, 5.8],
  topologyClasses: {
    riverBoulderCribSkirt: 'lofted-embankment',
    aFrameTimberTrestles: 'articulated-truss',
    hardwoodAxleHub: 'lathe-cylindrical',
    doubleBambooWheelRims: 'curved-ribbon',
    crossedRadialSpokes: 'instanced-repetition',
    wovenCurrentPaddles: 'instanced-repetition',
    angledBambooWaterTubes: 'instanced-repetition',
    elevatedBambooAqueduct: 'swept-channel',
  },
  detailInventory: {
    riverBoulderCribSkirt:
      'Mossy river-boulder & timber crib piers plunging from y = +0.45m down to y = -3.8m below local waterline for gap-free riverbed seating',
    aFrameTimberTrestles:
      'Twin rough-hewn river-timber A-frame trestles with cross-braced bamboo lashings cradling the axle journal at y = +3.4m',
    hardwoodAxleHub:
      'Lathe-turned seasoned ironwood axle log (trục cọn) with mortised spoke collars and rattan binding rings',
    doubleBambooWheelRims:
      'Twin parallel 6.4m-diameter curved golden-jade bamboo rims (vành cọn) joined by perimeter bamboo tie-bars',
    crossedRadialSpokes:
      '20 pairs of diagonally crossed split-bamboo radial spokes (nan cọn) tensioning the hub to both outer rims',
    wovenCurrentPaddles:
      '20 rectangular woven-bamboo current-catching paddles (phên đẩy nước) mounted radially around the outer rim',
    angledBambooWaterTubes:
      '20 hollow beveled bamboo water-lifting tubes (ống bương múc nước) lashed at a 38-degree diagonal across the outer rims',
    elevatedBambooAqueduct:
      'Split-bamboo receiving trough (máng tre hứng nước) at y = +5.85m feeding a sloped shoreward bamboo flume on forked X-posts plus warm nocturnal riverside lantern',
    pouringWaterArcDroplets:
      'Animated sparkling jade-cream water droplets & arcs pouring from rising ống bương tubes into the top receiving trough',
  },
  unseenSidesNote:
    'Reference photo ref_01 captures the riverfront and 3/4 upstream perspective of Tuyên Quang Tày bamboo waterwheels. Submerged boulder-crib footings (y = 0m to -3.8m) and the far-bank trestle leg are reconstructed symmetrically from traditional Tày hydraulic carpentry.',
  referencePhotos: REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 36, elevationDeg: 18, distanceScale: 1.55 },
}

export const CAY_NEU_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'cay_neu_ceremonial_pole',
  realWorldName: 'Cây Nêu Lễ Hội Lồng Tồng Người Tày Na Hang (Ceremonial Festival Bamboo Pole)',
  boundsM: [3.8, 13.3, 3.8],
  topologyClasses: {
    carvedLimestonePedestal: 'sloped-prism',
    curvedSegmentedBambooCulm: 'swept-channel',
    bambooNodalRings: 'instanced-repetition',
    cosmicSunMoonHoop: 'curved-ribbon',
    quaConAndFiveColorRibbons: 'curved-ribbon',
    bambooWindChimesAndTalismans: 'lathe-cylindrical',
    festivalBannerAndLantern: 'lathe-cylindrical',
  },
  detailInventory: {
    carvedLimestonePedestal:
      'Octagonal carved buff-limestone & compacted-earth ceremonial pedestal extending from y = -3.5m skirt to y = +0.38m collar',
    marigoldBasePlanters:
      '4 earthenware pots brimming with golden Tết marigold & chrysanthemum blossoms arranged around the pole collar',
    curvedSegmentedBambooCulm:
      '9.8m tapering golden-jade bamboo culm with 22 sculpted nodal rings (đốt tre) curving into a graceful whip-tip arc at y = 7.5m..9.8m',
    apexBambooLeafSprigs:
      'Cluster of fresh jade-green bamboo leaf sprigs preserved at the 9.8m ceremonial pole crest',
    cosmicSunMoonHoop:
      'Suspended woven-bamboo cosmic hoop (vòng tre mặt trời nhật nguyệt) stretched with crimson & gold festive paper disk',
    quaConAndFiveColorRibbons:
      '5 embroidered diamond quả còn fabric balls with 5-color flowing silk ribbons (crimson, turmeric gold, indigo, jade, ivory)',
    bambooWindChimesAndTalismans:
      'Hanging hollow bamboo wind-chime tubes (khánh tre) and woven bamboo swallow/fish harvest talismans',
    festivalBannerAndLantern:
      'Vertical crimson-and-gold Lồng Tồng festive banner plus a warm amber nocturnal silk festival lantern',
  },
  unseenSidesNote:
    'Reference photos ref_02 and ref_03 show the full-height Na Hang Lồng Tồng cây nêu pole, curved leafy apex, cosmic hoop, diagonal ribbons, and embroidered quả còn tassels. Pedestal skirt (y = -3.5m..0m) is radially symmetric.',
  referencePhotos: REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 28, elevationDeg: 16, distanceScale: 1.5 },
}

export const THO_CAM_WORKSHOP_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'tho_cam_brocade_workshop',
  realWorldName: 'Khung Cửi & Giàn Phơi Vải Thổ Cẩm Tày - Dao (Traditional Loom & Brocade Pavilion)',
  boundsM: [6.8, 6.9, 5.2],
  topologyClasses: {
    stoneAndTimberTerracePlinth: 'lofted-embankment',
    bambooThatchAwning: 'sloped-prism',
    tayWoodenWeavingLoom: 'articulated-truss',
    steppedBrocadeDryingRacks: 'articulated-truss',
    drapedBrocadeTextiles: 'curved-ribbon',
    indigoDyeVats: 'lathe-cylindrical',
  },
  detailInventory: {
    stoneAndTimberTerracePlinth:
      'Dressed sandstone-and-timber artisan terrace platform with deep slope-safe stone skirt from y = -3.6m to +0.18m',
    bambooThatchAwning:
      'Half-pitched golden bamboo rafter & palm-thatch shade awning sheltering the wooden loom and warm nocturnal weaver lantern',
    tayWoodenWeavingLoom:
      'Articulated hardwood khung cửi gỗ with inclined warp-thread plane, tiered bamboo heddle rods (go cửi), reed beater, boat shuttle, and weaver bench',
    yarnSpoolBasket:
      'Woven rattan artisan basket stocked with indigo, madder crimson, marigold, and ivory dyed cotton yarn spools',
    steppedBrocadeDryingRacks:
      '3 tall stepped bamboo drying frames (sào phơi vải thổ cẩm) lashed with rattan crossbars at graduated heights (2.1m, 2.55m, 3.0m)',
    drapedBrocadeTextiles:
      '6 long double-sided CanvasTexture Tày & Red Dao geometric brocade banners with 8-pointed stars, diamonds, and twisted fringed hems',
    indigoDyeVats:
      'Pair of lathe-turned glazed earthenware indigo dye vats (chĩnh nhuộm chàm) filled with deep chàm dye bath and wooden stirring paddles',
  },
  unseenSidesNote:
    'Reference photos ref_03 and ref_04 show front-3/4 and side views of the Tày wooden loom and multi-rack geometric brocade displays. Rear awning posts and deep stone skirt (y = -3.6m..0m) follow vernacular craft-shed symmetry.',
  referencePhotos: REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 34, elevationDeg: 20, distanceScale: 1.55 },
}

export const DAO_FESTIVAL_BELL_DRUM_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'dao_festival_bell_drum',
  realWorldName: 'Chuông và Trống Lễ Hội Người Dao Na Hang (Dao Ceremonial Drum & Bell Courtyard)',
  boundsM: [6.4, 7.2, 5.6],
  topologyClasses: {
    circularStoneFestivalPlinth: 'lathe-cylindrical',
    carvedDragonDrumFrame: 'articulated-truss',
    ceremonialBarrelDrum: 'lathe-cylindrical',
    graduatedBronzeBellRack: 'lathe-cylindrical',
    ritualBrocadeAltarTable: 'sloped-prism',
    redDaoCeremonialArchBanner: 'curved-ribbon',
  },
  detailInventory: {
    circularStoneFestivalPlinth:
      'Circular dressed-limestone festival courtyard platform with carved stone curb and deep foundation skirt from y = -3.6m to +0.22m',
    carvedDragonDrumFrame:
      'Ornate mortised timber festival drum stand (giá trống chạm khắc) with upturned cloud/dragon crossbeam finials and mallet hooks',
    ceremonialBarrelDrum:
      'Barrel-staved crimson-lacquered wooden drum (trống tang gỗ) with buff cowhide heads, brass tack rings, golden sun-cloud motif, twisted red suspension cords, and twin padded mallets',
    graduatedBronzeBellRack:
      'Carved timber bell rack suspending 3 graduated lathe-sculpted cast-bronze ritual bells (chuông đồng người Dao) with crown loops & crimson silk tassels',
    hangingBrassCymbals:
      'Pair of lathe-profiled ceremonial brass cymbals (chập chỏa nhạc lễ) hung beside the bronze bells with braided red cords',
    ritualBrocadeAltarTable:
      'Red-brocade draped ritual altar table holding a handheld Dao Cấp Sắc bronze bell (lắc chuông), wooden divination blocks, and brass incense censer',
    redDaoCeremonialArchBanner:
      'Tall bamboo-and-timber Red Dao embroidered ceremonial gate-arch banner with crimson/gold geometric valance',
    nocturnalFestivalLanterns:
      'Twin warm amber silk-and-bamboo nocturnal festival lanterns flanking the ceremonial arch',
  },
  unseenSidesNote:
    'Reference photo ref_05 captures the Dao ceremonial barrel drum, brass cymbals, bronze bells with red tassels, and ritual scroll banners. Both cowhide drumheads, double-sided banners, and circular stone skirt (y = -3.6m..0m) are symmetric.',
  referencePhotos: REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 30, elevationDeg: 19, distanceScale: 1.55 },
}

// ============================================================================
// Public Options & BuildResult Interfaces
// ============================================================================

export interface CulturalPropBaseOptions {
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
  worldX?: number
  worldZ?: number
}

export interface AnimatedCulturalBuildResult extends HeroObjectBuildResult {
  update: (dt: number, elapsed: number) => void
  dispose: () => void
  setRiverFlowFactor?: (factor: number) => void
}

export interface TayWaterwheelOptions extends CulturalPropBaseOptions {
  wheelRpm?: number
  flowDirection?: 1 | -1
}
export interface TayWaterwheelBuildResult extends AnimatedCulturalBuildResult {
  setRiverFlowFactor: (factor: number) => void
}

export type CayNeuOptions = CulturalPropBaseOptions
export type CayNeuBuildResult = AnimatedCulturalBuildResult

export type ThoCamOptions = CulturalPropBaseOptions
export type ThoCamBuildResult = AnimatedCulturalBuildResult

export type DaoFestivalOptions = CulturalPropBaseOptions
export type DaoFestivalBuildResult = AnimatedCulturalBuildResult

// ============================================================================
// Shared Pigments, Zero-GC Scratch Primitives & Procedural CanvasTextures
// ============================================================================

const CULTURAL_PIGMENTS = {
  bambooGoldenJade: '#96a856',
  bambooSunlit: '#c7b06d',
  bambooNodeDark: '#6c5634',
  rattanCord: '#8c673c',
  daoCrimson: '#b8352c',
  madderRose: '#cc4d64',
  turmericGold: '#e0b13a',
  chamIndigoDeep: '#21314c',
  brocadeIvory: '#f1e8d4',
  jadeThread: '#3f8d5d',
  castBronze: '#8d7240',
  warmBrass: '#c3a355',
  cowhideBuff: '#dfd0ad',
  glazedJarBrown: '#694128',
} as const

const _scratchMat4 = new THREE.Matrix4()
const _scratchPos = new THREE.Vector3()
const _scratchQuat = new THREE.Quaternion()
const _scratchScale = new THREE.Vector3()
const _scratchEuler = new THREE.Euler()
const _textureCache = new Map<string, THREE.Texture>()

function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function getOrBuildCanvasTexture(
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
    const c = new THREE.Color(fallbackHex)
    const data = new Uint8Array([
      Math.round(c.r * 255),
      Math.round(c.g * 255),
      Math.round(c.b * 255),
      255,
    ])
    const fallback = new THREE.DataTexture(data, 1, 1)
    fallback.colorSpace = THREE.SRGBColorSpace
    fallback.needsUpdate = true
    _textureCache.set(key, fallback)
    return fallback
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx, width, height)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.needsUpdate = true
  _textureCache.set(key, tex)
  return tex
}

function getBambooWeaveTexture(variant: 'mat' | 'culm'): THREE.Texture {
  return getOrBuildCanvasTexture(
    `bamboo_${variant}_v1`,
    128,
    128,
    CULTURAL_PIGMENTS.bambooSunlit,
    (ctx, w, h) => {
      if (variant === 'culm') {
        ctx.fillStyle = '#a3b060'
        ctx.fillRect(0, 0, w, h)
        for (let x = 0; x < w; x += 3) {
          ctx.fillStyle = x % 6 === 0 ? 'rgba(92,108,48,0.28)' : 'rgba(218,202,132,0.24)'
          ctx.fillRect(x, 0, 2, h)
        }
        ctx.fillStyle = 'rgba(88,68,38,0.42)'
        ctx.fillRect(0, h - 6, w, 6)
        return
      }
      ctx.fillStyle = '#bfa36a'
      ctx.fillRect(0, 0, w, h)
      const step = 16
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const odd = ((x / step + y / step) & 1) === 1
          ctx.fillStyle = odd ? '#cca968' : '#9c864e'
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2)
          ctx.fillStyle = 'rgba(65,48,26,0.28)'
          ctx.fillRect(x, y, step, 1)
          ctx.fillRect(x, y, 1, step)
        }
      }
    },
    variant === 'mat' ? 2 : 1,
    variant === 'mat' ? 2 : 2,
  )
}

function getTayDaoBrocadeTexture(patternIdx: number): THREE.Texture {
  const idx = ((patternIdx % 6) + 6) % 6
  return getOrBuildCanvasTexture(
    `tay_dao_brocade_${idx}_v1`,
    128,
    256,
    CULTURAL_PIGMENTS.chamIndigoDeep,
    (ctx, w, h) => {
      const groundPalette = ['#1d2b44', '#2b1f38', '#1b2f3f', '#7a2224', '#1f2940', '#25334a']
      const accents = [
        ['#d94136', '#ebb93e', '#4aa366', '#f2ead7'],
        ['#cf4e68', '#f0c246', '#f4ede0', '#449872'],
        ['#e6b63b', '#d43c34', '#f2ead7', '#53a86b'],
        ['#f2ead7', '#ebb93e', '#263859', '#4aa366'],
        ['#d64550', '#49a66c', '#ecc044', '#f4ede0'],
        ['#ebb93e', '#cf4862', '#479c68', '#f2ead7'],
      ][idx]
      ctx.fillStyle = groundPalette[idx]
      ctx.fillRect(0, 0, w, h)

      // Warp thread micro-stripes & bright selvedge borders
      ctx.fillStyle = accents[0]
      ctx.fillRect(0, 0, 7, h)
      ctx.fillRect(w - 7, 0, 7, h)
      ctx.fillStyle = accents[1]
      ctx.fillRect(7, 0, 3, h)
      ctx.fillRect(w - 10, 0, 3, h)

      for (let bandY = 14; bandY < h - 18; bandY += 36) {
        ctx.fillStyle = accents[1]
        ctx.fillRect(10, bandY - 4, w - 20, 2)
        ctx.fillStyle = accents[2]
        ctx.fillRect(10, bandY + 22, w - 20, 2)

        for (let cx = 24; cx <= w - 24; cx += 26) {
          const cy = bandY + 9
          // Stepped Tày/Dao 8-pointed star & diamond lozenge
          ctx.fillStyle = accents[0]
          ctx.beginPath()
          ctx.moveTo(cx, cy - 9)
          ctx.lineTo(cx + 9, cy)
          ctx.lineTo(cx, cy + 9)
          ctx.lineTo(cx - 9, cy)
          ctx.closePath()
          ctx.fill()

          ctx.fillStyle = accents[3]
          ctx.fillRect(cx - 3, cy - 3, 6, 6)
          ctx.fillStyle = accents[1]
          ctx.fillRect(cx - 7, cy - 7, 3, 3)
          ctx.fillRect(cx + 4, cy - 7, 3, 3)
          ctx.fillRect(cx - 7, cy + 4, 3, 3)
          ctx.fillRect(cx + 4, cy + 4, 3, 3)
        }
      }
    },
  )
}

function getDaoDrumheadTexture(): THREE.Texture {
  return getOrBuildCanvasTexture(
    'dao_cowhide_drumhead_v1',
    128,
    128,
    CULTURAL_PIGMENTS.cowhideBuff,
    (ctx, w, h) => {
      const cx = w * 0.5
      const cy = h * 0.5
      ctx.fillStyle = '#dfd0ad'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = 'rgba(138,98,56,0.38)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(cx, cy, w * 0.44, 0, Math.PI * 2)
      ctx.stroke()

      // Red Dao 12-ray ceremonial sun & crimson ring
      ctx.strokeStyle = '#b8352c'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(cx, cy, w * 0.25, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = '#d69e32'
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(cx + Math.cos(a - 0.12) * 11, cy + Math.sin(a - 0.12) * 11)
        ctx.lineTo(cx + Math.cos(a) * 27, cy + Math.sin(a) * 27)
        ctx.lineTo(cx + Math.cos(a + 0.12) * 11, cy + Math.sin(a + 0.12) * 11)
        ctx.closePath()
        ctx.fill()
      }
      ctx.fillStyle = '#b8352c'
      ctx.beginPath()
      ctx.arc(cx, cy, 10, 0, Math.PI * 2)
      ctx.fill()
    },
  )
}

function getCeremonialBannerTexture(kind: 'cay_neu' | 'dao_scroll'): THREE.Texture {
  return getOrBuildCanvasTexture(
    `ceremonial_banner_${kind}_v1`,
    128,
    256,
    CULTURAL_PIGMENTS.daoCrimson,
    (ctx, w, h) => {
      ctx.fillStyle = kind === 'cay_neu' ? '#bd332b' : '#24324d'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#e4b53e'
      ctx.lineWidth = 6
      ctx.strokeRect(7, 7, w - 14, h - 14)
      ctx.fillStyle = kind === 'cay_neu' ? '#e6b83e' : '#c43830'
      ctx.fillRect(16, 20, w - 32, h - 40)
      ctx.fillStyle = kind === 'cay_neu' ? '#ad2b24' : '#e8be48'
      for (let y = 42; y < h - 42; y += 38) {
        ctx.beginPath()
        ctx.arc(w * 0.5, y, 13, 0, Math.PI * 2)
        ctx.fill()
      }
    },
  )
}

function makeMat(params: GhibliGouacheMaterialParams): THREE.MeshStandardMaterial {
  return createGhibliGouacheMaterial({
    roughness: 0.85,
    metalness: 0.02,
    ...params,
  })
}

function makeLanternGlowMat(
  sharedUniforms: GhibliShaderUniforms | undefined,
  nocturnalOut: THREE.MeshStandardMaterial[],
  tintHex = '#f7c568',
): THREE.MeshStandardMaterial {
  const mat = makeMat({
    color: tintHex,
    emissive: KAZUO_OGA_PALETTE.lanternAmber,
    emissiveIntensity: 0.85,
    roughness: 0.78,
    metalness: 0.01,
    sharedUniforms,
  })
  nocturnalOut.push(mat)
  return mat
}

function enableShadows(root: THREE.Object3D, cast = true, receive = true): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = cast
      obj.receiveShadow = receive
    }
  })
}

function disposeGroupResources(root: THREE.Object3D): void {
  const cachedTextures = new Set(_textureCache.values())
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial && m.map && !cachedTextures.has(m.map)) {
          m.map.dispose()
        }
        m?.dispose()
      }
    }
  })
}

// ============================================================================
// 1. CỌN NƯỚC NGƯỜI TÀY (Giant Bamboo River Waterwheel & Aqueduct)
// ============================================================================

export function createTayWaterwheelGroup(
  options: TayWaterwheelOptions = {},
): TayWaterwheelBuildResult {
  const rng = mulberry32(options.seed ?? 101)
  const shared = options.sharedUniforms
  const flowDir = options.flowDirection ?? 1
  const omegaRadPerSec = ((options.wheelRpm ?? 2.4) * Math.PI * 2) / 60

  const group = new THREE.Group()
  group.name = TAY_WATERWHEEL_SCULPT_SPEC.objectId
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  // Pass 4 Ghibli Matte Gouache Materials (created upfront for clean geometry binding)
  const matBoulder = makeMat({ color: KAZUO_OGA_PALETTE.riprapWarmGrey, roughness: 0.9, sharedUniforms: shared })
  const matMossStone = makeMat({ color: KAZUO_OGA_PALETTE.richMoss, roughness: 0.88, sharedUniforms: shared })
  const matDarkTimber = makeMat({ color: KAZUO_OGA_PALETTE.darkStiltTimber, roughness: 0.86, sharedUniforms: shared })
  const matHardwood = makeMat({ color: KAZUO_OGA_PALETTE.warmTimber, roughness: 0.82, sharedUniforms: shared })
  const matBambooCulm = makeMat({
    color: CULTURAL_PIGMENTS.bambooGoldenJade,
    map: getBambooWeaveTexture('culm'),
    roughness: 0.8,
    sharedUniforms: shared,
  })
  const matBambooAged = makeMat({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    map: getBambooWeaveTexture('culm'),
    roughness: 0.82,
    sharedUniforms: shared,
  })
  const matWovenPaddle = makeMat({
    color: CULTURAL_PIGMENTS.bambooSunlit,
    map: getBambooWeaveTexture('mat'),
    side: THREE.DoubleSide,
    roughness: 0.86,
    sharedUniforms: shared,
  })
  const matRattan = makeMat({ color: CULTURAL_PIGMENTS.rattanCord, roughness: 0.88, sharedUniforms: shared })
  const matTubeHollow = makeMat({ color: KAZUO_OGA_PALETTE.foliageInteriorAO, roughness: 0.92, sharedUniforms: shared })
  const matWaterDrop = makeMat({
    color: KAZUO_OGA_PALETTE.foamCream,
    emissive: KAZUO_OGA_PALETTE.waterShallowJade,
    emissiveIntensity: 0.16,
    roughness: 0.75,
    sharedUniforms: shared,
  })
  const matLanternGlow = makeLanternGlowMat(shared, nocturnalMaterials)

  const wheelRadius = 3.2
  const hubY = 3.4
  const halfRimZ = 0.34
  const spokePairs = 20

  // --- Pass 1: Blockout & Deep Riverbed Boulder-Crib Foundation Skirt (y = +0.45m .. -3.8m) ---
  const riverBoulderCribSkirt = new THREE.Group()
  riverBoulderCribSkirt.name = 'riverBoulderCribSkirt'
  namedNodes.riverBoulderCribSkirt = riverBoulderCribSkirt

  const cribProfile = new THREE.Shape()
  cribProfile.moveTo(-1.55, -3.8)
  cribProfile.lineTo(1.55, -3.8)
  cribProfile.lineTo(1.05, 0.45)
  cribProfile.lineTo(-1.05, 0.45)
  cribProfile.closePath()
  const cribGeo = new THREE.ExtrudeGeometry(cribProfile, { depth: 0.62, bevelEnabled: false })
  cribGeo.translate(0, 0, -0.31)

  for (const sideZ of [-0.78, 0.78]) {
    const cribMesh = new THREE.Mesh(cribGeo, matBoulder)
    cribMesh.position.set(0, 0, sideZ)
    riverBoulderCribSkirt.add(cribMesh)

    // Timber crib cross-logs & mossy river cobbles
    for (let ly = -1.2; ly <= 0.35; ly += 0.52) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.25, 8), matDarkTimber)
      log.rotation.z = Math.PI * 0.5
      log.position.set(0, ly, sideZ + (sideZ > 0 ? 0.24 : -0.24))
      riverBoulderCribSkirt.add(log)
    }
    for (let b = 0; b < 9; b++) {
      const cobble = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.24 + rng() * 0.18, 1),
        b % 3 === 0 ? matMossStone : matBoulder,
      )
      cobble.scale.set(1.25, 0.68, 0.95)
      cobble.position.set((rng() - 0.5) * 1.9, -0.15 + rng() * 0.52, sideZ + (rng() - 0.5) * 0.48)
      cobble.rotation.set(rng() * 0.5, rng() * Math.PI, rng() * 0.5)
      riverBoulderCribSkirt.add(cobble)
    }
  }
  group.add(riverBoulderCribSkirt)

  // --- Pass 2: Twin A-Frame River-Timber Trestles & Seasoned Hardwood Axle Hub ---
  const aFrameTimberTrestles = new THREE.Group()
  aFrameTimberTrestles.name = 'aFrameTimberTrestles'
  namedNodes.aFrameTimberTrestles = aFrameTimberTrestles

  const legLen = 4.55
  const legGeo = new THREE.CylinderGeometry(0.085, 0.125, legLen, 10)
  for (const sideZ of [-0.76, 0.76]) {
    for (const dirX of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, matDarkTimber)
      leg.position.set(dirX * 0.62, 1.72, sideZ)
      leg.rotation.z = dirX * 0.27
      aFrameTimberTrestles.add(leg)
    }
    const journalBlock = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.26, 0.42, 8),
      matHardwood,
    )
    journalBlock.rotation.z = Math.PI * 0.5
    journalBlock.position.set(0, hubY - 0.16, sideZ)
    aFrameTimberTrestles.add(journalBlock)

    const crossTie = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.65, 8), matBambooAged)
    crossTie.rotation.z = Math.PI * 0.5
    crossTie.position.set(0, 1.95, sideZ)
    aFrameTimberTrestles.add(crossTie)

    const lashing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.026, 6, 14), matRattan)
    lashing.position.set(0, hubY, sideZ)
    aFrameTimberTrestles.add(lashing)
  }
  // Longitudinal sway braces between the two A-frames outside the wheel sweep
  for (const dirX of [-1.05, 1.05]) {
    const swayBar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.68, 8), matBambooAged)
    swayBar.rotation.x = Math.PI * 0.5
    swayBar.position.set(dirX, 1.25, 0)
    aFrameTimberTrestles.add(swayBar)
  }
  group.add(aFrameTimberTrestles)

  // Wheel Rotor Pivot at (0, 3.4, 0)
  const wheelRotor = new THREE.Group()
  wheelRotor.name = 'wheelRotor'
  wheelRotor.position.set(0, hubY, 0)
  namedNodes.wheelRotor = wheelRotor
  group.add(wheelRotor)

  const hardwoodAxleHub = new THREE.Group()
  hardwoodAxleHub.name = 'hardwoodAxleHub'
  namedNodes.hardwoodAxleHub = hardwoodAxleHub
  const axleLathePts = [
    new THREE.Vector2(0.0, -1.06),
    new THREE.Vector2(0.11, -1.06),
    new THREE.Vector2(0.13, -0.44),
    new THREE.Vector2(0.23, -0.36),
    new THREE.Vector2(0.16, -0.26),
    new THREE.Vector2(0.15, 0.26),
    new THREE.Vector2(0.23, 0.36),
    new THREE.Vector2(0.13, 0.44),
    new THREE.Vector2(0.11, 1.06),
    new THREE.Vector2(0.0, 1.06),
  ]
  const axleGeo = new THREE.LatheGeometry(axleLathePts, 14)
  axleGeo.rotateX(Math.PI * 0.5)
  hardwoodAxleHub.add(new THREE.Mesh(axleGeo, matHardwood))
  for (const rz of [-0.36, 0.0, 0.36]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 6, 16), matRattan)
    ring.position.z = rz
    hardwoodAxleHub.add(ring)
  }
  wheelRotor.add(hardwoodAxleHub)

  // --- Pass 3: Double Bamboo Rims, 20 Crossed Spoke Pairs, Woven Paddles, 20 Water Tubes & Aqueduct ---
  const doubleBambooWheelRims = new THREE.Group()
  doubleBambooWheelRims.name = 'doubleBambooWheelRims'
  namedNodes.doubleBambooWheelRims = doubleBambooWheelRims
  for (const rz of [-halfRimZ, halfRimZ]) {
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(wheelRadius, 0.042, 8, 56), matBambooCulm)
    outerRim.position.z = rz
    doubleBambooWheelRims.add(outerRim)
    const innerRim = new THREE.Mesh(
      new THREE.TorusGeometry(wheelRadius - 0.48, 0.028, 7, 48),
      matBambooAged,
    )
    innerRim.position.z = rz * 0.88
    doubleBambooWheelRims.add(innerRim)
  }
  const tieBarGeo = new THREE.CylinderGeometry(0.022, 0.022, halfRimZ * 2.08, 6)
  tieBarGeo.rotateX(Math.PI * 0.5)
  const tieBars = new THREE.InstancedMesh(tieBarGeo, matBambooAged, spokePairs)
  for (let i = 0; i < spokePairs; i++) {
    const a = (i / spokePairs) * Math.PI * 2
    _scratchPos.set(Math.cos(a) * wheelRadius, Math.sin(a) * wheelRadius, 0)
    _scratchQuat.identity()
    _scratchScale.set(1, 1, 1)
    _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale)
    tieBars.setMatrixAt(i, _scratchMat4)
  }
  tieBars.instanceMatrix.needsUpdate = true
  doubleBambooWheelRims.add(tieBars)
  wheelRotor.add(doubleBambooWheelRims)

  // 20 pairs of diagonally crossed split-bamboo radial spokes (80 spokes total)
  const crossedRadialSpokes = new THREE.Group()
  crossedRadialSpokes.name = 'crossedRadialSpokes'
  namedNodes.crossedRadialSpokes = crossedRadialSpokes
  const spokeGeo = new THREE.CylinderGeometry(0.016, 0.021, 1.0, 6)
  const spokeInst = new THREE.InstancedMesh(spokeGeo, matBambooAged, spokePairs * 4)
  const upVec = new THREE.Vector3(0, 1, 0)
  const pStart = new THREE.Vector3()
  const pEnd = new THREE.Vector3()
  const pDelta = new THREE.Vector3()
  let sIdx = 0
  for (let i = 0; i < spokePairs; i++) {
    const a0 = (i / spokePairs) * Math.PI * 2
    for (let k = 0; k < 4; k++) {
      const fromZ = k < 2 ? -0.35 : 0.35
      const toZ = k % 2 === 0 ? halfRimZ : -halfRimZ
      const aRim = a0 + (k % 2 === 0 ? 0.09 : -0.09)
      pStart.set(Math.cos(a0) * 0.19, Math.sin(a0) * 0.19, fromZ)
      pEnd.set(Math.cos(aRim) * wheelRadius, Math.sin(aRim) * wheelRadius, toZ)
      pDelta.subVectors(pEnd, pStart)
      const len = pDelta.length()
      _scratchPos.addVectors(pStart, pEnd).multiplyScalar(0.5)
      _scratchQuat.setFromUnitVectors(upVec, pDelta.normalize())
      _scratchScale.set(1, len, 1)
      _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale)
      spokeInst.setMatrixAt(sIdx++, _scratchMat4)
    }
  }
  spokeInst.instanceMatrix.needsUpdate = true
  crossedRadialSpokes.add(spokeInst)
  wheelRotor.add(crossedRadialSpokes)

  // 20 Woven Bamboo Current-Catching Paddles
  const wovenCurrentPaddles = new THREE.Group()
  wovenCurrentPaddles.name = 'wovenCurrentPaddles'
  namedNodes.wovenCurrentPaddles = wovenCurrentPaddles
  const paddleGeo = new THREE.PlaneGeometry(0.46, 0.64)
  const paddleInst = new THREE.InstancedMesh(paddleGeo, matWovenPaddle, spokePairs)
  for (let i = 0; i < spokePairs; i++) {
    const a = ((i + 0.5) / spokePairs) * Math.PI * 2
    _scratchPos.set(Math.cos(a) * (wheelRadius - 0.18), Math.sin(a) * (wheelRadius - 0.18), 0)
    _scratchEuler.set(Math.PI * 0.5, 0, a)
    _scratchQuat.setFromEuler(_scratchEuler)
    _scratchScale.set(1, 1, 1)
    _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale)
    paddleInst.setMatrixAt(i, _scratchMat4)
  }
  paddleInst.instanceMatrix.needsUpdate = true
  wovenCurrentPaddles.add(paddleInst)
  wheelRotor.add(wovenCurrentPaddles)

  // 20 Angled Hollow Bamboo Water-Lifting Tubes (ống bương múc nước at 38° diagonal)
  const angledBambooWaterTubes = new THREE.Group()
  angledBambooWaterTubes.name = 'angledBambooWaterTubes'
  namedNodes.angledBambooWaterTubes = angledBambooWaterTubes
  const tubeLen = 0.74
  const tubeGeo = new THREE.CylinderGeometry(0.054, 0.058, tubeLen, 9)
  const mouthGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.04, 8)
  const tubeInst = new THREE.InstancedMesh(tubeGeo, matBambooCulm, spokePairs)
  const mouthInst = new THREE.InstancedMesh(mouthGeo, matTubeHollow, spokePairs)
  for (let i = 0; i < spokePairs; i++) {
    const a = (i / spokePairs) * Math.PI * 2
    const rTube = wheelRadius - 0.08
    _scratchPos.set(Math.cos(a) * rTube, Math.sin(a) * rTube, 0.06)
    // Flip tangential orientation with flowDir so rising side carries water upward and tips at apex!
    const tangAngle = flowDir >= 0 ? a - Math.PI * 0.5 : a + Math.PI * 0.5
    const rx = flowDir >= 0 ? 0.66 : -0.66
    _scratchEuler.set(rx, 0, tangAngle)
    _scratchQuat.setFromEuler(_scratchEuler)
    _scratchScale.set(1, 1, 1)
    _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale)
    tubeInst.setMatrixAt(i, _scratchMat4)

    pDelta.set(0, tubeLen * 0.5, 0).applyQuaternion(_scratchQuat)
    _scratchPos.add(pDelta)
    _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale)
    mouthInst.setMatrixAt(i, _scratchMat4)
  }
  tubeInst.instanceMatrix.needsUpdate = true
  mouthInst.instanceMatrix.needsUpdate = true
  angledBambooWaterTubes.add(tubeInst, mouthInst)
  wheelRotor.add(angledBambooWaterTubes)

  // Elevated Split-Bamboo Receiving Trough (y = +5.85m) & Sloped Shoreward Aqueduct Flume
  const elevatedBambooAqueduct = new THREE.Group()
  elevatedBambooAqueduct.name = 'elevatedBambooAqueduct'
  namedNodes.elevatedBambooAqueduct = elevatedBambooAqueduct

  const troughGeo = new THREE.CylinderGeometry(0.18, 0.18, 1.55, 12, 1, true, Math.PI, Math.PI)
  troughGeo.rotateZ(Math.PI * 0.5)
  const receivingTrough = new THREE.Mesh(troughGeo, matBambooCulm)
  receivingTrough.position.set(0.24 * flowDir, 5.85, 0.44)
  elevatedBambooAqueduct.add(receivingTrough)

  // Sloped shoreward bamboo flume climbing onto the +Z riverbank
  const flumeStart = new THREE.Vector3(0.42 * flowDir, 5.8, 0.48)
  const flumeEnd = new THREE.Vector3(1.85 * flowDir, 4.45, 2.45)
  const flumeDelta = new THREE.Vector3().subVectors(flumeEnd, flumeStart)
  const flumeLen = flumeDelta.length()
  const flumeGeo = new THREE.CylinderGeometry(0.11, 0.11, flumeLen, 10, 1, true, Math.PI, Math.PI)
  const flumeMesh = new THREE.Mesh(flumeGeo, matBambooAged)
  flumeMesh.position.addVectors(flumeStart, flumeEnd).multiplyScalar(0.5)
  flumeMesh.quaternion.setFromUnitVectors(upVec, flumeDelta.clone().normalize())
  elevatedBambooAqueduct.add(flumeMesh)

  // Forked X-trestle bamboo supports plunging down to y = -3.8m + warm nocturnal lantern
  for (const t of [0.22, 0.78]) {
    const px = THREE.MathUtils.lerp(flumeStart.x, flumeEnd.x, t)
    const py = THREE.MathUtils.lerp(flumeStart.y, flumeEnd.y, t)
    const pz = THREE.MathUtils.lerp(flumeStart.z, flumeEnd.z, t)
    const postH = py + 3.85
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, postH, 8), matBambooAged)
      post.position.set(px + s * 0.22, py - postH * 0.5 + 0.18, pz)
      post.rotation.z = s * 0.08
      elevatedBambooAqueduct.add(post)
    }
  }
  const lanternNode = new THREE.Group()
  lanternNode.name = 'lanternGlow'
  lanternNode.position.set(1.52 * flowDir, 4.32, 2.05)
  namedNodes.lanternGlow = lanternNode
  const lanternBody = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.32, 10), matLanternGlow)
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.1, 10), matDarkTimber)
  lanternCap.position.y = 0.19
  lanternNode.add(lanternBody, lanternCap)
  elevatedBambooAqueduct.add(lanternNode)
  group.add(elevatedBambooAqueduct)

  // Animated Sparkling Water Droplet Arcs (36 zero-GC pooled instances)
  const dropCount = 36
  const dropGeo = new THREE.SphereGeometry(0.048, 7, 6)
  const pouringWaterArcDroplets = new THREE.InstancedMesh(dropGeo, matWaterDrop, dropCount)
  pouringWaterArcDroplets.name = 'pouringWaterArcDroplets'
  namedNodes.pouringWaterArcDroplets = pouringWaterArcDroplets
  group.add(pouringWaterArcDroplets)

  const updateDrops = (phaseOffset: number, flowScale: number): void => {
    const dropSizeScale = THREE.MathUtils.clamp(0.45 + 0.55 * flowScale, 0.0, 1.35)
    for (let i = 0; i < dropCount; i++) {
      const phase = ((phaseOffset + i / dropCount) % 1 + 1) % 1
      if (i < 22) {
        // Parabolic pouring arcs from upper rising bamboo tubes into receiving trough
        const streamSlot = (i % 4) - 1.5
        const x = (0.12 + streamSlot * 0.22 + phase * 0.18) * flowDir
        const y = 6.32 - phase * phase * 0.58
        const z = 0.22 + phase * 0.24
        _scratchPos.set(x, y, z)
        _scratchEuler.set(0.35, 0, -0.25 * flowDir)
        _scratchQuat.setFromEuler(_scratchEuler)
        const s = (0.75 + 0.55 * Math.sin(phase * Math.PI)) * dropSizeScale
        _scratchScale.set(s * 0.85, s * 1.65, s * 0.85)
      } else {
        // Flowing water beads racing down the sloped bamboo aqueduct flume
        _scratchPos.lerpVectors(flumeStart, flumeEnd, phase)
        _scratchPos.y += 0.03
        _scratchQuat.identity()
        _scratchScale.set(1.2 * dropSizeScale, 0.65 * dropSizeScale, 1.2 * dropSizeScale)
      }
      _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale)
      pouringWaterArcDroplets.setMatrixAt(i, _scratchMat4)
    }
    pouringWaterArcDroplets.instanceMatrix.needsUpdate = true
  }

  // Stateful inertial river-discharge coupling (zero stateless `elapsed * omega` jumps)
  const baseOmega = omegaRadPerSec
  let targetFlowFactor = 1.0
  let currentFlowFactor = 1.0
  let currentAngle = 0.0
  let dropPhaseAccum = 0.0

  const setRiverFlowFactor = (factor: number): void => {
    if (!Number.isFinite(factor)) return
    targetFlowFactor = factor < 0 ? 0 : factor > 3.0 ? 3.0 : factor
  }
  group.userData.setRiverFlowFactor = setRiverFlowFactor

  updateDrops(0, currentFlowFactor)
  enableShadows(group, true, true)
  pouringWaterArcDroplets.castShadow = false

  let aaaWheelAnimCtrl: AaaAnimationController | null = null
  hydrateAaaLandmarkGroup(group, 'tay_waterwheel_cluster.glb', {
    sharedUniforms: options.sharedUniforms,
    autoPlayMotion: 'Spin_Steady',
    onHydrated: (_clone, ctrl) => {
      aaaWheelAnimCtrl = ctrl
    },
  })

  return {
    spec: TAY_WATERWHEEL_SCULPT_SPEC,
    group,
    namedNodes,
    nocturnalMaterials,
    setRiverFlowFactor,
    update(dt: number, elapsed: number): void {
      const clampedDt = Math.min(Math.max(dt, 0), 0.1)
      if (clampedDt > 0) {
        currentFlowFactor +=
          (targetFlowFactor - currentFlowFactor) * (1 - Math.exp(-2.4 * clampedDt))
        if (targetFlowFactor === 0 && currentFlowFactor < 0.002) {
          currentFlowFactor = 0
        }
        currentAngle += baseOmega * currentFlowFactor * flowDir * clampedDt
        wheelRotor.rotation.z = currentAngle
        dropPhaseAccum = (dropPhaseAccum + 1.35 * currentFlowFactor * clampedDt) % 1
        if (aaaWheelAnimCtrl) {
          aaaWheelAnimCtrl.setTimeScale(Math.max(0.0, currentFlowFactor))
        }
      }
      const gust = sampleTravelingWindGust(options.worldX ?? 0, options.worldZ ?? 0, elapsed)
      lanternNode.rotation.z = Math.sin(elapsed * 2.1) * 0.06 * gust
      updateDrops(dropPhaseAccum, currentFlowFactor)
    },
    dispose(): void {
      group.userData.__aaaDisposed = true
      disposeHydratedGlbClone(group.userData.__aaaGlbClone as THREE.Object3D | undefined)
      disposeGroupResources(group)
    },
  }
}

// ============================================================================
// 2. CÂY NÊU LỄ HỘI LỒNG TỒNG (Ceremonial Festival Bamboo Pole)
// ============================================================================

export function createCayNeuCeremonialPoleGroup(
  options: CayNeuOptions = {},
): CayNeuBuildResult {
  const rng = mulberry32(options.seed ?? 202)
  const shared = options.sharedUniforms

  const group = new THREE.Group()
  group.name = CAY_NEU_SCULPT_SPEC.objectId
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  const matLimestone = makeMat({ color: KAZUO_OGA_PALETTE.buffLimestone, roughness: 0.88, sharedUniforms: shared })
  const matCobble = makeMat({ color: KAZUO_OGA_PALETTE.sandstoneCobble, roughness: 0.9, sharedUniforms: shared })
  const matTerracotta = makeMat({ color: KAZUO_OGA_PALETTE.terracottaRoof, roughness: 0.84, sharedUniforms: shared })
  const matCulm = makeMat({
    color: CULTURAL_PIGMENTS.bambooGoldenJade,
    map: getBambooWeaveTexture('culm'),
    roughness: 0.78,
    sharedUniforms: shared,
  })
  const matNodeRing = makeMat({ color: CULTURAL_PIGMENTS.bambooNodeDark, roughness: 0.86, sharedUniforms: shared })
  const matLeafJade = makeMat({
    color: KAZUO_OGA_PALETTE.bambooJade,
    side: THREE.DoubleSide,
    roughness: 0.8,
    sharedUniforms: shared,
  })
  const matLeafSunlit = makeMat({
    color: KAZUO_OGA_PALETTE.sunlitSage,
    side: THREE.DoubleSide,
    roughness: 0.8,
    sharedUniforms: shared,
  })
  const matWovenHoop = makeMat({
    color: CULTURAL_PIGMENTS.bambooSunlit,
    map: getBambooWeaveTexture('mat'),
    side: THREE.DoubleSide,
    roughness: 0.84,
    sharedUniforms: shared,
  })
  const matCrimson = makeMat({
    color: CULTURAL_PIGMENTS.daoCrimson,
    side: THREE.DoubleSide,
    roughness: 0.82,
    sharedUniforms: shared,
  })
  const matGold = makeMat({
    color: CULTURAL_PIGMENTS.turmericGold,
    side: THREE.DoubleSide,
    roughness: 0.8,
    sharedUniforms: shared,
  })
  const matBanner = makeMat({
    color: '#ffffff',
    map: getCeremonialBannerTexture('cay_neu'),
    side: THREE.DoubleSide,
    roughness: 0.84,
    sharedUniforms: shared,
  })
  const matLanternGlow = makeLanternGlowMat(shared, nocturnalMaterials, '#f8c35c')

  const fiveColorMats = [
    matCrimson,
    matGold,
    makeMat({ color: CULTURAL_PIGMENTS.chamIndigoDeep, side: THREE.DoubleSide, sharedUniforms: shared }),
    makeMat({ color: CULTURAL_PIGMENTS.jadeThread, side: THREE.DoubleSide, sharedUniforms: shared }),
    makeMat({ color: CULTURAL_PIGMENTS.brocadeIvory, side: THREE.DoubleSide, sharedUniforms: shared }),
  ]

  // --- Pass 1: Octagonal Carved Limestone Pedestal & Deep Foundation Skirt (y = -3.5m .. +0.38m) ---
  const carvedLimestonePedestal = new THREE.Group()
  carvedLimestonePedestal.name = 'carvedLimestonePedestal'
  namedNodes.carvedLimestonePedestal = carvedLimestonePedestal

  const skirtMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.82, 3.5, 8), matCobble)
  skirtMesh.position.y = -1.75
  const lowerTier = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.44, 0.18, 8), matLimestone)
  lowerTier.position.y = 0.09
  const upperTier = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.06, 0.14, 8), matLimestone)
  upperTier.position.y = 0.25
  const poleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.22, 8), matCrimson)
  poleCollar.position.y = 0.34
  carvedLimestonePedestal.add(skirtMesh, lowerTier, upperTier, poleCollar)
  group.add(carvedLimestonePedestal)

  // 4 Earthenware Marigold Planters around the octagonal collar
  const marigoldBasePlanters = new THREE.Group()
  marigoldBasePlanters.name = 'marigoldBasePlanters'
  namedNodes.marigoldBasePlanters = marigoldBasePlanters
  const potPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.13, 0),
    new THREE.Vector2(0.19, 0.22),
    new THREE.Vector2(0.21, 0.26),
    new THREE.Vector2(0.17, 0.26),
  ]
  const potGeo = new THREE.LatheGeometry(potPts, 10)
  const bloomGeo = new THREE.DodecahedronGeometry(0.055, 0)
  for (let p = 0; p < 4; p++) {
    const ang = (p + 0.5) * Math.PI * 0.5
    const holder = new THREE.Group()
    holder.position.set(Math.cos(ang) * 0.72, 0.18, Math.sin(ang) * 0.72)
    holder.add(new THREE.Mesh(potGeo, matTerracotta))
    const foliageMound = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), matLeafJade)
    foliageMound.scale.set(1.1, 0.65, 1.1)
    foliageMound.position.y = 0.25
    holder.add(foliageMound)
    for (let b = 0; b < 7; b++) {
      const ba = (b / 7) * Math.PI * 2 + rng() * 0.3
      const br = b === 0 ? 0.0 : 0.09 + rng() * 0.04
      const bloom = new THREE.Mesh(bloomGeo, b % 3 === 0 ? matCrimson : matGold)
      bloom.position.set(Math.cos(ba) * br, 0.33 + (b === 0 ? 0.04 : 0), Math.sin(ba) * br)
      holder.add(bloom)
    }
    marigoldBasePlanters.add(holder)
  }
  group.add(marigoldBasePlanters)

  // --- Pass 2: 9.8m Tapering Segmented Bamboo Culm + Upper Whip-Arc Pivot ---
  const curvedSegmentedBambooCulm = new THREE.Group()
  curvedSegmentedBambooCulm.name = 'curvedSegmentedBambooCulm'
  namedNodes.curvedSegmentedBambooCulm = curvedSegmentedBambooCulm
  group.add(curvedSegmentedBambooCulm)

  // Lower straight-tapering culm (y = 0.15m .. 6.0m)
  const lowerCulm = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.096, 5.9, 10), matCulm)
  lowerCulm.position.y = 3.05
  curvedSegmentedBambooCulm.add(lowerCulm)

  // Upper graceful whip-arc pivot at y = 6.0m (curves up to y = 9.8m crest!)
  const whipPivot = new THREE.Group()
  whipPivot.name = 'whipPivot'
  whipPivot.position.set(0, 6.0, 0)
  namedNodes.whipPivot = whipPivot
  curvedSegmentedBambooCulm.add(whipPivot)

  const whipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.06, 1.55, 0),
    new THREE.Vector3(0.34, 2.95, 0),
    new THREE.Vector3(0.82, 3.8, 0),
    new THREE.Vector3(1.18, 3.52, 0),
  ])
  const whipSegs = 20
  for (let s = 0; s < whipSegs; s++) {
    const t0 = s / whipSegs
    const t1 = (s + 1) / whipSegs
    const p0 = whipCurve.getPoint(t0)
    const p1 = whipCurve.getPoint(t1)
    const r0 = THREE.MathUtils.lerp(0.056, 0.016, t0)
    const r1 = THREE.MathUtils.lerp(0.056, 0.016, t1)
    const segDelta = new THREE.Vector3().subVectors(p1, p0)
    const segMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(r1, r0, segDelta.length() * 1.04, 8),
      matCulm,
    )
    segMesh.position.addVectors(p0, p1).multiplyScalar(0.5)
    segMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), segDelta.normalize())
    whipPivot.add(segMesh)
  }

  // 22 Sculpted Bamboo Nodal Rings (13 on lower trunk + 9 along upper whip curve)
  const nodeGeo = new THREE.TorusGeometry(1.0, 0.22, 6, 12)
  nodeGeo.rotateX(Math.PI * 0.5)
  for (let n = 0; n < 13; n++) {
    const t = (n + 0.6) / 13
    const y = 0.35 + t * 5.55
    const r = THREE.MathUtils.lerp(0.095, 0.057, t)
    const ring = new THREE.Mesh(nodeGeo, matNodeRing)
    ring.position.y = y
    ring.scale.setScalar(r)
    curvedSegmentedBambooCulm.add(ring)
  }
  for (let n = 0; n < 9; n++) {
    const t = (n + 0.5) / 9
    const pt = whipCurve.getPoint(t)
    const tan = whipCurve.getTangent(t)
    const r = THREE.MathUtils.lerp(0.055, 0.019, t)
    const ring = new THREE.Mesh(nodeGeo, matNodeRing)
    ring.position.copy(pt)
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan)
    ring.scale.setScalar(r)
    whipPivot.add(ring)
  }

  // --- Pass 3: Apex Bamboo Leaf Sprigs, Cosmic Sun-Moon Hoop, Quả Còn, Ribbons, Chimes & Lantern ---
  const apexBambooLeafSprigs = new THREE.Group()
  apexBambooLeafSprigs.name = 'apexBambooLeafSprigs'
  apexBambooLeafSprigs.position.copy(whipCurve.getPoint(0.86))
  namedNodes.apexBambooLeafSprigs = apexBambooLeafSprigs
  const leafShape = new THREE.Shape()
  leafShape.moveTo(0, 0)
  leafShape.quadraticCurveTo(0.045, 0.16, 0.0, 0.38)
  leafShape.quadraticCurveTo(-0.045, 0.16, 0, 0)
  const leafGeo = new THREE.ShapeGeometry(leafShape)
  for (let l = 0; l < 14; l++) {
    const leaf = new THREE.Mesh(leafGeo, l % 2 === 0 ? matLeafSunlit : matLeafJade)
    leaf.position.set((rng() - 0.5) * 0.24, (rng() - 0.5) * 0.18, (rng() - 0.5) * 0.22)
    leaf.rotation.set(0.4 + rng() * 0.7, (l / 14) * Math.PI * 2, (rng() - 0.5) * 0.8)
    apexBambooLeafSprigs.add(leaf)
  }
  whipPivot.add(apexBambooLeafSprigs)

  // Suspended Cosmic Sun-Moon Bamboo Hoop (vòng tre mặt trời nhật nguyệt)
  const cosmicSunMoonHoop = new THREE.Group()
  cosmicSunMoonHoop.name = 'cosmicSunMoonHoop'
  cosmicSunMoonHoop.position.copy(whipCurve.getPoint(0.98))
  namedNodes.cosmicSunMoonHoop = cosmicSunMoonHoop

  const hoopCord = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.56, 6), matCrimson)
  hoopCord.position.y = -0.28
  const outerHoop = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.024, 8, 28), matWovenHoop)
  outerHoop.position.y = -0.88
  const innerHoop = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 6, 24), matGold)
  innerHoop.position.y = -0.88
  const sunDisk = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), matCrimson)
  sunDisk.position.y = -0.88
  const goldCore = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), matGold)
  goldCore.position.set(0, -0.88, 0.004)
  const goldCoreBack = goldCore.clone()
  goldCoreBack.position.z = -0.004
  cosmicSunMoonHoop.add(hoopCord, outerHoop, innerHoop, sunDisk, goldCore, goldCoreBack)
  whipPivot.add(cosmicSunMoonHoop)

  // 5 Embroidered Diamond Quả Còn + 5-Color Flowing Silk Ribbons (tua vải ngũ sắc)
  const quaConAndFiveColorRibbons = new THREE.Group()
  quaConAndFiveColorRibbons.name = 'quaConAndFiveColorRibbons'
  namedNodes.quaConAndFiveColorRibbons = quaConAndFiveColorRibbons
  group.add(quaConAndFiveColorRibbons)

  const quaConGeo = new THREE.OctahedronGeometry(0.095, 0)
  const pomGeo = new THREE.SphereGeometry(0.024, 6, 5)
  const quaConSwingers: THREE.Group[] = []
  for (let q = 0; q < 5; q++) {
    const holder = new THREE.Group()
    const qa = (q / 5) * Math.PI * 2
    holder.position.set(Math.cos(qa) * 0.34, 5.75, Math.sin(qa) * 0.34)
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.42, 5), matCrimson)
    cord.position.y = -0.21
    const ball = new THREE.Mesh(quaConGeo, fiveColorMats[q])
    ball.position.y = -0.46
    holder.add(cord, ball)
    for (const dir of [-1, 1]) {
      const pom = new THREE.Mesh(pomGeo, fiveColorMats[(q + 1) % 5])
      pom.position.set(dir * 0.095, -0.46, 0)
      holder.add(pom)
    }
    const tassel = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.44), fiveColorMats[(q + 2) % 5])
    tassel.position.y = -0.74
    holder.add(tassel)
    quaConSwingers.push(holder)
    quaConAndFiveColorRibbons.add(holder)

    // Sweeping festive guy-ribbon from y = 5.72m outward to perimeter stake at r = 1.55m
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(qa) * 0.08, 5.72, Math.sin(qa) * 0.08),
      new THREE.Vector3(Math.cos(qa) * 0.78, 3.25, Math.sin(qa) * 0.78),
      new THREE.Vector3(Math.cos(qa) * 1.52, 1.15, Math.sin(qa) * 1.52),
    ])
    const ribTube = new THREE.Mesh(
      new THREE.TubeGeometry(ribCurve, 16, 0.018, 5, false),
      fiveColorMats[q],
    )
    quaConAndFiveColorRibbons.add(ribTube)
    // Festive triangular bunting pennants along each guy-ribbon (as seen in ref_02)
    for (let f = 1; f <= 6; f++) {
      const ft = f / 7
      const fp = ribCurve.getPoint(ft)
      const flag = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 3), fiveColorMats[(q + f) % 5])
      flag.rotation.x = Math.PI
      flag.position.set(fp.x, fp.y - 0.07, fp.z)
      quaConAndFiveColorRibbons.add(flag)
    }
  }

  // Bamboo Wind-Chimes (khánh tre) & Woven Bamboo Fish/Swallow Talismans
  const bambooWindChimesAndTalismans = new THREE.Group()
  bambooWindChimesAndTalismans.name = 'bambooWindChimesAndTalismans'
  bambooWindChimesAndTalismans.position.set(0, -1.24, 0)
  namedNodes.bambooWindChimesAndTalismans = bambooWindChimesAndTalismans
  const chimeRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.014, 6, 16), matWovenHoop)
  chimeRing.rotation.x = Math.PI * 0.5
  bambooWindChimesAndTalismans.add(chimeRing)
  for (let c = 0; c < 6; c++) {
    const ca = (c / 6) * Math.PI * 2
    const cLen = 0.28 + (c % 3) * 0.08
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, cLen, 7), matCulm)
    tube.position.set(Math.cos(ca) * 0.14, -cLen * 0.5 - 0.06, Math.sin(ca) * 0.14)
    bambooWindChimesAndTalismans.add(tube)
  }
  const talismanFish = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matWovenHoop)
  talismanFish.scale.set(0.55, 1.45, 0.25)
  talismanFish.position.set(0, -0.52, 0)
  bambooWindChimesAndTalismans.add(talismanFish)
  cosmicSunMoonHoop.add(bambooWindChimesAndTalismans)

  // Vertical Lồng Tồng Festival Banner & Warm Nocturnal Silk Lantern
  const festivalBannerAndLantern = new THREE.Group()
  festivalBannerAndLantern.name = 'festivalBannerAndLantern'
  festivalBannerAndLantern.position.set(0, 4.85, 0)
  namedNodes.festivalBannerAndLantern = festivalBannerAndLantern
  const crossArm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.32, 8), matCulm)
  crossArm.rotation.z = Math.PI * 0.5
  festivalBannerAndLantern.add(crossArm)

  const bannerPivot = new THREE.Group()
  bannerPivot.position.set(-0.46, 0, 0)
  const bannerCloth = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.65, 1, 6), matBanner)
  bannerCloth.position.y = -0.84
  const bottomRod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.48, 6), matGold)
  bottomRod.rotation.z = Math.PI * 0.5
  bottomRod.position.y = -1.66
  bannerPivot.add(bannerCloth, bottomRod)
  festivalBannerAndLantern.add(bannerPivot)

  const lanternPivot = new THREE.Group()
  lanternPivot.name = 'lanternGlow'
  lanternPivot.position.set(0.48, 0, 0)
  namedNodes.lanternGlow = lanternPivot
  const lanternSilk = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), matLanternGlow)
  lanternSilk.scale.set(0.88, 1.25, 0.88)
  lanternSilk.position.y = -0.28
  const lanternTassel = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.26, 6), matCrimson)
  lanternTassel.rotation.x = Math.PI
  lanternTassel.position.y = -0.58
  lanternPivot.add(lanternSilk, lanternTassel)
  festivalBannerAndLantern.add(lanternPivot)
  group.add(festivalBannerAndLantern)

  enableShadows(group, true, true)

  return {
    spec: CAY_NEU_SCULPT_SPEC,
    group,
    namedNodes,
    nocturnalMaterials,
    update(_dt: number, elapsed: number): void {
      const gust = sampleTravelingWindGust(options.worldX ?? 0, options.worldZ ?? 0, elapsed)
      whipPivot.rotation.z = Math.sin(elapsed * 1.45) * 0.042 * gust
      whipPivot.rotation.x = Math.cos(elapsed * 1.15) * 0.028 * gust
      cosmicSunMoonHoop.rotation.z = Math.sin(elapsed * 2.1 + 0.6) * 0.11 * gust
      cosmicSunMoonHoop.rotation.y = Math.sin(elapsed * 0.85) * 0.28
      bambooWindChimesAndTalismans.rotation.x = Math.cos(elapsed * 2.7) * 0.09 * gust
      bannerPivot.rotation.x = Math.sin(elapsed * 1.9 + 0.4) * 0.085 * gust
      lanternPivot.rotation.z = Math.sin(elapsed * 2.0 + 1.1) * 0.095 * gust
      for (let q = 0; q < quaConSwingers.length; q++) {
        quaConSwingers[q].rotation.z = Math.sin(elapsed * 2.3 + q * 1.25) * 0.1 * gust
      }
    },
    dispose(): void {
      disposeGroupResources(group)
    },
  }
}

// ============================================================================
// 3. KHUNG CỬI & GIÀN PHƠI VẢI THỔ CẨM (Loom & Brocade Drying Pavilion)
// ============================================================================

export function createThoCamBrocadeWorkshopGroup(
  options: ThoCamOptions = {},
): ThoCamBuildResult {
  const rng = mulberry32(options.seed ?? 303)
  const shared = options.sharedUniforms

  const group = new THREE.Group()
  group.name = THO_CAM_WORKSHOP_SCULPT_SPEC.objectId
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  const matSandstone = makeMat({ color: KAZUO_OGA_PALETTE.sandstoneCobble, roughness: 0.89, sharedUniforms: shared })
  const matLimestone = makeMat({ color: KAZUO_OGA_PALETTE.buffLimestone, roughness: 0.87, sharedUniforms: shared })
  const matHardwood = makeMat({ color: KAZUO_OGA_PALETTE.warmTimber, roughness: 0.82, sharedUniforms: shared })
  const matDarkTimber = makeMat({ color: KAZUO_OGA_PALETTE.darkStiltTimber, roughness: 0.86, sharedUniforms: shared })
  const matThatch = makeMat({ color: KAZUO_OGA_PALETTE.palmThatch, roughness: 0.9, sharedUniforms: shared })
  const matBamboo = makeMat({
    color: CULTURAL_PIGMENTS.bambooGoldenJade,
    map: getBambooWeaveTexture('culm'),
    roughness: 0.8,
    sharedUniforms: shared,
  })
  const matRattanMat = makeMat({
    color: CULTURAL_PIGMENTS.bambooSunlit,
    map: getBambooWeaveTexture('mat'),
    side: THREE.DoubleSide,
    roughness: 0.86,
    sharedUniforms: shared,
  })
  const matWarpCotton = makeMat({
    color: CULTURAL_PIGMENTS.brocadeIvory,
    side: THREE.DoubleSide,
    roughness: 0.86,
    sharedUniforms: shared,
  })
  const matGlazedVat = makeMat({ color: CULTURAL_PIGMENTS.glazedJarBrown, roughness: 0.76, sharedUniforms: shared })
  const matIndigoBath = makeMat({ color: CULTURAL_PIGMENTS.chamIndigoDeep, roughness: 0.75, sharedUniforms: shared })
  const matCrimsonYarn = makeMat({ color: CULTURAL_PIGMENTS.daoCrimson, roughness: 0.84, sharedUniforms: shared })
  const matGoldYarn = makeMat({ color: CULTURAL_PIGMENTS.turmericGold, roughness: 0.84, sharedUniforms: shared })
  const matLanternGlow = makeLanternGlowMat(shared, nocturnalMaterials)

  const brocadeMats = Array.from({ length: 6 }, (_, i) =>
    makeMat({
      color: '#ffffff',
      map: getTayDaoBrocadeTexture(i),
      side: THREE.DoubleSide,
      roughness: 0.84,
      sharedUniforms: shared,
    }),
  )

  const deckY = 0.18

  // --- Pass 1: 6.8m x 5.2m Stone-and-Timber Terrace Plinth & Deep Skirt (y = -3.6m .. +0.18m) ---
  const stoneAndTimberTerracePlinth = new THREE.Group()
  stoneAndTimberTerracePlinth.name = 'stoneAndTimberTerracePlinth'
  namedNodes.stoneAndTimberTerracePlinth = stoneAndTimberTerracePlinth

  const plinthShape = new THREE.Shape()
  plinthShape.moveTo(-3.65, -3.6)
  plinthShape.lineTo(3.65, -3.6)
  plinthShape.lineTo(3.4, deckY)
  plinthShape.lineTo(-3.4, deckY)
  plinthShape.closePath()
  const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, { depth: 5.2, bevelEnabled: false })
  plinthGeo.translate(0, 0, -2.6)
  stoneAndTimberTerracePlinth.add(new THREE.Mesh(plinthGeo, matSandstone))

  const topPaving = new THREE.Mesh(new THREE.PlaneGeometry(6.72, 5.12), matLimestone)
  topPaving.rotation.x = -Math.PI * 0.5
  topPaving.position.y = deckY + 0.015
  const floorMat = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.5), matRattanMat)
  floorMat.rotation.x = -Math.PI * 0.5
  floorMat.position.set(-1.55, deckY + 0.035, -0.35)
  stoneAndTimberTerracePlinth.add(topPaving, floorMat)

  for (const zEdge of [-2.54, 2.54]) {
    const curb = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 6.72, 8), matDarkTimber)
    curb.rotation.z = Math.PI * 0.5
    curb.position.set(0, deckY + 0.04, zEdge)
    stoneAndTimberTerracePlinth.add(curb)
  }
  group.add(stoneAndTimberTerracePlinth)

  // --- Pass 2: Half-Pitched Bamboo & Palm-Thatch Awning + Nocturnal Weaver Lantern ---
  const bambooThatchAwning = new THREE.Group()
  bambooThatchAwning.name = 'bambooThatchAwning'
  namedNodes.bambooThatchAwning = bambooThatchAwning

  const awningCenterX = -1.55
  const awningCenterZ = -0.45
  const postCoords: Array<[number, number, number]> = [
    [-1.45, 2.68, -1.35],
    [1.45, 2.68, -1.35],
    [-1.45, 2.18, 1.35],
    [1.45, 2.18, 1.35],
  ]
  for (const [ox, h, oz] of postCoords) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, h, 9), matBamboo)
    post.position.set(awningCenterX + ox, deckY + h * 0.5, awningCenterZ + oz)
    bambooThatchAwning.add(post)
  }
  // Sloped-prism palm-thatch roof slab (pitched high-rear z=-1.62 to low-front z=+1.62) + bamboo rafters
  const pitchShape = new THREE.Shape()
  pitchShape.moveTo(-1.62, 2.74)
  pitchShape.lineTo(1.62, 2.12)
  pitchShape.lineTo(1.62, 2.26)
  pitchShape.lineTo(-1.62, 2.88)
  pitchShape.closePath()
  const awningRoofGeo = new THREE.ExtrudeGeometry(pitchShape, { depth: 3.3, bevelEnabled: false })
  awningRoofGeo.rotateY(-Math.PI * 0.5)
  awningRoofGeo.translate(awningCenterX + 1.65, deckY, awningCenterZ)
  bambooThatchAwning.add(new THREE.Mesh(awningRoofGeo, matThatch))

  for (let rx = -1.4; rx <= 1.41; rx += 0.56) {
    const rafter = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 3.34, 7), matBamboo)
    rafter.rotation.x = Math.PI * 0.5 + 0.19
    rafter.position.set(awningCenterX + rx, deckY + 2.42, awningCenterZ)
    bambooThatchAwning.add(rafter)
  }

  const weaverLantern = new THREE.Group()
  weaverLantern.name = 'lanternGlow'
  weaverLantern.position.set(awningCenterX + 1.15, deckY + 2.05, awningCenterZ + 1.05)
  namedNodes.lanternGlow = weaverLantern
  const wLanternBulb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.28, 10), matLanternGlow)
  wLanternBulb.position.y = -0.2
  const wLanternHat = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.09, 10), matRattanMat)
  wLanternHat.position.y = -0.05
  weaverLantern.add(wLanternBulb, wLanternHat)
  bambooThatchAwning.add(weaverLantern)
  group.add(bambooThatchAwning)

  // --- Pass 3: Articulated Tày Wooden Frame Loom, Yarn Basket, 3 Stepped Brocade Racks & Dye Vats ---
  const tayWoodenWeavingLoom = new THREE.Group()
  tayWoodenWeavingLoom.name = 'tayWoodenWeavingLoom'
  tayWoodenWeavingLoom.position.set(awningCenterX, deckY, awningCenterZ - 0.1)
  namedNodes.tayWoodenWeavingLoom = tayWoodenWeavingLoom

  // 4 mortised hardwood loom posts + castle overhead beam
  const loomPosts: Array<[number, number, number]> = [
    [-0.56, 1.38, -0.82],
    [0.56, 1.38, -0.82],
    [-0.56, 0.92, 0.72],
    [0.56, 0.92, 0.72],
    [-0.56, 1.78, -0.06],
    [0.56, 1.78, -0.06],
  ]
  for (const [lx, lh, lz] of loomPosts) {
    const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, lh, 6), matHardwood)
    lp.position.set(lx, lh * 0.5, lz)
    tayWoodenWeavingLoom.add(lp)
  }
  for (const sx of [-0.56, 0.56]) {
    const sideRail = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.62, 6), matHardwood)
    sideRail.rotation.x = Math.PI * 0.5
    sideRail.position.set(sx, 0.84, -0.05)
    tayWoodenWeavingLoom.add(sideRail)
  }
  // Rear warp beam & front brocade cloth roller
  const warpRoller = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.18, 12), matWarpCotton)
  warpRoller.rotation.z = Math.PI * 0.5
  warpRoller.position.set(0, 1.06, -0.82)
  const clothRoller = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 1.16, 12), brocadeMats[0])
  clothRoller.rotation.z = Math.PI * 0.5
  clothRoller.position.set(0, 0.78, 0.72)
  tayWoodenWeavingLoom.add(warpRoller, clothRoller)

  // Inclined taut warp-thread sheet + woven brocade progress band
  const warpSheet = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 1.56), matWarpCotton)
  warpSheet.rotation.x = -Math.PI * 0.5 + 0.18
  warpSheet.position.set(0, 0.92, -0.05)
  const wovenProgress = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.48), brocadeMats[0])
  wovenProgress.rotation.x = -Math.PI * 0.5 + 0.18
  wovenProgress.position.set(0, 0.83, 0.46)
  tayWoodenWeavingLoom.add(warpSheet, wovenProgress)

  // Tiered bamboo heddle rods (go cửi) + iconic hollow bamboo warp-separator cylinder (ref_03 & ref_04!)
  const castleBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.24, 8), matBamboo)
  castleBeam.rotation.z = Math.PI * 0.5
  castleBeam.position.set(0, 1.76, -0.06)
  tayWoodenWeavingLoom.add(castleBeam)
  for (let h = 0; h < 6; h++) {
    const heddleRod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.04, 6), matBamboo)
    heddleRod.rotation.z = Math.PI * 0.5
    heddleRod.position.set(0, 1.28 + h * 0.065, -0.14 + h * 0.03)
    tayWoodenWeavingLoom.add(heddleRod)
  }
  const hollowSeparator = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, 0.98, 14, 1, true),
    matBamboo,
  )
  hollowSeparator.rotation.z = Math.PI * 0.5
  hollowSeparator.position.set(0, 1.12, -0.22)
  // Reed beater batten & crimson-wound wooden boat shuttle (thoi dệt)
  const reedBeater = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.08, 6), matHardwood)
  reedBeater.rotation.z = Math.PI * 0.5
  reedBeater.position.set(0, 0.92, 0.24)
  const boatShuttle = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.42, 8), matCrimsonYarn)
  boatShuttle.rotation.z = Math.PI * 0.5
  boatShuttle.position.set(0.14, 0.86, 0.36)
  tayWoodenWeavingLoom.add(hollowSeparator, reedBeater, boatShuttle)

  // Weaver wooden bench & weaverSeatSocket
  const benchSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.05, 6), matHardwood)
  benchSeat.rotation.z = Math.PI * 0.5
  benchSeat.scale.set(0.45, 1, 1.1)
  benchSeat.position.set(0, 0.44, 1.12)
  tayWoodenWeavingLoom.add(benchSeat)
  for (const bx of [-0.4, 0.4]) {
    const bLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.44, 6), matDarkTimber)
    bLeg.position.set(bx, 0.22, 1.12)
    tayWoodenWeavingLoom.add(bLeg)
  }
  const weaverSeatSocket = new THREE.Group()
  weaverSeatSocket.name = 'weaverSeatSocket'
  weaverSeatSocket.position.set(awningCenterX, deckY + 0.46, awningCenterZ + 1.02)
  namedNodes.weaverSeatSocket = weaverSeatSocket
  group.add(tayWoodenWeavingLoom, weaverSeatSocket)

  // Woven Rattan Yarn Spool Basket
  const yarnSpoolBasket = new THREE.Group()
  yarnSpoolBasket.name = 'yarnSpoolBasket'
  yarnSpoolBasket.position.set(awningCenterX + 0.92, deckY, awningCenterZ + 0.92)
  namedNodes.yarnSpoolBasket = yarnSpoolBasket
  const basketPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.18, 0),
    new THREE.Vector2(0.26, 0.24),
    new THREE.Vector2(0.24, 0.28),
  ]
  yarnSpoolBasket.add(new THREE.Mesh(new THREE.LatheGeometry(basketPts, 12), matRattanMat))
  const yarnMats = [matCrimsonYarn, matGoldYarn, matIndigoBath, matWarpCotton]
  for (let s = 0; s < 6; s++) {
    const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.16, 8), yarnMats[s % 4])
    spool.position.set((rng() - 0.5) * 0.2, 0.22 + (s % 2) * 0.05, (rng() - 0.5) * 0.2)
    spool.rotation.set(0.35, s * 0.9, 0.25)
    yarnSpoolBasket.add(spool)
  }
  group.add(yarnSpoolBasket)

  // 3 Tall Stepped Bamboo Drying Racks (2.1m, 2.55m, 3.0m) + 6 Draped Geometric Brocade Banners
  const steppedBrocadeDryingRacks = new THREE.Group()
  steppedBrocadeDryingRacks.name = 'steppedBrocadeDryingRacks'
  namedNodes.steppedBrocadeDryingRacks = steppedBrocadeDryingRacks
  const drapedBrocadeTextiles = new THREE.Group()
  drapedBrocadeTextiles.name = 'drapedBrocadeTextiles'
  namedNodes.drapedBrocadeTextiles = drapedBrocadeTextiles
  const brocadePivots: THREE.Group[] = []

  const rackSpecs: Array<{ x: number; z: number; h: number; yaw: number }> = [
    { x: 1.05, z: 0.95, h: 2.1, yaw: -0.14 },
    { x: 1.62, z: -0.15, h: 2.55, yaw: -0.1 },
    { x: 2.15, z: -1.25, h: 3.0, yaw: -0.06 },
  ]
  rackSpecs.forEach((rk, rIdx) => {
    const rackNode = new THREE.Group()
    rackNode.position.set(rk.x, deckY, rk.z)
    rackNode.rotation.y = rk.yaw
    const spanW = 1.95
    for (const sx of [-spanW * 0.5, spanW * 0.5]) {
      const upright = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.054, rk.h + 0.15, 8), matBamboo)
      upright.position.set(sx, (rk.h + 0.15) * 0.5, 0)
      const footBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.68, 6), matBamboo)
      footBrace.position.set(sx, 0.26, 0.2)
      footBrace.rotation.x = -0.58
      rackNode.add(upright, footBrace)
    }
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, spanW + 0.36, 8), matBamboo)
    crossbar.rotation.z = Math.PI * 0.5
    crossbar.position.y = rk.h
    rackNode.add(crossbar)
    steppedBrocadeDryingRacks.add(rackNode)

    // 2 Double-Sided Tày & Red Dao Brocade Runners per Rack (6 total)
    for (let slot = 0; slot < 2; slot++) {
      const bIdx = rIdx * 2 + slot
      const drapePivot = new THREE.Group()
      drapePivot.position.set(rk.x + (slot === 0 ? -0.44 : 0.44), deckY + rk.h, rk.z)
      drapePivot.rotation.y = rk.yaw

      const dropLen = rk.h - 0.38
      const topCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.044, 0.72, 8, 1, true, 0, Math.PI),
        brocadeMats[bIdx],
      )
      topCap.rotation.z = Math.PI * 0.5
      drapePivot.add(topCap)

      for (const fz of [-0.038, 0.038]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.72, dropLen, 1, 5), brocadeMats[bIdx])
        panel.position.set(0, -dropLen * 0.5, fz)
        const fringe = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.11), matWarpCotton)
        fringe.position.set(0, -dropLen - 0.055, fz)
        drapePivot.add(panel, fringe)
      }
      brocadePivots.push(drapePivot)
      drapedBrocadeTextiles.add(drapePivot)
    }
  })
  group.add(steppedBrocadeDryingRacks, drapedBrocadeTextiles)

  // Pair of Glazed Earthenware Indigo Dye Vats (chĩnh nhuộm chàm) + Stirring Paddles
  const indigoDyeVats = new THREE.Group()
  indigoDyeVats.name = 'indigoDyeVats'
  indigoDyeVats.position.set(-2.55, deckY, 1.48)
  namedNodes.indigoDyeVats = indigoDyeVats
  const vatPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0.36, 0.32),
    new THREE.Vector2(0.33, 0.62),
    new THREE.Vector2(0.26, 0.74),
    new THREE.Vector2(0.3, 0.79),
    new THREE.Vector2(0.24, 0.79),
  ]
  const vatGeo = new THREE.LatheGeometry(vatPts, 14)
  for (let v = 0; v < 2; v++) {
    const vGroup = new THREE.Group()
    vGroup.position.set(v * 0.82, 0, v * -0.28)
    vGroup.add(new THREE.Mesh(vatGeo, matGlazedVat))
    const dyeSurface = new THREE.Mesh(new THREE.CircleGeometry(0.25, 14), matIndigoBath)
    dyeSurface.rotation.x = -Math.PI * 0.5
    dyeSurface.position.y = 0.7
    const stirStick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.05, 6), matHardwood)
    stirStick.position.set(0.06, 0.58, 0)
    stirStick.rotation.z = -0.24
    vGroup.add(dyeSurface, stirStick)
    indigoDyeVats.add(vGroup)
  }
  group.add(indigoDyeVats)

  enableShadows(group, true, true)
  hydrateAaaLandmarkGroup(group, 'tho_cam_brocade_workshop.glb', {
    sharedUniforms: options.sharedUniforms,
  })

  return {
    spec: THO_CAM_WORKSHOP_SCULPT_SPEC,
    group,
    namedNodes,
    nocturnalMaterials,
    update(_dt: number, elapsed: number): void {
      const gust = sampleTravelingWindGust(options.worldX ?? 0, options.worldZ ?? 0, elapsed)
      for (let i = 0; i < brocadePivots.length; i++) {
        brocadePivots[i].rotation.x = Math.sin(elapsed * 1.85 + i * 0.75) * 0.085 * gust
      }
      weaverLantern.rotation.z = Math.sin(elapsed * 2.1) * 0.065 * gust
    },
    dispose(): void {
      group.userData.__aaaDisposed = true
      disposeHydratedGlbClone(group.userData.__aaaGlbClone as THREE.Object3D | undefined)
      disposeGroupResources(group)
    },
  }
}

// ============================================================================
// 4. CHUÔNG VÀ TRỐNG LỄ HỘI NGƯỜI DAO (Dao Ceremonial Drum & Bell Courtyard)
// ============================================================================

export function createDaoFestivalBellDrumGroup(
  options: DaoFestivalOptions = {},
): DaoFestivalBuildResult {
  const rng = mulberry32(options.seed ?? 404)
  const shared = options.sharedUniforms

  const group = new THREE.Group()
  group.name = DAO_FESTIVAL_BELL_DRUM_SCULPT_SPEC.objectId
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  const matLimestone = makeMat({ color: KAZUO_OGA_PALETTE.buffLimestone, roughness: 0.88, sharedUniforms: shared })
  const matCobble = makeMat({ color: KAZUO_OGA_PALETTE.sandstoneCobble, roughness: 0.9, sharedUniforms: shared })
  const matDarkTimber = makeMat({ color: KAZUO_OGA_PALETTE.darkStiltTimber, roughness: 0.85, sharedUniforms: shared })
  const matHardwood = makeMat({ color: KAZUO_OGA_PALETTE.warmTimber, roughness: 0.82, sharedUniforms: shared })
  const matCrimsonLacquer = makeMat({ color: CULTURAL_PIGMENTS.daoCrimson, roughness: 0.77, sharedUniforms: shared })
  const matGoldTrim = makeMat({ color: CULTURAL_PIGMENTS.turmericGold, roughness: 0.78, sharedUniforms: shared })
  const matCastBronze = makeMat({
    color: CULTURAL_PIGMENTS.castBronze,
    roughness: 0.76,
    metalness: 0.08,
    sharedUniforms: shared,
  })
  const matWarmBrass = makeMat({
    color: CULTURAL_PIGMENTS.warmBrass,
    roughness: 0.75,
    metalness: 0.08,
    sharedUniforms: shared,
  })
  const matDrumhead = makeMat({
    color: '#ffffff',
    map: getDaoDrumheadTexture(),
    roughness: 0.84,
    sharedUniforms: shared,
  })
  const matDaoBrocade = makeMat({
    color: '#ffffff',
    map: getTayDaoBrocadeTexture(3),
    side: THREE.DoubleSide,
    roughness: 0.84,
    sharedUniforms: shared,
  })
  const matDaoScroll = makeMat({
    color: '#ffffff',
    map: getCeremonialBannerTexture('dao_scroll'),
    side: THREE.DoubleSide,
    roughness: 0.84,
    sharedUniforms: shared,
  })
  const matBamboo = makeMat({
    color: CULTURAL_PIGMENTS.bambooGoldenJade,
    map: getBambooWeaveTexture('culm'),
    roughness: 0.8,
    sharedUniforms: shared,
  })
  const matLanternGlow = makeLanternGlowMat(shared, nocturnalMaterials, '#f8c258')

  const courtY = 0.22

  // --- Pass 1: 6.4m x 5.6m Circular Dressed-Limestone Courtyard Platform (y = -3.6m .. +0.22m) ---
  const circularStoneFestivalPlinth = new THREE.Group()
  circularStoneFestivalPlinth.name = 'circularStoneFestivalPlinth'
  namedNodes.circularStoneFestivalPlinth = circularStoneFestivalPlinth

  const deepSkirt = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.55, 3.6, 28), matCobble)
  deepSkirt.scale.set(1.0, 1.0, 0.875)
  deepSkirt.position.y = -1.8

  const upperDeck = new THREE.Mesh(new THREE.CylinderGeometry(3.16, 3.24, courtY, 28), matLimestone)
  upperDeck.scale.set(1.0, 1.0, 0.875)
  upperDeck.position.y = courtY * 0.5

  const curbTorus = new THREE.Mesh(new THREE.TorusGeometry(3.12, 0.065, 8, 36), matCobble)
  curbTorus.rotation.x = Math.PI * 0.5
  curbTorus.scale.set(1.0, 0.875, 1.0)
  curbTorus.position.y = courtY + 0.01

  const centerMedallion = new THREE.Mesh(new THREE.CircleGeometry(1.35, 24), matCrimsonLacquer)
  centerMedallion.rotation.x = -Math.PI * 0.5
  centerMedallion.position.y = courtY + 0.008

  const frontStep = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.14, 6), matLimestone)
  frontStep.scale.set(1.2, 1.0, 0.55)
  frontStep.position.set(0, 0.07, 2.75)
  circularStoneFestivalPlinth.add(deepSkirt, upperDeck, curbTorus, centerMedallion, frontStep)
  group.add(circularStoneFestivalPlinth)

  // --- Pass 2: Carved Dragon/Cloud Drum Stand & Barrel-Staved Ceremonial Cowhide Drum ---
  const carvedDragonDrumFrame = new THREE.Group()
  carvedDragonDrumFrame.name = 'carvedDragonDrumFrame'
  carvedDragonDrumFrame.position.set(-1.42, courtY, 0.32)
  carvedDragonDrumFrame.rotation.y = 0.24
  namedNodes.carvedDragonDrumFrame = carvedDragonDrumFrame

  for (const sx of [-0.74, 0.74]) {
    const footShoe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 1.12, 8), matDarkTimber)
    footShoe.rotation.x = Math.PI * 0.5
    footShoe.position.set(sx, 0.055, 0)
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 2.16, 10), matCrimsonLacquer)
    pillar.position.set(sx, 1.08, 0)
    carvedDragonDrumFrame.add(footShoe, pillar)
  }
  const lowerTie = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 1.54, 8), matHardwood)
  lowerTie.rotation.z = Math.PI * 0.5
  lowerTie.position.y = 0.34
  const topBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 1.92, 10), matCrimsonLacquer)
  topBeam.rotation.z = Math.PI * 0.5
  topBeam.position.y = 2.12
  carvedDragonDrumFrame.add(lowerTie, topBeam)

  // Upturned golden dragon/cloud crossbeam finials
  for (const dir of [-1, 1]) {
    const finialCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dir * 0.92, 2.12, 0),
      new THREE.Vector3(dir * 1.12, 2.2, 0),
      new THREE.Vector3(dir * 1.22, 2.38, 0),
    ])
    const finialMesh = new THREE.Mesh(
      new THREE.TubeGeometry(finialCurve, 8, 0.042, 7, false),
      matGoldTrim,
    )
    carvedDragonDrumFrame.add(finialMesh)
  }
  group.add(carvedDragonDrumFrame)

  // Suspended Barrel-Staved Cowhide Drum (trống lễ hội người Dao) + Brass Tack Rings + Mallets
  const ceremonialBarrelDrum = new THREE.Group()
  ceremonialBarrelDrum.name = 'ceremonialBarrelDrum'
  ceremonialBarrelDrum.position.set(0, 2.1, 0)
  namedNodes.ceremonialBarrelDrum = ceremonialBarrelDrum

  const drumBodyOffsetY = -0.82
  for (const cx of [-0.36, 0.36]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.48, 6), matCrimsonLacquer)
    cord.position.set(cx, -0.26, 0)
    ceremonialBarrelDrum.add(cord)
  }
  const barrelPts = [
    new THREE.Vector2(0.41, -0.46),
    new THREE.Vector2(0.49, -0.24),
    new THREE.Vector2(0.53, 0.0),
    new THREE.Vector2(0.49, 0.24),
    new THREE.Vector2(0.41, 0.46),
  ]
  const barrelShell = new THREE.Mesh(new THREE.LatheGeometry(barrelPts, 22), matCrimsonLacquer)
  barrelShell.rotation.x = Math.PI * 0.5
  barrelShell.position.y = drumBodyOffsetY
  const waistBand = new THREE.Mesh(new THREE.TorusGeometry(0.532, 0.016, 6, 24), matGoldTrim)
  waistBand.position.y = drumBodyOffsetY
  ceremonialBarrelDrum.add(barrelShell, waistBand)

  for (const hz of [-0.462, 0.462]) {
    const hideHead = new THREE.Mesh(new THREE.CircleGeometry(0.41, 22), matDrumhead)
    if (hz < 0) hideHead.rotation.y = Math.PI
    hideHead.position.set(0, drumBodyOffsetY, hz)
    ceremonialBarrelDrum.add(hideHead)
  }
  // 40 Instanced Brass Tack Studs (20 per cowhide rim)
  const tackGeo = new THREE.SphereGeometry(0.014, 6, 5)
  const tackInst = new THREE.InstancedMesh(tackGeo, matWarmBrass, 40)
  for (let i = 0; i < 40; i++) {
    const sideZ = i < 20 ? 0.45 : -0.45
    const a = ((i % 20) / 20) * Math.PI * 2
    _scratchPos.set(Math.cos(a) * 0.405, drumBodyOffsetY + Math.sin(a) * 0.405, sideZ)
    _scratchQuat.identity()
    _scratchScale.set(1, 1, 1)
    _scratchMat4.compose(_scratchPos, _scratchQuat, _scratchScale)
    tackInst.setMatrixAt(i, _scratchMat4)
  }
  tackInst.instanceMatrix.needsUpdate = true
  ceremonialBarrelDrum.add(tackInst)

  // Twin Padded Wooden Mallets resting on frame hooks
  for (const mSide of [-1, 1]) {
    const mallet = new THREE.Group()
    mallet.position.set(0.76, -0.96 + mSide * 0.08, mSide * 0.14)
    mallet.rotation.z = 0.35
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.44, 6), matHardwood)
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), matCrimsonLacquer)
    tip.position.y = 0.22
    mallet.add(shaft, tip)
    ceremonialBarrelDrum.add(mallet)
  }
  carvedDragonDrumFrame.add(ceremonialBarrelDrum)

  // --- Pass 3: Graduated Bronze Bell Rack, Brass Cymbals, Ritual Altar, Arch Banner & Lanterns ---
  const graduatedBronzeBellRack = new THREE.Group()
  graduatedBronzeBellRack.name = 'graduatedBronzeBellRack'
  graduatedBronzeBellRack.position.set(1.38, courtY, 0.32)
  graduatedBronzeBellRack.rotation.y = -0.24
  namedNodes.graduatedBronzeBellRack = graduatedBronzeBellRack

  for (const bx of [-1.05, 0.55, 1.12]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 2.22, 9), matDarkTimber)
    post.position.set(bx, 1.11, 0)
    const shoe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.92, 7), matDarkTimber)
    shoe.rotation.x = Math.PI * 0.5
    shoe.position.set(bx, 0.05, 0)
    graduatedBronzeBellRack.add(post, shoe)
  }
  const bellTopBar = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 2.48, 10), matCrimsonLacquer)
  bellTopBar.rotation.z = Math.PI * 0.5
  bellTopBar.position.set(0.04, 2.18, 0)
  graduatedBronzeBellRack.add(bellTopBar)

  // 3 Graduated Lathe-Sculpted Cast-Bronze Ritual Bells (chuông đồng nhạc lễ)
  const bellPts = [
    new THREE.Vector2(0.22, 0.0),
    new THREE.Vector2(0.18, 0.12),
    new THREE.Vector2(0.15, 0.34),
    new THREE.Vector2(0.11, 0.48),
    new THREE.Vector2(0.0, 0.52),
  ]
  const bellGeo = new THREE.LatheGeometry(bellPts, 16)
  const bellPivots: THREE.Group[] = []
  const bellScales = [1.08, 0.9, 0.74]
  const bellXs = [-0.68, -0.18, 0.26]
  for (let b = 0; b < 3; b++) {
    const bPivot = new THREE.Group()
    bPivot.position.set(bellXs[b], 2.16, 0)
    const sc = bellScales[b]
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.34, 6), matCrimsonLacquer)
    cord.position.y = -0.17
    const crownLoop = new THREE.Mesh(new THREE.TorusGeometry(0.055 * sc, 0.014 * sc, 6, 12), matCastBronze)
    crownLoop.position.y = -0.35
    const bellBody = new THREE.Mesh(bellGeo, matCastBronze)
    bellBody.scale.setScalar(sc)
    bellBody.position.y = -0.35 - 0.52 * sc
    const silkTassel = new THREE.Mesh(new THREE.ConeGeometry(0.032 * sc, 0.36 * sc, 7), matCrimsonLacquer)
    silkTassel.rotation.x = Math.PI
    silkTassel.position.y = -0.35 - 0.72 * sc
    bPivot.add(cord, crownLoop, bellBody, silkTassel)
    bellPivots.push(bPivot)
    graduatedBronzeBellRack.add(bPivot)
  }
  group.add(graduatedBronzeBellRack)

  // Pair of Lathe-Profiled Ceremonial Brass Cymbals (chập chỏa nhạc lễ)
  const hangingBrassCymbals = new THREE.Group()
  hangingBrassCymbals.name = 'hangingBrassCymbals'
  hangingBrassCymbals.position.set(0.84, 2.16, 0)
  namedNodes.hangingBrassCymbals = hangingBrassCymbals
  const cymbalPts = [
    new THREE.Vector2(0.0, 0.055),
    new THREE.Vector2(0.065, 0.048),
    new THREE.Vector2(0.085, 0.018),
    new THREE.Vector2(0.22, 0.0),
  ]
  const cymbalGeo = new THREE.LatheGeometry(cymbalPts, 18)
  cymbalGeo.rotateX(Math.PI * 0.5)
  const cymbalPivots: THREE.Group[] = []
  for (let c = 0; c < 2; c++) {
    const cPivot = new THREE.Group()
    cPivot.position.set((c - 0.5) * 0.28, 0, (c - 0.5) * 0.06)
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.44 + c * 0.08, 5), matCrimsonLacquer)
    cord.position.y = -(0.22 + c * 0.04)
    const disk = new THREE.Mesh(cymbalGeo, matWarmBrass)
    disk.position.y = -(0.46 + c * 0.08)
    disk.rotation.y = c === 0 ? 0.2 : Math.PI - 0.2
    cPivot.add(cord, disk)
    cymbalPivots.push(cPivot)
    hangingBrassCymbals.add(cPivot)
  }
  graduatedBronzeBellRack.add(hangingBrassCymbals)

  // Ritual Brocade Altar Table (handheld Cấp Sắc bronze bell, divination blocks & incense censer)
  const ritualBrocadeAltarTable = new THREE.Group()
  ritualBrocadeAltarTable.name = 'ritualBrocadeAltarTable'
  ritualBrocadeAltarTable.position.set(0, courtY, -0.38)
  namedNodes.ritualBrocadeAltarTable = ritualBrocadeAltarTable

  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.06, 4), matHardwood)
  tableTop.rotation.y = Math.PI * 0.25
  tableTop.scale.set(1.35, 1.0, 0.76)
  tableTop.position.y = 0.78
  const altarCloth = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.92), matDaoBrocade)
  altarCloth.position.set(0, 0.46, 0.37)
  ritualBrocadeAltarTable.add(tableTop, altarCloth)
  for (const lx of [-0.54, 0.54]) {
    for (const lz of [-0.28, 0.28]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.78, 6), matDarkTimber)
      leg.position.set(lx, 0.39, lz)
      ritualBrocadeAltarTable.add(leg)
    }
  }
  // Handheld Dao Cấp Sắc bell + brass incense censer + wooden divination blocks
  const handBell = new THREE.Mesh(bellGeo, matCastBronze)
  handBell.scale.setScalar(0.32)
  handBell.position.set(-0.28, 0.81, 0.05)
  const handBellGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.14, 6), matHardwood)
  handBellGrip.position.set(-0.28, 1.02, 0.05)
  const censer = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.075, 0.14, 12), matWarmBrass)
  censer.position.set(0, 0.88, -0.04)
  ritualBrocadeAltarTable.add(handBell, handBellGrip, censer)
  for (let s = 0; s < 3; s++) {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.24, 4), matCrimsonLacquer)
    stick.position.set((s - 1) * 0.02, 1.02, -0.04)
    stick.rotation.z = (s - 1) * 0.09 + (rng() - 0.5) * 0.02
    ritualBrocadeAltarTable.add(stick)
  }
  for (const dx of [0.24, 0.36]) {
    const block = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6, 0, Math.PI), matCrimsonLacquer)
    block.scale.set(0.65, 1.35, 0.45)
    block.rotation.x = -Math.PI * 0.5
    block.position.set(dx, 0.82, 0.08)
    ritualBrocadeAltarTable.add(block)
  }
  group.add(ritualBrocadeAltarTable)

  // Tall Red Dao Embroidered Ceremonial Gate-Arch Banner + Twin Nocturnal Festival Lanterns
  const redDaoCeremonialArchBanner = new THREE.Group()
  redDaoCeremonialArchBanner.name = 'redDaoCeremonialArchBanner'
  redDaoCeremonialArchBanner.position.set(0, courtY, -1.76)
  namedNodes.redDaoCeremonialArchBanner = redDaoCeremonialArchBanner

  for (const ax of [-1.55, 1.55]) {
    const aPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 3.45, 9), matBamboo)
    aPost.position.set(ax, 1.725, 0)
    redDaoCeremonialArchBanner.add(aPost)
  }
  const archLintel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.72, 9), matCrimsonLacquer)
  archLintel.rotation.z = Math.PI * 0.5
  archLintel.position.y = 3.36
  const topValance = new THREE.Mesh(new THREE.PlaneGeometry(2.96, 0.52), matDaoBrocade)
  topValance.position.set(0, 3.04, 0.02)
  redDaoCeremonialArchBanner.add(archLintel, topValance)

  const scrollPivots: THREE.Group[] = []
  for (const sx of [-0.95, 0, 0.95]) {
    const sPivot = new THREE.Group()
    sPivot.position.set(sx, 2.78, 0.03)
    const scrollCloth = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 1.78), matDaoScroll)
    scrollCloth.position.y = -0.89
    sPivot.add(scrollCloth)
    scrollPivots.push(sPivot)
    redDaoCeremonialArchBanner.add(sPivot)
  }
  group.add(redDaoCeremonialArchBanner)

  const nocturnalFestivalLanterns = new THREE.Group()
  nocturnalFestivalLanterns.name = 'nocturnalFestivalLanterns'
  nocturnalFestivalLanterns.position.set(0, courtY, -1.68)
  namedNodes.nocturnalFestivalLanterns = nocturnalFestivalLanterns
  const lanternSwingers: THREE.Group[] = []
  for (const lx of [-1.76, 1.76]) {
    const lPivot = new THREE.Group()
    lPivot.position.set(lx, 3.32, 0.08)
    const lBody = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), matLanternGlow)
    lBody.scale.set(0.86, 1.28, 0.86)
    lBody.position.y = -0.34
    const lCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.07, 10), matDarkTimber)
    lCap.position.y = -0.09
    const lTassel = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.28, 6), matCrimsonLacquer)
    lTassel.rotation.x = Math.PI
    lTassel.position.y = -0.68
    lPivot.add(lBody, lCap, lTassel)
    lanternSwingers.push(lPivot)
    nocturnalFestivalLanterns.add(lPivot)
  }
  group.add(nocturnalFestivalLanterns)

  enableShadows(group, true, true)

  return {
    spec: DAO_FESTIVAL_BELL_DRUM_SCULPT_SPEC,
    group,
    namedNodes,
    nocturnalMaterials,
    update(_dt: number, elapsed: number): void {
      const gust = sampleTravelingWindGust(options.worldX ?? 0, options.worldZ ?? 0, elapsed)
      ceremonialBarrelDrum.rotation.x = Math.sin(elapsed * 1.5) * 0.022 * gust
      for (let b = 0; b < bellPivots.length; b++) {
        bellPivots[b].rotation.x = Math.sin(elapsed * (2.1 + b * 0.35) + b) * 0.075 * gust
        bellPivots[b].rotation.z = Math.cos(elapsed * 1.6 + b) * 0.035 * gust
      }
      for (let c = 0; c < cymbalPivots.length; c++) {
        cymbalPivots[c].rotation.z = Math.sin(elapsed * 2.6 + c * 1.4) * 0.09 * gust
      }
      for (let s = 0; s < scrollPivots.length; s++) {
        scrollPivots[s].rotation.x = Math.sin(elapsed * 1.75 + s * 0.8) * 0.065 * gust
      }
      for (let l = 0; l < lanternSwingers.length; l++) {
        lanternSwingers[l].rotation.z = Math.sin(elapsed * 1.95 + l * 1.2) * 0.085 * gust
      }
    },
    dispose(): void {
      disposeGroupResources(group)
    },
  }
}
