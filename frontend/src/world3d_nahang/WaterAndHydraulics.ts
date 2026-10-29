import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from './contracts'
import {
  bindSharedGhibliUniforms,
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
  readonly spillwaySheetMesh: THREE.Mesh
  readonly tailraceFoamMesh: THREE.Mesh
  readonly sprayPlumeMesh: THREE.InstancedMesh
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
      vx /= vLen
      vz /= vLen

      const k4 = k * 4
      data[k4] = clampByte(((resDepth[k] - BATHY_DEPTH_MIN_M) / BATHY_DEPTH_SPAN_M) * 255.0)
      data[k4 + 1] = clampByte(((tailDepth[k] - BATHY_DEPTH_MIN_M) / BATHY_DEPTH_SPAN_M) * 255.0)
      data[k4 + 2] = clampByte((vx * 0.5 + 0.5) * 255.0)
      data[k4 + 3] = clampByte((vz * 0.5 + 0.5) * 255.0)
    }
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

/**
 * Builds a contoured water surface mesh clipped to either the upper Reservoir mask
 * (`isReservoir = true`) or the lower Plunge-Pool / Tailrace / River mask (`isReservoir = false`),
 * tucking generously under banks so the `512×512` `uBathymetryMap` per-pixel depth curve defines
 * 100% silky-smooth organic shorelines!
 */
function buildContouredWaterGeometry(
  terrain: NaHangTerrainAccess,
  isReservoir: boolean,
  skirtHalfExtentM: number
): THREE.BufferGeometry {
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

      const insideCore = Math.abs(x) <= halfW && Math.abs(z) <= halfD
      let groundY: number
      if (insideCore) {
        groundY = terrain.getTerrainHeight(x, z)
      } else if (terrain.getSkirtTerrainHeight) {
        groundY = terrain.getSkirtTerrainHeight(x, z)
      } else {
        const cx = Math.max(-halfW, Math.min(halfW, x))
        const cz = Math.max(-halfD, Math.min(halfD, z))
        groundY = terrain.getTerrainHeight(cx, cz)
      }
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

      indices.push(a, d, b, b, d, e)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setAttribute('aWaterMeta', new THREE.BufferAttribute(waterMeta, 3))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  geom.computeBoundingBox()
  geom.computeBoundingSphere()

  return geom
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
 * Studio Ghibli / Kazuo Oga Beer-Lambert Water ShaderMaterial:
 *  - Per-pixel `512×512` `uBathymetryMap` eliminating 100% of shoreline triangle sawtooths
 *  - Luminous shallow mint-jade (`#64e8cc`) -> vibrant Ghibli turquoise-emerald (`#19b3aa`) -> deep jewel cobalt-emerald (`#0d5675`)
 *  - Magical glowing Ghibli spirit-river at night (`diurnalRadiance >= 0.68` + luminous cyan-aqua current threads & moonlit shimmer)
 *  - `4.2×–5.0×` fast surging Sông Gâm river currents + dual-phase flow-map advection + swirling confluence/bridge eddies
 *  - 2–3 rhythmic concentric cream-white shoreline lap-foam rings + discrete 4-point diamond/star sun-glint sparkles
 */
function createBeerLambertWaterMaterial(
  sharedUniforms: GhibliShaderUniforms,
  bathymetryTexture: THREE.DataTexture,
  foamTexture: THREE.Texture,
  terrain: NaHangTerrainAccess,
  hotspots: RiverHotspotAnchors,
  skirtHalfExtentM: number,
  isTailrace: boolean
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uBathymetryMap: { value: bathymetryTexture },
    uFoamMap: { value: foamTexture },
    uWorldSize: { value: new THREE.Vector2(terrain.worldWidthM, terrain.worldDepthM) },
    uHalfWorldSize: {
      value: new THREE.Vector2(terrain.worldWidthM * 0.5, terrain.worldDepthM * 0.5),
    },
    uIsTailrace: { value: isTailrace ? 1.0 : 0.0 },
    uColShallowJade: { value: new THREE.Color('#64e8cc') },
    uColMidTurquoise: { value: new THREE.Color('#17ada4') },
    uColDeepEmerald: { value: new THREE.Color('#0b4c6b') },
    uColFoamCream: { value: new THREE.Color(KAZUO_OGA_PALETTE.foamCream) },
    uSkirtHalfExtent: { value: skirtHalfExtentM },
    uFlowRate: { value: 0.85 },
    uPlungeImpactXZ: { value: hotspots.plungeImpactXZ.clone() },
    uPlungeCenterXZ: { value: hotspots.plungeCenterXZ.clone() },
    uConfluenceXZ: { value: hotspots.confluenceXZ.clone() },
    uPowerhouseDraftXZ: { value: hotspots.powerhouseDraftXZ.clone() },
    uBridgeXZ: { value: hotspots.bridgeXZ.clone() },
    uNoiseLut: sharedUniforms.uNoiseLut,
    uQualityLevel: sharedUniforms.uQualityLevel,
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: isTailrace ? 'NaHangTailraceBeerLambertWater' : 'NaHangReservoirBeerLambertWater',
    uniforms,
    fog: false,
    transparent: true,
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
                     cos(pos.z * 0.051 - uTime * 1.18 * freqScale) * 0.075;
        pos.y += wave * deepMask * (0.42 + 0.58 * uWindStrength);

        vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPosition.xyz;
        vWaterMeta = aWaterMeta;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWaterMeta;

      uniform sampler2D uBathymetryMap;
      uniform sampler2D uFoamMap;
      uniform vec2 uWorldSize;
      uniform vec2 uHalfWorldSize;
      uniform float uIsTailrace;
      uniform vec3 uColShallowJade;
      uniform vec3 uColMidTurquoise;
      uniform vec3 uColDeepEmerald;
      uniform vec3 uColFoamCream;
      uniform float uSkirtHalfExtent;
      uniform float uFlowRate;
      uniform vec2 uPlungeImpactXZ;
      uniform vec2 uPlungeCenterXZ;
      uniform vec2 uConfluenceXZ;
      uniform vec2 uPowerhouseDraftXZ;
      uniform vec2 uBridgeXZ;

      ${GHIBLI_COMMON_GLSL}

      // Periodic LUT-backed cellular Voronoi ripple highlight for painterly Studio Ghibli water facets
      float ghibliVoronoiRipple(vec2 p, float animRate) {
        vec2 drift = vec2(uTime * animRate * 0.035, -uTime * animRate * 0.027);
        float a = texture2D(uNoiseLut, p * 0.03125 + drift).a;
        float b = texture2D(uNoiseLut, (p * 1.37 + vec2(7.1, 3.3)) * 0.03125 - drift * 0.85).a;
        return min(a, b) * 1.15;
      }

      // Discrete 4-point diamond/star Studio Ghibli anime water sun-glint sparkles
      float ghibliDiamondSparkleLayer(vec2 worldXZ, float cellSize, float timeSec, float seedOffset) {
        vec2 p = worldXZ / cellSize + vec2(seedOffset * 13.7, seedOffset * 7.3);
        vec2 ip = floor(p);
        vec2 fp = fract(p);
        float h1 = ghibliHash21(ip + vec2(3.1, 8.7));
        float h2 = ghibliHash21(ip + vec2(21.4, 15.9));
        float hPhase = ghibliHash21(ip + vec2(43.2, 11.5));
        // Selective 14% active cells so sparkles read as distinct anime star-diamonds
        float activeCell = step(0.86, h1);
        vec2 center = vec2(0.28, 0.28) + 0.44 * vec2(h2, fract(h1 * 7.13));
        vec2 d = fp - center;
        float ang = (h2 - 0.5) * 0.38;
        float ca = cos(ang);
        float sa = sin(ang);
        vec2 rd = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);

        float twinkle = pow(0.5 + 0.5 * sin(timeSec * (2.4 + 2.1 * h2) + hPhase * 6.28318), 8.0);
        float starRays =
          exp(-abs(rd.x) * 26.0 - abs(rd.y) * 5.2) +
          exp(-abs(rd.y) * 26.0 - abs(rd.x) * 5.2);
        float coreDot = exp(-length(rd) * 18.0) * 1.25;
        return activeCell * twinkle * clamp(starRays * 0.90 + coreDot, 0.0, 2.2);
      }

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

      void main() {
        // 1. Sample per-pixel 512x512 Bathymetry & Shoreline-Parallel Flow LUT inside core ROI
        vec2 edgeSlack = uHalfWorldSize - abs(vWorldPos.xz);
        float coreBlend = smoothstep(-2.0, 22.0, min(edgeSlack.x, edgeSlack.y));

        vec2 lutUv = clamp((vWorldPos.xz + uHalfWorldSize) / uWorldSize, 0.0009, 0.9991);
        vec4 lutSample = texture2D(uBathymetryMap, lutUv);
        float lutSignedDepth = (mix(lutSample.r, lutSample.g, uIsTailrace) * ${BATHY_DEPTH_SPAN_M.toFixed(1)}) + (${BATHY_DEPTH_MIN_M.toFixed(1)});

        vec2 fC = lutSample.ba * 2.0 - 1.0;
        vec2 lutFlow = fC;
        if (uQualityLevel >= 0.5) {
          // Smooth 5-tap filter on LUT flow vector for silky-smooth shoreline-parallel advection
          vec2 texelStep = 2.5 / vec2(${BATHYMETRY_LUT_RES}.0);
          vec2 fL = texture2D(uBathymetryMap, clamp(lutUv - vec2(texelStep.x, 0.0), 0.0009, 0.9991)).ba * 2.0 - 1.0;
          vec2 fR = texture2D(uBathymetryMap, clamp(lutUv + vec2(texelStep.x, 0.0), 0.0009, 0.9991)).ba * 2.0 - 1.0;
          vec2 fD = texture2D(uBathymetryMap, clamp(lutUv - vec2(0.0, texelStep.y), 0.0009, 0.9991)).ba * 2.0 - 1.0;
          vec2 fU = texture2D(uBathymetryMap, clamp(lutUv + vec2(0.0, texelStep.y), 0.0009, 0.9991)).ba * 2.0 - 1.0;
          lutFlow = (fC * 2.0 + fL + fR + fD + fU) / 6.0;
        }
        float lutFlowLen = length(lutFlow);
        vec2 analyticDir = evalSmoothAnalyticalFlowDir(vWorldPos.xz, uIsTailrace);
        vec2 safeLutFlow = lutFlowLen > 0.05 ? (lutFlow / lutFlowLen) : analyticDir;

        float signedDepth = mix(vWaterMeta.x, lutSignedDepth, coreBlend);
        if (signedDepth <= 0.002) discard;

        float depth = max(0.0, signedDepth);
        vec2 flowDir = normalize(mix(analyticDir, safeLutFlow, coreBlend));
        vec2 smoothBasisF = analyticDir;
        vec2 smoothBasisP = vec2(-smoothBasisF.y, smoothBasisF.x);

        // 2. Spatial Speed: calm 0.45x ripples on upper reservoir (y > 70m), surging 4.2x-5.0x flow on lower river (y < 60m)!
        float lowerRiverMask = 1.0 - smoothstep(58.0, 72.0, vWorldPos.y);
        float channelDepthFactor = smoothstep(0.12, 1.45, depth);

        // Energetic downstream river hotspots (Plunge-Pool Outlet, Powerhouse Tailrace, Confluence, Cầu Sông Gâm Bridge)
        float dPlungeOut = min(
          length(vWorldPos.xz - uPlungeImpactXZ),
          length(vWorldPos.xz - uPlungeCenterXZ) * 0.85
        );
        float plungeZone = (1.0 - smoothstep(18.0, 96.0, dPlungeOut)) * lowerRiverMask * (0.35 + 0.65 * uFlowRate);

        vec2 relPh = vWorldPos.xz - uPowerhouseDraftXZ;
        float phAlong = dot(relPh, vec2(-0.56, 0.83));
        float phAcross = abs(dot(relPh, vec2(0.83, 0.56)));
        float powerhouseJetZone =
          smoothstep(-10.0, 18.0, phAlong) *
          (1.0 - smoothstep(85.0, 195.0, phAlong)) *
          (1.0 - smoothstep(10.0, 26.0, phAcross)) *
          lowerRiverMask;

        float dConfluence = length(vWorldPos.xz - uConfluenceXZ);
        float confluenceZone = (1.0 - smoothstep(16.0, 88.0, dConfluence)) * lowerRiverMask;

        float dBridge = length(vWorldPos.xz - uBridgeXZ);
        float bridgeZone = (1.0 - smoothstep(14.0, 88.0, dBridge)) * lowerRiverMask;

        float rapidHotspot = clamp(
          plungeZone * 0.92 + powerhouseJetZone * 0.90 + confluenceZone * 0.78 + bridgeZone * 0.72,
          0.0,
          1.25
        );

        // Uniform per-mesh advection velocity (NEVER multiply uTime by spatially-varying scalars to prevent UV shear!)
        float uniformFlowSpeed = mix(0.46, 4.45, uIsTailrace);
        float flowEnergyMask = mix(0.45, 1.0, channelDepthFactor) * (0.82 + 0.28 * clamp(rapidHotspot, 0.0, 1.25));

        // 3. Glitch-Free Valve Dual-Phase Flow Advection + Continuous C^infinity Aperiodic Drift:
        //    - Centered (phase - 0.5) offsets minimize spatial stretch at peak opacity
        //    - Exact cosine envelope w0 = 0.5 - 0.5*cos(2*pi*phase0) guarantees weight = 0.0 at EVERY fract() wrap!
        //    - Long 9.1s / 14.7s crossfade + continuous constant-vector drift ensures ZERO repeating loop!
        float cycleRate = mix(0.068, 0.110, uIsTailrace);
        float phase0 = fract(uTime * cycleRate);
        float phase1 = fract(uTime * cycleRate + 0.5);
        // w0 == 0.0 when phase0 wraps (0.0), w0 == 1.0 when phase1 wraps (phase0 == 0.5) -> mix(sample1, sample0, w0)
        float w0 = 0.5 - 0.5 * cos(phase0 * 6.2831853);
        float advectSpan = uniformFlowSpeed * mix(5.2, 8.6, uIsTailrace);

        vec2 constDriftDir = normalize(mix(vec2(-0.62, 0.44), vec2(-0.58, 0.81), uIsTailrace));
        vec2 contDriftXZ = constDriftDir * (uTime * mix(0.18, 1.65, uIsTailrace));

        vec2 advXZ0 = vWorldPos.xz - flowDir * ((phase0 - 0.5) * advectSpan) - contDriftXZ;
        vec2 advXZ1 = vWorldPos.xz - flowDir * ((phase1 - 0.5) * advectSpan) - contDriftXZ + vec2(37.3, 19.7);

        float rA0 = ghibliFbm2D(advXZ0 * 0.082 - uWindDir * (uTime * 0.11));
        float rA1 = ghibliFbm2D(advXZ1 * 0.082 - uWindDir * (uTime * 0.11));
        float rA = mix(rA1, rA0, w0);

        vec2 rotB0 = mat2(0.80, -0.60, 0.60, 0.80) * (advXZ0 * 0.132);
        vec2 rotB1 = mat2(0.80, -0.60, 0.60, 0.80) * (advXZ1 * 0.132);
        float rB = mix(ghibliFbm2D(rotB1), ghibliFbm2D(rotB0), w0);

        float vor0 = ghibliVoronoiRipple(advXZ0 * 0.105, 1.15 + lowerRiverMask * 0.95);
        float vor1 = ghibliVoronoiRipple(advXZ1 * 0.105, 1.15 + lowerRiverMask * 0.95);
        float vor = mix(vor1, vor0, w0);

        // Hand-painted Studio Ghibli directional current ribbons & soft swirling eddies
        // Projected onto C^infinity smoothBasis with strictly constant temporal scroll rates (incommensurate octaves -> never repeats!)
        vec2 streamUv0 = vec2(dot(advXZ0, smoothBasisP) * 0.045, dot(advXZ0, smoothBasisF) * 0.016);
        vec2 streamUv1 = vec2(dot(advXZ1, smoothBasisP) * 0.045 + 0.37, dot(advXZ1, smoothBasisF) * 0.016 + 0.53);
        float paintedStreak0 = texture2D(uFoamMap, streamUv0).a;
        float paintedStreak1 = texture2D(uFoamMap, streamUv1).a;
        float paintedCurrent = mix(paintedStreak1, paintedStreak0, w0);

        // Fast continuous C^infinity scrolling current filaments (incommensurate rates 1.14 & 1.51 -> smooth eternal flow!)
        float smoothAlong = dot(vWorldPos.xz, smoothBasisF);
        float smoothAcross = dot(vWorldPos.xz, smoothBasisP);
        float scrollRateA = mix(0.11, 1.14, uIsTailrace);
        float scrollRateB = mix(0.15, 1.51, uIsTailrace);
        float fbmWarp = (rA - 0.5) * 2.4 + sin(smoothAlong * 0.028 - uTime * 1.65) * 0.48;
        float fastBrushA = texture2D(
          uFoamMap,
          vec2(smoothAcross * 0.034 + fbmWarp * 0.10, smoothAlong * 0.013 - uTime * scrollRateA)
        ).a;
        float fastBrushB = texture2D(
          uFoamMap,
          vec2(smoothAcross * 0.054 - fbmWarp * 0.08 + 0.41, smoothAlong * 0.019 - uTime * scrollRateB)
        ).a;

        float rawRibbon = (paintedCurrent * 0.38 + fastBrushA * 0.44 + fastBrushB * 0.36) * (0.48 + 0.62 * rB);
        float currentRibbon = smoothstep(0.24, 0.78, rawRibbon) *
                              lowerRiverMask *
                              flowEnergyMask *
                              smoothstep(0.28, 1.55, depth);

        // Soft domain-curled Studio Ghibli swirling wakes in shear, confluence, tailrace & bridge zones
        float swirlRate = mix(0.09, 0.89, uIsTailrace);
        vec2 swirlUv0 = vec2(
          smoothAcross * 0.042 + sin(smoothAlong * 0.045 - uTime * 2.15) * 0.13,
          smoothAlong * 0.024 - uTime * swirlRate + cos(smoothAcross * 0.055) * 0.12
        );
        float eddyPlume = texture2D(uFoamMap, swirlUv0).a * smoothstep(0.44, 0.78, rA * 0.6 + rB * 0.5);
        float eddyMask = eddyPlume * lowerRiverMask * smoothstep(0.35, 1.6, depth) *
                         (0.22 + 0.78 * clamp(rapidHotspot, 0.0, 1.0));

        // Analytical surface normal perturbation (matched w0 crossfade weight -> zero normal snap!)
        vec3 normalW;
        if (uQualityLevel < 0.5) {
          normalW = normalize(vec3((rA - 0.5) * 0.12, 1.0, (rB - 0.5) * 0.12));
        } else {
          float eps = 0.45;
          float rAx = mix(
            ghibliFbm2D((advXZ1 + vec2(eps, 0.0)) * 0.082 - uWindDir * (uTime * 0.11)),
            ghibliFbm2D((advXZ0 + vec2(eps, 0.0)) * 0.082 - uWindDir * (uTime * 0.11)),
            w0
          );
          float rAz = mix(
            ghibliFbm2D((advXZ1 + vec2(0.0, eps)) * 0.082 - uWindDir * (uTime * 0.11)),
            ghibliFbm2D((advXZ0 + vec2(0.0, eps)) * 0.082 - uWindDir * (uTime * 0.11)),
            w0
          );
          float waveAmp = (0.046 + 0.054 * uWindStrength) * (0.72 + 0.48 * lowerRiverMask + 0.30 * rapidHotspot);
          normalW = normalize(vec3((rA - rAx) * waveAmp * 9.0, 1.0, (rA - rAz) * waveAmp * 9.0));
        }

        // 4. Richer 3-Zone Studio Ghibli Crystal-Jade -> Turquoise-Emerald -> Deep Cobalt-Emerald Absorption
        float shallowMix = exp(-depth * 0.88);
        float deepMix = 1.0 - exp(-max(0.0, depth - 1.05) * 0.36);
        vec3 dayWaterBody = mix(uColMidTurquoise, uColShallowJade, shallowMix);
        dayWaterBody = mix(dayWaterBody, uColDeepEmerald, deepMix * 0.90);

        // Magical Glowing Studio Ghibli Spirit-River & Reservoir at Night (calibrated in linear space!)
        // Preserves rich velvet cobalt-emerald depths while shallow shoals & spirit-currents glow luminous jade-aqua!
        float diurnalRadiance = mix(0.68, 1.0, smoothstep(0.0, 0.85, uDayFactor));
        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        vec3 nightSpiritShallow = vec3(0.11, 0.56, 0.53);
        vec3 nightSpiritMid = vec3(0.036, 0.28, 0.32);
        vec3 nightSpiritDeep = vec3(0.015, 0.125, 0.195);
        vec3 nightWaterBody = mix(nightSpiritMid, nightSpiritShallow, exp(-depth * 0.65));
        nightWaterBody = mix(nightWaterBody, nightSpiritDeep, deepMix * 0.82);

        vec3 waterBodyCol = mix(
          dayWaterBody * diurnalRadiance,
          nightWaterBody * diurnalRadiance,
          nightGlow * 0.88
        );

        // Sunlit shallow caustic facets by day + bioluminescent aqua wave-facets & spirit-threads at night
        float vorFacet = smoothstep(0.58, 0.86, vor);
        float shallowFacet = vorFacet * exp(-depth * 0.55);
        waterBodyCol += uColShallowJade * shallowFacet * (0.22 * uDayFactor);
        waterBodyCol += vec3(0.18, 0.78, 0.74) * nightGlow *
                        (shallowFacet * 0.28 + currentRibbon * 0.52 + eddyMask * 0.42 + vorFacet * 0.08);

        // Subtle luminous aqua-mint current ribbons in daylight/sunset river
        vec3 aquaStreamTint = mix(uColShallowJade, vec3(0.74, 0.97, 0.92), 0.36) * diurnalRadiance;
        waterBodyCol = mix(
          waterBodyCol,
          aquaStreamTint,
          clamp((currentRibbon * 0.48 + eddyMask * 0.36) * uDayFactor, 0.0, 0.52)
        );

        // 5. Crisp Cerulean Sky & Painterly Cumulus Cloud Reflections
        vec3 viewToCam = normalize(cameraPosition - vWorldPos);
        float ndv = max(dot(normalW, viewToCam), 0.0);
        float fresnel = 0.026 + (1.0 - 0.026) * pow(1.0 - ndv, 4.8);
        vec3 reflDir = reflect(-viewToCam, normalW);
        vec3 skyReflCol = mix(
          uSkyHorizonColor,
          uSkyZenithColor,
          clamp(0.32 + max(reflDir.y, 0.0) * 0.62, 0.0, 1.0)
        );

        // Soft reflected Ghibli cumulus cloud billows across calm reservoir & river pools
        vec2 cloudProjUv = (vWorldPos.xz + normalW.xz * 24.0) * 0.0024 - uWindDir * (uTime * 0.012);
        float cloudBillow = smoothstep(0.52, 0.77, ghibliFbm2D(cloudProjUv * 2.2));
        vec3 cloudReflTint = mix(
          uSkyHorizonColor * 1.15,
          mix(vec3(1.0, 0.98, 0.94), uSunColor, 0.28),
          uDayFactor
        );
        skyReflCol = mix(skyReflCol, cloudReflTint, cloudBillow * (0.42 - 0.22 * lowerRiverMask));

        vec3 tintedRefl = mix(waterBodyCol * 1.10, skyReflCol, 0.68 - 0.34 * nightGlow);
        vec3 litWater = mix(waterBodyCol, tintedRefl, clamp(fresnel * (0.50 - 0.20 * nightGlow), 0.03, 0.44));

        // 6. Warm Solar Specular Shimmer + Selective Twinkling Ghibli Diamond Sparkles + Moonlit Shimmer
        vec3 sunDir = normalize(uSunDirection);
        vec3 halfVec = normalize(sunDir + viewToCam);
        float ndh = max(dot(normalW, halfVec), 0.0);
        float sunGlint = pow(ndh, 165.0) * 1.35 + pow(ndh, 26.0) * 0.16;
        litWater += uSunColor * sunGlint * (0.10 + 0.90 * uDayFactor);

        // Moonlit cyan-silver shimmer path at night
        float moonShimmer = (pow(ndh, 85.0) * 0.85 + pow(ndh, 18.0) * 0.12 * vorFacet) * nightGlow;
        litWater += vec3(0.38, 0.84, 0.92) * moonShimmer;

        // Selective discrete anime diamond/star sparkles focused cleanly along the sun/moon reflection path
        float camDist = length(cameraPosition - vWorldPos);
        float sparkleRangeFade =
          uQualityLevel < 1.5
            ? (1.0 - smoothstep(95.0, 220.0, camDist))
            : (1.0 - smoothstep(380.0, 1150.0, camDist));
        float sparkleDistFade = sparkleRangeFade * smoothstep(0.35, 1.2, depth);
        if (uQualityLevel >= 0.5 && sparkleDistFade > 0.005) {
          float sunCorridor = pow(ndh, 20.0) * 1.15 + pow(ndh, 7.5) * vorFacet * 0.18;
          float sparkles =
            ghibliDiamondSparkleLayer(vWorldPos.xz + normalW.xz * 2.0, 5.2, uTime, 1.0) +
            ghibliDiamondSparkleLayer(vWorldPos.xz - normalW.xz * 1.6, 8.8, uTime * 0.86, 2.7) * 0.9;
          vec3 sparkleTint = mix(vec3(0.55, 0.94, 0.98), mix(vec3(1.0, 0.99, 0.93), uSunColor, 0.35), uDayFactor);
          litWater += sparkleTint * sparkles * sunCorridor * sparkleDistFade * (0.42 + 0.92 * uDayFactor);
        }

        // 7. Rhythmic Multi-Ring Shoreline Lap Foam (2-3 delicate cream-white lines) + Painterly Whitewater Ribbons
        float shoreZone = (1.0 - smoothstep(0.05, 1.42, depth)) * smoothstep(0.0, 0.04, depth);
        float brushGrain = ghibliBrushGrain(vWorldPos.xz * 0.24 + flowDir * (uTime * 0.22));
        float ringWave = sin(depth * 13.5 + uTime * 2.35 + (rA - 0.5) * 1.85 + (brushGrain - 0.5) * 1.20);
        float lapRings = smoothstep(0.42, 0.88, ringWave) * shoreZone * (0.55 + 0.45 * brushGrain);
        float shoreLip = (1.0 - smoothstep(0.02, 0.20, depth)) * smoothstep(0.32, 0.78, rB * 0.65 + brushGrain * 0.45);

        // Soft hand-painted Ghibli river whitewater streaks (strongest in plunge outlet, powerhouse tailrace, confluence & bridge!)
        float riverWhitewater =
          ( smoothstep(0.32, 0.76, currentRibbon) * (0.14 + 0.62 * clamp(rapidHotspot, 0.0, 1.15))
          + smoothstep(0.24, 0.68, eddyMask) * 0.48
          ) * lowerRiverMask * smoothstep(0.40, 1.65, depth);

        float whitecaps = smoothstep(0.71, 0.89, (rA + rB) * 0.5) * smoothstep(0.52, 0.95, uWindStrength) * 0.32;
        float foamMask = clamp(lapRings * 0.72 + shoreLip * 0.64 + riverWhitewater + whitecaps, 0.0, 0.92);

        vec3 foamRadiance = mix(
          vec3(0.26, 0.74, 0.78),
          uColFoamCream * (0.38 + 0.65 * uDayFactor + uSkyHorizonColor * 0.16),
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

        // Silky-smooth shoreline feather right at signedDepth -> 0m
        float alpha = clamp(smoothstep(0.002, 0.24, depth) + foamMask * 0.58, 0.0, 0.98);

        gl_FragColor = vec4(litWater, alpha);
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
    ridgeH: bayCrown * 0.34 + pierRooster * 0.42,
    jetCore: bayCrown * (1.0 - pierRooster * 0.75),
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

    const chuteRidgeEnvelope = smoothstepScalar(0.06, 0.22, t) * (1.0 - jetPhase * 0.30)

    for (let i = 0; i < cols; i++) {
      const u = i / segsAcross
      const s = u * 2.0 - 1.0
      const { ridgeH, jetCore } = evalFourBayJetCrossSection(u)

      const channelDish = (1.0 - jetPhase) * (s * s * 0.32) - jetPhase * (s * s * 0.55)
      const jetBillow = skiJumpCrown * (0.48 + 0.52 * jetCore) * (1.0 - s * s * 0.38)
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
      flowAttrs[i4 + 1] = speedFactor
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

  // Center cauldron slightly downstream (+8m) of jet entry so boiling foam & shockwaves extend well ahead of mist
  const cx = last.x + fx * 8.0
  const cz = last.z + fz * 8.0
  const halfWidth = Math.max(30.0, last.widthM * 0.54)
  const halfLength = 31.0 // ~62m along-stream feathered cauldron & shockwave ellipse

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
  const baseW = (profile.tailraceFoamWidthM ?? 36.0) * 1.28

  const segsAlong = 64
  const segsAcross = 16
  const cols = segsAcross + 1
  const rows = segsAlong + 1
  const vertCount = cols * rows

  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const decayAttr = new Float32Array(vertCount)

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
    const widthEnv = baseW * (0.86 + Math.sin(Math.min(1.0, t * 1.35) * Math.PI * 0.65) * 0.48)
    const foamStrength = Math.sin(Math.min(1.0, t * 5.2) * Math.PI * 0.5) * Math.pow(1.0 - t, 0.92)

    for (let i = 0; i < cols; i++) {
      const u = i / segsAcross
      const s = u * 2.0 - 1.0
      const idx = j * cols + i
      positions[idx * 3] = pt.x + side.x * (s * widthEnv * 0.5)
      positions[idx * 3 + 1] = tailraceWaterY + 0.06
      positions[idx * 3 + 2] = pt.z + side.z * (s * widthEnv * 0.5)

      uvs[idx * 2] = u
      uvs[idx * 2 + 1] = arcV
      decayAttr[idx] = foamStrength * Math.sin(u * Math.PI)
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
  geom.setAttribute('aFoamDecay', new THREE.BufferAttribute(decayAttr, 1))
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
    uColJade: { value: new THREE.Color('#42dfd0') },
    uColEmerald: { value: new THREE.Color('#0f7682') },
    uColFoam: { value: new THREE.Color(KAZUO_OGA_PALETTE.foamCream) },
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
        // High-speed 4.5x chute turbulence & ski-jump spray billow flutter
        float flutter =
          sin(uv.y * 12.0 - uTime * 22.0 + uv.x * 18.0) * 0.075 * aeration +
          cos(uv.y * 7.5 - uTime * 16.5 - uv.x * 12.0) * 0.14 * jetPhase;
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
      uniform vec3 uColJade;
      uniform vec3 uColEmerald;
      uniform vec3 uColFoam;

      ${GHIBLI_COMMON_GLSL}

      void main() {
        if (uFlowRate <= 0.01) discard;

        float aeration = clamp(vFlowAttr.x, 0.0, 1.0);
        float jetPhase = clamp(vFlowAttr.z, 0.0, 1.0);
        float bayJetCore = clamp(vFlowAttr.w, 0.0, 1.0);

        // Constant temporal scroll velocity (prevents long-session UV shear along chute acceleration gradient!)
        const float scrollSpeed = 5.65;
        vec2 uvFast = vec2(vUv.x * 2.4, vUv.y * 1.15 - uTime * scrollSpeed);
        vec2 uvMed = vec2(vUv.x * 3.8 + 0.37, vUv.y * 0.82 - uTime * (scrollSpeed * 0.73));

        float streakA = texture2D(uFoamMap, uvFast).a;
        float streakB = texture2D(uFoamMap, uvMed).a;
        float fineStriation = ghibliFbm2D(vec2(vUv.x * 26.0, vUv.y * 4.8 - uTime * (scrollSpeed * 1.35)));

        // 3 concrete pier rooster-tail wakes at u = 0.24, 0.50, 0.76 + side training wall spray
        float pierWake =
          exp(-pow((vUv.x - 0.24) / 0.036, 2.0)) +
          exp(-pow((vUv.x - 0.50) / 0.036, 2.0)) +
          exp(-pow((vUv.x - 0.76) / 0.036, 2.0));
        pierWake = clamp(pierWake, 0.0, 1.0) * (1.0 - jetPhase * 0.45);

        // Preserve luminous aqua-turquoise high-velocity water core inside the 4 gate jets on the chute,
        // building into frothy aerated ski-jump cascade whitewater at the flip-bucket!
        float streakPattern = streakA * 0.58 + streakB * 0.48 + (fineStriation - 0.42) * 0.38;
        float coreWindow = bayJetCore * (1.0 - jetPhase * 0.62) * 0.36;
        float whitewater = clamp(
          aeration * 0.34 - coreWindow +
          streakPattern * (0.48 + 0.52 * aeration) +
          pierWake * 0.52 +
          jetPhase * 0.36 * (0.45 + 0.55 * fineStriation),
          0.0,
          1.0
        );

        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        float diurnal = mix(0.68, 1.0, smoothstep(0.0, 0.85, uDayFactor));

        vec3 baseWater = mix(uColEmerald, uColJade, 0.38 + 0.58 * bayJetCore + 0.22 * aeration) * diurnal;
        baseWater += vec3(0.16, 0.72, 0.70) * nightGlow * (0.28 + 0.24 * bayJetCore);

        vec3 litFoam = mix(
          vec3(0.60, 0.90, 0.92),
          uColFoam * (0.38 + 0.64 * uDayFactor + uSkyHorizonColor * 0.20),
          0.32 + 0.68 * uDayFactor
        );
        vec3 col = mix(baseWater, litFoam, smoothstep(0.14, 0.86, whitewater));

        // Crisp sunlit crest & spray highlight on the ski-jump arch
        float ndl = max(dot(normalize(vWorldNormal), normalize(uSunDirection)), 0.0);
        col += uSunColor * ndl * (0.18 + 0.14 * jetPhase) * uDayFactor;

        col = applyGhibliAerialPerspective(col, vWorldPos, 0.85);

        // Frothy fingered plunge feather into tailraceWaterY — ZERO straight horizontal cutoff line!
        float fingerNoise = streakA * 0.55 + fineStriation * 0.45;
        float heightRelPool = vWorldPos.y - uTailraceWaterY;
        float plungeFeather = smoothstep(-0.82, 0.55 - fingerNoise * 0.95, heightRelPool);

        // Soft feathered chute side margins
        float sideFeather = smoothstep(0.0, 0.08 + jetPhase * 0.06, vUv.x) *
                            smoothstep(1.0, 0.92 - jetPhase * 0.06, vUv.x);
        float alpha = clamp(
          (0.74 + 0.24 * whitewater) * sideFeather * plungeFeather * uFlowRate,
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
    uColAqua: { value: new THREE.Color('#5cebe0') },
    uColFoam: { value: new THREE.Color(KAZUO_OGA_PALETTE.foamCream) },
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

        vec2 uv1 = vec2(vUv.x * 3.2, vUv.y - uTime * speed * 0.65);
        vec2 uv2 = vec2(vUv.x * 5.4 + 0.41, vUv.y * 0.85 - uTime * speed * 0.48);
        float s1 = texture2D(uFoamMap, uv1).a;
        float s2 = texture2D(uFoamMap, uv2).a;
        float dropletNoise = ghibliFbm2D(vec2(vUv.x * 22.0, vUv.y * 6.5 - uTime * speed * 1.15));

        float veilMask = clamp(0.26 + (s1 * 0.56 + s2 * 0.46) * (0.55 + 0.65 * dropletNoise), 0.0, 1.0);
        float sideSoft = smoothstep(0.0, 0.13, vUv.x) * smoothstep(1.0, 0.87, vUv.x);
        float plungeSoft = smoothstep(-0.78, 0.65 - dropletNoise * 0.95, vWorldPos.y - uTailraceWaterY);

        float alpha = clamp(veilMask * opacityScale * sideSoft * plungeSoft * uFlowRate * 0.96, 0.0, 0.92);
        if (alpha < 0.015) discard;

        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        vec3 dayCol = mix(uColAqua, uColFoam, 0.68 + 0.28 * veilMask) *
                      (0.42 + 0.62 * uDayFactor + uSkyHorizonColor * 0.18);
        vec3 nightCol = mix(vec3(0.22, 0.80, 0.82), vec3(0.68, 0.94, 0.96), veilMask) * 0.82;
        vec3 col = mix(dayCol, nightCol, nightGlow * 0.75);

        float ndl = max(dot(normalize(vWorldNormal), normalize(uSunDirection)), 0.0);
        col += uSunColor * ndl * 0.20 * uDayFactor;
        col = applyGhibliAerialPerspective(col, vWorldPos, 0.88);

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/**
 * Shader for the `55m × 48m` Boiling Plunge-Pool Impact Cauldron & Concentric Expanding Shockwaves.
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
    uColAquaBoil: { value: new THREE.Color('#4be8d5') },
    uColFoam: { value: new THREE.Color(KAZUO_OGA_PALETTE.foamCream) },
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
        float wetClip = smoothstep(0.02, 0.42, tailSignedDepth);
        if (wetClip <= 0.005) discard;

        float rNorm = vPolarUv.x;
        float ang01 = vPolarUv.y;

        // Organic FBM warp + gouache brush-stroke foam breakup so cauldron & shockwave arcs look hand-painted
        float warpA = ghibliFbm2D(vWorldPos.xz * 0.085 - vec2(0.0, uTime * 0.95));
        float warpB = ghibliFbm2D(vWorldPos.xz * 0.16 + vec2(uTime * 0.55, -uTime * 1.25));
        float radialStreak = texture2D(
          uFoamMap,
          vec2(ang01 * 5.0, rNorm * 2.2 - uTime * 1.45)
        ).a;
        float cellularFoam = texture2D(
          uFoamMap,
          vWorldPos.xz * 0.055 - vec2(-0.45, 0.89) * (uTime * 1.15)
        ).a;
        float warpedR = rNorm + (warpA - 0.5) * 0.26 + (radialStreak - 0.5) * 0.14;

        // 1. Intense churning whitewater cauldron core (frothy irregular boil around waterfall entry)
        float coreBoil =
          (1.0 - smoothstep(0.14, 0.68, warpedR)) *
          (0.58 + 0.52 * warpB) *
          (0.62 + 0.52 * cellularFoam);

        // 2. Broken hand-painted expanding Studio Ghibli foam shockwave arcs radiating across the plunge pool!
        float shockPhase = rNorm * 16.5 - uTime * 4.4 + (warpA - 0.5) * 5.8 + (warpB - 0.5) * 3.2;
        float arcBreakup = 0.24 + 0.94 * radialStreak * (0.42 + 0.78 * warpB);
        float shockRings = smoothstep(0.26, 0.88, sin(shockPhase)) *
                           arcBreakup *
                           smoothstep(0.14, 0.36, warpedR) *
                           (1.0 - smoothstep(0.58, 0.96, warpedR));

        float ellipseFeather = 1.0 - smoothstep(0.66, 0.99, warpedR);
        float cauldronIntensity = clamp(
          (coreBoil * 0.96 + shockRings * 0.74 + radialStreak * 0.42 * cellularFoam * (1.0 - rNorm * 0.45)) *
          ellipseFeather * wetClip * uFlowRate,
          0.0,
          0.96
        );
        if (cauldronIntensity < 0.015) discard;

        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        vec3 dayCol = mix(uColAquaBoil, uColFoam, smoothstep(0.18, 0.68, cauldronIntensity)) *
                      (0.42 + 0.62 * uDayFactor + uSkyHorizonColor * 0.18);
        vec3 nightCol = mix(vec3(0.18, 0.82, 0.80), vec3(0.72, 0.96, 0.97), smoothstep(0.20, 0.72, cauldronIntensity)) * 0.88;
        vec3 col = mix(dayCol, nightCol, nightGlow * 0.76);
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
    uColFoam: { value: new THREE.Color(KAZUO_OGA_PALETTE.foamCream) },
    uColJade: { value: new THREE.Color('#58ead8') },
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
      attribute float aFoamDecay;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vFoamDecay;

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
      varying float vFoamDecay;

      uniform sampler2D uBathymetryMap;
      uniform sampler2D uFoamMap;
      uniform vec2 uWorldSize;
      uniform vec2 uHalfWorldSize;
      uniform float uFlowRate;
      uniform vec3 uColFoam;
      uniform vec3 uColJade;

      ${GHIBLI_COMMON_GLSL}

      void main() {
        if (uFlowRate <= 0.01) discard;

        vec2 lutUv = clamp((vWorldPos.xz + uHalfWorldSize) / uWorldSize, 0.0009, 0.9991);
        float tailSignedDepth =
          texture2D(uBathymetryMap, lutUv).g * ${BATHY_DEPTH_SPAN_M.toFixed(1)} + (${BATHY_DEPTH_MIN_M.toFixed(1)});
        float wetClip = smoothstep(0.05, 0.55, tailSignedDepth);
        if (wetClip <= 0.01) discard;

        // Fast 3.8x surging frothy wake streaming downstream from the plunge cauldron!
        vec2 uv1 = vec2(vUv.x * 1.6, vUv.y - uTime * 2.25);
        vec2 uv2 = vec2((1.0 - vUv.x) * 2.2 + 0.23, vUv.y * 0.76 - uTime * 1.62 + 0.37);
        float s1 = texture2D(uFoamMap, uv1).a;
        float s2 = texture2D(uFoamMap, uv2).a;
        float eddy = ghibliFbm2D(vWorldPos.xz * 0.095 - vec2(-0.48, 0.88) * (uTime * 1.95));

        float mask = clamp(
          (s1 * 0.66 + s2 * 0.54) * (0.52 + 0.68 * eddy) * vFoamDecay * wetClip * uFlowRate,
          0.0,
          0.92
        );
        if (mask < 0.015) discard;

        float nightGlow = 1.0 - smoothstep(0.08, 0.56, uDayFactor);
        vec3 dayCol = mix(uColJade, uColFoam, smoothstep(0.10, 0.58, mask)) *
                      (0.38 + 0.64 * uDayFactor + uSkyHorizonColor * 0.20);
        vec3 nightCol = mix(vec3(0.20, 0.84, 0.80), vec3(0.68, 0.95, 0.96), smoothstep(0.14, 0.65, mask)) * 0.85;
        vec3 col = mix(dayCol, nightCol, nightGlow * 0.76);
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

function createBillowingMistMaterial(
  sharedUniforms: GhibliShaderUniforms,
  mistTexture: THREE.Texture
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: mistTexture,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    name: 'NaHangFlipBucketMistPlume',
  })

  mat.customProgramCacheKey = () => 'nahang_flip_bucket_mist_plume_v2'
  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uDayFactor;
        uniform vec3 uSkyHorizonColor;
        uniform vec3 uSunColor;
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          vec3 dayMist = mix(vec3(0.95, 0.99, 0.98), uSunColor, 0.20);
          vec3 nightMist = mix(uSkyHorizonColor * 0.95, vec3(0.32, 0.76, 0.78), 0.42);
          diffuseColor.rgb *= mix(nightMist, dayMist, smoothstep(0.05, 0.75, uDayFactor));
        }
        `
      )
  }

  return mat
}

/**
 * Builds volumetric 3-plane crossed gouache puff geometry so every mist puff looks soft and fluffy
 * from front, side, and overhead camera angles.
 */
function buildVolumetricMistPuffGeometry(): THREE.BufferGeometry {
  const pA = new THREE.PlaneGeometry(1.0, 1.0)
  const pB = new THREE.PlaneGeometry(1.0, 1.0)
  const pC = new THREE.PlaneGeometry(1.0, 1.0)
  pA.rotateX(-0.32)
  pB.rotateY(Math.PI * 0.5)
  pB.rotateZ(0.32)
  pC.rotateY(Math.PI * 0.25)
  pC.rotateX(-0.62)

  const parts = [pA, pB, pC]
  let totalVerts = 0
  for (const p of parts) totalVerts += p.attributes.position.count

  const mistPositions = new Float32Array(totalVerts * 3)
  const mistUvs = new Float32Array(totalVerts * 2)
  const indices: number[] = []

  let vOffset = 0
  for (const p of parts) {
    const count = p.attributes.position.count
    mistPositions.set(p.attributes.position.array as Float32Array, vOffset * 3)
    mistUvs.set(p.attributes.uv.array as Float32Array, vOffset * 2)
    const idxArr = p.index ? Array.from(p.index.array) : [0, 1, 2, 2, 1, 3]
    for (const idx of idxArr) indices.push(vOffset + idx)
    vOffset += count
    p.dispose()
  }

  const mistGeom = new THREE.BufferGeometry()
  mistGeom.setAttribute('position', new THREE.BufferAttribute(mistPositions, 3))
  mistGeom.setAttribute('uv', new THREE.BufferAttribute(mistUvs, 2))
  mistGeom.setIndex(indices)
  mistGeom.computeBoundingSphere()
  return mistGeom
}

/**
 * Builds the complete Na Hang Studio Ghibli Beer-Lambert Water, Fast Sông Gâm Currents &
 * Multi-Layer Ski-Jump Dam Waterfall System.
 */
export function createNaHangWaterAndHydraulics(
  options: WaterAndHydraulicsOptions
): WaterAndHydraulicsSystem {
  const { terrain, sharedUniforms } = options
  const skirtHalfExtentM = options.skirtHalfExtentM ?? 1850.0
  let flowRate = Math.max(0.0, Math.min(1.0, options.spillwayFlowRate ?? 0.85))
  let activeProfile = options.spillwayProfile ?? buildDefaultNaHangSpillwayProfile(terrain)

  // 1. Per-Pixel 512x512 Bathymetry & Shoreline-Parallel River Flow LUT + Procedural Gouache Foam/Mist Maps
  const bathymetryTexture = bakeBathymetryAndFlowTexture(terrain)
  const mistTexture = createSoftRadialMistTexture()
  const foamTexture = createStreakedFoamTexture()
  const initialHotspots = computeRiverHotspots(terrain, activeProfile)
  let plungeCenterX = initialHotspots.plungeCenterXZ.x
  let plungeCenterZ = initialHotspots.plungeCenterXZ.y

  // 2. Reservoir & Tailrace Contoured Meshes
  const reservoirGeom = buildContouredWaterGeometry(terrain, true, skirtHalfExtentM)
  const tailraceGeom = buildContouredWaterGeometry(terrain, false, skirtHalfExtentM)

  const reservoirMat = createBeerLambertWaterMaterial(
    sharedUniforms,
    bathymetryTexture,
    foamTexture,
    terrain,
    initialHotspots,
    skirtHalfExtentM,
    false
  )
  const tailraceMat = createBeerLambertWaterMaterial(
    sharedUniforms,
    bathymetryTexture,
    foamTexture,
    terrain,
    initialHotspots,
    skirtHalfExtentM,
    true
  )
  reservoirMat.uniforms.uFlowRate.value = flowRate
  tailraceMat.uniforms.uFlowRate.value = flowRate

  const reservoirMesh = new THREE.Mesh(reservoirGeom, reservoirMat)
  reservoirMesh.name = 'NaHangReservoirWaterMesh'
  reservoirMesh.renderOrder = 2
  reservoirMesh.matrixAutoUpdate = false
  reservoirMesh.updateMatrix()

  const tailraceMesh = new THREE.Mesh(tailraceGeom, tailraceMat)
  tailraceMesh.name = 'NaHangTailraceAndLoRiverMesh'
  tailraceMesh.renderOrder = 2
  tailraceMesh.matrixAutoUpdate = false
  tailraceMesh.updateMatrix()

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
  spillwaySheetMesh.renderOrder = 4
  spillwaySheetMesh.matrixAutoUpdate = false
  spillwaySheetMesh.updateMatrix()

  const waterfallCurtainMesh = new THREE.Mesh(
    buildSkiJumpCurtainVeilGeometry(activeProfile, terrain.tailraceWaterY),
    curtainVeilMat
  )
  waterfallCurtainMesh.name = 'NaHangSkiJumpWaterfallCurtainMesh'
  waterfallCurtainMesh.renderOrder = 4
  waterfallCurtainMesh.matrixAutoUpdate = false
  waterfallCurtainMesh.updateMatrix()

  const plungeCauldronMesh = new THREE.Mesh(
    buildPlungeCauldronGeometry(activeProfile, terrain.tailraceWaterY),
    plungeCauldronMat
  )
  plungeCauldronMesh.name = 'NaHangPlungePoolImpactCauldronMesh'
  plungeCauldronMesh.renderOrder = 3
  plungeCauldronMesh.matrixAutoUpdate = false
  plungeCauldronMesh.updateMatrix()

  const tailraceFoamMesh = new THREE.Mesh(
    buildTailraceFoamGeometry(activeProfile, terrain.tailraceWaterY),
    tailraceFoamMat
  )
  tailraceFoamMesh.name = 'NaHangTailraceFoamRibbonMesh'
  tailraceFoamMesh.renderOrder = 3
  tailraceFoamMesh.matrixAutoUpdate = false
  tailraceFoamMesh.updateMatrix()

  const mistRainbowMesh = new THREE.Mesh(
    buildWaterfallMistRainbowGeometry(activeProfile, terrain.tailraceWaterY),
    mistRainbowMat
  )
  mistRainbowMesh.name = 'NaHangWaterfallMistRainbowMesh'
  mistRainbowMesh.renderOrder = 6
  mistRainbowMesh.matrixAutoUpdate = false
  mistRainbowMesh.updateMatrix()

  // 4. 58 Layered Billowing Gouache Spray & Mist Clouds (pre-allocated Float32Array state — ZERO GC!)
  const mistGeom = buildVolumetricMistPuffGeometry()
  const mistMat = createBillowingMistMaterial(sharedUniforms, mistTexture)
  const sprayPlumeMesh = new THREE.InstancedMesh(mistGeom, mistMat, MIST_PUFF_COUNT)
  sprayPlumeMesh.name = 'NaHangPlungePoolSprayPlume'
  sprayPlumeMesh.renderOrder = 5
  sprayPlumeMesh.frustumCulled = false

  const puffRole = new Uint8Array(MIST_PUFF_COUNT) // 0 = flip-bucket lip spray, 1 = impact cauldron boil, 2 = downstream drifting mist
  const puffPhase = new Float32Array(MIST_PUFF_COUNT)
  const puffSpeed = new Float32Array(MIST_PUFF_COUNT)
  const puffLateral = new Float32Array(MIST_PUFF_COUNT) // [-1, 1] across waterfall width
  const puffForward = new Float32Array(MIST_PUFF_COUNT) // [-0.5, 0.5] along flow axis
  const puffBaseSize = new Float32Array(MIST_PUFF_COUNT)
  const puffSpin = new Float32Array(MIST_PUFF_COUNT)

  for (let i = 0; i < MIST_PUFF_COUNT; i++) {
    const f1 = sampleCpuGouacheFbm(i * 1.73 + 2.1, i * 0.91 - 4.3)
    const f2 = sampleCpuGouacheFbm(i * 2.41 - 6.7, i * 1.37 + 8.2)
    const f3 = sampleCpuGouacheFbm(i * 0.83 + 5.4, i * 2.19 - 1.8)

    const role = i < 14 ? 0 : i < 42 ? 1 : 2
    puffRole[i] = role
    puffPhase[i] = (i * 0.61803398875) % 1.0
    puffSpeed[i] = role === 0 ? 0.34 + f1 * 0.22 : role === 1 ? 0.24 + f1 * 0.18 : 0.15 + f1 * 0.12
    puffLateral[i] = ((i % 7) / 6.0 - 0.5) * 1.65 + (f2 - 0.5) * 0.55
    puffForward[i] = f3 - 0.5
    puffBaseSize[i] = role === 0 ? 11.5 + f2 * 9.5 : role === 1 ? 14.5 + f2 * 14.0 : 19.0 + f2 * 16.5
    puffSpin[i] = (f1 - 0.5) * 1.4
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
    const baseW = lastStation ? lastStation.widthM * 0.46 : 26.0

    let flowDx = impactX - lipX
    let flowDz = impactZ - lipZ
    const flowLen = Math.hypot(flowDx, flowDz) || 1.0
    flowDx /= flowLen
    flowDz /= flowLen
    const sideDx = -flowDz
    const sideDz = flowDx

    const baseY = terrain.tailraceWaterY + 1.4
    const windX = sharedUniforms.uWindDir.value.x
    const windZ = sharedUniforms.uWindDir.value.y
    const windStr = sharedUniforms.uWindStrength.value

    for (let i = 0; i < MIST_PUFF_COUNT; i++) {
      const role = puffRole[i]
      const life = (puffPhase[i] + timeSec * puffSpeed[i]) % 1.0
      const smoothRise = 1.0 - Math.pow(1.0 - life, 1.85)
      const latDist = puffLateral[i] * baseW * (0.72 + life * 0.48)

      let px: number
      let py: number
      let pz: number
      let ySquash: number

      if (role === 0) {
        // Flip-bucket lip spray erupting forward along the ski-jump arc
        const jumpFwd = life * flowLen * 0.72 + puffForward[i] * 8.0
        px = lipX + sideDx * (latDist * 0.85) + flowDx * jumpFwd + windX * life * 8.0
        py = lipY + 1.2 + Math.sin(life * Math.PI * 0.85) * 10.5 * flowRate
        pz = lipZ + sideDz * (latDist * 0.85) + flowDz * jumpFwd + windZ * life * 8.0
        ySquash = 0.82
      } else if (role === 1) {
        // Thick impact cauldron billows rising & billowing outward across the full waterfall base
        const cauldronFwd = puffForward[i] * 18.0 + life * 22.0
        px =
          impactX +
          sideDx * latDist +
          flowDx * cauldronFwd +
          windX * life * (12.0 + 16.0 * windStr)
        py = baseY + smoothRise * 25.5 * flowRate
        pz =
          impactZ +
          sideDz * latDist +
          flowDz * cauldronFwd +
          windZ * life * (12.0 + 16.0 * windStr)
        ySquash = 0.76
      } else {
        // Gossamer gorge spray clouds drifting downstream over the plunge pool
        const driftFwd = 14.0 + life * 64.0 + puffForward[i] * 16.0
        px =
          impactX +
          sideDx * (latDist * 1.25) +
          flowDx * driftFwd +
          windX * life * (22.0 + 26.0 * windStr)
        py = baseY + 2.5 + smoothRise * 18.0 * flowRate
        pz =
          impactZ +
          sideDz * (latDist * 1.25) +
          flowDz * driftFwd +
          windZ * life * (22.0 + 26.0 * windStr)
        ySquash = 0.64
      }

      const env = Math.sin(life * Math.PI)
      const smoothBell = Math.pow(Math.max(0.0, env), 0.72)
      const size = puffBaseSize[i] * (0.56 + life * 0.94) * smoothBell * flowRate

      _mistPos.set(px, py, pz)
      _mistEuler.set(0.0, puffSpin[i] + life * 0.72, 0.0)
      _mistQuat.setFromEuler(_mistEuler)
      _mistScale.set(size, size * ySquash, size)
      _mistMatrix.compose(_mistPos, _mistQuat, _mistScale)
      sprayPlumeMesh.setMatrixAt(i, _mistMatrix)

      const bright = (role === 2 ? 0.72 : 0.82) + env * 0.18
      _mistColor.setRGB(bright * 0.99, bright * 1.01, bright * 1.01)
      sprayPlumeMesh.setColorAt(i, _mistColor)
    }

    sprayPlumeMesh.instanceMatrix.needsUpdate = true
    if (sprayPlumeMesh.instanceColor) sprayPlumeMesh.instanceColor.needsUpdate = true
  }

  updateMistPlume(0.0)

  const group = new THREE.Group()
  group.name = 'NaHangWaterAndHydraulics'
  group.add(
    reservoirMesh,
    tailraceMesh,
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
    spillwayMat.uniforms.uFlowRate.value = flowRate
    curtainVeilMat.uniforms.uFlowRate.value = flowRate
    plungeCauldronMat.uniforms.uFlowRate.value = flowRate
    tailraceFoamMat.uniforms.uFlowRate.value = flowRate
    mistRainbowMat.uniforms.uFlowRate.value = flowRate
  }

  const rebuildSpillway = (profile: SpillwayProfileSpec): void => {
    activeProfile = profile

    const nextHotspots = computeRiverHotspots(terrain, profile)
    plungeCenterX = nextHotspots.plungeCenterXZ.x
    plungeCenterZ = nextHotspots.plungeCenterXZ.y
    ;(tailraceMat.uniforms.uPlungeImpactXZ.value as THREE.Vector2).copy(nextHotspots.plungeImpactXZ)
    ;(tailraceMat.uniforms.uPlungeCenterXZ.value as THREE.Vector2).copy(nextHotspots.plungeCenterXZ)
    ;(tailraceMat.uniforms.uConfluenceXZ.value as THREE.Vector2).copy(nextHotspots.confluenceXZ)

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
    reservoirMat.dispose()
    tailraceMat.dispose()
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
    mistTexture.dispose()
    foamTexture.dispose()
  }

  return {
    group,
    reservoirMesh,
    tailraceMesh,
    spillwaySheetMesh,
    tailraceFoamMesh,
    sprayPlumeMesh,
    setSpillwayFlowRate,
    rebuildSpillway,
    update,
    dispose,
  }
}
