/**
 * Na Hang Hydroelectric Dam & Tày–Dao Valley — Consolidated Studio Ghibli Character Rig Facade
 * & 4-Angle Cultural Courtyard Showcase (`GhibliCharacterRig.ts`).
 *
 * 100% of character skeleton sculpting, vernacular garments, procedural gouache CanvasTextures,
 * multi-part held/worn props, 32-joint biomechanical gait IK, 7 cultural craft artisans, and
 * valley scooter riders route cleanly through `../character_studio/` with zero duplicated
 * legacy rig/limb/head geometry builders!
 *
 * Preserves 100% backward export compatibility for `WorldAssembly.ts`, `KineticCorridors.ts`,
 * `AgentAvatar3D.ts`, `PlayerController.ts`, `TurntableHarness.tsx`, and `validate_world.ts`.
 */
import * as THREE from 'three'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import { sampleTravelingWindGust, type GhibliShaderUniforms } from '../GhibliMaterials'
import {
  DEFAULT_GHIBLI_DIORAMA_SCALE,
  TWO_PI,
  createStudioTracker,
  disposeStudioTracker,
  enforceStudioCharacterGouache,
  makeStudioGouacheMat,
  trackStudioGeo,
  type BuiltGhibliCharacterRig,
  type CharacterActivityPose,
  type CraftArtisanRole,
  type GhibliAgeCharacter,
  type GhibliAttireSpec,
  type GhibliAttireStyle,
  type GhibliBodyBuild,
  type GhibliBrowArch,
  type GhibliCharacterBuildOptions,
  type GhibliCharacterMotionState,
  type GhibliCharacterSpec,
  type GhibliEarringStyle,
  type GhibliEyeShape,
  type GhibliFaceSpec,
  type GhibliFacialExpression,
  type GhibliFacialHairStyle,
  type GhibliGlassesStyle,
  type GhibliHairStyle,
  type GhibliHeadgear,
  type GhibliHeldProp,
  type GhibliStature,
  type GhibliWalkAnimParams,
  type HandGripMode,
  type NaHangCraftArtisanRole,
  type StudioCharacterRig,
  type StudioMotionParams,
  type StudioMotionState,
} from '../character_studio/CharacterStudioContracts'
import {
  CRAFT_ARTISAN_ROLES,
  createArticulatedScooterRiderGroup,
  createNaHangCraftArtisanGroup,
  getCraftArtisanActivityPose,
  getCraftArtisanStudioSpec,
  type ArticulatedScooterRiderOptions,
  type ArticulatedScooterRiderResult,
  type NaHangCraftArtisanOptions,
  type NaHangCraftArtisanResult,
} from '../character_studio/CraftArtisansCatalog'
import {
  animateGhibliCharacterWalkZeroGC,
  applyHandGripPoseZeroGC,
  isStudioCharacterRig,
  solveCharacterMotionZeroGC,
} from '../character_studio/MotionEngine'
import { assembleCharacterInStudio } from '../character_studio/SkeletonRigStudio'
import {
  getRedDaoBrocadeTexture,
  getRitualRobeTapestryTexture,
  getTayIndigoWeaveTexture,
  getWovenBambooGuiTexture,
} from '../character_studio/VernacularAtelier'
import {
  VRM_HERO_VERTICAL_SLICE_SPEC,
  VRM_SAMPLE_CDN_FALLBACK_URL,
  VrmCharacterAdapter,
  computeVrmBlinkWeight,
  computeVrmVisemeWeights,
  convertStandardMaterialToGhibliMToon,
  convertStandardMaterialToGlossyCornea,
  createBaHoaFourWayComparisonShowcaseGroup,
  createVrmCharacterAdapter,
  createVrmGltfLoader,
  createVrmHeroVerticalSliceShowcaseGroup,
  discoverGlbMorphTargetBindings,
  harmonizeVrmMaterialsForGhibli,
  isEyeMaterial,
  isGlossyCorneaMaterial,
  isMetallicOrnamentMaterial,
  loadVrmAnimationAsset,
  mapGhibliExpressionToVrmWeights,
  normalizeAndGroundSkinnedRoot,
  type BaHoaFourWayComparisonOptions,
  type BaHoaFourWayComparisonResult,
  type VrmCharacterAdapterOptions,
  type VrmExpressionWeights,
  type VrmHeroShowcaseResult,
  type VrmMaterialHarmonizeOptions,
  type VrmMaterialHarmonizeReport,
  type VrmPlayAnimationOptions,
  type VrmRenderMode,
  type VrmVerticalSliceOptions,
  type VrmVisemeWeights,
} from '../character_studio/VrmCharacterAdapter'

// ============================================================================
// 1. Re-Export Full Public Surface (100% Contract Compatibility)
// ============================================================================

export {
  DEFAULT_GHIBLI_DIORAMA_SCALE,
  CRAFT_ARTISAN_ROLES,
  animateGhibliCharacterWalkZeroGC,
  applyHandGripPoseZeroGC,
  createArticulatedScooterRiderGroup,
  createNaHangCraftArtisanGroup,
  getCraftArtisanActivityPose,
  getCraftArtisanStudioSpec,
  getRedDaoBrocadeTexture,
  getRitualRobeTapestryTexture,
  getTayIndigoWeaveTexture,
  getWovenBambooGuiTexture,
  isStudioCharacterRig,
  solveCharacterMotionZeroGC,
  VRM_HERO_VERTICAL_SLICE_SPEC,
  VRM_SAMPLE_CDN_FALLBACK_URL,
  VrmCharacterAdapter,
  computeVrmBlinkWeight,
  computeVrmVisemeWeights,
  convertStandardMaterialToGhibliMToon,
  convertStandardMaterialToGlossyCornea,
  createBaHoaFourWayComparisonShowcaseGroup,
  createVrmCharacterAdapter,
  createVrmGltfLoader,
  createVrmHeroVerticalSliceShowcaseGroup,
  discoverGlbMorphTargetBindings,
  harmonizeVrmMaterialsForGhibli,
  isEyeMaterial,
  isGlossyCorneaMaterial,
  isMetallicOrnamentMaterial,
  loadVrmAnimationAsset,
  mapGhibliExpressionToVrmWeights,
  normalizeAndGroundSkinnedRoot,
}

export type {
  BaHoaFourWayComparisonOptions,
  BaHoaFourWayComparisonResult,
  VrmCharacterAdapterOptions,
  VrmExpressionWeights,
  VrmHeroShowcaseResult,
  VrmMaterialHarmonizeOptions,
  VrmMaterialHarmonizeReport,
  VrmPlayAnimationOptions,
  VrmRenderMode,
  VrmVerticalSliceOptions,
  VrmVisemeWeights,
  ArticulatedScooterRiderOptions,
  ArticulatedScooterRiderResult,
  BuiltGhibliCharacterRig,
  CharacterActivityPose,
  CraftArtisanRole,
  GhibliAgeCharacter,
  GhibliAttireSpec,
  GhibliAttireStyle,
  GhibliBodyBuild,
  GhibliBrowArch,
  GhibliCharacterBuildOptions,
  GhibliCharacterMotionState,
  GhibliCharacterSpec,
  GhibliEarringStyle,
  GhibliEyeShape,
  GhibliFaceSpec,
  GhibliFacialExpression,
  GhibliFacialHairStyle,
  GhibliGlassesStyle,
  GhibliHairStyle,
  GhibliHeadgear,
  GhibliHeldProp,
  GhibliStature,
  GhibliWalkAnimParams,
  HandGripMode,
  NaHangCraftArtisanOptions,
  NaHangCraftArtisanResult,
  NaHangCraftArtisanRole,
  StudioCharacterRig,
  StudioMotionParams,
  StudioMotionState,
}

/**
 * Primary character builder — routes 100% of character assembly through the unified
 * 32-joint `CharacterStudio` (`SkeletonRigStudio` + `VernacularAtelier` + `HeldPropAtelier`).
 */
export function buildGhibliCharacterRig(
  spec: GhibliCharacterSpec,
  options?: GhibliCharacterBuildOptions,
): StudioCharacterRig {
  return assembleCharacterInStudio(spec, options)
}

// ============================================================================
// 2. Phase 3 ObjectSculptSpec (1:1 Mapped to sculpt_spec.json & Showcase Nodes)
// ============================================================================

const CHARACTER_REF_PHOTOS = [
  'docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_01.jpg',
  'docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_02.jpg',
  'docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_03.jpg',
  'docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_04.jpg',
]

export const GHIBLI_CHARACTERS_SHOWCASE_SPEC: ObjectSculptSpec = {
  objectId: 'ghibli_tay_dao_characters',
  realWorldName:
    'Nhân Vật & Nghệ Nhân Văn Hóa Tày – Dao Đỏ Na Hang (Studio Ghibli Articulated Highland Villagers & Craft Artisans)',
  boundsM: [7.6, 2.85, 5.8],
  topologyClasses: {
    sandstoneTerraceStage: 'lofted-embankment',
    latheTunicTorsoAndSleeves: 'lathe-cylindrical',
    splitAoChamSkirtPanels: 'curved-ribbon',
    articulatedMultiJointLimbs: 'articulated-truss',
    khanDoDaoFoldedTurban: 'curved-ribbon',
    daoRitualScallopedCrown: 'sloped-prism',
    silverTorqueAndTasselCurves: 'swept-channel',
    wovenBambooGuiAndNonLa: 'lathe-cylindrical',
  },
  detailInventory: {
    sandstoneTerraceStage:
      'Battered sandstone-cobble & mossy limestone highland terrace stage (7.6m x 5.8m, y = -2.2m .. 0.0m skirt) with warm flagstone curb stones, low ironwood weaver bench, and carved wooden ritual drum stand',
    tayBrocadeWeaverHero:
      'Seated Tày brocade artisan woman in side-slit indigo Áo chàm (getTayIndigoWeaveTexture), folded Khăn chàm headscarf, wide black waist sash, silver Kiềng cổ neck torque & Xà tích side chain, passing a wooden shuttle across her lap',
    redDaoFestivalWomanHero:
      'Red Dao festival woman in deep-indigo ceremonial tunic with getRedDaoBrocadeTexture cross-stitch lapels & striped cuffs, 18 crimson wool collar pom-poms (chùm bông đỏ), 7 embossed square silver chest clasps (nẹp bạc), and wide folded scarlet Khăn đỏ turban with black-white striped arch band & swinging red yarn tassels',
    daoRitualDrummerHero:
      'Ceremonial Dao/Tày Thầy Tào ritual master in getRitualRobeTapestryTexture golden-dragon & phoenix vestment with hanging brocade streamers, upturned scalloped festival crown with turned spire finial, bronze chuông Dao bell in left hand, and wooden drumstick in right hand',
    shanTeaHarvesterElderHero:
      'Tày highland tea elder in weathered indigo harvester tunic, lathe-turned Nón lá conical palm hat, and diagonal-weave bamboo Gùi back-basket (getWovenBambooGuiTexture) brimming with silvery-white Chè Shan Tuyết tea buds on twin curved shoulder straps',
    evnEngineerAndFluteChildPair:
      'Tall athletic EVN dam inspector in safety hard hat & reflective vest holding piezometer gauge clipboard beside a cheerful highland child playing a horizontal bamboo sáo trúc flute with gentle melodic sway',
    articulatedTwoJointLegGait:
      'Multi-joint hip -> LatheGeometry tapered trouser thigh -> knee -> flared trouser calf -> ankle -> upturned embroidered Tày cloth slipper / rounded Ghibli shoe seated 100% flush at y = 0.000m',
    splitAoChamSkirtAndSash:
      'Articulated front/back curved-ribbon Áo chàm & Dao tunic skirt panels (tunicHemFront, tunicHemBack) plus knotted waist sash with spring-damped trailing sash ribbons (sashTailPivot)',
    expressiveBlinkingGhibliHead:
      'Vertex-sculpted normal-softened Studio Ghibli face with 3D nose bridge, rosy gouache cheeks, sclera + iris + ivory catchlight eyes, crescent blinking eyelids (eyelidL/eyelidR), silver hoop earrings, and spring-pivoted hair braids',
    proceduralTextileCanvasSuite:
      'Four cached SSR-safe procedural gouache CanvasTextures: getRedDaoBrocadeTexture, getTayIndigoWeaveTexture, getRitualRobeTapestryTexture, and getWovenBambooGuiTexture',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_03 show front and 3/4 views of the Tày 5-panel side-slit Áo chàm, wide sash, embroidered slippers, and Red Dao folded scarlet Khăn đỏ turban, pom-pom collar, silver nẹp bạc clasps, and striped cuffs, while ref_04 shows the full flat dorsal ceremonial Thầy Tào tapestry panel and scalloped crowns. Unseen rear garment backs, chignon hair buns beneath folded headscarves, knotted rear sash tails, Gùi basket shoulder-strap anchor loops, and curved rear skirt panels (tunicHemBack) are reconstructed using authentic Tày/Dao tailoring symmetry so all 4 turntable azimuths (0°/90°/180°/270°) read cleanly in full 3D.',
  referencePhotos: CHARACTER_REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 24, elevationDeg: 19, distanceScale: 1.62 },
}

export interface GhibliCharactersShowcaseResult extends HeroObjectBuildResult {
  update: (dt: number, elapsed: number) => void
  dispose: () => void
}

// ============================================================================
// 3. Studio Ghibli Highland Sandstone Courtyard Showcase (`createGhibliCharactersShowcaseGroup`)
// ============================================================================

export function createGhibliCharactersShowcaseGroup(
  sharedUniforms?: GhibliShaderUniforms,
): GhibliCharactersShowcaseResult {
  const tracker = createStudioTracker(sharedUniforms)
  const group = new THREE.Group()
  group.name = 'ghibli_tay_dao_characters_showcase'

  // --------------------------------------------------------------------------
  // 1. `sandstoneTerraceStage`: 7.6m x 5.8m terraced courtyard (`y = -2.2m .. 0.0m` skirt)
  // --------------------------------------------------------------------------
  const sandstoneTerraceStage = new THREE.Group()
  sandstoneTerraceStage.name = 'sandstoneTerraceStage'
  group.add(sandstoneTerraceStage)

  const cobbleMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.sandstoneCobble, 0.88)
  const limestoneMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.buffLimestone, 0.87)
  const stoneSkirtMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.riprapWarmGrey, 0.9)
  const mossTrimMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.richMoss, 0.88)
  const timberMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.darkStiltTimber, 0.86)
  const bambooMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.agedBamboo, 0.82)
  const terracottaMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.terracottaRoof, 0.86)
  const blossomMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.hoaBanBlush, 0.82)
  const lanternGlowMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.lanternAmber, 0.78, {
    emissive: KAZUO_OGA_PALETTE.lanternAmber,
    emissiveIntensity: 0.62,
    nocturnal: true,
  })

  // Battered foundation skirt (`y = -2.20m .. -0.08m`) + top sandstone deck (`y = -0.08m .. 0.00m`)
  const skirtShape = new THREE.Shape()
  const hw = 3.74
  const hd = 2.84
  skirtShape.moveTo(-hw, -hd)
  skirtShape.lineTo(hw, -hd)
  skirtShape.lineTo(hw, hd)
  skirtShape.lineTo(-hw, hd)
  skirtShape.closePath()

  const skirtGeo = trackStudioGeo(
    tracker,
    new THREE.ExtrudeGeometry(skirtShape, {
      depth: 2.12,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.12,
      bevelSegments: 2,
    }),
  )
  skirtGeo.rotateX(Math.PI * 0.5)
  const skirtMesh = new THREE.Mesh(skirtGeo, stoneSkirtMat)
  skirtMesh.position.y = -0.08
  skirtMesh.receiveShadow = true
  sandstoneTerraceStage.add(skirtMesh)

  const deckMesh = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.BoxGeometry(7.52, 0.08, 5.72)),
    cobbleMat,
  )
  deckMesh.position.y = -0.04
  deckMesh.receiveShadow = true
  sandstoneTerraceStage.add(deckMesh)

  // Raised `+0.08m` rear dressed-limestone ceremonial dais (`z in [-2.42, -0.46]`) for clear 2-tier sightlines
  const rearDaisY = 0.08
  const rearDais = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.BoxGeometry(6.76, rearDaisY, 1.96)),
    limestoneMat,
  )
  rearDais.position.set(0.18, rearDaisY * 0.5, -1.44)
  rearDais.receiveShadow = true
  sandstoneTerraceStage.add(rearDais)

  // Hand-fitted sandstone courtyard flagstone pavers across foreground apron
  const paverGeo = trackStudioGeo(tracker, new THREE.CylinderGeometry(0.32, 0.34, 0.014, 7))
  for (let p = 0; p < 9; p++) {
    const px = -2.4 + p * 0.6
    const pz = 0.32 + (p % 2 === 0 ? 0.18 : -0.12)
    const paver = new THREE.Mesh(paverGeo, p % 2 === 0 ? limestoneMat : cobbleMat)
    paver.position.set(px, 0.004, pz)
    paver.rotation.y = p * 0.7
    paver.receiveShadow = true
    sandstoneTerraceStage.add(paver)
  }

  // Mossy karst limestone border curb stones & wildflower planters
  const curbGeo = trackStudioGeo(tracker, new THREE.DodecahedronGeometry(0.22, 1))
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * TWO_PI
    const curb = new THREE.Mesh(curbGeo, i % 3 === 0 ? mossTrimMat : stoneSkirtMat)
    curb.scale.set(1.28, 0.4, 0.92)
    curb.position.set(Math.cos(ang) * 3.48, 0.028, Math.sin(ang) * 2.58)
    curb.receiveShadow = true
    sandstoneTerraceStage.add(curb)
  }

  // Courtyard bamboo & ironwood lantern post (`nocturnal: true`)
  const post = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.CylinderGeometry(0.044, 0.056, 1.98, 8)),
    timberMat,
  )
  post.position.set(-3.26, 0.99, -2.18)
  post.castShadow = true
  const crossArm = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.CylinderGeometry(0.024, 0.028, 0.48, 7)),
    bambooMat,
  )
  crossArm.rotation.x = Math.PI * 0.5
  crossArm.position.set(-3.26, 1.92, -2.02)
  sandstoneTerraceStage.add(post, crossArm)

  const lanternPivot = new THREE.Group()
  lanternPivot.name = 'showcaseCourtyardLanternPivot'
  lanternPivot.position.set(-3.26, 1.9, -1.84)
  const lanternHood = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.ConeGeometry(0.16, 0.09, 10)),
    terracottaMat,
  )
  lanternHood.position.y = -0.08
  const lanternCore = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.CylinderGeometry(0.095, 0.082, 0.22, 10)),
    lanternGlowMat,
  )
  lanternCore.position.y = -0.21
  lanternPivot.add(lanternHood, lanternCore)
  sandstoneTerraceStage.add(lanternPivot)

  // Terracotta courtyard flower pot on SE corner
  const flowerPot = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.CylinderGeometry(0.16, 0.12, 0.22, 12)),
    terracottaMat,
  )
  flowerPot.position.set(3.22, 0.11, 2.18)
  const bushCrown = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.SphereGeometry(0.19, 10, 8)),
    mossTrimMat,
  )
  bushCrown.scale.set(1.1, 0.8, 1.1)
  bushCrown.position.set(3.22, 0.26, 2.18)
  const blossomCrown = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.SphereGeometry(0.11, 8, 7)),
    blossomMat,
  )
  blossomCrown.position.set(3.24, 0.35, 2.16)
  sandstoneTerraceStage.add(flowerPot, bushCrown, blossomCrown)

  // --------------------------------------------------------------------------
  // 2. `tayBrocadeWeaverHero`: Seated Tày Loom Weaver + Seated Tày Hát Then Singer
  // --------------------------------------------------------------------------
  const tayBrocadeWeaverHero = new THREE.Group()
  tayBrocadeWeaverHero.name = 'tayBrocadeWeaverHero'
  group.add(tayBrocadeWeaverHero)

  const weaver = createNaHangCraftArtisanGroup({
    role: 'tay_brocade_weaver',
    seed: 101,
    dioramaScale: 1.28,
    includeWorkstation: true,
    sharedUniforms,
  })
  weaver.group.position.set(-2.24, 0.004, 1.06)
  weaver.group.rotation.y = 0.42
  tayBrocadeWeaverHero.add(weaver.group)

  const hatThenSinger = createNaHangCraftArtisanGroup({
    role: 'tay_hat_then_singer',
    seed: 108,
    dioramaScale: 1.28,
    includeWorkstation: true,
    sharedUniforms,
  })
  hatThenSinger.group.position.set(-0.96, 0.004, 1.48)
  hatThenSinger.group.rotation.y = 0.18
  tayBrocadeWeaverHero.add(hatThenSinger.group)

  // --------------------------------------------------------------------------
  // 3. `redDaoFestivalWomanHero`: Expressive Mid-Stride Red Dao Festival Hero
  // --------------------------------------------------------------------------
  const redDaoFestivalWomanHero = new THREE.Group()
  redDaoFestivalWomanHero.name = 'redDaoFestivalWomanHero'
  redDaoFestivalWomanHero.position.set(0.32, 0.004, 1.38)
  redDaoFestivalWomanHero.rotation.y = -0.16
  group.add(redDaoFestivalWomanHero)

  const redDaoRig = buildGhibliCharacterRig(
    {
      stature: 'average',
      heightM: 1.61,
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
    },
    {
      id: 'red_dao_festival_woman',
      seed: 202,
      dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE,
      sharedUniforms,
    },
  )
  redDaoFestivalWomanHero.add(redDaoRig.root)

  // --------------------------------------------------------------------------
  // 4. `daoRitualDrummerHero`: `Thầy Tào` Ceremonial Drummer + Highland Blacksmith
  // --------------------------------------------------------------------------
  const daoRitualDrummerHero = new THREE.Group()
  daoRitualDrummerHero.name = 'daoRitualDrummerHero'
  group.add(daoRitualDrummerHero)

  const drummer = createNaHangCraftArtisanGroup({
    role: 'dao_ritual_drummer',
    seed: 303,
    dioramaScale: 1.3,
    includeWorkstation: true,
    sharedUniforms,
  })
  drummer.group.position.set(-1.34, rearDaisY + 0.004, -1.32)
  drummer.group.rotation.y = 0.26
  daoRitualDrummerHero.add(drummer.group)

  const blacksmith = createNaHangCraftArtisanGroup({
    role: 'tay_dao_blacksmith',
    seed: 309,
    dioramaScale: 1.28,
    includeWorkstation: true,
    sharedUniforms,
  })
  blacksmith.group.position.set(0.18, rearDaisY + 0.004, -1.44)
  blacksmith.group.rotation.y = -0.06
  daoRitualDrummerHero.add(blacksmith.group)

  // --------------------------------------------------------------------------
  // 5. `shanTeaHarvesterElderHero`: Silver-Bearded Tea Elder + Glowing Wok Hearth
  // --------------------------------------------------------------------------
  const shanTeaHarvesterElderHero = new THREE.Group()
  shanTeaHarvesterElderHero.name = 'shanTeaHarvesterElderHero'
  shanTeaHarvesterElderHero.position.set(2.26, 0.004, 1.02)
  shanTeaHarvesterElderHero.rotation.y = -0.44
  group.add(shanTeaHarvesterElderHero)

  const teaElder = createNaHangCraftArtisanGroup({
    role: 'shan_tea_roaster',
    seed: 404,
    dioramaScale: 1.3,
    includeWorkstation: true,
    sharedUniforms,
  })
  shanTeaHarvesterElderHero.add(teaElder.group)

  // --------------------------------------------------------------------------
  // 6. `evnEngineerAndFluteChildPair`: EVN Dam Inspector + `5.2`-Head Flute Child
  // --------------------------------------------------------------------------
  const evnEngineerAndFluteChildPair = new THREE.Group()
  evnEngineerAndFluteChildPair.name = 'evnEngineerAndFluteChildPair'
  evnEngineerAndFluteChildPair.position.set(1.94, rearDaisY + 0.004, -1.24)
  group.add(evnEngineerAndFluteChildPair)

  const evnRig = buildGhibliCharacterRig(
    {
      stature: 'tall',
      heightM: 1.75,
      bodyBuild: 'athletic',
      widthScale: 1.04,
      face: {
        skinTone: '#ddb18a',
        irisColor: '#36261b',
        blushColor: '#d98a7a',
        expression: 'warm_smile',
        eyeShape: 'round_warm',
        browArch: 'determined',
        noseProfile: 'straight_bridge',
        ageCharacter: 'adult',
        glasses: 'safety_clear',
      },
      hairStyle: 'short_parted',
      hairColor: '#26242a',
      headgear: 'evn_hard_hat',
      headgearColor: '#efb83c',
      attire: {
        style: 'evn_inspector_vest',
        primaryColor: '#4c6885',
        secondaryColor: '#de6f35',
        accentColor: '#efe6c8',
        trouserColor: '#2f3d4f',
        shoeColor: '#42352c',
      },
      heldProp: 'dam_clipboard_gauge',
    },
    {
      id: 'evn_dam_inspector',
      seed: 505,
      dioramaScale: 1.3,
      sharedUniforms,
      activityPose: 'inspecting_clipboard',
    },
  )
  evnRig.root.position.set(-0.34, 0, -0.14)
  evnRig.root.rotation.y = -0.26
  evnEngineerAndFluteChildPair.add(evnRig.root)

  const fluteChild = createNaHangCraftArtisanGroup({
    role: 'buffalo_flute_child',
    seed: 606,
    dioramaScale: 1.34,
    includeWorkstation: true,
    sharedUniforms,
  })
  fluteChild.group.position.set(0.54, 0, 0.24)
  fluteChild.group.rotation.y = -0.36
  evnEngineerAndFluteChildPair.add(fluteChild.group)

  // --------------------------------------------------------------------------
  // 7. `proceduralTextileCanvasSuite`: Mortised Timber Rack Displaying All 4 CanvasTextures
  // --------------------------------------------------------------------------
  const proceduralTextileCanvasSuite = new THREE.Group()
  proceduralTextileCanvasSuite.name = 'proceduralTextileCanvasSuite'
  proceduralTextileCanvasSuite.position.set(-2.96, 0.004, -0.56)
  proceduralTextileCanvasSuite.rotation.y = 0.52
  group.add(proceduralTextileCanvasSuite)

  const rackBar = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.CylinderGeometry(0.028, 0.028, 1.36, 8)),
    bambooMat,
  )
  rackBar.rotation.z = Math.PI * 0.5
  rackBar.position.y = 1.12
  proceduralTextileCanvasSuite.add(rackBar)

  for (const px of [-0.62, 0.62]) {
    const leg = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CylinderGeometry(0.032, 0.04, 1.16, 8)),
      timberMat,
    )
    leg.position.set(px, 0.58, 0)
    leg.castShadow = true
    const foot = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.1, 0.04, 0.28)),
      timberMat,
    )
    foot.position.set(px, 0.02, 0)
    proceduralTextileCanvasSuite.add(leg, foot)
  }

  const swatchTextures = [
    getRedDaoBrocadeTexture(),
    getTayIndigoWeaveTexture(),
    getRitualRobeTapestryTexture(),
    getWovenBambooGuiTexture(),
  ]
  const swatchPivots: THREE.Group[] = []
  for (let s = 0; s < 4; s++) {
    const sPivot = new THREE.Group()
    sPivot.position.set((s - 1.5) * 0.3, 1.11, 0)
    const swatch = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.PlaneGeometry(0.24, 0.64, 1, 4)),
      makeStudioGouacheMat(tracker, '#f5efe2', 0.84, {
        map: swatchTextures[s],
        side: THREE.DoubleSide,
      }),
    )
    swatch.position.y = -0.33
    swatch.castShadow = true
    const bottomDowel = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CylinderGeometry(0.012, 0.012, 0.26, 7)),
      timberMat,
    )
    bottomDowel.rotation.z = Math.PI * 0.5
    bottomDowel.position.y = -0.65
    sPivot.add(swatch, bottomDowel)
    proceduralTextileCanvasSuite.add(sPivot)
    swatchPivots.push(sPivot)
  }

  enforceStudioCharacterGouache(group, sharedUniforms)

  const allNocturnals = [
    ...tracker.nocturnalMaterials,
    ...weaver.nocturnalMaterials,
    ...hatThenSinger.nocturnalMaterials,
    ...redDaoRig.nocturnalMaterials,
    ...drummer.nocturnalMaterials,
    ...blacksmith.nocturnalMaterials,
    ...teaElder.nocturnalMaterials,
    ...evnRig.nocturnalMaterials,
    ...fluteChild.nocturnalMaterials,
  ]

  // Pre-allocated zero-GC motion parameter structs for Red Dao hero & EVN inspector
  const redDaoMotion: StudioMotionParams = {
    stridePhaseRad: 0.62,
    gaitBlend: 0.84,
    speedMps: 1.42,
    elapsedSec: 0,
    dt: 0.016,
    gust: 0.22,
    gazeYawRad: 0,
    activityPose: 'locomotion',
  }

  const evnMotion: StudioMotionParams = {
    stridePhaseRad: 0,
    gaitBlend: 0,
    elapsedSec: 0,
    dt: 0.016,
    gust: 0.22,
    gazeYawRad: 0.14,
    activityPose: 'inspecting_clipboard',
    activityPhase: 0,
  }

  const update = (rawDt: number, elapsed: number): void => {
    const dt = Math.max(0, Math.min(0.1, rawDt))
    const gust = sampleTravelingWindGust(0, 0, elapsed, 0.82, 0.57, 0.38)

    weaver.update(dt, elapsed)
    hatThenSinger.update(dt, elapsed)
    drummer.update(dt, elapsed)
    blacksmith.update(dt, elapsed)
    teaElder.update(dt, elapsed)
    fluteChild.update(dt, elapsed)

    redDaoMotion.stridePhaseRad = (redDaoMotion.stridePhaseRad + dt * 4.1) % TWO_PI
    redDaoMotion.elapsedSec = elapsed
    redDaoMotion.dt = dt
    redDaoMotion.gust = gust
    redDaoMotion.gazeYawRad = Math.sin(elapsed * 0.72) * 0.14
    solveCharacterMotionZeroGC(redDaoRig, redDaoMotion)

    evnMotion.elapsedSec = elapsed
    evnMotion.dt = dt
    evnMotion.gust = gust
    evnMotion.activityPhase = elapsed * 1.85 + 1.2
    evnMotion.gazeYawRad = 0.14 + Math.sin(elapsed * 0.58) * 0.1
    solveCharacterMotionZeroGC(evnRig, evnMotion)

    lanternPivot.rotation.z = Math.sin(elapsed * 2.1) * 0.06 * (0.4 + Math.abs(gust))
    lanternPivot.rotation.x = Math.cos(elapsed * 1.7) * 0.045 * (0.4 + Math.abs(gust))
    for (let s = 0; s < swatchPivots.length; s++) {
      swatchPivots[s].rotation.x =
        0.04 * gust + Math.sin(elapsed * 2.4 + s * 0.8) * (0.025 + Math.abs(gust) * 0.05)
    }
  }

  // Prime animated joints across several sub-steps so spring bones & craft poses settle naturally
  for (let step = 0; step < 6; step++) {
    update(1 / 30, 1.5 + step * (1 / 30))
  }

  const namedNodes: Record<string, THREE.Object3D> = {
    sandstoneTerraceStage,
    tayBrocadeWeaverHero,
    redDaoFestivalWomanHero,
    daoRitualDrummerHero,
    shanTeaHarvesterElderHero,
    evnEngineerAndFluteChildPair,
    articulatedTwoJointLegGait: redDaoRig.pelvisGroup,
    splitAoChamSkirtAndSash: redDaoRig.tunicHemFront ?? redDaoRig.spineGroup,
    expressiveBlinkingGhibliHead: redDaoRig.headPivot,
    proceduralTextileCanvasSuite,
  }

  return {
    spec: GHIBLI_CHARACTERS_SHOWCASE_SPEC,
    group,
    namedNodes,
    nocturnalMaterials: allNocturnals,
    update,
    dispose: () => {
      weaver.dispose()
      hatThenSinger.dispose()
      redDaoRig.dispose()
      drummer.dispose()
      blacksmith.dispose()
      teaElder.dispose()
      evnRig.dispose()
      fluteChild.dispose()
      disposeStudioTracker(tracker)
    },
  }
}
