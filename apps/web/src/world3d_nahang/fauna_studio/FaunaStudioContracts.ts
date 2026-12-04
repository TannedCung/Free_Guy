/**
 * Na Hang Studio Ghibli 3D Fauna Studio — Unified Comparative Animal Anatomy,
 * Joint Rig Contracts, Motion/Ecology State Schemas & Kazuo Oga Gouache Tracker.
 *
 * Strict invariants:
 *  - 100% Matte Kazuo Oga Gouache (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`).
 *  - Rest-pose hooves, digitigrade paw pads, and splayed avian toes sit flush at `y = 0.000m`
 *    in local rig ground space.
 *  - Zero per-frame heap allocations across all motion and ecological movement state objects.
 */
import * as THREE from 'three'
import {
  createGhibliGouacheMaterial,
  enforceGhibliGouacheMaterial,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'

export const FAUNA_TWO_PI = Math.PI * 2

// ============================================================================
// 1. Resource Tracker & Matte Kazuo Oga Gouache Enforcement Helpers
// ============================================================================

export interface FaunaResourceTracker {
  geometries: THREE.BufferGeometry[]
  materials: THREE.Material[]
  textures: THREE.Texture[]
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  sharedUniforms?: GhibliShaderUniforms
}

export interface FaunaGouacheMatOptions {
  roughness?: number
  metalness?: number
  map?: THREE.Texture | null
  alphaMap?: THREE.Texture | null
  emissive?: THREE.ColorRepresentation
  emissiveIntensity?: number
  vertexColors?: boolean
  transparent?: boolean
  opacity?: number
  alphaTest?: number
  depthWrite?: boolean
  side?: THREE.Side
  flatShading?: boolean
  nocturnal?: boolean
  brushScale?: number
  brushStrength?: number
  terminatorWarmth?: number
  shadowCoolTint?: number
  name?: string
}

export function createFaunaTracker(sharedUniforms?: GhibliShaderUniforms): FaunaResourceTracker {
  return {
    geometries: [],
    materials: [],
    textures: [],
    nocturnalMaterials: [],
    sharedUniforms,
  }
}

export function trackFaunaGeo<T extends THREE.BufferGeometry>(
  tracker: FaunaResourceTracker,
  geo: T,
): T {
  tracker.geometries.push(geo)
  return geo
}

export function trackFaunaTexture<T extends THREE.Texture>(
  tracker: FaunaResourceTracker,
  tex: T,
): T {
  tracker.textures.push(tex)
  return tex
}

const _faunaColorScratch = new THREE.Color()
const _faunaEmissiveScratch = new THREE.Color()
const _faunaSharedMatCacheByUniforms = new WeakMap<
  GhibliShaderUniforms,
  Map<string, THREE.MeshStandardMaterial>
>()
const _faunaFallbackMatCache = new Map<string, THREE.MeshStandardMaterial>()

function getFaunaMatCache(
  sharedUniforms?: GhibliShaderUniforms,
): Map<string, THREE.MeshStandardMaterial> {
  if (!sharedUniforms) return _faunaFallbackMatCache
  let cache = _faunaSharedMatCacheByUniforms.get(sharedUniforms)
  if (!cache) {
    cache = new Map()
    _faunaSharedMatCacheByUniforms.set(sharedUniforms, cache)
  }
  return cache
}

/**
 * Creates (or reuses from the palette cache) a Studio Ghibli / Kazuo Oga matte gouache
 * `MeshStandardMaterial` strictly clamped to `roughness >= 0.74`, `metalness <= 0.08`, `fog = false`.
 */
export function makeFaunaGouacheMat(
  tracker: FaunaResourceTracker,
  color: THREE.ColorRepresentation,
  roughness = 0.85,
  opts?: FaunaGouacheMatOptions,
): THREE.MeshStandardMaterial {
  const clampedRoughness = Math.max(0.74, Math.min(1.0, opts?.roughness ?? roughness))
  const clampedMetalness = Math.max(0.0, Math.min(0.08, opts?.metalness ?? 0.02))
  const side = opts?.side ?? THREE.FrontSide
  const flatShading = opts?.flatShading ?? false
  const transparent = opts?.transparent ?? false
  const opacity = opts?.opacity ?? 1.0
  const alphaTest = opts?.alphaTest ?? 0.0
  const vertexColors = opts?.vertexColors ?? false
  const emissiveIntensity = opts?.emissiveIntensity ?? 0
  const brushScale = opts?.brushScale ?? 1.45
  const brushStrength = opts?.brushStrength ?? (opts?.map ? 0.048 : 0.08)
  const terminatorWarmth = opts?.terminatorWarmth ?? 0.2
  const shadowCoolTint = opts?.shadowCoolTint ?? 0.28
  const depthWrite = opts?.depthWrite ?? true

  // Share palette materials across runtime scene instances (when sharedUniforms is bound);
  // keep standalone unit-test rigs (sharedUniforms === undefined) individually tracked for deterministic dispose().
  const canCache = Boolean(tracker.sharedUniforms) && !opts?.nocturnal && !transparent
  let cacheKey = ''
  if (canCache) {
    _faunaColorScratch.set(color)
    const emHex =
      opts?.emissive !== undefined && emissiveIntensity > 0
        ? _faunaEmissiveScratch.set(opts.emissive).getHexString()
        : '0'
    cacheKey = `${_faunaColorScratch.getHexString()}|${Math.round(clampedRoughness * 100)}|${Math.round(clampedMetalness * 100)}|${opts?.map?.uuid ?? ''}|${opts?.alphaMap?.uuid ?? ''}|${emHex}|${Math.round(emissiveIntensity * 100)}|${vertexColors ? 1 : 0}|${Math.round(alphaTest * 100)}|${side}|${flatShading ? 1 : 0}|${depthWrite ? 1 : 0}|${Math.round(brushScale * 100)}|${Math.round(brushStrength * 1000)}|${Math.round(terminatorWarmth * 100)}|${Math.round(shadowCoolTint * 100)}`
    const cached = getFaunaMatCache(tracker.sharedUniforms).get(cacheKey)
    if (cached) {
      return cached
    }
  }

  const mat = createGhibliGouacheMaterial({
    color,
    sharedUniforms: tracker.sharedUniforms,
    roughness: clampedRoughness,
    metalness: clampedMetalness,
    map: opts?.map ?? null,
    alphaMap: opts?.alphaMap ?? null,
    emissive: opts?.emissive,
    emissiveIntensity,
    vertexColors,
    transparent,
    opacity,
    alphaTest,
    side,
    flatShading,
    brushScale,
    brushStrength,
    terminatorWarmth,
    shadowCoolTint,
    allowSmoothSpecular: false,
    name: opts?.name,
  })

  if (opts?.depthWrite !== undefined) {
    mat.depthWrite = opts.depthWrite
  }
  mat.fog = false
  mat.roughness = Math.max(0.74, mat.roughness)
  mat.metalness = Math.min(0.08, Math.max(0.0, mat.metalness))

  if (canCache) {
    mat.userData.__ghibliSharedPaletteMat = true
    getFaunaMatCache(tracker.sharedUniforms).set(cacheKey, mat)
  } else {
    tracker.materials.push(mat)
    if (opts?.nocturnal) {
      tracker.nocturnalMaterials.push(mat)
    }
  }
  return mat
}

/**
 * Enforces Kazuo Oga matte gouache invariants (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`)
 * across every mesh in a fauna rig or showcase hierarchy.
 */
export function enforceFaunaGouache(
  root: THREE.Object3D,
  sharedUniforms?: GhibliShaderUniforms,
  castShadow?: boolean,
): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (castShadow !== undefined) {
        obj.castShadow = castShadow
      }
      obj.receiveShadow = true
      if (Array.isArray(obj.material)) {
        for (let i = 0; i < obj.material.length; i++) {
          const m = obj.material[i]
          enforceGhibliGouacheMaterial(m, sharedUniforms)
          if (m instanceof THREE.MeshStandardMaterial) {
            m.roughness = Math.max(0.74, m.roughness)
            m.metalness = Math.min(0.08, Math.max(0.0, m.metalness))
            m.fog = false
          }
        }
      } else if (obj.material) {
        const m = obj.material
        enforceGhibliGouacheMaterial(m, sharedUniforms)
        if (m instanceof THREE.MeshStandardMaterial) {
          m.roughness = Math.max(0.74, m.roughness)
          m.metalness = Math.min(0.08, Math.max(0.0, m.metalness))
          m.fog = false
        }
      }
    }
  })
}

export function disposeFaunaTracker(tracker: FaunaResourceTracker): void {
  for (let i = 0; i < tracker.geometries.length; i++) {
    tracker.geometries[i].dispose()
  }
  for (let i = 0; i < tracker.materials.length; i++) {
    tracker.materials[i].dispose()
  }
  for (let i = 0; i < tracker.textures.length; i++) {
    tracker.textures[i].dispose()
  }
  tracker.geometries.length = 0
  tracker.materials.length = 0
  tracker.textures.length = 0
  tracker.nocturnalMaterials.length = 0
}

// ============================================================================
// 2. Quadruped 4-Joint Limb & 3-Segment Spine Studio Rig Contracts
// ============================================================================

export type QuadrupedSpeciesKind =
  | 'water_buffalo'
  | 'buffalo_calf'
  | 'bac_ha_dog'
  | 'tonkin_monkey'

export type QuadrupedGaitType =
  | 'lateral_walk_4beat'
  | 'diagonal_trot_2beat'
  | 'playful_canter'

export type QuadrupedBehaviorMode =
  | 'locomotion'
  | 'walking'
  | 'trotting'
  | 'cantering'
  | 'grazing'
  | 'looking_chewing'
  | 'happy_sniff_wag'
  | 'play_bow'
  | 'sit_scratch'

/**
 * 4-joint anatomical ungulate / digitigrade limb chain.
 *
 * Canonical hierarchy & rest-pose grounding (`y = 0.000m` in `bodyGroup` space):
 *  - `upperPivot` (scapula/hip -> humerus/femur, backward-compatible alias) at `(xOff, hipRestY, zOff)`
 *  - `lowerPivot` (elbow/stifle -> forearm/crus, backward-compatible alias) child of `upperPivot` at `(0, -upperLen, 0)`
 *  - `hockCarpusPivot` (forward-flexing fore-carpus / backward-angled hind-tarsus hock) child of `lowerPivot` at `(0, -midLen, 0)`
 *  - `fetlockPasternPivot` (cushioned fetlock/pastern joint) child of `hockCarpusPivot` at `(0, -metapodialLen, 0)`
 *  - `hoofMesh` (cloven hoof or digitigrade paw pad) child of `fetlockPasternPivot` at `(0, -hoofHeight, 0)`
 *    with plantar sole resting flush at local `y = 0.000m` (`hipRestY = upperLen + midLen + metapodialLen + hoofHeight`,
 *    or matching optional `rest*RotX` angled neutral stance).
 */
export interface QuadrupedAnatomicalLeg {
  /** Scapula/shoulder or hip/pelvis -> humerus/femur (backward-compatible alias) */
  upperPivot: THREE.Group
  /** Elbow or stifle -> radius-ulna/tibia-crus (backward-compatible alias) */
  lowerPivot: THREE.Group
  /** True forward-flexing fore-carpus knee OR backward-angled hind-tarsus hock */
  hockCarpusPivot: THREE.Group
  /** Distal fetlock/pastern cushion joint */
  fetlockPasternPivot: THREE.Group
  /** Cloven hoof or digitigrade cream-socked paw pad resting flush at `y = 0.000m` */
  hoofMesh: THREE.Object3D
  /** Proximal segment length (humerus / femur) in meters */
  upperLen: number
  /** Middle segment length (forearm / crus) in meters */
  midLen: number
  /** Metapodial segment length (cannon / metacarpus-metatarsus) in meters */
  metapodialLen: number
  /** Fetlock-to-sole vertical height in meters */
  hoofHeight: number
  /** Optional rest-pose hip/shoulder height above `y = 0.000m` (defaults to sum of segment lengths) */
  restHipY?: number
  /** Optional rest-pose neutral joint angles (rad) when sculpted with standing hock/stifle angulation */
  restUpperRotX?: number
  restLowerRotX?: number
  restHockRotX?: number
  restFetlockRotX?: number
  isFront?: boolean
}

export interface QuadrupedMotionState {
  gaitPhaseRad: number
  walkBlend: number
  trotBlend: number
  canterBlend: number
  grazeBlend: number
  bowBlend: number
  sitBlend: number
  smoothedSpeedMps: number
  slopePitchRad: number
  turnBankRad: number
  spineRollRad: number
  lumbarYawRad: number
  thoracicYawRad: number
  breathPhaseRad: number
  neckPitchRad: number
  neckUpperPitchRad: number
  headPitchRad: number
  headYawRad: number
  headRollRad: number
  jawPitchRad: number
  jawYawRad: number
  blinkAmount: number
  nextBlinkAtSec: number
  earFlickPhaseL: number
  earFlickPhaseR: number
  tailWavePhase: number
  egretRollRad: number
  egretPitchRad: number
  egretNeckPitchRad: number
  egretNeckYawRad: number
  seed: number
}

export interface QuadrupedStudioRig {
  root: THREE.Group
  bodyGroup: THREE.Group
  pelvisGroup: THREE.Group
  lumbarGroup: THREE.Group
  /** Thoracic ribcage group (expands gently with breathing) */
  thoracicGroup: THREE.Group
  /** Backward-compatible alias for `thoracicGroup` (or primary spine container) */
  spineGroup: THREE.Group
  /** Base of cervical neck chain */
  cervicalBasePivot: THREE.Group
  /** Backward-compatible alias for `cervicalBasePivot` */
  neckPivot: THREE.Group
  cervicalUpperPivot: THREE.Group
  headPivot: THREE.Group
  jawPivot: THREE.Group
  tongueMesh: THREE.Object3D | null
  earL: THREE.Group
  earR: THREE.Group
  eyelidL: THREE.Object3D
  eyelidR: THREE.Object3D
  tailBase: THREE.Group
  tailMid: THREE.Group
  tailTip: THREE.Group
  legs: {
    frontL: QuadrupedAnatomicalLeg
    frontR: QuadrupedAnatomicalLeg
    hindL: QuadrupedAnatomicalLeg
    hindR: QuadrupedAnatomicalLeg
  }
  bodyLengthM: number
  shoulderHeightM: number
  hipHeightM: number
  speciesKind?: QuadrupedSpeciesKind
  cattleEgretNode?: THREE.Group | null
  egretNeckPivot?: THREE.Group | null
  egretWingL?: THREE.Object3D | null
  egretWingR?: THREE.Object3D | null
  state: QuadrupedMotionState
}

export interface QuadrupedMotionParams {
  dt: number
  elapsed: number
  speedMps?: number
  strideLengthM?: number
  gait?: QuadrupedGaitType
  behavior?: QuadrupedBehaviorMode
  /** Front-minus-rear terrain slope pitch angle in radians (`> 0` = walking uphill) */
  groundSlopeRad?: number
  /** Optional individual ground height offsets (meters) relative to rig datum `y = 0` */
  footGroundOffsetFL?: number
  footGroundOffsetFR?: number
  footGroundOffsetHL?: number
  footGroundOffsetHR?: number
  /** Signed turning rate (rad/s) for subtle centripetal torso lean & lumbar curve */
  turnRateRadPerSec?: number
  isCalf?: boolean
  isPuppy?: boolean
}

export function createInitialQuadrupedMotionState(seed = 101): QuadrupedMotionState {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  const unit = s - Math.floor(s)
  return {
    gaitPhaseRad: unit * FAUNA_TWO_PI,
    walkBlend: 0,
    trotBlend: 0,
    canterBlend: 0,
    grazeBlend: 0,
    bowBlend: 0,
    sitBlend: 0,
    smoothedSpeedMps: 0,
    slopePitchRad: 0,
    turnBankRad: 0,
    spineRollRad: 0,
    lumbarYawRad: 0,
    thoracicYawRad: 0,
    breathPhaseRad: unit * FAUNA_TWO_PI,
    neckPitchRad: 0.08,
    neckUpperPitchRad: 0.04,
    headPitchRad: 0.03,
    headYawRad: 0,
    headRollRad: 0,
    jawPitchRad: 0,
    jawYawRad: 0,
    blinkAmount: 0,
    nextBlinkAtSec: 1.4 + unit * 3.2,
    earFlickPhaseL: unit * 5.0,
    earFlickPhaseR: unit * 8.3 + 1.7,
    tailWavePhase: unit * FAUNA_TWO_PI,
    egretRollRad: 0,
    egretPitchRad: 0,
    egretNeckPitchRad: 0,
    egretNeckYawRad: 0,
    seed,
  }
}

// ============================================================================
// 3. Avian Reversed-Hock Leg, 3-Joint Wing & Axial Studio Rig Contracts
// ============================================================================

export type AvianSpeciesKind =
  | 'rooster'
  | 'hen'
  | 'chick'
  | 'wading_egret'
  | 'soaring_egret'
  | 'stream_duck'

export type AvianBehaviorMode =
  | 'idle_lookout'
  | 'walking'
  | 'foraging_peck'
  | 'ground_scratch'
  | 'rooster_crow'
  | 'wading_stalk'
  | 'egret_coil'
  | 'egret_spear_strike'
  | 'egret_swallow'
  | 'soaring_flap'
  | 'thermal_glide'
  | 'duck_swim'
  | 'duck_dabble'
  | 'duck_tail_shake'

/**
 * Reversed-hock avian anatomical leg chain.
 *
 * Canonical hierarchy & rest-pose grounding (`y = 0.000m` in rig root space):
 *  - `hipPivot` at `(xOff, hipRestY, zOff)` -> `tibiotarsusPivot`
 *  - `hockPivot` (reversed avian intertarsal ankle!) at `(0, -tibioLen, 0)` -> `tarsusPivot`
 *  - `footPivot` at `(0, -tarsusLen, 0)` -> `toesSplayPivot` at `(0, -footHeight, 0)`
 *  - In stance, `toesSplayPivot` splays flat on `y = 0.000m`; in swing, toes curl inward!
 */
export interface AvianAnatomicalLeg {
  hipPivot: THREE.Group
  tibiotarsusPivot: THREE.Group
  /** Reversed avian intertarsal ankle (flexes backward so tarsus lifts cleanly forward/up) */
  hockPivot: THREE.Group
  tarsusPivot: THREE.Group
  footPivot: THREE.Group
  /** Curls toes inward during swing lift; splays flat at `y = 0.000m` during stance */
  toesSplayPivot: THREE.Group
  tibioLen: number
  tarsusLen: number
  footHeight: number
  restHipY?: number
}

/**
 * 3-joint avian wing chain supporting folded rest, courtyard wing-flaps, and cambered soaring flight
 * with upstroke wrist-fold & primary feather aero-pitch twist.
 */
export interface AvianWingChain {
  shoulderPivot: THREE.Group
  ulnaElbowPivot: THREE.Group
  handCarpusPivot: THREE.Group
  innerSpanM?: number
  outerSpanM?: number
}

export interface AvianMotionState {
  gaitPhaseRad: number
  wingPhaseRad: number
  walkBlend: number
  peckBlend: number
  scratchBlend: number
  crowBlend: number
  strikeBlend: number
  glideBlend: number
  dabbleBlend: number
  bodyPitchRad: number
  bodyRollRad: number
  neckBasePitchRad: number
  neckMidPitchRad: number
  neckUpperPitchRad: number
  headPitchRad: number
  headYawRad: number
  headThrustOffsetZ: number
  beakOpenRad: number
  blinkAmount: number
  nextBlinkAtSec: number
  tailSwayYawRad: number
  seed: number
}

export interface AvianStudioRig {
  root: THREE.Group
  species: AvianSpeciesKind
  keelBodyGroup: THREE.Group
  neckBase: THREE.Group
  neckMid: THREE.Group
  neckUpper: THREE.Group
  headPivot: THREE.Group
  beakUpper: THREE.Object3D | null
  beakLower: THREE.Object3D | null
  eyelidL: THREE.Object3D | null
  eyelidR: THREE.Object3D | null
  tailFanPivot: THREE.Group
  wingL: AvianWingChain
  wingR: AvianWingChain
  legL: AvianAnatomicalLeg | null
  legR: AvianAnatomicalLeg | null
  wattlePivotL?: THREE.Object3D | null
  wattlePivotR?: THREE.Object3D | null
  breastPlumesPivot?: THREE.Object3D | null
  backPlumesPivot?: THREE.Object3D | null
  trailingLegsPivot?: THREE.Group | null
  paddleL?: THREE.Group | null
  paddleR?: THREE.Group | null
  wakeRipple?: THREE.Object3D | null
  hipHeightM: number
  strideLengthM: number
  state: AvianMotionState
}

export interface AvianMotionParams {
  dt: number
  elapsed: number
  behavior?: AvianBehaviorMode
  speedMps?: number
  /** `0.0` = pure cambered thermal glide, `1.0` = active climbing wingbeat stroke */
  flapEnvelope?: number
  /** Explicit phase override (rad) for synchronized/staggered flock wingbeats */
  wingPhaseOverrideRad?: number
  /** Sub-behavior timer (seconds) for multi-tap peck, scratch, crow, or egret strike cycles */
  modeTimerSec?: number
  groundSlopeRad?: number
}

export function createInitialAvianMotionState(seed = 307): AvianMotionState {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  const unit = s - Math.floor(s)
  return {
    gaitPhaseRad: unit * FAUNA_TWO_PI,
    wingPhaseRad: unit * FAUNA_TWO_PI,
    walkBlend: 0,
    peckBlend: 0,
    scratchBlend: 0,
    crowBlend: 0,
    strikeBlend: 0,
    glideBlend: 0,
    dabbleBlend: 0,
    bodyPitchRad: 0,
    bodyRollRad: 0,
    neckBasePitchRad: 0,
    neckMidPitchRad: 0,
    neckUpperPitchRad: 0,
    headPitchRad: 0,
    headYawRad: 0,
    headThrustOffsetZ: 0,
    beakOpenRad: 0,
    blinkAmount: 0,
    nextBlinkAtSec: 1.1 + unit * 2.6,
    tailSwayYawRad: 0,
    seed,
  }
}

// ============================================================================
// 4. Carangiform 5-Segment Fish & Lepidoptera Butterfly Rig Contracts
// ============================================================================

export type CarangiformFishVariant = 'ca_lang_catfish' | 'golden_carp'

export interface CarangiformFishMotionState {
  swimPhaseRad: number
  gillPhaseRad: number
  smoothedSpeedScale: number
  turnCurvatureBias: number
  seed: number
}

/**
 * 5-segment carangiform piscine axial spine (`headOperculum -> trunkAnt -> trunkMid -> caudalPeduncle -> caudalFin`).
 * Driven by a quadratic nose-to-tail amplitude envelope (`0.04 -> 1.0`) so the head stays steady
 * while the caudal peduncle & forked tail fin whip fluidly through the water.
 */
export interface CarangiformFishRig {
  root: THREE.Group
  variant: CarangiformFishVariant
  headOperculum: THREE.Group
  gillL: THREE.Object3D
  gillR: THREE.Object3D
  barbelL?: THREE.Object3D | null
  barbelR?: THREE.Object3D | null
  chinBarbelL?: THREE.Object3D | null
  chinBarbelR?: THREE.Object3D | null
  trunkAnt: THREE.Group
  pectoralL: THREE.Group
  pectoralR: THREE.Group
  trunkMid: THREE.Group
  dorsalFin: THREE.Object3D
  caudalPeduncle: THREE.Group
  caudalFin: THREE.Group
  bodyLengthM: number
  state: CarangiformFishMotionState
}

export interface CarangiformFishMotionParams {
  dt: number
  elapsed: number
  speedScale?: number
  turnCurvature?: number
}

export function createInitialFishMotionState(seed = 809): CarangiformFishMotionState {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  const unit = s - Math.floor(s)
  return {
    swimPhaseRad: unit * FAUNA_TWO_PI,
    gillPhaseRad: unit * FAUNA_TWO_PI,
    smoothedSpeedScale: 1.0,
    turnCurvatureBias: 0,
    seed,
  }
}

export interface ButterflyMotionState {
  wingPhaseRad: number
  baskBlend: number
  thoraxPitchRad: number
  abdomenPitchRad: number
  seed: number
}

export interface ButterflyLepidopteraRig {
  root: THREE.Group
  thoraxPivot: THREE.Group
  abdomenPivot: THREE.Group
  forewingL: THREE.Group
  forewingR: THREE.Group
  hindwingL: THREE.Group
  hindwingR: THREE.Group
  proboscisPivot: THREE.Object3D | null
  antennaL?: THREE.Object3D | null
  antennaR?: THREE.Object3D | null
  state: ButterflyMotionState
}

export interface ButterflyMotionParams {
  dt: number
  elapsed: number
  flapHz?: number
  /** `true` when perched on a wildflower slowly basking wings open/shut */
  isPerchedBasking?: boolean
  glideFactor?: number
}

export function createInitialButterflyMotionState(seed = 1207): ButterflyMotionState {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  const unit = s - Math.floor(s)
  return {
    wingPhaseRad: unit * FAUNA_TWO_PI,
    baskBlend: 0,
    thoraxPitchRad: 0,
    abdomenPitchRad: 0,
    seed,
  }
}

// ============================================================================
// 5. Ecological World-Space Steering, Herding & Flocking State Contracts
// ============================================================================

export interface MotherCalfHerdingState {
  motherU: number
  motherX: number
  motherY: number
  motherZ: number
  motherYawRad: number
  motherSpeedMps: number
  motherSlopeRad: number
  motherTurnRateRad: number
  motherBehavior: 'walking' | 'grazing' | 'looking_chewing'
  motherTimerSec: number

  calfX: number
  calfY: number
  calfZ: number
  calfVx: number
  calfVz: number
  calfYawRad: number
  calfSpeedMps: number
  calfSlopeRad: number
  calfTurnRateRad: number
  calfGait: QuadrupedGaitType
  calfBehavior: 'walking' | 'trotting' | 'grazing' | 'looking_chewing'
  calfWanderPhase: number

  egretPitchRad: number
  egretRollRad: number
  egretWingBalance: number
  seed: number
}

export interface CuriousDogMovementState {
  u: number
  x: number
  y: number
  z: number
  yawRad: number
  bankRollRad: number
  slopePitchRad: number
  turnRateRad: number
  speedMps: number
  behavior: 'trotting' | 'happy_sniff_wag' | 'play_bow'
  timerSec: number
  seed: number
}

export interface HenChickAgentSlot {
  x: number
  y: number
  z: number
  vx: number
  vz: number
  yawRad: number
  speedMps: number
  behavior: AvianBehaviorMode
  modeTimerSec: number
  modeDurationSec: number
  seed: number
}

export interface HenAndChicksForagingState {
  centerX: number
  centerZ: number
  radiusM: number
  henX: number
  henY: number
  henZ: number
  henTargetX: number
  henTargetZ: number
  henYawRad: number
  henSpeedMps: number
  henBehavior: AvianBehaviorMode
  henTimerSec: number
  henDurationSec: number
  chicks: HenChickAgentSlot[]
  seed: number
}

export interface ThermalBirdFlockMemberState {
  u: number
  x: number
  y: number
  z: number
  yawRad: number
  pitchRad: number
  rollRad: number
  speedMps: number
  flapEnvelope: number
  wingPhaseRad: number
  slotRightM: number
  slotUpM: number
  seed: number
}

export interface BurstAndCoastFishMemberState {
  u: number
  x: number
  y: number
  z: number
  yawRad: number
  pitchRad: number
  rollRad: number
  speedMps: number
  speedScale: number
  turnCurvature: number
  burstPhaseSec: number
  burstCycleSec: number
  laneOffsetM: number
  depthOffsetM: number
  seed: number
}

export interface FlowerHopButterflyMemberState {
  x: number
  y: number
  z: number
  prevX: number
  prevZ: number
  yawRad: number
  pitchRad: number
  rollRad: number
  isPerchedBasking: boolean
  glideFactor: number
  flapHz: number
  cycleTimerSec: number
  flightDurationSec: number
  perchDurationSec: number
  perchX: number
  perchZ: number
  perchHeightM: number
  freqX: number
  freqY: number
  freqZ: number
  radX: number
  radZ: number
  phaseOffset: number
  seed: number
}
