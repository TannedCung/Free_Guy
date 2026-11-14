import * as THREE from 'three'
import { KAZUO_OGA_PALETTE, type HeroObjectBuildResult, type ObjectSculptSpec } from '../contracts'

/**
 * Hero Object 1 — Tuyên Quang / Na Hang Concrete-Face Rockfill Dam (CFRD),
 * NW Flank 4-Bay Radial-Gate Ski-Jump Spillway (`Đập tràn dốc nước`),
 * Powerhouse Intake Monolith, SE Viewpoint Belvedere, and Downstream Dividing Mole.
 *
 * Coordinate convention (right-handed, centered on crest highway axis z = 0, tailrace datum y = 0):
 *  - `-Z` = Upstream NE (Na Hang Reservoir / Gâm River)
 *  - `+Z` = Downstream SW (Spillway chute, plunge pool, powerhouse tailrace)
 *  - `-X` = NW Flank (NW non-overflow wing, 4-bay spillway + 8 deep sluices, rectangular plunge pool)
 *  - `+X` = SE Flank (Powerhouse intake monolith, 440m CFRD rockfill embankment, SE viewpoint plaza)
 *  - `+Y` = Elevation in meters above tailrace water surface (`y = 0m`), with foundation skirts to `y = -8m`.
 */

export type DamSegmentMode = 'all' | 'nw_headworks' | 'se_embankment'

export interface DamAndSpillwayOptions {
  /** Main CFRD rockfill embankment crest length in meters (default: 440) */
  embankmentLengthM?: number
  /** Dam crest highway elevation above tailrace datum y = 0 in meters (default: 54) */
  crestHeightM?: number
  /** Vertical drop from spillway ogee weir crest to concave bucket invert in meters (default: 33.5) */
  spillwayDropM?: number
  /** Fractional opening of the 4 radial Tainter gates in [0, 1] (default: 0.28) */
  gateOpeningRatio?: number
  /** Segment build mode for dogleg world assembly vs standalone 'all' turntable (default: 'all') */
  segmentMode?: DamSegmentMode
  /** Whether to include the downstream dividing mole & plunge-pool revetment (default: true) */
  includeDividingMole?: boolean
}

export interface DamSectionOffsets {
  nwWingX0: number
  chuteCenterX: number
  intakeX1: number
  embankmentX0: number
  embankmentX1: number
  belvedereX1: number
}

export interface SpillwayHydraulicsSpec {
  chuteCenterX: number
  chuteClearWidthM: number
  bayCentersX: [number, number, number, number]
  sluicePortalCenters: THREE.Vector3[]
  weirCrestY: number
  bucketInvertY: number
  flipBucketLipY: number
  flipBucketLipZ: number
  plungeImpactZ: number
  tailraceY: number
  flowRibbonPoints: THREE.Vector3[]
}

export const DAM_SPILLWAY_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'cfrd_dam_spillway',
  realWorldName:
    'Đập Đá Đổ Bản Mặt Bê Tông & Tràn Dốc Nước Thủy Điện Tuyên Quang (Na Hang CFRD Dam & Ski-Jump Spillway)',
  boundsM: [676, 70, 334],
  topologyClasses: {
    cfrdRockfillEmbankment: 'lofted-embankment',
    upstreamConcreteFaceSlab: 'sloped-prism',
    slopeEmblemAndBerms: 'curved-ribbon',
    crestHighwayAndParapets: 'swept-channel',
    crestGuardrailsAndLamps: 'instanced-repetition',
    seBelvederePlaza: 'sloped-prism',
    nwSpillwayWeirAndPiers: 'sloped-prism',
    radialTainterGates: 'curved-ribbon',
    spillwayHoistBridgeAndGantry: 'articulated-truss',
    skiJumpChuteAndFlipBucket: 'swept-channel',
    dividingMoleAndPlungeRevetment: 'lofted-embankment',
    toeCollectorRoadAndSkirts: 'lofted-embankment',
  },
  detailInventory: {
    cfrdRockfillEmbankment:
      '440m trapezoidal compacted stone-riprap CFRD main embankment (1:1.45 downstream slope) with 4 sloped tiers and abutment wing flares',
    upstreamConcreteFaceSlab:
      '1:1.4 sloped reinforced-concrete waterproof upstream slab with vertical monolith contraction joints, perimetric plinth toe, and reservoir mineral waterline band',
    slopeEmblemAndBerms:
      "3 horizontal stone-curbed inspection/drainage berms, stepped concrete maintenance stairways, and bold white slope lettering 'THỦY ĐIỆN TUYÊN QUANG' across Tier 2",
    crestHighwayAndParapets:
      '676m weathered slate-grey asphalt crest highway (12.4m wide) with cream dashed/edge markings, solid 1.25m upstream concrete wave-deflector parapet, downstream sidewalk, and guard kiosk',
    crestGuardrailsAndLamps:
      'Galvanized double-tier W-beam highway guardrails on steel posts and curved single-arm streetlamps with warm amber nocturnal luminaires along the crest and toe road',
    seBelvederePlaza:
      'SE abutment scenic viewpoint terrace with stone balustrade, octagonal granite plinth, and red-and-gold EVN Thủy Điện Tuyên Quang landmark stele',
    nwSpillwayWeirAndPiers:
      'NW flank 4-bay spillway weir with 5 massive rounded-nose battered concrete piers, 4 intermediate splitter piers framing 8 rectangular deep sluice portals, NW non-overflow wing wall, and 3-bay powerhouse intake headwall',
    radialTainterGates:
      '4 curved oxide-red steel radial Tainter gates (cửa van cung) with stiffening ribs, twin V-strut radial arms, and cylindrical trunnion pin bearings',
    spillwayHoistBridgeAndGantry:
      'Elevated concrete T-girder crest bridge over the 4 spillway bays carrying steel crane rails, yellow articulated A-frame gantry crane with oxide-red hoist house cabin, plus secondary intake gantry crane',
    skiJumpChuteAndFlipBucket:
      'Swept concrete ogee crest, steeply inclined spillway chute (dốc nước) with longitudinal joints, tall battered side training walls, concave bucket invert, and upturned ski-jump flip-bucket lip (mũi phun)',
    dividingMoleAndPlungeRevetment:
      '152m concrete-and-riprap armored downstream dividing mole with grassy maintenance crown separating the NW stepped-concrete rectangular plunge pool from the SE powerhouse tailrace channel',
    toeCollectorRoadAndSkirts:
      'Two-lane paved downstream toe access road (DL 279) with curbed green shrub-planter medians and continuous -8m bedrock foundation skirts preventing slope gaps',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_05 and user_roi_map.jpg directly show the downstream rockfill embankment, crest roadway/parapet/guardrail, NW 4-bay spillway front elevation (4 red radial gates + 8 deep sluices + yellow gantry crane), ski-jump chute, and dividing mole. The submerged lower half of the upstream 1:1.4 CFRD concrete face slab, upstream approach guide walls of the NW spillway, and upstream trashrack slots on the powerhouse intake headwall are inferred from standard Vietnamese EVN CFRD hydraulic engineering practice (monolith slab joints at 15m spacing, perimetric concrete plinth, and flared elliptical concrete guide walls) and extended down to y = -8m.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/cfrd_dam_spillway/ref_01.jpg',
    'docs/na_hang_ghibli_refs/cfrd_dam_spillway/ref_02.jpg',
    'docs/na_hang_ghibli_refs/cfrd_dam_spillway/ref_03.jpg',
    'docs/na_hang_ghibli_refs/cfrd_dam_spillway/ref_04.jpg',
    'docs/na_hang_ghibli_refs/cfrd_dam_spillway/ref_05.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 18,
    elevationDeg: 24,
    distanceScale: 1.15,
  },
}

interface ResolvedDamDimensions {
  embankmentLengthM: number
  crestHeightM: number
  spillwayDropM: number
  gateOpeningRatio: number
  segmentMode: DamSegmentMode
  includeDividingMole: boolean
  skirtBottomY: number
  crestHalfWidthZ: number
  upstreamSlopeHPerV: number
  downstreamSlopeHPerV: number
  nwWingX0: number
  nwWingX1: number
  spillwayX0: number
  spillwayX1: number
  chuteCenterX: number
  chuteClearWidthM: number
  bayCentersX: [number, number, number, number]
  intakeX0: number
  intakeX1: number
  embankmentX0: number
  embankmentX1: number
  belvedereX0: number
  belvedereX1: number
  weirCrestY: number
  bucketInvertY: number
  flipBucketLipY: number
  flipBucketLipZ: number
  downstreamToeZ: number
}

function resolveDimensions(options?: DamAndSpillwayOptions): ResolvedDamDimensions {
  const embankmentLengthM = Math.max(240, options?.embankmentLengthM ?? 440)
  const crestHeightM = Math.max(24, options?.crestHeightM ?? 54)
  const weirCrestY = crestHeightM - Math.min(15.5, crestHeightM * 0.268)
  const maxAllowedDrop = Math.max(18, weirCrestY - 5.2)
  const spillwayDropM = Math.min(maxAllowedDrop, Math.max(16, options?.spillwayDropM ?? 33.5))
  const gateOpeningRatio = THREE.MathUtils.clamp(options?.gateOpeningRatio ?? 0.28, 0, 1)
  const segmentMode: DamSegmentMode = options?.segmentMode ?? 'all'
  const includeDividingMole = options?.includeDividingMole ?? true

  const nwWingSpan = 46
  const spillwaySpan = 84
  const intakeSpan = 78
  const belvedereSpan = 28
  const totalSpan = nwWingSpan + spillwaySpan + intakeSpan + embankmentLengthM + belvedereSpan
  const xMin = -totalSpan * 0.5

  const nwWingX0 = xMin
  const nwWingX1 = nwWingX0 + nwWingSpan
  const spillwayX0 = nwWingX1
  const spillwayX1 = spillwayX0 + spillwaySpan
  const chuteCenterX = (spillwayX0 + spillwayX1) * 0.5
  const intakeX0 = spillwayX1
  const intakeX1 = intakeX0 + intakeSpan
  const embankmentX0 = intakeX1
  const embankmentX1 = embankmentX0 + embankmentLengthM
  const belvedereX0 = embankmentX1
  const belvedereX1 = belvedereX0 + belvedereSpan

  // 4 bays of 15.0m clear width + 3 interior piers of 3.6m + 2 outer end piers of 6.6m = 84.0m
  const bayPitch = 18.6
  const bayCentersX: [number, number, number, number] = [
    chuteCenterX - 1.5 * bayPitch,
    chuteCenterX - 0.5 * bayPitch,
    chuteCenterX + 0.5 * bayPitch,
    chuteCenterX + 1.5 * bayPitch,
  ]

  const bucketInvertY = Math.max(4.8, weirCrestY - spillwayDropM)
  const flipBucketLipY = bucketInvertY + 1.15
  const flipBucketLipZ = 95.0

  const crestHalfWidthZ = 6.2
  const upstreamSlopeHPerV = 1.4
  const downstreamSlopeHPerV = 1.45
  // 3 horizontal berms of 3.8m each + 1:1.45 slope from crestHeightM down to 0.6m
  const downstreamToeZ = crestHalfWidthZ + (crestHeightM - 0.6) * downstreamSlopeHPerV + 3 * 3.8

  return {
    embankmentLengthM,
    crestHeightM,
    spillwayDropM,
    gateOpeningRatio,
    segmentMode,
    includeDividingMole,
    skirtBottomY: -8.0,
    crestHalfWidthZ,
    upstreamSlopeHPerV,
    downstreamSlopeHPerV,
    nwWingX0,
    nwWingX1,
    spillwayX0,
    spillwayX1,
    chuteCenterX,
    chuteClearWidthM: 70.8,
    bayCentersX,
    intakeX0,
    intakeX1,
    embankmentX0,
    embankmentX1,
    belvedereX0,
    belvedereX1,
    weirCrestY,
    bucketInvertY,
    flipBucketLipY,
    flipBucketLipZ,
    downstreamToeZ,
  }
}

/**
 * Exports key longitudinal X stations so `WorldAssembly.ts` can anchor `'nw_headworks'` at
 * `chuteCenterX` (`weirCenter`) and `'se_embankment'` from `embankmentX0` (`knee`) to `belvedereX1`.
 */
export function resolveDamSectionOffsets(options?: DamAndSpillwayOptions): DamSectionOffsets {
  const dims = resolveDimensions(options)
  return {
    nwWingX0: dims.nwWingX0,
    chuteCenterX: dims.chuteCenterX,
    intakeX1: dims.intakeX1,
    embankmentX0: dims.embankmentX0,
    embankmentX1: dims.embankmentX1,
    belvedereX1: dims.belvedereX1,
  }
}

/**
 * Shared analytical spine `y(z)` for the NW spillway chute (`dốc nước`) & upturned ski-jump
 * flip-bucket (`mũi phun`). Used identically by both the concrete chute geometry builder
 * and `getSpillwayFlowProfile()` so draped water sheets never gap or clip!
 */
function sampleSpillwayChuteInvertY(z: number, dims: ResolvedDamDimensions): number {
  const { weirCrestY, bucketInvertY, flipBucketLipY, flipBucketLipZ } = dims
  const approachFloorY = weirCrestY - 5.5

  if (z <= -10) {
    return approachFloorY
  }
  if (z < -1.5) {
    // Smooth elliptical upstream ogee rise from approach floor to weir sill
    const t = (z + 10) / 8.5
    const s = t * t * (3 - 2 * t)
    return THREE.MathUtils.lerp(approachFloorY, weirCrestY, s)
  }
  if (z <= 8.0) {
    // WES-style ogee crest rollover onto steep glacis
    const t = (z + 1.5) / 9.5
    return weirCrestY - 3.6 * t * t
  }
  const yAt8 = weirCrestY - 3.6
  const yAt56 = bucketInvertY + 4.4
  if (z <= 56.0) {
    // Main inclined `dốc nước` chute face
    const t = (z - 8.0) / 48.0
    return THREE.MathUtils.lerp(yAt8, yAt56, t)
  }
  if (z <= 77.0) {
    // Concave tangent-curve bucket transition into invert
    const t = (z - 56.0) / 21.0
    const oneMinusT = 1 - t
    return bucketInvertY + 4.4 * oneMinusT * oneMinusT
  }
  // Upturned 16° ski-jump flip-bucket (`mũi phun`) from z = 77m to z = 95m
  const t = THREE.MathUtils.clamp((z - 77.0) / (flipBucketLipZ - 77.0), 0, 1)
  return bucketInvertY + (flipBucketLipY - bucketInvertY) * (t * t * 0.65 + t * 0.35)
}

/**
 * Returns full hydraulic geometry metadata + continuous 3D flow curve points for `WaterAndHydraulics.ts`.
 */
export function getSpillwayHydraulicsSpec(options?: DamAndSpillwayOptions): SpillwayHydraulicsSpec {
  const dims = resolveDimensions(options)
  const waterSheetOffset = 0.24
  const points: THREE.Vector3[] = []

  // 1. Upstream reservoir approach acceleration into weir bays
  const reservoirSurfaceY = dims.weirCrestY + 4.2
  const approachZ = [-20, -14, -8, -4, -1.5]
  for (let i = 0; i < approachZ.length; i++) {
    const z = approachZ[i]
    const t = i / (approachZ.length - 1)
    const eased = t * t * (3 - 2 * t)
    const y = THREE.MathUtils.lerp(
      reservoirSurfaceY,
      dims.weirCrestY + waterSheetOffset + 0.85,
      eased
    )
    points.push(new THREE.Vector3(dims.chuteCenterX, y, z))
  }

  // 2. Exact draped sheet along ogee crest -> `dốc nước` chute -> concave bucket -> `mũi phun` lip
  const chuteSteps = 18
  for (let i = 1; i <= chuteSteps; i++) {
    const z = THREE.MathUtils.lerp(-1.5, dims.flipBucketLipZ, i / chuteSteps)
    const invertY = sampleSpillwayChuteInvertY(z, dims)
    // Sheet thins slightly as flow accelerates down the chute
    const depth = THREE.MathUtils.lerp(0.85, 0.36, i / chuteSteps)
    points.push(new THREE.Vector3(dims.chuteCenterX, invertY + depth, z))
  }

  // 3. Ballistic parabolic ski-jump trajectory from `mũi phun` lip into the plunge pool (`y = 0`)
  const lipZ = dims.flipBucketLipZ
  const lipY = dims.flipBucketLipY + 0.36
  const launchTan = Math.tan(THREE.MathUtils.degToRad(16))
  const plungeImpactZ = lipZ + 42.0
  const jetSteps = 8
  for (let i = 1; i <= jetSteps; i++) {
    const s = i / jetSteps
    const dz = (plungeImpactZ - lipZ) * s
    // Parabolic trajectory y(s) starting with dy/dz = launchTan at s=0 and landing at y=0 at s=1
    const rise = launchTan * (plungeImpactZ - lipZ) * s * (1 - s)
    const fall = lipY * (1 - s * s)
    points.push(new THREE.Vector3(dims.chuteCenterX, Math.max(0, fall + rise), lipZ + dz))
  }

  // 8 deep sluice portal centers (2 per bay around z = 46m)
  const sluicePortalCenters: THREE.Vector3[] = []
  const sluiceZ = 46.5
  const sluiceBaseY = sampleSpillwayChuteInvertY(sluiceZ, dims) + 3.4
  for (const bayX of dims.bayCentersX) {
    sluicePortalCenters.push(new THREE.Vector3(bayX - 4.1, sluiceBaseY, sluiceZ))
    sluicePortalCenters.push(new THREE.Vector3(bayX + 4.1, sluiceBaseY, sluiceZ))
  }

  return {
    chuteCenterX: dims.chuteCenterX,
    chuteClearWidthM: dims.chuteClearWidthM,
    bayCentersX: dims.bayCentersX,
    sluicePortalCenters,
    weirCrestY: dims.weirCrestY,
    bucketInvertY: dims.bucketInvertY,
    flipBucketLipY: dims.flipBucketLipY,
    flipBucketLipZ: dims.flipBucketLipZ,
    plungeImpactZ,
    tailraceY: 0,
    flowRibbonPoints: points,
  }
}

/**
 * Exported helper returning 3D curve points along the NW spillway chute & ski-jump flip-bucket
 * so `WaterAndHydraulics.ts` can drape a continuous water sheet with zero air-gaps.
 */
export function getSpillwayFlowProfile(options?: DamAndSpillwayOptions): THREE.Vector3[] {
  return getSpillwayHydraulicsSpec(options).flowRibbonPoints
}

// ============================================================================
// Custom Civil-Engineering Topology Builders (Lofted Prisms & Sloped Extrusions)
// ============================================================================

interface LoftStation {
  /** Closed 2D polygon vertices ordered counter-clockwise when viewed from station i -> i+1 */
  points: THREE.Vector3[]
}

/**
 * Builds a watertight manifold `lofted-embankment` / `swept-channel` prism across N cross-section
 * stations with split-quad crisp normals and world-scale planar UVs (`meters / uvScaleM`).
 */
function buildLoftedPrismGeometry(stations: LoftStation[], uvScaleM = 12): THREE.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    const ab = new THREE.Vector3().subVectors(b, a)
    const ac = new THREE.Vector3().subVectors(c, a)
    const n = new THREE.Vector3().crossVectors(ab, ac)
    const nx = Math.abs(n.x)
    const ny = Math.abs(n.y)
    const nz = Math.abs(n.z)
    for (const p of [a, b, c]) {
      if (ny >= nx && ny >= nz) {
        uvs.push(p.x / uvScaleM, p.z / uvScaleM)
      } else if (nx >= nz) {
        uvs.push(p.z / uvScaleM, p.y / uvScaleM)
      } else {
        uvs.push(p.x / uvScaleM, p.y / uvScaleM)
      }
    }
  }

  const ringLen = stations[0].points.length

  // Compute loft progression axis (station 0 -> station N-1) and enforce positive CCW 2D signed area
  // in the right-handed plane (u, v) where u x v = axis so EVERY quad & cap winds strictly outward!
  const firstCentroid = new THREE.Vector3()
  const lastCentroid = new THREE.Vector3()
  for (const p of stations[0].points) firstCentroid.add(p)
  for (const p of stations[stations.length - 1].points) lastCentroid.add(p)
  firstCentroid.multiplyScalar(1 / ringLen)
  lastCentroid.multiplyScalar(1 / ringLen)

  const axis = new THREE.Vector3().subVectors(lastCentroid, firstCentroid).normalize()
  const refUp = Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
  const basisU = new THREE.Vector3().crossVectors(refUp, axis).normalize()
  const basisV = new THREE.Vector3().crossVectors(axis, basisU).normalize()

  let signedArea2 = 0
  const ring0 = stations[0].points
  for (let j = 0; j < ringLen; j++) {
    const p0 = ring0[j]
    const p1 = ring0[(j + 1) % ringLen]
    const u0 = p0.dot(basisU)
    const v0 = p0.dot(basisV)
    const u1 = p1.dot(basisU)
    const v1 = p1.dot(basisV)
    signedArea2 += u0 * v1 - u1 * v0
  }

  const orderedRings = stations.map((st) =>
    signedArea2 < 0 ? [...st.points].reverse() : st.points
  )

  for (let s = 0; s < orderedRings.length - 1; s++) {
    const ringA = orderedRings[s]
    const ringB = orderedRings[s + 1]
    for (let j = 0; j < ringLen; j++) {
      const jNext = (j + 1) % ringLen
      const a0 = ringA[j]
      const a1 = ringA[jNext]
      const b0 = ringB[j]
      const b1 = ringB[jNext]
      // With CCW ring around +axis, (a1 - a0) x (b1 - a0) points strictly OUTWARD!
      pushTri(a0, a1, b1)
      pushTri(a0, b1, b0)
    }
  }

  // Start cap (normal = -axis)
  const capStart = orderedRings[0]
  const centerStart = new THREE.Vector3()
  for (const p of capStart) centerStart.add(p)
  centerStart.multiplyScalar(1 / ringLen)
  for (let j = 0; j < ringLen; j++) {
    const jNext = (j + 1) % ringLen
    pushTri(centerStart, capStart[jNext], capStart[j])
  }

  // End cap (normal = +axis)
  const capEnd = orderedRings[orderedRings.length - 1]
  const centerEnd = new THREE.Vector3()
  for (const p of capEnd) centerEnd.add(p)
  centerEnd.multiplyScalar(1 / ringLen)
  for (let j = 0; j < ringLen; j++) {
    const jNext = (j + 1) % ringLen
    pushTri(centerEnd, capEnd[j], capEnd[jNext])
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.computeVertexNormals()
  return geom
}

/**
 * Extrudes a 2D `(z, y)` profile along the `X` axis from `x0` to `x1` (`sloped-prism`).
 */
function buildProfileExtrudedAlongX(
  zyPoints: Array<[number, number]>,
  x0: number,
  x1: number,
  uvScaleM = 10
): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(zyPoints[0][0], zyPoints[0][1])
  for (let i = 1; i < zyPoints.length; i++) {
    shape.lineTo(zyPoints[i][0], zyPoints[i][1])
  }
  shape.closePath()

  const depth = x1 - x0
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    steps: 1,
  })
  // ExtrudeGeometry extrudes shape(x=z, y=y) along +Z(0..depth). Map (sx, sy, sz) -> (x0 + sz, sy, sx)
  const pos = geom.attributes.position
  const uv = geom.attributes.uv
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i)
    const sy = pos.getY(i)
    const sz = pos.getZ(i)
    // Negate Z or swap carefully so winding stays outward-facing!
    // Mapping (sx, sy, sz) -> (x1 - sz, sy, sx) has determinant (-1)*(1)*(1)*(-1 swap) = +1!
    // Let's verify det([[0, 0, -1], [0, 1, 0], [1, 0, 0]]) = +1 (pure +90° rotation around Y!).
    const wx = x1 - sz
    const wy = sy
    const wz = sx
    pos.setXYZ(i, wx, wy, wz)
    uv.setXY(i, wx / uvScaleM, (wy + wz * 0.35) / uvScaleM)
  }
  geom.computeVertexNormals()
  return geom
}

// ============================================================================
// Pass 4 Procedural Gouache CanvasTexture Cache (Browser + Headless Safe)
// ============================================================================

interface DamMaterialRegistry {
  riprapRockfill: THREE.MeshStandardMaterial
  bermCreviceMoss: THREE.MeshStandardMaterial
  concreteSunlitSlab: THREE.MeshStandardMaterial
  concreteWeatheredPier: THREE.MeshStandardMaterial
  concreteWaterlineBase: THREE.MeshStandardMaterial
  slopeLetteringBanner: THREE.MeshStandardMaterial
  crestAsphaltRoad: THREE.MeshStandardMaterial
  plazaSandstoneCobble: THREE.MeshStandardMaterial
  bermGravelWalkway: THREE.MeshStandardMaterial
  moleMeadowGrass: THREE.MeshStandardMaterial
  shrubFoliageMoss: THREE.MeshStandardMaterial
  radialGateOxideRed: THREE.MeshStandardMaterial
  gantryOchreYellow: THREE.MeshStandardMaterial
  hoistCabinTerracotta: THREE.MeshStandardMaterial
  galvanizedGuardrail: THREE.MeshStandardMaterial
  darkSluiceVoid: THREE.MeshStandardMaterial
  steleCrimson: THREE.MeshStandardMaterial
  steleGoldTrim: THREE.MeshStandardMaterial
  kioskCreamWall: THREE.MeshStandardMaterial
  nocturnalAmberLamp: THREE.MeshStandardMaterial
  nocturnalCabinWindow: THREE.MeshStandardMaterial
}

interface CachedTextures {
  riprap: THREE.Texture
  concrete: THREE.Texture
  asphalt: THREE.Texture
  lettering: THREE.Texture
  cobble: THREE.Texture
}

let cachedTextures: CachedTextures | null = null

function createFallbackDataTexture(hex: string): THREE.DataTexture {
  const c = new THREE.Color(hex)
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ])
  const tex = new THREE.DataTexture(data, 1, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

function makeCanvas2D(
  width: number,
  height: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  let ctx: CanvasRenderingContext2D | null = null
  try {
    ctx = canvas.getContext('2d')
  } catch {
    ctx = null
  }
  if (!ctx) return null
  return { canvas, ctx }
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function getOrCreateProceduralTextures(): CachedTextures {
  if (cachedTextures) return cachedTextures

  // 1. Monumental Coursed Grey-Buff Crushed Limestone/Granite Rockfill Riprap (`ref_01.jpg`, `ref_05.jpg`)
  const riprapSurface = makeCanvas2D(1024, 1024)
  let riprapTex: THREE.Texture
  if (riprapSurface) {
    const { canvas, ctx } = riprapSurface
    const rng = seededRand(104729)
    // Dark stone-crevice interstitial base
    ctx.fillStyle = '#53514c'
    ctx.fillRect(0, 0, 1024, 1024)

    // Authentic grey-buff crushed limestone & granite tones (#8d887e / #9c9589 family, zero grass green!)
    const stoneTones = [
      '#9c9589',
      '#8d887e',
      '#a59d90',
      '#7f7b73',
      '#948e84',
      '#aca496',
      '#85817a',
      '#76736c',
    ]
    const rows = 26
    const rowH = 1024 / rows
    for (let r = 0; r < rows; r++) {
      // Subtle horizontal compaction-lift value rhythm across the sloped CFRD face
      const liftShade = r % 6 === 0 ? -0.04 : 0.0
      let x = -28 + (r % 2) * 20
      while (x < 1052) {
        const w = 28 + rng() * 34
        const h = rowH * (0.82 + rng() * 0.28)
        const y = r * rowH + (rng() - 0.5) * 5
        const baseHex = stoneTones[Math.floor(rng() * stoneTones.length)]
        const col = new THREE.Color(baseHex)
        if (liftShade !== 0) col.offsetHSL(0, 0, liftShade)
        ctx.fillStyle = `#${col.getHexString()}`

        // Angular crushed quarry rock polygon
        ctx.beginPath()
        ctx.moveTo(x + 4 + rng() * 4, y + 2)
        ctx.lineTo(x + w - 4 - rng() * 4, y + 1 + rng() * 4)
        ctx.lineTo(x + w - 1, y + h * 0.48)
        ctx.lineTo(x + w - 3, y + h - 3)
        ctx.lineTo(x + w * 0.46, y + h)
        ctx.lineTo(x + 2, y + h - 3)
        ctx.lineTo(x + 1, y + h * 0.45)
        ctx.closePath()
        ctx.fill()

        // Crisp sunlit upper stone facet highlight
        ctx.strokeStyle = 'rgba(226, 220, 208, 0.34)'
        ctx.lineWidth = 2.0
        ctx.beginPath()
        ctx.moveTo(x + 3, y + h * 0.55)
        ctx.lineTo(x + 5, y + 3)
        ctx.lineTo(x + w - 5, y + 3)
        ctx.stroke()

        // Darker stone crevice shadow along underside
        ctx.strokeStyle = 'rgba(44, 46, 48, 0.50)'
        ctx.lineWidth = 2.0
        ctx.beginPath()
        ctx.moveTo(x + 3, y + h - 2)
        ctx.lineTo(x + w * 0.48, y + h)
        ctx.lineTo(x + w - 2, y + h - 3)
        ctx.stroke()

        x += w + 2.2
      }
    }
    riprapTex = new THREE.CanvasTexture(canvas)
    riprapTex.colorSpace = THREE.SRGBColorSpace
    riprapTex.wrapS = THREE.RepeatWrapping
    riprapTex.wrapT = THREE.RepeatWrapping
  } else {
    riprapTex = createFallbackDataTexture(KAZUO_OGA_PALETTE.riprapWarmGrey)
  }

  // 2. Weathered Concrete Monolith Expansion-Joint Slabs
  const concreteSurface = makeCanvas2D(512, 512)
  let concreteTex: THREE.Texture
  if (concreteSurface) {
    const { canvas, ctx } = concreteSurface
    const rng = seededRand(229931)
    ctx.fillStyle = '#c8c0b1'
    ctx.fillRect(0, 0, 512, 512)

    // Painterly gouache dry-brush mottling
    for (let i = 0; i < 420; i++) {
      const x = rng() * 512
      const y = rng() * 512
      const w = 18 + rng() * 54
      const h = 8 + rng() * 24
      ctx.fillStyle = rng() > 0.5 ? 'rgba(222, 215, 201, 0.16)' : 'rgba(138, 132, 122, 0.14)'
      ctx.fillRect(x, y, w, h)
    }

    // Rainwater vertical weathering streaks
    for (let s = 0; s < 64; s++) {
      const sx = rng() * 512
      const sy = rng() * 220
      const len = 80 + rng() * 260
      const grad = ctx.createLinearGradient(sx, sy, sx, sy + len)
      grad.addColorStop(0, 'rgba(92, 96, 90, 0.16)')
      grad.addColorStop(1, 'rgba(92, 96, 90, 0.0)')
      ctx.fillStyle = grad
      ctx.fillRect(sx, sy, 2 + rng() * 4, len)
    }

    // Expansion joint grid (4x4 monolith lifts)
    ctx.strokeStyle = 'rgba(78, 76, 72, 0.52)'
    ctx.lineWidth = 2.5
    for (let g = 0; g < 4; g++) {
      const p = g * 128
      ctx.beginPath()
      ctx.moveTo(p, 0)
      ctx.lineTo(p, 512)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, p)
      ctx.lineTo(512, p)
      ctx.stroke()
    }
    concreteTex = new THREE.CanvasTexture(canvas)
    concreteTex.colorSpace = THREE.SRGBColorSpace
    concreteTex.wrapS = THREE.RepeatWrapping
    concreteTex.wrapT = THREE.RepeatWrapping
  } else {
    concreteTex = createFallbackDataTexture(KAZUO_OGA_PALETTE.concreteSunlit)
  }

  // 3. Weathered Slate-Grey Crest Asphalt Road with Cream Center & Edge Stripes (`ref_04.jpg`)
  const asphaltSurface = makeCanvas2D(512, 256)
  let asphaltTex: THREE.Texture
  if (asphaltSurface) {
    const { canvas, ctx } = asphaltSurface
    const rng = seededRand(88317)
    // U = across road width (0..1), V = along road length (0..1 -> X here so stripes run along X)
    ctx.fillStyle = KAZUO_OGA_PALETTE.weatheredAsphalt
    ctx.fillRect(0, 0, 512, 256)

    // Dusty ochre shoulders at road edges (top & bottom of texture)
    ctx.fillStyle = 'rgba(183, 159, 120, 0.45)'
    ctx.fillRect(0, 0, 512, 16)
    ctx.fillRect(0, 240, 512, 16)

    // Fine stone aggregate grain
    for (let i = 0; i < 1600; i++) {
      const x = rng() * 512
      const y = rng() * 256
      ctx.fillStyle = rng() > 0.5 ? 'rgba(148, 156, 166, 0.22)' : 'rgba(54, 59, 66, 0.24)'
      ctx.fillRect(x, y, 2, 2)
    }

    // Solid cream edge stripes (matching ref_04.jpg)
    ctx.fillStyle = KAZUO_OGA_PALETTE.creamMarking
    ctx.fillRect(0, 20, 512, 7)
    ctx.fillRect(0, 229, 512, 7)

    // Dashed cream centerline
    for (let dashX = 24; dashX < 512; dashX += 128) {
      ctx.fillRect(dashX, 124, 68, 8)
    }

    asphaltTex = new THREE.CanvasTexture(canvas)
    asphaltTex.colorSpace = THREE.SRGBColorSpace
    asphaltTex.wrapS = THREE.RepeatWrapping
    asphaltTex.wrapT = THREE.RepeatWrapping
  } else {
    asphaltTex = createFallbackDataTexture(KAZUO_OGA_PALETTE.weatheredAsphalt)
  }

  // 4. Downstream Rockfill Slope Vietnamese Lettering Banner (`THỦY ĐIỆN TUYÊN QUANG`)
  const letteringSurface = makeCanvas2D(2048, 384)
  let letteringTex: THREE.Texture
  if (letteringSurface) {
    const { canvas, ctx } = letteringSurface
    const rng = seededRand(55109)
    // Match exact grey-buff crushed limestone riprap tones (#8d887e / #9c9589) so banner sits flush in Tier 2
    ctx.fillStyle = '#5e5b55'
    ctx.fillRect(0, 0, 2048, 384)
    const bannerStones = ['#9c9589', '#8d887e', '#827e76', '#a49c8f', '#79756e']
    for (let r = 0; r < 12; r++) {
      let bx = -16 + (r % 2) * 14
      const byBase = r * 32
      while (bx < 2064) {
        const bw = 22 + rng() * 24
        const bh = 26 + rng() * 8
        ctx.fillStyle = bannerStones[Math.floor(rng() * bannerStones.length)]
        ctx.fillRect(bx, byBase + (rng() - 0.5) * 3, bw - 2, bh - 2)
        bx += bw
      }
    }

    // Crisp white-cream painted concrete border curb framing the slope inscription
    ctx.strokeStyle = '#f4efe2'
    ctx.lineWidth = 12
    ctx.strokeRect(20, 20, 2008, 344)

    // Left & Right EVN red-and-gold star emblems
    for (const cx of [146, 1902]) {
      const cy = 192
      ctx.fillStyle = '#be4332'
      ctx.beginPath()
      ctx.arc(cx, cy, 72, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#f4ca59'
      ctx.lineWidth = 7
      ctx.stroke()

      // 5-point gold star
      ctx.fillStyle = '#f8d468'
      ctx.beginPath()
      for (let k = 0; k < 10; k++) {
        const rad = k % 2 === 0 ? 46 : 19
        const ang = -Math.PI / 2 + (k * Math.PI) / 5
        const px = cx + Math.cos(ang) * rad
        const py = cy + Math.sin(ang) * rad
        if (k === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
    }

    // Bold high-contrast white Vietnamese block lettering standing out cleanly against stone riprap
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '900 120px "DejaVu Sans", "Liberation Sans", "Arial Black", sans-serif'
    ctx.fillStyle = 'rgba(34, 36, 40, 0.72)'
    ctx.fillText('THỦY ĐIỆN TUYÊN QUANG', 1029, 205)
    ctx.fillStyle = '#fbf8f0'
    ctx.fillText('THỦY ĐIỆN TUYÊN QUANG', 1024, 196)

    letteringTex = new THREE.CanvasTexture(canvas)
    letteringTex.colorSpace = THREE.SRGBColorSpace
    letteringTex.wrapS = THREE.ClampToEdgeWrapping
    letteringTex.wrapT = THREE.ClampToEdgeWrapping
  } else {
    letteringTex = createFallbackDataTexture(KAZUO_OGA_PALETTE.creamMarking)
  }

  // 5. SE Belvedere Sandstone Cobble Paving
  const cobbleSurface = makeCanvas2D(256, 256)
  let cobbleTex: THREE.Texture
  if (cobbleSurface) {
    const { canvas, ctx } = cobbleSurface
    const rng = seededRand(77123)
    ctx.fillStyle = '#9c8a6c'
    ctx.fillRect(0, 0, 256, 256)
    const cobblePalette = ['#c9b48f', '#bda67f', '#d2bf9c', '#b09872']
    for (let row = 0; row < 8; row++) {
      const y = row * 32
      const offset = (row % 2) * 16
      for (let col = -1; col < 9; col++) {
        const x = col * 32 + offset
        ctx.fillStyle = cobblePalette[Math.floor(rng() * cobblePalette.length)]
        ctx.fillRect(x + 2, y + 2, 28, 28)
      }
    }
    cobbleTex = new THREE.CanvasTexture(canvas)
    cobbleTex.colorSpace = THREE.SRGBColorSpace
    cobbleTex.wrapS = THREE.RepeatWrapping
    cobbleTex.wrapT = THREE.RepeatWrapping
  } else {
    cobbleTex = createFallbackDataTexture(KAZUO_OGA_PALETTE.sandstoneCobble)
  }

  cachedTextures = {
    riprap: riprapTex,
    concrete: concreteTex,
    asphalt: asphaltTex,
    lettering: letteringTex,
    cobble: cobbleTex,
  }
  return cachedTextures
}

/**
 * Pass 4 Material Factory: Clamps every stylized surface strictly to matte Studio Ghibli gouache
 * (`roughness >= 0.76`, `metalness <= 0.08`) and registers nocturnal emissive materials.
 */
function createGhibliDamMaterials(
  nocturnalMaterials: THREE.MeshStandardMaterial[]
): DamMaterialRegistry {
  const tex = getOrCreateProceduralTextures()

  const makeMat = (params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const roughness = Math.max(0.76, params.roughness ?? 0.86)
    const metalness = Math.min(0.08, params.metalness ?? 0.03)
    return new THREE.MeshStandardMaterial({
      ...params,
      roughness,
      metalness,
      fog: false,
    })
  }

  const nocturnalAmberLamp = makeMat({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    emissive: new THREE.Color(KAZUO_OGA_PALETTE.lanternAmber),
    emissiveIntensity: 0.45,
    roughness: 0.78,
    metalness: 0.02,
  })
  nocturnalAmberLamp.name = 'damStreetlampAmberGlow'

  const nocturnalCabinWindow = makeMat({
    color: '#ffe3a3',
    emissive: new THREE.Color(KAZUO_OGA_PALETTE.lanternAmber),
    emissiveIntensity: 0.35,
    roughness: 0.76,
    metalness: 0.04,
  })
  nocturnalCabinWindow.name = 'damHoistCabinWindowGlow'

  nocturnalMaterials.push(nocturnalAmberLamp, nocturnalCabinWindow)

  return {
    riprapRockfill: makeMat({
      color: '#e8e4dc',
      map: tex.riprap,
      roughness: 0.92,
      metalness: 0.02,
    }),
    bermCreviceMoss: makeMat({
      color: '#6e755c',
      roughness: 0.92,
      metalness: 0.01,
    }),
    concreteSunlitSlab: makeMat({
      color: '#f2ede2',
      map: tex.concrete,
      roughness: 0.86,
      metalness: 0.03,
    }),
    concreteWeatheredPier: makeMat({
      color: '#d8d2c5',
      map: tex.concrete,
      roughness: 0.88,
      metalness: 0.03,
    }),
    concreteWaterlineBase: makeMat({
      color: '#7c8274',
      map: tex.concrete,
      roughness: 0.9,
      metalness: 0.02,
    }),
    slopeLetteringBanner: makeMat({
      color: '#ffffff',
      map: tex.lettering,
      roughness: 0.85,
      metalness: 0.02,
    }),
    crestAsphaltRoad: makeMat({
      color: '#ffffff',
      map: tex.asphalt,
      roughness: 0.88,
      metalness: 0.02,
    }),
    plazaSandstoneCobble: makeMat({
      color: '#f5eedf',
      map: tex.cobble,
      roughness: 0.87,
      metalness: 0.02,
    }),
    bermGravelWalkway: makeMat({
      color: KAZUO_OGA_PALETTE.buffLimestone,
      roughness: 0.9,
      metalness: 0.02,
    }),
    moleMeadowGrass: makeMat({
      color: KAZUO_OGA_PALETTE.sunlitSage,
      roughness: 0.92,
      metalness: 0.01,
    }),
    shrubFoliageMoss: makeMat({
      color: KAZUO_OGA_PALETTE.richMoss,
      roughness: 0.9,
      metalness: 0.01,
    }),
    radialGateOxideRed: makeMat({
      color: '#a94b39',
      roughness: 0.78,
      metalness: 0.08,
    }),
    gantryOchreYellow: makeMat({
      color: '#d8a23f',
      roughness: 0.78,
      metalness: 0.07,
    }),
    hoistCabinTerracotta: makeMat({
      color: KAZUO_OGA_PALETTE.terracottaRoof,
      roughness: 0.8,
      metalness: 0.05,
    }),
    galvanizedGuardrail: makeMat({
      color: '#b8c0c7',
      roughness: 0.76,
      metalness: 0.08,
    }),
    darkSluiceVoid: makeMat({
      color: '#25313c',
      roughness: 0.94,
      metalness: 0.02,
    }),
    steleCrimson: makeMat({
      color: '#9e382c',
      roughness: 0.8,
      metalness: 0.04,
    }),
    steleGoldTrim: makeMat({
      color: '#dfb24c',
      roughness: 0.76,
      metalness: 0.08,
    }),
    kioskCreamWall: makeMat({
      color: KAZUO_OGA_PALETTE.tourBoatCream,
      roughness: 0.86,
      metalness: 0.02,
    }),
    nocturnalAmberLamp,
    nocturnalCabinWindow,
  }
}

function enableShadowsRecursive(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
}

// ============================================================================
// Pass 1 — Blockout: Primary CFRD Embankment, Upstream Slab, Chute & Mole
// ============================================================================

interface BermStep {
  y: number
  zInner: number
  zOuter: number
}

function computeDownstreamRockfillProfile(dims: ResolvedDamDimensions): {
  zyLoop: Array<[number, number]>
  berms: BermStep[]
} {
  const H = dims.crestHeightM
  const bWidth = 3.8
  const bermFractions = [0.75, 0.5, 0.25]
  const berms: BermStep[] = []

  const downstreamChain: Array<[number, number]> = []
  let curY = H - 0.15
  let curZ = dims.crestHalfWidthZ - 0.15
  downstreamChain.push([curZ, curY])

  for (const frac of bermFractions) {
    const targetY = H * frac
    const dz = (curY - targetY) * dims.downstreamSlopeHPerV
    const zInner = curZ + dz
    const zOuter = zInner + bWidth
    downstreamChain.push([zInner, targetY])
    downstreamChain.push([zOuter, targetY - 0.08])
    berms.push({ y: targetY, zInner, zOuter })
    curY = targetY - 0.08
    curZ = zOuter
  }

  const toeY = 0.65
  const toeZ = curZ + (curY - toeY) * dims.downstreamSlopeHPerV
  downstreamChain.push([toeZ, toeY])
  downstreamChain.push([toeZ + 8.5, dims.skirtBottomY])

  // Upstream core boundary recessed 0.8m inside the waterproof concrete slab so zero z-fighting occurs
  const upstreamToeZ = -dims.crestHalfWidthZ - H * dims.upstreamSlopeHPerV + 0.85
  const upstreamSkirtZ = upstreamToeZ - -dims.skirtBottomY * dims.upstreamSlopeHPerV

  const zyLoop: Array<[number, number]> = [
    [-dims.crestHalfWidthZ + 0.85, H - 0.2],
    ...downstreamChain,
    [upstreamSkirtZ, dims.skirtBottomY],
    [upstreamToeZ, 0.0],
  ]

  return { zyLoop, berms }
}

function buildPass1Blockout(
  dims: ResolvedDamDimensions,
  mats: DamMaterialRegistry,
  namedNodes: Record<string, THREE.Object3D>
): { berms: BermStep[] } {
  // 1. `cfrdRockfillEmbankment` (`lofted-embankment`)
  const embankmentGroup = new THREE.Group()
  embankmentGroup.name = 'cfrdRockfillEmbankment'

  const { zyLoop, berms } = computeDownstreamRockfillProfile(dims)
  const xStations = [
    dims.embankmentX0,
    dims.embankmentX0 + 26,
    (dims.embankmentX0 + dims.embankmentX1) * 0.5,
    dims.embankmentX1 - 26,
    dims.embankmentX1,
  ]
  const loftStations: LoftStation[] = xStations.map((x, idx) => {
    // Subtle abutment wing flare at SE (+X) and crisp tie-in at NW intake retaining wall
    const endFlare = idx === xStations.length - 1 ? 1.04 : 1.0
    return {
      points: zyLoop.map(([z, y]) => new THREE.Vector3(x, y, z > 0 ? z * endFlare : z)),
    }
  })

  const mainRockfillMesh = new THREE.Mesh(
    buildLoftedPrismGeometry(loftStations, 16),
    mats.riprapRockfill
  )
  mainRockfillMesh.name = 'cfrdMainRockfillBody'
  embankmentGroup.add(mainRockfillMesh)

  // NW hillside rockfill abutment shoulder behind the NW concrete non-overflow wing (`ref_02.jpg` left side)
  const nwShoulderProfile: Array<[number, number]> = [
    [6.0, dims.crestHeightM * 0.76],
    [28.0, dims.crestHeightM * 0.46],
    [32.5, dims.crestHeightM * 0.46],
    [58.0, 9.5],
    [63.0, 9.5],
    [82.0, 0.5],
    [88.0, dims.skirtBottomY],
    [4.0, dims.skirtBottomY],
  ]
  if (dims.segmentMode === 'all') {
    const nwShoulderMesh = new THREE.Mesh(
      buildProfileExtrudedAlongX(nwShoulderProfile, dims.nwWingX0, dims.nwWingX1 - 2.0, 14),
      mats.riprapRockfill
    )
    nwShoulderMesh.name = 'nwAbutmentRockfillTerrace'
    embankmentGroup.add(nwShoulderMesh)
  }

  namedNodes.cfrdRockfillEmbankment = embankmentGroup

  // 2. `upstreamConcreteFaceSlab` (`sloped-prism`)
  const slabGroup = new THREE.Group()
  slabGroup.name = 'upstreamConcreteFaceSlab'

  const H = dims.crestHeightM
  const upTopZ = -dims.crestHalfWidthZ
  const upZeroZ = upTopZ - H * dims.upstreamSlopeHPerV
  const upSkirtZ = upZeroZ - -dims.skirtBottomY * dims.upstreamSlopeHPerV
  const slabThickZ = 1.35

  if (dims.segmentMode !== 'nw_headworks') {
    const slabProfile: Array<[number, number]> = [
      [upTopZ, H],
      [upTopZ + slabThickZ, H - 0.15],
      [upSkirtZ + slabThickZ, dims.skirtBottomY],
      [upSkirtZ, dims.skirtBottomY],
    ]
    const mainSlabMesh = new THREE.Mesh(
      buildProfileExtrudedAlongX(slabProfile, dims.embankmentX0, dims.belvedereX1, 14),
      mats.concreteSunlitSlab
    )
    mainSlabMesh.name = 'cfrdWaterproofSlab'
    slabGroup.add(mainSlabMesh)

    // Raised concrete monolith joint ribs every 15m along the 1:1.4 upstream face
    const slopeDx = upSkirtZ - upTopZ
    const slopeDy = dims.skirtBottomY - H
    const slopeLen = Math.hypot(slopeDx, slopeDy)
    const slopeTilt = Math.atan2(slopeDx, -slopeDy)
    const jointCount = Math.floor((dims.belvedereX1 - dims.embankmentX0) / 15)
    const jointGeom = new THREE.BoxGeometry(0.28, slopeLen, 0.22)
    const jointInst = new THREE.InstancedMesh(jointGeom, mats.concreteWeatheredPier, jointCount)
    jointInst.name = 'upstreamMonolithJointRibs'
    const dummy = new THREE.Object3D()
    const midSlabY = (H + dims.skirtBottomY) * 0.5
    const midSlabZ = (upTopZ + upSkirtZ) * 0.5 - 0.08
    for (let i = 0; i < jointCount; i++) {
      dummy.position.set(dims.embankmentX0 + (i + 0.5) * 15, midSlabY, midSlabZ)
      dummy.rotation.set(slopeTilt, 0, 0)
      dummy.updateMatrix()
      jointInst.setMatrixAt(i, dummy.matrix)
    }
    jointInst.instanceMatrix.needsUpdate = true
    slabGroup.add(jointInst)
  } else {
    // Upstream waterproof concrete face apron along the NW non-overflow wing (`[nwWingX0, nwWingX1]`)
    const nwSlabProfile: Array<[number, number]> = [
      [upTopZ - 0.4, H],
      [upTopZ + 0.8, H - 0.15],
      [-dims.crestHalfWidthZ - 14.2, dims.skirtBottomY],
      [-dims.crestHalfWidthZ - 15.1, dims.skirtBottomY],
    ]
    const nwSlabMesh = new THREE.Mesh(
      buildProfileExtrudedAlongX(nwSlabProfile, dims.nwWingX0, dims.nwWingX1, 12),
      mats.concreteSunlitSlab
    )
    nwSlabMesh.name = 'nwWingUpstreamWaterproofFace'
    slabGroup.add(nwSlabMesh)
  }

  // Subtle weathered reservoir waterline mineral/moss band across the active segment's upstream span
  const wlX0 = dims.segmentMode === 'se_embankment' ? dims.embankmentX0 : dims.nwWingX0
  const wlX1 = dims.segmentMode === 'nw_headworks' ? dims.intakeX1 : dims.belvedereX1
  const wlHighY = H * 0.89
  const wlLowY = H * 0.82
  const wlZHigh = upTopZ - (H - wlHighY) * dims.upstreamSlopeHPerV - 0.08
  const wlZLow = upTopZ - (H - wlLowY) * dims.upstreamSlopeHPerV - 0.08
  const wlProfile: Array<[number, number]> = [
    [wlZHigh, wlHighY],
    [wlZHigh + 0.25, wlHighY],
    [wlZLow + 0.25, wlLowY],
    [wlZLow, wlLowY],
  ]
  const waterlineMesh = new THREE.Mesh(
    buildProfileExtrudedAlongX(wlProfile, wlX0, wlX1, 12),
    mats.concreteWaterlineBase
  )
  waterlineMesh.name = 'upstreamWaterlineMineralBand'
  slabGroup.add(waterlineMesh)

  namedNodes.upstreamConcreteFaceSlab = slabGroup

  // 3. `skiJumpChuteAndFlipBucket` (`swept-channel`)
  const chuteGroup = new THREE.Group()
  chuteGroup.name = 'skiJumpChuteAndFlipBucket'

  const zSamples = [-16, -10, -4, -1.5, 4, 14, 28, 44, 56, 67, 77, 86, dims.flipBucketLipZ]
  const chuteProfileZY: Array<[number, number]> = []
  for (const z of zSamples) {
    chuteProfileZY.push([z, sampleSpillwayChuteInvertY(z, dims)])
  }
  // Close solid concrete spillway massif down to skirtBottomY = -8m so side/underneath views are 100% solid!
  chuteProfileZY.push([dims.flipBucketLipZ, dims.flipBucketLipY - 2.4])
  chuteProfileZY.push([dims.flipBucketLipZ - 2.2, dims.flipBucketLipY - 3.2])
  chuteProfileZY.push([dims.flipBucketLipZ - 1.5, dims.skirtBottomY])
  chuteProfileZY.push([-18.0, dims.skirtBottomY])

  const chuteMassifMesh = new THREE.Mesh(
    buildProfileExtrudedAlongX(
      chuteProfileZY,
      dims.chuteCenterX - dims.chuteClearWidthM * 0.5,
      dims.chuteCenterX + dims.chuteClearWidthM * 0.5,
      14
    ),
    mats.concreteSunlitSlab
  )
  chuteMassifMesh.name = 'spillwayChuteConcreteMassif'
  chuteGroup.add(chuteMassifMesh)

  // Submerged flip-bucket waterline apron band (`y = -8m .. +2.2m`)
  const cutoffWall = new THREE.Mesh(
    new THREE.BoxGeometry(dims.chuteClearWidthM + 13.2, 10.4, 3.2),
    mats.concreteWaterlineBase
  )
  cutoffWall.position.set(dims.chuteCenterX, -2.9, dims.flipBucketLipZ - 2.2)
  cutoffWall.name = 'flipBucketSubmergedCutoffApron'
  chuteGroup.add(cutoffWall)

  // Left (NW) and Right (SE) tall battered concrete Spillway Training Walls (`tường biên dốc nước`)
  // with sloped downstream plunge-wing & Dividing-Mole tie-in aprons (`ref_02.jpg`, `ref_05.jpg`)
  const wallWallThick = 6.6
  for (const side of [-1, 1] as const) {
    const wallProfileZY: Array<[number, number]> = []
    for (const z of zSamples) {
      const invY = sampleSpillwayChuteInvertY(z, dims)
      const wallRise = THREE.MathUtils.lerp(14.5, 6.0, THREE.MathUtils.clamp((z + 4) / 96, 0, 1))
      wallProfileZY.push([z, Math.min(dims.crestHeightM, invY + wallRise)])
    }
    if (side < 0) {
      // NW left training wall steps down cleanly along left plunge-pool bank without crossing jet
      wallProfileZY.push([dims.flipBucketLipZ + 1.2, dims.flipBucketLipY + 5.6])
      wallProfileZY.push([dims.flipBucketLipZ + 18.0, 4.4])
      wallProfileZY.push([dims.flipBucketLipZ + 34.0, 2.6])
      wallProfileZY.push([dims.flipBucketLipZ + 34.0, dims.skirtBottomY])
    } else {
      // SE right training wall ties smoothly down onto the flat 5.5m (47.5m world Y) Dividing Mole crown
      wallProfileZY.push([dims.flipBucketLipZ + 1.2, dims.flipBucketLipY + 5.6])
      wallProfileZY.push([dims.flipBucketLipZ + 16.5, 5.55])
      wallProfileZY.push([dims.flipBucketLipZ + 22.0, 5.5])
      wallProfileZY.push([dims.flipBucketLipZ + 22.0, dims.skirtBottomY])
    }
    wallProfileZY.push([-18.0, dims.skirtBottomY])

    const xInner = dims.chuteCenterX + side * (dims.chuteClearWidthM * 0.5)
    const xOuter = xInner + side * wallWallThick
    const wx0 = Math.min(xInner, xOuter)
    const wx1 = Math.max(xInner, xOuter)
    const trainingWall = new THREE.Mesh(
      buildProfileExtrudedAlongX(wallProfileZY, wx0, wx1, 12),
      mats.concreteWeatheredPier
    )
    trainingWall.name = side < 0 ? 'nwChuteTrainingWall' : 'seChuteTrainingWall'
    chuteGroup.add(trainingWall)
  }

  // Longitudinal chute contraction joint strips & lower chute splitter sills (`3` bay joint lines)
  for (let b = 1; b <= 3; b++) {
    const jx = dims.chuteCenterX - dims.chuteClearWidthM * 0.5 + (b * dims.chuteClearWidthM) / 4
    const jointCurvePts: Array<[number, number]> = []
    for (let z = 48; z <= dims.flipBucketLipZ; z += 6) {
      jointCurvePts.push([z, sampleSpillwayChuteInvertY(z, dims) + 0.14])
    }
    for (let z = dims.flipBucketLipZ; z >= 48; z -= 6) {
      jointCurvePts.push([z, sampleSpillwayChuteInvertY(z, dims) - 0.25])
    }
    const jointStrip = new THREE.Mesh(
      buildProfileExtrudedAlongX(jointCurvePts, jx - 0.18, jx + 0.18, 8),
      mats.concreteWeatheredPier
    )
    jointStrip.name = `chuteContractionJoint_${b}`
    chuteGroup.add(jointStrip)
  }

  namedNodes.skiJumpChuteAndFlipBucket = chuteGroup

  // 4. `dividingMoleAndPlungeRevetment` (`lofted-embankment`)
  const moleGroup = new THREE.Group()
  moleGroup.name = 'dividingMoleAndPlungeRevetment'

  // Asymmetric wedge-shaped Downstream Dividing Mole (`ref_05.jpg` & `user_roi_map.jpg` — flat ~5.5m crown)
  const moleConfigs = [
    { z: 86, xLeft: dims.spillwayX1 - 3.5, xRight: dims.spillwayX1 + 18, topY: 5.8 },
    { z: 112, xLeft: dims.spillwayX1 - 3.0, xRight: dims.spillwayX1 + 29, topY: 5.6 },
    { z: 148, xLeft: dims.spillwayX1 - 2.5, xRight: dims.spillwayX1 + 40, topY: 5.5 },
    { z: 184, xLeft: dims.spillwayX1 - 2.0, xRight: dims.spillwayX1 + 35, topY: 5.4 },
    { z: 218, xLeft: dims.spillwayX1 + 1.5, xRight: dims.spillwayX1 + 22, topY: 5.1 },
    { z: 238, xLeft: dims.spillwayX1 + 7.5, xRight: dims.spillwayX1 + 15.5, topY: 4.5 },
  ]

  const moleStations: LoftStation[] = moleConfigs.map((cfg) => ({
    points: [
      new THREE.Vector3(cfg.xLeft, cfg.topY, cfg.z),
      new THREE.Vector3(cfg.xLeft - 5.5, 0.8, cfg.z),
      new THREE.Vector3(cfg.xLeft - 9.5, dims.skirtBottomY, cfg.z),
      new THREE.Vector3(cfg.xRight + 11.5, dims.skirtBottomY, cfg.z),
      new THREE.Vector3(cfg.xRight + 7.5, 0.8, cfg.z),
      new THREE.Vector3(cfg.xRight, cfg.topY, cfg.z),
    ],
  }))

  const moleBodyMesh = new THREE.Mesh(
    buildLoftedPrismGeometry(moleStations, 14),
    mats.riprapRockfill
  )
  moleBodyMesh.name = 'downstreamDividingMoleBody'
  moleGroup.add(moleBodyMesh)

  // Concrete armor slab facing the turbulent plunge pool (`-X` side of dividing mole)
  const moleArmorStations: LoftStation[] = moleConfigs.map((cfg) => ({
    points: [
      new THREE.Vector3(cfg.xLeft + 0.9, cfg.topY + 0.18, cfg.z),
      new THREE.Vector3(cfg.xLeft - 0.2, cfg.topY + 0.18, cfg.z),
      new THREE.Vector3(cfg.xLeft - 5.9, 0.6, cfg.z),
      new THREE.Vector3(cfg.xLeft - 4.8, 0.6, cfg.z),
    ],
  }))
  const molePlungeArmor = new THREE.Mesh(
    buildLoftedPrismGeometry(moleArmorStations, 10),
    mats.concreteSunlitSlab
  )
  molePlungeArmor.name = 'dividingMolePlungePoolConcreteArmor'
  moleGroup.add(molePlungeArmor)

  // Lush Ghibli meadow grass strip crowning the flat top of the Dividing Mole (`ref_05.jpg`!)
  const moleGrassStations: LoftStation[] = moleConfigs.map((cfg) => {
    const pad = Math.min(2.2, (cfg.xRight - cfg.xLeft) * 0.25)
    return {
      points: [
        new THREE.Vector3(cfg.xLeft + pad, cfg.topY + 0.22, cfg.z),
        new THREE.Vector3(cfg.xLeft + pad, cfg.topY - 0.1, cfg.z),
        new THREE.Vector3(cfg.xRight - pad, cfg.topY - 0.1, cfg.z),
        new THREE.Vector3(cfg.xRight - pad, cfg.topY + 0.22, cfg.z),
      ],
    }
  })
  const moleGrassCrown = new THREE.Mesh(
    buildLoftedPrismGeometry(moleGrassStations, 10),
    mats.moleMeadowGrass
  )
  moleGrassCrown.name = 'dividingMoleGrassCrown'
  moleGroup.add(moleGrassCrown)

  // NW Plunge Pool Stepped Concrete Revetment Wall (`kè bê tông bờ tả hố xói`, left edge of `ref_05.jpg`)
  const nwRevetStations: LoftStation[] = [86, 130, 180, 232].map((z, idx) => {
    const crestBankY = 12.0 - idx * 1.1
    const baseEdgeX = dims.spillwayX0 + 1.5
    return {
      points: [
        new THREE.Vector3(baseEdgeX - 18, crestBankY, z),
        new THREE.Vector3(baseEdgeX - 18, dims.skirtBottomY, z),
        new THREE.Vector3(baseEdgeX + 5, dims.skirtBottomY, z),
        new THREE.Vector3(baseEdgeX + 1.5, 1.2, z),
        new THREE.Vector3(baseEdgeX - 4.5, 5.8, z),
        new THREE.Vector3(baseEdgeX - 6.8, 5.8, z),
        new THREE.Vector3(baseEdgeX - 12.5, crestBankY, z),
      ],
    }
  })
  const nwPlungeRevetment = new THREE.Mesh(
    buildLoftedPrismGeometry(nwRevetStations, 12),
    mats.concreteWeatheredPier
  )
  nwPlungeRevetment.name = 'nwPlungePoolConcreteRevetment'
  moleGroup.add(nwPlungeRevetment)

  // Submerged concrete plunge pool floor slab at y = -7.2m .. -8.0m so water depth optical absorption reads cleanly
  const plungeFloor = new THREE.Mesh(
    new THREE.BoxGeometry(dims.chuteClearWidthM + 18, 0.9, 152),
    mats.concreteWaterlineBase
  )
  plungeFloor.position.set(dims.chuteCenterX, dims.skirtBottomY + 0.45, 162)
  plungeFloor.name = 'plungePoolSubmergedBasinSlab'
  moleGroup.add(plungeFloor)

  namedNodes.dividingMoleAndPlungeRevetment = moleGroup

  return { berms }
}

// ============================================================================
// Pass 2 — Structural: Spillway Piers, 8 Deep Sluices, Intake & Toe Road
// ============================================================================

function buildPass2Structural(
  dims: ResolvedDamDimensions,
  mats: DamMaterialRegistry,
  namedNodes: Record<string, THREE.Object3D>
): void {
  // 1. `nwSpillwayWeirAndPiers` (`sloped-prism`)
  const piersGroup = new THREE.Group()
  piersGroup.name = 'nwSpillwayWeirAndPiers'

  const H = dims.crestHeightM
  const bridgeSoffitY = H - 1.65

  // 5 main battered concrete spillway gate piers (`3` interior @ 3.6m + `2` outer pilaster piers)
  const pierProfileZY: Array<[number, number]> = [
    [-12.5, bridgeSoffitY],
    [13.5, bridgeSoffitY],
    [26.0, H - 15.0],
    [47.5, sampleSpillwayChuteInvertY(47.5, dims) - 0.6],
    [-12.5, sampleSpillwayChuteInvertY(-10, dims) - 2.0],
  ]

  const interiorPierWidth = 3.6
  const pierCentersX = [
    dims.bayCentersX[0] - 7.5 - interiorPierWidth * 0.5,
    (dims.bayCentersX[0] + dims.bayCentersX[1]) * 0.5,
    (dims.bayCentersX[1] + dims.bayCentersX[2]) * 0.5,
    (dims.bayCentersX[2] + dims.bayCentersX[3]) * 0.5,
    dims.bayCentersX[3] + 7.5 + interiorPierWidth * 0.5,
  ]

  const noseHeight = bridgeSoffitY - (dims.skirtBottomY + 2)
  const noseGeom = new THREE.CylinderGeometry(
    interiorPierWidth * 0.5,
    interiorPierWidth * 0.56,
    noseHeight,
    14
  )

  pierCentersX.forEach((px, idx) => {
    const pierMesh = new THREE.Mesh(
      buildProfileExtrudedAlongX(
        pierProfileZY,
        px - interiorPierWidth * 0.5,
        px + interiorPierWidth * 0.5,
        10
      ),
      mats.concreteWeatheredPier
    )
    pierMesh.name = `spillwayGatePier_${idx}`
    piersGroup.add(pierMesh)

    // Rounded hydrodynamic semicircular upstream nose (`z = -12.5m`) down to skirtBottomY
    const nose = new THREE.Mesh(noseGeom, mats.concreteWeatheredPier)
    nose.position.set(px, bridgeSoffitY - noseHeight * 0.5, -12.5)
    nose.name = `spillwayPierRoundedNose_${idx}`
    piersGroup.add(nose)
  })

  // 8 Deep Sluice Portals (`cửa xả sâu / cửa xả đáy`, 2 portals per bay separated by central splitter pier, `ref_02.jpg`!)
  const splitterWidth = 2.2
  const portalClearWidth = (15.0 - splitterWidth) * 0.5 // 6.4m total bay half -> 5.4m opening inside cheek trim
  const sluiceFaceZ = 47.0
  const sluiceFloorY = sampleSpillwayChuteInvertY(sluiceFaceZ, dims)
  const sluiceHeight = 7.4

  dims.bayCentersX.forEach((bayX, bayIdx) => {
    // Intermediate concrete splitter pier dividing each 15m bay into 2 deep sluice outlets
    const splitterProfile: Array<[number, number]> = [
      [25.0, sluiceFloorY + sluiceHeight + 6.5],
      [48.5, sluiceFloorY + sluiceHeight + 1.4],
      [51.5, sampleSpillwayChuteInvertY(51.5, dims) - 0.4],
      [25.0, sampleSpillwayChuteInvertY(25.0, dims) - 0.6],
    ]
    const splitter = new THREE.Mesh(
      buildProfileExtrudedAlongX(
        splitterProfile,
        bayX - splitterWidth * 0.5,
        bayX + splitterWidth * 0.5,
        8
      ),
      mats.concreteWeatheredPier
    )
    splitter.name = `deepSluiceSplitterPier_${bayIdx}`
    piersGroup.add(splitter)

    // Concrete lintel / breastwall collar above the 2 rectangular sluice portals
    const lintelProfile: Array<[number, number]> = [
      [35.0, sluiceFloorY + sluiceHeight + 5.2],
      [47.8, sluiceFloorY + sluiceHeight + 1.5],
      [47.8, sluiceFloorY + sluiceHeight],
      [35.0, sluiceFloorY + sluiceHeight],
    ]
    const lintel = new THREE.Mesh(
      buildProfileExtrudedAlongX(lintelProfile, bayX - 7.5, bayX + 7.5, 8),
      mats.concreteSunlitSlab
    )
    lintel.name = `deepSluiceBreastwallLintel_${bayIdx}`
    piersGroup.add(lintel)

    // 2 recessed dark hydraulic sluice portal cavities per bay (`4 x 2 = 8` portals!)
    for (const side of [-1, 1] as const) {
      const portalX = bayX + side * (splitterWidth * 0.5 + portalClearWidth * 0.5)
      const portalVoid = new THREE.Mesh(
        new THREE.BoxGeometry(portalClearWidth - 0.7, sluiceHeight - 0.3, 4.2),
        mats.darkSluiceVoid
      )
      portalVoid.position.set(portalX, sluiceFloorY + sluiceHeight * 0.5 + 0.15, sluiceFaceZ - 1.9)
      portalVoid.name = `deepSluicePortal_${bayIdx * 2 + (side < 0 ? 0 : 1)}`
      piersGroup.add(portalVoid)
    }
  })

  // NW Non-Overflow Battered Concrete Gravity Wing Wall (`x = nwWingX0 .. nwWingX1`, left of spillway in `ref_02.jpg`)
  const nwGravityProfile: Array<[number, number]> = [
    [-dims.crestHalfWidthZ, H],
    [dims.crestHalfWidthZ, H],
    [dims.crestHalfWidthZ + H * 0.58, 0.0],
    [dims.crestHalfWidthZ + (H + 8) * 0.58, dims.skirtBottomY],
    [-dims.crestHalfWidthZ - 14.0, dims.skirtBottomY],
    [-dims.crestHalfWidthZ - 8.0, 0.0],
  ]
  const nwGravityWing = new THREE.Mesh(
    buildProfileExtrudedAlongX(nwGravityProfile, dims.nwWingX0, dims.nwWingX1, 12),
    mats.concreteSunlitSlab
  )
  nwGravityWing.name = 'nwNonOverflowGravityWing'
  piersGroup.add(nwGravityWing)

  if (dims.segmentMode === 'nw_headworks') {
    const nwShoulderProfile: Array<[number, number]> = [
      [6.0, H * 0.76],
      [28.0, H * 0.46],
      [32.5, H * 0.46],
      [58.0, 9.5],
      [63.0, 9.5],
      [82.0, 0.5],
      [88.0, dims.skirtBottomY],
      [4.0, dims.skirtBottomY],
    ]
    const nwShoulderMesh = new THREE.Mesh(
      buildProfileExtrudedAlongX(nwShoulderProfile, dims.nwWingX0, dims.nwWingX1 - 2.0, 14),
      mats.riprapRockfill
    )
    nwShoulderMesh.name = 'nwAbutmentRockfillTerrace'
    piersGroup.add(nwShoulderMesh)
  }

  // 3-Bay Concrete Powerhouse Intake Headwall Monolith (`x = intakeX0 .. intakeX1`)
  // Leaves downstream `z > +16.5m` cleanly recessed for `PowerhouseAndSwitchyard.ts`!
  const intakeProfile: Array<[number, number]> = [
    [-dims.crestHalfWidthZ - 6.5, H],
    [dims.crestHalfWidthZ, H],
    [16.2, 0.0],
    [18.5, dims.skirtBottomY],
    [-26.0, dims.skirtBottomY],
    [-22.0, 0.0],
    [-dims.crestHalfWidthZ - 6.5, H - 10.0],
  ]
  const intakeMonolith = new THREE.Mesh(
    buildProfileExtrudedAlongX(intakeProfile, dims.intakeX0, dims.intakeX1, 12),
    mats.concreteSunlitSlab
  )
  intakeMonolith.name = 'powerhouseIntakeMonolith'
  piersGroup.add(intakeMonolith)

  // 4 upstream intake trashrack piers + 3 downstream battered buttresses & penstock collars
  const intakeSpan = dims.intakeX1 - dims.intakeX0
  for (let p = 0; p < 4; p++) {
    const px = dims.intakeX0 + 6 + (p * (intakeSpan - 12)) / 3
    const upButtress = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, H + 6, 8.5),
      mats.concreteWeatheredPier
    )
    upButtress.position.set(px, (H - 6) * 0.5, -dims.crestHalfWidthZ - 8.5)
    upButtress.name = `intakeUpstreamTrashrackPier_${p}`
    piersGroup.add(upButtress)

    // Downstream architectural pilaster ribs seen behind the red-roofed Powerhouse in `ref_01.jpg` & `ref_05.jpg`!
    const downPilasterProfile: Array<[number, number]> = [
      [dims.crestHalfWidthZ - 0.5, H - 1.2],
      [dims.crestHalfWidthZ + 2.8, H - 1.2],
      [19.2, 0.0],
      [19.2, dims.skirtBottomY],
      [14.0, dims.skirtBottomY],
    ]
    const downPilaster = new THREE.Mesh(
      buildProfileExtrudedAlongX(downPilasterProfile, px - 1.6, px + 1.6, 10),
      mats.concreteWeatheredPier
    )
    downPilaster.name = `intakeDownstreamButtress_${p}`
    piersGroup.add(downPilaster)
  }

  for (let unit = 0; unit < 3; unit++) {
    const ux = dims.intakeX0 + 6 + ((unit + 0.5) * (intakeSpan - 12)) / 3
    // Upstream steel trashrack screen
    const trashrack = new THREE.Mesh(new THREE.BoxGeometry(15.5, 24.0, 0.8), mats.darkSluiceVoid)
    trashrack.position.set(ux, H - 22.0, -dims.crestHalfWidthZ - 10.2)
    trashrack.name = `intakeTrashrackScreen_${unit}`
    piersGroup.add(trashrack)

    // Downstream penstock portal collar at y = 6.5m feeding the 3 Francis turbine bays (`3 x 114 MW`)
    const penstockCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(3.8, 3.8, 5.2, 18),
      mats.galvanizedGuardrail
    )
    penstockCollar.rotation.x = Math.PI * 0.5
    penstockCollar.position.set(ux, 6.5, 16.4)
    penstockCollar.name = `penstockPortalCollar_${unit}`
    piersGroup.add(penstockCollar)
  }

  // Wrap-around concrete retaining wall at `x = embankmentX0` separating the CFRD rockfill toe from the Powerhouse bay!
  // Only included in monolithic `'all'` mode; in dogleg `'nw_headworks'` mode the embankment starts at the SE knee.
  if (dims.segmentMode === 'all') {
    const wrapWallProfile: Array<[number, number]> = [
      [dims.crestHalfWidthZ, H],
      [dims.downstreamToeZ + 4, 1.2],
      [dims.downstreamToeZ + 6, dims.skirtBottomY],
      [dims.crestHalfWidthZ - 2, dims.skirtBottomY],
    ]
    const cfrdWrapRetainingWall = new THREE.Mesh(
      buildProfileExtrudedAlongX(
        wrapWallProfile,
        dims.embankmentX0 - 3.2,
        dims.embankmentX0 + 0.4,
        12
      ),
      mats.concreteWeatheredPier
    )
    cfrdWrapRetainingWall.name = 'cfrdPowerhouseRetainingWingWall'
    piersGroup.add(cfrdWrapRetainingWall)
  }

  // Submerged concrete powerhouse bay foundation pad (`y = -0.6m .. -8.0m`)
  const phSubmergedApron = new THREE.Mesh(
    new THREE.BoxGeometry(intakeSpan, 7.4, 74),
    mats.concreteWaterlineBase
  )
  phSubmergedApron.position.set((dims.intakeX0 + dims.intakeX1) * 0.5, -4.3, 52)
  phSubmergedApron.name = 'powerhouseBaySubmergedFoundation'
  piersGroup.add(phSubmergedApron)

  // Runtime placement socket for `PowerhouseAndSwitchyard.ts`
  const phSocket = new THREE.Group()
  phSocket.name = 'powerhouseBaySocket'
  phSocket.position.set((dims.intakeX0 + dims.intakeX1) * 0.5, 0.0, 38.0)
  piersGroup.add(phSocket)
  namedNodes.powerhouseBaySocket = phSocket

  namedNodes.nwSpillwayWeirAndPiers = piersGroup

  // 2. `toeCollectorRoadAndSkirts` (`lofted-embankment`, `DL 279` toe road in `ref_01.jpg`)
  const toeRoadGroup = new THREE.Group()
  toeRoadGroup.name = 'toeCollectorRoadAndSkirts'

  const roadZ0 = dims.downstreamToeZ - 0.5
  const roadZ1 = roadZ0 + 13.5
  const roadTopY = 0.85

  const toeSubbaseProfile: Array<[number, number]> = [
    [roadZ0 - 2.0, roadTopY],
    [roadZ1 + 3.2, roadTopY],
    [roadZ1 + 8.5, dims.skirtBottomY],
    [roadZ0 - 4.0, dims.skirtBottomY],
  ]
  const toeSubbase = new THREE.Mesh(
    buildProfileExtrudedAlongX(toeSubbaseProfile, dims.embankmentX0 - 2.0, dims.belvedereX1, 14),
    mats.riprapRockfill
  )
  toeSubbase.name = 'toeCollectorRoadSubbaseSkirt'
  toeRoadGroup.add(toeSubbase)

  const toeRoadLen = dims.belvedereX1 - dims.embankmentX0
  const toeAsphaltGeom = new THREE.BoxGeometry(toeRoadLen, 0.22, 10.4)
  // Scale UVs along road length so dashed centerline repeats realistically every 16m
  const toeUv = toeAsphaltGeom.attributes.uv
  const toePos = toeAsphaltGeom.attributes.position
  for (let i = 0; i < toeUv.count; i++) {
    toeUv.setXY(i, (toePos.getX(i) + toeRoadLen * 0.5) / 16.0, (toePos.getZ(i) + 5.2) / 10.4)
  }
  const toeAsphalt = new THREE.Mesh(toeAsphaltGeom, mats.crestAsphaltRoad)
  toeAsphalt.position.set(
    (dims.embankmentX0 + dims.belvedereX1) * 0.5,
    roadTopY + 0.11,
    roadZ0 + 5.4
  )
  toeAsphalt.name = 'toeCollectorRoadAsphalt'
  toeRoadGroup.add(toeAsphalt)

  // Concrete planter curb & manicured Ghibli shrub median along the outer edge of the toe road (`ref_01.jpg`)
  const planterCurb = new THREE.Mesh(
    new THREE.BoxGeometry(toeRoadLen, 0.48, 2.2),
    mats.concreteSunlitSlab
  )
  planterCurb.position.set(
    (dims.embankmentX0 + dims.belvedereX1) * 0.5,
    roadTopY + 0.24,
    roadZ1 + 0.8
  )
  planterCurb.name = 'toeRoadPlanterCurb'
  toeRoadGroup.add(planterCurb)

  const shrubCount = Math.floor(toeRoadLen / 14)
  const shrubGeom = new THREE.SphereGeometry(0.95, 10, 8)
  shrubGeom.scale(1.6, 0.85, 0.85)
  const shrubInst = new THREE.InstancedMesh(shrubGeom, mats.shrubFoliageMoss, shrubCount)
  shrubInst.name = 'toeRoadManicuredShrubs'
  const dummy = new THREE.Object3D()
  for (let i = 0; i < shrubCount; i++) {
    dummy.position.set(dims.embankmentX0 + (i + 0.5) * 14, roadTopY + 0.92, roadZ1 + 0.8)
    dummy.rotation.set(0, (i % 3) * 0.2, 0)
    dummy.updateMatrix()
    shrubInst.setMatrixAt(i, dummy.matrix)
  }
  shrubInst.instanceMatrix.needsUpdate = true
  toeRoadGroup.add(shrubInst)

  namedNodes.toeCollectorRoadAndSkirts = toeRoadGroup
}

// ============================================================================
// Pass 3 — Form & Strong Detail: Radial Gates, Gantry Cranes, Crest, Emblem, Belvedere
// ============================================================================

function buildArticulatedGantryCrane(
  name: string,
  spanZ: number,
  heightY: number,
  widthX: number,
  mats: DamMaterialRegistry
): THREE.Group {
  const crane = new THREE.Group()
  crane.name = name

  const legSpreadZ = spanZ * 0.5
  const legSpreadX = widthX * 0.5
  const cabinFloorY = heightY * 0.72
  const cabinHeight = heightY * 0.28

  // 4 rail bogies + 4 battered A-frame yellow steel portal legs
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.65, 1.1), mats.galvanizedGuardrail)
      bogie.position.set(sx * legSpreadX, 0.32, sz * legSpreadZ)
      crane.add(bogie)

      const bottomPt = new THREE.Vector3(sx * legSpreadX, 0.6, sz * legSpreadZ)
      const topPt = new THREE.Vector3(
        sx * (legSpreadX * 0.74),
        cabinFloorY,
        sz * (legSpreadZ * 0.72)
      )
      const legVec = new THREE.Vector3().subVectors(topPt, bottomPt)
      const legLen = legVec.length()
      const legMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, legLen, 0.62),
        mats.gantryOchreYellow
      )
      legMesh.position.copy(bottomPt).addScaledVector(legVec, 0.5)
      legMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), legVec.clone().normalize())
      crane.add(legMesh)
    }

    // Horizontal & diagonal X-bracing struts across Z on left & right A-frames (`ref_01`, `ref_02`)
    for (const levelFrac of [0.36, 0.68]) {
      const tieY = cabinFloorY * levelFrac
      const tieZSpan = THREE.MathUtils.lerp(spanZ, spanZ * 0.72, levelFrac)
      const tieX = sx * THREE.MathUtils.lerp(legSpreadX, legSpreadX * 0.74, levelFrac)
      const tieBeam = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.45, tieZSpan),
        mats.gantryOchreYellow
      )
      tieBeam.position.set(tieX, tieY, 0)
      crane.add(tieBeam)
    }
  }

  // Upper twin travelling box-girders + cantilevered downstream jib
  for (const sz of [-1, 1] as const) {
    const mainGirder = new THREE.Mesh(
      new THREE.BoxGeometry(widthX + 2.4, 0.95, 0.75),
      mats.gantryOchreYellow
    )
    mainGirder.position.set(0, cabinFloorY + 0.35, sz * (legSpreadZ * 0.72))
    crane.add(mainGirder)
  }
  const crossDeck = new THREE.Mesh(
    new THREE.BoxGeometry(widthX + 1.8, 0.35, spanZ * 0.88),
    mats.gantryOchreYellow
  )
  crossDeck.position.set(0, cabinFloorY + 0.82, 0.4)
  crane.add(crossDeck)

  // Iconic Oxide-Red Corrugated Hoist House Cabin on top (`ref_01.jpg`, `ref_02.jpg`, `ref_04.jpg`, `ref_05.jpg`!)
  const cabinW = widthX * 0.82
  const cabinD = spanZ * 0.64
  const cabinBody = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW, cabinHeight, cabinD),
    mats.hoistCabinTerracotta
  )
  cabinBody.position.set(0, cabinFloorY + 0.95 + cabinHeight * 0.5, 0)
  crane.add(cabinBody)

  const cabinRoof = new THREE.Mesh(
    new THREE.BoxGeometry(cabinW + 0.7, 0.28, cabinD + 0.7),
    mats.kioskCreamWall
  )
  cabinRoof.position.set(0, cabinFloorY + 0.95 + cabinHeight + 0.14, 0)
  crane.add(cabinRoof)

  // Nocturnal illuminated operator cabin windows (`2` square windows visible on `ref_02.jpg`!)
  for (const wx of [-cabinW * 0.24, cabinW * 0.24]) {
    for (const wz of [-cabinD * 0.51, cabinD * 0.51]) {
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(cabinW * 0.22, cabinHeight * 0.38, 0.12),
        mats.nocturnalCabinWindow
      )
      win.position.set(wx, cabinFloorY + 0.95 + cabinHeight * 0.56, wz)
      crane.add(win)
    }
  }

  // Twin steel hoist cable sheaves descending below deck
  for (const cx of [-widthX * 0.28, widthX * 0.28]) {
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, cabinFloorY * 0.75, 8),
      mats.galvanizedGuardrail
    )
    cable.position.set(cx, cabinFloorY * 0.48, 0.8)
    crane.add(cable)
  }

  return crane
}

function buildPass3FormAndDetail(
  dims: ResolvedDamDimensions,
  berms: BermStep[],
  mats: DamMaterialRegistry,
  namedNodes: Record<string, THREE.Object3D>
): void {
  const H = dims.crestHeightM

  // 1. `radialTainterGates` (`curved-ribbon` + `lathe-cylindrical`)
  const gatesGroup = new THREE.Group()
  gatesGroup.name = 'radialTainterGates'

  const trunnionY = dims.weirCrestY + 3.2
  const trunnionZ = 12.6
  const gateRadius = 13.5
  const gateWidth = 14.7
  const closedBottomAngle = -0.2424
  const arcSpan = THREE.MathUtils.degToRad(33)
  const closedTopAngle = closedBottomAngle + arcSpan

  // Ensure 100% open angle lifts bottom lip clear above reservoir level while keeping top lip strictly below bridge soffit
  const bridgeClearSin = THREE.MathUtils.clamp((H - 2.45 - trunnionY) / gateRadius, 0.45, 0.96)
  const maxOpenAngleRad = Math.max(
    0.18,
    Math.min(THREE.MathUtils.degToRad(24.5), Math.asin(bridgeClearSin) - closedTopAngle)
  )

  // Curved cylindrical skinplate geometry centered around trunnion origin (0, 0, 0)
  const arcPts: Array<[number, number]> = []
  const arcSteps = 14
  for (let i = 0; i <= arcSteps; i++) {
    const a = THREE.MathUtils.lerp(closedBottomAngle, closedTopAngle, i / arcSteps)
    // Upstream (-Z) from trunnion at (0,0)
    arcPts.push([-Math.cos(a) * gateRadius, Math.sin(a) * gateRadius])
  }
  for (let i = arcSteps; i >= 0; i--) {
    const a = THREE.MathUtils.lerp(closedBottomAngle, closedTopAngle, i / arcSteps)
    arcPts.push([-Math.cos(a) * (gateRadius - 0.55), Math.sin(a) * (gateRadius - 0.55)])
  }
  const skinplateGeom = buildProfileExtrudedAlongX(arcPts, -gateWidth * 0.5, gateWidth * 0.5, 6)

  // Curved vertical web stiffener rib geometry on concave downstream back face
  const vRibPts: Array<[number, number]> = []
  for (let i = 0; i <= arcSteps; i++) {
    const a = THREE.MathUtils.lerp(closedBottomAngle + 0.03, closedTopAngle - 0.03, i / arcSteps)
    vRibPts.push([-Math.cos(a) * (gateRadius - 0.52), Math.sin(a) * (gateRadius - 0.52)])
  }
  for (let i = arcSteps; i >= 0; i--) {
    const a = THREE.MathUtils.lerp(closedBottomAngle + 0.03, closedTopAngle - 0.03, i / arcSteps)
    vRibPts.push([-Math.cos(a) * (gateRadius - 1.08), Math.sin(a) * (gateRadius - 1.08)])
  }
  const verticalWebRibGeom = buildProfileExtrudedAlongX(vRibPts, -0.14, 0.14, 4)

  // Turned cylindrical steel trunnion pin bearing (`lathe-cylindrical`) coaxial with X axis
  const trunnionLathePts = [
    new THREE.Vector2(0.0, -0.92),
    new THREE.Vector2(0.92, -0.92),
    new THREE.Vector2(0.92, -0.35),
    new THREE.Vector2(0.66, -0.24),
    new THREE.Vector2(0.66, 0.24),
    new THREE.Vector2(0.92, 0.35),
    new THREE.Vector2(0.92, 0.92),
    new THREE.Vector2(0.0, 0.92),
  ]
  const trunnionHubGeom = new THREE.LatheGeometry(trunnionLathePts, 14)
  trunnionHubGeom.rotateZ(Math.PI * 0.5)

  // Stationary pier trunnion anchor block & pillow-bearing housing geometry (anchored into concrete piers)
  const trunnionCorbelGeom = new THREE.BoxGeometry(0.95, 2.85, 3.2)
  const trunnionPillowGeom = new THREE.CylinderGeometry(1.12, 1.12, 0.62, 14)
  trunnionPillowGeom.rotateZ(Math.PI * 0.5)
  const bottomSealGeom = new THREE.BoxGeometry(gateWidth - 0.08, 0.22, 0.42)

  dims.bayCentersX.forEach((bayX, idx) => {
    // Stationary pier trunnion blocks anchored to left & right concrete pier cheeks (never rotate!)
    for (const side of [-1, 1] as const) {
      const corbel = new THREE.Mesh(trunnionCorbelGeom, mats.concreteWeatheredPier)
      corbel.position.set(bayX + side * (gateWidth * 0.505), trunnionY - 0.18, trunnionZ + 0.35)
      corbel.name = `pierTrunnionBlock_${idx}_${side < 0 ? 'L' : 'R'}`
      gatesGroup.add(corbel)

      const pillow = new THREE.Mesh(trunnionPillowGeom, mats.galvanizedGuardrail)
      pillow.position.set(bayX + side * (gateWidth * 0.49), trunnionY, trunnionZ)
      gatesGroup.add(pillow)
    }

    // Coaxial rotating radial gate + V-arm pivot centered on exact trunnion pin axis (bayX, trunnionY, trunnionZ)
    const pivot = new THREE.Group()
    pivot.name = `radialGateLeaf_${idx}`
    pivot.position.set(bayX, trunnionY, trunnionZ)
    pivot.userData.maxOpenAngleRad = maxOpenAngleRad

    const skinplate = new THREE.Mesh(skinplateGeom, mats.radialGateOxideRed)
    skinplate.name = `radialGateSkinplate_${idx}`
    pivot.add(skinplate)

    // Bottom rubber/steel sill seal along ogee contact edge
    const bottomSeal = new THREE.Mesh(bottomSealGeom, mats.darkSluiceVoid)
    bottomSeal.position.set(
      0,
      Math.sin(closedBottomAngle) * (gateRadius - 0.26),
      -Math.cos(closedBottomAngle) * (gateRadius - 0.26)
    )
    bottomSeal.rotation.x = -closedBottomAngle
    pivot.add(bottomSeal)

    // 4 horizontal stiffening girders + 5 vertical curved web ribs (`ref_02.jpg` waffle-ribbed back face!)
    for (let r = 0; r < 4; r++) {
      const a = THREE.MathUtils.lerp(closedBottomAngle + 0.06, closedTopAngle - 0.06, r / 3)
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(gateWidth - 0.2, 0.42, 0.85),
        mats.radialGateOxideRed
      )
      rib.position.set(0, Math.sin(a) * (gateRadius - 0.72), -Math.cos(a) * (gateRadius - 0.72))
      rib.rotation.x = -a
      pivot.add(rib)
    }
    for (const vxFrac of [-0.44, -0.22, 0, 0.22, 0.44]) {
      const vRib = new THREE.Mesh(verticalWebRibGeom, mats.radialGateOxideRed)
      vRib.position.x = vxFrac * gateWidth
      pivot.add(vRib)
    }

    // Twin V-strut radial steel arms converging cleanly to the left & right pier trunnion pin axis (0, 0)
    const lowerArmAngle = closedBottomAngle + 0.08
    const upperArmAngle = closedTopAngle - 0.08
    for (const side of [-1, 1] as const) {
      const armX = side * (gateWidth * 0.44)
      const startPos = new THREE.Vector3(side * (gateWidth * 0.47), 0, 0)
      for (const armAngle of [lowerArmAngle, upperArmAngle]) {
        const endPos = new THREE.Vector3(
          armX,
          Math.sin(armAngle) * (gateRadius - 0.8),
          -Math.cos(armAngle) * (gateRadius - 0.8)
        )
        const strutVec = new THREE.Vector3().subVectors(endPos, startPos)
        const strut = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, strutVec.length(), 0.56),
          mats.radialGateOxideRed
        )
        strut.position.copy(startPos).addScaledVector(strutVec, 0.5)
        strut.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          strutVec.clone().normalize()
        )
        pivot.add(strut)
      }

      // Diagonal V-arm sway tie between upper and lower radial struts at mid-radius
      const midR = gateRadius * 0.54
      const pLowMid = new THREE.Vector3(
        side * (gateWidth * 0.455),
        Math.sin(lowerArmAngle) * midR,
        -Math.cos(lowerArmAngle) * midR
      )
      const pUpMid = new THREE.Vector3(
        side * (gateWidth * 0.455),
        Math.sin(upperArmAngle) * midR,
        -Math.cos(upperArmAngle) * midR
      )
      const tieVec = new THREE.Vector3().subVectors(pUpMid, pLowMid)
      const tieMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, tieVec.length(), 0.34),
        mats.radialGateOxideRed
      )
      tieMesh.position.copy(pLowMid).addScaledVector(tieVec, 0.5)
      tieMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tieVec.clone().normalize())
      pivot.add(tieMesh)

      const hub = new THREE.Mesh(trunnionHubGeom, mats.galvanizedGuardrail)
      hub.position.set(side * (gateWidth * 0.48), 0, 0)
      pivot.add(hub)
    }

    // Rotate gate upward around its true trunnion pin axis by `gateOpeningRatio`
    pivot.rotation.x = dims.gateOpeningRatio * maxOpenAngleRad

    gatesGroup.add(pivot)
    namedNodes[pivot.name] = pivot
  })

  namedNodes.radialTainterGates = gatesGroup

  // 2. `spillwayHoistBridgeAndGantry` (`articulated-truss`)
  const gantryGroup = new THREE.Group()
  gantryGroup.name = 'spillwayHoistBridgeAndGantry'

  // Elevated concrete T-girder highway bridge spanning all 4 spillway bays
  const bridgeSpanX = dims.spillwayX1 - dims.spillwayX0 + 6.0
  const bridgeSlab = new THREE.Mesh(
    new THREE.BoxGeometry(bridgeSpanX, 1.65, dims.crestHalfWidthZ * 2 + 1.8),
    mats.concreteSunlitSlab
  )
  bridgeSlab.position.set(dims.chuteCenterX, H - 0.82, 0)
  bridgeSlab.name = 'spillwayCrestBridgeDeckSlab'
  gantryGroup.add(bridgeSlab)

  // Deep precast T-girder fascia beams + steel crane rails
  for (const gz of [-4.6, -1.6, 1.6, 4.6]) {
    const tGirder = new THREE.Mesh(
      new THREE.BoxGeometry(bridgeSpanX - 2, 1.35, 0.72),
      mats.concreteWeatheredPier
    )
    tGirder.position.set(dims.chuteCenterX, H - 2.15, gz)
    gantryGroup.add(tGirder)
  }
  for (const rz of [-4.8, 4.8]) {
    const craneRail = new THREE.Mesh(
      new THREE.BoxGeometry(dims.intakeX1 - dims.spillwayX0, 0.22, 0.24),
      mats.galvanizedGuardrail
    )
    craneRail.position.set((dims.spillwayX0 + dims.intakeX1) * 0.5, H + 0.14, rz)
    gantryGroup.add(craneRail)
  }

  // Primary Spillway Gantry Crane (`14.8m` tall yellow A-frame + red hoist cabin, `ref_01`, `ref_02`, `ref_04`)
  const mainGantry = buildArticulatedGantryCrane('gantryCraneMain', 9.6, 14.8, 13.2, mats)
  mainGantry.position.set(dims.chuteCenterX + 9.0, H + 0.12, 0)
  gantryGroup.add(mainGantry)
  namedNodes.gantryCraneMain = mainGantry

  // Secondary Powerhouse Intake Gantry Crane (`11.2m` tall, seen in `ref_03.jpg` & `ref_05.jpg`!)
  const intakeGantry = buildArticulatedGantryCrane('gantryCraneIntake', 8.8, 11.2, 10.4, mats)
  intakeGantry.position.set((dims.intakeX0 + dims.intakeX1) * 0.5, H + 0.12, -0.4)
  gantryGroup.add(intakeGantry)
  namedNodes.gantryCraneIntake = intakeGantry

  namedNodes.spillwayHoistBridgeAndGantry = gantryGroup

  // 3. `crestHighwayAndParapets` (`swept-channel`)
  const crestGroup = new THREE.Group()
  crestGroup.name = 'crestHighwayAndParapets'

  const crestX0 = dims.segmentMode === 'se_embankment' ? dims.embankmentX0 : dims.nwWingX0
  const crestX1 = dims.segmentMode === 'nw_headworks' ? dims.intakeX1 : dims.belvedereX1
  const totalCrestLen = crestX1 - crestX0
  const crestCenterX = (crestX0 + crestX1) * 0.5

  // Weathered slate-grey asphalt roadway (`z = -5.4m .. +4.6m`, width `10.0m`, matching `ref_04.jpg`!)
  const roadGeom = new THREE.BoxGeometry(totalCrestLen, 0.18, 10.0)
  const rUv = roadGeom.attributes.uv
  const rPos = roadGeom.attributes.position
  for (let i = 0; i < rUv.count; i++) {
    rUv.setXY(i, (rPos.getX(i) + totalCrestLen * 0.5) / 18.0, (rPos.getZ(i) + 5.0) / 10.0)
  }
  const crestAsphalt = new THREE.Mesh(roadGeom, mats.crestAsphaltRoad)
  crestAsphalt.position.set(crestCenterX, H + 0.06, -0.4)
  crestAsphalt.name = 'crestHighwayAsphaltRibbon'
  crestGroup.add(crestAsphalt)

  // Upstream Solid Concrete Wave-Deflector Parapet Wall (`1.28m` tall, `ref_04.jpg` right side!)
  const parapetProfile: Array<[number, number]> = [
    [-dims.crestHalfWidthZ - 0.28, H + 1.28],
    [-dims.crestHalfWidthZ + 0.52, H + 1.28],
    [-dims.crestHalfWidthZ + 0.62, H],
    [-dims.crestHalfWidthZ - 0.05, H],
    [-dims.crestHalfWidthZ - 0.12, H + 0.95],
  ]
  const upstreamParapet = new THREE.Mesh(
    buildProfileExtrudedAlongX(parapetProfile, crestX0, crestX1, 6),
    mats.concreteWeatheredPier
  )
  upstreamParapet.name = 'upstreamWaveDeflectorParapet'
  crestGroup.add(upstreamParapet)

  // Downstream Pedestrian Sidewalk Curb (`z = +4.6m .. +6.2m`)
  const sidewalk = new THREE.Mesh(
    new THREE.BoxGeometry(totalCrestLen, 0.28, 1.6),
    mats.concreteSunlitSlab
  )
  sidewalk.position.set(crestCenterX, H + 0.12, 5.4)
  sidewalk.name = 'downstreamPedestrianSidewalk'
  crestGroup.add(sidewalk)

  // Small Cream Crest Guard / Monitoring Kiosk (`seen down the crest road in ref_04.jpg`!)
  if (dims.segmentMode !== 'nw_headworks') {
    const kioskGroup = new THREE.Group()
    kioskGroup.name = 'crestMonitoringKiosk'
    const kioskOffsetX = dims.segmentMode === 'se_embankment' ? 14.0 : 22.0
    kioskGroup.position.set(dims.embankmentX0 + kioskOffsetX, H + 0.24, 5.1)
    const kioskBody = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.8, 2.6), mats.kioskCreamWall)
    kioskBody.position.y = 1.4
    kioskGroup.add(kioskBody)
    const kioskRoof = new THREE.Mesh(
      new THREE.ConeGeometry(2.85, 1.15, 4),
      mats.hoistCabinTerracotta
    )
    kioskRoof.rotation.y = Math.PI * 0.25
    kioskRoof.scale.set(1.22, 1.0, 0.85)
    kioskRoof.position.y = 3.35
    kioskGroup.add(kioskRoof)
    const kioskWin = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.0, 2.68),
      mats.nocturnalCabinWindow
    )
    kioskWin.position.y = 1.55
    kioskGroup.add(kioskWin)
    crestGroup.add(kioskGroup)
  }

  namedNodes.crestHighwayAndParapets = crestGroup

  // 4. `crestGuardrailsAndLamps` (`instanced-repetition` + `lathe-cylindrical`)
  const railsAndLampsGroup = new THREE.Group()
  railsAndLampsGroup.name = 'crestGuardrailsAndLamps'

  // Double-tier galvanized W-beam highway guardrail along downstream crest edge (`ref_04.jpg` left side!)
  const railX0 = dims.segmentMode === 'se_embankment' ? dims.embankmentX0 : dims.nwWingX0
  const railX1 = dims.segmentMode === 'nw_headworks' ? dims.intakeX1 : dims.belvedereX0
  const guardrailSpan = railX1 - railX0
  for (const railYOffset of [0.52, 0.88]) {
    const railBar = new THREE.Mesh(
      new THREE.BoxGeometry(guardrailSpan, 0.18, 0.12),
      mats.galvanizedGuardrail
    )
    railBar.position.set((railX0 + railX1) * 0.5, H + 0.24 + railYOffset, 4.85)
    railsAndLampsGroup.add(railBar)
  }

  const postSpacing = 4.0
  const postCount = Math.floor(guardrailSpan / postSpacing)
  const postGeom = new THREE.BoxGeometry(0.14, 1.05, 0.14)
  const postInst = new THREE.InstancedMesh(postGeom, mats.galvanizedGuardrail, postCount)
  postInst.name = 'crestGuardrailSteelPosts'
  const dummy = new THREE.Object3D()
  for (let i = 0; i < postCount; i++) {
    dummy.position.set(railX0 + (i + 0.5) * postSpacing, H + 0.72, 4.95)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    postInst.setMatrixAt(i, dummy.matrix)
  }
  postInst.instanceMatrix.needsUpdate = true
  railsAndLampsGroup.add(postInst)

  // Tapered Highway Streetlamp Poles (`lathe-cylindrical` pole + davit arm + amber nocturnal bulb)
  const poleLathePts = [
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.22, 0.6),
    new THREE.Vector2(0.15, 0.7),
    new THREE.Vector2(0.09, 8.6),
    new THREE.Vector2(0.0, 8.6),
  ]
  const lampPoleGeom = new THREE.LatheGeometry(poleLathePts, 10)
  const lampArmGeom = new THREE.CylinderGeometry(0.06, 0.08, 2.4, 8)
  const lampBulbGeom = new THREE.SphereGeometry(0.28, 10, 8)
  lampBulbGeom.scale(1.6, 0.65, 0.9)

  // Collect streetlamp coordinates along both the Dam Crest (`ref_04.jpg`) and Toe Collector Road (`ref_01.jpg`)
  const lampPlacements: Array<{ x: number; y: number; z: number; dirZ: number }> = []
  const crestLampEnd = dims.segmentMode === 'nw_headworks' ? railX1 - 6 : railX1 - 8
  for (let lx = railX0 + 14; lx <= crestLampEnd; lx += 24) {
    lampPlacements.push({ x: lx, y: H + 0.24, z: 5.35, dirZ: -1 })
  }
  if (dims.segmentMode !== 'nw_headworks') {
    for (let lx = dims.embankmentX0 + 18; lx <= dims.belvedereX0; lx += 30) {
      lampPlacements.push({
        x: lx,
        y: 0.95,
        z: dims.downstreamToeZ + 10.6,
        dirZ: -1,
      })
    }
  }

  const poleInst = new THREE.InstancedMesh(
    lampPoleGeom,
    mats.galvanizedGuardrail,
    lampPlacements.length
  )
  const armInst = new THREE.InstancedMesh(
    lampArmGeom,
    mats.galvanizedGuardrail,
    lampPlacements.length
  )
  const bulbInst = new THREE.InstancedMesh(
    lampBulbGeom,
    mats.nocturnalAmberLamp,
    lampPlacements.length
  )
  poleInst.name = 'highwayStreetlampPoles'
  armInst.name = 'highwayStreetlampArms'
  bulbInst.name = 'highwayStreetlampAmberBulbs'

  lampPlacements.forEach((lp, idx) => {
    dummy.position.set(lp.x, lp.y, lp.z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    poleInst.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(lp.x, lp.y + 8.95, lp.z + lp.dirZ * 0.95)
    dummy.rotation.set(lp.dirZ * 1.15, 0, 0)
    dummy.updateMatrix()
    armInst.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(lp.x, lp.y + 9.28, lp.z + lp.dirZ * 1.95)
    dummy.rotation.set(0, 0, 0)
    dummy.updateMatrix()
    bulbInst.setMatrixAt(idx, dummy.matrix)
  })
  poleInst.instanceMatrix.needsUpdate = true
  armInst.instanceMatrix.needsUpdate = true
  bulbInst.instanceMatrix.needsUpdate = true
  railsAndLampsGroup.add(poleInst, armInst, bulbInst)

  namedNodes.crestGuardrailsAndLamps = railsAndLampsGroup

  // 5. `slopeEmblemAndBerms` (`curved-ribbon`)
  const bermsGroup = new THREE.Group()
  bermsGroup.name = 'slopeEmblemAndBerms'

  // 3 Stone-curbed Horizontal Inspection/Drainage Berms across the CFRD face (`ref_01.jpg`, `ref_05.jpg`)
  berms.forEach((berm, idx) => {
    const bermWalk = new THREE.Mesh(
      new THREE.BoxGeometry(dims.embankmentLengthM, 0.26, berm.zOuter - berm.zInner - 0.3),
      mats.bermGravelWalkway
    )
    bermWalk.position.set(
      (dims.embankmentX0 + dims.embankmentX1) * 0.5,
      berm.y + 0.1,
      (berm.zInner + berm.zOuter) * 0.5
    )
    bermWalk.name = `downstreamInspectionBermWalkway_${idx}`
    bermsGroup.add(bermWalk)

    // Very light olive-moss drainage crevice strip tucked strictly along the inner berm toe (`ref_01.jpg`)
    const bermToeMoss = new THREE.Mesh(
      new THREE.BoxGeometry(dims.embankmentLengthM - 0.5, 0.16, 0.58),
      mats.bermCreviceMoss
    )
    bermToeMoss.position.set(
      (dims.embankmentX0 + dims.embankmentX1) * 0.5,
      berm.y + 0.17,
      berm.zInner + 0.32
    )
    bermToeMoss.name = `downstreamBermToeMossCrevice_${idx}`
    bermsGroup.add(bermToeMoss)

    // Raised stone drainage curb along outer edge of each berm (`very distinct dark/light horizontal lines in ref_01.jpg`!)
    const bermCurb = new THREE.Mesh(
      new THREE.BoxGeometry(dims.embankmentLengthM + 1.0, 0.52, 0.48),
      mats.concreteSunlitSlab
    )
    bermCurb.position.set(
      (dims.embankmentX0 + dims.embankmentX1) * 0.5,
      berm.y + 0.22,
      berm.zOuter - 0.15
    )
    bermCurb.name = `downstreamBermStoneCurb_${idx}`
    bermsGroup.add(bermCurb)
  })

  // 3 Transverse Concrete Stairway & Drainage Chute Ramps descending the downstream rockfill slope (`ref_01.jpg`)
  const rampFractions = [0.14, 0.5, 0.86]
  const topSlopeZ = dims.crestHalfWidthZ
  const botSlopeZ = dims.downstreamToeZ
  const rampDz = botSlopeZ - topSlopeZ
  const rampDy = H - 0.8
  const rampLen = Math.hypot(rampDz, rampDy)
  const rampPitch = Math.atan2(rampDy, rampDz)

  rampFractions.forEach((rf, rIdx) => {
    const rx = THREE.MathUtils.lerp(dims.embankmentX0, dims.embankmentX1, rf)
    const stairRamp = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.45, rampLen),
      mats.concreteSunlitSlab
    )
    stairRamp.position.set(rx, (H + 0.8) * 0.5 + 0.28, (topSlopeZ + botSlopeZ) * 0.5)
    stairRamp.rotation.x = rampPitch
    stairRamp.name = `downstreamSlopeStairwayRamp_${rIdx}`
    bermsGroup.add(stairRamp)
  })

  // Monumental Vietnamese Slope Lettering Panel `THỦY ĐIỆN TUYÊN QUANG` flush-mounted across Tier 2!
  if (berms.length >= 2) {
    const tierTopY = berms[0].y - 0.45
    const tierBotY = berms[1].y + 0.45
    const tierTopZ = berms[0].zOuter + 0.35
    const tierBotZ = berms[1].zInner - 0.35
    const panelSlopeH = Math.hypot(tierBotZ - tierTopZ, tierTopY - tierBotY)
    const panelSlopeAng = Math.atan2(tierBotZ - tierTopZ, tierTopY - tierBotY)
    const panelWidth = Math.min(204, dims.embankmentLengthM * 0.48)
    const embCenterX = (dims.embankmentX0 + dims.embankmentX1) * 0.5

    const bannerGeom = new THREE.BoxGeometry(panelWidth, panelSlopeH, 0.38)
    // Assign crisp front-face UVs on +Z face (and clean stone edges on thin side faces)
    const bannerMesh = new THREE.Mesh(bannerGeom, [
      mats.concreteSunlitSlab,
      mats.concreteSunlitSlab,
      mats.concreteSunlitSlab,
      mats.concreteSunlitSlab,
      mats.slopeLetteringBanner,
      mats.concreteSunlitSlab,
    ])
    bannerMesh.position.set(
      embCenterX,
      (tierTopY + tierBotY) * 0.5 + 0.22,
      (tierTopZ + tierBotZ) * 0.5 + 0.32
    )
    bannerMesh.rotation.x = -panelSlopeAng
    bannerMesh.name = 'tuyenQuangSlopeLetteringPanel'
    bermsGroup.add(bannerMesh)
  }

  namedNodes.slopeEmblemAndBerms = bermsGroup

  // 6. `seBelvederePlaza` (`sloped-prism`)
  const plazaGroup = new THREE.Group()
  plazaGroup.name = 'seBelvederePlaza'

  const plazaCenterX = (dims.belvedereX0 + dims.belvedereX1) * 0.5
  const plazaWidthX = dims.belvedereX1 - dims.belvedereX0

  // Battered cliffside stone-and-concrete bastion supporting the SE viewpoint plaza down to y = -8m
  const bastionProfile: Array<[number, number]> = [
    [-dims.crestHalfWidthZ, H],
    [24.0, H],
    [32.0, 0.0],
    [35.0, dims.skirtBottomY],
    [-18.0, dims.skirtBottomY],
  ]
  const plazaBastion = new THREE.Mesh(
    buildProfileExtrudedAlongX(bastionProfile, dims.belvedereX0, dims.belvedereX1, 12),
    mats.concreteWeatheredPier
  )
  plazaBastion.name = 'seBelvedereCliffBastion'
  plazaGroup.add(plazaBastion)

  // Warm sandstone-cobble terrace paving (`z = +5.0m .. +23.8m`)
  const cobbleTerrace = new THREE.Mesh(
    new THREE.BoxGeometry(plazaWidthX, 0.34, 18.8),
    mats.plazaSandstoneCobble
  )
  cobbleTerrace.position.set(plazaCenterX, H + 0.18, 14.4)
  cobbleTerrace.name = 'seBelvedereCobbleDeck'
  plazaGroup.add(cobbleTerrace)

  // Classical carved stone balustrade + nocturnal corner stone lanterns around the scenic overlook
  const balusterRailFront = new THREE.Mesh(
    new THREE.BoxGeometry(plazaWidthX, 1.05, 0.45),
    mats.kioskCreamWall
  )
  balusterRailFront.position.set(plazaCenterX, H + 0.82, 23.55)
  plazaGroup.add(balusterRailFront)

  for (const sideX of [dims.belvedereX0 + 0.25, dims.belvedereX1 - 0.25]) {
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.05, 18.2), mats.kioskCreamWall)
    sideRail.position.set(sideX, H + 0.82, 14.5)
    plazaGroup.add(sideRail)

    const cornerPillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.55, 0.95),
      mats.concreteSunlitSlab
    )
    cornerPillar.position.set(sideX, H + 1.05, 23.55)
    plazaGroup.add(cornerPillar)

    const cornerLantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 8),
      mats.nocturnalAmberLamp
    )
    cornerLantern.position.set(sideX, H + 2.0, 23.55)
    plazaGroup.add(cornerLantern)
  }

  // Red-and-Gold EVN / Thủy Điện Tuyên Quang Landmark Stele Monument
  const steleGroup = new THREE.Group()
  steleGroup.name = 'evnLandmarkMonumentStele'
  steleGroup.position.set(plazaCenterX, H + 0.35, 15.8)

  const octBase1 = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.8, 0.55, 8),
    mats.concreteSunlitSlab
  )
  octBase1.position.y = 0.28
  steleGroup.add(octBase1)

  const octBase2 = new THREE.Mesh(
    new THREE.CylinderGeometry(2.3, 2.6, 0.55, 8),
    mats.concreteWeatheredPier
  )
  octBase2.position.y = 0.82
  steleGroup.add(octBase2)

  const steleTablet = new THREE.Mesh(new THREE.BoxGeometry(2.8, 4.6, 0.78), mats.steleCrimson)
  steleTablet.position.y = 3.35
  steleGroup.add(steleTablet)

  const steleGoldCrown = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.42, 1.05), mats.steleGoldTrim)
  steleGoldCrown.position.y = 5.8
  steleGroup.add(steleGoldCrown)

  const steleGoldStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), mats.steleGoldTrim)
  steleGoldStar.position.set(0, 4.75, -0.44)
  steleGroup.add(steleGoldStar)

  plazaGroup.add(steleGroup)

  const belvedereSocket = new THREE.Group()
  belvedereSocket.name = 'seBelvedereSocket'
  belvedereSocket.position.set(plazaCenterX, H + 0.35, 11.5)
  plazaGroup.add(belvedereSocket)
  namedNodes.seBelvedereSocket = belvedereSocket

  namedNodes.seBelvederePlaza = plazaGroup
}

// ============================================================================
// Pass 4 — Ghibli Gouache Material Verification & Assembly Root
// ============================================================================

function verifyPass4GhibliMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const matList = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const mat of matList) {
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.fog = false
        if (mat.roughness < 0.76) mat.roughness = 0.76
        if (mat.metalness > 0.08) mat.metalness = 0.08
      }
    }
  })
}

const DEFAULT_MAX_GATE_OPEN_RAD = THREE.MathUtils.degToRad(23)

/**
 * Zero-GC actuator helper rotating all 4 NW spillway curved oxide-red radial Tainter gates
 * (`radialGateLeaf_0..3`) smoothly around their exact pier trunnion pin bearings:
 *  - `opening01 = 0`: closed flush on the concrete ogee weir sill
 *  - `opening01 = 1`: fully raised clear of the spillway nappe & below the crest bridge soffit
 *
 * Supports standalone `'all'` builds, `'nw_headworks'` builds, and dogleg `WorldAssembly`
 * setups where `damBuild` may reference the `'se_embankment'` half paired with a sibling headworks group.
 */
export function setDamRadialGateOpening(damBuild: HeroObjectBuildResult, opening01: number): void {
  const clamped = opening01 < 0 ? 0 : opening01 > 1 ? 1 : opening01
  const ud = damBuild.group.userData as {
    __radialGatePivots?: THREE.Object3D[]
    __resolvedSiblingGatePivots?: THREE.Object3D[]
  }

  let pivots = ud.__radialGatePivots
  if (!pivots || pivots.length === 0) {
    pivots = ud.__resolvedSiblingGatePivots
    if ((!pivots || pivots.length === 0) && damBuild.group.parent) {
      const siblingChildren = damBuild.group.parent.children
      for (let i = 0; i < siblingChildren.length; i++) {
        const sibPivots = (
          siblingChildren[i].userData as { __radialGatePivots?: THREE.Object3D[] } | undefined
        )?.__radialGatePivots
        if (sibPivots && sibPivots.length > 0) {
          ud.__resolvedSiblingGatePivots = sibPivots
          pivots = sibPivots
          break
        }
      }
    }
  }

  if (pivots && pivots.length > 0) {
    for (let i = 0; i < pivots.length; i++) {
      const pivot = pivots[i]
      const maxAng =
        (pivot.userData as { maxOpenAngleRad?: number }).maxOpenAngleRad ?? DEFAULT_MAX_GATE_OPEN_RAD
      pivot.rotation.x = clamped * maxAng
    }
    return
  }

  // Fallback direct lookup in `namedNodes`
  for (let i = 0; i < 4; i++) {
    const pivot = damBuild.namedNodes[`radialGateLeaf_${i}`]
    if (pivot) {
      const maxAng =
        (pivot.userData as { maxOpenAngleRad?: number }).maxOpenAngleRad ?? DEFAULT_MAX_GATE_OPEN_RAD
      pivot.rotation.x = clamped * maxAng
    }
  }
}

/**
 * Staged 4-Pass Procedural Hero Builder for Tuyên Quang / Na Hang CFRD Dam & Ski-Jump Spillway.
 */
export function createDamAndSpillwayGroup(options?: DamAndSpillwayOptions): HeroObjectBuildResult {
  const dims = resolveDimensions(options)
  const group = new THREE.Group()
  group.name = DAM_SPILLWAY_SCULPT_SPEC.objectId

  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  // Pass 4 palette & hand-painted CanvasTexture registry initialized cleanly for Passes 1..3
  const mats = createGhibliDamMaterials(nocturnalMaterials)

  // Pass 1 — Blockout (CFRD rockfill prism, upstream waterproof slab, swept chute, dividing mole)
  const { berms } = buildPass1Blockout(dims, mats, namedNodes)

  // Pass 2 — Structural (5 battered spillway piers, 8 deep sluices, intake monolith, toe road)
  buildPass2Structural(dims, mats, namedNodes)

  // Pass 3 — Form & Strong Detail (4 radial Tainter gates, gantry cranes, crest road/lamps, slope emblem, belvedere)
  buildPass3FormAndDetail(dims, berms, mats, namedNodes)

  // Determine which `detailInventory` sub-assemblies belong to the requested `segmentMode`
  const mountedKeys: string[] =
    dims.segmentMode === 'nw_headworks'
      ? [
          'nwSpillwayWeirAndPiers',
          'radialTainterGates',
          'spillwayHoistBridgeAndGantry',
          'skiJumpChuteAndFlipBucket',
          'upstreamConcreteFaceSlab',
          'crestHighwayAndParapets',
          'crestGuardrailsAndLamps',
          ...(dims.includeDividingMole ? ['dividingMoleAndPlungeRevetment'] : []),
        ]
      : dims.segmentMode === 'se_embankment'
        ? [
            'cfrdRockfillEmbankment',
            'upstreamConcreteFaceSlab',
            'slopeEmblemAndBerms',
            'crestHighwayAndParapets',
            'crestGuardrailsAndLamps',
            'seBelvederePlaza',
            'toeCollectorRoadAndSkirts',
          ]
        : Object.keys(DAM_SPILLWAY_SCULPT_SPEC.detailInventory).filter(
            (k) => dims.includeDividingMole || k !== 'dividingMoleAndPlungeRevetment'
          )

  for (const key of mountedKeys) {
    const childNode = namedNodes[key]
    if (!childNode) {
      if (dims.segmentMode === 'all') {
        throw new Error(`Missing mandatory detailInventory node in DamAndSpillway: ${key}`)
      }
      continue
    }
    group.add(childNode)
  }

  // Prune unmounted nodes from `namedNodes` when building a dogleg sub-segment so hierarchy queries stay clean
  if (dims.segmentMode !== 'all') {
    const mountedSet = new Set(mountedKeys)
    for (const invKey of Object.keys(DAM_SPILLWAY_SCULPT_SPEC.detailInventory)) {
      if (!mountedSet.has(invKey)) {
        delete namedNodes[invKey]
      }
    }
    if (dims.segmentMode === 'se_embankment') {
      delete namedNodes.powerhouseBaySocket
      delete namedNodes.gantryCraneMain
      delete namedNodes.gantryCraneIntake
      for (let i = 0; i < 4; i++) delete namedNodes[`radialGateLeaf_${i}`]
    } else if (dims.segmentMode === 'nw_headworks') {
      delete namedNodes.seBelvedereSocket
    }
  }

  // Cache mounted radial gate pivots on `group.userData` for O(1) zero-GC runtime actuation
  const mountedGatePivots: THREE.Object3D[] = []
  for (let i = 0; i < 4; i++) {
    const gatePivot = namedNodes[`radialGateLeaf_${i}`]
    if (gatePivot) mountedGatePivots.push(gatePivot)
  }
  group.userData.__radialGatePivots = mountedGatePivots

  // Convenience hydraulic flip-bucket socket for mist/plume emitters (omitted on SE embankment segment)
  if (dims.segmentMode !== 'se_embankment') {
    const flipBucketSocket = new THREE.Group()
    flipBucketSocket.name = 'spillwayFlipBucketSocket'
    flipBucketSocket.position.set(dims.chuteCenterX, dims.flipBucketLipY, dims.flipBucketLipZ)
    group.add(flipBucketSocket)
    namedNodes.spillwayFlipBucketSocket = flipBucketSocket
  }

  // Pass 4 — Final Ghibli matte gouache gate clamp & shadow activation
  verifyPass4GhibliMaterials(group)
  enableShadowsRecursive(group)

  const totalWidthX = dims.belvedereX1 - dims.nwWingX0
  const spec: ObjectSculptSpec = {
    ...DAM_SPILLWAY_SCULPT_SPEC,
    boundsM: [Math.round(totalWidthX), Math.round(dims.crestHeightM + 16), 334],
  }

  return {
    spec,
    group,
    namedNodes,
    nocturnalMaterials,
  }
}
