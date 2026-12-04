/**
 * Na Hang Hydroelectric Dam & Tày Valley — Tactile Studio Ghibli / Nintendo Interactive World Effects
 * (`InteractiveWorldEffects.ts`)
 *
 * Implements three cohesive, zero-per-frame-GC interactive layers inspired by
 * *The Legend of Zelda: Breath of the Wild*, *A Short Hike*, and Kazuo Oga gouache craft:
 *  1. **Tactile Locomotion Micro-VFX (`InstancedMesh`)**:
 *     - Soft warm gouache footstep dust puffs on running, sharp pivot turns, and jump landings.
 *     - Expanding aqua-jade & cream water-edge ripples near reservoir/river shorelines or in rain.
 *  2. **Physical Contact / Brush-Through Object Impulses**:
 *     - Non-destructive damped harmonic oscillator (`d²θ/dt² = -ω₀²θ - 2ζω₀ dθ/dt`) per nearby
 *       textile rack, `Cây Nêu` bamboo pole, lantern, `Men Lá` jar cluster, forest bee swarm,
 *       and moored sampan/cruiser within `<= 1.8m`, paired with per-prop cooldown (`>= 1.2s`)
 *       `onContactFoley(kind, worldPos)` callbacks.
 *  3. **Contextual `[E]` / Click Proximity Object Interactions (`<= 4.5m`)**:
 *     - Auto-derived hotspot registry covering all 10 signature Na Hang landmark, craft,
 *       hospitality, waterfront, hydro-engineering, artisan, villager, and mammal (`Trâu Bản`,
 *       `Chó Bắc Hà`) interactions, complete with a warm-ivory & jade 3D ground focus ring
 *       and bespoke 3D gouache VFX bursts (steam, embers, acoustic chime waves, blossom swirls,
 *       textile ripples, concentric cove rings, leaping golden river fish, and joyful heart/music motes).
 *
 * Strict Style & Performance Invariants:
 *  - 100% matte Kazuo Oga gouache materials (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`).
 *  - Zero neon sci-fi rings; hidden in `?capture=1` whenever no hotspot is active.
 *  - Zero per-frame heap allocations inside `update()` (fixed typed-array particle & spring pools).
 */
import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from './contracts'
import type { CharacterActivityPose } from './character_studio/CharacterStudioContracts'
import {
  createGhibliGouacheMaterial,
  DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M,
  setGhibliFoliageInteractor,
  type GhibliShaderUniforms,
} from './GhibliMaterials'

export const CONTACT_BRUSH_RADIUS_M = 1.8
export const DEFAULT_CONTACT_COOLDOWN_SEC = 1.25
export const DEFAULT_PROXIMITY_INTERACT_RADIUS_M = 4.5
export const DEFAULT_HOTSPOT_COOLDOWN_SEC = 0.65

const MAX_DUST_PUFFS = 72
const MAX_WATER_RIPPLES = 48
const MAX_VFX_MOTES = 128
const MAX_RING_WAVES = 24
const MAX_LEAPING_FISH = 8

export type InteractiveHotspotCategory =
  | 'mechanical'
  | 'ceremonial'
  | 'craft'
  | 'hospitality'
  | 'waterfront'
  | 'engineering'
  | 'artisan'
  | 'villager'
  | 'fauna'

export type ContactBrushPropKind =
  | 'hanging_textile'
  | 'ceremonial_pole'
  | 'lantern_prop'
  | 'earthenware_jar'
  | 'bee_swarm'
  | 'moored_sampan'

export type InteractiveActionKind =
  | 'toggle_mill_sluice'
  | 'stoke_forge_bellows'
  | 'ring_dao_bell_drum'
  | 'stoke_men_la_still'
  | 'weave_brocade_loom'
  | 'roast_shan_tea'
  | 'ring_cay_neu_chimes'
  | 'brew_phin_coffee'
  | 'stoke_campfire'
  | 'cast_fishing_line'
  | 'toggle_powerhouse_cutaway'
  | 'adjust_dam_gates'
  | 'greet_artisan'
  | 'greet_villager'
  | 'pet_fauna'

export type InteractiveSpatialEffectKind =
  | 'mill_sluice_toggle'
  | 'forge_bellows_strike'
  | 'dao_bell_drum_ring'
  | 'men_la_hearth_steam'
  | 'brocade_loom_weave'
  | 'shan_tea_roast'
  | 'cay_neu_bamboo_chimes'
  | 'cafe_brew_phin'
  | 'campfire_stoke'
  | 'cove_cast_ripple'
  | 'powerhouse_cutaway_toggle'
  | 'dam_spillway_gates'
  | 'greet_artisan'
  | 'greet_villager'
  | 'pet_buffalo'
  | 'pet_dog'

export type FootstepEventKind = 'step' | 'run_step' | 'jump_land'

export interface FootstepOrLandInput {
  kind: FootstepEventKind
  x: number
  y: number
  z: number
  wet?: boolean
}

export interface WorldPoint3D {
  x: number
  y: number
  z: number
}

export interface InteractivePromptSnapshot {
  id: string
  title: string
  actionLabel: string
  icon: string
  category: InteractiveHotspotCategory
  worldX: number
  worldY: number
  worldZ: number
  distanceM: number
}

export interface InteractiveTriggerResult {
  hotspotId: string
  title: string
  actionLabel: string
  actionKind: InteractiveActionKind
  spatialEffect: InteractiveSpatialEffectKind
  pose: CharacterActivityPose
  worldX: number
  worldY: number
  worldZ: number
}

/** Structural view of a placed structure (`PlacedStructureRecord` compatible, zero circular imports) */
export interface InteractiveStructureInput {
  id: string
  landmarkId?: string
  realWorldName: string
  category?: string
  group: THREE.Object3D
  worldX: number
  worldY: number
  worldZ: number
  yawRad: number
  footprintM: readonly [number, number]
}

/** Structural view of a station-bound craft artisan (`CraftArtisanInstance` compatible) */
export interface InteractiveArtisanInput {
  id: string
  name: string
  title: string
  role?: string
  group: THREE.Object3D
  getWorldFocusTarget?: (
    outPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
    outCamPos: THREE.Vector3
  ) => void
}

/** Structural view of a walking villager (`AgentAvatarInstance` compatible) */
export interface InteractiveVillagerInput {
  id: string
  name?: string
  persona?: {
    name: string
    shortName?: string
  }
  root: THREE.Object3D
  position?: THREE.Vector3
}

/** Structural view of a mammal/fauna cluster (`KineticAcousticStaticClusterView` compatible) */
export interface InteractiveFaunaInput {
  id: string
  species?: 'buffalo' | 'dog'
  label?: string
  root: THREE.Object3D
}

/** Optional terrain/hydrology query interface (`NaHangWorldModel` compatible) */
export interface InteractiveWorldTerrainQuery {
  readonly DAM_CREST_Y?: number
  readonly RESERVOIR_WATER_Y?: number
  readonly TAILRACE_WATER_Y?: number
  getTerrainHeight?(x: number, z: number): number
  getWalkableHeight?(x: number, z: number): number
  isReservoirWater?(x: number, z: number): boolean
  isTailraceWater?(x: number, z: number): boolean
  getWaterSurfaceY?(x: number, z: number): number | null
  getBiomeSample?(
    x: number,
    z: number
  ): { rock: number; built: number; meadow: number; water: number }
  landmarks?: {
    powerhouse?: { accessXZ: readonly [number, number] }
    cfrd_dam?: { x: number; z: number }
  }
  spillwayProfile?: {
    weirCenter: readonly [number, number]
  }
  roads?: {
    dam_crest_road?: {
      samples: ReadonlyArray<{ x: number; y: number; z: number }>
    }
  }
}

export interface InteractiveWorldEffectsCallbacks {
  onToggleCutaway?: (hotspotId: string) => void
  onToggleMillSluice?: (hotspotId: string) => void
  onAdjustDamGates?: (hotspotId: string) => void
  onStokeForgeBellows?: (hotspotId: string) => void
  onPlaySpatialEffect?: (
    effectKind: InteractiveSpatialEffectKind,
    worldPos: Readonly<WorldPoint3D>,
    hotspotId: string
  ) => void
  onPlayerInteractPose?: (
    targetWorldPos: Readonly<WorldPoint3D>,
    pose: CharacterActivityPose,
    hotspotId: string
  ) => void
  onContactFoley?: (
    kind: ContactBrushPropKind,
    worldPos: Readonly<WorldPoint3D>,
    propId: string
  ) => void
  onGreetVillager?: (villagerId: string, worldX: number, worldZ: number) => void
  onGreetArtisan?: (artisanId: string, worldX: number, worldZ: number) => void
  onInteractFauna?: (
    faunaId: string,
    species: 'buffalo' | 'dog',
    worldX: number,
    worldZ: number
  ) => void
}

export interface InteractiveWorldEffectsOptions extends InteractiveWorldEffectsCallbacks {
  world?: InteractiveWorldTerrainQuery
  sharedUniforms?: GhibliShaderUniforms
  placedStructures?: ReadonlyArray<InteractiveStructureInput>
  craftArtisans?: ReadonlyArray<InteractiveArtisanInput>
  villagers?: ReadonlyArray<InteractiveVillagerInput>
  getVillagers?: () => ReadonlyArray<InteractiveVillagerInput>
  fauna?: ReadonlyArray<InteractiveFaunaInput>
  buffaloes?: ReadonlyArray<{ id: string; root: THREE.Object3D }>
  dogs?: ReadonlyArray<{ id: string; root: THREE.Object3D }>
  isCaptureMode?: boolean
  proximityRadiusM?: number
  hotspotCooldownSec?: number
  contactBrushRadiusM?: number
  contactCooldownSec?: number
  /** Automatically sync `sharedUniforms.uInteractorPos` each frame from active player or nearest villager (default: true) */
  syncFoliageInteractorUniform?: boolean
}

export interface InteractivePlayerFrameState {
  active: boolean
  x: number
  y: number
  z: number
  yawRad?: number
  speedMps?: number
  isRunning?: boolean
  isGrounded?: boolean
  jumpOffsetY?: number
}

export interface InteractiveWorldFrameInput {
  dt: number
  elapsedSec: number
  player: InteractivePlayerFrameState
  rainIntensity?: number
  wetness?: number
  cameraPos?: THREE.Vector3
}

export interface InteractiveHotspotRecord {
  readonly id: string
  readonly aliases: ReadonlyArray<string>
  readonly title: string
  readonly actionLabel: string
  readonly icon: string
  readonly category: InteractiveHotspotCategory
  readonly actionKind: InteractiveActionKind
  readonly spatialEffect: InteractiveSpatialEffectKind
  readonly pose: CharacterActivityPose
  worldX: number
  worldY: number
  worldZ: number
  vfxX: number
  vfxY: number
  vfxZ: number
  /** Slight selection priority bias (meters) so hero craft stations aren't shadowed by co-located artisans */
  readonly priorityBiasM: number
  readonly dynamicTarget:
    | { kind: 'static' }
    | { kind: 'artisan'; ref: InteractiveArtisanInput }
    | { kind: 'villager'; ref: InteractiveVillagerInput }
    | { kind: 'fauna'; ref: THREE.Object3D }
  readonly linkedContactPropId: string | null
  lastTriggeredSec: number
}

export interface ContactBrushPropState {
  readonly id: string
  readonly kind: ContactBrushPropKind
  readonly target: THREE.Object3D
  worldX: number
  worldY: number
  worldZ: number
  readonly brushRadiusM: number
  /** Angular displacement & velocity of the damped harmonic oscillator */
  anglePos: number
  angleVel: number
  readonly omega0: number
  readonly zeta: number
  readonly maxTiltRad: number
  readonly scalePulseAmp: number
  axisX: number
  axisZ: number
  appliedRotX: number
  appliedRotZ: number
  baseScaleX: number
  baseScaleY: number
  baseScaleZ: number
  scaleCaptured: boolean
  lastFoleySec: number
}

export interface InteractiveEffectsDiagnostics {
  hotspotCount: number
  contactPropCount: number
  activePromptId: string | null
  activePromptLabel: string | null
  focusRingVisible: boolean
  activeDustCount: number
  activeRippleCount: number
  activeVfxMoteCount: number
  activeRingWaveCount: number
  activeLeapingFishCount: number
  activeSpringCount: number
  totalInteractionsTriggered: number
  totalContactImpulses: number
}

export interface InteractiveWorldEffectsSystem {
  readonly group: THREE.Group
  readonly hotspots: ReadonlyArray<InteractiveHotspotRecord>
  readonly contactProps: ReadonlyArray<ContactBrushPropState>
  update(frame: InteractiveWorldFrameInput): void
  getActivePrompt(): InteractivePromptSnapshot | null
  triggerActiveInteraction(): InteractiveTriggerResult | null
  triggerInteractionById(id: string, bypassCooldown?: boolean): InteractiveTriggerResult | null
  handleFootstepOrLand(event: FootstepOrLandInput): void
  notifyObstacleBump(
    hitObstacleId: string,
    hitTag: string | null,
    x: number,
    y: number,
    z: number
  ): boolean
  pickHotspotAtNDC(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist?: number
  ): InteractivePromptSnapshot | null
  getDiagnostics(): InteractiveEffectsDiagnostics
  dispose(): void
}

// ============================================================================
// Module-Level Zero-GC Math Scratch Objects & Palette Colors
// ============================================================================

const _tmpVecA = new THREE.Vector3()
const _tmpVecB = new THREE.Vector3()
const _tmpVecC = new THREE.Vector3()
const _tmpPos = new THREE.Vector3()
const _tmpScale = new THREE.Vector3()
const _tmpEuler = new THREE.Euler()
const _tmpQuat = new THREE.Quaternion()
const _tmpMat4 = new THREE.Matrix4()
const _tmpColor = new THREE.Color()
const _parkedMat4 = new THREE.Matrix4().makeScale(0, 0, 0)
_parkedMat4.setPosition(0, -9999, 0)

const _colDustWarm = new THREE.Color('#dfd3bc')
const _colDustOchre = new THREE.Color(KAZUO_OGA_PALETTE.sandstoneCobble)
const _colSteamIvory = new THREE.Color('#fbf6ea')
const _colSteamSage = new THREE.Color('#dcebe4')
const _colEmberHot = new THREE.Color('#ffd875')
const _colEmberWarm = new THREE.Color(KAZUO_OGA_PALETTE.terminatorApricot)
const _colBellGold = new THREE.Color('#f4c453')
const _colPetalBlush = new THREE.Color(KAZUO_OGA_PALETTE.hoaBanBlush)
const _colRibbonCrimson = new THREE.Color(KAZUO_OGA_PALETTE.terracottaRoof)
const _colIndigoThread = new THREE.Color('#426496')
const _colJadeWater = new THREE.Color(KAZUO_OGA_PALETTE.waterShallowJade)
const _colFoamCream = new THREE.Color(KAZUO_OGA_PALETTE.foamCream)
const _colHeartCoral = new THREE.Color('#ef8b80')
const _colMusicGold = new THREE.Color(KAZUO_OGA_PALETTE.lanternAmber)
const _colBeeAmber = new THREE.Color('#f2bd46')

function wrapAngleDelta(a: number, b: number): number {
  let d = ((a - b + Math.PI) % (Math.PI * 2)) - Math.PI
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

function localToWorldXZ(
  st: InteractiveStructureInput,
  localX: number,
  localY: number,
  localZ: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const c = Math.cos(st.yawRad)
  const s = Math.sin(st.yawRad)
  out.set(
    st.worldX + localX * c + localZ * s,
    st.worldY + localY,
    st.worldZ - localX * s + localZ * c
  )
  return out
}

function resolveSocketOrLocalWorldPos(
  st: InteractiveStructureInput,
  socketName: string | null,
  fallbackLocalX: number,
  fallbackLocalY: number,
  fallbackLocalZ: number,
  out: THREE.Vector3
): THREE.Vector3 {
  if (socketName) {
    const sock = st.group.getObjectByName(socketName)
    if (sock) {
      st.group.updateWorldMatrix(true, false)
      sock.getWorldPosition(out)
      return out
    }
  }
  return localToWorldXZ(st, fallbackLocalX, fallbackLocalY, fallbackLocalZ, out)
}

function hashUnit(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

// ============================================================================
// Main Interactive World Effects Factory
// ============================================================================

export function createNaHangInteractiveWorldEffects(
  options: InteractiveWorldEffectsOptions = {}
): InteractiveWorldEffectsSystem {
  const {
    world,
    sharedUniforms,
    isCaptureMode = false,
    proximityRadiusM = DEFAULT_PROXIMITY_INTERACT_RADIUS_M,
    hotspotCooldownSec = DEFAULT_HOTSPOT_COOLDOWN_SEC,
    contactBrushRadiusM = CONTACT_BRUSH_RADIUS_M,
    contactCooldownSec = Math.max(1.2, DEFAULT_CONTACT_COOLDOWN_SEC),
    syncFoliageInteractorUniform = true,
  } = options

  const group = new THREE.Group()
  group.name = 'NaHangInteractiveWorldEffects'

  const geometriesToDispose: THREE.BufferGeometry[] = []
  const materialsToDispose: THREE.Material[] = []

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g)
    return g
  }
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materialsToDispose.push(m)
    return m
  }

  // --------------------------------------------------------------------------
  // 1. Matte Kazuo Oga Gouache Geometries & InstancedMesh Pools
  // --------------------------------------------------------------------------

  // 1A. Soft organic gouache puff geometry (footstep dust + steam/embers/joy motes)
  const puffGeo = trackGeo(new THREE.IcosahedronGeometry(0.22, 1))
  const dustMat = trackMat(
    createGhibliGouacheMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.01,
      transparent: true,
      opacity: 0.78,
      sharedUniforms,
      name: 'NaHangFootstepDustGouache',
    })
  )
  const dustPuffMesh = new THREE.InstancedMesh(puffGeo, dustMat, MAX_DUST_PUFFS)
  dustPuffMesh.name = 'NaHangFootstepDustPuffs'
  dustPuffMesh.frustumCulled = true
  dustPuffMesh.visible = false
  dustPuffMesh.matrixAutoUpdate = false
  dustPuffMesh.updateMatrix()
  dustPuffMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.0)
  dustPuffMesh.castShadow = false
  dustPuffMesh.receiveShadow = false

  // 1B. Expanding flat aqua-jade water-edge & cove ripple ring geometry
  const rippleGeo = trackGeo(new THREE.RingGeometry(0.34, 0.5, 24))
  rippleGeo.rotateX(-Math.PI * 0.5)
  const rippleMat = trackMat(
    createGhibliGouacheMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.02,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      sharedUniforms,
      name: 'NaHangWaterRippleGouache',
    })
  )
  const waterRippleMesh = new THREE.InstancedMesh(rippleGeo, rippleMat, MAX_WATER_RIPPLES)
  waterRippleMesh.name = 'NaHangWaterEdgeRipples'
  waterRippleMesh.frustumCulled = true
  waterRippleMesh.visible = false
  waterRippleMesh.matrixAutoUpdate = false
  waterRippleMesh.updateMatrix()
  waterRippleMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.0)
  waterRippleMesh.castShadow = false
  waterRippleMesh.receiveShadow = false

  // 1C. Bespoke 3D Gouache Interaction Motes (steam, embers, blossom petals, indigo threads, hearts/notes)
  const moteGeo = trackGeo(new THREE.DodecahedronGeometry(0.16, 1))
  const moteMat = trackMat(
    createGhibliGouacheMaterial({
      color: 0xffffff,
      emissive: '#3a2410',
      emissiveIntensity: 0.22,
      roughness: 0.82,
      metalness: 0.02,
      transparent: true,
      opacity: 0.9,
      sharedUniforms,
      name: 'NaHangInteractionMotesGouache',
    })
  )
  const vfxMoteMesh = new THREE.InstancedMesh(moteGeo, moteMat, MAX_VFX_MOTES)
  vfxMoteMesh.name = 'NaHangInteractionGouacheMotes'
  vfxMoteMesh.frustumCulled = true
  vfxMoteMesh.visible = false
  vfxMoteMesh.matrixAutoUpdate = false
  vfxMoteMesh.updateMatrix()
  vfxMoteMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.0)
  vfxMoteMesh.castShadow = false
  vfxMoteMesh.receiveShadow = false

  // 1D. Rising Acoustic / Chime / Loom Torus Ring Waves (matte bronze-gold, jade, indigo)
  const ringWaveGeo = trackGeo(new THREE.TorusGeometry(0.65, 0.042, 8, 28))
  ringWaveGeo.rotateX(Math.PI * 0.5)
  const ringWaveMat = trackMat(
    createGhibliGouacheMaterial({
      color: 0xffffff,
      emissive: '#4d3614',
      emissiveIntensity: 0.28,
      roughness: 0.78,
      metalness: 0.04,
      transparent: true,
      opacity: 0.86,
      sharedUniforms,
      name: 'NaHangAcousticRingWaveGouache',
    })
  )
  const vfxRingWaveMesh = new THREE.InstancedMesh(ringWaveGeo, ringWaveMat, MAX_RING_WAVES)
  vfxRingWaveMesh.name = 'NaHangAcousticChimeRingWaves'
  vfxRingWaveMesh.frustumCulled = true
  vfxRingWaveMesh.visible = false
  vfxRingWaveMesh.matrixAutoUpdate = false
  vfxRingWaveMesh.updateMatrix()
  vfxRingWaveMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.0)

  // 1E. Sculpted Leaping Golden River Carp (`Cá Chép Sông Gâm`) for Pier & Fishing Cove casts
  const fishBodyGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.52, 7))
  fishBodyGeo.rotateX(Math.PI * 0.5)
  const fishMat = trackMat(
    createGhibliGouacheMaterial({
      color: '#f2ab3c',
      emissive: '#592e08',
      emissiveIntensity: 0.2,
      roughness: 0.76,
      metalness: 0.04,
      sharedUniforms,
      name: 'NaHangLeapingGoldenCarpGouache',
    })
  )
  const leapingFishMesh = new THREE.InstancedMesh(fishBodyGeo, fishMat, MAX_LEAPING_FISH)
  leapingFishMesh.name = 'NaHangLeapingCoveFish'
  leapingFishMesh.frustumCulled = true
  leapingFishMesh.visible = false
  leapingFishMesh.matrixAutoUpdate = false
  leapingFishMesh.updateMatrix()
  leapingFishMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.0)

  const initParkedPool = (mesh: THREE.InstancedMesh, count: number): void => {
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, _parkedMat4)
      mesh.setColorAt(i, _colSteamIvory)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  initParkedPool(dustPuffMesh, MAX_DUST_PUFFS)
  initParkedPool(waterRippleMesh, MAX_WATER_RIPPLES)
  initParkedPool(vfxMoteMesh, MAX_VFX_MOTES)
  initParkedPool(vfxRingWaveMesh, MAX_RING_WAVES)
  initParkedPool(leapingFishMesh, MAX_LEAPING_FISH)

  // --------------------------------------------------------------------------
  // 2. Studio Ghibli Warm-Ivory & Celadon-Jade 3D Ground Focus Ring
  //    (Strictly matte gouache, ZERO sci-fi neon; `visible = false` unless active!)
  // --------------------------------------------------------------------------
  const focusRingGroup = new THREE.Group()
  focusRingGroup.name = 'NaHangGhibliHotspotFocusRing'
  focusRingGroup.visible = false

  const focusOuterGeo = trackGeo(new THREE.RingGeometry(0.86, 0.99, 32))
  focusOuterGeo.rotateX(-Math.PI * 0.5)
  const focusOuterMat = trackMat(
    createGhibliGouacheMaterial({
      color: '#f5eedc',
      emissive: '#52462e',
      emissiveIntensity: 0.18,
      roughness: 0.85,
      metalness: 0.02,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      sharedUniforms,
      name: 'NaHangFocusRingWarmIvory',
    })
  )
  const focusOuterMesh = new THREE.Mesh(focusOuterGeo, focusOuterMat)
  focusRingGroup.add(focusOuterMesh)

  const focusInnerGeo = trackGeo(new THREE.RingGeometry(0.68, 0.76, 32))
  focusInnerGeo.rotateX(-Math.PI * 0.5)
  const focusInnerMat = trackMat(
    createGhibliGouacheMaterial({
      color: KAZUO_OGA_PALETTE.waterShallowJade,
      emissive: '#18423b',
      emissiveIntensity: 0.16,
      roughness: 0.83,
      metalness: 0.02,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      sharedUniforms,
      name: 'NaHangFocusRingCeladonJade',
    })
  )
  const focusInnerMesh = new THREE.Mesh(focusInnerGeo, focusInnerMat)
  focusInnerMesh.position.y = 0.006
  focusRingGroup.add(focusInnerMesh)

  const petalTickGeo = trackGeo(new THREE.CircleGeometry(0.085, 4))
  petalTickGeo.rotateX(-Math.PI * 0.5)
  for (let k = 0; k < 4; k++) {
    const tick = new THREE.Mesh(petalTickGeo, focusOuterMat)
    const ang = (k / 4) * Math.PI * 2
    tick.position.set(Math.cos(ang) * 1.12, 0.01, Math.sin(ang) * 1.12)
    tick.rotation.y = -ang
    focusRingGroup.add(tick)
  }

  group.add(
    dustPuffMesh,
    waterRippleMesh,
    vfxMoteMesh,
    vfxRingWaveMesh,
    leapingFishMesh,
    focusRingGroup
  )

  // --------------------------------------------------------------------------
  // 3. Pre-Allocated Typed-Array Particle Pools (ZERO Per-Frame Heap Allocations!)
  // --------------------------------------------------------------------------

  // Dust pool
  const dustActive = new Uint8Array(MAX_DUST_PUFFS)
  const dustAge = new Float32Array(MAX_DUST_PUFFS)
  const dustLife = new Float32Array(MAX_DUST_PUFFS)
  const dustPx = new Float32Array(MAX_DUST_PUFFS)
  const dustPy = new Float32Array(MAX_DUST_PUFFS)
  const dustPz = new Float32Array(MAX_DUST_PUFFS)
  const dustVx = new Float32Array(MAX_DUST_PUFFS)
  const dustVy = new Float32Array(MAX_DUST_PUFFS)
  const dustVz = new Float32Array(MAX_DUST_PUFFS)
  const dustBaseScale = new Float32Array(MAX_DUST_PUFFS)
  let dustCursor = 0

  // Water ripple pool
  const ripActive = new Uint8Array(MAX_WATER_RIPPLES)
  const ripAge = new Float32Array(MAX_WATER_RIPPLES)
  const ripLife = new Float32Array(MAX_WATER_RIPPLES)
  const ripPx = new Float32Array(MAX_WATER_RIPPLES)
  const ripPy = new Float32Array(MAX_WATER_RIPPLES)
  const ripPz = new Float32Array(MAX_WATER_RIPPLES)
  const ripStartR = new Float32Array(MAX_WATER_RIPPLES)
  const ripEndR = new Float32Array(MAX_WATER_RIPPLES)
  let ripCursor = 0

  // Bespoke 3D Gouache VFX mote pool (0=steam, 1=ember, 2=swirl_petal, 3=joy_heart_note, 4=loom_thread)
  const moteActive = new Uint8Array(MAX_VFX_MOTES)
  const moteStyle = new Uint8Array(MAX_VFX_MOTES)
  const moteAge = new Float32Array(MAX_VFX_MOTES)
  const moteLife = new Float32Array(MAX_VFX_MOTES)
  const motePx = new Float32Array(MAX_VFX_MOTES)
  const motePy = new Float32Array(MAX_VFX_MOTES)
  const motePz = new Float32Array(MAX_VFX_MOTES)
  const moteVx = new Float32Array(MAX_VFX_MOTES)
  const moteVy = new Float32Array(MAX_VFX_MOTES)
  const moteVz = new Float32Array(MAX_VFX_MOTES)
  const moteBaseScale = new Float32Array(MAX_VFX_MOTES)
  const motePhase = new Float32Array(MAX_VFX_MOTES)
  let moteCursor = 0

  // Rising acoustic / chime / loom ring waves
  const waveActive = new Uint8Array(MAX_RING_WAVES)
  const waveAge = new Float32Array(MAX_RING_WAVES)
  const waveLife = new Float32Array(MAX_RING_WAVES)
  const wavePx = new Float32Array(MAX_RING_WAVES)
  const wavePy = new Float32Array(MAX_RING_WAVES)
  const wavePz = new Float32Array(MAX_RING_WAVES)
  const waveVy = new Float32Array(MAX_RING_WAVES)
  const waveStartR = new Float32Array(MAX_RING_WAVES)
  const waveEndR = new Float32Array(MAX_RING_WAVES)
  let waveCursor = 0

  // Leaping golden river carp pool
  const fishActive = new Uint8Array(MAX_LEAPING_FISH)
  const fishAge = new Float32Array(MAX_LEAPING_FISH)
  const fishLife = new Float32Array(MAX_LEAPING_FISH)
  const fishStartX = new Float32Array(MAX_LEAPING_FISH)
  const fishStartY = new Float32Array(MAX_LEAPING_FISH)
  const fishStartZ = new Float32Array(MAX_LEAPING_FISH)
  const fishEndX = new Float32Array(MAX_LEAPING_FISH)
  const fishEndZ = new Float32Array(MAX_LEAPING_FISH)
  const fishApexH = new Float32Array(MAX_LEAPING_FISH)
  const fishSplashed = new Uint8Array(MAX_LEAPING_FISH)
  let fishCursor = 0

  let spawnSeed = 1
  const nextRand = (): number => {
    spawnSeed = (spawnSeed + 1) | 0
    return hashUnit(spawnSeed)
  }

  const expandPoolSphereOnSpawn = (
    mesh: THREE.InstancedMesh,
    x: number,
    y: number,
    z: number,
    padM: number
  ): void => {
    const sph = mesh.boundingSphere
    if (!sph) return
    if (!mesh.visible) {
      sph.center.set(x, y, z)
      sph.radius = padM
    } else {
      const dist = Math.hypot(x - sph.center.x, y - sph.center.y, z - sph.center.z)
      if (dist + padM > sph.radius) {
        sph.radius = dist + padM
      }
    }
    mesh.visible = true
  }

  const spawnSingleDustPuff = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    baseScale: number,
    lifeSec: number,
    ochreMix: number
  ): void => {
    const idx = dustCursor % MAX_DUST_PUFFS
    dustCursor = (dustCursor + 1) % MAX_DUST_PUFFS
    dustActive[idx] = 1
    dustAge[idx] = 0
    dustLife[idx] = lifeSec
    dustPx[idx] = x
    dustPy[idx] = y
    dustPz[idx] = z
    dustVx[idx] = vx
    dustVy[idx] = vy
    dustVz[idx] = vz
    dustBaseScale[idx] = baseScale
    _tmpColor.copy(_colDustWarm).lerp(_colDustOchre, ochreMix)
    dustPuffMesh.setColorAt(idx, _tmpColor)
    if (dustPuffMesh.instanceColor) dustPuffMesh.instanceColor.needsUpdate = true
    expandPoolSphereOnSpawn(dustPuffMesh, x, y, z, Math.max(1.5, baseScale * 1.5))
  }

  const spawnSingleWaterRipple = (
    x: number,
    y: number,
    z: number,
    startR: number,
    endR: number,
    lifeSec: number,
    delayAge = 0,
    foamMix = 0.35
  ): void => {
    const idx = ripCursor % MAX_WATER_RIPPLES
    ripCursor = (ripCursor + 1) % MAX_WATER_RIPPLES
    ripActive[idx] = 1
    ripAge[idx] = -Math.max(0, delayAge)
    ripLife[idx] = lifeSec
    ripPx[idx] = x
    ripPy[idx] = y
    ripPz[idx] = z
    ripStartR[idx] = startR
    ripEndR[idx] = endR
    _tmpColor.copy(_colJadeWater).lerp(_colFoamCream, foamMix)
    waterRippleMesh.setColorAt(idx, _tmpColor)
    if (waterRippleMesh.instanceColor) waterRippleMesh.instanceColor.needsUpdate = true
    expandPoolSphereOnSpawn(waterRippleMesh, x, y, z, Math.max(1.5, endR + 0.6))
  }

  const spawnSingleMote = (
    style: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    baseScale: number,
    lifeSec: number,
    color: THREE.Color
  ): void => {
    const idx = moteCursor % MAX_VFX_MOTES
    moteCursor = (moteCursor + 1) % MAX_VFX_MOTES
    moteActive[idx] = 1
    moteStyle[idx] = style
    moteAge[idx] = 0
    moteLife[idx] = lifeSec
    motePx[idx] = x
    motePy[idx] = y
    motePz[idx] = z
    moteVx[idx] = vx
    moteVy[idx] = vy
    moteVz[idx] = vz
    moteBaseScale[idx] = baseScale
    motePhase[idx] = nextRand() * Math.PI * 2
    vfxMoteMesh.setColorAt(idx, color)
    if (vfxMoteMesh.instanceColor) vfxMoteMesh.instanceColor.needsUpdate = true
    expandPoolSphereOnSpawn(vfxMoteMesh, x, y, z, Math.max(2.0, baseScale * 2.0))
  }

  const spawnSingleRingWave = (
    x: number,
    y: number,
    z: number,
    vy: number,
    startR: number,
    endR: number,
    lifeSec: number,
    delaySec: number,
    color: THREE.Color
  ): void => {
    const idx = waveCursor % MAX_RING_WAVES
    waveCursor = (waveCursor + 1) % MAX_RING_WAVES
    waveActive[idx] = 1
    waveAge[idx] = -Math.max(0, delaySec)
    waveLife[idx] = lifeSec
    wavePx[idx] = x
    wavePy[idx] = y
    wavePz[idx] = z
    waveVy[idx] = vy
    waveStartR[idx] = startR
    waveEndR[idx] = endR
    vfxRingWaveMesh.setColorAt(idx, color)
    if (vfxRingWaveMesh.instanceColor) vfxRingWaveMesh.instanceColor.needsUpdate = true
    expandPoolSphereOnSpawn(vfxRingWaveMesh, x, y, z, Math.max(2.0, endR + 0.8))
  }

  const spawnLeapingFishArc = (waterX: number, waterY: number, waterZ: number): void => {
    const idx = fishCursor % MAX_LEAPING_FISH
    fishCursor = (fishCursor + 1) % MAX_LEAPING_FISH
    const ang = nextRand() * Math.PI * 2
    const span = 1.9 + nextRand() * 0.9
    fishActive[idx] = 1
    fishAge[idx] = -0.18
    fishLife[idx] = 1.05
    fishStartX[idx] = waterX - Math.cos(ang) * span * 0.5
    fishStartY[idx] = waterY
    fishStartZ[idx] = waterZ - Math.sin(ang) * span * 0.5
    fishEndX[idx] = waterX + Math.cos(ang) * span * 0.5
    fishEndZ[idx] = waterZ + Math.sin(ang) * span * 0.5
    fishApexH[idx] = 1.35 + nextRand() * 0.45
    fishSplashed[idx] = 0
    expandPoolSphereOnSpawn(leapingFishMesh, waterX, waterY + 1.0, waterZ, span + 2.0)
  }

  // --------------------------------------------------------------------------
  // 4. Build Contact / Brush-Through Prop Registry & Proximity Hotspot Registry
  // --------------------------------------------------------------------------

  const contactProps: ContactBrushPropState[] = []
  const contactPropById = new Map<string, ContactBrushPropState>()

  const registerContactProp = (
    id: string,
    kind: ContactBrushPropKind,
    target: THREE.Object3D,
    worldX: number,
    worldY: number,
    worldZ: number,
    opts?: {
      brushRadiusM?: number
      omega0?: number
      zeta?: number
      maxTiltRad?: number
      scalePulseAmp?: number
    }
  ): ContactBrushPropState => {
    const existing = contactPropById.get(id)
    if (existing) return existing
    const entry: ContactBrushPropState = {
      id,
      kind,
      target,
      worldX,
      worldY,
      worldZ,
      brushRadiusM: opts?.brushRadiusM ?? contactBrushRadiusM,
      anglePos: 0,
      angleVel: 0,
      omega0: opts?.omega0 ?? 11.5,
      zeta: opts?.zeta ?? 0.3,
      maxTiltRad: opts?.maxTiltRad ?? 0.065,
      scalePulseAmp: opts?.scalePulseAmp ?? 0.025,
      axisX: 1,
      axisZ: 0,
      appliedRotX: 0,
      appliedRotZ: 0,
      baseScaleX: target.scale.x || 1,
      baseScaleY: target.scale.y || 1,
      baseScaleZ: target.scale.z || 1,
      scaleCaptured: false,
      lastFoleySec: -999,
    }
    contactProps.push(entry)
    contactPropById.set(id, entry)
    return entry
  }

  const hotspots: InteractiveHotspotRecord[] = []
  const hotspotById = new Map<string, InteractiveHotspotRecord>()

  const registerHotspot = (rec: InteractiveHotspotRecord): void => {
    hotspots.push(rec)
    hotspotById.set(rec.id, rec)
    for (let i = 0; i < rec.aliases.length; i++) {
      const alias = rec.aliases[i]
      if (!hotspotById.has(alias)) {
        hotspotById.set(alias, rec)
      }
    }
  }

  const structures = options.placedStructures ?? []
  let damHotspotRegistered = false

  for (let i = 0; i < structures.length; i++) {
    const st = structures[i]
    const id = st.id

    // --- Contact / Brush-Through Prop Auto-Registration ---
    if (id === 'tho_cam_brocade_workshop' || id.startsWith('tho_cam_')) {
      localToWorldXZ(st, 1.35, 0.2, 1.15, _tmpVecA)
      registerContactProp(id, 'hanging_textile', st.group, _tmpVecA.x, _tmpVecA.y, _tmpVecA.z, {
        omega0: 11.5,
        zeta: 0.3,
        maxTiltRad: 0.072,
        scalePulseAmp: 0.03,
      })
    } else if (id.startsWith('cay_neu_')) {
      registerContactProp(id, 'ceremonial_pole', st.group, st.worldX, st.worldY, st.worldZ, {
        omega0: 10.6,
        zeta: 0.3,
        maxTiltRad: 0.068,
        scalePulseAmp: 0.018,
      })
    } else if (id.startsWith('men_la_jars_') || id === 'ruou_men_la_distillery_hero') {
      localToWorldXZ(
        st,
        id === 'ruou_men_la_distillery_hero' ? 2.1 : 0,
        0.2,
        id === 'ruou_men_la_distillery_hero' ? 2.4 : 0,
        _tmpVecA
      )
      registerContactProp(id, 'earthenware_jar', st.group, _tmpVecA.x, _tmpVecA.y, _tmpVecA.z, {
        omega0: 16.0,
        zeta: 0.36,
        maxTiltRad: 0.042,
        scalePulseAmp: 0.035,
      })
    } else if (id.startsWith('forest_bees_')) {
      registerContactProp(id, 'bee_swarm', st.group, st.worldX, st.worldY, st.worldZ, {
        omega0: 14.5,
        zeta: 0.32,
        maxTiltRad: 0.05,
        scalePulseAmp: 0.032,
      })
    } else if (id.startsWith('moored_') || st.category === 'moored_vessel') {
      registerContactProp(id, 'moored_sampan', st.group, st.worldX, st.worldY, st.worldZ, {
        brushRadiusM: Math.max(contactBrushRadiusM, 2.4),
        omega0: 8.4,
        zeta: 0.3,
        maxTiltRad: 0.085,
        scalePulseAmp: 0.012,
      })
    } else if (
      id === 'la_ca_quan_cafe' ||
      id === 'na_hang_camping' ||
      id === 'dao_festival_bell_drum' ||
      id === 'shan_tuyet_ancient_tea_grove' ||
      id === 'tay_watermill_forge' ||
      id === 'hao_nam_pier'
    ) {
      const lanternChild =
        st.group.getObjectByName('roastingPavilionLantern') ??
        st.group.getObjectByName('lanternGlow') ??
        st.group
      registerContactProp(id, 'lantern_prop', lanternChild, st.worldX, st.worldY, st.worldZ, {
        omega0: 11.5,
        zeta: 0.3,
        maxTiltRad: 0.055,
        scalePulseAmp: 0.016,
      })
    }

    // --- Signature Contextual [E] Proximity Hotspots (All 10 Families) ---

    // (1) Tay Watermill & Blacksmith Forge (2 distinct stations: Sluice Gate Handwheel & Forge Anvil/Bellows)
    if (id === 'tay_watermill_forge') {
      localToWorldXZ(st, -3.55, 0.26, 1.35, _tmpVecA)
      localToWorldXZ(st, -3.55, 2.65, -1.2, _tmpVecB)
      registerHotspot({
        id: 'tay_watermill_forge:sluice',
        aliases: ['tay_watermill_forge_sluice', 'mill_sluice'],
        title: 'Xưởng Cưa Nước Bản Tày — Sluice Gate',
        actionLabel: '[E] Toggle Mill Sluice Flow',
        icon: '🌊',
        category: 'mechanical',
        actionKind: 'toggle_mill_sluice',
        spatialEffect: 'mill_sluice_toggle',
        pose: 'waving',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.5,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: id,
        lastTriggeredSec: -999,
      })

      localToWorldXZ(st, 3.35, 0.26, 1.05, _tmpVecA)
      localToWorldXZ(st, 3.45, 1.05, 0.25, _tmpVecB)
      registerHotspot({
        id: 'tay_watermill_forge:forge',
        aliases: ['tay_watermill_forge', 'tay_watermill_forge_anvil', 'forge_bellows'],
        title: 'Lò Rèn Búa Máy — Hearth & Anvil',
        actionLabel: '[E] Stoke Forge Bellows & Strike Billet',
        icon: '⚒️',
        category: 'craft',
        actionKind: 'stoke_forge_bellows',
        spatialEffect: 'forge_bellows_strike',
        pose: 'forging_iron',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.55,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: id,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (2) Dao Festival Bronze Bells & Barrel Drum
    if (id === 'dao_festival_bell_drum') {
      localToWorldXZ(st, 0.0, 0.2, 1.45, _tmpVecA)
      localToWorldXZ(st, 0.0, 1.45, 0.0, _tmpVecB)
      registerHotspot({
        id,
        aliases: ['dao_bell_drum'],
        title: st.realWorldName || 'Chuông & Trống Lễ Hội Người Dao',
        actionLabel: '[E] Ring Dao Bronze Bells & Festival Drum',
        icon: '🔔',
        category: 'ceremonial',
        actionKind: 'ring_dao_bell_drum',
        spatialEffect: 'dao_bell_drum_ring',
        pose: 'drumming_ritual',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.55,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: id,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (3) Rượu Men Lá Corn Wine Distillery
    if (id === 'ruou_men_la_distillery_hero') {
      resolveSocketOrLocalWorldPos(st, 'doorwaySocket', 0.0, 0.22, 3.65, _tmpVecA)
      localToWorldXZ(st, 0.0, 1.45, -0.35, _tmpVecB)
      registerHotspot({
        id,
        aliases: ['ruou_men_la_distillery'],
        title: st.realWorldName || 'Lò Rượu Ngô Men Lá Na Hang',
        actionLabel: '[E] Stoke Men Lá Hearth & Steam Still',
        icon: '🍶',
        category: 'craft',
        actionKind: 'stoke_men_la_still',
        spatialEffect: 'men_la_hearth_steam',
        pose: 'distilling_wine',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.55,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: id,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (4) Thổ Cẩm Indigo Brocade Workshop
    if (id === 'tho_cam_brocade_workshop') {
      localToWorldXZ(st, -0.65, 0.2, 1.45, _tmpVecA)
      localToWorldXZ(st, 0.0, 1.25, 0.0, _tmpVecB)
      registerHotspot({
        id,
        aliases: ['tho_cam_loom'],
        title: st.realWorldName || 'Xưởng Dệt Vải Thổ Cẩm Tày–Dao',
        actionLabel: '[E] Weave Indigo Brocade Loom',
        icon: '🧶',
        category: 'craft',
        actionKind: 'weave_brocade_loom',
        spatialEffect: 'brocade_loom_weave',
        pose: 'weaving_loom',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.55,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: id,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (5) Shan Tuyết Ancient Tea Grove & Cast-Iron Wok Roaster
    if (id === 'shan_tuyet_ancient_tea_grove') {
      resolveSocketOrLocalWorldPos(st, 'doorwaySocket', 0.3, 0.22, 3.85, _tmpVecA)
      localToWorldXZ(st, 0.3, 1.15, 1.85, _tmpVecB)
      registerHotspot({
        id,
        aliases: ['shan_tuyet_tea'],
        title: st.realWorldName || 'Chè Shan Tuyết Cổ Thụ Na Hang',
        actionLabel: '[E] Roast Shan Tuyết Silver Tea',
        icon: '🍵',
        category: 'craft',
        actionKind: 'roast_shan_tea',
        spatialEffect: 'shan_tea_roast',
        pose: 'roasting_tea',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.55,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: id,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (6) Cây Nêu Ceremonial Bamboo Poles (`cay_neu_tay_village_plaza`, `cay_neu_riverside_festival`)
    if (id.startsWith('cay_neu_')) {
      localToWorldXZ(st, 0.0, 0.16, 1.35, _tmpVecA)
      localToWorldXZ(st, 0.0, 2.65, 0.0, _tmpVecB)
      registerHotspot({
        id,
        aliases: [],
        title: st.realWorldName || 'Cây Nêu Lễ Hội Lồng Tồng',
        actionLabel: '[E] Ring Lồng Tồng Bamboo Chimes',
        icon: '🎋',
        category: 'ceremonial',
        actionKind: 'ring_cay_neu_chimes',
        spatialEffect: 'cay_neu_bamboo_chimes',
        pose: 'waving',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.5,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: id,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (7A) La Cà Quán Café
    if (id === 'la_ca_quan_cafe') {
      const hasDeck = Boolean(st.group.getObjectByName('cantileveredRiverDeck'))
      if (hasDeck) {
        localToWorldXZ(st, -0.6, 0.9, -1.55, _tmpVecA)
        localToWorldXZ(st, -0.6, 1.65, -3.2, _tmpVecB)
      } else {
        localToWorldXZ(st, 0.0, 0.15, 0.0, _tmpVecA)
        localToWorldXZ(st, 0.0, 1.2, 0.0, _tmpVecB)
      }
      registerHotspot({
        id,
        aliases: ['cafe_phin'],
        title: st.realWorldName || 'La Cà Quán — Riverside Café',
        actionLabel: '[E] Brew Highland Phin Coffee',
        icon: '☕',
        category: 'hospitality',
        actionKind: 'brew_phin_coffee',
        spatialEffect: 'cafe_brew_phin',
        pose: 'serving_phin_coffee',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.45,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: id,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (7B) Na Hang Riverside Camping
    if (id === 'na_hang_camping') {
      const hasCampfire = Boolean(st.group.getObjectByName('riversideCampfireCircle'))
      localToWorldXZ(st, 0.0, 0.16, hasCampfire ? 1.35 : 0.0, _tmpVecA)
      localToWorldXZ(st, 0.0, 0.55, hasCampfire ? 1.35 : 0.0, _tmpVecB)
      registerHotspot({
        id,
        aliases: ['camping_campfire'],
        title: st.realWorldName || 'Na Hang Camping — Riverside Campfire',
        actionLabel: '[E] Stoke Riverside Campfire',
        icon: '🔥',
        category: 'hospitality',
        actionKind: 'stoke_campfire',
        spatialEffect: 'campfire_stoke',
        pose: 'waving',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.45,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: id,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (8) Hào Nam Pier & Điểm Câu Cá Fishing Cove
    if (id === 'hao_nam_pier' || id === 'diem_cau_ca_fishing_spot') {
      const hasSocket = Boolean(st.group.getObjectByName('doorwaySocket'))
      if (id === 'hao_nam_pier' && hasSocket) {
        localToWorldXZ(st, 0.0, 0.48, 2.4, _tmpVecA)
        localToWorldXZ(st, 0.0, 0.05, 7.2, _tmpVecB)
      } else if (id === 'diem_cau_ca_fishing_spot' && st.footprintM[1] >= 8) {
        localToWorldXZ(st, 0.0, 0.42, 1.4, _tmpVecA)
        localToWorldXZ(st, 0.0, 0.05, 5.8, _tmpVecB)
      } else {
        localToWorldXZ(st, 0.0, 0.2, 0.0, _tmpVecA)
        localToWorldXZ(st, 0.0, 0.05, 3.2, _tmpVecB)
      }
      registerHotspot({
        id,
        aliases: id === 'diem_cau_ca_fishing_spot' ? ['diem_cau_ca'] : [],
        title: st.realWorldName || 'Bến Nước & Điểm Câu Cá Hồ Na Hang',
        actionLabel: '[E] Cast Line & Ripple Cove',
        icon: '🎣',
        category: 'waterfront',
        actionKind: 'cast_fishing_line',
        spatialEffect: 'cove_cast_ripple',
        pose: 'fishing_trap',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.45,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: contactPropById.has(id) ? id : null,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (9A) 342 MW Powerhouse Cutaway Toggle
    if (id === 'powerhouse_342mw' || st.landmarkId === 'powerhouse') {
      const sock = st.group.getObjectByName('doorwaySocket')
      if (sock) {
        localToWorldXZ(st, 46.8, 0.18, 5.2, _tmpVecA)
        localToWorldXZ(st, 10.0, 6.5, 4.0, _tmpVecB)
      } else if (world?.landmarks?.powerhouse?.accessXZ) {
        const ax = world.landmarks.powerhouse.accessXZ[0]
        const az = world.landmarks.powerhouse.accessXZ[1]
        const ay = world.getWalkableHeight?.(ax, az) ?? st.worldY
        _tmpVecA.set(ax, ay, az)
        _tmpVecB.set(st.worldX, st.worldY + 5.0, st.worldZ)
      } else {
        _tmpVecA.set(st.worldX, st.worldY, st.worldZ)
        _tmpVecB.set(st.worldX, st.worldY + 3.0, st.worldZ)
      }
      registerHotspot({
        id: 'powerhouse_342mw',
        aliases: id !== 'powerhouse_342mw' ? [id, 'powerhouse'] : ['powerhouse'],
        title: st.realWorldName || 'Nhà Máy Thủy Điện Tuyên Quang (342 MW)',
        actionLabel: '[E] Toggle 342 MW Turbine Hall Cutaway',
        icon: '⚡',
        category: 'engineering',
        actionKind: 'toggle_powerhouse_cutaway',
        spatialEffect: 'powerhouse_cutaway_toggle',
        pose: 'inspecting_clipboard',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.45,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: null,
        lastTriggeredSec: -999,
      })
      continue
    }

    // (9B) CFRD Dam & Spillway Radial Gates (`cfrd_dam`, `cfrd_dam_nw_headworks`, `cfrd_dam_spillway`)
    if (
      !damHotspotRegistered &&
      (id === 'cfrd_dam' ||
        id === 'cfrd_dam_spillway' ||
        id === 'cfrd_dam_nw_headworks' ||
        st.landmarkId === 'cfrd_dam' ||
        st.landmarkId === 'spillway_chute')
    ) {
      damHotspotRegistered = true
      const crestSamples = world?.roads?.dam_crest_road?.samples
      if (crestSamples && crestSamples.length > 0) {
        const weir = world?.spillwayProfile?.weirCenter
        let bestSample = crestSamples[Math.floor(crestSamples.length * 0.42)]
        if (weir) {
          let bestDist = Infinity
          for (let sIdx = 0; sIdx < crestSamples.length; sIdx++) {
            const s = crestSamples[sIdx]
            const d = Math.hypot(s.x - weir[0], s.z - weir[1])
            if (d < bestDist) {
              bestDist = d
              bestSample = s
            }
          }
        }
        _tmpVecA.set(bestSample.x, bestSample.y, bestSample.z)
        _tmpVecB.set(
          weir ? weir[0] : bestSample.x,
          (world?.DAM_CREST_Y ?? bestSample.y) - 3.5,
          weir ? weir[1] : bestSample.z
        )
      } else {
        _tmpVecA.set(st.worldX, st.worldY, st.worldZ)
        _tmpVecB.set(st.worldX, st.worldY + 2.5, st.worldZ)
      }
      registerHotspot({
        id: 'cfrd_dam',
        aliases: ['cfrd_dam_spillway', 'cfrd_dam_nw_headworks', 'spillway_gates'],
        title: 'Đập Thủy Điện Tuyên Quang — Spillway Gates',
        actionLabel: '[E] Adjust Spillway Radial Gates',
        icon: '🏗️',
        category: 'engineering',
        actionKind: 'adjust_dam_gates',
        spatialEffect: 'dam_spillway_gates',
        pose: 'inspecting_clipboard',
        worldX: _tmpVecA.x,
        worldY: _tmpVecA.y,
        worldZ: _tmpVecA.z,
        vfxX: _tmpVecB.x,
        vfxY: _tmpVecB.y,
        vfxZ: _tmpVecB.z,
        priorityBiasM: 0.45,
        dynamicTarget: { kind: 'static' },
        linkedContactPropId: null,
        lastTriggeredSec: -999,
      })
    }
  }

  // (10A) Register Station-Bound Craft Artisans
  const artisans = options.craftArtisans ?? []
  for (let i = 0; i < artisans.length; i++) {
    const art = artisans[i]
    if (art.getWorldFocusTarget) {
      art.getWorldFocusTarget(_tmpVecA, _tmpVecB, _tmpVecC)
    } else {
      art.group.updateWorldMatrix(true, false)
      art.group.getWorldPosition(_tmpVecA)
    }
    registerHotspot({
      id: art.id,
      aliases: [],
      title: `${art.name} — ${art.title}`,
      actionLabel: `[E] Greet ${art.name}`,
      icon: '🙏',
      category: 'artisan',
      actionKind: 'greet_artisan',
      spatialEffect: 'greet_artisan',
      pose: 'waving',
      worldX: _tmpVecA.x,
      worldY: _tmpVecA.y,
      worldZ: _tmpVecA.z,
      vfxX: _tmpVecA.x,
      vfxY: _tmpVecA.y + 1.85,
      vfxZ: _tmpVecA.z,
      priorityBiasM: 0.0,
      dynamicTarget: { kind: 'artisan', ref: art },
      linkedContactPropId: null,
      lastTriggeredSec: -999,
    })
  }

  // (10B) Register Walking Villagers (supports static array or live `getVillagers()` getter)
  const syncVillagerHotspots = (list: ReadonlyArray<InteractiveVillagerInput>): void => {
    for (let i = 0; i < list.length; i++) {
      const vil = list[i]
      if (hotspotById.has(vil.id)) continue
      const pos = vil.position ?? vil.root.position
      const fullName = vil.persona?.name ?? vil.name ?? vil.id
      const shortName = vil.persona?.shortName ?? vil.name ?? fullName
      registerHotspot({
        id: vil.id,
        aliases: [`villager:${vil.id}`],
        title: fullName,
        actionLabel: `[E] Greet ${shortName}`,
        icon: '👋',
        category: 'villager',
        actionKind: 'greet_villager',
        spatialEffect: 'greet_villager',
        pose: 'waving',
        worldX: pos.x,
        worldY: pos.y,
        worldZ: pos.z,
        vfxX: pos.x,
        vfxY: pos.y + 1.9,
        vfxZ: pos.z,
        priorityBiasM: 0.0,
        dynamicTarget: { kind: 'villager', ref: vil },
        linkedContactPropId: null,
        lastTriggeredSec: -999,
      })
    }
  }
  if (options.villagers) {
    syncVillagerHotspots(options.villagers)
  }
  if (options.getVillagers) {
    syncVillagerHotspots(options.getVillagers())
  }

  // (10C) Register Fauna (`Trâu Bản` Water Buffaloes & `Chó Bắc Hà` Highland Dogs)
  const registerFaunaEntry = (
    id: string,
    species: 'buffalo' | 'dog',
    rootObj: THREE.Object3D,
    customLabel?: string
  ): void => {
    if (hotspotById.has(id)) return
    rootObj.updateWorldMatrix(true, false)
    rootObj.getWorldPosition(_tmpVecA)
    const isBuffalo = species === 'buffalo'
    const vnName = customLabel ?? (isBuffalo ? 'Trâu Bản' : 'Chó Bắc Hà')
    registerHotspot({
      id,
      aliases: [],
      title: isBuffalo ? `${vnName} (Water Buffalo)` : `${vnName} (Highland Dog)`,
      actionLabel: `[E] Pet ${vnName}`,
      icon: isBuffalo ? '🐃' : '🐕',
      category: 'fauna',
      actionKind: 'pet_fauna',
      spatialEffect: isBuffalo ? 'pet_buffalo' : 'pet_dog',
      pose: 'waving',
      worldX: _tmpVecA.x,
      worldY: _tmpVecA.y,
      worldZ: _tmpVecA.z,
      vfxX: _tmpVecA.x,
      vfxY: _tmpVecA.y + (isBuffalo ? 1.55 : 0.95),
      vfxZ: _tmpVecA.z,
      priorityBiasM: 0.1,
      dynamicTarget: { kind: 'fauna', ref: rootObj },
      linkedContactPropId: null,
      lastTriggeredSec: -999,
    })
  }

  if (options.buffaloes) {
    for (let i = 0; i < options.buffaloes.length; i++) {
      const bf = options.buffaloes[i]
      registerFaunaEntry(bf.id, 'buffalo', bf.root)
    }
  }
  if (options.dogs) {
    for (let i = 0; i < options.dogs.length; i++) {
      const dg = options.dogs[i]
      registerFaunaEntry(dg.id, 'dog', dg.root)
    }
  }
  if (options.fauna) {
    for (let i = 0; i < options.fauna.length; i++) {
      const fn = options.fauna[i]
      const inferredSpecies: 'buffalo' | 'dog' =
        fn.species ?? (fn.id.toLowerCase().includes('buffalo') ? 'buffalo' : 'dog')
      registerFaunaEntry(fn.id, inferredSpecies, fn.root, fn.label)
    }
  }

  // --------------------------------------------------------------------------
  // 5. Locomotion Dust / Ripple Helpers & Spring Impulse Helpers
  // --------------------------------------------------------------------------

  let currentElapsedSec = 0
  let prevPlayerActive = false
  let prevPlayerX = 0
  let prevPlayerZ = 0
  let prevPlayerYaw = 0
  let prevWasGrounded = true
  let strideAccumM = 0
  let lastExplicitFootstepSec = -999
  let lastTurnBurstSec = -999
  let currentWetness = 0

  let activeHotspot: InteractiveHotspotRecord | null = null
  let activeHotspotDistM = Infinity
  let totalInteractionsTriggered = 0
  let totalContactImpulses = 0

  const promptSnapshot: InteractivePromptSnapshot = {
    id: '',
    title: '',
    actionLabel: '',
    icon: '',
    category: 'craft',
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    distanceM: 0,
  }

  const foleyWorldPos: WorldPoint3D = { x: 0, y: 0, z: 0 }
  const effectWorldPos: WorldPoint3D = { x: 0, y: 0, z: 0 }
  const poseTargetWorldPos: WorldPoint3D = { x: 0, y: 0, z: 0 }

  const isNearShorelineOrWet = (x: number, y: number, z: number): { wet: boolean; waterY: number } => {
    if (currentWetness >= 0.35) {
      return { wet: true, waterY: y + 0.03 }
    }
    if (!world) return { wet: false, waterY: y + 0.03 }

    const directWaterY = world.getWaterSurfaceY?.(x, z)
    if (directWaterY !== null && directWaterY !== undefined && Math.abs(y - directWaterY) <= 0.85) {
      return { wet: true, waterY: directWaterY + 0.035 }
    }

    const probeR = 2.1
    const isRes = world.isReservoirWater
    const isTail = world.isTailraceWater
    if (isRes || isTail) {
      const hitRes =
        Boolean(isRes?.(x + probeR, z)) ||
        Boolean(isRes?.(x - probeR, z)) ||
        Boolean(isRes?.(x, z + probeR)) ||
        Boolean(isRes?.(x, z - probeR))
      if (hitRes) {
        const wy = world.RESERVOIR_WATER_Y ?? y
        if (Math.abs(y - wy) <= 1.25) {
          return { wet: true, waterY: wy + 0.035 }
        }
      }
      const hitTail =
        Boolean(isTail?.(x + probeR, z)) ||
        Boolean(isTail?.(x - probeR, z)) ||
        Boolean(isTail?.(x, z + probeR)) ||
        Boolean(isTail?.(x, z - probeR))
      if (hitTail) {
        const wy = world.TAILRACE_WATER_Y ?? y
        if (Math.abs(y - wy) <= 1.25) {
          return { wet: true, waterY: wy + 0.035 }
        }
      }
    }
    return { wet: false, waterY: y + 0.03 }
  }

  const emitFootstepMicroVfx = (
    kind: FootstepEventKind,
    x: number,
    y: number,
    z: number,
    forceWet?: boolean
  ): void => {
    const shore = isNearShorelineOrWet(x, y, z)
    const isWet = Boolean(forceWet) || shore.wet

    if (isWet) {
      const ringCount = kind === 'jump_land' ? 3 : kind === 'run_step' ? 2 : 1
      for (let r = 0; r < ringCount; r++) {
        spawnSingleWaterRipple(
          x + (nextRand() - 0.5) * 0.16,
          shore.waterY,
          z + (nextRand() - 0.5) * 0.16,
          0.18 + r * 0.08,
          (kind === 'jump_land' ? 1.55 : 0.98) + r * 0.36,
          0.78 + r * 0.16,
          r * 0.1,
          kind === 'jump_land' ? 0.48 : 0.3
        )
      }
    }

    // Soft gouache dust puffs on run steps and jump landings (on dry earth/cobble/grass)
    if (!isWet && (kind === 'run_step' || kind === 'jump_land')) {
      const puffCount = kind === 'jump_land' ? 6 : 3
      for (let p = 0; p < puffCount; p++) {
        const ang = (p / puffCount) * Math.PI * 2 + nextRand() * 0.5
        const outSpeed = (kind === 'jump_land' ? 1.15 : 0.58) * (0.7 + nextRand() * 0.55)
        spawnSingleDustPuff(
          x + Math.cos(ang) * 0.14,
          y + 0.07,
          z + Math.sin(ang) * 0.14,
          Math.cos(ang) * outSpeed,
          0.32 + nextRand() * 0.28,
          Math.sin(ang) * outSpeed,
          kind === 'jump_land' ? 0.95 + nextRand() * 0.35 : 0.65 + nextRand() * 0.28,
          kind === 'jump_land' ? 0.68 : 0.5,
          0.25 + nextRand() * 0.45
        )
      }
    }
  }

  const handleFootstepOrLand = (event: FootstepOrLandInput): void => {
    lastExplicitFootstepSec = currentElapsedSec
    emitFootstepMicroVfx(event.kind, event.x, event.y, event.z, event.wet)
  }

  const exciteContactSpring = (
    prop: ContactBrushPropState,
    sourceX: number,
    sourceZ: number,
    impulseStrength: number,
    emitFoley: boolean
  ): void => {
    if (!prop.scaleCaptured) {
      prop.baseScaleX = prop.target.scale.x || 1
      prop.baseScaleY = prop.target.scale.y || 1
      prop.baseScaleZ = prop.target.scale.z || 1
      prop.scaleCaptured = true
    }
    const dx = prop.worldX - sourceX
    const dz = prop.worldZ - sourceZ
    const len = Math.hypot(dx, dz)
    if (len > 1e-4) {
      // Tilt axis perpendicular to push vector so object leans away from the character
      prop.axisX = dz / len
      prop.axisZ = -dx / len
    } else {
      prop.axisX = 1
      prop.axisZ = 0
    }

    prop.angleVel = Math.max(-14, Math.min(14, prop.angleVel + impulseStrength))
    totalContactImpulses++

    if (emitFoley && currentElapsedSec - prop.lastFoleySec >= contactCooldownSec) {
      prop.lastFoleySec = currentElapsedSec
      foleyWorldPos.x = prop.worldX
      foleyWorldPos.y = prop.worldY + 0.9
      foleyWorldPos.z = prop.worldZ
      options.onContactFoley?.(prop.kind, foleyWorldPos, prop.id)

      // Subtle contextual brush micro-VFX
      if (prop.kind === 'bee_swarm') {
        for (let k = 0; k < 4; k++) {
          const a = nextRand() * Math.PI * 2
          spawnSingleMote(
            2,
            prop.worldX + Math.cos(a) * 0.45,
            prop.worldY + 1.25 + nextRand() * 0.4,
            prop.worldZ + Math.sin(a) * 0.45,
            Math.cos(a) * 0.85,
            0.45 + nextRand() * 0.35,
            Math.sin(a) * 0.85,
            0.45,
            0.75,
            _colBeeAmber
          )
        }
      } else if (prop.kind === 'moored_sampan') {
        spawnSingleWaterRipple(prop.worldX, prop.worldY + 0.04, prop.worldZ, 0.45, 2.2, 1.1, 0, 0.4)
      } else if (prop.kind === 'ceremonial_pole' || prop.kind === 'hanging_textile') {
        const col = prop.kind === 'hanging_textile' ? _colIndigoThread : _colPetalBlush
        for (let k = 0; k < 3; k++) {
          const a = nextRand() * Math.PI * 2
          spawnSingleMote(
            2,
            prop.worldX + Math.cos(a) * 0.35,
            prop.worldY + 1.5 + nextRand() * 0.4,
            prop.worldZ + Math.sin(a) * 0.35,
            Math.cos(a) * 0.55,
            0.35,
            Math.sin(a) * 0.55,
            0.55,
            0.85,
            col
          )
        }
      }
    }
  }

  const notifyObstacleBump = (
    hitObstacleId: string,
    _hitTag: string | null,
    x: number,
    _y: number,
    z: number
  ): boolean => {
    let matched = contactPropById.get(hitObstacleId)
    if (!matched) {
      for (let i = 0; i < contactProps.length; i++) {
        const cp = contactProps[i]
        if (hitObstacleId.startsWith(cp.id) || cp.id.startsWith(hitObstacleId)) {
          matched = cp
          break
        }
      }
    }
    if (!matched) {
      // Check nearest contact prop within 2.5m
      let bestD = 2.5
      for (let i = 0; i < contactProps.length; i++) {
        const cp = contactProps[i]
        const d = Math.hypot(cp.worldX - x, cp.worldZ - z)
        if (d < bestD) {
          bestD = d
          matched = cp
        }
      }
    }
    if (!matched) return false
    exciteContactSpring(matched, x, z, 6.2, true)
    return true
  }

  // --------------------------------------------------------------------------
  // 6. Bespoke 3D Gouache Interaction Burst Spawner & Action Dispatcher
  // --------------------------------------------------------------------------

  const spawnBespokeInteractionVfx = (hs: InteractiveHotspotRecord): void => {
    const vx = hs.vfxX
    const vy = hs.vfxY
    const vz = hs.vfxZ

    switch (hs.actionKind) {
      case 'toggle_mill_sluice': {
        for (let r = 0; r < 3; r++) {
          spawnSingleRingWave(
            vx,
            vy - 0.8,
            vz,
            0.55,
            0.35 + r * 0.15,
            1.95 + r * 0.35,
            0.95,
            r * 0.12,
            _colJadeWater
          )
        }
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 + nextRand() * 0.3
          spawnSingleMote(
            0,
            vx + Math.cos(a) * 0.35,
            vy - 0.3,
            vz + Math.sin(a) * 0.35,
            Math.cos(a) * 1.15,
            1.35 + nextRand() * 0.8,
            Math.sin(a) * 1.15,
            0.78,
            0.9,
            k % 2 === 0 ? _colFoamCream : _colJadeWater
          )
        }
        break
      }

      case 'stoke_forge_bellows': {
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2 + nextRand() * 0.4
          const isSpark = k < 11
          spawnSingleMote(
            isSpark ? 1 : 0,
            vx + (nextRand() - 0.5) * 0.35,
            vy + 0.15,
            vz + (nextRand() - 0.5) * 0.35,
            Math.cos(a) * (isSpark ? 1.65 : 0.45),
            isSpark ? 2.1 + nextRand() * 1.3 : 1.15 + nextRand() * 0.55,
            Math.sin(a) * (isSpark ? 1.65 : 0.45),
            isSpark ? 0.58 : 1.05,
            isSpark ? 0.85 : 1.35,
            isSpark ? (k % 2 === 0 ? _colEmberHot : _colEmberWarm) : _colSteamIvory
          )
        }
        spawnSingleRingWave(vx, vy + 0.1, vz, 0.4, 0.28, 1.65, 0.72, 0, _colEmberHot)
        break
      }

      case 'ring_dao_bell_drum': {
        for (let w = 0; w < 4; w++) {
          spawnSingleRingWave(
            vx,
            vy - 0.25 + w * 0.18,
            vz,
            1.15,
            0.42,
            2.85 + w * 0.35,
            1.25,
            w * 0.14,
            w % 2 === 0 ? _colBellGold : _colMusicGold
          )
        }
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2
          spawnSingleMote(
            3,
            vx + Math.cos(a) * 0.55,
            vy + 0.2,
            vz + Math.sin(a) * 0.55,
            Math.cos(a) * 0.75,
            1.25 + nextRand() * 0.65,
            Math.sin(a) * 0.75,
            0.72,
            1.2,
            _colBellGold
          )
        }
        break
      }

      case 'stoke_men_la_still': {
        for (let k = 0; k < 14; k++) {
          const a = nextRand() * Math.PI * 2
          const isEmber = k < 5
          spawnSingleMote(
            isEmber ? 1 : 0,
            vx + (nextRand() - 0.5) * 0.55,
            vy + (isEmber ? -0.45 : 0.25),
            vz + (nextRand() - 0.5) * 0.55,
            Math.cos(a) * 0.42,
            isEmber ? 1.45 + nextRand() * 0.6 : 1.05 + nextRand() * 0.55,
            Math.sin(a) * 0.42,
            isEmber ? 0.52 : 1.18 + nextRand() * 0.42,
            isEmber ? 0.95 : 1.55,
            isEmber ? _colEmberWarm : _colSteamIvory
          )
        }
        break
      }

      case 'weave_brocade_loom': {
        for (let w = 0; w < 3; w++) {
          spawnSingleRingWave(
            vx,
            vy - 0.2,
            vz,
            0.35,
            0.35,
            2.15 + w * 0.25,
            0.95,
            w * 0.12,
            w === 1 ? _colRibbonCrimson : _colIndigoThread
          )
        }
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2
          const col =
            k % 3 === 0 ? _colIndigoThread : k % 3 === 1 ? _colRibbonCrimson : _colBellGold
          spawnSingleMote(
            4,
            vx + Math.cos(a) * 0.48,
            vy,
            vz + Math.sin(a) * 0.48,
            Math.cos(a) * 0.85,
            0.75 + nextRand() * 0.45,
            Math.sin(a) * 0.85,
            0.66,
            1.05,
            col
          )
        }
        break
      }

      case 'roast_shan_tea': {
        for (let k = 0; k < 12; k++) {
          const a = nextRand() * Math.PI * 2
          spawnSingleMote(
            0,
            vx + (nextRand() - 0.5) * 0.45,
            vy + 0.1,
            vz + (nextRand() - 0.5) * 0.45,
            Math.cos(a) * 0.38,
            1.1 + nextRand() * 0.55,
            Math.sin(a) * 0.38,
            1.05 + nextRand() * 0.38,
            1.5,
            k % 3 === 0 ? _colSteamSage : _colSteamIvory
          )
        }
        break
      }

      case 'ring_cay_neu_chimes': {
        for (let w = 0; w < 3; w++) {
          spawnSingleRingWave(
            vx,
            vy - 0.6 + w * 0.45,
            vz,
            1.25,
            0.35,
            2.35,
            1.2,
            w * 0.15,
            w % 2 === 0 ? _colJadeWater : _colBellGold
          )
        }
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2
          const col =
            k % 3 === 0 ? _colPetalBlush : k % 3 === 1 ? _colRibbonCrimson : _colBellGold
          spawnSingleMote(
            2,
            vx + Math.cos(a) * 0.65,
            vy - 0.8 + (k % 4) * 0.45,
            vz + Math.sin(a) * 0.65,
            -Math.sin(a) * 1.25 + Math.cos(a) * 0.45,
            0.95 + nextRand() * 0.65,
            Math.cos(a) * 1.25 + Math.sin(a) * 0.45,
            0.7,
            1.35,
            col
          )
        }
        break
      }

      case 'brew_phin_coffee': {
        for (let k = 0; k < 9; k++) {
          const a = nextRand() * Math.PI * 2
          spawnSingleMote(
            0,
            vx + (nextRand() - 0.5) * 0.3,
            vy,
            vz + (nextRand() - 0.5) * 0.3,
            Math.cos(a) * 0.25,
            0.85 + nextRand() * 0.45,
            Math.sin(a) * 0.25,
            0.88 + nextRand() * 0.3,
            1.35,
            k % 3 === 0 ? _colMusicGold : _colSteamIvory
          )
        }
        break
      }

      case 'stoke_campfire': {
        for (let k = 0; k < 15; k++) {
          const a = nextRand() * Math.PI * 2
          const isEmber = k < 11
          spawnSingleMote(
            isEmber ? 1 : 0,
            vx + (nextRand() - 0.5) * 0.45,
            vy,
            vz + (nextRand() - 0.5) * 0.45,
            Math.cos(a) * 0.55,
            isEmber ? 1.65 + nextRand() * 1.1 : 1.05 + nextRand() * 0.4,
            Math.sin(a) * 0.55,
            isEmber ? 0.56 : 1.0,
            isEmber ? 1.1 : 1.4,
            isEmber ? (k % 2 === 0 ? _colEmberHot : _colEmberWarm) : _colSteamIvory
          )
        }
        break
      }

      case 'cast_fishing_line': {
        const waterY =
          world?.getWaterSurfaceY?.(vx, vz) ?? world?.RESERVOIR_WATER_Y ?? vy
        for (let r = 0; r < 4; r++) {
          spawnSingleWaterRipple(
            vx,
            waterY + 0.04,
            vz,
            0.25 + r * 0.12,
            2.4 + r * 0.65,
            1.25 + r * 0.18,
            r * 0.16,
            r % 2 === 0 ? 0.28 : 0.55
          )
        }
        spawnLeapingFishArc(vx, waterY + 0.04, vz)
        break
      }

      case 'toggle_powerhouse_cutaway':
      case 'adjust_dam_gates': {
        const col = hs.actionKind === 'adjust_dam_gates' ? _colJadeWater : _colMusicGold
        for (let r = 0; r < 3; r++) {
          spawnSingleRingWave(
            hs.worldX,
            hs.worldY + 0.85 + r * 0.25,
            hs.worldZ,
            0.85,
            0.45,
            2.45 + r * 0.35,
            1.05,
            r * 0.12,
            col
          )
        }
        break
      }

      case 'greet_artisan':
      case 'greet_villager':
      case 'pet_fauna': {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2
          spawnSingleMote(
            3,
            vx + Math.cos(a) * 0.32,
            vy - 0.15,
            vz + Math.sin(a) * 0.32,
            Math.cos(a) * 0.48,
            0.95 + nextRand() * 0.45,
            Math.sin(a) * 0.48,
            0.68,
            1.15,
            k % 2 === 0 ? _colHeartCoral : _colMusicGold
          )
        }
        break
      }
    }
  }

  const executeHotspotTrigger = (
    hs: InteractiveHotspotRecord,
    bypassCooldown: boolean
  ): InteractiveTriggerResult | null => {
    if (!bypassCooldown && currentElapsedSec - hs.lastTriggeredSec < hotspotCooldownSec) {
      return null
    }
    hs.lastTriggeredSec = currentElapsedSec
    totalInteractionsTriggered++

    // Refresh live coordinates if dynamic target
    if (hs.dynamicTarget.kind === 'artisan') {
      if (hs.dynamicTarget.ref.getWorldFocusTarget) {
        hs.dynamicTarget.ref.getWorldFocusTarget(_tmpVecA, _tmpVecB, _tmpVecC)
      } else {
        hs.dynamicTarget.ref.group.updateWorldMatrix(true, false)
        hs.dynamicTarget.ref.group.getWorldPosition(_tmpVecA)
      }
      hs.worldX = _tmpVecA.x
      hs.worldY = _tmpVecA.y
      hs.worldZ = _tmpVecA.z
      hs.vfxX = _tmpVecA.x
      hs.vfxY = _tmpVecA.y + 1.85
      hs.vfxZ = _tmpVecA.z
    } else if (hs.dynamicTarget.kind === 'villager') {
      const p = hs.dynamicTarget.ref.position ?? hs.dynamicTarget.ref.root.position
      hs.worldX = p.x
      hs.worldY = p.y
      hs.worldZ = p.z
      hs.vfxX = p.x
      hs.vfxY = p.y + 1.9
      hs.vfxZ = p.z
    } else if (hs.dynamicTarget.kind === 'fauna') {
      hs.dynamicTarget.ref.updateWorldMatrix(true, false)
      hs.dynamicTarget.ref.getWorldPosition(_tmpVecA)
      hs.worldX = _tmpVecA.x
      hs.worldY = _tmpVecA.y
      hs.worldZ = _tmpVecA.z
      hs.vfxX = _tmpVecA.x
      hs.vfxY = _tmpVecA.y + (hs.spatialEffect === 'pet_buffalo' ? 1.55 : 0.95)
      hs.vfxZ = _tmpVecA.z
    }

    spawnBespokeInteractionVfx(hs)

    if (hs.linkedContactPropId) {
      const cp = contactPropById.get(hs.linkedContactPropId)
      if (cp) {
        exciteContactSpring(cp, hs.worldX + 0.5, hs.worldZ + 0.5, 5.4, false)
      }
    }

    effectWorldPos.x = hs.vfxX
    effectWorldPos.y = hs.vfxY
    effectWorldPos.z = hs.vfxZ

    poseTargetWorldPos.x = hs.vfxX
    poseTargetWorldPos.y = hs.worldY
    poseTargetWorldPos.z = hs.vfxZ

    // Invoke structured mechanical & social callbacks
    if (hs.actionKind === 'toggle_mill_sluice') {
      options.onToggleMillSluice?.(hs.id)
    } else if (hs.actionKind === 'stoke_forge_bellows') {
      options.onStokeForgeBellows?.(hs.id)
    } else if (hs.actionKind === 'toggle_powerhouse_cutaway') {
      options.onToggleCutaway?.(hs.id)
    } else if (hs.actionKind === 'adjust_dam_gates') {
      options.onAdjustDamGates?.(hs.id)
    } else if (hs.actionKind === 'greet_villager') {
      options.onGreetVillager?.(hs.id, hs.worldX, hs.worldZ)
    } else if (hs.actionKind === 'greet_artisan') {
      options.onGreetArtisan?.(hs.id, hs.worldX, hs.worldZ)
    } else if (hs.actionKind === 'pet_fauna') {
      options.onInteractFauna?.(
        hs.id,
        hs.spatialEffect === 'pet_buffalo' ? 'buffalo' : 'dog',
        hs.worldX,
        hs.worldZ
      )
    }

    options.onPlaySpatialEffect?.(hs.spatialEffect, effectWorldPos, hs.id)
    options.onPlayerInteractPose?.(poseTargetWorldPos, hs.pose, hs.id)

    return {
      hotspotId: hs.id,
      title: hs.title,
      actionLabel: hs.actionLabel,
      actionKind: hs.actionKind,
      spatialEffect: hs.spatialEffect,
      pose: hs.pose,
      worldX: hs.worldX,
      worldY: hs.worldY,
      worldZ: hs.worldZ,
    }
  }

  const triggerActiveInteraction = (): InteractiveTriggerResult | null => {
    if (!activeHotspot) return null
    return executeHotspotTrigger(activeHotspot, false)
  }

  const triggerInteractionById = (
    id: string,
    bypassCooldown = false
  ): InteractiveTriggerResult | null => {
    const hs = hotspotById.get(id)
    if (!hs) return null
    return executeHotspotTrigger(hs, bypassCooldown)
  }

  // --------------------------------------------------------------------------
  // 7. Per-Frame Zero-GC Update Loop
  // --------------------------------------------------------------------------

  const update = (frame: InteractiveWorldFrameInput): void => {
    const dt = Math.max(0.0, Math.min(0.05, frame.dt))
    currentElapsedSec = frame.elapsedSec
    currentWetness = Math.max(
      frame.wetness ?? 0,
      frame.rainIntensity ?? 0,
      sharedUniforms?.uWetness.value ?? 0
    )

    // Register any newly spawned simulation villagers dynamically
    const dynamicVillagers = options.getVillagers?.()
    if (dynamicVillagers && dynamicVillagers.length > 0) {
      syncVillagerHotspots(dynamicVillagers)
    }

    const player = frame.player

    // 7A. Sync reactive foliage/grass bending uniform `uInteractorPos`
    if (syncFoliageInteractorUniform && sharedUniforms) {
      if (player.active) {
        const bendR = player.isRunning
          ? DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M * 1.15
          : DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M
        setGhibliFoliageInteractor(sharedUniforms, player.x, player.y, player.z, true, bendR)
      } else if (dynamicVillagers && dynamicVillagers.length > 0) {
        // Fallback when no player is dropped: use villager closest to camera (or first villager)
        let bestV = dynamicVillagers[0]
        if (frame.cameraPos) {
          let bestCamDistSq = Infinity
          for (let i = 0; i < dynamicVillagers.length; i++) {
            const v = dynamicVillagers[i]
            const vp = v.position ?? v.root.position
            const dSq =
              (vp.x - frame.cameraPos.x) * (vp.x - frame.cameraPos.x) +
              (vp.z - frame.cameraPos.z) * (vp.z - frame.cameraPos.z)
            if (dSq < bestCamDistSq) {
              bestCamDistSq = dSq
              bestV = v
            }
          }
        }
        const vp = bestV.position ?? bestV.root.position
        setGhibliFoliageInteractor(
          sharedUniforms,
          vp.x,
          vp.y,
          vp.z,
          true,
          DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M * 0.92
        )
      } else {
        setGhibliFoliageInteractor(sharedUniforms, 0, 0, 0, false, 0)
      }
    }

    // 7B. Automatic Locomotion Micro-VFX & Physical Contact Brush Detection
    if (player.active) {
      const moveStepM = prevPlayerActive
        ? Math.hypot(player.x - prevPlayerX, player.z - prevPlayerZ)
        : 0
      const inferredSpeed = dt > 1e-4 ? moveStepM / dt : 0
      const speedMps = player.speedMps !== undefined ? player.speedMps : inferredSpeed
      const isRunning = Boolean(player.isRunning) || speedMps >= 4.15
      const isGrounded =
        player.isGrounded !== undefined ? player.isGrounded : (player.jumpOffsetY ?? 0) <= 0.04

      // Detect jump landing transition if explicit callback wasn't just fired
      if (
        prevPlayerActive &&
        !prevWasGrounded &&
        isGrounded &&
        currentElapsedSec - lastExplicitFootstepSec > 0.1
      ) {
        emitFootstepMicroVfx('jump_land', player.x, player.y, player.z)
      }

      // Detect sharp yaw pivot turn while running/jogging
      if (
        prevPlayerActive &&
        isGrounded &&
        speedMps >= 2.2 &&
        player.yawRad !== undefined &&
        dt > 1e-4
      ) {
        const turnRate = Math.abs(wrapAngleDelta(player.yawRad, prevPlayerYaw)) / dt
        if (turnRate >= 2.75 && currentElapsedSec - lastTurnBurstSec >= 0.34) {
          lastTurnBurstSec = currentElapsedSec
          emitFootstepMicroVfx('run_step', player.x, player.y, player.z)
        }
      }

      // Automatic stride-cadence dust/ripples when running or walking near water/rain
      if (isGrounded && speedMps >= 0.65 && currentElapsedSec - lastExplicitFootstepSec > 0.18) {
        strideAccumM += moveStepM > 0 ? moveStepM : speedMps * dt
        const strideThreshold = isRunning ? 1.55 : 1.95
        if (strideAccumM >= strideThreshold) {
          strideAccumM %= strideThreshold
          emitFootstepMicroVfx(isRunning ? 'run_step' : 'step', player.x, player.y, player.z)
        }
      } else if (speedMps < 0.2) {
        strideAccumM = 0
      }

      // Brush-through / physical contact check (`<= 1.8m`) when player moves near props
      const playerMoved = !prevPlayerActive || moveStepM > 0.004 || speedMps > 0.25
      if (playerMoved) {
        for (let i = 0; i < contactProps.length; i++) {
          const cp = contactProps[i]
          const distXZ = Math.hypot(player.x - cp.worldX, player.z - cp.worldZ)
          if (
            distXZ <= cp.brushRadiusM &&
            Math.abs(player.y - cp.worldY) <= 3.6 &&
            currentElapsedSec - cp.lastFoleySec >= contactCooldownSec
          ) {
            const proximityGain = 1.0 - distXZ / Math.max(0.25, cp.brushRadiusM)
            const speedBoost = Math.min(1.6, 0.65 + speedMps * 0.22)
            exciteContactSpring(
              cp,
              player.x,
              player.z,
              (3.8 + 2.8 * proximityGain) * speedBoost,
              true
            )
          }
        }
      }

      prevPlayerActive = true
      prevPlayerX = player.x
      prevPlayerZ = player.z
      prevPlayerYaw = player.yawRad ?? prevPlayerYaw
      prevWasGrounded = isGrounded
    } else {
      prevPlayerActive = false
      prevWasGrounded = true
      strideAccumM = 0
    }

    // 7C. Step Damped Harmonic Oscillators (`d²θ/dt² = -ω₀²θ - 2ζω₀ dθ/dt`) Non-Destructively
    if (dt > 0) {
      for (let i = 0; i < contactProps.length; i++) {
        const cp = contactProps[i]
        if (
          Math.abs(cp.anglePos) < 1e-5 &&
          Math.abs(cp.angleVel) < 1e-5 &&
          cp.appliedRotX === 0 &&
          cp.appliedRotZ === 0
        ) {
          continue
        }

        const kStiff = cp.omega0 * cp.omega0
        const cDamp = 2.0 * cp.zeta * cp.omega0
        const accel = -kStiff * cp.anglePos - cDamp * cp.angleVel
        cp.angleVel += accel * dt
        cp.anglePos += cp.angleVel * dt

        if (Math.abs(cp.anglePos) < 5e-4 && Math.abs(cp.angleVel) < 4e-3) {
          cp.anglePos = 0
          cp.angleVel = 0
          cp.target.rotation.x -= cp.appliedRotX
          cp.target.rotation.z -= cp.appliedRotZ
          cp.appliedRotX = 0
          cp.appliedRotZ = 0
          if (cp.scaleCaptured) {
            cp.target.scale.set(cp.baseScaleX, cp.baseScaleY, cp.baseScaleZ)
          }
        } else {
          const newRotX = cp.anglePos * cp.axisX * cp.maxTiltRad
          const newRotZ = cp.anglePos * cp.axisZ * cp.maxTiltRad
          cp.target.rotation.x += newRotX - cp.appliedRotX
          cp.target.rotation.z += newRotZ - cp.appliedRotZ
          cp.appliedRotX = newRotX
          cp.appliedRotZ = newRotZ

          if (cp.scaleCaptured) {
            const jiggle = cp.anglePos * cp.scalePulseAmp
            cp.target.scale.set(
              cp.baseScaleX * (1.0 - jiggle * 0.45),
              cp.baseScaleY * (1.0 + jiggle),
              cp.baseScaleZ * (1.0 - jiggle * 0.45)
            )
          }
        }

        if (!cp.target.matrixAutoUpdate) {
          cp.target.updateMatrix()
        }
      }
    }

    // 7D. Update Dynamic Hotspot Positions & Select Nearest Proximity Hotspot (`<= 4.5m`)
    activeHotspot = null
    activeHotspotDistM = Infinity

    if (player.active) {
      let bestWeightedScore = Infinity
      for (let i = 0; i < hotspots.length; i++) {
        const hs = hotspots[i]
        if (hs.dynamicTarget.kind === 'villager') {
          if (!hs.dynamicTarget.ref.root.visible) continue
          const vp = hs.dynamicTarget.ref.position ?? hs.dynamicTarget.ref.root.position
          hs.worldX = vp.x
          hs.worldY = vp.y
          hs.worldZ = vp.z
          hs.vfxX = vp.x
          hs.vfxY = vp.y + 1.9
          hs.vfxZ = vp.z
        } else if (hs.dynamicTarget.kind === 'fauna') {
          if (!hs.dynamicTarget.ref.visible) continue
          hs.dynamicTarget.ref.getWorldPosition(_tmpVecA)
          hs.worldX = _tmpVecA.x
          hs.worldY = _tmpVecA.y
          hs.worldZ = _tmpVecA.z
          hs.vfxX = _tmpVecA.x
          hs.vfxY = _tmpVecA.y + (hs.spatialEffect === 'pet_buffalo' ? 1.55 : 0.95)
          hs.vfxZ = _tmpVecA.z
        } else if (hs.dynamicTarget.kind === 'artisan') {
          if (!hs.dynamicTarget.ref.group.visible) continue
        }

        const dy = Math.abs(player.y - hs.worldY)
        if (dy > 4.2) continue

        const distXZ = Math.hypot(player.x - hs.worldX, player.z - hs.worldZ)
        if (distXZ <= proximityRadiusM) {
          const weighted = distXZ - hs.priorityBiasM
          if (weighted < bestWeightedScore) {
            bestWeightedScore = weighted
            activeHotspot = hs
            activeHotspotDistM = distXZ
          }
        }
      }
    }

    // 7E. Update 3D Warm-Ivory & Jade Focus Ring (`visible = false` in `?capture=1` unless active!)
    if (activeHotspot && (!isCaptureMode || player.active)) {
      focusRingGroup.visible = true
      focusRingGroup.position.set(
        activeHotspot.worldX,
        activeHotspot.worldY + 0.04,
        activeHotspot.worldZ
      )
      const pulse = 1.0 + Math.sin(currentElapsedSec * 3.1) * 0.045
      focusRingGroup.scale.set(pulse, 1.0, pulse)
      focusRingGroup.rotation.y = currentElapsedSec * 0.36
    } else {
      focusRingGroup.visible = false
    }

    // 7F. Step All 5 Zero-GC InstancedMesh Particle Pools (tight bounding spheres + idle hide)
    if (dt > 0) {
      // 1. Dust puffs
      if (dustPuffMesh.visible) {
        let dustDirty = false
        let activeCount = 0
        let minX = Infinity
        let maxX = -Infinity
        let minY = Infinity
        let maxY = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity
        let maxPad = 0.5
        for (let i = 0; i < MAX_DUST_PUFFS; i++) {
          if (!dustActive[i]) continue
          dustDirty = true
          dustAge[i] += dt
          if (dustAge[i] >= dustLife[i]) {
            dustActive[i] = 0
            dustPuffMesh.setMatrixAt(i, _parkedMat4)
            continue
          }
          activeCount++
          const u = dustAge[i] / dustLife[i]
          const drag = Math.exp(-3.4 * dt)
          dustVx[i] *= drag
          dustVz[i] *= drag
          dustPx[i] += dustVx[i] * dt
          dustPy[i] += dustVy[i] * dt
          dustPz[i] += dustVz[i] * dt
          const px = dustPx[i]
          const py = dustPy[i]
          const pz = dustPz[i]
          if (px < minX) minX = px
          if (px > maxX) maxX = px
          if (py < minY) minY = py
          if (py > maxY) maxY = py
          if (pz < minZ) minZ = pz
          if (pz > maxZ) maxZ = pz
          const billow = Math.sin(u * Math.PI) * (0.45 + 0.85 * u) * dustBaseScale[i]
          if (billow > maxPad) maxPad = billow
          _tmpPos.set(px, py, pz)
          _tmpEuler.set(0, u * 1.4, 0)
          _tmpQuat.setFromEuler(_tmpEuler)
          _tmpScale.set(billow, billow * 0.72, billow)
          _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale)
          dustPuffMesh.setMatrixAt(i, _tmpMat4)
        }
        if (dustDirty) dustPuffMesh.instanceMatrix.needsUpdate = true
        dustPuffMesh.visible = activeCount > 0
        if (activeCount > 0 && dustPuffMesh.boundingSphere) {
          dustPuffMesh.boundingSphere.center.set(
            0.5 * (minX + maxX),
            0.5 * (minY + maxY),
            0.5 * (minZ + maxZ)
          )
          dustPuffMesh.boundingSphere.radius =
            0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) + maxPad + 0.5
        }
      }

      // 2. Water ripples
      if (waterRippleMesh.visible) {
        let ripDirty = false
        let activeCount = 0
        let minX = Infinity
        let maxX = -Infinity
        let minY = Infinity
        let maxY = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity
        let maxPad = 0.5
        for (let i = 0; i < MAX_WATER_RIPPLES; i++) {
          if (!ripActive[i]) continue
          ripDirty = true
          ripAge[i] += dt
          if (ripAge[i] < 0) {
            activeCount++
            const px = ripPx[i]
            const py = ripPy[i]
            const pz = ripPz[i]
            if (px < minX) minX = px
            if (px > maxX) maxX = px
            if (py < minY) minY = py
            if (py > maxY) maxY = py
            if (pz < minZ) minZ = pz
            if (pz > maxZ) maxZ = pz
            if (ripEndR[i] > maxPad) maxPad = ripEndR[i]
            waterRippleMesh.setMatrixAt(i, _parkedMat4)
            continue
          }
          if (ripAge[i] >= ripLife[i]) {
            ripActive[i] = 0
            waterRippleMesh.setMatrixAt(i, _parkedMat4)
            continue
          }
          activeCount++
          const u = ripAge[i] / ripLife[i]
          const radius = ripStartR[i] + (ripEndR[i] - ripStartR[i]) * (1.0 - (1.0 - u) * (1.0 - u))
          const thinFade = Math.max(0.02, 1.0 - u)
          const px = ripPx[i]
          const py = ripPy[i]
          const pz = ripPz[i]
          if (px < minX) minX = px
          if (px > maxX) maxX = px
          if (py < minY) minY = py
          if (py > maxY) maxY = py
          if (pz < minZ) minZ = pz
          if (pz > maxZ) maxZ = pz
          if (radius > maxPad) maxPad = radius
          _tmpPos.set(px, py, pz)
          _tmpQuat.identity()
          _tmpScale.set(radius, thinFade, radius)
          _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale)
          waterRippleMesh.setMatrixAt(i, _tmpMat4)
        }
        if (ripDirty) waterRippleMesh.instanceMatrix.needsUpdate = true
        waterRippleMesh.visible = activeCount > 0
        if (activeCount > 0 && waterRippleMesh.boundingSphere) {
          waterRippleMesh.boundingSphere.center.set(
            0.5 * (minX + maxX),
            0.5 * (minY + maxY),
            0.5 * (minZ + maxZ)
          )
          waterRippleMesh.boundingSphere.radius =
            0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) + maxPad + 0.5
        }
      }

      // 3. Bespoke 3D Gouache Motes
      if (vfxMoteMesh.visible) {
        let moteDirty = false
        let activeCount = 0
        let minX = Infinity
        let maxX = -Infinity
        let minY = Infinity
        let maxY = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity
        let maxPad = 0.5
        for (let i = 0; i < MAX_VFX_MOTES; i++) {
          if (!moteActive[i]) continue
          moteDirty = true
          moteAge[i] += dt
          if (moteAge[i] >= moteLife[i]) {
            moteActive[i] = 0
            vfxMoteMesh.setMatrixAt(i, _parkedMat4)
            continue
          }
          activeCount++
          const u = moteAge[i] / moteLife[i]
          const st = moteStyle[i]
          const swirl =
            st === 2 || st === 3 ? Math.sin(currentElapsedSec * 5.2 + motePhase[i]) * 0.42 : 0.0
          motePx[i] += (moteVx[i] + swirl) * dt
          motePy[i] += moteVy[i] * dt
          motePz[i] += (moteVz[i] + Math.cos(currentElapsedSec * 4.8 + motePhase[i]) * 0.22 * (st === 2 ? 1 : 0)) * dt

          if (st === 0) {
            // Steam expands gently as it rises, then shrinks softly to 0
            moteVx[i] *= Math.exp(-1.8 * dt)
            moteVz[i] *= Math.exp(-1.8 * dt)
          } else if (st === 1) {
            // Embers decelerate slightly with warm flicker
            moteVy[i] -= 0.45 * dt
          }

          const env =
            st === 0
              ? Math.sin(Math.pow(u, 0.7) * Math.PI) * (0.6 + 0.9 * u)
              : Math.sin(u * Math.PI)
          const sc = Math.max(0.01, env * moteBaseScale[i])
          const px = motePx[i]
          const py = motePy[i]
          const pz = motePz[i]
          if (px < minX) minX = px
          if (px > maxX) maxX = px
          if (py < minY) minY = py
          if (py > maxY) maxY = py
          if (pz < minZ) minZ = pz
          if (pz > maxZ) maxZ = pz
          if (sc > maxPad) maxPad = sc
          _tmpPos.set(px, py, pz)
          _tmpEuler.set(u * 2.1, motePhase[i] + u * 3.0, st === 4 ? 0.6 : 0)
          _tmpQuat.setFromEuler(_tmpEuler)
          _tmpScale.set(sc, st === 4 ? sc * 0.45 : sc, sc)
          _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale)
          vfxMoteMesh.setMatrixAt(i, _tmpMat4)
        }
        if (moteDirty) vfxMoteMesh.instanceMatrix.needsUpdate = true
        vfxMoteMesh.visible = activeCount > 0
        if (activeCount > 0 && vfxMoteMesh.boundingSphere) {
          vfxMoteMesh.boundingSphere.center.set(
            0.5 * (minX + maxX),
            0.5 * (minY + maxY),
            0.5 * (minZ + maxZ)
          )
          vfxMoteMesh.boundingSphere.radius =
            0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) + maxPad + 0.5
        }
      }

      // 4. Acoustic / Chime Ring Waves
      if (vfxRingWaveMesh.visible) {
        let waveDirty = false
        let activeCount = 0
        let minX = Infinity
        let maxX = -Infinity
        let minY = Infinity
        let maxY = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity
        let maxPad = 0.8
        for (let i = 0; i < MAX_RING_WAVES; i++) {
          if (!waveActive[i]) continue
          waveDirty = true
          waveAge[i] += dt
          if (waveAge[i] < 0) {
            activeCount++
            const px = wavePx[i]
            const py = wavePy[i]
            const pz = wavePz[i]
            if (px < minX) minX = px
            if (px > maxX) maxX = px
            if (py < minY) minY = py
            if (py > maxY) maxY = py
            if (pz < minZ) minZ = pz
            if (pz > maxZ) maxZ = pz
            if (waveEndR[i] > maxPad) maxPad = waveEndR[i]
            vfxRingWaveMesh.setMatrixAt(i, _parkedMat4)
            continue
          }
          if (waveAge[i] >= waveLife[i]) {
            waveActive[i] = 0
            vfxRingWaveMesh.setMatrixAt(i, _parkedMat4)
            continue
          }
          activeCount++
          const u = waveAge[i] / waveLife[i]
          wavePy[i] += waveVy[i] * dt
          const rad = waveStartR[i] + (waveEndR[i] - waveStartR[i]) * (1.0 - (1.0 - u) * (1.0 - u))
          const ringThick = Math.max(0.02, Math.sin((1.0 - u * 0.85) * Math.PI * 0.5))
          const px = wavePx[i]
          const py = wavePy[i]
          const pz = wavePz[i]
          if (px < minX) minX = px
          if (px > maxX) maxX = px
          if (py < minY) minY = py
          if (py > maxY) maxY = py
          if (pz < minZ) minZ = pz
          if (pz > maxZ) maxZ = pz
          if (rad > maxPad) maxPad = rad
          _tmpPos.set(px, py, pz)
          _tmpQuat.identity()
          _tmpScale.set(rad, ringThick, rad)
          _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale)
          vfxRingWaveMesh.setMatrixAt(i, _tmpMat4)
        }
        if (waveDirty) vfxRingWaveMesh.instanceMatrix.needsUpdate = true
        vfxRingWaveMesh.visible = activeCount > 0
        if (activeCount > 0 && vfxRingWaveMesh.boundingSphere) {
          vfxRingWaveMesh.boundingSphere.center.set(
            0.5 * (minX + maxX),
            0.5 * (minY + maxY),
            0.5 * (minZ + maxZ)
          )
          vfxRingWaveMesh.boundingSphere.radius =
            0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) + maxPad + 0.5
        }
      }

      // 5. Leaping Golden River Carp Arc
      if (leapingFishMesh.visible) {
        let fishDirty = false
        let activeCount = 0
        let minX = Infinity
        let maxX = -Infinity
        let minY = Infinity
        let maxY = -Infinity
        let minZ = Infinity
        let maxZ = -Infinity
        for (let i = 0; i < MAX_LEAPING_FISH; i++) {
          if (!fishActive[i]) continue
          fishDirty = true
          fishAge[i] += dt
          if (fishAge[i] < 0) {
            activeCount++
            const fx = fishStartX[i]
            const fy = fishStartY[i]
            const fz = fishStartZ[i]
            if (fx < minX) minX = fx
            if (fx > maxX) maxX = fx
            if (fy < minY) minY = fy
            if (fy > maxY) maxY = fy
            if (fz < minZ) minZ = fz
            if (fz > maxZ) maxZ = fz
            leapingFishMesh.setMatrixAt(i, _parkedMat4)
            continue
          }
          if (fishAge[i] >= fishLife[i]) {
            fishActive[i] = 0
            leapingFishMesh.setMatrixAt(i, _parkedMat4)
            if (!fishSplashed[i]) {
              fishSplashed[i] = 1
              spawnSingleWaterRipple(
                fishEndX[i],
                fishStartY[i],
                fishEndZ[i],
                0.2,
                1.85,
                0.95,
                0,
                0.5
              )
            }
            continue
          }
          activeCount++
          const u = fishAge[i] / fishLife[i]
          const fx = fishStartX[i] + (fishEndX[i] - fishStartX[i]) * u
          const fz = fishStartZ[i] + (fishEndZ[i] - fishStartZ[i]) * u
          const fy = fishStartY[i] + 4.0 * fishApexH[i] * u * (1.0 - u)
          if (fx < minX) minX = fx
          if (fx > maxX) maxX = fx
          if (fy < minY) minY = fy
          if (fy > maxY) maxY = fy
          if (fz < minZ) minZ = fz
          if (fz > maxZ) maxZ = fz

          const dx = fishEndX[i] - fishStartX[i]
          const dz = fishEndZ[i] - fishStartZ[i]
          const dyDu = 4.0 * fishApexH[i] * (1.0 - 2.0 * u)
          const horizLen = Math.hypot(dx, dz) || 1.0
          const yaw = Math.atan2(dx, dz) + Math.sin(u * 24.0) * 0.14
          const pitch = -Math.atan2(dyDu, horizLen)

          _tmpPos.set(fx, fy, fz)
          _tmpEuler.set(pitch, yaw, 0, 'YXZ')
          _tmpQuat.setFromEuler(_tmpEuler)
          const sc = Math.min(1.0, Math.sin(u * Math.PI) * 2.4)
          _tmpScale.set(sc, sc, sc)
          _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale)
          leapingFishMesh.setMatrixAt(i, _tmpMat4)
        }
        if (fishDirty) leapingFishMesh.instanceMatrix.needsUpdate = true
        leapingFishMesh.visible = activeCount > 0
        if (activeCount > 0 && leapingFishMesh.boundingSphere) {
          leapingFishMesh.boundingSphere.center.set(
            0.5 * (minX + maxX),
            0.5 * (minY + maxY),
            0.5 * (minZ + maxZ)
          )
          leapingFishMesh.boundingSphere.radius =
            0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) + 1.0
        }
      }
    }
  }

  const getActivePrompt = (): InteractivePromptSnapshot | null => {
    if (!activeHotspot) return null
    promptSnapshot.id = activeHotspot.id
    promptSnapshot.title = activeHotspot.title
    promptSnapshot.actionLabel = activeHotspot.actionLabel
    promptSnapshot.icon = activeHotspot.icon
    promptSnapshot.category = activeHotspot.category
    promptSnapshot.worldX = activeHotspot.worldX
    promptSnapshot.worldY = activeHotspot.worldY
    promptSnapshot.worldZ = activeHotspot.worldZ
    promptSnapshot.distanceM = activeHotspotDistM
    return promptSnapshot
  }

  const pickHotspotAtNDC = (
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    maxNdcDist = 0.095
  ): InteractivePromptSnapshot | null => {
    let bestHs: InteractiveHotspotRecord | null = null
    let bestNdcSq = maxNdcDist * maxNdcDist
    for (let i = 0; i < hotspots.length; i++) {
      const hs = hotspots[i]
      _tmpVecA.set(hs.worldX, hs.worldY + 1.0, hs.worldZ).project(camera)
      if (_tmpVecA.z < -1 || _tmpVecA.z > 1) continue
      const dx = _tmpVecA.x - ndcX
      const dy = _tmpVecA.y - ndcY
      const dSq = dx * dx + dy * dy
      if (dSq < bestNdcSq) {
        bestNdcSq = dSq
        bestHs = hs
      }
    }
    if (!bestHs) return null
    return {
      id: bestHs.id,
      title: bestHs.title,
      actionLabel: bestHs.actionLabel,
      icon: bestHs.icon,
      category: bestHs.category,
      worldX: bestHs.worldX,
      worldY: bestHs.worldY,
      worldZ: bestHs.worldZ,
      distanceM: activeHotspot?.id === bestHs.id ? activeHotspotDistM : 0,
    }
  }

  const countActive = (arr: Uint8Array): number => {
    let c = 0
    for (let i = 0; i < arr.length; i++) {
      if (arr[i]) c++
    }
    return c
  }

  const getDiagnostics = (): InteractiveEffectsDiagnostics => {
    let activeSpringCount = 0
    for (let i = 0; i < contactProps.length; i++) {
      const cp = contactProps[i]
      if (Math.abs(cp.anglePos) > 1e-4 || Math.abs(cp.angleVel) > 1e-3) {
        activeSpringCount++
      }
    }
    return {
      hotspotCount: hotspots.length,
      contactPropCount: contactProps.length,
      activePromptId: activeHotspot?.id ?? null,
      activePromptLabel: activeHotspot?.actionLabel ?? null,
      focusRingVisible: focusRingGroup.visible,
      activeDustCount: countActive(dustActive),
      activeRippleCount: countActive(ripActive),
      activeVfxMoteCount: countActive(moteActive),
      activeRingWaveCount: countActive(waveActive),
      activeLeapingFishCount: countActive(fishActive),
      activeSpringCount,
      totalInteractionsTriggered,
      totalContactImpulses,
    }
  }

  const dispose = (): void => {
    // Cleanly remove any active spring deltas from external scene objects
    for (let i = 0; i < contactProps.length; i++) {
      const cp = contactProps[i]
      if (cp.appliedRotX !== 0 || cp.appliedRotZ !== 0) {
        cp.target.rotation.x -= cp.appliedRotX
        cp.target.rotation.z -= cp.appliedRotZ
        cp.appliedRotX = 0
        cp.appliedRotZ = 0
      }
      if (cp.scaleCaptured) {
        cp.target.scale.set(cp.baseScaleX, cp.baseScaleY, cp.baseScaleZ)
      }
    }
    for (let i = 0; i < geometriesToDispose.length; i++) {
      geometriesToDispose[i].dispose()
    }
    geometriesToDispose.length = 0
    for (let i = 0; i < materialsToDispose.length; i++) {
      materialsToDispose[i].dispose()
    }
    materialsToDispose.length = 0
    group.clear()
    if (group.parent) {
      group.parent.remove(group)
    }
  }

  return {
    group,
    hotspots,
    contactProps,
    update,
    getActivePrompt,
    triggerActiveInteraction,
    triggerInteractionById,
    handleFootstepOrLand,
    notifyObstacleBump,
    pickHotspotAtNDC,
    getDiagnostics,
    dispose,
  }
}
