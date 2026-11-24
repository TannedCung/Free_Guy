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
}

export interface GhibliVividPondsManifest {
  readonly version: string
  readonly coordinateSystem: string
  readonly unityCoordinateFlipNote: string
  readonly referenceTargets: ReadonlyArray<string>
  readonly palette: GhibliVividPondsPalette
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

    // 2. Mossy Rim Boulders & Submerged Aqua River Stones (Ref 8 & Ref 9!)
    const boulderCount = pond.mossyBoulderCount
    for (let bIdx = 0; bIdx < boulderCount; bIdx++) {
      const frac = bIdx / Math.max(1, boulderCount)
      const theta = frac * Math.PI * 2.0 + hash11(pIdx * 31.7 + bIdx * 5.3) * 0.26
      // Leave clean opening along the weir crest when weir is enabled
      if (pond.weir.enabled) {
        const dAng = Math.atan2(
          Math.sin(theta - pond.weir.upstreamAngleRad),
          Math.cos(theta - pond.weir.upstreamAngleRad)
        )
        if (Math.abs(dAng) < pond.weir.arcSpanRad * 0.44) continue
      }
      // On cove shoals, cluster boulders along the shoreward arc + scattered emergent shoal rocks
      if (pond.isCoveShoal && bIdx % 3 === 1 && Math.cos(theta - pond.celShadowAngleRad) < -0.25) {
        continue
      }

      const contour = samplePondContourRadius(theta, pond.shapeLobeAmp, seedPhase)
      const uRing = 0.95 + hash11(pIdx * 17.3 + bIdx * 11.9) * 0.20
      const lx = Math.cos(theta) * rx * contour * uRing
      const lz = Math.sin(theta) * rz * contour * uRing
      const wx = pond.centerXZ[0] + lx * cosY + lz * sinY
      const wz = pond.centerXZ[1] - lx * sinY + lz * cosY

      const bRad = 0.36 + hash11(pIdx * 43.1 + bIdx * 7.7) * 0.44
      const rockGeo = new THREE.IcosahedronGeometry(bRad, 1)
      const nonIdx = rockGeo.index ? rockGeo.toNonIndexed() : rockGeo
      if (nonIdx !== rockGeo) {
        rockGeo.dispose()
      }
      const pAttr = nonIdx.attributes.position
      const nAttr = nonIdx.attributes.normal
      const cArr = new Float32Array(pAttr.count * 3)
      for (let vi = 0; vi < pAttr.count; vi++) {
        const ny = nAttr.getY(vi)
        if (ny > 0.36) {
          colTmp.copy(colRockLight).lerp(colMossCap, clamp01((ny - 0.36) * 1.45))
        } else {
          colTmp.copy(colRockWarm).lerp(colRockLight, clamp01(ny * 0.5 + 0.5) * 0.55)
        }
        cArr[vi * 3] = colTmp.r
        cArr[vi * 3 + 1] = colTmp.g
        cArr[vi * 3 + 2] = colTmp.b
      }
      nonIdx.setAttribute('color', new THREE.BufferAttribute(cArr, 3))

      eulerTmp.set(
        hash11(bIdx * 3.1 + pIdx) * 0.35,
        theta + hash11(bIdx * 9.2) * 1.4,
        hash11(bIdx * 5.7) * 0.35
      )
      quatTmp.setFromEuler(eulerTmp)
      const baseRockY = pond.waterSurfaceY - 0.08 + hash11(bIdx * 13.7 + pIdx) * 0.18
      posTmp.set(wx, baseRockY, wz)
      scaleTmp.set(
        1.15 + hash11(bIdx * 2.3) * 0.45,
        0.66 + hash11(bIdx * 4.1) * 0.30,
        0.95 + hash11(bIdx * 6.7) * 0.40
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
        koiMesh.visible = false
        shadowMesh.visible = false
        causticMesh.visible = false
        eelgrassMesh.visible = false
        return
      }
    }

    _sunDirScratch.copy(sharedUniforms.uSunDirection.value)
    if (_sunDirScratch.lengthSq() < 1e-6) {
      _sunDirScratch.set(0.54, 0.72, 0.43)
    }
    _sunDirScratch.normalize()

    const dayFactor = clamp01(sharedUniforms.uDayFactor.value)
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

  return {
    group,
    get koiCount() {
      return totalKoiCount
    },
    get activeKoiCount() {
      return activeKoiCount
    },
    pondCount: ponds.length,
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
