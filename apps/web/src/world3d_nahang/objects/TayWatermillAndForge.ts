import * as THREE from 'three'
import {
  BELLOWS_GEAR_TEETH,
  CAM_GEAR_TEETH,
  CAM_WIPER_COUNT,
  CROWN_GEAR_TEETH,
  SAW_PINION_TEETH,
  createNaHangCoupledMechanics,
  type NaHangCoupledMechanicsSnapshot,
} from '../CoupledMechanics'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import {
  createGhibliGouacheMaterial,
  enforceGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'
import {
  disposeHydratedGlbClone,
  findGlbNodeByName,
  getSharedGlbAssetRegistry,
  mountGlbNodeAtPivot,
  type SharedGlbAssetRegistry,
} from '../SharedGlbAssetRegistry'

// ============================================================================
// Phase 3 & Coupled Mechanics ObjectSculptSpec (1:1 mapped to child nodes)
// ============================================================================

const WATERMILL_FORGE_REF_PHOTOS = [
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_01.jpg',
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_02.jpg',
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_03.jpg',
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_04.jpg',
  'docs/na_hang_ghibli_refs/tay_watermill_and_forge/ref_05.jpg',
]

export const TAY_WATERMILL_FORGE_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'tay_watermill_and_forge',
  realWorldName:
    'Xưởng Cưa Nước & Lò Rèn Búa Máy Bản Tày–Dao Na Hang (Highland Overshot Watermill Sawmill & Blacksmith Trip-Hammer Forge)',
  boundsM: [11.8, 7.6, 8.8],
  topologyClasses: {
    batteredStonePlinthAndTailrace: 'lofted-embankment',
    gorgeHeadboxAndSluiceGate: 'articulated-truss',
    elevatedWoodenFlumeAndJet: 'swept-channel',
    overshotHardwoodBambooWheel: 'lathe-cylindrical',
    archedTailraceFootbridge: 'curved-ribbon',
    taySawmillAndForgeTimberHall: 'sloped-prism',
    meshedWoodenGearTrainAndShafts: 'instanced-repetition',
    verticalFrameSawAndLogCarriage: 'articulated-truss',
    doubleChamberLeatherBellows: 'articulated-truss',
    stoneCoalHearthAndChimney: 'sloped-prism',
    camHelveTripHammerAndAnvil: 'articulated-truss',
    blacksmithQuenchAndToolBench: 'lathe-cylindrical',
  },
  detailInventory: {
    batteredStonePlinthAndTailrace:
      'Deep battered mossy limestone plinth skirt (y = -4.60m .. +0.24m) with carved green-slate tailrace wheel-pit channel, gorge boulders, and stepped flagstone threshold for zero-gap hillside seating',
    gorgeHeadboxAndSluiceGate:
      'Mossy limestone gorge intake headbox pier, mortised ironwood sluice gate frame, forged-iron rack & spoked handwheel, and vertical sliding wooden sluiceGateLeaf lifting +0.00m .. +0.62m',
    elevatedWoodenFlumeAndJet:
      'Cross-braced timber trestle flume sloping monotonically onto the wheel crown with close-up wet_flume sheen, animated jade-and-foam water sheet, parabolic lip pour jet, and bucket splash droplets',
    overshotHardwoodBambooWheel:
      '3.2m-diameter overshot hardwood & braided-bamboo millwheel (width 0.95m, 20 angled water buckets) rotating around the continuous X-axis oak main shaft in strict hydraulic phase with the +Z flume pour',
    archedTailraceFootbridge:
      'Arched dressed-limestone voussoir & cambered hardwood plank footbridge spanning the tailrace stream at z = +2.65m with bamboo handrails and swaying corner lantern',
    taySawmillAndForgeTimberHall:
      'Two-bay Tày–Dao nhà sàn ironwood post-and-beam sawmill & open blacksmith hall with pegged collar-tie trusses, clay-tile roof, [C] hinged cutaway front roof flap, and strap-hinged wall shutters',
    meshedWoodenGearTrainAndShafts:
      'Continuous 8.57m horizontal oak main shaft on 5 pillow-block bearings driving real tooth-meshed wooden gears (24T drivers -> 10T saw pinion, 16T bellows gear, 18T cam gear, module m = 0.048m)',
    verticalFrameSawAndLogCarriage:
      'Exact 0.000m-pinned vertical slider-crank frame-saw with forged charcoal-iron toothed blade, ratchet timber log carriage, golden concentric growth-ring gỗ nghiến log, sawn lumber stack, and ochre sawdust puffs',
    doubleChamberLeatherBellows:
      'Tatara-inspired alternating double-chamber pleated leather & hardwood forge bellows driven by 180°-opposed crank pitmans feeding a forged-iron Y-tuyere into the coal hearth',
    stoneCoalHearthAndChimney:
      'Battered mountain-stone coal hearth & 6.3m chimney hood with Miyazaki gouache blackbody coal bed (#4a160c -> #e85618 -> #ffd875), warm hearthPointLight, and 14 rising ember motes',
    camHelveTripHammerAndAnvil:
      '4-wiper cam drum lifting an iron-banded hardwood helve trip-hammer onto a glowing hot iron billet atop a horned forged-iron anvil, bursting 28 ballistic gouache streak sparks on impact',
    blacksmithQuenchAndToolBench:
      'Hooped wooden water quench barrel (thùng tôi thép), hardwood workbench displaying forged anvil tongs, hand hammers, curved Tày dao quắm bush knives, and woven lump-charcoal basket',
  },
  unseenSidesNote:
    'All four sides (-X gorge stream bank & outboard shaft pier, -Z stone headbox & rear wainscot, +X open blacksmith bay, +Z footbridge & cutaway timber façade) and the complete interior roof truss & shaft bearing structure are sculpted in 3D above a solid battered stone skirt reaching y = -4.60m so orbit, street-level, and [C] cutaway cameras see zero hollow shells or floating gaps.',
  referencePhotos: WATERMILL_FORGE_REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 28, elevationDeg: 20, distanceScale: 1.48 },
}

// ============================================================================
// Public Options & Result Interfaces
// ============================================================================

export interface TayForgeArtisanSyncState {
  camShaftAngleRad: number
  wheelOmegaRadS: number
  hammerAngleRad: number
  hammerIsFreeFalling: boolean
  billetGlow01: number
  hearthGlow01: number
  anvilImpactVelocity: number
}

export interface TayWatermillForgeOptions {
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
  worldX?: number
  worldZ?: number
  glbRegistry?: SharedGlbAssetRegistry
}

export interface TayWatermillForgeBuildResult extends HeroObjectBuildResult {
  readonly hearthPointLight: THREE.PointLight
  readonly forgeArtisanSync: Readonly<TayForgeArtisanSyncState>
  /** Updates all coupled shafts, gears, pinned saw linkage, bellows, hearth glow, cam hammer, sparks & cutaway shutters (zero GC!) */
  updateMechanics(dt: number, elapsed: number, snap: Readonly<NaHangCoupledMechanicsSnapshot>): void
  /** World-space focus helpers for presets (1: sluice & wheel, 2: cutaway sawmill gears, 3: trip-hammer & anvil close-up) */
  getFocusPose(
    view: 'sluice_wheel' | 'sawmill_cutaway' | 'forge_anvil_closeup',
    outTarget: THREE.Vector3,
    outCamPos: THREE.Vector3,
  ): void
  dispose(): void
}

// ============================================================================
// Mechanical Constants & Layout Coordinates
// ============================================================================

const GEAR_MODULE_M = 0.048
const MAIN_SHAFT_Y = 2.05
const MAIN_SHAFT_Z = -0.55

const WHEEL_CENTER_X = -3.55

const CROWN_PITCH_R = 0.5 * GEAR_MODULE_M * CROWN_GEAR_TEETH // 0.576m
const SAW_PITCH_R = 0.5 * GEAR_MODULE_M * SAW_PINION_TEETH // 0.240m
const BELLOWS_PITCH_R = 0.5 * GEAR_MODULE_M * BELLOWS_GEAR_TEETH // 0.384m
const CAM_PITCH_R = 0.5 * GEAR_MODULE_M * CAM_GEAR_TEETH // 0.432m

const SAW_SUBSHAFT_Y = MAIN_SHAFT_Y - (CROWN_PITCH_R + SAW_PITCH_R) // 1.234m
const BELLOWS_SUBSHAFT_Y = MAIN_SHAFT_Y - (CROWN_PITCH_R + BELLOWS_PITCH_R) // 1.090m
const CAM_SUBSHAFT_Y = MAIN_SHAFT_Y - (CROWN_PITCH_R + CAM_PITCH_R) // 1.042m

const SAW_GEAR_X = -1.82
const SAW_CRANK_X = -1.62
const SAW_CRANK_Z = 0.2
const SAW_LOG_X = -1.05
const SAW_BLADE_Z = 0.2

const BELLOWS_GEAR_X = 2.15
const BELLOWS_LEFT_X = 1.86
const BELLOWS_RIGHT_X = 2.44

const HEARTH_X = 3.35
const HEARTH_Z = -1.55

const CAM_GEAR_X = 3.18
const HAMMER_X = 3.55
const HAMMER_PIVOT_Y = 1.28
const HAMMER_PIVOT_Z = -1.15
const ANVIL_Z = 0.45

const SPARK_COUNT = 36
const SAWDUST_COUNT = 14
const EMBER_MOTE_COUNT = 22
const HEARTH_SHIMMER_COUNT = 12
const SPLASH_DROP_COUNT = 36

// ============================================================================
// Zero-GC Module Scratch Objects & Gouache Blackbody Color Ramp
// ============================================================================

const _scratchDummy = new THREE.Object3D()
const _scratchDir = new THREE.Vector3()
const _scratchUp = new THREE.Vector3(0, 1, 0)
const _scratchQuat = new THREE.Quaternion()
const _scratchColor = new THREE.Color()

const _colCherryUmber = new THREE.Color('#4a160c')
const _colVermilion = new THREE.Color('#e85618')
const _colMarigold = new THREE.Color('#ffd875')
const _colCoalBaseCold = new THREE.Color('#5a2618')
const _colCoalBaseHot = new THREE.Color('#ffae4a')
const _colWetWoodDry = new THREE.Color('#6e4c31')
const _colWetWoodSoaked = new THREE.Color('#442e1d')
const _colSparkWhiteHot = new THREE.Color('#fff6c8')
const _colSparkGold = new THREE.Color('#ffae38')
const _colSparkVermilion = new THREE.Color('#e85618')
const _colSparkUmber = new THREE.Color('#4a160c')

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function sampleGouacheBlackbody(glow01: number, out: THREE.Color): THREE.Color {
  const u = clamp01((glow01 - 0.14) / 0.86)
  if (u < 0.5) {
    return out.copy(_colCherryUmber).lerp(_colVermilion, u * 2.0)
  }
  return out.copy(_colVermilion).lerp(_colMarigold, (u - 0.5) * 2.0)
}

// ============================================================================
// Procedural Hand-Painted Gouache CanvasTextures (SSR-Safe)
// ============================================================================

interface Tier3VfxMaterials {
  wetFlumeWood: THREE.MeshStandardMaterial
  flumeJadeWater: THREE.MeshStandardMaterial
  waterFoamCream: THREE.MeshStandardMaterial
  coalBedEmbers: THREE.MeshStandardMaterial
  hotBillet: THREE.MeshStandardMaterial
  forgeSpark: THREE.MeshStandardMaterial
  emberMote: THREE.MeshStandardMaterial
  sawdustOchre: THREE.MeshStandardMaterial
  nocturnalMaterials: THREE.MeshStandardMaterial[]
}

function createTier3VfxMaterials(sharedUniforms?: GhibliShaderUniforms): Tier3VfxMaterials {
  const gouache = (
    color: string,
    roughness = 0.85,
    extra: Partial<Parameters<typeof createGhibliGouacheMaterial>[0]> = {},
  ): THREE.MeshStandardMaterial =>
    createGhibliGouacheMaterial({
      color,
      roughness: Math.max(0.76, roughness),
      metalness: Math.min(0.06, extra.metalness ?? 0.02),
      sharedUniforms,
      ...extra,
    })

  const wetFlumeWood = createGhibliGouacheMaterial({
    color: '#4c3422',
    roughness: 0.34,
    metalness: 0.04,
    allowSmoothSpecular: true,
    sharedUniforms,
    name: 'tayMillWetFlumeWood',
  })
  wetFlumeWood.userData.ghibliCraftMaterial = 'wet_flume'

  const coalBedEmbers = gouache('#d9541a', 0.86, {
    emissive: '#e85618',
    emissiveIntensity: 1.45,
    name: 'tayForgeCoalBedEmbers',
  })

  const hotBillet = gouache('#eb6820', 0.78, {
    emissive: '#ff8a24',
    emissiveIntensity: 1.65,
    name: 'tayForgeHotBillet',
  })

  const forgeSpark = gouache('#fff6c8', 0.76, {
    emissive: '#ffae38',
    emissiveIntensity: 2.6,
    name: 'tayForgeBallisticSpark',
  })

  const emberMote = gouache('#ffb347', 0.8, {
    emissive: '#ff6e1a',
    emissiveIntensity: 2.1,
    name: 'tayForgeEmberMote',
  })

  return {
    wetFlumeWood,
    flumeJadeWater: gouache(KAZUO_OGA_PALETTE.waterShallowJade, 0.76, {
      transparent: true,
      opacity: 0.84,
    }),
    waterFoamCream: gouache(KAZUO_OGA_PALETTE.foamCream, 0.82, {
      transparent: true,
      opacity: 0.88,
    }),
    coalBedEmbers,
    hotBillet,
    forgeSpark,
    emberMote,
    sawdustOchre: gouache('#cfa45e', 0.9, { terminatorWarmth: 0.24 }),
    nocturnalMaterials: [coalBedEmbers],
  }
}

function isDescendantOfSharedGlb(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj
  while (cur) {
    if (cur.userData?.__ghibliSharedPrototypeClone || cur.userData?.__ghibliHydratedNode) {
      return true
    }
    cur = cur.parent
  }
  return false
}

function disposeWorkshopGroup(root: THREE.Group, light: THREE.PointLight): void {
  root.userData.__watermillDisposed = true
  const extraMats = root.userData.__extraDisposeMats as THREE.Material[] | undefined
  if (extraMats) {
    for (let i = 0; i < extraMats.length; i++) {
      extraMats[i]?.dispose()
    }
    extraMats.length = 0
  }
  const glbClone = root.userData.__watermillGlbClone as THREE.Object3D | undefined
  if (glbClone) {
    disposeHydratedGlbClone(glbClone)
    root.userData.__watermillGlbClone = undefined
  }
  const seenGeos = new Set<THREE.BufferGeometry>()
  const seenMats = new Set<THREE.Material>()
  root.traverse((obj) => {
    if (isDescendantOfSharedGlb(obj)) return
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !seenGeos.has(obj.geometry)) {
        seenGeos.add(obj.geometry)
        obj.geometry.dispose()
      }
      const mList = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mList) {
        if (m && !seenMats.has(m)) {
          seenMats.add(m)
          m.dispose()
        }
      }
    }
  })
  light.dispose()
}

export function createTayWatermillAndForgeGroup(
  options: TayWatermillForgeOptions = {},
): TayWatermillForgeBuildResult {
  const rng = mulberry32(options.seed ?? 20261116)
  const mats = createTier3VfxMaterials(options.sharedUniforms)
  const worldX = options.worldX ?? 0
  const worldZ = options.worldZ ?? 0

  const root = new THREE.Group()
  root.name = 'tay_watermill_and_forge'

  const namedNodes: Record<string, THREE.Object3D> = {}
  const registerShell = (name: string, parent: THREE.Object3D = root): THREE.Group => {
    const g = new THREE.Group()
    g.name = name
    namedNodes[name] = g
    parent.add(g)
    return g
  }

  // Synchronous named structural shells (`TAY_WATERMILL_FORGE_SCULPT_SPEC`)
  const batteredStonePlinthAndTailrace = registerShell('batteredStonePlinthAndTailrace')
  const gorgeHeadboxAndSluiceGate = registerShell('gorgeHeadboxAndSluiceGate')
  const elevatedWoodenFlumeAndJet = registerShell('elevatedWoodenFlumeAndJet')
  const overshotHardwoodBambooWheel = registerShell('overshotHardwoodBambooWheel')
  registerShell('archedTailraceFootbridge')
  const taySawmillAndForgeTimberHall = registerShell('taySawmillAndForgeTimberHall')
  const meshedWoodenGearTrainAndShafts = registerShell('meshedWoodenGearTrainAndShafts')
  const verticalFrameSawAndLogCarriage = registerShell('verticalFrameSawAndLogCarriage')
  const doubleChamberLeatherBellows = registerShell('doubleChamberLeatherBellows')
  const stoneCoalHearthAndChimney = registerShell('stoneCoalHearthAndChimney')
  const camHelveTripHammerAndAnvil = registerShell('camHelveTripHammerAndAnvil')
  registerShell('blacksmithQuenchAndToolBench')

  const extraDisposeMats: THREE.Material[] = []
  root.userData.__extraDisposeMats = extraDisposeMats

  // Tier-3 tailrace soft-feathered radial foam sprites (replaces flat white coin-disc puffs)
  const boilPuffs: THREE.Mesh[] = []
  const boilFoamMat = new THREE.ShaderMaterial({
    name: 'tayMillTailraceFeatheredFoamMat',
    uniforms: {
      uTime: options.sharedUniforms ? options.sharedUniforms.uTime : { value: 0 },
      uDayFactor: options.sharedUniforms ? options.sharedUniforms.uDayFactor : { value: 1.0 },
      uFlow: { value: 0.8 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vPhase;
      attribute float aFoamSeed;
      void main() {
        vUv = uv;
        vPhase = aFoamSeed;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDayFactor;
      uniform float uFlow;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float wisp =
          0.5 + 0.28 * sin(ang * 3.0 + uTime * 2.8 + vPhase * 6.28) +
          0.22 * cos(ang * 5.0 - uTime * 3.6 + r * 6.0 + vPhase * 4.1);
        float radialFeather = pow(clamp(1.0 - r + (wisp - 0.5) * 0.24, 0.0, 1.0), 1.85);
        float ringLace = smoothstep(0.18, 0.72, 0.5 + 0.5 * sin(r * 11.0 - uTime * 4.5 + vPhase * 6.28));
        float alpha = radialFeather * (0.48 + 0.42 * ringLace) * (0.35 + 0.65 * uFlow) * 0.74;
        if (alpha < 0.015) discard;
        vec3 jadeFoam = mix(vec3(0.12, 0.26, 0.34), vec3(0.62, 0.88, 0.86), uDayFactor);
        vec3 creamFoam = mix(vec3(0.32, 0.46, 0.58), vec3(0.96, 0.98, 0.96), uDayFactor);
        vec3 col = mix(jadeFoam, creamFoam, clamp(radialFeather * 0.85 + ringLace * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
  extraDisposeMats.push(boilFoamMat)

  for (let i = 0; i < 8; i++) {
    const puffGeo = new THREE.PlaneGeometry(0.62 + (i % 3) * 0.14, 0.62 + ((i + 1) % 3) * 0.14)
    puffGeo.rotateX(-Math.PI * 0.5)
    const vCount = puffGeo.attributes.position.count
    const seeds = new Float32Array(vCount).fill((i * 0.37 + rng() * 0.23) % 1.0)
    puffGeo.setAttribute('aFoamSeed', new THREE.BufferAttribute(seeds, 1))
    const puff = new THREE.Mesh(puffGeo, boilFoamMat)
    puff.position.set(
      WHEEL_CENTER_X + (i % 2 === 0 ? -0.26 : 0.26) + (rng() - 0.5) * 0.22,
      0.21 + (i % 3) * 0.012,
      -0.42 + i * 0.28,
    )
    puff.rotation.y = rng() * Math.PI * 2
    puff.renderOrder = 14
    batteredStonePlinthAndTailrace.add(puff)
    boilPuffs.push(puff)
  }

  // Tier-3 advected flume water sheet, lip pour jet, descending veil & splash droplets
  const zStart = -3.5
  const zEnd = -0.72
  const yStart = 4.06
  const yEnd = 3.72
  const flumeLen = Math.hypot(zEnd - zStart, yEnd - yStart)
  const flumePitch = Math.atan2(-(yEnd - yStart), zEnd - zStart)

  const troughSlopePivot = new THREE.Group()
  troughSlopePivot.position.set(WHEEL_CENTER_X, (yStart + yEnd) * 0.5, (zStart + zEnd) * 0.5)
  troughSlopePivot.rotation.x = flumePitch
  elevatedWoodenFlumeAndJet.add(troughSlopePivot)

  const flumeWaterSheet = new THREE.Mesh(
    new THREE.BoxGeometry(0.57, 0.18, flumeLen - 0.04),
    mats.flumeJadeWater,
  )
  flumeWaterSheet.position.set(0, 0.11, 0)
  troughSlopePivot.add(flumeWaterSheet)

  const flumeFoamRibbon = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.025, flumeLen - 0.08),
    mats.waterFoamCream,
  )
  flumeFoamRibbon.position.set(0, 0.205, 0)
  troughSlopePivot.add(flumeFoamRibbon)

  const jetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(WHEEL_CENTER_X, 3.74, -0.74),
    new THREE.Vector3(WHEEL_CENTER_X, 3.7, -0.46),
    new THREE.Vector3(WHEEL_CENTER_X, 3.59, -0.2),
    new THREE.Vector3(WHEEL_CENTER_X, 3.4, 0.04),
  ])
  const lipPourJetMesh = new THREE.Mesh(
    new THREE.TubeGeometry(jetCurve, 14, 0.11, 8, false),
    mats.flumeJadeWater,
  )
  lipPourJetMesh.scale.set(2.35, 0.65, 1.0)
  lipPourJetMesh.position.x = WHEEL_CENTER_X * (1 - 2.35)
  elevatedWoodenFlumeAndJet.add(lipPourJetMesh)

  const lipFoamCrestMesh = new THREE.Mesh(
    new THREE.TubeGeometry(jetCurve, 12, 0.065, 6, false),
    mats.waterFoamCream,
  )
  lipFoamCrestMesh.scale.set(2.6, 0.42, 1.0)
  lipFoamCrestMesh.position.set(WHEEL_CENTER_X * (1 - 2.6), 0.045, 0.01)
  elevatedWoodenFlumeAndJet.add(lipFoamCrestMesh)

  const cascadeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(WHEEL_CENTER_X, MAIN_SHAFT_Y + 1.38, MAIN_SHAFT_Z + 0.55),
    new THREE.Vector3(WHEEL_CENTER_X, MAIN_SHAFT_Y + 0.65, MAIN_SHAFT_Z + 1.48),
    new THREE.Vector3(WHEEL_CENTER_X, MAIN_SHAFT_Y - 0.35, MAIN_SHAFT_Z + 1.56),
    new THREE.Vector3(WHEEL_CENTER_X, 0.25, MAIN_SHAFT_Z + 1.15),
  ])
  const descendingCascadeVeil = new THREE.Mesh(
    new THREE.TubeGeometry(cascadeCurve, 14, 0.075, 7, false),
    mats.flumeJadeWater,
  )
  descendingCascadeVeil.scale.set(4.2, 1.0, 1.0)
  descendingCascadeVeil.position.x = WHEEL_CENTER_X * (1 - 4.2)
  overshotHardwoodBambooWheel.add(descendingCascadeVeil)

  const splashDropGeo = new THREE.IcosahedronGeometry(0.036, 0)
  splashDropGeo.scale(0.82, 1.55, 0.82)
  const splashDropInst = new THREE.InstancedMesh(
    splashDropGeo,
    mats.waterFoamCream,
    SPLASH_DROP_COUNT,
  )
  splashDropInst.name = 'tayMillWheelSplashDroplets'
  splashDropInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  splashDropInst.frustumCulled = false
  elevatedWoodenFlumeAndJet.add(splashDropInst)

  // Tier-3 sawdust particles
  const dustGeo = new THREE.IcosahedronGeometry(0.018, 0)
  dustGeo.scale(1.4, 0.6, 0.9)
  const sawdustInst = new THREE.InstancedMesh(dustGeo, mats.sawdustOchre, SAWDUST_COUNT)
  sawdustInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  sawdustInst.frustumCulled = false
  verticalFrameSawAndLogCarriage.add(sawdustInst)

  // Tier-3 hearth light & rising ember motes
  // Warm golden-amber hearth fire glow with physical inverse-square decay so stone masonry
  // glows richly without clipping the Blacksmith's Studio Ghibli skin tones into flat orange
  const hearthPointLight = new THREE.PointLight('#ffa85c', 1.45, 9.5, 2.0)
  hearthPointLight.castShadow = false
  hearthPointLight.position.set(HEARTH_X, 1.38, HEARTH_Z + 0.18)
  stoneCoalHearthAndChimney.add(hearthPointLight)

  const emberMoteInst = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.024, 0),
    mats.emberMote,
    EMBER_MOTE_COUNT,
  )
  emberMoteInst.name = 'tayForgeHearthEmbers'
  emberMoteInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  emberMoteInst.frustumCulled = false
  for (let i = 0; i < EMBER_MOTE_COUNT; i++) {
    emberMoteInst.setColorAt(i, _colSparkGold)
  }
  if (emberMoteInst.instanceColor) {
    emberMoteInst.instanceColor.setUsage(THREE.DynamicDrawUsage)
  }
  stoneCoalHearthAndChimney.add(emberMoteInst)

  // Rising warm convective heat-shimmer wisps coupled to hearth glow & bellows airflow
  const hearthShimmerMat = new THREE.ShaderMaterial({
    name: 'tayForgeConvectiveShimmerMat',
    uniforms: {
      uTime: options.sharedUniforms ? options.sharedUniforms.uTime : { value: 0 },
      uSurge01: { value: 0.4 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.x += sin(uTime * 5.2 + uv.y * 6.28318) * 0.045 * uv.y;
        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(p, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(p, 1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSurge01;
      varying vec2 vUv;
      void main() {
        float xFade = 1.0 - smoothstep(0.0, 0.92, abs(vUv.x * 2.0 - 1.0));
        float yFade = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float alpha = xFade * yFade * (0.12 + 0.26 * clamp(uSurge01, 0.0, 1.0));
        if (alpha <= 0.005) discard;
        vec3 col = mix(vec3(1.0, 0.56, 0.18), vec3(1.0, 0.90, 0.62), vUv.y);
        gl_FragColor = vec4(col * (1.15 + 0.45 * uSurge01), alpha);
      }
    `,
  })
  const hearthShimmerGeo = new THREE.PlaneGeometry(0.18, 0.68, 1, 4)
  const hearthShimmerInst = new THREE.InstancedMesh(
    hearthShimmerGeo,
    hearthShimmerMat,
    HEARTH_SHIMMER_COUNT,
  )
  hearthShimmerInst.name = 'tayForgeHearthShimmerWisps'
  hearthShimmerInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  hearthShimmerInst.frustumCulled = false
  hearthShimmerInst.renderOrder = 17
  stoneCoalHearthAndChimney.add(hearthShimmerInst)

  // Tier-3 ballistic HDR anvil sparks (unit 1.0m height so scale.y == physical streak length 0.14..0.52m)
  const sparkGeo = new THREE.OctahedronGeometry(0.5, 0)
  sparkGeo.scale(0.032, 1.0, 0.032)
  const sparkInst = new THREE.InstancedMesh(sparkGeo, mats.forgeSpark, SPARK_COUNT)
  sparkInst.name = 'tayForgeAnvilSparks'
  sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  sparkInst.frustumCulled = false
  for (let i = 0; i < SPARK_COUNT; i++) {
    sparkInst.setColorAt(i, _colSparkWhiteHot)
  }
  if (sparkInst.instanceColor) {
    sparkInst.instanceColor.setUsage(THREE.DynamicDrawUsage)
  }
  camHelveTripHammerAndAnvil.add(sparkInst)

  // Synchronous kinematic pivot skeleton (`tay_watermill_forge.glb` mounts onto these live handles)
  let sluiceGateBaseY = 4.447
  const sluiceGateLeaf = registerShell('sluiceGateLeaf', gorgeHeadboxAndSluiceGate)
  sluiceGateLeaf.position.set(WHEEL_CENTER_X, sluiceGateBaseY, -2.55)

  const sluiceHandwheel = registerShell('sluiceHandwheel', gorgeHeadboxAndSluiceGate)
  sluiceHandwheel.position.set(WHEEL_CENTER_X + 0.52, 5.0, -2.49)

  const wheelRotor = registerShell('wheelRotor', overshotHardwoodBambooWheel)
  wheelRotor.position.set(WHEEL_CENTER_X, MAIN_SHAFT_Y, MAIN_SHAFT_Z)

  const mainDriveShaft = registerShell('mainDriveShaft', meshedWoodenGearTrainAndShafts)
  mainDriveShaft.position.set(0, MAIN_SHAFT_Y, MAIN_SHAFT_Z)

  const sawCounterShaft = registerShell('sawCounterShaft', meshedWoodenGearTrainAndShafts)
  sawCounterShaft.position.set(SAW_GEAR_X, SAW_SUBSHAFT_Y, MAIN_SHAFT_Z)

  const sawZCrankShaft = registerShell('sawZCrankShaft', meshedWoodenGearTrainAndShafts)
  sawZCrankShaft.position.set(SAW_CRANK_X, SAW_SUBSHAFT_Y, SAW_CRANK_Z)

  const bellowsSubShaft = registerShell('bellowsSubShaft', meshedWoodenGearTrainAndShafts)
  bellowsSubShaft.position.set(BELLOWS_GEAR_X, BELLOWS_SUBSHAFT_Y, MAIN_SHAFT_Z)

  const camSubShaft = registerShell('camSubShaft', meshedWoodenGearTrainAndShafts)
  camSubShaft.position.set(CAM_GEAR_X, CAM_SUBSHAFT_Y, MAIN_SHAFT_Z)
  namedNodes.camDrumRotor = camSubShaft

  const sawConnectingRod = registerShell('sawConnectingRod', verticalFrameSawAndLogCarriage)
  sawConnectingRod.position.set(SAW_CRANK_X, SAW_SUBSHAFT_Y + 0.52, SAW_CRANK_Z)

  const sawFrameSash = registerShell('sawFrameSash', verticalFrameSawAndLogCarriage)
  sawFrameSash.position.set(0, SAW_SUBSHAFT_Y + 0.91, SAW_BLADE_Z)

  let logCarriageBaseX = SAW_LOG_X
  let logCarriageBaseY = 0.72
  let logCarriageBaseZ = -0.64
  const logCarriageGroup = registerShell('logCarriageGroup', verticalFrameSawAndLogCarriage)
  logCarriageGroup.position.set(logCarriageBaseX, logCarriageBaseY, logCarriageBaseZ)

  const ratchetWheel = registerShell('ratchetWheel', verticalFrameSawAndLogCarriage)
  ratchetWheel.position.set(-0.54, 0.88, SAW_BLADE_Z)

  const feedPawlPivot = registerShell('feedPawlPivot', verticalFrameSawAndLogCarriage)
  feedPawlPivot.position.set(-0.54, 1.18, SAW_BLADE_Z - 0.14)

  const bellowsLeftLeaf = registerShell('bellowsLeftLeaf', doubleChamberLeatherBellows)
  bellowsLeftLeaf.position.set(BELLOWS_LEFT_X, 0.96, -1.56)

  const bellowsRightLeaf = registerShell('bellowsRightLeaf', doubleChamberLeatherBellows)
  bellowsRightLeaf.position.set(BELLOWS_RIGHT_X, 0.96, -1.56)

  const bellowsLeftAccordion = registerShell('bellowsLeftAccordion', doubleChamberLeatherBellows)
  bellowsLeftAccordion.position.set(BELLOWS_LEFT_X, 0.70, -1.14)

  const bellowsRightAccordion = registerShell('bellowsRightAccordion', doubleChamberLeatherBellows)
  bellowsRightAccordion.position.set(BELLOWS_RIGHT_X, 0.70, -1.14)

  const bellowsLeftRod = registerShell('bellowsLeftRod', doubleChamberLeatherBellows)
  bellowsLeftRod.position.set(BELLOWS_LEFT_X, 1.04, -0.66)

  const bellowsRightRod = registerShell('bellowsRightRod', doubleChamberLeatherBellows)
  bellowsRightRod.position.set(BELLOWS_RIGHT_X, 1.12, -0.66)

  const coalBedMesh = registerShell('coalBedMesh', stoneCoalHearthAndChimney)
  coalBedMesh.position.set(HEARTH_X, 0.96, HEARTH_Z)
  namedNodes.HearthEmberCore = coalBedMesh

  const tripHammerHelvePivot = registerShell('tripHammerHelvePivot', camHelveTripHammerAndAnvil)
  tripHammerHelvePivot.position.set(HAMMER_X, HAMMER_PIVOT_Y, HAMMER_PIVOT_Z)

  const hotBilletMesh = registerShell('hotBilletMesh', camHelveTripHammerAndAnvil)
  hotBilletMesh.position.set(HAMMER_X, 0.925, ANVIL_Z)
  namedNodes.HotIronBillet = hotBilletMesh

  const cutawayRoofFrontGroup = registerShell('cutawayRoofFrontGroup', taySawmillAndForgeTimberHall)
  cutawayRoofFrontGroup.position.set(1.46, 4.42, -0.78)

  const shutterLeftGroup = registerShell('shutterLeftGroup', taySawmillAndForgeTimberHall)
  shutterLeftGroup.position.set(-2.55, 2.04, 2.52)

  const shutterRightGroup = registerShell('shutterRightGroup', taySawmillAndForgeTimberHall)
  shutterRightGroup.position.set(-0.52, 3.56, 2.52)

  const shutterWestGroup = registerShell('shutterWestGroup', taySawmillAndForgeTimberHall)
  shutterWestGroup.position.set(-2.58, 2.78, -3.05)

  const frontPostsGroup = registerShell('frontPostsGroup', taySawmillAndForgeTimberHall)
  frontPostsGroup.position.set(0.50, 3.68, 2.52)
  namedNodes.Cutaway_FrontPostsFade = frontPostsGroup

  const blacksmithAnchor = new THREE.Object3D()
  blacksmithAnchor.name = 'blacksmithAnchor'
  blacksmithAnchor.position.set(3.55, 0.24, 1.22)
  root.add(blacksmithAnchor)
  namedNodes.blacksmithAnchor = blacksmithAnchor
  namedNodes.BlacksmithStandSocket = blacksmithAnchor

  // GLB runtime handles for live blackbody pulse + aligned mechanical anchor coords
  let liveEmberMat: THREE.MeshStandardMaterial | null = null
  let liveBilletMat: THREE.MeshStandardMaterial | null = null
  let lastCutawayAmount01 = 0
  let lastCutawayTarget01 = 0
  const applyCutawayVisibility = (cutAmount: number, cutTarget: number): void => {
    const cut = clamp01(cutAmount)
    const targetOpen = clamp01(cutTarget) >= 0.5
    const hideShell = targetOpen || cut >= 0.32
    cutawayRoofFrontGroup.rotation.x = -1.42 * (targetOpen ? 1.0 : cut)
    cutawayRoofFrontGroup.visible = !hideShell && cut < 0.65
    shutterLeftGroup.rotation.y = -2.0 * (targetOpen ? 1.0 : cut)
    shutterLeftGroup.visible = !hideShell
    shutterRightGroup.rotation.y = 2.0 * (targetOpen ? 1.0 : cut)
    shutterRightGroup.visible = !hideShell
    shutterWestGroup.rotation.y = 2.0 * (targetOpen ? 1.0 : cut)
    shutterWestGroup.visible = !hideShell
    frontPostsGroup.visible = !hideShell && cut < 0.5
  }
  let bellowsPitmanRestLen = 1.0
  let liveWheelX = WHEEL_CENTER_X
  let liveMainShaftZ = MAIN_SHAFT_Z
  let liveSawCrankX = SAW_CRANK_X
  let liveSawSubShaftY = SAW_SUBSHAFT_Y
  let liveSawCrankZ = SAW_CRANK_Z
  let liveBellowsShaftY = BELLOWS_SUBSHAFT_Y
  let liveBellowsLeftX = BELLOWS_LEFT_X
  let liveBellowsRightX = BELLOWS_RIGHT_X
  let liveBellowsLeafY = 0.90
  let liveBellowsHingeZ = -1.56

  root.userData.__watermillDisposed = false
  root.userData.__watermillHydrated = false

  // Async M2 `.glb` hydration onto synchronous kinematic pivots
  const registry = options.glbRegistry ?? getSharedGlbAssetRegistry(options.sharedUniforms)
  const hydrationPromise = registry
    .hydratePrototypeClone('tay_watermill_forge.glb')
    .then((glbRoot) => {
      if (!glbRoot) return null
      if (root.userData.__watermillDisposed) {
        disposeHydratedGlbClone(glbRoot)
        return null
      }

      // Prevent static GLB water sheets from fighting live advected Tier-3 flume meshes
      findGlbNodeByName(glbRoot, 'FlumeWaterSheet')?.removeFromParent()
      findGlbNodeByName(glbRoot, 'FlumePourJet')?.removeFromParent()

      const mountSynced = (glbName: string, pivot: THREE.Object3D, syncPos = true): THREE.Object3D | null => {
        const node = findGlbNodeByName(glbRoot, glbName)
        if (!node) return null
        if (syncPos && node.position.lengthSq() > 0.0001) {
          pivot.position.copy(node.position)
        }
        mountGlbNodeAtPivot(node, pivot)
        return node
      }

      const leafNode = mountSynced('SluiceGateLeaf', sluiceGateLeaf, true)
      if (leafNode && leafNode.position.lengthSq() > 0.0001) {
        sluiceGateBaseY = sluiceGateLeaf.position.y
      }
      mountSynced('SluiceHandwheel', sluiceHandwheel, true)
      const wheelNode = mountSynced('MillWheelRotor', wheelRotor, true)
      if (wheelNode && wheelRotor.position.lengthSq() > 0.0001) {
        liveWheelX = wheelRotor.position.x
        liveMainShaftZ = wheelRotor.position.z
        const dxWheel = liveWheelX - WHEEL_CENTER_X
        elevatedWoodenFlumeAndJet.position.x = dxWheel
        for (let i = 0; i < boilPuffs.length; i++) {
          boilPuffs[i].position.x += dxWheel
        }
      }
      mountSynced('MainDriveShaft', mainDriveShaft, true)
      mountSynced('SawPinionCountershaft', sawCounterShaft, true)
      const sawCrankNode = mountSynced('SawZCrankWheel', sawZCrankShaft, true)
      if (sawCrankNode && sawZCrankShaft.position.lengthSq() > 0.0001) {
        liveSawCrankX = sawZCrankShaft.position.x
        liveSawSubShaftY = sawZCrankShaft.position.y
        liveSawCrankZ = sawZCrankShaft.position.z
      }
      mountSynced('SawPitmanRod', sawConnectingRod, false)
      mountSynced('SawFrameSash', sawFrameSash, false)
      const carNode = mountSynced('SawLogCarriage', logCarriageGroup, true)
      if (carNode && logCarriageGroup.position.lengthSq() > 0.0001) {
        logCarriageBaseX = logCarriageGroup.position.x
        logCarriageBaseY = logCarriageGroup.position.y
        logCarriageBaseZ = logCarriageGroup.position.z
      }
      mountSynced('SawRatchetWheel', ratchetWheel, true)
      mountSynced('SawFeedPawl', feedPawlPivot, true)
      const belShaftNode = mountSynced('BellowsSubShaft', bellowsSubShaft, true)
      if (belShaftNode && bellowsSubShaft.position.lengthSq() > 0.0001) {
        liveBellowsShaftY = bellowsSubShaft.position.y
      }
      const belLeafL = mountSynced('BellowsLeftLeaf', bellowsLeftLeaf, true)
      if (belLeafL && bellowsLeftLeaf.position.lengthSq() > 0.0001) {
        liveBellowsLeftX = bellowsLeftLeaf.position.x
        liveBellowsLeafY = bellowsLeftLeaf.position.y
        liveBellowsHingeZ = bellowsLeftLeaf.position.z
      }
      const belLeafR = mountSynced('BellowsRightLeaf', bellowsRightLeaf, true)
      if (belLeafR && bellowsRightLeaf.position.lengthSq() > 0.0001) {
        liveBellowsRightX = bellowsRightLeaf.position.x
      }
      mountSynced('BellowsLeftAccordion', bellowsLeftAccordion, true)
      mountSynced('BellowsRightAccordion', bellowsRightAccordion, true)
      const belL = mountSynced('BellowsLeftPitmanRod', bellowsLeftRod, false)
      const belR = mountSynced('BellowsRightPitmanRod', bellowsRightRod, false)
      if (belL || belR) {
        bellowsPitmanRestLen = 0.92
      }
      mountSynced('ForgeCamShaft', camSubShaft, true)
      mountSynced('TripHammerHelve', tripHammerHelvePivot, true)

      const emberNode = mountSynced('HearthEmberCore', coalBedMesh, true)
      if (emberNode instanceof THREE.Mesh && emberNode.material instanceof THREE.MeshStandardMaterial) {
        liveEmberMat = emberNode.material.clone()
        liveEmberMat.defines = { ...(emberNode.material.defines ?? {}) }
        liveEmberMat.userData = { ...emberNode.material.userData }
        delete liveEmberMat.userData.__ghibliHooked
        delete liveEmberMat.userData.__ghibliPackedHooked
        enforceGhibliGouacheMaterial(liveEmberMat, options.sharedUniforms)
        emberNode.material = liveEmberMat
        extraDisposeMats.push(liveEmberMat)
      }
      const billetNode = mountSynced('HotIronBillet', hotBilletMesh, true)
      if (billetNode instanceof THREE.Mesh && billetNode.material instanceof THREE.MeshStandardMaterial) {
        liveBilletMat = billetNode.material.clone()
        liveBilletMat.defines = { ...(billetNode.material.defines ?? {}) }
        liveBilletMat.userData = { ...billetNode.material.userData }
        delete liveBilletMat.userData.__ghibliHooked
        delete liveBilletMat.userData.__ghibliPackedHooked
        enforceGhibliGouacheMaterial(liveBilletMat, options.sharedUniforms)
        billetNode.material = liveBilletMat
        extraDisposeMats.push(liveBilletMat)
      }

      mountSynced('Cutaway_RoofFrontFlap', cutawayRoofFrontGroup, true)
      mountSynced('Cutaway_ShutterWest', shutterLeftGroup, true)
      mountSynced('Cutaway_ShutterEast', shutterRightGroup, true)
      mountSynced('Cutaway_FrontPostsFade', frontPostsGroup, true)
      applyCutawayVisibility(lastCutawayAmount01, lastCutawayTarget01)

      const glbBlacksmith = findGlbNodeByName(glbRoot, 'BlacksmithStandSocket')
      if (glbBlacksmith) {
        blacksmithAnchor.position.copy(glbBlacksmith.position)
        glbBlacksmith.removeFromParent()
      }

      glbRoot.name = 'TayWatermillForgeGlbShell'
      root.add(glbRoot)
      root.userData.__watermillGlbClone = glbRoot
      root.userData.__watermillHydrated = true
      return glbRoot
    })
    .catch(() => null)
  root.userData.__glbHydrationPromise = hydrationPromise

  const sparkActive = new Uint8Array(SPARK_COUNT)
  const sparkAge = new Float32Array(SPARK_COUNT)
  const sparkLife = new Float32Array(SPARK_COUNT)
  const sparkPx = new Float32Array(SPARK_COUNT)
  const sparkPy = new Float32Array(SPARK_COUNT)
  const sparkPz = new Float32Array(SPARK_COUNT)
  const sparkVx = new Float32Array(SPARK_COUNT)
  const sparkVy = new Float32Array(SPARK_COUNT)
  const sparkVz = new Float32Array(SPARK_COUNT)
  let sparkCursor = 0
  let sparkSeed = 0x5f3759df
  const nextSparkRand = (): number => {
    sparkSeed = (Math.imul(sparkSeed, 1664525) + 1013904223) | 0
    return (sparkSeed >>> 0) / 4294967296
  }

  const lanternPivots: THREE.Group[] = []
  let swayX = 0
  let swayZ = 0

  const forgeArtisanSync: TayForgeArtisanSyncState = {
    camShaftAngleRad: 0,
    wheelOmegaRadS: 0,
    hammerAngleRad: 0,
    hammerIsFreeFalling: false,
    billetGlow01: 0,
    hearthGlow01: 0,
    anvilImpactVelocity: 0,
  }
  root.userData.tayForgeLiveSync = forgeArtisanSync

  const alignPitmanLink = (
    obj: THREE.Object3D,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
  ): void => {
    obj.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5)
    _scratchDir.set(x2 - x1, y2 - y1, z2 - z1)
    const len = Math.max(0.01, _scratchDir.length())
    _scratchDir.multiplyScalar(1 / len)
    _scratchQuat.setFromUnitVectors(_scratchUp, _scratchDir)
    obj.quaternion.copy(_scratchQuat)
    obj.scale.set(1, len / bellowsPitmanRestLen, 1)
  }

  const updateMechanics = (
    rawDt: number,
    elapsed: number,
    snap: Readonly<NaHangCoupledMechanicsSnapshot>,
  ): void => {
    const dt = Math.max(0, Math.min(0.1, rawDt))

    sluiceGateLeaf.position.y = sluiceGateBaseY + snap.sluiceGateLift01 * 0.62
    sluiceHandwheel.rotation.x = snap.sluiceGateLift01 * Math.PI * 3.5

    const flow = clamp01(snap.flumeFlowAtWheel01)
    mats.wetFlumeWood.roughness = 0.54 - 0.2 * flow
    mats.wetFlumeWood.color.copy(_colWetWoodDry).lerp(_colWetWoodSoaked, 0.35 + 0.65 * flow)

    const sheetScaleY = 0.06 + 0.94 * flow
    flumeWaterSheet.scale.y = sheetScaleY
    flumeWaterSheet.position.y = 0.03 + 0.085 * sheetScaleY
    flumeFoamRibbon.visible = flow > 0.03
    flumeFoamRibbon.position.y = 0.035 + 0.17 * sheetScaleY
    flumeFoamRibbon.scale.x = 0.35 + 0.65 * flow

    const jetVisible = flow > 0.012
    lipPourJetMesh.visible = jetVisible
    lipFoamCrestMesh.visible = flow > 0.04
    descendingCascadeVeil.visible = flow > 0.03
    if (jetVisible) {
      const jThickness = 0.18 + 0.82 * flow
      lipPourJetMesh.scale.set(2.35 * (0.55 + 0.45 * flow), 0.65 * jThickness, 1.0)
      lipPourJetMesh.position.x = WHEEL_CENTER_X * (1 - lipPourJetMesh.scale.x)
      lipFoamCrestMesh.scale.set(2.6 * (0.45 + 0.55 * flow), 0.42 * jThickness, 1.0)
      lipFoamCrestMesh.position.x = WHEEL_CENTER_X * (1 - lipFoamCrestMesh.scale.x)
      descendingCascadeVeil.scale.set(4.2 * (0.4 + 0.6 * flow), jThickness, jThickness)
      descendingCascadeVeil.position.x =
        WHEEL_CENTER_X * (1 - descendingCascadeVeil.scale.x) + (liveWheelX - WHEEL_CENTER_X)
    }

    const wheelOmega = Math.max(0, snap.wheelOmegaRadS)
    const wheelSplashActive = wheelOmega >= 0.02
    if (!wheelSplashActive) {
      splashDropInst.visible = false
      splashDropInst.count = 0
      for (let i = 0; i < SPLASH_DROP_COUNT; i++) {
        _scratchDummy.position.set(liveWheelX, 0.1, liveMainShaftZ)
        _scratchDummy.quaternion.identity()
        _scratchDummy.scale.setScalar(0)
        _scratchDummy.updateMatrix()
        splashDropInst.setMatrixAt(i, _scratchDummy.matrix)
      }
    } else {
      splashDropInst.visible = true
      splashDropInst.count = SPLASH_DROP_COUNT
      const omegaNorm = clamp01(wheelOmega / 2.6)
      const wheelRadius = 1.62
      const rimSpeed = wheelOmega * wheelRadius
      for (let i = 0; i < SPLASH_DROP_COUNT; i++) {
        // Curved bucket sheet-runoff droplets launching along descending overshot wheel arc
        const rate = (0.75 + 0.65 * omegaNorm) * (1.0 + (i % 5) * 0.14)
        const u = (elapsed * rate + i / SPLASH_DROP_COUNT) % 1
        const tFlight = u * 0.48
        const bucketTheta = 0.16 + ((i * 7) % SPLASH_DROP_COUNT) / SPLASH_DROP_COUNT * 2.15
        const sinT = Math.sin(bucketTheta)
        const cosT = Math.cos(bucketTheta)
        const side = i % 2 === 0 ? -1 : 1
        const lateralBand = ((i % 7) - 3) * 0.12

        // Launch origin on outer wheel bucket rim (crown -> +Z descending face)
        const ox = liveWheelX + lateralBand
        const oy = MAIN_SHAFT_Y + cosT * wheelRadius
        const oz = liveMainShaftZ + sinT * wheelRadius

        // Tangential sheet-runoff velocity strictly proportional to wheelOmegaRadS
        const vx0 = side * (0.16 + 0.34 * omegaNorm) * (0.6 + (i % 3) * 0.28)
        const vy0 = -sinT * rimSpeed * 0.58 + 0.28 * omegaNorm * cosT
        const vz0 = cosT * rimSpeed * 0.52 + 0.42 * omegaNorm * sinT

        const px = ox + vx0 * tFlight
        const py = Math.max(0.22, oy + vy0 * tFlight - 4.9 * tFlight * tFlight)
        const pz = oz + vz0 * tFlight

        const vx = vx0
        const vy = vy0 - 9.8 * tFlight
        const vz = vz0
        _scratchDir.set(vx, vy, vz)
        const dropSpeed = _scratchDir.length()
        if (dropSpeed > 1e-3) {
          _scratchDir.multiplyScalar(1 / dropSpeed)
          if (_scratchDir.y < -0.9995) {
            _scratchQuat.set(1, 0, 0, 0)
          } else {
            _scratchQuat.setFromUnitVectors(_scratchUp, _scratchDir)
          }
        } else {
          _scratchQuat.identity()
        }

        const env = Math.sin(u * Math.PI)
        const dropWidth = env * (0.45 + 0.58 * omegaNorm)
        const dropStretch = dropWidth * (1.0 + Math.min(1.4, dropSpeed * 0.22))
        _scratchDummy.position.set(px, py, pz)
        _scratchDummy.quaternion.copy(_scratchQuat)
        _scratchDummy.scale.set(dropWidth, dropStretch, dropWidth)
        _scratchDummy.updateMatrix()
        splashDropInst.setMatrixAt(i, _scratchDummy.matrix)
      }
    }
    splashDropInst.instanceMatrix.needsUpdate = true

    boilFoamMat.uniforms.uFlow.value = flow
    if (!options.sharedUniforms) {
      boilFoamMat.uniforms.uTime.value = elapsed
    }
    for (let i = 0; i < boilPuffs.length; i++) {
      const pulse = 1.0 + 0.14 * Math.sin(elapsed * 3.8 + i * 1.15)
      const boilScale = (0.45 + 0.68 * flow) * pulse
      boilPuffs[i].scale.set(boilScale, 1.0, boilScale * (0.9 + (i % 3) * 0.12))
    }

    wheelRotor.rotation.x = snap.wheelAngleRad
    mainDriveShaft.rotation.x = snap.mainShaftAngleRad
    sawCounterShaft.rotation.x = snap.sawPinionAngleRad
    sawZCrankShaft.rotation.z = -snap.sawPinionAngleRad
    bellowsSubShaft.rotation.x = snap.bellowsShaftAngleRad
    camSubShaft.rotation.x = snap.camShaftAngleRad

    const pinWorldX = liveSawCrankX + snap.sawCrankPinX
    const pinWorldY = liveSawSubShaftY + snap.sawCrankPinY
    const crossWorldY = liveSawSubShaftY + snap.sawCrossheadY

    sawConnectingRod.position.set(
      (pinWorldX + liveSawCrankX) * 0.5,
      (pinWorldY + crossWorldY) * 0.5,
      liveSawCrankZ,
    )
    sawConnectingRod.rotation.z = snap.sawRodTiltRad

    sawFrameSash.position.set(0, crossWorldY, SAW_BLADE_Z)
    logCarriageGroup.position.set(
      logCarriageBaseX,
      logCarriageBaseY,
      logCarriageBaseZ + snap.logCarriageAdvanceM * 0.62,
    )
    ratchetWheel.rotation.x = -snap.logCarriageAdvanceM * 6.5
    feedPawlPivot.rotation.x = snap.sawIsCuttingDownstroke ? 0.14 : -0.1

    const dustIntensity = clamp01(snap.sawdustIntensity01)
    for (let i = 0; i < SAWDUST_COUNT; i++) {
      if (dustIntensity <= 0.02) {
        _scratchDummy.position.set(SAW_LOG_X, 0.28, SAW_BLADE_Z)
        _scratchDummy.scale.setScalar(0)
      } else {
        const u = (elapsed * (2.2 + (i % 4) * 0.3) + i / SAWDUST_COUNT) % 1
        const spreadX = ((i % 5) - 2) * 0.045 * u
        const spreadZ = ((i % 3) - 1) * 0.055 * u + 0.04
        _scratchDummy.position.set(
          SAW_LOG_X + spreadX,
          1.06 - u * u * 0.72,
          SAW_BLADE_Z + spreadZ,
        )
        const s = Math.sin(u * Math.PI) * (0.45 + 0.75 * dustIntensity)
        _scratchDummy.scale.setScalar(s)
      }
      _scratchDummy.rotation.set(elapsed * 2.0 + i, i * 0.8, 0)
      _scratchDummy.updateMatrix()
      sawdustInst.setMatrixAt(i, _scratchDummy.matrix)
    }
    sawdustInst.instanceMatrix.needsUpdate = true

    const leftComp = clamp01(snap.bellowsLeftCompression01)
    const rightComp = clamp01(snap.bellowsRightCompression01)
    bellowsLeftLeaf.rotation.x = -0.28 + leftComp * 0.3
    bellowsRightLeaf.rotation.x = -0.28 + rightComp * 0.3
    bellowsLeftAccordion.scale.y = 1.0 - 0.56 * leftComp
    bellowsRightAccordion.scale.y = 1.0 - 0.56 * rightComp

    const phiBel = snap.bellowsShaftAngleRad
    const cosBel = Math.cos(phiBel)
    const sinBel = Math.sin(phiBel)
    alignPitmanLink(
      bellowsLeftRod,
      liveBellowsLeftX,
      liveBellowsShaftY - 0.13 * cosBel,
      liveMainShaftZ - 0.13 * sinBel,
      liveBellowsLeftX,
      liveBellowsLeafY + Math.sin(bellowsLeftLeaf.rotation.x) * 0.78,
      liveBellowsHingeZ + Math.cos(bellowsLeftLeaf.rotation.x) * 0.78,
    )
    alignPitmanLink(
      bellowsRightRod,
      liveBellowsRightX,
      liveBellowsShaftY + 0.13 * cosBel,
      liveMainShaftZ + 0.13 * sinBel,
      liveBellowsRightX,
      liveBellowsLeafY + Math.sin(bellowsRightLeaf.rotation.x) * 0.78,
      liveBellowsHingeZ + Math.cos(bellowsRightLeaf.rotation.x) * 0.78,
    )

    const hGlow = clamp01(snap.hearthGlow01)
    const bellowsAir = clamp01(snap.bellowsAirflow01)
    const hearthSurge = clamp01(hGlow + bellowsAir * 0.38)
    sampleGouacheBlackbody(hearthSurge, mats.coalBedEmbers.emissive)
    mats.coalBedEmbers.color.copy(_colCoalBaseCold).lerp(_colCoalBaseHot, hearthSurge)
    mats.coalBedEmbers.emissiveIntensity = 0.55 + 1.85 * hGlow + 0.95 * bellowsAir
    if (liveEmberMat) {
      liveEmberMat.emissive.copy(mats.coalBedEmbers.emissive)
      liveEmberMat.emissiveIntensity = mats.coalBedEmbers.emissiveIntensity
    }

    const draftShimmer = 0.95 + 0.05 * Math.sin(elapsed * 10.7) * Math.cos(elapsed * 6.9)
    hearthPointLight.intensity = (0.35 + 1.25 * hGlow + 0.98 * bellowsAir) * draftShimmer

    for (let i = 0; i < EMBER_MOTE_COUNT; i++) {
      const rate = 0.34 + 0.45 * hGlow + 0.55 * bellowsAir + (i % 4) * 0.06
      const u = (elapsed * rate + i / EMBER_MOTE_COUNT) % 1
      const swirl = elapsed * (1.9 + 1.3 * bellowsAir) + i * 1.7
      const rad = (0.12 + 0.16 * (1 - u * 0.45)) * (1.0 + 0.35 * bellowsAir)
      const riseSpan = 1.55 + 0.72 * bellowsAir
      _scratchDummy.position.set(
        HEARTH_X + Math.cos(swirl) * rad,
        1.04 + u * riseSpan,
        HEARTH_Z + Math.sin(swirl) * rad * 0.85,
      )
      const s = Math.sin(u * Math.PI) * (0.3 + 0.85 * hGlow + 0.55 * bellowsAir)
      _scratchDummy.scale.setScalar(s)
      _scratchDummy.rotation.set(swirl, u * 3.1, 0)
      _scratchDummy.updateMatrix()
      emberMoteInst.setMatrixAt(i, _scratchDummy.matrix)

      _scratchColor.copy(_colSparkVermilion).lerp(_colSparkWhiteHot, clamp01((1 - u) * (0.45 + 0.55 * hearthSurge)))
      emberMoteInst.setColorAt(i, _scratchColor)
    }
    emberMoteInst.instanceMatrix.needsUpdate = true
    if (emberMoteInst.instanceColor) {
      emberMoteInst.instanceColor.needsUpdate = true
    }

    hearthShimmerMat.uniforms.uSurge01.value = hearthSurge
    if (!options.sharedUniforms) {
      hearthShimmerMat.uniforms.uTime.value = elapsed
    }
    for (let i = 0; i < HEARTH_SHIMMER_COUNT; i++) {
      const u = (elapsed * (0.48 + 0.55 * hearthSurge + (i % 3) * 0.09) + i / HEARTH_SHIMMER_COUNT) % 1
      const ang = (i / HEARTH_SHIMMER_COUNT) * Math.PI * 2 + elapsed * 0.45
      const r = 0.08 + 0.18 * (i % 3) * 0.5 + u * 0.09
      _scratchDummy.position.set(
        HEARTH_X + Math.cos(ang) * r,
        1.14 + u * (1.28 + 0.45 * bellowsAir),
        HEARTH_Z + Math.sin(ang) * r * 0.8,
      )
      _scratchDummy.rotation.set(0, ang + Math.PI * 0.5, 0)
      const wispEnv = Math.sin(u * Math.PI) * (0.45 + 0.75 * hearthSurge)
      _scratchDummy.scale.set(wispEnv, wispEnv * (0.85 + 0.5 * bellowsAir), 1)
      _scratchDummy.updateMatrix()
      hearthShimmerInst.setMatrixAt(i, _scratchDummy.matrix)
    }
    hearthShimmerInst.instanceMatrix.needsUpdate = true

    tripHammerHelvePivot.rotation.x = -Math.max(0, snap.hammerAngleRad)

    const bGlow = clamp01(snap.billetGlow01)
    sampleGouacheBlackbody(bGlow, mats.hotBillet.emissive)
    mats.hotBillet.color.copy(_colCoalBaseCold).lerp(_colMarigold, bGlow)
    mats.hotBillet.emissiveIntensity = 0.48 + 2.05 * bGlow
    if (liveBilletMat) {
      liveBilletMat.emissive.copy(mats.hotBillet.emissive)
      liveBilletMat.emissiveIntensity = mats.hotBillet.emissiveIntensity
    }

    const camSectorSpan = (Math.PI * 2) / CAM_WIPER_COUNT
    const camSectorU =
      (((Math.abs(snap.camShaftAngleRad) % camSectorSpan) + camSectorSpan) % camSectorSpan) /
      camSectorSpan
    if (snap.wheelOmegaRadS > 0.04 && camSectorU > 0.04 && camSectorU < 0.34) {
      const turnPulse = Math.sin(((camSectorU - 0.04) / 0.3) * Math.PI)
      hotBilletMesh.rotation.y = 0.18 + turnPulse * 0.16
      hotBilletMesh.rotation.z = turnPulse * 0.06
    } else {
      hotBilletMesh.rotation.y = 0.18
      hotBilletMesh.rotation.z = 0
    }

    forgeArtisanSync.camShaftAngleRad = snap.camShaftAngleRad
    forgeArtisanSync.wheelOmegaRadS = snap.wheelOmegaRadS
    forgeArtisanSync.hammerAngleRad = snap.hammerAngleRad
    forgeArtisanSync.hammerIsFreeFalling = snap.hammerIsFreeFalling
    forgeArtisanSync.billetGlow01 = bGlow
    forgeArtisanSync.hearthGlow01 = hGlow
    forgeArtisanSync.anvilImpactVelocity = snap.anvilImpactVelocity

    if (snap.anvilImpactVelocity > 0) {
      const burstCount = Math.min(
        SPARK_COUNT,
        Math.max(18, Math.round(16 + snap.anvilImpactVelocity * 4.2)),
      )
      const speedScale = 0.92 + Math.min(1.65, snap.anvilImpactVelocity * 0.26)
      for (let b = 0; b < burstCount; b++) {
        const idx = sparkCursor
        sparkCursor = (sparkCursor + 1) % SPARK_COUNT
        const az = (b / burstCount) * Math.PI * 2 + (nextSparkRand() - 0.5) * 0.45
        const hSpeed = (1.45 + nextSparkRand() * 2.65) * speedScale
        sparkActive[idx] = 1
        sparkAge[idx] = 0
        sparkLife[idx] = 0.30 + nextSparkRand() * 0.36
        sparkPx[idx] = HAMMER_X + (nextSparkRand() - 0.5) * 0.1
        sparkPy[idx] = 0.945
        sparkPz[idx] = ANVIL_Z + (nextSparkRand() - 0.5) * 0.08
        sparkVx[idx] = Math.cos(az) * hSpeed
        sparkVy[idx] = (0.85 + nextSparkRand() * 1.95) * speedScale
        sparkVz[idx] = Math.sin(az) * hSpeed
      }
    }

    let colorDirty = false
    for (let i = 0; i < SPARK_COUNT; i++) {
      if (sparkActive[i] === 0) {
        _scratchDummy.position.set(HAMMER_X, 0.5, ANVIL_Z)
        _scratchDummy.quaternion.identity()
        _scratchDummy.scale.setScalar(0)
        _scratchDummy.updateMatrix()
        sparkInst.setMatrixAt(i, _scratchDummy.matrix)
        continue
      }
      sparkAge[i] += dt
      if (sparkAge[i] >= sparkLife[i]) {
        sparkActive[i] = 0
        _scratchDummy.position.set(HAMMER_X, 0.5, ANVIL_Z)
        _scratchDummy.quaternion.identity()
        _scratchDummy.scale.setScalar(0)
        _scratchDummy.updateMatrix()
        sparkInst.setMatrixAt(i, _scratchDummy.matrix)
        continue
      }

      sparkVy[i] -= 9.8 * dt
      sparkPx[i] += sparkVx[i] * dt
      sparkPy[i] += sparkVy[i] * dt
      sparkPz[i] += sparkVz[i] * dt

      // Damped stone-floor bounce at y = 0.27m
      if (sparkPy[i] < 0.27 && sparkVy[i] < 0) {
        sparkPy[i] = 0.27
        sparkVy[i] = -sparkVy[i] * 0.34
        sparkVx[i] *= 0.76
        sparkVz[i] *= 0.76
      }

      const life01 = sparkAge[i] / sparkLife[i]
      const fade = 1.0 - life01
      _scratchDir.set(sparkVx[i], sparkVy[i], sparkVz[i])
      const speed = _scratchDir.length()
      if (speed > 1e-3) {
        _scratchDir.multiplyScalar(1 / speed)
        if (_scratchDir.y < -0.9995) {
          _scratchQuat.set(1, 0, 0, 0)
        } else {
          _scratchQuat.setFromUnitVectors(_scratchUp, _scratchDir)
        }
      } else {
        _scratchQuat.identity()
      }

      _scratchDummy.position.set(sparkPx[i], sparkPy[i], sparkPz[i])
      _scratchDummy.quaternion.copy(_scratchQuat)
      // Stretch scale.y strictly proportional to speed across 0.14..0.52m
      const streakLenM = Math.min(0.52, Math.max(0.14, 0.14 + speed * 0.068))
      const widthScale = 0.48 + 0.62 * fade
      _scratchDummy.scale.set(widthScale, streakLenM, widthScale)
      _scratchDummy.updateMatrix()
      sparkInst.setMatrixAt(i, _scratchDummy.matrix)

      // 4-stop HDR blackbody temperature ramp: #fff6c8 -> #ffae38 -> #e85618 -> #4a160c
      if (life01 < 0.33) {
        _scratchColor.copy(_colSparkWhiteHot).lerp(_colSparkGold, life01 / 0.33)
      } else if (life01 < 0.68) {
        _scratchColor.copy(_colSparkGold).lerp(_colSparkVermilion, (life01 - 0.33) / 0.35)
      } else {
        _scratchColor.copy(_colSparkVermilion).lerp(_colSparkUmber, (life01 - 0.68) / 0.32)
      }
      sparkInst.setColorAt(i, _scratchColor)
      colorDirty = true
    }
    sparkInst.instanceMatrix.needsUpdate = true
    if (colorDirty && sparkInst.instanceColor) {
      sparkInst.instanceColor.needsUpdate = true
    }

    lastCutawayAmount01 = clamp01(snap.cutawayAmount01)
    lastCutawayTarget01 = clamp01(snap.cutawayTarget01)
    applyCutawayVisibility(lastCutawayAmount01, lastCutawayTarget01)

    const gust = sampleTravelingWindGust(worldX, worldZ, elapsed)
    const damp = 1.0 - Math.exp(-7.0 * Math.max(0.001, dt || 0.016))
    swayX += (Math.sin(elapsed * 2.05) * 0.075 * gust - swayX) * damp
    swayZ += (Math.cos(elapsed * 1.65) * 0.1 * gust - swayZ) * damp
    for (let i = 0; i < lanternPivots.length; i++) {
      const sign = i % 2 === 0 ? 1 : -0.85
      lanternPivots[i].rotation.x = swayX * sign
      lanternPivots[i].rotation.z = swayZ * sign
    }
  }

  const initController = createNaHangCoupledMechanics()
  updateMechanics(0.016, 0, initController.snapshot)

  const getFocusPose = (
    view: 'sluice_wheel' | 'sawmill_cutaway' | 'forge_anvil_closeup',
    outTarget: THREE.Vector3,
    outCamPos: THREE.Vector3,
  ): void => {
    root.updateWorldMatrix(true, false)
    if (view === 'sluice_wheel') {
      outTarget.set(-3.55, 2.35, -1.05)
      outCamPos.set(-8.15, 4.35, 4.25)
    } else if (view === 'sawmill_cutaway') {
      outTarget.set(0.15, 1.52, -0.25)
      outCamPos.set(-1.32, 2.55, 4.48)
    } else {
      outTarget.set(3.35, 1.08, 0.25)
      outCamPos.set(3.75, 1.62, 2.48)
    }
    root.localToWorld(outTarget)
    root.localToWorld(outCamPos)
  }

  return {
    spec: TAY_WATERMILL_FORGE_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials: mats.nocturnalMaterials,
    hearthPointLight,
    forgeArtisanSync,
    updateMechanics,
    getFocusPose,
    dispose: () => disposeWorkshopGroup(root, hearthPointLight),
  }
}
