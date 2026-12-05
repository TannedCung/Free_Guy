import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from './contracts'
import {
  bindSharedGhibliUniforms,
  createGhibliGouacheMaterial,
  GHIBLI_COMMON_GLSL,
  GHIBLI_WIND_GLSL,
  sampleCpuGouacheFbm,
} from './GhibliMaterials'
import type { GhibliShaderUniforms, NaHangTerrainAccess } from './GhibliMaterials'

export type RoadSurfaceStyle =
  | 'ql279_highway'
  | 'secondary_asphalt'
  | 'cobble_apron'
  | 'earth_footpath'

export interface RoadOverlayPolyline {
  id: string
  style: RoadSurfaceStyle
  /** World-space [x, z] waypoints (+X = East, -Z = North) */
  points: ReadonlyArray<readonly [number, number]>
  /** Road carriageway width in meters (excluding feathered ochre shoulders) */
  widthM: number
  /** Optional shoulder width per side in meters */
  shoulderM?: number
}

export interface CourtyardOverlayPatch {
  id: string
  style: 'sandstone_cobble' | 'compacted_earth'
  center: readonly [number, number]
  radiiM: readonly [number, number]
  rotationRad?: number
}

export interface TerrainBuildOptions {
  terrain: NaHangTerrainAccess
  sharedUniforms: GhibliShaderUniforms
  /** Half-extent of seamless outer horizon DEM skirt in meters (default: 1850) */
  skirtHalfExtentM?: number
  /** Optional custom road polylines from compressed ROAD_GRAPH */
  roads?: ReadonlyArray<RoadOverlayPolyline>
  /** Optional custom courtyard / viewpoint patches */
  courtyards?: ReadonlyArray<CourtyardOverlayPatch>
}

export interface TerrainSystem {
  readonly group: THREE.Group
  readonly coreMesh: THREE.Mesh
  readonly skirtMesh: THREE.Mesh
  readonly cliffOutcropsMesh: THREE.InstancedMesh
  readonly talusLedgesMesh: THREE.InstancedMesh
  readonly roadOverlayTexture: THREE.Texture
  /** Exact zero-GC barycentric height of the rendered `256×224` `coreMesh` triangle at `(x, z)` */
  sampleRenderedHeight(x: number, z: number): number
  /** Re-paints `uRoadOverlayMap` if compressed road polylines are supplied post-init */
  repaintRoadOverlay(
    roads: ReadonlyArray<RoadOverlayPolyline>,
    courtyards?: ReadonlyArray<CourtyardOverlayPatch>
  ): void
  /**
   * 1-shot GPU boot bake of static Kazuo Oga terrain albedo (`coreBakedRT` up to 4096² +
   * `skirtBakedRT` 2048²). Collapses 14–22 per-pixel biome/road/strata/bank taps into 1 bilinear
   * fetch at runtime while preserving crisp triplanar steep-cliff relief & all dynamic effects.
   */
  bakeStaticAlbedo?: (renderer: THREE.WebGLRenderer) => void
  dispose(): void
}

const CORE_SEGMENTS_X = 256
const CORE_SEGMENTS_Z = 224
const SKIRT_SEGMENTS_PERIMETER = 256
const SKIRT_SEGMENTS_RADIAL = 80
const ROAD_CANVAS_RES = 4096

const _tmpNormal = new THREE.Vector3()
const _tmpNormal2 = new THREE.Vector3()
const _tmpMatrix = new THREE.Matrix4()
const _tmpPos = new THREE.Vector3()
const _tmpQuat = new THREE.Quaternion()
const _tmpEuler = new THREE.Euler()
const _tmpScale = new THREE.Vector3()
const _tmpColor = new THREE.Color()
const _savedBakeClearColor = new THREE.Color()

let cachedFallbackBakedAlbedoTex: THREE.DataTexture | null = null
function getFallbackBakedAlbedoTexture(): THREE.DataTexture {
  if (cachedFallbackBakedAlbedoTex) return cachedFallbackBakedAlbedoTex
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1, THREE.RGBAFormat)
  tex.name = 'NaHangTerrainBakedAlbedoFallback1x1'
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  cachedFallbackBakedAlbedoTex = tex
  return tex
}

/**
 * Default Na Hang road & courtyard network matching the real ROI topology (`user_roi_map.jpg`):
 *  - `QL279` / `Đ. 279` winding across the south hills, SE dam overlook, river bridge, and SW bank
 *  - `DL 279` dam-toe & 220kV switchyard access road
 *  - `Trần Nhật Duật` & NW boat-pier hillside road (`Thuyền Du Lịch Hào Nam`)
 *  - Sandstone cobble viewpoints/courtyards & `La Cà Quán` / `Na hang Camping` riverside paths
 * Coordinates scale proportionally with `worldWidthM` / `worldDepthM`.
 */
function buildDefaultNaHangRoads(
  worldWidthM: number,
  worldDepthM: number
): {
  roads: RoadOverlayPolyline[]
  courtyards: CourtyardOverlayPatch[]
} {
  const sx = worldWidthM / 1000.0
  const sz = worldDepthM / 880.0
  const pt = (nx: number, nz: number): readonly [number, number] => [nx * sx, nz * sz]

  const roads: RoadOverlayPolyline[] = [
    {
      id: 'ql279_main_corridor',
      style: 'ql279_highway',
      widthM: 8.4,
      shoulderM: 2.8,
      points: [
        pt(-490, 295),
        pt(-395, 232),
        pt(-345, 318),
        pt(-270, 252),
        pt(-185, 198),
        pt(-118, 206),
        pt(-32, 248),
        pt(48, 256),
        pt(126, 214),
        pt(188, 178),
        pt(232, 134),
        pt(268, 168),
        pt(296, 245),
        pt(334, 345),
        pt(368, 430),
      ],
    },
    {
      id: 'dl279_dam_toe_loop',
      style: 'secondary_asphalt',
      widthM: 6.4,
      shoulderM: 2.1,
      points: [pt(-345, 318), pt(-392, 388), pt(-435, 432)],
    },
    {
      id: 'dam_switchyard_access',
      style: 'secondary_asphalt',
      widthM: 6.2,
      shoulderM: 2.0,
      points: [pt(-118, 206), pt(-65, 178), pt(28, 172), pt(115, 148), pt(158, 112), pt(198, 148)],
    },
    {
      id: 'tran_nhat_duat_nw_hillside',
      style: 'secondary_asphalt',
      widthM: 6.0,
      shoulderM: 2.0,
      points: [
        pt(-395, 232),
        pt(-328, 168),
        pt(-286, 108),
        pt(-338, 42),
        pt(-382, -18),
        pt(-342, -74),
        pt(-258, -98),
        pt(-176, -138),
        pt(-142, -238),
        pt(-168, -340),
      ],
    },
    {
      id: 'nw_spillway_pier_spur',
      style: 'secondary_asphalt',
      widthM: 5.6,
      shoulderM: 1.8,
      points: [pt(-176, -138), pt(-108, -104), pt(-42, -62)],
    },
    {
      id: 'la_ca_quan_riverside_walk',
      style: 'earth_footpath',
      widthM: 3.4,
      shoulderM: 1.4,
      points: [pt(-345, 318), pt(-312, 268), pt(-282, 224), pt(-224, 192), pt(-185, 198)],
    },
    {
      id: 'fishing_point_trail',
      style: 'earth_footpath',
      widthM: 3.0,
      shoulderM: 1.2,
      points: [pt(296, 245), pt(284, 292), pt(254, 326)],
    },
  ]

  const courtyards: CourtyardOverlayPatch[] = [
    {
      id: 'dam_se_overlook_plaza',
      style: 'sandstone_cobble',
      center: pt(232, 132),
      radiiM: [20, 14],
      rotationRad: -0.52,
    },
    {
      id: 'switchyard_220kv_apron',
      style: 'sandstone_cobble',
      center: pt(-52, 196),
      radiiM: [28, 17],
      rotationRad: 0.14,
    },
    {
      id: 'la_ca_quan_courtyard',
      style: 'sandstone_cobble',
      center: pt(-292, 238),
      radiiM: [18, 12],
      rotationRad: -0.62,
    },
    {
      id: 'na_hang_camping_clearing',
      style: 'compacted_earth',
      center: pt(-358, 304),
      radiiM: [22, 15],
      rotationRad: -0.45,
    },
    {
      id: 'hao_nam_boat_pier_apron',
      style: 'sandstone_cobble',
      center: pt(-188, -112),
      radiiM: [16, 11],
      rotationRad: 0.42,
    },
  ]

  return { roads, courtyards }
}

/**
 * Paints the `2048×2048` world-space `uRoadOverlayMap` CanvasTexture:
 *  - Weathered blue-grey slate asphalt (`#4a5058`) with dusty ochre-earth shoulders (`#b79f78`)
 *  - Muted cream dashed centerline & edge markings (`#e6dfd0`) on `QL279`
 *  - Warm sandstone cobbles (`#c4ae88`) on viewpoints & courtyards
 *  - Warm compacted earth (`#b79f78`) on village footpaths
 */
function paintRoadOverlayCanvas(
  ctx: CanvasRenderingContext2D,
  canvasSize: number,
  worldWidthM: number,
  worldDepthM: number,
  roads: ReadonlyArray<RoadOverlayPolyline>,
  courtyards: ReadonlyArray<CourtyardOverlayPatch>
): void {
  ctx.clearRect(0, 0, canvasSize, canvasSize)

  const pxPerMeterX = canvasSize / worldWidthM
  const pxPerMeterZ = canvasSize / worldDepthM
  const pxPerMeter = 0.5 * (pxPerMeterX + pxPerMeterZ)

  const toCanvasX = (wx: number): number => (wx / worldWidthM + 0.5) * canvasSize
  const toCanvasY = (wz: number): number => (wz / worldDepthM + 0.5) * canvasSize

  const strokeSmoothPolyline = (pts: ReadonlyArray<readonly [number, number]>): void => {
    if (pts.length < 2) return
    ctx.beginPath()
    ctx.moveTo(toCanvasX(pts[0][0]), toCanvasY(pts[0][1]))
    if (pts.length === 2) {
      ctx.lineTo(toCanvasX(pts[1][0]), toCanvasY(pts[1][1]))
      ctx.stroke()
      return
    }
    for (let i = 1; i < pts.length - 1; i++) {
      const cx = toCanvasX(pts[i][0])
      const cy = toCanvasY(pts[i][1])
      const nx = toCanvasX(pts[i + 1][0])
      const ny = toCanvasY(pts[i + 1][1])
      ctx.quadraticCurveTo(cx, cy, 0.5 * (cx + nx), 0.5 * (cy + ny))
    }
    const last = pts[pts.length - 1]
    ctx.lineTo(toCanvasX(last[0]), toCanvasY(last[1]))
    ctx.stroke()
  }

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // 1. Courtyard & Viewpoint Aprons — Organic Gouache Brush-Dabbed Patches (ZERO sharp geometric circles!)
  for (let pIdx = 0; pIdx < courtyards.length; pIdx++) {
    const patch = courtyards[pIdx]
    const cx = toCanvasX(patch.center[0])
    const cy = toCanvasY(patch.center[1])
    const rx = patch.radiiM[0] * pxPerMeterX
    const ry = patch.radiiM[1] * pxPerMeterZ
    const rot = patch.rotationRad ?? 0

    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(rot)

    const baseFillHex = patch.style === 'sandstone_cobble' ? '#dfc396' : '#d2ab76'
    const outerWarmHex = '#c99e67'

    // Soft organic radial core with irregular brush-dabbed lobes around the perimeter
    const coreGrad = ctx.createRadialGradient(
      0,
      0,
      Math.min(rx, ry) * 0.18,
      0,
      0,
      Math.max(rx, ry) * 0.92
    )
    coreGrad.addColorStop(0.0, 'rgba(214, 178, 124, 0.80)')
    coreGrad.addColorStop(0.58, 'rgba(205, 166, 112, 0.46)')
    coreGrad.addColorStop(1.0, 'rgba(198, 156, 102, 0.0)')
    ctx.fillStyle = coreGrad
    ctx.beginPath()
    ctx.ellipse(0, 0, rx * 0.94, ry * 0.94, 0, 0, Math.PI * 2)
    ctx.fill()

    // Paint 20 irregular gouache bristle dabs so the footprint dissolves organically into grass
    const dabCount = 20
    for (let d = 0; d < dabCount; d++) {
      const ang = (d / dabCount) * Math.PI * 2.0
      const n1 = sampleCpuGouacheFbm(pIdx * 7.3 + Math.cos(ang) * 2.2, Math.sin(ang) * 2.2 + 4.1)
      const n2 = sampleCpuGouacheFbm(pIdx * 3.9 - Math.sin(ang) * 3.1, Math.cos(ang) * 3.1 - 1.7)
      const distScale = 0.42 + n1 * 0.46
      const dx = Math.cos(ang) * rx * distScale
      const dy = Math.sin(ang) * ry * distScale
      const dabRx = rx * (0.22 + n2 * 0.24)
      const dabRy = ry * (0.18 + (1.0 - n2) * 0.22)

      const dabGrad = ctx.createRadialGradient(dx, dy, dabRx * 0.1, dx, dy, Math.max(dabRx, dabRy))
      dabGrad.addColorStop(
        0.0,
        patch.style === 'sandstone_cobble'
          ? 'rgba(224, 196, 150, 0.56)'
          : 'rgba(210, 170, 116, 0.52)'
      )
      dabGrad.addColorStop(1.0, 'rgba(202, 160, 106, 0.0)')
      ctx.fillStyle = dabGrad
      ctx.beginPath()
      ctx.ellipse(dx, dy, dabRx, dabRy, ang + (n1 - 0.5) * 0.8, 0, Math.PI * 2)
      ctx.fill()
    }

    if (patch.style === 'sandstone_cobble') {
      // Subtle central cobble flagstones only in the inner core
      ctx.fillStyle = baseFillHex
      ctx.globalAlpha = 0.42
      ctx.beginPath()
      ctx.ellipse(0, 0, rx * 0.58, ry * 0.58, 0, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = '#b3956a'
      ctx.lineWidth = Math.max(1.0, 0.32 * pxPerMeter)
      ctx.globalAlpha = 0.26
      const step = Math.max(5.5, 2.5 * pxPerMeter)
      for (let gx = -rx * 0.52; gx <= rx * 0.52; gx += step) {
        ctx.beginPath()
        ctx.moveTo(gx, -ry * 0.48)
        ctx.lineTo(gx + step * 0.18, ry * 0.48)
        ctx.stroke()
      }
    } else {
      ctx.fillStyle = outerWarmHex
      ctx.globalAlpha = 0.24
      ctx.beginPath()
      ctx.ellipse(0, 0, rx * 0.54, ry * 0.54, 0.3, 0, Math.PI * 2)
      ctx.fill()
    }

    // Carve grass-tuft encroachment notches around the outer rim so zero geometric ellipse survives!
    ctx.globalCompositeOperation = 'destination-out'
    for (let g = 0; g < 16; g++) {
      const ang = (g / 16) * Math.PI * 2.0 + 0.19
      const fn = sampleCpuGouacheFbm(pIdx * 5.1 + g * 1.37, g * 0.91 - 2.8)
      const gx = Math.cos(ang) * rx * (0.68 + fn * 0.28)
      const gy = Math.sin(ang) * ry * (0.68 + fn * 0.28)
      const gr = Math.min(rx, ry) * (0.18 + fn * 0.22)
      const cutGrad = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr)
      cutGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.68)')
      cutGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)')
      ctx.fillStyle = cutGrad
      ctx.beginPath()
      ctx.arc(gx, gy, gr, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.restore()
  }

  const isHeavyHydroIndustrialRoad = (road: RoadOverlayPolyline): boolean =>
    road.style === 'secondary_asphalt' && /powerhouse|switchyard/i.test(road.id)

  const isRuttedCountryLane = (road: RoadOverlayPolyline): boolean =>
    road.style === 'earth_footpath' ||
    (road.style === 'secondary_asphalt' && !isHeavyHydroIndustrialRoad(road))

  // Helper: resamples a polyline at ~2.0m intervals with smoothed left-normals and paints
  // Ref 7 (Kiki's Delivery Service) rutted two-track country lanes:
  // two warm sandy-ochre wheel/foot tracks (#dfcf9e / #c8b482) separated by a lush central
  // crown strip of short green clover/grass (#5aa438) and feathered gouache edges!
  const paintRuttedCountryLane = (road: RoadOverlayPolyline, seedIdx: number): void => {
    const pts = road.points
    if (pts.length < 2) return

    interface LaneStation {
      x: number
      z: number
      nx: number
      nz: number
      s: number
    }

    const cum: number[] = [0]
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
      cum.push(cum[i - 1] + d)
    }
    const totalLen = cum[cum.length - 1]
    if (totalLen < 1.0) return

    const stepM = 2.0
    const count = Math.max(2, Math.ceil(totalLen / stepM) + 1)
    const stations: LaneStation[] = []
    let seg = 0
    for (let k = 0; k < count; k++) {
      const s = (k / (count - 1)) * totalLen
      while (seg < pts.length - 2 && cum[seg + 1] < s) seg++
      const segLen = Math.max(1e-4, cum[seg + 1] - cum[seg])
      const t = Math.max(0, Math.min(1, (s - cum[seg]) / segLen))
      const x = pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * t
      const z = pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * t
      const tx = (pts[seg + 1][0] - pts[seg][0]) / segLen
      const tz = (pts[seg + 1][1] - pts[seg][1]) / segLen
      stations.push({ x, z, nx: -tz, nz: tx, s })
    }

    // Smooth station normals so curved hillside switchbacks never pinch
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 1; k < stations.length - 1; k++) {
        const ax = stations[k - 1].nx + 2.0 * stations[k].nx + stations[k + 1].nx
        const az = stations[k - 1].nz + 2.0 * stations[k].nz + stations[k + 1].nz
        const len = Math.max(1e-4, Math.hypot(ax, az))
        stations[k].nx = ax / len
        stations[k].nz = az / len
      }
    }

    const laneW = Math.max(3.2, road.widthM)
    const shoulderM = road.shoulderM ?? 1.8
    const trackSepM = laneW * 0.275
    const seed = seedIdx * 9.73 + 2.41

    const leftTrack: Array<readonly [number, number]> = []
    const rightTrack: Array<readonly [number, number]> = []
    const centerCrown: Array<readonly [number, number]> = []

    for (let k = 0; k < stations.length; k++) {
      const st = stations[k]
      const wL = (sampleCpuGouacheFbm(st.s * 0.085 + seed, 1.7) - 0.5) * (laneW * 0.065)
      const wR = (sampleCpuGouacheFbm(st.s * 0.085 - seed, 6.3) - 0.5) * (laneW * 0.065)
      const wC =
        0.5 * (wL + wR) + (sampleCpuGouacheFbm(st.s * 0.14 + seed, 11.1) - 0.5) * (laneW * 0.045)

      leftTrack.push([st.x + st.nx * (trackSepM + wL), st.z + st.nz * (trackSepM + wL)])
      rightTrack.push([st.x - st.nx * (trackSepM - wR), st.z - st.nz * (trackSepM - wR)])
      centerCrown.push([st.x + st.nx * wC, st.z + st.nz * wC])
    }

    ctx.save()

    // A. Feathered gouache outer sandy-clover margin settling into hillside grass
    ctx.strokeStyle = '#c8b482'
    ctx.globalAlpha = 0.30
    ctx.lineWidth = (laneW + shoulderM * 1.45) * pxPerMeter
    strokeSmoothPolyline(pts)

    ctx.strokeStyle = '#5aa438'
    ctx.globalAlpha = 0.62
    ctx.lineWidth = laneW * 1.04 * pxPerMeter
    strokeSmoothPolyline(pts)

    // B. Two warm sandy-ochre wheel/foot tracks (#c8b482 compacted ochre base + #dfcf9e sunlit sandy track)
    const outerRutPx = Math.max(2.4, laneW * 0.33 * pxPerMeter)
    const innerSandPx = Math.max(1.6, laneW * 0.20 * pxPerMeter)

    ctx.strokeStyle = '#c8b482'
    ctx.globalAlpha = 0.94
    ctx.lineWidth = outerRutPx
    strokeSmoothPolyline(leftTrack)
    strokeSmoothPolyline(rightTrack)

    ctx.strokeStyle = '#dfcf9e'
    ctx.globalAlpha = 0.96
    ctx.lineWidth = innerSandPx
    strokeSmoothPolyline(leftTrack)
    strokeSmoothPolyline(rightTrack)

    // Hand-painted sandy gouache brush dabs along both wheel tracks for authentic painterly variation
    for (let k = 0; k < stations.length; k += 2) {
      const st = stations[k]
      const fn = sampleCpuGouacheFbm(st.x * 0.19 + seed, st.z * 0.19 - seed)
      const dabR = Math.max(1.2, laneW * (0.09 + fn * 0.07) * pxPerMeter)
      ctx.fillStyle = fn > 0.5 ? '#e6d8ab' : '#c8b482'
      ctx.globalAlpha = 0.42
      const lx = toCanvasX(leftTrack[k][0])
      const ly = toCanvasY(leftTrack[k][1])
      const rx = toCanvasX(rightTrack[k][0])
      const ry = toCanvasY(rightTrack[k][1])
      ctx.beginPath()
      ctx.arc(lx, ly, dabR, 0, Math.PI * 2)
      ctx.arc(rx, ry, dabR * 0.94, 0, Math.PI * 2)
      ctx.fill()
    }

    // C. Lush central crown strip of short green clover/grass (#5aa438) separating the two tracks!
    ctx.strokeStyle = '#5aa438'
    ctx.globalAlpha = 0.95
    ctx.lineWidth = Math.max(2.0, laneW * 0.25 * pxPerMeter)
    strokeSmoothPolyline(centerCrown)

    ctx.strokeStyle = '#72ba44'
    ctx.globalAlpha = 0.68
    ctx.lineWidth = Math.max(1.1, laneW * 0.125 * pxPerMeter)
    strokeSmoothPolyline(centerCrown)

    // Organic clover tufts nibbling gently across the central crown & outer rut margins (Ref 7 signature!)
    for (let k = 0; k < stations.length; k++) {
      const st = stations[k]
      const nA = sampleCpuGouacheFbm(st.s * 0.31 + seed, 3.9)
      const nB = sampleCpuGouacheFbm(st.s * 0.27 - seed, 8.2)
      const cR = Math.max(1.1, laneW * (0.075 + nA * 0.065) * pxPerMeter)
      const crownJit = (nB - 0.5) * laneW * 0.14
      const cx = toCanvasX(centerCrown[k][0] + st.nx * crownJit)
      const cy = toCanvasY(centerCrown[k][1] + st.nz * crownJit)
      ctx.fillStyle = nA > 0.52 ? '#5aa438' : '#4a9130'
      ctx.globalAlpha = 0.78
      ctx.beginPath()
      ctx.arc(cx, cy, cR, 0, Math.PI * 2)
      ctx.fill()

      // Feathered outer grass-edge tufts along left & right shoulders
      const outerOff = laneW * (0.44 + (nB - 0.5) * 0.12)
      const oxL = toCanvasX(st.x + st.nx * outerOff)
      const oyL = toCanvasY(st.z + st.nz * outerOff)
      const oxR = toCanvasX(st.x - st.nx * outerOff)
      const oyR = toCanvasY(st.z - st.nz * outerOff)
      ctx.fillStyle = '#5aa438'
      ctx.globalAlpha = 0.48
      ctx.beginPath()
      ctx.arc(oxL, oyL, cR * 0.95, 0, Math.PI * 2)
      ctx.arc(oxR, oyR, cR * 0.95, 0, Math.PI * 2)
      ctx.fill()
    }

    // Soft outer-margin grass cutouts so country lanes dissolve organically into turf
    ctx.globalCompositeOperation = 'destination-out'
    for (let k = 0; k < stations.length; k += 2) {
      const st = stations[k]
      const fn = sampleCpuGouacheFbm(st.s * 0.23 + seed * 0.7, 14.5)
      const cutOff = laneW * (0.54 + fn * 0.16)
      const cutR = Math.max(1.4, laneW * (0.11 + fn * 0.08) * pxPerMeter)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)'
      ctx.beginPath()
      ctx.arc(toCanvasX(st.x + st.nx * cutOff), toCanvasY(st.z + st.nz * cutOff), cutR, 0, Math.PI * 2)
      ctx.arc(toCanvasX(st.x - st.nx * cutOff), toCanvasY(st.z - st.nz * cutOff), cutR, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.restore()
  }

  // 2. Warm Sandy-Ochre Gouache Trail Margins (`#dfcf9e` / `#c8b482`) for paved highways, cobbles & hydro roads
  for (const road of roads) {
    if (isRuttedCountryLane(road)) continue
    const shoulderM = road.shoulderM ?? 2.4
    const outerFeatherPx = (road.widthM + shoulderM * 2.8) * pxPerMeter
    const midShoulderPx = (road.widthM + shoulderM * 1.45) * pxPerMeter

    ctx.save()
    ctx.strokeStyle = '#dfcf9e'
    ctx.globalAlpha = 0.28
    ctx.lineWidth = outerFeatherPx
    strokeSmoothPolyline(road.points)

    ctx.strokeStyle = '#c8b482'
    ctx.globalAlpha = 0.62
    ctx.lineWidth = midShoulderPx
    strokeSmoothPolyline(road.points)
    ctx.restore()
  }

  // 3. Rutted Two-Track Country Lanes (Ref 7 Kiki) on Unpaved & Secondary Village Paths
  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const road = roads[rIdx]
    if (!isRuttedCountryLane(road)) continue
    paintRuttedCountryLane(road, rIdx + 1)
  }

  // 3B. Dressed Sandstone Cobble Aprons & Dam Crest Corridors
  for (const road of roads) {
    if (road.style !== 'cobble_apron') continue
    ctx.save()
    ctx.strokeStyle = KAZUO_OGA_PALETTE.sandstoneCobble
    ctx.globalAlpha = 0.94
    ctx.lineWidth = road.widthM * pxPerMeter
    strokeSmoothPolyline(road.points)

    ctx.strokeStyle = '#d4bfa0'
    ctx.globalAlpha = 0.42
    ctx.lineWidth = road.widthM * 0.48 * pxPerMeter
    strokeSmoothPolyline(road.points)
    ctx.restore()
  }

  // 4. Weathered Blue-Grey Slate Asphalt (`#4a5058`) on Primary `QL279` & Heavy Hydro Access Roads
  for (const road of roads) {
    if (road.style !== 'ql279_highway' && !isHeavyHydroIndustrialRoad(road)) continue
    ctx.save()
    ctx.strokeStyle = KAZUO_OGA_PALETTE.weatheredAsphalt
    ctx.globalAlpha = 0.98
    ctx.lineWidth = road.widthM * pxPerMeter
    strokeSmoothPolyline(road.points)

    // Subtle sun-warmed slate tire-track crown variation (painterly gouache look)
    ctx.strokeStyle = '#565d66'
    ctx.globalAlpha = 0.48
    ctx.lineWidth = road.widthM * 0.62 * pxPerMeter
    strokeSmoothPolyline(road.points)
    ctx.restore()
  }

  // 5. Crisp Muted Cream Markings (`#e6dfd0`) on Primary `QL279` Corridor
  for (const road of roads) {
    if (road.style !== 'ql279_highway') continue
    ctx.save()
    // Soft worn cream edge lines (carved out by inner asphalt pass)
    ctx.strokeStyle = KAZUO_OGA_PALETTE.creamMarking
    ctx.globalAlpha = 0.64
    ctx.lineWidth = road.widthM * 0.84 * pxPerMeter
    strokeSmoothPolyline(road.points)

    ctx.strokeStyle = KAZUO_OGA_PALETTE.weatheredAsphalt
    ctx.globalAlpha = 0.98
    ctx.lineWidth = road.widthM * 0.74 * pxPerMeter
    strokeSmoothPolyline(road.points)

    // Dashed muted cream centerline
    ctx.strokeStyle = KAZUO_OGA_PALETTE.creamMarking
    ctx.globalAlpha = 0.82
    ctx.lineCap = 'butt'
    ctx.lineWidth = Math.max(1.5, 0.24 * pxPerMeter)
    ctx.setLineDash([5.2 * pxPerMeter, 4.6 * pxPerMeter])
    strokeSmoothPolyline(road.points)
    ctx.restore()
  }
}

/**
 * Appends dry-land pastoral village & riverside two-track country footpaths (Ref 7 Kiki)
 * when callers pass only primary/secondary road corridors (e.g., WorldAssembly.roadOverlays),
 * validating every waypoint & midpoint strictly clear of reservoir and tailrace water.
 */
function augmentWithDryPastoralCountryTrails(
  terrain: NaHangTerrainAccess,
  roads: ReadonlyArray<RoadOverlayPolyline>
): ReadonlyArray<RoadOverlayPolyline> {
  if (roads.some((r) => r.style === 'earth_footpath')) {
    return roads
  }

  const sx = terrain.worldWidthM / 1440.0
  const sz = terrain.worldDepthM / 1120.0
  const halfW = terrain.worldWidthM * 0.5 - 12.0
  const halfD = terrain.worldDepthM * 0.5 - 12.0

  const isDryPoint = (x: number, z: number): boolean => {
    if (Math.abs(x) > halfW || Math.abs(z) > halfD) return false
    if (terrain.isReservoirWater(x, z) || terrain.isTailraceWater(x, z)) return false
    return true
  }

  const candidates: ReadonlyArray<{
    id: string
    widthM: number
    pts: ReadonlyArray<readonly [number, number]>
  }> = [
    {
      id: 'tay_craft_to_watermill_country_lane',
      widthM: 3.8,
      pts: [
        [-556 * sx, 294 * sz],
        [-578 * sx, 274 * sz],
        [-598 * sx, 254 * sz],
        [-615 * sx, 240 * sz],
      ],
    },
    {
      id: 'tay_south_meadow_orchard_lane',
      widthM: 3.6,
      pts: [
        [-362 * sx, 338 * sz],
        [-396 * sx, 348 * sz],
        [-430 * sx, 355 * sz],
      ],
    },
    {
      id: 'la_ca_quan_riverside_clover_lane',
      widthM: 3.5,
      pts: [
        [-498 * sx, 296 * sz],
        [-526 * sx, 314 * sz],
        [-552 * sx, 332 * sz],
      ],
    },
  ]

  const extras: RoadOverlayPolyline[] = []
  for (const cand of candidates) {
    let valid = true
    for (let i = 0; i < cand.pts.length; i++) {
      const [px, pz] = cand.pts[i]
      if (!isDryPoint(px, pz)) {
        valid = false
        break
      }
      if (i > 0) {
        const [ax, az] = cand.pts[i - 1]
        if (!isDryPoint(0.5 * (ax + px), 0.5 * (az + pz))) {
          valid = false
          break
        }
      }
    }
    if (valid) {
      extras.push({
        id: cand.id,
        style: 'earth_footpath',
        widthM: cand.widthM,
        shoulderM: 1.5,
        points: cand.pts,
      })
    }
  }

  return extras.length > 0 ? [...roads, ...extras] : roads
}

function createRoadOverlayTexture(
  worldWidthM: number,
  worldDepthM: number,
  roads: ReadonlyArray<RoadOverlayPolyline>,
  courtyards: ReadonlyArray<CourtyardOverlayPatch>
): { texture: THREE.Texture; canvas: HTMLCanvasElement | null } {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = ROAD_CANVAS_RES
    canvas.height = ROAD_CANVAS_RES
    const ctx = canvas.getContext('2d')
    if (ctx) {
      paintRoadOverlayCanvas(ctx, ROAD_CANVAS_RES, worldWidthM, worldDepthM, roads, courtyards)
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.wrapS = THREE.ClampToEdgeWrapping
      tex.wrapT = THREE.ClampToEdgeWrapping
      tex.anisotropy = 8
      tex.needsUpdate = true
      return { texture: tex, canvas }
    }
  }

  // Headless / JSDOM fallback transparent texture so unit tests pass cleanly
  const data = new Uint8Array(4 * 4 * 4)
  const fallback = new THREE.DataTexture(data, 4, 4, THREE.RGBAFormat)
  fallback.colorSpace = THREE.SRGBColorSpace
  fallback.needsUpdate = true
  return { texture: fallback, canvas: null }
}

/**
 * Natural outer DEM ridge continuation if `terrain.getSkirtTerrainHeight` is not provided:
 * preserves open NE reservoir waters and SW downstream valley while continuing soft Tuyên Quang
 * limestone mountain ridges into directional Mie horizon mist (ZERO synthetic vertical walls!).
 */
function sampleHorizonSkirtHeight(terrain: NaHangTerrainAccess, x: number, z: number): number {
  // Always call blended `terrain.getTerrainHeight(x, z)` when a real skirt DEM is wired in,
  // preserving the 0..90m quintic collar blend (0.00m perimeter seam!) instead of raw unblended skirt heights.
  if (terrain.getSkirtTerrainHeight) {
    return terrain.getTerrainHeight(x, z)
  }

  const halfW = terrain.worldWidthM * 0.5
  const halfD = terrain.worldDepthM * 0.5
  const clampedX = Math.max(-halfW, Math.min(halfW, x))
  const clampedZ = Math.max(-halfD, Math.min(halfD, z))
  const edgeY = terrain.getTerrainHeight(clampedX, clampedZ)

  const dx = Math.max(0.0, Math.abs(x) - halfW)
  const dz = Math.max(0.0, Math.abs(z) - halfD)
  const outDist = Math.hypot(dx, dz)

  const s = Math.min(1.0, outDist / 260.0)
  const quintic = s * s * s * (s * (s * 6.0 - 15.0) + 10.0)

  // Keep reservoir & tailrace channels open toward the horizon
  if (terrain.isReservoirWater(clampedX, clampedZ)) {
    const gentleShoal = (sampleCpuGouacheFbm(x * 0.0022, z * 0.0022) - 0.52) * 18.0
    return edgeY + quintic * Math.min(2.0, gentleShoal)
  }
  if (terrain.isTailraceWater(clampedX, clampedZ)) {
    return edgeY - quintic * 1.5
  }

  const macroRidge = sampleCpuGouacheFbm(x * 0.0016 + 3.1, z * 0.0016 - 5.4)
  const secondarySaddle = sampleCpuGouacheFbm(x * 0.0042 - 9.2, z * 0.0042 + 2.7)
  const ridgeLift = (macroRidge - 0.34) * 115.0 + (secondarySaddle - 0.45) * 38.0
  const farSettle = Math.max(0.25, 1.0 - Math.max(0.0, outDist - 850.0) / 1400.0)

  return Math.max(terrain.tailraceWaterY - 6.0, edgeY + quintic * ridgeLift * farSettle)
}

/**
 * Smooths sharp low-poly pyramid teeth on distant outer skirt ridges while keeping the inner
 * core-to-skirt collar 100% exact (`0.00m` seam jump).
 */
function sampleSmoothedHorizonSkirtHeight(
  terrain: NaHangTerrainAccess,
  x: number,
  z: number,
  radialT: number
): number {
  const centerY = sampleHorizonSkirtHeight(terrain, x, z)
  if (radialT <= 0.06) return centerY
  const smoothWeight = Math.min(1.0, (radialT - 0.06) / 0.24)
  const span = 14.0 + radialT * 26.0
  const avgY =
    (centerY * 2.0 +
      sampleHorizonSkirtHeight(terrain, x - span, z) +
      sampleHorizonSkirtHeight(terrain, x + span, z) +
      sampleHorizonSkirtHeight(terrain, x, z - span) +
      sampleHorizonSkirtHeight(terrain, x, z + span)) /
    6.0
  return centerY + (avgY - centerY) * smoothWeight * 0.72
}

function computeHeightRange(terrain: NaHangTerrainAccess): { minH: number; spanH: number } {
  const minH = terrain.tailraceWaterY
  const spanH = Math.max(80.0, (terrain.reservoirWaterY - terrain.tailraceWaterY) * 3.2)
  return { minH, spanH }
}

function buildCoreTerrainGeometry(terrain: NaHangTerrainAccess): THREE.BufferGeometry {
  const width = terrain.worldWidthM
  const depth = terrain.worldDepthM
  const geom = new THREE.PlaneGeometry(width, depth, CORE_SEGMENTS_X, CORE_SEGMENTS_Z)
  geom.rotateX(-Math.PI / 2)

  const posAttr = geom.attributes.position as THREE.BufferAttribute
  const normAttr = geom.attributes.normal as THREE.BufferAttribute
  const vertexCount = posAttr.count

  const biomeA = new Float32Array(vertexCount * 4)
  const biomeB = new Float32Array(vertexCount * 4)
  const stepX = width / CORE_SEGMENTS_X
  const stepZ = depth / CORE_SEGMENTS_Z
  const { minH, spanH } = computeHeightRange(terrain)

  for (let i = 0; i < vertexCount; i++) {
    const x = posAttr.getX(i)
    const z = posAttr.getZ(i)
    const y = terrain.getTerrainHeight(x, z)
    posAttr.setY(i, y)

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    normAttr.setXYZ(i, n.x, n.y, n.z)

    // Central-difference Laplacian curvature (+convex sunlit shoulder, -concave mossy hollow)
    const hL = terrain.getTerrainHeight(x - stepX, z)
    const hR = terrain.getTerrainHeight(x + stepX, z)
    const hD = terrain.getTerrainHeight(x, z - stepZ)
    const hU = terrain.getTerrainHeight(x, z + stepZ)
    const laplacian = 4.0 * y - (hL + hR + hD + hU)
    const curvature = Math.max(-1.0, Math.min(1.0, laplacian * 0.22))
    const elevNorm = Math.max(0.0, Math.min(1.5, (y - minH) / spanH))

    const b = terrain.getBiomeSample(x, z)
    const shoreProbe = 9.0
    const nearWater =
      b.water > 0.05 ||
      terrain.isReservoirWater(x + shoreProbe, z) ||
      terrain.isReservoirWater(x - shoreProbe, z) ||
      terrain.isReservoirWater(x, z + shoreProbe) ||
      terrain.isReservoirWater(x, z - shoreProbe) ||
      terrain.isTailraceWater(x + shoreProbe, z) ||
      terrain.isTailraceWater(x - shoreProbe, z) ||
      terrain.isTailraceWater(x, z + shoreProbe) ||
      terrain.isTailraceWater(x, z - shoreProbe)
        ? 1.0
        : 0.0

    const i4 = i * 4
    biomeA[i4] = b.forest
    biomeA[i4 + 1] = b.meadow
    biomeA[i4 + 2] = b.rock
    biomeA[i4 + 3] = b.built

    biomeB[i4] = nearWater
    biomeB[i4 + 1] = b.ndvi
    biomeB[i4 + 2] = curvature
    biomeB[i4 + 3] = elevNorm
  }

  geom.setAttribute('aBiomeA', new THREE.BufferAttribute(biomeA, 4))
  geom.setAttribute('aBiomeB', new THREE.BufferAttribute(biomeB, 4))
  geom.computeBoundingBox()
  geom.computeBoundingSphere()

  return geom
}

/**
 * Builds a seamless `128×128` annular rectangular DEM skirt extending from just inside the core
 * perimeter (`-0.10m` tucked seam rising to `0.000m` on the exact core edge) out to `±skirtHalfExtentM`.
 * Zero T-junction cracks, zero interior overdraw, and zero synthetic vertical walls.
 */
function buildHorizonSkirtGeometry(
  terrain: NaHangTerrainAccess,
  skirtHalfExtentM: number
): THREE.BufferGeometry {
  const halfW = terrain.worldWidthM * 0.5
  const halfD = terrain.worldDepthM * 0.5
  const innerW = Math.max(20.0, halfW - 10.0)
  const innerD = Math.max(20.0, halfD - 10.0)
  const outerW = Math.max(halfW + 300.0, skirtHalfExtentM)
  const outerD = Math.max(halfD + 300.0, skirtHalfExtentM)

  const cols = SKIRT_SEGMENTS_PERIMETER + 1
  const rows = SKIRT_SEGMENTS_RADIAL + 1
  const vertCount = cols * rows

  const positions = new Float32Array(vertCount * 3)
  const normals = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const biomeA = new Float32Array(vertCount * 4)
  const biomeB = new Float32Array(vertCount * 4)
  const { minH, spanH } = computeHeightRange(terrain)

  // Map perimeter parameter p in [0, 1] onto unit square boundary [-1, 1]^2
  const perimeterSquare = (p: number): [number, number] => {
    const t = ((p % 1.0) + 1.0) % 1.0
    const s = t * 4.0
    if (s < 1.0) return [-1.0 + 2.0 * s, -1.0]
    if (s < 2.0) return [1.0, -1.0 + 2.0 * (s - 1.0)]
    if (s < 3.0) return [1.0 - 2.0 * (s - 2.0), 1.0]
    return [-1.0, 1.0 - 2.0 * (s - 3.0)]
  }

  for (let r = 0; r < rows; r++) {
    const v = r / SKIRT_SEGMENTS_RADIAL
    // Quadratic radial progression: fine spacing at core seam, wider toward 1850m horizon
    const radialT = v * (0.38 + 0.62 * v)
    const ringHalfW = innerW + (outerW - innerW) * radialT
    const ringHalfD = innerD + (outerD - innerD) * radialT
    // Tuck innermost overlap row slightly under core terrain (-0.12m -> 0.0m) for crack-free stitch
    const seamTuck = r === 0 ? -0.14 : r === 1 ? -0.02 : 0.0

    for (let c = 0; c < cols; c++) {
      const u = c / SKIRT_SEGMENTS_PERIMETER
      const [sqX, sqZ] = perimeterSquare(u)
      const x = sqX * ringHalfW
      const z = sqZ * ringHalfD

      const insideCore = Math.abs(x) <= halfW && Math.abs(z) <= halfD
      const y =
        (insideCore
          ? terrain.getTerrainHeight(x, z)
          : sampleSmoothedHorizonSkirtHeight(terrain, x, z, radialT)) + seamTuck

      // Finite-difference normal on blended skirt surface
      const eps = 6.0 + radialT * 8.0
      const hL =
        Math.abs(x - eps) <= halfW && Math.abs(z) <= halfD
          ? terrain.getTerrainHeight(x - eps, z)
          : sampleSmoothedHorizonSkirtHeight(terrain, x - eps, z, radialT)
      const hR =
        Math.abs(x + eps) <= halfW && Math.abs(z) <= halfD
          ? terrain.getTerrainHeight(x + eps, z)
          : sampleSmoothedHorizonSkirtHeight(terrain, x + eps, z, radialT)
      const hD =
        Math.abs(x) <= halfW && Math.abs(z - eps) <= halfD
          ? terrain.getTerrainHeight(x, z - eps)
          : sampleSmoothedHorizonSkirtHeight(terrain, x, z - eps, radialT)
      const hU =
        Math.abs(x) <= halfW && Math.abs(z + eps) <= halfD
          ? terrain.getTerrainHeight(x, z + eps)
          : sampleSmoothedHorizonSkirtHeight(terrain, x, z + eps, radialT)

      _tmpNormal2.set(hL - hR, 2.0 * eps, hD - hU).normalize()

      const idx = r * cols + c
      const i3 = idx * 3
      positions[i3] = x
      positions[i3 + 1] = y
      positions[i3 + 2] = z

      normals[i3] = _tmpNormal2.x
      normals[i3 + 1] = _tmpNormal2.y
      normals[i3 + 2] = _tmpNormal2.z

      const i2 = idx * 2
      uvs[i2] = u
      uvs[i2 + 1] = v

      const clampedX = Math.max(-halfW, Math.min(halfW, x))
      const clampedZ = Math.max(-halfD, Math.min(halfD, z))
      const edgeBiome = terrain.getBiomeSample(clampedX, clampedZ)
      const slope = 1.0 - _tmpNormal2.y
      const curvature = Math.max(-1.0, Math.min(1.0, (4.0 * y - (hL + hR + hD + hU)) * 0.08))
      const elevNorm = Math.max(0.0, Math.min(1.5, (y - minH) / spanH))

      const i4 = idx * 4
      biomeA[i4] = Math.min(1.0, edgeBiome.forest * 0.7 + 0.25)
      biomeA[i4 + 1] = edgeBiome.meadow * 0.5
      biomeA[i4 + 2] = Math.max(edgeBiome.rock * 0.5, slope > 0.48 ? 0.65 : 0.08)
      biomeA[i4 + 3] = 0.0

      biomeB[i4] = edgeBiome.water
      biomeB[i4 + 1] = Math.max(0.55, edgeBiome.ndvi)
      biomeB[i4 + 2] = curvature
      biomeB[i4 + 3] = elevNorm
    }
  }

  const indices = new Uint32Array(SKIRT_SEGMENTS_PERIMETER * SKIRT_SEGMENTS_RADIAL * 6)
  let ptr = 0
  for (let r = 0; r < SKIRT_SEGMENTS_RADIAL; r++) {
    for (let c = 0; c < SKIRT_SEGMENTS_PERIMETER; c++) {
      const a = r * cols + c
      const b = a + 1
      const d = (r + 1) * cols + c
      const e = d + 1
      // Winding for upward-facing (+Y) triangles
      indices[ptr++] = a
      indices[ptr++] = b
      indices[ptr++] = d
      indices[ptr++] = b
      indices[ptr++] = e
      indices[ptr++] = d
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.setAttribute('aBiomeA', new THREE.BufferAttribute(biomeA, 4))
  geom.setAttribute('aBiomeB', new THREE.BufferAttribute(biomeB, 4))
  geom.setIndex(new THREE.BufferAttribute(indices, 1))
  geom.computeBoundingBox()
  geom.computeBoundingSphere()

  return geom
}

const TERRAIN_SHARED_HELPERS_GLSL = /* glsl */ `
        // Exact derivative-free 3x3 cellular Voronoi for triplanar jointed karst cliff pillars & fissures
        // (1:1 parity with Unity GhibliTerrain.shader; baked once at boot for skirt/far terrain!)
        void ghibliCliffVoronoi(
          vec2 p,
          float jitter,
          out float outEdgeDist,
          out float outCellHash,
          out vec2 outGrad
        ) {
          vec2 ip = floor(p);
          vec2 fp = fract(p);
          float d1 = 8.0;
          float d2 = 8.0;
          float bestHash = 0.5;
          vec2 bestVec = vec2(0.0);
          for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
              vec2 nb = vec2(float(i), float(j));
              vec2 cid = ip + nb;
              float hx = ghibliHash21(cid + vec2(3.7, 11.3));
              float hy = ghibliHash21(cid + vec2(17.9, 5.1));
              vec2 pt = nb + vec2(0.5) + (vec2(hx, hy) - 0.5) * jitter;
              vec2 diff = pt - fp;
              float d = length(diff);
              if (d < d1) {
                d2 = d1;
                d1 = d;
                bestHash = hx;
                bestVec = diff;
              } else if (d < d2) {
                d2 = d;
              }
            }
          }
          outEdgeDist = d2 - d1;
          outCellHash = bestHash;
          outGrad = bestVec / max(d1, 0.05);
        }

        float sampleTriplanarKarstStrata(vec3 worldPos, vec3 absN, float macroBrush) {
          vec3 wTri = pow(max(absN, vec3(0.001)), vec3(4.0));
          wTri /= max(wTri.x + wTri.y + wTri.z, 0.0001);
          float sx = ghibliFbm2D(vec2(worldPos.z * 0.055 + macroBrush * 1.4, worldPos.y * 0.14));
          float sy = ghibliFbm2D(worldPos.xz * 0.065 + vec2(macroBrush * 1.2, -macroBrush * 0.9));
          float sz = ghibliFbm2D(vec2(worldPos.x * 0.055 - macroBrush * 1.4 + 4.3, worldPos.y * 0.14));
          return sx * wTri.x + sy * wTri.y + sz * wTri.z;
        }

        // Perceptual sRGB-space saturation ceiling so Kazuo Oga greens (#a6cf52 / #479c4f)
        // stay radiant and lush without ever hitting synthetic #00ff00 neon!
        vec3 clampTerrainGouacheSaturation(vec3 linearRgb, float maxPerceptualSat) {
          vec3 srgbApprox = sqrt(max(linearRgb, vec3(0.0)));
          float maxC = max(srgbApprox.r, max(srgbApprox.g, srgbApprox.b));
          float minC = min(srgbApprox.r, min(srgbApprox.g, srgbApprox.b));
          float sat = (maxC - minC) / max(maxC, 0.0001);
          if (sat <= maxPerceptualSat) return linearRgb;
          float luma = dot(srgbApprox, vec3(0.299, 0.587, 0.114));
          vec3 clampedSrgb = mix(vec3(luma), srgbApprox, maxPerceptualSat / sat);
          return clampedSrgb * clampedSrgb;
        }
`

function buildTerrainPaletteUniforms(
  terrain: NaHangTerrainAccess,
  roadOverlayTexture: THREE.Texture,
  isSkirt: boolean,
  skirtHalfExtentM: number
): Record<string, THREE.IUniform> {
  return {
    uWorldSize: { value: new THREE.Vector2(terrain.worldWidthM, terrain.worldDepthM) },
    uSkirtHalfExtent: { value: skirtHalfExtentM },
    uSkirtFactor: { value: isSkirt ? 1.0 : 0.0 },
    uReservoirY: { value: terrain.reservoirWaterY },
    uTailraceY: { value: terrain.tailraceWaterY },
    uRoadOverlayMap: { value: roadOverlayTexture },
    uBakeSpan: {
      value: isSkirt
        ? new THREE.Vector2(skirtHalfExtentM * 2.0, skirtHalfExtentM * 2.0)
        : new THREE.Vector2(terrain.worldWidthM, terrain.worldDepthM),
    },
    // Authentic vibrant Kazuo Oga gouache pigments (*Totoro* / *Mononoke* / *The Wind Rises*)
    uColGoldenChartreuse: { value: new THREE.Color('#a6cf52') },
    uColSpringMeadow: { value: new THREE.Color('#8bc44a') },
    uColRichMoss: { value: new THREE.Color('#479c4f') },
    uColDeepViridian: { value: new THREE.Color('#348552') },
    uColStrawOchre: { value: new THREE.Color('#e2ca68') },
    uColWildflowerButter: { value: new THREE.Color('#fae478') },
    uColBuffLimestone: { value: new THREE.Color('#ead2a8') },
    uColWarmOchreCliff: { value: new THREE.Color('#dfa96c') },
    uColSiennaStrata: { value: new THREE.Color('#c98852') },
    uColSlateIndigo: { value: new THREE.Color('#48798a') },
    uColOchreBank: { value: new THREE.Color('#d8aa72') },
    uColGustCrestSheen: { value: new THREE.Color('#dcefa0') },
    uGustCrestSheenStrength: { value: 0.34 },
    uKomorebiDappleScale: { value: 0.14 },
    uColKomorebiSunlit: { value: new THREE.Color('#e8f28d') },
    uColKomorebiShade: { value: new THREE.Color('#2a5d78') },
    // Ref 6 (Howl's Moving Castle) drifting viridian-cobalt cloud shadows + Ref 7 (Kiki) country lanes
    uColCloudShadowViridian: { value: new THREE.Color('#2c6358') },
    uColCloudShadowCobalt: { value: new THREE.Color('#2d5f8a') },
    uCloudShadowAtten: { value: 0.22 },
    uColCountryTrackSand: { value: new THREE.Color('#dfcf9e') },
    uColCountryTrackOchre: { value: new THREE.Color('#c8b482') },
    uColCountryCloverCrown: { value: new THREE.Color('#5aa438') },
    // Ref 4 (My Neighbor Totoro) irrigated Tày valley-loam & lush spring-crop alluvial benches
    uColAlluvialValleyLoam: { value: new THREE.Color('#9e8458') },
    uColAlluvialSpringCrop: { value: new THREE.Color('#78ba46') },
  }
}

interface KazuoOgaTerrainMaterialHandle {
  material: THREE.MeshStandardMaterial
  uUseBakedAlbedo: { value: number }
  uBakedAlbedoMap: { value: THREE.Texture }
}

/**
 * Multi-band Kazuo Oga gouache terrain shader (`onBeforeCompile`):
 *  - Blends sunlit sage (`#7fa650`), rich moss (`#4f7942`), deep viridian (`#2b5339`),
 *    golden straw-ochre (`#b8a45c`), warm buff limestone (`#b9ae98`), and slate-indigo (`#6c7682`)
 *  - Enforces controlled natural terrain saturation (`S <= 0.52`) and matte finish (`roughness >= 0.84`)
 *  - Injects true-color `uRoadOverlayMap` AFTER `#include <color_fragment>` so roads keep exact pigments
 *  - Supports 1-shot GPU baked static albedo (`uUseBakedAlbedo > 0.5`) with steep-cliff triplanar relief
 *  - Zero `sin(y)` contour zebra stripes; zero neon greens!
 */
function createKazuoOgaTerrainMaterial(
  terrain: NaHangTerrainAccess,
  sharedUniforms: GhibliShaderUniforms,
  roadOverlayTexture: THREE.Texture,
  isSkirt: boolean,
  skirtHalfExtentM: number
): KazuoOgaTerrainMaterialHandle {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.01,
    fog: false,
    name: isSkirt ? 'NaHangHorizonSkirtGouache' : 'NaHangCoreTerrainGouache',
  })

  const uUseBakedAlbedo = { value: 0.0 }
  const uBakedAlbedoMap = { value: getFallbackBakedAlbedoTexture() as THREE.Texture }

  mat.customProgramCacheKey = () => `nahang_terrain_kazuo_oga_v8_${isSkirt ? 'skirt' : 'core'}`

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    Object.assign(
      shader.uniforms,
      buildTerrainPaletteUniforms(terrain, roadOverlayTexture, isSkirt, skirtHalfExtentM)
    )
    shader.uniforms.uUseBakedAlbedo = uUseBakedAlbedo
    shader.uniforms.uBakedAlbedoMap = uBakedAlbedoMap

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec4 aBiomeA;
        attribute vec4 aBiomeB;
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec4 vBiomeA;
        varying vec4 vBiomeB;
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vGhibliWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vGhibliWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vBiomeA = aBiomeA;
        vBiomeB = aBiomeB;
        `
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec4 vBiomeA;
        varying vec4 vBiomeB;

        uniform vec2 uWorldSize;
        uniform float uSkirtHalfExtent;
        uniform float uSkirtFactor;
        uniform float uReservoirY;
        uniform float uTailraceY;
        uniform sampler2D uRoadOverlayMap;
        uniform float uUseBakedAlbedo;
        uniform sampler2D uBakedAlbedoMap;
        uniform vec2 uBakeSpan;

        uniform vec3 uColGoldenChartreuse;
        uniform vec3 uColSpringMeadow;
        uniform vec3 uColRichMoss;
        uniform vec3 uColDeepViridian;
        uniform vec3 uColStrawOchre;
        uniform vec3 uColWildflowerButter;
        uniform vec3 uColBuffLimestone;
        uniform vec3 uColWarmOchreCliff;
        uniform vec3 uColSiennaStrata;
        uniform vec3 uColSlateIndigo;
        uniform vec3 uColOchreBank;
        uniform vec3 uColGustCrestSheen;
        uniform float uGustCrestSheenStrength;
        uniform float uKomorebiDappleScale;
        uniform vec3 uColKomorebiSunlit;
        uniform vec3 uColKomorebiShade;
        uniform vec3 uColCloudShadowViridian;
        uniform vec3 uColCloudShadowCobalt;
        uniform float uCloudShadowAtten;
        uniform vec3 uColCountryTrackSand;
        uniform vec3 uColCountryTrackOchre;
        uniform vec3 uColCountryCloverCrown;
        uniform vec3 uColAlluvialValleyLoam;
        uniform vec3 uColAlluvialSpringCrop;

        ${GHIBLI_COMMON_GLSL}
        ${GHIBLI_WIND_GLSL}
        ${TERRAIN_SHARED_HELPERS_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        float ghibliRoadAlpha = 0.0;
        float ghibliKomorebiSunPool = 0.0;
        float ghibliKomorebiShadePool = 0.0;
        float ghibliCloudShadowMask = 0.0;
        vec3 ghibliCliffPerturbedNormal = normalize(vGhibliWorldNormal);
        #include <color_fragment>
        {
          vec3 nW = normalize(vGhibliWorldNormal);
          float slope = 1.0 - clamp(nW.y, 0.0, 1.0);
          float camDist = length(vGhibliWorldPos - cameraPosition);

          float bForest = clamp(vBiomeA.x, 0.0, 1.0);
          float bMeadow = clamp(vBiomeA.y, 0.0, 1.0);
          float bRock = clamp(vBiomeA.z, 0.0, 1.0);
          float bBuilt = clamp(vBiomeA.w, 0.0, 1.0);
          float bNdvi = clamp(vBiomeB.y, 0.0, 1.0);
          float curvature = clamp(vBiomeB.z, -1.0, 1.0);
          float elevNorm = clamp(vBiomeB.w, 0.0, 1.5);

          float cliffBlend = 0.0;
          float bankMask = 0.0;
          float dabPatch = 0.5;
          float fineCanvas = 0.5;
          vec3 terrainCol = vec3(0.0);

          bool useBakedFastPath =
            uUseBakedAlbedo > 0.5 &&
            slope <= 0.16 &&
            bRock <= 0.04 &&
            (uSkirtFactor > 0.5 || camDist > 120.0);

          if (useBakedFastPath) {
            // 1-TAP GPU-BAKED STATIC ALBEDO FAST PATH (100% of HorizonSkirtMesh + mid/far non-cliff valley floor!)
            // Foreground (<120m roads/wildflowers) & core steep karst cliffs stay 100% live for exact pixel parity.
            vec2 bakedUv = vec2(
              (vGhibliWorldPos.x / uBakeSpan.x) + 0.5,
              0.5 - (vGhibliWorldPos.z / uBakeSpan.y)
            );
            vec4 bakedSample = texture2D(uBakedAlbedoMap, clamp(bakedUv, vec2(0.0002), vec2(0.9998)));
            terrainCol = bakedSample.rgb * bakedSample.rgb;
            ghibliRoadAlpha = bakedSample.a;

            // Keep exact fineCanvas & dabPatch modulation for drifting cloud shadows & meadow gust sheen waves
            dabPatch = ghibliFbm2D(vec2(vGhibliWorldPos.x * 0.13 + vGhibliWorldPos.z * 0.05, vGhibliWorldPos.z * 0.11 - vGhibliWorldPos.x * 0.04));
            fineCanvas = ghibliBrushGrain(vGhibliWorldPos.xz * 0.34 + vec2(vGhibliWorldPos.y * 0.16));

            // Lightweight analytical bankMask for meadow breeze exclusion (0 extra texture taps)
            float nearShore = clamp(vBiomeB.x, 0.0, 1.0);
            if (nearShore > 0.01) {
              float distResShore = abs(vGhibliWorldPos.y - uReservoirY);
              float distTailShore = abs(vGhibliWorldPos.y - uTailraceY);
              float resBankBand = (1.0 - smoothstep(0.2, 2.8, distResShore)) * step(uTailraceY + 8.0, vGhibliWorldPos.y);
              float tailBankBand = 1.0 - smoothstep(0.2, 2.2, distTailShore);
              bankMask = clamp(nearShore * max(resBankBand, tailBankBand) * (1.0 - slope * 0.48) * 0.76, 0.0, 0.72);
            }

            if (uSkirtFactor > 0.5) {
              cliffBlend = clamp(smoothstep(0.24, 0.46, slope) + bRock * 0.62, 0.0, 1.0);
            }
          } else {
            // LIVE PROCEDURAL FALLBACK (used before bakeStaticAlbedo() runs or in headless tests)
            float macroBrush = ghibliFbm2D(vGhibliWorldPos.xz * 0.011);
            float midBrush = ghibliFbm2D(vGhibliWorldPos.xz * 0.045 + vec2(7.3, -4.1));
            dabPatch = ghibliFbm2D(vec2(vGhibliWorldPos.x * 0.13 + vGhibliWorldPos.z * 0.05, vGhibliWorldPos.z * 0.11 - vGhibliWorldPos.x * 0.04));
            fineCanvas = ghibliBrushGrain(vGhibliWorldPos.xz * 0.34 + vec2(vGhibliWorldPos.y * 0.16));

            float sunlitMeadowMix = clamp(
              0.52 + bMeadow * 0.38 + (macroBrush - 0.5) * 0.68 + curvature * 0.24 - bForest * 0.26,
              0.0,
              1.0
            );
            float gouacheDab = smoothstep(0.36, 0.66, dabPatch + (fineCanvas - 0.5) * 0.22);
            vec3 turfAlbedo = mix(uColRichMoss, uColSpringMeadow, clamp(sunlitMeadowMix * 1.15, 0.0, 1.0));
            turfAlbedo = mix(turfAlbedo, uColGoldenChartreuse, clamp((sunlitMeadowMix - 0.22) * 0.95 * (0.62 + 0.55 * gouacheDab), 0.0, 0.92));

            float viridianWeight = clamp(
              bForest * 0.52 + max(0.0, bNdvi - 0.68) * 0.32 + max(0.0, -curvature) * 0.24,
              0.0,
              0.72
            );
            turfAlbedo = mix(turfAlbedo, uColDeepViridian, viridianWeight * (0.52 - 0.18 * gouacheDab));

            float strawWeight = clamp(
              (1.0 - bForest) * 0.22 * max(0.0, midBrush - 0.48) * 2.1 + max(0.0, curvature) * 0.12 + bBuilt * 0.18,
              0.0,
              0.34
            );
            turfAlbedo = mix(turfAlbedo, uColStrawOchre, strawWeight);

            if (slope < 0.28 && bForest < 0.62) {
              float wildflowerCluster = ghibliFbm2D(vGhibliWorldPos.xz * 0.24 + vec2(-11.2, 6.7));
              float wildflowerSpeck = ghibliNoise2D(vGhibliWorldPos.xz * 1.65 + vec2(3.1, -8.4));
              float wildflowerMask =
                (1.0 - smoothstep(0.14, 0.28, slope)) *
                (1.0 - smoothstep(0.28, 0.62, bForest)) *
                smoothstep(0.56, 0.76, wildflowerCluster) *
                smoothstep(0.70, 0.88, wildflowerSpeck);
              turfAlbedo = mix(turfAlbedo, uColWildflowerButter, wildflowerMask * 0.68);
            }

            if (uSkirtFactor < 0.5 && slope < 0.17) {
              float relValleyY = vGhibliWorldPos.y - uTailraceY;
              float alluvialElevMask =
                smoothstep(1.8, 4.2, relValleyY) * (1.0 - smoothstep(19.5, 25.5, relValleyY));
              float alluvialSlopeMask = 1.0 - smoothstep(0.055, 0.165, slope);
              float alluvialBiomeMask =
                smoothstep(0.30, 0.66, bMeadow) *
                (1.0 - smoothstep(0.38, 0.68, bForest)) *
                (1.0 - smoothstep(0.06, 0.24, bBuilt)) *
                (1.0 - smoothstep(0.08, 0.26, bRock));
              float alluvialMask = alluvialElevMask * alluvialSlopeMask * alluvialBiomeMask;
              if (alluvialMask > 0.005) {
                float loamPatch = ghibliFbm2D(vGhibliWorldPos.xz * 0.062 + vec2(-5.4, 8.9));
                float furrowBrush = ghibliBrushGrain(
                  vec2(
                    vGhibliWorldPos.x * 0.48 + vGhibliWorldPos.z * 0.18,
                    vGhibliWorldPos.z * 0.44 - vGhibliWorldPos.x * 0.18
                  )
                );
                float hollowMoisture = clamp(
                  0.42 - curvature * 0.45 + (0.5 - midBrush) * 0.28,
                  0.0,
                  1.0
                );
                float loamDab =
                  smoothstep(0.44, 0.76, loamPatch + (furrowBrush - 0.5) * 0.20) *
                  (0.48 + 0.52 * hollowMoisture);
                vec3 fertileCropBase = mix(
                  uColAlluvialSpringCrop,
                  mix(uColSpringMeadow, uColGoldenChartreuse, 0.34),
                  gouacheDab * 0.46
                );
                vec3 irrigatedAlluvial = mix(
                  fertileCropBase,
                  uColAlluvialValleyLoam,
                  loamDab * 0.44
                );
                irrigatedAlluvial *= 0.96 + 0.07 * furrowBrush - 0.04 * hollowMoisture;
                turfAlbedo = mix(turfAlbedo, irrigatedAlluvial, alluvialMask * 0.58);
              }
            }

            terrainCol = turfAlbedo;
            if (slope > 0.16 || bRock > 0.04) {
              vec3 absN = abs(nW);
              float medCliffFade = 1.0 - smoothstep(180.0, 340.0, camDist);
              float fineCliffFade = 1.0 - smoothstep(55.0, 145.0, camDist);
              float strata = sampleTriplanarKarstStrata(vGhibliWorldPos, absN, macroBrush);

              vec2 horizPow = pow(max(absN.xz, vec2(0.001)), vec2(4.0));
              float horizNorm = max(0.0001, horizPow.x + horizPow.y);
              float wxCliff = horizPow.x / horizNorm;
              float wzCliff = horizPow.y / horizNorm;

              float bedTilt = vGhibliWorldPos.x * 0.036 - vGhibliWorldPos.z * 0.031 + (macroBrush - 0.5) * 2.75;
              float bedCoord = vGhibliWorldPos.y * 0.30 + bedTilt + (strata - 0.5) * 1.08;
              float bedIdx = floor(bedCoord);
              float bedFrac = fract(bedCoord);
              float bedHash = ghibliHash21(vec2(bedIdx, 17.3));

              float subCoord = bedCoord * 2.65 + (dabPatch - 0.5) * 0.58;
              float subFrac = fract(subCoord);

              float majorUnderhang = 1.0 - smoothstep(0.015, 0.175, bedFrac);
              float minorUnderhang = (1.0 - smoothstep(0.020, 0.195, subFrac)) * medCliffFade;
              float ledgeUnderhang = clamp(majorUnderhang + minorUnderhang * 0.48, 0.0, 1.0);

              float majorTopLip = smoothstep(0.73, 0.89, bedFrac) * (1.0 - smoothstep(0.93, 0.995, bedFrac));
              float minorTopLip = smoothstep(0.71, 0.89, subFrac) * (1.0 - smoothstep(0.93, 0.995, subFrac)) * medCliffFade;
              float ledgeTopLip = clamp(majorTopLip + minorTopLip * 0.45, 0.0, 1.0);

              float vEdgeX, vHashX, vEdgeZ, vHashZ;
              vec2 vGradX, vGradZ;
              ghibliCliffVoronoi(
                vec2(vGhibliWorldPos.z * 0.21 + (strata - 0.5) * 0.52, vGhibliWorldPos.y * 0.072 + bedIdx * 0.11),
                0.82, vEdgeX, vHashX, vGradX
              );
              ghibliCliffVoronoi(
                vec2(vGhibliWorldPos.x * 0.21 - (strata - 0.5) * 0.52 + 7.3, vGhibliWorldPos.y * 0.072 + bedIdx * 0.11),
                0.82, vEdgeZ, vHashZ, vGradZ
              );

              float vEdgeCoarse = vEdgeX * wxCliff + vEdgeZ * wzCliff;
              float pillarHash = vHashX * wxCliff + vHashZ * wzCliff;
              float pillarBevelX = vGradX.x * wxCliff + vGradZ.x * wzCliff;

              float fineFissure = 0.0;
              if (medCliffFade > 0.005 && uQualityLevel >= 0.5) {
                float fEdgeX, fHashX, fEdgeZ, fHashZ;
                vec2 fGradX, fGradZ;
                ghibliCliffVoronoi(
                  vec2(vGhibliWorldPos.z * 0.58 - (strata - 0.5) * 0.60 + 3.9, vGhibliWorldPos.y * 0.185),
                  0.78, fEdgeX, fHashX, fGradX
                );
                ghibliCliffVoronoi(
                  vec2(vGhibliWorldPos.x * 0.58 + (strata - 0.5) * 0.60 - 5.1, vGhibliWorldPos.y * 0.185),
                  0.78, fEdgeZ, fHashZ, fGradZ
                );
                float fEdge = fEdgeX * wxCliff + fEdgeZ * wzCliff;
                fineFissure = (1.0 - smoothstep(0.018, 0.095, fEdge)) * medCliffFade;
                pillarBevelX += (fGradX.x * wxCliff + fGradZ.x * wzCliff) * (0.45 * fineCliffFade);
              }

              float coarseFissure = 1.0 - smoothstep(0.016, 0.102, vEdgeCoarse);
              float verticalCrevice = clamp(coarseFissure + fineFissure * 0.62, 0.0, 1.0) * smoothstep(0.24, 0.50, slope);

              vec3 colChalkLimestone = vec3(0.8205, 0.7511, 0.6054);
              vec3 colKarstSilver = vec3(0.3494, 0.3889, 0.3733);
              vec3 colDeepCrevice = vec3(0.042, 0.082, 0.145);
              vec3 colMossLipBright = vec3(0.1944, 0.5357, 0.0584);

              vec3 rockStratum = mix(colKarstSilver, uColBuffLimestone, smoothstep(0.20, 0.75, bedHash));
              rockStratum = mix(rockStratum, uColWarmOchreCliff, smoothstep(0.48, 0.88, strata) * 0.46);
              rockStratum = mix(rockStratum, uColSiennaStrata, smoothstep(0.62, 0.94, elevNorm * 0.4 + bedHash * 0.6) * 0.28);
              rockStratum *= mix(0.90, 1.09, pillarHash);

              vec3 rockAlbedo = mix(rockStratum, colChalkLimestone, ledgeTopLip * 0.58);
              float totalCrevice = clamp(verticalCrevice * 0.85 + ledgeUnderhang * 0.70, 0.0, 1.0);
              rockAlbedo = mix(rockAlbedo, colDeepCrevice, totalCrevice * 0.72);

              float browZone = (1.0 - smoothstep(0.56, 0.82, slope)) * (0.45 + 0.55 * bForest);
              float mossPatch = smoothstep(0.36, 0.68, dabPatch * 0.65 + fineCanvas * 0.35);
              float mossCushion = clamp((ledgeTopLip * 0.84 + browZone * 0.54) * mossPatch * (1.0 - verticalCrevice * 0.85), 0.0, 1.0);
              vec3 mossLipPigment = mix(uColRichMoss, colMossLipBright, clamp(ledgeTopLip * 0.78 + gouacheDab * 0.28, 0.0, 1.0));
              rockAlbedo = mix(rockAlbedo, mossLipPigment, mossCushion * 0.74);

              cliffBlend = clamp(
                smoothstep(0.24, 0.46, slope + (midBrush - 0.5) * 0.10) + bRock * 0.62,
                0.0,
                1.0
              );
              terrainCol = mix(turfAlbedo, rockAlbedo, cliffBlend);

              float reliefWeight = cliffBlend * (1.0 - uSkirtFactor * 0.55);
              float vertTiltY = (ledgeTopLip * 0.28 - ledgeUnderhang * 0.26) * reliefWeight;
              vec3 horizBevel = vec3(pillarBevelX * wzCliff, 0.0, pillarBevelX * wxCliff) * (0.16 * reliefWeight);
              ghibliCliffPerturbedNormal = normalize(nW + vec3(horizBevel.x, vertTiltY, horizBevel.z));
            }

            float nearShore = clamp(vBiomeB.x, 0.0, 1.0);
            float distResShore = abs(vGhibliWorldPos.y - uReservoirY);
            float distTailShore = abs(vGhibliWorldPos.y - uTailraceY);
            float resBankBand = (1.0 - smoothstep(0.2, 2.8, distResShore)) * step(uTailraceY + 8.0, vGhibliWorldPos.y);
            float tailBankBand = 1.0 - smoothstep(0.2, 2.2, distTailShore);
            bankMask = clamp(nearShore * max(resBankBand, tailBankBand) * (1.0 - slope * 0.48) * (0.52 + 0.48 * midBrush), 0.0, 0.72);
            terrainCol = mix(terrainCol, mix(uColOchreBank, uColBuffLimestone, 0.45), bankMask);

            terrainCol *= 0.93 + 0.15 * fineCanvas;
            terrainCol = clampTerrainGouacheSaturation(terrainCol, 0.62);

            if (uSkirtFactor < 0.5) {
              vec2 roadUv = vec2(
                (vGhibliWorldPos.x / uWorldSize.x) + 0.5,
                0.5 - (vGhibliWorldPos.z / uWorldSize.y)
              );
              if (roadUv.x >= 0.0 && roadUv.x <= 1.0 && roadUv.y >= 0.0 && roadUv.y <= 1.0) {
                vec4 roadSample = texture2D(uRoadOverlayMap, roadUv);
                if (roadSample.a > 0.01) {
                  float roadGrain = (ghibliBrushGrain(vGhibliWorldPos.xz * 0.95) - 0.5) * 0.09;
                  vec3 trueRoadCol = clamp(roadSample.rgb * (1.0 + roadGrain), 0.0, 1.0);

                  float cloverCrownMask =
                    smoothstep(1.12, 1.42, roadSample.g / max(roadSample.r, 0.01)) *
                    smoothstep(1.45, 1.95, roadSample.g / max(roadSample.b, 0.01));

                  if (uQualityLevel >= 1.5 || camDist < 95.0) {
                    float warmSandRatio = roadSample.r / max(roadSample.b, 0.01);
                    float sandyTrackMask = smoothstep(1.68, 2.12, warmSandRatio) * smoothstep(0.18, 0.42, roadSample.r);
                    if (sandyTrackMask > 0.01) {
                      float sandPatch = ghibliFbm2D(vGhibliWorldPos.xz * 1.45 + vec2(3.1, -6.4));
                      float pebbleTooth = ghibliNoise2D(vGhibliWorldPos.xz * 3.8 + vec2(-5.2, 2.9));
                      vec3 gouacheRutCol = mix(uColCountryTrackOchre, uColCountryTrackSand, smoothstep(0.30, 0.72, sandPatch));
                      gouacheRutCol *= 0.94 + 0.13 * pebbleTooth;
                      trueRoadCol = mix(trueRoadCol, gouacheRutCol, sandyTrackMask * 0.62);
                    }

                    if (cloverCrownMask > 0.01) {
                      float cloverTuft = ghibliFbm2D(vGhibliWorldPos.xz * 1.95 + vec2(-8.3, 4.2));
                      vec3 cloverCol = mix(uColCountryCloverCrown * 0.84, uColCountryCloverCrown * 1.18, smoothstep(0.28, 0.74, cloverTuft));
                      trueRoadCol = mix(trueRoadCol, cloverCol, cloverCrownMask * 0.68);
                    }
                  }

                  float organicAlpha = roadSample.a;
                  if (roadSample.a <= 0.88) {
                    float edgeTuftNoise =
                      ghibliFbm2D(vGhibliWorldPos.xz * 0.38 + vec2(4.7, -9.1)) * 0.60 +
                      ghibliNoise2D(vGhibliWorldPos.xz * 1.75) * 0.40;
                    organicAlpha = smoothstep(0.15, 0.85, roadSample.a + (edgeTuftNoise - 0.50) * 0.50) * 0.84;
                  }
                  terrainCol = mix(terrainCol, trueRoadCol, organicAlpha);
                  ghibliRoadAlpha = organicAlpha * (1.0 - cloverCrownMask * 0.45);
                }
              }
            }
          }

          // 4A. DRIFTING HOWL'S MOVING CASTLE CLOUD SHADOWS (Ref 6):
          // Macro-scale drifting cloud shadow field (worldPos.xz * 0.0042 - uWindDir * uTime * 0.018)
          // with soft FBM cauliflower edges casting cool viridian-cobalt shadows across sunlit hillsides!
          float cloudShadowDayGate =
            smoothstep(0.18, 0.52, uDayFactor) *
            smoothstep(0.08, 0.24, uSunDirection.y) *
            (1.0 - smoothstep(0.50, 0.84, uWetness) * 0.80);
          if (cloudShadowDayGate > 0.005) {
            vec2 cloudWindDir = normalize(uWindDir + vec2(0.0001));
            vec2 cloudShadowUv = vGhibliWorldPos.xz * 0.0042 - cloudWindDir * uTime * 0.018;
            float cloudMacro = ghibliFbm2D(cloudShadowUv);
            float cloudCauli = ghibliFbm2D(cloudShadowUv * 2.35 + vec2(4.7, -3.1));
            float cloudField = cloudMacro * 0.72 + cloudCauli * 0.28 + (fineCanvas - 0.5) * 0.05;
            ghibliCloudShadowMask = smoothstep(0.50, 0.65, cloudField) * cloudShadowDayGate;
            if (ghibliCloudShadowMask > 0.005) {
              vec3 coolViridianTurf = mix(terrainCol * 0.88, uColCloudShadowViridian, 0.24);
              terrainCol = mix(
                terrainCol,
                coolViridianTurf,
                ghibliCloudShadowMask * (1.0 - ghibliRoadAlpha * 0.65) * 0.48
              );
            }
          }

          // 4B. ROLLING HILLSIDE MEADOW BREEZE WAVE SHEEN (Synchronized with 3D Ribbon Grass):
          // Sweeps warm sunlit Kazuo Oga chartreuse-ivory (#dcefa0) wind gusts across grassy slopes & hills.
          float meadowRoadClear = 1.0 - smoothstep(0.06, 0.40, ghibliRoadAlpha);
          float aboveRiverBed = smoothstep(uTailraceY + 0.25, uTailraceY + 1.35, vGhibliWorldPos.y);
          float meadowSurfaceMask =
            clamp((0.32 + 0.68 * bMeadow) * (1.0 - bForest * 0.52), 0.0, 1.0) *
            (1.0 - cliffBlend * 0.92) *
            (1.0 - smoothstep(0.10, 0.32, bBuilt)) *
            (1.0 - bankMask * 0.65) *
            meadowRoadClear *
            aboveRiverBed;
          if (meadowSurfaceMask > 0.01 && uDayFactor > 0.14) {
            float gustVal = sampleTravelingWindGust(vGhibliWorldPos.xz, uTime, uWindDir, uWindStrength);
            float gustCrest = smoothstep(0.24, 0.76, gustVal + (dabPatch - 0.5) * 0.14);
            float sheenWeight =
              gustCrest *
              meadowSurfaceMask *
              uGustCrestSheenStrength *
              0.52 *
              (1.0 - ghibliCloudShadowMask * 0.58) *
              smoothstep(0.14, 0.52, uDayFactor) *
              (1.0 - smoothstep(0.55, 0.85, uWetness) * 0.72);
            vec3 sunlitGustTint = mix(terrainCol * 1.16, uColGustCrestSheen, 0.52);
            terrainCol = mix(terrainCol, sunlitGustTint, clamp(sheenWeight, 0.0, 0.42));
          }

          // 4C. ANIMATED CANOPY KOMOREBI GROUND DAPPLE (Projected along uSunDirection):
          // Projects worldPos onto a virtual overhead canopy plane (8.5m crown height), sampling
          // dual-octave leaf-gap noise drifting with uWindDir * uTime (masked OFF on roads, dam & water beds).
          float komorebiDayGate =
            smoothstep(0.15, 0.46, uDayFactor) *
            smoothstep(0.06, 0.24, uSunDirection.y) *
            (1.0 - smoothstep(0.58, 0.82, uWetness));
          float groveFloorMask =
            smoothstep(0.18, 0.54, bForest + max(0.0, bNdvi - 0.54) * 0.52) *
            (1.0 - cliffBlend * 0.86) *
            (1.0 - smoothstep(0.08, 0.30, bBuilt)) *
            meadowRoadClear *
            aboveRiverBed *
            (1.0 - uSkirtFactor * 0.85);
          if (komorebiDayGate > 0.005 && groveFloorMask > 0.01) {
            float dappleDistFade = 1.0 - smoothstep(155.0, 340.0, camDist);
            float activeGroveMask = groveFloorMask * komorebiDayGate * dappleDistFade;
            if (activeGroveMask > 0.005) {
              vec3 sunDirK = normalize(uSunDirection);
              vec2 canopyPlaneXZ = vGhibliWorldPos.xz - (sunDirK.xz / max(sunDirK.y, 0.22)) * 8.5;
              vec2 windDrift = normalize(uWindDir + vec2(0.0001)) * uTime * (0.26 + 0.48 * uWindStrength);
              float leafOct1 = ghibliFbm2D(canopyPlaneXZ * uKomorebiDappleScale + windDrift * 0.46);
              float leafOct2 = ghibliNoise2D(
                canopyPlaneXZ * (uKomorebiDappleScale * 2.35) - windDrift * 0.78 + vec2(6.1, -3.7)
              );
              float canopyGap = leafOct1 * 0.62 + leafOct2 * 0.38;
              float sunSpot = smoothstep(0.53, 0.76, canopyGap) * (1.0 - ghibliCloudShadowMask * 0.55);
              float leafShade = 1.0 - smoothstep(0.28, 0.52, canopyGap);

              ghibliKomorebiSunPool = sunSpot * activeGroveMask;
              ghibliKomorebiShadePool = leafShade * activeGroveMask;

              vec3 warmDappleAlbedo = mix(terrainCol * 1.22, mix(uColKomorebiSunlit, uSunColor, 0.38), 0.46);
              vec3 coolShadeAlbedo = mix(terrainCol * 0.78, mix(uColKomorebiShade, uSkyZenithColor * 0.55, 0.34), 0.42);
              terrainCol = mix(terrainCol, coolShadeAlbedo, ghibliKomorebiShadePool * 0.58);
              terrainCol = mix(terrainCol, warmDappleAlbedo, ghibliKomorebiSunPool * 0.64);
            }
          }

          // Distant outer DEM skirt mountains adopt cool emerald-azure gouache ridge tones
          if (uSkirtFactor > 0.5) {
            vec3 azureMountainBase = mix(vec3(0.09, 0.32, 0.36), vec3(0.16, 0.42, 0.48), clamp(elevNorm * 0.75, 0.0, 1.0));
            float skirtDist = smoothstep(520.0, 1280.0, max(abs(vGhibliWorldPos.x), abs(vGhibliWorldPos.z)));
            terrainCol = mix(terrainCol, azureMountainBase, skirtDist * 0.62);
          }

          // Rain wetness gently deepens pigment value
          terrainCol *= mix(1.0, 0.80, uWetness * (0.55 + 0.45 * ghibliRoadAlpha));
          diffuseColor.rgb = terrainCol;
        }
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        {
          // Matte gouache finish >= 0.78 when dry; wet roads/rock pick up soft rain sheen
          float dryRough = mix(0.89, 0.80, ghibliRoadAlpha);
          float wetTarget = mix(0.56, 0.32, ghibliRoadAlpha);
          roughnessFactor = mix(dryRough, wetTarget, uWetness * 0.85);
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(mix(ghibliCliffPerturbedNormal, vGhibliWorldNormal, clamp(ghibliRoadAlpha * 1.6, 0.0, 1.0)));
          // Lift cast tree/cliff shadows toward refined Kazuo Oga slate-indigo
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.56
          );
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            0.18,
            0.24
          );
          // Drifting Howl's Moving Castle cloud shadows (~22% sun attenuation + cool #2c6358 viridian-cobalt lift)
          if (ghibliCloudShadowMask > 0.002) {
            float cloudSunAtten = uCloudShadowAtten * ghibliCloudShadowMask;
            vec3 cloudCoolTint = mix(
              uColCloudShadowViridian,
              mix(uColCloudShadowCobalt, uSkyZenithColor, 0.36),
              0.28
            );
            vec3 cloudShadowLift =
              cloudCoolTint *
              (vec3(0.036, 0.058, 0.052) + diffuseColor.rgb * 0.58) *
              ghibliCloudShadowMask *
              0.24;
            outgoingLight = outgoingLight * (1.0 - cloudSunAtten) + cloudShadowLift;
          }
          if (ghibliKomorebiSunPool > 0.002 || ghibliKomorebiShadePool > 0.002) {
            float sunFacing = smoothstep(-0.08, 0.36, dot(normalW, normalize(uSunDirection)));
            vec3 komorebiGlow = mix(uColKomorebiSunlit, uSunColor, 0.48) * ghibliKomorebiSunPool * sunFacing * 0.16;
            vec3 komorebiCool = mix(uColKomorebiShade, uSkyZenithColor, 0.42) * ghibliKomorebiShadePool * 0.05;
            outgoingLight = outgoingLight * (1.0 - ghibliKomorebiShadePool * 0.14) + komorebiGlow + komorebiCool;
          }
          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);

          // Seamless outer DEM skirt horizon fade (daytime azure-teal -> dark midnight-indigo at night!)
          if (uSkirtFactor > 0.5) {
            float maxEdgeDist = max(abs(vGhibliWorldPos.x), abs(vGhibliWorldPos.z));
            float rimFade = smoothstep(uSkirtHalfExtent * 0.56, uSkirtHalfExtent * 0.98, maxEdgeDist);
            float dayGate = smoothstep(0.10, 0.58, uDayFactor);
            vec3 viewRay = normalize(vGhibliWorldPos - cameraPosition);
            float sunGlow = pow(max(dot(viewRay, normalize(uSunDirection)), 0.0), 4.0) * dayGate;
            vec3 dayHorizon = mix(vec3(0.42, 0.72, 0.84), uSkyHorizonColor, smoothstep(0.25, 0.92, rimFade));
            vec3 nightHorizon = min(uSkyHorizonColor * 0.42, vec3(0.032, 0.064, 0.130));
            vec3 azureHorizon = mix(nightHorizon, dayHorizon, dayGate);
            vec3 horizonSkyCol = mix(azureHorizon, mix(uSunColor, vec3(1.0, 0.82, 0.56), 0.38), sunGlow * 0.65);
            outgoingLight = mix(outgoingLight, horizonSkyCol, rimFade * 0.92);
          }
        }
        #include <opaque_fragment>
        `
      )
      .replace(
        '#include <lights_physical_pars_fragment>',
        /* glsl */ `
        #include <lights_physical_pars_fragment>
        void RE_Direct_GhibliTerrainMatte(
          const in IncidentLight directLight,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
          vec3 irradiance = dotNL * directLight.color;
          reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectDiffuse_GhibliTerrainMatte(
          const in vec3 irradiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
        }
        void RE_IndirectSpecular_GhibliTerrainMatte(
          const in vec3 radiance,
          const in vec3 irradiance,
          const in vec3 clearcoatRadiance,
          const in vec3 geometryPosition,
          const in vec3 geometryNormal,
          const in vec3 geometryViewDir,
          const in vec3 geometryClearcoatNormal,
          const in PhysicalMaterial material,
          inout ReflectedLight reflectedLight
        ) {
          vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;
          reflectedLight.indirectDiffuse += material.diffuseContribution * ( cosineWeightedIrradiance * 0.94 + radiance * 0.04 );
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_GhibliTerrainMatte
        #undef RE_IndirectDiffuse
        #define RE_IndirectDiffuse RE_IndirectDiffuse_GhibliTerrainMatte
        #undef RE_IndirectSpecular
        #define RE_IndirectSpecular RE_IndirectSpecular_GhibliTerrainMatte
        `
      )
      .replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `
        PhysicalMaterial material;
        material.diffuseColor = diffuseColor.rgb;
        material.diffuseContribution = diffuseColor.rgb;
        material.metalness = 0.0;
        material.roughness = clamp( roughnessFactor, 0.32, 1.0 );
        material.specularColor = vec3( 0.04 );
        material.specularColorBlended = vec3( 0.04 );
        material.specularF90 = 1.0;
        material.dispersion = 0.0;
        material.dfg = vec2( 0.04, 0.0 );
        material.multiScatteringCompensation = vec3( 1.0 );
        `
      )
  }

  return { material: mat, uUseBakedAlbedo, uBakedAlbedoMap }
}

/**
 * 1-shot GPU static albedo bake material (renders `coreGeometry` / `skirtGeometry` in ortho top-down
 * UV space matching `roadUv = (x/spanX + 0.5, 0.5 - z/spanZ)`). Encodes `sqrt(clamp(terrainCol, 0, 1))`
 * in RGB (WebGL1/2 portable, zero dark-shadow banding, 1-multiply decode) and `ghibliRoadAlpha` in A.
 */
function createTerrainStaticBakeMaterial(
  terrain: NaHangTerrainAccess,
  sharedUniforms: GhibliShaderUniforms,
  roadOverlayTexture: THREE.Texture,
  isSkirt: boolean,
  skirtHalfExtentM: number,
  overrideBakeSpan?: THREE.Vector2
): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {}
  bindSharedGhibliUniforms(uniforms, sharedUniforms)
  Object.assign(
    uniforms,
    buildTerrainPaletteUniforms(terrain, roadOverlayTexture, isSkirt, skirtHalfExtentM)
  )
  if (overrideBakeSpan) {
    uniforms.uBakeSpan = { value: overrideBakeSpan.clone() }
  }

  return new THREE.ShaderMaterial({
    name: isSkirt ? 'NaHangHorizonSkirtStaticBake' : 'NaHangCoreTerrainStaticBake',
    uniforms,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec4 aBiomeA;
      attribute vec4 aBiomeB;
      uniform vec2 uBakeSpan;
      varying vec3 vGhibliWorldPos;
      varying vec3 vGhibliWorldNormal;
      varying vec4 vBiomeA;
      varying vec4 vBiomeB;
      void main() {
        vGhibliWorldPos = position;
        vGhibliWorldNormal = normalize(normal);
        vBiomeA = aBiomeA;
        vBiomeB = aBiomeB;
        float ndcX = position.x / (uBakeSpan.x * 0.5);
        float ndcY = -position.z / (uBakeSpan.y * 0.5);
        gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vGhibliWorldPos;
      varying vec3 vGhibliWorldNormal;
      varying vec4 vBiomeA;
      varying vec4 vBiomeB;

      uniform vec2 uWorldSize;
      uniform float uSkirtHalfExtent;
      uniform float uSkirtFactor;
      uniform float uReservoirY;
      uniform float uTailraceY;
      uniform sampler2D uRoadOverlayMap;

      uniform vec3 uColGoldenChartreuse;
      uniform vec3 uColSpringMeadow;
      uniform vec3 uColRichMoss;
      uniform vec3 uColDeepViridian;
      uniform vec3 uColStrawOchre;
      uniform vec3 uColWildflowerButter;
      uniform vec3 uColBuffLimestone;
      uniform vec3 uColWarmOchreCliff;
      uniform vec3 uColSiennaStrata;
      uniform vec3 uColSlateIndigo;
      uniform vec3 uColOchreBank;
      uniform vec3 uColCountryTrackSand;
      uniform vec3 uColCountryTrackOchre;
      uniform vec3 uColCountryCloverCrown;
      uniform vec3 uColAlluvialValleyLoam;
      uniform vec3 uColAlluvialSpringCrop;

      ${GHIBLI_COMMON_GLSL}
      ${TERRAIN_SHARED_HELPERS_GLSL}

      void main() {
        vec3 nW = normalize(vGhibliWorldNormal);
        float slope = 1.0 - clamp(nW.y, 0.0, 1.0);
        float camDist = 400.0;

        float bForest = clamp(vBiomeA.x, 0.0, 1.0);
        float bMeadow = clamp(vBiomeA.y, 0.0, 1.0);
        float bRock = clamp(vBiomeA.z, 0.0, 1.0);
        float bBuilt = clamp(vBiomeA.w, 0.0, 1.0);
        float bNdvi = clamp(vBiomeB.y, 0.0, 1.0);
        float curvature = clamp(vBiomeB.z, -1.0, 1.0);
        float elevNorm = clamp(vBiomeB.w, 0.0, 1.5);

        float macroBrush = ghibliFbm2D(vGhibliWorldPos.xz * 0.011);
        float midBrush = ghibliFbm2D(vGhibliWorldPos.xz * 0.045 + vec2(7.3, -4.1));
        float dabPatch = ghibliFbm2D(vec2(vGhibliWorldPos.x * 0.13 + vGhibliWorldPos.z * 0.05, vGhibliWorldPos.z * 0.11 - vGhibliWorldPos.x * 0.04));
        float fineCanvas = ghibliBrushGrain(vGhibliWorldPos.xz * 0.34 + vec2(vGhibliWorldPos.y * 0.16));

        float sunlitMeadowMix = clamp(
          0.52 + bMeadow * 0.38 + (macroBrush - 0.5) * 0.68 + curvature * 0.24 - bForest * 0.26,
          0.0,
          1.0
        );
        float gouacheDab = smoothstep(0.36, 0.66, dabPatch + (fineCanvas - 0.5) * 0.22);
        vec3 turfAlbedo = mix(uColRichMoss, uColSpringMeadow, clamp(sunlitMeadowMix * 1.15, 0.0, 1.0));
        turfAlbedo = mix(turfAlbedo, uColGoldenChartreuse, clamp((sunlitMeadowMix - 0.22) * 0.95 * (0.62 + 0.55 * gouacheDab), 0.0, 0.92));

        float viridianWeight = clamp(
          bForest * 0.52 + max(0.0, bNdvi - 0.68) * 0.32 + max(0.0, -curvature) * 0.24,
          0.0,
          0.72
        );
        turfAlbedo = mix(turfAlbedo, uColDeepViridian, viridianWeight * (0.52 - 0.18 * gouacheDab));

        float strawWeight = clamp(
          (1.0 - bForest) * 0.22 * max(0.0, midBrush - 0.48) * 2.1 + max(0.0, curvature) * 0.12 + bBuilt * 0.18,
          0.0,
          0.34
        );
        turfAlbedo = mix(turfAlbedo, uColStrawOchre, strawWeight);

        if (slope < 0.28 && bForest < 0.62) {
          float wildflowerCluster = ghibliFbm2D(vGhibliWorldPos.xz * 0.24 + vec2(-11.2, 6.7));
          float wildflowerSpeck = ghibliNoise2D(vGhibliWorldPos.xz * 1.65 + vec2(3.1, -8.4));
          float wildflowerMask =
            (1.0 - smoothstep(0.14, 0.28, slope)) *
            (1.0 - smoothstep(0.28, 0.62, bForest)) *
            smoothstep(0.56, 0.76, wildflowerCluster) *
            smoothstep(0.70, 0.88, wildflowerSpeck);
          turfAlbedo = mix(turfAlbedo, uColWildflowerButter, wildflowerMask * 0.68);
        }

        if (uSkirtFactor < 0.5 && slope < 0.17) {
          float relValleyY = vGhibliWorldPos.y - uTailraceY;
          float alluvialElevMask =
            smoothstep(1.8, 4.2, relValleyY) * (1.0 - smoothstep(19.5, 25.5, relValleyY));
          float alluvialSlopeMask = 1.0 - smoothstep(0.055, 0.165, slope);
          float alluvialBiomeMask =
            smoothstep(0.30, 0.66, bMeadow) *
            (1.0 - smoothstep(0.38, 0.68, bForest)) *
            (1.0 - smoothstep(0.06, 0.24, bBuilt)) *
            (1.0 - smoothstep(0.08, 0.26, bRock));
          float alluvialMask = alluvialElevMask * alluvialSlopeMask * alluvialBiomeMask;
          if (alluvialMask > 0.005) {
            float loamPatch = ghibliFbm2D(vGhibliWorldPos.xz * 0.062 + vec2(-5.4, 8.9));
            float furrowBrush = ghibliBrushGrain(
              vec2(
                vGhibliWorldPos.x * 0.48 + vGhibliWorldPos.z * 0.18,
                vGhibliWorldPos.z * 0.44 - vGhibliWorldPos.x * 0.18
              )
            );
            float hollowMoisture = clamp(
              0.42 - curvature * 0.45 + (0.5 - midBrush) * 0.28,
              0.0,
              1.0
            );
            float loamDab =
              smoothstep(0.44, 0.76, loamPatch + (furrowBrush - 0.5) * 0.20) *
              (0.48 + 0.52 * hollowMoisture);
            vec3 fertileCropBase = mix(
              uColAlluvialSpringCrop,
              mix(uColSpringMeadow, uColGoldenChartreuse, 0.34),
              gouacheDab * 0.46
            );
            vec3 irrigatedAlluvial = mix(
              fertileCropBase,
              uColAlluvialValleyLoam,
              loamDab * 0.44
            );
            irrigatedAlluvial *= 0.96 + 0.07 * furrowBrush - 0.04 * hollowMoisture;
            turfAlbedo = mix(turfAlbedo, irrigatedAlluvial, alluvialMask * 0.58);
          }
        }

        vec3 terrainCol = turfAlbedo;
        if (slope > 0.16 || bRock > 0.04) {
          vec3 absN = abs(nW);
          float medCliffFade = 1.0 - smoothstep(180.0, 340.0, camDist);
          float strata = sampleTriplanarKarstStrata(vGhibliWorldPos, absN, macroBrush);

          vec2 horizPow = pow(max(absN.xz, vec2(0.001)), vec2(4.0));
          float horizNorm = max(0.0001, horizPow.x + horizPow.y);
          float wxCliff = horizPow.x / horizNorm;
          float wzCliff = horizPow.y / horizNorm;

          float bedTilt = vGhibliWorldPos.x * 0.036 - vGhibliWorldPos.z * 0.031 + (macroBrush - 0.5) * 2.75;
          float bedCoord = vGhibliWorldPos.y * 0.30 + bedTilt + (strata - 0.5) * 1.08;
          float bedIdx = floor(bedCoord);
          float bedFrac = fract(bedCoord);
          float bedHash = ghibliHash21(vec2(bedIdx, 17.3));

          float subCoord = bedCoord * 2.65 + (dabPatch - 0.5) * 0.58;
          float subFrac = fract(subCoord);

          float majorUnderhang = 1.0 - smoothstep(0.015, 0.175, bedFrac);
          float minorUnderhang = (1.0 - smoothstep(0.020, 0.195, subFrac)) * medCliffFade;
          float ledgeUnderhang = clamp(majorUnderhang + minorUnderhang * 0.48, 0.0, 1.0);

          float majorTopLip = smoothstep(0.73, 0.89, bedFrac) * (1.0 - smoothstep(0.93, 0.995, bedFrac));
          float minorTopLip = smoothstep(0.71, 0.89, subFrac) * (1.0 - smoothstep(0.93, 0.995, subFrac)) * medCliffFade;
          float ledgeTopLip = clamp(majorTopLip + minorTopLip * 0.45, 0.0, 1.0);

          float vEdgeX, vHashX, vEdgeZ, vHashZ;
          vec2 vGradX, vGradZ;
          ghibliCliffVoronoi(
            vec2(vGhibliWorldPos.z * 0.21 + (strata - 0.5) * 0.52, vGhibliWorldPos.y * 0.072 + bedIdx * 0.11),
            0.82, vEdgeX, vHashX, vGradX
          );
          ghibliCliffVoronoi(
            vec2(vGhibliWorldPos.x * 0.21 - (strata - 0.5) * 0.52 + 7.3, vGhibliWorldPos.y * 0.072 + bedIdx * 0.11),
            0.82, vEdgeZ, vHashZ, vGradZ
          );
          float vEdgeCoarse = vEdgeX * wxCliff + vEdgeZ * wzCliff;
          float pillarHash = vHashX * wxCliff + vHashZ * wzCliff;

          float fineFissure = 0.0;
          if (uSkirtFactor < 0.5) {
            float fEdgeX, fHashX, fEdgeZ, fHashZ;
            vec2 fGradX, fGradZ;
            ghibliCliffVoronoi(
              vec2(vGhibliWorldPos.z * 0.58 - (strata - 0.5) * 0.60 + 3.9, vGhibliWorldPos.y * 0.185),
              0.78, fEdgeX, fHashX, fGradX
            );
            ghibliCliffVoronoi(
              vec2(vGhibliWorldPos.x * 0.58 + (strata - 0.5) * 0.60 - 5.1, vGhibliWorldPos.y * 0.185),
              0.78, fEdgeZ, fHashZ, fGradZ
            );
            float fEdge = fEdgeX * wxCliff + fEdgeZ * wzCliff;
            fineFissure = (1.0 - smoothstep(0.018, 0.095, fEdge)) * medCliffFade;
          }

          float coarseFissure = 1.0 - smoothstep(0.016, 0.102, vEdgeCoarse);
          float verticalCrevice = clamp(coarseFissure + fineFissure * 0.62, 0.0, 1.0) * smoothstep(0.24, 0.50, slope);

          vec3 colChalkLimestone = vec3(0.8205, 0.7511, 0.6054);
          vec3 colKarstSilver = vec3(0.3494, 0.3889, 0.3733);
          vec3 colDeepCrevice = vec3(0.042, 0.082, 0.145);
          vec3 colMossLipBright = vec3(0.1944, 0.5357, 0.0584);

          vec3 rockStratum = mix(colKarstSilver, uColBuffLimestone, smoothstep(0.20, 0.75, bedHash));
          rockStratum = mix(rockStratum, uColWarmOchreCliff, smoothstep(0.48, 0.88, strata) * 0.46);
          rockStratum = mix(rockStratum, uColSiennaStrata, smoothstep(0.62, 0.94, elevNorm * 0.4 + bedHash * 0.6) * 0.28);
          rockStratum *= mix(0.90, 1.09, pillarHash);

          vec3 rockAlbedo = mix(rockStratum, colChalkLimestone, ledgeTopLip * 0.58);
          float totalCrevice = clamp(verticalCrevice * 0.85 + ledgeUnderhang * 0.70, 0.0, 1.0);
          rockAlbedo = mix(rockAlbedo, colDeepCrevice, totalCrevice * 0.72);

          float browZone = (1.0 - smoothstep(0.56, 0.82, slope)) * (0.45 + 0.55 * bForest);
          float mossPatch = smoothstep(0.36, 0.68, dabPatch * 0.65 + fineCanvas * 0.35);
          float mossCushion = clamp((ledgeTopLip * 0.84 + browZone * 0.54) * mossPatch * (1.0 - verticalCrevice * 0.85), 0.0, 1.0);
          vec3 mossLipPigment = mix(uColRichMoss, colMossLipBright, clamp(ledgeTopLip * 0.78 + gouacheDab * 0.28, 0.0, 1.0));
          rockAlbedo = mix(rockAlbedo, mossLipPigment, mossCushion * 0.74);

          float cliffBlend = clamp(
            smoothstep(0.24, 0.46, slope + (midBrush - 0.5) * 0.10) + bRock * 0.62,
            0.0,
            1.0
          );
          terrainCol = mix(turfAlbedo, rockAlbedo, cliffBlend);
        }

        float nearShore = clamp(vBiomeB.x, 0.0, 1.0);
        float distResShore = abs(vGhibliWorldPos.y - uReservoirY);
        float distTailShore = abs(vGhibliWorldPos.y - uTailraceY);
        float resBankBand = (1.0 - smoothstep(0.2, 2.8, distResShore)) * step(uTailraceY + 8.0, vGhibliWorldPos.y);
        float tailBankBand = 1.0 - smoothstep(0.2, 2.2, distTailShore);
        float bankMask = clamp(nearShore * max(resBankBand, tailBankBand) * (1.0 - slope * 0.48) * (0.52 + 0.48 * midBrush), 0.0, 0.72);
        terrainCol = mix(terrainCol, mix(uColOchreBank, uColBuffLimestone, 0.45), bankMask);

        terrainCol *= 0.93 + 0.15 * fineCanvas;
        terrainCol = clampTerrainGouacheSaturation(terrainCol, 0.62);

        float ghibliRoadAlpha = 0.0;
        if (uSkirtFactor < 0.5) {
          vec2 roadUv = vec2(
            (vGhibliWorldPos.x / uWorldSize.x) + 0.5,
            0.5 - (vGhibliWorldPos.z / uWorldSize.y)
          );
          if (roadUv.x >= 0.0 && roadUv.x <= 1.0 && roadUv.y >= 0.0 && roadUv.y <= 1.0) {
            vec4 roadSample = texture2D(uRoadOverlayMap, roadUv);
            if (roadSample.a > 0.01) {
              float roadGrain = (ghibliBrushGrain(vGhibliWorldPos.xz * 0.95) - 0.5) * 0.09;
              vec3 trueRoadCol = clamp(roadSample.rgb * (1.0 + roadGrain), 0.0, 1.0);

              float cloverCrownMask =
                smoothstep(1.12, 1.42, roadSample.g / max(roadSample.r, 0.01)) *
                smoothstep(1.45, 1.95, roadSample.g / max(roadSample.b, 0.01));

              float warmSandRatio = roadSample.r / max(roadSample.b, 0.01);
              float sandyTrackMask = smoothstep(1.68, 2.12, warmSandRatio) * smoothstep(0.18, 0.42, roadSample.r);
              if (sandyTrackMask > 0.01) {
                float sandPatch = ghibliFbm2D(vGhibliWorldPos.xz * 1.45 + vec2(3.1, -6.4));
                float pebbleTooth = ghibliNoise2D(vGhibliWorldPos.xz * 3.8 + vec2(-5.2, 2.9));
                vec3 gouacheRutCol = mix(uColCountryTrackOchre, uColCountryTrackSand, smoothstep(0.30, 0.72, sandPatch));
                gouacheRutCol *= 0.94 + 0.13 * pebbleTooth;
                trueRoadCol = mix(trueRoadCol, gouacheRutCol, sandyTrackMask * 0.62);
              }

              if (cloverCrownMask > 0.01) {
                float cloverTuft = ghibliFbm2D(vGhibliWorldPos.xz * 1.95 + vec2(-8.3, 4.2));
                vec3 cloverCol = mix(uColCountryCloverCrown * 0.84, uColCountryCloverCrown * 1.18, smoothstep(0.28, 0.74, cloverTuft));
                trueRoadCol = mix(trueRoadCol, cloverCol, cloverCrownMask * 0.68);
              }

              float organicAlpha = roadSample.a;
              if (roadSample.a <= 0.88) {
                float edgeTuftNoise =
                  ghibliFbm2D(vGhibliWorldPos.xz * 0.38 + vec2(4.7, -9.1)) * 0.60 +
                  ghibliNoise2D(vGhibliWorldPos.xz * 1.75) * 0.40;
                organicAlpha = smoothstep(0.15, 0.85, roadSample.a + (edgeTuftNoise - 0.50) * 0.50) * 0.84;
              }
              terrainCol = mix(terrainCol, trueRoadCol, organicAlpha);
              ghibliRoadAlpha = organicAlpha * (1.0 - cloverCrownMask * 0.45);
            }
          }
        }

        gl_FragColor = vec4(sqrt(clamp(terrainCol, 0.0, 1.0)), clamp(ghibliRoadAlpha, 0.0, 1.0));
      }
    `,
  })
}

/**
 * Sculpted faceted limestone strata outcrop & angular talus block geometry (NEVER smooth spheres!).
 * Vertex colors blend warm buff limestone (`#b9ae98`), slate-indigo cleavage (`#6c7682`),
 * and mossy upper shelves (`#4f7942`).
 */
function buildSculptedLimestoneGeometry(
  variant: 'cliff_outcrop' | 'talus_wedge'
): THREE.BufferGeometry {
  const base =
    variant === 'cliff_outcrop'
      ? new THREE.BoxGeometry(3.4, 1.85, 2.2, 4, 3, 3)
      : new THREE.IcosahedronGeometry(1.15, 1)

  const nonIndexed = base.index ? base.toNonIndexed() : base
  if (base.index) {
    base.dispose()
  }

  const pos = nonIndexed.attributes.position as THREE.BufferAttribute
  const count = pos.count
  const colors = new Float32Array(count * 3)

  const colBuff = new THREE.Color('#ead2a8')
  const colOchre = new THREE.Color('#dfa96c')
  const colSlate = new THREE.Color('#48798a')
  const colMoss = new THREE.Color('#479c4f')

  for (let i = 0; i < count; i++) {
    let vx = pos.getX(i)
    let vy = pos.getY(i)
    let vz = pos.getZ(i)

    // Stepped karst bedding cleavage planes (flat angular rock shelves, zero sphere look)
    const fbm = sampleCpuGouacheFbm(vx * 0.85 + 4.2, vz * 0.85 - 2.7)
    const stepStrata = Math.round((vy + fbm * 0.45) * 3.2) / 3.2
    vy = vy * 0.55 + stepStrata * 0.45

    if (variant === 'cliff_outcrop') {
      // Taper ends into elongated contour-hugging limestone shelf
      const taper = 1.0 - Math.min(0.45, Math.abs(vx) * 0.16)
      vy *= taper
      vz *= 0.78 + fbm * 0.42
      vx += vy * 0.24
    } else {
      // Angular wedged talus block flattened at base
      vx *= 1.35 + (fbm - 0.5) * 0.45
      vy = vy > 0 ? vy * 0.78 : vy * 0.52
      vz *= 1.05 + (0.5 - fbm) * 0.35
    }

    pos.setXYZ(i, vx, vy, vz)
  }

  nonIndexed.computeVertexNormals()
  const norm = nonIndexed.attributes.normal as THREE.BufferAttribute

  for (let i = 0; i < count; i++) {
    const ny = norm.getY(i)
    const vy = pos.getY(i)
    const nFbm = sampleCpuGouacheFbm(pos.getX(i) * 1.1, pos.getZ(i) * 1.1)

    _tmpColor
      .copy(colSlate)
      .lerp(colOchre, Math.max(0.0, Math.min(1.0, 0.35 + nFbm * 0.45)))
      .lerp(colBuff, Math.max(0.0, Math.min(1.0, 0.25 + ny * 0.52 + nFbm * 0.22)))
    if (ny > 0.52 && vy > 0.02) {
      _tmpColor.lerp(colMoss, Math.min(0.74, (ny - 0.52) * 1.55 * nFbm))
    }

    colors[i * 3] = _tmpColor.r
    colors[i * 3 + 1] = _tmpColor.g
    colors[i * 3 + 2] = _tmpColor.b
  }

  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  nonIndexed.computeBoundingSphere()
  return nonIndexed
}

/**
 * Places sculpted limestone cliff strata outcrops & talus boulder ledges STRICTLY tucked into
 * steep gorge walls (`slope > 0.55`) and cliff bases — NEVER scattered as polka dots on lawns!
 */
function buildNestedCliffAndTalusMeshes(
  terrain: NaHangTerrainAccess,
  sharedUniforms: GhibliShaderUniforms
): {
  cliffOutcropsMesh: THREE.InstancedMesh
  talusLedgesMesh: THREE.InstancedMesh
  rockMaterial: THREE.MeshStandardMaterial
} {
  const outcropGeom = buildSculptedLimestoneGeometry('cliff_outcrop')
  const talusGeom = buildSculptedLimestoneGeometry('talus_wedge')

  const rockMaterial = createGhibliGouacheMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.87,
    metalness: 0.02,
    flatShading: true,
    brushScale: 0.65,
    brushStrength: 0.1,
    terminatorWarmth: 0.17,
    shadowCoolTint: 0.26,
    sharedUniforms,
    name: 'NaHangKarstLimestoneGouache',
  })

  interface RockPlacement {
    x: number
    y: number
    z: number
    yaw: number
    pitch: number
    roll: number
    sx: number
    sy: number
    sz: number
    tint: number
  }

  const outcrops: RockPlacement[] = []
  const talus: RockPlacement[] = []

  const halfW = terrain.worldWidthM * 0.5 - 24.0
  const halfD = terrain.worldDepthM * 0.5 - 24.0
  const step = 19.0

  for (let gz = -halfD; gz <= halfD; gz += step) {
    for (let gx = -halfW; gx <= halfW; gx += step) {
      const jx = (sampleCpuGouacheFbm(gx * 0.13 + 2.1, gz * 0.13) - 0.5) * 12.0
      const jz = (sampleCpuGouacheFbm(gx * 0.13, gz * 0.13 + 8.4) - 0.5) * 12.0
      const x = gx + jx
      const z = gz + jz

      if (terrain.isReservoirWater(x, z) || terrain.isTailraceWater(x, z)) continue
      if (terrain.isStructureFootprint?.(x, z)) continue
      if ((terrain.getRoadDistance?.(x, z) ?? 999.0) < 14.0) continue

      const biome = terrain.getBiomeSample(x, z)
      if (biome.built > 0.15) continue

      const y = terrain.getTerrainHeight(x, z)
      const n = terrain.getTerrainNormal(x, z, _tmpNormal)
      const slope = 1.0 - Math.max(0.0, Math.min(1.0, n.y))
      const clusterVal = sampleCpuGouacheFbm(x * 0.024 + 5.7, z * 0.024 - 3.3)

      // 1. Steep gorge cliff strata outcrops: strictly slope > 0.55!
      if (slope > 0.55 && clusterVal > 0.44 && outcrops.length < 260) {
        const contourYaw = Math.atan2(-n.z, n.x)
        const scaleBase = 1.15 + (slope - 0.55) * 2.4 + (clusterVal - 0.44) * 1.8
        outcrops.push({
          // Sunk 46% into cliff face so no floating undersides ever appear
          x: x - n.x * (0.65 * scaleBase),
          y: y - 0.42 * scaleBase,
          z: z - n.z * (0.65 * scaleBase),
          yaw: contourYaw + (clusterVal - 0.5) * 0.28,
          pitch: (clusterVal - 0.5) * 0.18,
          roll: -0.18 * (slope - 0.5),
          sx: scaleBase * (1.1 + (clusterVal - 0.4) * 0.5),
          sy: scaleBase * 0.85,
          sz: scaleBase * 0.95,
          tint: 0.9 + (clusterVal - 0.45) * 0.25,
        })
        continue
      }

      // 2. Cliff-toe talus ledges: tucked right at the base of a steep cliff (upslope slope > 0.56)
      if (slope > 0.28 && slope <= 0.55 && clusterVal > 0.52 && talus.length < 240) {
        const upslopeX = x - n.x * 14.0
        const upslopeZ = z - n.z * 14.0
        const upN = terrain.getTerrainNormal(upslopeX, upslopeZ, _tmpNormal2)
        const upSlope = 1.0 - Math.max(0.0, Math.min(1.0, upN.y))
        if (upSlope > 0.56) {
          const contourYaw = Math.atan2(-n.z, n.x)
          // Place a tightly grouped pair of wedged talus boulders nested into the slope toe
          for (let k = 0; k < 2; k++) {
            const offAlong = (k === 0 ? -1.4 : 1.6) * (0.8 + clusterVal * 0.5)
            const tx = x + Math.cos(contourYaw) * offAlong
            const tz = z + Math.sin(contourYaw) * offAlong
            const ty = terrain.getTerrainHeight(tx, tz)
            const s = (0.95 + k * 0.35) * (0.85 + (clusterVal - 0.5) * 1.2)
            talus.push({
              x: tx,
              y: ty - 0.38 * s,
              z: tz,
              yaw: contourYaw + k * 1.15,
              pitch: 0.12 * (k === 0 ? 1 : -1),
              roll: -0.14,
              sx: s * 1.15,
              sy: s * 0.82,
              sz: s * 0.98,
              tint: 0.88 + k * 0.08,
            })
          }
        }
      }
    }
  }

  const buildInstanced = (
    geom: THREE.BufferGeometry,
    list: RockPlacement[],
    name: string
  ): THREE.InstancedMesh => {
    const count = Math.max(1, list.length)
    const mesh = new THREE.InstancedMesh(geom, rockMaterial, count)
    mesh.name = name
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false

    if (list.length === 0) {
      mesh.count = 0
      mesh.visible = false
      return mesh
    }

    for (let i = 0; i < list.length; i++) {
      const item = list[i]
      _tmpPos.set(item.x, item.y, item.z)
      _tmpEuler.set(item.pitch, item.yaw, item.roll)
      _tmpQuat.setFromEuler(_tmpEuler)
      _tmpScale.set(item.sx, item.sy, item.sz)
      _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale)
      mesh.setMatrixAt(i, _tmpMatrix)
      _tmpColor.setRGB(item.tint, item.tint, item.tint * 1.02)
      mesh.setColorAt(i, _tmpColor)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.updateMatrix()
    return mesh
  }

  const cliffOutcropsMesh = buildInstanced(outcropGeom, outcrops, 'NaHangCliffStrataOutcrops')
  const talusLedgesMesh = buildInstanced(talusGeom, talus, 'NaHangTalusBoulderLedges')

  return { cliffOutcropsMesh, talusLedgesMesh, rockMaterial }
}

/**
 * Builds the complete Studio Ghibli / Kazuo Oga Na Hang Terrain System:
 *  1. High-resolution `256×224` core terrain mesh
 *  2. Seamless `128×128` outer horizon DEM skirt extending to `±1850m`
 *  3. True-color `2048×2048` `uRoadOverlayMap` CanvasTexture injected AFTER `#include <color_fragment>`
 *  4. Nested karst limestone cliff strata outcrops & talus boulder ledges (`slope > 0.55`)
 */
export function createNaHangTerrainSystem(options: TerrainBuildOptions): TerrainSystem {
  const { terrain, sharedUniforms } = options
  const skirtHalfExtentM = options.skirtHalfExtentM ?? 1850.0

  // Sync river base Y in shared uniforms for stratified valley mist
  sharedUniforms.uRiverBaseY.value = terrain.tailraceWaterY

  const defaults = buildDefaultNaHangRoads(terrain.worldWidthM, terrain.worldDepthM)
  const initialRoads = augmentWithDryPastoralCountryTrails(terrain, options.roads ?? defaults.roads)
  const initialCourtyards = options.courtyards ?? defaults.courtyards

  const { texture: roadOverlayTexture, canvas: roadCanvas } = createRoadOverlayTexture(
    terrain.worldWidthM,
    terrain.worldDepthM,
    initialRoads,
    initialCourtyards
  )

  const coreGeometry = buildCoreTerrainGeometry(terrain)
  const skirtGeometry = buildHorizonSkirtGeometry(terrain, skirtHalfExtentM)

  const coreHandle = createKazuoOgaTerrainMaterial(
    terrain,
    sharedUniforms,
    roadOverlayTexture,
    false,
    skirtHalfExtentM
  )
  const skirtHandle = createKazuoOgaTerrainMaterial(
    terrain,
    sharedUniforms,
    roadOverlayTexture,
    true,
    skirtHalfExtentM
  )
  const coreMaterial = coreHandle.material
  const skirtMaterial = skirtHandle.material

  const coreMesh = new THREE.Mesh(coreGeometry, coreMaterial)
  coreMesh.name = 'NaHangCoreTerrainMesh'
  coreMesh.receiveShadow = true
  coreMesh.castShadow = false
  coreMesh.matrixAutoUpdate = false
  coreMesh.updateMatrix()

  const skirtMesh = new THREE.Mesh(skirtGeometry, skirtMaterial)
  skirtMesh.name = 'NaHangHorizonSkirtMesh'
  skirtMesh.receiveShadow = false
  skirtMesh.castShadow = false
  skirtMesh.matrixAutoUpdate = false
  skirtMesh.updateMatrix()

  const { cliffOutcropsMesh, talusLedgesMesh, rockMaterial } = buildNestedCliffAndTalusMeshes(
    terrain,
    sharedUniforms
  )

  const group = new THREE.Group()
  group.name = 'NaHangTerrainSystem'
  group.add(skirtMesh, coreMesh, cliffOutcropsMesh, talusLedgesMesh)
  group.matrixAutoUpdate = false
  group.updateMatrix()

  const corePosAttr = coreGeometry.attributes.position as THREE.BufferAttribute
  const halfCoreW = terrain.worldWidthM * 0.5
  const halfCoreD = terrain.worldDepthM * 0.5
  const invStepX = CORE_SEGMENTS_X / terrain.worldWidthM
  const invStepZ = CORE_SEGMENTS_Z / terrain.worldDepthM
  const strideX = CORE_SEGMENTS_X + 1

  const sampleRenderedHeight = (x: number, z: number): number => {
    if (x < -halfCoreW || x > halfCoreW || z < -halfCoreD || z > halfCoreD) {
      return terrain.getTerrainHeight(x, z)
    }
    const gx = Math.max(0, Math.min(CORE_SEGMENTS_X, (x + halfCoreW) * invStepX))
    const gz = Math.max(0, Math.min(CORE_SEGMENTS_Z, (z + halfCoreD) * invStepZ))
    const ix = Math.min(CORE_SEGMENTS_X - 1, Math.floor(gx))
    const iz = Math.min(CORE_SEGMENTS_Z - 1, Math.floor(gz))
    const fx = gx - ix
    const fz = gz - iz

    const row0 = iz * strideX + ix
    const row1 = row0 + strideX
    const y00 = corePosAttr.getY(row0)
    const y10 = corePosAttr.getY(row0 + 1)
    const y01 = corePosAttr.getY(row1)

    if (fx + fz <= 1.0) {
      return y00 + fx * (y10 - y00) + fz * (y01 - y00)
    }
    const y11 = corePosAttr.getY(row1 + 1)
    return y11 + (1.0 - fx) * (y01 - y11) + (1.0 - fz) * (y10 - y11)
  }

  let coreBakedRT: THREE.WebGLRenderTarget | null = null
  let skirtBakedRT: THREE.WebGLRenderTarget | null = null
  let coreBakeMat: THREE.ShaderMaterial | null = null
  let coreIntoSkirtBakeMat: THREE.ShaderMaterial | null = null
  let skirtBakeMat: THREE.ShaderMaterial | null = null
  let lastBakeRenderer: THREE.WebGLRenderer | null = null

  const bakeStaticAlbedo = (renderer: THREE.WebGLRenderer): void => {
    if (!renderer || !renderer.capabilities) return
    lastBakeRenderer = renderer
    const maxTex = renderer.capabilities.maxTextureSize || 2048
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() ?? 1)
    const coreRes = maxTex >= 4096 ? 4096 : 2048
    const skirtRes = Math.min(2048, maxTex)

    if (!coreBakedRT) {
      coreBakedRT = new THREE.WebGLRenderTarget(coreRes, coreRes, {
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: true,
        anisotropy: maxAniso,
        colorSpace: THREE.NoColorSpace,
      })
      coreBakedRT.texture.name = 'NaHangCoreTerrainBakedAlbedo'
      coreBakedRT.texture.wrapS = THREE.ClampToEdgeWrapping
      coreBakedRT.texture.wrapT = THREE.ClampToEdgeWrapping
    }

    if (!skirtBakedRT) {
      skirtBakedRT = new THREE.WebGLRenderTarget(skirtRes, skirtRes, {
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: true,
        anisotropy: maxAniso,
        colorSpace: THREE.NoColorSpace,
      })
      skirtBakedRT.texture.name = 'NaHangHorizonSkirtBakedAlbedo'
      skirtBakedRT.texture.wrapS = THREE.ClampToEdgeWrapping
      skirtBakedRT.texture.wrapT = THREE.ClampToEdgeWrapping
    }

    if (!coreBakeMat) {
      coreBakeMat = createTerrainStaticBakeMaterial(
        terrain,
        sharedUniforms,
        roadOverlayTexture,
        false,
        skirtHalfExtentM
      )
    }
    if (!skirtBakeMat) {
      skirtBakeMat = createTerrainStaticBakeMaterial(
        terrain,
        sharedUniforms,
        roadOverlayTexture,
        true,
        skirtHalfExtentM
      )
    }
    if (!coreIntoSkirtBakeMat) {
      coreIntoSkirtBakeMat = createTerrainStaticBakeMaterial(
        terrain,
        sharedUniforms,
        roadOverlayTexture,
        false,
        skirtHalfExtentM,
        new THREE.Vector2(skirtHalfExtentM * 2.0, skirtHalfExtentM * 2.0)
      )
    }

    const prevRT = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    const prevClearAlpha = renderer.getClearAlpha()
    renderer.getClearColor(_savedBakeClearColor)

    const dummyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

    const coreBakeScene = new THREE.Scene()
    const coreBakeMesh = new THREE.Mesh(coreGeometry, coreBakeMat)
    coreBakeMesh.frustumCulled = false
    coreBakeScene.add(coreBakeMesh)

    const skirtBakeScene = new THREE.Scene()
    // Render core terrain inside the skirt hole first so inner perimeter mipmaps bleed seamlessly!
    const coreUnderSkirtMesh = new THREE.Mesh(coreGeometry, coreIntoSkirtBakeMat)
    coreUnderSkirtMesh.frustumCulled = false
    coreUnderSkirtMesh.renderOrder = 0
    const skirtBakeMesh = new THREE.Mesh(skirtGeometry, skirtBakeMat)
    skirtBakeMesh.frustumCulled = false
    skirtBakeMesh.renderOrder = 1
    skirtBakeScene.add(coreUnderSkirtMesh, skirtBakeMesh)

    renderer.autoClear = true
    renderer.setClearColor(0x557744, 0)

    renderer.setRenderTarget(coreBakedRT)
    renderer.render(coreBakeScene, dummyCam)

    renderer.setRenderTarget(skirtBakedRT)
    renderer.render(skirtBakeScene, dummyCam)

    renderer.setRenderTarget(prevRT)
    renderer.setClearColor(_savedBakeClearColor, prevClearAlpha)
    renderer.autoClear = prevAutoClear

    coreHandle.uBakedAlbedoMap.value = coreBakedRT.texture
    coreHandle.uUseBakedAlbedo.value = 1.0
    skirtHandle.uBakedAlbedoMap.value = skirtBakedRT.texture
    skirtHandle.uUseBakedAlbedo.value = 1.0
  }

  const repaintRoadOverlay = (
    roads: ReadonlyArray<RoadOverlayPolyline>,
    courtyards: ReadonlyArray<CourtyardOverlayPatch> = initialCourtyards
  ): void => {
    if (!roadCanvas) return
    const ctx = roadCanvas.getContext('2d')
    if (!ctx) return
    paintRoadOverlayCanvas(
      ctx,
      ROAD_CANVAS_RES,
      terrain.worldWidthM,
      terrain.worldDepthM,
      augmentWithDryPastoralCountryTrails(terrain, roads),
      courtyards
    )
    roadOverlayTexture.needsUpdate = true
    // Re-bake static core albedo whenever roads are updated post-init
    if (lastBakeRenderer && coreBakedRT) {
      bakeStaticAlbedo(lastBakeRenderer)
    }
  }

  const dispose = (): void => {
    coreGeometry.dispose()
    skirtGeometry.dispose()
    coreMaterial.dispose()
    skirtMaterial.dispose()
    cliffOutcropsMesh.geometry.dispose()
    talusLedgesMesh.geometry.dispose()
    rockMaterial.dispose()
    roadOverlayTexture.dispose()
    coreBakedRT?.dispose()
    skirtBakedRT?.dispose()
    coreBakeMat?.dispose()
    coreIntoSkirtBakeMat?.dispose()
    skirtBakeMat?.dispose()
    coreBakedRT = null
    skirtBakedRT = null
    coreBakeMat = null
    coreIntoSkirtBakeMat = null
    skirtBakeMat = null
    lastBakeRenderer = null
  }

  return {
    group,
    coreMesh,
    skirtMesh,
    cliffOutcropsMesh,
    talusLedgesMesh,
    roadOverlayTexture,
    sampleRenderedHeight,
    repaintRoadOverlay,
    bakeStaticAlbedo,
    dispose,
  }
}
