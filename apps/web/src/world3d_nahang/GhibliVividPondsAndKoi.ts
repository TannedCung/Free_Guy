/**
 * Studio Ghibli Vivid Koi Ponds & Crystal Stream-Pools (`GhibliVividPondsAndKoi.ts`)
 *
 * Implements the 5 canonical crystal-clear water vignettes defined in
 * `data/ghibli_vivid_ponds.json`, matching:
 *  - Ref 8 (`ref8_clear_stream_weir_log_fish.jpg`): luminous pale-aqua sandbar `#bee9ee`,
 *    crisp cel dark-indigo canopy shadow bands `#1e4968`, stepped dark-indigo waterfall weir
 *    curtain `#153758` with beaded white foam lace `#ffffff`, white shoreline foam ribbon,
 *    submerged weathered driftwood logs `#9b8c82`, swaying underwater ribbon eelgrass `#56a872`,
 *    and dappled mountain stream fish casting crisp offset bottom shadows.
 *  - Ref 9 (`ref9_vivid_koi_turquoise_pond.jpg`): vivid jade-turquoise `#59cbc4` sunlit basin,
 *    orange-and-white Kohaku Koi (`#ea5b14` & `#fcfbf7`) gliding on smooth C^2 figure-8 / lazy
 *    loops with GPU carangiform S-wave body undulation, crisp dark teal-indigo floor shadows
 *    (`#1e4c54`, opacity `~0.52 * uDayFactor`) undulating in exact phase on the sunlit bed below,
 *    delicate white Y-shaped surface caustic lines, mossy rim boulders & chartreuse ferns.
 *
 * Strictly zero per-frame heap allocations inside `update(dt, timeSec, cameraPos)`.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import rawManifest from '@regions/na_hang/ghibli_vivid_ponds.json' with { type: 'json' }
import {
  bindSharedGhibliUniforms,
  createGhibliGouacheMaterial,
  createGhibliShaderUniforms,
  type GhibliShaderUniforms,
  type NaHangTerrainAccess,
} from './GhibliMaterials'
import { coalesceBelowJoints } from './GhibliMeshCoalescer'
import { assembleCharacterInStudio, applyInitialHandGripPose } from './character_studio/SkeletonRigStudio'
import type { GhibliCharacterSpec, StudioMotionParams } from './character_studio/CharacterStudioContracts'
import {
  createVrmCharacterAdapter,
  type VrmCharacterAdapter,
} from './character_studio/VrmCharacterAdapter'
import { resolveAaaCastGlbUrlForSpec } from './AaaGlbRuntime'
import { GHIBLI_KIT_BASE_URL } from './SharedGlbAssetRegistry'

export type VividPondPaletteType = 'vivid_turquoise_koi_pond' | 'clear_aqua_weir_stream'
export type VividFishSpecies = 'kohaku_koi' | 'kohaku_gold_koi' | 'dappled_stream_fish'
export type VividPondQualityTier = 'fast' | 'balanced' | 'high'

export interface DriftwoodLogSpec {
  readonly localOffsetXZ: readonly [number, number]
  readonly lengthM: number
  readonly radiusM: number
  readonly yawRad: number
  readonly tiltRad: number
}

export interface WeirStepSpec {
  readonly enabled: boolean
  readonly upstreamAngleRad: number
  readonly arcSpanRad: number
  readonly crestRiseM: number
  readonly stepCount: number
  readonly foamBeadCount: number
}

export interface VividPondZoneSpec {
  readonly id: string
  readonly name: string
  readonly vietnameseName: string
  readonly landmarkId: string
  readonly paletteType: VividPondPaletteType
  readonly centerXZ: readonly [number, number]
  readonly radiusXZ: readonly [number, number]
  readonly yawRad: number
  readonly shapeLobeAmp: number
  readonly groundDatumY: number
  readonly waterSurfaceY: number
  readonly clearBedDepthM: number
  readonly isCoveShoal: boolean
  readonly unitySkipInMeshPass?: boolean
  readonly currentDirXZ: readonly [number, number]
  readonly celShadowAngleRad: number
  readonly fishSpecies: VividFishSpecies
  readonly fishCount: number
  readonly fishBodyLengthM: number
  readonly swimSpeedMps: number
  readonly eelgrassTuftCount: number
  readonly bankFernTuftCount: number
  readonly mossyBoulderCount: number
  readonly yCausticCount: number
  readonly shorelineFoamArc: number
  readonly driftwoodLogs: ReadonlyArray<DriftwoodLogSpec>
  readonly weir: WeirStepSpec
}

export interface GhibliVividPondsPalette {
  readonly vividTurquoiseBedHex: string
  readonly vividTurquoiseHighlightHex: string
  readonly vividTurquoiseDeepMidHex: string
  readonly clearAquaSandBedHex: string
  readonly clearAquaHighlightHex: string
  readonly clearAquaPebbleHex: string
  readonly warmSandyBankHex: string
  readonly celCanopyShadowIndigoHex: string
  readonly celRimShadowTealHex: string
  readonly weirCurtainIndigoHex: string
  readonly weirStreakAquaHex: string
  readonly weirFoamLaceHex: string
  readonly shorelineFoamHex: string
  readonly yCausticShimmerHex: string
  readonly driftwoodLogHex: string
  readonly driftwoodSunlitHex: string
  readonly driftwoodSubmergedShadeHex: string
  readonly eelgrassRibbonHex: string
  readonly eelgrassTipHex: string
  readonly bankFernChartreuseHex: string
  readonly bankFernTipHex: string
  readonly bankFernShadeHex: string
  readonly mossyBoulderStoneHex: string
  readonly mossyBoulderWarmHex: string
  readonly mossyBoulderCapHex: string
  readonly koiOrangeVermilionHex: string
  readonly koiIvoryWhiteHex: string
  readonly koiGoldAccentHex: string
  readonly streamFishCopperHex: string
  readonly streamFishSlateHex: string
  readonly fishFloorShadowHex: string
  readonly fishFloorShadowBaseOpacity: number
  readonly slackwaterEmeraldShallowHex?: string
  readonly slackwaterDeepJadeHex?: string
  readonly slackwaterHighlightRibbonHex?: string
  readonly slackwaterTwilightLanternAmberHex?: string
  readonly slackwaterLotusPinkHex?: string
  readonly slackwaterLotusCreamHex?: string
  readonly slackwaterOtterPeltHex?: string
  readonly slackwaterRayShadowHex?: string
}

export interface SlackwaterConfigSpec {
  readonly crystalShallowDepthM: number
  readonly kelpBladesPerShoal: number
  readonly reedsPerShoal: number
  readonly lilyPadsPerShoal: number
  readonly lotusBloomsPerShoal: number
  readonly carpPerShoal: number
  readonly submergedBouldersPerShoal: number
  readonly deepShadowRayCountTotal: number
  readonly riverOtterCountTotal: number
  readonly celRibbonCountPerShoal: number
}

export interface SlackwaterShoalSpec {
  readonly id: string
  readonly name: string
  readonly landmarkId: string
  readonly centerXZ: readonly [number, number]
  readonly radiusM: number
  readonly waterSurfaceY: number
  readonly yawRad: number
  readonly otterCount: number
  readonly hasReedPatch: boolean
  readonly hasLilyPads: boolean
}

export interface MooredSampanAnglerSpec {
  readonly id: string
  readonly anglerName: string
  readonly role: string
  readonly landmarkId: string
  readonly posXZ: readonly [number, number]
  readonly waterSurfaceY: number
  readonly yawRad: number
  readonly bobberOffsetXZ: readonly [number, number]
  readonly shirtHex: string
  readonly hatType: string
}

export interface GhibliVividPondsManifest {
  readonly version: string
  readonly coordinateSystem: string
  readonly unityCoordinateFlipNote: string
  readonly referenceTargets: ReadonlyArray<string>
  readonly palette: GhibliVividPondsPalette
  readonly slackwaterConfig?: SlackwaterConfigSpec
  readonly slackwaterShoals?: ReadonlyArray<SlackwaterShoalSpec>
  readonly mooredSampanAnglers?: ReadonlyArray<MooredSampanAnglerSpec>
  readonly qualityScaling: {
    readonly highScale: number
    readonly balancedScale: number
    readonly fastScale: number
    readonly minFishPerPond: number
  }
  readonly ponds: ReadonlyArray<VividPondZoneSpec>
}

export const GHIBLI_VIVID_PONDS_MANIFEST: GhibliVividPondsManifest =
  rawManifest as unknown as GhibliVividPondsManifest

export type VividPondTerrainSource =
  | NaHangTerrainAccess
  | {
      readonly worldWidthM?: number
      readonly worldDepthM?: number
      sampleRenderedHeight(x: number, z: number): number
    }
  | {
      readonly worldWidthM?: number
      readonly worldDepthM?: number
      getTerrainHeight(x: number, z: number): number
    }
  | {
      readonly worldWidthM?: number
      readonly worldDepthM?: number
      getHeightAt(x: number, z: number): number
    }

export interface GhibliVividPondsOptions {
  terrain?: VividPondTerrainSource
  sharedUniforms?: GhibliShaderUniforms
  manifest?: GhibliVividPondsManifest
  initialQualityTier?: VividPondQualityTier
}

export interface VividFishSampleState {
  pondId: string
  fishIndex: number
  fishX: number
  fishY: number
  fishZ: number
  yawRad: number
  shadowX: number
  shadowY: number
  shadowZ: number
  swimPhase: number
}

export interface GhibliVividPondsSystem {
  readonly group: THREE.Group
  readonly koiCount: number
  readonly activeKoiCount: number
  readonly pondCount: number
  readonly slackwaterShoalCount: number
  readonly mooredSampanCount: number
  readonly otterCount: number
  readonly rayShadowCount: number
  readonly slackwaterCarpCount: number
  readonly manifest: GhibliVividPondsManifest
  readonly koiMesh: THREE.InstancedMesh
  readonly shadowMesh: THREE.InstancedMesh
  readonly causticMesh: THREE.InstancedMesh
  readonly eelgrassMesh: THREE.InstancedMesh
  applyQualityTier(tier: VividPondQualityTier): void
  sampleFishState(fishIndex: number, out?: VividFishSampleState): VividFishSampleState | null
  update(dt: number, timeSec: number, cameraPos?: THREE.Vector3): void
  dispose(): void
}

// Pre-allocated module-level scratch math objects — ZERO per-frame heap allocations!
const _fishPos = new THREE.Vector3()
const _fishQuat = new THREE.Quaternion()
const _fishEuler = new THREE.Euler(0, 0, 0, 'YXZ')
const _fishScale = new THREE.Vector3()
const _fishMat = new THREE.Matrix4()

const _shadowPos = new THREE.Vector3()
const _shadowQuat = new THREE.Quaternion()
const _shadowEuler = new THREE.Euler(0, 0, 0, 'YXZ')
const _shadowScale = new THREE.Vector3()
const _shadowMat = new THREE.Matrix4()
const _sunDirScratch = new THREE.Vector3()

const _swPos = new THREE.Vector3()
const _swQuat = new THREE.Quaternion()
const _swEuler = new THREE.Euler(0, 0, 0, 'YXZ')
const _swScale = new THREE.Vector3()
const _swMat = new THREE.Matrix4()

const _anglerMotionParams: StudioMotionParams = {
  stridePhaseRad: 0,
  gaitBlend: 0,
  elapsedSec: 0,
  dt: 1 / 60,
  gust: 0.2,
  gazeYawRad: 0,
  gazePitchRad: 0.08,
  activityPose: 'seated_rest',
  activityPhase: 0,
  talkIntensity: 0,
}

function clamp01(v: number): number {
  return v < 0.0 ? 0.0 : v > 1.0 ? 1.0 : v
}

function scalarSmoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0
  if (Math.abs(span) < 1e-7) return x >= edge1 ? 1.0 : 0.0
  const t = clamp01((x - edge0) / span)
  return t * t * (3.0 - 2.0 * t)
}

function hash11(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function sampleTerrainY(
  terrain: VividPondTerrainSource | undefined,
  x: number,
  z: number,
  fallbackY: number
): number {
  if (!terrain) return fallbackY
  if ('sampleRenderedHeight' in terrain && typeof terrain.sampleRenderedHeight === 'function') {
    return terrain.sampleRenderedHeight(x, z)
  }
  if ('getTerrainHeight' in terrain && typeof terrain.getTerrainHeight === 'function') {
    return terrain.getTerrainHeight(x, z)
  }
  if ('getHeightAt' in terrain && typeof terrain.getHeightAt === 'function') {
    return terrain.getHeightAt(x, z)
  }
  return fallbackY
}

/**
 * Evaluates the organic Kazuo Oga gourd/kidney pond radial scale at local polar angle `thetaRad`.
 */
export function samplePondContourRadius(
  thetaRad: number,
  lobeAmp: number,
  seedPhase: number
): number {
  const amp = Math.min(0.24, Math.max(0.0, lobeAmp))
  return (
    1.0 +
    amp *
      (0.62 * Math.sin(2.0 * thetaRad + seedPhase) +
        0.38 * Math.cos(3.0 * thetaRad - seedPhase * 1.63))
  )
}

/**
 * Evaluates the exact sunlit pond/shoal floor Y at world `(wx, wz)` (pure scalar arithmetic, zero-GC).
 */
export function samplePondBedFloorY(
  pond: VividPondZoneSpec,
  wx: number,
  wz: number,
  seedPhase = 0.0
): number {
  const dx = wx - pond.centerXZ[0]
  const dz = wz - pond.centerXZ[1]
  const cosY = Math.cos(pond.yawRad)
  const sinY = Math.sin(pond.yawRad)
  // Inverse yaw into pond local frame
  const lx = dx * cosY - dz * sinY
  const lz = dx * sinY + dz * cosY
  const rx = Math.max(1.0, pond.radiusXZ[0])
  const rz = Math.max(1.0, pond.radiusXZ[1])
  const nx = lx / rx
  const nz = lz / rz
  const theta = Math.atan2(nz, nx)
  const contourScale = samplePondContourRadius(theta, pond.shapeLobeAmp, seedPhase)
  const uNorm = Math.hypot(nx, nz) / Math.max(0.35, contourScale)

  const deepFloorY = pond.waterSurfaceY - pond.clearBedDepthM
  const rimRise = scalarSmoothstep(0.58, 1.0, Math.min(1.0, uNorm))
  return deepFloorY + pond.clearBedDepthM * 0.78 * rimRise * rimRise
}

/**
 * Pure zero-GC projection of a swimming fish's silhouette shadow onto the sunlit pond bed below:
 *   `shadowPos = fishPos - sunDir * ((fishPos.y - bedY) / max(sunDir.y, 0.35))`
 * Guarantees `outShadowPos.y < fishPos.y` for every submerged fish.
 */
export function computeFishShadowProjection(
  pond: VividPondZoneSpec,
  fishPos: THREE.Vector3,
  sunDir: THREE.Vector3,
  pondSeedPhase: number,
  outShadowPos: THREE.Vector3
): THREE.Vector3 {
  const baseBedY = samplePondBedFloorY(pond, fishPos.x, fishPos.z, pondSeedPhase)
  const depthAboveBed = Math.max(0.08, fishPos.y - baseBedY)
  const denomY = Math.max(sunDir.y, 0.35)
  const offsetScale = depthAboveBed / denomY

  let sx = fishPos.x - sunDir.x * offsetScale
  let sz = fishPos.z - sunDir.z * offsetScale

  // Softly clamp projected shadow inside 0.88x of the sunlit basin rim so low-sun shadows never spill outside the rockery
  const dx = sx - pond.centerXZ[0]
  const dz = sz - pond.centerXZ[1]
  const cosY = Math.cos(pond.yawRad)
  const sinY = Math.sin(pond.yawRad)
  let lx = dx * cosY - dz * sinY
  let lz = dx * sinY + dz * cosY
  const rx = Math.max(1.0, pond.radiusXZ[0]) * 0.88
  const rz = Math.max(1.0, pond.radiusXZ[1]) * 0.88
  const radFrac = Math.hypot(lx / rx, lz / rz)
  if (radFrac > 1.0) {
    const inv = 1.0 / radFrac
    lx *= inv
    lz *= inv
    sx = pond.centerXZ[0] + lx * cosY + lz * sinY
    sz = pond.centerXZ[1] - lx * sinY + lz * cosY
  }

  const shadowBedY = samplePondBedFloorY(pond, sx, sz, pondSeedPhase)
  const sy = Math.min(fishPos.y - 0.08, shadowBedY + 0.018)
  return outShadowPos.set(sx, sy, sz)
}

function paintGeometryColor(geom: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const nonIdx = geom.index ? geom.toNonIndexed() : geom
  if (nonIdx !== geom) {
    geom.dispose()
  }
  if (!nonIdx.attributes.normal) {
    nonIdx.computeVertexNormals()
  }
  const count = nonIdx.attributes.position.count
  const cols = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    cols[i * 3] = color.r
    cols[i * 3 + 1] = color.g
    cols[i * 3 + 2] = color.b
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3))
  return nonIdx
}

/**
 * Builds the sunken luminous Kazuo Oga pond/stream basin dish + crisp cel-shaded canopy/rim shadow
 * bands + surrounding sandy/mossy berm collar.
 */
function buildPondBasinGeometry(
  pond: VividPondZoneSpec,
  palette: GhibliVividPondsPalette,
  seedPhase: number,
  terrain: VividPondTerrainSource | undefined
): THREE.BufferGeometry {
  const radialSegs = pond.isCoveShoal ? 14 : 18
  const angularSegs = 48
  const uStops = pond.isCoveShoal
    ? [
        0.0, 0.14, 0.28, 0.42, 0.56, 0.68, 0.78, 0.86, 0.93, 1.0, 1.08, 1.18, 1.30, 1.44, 1.58,
      ]
    : [
        0.0, 0.12, 0.24, 0.36, 0.48, 0.60, 0.70, 0.79, 0.87, 0.94, 1.0, 1.05, 1.11, 1.19, 1.28,
        1.38, 1.50, 1.64, 1.78,
      ]
  const rings = uStops.length
  const stride = angularSegs + 1
  const vertCount = rings * stride

  const positions = new Float32Array(vertCount * 3)
  const colors = new Float32Array(vertCount * 3)
  const alphas = new Float32Array(vertCount)
  const uvs = new Float32Array(vertCount * 2)

  const isTurquoise = pond.paletteType === 'vivid_turquoise_koi_pond'
  const colBedCore = new THREE.Color(
    isTurquoise ? palette.vividTurquoiseBedHex : palette.clearAquaSandBedHex
  )
  const colBedHighlight = new THREE.Color(
    isTurquoise ? palette.vividTurquoiseHighlightHex : palette.clearAquaHighlightHex
  )
  const colBedMid = new THREE.Color(
    isTurquoise ? palette.vividTurquoiseDeepMidHex : palette.clearAquaPebbleHex
  )
  const colCelShadow = new THREE.Color(
    isTurquoise ? palette.celRimShadowTealHex : palette.celCanopyShadowIndigoHex
  )
  const colWarmSand = new THREE.Color(palette.warmSandyBankHex)
  const colMossBerm = new THREE.Color(palette.mossyBoulderCapHex)
  const colWarmEarth = new THREE.Color(palette.mossyBoulderStoneHex)
  const colScratch = new THREE.Color()

  const cosY = Math.cos(pond.yawRad)
  const sinY = Math.sin(pond.yawRad)
  const rx = Math.max(1.2, pond.radiusXZ[0])
  const rz = Math.max(1.2, pond.radiusXZ[1])
  const deepFloorY = pond.waterSurfaceY - pond.clearBedDepthM

  for (let ir = 0; ir < rings; ir++) {
    const u = uStops[ir]
    for (let ia = 0; ia <= angularSegs; ia++) {
      const theta = (ia / angularSegs) * Math.PI * 2.0
      const contour = samplePondContourRadius(theta, pond.shapeLobeAmp, seedPhase)
      const lx = Math.cos(theta) * rx * contour * u
      const lz = Math.sin(theta) * rz * contour * u
      const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
      const wz = pond.centerXZ[1] - lx * sinY + lz * cosY

      const localTerrainY = sampleTerrainY(terrain, wx, wz, pond.groundDatumY)

      let wy: number
      if (u <= 1.0) {
        const rimRise = scalarSmoothstep(0.58, 1.0, u)
        const dishY = deepFloorY + pond.clearBedDepthM * 0.78 * rimRise * rimRise
        // Guarantee zero terrain poke-through inside the sunlit pond floor
        wy = pond.isCoveShoal ? dishY : Math.max(dishY, localTerrainY + 0.045)
      } else if (pond.isCoveShoal) {
        const outerT = clamp01((u - 1.0) / 0.58)
        const rimFloorY = deepFloorY + pond.clearBedDepthM * 0.78
        wy = rimFloorY * (1.0 - outerT) + (localTerrainY - 0.25) * outerT
      } else {
        // Natural Kazuo Oga sandy/mossy garden berm lip sloping smoothly down into terrain skirt
        const bermPeakY = pond.waterSurfaceY + 0.085
        if (u <= 1.12) {
          const lipT = scalarSmoothstep(1.0, 1.12, u)
          const innerRimY = Math.max(
            deepFloorY + pond.clearBedDepthM * 0.78,
            localTerrainY + 0.05
          )
          wy = innerRimY + (bermPeakY - innerRimY) * Math.sin(lipT * Math.PI * 0.5)
        } else {
          const skirtT = scalarSmoothstep(1.12, 1.78, u)
          const targetSkirtY = localTerrainY - 0.85
          wy = bermPeakY * (1.0 - skirtT) + targetSkirtY * skirtT
        }
      }

      // Painterly Kazuo Oga sunlit bed vs crisp cel-shaded canopy/boulder shadow bands (Ref 8 & Ref 9!)
      const relShadowAng = theta - pond.celShadowAngleRad
      const shadowArc = 0.5 + 0.5 * Math.cos(relShadowAng)
      const wobble =
        0.09 * Math.sin(theta * 5.0 + seedPhase * 2.1) +
        0.06 * Math.cos(u * 7.5 - theta * 3.0)
      const celShadowThreshold = isTurquoise ? 0.58 : 0.48
      const rawShadowField = shadowArc * (0.35 + 0.78 * Math.min(1.1, u)) + wobble
      // Crisp 2-tone Ghibli cel band step!
      const celShadowMask =
        u <= 1.08 ? scalarSmoothstep(celShadowThreshold - 0.04, celShadowThreshold + 0.04, rawShadowField) : 0.0

      const sunHighlightPatch = scalarSmoothstep(
        0.15,
        0.78,
        (1.0 - Math.min(1.0, u)) * 0.72 +
          0.28 * Math.sin(lx * 0.85 + seedPhase) * Math.cos(lz * 0.85 - seedPhase)
      )

      if (u <= 0.96) {
        colScratch.copy(colBedCore).lerp(colBedHighlight, sunHighlightPatch * 0.58)
        const pebbleDab =
          0.5 + 0.5 * Math.sin(lx * 2.4 + lz * 1.9 + seedPhase * 3.1)
        if (pebbleDab > 0.66) {
          colScratch.lerp(colBedMid, 0.28)
        }
        colScratch.lerp(colCelShadow, celShadowMask * 0.86)
      } else if (u <= 1.15) {
        const bankMix = scalarSmoothstep(0.94, 1.08, u)
        colScratch.copy(colBedMid).lerp(colWarmSand, bankMix * (isTurquoise ? 0.62 : 0.92))
        colScratch.lerp(colCelShadow, celShadowMask * 0.55 * (1.0 - bankMix * 0.6))
      } else {
        const mossT = scalarSmoothstep(1.12, 1.48, u)
        colScratch.copy(colWarmEarth).lerp(colMossBerm, 0.58 + 0.32 * mossT)
      }

      const vIdx = ir * stride + ia
      positions[vIdx * 3] = wx
      positions[vIdx * 3 + 1] = wy
      positions[vIdx * 3 + 2] = wz

      colors[vIdx * 3] = colScratch.r
      colors[vIdx * 3 + 1] = colScratch.g
      colors[vIdx * 3 + 2] = colScratch.b

      alphas[vIdx] = pond.isCoveShoal ? 1.0 - scalarSmoothstep(1.02, 1.56, u) : 1.0
      uvs[vIdx * 2] = u
      uvs[vIdx * 2 + 1] = ia / angularSegs
    }
  }

  const indices: number[] = []
  for (let ir = 0; ir < radialSegs; ir++) {
    for (let ia = 0; ia < angularSegs; ia++) {
      const a = ir * stride + ia
      const b = a + 1
      const c = (ir + 1) * stride + ia
      const d = c + 1
      indices.push(a, b, d)
      indices.push(a, d, c)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geom.setAttribute('aRimAlpha', new THREE.BufferAttribute(alphas, 1))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return geom
}

/**
 * Builds an angular, stratified Na Hang mossy limestone karst ledge geometry with stepped
 * horizontal bedding shelves, fractured cliff facets, and lush moss-draped flat upper ledges
 * (replacing smooth rounded icosahedron boulders).
 */
function createSteppedKarstLedgeGeo(
  baseRad: number,
  seed: number,
  colRockWarm: THREE.Color,
  colRockLight: THREE.Color,
  colMossCap: THREE.Color,
  colDeepTint?: THREE.Color,
  deepMix = 0
): THREE.BufferGeometry {
  const rawGeo = new THREE.IcosahedronGeometry(baseRad, 1)
  const nonIdx = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo
  if (nonIdx !== rawGeo) rawGeo.dispose()

  const pAttr = nonIdx.attributes.position
  const cArr = new Float32Array(pAttr.count * 3)
  const colTmp = new THREE.Color()
  const colCrevice = colRockWarm.clone().multiplyScalar(0.68)

  // Deform into terraced, stepped limestone strata with crisp angular facets
  const strataCount = 3.0
  const phaseA = hash11(seed * 1.7 + 0.3) * Math.PI * 2.0
  const phaseB = hash11(seed * 3.1 + 1.9) * Math.PI * 2.0
  for (let vi = 0; vi < pAttr.count; vi++) {
    let x = pAttr.getX(vi)
    let y = pAttr.getY(vi)
    let z = pAttr.getZ(vi)
    const rXZ = Math.hypot(x, z)
    const ang = Math.atan2(z, x)
    const yn = y / Math.max(0.001, baseRad) // -1..+1

    // Angular karst facet modulation (3- and 5-lobe fracture planes)
    const facet =
      0.86 +
      0.16 * Math.cos(ang * 3.0 + phaseA) +
      0.1 * Math.sin(ang * 5.0 + phaseB)
    // Stepped sedimentary limestone shelves along Y
    const stepT = (yn + 1.0) * 0.5 * strataCount
    const shelfIdx = Math.floor(stepT)
    const shelfFrac = stepT - shelfIdx
    const shelfRetract = 1.0 - shelfIdx * 0.085 - (shelfFrac > 0.72 ? 0.045 : 0.0)
    // Broad flat-topped upper mossy table + slightly tucked lower waterline undercut
    if (yn > 0.52) {
      y = baseRad * (0.52 + (yn - 0.52) * 0.38)
    } else if (yn < -0.25) {
      y = baseRad * (-0.25 + (yn + 0.25) * 0.55)
    }
    const radialScale = facet * shelfRetract * (yn < -0.1 ? 0.92 : 1.0)
    if (rXZ > 1e-4) {
      x *= radialScale
      z *= radialScale
    }
    pAttr.setXYZ(vi, x, y, z)
  }

  nonIdx.computeVertexNormals()
  const nAttr = nonIdx.attributes.normal
  for (let vi = 0; vi < pAttr.count; vi++) {
    const ny = nAttr.getY(vi)
    const py = pAttr.getY(vi) / Math.max(0.001, baseRad)
    const strataDarken = Math.abs(Math.sin((py + 1.0) * Math.PI * strataCount)) < 0.2 ? 0.32 : 0.0
    if (ny > 0.48 && py > 0.1) {
      colTmp.copy(colRockLight).lerp(colMossCap, clamp01((ny - 0.42) * 1.65))
    } else {
      colTmp.copy(colRockWarm).lerp(colRockLight, clamp01(ny * 0.5 + 0.5) * 0.52)
      if (strataDarken > 0) {
        colTmp.lerp(colCrevice, strataDarken)
      }
    }
    if (colDeepTint && deepMix > 0) {
      colTmp.lerp(colDeepTint, clamp01(deepMix))
    }
    cArr[vi * 3] = colTmp.r
    cArr[vi * 3 + 1] = colTmp.g
    cArr[vi * 3 + 2] = colTmp.b
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(cArr, 3))
  return nonIdx
}

/**
 * Builds submerged weathered driftwood logs (`#9b8c82`), mossy rim boulders (`#8d7258` + `#5f9648`),
 * submerged aqua river pebbles, and overhanging bright-chartreuse bank fern rosettes (`#9cd654`).
 */
function buildPondCraftPropsGeometry(
  ponds: ReadonlyArray<VividPondZoneSpec>,
  palette: GhibliVividPondsPalette
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []

  const colLogBase = new THREE.Color(palette.driftwoodLogHex)
  const colLogSun = new THREE.Color(palette.driftwoodSunlitHex)
  const colLogShade = new THREE.Color(palette.driftwoodSubmergedShadeHex)
  const colRockWarm = new THREE.Color(palette.mossyBoulderStoneHex)
  const colRockLight = new THREE.Color(palette.mossyBoulderWarmHex)
  const colMossCap = new THREE.Color(palette.mossyBoulderCapHex)
  const colSubmergedStone = new THREE.Color(palette.clearAquaPebbleHex)
  const colFernMid = new THREE.Color(palette.bankFernChartreuseHex)
  const colFernTip = new THREE.Color(palette.bankFernTipHex)
  const colFernBase = new THREE.Color(palette.bankFernShadeHex)
  const colTmp = new THREE.Color()
  const matTmp = new THREE.Matrix4()
  const quatTmp = new THREE.Quaternion()
  const eulerTmp = new THREE.Euler()
  const posTmp = new THREE.Vector3()
  const scaleTmp = new THREE.Vector3()

  for (let pIdx = 0; pIdx < ponds.length; pIdx++) {
    const pond = ponds[pIdx]
    const seedPhase = pIdx * 1.91 + 0.73
    const cosY = Math.cos(pond.yawRad)
    const sinY = Math.sin(pond.yawRad)
    const rx = Math.max(1.2, pond.radiusXZ[0])
    const rz = Math.max(1.2, pond.radiusXZ[1])

    // 1. Weathered Submerged Driftwood Logs (Ref 8!)
    for (let lIdx = 0; lIdx < pond.driftwoodLogs.length; lIdx++) {
      const log = pond.driftwoodLogs[lIdx]
      const lx = log.localOffsetXZ[0]
      const lz = log.localOffsetXZ[1]
      const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
      const wz = pond.centerXZ[1] - lx * sinY + lz * cosY
      const bedY = samplePondBedFloorY(pond, wx, wz, seedPhase)

      const trunkGeo = new THREE.CylinderGeometry(
        log.radiusM * 0.76,
        log.radiusM * 1.06,
        log.lengthM,
        9,
        4,
        false
      )
      trunkGeo.rotateZ(Math.PI * 0.5)
      const nonIdx = trunkGeo.toNonIndexed()
      trunkGeo.dispose()
      const pAttr = nonIdx.attributes.position
      const nAttr = nonIdx.attributes.normal
      const cArr = new Float32Array(pAttr.count * 3)
      for (let vi = 0; vi < pAttr.count; vi++) {
        const px = pAttr.getX(vi)
        const py = pAttr.getY(vi)
        const pz = pAttr.getZ(vi)
        // Organic driftwood crook & bark flutes
        const crook = Math.sin((px / Math.max(0.5, log.lengthM)) * Math.PI) * log.radiusM * 0.42
        pAttr.setZ(vi, pz + crook)
        const ny = nAttr.getY(vi)
        if (ny > 0.25) {
          colTmp.copy(colLogBase).lerp(colLogSun, clamp01((ny - 0.25) * 1.25))
        } else {
          colTmp.copy(colLogBase).lerp(colLogShade, clamp01((-ny + 0.15) * 0.85))
        }
        if (py > log.radiusM * 0.55 && hash11(vi * 0.37 + pIdx * 7.1 + lIdx) > 0.62) {
          colTmp.lerp(colMossCap, 0.32)
        }
        cArr[vi * 3] = colTmp.r
        cArr[vi * 3 + 1] = colTmp.g
        cArr[vi * 3 + 2] = colTmp.b
      }
      nonIdx.setAttribute('color', new THREE.BufferAttribute(cArr, 3))
      nonIdx.computeVertexNormals()

      eulerTmp.set(0.0, pond.yawRad + log.yawRad, log.tiltRad, 'YXZ')
      quatTmp.setFromEuler(eulerTmp)
      posTmp.set(wx, bedY + log.radiusM * 0.72, wz)
      scaleTmp.set(1, 1, 1)
      matTmp.compose(posTmp, quatTmp, scaleTmp)
      nonIdx.applyMatrix4(matTmp)
      parts.push(nonIdx)

      // Broken weathered branch stub jutting off the driftwood trunk
      const stubGeo = paintGeometryColor(
        new THREE.CylinderGeometry(log.radiusM * 0.22, log.radiusM * 0.42, log.lengthM * 0.28, 6),
        colLogSun
      )
      stubGeo.rotateZ(0.75)
      stubGeo.rotateY(0.45)
      posTmp.set(
        wx + Math.cos(pond.yawRad + log.yawRad) * log.lengthM * 0.18,
        bedY + log.radiusM * 1.15,
        wz - Math.sin(pond.yawRad + log.yawRad) * log.lengthM * 0.18
      )
      quatTmp.identity()
      matTmp.compose(posTmp, quatTmp, scaleTmp)
      stubGeo.applyMatrix4(matTmp)
      parts.push(stubGeo)
    }

    // 2. Asymmetric Nested Mossy Karst Ledges & Outcrops (breaks circular polyhedron ring!)
    const boulderCount = pond.mossyBoulderCount
    const clusterCount = pond.isCoveShoal ? 3 : Math.max(3, Math.min(5, Math.round(boulderCount / 3)))
    // Asymmetric cluster angles — on Hào Nam cove shoals, group ledges along the shoreward arc
    // leaving open sandy/emerald coves between outcrops instead of a uniform perimeter bead ring
    const clusterAngles: number[] = []
    for (let c = 0; c < clusterCount; c++) {
      if (pond.isCoveShoal) {
        const arcSpan = Math.PI * 1.15
        const t = clusterCount > 1 ? c / (clusterCount - 1) - 0.5 : 0
        const jitter = (hash11(pIdx * 19.3 + c * 7.1) - 0.5) * 0.24
        clusterAngles.push(pond.celShadowAngleRad + t * arcSpan + jitter)
      } else {
        const base = (c / clusterCount) * Math.PI * 2.0 + hash11(pIdx * 23.7 + c * 9.1) * 0.65
        clusterAngles.push(base)
      }
    }

    for (let bIdx = 0; bIdx < boulderCount; bIdx++) {
      const cIdx = bIdx % clusterAngles.length
      const subIdx = Math.floor(bIdx / clusterAngles.length)
      const anchorTheta = clusterAngles[cIdx]
      // Nest subsidiary ledge slabs asymmetrically beside each primary karst anchor
      const angularSpread =
        subIdx === 0
          ? 0.0
          : (subIdx % 2 === 1 ? 1 : -1) *
            (0.14 + Math.floor((subIdx + 1) / 2) * 0.13 + hash11(pIdx * 31.7 + bIdx * 5.3) * 0.09)
      const theta = anchorTheta + angularSpread

      // Leave clean opening along the weir crest when weir is enabled
      if (pond.weir.enabled) {
        const dAng = Math.atan2(
          Math.sin(theta - pond.weir.upstreamAngleRad),
          Math.cos(theta - pond.weir.upstreamAngleRad)
        )
        if (Math.abs(dAng) < pond.weir.arcSpanRad * 0.48) continue
      }

      const contour = samplePondContourRadius(theta, pond.shapeLobeAmp, seedPhase)
      // Stagger radial depth: main back ledge sits on bank, lower nested shelf steps into shallow water
      const radialOffset =
        subIdx === 0
          ? 1.02 + hash11(pIdx * 17.3 + bIdx * 11.9) * 0.14
          : 0.84 + hash11(pIdx * 17.3 + bIdx * 11.9) * 0.28
      const lx = Math.cos(theta) * rx * contour * radialOffset
      const lz = Math.sin(theta) * rz * contour * radialOffset
      const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
      const wz = pond.centerXZ[1] - lx * sinY + lz * cosY

      const tierScale = subIdx === 0 ? 1.12 : subIdx === 1 ? 0.78 : 0.56
      const bRad = (0.38 + hash11(pIdx * 43.1 + bIdx * 7.7) * 0.42) * tierScale
      const nonIdx = createSteppedKarstLedgeGeo(
        bRad,
        pIdx * 101 + bIdx * 17 + cIdx * 7,
        colRockWarm,
        colRockLight,
        colMossCap
      )

      eulerTmp.set(
        (hash11(bIdx * 3.1 + pIdx) - 0.5) * 0.16,
        theta + hash11(bIdx * 9.2) * 1.9,
        (hash11(bIdx * 5.7) - 0.5) * 0.16
      )
      quatTmp.setFromEuler(eulerTmp)
      const tierYOffset = subIdx === 0 ? 0.1 : subIdx === 1 ? -0.02 : -0.1
      const baseRockY = pond.waterSurfaceY + tierYOffset + hash11(bIdx * 13.7 + pIdx) * 0.14
      posTmp.set(wx, baseRockY, wz)
      scaleTmp.set(
        1.35 + hash11(bIdx * 2.3) * 0.55,
        (subIdx === 0 ? 0.58 : 0.42) + hash11(bIdx * 4.1) * 0.22,
        0.92 + hash11(bIdx * 6.7) * 0.45
      )
      matTmp.compose(posTmp, quatTmp, scaleTmp)
      nonIdx.applyMatrix4(matTmp)
      nonIdx.computeVertexNormals()
      parts.push(nonIdx)
    }

    // 2b. Submerged Sunlit Aqua River Pebbles on the Basin Floor (Ref 8!)
    const pebbleCount = 9
    for (let k = 0; k < pebbleCount; k++) {
      const theta = k * 2.39996 + seedPhase
      const rFrac = 0.24 + 0.58 * hash11(pIdx * 29.1 + k * 8.3)
      const lx = Math.cos(theta) * rx * rFrac
      const lz = Math.sin(theta) * rz * rFrac
      const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
      const wz = pond.centerXZ[1] - lx * sinY + lz * cosY
      const bedY = samplePondBedFloorY(pond, wx, wz, seedPhase)
      const pebRad = 0.16 + 0.22 * hash11(pIdx * 19.7 + k * 4.9)
      const pebGeo = paintGeometryColor(
        new THREE.IcosahedronGeometry(pebRad, 1),
        colTmp.copy(colSubmergedStone).lerp(colLogSun, hash11(k * 7.1 + pIdx) * 0.35)
      )
      posTmp.set(wx, bedY + pebRad * 0.26, wz)
      eulerTmp.set(0, theta, 0)
      quatTmp.setFromEuler(eulerTmp)
      scaleTmp.set(1.25, 0.44, 0.98)
      matTmp.compose(posTmp, quatTmp, scaleTmp)
      pebGeo.applyMatrix4(matTmp)
      pebGeo.computeVertexNormals()
      parts.push(pebGeo)
    }

    // 3. Overhanging Bright-Chartreuse Bank Ferns & Broadleaf Sprigs (Ref 8 & Ref 9!)
    const fernCount = pond.bankFernTuftCount
    for (let fIdx = 0; fIdx < fernCount; fIdx++) {
      const frac = fIdx / Math.max(1, fernCount)
      const theta = frac * Math.PI * 2.0 + 0.19 + hash11(pIdx * 53.3 + fIdx * 6.1) * 0.28
      if (pond.isCoveShoal && Math.cos(theta - pond.celShadowAngleRad) < -0.1) continue

      const contour = samplePondContourRadius(theta, pond.shapeLobeAmp, seedPhase)
      const uFern = 1.02 + hash11(pIdx * 11.1 + fIdx * 9.7) * 0.14
      const lx = Math.cos(theta) * rx * contour * uFern
      const lz = Math.sin(theta) * rz * contour * uFern
      const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
      const wz = pond.centerXZ[1] - lx * sinY + lz * cosY
      const wy = pond.waterSurfaceY + 0.12 + hash11(fIdx * 14.3 + pIdx) * 0.18

      // 5 arched fronds per fern rosette, leaning gracefully inward over the crystal water
      const inwardYaw = Math.atan2(-wx + pond.centerXZ[0], -wz + pond.centerXZ[1])
      const frondsPerCluster = 5
      for (let fr = 0; fr < frondsPerCluster; fr++) {
        const spread = ((fr / (frondsPerCluster - 1)) - 0.5) * 1.35
        const frondLen = 0.62 + hash11(fIdx * 7.3 + fr * 3.9) * 0.38
        const frondW = 0.14 + hash11(fIdx * 2.9 + fr) * 0.06

        const segs = 4
        const fPos = new Float32Array((segs + 1) * 2 * 3)
        const fCol = new Float32Array((segs + 1) * 2 * 3)
        const fIdxArr: number[] = []
        for (let s = 0; s <= segs; s++) {
          const t = s / segs
          const widthScale = Math.sin(Math.min(1.0, t * 0.88 + 0.12) * Math.PI) * (1.0 - t * 0.35)
          const hw = frondW * widthScale
          const fz = t * frondLen
          const fy = Math.sin(t * Math.PI * 0.78) * 0.22 - t * t * 0.19
          colTmp.copy(colFernBase).lerp(colFernMid, scalarSmoothstep(0.0, 0.55, t))
          colTmp.lerp(colFernTip, scalarSmoothstep(0.45, 1.0, t) * 0.72)

          for (let side = 0; side < 2; side++) {
            const vi = s * 2 + side
            fPos[vi * 3] = (side === 0 ? -1 : 1) * hw
            fPos[vi * 3 + 1] = fy
            fPos[vi * 3 + 2] = fz
            fCol[vi * 3] = colTmp.r
            fCol[vi * 3 + 1] = colTmp.g
            fCol[vi * 3 + 2] = colTmp.b
          }
          if (s < segs) {
            const b = s * 2
            fIdxArr.push(b, b + 1, b + 3)
            fIdxArr.push(b, b + 3, b + 2)
          }
        }
        const fg = new THREE.BufferGeometry()
        fg.setAttribute('position', new THREE.BufferAttribute(fPos, 3))
        fg.setAttribute('color', new THREE.BufferAttribute(fCol, 3))
        fg.setIndex(fIdxArr)
        const nonIdxFrond = fg.toNonIndexed()
        fg.dispose()
        eulerTmp.set(0, inwardYaw + spread, (spread * 0.18))
        quatTmp.setFromEuler(eulerTmp)
        posTmp.set(wx, wy, wz)
        scaleTmp.set(1, 1, 1)
        matTmp.compose(posTmp, quatTmp, scaleTmp)
        nonIdxFrond.applyMatrix4(matTmp)
        nonIdxFrond.computeVertexNormals()
        parts.push(nonIdxFrond)
      }
    }
  }

  for (let i = 0; i < parts.length; i++) {
    const g = parts[i]
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'color') {
        g.deleteAttribute(k)
      }
    }
  }

  const merged = mergeGeometries(parts, false)
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose()
  }
  if (!merged) {
    return new THREE.BufferGeometry()
  }
  merged.computeBoundingSphere()
  return merged
}

/**
 * Builds the stepped dark-indigo waterfall weir sheets (`#153758`) + animated beaded white foam
 * lace (`#ffffff`) + white shoreline foam rim ribbons (`#ffffff`) matching Ref 8.
 */
function buildSteppedWeirAndFoamMesh(
  ponds: ReadonlyArray<VividPondZoneSpec>,
  palette: GhibliVividPondsPalette,
  sharedUniforms: GhibliShaderUniforms
): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []

  for (let pIdx = 0; pIdx < ponds.length; pIdx++) {
    const pond = ponds[pIdx]
    const seedPhase = pIdx * 1.91 + 0.73
    const cosY = Math.cos(pond.yawRad)
    const sinY = Math.sin(pond.yawRad)
    const rx = Math.max(1.2, pond.radiusXZ[0])
    const rz = Math.max(1.2, pond.radiusXZ[1])

    // A. Stepped Dark-Indigo Waterfall Weir Curtain + Plunge Foam Toe (Ref 8!)
    if (pond.weir.enabled && pond.weir.crestRiseM > 0.05) {
      const arcSegs = 28
      const vSegs = 8
      const stride = arcSegs + 1
      const vCount = (vSegs + 1) * stride
      const pos = new Float32Array(vCount * 3)
      const uvs = new Float32Array(vCount * 2)
      const meta = new Float32Array(vCount * 2) // [mode: 0=weirSheet, seed]
      const idx: number[] = []

      for (let iv = 0; iv <= vSegs; iv++) {
        const v = iv / vSegs // 0 = upper weir crest, 1 = plunge pool toe with white foam lace
        for (let iu = 0; iu <= arcSegs; iu++) {
          const u = iu / arcSegs
          const theta =
            pond.weir.upstreamAngleRad + (u - 0.5) * pond.weir.arcSpanRad
          const contour = samplePondContourRadius(theta, pond.shapeLobeAmp, seedPhase)
          const radScale = 1.06 - v * 0.20 + Math.sin(u * Math.PI) * 0.04
          const lx = Math.cos(theta) * rx * contour * radScale
          const lz = Math.sin(theta) * rz * contour * radScale
          const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
          const wz = pond.centerXZ[1] - lx * sinY + lz * cosY
          // Curved convex waterfall nappe profile descending smoothly into waterSurfaceY
          const dropCurve = 1.0 - Math.pow(v, 1.45)
          const wy = pond.waterSurfaceY + 0.015 + pond.weir.crestRiseM * dropCurve

          const k = iv * stride + iu
          pos[k * 3] = wx
          pos[k * 3 + 1] = wy
          pos[k * 3 + 2] = wz
          uvs[k * 2] = u
          uvs[k * 2 + 1] = v
          meta[k * 2] = 0.0
          meta[k * 2 + 1] = pIdx * 3.7
        }
      }
      for (let iv = 0; iv < vSegs; iv++) {
        for (let iu = 0; iu < arcSegs; iu++) {
          const a = iv * stride + iu
          const b = a + 1
          const c = (iv + 1) * stride + iu
          const d = c + 1
          idx.push(a, b, d)
          idx.push(a, d, c)
        }
      }
      const wg = new THREE.BufferGeometry()
      wg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      wg.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
      wg.setAttribute('aWeirMeta', new THREE.BufferAttribute(meta, 2))
      wg.setIndex(idx)
      const nonIdx = wg.toNonIndexed()
      wg.dispose()
      nonIdx.computeVertexNormals()
      parts.push(nonIdx)
    }

    // B. Thin Pure-White Gouache Shoreline Foam Ribbon along the Sandy Bank (Ref 8!)
    if (pond.shorelineFoamArc > 0.05 && !pond.isCoveShoal) {
      const shoreSegs = 32
      const spanRad = Math.PI * 2.0 * Math.min(0.92, pond.shorelineFoamArc)
      const startAng = pond.celShadowAngleRad + Math.PI - spanRad * 0.5
      const pos = new Float32Array((shoreSegs + 1) * 2 * 3)
      const uvs = new Float32Array((shoreSegs + 1) * 2 * 2)
      const meta = new Float32Array((shoreSegs + 1) * 2 * 2) // [mode: 1=shoreFoam, seed]
      const idx: number[] = []

      for (let i = 0; i <= shoreSegs; i++) {
        const u = i / shoreSegs
        const theta = startAng + u * spanRad
        const contour = samplePondContourRadius(theta, pond.shapeLobeAmp, seedPhase)
        for (let side = 0; side < 2; side++) {
          const rBand = side === 0 ? 0.945 : 1.005
          const lx = Math.cos(theta) * rx * contour * rBand
          const lz = Math.sin(theta) * rz * contour * rBand
          const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
          const wz = pond.centerXZ[1] - lx * sinY + lz * cosY
          const k = i * 2 + side
          pos[k * 3] = wx
          pos[k * 3 + 1] = pond.waterSurfaceY + 0.014
          pos[k * 3 + 2] = wz
          uvs[k * 2] = u
          uvs[k * 2 + 1] = side
          meta[k * 2] = 1.0
          meta[k * 2 + 1] = pIdx * 5.1
        }
        if (i < shoreSegs) {
          const b = i * 2
          idx.push(b, b + 1, b + 3)
          idx.push(b, b + 3, b + 2)
        }
      }
      const sg = new THREE.BufferGeometry()
      sg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      sg.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
      sg.setAttribute('aWeirMeta', new THREE.BufferAttribute(meta, 2))
      sg.setIndex(idx)
      const nonIdx = sg.toNonIndexed()
      sg.dispose()
      nonIdx.computeVertexNormals()
      parts.push(nonIdx)
    }
  }

  const merged =
    parts.length > 0 ? (mergeGeometries(parts, false) ?? new THREE.BufferGeometry()) : new THREE.BufferGeometry()
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose()
  }

  const uniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColWeirIndigo: { value: new THREE.Color(palette.weirCurtainIndigoHex) },
    uColWeirStreak: { value: new THREE.Color(palette.weirStreakAquaHex) },
    uColFoamWhite: { value: new THREE.Color(palette.weirFoamLaceHex) },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  const mat = new THREE.ShaderMaterial({
    name: 'NaHangGhibliSteppedWeirAndFoamLace',
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      attribute vec2 aWeirMeta;
      varying vec2 vUv;
      varying vec2 vMeta;
      void main() {
        vUv = uv;
        vMeta = aWeirMeta;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPondTime;
      uniform float uDayFactor;
      uniform vec3 uColWeirIndigo;
      uniform vec3 uColWeirStreak;
      uniform vec3 uColFoamWhite;
      varying vec2 vUv;
      varying vec2 vMeta;
      void main() {
        float dayLight = mix(0.28, 1.0, clamp(uDayFactor, 0.0, 1.0));
        if (vMeta.x > 0.5) {
          // Thin crisp pure-white shoreline foam ribbon along sandy bank (Ref 8)
          float endTaper = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
          float wobble = 0.5 + 0.5 * sin(vUv.x * 46.0 + uPondTime * 2.1 + vMeta.y);
          float band = smoothstep(0.18 * wobble, 0.52, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
          float alpha = clamp(band * endTaper * 0.92, 0.0, 1.0);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(uColFoamWhite * dayLight, alpha);
        } else {
          // Deep indigo waterfall weir curtain + scrolling velocity streaks + beaded white foam lace!
          float endFade = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
          float streakA = sin(vUv.x * 58.0 + vMeta.y) * 0.5 + 0.5;
          float streakScroll = sin(vUv.y * 18.0 - uPondTime * 6.5 + streakA * 6.28) * 0.5 + 0.5;
          float streakMask = smoothstep(0.76, 0.96, streakA * 0.68 + streakScroll * 0.32) * (1.0 - vUv.y * 0.35);

          // Scalloped beaded white foam lace at weir crest (v ~ 0) and plunge toe (v -> 1)!
          float beadWave = abs(sin(vUv.x * 34.0 + sin(uPondTime * 2.8 + vUv.x * 9.0) * 0.45));
          float toeLace = smoothstep(0.74 - beadWave * 0.14, 0.84 - beadWave * 0.08, vUv.y);
          float crestLip = smoothstep(0.14 + beadWave * 0.06, 0.02, vUv.y) * 0.78;
          float foamMask = clamp(max(toeLace, crestLip), 0.0, 1.0);

          vec3 curtainCol = mix(uColWeirIndigo, uColWeirStreak, streakMask * 0.62);
          vec3 finalCol = mix(curtainCol, uColFoamWhite, foamMask) * dayLight;
          float alpha = clamp((0.88 + 0.12 * foamMask) * endFade, 0.0, 1.0);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(finalCol, alpha);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })

  const mesh = new THREE.Mesh(merged, mat)
  mesh.name = 'NaHangSteppedWeirAndFoamMesh'
  mesh.renderOrder = 6
  mesh.frustumCulled = false
  return mesh
}

/**
 * Builds a 3-blade underwater ribbon eelgrass cluster geometry (`v = 0` locked root -> `v = 1` swaying tip).
 */
function createUnderwaterEelgrassClusterGeometry(palette: GhibliVividPondsPalette): THREE.BufferGeometry {
  const blades = 3
  const segs = 6
  const parts: THREE.BufferGeometry[] = []
  const colBase = new THREE.Color(palette.eelgrassRibbonHex)
  const colTip = new THREE.Color(palette.eelgrassTipHex)
  const colTmp = new THREE.Color()

  for (let b = 0; b < blades; b++) {
    const pos = new Float32Array((segs + 1) * 2 * 3)
    const col = new Float32Array((segs + 1) * 2 * 3)
    const uvs = new Float32Array((segs + 1) * 2 * 2)
    const idx: number[] = []
    const offX = (b - 1) * 0.085
    const offZ = (b === 1 ? -0.05 : 0.04)
    const len = 0.68 + b * 0.11
    const baseW = 0.036

    for (let s = 0; s <= segs; s++) {
      const v = s / segs
      const hw = baseW * (1.0 - v * 0.78)
      // Graceful downstream ribbon drape along +Z, lifting gently off the sandy floor
      const py = 0.03 + Math.sin(v * Math.PI * 0.65) * 0.12
      const pz = offZ + v * len
      colTmp.copy(colBase).lerp(colTip, v * 0.85)
      for (let side = 0; side < 2; side++) {
        const k = s * 2 + side
        pos[k * 3] = offX + (side === 0 ? -hw : hw)
        pos[k * 3 + 1] = py
        pos[k * 3 + 2] = pz
        col[k * 3] = colTmp.r
        col[k * 3 + 1] = colTmp.g
        col[k * 3 + 2] = colTmp.b
        uvs[k * 2] = side
        uvs[k * 2 + 1] = v
      }
      if (s < segs) {
        const k0 = s * 2
        idx.push(k0, k0 + 1, k0 + 3)
        idx.push(k0, k0 + 3, k0 + 2)
      }
    }
    const bg = new THREE.BufferGeometry()
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    bg.setAttribute('color', new THREE.BufferAttribute(col, 3))
    bg.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    bg.setIndex(idx)
    const nonIdx = bg.toNonIndexed()
    bg.dispose()
    nonIdx.computeVertexNormals()
    parts.push(nonIdx)
  }

  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (let i = 0; i < parts.length; i++) parts[i].dispose()
  return merged
}

/**
 * Builds a delicate 3-arm Y-branched gouache surface caustic ribbon stroke (Ref 9!).
 */
function createYCausticRibbonGeometry(): THREE.BufferGeometry {
  // 3 tapered arms meeting at the center junction (0, 0, 0) at 0°, +118°, -122°
  const armAngles = [0.0, 2.06, -2.13]
  const armLengths = [0.46, 0.38, 0.34]
  const segs = 5
  const parts: THREE.BufferGeometry[] = []

  for (let a = 0; a < 3; a++) {
    const ang = armAngles[a]
    const len = armLengths[a]
    const cosA = Math.cos(ang)
    const sinA = Math.sin(ang)
    const pos = new Float32Array((segs + 1) * 2 * 3)
    const uvs = new Float32Array((segs + 1) * 2 * 2)
    const idx: number[] = []

    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      const dist = t * len
      const curveBend = Math.sin(t * Math.PI) * 0.045 * (a === 1 ? 1 : -1)
      const halfW = 0.018 * (1.0 - t * 0.88)
      const cx = cosA * dist - sinA * curveBend
      const cz = sinA * dist + cosA * curveBend

      for (let side = 0; side < 2; side++) {
        const perp = (side === 0 ? -1 : 1) * halfW
        const k = s * 2 + side
        pos[k * 3] = cx - sinA * perp
        pos[k * 3 + 1] = 0.0
        pos[k * 3 + 2] = cz + cosA * perp
        uvs[k * 2] = side
        uvs[k * 2 + 1] = t
      }
      if (s < segs) {
        const k0 = s * 2
        idx.push(k0, k0 + 1, k0 + 3)
        idx.push(k0, k0 + 3, k0 + 2)
      }
    }

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    g.setIndex(idx)
    const nonIdx = g.toNonIndexed()
    g.dispose()
    nonIdx.computeVertexNormals()
    parts.push(nonIdx)
  }

  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (let i = 0; i < parts.length; i++) parts[i].dispose()
  return merged
}

/**
 * Builds the high-segment sculpted Studio Ghibli Koi / Mountain Stream Fish geometry:
 *  - Local `+Z` (`+0.50`) = snout tip (`uv.x = 0.0`)
 *  - Local `-Z` (`-0.50`) = caudal fan-tail tip (`uv.x = 1.0`)
 *  - `uv.y`: `0.0` on main body, `1.0` at pectoral/tail fin tips for graceful fin flutter!
 *  - When `flatShadow = true`, collapses Y thickness to a crisp flat pond-bed silhouette.
 */
function createArticulatedKoiGeometry(flatShadow: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const axialSegs = 14
  const radialSegs = 10
  const yFlatten = flatShadow ? 0.03 : 1.0

  // 1. Plump Fusiform Tapered Koi Body (14 stations from snout z=+0.34 to peduncle z=-0.26)
  const stride = radialSegs + 1
  const bodyPos = new Float32Array((axialSegs + 1) * stride * 3)
  const bodyUv = new Float32Array((axialSegs + 1) * stride * 2)
  const bodyIdx: number[] = []

  for (let ia = 0; ia <= axialSegs; ia++) {
    const sBody = ia / axialSegs // 0 = snout (+0.34), 1 = peduncle (-0.26)
    const z = 0.34 - sBody * 0.60
    const sSpine = clamp01((0.34 - z) / 0.84) // 0 = snout, 1 = tail tip (-0.50)

    // Authentic plump top-down Koi width profile (full shoulders around sBody = 0.28, slender peduncle)
    let halfW: number
    if (sBody < 0.28) {
      halfW = 0.022 + 0.108 * Math.sin((sBody / 0.28) * Math.PI * 0.5)
    } else {
      const tailT = (sBody - 0.28) / 0.72
      halfW = 0.130 * Math.pow(1.0 - tailT, 1.32) + 0.018 * (1.0 - tailT)
    }
    const halfH = halfW * 0.86 * yFlatten

    for (let ir = 0; ir <= radialSegs; ir++) {
      const ang = (ir / radialSegs) * Math.PI * 2.0
      const k = ia * stride + ir
      bodyPos[k * 3] = Math.sin(ang) * halfW
      bodyPos[k * 3 + 1] = Math.cos(ang) * halfH
      bodyPos[k * 3 + 2] = z
      bodyUv[k * 2] = sSpine
      bodyUv[k * 2 + 1] = 0.0
    }
  }
  for (let ia = 0; ia < axialSegs; ia++) {
    for (let ir = 0; ir < radialSegs; ir++) {
      const a = ia * stride + ir
      const b = a + 1
      const c = (ia + 1) * stride + ir
      const d = c + 1
      bodyIdx.push(a, d, b)
      bodyIdx.push(a, c, d)
    }
  }
  const bodyGeo = new THREE.BufferGeometry()
  bodyGeo.setAttribute('position', new THREE.BufferAttribute(bodyPos, 3))
  bodyGeo.setAttribute('uv', new THREE.BufferAttribute(bodyUv, 2))
  bodyGeo.setIndex(bodyIdx)
  const nonIdxBody = bodyGeo.toNonIndexed()
  bodyGeo.dispose()
  nonIdxBody.computeVertexNormals()
  parts.push(nonIdxBody)

  // 2. Wide Fluttering Fan-Shaped Pectoral Fins (Left & Right — signature top-down Koi silhouette in Ref 9!)
  for (const side of [-1, 1]) {
    const finPos = new Float32Array([
      side * 0.095, -0.02 * yFlatten, 0.16,
      side * 0.245, -0.025 * yFlatten, 0.09,
      side * 0.225, -0.025 * yFlatten, -0.03,
      side * 0.085, -0.02 * yFlatten, 0.03,
    ])
    const finUv = new Float32Array([
      0.22, 0.15,
      0.30, 1.0,
      0.42, 1.0,
      0.36, 0.15,
    ])
    const fg = new THREE.BufferGeometry()
    fg.setAttribute('position', new THREE.BufferAttribute(finPos, 3))
    fg.setAttribute('uv', new THREE.BufferAttribute(finUv, 2))
    fg.setIndex(side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2])
    const nonIdx = fg.toNonIndexed()
    fg.dispose()
    nonIdx.computeVertexNormals()
    parts.push(nonIdx)
  }

  // 3. Smaller Ventral Pelvic Fins
  for (const side of [-1, 1]) {
    const vPos = new Float32Array([
      side * 0.065, -0.025 * yFlatten, -0.04,
      side * 0.145, -0.03 * yFlatten, -0.11,
      side * 0.050, -0.025 * yFlatten, -0.14,
    ])
    const vUv = new Float32Array([0.45, 0.2, 0.54, 0.9, 0.56, 0.2])
    const vg = new THREE.BufferGeometry()
    vg.setAttribute('position', new THREE.BufferAttribute(vPos, 3))
    vg.setAttribute('uv', new THREE.BufferAttribute(vUv, 2))
    vg.setIndex(side > 0 ? [0, 1, 2] : [0, 2, 1])
    const nonIdx = vg.toNonIndexed()
    vg.dispose()
    nonIdx.computeVertexNormals()
    parts.push(nonIdx)
  }

  // 4. Graceful Bilobed Flowing Caudal Fan-Tail (z = -0.24 -> -0.50, sweeping wide in top-down view!)
  const tailSegs = 5
  const tPos = new Float32Array((tailSegs + 1) * 3 * 3)
  const tUv = new Float32Array((tailSegs + 1) * 3 * 2)
  const tIdx: number[] = []
  for (let s = 0; s <= tailSegs; s++) {
    const t = s / tailSegs
    const z = -0.24 - t * 0.26
    const sSpine = clamp01((0.34 - z) / 0.84)
    const flareW = 0.024 + Math.sin(t * Math.PI * 0.72) * 0.155
    const centerNotchZ = z + (t > 0.55 ? (t - 0.55) * 0.11 : 0.0)
    const liftY = Math.sin(t * Math.PI * 0.5) * 0.032 * yFlatten

    const row = s * 3
    // Left lobe
    tPos[row * 3] = -flareW
    tPos[row * 3 + 1] = liftY
    tPos[row * 3 + 2] = z
    tUv[row * 2] = sSpine
    tUv[row * 2 + 1] = 0.65 + 0.35 * t
    // Center fork
    tPos[(row + 1) * 3] = 0.0
    tPos[(row + 1) * 3 + 1] = liftY * 0.4
    tPos[(row + 1) * 3 + 2] = centerNotchZ
    tUv[(row + 1) * 2] = sSpine
    tUv[(row + 1) * 2 + 1] = 0.55 + 0.35 * t
    // Right lobe
    tPos[(row + 2) * 3] = flareW
    tPos[(row + 2) * 3 + 1] = liftY
    tPos[(row + 2) * 3 + 2] = z
    tUv[(row + 2) * 2] = sSpine
    tUv[(row + 2) * 2 + 1] = 0.65 + 0.35 * t

    if (s < tailSegs) {
      const r0 = s * 3
      const r1 = (s + 1) * 3
      tIdx.push(r0, r0 + 1, r1 + 1)
      tIdx.push(r0, r1 + 1, r1)
      tIdx.push(r0 + 1, r0 + 2, r1 + 2)
      tIdx.push(r0 + 1, r1 + 2, r1 + 1)
    }
  }
  const tg = new THREE.BufferGeometry()
  tg.setAttribute('position', new THREE.BufferAttribute(tPos, 3))
  tg.setAttribute('uv', new THREE.BufferAttribute(tUv, 2))
  tg.setIndex(tIdx)
  const nonIdxTail = tg.toNonIndexed()
  tg.dispose()
  nonIdxTail.computeVertexNormals()
  parts.push(nonIdxTail)

  // 5. Dorsal Ridge Fin (when 3D fish)
  if (!flatShadow) {
    const dPos = new Float32Array([
      0.0, 0.085, 0.09,
      0.0, 0.145, 0.01,
      0.0, 0.125, -0.15,
      0.0, 0.055, -0.18,
    ])
    const dUv = new Float32Array([0.30, 0.3, 0.40, 0.85, 0.58, 0.85, 0.62, 0.3])
    const dg = new THREE.BufferGeometry()
    dg.setAttribute('position', new THREE.BufferAttribute(dPos, 3))
    dg.setAttribute('uv', new THREE.BufferAttribute(dUv, 2))
    dg.setIndex([0, 1, 2, 0, 2, 3])
    const nonIdxDorsal = dg.toNonIndexed()
    dg.dispose()
    nonIdxDorsal.computeVertexNormals()
    parts.push(nonIdxDorsal)
  }

  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (let i = 0; i < parts.length; i++) parts[i].dispose()
  merged.computeBoundingSphere()
  return merged
}

interface FishRuntimeSlot {
  pondIndex: number
  pond: VividPondZoneSpec
  pondSeedPhase: number
  fishIndexInPond: number
  orbitPhase0: number
  orbitSpeedRadS: number
  lobeHarmonicPhase: number
  radiusFracA: number
  radiusFracB: number
  directionSign: number
  submergeDepthM: number
  bodyLengthM: number
  swimPhase: number
  waveFreq: number
  lastFishX: number
  lastFishY: number
  lastFishZ: number
  lastYawRad: number
  lastShadowX: number
  lastShadowY: number
  lastShadowZ: number
}

function speciesToShaderCode(species: VividFishSpecies, idx: number): number {
  if (species === 'dappled_stream_fish') return 2.0
  if (species === 'kohaku_gold_koi') return idx % 3 === 1 ? 1.0 : 0.0
  return idx % 5 === 3 ? 1.0 : 0.0
}

/**
 * Evaluates a fish's smooth C^2 lazy-loop / figure-8 position & analytical tangent heading
 * inside its crystal-clear pond basin (zero heap allocations).
 */
function evaluateFishOrbitPose(
  slot: FishRuntimeSlot,
  timeSec: number,
  outPos: THREE.Vector3
): { yawRad: number; bankRollRad: number } {
  const pond = slot.pond
  const u = slot.orbitPhase0 + timeSec * slot.orbitSpeedRadS * slot.directionSign
  const rx = Math.max(1.2, pond.radiusXZ[0]) * slot.radiusFracA
  const rz = Math.max(1.2, pond.radiusXZ[1]) * slot.radiusFracB

  // Smooth C^infinity Lissajous / lazy figure-8 curve + exact analytical velocity derivative
  const p1 = slot.lobeHarmonicPhase
  const lx = rx * (0.76 * Math.sin(u) + 0.22 * Math.sin(2.0 * u + p1))
  const lz = rz * (0.74 * Math.cos(u) + 0.24 * Math.sin(2.0 * u - p1 * 0.7))

  const dlxDu =
    rx * (0.76 * Math.cos(u) + 0.44 * Math.cos(2.0 * u + p1)) * slot.directionSign
  const dlzDu =
    rz * (-0.74 * Math.sin(u) + 0.48 * Math.cos(2.0 * u - p1 * 0.7)) * slot.directionSign

  const cosY = Math.cos(pond.yawRad)
  const sinY = Math.sin(pond.yawRad)
  const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
  const wz = pond.centerXZ[1] - lx * sinY + lz * cosY
  const vx = dlxDu * cosY + dlzDu * sinY
  const vz = -dlxDu * sinY + dlzDu * cosY

  const bedY = samplePondBedFloorY(pond, wx, wz, slot.pondSeedPhase)
  const gentleBob = Math.sin(timeSec * 1.35 + slot.swimPhase) * 0.018
  const targetY = pond.waterSurfaceY - slot.submergeDepthM + gentleBob
  // Guarantee fish stays cleanly below waterSurfaceY and strictly above bedY!
  const wy = Math.min(pond.waterSurfaceY - 0.09, Math.max(bedY + 0.16, targetY))

  outPos.set(wx, wy, wz)
  const yawRad = Math.atan2(vx, vz)
  const bankRollRad = Math.sin(2.0 * u + p1) * 0.08 * slot.directionSign
  return { yawRad, bankRollRad }
}

// =============================================================================
// Slackwater Shoals, Kelp/Reeds, Lily/Lotus, Rays, Otters & Moored Sampan Anglers
// =============================================================================

interface WetSampleSpot {
  x: number
  z: number
  bedY: number
  depth: number
}

interface ShoalWetBuckets {
  shoal: SlackwaterShoalSpec
  wetCenterX: number
  wetCenterZ: number
  carpLoopRadiusM: number
  shallowSpots: WetSampleSpot[]
  midSpots: WetSampleSpot[]
  deepSpots: WetSampleSpot[]
  allWetSpots: WetSampleSpot[]
}

function sampleSlackwaterWetProbe(
  terrain: VividPondTerrainSource | undefined,
  waterSurfaceY: number,
  wx: number,
  wz: number,
  sampans: ReadonlyArray<MooredSampanAnglerSpec>,
  shoalId: string
): { ok: boolean; bedY: number; depth: number } {
  const bedY = sampleTerrainY(terrain, wx, wz, waterSurfaceY - 1.25)
  const depth = waterSurfaceY - bedY
  if (depth <= 0.08) {
    return { ok: false, bedY, depth }
  }
  if (terrain) {
    if (
      waterSurfaceY > 65.0 &&
      'isReservoirWater' in terrain &&
      typeof terrain.isReservoirWater === 'function' &&
      !terrain.isReservoirWater(wx, wz)
    ) {
      return { ok: false, bedY, depth }
    }
    if (
      waterSurfaceY <= 65.0 &&
      'isTailraceWater' in terrain &&
      typeof terrain.isTailraceWater === 'function' &&
      !terrain.isTailraceWater(wx, wz)
    ) {
      return { ok: false, bedY, depth }
    }
    if (
      'getRoadDistance' in terrain &&
      typeof terrain.getRoadDistance === 'function' &&
      terrain.getRoadDistance(wx, wz) < 6.0
    ) {
      return { ok: false, bedY, depth }
    }
    if (
      'isStructureFootprint' in terrain &&
      typeof terrain.isStructureFootprint === 'function' &&
      terrain.isStructureFootprint(wx, wz)
    ) {
      return { ok: false, bedY, depth }
    }
  }
  for (let i = 0; i < sampans.length; i++) {
    const s = sampans[i]
    if (Math.hypot(wx - s.posXZ[0], wz - s.posXZ[1]) < 3.6) {
      return { ok: false, bedY, depth }
    }
  }
  if (shoalId === 'shoal_hao_nam_cove') {
    if (Math.hypot(wx - -246.5, wz - -291.0) < 5.6) {
      return { ok: false, bedY, depth }
    }
    if (Math.hypot(wx - -258.7, wz - -298.2) < 4.6) {
      return { ok: false, bedY, depth }
    }
  }
  return { ok: true, bedY, depth }
}

function collectShoalWetSampleBuckets(
  shoals: ReadonlyArray<SlackwaterShoalSpec>,
  sampans: ReadonlyArray<MooredSampanAnglerSpec>,
  terrain: VividPondTerrainSource | undefined
): ShoalWetBuckets[] {
  const buckets: ShoalWetBuckets[] = []
  const radSteps = [0.16, 0.32, 0.48, 0.64, 0.78, 0.92]
  const angSteps = 24

  for (let sIdx = 0; sIdx < shoals.length; sIdx++) {
    const shoal = shoals[sIdx]
    const shallowSpots: WetSampleSpot[] = []
    const midSpots: WetSampleSpot[] = []
    const deepSpots: WetSampleSpot[] = []
    const allWetSpots: WetSampleSpot[] = []

    for (let rIdx = 0; rIdx < radSteps.length; rIdx++) {
      const r = shoal.radiusM * radSteps[rIdx]
      for (let aIdx = 0; aIdx < angSteps; aIdx++) {
        const theta = (aIdx / angSteps) * Math.PI * 2.0 + rIdx * 0.19
        const wx = shoal.centerXZ[0] + Math.cos(theta) * r
        const wz = shoal.centerXZ[1] + Math.sin(theta) * r
        const probe = sampleSlackwaterWetProbe(
          terrain,
          shoal.waterSurfaceY,
          wx,
          wz,
          sampans,
          shoal.id
        )
        if (!probe.ok) continue
        const spot: WetSampleSpot = { x: wx, z: wz, bedY: probe.bedY, depth: probe.depth }
        allWetSpots.push(spot)
        if (probe.depth >= 0.14 && probe.depth <= 0.95) {
          shallowSpots.push(spot)
        }
        if (probe.depth >= 0.28 && probe.depth <= 2.55) {
          midSpots.push(spot)
        }
        if (probe.depth >= 1.1) {
          deepSpots.push(spot)
        }
      }
    }

    if (allWetSpots.length === 0) {
      const fbSpot: WetSampleSpot = {
        x: shoal.centerXZ[0],
        z: shoal.centerXZ[1],
        bedY: shoal.waterSurfaceY - 1.2,
        depth: 1.2,
      }
      allWetSpots.push(fbSpot)
      midSpots.push(fbSpot)
      shallowSpots.push(fbSpot)
    }

    let sumX = 0.0
    let sumZ = 0.0
    const carpSource = midSpots.length > 0 ? midSpots : allWetSpots
    for (let i = 0; i < carpSource.length; i++) {
      sumX += carpSource[i].x
      sumZ += carpSource[i].z
    }
    const wetCenterX = sumX / carpSource.length
    const wetCenterZ = sumZ / carpSource.length

    buckets.push({
      shoal,
      wetCenterX,
      wetCenterZ,
      carpLoopRadiusM: Math.min(shoal.radiusM * 0.36, 4.4),
      shallowSpots: shallowSpots.length > 0 ? shallowSpots : midSpots.length > 0 ? midSpots : allWetSpots,
      midSpots: midSpots.length > 0 ? midSpots : allWetSpots,
      deepSpots: deepSpots.length > 0 ? deepSpots : allWetSpots,
      allWetSpots,
    })
  }
  return buckets
}

function createSlackwaterKelpClusterGeometry(palette: GhibliVividPondsPalette): THREE.BufferGeometry {
  const blades = 5
  const segs = 7
  const parts: THREE.BufferGeometry[] = []
  const colRoot = new THREE.Color('#2d6b52')
  const colMid = new THREE.Color(palette.eelgrassRibbonHex)
  const colTip = new THREE.Color(palette.eelgrassTipHex)
  const colTmp = new THREE.Color()

  for (let b = 0; b < blades; b++) {
    const pos = new Float32Array((segs + 1) * 2 * 3)
    const col = new Float32Array((segs + 1) * 2 * 3)
    const uvs = new Float32Array((segs + 1) * 2 * 2)
    const idx: number[] = []

    const angle = (b / blades) * Math.PI * 2.0 + (b % 2) * 0.3
    const cosA = Math.cos(angle)
    const sinA = Math.sin(angle)
    const height = 0.62 + (b % 3) * 0.16
    const baseW = 0.052
    const offR = 0.04 + (b % 2) * 0.03

    for (let s = 0; s <= segs; s++) {
      const v = s / segs
      const ruffle = Math.sin(v * Math.PI * 3.0 + b) * 0.045 * v
      const hw = baseW * Math.sin(Math.min(1.0, v * 0.85 + 0.15) * Math.PI) * (1.0 - v * 0.42)
      const cx = cosA * (offR + v * 0.14) - sinA * ruffle
      const cz = sinA * (offR + v * 0.14) + cosA * ruffle
      const cy = 0.02 + v * height

      colTmp.copy(colRoot).lerp(colMid, scalarSmoothstep(0.0, 0.52, v))
      colTmp.lerp(colTip, scalarSmoothstep(0.45, 1.0, v) * 0.85)

      for (let side = 0; side < 2; side++) {
        const k = s * 2 + side
        const wOff = (side === 0 ? -1 : 1) * hw
        pos[k * 3] = cx - sinA * wOff
        pos[k * 3 + 1] = cy + (side === 0 ? 0.0 : 0.008 * Math.sin(v * 9.0))
        pos[k * 3 + 2] = cz + cosA * wOff
        col[k * 3] = colTmp.r
        col[k * 3 + 1] = colTmp.g
        col[k * 3 + 2] = colTmp.b
        uvs[k * 2] = side
        uvs[k * 2 + 1] = v
      }
      if (s < segs) {
        const k0 = s * 2
        idx.push(k0, k0 + 1, k0 + 3, k0, k0 + 3, k0 + 2)
      }
    }
    const bg = new THREE.BufferGeometry()
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    bg.setAttribute('color', new THREE.BufferAttribute(col, 3))
    bg.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    bg.setIndex(idx)
    const nonIdx = bg.toNonIndexed()
    bg.dispose()
    nonIdx.computeVertexNormals()
    parts.push(nonIdx)
  }

  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (let i = 0; i < parts.length; i++) parts[i].dispose()
  return merged
}

function createOchreTubularReedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const colSub = new THREE.Color('#756238')
  const colOchre = new THREE.Color('#c29c52')
  const colCrown = new THREE.Color('#dfba6c')
  const colHollow = new THREE.Color('#342818')
  const colBlade = new THREE.Color('#769648')
  const colTmp = new THREE.Color()

  const tubeSpecs: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [0.0, 0.0, 1.0, 0.036, 0.02],
    [-0.085, 0.055, 0.84, 0.032, -0.04],
    [0.08, -0.045, 0.72, 0.029, 0.05],
    [-0.035, -0.075, 0.60, 0.026, 0.03],
  ]

  for (let ti = 0; ti < tubeSpecs.length; ti++) {
    const [ox, oz, hScale, rBot, tiltZ] = tubeSpecs[ti]
    const h = 1.0 * hScale
    const cyl = new THREE.CylinderGeometry(rBot * 0.72, rBot, h, 8, 5, true)
    cyl.translate(0, h * 0.5, 0)
    const nonIdx = cyl.toNonIndexed()
    cyl.dispose()
    const pAttr = nonIdx.attributes.position
    const uAttr = nonIdx.attributes.uv
    const cArr = new Float32Array(pAttr.count * 3)
    const uArr = new Float32Array(pAttr.count * 2)
    for (let vi = 0; vi < pAttr.count; vi++) {
      const py = pAttr.getY(vi)
      const vNorm = clamp01(py / h)
      pAttr.setX(vi, pAttr.getX(vi) + ox + vNorm * tiltZ)
      pAttr.setZ(vi, pAttr.getZ(vi) + oz + vNorm * tiltZ * 0.5)
      colTmp.copy(colSub).lerp(colOchre, scalarSmoothstep(0.15, 0.55, vNorm))
      colTmp.lerp(colCrown, scalarSmoothstep(0.65, 1.0, vNorm))
      cArr[vi * 3] = colTmp.r
      cArr[vi * 3 + 1] = colTmp.g
      cArr[vi * 3 + 2] = colTmp.b
      uArr[vi * 2] = uAttr.getX(vi)
      uArr[vi * 2 + 1] = vNorm * hScale
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(cArr, 3))
    nonIdx.setAttribute('uv', new THREE.BufferAttribute(uArr, 2))
    nonIdx.computeVertexNormals()
    parts.push(nonIdx)

    // Dark hollow rim cap inside top lip
    const rimCap = paintGeometryColor(new THREE.CircleGeometry(rBot * 0.70, 8), colHollow)
    rimCap.rotateX(-Math.PI * 0.5)
    rimCap.translate(ox + tiltZ, h - 0.015, oz + tiltZ * 0.5)
    const rimCount = rimCap.attributes.position.count
    const rimUv = new Float32Array(rimCount * 2)
    for (let vi = 0; vi < rimCount; vi++) {
      rimUv[vi * 2] = 0.5
      rimUv[vi * 2 + 1] = hScale
    }
    rimCap.setAttribute('uv', new THREE.BufferAttribute(rimUv, 2))
    parts.push(rimCap)
  }

  // Two slender green-ochre basal reed blades
  for (let bi = 0; bi < 2; bi++) {
    const segs = 5
    const pos = new Float32Array((segs + 1) * 2 * 3)
    const col = new Float32Array((segs + 1) * 2 * 3)
    const uvs = new Float32Array((segs + 1) * 2 * 2)
    const idx: number[] = []
    const dir = bi === 0 ? 1.0 : -1.0
    for (let s = 0; s <= segs; s++) {
      const v = s / segs
      const hw = 0.022 * (1.0 - v * 0.85)
      const px = dir * (0.04 + v * 0.22)
      const py = v * 0.78
      const pz = (bi === 0 ? 0.03 : -0.03) + v * 0.10 * dir
      colTmp.copy(colSub).lerp(colBlade, v * 0.85)
      for (let side = 0; side < 2; side++) {
        const k = s * 2 + side
        pos[k * 3] = px
        pos[k * 3 + 1] = py
        pos[k * 3 + 2] = pz + (side === 0 ? -hw : hw)
        col[k * 3] = colTmp.r
        col[k * 3 + 1] = colTmp.g
        col[k * 3 + 2] = colTmp.b
        uvs[k * 2] = side
        uvs[k * 2 + 1] = v * 0.78
      }
      if (s < segs) {
        const k0 = s * 2
        idx.push(k0, k0 + 1, k0 + 3, k0, k0 + 3, k0 + 2)
      }
    }
    const bg = new THREE.BufferGeometry()
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    bg.setAttribute('color', new THREE.BufferAttribute(col, 3))
    bg.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    bg.setIndex(idx)
    const nonIdx = bg.toNonIndexed()
    bg.dispose()
    nonIdx.computeVertexNormals()
    parts.push(nonIdx)
  }

  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (let i = 0; i < parts.length; i++) parts[i].dispose()
  return merged
}

function createVNotchedLilyPadGeometry(): THREE.BufferGeometry {
  const segs = 22
  const notchHalfRad = 0.30
  const spanRad = Math.PI * 2.0 - notchHalfRad * 2.0
  const pos: number[] = [0, 0.002, 0]
  const col: number[] = []
  const idx: number[] = []

  const colCenter = new THREE.Color('#427834')
  const colMid = new THREE.Color('#63af47')
  const colRim = new THREE.Color('#84ca59')
  const tmpCol = new THREE.Color()

  col.push(colCenter.r, colCenter.g, colCenter.b)
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const ang = notchHalfRad + t * spanRad
    const r = 0.34 + 0.014 * Math.sin(ang * 5.0)
    const lipY = 0.004 + (i === 0 || i === segs ? -0.002 : 0.008 * Math.sin(t * Math.PI))
    pos.push(Math.cos(ang) * r, lipY, Math.sin(ang) * r)
    tmpCol.copy(colMid).lerp(colRim, 0.45 + 0.35 * Math.sin(ang * 3.0))
    col.push(tmpCol.r, tmpCol.g, tmpCol.b)
  }
  for (let i = 1; i <= segs; i++) {
    idx.push(0, i + 1, i)
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  const nonIdx = g.toNonIndexed()
  g.dispose()
  nonIdx.computeVertexNormals()
  return nonIdx
}

function createLotusBloomGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const colPetalBase = new THREE.Color('#e8e4dc')
  const colPetalTip = new THREE.Color('#ffffff')
  const colStamen = new THREE.Color('#ffda66')
  const tmpCol = new THREE.Color()

  const addPetalRing = (count: number, tiltOut: number, petalLen: number, petalW: number, yOff: number, phase: number): void => {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2.0 + phase
      const pPos = new Float32Array([
        0.0, 0.0, 0.0,
        -petalW, petalLen * 0.48, petalLen * 0.14,
        petalW, petalLen * 0.48, petalLen * 0.14,
        0.0, petalLen, petalLen * 0.04,
      ])
      const pCol = new Float32Array(12)
      const weights = [0.0, 0.55, 0.55, 1.0]
      for (let v = 0; v < 4; v++) {
        tmpCol.copy(colPetalBase).lerp(colPetalTip, weights[v])
        pCol[v * 3] = tmpCol.r
        pCol[v * 3 + 1] = tmpCol.g
        pCol[v * 3 + 2] = tmpCol.b
      }
      const pg = new THREE.BufferGeometry()
      pg.setAttribute('position', new THREE.BufferAttribute(pPos, 3))
      pg.setAttribute('color', new THREE.BufferAttribute(pCol, 3))
      pg.setIndex([0, 1, 3, 0, 3, 2])
      const nonIdx = pg.toNonIndexed()
      pg.dispose()
      nonIdx.rotateX(tiltOut)
      nonIdx.translate(0, yOff, 0.045)
      nonIdx.rotateY(ang)
      nonIdx.computeVertexNormals()
      parts.push(nonIdx)
    }
  }

  // Outer cupped petals -> inner upright petals -> golden center receptacle
  addPetalRing(8, 1.02, 0.19, 0.068, 0.01, 0.0)
  addPetalRing(6, 0.54, 0.16, 0.056, 0.024, 0.38)
  const pod = paintGeometryColor(new THREE.SphereGeometry(0.052, 8, 6), colStamen)
  pod.scale(1.0, 0.7, 1.0)
  pod.translate(0, 0.042, 0)
  parts.push(pod)

  for (let i = 0; i < parts.length; i++) {
    const g = parts[i]
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k)
    }
  }
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (let i = 0; i < parts.length; i++) parts[i].dispose()
  return merged
}

function createWaterlineFoamCollarGeometry(): THREE.BufferGeometry {
  const segs = 28
  const pos = new Float32Array((segs + 1) * 2 * 3)
  const uvs = new Float32Array((segs + 1) * 2 * 2)
  const idx: number[] = []
  for (let i = 0; i <= segs; i++) {
    const u = i / segs
    const ang = u * Math.PI * 2.0
    const scallop = 1.0 + 0.08 * Math.sin(ang * 5.0)
    for (let side = 0; side < 2; side++) {
      const r = (side === 0 ? 0.68 : 1.08) * scallop
      const k = i * 2 + side
      pos[k * 3] = Math.cos(ang) * r
      pos[k * 3 + 1] = 0.0
      pos[k * 3 + 2] = Math.sin(ang) * r
      uvs[k * 2] = u
      uvs[k * 2 + 1] = side
    }
    if (i < segs) {
      const b = i * 2
      idx.push(b, b + 1, b + 3, b, b + 3, b + 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  g.setIndex(idx)
  const nonIdx = g.toNonIndexed()
  g.dispose()
  nonIdx.computeVertexNormals()
  return nonIdx
}

function createCelRippleRibbonGeometry(): THREE.BufferGeometry {
  const segs = 12
  const pos = new Float32Array((segs + 1) * 2 * 3)
  const uvs = new Float32Array((segs + 1) * 2 * 2)
  const idx: number[] = []
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const x = (t - 0.5) * 1.45
    const zCurve = Math.sin(t * Math.PI) * 0.14
    const hw = 0.095 * Math.sin(t * Math.PI) + 0.012
    for (let side = 0; side < 2; side++) {
      const k = i * 2 + side
      pos[k * 3] = x
      pos[k * 3 + 1] = 0.0
      pos[k * 3 + 2] = zCurve + (side === 0 ? -hw : hw)
      uvs[k * 2] = t
      uvs[k * 2 + 1] = side
    }
    if (i < segs) {
      const b = i * 2
      idx.push(b, b + 1, b + 3, b, b + 3, b + 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  g.setIndex(idx)
  const nonIdx = g.toNonIndexed()
  g.dispose()
  nonIdx.computeVertexNormals()
  return nonIdx
}

function createSpottedRaySilhouetteGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  // Broad diamond eagle-ray pectoral disk (width X in [-0.72..0.72], Z in [-0.46..+0.48])
  const wingCols = 12
  const wingRows = 8
  const stride = wingCols + 1
  const pos = new Float32Array((wingRows + 1) * stride * 3)
  const uvs = new Float32Array((wingRows + 1) * stride * 2)
  const idx: number[] = []

  for (let iz = 0; iz <= wingRows; iz++) {
    const v = iz / wingRows // 0 = snout (+Z), 1 = trailing pectoral edge (-Z)
    const zBase = 0.48 - v * 0.92
    for (let ix = 0; ix <= wingCols; ix++) {
      const u = ix / wingCols // 0 = left wingtip, 0.5 = spine, 1 = right wingtip
      const sx = (u - 0.5) * 2.0 // [-1..1]
      const absX = Math.abs(sx)
      // Swept eagle-ray diamond wing contour
      const maxSpan = 0.72 * Math.sin(Math.pow(v, 0.72) * Math.PI * 0.92) + 0.06
      const px = sx * maxSpan
      const sweepBack = absX * absX * 0.24
      const pz = zBase - sweepBack
      const archY = (1.0 - absX * absX) * Math.sin(v * Math.PI) * 0.06

      const k = iz * stride + ix
      pos[k * 3] = px
      pos[k * 3 + 1] = archY
      pos[k * 3 + 2] = pz
      uvs[k * 2] = u
      uvs[k * 2 + 1] = v * 0.65
    }
  }
  for (let iz = 0; iz < wingRows; iz++) {
    for (let ix = 0; ix < wingCols; ix++) {
      const a = iz * stride + ix
      const b = a + 1
      const c = (iz + 1) * stride + ix
      const d = c + 1
      idx.push(a, b, d, a, d, c)
    }
  }
  const disk = new THREE.BufferGeometry()
  disk.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  disk.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  disk.setIndex(idx)
  const nonIdxDisk = disk.toNonIndexed()
  disk.dispose()
  nonIdxDisk.computeVertexNormals()
  parts.push(nonIdxDisk)

  // Slender tapering whip tail (z = -0.38 -> -1.18)
  const tailSegs = 6
  const tPos = new Float32Array((tailSegs + 1) * 2 * 3)
  const tUv = new Float32Array((tailSegs + 1) * 2 * 2)
  const tIdx: number[] = []
  for (let s = 0; s <= tailSegs; s++) {
    const t = s / tailSegs
    const pz = -0.38 - t * 0.82
    const hw = 0.036 * (1.0 - t * 0.86)
    for (let side = 0; side < 2; side++) {
      const k = s * 2 + side
      tPos[k * 3] = (side === 0 ? -1 : 1) * hw
      tPos[k * 3 + 1] = 0.01
      tPos[k * 3 + 2] = pz
      tUv[k * 2] = 0.5 + (side === 0 ? -0.04 : 0.04)
      tUv[k * 2 + 1] = 0.65 + t * 0.35
    }
    if (s < tailSegs) {
      const b = s * 2
      tIdx.push(b, b + 1, b + 3, b, b + 3, b + 2)
    }
  }
  const tg = new THREE.BufferGeometry()
  tg.setAttribute('position', new THREE.BufferAttribute(tPos, 3))
  tg.setAttribute('uv', new THREE.BufferAttribute(tUv, 2))
  tg.setIndex(tIdx)
  const nonIdxTail = tg.toNonIndexed()
  tg.dispose()
  nonIdxTail.computeVertexNormals()
  parts.push(nonIdxTail)

  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (let i = 0; i < parts.length; i++) parts[i].dispose()
  merged.computeBoundingSphere()
  return merged
}

function createBackFloatingOtterGeometry(peltHex: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const colPelt = new THREE.Color(peltHex)
  const colBelly = new THREE.Color('#c2a582')
  const colPaw = new THREE.Color('#422e21')
  const colNose = new THREE.Color('#211814')
  const colPebble = new THREE.Color('#95a39e')

  // 1. Submerged sinuous rudder tail (-Z)
  const tail = paintGeometryColor(new THREE.ConeGeometry(0.085, 0.42, 8), colPelt)
  tail.rotateX(-Math.PI * 0.5)
  tail.scale(1.0, 0.55, 1.0)
  tail.translate(0, -0.02, -0.44)
  parts.push(tail)

  // 2. Plump back-floating torso (dorsal umber, ventral/chest cream-tan facing +Y sky)
  const bodyGeo = new THREE.CapsuleGeometry(0.145, 0.34, 6, 10)
  bodyGeo.rotateX(Math.PI * 0.5)
  bodyGeo.scale(1.08, 0.78, 1.0)
  const nonIdxBody = bodyGeo.toNonIndexed()
  bodyGeo.dispose()
  const bp = nonIdxBody.attributes.position
  const bc = new Float32Array(bp.count * 3)
  const tmp = new THREE.Color()
  for (let i = 0; i < bp.count; i++) {
    const py = bp.getY(i)
    const bellyMix = scalarSmoothstep(-0.02, 0.08, py)
    tmp.copy(colPelt).lerp(colBelly, bellyMix * 0.85)
    bc[i * 3] = tmp.r
    bc[i * 3 + 1] = tmp.g
    bc[i * 3 + 2] = tmp.b
  }
  nonIdxBody.setAttribute('color', new THREE.BufferAttribute(bc, 3))
  nonIdxBody.computeVertexNormals()
  parts.push(nonIdxBody)

  // 3. Splayed hind flippers
  for (const side of [-1, 1]) {
    const flip = paintGeometryColor(new THREE.BoxGeometry(0.09, 0.035, 0.16), colPaw)
    flip.rotateY(side * 0.32)
    flip.rotateX(0.24)
    flip.translate(side * 0.13, 0.02, -0.32)
    parts.push(flip)
  }

  // 4. Head tilted up looking skyward (+Z)
  const head = paintGeometryColor(new THREE.SphereGeometry(0.115, 10, 8), colPelt)
  head.scale(1.04, 0.92, 1.08)
  head.translate(0, 0.065, 0.31)
  parts.push(head)

  for (const side of [-1, 1]) {
    const ear = paintGeometryColor(new THREE.SphereGeometry(0.032, 6, 5), colPaw)
    ear.translate(side * 0.095, 0.08, 0.34)
    parts.push(ear)
  }

  const muzzle = paintGeometryColor(new THREE.SphereGeometry(0.062, 8, 6), colBelly)
  muzzle.scale(1.1, 0.78, 0.9)
  muzzle.translate(0, 0.125, 0.35)
  parts.push(muzzle)

  const nose = paintGeometryColor(new THREE.SphereGeometry(0.022, 6, 5), colNose)
  nose.translate(0, 0.168, 0.365)
  parts.push(nose)

  for (const side of [-1, 1]) {
    const eye = paintGeometryColor(new THREE.SphereGeometry(0.016, 6, 5), colNose)
    eye.translate(side * 0.052, 0.145, 0.385)
    parts.push(eye)
  }

  // 5. Forepaws tucked over chest cradling a smooth river pebble
  for (const side of [-1, 1]) {
    const paw = paintGeometryColor(new THREE.CapsuleGeometry(0.036, 0.08, 4, 6), colPaw)
    paw.rotateZ(side * 0.85)
    paw.rotateX(0.45)
    paw.translate(side * 0.075, 0.115, 0.12)
    parts.push(paw)
  }
  const pebble = paintGeometryColor(new THREE.DodecahedronGeometry(0.038, 0), colPebble)
  pebble.scale(1.15, 0.72, 1.0)
  pebble.translate(0, 0.135, 0.12)
  parts.push(pebble)

  for (let i = 0; i < parts.length; i++) {
    const g = parts[i]
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k)
    }
  }
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry()
  for (let i = 0; i < parts.length; i++) parts[i].dispose()
  merged.computeBoundingSphere()
  return merged
}

function createCurvedSampanWakeGeometry(): THREE.BufferGeometry {
  const posArr: number[] = []
  const uvArr: number[] = []
  const idxArr: number[] = []

  const addArc = (pts: ReadonlyArray<readonly [number, number]>, peakHalfW: number): void => {
    const segs = pts.length - 1
    const baseV = posArr.length / 3
    for (let i = 0; i <= segs; i++) {
      const t = i / segs
      const [px, pz] = pts[i]
      const prev = pts[Math.max(0, i - 1)]
      const next = pts[Math.min(segs, i + 1)]
      let tx = next[0] - prev[0]
      let tz = next[1] - prev[1]
      const tl = Math.hypot(tx, tz) || 1.0
      tx /= tl
      tz /= tl
      const nx = -tz
      const nz = tx
      const hw = Math.max(0.005, peakHalfW * Math.sin(t * Math.PI))
      posArr.push(px - nx * hw, 0.0, pz - nz * hw)
      uvArr.push(t, 0.0)
      posArr.push(px + nx * hw, 0.0, pz + nz * hw)
      uvArr.push(t, 1.0)
      if (i < segs) {
        const b = baseV + i * 2
        idxArr.push(b, b + 1, b + 3, b, b + 3, b + 2)
      }
    }
  }

  // Twin curved C-arc hull-waterline ripple arcs (port + starboard) + outer gentler arc
  const steps = 14
  for (const side of [-1, 1]) {
    const innerPts: Array<readonly [number, number]> = []
    const outerPts: Array<readonly [number, number]> = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const z = 1.98 - t * 4.35
      const beam = 0.72 * Math.sin(Math.min(1.0, t * 1.15) * Math.PI * 0.85) + 0.18
      innerPts.push([side * beam, z])
      outerPts.push([side * (beam + 0.34 + t * 0.42), z - 0.25])
    }
    addArc(innerPts, 0.085)
    addArc(outerPts, 0.058)
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
  g.setIndex(idxArr)
  const nonIdx = g.toNonIndexed()
  g.dispose()
  nonIdx.computeVertexNormals()
  return nonIdx
}

interface MooredSampanAnglerRuntime {
  spec: MooredSampanAnglerSpec
  root: THREE.Group
  hullPivot: THREE.Group
  rodPivot: THREE.Group
  bobberMesh: THREE.Group
  bowLanternMat: THREE.MeshStandardMaterial
  anglerBodyGroup: THREE.Group
  anglerVrmAdapter: VrmCharacterAdapter | null
  bobberLocalX: number
  bobberLocalZ: number
  phaseSeed: number
  disposeAnglerRig: () => void
}

function buildMooredSampanAnglerRig(
  spec: MooredSampanAnglerSpec,
  palette: GhibliVividPondsPalette,
  sharedUniforms: GhibliShaderUniforms,
  disposableGeos: THREE.BufferGeometry[],
  disposableMats: THREE.Material[]
): MooredSampanAnglerRuntime {
  const root = new THREE.Group()
  root.name = `NaHangMooredSampan_${spec.id}`
  root.position.set(spec.posXZ[0], spec.waterSurfaceY, spec.posXZ[1])
  root.rotation.y = spec.yawRad

  const hullPivot = new THREE.Group()
  hullPivot.name = `${spec.id}_Hull`
  root.add(hullPivot)

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g)
    return g
  }
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m)
    return m
  }

  const cedarDarkMat = trackMat(
    createGhibliGouacheMaterial({
      color: '#6b442a',
      roughness: 0.86,
      metalness: 0.02,
      side: THREE.DoubleSide,
      sharedUniforms,
    })
  )
  const cedarPlankMat = trackMat(
    createGhibliGouacheMaterial({
      color: '#9b6e44',
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
      sharedUniforms,
    })
  )
  const gunwaleRedMat = trackMat(
    createGhibliGouacheMaterial({
      color: '#b84b36',
      roughness: 0.80,
      metalness: 0.02,
      side: THREE.DoubleSide,
      sharedUniforms,
    })
  )
  const bambooMat = trackMat(
    createGhibliGouacheMaterial({
      color: '#bfa36f',
      roughness: 0.82,
      metalness: 0.02,
      sharedUniforms,
    })
  )
  const lineMat = trackMat(
    createGhibliGouacheMaterial({
      color: '#eef5f4',
      roughness: 0.80,
      metalness: 0.02,
      sharedUniforms,
    })
  )
  const bobberRedMat = trackMat(
    createGhibliGouacheMaterial({
      color: '#e03c2b',
      roughness: 0.76,
      metalness: 0.03,
      sharedUniforms,
    })
  )
  const bobberIvoryMat = trackMat(
    createGhibliGouacheMaterial({
      color: '#fcfbf7',
      roughness: 0.76,
      metalness: 0.02,
      sharedUniforms,
    })
  )
  const bowLanternMat = trackMat(
    createGhibliGouacheMaterial({
      color: palette.slackwaterTwilightLanternAmberHex ?? '#ffb84d',
      emissive: palette.slackwaterTwilightLanternAmberHex ?? '#ffb84d',
      emissiveIntensity: 0.25,
      roughness: 0.76,
      metalness: 0.04,
      sharedUniforms,
    })
  )

  // 1. Weathered Cedar Wooden Sampan Hull (lofted 7 stations: z = -1.95..+1.95m, beam ~1.36m)
  const stations: ReadonlyArray<readonly [number, number, number, number]> = [
    [-1.95, 0.22, 0.06, 0.36],
    [-1.42, 0.52, -0.14, 0.26],
    [-0.65, 0.66, -0.22, 0.22],
    [0.0, 0.68, -0.23, 0.21],
    [0.65, 0.65, -0.22, 0.22],
    [1.40, 0.46, -0.12, 0.28],
    [1.98, 0.05, 0.14, 0.42],
  ]
  const hullPos: number[] = []
  const hullIdx: number[] = []
  const gunwalePos: number[] = []
  const gunwaleIdx: number[] = []
  const deckPos: number[] = []
  const deckIdx: number[] = []

  for (let i = 0; i < stations.length; i++) {
    const [z, hw, keelY, sheerY] = stations[i]
    const chineW = hw * 0.72
    const chineY = keelY + 0.09
    hullPos.push(
      -hw, sheerY, z,
      -chineW, chineY, z,
      0.0, keelY, z,
      chineW, chineY, z,
      hw, sheerY, z
    )
    gunwalePos.push(
      -hw * 1.03, sheerY - 0.04, z,
      -hw * 1.04, sheerY + 0.035, z,
      hw * 1.04, sheerY + 0.035, z,
      hw * 1.03, sheerY - 0.04, z
    )
    deckPos.push(
      -chineW * 0.92, chineY + 0.06, z,
      chineW * 0.92, chineY + 0.06, z
    )
    if (i < stations.length - 1) {
      const r0 = i * 5
      const r1 = (i + 1) * 5
      for (let s = 0; s < 4; s++) {
        hullIdx.push(r0 + s, r0 + s + 1, r1 + s + 1, r0 + s, r1 + s + 1, r1 + s)
      }
      const g0 = i * 4
      const g1 = (i + 1) * 4
      gunwaleIdx.push(g0, g0 + 1, g1 + 1, g0, g1 + 1, g1)
      gunwaleIdx.push(g0 + 2, g0 + 3, g1 + 3, g0 + 2, g1 + 3, g1 + 2)
      const d0 = i * 2
      const d1 = (i + 1) * 2
      deckIdx.push(d0, d1 + 1, d0 + 1, d0, d1, d1 + 1)
    }
  }
  const hullGeo = trackGeo(new THREE.BufferGeometry())
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPos, 3))
  hullGeo.setIndex(hullIdx)
  hullGeo.computeVertexNormals()
  hullPivot.add(new THREE.Mesh(hullGeo, cedarDarkMat))

  const gunwaleGeo = trackGeo(new THREE.BufferGeometry())
  gunwaleGeo.setAttribute('position', new THREE.Float32BufferAttribute(gunwalePos, 3))
  gunwaleGeo.setIndex(gunwaleIdx)
  gunwaleGeo.computeVertexNormals()
  hullPivot.add(new THREE.Mesh(gunwaleGeo, gunwaleRedMat))

  const deckGeo = trackGeo(new THREE.BufferGeometry())
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3))
  deckGeo.setIndex(deckIdx)
  deckGeo.computeVertexNormals()
  hullPivot.add(new THREE.Mesh(deckGeo, cedarPlankMat))

  // Thwarts (seats) + resting wooden oar + bamboo creel + bow amber lantern
  for (const tz of [-1.05, -0.05, 0.95]) {
    const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.08, 0.045, 0.24)), cedarPlankMat)
    seat.position.set(0, 0.16, tz)
    hullPivot.add(seat)
  }
  const oar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 2.25, 6)), cedarPlankMat)
  oar.rotation.x = Math.PI * 0.5
  oar.rotation.z = 0.08
  oar.position.set(-0.46, 0.25, -0.25)
  hullPivot.add(oar)

  const creel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.26, 8)), bambooMat)
  creel.position.set(0.24, 0.12, 0.72)
  hullPivot.add(creel)

  const lanternPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.26, 6)), cedarDarkMat)
  lanternPost.position.set(0, 0.44, 1.62)
  const lanternBulb = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.078, 0.16, 8)), bowLanternMat)
  lanternBulb.position.set(0, 0.56, 1.62)
  const lanternCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.095, 0.06, 8)), cedarDarkMat)
  lanternCap.position.set(0, 0.66, 1.62)
  hullPivot.add(lanternPost, lanternBulb, lanternCap)

  // Convert world bobberOffsetXZ into sampan local XZ (inverse rotation.y = yawRad)
  const cosY = Math.cos(spec.yawRad)
  const sinY = Math.sin(spec.yawRad)
  const bxW = spec.bobberOffsetXZ[0]
  const bzW = spec.bobberOffsetXZ[1]
  const bobberLocalX = bxW * cosY - bzW * sinY
  const bobberLocalZ = bxW * sinY + bzW * cosY
  const anglerSeatZ = -0.05
  const dxFromAngler = bobberLocalX
  const dzFromAngler = bobberLocalZ - anglerSeatZ
  const aimYaw = Math.atan2(dxFromAngler, dzFromAngler)

  // 2. Seated Studio Ghibli Character Angler (`assembleCharacterInStudio`) on center thwart facing bobber
  const anglerGroup = new THREE.Group()
  anglerGroup.name = `${spec.id}_StudioAngler`
  anglerGroup.position.set(0, 0.18, anglerSeatZ)
  anglerGroup.rotation.y = aimYaw
  hullPivot.add(anglerGroup)

  const anglerSeed = Math.floor(hash11(spec.posXZ[0] * 0.91 + spec.posXZ[1] * 1.37) * 997) + 17
  const isElderAngler = anglerSeed % 3 === 0
  const anglerSpec: GhibliCharacterSpec = {
    stature: 'average',
    heightM: 1.64,
    bodyBuild: isElderAngler ? 'slender' : 'athletic',
    widthScale: 1.0,
    face: {
      skinTone: isElderAngler ? '#dfb08a' : '#e6bc99',
      irisColor: '#2d2018',
      blushColor: '#de8e7a',
      expression: isElderAngler ? 'serene' : 'warm_smile',
      eyeShape: isElderAngler ? 'wise_narrow' : 'round_warm',
      browArch: isElderAngler ? 'kind_droop' : 'soft_arch',
      noseProfile: 'broad_warm',
      ageCharacter: isElderAngler ? 'elder' : 'adult',
      earrings: 'none',
      glasses: 'none',
      facialHair: isElderAngler ? 'wispy_beard' : 'none',
    },
    hairStyle: isElderAngler ? 'elder_silver_bun' : 'cropped_neat',
    hairColor: isElderAngler ? '#b8bcc4' : '#1f1d24',
    headgear: 'non_la_conical',
    headgearColor: '#dbc48c',
    attire: {
      style: anglerSeed % 2 === 0 ? 'river_fisher_shirt' : 'tay_cham_indigo_tunic',
      primaryColor: spec.shirtHex || '#324d74',
      secondaryColor: '#b84b36',
      accentColor: '#d9ad54',
      trouserColor: '#293a54',
      shoeColor: '#4a3629',
    },
    heldProp: 'none',
  }

  const anglerRig = assembleCharacterInStudio(anglerSpec, {
    id: `sampan_angler_${spec.id}`,
    dioramaScale: 0.74,
    seatedPose: true,
    seed: anglerSeed,
    sharedUniforms,
  })
  // Seat pelvis flush onto wooden center thwart while knees & feet rest naturally inside the hull
  const seatedPelvisWorldY = anglerRig.pelvisGroup.position.y * anglerRig.dioramaScale
  anglerRig.root.position.set(0, -seatedPelvisWorldY + 0.055, -0.04)
  // Attentive forward fishing posture gripping the live bamboo rod in both hands
  anglerRig.thoracicGroup.rotation.x = 0.14
  anglerRig.headPivot.rotation.x = 0.06
  anglerRig.shoulderL.rotation.set(-0.92, 0.18, 0.26)
  anglerRig.elbowL.rotation.x = -0.66
  anglerRig.shoulderR.rotation.set(-0.88, -0.16, -0.24)
  anglerRig.elbowR.rotation.x = -0.62
  applyInitialHandGripPose(anglerRig, 'cylindrical_grip', 'cylindrical_grip')
  anglerGroup.add(anglerRig.root)

  // Upgrade moored pond angler to full 65-joint AAA Fisherman GLB (`nahang_fisherman.glb`)!
  const isJsdomAngler =
    typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
  let anglerVrmAdapter: VrmCharacterAdapter | null = null
  if (!isJsdomAngler) {
    anglerVrmAdapter = createVrmCharacterAdapter({
      spec: anglerSpec,
      existingProceduralRig: anglerRig,
      buildOptions: {
        id: `sampan_angler_${spec.id}`,
        dioramaScale: 0.78,
        seed: anglerSeed,
        sharedUniforms,
      },
      assetUrl: resolveAaaCastGlbUrlForSpec(
        anglerSpec,
        'nahang_fisherman',
        'River Angler',
        GHIBLI_KIT_BASE_URL,
      ),
      expression: anglerSpec.face.expression,
      materialOptions: {
        sharedUniforms,
        enableOutlines: false,
      },
      seatedPosture: 'boat',
      castShadow: false,
    })
    anglerVrmAdapter.root.position.set(0, -0.24, -0.04)
    anglerGroup.add(anglerVrmAdapter.root)
  }

  // 3. Tapered Bamboo Rod + Catenary Fishing Line (3D TubeGeometry, zero THREE.Line!) -> Red/Ivory Bobber
  const rodPivot = new THREE.Group()
  rodPivot.position.set(0.0, 0.34, 0.27)
  anglerGroup.add(rodPivot)

  const bobberLocalDist = Math.max(1.8, Math.hypot(dxFromAngler, dzFromAngler))
  const rodHorizLen = Math.min(2.15, bobberLocalDist * 0.68)
  const rodTipY = 0.92
  const rodCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.06, -0.18),
    new THREE.Vector3(0, 0.28, rodHorizLen * 0.34),
    new THREE.Vector3(0, 0.68, rodHorizLen * 0.72),
    new THREE.Vector3(0, rodTipY, rodHorizLen),
  ])
  const rodGeo = trackGeo(new THREE.TubeGeometry(rodCurve, 12, 0.016, 6, false))
  // Taper rod radius smoothly toward tip
  const rodPosAttr = rodGeo.attributes.position
  for (let i = 0; i < rodPosAttr.count; i++) {
    const pz = rodPosAttr.getZ(i)
    const frac = clamp01((pz + 0.18) / (rodHorizLen + 0.18))
    const taper = 1.0 - frac * 0.72
    const cx = rodPosAttr.getX(i)
    rodPosAttr.setX(i, cx * taper)
  }
  rodGeo.computeVertexNormals()
  rodPivot.add(new THREE.Mesh(rodGeo, bambooMat))

  // Catenary fishing line from rod tip down to bobber anchor in anglerGroup space
  const bobberRelZInAngler = bobberLocalDist - 0.24
  const bobberRelYInRod = -0.47 // waterY relative to rodPivot (0.18 + 0.29)
  const lineStart = new THREE.Vector3(0, rodTipY, rodHorizLen)
  const lineEnd = new THREE.Vector3(0, bobberRelYInRod + 0.11, bobberRelZInAngler)
  const lineMid = new THREE.Vector3(
    0,
    (lineStart.y + lineEnd.y) * 0.44 - 0.14,
    (lineStart.z + lineEnd.z) * 0.52
  )
  const lineCurve = new THREE.CatmullRomCurve3([lineStart, lineMid, lineEnd])
  const lineGeo = trackGeo(new THREE.TubeGeometry(lineCurve, 10, 0.0045, 4, false))
  rodPivot.add(new THREE.Mesh(lineGeo, lineMat))

  // 4. Red & Ivory Bobber directly on waterSurfaceY at bobberOffsetXZ (in sampan root space)
  const bobberMesh = new THREE.Group()
  bobberMesh.position.set(bobberLocalX, 0.0, bobberLocalZ)
  root.add(bobberMesh)

  const bobTop = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.052, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52)),
    bobberRedMat
  )
  const bobBot = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.052, 10, 6, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52)),
    bobberIvoryMat
  )
  const bobStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.01, 0.11, 5)), bobberIvoryMat)
  bobStem.position.y = 0.06
  bobberMesh.add(bobTop, bobBot, bobStem)

  return {
    spec,
    root,
    hullPivot,
    rodPivot,
    bobberMesh,
    bowLanternMat,
    anglerBodyGroup: anglerRig.bodyGroup,
    anglerVrmAdapter,
    bobberLocalX,
    bobberLocalZ,
    phaseSeed: hash11(spec.posXZ[0] * 0.37 + spec.posXZ[1] * 0.71) * Math.PI * 2.0,
    disposeAnglerRig: () => {
      if (anglerVrmAdapter) {
        anglerVrmAdapter.root.removeFromParent()
        anglerVrmAdapter.dispose()
      }
      anglerRig.dispose()
    },
  }
}

export function createGhibliVividPondsAndKoi(
  options: GhibliVividPondsOptions = {}
): GhibliVividPondsSystem {
  const manifest = options.manifest ?? GHIBLI_VIVID_PONDS_MANIFEST
  const palette = manifest.palette
  const ponds = manifest.ponds
  const sharedUniforms = options.sharedUniforms ?? createGhibliShaderUniforms(42.0)
  const terrain = options.terrain

  const group = new THREE.Group()
  group.name = 'NaHangVividPondsAndKoiGroup'

  const disposableGeometries: THREE.BufferGeometry[] = []
  const disposableMaterials: THREE.Material[] = []

  // ---------------------------------------------------------------------------
  // 1. Basin Bed Dishes (Terrestrial Ponds + Sheltered Cove Shoal)
  // ---------------------------------------------------------------------------
  const terrestrialBedParts: THREE.BufferGeometry[] = []
  const coveShoalParts: THREE.BufferGeometry[] = []

  for (let pIdx = 0; pIdx < ponds.length; pIdx++) {
    const pond = ponds[pIdx]
    const seedPhase = pIdx * 1.91 + 0.73
    const bg = buildPondBasinGeometry(pond, palette, seedPhase, terrain)
    if (pond.isCoveShoal) {
      coveShoalParts.push(bg)
    } else {
      bg.deleteAttribute('aRimAlpha')
      terrestrialBedParts.push(bg)
    }
  }

  if (terrestrialBedParts.length > 0) {
    const mergedTerrestrialBed =
      mergeGeometries(terrestrialBedParts, false) ?? new THREE.BufferGeometry()
    for (let i = 0; i < terrestrialBedParts.length; i++) terrestrialBedParts[i].dispose()
    disposableGeometries.push(mergedTerrestrialBed)

    const terrestrialBedMat = createGhibliGouacheMaterial({
      name: 'NaHangVividPondBasinBedMat',
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.02,
      sharedUniforms,
      brushScale: 0.62,
      brushStrength: 0.08,
    })
    disposableMaterials.push(terrestrialBedMat)

    const bedMesh = new THREE.Mesh(mergedTerrestrialBed, terrestrialBedMat)
    bedMesh.name = 'NaHangVividPondBasinBeds'
    bedMesh.receiveShadow = true
    bedMesh.castShadow = false
    bedMesh.renderOrder = 3
    group.add(bedMesh)
  }

  if (coveShoalParts.length > 0) {
    const mergedShoal = mergeGeometries(coveShoalParts, false) ?? new THREE.BufferGeometry()
    for (let i = 0; i < coveShoalParts.length; i++) coveShoalParts[i].dispose()
    disposableGeometries.push(mergedShoal)

    const shoalUniforms: Record<string, THREE.IUniform> = {}
    bindSharedGhibliUniforms(shoalUniforms, sharedUniforms)
    const shoalMat = new THREE.ShaderMaterial({
      name: 'NaHangHaoNamCrystalCoveShoalMat',
      uniforms: shoalUniforms,
      transparent: true,
      depthWrite: true,
      depthTest: true,
      fog: false,
      vertexShader: /* glsl */ `
        attribute vec3 color;
        attribute float aRimAlpha;
        varying vec3 vColor;
        varying float vRimAlpha;
        varying vec3 vNormalW;
        void main() {
          vColor = color;
          vRimAlpha = aRimAlpha;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uDayFactor;
        uniform vec3 uSunDirection;
        uniform vec3 uSunColor;
        uniform vec3 uSkyHorizonColor;
        varying vec3 vColor;
        varying float vRimAlpha;
        varying vec3 vNormalW;
        void main() {
          if (vRimAlpha < 0.02) discard;
          float ndl = clamp(dot(normalize(vNormalW), normalize(uSunDirection)) * 0.5 + 0.5, 0.0, 1.0);
          vec3 sunTint = mix(vec3(1.0), uSunColor, 0.25);
          float dayLuma = mix(0.24, 1.02, clamp(uDayFactor, 0.0, 1.0));
          vec3 lit = vColor * mix(uSkyHorizonColor * 0.55 + vec3(0.35), sunTint, ndl * 0.75) * dayLuma;
          gl_FragColor = vec4(lit, clamp(vRimAlpha, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
    disposableMaterials.push(shoalMat)

    const shoalMesh = new THREE.Mesh(mergedShoal, shoalMat)
    shoalMesh.name = 'NaHangCrystalCoveShoalBed'
    shoalMesh.renderOrder = 3
    group.add(shoalMesh)
  }

  // ---------------------------------------------------------------------------
  // 2. Submerged Driftwood Logs, Mossy Rim Boulders & Overhanging Chartreuse Ferns
  // ---------------------------------------------------------------------------
  const propsGeom = buildPondCraftPropsGeometry(ponds, palette)
  disposableGeometries.push(propsGeom)
  const propsMat = createGhibliGouacheMaterial({
    name: 'NaHangVividPondRocksLogsFernsMat',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.02,
    side: THREE.DoubleSide,
    sharedUniforms,
  })
  disposableMaterials.push(propsMat)
  const propsMesh = new THREE.Mesh(propsGeom, propsMat)
  propsMesh.name = 'NaHangVividPondRocksLogsAndFerns'
  propsMesh.castShadow = false
  propsMesh.receiveShadow = true
  propsMesh.renderOrder = 5
  group.add(propsMesh)

  // ---------------------------------------------------------------------------
  // 3. Stepped Dark-Indigo Waterfall Weir Sheet & Beaded White Foam Lace (Ref 8)
  // ---------------------------------------------------------------------------
  const weirFoamMesh = buildSteppedWeirAndFoamMesh(ponds, palette, sharedUniforms)
  disposableGeometries.push(weirFoamMesh.geometry)
  disposableMaterials.push(weirFoamMesh.material as THREE.Material)
  group.add(weirFoamMesh)

  // ---------------------------------------------------------------------------
  // 4. Current-Swaying Underwater Ribbon Eelgrass (`#56a872`, Ref 8)
  // ---------------------------------------------------------------------------
  let totalEelgrass = 0
  for (let i = 0; i < ponds.length; i++) totalEelgrass += ponds[i].eelgrassTuftCount
  const eelgrassCapacity = Math.max(1, totalEelgrass)
  const eelgrassGeom = createUnderwaterEelgrassClusterGeometry(palette)
  disposableGeometries.push(eelgrassGeom)

  const eelgrassMeta = new Float32Array(eelgrassCapacity * 4) // [flowX, flowZ, phase, amp]
  const eelgrassUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
  }
  bindSharedGhibliUniforms(eelgrassUniforms, sharedUniforms)

  const eelgrassMat = new THREE.ShaderMaterial({
    name: 'NaHangUnderwaterRibbonEelgrassMat',
    uniforms: eelgrassUniforms,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      uniform float uPondTime;
      attribute vec3 color;
      attribute vec4 aEelgrassMeta;
      varying vec3 vColor;
      void main() {
        vColor = color;
        float vSpan = uv.y;
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        float wave = sin(uPondTime * 2.45 - vSpan * 3.6 + aEelgrassMeta.z) * aEelgrassMeta.w * vSpan * vSpan;
        float flutter = cos(uPondTime * 4.1 - vSpan * 5.2 + aEelgrassMeta.z * 1.7) * 0.035 * vSpan;
        vec2 flowDir = aEelgrassMeta.xy;
        vec2 perpDir = vec2(-flowDir.y, flowDir.x);
        worldPos.xz += flowDir * (wave * 0.55) + perpDir * (wave + flutter);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      varying vec3 vColor;
      void main() {
        float dayLuma = mix(0.24, 1.0, clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(vColor * dayLuma, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(eelgrassMat)

  const eelgrassMesh = new THREE.InstancedMesh(eelgrassGeom, eelgrassMat, eelgrassCapacity)
  eelgrassMesh.name = 'NaHangUnderwaterEelgrassMesh'
  eelgrassMesh.renderOrder = 5
  eelgrassMesh.frustumCulled = false

  let eelIdx = 0
  for (let pIdx = 0; pIdx < ponds.length; pIdx++) {
    const pond = ponds[pIdx]
    const seedPhase = pIdx * 1.91 + 0.73
    const cosY = Math.cos(pond.yawRad)
    const sinY = Math.sin(pond.yawRad)
    const rx = Math.max(1.2, pond.radiusXZ[0])
    const rz = Math.max(1.2, pond.radiusXZ[1])
    const fLen = Math.hypot(pond.currentDirXZ[0], pond.currentDirXZ[1]) || 1.0
    const fx = pond.currentDirXZ[0] / fLen
    const fz = pond.currentDirXZ[1] / fLen
    const flowYaw = Math.atan2(fx, fz)

    for (let k = 0; k < pond.eelgrassTuftCount; k++) {
      const ang = k * 2.39996 + pIdx * 1.13
      const rFrac = 0.22 + 0.60 * hash11(pIdx * 37.9 + k * 7.3)
      const lx = Math.cos(ang) * rx * rFrac
      const lz = Math.sin(ang) * rz * rFrac
      const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
      const wz = pond.centerXZ[1] - lx * sinY + lz * cosY
      const bedY = samplePondBedFloorY(pond, wx, wz, seedPhase)

      _fishPos.set(wx, bedY + 0.015, wz)
      _fishEuler.set(0.0, flowYaw + (hash11(k * 5.7 + pIdx) - 0.5) * 0.45, 0.0)
      _fishQuat.setFromEuler(_fishEuler)
      const sc = 0.78 + hash11(k * 11.3 + pIdx) * 0.48
      _fishScale.set(sc, sc, sc)
      _fishMat.compose(_fishPos, _fishQuat, _fishScale)
      eelgrassMesh.setMatrixAt(eelIdx, _fishMat)

      eelgrassMeta[eelIdx * 4] = fx
      eelgrassMeta[eelIdx * 4 + 1] = fz
      eelgrassMeta[eelIdx * 4 + 2] = hash11(k * 19.1 + pIdx) * Math.PI * 2.0
      eelgrassMeta[eelIdx * 4 + 3] = 0.12 + hash11(k * 23.7 + pIdx) * 0.08
      eelIdx++
    }
  }
  eelgrassGeom.setAttribute('aEelgrassMeta', new THREE.InstancedBufferAttribute(eelgrassMeta, 4))
  eelgrassMesh.instanceMatrix.needsUpdate = true
  group.add(eelgrassMesh)

  // ---------------------------------------------------------------------------
  // 5. Delicate White Y-Shaped Surface Caustic Lines (Ref 9!)
  // ---------------------------------------------------------------------------
  let totalCaustics = 0
  for (let i = 0; i < ponds.length; i++) totalCaustics += ponds[i].yCausticCount
  const causticCapacity = Math.max(1, totalCaustics)
  const causticGeom = createYCausticRibbonGeometry()
  disposableGeometries.push(causticGeom)

  const causticMeta = new Float32Array(causticCapacity * 4) // [phase, driftRadius, rotSpeed, alphaScale]
  const causticUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColCaustic: { value: new THREE.Color(palette.yCausticShimmerHex) },
  }
  bindSharedGhibliUniforms(causticUniforms, sharedUniforms)

  const causticMat = new THREE.ShaderMaterial({
    name: 'NaHangVividPondYCausticsMat',
    uniforms: causticUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      uniform float uPondTime;
      attribute vec4 aCausticMeta;
      varying float vArmT;
      varying float vPulse;
      void main() {
        vArmT = uv.y;
        float t = uPondTime * aCausticMeta.z + aCausticMeta.x;
        vPulse = (0.48 + 0.52 * sin(t * 1.4)) * aCausticMeta.w;
        vec4 localP = vec4(position, 1.0);
        float breath = 0.92 + 0.14 * sin(t * 0.95);
        localP.xz *= breath;
        vec4 worldPos = modelMatrix * instanceMatrix * localP;
        worldPos.x += cos(t * 0.72) * aCausticMeta.y;
        worldPos.z += sin(t * 0.68) * aCausticMeta.y;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      uniform vec3 uColCaustic;
      varying float vArmT;
      varying float vPulse;
      void main() {
        float dayGate = smoothstep(0.12, 0.45, clamp(uDayFactor, 0.0, 1.0));
        float tipFade = 1.0 - smoothstep(0.55, 1.0, vArmT);
        float alpha = clamp(tipFade * vPulse * dayGate * 0.56, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColCaustic, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(causticMat)

  const causticMesh = new THREE.InstancedMesh(causticGeom, causticMat, causticCapacity)
  causticMesh.name = 'NaHangVividPondYCausticsMesh'
  causticMesh.renderOrder = 6
  causticMesh.frustumCulled = false

  let cIdx = 0
  for (let pIdx = 0; pIdx < ponds.length; pIdx++) {
    const pond = ponds[pIdx]
    const cosY = Math.cos(pond.yawRad)
    const sinY = Math.sin(pond.yawRad)
    const rx = Math.max(1.2, pond.radiusXZ[0])
    const rz = Math.max(1.2, pond.radiusXZ[1])

    for (let k = 0; k < pond.yCausticCount; k++) {
      const ang = k * 2.39996 + pIdx * 0.87
      const rFrac = 0.15 + 0.64 * Math.sqrt((k + 0.5) / Math.max(1, pond.yCausticCount))
      const lx = Math.cos(ang) * rx * rFrac
      const lz = Math.sin(ang) * rz * rFrac
      const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
      const wz = pond.centerXZ[1] - lx * sinY + lz * cosY

      _fishPos.set(wx, pond.waterSurfaceY + 0.012, wz)
      _fishEuler.set(0.0, hash11(pIdx * 41.3 + k * 9.1) * Math.PI * 2.0, 0.0)
      _fishQuat.setFromEuler(_fishEuler)
      const sc = 0.82 + hash11(pIdx * 13.7 + k * 6.3) * 0.65
      _fishScale.set(sc, 1.0, sc)
      _fishMat.compose(_fishPos, _fishQuat, _fishScale)
      causticMesh.setMatrixAt(cIdx, _fishMat)

      causticMeta[cIdx * 4] = hash11(k * 17.9 + pIdx) * Math.PI * 2.0
      causticMeta[cIdx * 4 + 1] = 0.08 + hash11(k * 29.3 + pIdx) * 0.10
      causticMeta[cIdx * 4 + 2] = 0.75 + hash11(k * 31.1 + pIdx) * 0.55
      causticMeta[cIdx * 4 + 3] = 0.72 + hash11(k * 43.7 + pIdx) * 0.28
      cIdx++
    }
  }
  causticGeom.setAttribute('aCausticMeta', new THREE.InstancedBufferAttribute(causticMeta, 4))
  causticMesh.instanceMatrix.needsUpdate = true
  group.add(causticMesh)

  // ---------------------------------------------------------------------------
  // 6. Articulated Carangiform Kohaku Koi / Stream Fish + Crisp Offset Shadows!
  // ---------------------------------------------------------------------------
  const allFishSlots: FishRuntimeSlot[] = []
  for (let pIdx = 0; pIdx < ponds.length; pIdx++) {
    const pond = ponds[pIdx]
    const pondSeedPhase = pIdx * 1.91 + 0.73
    for (let f = 0; f < pond.fishCount; f++) {
      const seed = pIdx * 97.3 + f * 17.7
      const meanR = Math.max(1.5, 0.5 * (pond.radiusXZ[0] + pond.radiusXZ[1]))
      const speedVar = 0.86 + hash11(seed + 1.1) * 0.30
      const orbitSpeed = (pond.swimSpeedMps * speedVar) / (meanR * 0.62)
      const submergeMin = Math.min(0.14, pond.clearBedDepthM * 0.28)
      const submergeMax = Math.min(0.28, pond.clearBedDepthM * 0.52)

      allFishSlots.push({
        pondIndex: pIdx,
        pond,
        pondSeedPhase,
        fishIndexInPond: f,
        orbitPhase0: (f / Math.max(1, pond.fishCount)) * Math.PI * 2.0 + hash11(seed + 2.3) * 0.55,
        orbitSpeedRadS: orbitSpeed,
        lobeHarmonicPhase: hash11(seed + 4.7) * Math.PI * 2.0,
        radiusFracA: 0.44 + hash11(seed + 6.1) * 0.28,
        radiusFracB: 0.42 + hash11(seed + 8.9) * 0.30,
        directionSign: f % 2 === 0 ? 1.0 : -1.0,
        submergeDepthM: submergeMin + hash11(seed + 11.3) * Math.max(0.04, submergeMax - submergeMin),
        bodyLengthM: pond.fishBodyLengthM * (0.86 + hash11(seed + 13.9) * 0.28),
        swimPhase: hash11(seed + 17.1) * Math.PI * 2.0,
        waveFreq: 5.4 + hash11(seed + 21.5) * 1.6,
        lastFishX: pond.centerXZ[0],
        lastFishY: pond.waterSurfaceY - 0.18,
        lastFishZ: pond.centerXZ[1],
        lastYawRad: 0.0,
        lastShadowX: pond.centerXZ[0],
        lastShadowY: pond.waterSurfaceY - pond.clearBedDepthM + 0.02,
        lastShadowZ: pond.centerXZ[1],
      })
    }
  }

  const totalKoiCount = allFishSlots.length
  const fishCapacity = Math.max(1, totalKoiCount)

  const koiGeom = createArticulatedKoiGeometry(false)
  const shadowGeom = createArticulatedKoiGeometry(true)
  disposableGeometries.push(koiGeom, shadowGeom)

  const fishMetaArray = new Float32Array(fishCapacity * 4) // [swimPhase, waveFreq, patternSeed, speciesCode]
  for (let i = 0; i < totalKoiCount; i++) {
    const slot = allFishSlots[i]
    fishMetaArray[i * 4] = slot.swimPhase
    fishMetaArray[i * 4 + 1] = slot.waveFreq
    fishMetaArray[i * 4 + 2] = hash11(i * 37.3 + 5.9)
    fishMetaArray[i * 4 + 3] = speciesToShaderCode(slot.pond.fishSpecies, slot.fishIndexInPond)
  }

  const sharedFishAttr = new THREE.InstancedBufferAttribute(fishMetaArray, 4)
  koiGeom.setAttribute('aFishMeta', sharedFishAttr)
  shadowGeom.setAttribute('aFishMeta', sharedFishAttr)

  const carangiformVertexGlsl = /* glsl */ `
    attribute vec4 aFishMeta; // [swimPhase, waveFreq, patternSeed, speciesCode]
    uniform float uPondTime;
    varying vec2 vFishUv;
    varying vec3 vLocalPos;
    varying vec3 vNormalW;
    varying vec2 vPatternInfo;

    vec3 applyCarangiformUndulation(vec3 p, vec2 fishUv, vec4 meta, float tSec) {
      float s = clamp(fishUv.x, 0.0, 1.0); // 0 = snout, 1 = tail tip
      float finWeight = clamp(fishUv.y, 0.0, 1.0);
      float envelope = 0.035 + 0.965 * pow(s, 1.65);
      float phase = tSec * meta.y - s * 5.25 + meta.x;
      float sWave = sin(phase) * 0.115 * envelope;
      float finFlutter = (finWeight > 0.1 && s < 0.60)
        ? sin(tSec * (meta.y * 1.35) + meta.x + sign(p.x) * 0.9) * 0.026 * finWeight
        : 0.0;
      p.x += sWave + finFlutter;
      return p;
    }
  `

  const koiUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColKoiOrange: { value: new THREE.Color(palette.koiOrangeVermilionHex) },
    uColKoiIvory: { value: new THREE.Color(palette.koiIvoryWhiteHex) },
    uColKoiGold: { value: new THREE.Color(palette.koiGoldAccentHex) },
    uColStreamCopper: { value: new THREE.Color(palette.streamFishCopperHex) },
    uColStreamSlate: { value: new THREE.Color(palette.streamFishSlateHex) },
  }
  bindSharedGhibliUniforms(koiUniforms, sharedUniforms)

  const koiMat = new THREE.ShaderMaterial({
    name: 'NaHangGhibliKohakuKoiAndStreamFishMat',
    uniforms: koiUniforms,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      ${carangiformVertexGlsl}
      void main() {
        vFishUv = uv;
        vLocalPos = position;
        vPatternInfo = aFishMeta.zw;
        vec3 bentPos = applyCarangiformUndulation(position, uv, aFishMeta, uPondTime);
        vNormalW = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(bentPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uColKoiOrange;
      uniform vec3 uColKoiIvory;
      uniform vec3 uColKoiGold;
      uniform vec3 uColStreamCopper;
      uniform vec3 uColStreamSlate;
      varying vec2 vFishUv;
      varying vec3 vLocalPos;
      varying vec3 vNormalW;
      varying vec2 vPatternInfo;

      void main() {
        float s = clamp(vFishUv.x, 0.0, 1.0);
        float finWeight = clamp(vFishUv.y, 0.0, 1.0);
        float seed = vPatternInfo.x;
        float species = vPatternInfo.y;

        vec3 albedo = uColKoiIvory;
        if (species > 1.5) {
          // Ref 8 Dappled Mountain Stream Fish: ivory flank, warm copper dorsal ridge, dark slate spots & tail!
          float dorsalMask = smoothstep(0.01, 0.065, vLocalPos.y) * (1.0 - smoothstep(0.58, 0.80, s));
          float speckleField = sin(s * 34.0 + seed * 19.0) * cos(vLocalPos.x * 42.0 - seed * 11.0);
          float slatePatch = smoothstep(0.32, 0.52, speckleField) * smoothstep(-0.04, 0.05, vLocalPos.y);
          float darkTail = smoothstep(0.68, 0.80, s);
          albedo = mix(uColKoiIvory, uColStreamSlate, clamp(slatePatch * 0.82 + darkTail * 0.88, 0.0, 0.92));
          albedo = mix(albedo, uColStreamCopper, dorsalMask * 0.88);
        } else {
          // Ref 9 Vivid Kohaku / Sanke Koi: ivory-white fins & flanks + bold vermilion-orange dorsal saddles!
          vec3 patchCol = (species > 0.5) ? mix(uColKoiOrange, uColKoiGold, 0.62) : uColKoiOrange;
          float wobble = 0.06 * sin(vLocalPos.x * 22.0 + seed * 15.0) + 0.04 * cos(s * 19.0 - seed * 9.0);
          float headCrown = smoothstep(0.24, 0.16, s + wobble * 0.5) * smoothstep(0.03, 0.07, s);
          float saddleA = smoothstep(0.20, 0.25, s + wobble) * smoothstep(0.49, 0.43, s - wobble);
          float saddleB = smoothstep(0.54, 0.59, s - wobble) * smoothstep(0.74, 0.68, s + wobble);
          float dorsalWrap = smoothstep(-0.035, 0.025, vLocalPos.y);
          float patchMask = clamp((headCrown + saddleA + saddleB) * dorsalWrap * (1.0 - finWeight * 0.92), 0.0, 1.0);
          albedo = mix(uColKoiIvory, patchCol, patchMask);
        }

        // Crisp dark charcoal eye spots near snout (s ~ 0.09)
        float eyeDist = length(vec2((s - 0.095) * 3.2, abs(vLocalPos.x) - 0.055));
        if (eyeDist < 0.055 && vLocalPos.y > -0.01 && finWeight < 0.1) {
          albedo = vec3(0.06, 0.07, 0.09);
        }

        // Kazuo Oga cel-gouache sunlit dorsal highlight + turquoise water bounce
        float ndl = clamp(dot(normalize(vNormalW), normalize(uSunDirection)) * 0.5 + 0.5, 0.0, 1.0);
        float celLight = mix(0.68, 1.10, smoothstep(0.32, 0.68, ndl));
        float dayLuma = mix(0.26, 1.0, clamp(uDayFactor, 0.0, 1.0));
        vec3 lit = albedo * mix(vec3(0.86, 0.98, 0.98), uSunColor, 0.28) * celLight * dayLuma;

        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(koiMat)

  const shadowUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColShadowTeal: { value: new THREE.Color(palette.fishFloorShadowHex) },
    uShadowBaseOpacity: { value: palette.fishFloorShadowBaseOpacity },
  }
  bindSharedGhibliUniforms(shadowUniforms, sharedUniforms)

  const shadowMat = new THREE.ShaderMaterial({
    name: 'NaHangGhibliKoiFloorShadowMat',
    uniforms: shadowUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      ${carangiformVertexGlsl}
      void main() {
        vFishUv = uv;
        vLocalPos = position;
        vPatternInfo = aFishMeta.zw;
        vec3 bentPos = applyCarangiformUndulation(position, uv, aFishMeta, uPondTime);
        vNormalW = vec3(0.0, 1.0, 0.0);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(bentPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      uniform vec3 uColShadowTeal;
      uniform float uShadowBaseOpacity;
      void main() {
        float dayFactor = clamp(uDayFactor, 0.0, 1.0);
        float nightGate = smoothstep(0.08, 0.32, dayFactor);
        float alpha = uShadowBaseOpacity * dayFactor * nightGate;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(uColShadowTeal, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(shadowMat)

  const koiMesh = new THREE.InstancedMesh(koiGeom, koiMat, fishCapacity)
  koiMesh.name = 'NaHangVividPondKoiInstancedMesh'
  koiMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  koiMesh.renderOrder = 5
  koiMesh.frustumCulled = false

  const shadowMesh = new THREE.InstancedMesh(shadowGeom, shadowMat, fishCapacity)
  shadowMesh.name = 'NaHangVividPondKoiShadowInstancedMesh'
  shadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  shadowMesh.renderOrder = 4
  shadowMesh.frustumCulled = false

  group.add(shadowMesh)
  group.add(koiMesh)

  // ---------------------------------------------------------------------------
  // 7. Slackwater Crystal Reefs, Flora, Otters, Deep Rays & 3 Moored Sampan Anglers
  // ---------------------------------------------------------------------------
  const slackwaterCfg = manifest.slackwaterConfig ?? {
    crystalShallowDepthM: 2.6,
    kelpBladesPerShoal: 26,
    reedsPerShoal: 14,
    lilyPadsPerShoal: 12,
    lotusBloomsPerShoal: 4,
    carpPerShoal: 9,
    submergedBouldersPerShoal: 14,
    deepShadowRayCountTotal: 12,
    riverOtterCountTotal: 6,
    celRibbonCountPerShoal: 10,
  }
  const slackwaterShoals = manifest.slackwaterShoals ?? []
  const mooredSampanSpecs = manifest.mooredSampanAnglers ?? []
  const shoalBuckets = collectShoalWetSampleBuckets(slackwaterShoals, mooredSampanSpecs, terrain)

  const slackwaterGroup = new THREE.Group()
  slackwaterGroup.name = 'NaHangSlackwaterDioramaGroup'
  group.add(slackwaterGroup)

  const colSwAmber = new THREE.Color(palette.slackwaterTwilightLanternAmberHex ?? '#ffb84d')
  const colSwAquaRim = new THREE.Color(palette.slackwaterHighlightRibbonHex ?? '#9ef0e6')
  const colSwLotusPink = new THREE.Color(palette.slackwaterLotusPinkHex ?? '#f48fa4')
  const colSwLotusCream = new THREE.Color(palette.slackwaterLotusCreamHex ?? '#fff4e0')
  const colSwRayBody = new THREE.Color(palette.slackwaterRayShadowHex ?? '#1a3c42')

  const lanternUniformPositions: THREE.Vector4[] = []
  for (let i = 0; i < 3; i++) {
    const sp = mooredSampanSpecs[i]
    if (sp) {
      const lx = sp.posXZ[0] + Math.sin(sp.yawRad) * 1.4
      const lz = sp.posXZ[1] + Math.cos(sp.yawRad) * 1.4
      lanternUniformPositions.push(new THREE.Vector4(lx, sp.waterSurfaceY, lz, 14.5))
    } else {
      lanternUniformPositions.push(new THREE.Vector4(0, -999, 0, 1.0))
    }
  }

  // 7A. Depth-Tinted Submerged 3D Boulders (renderOrder = 4) + Protruding-Rock Foam Collars (renderOrder = 13)
  const swBoulderParts: THREE.BufferGeometry[] = []
  const protrudingRocks: Array<{ x: number; y: number; z: number; rx: number; rz: number; phase: number }> = []
  const colRockShallow = new THREE.Color(palette.mossyBoulderStoneHex)
  const colRockWarm = new THREE.Color(palette.mossyBoulderWarmHex)
  const colRockMoss = new THREE.Color(palette.mossyBoulderCapHex)
  const colRockDeepJade = new THREE.Color('#346664')
  const rockTmpMat = new THREE.Matrix4()
  const rockTmpQuat = new THREE.Quaternion()
  const rockTmpEuler = new THREE.Euler()
  const rockTmpPos = new THREE.Vector3()
  const rockTmpScale = new THREE.Vector3()

  for (let sIdx = 0; sIdx < shoalBuckets.length; sIdx++) {
    const bkt = shoalBuckets[sIdx]
    const sh = bkt.shoal
    const bCount = slackwaterCfg.submergedBouldersPerShoal
    for (let bi = 0; bi < bCount; bi++) {
      const isProtruding = bi < 3
      const pool = isProtruding ? bkt.shallowSpots : bi % 3 === 0 ? bkt.midSpots : bkt.allWetSpots
      const spotIdx = Math.floor(hash11(sIdx * 47.3 + bi * 13.1) * pool.length) % pool.length
      const spot = pool[spotIdx]
      const jitterAng = hash11(sIdx * 19.7 + bi * 29.3) * Math.PI * 2.0
      const jitterR = 0.35 + hash11(sIdx * 11.3 + bi * 7.9) * 0.85
      const wx = spot.x + Math.cos(jitterAng) * jitterR
      const wz = spot.z + Math.sin(jitterAng) * jitterR
      const probe = sampleSlackwaterWetProbe(terrain, sh.waterSurfaceY, wx, wz, mooredSampanSpecs, sh.id)
      const fx = probe.ok ? wx : spot.x
      const fz = probe.ok ? wz : spot.z
      const bedY = probe.ok ? probe.bedY : spot.bedY
      const depth = probe.ok ? probe.depth : spot.depth

      const baseRad = isProtruding
        ? Math.max(0.46, Math.min(0.95, depth * 0.85 + 0.32))
        : 0.32 + hash11(sIdx * 31.1 + bi * 17.7) * 0.48
      const sxScale = 1.05 + hash11(bi * 3.7 + sIdx) * 0.45
      const szScale = 0.92 + hash11(bi * 5.9 + sIdx) * 0.42
      const syScale = isProtruding
        ? (depth + 0.22 + hash11(bi * 9.3 + sIdx) * 0.16) / Math.max(0.2, baseRad)
        : 0.48 + hash11(bi * 8.1 + sIdx) * 0.28

      const depthMix = clamp01(depth / Math.max(0.5, slackwaterCfg.crystalShallowDepthM))
      const nonIdx = createSteppedKarstLedgeGeo(
        baseRad,
        sIdx * 131 + bi * 19 + 5,
        colRockShallow,
        colRockWarm,
        colRockMoss,
        isProtruding ? undefined : colRockDeepJade,
        isProtruding ? 0 : depthMix * 0.48
      )

      const centerY = isProtruding ? bedY + baseRad * syScale * 0.36 : bedY + baseRad * syScale * 0.28
      rockTmpEuler.set(
        (hash11(bi * 4.3 + sIdx) - 0.5) * 0.22,
        hash11(bi * 11.7 + sIdx) * Math.PI * 2.0,
        (hash11(bi * 6.9 + sIdx) - 0.5) * 0.22
      )
      rockTmpQuat.setFromEuler(rockTmpEuler)
      rockTmpPos.set(fx, centerY, fz)
      rockTmpScale.set(sxScale, syScale, szScale)
      rockTmpMat.compose(rockTmpPos, rockTmpQuat, rockTmpScale)
      nonIdx.applyMatrix4(rockTmpMat)
      nonIdx.computeVertexNormals()
      swBoulderParts.push(nonIdx)

      if (isProtruding && centerY + baseRad * syScale * 0.55 > sh.waterSurfaceY + 0.04) {
        protrudingRocks.push({
          x: fx,
          y: sh.waterSurfaceY + 0.022,
          z: fz,
          rx: baseRad * sxScale * 1.12,
          rz: baseRad * szScale * 1.12,
          phase: hash11(sIdx * 13.7 + bi * 5.3) * Math.PI * 2.0,
        })
      }
    }
  }

  if (swBoulderParts.length > 0) {
    const mergedSwBoulders = mergeGeometries(swBoulderParts, false) ?? new THREE.BufferGeometry()
    for (let i = 0; i < swBoulderParts.length; i++) swBoulderParts[i].dispose()
    disposableGeometries.push(mergedSwBoulders)
    const swBoulderMat = createGhibliGouacheMaterial({
      name: 'NaHangSlackwaterShoalBouldersMat',
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      sharedUniforms,
    })
    disposableMaterials.push(swBoulderMat)
    const swBoulderMesh = new THREE.Mesh(mergedSwBoulders, swBoulderMat)
    swBoulderMesh.name = 'NaHangSlackwaterShoalBoulders'
    swBoulderMesh.renderOrder = 4
    swBoulderMesh.receiveShadow = true
    swBoulderMesh.castShadow = false
    slackwaterGroup.add(swBoulderMesh)
  }

  const foamCollarCapacity = Math.max(1, protrudingRocks.length)
  const foamCollarGeo = createWaterlineFoamCollarGeometry()
  disposableGeometries.push(foamCollarGeo)
  const foamCollarMeta = new Float32Array(foamCollarCapacity * 2)
  const foamCollarUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColAquaRim: { value: colSwAquaRim },
  }
  bindSharedGhibliUniforms(foamCollarUniforms, sharedUniforms)
  const foamCollarMat = new THREE.ShaderMaterial({
    name: 'NaHangSlackwaterRockFoamCollarsMat',
    uniforms: foamCollarUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      uniform float uPondTime;
      attribute vec2 aCollarMeta;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vUv = uv;
        vPhase = aCollarMeta.x;
        float pulse = 1.0 + 0.07 * sin(uPondTime * 1.95 + aCollarMeta.x);
        vec3 p = position;
        p.xz *= pulse;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPondTime;
      uniform float uDayFactor;
      uniform vec3 uColAquaRim;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        float wave = 0.5 + 0.5 * sin(vUv.x * 24.0 + uPondTime * 2.2 + vPhase);
        float innerCore = smoothstep(0.10, 0.28, vUv.y) * (1.0 - smoothstep(0.45, 0.70, vUv.y));
        float outerRim = smoothstep(0.32, 0.58, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
        float alpha = clamp((innerCore * 0.88 + outerRim * 0.52) * (0.62 + 0.38 * wave), 0.0, 0.92);
        if (alpha < 0.02) discard;
        vec3 dayScale = vec3(mix(0.35, 1.0, clamp(uDayFactor, 0.0, 1.0)));
        vec3 col = mix(uColAquaRim, vec3(1.0), smoothstep(0.30, 0.65, innerCore)) * dayScale;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(foamCollarMat)
  const rockFoamCollarMesh = new THREE.InstancedMesh(foamCollarGeo, foamCollarMat, foamCollarCapacity)
  rockFoamCollarMesh.name = 'NaHangSlackwaterRockFoamCollars'
  rockFoamCollarMesh.renderOrder = 13
  rockFoamCollarMesh.frustumCulled = false
  for (let i = 0; i < protrudingRocks.length; i++) {
    const pr = protrudingRocks[i]
    _swPos.set(pr.x, pr.y, pr.z)
    _swEuler.set(0, pr.phase, 0)
    _swQuat.setFromEuler(_swEuler)
    _swScale.set(pr.rx, 1.0, pr.rz)
    _swMat.compose(_swPos, _swQuat, _swScale)
    rockFoamCollarMesh.setMatrixAt(i, _swMat)
    foamCollarMeta[i * 2] = pr.phase
    foamCollarMeta[i * 2 + 1] = 1.0
  }
  foamCollarGeo.setAttribute('aCollarMeta', new THREE.InstancedBufferAttribute(foamCollarMeta, 2))
  rockFoamCollarMesh.count = protrudingRocks.length
  rockFoamCollarMesh.instanceMatrix.needsUpdate = true
  slackwaterGroup.add(rockFoamCollarMesh)

  // 7B. Swaying 3D Underwater Kelp (renderOrder = 5) & Emergent Ochre Tubular Reeds (renderOrder = 5)
  const totalSwKelp = shoalBuckets.length * slackwaterCfg.kelpBladesPerShoal
  const swKelpCap = Math.max(1, totalSwKelp)
  const swKelpGeo = createSlackwaterKelpClusterGeometry(palette)
  disposableGeometries.push(swKelpGeo)
  const swKelpMeta = new Float32Array(swKelpCap * 4)
  const swKelpUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uLanternPools: { value: lanternUniformPositions },
    uColLanternAmber: { value: colSwAmber },
  }
  bindSharedGhibliUniforms(swKelpUniforms, sharedUniforms)
  const swKelpMat = new THREE.ShaderMaterial({
    name: 'NaHangSlackwaterKelpMat',
    uniforms: swKelpUniforms,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      uniform float uPondTime;
      attribute vec3 color;
      attribute vec4 aKelpMeta;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      void main() {
        vColor = color;
        float vSpan = uv.y;
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        float wave = sin(uPondTime * 2.15 - vSpan * 3.8 + aKelpMeta.z) * aKelpMeta.w * vSpan * vSpan;
        float flutter = cos(uPondTime * 3.7 - vSpan * 5.2 + aKelpMeta.z * 1.4) * 0.04 * vSpan;
        worldPos.x += aKelpMeta.x * wave + aKelpMeta.y * flutter;
        worldPos.z += aKelpMeta.y * wave - aKelpMeta.x * flutter;
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      uniform vec4 uLanternPools[3];
      uniform vec3 uColLanternAmber;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      void main() {
        float dayLuma = mix(0.24, 1.0, clamp(uDayFactor, 0.0, 1.0));
        vec3 col = vColor * dayLuma;
        float twilight = 1.0 - smoothstep(0.14, 0.64, clamp(uDayFactor, 0.0, 1.0));
        if (twilight > 0.01) {
          float glow = 0.0;
          for (int i = 0; i < 3; i++) {
            vec4 lp = uLanternPools[i];
            if (abs(vWorldPos.y - lp.y) < 10.0) {
              float d = length(vWorldPos.xz - lp.xz);
              float u = d / max(1.0, lp.w);
              glow = max(glow, exp(-u * u * 3.0) * (1.0 - smoothstep(0.65, 1.0, u)));
            }
          }
          col += uColLanternAmber * (glow * twilight * 0.55);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(swKelpMat)
  const swKelpMesh = new THREE.InstancedMesh(swKelpGeo, swKelpMat, swKelpCap)
  swKelpMesh.name = 'NaHangSlackwaterKelpMesh'
  swKelpMesh.renderOrder = 5
  swKelpMesh.frustumCulled = false

  let swKelpIdx = 0
  for (let sIdx = 0; sIdx < shoalBuckets.length; sIdx++) {
    const bkt = shoalBuckets[sIdx]
    const sh = bkt.shoal
    const pool = bkt.midSpots
    for (let k = 0; k < slackwaterCfg.kelpBladesPerShoal; k++) {
      const spot = pool[Math.floor(hash11(sIdx * 61.3 + k * 9.7) * pool.length) % pool.length]
      const jA = hash11(sIdx * 23.1 + k * 15.9) * Math.PI * 2.0
      const jR = 0.18 + hash11(sIdx * 7.3 + k * 21.1) * 0.95
      const wx = spot.x + Math.cos(jA) * jR
      const wz = spot.z + Math.sin(jA) * jR
      const probe = sampleSlackwaterWetProbe(terrain, sh.waterSurfaceY, wx, wz, mooredSampanSpecs, sh.id)
      const fx = probe.ok ? wx : spot.x
      const fz = probe.ok ? wz : spot.z
      const bedY = probe.ok ? probe.bedY : spot.bedY
      const depth = probe.ok ? probe.depth : spot.depth
      const maxH = Math.max(0.28, Math.min(1.25, (depth - 0.14) / 0.85))
      const scXZ = 0.72 + hash11(k * 7.7 + sIdx) * 0.55

      _swPos.set(fx, bedY + 0.01, fz)
      _swEuler.set(0, hash11(k * 13.3 + sIdx) * Math.PI * 2.0, 0)
      _swQuat.setFromEuler(_swEuler)
      _swScale.set(scXZ, maxH, scXZ)
      _swMat.compose(_swPos, _swQuat, _swScale)
      swKelpMesh.setMatrixAt(swKelpIdx, _swMat)
      swKelpMeta[swKelpIdx * 4] = Math.cos(sh.yawRad)
      swKelpMeta[swKelpIdx * 4 + 1] = Math.sin(sh.yawRad)
      swKelpMeta[swKelpIdx * 4 + 2] = hash11(k * 19.9 + sIdx) * Math.PI * 2.0
      swKelpMeta[swKelpIdx * 4 + 3] = 0.10 + hash11(k * 27.1 + sIdx) * 0.08
      swKelpIdx++
    }
  }
  swKelpGeo.setAttribute('aKelpMeta', new THREE.InstancedBufferAttribute(swKelpMeta, 4))
  swKelpMesh.instanceMatrix.needsUpdate = true
  slackwaterGroup.add(swKelpMesh)

  let totalReeds = 0
  for (let i = 0; i < shoalBuckets.length; i++) {
    if (shoalBuckets[i].shoal.hasReedPatch) totalReeds += slackwaterCfg.reedsPerShoal
  }
  const reedCap = Math.max(1, totalReeds)
  const reedGeo = createOchreTubularReedGeometry()
  disposableGeometries.push(reedGeo)
  const reedMeta = new Float32Array(reedCap * 2)
  const reedUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
  }
  bindSharedGhibliUniforms(reedUniforms, sharedUniforms)
  const reedMat = new THREE.ShaderMaterial({
    name: 'NaHangSlackwaterOchreReedsMat',
    uniforms: reedUniforms,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      uniform float uPondTime;
      attribute vec3 color;
      attribute vec2 aReedMeta;
      varying vec3 vColor;
      void main() {
        vColor = color;
        float vSpan = clamp(uv.y, 0.0, 1.0);
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        float sway = sin(uPondTime * 1.55 + aReedMeta.x + vSpan * 1.8) * aReedMeta.y * vSpan * vSpan;
        worldPos.x += sway;
        worldPos.z += sway * 0.55;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      varying vec3 vColor;
      void main() {
        float dayLuma = mix(0.28, 1.0, clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(vColor * dayLuma, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(reedMat)
  const ochreReedsMesh = new THREE.InstancedMesh(reedGeo, reedMat, reedCap)
  ochreReedsMesh.name = 'NaHangSlackwaterOchreReedsMesh'
  ochreReedsMesh.renderOrder = 5
  ochreReedsMesh.frustumCulled = false

  let reedIdx = 0
  for (let sIdx = 0; sIdx < shoalBuckets.length; sIdx++) {
    const bkt = shoalBuckets[sIdx]
    const sh = bkt.shoal
    if (!sh.hasReedPatch) continue
    const pool = bkt.shallowSpots
    for (let r = 0; r < slackwaterCfg.reedsPerShoal; r++) {
      const spot = pool[Math.floor(hash11(sIdx * 53.7 + r * 11.3) * pool.length) % pool.length]
      const jA = hash11(sIdx * 17.9 + r * 23.3) * Math.PI * 2.0
      const jR = 0.12 + hash11(sIdx * 29.1 + r * 5.7) * 0.72
      const wx = spot.x + Math.cos(jA) * jR
      const wz = spot.z + Math.sin(jA) * jR
      const probe = sampleSlackwaterWetProbe(terrain, sh.waterSurfaceY, wx, wz, mooredSampanSpecs, sh.id)
      const fx = probe.ok ? wx : spot.x
      const fz = probe.ok ? wz : spot.z
      const bedY = probe.ok ? probe.bedY : spot.bedY
      const depth = probe.ok ? probe.depth : spot.depth
      const emergeAboveM = 0.34 + hash11(r * 13.7 + sIdx) * 0.44
      const stalkH = Math.max(0.65, Math.min(1.65, depth + emergeAboveM))
      const scXZ = 0.82 + hash11(r * 7.1 + sIdx) * 0.36

      _swPos.set(fx, bedY - 0.06, fz)
      _swEuler.set(0, hash11(r * 19.3 + sIdx) * Math.PI * 2.0, 0)
      _swQuat.setFromEuler(_swEuler)
      _swScale.set(scXZ, stalkH, scXZ)
      _swMat.compose(_swPos, _swQuat, _swScale)
      ochreReedsMesh.setMatrixAt(reedIdx, _swMat)
      reedMeta[reedIdx * 2] = hash11(r * 31.3 + sIdx) * Math.PI * 2.0
      reedMeta[reedIdx * 2 + 1] = 0.05 + hash11(r * 37.9 + sIdx) * 0.04
      reedIdx++
    }
  }
  reedGeo.setAttribute('aReedMeta', new THREE.InstancedBufferAttribute(reedMeta, 2))
  ochreReedsMesh.count = reedIdx
  ochreReedsMesh.instanceMatrix.needsUpdate = true
  slackwaterGroup.add(ochreReedsMesh)

  // 7C. V-Notched Green Lily Pads (renderOrder = 13, depthWrite: false) & Pink/Cream Lotus Blooms (renderOrder = 14)
  let totalLilyPads = 0
  let totalLotus = 0
  for (let i = 0; i < shoalBuckets.length; i++) {
    if (shoalBuckets[i].shoal.hasLilyPads) {
      totalLilyPads += slackwaterCfg.lilyPadsPerShoal
      totalLotus += slackwaterCfg.lotusBloomsPerShoal
    }
  }
  const lilyCap = Math.max(1, totalLilyPads)
  const lotusCap = Math.max(1, totalLotus)
  const lilyGeo = createVNotchedLilyPadGeometry()
  const lotusGeo = createLotusBloomGeometry()
  disposableGeometries.push(lilyGeo, lotusGeo)

  const lilyMat = createGhibliGouacheMaterial({
    name: 'NaHangSlackwaterLilyPadsMat',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.02,
    transparent: true,
    opacity: 1.0,
    side: THREE.DoubleSide,
    sharedUniforms,
  })
  lilyMat.depthWrite = false
  lilyMat.polygonOffset = true
  lilyMat.polygonOffsetFactor = -2
  lilyMat.polygonOffsetUnits = -2

  const lotusMat = createGhibliGouacheMaterial({
    name: 'NaHangSlackwaterLotusBloomsMat',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.02,
    transparent: true,
    opacity: 1.0,
    side: THREE.FrontSide,
    sharedUniforms,
  })
  lotusMat.depthWrite = false
  disposableMaterials.push(lilyMat, lotusMat)

  const lilyPadMesh = new THREE.InstancedMesh(lilyGeo, lilyMat, lilyCap)
  lilyPadMesh.name = 'NaHangSlackwaterLilyPadsMesh'
  lilyPadMesh.renderOrder = 13
  lilyPadMesh.frustumCulled = false

  const lotusBloomMesh = new THREE.InstancedMesh(lotusGeo, lotusMat, lotusCap)
  lotusBloomMesh.name = 'NaHangSlackwaterLotusBloomsMesh'
  lotusBloomMesh.renderOrder = 14
  lotusBloomMesh.frustumCulled = false

  let lilyIdx = 0
  let lotusIdx = 0
  for (let sIdx = 0; sIdx < shoalBuckets.length; sIdx++) {
    const bkt = shoalBuckets[sIdx]
    const sh = bkt.shoal
    if (!sh.hasLilyPads) continue
    const pool = bkt.midSpots
    const clusterAnchors: WetSampleSpot[] = []
    for (let c = 0; c < 3; c++) {
      const idx = Math.floor(hash11(sIdx * 41.7 + c * 17.3) * pool.length) % pool.length
      clusterAnchors.push(pool[idx])
    }
    for (let lp = 0; lp < slackwaterCfg.lilyPadsPerShoal; lp++) {
      const anchor = clusterAnchors[lp % clusterAnchors.length]
      const ang = (lp / slackwaterCfg.lilyPadsPerShoal) * Math.PI * 2.0 + hash11(lp * 7.3 + sIdx) * 0.9
      const rad = 0.35 + hash11(lp * 13.1 + sIdx) * 1.45
      const wx = anchor.x + Math.cos(ang) * rad
      const wz = anchor.z + Math.sin(ang) * rad
      const probe = sampleSlackwaterWetProbe(terrain, sh.waterSurfaceY, wx, wz, mooredSampanSpecs, sh.id)
      const fx = probe.ok ? wx : anchor.x
      const fz = probe.ok ? wz : anchor.z
      const sc = 0.72 + hash11(lp * 23.9 + sIdx) * 0.56

      _swPos.set(fx, sh.waterSurfaceY + 0.022, fz)
      _swEuler.set(0, hash11(lp * 19.7 + sIdx) * Math.PI * 2.0, 0)
      _swQuat.setFromEuler(_swEuler)
      _swScale.set(sc, 1.0, sc)
      _swMat.compose(_swPos, _swQuat, _swScale)
      lilyPadMesh.setMatrixAt(lilyIdx, _swMat)
      lilyIdx++

      if (lotusIdx < totalLotus && lp < slackwaterCfg.lotusBloomsPerShoal) {
        _swPos.set(fx + (hash11(lp * 3.1) - 0.5) * 0.08, sh.waterSurfaceY + 0.036, fz + (hash11(lp * 5.7) - 0.5) * 0.08)
        _swEuler.set(0, hash11(lotusIdx * 11.1 + sIdx) * Math.PI * 2.0, 0)
        _swQuat.setFromEuler(_swEuler)
        const bSc = 0.85 + hash11(lotusIdx * 7.9 + sIdx) * 0.42
        _swScale.set(bSc, bSc, bSc)
        _swMat.compose(_swPos, _swQuat, _swScale)
        lotusBloomMesh.setMatrixAt(lotusIdx, _swMat)
        lotusBloomMesh.setColorAt(lotusIdx, lotusIdx % 2 === 0 ? colSwLotusPink : colSwLotusCream)
        lotusIdx++
      }
    }
  }
  lilyPadMesh.count = lilyIdx
  lilyPadMesh.instanceMatrix.needsUpdate = true
  lotusBloomMesh.count = lotusIdx
  lotusBloomMesh.instanceMatrix.needsUpdate = true
  if (lotusBloomMesh.instanceColor) lotusBloomMesh.instanceColor.needsUpdate = true
  slackwaterGroup.add(lilyPadMesh, lotusBloomMesh)

  // 7D. Crisp 2-Step Cel Sun-Ripple Ribbons (renderOrder = 13, depthWrite: false)
  const totalCelRibbons = shoalBuckets.length * slackwaterCfg.celRibbonCountPerShoal
  const celRibbonCap = Math.max(1, totalCelRibbons)
  const celRibbonGeo = createCelRippleRibbonGeometry()
  disposableGeometries.push(celRibbonGeo)
  const celRibbonMeta = new Float32Array(celRibbonCap * 2)
  const celRibbonUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColAquaRim: { value: colSwAquaRim },
  }
  bindSharedGhibliUniforms(celRibbonUniforms, sharedUniforms)
  const celRibbonMat = new THREE.ShaderMaterial({
    name: 'NaHangSlackwaterCelSunRibbonsMat',
    uniforms: celRibbonUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      uniform float uPondTime;
      attribute vec2 aRibbonMeta;
      varying vec2 vUv;
      varying float vPulse;
      void main() {
        vUv = uv;
        float t = uPondTime * 1.15 + aRibbonMeta.x;
        vPulse = 0.55 + 0.45 * sin(t);
        vec3 p = position;
        p.x *= 0.92 + 0.14 * sin(t * 0.7);
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(p, 1.0);
        worldPos.x += sin(t * 0.65) * 0.16;
        worldPos.z += cos(t * 0.52) * 0.10;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      uniform vec3 uColAquaRim;
      varying vec2 vUv;
      varying float vPulse;
      void main() {
        float dayGate = smoothstep(0.16, 0.58, clamp(uDayFactor, 0.0, 1.0));
        float tipTaper = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        float acrossDist = abs(vUv.y - 0.5) * 2.0;
        float aquaRim = (1.0 - smoothstep(0.45, 0.96, acrossDist)) * tipTaper;
        float whiteCore = (1.0 - smoothstep(0.18, 0.48, acrossDist)) * tipTaper;
        float alpha = clamp(max(aquaRim * 0.65, whiteCore * 0.92) * vPulse * dayGate, 0.0, 0.92);
        if (alpha < 0.02) discard;
        vec3 col = mix(uColAquaRim, vec3(1.0), smoothstep(0.25, 0.65, whiteCore));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(celRibbonMat)
  const celRippleRibbonMesh = new THREE.InstancedMesh(celRibbonGeo, celRibbonMat, celRibbonCap)
  celRippleRibbonMesh.name = 'NaHangSlackwaterCelSunRibbons'
  celRippleRibbonMesh.renderOrder = 13
  celRippleRibbonMesh.frustumCulled = false

  let ribIdx = 0
  for (let sIdx = 0; sIdx < shoalBuckets.length; sIdx++) {
    const bkt = shoalBuckets[sIdx]
    const sh = bkt.shoal
    const pool = bkt.midSpots
    for (let r = 0; r < slackwaterCfg.celRibbonCountPerShoal; r++) {
      const spot = pool[Math.floor(hash11(sIdx * 67.1 + r * 14.3) * pool.length) % pool.length]
      _swPos.set(spot.x, sh.waterSurfaceY + 0.02, spot.z)
      _swEuler.set(0, sh.yawRad * 0.4 + (hash11(r * 9.1 + sIdx) - 0.5) * 0.45, 0)
      _swQuat.setFromEuler(_swEuler)
      const sc = 0.75 + hash11(r * 17.7 + sIdx) * 0.75
      _swScale.set(sc, 1.0, sc)
      _swMat.compose(_swPos, _swQuat, _swScale)
      celRippleRibbonMesh.setMatrixAt(ribIdx, _swMat)
      celRibbonMeta[ribIdx * 2] = hash11(r * 23.3 + sIdx) * Math.PI * 2.0
      celRibbonMeta[ribIdx * 2 + 1] = sc
      ribIdx++
    }
  }
  celRibbonGeo.setAttribute('aRibbonMeta', new THREE.InstancedBufferAttribute(celRibbonMeta, 2))
  celRippleRibbonMesh.count = ribIdx
  celRippleRibbonMesh.instanceMatrix.needsUpdate = true
  slackwaterGroup.add(celRippleRibbonMesh)

  // 7E. Vibrant Orange/Gold Carp Schools (9/shoal = 72) + Floor Shadows (renderOrder = 5 & 4)
  interface SlackwaterCarpSlot {
    bucket: ShoalWetBuckets
    centerX: number
    centerZ: number
    orbitPhase0: number
    orbitSpeedRadS: number
    lobeHarmonicPhase: number
    radiusFracA: number
    radiusFracB: number
    directionSign: number
    submergeDepthM: number
    bodyLengthM: number
    swimPhase: number
    waveFreq: number
  }
  const validateCarpOrbit = (
    waterY: number,
    shoalId: string,
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    p1: number
  ): boolean => {
    for (let k = 0; k < 24; k++) {
      const u = (k / 24) * Math.PI * 2.0
      const wx = cx + rx * (0.76 * Math.sin(u) + 0.22 * Math.sin(2.0 * u + p1))
      const wz = cz + rz * (0.74 * Math.cos(u) + 0.24 * Math.sin(2.0 * u - p1 * 0.7))
      const pr = sampleSlackwaterWetProbe(terrain, waterY, wx, wz, [], shoalId)
      if (!pr.ok || pr.depth < 0.24) return false
    }
    return true
  }

  const swCarpSlots: SlackwaterCarpSlot[] = []
  for (let sIdx = 0; sIdx < shoalBuckets.length; sIdx++) {
    const bkt = shoalBuckets[sIdx]
    const sh = bkt.shoal
    const candidateCenters: Array<{ x: number; z: number }> = [
      { x: bkt.wetCenterX, z: bkt.wetCenterZ },
    ]
    const deepSrc = bkt.deepSpots.length > 0 ? bkt.deepSpots : bkt.midSpots
    for (let c = 0; c < Math.min(8, deepSrc.length); c++) {
      candidateCenters.push(deepSrc[Math.floor((c / Math.min(8, deepSrc.length)) * deepSrc.length)])
    }
    for (let f = 0; f < slackwaterCfg.carpPerShoal; f++) {
      const seed = sIdx * 113.7 + f * 19.3
      const lobePhase = hash11(seed + 4.1) * Math.PI * 2.0
      let chosenFracA = 0.45 + hash11(seed + 6.3) * 0.45
      let chosenFracB = 0.42 + hash11(seed + 8.7) * 0.45
      let chosenCx = bkt.wetCenterX
      let chosenCz = bkt.wetCenterZ
      let foundValid = false
      const scaleTries = [1.0, 0.72, 0.52, 0.36, 0.24]
      for (let scIdx = 0; scIdx < scaleTries.length && !foundValid; scIdx++) {
        const sc = scaleTries[scIdx]
        for (let ci = 0; ci < candidateCenters.length; ci++) {
          const cand = candidateCenters[(ci + f) % candidateCenters.length]
          const testRx = bkt.carpLoopRadiusM * chosenFracA * sc
          const testRz = bkt.carpLoopRadiusM * chosenFracB * sc
          if (validateCarpOrbit(sh.waterSurfaceY, sh.id, cand.x, cand.z, testRx, testRz, lobePhase)) {
            chosenCx = cand.x
            chosenCz = cand.z
            chosenFracA *= sc
            chosenFracB *= sc
            foundValid = true
            break
          }
        }
      }
      if (!foundValid) {
        chosenFracA *= 0.2
        chosenFracB *= 0.2
      }
      swCarpSlots.push({
        bucket: bkt,
        centerX: chosenCx,
        centerZ: chosenCz,
        orbitPhase0: (f / Math.max(1, slackwaterCfg.carpPerShoal)) * Math.PI * 2.0 + hash11(seed + 1.3) * 0.45,
        orbitSpeedRadS: (0.44 + hash11(seed + 2.7) * 0.22) / Math.max(1.6, bkt.carpLoopRadiusM * 0.65),
        lobeHarmonicPhase: lobePhase,
        radiusFracA: chosenFracA,
        radiusFracB: chosenFracB,
        directionSign: f % 2 === 0 ? 1.0 : -1.0,
        submergeDepthM: 0.22 + hash11(seed + 11.1) * 0.48,
        bodyLengthM: 0.56 + hash11(seed + 13.7) * 0.26,
        swimPhase: hash11(seed + 17.3) * Math.PI * 2.0,
        waveFreq: 5.6 + hash11(seed + 21.1) * 1.5,
      })
    }
  }
  const totalSwCarpCount = swCarpSlots.length
  const swCarpCap = Math.max(1, totalSwCarpCount)
  const swCarpGeo = koiGeom.clone()
  const swCarpShadowGeo = shadowGeom.clone()
  disposableGeometries.push(swCarpGeo, swCarpShadowGeo)
  const swCarpMeta = new Float32Array(swCarpCap * 4)
  for (let i = 0; i < totalSwCarpCount; i++) {
    const sl = swCarpSlots[i]
    swCarpMeta[i * 4] = sl.swimPhase
    swCarpMeta[i * 4 + 1] = sl.waveFreq
    swCarpMeta[i * 4 + 2] = hash11(i * 41.9 + 3.1)
    swCarpMeta[i * 4 + 3] = i % 3 === 0 ? 1.0 : 0.0
  }
  const swCarpAttr = new THREE.InstancedBufferAttribute(swCarpMeta, 4)
  swCarpGeo.setAttribute('aFishMeta', swCarpAttr)
  swCarpShadowGeo.setAttribute('aFishMeta', swCarpAttr)

  const swCarpMesh = new THREE.InstancedMesh(swCarpGeo, koiMat, swCarpCap)
  swCarpMesh.name = 'NaHangSlackwaterCarpInstancedMesh'
  swCarpMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  swCarpMesh.renderOrder = 5
  swCarpMesh.frustumCulled = false

  const swCarpShadowMesh = new THREE.InstancedMesh(swCarpShadowGeo, shadowMat, swCarpCap)
  swCarpShadowMesh.name = 'NaHangSlackwaterCarpShadowMesh'
  swCarpShadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  swCarpShadowMesh.renderOrder = 4
  swCarpShadowMesh.frustumCulled = false
  slackwaterGroup.add(swCarpShadowMesh, swCarpMesh)

  // 7F. 12 Deep Spotted Cá Lăng / Ray Shadow Silhouettes Gliding Along Bays (renderOrder = 4)
  interface DeepRaySlot {
    centerX: number
    centerZ: number
    waterSurfaceY: number
    rx: number
    rz: number
    yawRad: number
    phase0: number
    speedRadS: number
    scaleM: number
    submergeM: number
    directionSign: number
  }
  const validateRayOrbit = (
    waterY: number,
    shoalId: string,
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    yawRad: number
  ): boolean => {
    const cosR = Math.cos(yawRad)
    const sinR = Math.sin(yawRad)
    for (let k = 0; k < 24; k++) {
      const u = (k / 24) * Math.PI * 2.0
      const lx = rx * Math.sin(u)
      const lz = rz * Math.sin(u) * Math.cos(u) * 1.45
      const wx = cx + lx * cosR + lz * sinR
      const wz = cz - lx * sinR + lz * cosR
      const pr = sampleSlackwaterWetProbe(terrain, waterY, wx, wz, [], shoalId)
      if (!pr.ok || pr.depth < 1.05) return false
    }
    return true
  }

  const totalRayCount = slackwaterCfg.deepShadowRayCountTotal
  const raySlots: DeepRaySlot[] = []
  for (let r = 0; r < totalRayCount; r++) {
    const bkt = shoalBuckets[r % Math.max(1, shoalBuckets.length)]
    const sh = bkt ? bkt.shoal : undefined
    const waterY = sh ? sh.waterSurfaceY : 92.0
    const shoalId = sh ? sh.id : ''
    const deepPool = bkt && bkt.deepSpots.length > 0 ? bkt.deepSpots : bkt ? bkt.allWetSpots : []
    const baseRx = 3.4 + hash11(r * 17.1) * 2.0
    const baseRz = 2.4 + hash11(r * 23.7) * 1.6
    const baseYaw = (sh?.yawRad ?? 0.4) + hash11(r * 7.3) * 1.4

    let chosenX = sh ? sh.centerXZ[0] : -244
    let chosenZ = sh ? sh.centerXZ[1] : -290
    let chosenRx = baseRx
    let chosenRz = baseRz
    let chosenDepth = 2.2
    let foundRay = false

    const rayScaleTries = [1.0, 0.76, 0.56, 0.42]
    for (let scIdx = 0; scIdx < rayScaleTries.length && !foundRay; scIdx++) {
      const sc = rayScaleTries[scIdx]
      for (let dIdx = 0; dIdx < deepPool.length; dIdx++) {
        const cand = deepPool[(dIdx + r * 3) % deepPool.length]
        if (validateRayOrbit(waterY, shoalId, cand.x, cand.z, baseRx * sc, baseRz * sc, baseYaw)) {
          chosenX = cand.x
          chosenZ = cand.z
          chosenRx = baseRx * sc
          chosenRz = baseRz * sc
          chosenDepth = cand.depth
          foundRay = true
          break
        }
      }
    }
    if (!foundRay && deepPool.length > 0) {
      const anchor = deepPool[Math.floor(hash11(r * 29.3 + 5.7) * deepPool.length) % deepPool.length]
      chosenX = anchor.x
      chosenZ = anchor.z
      chosenRx = baseRx * 0.25
      chosenRz = baseRz * 0.25
      chosenDepth = anchor.depth
    }

    raySlots.push({
      centerX: chosenX,
      centerZ: chosenZ,
      waterSurfaceY: waterY,
      rx: chosenRx,
      rz: chosenRz,
      yawRad: baseYaw,
      phase0: (r / Math.max(1, totalRayCount)) * Math.PI * 2.0,
      speedRadS: 0.16 + hash11(r * 13.9) * 0.12,
      scaleM: 2.05 + hash11(r * 31.3) * 0.95,
      submergeM: Math.min(1.65, Math.max(0.65, chosenDepth * 0.60)),
      directionSign: r % 2 === 0 ? 1.0 : -1.0,
    })
  }
  const rayCap = Math.max(1, raySlots.length)
  const rayGeo = createSpottedRaySilhouetteGeometry()
  disposableGeometries.push(rayGeo)
  const rayMeta = new Float32Array(rayCap * 2)
  for (let i = 0; i < raySlots.length; i++) {
    rayMeta[i * 2] = hash11(i * 43.1 + 9.2) * Math.PI * 2.0
    rayMeta[i * 2 + 1] = 2.0 + hash11(i * 19.3) * 0.9
  }
  rayGeo.setAttribute('aRayMeta', new THREE.InstancedBufferAttribute(rayMeta, 2))
  const rayUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColRayBody: { value: colSwRayBody },
    uColRaySpot: { value: new THREE.Color('#4d8c92') },
  }
  bindSharedGhibliUniforms(rayUniforms, sharedUniforms)
  const rayMat = new THREE.ShaderMaterial({
    name: 'NaHangSlackwaterDeepRaySilhouettesMat',
    uniforms: rayUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      uniform float uPondTime;
      attribute vec2 aRayMeta;
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying float vPhase;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vPhase = aRayMeta.x;
        vec3 p = position;
        float wingDist = abs(p.x);
        float wingFlap = sin(uPondTime * aRayMeta.y - wingDist * 3.1 + aRayMeta.x) * 0.085 * wingDist;
        float tailS = max(0.0, (-p.z - 0.35) / 0.85);
        p.y += wingFlap;
        p.x += sin(uPondTime * 2.6 - tailS * 4.2 + aRayMeta.x) * 0.09 * tailS;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      uniform vec3 uColRayBody;
      uniform vec3 uColRaySpot;
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying float vPhase;
      void main() {
        float dayLuma = mix(0.32, 1.0, clamp(uDayFactor, 0.0, 1.0));
        vec2 sp = vLocalPos.xz * 7.8 + vec2(vPhase, -vPhase * 0.7);
        vec2 ip = floor(sp);
        vec2 fp = fract(sp) - 0.5;
        float h = fract(sin(dot(ip, vec2(127.1, 311.7))) * 43758.5453);
        float spotMask = (1.0 - smoothstep(0.18, 0.34, length(fp + (h - 0.5) * 0.25))) * step(0.46, h);
        float bodyZone = 1.0 - smoothstep(0.55, 0.75, vUv.y);
        float edgeFade = 1.0 - smoothstep(0.42, 0.74, abs(vLocalPos.x));
        vec3 col = mix(uColRayBody, uColRaySpot, spotMask * bodyZone * 0.36) * dayLuma;
        float alpha = clamp((0.46 - (1.0 - bodyZone) * 0.14) * (0.55 + 0.45 * edgeFade), 0.0, 0.48);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(rayMat)
  const deepRayMesh = new THREE.InstancedMesh(rayGeo, rayMat, rayCap)
  deepRayMesh.name = 'NaHangSlackwaterDeepRaySilhouettes'
  deepRayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  deepRayMesh.renderOrder = 4
  deepRayMesh.frustumCulled = false
  slackwaterGroup.add(deepRayMesh)

  // 7G. 6 Back-Floating River Otters (Rái Cá, #5a4130) + Expanding Swim Ripples (renderOrder = 14)
  interface RiverOtterSlot {
    centerX: number
    centerZ: number
    waterSurfaceY: number
    phase0: number
    driftRadiusM: number
    yaw0: number
  }
  const otterSlots: RiverOtterSlot[] = []
  for (let sIdx = 0; sIdx < shoalBuckets.length; sIdx++) {
    const bkt = shoalBuckets[sIdx]
    const sh = bkt.shoal
    for (let o = 0; o < sh.otterCount; o++) {
      const pool = bkt.midSpots
      const spot = pool[Math.floor(hash11(sIdx * 79.3 + o * 23.1) * pool.length) % pool.length]
      otterSlots.push({
        centerX: spot.x,
        centerZ: spot.z,
        waterSurfaceY: sh.waterSurfaceY,
        phase0: hash11(sIdx * 19.7 + o * 41.3) * Math.PI * 2.0,
        driftRadiusM: 0.85 + hash11(sIdx * 31.1 + o) * 0.65,
        yaw0: sh.yawRad + o * 1.1,
      })
    }
  }
  const otterCap = Math.max(1, otterSlots.length)
  const otterGeo = createBackFloatingOtterGeometry(palette.slackwaterOtterPeltHex ?? '#5a4130')
  disposableGeometries.push(otterGeo)
  const otterMat = createGhibliGouacheMaterial({
    name: 'NaHangSlackwaterRiverOttersMat',
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.02,
    transparent: true,
    opacity: 1.0,
    side: THREE.FrontSide,
    sharedUniforms,
  })
  otterMat.depthWrite = false
  disposableMaterials.push(otterMat)
  const otterMesh = new THREE.InstancedMesh(otterGeo, otterMat, otterCap)
  otterMesh.name = 'NaHangSlackwaterRiverOtters'
  otterMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  otterMesh.renderOrder = 14
  otterMesh.count = otterSlots.length
  otterMesh.frustumCulled = false
  slackwaterGroup.add(otterMesh)

  const otterRippleGeo = createWaterlineFoamCollarGeometry()
  disposableGeometries.push(otterRippleGeo)
  const otterRippleUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColAquaRim: { value: colSwAquaRim },
  }
  bindSharedGhibliUniforms(otterRippleUniforms, sharedUniforms)
  const otterRippleMat = new THREE.ShaderMaterial({
    name: 'NaHangSlackwaterOtterRipplesMat',
    uniforms: otterRippleUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPondTime;
      uniform float uDayFactor;
      uniform vec3 uColAquaRim;
      varying vec2 vUv;
      void main() {
        float ringA = sin(vUv.y * 12.566 - uPondTime * 3.2) * 0.5 + 0.5;
        float fade = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
        float alpha = clamp(ringA * fade * 0.62, 0.0, 0.72);
        if (alpha < 0.02) discard;
        vec3 col = mix(uColAquaRim, vec3(1.0), 0.55) * mix(0.32, 1.0, clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(otterRippleMat)
  const otterRippleMesh = new THREE.InstancedMesh(otterRippleGeo, otterRippleMat, otterCap)
  otterRippleMesh.name = 'NaHangSlackwaterOtterRipples'
  otterRippleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  otterRippleMesh.renderOrder = 14
  otterRippleMesh.count = otterSlots.length
  otterRippleMesh.frustumCulled = false
  slackwaterGroup.add(otterRippleMesh)

  // 7H. 3 Moored Weathered Cedar Sampans, Nón lá Anglers, Catenary Lines, Bobber Ripples & C-Arc Wakes
  const mooredSampanRigs: MooredSampanAnglerRuntime[] = []
  const sampanCoalesceMatCache = new Map<string, THREE.MeshStandardMaterial>()
  for (let i = 0; i < mooredSampanSpecs.length; i++) {
    const rig = buildMooredSampanAnglerRig(
      mooredSampanSpecs[i],
      palette,
      sharedUniforms,
      disposableGeometries,
      disposableMaterials
    )
    // Collapse ~29 individual sampan/prop leaf meshes per boat into 3-4 indexed draw calls
    // while keeping animated hullPivot, rodPivot, bobberMesh & anglerBodyGroup intact for AAA swap!
    const protectedJoints: THREE.Object3D[] = [
      rig.hullPivot,
      rig.rodPivot,
      rig.bobberMesh,
      rig.anglerBodyGroup,
    ]
    if (rig.anglerVrmAdapter) {
      protectedJoints.push(rig.anglerVrmAdapter.root)
    }
    coalesceBelowJoints(rig.root, protectedJoints, {
      protectedMaterials: new Set<THREE.Material>([rig.bowLanternMat]),
      sharedUniforms,
      sharedMaterialCache: sampanCoalesceMatCache,
      extraGeometries: disposableGeometries,
      extraMaterials: disposableMaterials,
      bakeLowEmissive: true,
      mergeFrontWithDoubleSide: true,
      pruneEmptyGroups: true,
    })
    mooredSampanRigs.push(rig)
    slackwaterGroup.add(rig.root)
  }

  const sampanCount = Math.max(1, mooredSampanRigs.length)
  const bobberRingCount = mooredSampanRigs.length * 3
  const bobberRingCap = Math.max(1, bobberRingCount)
  const bobberRippleGeo = createWaterlineFoamCollarGeometry()
  disposableGeometries.push(bobberRippleGeo)
  const bobberRippleAlpha = new Float32Array(bobberRingCap)
  const bobberRippleUniforms: Record<string, THREE.IUniform> = {
    uColAquaRim: { value: colSwAquaRim },
  }
  bindSharedGhibliUniforms(bobberRippleUniforms, sharedUniforms)
  const bobberRippleMat = new THREE.ShaderMaterial({
    name: 'NaHangSlackwaterBobberRipplesMat',
    uniforms: bobberRippleUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      attribute float aRingAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vUv = uv;
        vAlpha = aRingAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDayFactor;
      uniform vec3 uColAquaRim;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float ringProfile = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float alpha = clamp(ringProfile * vAlpha, 0.0, 0.90);
        if (alpha < 0.015) discard;
        vec3 col = mix(uColAquaRim, vec3(1.0), 0.72) * mix(0.35, 1.0, clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(bobberRippleMat)
  const bobberRippleAttr = new THREE.InstancedBufferAttribute(bobberRippleAlpha, 1)
  bobberRippleGeo.setAttribute('aRingAlpha', bobberRippleAttr)
  const bobberRippleMesh = new THREE.InstancedMesh(bobberRippleGeo, bobberRippleMat, bobberRingCap)
  bobberRippleMesh.name = 'NaHangSlackwaterBobberRipples'
  bobberRippleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  bobberRippleMesh.renderOrder = 14
  bobberRippleMesh.count = bobberRingCount
  bobberRippleMesh.frustumCulled = false
  slackwaterGroup.add(bobberRippleMesh)

  const sampanWakeGeo = createCurvedSampanWakeGeometry()
  disposableGeometries.push(sampanWakeGeo)
  const sampanWakeUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColAquaRim: { value: colSwAquaRim },
  }
  bindSharedGhibliUniforms(sampanWakeUniforms, sharedUniforms)
  const sampanWakeMat = new THREE.ShaderMaterial({
    name: 'NaHangSlackwaterSampanWakeArcsMat',
    uniforms: sampanWakeUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      uniform float uPondTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float pulse = 1.0 + 0.035 * sin(uPondTime * 1.75 - vUv.x * 4.0);
        p.x *= pulse;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPondTime;
      uniform float uDayFactor;
      uniform vec3 uColAquaRim;
      varying vec2 vUv;
      void main() {
        float taper = smoothstep(0.0, 0.20, vUv.x) * smoothstep(1.0, 0.80, vUv.x);
        float core = 1.0 - smoothstep(0.15, 0.85, abs(vUv.y - 0.5) * 2.0);
        float shimmer = 0.72 + 0.28 * sin(vUv.x * 16.0 - uPondTime * 2.1);
        float alpha = clamp(taper * core * shimmer * 0.76, 0.0, 0.85);
        if (alpha < 0.02) discard;
        vec3 col = mix(uColAquaRim, vec3(1.0), 0.65) * mix(0.38, 1.0, clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(sampanWakeMat)
  const sampanWakeMesh = new THREE.InstancedMesh(sampanWakeGeo, sampanWakeMat, sampanCount)
  sampanWakeMesh.name = 'NaHangSlackwaterSampanWakeArcs'
  sampanWakeMesh.renderOrder = 13
  sampanWakeMesh.count = mooredSampanRigs.length
  sampanWakeMesh.frustumCulled = false
  for (let i = 0; i < mooredSampanRigs.length; i++) {
    const sr = mooredSampanRigs[i].spec
    _swPos.set(sr.posXZ[0], sr.waterSurfaceY + 0.022, sr.posXZ[1])
    _swEuler.set(0, sr.yawRad, 0)
    _swQuat.setFromEuler(_swEuler)
    _swScale.set(1, 1, 1)
    _swMat.compose(_swPos, _swQuat, _swScale)
    sampanWakeMesh.setMatrixAt(i, _swMat)
  }
  sampanWakeMesh.instanceMatrix.needsUpdate = true
  slackwaterGroup.add(sampanWakeMesh)

  const lanternPoolGeo = new THREE.CircleGeometry(6.5, 24)
  lanternPoolGeo.rotateX(-Math.PI * 0.5)
  disposableGeometries.push(lanternPoolGeo)
  const lanternPoolUniforms: Record<string, THREE.IUniform> = {
    uPondTime: { value: 0.0 },
    uColLanternAmber: { value: colSwAmber },
  }
  bindSharedGhibliUniforms(lanternPoolUniforms, sharedUniforms)
  const lanternPoolMat = new THREE.ShaderMaterial({
    name: 'NaHangSlackwaterTwilightLanternPoolMat',
    uniforms: lanternPoolUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uPondTime;
      uniform float uDayFactor;
      uniform vec3 uColLanternAmber;
      varying vec2 vUv;
      void main() {
        float twilight = 1.0 - smoothstep(0.14, 0.62, clamp(uDayFactor, 0.0, 1.0));
        if (twilight <= 0.01) discard;
        float d = length(vUv * 2.0 - 1.0);
        if (d > 1.0) discard;
        float flicker = 0.90 + 0.10 * sin(uPondTime * 2.6 + d * 6.0);
        float glow = exp(-d * d * 3.4) * (1.0 - smoothstep(0.70, 1.0, d)) * twilight * flicker * 0.42;
        gl_FragColor = vec4(uColLanternAmber * glow, glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  disposableMaterials.push(lanternPoolMat)
  const sampanLanternPoolMesh = new THREE.InstancedMesh(lanternPoolGeo, lanternPoolMat, sampanCount)
  sampanLanternPoolMesh.name = 'NaHangSlackwaterTwilightLanternPools'
  sampanLanternPoolMesh.renderOrder = 13
  sampanLanternPoolMesh.count = mooredSampanRigs.length
  sampanLanternPoolMesh.frustumCulled = false
  for (let i = 0; i < mooredSampanRigs.length; i++) {
    const sr = mooredSampanRigs[i].spec
    const lx = sr.posXZ[0] + Math.sin(sr.yawRad) * 1.4
    const lz = sr.posXZ[1] + Math.cos(sr.yawRad) * 1.4
    _swPos.set(lx, sr.waterSurfaceY + 0.016, lz)
    _swQuat.identity()
    _swScale.set(1, 1, 1)
    _swMat.compose(_swPos, _swQuat, _swScale)
    sampanLanternPoolMesh.setMatrixAt(i, _swMat)
  }
  sampanLanternPoolMesh.instanceMatrix.needsUpdate = true
  slackwaterGroup.add(sampanLanternPoolMesh)

  // Active slot mapping under quality-tier scaling (keeps every pond populated!)
  const activeSlotIndices = new Int32Array(fishCapacity)
  let activeKoiCount = totalKoiCount
  for (let i = 0; i < totalKoiCount; i++) activeSlotIndices[i] = i

  const weirUniformTime = (weirFoamMesh.material as THREE.ShaderMaterial).uniforms.uPondTime
  let currentTier: VividPondQualityTier = 'high'

  function applyQualityTier(tier: VividPondQualityTier): void {
    currentTier = tier
    const scale =
      tier === 'high'
        ? manifest.qualityScaling.highScale
        : tier === 'balanced'
          ? manifest.qualityScaling.balancedScale
          : manifest.qualityScaling.fastScale

    // Keep at least `minFishPerPond` in each of the 5 vivid ponds so no pond is ever empty!
    let writeCursor = 0
    let slotOffset = 0
    for (let pIdx = 0; pIdx < ponds.length; pIdx++) {
      const pCount = ponds[pIdx].fishCount
      const targetForPond =
        tier === 'high'
          ? pCount
          : Math.min(
              pCount,
              Math.max(manifest.qualityScaling.minFishPerPond, Math.round(pCount * scale))
            )
      for (let f = 0; f < targetForPond; f++) {
        const slotIdx = slotOffset + f
        activeSlotIndices[writeCursor] = slotIdx
        const slot = allFishSlots[slotIdx]
        fishMetaArray[writeCursor * 4] = slot.swimPhase
        fishMetaArray[writeCursor * 4 + 1] = slot.waveFreq
        fishMetaArray[writeCursor * 4 + 2] = hash11(slotIdx * 37.3 + 5.9)
        fishMetaArray[writeCursor * 4 + 3] = speciesToShaderCode(
          slot.pond.fishSpecies,
          slot.fishIndexInPond
        )
        writeCursor++
      }
      slotOffset += pCount
    }

    activeKoiCount = writeCursor
    koiMesh.count = activeKoiCount
    shadowMesh.count = activeKoiCount
    sharedFishAttr.needsUpdate = true

    causticMesh.count =
      tier === 'high' ? totalCaustics : Math.max(5, Math.round(totalCaustics * scale))
    eelgrassMesh.count =
      tier === 'high' ? totalEelgrass : Math.max(8, Math.round(totalEelgrass * scale))

    swCarpMesh.count =
      tier === 'high'
        ? totalSwCarpCount
        : Math.max(shoalBuckets.length * 3, Math.round(totalSwCarpCount * scale))
    swCarpShadowMesh.count = swCarpMesh.count
    swKelpMesh.count =
      tier === 'high' ? swKelpIdx : Math.max(shoalBuckets.length * 6, Math.round(swKelpIdx * scale))
    deepRayMesh.count =
      tier === 'high' ? raySlots.length : Math.max(6, Math.round(raySlots.length * scale))
  }

  let swimClockSec = 0.0

  function update(dt: number, timeSec: number, cameraPos?: THREE.Vector3): void {
    const clampedDt = dt > 0.0 ? (dt < 0.1 ? dt : 0.1) : 0.0
    swimClockSec = timeSec > 0.0 ? timeSec : swimClockSec + clampedDt

    // O(1) GPU shader clock updates (zero heap allocations)
    koiUniforms.uPondTime.value = swimClockSec
    shadowUniforms.uPondTime.value = swimClockSec
    eelgrassUniforms.uPondTime.value = swimClockSec
    causticUniforms.uPondTime.value = swimClockSec
    weirUniformTime.value = swimClockSec
    foamCollarUniforms.uPondTime.value = swimClockSec
    swKelpUniforms.uPondTime.value = swimClockSec
    reedUniforms.uPondTime.value = swimClockSec
    celRibbonUniforms.uPondTime.value = swimClockSec
    rayUniforms.uPondTime.value = swimClockSec
    otterRippleUniforms.uPondTime.value = swimClockSec
    sampanWakeUniforms.uPondTime.value = swimClockSec
    lanternPoolUniforms.uPondTime.value = swimClockSec

    _sunDirScratch.copy(sharedUniforms.uSunDirection.value)
    if (_sunDirScratch.lengthSq() < 1e-6) {
      _sunDirScratch.set(0.54, 0.72, 0.43)
    }
    _sunDirScratch.normalize()

    const dayFactor = clamp01(sharedUniforms.uDayFactor.value)

    // 1. Canonical 5 Vivid Ponds & Koi Update (camera-culled independently of Slackwater bays)
    let updateFivePonds = true
    if (cameraPos) {
      const maxPondDist =
        currentTier === 'fast' ? 115.0 : currentTier === 'balanced' ? 165.0 : 215.0
      let minPondEdgeDist = Infinity
      for (let i = 0; i < ponds.length; i++) {
        const p = ponds[i]
        const dist =
          Math.hypot(cameraPos.x - p.centerXZ[0], cameraPos.z - p.centerXZ[1]) -
          Math.max(p.radiusXZ[0], p.radiusXZ[1])
        const edgeDist = dist > 0.0 ? dist : 0.0
        if (edgeDist < minPondEdgeDist) minPondEdgeDist = edgeDist
      }
      if (minPondEdgeDist > maxPondDist) {
        updateFivePonds = false
      }
    }

    if (updateFivePonds) {
      koiMesh.visible = activeKoiCount > 0
      eelgrassMesh.visible = eelgrassMesh.count > 0
      shadowMesh.visible = dayFactor > 0.08 && activeKoiCount > 0
      causticMesh.visible = dayFactor > 0.12 && causticMesh.count > 0

      for (let i = 0; i < activeKoiCount; i++) {
        const slot = allFishSlots[activeSlotIndices[i]]
        const pose = evaluateFishOrbitPose(slot, swimClockSec, _fishPos)

        _fishEuler.set(0.0, pose.yawRad, pose.bankRollRad, 'YXZ')
        _fishQuat.setFromEuler(_fishEuler)
        const len = slot.bodyLengthM
        _fishScale.set(len, len, len)
        _fishMat.compose(_fishPos, _fishQuat, _fishScale)
        koiMesh.setMatrixAt(i, _fishMat)

        // Crisp Offset Pond-Bed Shadow: shadowPos = fishPos - sunDir * (fishDepth / max(sunDir.y, 0.35))
        computeFishShadowProjection(
          slot.pond,
          _fishPos,
          _sunDirScratch,
          slot.pondSeedPhase,
          _shadowPos
        )
        _shadowEuler.set(0.0, pose.yawRad, 0.0, 'YXZ')
        _shadowQuat.setFromEuler(_shadowEuler)
        _shadowScale.set(len * 1.03, len * 0.25, len * 1.03)
        _shadowMat.compose(_shadowPos, _shadowQuat, _shadowScale)
        shadowMesh.setMatrixAt(i, _shadowMat)

        slot.lastFishX = _fishPos.x
        slot.lastFishY = _fishPos.y
        slot.lastFishZ = _fishPos.z
        slot.lastYawRad = pose.yawRad
        slot.lastShadowX = _shadowPos.x
        slot.lastShadowY = _shadowPos.y
        slot.lastShadowZ = _shadowPos.z
      }

      koiMesh.instanceMatrix.needsUpdate = true
      shadowMesh.instanceMatrix.needsUpdate = true
    } else {
      koiMesh.visible = false
      shadowMesh.visible = false
      causticMesh.visible = false
      eelgrassMesh.visible = false
    }

    // 2. Slackwater Shoal Carp Schools, Deep Rays, Back-Floating Otters & Moored Sampan Anglers
    //    Full-valley visibility on HIGH; camera-distance culled on balanced/fast.
    let updateSlackwaterShoals = true
    let anySampanNear = true
    if (cameraPos && currentTier !== 'high') {
      const maxSwDist = currentTier === 'fast' ? 105.0 : 140.0
      let minSwEdgeDist = Infinity
      for (let i = 0; i < slackwaterShoals.length; i++) {
        const sh = slackwaterShoals[i]
        const dist =
          Math.hypot(cameraPos.x - sh.centerXZ[0], cameraPos.z - sh.centerXZ[1]) - sh.radiusM
        const edgeDist = dist > 0.0 ? dist : 0.0
        if (edgeDist < minSwEdgeDist) minSwEdgeDist = edgeDist
      }
      if (minSwEdgeDist > maxSwDist) {
        updateSlackwaterShoals = false
      }

      const maxSampanDistSq = (maxSwDist + 20.0) * (maxSwDist + 20.0)
      anySampanNear = false
      for (let i = 0; i < mooredSampanRigs.length; i++) {
        const sp = mooredSampanRigs[i].spec
        const dxS = cameraPos.x - sp.posXZ[0]
        const dzS = cameraPos.z - sp.posXZ[1]
        const near = dxS * dxS + dzS * dzS <= maxSampanDistSq
        mooredSampanRigs[i].root.visible = near
        if (near) anySampanNear = true
      }
    } else {
      for (let i = 0; i < mooredSampanRigs.length; i++) {
        mooredSampanRigs[i].root.visible = true
      }
    }

    rockFoamCollarMesh.visible = updateSlackwaterShoals && rockFoamCollarMesh.count > 0
    swKelpMesh.visible = updateSlackwaterShoals && swKelpMesh.count > 0
    ochreReedsMesh.visible = updateSlackwaterShoals && ochreReedsMesh.count > 0
    lilyPadMesh.visible = updateSlackwaterShoals && lilyPadMesh.count > 0
    lotusBloomMesh.visible = updateSlackwaterShoals && lotusBloomMesh.count > 0
    celRippleRibbonMesh.visible = updateSlackwaterShoals && dayFactor > 0.1 && celRippleRibbonMesh.count > 0

    if (updateSlackwaterShoals) {
      const activeSwCarp = swCarpMesh.count
      swCarpMesh.visible = activeSwCarp > 0
      swCarpShadowMesh.visible = dayFactor > 0.08 && activeSwCarp > 0
      for (let i = 0; i < activeSwCarp; i++) {
        const sl = swCarpSlots[i]
        const bkt = sl.bucket
        const sh = bkt.shoal
        const u = sl.orbitPhase0 + swimClockSec * sl.orbitSpeedRadS * sl.directionSign
        const rx = bkt.carpLoopRadiusM * sl.radiusFracA
        const rz = bkt.carpLoopRadiusM * sl.radiusFracB
        const p1 = sl.lobeHarmonicPhase
        const lx = rx * (0.76 * Math.sin(u) + 0.22 * Math.sin(2.0 * u + p1))
        const lz = rz * (0.74 * Math.cos(u) + 0.24 * Math.sin(2.0 * u - p1 * 0.7))
        const vx = rx * (0.76 * Math.cos(u) + 0.44 * Math.cos(2.0 * u + p1)) * sl.directionSign
        const vz = rz * (-0.74 * Math.sin(u) + 0.48 * Math.cos(2.0 * u - p1 * 0.7)) * sl.directionSign

        const wx = sl.centerX + lx
        const wz = sl.centerZ + lz
        const bedY = sampleTerrainY(terrain, wx, wz, sh.waterSurfaceY - 1.2)
        const safeFloor = Math.min(sh.waterSurfaceY - 0.14, bedY + 0.14)
        const targetY = sh.waterSurfaceY - sl.submergeDepthM + Math.sin(swimClockSec * 1.4 + sl.swimPhase) * 0.016
        const wy = Math.min(sh.waterSurfaceY - 0.11, Math.max(safeFloor, targetY))
        const yawRad = Math.atan2(vx, vz)

        _swEuler.set(0, yawRad, Math.sin(2.0 * u + p1) * 0.07 * sl.directionSign, 'YXZ')
        _swQuat.setFromEuler(_swEuler)
        _swPos.set(wx, wy, wz)
        _swScale.set(sl.bodyLengthM, sl.bodyLengthM, sl.bodyLengthM)
        _swMat.compose(_swPos, _swQuat, _swScale)
        swCarpMesh.setMatrixAt(i, _swMat)

        const depthAboveBed = Math.max(0.08, wy - bedY)
        const denomY = Math.max(_sunDirScratch.y, 0.35)
        const off = depthAboveBed / denomY
        const sx = wx - _sunDirScratch.x * off
        const sz = wz - _sunDirScratch.z * off
        const sBedY = sampleTerrainY(terrain, sx, sz, bedY)
        const sy = Math.min(wy - 0.06, sBedY + 0.022)
        _swEuler.set(0, yawRad, 0, 'YXZ')
        _swQuat.setFromEuler(_swEuler)
        _swPos.set(sx, sy, sz)
        _swScale.set(sl.bodyLengthM * 1.04, sl.bodyLengthM * 0.25, sl.bodyLengthM * 1.04)
        _swMat.compose(_swPos, _swQuat, _swScale)
        swCarpShadowMesh.setMatrixAt(i, _swMat)
      }
      swCarpMesh.instanceMatrix.needsUpdate = true
      swCarpShadowMesh.instanceMatrix.needsUpdate = true

      const activeRays = deepRayMesh.count
      deepRayMesh.visible = activeRays > 0
      for (let i = 0; i < activeRays; i++) {
        const rs = raySlots[i]
        const u = rs.phase0 + swimClockSec * rs.speedRadS * rs.directionSign
        const lx = rs.rx * Math.sin(u)
        const lz = rs.rz * Math.sin(u) * Math.cos(u) * 1.45
        const dlx = rs.rx * Math.cos(u) * rs.directionSign
        const dlz = rs.rz * (Math.cos(2.0 * u) * 1.45) * rs.directionSign
        const cosR = Math.cos(rs.yawRad)
        const sinR = Math.sin(rs.yawRad)
        const wx = rs.centerX + lx * cosR + lz * sinR
        const wz = rs.centerZ - lx * sinR + lz * cosR
        const vx = dlx * cosR + dlz * sinR
        const vz = -dlx * sinR + dlz * cosR
        const bedY = sampleTerrainY(terrain, wx, wz, rs.waterSurfaceY - 2.4)
        const wy = Math.min(rs.waterSurfaceY - 0.45, Math.max(bedY + 0.32, rs.waterSurfaceY - rs.submergeM))
        const yawRad = Math.atan2(vx, vz)

        _swPos.set(wx, wy, wz)
        _swEuler.set(0, yawRad, Math.sin(u) * 0.05 * rs.directionSign, 'YXZ')
        _swQuat.setFromEuler(_swEuler)
        _swScale.set(rs.scaleM, rs.scaleM, rs.scaleM)
        _swMat.compose(_swPos, _swQuat, _swScale)
        deepRayMesh.setMatrixAt(i, _swMat)
      }
      deepRayMesh.instanceMatrix.needsUpdate = true

      otterMesh.visible = otterSlots.length > 0
      otterRippleMesh.visible = otterSlots.length > 0
      for (let i = 0; i < otterSlots.length; i++) {
        const ot = otterSlots[i]
        const u = ot.phase0 + swimClockSec * 0.24
        const ox = ot.centerX + Math.sin(u) * ot.driftRadiusM
        const oz = ot.centerZ + Math.cos(u * 0.8) * ot.driftRadiusM * 0.65
        const yaw = ot.yaw0 + Math.sin(u * 0.6) * 0.35
        const heave = Math.sin(swimClockSec * 1.9 + ot.phase0) * 0.012
        const roll = Math.sin(swimClockSec * 1.35 + ot.phase0) * 0.14

        _swPos.set(ox, ot.waterSurfaceY - 0.015 + heave, oz)
        _swEuler.set(0.03 * Math.cos(swimClockSec * 1.6 + ot.phase0), yaw, roll, 'YXZ')
        _swQuat.setFromEuler(_swEuler)
        _swScale.set(1.05, 1.05, 1.05)
        _swMat.compose(_swPos, _swQuat, _swScale)
        otterMesh.setMatrixAt(i, _swMat)

        _swPos.set(ox, ot.waterSurfaceY + 0.022, oz)
        _swEuler.set(0, yaw, 0)
        _swQuat.setFromEuler(_swEuler)
        const rPulse = 1.0 + 0.14 * Math.sin(swimClockSec * 2.1 + ot.phase0)
        _swScale.set(0.42 * rPulse, 1.0, 0.68 * rPulse)
        _swMat.compose(_swPos, _swQuat, _swScale)
        otterRippleMesh.setMatrixAt(i, _swMat)
      }
      otterMesh.instanceMatrix.needsUpdate = true
      otterRippleMesh.instanceMatrix.needsUpdate = true
    } else {
      swCarpMesh.visible = false
      swCarpShadowMesh.visible = false
      deepRayMesh.visible = false
      otterMesh.visible = false
      otterRippleMesh.visible = false
    }

    sampanWakeMesh.visible = anySampanNear && sampanWakeMesh.count > 0
    sampanLanternPoolMesh.visible = anySampanNear && dayFactor < 0.64 && sampanLanternPoolMesh.count > 0
    bobberRippleMesh.visible = anySampanNear && bobberRippleMesh.count > 0
    if (anySampanNear) {
      const twilightFactor = 1.0 - scalarSmoothstep(0.14, 0.64, dayFactor)
      const bobberGlowEmissive = 0.22 + twilightFactor * 2.4
      let rRingIdx = 0
      for (let i = 0; i < mooredSampanRigs.length; i++) {
        const rig = mooredSampanRigs[i]
        const sp = rig.spec
        const tP = swimClockSec + rig.phaseSeed
        const heave = Math.sin(tP * 1.35) * 0.018
        const pitch = Math.sin(tP * 1.05) * 0.022
        const roll = Math.cos(tP * 1.25) * 0.026

        rig.hullPivot.position.y = heave
        rig.hullPivot.rotation.set(pitch, 0, roll)
        rig.bowLanternMat.emissiveIntensity = bobberGlowEmissive

        const nibble = Math.max(0.0, Math.sin(tP * 0.55) - 0.72) * 3.5
        const nibbleDip = Math.sin(tP * 8.5) * nibble * 0.032
        rig.rodPivot.rotation.x = -0.04 * nibble + Math.sin(tP * 1.1) * 0.012
        rig.bobberMesh.position.y = Math.sin(tP * 2.3) * 0.014 - nibbleDip

        if (rig.anglerVrmAdapter && rig.anglerVrmAdapter.mode !== 'procedural_fallback') {
          rig.anglerBodyGroup.visible = false
          _anglerMotionParams.dt = clampedDt
          _anglerMotionParams.elapsedSec = swimClockSec
          _anglerMotionParams.gazeYawRad = Math.sin(tP * 0.48) * 0.22
          _anglerMotionParams.gazePitchRad = 0.08 + nibble * 0.06
          _anglerMotionParams.activityPose = nibble > 0.25 ? 'fishing_rod_cast' : 'seated_rest'
          _anglerMotionParams.activityPhase = tP * 1.4
          rig.anglerVrmAdapter.update(_anglerMotionParams)
        }

        const bx = sp.posXZ[0] + sp.bobberOffsetXZ[0]
        const bz = sp.posXZ[1] + sp.bobberOffsetXZ[1]
        for (let k = 0; k < 3; k++) {
          const life = (swimClockSec * 0.42 + rig.phaseSeed * 0.19 + k / 3.0) % 1.0
          const ringRad = 0.16 + life * (0.95 + nibble * 0.35)
          const alpha = (1.0 - life) * (0.62 + nibble * 0.22)
          _swPos.set(bx, sp.waterSurfaceY + 0.025, bz)
          _swQuat.identity()
          _swScale.set(ringRad, 1.0, ringRad)
          _swMat.compose(_swPos, _swQuat, _swScale)
          bobberRippleMesh.setMatrixAt(rRingIdx, _swMat)
          bobberRippleAlpha[rRingIdx] = alpha
          rRingIdx++
        }
      }
      bobberRippleMesh.instanceMatrix.needsUpdate = true
      bobberRippleAttr.needsUpdate = true
    }
  }

  function sampleFishState(
    fishIndex: number,
    out?: VividFishSampleState
  ): VividFishSampleState | null {
    if (fishIndex < 0 || fishIndex >= activeKoiCount) return null
    const slot = allFishSlots[activeSlotIndices[fishIndex]]
    if (out) {
      out.pondId = slot.pond.id
      out.fishIndex = fishIndex
      out.fishX = slot.lastFishX
      out.fishY = slot.lastFishY
      out.fishZ = slot.lastFishZ
      out.yawRad = slot.lastYawRad
      out.shadowX = slot.lastShadowX
      out.shadowY = slot.lastShadowY
      out.shadowZ = slot.lastShadowZ
      out.swimPhase = slot.swimPhase
      return out
    }
    return {
      pondId: slot.pond.id,
      fishIndex,
      fishX: slot.lastFishX,
      fishY: slot.lastFishY,
      fishZ: slot.lastFishZ,
      yawRad: slot.lastYawRad,
      shadowX: slot.lastShadowX,
      shadowY: slot.lastShadowY,
      shadowZ: slot.lastShadowZ,
      swimPhase: slot.swimPhase,
    }
  }

  function dispose(): void {
    for (let i = 0; i < mooredSampanRigs.length; i++) {
      mooredSampanRigs[i].disposeAnglerRig()
    }
    for (let i = 0; i < disposableGeometries.length; i++) {
      disposableGeometries[i].dispose()
    }
    for (let i = 0; i < disposableMaterials.length; i++) {
      disposableMaterials[i].dispose()
    }
    group.clear()
  }

  applyQualityTier(options.initialQualityTier ?? 'high')
  update(0.0, 0.0)

  // Compute tight bounding spheres & re-enable frustum culling on all 19 InstancedMeshes,
  // and freeze static matrices on non-moving pond beds/boulders/reeds/lilies/wakes.
  const staticInstancedPondMeshes: THREE.InstancedMesh[] = [
    eelgrassMesh,
    causticMesh,
    rockFoamCollarMesh,
    swKelpMesh,
    ochreReedsMesh,
    lilyPadMesh,
    lotusBloomMesh,
    celRippleRibbonMesh,
    sampanWakeMesh,
    sampanLanternPoolMesh,
  ]
  for (let i = 0; i < staticInstancedPondMeshes.length; i++) {
    const im = staticInstancedPondMeshes[i]
    if (im.count > 0) {
      im.computeBoundingSphere()
      im.frustumCulled = true
    }
    im.updateMatrix()
    im.matrixAutoUpdate = false
  }
  const dynamicInstancedPondMeshes: THREE.InstancedMesh[] = [
    koiMesh,
    shadowMesh,
    swCarpMesh,
    swCarpShadowMesh,
    deepRayMesh,
    otterMesh,
    otterRippleMesh,
    bobberRippleMesh,
  ]
  for (let i = 0; i < dynamicInstancedPondMeshes.length; i++) {
    const im = dynamicInstancedPondMeshes[i]
    if (im.count > 0) {
      im.computeBoundingSphere()
      if (im.boundingSphere) {
        im.boundingSphere.radius += 24.0
      }
      im.frustumCulled = true
    }
    im.updateMatrix()
    im.matrixAutoUpdate = false
  }
  for (let i = 0; i < group.children.length; i++) {
    const ch = group.children[i]
    if (ch instanceof THREE.Mesh && !(ch instanceof THREE.InstancedMesh)) {
      ch.updateMatrix()
      ch.matrixAutoUpdate = false
    }
  }
  for (let i = 0; i < slackwaterGroup.children.length; i++) {
    const ch = slackwaterGroup.children[i]
    if (ch instanceof THREE.Mesh && !(ch instanceof THREE.InstancedMesh)) {
      ch.updateMatrix()
      ch.matrixAutoUpdate = false
    }
  }
  group.updateMatrix()
  group.matrixAutoUpdate = false
  slackwaterGroup.updateMatrix()
  slackwaterGroup.matrixAutoUpdate = false

  return {
    group,
    get koiCount() {
      return totalKoiCount
    },
    get activeKoiCount() {
      return activeKoiCount
    },
    pondCount: ponds.length,
    slackwaterShoalCount: slackwaterShoals.length,
    mooredSampanCount: mooredSampanRigs.length,
    otterCount: otterSlots.length,
    rayShadowCount: raySlots.length,
    slackwaterCarpCount: totalSwCarpCount,
    manifest,
    koiMesh,
    shadowMesh,
    causticMesh,
    eelgrassMesh,
    applyQualityTier,
    sampleFishState,
    update,
    dispose,
  }
}
