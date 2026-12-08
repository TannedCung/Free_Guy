/**
 * Na Hang Studio Ghibli 3D Character Studio — Cultural Craft Artisans, Bespoke Workstations,
 * Watermill Trip-Hammer Blacksmith Sync & Articulated Mountain Scooter Riders (`CraftArtisansCatalog.ts`).
 *
 * Routes 100% of the 7 Na Hang Tày & Red Dao cultural craft artisans and valley scooter riders
 * through `assembleCharacterInStudio` + `solveCharacterMotionZeroGC` with:
 *  - Bespoke held/worn micro-rigged cultural instruments, tools & 2nd-order spring pivots
 *  - Optional 1:1 phase-synchronized 3D craft workstations (`includeWorkstation: true`)
 *  - Live zero-GC cam-wiper & blackbody billet coupling with `TayWatermillAndForge.ts`
 *  - Exact 0-allocation per-frame `update()` loops and 100% Kazuo Oga matte gouache compliance
 */
import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from '../contracts'
import { sampleTravelingWindGust, type GhibliShaderUniforms } from '../GhibliMaterials'
import { resolveAaaCastGlbUrlForSpec } from '../AaaGlbRuntime'
import { GHIBLI_KIT_BASE_URL } from '../SharedGlbAssetRegistry'
import type { TayForgeArtisanSyncState } from '../objects/TayWatermillAndForge'
import {
  DEFAULT_GHIBLI_DIORAMA_SCALE,
  TWO_PI,
  createStudioTracker,
  disposeStudioTracker,
  enforceStudioCharacterGouache,
  expDamp,
  makeStudioGouacheMat,
  seededUnit,
  trackStudioGeo,
  type CharacterActivityPose,
  type CraftArtisanRole,
  type GhibliAttireStyle,
  type GhibliCharacterSpec,
  type GhibliHairStyle,
  type StudioCharacterRig,
  type StudioMotionParams,
  type StudioResourceTracker,
} from './CharacterStudioContracts'
import { applyHandGripPoseZeroGC, solveCharacterMotionZeroGC } from './MotionEngine'
import { assembleCharacterInStudio, computeSeamlessSmoothNormals } from './SkeletonRigStudio'
import {
  createVrmCharacterAdapter,
  type VrmCharacterAdapter,
} from './VrmCharacterAdapter'
import {
  getRedDaoBrocadeTexture,
  getTayIndigoWeaveTexture,
  getWovenBambooGuiTexture,
} from './VernacularAtelier'

// ============================================================================
// 1. Public Types & Canonical 7D+ Cultural Craft Artisan Catalog
// ============================================================================

export const CRAFT_ARTISAN_ROLES: readonly CraftArtisanRole[] = [
  'tay_hat_then_singer',
  'tay_brocade_weaver',
  'tay_ruou_distiller',
  'dao_ritual_drummer',
  'shan_tea_roaster',
  'buffalo_flute_child',
  'tay_dao_blacksmith',
]

export interface NaHangCraftArtisanOptions {
  role: CraftArtisanRole
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
  /**
   * When true, builds and phase-animates the full bespoke 3D craft workstation
   * (loom, still, ritual drum, tea-roasting wok hearth, horned anvil, Then offering mat,
   * or meadow boulder) around/beneath the artisan. Defaults to `false` so station-bound
   * world placements inside architectural workshops never duplicate stationary furniture.
   */
  includeWorkstation?: boolean
  /**
   * Optional explicit reference to `TayWatermillAndForge`'s live cam-hammer sync state.
   * When omitted, `tay_dao_blacksmith` also auto-discovers `rig.root.parent?.userData.tayForgeLiveSync`.
   */
  forgeSync?: Readonly<TayForgeArtisanSyncState>
}

export interface NaHangCraftArtisanResult {
  group: THREE.Group
  rig: StudioCharacterRig
  vrmAdapter?: VrmCharacterAdapter | null
  workstationGroup: THREE.Group | null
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
  rig: StudioCharacterRig
  headPivot: THREE.Group
  spineGroup: THREE.Group
  scarfPivot: THREE.Group
  update: (dt: number, elapsed: number, bankRad: number, speedMps: number, gust: number) => void
  dispose: () => void
}

export function getCraftArtisanActivityPose(role: CraftArtisanRole): CharacterActivityPose {
  switch (role) {
    case 'tay_hat_then_singer':
      return 'playing_dan_tinh'
    case 'tay_brocade_weaver':
      return 'weaving_loom'
    case 'tay_ruou_distiller':
      return 'distilling_wine'
    case 'dao_ritual_drummer':
      return 'drumming_ritual'
    case 'shan_tea_roaster':
      return 'roasting_tea'
    case 'buffalo_flute_child':
      return 'playing_flute'
    case 'tay_dao_blacksmith':
      return 'forging_iron'
  }
}

export function getCraftArtisanStudioSpec(role: CraftArtisanRole, seed = 41): GhibliCharacterSpec {
  switch (role) {
    case 'tay_hat_then_singer':
      return {
        stature: 'average',
        heightM: 1.59,
        bodyBuild: 'slender',
        widthScale: 0.97,
        face: {
          skinTone: '#e5b994',
          irisColor: '#35241b',
          blushColor: '#e68e84',
          expression: 'cheerful',
          eyeShape: 'almond_gentle',
          browArch: 'soft_arch',
          noseProfile: 'straight_bridge',
          ageCharacter: 'adult',
          earrings: 'silver_hoop',
        },
        hairStyle: 'tay_chignon_bun',
        hairColor: '#222028',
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
        heldProp: 'dan_tinh_lute',
      }

    case 'tay_brocade_weaver':
      return {
        stature: 'average',
        heightM: 1.58,
        bodyBuild: 'slender',
        widthScale: 0.96,
        face: {
          skinTone: '#e6bc98',
          irisColor: '#34241b',
          blushColor: '#e4938c',
          expression: 'serene',
          eyeShape: 'almond_gentle',
          browArch: 'soft_arch',
          noseProfile: 'button',
          ageCharacter: 'adult',
          earrings: 'silver_hoop',
        },
        hairStyle: 'long_indigo_braid',
        hairColor: '#1f1d24',
        headgear: 'khan_cham_tay',
        headgearColor: '#283b5c',
        attire: {
          style: 'tay_cham_indigo_tunic',
          primaryColor: '#2b4063',
          secondaryColor: '#1b2230',
          accentColor: '#c94038',
          trouserColor: '#22314a',
          shoeColor: '#9e4438',
        },
        heldProp: 'loom_shuttle_beater',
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
          eyeShape: 'round_warm',
          browArch: 'determined',
          noseProfile: 'broad_warm',
          ageCharacter: 'adult',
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
          eyeShape: 'wise_narrow',
          browArch: 'determined',
          noseProfile: 'straight_bridge',
          ageCharacter: 'elder',
          facialHair: 'wispy_beard',
          earrings: 'dao_tassel_stud',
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
          eyeShape: 'wise_narrow',
          browArch: 'kind_droop',
          noseProfile: 'straight_bridge',
          ageCharacter: 'elder',
          facialHair: 'wispy_beard',
        },
        hairStyle: 'elder_silver_bun',
        hairColor: '#c9cdd4',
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
        heldProp: 'tea_roasting_paddle',
      }

    case 'buffalo_flute_child': {
      // Preserve braided_pigtails for canonical world seed 9105 while allowing windswept_fringe variants
      const childHair: GhibliHairStyle = seed % 4 === 3 ? 'windswept_fringe' : 'braided_pigtails'
      return {
        stature: 'short',
        heightM: 1.26,
        bodyBuild: 'slender',
        widthScale: 0.94,
        face: {
          skinTone: '#e5b993',
          irisColor: '#35241a',
          blushColor: '#e8948c',
          expression: 'cheerful',
          eyeShape: 'bright_child',
          browArch: 'soft_arch',
          noseProfile: 'button',
          ageCharacter: 'child',
        },
        hairStyle: childHair,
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
    }

    case 'tay_dao_blacksmith':
      return {
        stature: 'tall',
        heightM: 1.7,
        bodyBuild: 'stocky',
        widthScale: 1.09,
        face: {
          skinTone: '#d4a079',
          irisColor: '#35241a',
          blushColor: '#d98474',
          expression: 'focused',
          eyeShape: 'round_warm',
          browArch: 'determined',
          noseProfile: 'broad_warm',
          ageCharacter: 'adult',
          facialHair: 'mustache',
        },
        hairStyle: 'cropped_neat',
        hairColor: '#272428',
        headgear: 'khan_cham_tay',
        headgearColor: '#293c5c',
        attire: {
          style: 'barista_linen_apron',
          primaryColor: '#2a3d5c',
          secondaryColor: '#5c3922',
          accentColor: '#c4833d',
          trouserColor: '#212d42',
          shoeColor: '#3d2e22',
        },
        heldProp: 'forging_tongs_hammer',
      }
  }
}

// ============================================================================
// 2. Zero-GC Scalar Math, Blackbody & Spring Primitives
// ============================================================================

const CAM_WIPER_SECTORS = 4
const FORGE_WORKSTATION_SPARKS = 8

const _colColdSteel = new THREE.Color('#5a2214')
const _colCherryEmber = new THREE.Color('#d94e16')
const _colBrightMarigold = new THREE.Color('#ffd66b')

let _spOutPos = 0
let _spOutVel = 0

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0
  if (Math.abs(denom) < 1e-6) return x >= edge1 ? 1 : 0
  const t = clamp01((x - edge0) / denom)
  return t * t * (3.0 - 2.0 * t)
}

function stepSecondOrderSpringZeroGC(
  pos: number,
  vel: number,
  target: number,
  omega: number,
  zeta: number,
  dt: number,
  lo: number,
  hi: number,
): void {
  if (dt <= 1e-6) {
    _spOutPos = clamp(target, lo, hi)
    _spOutVel = 0
    return
  }
  const h = Math.min(0.05, dt)
  const w2 = omega * omega
  const denom = 1.0 + 2.0 * zeta * omega * h + w2 * h * h
  let v = (vel + w2 * (target - pos) * h) / denom
  let x = pos + v * h
  if (x < lo) {
    x = lo
    if (v < 0) v *= -0.2
  } else if (x > hi) {
    x = hi
    if (v > 0) v *= -0.2
  }
  _spOutPos = x
  _spOutVel = v
}

function applyBlackbodyMatGlowZeroGC(
  outerMat: THREE.MeshStandardMaterial | null,
  coreMat: THREE.MeshStandardMaterial | null,
  glow01: number,
): void {
  const g = clamp01(glow01)
  if (outerMat) {
    if (g < 0.5) {
      outerMat.color.copy(_colColdSteel).lerp(_colCherryEmber, g * 2.0)
      outerMat.emissive.copy(_colColdSteel).lerp(_colCherryEmber, g * 2.0)
    } else {
      outerMat.color.copy(_colCherryEmber).lerp(_colBrightMarigold, (g - 0.5) * 1.55)
      outerMat.emissive.copy(_colCherryEmber).lerp(_colBrightMarigold, (g - 0.5) * 1.45)
    }
    outerMat.emissiveIntensity = 0.24 + 0.85 * g
  }
  if (coreMat) {
    coreMat.color.copy(_colCherryEmber).lerp(_colBrightMarigold, clamp01(0.25 + g * 0.75))
    coreMat.emissive.copy(_colCherryEmber).lerp(_colBrightMarigold, clamp01(0.2 + g * 0.8))
    coreMat.emissiveIntensity = 0.32 + 0.96 * g
  }
}

function quinticSmooth01(x: number): number {
  const t = clamp01(x)
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
}

function makeRoundedPlanarRect(halfW: number, halfH: number, r: number): THREE.Shape {
  const cr = Math.max(1e-5, Math.min(r, halfW * 0.9, halfH * 0.9))
  const s = new THREE.Shape()
  s.moveTo(-halfW + cr, -halfH)
  s.lineTo(halfW - cr, -halfH)
  s.absarc(halfW - cr, -halfH + cr, cr, -Math.PI * 0.5, 0, false)
  s.lineTo(halfW, halfH - cr)
  s.absarc(halfW - cr, halfH - cr, cr, 0, Math.PI * 0.5, false)
  s.lineTo(-halfW + cr, halfH)
  s.absarc(-halfW + cr, halfH - cr, cr, Math.PI * 0.5, Math.PI, false)
  s.lineTo(-halfW, -halfH + cr)
  s.absarc(-halfW + cr, -halfH + cr, cr, Math.PI, Math.PI * 1.5, false)
  return s
}

/**
 * Hand-planed chamfered/beveled timber, stone & forged-iron block geometry (`ExtrudeGeometry`
 * with rounded corners, smooth 3D bevels, normalized UVs, and welded smooth normals — zero `BoxGeometry`!).
 */
function createRoundedCraftTimberGeo(
  tracker: StudioResourceTracker,
  wx: number,
  wy: number,
  wz: number,
  cornerFrac = 0.2,
  bevelFrac = 0.22,
  curveSegs = 5,
  bevelSegs = 2,
): THREE.BufferGeometry {
  let dimA: number
  let dimB: number
  let extDim: number
  let axisMode: 'x' | 'y' | 'z'

  if (wy <= wx && wy <= wz) {
    dimA = wx
    dimB = wz
    extDim = wy
    axisMode = 'y'
  } else if (wz <= wx && wz <= wy) {
    dimA = wx
    dimB = wy
    extDim = wz
    axisMode = 'z'
  } else {
    dimA = wz
    dimB = wy
    extDim = wx
    axisMode = 'x'
  }

  const minPlanarHalf = Math.min(dimA, dimB) * 0.5
  const bevel = Math.max(1e-5, Math.min(extDim * bevelFrac, minPlanarHalf * 0.4))
  const coreDepth = Math.max(1e-5, extDim - 2.0 * bevel)
  const innerHalfA = Math.max(1e-4, dimA * 0.5 - bevel)
  const innerHalfB = Math.max(1e-4, dimB * 0.5 - bevel)
  const cornerR = Math.min(minPlanarHalf * cornerFrac * 2.0, innerHalfA * 0.86, innerHalfB * 0.86)

  const shape = makeRoundedPlanarRect(innerHalfA, innerHalfB, cornerR)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSegs,
    curveSegments: curveSegs,
    steps: 1,
  })
  geo.translate(0, 0, -coreDepth * 0.5)
  if (axisMode === 'y') {
    geo.rotateX(-Math.PI * 0.5)
  } else if (axisMode === 'x') {
    geo.rotateY(Math.PI * 0.5)
  }

  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined
  if (uv) {
    const invWx = 1.0 / Math.max(1e-4, wx)
    const invWy = 1.0 / Math.max(1e-4, wy)
    const invWz = 1.0 / Math.max(1e-4, wz)
    for (let i = 0; i < pos.count; i++) {
      const u = axisMode === 'x' ? pos.getZ(i) * invWz + 0.5 : pos.getX(i) * invWx + 0.5
      const v = axisMode === 'y' ? pos.getZ(i) * invWz + 0.5 : pos.getY(i) * invWy + 0.5
      uv.setXY(i, u, v)
    }
    uv.needsUpdate = true
  }

  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

/**
 * High-segment C2-interpolated `LatheGeometry` (`28–36` radial segments) with welded seam normals
 * for clay hearths, copper stills, `chõ gỗ` steamers, cast-iron tea woks, drums, and barrels.
 */
function createSmoothWorkstationLatheGeo(
  tracker: StudioResourceTracker,
  anchors: readonly [number, number][],
  radialSegs = 12,
  axialSamples = 14,
  botCapH = 0,
  topCapH = 0,
): THREE.BufferGeometry {
  const n = anchors.length
  const slopes = new Float64Array(n)
  const secants = new Float64Array(Math.max(1, n - 1))
  for (let i = 0; i < n - 1; i++) {
    const dy = Math.max(1e-6, anchors[i + 1][1] - anchors[i][1])
    secants[i] = (anchors[i + 1][0] - anchors[i][0]) / dy
  }
  slopes[0] = secants[0]
  slopes[n - 1] = secants[n - 2]
  for (let i = 1; i < n - 1; i++) {
    slopes[i] = secants[i - 1] * secants[i] <= 0 ? 0 : (secants[i - 1] + secants[i]) * 0.5
  }

  const pts: THREE.Vector2[] = []
  const r0 = anchors[0][0]
  const y0 = anchors[0][1]
  const rLast = anchors[n - 1][0]
  const yLast = anchors[n - 1][1]

  if (botCapH > 1e-6 && r0 > 1e-5) {
    for (let c = 0; c < 3; c++) {
      const ang = (c / 3) * Math.PI * 0.5
      pts.push(new THREE.Vector2(r0 * Math.sin(ang), y0 - botCapH * Math.cos(ang)))
    }
  }

  let segIdx = 0
  for (let s = 0; s <= axialSamples; s++) {
    const y = y0 + (yLast - y0) * (s / axialSamples)
    while (segIdx < n - 2 && y > anchors[segIdx + 1][1]) segIdx++
    const ya = anchors[segIdx][1]
    const yb = anchors[segIdx + 1][1]
    const h = Math.max(1e-6, yb - ya)
    const t = clamp01((y - ya) / h)
    const t2 = t * t
    const t3 = t2 * t
    const rH =
      (2 * t3 - 3 * t2 + 1) * anchors[segIdx][0] +
      (t3 - 2 * t2 + t) * h * slopes[segIdx] +
      (-2 * t3 + 3 * t2) * anchors[segIdx + 1][0] +
      (t3 - t2) * h * slopes[segIdx + 1]
    const rQ = anchors[segIdx][0] + (anchors[segIdx + 1][0] - anchors[segIdx][0]) * quinticSmooth01(t)
    pts.push(new THREE.Vector2(Math.max(1e-5, rH * 0.68 + rQ * 0.32), y))
  }

  if (topCapH > 1e-6 && rLast > 1e-5) {
    for (let c = 1; c <= 3; c++) {
      const ang = (c / 3) * Math.PI * 0.5
      pts.push(new THREE.Vector2(rLast * Math.cos(ang), yLast + topCapH * Math.sin(ang)))
    }
  }

  const geo = new THREE.LatheGeometry(pts, Math.max(8, Math.min(12, radialSegs)))
  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

function createSmoothRodGeo(
  tracker: StudioResourceTracker,
  rTop: number,
  rBot: number,
  len: number,
  radialSegs = 10,
): THREE.BufferGeometry {
  const half = len * 0.5
  const cap = Math.min(len * 0.22, Math.min(rTop, rBot) * 0.25)
  const axialSegs = Math.max(2, Math.min(10, Math.round(len / Math.max(1e-4, Math.max(rTop, rBot)))))
  return createSmoothWorkstationLatheGeo(
    tracker,
    [
      [rBot, -half + cap],
      [(rBot + rTop) * 0.5, 0],
      [rTop, half - cap],
    ],
    radialSegs,
    axialSegs,
    cap,
    cap,
  )
}

function createSmoothKarstBoulderGeo(
  tracker: StudioResourceTracker,
  radius: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 12, 8)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    let y = pos.getY(i)
    const z = pos.getZ(i)
    const nx = x / radius
    const ny = y / radius
    const nz = z / radius
    // Smooth low-frequency water-worn river limestone swell (zero faceted polyhedron edges!)
    const swell =
      1.0 +
      0.08 * Math.sin(nx * 2.4 + nz * 1.7) +
      0.06 * Math.cos(ny * 2.1 - nx * 1.5) +
      0.04 * Math.sin(nz * 2.8 + ny * 1.4)
    if (ny < -0.35) {
      const flat = quinticSmooth01(Math.min(1, (-0.35 - ny) / 0.65))
      y *= 1.0 - 0.34 * flat
    }
    pos.setXYZ(i, x * swell, y * swell, z * swell)
  }
  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

function createSoftGouachePuffGeo(
  tracker: StudioResourceTracker,
  radius: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 10, 8)
  geo.scale(sx, sy, sz)
  computeSeamlessSmoothNormals(geo)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i) + radius * 0.14
    const pz = pos.getZ(i)
    const len = Math.hypot(px, py, pz) || 1
    const nx = norm.getX(i) * 0.35 + (px / len) * 0.65
    const ny = norm.getY(i) * 0.35 + (py / len) * 0.65
    const nz = norm.getZ(i) * 0.35 + (pz / len) * 0.65
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return trackStudioGeo(tracker, geo)
}

// ============================================================================
// 3. Per-Role Micro-Rigged Attachments & Optional Synchronized Workstations
// ============================================================================

interface ArtisanMicroRigRefs {
  // Hat Then
  xocHandPivot: THREE.Group | null
  danTinhTasselMount: THREE.Group | null
  danTinhStrings: THREE.Mesh[]
  incenseWisp: THREE.Mesh | null

  // Brocade Weaver
  boatShuttleGroup: THREE.Group | null
  auxShuttleCatchL: THREE.Group | null
  heddleFrameA: THREE.Group | null
  heddleFrameB: THREE.Group | null
  reedBeaterPivot: THREE.Group | null
  treadlePivotL: THREE.Group | null
  treadlePivotR: THREE.Group | null

  // Ruou Men La Distiller
  tastingCupGroup: THREE.Group | null
  ladleSteamWisps: THREE.Mesh[]
  stillSteamWisps: THREE.Mesh[]
  condenserDropMesh: THREE.Mesh | null

  // Dao Ritual Drummer
  bellStreamerPivot: THREE.Group | null
  bellClapperMesh: THREE.Mesh | null
  drumheadPivot: THREE.Group | null

  // Shan Tea Roaster
  tossedTeaLeaves: THREE.Mesh[]
  handSteamWisps: THREE.Mesh[]
  wokTeaMoundGroup: THREE.Group | null

  // Flute Child
  fluteTasselPivot: THREE.Group | null

  // Blacksmith
  heldBilletOuterMat: THREE.MeshStandardMaterial | null
  heldBilletCoreMat: THREE.MeshStandardMaterial | null
  workstationBilletMesh: THREE.Mesh | null
  workstationBilletMat: THREE.MeshStandardMaterial | null
  workstationSparks: THREE.Mesh[]
}

function createEmptyMicroRigRefs(): ArtisanMicroRigRefs {
  return {
    xocHandPivot: null,
    danTinhTasselMount: null,
    danTinhStrings: [],
    incenseWisp: null,
    boatShuttleGroup: null,
    auxShuttleCatchL: null,
    heddleFrameA: null,
    heddleFrameB: null,
    reedBeaterPivot: null,
    treadlePivotL: null,
    treadlePivotR: null,
    tastingCupGroup: null,
    ladleSteamWisps: [],
    stillSteamWisps: [],
    condenserDropMesh: null,
    bellStreamerPivot: null,
    bellClapperMesh: null,
    drumheadPivot: null,
    tossedTeaLeaves: [],
    handSteamWisps: [],
    wokTeaMoundGroup: null,
    fluteTasselPivot: null,
    heldBilletOuterMat: null,
    heldBilletCoreMat: null,
    workstationBilletMesh: null,
    workstationBilletMat: null,
    workstationSparks: [],
  }
}

function attachRoleMicroRigAndWorkstation(
  role: CraftArtisanRole,
  rig: StudioCharacterRig,
  tracker: StudioResourceTracker,
  includeWorkstation: boolean,
): { refs: ArtisanMicroRigRefs; workstationGroup: THREE.Group | null } {
  const refs = createEmptyMicroRigRefs()
  const H = rig.heightM
  const S = rig.dioramaScale
  const SH = H * S

  const warmTimberMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.warmTimber, 0.84)
  const darkIronwoodMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.darkStiltTimber, 0.86)
  const bambooCulmMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.agedBamboo, 0.82)
  const bambooWovenMat = makeStudioGouacheMat(tracker, '#cca96e', 0.84, {
    map: getWovenBambooGuiTexture(),
    side: THREE.DoubleSide,
  })
  const brassMat = makeStudioGouacheMat(tracker, '#d8aa48', 0.76, { metalness: 0.07 })
  const crimsonSilkMat = makeStudioGouacheMat(tracker, '#c82d27', 0.84, { side: THREE.DoubleSide })
  const forgedIronMat = makeStudioGouacheMat(tracker, '#363b43', 0.78, { metalness: 0.08 })
  const steamGouacheMat = makeStudioGouacheMat(tracker, '#f5f1e6', 0.88, {
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
  })

  let workstationGroup: THREE.Group | null = null
  if (includeWorkstation) {
    workstationGroup = new THREE.Group()
    workstationGroup.name = `workstation_${role}`
    rig.root.add(workstationGroup)
  }

  // --------------------------------------------------------------------------
  // 1. `tay_hat_then_singer`: Hand-Held `Chùm Xóc Nhạc` Chain + Lute Tassel + Offering Mat
  // --------------------------------------------------------------------------
  if (role === 'tay_hat_then_singer') {
    // Brass `Chùm xóc nhạc` finger-loop jingle chain dangling from plucking right wrist
    const xocHandMount = new THREE.Group()
    xocHandMount.name = 'artisan_xocNhacHandMount'
    xocHandMount.position.set(0.012 * H, -0.026 * H, 0.018 * H)
    rig.wristR.add(xocHandMount)

    const fingerRing = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.016 * H, 0.003 * H, 6, 12)),
      ),
      brassMat,
    )
    xocHandMount.add(fingerRing)

    const xocHandPivot = new THREE.Group()
    xocHandPivot.name = 'artisan_xocNhacHandChainPivot'
    xocHandMount.add(xocHandPivot)
    refs.xocHandPivot = xocHandPivot

    const linkGeo = trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.014 * H, 0.0028 * H, 6, 12)),
    )
    const bellBeadGeo = trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.0085 * H, 8, 6)),
    )
    for (let k = 0; k < 3; k++) {
      const link = new THREE.Mesh(linkGeo, brassMat)
      link.position.set((k - 1) * 0.006 * H, -(0.022 + k * 0.019) * H, 0)
      link.rotation.y = k * 0.9
      const bellBead = new THREE.Mesh(bellBeadGeo, brassMat)
      bellBead.position.set((k - 1) * 0.012 * H, -(0.032 + k * 0.019) * H, 0.006 * H)
      xocHandPivot.add(link, bellBead)
    }
    const silkRibbon = new THREE.Mesh(
      createSmoothWorkstationLatheGeo(
        tracker,
        [
          [0.013 * H, -0.034 * H],
          [0.009 * H, 0],
          [0.002 * H, 0.034 * H],
        ],
        22,
        12,
        0.002 * H,
        0.002 * H,
      ),
      crimsonSilkMat,
    )
    silkRibbon.position.set(0, -0.098 * H, 0)
    xocHandPivot.add(silkRibbon)

    // Discover `prop_danTinhLute` headstock tassel & 3 taut silk strings for micro-vibration
    const luteObj = rig.lumbarGroup.getObjectByName('prop_danTinhLute')
    if (luteObj) {
      for (let i = 0; i < luteObj.children.length; i++) {
        const ch = luteObj.children[i]
        if (ch instanceof THREE.Group && ch.position.y > 0.32 * H) {
          refs.danTinhTasselMount = ch
        } else if (
          ch instanceof THREE.Mesh &&
          ch.position.y > 0.14 * H &&
          ch.position.z > 0.03 * H
        ) {
          refs.danTinhStrings.push(ch)
        }
      }
    }

    if (workstationGroup) {
      const seatTopY = (rig.shinLen + rig.ankleHeight * 0.64) * S
      // Handwoven round sedge performance mat (`chiếu cói viền điều`, 36 radial segs — zero polygon edges!)
      const sedgeMat = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.46 * SH, 0.47 * SH, 0.012, 36),
        bambooWovenMat,
      )
      sedgeMat.position.set(0.04 * SH, 0.006, 0.12 * SH)
      sedgeMat.receiveShadow = true
      const matTrim = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.462 * SH, 0.01, 7, 18)),
        ),
        crimsonSilkMat,
      )
      matTrim.rotation.x = Math.PI * 0.5
      matTrim.position.set(0.04 * SH, 0.011, 0.12 * SH)
      workstationGroup.add(sedgeMat, matTrim)

      // Hand-planed chamfered ironwood `ghế đẩu` low bench flush at `y = 0.000m .. seatTopY`
      const benchSeat = new THREE.Mesh(
        createRoundedCraftTimberGeo(tracker, 0.32 * SH, 0.032 * SH, 0.19 * SH, 0.24, 0.3),
        darkIronwoodMat,
      )
      benchSeat.position.set(0, seatTopY - 0.016 * SH, -0.05 * SH)
      benchSeat.castShadow = true
      workstationGroup.add(benchSeat)
      const legH = Math.max(0.04, seatTopY - 0.032 * SH)
      const benchLegGeo = createSmoothRodGeo(tracker, 0.016 * SH, 0.014 * SH, legH, 22)
      for (const lx of [-0.13, 0.13]) {
        for (const lz of [-0.11, 0.01]) {
          const leg = new THREE.Mesh(benchLegGeo, darkIronwoodMat)
          leg.position.set(lx * SH, legH * 0.5, lz * SH)
          leg.castShadow = true
          workstationGroup.add(leg)
        }
      }

      // Turned vermilion-and-gold lacquer `mâm lễ Then` offering tray + celadon incense burner
      const trayX = 0.25 * SH
      const trayZ = 0.28 * SH
      const trayPedestal = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.098 * SH, -0.047 * SH],
            [0.068 * SH, 0],
            [0.078 * SH, 0.047 * SH],
          ],
          30,
          16,
          0.002 * SH,
          0.002 * SH,
        ),
        crimsonSilkMat,
      )
      trayPedestal.position.set(trayX, 0.048 * SH, trayZ)
      const trayTop = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.118 * SH, -0.01 * SH],
            [0.135 * SH, 0.01 * SH],
          ],
          32,
          12,
          0.002 * SH,
          0.002 * SH,
        ),
        crimsonSilkMat,
      )
      trayTop.position.set(trayX, 0.102 * SH, trayZ)
      const goldRim = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.132 * SH, 0.006 * SH, 7, 16)),
        ),
        brassMat,
      )
      goldRim.rotation.x = Math.PI * 0.5
      goldRim.position.set(trayX, 0.112 * SH, trayZ)
      const censer = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.026 * SH, -0.024 * SH],
            [0.038 * SH, 0],
            [0.035 * SH, 0.024 * SH],
          ],
          28,
          14,
          0.002 * SH,
          0.002 * SH,
        ),
        makeStudioGouacheMat(tracker, '#bdd1c2', 0.78),
      )
      censer.position.set(trayX, 0.136 * SH, trayZ)

      const emberTipMat = makeStudioGouacheMat(tracker, '#ff9f38', 0.78, {
        emissive: '#ff6e1a',
        emissiveIntensity: 0.75,
        nocturnal: true,
      })
      const stickGeo = createSmoothRodGeo(tracker, 0.002 * SH, 0.002 * SH, 0.09 * SH, 12)
      const emberGeo = trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.0045 * SH, 14, 10)),
      )
      for (let st = -1; st <= 1; st++) {
        const stick = new THREE.Mesh(stickGeo, crimsonSilkMat)
        stick.position.set(trayX + st * 0.009 * SH, 0.195 * SH, trayZ)
        stick.rotation.z = -st * 0.09
        const ember = new THREE.Mesh(emberGeo, emberTipMat)
        ember.position.set(trayX + st * 0.013 * SH, 0.24 * SH, trayZ)
        workstationGroup.add(stick, ember)
      }

      const incenseWisp = new THREE.Mesh(
        createSoftGouachePuffGeo(tracker, 0.026 * SH, 0.7, 1.6, 0.7),
        steamGouacheMat,
      )
      incenseWisp.position.set(trayX, 0.29 * SH, trayZ)
      workstationGroup.add(trayPedestal, trayTop, goldRim, censer, incenseWisp)
      refs.incenseWisp = incenseWisp
    }
  }

  // --------------------------------------------------------------------------
  // 2. `tay_brocade_weaver`: Shuttle Pass + Sculpted Ironwood/Bamboo Frame Loom (`Khung Cửi`)
  // --------------------------------------------------------------------------
  else if (role === 'tay_brocade_weaver') {
    const shuttleR = rig.propPivotR.getObjectByName('prop_loomBoatShuttle')
    if (shuttleR instanceof THREE.Group) {
      refs.boatShuttleGroup = shuttleR
    }

    // Companion yarn-catch shuttle node in L palm so shuttle hand-off reads crisply at mid-shed
    const auxCatch = new THREE.Group()
    auxCatch.name = 'artisan_loomCatchShuttleL'
    const catchGeo = createSmoothWorkstationLatheGeo(
      tracker,
      [
        [0.004 * H, -0.094 * H],
        [0.015 * H, -0.06 * H],
        [0.02 * H, 0],
        [0.015 * H, 0.06 * H],
        [0.004 * H, 0.094 * H],
      ],
      26,
      20,
      0.004 * H,
      0.004 * H,
    )
    catchGeo.rotateZ(Math.PI * 0.5)
    catchGeo.scale(1.0, 0.6, 0.86)
    computeSeamlessSmoothNormals(catchGeo)
    const catchBody = new THREE.Mesh(catchGeo, warmTimberMat)
    const catchBobbin = new THREE.Mesh(
      createSmoothRodGeo(tracker, 0.009 * H, 0.009 * H, 0.07 * H, 20),
      crimsonSilkMat,
    )
    catchBobbin.rotation.z = Math.PI * 0.5
    catchBobbin.position.y = 0.005 * H
    auxCatch.add(catchBody, catchBobbin)
    auxCatch.visible = false
    rig.propPivotL.add(auxCatch)
    refs.auxShuttleCatchL = auxCatch

    if (workstationGroup) {
      const seatTopY = (rig.shinLen + rig.ankleHeight * 0.64) * S
      const halfLoomW = 0.25 * SH
      const frontPostZ = 0.22 * SH
      const rearPostZ = 0.58 * SH
      const frontPostH = 0.72 * SH
      const rearPostH = 0.64 * SH

      // Hand-planed chamfered weaver bench under seated pelvis
      const benchTop = new THREE.Mesh(
        createRoundedCraftTimberGeo(tracker, 0.42 * SH, 0.032 * SH, 0.19 * SH, 0.22, 0.3),
        warmTimberMat,
      )
      benchTop.position.set(0, seatTopY - 0.016 * SH, -0.05 * SH)
      benchTop.castShadow = true
      workstationGroup.add(benchTop)
      const bLegH = Math.max(0.04, seatTopY - 0.032 * SH)
      const bLegGeo = createRoundedCraftTimberGeo(tracker, 0.034 * SH, bLegH, 0.16 * SH, 0.26, 0.3)
      for (const sx of [-0.18, 0.18]) {
        const bLeg = new THREE.Mesh(bLegGeo, darkIronwoodMat)
        bLeg.position.set(sx * SH, bLegH * 0.5, -0.05 * SH)
        bLeg.castShadow = true
        workstationGroup.add(bLeg)
      }

      // 4-Post mortised chamfered ironwood frame loom (`khung cửi gỗ nghiến`)
      const fPostGeo = createRoundedCraftTimberGeo(
        tracker,
        0.036 * SH,
        frontPostH,
        0.036 * SH,
        0.34,
        0.32,
      )
      const rPostGeo = createRoundedCraftTimberGeo(
        tracker,
        0.036 * SH,
        rearPostH,
        0.036 * SH,
        0.34,
        0.32,
      )
      const lowRailGeo = createRoundedCraftTimberGeo(
        tracker,
        0.028 * SH,
        0.032 * SH,
        rearPostZ - frontPostZ + 0.04 * SH,
        0.32,
        0.3,
      )
      const topCapRailGeo = createSmoothRodGeo(
        tracker,
        0.016 * SH,
        0.016 * SH,
        rearPostZ - frontPostZ + 0.08 * SH,
        24,
      )

      for (const sx of [-1, 1] as const) {
        const px = sx * halfLoomW
        const fPost = new THREE.Mesh(fPostGeo, darkIronwoodMat)
        fPost.position.set(px, frontPostH * 0.5, frontPostZ)
        fPost.castShadow = true
        const rPost = new THREE.Mesh(rPostGeo, darkIronwoodMat)
        rPost.position.set(px, rearPostH * 0.5, rearPostZ)
        rPost.castShadow = true

        const lowRail = new THREE.Mesh(lowRailGeo, warmTimberMat)
        lowRail.position.set(px, 0.11 * SH, (frontPostZ + rearPostZ) * 0.5)

        const topCapRail = new THREE.Mesh(topCapRailGeo, bambooCulmMat)
        topCapRail.rotation.x = Math.PI * 0.5 - 0.21
        topCapRail.position.set(px, (frontPostH + rearPostH) * 0.5, (frontPostZ + rearPostZ) * 0.5)
        workstationGroup.add(fPost, rPost, lowRail, topCapRail)
      }

      // Front woven brocade cloth beam (`trục cuốn vải thổ cẩm`) + Rear cotton warp beam
      const clothY = seatTopY + 0.145 * SH
      const warpY = seatTopY + 0.215 * SH
      const clothBeam = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.032 * SH, 0.032 * SH, halfLoomW * 2.08, 28),
        makeStudioGouacheMat(tracker, '#f0e8d6', 0.82, { map: getRedDaoBrocadeTexture() }),
      )
      clothBeam.rotation.z = Math.PI * 0.5
      clothBeam.position.set(0, clothY, frontPostZ)
      clothBeam.castShadow = true

      const warpBeam = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.036 * SH, 0.036 * SH, halfLoomW * 2.08, 28),
        makeStudioGouacheMat(tracker, '#ede5d2', 0.85),
      )
      warpBeam.rotation.z = Math.PI * 0.5
      warpBeam.position.set(0, warpY, rearPostZ)
      workstationGroup.add(clothBeam, warpBeam)

      // Woven indigo & crimson brocade apron segment transitioning into individual tensioned warp threads
      const spanZ = rearPostZ - frontPostZ
      const warpTiltX = -Math.atan2(warpY - clothY, spanZ)
      const wovenSheet = new THREE.Mesh(
        createRoundedCraftTimberGeo(tracker, halfLoomW * 1.72, 0.005 * SH, spanZ * 0.34, 0.1, 0.26),
        makeStudioGouacheMat(tracker, '#2d4468', 0.84, { map: getTayIndigoWeaveTexture() }),
      )
      wovenSheet.position.set(0, clothY + (warpY - clothY) * 0.17, frontPostZ + spanZ * 0.17)
      wovenSheet.rotation.x = warpTiltX
      workstationGroup.add(wovenSheet)

      const warpStrandMat = makeStudioGouacheMat(tracker, '#f1ead8', 0.84)
      const indigoStrandMat = makeStudioGouacheMat(tracker, '#354f78', 0.84)
      const warpLen = Math.hypot(spanZ * 0.68, (warpY - clothY) * 0.68)
      const strandGeo = trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(
          new THREE.CylinderGeometry(0.0018 * SH, 0.0018 * SH, warpLen, 10),
        ),
      )
      strandGeo.rotateX(Math.PI * 0.5)
      computeSeamlessSmoothNormals(strandGeo)
      for (let w = 0; w < 15; w++) {
        const wx = ((w / 14) * 2.0 - 1.0) * halfLoomW * 0.82
        const strand = new THREE.Mesh(strandGeo, w % 3 === 0 ? indigoStrandMat : warpStrandMat)
        strand.position.set(wx, clothY + (warpY - clothY) * 0.66, frontPostZ + spanZ * 0.66)
        strand.rotation.x = warpTiltX
        workstationGroup.add(strand)
      }

      // Overhead harness crossbeam + Twin Animated Heddle Frames (`khuôn go` A & B)
      const harnessBar = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.016 * SH, 0.016 * SH, halfLoomW * 2.1, 24),
        bambooCulmMat,
      )
      harnessBar.rotation.z = Math.PI * 0.5
      harnessBar.position.set(0, frontPostH - 0.03 * SH, frontPostZ + spanZ * 0.52)
      workstationGroup.add(harnessBar)

      const heddleStickGeo = createSmoothRodGeo(tracker, 0.008 * SH, 0.008 * SH, halfLoomW * 1.82, 20)
      const heddleCordGeo = trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(
          new THREE.CylinderGeometry(0.0022 * SH, 0.0022 * SH, 0.24 * SH, 10),
        ),
      )
      const makeHeddleFrame = (zOff: number, name: string): THREE.Group => {
        const hGrp = new THREE.Group()
        hGrp.name = name
        hGrp.position.set(0, (clothY + warpY) * 0.52, frontPostZ + spanZ * zOff)
        const topStick = new THREE.Mesh(heddleStickGeo, bambooCulmMat)
        topStick.rotation.z = Math.PI * 0.5
        topStick.position.y = 0.075 * SH
        const botStick = new THREE.Mesh(heddleStickGeo, bambooCulmMat)
        botStick.rotation.z = Math.PI * 0.5
        botStick.position.y = -0.075 * SH
        hGrp.add(topStick, botStick)
        for (const cx of [-0.72, 0.72]) {
          const cord = new THREE.Mesh(heddleCordGeo, warpStrandMat)
          cord.position.set(cx * halfLoomW, 0.14 * SH, 0)
          hGrp.add(cord)
        }
        return hGrp
      }
      refs.heddleFrameA = makeHeddleFrame(0.48, 'loomHeddleFrameA')
      refs.heddleFrameB = makeHeddleFrame(0.57, 'loomHeddleFrameB')
      workstationGroup.add(refs.heddleFrameA, refs.heddleFrameB)

      // Animated Swinging Reed Beater Batten (`khung dập khổ vải`)
      const beaterPivot = new THREE.Group()
      beaterPivot.name = 'loomReedBeaterPivot'
      beaterPivot.position.set(0, frontPostH - 0.02 * SH, frontPostZ + spanZ * 0.3)
      const armLen = frontPostH - 0.02 * SH - clothY
      const sArmGeo = createRoundedCraftTimberGeo(tracker, 0.018 * SH, armLen, 0.022 * SH, 0.35, 0.32)
      for (const sx of [-1, 1] as const) {
        const sArm = new THREE.Mesh(sArmGeo, warmTimberMat)
        sArm.position.set(sx * halfLoomW * 0.9, -armLen * 0.5, 0)
        beaterPivot.add(sArm)
      }
      const reedCap = new THREE.Mesh(
        createRoundedCraftTimberGeo(tracker, halfLoomW * 1.9, 0.048 * SH, 0.026 * SH, 0.28, 0.32),
        darkIronwoodMat,
      )
      reedCap.position.set(0, -armLen + 0.015 * SH, 0)
      beaterPivot.add(reedCap)
      workstationGroup.add(beaterPivot)
      refs.reedBeaterPivot = beaterPivot

      // Twin Articulated Bamboo Foot Treadle Levers (`bàn đạp go`) under embroidered slippers
      const leverGeo = createRoundedCraftTimberGeo(tracker, 0.048 * SH, 0.018 * SH, 0.34 * SH, 0.36, 0.34)
      for (const side of [-1, 1] as const) {
        const tPivot = new THREE.Group()
        tPivot.name = side < 0 ? 'loomTreadlePivotL' : 'loomTreadlePivotR'
        tPivot.position.set(side * 0.075 * SH, 0.036 * SH, rearPostZ - 0.04 * SH)
        const lever = new THREE.Mesh(leverGeo, bambooCulmMat)
        lever.position.set(0, 0.015 * SH, -0.17 * SH)
        tPivot.add(lever)
        workstationGroup.add(tPivot)
        if (side < 0) refs.treadlePivotL = tPivot
        else refs.treadlePivotR = tPivot
      }
    }
  }

  // --------------------------------------------------------------------------
  // 3. `tay_ruou_distiller`: Tasting Bowl + Hip Gourd + Steaming `Rượu Men Lá` Still
  // --------------------------------------------------------------------------
  else if (role === 'tay_ruou_distiller') {
    // Glazed earthenware distillate tasting bowl in L hand (`propPivotL`)
    const cupGroup = new THREE.Group()
    cupGroup.name = 'artisan_wineTastingCup'
    cupGroup.rotation.x = 1.16
    const bowlMesh = new THREE.Mesh(
      createSmoothWorkstationLatheGeo(
        tracker,
        [
          [0.022 * H, -0.016 * H],
          [0.031 * H, 0],
          [0.036 * H, 0.016 * H],
        ],
        28,
        14,
        0.002 * H,
        0.001 * H,
      ),
      makeStudioGouacheMat(tracker, '#c8d8cb', 0.78),
    )
    const liquorDisc = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CircleGeometry(0.031 * H, 28)),
      makeStudioGouacheMat(tracker, '#ebd28a', 0.76),
    )
    liquorDisc.rotation.x = -Math.PI * 0.5
    liquorDisc.position.y = 0.011 * H
    cupGroup.add(bowlMesh, liquorDisc)
    rig.propPivotL.add(cupGroup)
    refs.tastingCupGroup = cupGroup

    // Tied bottle-gourd flask (`bầu rượu ngô`) hanging from waist sash
    const hipGourd = new THREE.Group()
    hipGourd.name = 'artisan_hipWineGourd'
    hipGourd.position.set(-rig.halfTorsoW * 0.92, 0.02 * H, 0.03 * H)
    hipGourd.rotation.z = -0.18
    const gourdFlaskMat = makeStudioGouacheMat(tracker, '#cf8f3a', 0.8)
    const gBody = new THREE.Mesh(
      createSmoothWorkstationLatheGeo(
        tracker,
        [
          [0.028 * H, -0.085 * H],
          [0.039 * H, -0.056 * H],
          [0.017 * H, -0.03 * H],
          [0.025 * H, -0.012 * H],
          [0.01 * H, 0.008 * H],
        ],
        28,
        20,
        0.008 * H,
        0.003 * H,
      ),
      gourdFlaskMat,
    )
    const gTie = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.018 * H, 0.004 * H, 6, 12)),
      ),
      crimsonSilkMat,
    )
    gTie.rotation.x = Math.PI * 0.5
    gTie.position.y = -0.03 * H
    hipGourd.add(gBody, gTie)
    rig.lumbarGroup.add(hipGourd)

    // Rising gouache steam puffs on the hot bamboo wine ladle cup
    const ladleObj = rig.propPivotR.getObjectByName('prop_bambooWineLadle')
    if (ladleObj) {
      for (let s = 0; s < 2; s++) {
        const wisp = new THREE.Mesh(
          createSoftGouachePuffGeo(tracker, 0.022 * H, 1.0, 1.25, 1.0),
          steamGouacheMat,
        )
        wisp.position.set(0, -0.02 * H + s * 0.04 * H, 0.345 * H)
        ladleObj.add(wisp)
        refs.ladleSteamWisps.push(wisp)
      }
    }

    if (workstationGroup) {
      const stZ = 0.42 * SH
      const clayMat = makeStudioGouacheMat(tracker, '#985c42', 0.89)
      const copperMat = makeStudioGouacheMat(tracker, '#b86c3c', 0.77, { metalness: 0.07 })
      const jarGlazeMat = makeStudioGouacheMat(tracker, '#613c26', 0.78)
      const hearthGlowMat = makeStudioGouacheMat(tracker, '#e85b1a', 0.8, {
        emissive: '#ff7420',
        emissiveIntensity: 0.82,
        nocturnal: true,
      })

      // Smooth C2 hand-molded clay hearth (`32` radial segs) + glowing ember bed
      const hearthBase = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.242 * SH, 0.0],
            [0.228 * SH, 0.1 * SH],
            [0.205 * SH, 0.2 * SH],
            [0.196 * SH, 0.22 * SH],
          ],
          32,
          18,
          0,
          0.006 * SH,
        ),
        clayMat,
      )
      hearthBase.position.set(0, 0, stZ)
      hearthBase.castShadow = true
      const fireboxGlow = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.085 * SH, 12, 8)),
        ),
        hearthGlowMat,
      )
      fireboxGlow.scale.set(1.1, 0.65, 0.7)
      fireboxGlow.position.set(0, 0.085 * SH, stZ - 0.17 * SH)

      // Smooth 32-seg copper mash cauldron + barrel-staved `chõ gỗ` wooden steamer + straw collar
      const cauldron = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.148 * SH, -0.062 * SH],
            [0.175 * SH, 0],
            [0.192 * SH, 0.062 * SH],
          ],
          32,
          16,
          0.006 * SH,
          0.006 * SH,
        ),
        copperMat,
      )
      cauldron.position.set(0, 0.275 * SH, stZ)
      const choGo = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.17 * SH, -0.126 * SH],
            [0.166 * SH, 0],
            [0.156 * SH, 0.126 * SH],
          ],
          32,
          18,
          0.006 * SH,
          0.006 * SH,
        ),
        warmTimberMat,
      )
      choGo.position.set(0, 0.465 * SH, stZ)
      choGo.castShadow = true
      const strawSeal = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.172 * SH, 0.022 * SH, 8, 18)),
        ),
        makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.strawOchre, 0.88),
      )
      strawSeal.rotation.x = Math.PI * 0.5
      strawSeal.position.set(0, 0.34 * SH, stZ)
      const topPan = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.145 * SH, -0.03 * SH],
            [0.162 * SH, 0],
            [0.176 * SH, 0.03 * SH],
          ],
          32,
          14,
          0.005 * SH,
          0.005 * SH,
        ),
        copperMat,
      )
      topPan.position.set(0, 0.615 * SH, stZ)
      workstationGroup.add(hearthBase, fireboxGlow, cauldron, choGo, strawSeal, topPan)

      // Angled bamboo condenser pipe (`ống dẫn rượu`) + glazed `chum sành` jar + distillate drop
      const pipeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.14 * SH, 0.48 * SH, stZ),
        new THREE.Vector3(0.24 * SH, 0.36 * SH, stZ - 0.02 * SH),
        new THREE.Vector3(0.28 * SH, 0.25 * SH, stZ - 0.04 * SH),
      ])
      const condenserPipe = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(
            new THREE.TubeGeometry(pipeCurve, 12, 0.014 * SH, 8, false),
          ),
        ),
        bambooCulmMat,
      )
      const chumJar = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.068 * SH, 0.006 * SH],
            [0.098 * SH, 0.11 * SH],
            [0.062 * SH, 0.206 * SH],
            [0.072 * SH, 0.23 * SH],
          ],
          30,
          22,
          0.006 * SH,
          0.003 * SH,
        ),
        jarGlazeMat,
      )
      chumJar.position.set(0.285 * SH, 0, stZ - 0.04 * SH)
      chumJar.castShadow = true

      const dropMesh = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.009 * SH, 8, 6)),
        ),
        makeStudioGouacheMat(tracker, '#f5edd4', 0.76),
      )
      dropMesh.position.set(0.285 * SH, 0.24 * SH, stZ - 0.04 * SH)
      refs.condenserDropMesh = dropMesh

      // Bamboo tray of round white `bánh men lá` forest-yeast cakes
      const yeastTray = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.125 * SH, 0.115 * SH, 0.018 * SH, 30),
        bambooWovenMat,
      )
      yeastTray.position.set(-0.26 * SH, 0.01, stZ - 0.08 * SH)
      workstationGroup.add(condenserPipe, chumJar, dropMesh, yeastTray)

      const yeastMat = makeStudioGouacheMat(tracker, '#f2ecde', 0.86)
      const yeastCakeGeo = createSoftGouachePuffGeo(tracker, 0.026 * SH, 1.1, 0.58, 1.1)
      for (let yk = 0; yk < 5; yk++) {
        const ang = (yk / 5) * TWO_PI
        const r = yk === 0 ? 0 : 0.056 * SH
        const cake = new THREE.Mesh(yeastCakeGeo, yeastMat)
        cake.position.set(
          -0.26 * SH + Math.cos(ang) * r,
          0.028 * SH,
          stZ - 0.08 * SH + Math.sin(ang) * r,
        )
        workstationGroup.add(cake)
      }

      for (let sw = 0; sw < 3; sw++) {
        const wisp = new THREE.Mesh(
          createSoftGouachePuffGeo(tracker, 0.036 * SH, 1.1, 0.9, 1.1),
          steamGouacheMat,
        )
        wisp.position.set(0, (0.66 + sw * 0.11) * SH, stZ)
        workstationGroup.add(wisp)
        refs.stillSteamWisps.push(wisp)
      }
    }
  }

  // --------------------------------------------------------------------------
  // 4. `dao_ritual_drummer`: Bell Streamer + Vibrating Crimson Ceremonial Drum on Stand
  // --------------------------------------------------------------------------
  else if (role === 'dao_ritual_drummer') {
    const bellObj = rig.propPivotL.getObjectByName('prop_daoBronzeBell')
    if (bellObj) {
      const streamerPivot = new THREE.Group()
      streamerPivot.name = 'artisan_bellSilkStreamerPivot'
      streamerPivot.position.set(0, 0.048 * H, 0)
      const ribbon = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.018 * H, -0.067 * H],
            [0.012 * H, -0.008 * H],
            [0.002 * H, 0.067 * H],
          ],
          22,
          14,
          0.003 * H,
          0.002 * H,
        ),
        crimsonSilkMat,
      )
      ribbon.position.set(0.012 * H, -0.068 * H, -0.012 * H)
      streamerPivot.add(ribbon)
      bellObj.add(streamerPivot)
      refs.bellStreamerPivot = streamerPivot

      for (let i = 0; i < bellObj.children.length; i++) {
        const ch = bellObj.children[i]
        if (ch instanceof THREE.Mesh && ch.position.y < -0.09 * H) {
          refs.bellClapperMesh = ch
          break
        }
      }
    }

    // Carved beveled wooden `ấn tín Thầy Tào` sacred ritual seal at waist
    const sealGroup = new THREE.Group()
    sealGroup.name = 'artisan_thayTaoSacredSeal'
    sealGroup.position.set(-rig.halfTorsoW * 0.94, 0.015 * H, 0.04 * H)
    const sealBlock = new THREE.Mesh(
      createRoundedCraftTimberGeo(tracker, 0.042 * H, 0.048 * H, 0.042 * H, 0.28, 0.28),
      makeStudioGouacheMat(tracker, '#cfa349', 0.8),
    )
    const sealTassel = new THREE.Mesh(
      createSmoothWorkstationLatheGeo(
        tracker,
        [
          [0.014 * H, -0.032 * H],
          [0.009 * H, 0],
          [0.002 * H, 0.032 * H],
        ],
        20,
        12,
        0.002 * H,
        0.002 * H,
      ),
      crimsonSilkMat,
    )
    sealTassel.position.y = -0.052 * H
    sealGroup.add(sealBlock, sealTassel)
    rig.lumbarGroup.add(sealGroup)

    if (workstationGroup) {
      const drumX = 0.09 * SH
      const drumY = 0.48 * SH
      const drumZ = 0.39 * SH

      // Crossed mortised chamfered ironwood timber stand planted flush on `y = 0.000m`
      const legLen = drumY / Math.cos(0.34)
      const standLegGeo = createRoundedCraftTimberGeo(
        tracker,
        0.028 * SH,
        legLen,
        0.032 * SH,
        0.34,
        0.32,
      )
      for (const sx of [-0.145, 0.145]) {
        for (const tilt of [-0.34, 0.34]) {
          const standLeg = new THREE.Mesh(standLegGeo, darkIronwoodMat)
          standLeg.position.set(drumX + sx * SH, drumY * 0.5, drumZ)
          standLeg.rotation.x = tilt
          standLeg.castShadow = true
          workstationGroup.add(standLeg)
        }
      }
      const crossTie = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.016 * SH, 0.016 * SH, 0.34 * SH, 24),
        warmTimberMat,
      )
      crossTie.rotation.z = Math.PI * 0.5
      crossTie.position.set(drumX, drumY * 0.52, drumZ)
      workstationGroup.add(crossTie)

      // Smooth 32-seg C2 ceremonial barrel drum (`trống lễ Dao`)
      const drumHolder = new THREE.Group()
      drumHolder.name = 'daoCeremonialBarrelDrum'
      drumHolder.position.set(drumX, drumY, drumZ)
      drumHolder.rotation.x = -0.52
      workstationGroup.add(drumHolder)

      const barrelShell = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.135 * SH, -0.145 * SH],
            [0.165 * SH, -0.068 * SH],
            [0.173 * SH, 0],
            [0.165 * SH, 0.068 * SH],
            [0.135 * SH, 0.145 * SH],
          ],
          32,
          24,
        ),
        makeStudioGouacheMat(tracker, '#a82824', 0.8, { side: THREE.DoubleSide }),
      )
      barrelShell.castShadow = true
      drumHolder.add(barrelShell)

      for (const ry of [-0.135, 0, 0.135]) {
        const r = ry === 0 ? 0.174 * SH : 0.138 * SH
        const goldBand = new THREE.Mesh(
          trackStudioGeo(
            tracker,
            computeSeamlessSmoothNormals(new THREE.TorusGeometry(r, 0.007 * SH, 7, 16)),
          ),
          brassMat,
        )
        goldBand.rotation.x = Math.PI * 0.5
        goldBand.position.y = ry * SH
        drumHolder.add(goldBand)
      }

      const hideMat = makeStudioGouacheMat(tracker, '#efe3c6', 0.82)
      const bottomHead = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.134 * SH, 0.134 * SH, 0.008 * SH, 32),
        hideMat,
      )
      bottomHead.position.y = -0.146 * SH
      drumHolder.add(bottomHead)

      // Articulated striking drumhead (`drumheadPivot`) with painted crimson sun-star emblem
      const drumheadPivot = new THREE.Group()
      drumheadPivot.name = 'daoVibratingDrumheadPivot'
      drumheadPivot.position.y = 0.146 * SH
      const topHead = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.134 * SH, 0.134 * SH, 0.01 * SH, 32),
        hideMat,
      )
      const sunEmblem = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.RingGeometry(0.028 * SH, 0.068 * SH, 32)),
        crimsonSilkMat,
      )
      sunEmblem.rotation.x = -Math.PI * 0.5
      sunEmblem.position.y = 0.006 * SH
      drumheadPivot.add(topHead, sunEmblem)
      drumHolder.add(drumheadPivot)
      refs.drumheadPivot = drumheadPivot
    }
  }

  // --------------------------------------------------------------------------
  // 5. `shan_tea_roaster`: Airborne Tossed Emerald/Silver Tea Leaves + Wok Roasting Hearth
  // --------------------------------------------------------------------------
  else if (role === 'shan_tea_roaster') {
    const emeraldLeafMat = makeStudioGouacheMat(tracker, '#588242', 0.84)
    const silverBudMat = makeStudioGouacheMat(tracker, '#e5edd5', 0.79)

    // Pre-allocated airborne tossed tea-leaf puffs & warm steam wisps right in front of hands
    const handFxGroup = new THREE.Group()
    handFxGroup.name = 'artisan_teaTossAndSteamGroup'
    handFxGroup.position.set(0, 0.56 * SH, 0.34 * SH)
    rig.root.add(handFxGroup)

    const tossedLeafGeo = createSoftGouachePuffGeo(tracker, 0.015 * SH, 1.35, 0.55, 0.9)
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(
        tossedLeafGeo,
        i % 2 === 0 ? silverBudMat : emeraldLeafMat,
      )
      handFxGroup.add(leaf)
      refs.tossedTeaLeaves.push(leaf)
    }
    const handWispGeo = createSoftGouachePuffGeo(tracker, 0.032 * SH, 1.05, 0.88, 1.05)
    for (let w = 0; w < 3; w++) {
      const wisp = new THREE.Mesh(handWispGeo, steamGouacheMat)
      handFxGroup.add(wisp)
      refs.handSteamWisps.push(wisp)
    }

    if (workstationGroup) {
      const wokZ = 0.38 * SH
      const brickMat = makeStudioGouacheMat(tracker, '#964e3a', 0.9)
      const castIronWokMat = makeStudioGouacheMat(tracker, '#32363d', 0.78, { metalness: 0.07 })
      const hearthEmberMat = makeStudioGouacheMat(tracker, '#ea5c1a', 0.8, {
        emissive: '#ff7824',
        emissiveIntensity: 0.84,
        nocturnal: true,
      })

      // Smooth 32-seg C2 clay/brick tea-roasting hearth (`lò gạch sao chè`)
      const stoveBody = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.252 * SH, 0.0],
            [0.238 * SH, 0.16 * SH],
            [0.224 * SH, 0.315 * SH],
            [0.214 * SH, 0.33 * SH],
          ],
          32,
          18,
          0,
          0.008 * SH,
        ),
        brickMat,
      )
      stoveBody.position.set(0, 0, wokZ)
      stoveBody.castShadow = true
      const emberCore = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.092 * SH, 12, 8)),
        ),
        hearthEmberMat,
      )
      emberCore.scale.set(1.15, 0.65, 0.75)
      emberCore.position.set(0, 0.095 * SH, wokZ - 0.18 * SH)
      workstationGroup.add(stoveBody, emberCore)

      // Silky 36-radial x 24-axial parabolic cast-iron roasting wok (`chảo gang sao chè`)
      const wokHolder = new THREE.Group()
      wokHolder.name = 'shanTeaCastIronWok'
      wokHolder.position.set(0, 0.35 * SH, wokZ)
      wokHolder.rotation.x = -0.26
      workstationGroup.add(wokHolder)

      const wokBowl = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.068 * SH, -0.071 * SH],
            [0.145 * SH, -0.048 * SH],
            [0.206 * SH, -0.008 * SH],
            [0.245 * SH, 0.048 * SH],
          ],
          36,
          24,
          0.005 * SH,
          0,
        ),
        castIronWokMat,
      )
      wokBowl.material.side = THREE.DoubleSide
      wokBowl.castShadow = true
      const wokRim = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.245 * SH, 0.01 * SH, 7, 18)),
        ),
        castIronWokMat,
      )
      wokRim.rotation.x = Math.PI * 0.5
      wokRim.position.y = 0.048 * SH
      wokHolder.add(wokBowl, wokRim)

      const teaMoundGroup = new THREE.Group()
      teaMoundGroup.name = 'wokTeaLeavesMound'
      teaMoundGroup.position.y = -0.025 * SH
      for (let m = 0; m < 7; m++) {
        const ang = m === 0 ? 0 : ((m - 1) / 6) * TWO_PI
        const rad = m === 0 ? 0 : 0.095 * SH
        const puff = new THREE.Mesh(
          createSoftGouachePuffGeo(tracker, (m === 0 ? 0.075 : 0.052) * SH, 1.15, 0.52, 1.15),
          m % 2 === 0 ? emeraldLeafMat : silverBudMat,
        )
        puff.position.set(Math.cos(ang) * rad, m === 0 ? 0.018 * SH : 0, Math.sin(ang) * rad)
        teaMoundGroup.add(puff)
      }
      wokHolder.add(teaMoundGroup)
      refs.wokTeaMoundGroup = teaMoundGroup

      // Bamboo withering/cooling sieve (`nia tre`) beside the stove
      const sieve = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.145 * SH, 0.135 * SH, 0.018 * SH, 30),
        bambooWovenMat,
      )
      sieve.position.set(-0.29 * SH, 0.012, wokZ - 0.1 * SH)
      workstationGroup.add(sieve)
    }
  }

  // --------------------------------------------------------------------------
  // 6. `buffalo_flute_child`: Articulated Flute Tassel + Shepherd Back-Hat + Meadow Stone
  // --------------------------------------------------------------------------
  else if (role === 'buffalo_flute_child') {
    const fluteObj = rig.propPivotR.getObjectByName('prop_bambooFluteSao')
    if (fluteObj) {
      // Replace static end-cone with spring-articulated `fluteTasselPivot`
      const tasselPivot = new THREE.Group()
      tasselPivot.name = 'artisan_fluteSilkTasselPivot'
      tasselPivot.position.set(-0.268 * H, -0.014 * H, 0)
      for (let i = fluteObj.children.length - 1; i >= 0; i--) {
        const ch = fluteObj.children[i]
        if (ch.position.x < -0.266 * H && ch.position.y < -0.012 * H) {
          ch.position.x = 0
          ch.position.y += 0.014 * H
          tasselPivot.add(ch)
        }
      }
      fluteObj.add(tasselPivot)
      refs.fluteTasselPivot = tasselPivot
    }

    // Charming slung shepherd woven `Nón lá` palm hat on child's back (`backBasketPivot`)
    const slungHat = new THREE.Group()
    slungHat.name = 'artisan_slungShepherdNonLa'
    slungHat.position.set(0, 0.02 * H, -0.045 * H)
    slungHat.rotation.x = -Math.PI * 0.44
    const hatCone = new THREE.Mesh(
      createSmoothWorkstationLatheGeo(
        tracker,
        [
          [0.155 * H, -0.0475 * H],
          [0.08 * H, 0.002 * H],
          [0.004 * H, 0.0475 * H],
        ],
        32,
        16,
        0,
        0.002 * H,
      ),
      bambooWovenMat,
    )
    const hatRim = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.155 * H, 0.005 * H, 7, 16)),
      ),
      bambooCulmMat,
    )
    hatRim.rotation.x = Math.PI * 0.5
    hatRim.position.y = -0.047 * H
    slungHat.add(hatCone, hatRim)
    rig.backBasketPivot.add(slungHat)

    if (workstationGroup) {
      const rockMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.buffLimestone, 0.89)
      const mossMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.richMoss, 0.88)
      const blossomMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.hoaBanBlush, 0.82)

      // Smooth water-worn river limestone boulder (30x22 segs — zero faceted polyhedron edges!)
      const boulder = new THREE.Mesh(
        createSmoothKarstBoulderGeo(tracker, 0.14 * SH),
        rockMat,
      )
      boulder.scale.set(1.25, 0.68, 0.95)
      boulder.position.set(-0.22 * SH, 0.065 * SH, 0.14 * SH)
      boulder.castShadow = true
      const mossCap = new THREE.Mesh(
        createSoftGouachePuffGeo(tracker, 0.1 * SH, 1.2, 0.4, 0.9),
        mossMat,
      )
      mossCap.position.set(-0.22 * SH, 0.125 * SH, 0.14 * SH)

      const reedBasket = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.068 * SH, -0.037 * SH],
            [0.078 * SH, 0],
            [0.085 * SH, 0.037 * SH],
          ],
          28,
          14,
          0.003 * SH,
          0.002 * SH,
        ),
        bambooWovenMat,
      )
      reedBasket.position.set(0.21 * SH, 0.038 * SH, 0.16 * SH)
      const bloomGeo = createSoftGouachePuffGeo(tracker, 0.024 * SH, 1.1, 0.7, 1.1)
      for (let fl = 0; fl < 4; fl++) {
        const ang = (fl / 4) * TWO_PI
        const bloom = new THREE.Mesh(
          bloomGeo,
          fl % 2 === 0 ? blossomMat : brassMat,
        )
        bloom.position.set(
          0.21 * SH + Math.cos(ang) * 0.036 * SH,
          0.082 * SH,
          0.16 * SH + Math.sin(ang) * 0.036 * SH,
        )
        workstationGroup.add(bloom)
      }
      workstationGroup.add(boulder, mossCap, reedBasket)
    }
  }

  // --------------------------------------------------------------------------
  // 7. `tay_dao_blacksmith`: Leather Forge Bracers & Rivets + Anvil & Quench Workstation
  // --------------------------------------------------------------------------
  else if (role === 'tay_dao_blacksmith') {
    const leatherMat = makeStudioGouacheMat(tracker, '#4a2e1b', 0.85)
    // Contoured leather wrist bracers (`băng cổ tay da thợ rèn`) protecting bare forearms
    const bracerGeo = createSmoothWorkstationLatheGeo(
      tracker,
      [
        [0.0255 * H, -0.034 * H],
        [0.0275 * H, 0],
        [0.029 * H, 0.034 * H],
      ],
      26,
      14,
      0.002 * H,
      0.002 * H,
    )
    for (const elbowGrp of [rig.elbowL, rig.elbowR]) {
      const bracer = new THREE.Mesh(bracerGeo, leatherMat)
      bracer.position.set(0, -rig.forearmLen * 0.74, 0)
      elbowGrp.add(bracer)
    }

    // Forged brass bib rivets & waist tool loop on leather smithy apron
    const rivetGeo = trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.0065 * H, 8, 6)),
    )
    for (const sx of [-0.055, 0.055]) {
      const rivet = new THREE.Mesh(rivetGeo, brassMat)
      rivet.position.set(sx * H, rig.thoracicLen * 0.58, rig.halfTorsoW * 0.79)
      rig.thoracicGroup.add(rivet)
    }
    const toolLoop = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.024 * H, 0.0045 * H, 6, 12)),
      ),
      forgedIronMat,
    )
    toolLoop.rotation.y = Math.PI * 0.5
    toolLoop.position.set(rig.halfTorsoW * 0.92, 0.02 * H, 0)
    rig.lumbarGroup.add(toolLoop)

    // Extract glowing billet materials inside `prop_forgingTongsAndBillet` for live thermal coupling
    const tongsObj = rig.propPivotL.getObjectByName('prop_forgingTongsAndBillet')
    if (tongsObj) {
      const billetMats: THREE.MeshStandardMaterial[] = []
      tongsObj.traverse((ch) => {
        if (
          ch instanceof THREE.Mesh &&
          ch.material instanceof THREE.MeshStandardMaterial &&
          ch.material.emissiveIntensity > 0.2
        ) {
          billetMats.push(ch.material)
        }
      })
      if (billetMats.length >= 1) refs.heldBilletOuterMat = billetMats[0]
      if (billetMats.length >= 2) refs.heldBilletCoreMat = billetMats[1]
    }

    if (workstationGroup) {
      const anvX = 0.02 * SH
      const anvZ = 0.37 * SH
      // Smooth 32-seg iron-hooped ironwood stump + chamfered horned forged-iron anvil (`đe sắt`)
      const stump = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.146 * SH, -0.118 * SH],
            [0.134 * SH, 0],
            [0.125 * SH, 0.118 * SH],
          ],
          32,
          16,
          0.004 * SH,
          0.004 * SH,
        ),
        darkIronwoodMat,
      )
      stump.position.set(anvX, 0.12 * SH, anvZ)
      stump.castShadow = true
      const stumpBand = new THREE.Mesh(
        createSmoothRodGeo(tracker, 0.133 * SH, 0.133 * SH, 0.022 * SH, 32),
        forgedIronMat,
      )
      stumpBand.position.set(anvX, 0.2 * SH, anvZ)

      const anvilBase = new THREE.Mesh(
        createRoundedCraftTimberGeo(tracker, 0.19 * SH, 0.045 * SH, 0.12 * SH, 0.24, 0.3),
        forgedIronMat,
      )
      anvilBase.position.set(anvX, 0.262 * SH, anvZ)
      const anvilWaist = new THREE.Mesh(
        createRoundedCraftTimberGeo(tracker, 0.135 * SH, 0.055 * SH, 0.088 * SH, 0.28, 0.3),
        forgedIronMat,
      )
      anvilWaist.position.set(anvX, 0.31 * SH, anvZ)
      const anvilFace = new THREE.Mesh(
        createRoundedCraftTimberGeo(tracker, 0.215 * SH, 0.042 * SH, 0.1 * SH, 0.2, 0.28),
        forgedIronMat,
      )
      anvilFace.position.set(anvX + 0.015 * SH, 0.358 * SH, anvZ)
      anvilFace.castShadow = true
      const anvilHorn = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.04 * SH, -0.062 * SH],
            [0.024 * SH, 0],
            [0.005 * SH, 0.062 * SH],
          ],
          28,
          16,
          0.004 * SH,
          0.004 * SH,
        ),
        forgedIronMat,
      )
      anvilHorn.rotation.z = Math.PI * 0.5
      anvilHorn.position.set(anvX - 0.15 * SH, 0.358 * SH, anvZ)
      workstationGroup.add(stump, stumpBand, anvilBase, anvilWaist, anvilFace, anvilHorn)

      const wsBilletMat = makeStudioGouacheMat(tracker, '#eb651c', 0.78, {
        emissive: '#ff7d24',
        emissiveIntensity: 0.78,
        nocturnal: true,
      })
      const wsBillet = new THREE.Mesh(
        createRoundedCraftTimberGeo(tracker, 0.12 * SH, 0.018 * SH, 0.036 * SH, 0.26, 0.3),
        wsBilletMat,
      )
      wsBillet.position.set(anvX, 0.388 * SH, anvZ)
      workstationGroup.add(wsBillet)
      refs.workstationBilletMesh = wsBillet
      refs.workstationBilletMat = wsBilletMat

      // 8 pre-allocated smooth teardrop gouache streak sparks around anvil face
      const sparkMat = makeStudioGouacheMat(tracker, '#ffd872', 0.76, {
        emissive: '#ff9628',
        emissiveIntensity: 0.92,
        nocturnal: true,
      })
      const sparkGeo = trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.008 * SH, 14, 10)),
      )
      sparkGeo.scale(0.8, 3.0, 0.8)
      computeSeamlessSmoothNormals(sparkGeo)
      for (let sp = 0; sp < FORGE_WORKSTATION_SPARKS; sp++) {
        const spark = new THREE.Mesh(sparkGeo, sparkMat)
        spark.visible = false
        workstationGroup.add(spark)
        refs.workstationSparks.push(spark)
      }

      // Smooth 32-seg barrel-staved wooden water quench barrel (`thùng tôi thép`)
      const qx = 0.27 * SH
      const qz = 0.28 * SH
      const barrel = new THREE.Mesh(
        createSmoothWorkstationLatheGeo(
          tracker,
          [
            [0.098 * SH, -0.122 * SH],
            [0.112 * SH, 0],
            [0.115 * SH, 0.122 * SH],
          ],
          32,
          18,
          0.004 * SH,
          0.004 * SH,
        ),
        warmTimberMat,
      )
      barrel.position.set(qx, 0.125 * SH, qz)
      barrel.castShadow = true
      const qWater = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.CircleGeometry(0.104 * SH, 32)),
        makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.waterShallowJade, 0.76),
      )
      qWater.rotation.x = -Math.PI * 0.5
      qWater.position.set(qx, 0.252 * SH, qz)
      workstationGroup.add(barrel, qWater)
    }
  }

  enforceStudioCharacterGouache(rig.root, tracker.sharedUniforms)
  return { refs, workstationGroup }
}

// ============================================================================
// 4. Master Cultural Craft Artisan Builder (`createNaHangCraftArtisanGroup`)
// ============================================================================

export function createNaHangCraftArtisanGroup(
  options: NaHangCraftArtisanOptions,
): NaHangCraftArtisanResult {
  const seed = options.seed ?? 41
  const dioramaScale = options.dioramaScale ?? DEFAULT_GHIBLI_DIORAMA_SCALE
  const role = options.role
  const activityPose = getCraftArtisanActivityPose(role)
  const spec = getCraftArtisanStudioSpec(role, seed)
  const isSeatedRole = role === 'tay_hat_then_singer' || role === 'tay_brocade_weaver'

  const rig = assembleCharacterInStudio(spec, {
    id: role,
    seed,
    dioramaScale,
    seatedPose: isSeatedRole,
    wearSilverEarrings: isSeatedRole,
    sharedUniforms: options.sharedUniforms,
    activityPose,
  })

  const extraTracker = createStudioTracker(options.sharedUniforms)
  const { refs, workstationGroup } = attachRoleMicroRigAndWorkstation(
    role,
    rig,
    extraTracker,
    Boolean(options.includeWorkstation),
  )

  // Upgrade Craft Artisan to full 65-joint AAA Cast GLB with live `Work_Craft` animation!
  const isJsdom =
    typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
  let artisanVrmAdapter: VrmCharacterAdapter | null = null
  if (!isJsdom) {
    const castUrl = resolveAaaCastGlbUrlForSpec(spec, role, role, GHIBLI_KIT_BASE_URL)
    artisanVrmAdapter = createVrmCharacterAdapter({
      spec,
      existingProceduralRig: rig,
      buildOptions: {
        id: role,
        seed,
        dioramaScale,
        sharedUniforms: options.sharedUniforms,
      },
      assetUrl: castUrl,
      expression: spec.face.expression,
      materialOptions: {
        sharedUniforms: options.sharedUniforms,
        enableOutlines: false,
      },
      seatedPosture: isSeatedRole ? 'chair' : 'none',
    })
    if (isSeatedRole) {
      // Seat AAA artisan hips cleanly on top of bench with knees & shins clearing the front edge
      artisanVrmAdapter.root.position.set(0, -0.26 * dioramaScale, 0.1 * dioramaScale)
    }
    rig.root.add(artisanVrmAdapter.root)
  }

  const combinedNocturnals =
    extraTracker.nocturnalMaterials.length > 0
      ? [...rig.nocturnalMaterials, ...extraTracker.nocturnalMaterials]
      : rig.nocturnalMaterials

  const H = rig.heightM
  const S = rig.dioramaScale
  const SH = H * S

  // Pre-allocated zero-GC motion parameter block & 2nd-order secondary spring scalars
  const motionParams: StudioMotionParams = {
    stridePhaseRad: 0,
    gaitBlend: 0,
    elapsedSec: 0,
    dt: 0.016,
    gust: 0.22,
    activityPose,
    activityPhase: 0,
    talkIntensity: role === 'tay_hat_then_singer' ? 0.88 : 0,
    footGroundOffsetYL: 0,
    footGroundOffsetYR: 0,
  }

  let auxSpringAPos = 0
  let auxSpringAVel = 0
  let auxSpringBPos = 0
  let auxSpringBVel = 0
  let impactShockDamp = 0
  let drumVibAmp = 0
  let prevDrumBeatSign = -1

  const update = (rawDt: number, elapsed: number): void => {
    const dt = clamp(rawDt, 0, 0.1)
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

    // Pre-solve per-role activityPhase & grounded foot-tap targets BEFORE biomechanical solver
    let actPhase = elapsed * 2.2 + seed * 0.61
    let footOffL = 0
    let footOffR = 0
    let activeForgeSync: Readonly<TayForgeArtisanSyncState> | undefined = options.forgeSync
    if (!activeForgeSync && role === 'tay_dao_blacksmith' && rig.root.parent) {
      activeForgeSync = rig.root.parent.userData?.tayForgeLiveSync as
        | Readonly<TayForgeArtisanSyncState>
        | undefined
    }

    if (role === 'buffalo_flute_child') {
      // Joyful pastoral right-foot rhythm tap (`>= 0m`, keeping planted left sole at `y = 0.000m`)
      const tapPulse = Math.max(0, Math.sin(elapsed * 3.4 + seed * 0.5))
      footOffR = tapPulse * tapPulse * 0.016 * H
    } else if (role === 'dao_ritual_drummer') {
      // Grounded ceremonial `Lễ Cấp Sắc` alternating step-pulse (`>= 0m` on stepping foot)
      const stepWave = Math.sin((elapsed * 2.2 + seed * 0.61) * 1.05)
      footOffL = Math.max(0, stepWave) * 0.015 * H
      footOffR = Math.max(0, -stepWave) * 0.015 * H
    } else if (role === 'tay_dao_blacksmith' && activeForgeSync) {
      // Phase-lock blacksmith forging cycle to `TayWatermillAndForge`'s 4-wiper cam drum!
      if (activeForgeSync.wheelOmegaRadS > 0.04) {
        const sectorSpan = TWO_PI / CAM_WIPER_SECTORS
        const sectorU =
          (((Math.abs(activeForgeSync.camShaftAngleRad) % sectorSpan) + sectorSpan) % sectorSpan) /
          sectorSpan
        // Map cam-wiper lift `[0.00..0.44]` onto `MotionEngine`'s `forging_iron` strike/turn window
        // so the smith strikes & turns the billet while the giant helve hammer is lifted clear,
        // and poises hammer safely upward `(u ~ 0.48)` while the trip-hammer drops!
        let forgeCycleU: number
        if (sectorU <= 0.44) {
          const w = sectorU / 0.44
          // 0..0.38 -> billet turn (`0.78..1.00`), 0.38..1.00 -> rapid planishing strike (`0.42..0.78`)
          forgeCycleU = w < 0.38 ? 0.78 + (w / 0.38) * 0.22 : 0.42 + ((w - 0.38) / 0.62) * 0.36
        } else {
          const dropW = (sectorU - 0.44) / 0.56
          forgeCycleU = 0.18 + dropW * 0.24
        }
        actPhase = forgeCycleU * TWO_PI
      } else {
        // Sluice closed & millwheel coasted to rest: calm solo billet inspection & gentle taps
        actPhase = (elapsed * 0.85 + seed * 0.31) % TWO_PI
      }
    } else if (role === 'tay_dao_blacksmith') {
      actPhase = (elapsed * 1.12 * TWO_PI + seed * 0.43) % TWO_PI
    }

    motionParams.elapsedSec = elapsed
    motionParams.dt = dt
    motionParams.gust = gust
    motionParams.activityPhase = actPhase
    motionParams.footGroundOffsetYL = footOffL
    motionParams.footGroundOffsetYR = footOffR
    motionParams.gazeYawRad = Math.sin(elapsed * 0.65 + seed) * 0.14
    motionParams.gazePitchRad = 0.08 + Math.cos(elapsed * 0.8 + seed) * 0.04

    // Drive AAA skinned artisan (`Work_Craft` + additive gaze/wind) when loaded, else procedural rig
    if (artisanVrmAdapter && artisanVrmAdapter.mode !== 'procedural_fallback') {
      rig.bodyGroup.visible = false
      artisanVrmAdapter.update(motionParams)
    } else {
      solveCharacterMotionZeroGC(rig, motionParams)
    }

    // ------------------------------------------------------------------------
    // Post-Solver Bespoke Two-Handed Instrument, Prop & Workstation Refinement
    // ------------------------------------------------------------------------
    if (role === 'tay_hat_then_singer') {
      const xocAngle = elapsed * TWO_PI * 2.1 + seed * 0.37
      const strumWave = Math.sin(xocAngle)
      const pluckSnap = Math.sin(xocAngle * 2.0 + 0.35)
      // 3-position melodic pentatonic `luyến láy` slide along angled ironwood neck (`neckTiltZ = 0.92`)
      const slideRaw = Math.sin(elapsed * 1.32 + seed * 0.51) + 0.35 * Math.sin(elapsed * 2.64)
      const fretSlide = clamp(slideRaw * 0.78, -1, 1)

      rig.shoulderL.rotation.set(
        -0.66 - fretSlide * 0.11,
        0.18 + fretSlide * 0.05,
        0.18 + fretSlide * 0.15,
      )
      rig.elbowL.rotation.x = -0.88 + fretSlide * 0.19
      rig.wristL.rotation.set(0.08, -0.14, -0.18 + Math.sin(xocAngle * 2.0) * 0.07)

      rig.shoulderR.rotation.set(-0.68 + strumWave * 0.07, -0.14, -0.2 + strumWave * 0.05)
      rig.elbowR.rotation.x = -0.92 + pluckSnap * 0.13
      rig.wristR.rotation.set(pluckSnap * 0.18, 0.1, strumWave * 0.24)

      if (refs.xocHandPivot) {
        stepSecondOrderSpringZeroGC(
          auxSpringAPos,
          auxSpringAVel,
          strumWave * 0.42 + gust * 0.18,
          16.5,
          0.34,
          dt,
          -0.75,
          0.75,
        )
        auxSpringAPos = _spOutPos
        auxSpringAVel = _spOutVel
        refs.xocHandPivot.rotation.z = auxSpringAPos
        refs.xocHandPivot.rotation.x = pluckSnap * 0.22
      }

      if (refs.danTinhTasselMount) {
        stepSecondOrderSpringZeroGC(
          auxSpringBPos,
          auxSpringBVel,
          gust * 0.25 + strumWave * 0.15,
          11.5,
          0.42,
          dt,
          -0.55,
          0.55,
        )
        auxSpringBPos = _spOutPos
        auxSpringBVel = _spOutVel
        refs.danTinhTasselMount.rotation.x = auxSpringBPos
        refs.danTinhTasselMount.rotation.z = -0.92 + Math.cos(xocAngle) * 0.1
      }

      const strVib = Math.abs(pluckSnap) * 0.0016 * H
      for (let i = 0; i < refs.danTinhStrings.length; i++) {
        refs.danTinhStrings[i].position.x = (i - 1) * 0.0065 * H + (i === 1 ? strVib : -strVib * 0.6)
      }

      if (refs.incenseWisp) {
        const u = (elapsed * 0.36 + 0.2) % 1
        refs.incenseWisp.position.y = (0.25 + u * 0.16) * SH
        refs.incenseWisp.position.x = (0.25 + Math.sin(elapsed * 2.2) * 0.018 + gust * u * 0.05) * SH
        refs.incenseWisp.scale.setScalar(0.65 + u * 0.6)
      }
    } else if (role === 'tay_brocade_weaver') {
      // 4-Beat Tày Loom Choreography:
      //  [0.00..0.28) Throw shuttle R -> L  | [0.28..0.50) Pull reed beater #1
      //  [0.50..0.78) Throw shuttle L -> R  | [0.78..1.00) Pull reed beater #2
      const cycleS = (((elapsed * 0.3 + seededUnit(seed, 5.7)) % 1) + 1) % 1
      let shuttleXNorm = 0 // +1 right selvedge, -1 left selvedge
      let battenPull01 = 0
      let shedSign = 1

      if (cycleS < 0.28) {
        const u = smoothstep(0.0, 0.28, cycleS)
        shuttleXNorm = 1.0 - 2.0 * u
        shedSign = 1
      } else if (cycleS < 0.5) {
        shuttleXNorm = -1.0
        battenPull01 = Math.sin(((cycleS - 0.28) / 0.22) * Math.PI)
        shedSign = 1 - smoothstep(0.38, 0.5, cycleS) * 2
      } else if (cycleS < 0.78) {
        const u = smoothstep(0.5, 0.78, cycleS)
        shuttleXNorm = -1.0 + 2.0 * u
        shedSign = -1
      } else {
        shuttleXNorm = 1.0
        battenPull01 = Math.sin(((cycleS - 0.78) / 0.22) * Math.PI)
        shedSign = -1 + smoothstep(0.88, 1.0, cycleS) * 2
      }

      // Torso leans forward into warp shed & pulls back firmly with reed beater bar
      rig.lumbarGroup.rotation.x = 0.06 + (1.0 - battenPull01) * 0.05 - battenPull01 * 0.03
      rig.thoracicGroup.rotation.x =
        rig.restThoracicKyphosisRad + 0.09 - battenPull01 * 0.06
      rig.thoracicGroup.rotation.y = -shuttleXNorm * 0.1 * (1.0 - battenPull01)
      rig.headPivot.rotation.y = shuttleXNorm * 0.14 * (1.0 - battenPull01 * 0.7)

      // Bilateral arm coordination: shuttle throw/catch vs two-handed reed beater pull
      if (battenPull01 > 0.08) {
        const bp = battenPull01
        rig.shoulderL.rotation.set(-0.86 + bp * 0.26, 0.06, 0.08)
        rig.elbowL.rotation.x = -0.68 - bp * 0.38
        rig.shoulderR.rotation.set(-0.86 + bp * 0.26, -0.06, -0.08)
        rig.elbowR.rotation.x = -0.68 - bp * 0.38
        applyHandGripPoseZeroGC(rig, 'cylindrical_grip', 'cylindrical_grip', 0.4 + bp * 0.4)
      } else {
        const reachL = clamp01(-shuttleXNorm * 0.5 + 0.5)
        const reachR = clamp01(shuttleXNorm * 0.5 + 0.5)
        rig.shoulderL.rotation.set(-0.72 - reachL * 0.1, 0.12 + (1 - reachL) * 0.16, 0.14 - reachL * 0.12)
        rig.elbowL.rotation.x = -0.86 + reachL * 0.16
        rig.shoulderR.rotation.set(-0.72 - reachR * 0.1, -0.12 - (1 - reachR) * 0.16, -0.14 + reachR * 0.12)
        rig.elbowR.rotation.x = -0.86 + reachR * 0.16
        applyHandGripPoseZeroGC(
          rig,
          shuttleXNorm < 0 ? 'pinch_delicate' : 'relaxed_open',
          shuttleXNorm >= 0 ? 'pinch_delicate' : 'relaxed_open',
          0.35,
        )
      }

      // Visual boat-shuttle hand-to-hand transfer across the warp shed
      if (refs.boatShuttleGroup && refs.auxShuttleCatchL) {
        const inLeftHand = shuttleXNorm < -0.05
        refs.boatShuttleGroup.visible = !inLeftHand
        refs.auxShuttleCatchL.visible = inLeftHand
      }

      // Alternating `ankleL` / `ankleR` treadle presses (lifted cleanly `>= 0m` above floor!)
      const pressL = Math.max(0, -shedSign)
      const pressR = Math.max(0, shedSign)
      rig.hipL.rotation.x = -Math.PI * 0.47 - (1.0 - pressL) * 0.035
      rig.kneeL.rotation.x = Math.PI * 0.47 + (1.0 - pressL) * 0.025
      rig.ankleL.rotation.x = -(1.0 - pressL) * 0.06
      rig.ballToePivotL.rotation.x = 0

      rig.hipR.rotation.x = -Math.PI * 0.47 - (1.0 - pressR) * 0.035
      rig.kneeR.rotation.x = Math.PI * 0.47 + (1.0 - pressR) * 0.025
      rig.ankleR.rotation.x = -(1.0 - pressR) * 0.06
      rig.ballToePivotR.rotation.x = 0

      // Synchronize workstation loom heddles, swinging reed beater & foot treadles!
      if (refs.heddleFrameA && refs.heddleFrameB) {
        const baseHeddleY = ((rig.shinLen + rig.ankleHeight * 0.64) * S + 0.18 * SH)
        refs.heddleFrameA.position.y = baseHeddleY + shedSign * 0.024 * SH
        refs.heddleFrameB.position.y = baseHeddleY - shedSign * 0.024 * SH
      }
      if (refs.reedBeaterPivot) {
        refs.reedBeaterPivot.rotation.x = 0.14 - battenPull01 * 0.36
      }
      if (refs.treadlePivotL && refs.treadlePivotR) {
        refs.treadlePivotL.rotation.x = 0.08 - pressL * 0.14
        refs.treadlePivotR.rotation.x = 0.08 - pressR * 0.14
      }
    } else if (role === 'tay_ruou_distiller') {
      // 8s Cycle: [0..0.64) Two-handed mash stirring & ladling | [0.64..0.86) Inspecting distillate | [0.86..1.0) Brow-wipe
      const u = (((elapsed * 0.125 + seededUnit(seed, 9.1)) % 1) + 1) % 1
      if (u < 0.64) {
        const stirAng = (u / 0.64) * TWO_PI * 2.0
        const stirSin = Math.sin(stirAng)
        const stirCos = Math.cos(stirAng)
        rig.lumbarGroup.rotation.x = 0.1 + stirCos * 0.035
        rig.thoracicGroup.rotation.y = stirSin * 0.11
        // Right hand drives upper bamboo ladle shaft; Left hand braces & steadies mash rim
        rig.shoulderR.rotation.set(-0.68 + stirCos * 0.2, -0.08 + stirSin * 0.1, 0.12)
        rig.elbowR.rotation.x = -0.78 + stirSin * 0.18
        rig.wristR.rotation.x = stirCos * 0.2
        rig.shoulderL.rotation.set(-0.56 + stirCos * 0.12, 0.18, -0.1)
        rig.elbowL.rotation.x = -0.82 + stirSin * 0.1
        applyHandGripPoseZeroGC(rig, 'tray_palm_up', 'cylindrical_grip', 0.45)
      } else if (u < 0.86) {
        // Inspect & inhale warm 20-herb `men lá` distillate in celadon tasting bowl
        const inspectEnv = Math.sin(((u - 0.64) / 0.22) * Math.PI)
        rig.lumbarGroup.rotation.x = 0.05 * (1.0 - inspectEnv)
        rig.thoracicGroup.rotation.x = rig.restThoracicKyphosisRad - 0.02 * inspectEnv
        rig.shoulderL.rotation.set(-0.48 - 0.56 * inspectEnv, 0.24 * inspectEnv, -0.08)
        rig.elbowL.rotation.x = -0.78 - 0.52 * inspectEnv
        rig.wristL.rotation.x = 0.18 * inspectEnv
        rig.headPivot.rotation.x = 0.14 - 0.06 * inspectEnv
        rig.headPivot.rotation.y = -0.16 * inspectEnv
        applyHandGripPoseZeroGC(rig, 'pinch_delicate', 'cylindrical_grip', 0.35)
      }

      for (let i = 0; i < refs.ladleSteamWisps.length; i++) {
        const lp = (elapsed * 0.75 + i * 0.5) % 1
        const wisp = refs.ladleSteamWisps[i]
        wisp.position.set(
          Math.sin(lp * 4.0 + i) * 0.018 * H,
          (-0.03 + lp * 0.12) * H,
          0.345 * H,
        )
        wisp.scale.setScalar(0.55 + Math.sin(lp * Math.PI) * 0.65)
      }

      for (let i = 0; i < refs.stillSteamWisps.length; i++) {
        const sp = (elapsed * 0.44 + i / 3) % 1
        const wisp = refs.stillSteamWisps[i]
        wisp.position.set(
          (Math.sin(sp * 3.6 + i) * 0.04 + gust * sp * 0.06) * SH,
          (0.64 + sp * 0.34) * SH,
          (0.42 + Math.cos(sp * 3.1 + i) * 0.03) * SH,
        )
        wisp.scale.setScalar(0.6 + Math.sin(sp * Math.PI) * 0.75)
      }

      if (refs.condenserDropMesh) {
        const dp = (elapsed * 1.35) % 1
        refs.condenserDropMesh.position.y = (0.25 - dp * dp * 0.09) * SH
        refs.condenserDropMesh.scale.setScalar(dp < 0.88 ? 0.75 + dp * 0.35 : 0.001)
      }
    } else if (role === 'dao_ritual_drummer') {
      // Polyrhythmic `Thầy Tào` Choreography: R-hand drum strike + rebound snap | L-hand off-beat bronze bell
      const beatAngle = actPhase * 2.1
      const rawBeat = Math.sin(beatAngle)
      const offBeat = Math.sin(beatAngle + Math.PI * 0.5)
      const bellFlutter = Math.sin(beatAngle * 2.0 + Math.PI * 0.5)

      // Detect peak strike zero-crossing (`cos < 0` around `sin ~ +1`) to trigger drumhead vibration & wrist snap
      const strikePeak = Math.max(0, rawBeat)
      const wristRebound = strikePeak > 0.82 ? -(strikePeak - 0.82) * 2.4 : strikePeak * 0.32
      rig.wristR.rotation.set(wristRebound, 0, 0)

      // Off-beat `chuông Dao` bronze bell ring in L hand
      const offGate = Math.max(0, offBeat)
      rig.shoulderL.rotation.x = -0.68 - offGate * 0.24
      rig.elbowL.rotation.x = -0.86 - offGate * 0.16 + bellFlutter * 0.12
      rig.wristL.rotation.set(0.1 * offGate, bellFlutter * 0.26, bellFlutter * 0.32 * (0.4 + 0.6 * offGate))

      if (refs.bellStreamerPivot) {
        stepSecondOrderSpringZeroGC(
          auxSpringAPos,
          auxSpringAVel,
          bellFlutter * 0.45 * (0.4 + offGate) + gust * 0.22,
          15.0,
          0.36,
          dt,
          -0.8,
          0.8,
        )
        auxSpringAPos = _spOutPos
        auxSpringAVel = _spOutVel
        refs.bellStreamerPivot.rotation.z = auxSpringAPos
      }
      if (refs.bellClapperMesh) {
        refs.bellClapperMesh.position.x = bellFlutter * 0.012 * H
      }

      const curSign = rawBeat >= 0.88 ? 1 : -1
      if (curSign > 0 && prevDrumBeatSign < 0) {
        drumVibAmp = 1.0
      }
      prevDrumBeatSign = curSign
      drumVibAmp = expDamp(drumVibAmp, 0, 12.0, dt)

      if (refs.drumheadPivot) {
        const buzz = Math.sin(elapsed * 58.0) * drumVibAmp
        refs.drumheadPivot.position.y = (0.146 - drumVibAmp * 0.008 + buzz * 0.004) * SH
        const radialScale = 1.0 + drumVibAmp * 0.018 - buzz * 0.01
        refs.drumheadPivot.scale.set(radialScale, 1.0, radialScale)
      }
    } else if (role === 'shan_tea_roaster') {
      // Rhythmic two-arm scooping & tossing of emerald/silver-tip Shan Tuyết tea leaves
      const roastAngle = actPhase * 1.4
      const scoop = Math.sin(roastAngle)
      const toss = Math.max(0, Math.cos(roastAngle))

      rig.wristL.rotation.set(-0.22 - toss * 0.28, 0.22, scoop * 0.18)
      rig.wristR.rotation.set(-0.18 - toss * 0.32, -0.18, -scoop * 0.2)

      for (let i = 0; i < refs.tossedTeaLeaves.length; i++) {
        const leaf = refs.tossedTeaLeaves[i]
        const u = (roastAngle / TWO_PI + i / refs.tossedTeaLeaves.length) % 1
        const posU = u < 0 ? u + 1 : u
        const arcY = Math.sin(posU * Math.PI) * (0.04 + 0.11 * toss)
        const spreadAng = i * 1.047 + roastAngle * 0.35
        leaf.position.set(
          Math.cos(spreadAng) * 0.085 * SH,
          (-0.08 + arcY) * SH,
          Math.sin(spreadAng) * 0.065 * SH,
        )
        leaf.rotation.set(posU * 4.2, spreadAng, toss * 0.6)
        leaf.scale.setScalar(0.75 + 0.45 * Math.sin(posU * Math.PI))
      }

      for (let w = 0; w < refs.handSteamWisps.length; w++) {
        const wisp = refs.handSteamWisps[w]
        const wp = (elapsed * 0.48 + w / 3) % 1
        wisp.position.set(
          (Math.sin(wp * 3.4 + w * 2.1) * 0.055 + gust * wp * 0.07) * SH,
          (-0.02 + wp * 0.38) * SH,
          Math.cos(wp * 2.8 + w) * 0.045 * SH,
        )
        wisp.scale.setScalar(0.55 + Math.sin(wp * Math.PI) * 0.8)
      }

      if (refs.wokTeaMoundGroup) {
        refs.wokTeaMoundGroup.rotation.y = scoop * 0.22
        refs.wokTeaMoundGroup.position.y = (-0.025 + toss * 0.012) * SH
      }
    } else if (role === 'buffalo_flute_child') {
      // Swaying crimson silk flute end-tassel driven by melody sway + valley wind gust
      if (refs.fluteTasselPivot) {
        const melodySway = Math.sin(actPhase * 0.76) * 0.22 + gust * 0.28
        stepSecondOrderSpringZeroGC(
          auxSpringAPos,
          auxSpringAVel,
          melodySway,
          12.5,
          0.38,
          dt,
          -0.75,
          0.75,
        )
        auxSpringAPos = _spOutPos
        auxSpringAVel = _spOutVel
        refs.fluteTasselPivot.rotation.z = auxSpringAPos
        refs.fluteTasselPivot.rotation.x = Math.cos(elapsed * 3.1 + seed) * 0.14 + gust * 0.12
      }
    } else if (role === 'tay_dao_blacksmith') {
      // Aim left-hand iron tongs & glowing billet directly onto the anvil face (~0.82m forward, ~0.70m..0.92m high)
      // while right-hand cross-peen hammer winds up & snaps down in crisp ballistic arcs!
      const cycleU = (((actPhase % TWO_PI) + TWO_PI) % TWO_PI) / TWO_PI
      const billetTurn = cycleU > 0.76 ? Math.sin(((cycleU - 0.76) / 0.24) * Math.PI) : 0
      const handStrikePulse =
        cycleU >= 0.72 && cycleU < 0.86 ? Math.sin(((cycleU - 0.72) / 0.14) * Math.PI) : 0

      if (activeForgeSync && activeForgeSync.anvilImpactVelocity > 0) {
        impactShockDamp = Math.min(1.0, activeForgeSync.anvilImpactVelocity * 0.35)
      } else {
        impactShockDamp = expDamp(impactShockDamp, 0, 14.0, dt)
      }

      rig.lumbarGroup.rotation.x += 0.06 + impactShockDamp * 0.03
      rig.thoracicGroup.rotation.x += 0.08 + impactShockDamp * 0.045
      rig.shoulderL.rotation.set(-0.34 + billetTurn * 0.04 + impactShockDamp * 0.05, 0.24, 0.12)
      rig.elbowL.rotation.set(-0.42 - impactShockDamp * 0.06, 0, 0)
      rig.wristL.rotation.set(-0.14, 0, billetTurn * 0.44)

      const liveBilletGlow = activeForgeSync
        ? clamp01(activeForgeSync.billetGlow01 + handStrikePulse * 0.12)
        : clamp01(0.72 + 0.18 * Math.sin(elapsed * 2.4) + handStrikePulse * 0.16)

      applyBlackbodyMatGlowZeroGC(
        refs.heldBilletOuterMat,
        refs.heldBilletCoreMat,
        liveBilletGlow,
      )

      if (refs.workstationBilletMesh && refs.workstationBilletMat) {
        applyBlackbodyMatGlowZeroGC(refs.workstationBilletMat, null, liveBilletGlow)
        const billetTurn = cycleU > 0.76 ? Math.sin(((cycleU - 0.76) / 0.24) * Math.PI) : 0
        refs.workstationBilletMesh.rotation.y = 0.18 + billetTurn * 0.38
      }

      if (refs.workstationSparks.length > 0) {
        const sparkWindow = cycleU >= 0.73 && cycleU < 0.95 ? (cycleU - 0.73) / 0.22 : -1
        for (let i = 0; i < refs.workstationSparks.length; i++) {
          const sp = refs.workstationSparks[i]
          if (sparkWindow < 0) {
            sp.visible = false
          } else {
            sp.visible = true
            const az = (i / refs.workstationSparks.length) * TWO_PI + 0.35
            const r = (0.03 + sparkWindow * (0.16 + (i % 3) * 0.04)) * SH
            const y = (0.39 + sparkWindow * 0.14 - sparkWindow * sparkWindow * 0.26) * SH
            sp.position.set(0.02 * SH + Math.cos(az) * r, Math.max(0.02, y), 0.37 * SH + Math.sin(az) * r)
            sp.rotation.set(sparkWindow * 3.0, az, 0.7)
            sp.scale.setScalar(Math.max(0.05, 1.0 - sparkWindow))
          }
        }
      }
    }
  }

  // Prime pose at build time so static renders show rich mid-craft posture immediately
  update(1 / 60, 0.85 + seededUnit(seed, 19.3) * 1.4)

  return {
    group: rig.root,
    rig,
    vrmAdapter: artisanVrmAdapter,
    workstationGroup,
    nocturnalMaterials: combinedNocturnals,
    update,
    dispose: () => {
      if (artisanVrmAdapter) {
        artisanVrmAdapter.root.removeFromParent()
        artisanVrmAdapter.dispose()
      }
      disposeStudioTracker(extraTracker)
      rig.dispose()
    },
  }
}

// ============================================================================
// 5. Studio-Routed Articulated Mountain Scooter Rider (`createArticulatedScooterRiderGroup`)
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

  const riderSpec: GhibliCharacterSpec = {
    stature: 'average',
    heightM: 1.64,
    bodyBuild: 'athletic',
    widthScale: 1.0,
    face: {
      skinTone: '#dfa982',
      irisColor: '#35241a',
      blushColor: '#df8c80',
      expression: 'warm_smile',
      eyeShape: 'round_warm',
      browArch: 'soft_arch',
      noseProfile: 'straight_bridge',
      ageCharacter: 'adult',
      glasses: options.headgear === 'evn_hard_hat' ? 'safety_clear' : 'none',
    },
    hairStyle:
      options.headgear === 'khan_cham_tay' || options.headgear === 'khan_do_dao_turban'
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
  }

  const rig = assembleCharacterInStudio(riderSpec, {
    id: `scooter_rider_${seed}`,
    seed,
    dioramaScale: 1.0,
    seatedPose: true,
    sharedUniforms: options.sharedUniforms,
    activityPose: 'riding_scooter',
  })

  // Upgrade scooter rider to AAA 65-joint Cast GLB with seated scooter posture!
  const isJsdomRider =
    typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
  let riderVrmAdapter: VrmCharacterAdapter | null = null
  if (!isJsdomRider) {
    const riderCastUrl = resolveAaaCastGlbUrlForSpec(
      riderSpec,
      `scooter_rider_${seed}`,
      options.headgear,
      GHIBLI_KIT_BASE_URL,
    )
    riderVrmAdapter = createVrmCharacterAdapter({
      spec: riderSpec,
      existingProceduralRig: rig,
      buildOptions: {
        id: `scooter_rider_${seed}`,
        seed,
        dioramaScale: 0.94,
        sharedUniforms: options.sharedUniforms,
      },
      assetUrl: riderCastUrl,
      expression: 'warm_smile',
      materialOptions: {
        sharedUniforms: options.sharedUniforms,
        enableOutlines: false,
      },
      seatedPosture: 'scooter',
      castShadow: false,
    })
    riderVrmAdapter.root.position.set(0, 0.24, -0.02)
    rig.root.add(riderVrmAdapter.root)
  }

  // Calibrate `bodyGroup` offset inside `rider.group` (`KineticCorridors` mounts `rider.group` at `(0, 0.12, -0.14)`):
  //  - Places pelvis cleanly on top of the `y = 0.83m` scooter saddle
  //  - Tucks knees behind `z = +0.46m` legShield & rests shoes flush on the step-through footboard (`y ~ 0.34m`)
  //  - Reaches `wristL/R` & `fingersPivotL/R` directly onto the `(±0.25m, 1.06m, +0.42m)` handlebars!
  rig.bodyGroup.position.set(0, 0.295, 0.028)

  const extraTracker = createStudioTracker(options.sharedUniforms)
  const scarfColor =
    options.headgear === 'khan_do_dao_turban'
      ? '#cf2c28'
      : options.headgear === 'khan_cham_tay'
        ? '#c94038'
        : '#d96548'
  const scarfMat = makeStudioGouacheMat(extraTracker, scarfColor, 0.84, {
    side: THREE.DoubleSide,
  })
  const trimMat = makeStudioGouacheMat(extraTracker, '#f0dfc0', 0.82, {
    side: THREE.DoubleSide,
  })

  // Articulated 2-segment trailing headscarf / neck streamer (`scarfPivot` -> `scarfTipPivot`)
  const scarfPivot = new THREE.Group()
  scarfPivot.name = 'scarfPivot'
  scarfPivot.position.set(0, rig.thoracicLen * 0.88, -0.065 * rig.heightM)
  rig.thoracicGroup.add(scarfPivot)

  const upperScarf = new THREE.Mesh(
    trackStudioGeo(extraTracker, new THREE.PlaneGeometry(0.086 * rig.heightM, 0.19 * rig.heightM, 2, 4)),
    scarfMat,
  )
  upperScarf.position.set(0, -0.09 * rig.heightM, -0.02 * rig.heightM)
  upperScarf.rotation.x = 0.48
  scarfPivot.add(upperScarf)

  const scarfTipPivot = new THREE.Group()
  scarfTipPivot.name = 'scarfTipPivot'
  scarfTipPivot.position.set(0, -0.175 * rig.heightM, -0.055 * rig.heightM)
  const lowerScarf = new THREE.Mesh(
    trackStudioGeo(extraTracker, new THREE.PlaneGeometry(0.078 * rig.heightM, 0.17 * rig.heightM, 2, 4)),
    scarfMat,
  )
  lowerScarf.position.set(0, -0.082 * rig.heightM, -0.015 * rig.heightM)
  lowerScarf.rotation.x = 0.24
  const fringeTip = new THREE.Mesh(
    trackStudioGeo(extraTracker, new THREE.PlaneGeometry(0.08 * rig.heightM, 0.026 * rig.heightM)),
    trimMat,
  )
  fringeTip.position.set(0, -0.162 * rig.heightM, -0.032 * rig.heightM)
  fringeTip.rotation.x = 0.24
  scarfTipPivot.add(lowerScarf, fringeTip)
  scarfPivot.add(scarfTipPivot)

  enforceStudioCharacterGouache(rig.root, options.sharedUniforms)

  const motionParams: StudioMotionParams = {
    stridePhaseRad: 0,
    gaitBlend: 0,
    elapsedSec: 0,
    dt: 0.016,
    gust: 0.22,
    speedMps: 4.5,
    turnRateRadPerSec: 0,
    activityPose: 'riding_scooter',
    activityPhase: 0,
  }

  let dampedLean = 0
  let scarfSpringPos = 0.52
  let scarfSpringVel = 0
  let scarfTipPos = 0.25
  let scarfTipVel = 0

  const update = (
    rawDt: number,
    elapsed: number,
    bankRad: number,
    speedMps: number,
    gust: number,
  ): void => {
    const dt = clamp(rawDt, 0, 0.1)
    const speed = Math.max(0, speedMps)
    dampedLean = dt <= 1e-6 ? bankRad : expDamp(dampedLean, bankRad, 8.8, dt)

    motionParams.dt = dt
    motionParams.elapsedSec = elapsed
    motionParams.gust = gust + speed * 0.08
    motionParams.speedMps = speed
    motionParams.turnRateRadPerSec = -dampedLean * 3.4
    motionParams.gazeYawRad = -dampedLean * 0.45 + Math.sin(elapsed * 0.85 + seed) * 0.055
    motionParams.activityPhase = elapsed * 2.2 + seed * 0.47

    if (riderVrmAdapter && riderVrmAdapter.mode !== 'procedural_fallback') {
      rig.bodyGroup.visible = false
      riderVrmAdapter.root.rotation.z = dampedLean * 0.22
      riderVrmAdapter.update(motionParams)
      return
    }

    solveCharacterMotionZeroGC(rig, motionParams)

    // Calibrated saddle seating, footboard knee tuck & handlebar cylindrical hand grip
    const roadVib = Math.sin(elapsed * 16.5 + seed) * Math.min(0.012, speed * 0.0018)
    rig.pelvisGroup.position.set(0, 0.465 + roadVib * 0.4, 0)
    rig.pelvisGroup.rotation.set(0.04, 0, dampedLean * 0.28)

    rig.hipL.rotation.set(-1.26, 0.1, -0.05)
    rig.kneeL.rotation.set(1.42, 0, 0)
    rig.ankleL.rotation.set(-0.16, 0, 0)
    rig.heelPivotL.rotation.set(0, 0, 0)
    rig.ballToePivotL.rotation.set(0, 0, 0)

    rig.hipR.rotation.set(-1.26, -0.1, 0.05)
    rig.kneeR.rotation.set(1.42, 0, 0)
    rig.ankleR.rotation.set(-0.16, 0, 0)
    rig.heelPivotR.rotation.set(0, 0, 0)
    rig.ballToePivotR.rotation.set(0, 0, 0)

    // Spine leans naturally into `bankRad` road curves + speed forward posture; head stabilizes horizon
    const forwardLean = 0.13 + Math.min(0.09, speed * 0.009)
    rig.lumbarGroup.rotation.set(forwardLean * 0.48, -dampedLean * 0.14, dampedLean * 0.38)
    rig.thoracicGroup.rotation.set(
      rig.restThoracicKyphosisRad + forwardLean * 0.52 + roadVib,
      -dampedLean * 0.22,
      dampedLean * 0.34,
    )

    const steerYaw = -dampedLean * 0.26
    rig.shoulderL.rotation.set(-0.92 - steerYaw * 0.2, 0.06, -0.05)
    rig.elbowL.rotation.set(-0.44 + steerYaw * 0.14, 0, 0)
    rig.wristL.rotation.set(0.26, -0.12, 0)

    const throttleTwist = 0.06 + Math.min(0.14, speed * 0.015) + Math.sin(elapsed * 1.7 + seed) * 0.035
    rig.shoulderR.rotation.set(-0.92 + steerYaw * 0.2, -0.06, 0.05)
    rig.elbowR.rotation.set(-0.44 - steerYaw * 0.14, 0, 0)
    rig.wristR.rotation.set(0.26 + throttleTwist, 0.12, 0)

    applyHandGripPoseZeroGC(rig, 'cylindrical_grip', 'cylindrical_grip', 0.46)

    // Horizon-stabilized Miyazaki rider gaze looking smoothly into the road curve ahead
    const lookYaw = -dampedLean * 0.46 + Math.sin(elapsed * 0.85 + seed) * 0.055
    const counterPitch = -forwardLean * 0.68
    rig.neckGroup.rotation.set(counterPitch * 0.38, lookYaw * 0.35, -dampedLean * 0.22)
    rig.headPivot.rotation.set(counterPitch * 0.62, lookYaw * 0.65, -dampedLean * 0.34)

    // 2-Segment wind-streaming scarf dynamics driven by `speedMps + gust`
    const windStream = clamp(0.34 + speed * 0.092 + gust * 0.36, 0.18, 1.28)
    const waveA = Math.sin(elapsed * (7.2 + speed * 0.85) + seed) * (0.07 + Math.abs(gust) * 0.11 + speed * 0.008)
    const waveB = Math.cos(elapsed * (9.6 + speed * 1.05) + seed * 1.7) * (0.11 + Math.abs(gust) * 0.14 + speed * 0.012)

    stepSecondOrderSpringZeroGC(
      scarfSpringPos,
      scarfSpringVel,
      windStream + waveA,
      13.5,
      0.42,
      dt,
      0.12,
      1.42,
    )
    scarfSpringPos = _spOutPos
    scarfSpringVel = _spOutVel
    scarfPivot.rotation.x = scarfSpringPos
    scarfPivot.rotation.z = -dampedLean * 0.85 + waveB * 0.55

    stepSecondOrderSpringZeroGC(
      scarfTipPos,
      scarfTipVel,
      0.22 + windStream * 0.28 - waveB * 1.2,
      16.0,
      0.35,
      dt,
      -0.45,
      0.95,
    )
    scarfTipPos = _spOutPos
    scarfTipVel = _spOutVel
    scarfTipPivot.rotation.x = scarfTipPos
    scarfTipPivot.rotation.z = waveA * 0.75
  }

  // Prime initial scooter riding pose immediately
  update(0, 0, 0, 4.5, 0.22)

  return {
    group: rig.root,
    rig,
    headPivot: rig.headPivot,
    spineGroup: rig.spineGroup,
    scarfPivot,
    update,
    dispose: () => {
      if (riderVrmAdapter) {
        riderVrmAdapter.root.removeFromParent()
        riderVrmAdapter.dispose()
      }
      disposeStudioTracker(extraTracker)
      rig.dispose()
    },
  }
}
