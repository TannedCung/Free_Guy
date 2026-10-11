#!/usr/bin/env npx tsx
/**
 * Multi-Angle Forensic Elevation, Submersion, Portal-Step, Slope-Burial & Overlap Auditor
 * for Studio Ghibli Na Hang Hydroelectric Dam 3D (`world3d_nahang`).
 *
 * Run from `frontend/`:
 *   npx tsx ../scripts/na_hang_ghibli/audit_junctions.ts
 *   npx tsx ../scripts/na_hang_ghibli/audit_junctions.ts --strict
 */
import * as THREE from '../../frontend/node_modules/three/build/three.module.js'
import { getNaHangWorldModel } from '../../frontend/src/world3d_nahang/core/worldModel'
import type {
  NaHangWorldModel,
  RoadCorridor,
  RoadDeckSpan,
  Vec2XZ,
} from '../../frontend/src/world3d_nahang/core/worldTypes'
import {
  createGhibliShaderUniforms,
  type NaHangTerrainAccess,
} from '../../frontend/src/world3d_nahang/GhibliMaterials'
import {
  assembleNaHangWorld,
  type PlacedStructureRecord,
} from '../../frontend/src/world3d_nahang/WorldAssembly'
import { createNaHangForestsAndMeadows } from '../../frontend/src/world3d_nahang/ForestsAndMeadows'

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function fmt(n: number, digits = 2): string {
  return n.toFixed(digits)
}

/**
 * Replicates `World3DCanvas.tsx`'s `sampleCarvedTerrainHeight(x, z)` so our forensic
 * audit inspects BOTH raw `world.getTerrainHeight(x, z)` AND the rendered terrain mesh height!
 */
function buildCanvasCarvedHeightSampler(world: NaHangWorldModel): (x: number, z: number) => number {
  const weirPt = world.spillwayProfile.weirCenter
  const chuteEndPt = world.spillwayProfile.chuteEnd
  const dxCh = chuteEndPt[0] - weirPt[0]
  const dzCh = chuteEndPt[1] - weirPt[1]
  const lenCh = Math.hypot(dxCh, dzCh) || 1
  const uxCh = dxCh / lenCh
  const uzCh = dzCh / lenCh

  const kneePt = world.damCrestPolyline[7]
  const seEndPt = world.damCrestPolyline[world.damCrestPolyline.length - 1]
  const dxSe = seEndPt[0] - kneePt[0]
  const dzSe = seEndPt[1] - kneePt[1]
  const lenSe = Math.hypot(dxSe, dzSe) || 1
  const uxSe = dxSe / lenSe
  const uzSe = dzSe / lenSe

  const wingStartPt = world.damCrestPolyline[5]
  const wingMidPt = world.damCrestPolyline[6]
  const dxWingA = wingMidPt[0] - wingStartPt[0]
  const dzWingA = wingMidPt[1] - wingStartPt[1]
  const lenWingA = Math.hypot(dxWingA, dzWingA) || 1
  const uxWingA = dxWingA / lenWingA
  const uzWingA = dzWingA / lenWingA

  const dxWingB = kneePt[0] - wingMidPt[0]
  const dzWingB = kneePt[1] - wingMidPt[1]
  const lenWingB = Math.hypot(dxWingB, dzWingB) || 1
  const uxWingB = dxWingB / lenWingB
  const uzWingB = dzWingB / lenWingB

  const phAnchor = world.landmarks.powerhouse
  const nwUx = -uzCh
  const nwUz = uxCh
  const phCx = phAnchor.x + uxCh * 8.5 + nwUx * 3.0
  const phCz = phAnchor.z + uzCh * 8.5 + nwUz * 3.0

  const terracePadIds = [
    { lm: world.landmarks.la_ca_quan_cafe, rInner: 8.5, rOuter: 19.0, maxCut: 1.8 },
    { lm: world.landmarks.na_hang_camping, rInner: 10.5, rOuter: 22.0, maxCut: 1.2 },
    { lm: world.landmarks.substation_220kv, rInner: 34.0, rOuter: 54.0, maxCut: 2.2 },
    { lm: world.landmarks.tay_homestead_west_1, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_west_2, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_west_3, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_west_4, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_south_1, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_south_2, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
    { lm: world.landmarks.tay_homestead_south_3, rInner: 7.5, rOuter: 15.5, maxCut: 1.3 },
  ]
  const terracePads = [
    ...terracePadIds.map((p) => ({
      x: p.lm.x,
      z: p.lm.z,
      centerY: world.getTerrainHeight(p.lm.x, p.lm.z),
      rInner: p.rInner,
      rOuter: p.rOuter,
      maxCut: p.maxCut,
    })),
    { x: -584, z: 254, centerY: world.getTerrainHeight(-584, 254), rInner: 8.5, rOuter: 17.0, maxCut: 1.4 },
    { x: -598, z: 274, centerY: world.getTerrainHeight(-598, 274), rInner: 5.5, rOuter: 12.0, maxCut: 1.1 },
    { x: -622, z: 246, centerY: world.getTerrainHeight(-622, 246), rInner: 5.5, rOuter: 12.0, maxCut: 1.1 },
    { x: -576, z: 236, centerY: world.getTerrainHeight(-576, 236), rInner: 8.0, rOuter: 16.5, maxCut: 1.6 },
  ]

  return (x: number, z: number): number => {
    let h = world.getTerrainHeight(x, z)

    const rxCh = x - weirPt[0]
    const rzCh = z - weirPt[1]
    const sCh = rxCh * uxCh + rzCh * uzCh
    const latCh = Math.abs(-rxCh * uzCh + rzCh * uxCh)
    const maxChuteReach = Math.max(lenCh + 14.0, 138.0)
    if (sCh > -6.0 && sCh < maxChuteReach && latCh < 62.0) {
      let chuteFloorTarget = 80.0
      if (sCh <= 8.0) {
        chuteFloorTarget = 80.0
      } else if (sCh <= 56.0) {
        chuteFloorTarget = THREE.MathUtils.lerp(80.0, 48.0, (sCh - 8.0) / 48.0)
      } else if (sCh <= 100.0) {
        chuteFloorTarget = 46.2
      } else {
        chuteFloorTarget = THREE.MathUtils.lerp(
          46.2,
          39.2,
          THREE.MathUtils.clamp((sCh - 100.0) / Math.max(18.0, maxChuteReach - 100.0), 0, 1),
        )
      }
      if (latCh < 40.2) {
        const wLong =
          THREE.MathUtils.smoothstep(sCh, -6.0, 4.0) *
          (1.0 - THREE.MathUtils.smoothstep(sCh, maxChuteReach - 14.0, maxChuteReach))
        const wLat = 1.0 - THREE.MathUtils.smoothstep(latCh, 36.8, 40.2)
        const w = wLong * wLat
        if (w > 0.001) h = THREE.MathUtils.lerp(h, Math.min(h, chuteFloorTarget), w)
      } else if (sCh > 2.0 && sCh < 122.0 && !world.isTailraceWater(x, z) && !world.isReservoirWater(x, z)) {
        const wLongSh =
          THREE.MathUtils.smoothstep(sCh, 2.0, 12.0) *
          (1.0 - THREE.MathUtils.smoothstep(sCh, 108.0, 122.0))
        const wLatSh =
          THREE.MathUtils.smoothstep(latCh, 39.2, 41.5) *
          (1.0 - THREE.MathUtils.smoothstep(latCh, 46.0, 62.0))
        const wSh = wLongSh * wLatSh * 0.72
        if (wSh > 0.001) {
          const wallShoulderY = Math.max(world.TAILRACE_WATER_Y + 0.8, chuteFloorTarget + 7.2)
          h = THREE.MathUtils.lerp(h, wallShoulderY, wSh)
        }
      }
    }

    const rxSe = x - kneePt[0]
    const rzSe = z - kneePt[1]
    const sSe = rxSe * uxSe + rzSe * uzSe
    const dDownSe = -rxSe * uzSe + rzSe * uxSe
    if (sSe > -6.0 && sSe < lenSe - 12.0 && dDownSe > 5.0 && dDownSe < 60.0) {
      const wLong =
        THREE.MathUtils.smoothstep(sSe, -6.0, 6.0) *
        (1.0 - THREE.MathUtils.smoothstep(sSe, lenSe - 24.0, lenSe - 12.0))
      const wDown =
        THREE.MathUtils.smoothstep(dDownSe, 5.0, 9.0) *
        (1.0 - THREE.MathUtils.smoothstep(dDownSe, 52.0, 60.0))
      const w = wLong * wDown
      if (w > 0.001) {
        const riprapSlopeY = 96.5 - (dDownSe - 5.5) / 1.45 - 2.6
        h = THREE.MathUtils.lerp(h, Math.min(h, riprapSlopeY), w)
      }
    }

    const wingSegs: ReadonlyArray<{
      p0: readonly [number, number]
      ux: number
      uz: number
      len: number
    }> = [
      { p0: wingStartPt, ux: uxWingA, uz: uzWingA, len: lenWingA },
      { p0: wingMidPt, ux: uxWingB, uz: uzWingB, len: lenWingB },
    ]
    let minAbsWingDist = Infinity
    let bestSignedDownWing = -999.0
    let bestAlongOk = false
    for (let wi = 0; wi < wingSegs.length; wi++) {
      const ws = wingSegs[wi]
      const rxW = x - ws.p0[0]
      const rzW = z - ws.p0[1]
      const sClamped = THREE.MathUtils.clamp(rxW * ws.ux + rzW * ws.uz, 0, ws.len)
      const cxW = ws.p0[0] + ws.ux * sClamped
      const czW = ws.p0[1] + ws.uz * sClamped
      const dSeg = Math.hypot(x - cxW, z - czW)
      if (dSeg < minAbsWingDist) {
        minAbsWingDist = dSeg
        bestSignedDownWing = -(x - cxW) * ws.uz + (z - czW) * ws.ux
        const rawS = rxW * ws.ux + rzW * ws.uz
        bestAlongOk = (wi > 0 || rawS > 2.0) && (wi < wingSegs.length - 1 || rawS < ws.len + 16.0)
      }
    }
    if (bestAlongOk && bestSignedDownWing > 5.0 && minAbsWingDist > 5.0 && minAbsWingDist < 60.0) {
      const wDownW =
        THREE.MathUtils.smoothstep(minAbsWingDist, 5.0, 8.2) *
        (1.0 - THREE.MathUtils.smoothstep(minAbsWingDist, 50.0, 60.0))
      if (wDownW > 0.001) {
        const wingSlopeY = 96.5 - Math.max(0, minAbsWingDist - 5.2) / 1.45 - 3.4
        h = THREE.MathUtils.lerp(h, Math.min(h, wingSlopeY), wDownW)
      }
    }

    const rKnee = Math.hypot(rxSe, rzSe)
    if (rKnee > 5.0 && rKnee < 58.0 && (dDownSe > 3.5 || bestSignedDownWing > 3.5)) {
      const wKnee =
        THREE.MathUtils.smoothstep(rKnee, 5.0, 8.5) *
        (1.0 - THREE.MathUtils.smoothstep(rKnee, 50.0, 58.0))
      if (wKnee > 0.001) {
        const kneeSlopeY = 96.5 - (rKnee - 5.5) / 1.45 - 3.2
        h = THREE.MathUtils.lerp(h, Math.min(h, kneeSlopeY), wKnee)
      }
    }

    const rxPh = x - phCx
    const rzPh = z - phCz
    const phLocalX = rxPh * nwUx + rzPh * nwUz
    const phLocalZ = rxPh * uxCh + rzPh * uzCh
    if (phLocalX > -45.0 && phLocalX < 25.0 && phLocalZ > 16.5 && phLocalZ < 48.0) {
      const wPx =
        THREE.MathUtils.smoothstep(phLocalX, -45.0, -40.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalX, 20.0, 25.0))
      const wPz =
        THREE.MathUtils.smoothstep(phLocalZ, 16.5, 20.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalZ, 40.0, 48.0))
      const wP = wPx * wPz
      if (wP > 0.001) h = THREE.MathUtils.lerp(h, Math.min(h, 39.2), wP)
    } else if (phLocalX > -47.0 && phLocalX < 49.0 && phLocalZ > -52.0 && phLocalZ < -19.5) {
      const wIx =
        THREE.MathUtils.smoothstep(phLocalX, -47.0, -41.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalX, 43.0, 49.0))
      const wIz =
        THREE.MathUtils.smoothstep(phLocalZ, -52.0, -46.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalZ, -22.5, -19.5))
      const wI = wIx * wIz
      if (wI > 0.001) {
        const uBack = THREE.MathUtils.clamp((-phLocalZ - 20.0) / 32.0, 0, 1)
        const intakeCutY = 47.0 + uBack * 44.5
        h = THREE.MathUtils.lerp(h, Math.min(h, intakeCutY), wI)
      }
    } else if (
      phLocalX > 43.0 &&
      phLocalX < 74.0 &&
      phLocalZ > -18.0 &&
      phLocalZ < 15.0 &&
      !world.isTailraceWater(x, z)
    ) {
      const wBx =
        THREE.MathUtils.smoothstep(phLocalX, 43.0, 47.5) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalX, 62.0, 74.0))
      const wBz =
        THREE.MathUtils.smoothstep(phLocalZ, -18.0, -12.0) *
        (1.0 - THREE.MathUtils.smoothstep(phLocalZ, 9.5, 15.0))
      const wB = wBx * wBz * 0.65
      if (wB > 0.001) h = THREE.MathUtils.lerp(h, 53.0, wB)
    }

    for (let i = 0; i < terracePads.length; i++) {
      const tp = terracePads[i]
      const dxT = x - tp.x
      const dzT = z - tp.z
      if (Math.abs(dxT) > tp.rOuter || Math.abs(dzT) > tp.rOuter) continue
      const r = Math.hypot(dxT, dzT)
      if (r > 1.5 && r < tp.rOuter && !world.isTailraceWater(x, z) && !world.isReservoirWater(x, z)) {
        const wIn = THREE.MathUtils.smoothstep(r, 1.5, tp.rInner * 0.55)
        const wOut = 1.0 - THREE.MathUtils.smoothstep(r, tp.rInner, tp.rOuter)
        const wPad = wIn * wOut * 0.68
        if (wPad > 0.001) {
          const clampedTarget = THREE.MathUtils.clamp(tp.centerY, h - tp.maxCut, h + tp.maxCut * 0.65)
          h = THREE.MathUtils.lerp(h, clampedTarget, wPad)
        }
      }
    }

    if (
      world.isReservoirWater(x, z) &&
      world.isReservoirWater(x + 8, z) &&
      world.isReservoirWater(x - 8, z) &&
      world.isReservoirWater(x, z + 8) &&
      world.isReservoirWater(x, z - 8)
    ) {
      h = Math.min(h, world.RESERVOIR_WATER_Y - 1.85)
    }

    return h
  }
}

/**
 * Interpolates a road corridor at exact arc-length station `s` (`0 .. rd.totalLengthM`).
 */
function sampleRoadAtStation(rd: RoadCorridor, stationM: number): {
  x: number
  z: number
  roadY: number
  dirX: number
  dirZ: number
  onDeck: boolean
  deckSpan: RoadDeckSpan | null
} {
  const s = clamp(stationM, 0, rd.totalLengthM)
  const samples = rd.samples
  let hi = 1
  while (hi < samples.length - 1 && samples[hi].stationM < s) {
    hi++
  }
  const a = samples[hi - 1]
  const b = samples[hi]
  const span = Math.max(1e-6, b.stationM - a.stationM)
  const t = clamp((s - a.stationM) / span, 0, 1)
  const x = lerp(a.x, b.x, t)
  const z = lerp(a.z, b.z, t)
  let dx = lerp(a.dirX, b.dirX, t)
  let dz = lerp(a.dirZ, b.dirZ, t)
  const dl = Math.hypot(dx, dz) || 1
  dx /= dl
  dz /= dl

  let deckSpan: RoadDeckSpan | null = null
  for (const sp of rd.deckSpans) {
    if (s >= sp.fromStationM - 1e-6 && s <= sp.toStationM + 1e-6) {
      deckSpan = sp
      break
    }
  }
  const onDeck = deckSpan !== null
  const roadY = deckSpan
    ? lerp(
        deckSpan.startDeckY,
        deckSpan.endDeckY,
        clamp((s - deckSpan.fromStationM) / Math.max(1e-6, deckSpan.toStationM - deckSpan.fromStationM), 0, 1),
      )
    : lerp(a.y, b.y, t)

  return { x, z, roadY, dirX: dx, dirZ: dz, onDeck, deckSpan }
}

/**
 * Searches within `maxRadiusM` of `(x, z)` for any reservoir or tailrace water cell
 * and returns the highest nearby water surface datum (or `null` if dry everywhere nearby).
 */
function findNearbyWaterY(world: NaHangWorldModel, x: number, z: number, maxRadiusM = 16.0): {
  directWaterY: number | null
  nearbyWaterY: number | null
  nearestWaterDistM: number
  waterKind: string
} {
  const directWaterY = world.getWaterSurfaceY(x, z)
  if (directWaterY !== null) {
    return {
      directWaterY,
      nearbyWaterY: directWaterY,
      nearestWaterDistM: 0.0,
      waterKind: String(world.getWaterKind(x, z)),
    }
  }
  const dirs = 16
  for (let r = 2.0; r <= maxRadiusM; r += 2.0) {
    let bestY: number | null = null
    let bestKind = ''
    for (let k = 0; k < dirs; k++) {
      const ang = (k / dirs) * Math.PI * 2
      const sx = x + Math.cos(ang) * r
      const sz = z + Math.sin(ang) * r
      const wy = world.getWaterSurfaceY(sx, sz)
      if (wy !== null && (bestY === null || wy > bestY)) {
        bestY = wy
        bestKind = String(world.getWaterKind(sx, sz))
      }
    }
    if (bestY !== null) {
      return {
        directWaterY: null,
        nearbyWaterY: bestY,
        nearestWaterDistM: r,
        waterKind: bestKind,
      }
    }
  }
  return { directWaterY: null, nearbyWaterY: null, nearestWaterDistM: Infinity, waterKind: 'none' }
}

/**
 * Computes exact 2D Oriented Bounding Box (OBB) signed edge-to-edge clearance in meters
 * (`< 0` means penetration depth, `>= 0` means minimum horizontal gap between footprints).
 */
function computeObbClearance2D(a: PlacedStructureRecord, b: PlacedStructureRecord): number {
  const getAxesAndCorners = (st: PlacedStructureRecord) => {
    const c = Math.cos(st.yawRad)
    const s = Math.sin(st.yawRad)
    // Local +X -> (c, -s), Local +Z -> (s, c)
    const ux: Vec2XZ = [c, -s]
    const uz: Vec2XZ = [s, c]
    const hw = st.footprintM[0] * 0.5
    const hd = st.footprintM[1] * 0.5
    const corners: Vec2XZ[] = [
      [st.worldX - ux[0] * hw - uz[0] * hd, st.worldZ - ux[1] * hw - uz[1] * hd],
      [st.worldX + ux[0] * hw - uz[0] * hd, st.worldZ + ux[1] * hw - uz[1] * hd],
      [st.worldX + ux[0] * hw + uz[0] * hd, st.worldZ + ux[1] * hw + uz[1] * hd],
      [st.worldX - ux[0] * hw + uz[0] * hd, st.worldZ - ux[1] * hw + uz[1] * hd],
    ]
    return { axes: [ux, uz], corners }
  }

  const obbA = getAxesAndCorners(a)
  const obbB = getAxesAndCorners(b)
  const candidateAxes: Vec2XZ[] = [...obbA.axes, ...obbB.axes]
  const dx = b.worldX - a.worldX
  const dz = b.worldZ - a.worldZ
  const centerDist = Math.hypot(dx, dz)
  if (centerDist > 1e-5) {
    candidateAxes.push([dx / centerDist, dz / centerDist])
  }

  let maxGap = -Infinity
  for (const [ax, az] of candidateAxes) {
    let minA = Infinity
    let maxA = -Infinity
    for (const [px, pz] of obbA.corners) {
      const proj = px * ax + pz * az
      if (proj < minA) minA = proj
      if (proj > maxA) maxA = proj
    }
    let minB = Infinity
    let maxB = -Infinity
    for (const [px, pz] of obbB.corners) {
      const proj = px * ax + pz * az
      if (proj < minB) minB = proj
      if (proj > maxB) maxB = proj
    }
    const gap = Math.max(minB - maxA, minA - maxB)
    if (gap > maxGap) maxGap = gap
  }

  if (maxGap <= 0) {
    // Overlapping on all separating axes -> maxGap is negative penetration depth
    return maxGap
  }

  // Exact Euclidean point-to-OBB minimum distance between the 2 convex rectangles
  const pointToObbDist = (px: number, pz: number, st: PlacedStructureRecord): number => {
    const c = Math.cos(st.yawRad)
    const s = Math.sin(st.yawRad)
    const rx = px - st.worldX
    const rz = pz - st.worldZ
    const lx = Math.abs(rx * c - rz * s)
    const lz = Math.abs(rx * s + rz * c)
    const qx = Math.max(0, lx - st.footprintM[0] * 0.5)
    const qz = Math.max(0, lz - st.footprintM[1] * 0.5)
    return Math.hypot(qx, qz)
  }

  const segDist = (p1: Vec2XZ, p2: Vec2XZ, q1: Vec2XZ, q2: Vec2XZ): number => {
    const ptSeg = (p: Vec2XZ, aPt: Vec2XZ, bPt: Vec2XZ): number => {
      const vx = bPt[0] - aPt[0]
      const vz = bPt[1] - aPt[1]
      const l2 = vx * vx + vz * vz
      const t = l2 < 1e-9 ? 0 : clamp(((p[0] - aPt[0]) * vx + (p[1] - aPt[1]) * vz) / l2, 0, 1)
      return Math.hypot(p[0] - (aPt[0] + vx * t), p[1] - (aPt[1] + vz * t))
    }
    return Math.min(ptSeg(p1, q1, q2), ptSeg(p2, q1, q2), ptSeg(q1, p1, p2), ptSeg(q2, p1, p2))
  }

  let bestDist = Infinity
  for (const [px, pz] of obbA.corners) bestDist = Math.min(bestDist, pointToObbDist(px, pz, b))
  for (const [px, pz] of obbB.corners) bestDist = Math.min(bestDist, pointToObbDist(px, pz, a))
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      bestDist = Math.min(
        bestDist,
        segDist(obbA.corners[i], obbA.corners[(i + 1) % 4], obbB.corners[j], obbB.corners[(j + 1) % 4]),
      )
    }
  }
  return bestDist
}

function extractInstancedPositions(mesh: THREE.InstancedMesh): Array<{ x: number; y: number; z: number }> {
  const out: Array<{ x: number; y: number; z: number }> = []
  const m = new THREE.Matrix4()
  const p = new THREE.Vector3()
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m)
    p.setFromMatrixPosition(m)
    out.push({ x: p.x, y: p.y, z: p.z })
  }
  return out
}

function main(): void {
  const strictExit = process.argv.includes('--strict')
  const world = getNaHangWorldModel()
  const sharedUniforms = createGhibliShaderUniforms(world.TAILRACE_WATER_Y)
  const sampleCarvedY = buildCanvasCarvedHeightSampler(world)

  const assemblySys = assembleNaHangWorld({ world, sharedUniforms })

  const normalScratch = new THREE.Vector3()
  const terrainAccess: NaHangTerrainAccess = {
    worldWidthM: world.WORLD_WIDTH_M,
    worldDepthM: world.WORLD_DEPTH_M,
    reservoirWaterY: world.RESERVOIR_WATER_Y,
    spillwayWeirY: world.SPILLWAY_WEIR_Y,
    tailraceWaterY: world.TAILRACE_WATER_Y,
    getTerrainHeight: sampleCarvedY,
    getSkirtTerrainHeight: (x, z) => world.getSkirtTerrainHeight(x, z),
    getTerrainNormal: (x, z, out) => {
      const dst = out ?? normalScratch
      const n = world.getTerrainNormal(x, z)
      return dst.set(n[0], n[1], n[2])
    },
    getBiomeSample: (x, z) => world.biomeSampler.sampleBiome(x, z),
    isReservoirWater: (x, z) => world.isReservoirWater(x, z),
    isTailraceWater: (x, z) => world.isTailraceWater(x, z),
    getRoadDistance: (x, z) => world.queryRoadNearest(x, z).distanceM,
    isStructureFootprint: (x, z) => assemblySys.isStructureFootprint(x, z),
  }

  const foliageSys = createNaHangForestsAndMeadows({
    terrain: terrainAccess,
    sharedUniforms,
    meadowClearings: assemblySys.meadowClearings,
  })

  let totalFlags = 0

  console.log('==========================================================================================')
  console.log('  NA HANG STUDIO GHIBLI 3D — MULTI-ANGLE FORENSIC JUNCTION & COLLISION AUDIT REPORT')
  console.log('==========================================================================================')
  console.log(
    `World Extents: ±${world.HALF_WORLD_W}m × ±${world.HALF_WORLD_D}m | ` +
      `DAM_CREST_Y=${world.DAM_CREST_Y}m | RESERVOIR_Y=${world.RESERVOIR_WATER_Y}m | ` +
      `WEIR_Y=${world.SPILLWAY_WEIR_Y}m | TAILRACE_Y=${world.TAILRACE_WATER_Y}m`,
  )
  console.log(`Assembled Structures: ${assemblySys.placedStructures.length} | Roads: ${Object.keys(world.roads).length}`)

  // ============================================================================================
  // CHECK 1: Road-vs-Water Submersion & Freeboard Check (0.5m dense sampling along all 5 roads)
  // ============================================================================================
  console.log('\n------------------------------------------------------------------------------------------')
  console.log('[CHECK 1] ROAD-VS-WATER SUBMERSION & FREEBOARD CHECK (0.5m dense sampling, center & ±0.8*flatHalfW)')
  console.log('------------------------------------------------------------------------------------------')

  interface RoadWaterFlag {
    roadId: string
    stationM: number
    probe: 'center' | 'left' | 'right'
    x: number
    z: number
    terrainY: number
    waterY: number
    freeboardM: number
    submergedDirect: boolean
    inCore: boolean
    waterKind: string
  }

  const roadWaterFlags: RoadWaterFlag[] = []
  for (const rd of Object.values(world.roads)) {
    const stepM = 0.5
    const nSteps = Math.floor(rd.totalLengthM / stepM)
    let rdFlagCount = 0
    let minFreeboard = Infinity
    let minFbStation = 0

    for (let k = 0; k <= nSteps; k++) {
      const s = k * stepM
      const pt = sampleRoadAtStation(rd, s)
      if (pt.onDeck) continue

      const perpX = -pt.dirZ
      const perpZ = pt.dirX
      const edgeOff = rd.flatHalfW * 0.8
      const probes: ReadonlyArray<{ label: 'center' | 'left' | 'right'; x: number; z: number }> = [
        { label: 'center', x: pt.x, z: pt.z },
        { label: 'left', x: pt.x - perpX * edgeOff, z: pt.z - perpZ * edgeOff },
        { label: 'right', x: pt.x + perpX * edgeOff, z: pt.z + perpZ * edgeOff },
      ]

      for (const pr of probes) {
        const inCore =
          Math.abs(pr.x) <= world.HALF_WORLD_W && Math.abs(pr.z) <= world.HALF_WORLD_D
        if (!inCore) continue

        const terrainY = world.getTerrainHeight(pr.x, pr.z)
        const wat = findNearbyWaterY(world, pr.x, pr.z, 16.0)
        if (wat.nearbyWaterY !== null) {
          const fb = terrainY - wat.nearbyWaterY
          if (fb < minFreeboard) {
            minFreeboard = fb
            minFbStation = s
          }
        }
        if (wat.directWaterY !== null || (wat.nearbyWaterY !== null && terrainY < wat.nearbyWaterY + 0.45)) {
          const refWaterY = wat.directWaterY ?? wat.nearbyWaterY!
          rdFlagCount++
          roadWaterFlags.push({
            roadId: rd.id,
            stationM: s,
            probe: pr.label,
            x: pr.x,
            z: pr.z,
            terrainY,
            waterY: refWaterY,
            freeboardM: terrainY - refWaterY,
            submergedDirect: wat.directWaterY !== null,
            inCore,
            waterKind: wat.waterKind,
          })
        }
      }
    }

    const fbSummary = Number.isFinite(minFreeboard)
      ? `minShoreFreeboard=${fmt(minFreeboard)}m @ s=${fmt(minFbStation, 1)}m`
      : 'no water within 16m'
    console.log(
      `  Road ${rd.id.padEnd(18)} | len=${fmt(rd.totalLengthM, 1).padStart(6)}m | flatHalfW=${fmt(rd.flatHalfW, 1)}m | ${fbSummary} | flaggedProbes=${rdFlagCount}`,
    )
  }

  // Group contiguous station intervals per (roadId, probe) and print exact worst & boundary samples
  if (roadWaterFlags.length === 0) {
    console.log('  => PASS: 0 road-vs-water submersion or low-freeboard (< +0.45m) samples across all 5 roads.')
  } else {
    totalFlags += roadWaterFlags.length
    console.log(`  => FLAGGED ${roadWaterFlags.length} dense probe samples (< +0.45m freeboard or direct water hit):`)
    const byRoad = new Map<string, RoadWaterFlag[]>()
    for (const fl of roadWaterFlags) {
      const list = byRoad.get(fl.roadId) ?? []
      list.push(fl)
      byRoad.set(fl.roadId, list)
    }
    for (const [roadId, list] of byRoad.entries()) {
      list.sort((a, b) => a.stationM - b.stationM || a.probe.localeCompare(b.probe))
      // Condense into contiguous station spans (gap <= 1.5m) while printing worst sample + sample rows
      let spanStart = list[0]
      let spanEnd = list[0]
      let spanWorst = list[0]
      const spans: Array<{ start: RoadWaterFlag; end: RoadWaterFlag; worst: RoadWaterFlag; count: number }> = []
      let count = 1
      for (let i = 1; i < list.length; i++) {
        const cur = list[i]
        if (cur.stationM - spanEnd.stationM <= 1.5) {
          spanEnd = cur
          count++
          if (cur.freeboardM < spanWorst.freeboardM || (cur.submergedDirect && !spanWorst.submergedDirect)) {
            spanWorst = cur
          }
        } else {
          spans.push({ start: spanStart, end: spanEnd, worst: spanWorst, count })
          spanStart = cur
          spanEnd = cur
          spanWorst = cur
          count = 1
        }
      }
      spans.push({ start: spanStart, end: spanEnd, worst: spanWorst, count })

      for (const sp of spans) {
        const w = sp.worst
        console.log(
          `     [FLAG] ${roadId} s=[${fmt(sp.start.stationM, 1)}..${fmt(sp.end.stationM, 1)}m] (${sp.count} probes) | ` +
            `WORST @ s=${fmt(w.stationM, 1)}m (${w.probe}) xz=(${fmt(w.x, 1)}, ${fmt(w.z, 1)}) ` +
            `terrainY=${fmt(w.terrainY, 2)}m vs waterY=${fmt(w.waterY, 2)}m (${w.waterKind}, directWater=${w.submergedDirect}, freeboard=${fmt(w.freeboardM, 2)}m)`,
        )
      }
      // Print representative 2.5m-spaced station rows inside flagged zones
      let lastPrintedS = -999
      let printedRows = 0
      for (const fl of list) {
        if (fl.stationM - lastPrintedS >= 2.5 && printedRows < 28) {
          lastPrintedS = fl.stationM
          printedRows++
          console.log(
            `        sample: road=${fl.roadId} s=${fmt(fl.stationM, 1)}m side=${fl.probe.padEnd(6)} ` +
              `xz=(${fmt(fl.x, 1)}, ${fmt(fl.z, 1)}) terrainY=${fmt(fl.terrainY, 2)}m waterY=${fmt(fl.waterY, 2)}m (${fl.waterKind}${fl.submergedDirect ? ', DIRECT_SUBMERGED' : ''})`,
          )
        }
      }
    }
  }

  // ============================================================================================
  // CHECK 2: Bridge-to-Terrain Portal Step Check (`gam_river_bridge_span` & `spillway_crest_bridge_span`)
  // ============================================================================================
  console.log('\n------------------------------------------------------------------------------------------')
  console.log('[CHECK 2] BRIDGE-TO-TERRAIN PORTAL STEP CHECK (-20m, -10m, -5m, -2m, 0m, +2m, +5m, +10m, +20m)')
  console.log('------------------------------------------------------------------------------------------')

  let portalFlagCount = 0
  const offsetsToMeasure = [-20, -10, -5, -2, 0, 2, 5, 10, 20]

  for (const rd of Object.values(world.roads)) {
    for (const sp of rd.deckSpans) {
      const portals: ReadonlyArray<{
        tag: string
        portalStationM: number
        portalDeckY: number
        landSideSign: -1 | 1
      }> = [
        { tag: 'START_PORTAL', portalStationM: sp.fromStationM, portalDeckY: sp.startDeckY, landSideSign: -1 },
        { tag: 'END_PORTAL', portalStationM: sp.toStationM, portalDeckY: sp.endDeckY, landSideSign: 1 },
      ]

      for (const portal of portals) {
        const portalPt = sampleRoadAtStation(rd, portal.portalStationM)
        const bankHint =
          sp.id === 'gam_river_bridge_span'
            ? portal.tag === 'START_PORTAL'
              ? 'East/SE Bank'
              : 'West/NW Bank'
            : portal.tag === 'START_PORTAL'
              ? 'SE Intake Side'
              : 'NW Abutment Side'
        console.log(
          `  Span ${sp.id} (${rd.id}) — ${portal.tag} [${bankHint}] @ s=${fmt(portal.portalStationM, 2)}m ` +
            `xz=(${fmt(portalPt.x, 1)}, ${fmt(portalPt.z, 1)}) bridgeDeckY=${fmt(portal.portalDeckY, 2)}m:`,
        )

        // Print exact requested profile offsets (-20, -10, -5, -2, 0, +2, +5, +10, +20 where negative = terrestrial approach, positive = onto bridge deck!)
        for (const relFromLandToDeck of offsetsToMeasure) {
          // Define negative offset = terrestrial approach outside deck, 0 = portal, positive = inside deck span!
          const sQuery = portal.portalStationM - portal.landSideSign * relFromLandToDeck
          const q = sampleRoadAtStation(rd, sQuery)
          const terrY = world.getTerrainHeight(q.x, q.z)
          const carvedY = sampleCarvedY(q.x, q.z)
          const walkY = world.getWalkableHeight(q.x, q.z)
          const tag = relFromLandToDeck < 0 ? 'TERRAIN_APPROACH' : relFromLandToDeck === 0 ? 'PORTAL_THRESHOLD' : 'ON_BRIDGE_DECK  '
          console.log(
            `     offset=${(relFromLandToDeck >= 0 ? '+' : '') + relFromLandToDeck}m (s=${fmt(sQuery, 1)}m) [${tag}] ` +
              `xz=(${fmt(q.x, 1)}, ${fmt(q.z, 1)}) | walkableY=${fmt(walkY, 2)}m | roadProfileY=${fmt(q.roadY, 2)}m | ` +
              `terrainY=${fmt(terrY, 2)}m (carved=${fmt(carvedY, 2)}m) | deckDiff=${fmt(terrY - portal.portalDeckY, 2)}m`,
          )
        }

        // Dense 2.5m step scan across [-20m .. +5m] (land approach -> portal -> deck) on walkableY and terrestrial terrainY
        for (let d = -20; d <= 2.5; d += 2.5) {
          const sA = portal.portalStationM - portal.landSideSign * d
          const sB = portal.portalStationM - portal.landSideSign * (d + 2.5)
          const qA = sampleRoadAtStation(rd, sA)
          const qB = sampleRoadAtStation(rd, sB)
          const wA = world.getWalkableHeight(qA.x, qA.z)
          const wB = world.getWalkableHeight(qB.x, qB.z)
          const dyWalk = Math.abs(wB - wA)
          if (dyWalk > 0.45) {
            portalFlagCount++
            console.log(
              `     [FLAG] Walkable step |dy|=${fmt(dyWalk, 2)}m > 0.45m over 2.5m on ${sp.id}/${portal.tag} between offset ${d}m (${fmt(wA, 2)}m) and ${d + 2.5}m (${fmt(wB, 2)}m)!`,
            )
          }
        }

        // Check discrepancy between bridgeDeckY at portal (0m) and adjacent terrestrial terrainHeight (-2m and -5m)
        const land2m = sampleRoadAtStation(rd, portal.portalStationM + portal.landSideSign * 2.0)
        const land5m = sampleRoadAtStation(rd, portal.portalStationM + portal.landSideSign * 5.0)
        const terrPortal = world.getTerrainHeight(portalPt.x, portalPt.z)
        const terrLand2m = world.getTerrainHeight(land2m.x, land2m.z)
        const terrLand5m = world.getTerrainHeight(land5m.x, land5m.z)
        const disc0 = Math.abs(portal.portalDeckY - terrPortal)
        const disc2 = Math.abs(portal.portalDeckY - terrLand2m)
        if (disc2 > 0.45) {
          portalFlagCount++
          console.log(
            `     [FLAG] Portal deck-vs-terrain discrepancy on ${sp.id}/${portal.tag}: bridgeDeckY=${fmt(portal.portalDeckY, 2)}m vs terrain(-2m)=${fmt(terrLand2m, 2)}m (|diff|=${fmt(disc2, 2)}m > 0.45m; @0m=${fmt(terrPortal, 2)}m, @-5m=${fmt(terrLand5m, 2)}m)!`,
          )
        } else {
          console.log(
            `     Portal junction check: |deckY - terrain(-2m)|=${fmt(disc2, 2)}m, |deckY - terrain(0m)|=${fmt(disc0, 2)}m`,
          )
        }
      }
    }
  }
  totalFlags += portalFlagCount
  if (portalFlagCount === 0) {
    console.log('  => PASS: 0 sudden portal steps (> 0.45m / 2.5m) across all bridge/spillway deck portals.')
  }

  // ============================================================================================
  // CHECK 3: Dam Crest Grass / Terrain & Foliage Intrusion Check (every 2m, center & ±7.5m)
  // ============================================================================================
  console.log('\n------------------------------------------------------------------------------------------')
  console.log('[CHECK 3] DAM CREST GRASS / TERRAIN & FOLIAGE INTRUSION CHECK (2m spacing, center & ±7.5m)')
  console.log('------------------------------------------------------------------------------------------')

  let crestFlagCount = 0

  // 3A. Sample along `world.damCrestPolyline` every 2m
  const crestPts = world.damCrestPolyline
  const crestCum = [0]
  for (let i = 1; i < crestPts.length; i++) {
    crestCum.push(crestCum[i - 1] + Math.hypot(crestPts[i][0] - crestPts[i - 1][0], crestPts[i][1] - crestPts[i - 1][1]))
  }
  const crestTotalLen = crestCum[crestCum.length - 1]
  console.log(`  damCrestPolyline vertices (${crestPts.length} pts, totalLen=${fmt(crestTotalLen, 1)}m):`)
  crestPts.forEach(([cx, cz], idx) => {
    console.log(
      `     v[${idx}] xz=(${fmt(cx, 1)}, ${fmt(cz, 1)}) s=${fmt(crestCum[idx], 1)}m ` +
        `rawTerrainY=${fmt(world.getTerrainHeight(cx, cz), 2)}m carvedY=${fmt(sampleCarvedY(cx, cz), 2)}m`,
    )
  })

  interface CrestIntrusion {
    source: string
    stationM: number
    latOffsetM: number
    x: number
    z: number
    rawTerrainY: number
    carvedTerrainY: number
    kind: 'POKE_ABOVE_96_55' | 'UNINTENDED_HOLE'
  }
  const crestIntrusions: CrestIntrusion[] = []

  let segIdx = 0
  for (let s = 0; s <= crestTotalLen; s += 2.0) {
    while (segIdx < crestCum.length - 2 && crestCum[segIdx + 1] < s) segIdx++
    const segL = Math.max(1e-6, crestCum[segIdx + 1] - crestCum[segIdx])
    const t = clamp((s - crestCum[segIdx]) / segL, 0, 1)
    const cx = lerp(crestPts[segIdx][0], crestPts[segIdx + 1][0], t)
    const cz = lerp(crestPts[segIdx][1], crestPts[segIdx + 1][1], t)
    const tx = (crestPts[segIdx + 1][0] - crestPts[segIdx][0]) / segL
    const tz = (crestPts[segIdx + 1][1] - crestPts[segIdx][1]) / segL
    const nx = tz // NE upstream
    const nz = -tx

    // Spillway weir notch sits in the NW headworks section (`s < ~135m`)
    const inWeirZone = Math.hypot(cx - world.spillwayProfile.weirCenter[0], cz - world.spillwayProfile.weirCenter[1]) < 48.0

    for (const lat of [-7.5, -3.75, 0, 3.75, 7.5]) {
      const px = cx + nx * lat
      const pz = cz + nz * lat
      if (Math.abs(px) > world.HALF_WORLD_W || Math.abs(pz) > world.HALF_WORLD_D) continue
      const rawY = world.getTerrainHeight(px, pz)
      const carvedY = sampleCarvedY(px, pz)
      if (rawY > world.DAM_CREST_Y + 0.05 || carvedY > world.DAM_CREST_Y + 0.05) {
        crestIntrusions.push({
          source: 'damCrestPolyline',
          stationM: s,
          latOffsetM: lat,
          x: px,
          z: pz,
          rawTerrainY: rawY,
          carvedTerrainY: carvedY,
          kind: 'POKE_ABOVE_96_55',
        })
      } else if (!inWeirZone && Math.abs(lat) <= 3.75 && rawY < world.DAM_CREST_Y - 1.2 && s > 135 && s < crestTotalLen - 16) {
        crestIntrusions.push({
          source: 'damCrestPolyline',
          stationM: s,
          latOffsetM: lat,
          x: px,
          z: pz,
          rawTerrainY: rawY,
          carvedTerrainY: carvedY,
          kind: 'UNINTENDED_HOLE',
        })
      }
    }
  }

  // 3B. Sample along `world.roads.dam_crest_road` every 2m (center & ±7.5m)
  const crestRd = world.roads.dam_crest_road
  for (let s = 0; s <= crestRd.totalLengthM; s += 2.0) {
    const pt = sampleRoadAtStation(crestRd, s)
    const perpX = -pt.dirZ
    const perpZ = pt.dirX
    // Focus on the actual dam crest segment (between SE abutment entry and NW headworks exit)
    const nearDamCrest =
      s >= 65.0 && s <= crestRd.totalLengthM - 95.0 && Math.abs(pt.roadY - world.DAM_CREST_Y) < 0.8
    if (!nearDamCrest) continue

    for (const lat of [-7.5, 0, 7.5]) {
      const px = pt.x + perpX * lat
      const pz = pt.z + perpZ * lat
      if (Math.abs(px) > world.HALF_WORLD_W || Math.abs(pz) > world.HALF_WORLD_D) continue
      const rawY = world.getTerrainHeight(px, pz)
      const carvedY = sampleCarvedY(px, pz)
      if (rawY > world.DAM_CREST_Y + 0.05 || carvedY > world.DAM_CREST_Y + 0.05) {
        crestIntrusions.push({
          source: 'dam_crest_road',
          stationM: s,
          latOffsetM: lat,
          x: px,
          z: pz,
          rawTerrainY: rawY,
          carvedTerrainY: carvedY,
          kind: 'POKE_ABOVE_96_55',
        })
      } else if (!pt.onDeck && Math.abs(lat) === 0 && rawY < world.DAM_CREST_Y - 0.6) {
        crestIntrusions.push({
          source: 'dam_crest_road',
          stationM: s,
          latOffsetM: lat,
          x: px,
          z: pz,
          rawTerrainY: rawY,
          carvedTerrainY: carvedY,
          kind: 'UNINTENDED_HOLE',
        })
      }
    }
  }

  if (crestIntrusions.length === 0) {
    console.log('  => PASS (Terrain): 0 dam-crest terrain pokes (> 96.55m) or holes along damCrestPolyline & dam_crest_road.')
  } else {
    crestFlagCount += crestIntrusions.length
    console.log(`  => FLAGGED ${crestIntrusions.length} dam-crest terrain intrusion/hole samples:`)
    let lastKey = ''
    let printed = 0
    for (const ci of crestIntrusions) {
      const key = `${ci.source}:${ci.kind}:${Math.floor(ci.stationM / 8)}`
      if (key !== lastKey && printed < 32) {
        lastKey = key
        printed++
        console.log(
          `     [FLAG] ${ci.source} (${ci.kind}) @ s=${fmt(ci.stationM, 1)}m lat=${ci.latOffsetM}m ` +
            `xz=(${fmt(ci.x, 1)}, ${fmt(ci.z, 1)}) rawTerrainY=${fmt(ci.rawTerrainY, 2)}m carvedTerrainY=${fmt(ci.carvedTerrainY, 2)}m (DAM_CREST_Y=${world.DAM_CREST_Y}m)`,
        )
      }
    }
  }

  // 3C. Inspect actual `ForestsAndMeadows` instanced meshes for grass/trees on roads, dam crest, rockfill, or pylons!
  const treeMeshes: ReadonlyArray<{ label: string; mesh: THREE.InstancedMesh }> = [
    { label: 'broadleafA', mesh: foliageSys.broadleafCanopyA },
    { label: 'broadleafB', mesh: foliageSys.broadleafCanopyB },
    { label: 'flowering', mesh: foliageSys.floweringCanopy },
    { label: 'bamboo', mesh: foliageSys.bambooCulms },
    { label: 'banana', mesh: foliageSys.bananaStems },
  ]
  const pylons = assemblySys.placedStructures.filter((s) => s.id.startsWith('hv_lattice_pylon_'))
  let treeIntrusionFlags = 0
  for (const tm of treeMeshes) {
    const pts = extractInstancedPositions(tm.mesh)
    for (const p of pts) {
      const rdHit = world.queryRoadNearest(p.x, p.z)
      if (rdHit.distanceM < 5.2) {
        treeIntrusionFlags++
        console.log(
          `     [FLAG] Tree (${tm.label}) on road ${rdHit.corridorId} (dist=${fmt(rdHit.distanceM, 2)}m) @ xz=(${fmt(p.x, 1)}, ${fmt(p.z, 1)})`,
        )
      }
      for (const py of pylons) {
        const dPy = Math.hypot(p.x - py.worldX, p.z - py.worldZ)
        if (dPy < 8.5) {
          treeIntrusionFlags++
          console.log(
            `     [FLAG] Tree (${tm.label}) inside 220kV pylon ${py.id} (dist=${fmt(dPy, 2)}m) @ xz=(${fmt(p.x, 1)}, ${fmt(p.z, 1)})`,
          )
        }
      }
    }
  }
  const grassPts = extractInstancedPositions(foliageSys.grassMeadowMesh)
  let grassOnRoadFlags = 0
  for (const gp of grassPts) {
    const rdHit = world.queryRoadNearest(gp.x, gp.z)
    if (rdHit.distanceM < 4.2) {
      grassOnRoadFlags++
    }
  }
  console.log(
    `  Foliage & Grass Instance Audit: treesChecked=${treeMeshes.reduce((a, b) => a + b.mesh.count, 0)} ` +
      `(road/pylon intrusions=${treeIntrusionFlags}) | grassTuftsChecked=${grassPts.length} (onRoad=${grassOnRoadFlags})`,
  )
  crestFlagCount += treeIntrusionFlags + grassOnRoadFlags
  totalFlags += crestFlagCount

  // ============================================================================================
  // CHECK 4: All Placed Structures Slope-Burial & Protruding-Plinth Check (5x5 footprint grid)
  // ============================================================================================
  console.log('\n------------------------------------------------------------------------------------------')
  console.log(`[CHECK 4] ALL ${assemblySys.placedStructures.length} PLACED STRUCTURES — 5×5 FOOTPRINT SLOPE-BURIAL & PLINTH CHECK`)
  console.log('------------------------------------------------------------------------------------------')

  let structureFlagCount = 0
  const gridFracs = [-0.5, -0.25, 0, 0.25, 0.5]

  for (const st of assemblySys.placedStructures) {
    const cos = Math.cos(st.yawRad)
    const sin = Math.sin(st.yawRad)
    // Under Three.js rotation.y = yawRad:
    //   local (lx, 0, lz) -> world (worldX + lx*cos + lz*sin, worldY, worldZ - lx*sin + lz*cos)
    let minRawY = Infinity
    let maxRawY = -Infinity
    let minCarvedY = Infinity
    let maxCarvedY = -Infinity
    let maxRawPt: Vec2XZ = [st.worldX, st.worldZ]
    let minRawPt: Vec2XZ = [st.worldX, st.worldZ]

    for (const fu of gridFracs) {
      for (const fv of gridFracs) {
        const lx = fu * st.footprintM[0]
        const lz = fv * st.footprintM[1]
        const wx = st.worldX + lx * cos + lz * sin
        const wz = st.worldZ - lx * sin + lz * cos
        const ry = world.getTerrainHeight(wx, wz)
        const cy = sampleCarvedY(wx, wz)
        if (ry < minRawY) {
          minRawY = ry
          minRawPt = [wx, wz]
        }
        if (ry > maxRawY) {
          maxRawY = ry
          maxRawPt = [wx, wz]
        }
        if (cy < minCarvedY) minCarvedY = cy
        if (cy > maxCarvedY) maxCarvedY = cy
      }
    }

    if (st.seatingMode === 'terrain') {
      const maxBurialM = maxRawY - st.worldY
      const maxBurialCarved = maxCarvedY - st.worldY
      const maxDropM = st.worldY - minRawY
      const maxDropCarved = st.worldY - minCarvedY
      const skirtClearanceM = minRawY - (st.worldY - st.skirtDepthM)

      const isMegaCivil =
        st.id === 'cfrd_dam_spillway' || st.id === 'powerhouse_342mw' || st.id === 'substation_220kv'
      const burialFlag = !isMegaCivil && maxBurialM > 0.40
      const dropFlag = !isMegaCivil && maxDropM > 1.25
      const floatFlag = skirtClearanceM < 0.0

      const status = burialFlag || dropFlag || floatFlag ? 'FLAG' : 'OK  '
      if (burialFlag || dropFlag || floatFlag) structureFlagCount++

      console.log(
        `  [${status}] ${st.id.padEnd(30)} | xz=(${fmt(st.worldX, 1)}, ${fmt(st.worldZ, 1)}) y=${fmt(st.worldY, 2)}m ` +
          `fp=${fmt(st.footprintM[0], 1)}×${fmt(st.footprintM[1], 1)}m | ` +
          `maxBurial=${fmt(maxBurialM, 2)}m (carved=${fmt(maxBurialCarved, 2)}m @ ${fmt(maxRawPt[0], 0)},${fmt(maxRawPt[1], 0)}) | ` +
          `maxDrop=${fmt(maxDropM, 2)}m (carved=${fmt(maxDropCarved, 2)}m @ ${fmt(minRawPt[0], 0)},${fmt(minRawPt[1], 0)}) | ` +
          `skirtMargin=${fmt(skirtClearanceM, 2)}m`,
      )
    } else {
      // Water-seated structures (`reservoir_water` or `tailrace_water`)
      // Note: `tay_waterwheel_*` intentionally extends its `+Z` bamboo aqueduct flume onto the riverbank;
      // check hub/riverward clearance (`centerDepth`) for waterwheels, and full 5x5 footprint for floating rafts/boats.
      const isWaterwheel = st.id.startsWith('tay_waterwheel_')
      const centerWaterClearance = st.worldY - sampleCarvedY(st.worldX, st.worldZ)
      const minWaterClearance = isWaterwheel ? centerWaterClearance : st.worldY - maxCarvedY
      const agroundFlag =
        st.id !== 'hao_nam_pier' &&
        st.id !== 'gam_river_bridge' &&
        st.id !== 'cfrd_dam_nw_headworks' &&
        (isWaterwheel ? centerWaterClearance < 0.85 : minWaterClearance < 0.35)
      if (agroundFlag) structureFlagCount++
      console.log(
        `  [${agroundFlag ? 'FLAG' : 'WATER'}] ${st.id.padEnd(29)} | xz=(${fmt(st.worldX, 1)}, ${fmt(st.worldZ, 1)}) waterY=${fmt(st.worldY, 2)}m ` +
          `fp=${fmt(st.footprintM[0], 1)}×${fmt(st.footprintM[1], 1)}m | bedRange=[${fmt(minCarvedY, 2)}..${fmt(maxCarvedY, 2)}m] minClearDepth=${fmt(minWaterClearance, 2)}m`,
      )
    }
  }
  totalFlags += structureFlagCount

  // ============================================================================================
  // CHECK 5: Asset-to-Asset Overlap & Waterwheel Bank Distance Check
  // ============================================================================================
  console.log('\n------------------------------------------------------------------------------------------')
  console.log('[CHECK 5] ASSET-TO-ASSET HORIZONTAL CLEARANCE & WATERWHEEL BANK DISTANCE CHECK')
  console.log('------------------------------------------------------------------------------------------')

  let overlapFlagCount = 0
  const structs = assemblySys.placedStructures
  const intentionalPairs = new Set<string>([
    'cfrd_dam_nw_headworks|cfrd_dam_spillway',
    'cfrd_dam_nw_headworks|powerhouse_342mw',
    'cfrd_dam_spillway|powerhouse_342mw',
    'cfrd_dam_spillway|se_dam_viewpoint_pavilion',
    'hao_nam_pier|moored_hao_nam_cruiser',
    'hao_nam_pier|moored_cove_sampan',
  ])

  console.log('  5A. Nearby Structure Pairs (OBB edge-to-edge clearance < 12.0m):')
  for (let i = 0; i < structs.length; i++) {
    for (let j = i + 1; j < structs.length; j++) {
      const a = structs[i]
      const b = structs[j]
      const centerDist = Math.hypot(a.worldX - b.worldX, a.worldZ - b.worldZ)
      const maxReach =
        0.5 * Math.hypot(a.footprintM[0], a.footprintM[1]) +
        0.5 * Math.hypot(b.footprintM[0], b.footprintM[1]) +
        12.0
      if (centerDist > maxReach) continue

      const obbGap = computeObbClearance2D(a, b)
      if (obbGap < 12.0) {
        const pairKey = [a.id, b.id].sort().join('|')
        const isIntentional = intentionalPairs.has(pairKey)
        const isOverlap = obbGap < 0.5 && !isIntentional
        if (isOverlap) overlapFlagCount++
        const badge = isOverlap ? '[FLAG_OVERLAP]' : isIntentional && obbGap < 0 ? '[COUPLED_HERO]' : '[NEARBY_OK]   '
        console.log(
          `     ${badge} ${a.id} <-> ${b.id} | centerDist=${fmt(centerDist, 2)}m | obbEdgeClearance=${fmt(obbGap, 2)}m`,
        )
      }
    }
  }

  console.log('\n  5B. Tày Bamboo Waterwheel (`tay_waterwheel_*`) Riverbank & Flume Landing Audit:')
  const waterwheels = structs.filter((s) => s.id.startsWith('tay_waterwheel'))
  for (const ww of waterwheels) {
    const inTailrace = world.isTailraceWater(ww.worldX, ww.worldZ)
    const centerDepth = world.getWaterDepth(ww.worldX, ww.worldZ)
    const centerBedY = world.getTerrainHeight(ww.worldX, ww.worldZ)

    // Omnidirectional radial scan (0.25m step, 72 azimuths) for nearest dry riverbank (`!isTailraceWater && terrainY >= TAILRACE_WATER_Y`)
    let nearestBankDist = Infinity
    let nearestBankPt: Vec2XZ = [ww.worldX, ww.worldZ]
    for (let r = 0.25; r <= 45.0; r += 0.25) {
      let hit = false
      for (let k = 0; k < 72; k++) {
        const ang = (k / 72) * Math.PI * 2
        const sx = ww.worldX + Math.cos(ang) * r
        const sz = ww.worldZ + Math.sin(ang) * r
        if (!world.isTailraceWater(sx, sz) && world.getTerrainHeight(sx, sz) >= world.TAILRACE_WATER_Y) {
          nearestBankDist = r
          nearestBankPt = [sx, sz]
          hit = true
          break
        }
      }
      if (hit) break
    }

    // Scan specifically along local `+Z` axis `(sin(yawRad), cos(yawRad))` where the bamboo aqueduct flume extends shoreward!
    const flumeDx = Math.sin(ww.yawRad)
    const flumeDz = Math.cos(ww.yawRad)
    let flumeBankDist = Infinity
    let flumeBankY = world.TAILRACE_WATER_Y
    for (let d = 0.25; d <= 45.0; d += 0.25) {
      const fx = ww.worldX + flumeDx * d
      const fz = ww.worldZ + flumeDz * d
      const fy = world.getTerrainHeight(fx, fz)
      if (!world.isTailraceWater(fx, fz) && fy >= world.TAILRACE_WATER_Y) {
        flumeBankDist = d
        flumeBankY = fy
        break
      }
    }

    const wwFlag = !inTailrace || nearestBankDist > 12.0 || flumeBankDist > 14.0
    if (wwFlag) overlapFlagCount++
    console.log(
      `     [${wwFlag ? 'FLAG' : 'OK  '}] ${ww.id} @ xz=(${fmt(ww.worldX, 1)}, ${fmt(ww.worldZ, 1)}) yaw=${fmt(ww.yawRad, 3)}rad | ` +
        `inTailraceWater=${inTailrace} depth=${fmt(centerDepth, 2)}m (bedY=${fmt(centerBedY, 2)}m) | ` +
        `nearestDryBank=${fmt(nearestBankDist, 2)}m @ (${fmt(nearestBankPt[0], 1)}, ${fmt(nearestBankPt[1], 1)}) | ` +
        `+Z_flumeBankDist=${fmt(flumeBankDist, 2)}m (bankY=${fmt(flumeBankY, 2)}m)`,
    )
  }
  totalFlags += overlapFlagCount

  foliageSys.dispose()
  assemblySys.dispose()

  console.log('\n==========================================================================================')
  console.log(
    `AUDIT SUMMARY: totalFlags=${totalFlags} ` +
      `(roadWater=${roadWaterFlags.length}, bridgePortals=${portalFlagCount}, damCrestAndFoliage=${crestFlagCount}, ` +
      `structureSlope=${structureFlagCount}, overlapsAndWaterwheels=${overlapFlagCount})`,
  )
  console.log('==========================================================================================')

  if (strictExit && totalFlags > 0) {
    process.exit(1)
  }
}

main()
