/**
 * Na Hang Studio Ghibli 3D Character Studio — Phase 1 VRM 1.0 & SkinnedMesh Runtime Adapter
 * (`VrmCharacterAdapter.ts`).
 *
 * Bridges Free Guy's existing procedural character pipeline (`GhibliCharacterSpec`,
 * `StudioMotionParams`, `assembleCharacterInStudio`, `solveCharacterMotionZeroGC`) to real
 * GPU-skinned VRM 1.0 (`@pixiv/three-vrm` + `@pixiv/three-vrm-animation`) and rigged `.glb`
 * `SkinnedMesh` avatars with zero breaking changes and guaranteed automatic fallback:
 *
 *  - Loads `.vrm` (VRM 1.0 and VRM 0.x normalized via `VRMUtils.rotateVRM0`) or plain rigged
 *    `.glb` `SkinnedMesh` assets asynchronously while immediately presenting the procedural
 *    `assembleCharacterInStudio` rig with zero pop-in crash or unhandled network errors.
 *  - Maps Free Guy's locomotion (`gaitBlend`, `runBlend`, `stridePhaseRad`, `turnRateRadPerSec`,
 *    `groundSlopeRad`), activity poses (`locomotion`, `waving`, `conversing`, `seated_rest`,
 *    `inspecting_clipboard`, `serving_phin_coffee`, etc.), `talkIntensity` -> VRM mouth visemes
 *    (`aa` / `ih` / `ou`), facial expressions (`warm_smile` / `focused` / `cheerful` / `serene`)
 *    -> `VRMExpressionManager`, natural blinking, coupled head+eye `VRMLookAt`, and Na Hang
 *    wind-reactive `VRMSpringBoneManager` updates.
 *  - Harmonizes both `MToonMaterial` and PBR `MeshStandardMaterial` to match Na Hang's Kazuo Oga
 *    warm gouache lighting, soft painterly shading, warm sunlit rim, and `fog = false` invariant.
 *  - Supports optional `.vrma` (`VRMAnimation`) clip retargeting via `createVRMAnimationClip`
 *    alongside embedded glTF `AnimationClip` playback.
 */
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import {
  MToonMaterial,
  MToonMaterialOutlineWidthMode,
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from '@pixiv/three-vrm'
import {
  VRMAnimation,
  VRMAnimationLoaderPlugin,
  createVRMAnimationClip,
} from '@pixiv/three-vrm-animation'
import { VRM_HERO_SAMPLE_URL } from '../../config/env'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import {
  enforceGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'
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
  type GhibliCharacterBuildOptions,
  type GhibliCharacterSpec,
  type GhibliFacialExpression,
  type StudioCharacterRig,
  type StudioMotionParams,
} from './CharacterStudioContracts'
import { solveCharacterMotionZeroGC } from './MotionEngine'
import { assembleCharacterInStudio } from './SkeletonRigStudio'

// ============================================================================
// 1. Public Constants & Contracts
// ============================================================================

export const VRM_SAMPLE_CDN_FALLBACK_URL =
  'https://raw.githubusercontent.com/pixiv/three-vrm/dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm'

export type VrmRenderMode = 'procedural_fallback' | 'vrm' | 'skinned_glb'

export interface VrmVisemeWeights {
  aa: number
  ih: number
  ou: number
}

export type VrmExpressionWeights = Partial<Record<VRMExpressionPresetName, number>>

export interface VrmMaterialHarmonizeOptions {
  sharedUniforms?: GhibliShaderUniforms
  /** Softly blends MToon shadeColorFactor toward Kazuo Oga atmospheric shadow tint (0..1, default 0.18). */
  shadowTintStrength?: number
  /** Clamp MToon shadingToonyFactor into warm painterly range (default [0.34, 0.66]). */
  minToonyFactor?: number
  maxToonyFactor?: number
  /** Convert PBR `MeshStandardMaterial` on `skinned_glb` `SkinnedMesh`es into Kazuo Oga `MToonMaterial` (default true when `vrm == null`). */
  upgradeSkinnedGlbToMToon?: boolean
  /** Attach a subtle Studio Ghibli ink outline hull pass (`isOutline: true`) to upgraded non-eye MToon `SkinnedMesh`es (default true). */
  enableOutlines?: boolean
  /** World-space ink outline width in meters (default 0.0020m). */
  outlineWidthFactor?: number
  /** Enforce Kazuo Oga matte gouache roughness/metalness on PBR MeshStandardMaterial (default true). */
  enforcePbrGouache?: boolean
  /** Disable distance fog on character materials to match Na Hang character invariant (default true). */
  disableFog?: boolean
}

export interface VrmMaterialHarmonizeReport {
  mtoonTuned: number
  mtoonUpgraded: number
  metallicPreserved: number
  corneaPreserved: number
  outlineMeshesCreated: number
  pbrTuned: number
  skinnedMeshes: number
}

export interface VrmCharacterAdapterOptions {
  spec: GhibliCharacterSpec
  buildOptions?: GhibliCharacterBuildOptions
  /** Optional pre-built procedural rig to reuse as fallback (avoids duplicate geometry when attaching to AgentAvatar3D). */
  existingProceduralRig?: StudioCharacterRig
  /** Primary `.vrm` or rigged `.glb` asset URL. If omitted/empty, stays in `procedural_fallback`. */
  assetUrl?: string | null
  /** Optional ordered fallback URLs tried if `assetUrl` fails before dropping to procedural fallback. */
  fallbackAssetUrls?: readonly string[]
  /** Initial facial expression override (defaults to `spec.face.expression`). */
  expression?: GhibliFacialExpression
  /** Target world height in meters (defaults to `spec.heightM * dioramaScale`). */
  targetHeightM?: number
  /** Diorama scale factor (defaults to `buildOptions.dioramaScale ?? DEFAULT_GHIBLI_DIORAMA_SCALE`). */
  dioramaScale?: number
  /** Harmonize MToon / PBR materials into Na Hang's Studio Ghibli gouache lighting (default true). */
  harmonizeMaterials?: boolean
  /** Material harmonization fine-tuning options. */
  materialOptions?: VrmMaterialHarmonizeOptions
  /** Feed Na Hang wind gusts subtly into VRM SpringBones (default true). */
  enableWindSpringBones?: boolean
  /** Automatically begin async asset loading on construction when `assetUrl` is provided (default true). */
  autoLoad?: boolean
  /** Allow network/custom loader execution in jsdom test environments (default true when `loadGltf` is provided). */
  allowInJsdom?: boolean
  /** Dependency-injected GLTF loader for deterministic offline unit tests. */
  loadGltf?: (url: string) => Promise<GLTF>
  /** Optional lifecycle callback fired when render mode changes (`vrm`, `skinned_glb`, or fallback). */
  onModeChange?: (mode: VrmRenderMode, detail?: { url?: string; error?: unknown }) => void
  /** Optional seated posture overlay (`'chair' | 'scooter' | 'boat'`) applied additively for seated cast. */
  seatedPosture?: 'none' | 'chair' | 'scooter' | 'boat'
  /** Allow mounted SkinnedMeshes to cast directional shadows (default true; disable for seated boat/scooter crew). */
  castShadow?: boolean
}

export interface VrmPlayAnimationOptions {
  loop?: THREE.AnimationActionLoopStyles
  fadeSec?: number
  timeScale?: number
}

// ============================================================================
// 2. Pure Expression, Viseme, Blink & Material Harmonization Helpers
// ============================================================================

const _KAZUO_OGA_COOL_SHADOW = new THREE.Color('#5a647a')
const _KAZUO_OGA_LIT_WARMTH = new THREE.Color('#efe7dc')
const _KAZUO_OGA_GLB_MTOON_LIT = new THREE.Color('#fffaf2')
const _KAZUO_OGA_GLB_MTOON_SHADE = new THREE.Color('#8a98c0')
const _KAZUO_OGA_SKIN_SHADE = new THREE.Color('#e6a99a')
const _KAZUO_OGA_INDIGO_SHADE = new THREE.Color('#7f93c7')
const _KAZUO_OGA_BROCADE_SHADE = new THREE.Color('#c95d66')
const _KAZUO_OGA_HAIR_SHADE = new THREE.Color('#7c6e78')
const _KAZUO_OGA_EYE_SHADE = new THREE.Color('#ece2d8')
const _KAZUO_OGA_WARM_RIM = new THREE.Color('#ffe9c4')
const _KAZUO_OGA_WARM_OUTLINE = new THREE.Color('#3b322b')
const _KAZUO_OGA_STUDIO_INK = new THREE.Color('#2e283b')
const _tmpColor = new THREE.Color()
const _tmpBox = new THREE.Box3()
const _tmpSize = new THREE.Vector3()
const _tmpVec = new THREE.Vector3()
const _tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ')
const _tmpDeltaQuat = new THREE.Quaternion()
const _tmpQuatA = new THREE.Quaternion()
const _tmpQuatB = new THREE.Quaternion()

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function isJsdomEnvironment(): boolean {
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
    return true
  }
  return typeof window === 'undefined' || typeof fetch !== 'function'
}

/**
 * Computes organic multi-syllable VRM mouth viseme weights (`aa`, `ih`, `ou`) from
 * Free Guy's scalar `talkIntensity` (`0..1`) and simulation time `elapsedSec`.
 */
export function computeVrmVisemeWeights(
  talkIntensity: number,
  elapsedSec: number,
  seed = 1,
): VrmVisemeWeights {
  const intensity = clamp01(Number.isFinite(talkIntensity) ? talkIntensity : 0)
  if (intensity <= 0.015) {
    return { aa: 0, ih: 0, ou: 0 }
  }

  const phaseOffset = seededUnit(seed, 17) * TWO_PI
  const t = Math.max(0, Number.isFinite(elapsedSec) ? elapsedSec : 0)

  // Syllabic envelope pulses at ~4.5-6.5 Hz with slight breath pauses so speech looks natural
  const syllableWave = 0.5 + 0.5 * Math.sin(t * 11.4 + phaseOffset)
  const phraseEnvelope = 0.68 + 0.32 * Math.sin(t * 3.1 + phaseOffset * 0.7)
  const amp = clamp01(intensity * (0.28 + 0.72 * syllableWave) * phraseEnvelope)

  // Rotate emphasis smoothly across aa (open vowel), ih (spread smile vowel), and ou (rounded vowel)
  const vowelPhase = t * 5.2 + phaseOffset * 1.3
  const rawAa = Math.max(0, Math.sin(vowelPhase))
  const rawIh = Math.max(0, Math.sin(vowelPhase + 2.094))
  const rawOu = Math.max(0, Math.sin(vowelPhase + 4.188))
  const sum = rawAa + rawIh + rawOu + 0.25

  return {
    aa: clamp01((amp * (rawAa + 0.18)) / sum * 1.45),
    ih: clamp01((amp * (rawIh + 0.05)) / sum * 1.2),
    ou: clamp01((amp * (rawOu + 0.04)) / sum * 1.15),
  }
}

/**
 * Deterministic natural eyelid blink weight (`0..1`) matching Free Guy's ~3.5-5.5s Studio cadence
 * with occasional naturalistic double-blinks.
 */
export function computeVrmBlinkWeight(elapsedSec: number, seed = 1): number {
  const t = Math.max(0, Number.isFinite(elapsedSec) ? elapsedSec : 0)
  const period = 3.4 + seededUnit(seed, 29) * 2.1
  const phaseShift = seededUnit(seed, 43) * period
  const localT = (t + phaseShift) % period
  const blinkDur = 0.16

  if (localT < blinkDur) {
    return Math.sin((localT / blinkDur) * Math.PI)
  }

  // Occasional quick double-blink every ~3rd cycle
  const cycleIdx = Math.floor((t + phaseShift) / period)
  if (cycleIdx % 3 === 1 && localT > 0.28 && localT < 0.28 + blinkDur) {
    return Math.sin(((localT - 0.28) / blinkDur) * Math.PI)
  }

  return 0
}

/**
 * Maps Free Guy's `GhibliFacialExpression` + active social `CharacterActivityPose` + `talkIntensity`
 * onto standard VRM 1.0 `VRMExpressionPresetName` weights.
 */
export function mapGhibliExpressionToVrmWeights(
  expression: GhibliFacialExpression,
  activityPose: CharacterActivityPose = 'locomotion',
  talkIntensity = 0,
): VrmExpressionWeights {
  const talk = clamp01(Number.isFinite(talkIntensity) ? talkIntensity : 0)
  // Soften mouth-deforming expression presets slightly during active speech so aa/ih/ou visemes stay crisp
  const speechDamp = 1.0 - talk * 0.28

  let happy = 0
  let relaxed = 0
  let neutral = 0
  let angry = 0
  const sad = 0
  const surprised = 0

  switch (expression) {
    case 'warm_smile':
      happy = 0.36
      relaxed = 0.3
      break
    case 'cheerful':
      happy = 0.56
      relaxed = 0.14
      break
    case 'focused':
      neutral = 0.72
      angry = 0.1
      break
    case 'serene':
      relaxed = 0.64
      happy = 0.18
      break
  }

  if (activityPose === 'waving') {
    happy = clamp(happy + 0.12, 0, 0.68)
    relaxed = clamp01(relaxed + 0.06)
  } else if (activityPose === 'conversing') {
    happy = clamp(happy + 0.1, 0, 0.68)
  } else if (activityPose === 'seated_rest') {
    relaxed = clamp01(relaxed + 0.16)
  }

  return {
    [VRMExpressionPresetName.Happy]: clamp01(happy * speechDamp),
    [VRMExpressionPresetName.Relaxed]: clamp01(relaxed),
    [VRMExpressionPresetName.Neutral]: clamp01(neutral),
    [VRMExpressionPresetName.Angry]: clamp01(angry),
    [VRMExpressionPresetName.Sad]: sad,
    [VRMExpressionPresetName.Surprised]: surprised,
  }
}

function isMToonMaterialLike(mat: THREE.Material): mat is MToonMaterial {
  return (
    mat instanceof MToonMaterial ||
    Boolean((mat as unknown as { isMToonMaterial?: boolean }).isMToonMaterial)
  )
}

export function isMetallicOrnamentMaterial(mat: THREE.Material): boolean {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false
  if (mat.metalness >= 0.55) return true
  return /silver|metal|clasp|gold|brass|bronze|wire|frame|torque|chain|buckle/i.test(mat.name || '')
}

export function isGlossyCorneaMaterial(mat: THREE.Material): boolean {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false
  const n = mat.name || ''
  if (mat.metalness >= 0.5 || /wire|frame|rim/i.test(n)) return false
  if (/cornea|eye_?gloss|eye_?shell|glass_?shell|visor_?glass|lens|tear/i.test(n)) return true
  return mat.transparent && mat.opacity < 0.9 && /eye|glass|visor/i.test(n)
}

export function isEyeMaterial(mat: THREE.Material): boolean {
  return /eye|iris|cornea|sclera/i.test(mat.name || '')
}

/**
 * Converts a transparent cornea / eye-gloss `MeshStandardMaterial` into a crystal-clear reflective
 * `THREE.MeshPhysicalMaterial` (`clearcoat: 1.0`, crisp catchlight highlight, `depthWrite: false`,
 * `fog: false`) so dual-layer Pixar/Ghibli eyes catch living specular highlights without outlines.
 */
export function convertStandardMaterialToGlossyCornea(
  stdMat: THREE.MeshStandardMaterial,
  options?: VrmMaterialHarmonizeOptions,
): THREE.MeshPhysicalMaterial {
  const disableFog = options?.disableFog ?? true
  const cornea = new THREE.MeshPhysicalMaterial({
    name: stdMat.name ? `${stdMat.name}_glossy_cornea` : 'glossy_cornea',
    color: stdMat.color.clone(),
    ...(stdMat.map ? { map: stdMat.map } : {}),
    ...(stdMat.normalMap
      ? { normalMap: stdMat.normalMap, normalScale: stdMat.normalScale.clone() }
      : {}),
    transparent: true,
    opacity: clamp(stdMat.opacity < 0.9 ? stdMat.opacity : 0.16, 0.1, 0.22),
    roughness: 0.04,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    ior: 1.44,
    reflectivity: 0.95,
    envMapIntensity: 1.65,
    depthWrite: false,
    side: THREE.FrontSide,
    fog: !disableFog,
  })
  cornea.needsUpdate = true
  return cornea
}

interface GhibliMToonProfile {
  litBoostR: number
  litBoostG: number
  litBoostB: number
  shadeTint: THREE.Color
  shadingToonyFactor: number
  shadingShiftFactor: number
  giEqualizationFactor: number
  ambientEmissiveHex?: string
  ambientEmissiveIntensity?: number
  rimColor: THREE.Color
  rimLift: number
  rimFresnelPower: number
  outlineEnabled: boolean
  outlineColor: THREE.Color
  outlineWidthScale: number
}

function resolveGhibliMToonProfile(
  matName: string,
  options?: VrmMaterialHarmonizeOptions,
): GhibliMToonProfile {
  const n = (matName || '').toLowerCase()
  const baseToony = clamp(options?.maxToonyFactor ?? 0.56, 0.35, 0.68)

  if (/eye|iris|cornea|sclera|teeth|tongue|mouth/.test(n)) {
    return {
      litBoostR: 1.0,
      litBoostG: 1.0,
      litBoostB: 1.0,
      shadeTint: _KAZUO_OGA_EYE_SHADE,
      shadingToonyFactor: 0.25,
      shadingShiftFactor: -0.18,
      giEqualizationFactor: 0.86,
      ambientEmissiveHex: '#181412',
      ambientEmissiveIntensity: 0.04,
      rimColor: new THREE.Color('#2a2420'),
      rimLift: 0.0,
      rimFresnelPower: 6.5,
      outlineEnabled: false,
      outlineColor: _KAZUO_OGA_STUDIO_INK,
      outlineWidthScale: 0,
    }
  }
  if (/skin|face|hand/.test(n)) {
    return {
      litBoostR: 0.98,
      litBoostG: 0.96,
      litBoostB: 0.95,
      shadeTint: _KAZUO_OGA_SKIN_SHADE,
      shadingToonyFactor: 0.42,
      shadingShiftFactor: -0.1,
      giEqualizationFactor: 0.72,
      rimColor: new THREE.Color('#5e4334'),
      rimLift: 0.015,
      rimFresnelPower: 5.8,
      outlineEnabled: false, // Zero dark face/eyelid/ear outline — warm luminous Studio Ghibli softness
      outlineColor: _KAZUO_OGA_STUDIO_INK,
      outlineWidthScale: 0,
    }
  }
  if (/indigo|tunic|trouser|cloth|sash/.test(n)) {
    return {
      litBoostR: 1.02,
      litBoostG: 1.03,
      litBoostB: 1.06,
      shadeTint: _KAZUO_OGA_INDIGO_SHADE,
      shadingToonyFactor: 0.52,
      shadingShiftFactor: -0.14,
      giEqualizationFactor: 0.9,
      ambientEmissiveHex: '#182442',
      ambientEmissiveIntensity: 0.04,
      rimColor: new THREE.Color('#3b4668'),
      rimLift: 0.006,
      rimFresnelPower: 6.5,
      outlineEnabled: true,
      outlineColor: _KAZUO_OGA_STUDIO_INK,
      outlineWidthScale: 1.0, // Soft 0.0013m painterly indigo-sepia cel contour
    }
  }
  if (/brocade|reddao|turban|pompom|cuff|slipper/.test(n)) {
    return {
      litBoostR: 1.0,
      litBoostG: 0.99,
      litBoostB: 0.98,
      shadeTint: _KAZUO_OGA_BROCADE_SHADE,
      shadingToonyFactor: 0.52,
      shadingShiftFactor: -0.14,
      giEqualizationFactor: 0.9,
      rimColor: new THREE.Color('#6b3b38'),
      rimLift: 0.008,
      rimFresnelPower: 6.2,
      outlineEnabled: true,
      outlineColor: _KAZUO_OGA_STUDIO_INK,
      outlineWidthScale: 0.95,
    }
  }
  if (/hair|brow|lash/.test(n)) {
    return {
      litBoostR: 1.02,
      litBoostG: 1.01,
      litBoostB: 1.02,
      shadeTint: _KAZUO_OGA_HAIR_SHADE,
      shadingToonyFactor: 0.48,
      shadingShiftFactor: -0.14,
      giEqualizationFactor: 0.92,
      rimColor: new THREE.Color('#5a4a40'),
      rimLift: 0.012,
      rimFresnelPower: 5.8,
      outlineEnabled: false, // Zero dark spiky outline around soft hair ribbons & temple wisps
      outlineColor: _KAZUO_OGA_STUDIO_INK,
      outlineWidthScale: 0,
    }
  }

  return {
    litBoostR: 1.0,
    litBoostG: 1.0,
    litBoostB: 1.0,
    shadeTint: _KAZUO_OGA_GLB_MTOON_SHADE,
    shadingToonyFactor: baseToony,
    shadingShiftFactor: -0.12,
    giEqualizationFactor: 0.88,
    rimColor: new THREE.Color('#4a4440'),
    rimLift: 0.008,
    rimFresnelPower: 6.2,
    outlineEnabled: true,
    outlineColor: _KAZUO_OGA_STUDIO_INK,
    outlineWidthScale: 0.95,
  }
}

/**
 * Converts a PBR `MeshStandardMaterial` from a rigged `.glb` `SkinnedMesh` into `@pixiv/three-vrm`'s
 * `MToonMaterial` tuned to Na Hang's warm Kazuo Oga Studio Ghibli gouache palette:
 *  - Preserves `map`, `normalMap`, `emissiveMap`, `transparent`, `opacity`, `alphaTest`, `side`, skinning & morph targets.
 *  - Applies per-material Studio Ghibli ramps (`Mat_FaceSkin` luminous apricot-rose shadow, `Mat_IndigoCloth` warm periwinkle-indigo, `Mat_RedDaoBrocade` warm berry-rose, outline-free `Mat_FaceSkin`/`Mat_Hair`/`Mat_Eyes`).
 *  - Configures soft painterly indigo-sepia cel outlines (`outlineWidthMode: 'worldCoordinates'`, `outlineWidthFactor: 0.0013`, `outlineColorFactor: '#2e283b'`, `outlineLightingMixFactor: 0.65`).
 */
export function convertStandardMaterialToGhibliMToon(
  stdMat: THREE.MeshStandardMaterial,
  options?: VrmMaterialHarmonizeOptions,
  isOutlinePass = false,
): MToonMaterial {
  const disableFog = options?.disableFog ?? true
  const profile = resolveGhibliMToonProfile(stdMat.name, options)
  const enableOutlines = (options?.enableOutlines ?? true) && profile.outlineEnabled
  const baseOutlineWidth = options?.outlineWidthFactor ?? 0.0013
  const outlineWidth = enableOutlines ? baseOutlineWidth * profile.outlineWidthScale : 0

  const litColor = stdMat.color.clone().multiply(_KAZUO_OGA_GLB_MTOON_LIT)
  litColor.r *= profile.litBoostR
  litColor.g *= profile.litBoostG
  litColor.b *= profile.litBoostB
  const shadeColor = stdMat.color.clone().multiply(profile.shadeTint)
  shadeColor.r *= Math.sqrt(profile.litBoostR)
  shadeColor.g *= Math.sqrt(profile.litBoostG)
  shadeColor.b *= Math.sqrt(profile.litBoostB)

  const hasAuthoredEmissive = stdMat.emissiveIntensity > 0.001
  const finalEmissive = hasAuthoredEmissive
    ? stdMat.emissive.clone()
    : profile.ambientEmissiveHex
      ? new THREE.Color(profile.ambientEmissiveHex)
      : stdMat.emissive.clone()
  const finalEmissiveIntensity = hasAuthoredEmissive
    ? stdMat.emissiveIntensity
    : (profile.ambientEmissiveIntensity ?? 0)

  const mtoon = new MToonMaterial({
    name: stdMat.name
      ? `${stdMat.name}_${isOutlinePass ? 'ghibli_mtoon_outline' : 'ghibli_mtoon'}`
      : isOutlinePass
        ? 'ghibli_mtoon_outline'
        : 'ghibli_mtoon',
    color: litColor,
    ...(stdMat.map ? { map: stdMat.map, shadeMultiplyTexture: stdMat.map } : {}),
    ...(stdMat.normalMap
      ? {
          normalMap: stdMat.normalMap,
          normalScale: new THREE.Vector2(
            Math.max(1.0, stdMat.normalScale.x),
            Math.max(1.0, stdMat.normalScale.y),
          ),
        }
      : {}),
    ...(stdMat.emissiveMap ? { emissiveMap: stdMat.emissiveMap } : {}),
    emissive: finalEmissive,
    emissiveIntensity: finalEmissiveIntensity,
    shadeColorFactor: shadeColor,
    shadingToonyFactor: profile.shadingToonyFactor,
    shadingShiftFactor: profile.shadingShiftFactor,
    giEqualizationFactor: profile.giEqualizationFactor,
    parametricRimColorFactor: profile.rimColor.clone(),
    rimLightingMixFactor: 0.85,
    parametricRimFresnelPowerFactor: profile.rimFresnelPower,
    parametricRimLiftFactor: profile.rimLift,
    outlineWidthMode: enableOutlines
      ? MToonMaterialOutlineWidthMode.WorldCoordinates
      : MToonMaterialOutlineWidthMode.None,
    outlineWidthFactor: outlineWidth,
    outlineColorFactor: profile.outlineColor.clone(),
    outlineLightingMixFactor: 0.65,
    isOutline: isOutlinePass,
    transparent: stdMat.transparent,
    opacity: stdMat.opacity,
    alphaTest: stdMat.alphaTest,
    side: isOutlinePass ? THREE.BackSide : stdMat.side,
    depthWrite: stdMat.depthWrite,
    fog: !disableFog,
    ignoreVertexColor: !stdMat.vertexColors,
  })
  if (stdMat.aoMap) {
    mtoon.userData.sourceAoMap = stdMat.aoMap
    mtoon.userData.aoMapIntensity = stdMat.aoMapIntensity
  }
  mtoon.fog = !disableFog
  mtoon.update(0)
  mtoon.needsUpdate = true
  return mtoon
}

function createOutlineMaterialFromMToon(src: MToonMaterial): MToonMaterial {
  const outline = src.clone()
  outline.name = src.name ? `${src.name}_outline` : 'ghibli_mtoon_outline'
  outline.isOutline = true
  outline.side = THREE.BackSide
  outline.fog = false
  outline.update(0)
  outline.needsUpdate = true
  return outline
}

/**
 * Harmonizes VRM `MToonMaterial` and PBR `MeshStandardMaterial` meshes to match Na Hang's
 * Studio Ghibli / Kazuo Oga warm gouache lighting palette and `fog = false` character invariant.
 * When `vrm` is absent (`skinned_glb` mode) and `upgradeSkinnedGlbToMToon` is enabled (default true),
 * preserves metallic ornaments (`Mat_SilverClasps`, `metalness >= 0.55`) as reflective PBR while
 * upgrading skin/cloth/brocade/hair/eyes to Kazuo Oga `MToonMaterial` with selective ink outlines.
 */
export function harmonizeVrmMaterialsForGhibli(
  root: THREE.Object3D,
  vrm?: VRM | null,
  options?: VrmMaterialHarmonizeOptions,
): VrmMaterialHarmonizeReport {
  const shadowTintStrength = clamp01(options?.shadowTintStrength ?? 0.18)
  const minToony = clamp01(options?.minToonyFactor ?? 0.34)
  const maxToony = clamp01(options?.maxToonyFactor ?? 0.66)
  const enforcePbr = options?.enforcePbrGouache ?? true
  const disableFog = options?.disableFog ?? true
  const upgradeGlbMToon = options?.upgradeSkinnedGlbToMToon ?? !vrm
  const enableOutlines = options?.enableOutlines ?? true

  const visitedMats = new Set<THREE.Material>()
  const upgradedMap = new Map<THREE.MeshStandardMaterial, MToonMaterial | THREE.MeshPhysicalMaterial>()
  const outlineMatMap = new Map<MToonMaterial, MToonMaterial>()
  const pendingOutlineMeshes: Array<{
    source: THREE.SkinnedMesh
    outlineMaterial: THREE.Material | THREE.Material[]
  }> = []
  let mtoonTuned = 0
  let mtoonUpgraded = 0
  let metallicPreserved = 0
  let corneaPreserved = 0
  let outlineMeshesCreated = 0
  let pbrTuned = 0
  let skinnedMeshes = 0

  const tuneSingleMaterial = (
    mat: THREE.Material | null | undefined,
    isSkinnedMesh: boolean,
  ): THREE.Material | null | undefined => {
    if (!mat) return mat

    if (isSkinnedMesh && upgradeGlbMToon && mat instanceof THREE.MeshStandardMaterial) {
      if (isGlossyCorneaMaterial(mat)) {
        let cornea = upgradedMap.get(mat)
        if (!cornea) {
          cornea = convertStandardMaterialToGlossyCornea(mat, options)
          upgradedMap.set(mat, cornea)
          visitedMats.add(cornea)
          corneaPreserved++
        }
        return cornea
      }

      if (isMetallicOrnamentMaterial(mat)) {
        if (!visitedMats.has(mat)) {
          visitedMats.add(mat)
          if (disableFog) mat.fog = false
          if (!mat.metalnessMap) {
            mat.metalness = Math.max(0.75, mat.metalness)
          }
          if (!mat.roughnessMap) {
            mat.roughness = clamp(mat.roughness, 0.18, 0.34)
          }
          mat.envMapIntensity = Math.max(1.35, mat.envMapIntensity)
          mat.needsUpdate = true
          metallicPreserved++
        }
        return mat
      }

      let upgraded = upgradedMap.get(mat)
      if (!upgraded) {
        upgraded = convertStandardMaterialToGhibliMToon(mat, options, false)
        upgradedMap.set(mat, upgraded)
        visitedMats.add(upgraded)
        mtoonUpgraded++
        mtoonTuned++
      }
      return upgraded
    }

    if (visitedMats.has(mat)) return mat
    visitedMats.add(mat)

    if (isMToonMaterialLike(mat)) {
      if (disableFog) mat.fog = false

      // Soften over-bright VRoid albedo slightly toward warm Kazuo Oga parchment so sunlit folds read cleanly
      if (mat.color instanceof THREE.Color) {
        mat.color.multiply(_KAZUO_OGA_LIT_WARMTH)
      }

      // Soften binary cel terminator into painterly Studio Ghibli gouache falloff
      if (typeof mat.shadingToonyFactor === 'number') {
        mat.shadingToonyFactor = clamp(mat.shadingToonyFactor, minToony, maxToony)
      }
      if (typeof mat.shadingShiftFactor === 'number') {
        mat.shadingShiftFactor = clamp(mat.shadingShiftFactor, -0.22, -0.02)
      }
      if (typeof mat.giEqualizationFactor === 'number') {
        mat.giEqualizationFactor = Math.max(0.55, mat.giEqualizationFactor)
      }
      if (mat.shadeColorFactor instanceof THREE.Color) {
        _tmpColor.copy(mat.shadeColorFactor)
        _tmpColor.lerp(_KAZUO_OGA_COOL_SHADOW, shadowTintStrength)
        mat.shadeColorFactor.copy(_tmpColor)
      }
      if (mat.parametricRimColorFactor instanceof THREE.Color) {
        mat.parametricRimColorFactor.lerp(_KAZUO_OGA_WARM_RIM, 0.35)
      }
      if (typeof mat.rimLightingMixFactor === 'number') {
        mat.rimLightingMixFactor = Math.max(0.65, mat.rimLightingMixFactor)
      }
      if (typeof mat.parametricRimLiftFactor === 'number') {
        mat.parametricRimLiftFactor = Math.min(0.14, mat.parametricRimLiftFactor)
      }
      if (mat.outlineColorFactor instanceof THREE.Color) {
        mat.outlineColorFactor.lerp(_KAZUO_OGA_WARM_OUTLINE, 0.3)
      }
      mat.needsUpdate = true
      mtoonTuned++
      return mat
    }

    if (mat instanceof THREE.MeshStandardMaterial) {
      if (disableFog) mat.fog = false
      if (isMetallicOrnamentMaterial(mat)) {
        mat.metalness = Math.max(0.75, mat.metalness)
        mat.roughness = clamp(mat.roughness, 0.18, 0.34)
        mat.envMapIntensity = Math.max(1.25, mat.envMapIntensity)
        mat.needsUpdate = true
        metallicPreserved++
        return mat
      }
      if (enforcePbr) {
        mat.roughness = Math.max(0.74, mat.roughness)
        mat.metalness = Math.min(0.08, Math.max(0.0, mat.metalness))
        if (options?.sharedUniforms) {
          enforceGhibliGouacheMaterial(mat, options.sharedUniforms)
        }
      }
      mat.needsUpdate = true
      pbrTuned++
      return mat
    }

    if (disableFog && 'fog' in mat) {
      ;(mat as THREE.Material & { fog?: boolean }).fog = false
    }
    return mat
  }

  let hiddenOutlineSlotMat: THREE.MeshBasicMaterial | null = null
  const getHiddenOutlineSlotMat = (): THREE.MeshBasicMaterial => {
    if (!hiddenOutlineSlotMat) {
      hiddenOutlineSlotMat = new THREE.MeshBasicMaterial({ visible: false })
      hiddenOutlineSlotMat.name = '__ghibli_outline_skip_slot'
    }
    return hiddenOutlineSlotMat
  }

  const getOutlineForMToon = (m: MToonMaterial): MToonMaterial => {
    let om = outlineMatMap.get(m)
    if (!om) {
      om = createOutlineMaterialFromMToon(m)
      outlineMatMap.set(m, om)
    }
    return om
  }

  root.traverse((obj) => {
    if (obj.userData?.__ghibliMToonOutline) return
    const isSkinned = obj instanceof THREE.SkinnedMesh
    if (isSkinned) {
      skinnedMeshes++
      // Pad bounding sphere once so animated limbs never pop out while preserving real GPU frustum culling!
      if (obj.geometry && !obj.geometry.userData.__paddedSkinnedSphere) {
        obj.geometry.computeBoundingSphere()
        if (obj.geometry.boundingSphere) {
          obj.geometry.boundingSphere.radius = Math.max(
            obj.geometry.boundingSphere.radius * 1.85,
            obj.geometry.boundingSphere.radius + 1.25,
          )
        }
        obj.geometry.userData.__paddedSkinnedSphere = true
      }
      obj.frustumCulled = true
    }
    if (obj instanceof THREE.Mesh) {
      const matList = Array.isArray(obj.material) ? obj.material : [obj.material]
      const meshLabel = `${obj.name || ''} ${matList[0]?.name || ''}`
      const isTinyDetail =
        matList.length === 1 &&
        /eye|iris|cornea|sclera|pupil|glint|lash|brow|teeth|tongue|tassel|bead|clasp|earring|ribbon|silver|jewelry|coin|button|pin|hairband|trim|buckle|mustache/i.test(
          meshLabel,
        )
      obj.castShadow = !isTinyDetail
      obj.receiveShadow = true
      if (Array.isArray(obj.material)) {
        let hasOutlineSlot = false
        const outlineSlots: THREE.Material[] = []
        for (let i = 0; i < obj.material.length; i++) {
          const next = tuneSingleMaterial(obj.material[i], isSkinned)
          if (next && next !== obj.material[i]) {
            obj.material[i] = next
          }
          const finalMat = obj.material[i]
          if (
            isSkinned &&
            upgradeGlbMToon &&
            enableOutlines &&
            finalMat instanceof MToonMaterial &&
            finalMat.outlineWidthMode !== MToonMaterialOutlineWidthMode.None &&
            finalMat.outlineWidthFactor > 0
          ) {
            outlineSlots.push(getOutlineForMToon(finalMat))
            hasOutlineSlot = true
          } else {
            outlineSlots.push(getHiddenOutlineSlotMat())
          }
        }
        if (isSkinned && hasOutlineSlot) {
          pendingOutlineMeshes.push({ source: obj, outlineMaterial: outlineSlots })
        }
      } else if (obj.material) {
        const next = tuneSingleMaterial(obj.material, isSkinned)
        if (next && next !== obj.material) {
          obj.material = next
        }
        const finalMat = obj.material
        if (
          isSkinned &&
          upgradeGlbMToon &&
          enableOutlines &&
          finalMat instanceof MToonMaterial &&
          finalMat.outlineWidthMode !== MToonMaterialOutlineWidthMode.None &&
          finalMat.outlineWidthFactor > 0
        ) {
          pendingOutlineMeshes.push({
            source: obj,
            outlineMaterial: getOutlineForMToon(finalMat),
          })
        }
      }
    }
  })

  // Attach back-face extruded MToon ink outline hulls sharing exact geometry, skeleton & morphTargetInfluences
  for (let i = 0; i < pendingOutlineMeshes.length; i++) {
    const { source, outlineMaterial } = pendingOutlineMeshes[i]
    if (!source.parent || !source.skeleton) continue
    const outlineMesh = new THREE.SkinnedMesh(source.geometry, outlineMaterial)
    outlineMesh.name = `${source.name || 'skinned'}_ghibli_outline`
    outlineMesh.position.copy(source.position)
    outlineMesh.quaternion.copy(source.quaternion)
    outlineMesh.scale.copy(source.scale)
    outlineMesh.bind(source.skeleton, source.bindMatrix)
    outlineMesh.morphTargetDictionary = source.morphTargetDictionary
    outlineMesh.morphTargetInfluences = source.morphTargetInfluences
    outlineMesh.frustumCulled = true
    outlineMesh.castShadow = false
    outlineMesh.receiveShadow = false
    outlineMesh.userData.__ghibliMToonOutline = true
    source.parent.add(outlineMesh)
    outlineMeshesCreated++
  }

  // Dispose replaced MeshStandardMaterials (without touching shared Texture instances now owned by MToonMaterial)
  for (const oldStdMat of upgradedMap.keys()) {
    oldStdMat.dispose()
  }

  if (vrm?.materials) {
    for (let i = 0; i < vrm.materials.length; i++) {
      tuneSingleMaterial(vrm.materials[i], false)
    }
  }

  return {
    mtoonTuned,
    mtoonUpgraded,
    metallicPreserved,
    corneaPreserved,
    outlineMeshesCreated,
    pbrTuned,
    skinnedMeshes,
  }
}

/**
 * Scales a loaded VRM/SkinnedMesh scene root to `targetHeightM` and translates it vertically so
 * the rest-pose sole (`min.y`) rests flush at `y = 0.000m` in local character space.
 */
export function normalizeAndGroundSkinnedRoot(
  skinnedRoot: THREE.Object3D,
  targetHeightM: number,
): { scale: number; groundOffsetY: number; measuredHeightM: number } {
  skinnedRoot.position.set(0, 0, 0)
  skinnedRoot.scale.set(1, 1, 1)
  skinnedRoot.updateMatrixWorld(true)

  _tmpBox.setFromObject(skinnedRoot)
  if (_tmpBox.isEmpty()) {
    return { scale: 1, groundOffsetY: 0, measuredHeightM: targetHeightM }
  }

  _tmpBox.getSize(_tmpSize)
  const measuredHeightM = Number.isFinite(_tmpSize.y) && _tmpSize.y > 0.05 ? _tmpSize.y : targetHeightM
  const scale = clamp(targetHeightM / measuredHeightM, 0.25, 4.0)
  skinnedRoot.scale.setScalar(scale)
  skinnedRoot.updateMatrixWorld(true)

  _tmpBox.setFromObject(skinnedRoot)
  const groundOffsetY = Number.isFinite(_tmpBox.min.y) ? -_tmpBox.min.y : 0
  skinnedRoot.position.y += groundOffsetY
  skinnedRoot.updateMatrixWorld(true)

  return { scale, groundOffsetY, measuredHeightM }
}

/**
 * Creates a `GLTFLoader` pre-configured with `@pixiv/three-vrm`'s `VRMLoaderPlugin` and
 * `@pixiv/three-vrm-animation`'s `VRMAnimationLoaderPlugin`.
 */
export function createVrmGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader()
  loader.register((parser) => new VRMLoaderPlugin(parser))
  loader.register((parser) => new VRMAnimationLoaderPlugin(parser))
  return loader
}

// ============================================================================
// 2B. Shared URL-Keyed Prototype Cache for Rigged SkinnedMesh GLBs
// ============================================================================

interface CachedSkinnedGlbPrototype {
  scene: THREE.Object3D
  animations: THREE.AnimationClip[]
  skinnedCount: number
  harmonized: boolean
}

let _sharedVrmGltfLoader: GLTFLoader | null = null
const _sharedSkinnedGlbProtoCache = new Map<string, Promise<CachedSkinnedGlbPrototype | null>>()
let _sharedProtoCacheFetchCount = 0
let _sharedProtoCacheCloneCount = 0

function getSharedVrmGltfLoader(): GLTFLoader {
  if (!_sharedVrmGltfLoader) {
    _sharedVrmGltfLoader = createVrmGltfLoader()
  }
  return _sharedVrmGltfLoader
}

function buildSkinnedProtoCacheKey(
  url: string,
  harmonize: boolean,
  materialOptions?: VrmMaterialHarmonizeOptions,
): string {
  if (!harmonize) return `${url}|h=0`
  const upgrade = materialOptions?.upgradeSkinnedGlbToMToon ?? true
  const outlines = materialOptions?.enableOutlines ?? true
  return `${url}|h=1|m=${upgrade ? 1 : 0}|o=${outlines ? 1 : 0}`
}

/**
 * Re-links any cloned `__ghibliMToonOutline` mesh's `morphTargetInfluences` to its sibling source
 * `SkinnedMesh` so blinking, expressions & speech visemes deform both surface and ink outline in sync.
 */
function relinkClonedOutlineMorphInfluences(clonedRoot: THREE.Object3D): void {
  const sourceByName = new Map<string, THREE.SkinnedMesh>()
  const outlines: THREE.SkinnedMesh[] = []
  clonedRoot.traverse((obj) => {
    if (!(obj instanceof THREE.SkinnedMesh)) return
    if (obj.userData?.__ghibliMToonOutline) {
      outlines.push(obj)
    } else if (obj.morphTargetInfluences) {
      sourceByName.set(`${obj.name || 'skinned'}_ghibli_outline`, obj)
    }
  })
  for (let i = 0; i < outlines.length; i++) {
    const om = outlines[i]
    const src = sourceByName.get(om.name)
    if (src && src.morphTargetInfluences) {
      om.morphTargetDictionary = src.morphTargetDictionary
      om.morphTargetInfluences = src.morphTargetInfluences
    }
    om.frustumCulled = true
  }
}

export function getSharedVrmPrototypeCacheStats(): {
  cachedUrls: number
  fetchCount: number
  cloneCount: number
} {
  return {
    cachedUrls: _sharedSkinnedGlbProtoCache.size,
    fetchCount: _sharedProtoCacheFetchCount,
    cloneCount: _sharedProtoCacheCloneCount,
  }
}

export function clearSharedVrmPrototypeCache(): void {
  _sharedSkinnedGlbProtoCache.clear()
  _sharedProtoCacheFetchCount = 0
  _sharedProtoCacheCloneCount = 0
}

/**
 * Loads a `.vrma` (`VRMAnimation`) asset using `VRMAnimationLoaderPlugin`.
 */
export async function loadVrmAnimationAsset(
  url: string,
  loader?: GLTFLoader,
): Promise<VRMAnimation | null> {
  if (!url) return null
  try {
    const activeLoader = loader ?? createVrmGltfLoader()
    const gltf = await activeLoader.loadAsync(url)
    const animations = (gltf.userData as { vrmAnimations?: VRMAnimation[] } | undefined)?.vrmAnimations
    return animations && animations.length > 0 ? animations[0] : null
  } catch {
    return null
  }
}

// ============================================================================
// 3. Heuristic Bone Map for Plain Rigged `.glb` SkinnedMesh Fallback
// ============================================================================

interface RiggedGlbBoneEntry {
  node: THREE.Object3D
  restLocalQuat: THREE.Quaternion
  parentWorldRestQuat: THREE.Quaternion
  parentWorldRestQuatInv: THREE.Quaternion
}

interface RiggedGlbFingerSet {
  thumb1: RiggedGlbBoneEntry | null
  thumb2: RiggedGlbBoneEntry | null
  index1: RiggedGlbBoneEntry | null
  index2: RiggedGlbBoneEntry | null
  middle1: RiggedGlbBoneEntry | null
  middle2: RiggedGlbBoneEntry | null
  ring1: RiggedGlbBoneEntry | null
  ring2: RiggedGlbBoneEntry | null
  little1: RiggedGlbBoneEntry | null
  little2: RiggedGlbBoneEntry | null
}

interface RiggedGlbSecondaryBones {
  sashTailL1: RiggedGlbBoneEntry | null
  sashTailL2: RiggedGlbBoneEntry | null
  sashTailR1: RiggedGlbBoneEntry | null
  sashTailR2: RiggedGlbBoneEntry | null
  tasselL1: RiggedGlbBoneEntry | null
  tasselL2: RiggedGlbBoneEntry | null
  tasselR1: RiggedGlbBoneEntry | null
  tasselR2: RiggedGlbBoneEntry | null
  tunicFront1: RiggedGlbBoneEntry | null
  tunicBack1: RiggedGlbBoneEntry | null
}

interface RiggedGlbBoneMap {
  hips: RiggedGlbBoneEntry | null
  spine: RiggedGlbBoneEntry | null
  chest: RiggedGlbBoneEntry | null
  neck: RiggedGlbBoneEntry | null
  head: RiggedGlbBoneEntry | null
  leftEye: RiggedGlbBoneEntry | null
  rightEye: RiggedGlbBoneEntry | null
  leftUpperArm: RiggedGlbBoneEntry | null
  leftLowerArm: RiggedGlbBoneEntry | null
  rightUpperArm: RiggedGlbBoneEntry | null
  rightLowerArm: RiggedGlbBoneEntry | null
  leftUpperLeg: RiggedGlbBoneEntry | null
  leftLowerLeg: RiggedGlbBoneEntry | null
  leftFoot: RiggedGlbBoneEntry | null
  rightUpperLeg: RiggedGlbBoneEntry | null
  rightLowerLeg: RiggedGlbBoneEntry | null
  rightFoot: RiggedGlbBoneEntry | null
  leftFingers: RiggedGlbFingerSet
  rightFingers: RiggedGlbFingerSet
  secondary: RiggedGlbSecondaryBones
}

type CoreGlbBoneKey = Exclude<keyof RiggedGlbBoneMap, 'leftFingers' | 'rightFingers' | 'secondary'>

const GLB_BONE_PATTERNS: Record<CoreGlbBoneKey, RegExp> = {
  hips: /(^|[._:\-\s])(hips|pelvis|mixamorig.*hips)$/i,
  spine: /(^|[._:\-\s])(spine|spine1|mixamorig.*spine)$/i,
  chest: /(^|[._:\-\s])(chest|upperchest|spine2|mixamorig.*spine2)$/i,
  neck: /(^|[._:\-\s])(neck|mixamorig.*neck)$/i,
  head: /(^|[._:\-\s])(head|mixamorig.*head)$/i,
  leftEye: /(^|[._:\-\s])(lefteye|eye[._-]?l)$/i,
  rightEye: /(^|[._:\-\s])(righteye|eye[._-]?r)$/i,
  leftUpperArm: /(left|l[._-]).*(upperarm|arm|shoulder_?upper)|mixamorig.*leftarm$/i,
  leftLowerArm: /(left|l[._-]).*(lowerarm|forearm)|mixamorig.*leftforearm$/i,
  rightUpperArm: /(right|r[._-]).*(upperarm|arm|shoulder_?upper)|mixamorig.*rightarm$/i,
  rightLowerArm: /(right|r[._-]).*(lowerarm|forearm)|mixamorig.*rightforearm$/i,
  leftUpperLeg: /(left|l[._-]).*(upperleg|thigh|upleg)|mixamorig.*leftupleg$/i,
  leftLowerLeg: /(left|l[._-]).*(lowerleg|shin|calf|leg$)|mixamorig.*leftleg$/i,
  leftFoot: /(left|l[._-]).*(foot|ankle)|mixamorig.*leftfoot$/i,
  rightUpperLeg: /(right|r[._-]).*(upperleg|thigh|upleg)|mixamorig.*rightupleg$/i,
  rightLowerLeg: /(right|r[._-]).*(lowerleg|shin|calf|leg$)|mixamorig.*rightleg$/i,
  rightFoot: /(right|r[._-]).*(foot|ankle)|mixamorig.*rightfoot$/i,
}

const GLB_FINGER_PATTERNS: Record<
  keyof RiggedGlbFingerSet,
  { left: RegExp; right: RegExp }
> = {
  thumb1: {
    left: /left.*thumb(1|proximal|metacarpal)$/i,
    right: /right.*thumb(1|proximal|metacarpal)$/i,
  },
  thumb2: {
    left: /left.*thumb(2|distal|intermediate)$/i,
    right: /right.*thumb(2|distal|intermediate)$/i,
  },
  index1: {
    left: /left.*index(1|proximal)$/i,
    right: /right.*index(1|proximal)$/i,
  },
  index2: {
    left: /left.*index(2|intermediate|distal)$/i,
    right: /right.*index(2|intermediate|distal)$/i,
  },
  middle1: {
    left: /left.*middle(1|proximal)$/i,
    right: /right.*middle(1|proximal)$/i,
  },
  middle2: {
    left: /left.*middle(2|intermediate|distal)$/i,
    right: /right.*middle(2|intermediate|distal)$/i,
  },
  ring1: {
    left: /left.*ring(1|proximal)$/i,
    right: /right.*ring(1|proximal)$/i,
  },
  ring2: {
    left: /left.*ring(2|intermediate|distal)$/i,
    right: /right.*ring(2|intermediate|distal)$/i,
  },
  little1: {
    left: /left.*(little|pinky)(1|proximal)$/i,
    right: /right.*(little|pinky)(1|proximal)$/i,
  },
  little2: {
    left: /left.*(little|pinky)(2|intermediate|distal)$/i,
    right: /right.*(little|pinky)(2|intermediate|distal)$/i,
  },
}

const GLB_SECONDARY_PATTERNS: Record<keyof RiggedGlbSecondaryBones, RegExp> = {
  sashTailL1: /^sashtail[_-]?l1$/i,
  sashTailL2: /^sashtail[_-]?l2$/i,
  sashTailR1: /^sashtail[_-]?r1$/i,
  sashTailR2: /^sashtail[_-]?r2$/i,
  tasselL1: /^tassel[_-]?l1$/i,
  tasselL2: /^tassel[_-]?l2$/i,
  tasselR1: /^tassel[_-]?r1$/i,
  tasselR2: /^tassel[_-]?r2$/i,
  tunicFront1: /^tunicfront1?$/i,
  tunicBack1: /^tunicback1?$/i,
}

function makeEmptyFingerSet(): RiggedGlbFingerSet {
  return {
    thumb1: null,
    thumb2: null,
    index1: null,
    index2: null,
    middle1: null,
    middle2: null,
    ring1: null,
    ring2: null,
    little1: null,
    little2: null,
  }
}

function makeEmptySecondaryBones(): RiggedGlbSecondaryBones {
  return {
    sashTailL1: null,
    sashTailL2: null,
    sashTailR1: null,
    sashTailR2: null,
    tasselL1: null,
    tasselL2: null,
    tasselR1: null,
    tasselR2: null,
    tunicFront1: null,
    tunicBack1: null,
  }
}

function createRiggedGlbBoneEntry(
  node: THREE.Object3D,
  rootWorldQuatInv: THREE.Quaternion,
): RiggedGlbBoneEntry {
  const parentWorld = new THREE.Quaternion()
  if (node.parent) {
    node.parent.getWorldQuaternion(parentWorld)
  }
  // Express parent rest orientation in character-root space so root placement never skews local deltas
  parentWorld.premultiply(rootWorldQuatInv)
  return {
    node,
    restLocalQuat: node.quaternion.clone(),
    parentWorldRestQuat: parentWorld.clone(),
    parentWorldRestQuatInv: parentWorld.clone().invert(),
  }
}

/**
 * Applies a character-space Euler delta `(rx, ry, rz)` on top of any Blender/Mixamo/glTF bone's
 * native rest quaternion without breaking arbitrary bone roll or flipped bone axes (zero-GC).
 * Formula: `q_local = inv(parentWorldRest) * q_delta_char * parentWorldRest * restLocalQuat`.
 */
function applyGlbBoneCharacterDeltaZeroGC(
  entry: RiggedGlbBoneEntry | null,
  rx: number,
  ry: number,
  rz: number,
): void {
  if (!entry) return
  _tmpEuler.set(rx, ry, rz, 'XYZ')
  _tmpDeltaQuat.setFromEuler(_tmpEuler)
  _tmpQuatA.multiplyQuaternions(entry.parentWorldRestQuatInv, _tmpDeltaQuat)
  _tmpQuatB.multiplyQuaternions(_tmpQuatA, entry.parentWorldRestQuat)
  entry.node.quaternion.multiplyQuaternions(_tmpQuatB, entry.restLocalQuat)
}

/**
 * Layers a character-space Euler delta `(rx, ry, rz)` ADDITIVELY on top of a bone's live
 * `AnimationMixer`-evaluated quaternion (`q_final = parentInv * q_delta * parent * q_animated`).
 * Never overwrites or locks `AnimationMixer` tracks! (Zero-GC)
 */
function applyGlbBoneAdditiveDeltaZeroGC(
  entry: RiggedGlbBoneEntry | null,
  rx: number,
  ry: number,
  rz: number,
): void {
  if (!entry) return
  if (Math.abs(rx) < 1e-5 && Math.abs(ry) < 1e-5 && Math.abs(rz) < 1e-5) return
  _tmpEuler.set(rx, ry, rz, 'XYZ')
  _tmpDeltaQuat.setFromEuler(_tmpEuler)
  _tmpQuatA.multiplyQuaternions(entry.parentWorldRestQuatInv, _tmpDeltaQuat)
  _tmpQuatB.multiplyQuaternions(_tmpQuatA, entry.parentWorldRestQuat)
  entry.node.quaternion.premultiply(_tmpQuatB)
}

function discoverRiggedGlbBones(root: THREE.Object3D): RiggedGlbBoneMap {
  root.updateMatrixWorld(true)
  const rootWorldQuatInv = new THREE.Quaternion()
  root.getWorldQuaternion(rootWorldQuatInv).invert()

  const map: RiggedGlbBoneMap = {
    hips: null,
    spine: null,
    chest: null,
    neck: null,
    head: null,
    leftEye: null,
    rightEye: null,
    leftUpperArm: null,
    leftLowerArm: null,
    rightUpperArm: null,
    rightLowerArm: null,
    leftUpperLeg: null,
    leftLowerLeg: null,
    leftFoot: null,
    rightUpperLeg: null,
    rightLowerLeg: null,
    rightFoot: null,
    leftFingers: makeEmptyFingerSet(),
    rightFingers: makeEmptyFingerSet(),
    secondary: makeEmptySecondaryBones(),
  }
  const coreKeys = Object.keys(GLB_BONE_PATTERNS) as CoreGlbBoneKey[]
  const fingerKeys = Object.keys(GLB_FINGER_PATTERNS) as (keyof RiggedGlbFingerSet)[]
  const secondaryKeys = Object.keys(GLB_SECONDARY_PATTERNS) as (keyof RiggedGlbSecondaryBones)[]

  root.traverse((obj) => {
    if (!obj.name || obj.userData?.__ghibliMToonOutline) return
    for (let i = 0; i < coreKeys.length; i++) {
      const k = coreKeys[i]
      if (!map[k] && GLB_BONE_PATTERNS[k].test(obj.name)) {
        map[k] = createRiggedGlbBoneEntry(obj, rootWorldQuatInv)
      }
    }
    for (let i = 0; i < fingerKeys.length; i++) {
      const fk = fingerKeys[i]
      if (!map.leftFingers[fk] && GLB_FINGER_PATTERNS[fk].left.test(obj.name)) {
        map.leftFingers[fk] = createRiggedGlbBoneEntry(obj, rootWorldQuatInv)
      }
      if (!map.rightFingers[fk] && GLB_FINGER_PATTERNS[fk].right.test(obj.name)) {
        map.rightFingers[fk] = createRiggedGlbBoneEntry(obj, rootWorldQuatInv)
      }
    }
    for (let i = 0; i < secondaryKeys.length; i++) {
      const sk = secondaryKeys[i]
      if (!map.secondary[sk] && GLB_SECONDARY_PATTERNS[sk].test(obj.name)) {
        map.secondary[sk] = createRiggedGlbBoneEntry(obj, rootWorldQuatInv)
      }
    }
  })
  return map
}

interface GlbMorphBinding {
  influences: number[]
  index: number
  preset: VRMExpressionPresetName
}

const GLB_MORPH_ALIAS_MAP: ReadonlyArray<readonly [VRMExpressionPresetName, readonly string[]]> = [
  [VRMExpressionPresetName.Blink, ['blink', 'blink_both', 'eyes_closed', 'eye_blink']],
  [VRMExpressionPresetName.BlinkLeft, ['blinkleft', 'blink_left', 'blink_l', 'eye_blink_l']],
  [VRMExpressionPresetName.BlinkRight, ['blinkright', 'blink_right', 'blink_r', 'eye_blink_r']],
  [VRMExpressionPresetName.Happy, ['happy', 'smile', 'joy']],
  [VRMExpressionPresetName.Relaxed, ['relaxed', 'serene', 'calm']],
  [VRMExpressionPresetName.Neutral, ['neutral']],
  [VRMExpressionPresetName.Angry, ['angry', 'focused', 'frown']],
  [VRMExpressionPresetName.Sad, ['sad', 'sorrow']],
  [VRMExpressionPresetName.Surprised, ['surprised', 'surprise']],
  [VRMExpressionPresetName.Aa, ['aa', 'vrc.v_aa', 'viseme_aa', 'mouth_aa', 'a']],
  [VRMExpressionPresetName.Ih, ['ih', 'vrc.v_ih', 'viseme_ih', 'mouth_ih', 'i']],
  [VRMExpressionPresetName.Ou, ['ou', 'vrc.v_ou', 'viseme_ou', 'mouth_ou', 'u']],
  [VRMExpressionPresetName.Ee, ['ee', 'vrc.v_ee', 'viseme_ee', 'mouth_ee', 'e']],
  [VRMExpressionPresetName.Oh, ['oh', 'vrc.v_oh', 'viseme_oh', 'mouth_oh', 'o']],
]

function resolveGlbMorphPreset(rawName: string): VRMExpressionPresetName | null {
  const norm = rawName.trim().toLowerCase()
  for (let i = 0; i < GLB_MORPH_ALIAS_MAP.length; i++) {
    const [preset, aliases] = GLB_MORPH_ALIAS_MAP[i]
    for (let j = 0; j < aliases.length; j++) {
      if (norm === aliases[j]) return preset
    }
  }
  return null
}

/**
 * Discovers all 12+ VRM 1.0 glTF morph targets (`blink`, `blinkLeft`, `blinkRight`, `happy`, `sad`,
 * `angry`, `surprised`, `aa`, `ih`, `ou`, `ee`, `oh`, case-insensitive) on `Mesh` / `SkinnedMesh`
 * nodes inside a rigged `.glb` so Free Guy's expression, blink, and viseme signals drive them directly.
 */
export function discoverGlbMorphTargetBindings(root: THREE.Object3D): GlbMorphBinding[] {
  const bindings: GlbMorphBinding[] = []
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj.userData?.__ghibliMToonOutline) return
    const dict = obj.morphTargetDictionary
    const influences = obj.morphTargetInfluences
    if (!dict || !influences) return
    const keys = Object.keys(dict)
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]
      const preset = resolveGlbMorphPreset(k)
      const idx = dict[k]
      if (preset && typeof idx === 'number' && idx >= 0 && idx < influences.length) {
        bindings.push({ influences, index: idx, preset })
      }
    }
  })
  return bindings
}

function countSkinnedMeshes(root: THREE.Object3D): number {
  let count = 0
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && !obj.userData?.__ghibliMToonOutline) count++
  })
  return count
}

function disposeObjectSubtree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>()
  const mats = new Set<THREE.Material>()
  const texs = new Set<THREE.Texture>()
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) geos.add(obj.geometry)
      const list = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (let i = 0; i < list.length; i++) {
        const m = list[i]
        if (!m) continue
        mats.add(m)
        const rec = m as unknown as Record<string, unknown>
        for (const prop of [
          'map',
          'normalMap',
          'roughnessMap',
          'metalnessMap',
          'emissiveMap',
          'shadeMultiplyTexture',
        ]) {
          const tex = rec[prop]
          if (tex instanceof THREE.Texture) texs.add(tex)
        }
      }
    }
  })
  for (const g of geos) g.dispose()
  for (const t of texs) t.dispose()
  for (const m of mats) m.dispose()
}

// ============================================================================
// 4. VrmCharacterAdapter Runtime Class
// ============================================================================

interface CachedVrmBones {
  hips: THREE.Object3D | null
  spine: THREE.Object3D | null
  chest: THREE.Object3D | null
  upperChest: THREE.Object3D | null
  neck: THREE.Object3D | null
  head: THREE.Object3D | null
  leftShoulder: THREE.Object3D | null
  leftUpperArm: THREE.Object3D | null
  leftLowerArm: THREE.Object3D | null
  leftHand: THREE.Object3D | null
  rightShoulder: THREE.Object3D | null
  rightUpperArm: THREE.Object3D | null
  rightLowerArm: THREE.Object3D | null
  rightHand: THREE.Object3D | null
  leftUpperLeg: THREE.Object3D | null
  leftLowerLeg: THREE.Object3D | null
  leftFoot: THREE.Object3D | null
  rightUpperLeg: THREE.Object3D | null
  rightLowerLeg: THREE.Object3D | null
  rightFoot: THREE.Object3D | null
}

interface SpringBoneRestGravity {
  joint: { settings: { gravityDir: THREE.Vector3; gravityPower: number } }
  restDir: THREE.Vector3
  restPower: number
}

/**
 * Runtime adapter driving a VRM 1.0 or rigged `.glb` SkinnedMesh character from Free Guy's
 * `StudioMotionParams` with guaranteed automatic fallback to `assembleCharacterInStudio`.
 */
export class VrmCharacterAdapter {
  public readonly root: THREE.Group
  public readonly proceduralRig: StudioCharacterRig
  public readonly spec: GhibliCharacterSpec
  public readonly targetHeightM: number
  public readonly readyPromise: Promise<VrmRenderMode>

  private readonly ownsProceduralRig: boolean
  private readonly seed: number
  private readonly harmonizeMaterials: boolean
  private readonly materialOptions?: VrmMaterialHarmonizeOptions
  private readonly enableWindSpringBones: boolean
  private readonly allowInJsdom: boolean
  private readonly customLoadGltf?: (url: string) => Promise<GLTF>
  private readonly onModeChange?: (mode: VrmRenderMode, detail?: { url?: string; error?: unknown }) => void
  private readonly seatedPosture: 'none' | 'chair' | 'scooter' | 'boat'
  private readonly allowCastShadow: boolean

  private _mode: VrmRenderMode = 'procedural_fallback'
  private _vrm: VRM | null = null
  private _skinnedRoot: THREE.Object3D | null = null
  private _isSharedPrototypeClone = false
  private _skinnedMeshCount = 0
  private _activeUrl: string | null = null
  private _disposed = false
  private _expression: GhibliFacialExpression

  private _vrmBones: CachedVrmBones | null = null
  private _glbBones: RiggedGlbBoneMap | null = null
  private _glbMorphBindings: GlbMorphBinding[] = []
  private _blinkOverride: number | null = null
  private _morphOverrides: Partial<Record<VRMExpressionPresetName, number>> = {}
  private _hipsBaseY = 0
  private _mixer: THREE.AnimationMixer | null = null
  private _activeAction: THREE.AnimationAction | null = null
  private _activeClipName: string | null = null
  private _activeClipSlot: 'idle' | 'walk' | 'run' | 'greet' | 'work' | 'other' = 'idle'
  private _activeClipHasMorphTracks = false
  private _clipOverride: string | null = null
  private _embeddedClips: THREE.AnimationClip[] = []
  private _embeddedClipMap = new Map<string, THREE.AnimationClip>()
  private _embeddedSlotClips: {
    idle: THREE.AnimationClip | null
    walk: THREE.AnimationClip | null
    run: THREE.AnimationClip | null
    greet: THREE.AnimationClip | null
    work: THREE.AnimationClip | null
  } = { idle: null, walk: null, run: null, greet: null, work: null }
  private _springRests: SpringBoneRestGravity[] = []

  // Zero-GC damped expression / viseme / pose & secondary spring registers
  private _smoothAa = 0
  private _smoothIh = 0
  private _smoothOu = 0
  private _smoothEe = 0
  private _smoothOh = 0
  private _smoothGait = 0
  private _smoothRun = 0
  private _smoothHeadYaw = 0
  private _smoothHeadPitch = 0
  private _smoothTurnBank = 0
  private _smoothSlopeLean = 0
  private _smoothTimeScale = 1.0
  private _smoothWaveBlend = 0
  private _smoothConverseBlend = 0
  private _secWindPitch = 0
  private _secWindPitchVel = 0
  private _secWindRoll = 0
  private _secWindRollVel = 0
  private _secStrideSway = 0
  private _secStrideSwayVel = 0

  constructor(options: VrmCharacterAdapterOptions) {
    this.spec = options.spec
    const dioramaScale =
      options.dioramaScale ?? options.buildOptions?.dioramaScale ?? DEFAULT_GHIBLI_DIORAMA_SCALE
    this.targetHeightM = options.targetHeightM ?? options.spec.heightM * dioramaScale
    this.seed = options.buildOptions?.seed ?? 101
    this._expression = options.expression ?? options.spec.face.expression
    this.harmonizeMaterials = options.harmonizeMaterials ?? true
    this.materialOptions = options.materialOptions ?? {
      sharedUniforms: options.buildOptions?.sharedUniforms,
    }
    this.enableWindSpringBones = options.enableWindSpringBones ?? true
    this.customLoadGltf = options.loadGltf
    this.allowInJsdom = Boolean(options.allowInJsdom || options.loadGltf)
    this.onModeChange = options.onModeChange
    this.seatedPosture = options.seatedPosture ?? 'none'
    this.allowCastShadow = options.castShadow ?? true

    this.root = new THREE.Group()
    this.root.name = `vrm_character_adapter_${options.buildOptions?.id ?? 'hero'}`

    if (options.existingProceduralRig) {
      this.proceduralRig = options.existingProceduralRig
      this.ownsProceduralRig = false
    } else {
      this.proceduralRig = assembleCharacterInStudio(options.spec, {
        ...options.buildOptions,
        dioramaScale,
      })
      this.ownsProceduralRig = true
      this.root.add(this.proceduralRig.root)
    }

    const candidateUrls = this.collectCandidateUrls(options.assetUrl, options.fallbackAssetUrls)
    if ((options.autoLoad ?? true) && candidateUrls.length > 0) {
      this.readyPromise = this.loadFromCandidates(candidateUrls)
    } else {
      this.readyPromise = Promise.resolve('procedural_fallback')
    }
  }

  public get mode(): VrmRenderMode {
    return this._mode
  }

  public get vrm(): VRM | null {
    return this._vrm
  }

  public get skinnedRoot(): THREE.Object3D | null {
    return this._skinnedRoot
  }

  public get skinnedMeshCount(): number {
    return this._skinnedMeshCount
  }

  public get activeUrl(): string | null {
    return this._activeUrl
  }

  public get expression(): GhibliFacialExpression {
    return this._expression
  }

  public get glbMorphTargetCount(): number {
    return this._glbMorphBindings.length
  }

  public get embeddedClipNames(): readonly string[] {
    return this._embeddedClips.map((c) => c.name)
  }

  public get activeClipName(): string | null {
    return this._activeClipName
  }

  public get activeTimeScale(): number {
    return this._activeAction?.timeScale ?? this._smoothTimeScale
  }

  public get isSharedPrototypeClone(): boolean {
    return this._isSharedPrototypeClone
  }

  public isDisposed(): boolean {
    return this._disposed
  }

  public setExpression(expression: GhibliFacialExpression): void {
    this._expression = expression
  }

  public setBlinkOverride(weight: number | null): void {
    this._blinkOverride = weight === null ? null : clamp01(weight)
  }

  public setMorphOverride(preset: VRMExpressionPresetName, weight: number | null): void {
    if (weight === null) {
      delete this._morphOverrides[preset]
    } else {
      this._morphOverrides[preset] = clamp01(weight)
    }
  }

  public clearMorphOverrides(): void {
    this._morphOverrides = {}
  }

  private collectCandidateUrls(
    primary?: string | null,
    fallbacks?: readonly string[],
  ): string[] {
    const out: string[] = []
    const push = (u?: string | null) => {
      const trimmed = u?.trim()
      if (trimmed && !out.includes(trimmed)) out.push(trimmed)
    }
    push(primary)
    if (fallbacks) {
      for (let i = 0; i < fallbacks.length; i++) {
        push(fallbacks[i])
      }
    }
    return out
  }

  private async loadFromCandidates(urls: readonly string[]): Promise<VrmRenderMode> {
    if (this._disposed) return 'procedural_fallback'
    if (!this.allowInJsdom && isJsdomEnvironment()) {
      return 'procedural_fallback'
    }

    let lastError: unknown = null

    for (let i = 0; i < urls.length; i++) {
      if (this._disposed) return 'procedural_fallback'
      const url = urls[i]
      try {
        // Fast shared prototype cache for non-VRM rigged `.glb` Cast assets (single fetch + shared GPU buffers!)
        const isGlbUrl = /\.glb(\?|#|$)/i.test(url)
        if (!this.customLoadGltf && isGlbUrl) {
          const proto = await this.loadOrGetSharedSkinnedGlbPrototype(url)
          if (this._disposed) return 'procedural_fallback'
          if (proto) {
            const clonedScene = skeletonClone(proto.scene)
            relinkClonedOutlineMorphInfluences(clonedScene)
            _sharedProtoCacheCloneCount++
            const mounted = this.mountSkinnedGlbScene(
              clonedScene,
              proto.animations,
              proto.skinnedCount,
              url,
              true,
              proto.harmonized,
            )
            if (mounted !== 'procedural_fallback') {
              return mounted
            }
          }
          continue
        }

        const gltf = this.customLoadGltf
          ? await this.customLoadGltf(url)
          : await getSharedVrmGltfLoader().loadAsync(url)

        if (this._disposed) {
          this.disposeGltfPayload(gltf)
          return 'procedural_fallback'
        }

        const mounted = this.mountLoadedGltf(gltf, url)
        if (mounted !== 'procedural_fallback') {
          return mounted
        }
        this.disposeGltfPayload(gltf)
      } catch (err) {
        lastError = err
      }
    }

    if (!this._disposed) {
      this.onModeChange?.('procedural_fallback', { error: lastError })
    }
    return 'procedural_fallback'
  }

  private loadOrGetSharedSkinnedGlbPrototype(
    url: string,
  ): Promise<CachedSkinnedGlbPrototype | null> {
    const cacheKey = buildSkinnedProtoCacheKey(url, this.harmonizeMaterials, this.materialOptions)
    const existing = _sharedSkinnedGlbProtoCache.get(cacheKey)
    if (existing) return existing

    _sharedProtoCacheFetchCount++
    const pending = getSharedVrmGltfLoader()
      .loadAsync(url)
      .then((gltf): CachedSkinnedGlbPrototype | null => {
        if (!gltf.scene) return null
        const skinnedCount = countSkinnedMeshes(gltf.scene)
        if (skinnedCount <= 0) {
          this.disposeGltfPayload(gltf)
          return null
        }
        if (this.harmonizeMaterials) {
          harmonizeVrmMaterialsForGhibli(gltf.scene, null, this.materialOptions)
        }
        return {
          scene: gltf.scene,
          animations: Array.isArray(gltf.animations) ? gltf.animations : [],
          skinnedCount,
          harmonized: this.harmonizeMaterials,
        }
      })
      .catch(() => {
        _sharedSkinnedGlbProtoCache.delete(cacheKey)
        return null
      })

    _sharedSkinnedGlbProtoCache.set(cacheKey, pending)
    return pending
  }

  private disposeGltfPayload(gltf: GLTF): void {
    const vrm = (gltf.userData as { vrm?: VRM } | undefined)?.vrm
    if (vrm?.scene) {
      VRMUtils.deepDispose(vrm.scene)
    } else if (gltf.scene) {
      disposeObjectSubtree(gltf.scene)
    }
  }

  private mountLoadedGltf(gltf: GLTF, url: string): VrmRenderMode {
    const vrm = (gltf.userData as { vrm?: VRM } | undefined)?.vrm ?? null

    if (vrm && vrm.scene) {
      // Normalize VRM 0.x orientation to VRM 1.0 (+Z forward)
      if (vrm.meta?.metaVersion === '0') {
        VRMUtils.rotateVRM0(vrm)
      }

      if (this.harmonizeMaterials) {
        harmonizeVrmMaterialsForGhibli(vrm.scene, vrm, this.materialOptions)
      }

      normalizeAndGroundSkinnedRoot(vrm.scene, this.targetHeightM)

      const skinnedCount = countSkinnedMeshes(vrm.scene)
      this._vrm = vrm
      this._skinnedRoot = vrm.scene
      this._skinnedMeshCount = skinnedCount
      this._activeUrl = url
      this._vrmBones = this.cacheVrmHumanoidBones(vrm)
      this._hipsBaseY = this._vrmBones.hips?.position.y ?? 0
      this._mixer = new THREE.AnimationMixer(vrm.scene)
      this._embeddedClips = Array.isArray(gltf.animations) ? gltf.animations : []

      // Capture rest SpringBone gravity vectors so Na Hang wind gusts stay bounded and reversible
      this._springRests = []
      const joints = vrm.springBoneManager?.joints
      if (joints) {
        for (const joint of joints) {
          if (joint?.settings?.gravityDir instanceof THREE.Vector3) {
            this._springRests.push({
              joint,
              restDir: joint.settings.gravityDir.clone(),
              restPower: joint.settings.gravityPower,
            })
          }
        }
      }

      // Disable automatic target lookAt so yaw/pitch from Free Guy's gaze solver drive eyes cleanly
      if (vrm.lookAt) {
        vrm.lookAt.autoUpdate = false
      }

      this.root.add(vrm.scene)
      this.proceduralRig.bodyGroup.visible = false
      this._mode = 'vrm'
      this.onModeChange?.('vrm', { url })
      return 'vrm'
    }

    // Plain rigged `.glb` SkinnedMesh path (non-VRM)
    if (gltf.scene) {
      const skinnedCount = countSkinnedMeshes(gltf.scene)
      if (skinnedCount > 0) {
        return this.mountSkinnedGlbScene(
          gltf.scene,
          Array.isArray(gltf.animations) ? gltf.animations : [],
          skinnedCount,
          url,
          false,
          false,
        )
      }
    }

    return 'procedural_fallback'
  }

  private mountSkinnedGlbScene(
    scene: THREE.Object3D,
    animations: THREE.AnimationClip[],
    skinnedCount: number,
    url: string,
    isSharedClone: boolean,
    alreadyHarmonized: boolean,
  ): VrmRenderMode {
    if (this.harmonizeMaterials && !alreadyHarmonized) {
      harmonizeVrmMaterialsForGhibli(scene, null, this.materialOptions)
    }
    normalizeAndGroundSkinnedRoot(scene, this.targetHeightM)

    this._vrm = null
    this._skinnedRoot = scene
    this._isSharedPrototypeClone = isSharedClone
    this._skinnedMeshCount = skinnedCount
    this._activeUrl = url
    this._glbBones = discoverRiggedGlbBones(scene)
    this._glbMorphBindings = discoverGlbMorphTargetBindings(scene)
    this._hipsBaseY = this._glbBones.hips?.node.position.y ?? 0
    this._mixer = new THREE.AnimationMixer(scene)
    this._embeddedClips = animations
    this.indexEmbeddedClips(this._embeddedClips)
    const initialClip =
      (this._clipOverride ? this.findEmbeddedClip(this._clipOverride) : null) ??
      this._embeddedSlotClips.idle ??
      this._embeddedClips[0] ??
      null
    if (initialClip) {
      const action = this.activateEmbeddedClip(initialClip, { fadeSec: 0 })
      // Desynchronize starting phase across 30+ cast members (only when not locked via override)
      if (action && !this._clipOverride && initialClip.duration > 0.1) {
        action.time = seededUnit(this.seed, 71) * initialClip.duration
      }
    }

    if (!this.allowCastShadow) {
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = false
          obj.userData.__baseCastShadow = false
        }
      })
    }
    this.root.add(scene)
    this.proceduralRig.bodyGroup.visible = false
    this._mode = 'skinned_glb'
    this.onModeChange?.('skinned_glb', { url })
    return 'skinned_glb'
  }

  private cacheVrmHumanoidBones(vrm: VRM): CachedVrmBones {
    const get = (name: VRMHumanBoneName): THREE.Object3D | null =>
      vrm.humanoid?.getNormalizedBoneNode(name) ?? null
    return {
      hips: get(VRMHumanBoneName.Hips),
      spine: get(VRMHumanBoneName.Spine),
      chest: get(VRMHumanBoneName.Chest),
      upperChest: get(VRMHumanBoneName.UpperChest),
      neck: get(VRMHumanBoneName.Neck),
      head: get(VRMHumanBoneName.Head),
      leftShoulder: get(VRMHumanBoneName.LeftShoulder),
      leftUpperArm: get(VRMHumanBoneName.LeftUpperArm),
      leftLowerArm: get(VRMHumanBoneName.LeftLowerArm),
      leftHand: get(VRMHumanBoneName.LeftHand),
      rightShoulder: get(VRMHumanBoneName.RightShoulder),
      rightUpperArm: get(VRMHumanBoneName.RightUpperArm),
      rightLowerArm: get(VRMHumanBoneName.RightLowerArm),
      rightHand: get(VRMHumanBoneName.RightHand),
      leftUpperLeg: get(VRMHumanBoneName.LeftUpperLeg),
      leftLowerLeg: get(VRMHumanBoneName.LeftLowerLeg),
      leftFoot: get(VRMHumanBoneName.LeftFoot),
      rightUpperLeg: get(VRMHumanBoneName.RightUpperLeg),
      rightLowerLeg: get(VRMHumanBoneName.RightLowerLeg),
      rightFoot: get(VRMHumanBoneName.RightFoot),
    }
  }

  /**
   * Retargets and plays a `.vrma` (`VRMAnimation`) clip on the active VRM model using
   * `@pixiv/three-vrm-animation`'s `createVRMAnimationClip`.
   */
  public playVrmAnimation(
    vrmAnimation: VRMAnimation,
    opts?: VrmPlayAnimationOptions,
  ): THREE.AnimationAction | null {
    if (this._disposed || !this._vrm || !this._mixer) return null
    const clip = createVRMAnimationClip(vrmAnimation, this._vrm)
    const nextAction = this._mixer.clipAction(clip)
    nextAction.setLoop(opts?.loop ?? THREE.LoopRepeat, Infinity)
    nextAction.timeScale = opts?.timeScale ?? 1.0
    nextAction.reset().play()

    const fadeSec = opts?.fadeSec ?? 0.25
    if (this._activeAction && this._activeAction !== nextAction) {
      this._activeAction.crossFadeTo(nextAction, fadeSec, false)
    }
    this._activeAction = nextAction
    return nextAction
  }

  private indexEmbeddedClips(clips: readonly THREE.AnimationClip[]): void {
    this._embeddedClipMap.clear()
    this._embeddedSlotClips = { idle: null, walk: null, run: null, greet: null, work: null }
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i]
      if (!c) continue
      const key = (c.name || `clip_${i}`).trim().toLowerCase()
      this._embeddedClipMap.set(key, c)
      if (!this._embeddedSlotClips.idle && /idle|stand|breath/i.test(c.name)) {
        this._embeddedSlotClips.idle = c
      }
      if (!this._embeddedSlotClips.run && /\brun\b|run_|sprint|jog/i.test(c.name)) {
        this._embeddedSlotClips.run = c
      }
      if (!this._embeddedSlotClips.walk && /walk|locomot|stride/i.test(c.name)) {
        this._embeddedSlotClips.walk = c
      }
      if (!this._embeddedSlotClips.greet && /greet|wave|talk|convers/i.test(c.name)) {
        this._embeddedSlotClips.greet = c
      }
      if (
        !this._embeddedSlotClips.work &&
        /work|craft|forge|weav|distill|roast|play|drum|sketch|fish|serv|inspect/i.test(c.name)
      ) {
        this._embeddedSlotClips.work = c
      }
    }
  }

  private classifyClipSlot(
    clip: THREE.AnimationClip,
  ): 'idle' | 'walk' | 'run' | 'greet' | 'work' | 'other' {
    if (clip === this._embeddedSlotClips.run) return 'run'
    if (clip === this._embeddedSlotClips.walk) return 'walk'
    if (clip === this._embeddedSlotClips.work) return 'work'
    if (clip === this._embeddedSlotClips.greet) return 'greet'
    if (clip === this._embeddedSlotClips.idle) return 'idle'
    return 'other'
  }

  private findEmbeddedClip(nameOrPattern: string): THREE.AnimationClip | null {
    const norm = nameOrPattern.trim().toLowerCase()
    const exact = this._embeddedClipMap.get(norm)
    if (exact) return exact
    for (let i = 0; i < this._embeddedClips.length; i++) {
      const c = this._embeddedClips[i]
      if (c.name.toLowerCase().includes(norm)) return c
    }
    if (norm === 'idle') return this._embeddedSlotClips.idle
    if (norm === 'walk' || norm === 'locomotion') return this._embeddedSlotClips.walk
    if (norm === 'run' || norm === 'sprint' || norm === 'jog') {
      return this._embeddedSlotClips.run ?? this._embeddedSlotClips.walk
    }
    if (norm === 'greet' || norm === 'waving' || norm === 'conversing') {
      return this._embeddedSlotClips.greet
    }
    if (norm === 'work' || norm === 'craft') {
      return this._embeddedSlotClips.work ?? this._embeddedSlotClips.greet
    }
    return null
  }

  private activateEmbeddedClip(
    clip: THREE.AnimationClip,
    opts?: VrmPlayAnimationOptions,
  ): THREE.AnimationAction | null {
    if (!this._mixer) return null
    const nextAction = this._mixer.clipAction(clip)
    nextAction.enabled = true
    nextAction.setLoop(opts?.loop ?? THREE.LoopRepeat, Infinity)
    nextAction.timeScale = opts?.timeScale ?? 1.0

    const fadeSec = opts?.fadeSec ?? 0.22
    if (fadeSec <= 0) {
      this._mixer.stopAllAction()
      nextAction.stopFading().reset().setEffectiveWeight(1.0).play()
    } else if (this._activeAction && this._activeAction !== nextAction) {
      nextAction.stopFading().reset().setEffectiveWeight(1.0).play()
      this._activeAction.crossFadeTo(nextAction, fadeSec, false)
    } else if (this._activeAction !== nextAction) {
      nextAction.stopFading().reset().setEffectiveWeight(1.0).play()
    }

    this._activeAction = nextAction
    this._activeClipName = clip.name
    this._activeClipSlot = this.classifyClipSlot(clip)
    this._activeClipHasMorphTracks = clip.tracks.some((t) =>
      /morphTargetInfluences/i.test(t.name),
    )
    return nextAction
  }

  /**
   * Plays (and optionally crossfades to) an embedded glTF `AnimationClip` by exact name or
   * semantic alias (`Idle_Alive`, `Walk_Natural`, `Greet_Wave_Talk`, `idle`, `walk`, `greet`).
   */
  public playEmbeddedClip(
    nameOrPattern: string,
    opts?: VrmPlayAnimationOptions,
  ): THREE.AnimationAction | null {
    if (this._disposed || !this._mixer) return null
    const clip = this.findEmbeddedClip(nameOrPattern)
    if (!clip) return null
    return this.activateEmbeddedClip(clip, opts)
  }

  /** Locks an embedded clip override (pass `null` to restore automatic pose-to-clip routing). */
  public setClipOverride(clipName: string | null): void {
    this._clipOverride = clipName ? clipName.trim() : null
    if (this._clipOverride && this._mixer) {
      this.playEmbeddedClip(this._clipOverride, { fadeSec: 0 })
    }
  }

  /**
   * Deterministically seeks the currently active `AnimationMixer` clip to `timeSec` (seconds)
   * and evaluates all bone & morph-target tracks immediately (for filmstrip & visual QA captures).
   */
  public seekAnimationTime(timeSec: number): boolean {
    if (this._disposed || !this._mixer || !this._activeAction) return false
    const dur = this._activeAction.getClip().duration
    const wrapped =
      dur > 1e-4 ? ((timeSec % dur) + dur) % dur : Math.max(0, timeSec)
    this._activeAction.stopFading()
    this._activeAction.paused = false
    this._activeAction.enabled = true
    this._activeAction.setEffectiveWeight(1.0)
    this._activeAction.time = wrapped
    this._mixer.update(0)
    if (this._skinnedRoot) {
      this._skinnedRoot.updateMatrixWorld(true)
    }
    return true
  }

  public stopAnimation(fadeSec = 0.2): void {
    if (this._activeAction) {
      if (fadeSec > 0) {
        this._activeAction.fadeOut(fadeSec)
      } else {
        this._activeAction.stop()
      }
      this._activeAction = null
      this._activeClipName = null
      this._activeClipHasMorphTracks = false
    }
  }

  /**
   * Per-frame update driven by Free Guy's existing `StudioMotionParams`.
   * Automatically routes to the procedural rig when in `procedural_fallback` mode.
   */
  public update(params: StudioMotionParams): void {
    if (this._disposed) return

    if (this._mode === 'procedural_fallback') {
      solveCharacterMotionZeroGC(this.proceduralRig, params)
      return
    }
    if (!this.root.visible) return

    const dt = clamp(Number.isFinite(params.dt) ? params.dt : 0.016, 0, 0.05)
    const elapsed = Number.isFinite(params.elapsedSec) ? params.elapsedSec : 0
    const pose: CharacterActivityPose = params.activityPose ?? 'locomotion'
    const talkIntensity = clamp01(params.talkIntensity ?? 0)
    const gust = Number.isFinite(params.gust) ? (params.gust as number) : 0

    // Semantic clip selection, smooth crossfade & velocity-matched timeScale for embedded glTF AnimationClips
    if (this._mode === 'skinned_glb' && this._embeddedClips.length > 0 && !this._clipOverride) {
      const targetClip = this.resolveSemanticClipForMotion(
        pose,
        params.gaitBlend,
        params.runBlend ?? 0,
        params.speedMps ?? 0,
      )
      if (targetClip && targetClip.name !== this._activeClipName) {
        const fadeSec = this._activeClipSlot === 'run' || targetClip === this._embeddedSlotClips.run ? 0.16 : 0.22
        this.activateEmbeddedClip(targetClip, { fadeSec })
      }
      if (this._activeAction) {
        const targetTimeScale = this.computeVelocityMatchedTimeScale(
          params.gaitBlend,
          params.runBlend ?? 0,
          params.speedMps ?? 0,
        )
        this._smoothTimeScale =
          dt <= 1e-6 ? targetTimeScale : expDamp(this._smoothTimeScale, targetTimeScale, 9.5, dt)
        this._activeAction.timeScale = this._smoothTimeScale
      }
    }

    if (this._mixer && this._activeAction) {
      this._mixer.update(dt)
    }

    if (this._mode === 'vrm' && this._vrm) {
      if (!this._activeAction && this._vrmBones) {
        this.applyProceduralVrmPose(this._vrmBones, params, pose, dt, elapsed)
      }
      this.applyVrmGazeAndHead(this._vrm, this._vrmBones, params, dt, elapsed)
      this.applyVrmExpressionsAndVisemes(this._vrm, pose, talkIntensity, dt, elapsed)
      if (this.enableWindSpringBones && this._springRests.length > 0) {
        this.applyWindToSpringBones(gust, elapsed)
      }
      this._vrm.update(dt)
      return
    }

    if (this._mode === 'skinned_glb') {
      if (this._glbBones) {
        if (!this._activeAction) {
          this.applyProceduralGlbPose(this._glbBones, params, pose, dt, elapsed)
        } else if (!this._clipOverride) {
          // Layer additive head gaze, eye look, subtle torso turn-banking, cloth wind & seated posture
          // cleanly AFTER AnimationMixer evaluation without clobbering clip bone tracks!
          this.applyAdditiveGlbMotionPostMixer(this._glbBones, params, pose, dt, elapsed, gust)
        }
      }
      const hasManualMorphOverride =
        this._blinkOverride !== null || Object.keys(this._morphOverrides).length > 0
      const hasSpeechOrAutoMorph = talkIntensity > 0.02 || !this._activeClipHasMorphTracks
      if (
        this._glbMorphBindings.length > 0 &&
        (!this._activeAction || hasSpeechOrAutoMorph || hasManualMorphOverride)
      ) {
        this.applyGlbExpressionsAndVisemes(pose, talkIntensity, dt, elapsed)
      }
    }
  }

  private isCraftOrWorkPose(pose: CharacterActivityPose): boolean {
    switch (pose) {
      case 'weaving_loom':
      case 'distilling_wine':
      case 'drumming_ritual':
      case 'roasting_tea':
      case 'forging_iron':
      case 'playing_dan_tinh':
      case 'playing_flute':
      case 'inspecting_clipboard':
      case 'serving_phin_coffee':
      case 'fishing_trap':
      case 'fishing_rod_cast':
      case 'sketching_easel':
        return true
      default:
        return false
    }
  }

  private resolveSemanticClipForMotion(
    pose: CharacterActivityPose,
    gaitBlend: number,
    runBlend = 0,
    speedMps = 0,
  ): THREE.AnimationClip | null {
    const gait = clamp01(gaitBlend)
    const run = clamp01(runBlend)
    const spd = Math.max(0, Number.isFinite(speedMps) ? speedMps : 0)

    if (pose === 'waving' && gait < 0.45) {
      return this._embeddedSlotClips.greet ?? this._embeddedSlotClips.idle ?? this._embeddedClips[0] ?? null
    }
    if (pose === 'conversing' && gait < 0.35) {
      return (
        this._embeddedSlotClips.greet ??
        this._embeddedSlotClips.work ??
        this._embeddedSlotClips.idle ??
        this._embeddedClips[0] ??
        null
      )
    }
    // Active locomotion takes priority even when carrying a prop (e.g. Chị Hương serving phin tray while walking)
    if (gait > 0.14 && pose !== 'seated_rest' && pose !== 'riding_scooter') {
      if ((run > 0.42 || spd > 3.6) && this._embeddedSlotClips.run) {
        return this._embeddedSlotClips.run
      }
      return (
        this._embeddedSlotClips.walk ??
        this._embeddedSlotClips.run ??
        this._embeddedSlotClips.idle ??
        this._embeddedClips[0] ??
        null
      )
    }
    if (this.isCraftOrWorkPose(pose)) {
      return (
        this._embeddedSlotClips.work ??
        this._embeddedSlotClips.greet ??
        this._embeddedSlotClips.idle ??
        this._embeddedClips[0] ??
        null
      )
    }
    return this._embeddedSlotClips.idle ?? this._embeddedClips[0] ?? null
  }

  private computeVelocityMatchedTimeScale(
    gaitBlend: number,
    runBlend: number,
    speedMps: number,
  ): number {
    const gait = clamp01(gaitBlend)
    const run = clamp01(runBlend)
    const spd = Math.max(0, Number.isFinite(speedMps) ? speedMps : 0)

    if (this._activeClipSlot === 'run') {
      const target = spd > 0.1 ? spd / 4.4 : 1.0 + run * 0.2
      return clamp(target, 0.72, 1.55)
    }
    if (this._activeClipSlot === 'walk') {
      if (spd > 0.05) {
        const boost = !this._embeddedSlotClips.run && run > 0.25 ? 1.0 + run * 0.35 : 1.0
        return clamp((spd / 1.32) * boost, 0.55, 2.2)
      }
      return clamp(0.65 + gait * 0.45 + run * 0.45, 0.55, 1.6)
    }
    // Organic subtle variation on idle/work/greet so nearby villagers never cycle in lockstep
    return 0.94 + seededUnit(this.seed, 83) * 0.12
  }

  private applyAdditiveGlbMotionPostMixer(
    b: RiggedGlbBoneMap,
    params: StudioMotionParams,
    pose: CharacterActivityPose,
    dt: number,
    elapsed: number,
    gust: number,
  ): void {
    const rawYaw = clamp(params.gazeYawRad ?? 0, -0.82, 0.82)
    const rawPitch = clamp(params.gazePitchRad ?? 0, -0.45, 0.45)
    const turnRate = clamp(params.turnRateRadPerSec ?? 0, -3.0, 3.0)
    const slope = clamp(params.groundSlopeRad ?? 0, -0.32, 0.32)
    const gait = clamp01(params.gaitBlend)

    this._smoothHeadYaw = dt <= 1e-6 ? rawYaw : expDamp(this._smoothHeadYaw, rawYaw, 7.0, dt)
    this._smoothHeadPitch = dt <= 1e-6 ? rawPitch : expDamp(this._smoothHeadPitch, rawPitch, 7.0, dt)
    this._smoothTurnBank =
      dt <= 1e-6 ? -turnRate * 0.045 : expDamp(this._smoothTurnBank, -turnRate * 0.045, 8.0, dt)
    this._smoothSlopeLean =
      dt <= 1e-6 ? slope * 0.18 * gait : expDamp(this._smoothSlopeLean, slope * 0.18 * gait, 6.5, dt)

    // 1. Subtle torso curve banking & uphill/downhill lean
    applyGlbBoneAdditiveDeltaZeroGC(b.spine, this._smoothSlopeLean, 0, this._smoothTurnBank * 0.55)
    applyGlbBoneAdditiveDeltaZeroGC(b.chest, this._smoothSlopeLean * 0.5, 0, this._smoothTurnBank * 0.45)

    // 2. Expressive additive head & neck gaze + eye tracking
    applyGlbBoneAdditiveDeltaZeroGC(
      b.neck,
      this._smoothHeadPitch * 0.24,
      this._smoothHeadYaw * 0.28,
      0,
    )
    applyGlbBoneAdditiveDeltaZeroGC(
      b.head,
      this._smoothHeadPitch * 0.38,
      this._smoothHeadYaw * 0.46,
      0,
    )
    const eyeYaw = clamp(this._smoothHeadYaw * 0.28, -0.18, 0.18)
    const eyePitch = clamp(this._smoothHeadPitch * 0.25, -0.12, 0.12)
    applyGlbBoneAdditiveDeltaZeroGC(b.leftEye, eyePitch, eyeYaw, 0)
    applyGlbBoneAdditiveDeltaZeroGC(b.rightEye, eyePitch, eyeYaw, 0)

    // 3. Subtle secondary cloth/tassel wind response layered atop clip motion
    if (Math.abs(gust) > 0.03) {
      const breeze = clamp(gust, -1.2, 1.2)
      const flutter = Math.sin(elapsed * 3.8 + this.seed) * 0.04
      const wp = breeze * 0.12 + flutter
      const wr = breeze * 0.09
      applyGlbBoneAdditiveDeltaZeroGC(b.secondary.sashTailL1, wp, 0, wr)
      applyGlbBoneAdditiveDeltaZeroGC(b.secondary.sashTailL2, wp * 1.25, 0, wr * 1.15)
      applyGlbBoneAdditiveDeltaZeroGC(b.secondary.sashTailR1, wp, 0, wr)
      applyGlbBoneAdditiveDeltaZeroGC(b.secondary.sashTailR2, wp * 1.25, 0, wr * 1.15)
      applyGlbBoneAdditiveDeltaZeroGC(b.secondary.tasselL1, wp * 1.1, 0, wr * 1.1)
      applyGlbBoneAdditiveDeltaZeroGC(b.secondary.tasselR1, wp * 1.1, 0, wr * 1.1)
    }

    // 4. Optional seated posture overlay (scooter riders, boat crew, pond anglers, seated weavers/singers)
    const activeSeat =
      this.seatedPosture !== 'none'
        ? this.seatedPosture
        : pose === 'riding_scooter'
          ? 'scooter'
          : pose === 'seated_rest'
            ? 'chair'
            : 'none'
    if (activeSeat !== 'none') {
      const hipPitch = activeSeat === 'scooter' ? -1.18 : activeSeat === 'boat' ? -1.28 : -1.42
      const kneeBend = activeSeat === 'scooter' ? 1.28 : activeSeat === 'boat' ? 1.35 : 1.44
      applyGlbBoneAdditiveDeltaZeroGC(b.leftUpperLeg, hipPitch, 0, 0.08)
      applyGlbBoneAdditiveDeltaZeroGC(b.rightUpperLeg, hipPitch, 0, -0.08)
      applyGlbBoneAdditiveDeltaZeroGC(b.leftLowerLeg, kneeBend, 0, 0)
      applyGlbBoneAdditiveDeltaZeroGC(b.rightLowerLeg, kneeBend, 0, 0)
      if (activeSeat === 'scooter') {
        // Slight forward riding lean & reach toward handlebars
        applyGlbBoneAdditiveDeltaZeroGC(b.spine, 0.14, 0, 0)
        applyGlbBoneAdditiveDeltaZeroGC(b.leftUpperArm, -0.62, 0, 0)
        applyGlbBoneAdditiveDeltaZeroGC(b.rightUpperArm, -0.62, 0, 0)
      } else if (activeSeat === 'boat') {
        applyGlbBoneAdditiveDeltaZeroGC(b.spine, 0.08, 0, 0)
      }
    }
  }

  private applyProceduralVrmPose(
    b: CachedVrmBones,
    params: StudioMotionParams,
    pose: CharacterActivityPose,
    dt: number,
    elapsed: number,
  ): void {
    const targetGait = clamp01(params.gaitBlend)
    const targetRun = clamp01(params.runBlend ?? 0)
    const stride = Number.isFinite(params.stridePhaseRad) ? params.stridePhaseRad : 0
    const turnRate = clamp(params.turnRateRadPerSec ?? 0, -2.5, 2.5)
    const slope = clamp(params.groundSlopeRad ?? 0, -0.35, 0.35)
    const actPhase = Number.isFinite(params.activityPhase)
      ? (params.activityPhase as number)
      : elapsed * 2.4

    this._smoothGait = dt <= 1e-6 ? targetGait : expDamp(this._smoothGait, targetGait, 9.0, dt)
    this._smoothRun = dt <= 1e-6 ? targetRun : expDamp(this._smoothRun, targetRun, 8.0, dt)

    const isWaving = pose === 'waving' ? 1 : 0
    const isConversing = pose === 'conversing' ? 1 : 0
    this._smoothWaveBlend =
      dt <= 1e-6 ? isWaving : expDamp(this._smoothWaveBlend, isWaving, 8.0, dt)
    this._smoothConverseBlend =
      dt <= 1e-6 ? isConversing : expDamp(this._smoothConverseBlend, isConversing, 7.5, dt)

    const gait = this._smoothGait
    const run = this._smoothRun
    const breath = Math.sin(elapsed * 1.85 + seededUnit(this.seed, 3) * TWO_PI)
    const sSin = Math.sin(stride)
    const sCos = Math.cos(stride)
    const doubleStep = Math.abs(Math.sin(stride))

    // Hips: vertical double-frequency stride bob + lateral weight shift + gentle turn bank
    if (b.hips) {
      const bobY = gait * (0.022 + 0.024 * run) * (doubleStep - 0.55)
      const seatDropY = pose === 'seated_rest' ? -0.34 : 0
      b.hips.position.y = this._hipsBaseY + bobY + seatDropY
      b.hips.rotation.set(
        gait * (0.04 + 0.08 * run) + slope * 0.25,
        gait * sSin * 0.065,
        gait * sCos * 0.028 - turnRate * 0.045,
      )
    }

    // Spine & chest: breathing + counter-rotation against hips + gentle posture warmth
    if (b.spine) {
      b.spine.rotation.set(
        0.02 + breath * 0.014 + gait * (0.04 + 0.06 * run),
        -gait * sSin * 0.075,
        -gait * sCos * 0.022 + Math.sin(elapsed * 0.9 + this.seed) * 0.015 * (1 - gait),
      )
    }
    const chestNode = b.upperChest ?? b.chest
    if (chestNode) {
      chestNode.rotation.set(
        breath * 0.018 + this._smoothConverseBlend * 0.03 * Math.sin(actPhase * 0.8),
        -gait * sSin * 0.05,
        this._smoothWaveBlend * -0.05,
      )
    }

    // Legs (VRM 1.0 +Z forward: rotation.x < 0 swings thigh forward, lowerLeg rotation.x > 0 bends knee back)
    const legSwingAmp = gait * (0.42 + 0.28 * run)
    const kneeFlexBase = pose === 'seated_rest' ? 1.38 : 0.04
    const hipSeatPitch = pose === 'seated_rest' ? -1.42 : 0

    const lLegPitch = hipSeatPitch - sSin * legSwingAmp
    const rLegPitch = hipSeatPitch + sSin * legSwingAmp
    const lKneeFlex =
      kneeFlexBase + gait * Math.max(0, sCos) * (0.58 + 0.45 * run) + gait * 0.08
    const rKneeFlex =
      kneeFlexBase + gait * Math.max(0, -sCos) * (0.58 + 0.45 * run) + gait * 0.08

    if (b.leftUpperLeg) b.leftUpperLeg.rotation.set(lLegPitch, 0, 0.025)
    if (b.leftLowerLeg) b.leftLowerLeg.rotation.set(lKneeFlex, 0, 0)
    if (b.leftFoot) {
      b.leftFoot.rotation.set(gait * (-sCos * 0.16 - 0.04) - slope * 0.35, 0, 0)
    }

    if (b.rightUpperLeg) b.rightUpperLeg.rotation.set(rLegPitch, 0, -0.025)
    if (b.rightLowerLeg) b.rightLowerLeg.rotation.set(rKneeFlex, 0, 0)
    if (b.rightFoot) {
      b.rightFoot.rotation.set(gait * (sCos * 0.16 - 0.04) - slope * 0.35, 0, 0)
    }

    // Arms: lower from VRM T-pose (left +X -> Rz < 0, right -X -> Rz > 0), add opposing walk swing + activity poses
    const armSwingAmp = gait * (0.36 + 0.32 * run)
    const restDropZ = 1.24 - breath * 0.022

    // Left arm
    let lArmRx = sSin * armSwingAmp - 0.04
    let lArmRz = -restDropZ
    let lElbowRy = -(0.16 + gait * (0.2 + 0.48 * run) + Math.max(0, -sSin) * gait * 0.22)

    // Right arm
    let rArmRx = -sSin * armSwingAmp - 0.04
    let rArmRz = restDropZ
    let rElbowRy = 0.16 + gait * (0.2 + 0.48 * run) + Math.max(0, sSin) * gait * 0.22

    // Conversing gesture blend (both forearms lifted gently with rhythmic syllable emphasis)
    if (this._smoothConverseBlend > 0.01) {
      const cb = this._smoothConverseBlend
      const g1 = Math.sin(actPhase * 1.65)
      const g2 = Math.cos(actPhase * 1.25)
      lArmRx = THREE.MathUtils.lerp(lArmRx, -0.34 + g2 * 0.08, cb)
      lArmRz = THREE.MathUtils.lerp(lArmRz, -1.04 - g1 * 0.06, cb)
      lElbowRy = THREE.MathUtils.lerp(lElbowRy, -0.88 - g2 * 0.18, cb)

      rArmRx = THREE.MathUtils.lerp(rArmRx, -0.44 + g1 * 0.12, cb)
      rArmRz = THREE.MathUtils.lerp(rArmRz, 0.96 + g2 * 0.08, cb)
      rElbowRy = THREE.MathUtils.lerp(rElbowRy, 0.96 + g1 * 0.22, cb)
    }

    // Waving pose blend (warm right-hand wave overhead/shoulder height with open palm toward viewer)
    if (this._smoothWaveBlend > 0.01) {
      const wb = this._smoothWaveBlend
      const waveOsc = Math.sin(actPhase * 3.1)
      rArmRx = THREE.MathUtils.lerp(rArmRx, -0.42, wb)
      rArmRz = THREE.MathUtils.lerp(rArmRz, -0.52 + waveOsc * 0.1, wb)
      rElbowRy = THREE.MathUtils.lerp(rElbowRy, 0.42, wb)
      if (b.rightLowerArm) {
        b.rightLowerArm.rotation.x = wb * -0.35
        b.rightLowerArm.rotation.z = wb * (-0.72 + waveOsc * 0.3)
      }
      if (b.rightHand) {
        b.rightHand.rotation.x = wb * 0.25
        b.rightHand.rotation.y = wb * 0.2
        b.rightHand.rotation.z = wb * (waveOsc * 0.2)
      }
    } else {
      if (b.rightLowerArm) {
        b.rightLowerArm.rotation.x = 0
        b.rightLowerArm.rotation.z = 0
      }
      if (b.rightHand) {
        b.rightHand.rotation.set(0, 0, 0)
      }
    }

    // Clipboard / tray occupational pose hint
    if (pose === 'inspecting_clipboard' || pose === 'serving_phin_coffee') {
      rArmRx = -0.58
      rArmRz = 1.05
      rElbowRy = 1.12
      lArmRx = pose === 'inspecting_clipboard' ? -0.42 : -0.18
      lElbowRy = pose === 'inspecting_clipboard' ? -0.95 : -0.32
    }

    if (b.leftUpperArm) b.leftUpperArm.rotation.set(lArmRx, 0, lArmRz)
    if (b.leftLowerArm) b.leftLowerArm.rotation.set(0, lElbowRy, 0)

    if (b.rightUpperArm) b.rightUpperArm.rotation.set(rArmRx, 0, rArmRz)
    if (b.rightLowerArm) {
      b.rightLowerArm.rotation.y = rElbowRy
    }
  }

  private applyVrmGazeAndHead(
    vrm: VRM,
    bones: CachedVrmBones | null,
    params: StudioMotionParams,
    dt: number,
    elapsed: number,
  ): void {
    const rawYaw = clamp(params.gazeYawRad ?? 0, -0.9, 0.9)
    const rawPitch = clamp(params.gazePitchRad ?? 0, -0.5, 0.5)
    const idleMicroYaw = Math.sin(elapsed * 0.72 + this.seed) * 0.045
    const idleMicroPitch = Math.cos(elapsed * 0.58 + this.seed * 1.3) * 0.025

    const targetYaw = rawYaw + idleMicroYaw
    const targetPitch = rawPitch + idleMicroPitch

    this._smoothHeadYaw =
      dt <= 1e-6 ? targetYaw : expDamp(this._smoothHeadYaw, targetYaw, 6.2, dt)
    this._smoothHeadPitch =
      dt <= 1e-6 ? targetPitch : expDamp(this._smoothHeadPitch, targetPitch, 6.2, dt)

    // Couple ~55% of gaze into neck + head when no external animation overrides them
    if (bones && !this._activeAction) {
      const headTiltRoll =
        this._smoothWaveBlend * 0.1 +
        this._smoothConverseBlend * Math.sin(elapsed * 2.1 + this.seed) * 0.055
      if (bones.neck) {
        bones.neck.rotation.set(this._smoothHeadPitch * 0.24, this._smoothHeadYaw * 0.24, 0)
      }
      if (bones.head) {
        bones.head.rotation.set(
          this._smoothHeadPitch * 0.34,
          this._smoothHeadYaw * 0.34,
          headTiltRoll,
        )
      }
    }

    // Drive VRM LookAt eyes with the remaining gaze lead (in degrees per VRM LookAt contract)
    if (vrm.lookAt) {
      const eyeYawDeg = clamp(THREE.MathUtils.radToDeg(this._smoothHeadYaw * 0.48), -32, 32)
      // VRMLookAt pitch > 0 looks upward; Free Guy gazePitchRad > 0 looks downward -> invert sign
      const eyePitchDeg = clamp(THREE.MathUtils.radToDeg(-this._smoothHeadPitch * 0.45), -18, 18)
      vrm.lookAt.yaw = eyeYawDeg
      vrm.lookAt.pitch = eyePitchDeg
    }
  }

  private applyVrmExpressionsAndVisemes(
    vrm: VRM,
    pose: CharacterActivityPose,
    talkIntensity: number,
    dt: number,
    elapsed: number,
  ): void {
    const em = vrm.expressionManager
    if (!em) return

    const exprWeights = mapGhibliExpressionToVrmWeights(this._expression, pose, talkIntensity)
    em.setValue(VRMExpressionPresetName.Happy, exprWeights.happy ?? 0)
    em.setValue(VRMExpressionPresetName.Relaxed, exprWeights.relaxed ?? 0)
    em.setValue(VRMExpressionPresetName.Neutral, exprWeights.neutral ?? 0)
    em.setValue(VRMExpressionPresetName.Angry, exprWeights.angry ?? 0)
    em.setValue(VRMExpressionPresetName.Sad, exprWeights.sad ?? 0)
    em.setValue(VRMExpressionPresetName.Surprised, exprWeights.surprised ?? 0)

    const visemes = computeVrmVisemeWeights(talkIntensity, elapsed, this.seed)
    this._smoothAa = dt <= 1e-6 ? visemes.aa : expDamp(this._smoothAa, visemes.aa, 18.0, dt)
    this._smoothIh = dt <= 1e-6 ? visemes.ih : expDamp(this._smoothIh, visemes.ih, 18.0, dt)
    this._smoothOu = dt <= 1e-6 ? visemes.ou : expDamp(this._smoothOu, visemes.ou, 18.0, dt)

    em.setValue(VRMExpressionPresetName.Aa, this._smoothAa)
    em.setValue(VRMExpressionPresetName.Ih, this._smoothIh)
    em.setValue(VRMExpressionPresetName.Ou, this._smoothOu)

    const blink =
      this._blinkOverride !== null ? this._blinkOverride : computeVrmBlinkWeight(elapsed, this.seed)
    em.setValue(VRMExpressionPresetName.Blink, blink)
  }

  private applyGlbExpressionsAndVisemes(
    pose: CharacterActivityPose,
    talkIntensity: number,
    dt: number,
    elapsed: number,
  ): void {
    const exprWeights = mapGhibliExpressionToVrmWeights(this._expression, pose, talkIntensity)
    const visemes = computeVrmVisemeWeights(talkIntensity, elapsed, this.seed)
    const phaseOffset = seededUnit(this.seed, 17) * TWO_PI
    const talkAmp = clamp01(talkIntensity)
    const targetEe =
      talkAmp > 0.015 ? clamp01(talkAmp * Math.max(0, Math.sin(elapsed * 5.2 + phaseOffset + 1.05)) * 0.52) : 0
    const targetOh =
      talkAmp > 0.015 ? clamp01(talkAmp * Math.max(0, Math.sin(elapsed * 5.2 + phaseOffset + 3.14)) * 0.56) : 0

    this._smoothAa = dt <= 1e-6 ? visemes.aa : expDamp(this._smoothAa, visemes.aa, 18.0, dt)
    this._smoothIh = dt <= 1e-6 ? visemes.ih : expDamp(this._smoothIh, visemes.ih, 18.0, dt)
    this._smoothOu = dt <= 1e-6 ? visemes.ou : expDamp(this._smoothOu, visemes.ou, 18.0, dt)
    this._smoothEe = dt <= 1e-6 ? targetEe : expDamp(this._smoothEe, targetEe, 18.0, dt)
    this._smoothOh = dt <= 1e-6 ? targetOh : expDamp(this._smoothOh, targetOh, 18.0, dt)
    const blink =
      this._blinkOverride !== null ? this._blinkOverride : computeVrmBlinkWeight(elapsed, this.seed)

    for (let i = 0; i < this._glbMorphBindings.length; i++) {
      const b = this._glbMorphBindings[i]
      const overrideVal = this._morphOverrides[b.preset]
      if (overrideVal !== undefined) {
        b.influences[b.index] = clamp01(overrideVal)
        continue
      }
      let w = 0
      switch (b.preset) {
        case VRMExpressionPresetName.Aa:
          w = this._smoothAa
          break
        case VRMExpressionPresetName.Ih:
          w = this._smoothIh
          break
        case VRMExpressionPresetName.Ou:
          w = this._smoothOu
          break
        case VRMExpressionPresetName.Ee:
          w = this._smoothEe
          break
        case VRMExpressionPresetName.Oh:
          w = this._smoothOh
          break
        case VRMExpressionPresetName.Blink:
          w = blink
          break
        case VRMExpressionPresetName.BlinkLeft:
        case VRMExpressionPresetName.BlinkRight:
          w = this._blinkOverride !== null ? this._blinkOverride : 0
          break
        default:
          w = exprWeights[b.preset] ?? 0
          break
      }
      b.influences[b.index] = clamp01(w)
    }
  }

  private applyWindToSpringBones(gust: number, elapsed: number): void {
    const breeze = clamp(gust, -1.2, 1.2)
    const flutter = Math.sin(elapsed * 3.2 + this.seed) * 0.08
    const windX = breeze * 0.22 + flutter * Math.abs(breeze)
    const windZ = breeze * 0.14

    for (let i = 0; i < this._springRests.length; i++) {
      const entry = this._springRests[i]
      _tmpVec.copy(entry.restDir)
      _tmpVec.x += windX
      _tmpVec.z += windZ
      if (_tmpVec.lengthSq() > 1e-6) {
        _tmpVec.normalize()
      }
      entry.joint.settings.gravityDir.copy(_tmpVec)
      entry.joint.settings.gravityPower = entry.restPower + Math.abs(breeze) * 0.18
    }
  }

  private applyProceduralGlbPose(
    b: RiggedGlbBoneMap,
    params: StudioMotionParams,
    pose: CharacterActivityPose,
    dt: number,
    elapsed: number,
  ): void {
    const targetGait = clamp01(params.gaitBlend)
    const targetRun = clamp01(params.runBlend ?? 0)
    const stride = Number.isFinite(params.stridePhaseRad) ? params.stridePhaseRad : 0
    const actPhase = Number.isFinite(params.activityPhase)
      ? (params.activityPhase as number)
      : elapsed * 2.4

    this._smoothGait = dt <= 1e-6 ? targetGait : expDamp(this._smoothGait, targetGait, 9.0, dt)
    this._smoothRun = dt <= 1e-6 ? targetRun : expDamp(this._smoothRun, targetRun, 8.0, dt)
    const isWaving = pose === 'waving' ? 1 : 0
    const isConversing = pose === 'conversing' ? 1 : 0
    this._smoothWaveBlend =
      dt <= 1e-6 ? isWaving : expDamp(this._smoothWaveBlend, isWaving, 8.0, dt)
    this._smoothConverseBlend =
      dt <= 1e-6 ? isConversing : expDamp(this._smoothConverseBlend, isConversing, 7.5, dt)

    this._smoothHeadYaw =
      dt <= 1e-6
        ? clamp(params.gazeYawRad ?? 0, -0.7, 0.7)
        : expDamp(this._smoothHeadYaw, clamp(params.gazeYawRad ?? 0, -0.7, 0.7), 6, dt)
    this._smoothHeadPitch =
      dt <= 1e-6
        ? clamp(params.gazePitchRad ?? 0, -0.4, 0.4)
        : expDamp(this._smoothHeadPitch, clamp(params.gazePitchRad ?? 0, -0.4, 0.4), 6, dt)

    const gait = this._smoothGait
    const run = this._smoothRun
    const sSin = Math.sin(stride)
    const sCos = Math.cos(stride)
    const breath = Math.sin(elapsed * 1.85 + seededUnit(this.seed, 3) * TWO_PI)

    if (b.hips) {
      b.hips.node.position.y = this._hipsBaseY + gait * 0.018 * (Math.abs(sSin) - 0.5)
      applyGlbBoneCharacterDeltaZeroGC(b.hips, gait * 0.03, gait * sSin * 0.06, gait * sCos * 0.025)
    }
    applyGlbBoneCharacterDeltaZeroGC(
      b.spine,
      breath * 0.015 + gait * 0.03,
      -gait * sSin * 0.07,
      0,
    )
    applyGlbBoneCharacterDeltaZeroGC(
      b.chest,
      breath * 0.018,
      -gait * sSin * 0.04,
      this._smoothWaveBlend * -0.04,
    )
    applyGlbBoneCharacterDeltaZeroGC(
      b.neck,
      this._smoothHeadPitch * 0.22,
      this._smoothHeadYaw * 0.24,
      0,
    )
    applyGlbBoneCharacterDeltaZeroGC(
      b.head,
      this._smoothHeadPitch * 0.34,
      this._smoothHeadYaw * 0.42,
      this._smoothWaveBlend * 0.07,
    )

    // Eye-bone gaze (`leftEye`, `rightEye`) coupled with head gaze & gentle micro-saccade
    const eyeYaw = clamp(this._smoothHeadYaw * 0.36 + Math.sin(elapsed * 0.9 + this.seed) * 0.025, -0.22, 0.22)
    const eyePitch = clamp(this._smoothHeadPitch * 0.32, -0.14, 0.14)
    applyGlbBoneCharacterDeltaZeroGC(b.leftEye, eyePitch, eyeYaw, 0)
    applyGlbBoneCharacterDeltaZeroGC(b.rightEye, eyePitch, eyeYaw, 0)

    // Legs (character-space deltas relative to rest pose — works for Blender 180°-flipped leg bones!)
    const legSwing = gait * (0.44 + 0.24 * run)
    applyGlbBoneCharacterDeltaZeroGC(b.leftUpperLeg, -sSin * legSwing, 0, 0)
    applyGlbBoneCharacterDeltaZeroGC(b.rightUpperLeg, sSin * legSwing, 0, 0)
    applyGlbBoneCharacterDeltaZeroGC(b.leftLowerLeg, gait * Math.max(0, sCos) * 0.54, 0, 0)
    applyGlbBoneCharacterDeltaZeroGC(b.rightLowerLeg, gait * Math.max(0, -sCos) * 0.54, 0, 0)
    applyGlbBoneCharacterDeltaZeroGC(b.leftFoot, gait * (-sCos * 0.16), 0, 0)
    applyGlbBoneCharacterDeltaZeroGC(b.rightFoot, gait * (sCos * 0.16), 0, 0)

    // Arms: relax A-pose naturally ~0.44 rad downward toward torso so resting/walking arms hang & swing organically
    const armSwing = gait * (0.42 + 0.26 * run)
    let lArmRx = sSin * armSwing - 0.04
    const lArmRz = -0.44 - breath * 0.02
    let lForeRx = -0.22 - gait * 0.2 - Math.max(0, -sSin) * gait * 0.18

    let rArmRx = -sSin * armSwing - 0.04
    let rArmRz = 0.44 + breath * 0.02
    let rForeRx = -0.22 - gait * 0.2 - Math.max(0, sSin) * gait * 0.18
    let rForeRz = 0

    if (this._smoothConverseBlend > 0.01) {
      const cb = this._smoothConverseBlend
      const g1 = Math.sin(actPhase * 1.65)
      const g2 = Math.cos(actPhase * 1.25)
      lArmRx = THREE.MathUtils.lerp(lArmRx, -0.24 + g2 * 0.07, cb)
      lForeRx = THREE.MathUtils.lerp(lForeRx, -0.52 - g1 * 0.12, cb)
      rArmRx = THREE.MathUtils.lerp(rArmRx, -0.3 + g1 * 0.09, cb)
      rForeRx = THREE.MathUtils.lerp(rForeRx, -0.58 - g2 * 0.14, cb)
    }

    if (this._smoothWaveBlend > 0.01) {
      const wb = this._smoothWaveBlend
      const waveOsc = Math.sin(actPhase * 3.1)
      // Lift right arm from A-pose up & slightly forward for warm greeting wave (left arm stays relaxed at side!)
      rArmRx = THREE.MathUtils.lerp(rArmRx, -0.34, wb)
      rArmRz = THREE.MathUtils.lerp(rArmRz, -0.96 + waveOsc * 0.08, wb)
      rForeRx = THREE.MathUtils.lerp(rForeRx, -0.28, wb)
      rForeRz = wb * (-0.58 + waveOsc * 0.24)
    }

    applyGlbBoneCharacterDeltaZeroGC(b.leftUpperArm, lArmRx, 0, lArmRz)
    applyGlbBoneCharacterDeltaZeroGC(b.leftLowerArm, lForeRx, 0, 0)
    applyGlbBoneCharacterDeltaZeroGC(b.rightUpperArm, rArmRx, 0, rArmRz)
    applyGlbBoneCharacterDeltaZeroGC(b.rightLowerArm, rForeRx, 0, rForeRz)

    // Natural graded finger curl (soft natural resting curve; gently curled together — never stiff starfish — when waving!)
    this.applyGlbFingerPose(b.leftFingers, 1, 1.0 - this._smoothConverseBlend * 0.18)
    this.applyGlbFingerPose(b.rightFingers, -1, 1.0 - this._smoothWaveBlend * 0.52)

    // Procedural 2nd-order damped secondary SpringBone physics for sash tails, tassels & side-slit skirt
    this.applyGlbSecondarySprings(
      b.secondary,
      Number.isFinite(params.gust) ? (params.gust as number) : 0,
      gait,
      stride,
      clamp(params.turnRateRadPerSec ?? 0, -2.5, 2.5),
      dt,
      elapsed,
    )
  }

  private applyGlbFingerPose(
    fingers: RiggedGlbFingerSet,
    sideSign: 1 | -1,
    curlScale: number,
  ): void {
    const s = clamp(curlScale, 0.35, 1.0)
    // Graceful anatomical curl progression + subtle adduction so fingers never splay like stiff starfish
    const idx1 = 0.22 * s
    const idx2 = 0.26 * s
    const mid1 = 0.27 * s
    const mid2 = 0.32 * s
    const rng1 = 0.33 * s
    const rng2 = 0.38 * s
    const lit1 = 0.39 * s
    const lit2 = 0.44 * s
    const thm1 = 0.24 * s
    const thm2 = 0.2 * s

    applyGlbBoneCharacterDeltaZeroGC(fingers.thumb1, -thm1 * 0.65, -sideSign * thm1 * 0.9, -sideSign * thm1 * 0.4)
    applyGlbBoneCharacterDeltaZeroGC(fingers.thumb2, -thm2 * 0.45, -sideSign * thm2 * 0.75, 0)
    applyGlbBoneCharacterDeltaZeroGC(fingers.index1, 0.04, -sideSign * idx1 * 0.28, -sideSign * idx1)
    applyGlbBoneCharacterDeltaZeroGC(fingers.index2, 0, -sideSign * idx2 * 0.22, -sideSign * idx2)
    applyGlbBoneCharacterDeltaZeroGC(fingers.middle1, 0.01, -sideSign * mid1 * 0.25, -sideSign * mid1)
    applyGlbBoneCharacterDeltaZeroGC(fingers.middle2, 0, -sideSign * mid2 * 0.22, -sideSign * mid2)
    applyGlbBoneCharacterDeltaZeroGC(fingers.ring1, -0.03, -sideSign * rng1 * 0.25, -sideSign * rng1)
    applyGlbBoneCharacterDeltaZeroGC(fingers.ring2, 0, -sideSign * rng2 * 0.22, -sideSign * rng2)
    applyGlbBoneCharacterDeltaZeroGC(fingers.little1, -0.06, -sideSign * lit1 * 0.28, -sideSign * lit1)
    applyGlbBoneCharacterDeltaZeroGC(fingers.little2, 0, -sideSign * lit2 * 0.22, -sideSign * lit2)
  }

  private applyGlbSecondarySprings(
    sec: RiggedGlbSecondaryBones,
    gust: number,
    gait: number,
    stride: number,
    turnRate: number,
    dt: number,
    elapsed: number,
  ): void {
    const breeze = clamp(gust, -1.2, 1.2)
    const flutter = Math.sin(elapsed * 3.4 + this.seed) * 0.055
    const targetPitch = clamp(breeze * 0.16 + gait * 0.14 + flutter, -0.38, 0.38)
    const targetRoll = clamp(
      breeze * 0.12 - turnRate * 0.1 + Math.cos(elapsed * 2.6 + this.seed) * 0.045,
      -0.34,
      0.34,
    )
    const targetStride = gait * Math.sin(stride) * 0.22

    if (dt <= 1e-6) {
      this._secWindPitch = targetPitch
      this._secWindPitchVel = 0
      this._secWindRoll = targetRoll
      this._secWindRollVel = 0
      this._secStrideSway = targetStride
      this._secStrideSwayVel = 0
    } else {
      // Unconditionally stable implicit-Euler 2nd-order spring-damper (omega=9.5, zeta=0.58)
      const h = dt
      const w2 = 9.5 * 9.5
      const denom = 1.0 + 2.0 * 0.58 * 9.5 * h + w2 * h * h
      this._secWindPitchVel = (this._secWindPitchVel + w2 * (targetPitch - this._secWindPitch) * h) / denom
      this._secWindPitch = clamp(this._secWindPitch + this._secWindPitchVel * h, -0.45, 0.45)

      this._secWindRollVel = (this._secWindRollVel + w2 * (targetRoll - this._secWindRoll) * h) / denom
      this._secWindRoll = clamp(this._secWindRoll + this._secWindRollVel * h, -0.42, 0.42)

      this._secStrideSwayVel = (this._secStrideSwayVel + w2 * (targetStride - this._secStrideSway) * h) / denom
      this._secStrideSway = clamp(this._secStrideSway + this._secStrideSwayVel * h, -0.35, 0.35)
    }

    const p = this._secWindPitch
    const r = this._secWindRoll
    const st = this._secStrideSway
    const tipLag = Math.sin(elapsed * 4.2 + this.seed * 1.7) * 0.045

    // Sash tails (cascading follow-through from L1/R1 -> L2/R2)
    applyGlbBoneCharacterDeltaZeroGC(sec.sashTailL1, p * 0.8 + st * 0.45, 0, r * 0.75 + 0.03)
    applyGlbBoneCharacterDeltaZeroGC(sec.sashTailL2, p * 1.15 + tipLag, 0, r * 1.05)
    applyGlbBoneCharacterDeltaZeroGC(sec.sashTailR1, p * 0.8 - st * 0.45, 0, r * 0.75 - 0.03)
    applyGlbBoneCharacterDeltaZeroGC(sec.sashTailR2, p * 1.15 - tipLag, 0, r * 1.05)

    // Turban crimson yarn tassels (lively wind & head-turn follow-through)
    applyGlbBoneCharacterDeltaZeroGC(sec.tasselL1, p * 0.95 + tipLag, 0, r * 0.95 + 0.04)
    applyGlbBoneCharacterDeltaZeroGC(sec.tasselL2, p * 1.3 - tipLag, 0, r * 1.25)
    applyGlbBoneCharacterDeltaZeroGC(sec.tasselR1, p * 0.95 - tipLag, 0, r * 0.95 - 0.04)
    applyGlbBoneCharacterDeltaZeroGC(sec.tasselR2, p * 1.3 + tipLag, 0, r * 1.25)

    // Side-slit tunic panels lift gently forward/back with leg stride so stepping thighs never clip
    applyGlbBoneCharacterDeltaZeroGC(sec.tunicFront1, -Math.abs(st) * 0.95 + p * 0.22, 0, r * 0.2)
    applyGlbBoneCharacterDeltaZeroGC(sec.tunicBack1, Math.abs(st) * 0.75 + p * 0.45, 0, r * 0.25)
  }

  public dispose(): void {
    if (this._disposed) return
    this._disposed = true

    if (this._mixer) {
      this._mixer.stopAllAction()
      if (this._skinnedRoot) {
        this._mixer.uncacheRoot(this._skinnedRoot)
      }
      this._mixer = null
      this._activeAction = null
    }

    if (this._vrm) {
      this._vrm.scene.removeFromParent()
      VRMUtils.deepDispose(this._vrm.scene)
      this._vrm = null
    } else if (this._skinnedRoot) {
      this._skinnedRoot.removeFromParent()
      // Shared prototype clones share GPU geometries/materials/textures owned by the cache — never dispose them!
      if (!this._isSharedPrototypeClone) {
        disposeObjectSubtree(this._skinnedRoot)
      }
    }
    this._skinnedRoot = null
    this._isSharedPrototypeClone = false
    this._vrmBones = null
    this._glbBones = null
    this._glbMorphBindings = []
    this._springRests = []
    this._embeddedClips = []
    this._embeddedClipMap.clear()
    this._embeddedSlotClips = { idle: null, walk: null, run: null, greet: null, work: null }
    this._activeClipName = null
    this._activeClipSlot = 'idle'
    this._activeClipHasMorphTracks = false
    this._clipOverride = null

    if (this.ownsProceduralRig) {
      this.proceduralRig.dispose()
    } else {
      this.proceduralRig.bodyGroup.visible = true
    }
  }
}

export function createVrmCharacterAdapter(
  options: VrmCharacterAdapterOptions,
): VrmCharacterAdapter {
  return new VrmCharacterAdapter(options)
}

// ============================================================================
// 5. Phase 1 Hero Vertical-Slice Showcase (VRM 1.0 Side-by-Side Comparison)
// ============================================================================

export const VRM_HERO_VERTICAL_SLICE_SPEC: ObjectSculptSpec = {
  objectId: 'vrm_hero_vertical_slice',
  realWorldName:
    'Phase 1 VRM 1.0 SkinnedMesh Vertical Slice — Side-by-Side with Na Hang Procedural Red Dao Hero',
  boundsM: [4.8, 2.55, 3.6],
  topologyClasses: {
    sandstonePlinthStage: 'lofted-embankment',
    vrmHeroSkinnedCharacter: 'articulated-truss',
    proceduralComparisonHero: 'articulated-truss',
  },
  detailInventory: {
    sandstonePlinthStage:
      'Sunlit Na Hang sandstone & mossy karst limestone courtyard stage (4.6m x 3.2m) with warm timber lantern post',
    vrmHeroSkinnedCharacter:
      'Real GPU-skinned VRM 1.0 character (@pixiv/three-vrm) harmonized to Kazuo Oga gouache lighting with humanoid gait/wave/converse retargeting, aa/ih/ou talk visemes, facial expressions, blinking, eye lookAt, and live SpringBones',
    proceduralComparisonHero:
      'Existing procedural 32-joint Red Dao Festival Woman rig (assembleCharacterInStudio) positioned side-by-side at matching diorama scale for direct visual comparison',
  },
  unseenSidesNote:
    'Both the VRM 1.0 skinned avatar and the procedural comparison character stand in full 360° 3D on the sandstone plinth with rear hair/spring-bone physics and balanced rim lighting across all turntable azimuths.',
  referencePhotos: [],
  heroCameraSpherical: { azimuthDeg: 14, elevationDeg: 13, distanceScale: 1.38 },
}

export interface VrmVerticalSliceOptions {
  assetUrl?: string | null
  fallbackAssetUrls?: readonly string[]
  sharedUniforms?: GhibliShaderUniforms
  materialOptions?: VrmMaterialHarmonizeOptions
  initialPose?: CharacterActivityPose
  initialTalkIntensity?: number
  initialBlinkOverride?: number | null
  includeProceduralComparison?: boolean
  loadGltf?: (url: string) => Promise<GLTF>
  onModeChange?: (mode: VrmRenderMode, detail?: { url?: string; error?: unknown }) => void
}

export interface VrmHeroShowcaseResult extends HeroObjectBuildResult {
  adapter: VrmCharacterAdapter
  readyPromise: Promise<VrmRenderMode>
  setShowcasePose: (pose: CharacterActivityPose, talkIntensity?: number) => void
  update: (dt: number, elapsed: number) => void
  dispose: () => void
}

export const RED_DAO_HERO_SPEC: GhibliCharacterSpec = {
  stature: 'average',
  heightM: 1.62,
  bodyBuild: 'slender',
  widthScale: 0.99,
  face: {
    skinTone: '#e4b690',
    irisColor: '#35241b',
    blushColor: '#e58c82',
    expression: 'cheerful',
    eyeShape: 'round_warm',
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
    secondaryColor: '#8f2224',
    accentColor: '#deb048',
    trouserColor: '#1f283d',
    shoeColor: '#9c362e',
  },
  heldProp: 'woven_brocade_basket',
}

/**
 * Builds the Phase 1 VRM 1.0 vertical-slice showcase on a Na Hang sandstone courtyard stage:
 * a live VRM 1.0 SkinnedMesh character standing side-by-side with the existing procedural
 * Red Dao Festival Woman rig at identical diorama scale.
 */
export function createVrmHeroVerticalSliceShowcaseGroup(
  options?: VrmVerticalSliceOptions,
): VrmHeroShowcaseResult {
  const sharedUniforms = options?.sharedUniforms
  const tracker = createStudioTracker(sharedUniforms)
  const group = new THREE.Group()
  group.name = 'vrm_hero_vertical_slice_showcase'

  // 1. Warm Na Hang sandstone courtyard plinth
  const stageGroup = new THREE.Group()
  stageGroup.name = 'sandstonePlinthStage'
  group.add(stageGroup)

  const cobbleMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.sandstoneCobble, 0.88)
  const limestoneMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.buffLimestone, 0.87)
  const mossMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.richMoss, 0.88)
  const timberMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.darkStiltTimber, 0.86)
  const lanternMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.lanternAmber, 0.78, {
    emissive: KAZUO_OGA_PALETTE.lanternAmber,
    emissiveIntensity: 0.58,
    nocturnal: true,
  })

  const plinthDeck = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.CylinderGeometry(2.35, 2.52, 0.16, 32)),
    cobbleMat,
  )
  plinthDeck.position.y = -0.08
  plinthDeck.receiveShadow = true
  stageGroup.add(plinthDeck)

  const innerRing = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.CylinderGeometry(1.92, 1.98, 0.024, 32)),
    limestoneMat,
  )
  innerRing.position.y = 0.002
  innerRing.receiveShadow = true
  stageGroup.add(innerRing)

  const curbGeo = trackStudioGeo(tracker, new THREE.DodecahedronGeometry(0.18, 1))
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * TWO_PI + 0.25
    const stone = new THREE.Mesh(curbGeo, i % 2 === 0 ? mossMat : limestoneMat)
    stone.scale.set(1.2, 0.36, 0.85)
    stone.position.set(Math.cos(ang) * 2.18, 0.02, Math.sin(ang) * 2.18)
    stone.receiveShadow = true
    stageGroup.add(stone)
  }

  const lanternPost = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.CylinderGeometry(0.04, 0.052, 2.15, 8)),
    timberMat,
  )
  lanternPost.position.set(-1.92, 1.075, -1.12)
  lanternPost.castShadow = true
  const lanternBody = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.CylinderGeometry(0.09, 0.08, 0.22, 10)),
    lanternMat,
  )
  lanternBody.position.set(-1.72, 1.92, -1.04)
  stageGroup.add(lanternPost, lanternBody)

  enforceStudioCharacterGouache(stageGroup, sharedUniforms)

  // 2. Live VRM 1.0 Hero Character (right-center spotlight)
  const includeComparison = options?.includeProceduralComparison ?? true
  const assetUrl = options?.assetUrl !== undefined ? options.assetUrl : VRM_HERO_SAMPLE_URL
  const fallbackUrls =
    options?.fallbackAssetUrls ?? (assetUrl === VRM_HERO_SAMPLE_URL ? [VRM_SAMPLE_CDN_FALLBACK_URL] : [])

  const adapter = createVrmCharacterAdapter({
    spec: RED_DAO_HERO_SPEC,
    buildOptions: {
      id: 'vrm_hero_vertical_slice',
      seed: 707,
      dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE,
      sharedUniforms,
    },
    assetUrl,
    fallbackAssetUrls: fallbackUrls,
    expression: 'cheerful',
    materialOptions: options?.materialOptions ?? { sharedUniforms },
    loadGltf: options?.loadGltf,
    onModeChange: options?.onModeChange,
  })
  if (options?.initialBlinkOverride !== undefined) {
    adapter.setBlinkOverride(options.initialBlinkOverride)
  }
  adapter.root.position.set(includeComparison ? 0.72 : 0, 0.014, 0.14)
  adapter.root.rotation.y = includeComparison ? -0.14 : 0
  group.add(adapter.root)

  // 3. Procedural Comparison Red Dao Festival Woman (left-center)
  let comparisonRig: StudioCharacterRig | null = null
  const comparisonHolder = new THREE.Group()
  comparisonHolder.name = 'proceduralComparisonHero'
  if (includeComparison) {
    comparisonRig = assembleCharacterInStudio(RED_DAO_HERO_SPEC, {
      id: 'procedural_comparison_red_dao',
      seed: 202,
      dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE,
      sharedUniforms,
    })
    comparisonHolder.position.set(-0.84, 0.014, -0.06)
    comparisonHolder.rotation.y = 0.18
    comparisonHolder.add(comparisonRig.root)
    group.add(comparisonHolder)
  }

  let currentPose: CharacterActivityPose = options?.initialPose ?? 'waving'
  let currentTalk = clamp01(options?.initialTalkIntensity ?? 0.68)

  const vrmMotion: StudioMotionParams = {
    stridePhaseRad: 0,
    gaitBlend: currentPose === 'locomotion' ? 0.88 : 0,
    elapsedSec: 0,
    dt: 1 / 60,
    gust: 0.28,
    gazeYawRad: 0,
    gazePitchRad: -0.04,
    activityPose: currentPose,
    activityPhase: 0,
    talkIntensity: currentTalk,
  }

  const comparisonMotion: StudioMotionParams = {
    stridePhaseRad: 0.5,
    gaitBlend: 0,
    elapsedSec: 0,
    dt: 1 / 60,
    gust: 0.28,
    gazeYawRad: 0.14,
    gazePitchRad: -0.02,
    activityPose: 'conversing',
    activityPhase: 0,
    talkIntensity: 0.4,
  }

  const setShowcasePose = (pose: CharacterActivityPose, talkIntensity?: number): void => {
    currentPose = pose
    if (talkIntensity !== undefined) {
      currentTalk = clamp01(talkIntensity)
    } else if (pose === 'conversing') {
      currentTalk = 0.82
    } else if (pose === 'waving') {
      currentTalk = 0.56
    } else {
      currentTalk = 0
    }
  }

  const update = (rawDt: number, elapsed: number): void => {
    const dt = clamp(rawDt, 0, 0.05)
    const gust = sampleTravelingWindGust(0, 0, elapsed, 0.85, 0.52, 0.35)

    const isWalking = currentPose === 'locomotion'
    vrmMotion.stridePhaseRad = isWalking ? (vrmMotion.stridePhaseRad + dt * 4.2) % TWO_PI : 0
    vrmMotion.gaitBlend = isWalking ? 0.9 : 0
    vrmMotion.speedMps = isWalking ? 1.4 : 0
    vrmMotion.elapsedSec = elapsed
    vrmMotion.dt = dt
    vrmMotion.gust = gust
    vrmMotion.gazeYawRad = Math.sin(elapsed * 0.75) * 0.22
    vrmMotion.gazePitchRad = -0.03 + Math.cos(elapsed * 0.55) * 0.04
    vrmMotion.activityPose = currentPose
    vrmMotion.activityPhase = elapsed * 2.2
    vrmMotion.talkIntensity = currentTalk
    adapter.update(vrmMotion)

    if (comparisonRig) {
      comparisonMotion.elapsedSec = elapsed
      comparisonMotion.dt = dt
      comparisonMotion.gust = gust
      comparisonMotion.gazeYawRad = 0.16 + Math.sin(elapsed * 0.62) * 0.12
      comparisonMotion.activityPhase = elapsed * 2.0 + 1.1
      solveCharacterMotionZeroGC(comparisonRig, comparisonMotion)
    }
  }

  // Prime a few ticks so rest poses & spring bones settle immediately
  for (let i = 0; i < 6; i++) {
    update(1 / 60, 0.8 + i * (1 / 60))
  }

  const allNocturnals = [
    ...tracker.nocturnalMaterials,
    ...adapter.proceduralRig.nocturnalMaterials,
    ...(comparisonRig ? comparisonRig.nocturnalMaterials : []),
  ]

  return {
    spec: VRM_HERO_VERTICAL_SLICE_SPEC,
    group,
    namedNodes: {
      sandstonePlinthStage: stageGroup,
      vrmHeroSkinnedCharacter: adapter.root,
      proceduralComparisonHero: comparisonHolder,
    },
    nocturnalMaterials: allNocturnals,
    adapter,
    readyPromise: adapter.readyPromise,
    setShowcasePose,
    update,
    dispose: () => {
      adapter.dispose()
      comparisonRig?.dispose()
      disposeStudioTracker(tracker)
    },
  }
}

export interface BaHoaFourWayComparisonOptions {
  rawTrellisUrl?: string
  rawTrellisMToon?: boolean
  projectedTrellisUrl?: string
  sculptedBaseUrl?: string
  sharedUniforms?: GhibliShaderUniforms
  initialPose?: CharacterActivityPose
  initialTalkIntensity?: number
  loadGltf?: (url: string) => Promise<GLTF>
}

export interface BaHoaFourWayComparisonResult extends HeroObjectBuildResult {
  adapters: readonly VrmCharacterAdapter[]
  readyPromise: Promise<readonly VrmRenderMode[]>
  setShowcasePose: (pose: CharacterActivityPose, talkIntensity?: number) => void
  update: (dt: number, elapsed: number) => void
  dispose: () => void
}

/**
 * 4-way Na Hang sandstone courtyard lineup comparing:
 *   1. Old Procedural Red Dao Rig (`assembleCharacterInStudio`)
 *   2. Raw TRELLIS.2 PBR (`/vrm/ba_hoa_rigged.glb`, `upgradeSkinnedGlbToMToon: false`)
 *   3. Test #1 Projected + MToon (`/vrm/ba_hoa_projected_rigged.glb`, `upgradeSkinnedGlbToMToon: true`)
 *   4. Test #3 Blender Sculpted Base + MToon + Morphs (`/vrm/ba_hoa_sculpted_base.glb`, `upgradeSkinnedGlbToMToon: true`)
 */
export function createBaHoaFourWayComparisonShowcaseGroup(
  options?: BaHoaFourWayComparisonOptions,
): BaHoaFourWayComparisonResult {
  const sharedUniforms = options?.sharedUniforms
  const tracker = createStudioTracker(sharedUniforms)
  const group = new THREE.Group()
  group.name = 'ba_hoa_four_way_comparison'

  const stageGroup = new THREE.Group()
  stageGroup.name = 'sandstonePlinthStage'
  group.add(stageGroup)

  const cobbleMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.sandstoneCobble, 0.88)
  const limestoneMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.buffLimestone, 0.87)
  const mossMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.richMoss, 0.88)

  const deck = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.BoxGeometry(6.8, 0.16, 2.7)),
    cobbleMat,
  )
  deck.position.y = -0.08
  deck.receiveShadow = true
  stageGroup.add(deck)

  const topSlab = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.BoxGeometry(6.2, 0.024, 2.2)),
    limestoneMat,
  )
  topSlab.position.y = 0.002
  topSlab.receiveShadow = true
  stageGroup.add(topSlab)

  const curbGeo = trackStudioGeo(tracker, new THREE.DodecahedronGeometry(0.16, 1))
  for (let i = 0; i < 6; i++) {
    const stone = new THREE.Mesh(curbGeo, i % 2 === 0 ? mossMat : limestoneMat)
    stone.scale.set(1.2, 0.35, 0.9)
    stone.position.set(-2.9 + i * 1.16, 0.02, -1.16)
    stone.receiveShadow = true
    stageGroup.add(stone)
  }

  enforceStudioCharacterGouache(stageGroup, sharedUniforms)

  // Slot 1: Old Procedural Red Dao Rig
  const proceduralRig = assembleCharacterInStudio(RED_DAO_HERO_SPEC, {
    id: 'four_way_procedural',
    seed: 202,
    dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE,
    sharedUniforms,
  })
  proceduralRig.root.position.set(-2.34, 0.014, 0.04)
  proceduralRig.root.rotation.y = 0.12
  group.add(proceduralRig.root)

  // Slot 2: Raw TRELLIS.2 PBR
  const rawTrellisAdapter = createVrmCharacterAdapter({
    spec: RED_DAO_HERO_SPEC,
    buildOptions: {
      id: 'four_way_raw_trellis',
      seed: 303,
      dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE,
      sharedUniforms,
    },
    assetUrl: options?.rawTrellisUrl ?? '/vrm/ba_hoa_rigged.glb',
    materialOptions: {
      sharedUniforms,
      upgradeSkinnedGlbToMToon: options?.rawTrellisMToon ?? false,
    },
    expression: 'warm_smile',
    loadGltf: options?.loadGltf,
  })
  rawTrellisAdapter.root.position.set(-0.78, 0.014, 0.06)
  rawTrellisAdapter.root.rotation.y = 0.05
  group.add(rawTrellisAdapter.root)

  // Slot 3: Test #1 Projected + MToon
  const projectedAdapter = createVrmCharacterAdapter({
    spec: RED_DAO_HERO_SPEC,
    buildOptions: {
      id: 'four_way_projected_mtoon',
      seed: 404,
      dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE,
      sharedUniforms,
    },
    assetUrl: options?.projectedTrellisUrl ?? '/vrm/ba_hoa_projected_rigged.glb',
    materialOptions: { sharedUniforms, upgradeSkinnedGlbToMToon: true },
    expression: 'warm_smile',
    loadGltf: options?.loadGltf,
  })
  projectedAdapter.root.position.set(0.78, 0.014, 0.06)
  projectedAdapter.root.rotation.y = -0.05
  group.add(projectedAdapter.root)

  // Slot 4: Test #3 Sculpted Ghibli Base + MToon + Morphs
  const sculptedAdapter = createVrmCharacterAdapter({
    spec: RED_DAO_HERO_SPEC,
    buildOptions: {
      id: 'four_way_sculpted_mtoon',
      seed: 505,
      dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE,
      sharedUniforms,
    },
    assetUrl: options?.sculptedBaseUrl ?? '/vrm/ba_hoa_sculpted_base.glb',
    materialOptions: { sharedUniforms, upgradeSkinnedGlbToMToon: true },
    expression: 'cheerful',
    loadGltf: options?.loadGltf,
  })
  sculptedAdapter.root.position.set(2.34, 0.014, 0.04)
  sculptedAdapter.root.rotation.y = -0.12
  group.add(sculptedAdapter.root)

  const adapters = [rawTrellisAdapter, projectedAdapter, sculptedAdapter] as const
  let currentPose: CharacterActivityPose = options?.initialPose ?? 'waving'
  let currentTalk = clamp01(options?.initialTalkIntensity ?? 0.65)

  const motion: StudioMotionParams = {
    stridePhaseRad: 0.4,
    gaitBlend: currentPose === 'locomotion' ? 0.85 : 0,
    elapsedSec: 0,
    dt: 1 / 60,
    gust: 0.25,
    gazeYawRad: 0,
    gazePitchRad: -0.02,
    activityPose: currentPose,
    activityPhase: 0,
    talkIntensity: currentTalk,
  }

  const setShowcasePose = (pose: CharacterActivityPose, talkIntensity?: number): void => {
    currentPose = pose
    if (talkIntensity !== undefined) currentTalk = clamp01(talkIntensity)
  }

  const update = (rawDt: number, elapsed: number): void => {
    const dt = clamp(rawDt, 0, 0.05)
    const isWalking = currentPose === 'locomotion'
    motion.stridePhaseRad = isWalking ? (motion.stridePhaseRad + dt * 4.0) % TWO_PI : 0.4
    motion.gaitBlend = isWalking ? 0.85 : 0
    motion.elapsedSec = elapsed
    motion.dt = dt
    motion.activityPose = currentPose
    motion.activityPhase = elapsed * 2.1
    motion.talkIntensity = currentTalk

    solveCharacterMotionZeroGC(proceduralRig, motion)
    for (let i = 0; i < adapters.length; i++) {
      adapters[i].update(motion)
    }
  }

  for (let i = 0; i < 6; i++) {
    update(1 / 60, 0.9 + i * (1 / 60))
  }

  return {
    spec: {
      ...VRM_HERO_VERTICAL_SLICE_SPEC,
      objectId: 'ba_hoa_four_way_comparison',
      realWorldName: 'Bà Hoa 4-Way Comparison (Procedural | Raw TRELLIS.2 | Projected+MToon | Sculpted+MToon)',
      boundsM: [6.8, 2.55, 2.8],
    },
    group,
    namedNodes: {
      sandstonePlinthStage: stageGroup,
      proceduralComparisonHero: proceduralRig.root,
      rawTrellisHero: rawTrellisAdapter.root,
      projectedMtoonHero: projectedAdapter.root,
      sculptedBaseHero: sculptedAdapter.root,
    },
    nocturnalMaterials: [
      ...tracker.nocturnalMaterials,
      ...proceduralRig.nocturnalMaterials,
      ...rawTrellisAdapter.proceduralRig.nocturnalMaterials,
      ...projectedAdapter.proceduralRig.nocturnalMaterials,
      ...sculptedAdapter.proceduralRig.nocturnalMaterials,
    ],
    adapters,
    readyPromise: Promise.all(adapters.map((a) => a.readyPromise)),
    setShowcasePose,
    update,
    dispose: () => {
      proceduralRig.dispose()
      for (let i = 0; i < adapters.length; i++) {
        adapters[i].dispose()
      }
      disposeStudioTracker(tracker)
    },
  }
}
