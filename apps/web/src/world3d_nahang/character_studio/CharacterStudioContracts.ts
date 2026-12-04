/**
 * Na Hang Studio Ghibli 3D Character Studio — Consolidated 7D+ Contracts,
 * 32-Joint Anatomical Rig Schema, Biomechanical Motion Types & Kazuo Oga Material Helpers.
 *
 * Strict invariants:
 *  - 100% backward type-compatibility with `GhibliCharacterSpec`, `GhibliCharacterBuildOptions`,
 *    `BuiltGhibliCharacterRig`, and `GhibliWalkAnimParams` in `objects/GhibliCharacterRig.ts`.
 *  - 100% Matte Kazuo Oga Gouache (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`).
 *  - Rest-pose shoe/slipper soles align flush at `y = 0.000m` in `bodyGroup` space through
 *    `pelvisGroup -> hipL/R -> kneeL/R -> ankleL/R -> heelPivotL/R -> ballToePivotL/R`.
 */
import * as THREE from 'three'
import {
  createGhibliGouacheMaterial,
  enforceGhibliGouacheMaterial,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'

export const DEFAULT_GHIBLI_DIORAMA_SCALE = 1.38
export const TWO_PI = Math.PI * 2

// ============================================================================
// 1. Consolidated 7D+ Cultural & Anatomical Appearance Schema
// ============================================================================

export type GhibliStature = 'short' | 'average' | 'tall'
export type GhibliBodyBuild = 'slender' | 'athletic' | 'stocky' | 'plump'

export type GhibliFacialExpression = 'warm_smile' | 'focused' | 'cheerful' | 'serene'
export type GhibliGlassesStyle = 'round_wire' | 'safety_clear' | 'none'
export type GhibliFacialHairStyle = 'wispy_beard' | 'mustache' | 'none'
export type GhibliEyeShape = 'round_warm' | 'almond_gentle' | 'wise_narrow' | 'bright_child'
export type GhibliBrowArch = 'soft_arch' | 'determined' | 'kind_droop'
export type GhibliNoseProfile = 'button' | 'straight_bridge' | 'broad_warm'
export type GhibliAgeCharacter = 'child' | 'youth' | 'adult' | 'elder'
export type GhibliEarringStyle = 'silver_hoop' | 'dao_tassel_stud' | 'none'

export interface GhibliFaceSpec {
  skinTone: string
  irisColor: string
  blushColor: string
  expression: GhibliFacialExpression
  glasses?: GhibliGlassesStyle
  facialHair?: GhibliFacialHairStyle
  eyeShape?: GhibliEyeShape
  browArch?: GhibliBrowArch
  noseProfile?: GhibliNoseProfile
  ageCharacter?: GhibliAgeCharacter
  earrings?: GhibliEarringStyle
}

export type GhibliHairStyle =
  | 'tay_chignon_bun'
  | 'short_parted'
  | 'cropped_neat'
  | 'wavy_bob'
  | 'braided_pigtails'
  | 'windswept_fringe'
  | 'dao_shaved_forehead'
  | 'elder_silver_bun'
  | 'long_indigo_braid'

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
  | 'dan_tinh_lute'
  | 'loom_shuttle_beater'
  | 'forging_tongs_hammer'
  | 'tea_roasting_paddle'
  | 'bamboo_fishing_rod'
  | 'none'

export type CraftArtisanRole =
  | 'tay_hat_then_singer'
  | 'tay_ruou_distiller'
  | 'tay_brocade_weaver'
  | 'dao_ritual_drummer'
  | 'shan_tea_roaster'
  | 'buffalo_flute_child'
  | 'tay_dao_blacksmith'

export type NaHangCraftArtisanRole = CraftArtisanRole

export type HandGripMode =
  | 'relaxed_open'
  | 'cylindrical_grip'
  | 'pinch_delicate'
  | 'tray_palm_up'
  | 'flute_fingered'
  | 'lute_neck_pluck'

export type CharacterActivityPose =
  | 'locomotion'
  | 'conversing'
  | 'waving'
  | 'inspecting_clipboard'
  | 'serving_phin_coffee'
  | 'fishing_trap'
  | 'fishing_rod_cast'
  | 'sketching_easel'
  | 'playing_flute'
  | 'playing_dan_tinh'
  | 'weaving_loom'
  | 'distilling_wine'
  | 'drumming_ritual'
  | 'roasting_tea'
  | 'forging_iron'
  | 'riding_scooter'
  | 'seated_rest'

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
  activityPose?: CharacterActivityPose
}

// ============================================================================
// 2. Biomechanical Motion State & Zero-GC Solver Parameters
// ============================================================================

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

/**
 * Extended zero-GC per-rig state with 2nd-order spring velocities, multi-regime gait blends,
 * centripetal turn banking, terrain slope adaptation, saccadic gaze timers, breathing phase,
 * and active bilateral hand grip modes.
 */
export interface StudioMotionState extends GhibliCharacterMotionState {
  // 2nd-order spring velocities for cloth hems, sash, hair, tassels, torque & back-basket
  hemFrontVel: number
  hemBackVel: number
  hemSideLRoll: number
  hemSideLVel: number
  hemSideRRoll: number
  hemSideRVel: number
  sashPitchVel: number
  sashRollVel: number
  tasselPitchVel: number
  tasselRollVel: number
  hairPitchVel: number
  hairRoll: number
  hairRollVel: number
  necklacePitch: number
  necklacePitchVel: number
  basketPitch: number
  basketPitchVel: number

  // Locomotion & terrain adaptation state
  runBlend: number
  turnBankRad: number
  slopePitchRad: number
  smoothedSpeedMps: number
  smoothedGaitBlend: number
  prevPelvisY: number
  pelvisVelY: number
  footOffsetYL: number
  footOffsetYR: number

  // Expressive facial, saccadic gaze & breathing state
  saccadeYaw: number
  saccadePitch: number
  saccadeTargetYaw: number
  saccadeTargetPitch: number
  nextSaccadeAt: number
  headYaw: number
  headPitch: number
  headRoll: number
  breathPhase: number
  talkPhase: number
  activityBlend: number

  // Bilateral hand articulation modes
  gripModeL: HandGripMode
  gripModeR: HandGripMode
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

export interface StudioMotionParams extends GhibliWalkAnimParams {
  speedMps?: number
  runBlend?: number
  turnRateRadPerSec?: number
  groundSlopeRad?: number
  footGroundOffsetYL?: number
  footGroundOffsetYR?: number
  activityPose?: CharacterActivityPose
  activityPhase?: number
  talkIntensity?: number
  /** Skip sub-pixel secondary facial/cloth/tassel micro-bone solvers beyond close-up range (~22m). */
  skipMicroBones?: boolean
}

// ============================================================================
// 3. Base Compatible Rig & Full 32-Joint `StudioCharacterRig`
// ============================================================================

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

/**
 * Full 32+ joint Studio Ghibli anatomical rig extending `BuiltGhibliCharacterRig`.
 *
 * Joint coordinate conventions (in `bodyGroup` local meters prior to `dioramaScale`):
 *  - `pelvisGroup` sits at `(0, hipRestY, 0)` where `hipRestY = thighLen + shinLen + ankleHeight`.
 *  - Axial chain:
 *      `pelvisGroup`
 *        -> `lumbarGroup` (`spineGroup` alias, at `(0, 0, 0)`, extends `+lumbarLen` along `+Y`)
 *        -> `thoracicGroup` (at `(0, lumbarLen, 0)`, extends `+thoracicLen` along `+Y`)
 *        -> `neckGroup` (at `(0, thoracicLen, 0)`, extends `+neckLen` along `+Y`)
 *        -> `headPivot` (at `(0, neckLen + headR * 0.52, 0)`, cranial center at `(0, 0, 0)`)
 *  - Bilateral upper-limb & hand chain (mounted on `thoracicGroup`):
 *      `clavicleL/R` (at `(∓clavicleHalfX, thoracicLen * 0.80, 0)`)
 *        -> `shoulderL/R` (`armL/R` alias, at `(∓(shoulderSpanHalfX - clavicleHalfX), 0, 0)`)
 *        -> `elbowL/R` (at `(0, -upperArmLen, 0)`)
 *        -> `wristL/R` (`handL/R` alias, at `(0, -forearmLen, 0)`)
 *        -> `thumbPivotL/R`, `fingersPivotL/R`, `propPivotL/R` (palm grip center)
 *  - Bilateral lower-limb & heel-toe foot-roll chain (mounted on `pelvisGroup`):
 *      `hipL/R` (`legL/R` alias, at `(∓hipHalfX, 0, 0)`)
 *        -> `kneeL/R` (at `(0, -thighLen, 0)`)
 *        -> `ankleL/R` (at `(0, -shinLen, 0)`, rest `y = ankleHeight`)
 *        -> `heelPivotL/R` (at `(0, -ankleHeight, heelOffsetZ)`, rest `y = 0.000m` sole plane!)
 *        -> `ballToePivotL/R` (at `(0, 0, ballOffsetZ - heelOffsetZ)`, rest `y = 0.000m` sole plane!)
 */
export interface StudioCharacterRig extends BuiltGhibliCharacterRig {
  // Axial chain
  lumbarGroup: THREE.Group
  thoracicGroup: THREE.Group
  neckGroup: THREE.Group

  // Expressive 3D facial rig (children of `headPivot` / `eyeGroupL/R`)
  eyeGroupL: THREE.Group
  eyeGroupR: THREE.Group
  pupilL: THREE.Group
  pupilR: THREE.Group
  eyelidL: THREE.Group
  eyelidR: THREE.Group
  eyebrowL: THREE.Group
  eyebrowR: THREE.Group
  jawGroup: THREE.Group

  // Bilateral upper-limb & articulated hand rig
  clavicleL: THREE.Group
  clavicleR: THREE.Group
  wristL: THREE.Group
  wristR: THREE.Group
  thumbPivotL: THREE.Group
  thumbPivotR: THREE.Group
  fingersPivotL: THREE.Group
  fingersPivotR: THREE.Group

  // Bilateral lower-limb heel-toe roll rig
  heelPivotL: THREE.Group
  heelPivotR: THREE.Group
  ballToePivotL: THREE.Group
  ballToePivotR: THREE.Group

  // Extended secondary spring-bone & accessory sockets
  tunicSideL: THREE.Group | null
  tunicSideR: THREE.Group | null
  necklaceTorquePivot: THREE.Group | null
  backBasketPivot: THREE.Group

  // Exact anatomical segment metrics (local meters inside `bodyGroup` before `dioramaScale`)
  thighLen: number
  shinLen: number
  heelOffsetZ: number
  ballOffsetZ: number
  upperArmLen: number
  forearmLen: number
  clavicleHalfX: number
  shoulderSpanHalfX: number
  lumbarLen: number
  thoracicLen: number
  neckLen: number
  torsoH: number
  headR: number
  halfTorsoW: number
  limbScale: number
  footHalfW: number
  ageCharacter: GhibliAgeCharacter
  bodyBuild: GhibliBodyBuild
  restThoracicKyphosisRad: number

  // Narrowed motion state
  state: StudioMotionState
}

export interface HeldPropAttachResult {
  gripModeL: HandGripMode
  gripModeR: HandGripMode
  restShoulderLPitch?: number
  restShoulderLRoll?: number
  restElbowLPitch?: number
  restShoulderRPitch?: number
  restShoulderRRoll?: number
  restElbowRPitch?: number
  pinwheelRotor?: THREE.Object3D | null
}

// ============================================================================
// 4. Studio Resource Tracker & Kazuo Oga Matte Gouache Material Helpers
// ============================================================================

export interface StudioResourceTracker {
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
  textures: THREE.Texture[]
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  sharedUniforms?: GhibliShaderUniforms
}

export interface StudioGouacheMatOptions {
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
  side?: THREE.Side
  flatShading?: boolean
  nocturnal?: boolean
  brushScale?: number
  brushStrength?: number
  terminatorWarmth?: number
  shadowCoolTint?: number
  name?: string
}

export function createStudioTracker(sharedUniforms?: GhibliShaderUniforms): StudioResourceTracker {
  return {
    geometries: [],
    materials: [],
    textures: [],
    nocturnalMaterials: [],
    sharedUniforms,
  }
}

export function trackStudioGeo<T extends THREE.BufferGeometry>(
  tracker: StudioResourceTracker,
  geo: T,
): T {
  tracker.geometries.push(geo)
  return geo
}

const _studioColorScratch = new THREE.Color()
const _studioEmissiveScratch = new THREE.Color()
const _studioSharedMatCacheByUniforms = new WeakMap<
  GhibliShaderUniforms,
  Map<string, THREE.MeshStandardMaterial>
>()
const _studioFallbackMatCache = new Map<string, THREE.MeshStandardMaterial>()

function getStudioMatCache(
  sharedUniforms?: GhibliShaderUniforms,
): Map<string, THREE.MeshStandardMaterial> {
  if (!sharedUniforms) return _studioFallbackMatCache
  let cache = _studioSharedMatCacheByUniforms.get(sharedUniforms)
  if (!cache) {
    cache = new Map()
    _studioSharedMatCacheByUniforms.set(sharedUniforms, cache)
  }
  return cache
}

/**
 * Creates (or reuses from the palette cache) a Studio Ghibli / Kazuo Oga matte gouache
 * `MeshStandardMaterial` strictly clamped to `roughness >= 0.74`, `metalness <= 0.08`, `fog = false`.
 */
export function makeStudioGouacheMat(
  tracker: StudioResourceTracker,
  color: THREE.ColorRepresentation,
  roughness = 0.84,
  opts?: StudioGouacheMatOptions,
): THREE.MeshStandardMaterial {
  const clampedRoughness = Math.max(0.74, Math.min(1.0, opts?.roughness ?? roughness))
  const clampedMetalness = Math.max(0.0, Math.min(0.08, opts?.metalness ?? 0.03))
  const side = opts?.side ?? THREE.FrontSide
  const flatShading = opts?.flatShading ?? false
  const transparent = opts?.transparent ?? false
  const opacity = opts?.opacity ?? 1.0
  const alphaTest = opts?.alphaTest ?? 0.0
  const vertexColors = opts?.vertexColors ?? false
  const emissiveIntensity = opts?.emissiveIntensity ?? 0
  const brushScale = opts?.brushScale ?? 1.25
  const brushStrength = opts?.brushStrength ?? (opts?.map ? 0.045 : 0.075)
  const terminatorWarmth = opts?.terminatorWarmth ?? 0.2
  const shadowCoolTint = opts?.shadowCoolTint ?? 0.26

  // Share palette materials across runtime scene instances (when sharedUniforms is bound);
  // keep standalone unit-test rigs (sharedUniforms === undefined) individually tracked for deterministic dispose().
  const canCache = Boolean(tracker.sharedUniforms) && !opts?.nocturnal
  let cacheKey = ''
  if (canCache) {
    _studioColorScratch.set(color)
    const emHex =
      opts?.emissive !== undefined && emissiveIntensity > 0
        ? _studioEmissiveScratch.set(opts.emissive).getHexString()
        : '0'
    cacheKey = `${_studioColorScratch.getHexString()}|${Math.round(clampedRoughness * 100)}|${Math.round(clampedMetalness * 100)}|${opts?.map?.uuid ?? ''}|${opts?.alphaMap?.uuid ?? ''}|${emHex}|${Math.round(emissiveIntensity * 100)}|${vertexColors ? 1 : 0}|${transparent ? 1 : 0}|${Math.round(opacity * 100)}|${Math.round(alphaTest * 100)}|${side}|${flatShading ? 1 : 0}|${Math.round(brushScale * 100)}|${Math.round(brushStrength * 1000)}|${Math.round(terminatorWarmth * 100)}|${Math.round(shadowCoolTint * 100)}`
    const cached = getStudioMatCache(tracker.sharedUniforms).get(cacheKey)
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
  mat.fog = false
  mat.roughness = Math.max(0.74, mat.roughness)
  mat.metalness = Math.min(0.08, Math.max(0.0, mat.metalness))

  if (canCache) {
    mat.userData.__ghibliSharedPaletteMat = true
    getStudioMatCache(tracker.sharedUniforms).set(cacheKey, mat)
  } else {
    tracker.materials.push(mat)
    tracker.nocturnalMaterials.push(mat)
  }
  return mat
}

/**
 * Enforces Kazuo Oga matte gouache invariants (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`)
 * across every mesh in a character hierarchy.
 */
export function enforceStudioCharacterGouache(
  root: THREE.Object3D,
  sharedUniforms?: GhibliShaderUniforms,
): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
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

export function disposeStudioTracker(tracker: StudioResourceTracker): void {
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
// 5. Shared Zero-GC Scalar Math & Proportion Helpers
// ============================================================================

export function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  const alpha = 1.0 - Math.exp(-stiffness * Math.max(0, dt))
  return current + (target - current) * alpha
}

export function seededUnit(seed: number, salt: number): number {
  const s = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453
  return s - Math.floor(s)
}

export function resolveCharacterAge(spec: GhibliCharacterSpec): GhibliAgeCharacter {
  if (spec.face.ageCharacter) return spec.face.ageCharacter
  if (spec.stature === 'short' && spec.heightM < 1.38) return 'child'
  if (
    spec.hairStyle === 'elder_silver_bun' ||
    spec.face.facialHair === 'wispy_beard' ||
    spec.face.eyeShape === 'wise_narrow'
  ) {
    return 'elder'
  }
  if (spec.heightM < 1.5 && spec.attire.style === 'school_scarf_uniform') return 'youth'
  return 'adult'
}
