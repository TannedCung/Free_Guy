import * as THREE from 'three'
import {
  createGhibliGouacheMaterial,
  enforceGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'

// ============================================================================
// 1. ObjectSculptSpec (1:1 Mapped to docs/na_hang_ghibli_refs/nahang_water_buffalo_dog/sculpt_spec.json)
// ============================================================================

export const NAHANG_MAMMALS_SHOWCASE_SPEC: ObjectSculptSpec = {
  objectId: 'nahang_water_buffalo_dog',
  realWorldName: 'Đàn Trâu Bản Tày, Nghé Con, Cò Trắng Đậu Lưng & Chó Bắc Hà Xù (Na Hang)',
  boundsM: [8.4, 2.55, 6.4],
  topologyClasses: {
    terracedMeadowWallowPlinth: 'lofted-embankment',
    adultBuffaloContouredTorso: 'lathe-cylindrical',
    adultBuffaloHeadAndJawRig: 'lathe-cylindrical',
    sweptKeratinCrescentHorns: 'curved-ribbon',
    articulatedClovenHoofLegsAndTail: 'articulated-truss',
    symbioticPerchedCattleEgret: 'curved-ribbon',
    fuzzyTaupeCalfNgheCon: 'lathe-cylindrical',
    bacHaSpitzTorsoAndLionRuff: 'lathe-cylindrical',
    bacHaExpressiveHeadAndEars: 'lathe-cylindrical',
    bacHaPlumedTailAndSockedLegs: 'curved-ribbon',
  },
  detailInventory: {
    terracedMeadowWallowPlinth:
      '8.4m × 6.4m terraced emerald paddy-meadow & shallow muddy wallow diorama plinth with stone-edged terrace bund, cattail reeds, and slope-safe earth/stone skirt (y = -2.2m .. 0.0m)',
    adultBuffaloContouredTorso:
      'Adult Trâu Bản axial-lathed barrel torso (spineGroup) with muscular thoracic shoulder hump (u vai), prominent iliac hip ridge, mud-dappled slate-charcoal hide texture (getWaterBuffaloHideTexture), and pale Tày throat chevrons (vòng cổ khoang trắng)',
    adultBuffaloHeadAndJawRig:
      'Articulated bovine neck & broad skull (neckPivot -> headPivot) with dewlap fold, wet slate muzzle pad & sculpted nostrils, rhythmic cud-chewing jawPivot, Ghibli catchlight eyes, and fly-flicking leaf-shaped earL & earR',
    sweptKeratinCrescentHorns:
      'Symmetric wide outward-backward-inward swept crescent horns (CatmullRomCurve3 tapered TubeGeometry) wrapped in transverse growth-ring ridges (getHornkeratinRingTexture)',
    articulatedClovenHoofLegsAndTail:
      'Four 2-joint articulated buffalo legs (frontL, frontR, hindL, hindR: upperPivot -> lowerPivot -> cloven hoofMesh + fetlock tuft flush at y = 0.000m) plus multi-segment fly-swishing tail (tailBase -> tailTip + dark brush tuft)',
    symbioticPerchedCattleEgret:
      "Symbiotic white cattle egret (cattleEgretNode) perched atop the adult buffalo's spine ridge with slender dark legs, teardrop white plumage, S-curved egretNeckPivot, golden dagger beak, and balance-bobbing counter-pitch motion",
    fuzzyTaupeCalfNgheCon:
      "Leggier fuzzy grey-taupe Nghé Con water buffalo calf (getWaterBuffaloHideTexture('taupe_calf')) with soft pale-rimmed ears, cute budding horn cones, tufted tail, and grazing/walking 4-beat gait",
    bacHaSpitzTorsoAndLionRuff:
      'Fluffy Chó Bắc Hà highland spitz body (spineGroup) with layered painterly fur brushstrokes (getBacHaDogFurTexture), cream chest bib, and normal-softened multi-tuft lion-mane neck ruff (neckRuffGroup)',
    bacHaExpressiveHeadAndEars:
      'Expressive Ghibli highland dog head (headPivot) with dark button nose, muzzle blaze, happy panting jawPivot + pink tongue, warm catchlight eyes, and perked/semi-folded furry triangular earL & earR',
    bacHaPlumedTailAndSockedLegs:
      'High-curled plumed spitz tail (tailPivot with CatmullRomCurve3 TubeGeometry curl + feathered fur puffs) and four 2-joint cream-socked legs (frontL, frontR, hindL, hindR flush at y = 0.000m) executing diagonal trot & play-bow biomechanics',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_04 show lateral hillside grazing profiles of Trâu bản, a full left-side profile of a trotting Nghé con calf, a 3/4 rear-and-turned-head view of a wallowing slate-charcoal buffalo with a perched white cattle egret, and a 3/4 front-left portrait of a fluffy Chó Bắc Hà village dog. Unseen opposite flanks, ventral bellies, chest briskets, oral cavities, and cloven hoof / paw soles are reconstructed via bilateral anatomical symmetry: closed 360-degree axial LatheGeometry ribcages with organic cross-section modulation, symmetric left/right crescent horns, ears, and 2-joint limb chains resting flush at y = 0.000m, plus a full 360-degree battered stone-and-earth plinth skirt plunging to y = -2.2m.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/nahang_water_buffalo_dog/ref_01.jpg',
    'docs/na_hang_ghibli_refs/nahang_water_buffalo_dog/ref_02.jpg',
    'docs/na_hang_ghibli_refs/nahang_water_buffalo_dog/ref_03.jpg',
    'docs/na_hang_ghibli_refs/nahang_water_buffalo_dog/ref_04.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 34,
    elevationDeg: 19,
    distanceScale: 1.62,
  },
}

// ============================================================================
// 2. Public Types & Rig Contracts
// ============================================================================

export type WaterBuffaloHideVariant = 'slate_adult' | 'taupe_calf'
export type BacHaDogCoatVariant = 'sable_brown' | 'cinnamon_red' | 'black_tan'
export type WaterBuffaloBehavioralState = 'walking' | 'grazing' | 'looking_chewing'
export type BacHaDogBehavioralState = 'trotting' | 'happy_sniff_wag' | 'play_bow'

export interface ArticulatedQuadrupedLegNodes {
  upperPivot: THREE.Group
  lowerPivot: THREE.Group
  hoofMesh: THREE.Object3D
}

export interface WaterBuffaloRigOptions {
  isCalf?: boolean
  withPerchedEgret?: boolean
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface WaterBuffaloRigResult {
  group: THREE.Group
  bodyGroup: THREE.Group
  spineGroup: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  jawPivot: THREE.Group
  earL: THREE.Group
  earR: THREE.Group
  hornGroup: THREE.Group
  tailBase: THREE.Group
  tailTip: THREE.Group
  legs: {
    frontL: ArticulatedQuadrupedLegNodes
    frontR: ArticulatedQuadrupedLegNodes
    hindL: ArticulatedQuadrupedLegNodes
    hindR: ArticulatedQuadrupedLegNodes
  }
  cattleEgretNode: THREE.Group | null
  egretNeckPivot: THREE.Group | null
  namedNodes: Record<string, THREE.Object3D>
  getBehavioralState(): WaterBuffaloBehavioralState
  update(dt: number, elapsed: number, walkSpeedMps?: number, isGrazingOverride?: boolean): void
  dispose(): void
}

export interface BacHaVillageDogOptions {
  coat?: BacHaDogCoatVariant
  isPuppy?: boolean
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface BacHaVillageDogRigResult {
  group: THREE.Group
  bodyGroup: THREE.Group
  spineGroup: THREE.Group
  neckRuffGroup: THREE.Group
  headPivot: THREE.Group
  jawPivot: THREE.Group
  earL: THREE.Group
  earR: THREE.Group
  tailPivot: THREE.Group
  legs: {
    frontL: ArticulatedQuadrupedLegNodes
    frontR: ArticulatedQuadrupedLegNodes
    hindL: ArticulatedQuadrupedLegNodes
    hindR: ArticulatedQuadrupedLegNodes
  }
  namedNodes: Record<string, THREE.Object3D>
  getBehavioralState(): BacHaDogBehavioralState
  update(
    dt: number,
    elapsed: number,
    trotSpeedMps?: number,
    behaviorOverride?: BacHaDogBehavioralState
  ): void
  dispose(): void
}

export interface NaHangMammalHerdPackOptions {
  sharedUniforms?: GhibliShaderUniforms
  seed?: number
  getWalkableHeight?: (x: number, z: number) => number
  buffaloRouteXZ?: readonly [number, number][]
  dogRouteXZ?: readonly [number, number][]
}

export interface NaHangMammalHerdPackResult {
  group: THREE.Group
  buffaloes: WaterBuffaloRigResult[]
  dogs: BacHaVillageDogRigResult[]
  update(dt: number, elapsed: number): void
  dispose(): void
}

// ============================================================================
// 3. Zero-GC Module Scratch Objects & Math Helpers
// ============================================================================

const TWO_PI = Math.PI * 2
const _scratchPosA = new THREE.Vector3()
const _scratchPosB = new THREE.Vector3()
const _scratchTan = new THREE.Vector3()
const _scratchRingNorm = new THREE.Vector3()

function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  const clampedDt = Math.max(0, Math.min(0.1, dt))
  const alpha = 1.0 - Math.exp(-stiffness * clampedDt)
  return current + (target - current) * alpha
}

function expDampAngle(currentRad: number, targetRad: number, stiffness: number, dt: number): number {
  let diff = ((targetRad - currentRad + Math.PI) % TWO_PI) - Math.PI
  if (diff < -Math.PI) diff += TWO_PI
  const clampedDt = Math.max(0, Math.min(0.1, dt))
  return currentRad + diff * (1.0 - Math.exp(-stiffness * clampedDt))
}

function seededUnit(seed: number, salt: number): number {
  const x = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453123
  return x - Math.floor(x)
}

// ============================================================================
// 4. Cached & SSR-Safe Procedural Matte Gouache CanvasTextures
// ============================================================================

const _buffaloHideTexCache = new Map<WaterBuffaloHideVariant, THREE.Texture>()
let _hornKeratinTexCache: THREE.Texture | null = null
const _dogFurTexCache = new Map<BacHaDogCoatVariant, THREE.Texture>()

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
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

/**
 * Weathered slate-charcoal ('slate_adult') or fuzzy warm grey-taupe ('taupe_calf') hide
 * with subtle skin folds, dried valley mud dapple on lower flanks, and pale Tày throat chevron
 * (`vòng cổ khoang trắng`, ref_01.jpg..ref_03.jpg).
 */
export function getWaterBuffaloHideTexture(
  variant: WaterBuffaloHideVariant = 'slate_adult'
): THREE.Texture {
  const cached = _buffaloHideTexCache.get(variant)
  if (cached) return cached

  if (typeof document === 'undefined') {
    const fallback = createSsrFallbackTexture(variant === 'slate_adult' ? '#43464b' : '#8b8278')
    _buffaloHideTexCache.set(variant, fallback)
    return fallback
  }

  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = createSsrFallbackTexture(variant === 'slate_adult' ? '#43464b' : '#8b8278')
    _buffaloHideTexCache.set(variant, fallback)
    return fallback
  }

  const isAdult = variant === 'slate_adult'
  const grad = ctx.createLinearGradient(0, 0, 0, 256)
  if (isAdult) {
    // v=0 ventral belly -> v=0.5 lateral flank -> v=1.0 dorsal spine ridge
    grad.addColorStop(0.0, '#5a534a')
    grad.addColorStop(0.32, '#494b4f')
    grad.addColorStop(0.72, '#3d4046')
    grad.addColorStop(1.0, '#4f545c')
  } else {
    grad.addColorStop(0.0, '#b8aea1')
    grad.addColorStop(0.35, '#968c82')
    grad.addColorStop(0.75, '#837a71')
    grad.addColorStop(1.0, '#787068')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)

  // Gouache hide brushstrokes / fuzzy calf coat hairs
  for (let i = 0; i < 420; i++) {
    const u = seededUnit(i, 11) * 256
    const v = seededUnit(i, 23) * 256
    const len = isAdult ? 10 + seededUnit(i, 37) * 18 : 7 + seededUnit(i, 37) * 12
    const thick = isAdult ? 2.2 : 1.5
    ctx.strokeStyle = isAdult
      ? i % 3 === 0
        ? 'rgba(88, 92, 98, 0.26)'
        : 'rgba(44, 47, 52, 0.28)'
      : i % 2 === 0
        ? 'rgba(176, 166, 154, 0.32)'
        : 'rgba(108, 99, 90, 0.26)'
    ctx.lineWidth = thick
    ctx.beginPath()
    ctx.moveTo(u, v)
    ctx.lineTo(u + len * 0.85, v + (seededUnit(i, 51) - 0.5) * 5)
    ctx.stroke()
  }

  // Subtle transverse skin-fold creases along neck & shoulder (u = 0.62..0.94)
  ctx.strokeStyle = isAdult ? 'rgba(34, 36, 40, 0.34)' : 'rgba(92, 84, 76, 0.22)'
  ctx.lineWidth = 1.8
  for (let k = 0; k < 14; k++) {
    const x = 152 + k * 6.8 + seededUnit(k, 71) * 3
    ctx.beginPath()
    ctx.moveTo(x, 28)
    ctx.quadraticCurveTo(x - 4, 128, x + 2, 226)
    ctx.stroke()
  }

  // Dried valley mud dapple on lower flanks & belly (ref_01.jpg & ref_03.jpg)
  for (let m = 0; m < 68; m++) {
    const mx = seededUnit(m, 91) * 256
    const my = 148 + seededUnit(m, 103) * 104
    const rx = 5 + seededUnit(m, 117) * 14
    const ry = 3 + seededUnit(m, 131) * 8
    ctx.fillStyle = isAdult ? 'rgba(116, 104, 86, 0.24)' : 'rgba(158, 144, 126, 0.20)'
    ctx.beginPath()
    ctx.ellipse(mx, my, rx, ry, (seededUnit(m, 149) - 0.5) * 0.6, 0, TWO_PI)
    ctx.fill()
  }

  // Characteristic Tày water-buffalo pale throat chevrons (`vòng cổ khoang trắng`) on ventral neck
  ctx.strokeStyle = isAdult ? 'rgba(214, 206, 190, 0.72)' : 'rgba(228, 220, 208, 0.62)'
  ctx.lineWidth = 6.5
  ctx.beginPath()
  ctx.moveTo(206, 188)
  ctx.quadraticCurveTo(220, 244, 234, 188)
  ctx.stroke()
  ctx.lineWidth = 4.5
  ctx.beginPath()
  ctx.moveTo(188, 196)
  ctx.quadraticCurveTo(200, 238, 212, 196)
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

  // u=0 heavy weathered horn base -> u=1 dense dark slate horn tip
  const baseGrad = ctx.createLinearGradient(0, 0, 256, 0)
  baseGrad.addColorStop(0.0, '#66625a')
  baseGrad.addColorStop(0.55, '#4b4b4c')
  baseGrad.addColorStop(0.85, '#35373b')
  baseGrad.addColorStop(1.0, '#282a2e')
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, 0, 256, 128)

  // Transverse growth-ring ridges (strongest on basal 78% of horn, smooth near tip)
  for (let r = 0; r < 26; r++) {
    const x = 6 + r * 7.6
    const fade = Math.max(0.08, 1.0 - r / 27)
    ctx.fillStyle = `rgba(136, 131, 120, ${(0.42 * fade).toFixed(3)})`
    ctx.fillRect(x, 0, 2.8, 128)
    ctx.fillStyle = `rgba(32, 34, 38, ${(0.48 * fade).toFixed(3)})`
    ctx.fillRect(x + 2.8, 0, 2.2, 128)
  }

  // Fine longitudinal keratin striations
  for (let s = 0; s < 90; s++) {
    const y = seededUnit(s, 17) * 128
    ctx.strokeStyle = s % 2 === 0 ? 'rgba(112, 108, 98, 0.16)' : 'rgba(36, 38, 42, 0.18)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(256, y + (seededUnit(s, 29) - 0.5) * 6)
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
 * Layered Studio Ghibli painterly fur brushstrokes for Northern Vietnam `Chó Bắc Hà` spitz dogs
 * with warm undercoat and cream chest/ventral markings (ref_04.jpg).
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
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = createSsrFallbackTexture(fallbackHex)
    _dogFurTexCache.set(coat, fallback)
    return fallback
  }

  // Top of canvas (v=1 dorsal saddle) -> bottom of canvas (v=0 cream chest/belly undercoat)
  const grad = ctx.createLinearGradient(0, 0, 0, 256)
  if (coat === 'cinnamon_red') {
    grad.addColorStop(0.0, '#874122')
    grad.addColorStop(0.48, '#a95b34')
    grad.addColorStop(0.78, '#c98552')
    grad.addColorStop(1.0, '#e6d8c2')
  } else if (coat === 'black_tan') {
    grad.addColorStop(0.0, '#2b282c')
    grad.addColorStop(0.52, '#3a3436')
    grad.addColorStop(0.78, '#9e6436')
    grad.addColorStop(1.0, '#e0d2bc')
  } else {
    // 'sable_brown' (ref_04.jpg)
    grad.addColorStop(0.0, '#3b2b1f')
    grad.addColorStop(0.45, '#593e2a')
    grad.addColorStop(0.76, '#7f5738')
    grad.addColorStop(1.0, '#dfd1ba')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)

  // Painterly double-coat fur tufts swept rear-to-front
  for (let i = 0; i < 520; i++) {
    const x = seededUnit(i, 13) * 256
    const y = seededUnit(i, 31) * 256
    const isVentral = y > 186
    if (isVentral) {
      ctx.strokeStyle = 'rgba(234, 222, 202, 0.46)'
    } else if (coat === 'cinnamon_red') {
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(218, 146, 92, 0.34)' : 'rgba(116, 52, 26, 0.30)'
    } else if (coat === 'black_tan') {
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(174, 112, 62, 0.30)' : 'rgba(34, 31, 35, 0.34)'
    } else {
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(148, 102, 64, 0.34)' : 'rgba(46, 33, 24, 0.32)'
    }
    ctx.lineWidth = 2.1
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x - 6, y + 3, x - 13, y + (seededUnit(i, 47) - 0.3) * 7)
    ctx.stroke()
  }

  // Fluffy cream-buff chest bib patch on anterior-ventral region (u > 0.68, y > 150)
  const bibGrad = ctx.createRadialGradient(224, 214, 6, 220, 210, 62)
  bibGrad.addColorStop(0.0, 'rgba(236, 226, 208, 0.88)')
  bibGrad.addColorStop(1.0, 'rgba(236, 226, 208, 0.0)')
  ctx.fillStyle = bibGrad
  ctx.fillRect(150, 140, 106, 116)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  _dogFurTexCache.set(coat, tex)
  return tex
}

// ============================================================================
// 5. Organic img2threejs Sculpting Geometry Helpers (Zero Box-Soup!)
// ============================================================================

interface AxialTorsoProfileParams {
  lengthZ: number
  zCenterOffset: number
  profileRadii: readonly [number, number][] // [t in 0..1 rear->front, baseRadius]
  widthAspectX: number
  dorsalAspectY: number
  ventralAspectY: number
  shoulderHumpHeight: number
  shoulderHumpT: number
  hipRidgeHeight: number
  radialSegments?: number
}

function buildContouredAxialTorsoGeometry(p: AxialTorsoProfileParams): THREE.BufferGeometry {
  const halfL = p.lengthZ * 0.5
  const lathePts: THREE.Vector2[] = p.profileRadii.map(
    ([t, r]) => new THREE.Vector2(Math.max(0.004, r), (t - 0.5) * p.lengthZ)
  )
  const geo = new THREE.LatheGeometry(lathePts, p.radialSegments ?? 20)
  // Rotate +Y lathe axis -> +Z creature spine axis (t=0 rear croup, t=1 front brisket)
  geo.rotateX(Math.PI * 0.5)

  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute
  const maxRefY = Math.max(0.08, p.lengthZ * 0.28)

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    let y = pos.getY(i)
    const zRaw = pos.getZ(i)
    const t = Math.max(0, Math.min(1, (zRaw + halfL) / p.lengthZ))

    // Taper width slightly at croup & brisket while keeping full rounded ribcage barrel
    const barrelBell = Math.sin(Math.pow(t, 0.88) * Math.PI)
    x *= p.widthAspectX * (0.82 + 0.24 * barrelBell)

    if (y >= 0) {
      y *= p.dorsalAspectY
      // Muscular thoracic shoulder hump (`u vai`) centered at shoulderHumpT
      const humpDist = (t - p.shoulderHumpT) / 0.16
      const hump = Math.exp(-humpDist * humpDist) * p.shoulderHumpHeight
      // Twin iliac hip bone ridge (`xương hông` in ref_03.jpg) near t = 0.19
      const hipDist = (t - 0.19) / 0.11
      const lateralHip = Math.min(1.0, Math.abs(x) / Math.max(0.05, maxRefY * 0.45))
      const hipRidge =
        Math.exp(-hipDist * hipDist) * p.hipRidgeHeight * (0.45 + 0.65 * lateralHip)
      y += (hump + hipRidge) * Math.max(0.2, y / Math.max(0.04, maxRefY * 0.6))
    } else {
      // Deep barrel belly (`bụng trâu`) that tucks up toward the inguinal groin (t ~ 0.24)
      const bellySag = Math.exp(-Math.pow((t - 0.54) / 0.28, 2))
      y *= p.ventralAspectY * (0.76 + 0.34 * bellySag)
    }

    const z = zRaw + p.zCenterOffset
    pos.setXYZ(i, x, y, z)

    const vCoord = Math.max(0.02, Math.min(0.98, 0.5 + (y / (maxRefY * 1.35)) * 0.5))
    uv.setXY(i, t, vCoord)
  }

  pos.needsUpdate = true
  uv.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds a closed, smoothly tapered curved tube along a `CatmullRomCurve3` with optional oval
 * cross-section (`ovalAspectY`), ideal for ribbed crescent horns, S-curved egret necks, and tails.
 */
function buildTaperedCurveTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  baseRadius: number,
  tipRadius: number,
  radialSegments = 12,
  ovalAspectY = 1.0
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false)
  const ringCols = radialSegments + 1
  const totalRings = tubularSegments + 3 // +2 for closed start/end caps
  const positions = new Float32Array(totalRings * ringCols * 3)
  const uvs = new Float32Array(totalRings * ringCols * 2)
  const indices: number[] = []

  for (let r = 0; r < totalRings; r++) {
    const isStartCap = r === 0
    const isEndCap = r === totalRings - 1
    const segIdx = isStartCap ? 0 : isEndCap ? tubularSegments : r - 1
    const u = segIdx / tubularSegments
    curve.getPointAt(u, _scratchPosA)

    const radiusProfile = baseRadius + (tipRadius - baseRadius) * Math.pow(u, 0.82)
    const rad = isStartCap || isEndCap ? 0.0004 : radiusProfile
    const N = frames.normals[segIdx]
    const B = frames.binormals[segIdx]

    for (let j = 0; j < ringCols; j++) {
      const v = j / radialSegments
      const phi = v * TWO_PI
      const cosP = Math.cos(phi)
      const sinP = Math.sin(phi) * ovalAspectY
      _scratchRingNorm.set(
        N.x * cosP + B.x * sinP,
        N.y * cosP + B.y * sinP,
        N.z * cosP + B.z * sinP
      )
      const idx = r * ringCols + j
      positions[idx * 3 + 0] = _scratchPosA.x + _scratchRingNorm.x * rad
      positions[idx * 3 + 1] = _scratchPosA.y + _scratchRingNorm.y * rad
      positions[idx * 3 + 2] = _scratchPosA.z + _scratchRingNorm.z * rad
      uvs[idx * 2 + 0] = u
      uvs[idx * 2 + 1] = v
    }
  }

  for (let r = 0; r < totalRings - 1; r++) {
    for (let j = 0; j < radialSegments; j++) {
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
  geo.computeVertexNormals()
  return geo
}

/**
 * Normal-transfer plush fur tuft softener: blends mesh normals radially outward from `center`
 * so overlapping fur puffs shade like cloud-soft Studio Ghibli double-coat fur (`ref_04.jpg`).
 */
function softenFurClusterNormals(
  geo: THREE.BufferGeometry,
  centerX: number,
  centerY: number,
  centerZ: number,
  blend = 0.58
): THREE.BufferGeometry {
  geo.computeVertexNormals()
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

// ============================================================================
// 6. Hero Creature 1: Trâu Bản Tày & Nghé Con (`createWaterBuffaloRig`)
// ============================================================================

function buildClovenHoofGroup(
  hoofRadius: number,
  hoofHeight: number,
  soleLocalY: number,
  hoofMat: THREE.MeshStandardMaterial,
  fetlockMat: THREE.MeshStandardMaterial,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const hoofGroup = new THREE.Group()
  hoofGroup.name = 'clovenHoofMesh'
  // Position group at soleLocalY so local y=0 inside hoofGroup IS the exact ground-contact sole!
  hoofGroup.position.y = soleLocalY

  // Left & right cloven keratin toes (`móng chẻ đôi`) with flat bottom at y = 0.000m
  const toeGeo = trackGeo(
    new THREE.CylinderGeometry(hoofRadius * 0.42, hoofRadius * 0.52, hoofHeight, 9)
  )
  for (const side of [-1, 1]) {
    const toe = new THREE.Mesh(toeGeo, hoofMat)
    toe.position.set(side * hoofRadius * 0.44, hoofHeight * 0.5, hoofRadius * 0.16)
    toe.scale.set(0.88, 1.0, 1.28)
    toe.castShadow = true
    toe.receiveShadow = true
    hoofGroup.add(toe)
  }

  // Rear pastern / fetlock hair tuft (`lông cổ móng`) + dewclaw nubs above sole
  const fetlockGeo = trackGeo(
    new THREE.CylinderGeometry(hoofRadius * 0.68, hoofRadius * 0.82, hoofHeight * 0.72, 10)
  )
  const fetlock = new THREE.Mesh(fetlockGeo, fetlockMat)
  fetlock.position.set(0, hoofHeight * 1.08, -hoofRadius * 0.08)
  fetlock.castShadow = true
  hoofGroup.add(fetlock)

  return hoofGroup
}

export function createWaterBuffaloRig(options: WaterBuffaloRigOptions = {}): WaterBuffaloRigResult {
  const isCalf = Boolean(options.isCalf)
  const withPerchedEgret = Boolean(options.withPerchedEgret && !isCalf)
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? (isCalf ? 209 : 107)
  const sharedUniforms = options.sharedUniforms

  const localGeos: THREE.BufferGeometry[] = []
  const localMats: THREE.MeshStandardMaterial[] = []
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    localGeos.push(g)
    return g
  }
  const makeMat = (
    color: THREE.ColorRepresentation,
    roughness = 0.84,
    map: THREE.Texture | null = null
  ): THREE.MeshStandardMaterial => {
    const m = createGhibliGouacheMaterial({
      color,
      map,
      roughness,
      metalness: 0.02,
      sharedUniforms,
      brushScale: 1.4,
      brushStrength: map ? 0.05 : 0.08,
    })
    localMats.push(m)
    return m
  }

  const hideTex = getWaterBuffaloHideTexture(isCalf ? 'taupe_calf' : 'slate_adult')
  const hideMat = makeMat('#ffffff', isCalf ? 0.89 : 0.83, hideTex)
  const limbLowerMat = makeMat(isCalf ? '#504b46' : '#383b40', 0.86)
  const hoofMat = makeMat('#2c2e33', 0.78)
  const muzzleMat = makeMat('#31343a', 0.75)
  const innerEarMat = makeMat(isCalf ? '#d5cabe' : '#9e958d', 0.88)
  const chevronMat = makeMat('#d9d0c1', 0.86)
  const hairTuftMat = makeMat('#2c2a29', 0.91)
  const eyeDarkMat = makeMat('#221b18', 0.74)
  const eyeCatchMat = makeMat('#fcf9f0', 0.74)
  const hornMat = makeMat(
    isCalf ? '#5a554f' : '#ffffff',
    0.78,
    isCalf ? null : getHornkeratinRingTexture()
  )

  const group = new THREE.Group()
  group.name = isCalf ? 'NgheConWaterBuffaloCalf' : 'TrauBanWaterBuffaloAdult'
  group.scale.setScalar(dioramaScale)

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'bodyGroup'
  group.add(bodyGroup)

  // Canonical anatomical dimensions (meters)
  const spineY = isCalf ? 0.68 : 0.94
  const torsoLen = isCalf ? 0.98 : 1.62
  const baseRad = isCalf ? 0.21 : 0.36

  // Pass 1 & 2: Sculpted Axial Lathe Torso (`spineGroup`)
  const spineGroup = new THREE.Group()
  spineGroup.name = 'spineGroup'
  spineGroup.position.set(0, spineY, 0)
  bodyGroup.add(spineGroup)

  const torsoGeo = trackGeo(
    buildContouredAxialTorsoGeometry({
      lengthZ: torsoLen,
      zCenterOffset: 0.0,
      profileRadii: [
        [0.0, baseRad * 0.24],
        [0.08, baseRad * 0.68],
        [0.2, baseRad * 0.92],
        [0.42, baseRad * 1.04],
        [0.62, baseRad * 1.02],
        [0.78, baseRad * 0.94],
        [0.92, baseRad * 0.68],
        [1.0, baseRad * 0.28],
      ],
      widthAspectX: isCalf ? 0.96 : 1.08,
      dorsalAspectY: isCalf ? 0.94 : 0.98,
      ventralAspectY: isCalf ? 0.98 : 1.08,
      shoulderHumpHeight: isCalf ? 0.048 : 0.135,
      shoulderHumpT: 0.76,
      hipRidgeHeight: isCalf ? 0.025 : 0.072,
      radialSegments: 22,
    })
  )
  const torsoMesh = new THREE.Mesh(torsoGeo, hideMat)
  torsoMesh.name = 'contouredBarrelTorso'
  torsoMesh.castShadow = true
  torsoMesh.receiveShadow = true
  spineGroup.add(torsoMesh)

  // Pale Tày throat crescent collar (`vòng cổ khoang trắng`) on anterior brisket
  const chevronRadius = isCalf ? 0.135 : 0.235
  const chevronTube = isCalf ? 0.012 : 0.019
  const chevronGeo = trackGeo(new THREE.TorusGeometry(chevronRadius, chevronTube, 7, 16, Math.PI * 0.85))
  const throatChevron = new THREE.Mesh(chevronGeo, chevronMat)
  throatChevron.name = 'tayThroatChevron'
  throatChevron.rotation.set(0.38, 0, -Math.PI * 0.925)
  throatChevron.position.set(0, isCalf ? -0.02 : -0.03, torsoLen * 0.43)
  spineGroup.add(throatChevron)

  // Articulated Neck (`neckPivot`) + Dewlap Fold (`yếm cổ`)
  const neckPivot = new THREE.Group()
  neckPivot.name = 'neckPivot'
  neckPivot.position.set(0, isCalf ? 0.03 : -0.02, torsoLen * 0.42)
  spineGroup.add(neckPivot)

  const neckLen = isCalf ? 0.26 : 0.44
  const neckLathePts = [
    new THREE.Vector2(baseRad * 0.58, 0.0),
    new THREE.Vector2(baseRad * 0.54, neckLen * 0.35),
    new THREE.Vector2(baseRad * 0.45, neckLen * 0.75),
    new THREE.Vector2(baseRad * 0.36, neckLen),
  ]
  const neckGeo = trackGeo(new THREE.LatheGeometry(neckLathePts, 16))
  neckGeo.rotateX(Math.PI * 0.44)
  const neckMesh = new THREE.Mesh(neckGeo, hideMat)
  neckMesh.scale.set(0.86, 1.06, 1.0)
  neckMesh.castShadow = true
  neckMesh.receiveShadow = true
  neckPivot.add(neckMesh)

  // Dewlap skin fold under neck
  const dewlapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -baseRad * 0.42, 0.02),
    new THREE.Vector3(0, -baseRad * 0.5, neckLen * 0.48),
    new THREE.Vector3(0, -baseRad * 0.34, neckLen * 0.92),
  ])
  const dewlapGeo = trackGeo(
    buildTaperedCurveTubeGeometry(dewlapCurve, 10, baseRad * 0.16, baseRad * 0.07, 8, 1.45)
  )
  const dewlapMesh = new THREE.Mesh(dewlapGeo, hideMat)
  dewlapMesh.scale.set(0.46, 1.0, 1.0)
  neckPivot.add(dewlapMesh)

  // Articulated Head, Snout, Wet Muzzle, Jaw, Leaf Ears & Swept Crescent Horns (`headPivot`)
  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, neckLen * 0.16, neckLen * 0.92)
  neckPivot.add(headPivot)

  const headScale = isCalf ? 0.66 : 1.0
  const skullPts = [
    new THREE.Vector2(0.02, -0.11 * headScale),
    new THREE.Vector2(0.155 * headScale, -0.05 * headScale),
    new THREE.Vector2(0.165 * headScale, 0.06 * headScale),
    new THREE.Vector2(0.135 * headScale, 0.19 * headScale),
    new THREE.Vector2(0.108 * headScale, 0.31 * headScale),
    new THREE.Vector2(0.088 * headScale, 0.39 * headScale),
    new THREE.Vector2(0.01, 0.41 * headScale),
  ]
  const skullGeo = trackGeo(new THREE.LatheGeometry(skullPts, 16))
  skullGeo.rotateX(Math.PI * 0.62)
  const skullMesh = new THREE.Mesh(skullGeo, hideMat)
  skullMesh.scale.set(0.94, 0.86, 1.0)
  skullMesh.castShadow = true
  skullMesh.receiveShadow = true
  headPivot.add(skullMesh)

  // Coarse dark forehead hair tuft between horn bases (ref_03.jpg)
  const pollTuftGeo = trackGeo(
    softenFurClusterNormals(new THREE.DodecahedronGeometry(0.078 * headScale, 1), 0, -0.03, 0, 0.6)
  )
  const pollTuft = new THREE.Mesh(pollTuftGeo, hairTuftMat)
  pollTuft.scale.set(1.25, 0.62, 1.05)
  pollTuft.position.set(0, 0.105 * headScale, 0.01 * headScale)
  headPivot.add(pollTuft)

  // Broad dewy muzzle pad (`mõm ướt`) + sculpted nostrils (ref_03.jpg)
  const muzzlePadGeo = trackGeo(new THREE.SphereGeometry(0.096 * headScale, 14, 10))
  const muzzlePad = new THREE.Mesh(muzzlePadGeo, muzzleMat)
  muzzlePad.scale.set(1.14, 0.72, 0.78)
  muzzlePad.position.set(0, -0.145 * headScale, 0.355 * headScale)
  muzzlePad.castShadow = true
  headPivot.add(muzzlePad)

  const nostrilGeo = trackGeo(new THREE.SphereGeometry(0.022 * headScale, 8, 6))
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(nostrilGeo, eyeDarkMat)
    nostril.scale.set(0.75, 1.15, 0.6)
    nostril.position.set(side * 0.056 * headScale, -0.135 * headScale, 0.408 * headScale)
    nostril.rotation.z = side * -0.35
    headPivot.add(nostril)

    // Expressive Ghibli eye + catchlight
    const eye = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.028 * headScale, 10, 8)),
      eyeDarkMat
    )
    eye.position.set(side * 0.128 * headScale, 0.015 * headScale, 0.135 * headScale)
    headPivot.add(eye)

    const catchlight = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.009 * headScale, 6, 6)),
      eyeCatchMat
    )
    catchlight.position.set(side * 0.149 * headScale, 0.024 * headScale, 0.148 * headScale)
    headPivot.add(catchlight)
  }

  // Articulated Lower Jaw (`jawPivot`) for rhythmic cud-chewing
  const jawPivot = new THREE.Group()
  jawPivot.name = 'jawPivot'
  jawPivot.position.set(0, -0.075 * headScale, 0.08 * headScale)
  headPivot.add(jawPivot)

  const jawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.048 * headScale, 0.14 * headScale),
    new THREE.Vector3(0, -0.082 * headScale, 0.275 * headScale),
  ])
  const jawGeo = trackGeo(
    buildTaperedCurveTubeGeometry(jawCurve, 10, 0.078 * headScale, 0.052 * headScale, 10, 0.68)
  )
  const jawMesh = new THREE.Mesh(jawGeo, muzzleMat)
  jawMesh.castShadow = true
  jawPivot.add(jawMesh)

  // Leaf-Shaped Ears (`earL` & `earR` pivots — fly-flicking pinnae, ref_02.jpg & ref_03.jpg)
  const buildLeafEar = (sideSign: number, name: string): THREE.Group => {
    const earPivot = new THREE.Group()
    earPivot.name = name
    earPivot.position.set(sideSign * 0.142 * headScale, 0.032 * headScale, 0.005 * headScale)

    const outerPts = [
      new THREE.Vector2(0.015 * headScale, 0),
      new THREE.Vector2(0.052 * headScale, 0.065 * headScale),
      new THREE.Vector2(0.058 * headScale, 0.145 * headScale),
      new THREE.Vector2(0.028 * headScale, 0.215 * headScale),
      new THREE.Vector2(0.004 * headScale, 0.235 * headScale),
    ]
    const earOuterGeo = trackGeo(new THREE.LatheGeometry(outerPts, 10))
    earOuterGeo.rotateZ(sideSign * -Math.PI * 0.48)
    const earOuter = new THREE.Mesh(earOuterGeo, hideMat)
    earOuter.scale.set(1.0, 0.42, 0.85)
    earOuter.castShadow = true
    earPivot.add(earOuter)

    const earInner = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.044 * headScale, 10, 8)),
      innerEarMat
    )
    earInner.scale.set(1.85, 0.24, 0.72)
    earInner.position.set(sideSign * 0.11 * headScale, -0.008 * headScale, 0.018 * headScale)
    earPivot.add(earInner)

    headPivot.add(earPivot)
    return earPivot
  }
  const earL = buildLeafEar(1, 'earL')
  const earR = buildLeafEar(-1, 'earR')

  // Swept Keratin Crescent Horns (`hornGroup`: full ribbed crescent for adult, budding cones for calf!)
  const hornGroup = new THREE.Group()
  hornGroup.name = 'sweptKeratinCrescentHorns'
  hornGroup.position.set(0, 0.088 * headScale, -0.01 * headScale)
  headPivot.add(hornGroup)

  for (const side of [-1, 1]) {
    if (isCalf) {
      // Cute short budding horn cones (`sừng nhú`, ref_02.jpg)
      const budCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.068, 0.0, 0.0),
        new THREE.Vector3(side * 0.115, 0.026, -0.035),
        new THREE.Vector3(side * 0.132, 0.052, -0.075),
      ])
      const budGeo = trackGeo(buildTaperedCurveTubeGeometry(budCurve, 10, 0.026, 0.007, 9, 0.85))
      const budMesh = new THREE.Mesh(budGeo, hornMat)
      budMesh.castShadow = true
      hornGroup.add(budMesh)
    } else {
      // Wide outward-backward-inward ribbed crescent sweep (`sừng lưỡi liềm`, ref_03.jpg)
      const crescentCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.095, 0.0, 0.01),
        new THREE.Vector3(side * 0.31, -0.015, -0.04),
        new THREE.Vector3(side * 0.46, 0.035, -0.17),
        new THREE.Vector3(side * 0.43, 0.135, -0.31),
        new THREE.Vector3(side * 0.28, 0.225, -0.35),
      ])
      const hornGeo = trackGeo(
        buildTaperedCurveTubeGeometry(crescentCurve, 22, 0.058, 0.009, 12, 0.72)
      )
      const hornMesh = new THREE.Mesh(hornGeo, hornMat)
      hornMesh.name = side > 0 ? 'crescentHornL' : 'crescentHornR'
      hornMesh.castShadow = true
      hornMesh.receiveShadow = true
      hornGroup.add(hornMesh)
    }
  }

  // Multi-Segment Swishing Tail (`tailBase -> tailTip` + dark brushy `tailTuft`)
  const tailBase = new THREE.Group()
  tailBase.name = 'tailBase'
  tailBase.position.set(0, isCalf ? 0.09 : 0.13, -torsoLen * 0.48)
  spineGroup.add(tailBase)

  const tailSegLen = isCalf ? 0.22 : 0.34
  const upperTailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -tailSegLen * 0.48, -0.055),
    new THREE.Vector3(0, -tailSegLen, -0.065),
  ])
  const upperTailMesh = new THREE.Mesh(
    trackGeo(
      buildTaperedCurveTubeGeometry(
        upperTailCurve,
        10,
        isCalf ? 0.024 : 0.036,
        isCalf ? 0.015 : 0.022,
        8
      )
    ),
    hideMat
  )
  upperTailMesh.castShadow = true
  tailBase.add(upperTailMesh)

  const tailTip = new THREE.Group()
  tailTip.name = 'tailTip'
  tailTip.position.set(0, -tailSegLen, -0.065)
  tailBase.add(tailTip)

  const lowerTailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -tailSegLen * 0.65, -0.012),
  ])
  const lowerTailMesh = new THREE.Mesh(
    trackGeo(
      buildTaperedCurveTubeGeometry(
        lowerTailCurve,
        8,
        isCalf ? 0.015 : 0.022,
        isCalf ? 0.011 : 0.015,
        8
      )
    ),
    limbLowerMat
  )
  tailTip.add(lowerTailMesh)

  const tuftPts = [
    new THREE.Vector2(0.004, 0),
    new THREE.Vector2(isCalf ? 0.028 : 0.042, -0.05),
    new THREE.Vector2(isCalf ? 0.022 : 0.032, -0.12),
    new THREE.Vector2(0.002, isCalf ? -0.15 : -0.19),
  ]
  const tailTuft = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(tuftPts, 10)), hairTuftMat)
  tailTuft.name = 'tailTuft'
  tailTuft.position.set(0, -tailSegLen * 0.62, -0.012)
  tailTuft.castShadow = true
  tailTip.add(tailTuft)

  // 4 Multi-Joint Articulated Legs (`frontL`, `frontR`, `hindL`, `hindR`)
  // CRITICAL INVARIANT: At rest (rotations = 0), hipY - upperLen - lowerLen === 0.000m EXACTLY!
  const buildBuffaloLeg = (isFront: boolean, sideSign: number, legName: string): ArticulatedQuadrupedLegNodes => {
    const hipY = isFront ? (isCalf ? 0.58 : 0.76) : isCalf ? 0.6 : 0.8
    const upperLen = isFront ? (isCalf ? 0.29 : 0.38) : isCalf ? 0.3 : 0.41
    const lowerLen = hipY - upperLen // Exact floating-point complement -> sole at y = 0.000m!
    const xOff = (isFront ? (isCalf ? 0.14 : 0.22) : isCalf ? 0.15 : 0.23) * sideSign
    const zOff = isFront ? torsoLen * 0.32 : -torsoLen * 0.34

    const upperPivot = new THREE.Group()
    upperPivot.name = `${legName}_upperPivot`
    upperPivot.position.set(xOff, hipY, zOff)
    bodyGroup.add(upperPivot)

    const topR = isFront ? (isCalf ? 0.078 : 0.128) : isCalf ? 0.092 : 0.155
    const midR = isCalf ? 0.048 : 0.076
    const upperPts = [
      new THREE.Vector2(0.01, 0.04),
      new THREE.Vector2(topR, -0.04),
      new THREE.Vector2(topR * 0.84, -upperLen * 0.55),
      new THREE.Vector2(midR, -upperLen),
    ]
    const upperMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(upperPts, 12)), hideMat)
    upperMesh.scale.set(0.86, 1.0, isFront ? 1.05 : 1.22)
    upperMesh.castShadow = true
    upperMesh.receiveShadow = true
    upperPivot.add(upperMesh)

    const lowerPivot = new THREE.Group()
    lowerPivot.name = `${legName}_lowerPivot`
    lowerPivot.position.set(0, -upperLen, 0)
    upperPivot.add(lowerPivot)

    // Knee / Hock joint bulb
    const jointBulb = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(midR * 0.96, 10, 8)),
      limbLowerMat
    )
    lowerPivot.add(jointBulb)

    const hoofH = isCalf ? 0.052 : 0.068
    const hoofR = isCalf ? 0.044 : 0.064
    const cannonLen = lowerLen - hoofH * 0.85
    const cannonGeo = trackGeo(
      new THREE.CylinderGeometry(midR * 0.82, hoofR * 0.72, cannonLen, 10)
    )
    const cannonMesh = new THREE.Mesh(cannonGeo, limbLowerMat)
    cannonMesh.position.y = -cannonLen * 0.5
    cannonMesh.castShadow = true
    lowerPivot.add(cannonMesh)

    const hoofMesh = buildClovenHoofGroup(
      hoofR,
      hoofH,
      -lowerLen,
      hoofMat,
      limbLowerMat,
      trackGeo
    )
    lowerPivot.add(hoofMesh)

    return { upperPivot, lowerPivot, hoofMesh }
  }

  const legs = {
    frontL: buildBuffaloLeg(true, 1, 'frontL'),
    frontR: buildBuffaloLeg(true, -1, 'frontR'),
    hindL: buildBuffaloLeg(false, 1, 'hindL'),
    hindR: buildBuffaloLeg(false, -1, 'hindR'),
  }

  // Optional Symbiotic Perched White Cattle Egret (`withPerchedEgret: true`, ref_03.jpg)
  let cattleEgretNode: THREE.Group | null = null
  let egretNeckPivot: THREE.Group | null = null

  if (withPerchedEgret) {
    const egretWhiteMat = makeMat('#f6f4ec', 0.84)
    const egretWingMat = makeMat('#ece9de', 0.85)
    const egretBeakMat = makeMat('#dfa135', 0.76)

    cattleEgretNode = new THREE.Group()
    cattleEgretNode.name = 'cattleEgretNode'
    // Seated flush atop the adult buffalo's dorsal lumbar/thoracic spine ridge (ref_03.jpg)
    cattleEgretNode.position.set(0, baseRad * 0.98, -0.08)
    spineGroup.add(cattleEgretNode)

    // Slender avian tarsus legs + gripping toes clasping the spine ridge
    const tarsusGeo = trackGeo(new THREE.CylinderGeometry(0.0085, 0.007, 0.19, 7))
    const toeGeo = trackGeo(new THREE.CylinderGeometry(0.0035, 0.002, 0.055, 5))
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
    }

    // Streamlined white teardrop avian body + folded wings (pitched upright like ref_03.jpg)
    const egretBodyPts = [
      new THREE.Vector2(0.004, -0.17),
      new THREE.Vector2(0.038, -0.09),
      new THREE.Vector2(0.068, 0.0),
      new THREE.Vector2(0.072, 0.07),
      new THREE.Vector2(0.042, 0.14),
      new THREE.Vector2(0.006, 0.16),
    ]
    const egretBodyGeo = trackGeo(new THREE.LatheGeometry(egretBodyPts, 14))
    egretBodyGeo.rotateX(Math.PI * 0.32)
    const egretBody = new THREE.Mesh(egretBodyGeo, egretWhiteMat)
    egretBody.scale.set(0.86, 1.0, 1.0)
    egretBody.position.set(0, 0.22, -0.02)
    egretBody.castShadow = true
    cattleEgretNode.add(egretBody)

    const wingGeo = trackGeo(new THREE.SphereGeometry(0.068, 12, 8))
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(wingGeo, egretWingMat)
      wing.scale.set(0.32, 0.72, 1.85)
      wing.position.set(side * 0.052, 0.225, -0.035)
      wing.rotation.set(-0.52, side * -0.08, side * -0.14)
      wing.castShadow = true
      cattleEgretNode.add(wing)
    }

    // S-curved cattle egret neck (`egretNeckPivot`) + alert head & golden dagger beak
    egretNeckPivot = new THREE.Group()
    egretNeckPivot.name = 'egretNeckPivot'
    egretNeckPivot.position.set(0, 0.295, 0.068)
    cattleEgretNode.add(egretNeckPivot)

    const sNeckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.0, 0.0),
      new THREE.Vector3(0, 0.065, 0.034),
      new THREE.Vector3(0, 0.145, -0.018),
      new THREE.Vector3(0, 0.225, 0.016),
    ])
    const sNeckGeo = trackGeo(buildTaperedCurveTubeGeometry(sNeckCurve, 16, 0.03, 0.019, 10))
    const sNeckMesh = new THREE.Mesh(sNeckGeo, egretWhiteMat)
    sNeckMesh.castShadow = true
    egretNeckPivot.add(sNeckMesh)

    const egretHead = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.031, 12, 10)),
      egretWhiteMat
    )
    egretHead.scale.set(0.86, 0.92, 1.24)
    egretHead.position.set(0, 0.236, 0.026)
    egretHead.castShadow = true
    egretNeckPivot.add(egretHead)

    const beakGeo = trackGeo(new THREE.ConeGeometry(0.013, 0.115, 8))
    beakGeo.rotateX(Math.PI * 0.52)
    const beak = new THREE.Mesh(beakGeo, egretBeakMat)
    beak.position.set(0, 0.232, 0.1)
    beak.castShadow = true
    egretNeckPivot.add(beak)

    for (const side of [-1, 1]) {
      const egretEye = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.0065, 6, 6)),
        eyeDarkMat
      )
      egretEye.position.set(side * 0.024, 0.242, 0.042)
      egretNeckPivot.add(egretEye)
    }
  }

  const namedNodes: Record<string, THREE.Object3D> = {
    bodyGroup,
    spineGroup,
    neckPivot,
    headPivot,
    jawPivot,
    earL,
    earR,
    sweptKeratinCrescentHorns: hornGroup,
    tailBase,
    tailTip,
    frontL: legs.frontL.upperPivot,
    frontR: legs.frontR.upperPivot,
    hindL: legs.hindL.upperPivot,
    hindR: legs.hindR.upperPivot,
  }
  if (cattleEgretNode) namedNodes.cattleEgretNode = cattleEgretNode
  if (egretNeckPivot) namedNodes.egretNeckPivot = egretNeckPivot

  // Zero-GC Quadrupedal Gait & Grazing State Machine
  const legArray: readonly ArticulatedQuadrupedLegNodes[] = [
    legs.frontL,
    legs.frontR,
    legs.hindL,
    legs.hindR,
  ]
  // Lateral-sequence 4-beat walk phase offsets [FL, FR, HL, HR]
  const walkPhaseOffsets = [0.0, 0.5, 0.25, 0.75] as const

  let activeState: WaterBuffaloBehavioralState = isCalf ? 'walking' : 'grazing'
  let stateTimer = 2.4 + seededUnit(seed, 5) * 3.5
  let gaitPhase = seededUnit(seed, 19) * TWO_PI
  let walkBlend = activeState === 'walking' ? 1.0 : 0.0
  let grazeBlend = activeState === 'grazing' ? 1.0 : 0.0
  let neckPitch = activeState === 'grazing' ? 0.68 : 0.08
  let headPitch = activeState === 'grazing' ? 0.42 : 0.04
  let headYaw = 0.0
  let spineRoll = 0.0
  let egretPitch = 0.0
  let egretRoll = 0.0

  const defaultSpeed = isCalf ? 0.78 : 0.58
  const strideLen = isCalf ? 0.68 : 1.04

  const update = (
    dt: number,
    elapsed: number,
    walkSpeedMps?: number,
    isGrazingOverride?: boolean
  ): void => {
    const safeDt = Math.max(0, Math.min(0.1, dt))

    let effectiveSpeed = 0.0
    if (walkSpeedMps !== undefined || isGrazingOverride !== undefined) {
      const spd = Math.max(0, walkSpeedMps ?? 0)
      if (isGrazingOverride === true) {
        activeState = 'grazing'
        effectiveSpeed = 0.0
      } else if (spd > 0.04) {
        activeState = 'walking'
        effectiveSpeed = spd
      } else {
        activeState = 'looking_chewing'
        effectiveSpeed = 0.0
      }
    } else {
      stateTimer -= safeDt
      if (stateTimer <= 0) {
        if (activeState === 'walking') {
          activeState = 'grazing'
          stateTimer = 4.6 + seededUnit(seed, Math.floor(elapsed) + 3) * 2.4
        } else if (activeState === 'grazing') {
          activeState = 'looking_chewing'
          stateTimer = 3.2 + seededUnit(seed, Math.floor(elapsed) + 11) * 1.8
        } else {
          activeState = 'walking'
          stateTimer = 5.4 + seededUnit(seed, Math.floor(elapsed) + 23) * 2.8
        }
      }
      effectiveSpeed = activeState === 'walking' ? defaultSpeed : 0.0
    }

    const targetWalk = activeState === 'walking' ? 1.0 : 0.0
    const targetGraze = activeState === 'grazing' ? 1.0 : 0.0
    walkBlend = expDamp(walkBlend, targetWalk, 4.8, safeDt)
    grazeBlend = expDamp(grazeBlend, targetGraze, 3.6, safeDt)

    gaitPhase = (gaitPhase + (effectiveSpeed / strideLen) * TWO_PI * safeDt) % TWO_PI

    const strideAmp = (isCalf ? 0.34 : 0.28) * walkBlend
    const kneeFlexAmp = (isCalf ? 0.52 : 0.44) * walkBlend

    for (let i = 0; i < 4; i++) {
      const legPhase = gaitPhase + walkPhaseOffsets[i] * TWO_PI
      // Forward swing occurs when sin(legPhase) > 0 (`cos` goes +1 -> -1, moving hoof -Z -> +Z)
      const swing = Math.max(0, Math.sin(legPhase)) * walkBlend
      const grazeStanceOffset =
        (i === 0 ? -0.09 : i === 1 ? 0.07 : i === 2 ? 0.04 : -0.04) * grazeBlend
      const upperRot = strideAmp * Math.cos(legPhase) + grazeStanceOffset
      const lowerRot = kneeFlexAmp * swing
      legArray[i].upperPivot.rotation.x = upperRot
      // Knee/hock flexes cleanly ONLY during forward swing so stance hooves stay planted near y = 0!
      legArray[i].lowerPivot.rotation.x = lowerRot
      // Pastern/fetlock articulation keeps cloven hoof sole flat on ground during stance
      legArray[i].hoofMesh.rotation.x = -(upperRot + lowerRot) * (1.0 - 0.35 * swing * swing)
    }

    // Positive-only weight transfer (`bodyGroup.position.y >= 0` -> ZERO underground hoof sinking!)
    bodyGroup.position.y = Math.abs(Math.sin(gaitPhase)) * (isCalf ? 0.018 : 0.012) * walkBlend

    // Heavy Studio Ghibli shoulder/hip roll
    const targetSpineRoll = Math.sin(gaitPhase) * 0.032 * walkBlend
    spineRoll = expDamp(spineRoll, targetSpineRoll, 6.0, safeDt)
    spineGroup.rotation.z = spineRoll

    // Neck & head pitch/yaw: 2x stride nod while walking, deep +0.68 rad dip while grazing!
    const walkNod = Math.sin(gaitPhase * 2.0) * 0.045 * walkBlend
    const targetNeckPitch =
      activeState === 'grazing' ? 0.68 : activeState === 'walking' ? 0.14 + walkNod : 0.05
    const targetHeadPitch =
      activeState === 'grazing'
        ? 0.44 + Math.sin(elapsed * 2.6 + seed) * 0.05
        : activeState === 'walking'
          ? 0.06 - walkNod * 0.5
          : 0.02
    const targetHeadYaw =
      activeState === 'grazing'
        ? Math.sin(elapsed * 1.15 + seed) * 0.24
        : activeState === 'looking_chewing'
          ? Math.sin(elapsed * 0.72 + seed * 1.7) * 0.32
          : Math.sin(elapsed * 0.45 + seed) * 0.08

    neckPitch = expDamp(neckPitch, targetNeckPitch, 3.8, safeDt)
    headPitch = expDamp(headPitch, targetHeadPitch, 4.5, safeDt)
    headYaw = expDampAngle(headYaw, targetHeadYaw, 3.5, safeDt)

    neckPivot.rotation.x = neckPitch
    headPivot.rotation.x = headPitch
    headPivot.rotation.y = headYaw

    // Rhythmic 3.2 Hz cud chewing (`jawPivot`) during grazing & calm ruminating
    const chewRateHz = activeState === 'grazing' ? 3.2 : activeState === 'looking_chewing' ? 2.3 : 0.7
    const chewAmp = activeState === 'walking' ? 0.02 : 0.11
    const chewPhase = elapsed * TWO_PI * chewRateHz + seed
    jawPivot.rotation.x = Math.max(0, Math.sin(chewPhase)) * chewAmp
    jawPivot.rotation.y = Math.cos(chewPhase) * chewAmp * 0.42

    // Periodic asymmetric fly-flicking ear twitches (`earL`, `earR`)
    const flickL = Math.pow(Math.max(0, Math.sin(elapsed * 2.9 + seed * 1.3)), 12)
    const flickR = Math.pow(Math.max(0, Math.sin(elapsed * 3.4 + seed * 2.7 + 1.9)), 12)
    earL.rotation.y = -0.12 + flickL * 0.46
    earL.rotation.z = -0.06 + flickL * 0.22
    earR.rotation.y = 0.12 - flickR * 0.46
    earR.rotation.z = 0.06 - flickR * 0.22

    // Fly-swishing multi-segment tail pendulum (`tailBase -> tailTip`)
    const swish = Math.sin(elapsed * 2.35 + seed) * 0.26 + Math.sin(elapsed * 5.7 + seed) * 0.09
    tailBase.rotation.z = swish
    tailBase.rotation.x = 0.08 + walkBlend * 0.1
    tailTip.rotation.z = Math.sin(elapsed * 2.35 + seed - 0.65) * 0.34

    // Symbiotic perched cattle egret counter-balance & S-neck walking bob
    if (cattleEgretNode && egretNeckPivot) {
      egretRoll = expDamp(egretRoll, -spineRoll * 0.92, 8.0, safeDt)
      egretPitch = expDamp(egretPitch, -walkNod * 0.6, 7.0, safeDt)
      cattleEgretNode.rotation.z = egretRoll
      cattleEgretNode.rotation.x = egretPitch

      const avianBob =
        Math.sin(gaitPhase * 2.0 - 0.4) * 0.11 * walkBlend +
        Math.sin(elapsed * 1.6 + seed) * 0.045
      egretNeckPivot.rotation.x = avianBob
      egretNeckPivot.rotation.y = Math.sin(elapsed * 0.85 + seed * 0.7) * 0.36
    }
  }

  enforceGhibliGouacheMaterial(hideMat, sharedUniforms)

  return {
    group,
    bodyGroup,
    spineGroup,
    neckPivot,
    headPivot,
    jawPivot,
    earL,
    earR,
    hornGroup,
    tailBase,
    tailTip,
    legs,
    cattleEgretNode,
    egretNeckPivot,
    namedNodes,
    getBehavioralState: () => activeState,
    update,
    dispose: () => {
      for (const g of localGeos) g.dispose()
      for (const m of localMats) m.dispose()
    },
  }
}

// ============================================================================
// 7. Hero Creature 2: Chó Bắc Hà / Chó Lài Fluffy Highland Dog (`createBacHaVillageDogRig`)
// ============================================================================

function buildCreamSockedPawGroup(
  pawRadius: number,
  pawHeight: number,
  soleLocalY: number,
  sockMat: THREE.MeshStandardMaterial,
  padMat: THREE.MeshStandardMaterial,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const pawGroup = new THREE.Group()
  pawGroup.name = 'creamSockedPawMesh'
  // Local y = 0 inside pawGroup sits flush on ground datum (`y = 0.000m`)
  pawGroup.position.y = soleLocalY

  const mainPawGeo = trackGeo(
    new THREE.CylinderGeometry(pawRadius * 0.86, pawRadius * 0.98, pawHeight, 10)
  )
  const mainPaw = new THREE.Mesh(mainPawGeo, sockMat)
  mainPaw.position.set(0, pawHeight * 0.5, pawRadius * 0.18)
  mainPaw.scale.set(0.94, 1.0, 1.24)
  mainPaw.castShadow = true
  mainPaw.receiveShadow = true
  pawGroup.add(mainPaw)

  // Three sculpted fluffy cream toes (`chân đi tất trắng` in ref_04.jpg)
  const toeGeo = trackGeo(new THREE.SphereGeometry(pawRadius * 0.36, 8, 6))
  for (const idx of [-1, 0, 1]) {
    const toe = new THREE.Mesh(toeGeo, sockMat)
    toe.scale.set(0.85, 0.72, 1.15)
    toe.position.set(
      idx * pawRadius * 0.52,
      pawRadius * 0.28,
      pawRadius * (idx === 0 ? 0.96 : 0.82)
    )
    pawGroup.add(toe)
  }

  // Subtle dark carpal pad on rear of pastern
  const pad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(pawRadius * 0.22, 6, 6)), padMat)
  pad.position.set(0, pawHeight * 0.55, -pawRadius * 0.58)
  pawGroup.add(pad)

  return pawGroup
}

export function createBacHaVillageDogRig(
  options: BacHaVillageDogOptions = {}
): BacHaVillageDogRigResult {
  const coat: BacHaDogCoatVariant = options.coat ?? 'sable_brown'
  const isPuppy = Boolean(options.isPuppy)
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 409
  const sharedUniforms = options.sharedUniforms

  const localGeos: THREE.BufferGeometry[] = []
  const localMats: THREE.MeshStandardMaterial[] = []
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    localGeos.push(g)
    return g
  }
  const makeMat = (
    color: THREE.ColorRepresentation,
    roughness = 0.88,
    map: THREE.Texture | null = null
  ): THREE.MeshStandardMaterial => {
    const m = createGhibliGouacheMaterial({
      color,
      map,
      roughness,
      metalness: 0.01,
      sharedUniforms,
      brushScale: 2.1,
      brushStrength: map ? 0.05 : 0.085,
    })
    localMats.push(m)
    return m
  }

  const furTex = getBacHaDogFurTexture(coat)
  const coatMat = makeMat('#ffffff', 0.89, furTex)
  const ruffHex =
    coat === 'cinnamon_red' ? '#b36238' : coat === 'black_tan' ? '#3d3638' : '#654730'
  const earFlapHex =
    coat === 'cinnamon_red' ? '#c97846' : coat === 'black_tan' ? '#a66a3a' : '#8a5d3b'
  const ruffMat = makeMat(ruffHex, 0.9)
  const earFlapMat = makeMat(earFlapHex, 0.89)
  const creamSockMat = makeMat('#e5d8c3', 0.88)
  const muzzleDarkMat = makeMat('#2e2826', 0.82)
  const noseMat = makeMat('#221e1f', 0.75)
  const tongueMat = makeMat('#d9797c', 0.78)
  const eyeDarkMat = makeMat('#241912', 0.74)
  const eyeCatchMat = makeMat('#fdfaf2', 0.74)

  const group = new THREE.Group()
  group.name = `ChoBacHaDog_${coat}`
  group.scale.setScalar(dioramaScale * (isPuppy ? 0.76 : 1.0))

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'bodyGroup'
  group.add(bodyGroup)

  const torsoLen = isPuppy ? 0.48 : 0.56
  const baseRad = isPuppy ? 0.125 : 0.138
  const baseSpineY = 0.345

  // Pass 1 & 2: Deep-Chested Spitz Lathe Torso (`spineGroup`) + Cream Bib
  const spineGroup = new THREE.Group()
  spineGroup.name = 'spineGroup'
  spineGroup.position.set(0, baseSpineY, 0)
  bodyGroup.add(spineGroup)

  const dogTorsoGeo = trackGeo(
    buildContouredAxialTorsoGeometry({
      lengthZ: torsoLen,
      zCenterOffset: 0.0,
      profileRadii: [
        [0.0, baseRad * 0.28],
        [0.12, baseRad * 0.78],
        [0.32, baseRad * 0.92],
        [0.58, baseRad * 1.04],
        [0.8, baseRad * 1.06],
        [0.94, baseRad * 0.76],
        [1.0, baseRad * 0.32],
      ],
      widthAspectX: 0.95,
      dorsalAspectY: 0.96,
      ventralAspectY: 1.06,
      shoulderHumpHeight: 0.024,
      shoulderHumpT: 0.76,
      hipRidgeHeight: 0.012,
      radialSegments: 18,
    })
  )
  const dogTorsoMesh = new THREE.Mesh(dogTorsoGeo, coatMat)
  dogTorsoMesh.name = 'spitzDeepChestTorso'
  dogTorsoMesh.castShadow = true
  dogTorsoMesh.receiveShadow = true
  spineGroup.add(dogTorsoMesh)

  // Sculpted plush cream chest bib (`yếm ngực trắng kem` in ref_04.jpg)
  const bibGeo = trackGeo(
    softenFurClusterNormals(new THREE.DodecahedronGeometry(baseRad * 0.78, 1), 0, 0, -0.04, 0.65)
  )
  const bibMesh = new THREE.Mesh(bibGeo, creamSockMat)
  bibMesh.name = 'creamChestBib'
  bibMesh.scale.set(0.95, 0.88, 0.72)
  bibMesh.position.set(0, -baseRad * 0.32, torsoLen * 0.4)
  bibMesh.castShadow = true
  spineGroup.add(bibMesh)

  // Normal-Softened Fluffy Lion-Mane Neck Ruff (`neckRuffGroup`, ref_04.jpg)
  const neckRuffGroup = new THREE.Group()
  neckRuffGroup.name = 'neckRuffGroup'
  neckRuffGroup.position.set(0, 0.045, torsoLen * 0.41)
  spineGroup.add(neckRuffGroup)

  const puffBaseGeo = trackGeo(
    softenFurClusterNormals(new THREE.IcosahedronGeometry(baseRad * 0.64, 1), 0, 0, 0, 0.68)
  )
  const ruffCount = 9
  for (let i = 0; i < ruffCount; i++) {
    const angle = (i / ruffCount) * TWO_PI
    const isBottomBib = Math.sin(angle) < -0.35
    const puff = new THREE.Mesh(puffBaseGeo, isBottomBib ? creamSockMat : ruffMat)
    const ringR = baseRad * 0.62
    puff.position.set(
      Math.cos(angle) * ringR,
      Math.sin(angle) * ringR * 0.88 + 0.02,
      0.02 + Math.sin(angle) * 0.025
    )
    puff.scale.set(0.92, 0.88, 0.84)
    puff.castShadow = true
    neckRuffGroup.add(puff)
  }

  // Expressive Ghibli Highland Dog Head (`headPivot`, ref_04.jpg)
  const headScale = isPuppy ? 1.08 : 1.0
  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, 0.085, 0.085)
  neckRuffGroup.add(headPivot)

  const craniumGeo = trackGeo(
    softenFurClusterNormals(new THREE.SphereGeometry(0.118 * headScale, 16, 12), 0, 0, 0, 0.52)
  )
  const cranium = new THREE.Mesh(craniumGeo, coatMat)
  cranium.scale.set(1.04, 0.96, 1.06)
  cranium.castShadow = true
  cranium.receiveShadow = true
  headPivot.add(cranium)

  // Fluffy cheek ruffs + highland tan eyebrow pips
  const cheekGeo = trackGeo(
    softenFurClusterNormals(new THREE.DodecahedronGeometry(0.056 * headScale, 1), 0, 0, 0, 0.65)
  )
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(cheekGeo, ruffMat)
    cheek.position.set(side * 0.092 * headScale, -0.028 * headScale, 0.025 * headScale)
    cheek.scale.set(0.88, 0.82, 0.95)
    headPivot.add(cheek)

    const eye = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.017 * headScale, 9, 8)),
      eyeDarkMat
    )
    eye.position.set(side * 0.052 * headScale, 0.022 * headScale, 0.098 * headScale)
    headPivot.add(eye)

    const catchlight = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.006 * headScale, 6, 6)),
      eyeCatchMat
    )
    catchlight.position.set(side * 0.058 * headScale, 0.028 * headScale, 0.112 * headScale)
    headPivot.add(catchlight)

    const browPip = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.013 * headScale, 7, 6)),
      earFlapMat
    )
    browPip.scale.set(1.2, 0.65, 0.7)
    browPip.position.set(side * 0.048 * headScale, 0.048 * headScale, 0.096 * headScale)
    headPivot.add(browPip)
  }

  // Tapered dark spitz muzzle + pale cream nose-bridge blaze snip + dark button nose (ref_04.jpg)
  const snoutPts = [
    new THREE.Vector2(0.068 * headScale, 0.0),
    new THREE.Vector2(0.052 * headScale, 0.065 * headScale),
    new THREE.Vector2(0.036 * headScale, 0.115 * headScale),
    new THREE.Vector2(0.008 * headScale, 0.128 * headScale),
  ]
  const snoutGeo = trackGeo(new THREE.LatheGeometry(snoutPts, 12))
  snoutGeo.rotateX(Math.PI * 0.54)
  const snoutMesh = new THREE.Mesh(snoutGeo, muzzleDarkMat)
  snoutMesh.position.set(0, -0.018 * headScale, 0.072 * headScale)
  snoutMesh.castShadow = true
  headPivot.add(snoutMesh)

  const blazeSnip = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.006 * headScale, 0.011 * headScale, 0.065 * headScale, 6)),
    creamSockMat
  )
  blazeSnip.rotation.x = Math.PI * 0.44
  blazeSnip.position.set(0, 0.018 * headScale, 0.128 * headScale)
  headPivot.add(blazeSnip)

  const buttonNose = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.022 * headScale, 10, 8)),
    noseMat
  )
  buttonNose.scale.set(1.12, 0.85, 0.9)
  buttonNose.position.set(0, -0.012 * headScale, 0.196 * headScale)
  headPivot.add(buttonNose)

  // Articulated Jaw (`jawPivot`) + Happy Panting Pink Tongue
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
    trackGeo(
      buildTaperedCurveTubeGeometry(dogJawCurve, 8, 0.042 * headScale, 0.024 * headScale, 9, 0.65)
    ),
    muzzleDarkMat
  )
  jawPivot.add(dogJawMesh)

  const tongue = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.021 * headScale, 8, 6)),
    tongueMat
  )
  tongue.scale.set(0.82, 0.34, 1.55)
  tongue.position.set(0, 0.012 * headScale, 0.088 * headScale)
  jawPivot.add(tongue)

  // Perked / Semi-Folded Furry Triangular Highland Ears (`earL` & `earR`, ref_04.jpg)
  const buildBacHaEar = (sideSign: number, name: string): THREE.Group => {
    const earPivot = new THREE.Group()
    earPivot.name = name
    earPivot.position.set(sideSign * 0.086 * headScale, 0.078 * headScale, 0.008 * headScale)

    const earBaseGeo = trackGeo(
      new THREE.ConeGeometry(0.042 * headScale, 0.068 * headScale, 7)
    )
    const earBase = new THREE.Mesh(earBaseGeo, earFlapMat)
    earBase.position.set(sideSign * 0.014 * headScale, 0.024 * headScale, 0)
    earBase.rotation.z = sideSign * -0.42
    earBase.castShadow = true
    earPivot.add(earBase)

    // Semi-folded warm russet triangular ear-flap tip (`tai cụp vừa / tai vểnh Bắc Hà`, ref_04.jpg)
    const flapGeo = trackGeo(new THREE.ConeGeometry(0.038 * headScale, 0.072 * headScale, 7))
    flapGeo.rotateX(Math.PI * 0.72)
    const flap = new THREE.Mesh(flapGeo, earFlapMat)
    flap.scale.set(1.05, 0.55, 1.0)
    flap.position.set(sideSign * 0.034 * headScale, 0.028 * headScale, 0.034 * headScale)
    flap.rotation.z = sideSign * -0.28
    flap.castShadow = true
    earPivot.add(flap)

    headPivot.add(earPivot)
    return earPivot
  }
  const earL = buildBacHaEar(1, 'earL')
  const earR = buildBacHaEar(-1, 'earR')

  // High-Curled Plumed Spitz Tail (`tailPivot`: TubeGeometry curl + feathered fur puffs, ref_04.jpg)
  const tailPivot = new THREE.Group()
  tailPivot.name = 'tailPivot'
  tailPivot.position.set(0, baseRad * 0.62, -torsoLen * 0.44)
  spineGroup.add(tailPivot)

  const spitzTailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0.0),
    new THREE.Vector3(0, 0.095, -0.055),
    new THREE.Vector3(0, 0.195, -0.025),
    new THREE.Vector3(0, 0.235, 0.055),
    new THREE.Vector3(0, 0.175, 0.105),
  ])
  const tailCoreMesh = new THREE.Mesh(
    trackGeo(buildTaperedCurveTubeGeometry(spitzTailCurve, 16, 0.036, 0.018, 9)),
    coatMat
  )
  tailCoreMesh.castShadow = true
  tailPivot.add(tailCoreMesh)

  const plumePuffGeo = trackGeo(
    softenFurClusterNormals(new THREE.IcosahedronGeometry(0.048, 1), 0, 0, 0, 0.66)
  )
  for (let p = 0; p < 5; p++) {
    const u = 0.22 + p * 0.18
    spitzTailCurve.getPointAt(Math.min(0.98, u), _scratchPosA)
    const plume = new THREE.Mesh(plumePuffGeo, p >= 3 ? ruffMat : coatMat)
    const s = 0.78 + Math.sin((p / 4) * Math.PI) * 0.42
    plume.scale.set(s * 0.88, s, s * 1.05)
    plume.position.copy(_scratchPosA)
    plume.castShadow = true
    tailPivot.add(plume)
  }

  // 4 Articulated 2-Joint Cream-Socked Legs (`frontL`, `frontR`, `hindL`, `hindR`)
  // CRITICAL INVARIANT: At rest (rotations = 0), hipY - upperLen - lowerLen === 0.000m EXACTLY!
  const frontHipBaseY = 0.34
  const frontUpperLen = 0.17
  const frontLowerLen = 0.17
  const hindHipBaseY = 0.35
  const hindUpperLen = 0.18
  const hindLowerLen = 0.17

  const buildDogLeg = (isFront: boolean, sideSign: number, legName: string): ArticulatedQuadrupedLegNodes => {
    const hipY = isFront ? frontHipBaseY : hindHipBaseY
    const upperLen = isFront ? frontUpperLen : hindUpperLen
    const lowerLen = isFront ? frontLowerLen : hindLowerLen
    const xOff = (isFront ? 0.088 : 0.094) * sideSign
    const zOff = isFront ? torsoLen * 0.33 : -torsoLen * 0.34

    const upperPivot = new THREE.Group()
    upperPivot.name = `${legName}_upperPivot`
    upperPivot.position.set(xOff, hipY, zOff)
    bodyGroup.add(upperPivot)

    const topR = isFront ? 0.056 : 0.068
    const kneeR = 0.036
    const upperPts = [
      new THREE.Vector2(0.01, 0.025),
      new THREE.Vector2(topR, -0.02),
      new THREE.Vector2(topR * 0.86, -upperLen * 0.58),
      new THREE.Vector2(kneeR, -upperLen),
    ]
    const upperMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(upperPts, 10)), coatMat)
    upperMesh.scale.set(0.88, 1.0, isFront ? 1.04 : 1.18)
    upperMesh.castShadow = true
    upperPivot.add(upperMesh)

    const lowerPivot = new THREE.Group()
    lowerPivot.name = `${legName}_lowerPivot`
    lowerPivot.position.set(0, -upperLen, 0)
    upperPivot.add(lowerPivot)

    const pawH = 0.036
    const pawR = 0.036
    const sockLen = lowerLen - pawH * 0.8
    // Tall cream-white socks (`chân đi tất trắng` on front & hind lower shins, ref_04.jpg)
    const sockMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(kneeR * 0.92, pawR * 0.82, sockLen, 10)),
      creamSockMat
    )
    sockMesh.position.y = -sockLen * 0.5
    sockMesh.castShadow = true
    lowerPivot.add(sockMesh)

    const hoofMesh = buildCreamSockedPawGroup(
      pawR,
      pawH,
      -lowerLen,
      creamSockMat,
      muzzleDarkMat,
      trackGeo
    )
    lowerPivot.add(hoofMesh)

    return { upperPivot, lowerPivot, hoofMesh }
  }

  const legs = {
    frontL: buildDogLeg(true, 1, 'frontL'),
    frontR: buildDogLeg(true, -1, 'frontR'),
    hindL: buildDogLeg(false, 1, 'hindL'),
    hindR: buildDogLeg(false, -1, 'hindR'),
  }

  const namedNodes: Record<string, THREE.Object3D> = {
    bodyGroup,
    spineGroup,
    neckRuffGroup,
    headPivot,
    jawPivot,
    earL,
    earR,
    tailPivot,
    frontL: legs.frontL.upperPivot,
    frontR: legs.frontR.upperPivot,
    hindL: legs.hindL.upperPivot,
    hindR: legs.hindR.upperPivot,
  }

  // Zero-GC Canine Trot, Sniff-Wag & Play-Bow Biomechanical State Machine
  const legArray: readonly ArticulatedQuadrupedLegNodes[] = [
    legs.frontL,
    legs.frontR,
    legs.hindL,
    legs.hindR,
  ]
  // Diagonal-pair 2-beat trot phase offsets [FL, FR, HL, HR]
  const trotPhaseOffsets = [0.0, 0.5, 0.5, 0.0] as const

  let activeState: BacHaDogBehavioralState = 'trotting'
  let stateTimer = 2.6 + seededUnit(seed, 7) * 2.5
  let trotPhase = seededUnit(seed, 29) * TWO_PI
  let trotBlend = 1.0
  let bowBlend = 0.0
  let headTiltZ = 0.0
  let headPitchX = 0.0
  let headYawY = 0.0

  const defaultTrotSpeed = 1.35
  const strideLen = 0.54
  const tiltSign = seededUnit(seed, 61) >= 0.5 ? 1 : -1

  const update = (
    dt: number,
    elapsed: number,
    trotSpeedMps?: number,
    behaviorOverride?: BacHaDogBehavioralState
  ): void => {
    const safeDt = Math.max(0, Math.min(0.1, dt))

    let effectiveSpeed = 0.0
    if (behaviorOverride !== undefined) {
      activeState = behaviorOverride
      effectiveSpeed =
        behaviorOverride === 'trotting' ? Math.max(0.2, trotSpeedMps ?? defaultTrotSpeed) : 0.0
    } else if (trotSpeedMps !== undefined) {
      if (trotSpeedMps > 0.06) {
        activeState = 'trotting'
        effectiveSpeed = trotSpeedMps
      } else {
        activeState = 'happy_sniff_wag'
        effectiveSpeed = 0.0
      }
    } else {
      stateTimer -= safeDt
      if (stateTimer <= 0) {
        if (activeState === 'trotting') {
          activeState = 'happy_sniff_wag'
          stateTimer = 2.6 + seededUnit(seed, Math.floor(elapsed) + 5) * 1.8
        } else if (activeState === 'happy_sniff_wag') {
          activeState = 'play_bow'
          stateTimer = 2.8 + seededUnit(seed, Math.floor(elapsed) + 17) * 1.8
        } else {
          activeState = 'trotting'
          stateTimer = 3.8 + seededUnit(seed, Math.floor(elapsed) + 31) * 2.4
        }
      }
      effectiveSpeed = activeState === 'trotting' ? defaultTrotSpeed : 0.0
    }

    trotBlend = expDamp(trotBlend, activeState === 'trotting' ? 1.0 : 0.0, 6.5, safeDt)
    bowBlend = expDamp(bowBlend, activeState === 'play_bow' ? 1.0 : 0.0, 6.2, safeDt)

    trotPhase = (trotPhase + (effectiveSpeed / strideLen) * TWO_PI * safeDt) % TWO_PI

    // Exact kinematic Play-Bow + Diagonal Trot leg solver (ZERO ground penetration!)
    const frontBowUpper = -0.82 * bowBlend
    const frontBowLower = 0.24 * bowBlend
    const hindBowUpper = 0.14 * bowBlend
    const hindBowLower = -0.06 * bowBlend

    const frontPivotY =
      frontUpperLen * Math.cos(frontBowUpper) +
      frontLowerLen * Math.cos(frontBowUpper + frontBowLower)
    const hindPivotY =
      hindUpperLen * Math.cos(hindBowUpper) +
      hindLowerLen * Math.cos(hindBowUpper + hindBowLower)

    const strideAmp = 0.44 * trotBlend * (1.0 - bowBlend)
    const kneeFlexAmp = 0.56 * trotBlend * (1.0 - bowBlend)

    let maxReqFrontY = frontPivotY
    let maxReqHindY = hindPivotY
    for (let i = 0; i < 4; i++) {
      const legPhase = trotPhase + trotPhaseOffsets[i] * TWO_PI
      const swing = Math.max(0, Math.sin(legPhase)) * trotBlend * (1.0 - bowBlend)
      const isFront = i < 2
      const bowU = isFront ? frontBowUpper : hindBowUpper
      const bowL = isFront ? frontBowLower : hindBowLower
      const upperRot = bowU + strideAmp * Math.cos(legPhase)
      const lowerRot = bowL + kneeFlexAmp * swing
      legArray[i].upperPivot.rotation.x = upperRot
      legArray[i].lowerPivot.rotation.x = lowerRot
      // Wrist/ankle articulation keeps cream-socked paw pads flat on ground in stance & play_bow!
      legArray[i].hoofMesh.rotation.x = -(upperRot + lowerRot) * (1.0 - 0.3 * swing * swing)
      if (isFront) {
        const reqY = frontUpperLen * Math.cos(upperRot) + frontLowerLen * Math.cos(upperRot + lowerRot)
        if (reqY > maxReqFrontY) maxReqFrontY = reqY
      } else {
        const reqY = hindUpperLen * Math.cos(upperRot) + hindLowerLen * Math.cos(upperRot + lowerRot)
        if (reqY > maxReqHindY) maxReqHindY = reqY
      }
    }
    legs.frontL.upperPivot.position.y = maxReqFrontY
    legs.frontR.upperPivot.position.y = maxReqFrontY
    legs.hindL.upperPivot.position.y = maxReqHindY
    legs.hindR.upperPivot.position.y = maxReqHindY

    // Springy positive bounce during diagonal trot (`bodyGroup.position.y >= 0` ALWAYS!)
    bodyGroup.position.y = Math.abs(Math.sin(trotPhase)) * 0.024 * trotBlend

    // Chest dips low while hindquarters stay high during `play_bow`!
    spineGroup.position.y = 0.5 * (frontPivotY + hindPivotY) + 0.005 * (1 - bowBlend)
    spineGroup.rotation.x = Math.atan2(hindPivotY - frontPivotY, torsoLen * 0.67)
    spineGroup.rotation.z = Math.sin(trotPhase) * 0.038 * trotBlend

    // Curious head tilt (`±0.22 rad`), happy pant & sniffing motion
    const targetTiltZ =
      activeState === 'play_bow'
        ? 0.22 * tiltSign * Math.cos(elapsed * 1.4)
        : activeState === 'happy_sniff_wag'
          ? 0.16 * tiltSign * Math.sin(elapsed * 2.1 + seed)
          : 0.0
    const targetHeadPitch =
      activeState === 'play_bow'
        ? -0.28
        : activeState === 'happy_sniff_wag'
          ? 0.18 + Math.sin(elapsed * 6.5) * 0.04
          : -0.05 + Math.sin(trotPhase * 2.0) * 0.035 * trotBlend
    const targetHeadYaw =
      activeState === 'happy_sniff_wag' ? Math.sin(elapsed * 1.8 + seed) * 0.26 : 0.0

    headTiltZ = expDamp(headTiltZ, targetTiltZ, 6.5, safeDt)
    headPitchX = expDamp(headPitchX, targetHeadPitch, 6.5, safeDt)
    headYawY = expDampAngle(headYawY, targetHeadYaw, 5.5, safeDt)

    headPivot.rotation.z = headTiltZ
    headPivot.rotation.x = headPitchX
    headPivot.rotation.y = headYawY

    // Happy open-mouth panting (`jawPivot`)
    const pantHz = activeState === 'play_bow' ? 5.2 : 4.2
    jawPivot.rotation.x =
      0.1 + bowBlend * 0.14 + (0.5 + 0.5 * Math.sin(elapsed * TWO_PI * pantHz)) * 0.11

    // Perky ear twitches
    const earPerk = bowBlend * 0.16 + Math.sin(elapsed * 3.8 + seed) * 0.06
    earL.rotation.x = -earPerk
    earR.rotation.x = -earPerk

    // Enthusiastic 8.5 Hz plumed tail wag during play-bow & greeting!
    const wagHz = activeState === 'play_bow' ? 8.5 : activeState === 'happy_sniff_wag' ? 6.8 : 4.6
    const wagAmp = activeState === 'play_bow' ? 0.42 : activeState === 'happy_sniff_wag' ? 0.34 : 0.2
    tailPivot.rotation.z = Math.sin(elapsed * TWO_PI * wagHz + seed) * wagAmp
    tailPivot.rotation.x = -spineGroup.rotation.x * 0.65 + 0.06 * bowBlend
  }

  enforceGhibliGouacheMaterial(coatMat, sharedUniforms)

  return {
    group,
    bodyGroup,
    spineGroup,
    neckRuffGroup,
    headPivot,
    jawPivot,
    earL,
    earR,
    tailPivot,
    legs,
    namedNodes,
    getBehavioralState: () => activeState,
    update,
    dispose: () => {
      for (const g of localGeos) g.dispose()
      for (const m of localMats) m.dispose()
    },
  }
}

// ============================================================================
// 8. World Herd/Pack Spawner Helper & 4-Angle Turntable Showcase
// ============================================================================

function buildClosedSplineFromXZ(
  ptsXZ: readonly [number, number][],
  getHeight?: (x: number, z: number) => number
): THREE.CatmullRomCurve3 {
  const vecs = ptsXZ.map(([x, z]) => new THREE.Vector3(x, getHeight ? getHeight(x, z) : 0, z))
  return new THREE.CatmullRomCurve3(vecs, true, 'centripetal')
}

export function createNaHangMammalHerdPack(
  options: NaHangMammalHerdPackOptions = {}
): NaHangMammalHerdPackResult {
  const seed = options.seed ?? 777
  const sharedUniforms = options.sharedUniforms
  const getH = options.getWalkableHeight

  const group = new THREE.Group()
  group.name = 'NaHangMammalHerdPack'

  const defaultBuffaloXZ: readonly [number, number][] = [
    [-6.0, -4.0],
    [5.5, -4.5],
    [6.5, 4.0],
    [-5.5, 4.5],
  ]
  const defaultDogXZ: readonly [number, number][] = [
    [-3.5, -2.5],
    [4.0, -2.0],
    [3.8, 3.2],
    [-3.8, 2.8],
  ]

  const buffaloCurve = buildClosedSplineFromXZ(options.buffaloRouteXZ ?? defaultBuffaloXZ, getH)
  const dogCurve = buildClosedSplineFromXZ(options.dogRouteXZ ?? defaultDogXZ, getH)
  const bufLen = Math.max(1.0, buffaloCurve.getLength())
  const dogLen = Math.max(1.0, dogCurve.getLength())

  const adultBuffalo = createWaterBuffaloRig({
    isCalf: false,
    withPerchedEgret: true,
    seed: seed + 11,
    sharedUniforms,
  })
  const calfBuffalo = createWaterBuffaloRig({
    isCalf: true,
    seed: seed + 29,
    sharedUniforms,
  })
  const sableDog = createBacHaVillageDogRig({
    coat: 'sable_brown',
    seed: seed + 43,
    sharedUniforms,
  })
  const cinnamonDog = createBacHaVillageDogRig({
    coat: 'cinnamon_red',
    seed: seed + 67,
    sharedUniforms,
  })

  group.add(adultBuffalo.group, calfBuffalo.group, sableDog.group, cinnamonDog.group)

  const bufU = [0.08, 0.0]
  const bufYaw = [0.0, 0.0]
  const dogU = [0.18, 0.62]
  const dogYaw = [0.0, 0.0]
  const buffaloes = [adultBuffalo, calfBuffalo]
  const dogs = [sableDog, cinnamonDog]

  const update = (dt: number, elapsed: number): void => {
    const safeDt = Math.max(0, Math.min(0.1, dt))

    for (let i = 0; i < buffaloes.length; i++) {
      // Gentle periodic grazing pauses along the meadow loop
      const cycle = (elapsed * 0.085 + i * 0.14) % 1.0
      const isGrazing = cycle > 0.62
      const spd = isGrazing ? 0.0 : i === 0 ? 0.56 : 0.6
      bufU[i] = (bufU[i] + (spd * safeDt) / bufLen) % 1.0

      buffaloCurve.getPointAt(bufU[i], _scratchPosA)
      buffaloCurve.getTangentAt(bufU[i], _scratchTan)
      const lateralOff = i === 1 ? 0.85 : 0.0
      const px = _scratchPosA.x - _scratchTan.z * lateralOff
      const pz = _scratchPosA.z + _scratchTan.x * lateralOff
      const py = (getH ? getH(px, pz) : _scratchPosA.y) + 0.005

      buffaloes[i].group.position.set(px, py, pz)
      const targetYaw = Math.atan2(_scratchTan.x, _scratchTan.z)
      bufYaw[i] = expDampAngle(bufYaw[i], targetYaw, 4.5, safeDt)
      buffaloes[i].group.rotation.y = bufYaw[i]
      buffaloes[i].update(safeDt, elapsed, spd, isGrazing)
    }

    for (let j = 0; j < dogs.length; j++) {
      const cycle = (elapsed * 0.14 + j * 0.37) % 1.0
      const mode: BacHaDogBehavioralState =
        cycle > 0.78 ? 'play_bow' : cycle > 0.6 ? 'happy_sniff_wag' : 'trotting'
      const spd = mode === 'trotting' ? 1.32 : 0.0
      dogU[j] = (dogU[j] + (spd * safeDt) / dogLen) % 1.0

      dogCurve.getPointAt(dogU[j], _scratchPosB)
      dogCurve.getTangentAt(dogU[j], _scratchTan)
      const px = _scratchPosB.x
      const pz = _scratchPosB.z
      const py = (getH ? getH(px, pz) : _scratchPosB.y) + 0.005

      dogs[j].group.position.set(px, py, pz)
      const targetYaw = Math.atan2(_scratchTan.x, _scratchTan.z)
      dogYaw[j] = expDampAngle(dogYaw[j], targetYaw, 7.0, safeDt)
      dogs[j].group.rotation.y = dogYaw[j]
      dogs[j].update(safeDt, elapsed, spd, mode)
    }
  }

  update(1 / 30, 0.5)

  return {
    group,
    buffaloes,
    dogs,
    update,
    dispose: () => {
      for (const b of buffaloes) b.dispose()
      for (const d of dogs) d.dispose()
    },
  }
}

/**
 * Composes the 4-angle Turntable Showcase (`nahang_water_buffalo_dog`, 8.4m × 6.4m terraced
 * meadow & shallow muddy wallow plinth with y = -2.2m .. 0m skirt):
 *  - 1 adult slate-charcoal `Trâu bản` with a perched white cattle egret (`ref_03.jpg`),
 *  - 1 grazing/walking fuzzy taupe `Nghé con` calf (`ref_02.jpg`),
 *  - 2 fluffy `Chó Bắc Hà` dogs (`sable_brown` trotting & `cinnamon_red` in a happy `play_bow`, `ref_04.jpg`).
 */
export function createWaterBuffaloAndDogShowcaseGroup(
  sharedUniforms?: GhibliShaderUniforms
): HeroObjectBuildResult & { update(dt: number, elapsed: number): void } {
  const group = new THREE.Group()
  group.name = 'NaHangWaterBuffaloAndDogShowcase'

  const plinthGroup = new THREE.Group()
  plinthGroup.name = 'terracedMeadowWallowPlinth'
  group.add(plinthGroup)

  const skirtMat = createGhibliGouacheMaterial({
    color: '#7d7363',
    roughness: 0.9,
    metalness: 0.02,
    sharedUniforms,
  })
  const lowerMeadowMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.sunlitSage,
    roughness: 0.88,
    metalness: 0.01,
    sharedUniforms,
  })
  const upperTerraceMat = createGhibliGouacheMaterial({
    color: '#88b353',
    roughness: 0.87,
    metalness: 0.01,
    sharedUniforms,
  })
  const mudBankMat = createGhibliGouacheMaterial({
    color: '#635646',
    roughness: 0.84,
    metalness: 0.02,
    sharedUniforms,
  })
  const wallowWaterMat = createGhibliGouacheMaterial({
    color: '#5a846b',
    roughness: 0.76,
    metalness: 0.04,
    sharedUniforms,
  })
  const stoneBundMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    roughness: 0.89,
    metalness: 0.02,
    sharedUniforms,
  })
  const reedStemMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.richMoss,
    roughness: 0.86,
    metalness: 0.01,
    sharedUniforms,
  })
  const cattailHeadMat = createGhibliGouacheMaterial({
    color: '#61412b',
    roughness: 0.9,
    metalness: 0.01,
    sharedUniforms,
  })

  // 8.4m × 6.4m battered stone-and-earth plinth skirt plunging y = -2.2m .. 0.0m
  const skirtShape = new THREE.Shape()
  const hw = 4.2
  const hd = 3.2
  const rCorner = 0.45
  skirtShape.moveTo(-hw + rCorner, -hd)
  skirtShape.lineTo(hw - rCorner, -hd)
  skirtShape.quadraticCurveTo(hw, -hd, hw, -hd + rCorner)
  skirtShape.lineTo(hw, hd - rCorner)
  skirtShape.quadraticCurveTo(hw, hd, hw - rCorner, hd)
  skirtShape.lineTo(-hw + rCorner, hd)
  skirtShape.quadraticCurveTo(-hw, hd, -hw, hd - rCorner)
  skirtShape.lineTo(-hw, -hd + rCorner)
  skirtShape.quadraticCurveTo(-hw, -hd, -hw + rCorner, -hd)

  const skirtGeo = new THREE.ExtrudeGeometry(skirtShape, { depth: 2.2, bevelEnabled: false })
  skirtGeo.rotateX(Math.PI * 0.5)
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat)
  skirtMesh.position.y = 0.0
  skirtMesh.receiveShadow = true
  plinthGroup.add(skirtMesh)

  const topDeckGeo = new THREE.ExtrudeGeometry(skirtShape, { depth: 0.06, bevelEnabled: false })
  topDeckGeo.rotateX(Math.PI * 0.5)
  const topDeckMesh = new THREE.Mesh(topDeckGeo, lowerMeadowMat)
  topDeckMesh.position.y = 0.02
  topDeckMesh.receiveShadow = true
  plinthGroup.add(topDeckMesh)

  // Stepped upper paddy-meadow terrace on right half (`y = +0.10m`, ref_01.jpg)
  const upperBenchGeo = new THREE.CylinderGeometry(1.95, 2.08, 0.1, 28)
  const upperBench = new THREE.Mesh(upperBenchGeo, upperTerraceMat)
  upperBench.scale.set(1.06, 1.0, 1.26)
  upperBench.position.set(1.95, 0.05, 0.2)
  upperBench.receiveShadow = true
  plinthGroup.add(upperBench)

  // Stone-edged terrace bund boulders (`đá kè bờ ruộng`, ref_01.jpg)
  const bundRockGeo = new THREE.DodecahedronGeometry(0.18, 1)
  for (let b = 0; b < 11; b++) {
    const t = b / 10
    const ang = -1.28 + t * 2.56
    const rock = new THREE.Mesh(bundRockGeo, stoneBundMat)
    rock.position.set(
      1.95 - Math.cos(ang) * 2.08,
      0.065,
      0.2 + Math.sin(ang) * 2.48
    )
    rock.scale.set(1.25, 0.62, 0.95)
    rock.rotation.y = b * 0.7
    rock.castShadow = true
    rock.receiveShadow = true
    plinthGroup.add(rock)
  }

  // Shallow muddy wallow basin (`vũng đằm trâu`, ref_03.jpg) on left-rear terrace
  const mudRim = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.68, 0.03, 24), mudBankMat)
  mudRim.scale.set(1.04, 1.0, 0.94)
  mudRim.position.set(-1.92, 0.018, -0.42)
  mudRim.receiveShadow = true
  plinthGroup.add(mudRim)

  const wallowDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.34, 1.38, 0.022, 24),
    wallowWaterMat
  )
  wallowDisc.scale.set(1.02, 1.0, 0.92)
  wallowDisc.position.set(-1.92, 0.026, -0.42)
  wallowDisc.receiveShadow = true
  plinthGroup.add(wallowDisc)

  // Cattail marsh reeds (`cỏ nến` behind the wallowing buffalo, ref_03.jpg)
  const reedPivots: THREE.Group[] = []
  const stemGeo = new THREE.CylinderGeometry(0.009, 0.014, 0.92, 6)
  const spikeGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.18, 8)
  for (let r = 0; r < 14; r++) {
    const reedPivot = new THREE.Group()
    const rx = -3.15 + (r / 13) * 2.75 + (seededUnit(r, 41) - 0.5) * 0.22
    const rz = -2.15 + (seededUnit(r, 53) - 0.5) * 0.55
    reedPivot.position.set(rx, 0.02, rz)

    const hScale = 0.82 + seededUnit(r, 67) * 0.44
    const stem = new THREE.Mesh(stemGeo, reedStemMat)
    stem.scale.y = hScale
    stem.position.y = 0.46 * hScale
    stem.castShadow = true
    reedPivot.add(stem)

    if (r % 2 === 0) {
      const spike = new THREE.Mesh(spikeGeo, cattailHeadMat)
      spike.position.y = 0.82 * hScale
      reedPivot.add(spike)
    }

    plinthGroup.add(reedPivot)
    reedPivots.push(reedPivot)
  }

  // Compose all 4 Hero Mammals on the Diorama Plinth
  const adultBuffaloRig = createWaterBuffaloRig({
    isCalf: false,
    withPerchedEgret: true,
    seed: 101,
    sharedUniforms,
  })
  adultBuffaloRig.group.position.set(-1.85, 0.035, -0.35)
  adultBuffaloRig.group.rotation.y = 0.54
  group.add(adultBuffaloRig.group)

  const calfBuffaloRig = createWaterBuffaloRig({
    isCalf: true,
    withPerchedEgret: false,
    seed: 202,
    sharedUniforms,
  })
  calfBuffaloRig.group.position.set(1.55, 0.102, -0.65)
  calfBuffaloRig.group.rotation.y = -0.58
  group.add(calfBuffaloRig.group)

  const sableDogRig = createBacHaVillageDogRig({
    coat: 'sable_brown',
    isPuppy: false,
    seed: 303,
    sharedUniforms,
  })
  sableDogRig.group.position.set(-1.15, 0.022, 1.55)
  sableDogRig.group.rotation.y = 0.82
  group.add(sableDogRig.group)

  const cinnamonDogRig = createBacHaVillageDogRig({
    coat: 'cinnamon_red',
    isPuppy: false,
    seed: 404,
    sharedUniforms,
  })
  cinnamonDogRig.group.position.set(1.35, 0.102, 1.35)
  cinnamonDogRig.group.rotation.y = -0.92
  group.add(cinnamonDogRig.group)

  // Map every single one of the 10 `detailInventory` keys 1:1 to named Object3D nodes
  const namedNodes: Record<string, THREE.Object3D> = {
    terracedMeadowWallowPlinth: plinthGroup,
    adultBuffaloContouredTorso: adultBuffaloRig.spineGroup,
    adultBuffaloHeadAndJawRig: adultBuffaloRig.neckPivot,
    sweptKeratinCrescentHorns: adultBuffaloRig.hornGroup,
    articulatedClovenHoofLegsAndTail: adultBuffaloRig.bodyGroup,
    symbioticPerchedCattleEgret: adultBuffaloRig.cattleEgretNode ?? adultBuffaloRig.spineGroup,
    fuzzyTaupeCalfNgheCon: calfBuffaloRig.group,
    bacHaSpitzTorsoAndLionRuff: sableDogRig.neckRuffGroup,
    bacHaExpressiveHeadAndEars: sableDogRig.headPivot,
    bacHaPlumedTailAndSockedLegs: cinnamonDogRig.tailPivot,
    adultBuffaloRig: adultBuffaloRig.group,
    calfBuffaloRig: calfBuffaloRig.group,
    sableDogRig: sableDogRig.group,
    cinnamonDogRig: cinnamonDogRig.group,
  }

  // Enforce 100% matte Kazuo Oga gouache rules (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`)
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) enforceGhibliGouacheMaterial(m, sharedUniforms)
      } else if (obj.material) {
        enforceGhibliGouacheMaterial(obj.material, sharedUniforms)
      }
    }
  })

  const update = (dt: number, elapsed: number): void => {
    const safeDt = Math.max(0, Math.min(0.1, dt))
    // Adult buffalo walks slowly / grazes in the marshy wallow with balanced cattle egret
    const adultGrazing = Math.sin(elapsed * 0.42) > 0.25
    adultBuffaloRig.update(safeDt, elapsed, adultGrazing ? 0.0 : 0.52, adultGrazing)

    // Fuzzy taupe calf walks along the upper paddy terrace & crops grass
    const calfGrazing = Math.cos(elapsed * 0.48) > 0.45
    calfBuffaloRig.update(safeDt, elapsed + 1.3, calfGrazing ? 0.0 : 0.72, calfGrazing)

    // Sable-brown Chó Bắc Hà trots cheerfully
    sableDogRig.update(safeDt, elapsed, 1.35, 'trotting')

    // Cinnamon-red Chó Bắc Hà performs an enthusiastic play-bow (`8.5 Hz` tail wag!)
    cinnamonDogRig.update(safeDt, elapsed + 0.7, 0.0, 'play_bow')

    // Coherent traveling wind sway on marsh cattail reeds
    for (let i = 0; i < reedPivots.length; i++) {
      const rp = reedPivots[i]
      const gust = sampleTravelingWindGust(rp.position.x, rp.position.z, elapsed)
      rp.rotation.z = -0.05 - gust * 0.16
      rp.rotation.x = Math.sin(elapsed * 2.1 + i * 0.6) * 0.04 * gust
    }
  }

  // Warm-up pose step so static turntable views immediately display rich biomechanical poses
  for (let step = 0; step < 12; step++) {
    update(1 / 20, 0.8 + step * 0.05)
  }

  return {
    spec: NAHANG_MAMMALS_SHOWCASE_SPEC,
    group,
    namedNodes,
    nocturnalMaterials: [],
    update,
  }
}
