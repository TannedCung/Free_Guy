/**
 * Na Hang Hydroelectric Dam & Tày Valley — Character Studio Villager Personas & Social Choreography Runtime
 * (`AgentAvatar3D.ts`).
 *
 * Consolidates all 31 Na Hang 7D+ villagers (8 core + 23 all-corner personas) and dynamic Django/FastAPI simulation agents onto
 * the unified Studio Ghibli **Character Studio** (`assembleCharacterInStudio` + `solveCharacterMotionZeroGC`
 * + `HeroPersonasCatalog`):
 *  - Arc-length C² centripetal Catmull-Rom routes with quadratic Bezier road-junction fillets,
 *    concentrated 100% (>= 85%) inside the 4 primary kinetic corridors of Na Hang.
 *  - Exact `+0.005m` walkable sole seating (`SHOE_SOLE_OFFSET_M`) with live longitudinal terrain slope
 *    (`groundSlopeRad` sampled `+0.40m / -0.40m` along heading), bilateral per-foot ground offsets
 *    (`footGroundOffsetYL`, `footGroundOffsetYR`), and smoothed angular yaw velocity (`turnRateRadPerSec`)
 *    for natural centripetal curve banking and uphill/bridge-ramp stride adaptation.
 *  - Bespoke per-villager motion signatures (`strideCadenceScale`, `postureWarmth`, level phin-tray
 *    upper-body stabilization, child skip/jog bursts with velocity-coupled 6-vane `pinwheelRotor`,
 *    and role-authentic station-pause `CharacterActivityPose` + gaze-scan choreography).
 *  - Zero-GC Proximity Social Interaction (`<= 2.6m` compatible-speed encounters, co-station pauses,
 *    and LLM `Agent` conversing/chatting action strings -> mutual eye-level `gazeYawRad`/`gazePitchRad`,
 *    `'waving'` / `'conversing'` gestures, and natural syllable `talkIntensity` jaw motion).
 */
import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import rawKineticCorridors from '@regions/na_hang/kinetic_corridors.json' with { type: 'json' }
import { KAZUO_OGA_PALETTE } from './contracts'
import {
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from './GhibliMaterials'
import {
  coalesceRigToSkinnedMeshes,
  collectCharacterJointRoots,
} from './GhibliMeshCoalescer'
import {
  disposeHydratedGlbClone,
  GHIBLI_KIT_BASE_URL,
  type SharedGlbAssetRegistry,
} from './SharedGlbAssetRegistry'
import {
  AAA_CAST_GLB_BY_PERSONA_ID,
  resolveAaaCastGlbFilenameForSpec,
  resolveAaaCastGlbUrlForSpec,
} from './AaaGlbRuntime'
import type { RenderQualityTier } from '../utils/renderQuality'
import {
  TWO_PI,
  type CharacterActivityPose,
  type GhibliAgeCharacter,
  type GhibliAttireStyle,
  type GhibliBrowArch,
  type GhibliEarringStyle,
  type GhibliEyeShape,
  type GhibliFacialExpression,
  type GhibliFacialHairStyle,
  type GhibliGlassesStyle,
  type GhibliHairStyle,
  type GhibliHeadgear,
  type GhibliHeldProp,
  type GhibliNoseProfile,
  type StudioCharacterRig,
  type StudioMotionParams,
} from './character_studio/CharacterStudioContracts'
import { assembleCharacterInStudio } from './character_studio/SkeletonRigStudio'
import { solveCharacterMotionZeroGC } from './character_studio/MotionEngine'
import {
  createVrmCharacterAdapter,
  type VrmCharacterAdapter,
} from './character_studio/VrmCharacterAdapter'
import {
  EXTENDED_SIMULATION_ARCHETYPES,
  HERO_PERSONAS_CATALOG,
  hashPersonaSeedFNV1a,
  resolveSimulationAgentStudioSpec,
  type HeroPersonaCatalogEntry,
  type HeroPersonaMotionSignature,
  type ResolvedSimulationAgentStudioSpec,
  type StationGazeScanPattern,
} from './character_studio/HeroPersonasCatalog'
import type { Agent } from '../api/simulations'

export {
  EXTENDED_SIMULATION_ARCHETYPES,
  HERO_PERSONAS_CATALOG,
  resolveSimulationAgentStudioSpec,
  type HeroPersonaCatalogEntry,
  type HeroPersonaMotionSignature,
  type ResolvedSimulationAgentStudioSpec,
  type StationGazeScanPattern,
}

export const SHOE_SOLE_OFFSET_M = 0.005
/** Readable Ghibli/Nintendo diorama scale — strictly shorter than 2.6m–3.2m doorways & boat cabins */
export const PERSONA_DIORAMA_SCALE = 1.38
/** Pairwise horizontal distance threshold (`m`) triggering neighbor gaze & greeting choreography */
export const SOCIAL_PROXIMITY_RADIUS_M = 2.6

export type CorridorFocalId =
  | 'town_cafe_promenade'
  | 'bridge_pier_waterfront'
  | 'dam_spillway_grid'
  | 'camping_meadow_overlook'

export interface PersonaCorridorDef {
  id: string
  name: string
  focalZone?: CorridorFocalId
  /** 2D horizontal diorama waypoints `[x, z]` in meters */
  points: readonly [number, number][]
  /** True when `points` already form a non-crossing closed loop; false for two-way street/bridge spines */
  closed?: boolean
  /** Corner-rounding fillet radius (`3.0m–5.0m`) at polyline junctions */
  filletRadiusM?: number
  /** Lane separation from road centerline (`m`) when turning an open road into a smooth two-way loop */
  laneOffsetM?: number
  defaultSpeedMps?: number
}

export interface PersonaWorldAccess {
  getWalkableHeight(x: number, z: number): number
  sampleGroundY?(x: number, z: number, refY?: number): number
  getPlayerPosition?(out: THREE.Vector3): boolean
  isPointWalkable?(x: number, z: number, radiusM?: number, refY?: number): boolean
  corridors?: PersonaCorridorDef[]
}

export type BadgeLodTier = 'near' | 'mid' | 'far'

// ============================================================================
// Consolidated 7D+ Individualized Studio Persona Schema (100% Backward-Compatible)
// ============================================================================
export type PersonaStature = 'short' | 'average' | 'tall'
export type PersonaBodyBuild = 'slender' | 'athletic' | 'stocky' | 'plump'

export interface PersonaFaceSpec {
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

export type PersonaHairStyle = GhibliHairStyle

export type PersonaHeadgear = GhibliHeadgear

export type PersonaAttireStyle = GhibliAttireStyle

export interface PersonaAttireSpec {
  style: PersonaAttireStyle
  primaryColor: string
  secondaryColor: string
  accentColor: string
  trouserColor: string
  shoeColor: string
}

export type PersonaHeldProp = GhibliHeldProp

export interface PersonaAppearance7D {
  /** 1. Stature */
  stature: PersonaStature
  heightM: number
  /** 2. Body build */
  bodyBuild: PersonaBodyBuild
  widthScale: number
  /** 3. Warm skin tone & expressive 3D Studio Ghibli face physiognomy */
  face: PersonaFaceSpec
  /** 4. Sculpted normal-softened 3D hairstyle */
  hairStyle: PersonaHairStyle
  hairColor: string
  /** 5. Regional / occupational 3D headgear */
  headgear: PersonaHeadgear
  headgearColor: string
  /** 6. Layered matte gouache vernacular/occupational attire */
  attire: PersonaAttireSpec
  /** 7. 3D held / worn daily-role prop */
  heldProp: PersonaHeldProp
}

export interface NaHangPersonaDef {
  id: string
  name: string
  shortName: string
  roleTitle: string
  corridorId: string
  focalZone: CorridorFocalId
  homeHub: string
  pronunciatio: string
  currently: string
  walkSpeedMps: number
  initialU: number
  /** Curated walkable `[x, z]` spine or closed loop inside one of the 4 primary focal corridors */
  routePoints: readonly [number, number][]
  routeClosed?: boolean
  laneOffsetM?: number
  /** Normalized arc-length stations `[0..1)` where the persona pauses for role-authentic choreography */
  pauseStations: readonly number[]
  appearance: PersonaAppearance7D
  /** Optional Studio biomechanical & social motion signature (inferred automatically if omitted) */
  motionSignature?: HeroPersonaMotionSignature
}

// ============================================================================
// 4 Primary Kinetic Corridors (100% >= 85% Motion Concentration)
// ============================================================================
export const DEFAULT_NA_HANG_CORRIDORS: PersonaCorridorDef[] = [
  {
    id: 'town_cafe_promenade',
    name: 'Đường Trần Nhật Duật & La Cà Quán Promenade',
    focalZone: 'town_cafe_promenade',
    points: [
      [-517.2, 291.0],
      [-568.3, 317.1],
      [-617.4, 341.6],
      [-670.2, 364.2],
      [-653.9, 432.6],
      [-623.6, 506.5],
      [-581.5, 529.9],
      [-526.2, 475.8],
    ],
    closed: false,
    filletRadiusM: 4.2,
    laneOffsetM: 1.5,
    defaultSpeedMps: 1.28,
  },
  {
    id: 'bridge_pier_waterfront',
    name: 'Cầu Sông Gâm, Bến Hào Nam & Bè Cá Waterfront',
    focalZone: 'bridge_pier_waterfront',
    points: [
      [-371.8, -188.8],
      [-364.0, -195.0],
      [-357.2, -200.7],
      [-345.0, -240.0],
      [-334.4, -265.9],
    ],
    closed: false,
    filletRadiusM: 3.8,
    laneOffsetM: 1.35,
    defaultSpeedMps: 1.32,
  },
  {
    id: 'dam_spillway_grid',
    name: 'Đỉnh Đập Thủy Điện, Cầu Tràn & Trạm 220kV',
    focalZone: 'dam_spillway_grid',
    points: [
      [265.0, 148.0],
      [205.0, 51.1],
      [125.8, -72.9],
      [58.9, -89.3],
      [9.5, -91.5],
      [-57.4, -118.8],
      [-110.0, -162.0],
    ],
    closed: false,
    filletRadiusM: 4.5,
    laneOffsetM: 1.6,
    defaultSpeedMps: 1.38,
  },
  {
    id: 'camping_meadow_overlook',
    name: 'Na Hang Camping & Sông Gâm Riverside Meadow',
    focalZone: 'camping_meadow_overlook',
    points: [
      [-617.2, 487.1],
      [-605.5, 497.5],
      [-611.8, 512.5],
      [-628.2, 505.2],
      [-627.4, 490.4],
    ],
    closed: true,
    filletRadiusM: 3.6,
    laneOffsetM: 0.0,
    defaultSpeedMps: 1.12,
  },
]

function catalogEntryToPersonaDef(entry: HeroPersonaCatalogEntry): NaHangPersonaDef {
  return {
    id: entry.id,
    name: entry.name,
    shortName: entry.shortName,
    roleTitle: entry.roleTitle,
    corridorId: entry.corridorId,
    focalZone: entry.focalZone,
    homeHub: entry.homeHub,
    pronunciatio: entry.pronunciatio,
    currently: entry.currently,
    walkSpeedMps: entry.walkSpeedMps,
    initialU: entry.initialU,
    routePoints: entry.routePoints,
    routeClosed: entry.routeClosed,
    laneOffsetM: entry.laneOffsetM,
    pauseStations: entry.pauseStations,
    appearance: entry.appearance,
    motionSignature: entry.motionSignature,
  }
}

// ============================================================================
// All 31 Na Hang 7D+ Studio Personas (`NA_HANG_PERSONAS` & `DEFAULT_NA_HANG_PERSONAS`)
// ============================================================================
export const NA_HANG_PERSONAS: readonly NaHangPersonaDef[] =
  HERO_PERSONAS_CATALOG.map(catalogEntryToPersonaDef)

export const DEFAULT_NA_HANG_PERSONAS: readonly NaHangPersonaDef[] = NA_HANG_PERSONAS

const DEFAULT_FALLBACK_MOTION_SIGNATURE: HeroPersonaMotionSignature = {
  strideCadenceScale: 1.0,
  postureWarmth: 0.8,
  stationPose: 'waving',
  secondaryStationPose: 'conversing',
  stationPauseDurationSec: 3.2,
  stationGazePitchRad: 0.0,
  stationGazeSweepRad: 0.26,
  gazeScanPattern: 'social_horizon',
  locomotionRunBlendBase: 0,
  skipBurstAmplitude: 0,
  trayStabilizeUpperBody: false,
  pinwheelVelocitySpinGain: 0,
}

function inferMotionSignatureForPersona(persona: NaHangPersonaDef): HeroPersonaMotionSignature {
  if (persona.motionSignature) return persona.motionSignature
  const prop = persona.appearance.heldProp
  const isChild =
    persona.appearance.face.ageCharacter === 'child' ||
    (persona.appearance.stature === 'short' && persona.appearance.heightM < 1.38)

  if (prop === 'dam_clipboard_gauge' || prop === 'hv_insulated_meter') {
    return {
      ...DEFAULT_FALLBACK_MOTION_SIGNATURE,
      strideCadenceScale: 1.06,
      postureWarmth: 0.6,
      stationPose: 'inspecting_clipboard',
      secondaryStationPose: 'inspecting_clipboard',
      stationGazePitchRad: -0.1,
      gazeScanPattern:
        prop === 'hv_insulated_meter' ? 'hv_busbar_and_meter' : 'dam_gates_and_gauge',
    }
  }
  if (prop === 'phin_coffee_tray') {
    return {
      ...DEFAULT_FALLBACK_MOTION_SIGNATURE,
      strideCadenceScale: 0.97,
      postureWarmth: 0.9,
      stationPose: 'serving_phin_coffee',
      secondaryStationPose: 'serving_phin_coffee',
      gazeScanPattern: 'cafe_terrace_offer',
      trayStabilizeUpperBody: true,
    }
  }
  if (prop === 'bamboo_fish_trap') {
    return {
      ...DEFAULT_FALLBACK_MOTION_SIGNATURE,
      strideCadenceScale: 0.89,
      stationPose: 'fishing_trap',
      secondaryStationPose: 'fishing_trap',
      stationGazePitchRad: 0.15,
      gazeScanPattern: 'pier_water_and_trap',
    }
  }
  if (prop === 'bamboo_fishing_rod') {
    return {
      ...DEFAULT_FALLBACK_MOTION_SIGNATURE,
      strideCadenceScale: 0.91,
      postureWarmth: 0.82,
      stationPose: 'fishing_rod_cast',
      secondaryStationPose: 'fishing_rod_cast',
      stationPauseDurationSec: 4.3,
      stationGazePitchRad: 0.08,
      stationGazeSweepRad: 0.24,
      gazeScanPattern: 'waterward_bobber_gaze',
    }
  }
  if (prop === 'plein_air_sketchbook') {
    return {
      ...DEFAULT_FALLBACK_MOTION_SIGNATURE,
      strideCadenceScale: 0.92,
      stationPose: 'sketching_easel',
      secondaryStationPose: 'sketching_easel',
      stationGazePitchRad: -0.06,
      gazeScanPattern: 'vista_and_sketchpad',
    }
  }
  if (prop === 'school_satchel_pinwheel' || isChild) {
    return {
      ...DEFAULT_FALLBACK_MOTION_SIGNATURE,
      strideCadenceScale: 1.32,
      postureWarmth: 0.95,
      stationGazePitchRad: -0.08,
      gazeScanPattern: 'child_curious_upward',
      locomotionRunBlendBase: 0.14,
      skipBurstAmplitude: 0.24,
      pinwheelVelocitySpinGain: 4.4,
    }
  }
  if (prop === 'dan_tinh_lute') {
    return {
      ...DEFAULT_FALLBACK_MOTION_SIGNATURE,
      stationPose: 'playing_dan_tinh',
      secondaryStationPose: 'waving',
    }
  }
  if (prop === 'bamboo_flute_sao') {
    return {
      ...DEFAULT_FALLBACK_MOTION_SIGNATURE,
      stationPose: 'playing_flute',
      secondaryStationPose: 'waving',
    }
  }
  return DEFAULT_FALLBACK_MOTION_SIGNATURE
}

/**
 * Dynamic Studio mapper for external `Agent[]` from `src/api/simulations` (Django Reverie & FastAPI).
 * Preserves live simulation IDs, names, emoji `pronunciatio`, and `currently` descriptions while
 * deterministically resolving rich 7D+ Studio Ghibli appearances, cultural garments, and motion signatures.
 */
export function resolvePersonasFromAgents(
  externalAgents?: readonly Agent[] | null,
  corridors?: readonly PersonaCorridorDef[],
): NaHangPersonaDef[] {
  const activeCorridors = corridors && corridors.length > 0 ? corridors : DEFAULT_NA_HANG_CORRIDORS

  const bindCorridorOverride = (base: NaHangPersonaDef, idx: number): NaHangPersonaDef => {
    if (!corridors || corridors.length === 0) return base
    const matched =
      corridors.find((c) => c.id === base.corridorId || c.focalZone === base.focalZone) ??
      corridors[idx % corridors.length]
    if (!matched || matched.points.length < 2) return base
    return {
      ...base,
      corridorId: matched.id,
      routePoints: matched.points,
      routeClosed: matched.closed,
      laneOffsetM: matched.laneOffsetM ?? base.laneOffsetM,
    }
  }

  if (!externalAgents || externalAgents.length === 0) {
    return NA_HANG_PERSONAS.map((p, idx) => bindCorridorOverride(p, idx))
  }

  return externalAgents.map((agent, index) => {
    const resolved = resolveSimulationAgentStudioSpec(agent, index)
    const h = hashPersonaSeedFNV1a(`${agent.id || agent.name}:${index}`)
    const shortName =
      agent.first_name && agent.first_name.trim().length > 0
        ? agent.first_name.trim()
        : (agent.name || '').trim().split(/\s+/).slice(-2).join(' ')

    const assignedCorridor = activeCorridors[index % activeCorridors.length]
    const useCustomCorridor = Boolean(
      corridors && corridors.length > 0 && assignedCorridor && assignedCorridor.points.length >= 2,
    )

    const basePersona: NaHangPersonaDef = {
      id: agent.id || `${resolved.archetypeId}_${index}`,
      name: agent.name || resolved.roleTitle,
      shortName: shortName || agent.name || 'Villager',
      roleTitle: resolved.roleTitle,
      corridorId: useCustomCorridor ? assignedCorridor.id : resolved.corridorId,
      focalZone: (useCustomCorridor && assignedCorridor.focalZone) || resolved.focalZone,
      homeHub: resolved.homeHub,
      pronunciatio: resolved.pronunciatio,
      currently:
        agent.currently && agent.currently.trim().length > 0
          ? agent.currently.trim()
          : `Exploring ${resolved.homeHub}`,
      walkSpeedMps: resolved.walkSpeedMps,
      initialU: ((h % 97) / 97 + index * 0.137) % 1.0,
      routePoints: useCustomCorridor ? assignedCorridor.points : resolved.routePoints,
      routeClosed: useCustomCorridor ? assignedCorridor.closed : resolved.routeClosed,
      laneOffsetM: useCustomCorridor
        ? (assignedCorridor.laneOffsetM ?? resolved.laneOffsetM)
        : resolved.laneOffsetM,
      pauseStations: resolved.pauseStations,
      appearance: resolved.spec,
      motionSignature: resolved.motionSignature,
    }

    return useCustomCorridor ? basePersona : bindCorridorOverride(basePersona, index)
  })
}

// ============================================================================
// Pre-Parsed Social Action Keyword Classifier (Called ONLY at Spawn / Sync — 0 Per-Frame GC!)
// ============================================================================
interface ParsedSocialActionFlags {
  isConversing: boolean
  isWaving: boolean
}

function classifySocialActionText(currently: string, pronunciatio: string): ParsedSocialActionFlags {
  const hay = `${currently} ${pronunciatio}`.toLowerCase()
  const isWaving =
    hay.includes('waving') ||
    hay.includes('wave ') ||
    hay.includes('greet') ||
    hay.includes('welcom') ||
    hay.includes('vẫy tay') ||
    hay.includes('chào') ||
    pronunciatio.includes('👋')
  const isConversing =
    hay.includes('convers') ||
    hay.includes('chat') ||
    hay.includes('talk') ||
    hay.includes('discuss') ||
    hay.includes('speaking') ||
    hay.includes('sharing stories') ||
    hay.includes('trò chuyện') ||
    hay.includes('nói chuyện') ||
    hay.includes('tâm sự') ||
    hay.includes('hỏi thăm') ||
    hay.includes('kể chuyện') ||
    pronunciatio.includes('💬') ||
    pronunciatio.includes('🗣️')
  return { isConversing, isWaving }
}

// ============================================================================
// GPU Resource Registry & Studio Character Builder (`assembleCharacterInStudio`)
// ============================================================================
export interface PersonaResourceRegistry {
  geometries: Set<THREE.BufferGeometry>
  materials: Map<string, THREE.MeshStandardMaterial>
  spriteMaterials: Set<THREE.SpriteMaterial>
  basicMaterials: Set<THREE.Material>
  badgeTextures: Map<string, THREE.CanvasTexture>
  childDisposers?: Array<() => void>
  hydratedGlbClones?: THREE.Object3D[]
  sharedUniforms?: GhibliShaderUniforms
}

export function createPersonaResourceRegistry(
  sharedUniforms?: GhibliShaderUniforms,
): PersonaResourceRegistry {
  return {
    geometries: new Set(),
    materials: new Map(),
    spriteMaterials: new Set(),
    basicMaterials: new Set(),
    badgeTextures: new Map(),
    childDisposers: [],
    hydratedGlbClones: [],
    sharedUniforms,
  }
}

export function disposePersonaResourceRegistry(reg: PersonaResourceRegistry): void {
  if (reg.hydratedGlbClones) {
    for (let i = 0; i < reg.hydratedGlbClones.length; i++) {
      disposeHydratedGlbClone(reg.hydratedGlbClones[i])
    }
    reg.hydratedGlbClones.length = 0
  }
  if (reg.childDisposers) {
    for (let i = 0; i < reg.childDisposers.length; i++) {
      reg.childDisposers[i]()
    }
    reg.childDisposers.length = 0
  }
  for (const geo of reg.geometries) geo.dispose()
  reg.geometries.clear()
  for (const mat of reg.materials.values()) mat.dispose()
  reg.materials.clear()
  for (const sm of reg.spriteMaterials) sm.dispose()
  reg.spriteMaterials.clear()
  for (const bm of reg.basicMaterials) bm.dispose()
  reg.basicMaterials.clear()
  for (const tex of reg.badgeTextures.values()) tex.dispose()
  reg.badgeTextures.clear()
}

function trackGeo<T extends THREE.BufferGeometry>(reg: PersonaResourceRegistry, geo: T): T {
  reg.geometries.add(geo)
  return geo
}

export interface BuiltPersonaRig {
  characterRig: StudioCharacterRig
  studioRig: StudioCharacterRig
  root: THREE.Group
  bodyGroup: THREE.Group
  headPivot: THREE.Group
  legL: THREE.Group
  legR: THREE.Group
  armL: THREE.Group
  armR: THREE.Group
  propPivot: THREE.Group
  pinwheelRotor: THREE.Object3D | null
  restArmRPitchRad: number
  restArmRRollRad: number
  scaledHeightM: number
}

/**
 * Builds a full 32-joint Studio Ghibli / Tày–Dao 3D villager through `assembleCharacterInStudio`.
 * Rest-pose shoe/slipper soles sit flush at `y = 0.000m` inside `bodyGroup`, so setting
 * `root.position.y = getWalkableHeight(x, z) + 0.005` seats soles 100% flush (`+0.005m`).
 */
export function buildPersonaRig3D(
  persona: NaHangPersonaDef,
  reg: PersonaResourceRegistry,
  seedOverride?: number,
): BuiltPersonaRig {
  const seed = seedOverride ?? (hashPersonaSeedFNV1a(persona.id) % 10000) + 17
  const motionSig = inferMotionSignatureForPersona(persona)
  const studioRig = assembleCharacterInStudio(persona.appearance, {
    id: persona.id,
    seed,
    dioramaScale: PERSONA_DIORAMA_SCALE,
    wearSilverEarrings: persona.appearance.face.earrings === 'silver_hoop',
    sharedUniforms: reg.sharedUniforms,
    activityPose: motionSig.trayStabilizeUpperBody ? 'serving_phin_coffee' : 'locomotion',
  })
  studioRig.root.name = `persona_${persona.id}`
  studioRig.root.userData.agentId = persona.id
  if (!reg.childDisposers) reg.childDisposers = []
  reg.childDisposers.push(studioRig.dispose)

  return {
    characterRig: studioRig,
    studioRig,
    root: studioRig.root,
    bodyGroup: studioRig.bodyGroup,
    headPivot: studioRig.headPivot,
    legL: studioRig.legL,
    legR: studioRig.legR,
    armL: studioRig.armL,
    armR: studioRig.armR,
    propPivot: studioRig.propPivot,
    pinwheelRotor: studioRig.pinwheelRotor,
    restArmRPitchRad: studioRig.restArmRPitchRad,
    restArmRRollRad: studioRig.restArmRRollRad,
    scaledHeightM: studioRig.scaledHeightM,
  }
}

// ============================================================================
// 3-Tier Distance LOD Name / Activity Sprite Badge ('near' | 'mid' | 'far')
// ============================================================================
function getOrCreateBadgeTexture(
  reg: PersonaResourceRegistry,
  persona: NaHangPersonaDef,
  tier: BadgeLodTier,
  pronunciatio: string,
  activity: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const shortAct = activity.length > 34 ? `${activity.slice(0, 32)}…` : activity
  const cacheKey = `${persona.id}|${tier}|${pronunciatio}|${tier === 'near' ? shortAct : ''}`
  const hit = reg.badgeTextures.get(cacheKey)
  if (hit) return hit

  const canvas = document.createElement('canvas')
  canvas.width = tier === 'near' ? 512 : tier === 'mid' ? 288 : 96
  canvas.height = tier === 'near' ? 108 : tier === 'mid' ? 68 : 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const w = canvas.width
  const h = canvas.height
  const r = h * 0.44
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(34, 44, 54, 0.84)'
  ctx.strokeStyle = 'rgba(239, 232, 216, 0.72)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(4, 4, w - 8, h - 8, r)
  ctx.fill()
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (tier === 'far') {
    ctx.font = '32px sans-serif'
    ctx.fillStyle = '#fffaf0'
    ctx.fillText(pronunciatio, w * 0.5, h * 0.52)
  } else if (tier === 'mid') {
    ctx.font = '600 26px system-ui, sans-serif'
    ctx.fillStyle = '#fffaf0'
    ctx.fillText(`${pronunciatio} ${persona.shortName}`, w * 0.5, h * 0.52)
  } else {
    ctx.font = '700 26px system-ui, sans-serif'
    ctx.fillStyle = '#fffaf0'
    ctx.fillText(`${pronunciatio} ${persona.name}`, w * 0.5, h * 0.36)
    ctx.font = '500 19px system-ui, sans-serif'
    ctx.fillStyle = '#dfd8c8'
    ctx.fillText(shortAct, w * 0.5, h * 0.71)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  reg.badgeTextures.set(cacheKey, tex)
  return tex
}

// ============================================================================
// Module-Scope Zero-GC Scratch Registers & Math Primitives
// ============================================================================
const _tmpCurvePos = new THREE.Vector3()
const _tmpTanA = new THREE.Vector3()
const _tmpTanB = new THREE.Vector3()
const _tmpTan = new THREE.Vector3()
const _tmpCamPos = new THREE.Vector3()
const _tmpPickProj = new THREE.Vector3()
const _tmpPlayerPos = new THREE.Vector3()

/** Distance (`m`) within which walking villagers sidestep or politely yield & wave to the player */
export const PLAYER_AVOIDANCE_RADIUS_M = 2.4
/** Lateral avoidance offset (`±0.95m`) around the player capsule along walkable corridors */
export const PLAYER_LATERAL_AVOID_OFFSET_M = 0.95

const _motionParams: StudioMotionParams = {
  stridePhaseRad: 0,
  gaitBlend: 0,
  elapsedSec: 0,
  dt: 0,
  gust: 0,
  pauseGesturePhase: 0,
  gazeYawRad: 0,
  gazePitchRad: 0,
  speedMps: 0,
  runBlend: 0,
  turnRateRadPerSec: 0,
  groundSlopeRad: 0,
  footGroundOffsetYL: 0,
  footGroundOffsetYR: 0,
  activityPose: 'locomotion',
  activityPhase: 0,
  talkIntensity: 0,
}

function clampScalar(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  if (dt <= 0) return current
  const alpha = 1.0 - Math.exp(-stiffness * dt)
  return current + (target - current) * alpha
}

function shortestAngleDiffRad(fromRad: number, toRad: number): number {
  return Math.atan2(Math.sin(toRad - fromRad), Math.cos(toRad - fromRad))
}

function expDampAngle(currentRad: number, targetRad: number, stiffness: number, dt: number): number {
  if (dt <= 0) return currentRad
  const diff = shortestAngleDiffRad(currentRad, targetRad)
  const alpha = 1.0 - Math.exp(-stiffness * dt)
  return currentRad + diff * alpha
}

/** Quadratic Bezier corner filleting (3m–5m) around polyline junctions so agents never snap 90° */
export function filletPolylineCornersXZ(
  pts: readonly [number, number][],
  filletRadiusM = 4.0,
  closed = false,
): [number, number][] {
  const n = pts.length
  if (n < 3) return pts.map((p) => [p[0], p[1]])
  const out: [number, number][] = []

  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      out.push([pts[i][0], pts[i][1]])
      continue
    }
    const prev = pts[(i - 1 + n) % n]
    const curr = pts[i]
    const next = pts[(i + 1) % n]
    const vax = prev[0] - curr[0]
    const vaz = prev[1] - curr[1]
    const vbx = next[0] - curr[0]
    const vbz = next[1] - curr[1]
    const lenA = Math.hypot(vax, vaz)
    const lenB = Math.hypot(vbx, vbz)
    if (lenA < 0.5 || lenB < 0.5) {
      out.push([curr[0], curr[1]])
      continue
    }
    const r = Math.min(filletRadiusM, lenA * 0.36, lenB * 0.36)
    const pStartX = curr[0] + (vax / lenA) * r
    const pStartZ = curr[1] + (vaz / lenA) * r
    const pEndX = curr[0] + (vbx / lenB) * r
    const pEndZ = curr[1] + (vbz / lenB) * r

    for (let s = 0; s <= 3; s++) {
      const t = s / 3
      const omt = 1 - t
      const qx = omt * omt * pStartX + 2 * omt * t * curr[0] + t * t * pEndX
      const qz = omt * omt * pStartZ + 2 * omt * t * curr[1] + t * t * pEndZ
      out.push([qx, qz])
    }
  }
  return out
}

/**
 * Converts an open street/bridge/crest promenade spine into a closed two-way sidewalk loop
 * with smooth semicircular end turnarounds so `CatmullRomCurve3(..., true, 'centripetal')`
 * stays 100% on the graded road/deck surface and never cuts chords across water or gorges.
 */
function buildClosedCentripetalRouteCurve(
  rawPoints: readonly [number, number][],
  world: PersonaWorldAccess,
  closed = false,
  laneOffsetM = 1.4,
  filletRadiusM = 4.0,
): { curve: THREE.CatmullRomCurve3; totalLengthM: number } {
  const filleted = filletPolylineCornersXZ(rawPoints, filletRadiusM, closed)
  let loopXZ: [number, number][] = []

  if (closed || laneOffsetM <= 0.05 || filleted.length < 2) {
    loopXZ = filleted
  } else {
    const m = filleted.length
    const normals: [number, number][] = []
    for (let i = 0; i < m; i++) {
      const a = filleted[Math.max(0, i - 1)]
      const b = filleted[Math.min(m - 1, i + 1)]
      const dx = b[0] - a[0]
      const dz = b[1] - a[1]
      const len = Math.hypot(dx, dz) || 1
      normals.push([-dz / len, dx / len])
    }
    for (let i = 0; i < m; i++) {
      loopXZ.push([
        filleted[i][0] + normals[i][0] * laneOffsetM,
        filleted[i][1] + normals[i][1] * laneOffsetM,
      ])
    }
    // Smooth semicircular turnaround bulb at end
    const endP = filleted[m - 1]
    const prevP = filleted[m - 2]
    const edx = (endP[0] - prevP[0]) / (Math.hypot(endP[0] - prevP[0], endP[1] - prevP[1]) || 1)
    const edz = (endP[1] - prevP[1]) / (Math.hypot(endP[0] - prevP[0], endP[1] - prevP[1]) || 1)
    const endN = normals[m - 1]
    for (const ang of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
      const c = Math.cos(ang)
      const s = Math.sin(ang)
      loopXZ.push([
        endP[0] + endN[0] * laneOffsetM * c + edx * laneOffsetM * s,
        endP[1] + endN[1] * laneOffsetM * c + edz * laneOffsetM * s,
      ])
    }
    for (let i = m - 1; i >= 0; i--) {
      loopXZ.push([
        filleted[i][0] - normals[i][0] * laneOffsetM,
        filleted[i][1] - normals[i][1] * laneOffsetM,
      ])
    }
    // Smooth semicircular turnaround bulb at start
    const startP = filleted[0]
    const nextP = filleted[1]
    const sdx = (startP[0] - nextP[0]) / (Math.hypot(startP[0] - nextP[0], startP[1] - nextP[1]) || 1)
    const sdz = (startP[1] - nextP[1]) / (Math.hypot(startP[0] - nextP[0], startP[1] - nextP[1]) || 1)
    const startN = normals[0]
    for (const ang of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
      const c = -Math.cos(ang)
      const s = Math.sin(ang)
      loopXZ.push([
        startP[0] + startN[0] * laneOffsetM * c + sdx * laneOffsetM * s,
        startP[1] + startN[1] * laneOffsetM * c + sdz * laneOffsetM * s,
      ])
    }
  }

  // Deduplicate near-coincident consecutive control points so centripetal parameterization stays well-conditioned
  const sampleRouteY = (x: number, z: number): number =>
    world.sampleGroundY ? world.sampleGroundY(x, z) : world.getWalkableHeight(x, z)
  const clean3D: THREE.Vector3[] = []
  for (let i = 0; i < loopXZ.length; i++) {
    const x = loopXZ[i][0]
    const z = loopXZ[i][1]
    if (clean3D.length > 0) {
      const prev = clean3D[clean3D.length - 1]
      if (Math.hypot(x - prev.x, z - prev.z) < 0.35) continue
    }
    clean3D.push(new THREE.Vector3(x, sampleRouteY(x, z), z))
  }
  if (clean3D.length > 2) {
    const first = clean3D[0]
    const last = clean3D[clean3D.length - 1]
    if (Math.hypot(first.x - last.x, first.z - last.z) < 0.35) clean3D.pop()
  }

  const curve = new THREE.CatmullRomCurve3(clean3D, true, 'centripetal', 0.5)
  curve.arcLengthDivisions = 240
  curve.updateArcLengths()
  const totalLengthM = Math.max(8.0, curve.getLength())
  return { curve, totalLengthM }
}

/** Zero-GC arc-length tangent evaluation (`Curve.getTangentAt` allocates internally in Three.js) */
function sampleCurveTangentZeroGC(
  curve: THREE.CatmullRomCurve3,
  u: number,
  outTan: THREE.Vector3,
): THREE.Vector3 {
  const eps = 0.0015
  const u1 = (((u - eps) % 1) + 1) % 1
  const u2 = (((u + eps) % 1) + 1) % 1
  curve.getPointAt(u1, _tmpTanA)
  curve.getPointAt(u2, _tmpTanB)
  outTan.subVectors(_tmpTanB, _tmpTanA)
  const horiz = Math.hypot(outTan.x, outTan.z)
  if (horiz > 1e-6) {
    outTan.x /= horiz
    outTan.z /= horiz
  } else {
    outTan.set(0, 0, 1)
  }
  return outTan
}

export interface AgentAvatarInstance {
  readonly id: string
  readonly persona: NaHangPersonaDef
  readonly motionSignature: HeroPersonaMotionSignature
  readonly characterRig: StudioCharacterRig
  readonly vrmAdapter?: VrmCharacterAdapter | null
  readonly root: THREE.Group
  readonly bodyGroup: THREE.Group
  readonly headPivot: THREE.Group
  readonly legL: THREE.Group
  readonly legR: THREE.Group
  readonly armL: THREE.Group
  readonly armR: THREE.Group
  readonly propPivot: THREE.Group
  readonly pinwheelRotor: THREE.Object3D | null
  readonly badge: THREE.Sprite
  readonly badgeMaterial: THREE.SpriteMaterial
  readonly selectionRing: THREE.Mesh
  readonly curve: THREE.CatmullRomCurve3
  readonly curveLengthM: number
  readonly position: THREE.Vector3
  readonly scaledHeightM: number
  readonly restArmRPitchRad: number
  readonly restArmRRollRad: number
  uStation: number
  headingYawRad: number
  targetYawRad: number
  turnRateRadPerSec: number
  groundSlopeRad: number
  footGroundOffsetYL: number
  footGroundOffsetYR: number
  gazeYawRad: number
  gazePitchRad: number
  gaitBlend: number
  runBlend: number
  liveSpeedMps: number
  stridePhaseRad: number
  pauseCooldownSec: number
  pauseRemainingSec: number
  stationVisitCount: number
  activePose: CharacterActivityPose
  talkIntensity: number
  socialPartnerId: string | null
  socialPartnerIdx: number
  socialPartnerDistM: number
  socialBlend: number
  socialEncounterSec: number
  socialPauseRemainingSec: number
  socialPauseCooldownSec: number
  isActionConversing: boolean
  isActionWaving: boolean
  lateralAvoidOffsetM: number
  playerYieldBlend: number
  playerGreetingRemSec: number
  badgeTier: BadgeLodTier
  badgeDirty: boolean
  accumIkDt: number
  shadowActive: boolean
  pronunciatio: string
  currentActivity: string
}

export interface CreateNaHangAgentAvatarsOptions {
  world: PersonaWorldAccess
  sampleGroundY?: (x: number, z: number, refY?: number) => number
  getPlayerPosition?: (out: THREE.Vector3) => boolean
  externalAgents?: readonly Agent[] | null
  sharedUniforms?: GhibliShaderUniforms
  glbRegistry?: SharedGlbAssetRegistry
  qualityTier?: RenderQualityTier
  isCaptureMode?: boolean
  /** Strictly false by default (`0` debug route lines visible by default) */
  showDebugRoutes?: boolean
  /** Opt-in VRM 1.0 / rigged `.glb` URL for hero vertical-slice upgrade (falls back safely to procedural rig). */
  vrmHeroAssetUrl?: string | null
  /** Optional ordered fallback VRM URLs when `vrmHeroAssetUrl` fails. */
  vrmHeroFallbackUrls?: readonly string[]
  /** Persona ID receiving the opt-in VRM upgrade (defaults to first spawned persona when `vrmHeroAssetUrl` is set). */
  vrmHeroPersonaId?: string | null
  /** Optional custom GLTF loader hook for unit testing VRM hydration without network I/O. */
  vrmLoadGltf?: (url: string) => Promise<GLTF>
  /**
   * Auto-upgrade all 16 Na Hang hero & cultural archetype personas to their skinned AAA `.glb`
   * assets under `${aaaCastBaseUrl}/<slug>.glb` via `VrmCharacterAdapter` (default: enabled in
   * real browsers, disabled in jsdom unless explicitly set true).
   */
  enableAaaCastGlbs?: boolean
  /** Base URL serving deployed AAA cast GLBs (defaults to `GHIBLI_KIT_BASE_URL`). */
  aaaCastBaseUrl?: string
}

export {
  AAA_CAST_GLB_BY_PERSONA_ID,
  resolveAaaCastGlbFilenameForSpec,
  resolveAaaCastGlbUrlForSpec,
}

export function resolveAaaCastGlbUrl(
  personaId: string,
  baseUrl: string = GHIBLI_KIT_BASE_URL
): string | null {
  const filename = AAA_CAST_GLB_BY_PERSONA_ID[personaId]
  if (!filename) return null
  return `${baseUrl.replace(/\/+$/, '')}/${filename}`
}

export interface NaHangAgentAvatarsHandle {
  readonly group: THREE.Group
  readonly avatars: readonly AgentAvatarInstance[]
  readonly rigs: readonly AgentAvatarInstance[]
  update(
    dtSec: number,
    camera?: THREE.Camera | null,
    selectedId?: string | null,
    windStrength?: number,
  ): void
  update(
    dtSec: number,
    elapsedSec: number,
    camera?: THREE.Camera | null,
    selectedId?: string | null,
    windStrength?: number,
  ): void
  /** Advances avatar corridor kinematics, grounding & social proximity with zero 32-joint rig/badge/shadow work */
  updateKinematicsOnly(dtSec: number, elapsedSec: number): void
  syncExternalAgents(agents: readonly Agent[]): void
  getAvatarById(id: string): AgentAvatarInstance | undefined
  getFollowTarget(id: string, outPosition: THREE.Vector3, outLookAt?: THREE.Vector3): boolean
  pickAvatarAtNDC(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist?: number,
  ): AgentAvatarInstance | null
  /** Triggers a warm neighborhood turn, smile & `'waving'` greeting on the closest villager within `radiusM` (`4.5m` default) */
  triggerGreetingNear(x: number, z: number, radiusM?: number): boolean
  setQualityTier?(tier: RenderQualityTier): void
  setHiddenAvatarId(id: string | null): void
  setDebugRoutesVisible(visible: boolean): void
  dispose(): void
}

let _scanGazeYaw = 0
let _scanGazePitch = 0

function evaluateStationGazeScanZeroGC(
  sig: HeroPersonaMotionSignature,
  elapsedSec: number,
  avatarIndex: number,
): void {
  const phase = elapsedSec + avatarIndex * 1.37
  switch (sig.gazeScanPattern) {
    case 'dam_gates_and_gauge': {
      // Kỹ sư Minh alternates between checking clipboard piezometer log (+0.15) & glancing UP at dam gates (-0.16)
      const lookUpGate = clamp01(Math.sin(phase * 1.21) * 1.15 + 0.25)
      _scanGazePitch = 0.15 * (1.0 - lookUpGate) + -0.16 * lookUpGate
      _scanGazeYaw = Math.sin(phase * 0.85) * sig.stationGazeSweepRad * (0.35 + 0.65 * lookUpGate)
      break
    }
    case 'hv_busbar_and_meter': {
      // Anh Tuấn alternates between overhead 220kV busbar insulators (-0.18) & digital multimeter (+0.13)
      const lookOverhead = clamp01(Math.sin(phase * 1.08 + 0.6) * 1.2 + 0.2)
      _scanGazePitch = 0.13 * (1.0 - lookOverhead) + -0.18 * lookOverhead
      _scanGazeYaw = Math.cos(phase * 0.78) * sig.stationGazeSweepRad
      break
    }
    case 'vista_and_sketchpad': {
      // Cô Mai alternates between distant Na Hang limestone mountain vista (-0.12) & gouache watercolor pad (+0.16)
      const observeMountain = clamp01(Math.sin(phase * 1.05) * 1.25 + 0.15)
      _scanGazePitch = 0.16 * (1.0 - observeMountain) + -0.12 * observeMountain
      _scanGazeYaw = Math.sin(phase * 0.62) * sig.stationGazeSweepRad * (0.4 + 0.6 * observeMountain)
      break
    }
    case 'pier_water_and_trap': {
      // Ông Páo inspects lifted bamboo fish trap (+0.16) & glances across Bè Cá cove (+0.02)
      const inspectTrap = (Math.sin(phase * 1.35) + 1.0) * 0.5
      _scanGazePitch = 0.02 + 0.15 * inspectTrap
      _scanGazeYaw = Math.sin(phase * 0.72) * sig.stationGazeSweepRad
      break
    }
    case 'waterward_bobber_gaze': {
      // Bamboo-rod angler serenely tracks bobber on water (+0.04..+0.11) & scans calm cove horizon
      const trackBobber = (Math.sin(phase * 0.68) + 1.0) * 0.5
      _scanGazePitch = 0.04 + 0.07 * trackBobber
      _scanGazeYaw = Math.sin(phase * 0.52) * sig.stationGazeSweepRad
      break
    }
    case 'cafe_terrace_offer': {
      // Chị Hương scans warmly across La Cà Quán lakeview terrace tables
      _scanGazePitch = sig.stationGazePitchRad + Math.sin(phase * 0.9) * 0.035
      _scanGazeYaw = Math.sin(phase * 0.85) * sig.stationGazeSweepRad
      break
    }
    case 'child_curious_upward': {
      // Bé Hà looks up curiously at spinning pinwheel vanes, egrets & bridge towers
      _scanGazePitch = sig.stationGazePitchRad + Math.sin(phase * 1.45) * 0.06
      _scanGazeYaw = Math.sin(phase * 1.3) * sig.stationGazeSweepRad
      break
    }
    case 'social_horizon':
    default: {
      _scanGazePitch = sig.stationGazePitchRad + Math.cos(phase * 0.8) * 0.035
      _scanGazeYaw = Math.sin(phase * 1.05) * sig.stationGazeSweepRad
      break
    }
  }
}

function canAvatarStepLateralZeroGC(
  offM: number,
  curveX: number,
  curveZ: number,
  splRx: number,
  splRz: number,
  prevGroundY: number,
  playerX: number,
  playerZ: number,
  sampleGroundY: (x: number, z: number, refY?: number) => number,
  isPointWalkable?: (x: number, z: number, radiusM?: number, refY?: number) => boolean,
): boolean {
  const cx = curveX + splRx * offM
  const cz = curveZ + splRz * offM
  const cy = sampleGroundY(cx, cz, prevGroundY)
  if (Math.abs(cy - prevGroundY) > 0.55) return false
  if (isPointWalkable && !isPointWalkable(cx, cz, 0.38, prevGroundY)) {
    return false
  }
  if (Math.hypot(cx - playerX, cz - playerZ) < 0.9) return false
  return true
}

export function createNaHangAgentAvatars(
  world: PersonaWorldAccess,
  options?: Omit<CreateNaHangAgentAvatarsOptions, 'world'>,
): NaHangAgentAvatarsHandle
export function createNaHangAgentAvatars(
  options: CreateNaHangAgentAvatarsOptions,
): NaHangAgentAvatarsHandle
export function createNaHangAgentAvatars(
  worldOrOptions: PersonaWorldAccess | CreateNaHangAgentAvatarsOptions,
  maybeOptions?: Omit<CreateNaHangAgentAvatarsOptions, 'world'>,
): NaHangAgentAvatarsHandle {
  const opts: CreateNaHangAgentAvatarsOptions =
    'getWalkableHeight' in worldOrOptions
      ? { world: worldOrOptions, ...maybeOptions }
      : worldOrOptions
  const { world } = opts

  const sampleGroundY = (x: number, z: number, refY?: number): number => {
    if (opts.sampleGroundY) return opts.sampleGroundY(x, z, refY)
    if (world.sampleGroundY) return world.sampleGroundY(x, z, refY)
    return world.getWalkableHeight(x, z)
  }

  const queryPlayerPosition = (out: THREE.Vector3): boolean => {
    if (opts.getPlayerPosition) return opts.getPlayerPosition(out)
    if (world.getPlayerPosition) return world.getPlayerPosition(out)
    return false
  }

  const worldWithSample: PersonaWorldAccess =
    opts.sampleGroundY && !world.sampleGroundY
      ? {
          getWalkableHeight: (x, z) => world.getWalkableHeight(x, z),
          sampleGroundY: opts.sampleGroundY,
          getPlayerPosition: opts.getPlayerPosition ?? world.getPlayerPosition,
          isPointWalkable: world.isPointWalkable,
          corridors: world.corridors,
        }
      : world

  const reg: PersonaResourceRegistry = createPersonaResourceRegistry(opts.sharedUniforms)

  const group = new THREE.Group()
  group.name = 'na_hang_agent_avatars'
  group.userData.__kineticCorridorsManifest = rawKineticCorridors.corridors
  group.userData.__avatarsDisposed = false

  const debugRouteGroup = new THREE.Group()
  debugRouteGroup.name = 'persona_debug_routes'
  debugRouteGroup.visible = Boolean(opts.showDebugRoutes) // 0 debug route lines visible by default
  group.add(debugRouteGroup)

  const personas = resolvePersonasFromAgents(opts.externalAgents, world.corridors)
  const avatars: AgentAvatarInstance[] = []
  const avatarMap = new Map<string, AgentAvatarInstance>()

  const ringGeo = trackGeo(reg, new THREE.RingGeometry(0.42, 0.58, 24))
  ringGeo.rotateX(-Math.PI * 0.5)
  const ringMat = new THREE.MeshBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  })
  reg.basicMaterials.add(ringMat)

  const debugLineMat = new THREE.LineBasicMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    transparent: true,
    opacity: 0.45,
  })
  reg.basicMaterials.add(debugLineMat)

  let hiddenAvatarId: string | null = null
  let currentQualityTier: RenderQualityTier = opts.qualityTier ?? 'high'
  const isCaptureMode = Boolean(opts.isCaptureMode)
  const sharedAvatarCoalesceMats = new Map<string, THREE.MeshStandardMaterial>()
  const avatarSkeletons: THREE.Skeleton[] = []
  let hasPrevCullCamPos = false
  const prevCullCamPos = new THREE.Vector3()

  function spawnPersonaInstance(persona: NaHangPersonaDef, idx: number): AgentAvatarInstance {
    const motionSignature = inferMotionSignatureForPersona(persona)
    const built = buildPersonaRig3D(persona, reg, idx * 37 + 19)

    // Collapse the entire 32-joint villager rig into 1 indexed GPU-skinned SkinnedMesh per
    // (materialRole, side, flatShading) + 1 per shared brocade CanvasTexture across all bones!
    // Preserves 100% full 32-joint articulation (including blinking eyelids, pupils, jaw & pinwheel)
    // and exact StudioRoleMaterials skin/cloth/hair shading on BOTH interactive & capture modes.
    const coalescedGeos: THREE.BufferGeometry[] = []
    const coalescedMats: THREE.Material[] = []
    const avatarJoints: THREE.Object3D[] = collectCharacterJointRoots(built.studioRig)
    if (built.pinwheelRotor) avatarJoints.push(built.pinwheelRotor)
    coalesceRigToSkinnedMeshes(built.bodyGroup, avatarJoints, {
      sharedUniforms: reg.sharedUniforms,
      sharedMaterialCache: sharedAvatarCoalesceMats,
      extraGeometries: coalescedGeos,
      extraMaterials: coalescedMats,
      extraSkeletons: avatarSkeletons,
      bakeProceduralMapsAndLowEmissive: false,
      mergeFrontWithDoubleSide: true,
      boundingSpherePadM: 0.7,
    })
    for (let g = 0; g < coalescedGeos.length; g++) reg.geometries.add(coalescedGeos[g])
    for (let m = 0; m < coalescedMats.length; m++) reg.basicMaterials.add(coalescedMats[m])

    const { curve, totalLengthM } = buildClosedCentripetalRouteCurve(
      persona.routePoints,
      worldWithSample,
      Boolean(persona.routeClosed),
      persona.laneOffsetM ?? 1.4,
      4.0,
    )

    // Optional hidden debug loop (`visible = false` by default)
    const samplePts = curve.getSpacedPoints(96)
    for (let k = 0; k < samplePts.length; k++) {
      samplePts[k].y = sampleGroundY(samplePts[k].x, samplePts[k].z) + 0.06
    }
    const lineGeo = trackGeo(reg, new THREE.BufferGeometry().setFromPoints(samplePts))
    debugRouteGroup.add(new THREE.LineLoop(lineGeo, debugLineMat))

    // Ground selection aura ring at +0.022m (hidden unless selected)
    const selectionRing = new THREE.Mesh(ringGeo, ringMat)
    selectionRing.position.y = 0.022
    selectionRing.visible = false
    built.root.add(selectionRing)

    // 3-tier LOD sprite badge
    const initialTier: BadgeLodTier = 'mid'
    const initialTex = getOrCreateBadgeTexture(
      reg,
      persona,
      initialTier,
      persona.pronunciatio,
      persona.currently,
    )
    const badgeMaterial = new THREE.SpriteMaterial({
      ...(initialTex ? { map: initialTex } : {}),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      sizeAttenuation: true,
    })
    reg.spriteMaterials.add(badgeMaterial)
    const badge = new THREE.Sprite(badgeMaterial)
    badge.position.set(0, built.scaledHeightM + 0.58, 0)
    badge.scale.set(2.35, 0.56, 1)
    built.root.add(badge)

    // Seat initial pose flush (+0.005m) on walkable surface
    const u0 = ((persona.initialU % 1) + 1) % 1
    curve.getPointAt(u0, _tmpCurvePos)
    sampleCurveTangentZeroGC(curve, u0, _tmpTan)
    const initYaw = Math.atan2(_tmpTan.x, _tmpTan.z)
    const groundY = sampleGroundY(_tmpCurvePos.x, _tmpCurvePos.z, _tmpCurvePos.y)
    built.root.position.set(_tmpCurvePos.x, groundY + SHOE_SOLE_OFFSET_M, _tmpCurvePos.z)
    built.root.rotation.y = initYaw
    built.root.visible = hiddenAvatarId !== persona.id

    group.add(built.root)

    const socialFlags = classifySocialActionText(persona.currently, persona.pronunciatio)
    const initialPose: CharacterActivityPose = motionSignature.trayStabilizeUpperBody
      ? 'serving_phin_coffee'
      : 'locomotion'

    const isJsdom =
      typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
    const enableAaaCast = opts.enableAaaCastGlbs ?? !isJsdom
    const isVrmHeroTarget =
      Boolean(opts.vrmHeroAssetUrl) &&
      (opts.vrmHeroPersonaId ? persona.id === opts.vrmHeroPersonaId : idx === 0)
    const aaaCastUrl =
      !isVrmHeroTarget && enableAaaCast
        ? resolveAaaCastGlbUrlForSpec(
            persona.appearance,
            persona.id,
            persona.roleTitle,
            opts.aaaCastBaseUrl ?? GHIBLI_KIT_BASE_URL,
          )
        : null
    const resolvedVrmUrl = isVrmHeroTarget ? opts.vrmHeroAssetUrl ?? null : aaaCastUrl

    let vrmAdapter: VrmCharacterAdapter | null = null
    if (resolvedVrmUrl) {
      vrmAdapter = createVrmCharacterAdapter({
        spec: persona.appearance,
        existingProceduralRig: built.studioRig,
        buildOptions: {
          id: persona.id,
          seed: idx * 37 + 19,
          dioramaScale: PERSONA_DIORAMA_SCALE,
          sharedUniforms: reg.sharedUniforms,
        },
        assetUrl: resolvedVrmUrl,
        fallbackAssetUrls: isVrmHeroTarget ? opts.vrmHeroFallbackUrls : undefined,
        expression: persona.appearance.face.expression,
        materialOptions: {
          sharedUniforms: reg.sharedUniforms,
          // World NPC crowd skips duplicate 2nd-pass SkinnedMesh outline hulls (2x fewer skinned draw calls!)
          enableOutlines: isVrmHeroTarget,
        },
        allowInJsdom: Boolean(opts.enableAaaCastGlbs || opts.vrmLoadGltf),
        loadGltf: opts.vrmLoadGltf,
      })
      built.root.add(vrmAdapter.root)
      if (!reg.childDisposers) reg.childDisposers = []
      const adapterRef = vrmAdapter
      reg.childDisposers.push(() => adapterRef.dispose())
    }

    const inst: AgentAvatarInstance = {
      id: persona.id,
      persona,
      motionSignature,
      characterRig: built.studioRig,
      vrmAdapter,
      root: built.root,
      bodyGroup: built.bodyGroup,
      headPivot: built.headPivot,
      legL: built.legL,
      legR: built.legR,
      armL: built.armL,
      armR: built.armR,
      propPivot: built.propPivot,
      pinwheelRotor: built.pinwheelRotor,
      badge,
      badgeMaterial,
      selectionRing,
      curve,
      curveLengthM: totalLengthM,
      position: built.root.position,
      scaledHeightM: built.scaledHeightM,
      restArmRPitchRad: built.restArmRPitchRad,
      restArmRRollRad: built.restArmRRollRad,
      uStation: u0,
      headingYawRad: initYaw,
      targetYawRad: initYaw,
      turnRateRadPerSec: 0,
      groundSlopeRad: 0,
      footGroundOffsetYL: 0,
      footGroundOffsetYR: 0,
      gazeYawRad: 0,
      gazePitchRad: 0,
      gaitBlend: 1.0,
      runBlend: motionSignature.locomotionRunBlendBase,
      liveSpeedMps: persona.walkSpeedMps,
      stridePhaseRad: idx * 1.15,
      pauseCooldownSec: 3.6 + (idx % 4) * 1.9,
      pauseRemainingSec: 0,
      stationVisitCount: 0,
      activePose: initialPose,
      talkIntensity: 0,
      socialPartnerId: null,
      socialPartnerIdx: -1,
      socialPartnerDistM: Infinity,
      socialBlend: 0,
      socialEncounterSec: 0,
      socialPauseRemainingSec: 0,
      socialPauseCooldownSec: 4.5 + (idx % 3) * 1.8,
      isActionConversing: socialFlags.isConversing,
      isActionWaving: socialFlags.isWaving,
      lateralAvoidOffsetM: 0,
      playerYieldBlend: 0,
      playerGreetingRemSec: 0,
      badgeTier: initialTier,
      badgeDirty: false,
      accumIkDt: 0,
      shadowActive: true,
      pronunciatio: persona.pronunciatio,
      currentActivity: persona.currently,
    }
    avatars.push(inst)
    avatarMap.set(inst.id, inst)
    return inst
  }

  for (let i = 0; i < personas.length; i++) {
    spawnPersonaInstance(personas[i], i)
  }

  let internalElapsedSec = 0
  let ikFrameCounter = 0
  const AVATAR_SHADOW_DIST_SQ_M = 42 * 42
  const AVATAR_AAA_LOD_DIST_SQ_M = 95 * 95
  const AVATAR_THROTTLE_DIST_SQ_M = 75 * 75

  function updateImpl(
    rawDtSec: number,
    arg2?: number | THREE.Camera | null,
    arg3?: THREE.Camera | string | null,
    arg4?: string | number | null,
    arg5?: number,
    kinematicsOnly = false,
  ): void {
    const dt = Math.max(0, Math.min(0.1, rawDtSec))
    let elapsedSec: number
    let camera: THREE.Camera | null = null
    let selectedId: string | null = null
    let windStrength = reg.sharedUniforms?.uWindStrength.value ?? 0.42

    if (typeof arg2 === 'number') {
      elapsedSec = arg2
      internalElapsedSec = arg2
      camera = (arg3 as THREE.Camera | null | undefined) ?? null
      selectedId = (arg4 as string | null | undefined) ?? null
      if (typeof arg5 === 'number') windStrength = arg5
    } else {
      internalElapsedSec += dt
      elapsedSec = internalElapsedSec
      camera = arg2 ?? null
      selectedId = (arg3 as string | null | undefined) ?? null
      if (typeof arg4 === 'number') windStrength = arg4
    }

    if (camera) {
      camera.getWorldPosition(_tmpCamPos)
    }
    const hasActivePlayer = queryPlayerPosition(_tmpPlayerPos)
    const windDirX = reg.sharedUniforms?.uWindDir.value.x ?? 0.82
    const windDirZ = reg.sharedUniforms?.uWindDir.value.y ?? 0.57
    const avatarCount = avatars.length

    // ------------------------------------------------------------------------
    // Pass 1: Station Timers, Player Avoidance/Yield, Route Advancement & Live Foot Grounding (0 GC)
    // ------------------------------------------------------------------------
    for (let i = 0; i < avatarCount; i++) {
      const av = avatars[i]
      const p = av.persona
      const sig = av.motionSignature

      av.socialPartnerIdx = -1
      av.socialPartnerDistM = Infinity

      if (av.playerGreetingRemSec > 0) {
        av.playerGreetingRemSec = Math.max(0, av.playerGreetingRemSec - dt)
      }

      if (av.socialPauseRemainingSec > 0) {
        av.socialPauseRemainingSec = Math.max(0, av.socialPauseRemainingSec - dt)
      } else {
        av.socialPauseCooldownSec = Math.max(0, av.socialPauseCooldownSec - dt)
      }

      if (av.pauseRemainingSec > 0) {
        av.pauseRemainingSec = Math.max(0, av.pauseRemainingSec - dt)
      } else {
        av.pauseCooldownSec = Math.max(0, av.pauseCooldownSec - dt)
        if (av.pauseCooldownSec <= 0 && p.pauseStations.length > 0) {
          for (let s = 0; s < p.pauseStations.length; s++) {
            const distU = Math.abs(av.uStation - p.pauseStations[s])
            if (distU < 0.012 || distU > 0.988) {
              av.pauseRemainingSec = sig.stationPauseDurationSec + (i % 3) * 0.4
              av.pauseCooldownSec = 13.5
              av.stationVisitCount++
              break
            }
          }
        }
      }

      // Evaluate player proximity (`<= 2.4m`) for smooth lateral sidestep (`±0.95m`) or polite social yield pause
      const prevGroundY = av.root.position.y - SHOE_SOLE_OFFSET_M
      av.curve.getPointAt(av.uStation, _tmpCurvePos)
      sampleCurveTangentZeroGC(av.curve, av.uStation, _tmpTan)
      const splRx = -_tmpTan.z
      const splRz = _tmpTan.x

      let yieldToPlayer = av.playerGreetingRemSec > 0
      let desiredAvoidOffsetM = 0
      let playerEncounterActive = av.playerGreetingRemSec > 0

      if (hasActivePlayer && av.root.visible) {
        const dyP = Math.abs(_tmpPlayerPos.y - prevGroundY)
        const dxSpline = _tmpPlayerPos.x - _tmpCurvePos.x
        const dzSpline = _tmpPlayerPos.z - _tmpCurvePos.z
        const distSpline = Math.hypot(dxSpline, dzSpline)
        const dxCurr = _tmpPlayerPos.x - av.root.position.x
        const dzCurr = _tmpPlayerPos.z - av.root.position.z
        const distCurr = Math.hypot(dxCurr, dzCurr)

        if (dyP <= 2.2 && (distSpline <= PLAYER_AVOIDANCE_RADIUS_M || distCurr <= PLAYER_AVOIDANCE_RADIUS_M)) {
          playerEncounterActive = true
          const alongM = dxSpline * _tmpTan.x + dzSpline * _tmpTan.z
          const playerLatM = dxSpline * splRx + dzSpline * splRz

          if (!yieldToPlayer && alongM >= -0.9 && alongM <= PLAYER_AVOIDANCE_RADIUS_M && Math.abs(playerLatM) < 1.05) {
            const prefSign =
              Math.abs(playerLatM) > 0.06 ? (playerLatM > 0 ? -1 : 1) : i % 2 === 0 ? 1 : -1
            if (
              canAvatarStepLateralZeroGC(
                prefSign * PLAYER_LATERAL_AVOID_OFFSET_M,
                _tmpCurvePos.x,
                _tmpCurvePos.z,
                splRx,
                splRz,
                prevGroundY,
                _tmpPlayerPos.x,
                _tmpPlayerPos.z,
                sampleGroundY,
                world.isPointWalkable,
              )
            ) {
              desiredAvoidOffsetM = prefSign * PLAYER_LATERAL_AVOID_OFFSET_M
            } else if (
              Math.abs(playerLatM) < 0.34 &&
              canAvatarStepLateralZeroGC(
                -prefSign * PLAYER_LATERAL_AVOID_OFFSET_M,
                _tmpCurvePos.x,
                _tmpCurvePos.z,
                splRx,
                splRz,
                prevGroundY,
                _tmpPlayerPos.x,
                _tmpPlayerPos.z,
                sampleGroundY,
                world.isPointWalkable,
              )
            ) {
              desiredAvoidOffsetM = -prefSign * PLAYER_LATERAL_AVOID_OFFSET_M
            } else {
              // Narrow deck or blocked sidestep: stop politely, smile, and wave!
              yieldToPlayer = true
            }
          }

          if (distCurr < 1.25 && alongM > -0.2 && Math.abs(desiredAvoidOffsetM) < 0.5) {
            yieldToPlayer = true
          }
        }
      }

      av.playerYieldBlend = expDamp(
        av.playerYieldBlend,
        playerEncounterActive ? 1.0 : 0.0,
        7.2,
        dt,
      )
      av.lateralAvoidOffsetM = expDamp(
        av.lateralAvoidOffsetM,
        desiredAvoidOffsetM,
        desiredAvoidOffsetM !== 0 ? 7.8 : 4.8,
        dt,
      )

      const isPaused =
        av.pauseRemainingSec > 0 || av.socialPauseRemainingSec > 0 || yieldToPlayer
      const passingGreetSlowdown =
        !isPaused && (av.socialBlend > 0.45 || playerEncounterActive) ? 0.68 : 1.0
      const targetGait = isPaused ? 0.0 : passingGreetSlowdown
      av.gaitBlend = expDamp(av.gaitBlend, targetGait, yieldToPlayer ? 11.5 : 6.4, dt)
      if (yieldToPlayer && av.gaitBlend < 0.03) av.gaitBlend = 0

      // Energetic child skip/jog bursts (`runBlend ~ 0.35` peaks for Bé Hà) vs calm adult stroll
      let targetRunBlend = 0
      if (!isPaused && av.gaitBlend > 0.25) {
        const skipWave =
          sig.skipBurstAmplitude > 0
            ? Math.max(0, Math.sin(elapsedSec * 0.68 + i * 1.93))
            : 0
        targetRunBlend = clamp01(
          (sig.locomotionRunBlendBase + sig.skipBurstAmplitude * skipWave) *
            (av.socialBlend > 0.35 || playerEncounterActive ? 0.25 : 1.0),
        )
      }
      av.runBlend = expDamp(av.runBlend, targetRunBlend, 6.8, dt)

      const runSpeedFactor = 1.0 + av.runBlend * 0.48
      av.liveSpeedMps = p.walkSpeedMps * runSpeedFactor * av.gaitBlend
      const stepDist = av.liveSpeedMps * dt
      av.uStation = (av.uStation + stepDist / av.curveLengthM) % 1.0

      av.curve.getPointAt(av.uStation, _tmpCurvePos)
      sampleCurveTangentZeroGC(av.curve, av.uStation, _tmpTan)
      const rightX = -_tmpTan.z
      const rightZ = _tmpTan.x
      let finalX = _tmpCurvePos.x + rightX * av.lateralAvoidOffsetM
      let finalZ = _tmpCurvePos.z + rightZ * av.lateralAvoidOffsetM

      // Enforce hard personal-space capsule separation (`>= 0.88m`) so villager & player never ghost through each other
      if (hasActivePlayer && av.root.visible && Math.abs(_tmpPlayerPos.y - prevGroundY) <= 2.2) {
        const sepDx = finalX - _tmpPlayerPos.x
        const sepDz = finalZ - _tmpPlayerPos.z
        const sepDist = Math.hypot(sepDx, sepDz)
        const minSepM = 0.88
        if (sepDist < minSepM) {
          const pushX = sepDist > 1e-4 ? sepDx / sepDist : rightX
          const pushZ = sepDist > 1e-4 ? sepDz / sepDist : rightZ
          const candX = _tmpPlayerPos.x + pushX * minSepM
          const candZ = _tmpPlayerPos.z + pushZ * minSepM
          const candY = sampleGroundY(candX, candZ, prevGroundY)
          if (Math.abs(candY - prevGroundY) <= 0.6) {
            finalX = candX
            finalZ = candZ
          }
        }
      }

      // Seat 100% flush (+0.005m) on true walkable terrain / carved road / bridge / plinth surface
      const walkableY = sampleGroundY(finalX, finalZ, prevGroundY)
      av.root.position.set(finalX, walkableY + SHOE_SOLE_OFFSET_M, finalZ)

      // Exponentially damped heading yaw + live smoothed `turnRateRadPerSec` for centripetal banking
      const prevYaw = av.headingYawRad
      if (av.playerGreetingRemSec > 0 || (yieldToPlayer && hasActivePlayer)) {
        const dxFace = _tmpPlayerPos.x - finalX
        const dzFace = _tmpPlayerPos.z - finalZ
        if (Math.hypot(dxFace, dzFace) > 1e-4) {
          av.targetYawRad = Math.atan2(dxFace, dzFace)
        }
      } else {
        av.targetYawRad = Math.atan2(_tmpTan.x, _tmpTan.z)
      }
      av.headingYawRad = expDampAngle(prevYaw, av.targetYawRad, 7.8, dt)
      av.root.rotation.y = av.headingYawRad

      const deltaYaw = shortestAngleDiffRad(prevYaw, av.headingYawRad)
      const instTurnRate = dt > 1e-5 ? clampScalar(deltaYaw / dt, -6.0, 6.0) : 0
      av.turnRateRadPerSec = expDamp(av.turnRateRadPerSec, instTurnRate, 10.0, dt)

      // Live longitudinal terrain slope (`+0.40m / -0.40m` along heading) & bilateral foot offsets
      const sinH = Math.sin(av.headingYawRad)
      const cosH = Math.cos(av.headingYawRad)
      const px = av.root.position.x
      const pz = av.root.position.z

      const hAhead = sampleGroundY(px + sinH * 0.4, pz + cosH * 0.4, walkableY)
      const hBehind = sampleGroundY(px - sinH * 0.4, pz - cosH * 0.4, walkableY)
      const dhAhead = Math.abs(hAhead - walkableY) <= 0.65 ? hAhead - walkableY : 0
      const dhBehind = Math.abs(hBehind - walkableY) <= 0.65 ? walkableY - hBehind : 0
      av.groundSlopeRad = Math.atan2(dhAhead + dhBehind, 0.8)

      const rig = av.characterRig
      const invScale = 1.0 / rig.dioramaScale
      const footSpanWorld = rig.hipHalfX * rig.dioramaScale
      const hFootL = sampleGroundY(px - cosH * footSpanWorld, pz + sinH * footSpanWorld, walkableY)
      const hFootR = sampleGroundY(px + cosH * footSpanWorld, pz - sinH * footSpanWorld, walkableY)
      av.footGroundOffsetYL =
        Math.abs(hFootL - walkableY) <= 0.48 ? (hFootL - walkableY) * invScale : 0
      av.footGroundOffsetYR =
        Math.abs(hFootR - walkableY) <= 0.48 ? (hFootR - walkableY) * invScale : 0
    }

    // ------------------------------------------------------------------------
    // Pass 2: Zero-GC Pairwise Proximity Social Encounter Scan (`<= 2.6m` + Compatible Speeds)
    // ------------------------------------------------------------------------
    for (let i = 0; i < avatarCount; i++) {
      const avA = avatars[i]
      if (!avA.root.visible) continue
      const ax = avA.root.position.x
      const ay = avA.root.position.y
      const az = avA.root.position.z
      const sinA = Math.sin(avA.headingYawRad)
      const cosA = Math.cos(avA.headingYawRad)

      for (let j = i + 1; j < avatarCount; j++) {
        const avB = avatars[j]
        if (!avB.root.visible) continue
        const dy = Math.abs(avB.root.position.y - ay)
        if (dy > 1.85) continue

        const dx = avB.root.position.x - ax
        const dz = avB.root.position.z - az
        const d2 = dx * dx + dz * dz
        const llmChatPair = avA.isActionConversing || avB.isActionConversing
        const maxRadius = llmChatPair ? 5.8 : SOCIAL_PROXIMITY_RADIUS_M
        if (d2 > maxRadius * maxRadius) continue

        const bothPaused = avA.liveSpeedMps < 0.45 && avB.liveSpeedMps < 0.45
        const speedDiff = Math.abs(avA.liveSpeedMps - avB.liveSpeedMps)
        if (!bothPaused && !llmChatPair && speedDiff > 1.55) continue

        const dist = Math.sqrt(d2)
        const invDist = dist > 1e-4 ? 1.0 / dist : 0
        const fwdDotA = (dx * sinA + dz * cosA) * invDist
        const fwdDotB =
          (-dx * Math.sin(avB.headingYawRad) - dz * Math.cos(avB.headingYawRad)) * invDist

        if (bothPaused || llmChatPair || dist < 1.85 || fwdDotA > -0.7 || fwdDotB > -0.7) {
          if (dist < avA.socialPartnerDistM) {
            avA.socialPartnerIdx = j
            avA.socialPartnerDistM = dist
          }
          if (dist < avB.socialPartnerDistM) {
            avB.socialPartnerIdx = i
            avB.socialPartnerDistM = dist
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // Pass 3: Social/Station Choreography, Gaze Target, 32-Joint Studio Motion & Badges (0 GC)
    // ------------------------------------------------------------------------
    if (kinematicsOnly) {
      return
    }
    const showCullDistSq =
      isCaptureMode || currentQualityTier === 'high'
        ? 580 * 580
        : currentQualityTier === 'balanced'
          ? 420 * 420
          : 260 * 260
    const hideCullDistSq =
      isCaptureMode || currentQualityTier === 'high'
        ? 620 * 620
        : currentQualityTier === 'balanced'
          ? 455 * 455
          : 290 * 290
    const snappedCamera =
      Boolean(camera) &&
      (!hasPrevCullCamPos || _tmpCamPos.distanceToSquared(prevCullCamPos) > 25 * 25)
    if (camera) {
      prevCullCamPos.copy(_tmpCamPos)
      hasPrevCullCamPos = true
    }
    for (let i = 0; i < avatarCount; i++) {
      const av = avatars[i]
      const p = av.persona
      const sig = av.motionSignature
      const isSelected = selectedId !== null && selectedId === av.id
      const distSq = camera ? _tmpCamPos.distanceToSquared(av.root.position) : 0
      const hasVrmLoaded = Boolean(av.vrmAdapter && av.vrmAdapter.mode !== 'procedural_fallback')
      // Show full 65-joint AAA SkinnedMesh within 135m (100% of street/bridge/cafe/terrace/closeup views);
      // beyond 135m (distant aerial overview specks <8px tall), swap seamlessly to 2-draw-call LOD1!
      const useAaaLod0 =
        hasVrmLoaded && (!camera || isSelected || distSq <= AVATAR_AAA_LOD_DIST_SQ_M)
      const currentlyVisible = useAaaLod0 ? av.vrmAdapter!.root.visible : av.bodyGroup.visible
      const activeCullDistSq =
        !snappedCamera && currentlyVisible ? hideCullDistSq : showCullDistSq

      if (camera && !isSelected && distSq > activeCullDistSq) {
        av.bodyGroup.visible = false
        if (av.vrmAdapter) av.vrmAdapter.root.visible = false
        av.badge.visible = false
        av.selectionRing.visible = false
        av.accumIkDt = 0
        continue
      }
      if (useAaaLod0) {
        // Strictly hide procedural rig when AAA skinned GLB is mounted (zero procedural bleed-through!)
        av.bodyGroup.visible = false
        av.vrmAdapter!.root.visible = true
      } else {
        av.bodyGroup.visible = true
        if (av.vrmAdapter) av.vrmAdapter.root.visible = false
      }

      const allowAvatarShadow =
        currentQualityTier === 'high' && (!camera || isSelected || distSq <= AVATAR_SHADOW_DIST_SQ_M)
      if (allowAvatarShadow !== av.shadowActive) {
        av.shadowActive = allowAvatarShadow
        const applyShadowFlag = (target: THREE.Object3D) => {
          target.traverse((obj) => {
            if (obj instanceof THREE.Mesh && !obj.userData?.__ghibliMToonOutline) {
              if (obj.userData.__baseCastShadow === undefined) {
                obj.userData.__baseCastShadow = obj.castShadow
              }
              obj.castShadow = allowAvatarShadow ? Boolean(obj.userData.__baseCastShadow) : false
            }
          })
        }
        applyShadowFlag(av.bodyGroup)
        if (av.vrmAdapter) applyShadowFlag(av.vrmAdapter.root)
      }

      let stepDt: number
      if (!camera || isSelected || distSq <= AVATAR_THROTTLE_DIST_SQ_M) {
        stepDt = av.accumIkDt > 0 ? Math.min(0.1, dt + av.accumIkDt) : dt
        av.accumIkDt = 0
      } else {
        av.accumIkDt = Math.min(0.1, av.accumIkDt + dt)
        if (((ikFrameCounter + i) & 3) !== 0) {
          av.selectionRing.visible = false
          continue
        }
        stepDt = av.accumIkDt
        av.accumIkDt = 0
      }

      const gust = sampleTravelingWindGust(
        av.root.position.x,
        av.root.position.z,
        elapsedSec,
        windDirX,
        windDirZ,
        windStrength,
      )

      const strideRate =
        (2.45 + av.liveSpeedMps * 2.95) * sig.strideCadenceScale * av.gaitBlend
      av.stridePhaseRad = (av.stridePhaseRad + stepDt * strideRate) % TWO_PI

      const hasPlayerGreet =
        av.playerGreetingRemSec > 0 || (av.playerYieldBlend > 0.35 && hasActivePlayer)
      const hasProximityPartner = av.socialPartnerIdx >= 0
      const hasSocialTrigger =
        hasProximityPartner || av.isActionConversing || av.isActionWaving

      let targetGazeYaw = 0
      let targetGazePitch = 0

      if (hasPlayerGreet && hasActivePlayer) {
        av.socialPartnerId = 'player'
        av.socialBlend = expDamp(av.socialBlend, 1.0, 8.2, stepDt)
        av.socialEncounterSec += stepDt
        const dxPl = _tmpPlayerPos.x - av.root.position.x
        const dzPl = _tmpPlayerPos.z - av.root.position.z
        const distPl = Math.max(0.75, Math.hypot(dxPl, dzPl))
        const bearingToPlayer = Math.atan2(dxPl, dzPl)
        targetGazeYaw = clampScalar(
          shortestAngleDiffRad(av.headingYawRad, bearingToPlayer),
          -1.08,
          1.08,
        )
        const selfEyeY = av.root.position.y + av.scaledHeightM * 0.86
        const playerEyeY = _tmpPlayerPos.y + 1.54
        targetGazePitch = clampScalar(
          -Math.atan2(playerEyeY - selfEyeY, distPl),
          -0.32,
          0.32,
        )
      } else if (hasProximityPartner) {
        const partner = avatars[av.socialPartnerIdx]
        av.socialPartnerId = partner.id
        av.socialBlend = expDamp(av.socialBlend, 1.0, 6.8, stepDt)
        av.socialEncounterSec += stepDt

        // Brief warm neighborhood chat pause when two warm villagers meet closely off cooldown
        if (
          av.socialPartnerDistM <= 2.15 &&
          av.socialPauseCooldownSec <= 0 &&
          av.pauseRemainingSec <= 0 &&
          av.socialPauseRemainingSec <= 0 &&
          (sig.postureWarmth + partner.motionSignature.postureWarmth) * 0.5 >= 0.74
        ) {
          av.socialPauseRemainingSec = 1.9 + (i % 2) * 0.45
          av.socialPauseCooldownSec = 18.0
        }

        const dxP = partner.root.position.x - av.root.position.x
        const dzP = partner.root.position.z - av.root.position.z
        const bearingToPartner = Math.atan2(dxP, dzP)
        targetGazeYaw = clampScalar(
          shortestAngleDiffRad(av.headingYawRad, bearingToPartner),
          -1.08,
          1.08,
        )

        const selfEyeY = av.root.position.y + av.scaledHeightM * 0.86
        const partnerEyeY = partner.root.position.y + partner.scaledHeightM * 0.86
        targetGazePitch = clampScalar(
          -Math.atan2(partnerEyeY - selfEyeY, Math.max(0.75, av.socialPartnerDistM)),
          -0.32,
          0.32,
        )
      } else if (hasSocialTrigger) {
        av.socialPartnerId = null
        av.socialBlend = expDamp(av.socialBlend, 0.9, 5.8, stepDt)
        av.socialEncounterSec += stepDt
        targetGazeYaw = Math.sin(elapsedSec * 0.92 + i * 1.47) * 0.24
        targetGazePitch = -0.02 + Math.cos(elapsedSec * 0.74 + i) * 0.03
      } else {
        av.socialPartnerId = null
        av.socialBlend = expDamp(av.socialBlend, 0.0, 5.2, stepDt)
        if (av.socialBlend < 0.05) {
          av.socialEncounterSec = 0
        }
      }

      const isStationOrChatPaused =
        av.pauseRemainingSec > 0 || av.socialPauseRemainingSec > 0
      let pose: CharacterActivityPose
      let talkIntensity = 0

      if (hasPlayerGreet) {
        pose =
          sig.trayStabilizeUpperBody && av.gaitBlend > 0.35 ? 'serving_phin_coffee' : 'waving'
        talkIntensity = 0.64 * Math.max(0.55, av.playerYieldBlend)
      } else if (av.socialBlend > 0.32) {
        if (sig.trayStabilizeUpperBody) {
          // Chị Hương keeps her right palm level under the phin coffee tray while gesturing/speaking!
          pose = av.gaitBlend < 0.35 ? 'conversing' : 'serving_phin_coffee'
          talkIntensity = (0.68 + 0.24 * sig.postureWarmth) * av.socialBlend
        } else if (
          av.isActionWaving ||
          (!av.isActionConversing && (av.gaitBlend > 0.42 || av.socialEncounterSec < 1.05))
        ) {
          pose = 'waving'
          talkIntensity = (0.48 + 0.26 * sig.postureWarmth) * av.socialBlend
        } else {
          pose = 'conversing'
          talkIntensity = (0.74 + 0.22 * sig.postureWarmth) * av.socialBlend
        }
      } else if (isStationOrChatPaused) {
        pose =
          av.stationVisitCount % 2 === 0 ? sig.stationPose : sig.secondaryStationPose
        talkIntensity =
          pose === 'conversing' ? 0.82 : pose === 'waving' ? 0.45 : 0
        evaluateStationGazeScanZeroGC(sig, elapsedSec, i)
        targetGazeYaw = _scanGazeYaw
        targetGazePitch = _scanGazePitch
      } else {
        pose = sig.trayStabilizeUpperBody ? 'serving_phin_coffee' : 'locomotion'
        talkIntensity = 0
        const lookAheadCurveYaw = clampScalar(av.turnRateRadPerSec * 0.12, -0.24, 0.24)
        const strollCuriosityYaw =
          Math.sin(elapsedSec * 0.52 + i * 2.3) * (0.08 + 0.08 * sig.postureWarmth)
        targetGazeYaw = lookAheadCurveYaw + strollCuriosityYaw
        targetGazePitch = sig.gazeScanPattern === 'child_curious_upward' ? -0.04 : 0
      }

      av.gazeYawRad =
        stepDt <= 0 ? targetGazeYaw : expDamp(av.gazeYawRad, targetGazeYaw, 5.4, stepDt)
      av.gazePitchRad =
        stepDt <= 0 ? targetGazePitch : expDamp(av.gazePitchRad, targetGazePitch, 5.4, stepDt)
      av.activePose = pose
      av.talkIntensity = talkIntensity

      // Populate shared zero-GC motion struct & solve full 32-joint Studio biomechanics
      _motionParams.stridePhaseRad = av.stridePhaseRad
      _motionParams.gaitBlend = av.gaitBlend
      _motionParams.elapsedSec = elapsedSec
      _motionParams.dt = stepDt
      _motionParams.gust = gust
      _motionParams.pauseGesturePhase = elapsedSec * 2.6 + i * 1.3
      _motionParams.gazeYawRad = av.gazeYawRad
      _motionParams.gazePitchRad = av.gazePitchRad
      _motionParams.speedMps = av.liveSpeedMps
      _motionParams.runBlend = av.runBlend
      _motionParams.turnRateRadPerSec = sig.trayStabilizeUpperBody
        ? av.turnRateRadPerSec * 0.48
        : av.turnRateRadPerSec
      _motionParams.groundSlopeRad = sig.trayStabilizeUpperBody
        ? av.groundSlopeRad * 0.65
        : av.groundSlopeRad
      _motionParams.footGroundOffsetYL = av.footGroundOffsetYL
      _motionParams.footGroundOffsetYR = av.footGroundOffsetYR
      _motionParams.activityPose = pose
      _motionParams.activityPhase = elapsedSec * 2.25 + i * 0.91
      _motionParams.talkIntensity = talkIntensity
      _motionParams.skipMicroBones = Boolean(camera) && !isSelected && distSq > 22 * 22

      if (useAaaLod0 && av.vrmAdapter) {
        av.vrmAdapter.update(_motionParams)
      } else {
        solveCharacterMotionZeroGC(av.characterRig, _motionParams)
      }

      // Extra forward-velocity rotor coupling for Bé Hà's 6-vane bamboo pinwheel
      if (av.pinwheelRotor && sig.pinwheelVelocitySpinGain > 0 && stepDt > 0) {
        av.pinwheelRotor.rotation.z =
          (av.pinwheelRotor.rotation.z +
            stepDt * av.liveSpeedMps * sig.pinwheelVelocitySpinGain) %
          TWO_PI
      }

      av.selectionRing.visible = isSelected
      if (isSelected) {
        av.selectionRing.rotation.z = elapsedSec * 0.9
      }

      // 3-Tier Distance LOD Badge ('near' | 'mid' | 'far') — zero per-frame allocations
      if (camera) {
        const dist = Math.sqrt(distSq)
        const visibleBadge = isSelected || dist < 330
        av.badge.visible = visibleBadge
        if (visibleBadge) {
          const nextTier: BadgeLodTier =
            isSelected || dist < 88 ? 'near' : dist < 210 ? 'mid' : 'far'
          if (nextTier !== av.badgeTier || av.badgeDirty) {
            const tex = getOrCreateBadgeTexture(
              reg,
              p,
              nextTier,
              av.pronunciatio,
              av.currentActivity,
            )
            if (tex) av.badgeMaterial.map = tex
            av.badgeMaterial.needsUpdate = true
            av.badgeTier = nextTier
            av.badgeDirty = false
          }
          if (nextTier === 'near') {
            av.badge.scale.set(3.4, 0.72, 1)
            av.badgeMaterial.opacity = isSelected ? 0.98 : 0.92
          } else if (nextTier === 'mid') {
            av.badge.scale.set(2.35, 0.56, 1)
            av.badgeMaterial.opacity = 0.84
          } else {
            av.badge.scale.set(0.95, 0.64, 1)
            av.badgeMaterial.opacity = 0.72
          }
        }
      }
    }
    ikFrameCounter = (ikFrameCounter + 1) | 0
  }

  function syncExternalAgents(agents: readonly Agent[]): void {
    const corridorPool =
      world.corridors && world.corridors.length > 0 ? world.corridors : DEFAULT_NA_HANG_CORRIDORS
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i]
      let target = avatarMap.get(a.id)
      if (!target) {
        const resolved = resolvePersonasFromAgents([a], world.corridors)[0]
        if (resolved) {
          let routePoints = resolved.routePoints
          let routeClosed = resolved.routeClosed
          let corridorId = resolved.corridorId
          if (a.location) {
            const wx = (Math.max(0, Math.min(139, a.location.x)) / 139) * 1440 - 720
            const wz = (Math.max(0, Math.min(99, a.location.y)) / 99) * 1120 - 560
            let bestDist = Infinity
            for (const c of corridorPool) {
              for (const pt of c.points) {
                const d = Math.hypot(pt[0] - wx, pt[1] - wz)
                if (d < bestDist && c.points.length >= 2) {
                  bestDist = d
                  routePoints = c.points
                  routeClosed = c.closed
                  corridorId = c.id
                }
              }
            }
          }
          target = spawnPersonaInstance(
            {
              ...resolved,
              corridorId,
              routePoints,
              routeClosed,
            },
            avatars.length,
          )
        }
      }
      if (!target) continue
      const nextPron =
        a.pronunciatio && a.pronunciatio.trim().length > 0
          ? a.pronunciatio.trim()
          : target.pronunciatio
      const nextAct =
        a.currently && a.currently.trim().length > 0 ? a.currently.trim() : target.currentActivity
      if (nextPron !== target.pronunciatio || nextAct !== target.currentActivity) {
        target.pronunciatio = nextPron
        target.currentActivity = nextAct
        const flags = classifySocialActionText(nextAct, nextPron)
        target.isActionConversing = flags.isConversing
        target.isActionWaving = flags.isWaving
        target.badgeDirty = true
      }
    }
  }

  function setHiddenAvatarId(id: string | null): void {
    hiddenAvatarId = id
    for (let i = 0; i < avatars.length; i++) {
      const av = avatars[i]
      av.root.visible = hiddenAvatarId !== av.id
    }
  }

  function getFollowTarget(
    id: string,
    outPosition: THREE.Vector3,
    outLookAt?: THREE.Vector3,
  ): boolean {
    const av = avatarMap.get(id)
    if (!av || !av.root.visible) return false
    outPosition.copy(av.root.position)
    if (outLookAt) {
      outLookAt.set(
        av.root.position.x + Math.sin(av.headingYawRad) * 2.2,
        av.root.position.y + av.scaledHeightM * 0.78,
        av.root.position.z + Math.cos(av.headingYawRad) * 2.2,
      )
    }
    return true
  }

  function pickAvatarAtNDC(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist = 0.065,
  ): AgentAvatarInstance | null {
    let best: AgentAvatarInstance | null = null
    let bestD2 = maxNdcDist * maxNdcDist
    for (let i = 0; i < avatars.length; i++) {
      const av = avatars[i]
      if (!av.root.visible) continue
      _tmpPickProj.set(
        av.root.position.x,
        av.root.position.y + av.scaledHeightM * 0.55,
        av.root.position.z,
      )
      _tmpPickProj.project(camera)
      if (_tmpPickProj.z < -1 || _tmpPickProj.z > 1) continue
      const dx = _tmpPickProj.x - ndcX
      const dy = _tmpPickProj.y - ndcY
      const d2 = dx * dx + dy * dy
      if (d2 < bestD2) {
        bestD2 = d2
        best = av
      }
    }
    return best
  }

  function triggerGreetingNear(x: number, z: number, radiusM = 4.5): boolean {
    let best: AgentAvatarInstance | null = null
    let bestD2 = radiusM * radiusM
    for (let i = 0; i < avatars.length; i++) {
      const av = avatars[i]
      if (!av.root.visible) continue
      const dx = av.root.position.x - x
      const dz = av.root.position.z - z
      const d2 = dx * dx + dz * dz
      if (d2 <= bestD2) {
        bestD2 = d2
        best = av
      }
    }
    if (!best) return false

    const dxFace = x - best.root.position.x
    const dzFace = z - best.root.position.z
    if (Math.hypot(dxFace, dzFace) > 1e-4) {
      const yawToCaller = Math.atan2(dxFace, dzFace)
      best.targetYawRad = yawToCaller
      best.headingYawRad = expDampAngle(best.headingYawRad, yawToCaller, 12.0, 0.12)
      best.root.rotation.y = best.headingYawRad
    }
    best.playerGreetingRemSec = 3.5
    best.playerYieldBlend = 1.0
    best.socialPauseRemainingSec = Math.max(best.socialPauseRemainingSec, 3.5)
    best.socialBlend = 1.0
    best.gaitBlend = 0
    best.liveSpeedMps = 0
    best.activePose = 'waving'
    best.talkIntensity = 0.68
    best.gazeYawRad = 0
    return true
  }

  const setQualityTier = (tier: RenderQualityTier): void => {
    currentQualityTier = tier
  }

  function dispose(): void {
    for (let i = 0; i < avatarSkeletons.length; i++) {
      avatarSkeletons[i].dispose()
    }
    avatarSkeletons.length = 0
    disposePersonaResourceRegistry(reg)
    avatarMap.clear()
    group.clear()
    if (group.parent) group.parent.remove(group)
  }

  return {
    group,
    avatars,
    rigs: avatars,
    update: updateImpl,
    updateKinematicsOnly: (dtSec: number, elapsedSec: number) => {
      updateImpl(dtSec, elapsedSec, null, null, undefined, true)
    },
    syncExternalAgents,
    getAvatarById: (id: string) => avatarMap.get(id),
    getFollowTarget,
    pickAvatarAtNDC,
    triggerGreetingNear,
    setQualityTier,
    setHiddenAvatarId,
    setDebugRoutesVisible: (visible: boolean) => {
      debugRouteGroup.visible = visible
    },
    dispose,
  }
}

/**
 * Backward-compatible class wrapper around `createNaHangAgentAvatars` so callers importing
 * `AgentAvatarManager` (as either a class or interface) integrate with zero friction.
 */
export class AgentAvatarManager implements NaHangAgentAvatarsHandle {
  private readonly handle: NaHangAgentAvatarsHandle
  readonly group: THREE.Group
  readonly avatars: readonly AgentAvatarInstance[]
  readonly rigs: readonly AgentAvatarInstance[]

  constructor(
    worldOrOptions: PersonaWorldAccess | CreateNaHangAgentAvatarsOptions,
    maybeOptions?: Omit<CreateNaHangAgentAvatarsOptions, 'world'>,
  ) {
    this.handle =
      'getWalkableHeight' in worldOrOptions
        ? createNaHangAgentAvatars(worldOrOptions, maybeOptions)
        : createNaHangAgentAvatars(worldOrOptions)
    this.group = this.handle.group
    this.avatars = this.handle.avatars
    this.rigs = this.handle.rigs
  }

  update(
    dtSec: number,
    camera?: THREE.Camera | null,
    selectedId?: string | null,
    windStrength?: number,
  ): void
  update(
    dtSec: number,
    elapsedSec: number,
    camera?: THREE.Camera | null,
    selectedId?: string | null,
    windStrength?: number,
  ): void
  update(
    dtSec: number,
    arg2?: number | THREE.Camera | null,
    arg3?: THREE.Camera | string | null,
    arg4?: string | number | null,
    arg5?: number,
  ): void {
    if (typeof arg2 === 'number') {
      this.handle.update(
        dtSec,
        arg2,
        arg3 as THREE.Camera | null | undefined,
        arg4 as string | null | undefined,
        arg5,
      )
    } else {
      this.handle.update(
        dtSec,
        arg2,
        arg3 as string | null | undefined,
        typeof arg4 === 'number' ? arg4 : undefined,
      )
    }
  }

  syncExternalAgents(agents: readonly Agent[]): void {
    this.handle.syncExternalAgents(agents)
  }

  updateKinematicsOnly(dtSec: number, elapsedSec: number): void {
    this.handle.updateKinematicsOnly(dtSec, elapsedSec)
  }

  getAvatarById(id: string): AgentAvatarInstance | undefined {
    return this.handle.getAvatarById(id)
  }

  getFollowTarget(id: string, outPosition: THREE.Vector3, outLookAt?: THREE.Vector3): boolean {
    return this.handle.getFollowTarget(id, outPosition, outLookAt)
  }

  pickAvatarAtNDC(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist?: number,
  ): AgentAvatarInstance | null {
    return this.handle.pickAvatarAtNDC(ndcX, ndcY, camera, maxNdcDist)
  }

  triggerGreetingNear(x: number, z: number, radiusM?: number): boolean {
    return this.handle.triggerGreetingNear(x, z, radiusM)
  }

  setQualityTier(tier: RenderQualityTier): void {
    this.handle.setQualityTier?.(tier)
  }

  setHiddenAvatarId(id: string | null): void {
    this.handle.setHiddenAvatarId(id)
  }

  setDebugRoutesVisible(visible: boolean): void {
    this.handle.setDebugRoutesVisible(visible)
  }

  dispose(): void {
    this.handle.dispose()
  }
}
