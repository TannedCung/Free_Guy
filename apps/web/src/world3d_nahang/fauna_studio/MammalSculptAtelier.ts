/**
 * Na Hang Studio Ghibli 3D Fauna Studio — Highland Mammal Anatomy, Gouache Hide/Fur
 * & Endemic Tonkin Snub-Nosed Monkey (`Voọc Mũi Hếch`) Sculpting Atelier.
 *
 * Implements Pass 1..4 `img2threejs` organic procedural sculpting (zero box-soup primitives,
 * zero bulbous robot ball-joints, zero grape-cluster spheres, 100% seam-welded smooth normals):
 *  1. Tày Water Buffalo (`Trâu bản`), Fuzzy Calf (`Nghé con`) & Symbiotic Perched Cattle Egret
 *  2. Bắc Hà Double-Coated Highland Spitz Dog (`Chó Bắc Hà` — `sable_brown`, `cinnamon_red`, `black_tan` + Puppy)
 *  3. Critically Endangered Endemic Tonkin Snub-Nosed Monkey (`Voọc Mũi Hếch`, *Rhinopithecus avunculus*)
 *     & Mossy Limestone/Canopy Perch Troop Cluster
 *
 * Strict invariants:
 *  - 3-segment flexing spine (`pelvisGroup -> lumbarGroup -> thoracicGroup`) with C2 cubic-spline
 *    high-resolution (`>= 44 radial x 40 axial`) barrel cross-sections, quintic nested socket glides,
 *    and position-welded smooth normals (zero vertical polygon facets or segment seam rings).
 *  - 4-joint ungulate/digitigrade limb chains (`upperPivot -> lowerPivot -> hockCarpusPivot ->
 *    fetlockPasternPivot -> hoofMesh`) with exact `1.000x` matched collar radii, X-rotation-invariant
 *    internal sagittal joint condyles (`<= 0.985x`), continuous limb UV gradients, true backward-angled
 *    bovine/canine hock, and plantar hoof/paw soles resting 100% flush at `y = 0.000m`.
 *  - 100% Matte Kazuo Oga Gouache (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`).
 */
import * as THREE from 'three'
import type { GhibliShaderUniforms } from '../GhibliMaterials'
import { KAZUO_OGA_PALETTE } from '../contracts'
import {
  FAUNA_TWO_PI,
  createFaunaTracker,
  createInitialQuadrupedMotionState,
  disposeFaunaTracker,
  enforceFaunaGouache,
  makeFaunaGouacheMat,
  trackFaunaGeo,
  type FaunaResourceTracker,
  type QuadrupedAnatomicalLeg,
  type QuadrupedStudioRig,
} from './FaunaStudioContracts'

// ============================================================================
// 1. Public Variant & Endemic Primate Types
// ============================================================================

export type WaterBuffaloHideVariant = 'slate_adult' | 'taupe_calf'
export type BacHaDogCoatVariant = 'sable_brown' | 'cinnamon_red' | 'black_tan'

export type TonkinMonkeyRole = 'leader_male' | 'adult_female' | 'juvenile'
export type TonkinMonkeyBehavioralState =
  | 'branch_foraging'
  | 'curious_lookout'
  | 'grooming_relaxed'
  | 'canopy_hop'

export interface WaterBuffaloSculptBuild {
  studioRig: QuadrupedStudioRig
  hornGroup: THREE.Group
  cattleEgretNode: THREE.Group | null
  egretNeckPivot: THREE.Group | null
  egretWingL: THREE.Group | null
  egretWingR: THREE.Group | null
  namedNodes: Record<string, THREE.Object3D>
  tracker: FaunaResourceTracker
}

export interface BacHaDogSculptBuild {
  studioRig: QuadrupedStudioRig
  neckRuffGroup: THREE.Group
  tailPivot: THREE.Group
  namedNodes: Record<string, THREE.Object3D>
  tracker: FaunaResourceTracker
}

export interface TonkinSnubNosedMonkeyOptions {
  role?: TonkinMonkeyRole
  withClingingInfant?: boolean
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface TonkinSnubNosedMonkeyRigResult {
  group: THREE.Group
  bodyGroup: THREE.Group
  pelvisGroup: THREE.Group
  lumbarGroup: THREE.Group
  thoracicGroup: THREE.Group
  spineGroup: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  jawPivot: THREE.Group
  earL: THREE.Group
  earR: THREE.Group
  eyelidL: THREE.Object3D
  eyelidR: THREE.Object3D
  armL: {
    shoulderPivot: THREE.Group
    elbowPivot: THREE.Group
    wristHandPivot: THREE.Group
    heldLeafMesh: THREE.Object3D
  }
  armR: {
    shoulderPivot: THREE.Group
    elbowPivot: THREE.Group
    wristHandPivot: THREE.Group
    heldLeafMesh: THREE.Object3D
  }
  legs: {
    frontL: QuadrupedAnatomicalLeg
    frontR: QuadrupedAnatomicalLeg
    hindL: QuadrupedAnatomicalLeg
    hindR: QuadrupedAnatomicalLeg
  }
  tailBase: THREE.Group
  tailMid: THREE.Group
  tailTip: THREE.Group
  infantNode: THREE.Group | null
  studioRig: QuadrupedStudioRig
  namedNodes: Record<string, THREE.Object3D>
  bodyLengthM: number
  tailLengthM: number
  getBehavioralState(): TonkinMonkeyBehavioralState
  update(
    dt: number,
    elapsed: number,
    behaviorOverride?: TonkinMonkeyBehavioralState,
    hopProgress01?: number,
  ): void
  dispose(): void
}

export interface TonkinMonkeyCanopyTroopOptions {
  count?: number
  centerXZ?: readonly [number, number]
  getWalkableHeight?: (x: number, z: number) => number
  includeCanopyPerch?: boolean
  perchOffsetsLocal?: readonly [number, number, number][]
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface TonkinMonkeyCanopyTroopResult {
  group: THREE.Group
  monkeys: TonkinSnubNosedMonkeyRigResult[]
  perchAnchorsLocal: readonly THREE.Vector3[]
  canopyPerchGroup: THREE.Group | null
  update(dt: number, elapsed: number, windGust?: number): void
  dispose(): void
}

// ============================================================================
// 2. Deterministic Seed & Zero-GC Scratch Math
// ============================================================================

const _scratchCurvePt = new THREE.Vector3()
const _scratchRingNorm = new THREE.Vector3()
const _scratchLerpA = new THREE.Vector3()

export function seededMammalUnit(seed: number, salt: number): number {
  const x = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453123
  return x - Math.floor(x)
}

function expDampScalar(current: number, target: number, stiffness: number, dt: number): number {
  const clampedDt = Math.max(0, Math.min(0.1, dt))
  return current + (target - current) * (1.0 - Math.exp(-stiffness * clampedDt))
}

function expDampRad(currentRad: number, targetRad: number, stiffness: number, dt: number): number {
  let diff = ((targetRad - currentRad + Math.PI) % FAUNA_TWO_PI) - Math.PI
  if (diff < -Math.PI) diff += FAUNA_TWO_PI
  const clampedDt = Math.max(0, Math.min(0.1, dt))
  return currentRad + diff * (1.0 - Math.exp(-stiffness * clampedDt))
}

function quinticSmooth01(x: number): number {
  const u = Math.max(0, Math.min(1, x))
  return u * u * u * (u * (u * 6.0 - 15.0) + 10.0)
}

// ============================================================================
// 3. Cached & SSR-Safe Procedural Matte Gouache CanvasTextures
// ============================================================================

const _buffaloHideTexCache = new Map<WaterBuffaloHideVariant, THREE.Texture>()
const _buffaloLimbTexCache = new Map<WaterBuffaloHideVariant, THREE.Texture>()
let _hornKeratinTexCache: THREE.Texture | null = null
const _dogFurTexCache = new Map<BacHaDogCoatVariant, THREE.Texture>()
const _dogRuffTexCache = new Map<BacHaDogCoatVariant, THREE.Texture>()
const _dogLimbTexCache = new Map<BacHaDogCoatVariant, THREE.Texture>()
let _tonkinMonkeyFurTexCache: THREE.Texture | null = null

function createSsrFallbackTexture(hexColor: string): THREE.DataTexture {
  const c = new THREE.Color(hexColor)
  const r = Math.round(c.r * 255)
  const g = Math.round(c.g * 255)
  const b = Math.round(c.b * 255)
  const data = new Uint8Array(4 * 4 * 4)
  for (let i = 0; i < 16; i++) {
    data[i * 4 + 0] = r
    data[i * 4 + 1] = g
    data[i * 4 + 2] = b
    data[i * 4 + 3] = 255
  }
  const tex = new THREE.DataTexture(data, 4, 4, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

/**
 * Weathered slate-charcoal ('slate_adult') or fuzzy warm grey-taupe ('taupe_calf') hide
 * with velvety Kazuo Oga gouache washes, dried valley paddy-mud dapple on lower flanks,
 * and double pale Tày throat chevrons (`vòng cổ khoang trắng`, ref_01.jpg..ref_03.jpg).
 */
export function getWaterBuffaloHideTexture(
  variant: WaterBuffaloHideVariant = 'slate_adult',
): THREE.Texture {
  const cached = _buffaloHideTexCache.get(variant)
  if (cached) return cached

  const fallbackHex = variant === 'slate_adult' ? '#43464b' : '#8d8479'
  if (typeof document === 'undefined') {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _buffaloHideTexCache.set(variant, fallback)
    return fallback
  }

  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _buffaloHideTexCache.set(variant, fallback)
    return fallback
  }

  const isAdult = variant === 'slate_adult'
  // Canvas Y=0 maps to v=1 (dorsal spine), Y=512 maps to v=0 (ventral belly)
  const grad = ctx.createLinearGradient(0, 0, 0, 512)
  if (isAdult) {
    grad.addColorStop(0.0, '#4c515a')
    grad.addColorStop(0.26, '#3f434b')
    grad.addColorStop(0.64, '#474a50')
    grad.addColorStop(0.88, '#554f47')
    grad.addColorStop(1.0, '#5d554a')
  } else {
    grad.addColorStop(0.0, '#7c746c')
    grad.addColorStop(0.32, '#8b8278')
    grad.addColorStop(0.68, '#9b9186')
    grad.addColorStop(0.90, '#afa497')
    grad.addColorStop(1.0, '#b9ae9f')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 512, 512)

  // Soft wide gouache cloud washes so the barrel flank reads like velvety Miyazaki matte paint
  for (let w = 0; w < 48; w++) {
    const wx = seededMammalUnit(w, 7) * 512
    const wy = seededMammalUnit(w, 19) * 512
    const rx = 38 + seededMammalUnit(w, 29) * 64
    const ry = 22 + seededMammalUnit(w, 43) * 38
    ctx.fillStyle = isAdult
      ? w % 2 === 0
        ? 'rgba(78, 83, 92, 0.08)'
        : 'rgba(46, 49, 56, 0.08)'
      : w % 2 === 0
        ? 'rgba(176, 166, 153, 0.09)'
        : 'rgba(116, 107, 98, 0.08)'
    ctx.beginPath()
    ctx.ellipse(wx, wy, rx, ry, (seededMammalUnit(w, 61) - 0.5) * 0.4, 0, FAUNA_TWO_PI)
    ctx.fill()
  }

  // Fine directional hide hairs along the body axis (subtle low-contrast strokes, zero vertical banding)
  const strokeCount = isAdult ? 520 : 760
  for (let i = 0; i < strokeCount; i++) {
    const u = seededMammalUnit(i, 11) * 512
    const v = seededMammalUnit(i, 23) * 512
    const len = isAdult ? 18 + seededMammalUnit(i, 37) * 24 : 12 + seededMammalUnit(i, 37) * 18
    ctx.strokeStyle = isAdult
      ? i % 3 === 0
        ? 'rgba(86, 91, 99, 0.14)'
        : 'rgba(42, 45, 51, 0.15)'
      : i % 2 === 0
        ? 'rgba(184, 174, 161, 0.20)'
        : 'rgba(112, 103, 94, 0.15)'
    ctx.lineWidth = isAdult ? 2.4 : 1.9
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(u, v)
    ctx.lineTo(u - len * 0.9, v + (seededMammalUnit(i, 51) - 0.44) * 6)
    ctx.stroke()
  }

  // Subtle soft cervical skin-fold shading strictly at the anterior neck collar (u > 0.89)
  ctx.strokeStyle = isAdult ? 'rgba(34, 37, 43, 0.16)' : 'rgba(96, 88, 80, 0.11)'
  ctx.lineWidth = 4.5
  for (let k = 0; k < 4; k++) {
    const x = 458 + k * 12
    ctx.beginPath()
    ctx.moveTo(x, 120)
    ctx.quadraticCurveTo(x - 6, 268, x + 4, 432)
    ctx.stroke()
  }

  // Dried valley paddy-mud dapple on lower flanks & belly (ref_01.jpg & ref_03.jpg)
  for (let m = 0; m < 72; m++) {
    const mx = seededMammalUnit(m, 91) * 512
    const my = 318 + seededMammalUnit(m, 103) * 186
    const rx = 12 + seededMammalUnit(m, 117) * 26
    const ry = 6 + seededMammalUnit(m, 131) * 14
    ctx.fillStyle = isAdult ? 'rgba(112, 100, 83, 0.16)' : 'rgba(158, 145, 128, 0.14)'
    ctx.beginPath()
    ctx.ellipse(mx, my, rx, ry, (seededMammalUnit(m, 149) - 0.5) * 0.5, 0, FAUNA_TWO_PI)
    ctx.fill()
  }

  // Characteristic Tày water-buffalo double pale throat chevrons (`vòng cổ khoang trắng`)
  ctx.strokeStyle = isAdult ? 'rgba(222, 214, 198, 0.76)' : 'rgba(234, 226, 214, 0.66)'
  ctx.lineCap = 'round'
  ctx.lineWidth = 11.0
  ctx.beginPath()
  ctx.moveTo(416, 372)
  ctx.quadraticCurveTo(444, 486, 472, 372)
  ctx.stroke()

  ctx.lineWidth = 8.2
  ctx.beginPath()
  ctx.moveTo(378, 386)
  ctx.quadraticCurveTo(404, 474, 430, 386)
  ctx.stroke()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  _buffaloHideTexCache.set(variant, tex)
  return tex
}

/**
 * Continuous hip-to-coronary limb gouache texture (`v = 1` flank hide -> `v = 0` lower cannon/pastern)
 * shared across all 4 limb segments so zero material step or color jump ever occurs at a leg joint.
 */
function getWaterBuffaloLimbTexture(variant: WaterBuffaloHideVariant): THREE.Texture {
  const cached = _buffaloLimbTexCache.get(variant)
  if (cached) return cached

  const isAdult = variant === 'slate_adult'
  const fallbackHex = isAdult ? '#3e4148' : '#7d746b'
  if (typeof document === 'undefined') {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _buffaloLimbTexCache.set(variant, fallback)
    return fallback
  }

  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _buffaloLimbTexCache.set(variant, fallback)
    return fallback
  }

  // Y=0 -> v=1 (upper shoulder/haunch matching flank); Y=256 -> v=0 (pastern above hoof)
  const grad = ctx.createLinearGradient(0, 0, 0, 256)
  if (isAdult) {
    grad.addColorStop(0.0, '#474a51')
    grad.addColorStop(0.45, '#41444b')
    grad.addColorStop(0.78, '#3a3d43')
    grad.addColorStop(1.0, '#33363c')
  } else {
    grad.addColorStop(0.0, '#91877c')
    grad.addColorStop(0.48, '#877e74')
    grad.addColorStop(0.80, '#736b62')
    grad.addColorStop(1.0, '#5f5850')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)

  for (let i = 0; i < 260; i++) {
    const x = seededMammalUnit(i, 17) * 256
    const y = seededMammalUnit(i, 31) * 256
    ctx.strokeStyle = isAdult
      ? i % 2 === 0
        ? 'rgba(84, 88, 96, 0.14)'
        : 'rgba(38, 40, 46, 0.16)'
      : i % 2 === 0
        ? 'rgba(168, 158, 146, 0.18)'
        : 'rgba(92, 84, 76, 0.15)'
    ctx.lineWidth = 2.0
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (seededMammalUnit(i, 53) - 0.5) * 4, y + 14)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  _buffaloLimbTexCache.set(variant, tex)
  return tex
}

/**
 * Transverse keratin growth-ring ridges (`ngấn sừng`) along swept crescent buffalo horns (ref_03.jpg).
 */
export function getHornkeratinRingTexture(): THREE.Texture {
  if (_hornKeratinTexCache) return _hornKeratinTexCache

  if (typeof document === 'undefined') {
    _hornKeratinTexCache = createSsrFallbackTexture('#4b4a46')
    return _hornKeratinTexCache
  }

  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _hornKeratinTexCache = createSsrFallbackTexture('#4b4a46')
    return _hornKeratinTexCache
  }

  const baseGrad = ctx.createLinearGradient(0, 0, 256, 0)
  baseGrad.addColorStop(0.0, '#6c675e')
  baseGrad.addColorStop(0.52, '#4d4c4d')
  baseGrad.addColorStop(0.84, '#34363a')
  baseGrad.addColorStop(1.0, '#25272b')
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, 0, 256, 128)

  for (let r = 0; r < 26; r++) {
    const x = 6 + r * 7.6
    const fade = Math.max(0.08, 1.0 - r / 27)
    ctx.fillStyle = `rgba(144, 138, 126, ${(0.36 * fade).toFixed(3)})`
    ctx.fillRect(x, 0, 2.6, 128)
    ctx.fillStyle = `rgba(30, 32, 36, ${(0.40 * fade).toFixed(3)})`
    ctx.fillRect(x + 2.6, 0, 2.2, 128)
  }

  for (let s = 0; s < 96; s++) {
    const y = seededMammalUnit(s, 17) * 128
    ctx.strokeStyle = s % 2 === 0 ? 'rgba(116, 112, 102, 0.16)' : 'rgba(34, 36, 40, 0.18)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(256, y + (seededMammalUnit(s, 29) - 0.5) * 6)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  _hornKeratinTexCache = tex
  return tex
}

export const getHornKeratinRingTexture = getHornkeratinRingTexture

/**
 * Layered Studio Ghibli painterly double-coat fur brushstrokes for Northern Vietnam `Chó Bắc Hà`
 * spitz dogs with warm agouti/russet/tan undercoat and cream chest/ventral markings (ref_04.jpg).
 */
export function getBacHaDogFurTexture(coat: BacHaDogCoatVariant = 'sable_brown'): THREE.Texture {
  const cached = _dogFurTexCache.get(coat)
  if (cached) return cached

  const fallbackHex =
    coat === 'cinnamon_red' ? '#9e532f' : coat === 'black_tan' ? '#363134' : '#583e2a'
  if (typeof document === 'undefined') {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _dogFurTexCache.set(coat, fallback)
    return fallback
  }

  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _dogFurTexCache.set(coat, fallback)
    return fallback
  }

  // Y=0 (v=1 dorsal saddle) -> Y=512 (v=0 cream chest/belly undercoat)
  const grad = ctx.createLinearGradient(0, 0, 0, 512)
  if (coat === 'cinnamon_red') {
    grad.addColorStop(0.0, '#853f20')
    grad.addColorStop(0.46, '#ab5c34')
    grad.addColorStop(0.76, '#cc8955')
    grad.addColorStop(1.0, '#e8dbc6')
  } else if (coat === 'black_tan') {
    grad.addColorStop(0.0, '#282529')
    grad.addColorStop(0.50, '#383235')
    grad.addColorStop(0.76, '#a46838')
    grad.addColorStop(1.0, '#e3d5bf')
  } else {
    grad.addColorStop(0.0, '#3d2c20')
    grad.addColorStop(0.44, '#5c412d')
    grad.addColorStop(0.75, '#845b3c')
    grad.addColorStop(1.0, '#e2d4bd')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 512, 512)

  for (let i = 0; i < 760; i++) {
    const x = seededMammalUnit(i, 13) * 512
    const y = seededMammalUnit(i, 31) * 512
    const isVentral = y > 376
    if (isVentral) {
      ctx.strokeStyle = 'rgba(238, 226, 206, 0.42)'
    } else if (coat === 'cinnamon_red') {
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(220, 148, 92, 0.28)' : 'rgba(116, 52, 26, 0.26)'
    } else if (coat === 'black_tan') {
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(182, 118, 66, 0.26)' : 'rgba(32, 29, 34, 0.30)'
    } else {
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(154, 106, 68, 0.28)' : 'rgba(46, 33, 24, 0.28)'
    }
    ctx.lineWidth = 3.0
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x - 12, y + 4, x - 24, y + (seededMammalUnit(i, 47) - 0.32) * 10)
    ctx.stroke()
  }

  // Fluffy cream-buff chest bib & throat patch on anterior-ventral region
  const bibGrad = ctx.createRadialGradient(448, 428, 12, 438, 418, 132)
  bibGrad.addColorStop(0.0, 'rgba(240, 230, 212, 0.88)')
  bibGrad.addColorStop(1.0, 'rgba(240, 230, 212, 0.0)')
  ctx.fillStyle = bibGrad
  ctx.fillRect(286, 266, 226, 246)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  _dogFurTexCache.set(coat, tex)
  return tex
}

/**
 * Seamless gouache fur texture for the unified `Chó Bắc Hà` lion-mane collar & chest bib:
 * rich agouti/cinnamon/black-tan dorsal & cheek mane blending smoothly into warm cream ventral bib.
 */
function getBacHaDogRuffTexture(coat: BacHaDogCoatVariant): THREE.Texture {
  const cached = _dogRuffTexCache.get(coat)
  if (cached) return cached

  const fallbackHex =
    coat === 'cinnamon_red' ? '#b56339' : coat === 'black_tan' ? '#3b3437' : '#664831'
  if (typeof document === 'undefined') {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _dogRuffTexCache.set(coat, fallback)
    return fallback
  }

  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _dogRuffTexCache.set(coat, fallback)
    return fallback
  }

  // Y=0 (v=1 dorsal mane matching saddle) -> Y=256 (v=0 plush cream chest apron)
  const grad = ctx.createLinearGradient(0, 0, 0, 256)
  if (coat === 'cinnamon_red') {
    grad.addColorStop(0.0, '#884121')
    grad.addColorStop(0.28, '#a85831')
    grad.addColorStop(0.52, '#c27143')
    grad.addColorStop(0.72, '#de9f6c')
    grad.addColorStop(0.86, '#eadcc6')
    grad.addColorStop(1.0, '#f0e5d2')
  } else if (coat === 'black_tan') {
    grad.addColorStop(0.0, '#282529')
    grad.addColorStop(0.32, '#363135')
    grad.addColorStop(0.54, '#52423d')
    grad.addColorStop(0.70, '#b07340')
    grad.addColorStop(0.86, '#e5d7c1')
    grad.addColorStop(1.0, '#ede2ce')
  } else {
    grad.addColorStop(0.0, '#412f22')
    grad.addColorStop(0.30, '#5a402c')
    grad.addColorStop(0.52, '#735238')
    grad.addColorStop(0.70, '#9e7552')
    grad.addColorStop(0.85, '#e6d8c2')
    grad.addColorStop(1.0, '#efe4d0')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)

  for (let i = 0; i < 380; i++) {
    const x = seededMammalUnit(i, 19) * 256
    const y = seededMammalUnit(i, 37) * 256
    const isBib = y > 176
    ctx.strokeStyle = isBib
      ? 'rgba(246, 237, 221, 0.45)'
      : coat === 'cinnamon_red'
        ? i % 2 === 0
          ? 'rgba(224, 148, 92, 0.28)'
          : 'rgba(132, 60, 28, 0.24)'
        : coat === 'black_tan'
          ? i % 3 === 0
            ? 'rgba(190, 126, 72, 0.26)'
            : 'rgba(36, 32, 37, 0.28)'
          : i % 2 === 0
            ? 'rgba(164, 118, 78, 0.28)'
            : 'rgba(64, 45, 31, 0.26)'
    ctx.lineWidth = 2.6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (seededMammalUnit(i, 61) - 0.5) * 8, y + 16)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  _dogRuffTexCache.set(coat, tex)
  return tex
}

/**
 * Continuous shoulder/thigh-to-cream-sock limb texture (`v = 1` upper coat -> `v = 0` cream sock)
 * eliminating sudden joint color breaks or white balls on hocks/elbows.
 */
function getBacHaDogLimbTexture(coat: BacHaDogCoatVariant): THREE.Texture {
  const cached = _dogLimbTexCache.get(coat)
  if (cached) return cached

  const fallbackHex =
    coat === 'cinnamon_red' ? '#b86c42' : coat === 'black_tan' ? '#5c483d' : '#78583f'
  if (typeof document === 'undefined') {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _dogLimbTexCache.set(coat, fallback)
    return fallback
  }

  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _dogLimbTexCache.set(coat, fallback)
    return fallback
  }

  // Y=0 (v=1 upper thigh/shoulder) -> Y=160 (v=0.375 hock/carpus transition) -> Y=256 (v=0 cream sock)
  const grad = ctx.createLinearGradient(0, 0, 0, 256)
  if (coat === 'cinnamon_red') {
    grad.addColorStop(0.0, '#a45630')
    grad.addColorStop(0.45, '#bb693d')
    grad.addColorStop(0.62, '#d89b6a')
    grad.addColorStop(0.74, '#e9dcc7')
    grad.addColorStop(1.0, '#ede1cd')
  } else if (coat === 'black_tan') {
    grad.addColorStop(0.0, '#322d31')
    grad.addColorStop(0.42, '#493d3c')
    grad.addColorStop(0.58, '#b07442')
    grad.addColorStop(0.73, '#e6d8c3')
    grad.addColorStop(1.0, '#ebe0cc')
  } else {
    grad.addColorStop(0.0, '#573e2b')
    grad.addColorStop(0.45, '#725138')
    grad.addColorStop(0.62, '#ab825d')
    grad.addColorStop(0.74, '#e7dac4')
    grad.addColorStop(1.0, '#ece0cc')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)

  for (let i = 0; i < 300; i++) {
    const x = seededMammalUnit(i, 23) * 256
    const y = seededMammalUnit(i, 41) * 256
    ctx.strokeStyle =
      y > 166
        ? 'rgba(244, 235, 219, 0.44)'
        : i % 2 === 0
          ? 'rgba(182, 130, 84, 0.24)'
          : 'rgba(54, 38, 28, 0.22)'
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (seededMammalUnit(i, 67) - 0.5) * 4, y + 14)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  _dogLimbTexCache.set(coat, tex)
  return tex
}

/**
 * Dichromatic Studio Ghibli pelage texture for Na Hang's critically endangered
 * Tonkin Snub-Nosed Monkey (`Voọc Mũi Hếch`, *Rhinopithecus avunculus*):
 * velvety raven-black dorsal saddle contrasting creamy-ivory chest/shoulder mantle
 * and warm peach-apricot anterior throat patch.
 */
export function getTonkinMonkeyFurTexture(): THREE.Texture {
  if (_tonkinMonkeyFurTexCache) return _tonkinMonkeyFurTexCache

  if (typeof document === 'undefined') {
    _tonkinMonkeyFurTexCache = createSsrFallbackTexture('#2c2f36')
    return _tonkinMonkeyFurTexCache
  }

  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _tonkinMonkeyFurTexCache = createSsrFallbackTexture('#2c2f36')
    return _tonkinMonkeyFurTexCache
  }

  // Dorsal velvety black-slate -> creamy-ivory ventral chest/belly
  const grad = ctx.createLinearGradient(0, 0, 0, 512)
  grad.addColorStop(0.0, '#23262d')
  grad.addColorStop(0.46, '#2d313a')
  grad.addColorStop(0.68, '#524e4a')
  grad.addColorStop(0.84, '#dfd3be')
  grad.addColorStop(1.0, '#f1e7d3')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 512, 512)

  // Creamy-ivory shoulder mantle wash on anterior upper chest (u > 0.66)
  const mantleGrad = ctx.createRadialGradient(456, 268, 18, 444, 272, 146)
  mantleGrad.addColorStop(0.0, 'rgba(244, 234, 214, 0.86)')
  mantleGrad.addColorStop(0.65, 'rgba(232, 220, 198, 0.44)')
  mantleGrad.addColorStop(1.0, 'rgba(232, 220, 198, 0.0)')
  ctx.fillStyle = mantleGrad
  ctx.fillRect(280, 110, 232, 320)

  // Diagnostic warm peach-orange anterior throat patch (`mảng cổ cam đào`)
  const throatGrad = ctx.createRadialGradient(478, 396, 8, 472, 396, 78)
  throatGrad.addColorStop(0.0, 'rgba(238, 142, 82, 0.88)')
  throatGrad.addColorStop(0.62, 'rgba(242, 168, 108, 0.45)')
  throatGrad.addColorStop(1.0, 'rgba(242, 168, 108, 0.0)')
  ctx.fillStyle = throatGrad
  ctx.fillRect(380, 310, 132, 180)

  // Silky directional fur strokes
  for (let i = 0; i < 620; i++) {
    const x = seededMammalUnit(i, 19) * 512
    const y = seededMammalUnit(i, 41) * 512
    const isCream = y > 356 || (x > 360 && y > 210)
    ctx.strokeStyle = isCream
      ? 'rgba(248, 240, 224, 0.30)'
      : i % 3 === 0
        ? 'rgba(64, 70, 82, 0.22)'
        : 'rgba(24, 26, 32, 0.28)'
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x - 16, y + (seededMammalUnit(i, 59) - 0.38) * 7)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  _tonkinMonkeyFurTexCache = tex
  return tex
}

// ============================================================================
// 4. Organic `img2threejs` Smooth Normal Welding & C2 Sculpting Helpers
// ============================================================================

/**
 * Position-swept smooth normal welder (`tolerance = 1e-4`):
 * Uses an X-sorted sweep-and-prune pass over typed arrays (zero string/Map allocations) to
 * average vertex normals across all coincident vertices within Euclidean `tolerance`
 * (eliminating `LatheGeometry` / `SphereGeometry` `phi = 0/2π` seams and pole splits).
 */
export function weldSmoothNormals(
  geo: THREE.BufferGeometry,
  tolerance = 1e-4,
): THREE.BufferGeometry {
  geo.computeVertexNormals()
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined
  if (!pos || !norm || pos.count === 0) return geo

  const count = pos.count
  const tolSq = tolerance * tolerance
  const px = new Float32Array(count)
  const py = new Float32Array(count)
  const pz = new Float32Array(count)
  const order = new Int32Array(count)
  for (let i = 0; i < count; i++) {
    px[i] = pos.getX(i)
    py[i] = pos.getY(i)
    pz[i] = pos.getZ(i)
    order[i] = i
  }
  order.sort((a, b) => px[a] - px[b])

  const visited = new Uint8Array(count)
  const members = new Int32Array(Math.min(count, 512))

  for (let oi = 0; oi < count; oi++) {
    const i = order[oi]
    if (visited[i]) continue
    visited[i] = 1

    const x0 = px[i]
    const y0 = py[i]
    const z0 = pz[i]
    let sx = norm.getX(i)
    let sy = norm.getY(i)
    let sz = norm.getZ(i)
    let memberCount = 1
    members[0] = i

    for (let oj = oi + 1; oj < count; oj++) {
      const j = order[oj]
      const dx = px[j] - x0
      if (dx > tolerance) break
      if (visited[j]) continue
      const dy = py[j] - y0
      if (dy > tolerance || dy < -tolerance) continue
      const dz = pz[j] - z0
      if (dz > tolerance || dz < -tolerance) continue
      if (dx * dx + dy * dy + dz * dz <= tolSq) {
        visited[j] = 1
        if (memberCount < members.length) {
          members[memberCount++] = j
        }
        sx += norm.getX(j)
        sy += norm.getY(j)
        sz += norm.getZ(j)
      }
    }

    const sLen = Math.hypot(sx, sy, sz)
    let ux = 0
    let uy = 1
    let uz = 0
    if (sLen > 1e-7) {
      ux = sx / sLen
      uy = sy / sLen
      uz = sz / sLen
    } else {
      const rLen = Math.hypot(x0, y0, z0)
      if (rLen > 1e-7) {
        ux = x0 / rLen
        uy = y0 / rLen
        uz = z0 / rLen
      }
    }

    for (let m = 0; m < memberCount; m++) {
      norm.setXYZ(members[m], ux, uy, uz)
    }
  }

  norm.needsUpdate = true
  return geo
}

/**
 * Centroid-blended soft gouache normal transfer: first welds seam/pole normals (`1e-4`), then
 * blends normals radially outward from `(centerX, centerY, centerZ)` so fur manes, mantles,
 * and foliage crowns shade as one velvety, seamless Studio Ghibli silhouette.
 */
export function applySoftSphericalNormals(
  geo: THREE.BufferGeometry,
  centerX: number,
  centerY: number,
  centerZ: number,
  blend = 0.65,
): THREE.BufferGeometry {
  weldSmoothNormals(geo, 1e-4)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - centerX
    const dy = pos.getY(i) - centerY
    const dz = pos.getZ(i) - centerZ
    const len = Math.hypot(dx, dy, dz) || 1.0
    const nx = norm.getX(i) * (1 - blend) + (dx / len) * blend
    const ny = norm.getY(i) * (1 - blend) + (dy / len) * blend
    const nz = norm.getZ(i) * (1 - blend) + (dz / len) * blend
    const nLen = Math.hypot(nx, ny, nz) || 1.0
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return geo
}

export function softenFurClusterNormals(
  geo: THREE.BufferGeometry,
  centerX: number,
  centerY: number,
  centerZ: number,
  blend = 0.65,
): THREE.BufferGeometry {
  return applySoftSphericalNormals(geo, centerX, centerY, centerZ, blend)
}

function applySoftAxialNormals(
  geo: THREE.BufferGeometry,
  axis: 'y' | 'z',
  blend = 0.22,
): THREE.BufferGeometry {
  weldSmoothNormals(geo, 1e-4)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i)
    const pz = pos.getZ(i)
    const rx = px
    const ry = axis === 'z' ? py : 0
    const rz = axis === 'y' ? pz : 0
    const rLen = Math.hypot(rx, ry, rz)
    if (rLen < 1e-5) continue
    const nx = norm.getX(i) * (1 - blend) + (rx / rLen) * blend
    const ny = norm.getY(i) * (1 - blend) + (ry / rLen) * blend
    const nz = norm.getZ(i) * (1 - blend) + (rz / rLen) * blend
    const nLen = Math.hypot(nx, ny, nz) || 1.0
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return geo
}

function makeWeldedSphereGeometry(
  radius: number,
  widthSegments = 24,
  heightSegments = 18,
  phiStart = 0,
  phiLength = FAUNA_TWO_PI,
  thetaStart = 0,
  thetaLength = Math.PI,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(
    radius,
    Math.max(10, Math.min(16, Math.round(widthSegments * 0.65))),
    Math.max(8, Math.min(12, Math.round(heightSegments * 0.65))),
    phiStart,
    phiLength,
    thetaStart,
    thetaLength,
  )
  return weldSmoothNormals(geo, 1e-4)
}

interface CompiledC2Spline {
  ts: Float64Array
  rs: Float64Array
  b: Float64Array
  c: Float64Array
  d: Float64Array
  maxR: number
}

/**
 * Precompiles a true C2 natural cubic spline over strictly increasing `[t, r]` knots once
 * per profile, eliminating `smoothstep` plateau bands AND repeated per-sample allocations.
 */
function compileSmoothC2Spline(profile: readonly [number, number][]): CompiledC2Spline {
  const n = profile.length
  const ts = new Float64Array(n)
  const rs = new Float64Array(n)
  let maxR = 0.002
  for (let i = 0; i < n; i++) {
    ts[i] = i > 0 ? Math.max(ts[i - 1] + 1e-4, profile[i][0]) : profile[i][0]
    rs[i] = profile[i][1]
    if (rs[i] > maxR) maxR = rs[i]
  }

  const b = new Float64Array(Math.max(1, n - 1))
  const c = new Float64Array(n)
  const d = new Float64Array(Math.max(1, n - 1))
  if (n < 2) {
    return { ts, rs, b, c, d, maxR }
  }

  const h = new Float64Array(n - 1)
  for (let i = 0; i < n - 1; i++) {
    h[i] = ts[i + 1] - ts[i]
  }

  if (n > 2) {
    const alpha = new Float64Array(n)
    for (let i = 1; i < n - 1; i++) {
      alpha[i] = (3.0 / h[i]) * (rs[i + 1] - rs[i]) - (3.0 / h[i - 1]) * (rs[i] - rs[i - 1])
    }
    const l = new Float64Array(n)
    const mu = new Float64Array(n)
    const z = new Float64Array(n)
    l[0] = 1.0
    for (let i = 1; i < n - 1; i++) {
      l[i] = 2.0 * (ts[i + 1] - ts[i - 1]) - h[i - 1] * mu[i - 1]
      mu[i] = h[i] / Math.max(1e-8, l[i])
      z[i] = (alpha[i] - h[i - 1] * z[i - 1]) / Math.max(1e-8, l[i])
    }
    l[n - 1] = 1.0
    for (let j = n - 2; j >= 0; j--) {
      c[j] = z[j] - mu[j] * c[j + 1]
      b[j] = (rs[j + 1] - rs[j]) / h[j] - (h[j] * (c[j + 1] + 2.0 * c[j])) / 3.0
      d[j] = (c[j + 1] - c[j]) / (3.0 * h[j])
    }
  } else {
    b[0] = (rs[1] - rs[0]) / h[0]
  }

  return { ts, rs, b, c, d, maxR }
}

function evalCompiledC2Spline(sp: CompiledC2Spline, t: number): number {
  const n = sp.ts.length
  if (n === 0) return 0.01
  if (n === 1 || t <= sp.ts[0]) return sp.rs[0]
  if (t >= sp.ts[n - 1]) return sp.rs[n - 1]

  let seg = 0
  for (let i = 0; i < n - 1; i++) {
    if (t >= sp.ts[i] && t <= sp.ts[i + 1]) {
      seg = i
      break
    }
  }
  const dt = t - sp.ts[seg]
  const val = sp.rs[seg] + sp.b[seg] * dt + sp.c[seg] * dt * dt + sp.d[seg] * dt * dt * dt
  return Math.max(0.0, Math.min(sp.maxR * 1.25, val))
}

function buildSmoothC2LatheGeometry(
  knotsYr: readonly [number, number][],
  axialSamples = 14,
  radialSegments = 12,
  closeBottomFlat = false,
): THREE.BufferGeometry {
  const y0 = knotsYr[0][0]
  const y1 = knotsYr[knotsYr.length - 1][0]
  const spanY = Math.max(1e-5, y1 - y0)
  const normalizedKnots: [number, number][] = knotsYr.map(([y, r]) => [(y - y0) / spanY, r])
  const spline = compileSmoothC2Spline(normalizedKnots)

  const pts: THREE.Vector2[] = []
  if (closeBottomFlat && knotsYr[0][1] > 0.001) {
    pts.push(new THREE.Vector2(0.0, y0))
  }
  for (let i = 0; i <= axialSamples; i++) {
    const u = i / axialSamples
    const y = y0 + spanY * u
    let r = evalCompiledC2Spline(spline, u)
    if (i === 0 && !closeBottomFlat && knotsYr[0][1] <= 0.002) r = 0.0
    if (i === axialSamples && knotsYr[knotsYr.length - 1][1] <= 0.002) r = 0.0
    pts.push(new THREE.Vector2(Math.max(0, r), y))
  }
  const geo = new THREE.LatheGeometry(pts, Math.max(8, Math.min(12, radialSegments)))
  return weldSmoothNormals(geo, 1e-4)
}

export interface SeamlessLimbSegmentOptions {
  segLen: number
  proxLatR: number
  proxSagR: number
  distLatR: number
  distSagR: number
  /** True for `upperPivot` segments rooted inside torso shoulder/haunch flanks */
  isFlankRoot?: boolean
  flankDomeHeight?: number
  flankSideSign?: number
  includeDistalSocket?: boolean
  muscleBulge?: number
  sagittalCurveZ?: number
  posteriorFeatherAmp?: number
  vTop?: number
  vBot?: number
  radialSegments?: number
  shaftSamples?: number
}

/**
 * Builds an organic, continuous muscular limb segment (`>= 28` radial segments) with:
 *  - Exact `1.000x` matched proximal/distal collar radii (`zero` bulging external joint spheres!),
 *  - X-rotation-invariant internal sagittal ellipsoid condyle caps (`0.984x`), so bending `rotation.x`
 *    to ANY gait/crouch/play-bow angle exposes a smooth skin curve with zero gap and zero protrusion,
 *  - Continuous `[vTop -> vBot]` UV mapping so limb textures flow seamlessly across all 4 joints,
 *  - Position-welded smooth normals (`1e-4`).
 */
function buildSeamlessLimbSegmentGeometry(opts: SeamlessLimbSegmentOptions): THREE.BufferGeometry {
  const radialSegments = Math.max(8, Math.min(11, opts.radialSegments ?? 10))
  const shaftSamples = Math.max(6, Math.min(9, opts.shaftSamples ?? 8))
  const capSamples = 3
  const includeDist = opts.includeDistalSocket !== false
  const vTop = opts.vTop ?? 1.0
  const vBot = opts.vBot ?? 0.0
  const muscleBulge = opts.muscleBulge ?? 0.08
  const sagCurveZ = opts.sagittalCurveZ ?? 0.0
  const featherAmp = opts.posteriorFeatherAmp ?? 0.0

  interface LimbRingSpec {
    y: number
    latR: number
    sagR: number
    zOff: number
    vUv: number
  }

  const rings: LimbRingSpec[] = []

  // 1. Proximal Dome (either muscular flank-root dome OR X-invariant joint socket)
  const topCapH = opts.isFlankRoot
    ? (opts.flankDomeHeight ?? opts.proxSagR * 0.95)
    : opts.proxSagR * 0.985
  for (let c = 0; c < capSamples; c++) {
    const frac = c / capSamples // 0 = top pole, 1 = y=0 equator
    const theta = frac * Math.PI * 0.5
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    const collarFit = opts.isFlankRoot ? sinT : sinT * (0.985 + 0.015 * sinT * sinT)
    rings.push({
      y: topCapH * cosT,
      latR: c === 0 ? 0.0 : opts.proxLatR * collarFit,
      sagR: c === 0 ? 0.0 : opts.proxSagR * collarFit,
      zOff: 0.0,
      vUv: vTop,
    })
  }

  // 2. Smooth C2 Muscular Shaft (`y = 0 .. -segLen`, exact `1.000x` radii & zero slope at both collars!)
  for (let s = 0; s <= shaftSamples; s++) {
    const u = s / shaftSamples
    const q = quinticSmooth01(u)
    const belly = Math.sin(Math.PI * Math.pow(u, 0.76)) * Math.sin(Math.PI * u) * muscleBulge
    const latR = (opts.proxLatR + (opts.distLatR - opts.proxLatR) * q) * (1.0 + belly * 0.65)
    const sagR = (opts.proxSagR + (opts.distSagR - opts.proxSagR) * q) * (1.0 + belly)
    const arch = Math.sin(Math.PI * u)
    const zOff = sagCurveZ * arch * arch
    rings.push({
      y: -opts.segLen * u,
      latR,
      sagR,
      zOff,
      vUv: vTop + (vBot - vTop) * u,
    })
  }

  // 3. Distal X-Rotation-Invariant Condyle Cap (`<= 0.982x` tucked inside child's `0.985x..1.000x` collar!)
  if (includeDist) {
    const botCapH = opts.distSagR * 0.982
    for (let c = 1; c <= capSamples; c++) {
      const frac = c / capSamples // 0 = y=-segLen equator, 1 = bottom pole
      const theta = frac * Math.PI * 0.5
      const cosT = Math.cos(theta)
      const sinT = Math.sin(theta)
      const collarFit = cosT * (0.982 + 0.018 * cosT * cosT)
      rings.push({
        y: -opts.segLen - botCapH * sinT,
        latR: c === capSamples ? 0.0 : opts.distLatR * collarFit,
        sagR: c === capSamples ? 0.0 : opts.distSagR * collarFit,
        zOff: 0.0,
        vUv: vBot,
      })
    }
  } else {
    // Smoothly beveled flat sole closure when used directly above plantar pad
    rings.push({
      y: -opts.segLen,
      latR: 0.0,
      sagR: 0.0,
      zOff: 0.0,
      vUv: vBot,
    })
  }

  const ringCols = radialSegments + 1
  const totalRings = rings.length
  const positions = new Float32Array(totalRings * ringCols * 3)
  const uvs = new Float32Array(totalRings * ringCols * 2)
  const indices: number[] = []

  for (let r = 0; r < totalRings; r++) {
    const spec = rings[r]
    const shaftWindow =
      spec.y <= 0 && spec.y >= -opts.segLen
        ? Math.sin((Math.abs(spec.y) / Math.max(1e-5, opts.segLen)) * Math.PI)
        : 0.0
    for (let j = 0; j < ringCols; j++) {
      const uUv = j / radialSegments
      const phi = j === radialSegments ? 0.0 : uUv * FAUNA_TWO_PI
      const cosP = Math.cos(phi)
      const sinP = Math.sin(phi)
      // Optional soft spitz rear-thigh feathering (`sinP < 0` is posterior `-Z`)
      const rearFeather =
        featherAmp > 0 && sinP < 0
          ? 1.0 + featherAmp * (-sinP) * shaftWindow * (0.7 + 0.3 * Math.cos(phi * 5.0))
          : 1.0

      const idx = r * ringCols + j
      positions[idx * 3 + 0] = cosP * spec.latR
      positions[idx * 3 + 1] = spec.y
      positions[idx * 3 + 2] = sinP * spec.sagR * rearFeather + spec.zOff
      uvs[idx * 2 + 0] = uUv
      uvs[idx * 2 + 1] = spec.vUv
    }
  }

  for (let r = 0; r < totalRings - 1; r++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = r * ringCols + j
      const b = r * ringCols + j + 1
      const c = (r + 1) * ringCols + j
      const d = (r + 1) * ringCols + j + 1
      // Outward CCW winding (`(b - a) x (c - a)` = `(+Z) x (-Y) = +X` outward!)
      indices.push(a, b, c, b, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  applySoftAxialNormals(geo, 'y', 0.24)

  if (opts.isFlankRoot && opts.flankSideSign !== undefined) {
    const posAttr = geo.attributes.position as THREE.BufferAttribute
    const normAttr = geo.attributes.normal as THREE.BufferAttribute
    const cx = -opts.flankSideSign * opts.proxLatR * 0.85
    const cy = opts.segLen * 0.12
    for (let i = 0; i < posAttr.count; i++) {
      const py = posAttr.getY(i)
      if (py > -opts.segLen * 0.42) {
        const tBlend = Math.min(1.0, (py + opts.segLen * 0.42) / (opts.segLen * 0.55))
        const w = 0.48 * tBlend * tBlend * (3.0 - 2.0 * tBlend)
        const dx = posAttr.getX(i) - cx
        const dy = py - cy
        const dz = posAttr.getZ(i)
        const dLen = Math.hypot(dx, dy, dz) || 1.0
        const nx = normAttr.getX(i) * (1.0 - w) + (dx / dLen) * w
        const ny = normAttr.getY(i) * (1.0 - w) + (dy / dLen) * w
        const nz = normAttr.getZ(i) * (1.0 - w) + (dz / dLen) * w
        const nLen = Math.hypot(nx, ny, nz) || 1.0
        normAttr.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
      }
    }
    normAttr.needsUpdate = true
  }

  return geo
}

export interface SpineSegmentSculptParams {
  /** Full master torso length (meters) for continuous `[0..1]` UV & silhouette evaluation */
  masterLengthZ: number
  /** Normalized `[tStart, tEnd]` interval in `[0..1]` (`0` = rear croup, `1` = front brisket) */
  tStart: number
  tEnd: number
  /** Master Z coordinate (`[-masterLengthZ/2 .. +masterLengthZ/2]`) where this pivot sits */
  pivotMasterZ: number
  /** Concentric shell bias (`1.000`, `1.003`, `1.018`) eliminating breathing Z-fighting */
  shellScale?: number
  profileRadii: readonly [number, number][]
  widthAspectX: number
  dorsalAspectY: number
  ventralAspectY: number
  shoulderHumpHeight: number
  shoulderHumpT: number
  hipRidgeHeight: number
  sacralCrestHeight?: number
  radialSegments?: number
  axialSamples?: number
}

function deformSpinePoint(
  rawX: number,
  rawY: number,
  t: number,
  p: SpineSegmentSculptParams,
  maxRefY: number,
  out: THREE.Vector3,
): void {
  const barrelBell = Math.sin(Math.pow(t, 0.88) * Math.PI)
  const x = rawX * p.widthAspectX * (0.82 + 0.24 * barrelBell)
  const sacralCrest = p.sacralCrestHeight ?? 0

  const bellySag = Math.exp(-Math.pow((t - 0.54) / 0.28, 2))
  const groinTuck = 1.0 - 0.16 * Math.exp(-Math.pow((t - 0.22) / 0.12, 2))
  const ventralScale = p.ventralAspectY * (0.78 + 0.33 * bellySag) * groinTuck

  // Smooth C^2 blend between ventral and dorsal aspect across `rawY = 0` (zero step or seam tear!)
  const softSign01 = 0.5 + 0.5 * Math.tanh(rawY / Math.max(0.015, maxRefY * 0.18))
  let y = rawY * (ventralScale + (p.dorsalAspectY - ventralScale) * softSign01)

  if (rawY > 0) {
    const humpDist = (t - p.shoulderHumpT) / 0.195
    const hump = Math.exp(-humpDist * humpDist) * p.shoulderHumpHeight
    const hipDist = (t - 0.20) / 0.115
    const lateralHip = Math.min(1.0, Math.abs(x) / Math.max(0.045, maxRefY * 0.42))
    const hipRidge =
      Math.exp(-hipDist * hipDist) * p.hipRidgeHeight * (0.35 + 0.78 * lateralHip * lateralHip)
    const centralSpine = Math.max(0, 1.0 - Math.abs(x) / Math.max(0.03, maxRefY * 0.26))
    const sacralDist = (t - 0.15) / 0.145
    const sacral = Math.exp(-sacralDist * sacralDist) * sacralCrest * centralSpine

    // Exact 0 value and 0 derivative at `rawY = 0` so `phi = 0 / 2π` lateral seam is 100% continuous!
    const uDorsal = Math.min(1.0, rawY / Math.max(0.04, maxRefY * 0.58))
    const dorsalWeight = uDorsal * uDorsal * (2.0 - uDorsal)
    y += (hump + hipRidge + sacral) * dorsalWeight
  }

  out.set(x, y, (t - 0.5) * p.masterLengthZ - p.pivotMasterZ)
}

/**
 * Builds one deeply overlapping ball-and-socket spine segment (`pelvis`, `lumbar`, or `thoracic`)
 * sampled at high resolution (`>= 44 radial x 40 axial`) from a true C2 cubic spline master profile:
 *  - Rounded spherical domes at `t = 0` (croup) and `t = 1` (brisket),
 *  - Quintic nested socket glides across interior spine joints,
 *  - Normals evaluated from the continuous master barrel surface + position-welded (`1e-4`) so
 *    adjacent flexing segments shade like one unbroken, velvety Studio Ghibli gouache torso!
 */
export function buildSegmentedAxialSpineGeometry(p: SpineSegmentSculptParams): THREE.BufferGeometry {
  const samples = Math.max(12, Math.min(18, Math.round((p.axialSamples ?? 32) * 0.45)))
  const radialSegs = Math.max(14, Math.min(18, Math.round((p.radialSegments ?? 36) * 0.45)))
  const spanT = Math.max(0.05, p.tEnd - p.tStart)
  const shellScale = p.shellScale ?? 1.0
  const maxRefY = Math.max(0.08, p.masterLengthZ * 0.28)

  const ringCols = radialSegs + 1
  const totalRings = samples + 1
  const positions = new Float32Array(totalRings * ringCols * 3)
  const refPositions = new Float32Array(totalRings * ringCols * 3)
  const uvs = new Float32Array(totalRings * ringCols * 2)
  const indices: number[] = []
  const ptScratch = new THREE.Vector3()
  const masterSpline = compileSmoothC2Spline(p.profileRadii)
  const rAtDomeRear = evalCompiledC2Spline(masterSpline, 0.085)
  const rAtDomeFront = evalCompiledC2Spline(masterSpline, 0.925)

  for (let s = 0; s <= samples; s++) {
    const localU = s / samples
    const t = p.tStart + localU * spanT
    let baseMasterR = evalCompiledC2Spline(masterSpline, t)

    // Smooth spherical end-dome rounding at croup (`t -> 0`) and anterior brisket (`t -> 1`)
    if (t < 0.085) {
      const domeU = t / 0.085
      const sphereCap = Math.sqrt(Math.max(0, 1.0 - (1.0 - domeU) * (1.0 - domeU)))
      baseMasterR = rAtDomeRear * sphereCap
    } else if (t > 0.925) {
      const domeU = (1.0 - t) / 0.075
      const sphereCap = Math.sqrt(Math.max(0, 1.0 - (1.0 - domeU) * (1.0 - domeU)))
      baseMasterR = rAtDomeFront * sphereCap
    }

    let socketFactor = shellScale
    if (p.tStart > 0.001 && localU < 0.22) {
      if (s === 0) {
        socketFactor = 0.0
      } else {
        const q = quinticSmooth01(localU / 0.22)
        // Glide smoothly from nested inner socket (`0.935`) up to `shellScale` without step edges
        socketFactor = 0.935 + (shellScale - 0.935) * q
      }
    }
    if (p.tEnd < 0.999 && localU > 0.78) {
      if (s === samples) {
        socketFactor = 0.0
      } else {
        const q = quinticSmooth01((1.0 - localU) / 0.22)
        socketFactor = Math.min(socketFactor, 0.86 + (shellScale - 0.86) * q)
      }
    }
    if ((p.tStart <= 0.001 && s === 0) || (p.tEnd >= 0.999 && s === samples)) {
      socketFactor = 0.0
    }

    const segR = baseMasterR * socketFactor
    const refR = Math.max(0.001, baseMasterR * shellScale)

    for (let j = 0; j < ringCols; j++) {
      const uCirc = j / radialSegs
      const phi = j === radialSegs ? 0.0 : uCirc * FAUNA_TWO_PI
      const cosP = Math.cos(phi)
      const sinP = Math.sin(phi)
      const idx = s * ringCols + j

      deformSpinePoint(cosP * segR, sinP * segR, t, p, maxRefY, ptScratch)
      positions[idx * 3 + 0] = ptScratch.x
      positions[idx * 3 + 1] = ptScratch.y
      positions[idx * 3 + 2] = ptScratch.z

      const vCoord = Math.max(0.02, Math.min(0.98, 0.5 + (ptScratch.y / (maxRefY * 1.35)) * 0.5))
      uvs[idx * 2 + 0] = t
      uvs[idx * 2 + 1] = vCoord

      // Reference continuous master barrel point (prevents socket taper from tilting flank normals!)
      deformSpinePoint(cosP * refR, sinP * refR, t, p, maxRefY, ptScratch)
      refPositions[idx * 3 + 0] = ptScratch.x
      refPositions[idx * 3 + 1] = ptScratch.y
      refPositions[idx * 3 + 2] = ptScratch.z
    }
  }

  for (let s = 0; s < samples; s++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = s * ringCols + j
      const b = s * ringCols + j + 1
      const c = (s + 1) * ringCols + j
      const d = (s + 1) * ringCols + j + 1
      indices.push(a, b, d, a, d, c)
    }
  }

  // Compute smooth normals on the continuous un-tapered reference barrel first, then transfer & weld!
  const refGeo = new THREE.BufferGeometry()
  refGeo.setAttribute('position', new THREE.BufferAttribute(refPositions, 3))
  refGeo.setIndex(indices)
  applySoftAxialNormals(refGeo, 'z', 0.24)
  const refNorm = refGeo.attributes.normal as THREE.BufferAttribute

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()

  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let s = 0; s <= samples; s++) {
    const localU = s / samples
    const t = p.tStart + localU * spanT
    const isOuterEndPole =
      (p.tStart <= 0.001 && s <= 2) || (p.tEnd >= 0.999 && s >= samples - 2)
    if (isOuterEndPole || (t > 0.015 && t < 0.985)) {
      for (let j = 0; j < ringCols; j++) {
        const idx = s * ringCols + j
        norm.setXYZ(idx, refNorm.getX(idx), refNorm.getY(idx), refNorm.getZ(idx))
      }
    }
  }
  refGeo.dispose()

  return weldSmoothNormals(geo, 1e-4)
}

/**
 * Builds a closed, smoothly rounded & tapered curved tube along a `CatmullRomCurve3` with
 * spherical end-domes, optional oval cross-section (`ovalAspectY`), optional 3D transverse
 * growth-ring ridges (`ringRidgeAmp`, `ringRidgeCount`), and 100% seam-welded smooth normals!
 */
export function buildTaperedCurveTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  baseRadius: number,
  tipRadius: number,
  radialSegments = 20,
  ovalAspectY = 1.0,
  ringRidgeAmp = 0.0,
  ringRidgeCount = 18,
): THREE.BufferGeometry {
  const safeTubular = Math.max(6, Math.min(14, tubularSegments))
  const safeRadial = Math.max(6, Math.min(10, radialSegments))
  const frames = curve.computeFrenetFrames(safeTubular, false)
  const ringCols = safeRadial + 1
  const capSteps = 2
  const totalRings = safeTubular + 1 + 2 * capSteps
  const positions = new Float32Array(totalRings * ringCols * 3)
  const uvs = new Float32Array(totalRings * ringCols * 2)
  const indices: number[] = []
  const tangScratch = new THREE.Vector3()

  for (let r = 0; r < totalRings; r++) {
    let u = 0
    let segIdx = 0
    let capScale = 1.0
    let axialShift = 0.0

    if (r < capSteps) {
      // Smooth spherical start dome (`r = 0` pole -> `r = capSteps` equator)
      u = 0
      segIdx = 0
      const theta = (r / capSteps) * Math.PI * 0.5
      capScale = r === 0 ? 0.0 : Math.sin(theta)
      axialShift = -baseRadius * 0.85 * Math.cos(theta)
    } else if (r > safeTubular + capSteps) {
      // Smooth spherical tip dome
      u = 1
      segIdx = safeTubular
      const k = r - (safeTubular + capSteps)
      const theta = (k / capSteps) * Math.PI * 0.5
      capScale = k === capSteps ? 0.0 : Math.cos(theta)
      axialShift = tipRadius * 0.85 * Math.sin(theta)
    } else {
      segIdx = r - capSteps
      u = segIdx / safeTubular
    }

    curve.getPointAt(u, _scratchCurvePt)
    tangScratch.copy(frames.tangents[segIdx]).multiplyScalar(axialShift)
    _scratchCurvePt.add(tangScratch)

    let radiusProfile = baseRadius + (tipRadius - baseRadius) * Math.pow(u, 0.82)
    if (ringRidgeAmp > 0 && u > 0.02 && u < 0.84) {
      const fade = (1.0 - u / 0.84) * Math.min(1.0, u / 0.08)
      radiusProfile *= 1.0 + ringRidgeAmp * fade * Math.sin(u * ringRidgeCount * FAUNA_TWO_PI)
    }
    const rad = radiusProfile * capScale
    const N = frames.normals[segIdx]
    const B = frames.binormals[segIdx]

    for (let j = 0; j < ringCols; j++) {
      const v = j / safeRadial
      const phi = j === safeRadial ? 0.0 : v * FAUNA_TWO_PI
      const cosP = Math.cos(phi)
      const sinP = Math.sin(phi) * ovalAspectY
      _scratchRingNorm.set(
        N.x * cosP + B.x * sinP,
        N.y * cosP + B.y * sinP,
        N.z * cosP + B.z * sinP,
      )
      const idx = r * ringCols + j
      positions[idx * 3 + 0] = _scratchCurvePt.x + _scratchRingNorm.x * rad
      positions[idx * 3 + 1] = _scratchCurvePt.y + _scratchRingNorm.y * rad
      positions[idx * 3 + 2] = _scratchCurvePt.z + _scratchRingNorm.z * rad
      uvs[idx * 2 + 0] = u
      uvs[idx * 2 + 1] = v
    }
  }

  for (let r = 0; r < totalRings - 1; r++) {
    for (let j = 0; j < safeRadial; j++) {
      const a = r * ringCols + j
      const b = r * ringCols + j + 1
      const c = (r + 1) * ringCols + j
      const d = (r + 1) * ringCols + j + 1
      indices.push(a, b, d, a, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return weldSmoothNormals(geo, 1e-4)
}

/**
 * Builds a unified, continuous, softly fluted Studio Ghibli spitz lion-mane collar & chest-apron
 * geometry (`48 radial x 32 axial`) — completely replacing multi-sphere "bunch-of-grapes" clusters!
 */
function buildSculptedSpitzManeAndBibGeometry(baseRad: number): THREE.BufferGeometry {
  const axialSegs = 12
  const radialSegs = 18
  const ringCols = radialSegs + 1
  const totalRings = axialSegs + 1
  const positions = new Float32Array(totalRings * ringCols * 3)
  const uvs = new Float32Array(totalRings * ringCols * 2)
  const indices: number[] = []

  const zStart = -baseRad * 0.92
  const zEnd = baseRad * 0.72

  for (let s = 0; s <= axialSegs; s++) {
    const u = s / axialSegs // 0 = shoulder tuck, 0.55 = full lion ruff + chest apron, 1 = cheek/throat collar
    const zBase = zStart + (zEnd - zStart) * u
    const maneBell = Math.sin(Math.pow(u, 0.82) * Math.PI)
    const endCap =
      s === 0 || s === axialSegs
        ? 0.0
        : u < 0.14
          ? Math.sqrt(Math.max(0, 1.0 - Math.pow(1.0 - u / 0.14, 2)))
          : u > 0.86
            ? Math.sqrt(Math.max(0, 1.0 - Math.pow((u - 0.86) / 0.14, 2)))
            : 1.0

    const baseCollarR = baseRad * (0.78 + 0.44 * maneBell) * endCap
    const centerLiftY = baseRad * (0.04 + 0.22 * u)

    for (let j = 0; j < ringCols; j++) {
      const uCirc = j / radialSegs
      const phi = j === radialSegs ? 0.0 : uCirc * FAUNA_TWO_PI
      const cosP = Math.cos(phi)
      const sinP = Math.sin(phi) // +1 dorsal nape, -1 ventral chest bib

      // Ultra-soft 2.6% sinusoidal fur-lock fluting (zero ball lumps!)
      const softFlute = 1.0 + 0.026 * Math.cos(phi * 7.0) * maneBell * maneBell
      // Plush lateral cheek/shoulder mane flare + draped pear-shaped ventral chest bib
      const lateralFlare = 1.0 + 0.12 * Math.abs(cosP) * maneBell
      const bibDropWeight = Math.max(0, -sinP)
      const bibApron = Math.pow(bibDropWeight, 1.35) * maneBell

      const x = cosP * baseCollarR * lateralFlare * softFlute * (1.0 - 0.08 * bibApron)
      const y =
        centerLiftY +
        sinP * baseCollarR * 0.94 * softFlute -
        baseRad * 0.36 * bibApron
      const z = zBase + baseRad * 0.26 * bibApron - baseRad * 0.08 * Math.max(0, sinP) * maneBell

      const idx = s * ringCols + j
      positions[idx * 3 + 0] = x
      positions[idx * 3 + 1] = y
      positions[idx * 3 + 2] = z

      // Map dorsal/lateral (`sinP > -0.25`) to rich ruff fur (`v > 0.45`) and ventral bib (`sinP -> -1`) to cream (`v -> 0.04`)
      const vUv = Math.max(0.03, Math.min(0.97, 0.48 + sinP * 0.46))
      uvs[idx * 2 + 0] = uCirc
      uvs[idx * 2 + 1] = vUv
    }
  }

  for (let s = 0; s < axialSegs; s++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = s * ringCols + j
      const b = s * ringCols + j + 1
      const c = (s + 1) * ringCols + j
      const d = (s + 1) * ringCols + j + 1
      indices.push(a, b, d, a, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return applySoftSphericalNormals(geo, 0, -baseRad * 0.05, -baseRad * 0.15, 0.68)
}

/**
 * Builds a continuous, silky plumed spitz tail segment (`32 radial x 20 tubular`) with rounded
 * rotation-invariant joint sockets and subtle longitudinal feather-lock fluting (zero bead spheres!).
 */
function buildPlumedSpitzTailSegmentGeometry(
  curve: THREE.CatmullRomCurve3,
  globalU0: number,
  globalU1: number,
  maxPlumeRadius: number,
): THREE.BufferGeometry {
  const tubSegs = 8
  const radSegs = 12
  const frames = curve.computeFrenetFrames(tubSegs, false)
  const ringCols = radSegs + 1
  const capSteps = 2
  const totalRings = tubSegs + 1 + 2 * capSteps
  const positions = new Float32Array(totalRings * ringCols * 3)
  const uvs = new Float32Array(totalRings * ringCols * 2)
  const indices: number[] = []
  const tangScratch = new THREE.Vector3()

  const evalPlumeR = (gu: number): number => {
    // Smooth fox/spitz plume silhouette from root (0.0) -> lush mid-arch (0.46) -> soft brush tip (1.0)
    const rootR = maxPlumeRadius * 0.64
    if (gu >= 0.999) return 0.004
    const plumeBell = Math.sin(Math.pow(gu, 0.68) * Math.PI)
    const tipTaper = gu > 0.72 ? Math.cos(((gu - 0.72) / 0.28) * Math.PI * 0.48) : 1.0
    return (rootR + (maxPlumeRadius - rootR) * plumeBell) * tipTaper
  }

  const rStart = evalPlumeR(globalU0)
  const rEnd = evalPlumeR(globalU1)

  for (let r = 0; r < totalRings; r++) {
    let localU = 0
    let segIdx = 0
    let capScale = 1.0
    let axialShift = 0.0

    if (r < capSteps) {
      localU = 0
      segIdx = 0
      const theta = (r / capSteps) * Math.PI * 0.5
      capScale = r === 0 ? 0.0 : Math.sin(theta) * (0.985 + 0.015 * Math.sin(theta) * Math.sin(theta))
      axialShift = -rStart * 0.96 * Math.cos(theta)
    } else if (r > tubSegs + capSteps) {
      localU = 1
      segIdx = tubSegs
      const k = r - (tubSegs + capSteps)
      const theta = (k / capSteps) * Math.PI * 0.5
      capScale =
        k === capSteps ? 0.0 : Math.cos(theta) * (0.982 + 0.018 * Math.cos(theta) * Math.cos(theta))
      axialShift = rEnd * 0.96 * Math.sin(theta)
    } else {
      segIdx = r - capSteps
      localU = segIdx / tubSegs
    }

    const gu = globalU0 + (globalU1 - globalU0) * localU
    curve.getPointAt(localU, _scratchCurvePt)
    tangScratch.copy(frames.tangents[segIdx]).multiplyScalar(axialShift)
    _scratchCurvePt.add(tangScratch)

    const baseR = evalPlumeR(gu) * capScale
    const fluteFade = Math.sin(localU * Math.PI)
    const N = frames.normals[segIdx]
    const B = frames.binormals[segIdx]

    for (let j = 0; j < ringCols; j++) {
      const vCirc = j / radSegs
      const phi = j === radSegs ? 0.0 : vCirc * FAUNA_TWO_PI
      const flute = 1.0 + 0.025 * Math.cos(phi * 6.0) * fluteFade
      const cosP = Math.cos(phi) * 0.94 * flute
      const sinP = Math.sin(phi) * 1.12 * flute
      _scratchRingNorm.set(
        N.x * cosP + B.x * sinP,
        N.y * cosP + B.y * sinP,
        N.z * cosP + B.z * sinP,
      )
      const idx = r * ringCols + j
      positions[idx * 3 + 0] = _scratchCurvePt.x + _scratchRingNorm.x * baseR
      positions[idx * 3 + 1] = _scratchCurvePt.y + _scratchRingNorm.y * baseR
      positions[idx * 3 + 2] = _scratchCurvePt.z + _scratchRingNorm.z * baseR
      uvs[idx * 2 + 0] = gu
      // Map inner/ventral underside of curled plume slightly toward warm cream (`v ~ 0.24..0.92`)
      uvs[idx * 2 + 1] = Math.max(0.18, Math.min(0.95, 0.60 + 0.34 * Math.cos(phi)))
    }
  }

  for (let r = 0; r < totalRings - 1; r++) {
    for (let j = 0; j < radSegs; j++) {
      const a = r * ringCols + j
      const b = r * ringCols + j + 1
      const c = (r + 1) * ringCols + j
      const d = (r + 1) * ringCols + j + 1
      indices.push(a, b, d, a, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return applySoftSphericalNormals(geo, 0, 0.04, 0, 0.42)
}

/**
 * Builds a unified, velvety Studio Ghibli foliage pillow cloud (`36x24` welded + upward gouache normal transfer)
 * replacing faceted low-poly `IcosahedronGeometry` canopy blocks.
 */
function buildGhibliFoliageCloudGeometry(radius: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 14, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const r = Math.hypot(x, y, z) || 1.0
    const nx = x / r
    const ny = y / r
    const nz = z / r
    const phi = Math.atan2(nz, nx)
    // Gentle organic leaf-billow undulation (C^infinity smooth harmonics, zero sharp facets)
    const billow =
      1.0 +
      0.065 * Math.cos(phi * 5.0) * (1.0 - ny * ny) +
      0.045 * Math.sin(ny * Math.PI * 2.0)
    // Flatter shaded underside, fuller sunlit dome top
    const domeY = ny < 0 ? y * 0.72 : y * 0.96
    pos.setXYZ(i, x * billow, domeY * billow, z * billow)
  }
  pos.needsUpdate = true
  return applySoftSphericalNormals(geo, 0, -radius * 0.35, 0, 0.78)
}

// ============================================================================
// 5. Species 1 Sculptor: Tày Water Buffalo (`Trâu bản`), Calf & Perched Egret
// ============================================================================

function buildClovenHoofWithCoronaryAndDewclaws(
  tracker: FaunaResourceTracker,
  fetlockLatR: number,
  fetlockSagR: number,
  hoofRadius: number,
  hoofHeight: number,
  hoofMat: THREE.MeshStandardMaterial,
  coronaryMat: THREE.MeshStandardMaterial,
  limbContMat: THREE.MeshStandardMaterial,
  fetlockPasternPivot: THREE.Group,
): THREE.Group {
  // Smooth continuous pastern collar (`1.000x` exact match to cannon distal, terminating cleanly inside coronary band!)
  const pasternMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildSeamlessLimbSegmentGeometry({
        segLen: hoofHeight * 0.48,
        proxLatR: fetlockLatR,
        proxSagR: fetlockSagR,
        distLatR: hoofRadius * 0.66,
        distSagR: hoofRadius * 0.72,
        includeDistalSocket: false,
        muscleBulge: 0.02,
        vTop: 0.14,
        vBot: 0.02,
        radialSegments: 26,
        shaftSamples: 12,
      }),
    ),
    limbContMat,
  )
  pasternMesh.castShadow = true
  fetlockPasternPivot.add(pasternMesh)

  // Smoothly rounded rear dewclaws (`móng đeo / móng huyền`, 18 radial segments, tucked behind fetlock)
  const dewclawGeo = trackFaunaGeo(
    tracker,
    buildSmoothC2LatheGeometry(
      [
        [0.0, 0.0],
        [hoofHeight * 0.06, hoofRadius * 0.16],
        [hoofHeight * 0.24, hoofRadius * 0.12],
        [hoofHeight * 0.42, 0.0],
      ],
      14,
      18,
    ),
  )
  dewclawGeo.rotateX(-Math.PI * 0.74)
  for (const side of [-1, 1]) {
    const dewclaw = new THREE.Mesh(dewclawGeo, hoofMat)
    dewclaw.position.set(side * fetlockLatR * 0.56, -hoofHeight * 0.20, -fetlockSagR * 0.72)
    dewclaw.castShadow = true
    fetlockPasternPivot.add(dewclaw)
  }

  // `hoofMesh` sits at `(0, -hoofHeight, 0)` so its origin AND plantar sole sit flush at `y = 0.000m`!
  const hoofGroup = new THREE.Group()
  hoofGroup.name = 'clovenHoofMesh'
  hoofGroup.position.set(0, -hoofHeight, 0)

  const wallH = hoofHeight * 0.66
  // Smoothly beveled cloven hoof toe (`y = 0.000m` flat plantar sole -> rounded dorsal keratin wall)
  const toeGeo = trackFaunaGeo(
    tracker,
    buildSmoothC2LatheGeometry(
      [
        [0.0, hoofRadius * 0.42],
        [wallH * 0.14, hoofRadius * 0.46],
        [wallH * 0.52, hoofRadius * 0.41],
        [wallH * 0.88, hoofRadius * 0.34],
        [wallH * 1.04, 0.0],
      ],
      16,
      24,
      true,
    ),
  )
  for (const side of [-1, 1]) {
    const toe = new THREE.Mesh(toeGeo, hoofMat)
    toe.position.set(side * hoofRadius * 0.39, 0.0, hoofRadius * 0.13)
    toe.scale.set(0.84, 1.0, 1.24)
    toe.castShadow = true
    toe.receiveShadow = true
    hoofGroup.add(toe)
  }

  // Smooth rounded coronary band (`vành móng`) seamlessly crowning the cloven toes
  const coronaryGeo = trackFaunaGeo(
    tracker,
    buildSmoothC2LatheGeometry(
      [
        [wallH * 0.62, 0.0],
        [wallH * 0.72, hoofRadius * 0.78],
        [wallH * 0.90, hoofRadius * 0.75],
        [wallH * 1.08, hoofRadius * 0.66],
        [wallH * 1.18, 0.0],
      ],
      14,
      26,
    ),
  )
  const coronaryBand = new THREE.Mesh(coronaryGeo, coronaryMat)
  coronaryBand.position.set(0, 0, hoofRadius * 0.07)
  coronaryBand.scale.set(0.96, 1.0, 1.08)
  coronaryBand.castShadow = true
  hoofGroup.add(coronaryBand)

  fetlockPasternPivot.add(hoofGroup)
  return hoofGroup
}

export interface SculptWaterBuffaloParams {
  isCalf: boolean
  withPerchedEgret: boolean
  dioramaScale: number
  seed: number
  sharedUniforms?: GhibliShaderUniforms
}

export function sculptWaterBuffaloStudioRig(p: SculptWaterBuffaloParams): WaterBuffaloSculptBuild {
  const tracker = createFaunaTracker(p.sharedUniforms)
  const isCalf = p.isCalf
  const hideVariant: WaterBuffaloHideVariant = isCalf ? 'taupe_calf' : 'slate_adult'

  const hideTex = getWaterBuffaloHideTexture(hideVariant)
  const limbTex = getWaterBuffaloLimbTexture(hideVariant)
  const hideMat = makeFaunaGouacheMat(tracker, '#ffffff', isCalf ? 0.89 : 0.84, {
    map: hideTex,
    brushScale: 1.35,
    brushStrength: 0.042,
  })
  const limbContMat = makeFaunaGouacheMat(tracker, '#ffffff', isCalf ? 0.88 : 0.85, {
    map: limbTex,
    brushScale: 1.35,
    brushStrength: 0.038,
  })
  const limbLowerMat = makeFaunaGouacheMat(tracker, isCalf ? '#5b544d' : '#363940', 0.86)
  const coronaryMat = makeFaunaGouacheMat(tracker, isCalf ? '#615952' : '#43464d', 0.85)
  const hoofMat = makeFaunaGouacheMat(tracker, '#292b30', 0.78)
  const muzzleMat = makeFaunaGouacheMat(tracker, '#2f3238', 0.75)
  const muzzleSheenMat = makeFaunaGouacheMat(tracker, '#4c515b', 0.74)
  const tongueMat = makeFaunaGouacheMat(tracker, '#9d6a6c', 0.80)
  const innerEarMat = makeFaunaGouacheMat(tracker, isCalf ? '#dbd0c3' : '#a69c93', 0.88)
  const chevronMat = makeFaunaGouacheMat(tracker, isCalf ? '#e5ddd0' : '#dad1c2', 0.86)
  const hairTuftMat = makeFaunaGouacheMat(tracker, isCalf ? '#3d3834' : '#2a2828', 0.91)
  const eyelidMat = makeFaunaGouacheMat(tracker, isCalf ? '#6f675f' : '#373a40', 0.84)
  const eyeDarkMat = makeFaunaGouacheMat(tracker, '#211a16', 0.74)
  const eyeCatchMat = makeFaunaGouacheMat(tracker, '#fcf9f0', 0.74)
  const hornMat = makeFaunaGouacheMat(tracker, isCalf ? '#5c564f' : '#ffffff', 0.78, {
    map: isCalf ? null : getHornkeratinRingTexture(),
  })

  const root = new THREE.Group()
  root.name = isCalf ? 'NgheConWaterBuffaloCalf' : 'TrauBanWaterBuffaloAdult'
  root.scale.setScalar(p.dioramaScale)

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'bodyGroup'
  root.add(bodyGroup)

  const spineY = isCalf ? 0.68 : 0.95
  const torsoLen = isCalf ? 1.00 : 1.66
  const baseRad = isCalf ? 0.215 : 0.365

  const masterProfile: readonly [number, number][] = [
    [0.0, baseRad * 0.18],
    [0.09, baseRad * 0.72],
    [0.22, baseRad * 0.95],
    [0.44, baseRad * 1.05],
    [0.64, baseRad * 1.03],
    [0.80, baseRad * 0.94],
    [0.92, baseRad * 0.68],
    [1.0, baseRad * 0.22],
  ]

  const zPelvis = -torsoLen * 0.27
  const zLumbar = -torsoLen * 0.02
  const zThoracic = torsoLen * 0.24

  // 3-Segment Flexing Spine (`pelvisGroup -> lumbarGroup -> thoracicGroup`, 44 radial x 40 axial!)
  const pelvisGroup = new THREE.Group()
  pelvisGroup.name = 'pelvisGroup'
  pelvisGroup.position.set(0, spineY, zPelvis)
  bodyGroup.add(pelvisGroup)

  const lumbarGroup = new THREE.Group()
  lumbarGroup.name = 'lumbarGroup'
  lumbarGroup.position.set(0, 0, zLumbar - zPelvis)
  pelvisGroup.add(lumbarGroup)

  const thoracicGroup = new THREE.Group()
  thoracicGroup.name = 'thoracicGroup'
  thoracicGroup.position.set(0, 0, zThoracic - zLumbar)
  lumbarGroup.add(thoracicGroup)

  const commonSpineCfg = {
    masterLengthZ: torsoLen,
    profileRadii: masterProfile,
    widthAspectX: isCalf ? 0.96 : 1.08,
    dorsalAspectY: isCalf ? 0.95 : 0.99,
    ventralAspectY: isCalf ? 0.98 : 1.09,
    shoulderHumpHeight: isCalf ? 0.044 : 0.090,
    shoulderHumpT: 0.76,
    hipRidgeHeight: isCalf ? 0.026 : 0.072,
    sacralCrestHeight: isCalf ? 0.015 : 0.038,
    radialSegments: 44,
    axialSamples: 40,
  }

  const pelvisMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildSegmentedAxialSpineGeometry({
        ...commonSpineCfg,
        tStart: 0.0,
        tEnd: 0.45,
        pivotMasterZ: zPelvis,
        shellScale: 1.0,
      }),
    ),
    hideMat,
  )
  pelvisMesh.name = 'pelvisCroupTorso'
  pelvisMesh.castShadow = true
  pelvisMesh.receiveShadow = true
  pelvisGroup.add(pelvisMesh)

  const lumbarMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildSegmentedAxialSpineGeometry({
        ...commonSpineCfg,
        tStart: 0.28,
        tEnd: 0.75,
        pivotMasterZ: zLumbar,
        shellScale: 1.003,
      }),
    ),
    hideMat,
  )
  lumbarMesh.name = 'lumbarBarrelTorso'
  lumbarMesh.castShadow = true
  lumbarMesh.receiveShadow = true
  lumbarGroup.add(lumbarMesh)

  const thoracicMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildSegmentedAxialSpineGeometry({
        ...commonSpineCfg,
        tStart: 0.58,
        tEnd: 1.0,
        pivotMasterZ: zThoracic,
        shellScale: 1.018,
      }),
    ),
    hideMat,
  )
  thoracicMesh.name = 'contouredBarrelTorso'
  thoracicMesh.castShadow = true
  thoracicMesh.receiveShadow = true
  thoracicGroup.add(thoracicMesh)

  // 2-Segment Articulated Cervical Neck (`cervicalBasePivot -> cervicalUpperPivot`) + Smooth Dewlap
  const cervicalBasePivot = new THREE.Group()
  cervicalBasePivot.name = 'neckPivot'
  cervicalBasePivot.position.set(0, isCalf ? 0.028 : -0.014, torsoLen * 0.415 - zThoracic)
  thoracicGroup.add(cervicalBasePivot)

  const totalNeckLen = isCalf ? 0.27 : 0.45
  const neckBaseLen = totalNeckLen * 0.54
  const neckUpperLen = totalNeckLen * 0.46

  const buildBuffaloNeckSection = (
    rProx: number,
    rDist: number,
    secLen: number,
    uStart: number,
    uEnd: number,
  ): THREE.BufferGeometry => {
    const geo = buildSmoothC2LatheGeometry(
      [
        [-rProx * 0.90, 0.0],
        [-rProx * 0.45, rProx * 0.96],
        [0.0, rProx],
        [secLen * 0.52, (rProx + rDist) * 0.51],
        [secLen, rDist],
        [secLen + rDist * 0.45, rDist * 0.95],
        [secLen + rDist * 0.90, 0.0],
      ],
      24,
      32,
    )
    geo.rotateX(Math.PI * 0.44)
    // Align UVs with anterior neck hide region (`u = 0.86..0.98`, `v = 0.22..0.82`) so hide color matches chest!
    const pos = geo.attributes.position as THREE.BufferAttribute
    const uv = geo.attributes.uv as THREE.BufferAttribute
    const maxY = Math.max(0.05, rProx * 1.15)
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i)
      const y = pos.getY(i)
      const prog = Math.max(0, Math.min(1, z / Math.max(0.05, secLen)))
      const uVal = uStart + (uEnd - uStart) * prog
      const vVal = Math.max(0.18, Math.min(0.88, 0.52 + (y / (maxY * 2.1)) * 0.5))
      uv.setXY(i, uVal, vVal)
    }
    uv.needsUpdate = true
    return applySoftAxialNormals(geo, 'z', 0.22)
  }

  const neckMidR = baseRad * 0.50
  const neckTopR = baseRad * 0.39

  const neckBaseMesh = new THREE.Mesh(
    trackFaunaGeo(tracker, buildBuffaloNeckSection(baseRad * 0.62, neckMidR, neckBaseLen, 0.85, 0.92)),
    hideMat,
  )
  neckBaseMesh.scale.set(0.86, 1.06, 1.0)
  neckBaseMesh.castShadow = true
  neckBaseMesh.receiveShadow = true
  cervicalBasePivot.add(neckBaseMesh)

  const cervicalUpperPivot = new THREE.Group()
  cervicalUpperPivot.name = 'cervicalUpperPivot'
  cervicalUpperPivot.position.set(0, neckBaseLen * 0.18, neckBaseLen * 0.92)
  cervicalBasePivot.add(cervicalUpperPivot)

  const neckUpperMesh = new THREE.Mesh(
    trackFaunaGeo(tracker, buildBuffaloNeckSection(neckMidR, neckTopR, neckUpperLen, 0.91, 0.97)),
    hideMat,
  )
  neckUpperMesh.scale.set(0.85, 1.05, 1.0)
  neckUpperMesh.castShadow = true
  neckUpperMesh.receiveShadow = true
  cervicalUpperPivot.add(neckUpperMesh)

  // Sculpted pendulous bovine dewlap fold (`yếm cổ`) draping smoothly beneath neck
  const dewlapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -baseRad * 0.40, -0.02),
    new THREE.Vector3(0, -baseRad * 0.49, neckBaseLen * 0.56),
    new THREE.Vector3(0, -baseRad * 0.35, neckBaseLen * 1.18),
  ])
  const dewlapGeo = buildTaperedCurveTubeGeometry(dewlapCurve, 18, baseRad * 0.16, baseRad * 0.075, 22, 1.48)
  const dewUv = dewlapGeo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < dewUv.count; i++) {
    dewUv.setXY(i, 0.88 + dewUv.getX(i) * 0.08, 0.28)
  }
  dewUv.needsUpdate = true
  const dewlapMesh = new THREE.Mesh(trackFaunaGeo(tracker, dewlapGeo), hideMat)
  dewlapMesh.scale.set(0.44, 1.0, 1.0)
  dewlapMesh.castShadow = true
  cervicalBasePivot.add(dewlapMesh)

  // Double Pale Tày Throat Chevrons (`vòng cổ khoang trắng`) embedded seamlessly into ventral neck
  const buildConformingNeckChevron = (
    zAlongNeck: number,
    neckRadiusAtZ: number,
    ventralDropY: number,
    tubeR: number,
    name: string,
  ): void => {
    const chevronGroup = new THREE.Group()
    chevronGroup.name = name
    const latX = neckRadiusAtZ * 0.84
    for (const side of [-1, 1]) {
      const halfCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, ventralDropY, zAlongNeck + 0.012),
        new THREE.Vector3(side * latX * 0.62, ventralDropY * 0.72, zAlongNeck + 0.004),
        new THREE.Vector3(side * latX * 0.96, ventralDropY * 0.18, zAlongNeck - 0.012),
        new THREE.Vector3(side * latX * 0.92, neckRadiusAtZ * 0.22, zAlongNeck - 0.026),
      ])
      const halfMesh = new THREE.Mesh(
        trackFaunaGeo(
          tracker,
          buildTaperedCurveTubeGeometry(halfCurve, 16, tubeR, tubeR * 0.18, 18, 0.68),
        ),
        chevronMat,
      )
      halfMesh.castShadow = true
      chevronGroup.add(halfMesh)
    }
    cervicalBasePivot.add(chevronGroup)
  }
  buildConformingNeckChevron(
    neckBaseLen * 0.22,
    baseRad * 0.56,
    -baseRad * 0.48,
    isCalf ? 0.012 : 0.019,
    'tayThroatChevronLower',
  )
  buildConformingNeckChevron(
    neckBaseLen * 0.62,
    baseRad * 0.51,
    -baseRad * 0.44,
    isCalf ? 0.010 : 0.016,
    'tayThroatChevronUpper',
  )

  // Expressive Studio Ghibli Bovine Head (`headPivot`, 36 radial x 28 axial C2 smooth skull!)
  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, neckUpperLen * 0.15, neckUpperLen * 0.90)
  cervicalUpperPivot.add(headPivot)

  const headScale = isCalf ? 0.68 : 1.0
  const skullGeo = buildSmoothC2LatheGeometry(
    [
      [-0.125 * headScale, 0.0],
      [-0.085 * headScale, 0.132 * headScale],
      [-0.030 * headScale, 0.162 * headScale],
      [0.065 * headScale, 0.168 * headScale],
      [0.195 * headScale, 0.138 * headScale],
      [0.315 * headScale, 0.108 * headScale],
      [0.388 * headScale, 0.086 * headScale],
      [0.418 * headScale, 0.0],
    ],
    28,
    36,
  )
  skullGeo.rotateX(Math.PI * 0.62)
  const skullUv = skullGeo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < skullUv.count; i++) {
    skullUv.setXY(i, 0.25 + skullUv.getY(i) * 0.30, 0.66)
  }
  skullUv.needsUpdate = true
  const skullMesh = new THREE.Mesh(trackFaunaGeo(tracker, skullGeo), hideMat)
  skullMesh.scale.set(0.96, 0.88, 1.0)
  skullMesh.castShadow = true
  skullMesh.receiveShadow = true
  headPivot.add(skullMesh)

  // Smooth soft forehead poll hair cushion (`chỏm lông trán`) between horn bosses
  const pollTuftGeo = trackFaunaGeo(
    tracker,
    applySoftSphericalNormals(makeWeldedSphereGeometry(0.080 * headScale, 26, 18), 0, -0.04, 0, 0.68),
  )
  const pollTuft = new THREE.Mesh(pollTuftGeo, hairTuftMat)
  pollTuft.scale.set(1.26, 0.58, 1.06)
  pollTuft.position.set(0, 0.104 * headScale, 0.014 * headScale)
  headPivot.add(pollTuft)

  // Smooth gouache slate muzzle (`mõm trâu`) + painted moist highlight + flared comma nostrils
  const muzzlePadGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.098 * headScale, 28, 20))
  const muzzlePad = new THREE.Mesh(muzzlePadGeo, muzzleMat)
  muzzlePad.scale.set(1.16, 0.74, 0.82)
  muzzlePad.position.set(0, -0.146 * headScale, 0.358 * headScale)
  muzzlePad.castShadow = true
  headPivot.add(muzzlePad)

  const muzzleHighlight = new THREE.Mesh(
    trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.048 * headScale, 20, 14)),
    muzzleSheenMat,
  )
  muzzleHighlight.scale.set(1.35, 0.42, 0.55)
  muzzleHighlight.position.set(0, -0.118 * headScale, 0.398 * headScale)
  headPivot.add(muzzleHighlight)

  const nostrilRimGeo = trackFaunaGeo(
    tracker,
    weldSmoothNormals(
      new THREE.TorusGeometry(0.022 * headScale, 0.0072 * headScale, 14, 22, Math.PI * 1.35),
      1e-4,
    ),
  )
  const nostrilCavGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.020 * headScale, 18, 14))
  const eyeSphereGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.029 * headScale, 22, 16))
  const catchGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.0095 * headScale, 16, 12))
  const browGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.036 * headScale, 20, 14))
  const eyelidGeo = trackFaunaGeo(
    tracker,
    makeWeldedSphereGeometry(0.0315 * headScale, 20, 14, 0, FAUNA_TWO_PI, 0, Math.PI * 0.52),
  )

  let eyelidL!: THREE.Group
  let eyelidR!: THREE.Group

  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(nostrilCavGeo, eyeDarkMat)
    nostril.scale.set(0.76, 1.16, 0.62)
    nostril.position.set(side * 0.058 * headScale, -0.136 * headScale, 0.412 * headScale)
    nostril.rotation.z = side * -0.36
    headPivot.add(nostril)

    const nostrilRim = new THREE.Mesh(nostrilRimGeo, muzzleSheenMat)
    nostrilRim.position.set(side * 0.060 * headScale, -0.134 * headScale, 0.415 * headScale)
    nostrilRim.rotation.set(0.15, side * 0.42, side * 0.4)
    headPivot.add(nostrilRim)

    const brow = new THREE.Mesh(browGeo, limbContMat)
    brow.scale.set(0.68, 0.48, 1.15)
    brow.position.set(side * 0.124 * headScale, 0.036 * headScale, 0.134 * headScale)
    headPivot.add(brow)

    const eye = new THREE.Mesh(eyeSphereGeo, eyeDarkMat)
    eye.position.set(side * 0.129 * headScale, 0.015 * headScale, 0.136 * headScale)
    headPivot.add(eye)

    const catchlight = new THREE.Mesh(catchGeo, eyeCatchMat)
    catchlight.position.set(side * 0.151 * headScale, 0.025 * headScale, 0.150 * headScale)
    headPivot.add(catchlight)

    const lidPivot = new THREE.Group()
    lidPivot.name = side > 0 ? 'eyelidL' : 'eyelidR'
    lidPivot.position.set(side * 0.129 * headScale, 0.015 * headScale, 0.136 * headScale)
    const lidMesh = new THREE.Mesh(eyelidGeo, eyelidMat)
    lidMesh.rotation.z = side * -0.22
    lidMesh.rotation.x = -0.38
    lidPivot.add(lidMesh)
    headPivot.add(lidPivot)

    if (side > 0) eyelidL = lidPivot
    else eyelidR = lidPivot
  }

  // Articulated Figure-8 Cud-Chewing Lower Jaw (`jawPivot` + `tongueMesh`)
  const jawPivot = new THREE.Group()
  jawPivot.name = 'jawPivot'
  jawPivot.position.set(0, -0.075 * headScale, 0.082 * headScale)
  headPivot.add(jawPivot)

  const jawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.048 * headScale, 0.142 * headScale),
    new THREE.Vector3(0, -0.082 * headScale, 0.278 * headScale),
  ])
  const jawMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildTaperedCurveTubeGeometry(jawCurve, 16, 0.078 * headScale, 0.052 * headScale, 22, 0.68),
    ),
    muzzleMat,
  )
  jawMesh.castShadow = true
  jawPivot.add(jawMesh)

  const tongueMesh = new THREE.Mesh(
    trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.032 * headScale, 18, 14)),
    tongueMat,
  )
  tongueMesh.name = 'tongueMesh'
  tongueMesh.scale.set(0.85, 0.36, 1.65)
  tongueMesh.position.set(0, -0.052 * headScale, 0.215 * headScale)
  jawPivot.add(tongueMesh)

  // Smooth Leaf-Shaped Bovine Ears (`earL` & `earR`, 26 radial segments)
  const buildLeafEar = (sideSign: number, name: string): THREE.Group => {
    const earPivot = new THREE.Group()
    earPivot.name = name
    earPivot.position.set(sideSign * 0.144 * headScale, 0.032 * headScale, 0.005 * headScale)

    const earOuterGeo = trackFaunaGeo(
      tracker,
      buildSmoothC2LatheGeometry(
        [
          [0.0, 0.0],
          [0.012 * headScale, 0.022 * headScale],
          [0.072 * headScale, 0.056 * headScale],
          [0.148 * headScale, 0.060 * headScale],
          [0.212 * headScale, 0.030 * headScale],
          [0.238 * headScale, 0.0],
        ],
        20,
        26,
      ),
    )
    earOuterGeo.rotateZ(sideSign * -Math.PI * 0.48)
    const earOuter = new THREE.Mesh(earOuterGeo, limbContMat)
    earOuter.scale.set(1.0, 0.42, 0.86)
    earOuter.castShadow = true
    earPivot.add(earOuter)

    const earInner = new THREE.Mesh(
      trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.046 * headScale, 20, 14)),
      innerEarMat,
    )
    earInner.scale.set(1.86, 0.24, 0.74)
    earInner.position.set(sideSign * 0.112 * headScale, -0.006 * headScale, 0.020 * headScale)
    earPivot.add(earInner)

    headPivot.add(earPivot)
    return earPivot
  }
  const earL = buildLeafEar(1, 'earL')
  const earR = buildLeafEar(-1, 'earR')

  // Swept 3D-Ribbed Keratin Crescent Horns (`hornGroup`: 24 radial segments + smooth growth rings)
  const hornGroup = new THREE.Group()
  hornGroup.name = 'sweptKeratinCrescentHorns'
  hornGroup.position.set(0, 0.090 * headScale, -0.010 * headScale)
  headPivot.add(hornGroup)

  for (const side of [-1, 1]) {
    if (isCalf) {
      const budCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.068, 0.0, 0.0),
        new THREE.Vector3(side * 0.116, 0.028, -0.036),
        new THREE.Vector3(side * 0.136, 0.056, -0.078),
      ])
      const budGeo = trackFaunaGeo(
        tracker,
        buildTaperedCurveTubeGeometry(budCurve, 18, 0.028, 0.007, 20, 0.86, 0.024, 8),
      )
      const budMesh = new THREE.Mesh(budGeo, hornMat)
      budMesh.name = side > 0 ? 'calfHornBudL' : 'calfHornBudR'
      budMesh.castShadow = true
      hornGroup.add(budMesh)
    } else {
      const crescentCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.096, 0.0, 0.012),
        new THREE.Vector3(side * 0.315, -0.016, -0.042),
        new THREE.Vector3(side * 0.468, 0.036, -0.175),
        new THREE.Vector3(side * 0.436, 0.138, -0.315),
        new THREE.Vector3(side * 0.282, 0.228, -0.356),
      ])
      const hornGeo = trackFaunaGeo(
        tracker,
        buildTaperedCurveTubeGeometry(crescentCurve, 36, 0.060, 0.008, 24, 0.74, 0.036, 20),
      )
      const hornMesh = new THREE.Mesh(hornGeo, hornMat)
      hornMesh.name = side > 0 ? 'crescentHornL' : 'crescentHornR'
      hornMesh.castShadow = true
      hornMesh.receiveShadow = true
      hornGroup.add(hornMesh)
    }
  }

  // 3-Segment Fly-Swishing Tail (`tailBase -> tailMid -> tailTip` + smooth C2 `tailTuft`)
  const tailBase = new THREE.Group()
  tailBase.name = 'tailBase'
  tailBase.position.set(0, isCalf ? 0.062 : 0.095, -torsoLen * 0.455 - zPelvis)
  pelvisGroup.add(tailBase)

  const tLen1 = isCalf ? 0.13 : 0.20
  const tLen2 = isCalf ? 0.13 : 0.20
  const tLen3 = isCalf ? 0.11 : 0.17
  const tr0 = isCalf ? 0.025 : 0.037
  const tr1 = isCalf ? 0.018 : 0.026
  const tr2 = isCalf ? 0.013 : 0.019
  const tr3 = isCalf ? 0.009 : 0.013

  const seg1Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.015, 0.025),
    new THREE.Vector3(0, -tLen1 * 0.48, -0.032),
    new THREE.Vector3(0, -tLen1, -0.045),
  ])
  const tailSeg1Mesh = new THREE.Mesh(
    trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(seg1Curve, 14, tr0, tr1, 20)),
    limbContMat,
  )
  tailSeg1Mesh.castShadow = true
  tailBase.add(tailSeg1Mesh)

  const tailMid = new THREE.Group()
  tailMid.name = 'tailMid'
  tailMid.position.set(0, -tLen1, -0.045)
  tailBase.add(tailMid)

  const seg2Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -tLen2 * 0.5, -0.012),
    new THREE.Vector3(0, -tLen2, -0.016),
  ])
  const tailSeg2Mesh = new THREE.Mesh(
    trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(seg2Curve, 14, tr1, tr2, 20)),
    limbLowerMat,
  )
  tailSeg2Mesh.castShadow = true
  tailMid.add(tailSeg2Mesh)

  const tailTip = new THREE.Group()
  tailTip.name = 'tailTip'
  tailTip.position.set(0, -tLen2, -0.016)
  tailMid.add(tailTip)

  const seg3Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -tLen3, -0.006),
  ])
  const tailSeg3Mesh = new THREE.Mesh(
    trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(seg3Curve, 12, tr2, tr3, 18)),
    limbLowerMat,
  )
  tailTip.add(tailSeg3Mesh)

  const tuftLen = isCalf ? 0.155 : 0.205
  const tuftMaxR = isCalf ? 0.030 : 0.044
  const tailTuft = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      applySoftSphericalNormals(
        buildSmoothC2LatheGeometry(
          [
            [-tuftLen, 0.0],
            [-tuftLen * 0.72, tuftMaxR * 0.68],
            [-tuftLen * 0.34, tuftMaxR],
            [0.0, 0.0],
          ],
          18,
          24,
        ),
        0,
        -tuftLen * 0.45,
        0,
        0.55,
      ),
    ),
    hairTuftMat,
  )
  tailTuft.name = 'tailTuft'
  tailTuft.position.set(0, -tLen3 * 0.82, -0.006)
  tailTuft.castShadow = true
  tailTip.add(tailTuft)

  // 4-Joint Seamless Ungulate Anatomy (Zero external ball-joints, exact 1.000x collar radii!)
  const buildBuffalo4JointLeg = (
    isFront: boolean,
    sideSign: number,
    legName: string,
  ): QuadrupedAnatomicalLeg => {
    const upperLen = isFront ? (isCalf ? 0.20 : 0.26) : isCalf ? 0.21 : 0.28
    const midLen = isFront ? (isCalf ? 0.18 : 0.24) : isCalf ? 0.19 : 0.26
    const metapodialLen = isFront ? (isCalf ? 0.15 : 0.19) : isCalf ? 0.16 : 0.20
    const hoofHeight = isCalf ? 0.054 : 0.070
    const s = isCalf ? 0.62 : 1.0

    const restUpperRotX = isFront ? 0.18 : -0.22
    const restLowerRotX = isFront ? -0.22 : 0.54
    const restHockRotX = isFront ? 0.04 : -0.34
    const restFetlockRotX = -0.08

    const th1 = restUpperRotX
    const th2 = th1 + restLowerRotX
    const th3 = th2 + restHockRotX
    const th4 = th3 + restFetlockRotX

    const restHipY =
      upperLen * Math.cos(th1) +
      midLen * Math.cos(th2) +
      metapodialLen * Math.cos(th3) +
      hoofHeight * Math.cos(th4)

    const xOff = (isFront ? (isCalf ? 0.134 : 0.208) : isCalf ? 0.140 : 0.216) * sideSign
    const zOff = isFront ? torsoLen * 0.33 : -torsoLen * 0.34

    // Exact 1.000x matched collar radii across all 4 limb joints
    const proxLatR = (isFront ? 0.106 : 0.116) * s
    const proxSagR = (isFront ? 0.136 : 0.168) * s
    const elbowStifleLatR = (isFront ? 0.066 : 0.072) * s
    const elbowStifleSagR = (isFront ? 0.076 : 0.086) * s
    const hockCarpusLatR = (isFront ? 0.048 : 0.050) * s
    const hockCarpusSagR = (isFront ? 0.052 : 0.058) * s
    const fetlockLatR = 0.043 * s
    const fetlockSagR = 0.046 * s

    // 1. `upperPivot` (Scapula/Humerus or Hip/Femur)
    const upperPivot = new THREE.Group()
    upperPivot.name = `${legName}_upperPivot`
    upperPivot.position.set(xOff, restHipY, zOff)
    upperPivot.rotation.x = restUpperRotX
    bodyGroup.add(upperPivot)

    const upperMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: upperLen,
          proxLatR,
          proxSagR,
          distLatR: elbowStifleLatR,
          distSagR: elbowStifleSagR,
          isFlankRoot: true,
          flankDomeHeight: (isFront ? 0.115 : 0.130) * s,
          flankSideSign: sideSign,
          muscleBulge: isFront ? 0.10 : 0.13,
          sagittalCurveZ: (isFront ? -0.010 : 0.014) * s,
          vTop: 0.96,
          vBot: 0.62,
          radialSegments: 30,
          shaftSamples: 22,
        }),
      ),
      limbContMat,
    )
    upperMesh.castShadow = true
    upperMesh.receiveShadow = true
    upperPivot.add(upperMesh)

    // 2. `lowerPivot` (Forearm or Muscular Gaskin `crus` — 1.000x matched collar, zero ball!)
    const lowerPivot = new THREE.Group()
    lowerPivot.name = `${legName}_lowerPivot`
    lowerPivot.position.set(0, -upperLen, 0)
    lowerPivot.rotation.x = restLowerRotX
    upperPivot.add(lowerPivot)

    const midMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: midLen,
          proxLatR: elbowStifleLatR,
          proxSagR: elbowStifleSagR,
          distLatR: hockCarpusLatR,
          distSagR: hockCarpusSagR,
          muscleBulge: isFront ? 0.08 : 0.11,
          sagittalCurveZ: (isFront ? 0.004 : -0.011) * s,
          vTop: 0.62,
          vBot: 0.34,
          radialSegments: 28,
          shaftSamples: 20,
        }),
      ),
      limbContMat,
    )
    midMesh.castShadow = true
    midMesh.receiveShadow = true
    lowerPivot.add(midMesh)

    // 3. `hockCarpusPivot` (Cannon `metacarpus` / `metatarsus` — 1.000x matched collar, zero ball!)
    const hockCarpusPivot = new THREE.Group()
    hockCarpusPivot.name = `${legName}_hockCarpusPivot`
    hockCarpusPivot.position.set(0, -midLen, 0)
    hockCarpusPivot.rotation.x = restHockRotX
    lowerPivot.add(hockCarpusPivot)

    const cannonMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: metapodialLen,
          proxLatR: hockCarpusLatR,
          proxSagR: hockCarpusSagR,
          distLatR: fetlockLatR,
          distSagR: fetlockSagR,
          muscleBulge: 0.02,
          sagittalCurveZ: isFront ? 0.0 : -0.004 * s,
          vTop: 0.34,
          vBot: 0.14,
          radialSegments: 26,
          shaftSamples: 18,
        }),
      ),
      limbContMat,
    )
    cannonMesh.castShadow = true
    cannonMesh.receiveShadow = true
    hockCarpusPivot.add(cannonMesh)

    // 4. `fetlockPasternPivot` -> Cloven `hoofMesh` flush at `y = 0.000m` (zero fetlock ball!)
    const fetlockPasternPivot = new THREE.Group()
    fetlockPasternPivot.name = `${legName}_fetlockPasternPivot`
    fetlockPasternPivot.position.set(0, -metapodialLen, 0)
    fetlockPasternPivot.rotation.x = restFetlockRotX
    hockCarpusPivot.add(fetlockPasternPivot)

    const hoofR = isCalf ? 0.044 : 0.064
    const hoofMesh = buildClovenHoofWithCoronaryAndDewclaws(
      tracker,
      fetlockLatR,
      fetlockSagR,
      hoofR,
      hoofHeight,
      hoofMat,
      coronaryMat,
      limbContMat,
      fetlockPasternPivot,
    )
    hoofMesh.rotation.x = -th4

    return {
      upperPivot,
      lowerPivot,
      hockCarpusPivot,
      fetlockPasternPivot,
      hoofMesh,
      upperLen,
      midLen,
      metapodialLen,
      hoofHeight,
      restHipY,
      restUpperRotX,
      restLowerRotX,
      restHockRotX,
      restFetlockRotX,
      isFront,
    }
  }

  const legs = {
    frontL: buildBuffalo4JointLeg(true, 1, 'frontL'),
    frontR: buildBuffalo4JointLeg(true, -1, 'frontR'),
    hindL: buildBuffalo4JointLeg(false, 1, 'hindL'),
    hindR: buildBuffalo4JointLeg(false, -1, 'hindR'),
  }

  // Symbiotic Perched Cattle Egret (`cattleEgretNode` riding `thoracicGroup` — porcelain-smooth 32-seg!)
  let cattleEgretNode: THREE.Group | null = null
  let egretNeckPivot: THREE.Group | null = null
  let egretWingL: THREE.Group | null = null
  let egretWingR: THREE.Group | null = null

  if (p.withPerchedEgret && !isCalf) {
    const egretWhiteMat = makeFaunaGouacheMat(tracker, '#f7f5ed', 0.84)
    const egretBuffCrownMat = makeFaunaGouacheMat(tracker, '#efe3c6', 0.85)
    const egretWingMat = makeFaunaGouacheMat(tracker, '#eeebe0', 0.85)
    const egretBeakMat = makeFaunaGouacheMat(tracker, '#dfa236', 0.76)

    cattleEgretNode = new THREE.Group()
    cattleEgretNode.name = 'cattleEgretNode'
    cattleEgretNode.position.set(0, baseRad * 1.05, -0.26)
    thoracicGroup.add(cattleEgretNode)

    const tarsusGeo = trackFaunaGeo(
      tracker,
      buildSmoothC2LatheGeometry(
        [
          [-0.095, 0.0],
          [-0.088, 0.0072],
          [0.088, 0.0086],
          [0.096, 0.0],
        ],
        14,
        18,
      ),
    )
    const toeGeo = trackFaunaGeo(
      tracker,
      buildSmoothC2LatheGeometry(
        [
          [-0.029, 0.0],
          [-0.024, 0.0034],
          [0.022, 0.0022],
          [0.029, 0.0],
        ],
        10,
        16,
      ),
    )
    toeGeo.rotateX(Math.PI * 0.5)
    for (const side of [-1, 1]) {
      const legMesh = new THREE.Mesh(tarsusGeo, limbLowerMat)
      legMesh.position.set(side * 0.036, 0.092, 0.0)
      legMesh.rotation.x = -0.08
      legMesh.castShadow = true
      cattleEgretNode.add(legMesh)

      for (const toeAngle of [-0.36, 0.0, 0.36]) {
        const toe = new THREE.Mesh(toeGeo, limbLowerMat)
        toe.position.set(side * 0.036 + Math.sin(toeAngle) * 0.014, 0.006, 0.022)
        toe.rotation.y = toeAngle
        cattleEgretNode.add(toe)
      }
      const hallux = new THREE.Mesh(toeGeo, limbLowerMat)
      hallux.scale.z = 0.68
      hallux.position.set(side * 0.036, 0.006, -0.022)
      cattleEgretNode.add(hallux)
    }

    const egretBodyGeo = trackFaunaGeo(
      tracker,
      applySoftSphericalNormals(
        buildSmoothC2LatheGeometry(
          [
            [-0.176, 0.0],
            [-0.125, 0.028],
            [-0.055, 0.058],
            [0.018, 0.074],
            [0.082, 0.072],
            [0.138, 0.044],
            [0.168, 0.0],
          ],
          26,
          34,
        ),
        0,
        0.02,
        0,
        0.45,
      ),
    )
    egretBodyGeo.rotateX(Math.PI * 0.32)
    const egretBody = new THREE.Mesh(egretBodyGeo, egretWhiteMat)
    egretBody.scale.set(0.86, 1.0, 1.0)
    egretBody.position.set(0, 0.22, -0.02)
    egretBody.castShadow = true
    cattleEgretNode.add(egretBody)

    const wingGeo = trackFaunaGeo(
      tracker,
      applySoftSphericalNormals(makeWeldedSphereGeometry(0.068, 26, 18), -0.02, 0, 0, 0.45),
    )
    const buildEgretBalanceWing = (sideSign: number, name: string): THREE.Group => {
      const wingPivot = new THREE.Group()
      wingPivot.name = name
      wingPivot.position.set(sideSign * 0.042, 0.256, 0.010)
      const wingMesh = new THREE.Mesh(wingGeo, egretWingMat)
      wingMesh.scale.set(0.28, 0.70, 1.88)
      wingMesh.position.set(sideSign * 0.008, -0.030, -0.046)
      wingMesh.rotation.set(-0.52, sideSign * -0.08, sideSign * -0.12)
      wingMesh.castShadow = true
      wingPivot.add(wingMesh)
      cattleEgretNode!.add(wingPivot)
      return wingPivot
    }
    egretWingL = buildEgretBalanceWing(-1, 'egretWingL')
    egretWingR = buildEgretBalanceWing(1, 'egretWingR')

    egretNeckPivot = new THREE.Group()
    egretNeckPivot.name = 'egretNeckPivot'
    egretNeckPivot.position.set(0, 0.288, 0.062)
    cattleEgretNode.add(egretNeckPivot)

    const sNeckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.018, -0.010),
      new THREE.Vector3(0, 0.066, 0.035),
      new THREE.Vector3(0, 0.148, -0.019),
      new THREE.Vector3(0, 0.232, 0.018),
    ])
    const sNeckMesh = new THREE.Mesh(
      trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(sNeckCurve, 26, 0.036, 0.019, 26)),
      egretWhiteMat,
    )
    sNeckMesh.castShadow = true
    egretNeckPivot.add(sNeckMesh)

    const egretHead = new THREE.Mesh(
      trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.032, 24, 18)),
      egretBuffCrownMat,
    )
    egretHead.scale.set(0.86, 0.94, 1.25)
    egretHead.position.set(0, 0.240, 0.026)
    egretHead.castShadow = true
    egretNeckPivot.add(egretHead)

    const beakGeo = trackFaunaGeo(
      tracker,
      buildSmoothC2LatheGeometry(
        [
          [-0.058, 0.0],
          [-0.050, 0.013],
          [0.012, 0.0075],
          [0.058, 0.0],
        ],
        16,
        20,
      ),
    )
    beakGeo.rotateX(Math.PI * 0.52)
    const beak = new THREE.Mesh(beakGeo, egretBeakMat)
    beak.position.set(0, 0.236, 0.100)
    beak.castShadow = true
    egretNeckPivot.add(beak)

    const egretEyeGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.0068, 16, 12))
    for (const side of [-1, 1]) {
      const egretEye = new THREE.Mesh(egretEyeGeo, eyeDarkMat)
      egretEye.position.set(side * 0.024, 0.246, 0.044)
      egretNeckPivot.add(egretEye)
    }
  }

  enforceFaunaGouache(root, p.sharedUniforms)

  const studioRig: QuadrupedStudioRig = {
    root,
    bodyGroup,
    pelvisGroup,
    lumbarGroup,
    thoracicGroup,
    spineGroup: thoracicGroup,
    cervicalBasePivot,
    neckPivot: cervicalBasePivot,
    cervicalUpperPivot,
    headPivot,
    jawPivot,
    tongueMesh,
    earL,
    earR,
    eyelidL,
    eyelidR,
    tailBase,
    tailMid,
    tailTip,
    legs,
    bodyLengthM: isCalf ? 1.56 : 2.58,
    shoulderHeightM: isCalf ? 0.96 : 1.40,
    hipHeightM: isCalf ? 0.94 : 1.36,
    speciesKind: isCalf ? 'buffalo_calf' : 'water_buffalo',
    cattleEgretNode,
    egretNeckPivot,
    egretWingL,
    egretWingR,
    state: createInitialQuadrupedMotionState(p.seed),
  }

  const namedNodes: Record<string, THREE.Object3D> = {
    bodyGroup,
    pelvisGroup,
    lumbarGroup,
    thoracicGroup,
    spineGroup: thoracicGroup,
    neckPivot: cervicalBasePivot,
    cervicalUpperPivot,
    headPivot,
    jawPivot,
    tongueMesh,
    earL,
    earR,
    eyelidL,
    eyelidR,
    sweptKeratinCrescentHorns: hornGroup,
    tailBase,
    tailMid,
    tailTip,
    frontL: legs.frontL.upperPivot,
    frontR: legs.frontR.upperPivot,
    hindL: legs.hindL.upperPivot,
    hindR: legs.hindR.upperPivot,
  }
  if (cattleEgretNode) namedNodes.cattleEgretNode = cattleEgretNode
  if (egretNeckPivot) namedNodes.egretNeckPivot = egretNeckPivot
  if (egretWingL) namedNodes.egretWingL = egretWingL
  if (egretWingR) namedNodes.egretWingR = egretWingR

  return {
    studioRig,
    hornGroup,
    cattleEgretNode,
    egretNeckPivot,
    egretWingL,
    egretWingR,
    namedNodes,
    tracker,
  }
}

// ============================================================================
// 6. Species 2 Sculptor: Bắc Hà Highland Spitz Dog (`Chó Bắc Hà`)
// ============================================================================

function buildDigitigradeCreamSockedPaw(
  tracker: FaunaResourceTracker,
  fetlockLatR: number,
  fetlockSagR: number,
  pawRadius: number,
  pawHeight: number,
  dogLimbMat: THREE.MeshStandardMaterial,
  sockMat: THREE.MeshStandardMaterial,
  padMat: THREE.MeshStandardMaterial,
  fetlockPasternPivot: THREE.Group,
): THREE.Group {
  // Seamless cream-socked pastern (`1.000x` exact match to cannon distal, terminating cleanly inside upper paw!)
  const pasternMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildSeamlessLimbSegmentGeometry({
        segLen: pawHeight * 0.52,
        proxLatR: fetlockLatR,
        proxSagR: fetlockSagR,
        distLatR: pawRadius * 0.64,
        distSagR: pawRadius * 0.70,
        includeDistalSocket: false,
        muscleBulge: 0.02,
        vTop: 0.14,
        vBot: 0.02,
        radialSegments: 24,
        shaftSamples: 12,
      }),
    ),
    dogLimbMat,
  )
  pasternMesh.castShadow = true
  fetlockPasternPivot.add(pasternMesh)

  // Subtle recessed carpal/stopper pad on rear pastern
  const stopperPad = new THREE.Mesh(
    trackFaunaGeo(tracker, makeWeldedSphereGeometry(pawRadius * 0.18, 16, 12)),
    padMat,
  )
  stopperPad.scale.set(0.85, 1.0, 0.72)
  stopperPad.position.set(0, -pawHeight * 0.36, -fetlockSagR * 0.78)
  fetlockPasternPivot.add(stopperPad)

  // `hoofMesh` (digitigrade paw) sits at `(0, -pawHeight, 0)` with plantar cushion flush at `y = 0.000m`!
  const pawGroup = new THREE.Group()
  pawGroup.name = 'creamSockedPawMesh'
  pawGroup.position.set(0, -pawHeight, 0)

  const padH = pawHeight * 0.68
  const mainPawGeo = trackFaunaGeo(
    tracker,
    applySoftSphericalNormals(
      buildSmoothC2LatheGeometry(
        [
          [0.0, pawRadius * 0.80],
          [padH * 0.18, pawRadius * 0.88],
          [padH * 0.56, pawRadius * 0.82],
          [padH * 0.92, pawRadius * 0.62],
          [padH * 1.12, 0.0],
        ],
        16,
        28,
        true,
      ),
      0,
      padH * 0.35,
      0,
      0.52,
    ),
  )
  const mainPaw = new THREE.Mesh(mainPawGeo, sockMat)
  mainPaw.position.set(0, 0.0, pawRadius * 0.15)
  mainPaw.scale.set(0.92, 1.0, 1.20)
  mainPaw.castShadow = true
  mainPaw.receiveShadow = true
  pawGroup.add(mainPaw)

  // Softly nestled digitigrade toe cushions flush above `y = 0.002m`
  const toeGeo = trackFaunaGeo(
    tracker,
    applySoftSphericalNormals(makeWeldedSphereGeometry(pawRadius * 0.28, 18, 14), 0, 0, -0.01, 0.55),
  )
  const toeX = [-0.52, -0.18, 0.18, 0.52]
  const toeZ = [0.74, 0.92, 0.92, 0.74]
  for (let t = 0; t < 4; t++) {
    const toe = new THREE.Mesh(toeGeo, sockMat)
    toe.scale.set(0.82, 0.72, 1.14)
    toe.position.set(toeX[t] * pawRadius, pawRadius * 0.22, toeZ[t] * pawRadius)
    pawGroup.add(toe)
  }

  // Smooth rounded plantar cushion pad (`y = 0.000m .. 0.008m` -> min.y strictly 0.000m!)
  const plantarCushion = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildSmoothC2LatheGeometry(
        [
          [0.0, pawRadius * 0.56],
          [0.004, pawRadius * 0.58],
          [0.008, 0.0],
        ],
        8,
        20,
        true,
      ),
    ),
    padMat,
  )
  plantarCushion.position.set(0, 0.0, pawRadius * 0.14)
  pawGroup.add(plantarCushion)

  fetlockPasternPivot.add(pawGroup)
  return pawGroup
}

export interface SculptBacHaDogParams {
  coat: BacHaDogCoatVariant
  isPuppy: boolean
  dioramaScale: number
  seed: number
  sharedUniforms?: GhibliShaderUniforms
}

export function sculptBacHaDogStudioRig(p: SculptBacHaDogParams): BacHaDogSculptBuild {
  const tracker = createFaunaTracker(p.sharedUniforms)
  const coat = p.coat
  const isPuppy = p.isPuppy

  const furTex = getBacHaDogFurTexture(coat)
  const ruffTex = getBacHaDogRuffTexture(coat)
  const dogLimbTex = getBacHaDogLimbTexture(coat)

  const coatMat = makeFaunaGouacheMat(tracker, '#ffffff', 0.89, {
    map: furTex,
    brushScale: 1.9,
    brushStrength: 0.045,
  })
  const unifiedRuffMat = makeFaunaGouacheMat(tracker, '#ffffff', 0.90, {
    map: ruffTex,
    brushScale: 1.85,
    brushStrength: 0.042,
  })
  const dogLimbMat = makeFaunaGouacheMat(tracker, '#ffffff', 0.88, {
    map: dogLimbTex,
    brushScale: 1.75,
    brushStrength: 0.038,
  })

  const earFlapHex =
    coat === 'cinnamon_red' ? '#ca7947' : coat === 'black_tan' ? '#a86c3c' : '#8c5f3d'
  const tanPipHex =
    coat === 'cinnamon_red' ? '#eccca8' : coat === 'black_tan' ? '#c8874e' : '#cfa87e'

  const earFlapMat = makeFaunaGouacheMat(tracker, earFlapHex, 0.89)
  const tanPipMat = makeFaunaGouacheMat(tracker, tanPipHex, 0.88)
  const creamSockMat = makeFaunaGouacheMat(tracker, '#ebe0cc', 0.88)
  const muzzleDarkMat = makeFaunaGouacheMat(tracker, '#2d2725', 0.82)
  const noseMat = makeFaunaGouacheMat(tracker, '#211d1e', 0.75)
  const tongueMat = makeFaunaGouacheMat(tracker, '#db797d', 0.78)
  const eyelidMat = makeFaunaGouacheMat(tracker, '#433328', 0.85)
  const eyeDarkMat = makeFaunaGouacheMat(tracker, '#231811', 0.74)
  const eyeCatchMat = makeFaunaGouacheMat(tracker, '#fdfaf2', 0.74)

  const root = new THREE.Group()
  root.name = `ChoBacHaDog_${coat}`
  root.scale.setScalar(p.dioramaScale * (isPuppy ? 0.76 : 1.0))

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'bodyGroup'
  root.add(bodyGroup)

  const torsoLen = isPuppy ? 0.49 : 0.58
  const baseRad = isPuppy ? 0.126 : 0.140
  const baseSpineY = 0.35

  const dogMasterProfile: readonly [number, number][] = [
    [0.0, baseRad * 0.22],
    [0.11, baseRad * 0.78],
    [0.30, baseRad * 0.93],
    [0.58, baseRad * 1.05],
    [0.80, baseRad * 1.08],
    [0.93, baseRad * 0.78],
    [1.0, baseRad * 0.26],
  ]

  const zPelvis = -torsoLen * 0.27
  const zLumbar = -torsoLen * 0.02
  const zThoracic = torsoLen * 0.24

  // 3-Segment Spitz Spine (`pelvisGroup -> lumbarGroup -> thoracicGroup`, 44 radial x 40 axial!)
  const pelvisGroup = new THREE.Group()
  pelvisGroup.name = 'pelvisGroup'
  pelvisGroup.position.set(0, baseSpineY, zPelvis)
  bodyGroup.add(pelvisGroup)

  const lumbarGroup = new THREE.Group()
  lumbarGroup.name = 'lumbarGroup'
  lumbarGroup.position.set(0, 0, zLumbar - zPelvis)
  pelvisGroup.add(lumbarGroup)

  const thoracicGroup = new THREE.Group()
  thoracicGroup.name = 'thoracicGroup'
  thoracicGroup.position.set(0, 0, zThoracic - zLumbar)
  lumbarGroup.add(thoracicGroup)

  const commonDogSpine = {
    masterLengthZ: torsoLen,
    profileRadii: dogMasterProfile,
    widthAspectX: 0.95,
    dorsalAspectY: 0.97,
    ventralAspectY: 1.06,
    shoulderHumpHeight: 0.024,
    shoulderHumpT: 0.76,
    hipRidgeHeight: 0.010,
    radialSegments: 42,
    axialSamples: 38,
  }

  const pelvisMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildSegmentedAxialSpineGeometry({
        ...commonDogSpine,
        tStart: 0.0,
        tEnd: 0.45,
        pivotMasterZ: zPelvis,
        shellScale: 1.0,
      }),
    ),
    coatMat,
  )
  pelvisMesh.castShadow = true
  pelvisMesh.receiveShadow = true
  pelvisGroup.add(pelvisMesh)

  const lumbarMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildSegmentedAxialSpineGeometry({
        ...commonDogSpine,
        tStart: 0.28,
        tEnd: 0.75,
        pivotMasterZ: zLumbar,
        shellScale: 1.003,
      }),
    ),
    coatMat,
  )
  lumbarMesh.castShadow = true
  lumbarMesh.receiveShadow = true
  lumbarGroup.add(lumbarMesh)

  const thoracicMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildSegmentedAxialSpineGeometry({
        ...commonDogSpine,
        tStart: 0.58,
        tEnd: 1.0,
        pivotMasterZ: zThoracic,
        shellScale: 1.018,
      }),
    ),
    coatMat,
  )
  thoracicMesh.name = 'spitzDeepChestTorso'
  thoracicMesh.castShadow = true
  thoracicMesh.receiveShadow = true
  thoracicGroup.add(thoracicMesh)

  // Unified, Plush, Softly Fluted Lion-Mane Neck Ruff & Cream Chest Bib (`neckRuffGroup` — ZERO grape spheres!)
  const neckRuffGroup = new THREE.Group()
  neckRuffGroup.name = 'neckRuffGroup'
  neckRuffGroup.position.set(0, 0.036, torsoLen * 0.40 - zThoracic)
  thoracicGroup.add(neckRuffGroup)

  const unifiedManeMesh = new THREE.Mesh(
    trackFaunaGeo(tracker, buildSculptedSpitzManeAndBibGeometry(baseRad)),
    unifiedRuffMat,
  )
  unifiedManeMesh.name = 'unifiedSpitzLionManeAndChestBib'
  unifiedManeMesh.castShadow = true
  unifiedManeMesh.receiveShadow = true
  neckRuffGroup.add(unifiedManeMesh)

  // Cervical Chain + Unified Expressive Ghibli Spitz Head (`cervicalBasePivot -> cervicalUpperPivot -> headPivot`)
  const cervicalBasePivot = new THREE.Group()
  cervicalBasePivot.name = 'cervicalBasePivot'
  cervicalBasePivot.position.set(0, 0.052, torsoLen * 0.42 - zThoracic)
  thoracicGroup.add(cervicalBasePivot)

  const cervicalUpperPivot = new THREE.Group()
  cervicalUpperPivot.name = 'cervicalUpperPivot'
  cervicalUpperPivot.position.set(0, 0.046, 0.034)
  cervicalBasePivot.add(cervicalUpperPivot)

  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, 0.044, 0.032)
  cervicalUpperPivot.add(headPivot)

  const headScale = isPuppy ? 1.08 : 1.0
  // Single seamless sculpted Ghibli canine cranium + soft lateral cheek-ruff contour (40x32, zero triangle facets!)
  const craniumGeo = makeWeldedSphereGeometry(0.106 * headScale, 40, 32)
  const cranPos = craniumGeo.attributes.position as THREE.BufferAttribute
  const cranUv = craniumGeo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < cranPos.count; i++) {
    let x = cranPos.getX(i)
    let y = cranPos.getY(i)
    let z = cranPos.getZ(i)
    const r = 0.106 * headScale
    const nx = x / r
    const ny = y / r
    const nz = z / r
    // Gentle fluffy cheek-ruff broadening on lower lateral cheeks (`ny < 0.05`, `|nx| > 0.4`)
    const cheekBell =
      Math.exp(-Math.pow((ny + 0.22) / 0.36, 2)) *
      Math.exp(-Math.pow((nz - 0.10) / 0.48, 2)) *
      Math.abs(nx)
    x *= 1.04 + 0.18 * cheekBell
    y *= 0.96 - 0.04 * Math.max(0, -ny)
    z *= 1.06
    cranPos.setXYZ(i, x, y, z)
    cranUv.setXY(i, 0.35 + (nz * 0.5 + 0.5) * 0.35, Math.max(0.18, Math.min(0.95, 0.58 + ny * 0.38)))
  }
  cranPos.needsUpdate = true
  cranUv.needsUpdate = true
  applySoftSphericalNormals(craniumGeo, 0, 0, -0.02 * headScale, 0.52)

  const craniumMesh = new THREE.Mesh(trackFaunaGeo(tracker, craniumGeo), coatMat)
  craniumMesh.castShadow = true
  craniumMesh.receiveShadow = true
  headPivot.add(craniumMesh)

  // Smooth C2 tapered dark spitz muzzle + flush-contoured cream blaze + smooth button nose
  const snoutGeo = trackFaunaGeo(
    tracker,
    applySoftSphericalNormals(
      buildSmoothC2LatheGeometry(
        [
          [-0.028 * headScale, 0.0],
          [-0.010 * headScale, 0.068 * headScale],
          [0.024 * headScale, 0.062 * headScale],
          [0.070 * headScale, 0.046 * headScale],
          [0.110 * headScale, 0.031 * headScale],
          [0.128 * headScale, 0.0],
        ],
        22,
        32,
      ),
      0,
      -0.02 * headScale,
      0,
      0.42,
    ),
  )
  snoutGeo.rotateX(Math.PI * 0.54)
  const snoutMesh = new THREE.Mesh(snoutGeo, muzzleDarkMat)
  snoutMesh.position.set(0, -0.018 * headScale, 0.066 * headScale)
  snoutMesh.castShadow = true
  headPivot.add(snoutMesh)

  const blazeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.032 * headScale, 0.088 * headScale),
    new THREE.Vector3(0, 0.018 * headScale, 0.128 * headScale),
    new THREE.Vector3(0, 0.005 * headScale, 0.162 * headScale),
  ])
  const blazeSnip = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildTaperedCurveTubeGeometry(blazeCurve, 14, 0.010 * headScale, 0.0045 * headScale, 18, 0.42),
    ),
    creamSockMat,
  )
  headPivot.add(blazeSnip)

  const buttonNose = new THREE.Mesh(
    trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.020 * headScale, 24, 18)),
    noseMat,
  )
  buttonNose.scale.set(1.14, 0.84, 0.90)
  buttonNose.position.set(0, -0.014 * headScale, 0.186 * headScale)
  headPivot.add(buttonNose)

  // Warm Ghibli eyes + catchlights + tan eyebrow pips + blinking `eyelidL` / `eyelidR`
  const eyeGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.020 * headScale, 20, 16))
  const catchGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.007 * headScale, 14, 12))
  const pipGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.013 * headScale, 16, 12))
  const lidGeo = trackFaunaGeo(
    tracker,
    makeWeldedSphereGeometry(0.022 * headScale, 18, 14, 0, FAUNA_TWO_PI, 0, Math.PI * 0.52),
  )

  let eyelidL!: THREE.Group
  let eyelidR!: THREE.Group

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeDarkMat)
    eye.position.set(side * 0.048 * headScale, 0.022 * headScale, 0.088 * headScale)
    headPivot.add(eye)

    const catchlight = new THREE.Mesh(catchGeo, eyeCatchMat)
    catchlight.position.set(side * 0.053 * headScale, 0.028 * headScale, 0.104 * headScale)
    headPivot.add(catchlight)

    const browPip = new THREE.Mesh(pipGeo, tanPipMat)
    browPip.scale.set(1.15, 0.72, 0.85)
    browPip.position.set(side * 0.045 * headScale, 0.046 * headScale, 0.088 * headScale)
    headPivot.add(browPip)

    const lidPivot = new THREE.Group()
    lidPivot.name = side > 0 ? 'eyelidL' : 'eyelidR'
    lidPivot.position.set(side * 0.048 * headScale, 0.022 * headScale, 0.088 * headScale)
    const lidMesh = new THREE.Mesh(lidGeo, eyelidMat)
    lidMesh.rotation.x = -0.42
    lidPivot.add(lidMesh)
    headPivot.add(lidPivot)

    if (side > 0) eyelidL = lidPivot
    else eyelidR = lidPivot
  }

  // Happy Panting Jaw (`jawPivot`) + Smooth Pink Tongue (`tongueMesh`)
  const jawPivot = new THREE.Group()
  jawPivot.name = 'jawPivot'
  jawPivot.position.set(0, -0.044 * headScale, 0.068 * headScale)
  headPivot.add(jawPivot)

  const dogJawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.006 * headScale, 0.058 * headScale),
    new THREE.Vector3(0, -0.004 * headScale, 0.112 * headScale),
  ])
  const dogJawMesh = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      buildTaperedCurveTubeGeometry(dogJawCurve, 14, 0.042 * headScale, 0.024 * headScale, 20, 0.65),
    ),
    muzzleDarkMat,
  )
  jawPivot.add(dogJawMesh)

  const tongueMesh = new THREE.Mesh(
    trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.022 * headScale, 18, 14)),
    tongueMat,
  )
  tongueMesh.name = 'tongueMesh'
  tongueMesh.scale.set(0.84, 0.34, 1.58)
  tongueMesh.position.set(0, 0.012 * headScale, 0.090 * headScale)
  jawPivot.add(tongueMesh)

  // Smooth Furry Triangular Bắc Hà Ears (`earL` & `earR`, 24 radial segments)
  const buildBacHaEar = (sideSign: number, name: string): THREE.Group => {
    const earPivot = new THREE.Group()
    earPivot.name = name
    earPivot.position.set(sideSign * 0.074 * headScale, 0.070 * headScale, 0.004 * headScale)

    const earCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.008 * headScale, 0),
      new THREE.Vector3(sideSign * 0.016 * headScale, 0.036 * headScale, 0.006 * headScale),
      new THREE.Vector3(sideSign * 0.024 * headScale, 0.068 * headScale, 0.018 * headScale),
      new THREE.Vector3(sideSign * 0.026 * headScale, 0.084 * headScale, 0.034 * headScale),
    ])
    const earOuterGeo = trackFaunaGeo(
      tracker,
      applySoftSphericalNormals(
        buildTaperedCurveTubeGeometry(
          earCurve,
          18,
          0.041 * headScale,
          0.009 * headScale,
          24,
          0.56,
        ),
        0,
        0.03 * headScale,
        0,
        0.44,
      ),
    )
    const earOuter = new THREE.Mesh(earOuterGeo, earFlapMat)
    earOuter.castShadow = true
    earPivot.add(earOuter)

    const innerFluff = new THREE.Mesh(
      trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.020 * headScale, 18, 14)),
      creamSockMat,
    )
    innerFluff.scale.set(0.76, 1.12, 0.34)
    innerFluff.position.set(sideSign * 0.015 * headScale, 0.032 * headScale, 0.020 * headScale)
    innerFluff.rotation.z = sideSign * -0.25
    earPivot.add(innerFluff)

    headPivot.add(earPivot)
    return earPivot
  }
  const earL = buildBacHaEar(1, 'earL')
  const earR = buildBacHaEar(-1, 'earR')

  // 3-Segment Proudly Curled Silky Plumed Spitz Tail (`tailBase -> tailMid -> tailTip` — ZERO bead lumps!)
  const tailBase = new THREE.Group()
  tailBase.name = 'tailPivot'
  tailBase.position.set(0, baseRad * 0.56, -torsoLen * 0.43 - zPelvis)
  pelvisGroup.add(tailBase)

  const maxPlumeR = isPuppy ? 0.052 : 0.058

  const tCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.012, 0.018),
    new THREE.Vector3(0, 0.052, -0.036),
    new THREE.Vector3(0, 0.110, -0.046),
  ])
  const tailMesh1 = new THREE.Mesh(
    trackFaunaGeo(tracker, buildPlumedSpitzTailSegmentGeometry(tCurve1, 0.0, 0.38, maxPlumeR)),
    unifiedRuffMat,
  )
  tailMesh1.castShadow = true
  tailBase.add(tailMesh1)

  const tailMid = new THREE.Group()
  tailMid.name = 'tailMid'
  tailMid.position.set(0, 0.110, -0.046)
  tailBase.add(tailMid)

  const tCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.070, 0.008),
    new THREE.Vector3(0, 0.108, 0.066),
  ])
  const tailMesh2 = new THREE.Mesh(
    trackFaunaGeo(tracker, buildPlumedSpitzTailSegmentGeometry(tCurve2, 0.38, 0.74, maxPlumeR)),
    unifiedRuffMat,
  )
  tailMesh2.castShadow = true
  tailMid.add(tailMesh2)

  const tailTip = new THREE.Group()
  tailTip.name = 'tailTip'
  tailTip.position.set(0, 0.108, 0.066)
  tailMid.add(tailTip)

  const tCurve3 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.016, 0.050),
    new THREE.Vector3(0, -0.056, 0.086),
  ])
  const tailMesh3 = new THREE.Mesh(
    trackFaunaGeo(tracker, buildPlumedSpitzTailSegmentGeometry(tCurve3, 0.74, 1.0, maxPlumeR)),
    unifiedRuffMat,
  )
  tailMesh3.castShadow = true
  tailTip.add(tailMesh3)

  // 4-Joint Seamless Digitigrade Cream-Socked Canine Legs (Zero external balls, continuous sock gradient!)
  const buildDog4JointLeg = (
    isFront: boolean,
    sideSign: number,
    legName: string,
  ): QuadrupedAnatomicalLeg => {
    const upperLen = isFront ? 0.125 : 0.132
    const midLen = isFront ? 0.112 : 0.118
    const metapodialLen = isFront ? 0.074 : 0.082
    const hoofHeight = 0.036

    const restUpperRotX = isFront ? 0.20 : -0.26
    const restLowerRotX = isFront ? -0.24 : 0.62
    const restHockRotX = isFront ? 0.04 : -0.38
    const restFetlockRotX = -0.08

    const th1 = restUpperRotX
    const th2 = th1 + restLowerRotX
    const th3 = th2 + restHockRotX
    const th4 = th3 + restFetlockRotX

    const restHipY =
      upperLen * Math.cos(th1) +
      midLen * Math.cos(th2) +
      metapodialLen * Math.cos(th3) +
      hoofHeight * Math.cos(th4)

    const xOff = (isFront ? 0.080 : 0.085) * sideSign
    const zOff = isFront ? torsoLen * 0.34 : -torsoLen * 0.34

    // Exact 1.000x matched collar radii across all 4 joints
    const proxLatR = isFront ? 0.048 : 0.055
    const proxSagR = isFront ? 0.058 : 0.076
    const midJointLatR = isFront ? 0.033 : 0.036
    const midJointSagR = isFront ? 0.037 : 0.042
    const hockLatR = isFront ? 0.025 : 0.026
    const hockSagR = isFront ? 0.027 : 0.031
    const fetlockLatR = 0.022
    const fetlockSagR = 0.024

    const upperPivot = new THREE.Group()
    upperPivot.name = `${legName}_upperPivot`
    upperPivot.position.set(xOff, restHipY, zOff)
    upperPivot.rotation.x = restUpperRotX
    bodyGroup.add(upperPivot)

    const upperMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: upperLen,
          proxLatR,
          proxSagR,
          distLatR: midJointLatR,
          distSagR: midJointSagR,
          isFlankRoot: true,
          flankDomeHeight: isFront ? 0.054 : 0.062,
          flankSideSign: sideSign,
          muscleBulge: isFront ? 0.09 : 0.14,
          sagittalCurveZ: isFront ? -0.005 : -0.008,
          posteriorFeatherAmp: isFront ? 0.03 : 0.09,
          vTop: 0.96,
          vBot: 0.64,
          radialSegments: 28,
          shaftSamples: 20,
        }),
      ),
      dogLimbMat,
    )
    upperMesh.castShadow = true
    upperMesh.receiveShadow = true
    upperPivot.add(upperMesh)

    const lowerPivot = new THREE.Group()
    lowerPivot.name = `${legName}_lowerPivot`
    lowerPivot.position.set(0, -upperLen, 0)
    lowerPivot.rotation.x = restLowerRotX
    upperPivot.add(lowerPivot)

    const midMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: midLen,
          proxLatR: midJointLatR,
          proxSagR: midJointSagR,
          distLatR: hockLatR,
          distSagR: hockSagR,
          muscleBulge: isFront ? 0.07 : 0.10,
          sagittalCurveZ: isFront ? 0.002 : -0.006,
          posteriorFeatherAmp: isFront ? 0.04 : 0.05,
          vTop: 0.64,
          vBot: 0.38,
          radialSegments: 26,
          shaftSamples: 18,
        }),
      ),
      dogLimbMat,
    )
    midMesh.castShadow = true
    midMesh.receiveShadow = true
    lowerPivot.add(midMesh)

    const hockCarpusPivot = new THREE.Group()
    hockCarpusPivot.name = `${legName}_hockCarpusPivot`
    hockCarpusPivot.position.set(0, -midLen, 0)
    hockCarpusPivot.rotation.x = restHockRotX
    lowerPivot.add(hockCarpusPivot)

    // Smooth cream-socked metacarpus/metatarsus (`1.000x` matched hock collar, zero white hock ball!)
    const sockCylinder = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: metapodialLen,
          proxLatR: hockLatR,
          proxSagR: hockSagR,
          distLatR: fetlockLatR,
          distSagR: fetlockSagR,
          muscleBulge: 0.02,
          sagittalCurveZ: isFront ? 0.0 : -0.003,
          vTop: 0.38,
          vBot: 0.14,
          radialSegments: 26,
          shaftSamples: 16,
        }),
      ),
      dogLimbMat,
    )
    sockCylinder.castShadow = true
    sockCylinder.receiveShadow = true
    hockCarpusPivot.add(sockCylinder)

    const fetlockPasternPivot = new THREE.Group()
    fetlockPasternPivot.name = `${legName}_fetlockPasternPivot`
    fetlockPasternPivot.position.set(0, -metapodialLen, 0)
    fetlockPasternPivot.rotation.x = restFetlockRotX
    hockCarpusPivot.add(fetlockPasternPivot)

    const pawR = 0.035
    const hoofMesh = buildDigitigradeCreamSockedPaw(
      tracker,
      fetlockLatR,
      fetlockSagR,
      pawR,
      hoofHeight,
      dogLimbMat,
      creamSockMat,
      muzzleDarkMat,
      fetlockPasternPivot,
    )
    hoofMesh.rotation.x = -th4

    return {
      upperPivot,
      lowerPivot,
      hockCarpusPivot,
      fetlockPasternPivot,
      hoofMesh,
      upperLen,
      midLen,
      metapodialLen,
      hoofHeight,
      restHipY,
      restUpperRotX,
      restLowerRotX,
      restHockRotX,
      restFetlockRotX,
      isFront,
    }
  }

  const legs = {
    frontL: buildDog4JointLeg(true, 1, 'frontL'),
    frontR: buildDog4JointLeg(true, -1, 'frontR'),
    hindL: buildDog4JointLeg(false, 1, 'hindL'),
    hindR: buildDog4JointLeg(false, -1, 'hindR'),
  }

  enforceFaunaGouache(root, p.sharedUniforms)

  const studioRig: QuadrupedStudioRig = {
    root,
    bodyGroup,
    pelvisGroup,
    lumbarGroup,
    thoracicGroup,
    spineGroup: thoracicGroup,
    cervicalBasePivot,
    neckPivot: cervicalBasePivot,
    cervicalUpperPivot,
    headPivot,
    jawPivot,
    tongueMesh,
    earL,
    earR,
    eyelidL,
    eyelidR,
    tailBase,
    tailMid,
    tailTip,
    legs,
    bodyLengthM: isPuppy ? 0.68 : 0.86,
    shoulderHeightM: isPuppy ? 0.43 : 0.56,
    hipHeightM: isPuppy ? 0.42 : 0.55,
    speciesKind: 'bac_ha_dog',
    state: createInitialQuadrupedMotionState(p.seed),
  }

  const namedNodes: Record<string, THREE.Object3D> = {
    bodyGroup,
    pelvisGroup,
    lumbarGroup,
    thoracicGroup,
    spineGroup: thoracicGroup,
    neckRuffGroup,
    neckPivot: cervicalBasePivot,
    cervicalUpperPivot,
    headPivot,
    jawPivot,
    tongueMesh,
    earL,
    earR,
    eyelidL,
    eyelidR,
    tailPivot: tailBase,
    tailBase,
    tailMid,
    tailTip,
    frontL: legs.frontL.upperPivot,
    frontR: legs.frontR.upperPivot,
    hindL: legs.hindL.upperPivot,
    hindR: legs.hindR.upperPivot,
  }

  return {
    studioRig,
    neckRuffGroup,
    tailPivot: tailBase,
    namedNodes,
    tracker,
  }
}

// ============================================================================
// 7. Species 3 Sculptor: Endemic Tonkin Snub-Nosed Monkey (`Voọc Mũi Hếch`)
// ============================================================================

export function buildTonkinSnubNosedMonkeyAtelierRig(
  options: TonkinSnubNosedMonkeyOptions = {},
): TonkinSnubNosedMonkeyRigResult {
  const role: TonkinMonkeyRole = options.role ?? 'adult_female'
  const withClingingInfant = Boolean(options.withClingingInfant && role === 'adult_female')
  const roleScale = role === 'leader_male' ? 1.14 : role === 'juvenile' ? 0.74 : 1.0
  const dioramaScale = (options.dioramaScale ?? 1.0) * roleScale
  const seed = options.seed ?? 913
  const sharedUniforms = options.sharedUniforms

  const tracker = createFaunaTracker(sharedUniforms)

  const monkeyFurTex = getTonkinMonkeyFurTexture()
  const bodyPelageMat = makeFaunaGouacheMat(tracker, '#ffffff', 0.87, {
    map: monkeyFurTex,
    brushScale: 1.85,
    brushStrength: 0.042,
  })
  const velvetBlackMat = makeFaunaGouacheMat(tracker, '#252830', 0.86)
  const creamyIvoryMat = makeFaunaGouacheMat(tracker, '#f2e8d4', 0.88)
  const infantCreamMat = makeFaunaGouacheMat(tracker, '#ded0ba', 0.89)
  const peachThroatMat = makeFaunaGouacheMat(
    tracker,
    role === 'leader_male' ? '#ea8548' : '#efa068',
    0.86,
  )
  const powderBlueMaskMat = makeFaunaGouacheMat(tracker, '#97c0db', 0.80)
  const snubLipPeachMat = makeFaunaGouacheMat(tracker, '#e59d8d', 0.80)
  const nostrilDarkMat = makeFaunaGouacheMat(tracker, '#2b2224', 0.75)
  const eyeAmberDarkMat = makeFaunaGouacheMat(tracker, '#241812', 0.74)
  const eyeCatchMat = makeFaunaGouacheMat(tracker, '#fffdf5', 0.74)
  const eyelidBlueMat = makeFaunaGouacheMat(tracker, '#7da7c4', 0.82)
  const freshLeafMat = makeFaunaGouacheMat(tracker, KAZUO_OGA_PALETTE.foliageBacklitChartreuse, 0.82)

  const group = new THREE.Group()
  group.name = `VoocMuiHechTonkinMonkey_${role}`
  group.scale.setScalar(dioramaScale)

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'bodyGroup'
  group.add(bodyGroup)

  const bodyLengthM = 0.56
  const tailLengthM = 0.70
  const baseRad = 0.112

  // 3-Segment Semi-Upright Primate Spine (`pelvisGroup -> lumbarGroup -> thoracicGroup`)
  const pelvisGroup = new THREE.Group()
  pelvisGroup.name = 'pelvisGroup'
  pelvisGroup.position.set(0, 0.115, -0.065)
  bodyGroup.add(pelvisGroup)

  const pelvisMesh = new THREE.Mesh(
    trackFaunaGeo(tracker, makeWeldedSphereGeometry(baseRad * 0.96, 32, 24)),
    velvetBlackMat,
  )
  pelvisMesh.scale.set(0.95, 0.94, 1.04)
  pelvisMesh.castShadow = true
  pelvisGroup.add(pelvisMesh)

  const lumbarGroup = new THREE.Group()
  lumbarGroup.name = 'lumbarGroup'
  lumbarGroup.position.set(0, 0.105, 0.032)
  pelvisGroup.add(lumbarGroup)

  const lumbarGeo = buildSmoothC2LatheGeometry(
    [
      [-0.105, 0.0],
      [-0.070, baseRad * 0.86],
      [0.010, baseRad * 1.03],
      [0.095, baseRad * 1.06],
      [0.165, baseRad * 0.92],
      [0.205, 0.0],
    ],
    26,
    36,
  )
  const lumPos = lumbarGeo.attributes.position as THREE.BufferAttribute
  const lumUv = lumbarGeo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < lumPos.count; i++) {
    const z = lumPos.getZ(i)
    const y = lumPos.getY(i)
    // Map anterior (+Z) chest/belly to creamy ventral side (`v -> 0.08`) and dorsal (-Z) back to black (`v -> 0.88`)
    const front01 = Math.max(0.04, Math.min(0.96, 0.52 - (z / (baseRad * 2.1)) * 0.48))
    const u01 = Math.max(0.15, Math.min(0.95, 0.45 + y * 1.8))
    lumUv.setXY(i, u01, front01)
  }
  lumUv.needsUpdate = true
  applySoftAxialNormals(lumbarGeo, 'y', 0.28)

  const lumbarMesh = new THREE.Mesh(trackFaunaGeo(tracker, lumbarGeo), bodyPelageMat)
  lumbarMesh.scale.set(0.95, 1.0, 0.90)
  lumbarMesh.castShadow = true
  lumbarMesh.receiveShadow = true
  lumbarGroup.add(lumbarMesh)

  const thoracicGroup = new THREE.Group()
  thoracicGroup.name = 'thoracicGroup'
  thoracicGroup.position.set(0, 0.125, 0.025)
  lumbarGroup.add(thoracicGroup)

  // Unified Torso-Conforming Creamy-Ivory Shoulder Shawl & Chest Mantle (`creamyShoulderMantle` — zero ball lump!)
  const mantleGeo = makeWeldedSphereGeometry(baseRad * 1.05, 40, 28)
  const mPos = mantleGeo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < mPos.count; i++) {
    let x = mPos.getX(i)
    let y = mPos.getY(i)
    let z = mPos.getZ(i)
    const r = baseRad * 1.05
    const nx = x / r
    const ny = y / r
    const nz = z / r
    // Sculpt as a plush draped shoulder cape & anterior chest bib (`nz > 0` drapes gently down chest)
    const shoulderDrape = Math.exp(-Math.pow((ny + 0.08) / 0.58, 2)) * Math.abs(nx)
    const chestApron = Math.max(0, nz) * Math.max(0, -ny + 0.35)
    x *= 1.12 + 0.08 * shoulderDrape
    y = y * 0.80 - baseRad * 0.16 * chestApron
    z = z * 0.88 + baseRad * 0.06 * chestApron
    mPos.setXYZ(i, x, y, z)
  }
  mPos.needsUpdate = true
  applySoftSphericalNormals(mantleGeo, 0, -0.02, -0.02, 0.68)

  const mantleMesh = new THREE.Mesh(trackFaunaGeo(tracker, mantleGeo), creamyIvoryMat)
  mantleMesh.name = 'creamyShoulderMantle'
  mantleMesh.position.set(0, 0.032, 0.008)
  mantleMesh.castShadow = true
  thoracicGroup.add(mantleMesh)

  // Sleek raven-black dorsal saddle seamlessly hugging the upper back
  const dorsalCapeGeo = trackFaunaGeo(
    tracker,
    applySoftSphericalNormals(makeWeldedSphereGeometry(baseRad * 0.99, 32, 22), 0, 0, 0.02, 0.55),
  )
  const dorsalCape = new THREE.Mesh(dorsalCapeGeo, velvetBlackMat)
  dorsalCape.scale.set(1.04, 0.84, 0.76)
  dorsalCape.position.set(0, 0.016, -0.026)
  dorsalCape.castShadow = true
  thoracicGroup.add(dorsalCape)

  // Flush Torso-Hugging Warm Peach-Orange Throat Patch (`peachOrangeThroatPatch` — zero protruding sphere!)
  const throatPatchGeo = trackFaunaGeo(
    tracker,
    applySoftSphericalNormals(
      makeWeldedSphereGeometry(baseRad * 0.52, 28, 20),
      0,
      -0.02,
      -0.06,
      0.74,
    ),
  )
  const throatPatch = new THREE.Mesh(throatPatchGeo, peachThroatMat)
  throatPatch.name = 'peachOrangeThroatPatch'
  throatPatch.scale.set(0.92, 0.82, 0.28)
  throatPatch.position.set(0, 0.044, 0.084)
  throatPatch.rotation.x = -0.18
  thoracicGroup.add(throatPatch)

  // Neck & Unified Miyazaki Snub-Nosed Primate Head (`neckPivot -> headPivot`)
  const neckPivot = new THREE.Group()
  neckPivot.name = 'neckPivot'
  neckPivot.position.set(0, 0.086, 0.030)
  thoracicGroup.add(neckPivot)

  const cervicalUpperPivot = new THREE.Group()
  cervicalUpperPivot.name = 'cervicalUpperPivot'
  cervicalUpperPivot.position.set(0, 0.024, 0.010)
  neckPivot.add(cervicalUpperPivot)

  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, 0.032, 0.014)
  cervicalUpperPivot.add(headPivot)

  // Unified sculpted creamy-ivory cranium + signature soft peaked crown crest + plush cheek whiskers (44x34!)
  const headCraniumGeo = makeWeldedSphereGeometry(0.092, 44, 34)
  const hPos = headCraniumGeo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < hPos.count; i++) {
    let x = hPos.getX(i)
    let y = hPos.getY(i)
    let z = hPos.getZ(i)
    const r = 0.092
    const nx = x / r
    const ny = y / r
    const nz = z / r
    // Signature soft peaked crown tuft at vertex (`ny > 0.55`, centered laterally)
    const crownPeak =
      ny > 0.35
        ? Math.pow((ny - 0.35) / 0.65, 2.0) *
          Math.exp(-(nx * nx) / 0.24) *
          Math.exp(-Math.pow((nz + 0.08) / 0.45, 2))
        : 0.0
    // Plush creamy cheek-whisker fullness (`ny in [-0.55, 0.10]`, lateral `|nx| > 0.45`)
    const cheekFullness =
      Math.exp(-Math.pow((ny + 0.20) / 0.34, 2)) *
      Math.exp(-Math.pow((nz - 0.16) / 0.44, 2)) *
      Math.abs(nx)

    x *= 1.05 + 0.20 * cheekFullness
    y = y * 1.02 + 0.030 * crownPeak
    z = z * 0.98 - 0.008 * crownPeak + 0.008 * cheekFullness
    hPos.setXYZ(i, x, y, z)
  }
  hPos.needsUpdate = true
  applySoftSphericalNormals(headCraniumGeo, 0, 0.005, -0.01, 0.64)

  const headCranium = new THREE.Mesh(trackFaunaGeo(tracker, headCraniumGeo), creamyIvoryMat)
  headCranium.castShadow = true
  headPivot.add(headCranium)

  const napeCap = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      applySoftSphericalNormals(makeWeldedSphereGeometry(0.072, 28, 20), 0, 0, 0.02, 0.58),
    ),
    velvetBlackMat,
  )
  napeCap.scale.set(1.02, 0.94, 0.82)
  napeCap.position.set(0, 0.006, -0.034)
  headPivot.add(napeCap)

  // Diagnostic Powder-Blue Orbital Eye Mask (`mặt nạ xanh phấn quanh mắt`, *Rhinopithecus avunculus*!)
  const orbitalDiscGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.039, 28, 20))
  for (const side of [-1, 1]) {
    const orbitalMask = new THREE.Mesh(orbitalDiscGeo, powderBlueMaskMat)
    orbitalMask.name = side > 0 ? 'powderBlueMaskL' : 'powderBlueMaskR'
    orbitalMask.scale.set(0.96, 1.04, 0.40)
    orbitalMask.position.set(side * 0.030, 0.014, 0.074)
    orbitalMask.rotation.y = side * 0.18
    headPivot.add(orbitalMask)
  }

  // Smooth C2 Upturned Snub Nose (`upturnedSnubNose` — rounded organic bridge, zero sharp cone!)
  const snubNoseGeo = trackFaunaGeo(
    tracker,
    buildSmoothC2LatheGeometry(
      [
        [-0.015, 0.0],
        [-0.010, 0.017],
        [0.004, 0.013],
        [0.016, 0.007],
        [0.020, 0.0],
      ],
      16,
      24,
    ),
  )
  const snubNoseBridge = new THREE.Mesh(snubNoseGeo, powderBlueMaskMat)
  snubNoseBridge.name = 'upturnedSnubNose'
  snubNoseBridge.rotation.x = Math.PI * 0.22
  snubNoseBridge.position.set(0, 0.008, 0.092)
  headPivot.add(snubNoseBridge)

  const monkeyNostrilGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.0062, 16, 12))
  const monkeyEyeGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.017, 20, 16))
  const monkeyCatchGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.006, 14, 12))
  const monkeyLidGeo = trackFaunaGeo(
    tracker,
    makeWeldedSphereGeometry(0.0188, 18, 14, 0, FAUNA_TWO_PI, 0, Math.PI * 0.52),
  )

  let eyelidL!: THREE.Group
  let eyelidR!: THREE.Group

  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(monkeyNostrilGeo, nostrilDarkMat)
    nostril.scale.set(0.75, 1.25, 0.55)
    nostril.position.set(side * 0.0072, 0.005, 0.102)
    headPivot.add(nostril)

    const eye = new THREE.Mesh(monkeyEyeGeo, eyeAmberDarkMat)
    eye.position.set(side * 0.032, 0.016, 0.082)
    headPivot.add(eye)

    const catchlight = new THREE.Mesh(monkeyCatchGeo, eyeCatchMat)
    catchlight.position.set(side * 0.036, 0.022, 0.096)
    headPivot.add(catchlight)

    const lidPivot = new THREE.Group()
    lidPivot.name = side > 0 ? 'eyelidL' : 'eyelidR'
    lidPivot.position.set(side * 0.032, 0.016, 0.082)
    const lidMesh = new THREE.Mesh(monkeyLidGeo, eyelidBlueMat)
    lidMesh.rotation.x = -0.44
    lidPivot.add(lidMesh)
    headPivot.add(lidPivot)

    if (side > 0) eyelidL = lidPivot
    else eyelidR = lidPivot
  }

  // Prominent Peach-Pink Upper Lip Cushion + Leaf-Chewing `jawPivot`
  const upperLip = new THREE.Mesh(
    trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.028, 22, 16)),
    snubLipPeachMat,
  )
  upperLip.scale.set(1.22, 0.62, 0.72)
  upperLip.position.set(0, -0.018, 0.086)
  headPivot.add(upperLip)

  const jawPivot = new THREE.Group()
  jawPivot.name = 'jawPivot'
  jawPivot.position.set(0, -0.026, 0.056)
  headPivot.add(jawPivot)

  const lowerLip = new THREE.Mesh(
    trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.024, 20, 16)),
    snubLipPeachMat,
  )
  lowerLip.scale.set(1.12, 0.58, 0.88)
  lowerLip.position.set(0, -0.008, 0.030)
  jawPivot.add(lowerLip)

  const chinBeard = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      applySoftSphericalNormals(
        buildSmoothC2LatheGeometry(
          [
            [-0.022, 0.0],
            [-0.012, 0.016],
            [0.008, 0.022],
            [0.020, 0.0],
          ],
          14,
          20,
        ),
        0,
        0.01,
        0,
        0.65,
      ),
    ),
    creamyIvoryMat,
  )
  chinBeard.position.set(0, -0.024, 0.024)
  jawPivot.add(chinBeard)

  // Smooth Creamy-Tufted Monkey Ears (`earL`, `earR`)
  const earPinnaGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.024, 20, 16))
  const earTuftGeo = trackFaunaGeo(
    tracker,
    applySoftSphericalNormals(
      buildSmoothC2LatheGeometry(
        [
          [0.0, 0.0],
          [0.008, 0.015],
          [0.024, 0.009],
          [0.034, 0.0],
        ],
        12,
        18,
      ),
      0,
      0,
      0,
      0.58,
    ),
  )
  const buildMonkeyEar = (sideSign: number, name: string): THREE.Group => {
    const earPivot = new THREE.Group()
    earPivot.name = name
    earPivot.position.set(sideSign * 0.088, 0.014, -0.006)
    const pinna = new THREE.Mesh(earPinnaGeo, velvetBlackMat)
    pinna.scale.set(0.45, 1.05, 0.88)
    earPivot.add(pinna)

    const tuft = new THREE.Mesh(earTuftGeo, creamyIvoryMat)
    tuft.position.set(sideSign * 0.006, 0.006, -0.004)
    tuft.rotation.z = sideSign * -0.45
    earPivot.add(tuft)

    headPivot.add(earPivot)
    return earPivot
  }
  const earL = buildMonkeyEar(1, 'earL')
  const earR = buildMonkeyEar(-1, 'earR')

  // Seamless Articulated Grasping Arms (`armL`, `armR` — exact 1.000x elbow collar, zero joint sphere!)
  const digitGeo = trackFaunaGeo(
    tracker,
    buildSmoothC2LatheGeometry(
      [
        [-0.012, 0.0],
        [-0.009, 0.0042],
        [0.009, 0.0034],
        [0.012, 0.0],
      ],
      10,
      16,
    ),
  )
  const palmGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.021, 20, 16))
  const leafGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.024, 22, 16))

  const buildGraspingArm = (sideSign: number, prefix: string) => {
    const upperLen = 0.145
    const midLen = 0.138
    const handLen = 0.046

    const shoulderPivot = new THREE.Group()
    shoulderPivot.name = `${prefix}_shoulderPivot`
    shoulderPivot.position.set(sideSign * 0.106, 0.048, 0.022)
    thoracicGroup.add(shoulderPivot)

    const upperArmMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: upperLen,
          proxLatR: 0.034,
          proxSagR: 0.036,
          distLatR: 0.026,
          distSagR: 0.027,
          isFlankRoot: true,
          flankDomeHeight: 0.034,
          muscleBulge: 0.08,
          radialSegments: 26,
          shaftSamples: 18,
        }),
      ),
      velvetBlackMat,
    )
    upperArmMesh.castShadow = true
    shoulderPivot.add(upperArmMesh)

    const elbowPivot = new THREE.Group()
    elbowPivot.name = `${prefix}_elbowPivot`
    elbowPivot.position.set(0, -upperLen, 0)
    shoulderPivot.add(elbowPivot)

    const forearmMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: midLen,
          proxLatR: 0.026,
          proxSagR: 0.027,
          distLatR: 0.020,
          distSagR: 0.021,
          muscleBulge: 0.06,
          radialSegments: 26,
          shaftSamples: 18,
        }),
      ),
      velvetBlackMat,
    )
    forearmMesh.castShadow = true
    elbowPivot.add(forearmMesh)

    const wristHandPivot = new THREE.Group()
    wristHandPivot.name = `${prefix}_wristHandPivot`
    wristHandPivot.position.set(0, -midLen, 0)
    elbowPivot.add(wristHandPivot)

    const fingerCurlPivot = new THREE.Group()
    fingerCurlPivot.name = `${prefix}_fingerCurlPivot`
    fingerCurlPivot.position.set(0, -handLen * 0.45, 0)
    wristHandPivot.add(fingerCurlPivot)

    const palmMesh = new THREE.Mesh(palmGeo, velvetBlackMat)
    palmMesh.scale.set(0.88, 1.15, 0.65)
    palmMesh.position.y = -handLen * 0.35
    wristHandPivot.add(palmMesh)

    const thumb = new THREE.Mesh(digitGeo, velvetBlackMat)
    thumb.position.set(-sideSign * 0.016, -0.012, 0.010)
    thumb.rotation.z = sideSign * 0.55
    wristHandPivot.add(thumb)

    const handMesh = new THREE.Group()
    handMesh.name = `${prefix}_graspingHand`
    handMesh.position.set(0, -handLen * 0.55, 0)
    for (let f = -1; f <= 1; f++) {
      const finger = new THREE.Mesh(digitGeo, velvetBlackMat)
      finger.position.set(f * 0.0065, 0.010, 0.008)
      finger.rotation.x = 0.48
      handMesh.add(finger)
    }
    fingerCurlPivot.add(handMesh)

    const heldLeafMesh = new THREE.Mesh(leafGeo, freshLeafMat)
    heldLeafMesh.name = `${prefix}_foragedLeaf`
    heldLeafMesh.scale.set(0.65, 0.16, 1.55)
    heldLeafMesh.position.set(0, -0.018, 0.026)
    heldLeafMesh.visible = sideSign > 0
    wristHandPivot.add(heldLeafMesh)

    const legCompat: QuadrupedAnatomicalLeg = {
      upperPivot: shoulderPivot,
      lowerPivot: elbowPivot,
      hockCarpusPivot: wristHandPivot,
      fetlockPasternPivot: fingerCurlPivot,
      hoofMesh: handMesh,
      upperLen,
      midLen,
      metapodialLen: handLen * 0.45,
      hoofHeight: handLen * 0.55,
      isFront: true,
    }

    return {
      shoulderPivot,
      elbowPivot,
      wristHandPivot,
      heldLeafMesh,
      legCompat,
    }
  }

  const builtArmL = buildGraspingArm(1, 'armL')
  const builtArmR = buildGraspingArm(-1, 'armR')

  // Seamless Articulated Grasping Hindlegs (`hindL`, `hindR` — flush at `y = 0.000m`, zero knee sphere!)
  const footPadGeo = trackFaunaGeo(
    tracker,
    buildSmoothC2LatheGeometry(
      [
        [0.0, 0.022],
        [0.006, 0.024],
        [0.018, 0.021],
        [0.024, 0.0],
      ],
      12,
      24,
      true,
    ),
  )

  const buildGraspingHindLeg = (sideSign: number, legName: string): QuadrupedAnatomicalLeg => {
    const upperLen = 0.148
    const midLen = 0.142
    const metapodialLen = 0.042
    const hoofHeight = 0.022

    const restUpperRotX = -0.98
    const restLowerRotX = 1.62
    const restHockRotX = -0.64
    const restFetlockRotX = 0.0

    const th1 = restUpperRotX
    const th2 = th1 + restLowerRotX
    const th3 = th2 + restHockRotX
    const th4 = th3 + restFetlockRotX

    const restHipY =
      upperLen * Math.cos(th1) +
      midLen * Math.cos(th2) +
      metapodialLen * Math.cos(th3) +
      hoofHeight * Math.cos(th4)

    const upperPivot = new THREE.Group()
    upperPivot.name = `${legName}_upperPivot`
    upperPivot.position.set(sideSign * 0.082, restHipY, -0.055)
    upperPivot.rotation.x = restUpperRotX
    bodyGroup.add(upperPivot)

    const thighMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: upperLen,
          proxLatR: 0.042,
          proxSagR: 0.048,
          distLatR: 0.030,
          distSagR: 0.032,
          isFlankRoot: true,
          flankDomeHeight: 0.042,
          muscleBulge: 0.10,
          radialSegments: 26,
          shaftSamples: 18,
        }),
      ),
      velvetBlackMat,
    )
    thighMesh.castShadow = true
    upperPivot.add(thighMesh)

    const thighCreamPatch = new THREE.Mesh(
      trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.026, 20, 14)),
      creamyIvoryMat,
    )
    thighCreamPatch.scale.set(0.55, 1.55, 0.80)
    thighCreamPatch.position.set(-sideSign * 0.016, -upperLen * 0.48, -0.012)
    upperPivot.add(thighCreamPatch)

    const lowerPivot = new THREE.Group()
    lowerPivot.name = `${legName}_lowerPivot`
    lowerPivot.position.set(0, -upperLen, 0)
    lowerPivot.rotation.x = restLowerRotX
    upperPivot.add(lowerPivot)

    const shinMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: midLen,
          proxLatR: 0.030,
          proxSagR: 0.032,
          distLatR: 0.021,
          distSagR: 0.023,
          muscleBulge: 0.08,
          radialSegments: 26,
          shaftSamples: 18,
        }),
      ),
      velvetBlackMat,
    )
    shinMesh.castShadow = true
    lowerPivot.add(shinMesh)

    const hockCarpusPivot = new THREE.Group()
    hockCarpusPivot.name = `${legName}_hockCarpusPivot`
    hockCarpusPivot.position.set(0, -midLen, 0)
    hockCarpusPivot.rotation.x = restHockRotX
    lowerPivot.add(hockCarpusPivot)

    const tarsusMesh = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        buildSeamlessLimbSegmentGeometry({
          segLen: metapodialLen,
          proxLatR: 0.021,
          proxSagR: 0.023,
          distLatR: 0.019,
          distSagR: 0.021,
          muscleBulge: 0.02,
          radialSegments: 24,
          shaftSamples: 12,
        }),
      ),
      velvetBlackMat,
    )
    hockCarpusPivot.add(tarsusMesh)

    const fetlockPasternPivot = new THREE.Group()
    fetlockPasternPivot.name = `${legName}_fetlockPasternPivot`
    fetlockPasternPivot.position.set(0, -metapodialLen, 0)
    fetlockPasternPivot.rotation.x = restFetlockRotX
    hockCarpusPivot.add(fetlockPasternPivot)

    const footGroup = new THREE.Group()
    footGroup.name = `${legName}_graspingFoot`
    footGroup.position.set(0, -hoofHeight, 0)

    const footPad = new THREE.Mesh(footPadGeo, velvetBlackMat)
    footPad.position.set(0, 0.0, 0.022)
    footPad.scale.set(0.84, 1.0, 1.62)
    footPad.castShadow = true
    footGroup.add(footPad)

    const hallux = new THREE.Mesh(digitGeo, velvetBlackMat)
    hallux.rotation.x = Math.PI * 0.5
    hallux.rotation.z = sideSign * 0.55
    hallux.position.set(-sideSign * 0.018, 0.006, 0.024)
    footGroup.add(hallux)

    footGroup.rotation.x = -th4
    fetlockPasternPivot.add(footGroup)

    return {
      upperPivot,
      lowerPivot,
      hockCarpusPivot,
      fetlockPasternPivot,
      hoofMesh: footGroup,
      upperLen,
      midLen,
      metapodialLen,
      hoofHeight,
      restHipY,
      restUpperRotX,
      restLowerRotX,
      restHockRotX,
      restFetlockRotX,
      isFront: false,
    }
  }

  const hindL = buildGraspingHindLeg(1, 'hindL')
  const hindR = buildGraspingHindLeg(-1, 'hindR')

  const legs = {
    frontL: builtArmL.legCompat,
    frontR: builtArmR.legCompat,
    hindL,
    hindR,
  }

  // Ultra-Long `1.25x`-Body Creamy-Tipped Balancing Tail (`0.70m`, 24 radial segments + C2 teardrop tuft!)
  const tailBase = new THREE.Group()
  tailBase.name = 'tailBase'
  tailBase.position.set(0, 0.012, -0.088)
  pelvisGroup.add(tailBase)

  const mt1 = 0.24
  const mt2 = 0.24
  const mt3 = 0.22

  const mTailCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -mt1 * 0.42, -mt1 * 0.56),
    new THREE.Vector3(0, -mt1 * 0.88, -mt1 * 0.78),
  ])
  const mTailMesh1 = new THREE.Mesh(
    trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(mTailCurve1, 18, 0.024, 0.019, 24)),
    velvetBlackMat,
  )
  mTailMesh1.castShadow = true
  tailBase.add(mTailMesh1)

  const tailMid = new THREE.Group()
  tailMid.name = 'tailMid'
  tailMid.position.set(0, -mt1 * 0.88, -mt1 * 0.78)
  tailBase.add(tailMid)

  const mTailCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -mt2 * 0.55, -mt2 * 0.24),
    new THREE.Vector3(0, -mt2 * 0.96, -mt2 * 0.18),
  ])
  const mTailMesh2 = new THREE.Mesh(
    trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(mTailCurve2, 18, 0.019, 0.015, 24)),
    velvetBlackMat,
  )
  mTailMesh2.castShadow = true
  tailMid.add(mTailMesh2)

  const tailTip = new THREE.Group()
  tailTip.name = 'tailTip'
  tailTip.position.set(0, -mt2 * 0.96, -mt2 * 0.18)
  tailMid.add(tailTip)

  const mTailCurve3 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -mt3 * 0.52, 0.018),
    new THREE.Vector3(0, -mt3 * 0.94, 0.048),
  ])
  const mTailMesh3 = new THREE.Mesh(
    trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(mTailCurve3, 18, 0.015, 0.012, 22)),
    creamyIvoryMat,
  )
  mTailMesh3.castShadow = true
  tailTip.add(mTailMesh3)

  const tailCreamTuft = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      applySoftSphericalNormals(
        buildSmoothC2LatheGeometry(
          [
            [-0.082, 0.0],
            [-0.056, 0.022],
            [-0.020, 0.026],
            [0.016, 0.0],
          ],
          18,
          28,
        ),
        0,
        -0.032,
        0,
        0.62,
      ),
    ),
    creamyIvoryMat,
  )
  tailCreamTuft.name = 'creamyTailTipTuft'
  tailCreamTuft.position.set(0, -mt3 * 0.92, 0.050)
  tailCreamTuft.castShadow = true
  tailTip.add(tailCreamTuft)

  // Sculpted Clinging Fuzzy Cream-Silver Infant (`Voọc con bám bụng mẹ` — smooth baby anatomy, zero snowman balls!)
  let infantNode: THREE.Group | null = null
  if (withClingingInfant) {
    infantNode = new THREE.Group()
    infantNode.name = 'clingingInfantMonkey'
    infantNode.position.set(0, -0.034, 0.072)
    thoracicGroup.add(infantNode)

    const babySpineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.058, -0.004),
      new THREE.Vector3(0, -0.008, 0.014),
      new THREE.Vector3(0.004, 0.042, 0.006),
    ])
    const infantBodyGeo = applySoftSphericalNormals(
      buildTaperedCurveTubeGeometry(babySpineCurve, 18, 0.038, 0.044, 28, 0.86),
      0,
      0.01,
      -0.02,
      0.62,
    )
    const infantBody = new THREE.Mesh(trackFaunaGeo(tracker, infantBodyGeo), infantCreamMat)
    infantBody.castShadow = true
    infantNode.add(infantBody)

    const infantHead = new THREE.Group()
    infantHead.position.set(0.008, 0.068, 0.014)
    infantHead.rotation.set(-0.14, 0.34, -0.10)
    infantNode.add(infantHead)

    const babyCranium = new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        applySoftSphericalNormals(makeWeldedSphereGeometry(0.036, 28, 20), 0, 0, -0.01, 0.62),
      ),
      infantCreamMat,
    )
    babyCranium.scale.set(1.04, 1.02, 0.96)
    babyCranium.castShadow = true
    infantHead.add(babyCranium)

    const babyMask = new THREE.Mesh(
      trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.023, 20, 16)),
      powderBlueMaskMat,
    )
    babyMask.scale.set(1.20, 0.90, 0.44)
    babyMask.position.set(0, 0.003, 0.028)
    infantHead.add(babyMask)

    const babyLips = new THREE.Mesh(
      trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.011, 16, 12)),
      snubLipPeachMat,
    )
    babyLips.scale.set(1.18, 0.62, 0.72)
    babyLips.position.set(0, -0.008, 0.033)
    infantHead.add(babyLips)

    const babyEyeGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.0068, 16, 12))
    const babyCatchGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.0024, 12, 10))
    const babyEarGeo = trackFaunaGeo(tracker, makeWeldedSphereGeometry(0.010, 16, 12))
    for (const side of [-1, 1]) {
      const bEye = new THREE.Mesh(babyEyeGeo, eyeAmberDarkMat)
      bEye.position.set(side * 0.012, 0.005, 0.034)
      infantHead.add(bEye)

      const bCatch = new THREE.Mesh(babyCatchGeo, eyeCatchMat)
      bCatch.position.set(side * 0.0135, 0.007, 0.040)
      infantHead.add(bCatch)

      const bEar = new THREE.Mesh(babyEarGeo, velvetBlackMat)
      bEar.scale.set(0.45, 1.05, 0.85)
      bEar.position.set(side * 0.036, 0.002, -0.002)
      infantHead.add(bEar)
    }

    // Tiny smooth hugging arms & legs wrapping around the mother's chest/waist
    for (const side of [-1, 1]) {
      const hugArmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.032, 0.030, 0.008),
        new THREE.Vector3(side * 0.064, 0.038, -0.016),
        new THREE.Vector3(side * 0.078, 0.048, -0.052),
      ])
      const hugArm = new THREE.Mesh(
        trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(hugArmCurve, 12, 0.013, 0.009, 18)),
        infantCreamMat,
      )
      infantNode.add(hugArm)

      const hugLegCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.028, -0.044, 0.002),
        new THREE.Vector3(side * 0.058, -0.038, -0.022),
        new THREE.Vector3(side * 0.072, -0.028, -0.054),
      ])
      const hugLeg = new THREE.Mesh(
        trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(hugLegCurve, 12, 0.014, 0.010, 18)),
        infantCreamMat,
      )
      infantNode.add(hugLeg)
    }

    const babyTailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.062, -0.002),
      new THREE.Vector3(-0.016, -0.115, 0.008),
      new THREE.Vector3(-0.008, -0.162, -0.014),
    ])
    const babyTail = new THREE.Mesh(
      trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(babyTailCurve, 14, 0.010, 0.007, 16)),
      creamyIvoryMat,
    )
    infantNode.add(babyTail)
  }

  enforceFaunaGouache(group, sharedUniforms)

  const studioRig: QuadrupedStudioRig = {
    root: group,
    bodyGroup,
    pelvisGroup,
    lumbarGroup,
    thoracicGroup,
    spineGroup: thoracicGroup,
    cervicalBasePivot: neckPivot,
    neckPivot,
    cervicalUpperPivot,
    headPivot,
    jawPivot,
    tongueMesh: null,
    earL,
    earR,
    eyelidL,
    eyelidR,
    tailBase,
    tailMid,
    tailTip,
    legs,
    bodyLengthM,
    shoulderHeightM: 0.48,
    hipHeightM: 0.36,
    speciesKind: 'tonkin_monkey',
    state: createInitialQuadrupedMotionState(seed),
  }

  const namedNodes: Record<string, THREE.Object3D> = {
    bodyGroup,
    pelvisGroup,
    lumbarGroup,
    thoracicGroup,
    spineGroup: thoracicGroup,
    creamyShoulderMantle: mantleMesh,
    peachOrangeThroatPatch: throatPatch,
    neckPivot,
    headPivot,
    upturnedSnubNose: snubNoseBridge,
    jawPivot,
    earL,
    earR,
    eyelidL,
    eyelidR,
    armL: builtArmL.shoulderPivot,
    armR: builtArmR.shoulderPivot,
    hindL: hindL.upperPivot,
    hindR: hindR.upperPivot,
    tailBase,
    tailMid,
    tailTip,
    creamyTailTipTuft: tailCreamTuft,
  }
  if (infantNode) namedNodes.clingingInfantMonkey = infantNode

  // Zero-GC Primate Branch-Foraging, Leaf-Plucking, Curious Head-Tilt & Canopy-Hop Solver
  let activeState: TonkinMonkeyBehavioralState = 'branch_foraging'
  let stateTimer = 2.8 + seededMammalUnit(seed, 9) * 2.6
  let forageBlend = 1.0
  let hopBlend = 0.0
  let headTiltZ = 0.0
  let headYawY = 0.0
  let headPitchX = 0.0
  let nextBlinkAt = 1.2 + seededMammalUnit(seed, 33) * 2.5
  let blinkAmt = 0.0
  const tiltSign = seededMammalUnit(seed, 71) >= 0.5 ? 1 : -1

  const update = (
    dt: number,
    elapsed: number,
    behaviorOverride?: TonkinMonkeyBehavioralState,
    hopProgress01?: number,
  ): void => {
    const safeDt = Math.max(0, Math.min(0.1, dt))

    if (behaviorOverride !== undefined) {
      activeState = behaviorOverride
    } else {
      stateTimer -= safeDt
      if (stateTimer <= 0) {
        if (activeState === 'branch_foraging') {
          activeState = 'curious_lookout'
          stateTimer = 3.0 + seededMammalUnit(seed, Math.floor(elapsed) + 7) * 2.2
        } else if (activeState === 'curious_lookout') {
          activeState = 'grooming_relaxed'
          stateTimer = 2.8 + seededMammalUnit(seed, Math.floor(elapsed) + 19) * 2.0
        } else {
          activeState = 'branch_foraging'
          stateTimer = 4.2 + seededMammalUnit(seed, Math.floor(elapsed) + 31) * 2.6
        }
      }
    }

    forageBlend = expDampScalar(forageBlend, activeState === 'branch_foraging' ? 1.0 : 0.0, 5.5, safeDt)
    hopBlend = expDampScalar(hopBlend, activeState === 'canopy_hop' ? 1.0 : 0.0, 9.0, safeDt)
    builtArmL.heldLeafMesh.visible = forageBlend > 0.25 && hopBlend < 0.3

    const breath = Math.sin(elapsed * 2.2 + seed) * 0.020
    thoracicGroup.scale.set(1.0 + breath, 1.0 + breath * 0.6, 1.0 + breath)

    const hopArc = hopProgress01 !== undefined ? Math.sin(hopProgress01 * Math.PI) : Math.sin(elapsed * 5.0)
    const targetLumbarPitch =
      activeState === 'canopy_hop'
        ? 0.48 - hopArc * 0.24
        : activeState === 'branch_foraging'
          ? 0.22 + Math.sin(elapsed * 1.6 + seed) * 0.06
          : activeState === 'grooming_relaxed'
            ? 0.30
            : 0.06
    lumbarGroup.rotation.x = expDampScalar(lumbarGroup.rotation.x, targetLumbarPitch, 6.5, safeDt)
    lumbarGroup.rotation.y = Math.sin(elapsed * 0.9 + seed) * 0.08 * (1.0 - hopBlend)

    const pluckCycle = 0.5 + 0.5 * Math.sin(elapsed * 2.1 + seed)
    if (hopBlend > 0.35) {
      builtArmL.shoulderPivot.rotation.set(-1.15 - hopArc * 0.35, 0.0, 0.18)
      builtArmL.elbowPivot.rotation.x = -0.45
      builtArmR.shoulderPivot.rotation.set(-1.15 - hopArc * 0.35, 0.0, -0.18)
      builtArmR.elbowPivot.rotation.x = -0.45
    } else if (activeState === 'branch_foraging') {
      builtArmL.shoulderPivot.rotation.x = expDampScalar(
        builtArmL.shoulderPivot.rotation.x,
        -0.82 - pluckCycle * 0.58,
        7.0,
        safeDt,
      )
      builtArmL.shoulderPivot.rotation.z = expDampScalar(
        builtArmL.shoulderPivot.rotation.z,
        0.22 - pluckCycle * 0.36,
        7.0,
        safeDt,
      )
      builtArmL.elbowPivot.rotation.x = expDampScalar(
        builtArmL.elbowPivot.rotation.x,
        -0.38 - pluckCycle * 1.12,
        7.5,
        safeDt,
      )
      builtArmR.shoulderPivot.rotation.set(-0.42, 0.0, -0.14)
      builtArmR.elbowPivot.rotation.x = -0.58
    } else if (activeState === 'grooming_relaxed') {
      const groomOsc = Math.sin(elapsed * 5.8 + seed) * 0.14
      builtArmL.shoulderPivot.rotation.set(-0.68, 0.0, 0.10)
      builtArmL.elbowPivot.rotation.x = -0.95 + groomOsc
      builtArmR.shoulderPivot.rotation.set(-0.72, 0.0, -0.12)
      builtArmR.elbowPivot.rotation.x = -0.92 - groomOsc
    } else {
      builtArmL.shoulderPivot.rotation.x = expDampScalar(builtArmL.shoulderPivot.rotation.x, -0.36, 6.0, safeDt)
      builtArmL.shoulderPivot.rotation.z = expDampScalar(builtArmL.shoulderPivot.rotation.z, 0.12, 6.0, safeDt)
      builtArmL.elbowPivot.rotation.x = expDampScalar(builtArmL.elbowPivot.rotation.x, -0.62, 6.0, safeDt)
      builtArmR.shoulderPivot.rotation.set(-0.36, 0.0, -0.12)
      builtArmR.elbowPivot.rotation.x = -0.62
    }

    const legExtend = hopBlend * Math.max(0, hopArc)
    for (const hLeg of [hindL, hindR]) {
      const uRot = (hLeg.restUpperRotX ?? -0.98) + legExtend * 0.72
      const lRot = (hLeg.restLowerRotX ?? 1.62) - legExtend * 0.96
      const hkRot = (hLeg.restHockRotX ?? -0.64) + legExtend * 0.34
      hLeg.upperPivot.rotation.x = uRot
      hLeg.lowerPivot.rotation.x = lRot
      hLeg.hockCarpusPivot.rotation.x = hkRot
      hLeg.hoofMesh.rotation.x = -(uRot + lRot + hkRot) * (1.0 - hopBlend)
    }
    bodyGroup.position.y =
      hopProgress01 === undefined && hopBlend > 0.1 ? Math.max(0, hopArc) * 0.24 * hopBlend : 0.0

    const targetTilt =
      activeState === 'curious_lookout'
        ? 0.25 * tiltSign * Math.sin(elapsed * 1.45 + seed)
        : activeState === 'branch_foraging'
          ? 0.10 * Math.cos(elapsed * 1.9 + seed)
          : 0.06 * tiltSign
    const targetYaw =
      activeState === 'curious_lookout'
        ? Math.sin(elapsed * 0.95 + seed * 1.3) * 0.44
        : Math.sin(elapsed * 0.7 + seed) * 0.18
    const targetPitch =
      activeState === 'branch_foraging'
        ? 0.18 - pluckCycle * 0.12
        : activeState === 'grooming_relaxed'
          ? 0.28
          : -0.06

    headTiltZ = expDampScalar(headTiltZ, targetTilt, 6.5, safeDt)
    headYawY = expDampRad(headYawY, targetYaw, 5.5, safeDt)
    headPitchX = expDampScalar(headPitchX, targetPitch, 6.0, safeDt)
    headPivot.rotation.set(headPitchX, headYawY, headTiltZ)

    const chewGate = activeState === 'branch_foraging' ? Math.max(0.25, pluckCycle) : 0.12
    jawPivot.rotation.x = Math.max(0, Math.sin(elapsed * FAUNA_TWO_PI * 3.8 + seed)) * 0.14 * chewGate

    if (elapsed >= nextBlinkAt) {
      blinkAmt = 1.0
      nextBlinkAt = elapsed + 2.4 + seededMammalUnit(seed, Math.floor(elapsed * 3) + 17) * 3.2
    } else {
      blinkAmt = expDampScalar(blinkAmt, 0.0, 14.0, safeDt)
    }
    const lidPitch = blinkAmt * 0.78
    eyelidL.rotation.x = lidPitch
    eyelidR.rotation.x = lidPitch

    const tailFreq = hopBlend > 0.25 ? 4.8 : 1.65
    const tailAmp = hopBlend > 0.25 ? 0.28 : 0.18
    const w0 = elapsed * tailFreq + seed
    tailBase.rotation.z = Math.sin(w0) * tailAmp
    tailBase.rotation.x = hopBlend * 0.68 + Math.cos(w0 * 0.7) * 0.08
    tailMid.rotation.z = Math.sin(w0 - 0.75) * (tailAmp * 1.28)
    tailMid.rotation.x = Math.sin(w0 * 0.85 - 0.5) * 0.12 - hopBlend * 0.22
    tailTip.rotation.z = Math.sin(w0 - 1.5) * (tailAmp * 1.55)
    tailTip.rotation.x = Math.cos(w0 - 1.1) * 0.16
  }

  update(1 / 30, 0.6)

  return {
    group,
    bodyGroup,
    pelvisGroup,
    lumbarGroup,
    thoracicGroup,
    spineGroup: thoracicGroup,
    neckPivot,
    headPivot,
    jawPivot,
    earL,
    earR,
    eyelidL,
    eyelidR,
    armL: {
      shoulderPivot: builtArmL.shoulderPivot,
      elbowPivot: builtArmL.elbowPivot,
      wristHandPivot: builtArmL.wristHandPivot,
      heldLeafMesh: builtArmL.heldLeafMesh,
    },
    armR: {
      shoulderPivot: builtArmR.shoulderPivot,
      elbowPivot: builtArmR.elbowPivot,
      wristHandPivot: builtArmR.wristHandPivot,
      heldLeafMesh: builtArmR.heldLeafMesh,
    },
    legs,
    tailBase,
    tailMid,
    tailTip,
    infantNode,
    studioRig,
    namedNodes,
    bodyLengthM,
    tailLengthM,
    getBehavioralState: () => activeState,
    update,
    dispose: () => {
      disposeFaunaTracker(tracker)
    },
  }
}

/**
 * Builds a focal karst-and-canopy troop of Na Hang's endemic `Voọc Mũi Hếch`
 * (*Rhinopithecus avunculus*) complete with a smooth weathered limestone karst boulder,
 * mossy dome, high-segment forest boughs, and velvety Kazuo Oga foliage clouds!
 */
export function buildTonkinMonkeyCanopyTroopAtelier(
  options: TonkinMonkeyCanopyTroopOptions = {},
): TonkinMonkeyCanopyTroopResult {
  const count = Math.max(1, Math.min(6, options.count ?? 4))
  const includeCanopyPerch = options.includeCanopyPerch ?? true
  const dioramaScale = options.dioramaScale ?? 1.25
  const seed = options.seed ?? 1907
  const sharedUniforms = options.sharedUniforms

  const tracker = createFaunaTracker(sharedUniforms)
  const group = new THREE.Group()
  group.name = 'TonkinSnubNosedMonkeyCanopyTroop'
  if (options.centerXZ) {
    const [cx, cz] = options.centerXZ
    const cy = options.getWalkableHeight ? options.getWalkableHeight(cx, cz) : 0
    group.position.set(cx, cy, cz)
  }

  const defaultPerches: readonly [number, number, number][] = [
    [-1.15, 1.72, 0.42],
    [1.12, 1.94, 0.28],
    [-0.22, 2.24, -0.28],
    [0.82, 1.38, 0.78],
    [-0.95, 1.35, -0.46],
    [0.32, 1.82, -0.58],
  ]
  const rawOffsets = options.perchOffsetsLocal ?? defaultPerches
  const perchAnchorsLocal: THREE.Vector3[] = rawOffsets.map(
    ([x, y, z]) => new THREE.Vector3(x, y, z),
  )

  let canopyPerchGroup: THREE.Group | null = null
  const foliageClusters: THREE.Group[] = []

  if (includeCanopyPerch) {
    canopyPerchGroup = new THREE.Group()
    canopyPerchGroup.name = 'mossyKarstAndCanopyPerchCluster'
    group.add(canopyPerchGroup)

    const limestoneMat = makeFaunaGouacheMat(tracker, KAZUO_OGA_PALETTE.buffLimestone, 0.90)
    const mossRockMat = makeFaunaGouacheMat(tracker, KAZUO_OGA_PALETTE.richMoss, 0.88)
    const barkMat = makeFaunaGouacheMat(tracker, KAZUO_OGA_PALETTE.darkStiltTimber, 0.89)
    const canopyMossMat = makeFaunaGouacheMat(tracker, KAZUO_OGA_PALETTE.sunlitSage, 0.84)
    const canopyDeepMat = makeFaunaGouacheMat(tracker, KAZUO_OGA_PALETTE.deepViridian, 0.86)

    // Smooth high-segment weathered Na Hang karst limestone boulder base (48 radial x 24 axial, zero flat polygon cliff walls!)
    const karstBaseGeo = buildSmoothC2LatheGeometry(
      [
        [-0.92, 0.0],
        [-0.86, 1.56],
        [-0.35, 1.46],
        [0.25, 1.30],
        [0.72, 1.14],
        [0.90, 0.96],
        [0.98, 0.0],
      ],
      24,
      48,
    )
    const kPos = karstBaseGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < kPos.count; i++) {
      const x = kPos.getX(i)
      const y = kPos.getY(i)
      const z = kPos.getZ(i)
      const phi = Math.atan2(z, x)
      const flute = 1.0 + 0.032 * Math.cos(phi * 5.0) + 0.018 * Math.sin(phi * 3.0 + 0.8)
      kPos.setXYZ(i, x * flute, y, z * flute)
    }
    kPos.needsUpdate = true
    weldSmoothNormals(karstBaseGeo, 1e-4)

    const karstBase = new THREE.Mesh(trackFaunaGeo(tracker, karstBaseGeo), limestoneMat)
    karstBase.position.set(0, -0.42, -0.1)
    karstBase.scale.set(1.18, 1.0, 0.96)
    karstBase.castShadow = true
    karstBase.receiveShadow = true
    canopyPerchGroup.add(karstBase)

    // Smoothly domed mossy limestone cushion (`44 radial x 22 axial`, zero flat Dodecahedron triangles!)
    const mossCapGeo = buildSmoothC2LatheGeometry(
      [
        [-0.24, 0.0],
        [-0.14, 1.02],
        [0.02, 1.08],
        [0.20, 0.88],
        [0.36, 0.52],
        [0.44, 0.0],
      ],
      22,
      44,
    )
    applySoftSphericalNormals(mossCapGeo, 0, -0.15, 0, 0.55)
    const mossCap = new THREE.Mesh(trackFaunaGeo(tracker, mossCapGeo), mossRockMat)
    mossCap.scale.set(1.24, 0.92, 1.04)
    mossCap.position.set(0, 0.34, -0.08)
    mossCap.receiveShadow = true
    canopyPerchGroup.add(mossCap)

    // Gnarled high-segment primary trunk (`26` radial segments)
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.45, -0.22),
      new THREE.Vector3(0.05, 0.95, -0.26),
      new THREE.Vector3(-0.04, 2.25, -0.34),
      new THREE.Vector3(-0.06, 3.48, -0.45),
    ])
    const trunkMesh = new THREE.Mesh(
      trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(trunkCurve, 26, 0.28, 0.11, 26)),
      barkMat,
    )
    trunkMesh.castShadow = true
    trunkMesh.receiveShadow = true
    canopyPerchGroup.add(trunkMesh)

    // Smooth high-segment mossy boughs beneath every `perchAnchorsLocal`
    for (let b = 0; b < Math.min(perchAnchorsLocal.length, Math.max(count + 1, 5)); b++) {
      const anchor = perchAnchorsLocal[b]
      const attachY = Math.max(0.88, anchor.y - 0.48)
      const branchCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, attachY, -0.28),
        new THREE.Vector3(anchor.x * 0.55, anchor.y - 0.10, -0.14 + anchor.z * 0.52),
        new THREE.Vector3(anchor.x, anchor.y - 0.042, anchor.z),
        new THREE.Vector3(anchor.x * 1.22, anchor.y + 0.03, anchor.z * 1.18),
      ])
      const boughMesh = new THREE.Mesh(
        trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(branchCurve, 20, 0.105, 0.036, 22)),
        barkMat,
      )
      boughMesh.castShadow = true
      boughMesh.receiveShadow = true
      canopyPerchGroup.add(boughMesh)
    }

    // Velvety normal-transferred Kazuo Oga canopy foliage clouds (`36x24` smooth pillows!)
    const leafPuffGeo = trackFaunaGeo(tracker, buildGhibliFoliageCloudGeometry(0.56))
    const highUmbrellaCenters: readonly [number, number, number][] = [
      [-1.18, 3.34, -0.32],
      [0.0, 3.66, -0.52],
      [1.18, 3.38, -0.28],
      [-0.58, 3.48, 0.22],
      [0.62, 3.46, 0.20],
    ]
    for (let uIdx = 0; uIdx < highUmbrellaCenters.length; uIdx++) {
      const [ux, uy, uz] = highUmbrellaCenters[uIdx]
      const upperFork = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.05, 2.72, -0.38),
        new THREE.Vector3(ux * 0.55, (2.72 + uy) * 0.5, (uz - 0.38) * 0.5),
        new THREE.Vector3(ux, uy - 0.12, uz),
      ])
      const forkMesh = new THREE.Mesh(
        trackFaunaGeo(tracker, buildTaperedCurveTubeGeometry(upperFork, 14, 0.075, 0.032, 18)),
        barkMat,
      )
      forkMesh.castShadow = true
      canopyPerchGroup.add(forkMesh)

      const crownPivot = new THREE.Group()
      crownPivot.position.set(ux, uy, uz)
      for (let c = 0; c < 4; c++) {
        const ang = (c / 4) * FAUNA_TWO_PI + uIdx * 0.8
        const puff = new THREE.Mesh(leafPuffGeo, c % 2 === 0 ? canopyMossMat : canopyDeepMat)
        puff.position.set(Math.cos(ang) * 0.34, (c % 2) * 0.16, Math.sin(ang) * 0.30)
        puff.scale.set(1.16, 0.62, 1.06)
        puff.castShadow = true
        crownPivot.add(puff)
      }
      canopyPerchGroup.add(crownPivot)
      foliageClusters.push(crownPivot)
    }
  }

  interface TroopSlotState {
    rig: TonkinSnubNosedMonkeyRigResult
    currPerchIdx: number
    targetPerchIdx: number
    isHopping: boolean
    hopTimerSec: number
    hopDurationSec: number
    dwellTimerSec: number
    yawRad: number
    idleMode: TonkinMonkeyBehavioralState
  }

  const slots: TroopSlotState[] = []
  const monkeys: TonkinSnubNosedMonkeyRigResult[] = []

  for (let i = 0; i < count; i++) {
    const role: TonkinMonkeyRole =
      i === 0 ? 'leader_male' : i === count - 1 && count >= 3 ? 'juvenile' : 'adult_female'
    const rig = buildTonkinSnubNosedMonkeyAtelierRig({
      role,
      withClingingInfant: i === 1,
      dioramaScale,
      seed: seed + i * 47,
      sharedUniforms,
    })
    const perchIdx = i % perchAnchorsLocal.length
    const pAnchor = perchAnchorsLocal[perchIdx]
    const initYaw = Math.atan2(-pAnchor.x, Math.max(0.2, 1.4 - pAnchor.z))
    rig.group.position.copy(pAnchor)
    rig.group.rotation.y = initYaw
    group.add(rig.group)
    monkeys.push(rig)

    slots.push({
      rig,
      currPerchIdx: perchIdx,
      targetPerchIdx: perchIdx,
      isHopping: false,
      hopTimerSec: 0,
      hopDurationSec: 0.92,
      dwellTimerSec: 3.4 + i * 1.85,
      yawRad: initYaw,
      idleMode: i % 2 === 0 ? 'branch_foraging' : 'curious_lookout',
    })
  }

  enforceFaunaGouache(group, sharedUniforms)

  const update = (dt: number, elapsed: number, windGust = 0.35): void => {
    const safeDt = Math.max(0, Math.min(0.1, dt))

    for (let f = 0; f < foliageClusters.length; f++) {
      const fc = foliageClusters[f]
      fc.rotation.z = Math.sin(elapsed * 1.8 + f * 0.9) * 0.055 * (0.4 + windGust)
      fc.rotation.x = Math.cos(elapsed * 1.4 + f * 1.1) * 0.035 * (0.4 + windGust)
    }

    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i]
      if (sl.isHopping) {
        sl.hopTimerSec += safeDt
        const u = Math.min(1.0, sl.hopTimerSec / sl.hopDurationSec)
        const smoothU = u * u * (3 - 2 * u)
        const pFrom = perchAnchorsLocal[sl.currPerchIdx]
        const pTo = perchAnchorsLocal[sl.targetPerchIdx]

        _scratchLerpA.lerpVectors(pFrom, pTo, smoothU)
        const arcLift = Math.sin(u * Math.PI) * (0.58 + 0.16 * pFrom.distanceTo(pTo))
        sl.rig.group.position.set(_scratchLerpA.x, _scratchLerpA.y + arcLift, _scratchLerpA.z)

        const hopYaw = Math.atan2(pTo.x - pFrom.x, pTo.z - pFrom.z)
        sl.yawRad = expDampRad(sl.yawRad, hopYaw, 10.0, safeDt)
        sl.rig.group.rotation.y = sl.yawRad
        sl.rig.update(safeDt, elapsed + i * 0.9, 'canopy_hop', u)

        if (u >= 1.0) {
          sl.currPerchIdx = sl.targetPerchIdx
          sl.isHopping = false
          sl.dwellTimerSec = 4.2 + seededMammalUnit(seed + i, Math.floor(elapsed) + 13) * 3.8
          sl.idleMode =
            sl.idleMode === 'branch_foraging'
              ? 'curious_lookout'
              : sl.idleMode === 'curious_lookout'
                ? 'grooming_relaxed'
                : 'branch_foraging'
        }
      } else {
        const pCurr = perchAnchorsLocal[sl.currPerchIdx]
        sl.rig.group.position.copy(pCurr)
        const outwardYaw = Math.atan2(pCurr.x * 0.35, 1.2) + Math.sin(elapsed * 0.35 + i) * 0.25
        sl.yawRad = expDampRad(sl.yawRad, outwardYaw, 4.0, safeDt)
        sl.rig.group.rotation.y = sl.yawRad
        sl.rig.update(safeDt, elapsed + i * 0.9, sl.idleMode)

        if (perchAnchorsLocal.length > 1) {
          sl.dwellTimerSec -= safeDt
          if (sl.dwellTimerSec <= 0) {
            let chosen = -1
            for (let step = 1; step < perchAnchorsLocal.length; step++) {
              const cand = (sl.currPerchIdx + step) % perchAnchorsLocal.length
              let occupied = false
              for (let k = 0; k < slots.length; k++) {
                if (k !== i && (slots[k].currPerchIdx === cand || slots[k].targetPerchIdx === cand)) {
                  occupied = true
                  break
                }
              }
              if (!occupied) {
                chosen = cand
                break
              }
            }
            if (chosen >= 0) {
              sl.targetPerchIdx = chosen
              sl.isHopping = true
              sl.hopTimerSec = 0
              const dist = perchAnchorsLocal[sl.currPerchIdx].distanceTo(perchAnchorsLocal[chosen])
              sl.hopDurationSec = Math.max(0.72, Math.min(1.25, 0.55 + dist * 0.22))
            } else {
              sl.dwellTimerSec = 2.6
            }
          }
        }
      }
    }
  }

  update(1 / 30, 0.8, 0.35)

  return {
    group,
    monkeys,
    perchAnchorsLocal,
    canopyPerchGroup,
    update,
    dispose: () => {
      for (const m of monkeys) m.dispose()
      disposeFaunaTracker(tracker)
    },
  }
}
