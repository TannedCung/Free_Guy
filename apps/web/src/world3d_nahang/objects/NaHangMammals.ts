/**
 * Na Hang Highland Mammals & Endemic Primate (`NaHangMammals.ts`) — Consolidated Fauna Studio Facade.
 *
 * Routes all mammal species through the unified zero-GC **Fauna Studio** (`../fauna_studio/`):
 *  1. **Tày Water Buffalo (`Trâu bản`), Fuzzy Calf (`Nghé con`) & Symbiotic Perched Cattle Egret**:
 *     - 3-segment flexing/breathing spine (`pelvisGroup -> lumbarGroup -> thoracicGroup`), sculpted `u vai`
 *       thoracic hump, prominent iliac hip bones, dewlap throat fold, and double pale Tày throat chevrons.
 *     - 4-joint ungulate anatomy (`upperPivot -> lowerPivot -> hockCarpusPivot -> fetlockPasternPivot -> hoofMesh`)
 *       with true backward-angled bovine hock, coronary band, and dewclaws flush at `y = 0.000m`.
 *     - Mother–calf herding (`stepMotherCalfHerdingZeroGC`) with spring-lagged calf curiosity wander,
 *       grazing pauses, playful 2-beat trot catch-up bursts, and 4-point terrain slope pitch.
 *  2. **Bắc Hà Highland Spitz Dog (`Chó Bắc Hà` — `sable_brown`, `cinnamon_red`, `black_tan` + Puppy)**:
 *     - Normal-softened multi-tuft `neckRuffGroup` lion mane, feathered hind britches, cream chest bib & blaze,
 *       4-joint digitigrade cream-socked legs (backward canine hock + cushioned paw pads flush at `y = 0.000m`),
 *       and 3-segment proudly curled plumed spitz tail driven by `solveQuadrupedGaitZeroGC` & `stepCuriousDogMovementZeroGC`.
 *  3. **Endemic Flagship Primate — Tonkin Snub-Nosed Monkey (`Voọc Mũi Hếch`, *Rhinopithecus avunculus*)**:
 *     - Creamy-ivory crown/mantle contrasting velvety raven-black pelage, powder-blue orbital eye mask,
 *       upturned snub nose, peach-orange throat patch, articulated grasping limbs, and ultra-long `1.25x`-body
 *       creamy-tipped 3-segment balancing tail (`createTonkinSnubNosedMonkeyRig`, `createTonkinMonkeyCanopyTroop`).
 */
import * as THREE from 'three'
import {
  disposeHydratedGlbClone,
  hydrateAaaLandmarkGroup,
} from '../SharedGlbAssetRegistry'
import type { AaaAnimationController } from '../AaaGlbRuntime'
import {
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import {
  createFaunaTracker,
  disposeFaunaTracker,
  enforceFaunaGouache,
  makeFaunaGouacheMat,
  trackFaunaGeo,
  type CuriousDogMovementState,
  type MotherCalfHerdingState,
  type QuadrupedAnatomicalLeg,
  type QuadrupedBehaviorMode,
  type QuadrupedGaitType,
  type QuadrupedStudioRig,
} from '../fauna_studio/FaunaStudioContracts'
import { solveQuadrupedGaitZeroGC } from '../fauna_studio/FaunaMotionEngine'
import {
  createCuriousDogMovementState,
  createMotherCalfHerdingState,
  stepCuriousDogMovementZeroGC,
  stepMotherCalfHerdingZeroGC,
} from '../fauna_studio/FaunaMovementEcology'
import {
  buildTonkinMonkeyCanopyTroopAtelier,
  buildTonkinSnubNosedMonkeyAtelierRig,
  getBacHaDogFurTexture,
  getHornKeratinRingTexture,
  getHornkeratinRingTexture,
  getTonkinMonkeyFurTexture,
  getWaterBuffaloHideTexture,
  sculptBacHaDogStudioRig,
  sculptWaterBuffaloStudioRig,
  seededMammalUnit,
  weldSmoothNormals,
  type BacHaDogCoatVariant,
  type TonkinMonkeyBehavioralState,
  type TonkinMonkeyCanopyTroopOptions,
  type TonkinMonkeyCanopyTroopResult,
  type TonkinMonkeyRole,
  type TonkinSnubNosedMonkeyOptions,
  type TonkinSnubNosedMonkeyRigResult,
  type WaterBuffaloHideVariant,
} from '../fauna_studio/MammalSculptAtelier'

// Re-export all procedural gouache textures & species types for 100% backward compatibility
export {
  getBacHaDogFurTexture,
  getHornKeratinRingTexture,
  getHornkeratinRingTexture,
  getTonkinMonkeyFurTexture,
  getWaterBuffaloHideTexture,
  type BacHaDogCoatVariant,
  type TonkinMonkeyBehavioralState,
  type TonkinMonkeyCanopyTroopOptions,
  type TonkinMonkeyCanopyTroopResult,
  type TonkinMonkeyRole,
  type TonkinSnubNosedMonkeyOptions,
  type TonkinSnubNosedMonkeyRigResult,
  type WaterBuffaloHideVariant,
}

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
      'Adult Trâu Bản 3-segment flexing spine (pelvisGroup -> lumbarGroup -> thoracicGroup) with breathing ribcage, muscular thoracic shoulder hump (u vai), prominent iliac hip ridge, mud-dappled slate-charcoal hide texture (getWaterBuffaloHideTexture), and double pale Tày throat chevrons (vòng cổ khoang trắng)',
    adultBuffaloHeadAndJawRig:
      'Articulated 2-segment bovine neck & broad skull (neckPivot -> cervicalUpperPivot -> headPivot) with dewlap fold, wet slate muzzle pad & flared nostrils, figure-8 cud-chewing jawPivot + tongueMesh, blinking eyelidL/R over Ghibli catchlight eyes, and fly-flicking leaf-shaped earL & earR',
    sweptKeratinCrescentHorns:
      'Symmetric wide outward-backward-inward swept crescent horns (CatmullRomCurve3 tapered octagonal/ribbed TubeGeometry) wrapped in 3D transverse growth-ring ridges (getHornkeratinRingTexture)',
    articulatedClovenHoofLegsAndTail:
      'Four 4-joint articulated ungulate legs (frontL, frontR, hindL, hindR: upperPivot -> lowerPivot -> hockCarpusPivot [true backward bovine hock] -> fetlockPasternPivot -> cloven hoofMesh with coronary band & dewclaws flush at y = 0.000m) plus 3-segment fly-swishing tail (tailBase -> tailMid -> tailTip)',
    symbioticPerchedCattleEgret:
      "Symbiotic white cattle egret (cattleEgretNode) riding thoracicGroup with slender dark gripping legs, teardrop white plumage, balance-lifting egretWingL/R, S-curved egretNeckPivot, golden dagger beak, and active spine counter-pitch/roll",
    fuzzyTaupeCalfNgheCon:
      "Leggier fuzzy grey-taupe Nghé Con water buffalo calf (getWaterBuffaloHideTexture('taupe_calf')) with 3-segment spine, 4-joint ungulate legs, pale-rimmed ears, cute budding horn cones, tufted 3-segment tail, and 4-beat walk / 2-beat catch-up trot gait",
    bacHaSpitzTorsoAndLionRuff:
      'Fluffy Chó Bắc Hà highland spitz 3-segment body (pelvisGroup -> lumbarGroup -> thoracicGroup) with painterly double-coat fur brushstrokes (getBacHaDogFurTexture), feathered hind britches, cream chest bib, and normal-softened multi-tuft lion-mane neck ruff (neckRuffGroup)',
    bacHaExpressiveHeadAndEars:
      'Expressive Ghibli highland dog head (headPivot) with cheek ruffs, tan brow pips, dark button nose, muzzle blaze, happy panting jawPivot + pink tongueMesh, blinking eyelidL/R over warm catchlight eyes, and swiveling furry triangular earL & earR',
    bacHaPlumedTailAndSockedLegs:
      '3-segment high-curled plumed spitz tail (tailBase -> tailMid -> tailTip + feathered fur puffs) and four 4-joint digitigrade cream-socked legs (backward canine hock + cushioned paw pads flush at y = 0.000m) executing Hildebrand diagonal trot & play-bow biomechanics',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_04 show lateral hillside grazing profiles of Trâu bản, a full left-side profile of a trotting Nghé con calf, a 3/4 rear-and-turned-head view of a wallowing slate-charcoal buffalo with a perched white cattle egret, and a 3/4 front-left portrait of a fluffy Chó Bắc Hà village dog. Unseen opposite flanks, ventral bellies, chest briskets, oral cavities, and cloven hoof / paw soles are reconstructed via bilateral anatomical symmetry: closed 360-degree 3-segment axial LatheGeometry ribcages with continuous UV mapping, symmetric left/right crescent horns, ears, and 4-joint ungulate/digitigrade limb chains resting flush at y = 0.000m, plus a full 360-degree battered stone-and-earth plinth skirt plunging to y = -2.2m.',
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
// 2. Public Types & Backward-Compatible Rig Contracts
// ============================================================================

export type WaterBuffaloBehavioralState = 'walking' | 'grazing' | 'looking_chewing'
export type BacHaDogBehavioralState = 'trotting' | 'happy_sniff_wag' | 'play_bow'

export type ArticulatedQuadrupedLegNodes = QuadrupedAnatomicalLeg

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
  pelvisGroup: THREE.Group
  lumbarGroup: THREE.Group
  thoracicGroup: THREE.Group
  spineGroup: THREE.Group
  cervicalBasePivot: THREE.Group
  cervicalUpperPivot: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  jawPivot: THREE.Group
  tongueMesh: THREE.Object3D | null
  earL: THREE.Group
  earR: THREE.Group
  eyelidL: THREE.Object3D
  eyelidR: THREE.Object3D
  hornGroup: THREE.Group
  tailBase: THREE.Group
  tailMid: THREE.Group
  tailTip: THREE.Group
  legs: {
    frontL: ArticulatedQuadrupedLegNodes
    frontR: ArticulatedQuadrupedLegNodes
    hindL: ArticulatedQuadrupedLegNodes
    hindR: ArticulatedQuadrupedLegNodes
  }
  cattleEgretNode: THREE.Group | null
  egretNeckPivot: THREE.Group | null
  egretWingL: THREE.Object3D | null
  egretWingR: THREE.Object3D | null
  studioRig: QuadrupedStudioRig
  namedNodes: Record<string, THREE.Object3D>
  getBehavioralState(): WaterBuffaloBehavioralState
  update(
    dt: number,
    elapsed: number,
    walkSpeedMps?: number,
    isGrazingOverride?: boolean,
    groundSlopeRad?: number,
    turnRateRadPerSec?: number,
    gaitOverride?: QuadrupedGaitType,
  ): void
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
  pelvisGroup: THREE.Group
  lumbarGroup: THREE.Group
  thoracicGroup: THREE.Group
  spineGroup: THREE.Group
  neckRuffGroup: THREE.Group
  cervicalBasePivot: THREE.Group
  cervicalUpperPivot: THREE.Group
  headPivot: THREE.Group
  jawPivot: THREE.Group
  tongueMesh: THREE.Object3D | null
  earL: THREE.Group
  earR: THREE.Group
  eyelidL: THREE.Object3D
  eyelidR: THREE.Object3D
  tailPivot: THREE.Group
  tailBase: THREE.Group
  tailMid: THREE.Group
  tailTip: THREE.Group
  legs: {
    frontL: ArticulatedQuadrupedLegNodes
    frontR: ArticulatedQuadrupedLegNodes
    hindL: ArticulatedQuadrupedLegNodes
    hindR: ArticulatedQuadrupedLegNodes
  }
  studioRig: QuadrupedStudioRig
  namedNodes: Record<string, THREE.Object3D>
  getBehavioralState(): BacHaDogBehavioralState
  update(
    dt: number,
    elapsed: number,
    trotSpeedMps?: number,
    behaviorOverride?: BacHaDogBehavioralState,
    groundSlopeRad?: number,
    turnRateRadPerSec?: number,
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
  herdingState: MotherCalfHerdingState
  dogStates: CuriousDogMovementState[]
  update(dt: number, elapsed: number): void
  dispose(): void
}

// ============================================================================
// 3. Hero Species 1: Tày Water Buffalo (`Trâu bản`), Calf & Perched Cattle Egret
// ============================================================================

export function createWaterBuffaloRig(options: WaterBuffaloRigOptions = {}): WaterBuffaloRigResult {
  const isCalf = Boolean(options.isCalf)
  const withPerchedEgret = Boolean(options.withPerchedEgret && !isCalf)
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? (isCalf ? 209 : 107)
  const sharedUniforms = options.sharedUniforms

  const sculpted = sculptWaterBuffaloStudioRig({
    isCalf,
    withPerchedEgret,
    dioramaScale,
    seed,
    sharedUniforms,
  })
  const rig = sculpted.studioRig

  let activeState: WaterBuffaloBehavioralState = isCalf ? 'walking' : 'grazing'
  let lastEffectiveSpeed = 0.0
  let stateTimer = 2.6 + seededMammalUnit(seed, 5) * 3.2
  const defaultSpeed = isCalf ? 0.76 : 0.58
  const strideLengthM = isCalf ? 0.72 : 1.06

  const update = (
    dt: number,
    elapsed: number,
    walkSpeedMps?: number,
    isGrazingOverride?: boolean,
    groundSlopeRad?: number,
    turnRateRadPerSec?: number,
    gaitOverride?: QuadrupedGaitType,
  ): void => {
    const safeDt = Math.max(0, Math.min(0.1, dt))

    let effectiveSpeed = 0.0
    let solverBehavior: QuadrupedBehaviorMode = 'looking_chewing'

    if (walkSpeedMps !== undefined || isGrazingOverride !== undefined) {
      const spd = Math.max(0, walkSpeedMps ?? 0)
      if (isGrazingOverride === true) {
        activeState = 'grazing'
        solverBehavior = 'grazing'
        effectiveSpeed = spd
      } else if (spd > 0.04) {
        activeState = 'walking'
        solverBehavior = gaitOverride === 'diagonal_trot_2beat' ? 'trotting' : 'walking'
        effectiveSpeed = spd
      } else {
        activeState = 'looking_chewing'
        solverBehavior = 'looking_chewing'
        effectiveSpeed = 0.0
      }
    } else {
      stateTimer -= safeDt
      if (stateTimer <= 0) {
        if (activeState === 'walking') {
          activeState = 'grazing'
          stateTimer = 4.6 + seededMammalUnit(seed, Math.floor(elapsed) + 3) * 2.4
        } else if (activeState === 'grazing') {
          activeState = 'looking_chewing'
          stateTimer = 3.2 + seededMammalUnit(seed, Math.floor(elapsed) + 11) * 1.8
        } else {
          activeState = 'walking'
          stateTimer = 5.4 + seededMammalUnit(seed, Math.floor(elapsed) + 23) * 2.8
        }
      }
      effectiveSpeed = activeState === 'walking' ? defaultSpeed : 0.0
      solverBehavior = activeState
    }

    lastEffectiveSpeed = effectiveSpeed

    solveQuadrupedGaitZeroGC(rig, {
      dt: safeDt,
      elapsed,
      speedMps: effectiveSpeed,
      strideLengthM,
      gait: gaitOverride ?? (isCalf && effectiveSpeed > 1.02 ? 'diagonal_trot_2beat' : 'lateral_walk_4beat'),
      behavior: solverBehavior,
      groundSlopeRad,
      turnRateRadPerSec,
      isCalf,
    })
  }

  // Initial zero-step plantar grounding sync (`y = 0.000m`)
  solveQuadrupedGaitZeroGC(rig, {
    dt: 1 / 60,
    elapsed: 0.0,
    speedMps: 0.0,
    strideLengthM,
    gait: 'lateral_walk_4beat',
    behavior: 'looking_chewing',
    isCalf,
  })

  let aaaBuffaloCtrl: AaaAnimationController | null = null
  hydrateAaaLandmarkGroup(rig.root, 'fauna_water_buffalo.glb', {
    sharedUniforms,
    scale: (isCalf ? 0.62 : 1.0) * dioramaScale,
    autoPlayMotion: 'idle',
    onHydrated: (_clone, ctrl) => {
      aaaBuffaloCtrl = ctrl
      rig.root.userData.__aaaAnimCtrl = ctrl
    },
  })

  return {
    group: rig.root,
    bodyGroup: rig.bodyGroup,
    pelvisGroup: rig.pelvisGroup,
    lumbarGroup: rig.lumbarGroup,
    thoracicGroup: rig.thoracicGroup,
    spineGroup: rig.spineGroup,
    cervicalBasePivot: rig.cervicalBasePivot,
    cervicalUpperPivot: rig.cervicalUpperPivot,
    neckPivot: rig.neckPivot,
    headPivot: rig.headPivot,
    jawPivot: rig.jawPivot,
    tongueMesh: rig.tongueMesh,
    earL: rig.earL,
    earR: rig.earR,
    eyelidL: rig.eyelidL,
    eyelidR: rig.eyelidR,
    hornGroup: sculpted.hornGroup,
    tailBase: rig.tailBase,
    tailMid: rig.tailMid,
    tailTip: rig.tailTip,
    legs: rig.legs,
    cattleEgretNode: sculpted.cattleEgretNode,
    egretNeckPivot: sculpted.egretNeckPivot,
    egretWingL: sculpted.egretWingL,
    egretWingR: sculpted.egretWingR,
    studioRig: rig,
    namedNodes: sculpted.namedNodes,
    getBehavioralState: () => activeState,
    update: (...args: Parameters<typeof update>) => {
      update(...args)
      if (aaaBuffaloCtrl) {
        if (activeState === 'walking' || lastEffectiveSpeed > 0.08) {
          aaaBuffaloCtrl.setMotionState('move', 0.26)
          aaaBuffaloCtrl.setTimeScale(
            Math.max(0.65, Math.min(1.85, Math.max(lastEffectiveSpeed, 0.4) / 0.62)),
          )
        } else if (activeState === 'grazing') {
          aaaBuffaloCtrl.setMotionState('action', 0.3)
          aaaBuffaloCtrl.setTimeScale(1.0)
        } else {
          aaaBuffaloCtrl.setMotionState('idle', 0.3)
          aaaBuffaloCtrl.setTimeScale(1.0)
        }
      }
    },
    dispose: () => {
      rig.root.userData.__aaaDisposed = true
      disposeHydratedGlbClone(rig.root.userData.__aaaGlbClone as THREE.Object3D | undefined)
      disposeFaunaTracker(sculpted.tracker)
    },
  }
}

// ============================================================================
// 4. Hero Species 2: Bắc Hà Highland Spitz Dog (`Chó Bắc Hà`)
// ============================================================================

export function createBacHaVillageDogRig(
  options: BacHaVillageDogOptions = {},
): BacHaVillageDogRigResult {
  const coat: BacHaDogCoatVariant = options.coat ?? 'sable_brown'
  const isPuppy = Boolean(options.isPuppy)
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 409
  const sharedUniforms = options.sharedUniforms

  const sculpted = sculptBacHaDogStudioRig({
    coat,
    isPuppy,
    dioramaScale,
    seed,
    sharedUniforms,
  })
  const rig = sculpted.studioRig

  let activeState: BacHaDogBehavioralState = 'trotting'
  let lastEffectiveSpeed = 0.0
  let stateTimer = 2.6 + seededMammalUnit(seed, 7) * 2.5
  const defaultTrotSpeed = 1.36
  const strideLengthM = isPuppy ? 0.42 : 0.56

  const update = (
    dt: number,
    elapsed: number,
    trotSpeedMps?: number,
    behaviorOverride?: BacHaDogBehavioralState,
    groundSlopeRad?: number,
    turnRateRadPerSec?: number,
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
          stateTimer = 2.6 + seededMammalUnit(seed, Math.floor(elapsed) + 5) * 1.8
        } else if (activeState === 'happy_sniff_wag') {
          activeState = 'play_bow'
          stateTimer = 2.8 + seededMammalUnit(seed, Math.floor(elapsed) + 17) * 1.8
        } else {
          activeState = 'trotting'
          stateTimer = 3.8 + seededMammalUnit(seed, Math.floor(elapsed) + 31) * 2.4
        }
      }
      effectiveSpeed = activeState === 'trotting' ? defaultTrotSpeed : 0.0
    }

    lastEffectiveSpeed = effectiveSpeed

    solveQuadrupedGaitZeroGC(rig, {
      dt: safeDt,
      elapsed,
      speedMps: effectiveSpeed,
      strideLengthM,
      gait: 'diagonal_trot_2beat',
      behavior: activeState,
      groundSlopeRad,
      turnRateRadPerSec,
      isPuppy,
    })
  }

  // Initial zero-step plantar grounding sync (`y = 0.000m`)
  solveQuadrupedGaitZeroGC(rig, {
    dt: 1 / 60,
    elapsed: 0.0,
    speedMps: 0.0,
    strideLengthM,
    gait: 'diagonal_trot_2beat',
    behavior: 'happy_sniff_wag',
    isPuppy,
  })

  let aaaDogCtrl: AaaAnimationController | null = null
  hydrateAaaLandmarkGroup(rig.root, 'fauna_bac_ha_dog.glb', {
    sharedUniforms,
    scale: (isPuppy ? 0.6 : 1.0) * dioramaScale,
    autoPlayMotion: 'idle',
    onHydrated: (_clone, ctrl) => {
      aaaDogCtrl = ctrl
      rig.root.userData.__aaaAnimCtrl = ctrl
    },
  })

  return {
    group: rig.root,
    bodyGroup: rig.bodyGroup,
    pelvisGroup: rig.pelvisGroup,
    lumbarGroup: rig.lumbarGroup,
    thoracicGroup: rig.thoracicGroup,
    spineGroup: rig.spineGroup,
    neckRuffGroup: sculpted.neckRuffGroup,
    cervicalBasePivot: rig.cervicalBasePivot,
    cervicalUpperPivot: rig.cervicalUpperPivot,
    headPivot: rig.headPivot,
    jawPivot: rig.jawPivot,
    tongueMesh: rig.tongueMesh,
    earL: rig.earL,
    earR: rig.earR,
    eyelidL: rig.eyelidL,
    eyelidR: rig.eyelidR,
    tailPivot: sculpted.tailPivot,
    tailBase: rig.tailBase,
    tailMid: rig.tailMid,
    tailTip: rig.tailTip,
    legs: rig.legs,
    studioRig: rig,
    namedNodes: sculpted.namedNodes,
    getBehavioralState: () => activeState,
    update: (...args: Parameters<typeof update>) => {
      update(...args)
      if (aaaDogCtrl) {
        if (activeState === 'trotting' && lastEffectiveSpeed > 0.08) {
          aaaDogCtrl.setMotionState('move', 0.22)
          aaaDogCtrl.setTimeScale(Math.max(0.75, Math.min(1.75, lastEffectiveSpeed / 1.15)))
        } else if (activeState === 'play_bow' || activeState === 'happy_sniff_wag') {
          aaaDogCtrl.setMotionState('action', 0.24)
          aaaDogCtrl.setTimeScale(activeState === 'play_bow' ? 1.25 : 0.95)
        } else {
          aaaDogCtrl.setMotionState('idle', 0.26)
          aaaDogCtrl.setTimeScale(1.0)
        }
      }
    },
    dispose: () => {
      rig.root.userData.__aaaDisposed = true
      disposeHydratedGlbClone(rig.root.userData.__aaaGlbClone as THREE.Object3D | undefined)
      disposeFaunaTracker(sculpted.tracker)
    },
  }
}

// ============================================================================
// 5. Hero Species 3: Endemic Tonkin Snub-Nosed Monkey (`Voọc Mũi Hếch`)
// ============================================================================

function bindTonkinMonkeyAaaHydration(
  res: TonkinSnubNosedMonkeyRigResult,
  scale: number,
  sharedUniforms?: GhibliShaderUniforms,
): TonkinSnubNosedMonkeyRigResult {
  let aaaMonkeyCtrl: AaaAnimationController | null = null
  hydrateAaaLandmarkGroup(res.group, 'fauna_tonkin_monkey.glb', {
    sharedUniforms,
    scale,
    autoPlayMotion: 'idle',
    onHydrated: (_clone, ctrl) => {
      aaaMonkeyCtrl = ctrl
      res.group.userData.__aaaAnimCtrl = ctrl
    },
  })
  const origUpdate = res.update
  const origDispose = res.dispose
  const wrappedUpdate: typeof res.update = (...args) => {
    origUpdate(...args)
    if (aaaMonkeyCtrl) {
      const behavior = args[2] ?? res.getBehavioralState()
      if (behavior === 'canopy_hop') {
        aaaMonkeyCtrl.setMotionState('move', 0.16)
        aaaMonkeyCtrl.setTimeScale(1.35)
      } else if (behavior === 'branch_foraging' || behavior === 'grooming_relaxed') {
        aaaMonkeyCtrl.setMotionState('action', 0.28)
        aaaMonkeyCtrl.setTimeScale(1.0)
      } else {
        aaaMonkeyCtrl.setMotionState('idle', 0.28)
        aaaMonkeyCtrl.setTimeScale(1.0)
      }
    }
  }
  const wrappedDispose = () => {
    res.group.userData.__aaaDisposed = true
    disposeHydratedGlbClone(res.group.userData.__aaaGlbClone as THREE.Object3D | undefined)
    origDispose()
  }
  res.update = wrappedUpdate
  res.dispose = wrappedDispose
  return res
}

export function createTonkinSnubNosedMonkeyRig(
  options: TonkinSnubNosedMonkeyOptions = {},
): TonkinSnubNosedMonkeyRigResult {
  const res = buildTonkinSnubNosedMonkeyAtelierRig(options)
  return bindTonkinMonkeyAaaHydration(res, options.dioramaScale ?? 1.0, options.sharedUniforms)
}

export function createTonkinMonkeyCanopyTroop(
  options: TonkinMonkeyCanopyTroopOptions = {},
): TonkinMonkeyCanopyTroopResult {
  const troop = buildTonkinMonkeyCanopyTroopAtelier(options)
  const scale = options.dioramaScale ?? 1.0
  for (let i = 0; i < troop.monkeys.length; i++) {
    bindTonkinMonkeyAaaHydration(troop.monkeys[i], scale, options.sharedUniforms)
  }
  return troop
}

// ============================================================================
// 6. Ecological Mother–Calf Herding & Dog Patrol Pack (`createNaHangMammalHerdPack`)
// ============================================================================

function buildClosedSplineFromXZ(
  ptsXZ: readonly [number, number][],
  getHeight?: (x: number, z: number) => number,
): THREE.CatmullRomCurve3 {
  const vecs = ptsXZ.map(([x, z]) => new THREE.Vector3(x, getHeight ? getHeight(x, z) : 0, z))
  const curve = new THREE.CatmullRomCurve3(vecs, true, 'centripetal')
  curve.arcLengthDivisions = Math.max(120, vecs.length * 24)
  curve.updateArcLengths()
  return curve
}

export function createNaHangMammalHerdPack(
  options: NaHangMammalHerdPackOptions = {},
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

  const herdingState = createMotherCalfHerdingState(buffaloCurve, {
    initialU: 0.08,
    seed: seed + 11,
    getWalkableHeight: getH,
    followBehindM: 1.58,
    followLateralM: 0.88,
  })

  const dogStates: CuriousDogMovementState[] = [
    createCuriousDogMovementState(dogCurve, {
      initialU: 0.18,
      seed: seed + 43,
      getWalkableHeight: getH,
    }),
    createCuriousDogMovementState(dogCurve, {
      initialU: 0.62,
      seed: seed + 67,
      getWalkableHeight: getH,
    }),
  ]

  const buffaloes = [adultBuffalo, calfBuffalo]
  const dogs = [sableDog, cinnamonDog]

  const update = (dt: number, elapsed: number): void => {
    const safeDt = Math.max(0, Math.min(0.1, dt))

    // 1. Mother–Calf Herding + Symbiotic Perched Cattle Egret Balance + 4-Point Terrain Slope Pitch
    stepMotherCalfHerdingZeroGC(herdingState, {
      dt: safeDt,
      elapsed,
      curve: buffaloCurve,
      curveLengthM: bufLen,
      getWalkableHeight: getH,
      motherCruiseSpeedMps: 0.58,
      motherBodyLengthM: adultBuffalo.studioRig.bodyLengthM * 0.64,
      calfBodyLengthM: calfBuffalo.studioRig.bodyLengthM * 0.64,
      followBehindM: 1.58,
      followLateralM: 0.88,
      trotCatchupThresholdM: 1.62,
      groundClearanceOffsetM: 0.002,
    })

    adultBuffalo.group.position.set(herdingState.motherX, herdingState.motherY, herdingState.motherZ)
    adultBuffalo.group.rotation.y = herdingState.motherYawRad
    adultBuffalo.update(
      safeDt,
      elapsed,
      herdingState.motherSpeedMps,
      herdingState.motherBehavior === 'grazing',
      herdingState.motherSlopeRad,
      herdingState.motherTurnRateRad,
      'lateral_walk_4beat',
    )

    calfBuffalo.group.position.set(herdingState.calfX, herdingState.calfY, herdingState.calfZ)
    calfBuffalo.group.rotation.y = herdingState.calfYawRad
    calfBuffalo.update(
      safeDt,
      elapsed + 0.45,
      herdingState.calfSpeedMps,
      herdingState.calfBehavior === 'grazing',
      herdingState.calfSlopeRad,
      herdingState.calfTurnRateRad,
      herdingState.calfGait,
    )

    // 2. Curious Bắc Hà Spitz Dog Patrol (`diagonal_trot_2beat`, `'happy_sniff_wag'`, `'play_bow'`)
    for (let j = 0; j < dogs.length; j++) {
      const ds = dogStates[j]
      stepCuriousDogMovementZeroGC(ds, {
        dt: safeDt,
        elapsed: elapsed + j * 1.1,
        curve: dogCurve,
        curveLengthM: dogLen,
        getWalkableHeight: getH,
        trotSpeedMps: 1.35 + j * 0.06,
        bodyLengthM: 0.56,
        groundClearanceOffsetM: 0.002,
      })

      dogs[j].group.position.set(ds.x, ds.y, ds.z)
      dogs[j].group.rotation.y = ds.yawRad
      dogs[j].bodyGroup.rotation.z = ds.bankRollRad * 0.35
      dogs[j].update(
        safeDt,
        elapsed + j * 0.65,
        ds.speedMps,
        ds.behavior,
        ds.slopePitchRad,
        ds.turnRateRad,
      )
    }
  }

  update(1 / 30, 0.5)

  return {
    group,
    buffaloes,
    dogs,
    herdingState,
    dogStates,
    update,
    dispose: () => {
      for (const b of buffaloes) b.dispose()
      for (const d of dogs) d.dispose()
    },
  }
}

// ============================================================================
// 7. 4-Angle Turntable Showcase (`createWaterBuffaloAndDogShowcaseGroup`)
// ============================================================================

export function createWaterBuffaloAndDogShowcaseGroup(
  sharedUniforms?: GhibliShaderUniforms,
): HeroObjectBuildResult & { update(dt: number, elapsed: number): void; dispose(): void } {
  const plinthTracker = createFaunaTracker(sharedUniforms)
  const group = new THREE.Group()
  group.name = 'NaHangWaterBuffaloAndDogShowcase'

  const plinthGroup = new THREE.Group()
  plinthGroup.name = 'terracedMeadowWallowPlinth'
  group.add(plinthGroup)

  const skirtMat = makeFaunaGouacheMat(plinthTracker, '#7d7363', 0.90)
  const lowerMeadowMat = makeFaunaGouacheMat(plinthTracker, KAZUO_OGA_PALETTE.sunlitSage, 0.88)
  const upperTerraceMat = makeFaunaGouacheMat(plinthTracker, '#88b353', 0.87)
  const mudBankMat = makeFaunaGouacheMat(plinthTracker, '#635646', 0.84)
  const wallowWaterMat = makeFaunaGouacheMat(plinthTracker, '#5a846b', 0.76)
  const stoneBundMat = makeFaunaGouacheMat(plinthTracker, KAZUO_OGA_PALETTE.buffLimestone, 0.89)
  const reedStemMat = makeFaunaGouacheMat(plinthTracker, KAZUO_OGA_PALETTE.richMoss, 0.86)
  const cattailHeadMat = makeFaunaGouacheMat(plinthTracker, '#61412b', 0.90)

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

  const skirtGeo = trackFaunaGeo(
    plinthTracker,
    weldSmoothNormals(
      new THREE.ExtrudeGeometry(skirtShape, {
        depth: 2.16,
        curveSegments: 24,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 3,
      }),
      1e-4,
    ),
  )
  skirtGeo.rotateX(Math.PI * 0.5)
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat)
  skirtMesh.position.y = -0.02
  skirtMesh.receiveShadow = true
  plinthGroup.add(skirtMesh)

  const topDeckGeo = trackFaunaGeo(
    plinthTracker,
    weldSmoothNormals(
      new THREE.ExtrudeGeometry(skirtShape, {
        depth: 0.05,
        curveSegments: 24,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 3,
      }),
      1e-4,
    ),
  )
  topDeckGeo.rotateX(Math.PI * 0.5)
  const topDeckMesh = new THREE.Mesh(topDeckGeo, lowerMeadowMat)
  topDeckMesh.position.y = 0.005
  topDeckMesh.receiveShadow = true
  plinthGroup.add(topDeckMesh)

  // Stepped upper paddy-meadow terrace on right half (`y = +0.10m`, smooth rounded embankment shoulder)
  const upperBenchPts = [
    new THREE.Vector2(0.0, -0.05),
    new THREE.Vector2(2.08, -0.05),
    new THREE.Vector2(2.06, 0.015),
    new THREE.Vector2(1.98, 0.044),
    new THREE.Vector2(1.88, 0.05),
    new THREE.Vector2(0.0, 0.05),
  ]
  const upperBenchGeo = trackFaunaGeo(
    plinthTracker,
    weldSmoothNormals(new THREE.LatheGeometry(upperBenchPts, 20), 1e-4),
  )
  const upperBench = new THREE.Mesh(upperBenchGeo, upperTerraceMat)
  upperBench.scale.set(1.06, 1.0, 1.26)
  upperBench.position.set(1.95, 0.05, 0.2)
  upperBench.receiveShadow = true
  plinthGroup.add(upperBench)

  // Smooth river-worn terrace bund cobbles (`đá kè bờ ruộng`, zero flat Dodecahedron facets!)
  const rawBundRock = new THREE.SphereGeometry(0.18, 12, 8)
  const rPos = rawBundRock.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i)
    const y = rPos.getY(i)
    const z = rPos.getZ(i)
    const phi = Math.atan2(z, x)
    const swell = 1.0 + 0.08 * Math.cos(phi * 3.0) + 0.04 * Math.sin(y * 12.0)
    rPos.setXYZ(i, x * swell, y, z * swell)
  }
  rPos.needsUpdate = true
  const bundRockGeo = trackFaunaGeo(plinthTracker, weldSmoothNormals(rawBundRock, 1e-4))
  for (let b = 0; b < 11; b++) {
    const t = b / 10
    const ang = -1.28 + t * 2.56
    const rock = new THREE.Mesh(bundRockGeo, stoneBundMat)
    rock.position.set(1.95 - Math.cos(ang) * 2.08, 0.065, 0.2 + Math.sin(ang) * 2.48)
    rock.scale.set(1.25, 0.62, 0.95)
    rock.rotation.y = b * 0.7
    rock.castShadow = true
    rock.receiveShadow = true
    plinthGroup.add(rock)
  }

  // Shallow muddy wallow basin (`vũng đằm trâu`, ref_03.jpg) on left-rear terrace
  const mudRimPts = [
    new THREE.Vector2(0.0, -0.015),
    new THREE.Vector2(1.68, -0.015),
    new THREE.Vector2(1.64, 0.008),
    new THREE.Vector2(1.54, 0.015),
    new THREE.Vector2(0.0, 0.015),
  ]
  const mudRim = new THREE.Mesh(
    trackFaunaGeo(plinthTracker, weldSmoothNormals(new THREE.LatheGeometry(mudRimPts, 20), 1e-4)),
    mudBankMat,
  )
  mudRim.scale.set(1.04, 1.0, 0.94)
  mudRim.position.set(-1.92, 0.018, -0.42)
  mudRim.receiveShadow = true
  plinthGroup.add(mudRim)

  const wallowPts = [
    new THREE.Vector2(0.0, -0.011),
    new THREE.Vector2(1.38, -0.011),
    new THREE.Vector2(1.34, 0.011),
    new THREE.Vector2(0.0, 0.011),
  ]
  const wallowDisc = new THREE.Mesh(
    trackFaunaGeo(plinthTracker, weldSmoothNormals(new THREE.LatheGeometry(wallowPts, 20), 1e-4)),
    wallowWaterMat,
  )
  wallowDisc.scale.set(1.02, 1.0, 0.92)
  wallowDisc.position.set(-1.92, 0.026, -0.42)
  wallowDisc.receiveShadow = true
  plinthGroup.add(wallowDisc)

  // Cattail marsh reeds (`cỏ nến` behind the wallowing buffalo, smooth rounded stems & velvet spikes)
  const reedPivots: THREE.Group[] = []
  const stemPts = [
    new THREE.Vector2(0.0, -0.46),
    new THREE.Vector2(0.014, -0.44),
    new THREE.Vector2(0.011, 0.0),
    new THREE.Vector2(0.008, 0.44),
    new THREE.Vector2(0.0, 0.46),
  ]
  const stemGeo = trackFaunaGeo(
    plinthTracker,
    weldSmoothNormals(new THREE.LatheGeometry(stemPts, 16), 1e-4),
  )
  const spikePts = [
    new THREE.Vector2(0.0, -0.095),
    new THREE.Vector2(0.019, -0.075),
    new THREE.Vector2(0.023, 0.0),
    new THREE.Vector2(0.019, 0.075),
    new THREE.Vector2(0.0, 0.095),
  ]
  const spikeGeo = trackFaunaGeo(
    plinthTracker,
    weldSmoothNormals(new THREE.LatheGeometry(spikePts, 10), 1e-4),
  )
  for (let r = 0; r < 14; r++) {
    const reedPivot = new THREE.Group()
    const rx = -3.15 + (r / 13) * 2.75 + (seededMammalUnit(r, 41) - 0.5) * 0.22
    const rz = -2.15 + (seededMammalUnit(r, 53) - 0.5) * 0.55
    reedPivot.position.set(rx, 0.02, rz)

    const hScale = 0.82 + seededMammalUnit(r, 67) * 0.44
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

  // Compose all 4 Hero Quadrupeds on the Diorama Plinth
  const adultBuffaloRig = createWaterBuffaloRig({
    isCalf: false,
    withPerchedEgret: true,
    seed: 101,
    sharedUniforms,
  })
  adultBuffaloRig.group.position.set(-1.85, 0.036, -0.35)
  adultBuffaloRig.group.rotation.y = 0.54
  group.add(adultBuffaloRig.group)

  const calfBuffaloRig = createWaterBuffaloRig({
    isCalf: true,
    withPerchedEgret: false,
    seed: 202,
    sharedUniforms,
  })
  calfBuffaloRig.group.position.set(1.55, 0.101, -0.65)
  calfBuffaloRig.group.rotation.y = -0.58
  group.add(calfBuffaloRig.group)

  const sableDogRig = createBacHaVillageDogRig({
    coat: 'sable_brown',
    isPuppy: false,
    seed: 303,
    sharedUniforms,
  })
  sableDogRig.group.position.set(-1.15, 0.021, 1.55)
  sableDogRig.group.rotation.y = 0.82
  group.add(sableDogRig.group)

  const cinnamonDogRig = createBacHaVillageDogRig({
    coat: 'cinnamon_red',
    isPuppy: false,
    seed: 404,
    sharedUniforms,
  })
  cinnamonDogRig.group.position.set(1.35, 0.101, 1.35)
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

  enforceFaunaGouache(group, sharedUniforms)

  const update = (dt: number, elapsed: number): void => {
    const safeDt = Math.max(0, Math.min(0.1, dt))

    const adultGrazing = Math.sin(elapsed * 0.42) > 0.25
    adultBuffaloRig.update(safeDt, elapsed, adultGrazing ? 0.0 : 0.52, adultGrazing)

    const calfGrazing = Math.cos(elapsed * 0.48) > 0.45
    calfBuffaloRig.update(safeDt, elapsed + 1.3, calfGrazing ? 0.0 : 0.74, calfGrazing)

    sableDogRig.update(safeDt, elapsed, 1.36, 'trotting')
    cinnamonDogRig.update(safeDt, elapsed + 0.7, 0.0, 'play_bow')

    for (let i = 0; i < reedPivots.length; i++) {
      const rp = reedPivots[i]
      const gust = sampleTravelingWindGust(rp.position.x, rp.position.z, elapsed)
      rp.rotation.z = -0.05 - gust * 0.16
      rp.rotation.x = Math.sin(elapsed * 2.1 + i * 0.6) * 0.04 * gust
    }
  }

  for (let step = 0; step < 12; step++) {
    update(1 / 20, 0.8 + step * 0.05)
  }

  return {
    spec: NAHANG_MAMMALS_SHOWCASE_SPEC,
    group,
    namedNodes,
    nocturnalMaterials: [],
    update,
    dispose: () => {
      adultBuffaloRig.dispose()
      calfBuffaloRig.dispose()
      sableDogRig.dispose()
      cinnamonDogRig.dispose()
      disposeFaunaTracker(plinthTracker)
    },
  }
}
