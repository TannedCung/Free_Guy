/**
 * Na Hang Hydroelectric Dam & Tày–Dao Valley — Consolidated Avian, Aquatic Piscine &
 * Lepidoptera Fauna Facade & 4-Angle Courtyard/Stream Showcase (`NaHangBirdsAndFauna.ts`).
 *
 * 100% of species anatomical sculpting, procedural Kazuo Oga matte-gouache CanvasTextures,
 * 3-joint reversed-hock avian leg kinematics, avian head-fixation thrust-and-hold walks,
 * 3-joint cambered soaring flight wings, 5-segment carangiform fish waves, burst-and-coast
 * schooling, mother-hen + trailing-chicks boid foraging, and `Papilio paris` flower-hop
 * butterfly flight route cleanly through `../fauna_studio/`.
 *
 * Preserves 100% backward export compatibility for `KineticCorridors.ts`, `TurntableHarness.tsx`,
 * `WorldAssembly.ts`, `FaunaStudio.test.ts`, and `validate_world.ts`.
 */
import * as THREE from 'three'
import {
  disposeHydratedGlbClone,
  hydrateAaaLandmarkGroup,
} from '../SharedGlbAssetRegistry'
import type { AaaAnimationController } from '../AaaGlbRuntime'
import { type GhibliShaderUniforms } from '../GhibliMaterials'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import {
  applyOutwardSphericalGouacheNormals,
  buildCarangiformFishStudioRig,
  buildHighlandPoultryStudioRig,
  buildPapilioButterflyStudioRig,
  buildSoaringEgretStudioRig,
  buildStreamDuckStudioRig,
  buildWadingEgretStudioRig,
  createDeterministicAvianRng,
  createOutwardVerticalLathe,
  getAvianShankScuteTexture,
  getDuckPlumageGouacheTexture,
  getFishScaleGouacheTexture,
  getPapilioParisWingTexture,
  getRoosterPlumageTexture,
  weldPositionSmoothNormals,
} from '../fauna_studio/AvianAndAquaticAtelier'
import {
  faunaClamp,
  faunaExpDamp,
  faunaExpDampAngle,
  solveAvianMotionZeroGC,
  solveButterflyMotionZeroGC,
  solveCarangiformFishZeroGC,
} from '../fauna_studio/FaunaMotionEngine'
import {
  computeTerrainAxleSlopeZeroGC,
  createBurstAndCoastFishMemberState,
  createFlowerHopButterflyMemberState,
  createHenAndChicksForagingState,
  sampleClosedSplineCurvatureZeroGC,
  stepBurstAndCoastFishZeroGC,
  stepFlowerHopButterflyZeroGC,
  stepHenAndChicksForagingZeroGC,
} from '../fauna_studio/FaunaMovementEcology'
import {
  createFaunaTracker,
  disposeFaunaTracker,
  enforceFaunaGouache,
  makeFaunaGouacheMat,
  trackFaunaGeo,
  type AvianAnatomicalLeg,
  type AvianBehaviorMode,
  type AvianMotionParams,
  type AvianStudioRig,
  type AvianWingChain,
  type BurstAndCoastFishMemberState,
  type ButterflyLepidopteraRig,
  type CarangiformFishRig,
  type FlowerHopButterflyMemberState,
  type HenAndChicksForagingState,
} from '../fauna_studio/FaunaStudioContracts'

// ============================================================================
// 1. Re-Export Shared Fauna Studio Textures, Builders & Types
// ============================================================================

export {
  buildCarangiformFishStudioRig,
  buildHighlandPoultryStudioRig,
  buildPapilioButterflyStudioRig,
  buildSoaringEgretStudioRig,
  buildStreamDuckStudioRig,
  buildWadingEgretStudioRig,
  getAvianShankScuteTexture,
  getDuckPlumageGouacheTexture,
  getFishScaleGouacheTexture,
  getPapilioParisWingTexture,
  getRoosterPlumageTexture,
  weldPositionSmoothNormals,
}

export type {
  AvianAnatomicalLeg,
  AvianBehaviorMode,
  AvianMotionParams,
  AvianStudioRig,
  AvianWingChain,
  ButterflyLepidopteraRig,
  CarangiformFishRig,
}

// ============================================================================
// 2. ObjectSculptSpec Export (1:1 Mapped to sculpt_spec.json & Named Nodes)
// ============================================================================

export const NAHANG_FAUNA_SHOWCASE_SPEC: ObjectSculptSpec = {
  objectId: 'nahang_poultry_egret_fauna',
  realWorldName:
    'Đàn Gà Bản, Vịt Bầu Suối, Cò Trắng Sông Gâm, Cá Lăng & Bướm Phượng Xanh Na Hang',
  boundsM: [7.8, 2.8, 6.0],
  topologyClasses: {
    courtyardRiverbankDioramaBase: 'swept-channel',
    roosterHackleAndCombRig: 'lathe-cylindrical',
    roosterSickleTailAndScaledLegs: 'swept-channel',
    motherHenAndGoldenChicksFlock: 'instanced-repetition',
    northernStreamDucksAndRipples: 'lathe-cylindrical',
    wadingWhiteEgretsSNeck: 'swept-channel',
    soaringCamberedWingEgret: 'curved-ribbon',
    sinuousCaLangCatfishRig: 'lathe-cylindrical',
    sinuousGoldenCarpSchool: 'swept-channel',
    papilioParisButterflySwarm: 'curved-ribbon',
  },
  detailInventory: {
    courtyardRiverbankDioramaBase:
      '7.8m × 6.0m half-homestead earthen/grassy courtyard & half-crystal-jade Sông Gâm stream channel with mossy limestone cobbles, bamboo paddy tray, normal-transferred wildflower shrubs, and slope-safe y = -2.2m .. 0m foundation skirt',
    roosterHackleAndCombRig:
      'Highland Gà trống bản rooster (ref_03.jpg) with boat-keel torso, layered golden-ochre hackle lance cape, cascading saddle feathers, speckled breast via getRoosterPlumageTexture(), 5-point crimson comb, pale earlobes, swinging wattles, blinking eyelids, and articulated beak',
    roosterSickleTailAndScaledLegs:
      '7-plume parabolic TubeGeometry sickle tail in snow-ivory & iridescent viridian-black plus 3-joint reversed-hock scaled legs (tibiotarsus -> reversed hock -> yellow/ivory tarsus + rooster spur -> 3 splaying front toes + hallux) flush at y = 0.000m',
    motherHenAndGoldenChicksFlock:
      'Warm russet-chestnut Gà mái hoa mơ mother hen + 4 normal-transferred downy golden-cream Gà con chicks (ref_01.jpg) executing avian head-fixation thrust-and-hold walks, earth scratching, 7 Hz grain pecking, and cohesive boid-lite trailing scurry',
    northernStreamDucksAndRipples:
      'Pair of buoyant Vịt bầu suối stream ducks (mallard-viridian white-ringed drake with twin upturned tail curls & mottled warm-buff hen) with alternating submerged orange webbed paddles (paddleL/R), tail-wag shakes, dabbling tip-ups, and dual foamCream V-wake chevrons',
    wadingWhiteEgretsSNeck:
      'Pair of Egretta garzetta Cò trắng wading egrets (ref_04.jpg) with lacy dorsal aigrettes, occipital crest plumes, 3-joint S-curve necks (neckBase -> neckMid -> neckUpper -> headPivot), 3-joint yellow-toed wading legs, stealth stalk, fish-spear strike ripple, and swallow',
    soaringCamberedWingEgret:
      'Streamlined soaring Cò trắng with retracted S-flight neck, tucked trailing legs, and 3-joint cambered flight wings (shoulder -> ulna -> handWing) with layered coverts & 5 slotted primary finger-tip feathers blending upstroke wrist-fold into thermal glides',
    sinuousCaLangCatfishRig:
      "5-segment carangiform Cá Lăng Sông Gâm catfish (headOperculum with breathing gillL/R & 2 pairs of sweeping whisker barbels -> trunkAnt with sculling pectoralL/R -> trunkMid with dorsalFin -> caudalPeduncle with adipose fin -> forked caudalFin)",
    sinuousGoldenCarpSchool:
      "Pair of 5-segment carangiform Cá Chép Vàng golden carp textured with vermilion-gold getFishScaleGouacheTexture('golden_carp') scales swimming via quadratic nose-to-tail waves and dart -> coast -> swirl schooling",
    papilioParisButterflySwarm:
      'Swarm of 6 Bướm Phượng Xanh (Papilio paris, ref_02.jpg) swallowtail butterflies with counter-pitching thorax & segmented abdomen, scalloped forewings, turquoise-patched spooned swallowtail hindwings, clubbed antennae, coiled proboscis, and wildflower basking',
  },
  unseenSidesNote:
    'Reference photo ref_01 captures the dorsal/three-quarter view of the russet-chestnut mother hen and golden downy chicks pecking courtyard grain; ref_02 captures the full dorsal open-wing venation and markings of Papilio paris; ref_03 captures the right-front lateral profile of the highland rooster comb, wattles, golden hackle, speckled breast, white-and-viridian sickle tail, and scaled shanks; ref_04 captures the right lateral wading profile and water reflection of Egretta garzetta. Unseen bilateral flanks, ventral feather contours, ventral butterfly wing shading, submerged duck webbed paddles, and 5-segment underwater fish anatomy are reconstructed via strict bilateral biological symmetry, with a full 360-degree y = -2.2m .. 0m stone-and-earth diorama skirt.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/ref_01.jpg',
    'docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/ref_02.jpg',
    'docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/ref_03.jpg',
    'docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/ref_04.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 28,
    elevationDeg: 22,
    distanceScale: 1.62,
  },
}

// ============================================================================
// 3. Module-Scope Zero-GC Scratch Vectors
// ============================================================================

const _splinePos = new THREE.Vector3()
const _splineTan = new THREE.Vector3()

// ============================================================================
// 4. Hero Creature Group 1: Đàn Gà Bản (Rooster, Mother Hen & Golden Chicks)
// ============================================================================

export type ChickenVariant = 'rooster' | 'hen' | 'chick'

export interface SingleChickenRigOptions {
  variant?: ChickenVariant
  scale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface ChickenLegJoints extends AvianAnatomicalLeg {
  /** Backward-compatible alias for `hipPivot` */
  thigh: THREE.Group
  /** Backward-compatible alias for `hockPivot` */
  tarsus: THREE.Group
  /** Backward-compatible alias for `footPivot` */
  foot: THREE.Group
}

export interface SingleChickenRig {
  group: THREE.Group
  variant: ChickenVariant
  hipHeightM: number
  bodyPivot: THREE.Group
  neckPivot: THREE.Group
  neckMid: THREE.Group
  neckUpper: THREE.Group
  headPivot: THREE.Group
  beakUpper: THREE.Object3D | null
  beakLower: THREE.Object3D | null
  eyelidL: THREE.Object3D | null
  eyelidR: THREE.Object3D | null
  eyelids: THREE.Mesh[]
  wattlePivotL: THREE.Object3D | null
  wattlePivotR: THREE.Object3D | null
  wingL: THREE.Group
  wingR: THREE.Group
  wingChainL: AvianWingChain
  wingChainR: AvianWingChain
  tailPivot: THREE.Group
  legL: ChickenLegJoints
  legR: ChickenLegJoints
  studioRig: AvianStudioRig
  update(
    dt: number,
    elapsed: number,
    behaviorOverride?: AvianBehaviorMode,
    speedMps?: number,
    groundSlopeRad?: number,
  ): void
  dispose(): void
}

function wrapChickenLegJoints(leg: AvianAnatomicalLeg): ChickenLegJoints {
  return {
    ...leg,
    thigh: leg.hipPivot,
    tarsus: leg.hockPivot,
    foot: leg.footPivot,
  }
}

export function createSingleChickenRig(options: SingleChickenRigOptions = {}): SingleChickenRig {
  const variant: ChickenVariant = options.variant ?? 'rooster'
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 17
  const sharedUniforms = options.sharedUniforms

  const built = buildHighlandPoultryStudioRig(variant, scale, seed, sharedUniforms)
  const sr = built.studioRig
  const legL = wrapChickenLegJoints(sr.legL!)
  const legR = wrapChickenLegJoints(sr.legR!)
  const phaseOffset = (seed % 97) * 0.13

  const update = (
    dt: number,
    elapsed: number,
    behaviorOverride?: AvianBehaviorMode,
    speedMps?: number,
    groundSlopeRad = 0,
  ): void => {
    const t = elapsed + phaseOffset
    let mode: AvianBehaviorMode
    let modeTimer = t
    let effSpeed = speedMps ?? 0

    if (behaviorOverride !== undefined) {
      mode = behaviorOverride
      if (mode === 'walking' && effSpeed <= 0) {
        effSpeed = (variant === 'chick' ? 0.32 : variant === 'rooster' ? 0.42 : 0.36) * scale
      }
    } else if (variant === 'rooster') {
      const cyc = ((t % 7.4) + 7.4) % 7.4
      if (cyc < 2.2) {
        mode = 'walking'
        effSpeed = 0.40 * scale
      } else if (cyc < 4.0) {
        mode = 'rooster_crow'
        modeTimer = cyc - 2.2
      } else if (cyc < 5.6) {
        mode = 'foraging_peck'
        modeTimer = cyc - 4.0
      } else {
        mode = 'idle_lookout'
        modeTimer = cyc - 5.6
      }
    } else if (variant === 'hen') {
      const cyc = ((t % 6.8) + 6.8) % 6.8
      if (cyc < 2.2) {
        mode = 'walking'
        effSpeed = 0.36 * scale
      } else if (cyc < 3.7) {
        mode = 'ground_scratch'
        modeTimer = cyc - 2.2
      } else if (cyc < 5.5) {
        mode = 'foraging_peck'
        modeTimer = cyc - 3.7
      } else {
        mode = 'idle_lookout'
        modeTimer = cyc - 5.5
      }
    } else {
      const cyc = ((t % 5.2) + 5.2) % 5.2
      if (cyc < 2.0) {
        mode = 'walking'
        effSpeed = 0.32 * scale
      } else if (cyc < 3.9) {
        mode = 'foraging_peck'
        modeTimer = cyc - 2.0
      } else {
        mode = 'idle_lookout'
        modeTimer = cyc - 3.9
      }
    }

    solveAvianMotionZeroGC(sr, {
      dt,
      elapsed,
      behavior: mode,
      speedMps: effSpeed,
      modeTimerSec: modeTimer,
      groundSlopeRad,
    })

    // Playful tiny downy wing-flutter hops when chicks scurry fast!
    if (variant === 'chick' && mode === 'walking' && effSpeed > 0.36 * scale) {
      const hopFlutter = 0.22 + Math.abs(Math.sin(t * 18.0)) * 0.46
      sr.wingR.shoulderPivot.rotation.z = hopFlutter
      sr.wingL.shoulderPivot.rotation.z = -hopFlutter
    }
  }

  return {
    group: sr.root,
    variant,
    hipHeightM: sr.hipHeightM,
    bodyPivot: sr.keelBodyGroup,
    neckPivot: sr.neckBase,
    neckMid: sr.neckMid,
    neckUpper: sr.neckUpper,
    headPivot: sr.headPivot,
    beakUpper: sr.beakUpper,
    beakLower: sr.beakLower,
    eyelidL: sr.eyelidL,
    eyelidR: sr.eyelidR,
    eyelids: built.eyelids,
    wattlePivotL: sr.wattlePivotL ?? null,
    wattlePivotR: sr.wattlePivotR ?? null,
    wingL: sr.wingL.shoulderPivot,
    wingR: sr.wingR.shoulderPivot,
    wingChainL: sr.wingL,
    wingChainR: sr.wingR,
    tailPivot: sr.tailFanPivot,
    legL,
    legR,
    studioRig: sr,
    update,
    dispose: built.dispose,
  }
}

// ============================================================================
// 4B. Highland Chicken Flock (Rooster Patrol + Hen & Chicks Boid Foraging)
// ============================================================================

export interface HighlandChickenFlockOptions {
  centerXZ?: [number, number]
  radiusM?: number
  getGroundY?: (x: number, z: number) => number
  roosterCount?: number
  henCount?: number
  chickCount?: number
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface HighlandChickenFlockResult {
  group: THREE.Group
  birds: SingleChickenRig[]
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  update(dt: number, elapsed: number): void
  dispose(): void
}

interface RoosterPatrolSlot {
  rig: SingleChickenRig
  x: number
  z: number
  yawRad: number
  targetX: number
  targetZ: number
  speedMps: number
  mode: 'walking' | 'rooster_crow' | 'foraging_peck' | 'ground_scratch'
  timerSec: number
  durationSec: number
  seed: number
}

interface BroodFamilySlot {
  henRig: SingleChickenRig | null
  chickRigs: SingleChickenRig[]
  ecologyState: HenAndChicksForagingState
}

export function createHighlandChickenFlockGroup(
  options: HighlandChickenFlockOptions = {},
): HighlandChickenFlockResult {
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const radiusM = options.radiusM ?? 1.45
  const getGroundY = options.getGroundY ?? (() => 0)
  const roosterCount = options.roosterCount ?? 1
  const henCount = options.henCount ?? 2
  const chickCount = options.chickCount ?? 5
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 307
  const sharedUniforms = options.sharedUniforms

  const rng = createDeterministicAvianRng(seed)
  const group = new THREE.Group()
  group.name = 'highland_chicken_flock_group'

  const birds: SingleChickenRig[] = []
  const roosters: RoosterPatrolSlot[] = []
  const families: BroodFamilySlot[] = []

  // 1. Spawn proud patrolling Highland Roosters
  for (let r = 0; r < roosterCount; r++) {
    const rSeed = seed + r * 67 + 11
    const rig = createSingleChickenRig({
      variant: 'rooster',
      scale: dioramaScale * (0.98 + rng() * 0.08),
      seed: rSeed,
      sharedUniforms,
    })
    const ang = rng() * Math.PI * 2
    const dist = (0.35 + rng() * 0.45) * radiusM
    const rx = cx + Math.cos(ang) * dist
    const rz = cz + Math.sin(ang) * dist
    const nextAng = ang + 1.9
    const tx = cx + Math.cos(nextAng) * (0.55 * radiusM)
    const tz = cz + Math.sin(nextAng) * (0.55 * radiusM)
    const ryaw = Math.atan2(tx - rx, tz - rz)

    rig.group.position.set(rx, getGroundY(rx, rz), rz)
    rig.group.rotation.y = ryaw
    group.add(rig.group)
    birds.push(rig)

    roosters.push({
      rig,
      x: rx,
      z: rz,
      yawRad: ryaw,
      targetX: tx,
      targetZ: tz,
      speedMps: 0.42 * dioramaScale,
      mode: r % 2 === 0 ? 'walking' : 'rooster_crow',
      timerSec: rng() * 0.5,
      durationSec: 1.8 + rng() * 0.9,
      seed: rSeed,
    })
  }

  // 2. Spawn Mother Hens + Cohesive Boid-Lite Trailing Chicks via `stepHenAndChicksForagingZeroGC`
  const familyCount = Math.max(henCount, chickCount > 0 ? 1 : 0)
  const hens: SingleChickenRig[] = []
  for (let h = 0; h < henCount; h++) {
    const hRig = createSingleChickenRig({
      variant: 'hen',
      scale: dioramaScale * (0.95 + rng() * 0.08),
      seed: seed + 211 + h * 53,
      sharedUniforms,
    })
    group.add(hRig.group)
    birds.push(hRig)
    hens.push(hRig)
  }

  const chicksPerFamily: SingleChickenRig[][] = Array.from({ length: familyCount }, () => [])
  for (let c = 0; c < chickCount; c++) {
    const cRig = createSingleChickenRig({
      variant: 'chick',
      scale: dioramaScale * (0.94 + rng() * 0.12),
      seed: seed + 503 + c * 37,
      sharedUniforms,
    })
    group.add(cRig.group)
    birds.push(cRig)
    chicksPerFamily[c % familyCount].push(cRig)
  }

  for (let f = 0; f < familyCount; f++) {
    const henRig = f < hens.length ? hens[f] : null
    const famChicks = chicksPerFamily[f]
    const famAngle = (f / Math.max(1, familyCount)) * Math.PI * 2
    const famOffset = familyCount > 1 ? radiusM * 0.28 : 0
    const famCx = cx + Math.cos(famAngle) * famOffset
    const famCz = cz + Math.sin(famAngle) * famOffset
    const famRadius = familyCount > 1 ? radiusM * 0.72 : radiusM

    const ecologyState = createHenAndChicksForagingState({
      centerXZ: [famCx, famCz],
      radiusM: famRadius,
      chickCount: famChicks.length,
      dioramaScale,
      seed: seed + 701 + f * 89,
      getGroundY,
    })

    if (henRig) {
      henRig.group.position.set(ecologyState.henX, ecologyState.henY, ecologyState.henZ)
      henRig.group.rotation.y = ecologyState.henYawRad
    }
    for (let k = 0; k < famChicks.length; k++) {
      const slot = ecologyState.chicks[k]
      famChicks[k].group.position.set(slot.x, slot.y, slot.z)
      famChicks[k].group.rotation.y = slot.yawRad
    }

    families.push({ henRig, chickRigs: famChicks, ecologyState })
  }

  const update = (dt: number, elapsed: number): void => {
    const safeDt = faunaClamp(dt, 0.0001, 0.08)

    // Step patrolling & crowing Highland Roosters
    for (let i = 0; i < roosters.length; i++) {
      const r = roosters[i]
      r.timerSec += safeDt
      if (r.timerSec >= r.durationSec) {
        r.timerSec = 0
        if (r.mode === 'walking') {
          r.mode = rng() > 0.42 ? 'rooster_crow' : 'ground_scratch'
          r.durationSec = r.mode === 'rooster_crow' ? 1.75 : 1.45
        } else if (r.mode === 'rooster_crow' || r.mode === 'ground_scratch') {
          r.mode = 'foraging_peck'
          r.durationSec = 1.2 + rng() * 0.6
        } else {
          r.mode = 'walking'
          r.durationSec = 2.1 + rng() * 1.3
          const a = rng() * Math.PI * 2
          const rad = (0.25 + rng() * 0.65) * radiusM
          r.targetX = cx + Math.cos(a) * rad
          r.targetZ = cz + Math.sin(a) * rad
        }
      }

      if (r.mode === 'walking') {
        const dx = r.targetX - r.x
        const dz = r.targetZ - r.z
        const dist = Math.hypot(dx, dz)
        if (dist < 0.14 * dioramaScale) {
          const a = rng() * Math.PI * 2
          const rad = (0.25 + rng() * 0.65) * radiusM
          r.targetX = cx + Math.cos(a) * rad
          r.targetZ = cz + Math.sin(a) * rad
        } else {
          r.yawRad = faunaExpDampAngle(r.yawRad, Math.atan2(dx, dz), 7.2, safeDt)
          r.speedMps = faunaExpDamp(r.speedMps, 0.42 * dioramaScale, 8.0, safeDt)
          r.x += Math.sin(r.yawRad) * r.speedMps * safeDt
          r.z += Math.cos(r.yawRad) * r.speedMps * safeDt
        }
      } else {
        r.speedMps = faunaExpDamp(r.speedMps, 0.0, 10.0, safeDt)
      }

      const gy = getGroundY(r.x, r.z)
      const slope = computeTerrainAxleSlopeZeroGC(r.x, r.z, r.yawRad, 0.24 * dioramaScale, getGroundY)
      r.rig.group.position.set(r.x, gy, r.z)
      r.rig.group.rotation.y = r.yawRad

      solveAvianMotionZeroGC(r.rig.studioRig, {
        dt: safeDt,
        elapsed,
        behavior: r.mode,
        speedMps: r.speedMps,
        modeTimerSec: r.timerSec,
        groundSlopeRad: slope,
      })
    }

    // Step Mother Hens + Boid-Lite Trailing Chicks (`stepHenAndChicksForagingZeroGC`)
    for (let f = 0; f < families.length; f++) {
      const fam = families[f]
      const st = fam.ecologyState
      stepHenAndChicksForagingZeroGC(st, {
        dt: safeDt,
        elapsed,
        getGroundY,
        dioramaScale,
      })

      if (fam.henRig) {
        const hSlope = computeTerrainAxleSlopeZeroGC(
          st.henX,
          st.henZ,
          st.henYawRad,
          0.20 * dioramaScale,
          getGroundY,
        )
        fam.henRig.group.position.set(st.henX, st.henY, st.henZ)
        fam.henRig.group.rotation.y = st.henYawRad
        solveAvianMotionZeroGC(fam.henRig.studioRig, {
          dt: safeDt,
          elapsed,
          behavior: st.henBehavior,
          speedMps: st.henSpeedMps,
          modeTimerSec: st.henTimerSec,
          groundSlopeRad: hSlope,
        })
      }

      for (let k = 0; k < fam.chickRigs.length; k++) {
        const slot = st.chicks[k]
        const cRig = fam.chickRigs[k]
        const cSlope = computeTerrainAxleSlopeZeroGC(
          slot.x,
          slot.z,
          slot.yawRad,
          0.12 * dioramaScale,
          getGroundY,
        )
        // Tiny excited wing-hop bounce during chick catch-up sprints!
        const isSprinting = slot.speedMps > 0.34 * dioramaScale
        const hopY = isSprinting
          ? Math.max(0, Math.sin(elapsed * 19.0 + slot.seed)) * 0.012 * dioramaScale
          : 0
        cRig.group.position.set(slot.x, slot.y + hopY, slot.z)
        cRig.group.rotation.y = slot.yawRad

        solveAvianMotionZeroGC(cRig.studioRig, {
          dt: safeDt,
          elapsed,
          behavior: slot.behavior,
          speedMps: slot.speedMps,
          modeTimerSec: slot.modeTimerSec,
          groundSlopeRad: cSlope,
        })
        if (isSprinting) {
          const flutter = 0.25 + Math.abs(Math.sin(elapsed * 22.0 + slot.seed)) * 0.52
          cRig.studioRig.wingR.shoulderPivot.rotation.z = flutter
          cRig.studioRig.wingL.shoulderPivot.rotation.z = -flutter
        }
      }
    }
  }

  const dispose = (): void => {
    for (let i = 0; i < birds.length; i++) birds[i].dispose()
    group.clear()
  }

  return { group, birds, nocturnalMaterials: [], update, dispose }
}

// ============================================================================
// 5. Hero Creature Group 2: Vịt Bầu Suối (Northern Stream Ducks)
// ============================================================================

export type StreamDuckVariant = 'drake' | 'hen'

export interface StreamDuckRigOptions {
  variant?: StreamDuckVariant
  scale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface StreamDuckRig {
  group: THREE.Group
  variant: StreamDuckVariant
  bodyPivot: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  tailPivot: THREE.Group
  wingL: THREE.Group
  wingR: THREE.Group
  paddleL: THREE.Group
  paddleR: THREE.Group
  wakeRipple: THREE.Mesh
  wakeRippleOuter: THREE.Mesh
  studioRig: AvianStudioRig
  update(dt: number, elapsed: number, behaviorOverride?: AvianBehaviorMode, modeTimerSec?: number): void
  dispose(): void
}

export function createStreamDuckRig(options: StreamDuckRigOptions = {}): StreamDuckRig {
  const variant: StreamDuckVariant = options.variant ?? 'drake'
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 53
  const sharedUniforms = options.sharedUniforms

  const built = buildStreamDuckStudioRig(variant, scale, seed, sharedUniforms)
  const sr = built.studioRig
  const phaseOffset = (seed % 71) * 0.19

  let aaaDuckCtrl: AaaAnimationController | null = null
  hydrateAaaLandmarkGroup(sr.root, 'fauna_stream_duck.glb', {
    sharedUniforms,
    scale,
    autoPlayMotion: 'move',
    onHydrated: (_clone, ctrl) => {
      aaaDuckCtrl = ctrl
      sr.root.userData.__aaaAnimCtrl = ctrl
    },
  })

  const update = (
    dt: number,
    elapsed: number,
    behaviorOverride?: AvianBehaviorMode,
    modeTimerSec?: number,
  ): void => {
    const t = elapsed + phaseOffset
    const cyc = ((t % 9.2) + 9.2) % 9.2
    let mode: AvianBehaviorMode
    let timer = modeTimerSec ?? 0

    if (behaviorOverride !== undefined) {
      mode = behaviorOverride
    } else if (cyc >= 6.2 && cyc < 7.9) {
      mode = 'duck_dabble'
      timer = cyc - 6.2
    } else if (cyc >= 7.9 && cyc < 8.6) {
      mode = 'duck_tail_shake'
      timer = cyc - 7.9
    } else {
      mode = 'duck_swim'
      timer = cyc
    }

    solveAvianMotionZeroGC(sr, {
      dt,
      elapsed: t,
      behavior: mode,
      modeTimerSec: timer,
    })

    // Folding webbed-foot feathering on forward recovery stroke + wide splay on power stroke!
    const padVelL = Math.cos(sr.paddleL!.rotation.x)
    built.paddleWebL.rotation.x = sr.paddleL!.rotation.x < 0 ? 0.42 * padVelL : -0.10
    built.paddleWebR.rotation.x = sr.paddleR!.rotation.x < 0 ? 0.42 * Math.cos(sr.paddleR!.rotation.x) : -0.10

    // Outer secondary V-wake chevron expands out-of-phase with inner wake ripple
    const outerPulse =
      0.92 + 0.16 * Math.sin(t * 3.4 - 1.1) + sr.state.dabbleBlend * 0.28
    built.wakeRippleOuter.scale.set(outerPulse, 1.0, outerPulse)

    if (aaaDuckCtrl) {
      if (mode === 'duck_dabble' || mode === 'duck_tail_shake') {
        aaaDuckCtrl.setMotionState('action', 0.24)
        aaaDuckCtrl.setTimeScale(1.05)
      } else if (mode === 'duck_swim') {
        aaaDuckCtrl.setMotionState('move', 0.24)
        aaaDuckCtrl.setTimeScale(1.0)
      } else {
        aaaDuckCtrl.setMotionState('idle', 0.26)
        aaaDuckCtrl.setTimeScale(1.0)
      }
    }
  }

  return {
    group: sr.root,
    variant,
    bodyPivot: sr.keelBodyGroup,
    neckPivot: sr.neckBase,
    headPivot: sr.headPivot,
    tailPivot: sr.tailFanPivot,
    wingL: sr.wingL.shoulderPivot,
    wingR: sr.wingR.shoulderPivot,
    paddleL: built.paddleL,
    paddleR: built.paddleR,
    wakeRipple: built.wakeRipple,
    wakeRippleOuter: built.wakeRippleOuter,
    studioRig: sr,
    update,
    dispose: () => {
      sr.root.userData.__aaaDisposed = true
      disposeHydratedGlbClone(sr.root.userData.__aaaGlbClone as THREE.Object3D | undefined)
      built.dispose()
    },
  }
}

export interface StreamDuckFlockOptions {
  loopPointsXZ?: ReadonlyArray<[number, number]>
  centerXZ?: [number, number]
  radiusM?: number
  waterY?: number
  count?: number
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface StreamDuckFlockResult {
  group: THREE.Group
  ducks: StreamDuckRig[]
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  update(dt: number, elapsed: number): void
  dispose(): void
}

export function createStreamDuckFlockGroup(
  options: StreamDuckFlockOptions = {},
): StreamDuckFlockResult {
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const r = options.radiusM ?? 1.25
  const waterY = options.waterY ?? 0
  const count = Math.max(1, options.count ?? 3)
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 409
  const sharedUniforms = options.sharedUniforms

  const rawPts: ReadonlyArray<[number, number]> = options.loopPointsXZ ?? [
    [cx - r * 0.72, cz - r * 0.58],
    [cx + r * 0.68, cz - r * 0.45],
    [cx + r * 0.82, cz + r * 0.56],
    [cx - r * 0.55, cz + r * 0.68],
  ]
  const curve = new THREE.CatmullRomCurve3(
    rawPts.map(([px, pz]) => new THREE.Vector3(px, waterY, pz)),
    true,
    'centripetal',
  )
  curve.updateArcLengths()
  const loopLen = Math.max(0.5, curve.getLength())

  const group = new THREE.Group()
  group.name = 'northern_stream_duck_flock'
  const ducks: StreamDuckRig[] = []
  const uArr = new Float32Array(count)
  const yawArr = new Float32Array(count)
  const rollArr = new Float32Array(count)

  for (let i = 0; i < count; i++) {
    const duck = createStreamDuckRig({
      variant: i % 2 === 0 ? 'drake' : 'hen',
      scale: dioramaScale * (i % 2 === 0 ? 1.02 : 0.94),
      seed: seed + i * 31,
      sharedUniforms,
    })
    const u0 = (i / count) % 1.0
    uArr[i] = u0
    sampleClosedSplineCurvatureZeroGC(curve, u0, _splinePos, _splineTan)
    const initYaw = Math.atan2(_splineTan.x, _splineTan.z)
    yawArr[i] = initYaw
    duck.group.position.set(_splinePos.x, waterY, _splinePos.z)
    duck.group.rotation.y = initYaw
    group.add(duck.group)
    ducks.push(duck)
  }

  const update = (dt: number, elapsed: number): void => {
    const safeDt = faunaClamp(dt, 0.0001, 0.08)
    for (let i = 0; i < count; i++) {
      const duck = ducks[i]
      const cyc = ((elapsed + i * 2.9) % 9.4 + 9.4) % 9.4
      const isDabbling = cyc >= 6.4 && cyc < 8.1
      const isShaking = cyc >= 8.1 && cyc < 8.8
      const swimSpeed = (isDabbling ? 0.07 : 0.42) * dioramaScale
      uArr[i] = (uArr[i] + (swimSpeed * safeDt) / loopLen) % 1.0

      const curv = sampleClosedSplineCurvatureZeroGC(curve, uArr[i], _splinePos, _splineTan)
      const desiredYaw = Math.atan2(_splineTan.x, _splineTan.z)
      yawArr[i] = faunaExpDampAngle(yawArr[i], desiredYaw, 5.5, safeDt)
      rollArr[i] = faunaExpDamp(rollArr[i], faunaClamp(-curv * 0.35, -0.22, 0.22), 6.0, safeDt)

      const lateralOffset = (i % 2 === 0 ? 1 : -1) * 0.10 * dioramaScale
      const nx = -_splineTan.z
      const nz = _splineTan.x
      duck.group.position.set(
        _splinePos.x + nx * lateralOffset,
        waterY,
        _splinePos.z + nz * lateralOffset,
      )
      duck.group.rotation.y = yawArr[i]

      const mode: AvianBehaviorMode = isDabbling
        ? 'duck_dabble'
        : isShaking
          ? 'duck_tail_shake'
          : 'duck_swim'
      const modeTimer = isDabbling ? cyc - 6.4 : isShaking ? cyc - 8.1 : cyc
      duck.update(safeDt, elapsed + i * 1.7, mode, modeTimer)
      duck.bodyPivot.rotation.z += rollArr[i]
    }
  }

  const dispose = (): void => {
    for (let i = 0; i < ducks.length; i++) ducks[i].dispose()
    group.clear()
  }

  return { group, ducks, nocturnalMaterials: [], update, dispose }
}

// ============================================================================
// 6A. Hero Creature Group 3A: Wading Cò Trắng (Egretta garzetta)
// ============================================================================

export interface EgretWadingLegJoints extends AvianAnatomicalLeg {
  /** Backward-compatible alias for `hipPivot` */
  tibiotarsus: THREE.Group
  /** Backward-compatible alias for `hockPivot` */
  ankleHinge: THREE.Group
  /** Backward-compatible alias for `tarsusPivot` */
  tarsus: THREE.Group
  /** Backward-compatible alias for `footPivot` */
  foot: THREE.Group
}

export interface SculptedWhiteEgretOptions {
  scale?: number
  seed?: number
  walkRadiusM?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface SculptedWhiteEgretRig {
  group: THREE.Group
  pelvisPivot: THREE.Group
  neckBase: THREE.Group
  neckMid: THREE.Group
  neckUpper: THREE.Group
  headNode: THREE.Group
  lowerMandible: THREE.Group
  eyelidL: THREE.Object3D | null
  eyelidR: THREE.Object3D | null
  breastPlumesPivot: THREE.Group
  backPlumesPivot: THREE.Group
  wingL: THREE.Group
  wingR: THREE.Group
  legL: EgretWadingLegJoints
  legR: EgretWadingLegJoints
  strikeRippleRing: THREE.Mesh
  studioRig: AvianStudioRig
  update(dt: number, elapsed: number, behaviorOverride?: AvianBehaviorMode, speedMps?: number): void
  dispose(): void
}

function wrapEgretLegJoints(leg: AvianAnatomicalLeg): EgretWadingLegJoints {
  return {
    ...leg,
    tibiotarsus: leg.hipPivot,
    ankleHinge: leg.hockPivot,
    tarsus: leg.tarsusPivot,
    foot: leg.footPivot,
  }
}

export function createSculptedWhiteEgretRig(
  options: SculptedWhiteEgretOptions = {},
): SculptedWhiteEgretRig {
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 613
  const walkRadiusM = options.walkRadiusM ?? 0.0
  const sharedUniforms = options.sharedUniforms

  const built = buildWadingEgretStudioRig(scale, seed, sharedUniforms)
  const sr = built.studioRig
  const legL = wrapEgretLegJoints(sr.legL!)
  const legR = wrapEgretLegJoints(sr.legR!)

  const phaseOffset = (seed % 89) * 0.23
  let walkOrbitAngle = phaseOffset
  const rippleMat = built.strikeRippleRing.material as THREE.MeshStandardMaterial

  const update = (
    dt: number,
    elapsed: number,
    behaviorOverride?: AvianBehaviorMode,
    speedMps?: number,
  ): void => {
    const safeDt = faunaClamp(dt, 0.0001, 0.08)
    const t = elapsed + phaseOffset
    const cyc = ((t % 9.2) + 9.2) % 9.2

    let mode: AvianBehaviorMode
    let timer = 0
    let effSpeed = speedMps ?? 0

    if (behaviorOverride !== undefined) {
      mode = behaviorOverride
      if (mode === 'wading_stalk' && effSpeed <= 0) {
        effSpeed = 0.20 * scale
      }
    } else if (cyc < 4.6) {
      mode = 'wading_stalk'
      timer = cyc
      effSpeed = 0.20 * scale
      if (walkRadiusM > 0.01) {
        walkOrbitAngle += (effSpeed / Math.max(0.25, walkRadiusM)) * safeDt
        sr.root.position.x = Math.cos(walkOrbitAngle) * walkRadiusM
        sr.root.position.z = Math.sin(walkOrbitAngle) * walkRadiusM
        sr.root.rotation.y = Math.atan2(-Math.sin(walkOrbitAngle), Math.cos(walkOrbitAngle))
      }
    } else if (cyc < 6.25) {
      mode = 'egret_coil'
      timer = cyc - 4.6
    } else if (cyc < 6.66) {
      mode = 'egret_spear_strike'
      timer = cyc - 6.25
    } else if (cyc < 7.90) {
      mode = 'egret_swallow'
      timer = cyc - 6.66
    } else {
      mode = 'idle_lookout'
      timer = cyc - 7.90
    }

    solveAvianMotionZeroGC(sr, {
      dt: safeDt,
      elapsed: t,
      behavior: mode,
      speedMps: effSpeed,
      modeTimerSec: timer,
    })

    // Water-droplet strike ring ripple & silver minnow swallow visual storytelling!
    if (mode === 'egret_spear_strike' || (mode === 'egret_swallow' && timer < 0.95)) {
      const rippleAge = mode === 'egret_spear_strike' ? timer : 0.41 + timer
      const rippleNorm = faunaClamp(rippleAge / 1.35, 0, 1)
      built.strikeRippleRing.visible = true
      const rScale = 0.55 + rippleNorm * 2.85
      built.strikeRippleRing.scale.set(rScale, 1.0, rScale)
      rippleMat.opacity = 0.65 * (1.0 - rippleNorm)
    } else {
      built.strikeRippleRing.visible = false
      rippleMat.opacity = 0.0
    }

    built.preyMinnowMesh.visible = mode === 'egret_swallow' && timer < 0.72

    if (aaaWadingEgretCtrl) {
      if (mode === 'wading_stalk') {
        aaaWadingEgretCtrl.setMotionState('move', 0.26)
        aaaWadingEgretCtrl.setTimeScale(faunaClamp(Math.max(effSpeed, 0.16) / 0.22, 0.7, 1.45))
      } else if (mode === 'egret_spear_strike') {
        aaaWadingEgretCtrl.play('Fly_Soar', 0.18)
        aaaWadingEgretCtrl.setTimeScale(1.15)
      } else {
        aaaWadingEgretCtrl.setMotionState('idle', 0.28)
        aaaWadingEgretCtrl.setTimeScale(1.0)
      }
    }
  }

  let aaaWadingEgretCtrl: AaaAnimationController | null = null
  hydrateAaaLandmarkGroup(sr.root, 'fauna_mountain_egret.glb', {
    sharedUniforms,
    scale,
    autoPlayMotion: 'idle',
    onHydrated: (_clone, ctrl) => {
      aaaWadingEgretCtrl = ctrl
      sr.root.userData.__aaaAnimCtrl = ctrl
    },
  })

  return {
    group: sr.root,
    pelvisPivot: sr.keelBodyGroup,
    neckBase: sr.neckBase,
    neckMid: sr.neckMid,
    neckUpper: sr.neckUpper,
    headNode: sr.headPivot,
    lowerMandible: sr.beakLower as THREE.Group,
    eyelidL: sr.eyelidL,
    eyelidR: sr.eyelidR,
    breastPlumesPivot: sr.breastPlumesPivot as THREE.Group,
    backPlumesPivot: sr.backPlumesPivot as THREE.Group,
    wingL: sr.wingL.shoulderPivot,
    wingR: sr.wingR.shoulderPivot,
    legL,
    legR,
    strikeRippleRing: built.strikeRippleRing,
    studioRig: sr,
    update,
    dispose: () => {
      sr.root.userData.__aaaDisposed = true
      disposeHydratedGlbClone(sr.root.userData.__aaaGlbClone as THREE.Object3D | undefined)
      built.dispose()
    },
  }
}

// ============================================================================
// 6B. Hero Creature Group 3B: Soaring 3-Joint Cambered-Wing Egret
// ============================================================================

export interface SoaringEgretBirdOptions {
  scale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface SoaringEgretBirdRig {
  group: THREE.Group
  fuselagePivot: THREE.Group
  /** Backward-compatible alias for `shoulderL` */
  innerWingL: THREE.Group
  /** Backward-compatible alias for `handWingL` */
  outerWingTipL: THREE.Group
  /** Backward-compatible alias for `shoulderR` */
  innerWingR: THREE.Group
  /** Backward-compatible alias for `handWingR` */
  outerWingTipR: THREE.Group
  shoulderL: THREE.Group
  ulnaL: THREE.Group
  handWingL: THREE.Group
  shoulderR: THREE.Group
  ulnaR: THREE.Group
  handWingR: THREE.Group
  wingChainL: AvianWingChain
  wingChainR: AvianWingChain
  tailPivot: THREE.Group
  trailingLegsPivot: THREE.Group
  studioRig: AvianStudioRig
  applyWingbeatPhase(phaseRad: number, flapEnvelope?: number, glideBlend?: number): void
  update(dt: number, elapsed: number, glideBlend?: number): void
  dispose(): void
}

export function createSoaringEgretBirdRig(
  options: SoaringEgretBirdOptions = {},
): SoaringEgretBirdRig {
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 701
  const sharedUniforms = options.sharedUniforms

  const built = buildSoaringEgretStudioRig(scale, seed, sharedUniforms)
  const sr = built.studioRig
  const phaseSeed = (seed % 83) * 0.29

  const updateSlottedPrimariesZeroGC = (phi: number, activeFlap: number, glideAmt: number): void => {
    const upstroke = Math.max(0, Math.sin(phi))
    const downstroke = Math.max(0, -Math.sin(phi))
    for (let p = 0; p < built.primaryFeathersR.length; p++) {
      const frac = p / Math.max(1, built.primaryFeathersR.length - 1)
      // Negative pitch twist on upstroke slices cleanly upward; cambered dihedral splay on glide/downstroke!
      const aeroPitch = upstroke * (0.18 + frac * 0.20) * activeFlap - 0.04 * glideAmt
      const tipDihedral =
        (downstroke * 0.14 * activeFlap + 0.11 * glideAmt) * (0.4 + 0.6 * frac) -
        upstroke * 0.10 * activeFlap

      const fR = built.primaryFeathersR[p]
      const fL = built.primaryFeathersL[p]
      fR.rotation.x = aeroPitch
      fR.rotation.z = tipDihedral
      fL.rotation.x = aeroPitch
      fL.rotation.z = -tipDihedral
    }
  }

  const isSwallow = scale < 0.85
  let aaaSoaringCtrl: AaaAnimationController | null = null
  hydrateAaaLandmarkGroup(
    sr.root,
    isSwallow ? 'fauna_river_swallow.glb' : 'fauna_mountain_egret.glb',
    {
      sharedUniforms,
      scale,
      autoPlayMotion: 'Fly_Soar',
      onHydrated: (_clone, ctrl) => {
        aaaSoaringCtrl = ctrl
        sr.root.userData.__aaaAnimCtrl = ctrl
      },
    }
  )

  const syncSoaringAaaClip = (flapEnv: number): void => {
    if (!aaaSoaringCtrl) return
    if (isSwallow) {
      if (flapEnv < 0.28) {
        aaaSoaringCtrl.play('Dive_Swoop', 0.24)
        aaaSoaringCtrl.setTimeScale(0.95)
      } else {
        aaaSoaringCtrl.play('Fly_Soar', 0.22)
        aaaSoaringCtrl.setTimeScale(0.88 + flapEnv * 0.48)
      }
    } else {
      aaaSoaringCtrl.play('Fly_Soar', 0.24)
      aaaSoaringCtrl.setTimeScale(0.42 + flapEnv * 0.88)
    }
  }

  const applyWingbeatPhase = (
    phaseRad: number,
    flapEnvelope?: number,
    glideBlend?: number,
  ): void => {
    const resolvedFlap =
      glideBlend !== undefined
        ? faunaClamp(1.0 - glideBlend, 0.0, 1.0)
        : faunaClamp(flapEnvelope ?? 1.0, 0.0, 1.0)
    // Snap glideBlend immediately when driven explicitly per-frame by `applyWingbeatPhase`
    sr.state.glideBlend = 1.0 - resolvedFlap
    solveAvianMotionZeroGC(sr, {
      dt: 1 / 60,
      elapsed: phaseRad / 7.2,
      behavior: resolvedFlap < 0.25 ? 'thermal_glide' : 'soaring_flap',
      flapEnvelope: resolvedFlap,
      wingPhaseOverrideRad: phaseRad,
    })
    updateSlottedPrimariesZeroGC(phaseRad, resolvedFlap, 1.0 - resolvedFlap)
    syncSoaringAaaClip(resolvedFlap)
  }

  const update = (dt: number, elapsed: number, glideBlend?: number): void => {
    const safeDt = faunaClamp(dt, 0.0001, 0.08)
    const t = elapsed + phaseSeed

    let resolvedFlapEnv: number
    if (glideBlend !== undefined) {
      resolvedFlapEnv = faunaClamp(1.0 - glideBlend, 0.0, 1.0)
    } else {
      // Natural Studio Ghibli flight cycle: 4.4s climbing wingbeats -> 2.6s outstretched thermal glide
      const cyc = ((t % 7.0) + 7.0) % 7.0
      resolvedFlapEnv =
        cyc < 4.2
          ? 1.0
          : cyc < 4.8
            ? 1.0 - (cyc - 4.2) / 0.6
            : cyc > 6.4
              ? (cyc - 6.4) / 0.6
              : 0.04
    }

    solveAvianMotionZeroGC(sr, {
      dt: safeDt,
      elapsed: t,
      behavior: resolvedFlapEnv < 0.25 ? 'thermal_glide' : 'soaring_flap',
      flapEnvelope: resolvedFlapEnv,
    })
    updateSlottedPrimariesZeroGC(
      sr.state.wingPhaseRad,
      1.0 - sr.state.glideBlend,
      sr.state.glideBlend,
    )
    syncSoaringAaaClip(resolvedFlapEnv)
  }

  return {
    group: sr.root,
    fuselagePivot: sr.keelBodyGroup,
    innerWingL: sr.wingL.shoulderPivot,
    outerWingTipL: sr.wingL.handCarpusPivot,
    innerWingR: sr.wingR.shoulderPivot,
    outerWingTipR: sr.wingR.handCarpusPivot,
    shoulderL: sr.wingL.shoulderPivot,
    ulnaL: sr.wingL.ulnaElbowPivot,
    handWingL: sr.wingL.handCarpusPivot,
    shoulderR: sr.wingR.shoulderPivot,
    ulnaR: sr.wingR.ulnaElbowPivot,
    handWingR: sr.wingR.handCarpusPivot,
    wingChainL: sr.wingL,
    wingChainR: sr.wingR,
    tailPivot: sr.tailFanPivot,
    trailingLegsPivot: sr.trailingLegsPivot!,
    studioRig: sr,
    applyWingbeatPhase,
    update,
    dispose: () => {
      sr.root.userData.__aaaDisposed = true
      disposeHydratedGlbClone(sr.root.userData.__aaaGlbClone as THREE.Object3D | undefined)
      built.dispose()
    },
  }
}

// ============================================================================
// 7A. Hero Creature Group 4A: 5-Segment Carangiform `Cá Lăng` & `Cá Chép Vàng`
// ============================================================================

export type RiverFishVariant = 'ca_lang_catfish' | 'golden_carp'

export interface SinuousRiverFishOptions {
  variant?: RiverFishVariant
  scale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface SinuousRiverFishRig {
  group: THREE.Group
  variant: RiverFishVariant
  /** Segment 1: Head + breathing opercular gills + whisker barbels */
  headOperculum: THREE.Group
  /** Backward-compatible alias for `headOperculum` */
  headSegment: THREE.Group
  gillL: THREE.Object3D
  gillR: THREE.Object3D
  /** Segment 2: Anterior ribcage + sculling `pectoralL/R` */
  trunkAnt: THREE.Group
  pectoralL: THREE.Group
  pectoralR: THREE.Group
  /** Backward-compatible alias for `pectoralL` */
  pectoralFinL: THREE.Group
  /** Backward-compatible alias for `pectoralR` */
  pectoralFinR: THREE.Group
  /** Segment 3: Muscular mid-trunk + `dorsalFin` */
  trunkMid: THREE.Group
  /** Backward-compatible alias for `trunkMid` */
  midBodySegment: THREE.Group
  dorsalFin: THREE.Object3D
  /** Segment 4: Caudal peduncle + adipose & anal fins */
  caudalPeduncle: THREE.Group
  /** Backward-compatible alias for `caudalPeduncle` */
  tailPeduncle: THREE.Group
  /** Segment 5: Translucent gouache forked tail fin */
  caudalFin: THREE.Group
  forkedCaudalFin: THREE.Group
  barbelL: THREE.Mesh | null
  barbelR: THREE.Mesh | null
  chinBarbelL: THREE.Mesh | null
  chinBarbelR: THREE.Mesh | null
  studioRig: CarangiformFishRig
  update(dt: number, elapsed: number, speedScale?: number, turnCurvature?: number): void
  dispose(): void
}

export function createSinuousRiverFishRig(
  options: SinuousRiverFishOptions = {},
): SinuousRiverFishRig {
  const variant: RiverFishVariant = options.variant ?? 'ca_lang_catfish'
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 809
  const sharedUniforms = options.sharedUniforms

  const built = buildCarangiformFishStudioRig(variant, scale, seed, sharedUniforms)
  const sr = built.studioRig

  const update = (
    dt: number,
    elapsed: number,
    speedScale = 1.0,
    turnCurvature = 0.0,
  ): void => {
    solveCarangiformFishZeroGC(sr, {
      dt,
      elapsed,
      speedScale,
      turnCurvature,
    })
  }

  return {
    group: sr.root,
    variant,
    headOperculum: sr.headOperculum,
    headSegment: sr.headOperculum,
    gillL: sr.gillL,
    gillR: sr.gillR,
    trunkAnt: sr.trunkAnt,
    pectoralL: sr.pectoralL,
    pectoralR: sr.pectoralR,
    pectoralFinL: sr.pectoralL,
    pectoralFinR: sr.pectoralR,
    trunkMid: sr.trunkMid,
    midBodySegment: sr.trunkMid,
    dorsalFin: sr.dorsalFin,
    caudalPeduncle: sr.caudalPeduncle,
    tailPeduncle: sr.caudalPeduncle,
    caudalFin: sr.caudalFin,
    forkedCaudalFin: sr.caudalFin,
    barbelL: built.barbelMeshL,
    barbelR: built.barbelMeshR,
    chinBarbelL: built.chinBarbelMeshL,
    chinBarbelR: built.chinBarbelMeshR,
    studioRig: sr,
    update,
    dispose: built.dispose,
  }
}

export interface SinuousRiverFishSchoolOptions {
  loopPointsXZ?: ReadonlyArray<[number, number]>
  centerXZ?: [number, number]
  radiusM?: number
  swimY?: number
  waterCeilingY?: number
  variants?: ReadonlyArray<RiverFishVariant>
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface SinuousRiverFishSchoolResult {
  group: THREE.Group
  fish: SinuousRiverFishRig[]
  update(dt: number, elapsed: number): void
  dispose(): void
}

export function createSinuousRiverFishSchoolGroup(
  options: SinuousRiverFishSchoolOptions = {},
): SinuousRiverFishSchoolResult {
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const r = options.radiusM ?? 1.15
  const swimY = options.swimY ?? -0.18
  const variants = options.variants ?? ['ca_lang_catfish', 'golden_carp', 'golden_carp']
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 911
  const sharedUniforms = options.sharedUniforms

  const rawPts = options.loopPointsXZ ?? [
    [cx - r * 0.65, cz - r * 0.72],
    [cx + r * 0.62, cz - r * 0.48],
    [cx + r * 0.70, cz + r * 0.65],
    [cx - r * 0.58, cz + r * 0.58],
  ]
  const curve = new THREE.CatmullRomCurve3(
    rawPts.map(([px, pz]) => new THREE.Vector3(px, swimY, pz)),
    true,
    'centripetal',
  )
  curve.updateArcLengths()
  const loopLen = Math.max(0.5, curve.getLength())

  const group = new THREE.Group()
  group.name = 'sinuous_river_fish_school'
  const fish: SinuousRiverFishRig[] = []
  const schoolStates: BurstAndCoastFishMemberState[] = []

  for (let i = 0; i < variants.length; i++) {
    const fSeed = seed + i * 47
    const rig = createSinuousRiverFishRig({
      variant: variants[i],
      scale: dioramaScale * (variants[i] === 'ca_lang_catfish' ? 1.08 : 0.94),
      seed: fSeed,
      sharedUniforms,
    })
    const st = createBurstAndCoastFishMemberState(curve, {
      initialU: (i / variants.length) % 1.0,
      baseSwimSpeedMps: (0.54 + (i % 3) * 0.08) * dioramaScale,
      laneOffsetM: (i - (variants.length - 1) * 0.5) * 0.11 * dioramaScale,
      depthOffsetM: -(i % 2) * 0.04,
      seed: fSeed,
    })
    rig.group.position.set(st.x, st.y, st.z)
    rig.group.rotation.y = st.yawRad
    group.add(rig.group)
    fish.push(rig)
    schoolStates.push(st)
  }

  const update = (dt: number, elapsed: number): void => {
    const safeDt = faunaClamp(dt, 0.0001, 0.08)
    stepBurstAndCoastFishZeroGC(schoolStates, {
      dt: safeDt,
      elapsed,
      curve,
      curveLengthM: loopLen,
      baseSwimSpeedMps: 0.56 * dioramaScale,
      waterCeilingY: options.waterCeilingY,
      laneAmplitudeM: 0.09 * dioramaScale,
    })

    for (let i = 0; i < fish.length; i++) {
      const st = schoolStates[i]
      fish[i].group.position.set(st.x, st.y, st.z)
      fish[i].group.rotation.set(st.pitchRad, st.yawRad, st.rollRad)
      fish[i].update(safeDt, elapsed, st.speedScale, st.turnCurvature)
    }
  }

  const dispose = (): void => {
    for (let i = 0; i < fish.length; i++) fish[i].dispose()
    group.clear()
  }

  return { group, fish, update, dispose }
}

// ============================================================================
// 7B. Hero Creature Group 4B: Bướm Phượng Xanh (`Papilio paris` Swallowtails)
// ============================================================================

export interface PapilioButterflyRigOptions {
  scale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface PapilioButterflyRig {
  group: THREE.Group
  thoraxPivot: THREE.Group
  abdomenPivot: THREE.Group
  wingPivotL: THREE.Group
  wingPivotR: THREE.Group
  forewingL: THREE.Group
  forewingR: THREE.Group
  hindwingL: THREE.Group
  hindwingR: THREE.Group
  proboscisPivot: THREE.Object3D | null
  studioRig: ButterflyLepidopteraRig
  setWingFlapAngle(angleRad: number): void
  update(
    dt: number,
    elapsed: number,
    isPerchedBasking?: boolean,
    glideFactor?: number,
    flapHz?: number,
  ): void
  dispose(): void
}

export function createPapilioParisButterflyRig(
  options: PapilioButterflyRigOptions = {},
): PapilioButterflyRig {
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 1207
  const sharedUniforms = options.sharedUniforms

  const built = buildPapilioButterflyStudioRig(scale, seed, sharedUniforms)
  const sr = built.studioRig

  const setWingFlapAngle = (angleRad: number): void => {
    sr.forewingR.rotation.z = angleRad
    sr.forewingL.rotation.z = -angleRad
    sr.hindwingR.rotation.z = angleRad * 0.92
    sr.hindwingL.rotation.z = -angleRad * 0.92
  }

  let aaaButterflyCtrl: AaaAnimationController | null = null
  hydrateAaaLandmarkGroup(sr.root, 'fauna_papilio_butterfly.glb', {
    sharedUniforms,
    scale,
    autoPlayMotion: 'move',
    onHydrated: (_clone, ctrl) => {
      aaaButterflyCtrl = ctrl
      sr.root.userData.__aaaAnimCtrl = ctrl
    },
  })

  const update = (
    dt: number,
    elapsed: number,
    isPerchedBasking = false,
    glideFactor = 0.0,
    flapHz = 11.2,
  ): void => {
    solveButterflyMotionZeroGC(sr, {
      dt,
      elapsed,
      flapHz,
      isPerchedBasking,
      glideFactor,
    })
    if (aaaButterflyCtrl) {
      if (isPerchedBasking) {
        aaaButterflyCtrl.setMotionState('idle', 0.22)
        aaaButterflyCtrl.setTimeScale(1.0)
      } else if (glideFactor > 0.45) {
        aaaButterflyCtrl.setMotionState('action', 0.22)
        aaaButterflyCtrl.setTimeScale(1.0)
      } else {
        aaaButterflyCtrl.setMotionState('move', 0.18)
        aaaButterflyCtrl.setTimeScale(faunaClamp(flapHz / 11.0, 0.75, 1.45))
      }
    }
  }

  return {
    group: sr.root,
    thoraxPivot: sr.thoraxPivot,
    abdomenPivot: sr.abdomenPivot,
    wingPivotL: built.wingPivotL,
    wingPivotR: built.wingPivotR,
    forewingL: sr.forewingL,
    forewingR: sr.forewingR,
    hindwingL: sr.hindwingL,
    hindwingR: sr.hindwingR,
    proboscisPivot: sr.proboscisPivot,
    studioRig: sr,
    setWingFlapAngle,
    update,
    dispose: () => {
      sr.root.userData.__aaaDisposed = true
      disposeHydratedGlbClone(sr.root.userData.__aaaGlbClone as THREE.Object3D | undefined)
      built.dispose()
    },
  }
}

export interface SwallowtailButterflySwarmOptions {
  count?: number
  centerXZ?: [number, number]
  radiusM?: number
  heightRangeM?: [number, number]
  getGroundY?: (x: number, z: number) => number
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface SwallowtailButterflySwarmResult {
  group: THREE.Group
  butterflies: PapilioButterflyRig[]
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  update(dt: number, elapsed: number): void
  dispose(): void
}

export function createSwallowtailButterflySwarmGroup(
  options: SwallowtailButterflySwarmOptions = {},
): SwallowtailButterflySwarmResult {
  const count = Math.max(1, options.count ?? 6)
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const radiusM = options.radiusM ?? 1.45
  const heightRangeM: [number, number] = options.heightRangeM ?? [0.42, 1.48]
  const getGroundY = options.getGroundY ?? (() => 0)
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 1207
  const sharedUniforms = options.sharedUniforms

  const rng = createDeterministicAvianRng(seed)
  const group = new THREE.Group()
  group.name = 'papilio_paris_butterfly_swarm'

  const butterflies: PapilioButterflyRig[] = []
  const memberStates: FlowerHopButterflyMemberState[] = []

  for (let i = 0; i < count; i++) {
    const bSeed = seed + i * 73
    const rig = createPapilioParisButterflyRig({
      scale: dioramaScale * (0.92 + rng() * 0.24),
      seed: bSeed,
      sharedUniforms,
    })
    const st = createFlowerHopButterflyMemberState({
      centerXZ: [cx, cz],
      radiusM,
      heightRangeM,
      getGroundY,
      seed: bSeed,
    })
    rig.group.position.set(st.x, st.y, st.z)
    rig.group.rotation.set(st.pitchRad, st.yawRad, st.rollRad)
    group.add(rig.group)
    butterflies.push(rig)
    memberStates.push(st)
  }

  const update = (dt: number, elapsed: number): void => {
    const safeDt = faunaClamp(dt, 0.0001, 0.08)
    stepFlowerHopButterflyZeroGC(memberStates, {
      dt: safeDt,
      elapsed,
      centerX: cx,
      centerZ: cz,
      heightRangeM,
      getGroundY,
    })

    for (let i = 0; i < count; i++) {
      const st = memberStates[i]
      const bf = butterflies[i]
      bf.update(safeDt, elapsed, st.isPerchedBasking, st.glideFactor, st.flapHz)
      bf.group.position.set(st.x, st.y, st.z)
      bf.group.rotation.set(st.pitchRad, st.yawRad, st.rollRad)
    }
  }

  const dispose = (): void => {
    for (let i = 0; i < butterflies.length; i++) butterflies[i].dispose()
    group.clear()
  }

  return { group, butterflies, nocturnalMaterials: [], update, dispose }
}

// ============================================================================
// 8. 4-Angle Turntable Showcase (7.8m × 6.0m Half-Courtyard / Half-Stream Base)
// ============================================================================

export type PoultryEgretShowcaseBuildResult = HeroObjectBuildResult & {
  update(dt: number, elapsed: number): void
  dispose(): void
}

function createRoundedDioramaSlabGeometry(
  widthX: number,
  heightY: number,
  depthZ: number,
  cornerRadiusM = 0.08,
  bevelM = 0.014,
): THREE.BufferGeometry {
  const safeBevel = Math.min(bevelM, heightY * 0.28, widthX * 0.12, depthZ * 0.12)
  const hx = Math.max(0.01, widthX * 0.5 - safeBevel)
  const hz = Math.max(0.01, depthZ * 0.5 - safeBevel)
  const r = Math.min(cornerRadiusM, hx * 0.45, hz * 0.45)

  const shape = new THREE.Shape()
  shape.moveTo(-hx + r, -hz)
  shape.lineTo(hx - r, -hz)
  shape.quadraticCurveTo(hx, -hz, hx, -hz + r)
  shape.lineTo(hx, hz - r)
  shape.quadraticCurveTo(hx, hz, hx - r, hz)
  shape.lineTo(-hx + r, hz)
  shape.quadraticCurveTo(-hx, hz, -hx, hz - r)
  shape.lineTo(-hx, -hz + r)
  shape.quadraticCurveTo(-hx, -hz, -hx + r, -hz)
  shape.closePath()

  const coreDepth = Math.max(0.004, heightY - 2 * safeBevel)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    curveSegments: 10,
    bevelEnabled: true,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 4,
  })
  // Rotate extrusion +Z -> +Y and center vertically at y = 0
  geo.rotateX(-Math.PI * 0.5)
  geo.translate(0, -coreDepth * 0.5, 0)
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

export function createPoultryEgretFaunaShowcaseGroup(
  sharedUniforms?: GhibliShaderUniforms,
): PoultryEgretShowcaseBuildResult {
  const stageTracker = createFaunaTracker(sharedUniforms)
  const group = new THREE.Group()
  group.name = 'nahang_poultry_egret_fauna_showcase'

  const baseGroup = new THREE.Group()
  baseGroup.name = 'courtyardRiverbankDioramaBase'
  group.add(baseGroup)

  // Deep slope-safe foundation skirt (7.8m × 6.0m, y = -2.20m .. +0.02m) — strictly above
  // TurntableHarness's `plinthMesh` (`y = -0.02m`) so the crystal-jade stream channel never Z-fights!
  const skirtMat = makeFaunaGouacheMat(stageTracker, KAZUO_OGA_PALETTE.riprapWarmGrey, 0.90)
  const earthMat = makeFaunaGouacheMat(stageTracker, '#9f8563', 0.90)
  const meadowMat = makeFaunaGouacheMat(stageTracker, KAZUO_OGA_PALETTE.sunlitSage, 0.88)
  const sandBedMat = makeFaunaGouacheMat(stageTracker, '#949880', 0.88)
  const jadeStreamMat = makeFaunaGouacheMat(stageTracker, KAZUO_OGA_PALETTE.waterShallowJade, 0.76, {
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  })
  const bambooMat = makeFaunaGouacheMat(stageTracker, KAZUO_OGA_PALETTE.agedBamboo, 0.85)
  const grainMat = makeFaunaGouacheMat(stageTracker, '#eec856', 0.82)
  const mossRockMat = makeFaunaGouacheMat(stageTracker, '#7c8470', 0.88)
  const leafLightMat = makeFaunaGouacheMat(stageTracker, KAZUO_OGA_PALETTE.sunlitSage, 0.86)
  const leafDeepMat = makeFaunaGouacheMat(stageTracker, KAZUO_OGA_PALETTE.richMoss, 0.86)
  const blossomPinkMat = makeFaunaGouacheMat(stageTracker, KAZUO_OGA_PALETTE.hoaBanBlush, 0.82)
  const blossomGoldMat = makeFaunaGouacheMat(stageTracker, KAZUO_OGA_PALETTE.lanternAmber, 0.82)

  // Smoothly beveled foundation plinth block (`y = -2.20m .. +0.02m`, zero raw BoxGeometry!)
  const skirtGeo = trackFaunaGeo(
    stageTracker,
    createRoundedDioramaSlabGeometry(7.8, 2.22, 6.0, 0.14, 0.024),
  )
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat)
  skirtMesh.position.set(0, -1.09, 0)
  baseGroup.add(skirtMesh)

  // Left half (`x = -3.90m .. +0.25m`): Homestead earthen & grassy courtyard deck (`top y = +0.34m`)
  const yardSlabGeo = trackFaunaGeo(
    stageTracker,
    createRoundedDioramaSlabGeometry(4.15, 0.30, 6.0, 0.12, 0.018),
  )
  const yardSlab = new THREE.Mesh(yardSlabGeo, earthMat)
  yardSlab.position.set(-1.825, 0.17, 0)
  baseGroup.add(yardSlab)

  const turfBorderGeo = trackFaunaGeo(
    stageTracker,
    createRoundedDioramaSlabGeometry(4.05, 0.04, 5.88, 0.10, 0.010),
  )
  const turfBorder = new THREE.Mesh(turfBorderGeo, meadowMat)
  turfBorder.position.set(-1.85, 0.33, 0)
  baseGroup.add(turfBorder)

  // Smooth C2 earthen pecking clearing patch in center of courtyard (`top y = +0.36m`, ref_01.jpg)
  const dirtPatchGeo = trackFaunaGeo(
    stageTracker,
    createOutwardVerticalLathe(
      [
        [-0.013, 1.56],
        [0.0, 1.52],
        [0.0125, 1.46],
      ],
      40,
      8,
      false,
      true,
    ),
  )
  const dirtPatch = new THREE.Mesh(dirtPatchGeo, earthMat)
  dirtPatch.position.set(-1.85, 0.348, 0.15)
  baseGroup.add(dirtPatch)

  // Right half (`x = +0.25m .. +3.90m`): Crystal-jade Sông Gâm shallow stream (`bed y = +0.05m`, `waterY = +0.24m`)
  const bedGeo = trackFaunaGeo(
    stageTracker,
    createRoundedDioramaSlabGeometry(3.65, 0.06, 6.0, 0.10, 0.012),
  )
  const bedMesh = new THREE.Mesh(bedGeo, sandBedMat)
  bedMesh.position.set(2.075, 0.02, 0)
  baseGroup.add(bedMesh)

  const sillGeo = trackFaunaGeo(
    stageTracker,
    createRoundedDioramaSlabGeometry(3.65, 0.26, 0.16, 0.05, 0.016),
  )
  for (const sideZ of [-2.92, 2.92]) {
    const sill = new THREE.Mesh(sillGeo, skirtMat)
    sill.position.set(2.075, 0.14, sideZ)
    baseGroup.add(sill)
  }
  const outerBank = new THREE.Mesh(
    trackFaunaGeo(
      stageTracker,
      createRoundedDioramaSlabGeometry(0.32, 0.32, 6.0, 0.08, 0.018),
    ),
    meadowMat,
  )
  outerBank.position.set(3.74, 0.17, 0)
  baseGroup.add(outerBank)

  const streamWaterY = 0.24
  const waterGeo = trackFaunaGeo(stageTracker, new THREE.PlaneGeometry(3.38, 5.68, 12, 16))
  waterGeo.rotateX(-Math.PI * 0.5)
  weldPositionSmoothNormals(waterGeo, 1.5e-4, true)
  const waterMesh = new THREE.Mesh(waterGeo, jadeStreamMat)
  waterMesh.position.set(1.94, streamWaterY, 0)
  baseGroup.add(waterMesh)

  // Braided bamboo winnowing tray (`mẹt thóc`) + scattered corn grains
  const trayRim = new THREE.Mesh(
    trackFaunaGeo(
      stageTracker,
      weldPositionSmoothNormals(new THREE.TorusGeometry(0.34, 0.026, 8, 18), 1.5e-4, true),
    ),
    bambooMat,
  )
  trayRim.rotation.x = Math.PI * 0.5
  trayRim.position.set(-2.65, 0.375, -1.15)
  baseGroup.add(trayRim)
  const trayDisc = new THREE.Mesh(
    trackFaunaGeo(
      stageTracker,
      createOutwardVerticalLathe(
        [
          [-0.008, 0.33],
          [0.0, 0.33],
          [0.008, 0.325],
        ],
        36,
        6,
        true,
        true,
      ),
    ),
    bambooMat,
  )
  trayDisc.position.set(-2.65, 0.365, -1.15)
  baseGroup.add(trayDisc)

  const rng = createDeterministicAvianRng(2026)
  const grainGeo = trackFaunaGeo(
    stageTracker,
    applyOutwardSphericalGouacheNormals(new THREE.SphereGeometry(0.012, 14, 12), 0, 0, 0, 0.6),
  )
  const grainInst = new THREE.InstancedMesh(grainGeo, grainMat, 46)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2
    const rad = rng() * 1.18
    dummy.position.set(-1.85 + Math.cos(a) * rad, 0.364, 0.15 + Math.sin(a) * rad)
    dummy.scale.set(1.2, 0.6, 0.9)
    dummy.updateMatrix()
    grainInst.setMatrixAt(i, dummy.matrix)
  }
  baseGroup.add(grainInst)

  // Smooth river-worn mossy shoreline cobbles (subdivided Icosahedron + gouache normal blend)
  for (let b = 0; b < 11; b++) {
    const bz = -2.5 + b * 0.5
    const cobbleGeo = trackFaunaGeo(
      stageTracker,
      applyOutwardSphericalGouacheNormals(
        new THREE.IcosahedronGeometry(0.16 + (b % 3) * 0.05, 2),
        0,
        0,
        0,
        0.74,
      ),
    )
    cobbleGeo.scale(1.25, 0.62, 1.05)
    weldPositionSmoothNormals(cobbleGeo, 1.5e-4, false)
    const cobble = new THREE.Mesh(cobbleGeo, mossRockMat)
    cobble.position.set(0.22 + (b % 2) * 0.14, 0.24, bz)
    baseGroup.add(cobble)
  }

  // Normal-transferred multi-tuft Kazuo Oga wildflower shrubs (never single-sphere lollipops!)
  const puffSmallGeo = trackFaunaGeo(
    stageTracker,
    applyOutwardSphericalGouacheNormals(new THREE.SphereGeometry(0.14, 12, 9), 0, -0.04, 0, 0.86),
  )
  const petalBloomGeo = trackFaunaGeo(
    stageTracker,
    createOutwardVerticalLathe(
      [
        [-0.008, 0.010],
        [0.0, 0.024],
        [0.008, 0.033],
      ],
      24,
      8,
      true,
      true,
    ),
  )

  const flowerAnchors: Array<[number, number]> = [
    [-0.22, -1.65],
    [-0.15, -0.35],
    [-0.25, 1.25],
    [-0.18, 2.10],
    [3.58, -1.10],
    [3.55, 1.35],
  ]
  for (let f = 0; f < flowerAnchors.length; f++) {
    const [fx, fz] = flowerAnchors[f]
    const fy = fx < 1.0 ? 0.35 : 0.31
    for (let t = 0; t < 4; t++) {
      const ta = (t / 4) * Math.PI * 2 + f * 0.8
      const tr = t === 0 ? 0.0 : 0.11
      const tuft = new THREE.Mesh(puffSmallGeo, t % 2 === 0 ? leafLightMat : leafDeepMat)
      tuft.scale.set(1.18, t === 0 ? 0.92 : 0.74, 1.12)
      tuft.position.set(fx + Math.cos(ta) * tr, fy + (t === 0 ? 0.11 : 0.07), fz + Math.sin(ta) * tr)
      baseGroup.add(tuft)
    }
    for (let k = 0; k < 5; k++) {
      const ka = (k / 5) * Math.PI * 2 + f
      const bloom = new THREE.Mesh(
        petalBloomGeo,
        (f + k) % 2 === 0 ? blossomPinkMat : blossomGoldMat,
      )
      bloom.position.set(
        fx + Math.cos(ka) * 0.14,
        fy + 0.19 + (k % 2) * 0.03,
        fz + Math.sin(ka) * 0.14,
      )
      bloom.rotation.set((k % 2 === 0 ? 0.2 : -0.2), ka, 0.15)
      baseGroup.add(bloom)
    }
  }

  const getCourtyardY = (x: number, z: number): number => {
    const d = Math.hypot(x + 1.85, z - 0.15)
    return d < 1.52 ? 0.36 : 0.35
  }

  // 1. Proud Highland Rooster (ref_03.jpg) — legs remain direct children of `heroRooster.group`
  // so `FaunaMotionEngine` grounding works 100% natively; `tailPivot` carries `roosterSickleTailAndScaledLegs`!
  const heroRooster = createSingleChickenRig({
    variant: 'rooster',
    scale: 1.36,
    seed: 303,
    sharedUniforms,
  })
  heroRooster.group.name = 'roosterHackleAndCombRig'
  heroRooster.tailPivot.name = 'roosterSickleTailAndScaledLegs'
  heroRooster.group.position.set(-1.12, getCourtyardY(-1.12, -0.82), -0.82)
  heroRooster.group.rotation.y = 0.62
  group.add(heroRooster.group)

  // 2. Russet Mother Hen + 4 Trailing Golden Chicks (ref_01.jpg)
  const henBrood = createHighlandChickenFlockGroup({
    centerXZ: [-1.95, 0.35],
    radiusM: 1.15,
    getGroundY: getCourtyardY,
    roosterCount: 0,
    henCount: 1,
    chickCount: 4,
    dioramaScale: 1.32,
    seed: 109,
    sharedUniforms,
  })
  henBrood.group.name = 'motherHenAndGoldenChicksFlock'
  group.add(henBrood.group)

  // 3. Pair of Paddling Vịt Bầu Suối Stream Ducks on Jade Stream (`waterY = +0.24m`)
  const duckPair = createStreamDuckFlockGroup({
    loopPointsXZ: [
      [1.35, -1.65],
      [2.55, -1.25],
      [2.65, 1.35],
      [1.45, 1.55],
    ],
    waterY: streamWaterY,
    count: 2,
    dioramaScale: 1.24,
    seed: 512,
    sharedUniforms,
  })
  duckPair.group.name = 'northernStreamDucksAndRipples'
  group.add(duckPair.group)

  // 4. Two Stalking & Fish-Spearing S-Neck Cò Trắng Egrets in Shallow Jade Stream (ref_04.jpg)
  const wadingEgretsGroup = new THREE.Group()
  wadingEgretsGroup.name = 'wadingWhiteEgretsSNeck'
  const egretA = createSculptedWhiteEgretRig({ scale: 1.25, seed: 601, sharedUniforms })
  egretA.group.position.set(0.76, 0.09, -0.95)
  egretA.group.rotation.y = 1.18
  const egretB = createSculptedWhiteEgretRig({ scale: 1.20, seed: 647, sharedUniforms })
  egretB.group.position.set(0.84, 0.08, 1.18)
  egretB.group.rotation.y = 0.72
  wadingEgretsGroup.add(egretA.group, egretB.group)
  group.add(wadingEgretsGroup)

  // 5. Soaring 3-Joint Cambered-Wing Egret Overhead
  const soaringEgret = createSoaringEgretBirdRig({ scale: 1.18, seed: 733, sharedUniforms })
  soaringEgret.group.name = 'soaringCamberedWingEgret'
  soaringEgret.group.position.set(1.65, 2.18, 0.15)
  group.add(soaringEgret.group)

  // 6. 5-Segment Carangiform Cá Lăng Catfish + Pair of Golden Carp in Clear Stream (`swimY = +0.13m`)
  const caLangSchool = createSinuousRiverFishSchoolGroup({
    loopPointsXZ: [
      [1.65, -2.05],
      [2.85, -0.95],
      [2.78, 1.75],
      [1.58, 0.95],
    ],
    swimY: 0.12,
    waterCeilingY: streamWaterY,
    variants: ['ca_lang_catfish'],
    dioramaScale: 1.26,
    seed: 811,
    sharedUniforms,
  })
  caLangSchool.group.name = 'sinuousCaLangCatfishRig'
  group.add(caLangSchool.group)

  const goldenCarpSchool = createSinuousRiverFishSchoolGroup({
    loopPointsXZ: [
      [1.28, -0.85],
      [2.38, -1.85],
      [2.92, 0.65],
      [1.52, 1.95],
    ],
    swimY: 0.14,
    waterCeilingY: streamWaterY,
    variants: ['golden_carp', 'golden_carp'],
    dioramaScale: 1.22,
    seed: 929,
    sharedUniforms,
  })
  goldenCarpSchool.group.name = 'sinuousGoldenCarpSchool'
  group.add(goldenCarpSchool.group)

  // 7. Swarm of 6 Bướm Phượng Xanh (`Papilio paris`) Swallowtails Over Wildflowers (ref_02.jpg)
  const butterflySwarm = createSwallowtailButterflySwarmGroup({
    count: 6,
    centerXZ: [-0.25, 0.15],
    radiusM: 1.55,
    heightRangeM: [0.46, 1.42],
    getGroundY: (x, z) => (x < 0.25 ? getCourtyardY(x, z) : streamWaterY),
    dioramaScale: 1.35,
    seed: 1207,
    sharedUniforms,
  })
  butterflySwarm.group.name = 'papilioParisButterflySwarm'
  group.add(butterflySwarm.group)

  enforceFaunaGouache(group, sharedUniforms)
  waterMesh.castShadow = false

  const update = (dt: number, elapsed: number): void => {
    heroRooster.update(dt, elapsed)
    henBrood.update(dt, elapsed)
    duckPair.update(dt, elapsed)
    egretA.update(dt, elapsed)
    egretB.update(dt, elapsed + 3.4)

    // Smooth overhead thermal circle & banking roll for the 3-joint soaring egret
    const skyAng = elapsed * 0.55
    const sx = 1.45 + Math.cos(skyAng) * 1.35
    const sz = Math.sin(skyAng) * 1.55
    soaringEgret.group.position.set(sx, 2.15 + Math.sin(elapsed * 1.4) * 0.12, sz)
    soaringEgret.group.rotation.set(0.04, Math.atan2(-Math.sin(skyAng), Math.cos(skyAng)), -0.22)
    soaringEgret.update(dt, elapsed)

    caLangSchool.update(dt, elapsed)
    goldenCarpSchool.update(dt, elapsed)
    butterflySwarm.update(dt, elapsed)
  }

  // Prime poses at t = 1.85s so single-frame turntable captures exhibit lively organic silhouettes
  update(1 / 30, 1.85)

  const dispose = (): void => {
    heroRooster.dispose()
    henBrood.dispose()
    duckPair.dispose()
    egretA.dispose()
    egretB.dispose()
    soaringEgret.dispose()
    caLangSchool.dispose()
    goldenCarpSchool.dispose()
    butterflySwarm.dispose()
    disposeFaunaTracker(stageTracker)
    group.clear()
  }

  return {
    spec: NAHANG_FAUNA_SHOWCASE_SPEC,
    group,
    namedNodes: {
      courtyardRiverbankDioramaBase: baseGroup,
      roosterHackleAndCombRig: heroRooster.group,
      roosterSickleTailAndScaledLegs: heroRooster.tailPivot,
      motherHenAndGoldenChicksFlock: henBrood.group,
      northernStreamDucksAndRipples: duckPair.group,
      wadingWhiteEgretsSNeck: wadingEgretsGroup,
      soaringCamberedWingEgret: soaringEgret.group,
      sinuousCaLangCatfishRig: caLangSchool.group,
      sinuousGoldenCarpSchool: goldenCarpSchool.group,
      papilioParisButterflySwarm: butterflySwarm.group,
    },
    nocturnalMaterials: [],
    update,
    dispose,
  }
}

/** Canonical alias matching `createNaHangBirdsAndFaunaShowcaseGroup` across Fauna Studio consumers */
export const createNaHangBirdsAndFaunaShowcaseGroup = createPoultryEgretFaunaShowcaseGroup
