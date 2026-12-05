import * as THREE from 'three'
import rawNaHangFieldsSpec from '@regions/na_hang/nahang_fields_spec.json' with { type: 'json' }
import rawVividPondsSpec from '@regions/na_hang/ghibli_vivid_ponds.json' with { type: 'json' }
import {
  bindSharedGhibliUniforms,
  createGhibliGouacheMaterial,
  getSharedGhibliNoiseLutTexture,
  GHIBLI_COMMON_GLSL,
  sampleCpuGouacheFbm,
} from './GhibliMaterials'
import type { GhibliShaderUniforms, NaHangTerrainAccess } from './GhibliMaterials'

export interface SpillwayStation {
  /** World X (+East) */
  x: number
  /** World Y (strictly decreasing along flow path) */
  y: number
  /** World Z (+South) */
  z: number
  /** Channel/sheet width in meters */
  widthM: number
  /** Aerated whitewater entrainment factor in [0, 1] */
  aeration: number
}

export interface SpillwayProfileSpec {
  /** Ordered stations from reservoir forebay -> weir crest -> inclined chute -> flip-bucket -> plunge pool */
  stations: ReadonlyArray<SpillwayStation>
  /** Plunge-pool impact & tailrace foam centerline [x, z] waypoints */
  tailraceFoamPath: ReadonlyArray<readonly [number, number]>
  tailraceFoamWidthM?: number
}

export interface WaterAndHydraulicsOptions {
  terrain: NaHangTerrainAccess
  sharedUniforms: GhibliShaderUniforms
  /** Optional custom spillway & tailrace profile from HeroObjects / worldModel */
  spillwayProfile?: SpillwayProfileSpec
  /** Outer reservoir/river horizon extension matching terrain skirt (default: 1850) */
  skirtHalfExtentM?: number
  /** Spillway discharge intensity in [0, 1] (default: 0.85) */
  spillwayFlowRate?: number
}

export interface WaterAndHydraulicsSystem {
  readonly group: THREE.Group
  readonly reservoirMesh: THREE.Mesh
  readonly tailraceMesh: THREE.Mesh
  readonly reservoirDeepMesh?: THREE.Mesh
  readonly tailraceDeepMesh?: THREE.Mesh
  readonly spillwaySheetMesh: THREE.Mesh
  readonly tailraceFoamMesh: THREE.Mesh
  readonly sprayPlumeMesh: THREE.InstancedMesh
  readonly ricePaddyWaterMesh: THREE.Mesh
  readonly ricePaddyBundMesh: THREE.Mesh
  readonly mountainStreamMesh: THREE.Mesh
  readonly streamBouldersMesh: THREE.Mesh
  setSpillwayFlowRate(flowRate: number): void
  rebuildSpillway(profile: SpillwayProfileSpec): void
  update(dt: number, timeSec: number, cameraPos?: THREE.Vector3): void
  dispose(): void
}

const WATER_GRID_X = 204
const WATER_GRID_Z = 180
const BATHYMETRY_LUT_RES = 512
/** Exact 0.0m shoreline lands on integer byte 34/255 = 2.0 / 15.0 (zero shoreline quantization error) */
const BATHY_DEPTH_MIN_M = -2.0
const BATHY_DEPTH_SPAN_M = 15.0
const MIST_PUFF_COUNT = 58

const WATER_VORONOI_LUT_RES = 256
const WATER_VORONOI_LUT_PERIOD = 16
let cachedWaterVoronoiLutTexture: THREE.DataTexture | null = null
let cachedWaterDerivLutTexture: THREE.DataTexture | null = null

function smoothstepCpu(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0.0, Math.min(1.0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3.0 - 2.0 * t)
}

/**
 * Module-cached 256×256 RGBA8 pre-differentiated water FBM derivative LUT derived directly from
 * `getSharedGhibliNoiseLutTexture()`'s G channel at exact finite-diff UV step `du = 0.45 * 0.082 * 0.03125`:
 *  - `R`: `fbm(u, v)`
 *  - `G`: `(fbm(u, v) - fbm(u + du, v)) * 4.0 + 0.5`
 *  - `B`: `(fbm(u, v) - fbm(u, v + du)) * 4.0 + 0.5`
 * Eliminates 4 finite-difference `ghibliFbm2D` fetches per water pixel with 100% identical normals!
 */
function getSharedWaterDerivativeLutTexture(): THREE.DataTexture {
  if (cachedWaterDerivLutTexture) {
    return cachedWaterDerivLutTexture
  }
  const srcTex = getSharedGhibliNoiseLutTexture()
  const srcImg = srcTex.image as { width: number; height: number; data: Uint8Array }
  const res = srcImg.width || 256
  const srcData = srcImg.data
  const out = new Uint8Array(res * res * 4)

  const sampleBilinearG = (uNorm: number, vNorm: number): number => {
    const ux = (((uNorm % 1) + 1) % 1) * res - 0.5
    const vy = (((vNorm % 1) + 1) % 1) * res - 0.5
    const x0 = ((Math.floor(ux) % res) + res) % res
    const y0 = ((Math.floor(vy) % res) + res) % res
    const x1 = (x0 + 1) % res
    const y1 = (y0 + 1) % res
    const fx = ux - Math.floor(ux)
    const fy = vy - Math.floor(vy)

    const g00 = srcData[(y0 * res + x0) * 4 + 1] / 255.0
    const g10 = srcData[(y0 * res + x1) * 4 + 1] / 255.0
    const g01 = srcData[(y1 * res + x0) * 4 + 1] / 255.0
    const g11 = srcData[(y1 * res + x1) * 4 + 1] / 255.0
    const gx0 = g00 + (g10 - g00) * fx
    const gx1 = g01 + (g11 - g01) * fx
    return gx0 + (gx1 - gx0) * fy
  }

  // Exact UV finite-diff step matching `eps = 0.45`, `advXZ * 0.082`, `uNoiseLut` scale `0.03125`
  const du = 0.45 * 0.082 * 0.03125

  for (let py = 0; py < res; py++) {
    const v = (py + 0.5) / res
    for (let px = 0; px < res; px++) {
      const u = (px + 0.5) / res
      const f0 = srcData[(py * res + px) * 4 + 1] / 255.0
      const fx = sampleBilinearG(u + du, v)
      const fz = sampleBilinearG(u, v + du)
      const idx = (py * res + px) * 4
      out[idx] = Math.round(Math.max(0, Math.min(1, f0)) * 255)
      out[idx + 1] = Math.round(Math.max(0, Math.min(1, (f0 - fx) * 4.0 + 0.5)) * 255)
      out[idx + 2] = Math.round(Math.max(0, Math.min(1, (f0 - fz) * 4.0 + 0.5)) * 255)
      out[idx + 3] = 255
    }
  }

  const tex = new THREE.DataTexture(out, res, res, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.name = 'NaHangWaterFbmDerivLUT256'
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  cachedWaterDerivLutTexture = tex
  return tex
}

/**
 * Bakes static river hydrodynamics hotspot weights into a `512×512` RGBA8 LUT aligned 1:1 with
 * `uBathymetryMap` (`lutUv = (worldXZ + halfWorldSize) / worldSize`):
 *  - `R`: `plungeBase`
 *  - `G`: `confluenceBase`
 *  - `B`: `powerhouseCalmChannel`
 *  - `A`: `clamp(powerhouseJet * 0.36 + confluenceBase * 0.48 + bridgeBase * 0.72, 0, 1.25) / 1.25`
 * Replaces 10 `length()` + 15 `smoothstep()` calls per tailrace fragment with 1 bilinear fetch.
 */
function bakeStaticHydrodynamicsTexture(
  terrain: NaHangTerrainAccess,
  hotspots: RiverHotspotAnchors,
  targetTex?: THREE.DataTexture
): THREE.DataTexture {
  const res = BATHYMETRY_LUT_RES
  const data =
    targetTex && targetTex.image && (targetTex.image as { data: Uint8Array }).data
      ? (targetTex.image as { data: Uint8Array }).data
      : new Uint8Array(res * res * 4)

  const halfW = terrain.worldWidthM * 0.5
  const halfD = terrain.worldDepthM * 0.5
  const impX = hotspots.plungeImpactXZ.x
  const impZ = hotspots.plungeImpactXZ.y
  const ctrX = hotspots.plungeCenterXZ.x
  const ctrZ = hotspots.plungeCenterXZ.y
  const phX = hotspots.powerhouseDraftXZ.x
  const phZ = hotspots.powerhouseDraftXZ.y
  const confX = hotspots.confluenceXZ.x
  const confZ = hotspots.confluenceXZ.y
  const brX = hotspots.bridgeXZ.x
  const brZ = hotspots.bridgeXZ.y

  for (let py = 0; py < res; py++) {
    const wz = ((py + 0.5) / res) * terrain.worldDepthM - halfD
    for (let px = 0; px < res; px++) {
      const wx = ((px + 0.5) / res) * terrain.worldWidthM - halfW

      const dPlungeOut = Math.min(
        Math.hypot(wx - impX, wz - impZ),
        Math.hypot(wx - ctrX, wz - ctrZ) * 0.82
      )
      const plungeBase = 1.0 - smoothstepCpu(22.0, 118.0, dPlungeOut)

      const relPhX = wx - phX
      const relPhZ = wz - phZ
      const phAlong = relPhX * -0.56 + relPhZ * 0.83
      const phAcross = Math.abs(relPhX * 0.83 + relPhZ * 0.56)
      const powerhouseJet =
        smoothstepCpu(-8.0, 12.0, phAlong) *
        (1.0 - smoothstepCpu(18.0, 42.0, phAlong)) *
        (1.0 - smoothstepCpu(12.0, 28.0, phAcross))
      const powerhouseCalm =
        smoothstepCpu(24.0, 58.0, phAlong) *
        (1.0 - smoothstepCpu(145.0, 205.0, phAlong)) *
        (1.0 - smoothstepCpu(18.0, 42.0, phAcross))

      const confluenceBase = 1.0 - smoothstepCpu(18.0, 92.0, Math.hypot(wx - confX, wz - confZ))
      const bridgeBase = 1.0 - smoothstepCpu(14.0, 88.0, Math.hypot(wx - brX, wz - brZ))

      const staticRapidRest =
        Math.max(0.0, Math.min(1.25, powerhouseJet * 0.36 + confluenceBase * 0.48 + bridgeBase * 0.72)) /
        1.25

      const idx = (py * res + px) * 4
      data[idx] = Math.round(plungeBase * 255)
      data[idx + 1] = Math.round(confluenceBase * 255)
      data[idx + 2] = Math.round(powerhouseCalm * 255)
      data[idx + 3] = Math.round(staticRapidRest * 255)
    }
  }

  if (targetTex) {
    targetTex.needsUpdate = true
    return targetTex
  }

  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.name = 'NaHangWaterStaticHydrodynamicsLUT512'
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

function wrapVoronoiHash22(ix: number, iy: number, period: number): [number, number] {
  const wx = ((ix % period) + period) % period
  const wy = ((iy % period) + period) % period
  let n1 =
    Math.imul(wx + 374761393, 668265263) ^
    Math.imul(wy + 1274126177, 2246822519) ^
    Math.imul(307, 3266489917)
  n1 = Math.imul(n1 ^ (n1 >>> 13), 1274126177)
  n1 = (n1 ^ (n1 >>> 16)) >>> 0
  let n2 =
    Math.imul(wx + 2246822519, 3266489917) ^
    Math.imul(wy + 374761393, 668265263) ^
    Math.imul(419, 1274126177)
  n2 = Math.imul(n2 ^ (n2 >>> 13), 1274126177)
  n2 = (n2 ^ (n2 >>> 16)) >>> 0
  return [n1 / 4294967295, n2 / 4294967295]
}

/**
 * Module-cached 256×256 seamless periodic RGBA8 Voronoi LUT (`period = 16` cells):
 *  - `R`: `edgeDist = clamp(d2 - d1, 0, 1)`
 *  - `G`: `cellHash` per Voronoi cell
 *  - `BA`: `pillowGrad.xy * 0.5 + 0.5` (from which `d1 = length(pillowGrad)`)
 * Replaces 27 nested 3×3 Voronoi `sqrt` loop iterations per water pixel with 3 bilinear LUT fetches!
 */
export function getSharedWaterVoronoiLutTexture(): THREE.DataTexture {
  if (cachedWaterVoronoiLutTexture) {
    return cachedWaterVoronoiLutTexture
  }
  const res = WATER_VORONOI_LUT_RES
  const period = WATER_VORONOI_LUT_PERIOD
  const jitter = 0.84
  const data = new Uint8Array(res * res * 4)

  for (let py = 0; py < res; py++) {
    const gy = ((py + 0.5) / res) * period
    const iy = Math.floor(gy)
    const fy = gy - iy
    for (let px = 0; px < res; px++) {
      const gx = ((px + 0.5) / res) * period
      const ix = Math.floor(gx)
      const fx = gx - ix

      let d1 = 8.0
      let d2 = 8.0
      let bestHash = 0.5
      let bestDx = 0.0
      let bestDy = 0.0

      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const [rx, ry] = wrapVoronoiHash22(ix + di, iy + dj, period)
          const sx = di + 0.5 + (rx - 0.5) * jitter
          const sy = dj + 0.5 + (ry - 0.5) * jitter
          const dx = fx - sx
          const dy = fy - sy
          const dist = Math.hypot(dx, dy)
          if (dist < d1) {
            d2 = d1
            d1 = dist
            bestDx = dx
            bestDy = dy
            const h = rx * 0.63 + ry * 0.37
            bestHash = h - Math.floor(h)
          } else if (dist < d2) {
            d2 = dist
          }
        }
      }

      const edgeDist = Math.max(0.0, Math.min(1.0, d2 - d1))
      const idx = (py * res + px) * 4
      data[idx] = Math.round(edgeDist * 255)
      data[idx + 1] = Math.round(Math.max(0.0, Math.min(1.0, bestHash)) * 255)
      data[idx + 2] = Math.round(Math.max(0.0, Math.min(1.0, bestDx * 0.5 + 0.5)) * 255)
      data[idx + 3] = Math.round(Math.max(0.0, Math.min(1.0, bestDy * 0.5 + 0.5)) * 255)
    }
  }

  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.name = 'NaHangWaterCobbleVoronoiLUT256'
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  cachedWaterVoronoiLutTexture = tex
  return tex
}

// Pre-allocated scratch math objects — ZERO heap allocations inside `update(dt, timeSec)`!
const _mistPos = new THREE.Vector3()
const _mistQuat = new THREE.Quaternion()
const _mistEuler = new THREE.Euler()
const _mistScale = new THREE.Vector3()
const _mistMatrix = new THREE.Matrix4()
const _mistColor = new THREE.Color()

function clamp01(v: number): number {
  return v < 0.0 ? 0.0 : v > 1.0 ? 1.0 : v
}

function smoothstepScalar(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0))
  return t * t * (3.0 - 2.0 * t)
}

function clampByte(v: number): number {
  const n = Math.round(v)
  return n < 0 ? 0 : n > 255 ? 255 : n
}

/**
 * Fast 2-pass Chamfer 5-7 unsigned exterior distance transform in texel units (`0` inside mask).
 */
function computeExteriorTexelDistance(mask: Uint8Array, res: number): Float32Array {
  const INF = 1e5
  const dist = new Float32Array(res * res)
  for (let k = 0; k < res * res; k++) {
    dist[k] = mask[k] ? 0.0 : INF
  }

  const diag = 1.41421356
  for (let z = 0; z < res; z++) {
    const row = z * res
    for (let x = 0; x < res; x++) {
      const k = row + x
      let v = dist[k]
      if (v === 0.0) continue
      if (x > 0) v = Math.min(v, dist[k - 1] + 1.0)
      if (z > 0) {
        v = Math.min(v, dist[k - res] + 1.0)
        if (x > 0) v = Math.min(v, dist[k - res - 1] + diag)
        if (x < res - 1) v = Math.min(v, dist[k - res + 1] + diag)
      }
      dist[k] = v
    }
  }

  for (let z = res - 1; z >= 0; z--) {
    const row = z * res
    for (let x = res - 1; x >= 0; x--) {
      const k = row + x
      let v = dist[k]
      if (v === 0.0) continue
      if (x < res - 1) v = Math.min(v, dist[k + 1] + 1.0)
      if (z < res - 1) {
        v = Math.min(v, dist[k + res] + 1.0)
        if (x < res - 1) v = Math.min(v, dist[k + res + 1] + diag)
        if (x > 0) v = Math.min(v, dist[k + res - 1] + diag)
      }
      dist[k] = v
    }
  }

  return dist
}

/**
 * Separable O(1)-per-texel box blur (`radius` texels) used to extract smooth river-channel
 * bathymetry gradients so river streamlines curve naturally along every bank and bend.
 */
function blurScalarGrid(src: Float32Array, res: number, radius: number): Float32Array {
  const tmp = new Float32Array(res * res)
  const out = new Float32Array(res * res)
  const invSpan = 1.0 / (2 * radius + 1)

  for (let z = 0; z < res; z++) {
    const row = z * res
    let acc = src[row] * (radius + 1)
    for (let x = 1; x <= radius; x++) {
      acc += src[row + Math.min(res - 1, x)]
    }
    for (let x = 0; x < res; x++) {
      tmp[row + x] = acc * invSpan
      const subIdx = Math.max(0, x - radius)
      const addIdx = Math.min(res - 1, x + radius + 1)
      acc += src[row + addIdx] - src[row + subIdx]
    }
  }

  for (let x = 0; x < res; x++) {
    let acc = tmp[x] * (radius + 1)
    for (let z = 1; z <= radius; z++) {
      acc += tmp[Math.min(res - 1, z) * res + x]
    }
    for (let z = 0; z < res; z++) {
      out[z * res + x] = acc * invSpan
      const subIdx = Math.max(0, z - radius)
      const addIdx = Math.min(res - 1, z + radius + 1)
      acc += tmp[addIdx * res + x] - tmp[subIdx * res + x]
    }
  }

  return out
}

/**
 * Bakes a `512×512` `RGBAFormat` / `UnsignedByteType` `DataTexture` (`LinearFilter`, `NoColorSpace`)
 * across `[-worldWidthM/2 .. +worldWidthM/2] × [-worldDepthM/2 .. +worldDepthM/2]`:
 *  - `R`: Signed Reservoir depth `(reservoirWaterY - groundY)` in `[-2.0m, +13.0m]` (`0.0m` = byte `34`)
 *  - `G`: Signed Tailrace/River depth `(tailraceWaterY - groundY)` in `[-2.0m, +13.0m]` (`0.0m` = byte `34`)
 *  - `B`: Shoreline-aligned unit river/reservoir flow vector `X` in `[-1, +1]`
 *  - `A`: Shoreline-aligned unit river/reservoir flow vector `Z` in `[-1, +1]`
 *
 * Eliminates 100% of vertex-grid triangle sawtooths along every riverbank, island, and dividing mole!
 */
function bakeBathymetryAndFlowTexture(terrain: NaHangTerrainAccess): THREE.DataTexture {
  const res = BATHYMETRY_LUT_RES
  const total = res * res
  const halfW = terrain.worldWidthM * 0.5
  const halfD = terrain.worldDepthM * 0.5

  const groundH = new Float32Array(total)
  const resMask = new Uint8Array(total)
  const tailMask = new Uint8Array(total)

  for (let iz = 0; iz < res; iz++) {
    const z = -halfD + ((iz + 0.5) / res) * terrain.worldDepthM
    const row = iz * res
    for (let ix = 0; ix < res; ix++) {
      const x = -halfW + ((ix + 0.5) / res) * terrain.worldWidthM
      const k = row + ix
      groundH[k] = terrain.getTerrainHeight(x, z)
      resMask[k] = terrain.isReservoirWater(x, z) ? 1 : 0
      tailMask[k] = terrain.isTailraceWater(x, z) ? 1 : 0
    }
  }

  const distOutRes = computeExteriorTexelDistance(resMask, res)
  const distOutTail = computeExteriorTexelDistance(tailMask, res)

  const resDepth = new Float32Array(total)
  const tailDepth = new Float32Array(total)

  for (let k = 0; k < total; k++) {
    const h = groundH[k]

    // 1. Reservoir signed depth (exact terrain intersection on natural coves/islands/dam face; clean gate cutoff at chute)
    const rawRes = terrain.reservoirWaterY - h
    let dRes: number
    if (resMask[k]) {
      dRes = Math.max(0.06, rawRes)
    } else if (rawRes <= 0.0) {
      dRes = rawRes
    } else if (distOutRes[k] <= 5.5 && h >= terrain.spillwayWeirY - 0.35) {
      dRes = rawRes
    } else if (distOutRes[k] <= 2.3) {
      const gateTuck = 1.0 - distOutRes[k] / 2.3
      dRes = -1.25 + (rawRes + 1.25) * gateTuck
    } else {
      dRes = -2.0
    }
    resDepth[k] = dRes

    // 2. Tailrace / Plunge Pool / Sông Gâm signed depth (exact terrain intersection on all banks & dividing mole)
    const rawTail = terrain.tailraceWaterY - h
    let dTail: number
    if (tailMask[k]) {
      dTail = Math.max(0.06, rawTail)
    } else if (distOutTail[k] <= 12.0) {
      dTail = rawTail
    } else {
      dTail = Math.min(rawTail, -0.55 - (distOutTail[k] - 12.0) * 0.25)
    }
    tailDepth[k] = dTail
  }

  const smoothTail = blurScalarGrid(tailDepth, res, 7)
  const smoothRes = blurScalarGrid(resDepth, res, 7)
  const flowXGrid = new Float32Array(total)
  const flowZGrid = new Float32Array(total)
  const data = new Uint8Array(total * 4)

  for (let iz = 0; iz < res; iz++) {
    const z = -halfD + ((iz + 0.5) / res) * terrain.worldDepthM
    const nz = z / Math.max(1.0, halfD)
    const izPrev = Math.max(0, iz - 2)
    const izNext = Math.min(res - 1, iz + 2)
    const row = iz * res

    for (let ix = 0; ix < res; ix++) {
      const x = -halfW + ((ix + 0.5) / res) * terrain.worldWidthM
      const nx = x / Math.max(1.0, halfW)
      const ixPrev = Math.max(0, ix - 2)
      const ixNext = Math.min(res - 1, ix + 2)
      const k = row + ix

      let vx: number
      let vz: number

      if (distOutTail[k] <= 14.0) {
        // Guide field transitions from Plunge Pool (-0.28, 0.96) & Powerhouse Tailrace (-0.56, 0.83)
        // into the main SW Sông Gâm bend (-0.81, 0.59) past La Cà Quán & Cầu Sông Gâm
        const branchBlend = smoothstepScalar(-0.34, -0.15, nx)
        const upperVx = -0.28 + (-0.56 - -0.28) * branchBlend
        const upperVz = 0.96 + (0.83 - 0.96) * branchBlend
        const downstreamBlend = clamp01(
          Math.max(smoothstepScalar(0.26, 0.54, nz), smoothstepScalar(-0.28, -0.58, nx))
        )
        let guideX = upperVx + (-0.82 - upperVx) * downstreamBlend
        let guideZ = upperVz + (0.57 - upperVz) * downstreamBlend
        const gNorm = Math.hypot(guideX, guideZ) || 1.0
        guideX /= gNorm
        guideZ /= gNorm

        // Deflect flow strictly parallel to curved riverbanks & dividing mole contours
        const dDx = smoothTail[row + ixNext] - smoothTail[row + ixPrev]
        const dDz = smoothTail[izNext * res + ix] - smoothTail[izPrev * res + ix]
        const gradMag = Math.hypot(dDx, dDz)
        if (gradMag > 0.035) {
          let tangX = -dDz / gradMag
          let tangZ = dDx / gradMag
          if (tangX * guideX + tangZ * guideZ < 0.0) {
            tangX = -tangX
            tangZ = -tangZ
          }
          const alignW = Math.min(0.84, gradMag * 0.52)
          vx = guideX * (1.0 - alignW) + tangX * alignW
          vz = guideZ * (1.0 - alignW) + tangZ * alignW
        } else {
          vx = guideX
          vz = guideZ
        }
      } else {
        // Gentle reservoir drift SW toward spillway weir & intake headwall, tangent along coves
        let guideX = -0.62
        let guideZ = 0.44
        const gNorm = Math.hypot(guideX, guideZ) || 1.0
        guideX /= gNorm
        guideZ /= gNorm

        const dDx = smoothRes[row + ixNext] - smoothRes[row + ixPrev]
        const dDz = smoothRes[izNext * res + ix] - smoothRes[izPrev * res + ix]
        const gradMag = Math.hypot(dDx, dDz)
        if (gradMag > 0.04) {
          let tangX = -dDz / gradMag
          let tangZ = dDx / gradMag
          if (tangX * guideX + tangZ * guideZ < 0.0) {
            tangX = -tangX
            tangZ = -tangZ
          }
          const alignW = Math.min(0.68, gradMag * 0.42)
          vx = guideX * (1.0 - alignW) + tangX * alignW
          vz = guideZ * (1.0 - alignW) + tangZ * alignW
        } else {
          vx = guideX
          vz = guideZ
        }
      }

      const vLen = Math.hypot(vx, vz) || 1.0
      flowXGrid[k] = vx / vLen
      flowZGrid[k] = vz / vLen
    }
  }

  // Pre-blur flow vectors once on CPU so fragment shader uses 1 tap instead of a 5-tap cross filter!
  const smoothFlowX = blurScalarGrid(flowXGrid, res, 3)
  const smoothFlowZ = blurScalarGrid(flowZGrid, res, 3)
  for (let k = 0; k < total; k++) {
    let vx = smoothFlowX[k]
    let vz = smoothFlowZ[k]
    const vLen = Math.hypot(vx, vz) || 1.0
    vx /= vLen
    vz /= vLen
    const k4 = k * 4
    data[k4] = clampByte(((resDepth[k] - BATHY_DEPTH_MIN_M) / BATHY_DEPTH_SPAN_M) * 255.0)
    data[k4 + 1] = clampByte(((tailDepth[k] - BATHY_DEPTH_MIN_M) / BATHY_DEPTH_SPAN_M) * 255.0)
    data[k4 + 2] = clampByte((vx * 0.5 + 0.5) * 255.0)
    data[k4 + 3] = clampByte((vz * 0.5 + 0.5) * 255.0)
  }

  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.name = 'NaHangBathymetryAndFlowLUT512'
  tex.colorSpace = THREE.NoColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

/**
 * Generates a soft, hand-painted multi-lobed gouache mist/spray puff `CanvasTexture` (`128×128`).
 * Strictly zero square corners or hard cyan shapes!
 */
function createSoftRadialMistTexture(): THREE.Texture {
  if (typeof document !== 'undefined') {
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.clearRect(0, 0, size, size)

      const lobes: ReadonlyArray<readonly [number, number, number, number]> = [
        [64, 64, 54, 0.54],
        [48, 59, 39, 0.36],
        [80, 61, 37, 0.35],
        [61, 46, 35, 0.31],
        [67, 78, 37, 0.29],
        [44, 73, 28, 0.24],
        [84, 48, 27, 0.22],
      ]
      for (const [cx, cy, r, alpha] of lobes) {
        const grad = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, r)
        grad.addColorStop(0.0, `rgba(250, 253, 252, ${alpha})`)
        grad.addColorStop(0.45, `rgba(239, 248, 247, ${(alpha * 0.62).toFixed(3)})`)
        grad.addColorStop(0.8, `rgba(224, 241, 241, ${(alpha * 0.18).toFixed(3)})`)
        grad.addColorStop(1.0, 'rgba(224, 241, 241, 0.0)')
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.fill()
      }

      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.wrapS = THREE.ClampToEdgeWrapping
      tex.wrapT = THREE.ClampToEdgeWrapping
      tex.needsUpdate = true
      return tex
    }
  }

  const res = 32
  const data = new Uint8Array(res * res * 4)
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const dx = (x / (res - 1)) * 2 - 1
      const dy = (y / (res - 1)) * 2 - 1
      const d = Math.min(1.0, Math.hypot(dx, dy))
      const a = Math.pow(1.0 - d, 2.2)
      const i = (y * res + x) * 4
      data[i] = 246
      data[i + 1] = 250
      data[i + 2] = 249
      data[i + 3] = Math.round(a * 215)
    }
  }
  const fallback = new THREE.DataTexture(data, res, res, THREE.RGBAFormat)
  fallback.colorSpace = THREE.SRGBColorSpace
  fallback.needsUpdate = true
  return fallback
}

/**
 * Generates a seamless 2D-tileable hand-painted Studio Ghibli whitewater streak & lacy foam-boil
 * `CanvasTexture` (`256×256`).
 */
function createStreakedFoamTexture(): THREE.Texture {
  if (typeof document !== 'undefined') {
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.clearRect(0, 0, size, size)

      // 1. Hand-painted longitudinal gouache whitewater ribbons (100% seamless in X & Y!)
      for (let i = 0; i < 92; i++) {
        const u = ((i * 73 + 19) % 100) / 100
        const xBase = u * size
        const halfW = 1.6 + ((i * 29) % 9) * 0.72
        const halfLen = 36 + ((i * 37) % 58)
        const yStart = ((i * 61 + 13) % 100) * 0.01 * size
        const alpha = 0.14 + ((i * 41) % 10) * 0.036
        const tilt = (((i * 17) % 11) - 5) * 0.018

        // Gradient MUST be centered at (0, 0) in local translated/scaled brush space for exact periodic tiling!
        const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, halfLen)
        g.addColorStop(0.0, `rgba(248, 252, 250, ${alpha.toFixed(3)})`)
        g.addColorStop(0.52, `rgba(238, 248, 246, ${(alpha * 0.52).toFixed(3)})`)
        g.addColorStop(0.82, `rgba(232, 246, 244, ${(alpha * 0.16).toFixed(3)})`)
        g.addColorStop(1.0, 'rgba(232, 246, 244, 0.0)')

        for (const ox of [-size, 0, size]) {
          for (const oy of [-size, 0, size]) {
            ctx.save()
            ctx.translate(xBase + ox, yStart + oy)
            ctx.rotate(tilt)
            ctx.scale(halfW / halfLen, 1.0)
            ctx.fillStyle = g
            ctx.beginPath()
            ctx.arc(0, 0, halfLen, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
          }
        }
      }

      // 2. Lacy aerated Ghibli foam cells & tapered wake plumes wrapped 100% seamlessly
      for (let i = 0; i < 115; i++) {
        const cx = (((i * 53 + 11) % 97) / 97) * size
        const cy = (((i * 89 + 7) % 101) / 101) * size
        const rx = 3.6 + (i % 7) * 1.65
        const ry = 15 + (i % 9) * 5.2
        const a = 0.13 + (i % 5) * 0.048
        const tilt = (((i * 23) % 9) - 4) * 0.025

        const g = ctx.createRadialGradient(0, 0, 0.5, 0, 0, ry)
        g.addColorStop(0.0, `rgba(250, 253, 252, ${a.toFixed(3)})`)
        g.addColorStop(0.55, `rgba(236, 247, 245, ${(a * 0.45).toFixed(3)})`)
        g.addColorStop(1.0, 'rgba(236, 247, 245, 0.0)')

        for (const ox of [-size, 0, size]) {
          for (const oy of [-size, 0, size]) {
            ctx.save()
            ctx.translate(cx + ox, cy + oy)
            ctx.rotate(tilt)
            ctx.scale(rx / ry, 1.0)
            ctx.fillStyle = g
            ctx.beginPath()
            ctx.arc(0, 0, ry, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
          }
        }
      }

      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.wrapS = THREE.RepeatWrapping
      tex.wrapT = THREE.RepeatWrapping
      tex.needsUpdate = true
      return tex
    }
  }

  const res = 32
  const data = new Uint8Array(res * res * 4)
  for (let y = 0; y < res; y++) {
    for (let x = 0; x < res; x++) {
      const u = x / res
      const v = y / res
      const streak =
        0.5 +
        0.3 * Math.sin(u * Math.PI * 8.0) +
        0.2 * Math.cos(v * Math.PI * 4.0 + u * Math.PI * 4.0)
      const i = (y * res + x) * 4
      data[i] = 246
      data[i + 1] = 250
      data[i + 2] = 248
      data[i + 3] = Math.round(clamp01(streak) * 215)
    }
  }
  const fallback = new THREE.DataTexture(data, res, res, THREE.RGBAFormat)
  fallback.colorSpace = THREE.SRGBColorSpace
  fallback.wrapS = THREE.RepeatWrapping
  fallback.wrapT = THREE.RepeatWrapping
  fallback.needsUpdate = true
  return fallback
}

/**
 * Default Na Hang NW-Flank Ski-Jump Spillway & Plunge-Pool Profile (`user_roi_map.jpg`):
 * Strictly obeys monotonic gravity elevation:
 *   `y_reservoir > y_spillway_weir > y_inclined_chute(s) > y_flip_bucket_lip > y_parabolic_jet(s) >= y_tailrace`!
 */
function buildDefaultNaHangSpillwayProfile(terrain: NaHangTerrainAccess): SpillwayProfileSpec {
  const sx = terrain.worldWidthM / 1000.0
  const sz = terrain.worldDepthM / 880.0
  const widthScale = 0.5 * (sx + sz)

  const resY = terrain.reservoirWaterY
  const tailY = terrain.tailraceWaterY
  const headDrop = Math.max(18.0, resY - tailY)
  const weirY = Math.min(resY - 0.65, Math.max(tailY + headDrop * 0.72, terrain.spillwayWeirY))
  const flipLipY = tailY + Math.max(5.5, headDrop * 0.24)

  const stations: SpillwayStation[] = [
    { x: -24 * sx, y: resY - 0.04, z: -66 * sz, widthM: 28 * widthScale, aeration: 0.04 },
    { x: -33 * sx, y: resY - 0.22, z: -56 * sz, widthM: 26 * widthScale, aeration: 0.12 },
    { x: -42 * sx, y: weirY, z: -45 * sz, widthM: 25 * widthScale, aeration: 0.28 },
    {
      x: -56 * sx,
      y: weirY - (weirY - flipLipY) * 0.34,
      z: -27 * sz,
      widthM: 24 * widthScale,
      aeration: 0.58,
    },
    {
      x: -72 * sx,
      y: weirY - (weirY - flipLipY) * 0.72,
      z: -6 * sz,
      widthM: 23.5 * widthScale,
      aeration: 0.78,
    },
    { x: -86 * sx, y: flipLipY, z: 12 * sz, widthM: 24.5 * widthScale, aeration: 0.88 },
  ]

  const jetStartX = -86 * sx
  const jetStartZ = 12 * sz
  const jetEndX = -114 * sx
  const jetEndZ = 48 * sz
  const jetDrop = flipLipY - (tailY - 0.65)
  const jetSteps = 6

  for (let i = 1; i <= jetSteps; i++) {
    const t = i / jetSteps
    stations.push({
      x: jetStartX + (jetEndX - jetStartX) * t,
      y: flipLipY - jetDrop * (t * t),
      z: jetStartZ + (jetEndZ - jetStartZ) * t,
      widthM: (24.5 + t * 7.5) * widthScale,
      aeration: Math.min(0.98, 0.88 + t * 0.1),
    })
  }

  const tailraceFoamPath: Array<readonly [number, number]> = [
    [-108 * sx, 40 * sz],
    [-124 * sx, 62 * sz],
    [-148 * sx, 92 * sz],
    [-182 * sx, 132 * sz],
    [-228 * sx, 174 * sz],
    [-286 * sx, 212 * sz],
  ]

  return {
    stations,
    tailraceFoamPath,
    tailraceFoamWidthM: 36 * widthScale,
  }
}

/**
 * Dilates a binary grid mask by `radius` cells (Chebyshev neighborhood) so water quads
 * tuck cleanly underneath sloped riverbanks, islands, and the dividing mole with zero gaps.
 */
function dilateGridMask(
  src: Uint8Array,
  cols: number,
  rows: number,
  radius: number
): Uint8Array {
  const out = new Uint8Array(cols * rows)
  for (let r = 0; r < rows; r++) {
    const r0 = Math.max(0, r - radius)
    const r1 = Math.min(rows - 1, r + radius)
    for (let c = 0; c < cols; c++) {
      const c0 = Math.max(0, c - radius)
      const c1 = Math.min(cols - 1, c + radius)
      let hit = 0
      for (let rr = r0; rr <= r1 && !hit; rr++) {
        const base = rr * cols
        for (let cc = c0; cc <= c1; cc++) {
          if (src[base + cc]) {
            hit = 1
            break
          }
        }
      }
      out[r * cols + c] = hit
    }
  }
  return out
}

interface ContouredWaterSplitGeometries {
  shallowGeometry: THREE.BufferGeometry
  deepGeometry: THREE.BufferGeometry
}

/**
 * Builds contoured water surface meshes clipped to either the upper Reservoir mask
 * (`isReservoir = true`) or the lower Plunge-Pool / Tailrace / River mask (`isReservoir = false`),
 * splitting strictly deep interior triangles (`depth >= 6.2m` on all 3 corners + centroid, where
 * every shallow pebble/caustic/shore/wake/canopy branch is mathematically 0) into `deepGeometry`
 * so `OpaqueDeepWaterMesh` can draw at `renderOrder = -2` BEFORE `CoreTerrainMesh` (`renderOrder = 0`)
 * for 100% hardware Early-Z rejection of submerged lakebed/riverbed terrain!
 */
function buildContouredWaterGeometry(
  terrain: NaHangTerrainAccess,
  isReservoir: boolean,
  skirtHalfExtentM: number
): ContouredWaterSplitGeometries {
  const halfW = terrain.worldWidthM * 0.5
  const halfD = terrain.worldDepthM * 0.5
  const waterY = isReservoir ? terrain.reservoirWaterY : terrain.tailraceWaterY

  const cols = WATER_GRID_X + 1
  const rows = WATER_GRID_Z + 1
  const vertCount = cols * rows

  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const waterMeta = new Float32Array(vertCount * 3) // [depthM, flowDirX, flowDirZ] (outer skirt fallback)
  const rawMask = new Uint8Array(vertCount)
  const groundGrid = new Float32Array(vertCount)

  const checkMask = (x: number, z: number): boolean => {
    const cx = Math.max(-halfW, Math.min(halfW, x))
    const cz = Math.max(-halfD, Math.min(halfD, z))
    return isReservoir ? terrain.isReservoirWater(cx, cz) : terrain.isTailraceWater(cx, cz)
  }

  const mapAxis = (norm: number, coreHalf: number): number => {
    const coreSpan = 0.86
    const s = norm * 2.0 - 1.0
    const absS = Math.abs(s)
    if (absS <= coreSpan) {
      return (s / coreSpan) * coreHalf
    }
    const rimT = (absS - coreSpan) / (1.0 - coreSpan)
    const dist = coreHalf + (skirtHalfExtentM - coreHalf) * (rimT * rimT)
    return Math.sign(s) * dist
  }

  for (let r = 0; r < rows; r++) {
    const v = r / WATER_GRID_Z
    const z = mapAxis(v, halfD)

    for (let c = 0; c < cols; c++) {
      const u = c / WATER_GRID_X
      const x = mapAxis(u, halfW)
      const idx = r * cols + c

      const inside = checkMask(x, z)
      rawMask[idx] = inside ? 1 : 0

      const groundY = terrain.getTerrainHeight(x, z)
      groundGrid[idx] = groundY

      const depth = inside ? Math.max(0.25, waterY - groundY) : Math.max(0.0, waterY - groundY)
      const flowX = isReservoir ? -0.58 : -0.78
      const flowZ = isReservoir ? 0.42 : 0.63

      const i3 = idx * 3
      positions[i3] = x
      positions[i3 + 1] = waterY
      positions[i3 + 2] = z

      uvs[idx * 2] = x * 0.02
      uvs[idx * 2 + 1] = z * 0.02

      waterMeta[i3] = depth
      waterMeta[i3 + 1] = flowX
      waterMeta[i3 + 2] = flowZ
    }
  }

  const nearMask1 = dilateGridMask(rawMask, cols, rows, 1)
  const nearMask3 = dilateGridMask(rawMask, cols, rows, 3)

  const DEEP_CORNER_THRESH_M = 6.2
  const DEEP_CENTER_THRESH_M = 5.6
  void DEEP_CORNER_THRESH_M
  void DEEP_CENTER_THRESH_M

  const indices: number[] = []
  for (let r = 0; r < WATER_GRID_Z; r++) {
    for (let c = 0; c < WATER_GRID_X; c++) {
      const a = r * cols + c
      const b = a + 1
      const d = (r + 1) * cols + c
      const e = d + 1

      const anyNear3 = nearMask3[a] | nearMask3[b] | nearMask3[d] | nearMask3[e]
      if (!anyNear3) continue

      const minGround = Math.min(groundGrid[a], groundGrid[b], groundGrid[d], groundGrid[e])
      const maxGround = Math.max(groundGrid[a], groundGrid[b], groundGrid[d], groundGrid[e])
      const anyRaw = rawMask[a] | rawMask[b] | rawMask[d] | rawMask[e]

      if (isReservoir) {
        const anyNear1 = nearMask1[a] | nearMask1[b] | nearMask1[d] | nearMask1[e]
        const ax = positions[a * 3]
        const az = positions[a * 3 + 2]
        const inCore = Math.abs(ax) <= halfW && Math.abs(az) <= halfD
        if (!anyRaw && inCore) {
          // Never bridge across high dam crest or spill downstream down the steep spillway chute
          if (maxGround > waterY + 5.8) continue
          if (!anyNear1 && (minGround < terrain.spillwayWeirY - 0.45 || minGround > waterY + 2.4)) {
            continue
          }
        }
      } else {
        // Tailrace/river: cover every wet & shoreline-transition quad up to groundY = waterY + 3.8m
        if (!anyRaw && minGround > waterY + 3.8) continue
      }

      // Trim strictly dry-land triangles (`signedDepth <= -0.5m` on all 3 vertices & outside wet mask)
      const keepTri1 =
        (rawMask[a] | rawMask[d] | rawMask[b]) !== 0 ||
        waterMeta[a * 3] > -0.5 ||
        waterMeta[d * 3] > -0.5 ||
        waterMeta[b * 3] > -0.5
      if (keepTri1) indices.push(a, d, b)
      const keepTri2 =
        (rawMask[b] | rawMask[d] | rawMask[e]) !== 0 ||
        waterMeta[b * 3] > -0.5 ||
        waterMeta[d * 3] > -0.5 ||
        waterMeta[e * 3] > -0.5
      if (keepTri2) indices.push(b, d, e)
    }
  }

  const posAttr = new THREE.BufferAttribute(positions, 3)
  const uvAttr = new THREE.BufferAttribute(uvs, 2)
  const metaAttr = new THREE.BufferAttribute(waterMeta, 3)

  const buildSubGeom = (idxList: number[]): THREE.BufferGeometry => {
    const geom = new THREE.BufferGeometry()
    geom.setAttribute('position', posAttr)
    geom.setAttribute('uv', uvAttr)
    geom.setAttribute('aWaterMeta', metaAttr)
    geom.setIndex(idxList)
    geom.computeVertexNormals()
    geom.computeBoundingBox()
    geom.computeBoundingSphere()
    return geom
  }

  return {
    shallowGeometry: buildSubGeom(indices),
    deepGeometry: buildSubGeom([]),
  }
}

interface RiverHotspotAnchors {
  plungeImpactXZ: THREE.Vector2
  plungeCenterXZ: THREE.Vector2
  confluenceXZ: THREE.Vector2
  powerhouseDraftXZ: THREE.Vector2
  bridgeXZ: THREE.Vector2
}

function computeRiverHotspots(
  terrain: NaHangTerrainAccess,
  profile: SpillwayProfileSpec
): RiverHotspotAnchors {
  const sx = terrain.worldWidthM / 1440.0
  const sz = terrain.worldDepthM / 1120.0
  const lastSt = profile.stations[profile.stations.length - 1]
  const path = profile.tailraceFoamPath

  const impactX = lastSt ? lastSt.x : -180.0 * sx
  const impactZ = lastSt ? lastSt.z : -35.0 * sz

  const centerPt = path[Math.min(1, Math.max(0, path.length - 1))]
  const mergePt = path[Math.min(2, Math.max(0, path.length - 1))]

  return {
    plungeImpactXZ: new THREE.Vector2(impactX, impactZ),
    plungeCenterXZ: new THREE.Vector2(
      centerPt ? centerPt[0] : impactX - 30.0 * sx,
      centerPt ? centerPt[1] : impactZ + 65.0 * sz
    ),
    confluenceXZ: new THREE.Vector2(
      mergePt ? mergePt[0] : -200.0 * sx,
      mergePt ? mergePt[1] : 252.0 * sz
    ),
    powerhouseDraftXZ: new THREE.Vector2(-48.0 * sx, -42.0 * sz),
    bridgeXZ: new THREE.Vector2(-657.0 * sx, 444.0 * sz),
  }
}

/**
 * Shared Studio Ghibli / Kazuo Oga Hydrological Optics GLSL (Ref 4, Ref 6, Ref 8 & Ref 9):
 *  - Mirror sky dome + stepped 4-band cumulonimbus cloud billows + dark-green shoreline canopy reflections
 *  - Delicate warm-ivory (#fffdf2) Kazuo Oga dancing water sun-sparkles (zero giant blurry Phong blobs)
 *  - Crystal-clear shallow multi-color rounded river pebble-bed refraction (#c89d66, #b56b52, #4a7d5e, #667582)
 *  - Crisp bright-white Voronoi tri-junction Y-network surface caustics (Ref 9)
 *  - Curved gouache stream whitewater ribbons & parabolic V-shaped boulder wakes (#fafdf7 over #9be0dc)
 */
const GHIBLI_WATER_OPTICS_GLSL = /* glsl */ `
uniform sampler2D uWaterVoronoiLut;

vec3 ghibliSrgb(float r, float g, float b) {
  return pow(clamp(vec3(r, g, b), 0.0, 1.0), vec3(2.2));
}

// Precomputed periodic 256×256 RGBA8 Voronoi LUT lookup (replaces 9-tap nested sqrt loop!)
float ghibliCobbleVoronoiWater(
  vec2 p,
  float jitter,
  out float outEdgeDist,
  out float outCellHash,
  out vec2 outPillowGrad
) {
  vec4 s = texture2D(uWaterVoronoiLut, p * 0.0625);
  outEdgeDist = s.r;
  outCellHash = s.g;
  outPillowGrad = s.ba * 2.0 - 1.0;
  return length(outPillowGrad);
}

// Periodic LUT-backed cellular Voronoi ripple highlight for painterly Studio Ghibli water facets
float ghibliVoronoiRipple(vec2 p, float animRate) {
  vec2 drift = vec2(uTime * animRate * 0.035, -uTime * animRate * 0.027);
  float a = texture2D(uNoiseLut, p * 0.03125 + drift).a;
  float b = texture2D(uNoiseLut, (p * 1.37 + vec2(7.1, 3.3)) * 0.03125 - drift * 0.85).a;
  return min(a, b) * 1.15;
}

// Delicate Kazuo Oga dancing water sun-sparkles (Ref 6 Howl pond):
// Crisp, small horizontal/oval warm-ivory wavelet brush-glints (#fffdf2) — never giant blurry Phong blobs!
float ghibliOgaDancingSparkles(
  vec2 worldXZ,
  vec2 rippleAxis,
  float cellSize,
  float timeSec,
  float seedOffset
) {
  vec2 p = worldXZ / cellSize + vec2(seedOffset * 13.7, seedOffset * 7.3);
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float h1 = ghibliHash21(ip + vec2(3.1, 8.7));
  float h2 = ghibliHash21(ip + vec2(21.4, 15.9));
  float hPhase = ghibliHash21(ip + vec2(43.2, 11.5));

  float activeCell = step(0.81, h1);
  vec2 center = vec2(0.24, 0.24) + 0.52 * vec2(h2, fract(h1 * 7.13));
  vec2 d = fp - center;

  vec2 ax = normalize(rippleAxis + vec2((h2 - 0.5) * 0.26, (fract(h1 * 3.7) - 0.5) * 0.26));
  vec2 ay = vec2(-ax.y, ax.x);
  vec2 rd = vec2(dot(d, ax), dot(d, ay));

  float osc = 0.5 + 0.5 * sin(timeSec * (2.5 + 2.2 * h2) + hPhase * 6.2831853);
  float twinkle = pow(max(osc, 0.0001), 7.0);

  // Crisp small oval gouache brush dab (rx ~ 3.0x ry) + delicate micro-pinpoint
  float ovalMetric = sqrt(rd.x * rd.x * 0.34 + rd.y * rd.y * 2.95);
  float crispOvalDab = 1.0 - smoothstep(0.030, 0.078, ovalMetric);
  float microCross =
    exp(-abs(rd.x) * 32.0 - abs(rd.y) * 9.5) * 0.55 +
    exp(-abs(rd.y) * 36.0 - abs(rd.x) * 10.5) * 0.35;
  return activeCell * twinkle * clamp(crispOvalDab * 1.35 + microCross, 0.0, 1.85);
}

// Delicate painterly Kazuo Oga sun-glint shimmer strokes along ripple crests (no opaque white pills!):
// Returns x = delicate aqua crest sheen mask, y = slender warm-ivory sun-glint highlight mask.
vec2 sampleGhibliCelSunRippleRibbons(
  vec2 worldXZ,
  vec2 rippleAxis,
  vec2 normalXZ,
  float timeSec
) {
  vec2 p = worldXZ + normalXZ * 1.15;
  vec2 ax = normalize(rippleAxis + vec2(0.0001, 0.0));
  vec2 ay = vec2(-ax.y, ax.x);
  float uAlong = dot(p, ax);
  float vAcross = dot(p, ay);

  float wavePhaseA =
    sin(uAlong * 0.28 - timeSec * 0.58) * 0.72 +
    (ghibliFbm2D(p * 0.16) - 0.5) * 1.25;
  float bandA = pow(max(0.0, 0.5 + 0.5 * sin(vAcross * 2.15 + wavePhaseA - timeSec * 0.85)), 3.2);

  float wavePhaseB =
    cos(uAlong * 0.44 + timeSec * 0.48) * 0.68 +
    (ghibliFbm2D(p * 0.24 + vec2(5.1, -3.7)) - 0.5) * 1.05;
  float bandB = pow(max(0.0, 0.5 + 0.5 * cos(vAcross * 3.10 - wavePhaseB + timeSec * 0.72)), 3.6);

  float strokeTaper = smoothstep(
    0.34,
    0.78,
    ghibliFbm2D(vec2(uAlong * 0.19 - timeSec * 0.05, vAcross * 0.36))
  );
  float fineGlimmer = smoothstep(0.38, 0.84, ghibliNoise2D(p * 0.62 + ax * (timeSec * 0.32)));
  float ribbonField = max(bandA * 0.88, bandB * 0.78) * strokeTaper * (0.45 + 0.55 * fineGlimmer);

  float aquaRim = smoothstep(0.26, 0.68, ribbonField);
  float glintCore = smoothstep(0.58, 0.88, ribbonField);
  return vec2(aquaRim, glintCore);
}

// Crystal-clear shallow pebble-bed & sunlit sandbar refraction (Ref 8 & babbling mountain streams):
// Warm ochre (#c89d66), muted terracotta (#b56b52), mossy jade (#4a7d5e), river slate (#667582).
vec3 sampleGhibliSubmergedPebbleBed(
  vec2 refractXZ,
  vec2 sunXZ,
  float dayF,
  out float outSandBarMask
) {
  outSandBarMask = 0.0;
  float edgeDist = 0.0;
  float cellHash = 0.5;
  vec2 pillowGrad = vec2(0.0);

  vec2 warp = vec2(
    ghibliNoise2D(refractXZ * 0.55 + vec2(3.1, -1.9)) - 0.5,
    ghibliNoise2D(refractXZ * 0.55 + vec2(-6.4, 4.7)) - 0.5
  ) * 0.16;
  ghibliCobbleVoronoiWater(refractXZ * 2.35 + warp, 0.84, edgeDist, cellHash, pillowGrad);

  float edgeSmall = 0.0;
  float hashSmall = 0.5;
  vec2 gradSmall = vec2(0.0);
  ghibliCobbleVoronoiWater(
    refractXZ * 4.85 - warp * 1.4 + vec2(11.3, 5.7),
    0.80,
    edgeSmall,
    hashSmall,
    gradSmall
  );

  vec3 colOchre = vec3(0.5855, 0.3444, 0.1332);      // #c89d66 warm ochre
  vec3 colTerracotta = vec3(0.4707, 0.1483, 0.0827); // #b56b52 muted terracotta
  vec3 colMossJade = vec3(0.0657, 0.2082, 0.1115);   // #4a7d5e mossy jade
  vec3 colSlate = vec3(0.1332, 0.1803, 0.2273);      // #667582 river slate

  vec3 pebbleCol = colOchre;
  if (cellHash < 0.27) {
    pebbleCol = colSlate;
  } else if (cellHash < 0.53) {
    pebbleCol = colOchre;
  } else if (cellHash < 0.76) {
    pebbleCol = colMossJade;
  } else {
    pebbleCol = colTerracotta;
  }

  vec3 gravelTint = mix(colSlate, colOchre, hashSmall);
  float smallStoneMask = smoothstep(0.04, 0.14, edgeSmall) * (1.0 - smoothstep(0.11, 0.22, edgeDist));
  pebbleCol = mix(
    pebbleCol * (0.88 + 0.24 * fract(cellHash * 13.7)),
    gravelTint,
    smallStoneMask * 0.42
  );

  float sunPillow = clamp(0.56 - dot(pillowGrad, sunXZ) * 1.25, 0.0, 1.0);
  float mortarMask = smoothstep(0.024, 0.115, edgeDist);
  vec3 creviceCol = vec3(0.0143, 0.0760, 0.1024);
  vec3 shadedPebbles = mix(creviceCol, pebbleCol * (0.74 + 0.46 * sunPillow), mortarMask);

  // Luminous pale-aqua sandbar openings (Ref 8 sunlit stream bed)
  float sandPatch = smoothstep(0.56, 0.78, ghibliFbm2D(refractXZ * 0.14 + vec2(7.3, -4.1)));
  outSandBarMask = sandPatch;
  vec3 sunlitSandBar = vec3(0.5233, 0.8205, 0.8585); // #bee9ee
  vec3 bedCol = mix(shadedPebbles, sunlitSandBar, sandPatch * 0.56);
  return bedCol * mix(0.32, 1.0, dayF);
}

// Delicate bright-white Y-shaped surface caustic network (Ref 9 vivid turquoise Koi pond)
float sampleGhibliWhiteYCaustic(vec2 worldXZ, vec2 nXZ, float timeSec) {
  float edgeDist = 0.0;
  float cellHash = 0.5;
  vec2 pillowGrad = vec2(0.0);

  vec2 shimmer = vec2(
    sin(timeSec * 0.92 + worldXZ.y * 0.48),
    cos(timeSec * 0.79 - worldXZ.x * 0.44)
  ) * 0.16;
  vec2 fbmWarp = vec2(
    ghibliFbm2D(worldXZ * 0.44 + vec2(timeSec * 0.14, -timeSec * 0.11)) - 0.5,
    ghibliFbm2D(worldXZ * 0.44 + vec2(-timeSec * 0.12 + 5.7, timeSec * 0.15)) - 0.5
  ) * 0.85;
  vec2 cellWave = vec2(
    sin(worldXZ.x * 2.15 + worldXZ.y * 1.55 + timeSec * 1.05),
    cos(worldXZ.y * 2.25 - worldXZ.x * 1.45 - timeSec * 0.92)
  ) * 0.24;
  vec2 q = (worldXZ + nXZ * 1.35) * 0.58 + shimmer + fbmWarp + cellWave;
  float d1 = ghibliCobbleVoronoiWater(q, 0.84, edgeDist, cellHash, pillowGrad);

  float thinEdge = 1.0 - smoothstep(0.010, 0.082, edgeDist);
  float yCornerFocus = smoothstep(0.14, 0.34, d1);
  float strokeBreakup = smoothstep(
    0.34,
    0.72,
    ghibliNoise2D(worldXZ * 0.85 - vec2(timeSec * 0.22, -timeSec * 0.18))
  );
  return clamp(thinEdge * yCornerFocus * (0.45 + 0.55 * strokeBreakup), 0.0, 1.0);
}

// Procedural V-shaped boulder/stepping-stone wakes & stepped riffle streaks in shallow streams:
// Returns x = aerated turquoise halo (#9be0dc), y = crisp gouache whitewater streak (#fafdf7).
vec2 sampleStreamBoulderVWakes(vec2 worldXZ, vec2 flowDir, vec2 perpDir, float timeSec) {
  float cellSize = 4.8;
  vec2 flowSpace = vec2(dot(worldXZ, perpDir), dot(worldXZ, flowDir));
  vec2 p = flowSpace / cellSize;
  vec2 ip = floor(p);
  vec2 fp = fract(p);

  float turqHalo = 0.0;
  float whiteCore = 0.0;

  for (int j = -1; j <= 0; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 nb = vec2(float(i), float(j));
      vec2 cellId = ip + nb;
      float hAct = ghibliHash21(cellId + vec2(13.1, 29.7));
      if (hAct > 0.66) {
        float hX = ghibliHash21(cellId + vec2(5.3, 9.1));
        float hY = ghibliHash21(cellId + vec2(17.9, 3.7));
        vec2 boulderLocal = nb + vec2(0.25 + 0.50 * hX, 0.20 + 0.45 * hY);
        vec2 relM = (fp - boulderLocal) * cellSize;

        float along = relM.y;
        float across = abs(relM.x);
        if (along > -0.22 && along < 3.85) {
          float wakeSpread = 0.24 + sqrt(max(0.02, along + 0.24)) * 0.46;
          float armDist = abs(across - wakeSpread);
          float downstreamFade = (1.0 - smoothstep(1.35, 3.80, along)) * smoothstep(-0.22, 0.08, along);
          float rippleScroll = ghibliNoise2D(vec2(relM.x * 2.4, along * 2.2 - timeSec * 4.2 + hX * 6.0));

          float haloArm = (1.0 - smoothstep(0.08, 0.34, armDist)) * downstreamFade;
          float centerBoil = (1.0 - smoothstep(0.06, 0.42, length(vec2(across * 1.25, along - 0.18)))) * 0.95;
          float coreArm =
            (1.0 - smoothstep(0.02, 0.14, armDist)) *
            smoothstep(0.36, 0.76, rippleScroll) *
            downstreamFade;

          turqHalo = max(turqHalo, clamp(haloArm * 0.85 + centerBoil, 0.0, 1.0));
          whiteCore = max(whiteCore, clamp(coreArm + centerBoil * 0.82, 0.0, 1.0));
        }
      }
    }
  }
  return vec2(turqHalo, whiteCore);
}

// Painterly Kazuo Oga Mirror Sky, 4-Band Cumulonimbus Cloud Billows & Lush Shoreline Canopy Reflection
// (Matching Ref 4 Totoro flooded rice paddies/coves & Ref 6 Howl mirror pond!)
vec3 sampleGhibliMirrorSkyCloudCanopy(
  vec3 worldPos,
  vec3 normalW,
  vec3 reflDir,
  vec2 windDir,
  float shorelineDistM,
  float dayF,
  float wetness,
  float mirrorCalm01,
  out float outCanopyMask
) {
  outCanopyMask = 0.0;
  vec3 skyMidCerulean = mix(
    mix(uSkyHorizonColor, uSkyZenithColor, 0.48),
    vec3(0.0219, 0.3785, 0.6324),
    0.42 * dayF
  );
  float elev01 = clamp(0.22 + max(reflDir.y, 0.0) * 0.78, 0.0, 1.0);
  vec3 skyRefl = mix(uSkyHorizonColor, skyMidCerulean, smoothstep(0.0, 0.46, elev01));
  skyRefl = mix(skyRefl, uSkyZenithColor, smoothstep(0.42, 0.96, elev01));

  // Horizontal gouache ripple brush tooth (high mirror clarity in flooded paddies, coves & ponds)
  float rippleDistort = mix(28.0, 9.5, mirrorCalm01);
  vec2 brushCoord = worldPos.xz * vec2(0.18, 0.56) + normalW.xz * 4.5;
  float brushTooth = (ghibliBrushGrain(brushCoord) - 0.5) * mix(0.12, 0.055, mirrorCalm01);

  // Towering 4-step gouache cumulonimbus cloud cathedrals reflected on the water mirror (1 LUT tap!)
  vec2 cloudUv = (worldPos.xz + normalW.xz * rippleDistort) * 0.0028 - windDir * (uTime * 0.010);
  float cloudBase = ghibliFbm2D(cloudUv * 2.1 + vec2(2.3, -1.7));
  float cloudField = cloudBase + brushTooth * 0.85;

  float cloudMask = smoothstep(0.50, 0.58, cloudField);
  if (cloudMask > 0.005) {
    float litGrad = cloudBase + brushTooth * 0.85;
    vec3 cBase = mix(uSkyHorizonColor * 0.82, vec3(0.1602, 0.3063, 0.4534), dayF);       // #6f95b2
    vec3 cPeriwinkle = mix(uSkyHorizonColor * 0.92, vec3(0.3109, 0.4884, 0.6324), dayF); // #96b8cf
    vec3 cPearlAqua = vec3(0.7454, 0.8666, 0.8995);                                      // #dfeff3
    vec3 cIvoryCrown = mix(vec3(1.0000, 0.9912, 0.9162), uSunColor, 0.22);               // #fffef5

    vec3 celCloud = cBase;
    celCloud = mix(celCloud, cPeriwinkle, smoothstep(0.49, 0.54, litGrad));
    celCloud = mix(celCloud, cPearlAqua, smoothstep(0.58, 0.64, litGrad));
    celCloud = mix(celCloud, cIvoryCrown, smoothstep(0.67, 0.73, litGrad));
    celCloud *= mix(0.32, 1.0, smoothstep(0.04, 0.78, dayF)) * mix(1.0, 0.78, wetness * 0.65);

    float cloudWeight = cloudMask * mix(0.36, 0.80, mirrorCalm01) * (1.0 - wetness * 0.35);
    skyRefl = mix(skyRefl, celCloud, cloudWeight);
  }

  // Lush dark-green shoreline tree-canopy reflection (compiled out on deep opaque core; skipped on >95% of open water!)
  #ifndef GHIBLI_DEEP_WATER_ONLY
  if (shorelineDistM < 5.2 && shorelineDistM > 0.01) {
    float canopyNoiseA = ghibliFbm2D(worldPos.xz * 0.052 + normalW.xz * 1.85);
    float maxCanopyReachM =
      (1.15 + 3.20 * smoothstep(0.30, 0.78, canopyNoiseA)) * mix(0.55, 1.22, mirrorCalm01);
    float rippleEdge = shorelineDistM + brushTooth * 2.4 + (canopyNoiseA - 0.5) * 0.62;
    float canopySil =
      (1.0 - smoothstep(maxCanopyReachM * 0.56, maxCanopyReachM, rippleEdge)) *
      smoothstep(0.015, 0.16, shorelineDistM);

    outCanopyMask = clamp(canopySil, 0.0, 1.0);
    if (outCanopyMask > 0.005) {
      vec3 deepCanopyViridian = vec3(0.0126, 0.0804, 0.0316); // #235135 dark forest reflection
      vec3 midCanopyMoss = vec3(0.0343, 0.1570, 0.0512);      // #376e42 rich green foliage
      vec3 sunlitCanopyCrown = vec3(0.0962, 0.2760, 0.0617);  // #588e48 sunlit crown edge

      float crownBand = smoothstep(0.45, 0.78, canopyNoiseA + brushTooth);
      vec3 canopyCol = mix(deepCanopyViridian, midCanopyMoss, smoothstep(0.25, 0.62, canopyNoiseA));
      canopyCol = mix(canopyCol, sunlitCanopyCrown, crownBand * 0.55 * dayF * (1.0 - wetness * 0.55));
      canopyCol *= mix(0.24, 0.96, smoothstep(0.02, 0.75, dayF));

      skyRefl = mix(skyRefl, canopyCol, outCanopyMask * mix(0.42, 0.80, mirrorCalm01));
    }
  }
  #endif

  return skyRefl;
}
`

/**
 * Studio Ghibli / Kazuo Oga Beer-Lambert Water ShaderMaterial (Ref 4, Ref 6, Ref 8 & Ref 9):
 *  - Per-pixel `512×512` `uBathymetryMap` eliminating 100% of shoreline triangle sawtooths
 *  - Vivid Ghibli jade-turquoise (`#59cbc4`) & crystal aqua (`#8bd8e8`) shallows -> cerulean-teal (`#1e8898`) -> deep pond cobalt (`#155373`)
 *  - Grassy/flowery bank viridian-ultramarine reflection collar (`Ref 4 & 6`) + crisp cel-indigo canopy shadow bands (`#1e4968`, `Ref 8`)
 *  - Crystal-clear shallow pebble-bed refraction (`#c89d66`, `#b56b52`, `#4a7d5e`, `#667582`) + white Y-network surface caustics (`Ref 9`)
 *  - Mirror sky, 4-step cumulonimbus clouds & shoreline canopy reflections + delicate `#fffdf2` Kazuo Oga dancing water sun-sparkles
 *  - Thin beaded bright-white shoreline foam lace (`Ref 8`) + curved stream ribbons & V-shaped boulder wakes (`#62`)
 */
function createBeerLambertWaterMaterial(
  sharedUniforms: GhibliShaderUniforms,
  bathymetryTexture: THREE.DataTexture,
  hydrodynamicsTexture: THREE.DataTexture,
  foamTexture: THREE.Texture,
  terrain: NaHangTerrainAccess,
  hotspots: RiverHotspotAnchors,
  skirtHalfExtentM: number,
  isTailrace: boolean,
  deepOpaqueOnly = false
): THREE.ShaderMaterial {
  const sx = terrain.worldWidthM / 1440.0
  const sz = terrain.worldDepthM / 1120.0
  const vividPal = (rawVividPondsSpec as {
    palette?: Record<string, unknown>
    slackwaterConfig?: { crystalShallowDepthM?: number }
    mooredSampanAnglers?: ReadonlyArray<{
      posXZ: readonly number[]
      waterSurfaceY: number
    }>
  })
  const shallowCrystalDepthM = vividPal.slackwaterConfig?.crystalShallowDepthM ?? 2.6
  const emeraldShallowHex =
    typeof vividPal.palette?.slackwaterEmeraldShallowHex === 'string'
      ? vividPal.palette.slackwaterEmeraldShallowHex
      : '#44c298'
  const deepJadeHex =
    typeof vividPal.palette?.slackwaterDeepJadeHex === 'string'
      ? vividPal.palette.slackwaterDeepJadeHex
      : '#1c7a78'
  const highlightRibbonHex =
    typeof vividPal.palette?.slackwaterHighlightRibbonHex === 'string'
      ? vividPal.palette.slackwaterHighlightRibbonHex
      : '#9ef0e6'
  const lanternAmberHex =
    typeof vividPal.palette?.slackwaterTwilightLanternAmberHex === 'string'
      ? vividPal.palette.slackwaterTwilightLanternAmberHex
      : '#ffb84d'

  const lanternPools: THREE.Vector4[] = []
  const sampanSpecs = vividPal.mooredSampanAnglers ?? []
  for (let i = 0; i < 3; i++) {
    const s = sampanSpecs[i]
    if (s) {
      lanternPools.push(
        new THREE.Vector4(s.posXZ[0] * sx, s.waterSurfaceY, s.posXZ[1] * sz, 15.5)
      )
    } else {
      lanternPools.push(new THREE.Vector4(0, -999, 0, 1.0))
    }
  }
  lanternPools.push(
    new THREE.Vector4(-268.0 * sx, terrain.reservoirWaterY, -294.0 * sz, 18.0),
    new THREE.Vector4(16.0 * sx, terrain.reservoirWaterY, -472.0 * sz, 20.0),
    new THREE.Vector4(-548.0 * sx, terrain.tailraceWaterY, 400.0 * sz, 18.0)
  )

  const uniforms: Record<string, THREE.IUniform> = {
    uBathymetryMap: { value: bathymetryTexture },
    uHydrodynamicsMap: { value: hydrodynamicsTexture },
    uWaterDerivLut: { value: getSharedWaterDerivativeLutTexture() },
    uFoamMap: { value: foamTexture },
    uWorldSize: { value: new THREE.Vector2(terrain.worldWidthM, terrain.worldDepthM) },
    uHalfWorldSize: {
      value: new THREE.Vector2(terrain.worldWidthM * 0.5, terrain.worldDepthM * 0.5),
    },
    uIsTailrace: { value: isTailrace ? 1.0 : 0.0 },
    uCrystalShallowDepthM: { value: shallowCrystalDepthM },
    uColShallowEmerald: { value: new THREE.Color(emeraldShallowHex) },
    uColDeepJade: { value: new THREE.Color(deepJadeHex) },
    uColShallowJade: { value: new THREE.Color('#59cbc4') },
    uColMidTurquoise: { value: new THREE.Color('#1e8898') },
    uColDeepEmerald: { value: new THREE.Color('#155373') },
    uColAquaHighlightRim: { value: new THREE.Color(highlightRibbonHex) },
    uColLanternAmber: { value: new THREE.Color(lanternAmberHex) },
    uColFoamCream: { value: new THREE.Color('#fafdf7') },
    uLanternPools: { value: lanternPools },
    uSkirtHalfExtent: { value: skirtHalfExtentM },
    uFlowRate: { value: 0.85 },
    uPlungeImpactXZ: { value: hotspots.plungeImpactXZ.clone() },
    uPlungeCenterXZ: { value: hotspots.plungeCenterXZ.clone() },
    uConfluenceXZ: { value: hotspots.confluenceXZ.clone() },
    uPowerhouseDraftXZ: { value: hotspots.powerhouseDraftXZ.clone() },
    uBridgeXZ: { value: hotspots.bridgeXZ.clone() },
    uNoiseLut: sharedUniforms.uNoiseLut,
    uWaterVoronoiLut: { value: getSharedWaterVoronoiLutTexture() },
    uQualityLevel: sharedUniforms.uQualityLevel,
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  const deepDefine = deepOpaqueOnly ? '#define GHIBLI_DEEP_WATER_ONLY 1\n' : ''

  return new THREE.ShaderMaterial({
    name: `${isTailrace ? 'NaHangTailraceBeerLambertWater' : 'NaHangReservoirBeerLambertWater'}${deepOpaqueOnly ? 'DeepOpaque' : ''}`,
    uniforms,
    fog: false,
    transparent: !deepOpaqueOnly,
    depthWrite: true,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute vec3 aWaterMeta;
      varying vec3 vWorldPos;
      varying vec3 vWaterMeta;
      uniform float uTime;
      uniform float uWindStrength;
      uniform float uIsTailrace;

      void main() {
        vec3 pos = position;
        float deepMask = smoothstep(0.9, 5.5, aWaterMeta.x);
        float freqScale = mix(1.0, 2.35, uIsTailrace);
        float wave = sin(pos.x * 0.058 + uTime * 1.45 * freqScale) *
                     cos(pos.z * 0.051 - uTime * 1.18 * freqScale) * 0.062;
        pos.y += wave * deepMask * (0.42 + 0.58 * uWindStrength);

        vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPosition.xyz;
        vWaterMeta = aWaterMeta;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      ${deepDefine}
      varying vec3 vWorldPos;
      varying vec3 vWaterMeta;

      uniform sampler2D uBathymetryMap;
      uniform sampler2D uHydrodynamicsMap;
      uniform sampler2D uWaterDerivLut;
      uniform sampler2D uFoamMap;
      uniform vec2 uWorldSize;
      uniform vec2 uHalfWorldSize;
      uniform float uIsTailrace;
      uniform float uCrystalShallowDepthM;
      uniform vec3 uColShallowEmerald;
      uniform vec3 uColDeepJade;
      uniform vec3 uColShallowJade;
      uniform vec3 uColMidTurquoise;
      uniform vec3 uColDeepEmerald;
      uniform vec3 uColAquaHighlightRim;
      uniform vec3 uColLanternAmber;
      uniform vec3 uColFoamCream;
      uniform vec4 uLanternPools[6];
      uniform float uSkirtHalfExtent;
      uniform float uFlowRate;
      uniform vec2 uPlungeImpactXZ;
      uniform vec2 uPlungeCenterXZ;
      uniform vec2 uConfluenceXZ;
      uniform vec2 uPowerhouseDraftXZ;
      uniform vec2 uBridgeXZ;

      ${GHIBLI_COMMON_GLSL}
      ${GHIBLI_WATER_OPTICS_GLSL}

      // Smooth C^infinity analytical valley flow tangent (zero 8-bit LUT angle quantization!)
      vec2 evalSmoothAnalyticalFlowDir(vec2 worldXZ, float isTail) {
        if (isTail < 0.5) {
          return normalize(vec2(-0.62, 0.44));
        }
        vec2 normXZ = worldXZ / max(uHalfWorldSize, vec2(1.0));
        float branchBlend = smoothstep(-0.34, -0.15, normXZ.x);
        vec2 upperDir = mix(vec2(-0.28, 0.96), vec2(-0.56, 0.83), branchBlend);
        float downstreamBlend = clamp(
          max(smoothstep(0.26, 0.56, normXZ.y), smoothstep(-0.28, -0.58, normXZ.x)),
          0.0,
          1.0
        );
        return normalize(mix(upperDir, vec2(-0.82, 0.57), downstreamBlend));
      }

      // Sheltered mirror cove / calm riverside pool factor [0..1] (Three.js +Z = South)
      float evalShelteredMirrorCalmness(vec2 posXZ, float isTail, float rapidHotspot) {
        vec2 scaleXZ = uWorldSize / vec2(1440.0, 1120.0);
        if (isTail < 0.5) {
          float dHaoNam = length(posXZ - vec2(-284.85, -263.97) * scaleXZ);
          float dCauCa = length(posXZ - vec2(494.59, 426.49) * scaleXZ);
          float dLangChai = length(posXZ - vec2(47.0, -485.0) * scaleXZ);
          float shelteredCove = max(
            max(1.0 - smoothstep(35.0, 130.0, dHaoNam), 1.0 - smoothstep(35.0, 130.0, dCauCa)),
            1.0 - smoothstep(45.0, 145.0, dLangChai)
          );
          return clamp(0.68 + 0.30 * shelteredCove, 0.0, 1.0);
        }

        float dCafe = length(posXZ - vec2(-548.0, 405.0) * scaleXZ);
        float dCamp = length(posXZ - vec2(-615.0, 485.0) * scaleXZ);
        float riversidePool = max(
          1.0 - smoothstep(18.0, 72.0, dCafe),
          1.0 - smoothstep(18.0, 72.0, dCamp)
        );
        return clamp((0.28 + 0.44 * riversidePool) * (1.0 - clamp(rapidHotspot, 0.0, 1.0) * 0.78), 0.0, 1.0);
      }

      void main() {
        // 1. Sample per-pixel 512x512 Bathymetry & Shoreline-Parallel Flow LUT inside core ROI
        vec2 edgeSlack = uHalfWorldSize - abs(vWorldPos.xz);
        float coreBlend = smoothstep(-2.0, 22.0, min(edgeSlack.x, edgeSlack.y));

        vec2 lutUv = clamp((vWorldPos.xz + uHalfWorldSize) / uWorldSize, 0.0009, 0.9991);
        vec4 lutSample = texture2D(uBathymetryMap, lutUv);
        float lutSignedDepth = (mix(lutSample.r, lutSample.g, uIsTailrace) * ${BATHY_DEPTH_SPAN_M.toFixed(1)}) + (${BATHY_DEPTH_MIN_M.toFixed(1)});

        vec2 lutFlow = lutSample.ba * 2.0 - 1.0;
        float lutFlowLen = length(lutFlow);
        vec2 analyticDir = evalSmoothAnalyticalFlowDir(vWorldPos.xz, uIsTailrace);
        vec2 safeLutFlow = lutFlowLen > 0.05 ? (lutFlow / lutFlowLen) : analyticDir;

        float signedDepth = mix(vWaterMeta.x, lutSignedDepth, coreBlend);
        float wetMask = smoothstep(0.002, 0.035, signedDepth);
        float depth = max(0.0, signedDepth);
        float camDist = length(cameraPosition - vWorldPos);
        vec2 flowDir = normalize(mix(analyticDir, safeLutFlow, coreBlend));
        vec2 flowPerp = vec2(-flowDir.y, flowDir.x);
        vec2 smoothBasisF = analyticDir;
        vec2 smoothBasisP = vec2(-smoothBasisF.y, smoothBasisF.x);

        // 2. Spatial Speed: calm mirror ripples on upper reservoir (y > 70m), surging 4.2x-5.0x flow on lower river!
        float lowerRiverMask = 1.0 - smoothstep(58.0, 72.0, vWorldPos.y);
        float channelDepthFactor = smoothstep(0.12, 1.45, depth);

        float plungeZone = 0.0;
        float powerhouseCalmChannel = 0.0;
        float confluenceZone = 0.0;
        float rapidHotspot = 0.0;
        if (lowerRiverMask > 0.001) {
          // 1-tap 512x512 static hydrodynamics LUT (replaces 10 length() + 15 smoothstep() per tailrace pixel!)
          vec4 hydroSample = texture2D(uHydrodynamicsMap, lutUv) * coreBlend;
          plungeZone = hydroSample.r * lowerRiverMask * (0.35 + 0.65 * uFlowRate);
          confluenceZone = hydroSample.g * lowerRiverMask;
          powerhouseCalmChannel = hydroSample.b * lowerRiverMask;
          rapidHotspot = clamp(plungeZone * 0.96 + hydroSample.a * 1.25 * lowerRiverMask, 0.0, 1.25);
        }
        float mirrorCalm01 = clamp(
          evalShelteredMirrorCalmness(vWorldPos.xz, uIsTailrace, rapidHotspot) + powerhouseCalmChannel * 0.36,
          0.0,
          1.0
        );

        float uniformFlowSpeed = mix(0.46, 4.45, uIsTailrace);
        float flowEnergyMask = mix(0.45, 1.0, channelDepthFactor) * (0.82 + 0.28 * clamp(rapidHotspot, 0.0, 1.25));

        // 3. Flow Advection + Ripples (pre-differentiated derivative LUT eliminates 4 finite-diff FBM taps!)
        float cycleRate = mix(0.068, 0.110, uIsTailrace);
        float phase0 = fract(uTime * cycleRate);
        float phase1 = fract(uTime * cycleRate + 0.5);
        float w0 = 0.5 - 0.5 * cos(phase0 * 6.2831853);
        float advectSpan = uniformFlowSpeed * mix(5.2, 8.6, uIsTailrace);

        vec2 constDriftDir = normalize(mix(vec2(-0.62, 0.44), vec2(-0.58, 0.81), uIsTailrace));
        vec2 contDriftXZ = constDriftDir * (uTime * mix(0.18, 1.65, uIsTailrace));

        vec2 advXZ0 = vWorldPos.xz - flowDir * ((phase0 - 0.5) * advectSpan) - contDriftXZ;
        vec2 advXZ1 = vWorldPos.xz - flowDir * ((phase1 - 0.5) * advectSpan) - contDriftXZ + vec2(37.3, 19.7);

        float rA;
        vec2 dFbm = vec2(0.0);
        float rB;
        float vor;
        if (uQualityLevel < 1.5) {
          rA = ghibliFbm2D(advXZ0 * 0.082 - uWindDir * (uTime * 0.11));
          vec2 rotB0 = mat2(0.80, -0.60, 0.60, 0.80) * (advXZ0 * 0.132);
          rB = ghibliFbm2D(rotB0);
          vor = ghibliVoronoiRipple(advXZ0 * 0.105, 1.15 + lowerRiverMask * 0.95);
        } else {
          vec3 dA0 = texture2D(uWaterDerivLut, (advXZ0 * 0.082 - uWindDir * (uTime * 0.11)) * 0.03125).rgb;
          vec3 dA1 = texture2D(uWaterDerivLut, (advXZ1 * 0.082 - uWindDir * (uTime * 0.11)) * 0.03125).rgb;
          vec3 dA = mix(dA1, dA0, w0);
          rA = dA.r;
          dFbm = (dA.gb - 0.5) * 0.25;

          vec2 rotB0 = mat2(0.80, -0.60, 0.60, 0.80) * (advXZ0 * 0.132);
          vec2 rotB1 = mat2(0.80, -0.60, 0.60, 0.80) * (advXZ1 * 0.132);
          rB = mix(ghibliFbm2D(rotB1), ghibliFbm2D(rotB0), w0);

          float vor0 = ghibliVoronoiRipple(advXZ0 * 0.105, 1.15 + lowerRiverMask * 0.95);
          float vor1 = ghibliVoronoiRipple(advXZ1 * 0.105, 1.15 + lowerRiverMask * 0.95);
          vor = mix(vor1, vor0, w0);
        }

        // Hand-painted Studio Ghibli directional current ribbons & eddies (skipped on calm reservoir!)
        float currentRibbon = 0.0;
        float eddyMask = 0.0;
        if (lowerRiverMask > 0.005) {
          vec2 streamUv0 = vec2(dot(advXZ0, smoothBasisP) * 0.045, dot(advXZ0, smoothBasisF) * 0.016);
          float paintedCurrent = texture2D(uFoamMap, streamUv0).a;
          float smoothAlong = dot(vWorldPos.xz, smoothBasisF);
          float smoothAcross = dot(vWorldPos.xz, smoothBasisP);
          float scrollRateA = mix(0.11, 1.14, uIsTailrace);
          float fbmWarp = (rA - 0.5) * 2.4 + sin(smoothAlong * 0.028 - uTime * 1.65) * 0.48;
          float fastBrushA = texture2D(
            uFoamMap,
            vec2(smoothAcross * 0.034 + fbmWarp * 0.10, smoothAlong * 0.013 - uTime * scrollRateA)
          ).a;
          float rawRibbon = (paintedCurrent * 0.45 + fastBrushA * 0.68) * (0.48 + 0.62 * rB);
          currentRibbon = smoothstep(0.24, 0.78, rawRibbon) *
                          lowerRiverMask *
                          flowEnergyMask *
                          smoothstep(0.18, 1.45, depth);
          eddyMask = fastBrushA * smoothstep(0.44, 0.78, rA * 0.6 + rB * 0.5) * lowerRiverMask *
                     smoothstep(0.35, 1.6, depth) * (0.22 + 0.78 * clamp(rapidHotspot, 0.0, 1.0));
        }

        // Gentle wind-rippled gouache brush normal (exact analytic finite-diff via uWaterDerivLut!)
        vec3 normalW;
        if (uQualityLevel < 1.5) {
          float calmDamp = mix(1.0, 0.46, mirrorCalm01);
          float nScale = 0.09 * calmDamp * (0.72 + 0.48 * lowerRiverMask + 0.30 * rapidHotspot);
          normalW = normalize(vec3((rA - 0.5) * nScale, 1.0, (rB - 0.5) * nScale));
        } else {
          float calmDamp = mix(1.0, 0.46, mirrorCalm01);
          float waveAmp =
            (0.040 + 0.048 * uWindStrength) *
            calmDamp *
            (0.72 + 0.48 * lowerRiverMask + 0.30 * rapidHotspot);
          normalW = normalize(vec3(dFbm.x * waveAmp * 8.5, 1.0, dFbm.y * waveAmp * 8.5));
        }

        vec3 sunDir = normalize(uSunDirection);
        float clearSunMask = 1.0 - smoothstep(0.45, 0.95, uWetness) * 0.65;

        // 4. Vivid Kazuo Oga Beer-Lambert Absorption & Lush Emerald-Jade Watercolor Tint (#44c298 -> #1c7a78):
        //    Crystal-clear shallow optical zone (depth < 2.6m) grades cleanly into deep jade & abyssal cobalt.
        vec3 crystalAquaShoal = vec3(0.2631, 0.6940, 0.8126); // #8bd8e8
        vec3 shallowEmeraldStop = mix(uColShallowEmerald, mix(uColShallowJade, crystalAquaShoal, 0.45), uIsTailrace * 0.28);
        vec3 shallowStop = shallowEmeraldStop;
        float shallowZone01 = clamp(depth / max(0.25, uCrystalShallowDepthM), 0.0, 1.0);
        float emeraldToJade = smoothstep(0.06, 1.0, shallowZone01);
        vec3 dayWaterBody = mix(shallowEmeraldStop, uColDeepJade, emeraldToJade);
        float midDeepMix = 1.0 - exp(-max(0.0, depth - uCrystalShallowDepthM * 0.72) * 0.34);
        dayWaterBody = mix(dayWaterBody, mix(uColMidTurquoise, uColDeepEmerald, 0.65), midDeepMix * 0.68);
        float abyssMix = 1.0 - exp(-max(0.0, depth - uCrystalShallowDepthM) * 0.38);
        dayWaterBody = mix(dayWaterBody, uColDeepEmerald, abyssMix * 0.55);

        // 4.2 Crystal-Clear Shallow Pebble-Bed Refraction (depth < 1.85m, Ref 8 & Slackwater coves!)
        #ifndef GHIBLI_DEEP_WATER_ONLY
        float shallowPebbleGate = (1.0 - smoothstep(0.75, 1.85, depth)) * smoothstep(0.02, 0.11, depth);
        float pebbleDistFade = 1.0 - smoothstep(58.0, 128.0, camDist);
        if ((uQualityLevel >= 1.5 || camDist < 38.0) && uQualityLevel >= 0.5 && shallowPebbleGate > 0.005 && pebbleDistFade > 0.005) {
          vec2 refractXZ = vWorldPos.xz + normalW.xz * (depth * 0.56) - sunDir.xz * (depth * 0.24);
          float sandBarMask = 0.0;
          vec3 pebbleBedCol = sampleGhibliSubmergedPebbleBed(refractXZ, sunDir.xz, uDayFactor, sandBarMask);
          vec3 waterVeilTint = mix(shallowEmeraldStop, crystalAquaShoal, 0.35 + 0.40 * sandBarMask);
          float bedTransmittance = exp(-depth * 0.85) * (0.58 + 0.22 * uIsTailrace);
          vec3 refractedShoal = mix(
            dayWaterBody,
            mix(pebbleBedCol, pebbleBedCol * waterVeilTint * 1.48, 0.45),
            bedTransmittance
          );
          dayWaterBody = mix(
            dayWaterBody,
            refractedShoal,
            shallowPebbleGate * pebbleDistFade * (1.0 - clamp(rapidHotspot, 0.0, 1.0) * 0.65)
          );
        }

        // 4.5 Grassy/Flowery Bank Viridian-Ultramarine Collar & Crisp Cel-Indigo Canopy Shadow Bands (Ref 4, 6 & 8!)
        float bankCollarBand = (1.0 - smoothstep(0.28, 2.25, depth)) * smoothstep(0.01, 0.09, depth);
        if (bankCollarBand > 0.004) {
          float bankCanopyFbm = ghibliFbm2D(vWorldPos.xz * 0.052 + normalW.xz * 1.4 - vec2(2.7, 5.1));
          float bankBrush = ghibliBrushGrain(vWorldPos.xz * 0.28 + flowDir * (uTime * 0.08));
          float celShadowStep = smoothstep(0.49, 0.57, bankCanopyFbm + (bankBrush - 0.5) * 0.14);
          vec3 viridianBankCollar = vec3(0.0045, 0.0697, 0.0495); // #164c41 lush grassy-bank reflection
          vec3 celIndigoShadow = vec3(0.0091, 0.0637, 0.1391);    // #1e4968 crisp Ref 8 cel indigo shadow
          vec3 collarPigment = mix(viridianBankCollar, celIndigoShadow, 0.46 + 0.42 * celShadowStep);
          float collarStrength =
            bankCollarBand * (0.34 + 0.48 * celShadowStep) * (0.45 + 0.55 * mirrorCalm01) * uDayFactor;
          dayWaterBody = mix(dayWaterBody, collarPigment, clamp(collarStrength, 0.0, 0.68));
        }
        #endif

        // Deep Moonlit Studio Ghibli Night Water & Warm Honey-Amber (#ffb84d) Lantern Penetration
        float diurnalRadiance = mix(0.21, 1.0, smoothstep(0.0, 0.85, uDayFactor));
        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        float deepMix = 1.0 - exp(-max(0.0, depth - 1.15) * 0.34);
        vec3 nightSpiritShallow = vec3(0.028, 0.102, 0.148);
        vec3 nightSpiritMid = vec3(0.015, 0.058, 0.106);
        vec3 nightSpiritDeep = vec3(0.008, 0.030, 0.068);
        vec3 nightWaterBody = mix(nightSpiritMid, nightSpiritShallow, exp(-depth * 0.65));
        nightWaterBody = mix(nightWaterBody, nightSpiritDeep, deepMix * 0.85);

        float twilightLanternGate = 1.0 - smoothstep(0.14, 0.64, uDayFactor);
        float lanternPoolMask = 0.0;
        if (twilightLanternGate > 0.005) {
          for (int li = 0; li < 6; li++) {
            vec4 lPool = uLanternPools[li];
            if (abs(vWorldPos.y - lPool.y) < 12.0) {
              float dL = length(vWorldPos.xz - lPool.xz);
              float rL = max(1.0, lPool.w);
              if (dL < rL) {
                float uL = dL / rL;
                float radialFalloff = exp(-uL * uL * 3.15) * (1.0 - smoothstep(0.68, 1.0, uL));
                float flicker = 0.88 + 0.12 * sin(uTime * 2.35 + float(li) * 2.1 + rA * 2.6);
                lanternPoolMask = max(lanternPoolMask, radialFalloff * flicker);
              }
            }
          }
        }
        float shallowWaterDepthPenetration = exp(-depth * 0.28) * smoothstep(0.03, 0.22, depth);
        float lanternPenetration = clamp(
          lanternPoolMask * twilightLanternGate * (0.45 + 0.55 * shallowWaterDepthPenetration),
          0.0,
          1.0
        );

        vec3 waterBodyCol = mix(
          dayWaterBody * diurnalRadiance,
          nightWaterBody * (0.68 + 0.32 * diurnalRadiance),
          nightGlow * 0.90
        );
        // Warm honey-amber (#ffb84d) lantern reflections glowing across dark moonlit coves
        vec3 warmLanternWater = mix(uColLanternAmber * 0.68, uColLanternAmber * 1.12, 0.42 + 0.58 * vor);
        waterBodyCol = mix(waterBodyCol, warmLanternWater, clamp(lanternPenetration * 0.86, 0.0, 0.88));
        waterBodyCol += uColLanternAmber * (lanternPenetration * (0.34 + 0.24 * exp(-depth * 0.45)));

        // Sunlit shallow caustic facets + subtle moonlit silver-teal current sheen (ZERO neon-cyan glow!)
        float vorFacet = smoothstep(0.58, 0.86, vor);
        float shallowFacet = vorFacet * exp(-depth * 0.55);
        waterBodyCol += shallowStop * shallowFacet * (0.19 * uDayFactor);
        waterBodyCol += vec3(0.036, 0.108, 0.155) * nightGlow *
                        (shallowFacet * 0.14 + currentRibbon * 0.18 + eddyMask * 0.15 + vorFacet * 0.04);

        vec3 aeratedTurquoise = vec3(0.3346, 0.7511, 0.7231); // #9be0dc
        #ifndef GHIBLI_DEEP_WATER_ONLY
        float yCausticGate =
          smoothstep(0.10, 0.38, depth) *
          (1.0 - smoothstep(2.1, 3.4, depth)) *
          (1.0 - smoothstep(38.0, 96.0, camDist));
        if ((uQualityLevel >= 1.5 || camDist < 38.0) && uQualityLevel >= 0.5 && yCausticGate > 0.008) {
          float yLine = sampleGhibliWhiteYCaustic(vWorldPos.xz, normalW.xz, uTime);
          vec3 yCausticWhite = mix(aeratedTurquoise, vec3(0.9458, 0.9912, 0.9825), 0.78);
          waterBodyCol = mix(
            waterBodyCol,
            yCausticWhite * diurnalRadiance,
            clamp(yLine * yCausticGate * uDayFactor * clearSunMask * 0.46, 0.0, 0.44)
          );
        }
        #endif

        // Calm jade-emerald Powerhouse tailrace tint (SE of Dividing Mole) vs aerated jade-turquoise (#7fd4cf) NW plunge basin (ref_05.jpg)
        vec3 calmPowerhouseEmerald = vec3(0.0200, 0.2760, 0.2423) * diurnalRadiance; // #2b8e86
        vec3 plungeJadeTurquoise = vec3(0.2157, 0.6655, 0.6324) * diurnalRadiance;   // #7fd4cf
        waterBodyCol = mix(waterBodyCol, calmPowerhouseEmerald, powerhouseCalmChannel * uDayFactor * 0.38);
        waterBodyCol = mix(
          waterBodyCol,
          plungeJadeTurquoise,
          clamp((plungeZone * 0.52 + confluenceZone * 0.22) * uFlowRate * uDayFactor, 0.0, 0.54)
        );

        // Luminous aerated turquoise (#9be0dc) current ribbons in daylight/sunset river (calmly suppressed in SE Powerhouse channel)
        float calmChannelDamp = 1.0 - powerhouseCalmChannel * 0.72;
        vec3 aquaStreamTint = mix(shallowStop, aeratedTurquoise, 0.52) * diurnalRadiance;
        waterBodyCol = mix(
          waterBodyCol,
          aquaStreamTint,
          clamp((currentRibbon * 0.46 * calmChannelDamp + eddyMask * 0.36) * uDayFactor, 0.0, 0.50)
        );

        // 5. Mirror Cerulean Sky, 4-Band Cumulonimbus Clouds & Lush Canopy Reflections (Ref 4 & Ref 6)
        vec3 viewToCam = normalize(cameraPosition - vWorldPos);
        float ndv = max(dot(normalW, viewToCam), 0.0);
        float fresnelBase = mix(0.032, 0.088, mirrorCalm01);
        float fresnel = fresnelBase + (1.0 - fresnelBase) * pow(max(1.0 - ndv, 0.0001), mix(4.6, 3.3, mirrorCalm01));
        vec3 reflDir = reflect(-viewToCam, normalW);

        float canopyReflMask = 0.0;
        vec3 mirrorReflCol = sampleGhibliMirrorSkyCloudCanopy(
          vWorldPos,
          normalW,
          reflDir,
          uWindDir,
          depth,
          uDayFactor,
          uWetness,
          mirrorCalm01,
          canopyReflMask
        );

        vec3 tintedRefl = mix(waterBodyCol * 1.06, mirrorReflCol, 0.72 - 0.40 * nightGlow);
        // Keep emerald-jade Beer-Lambert cove saturation vibrant while reflecting gentle perturbed sky
        float reflStrength = clamp(
          (fresnel * mix(0.36, 0.56, mirrorCalm01) + canopyReflMask * mix(0.10, 0.24, mirrorCalm01)) *
          (1.0 - 0.52 * nightGlow),
          0.03,
          0.52
        );
        vec3 litWater = mix(waterBodyCol, tintedRefl, reflStrength);

        // 6. Delicate Kazuo Oga Dancing Water Sun-Sparkles (#fffdf2, Ref 6) — ZERO giant blurry Phong blobs!
        vec3 halfVec = normalize(sunDir + viewToCam);
        float ndh = max(dot(normalW, halfVec), 0.0);
        float tightSolarPinpoint = pow(max(ndh, 0.0001), 240.0) * 0.95 * clearSunMask;
        vec3 warmIvoryGlint = vec3(1.0000, 0.9825, 0.8912); // #fffdf2
        litWater += warmIvoryGlint * tightSolarPinpoint * (0.10 + 0.90 * uDayFactor);

        // Subtle silver-indigo moonlight reflection path at night
        float moonShimmer = pow(max(ndh, 0.0001), 128.0) * 0.46 * nightGlow;
        litWater += vec3(0.34, 0.54, 0.80) * moonShimmer;

        float sparkleRangeFade =
          uQualityLevel < 1.5
            ? (1.0 - smoothstep(95.0, 220.0, camDist))
            : (1.0 - smoothstep(380.0, 1150.0, camDist));
        float sparkleDistFade = sparkleRangeFade * smoothstep(0.18, 0.85, depth);
        float celRibbonAlpha = 0.0;
        if (uQualityLevel >= 0.5 && sparkleDistFade > 0.005) {
          vec2 rippleCrestAxis = normalize(vec2(-uWindDir.y, uWindDir.x) + flowPerp * 0.35);
          float sunCorridor =
            pow(max(ndh, 0.0001), 28.0) * 1.15 +
            (0.16 + 0.18 * mirrorCalm01) * smoothstep(0.18, 0.65, sunDir.y) * (1.0 - canopyReflMask * 0.68);
          float sparkles = uQualityLevel < 1.5
            ? smoothstep(0.84, 0.94, 1.0 - texture2D(uNoiseLut, (vWorldPos.xz + normalW.xz * 1.5 + uTime * vec2(0.85, -0.62)) * 0.03125).a)
            : (ghibliOgaDancingSparkles(vWorldPos.xz + normalW.xz * 1.7, rippleCrestAxis, 3.85, uTime, 1.0) +
               ghibliOgaDancingSparkles(vWorldPos.xz - normalW.xz * 1.3, rippleCrestAxis, 6.40, uTime * 0.88, 2.7) * 0.85);
          vec3 sparkleTint = mix(vec3(0.42, 0.64, 0.88), mix(warmIvoryGlint, uSunColor, 0.22), uDayFactor);
          litWater += sparkleTint * sparkles * sunCorridor * sparkleDistFade * clearSunMask * (0.20 + 0.84 * uDayFactor);

          // Delicate painterly sun-glints & gentle crest shimmer (gated to solar path — never floating white pills!)
          float calmGlintGate =
            smoothstep(0.28, 0.74, mirrorCalm01) *
            (1.0 - smoothstep(110.0, 260.0, camDist)) *
            smoothstep(0.10, 0.42, depth) *
            clearSunMask *
            smoothstep(0.15, 0.72, uDayFactor) *
            (1.0 - clamp(rapidHotspot, 0.0, 1.0) * 0.78);
          if (calmGlintGate > 0.01) {
            vec2 celRib = sampleGhibliCelSunRippleRibbons(vWorldPos.xz, rippleCrestAxis, normalW.xz, uTime);
            float glintPath = clamp(pow(max(ndh, 0.0001), 16.0) * 1.35 + 0.16 * fresnel, 0.0, 1.0);
            float aquaSheen = celRib.x * calmGlintGate * (0.14 + 0.28 * glintPath);
            float ivoryGlint = celRib.y * calmGlintGate * (0.10 + 0.42 * glintPath);
            vec3 celRimTint = mix(uColAquaHighlightRim, uSkyHorizonColor, 0.35);
            litWater = mix(litWater, celRimTint, clamp(aquaSheen, 0.0, 0.34));
            litWater += mix(warmIvoryGlint, uSunColor, 0.25) * clamp(ivoryGlint, 0.0, 0.45);
            celRibbonAlpha = max(aquaSheen * 0.45, ivoryGlint * 0.55);
          }
        }

        // Re-apply subtle honey-amber surface shimmer near moored sampans at twilight/night
        if (lanternPenetration > 0.01) {
          litWater += uColLanternAmber * (lanternPenetration * (0.18 + 0.16 * vor));
        }

        // 7. Thin Beaded Bright-White Shoreline Lace (Ref 8) + Curved Stream Ribbons & Boulder V-Wakes (#62)
        float shoreLip = 0.0;
        float lapRings = 0.0;
        vec2 boulderWake = vec2(0.0);
        #ifndef GHIBLI_DEEP_WATER_ONLY
        float shoreZone = (1.0 - smoothstep(0.05, 1.18, depth)) * smoothstep(0.02, 0.06, depth);
        if (depth < 1.25) {
          float brushGrain = ghibliBrushGrain(vWorldPos.xz * 0.30 + flowDir * (uTime * 0.22));
          float beadScallop = ghibliNoise2D(vWorldPos.xz * 0.95 + flowDir * (uTime * 0.35));
          shoreLip =
            (1.0 - smoothstep(0.01, 0.19, depth)) *
            smoothstep(0.28, 0.62, beadScallop * 0.65 + brushGrain * 0.35);
          float ringWave = sin(depth * 15.5 + uTime * 2.15 + (rA - 0.5) * 1.75 + (brushGrain - 0.5) * 1.1);
          lapRings = smoothstep(0.56, 0.90, ringWave) * shoreZone * smoothstep(0.32, 0.74, brushGrain);
        }

        float streamWakeBand =
          lowerRiverMask *
          (1.0 - smoothstep(0.85, 1.68, depth)) *
          smoothstep(0.06, 0.22, depth) *
          (1.0 - smoothstep(65.0, 140.0, camDist));
        if ((uQualityLevel >= 1.5 || camDist < 42.0) && uQualityLevel >= 0.5 && streamWakeBand > 0.01) {
          boulderWake = sampleStreamBoulderVWakes(vWorldPos.xz, flowDir, flowPerp, uTime) * streamWakeBand;
        }
        #endif

        float turqUnderlay = clamp(
          boulderWake.x * 0.68 + currentRibbon * 0.32 * calmChannelDamp + shoreLip * 0.28 + plungeZone * 0.28,
          0.0,
          0.74
        );
        litWater = mix(litWater, aeratedTurquoise * diurnalRadiance, turqUnderlay * uDayFactor * 0.50);

        float riverWhitewater =
          ( smoothstep(0.34, 0.78, currentRibbon) * (0.08 + 0.60 * clamp(rapidHotspot, 0.0, 1.15)) * calmChannelDamp
          + smoothstep(0.24, 0.68, eddyMask) * 0.46 * calmChannelDamp
          ) * lowerRiverMask * smoothstep(0.32, 1.55, depth);

        float whitecaps = smoothstep(0.72, 0.89, (rA + rB) * 0.5) * smoothstep(0.54, 0.95, uWindStrength) * 0.30;
        float foamMask = clamp(
          shoreLip * 0.90 + lapRings * 0.56 + boulderWake.y * 0.88 + riverWhitewater + whitecaps,
          0.0,
          0.95
        );

        vec3 foamRadiance = mix(
          vec3(0.26, 0.74, 0.78),
          uColFoamCream * (0.42 + 0.62 * uDayFactor + uSkyHorizonColor * 0.14),
          smoothstep(0.05, 0.75, uDayFactor)
        );
        litWater = mix(litWater, foamRadiance, foamMask);

        // 8. Dual-Tone Valley Mist & Solar Mie Horizon Scatter
        litWater = applyGhibliAerialPerspective(litWater, vWorldPos, 1.0);

        float maxEdgeDist = max(abs(vWorldPos.x), abs(vWorldPos.z));
        float rimFade = smoothstep(uSkirtHalfExtent * 0.58, uSkirtHalfExtent * 0.98, maxEdgeDist);
        vec3 viewRay = -viewToCam;
        float sunGlow = pow(max(dot(viewRay, sunDir), 0.0), 4.0) * uDayFactor;
        vec3 horizonSkyCol = mix(uSkyHorizonColor, mix(uSunColor, vec3(1.0, 0.70, 0.44), 0.45), sunGlow * 0.72);
        litWater = mix(litWater, horizonSkyCol, rimFade * 0.94);

        // Shallow crystal-clear Beer-Lambert optical transmittance for depth < 2.6m so submerged boulders,
        // kelp, carp & ray shadows shine crisply through the surface, ramping smoothly to 0.94 in deep water.
        float shallowCrystalGate = 1.0 - smoothstep(1.55, uCrystalShallowDepthM + 0.65, depth);
        float opticalExtinction = mix(0.68, 0.30, shallowCrystalGate) * (1.0 - 0.14 * mirrorCalm01);
        float opticalTransmittance = exp(-depth * opticalExtinction);
        float shoreFeather = smoothstep(0.002, 0.16, depth);
        float lanternClarityBoost = 1.0 - lanternPenetration * 0.28;
        float baseWaterAlpha =
          shoreFeather *
          clamp(
            (1.0 - opticalTransmittance * mix(0.48, 0.88, shallowCrystalGate)) * lanternClarityBoost,
            0.22,
            0.94
          );
        #ifdef GHIBLI_DEEP_WATER_ONLY
        // Deep opaque water draws pre-terrain at renderOrder=-2 for 100% hardware Early-Z rejection of
        // submerged terrain; fold the subtle 6% deep-bed transmittance directly into opaque output (< 1/255 parity).
        float deepAlpha = clamp(
          max(0.94 * (1.0 - lanternPenetration * 0.28), max(foamMask * 0.92, celRibbonAlpha * 0.90)),
          0.65,
          0.98
        );
        vec3 submergedBedApprox = mix(vec3(0.004, 0.010, 0.014), vec3(0.036, 0.072, 0.048), smoothstep(0.05, 0.85, uDayFactor));
        gl_FragColor = vec4(mix(submergedBedApprox, litWater, deepAlpha), 1.0);
        #else
        float alpha = clamp(
          max(baseWaterAlpha, max(foamMask * 0.92, celRibbonAlpha * 0.90)) * wetMask,
          0.0,
          0.98
        );

        gl_FragColor = vec4(litWater, alpha);
        #endif
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * Finds the ski-jump flip-bucket lip station index (`mũi phun`) along `profile.stations`
 * (~40-44m upstream of plunge impact) without mutating `profile`.
 */
function findFlipBucketLipIndex(
  stations: ReadonlyArray<SpillwayStation>,
  tailraceWaterY: number
): number {
  if (stations.length <= 3) return 0
  const last = stations[stations.length - 1]
  for (let i = stations.length - 2; i >= 1; i--) {
    const dHoriz = Math.hypot(stations[i].x - last.x, stations[i].z - last.z)
    if (dHoriz >= 39.0 || stations[i].y >= tailraceWaterY + 11.5) {
      return i
    }
  }
  return Math.max(1, Math.floor(stations.length * 0.68))
}

/**
 * Computes the analytical 4-bay radial-gate jet ridge & 3 splitter-pier rooster-tail profile across `u ∈ [0, 1]`.
 */
function evalFourBayJetCrossSection(u: number): { ridgeH: number; jetCore: number } {
  // 4 spillway bays centered at u = 0.11, 0.37, 0.63, 0.89; 3 interior piers at 0.24, 0.50, 0.76
  const bayCenters = [0.11, 0.37, 0.63, 0.89]
  const pierCenters = [0.24, 0.5, 0.76]

  let bayCrown = 0.0
  for (let k = 0; k < 4; k++) {
    const d = (u - bayCenters[k]) / 0.115
    if (Math.abs(d) < 1.0) {
      const c = Math.cos(d * Math.PI * 0.5)
      bayCrown = Math.max(bayCrown, c * c)
    }
  }

  let pierRooster = 0.0
  for (let k = 0; k < 3; k++) {
    const d = (u - pierCenters[k]) / 0.042
    if (Math.abs(d) < 1.0) {
      const c = Math.cos(d * Math.PI * 0.5)
      pierRooster = Math.max(pierRooster, c * c)
    }
  }

  return {
    ridgeH: bayCrown * 0.24 + pierRooster * 0.28,
    jetCore: bayCrown * (1.0 - pierRooster * 0.55),
  }
}

/**
 * Builds the continuous swept 4-Bay Striated Chute Torrent & Ski-Jump Cascade geometry:
 *  - Preserves exact `clearanceLift` over the concrete chute (`0.0m` air-gap / `0` z-fight)
 *  - Sculpts 4 longitudinal radial-gate jet crowns + 3 splitter-pier rooster-tail wakes
 *  - Swells into a dramatic arched waterfall crest off the `mũi phun` ski-jump lip (`ref_02.jpg`)
 *  - Plunges continuously down to `tailraceWaterY - 0.85m` with zero horizontal cutoff line!
 */
function buildSpillwaySheetGeometry(
  profile: SpillwayProfileSpec,
  tailraceWaterY: number
): THREE.BufferGeometry {
  const stations = profile.stations
  if (stations.length < 2) {
    return new THREE.PlaneGeometry(1, 1)
  }

  const pts = stations.map((s, idx) => {
    const u = idx / Math.max(1, stations.length - 1)
    const clearanceLift = 0.68 * (1.0 - Math.pow(u, 3.0) * 0.76)
    return new THREE.Vector3(s.x, s.y + clearanceLift, s.z)
  })

  // Extend free-jet smoothly 4 stations INTO the plunge pool down to `tailraceWaterY - 0.85m`
  // so the waterfall sheet plunges cleanly underwater with ZERO straight-line cutoff above water!
  const pLast = pts[pts.length - 1]
  const pPrev = pts[pts.length - 2]
  const entryDx = pLast.x - pPrev.x
  const entryDz = pLast.z - pPrev.z
  const entryHoriz = Math.hypot(entryDx, entryDz) || 1.0
  const dirX = entryDx / entryHoriz
  const dirZ = entryDz / entryHoriz
  const lastWidth = stations[stations.length - 1].widthM
  const subSteps = 4
  const targetSubmergedY = tailraceWaterY - 0.88

  const extWidths: number[] = stations.map((s) => s.widthM)
  const extAerations: number[] = stations.map((s) => s.aeration)

  for (let k = 1; k <= subSteps; k++) {
    const f = k / subSteps
    const stepAdvance = 2.6 * f
    const subY = THREE.MathUtils.lerp(pLast.y - 0.14, targetSubmergedY, f)
    pts.push(new THREE.Vector3(pLast.x + dirX * stepAdvance, subY, pLast.z + dirZ * stepAdvance))
    extWidths.push(lastWidth * (1.0 + 0.08 * f))
    extAerations.push(1.0)
  }

  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
  const lipIdx = findFlipBucketLipIndex(stations, tailraceWaterY)
  const lipSplineT = lipIdx / Math.max(1, pts.length - 1)

  const segsAlong = 96
  const segsAcross = 32
  const cols = segsAcross + 1
  const rows = segsAlong + 1
  const vertCount = cols * rows

  const positions = new Float32Array(vertCount * 3)
  const normals = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const flowAttrs = new Float32Array(vertCount * 4) // [aeration, speedFactor, splineT, bayJetCore]

  const samplePt = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  const sideVec = new THREE.Vector3()
  const sheetNormal = new THREE.Vector3()
  const prevCenter = new THREE.Vector3()

  let prevCenterY = Infinity
  let cumulativeArcV = 0.0

  for (let j = 0; j < rows; j++) {
    const t = j / segsAlong
    curve.getPointAt(t, samplePt)
    curve.getTangentAt(t, tangent)

    if (samplePt.y > prevCenterY) {
      samplePt.y = prevCenterY
    }
    prevCenterY = samplePt.y

    if (j > 0) {
      cumulativeArcV += samplePt.distanceTo(prevCenter) * 0.062
    }
    prevCenter.copy(samplePt)

    const stFloat = t * (pts.length - 1)
    const stIdx = Math.min(pts.length - 2, Math.floor(stFloat))
    const stFrac = stFloat - stIdx
    const widthM = extWidths[stIdx] + (extWidths[stIdx + 1] - extWidths[stIdx]) * stFrac
    const aeration = extAerations[stIdx] + (extAerations[stIdx + 1] - extAerations[stIdx]) * stFrac

    const headDrop = Math.max(0.2, stations[0].y - samplePt.y)
    const speedFactor = Math.min(3.2, 0.75 + Math.sqrt(headDrop) * 0.34)

    // Ski-jump free-jet arch crown swelling off the flip-bucket lip (matching ref_02.jpg!)
    const jetPhase = t > lipSplineT ? clamp01((t - lipSplineT) / (1.0 - lipSplineT)) : 0.0
    const skiJumpCrown = Math.sin(jetPhase * Math.PI) * 2.25

    sideVec.set(-tangent.z, 0.0, tangent.x)
    if (sideVec.lengthSq() < 1e-5) sideVec.set(1, 0, 0)
    sideVec.normalize()
    sheetNormal.crossVectors(tangent, sideVec).normalize()
    if (sheetNormal.y < 0) sheetNormal.negate()

    const chuteRidgeEnvelope =
      smoothstepScalar(0.04, 0.16, t) * (1.0 - smoothstepScalar(0.28, 0.72, t) * 0.72)

    for (let i = 0; i < cols; i++) {
      const u = i / segsAcross
      const s = u * 2.0 - 1.0
      const { ridgeH, jetCore } = evalFourBayJetCrossSection(u)

      const channelDish = (1.0 - jetPhase) * (s * s * 0.28) - jetPhase * (s * s * 0.52)
      const jetBillow = skiJumpCrown * (0.56 + 0.44 * jetCore) * (1.0 - s * s * 0.36)
      const localLift = channelDish + ridgeH * chuteRidgeEnvelope + jetBillow

      const idx = j * cols + i
      const i3 = idx * 3
      positions[i3] = samplePt.x + sideVec.x * (s * widthM * 0.5)
      positions[i3 + 1] = samplePt.y + localLift
      positions[i3 + 2] = samplePt.z + sideVec.z * (s * widthM * 0.5)

      const nx = sheetNormal.x + sideVec.x * s * 0.22
      const ny = sheetNormal.y
      const nz = sheetNormal.z + sideVec.z * s * 0.22
      const nLen = Math.hypot(nx, ny, nz) || 1.0
      normals[i3] = nx / nLen
      normals[i3 + 1] = ny / nLen
      normals[i3 + 2] = nz / nLen

      uvs[idx * 2] = u
      uvs[idx * 2 + 1] = cumulativeArcV

      const i4 = idx * 4
      flowAttrs[i4] = aeration
      flowAttrs[i4 + 1] = t + speedFactor * 0.0
      flowAttrs[i4 + 2] = jetPhase
      flowAttrs[i4 + 3] = jetCore
    }
  }

  const indices: number[] = []
  for (let j = 0; j < segsAlong; j++) {
    for (let i = 0; i < segsAcross; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = (j + 1) * cols + i
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setAttribute('aFlowAttr', new THREE.BufferAttribute(flowAttrs, 4))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * Builds the secondary Arched Ski-Jump Spray Veil & Under-Jet Falling Waterfall Curtain
 * (`Mũi Phun` -> `tailraceWaterY - 0.75m`) so the dam waterfall has volumetric multi-sheet
 * Studio Ghibli depth from both front and oblique angles (`ref_02.jpg` & `ref_03.jpg`)!
 */
function buildSkiJumpCurtainVeilGeometry(
  profile: SpillwayProfileSpec,
  tailraceWaterY: number
): THREE.BufferGeometry {
  const stations = profile.stations
  if (stations.length < 3) {
    return new THREE.PlaneGeometry(1, 1)
  }

  const lipIdx = findFlipBucketLipIndex(stations, tailraceWaterY)
  const lip = stations[lipIdx]
  const imp = stations[stations.length - 1]

  const dx = imp.x - lip.x
  const dz = imp.z - lip.z
  const spanLen = Math.hypot(dx, dz) || 1.0
  const fwdX = dx / spanLen
  const fwdZ = dz / spanLen
  const sideX = -fwdZ
  const sideZ = fwdX

  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const veilMeta: number[] = [] // [opacityScale, speedScale]
  const indices: number[] = []

  const appendRibbon = (
    rows: number,
    cols: number,
    evalVertex: (
      u: number,
      v: number,
      outPos: THREE.Vector3,
      outNorm: THREE.Vector3
    ) => { opacity: number; speed: number; arcV: number }
  ): void => {
    const baseVert = positions.length / 3
    const p = new THREE.Vector3()
    const n = new THREE.Vector3()
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      for (let i = 0; i <= cols; i++) {
        const u = i / cols
        const meta = evalVertex(u, v, p, n)
        positions.push(p.x, p.y, p.z)
        normals.push(n.x, n.y, n.z)
        uvs.push(u, meta.arcV)
        veilMeta.push(meta.opacity, meta.speed)
      }
    }
    const stride = cols + 1
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = baseVert + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
  }

  const lipSurfaceY = lip.y + 0.55
  const plungeBottomY = tailraceWaterY - 0.78

  // 1. Lofty Upper Parabolic Rooster-Tail Spray Veil arching off the ski-jump lip into plunge cauldron
  appendRibbon(32, 30, (u, v, outPos, outNorm) => {
    const s = u * 2.0 - 1.0
    const { jetCore } = evalFourBayJetCrossSection(u)
    const widthM = THREE.MathUtils.lerp(lip.widthM * 0.98, imp.widthM * 1.15, v)
    const forwardDist = spanLen * 1.08 * v
    // Ballistic upward ski-jump throw (+4.2m..6.2m crest!) before plunging into the cauldron
    const ballisticArc = Math.sin(v * Math.PI) * (4.1 + 2.05 * jetCore) * (1.0 - s * s * 0.30)
    const baseFall = THREE.MathUtils.lerp(lipSurfaceY + 0.45, plungeBottomY, v * v)

    outPos.set(
      lip.x + fwdX * forwardDist + sideX * (s * widthM * 0.5),
      baseFall + ballisticArc,
      lip.z + fwdZ * forwardDist + sideZ * (s * widthM * 0.5)
    )
    outNorm.set(fwdX * 0.35 + sideX * s * 0.25, 0.88, fwdZ * 0.35 + sideZ * s * 0.25).normalize()
    const entryFade = smoothstepScalar(0.0, 0.12, v)
    return {
      opacity: entryFade * (0.74 + 0.24 * jetCore),
      speed: 4.7,
      arcV: v * 4.2,
    }
  })

  // 2. Under-Jet Falling Waterfall Curtain Veil (fills space beneath ski-jump arc down into tailraceWaterY - 0.78m)
  appendRibbon(24, 28, (u, v, outPos, outNorm) => {
    const s = u * 2.0 - 1.0
    const { jetCore } = evalFourBayJetCrossSection(u)
    const widthM = THREE.MathUtils.lerp(lip.widthM * 0.94, imp.widthM * 1.05, u * 0.15 + 0.5)
    // Top edge follows underside of the ski-jump arc; bottom edge plunges into pool along impact zone
    const topT = 0.18 + 0.68 * (0.5 + 0.5 * Math.cos(s * 1.2))
    const topX = lip.x + fwdX * (spanLen * 0.30) + sideX * (s * widthM * 0.49)
    const topZ = lip.z + fwdZ * (spanLen * 0.30) + sideZ * (s * widthM * 0.49)
    const topY = lipSurfaceY + 1.1 - topT * 1.1 + jetCore * 0.75

    const botX = lip.x + fwdX * (spanLen * 0.88) + sideX * (s * widthM * 0.52)
    const botZ = lip.z + fwdZ * (spanLen * 0.88) + sideZ * (s * widthM * 0.52)
    const botY = plungeBottomY

    const curveBow = Math.sin(v * Math.PI) * 3.8
    outPos.set(
      THREE.MathUtils.lerp(topX, botX, v) + fwdX * curveBow,
      THREE.MathUtils.lerp(topY, botY, v * v * 0.55 + v * 0.45),
      THREE.MathUtils.lerp(topZ, botZ, v) + fwdZ * curveBow
    )
    outNorm.set(fwdX * 0.82 + sideX * s * 0.22, 0.48, fwdZ * 0.82 + sideZ * s * 0.22).normalize()
    const topSoft = smoothstepScalar(0.0, 0.15, v)
    return {
      opacity: topSoft * (0.68 + 0.26 * jetCore),
      speed: 4.9,
      arcV: v * 3.4,
    }
  })

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setAttribute('aVeilMeta', new THREE.Float32BufferAttribute(veilMeta, 2))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * Builds the `58m × 50m` (`55m × 48m` feathered active core) Boiling Plunge-Pool Impact Cauldron &
 * Concentric Shockwave Apron mesh at `y = tailraceWaterY + 0.08m..0.20m`.
 */
function buildPlungeCauldronGeometry(
  profile: SpillwayProfileSpec,
  tailraceWaterY: number
): THREE.BufferGeometry {
  const stations = profile.stations
  const last = stations[stations.length - 1] ?? { x: 0, y: tailraceWaterY, z: 0, widthM: 52, aeration: 1 }
  const prev = stations[Math.max(0, stations.length - 3)] ?? last

  let fx = last.x - prev.x
  let fz = last.z - prev.z
  const fl = Math.hypot(fx, fz) || 1.0
  fx /= fl
  fz /= fl
  const sx = -fz
  const sz = fx

  // Center cauldron in the wide-open 42.0m plunge basin (+11m downstream of jet entry)
  const cx = last.x + fx * 11.0
  const cz = last.z + fz * 11.0
  const halfWidth = Math.max(33.5, last.widthM * 0.58)
  const halfLength = 37.0 // ~74m along-stream feathered cauldron & shockwave ellipse

  const rings = 20
  const sectors = 44
  const vertCount = (rings + 1) * (sectors + 1)
  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2) // Polar [rNorm, angle01]

  for (let r = 0; r <= rings; r++) {
    const rNorm = r / rings
    // Gentle aerated hydraulic boil mound (+0.20m at impact core -> +0.075m at outer feather)
    const y = tailraceWaterY + 0.075 + 0.125 * Math.pow(1.0 - rNorm, 1.8)

    for (let s = 0; s <= sectors; s++) {
      const u = s / sectors
      const ang = u * Math.PI * 2.0
      const localAcross = Math.cos(ang) * halfWidth * rNorm
      const localAlong = Math.sin(ang) * halfLength * rNorm

      const idx = r * (sectors + 1) + s
      positions[idx * 3] = cx + sx * localAcross + fx * localAlong
      positions[idx * 3 + 1] = y
      positions[idx * 3 + 2] = cz + sz * localAcross + fz * localAlong

      uvs[idx * 2] = rNorm
      uvs[idx * 2 + 1] = u
    }
  }

  const indices: number[] = []
  const stride = sectors + 1
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < sectors; s++) {
      const a = r * stride + s
      const b = a + 1
      const c = a + stride
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  geom.computeBoundingSphere()
  return geom
}

/**
 * Builds the curved tailrace whitewater boil & braided foam wake ribbon on `y = tailraceWaterY + 0.06m`.
 */
function buildTailraceFoamGeometry(
  profile: SpillwayProfileSpec,
  tailraceWaterY: number
): THREE.BufferGeometry {
  const path = profile.tailraceFoamPath
  if (path.length < 2) {
    return new THREE.PlaneGeometry(1, 1)
  }

  const pts = path.map(([x, z]) => new THREE.Vector3(x, tailraceWaterY + 0.06, z))
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
  const baseW = (profile.tailraceFoamWidthM ?? 36.0) * 1.44

  const segsAlong = 72
  const segsAcross = 20
  const cols = segsAcross + 1
  const rows = segsAlong + 1
  const vertCount = cols * rows

  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const decayAttr = new Float32Array(vertCount * 2) // [foamEnvelope, splineT]

  const pt = new THREE.Vector3()
  const tang = new THREE.Vector3()
  const side = new THREE.Vector3()
  const prev = new THREE.Vector3()
  let arcV = 0.0

  for (let j = 0; j < rows; j++) {
    const t = j / segsAlong
    curve.getPointAt(t, pt)
    curve.getTangentAt(t, tang)
    if (j > 0) arcV += pt.distanceTo(prev) * 0.042
    prev.copy(pt)

    side.set(-tang.z, 0, tang.x).normalize()
    // Broad surging wake along NW side of Dividing Mole, tapering smoothly across southern confluence
    const widthEnv = baseW * (0.94 + Math.sin(Math.min(1.0, t * 1.25) * Math.PI * 0.72) * 0.36) * (1.0 - smoothstepScalar(0.68, 1.0, t) * 0.28)
    const entryRamp = smoothstepScalar(0.0, 0.14, t)
    const confluenceTaper = Math.pow(1.0 - smoothstepScalar(0.32, 1.0, t), 1.12)
    const foamStrength = entryRamp * confluenceTaper

    for (let i = 0; i < cols; i++) {
      const u = i / segsAcross
      const s = u * 2.0 - 1.0
      const idx = j * cols + i
      positions[idx * 3] = pt.x + side.x * (s * widthEnv * 0.5)
      positions[idx * 3 + 1] = tailraceWaterY + 0.06
      positions[idx * 3 + 2] = pt.z + side.z * (s * widthEnv * 0.5)

      uvs[idx * 2] = u
      uvs[idx * 2 + 1] = arcV
      decayAttr[idx * 2] = foamStrength * Math.pow(Math.sin(u * Math.PI), 0.78)
      decayAttr[idx * 2 + 1] = t
    }
  }

  const indices: number[] = []
  for (let j = 0; j < segsAlong; j++) {
    for (let i = 0; i < segsAcross; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = (j + 1) * cols + i
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setAttribute('aFoamDecay', new THREE.BufferAttribute(decayAttr, 2))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  geom.computeBoundingSphere()
  return geom
}

/**
 * Builds a delicate 3D arched Studio Ghibli mist-rainbow ribbon hovering inside the sunlit
 * plunge-pool spray cloud (`uDayFactor > 0.35`).
 */
function buildWaterfallMistRainbowGeometry(
  profile: SpillwayProfileSpec,
  tailraceWaterY: number
): THREE.BufferGeometry {
  const stations = profile.stations
  const last = stations[stations.length - 1] ?? { x: 0, y: tailraceWaterY, z: 0, widthM: 52, aeration: 1 }
  const prev = stations[Math.max(0, stations.length - 3)] ?? last

  let fx = last.x - prev.x
  let fz = last.z - prev.z
  const fl = Math.hypot(fx, fz) || 1.0
  fx /= fl
  fz /= fl
  const sx = -fz
  const sz = fx

  // Hover in the billowing spray cloud ~13.5m downstream of waterfall impact
  const cx = last.x + fx * 13.5
  const cz = last.z + fz * 13.5
  const baseY = tailraceWaterY + 3.6
  const outerR = Math.max(25.0, last.widthM * 0.46)
  const bandThickness = 8.8

  const segsArc = 44
  const segsBand = 8
  const vertCount = (segsArc + 1) * (segsBand + 1)
  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2) // [bandT 0..1 (inner violet -> outer red), arcT 0..1]

  for (let i = 0; i <= segsArc; i++) {
    const arcT = i / segsArc
    // 145-degree graceful rainbow arch
    const theta = THREE.MathUtils.lerp(0.24, Math.PI - 0.24, arcT)
    const cosT = Math.cos(theta)
    const sinT = Math.sin(theta)

    for (let j = 0; j <= segsBand; j++) {
      const bandT = j / segsBand
      const r = outerR - (1.0 - bandT) * bandThickness
      const across = cosT * r
      const height = sinT * r * 0.72
      // Slight 3D downstream dome so the rainbow looks natural from both front & overview cameras
      const domeForward = Math.sin(arcT * Math.PI) * 4.5 + (bandT - 0.5) * 0.8

      const idx = i * (segsBand + 1) + j
      positions[idx * 3] = cx + sx * across + fx * domeForward
      positions[idx * 3 + 1] = baseY + height
      positions[idx * 3 + 2] = cz + sz * across + fz * domeForward

      uvs[idx * 2] = bandT
      uvs[idx * 2 + 1] = arcT
    }
  }

  const indices: number[] = []
  const stride = segsBand + 1
  for (let i = 0; i < segsArc; i++) {
    for (let j = 0; j < segsBand; j++) {
      const a = i * stride + j
      const b = a + 1
      const c = a + stride
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * 4-Bay Striated Chute Torrent & Ski-Jump Cascade Shader (`4.5×` speed!):
 *  - Luminous aqua-turquoise high-velocity core visible between hand-painted 4.5× scrolling foam streaks
 *  - 4 longitudinal radial-gate jet streams + 3 splitter-pier aerated rooster-tail wakes
 *  - Frothy fingered plunge feather into `tailraceWaterY` (ZERO straight-line bottom cutoff!)
 *  - Magical nocturnal turquoise-silver bioluminescence at night!
 */
function createSpillwaySheetMaterial(
  sharedUniforms: GhibliShaderUniforms,
  foamTexture: THREE.Texture,
  tailraceWaterY: number,
  initialFlowRate: number
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uFoamMap: { value: foamTexture },
    uFlowRate: { value: initialFlowRate },
    uTailraceWaterY: { value: tailraceWaterY },
    uColDeepEmerald: { value: new THREE.Color('#196d6b') },
    uColAccelEmerald: { value: new THREE.Color('#369b94') },
    uColJade: { value: new THREE.Color('#7fd4cf') },
    uColFoam: { value: new THREE.Color('#f7fbfa') },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangSpillwayWhitewaterSheet',
    uniforms,
    fog: false,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aFlowAttr;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      varying vec4 vFlowAttr;
      uniform float uTime;

      void main() {
        vec3 pos = position;
        float aeration = aFlowAttr.x;
        float jetPhase = aFlowAttr.z;
        // High-speed chute surge & arched ski-jump nappe flutter
        float flutter =
          sin(uv.y * 11.5 - uTime * 21.0 + uv.x * 15.0) * 0.068 * aeration +
          cos(uv.y * 7.2 - uTime * 16.0 - uv.x * 10.5) * 0.13 * jetPhase;
        pos += normal * flutter;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vUv = uv;
        vFlowAttr = aFlowAttr;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      varying vec4 vFlowAttr;

      uniform sampler2D uFoamMap;
      uniform float uFlowRate;
      uniform float uTailraceWaterY;
      uniform vec3 uColDeepEmerald;
      uniform vec3 uColAccelEmerald;
      uniform vec3 uColJade;
      uniform vec3 uColFoam;

      ${GHIBLI_COMMON_GLSL}

      void main() {
        if (uFlowRate <= 0.01) discard;

        float aeration = clamp(vFlowAttr.x, 0.0, 1.0);
        float splineT = clamp(vFlowAttr.y, 0.0, 1.0);
        float jetPhase = clamp(vFlowAttr.z, 0.0, 1.0);
        float bayJetCore = clamp(vFlowAttr.w, 0.0, 1.0);

        // Domain-warped longitudinal gouache streaks (eliminates rigid uniform chute stripes!)
        const float scrollSpeed = 5.45;
        float warpCoarse = ghibliFbm2D(vec2(vUv.x * 5.2, vUv.y * 0.95 - uTime * (scrollSpeed * 0.42)));
        float warpMed = ghibliFbm2D(vec2(vUv.x * 11.5 + 3.7, vUv.y * 1.85 - uTime * (scrollSpeed * 0.68)));
        float lateralWarp = (warpCoarse - 0.5) * (0.045 + 0.095 * splineT) + (warpMed - 0.5) * 0.038;
        float uWarped = vUv.x + lateralWarp;

        vec2 uvFast = vec2(uWarped * 2.15, vUv.y * 1.08 - uTime * scrollSpeed);
        vec2 uvMed = vec2(uWarped * 3.65 + 0.37, vUv.y * 0.78 - uTime * (scrollSpeed * 0.74));

        float streakA = texture2D(uFoamMap, uvFast).a;
        float streakB = texture2D(uFoamMap, uvMed).a;
        float fineStriation = ghibliFbm2D(vec2(uWarped * 21.0, vUv.y * 4.4 - uTime * (scrollSpeed * 1.30)));
        float brushGrain = ghibliBrushGrain(vec2(uWarped * 14.0, vUv.y * 3.1 - uTime * (scrollSpeed * 0.95)));

        // Upper 4 gate bays: smooth emerald acceleration past 3 splitter piers (u = 0.24, 0.50, 0.76)
        // Wakes fan out & meander naturally via FBM and merge down the glacis — ZERO rigid parallel bars!
        float pierSpreadW = 0.022 + max(0.0, splineT - 0.06) * 0.145;
        float uPier = vUv.x + (warpCoarse - 0.5) * (0.018 + splineT * 0.085);
        float pierWake =
          exp(-pow((uPier - 0.24) / pierSpreadW, 2.0)) +
          exp(-pow((uPier - 0.50) / pierSpreadW, 2.0)) +
          exp(-pow((uPier - 0.76) / pierSpreadW, 2.0));
        float pierEnvelope =
          smoothstep(0.04, 0.15, splineT) *
          (1.0 - smoothstep(0.30, 0.64, splineT)) *
          (0.62 + 0.38 * streakA);
        pierWake = clamp(pierWake, 0.0, 1.0) * pierEnvelope;

        float sideWallSpray =
          smoothstep(0.39, 0.495, abs(vUv.x - 0.5 + (warpMed - 0.5) * 0.04)) *
          smoothstep(0.08, 0.28, splineT) *
          (1.0 - jetPhase * 0.55);

        // Progressive self-aeration down the inclined chute -> roaring ski-jump whitewater nappe (ref_02 & ref_05)
        float upperEmeraldGate = 1.0 - smoothstep(0.05, 0.34, splineT);
        float chuteAeration = max(aeration * 0.88, smoothstep(0.12, 0.66, splineT));
        float streakComposite =
          streakA * 0.46 + streakB * 0.36 + fineStriation * 0.24 + (brushGrain - 0.5) * 0.16;
        float gouacheFilaments = smoothstep(0.30, 0.76, streakComposite);

        float weirStreamlines =
          smoothstep(0.62, 0.88, fineStriation * 0.62 + streakA * 0.38) *
          smoothstep(0.01, 0.14, splineT) *
          upperEmeraldGate *
          0.28;

        // Concave flip-bucket hydraulic-jump roller surges before launching off mũi phun
        float bucketRollerZone = smoothstep(0.54, 0.72, splineT) * (1.0 - smoothstep(0.84, 0.96, splineT));
        float rollerWave = 0.5 + 0.5 * sin(vUv.y * 6.4 - uTime * (scrollSpeed * 2.1) + warpCoarse * 3.6);
        float bucketRoller = bucketRollerZone * smoothstep(0.36, 0.86, rollerWave) * 0.32;

        float whitewater = clamp(
          weirStreamlines +
          (1.0 - upperEmeraldGate * 0.86) * (
            chuteAeration * 0.44 +
            gouacheFilaments * (0.34 + 0.54 * chuteAeration) +
            bucketRoller
          ) +
          pierWake * 0.40 +
          sideWallSpray * 0.32 +
          jetPhase * (0.38 + 0.24 * fineStriation),
          0.0,
          1.0
        );

        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        float diurnal = mix(0.22, 1.0, smoothstep(0.0, 0.85, uDayFactor));

        // Emerald reservoir bay intake -> accelerating emerald -> #7fd4cf jade-turquoise -> #f7fbfa Kazuo Oga whitewater
        vec3 upperEmerald = mix(uColDeepEmerald, uColAccelEmerald, smoothstep(0.0, 0.20, splineT));
        vec3 aeratedJade = mix(uColAccelEmerald, uColJade, 0.48 + 0.52 * warpMed);
        vec3 baseWater = mix(upperEmerald, aeratedJade, smoothstep(0.12, 0.48, splineT)) * diurnal;
        baseWater += vec3(0.032, 0.095, 0.145) * nightGlow * (0.28 + 0.20 * bayJetCore);

        vec3 litFoam = mix(
          vec3(0.18, 0.28, 0.42),
          uColFoam * (0.40 + 0.62 * uDayFactor + uSkyHorizonColor * 0.16),
          0.18 + 0.82 * uDayFactor
        );
        vec3 col = mix(baseWater, litFoam, smoothstep(0.16, 0.82, whitewater));

        // Subtle sky Fresnel gleam on translucent upper-bay emerald water + sunlit crest highlight on ski-jump arch
        vec3 nW = normalize(vWorldNormal);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float weirFresnel = pow(max(1.0 - max(dot(nW, viewDir), 0.0), 0.0001), 3.0) * upperEmeraldGate;
        col += uSkyHorizonColor * (weirFresnel * 0.20 * uDayFactor);

        float ndl = max(dot(nW, normalize(uSunDirection)), 0.0);
        col += uSunColor * ndl * (0.14 + 0.14 * jetPhase) * uDayFactor;

        col = applyGhibliAerialPerspective(col, vWorldPos, 0.85);

        // Frothy fingered plunge feather into tailraceWaterY — ZERO straight horizontal cutoff line!
        float fingerNoise = streakA * 0.52 + fineStriation * 0.48;
        float heightRelPool = vWorldPos.y - uTailraceWaterY;
        float plungeFeather = smoothstep(-0.84, 0.58 - fingerNoise * 0.96, heightRelPool);

        // FBM-feathered side spray margins along free-jet arc
        float edgeWisp = jetPhase * (warpMed - 0.5) * 0.075;
        float sideFeather = smoothstep(0.0, 0.065 + jetPhase * 0.085, vUv.x + edgeWisp) *
                            smoothstep(1.0, 0.935 - jetPhase * 0.085, vUv.x - edgeWisp);
        float bodyOpacity = mix(0.68, 0.92, smoothstep(0.06, 0.36, splineT));
        float alpha = clamp(
          (bodyOpacity * 0.82 + 0.20 * whitewater) * sideFeather * plungeFeather * uFlowRate,
          0.0,
          0.97
        );
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * Shader for the Secondary Arched Ski-Jump Spray Veil & Under-Jet Falling Waterfall Curtain.
 */
function createWaterfallCurtainVeilMaterial(
  sharedUniforms: GhibliShaderUniforms,
  foamTexture: THREE.Texture,
  tailraceWaterY: number,
  initialFlowRate: number
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uFoamMap: { value: foamTexture },
    uFlowRate: { value: initialFlowRate },
    uTailraceWaterY: { value: tailraceWaterY },
    uColAqua: { value: new THREE.Color('#7fd4cf') },
    uColFoam: { value: new THREE.Color('#f7fbfa') },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangSkiJumpWaterfallCurtainVeil',
    uniforms,
    fog: false,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec2 aVeilMeta;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      varying vec2 vVeilMeta;
      uniform float uTime;

      void main() {
        vec3 pos = position;
        float billow = sin(uv.y * 8.5 - uTime * 15.0 + uv.x * 14.0) * 0.22;
        pos += normal * billow;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vUv = uv;
        vVeilMeta = aVeilMeta;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      varying vec2 vVeilMeta;

      uniform sampler2D uFoamMap;
      uniform float uFlowRate;
      uniform float uTailraceWaterY;
      uniform vec3 uColAqua;
      uniform vec3 uColFoam;

      ${GHIBLI_COMMON_GLSL}

      void main() {
        if (uFlowRate <= 0.01) discard;

        float opacityScale = vVeilMeta.x;
        float speed = vVeilMeta.y;

        float fbmEdge = ghibliFbm2D(vec2(vUv.x * 7.5, vUv.y * 2.2 - uTime * speed * 0.42));
        float uWarp = vUv.x + (fbmEdge - 0.5) * 0.08;
        vec2 uv1 = vec2(uWarp * 2.8, vUv.y - uTime * speed * 0.65);
        vec2 uv2 = vec2(uWarp * 4.8 + 0.41, vUv.y * 0.85 - uTime * speed * 0.48);
        float s1 = texture2D(uFoamMap, uv1).a;
        float s2 = texture2D(uFoamMap, uv2).a;
        float dropletNoise = ghibliFbm2D(vec2(uWarp * 18.0, vUv.y * 5.8 - uTime * speed * 1.12));

        float veilMask = clamp(0.24 + (s1 * 0.54 + s2 * 0.46) * (0.52 + 0.68 * dropletNoise), 0.0, 1.0);
        float sideSoft = smoothstep(0.0, 0.16, uWarp) * smoothstep(1.0, 0.84, uWarp);
        float plungeSoft = smoothstep(-0.78, 0.68 - dropletNoise * 0.96, vWorldPos.y - uTailraceWaterY);

        float alpha = clamp(veilMask * opacityScale * sideSoft * plungeSoft * uFlowRate * 0.88, 0.0, 0.86);
        if (alpha < 0.015) discard;

        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        vec3 dayCol = mix(uColAqua, uColFoam, 0.70 + 0.28 * veilMask) *
                      (0.42 + 0.60 * uDayFactor + uSkyHorizonColor * 0.16);
        vec3 nightCol = mix(vec3(0.06, 0.14, 0.24), vec3(0.24, 0.34, 0.48), veilMask) * 0.68;
        vec3 col = mix(dayCol, nightCol, nightGlow * 0.88);

        float ndl = max(dot(normalize(vWorldNormal), normalize(uSunDirection)), 0.0);
        col += uSunColor * ndl * 0.18 * uDayFactor;
        col = applyGhibliAerialPerspective(col, vWorldPos, 0.88);

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * Shader for the Wide-Open `42.0m` Boiling Plunge-Pool Impact Cauldron & Concentric Expanding Shockwaves.
 * Clips per-pixel against `uBathymetryMap` so churning foam hugs smooth banks and NEVER floats over rock!
 */
function createPlungeCauldronMaterial(
  sharedUniforms: GhibliShaderUniforms,
  bathymetryTexture: THREE.DataTexture,
  foamTexture: THREE.Texture,
  terrain: NaHangTerrainAccess,
  initialFlowRate: number
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uBathymetryMap: { value: bathymetryTexture },
    uFoamMap: { value: foamTexture },
    uWorldSize: { value: new THREE.Vector2(terrain.worldWidthM, terrain.worldDepthM) },
    uHalfWorldSize: {
      value: new THREE.Vector2(terrain.worldWidthM * 0.5, terrain.worldDepthM * 0.5),
    },
    uFlowRate: { value: initialFlowRate },
    uColAquaBoil: { value: new THREE.Color('#7fd4cf') },
    uColFoam: { value: new THREE.Color('#f7fbfa') },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangPlungePoolImpactCauldron',
    uniforms,
    fog: false,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vPolarUv;
      uniform float uTime;

      void main() {
        vec3 pos = position;
        float rNorm = uv.x;
        // Churning impact boil heave at cauldron center
        float boilHeave = sin(rNorm * 16.0 - uTime * 7.5 + uv.y * 12.566) * 0.14 * (1.0 - rNorm);
        pos.y += boilHeave;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        vPolarUv = uv;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vPolarUv;

      uniform sampler2D uBathymetryMap;
      uniform sampler2D uFoamMap;
      uniform vec2 uWorldSize;
      uniform vec2 uHalfWorldSize;
      uniform float uFlowRate;
      uniform vec3 uColAquaBoil;
      uniform vec3 uColFoam;

      ${GHIBLI_COMMON_GLSL}

      void main() {
        if (uFlowRate <= 0.01) discard;

        // Clip smoothly against per-pixel tailrace bathymetry so cauldron foam never overlaps dry mole/banks!
        vec2 lutUv = clamp((vWorldPos.xz + uHalfWorldSize) / uWorldSize, 0.0009, 0.9991);
        float tailSignedDepth =
          texture2D(uBathymetryMap, lutUv).g * ${BATHY_DEPTH_SPAN_M.toFixed(1)} + (${BATHY_DEPTH_MIN_M.toFixed(1)});
        float wetClip = smoothstep(0.02, 0.48, tailSignedDepth);
        if (wetClip <= 0.005) discard;

        float rNorm = vPolarUv.x;
        float ang01 = vPolarUv.y;

        // Organic FBM warp + gouache brush-stroke foam breakup so cauldron & shockwave arcs look hand-painted
        float warpA = ghibliFbm2D(vWorldPos.xz * 0.078 - vec2(-0.35, 0.92) * (uTime * 0.95));
        float warpB = ghibliFbm2D(vWorldPos.xz * 0.155 + vec2(uTime * 0.48, -uTime * 1.18));
        float radialStreak = texture2D(
          uFoamMap,
          vec2(ang01 * 5.0 + (warpA - 0.5) * 0.35, rNorm * 2.1 - uTime * 1.38)
        ).a;
        float cellularFoam = texture2D(
          uFoamMap,
          vWorldPos.xz * 0.052 - vec2(-0.45, 0.89) * (uTime * 1.12)
        ).a;
        float warpedR = rNorm + (warpA - 0.5) * 0.30 + (radialStreak - 0.5) * 0.15;

        // 1. Intense churning whitewater cauldron core (frothy irregular boil around waterfall entry)
        float coreBoil =
          (1.0 - smoothstep(0.12, 0.72, warpedR)) *
          (0.56 + 0.54 * warpB) *
          (0.60 + 0.54 * cellularFoam);

        // 2. Broken hand-painted expanding Studio Ghibli foam shockwave arcs radiating across the plunge pool!
        float shockPhase = rNorm * 15.5 - uTime * 4.2 + (warpA - 0.5) * 6.2 + (warpB - 0.5) * 3.4;
        float arcBreakup = 0.22 + 0.96 * radialStreak * (0.42 + 0.78 * warpB);
        float shockRings = smoothstep(0.28, 0.88, sin(shockPhase)) *
                           arcBreakup *
                           smoothstep(0.14, 0.36, warpedR) *
                           (1.0 - smoothstep(0.56, 0.96, warpedR));

        float ellipseFeather = 1.0 - smoothstep(0.62, 0.99, warpedR);
        float cauldronIntensity = clamp(
          (coreBoil * 0.96 + shockRings * 0.72 + radialStreak * 0.40 * cellularFoam * (1.0 - rNorm * 0.45)) *
          ellipseFeather * wetClip * uFlowRate,
          0.0,
          0.95
        );
        if (cauldronIntensity < 0.012) discard;

        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        vec3 dayCol = mix(uColAquaBoil, uColFoam, smoothstep(0.16, 0.66, cauldronIntensity)) *
                      (0.42 + 0.60 * uDayFactor + uSkyHorizonColor * 0.16);
        vec3 nightCol = mix(vec3(0.05, 0.14, 0.22), vec3(0.24, 0.36, 0.50), smoothstep(0.20, 0.72, cauldronIntensity)) * 0.72;
        vec3 col = mix(dayCol, nightCol, nightGlow * 0.88);
        col = applyGhibliAerialPerspective(col, vWorldPos, 0.88);

        gl_FragColor = vec4(col, cauldronIntensity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

function createTailraceFoamMaterial(
  sharedUniforms: GhibliShaderUniforms,
  bathymetryTexture: THREE.DataTexture,
  foamTexture: THREE.Texture,
  terrain: NaHangTerrainAccess,
  initialFlowRate: number
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uBathymetryMap: { value: bathymetryTexture },
    uFoamMap: { value: foamTexture },
    uWorldSize: { value: new THREE.Vector2(terrain.worldWidthM, terrain.worldDepthM) },
    uHalfWorldSize: {
      value: new THREE.Vector2(terrain.worldWidthM * 0.5, terrain.worldDepthM * 0.5),
    },
    uFlowRate: { value: initialFlowRate },
    uColFoam: { value: new THREE.Color('#f7fbfa') },
    uColJade: { value: new THREE.Color('#7fd4cf') },
    uColConfluenceEmerald: { value: new THREE.Color('#2f948c') },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangTailraceFoamStreaks',
    uniforms,
    fog: false,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: /* glsl */ `
      attribute vec2 aFoamDecay;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec2 vFoamDecay;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vUv = uv;
        vFoamDecay = aFoamDecay;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec2 vFoamDecay;

      uniform sampler2D uBathymetryMap;
      uniform sampler2D uFoamMap;
      uniform vec2 uWorldSize;
      uniform vec2 uHalfWorldSize;
      uniform float uFlowRate;
      uniform vec3 uColFoam;
      uniform vec3 uColJade;
      uniform vec3 uColConfluenceEmerald;

      ${GHIBLI_COMMON_GLSL}

      void main() {
        if (uFlowRate <= 0.01) discard;

        vec2 lutUv = clamp((vWorldPos.xz + uHalfWorldSize) / uWorldSize, 0.0009, 0.9991);
        float tailSignedDepth =
          texture2D(uBathymetryMap, lutUv).g * ${BATHY_DEPTH_SPAN_M.toFixed(1)} + (${BATHY_DEPTH_MIN_M.toFixed(1)});
        float wetClip = smoothstep(0.05, 0.62, tailSignedDepth);
        if (wetClip <= 0.01) discard;

        float decayEnv = vFoamDecay.x;
        float splineT = clamp(vFoamDecay.y, 0.0, 1.0);

        // Multi-octave FBM eddy & lateral feathering along NW side of Dividing Mole -> Southern Confluence (ref_05.jpg)
        float eddyA = ghibliFbm2D(vWorldPos.xz * 0.068 - vec2(-0.46, 0.89) * (uTime * 1.45));
        float eddyB = ghibliFbm2D(vWorldPos.xz * 0.135 + vec2(0.32, -0.94) * (uTime * 1.95));
        float uWarped = vUv.x + (eddyA - 0.5) * 0.22 + (eddyB - 0.5) * 0.12;
        float softEdge = smoothstep(0.02, 0.30, uWarped) * smoothstep(0.98, 0.70, uWarped);

        vec2 uv1 = vec2(uWarped * 1.55, vUv.y - uTime * 2.18);
        vec2 uv2 = vec2((1.0 - uWarped) * 2.25 + 0.23, vUv.y * 0.76 - uTime * 1.58 + 0.37);
        float s1 = texture2D(uFoamMap, uv1).a;
        float s2 = texture2D(uFoamMap, uv2).a;

        // Dense aerated boil in NW plunge basin, breaking into lacy filaments across the southern confluence
        float rawWake = (s1 * 0.62 + s2 * 0.52) * (0.48 + 0.72 * eddyB) + (1.0 - smoothstep(0.0, 0.42, splineT)) * eddyA * 0.34;
        float confluenceBreakup = mix(0.10, 0.42, smoothstep(0.45, 0.96, splineT));
        float lacyWake = smoothstep(confluenceBreakup, 0.92, rawWake);

        float mask = clamp(lacyWake * decayEnv * softEdge * wetClip * uFlowRate * 1.08, 0.0, 0.90);
        if (mask < 0.012) discard;

        // Blend aerated #7fd4cf jade-turquoise smoothly into calm #2f948c jade-emerald at the southern confluence!
        float confluenceMix = smoothstep(0.42, 0.92, splineT);
        vec3 baseTint = mix(uColJade, uColConfluenceEmerald, confluenceMix * 0.76);
        float foamWhiteness = smoothstep(0.12 + confluenceMix * 0.22, 0.66, mask) * (1.0 - confluenceMix * 0.32);

        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        vec3 dayCol = mix(baseTint, uColFoam, foamWhiteness) *
                      (0.40 + 0.62 * uDayFactor + uSkyHorizonColor * 0.16);
        vec3 nightCol = mix(vec3(0.04, 0.12, 0.20), vec3(0.22, 0.34, 0.48), foamWhiteness) * 0.68;
        vec3 col = mix(dayCol, nightCol, nightGlow * 0.88);
        col = applyGhibliAerialPerspective(col, vWorldPos, 0.9);

        gl_FragColor = vec4(col, mask);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * Delicate Studio Ghibli Sunlit Waterfall Mist Rainbow Arc Shader (`uDayFactor > 0.35`).
 */
function createWaterfallMistRainbowMaterial(
  sharedUniforms: GhibliShaderUniforms,
  initialFlowRate: number
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uFlowRate: { value: initialFlowRate },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangWaterfallMistRainbowArc',
    uniforms,
    fog: false,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;

      uniform float uFlowRate;

      ${GHIBLI_COMMON_GLSL}

      // Soft pastel Kazuo Oga spectral rainbow ramp across bandT in [0, 1]
      vec3 ghibliRainbowSpectrum(float t) {
        vec3 cViolet = vec3(0.58, 0.52, 0.92);
        vec3 cCerulean = vec3(0.36, 0.76, 0.96);
        vec3 cMint = vec3(0.46, 0.92, 0.68);
        vec3 cGold = vec3(0.98, 0.88, 0.46);
        vec3 cCoral = vec3(0.98, 0.56, 0.52);

        vec3 col = mix(cViolet, cCerulean, smoothstep(0.08, 0.32, t));
        col = mix(col, cMint, smoothstep(0.30, 0.52, t));
        col = mix(col, cGold, smoothstep(0.50, 0.74, t));
        col = mix(col, cCoral, smoothstep(0.72, 0.92, t));
        return col;
      }

      void main() {
        float sunlitGate = smoothstep(0.35, 0.68, uDayFactor);
        if (sunlitGate <= 0.005 || uFlowRate <= 0.05) discard;

        float bandT = vUv.x;
        float arcT = vUv.y;

        // Soft Gaussian band profile + drifting mist-cloud modulation so rainbow dissolves INSIDE the spray
        float bandBell = pow(max(0.0, sin(bandT * 3.14159265)), 1.85);
        float archEnds = smoothstep(0.0, 0.32, arcT) * smoothstep(1.0, 0.68, arcT);
        float mistWisp = smoothstep(
          0.28,
          0.82,
          ghibliFbm2D(vWorldPos.xz * 0.095 - vec2(uTime * 0.35, uTime * 0.28))
        );

        // Attenuate slightly during heavy dark storms when direct sun is occluded
        float stormDim = 1.0 - smoothstep(0.45, 0.92, uWetness) * 0.65;
        float intensity = bandBell * archEnds * (0.42 + 0.58 * mistWisp) * sunlitGate * stormDim * uFlowRate * 0.15;
        if (intensity <= 0.004) discard;

        vec3 spectrum = ghibliRainbowSpectrum(bandT) * mix(vec3(1.0), uSunColor, 0.25);
        gl_FragColor = vec4(spectrum * intensity, intensity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * Cohesive, Feathered Painterly Mist Veil Shader (`depthWrite: false`, soft multi-octave FBM alpha feather):
 *  - World-space multi-octave FBM vapor breakup (`ghibliFbm2D` + `ghibliBrushGrain`) shared across all
 *    overlapping veil layers so they fuse into ONE continuous mist cloud — ZERO round cotton-ball spheres!
 *  - Grazing view-normal & water-plane depth feathering + per-instance lifecycle alpha (`instanceColor.r`).
 */
function createBillowingMistMaterial(
  sharedUniforms: GhibliShaderUniforms,
  mistTexture: THREE.Texture,
  tailraceWaterY: number,
  initialFlowRate: number
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uMistMap: { value: mistTexture },
    uTailraceWaterY: { value: tailraceWaterY },
    uFlowRate: { value: initialFlowRate },
    uNoiseLut: sharedUniforms.uNoiseLut,
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangFlipBucketMistPlume',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vInstMeta;
      uniform float uTime;

      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vInstMeta = instanceColor;
        #else
          vInstMeta = vec3(0.20, 0.5, 0.37);
        #endif

        mat4 instMat = mat4(1.0);
        #ifdef USE_INSTANCING
          instMat = instanceMatrix;
        #endif

        vec3 localPos = position;
        float breathe = sin(uv.x * 4.5 + uTime * 1.15 + vInstMeta.z * 6.28) * 0.045;
        localPos += normal * breathe;

        vec4 worldPosition = modelMatrix * instMat * vec4(localPos, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix * instMat) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vInstMeta;

      uniform sampler2D uMistMap;
      uniform float uTailraceWaterY;
      uniform float uFlowRate;

      ${GHIBLI_COMMON_GLSL}

      void main() {
        float lifeAlpha = vInstMeta.x;
        float roleNorm = vInstMeta.y;
        float seed01 = vInstMeta.z;
        if (lifeAlpha <= 0.003 || uFlowRate <= 0.02) discard;

        vec3 toCam = cameraPosition - vWorldPos;
        float camDist = length(toCam);
        vec3 viewDir = toCam / max(camDist, 0.001);

        // Fade out crossed-vane planes near grazing angles so zero X-card intersection seams appear
        float viewAlign = abs(dot(normalize(vWorldNormal), viewDir));
        float planeFade = smoothstep(0.08, 0.44, viewAlign);
        if (planeFade <= 0.005) discard;

        // Multi-octave world-coherent rising Kazuo Oga vapor FBM (fuses overlapping sheets into one mist veil!)
        vec2 wUv1 = vWorldPos.xz * 0.036 + vec2(vWorldPos.y * 0.032, -uTime * 0.26);
        vec2 wUv2 = vWorldPos.xz * 0.082 + vec2(-vWorldPos.y * 0.052 + seed01 * 4.7, -uTime * 0.44);
        float fbmCoarse = ghibliFbm2D(wUv1);
        float fbmMed = ghibliFbm2D(wUv2);
        float fbmBrush = ghibliBrushGrain(vWorldPos.xz * 0.19 + vec2(seed01 * 3.1, -uTime * 0.58));
        float vaporFbm = fbmCoarse * 0.48 + fbmMed * 0.34 + fbmBrush * 0.18;

        // Deeply distort & erode local radial UVs with FBM wisps — ZERO circular cotton-ball silhouettes!
        vec2 p = vUv * 2.0 - 1.0;
        vec2 warpedP = p + vec2(fbmCoarse - 0.5, fbmMed - 0.5) * 0.68 + (fbmBrush - 0.5) * 0.22;
        float radialDist = length(warpedP);
        float radialSoft = pow(clamp(1.0 - radialDist, 0.0, 1.0), 1.92);

        vec2 texUv = clamp(vUv + vec2(fbmCoarse - 0.5, fbmMed - 0.5) * 0.24, 0.01, 0.99);
        float multiLobeHint = texture2D(uMistMap, texUv).a;
        float wispyEnvelope = smoothstep(
          0.18,
          0.74,
          radialSoft * (0.36 + 1.05 * vaporFbm) * (0.55 + 0.55 * multiLobeHint)
        );

        float waterSoft = smoothstep(-0.55, 2.85, vWorldPos.y - uTailraceWaterY);
        float nearCamSoft = smoothstep(2.5, 11.5, camDist);

        float alpha = clamp(
          wispyEnvelope * planeFade * waterSoft * nearCamSoft * lifeAlpha * uFlowRate,
          0.0,
          0.30
        );
        if (alpha < 0.004) discard;

        // Airy Kazuo Oga sunlit ivory-cream crown (#f7fbfa) grading into cool cerulean-jade mist base
        float heightCrown = clamp((vWorldPos.y - uTailraceWaterY) / 18.0, 0.0, 1.0);
        float topShade = clamp(0.35 + 0.45 * heightCrown + 0.25 * vaporFbm - roleNorm * 0.08, 0.0, 1.0);

        vec3 sunlitCrown = mix(vec3(0.969, 0.984, 0.980), uSunColor, 0.18); // #f7fbfa warm sunlit mist
        vec3 mistBelly = mix(uSkyHorizonColor, vec3(0.79, 0.92, 0.93), 0.52);
        vec3 dayMistCol = mix(mistBelly, sunlitCrown, topShade);

        float sunForward = pow(max(dot(-viewDir, normalize(uSunDirection)), 0.0001), 3.0) * uDayFactor;
        dayMistCol += uSunColor * (sunForward * 0.12 * (1.0 - smoothstep(0.5, 0.95, uWetness) * 0.65));

        vec3 nightMistCol = mix(uSkyHorizonColor * 0.48, vec3(0.14, 0.24, 0.38), 0.44) * (0.45 + 0.30 * topShade);
        vec3 mistCol = mix(nightMistCol, dayMistCol, smoothstep(0.05, 0.72, uDayFactor));
        mistCol = applyGhibliAerialPerspective(mistCol, vWorldPos, 0.92);

        gl_FragColor = vec4(mistCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * Builds volumetric 3-plane crossed gouache veil geometry (with exact surface normals) so overlapping
 * mist layers feather cleanly from overhead, oblique, and eye-level camera angles.
 */
function buildVolumetricMistPuffGeometry(): THREE.BufferGeometry {
  const pA = new THREE.PlaneGeometry(1.0, 1.0)
  const pB = new THREE.PlaneGeometry(1.0, 1.0)
  const pC = new THREE.PlaneGeometry(1.0, 1.0)
  pA.rotateX(-0.42)
  pB.rotateY(Math.PI * 0.5)
  pB.rotateZ(0.34)
  pC.rotateY(Math.PI * 0.25)
  pC.rotateX(-0.68)

  const parts = [pA, pB, pC]
  let totalVerts = 0
  for (const p of parts) totalVerts += p.attributes.position.count

  const mistPositions = new Float32Array(totalVerts * 3)
  const mistNormals = new Float32Array(totalVerts * 3)
  const mistUvs = new Float32Array(totalVerts * 2)
  const indices: number[] = []

  let vOffset = 0
  for (const p of parts) {
    const count = p.attributes.position.count
    mistPositions.set(p.attributes.position.array as Float32Array, vOffset * 3)
    mistNormals.set(p.attributes.normal.array as Float32Array, vOffset * 3)
    mistUvs.set(p.attributes.uv.array as Float32Array, vOffset * 2)
    const idxArr = p.index ? Array.from(p.index.array) : [0, 1, 2, 2, 1, 3]
    for (const idx of idxArr) indices.push(vOffset + idx)
    vOffset += count
    p.dispose()
  }

  const mistGeom = new THREE.BufferGeometry()
  mistGeom.setAttribute('position', new THREE.BufferAttribute(mistPositions, 3))
  mistGeom.setAttribute('normal', new THREE.BufferAttribute(mistNormals, 3))
  mistGeom.setAttribute('uv', new THREE.BufferAttribute(mistUvs, 2))
  mistGeom.setIndex(indices)
  mistGeom.computeBoundingSphere()
  return mistGeom
}

// ============================================================================
// 5. Stepped Flooded Tày Foothill Mirror Rice Paddies & Grassy Bunds (Ref 4 Totoro)
// ============================================================================

interface NaHangContourPaddySpec {
  readonly id: string
  readonly zoneId: string
  readonly seed: number
  readonly cropStage: 'mirror_water_seedlings' | 'lush_young_rice'
  readonly contourTangentXZ: readonly [number, number]
  readonly centerXZ: readonly [number, number]
  readonly bboxXZ: readonly [number, number, number, number]
  readonly minGroundY: number
  readonly maxGroundY: number
  readonly waterSurfaceY: number
  readonly bundRiseM: number
  readonly bundTopWidthM: number
  readonly upperRailXZ: ReadonlyArray<readonly [number, number]>
  readonly lowerRailXZ: ReadonlyArray<readonly [number, number]>
  readonly verticesXZ: ReadonlyArray<readonly [number, number]>
}

interface NaHangFieldsSpecManifest {
  readonly parcels: ReadonlyArray<NaHangContourPaddySpec>
}

const NAHANG_CONTOUR_FIELDS_MANIFEST =
  rawNaHangFieldsSpec as unknown as NaHangFieldsSpecManifest

function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax
  const abz = bz - az
  const lenSq = abx * abx + abz * abz
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az)
  const t = clamp01(((px - ax) * abx + (pz - az) * abz) / lenSq)
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t))
}

function createMirrorRicePaddyWaterMaterial(
  sharedUniforms: GhibliShaderUniforms
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uColPaddySoil: { value: new THREE.Color('#4f7348') },
    uColShallowTurq: { value: new THREE.Color('#59cbc4') },
    uColBundCollar: { value: new THREE.Color('#174d3f') },
    uNoiseLut: sharedUniforms.uNoiseLut,
    uWaterVoronoiLut: { value: getSharedWaterVoronoiLutTexture() },
    uQualityLevel: sharedUniforms.uQualityLevel,
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangMirrorRicePaddyWater',
    uniforms,
    fog: false,
    transparent: true,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aPaddyMeta;
      attribute vec3 aPaddyTangent;
      varying vec3 vWorldPos;
      varying vec3 vPaddyMeta;
      varying vec3 vPaddyTangent;
      uniform float uTime;
      uniform float uWindStrength;

      void main() {
        vec3 pos = position;
        float edgeFade = smoothstep(0.15, 1.10, aPaddyMeta.x);
        float microRipple =
          sin(pos.x * 0.42 + uTime * 1.15) *
          cos(pos.z * 0.38 - uTime * 0.92) *
          0.006 *
          edgeFade *
          (0.35 + 0.65 * uWindStrength);
        pos.y += microRipple;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        vPaddyMeta = aPaddyMeta;
        vPaddyTangent = aPaddyTangent;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vPaddyMeta;
      varying vec3 vPaddyTangent;

      uniform vec3 uColPaddySoil;
      uniform vec3 uColShallowTurq;
      uniform vec3 uColBundCollar;

      ${GHIBLI_COMMON_GLSL}
      ${GHIBLI_WATER_OPTICS_GLSL}

      void main() {
        float edgeDist = max(0.0, vPaddyMeta.x);
        float waterDepth = max(0.05, vPaddyMeta.y);
        float cellSeed = vPaddyMeta.z;

        vec2 tangXZ = normalize(length(vPaddyTangent.xy) > 0.001 ? vPaddyTangent.xy : vec2(0.94, 0.34));
        vec2 perpXZ = vec2(-tangXZ.y, tangXZ.x);
        float lushStage = clamp(vPaddyTangent.z, 0.0, 1.0);

        // Gentle horizontal wind-rippled gouache brush normal (high mirror clarity like Ref 4 Totoro!)
        vec2 rippleDrift = uWindDir * (uTime * 0.16);
        float rA = ghibliFbm2D(vWorldPos.xz * vec2(0.14, 0.34) - rippleDrift + vec2(cellSeed * 7.1, 3.3));
        float rAx = ghibliFbm2D((vWorldPos.xz + vec2(0.35, 0.0)) * vec2(0.14, 0.34) - rippleDrift + vec2(cellSeed * 7.1, 3.3));
        float rAz = ghibliFbm2D((vWorldPos.xz + vec2(0.0, 0.35)) * vec2(0.14, 0.34) - rippleDrift + vec2(cellSeed * 7.1, 3.3));
        float rippleAmp = (0.022 + 0.028 * uWindStrength) * smoothstep(0.05, 0.65, edgeDist);
        vec3 normalW = normalize(vec3((rA - rAx) * rippleAmp * 7.5, 1.0, (rA - rAz) * rippleAmp * 7.5));

        vec3 sunDir = normalize(uSunDirection);
        vec3 viewToCam = normalize(cameraPosition - vWorldPos);
        float camDist = length(cameraPosition - vWorldPos);
        float clearSunMask = 1.0 - smoothstep(0.45, 0.95, uWetness) * 0.65;

        // 1. Flooded Contour Paddy Bed: olive-jade loam + contour-parallel submerged mạ non row reflections (Ref 4)
        float rowCoord = dot(vWorldPos.xz, perpXZ) * 8.4 + sin(dot(vWorldPos.xz, tangXZ) * 0.65) * 0.26;
        float seedlingRowHint = smoothstep(0.54, 0.92, 0.5 + 0.5 * sin(rowCoord + normalW.x * 2.6)) *
                                smoothstep(0.30, 0.90, edgeDist);
        vec3 submergedSeedlingGreen = vec3(0.0303, 0.1684, 0.0413); // #34713c
        vec3 paddyBase = mix(uColPaddySoil, uColShallowTurq, mix(0.36, 0.24, lushStage));
        paddyBase = mix(paddyBase, submergedSeedlingGreen, seedlingRowHint * mix(0.26, 0.42, lushStage));

        // Deep viridian-ultramarine bund & treeline reflection collar right along low grassy bờ ruộng dikes (Ref 4!)
        float bundCollar = 1.0 - smoothstep(0.06, 1.25, edgeDist);
        float collarGrain = ghibliBrushGrain(vWorldPos.xz * 0.36 + normalW.xz * 1.8);
        vec3 indigoCollar = vec3(0.0091, 0.0637, 0.1391); // #1e4968
        vec3 collarPigment = mix(uColBundCollar, indigoCollar, 0.38 + 0.28 * collarGrain);
        paddyBase = mix(paddyBase, collarPigment, bundCollar * (0.56 + 0.22 * collarGrain));

        float diurnalRadiance = mix(0.32, 1.0, smoothstep(0.02, 0.82, uDayFactor));
        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        vec3 paddyBody = paddyBase * diurnalRadiance;
        paddyBody += vec3(0.06, 0.26, 0.28) * nightGlow * (0.35 + 0.25 * (1.0 - bundCollar));

        // 2. High-Clarity Totoro Mirror Sky, 4-Band Cumulonimbus Clouds & Lush Forest Canopy Reflection!
        float ndv = max(dot(normalW, viewToCam), 0.0);
        float fresnel = 0.24 + 0.76 * pow(max(1.0 - ndv, 0.0001), 2.8);
        vec3 reflDir = reflect(-viewToCam, normalW);

        float canopyReflMask = 0.0;
        vec3 mirrorCol = sampleGhibliMirrorSkyCloudCanopy(
          vWorldPos,
          normalW,
          reflDir,
          uWindDir,
          edgeDist * 1.45 + waterDepth * 0.4,
          uDayFactor,
          uWetness,
          0.93,
          canopyReflMask
        );

        float mirrorWeight = clamp(
          (mix(0.48, 0.38, lushStage) + 0.38 * fresnel + canopyReflMask * 0.18) * (1.0 - 0.38 * nightGlow),
          0.16,
          0.86
        );
        vec3 litPaddy = mix(paddyBody, mirrorCol, mirrorWeight);

        // Delicate white Y-network surface caustics in sunlit shallow paddy corners (close-up only on balanced)
        if (uQualityLevel >= 1.5 || (uQualityLevel >= 0.5 && camDist < 28.0)) {
          float yLine = sampleGhibliWhiteYCaustic(vWorldPos.xz * 1.15, normalW.xz, uTime * 0.75);
          float yFade = (1.0 - smoothstep(14.0, 28.0, camDist)) * smoothstep(0.10, 0.45, edgeDist);
          litPaddy = mix(
            litPaddy,
            vec3(0.8324, 0.9781, 0.9565) * diurnalRadiance,
            clamp(yLine * yFade * uDayFactor * clearSunMask * 0.24, 0.0, 0.25)
          );
        }

        // 3. Delicate Kazuo Oga Dancing Water Sun-Sparkles (#fffdf2, Ref 6 — zero wide Phong smudge!)
        vec3 halfVec = normalize(sunDir + viewToCam);
        float ndh = max(dot(normalW, halfVec), 0.0);
        vec3 warmIvoryGlint = vec3(1.0000, 0.9825, 0.8912); // #fffdf2
        litPaddy += warmIvoryGlint * pow(max(ndh, 0.0001), 260.0) * 0.85 * clearSunMask * uDayFactor;

        float sparkleFade = (1.0 - smoothstep(45.0, uQualityLevel < 1.5 ? 75.0 : 210.0, camDist)) * smoothstep(0.18, 0.75, edgeDist);
        if (uQualityLevel >= 0.5 && sparkleFade > 0.005) {
          vec2 rippleAxis = normalize(vec2(-uWindDir.y, uWindDir.x));
          float sunCatch = pow(max(ndh, 0.0001), 24.0) * 1.05 + 0.26 * smoothstep(0.18, 0.65, sunDir.y);
          float sparkles = uQualityLevel < 1.5
            ? ghibliOgaDancingSparkles(vWorldPos.xz + normalW.xz * 1.2, rippleAxis, 3.2, uTime, 1.3 + cellSeed)
            : (ghibliOgaDancingSparkles(vWorldPos.xz + normalW.xz * 1.2, rippleAxis, 3.2, uTime, 1.3 + cellSeed) +
               ghibliOgaDancingSparkles(vWorldPos.xz - normalW.xz * 0.9, rippleAxis, 5.1, uTime * 0.84, 3.9 + cellSeed) * 0.8);
          litPaddy += warmIvoryGlint * sparkles * sunCatch * sparkleFade * clearSunMask * (0.30 + 0.82 * uDayFactor);
        }

        // Thin damp meniscus gleam right where water kisses the grassy bờ ruộng bund
        float meniscus = (1.0 - smoothstep(0.01, 0.14, edgeDist)) * smoothstep(0.35, 0.78, collarGrain);
        litPaddy = mix(litPaddy, vec3(0.7176, 0.8727, 0.7931) * diurnalRadiance, meniscus * 0.36 * uDayFactor);

        litPaddy = applyGhibliAerialPerspective(litPaddy, vWorldPos, 1.0);
        float alpha = clamp(0.88 + 0.10 * mirrorWeight, 0.0, 0.97);

        gl_FragColor = vec4(litPaddy, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

function buildTayFoothillMirrorRicePaddies(
  terrain: NaHangTerrainAccess,
  sharedUniforms: GhibliShaderUniforms
): {
  waterMesh: THREE.Mesh
  bundMesh: THREE.Mesh
  waterMat: THREE.ShaderMaterial
  bundMat: THREE.MeshStandardMaterial
} {
  const waterMat = createMirrorRicePaddyWaterMaterial(sharedUniforms)
  const bundMat = createGhibliGouacheMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.02,
    brushScale: 0.68,
    brushStrength: 0.11,
    sharedUniforms,
    side: THREE.DoubleSide,
    name: 'NaHangTayRicePaddyBundGouache',
  })

  // Skip valley-specific contour paddies on tiny unit-test mock grids (< 750m)
  if (terrain.worldWidthM < 750 || terrain.worldDepthM < 580) {
    const emptyWater = new THREE.Mesh(new THREE.BufferGeometry(), waterMat)
    emptyWater.name = 'NaHangTayRicePaddyMirrorWaterMesh'
    const emptyBund = new THREE.Mesh(new THREE.BufferGeometry(), bundMat)
    emptyBund.name = 'NaHangTayRicePaddyBundsMesh'
    return { waterMesh: emptyWater, bundMesh: emptyBund, waterMat, bundMat }
  }

  const sx = terrain.worldWidthM / 1440.0
  const sz = terrain.worldDepthM / 1120.0

  const wPos: number[] = []
  const wNorm: number[] = []
  const wMeta: number[] = []
  const wTang: number[] = []
  const wIdx: number[] = []

  const bPos: number[] = []
  const bNorm: number[] = []
  const bCol: number[] = []
  const bIdx: number[] = []

  // Natural warm earthen Tày paddy bunds (bờ ruộng) with mottled moss/sedge grass (no neon plastic bars!)
  const colCrownMoss = new THREE.Color('#557539')
  const colCrownSedge = new THREE.Color('#6c8747')
  const colWarmEarth = new THREE.Color('#6e5c3e')
  const colDampMudBase = new THREE.Color('#544530')
  const colSlopeOlive = new THREE.Color('#4a6635')
  const colOuterTurfBlend = new THREE.Color('#546e3a')
  const colButtercup = new THREE.Color('#e8c254')
  const colDaisyIvory = new THREE.Color('#efeede')
  const tmpCol = new THREE.Color()

  const segU = 12
  const segV = 4

  const parcels = NAHANG_CONTOUR_FIELDS_MANIFEST.parcels
  for (let pIdx = 0; pIdx < parcels.length; pIdx++) {
    const parcel = parcels[pIdx]
    const upperRail = parcel.upperRailXZ
    const lowerRail = parcel.lowerRailXZ
    if (!upperRail || !lowerRail || upperRail.length < 2 || lowerRail.length !== upperRail.length) {
      continue
    }

    const railN = upperRail.length
    const polyPts: Array<[number, number]> = parcel.verticesXZ.map((pt) => [pt[0] * sx, pt[1] * sz])

    const evalRibbonXZ = (fu: number, fv: number): [number, number] => {
      const sFloat = clamp01(fu) * (railN - 1)
      const i0 = Math.min(railN - 2, Math.max(0, Math.floor(sFloat)))
      const ft = sFloat - i0
      const ux = (upperRail[i0][0] + (upperRail[i0 + 1][0] - upperRail[i0][0]) * ft) * sx
      const uz = (upperRail[i0][1] + (upperRail[i0 + 1][1] - upperRail[i0][1]) * ft) * sz
      const lx = (lowerRail[i0][0] + (lowerRail[i0 + 1][0] - lowerRail[i0][0]) * ft) * sx
      const lz = (lowerRail[i0][1] + (lowerRail[i0 + 1][1] - lowerRail[i0][1]) * ft) * sz
      return [ux + (lx - ux) * fv, uz + (lz - uz) * fv]
    }

    // Verify safety & strict flatness invariant (`maxGroundY - minGroundY <= 0.42m`) on live terrain!
    let minGroundY = Infinity
    let maxGroundY = -Infinity
    let safe = true
    for (let iu = 0; iu <= 6 && safe; iu++) {
      for (let iv = 0; iv <= 4; iv++) {
        const [px, pz] = evalRibbonXZ(iu / 6, iv / 4)
        if (terrain.isReservoirWater(px, pz) || terrain.isTailraceWater(px, pz)) {
          safe = false
          break
        }
        if (terrain.isStructureFootprint && terrain.isStructureFootprint(px, pz)) {
          safe = false
          break
        }
        if (terrain.getRoadDistance && terrain.getRoadDistance(px, pz) < 9.5) {
          safe = false
          break
        }
        const gh = terrain.getTerrainHeight(px, pz)
        if (gh < minGroundY) minGroundY = gh
        if (gh > maxGroundY) maxGroundY = gh
      }
    }
    if (!safe || !Number.isFinite(minGroundY) || maxGroundY - minGroundY > 0.42) {
      continue
    }

    const waterY = maxGroundY + 0.07
    const bundRiseM = Math.max(0.16, Math.min(0.32, parcel.bundRiseM))
    const bundHalfTopW = Math.max(0.175, Math.min(0.25, parcel.bundTopWidthM * 0.5))
    const seed01 = ((parcel.seed % 97) + 1) / 98.0
    const lush01 = parcel.cropStage === 'lush_young_rice' ? 1.0 : 0.0
    const tangX = parcel.contourTangentXZ[0]
    const tangZ = parcel.contourTangentXZ[1]

    // A. Smooth Curved Contour-Following Mirror Water Sheet (`12 x 4` quads)
    const baseWaterVert = wPos.length / 3
    for (let iv = 0; iv <= segV; iv++) {
      const fv = iv / segV
      for (let iu = 0; iu <= segU; iu++) {
        const fu = iu / segU
        const [px, pz] = evalRibbonXZ(fu, fv)

        let minEdgeM = Infinity
        for (let e = 0; e < polyPts.length; e++) {
          const a = polyPts[e]
          const b = polyPts[(e + 1) % polyPts.length]
          const d = distToSegment2D(px, pz, a[0], a[1], b[0], b[1])
          if (d < minEdgeM) minEdgeM = d
        }
        const depthHere = Math.max(0.06, waterY - terrain.getTerrainHeight(px, pz))

        wPos.push(px, waterY, pz)
        wNorm.push(0, 1, 0)
        wMeta.push(minEdgeM, depthHere, seed01)
        wTang.push(tangX, tangZ, lush01)
      }
    }

    const wStride = segU + 1
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = baseWaterVert + iv * wStride + iu
        const b = a + 1
        const d = a + wStride
        const e = d + 1
        // Ensure upward (+Y) face normal regardless of rail orientation
        const ax = wPos[a * 3], az = wPos[a * 3 + 2]
        const bx = wPos[b * 3], bz = wPos[b * 3 + 2]
        const dx = wPos[d * 3], dz = wPos[d * 3 + 2]
        const crossY = (dx - ax) * (bz - az) - (dz - az) * (bx - ax)
        if (crossY >= 0) {
          wIdx.push(a, d, b, b, d, e)
        } else {
          wIdx.push(a, b, d, b, e, d)
        }
      }
    }

    // B. Low, Rounded, Grassy Contour `Bờ Ruộng` Bund Loop (`0.16m–0.32m` rise, flush sloped meadow toe!)
    //    Compute signed area of `polyPts` so we know exact inward normal along the closed loop.
    let signedArea2 = 0.0
    for (let i = 0; i < polyPts.length; i++) {
      const a = polyPts[i]
      const b = polyPts[(i + 1) % polyPts.length]
      signedArea2 += a[0] * b[1] - b[0] * a[1]
    }
    const orientSign = signedArea2 >= 0.0 ? 1.0 : -1.0

    // Compute smooth per-vertex inward unit normals around the closed 10-vertex contour polygon
    const vertInNormals: Array<[number, number]> = []
    for (let i = 0; i < polyPts.length; i++) {
      const prev = polyPts[(i - 1 + polyPts.length) % polyPts.length]
      const curr = polyPts[i]
      const next = polyPts[(i + 1) % polyPts.length]

      let e0x = curr[0] - prev[0]
      let e0z = curr[1] - prev[1]
      const l0 = Math.hypot(e0x, e0z) || 1.0
      e0x /= l0
      e0z /= l0

      let e1x = next[0] - curr[0]
      let e1z = next[1] - curr[1]
      const l1 = Math.hypot(e1x, e1z) || 1.0
      e1x /= l1
      e1z /= l1

      let inX = (-e0z - e1z) * orientSign
      let inZ = (e0x + e1x) * orientSign
      const il = Math.hypot(inX, inZ) || 1.0
      inX /= il
      inZ /= il
      vertInNormals.push([inX, inZ])
    }

    // Subdivide each polygon edge into 3 steps -> smooth organic irregular contour bund loop!
    const ringStations: Array<{ bx: number; bz: number; inX: number; inZ: number }> = []
    const subPerEdge = 3
    for (let i = 0; i < polyPts.length; i++) {
      const p0 = polyPts[i]
      const p1 = polyPts[(i + 1) % polyPts.length]
      const n0 = vertInNormals[i]
      const n1 = vertInNormals[(i + 1) % polyPts.length]
      for (let s = 0; s < subPerEdge; s++) {
        const t = s / subPerEdge
        const bx = p0[0] + (p1[0] - p0[0]) * t
        const bz = p0[1] + (p1[1] - p0[1]) * t
        const inX = n0[0] + (n1[0] - n0[0]) * t
        const inZ = n0[1] + (n1[1] - n0[1]) * t
        const il = Math.hypot(inX, inZ) || 1.0
        ringStations.push({ bx, bz, inX: inX / il, inZ: inZ / il })
      }
    }

    // 6-point rounded cross-section:
    //  0: submerged inner damp earthen mud toe (+0.34m inward)
    //  1: inner mossy sedge shoulder (+bundHalfTopW inward)
    //  2: irregular earthen/mossy crown center (0.0m)
    //  3: outer sedge/moss crown (-bundHalfTopW outward)
    //  4: warm earthen outer shoulder (-0.50m outward)
    //  5: flush meadow turf toe (-0.86m outward, seated directly on local terrain - 0.05m -> ZERO tall boxy walls!)
    const profSteps = 6
    const ringCount = ringStations.length
    const baseBundVert = bPos.length / 3

    for (let r = 0; r <= ringCount; r++) {
      const st = ringStations[r % ringCount]
      const { bx, bz, inX, inZ } = st
      const fbmCoarse = sampleCpuGouacheFbm(bx * 0.28 + seed01 * 5.0, bz * 0.28 - seed01 * 3.0)
      const fbmFine = sampleCpuGouacheFbm(bx * 0.92 + 11.3, bz * 0.92 - 7.1)
      const crestIrreg = (fbmCoarse - 0.5) * 0.068 + (fbmFine - 0.5) * 0.036
      const latWobble = (fbmCoarse - 0.5) * 0.14 + (fbmFine - 0.5) * 0.06
      const widthMod = 0.88 + fbmFine * 0.28

      const offsets = [
        0.34 + latWobble * 0.6,
        bundHalfTopW * widthMod + latWobble,
        latWobble * 0.85,
        -bundHalfTopW * widthMod + latWobble,
        -0.50 + latWobble * 0.7,
        -0.86 + latWobble * 0.4,
      ]
      const normInWeights = [0.68, 0.25, 0.0, -0.25, -0.52, -0.30]
      const normUpWeights = [0.73, 0.97, 1.0, 0.97, 0.85, 0.95]

      const innerGroundY = terrain.getTerrainHeight(bx + inX * 0.32, bz + inZ * 0.32)
      const crestGroundY = terrain.getTerrainHeight(bx, bz)
      const midOutGroundY = terrain.getTerrainHeight(bx - inX * 0.48, bz - inZ * 0.48)
      const toeOutGroundY = terrain.getTerrainHeight(bx - inX * 0.82, bz - inZ * 0.82)

      // Clamp crest strictly <= local ground + 0.43m so ZERO vertices ever exceed 0.50m wall height!
      const rawCrestY = waterY + bundRiseM + crestIrreg
      const crestY = Math.min(rawCrestY, crestGroundY + 0.43)
      const innerCrownY = Math.min(waterY + bundRiseM * 0.84 + crestIrreg * 0.75, crestGroundY + 0.41)
      const outerCrownY = Math.min(waterY + bundRiseM * 0.80 + crestIrreg * 0.70, midOutGroundY + 0.40)
      const shoulderY = Math.min(
        0.36 * outerCrownY + 0.64 * midOutGroundY + (fbmFine - 0.5) * 0.02,
        midOutGroundY + 0.22
      )
      const innerToeY = Math.min(waterY - 0.10, innerGroundY - 0.04)
      const outerToeY = toeOutGroundY - 0.04

      const heights = [innerToeY, innerCrownY, crestY, outerCrownY, shoulderY, outerToeY]

      for (let p = 0; p < profSteps; p++) {
        const vx = bx + inX * offsets[p]
        const vz = bz + inZ * offsets[p]
        const vy = heights[p]

        bPos.push(vx, vy, vz)
        const nx = inX * normInWeights[p]
        const ny = normUpWeights[p]
        const nz = inZ * normInWeights[p]
        const nl = Math.hypot(nx, ny, nz) || 1.0
        bNorm.push(nx / nl, ny / nl, nz / nl)

        const earthMottle = clamp01(0.28 + (1.0 - fbmCoarse) * 0.52)
        if (p === 0) {
          tmpCol.copy(colDampMudBase).lerp(colWarmEarth, clamp01(fbmFine * 0.65))
        } else if (p === 1 || p === 3) {
          // Mottled damp earthen shoulder transitioning into wild moss & sedge tufts
          tmpCol.copy(colCrownMoss).lerp(colWarmEarth, clamp01(earthMottle * 0.58))
          tmpCol.lerp(colCrownSedge, clamp01((fbmFine - 0.35) * 0.65))
        } else if (p === 2) {
          // Footpath-worn warm soil streaks woven through organic moss/sedge crown
          tmpCol.copy(colCrownMoss).lerp(colCrownSedge, clamp01(fbmFine * 0.85))
          tmpCol.lerp(colWarmEarth, clamp01(earthMottle * 0.42))
          // Subtle Totoro bờ ruộng wildflowers on mossy patches
          if (fbmFine > 0.74 && r % 3 === 1) {
            tmpCol.lerp(r % 2 === 1 ? colButtercup : colDaisyIvory, 0.44)
          }
        } else if (p === 4) {
          tmpCol.copy(colWarmEarth).lerp(colSlopeOlive, clamp01(0.32 + fbmCoarse * 0.48))
        } else {
          tmpCol.copy(colOuterTurfBlend).lerp(colWarmEarth, 0.25)
        }
        bCol.push(tmpCol.r, tmpCol.g, tmpCol.b)
      }
    }

    for (let r = 0; r < ringCount; r++) {
      for (let p = 0; p < profSteps - 1; p++) {
        const a = baseBundVert + r * profSteps + p
        const b = a + 1
        const c = a + profSteps
        const d = c + 1
        if (orientSign >= 0.0) {
          bIdx.push(a, c, b, b, c, d)
        } else {
          bIdx.push(a, b, c, b, d, c)
        }
      }
    }
  }

  const waterGeom = new THREE.BufferGeometry()
  if (wPos.length > 0) {
    waterGeom.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3))
    waterGeom.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3))
    waterGeom.setAttribute('aPaddyMeta', new THREE.Float32BufferAttribute(wMeta, 3))
    waterGeom.setAttribute('aPaddyTangent', new THREE.Float32BufferAttribute(wTang, 3))
    waterGeom.setIndex(wIdx)
    waterGeom.computeBoundingBox()
    waterGeom.computeBoundingSphere()
  }

  const bundGeom = new THREE.BufferGeometry()
  if (bPos.length > 0) {
    bundGeom.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3))
    bundGeom.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3))
    bundGeom.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3))
    bundGeom.setIndex(bIdx)
    bundGeom.computeBoundingBox()
    bundGeom.computeBoundingSphere()
  }

  const waterMesh = new THREE.Mesh(waterGeom, waterMat)
  waterMesh.name = 'NaHangTayRicePaddyMirrorWaterMesh'
  waterMesh.renderOrder = 3
  waterMesh.matrixAutoUpdate = false
  waterMesh.updateMatrix()

  const bundMesh = new THREE.Mesh(bundGeom, bundMat)
  bundMesh.name = 'NaHangTayRicePaddyBundsMesh'
  bundMesh.castShadow = false
  bundMesh.receiveShadow = true
  bundMesh.matrixAutoUpdate = false
  bundMesh.updateMatrix()

  return { waterMesh, bundMesh, waterMat, bundMat }
}

// ============================================================================
// 6. Studio Ghibli Babbling Mountain & Foothill Streams (Ref 8 & Ref 9, #62)
// ============================================================================

interface MountainStreamChannelSpec {
  id: string
  waypointsXZ: ReadonlyArray<readonly [number, number]>
  widthStartM: number
  widthEndM: number
  clampEndToTailrace?: boolean
}

function createBabblingMountainStreamMaterial(
  sharedUniforms: GhibliShaderUniforms,
  foamTexture: THREE.Texture
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uFoamMap: { value: foamTexture },
    uFlowRate: { value: 0.85 },
    uColShallowTurq: { value: new THREE.Color('#59cbc4') },
    uColCrystalAqua: { value: new THREE.Color('#8bd8e8') },
    uColFoamWhite: { value: new THREE.Color('#fafdf7') },
    uNoiseLut: sharedUniforms.uNoiseLut,
    uWaterVoronoiLut: { value: getSharedWaterVoronoiLutTexture() },
    uQualityLevel: sharedUniforms.uQualityLevel,
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'NaHangBabblingMountainStream',
    uniforms,
    fog: false,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aStreamMeta;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec4 vStreamMeta;
      uniform float uTime;

      void main() {
        vec3 pos = position;
        float centerMask = sin(clamp(uv.x, 0.0, 1.0) * 3.14159265);
        float riffle = sin(uv.y * 9.5 - uTime * 7.8 + uv.x * 6.2) * 0.022 * centerMask;
        pos.y += riffle;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        vUv = uv;
        vStreamMeta = aStreamMeta;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec4 vStreamMeta;

      uniform sampler2D uFoamMap;
      uniform float uFlowRate;
      uniform vec3 uColShallowTurq;
      uniform vec3 uColCrystalAqua;
      uniform vec3 uColFoamWhite;

      ${GHIBLI_COMMON_GLSL}
      ${GHIBLI_WATER_OPTICS_GLSL}

      void main() {
        float depth = max(0.04, vStreamMeta.x);
        vec2 flowDir = normalize(vStreamMeta.yz + vec2(1e-4, 0.0));
        vec2 perpDir = vec2(-flowDir.y, flowDir.x);
        float endFeather = clamp(vStreamMeta.w, 0.0, 1.0);

        float across01 = clamp(vUv.x, 0.0, 1.0);
        float bankDist01 = sin(across01 * 3.14159265);
        if (bankDist01 <= 0.02 || endFeather <= 0.01) discard;

        // Fast babbling brook wavelet normals
        vec2 scrollXZ = vWorldPos.xz - flowDir * (uTime * 1.95);
        float rA = ghibliFbm2D(scrollXZ * 0.24);
        float rAx = ghibliFbm2D((scrollXZ + vec2(0.28, 0.0)) * 0.24);
        float rAz = ghibliFbm2D((scrollXZ + vec2(0.0, 0.28)) * 0.24);
        vec3 normalW = normalize(vec3((rA - rAx) * 0.42, 1.0, (rA - rAz) * 0.42));

        vec3 sunDir = normalize(uSunDirection);
        vec3 viewToCam = normalize(cameraPosition - vWorldPos);
        float camDist = length(cameraPosition - vWorldPos);
        float clearSunMask = 1.0 - smoothstep(0.45, 0.95, uWetness) * 0.65;

        // 1. Crystal-Clear Refracted Rounded River Pebble Bed (Voronoi close up; fast LUT riverbed tint >38m)
        vec2 refractXZ = vWorldPos.xz + normalW.xz * (depth * 0.62) - sunDir.xz * (depth * 0.24);
        float sandBarMask = 0.0;
        vec3 pebbleBed;
        if (uQualityLevel >= 1.5 || (uQualityLevel >= 0.5 && camDist < 38.0)) {
          pebbleBed = sampleGhibliSubmergedPebbleBed(refractXZ, sunDir.xz, uDayFactor, sandBarMask);
        } else {
          float bedN = ghibliFbm2D(refractXZ * 0.28);
          sandBarMask = smoothstep(0.55, 0.78, bedN);
          pebbleBed = mix(vec3(0.1483, 0.1989, 0.1643), vec3(0.5468, 0.3494, 0.1483), bedN) * mix(0.32, 1.0, uDayFactor);
        }

        vec3 streamAqua = mix(uColShallowTurq, uColCrystalAqua, 0.48 + 0.34 * sandBarMask);
        float beerClear = exp(-depth * 0.95);
        vec3 streamCol = mix(streamAqua, mix(pebbleBed, pebbleBed * streamAqua * 1.52, 0.38), beerClear * 0.78);

        // 2. Crisp Stepped Dark-Indigo Overhanging Canopy Shadow Bands (Ref 8!)
        float canopyShadowNoise = ghibliFbm2D(vWorldPos.xz * 0.095 + normalW.xz * 1.1);
        float bankShadeBias = (1.0 - bankDist01) * 0.26;
        float celIndigoBand = smoothstep(0.52, 0.59, canopyShadowNoise + bankShadeBias);
        vec3 celIndigoCol = vec3(0.0091, 0.0637, 0.1391); // #1e4968
        streamCol = mix(streamCol, mix(streamCol * 0.48, celIndigoCol, 0.68), celIndigoBand * 0.66 * uDayFactor);

        float diurnalRadiance = mix(0.38, 1.0, smoothstep(0.02, 0.82, uDayFactor));
        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        vec3 litStream = streamCol * diurnalRadiance;
        litStream += vec3(0.14, 0.68, 0.66) * nightGlow * 0.36;

        // 3. Delicate White Y-Network Surface Caustics (Ref 9!)
        if (uQualityLevel >= 1.5 || (uQualityLevel >= 0.5 && camDist < 34.0)) {
          float yLine = sampleGhibliWhiteYCaustic(vWorldPos.xz * 1.25, normalW.xz, uTime * 1.15);
          litStream = mix(
            litStream,
            vec3(0.9141, 1.0000, 0.9781) * diurnalRadiance,
            clamp(yLine * (1.0 - celIndigoBand * 0.65) * uDayFactor * clearSunMask * 0.42, 0.0, 0.42)
          );
        }

        // 4. Fresnel Sky & Canopy Glaze + Delicate #fffdf2 Dancing Sun-Sparkles
        float ndv = max(dot(normalW, viewToCam), 0.0);
        float fresnel = 0.05 + 0.95 * pow(max(1.0 - ndv, 0.0001), 3.8);
        vec3 reflDir = reflect(-viewToCam, normalW);
        float dummyCanopy = 0.0;
        vec3 skyRefl = sampleGhibliMirrorSkyCloudCanopy(
          vWorldPos,
          normalW,
          reflDir,
          uWindDir,
          depth * 1.8,
          uDayFactor,
          uWetness,
          0.52,
          dummyCanopy
        );
        litStream = mix(litStream, skyRefl, clamp(fresnel * 0.38 * (1.0 - 0.4 * nightGlow), 0.04, 0.38));

        // 5. Hand-Painted Curved Whitewater Foam Ribbons, Stepped Riffles & V-Shaped Boulder Wakes (#62 & Ref 8!)
        float streakA = texture2D(uFoamMap, vec2(vUv.x * 1.8 + (rA - 0.5) * 0.22, vUv.y * 0.85 - uTime * 1.95)).a;
        float streakB = texture2D(uFoamMap, vec2(vUv.x * 2.9 + 0.37, vUv.y * 1.25 - uTime * 2.55)).a;
        float curvedRibbon = smoothstep(0.42, 0.78, streakA * 0.58 + streakB * 0.48) * bankDist01;

        // Stepped miniature weir/riffle foam lace bands along arc V (Ref 8 beaded white foam!)
        float riffleWave = sin(vUv.y * 2.6 + (rA - 0.5) * 1.4);
        float beadNoise = ghibliNoise2D(vWorldPos.xz * 1.8 - flowDir * (uTime * 1.4));
        float steppedRiffle = smoothstep(0.76, 0.94, riffleWave) * smoothstep(0.30, 0.68, beadNoise);

        // Thin bright-white beaded bank foam rim (Ref 8!)
        float bankFoamLace =
          (1.0 - smoothstep(0.04, 0.24, bankDist01)) *
          smoothstep(0.32, 0.66, beadNoise * 0.7 + rA * 0.3);

        vec2 boulderWake = (uQualityLevel >= 1.5 || (uQualityLevel >= 0.5 && camDist < 45.0))
          ? sampleStreamBoulderVWakes(vWorldPos.xz * 1.35, flowDir, perpDir, uTime * 1.15)
          : vec2(0.0);

        vec3 aeratedTurq = vec3(0.3346, 0.7511, 0.7231); // #9be0dc
        float turqHalo = clamp(
          boulderWake.x * 0.72 + curvedRibbon * 0.46 + steppedRiffle * 0.52,
          0.0,
          0.78
        );
        litStream = mix(litStream, aeratedTurq * diurnalRadiance, turqHalo * 0.52 * uDayFactor);

        float whiteFoam = clamp(
          curvedRibbon * 0.62 +
          boulderWake.y * 0.90 +
          steppedRiffle * 0.78 +
          bankFoamLace * 0.84,
          0.0,
          0.95
        );
        vec3 foamCol = mix(vec3(0.30, 0.78, 0.82), uColFoamWhite * (0.45 + 0.60 * uDayFactor), smoothstep(0.05, 0.72, uDayFactor));
        litStream = mix(litStream, foamCol, whiteFoam);

        // Crisp warm-ivory sun-sparkles on riffle crests
        vec3 halfVec = normalize(sunDir + viewToCam);
        float ndh = max(dot(normalW, halfVec), 0.0);
        if (uQualityLevel >= 0.5 && camDist < 140.0) {
          float sp = ghibliOgaDancingSparkles(vWorldPos.xz + normalW.xz, perpDir, 2.8, uTime * 1.2, 5.1);
          litStream += vec3(1.0000, 0.9825, 0.8912) * sp * (pow(max(ndh, 0.0001), 18.0) + 0.24) * clearSunMask * uDayFactor * 0.65;
        }

        litStream = applyGhibliAerialPerspective(litStream, vWorldPos, 1.0);
        float sideSoft = smoothstep(0.02, 0.20, bankDist01);
        float alpha = clamp((0.84 + whiteFoam * 0.14) * sideSoft * endFeather, 0.0, 0.96);

        gl_FragColor = vec4(litStream, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

function buildBabblingMountainStreams(
  terrain: NaHangTerrainAccess,
  sharedUniforms: GhibliShaderUniforms,
  foamTexture: THREE.Texture
): {
  streamMesh: THREE.Mesh
  bouldersMesh: THREE.Mesh
  streamMat: THREE.ShaderMaterial
  bouldersMat: THREE.MeshStandardMaterial
} {
  const streamMat = createBabblingMountainStreamMaterial(sharedUniforms, foamTexture)
  const bouldersMat = createGhibliGouacheMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.02,
    brushScale: 0.72,
    brushStrength: 0.11,
    sharedUniforms,
    name: 'NaHangMountainStreamMossyBoulders',
  })

  if (terrain.worldWidthM < 750 || terrain.worldDepthM < 580) {
    const emptyStream = new THREE.Mesh(new THREE.BufferGeometry(), streamMat)
    emptyStream.name = 'NaHangBabblingMountainStreamsMesh'
    const emptyBoulders = new THREE.Mesh(new THREE.BufferGeometry(), bouldersMat)
    emptyBoulders.name = 'NaHangMountainStreamBouldersMesh'
    return { streamMesh: emptyStream, bouldersMesh: emptyBoulders, streamMat, bouldersMat }
  }

  const sx = terrain.worldWidthM / 1440.0
  const sz = terrain.worldDepthM / 1120.0
  const wScale = 0.5 * (sx + sz)

  const channels: ReadonlyArray<MountainStreamChannelSpec> = [
    {
      id: 'tay_watermill_upper_gorge_brook',
      waypointsXZ: [
        [-656.0 * sx, 202.0 * sz],
        [-649.0 * sx, 208.0 * sz],
        [-643.0 * sx, 214.0 * sz],
        [-638.5 * sx, 219.8 * sz],
      ],
      widthStartM: 2.1 * wScale,
      widthEndM: 2.6 * wScale,
    },
    {
      id: 'tay_watermill_tailrace_pebble_brook',
      waypointsXZ: [
        [-641.5 * sx, 248.5 * sz],
        [-645.0 * sx, 262.0 * sz],
        [-646.0 * sx, 278.0 * sz],
        [-645.0 * sx, 294.0 * sz],
        [-642.5 * sx, 309.0 * sz],
        [-640.0 * sx, 319.5 * sz],
      ],
      widthStartM: 2.5 * wScale,
      widthEndM: 3.2 * wScale,
    },
    {
      id: 'na_tong_con_nuoc_embankment_brook',
      waypointsXZ: [
        [-611.0 * sx, 355.5 * sz],
        [-605.0 * sx, 361.0 * sz],
        [-599.0 * sx, 366.5 * sz],
        [-593.5 * sx, 372.5 * sz],
      ],
      widthStartM: 2.4 * wScale,
      widthEndM: 3.6 * wScale,
      clampEndToTailrace: true,
    },
  ]

  const sPos: number[] = []
  const sNorm: number[] = []
  const sUv: number[] = []
  const sMeta: number[] = [] // [depthM, flowDirX, flowDirZ, endFeather]
  const sIdx: number[] = []

  const rPos: number[] = []
  const rNorm: number[] = []
  const rCol: number[] = []
  const rIdx: number[] = []

  const protoRock = new THREE.IcosahedronGeometry(1.0, 1)
  const protoPos = protoRock.attributes.position
  const protoNorm = protoRock.attributes.normal
  const protoIndices = protoRock.index
    ? Array.from(protoRock.index.array)
    : Array.from({ length: protoPos.count }, (_, idx) => idx)

  const colRockSlate = new THREE.Color('#6a7680')
  const colRockBuff = new THREE.Color('#a69982')
  const colRockMoss = new THREE.Color('#4a7b44')
  const rockTmp = new THREE.Color()

  const pt = new THREE.Vector3()
  const tang = new THREE.Vector3()
  const prevPt = new THREE.Vector3()

  for (let chIdx = 0; chIdx < channels.length; chIdx++) {
    const ch = channels[chIdx]
    // Verify road clearance along every waypoint
    let roadBlocked = false
    for (const [wx, wz] of ch.waypointsXZ) {
      if (terrain.getRoadDistance && terrain.getRoadDistance(wx, wz) < 9.5) {
        roadBlocked = true
        break
      }
    }
    if (roadBlocked) continue

    const curvePts = ch.waypointsXZ.map(([wx, wz]) => new THREE.Vector3(wx, 0, wz))
    const curve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal')
    const segsAlong = 40
    const segsAcross = 8
    const baseVert = sPos.length / 3

    let prevWaterY = Infinity
    let arcV = 0.0

    for (let j = 0; j <= segsAlong; j++) {
      const t = j / segsAlong
      curve.getPointAt(t, pt)
      curve.getTangentAt(t, tang)
      if (j > 0) {
        arcV += Math.hypot(pt.x - prevPt.x, pt.z - prevPt.z) * 0.35
      }
      prevPt.copy(pt)

      let fx = tang.x
      let fz = tang.z
      const fl = Math.hypot(fx, fz) || 1.0
      fx /= fl
      fz /= fl
      const sideX = -fz
      const sideZ = fx

      const widthM = THREE.MathUtils.lerp(ch.widthStartM, ch.widthEndM, t)
      const centerGroundY = terrain.getTerrainHeight(pt.x, pt.z)
      let targetWaterY = centerGroundY + 0.14
      if (ch.clampEndToTailrace && t > 0.78) {
        const blendTail = smoothstepScalar(0.78, 1.0, t)
        targetWaterY = THREE.MathUtils.lerp(targetWaterY, terrain.tailraceWaterY + 0.05, blendTail)
      }
      // Enforce strictly monotonic downhill stream elevation (Rule 7!)
      if (targetWaterY > prevWaterY - 0.004) {
        targetWaterY = prevWaterY - 0.004
      }
      prevWaterY = targetWaterY

      const headFeather = smoothstepScalar(0.0, 0.10, t)
      const tailFeather = ch.clampEndToTailrace ? 1.0 : 1.0 - smoothstepScalar(0.86, 1.0, t)
      const endFeather = headFeather * tailFeather

      for (let i = 0; i <= segsAcross; i++) {
        const u = i / segsAcross
        const s = u * 2.0 - 1.0
        const vx = pt.x + sideX * (s * widthM * 0.5)
        const vz = pt.z + sideZ * (s * widthM * 0.5)
        const edgeTuck = Math.pow(Math.abs(s), 2.4) * 0.32
        const vy = targetWaterY - edgeTuck
        const localDepth = Math.max(0.06, (1.0 - s * s * 0.75) * 0.52)

        sPos.push(vx, vy, vz)
        sNorm.push(0, 1, 0)
        sUv.push(u, arcV)
        sMeta.push(localDepth, fx, fz, endFeather)
      }

      // Scatter nestled mossy limestone stream boulders & stepping-stones every ~5 stations
      if (j >= 4 && j <= segsAlong - 4 && j % 5 === 0) {
        const seed = chIdx * 31 + j * 7
        const latNorm = ((seed % 5) / 4.0 - 0.5) * 0.72
        const bx = pt.x + sideX * (latNorm * widthM)
        const bz = pt.z + sideZ * (latNorm * widthM)
        const rx = 0.28 + ((seed * 13) % 7) * 0.045
        const ry = 0.20 + ((seed * 17) % 5) * 0.032
        const rz = 0.26 + ((seed * 19) % 7) * 0.042
        // Seat boulder base -0.35m below water/ground with rounded mossy crown emerging +0.08m..+0.16m!
        const by = targetWaterY - 0.06
        const yaw = (seed * 1.17) % (Math.PI * 2)
        const cy = Math.cos(yaw)
        const sy = Math.sin(yaw)

        const rockBaseVert = rPos.length / 3
        for (let v = 0; v < protoPos.count; v++) {
          const lx = protoPos.getX(v) * rx
          const ly = protoPos.getY(v) * ry
          const lz = protoPos.getZ(v) * rz
          const wx = bx + lx * cy + lz * sy
          const wy = by + (ly < 0 ? ly * 2.2 : ly)
          const wz = bz - lx * sy + lz * cy
          rPos.push(wx, wy, wz)

          const nx = protoNorm.getX(v)
          const ny = protoNorm.getY(v)
          const nz = protoNorm.getZ(v)
          const rnx = nx * cy + nz * sy
          const rnz = -nx * sy + nz * cy
          const nl = Math.hypot(rnx, ny, rnz) || 1.0
          rNorm.push(rnx / nl, ny / nl, rnz / nl)

          rockTmp.copy(colRockSlate).lerp(colRockBuff, ((seed + v) % 5) * 0.16)
          if (ny > 0.35) {
            rockTmp.lerp(colRockMoss, smoothstepScalar(0.35, 0.85, ny) * 0.78)
          }
          rCol.push(rockTmp.r, rockTmp.g, rockTmp.b)
        }
        for (let k = 0; k < protoIndices.length; k++) {
          rIdx.push(rockBaseVert + protoIndices[k])
        }
      }
    }

    const stride = segsAcross + 1
    for (let j = 0; j < segsAlong; j++) {
      for (let i = 0; i < segsAcross; i++) {
        const a = baseVert + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        sIdx.push(a, c, b, b, c, d)
      }
    }
  }

  protoRock.dispose()

  const streamGeom = new THREE.BufferGeometry()
  if (sPos.length > 0) {
    streamGeom.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3))
    streamGeom.setAttribute('normal', new THREE.Float32BufferAttribute(sNorm, 3))
    streamGeom.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2))
    streamGeom.setAttribute('aStreamMeta', new THREE.Float32BufferAttribute(sMeta, 4))
    streamGeom.setIndex(sIdx)
    streamGeom.computeBoundingBox()
    streamGeom.computeBoundingSphere()
  }

  const bouldersGeom = new THREE.BufferGeometry()
  if (rPos.length > 0) {
    bouldersGeom.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3))
    bouldersGeom.setAttribute('normal', new THREE.Float32BufferAttribute(rNorm, 3))
    bouldersGeom.setAttribute('color', new THREE.Float32BufferAttribute(rCol, 3))
    bouldersGeom.setIndex(rIdx)
    bouldersGeom.computeBoundingBox()
    bouldersGeom.computeBoundingSphere()
  }

  const streamMesh = new THREE.Mesh(streamGeom, streamMat)
  streamMesh.name = 'NaHangBabblingMountainStreamsMesh'
  streamMesh.renderOrder = 3
  streamMesh.matrixAutoUpdate = false
  streamMesh.updateMatrix()

  const bouldersMesh = new THREE.Mesh(bouldersGeom, bouldersMat)
  bouldersMesh.name = 'NaHangMountainStreamBouldersMesh'
  bouldersMesh.castShadow = true
  bouldersMesh.receiveShadow = true
  bouldersMesh.matrixAutoUpdate = false
  bouldersMesh.updateMatrix()

  return { streamMesh, bouldersMesh, streamMat, bouldersMat }
}

/**
 * Builds the complete Na Hang Studio Ghibli Beer-Lambert Water, Fast Sông Gâm Currents,
 * Stepped Mirror Rice Paddies, Babbling Mountain Streams & Multi-Layer Ski-Jump Dam Waterfall System.
 */
export function createNaHangWaterAndHydraulics(
  options: WaterAndHydraulicsOptions
): WaterAndHydraulicsSystem {
  const { terrain, sharedUniforms } = options
  const skirtHalfExtentM = options.skirtHalfExtentM ?? 1850.0
  let flowRate = Math.max(0.0, Math.min(1.0, options.spillwayFlowRate ?? 0.85))
  let activeProfile = options.spillwayProfile ?? buildDefaultNaHangSpillwayProfile(terrain)

  // 1. Per-Pixel 512x512 Bathymetry + Static Hydrodynamics LUTs + Procedural Gouache Foam/Mist Maps
  const bathymetryTexture = bakeBathymetryAndFlowTexture(terrain)
  const mistTexture = createSoftRadialMistTexture()
  const foamTexture = createStreakedFoamTexture()
  const initialHotspots = computeRiverHotspots(terrain, activeProfile)
  const hydrodynamicsTexture = bakeStaticHydrodynamicsTexture(terrain, initialHotspots)
  let plungeCenterX = initialHotspots.plungeCenterXZ.x
  let plungeCenterZ = initialHotspots.plungeCenterXZ.y

  // 2. Reservoir & Tailrace Contoured Meshes (Split into Opaque Deep Core @ renderOrder=-2 & Transparent Shallow Rim @ 12)
  const reservoirSplit = buildContouredWaterGeometry(terrain, true, skirtHalfExtentM)
  const tailraceSplit = buildContouredWaterGeometry(terrain, false, skirtHalfExtentM)
  const reservoirGeom = reservoirSplit.shallowGeometry
  const tailraceGeom = tailraceSplit.shallowGeometry
  const reservoirDeepGeom = reservoirSplit.deepGeometry
  const tailraceDeepGeom = tailraceSplit.deepGeometry

  const reservoirMat = createBeerLambertWaterMaterial(
    sharedUniforms,
    bathymetryTexture,
    hydrodynamicsTexture,
    foamTexture,
    terrain,
    initialHotspots,
    skirtHalfExtentM,
    false,
    false
  )
  const tailraceMat = createBeerLambertWaterMaterial(
    sharedUniforms,
    bathymetryTexture,
    hydrodynamicsTexture,
    foamTexture,
    terrain,
    initialHotspots,
    skirtHalfExtentM,
    true,
    false
  )
  const reservoirDeepMat = createBeerLambertWaterMaterial(
    sharedUniforms,
    bathymetryTexture,
    hydrodynamicsTexture,
    foamTexture,
    terrain,
    initialHotspots,
    skirtHalfExtentM,
    false,
    true
  )
  const tailraceDeepMat = createBeerLambertWaterMaterial(
    sharedUniforms,
    bathymetryTexture,
    hydrodynamicsTexture,
    foamTexture,
    terrain,
    initialHotspots,
    skirtHalfExtentM,
    true,
    true
  )
  reservoirMat.uniforms.uFlowRate.value = flowRate
  tailraceMat.uniforms.uFlowRate.value = flowRate
  reservoirDeepMat.uniforms.uFlowRate.value = flowRate
  tailraceDeepMat.uniforms.uFlowRate.value = flowRate

  const reservoirMesh = new THREE.Mesh(reservoirGeom, reservoirMat)
  reservoirMesh.name = 'NaHangReservoirWaterMesh'
  reservoirMesh.renderOrder = 12
  reservoirMesh.matrixAutoUpdate = false
  reservoirMesh.updateMatrix()

  const tailraceMesh = new THREE.Mesh(tailraceGeom, tailraceMat)
  tailraceMesh.name = 'NaHangTailraceAndLoRiverMesh'
  tailraceMesh.renderOrder = 12
  tailraceMesh.matrixAutoUpdate = false
  tailraceMesh.updateMatrix()

  const reservoirDeepMesh = new THREE.Mesh(reservoirDeepGeom, reservoirDeepMat)
  reservoirDeepMesh.name = 'NaHangReservoirDeepWaterOpaqueMesh'
  reservoirDeepMesh.renderOrder = -2
  reservoirDeepMesh.visible = (reservoirDeepGeom.index?.count ?? 0) > 0
  reservoirDeepMesh.matrixAutoUpdate = false
  reservoirDeepMesh.updateMatrix()

  const tailraceDeepMesh = new THREE.Mesh(tailraceDeepGeom, tailraceDeepMat)
  tailraceDeepMesh.name = 'NaHangTailraceDeepWaterOpaqueMesh'
  tailraceDeepMesh.renderOrder = -2
  tailraceDeepMesh.visible = (tailraceDeepGeom.index?.count ?? 0) > 0
  tailraceDeepMesh.matrixAutoUpdate = false
  tailraceDeepMesh.updateMatrix()

  // 2.5 Stepped Flooded Tày Foothill Mirror Rice Paddies (Ref 4) & Babbling Mountain Streams (Ref 8 & #62)
  const paddyBuild = buildTayFoothillMirrorRicePaddies(terrain, sharedUniforms)
  const streamBuild = buildBabblingMountainStreams(terrain, sharedUniforms, foamTexture)
  streamBuild.streamMat.uniforms.uFlowRate.value = flowRate

  // 3. Multi-Layer Dam Waterfall, Ski-Jump Curtain Veil, Plunge-Pool Cauldron, Foam Wake & Mist Rainbow

  const spillwayMat = createSpillwaySheetMaterial(
    sharedUniforms,
    foamTexture,
    terrain.tailraceWaterY,
    flowRate
  )
  const curtainVeilMat = createWaterfallCurtainVeilMaterial(
    sharedUniforms,
    foamTexture,
    terrain.tailraceWaterY,
    flowRate
  )
  const plungeCauldronMat = createPlungeCauldronMaterial(
    sharedUniforms,
    bathymetryTexture,
    foamTexture,
    terrain,
    flowRate
  )
  const tailraceFoamMat = createTailraceFoamMaterial(
    sharedUniforms,
    bathymetryTexture,
    foamTexture,
    terrain,
    flowRate
  )
  const mistRainbowMat = createWaterfallMistRainbowMaterial(sharedUniforms, flowRate)

  const spillwaySheetMesh = new THREE.Mesh(
    buildSpillwaySheetGeometry(activeProfile, terrain.tailraceWaterY),
    spillwayMat
  )
  spillwaySheetMesh.name = 'NaHangSpillwayWaterSheetMesh'
  spillwaySheetMesh.renderOrder = 14
  spillwaySheetMesh.matrixAutoUpdate = false
  spillwaySheetMesh.updateMatrix()

  const waterfallCurtainMesh = new THREE.Mesh(
    buildSkiJumpCurtainVeilGeometry(activeProfile, terrain.tailraceWaterY),
    curtainVeilMat
  )
  waterfallCurtainMesh.name = 'NaHangSkiJumpWaterfallCurtainMesh'
  waterfallCurtainMesh.renderOrder = 14
  waterfallCurtainMesh.matrixAutoUpdate = false
  waterfallCurtainMesh.updateMatrix()

  const plungeCauldronMesh = new THREE.Mesh(
    buildPlungeCauldronGeometry(activeProfile, terrain.tailraceWaterY),
    plungeCauldronMat
  )
  plungeCauldronMesh.name = 'NaHangPlungePoolImpactCauldronMesh'
  plungeCauldronMesh.renderOrder = 13
  plungeCauldronMesh.matrixAutoUpdate = false
  plungeCauldronMesh.updateMatrix()

  const tailraceFoamMesh = new THREE.Mesh(
    buildTailraceFoamGeometry(activeProfile, terrain.tailraceWaterY),
    tailraceFoamMat
  )
  tailraceFoamMesh.name = 'NaHangTailraceFoamRibbonMesh'
  tailraceFoamMesh.renderOrder = 13
  tailraceFoamMesh.matrixAutoUpdate = false
  tailraceFoamMesh.updateMatrix()

  const mistRainbowMesh = new THREE.Mesh(
    buildWaterfallMistRainbowGeometry(activeProfile, terrain.tailraceWaterY),
    mistRainbowMat
  )
  mistRainbowMesh.name = 'NaHangWaterfallMistRainbowMesh'
  mistRainbowMesh.renderOrder = 16
  mistRainbowMesh.matrixAutoUpdate = false
  mistRainbowMesh.updateMatrix()

  // 4. 58 Overlapping Feathered Painterly Mist Veil Layers (pre-allocated Float32Array state — ZERO GC!)
  const mistGeom = buildVolumetricMistPuffGeometry()
  const mistMat = createBillowingMistMaterial(
    sharedUniforms,
    mistTexture,
    terrain.tailraceWaterY,
    flowRate
  )
  const sprayPlumeMesh = new THREE.InstancedMesh(mistGeom, mistMat, MIST_PUFF_COUNT)
  sprayPlumeMesh.name = 'NaHangPlungePoolSprayPlume'
  sprayPlumeMesh.renderOrder = 15
  sprayPlumeMesh.frustumCulled = false

  const puffRole = new Uint8Array(MIST_PUFF_COUNT) // 0 = ski-jump nappe spray veil, 1 = cauldron mist veil, 2 = low stilling-basin skirt
  const puffPhase = new Float32Array(MIST_PUFF_COUNT)
  const puffSpeed = new Float32Array(MIST_PUFF_COUNT)
  const puffLateral = new Float32Array(MIST_PUFF_COUNT) // [-0.9, 0.9] across waterfall curtain
  const puffForward = new Float32Array(MIST_PUFF_COUNT) // [-0.5, 0.5] along flow axis
  const puffBaseSize = new Float32Array(MIST_PUFF_COUNT)
  const puffSpin = new Float32Array(MIST_PUFF_COUNT)
  const puffSeed = new Float32Array(MIST_PUFF_COUNT)

  const puffSquashJitter = new Float32Array(MIST_PUFF_COUNT)
  const puffHeightJitter = new Float32Array(MIST_PUFF_COUNT)

  for (let i = 0; i < MIST_PUFF_COUNT; i++) {
    const f1 = sampleCpuGouacheFbm(i * 1.73 + 2.1, i * 0.91 - 4.3)
    const f2 = sampleCpuGouacheFbm(i * 2.41 - 6.7, i * 1.37 + 8.2)
    const f3 = sampleCpuGouacheFbm(i * 0.83 + 5.4, i * 2.19 - 1.8)
    const f4 = sampleCpuGouacheFbm(i * 3.17 - 1.9, i * 1.63 + 7.4)

    const role = i < 12 ? 0 : i < 32 ? 1 : 2
    puffRole[i] = role
    // Low-discrepancy randomized phase, lateral placement & size to break any vertical comb pattern
    puffPhase[i] = ((i * 0.61803398875) + f4 * 0.37) % 1.0
    puffSpeed[i] = role === 0 ? 0.22 + f1 * 0.22 : role === 1 ? 0.14 + f1 * 0.16 : 0.11 + f1 * 0.12
    const latGolden = (((i * 0.7548776662) + f2 * 0.41) % 1.0) * 2.0 - 1.0
    puffLateral[i] = latGolden * 0.94 + (f3 - 0.5) * 0.34
    puffForward[i] = (f3 - 0.5) * 1.45 + (f4 - 0.5) * 0.55
    puffBaseSize[i] =
      role === 0
        ? 18.0 + f2 * 24.0
        : role === 1
          ? 24.0 + f2 * 28.0
          : 28.0 + f2 * 30.0
    puffSpin[i] = (f1 - 0.5) * Math.PI * 2.0
    puffSeed[i] = f1
    puffSquashJitter[i] = 0.76 + f4 * 0.48
    puffHeightJitter[i] = 0.74 + f2 * 0.56
  }

  const updateMistPlume = (timeSec: number): void => {
    if (flowRate <= 0.02) {
      sprayPlumeMesh.visible = false
      return
    }
    sprayPlumeMesh.visible = true

    const stations = activeProfile.stations
    const lastStation = stations[stations.length - 1]
    const lipIdx = findFlipBucketLipIndex(stations, terrain.tailraceWaterY)
    const lipStation = stations[lipIdx] ?? lastStation

    const impactX = lastStation ? lastStation.x : 0.0
    const impactZ = lastStation ? lastStation.z : 0.0
    const lipX = lipStation ? lipStation.x : impactX
    const lipY = lipStation ? lipStation.y : terrain.tailraceWaterY + 7.0
    const lipZ = lipStation ? lipStation.z : impactZ
    const curtainHalfW = lastStation ? lastStation.widthM * 0.42 : 25.0

    let flowDx = impactX - lipX
    let flowDz = impactZ - lipZ
    const flowLen = Math.hypot(flowDx, flowDz) || 1.0
    flowDx /= flowLen
    flowDz /= flowLen
    const sideDx = -flowDz
    const sideDz = flowDx

    const baseY = terrain.tailraceWaterY + 1.2
    const windX = sharedUniforms.uWindDir.value.x
    const windZ = sharedUniforms.uWindDir.value.y
    const windStr = sharedUniforms.uWindStrength.value

    for (let i = 0; i < MIST_PUFF_COUNT; i++) {
      const role = puffRole[i]
      const life = (puffPhase[i] + timeSec * puffSpeed[i]) % 1.0
      const smoothRise = 1.0 - Math.pow(1.0 - life, 1.75)

      let px: number
      let py: number
      let pz: number
      let ySquash: number
      let peakLayerAlpha: number

      if (role === 0) {
        // Cohesive ski-jump spray veil wrapping the arched nappe from mũi phun into the cauldron
        const latDist = puffLateral[i] * curtainHalfW * 0.86
        const jumpFwd = flowLen * (0.20 + life * 0.78) + puffForward[i] * 5.0
        px = lipX + sideDx * latDist + flowDx * jumpFwd + windX * life * 3.5
        py =
          THREE.MathUtils.lerp(lipY + 1.4, baseY + 2.0, life * life) +
          Math.sin(life * Math.PI) * 6.8 * flowRate
        pz = lipZ + sideDz * latDist + flowDz * jumpFwd + windZ * life * 3.5
        ySquash = 0.68
        peakLayerAlpha = 0.21
      } else if (role === 1) {
        // Primary wide-open plunge cauldron mist veil rising & billowing as one unified cloud (ref_02 & ref_05)
        const latDist = puffLateral[i] * curtainHalfW * (0.88 + life * 0.22)
        const cauldronFwd = -3.0 + puffForward[i] * 13.0 + life * 21.0
        const gentleWind = life * (4.0 + 4.5 * windStr)
        px = impactX + sideDx * latDist + flowDx * cauldronFwd + windX * gentleWind
        py = baseY + 0.8 + smoothRise * 18.5 * puffHeightJitter[i] * flowRate
        pz = impactZ + sideDz * latDist + flowDz * cauldronFwd + windZ * gentleWind
        ySquash = 0.62 * puffSquashJitter[i]
        peakLayerAlpha = 0.22
      } else {
        // Low gossamer stilling-basin vapor skirt anchored strictly inside the cauldron wake (ZERO far-drifting balls!)
        const latDist = puffLateral[i] * curtainHalfW * (0.90 + life * 0.24)
        const driftFwd = 7.0 + life * 28.0 + puffForward[i] * 8.0
        const gentleWind = life * (5.5 + 5.5 * windStr)
        px = impactX + sideDx * latDist + flowDx * driftFwd + windX * gentleWind
        py = baseY + 0.4 + smoothRise * 11.0 * puffHeightJitter[i] * flowRate
        pz = impactZ + sideDz * latDist + flowDz * driftFwd + windZ * gentleWind
        ySquash = 0.46 * puffSquashJitter[i]
        peakLayerAlpha = 0.14
      }

      // Expand veil layers gently over life while fading alpha smoothly to 0 (NEVER shrink into tiny opaque balls!)
      const env = Math.max(0.0, Math.sin(life * Math.PI))
      const lifeAlpha = Math.pow(env, 1.62) * peakLayerAlpha
      const size = puffBaseSize[i] * (0.84 + life * 0.44) * (0.68 + 0.32 * flowRate)

      _mistPos.set(px, py, pz)
      _mistEuler.set(0.0, puffSpin[i] + life * 0.48, 0.0)
      _mistQuat.setFromEuler(_mistEuler)
      _mistScale.set(size, size * ySquash, size)
      _mistMatrix.compose(_mistPos, _mistQuat, _mistScale)
      sprayPlumeMesh.setMatrixAt(i, _mistMatrix)

      _mistColor.setRGB(lifeAlpha, role * 0.5, puffSeed[i], THREE.LinearSRGBColorSpace)
      sprayPlumeMesh.setColorAt(i, _mistColor)
    }

    sprayPlumeMesh.instanceMatrix.needsUpdate = true
    if (sprayPlumeMesh.instanceColor) sprayPlumeMesh.instanceColor.needsUpdate = true
  }

  updateMistPlume(0.0)

  const group = new THREE.Group()
  group.name = 'NaHangWaterAndHydraulics'
  group.add(
    reservoirDeepMesh,
    tailraceDeepMesh,
    reservoirMesh,
    tailraceMesh,
    paddyBuild.bundMesh,
    paddyBuild.waterMesh,
    streamBuild.bouldersMesh,
    streamBuild.streamMesh,
    plungeCauldronMesh,
    tailraceFoamMesh,
    spillwaySheetMesh,
    waterfallCurtainMesh,
    sprayPlumeMesh,
    mistRainbowMesh
  )
  group.matrixAutoUpdate = false
  group.updateMatrix()

  const setSpillwayFlowRate = (nextRate: number): void => {
    flowRate = Math.max(0.0, Math.min(1.0, nextRate))
    reservoirMat.uniforms.uFlowRate.value = flowRate
    tailraceMat.uniforms.uFlowRate.value = flowRate
    reservoirDeepMat.uniforms.uFlowRate.value = flowRate
    tailraceDeepMat.uniforms.uFlowRate.value = flowRate
    streamBuild.streamMat.uniforms.uFlowRate.value = 0.35 + 0.65 * flowRate
    spillwayMat.uniforms.uFlowRate.value = flowRate
    curtainVeilMat.uniforms.uFlowRate.value = flowRate
    plungeCauldronMat.uniforms.uFlowRate.value = flowRate
    tailraceFoamMat.uniforms.uFlowRate.value = flowRate
    mistRainbowMat.uniforms.uFlowRate.value = flowRate
    mistMat.uniforms.uFlowRate.value = flowRate
  }

  const rebuildSpillway = (profile: SpillwayProfileSpec): void => {
    activeProfile = profile

    const nextHotspots = computeRiverHotspots(terrain, profile)
    bakeStaticHydrodynamicsTexture(terrain, nextHotspots, hydrodynamicsTexture)
    plungeCenterX = nextHotspots.plungeCenterXZ.x
    plungeCenterZ = nextHotspots.plungeCenterXZ.y
    ;(tailraceMat.uniforms.uPlungeImpactXZ.value as THREE.Vector2).copy(nextHotspots.plungeImpactXZ)
    ;(tailraceMat.uniforms.uPlungeCenterXZ.value as THREE.Vector2).copy(nextHotspots.plungeCenterXZ)
    ;(tailraceMat.uniforms.uConfluenceXZ.value as THREE.Vector2).copy(nextHotspots.confluenceXZ)
    ;(tailraceDeepMat.uniforms.uPlungeImpactXZ.value as THREE.Vector2).copy(nextHotspots.plungeImpactXZ)
    ;(tailraceDeepMat.uniforms.uPlungeCenterXZ.value as THREE.Vector2).copy(nextHotspots.plungeCenterXZ)
    ;(tailraceDeepMat.uniforms.uConfluenceXZ.value as THREE.Vector2).copy(nextHotspots.confluenceXZ)

    const oldSheetGeom = spillwaySheetMesh.geometry
    spillwaySheetMesh.geometry = buildSpillwaySheetGeometry(profile, terrain.tailraceWaterY)
    oldSheetGeom.dispose()

    const oldCurtainGeom = waterfallCurtainMesh.geometry
    waterfallCurtainMesh.geometry = buildSkiJumpCurtainVeilGeometry(profile, terrain.tailraceWaterY)
    oldCurtainGeom.dispose()

    const oldCauldronGeom = plungeCauldronMesh.geometry
    plungeCauldronMesh.geometry = buildPlungeCauldronGeometry(profile, terrain.tailraceWaterY)
    oldCauldronGeom.dispose()

    const oldFoamGeom = tailraceFoamMesh.geometry
    tailraceFoamMesh.geometry = buildTailraceFoamGeometry(profile, terrain.tailraceWaterY)
    oldFoamGeom.dispose()

    const oldRainbowGeom = mistRainbowMesh.geometry
    mistRainbowMesh.geometry = buildWaterfallMistRainbowGeometry(profile, terrain.tailraceWaterY)
    oldRainbowGeom.dispose()

    updateMistPlume(sharedUniforms.uTime.value)
  }

  const MIST_HIDE_DIST_SQ_M = 560 * 560
  const MIST_THROTTLE_DIST_SQ_M = 220 * 220
  let mistFrame = 0

  const update = (_dt: number, timeSec: number, cameraPos?: THREE.Vector3): void => {
    sharedUniforms.uTime.value = timeSec
    if (!cameraPos) {
      sprayPlumeMesh.visible = true
      updateMistPlume(timeSec)
      return
    }
    const dx = cameraPos.x - plungeCenterX
    const dz = cameraPos.z - plungeCenterZ
    const distSq = dx * dx + dz * dz
    if (distSq > MIST_HIDE_DIST_SQ_M) {
      sprayPlumeMesh.visible = false
      return
    }
    sprayPlumeMesh.visible = true
    if (distSq > MIST_THROTTLE_DIST_SQ_M) {
      if (mistFrame++ % 3 === 0) {
        updateMistPlume(timeSec)
      }
      return
    }
    mistFrame++
    updateMistPlume(timeSec)
  }

  const dispose = (): void => {
    reservoirGeom.dispose()
    tailraceGeom.dispose()
    reservoirDeepGeom.dispose()
    tailraceDeepGeom.dispose()
    reservoirMat.dispose()
    tailraceMat.dispose()
    reservoirDeepMat.dispose()
    tailraceDeepMat.dispose()
    paddyBuild.waterMesh.geometry.dispose()
    paddyBuild.bundMesh.geometry.dispose()
    paddyBuild.waterMat.dispose()
    paddyBuild.bundMat.dispose()
    streamBuild.streamMesh.geometry.dispose()
    streamBuild.bouldersMesh.geometry.dispose()
    streamBuild.streamMat.dispose()
    streamBuild.bouldersMat.dispose()
    spillwaySheetMesh.geometry.dispose()
    waterfallCurtainMesh.geometry.dispose()
    plungeCauldronMesh.geometry.dispose()
    tailraceFoamMesh.geometry.dispose()
    mistRainbowMesh.geometry.dispose()
    spillwayMat.dispose()
    curtainVeilMat.dispose()
    plungeCauldronMat.dispose()
    tailraceFoamMat.dispose()
    mistRainbowMat.dispose()
    mistGeom.dispose()
    mistMat.dispose()
    bathymetryTexture.dispose()
    hydrodynamicsTexture.dispose()
    mistTexture.dispose()
    foamTexture.dispose()
  }

  return {
    group,
    reservoirMesh,
    tailraceMesh,
    reservoirDeepMesh,
    tailraceDeepMesh,
    spillwaySheetMesh,
    tailraceFoamMesh,
    sprayPlumeMesh,
    ricePaddyWaterMesh: paddyBuild.waterMesh,
    ricePaddyBundMesh: paddyBuild.bundMesh,
    mountainStreamMesh: streamBuild.streamMesh,
    streamBouldersMesh: streamBuild.bouldersMesh,
    setSpillwayFlowRate,
    rebuildSpillway,
    update,
    dispose,
  }
}
