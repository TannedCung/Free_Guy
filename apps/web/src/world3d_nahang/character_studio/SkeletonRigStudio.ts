/**
 * Na Hang Studio Ghibli 3D Character Studio — Anatomical Skeleton & Organic Base Sculptor (`SkeletonRigStudio.ts`).
 *
 * Builds the unified 32+ joint `StudioCharacterRig` with:
 *  - True Studio Ghibli / Miyazaki age & body-build proportion canons (`child` 5.2-head, `youth` 6.0-head,
 *    `adult` 6.8-head, `elder` 6.5-head with gentle thoracic kyphosis & warm wisdom lines).
 *  - Axial spinal chain: `pelvisGroup -> lumbarGroup (spineGroup) -> thoracicGroup -> neckGroup -> headPivot`.
 *  - Expressive 3D head & facial rig: vertex-sculpted normal-softened cranium & cheeks, sculpted Ghibli ears
 *    with inner concha shadow, 3D nose bridge & nostril tip, layered 3D eyes (`eyeGroupL/R`, concave warm
 *    ivory sclera, colored iris disc, dark pupil, twin Miyazaki catchlights, crescent blinking `eyelidL/R`,
 *    3D curved `eyebrowL/R`), and articulated `jawGroup` with upper/lower gouache lips.
 *  - Bilateral upper limbs & articulated hands: `clavicleL/R -> shoulderL/R -> elbowL/R -> wristL/R (handL/R)`
 *    with sculpted palm, opposable `thumbPivotL/R`, 4-finger cluster `fingersPivotL/R`, and `propPivotL/R`.
 *  - Bilateral lower limbs & split heel-toe roll feet: `hipL/R -> kneeL/R -> ankleL/R -> heelPivotL/R -> ballToePivotL/R`
 *    with exact `y = 0.000m` rest-pose sole contact.
 *  - Delegates cultural garments/hair/headgear/jewelry to `dressCharacterInAtelier` (`./VernacularAtelier`)
 *    and held/worn props to `attachHeldPropFromAtelier` (`./HeldPropAtelier`).
 */
import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from '../contracts'
import {
  DEFAULT_GHIBLI_DIORAMA_SCALE,
  createStudioTracker,
  disposeStudioTracker,
  enforceStudioCharacterGouache,
  makeStudioGouacheMat,
  resolveCharacterAge,
  trackStudioGeo,
  type GhibliAgeCharacter,
  type GhibliBodyBuild,
  type GhibliBrowArch,
  type GhibliCharacterBuildOptions,
  type GhibliCharacterSpec,
  type GhibliEyeShape,
  type GhibliFacialExpression,
  type GhibliNoseProfile,
  type HandGripMode,
  type HeldPropAttachResult,
  type StudioCharacterRig,
  type StudioMotionState,
  type StudioResourceTracker,
} from './CharacterStudioContracts'
import { makeStudioRoleGouacheMat } from './StudioRoleMaterials'
import { attachHeldPropFromAtelier } from './HeldPropAtelier'
import { dressCharacterInAtelier } from './VernacularAtelier'

// ============================================================================
// 1. Miyazaki / Studio Ghibli Age & Body-Build Proportion Solver
// ============================================================================

interface SolvedAnatomicalProportions {
  ageCharacter: GhibliAgeCharacter
  H: number
  headR: number
  legLen: number
  ankleHeight: number
  thighLen: number
  shinLen: number
  lumbarLen: number
  thoracicLen: number
  torsoH: number
  neckLen: number
  upperArmLen: number
  forearmLen: number
  halfTorsoW: number
  clavicleHalfX: number
  shoulderSpanHalfX: number
  hipHalfX: number
  limbScale: number
  footHalfW: number
  shoeHeelZ: number
  heelOffsetZ: number
  ballOffsetZ: number
  shoeToeZ: number
  restThoracicKyphosisRad: number
}

function solveAnatomicalProportions(spec: GhibliCharacterSpec): SolvedAnatomicalProportions {
  const ageCharacter = resolveCharacterAge(spec)
  const H = Math.max(1.05, spec.heightM)
  const ws = Math.max(0.75, Math.min(1.35, spec.widthScale))

  const limbScale =
    spec.bodyBuild === 'slender'
      ? 0.86
      : spec.bodyBuild === 'stocky'
        ? 1.13
        : spec.bodyBuild === 'plump'
          ? 1.18
          : 1.0

  let headR: number
  let legLen: number
  let ankleHeight: number
  let lumbarLen: number
  let thoracicLen: number
  let neckLen: number
  let upperArmLen: number
  let forearmLen: number
  let baseTorsoFactor: number
  let restThoracicKyphosisRad = 0

  if (ageCharacter === 'child') {
    // Expressive Studio Ghibli child canon (Mei / Sosuke / highland flute child)
    headR = 0.108 * H
    legLen = 0.444 * H
    ankleHeight = 0.05 * H
    lumbarLen = 0.132 * H
    thoracicLen = 0.182 * H
    neckLen = 0.04 * H
    upperArmLen = 0.15 * H
    forearmLen = 0.138 * H
    baseTorsoFactor = 0.144
  } else if (ageCharacter === 'youth') {
    // Expressive Studio Ghibli juvenile/teen canon (Chihiro / Pazu / highland student)
    headR = 0.095 * H
    legLen = 0.462 * H
    ankleHeight = 0.051 * H
    lumbarLen = 0.136 * H
    thoracicLen = 0.192 * H
    neckLen = 0.045 * H
    upperArmLen = 0.16 * H
    forearmLen = 0.146 * H
    baseTorsoFactor = 0.139
  } else if (ageCharacter === 'elder') {
    // Expressive Studio Ghibli elder canon with gentle warm upper-thoracic kyphosis
    headR = 0.088 * H
    legLen = 0.464 * H
    ankleHeight = 0.052 * H
    lumbarLen = 0.134 * H
    thoracicLen = 0.192 * H
    neckLen = 0.045 * H
    upperArmLen = 0.165 * H
    forearmLen = 0.15 * H
    baseTorsoFactor = 0.14
    restThoracicKyphosisRad = 0.078
  } else {
    // Expressive Studio Ghibli adult canon (Ashitaka / San / Poppy Hill villagers)
    headR = 0.088 * H
    legLen = 0.476 * H
    ankleHeight = 0.052 * H
    lumbarLen = 0.138 * H
    thoracicLen = 0.198 * H
    neckLen = 0.048 * H
    upperArmLen = 0.168 * H
    forearmLen = 0.152 * H
    baseTorsoFactor = 0.138
  }

  // Exact identity: `thighLen + shinLen + ankleHeight === legLen`
  const legBoneSum = legLen - ankleHeight
  const thighLen = legBoneSum * 0.52
  const shinLen = legBoneSum - thighLen
  const torsoH = lumbarLen + thoracicLen

  const buildWidthBoost =
    spec.bodyBuild === 'athletic'
      ? 1.04
      : spec.bodyBuild === 'stocky'
        ? 1.09
        : spec.bodyBuild === 'plump'
          ? 1.12
          : 0.95
  const halfTorsoW = baseTorsoFactor * H * ws * buildWidthBoost
  const clavicleHalfX = halfTorsoW * 0.3
  const shoulderSpanHalfX = halfTorsoW * 0.94 * 0.84
  const hipHalfX = halfTorsoW * 0.48
  const footHalfW = 0.041 * H * Math.max(0.9, Math.min(1.12, limbScale))

  const shoeHeelZ = -0.044 * H
  const heelOffsetZ = -0.03 * H
  const ballOffsetZ = 0.052 * H
  const shoeToeZ = 0.114 * H

  return {
    ageCharacter,
    H,
    headR,
    legLen,
    ankleHeight,
    thighLen,
    shinLen,
    lumbarLen,
    thoracicLen,
    torsoH,
    neckLen,
    upperArmLen,
    forearmLen,
    halfTorsoW,
    clavicleHalfX,
    shoulderSpanHalfX,
    hipHalfX,
    limbScale,
    footHalfW,
    shoeHeelZ,
    heelOffsetZ,
    ballOffsetZ,
    shoeToeZ,
    restThoracicKyphosisRad,
  }
}

function shiftColorHsl(hex: string, dH: number, dS: number, dL: number): THREE.Color {
  const c = new THREE.Color(hex)
  const hsl = { h: 0, s: 0, l: 0 }
  c.getHSL(hsl)
  c.setHSL(
    (((hsl.h + dH) % 1) + 1) % 1,
    Math.max(0.04, Math.min(0.88, hsl.s + dS)),
    Math.max(0.12, Math.min(0.94, hsl.l + dL)),
  )
  return c
}

// ============================================================================
// 2. Seam-Welded Smooth Normals & C2 Organic Anatomical Primitives
// ============================================================================

function quinticSmooth01(x: number): number {
  const t = x < 0 ? 0 : x > 1 ? 1 : x
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
}

let _wHead = new Int32Array(1024)
let _wCap = 512
let _wNext = new Int32Array(_wCap)
let _wCX = new Float32Array(_wCap)
let _wCY = new Float32Array(_wCap)
let _wCZ = new Float32Array(_wCap)
let _wSumNX = new Float32Array(_wCap)
let _wSumNY = new Float32Array(_wCap)
let _wSumNZ = new Float32Array(_wCap)
let _wVertCid = new Int32Array(_wCap)

/**
 * Welds duplicate UV-seam (`phi = 0 / 2π`), pole-cap, and bevel-strip normals using a zero-string
 * flat `Int32Array` open-addressed spatial hash (`cellSize = eps * 2.2`, `2x2x2` = 8 integer probes).
 * Eliminates vertical lighting creases on `LatheGeometry`, `SphereGeometry`, `CylinderGeometry`,
 * `TorusGeometry`, and `TubeGeometry` while optionally guaranteeing outward radial normal alignment.
 */
export function computeSeamlessSmoothNormals<T extends THREE.BufferGeometry>(
  geo: T,
  eps = 2e-5,
  enforceOutwardRadial = false,
): T {
  geo.computeVertexNormals()
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined
  if (!pos || !norm || pos.count === 0) return geo

  const n = pos.count
  if (n > _wCap) {
    while (_wCap < n) _wCap <<= 1
    _wNext = new Int32Array(_wCap)
    _wCX = new Float32Array(_wCap)
    _wCY = new Float32Array(_wCap)
    _wCZ = new Float32Array(_wCap)
    _wSumNX = new Float32Array(_wCap)
    _wSumNY = new Float32Array(_wCap)
    _wSumNZ = new Float32Array(_wCap)
    _wVertCid = new Int32Array(_wCap)
  }

  let tableSize = 64
  while (tableSize < n * 2) tableSize <<= 1
  if (tableSize > _wHead.length) {
    _wHead = new Int32Array(tableSize)
  }
  _wHead.fill(-1, 0, tableSize)
  const mask = tableSize - 1

  const cellSize = eps * 2.2
  const invCell = 1.0 / cellSize
  const epsSq = eps * eps
  let clusterCount = 0

  for (let i = 0; i < n; i++) {
    const rawX = pos.getX(i)
    const rawY = pos.getY(i)
    const rawZ = pos.getZ(i)
    const x = Math.abs(rawX) < 1e-7 ? 0 : rawX
    const y = Math.abs(rawY) < 1e-7 ? 0 : rawY
    const z = Math.abs(rawZ) < 1e-7 ? 0 : rawZ
    if (x !== rawX || y !== rawY || z !== rawZ) {
      pos.setXYZ(i, x, y, z)
    }

    const sx = x * invCell
    const sy = y * invCell
    const sz = z * invCell
    const cx = Math.floor(sx)
    const cy = Math.floor(sy)
    const cz = Math.floor(sz)
    const stepX = sx - cx < 0.5 ? -1 : 1
    const stepY = sy - cy < 0.5 ? -1 : 1
    const stepZ = sz - cz < 0.5 ? -1 : 1

    let matched = -1
    let matchedDistSq = Infinity
    outer: for (let ox = 0; ox <= 1; ox++) {
      const gx = cx + ox * stepX
      const hx = Math.imul(gx, 73856093)
      for (let oy = 0; oy <= 1; oy++) {
        const gy = cy + oy * stepY
        const hxy = hx ^ Math.imul(gy, 19349663)
        for (let oz = 0; oz <= 1; oz++) {
          const gz = cz + oz * stepZ
          const slot = (hxy ^ Math.imul(gz, 83492791)) & mask
          for (let cid = _wHead[slot]; cid !== -1; cid = _wNext[cid]) {
            const ddx = x - _wCX[cid]
            const ddy = y - _wCY[cid]
            const ddz = z - _wCZ[cid]
            const dSq = ddx * ddx + ddy * ddy + ddz * ddz
            if (dSq <= epsSq) {
              matched = cid
              matchedDistSq = dSq
              break outer
            }
          }
        }
      }
    }

    if (matched < 0) {
      matched = clusterCount++
      _wCX[matched] = x
      _wCY[matched] = y
      _wCZ[matched] = z
      _wSumNX[matched] = 0
      _wSumNY[matched] = 0
      _wSumNZ[matched] = 0
      const slot =
        (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask
      _wNext[matched] = _wHead[slot]
      _wHead[slot] = matched
    } else if (matchedDistSq <= 1e-10) {
      pos.setXYZ(i, _wCX[matched], _wCY[matched], _wCZ[matched])
    }

    _wVertCid[i] = matched
    _wSumNX[matched] += norm.getX(i)
    _wSumNY[matched] += norm.getY(i)
    _wSumNZ[matched] += norm.getZ(i)
  }

  for (let c = 0; c < clusterCount; c++) {
    const len = Math.hypot(_wSumNX[c], _wSumNY[c], _wSumNZ[c])
    if (len > 1e-8) {
      const inv = 1.0 / len
      _wSumNX[c] *= inv
      _wSumNY[c] *= inv
      _wSumNZ[c] *= inv
    } else {
      _wSumNX[c] = 0
      _wSumNY[c] = 1
      _wSumNZ[c] = 0
    }
  }

  for (let i = 0; i < n; i++) {
    const cid = _wVertCid[i]
    let nx = _wSumNX[cid]
    const ny = _wSumNY[cid]
    let nz = _wSumNZ[cid]

    if (enforceOutwardRadial) {
      const px = pos.getX(i)
      const pz = pos.getZ(i)
      const r = Math.hypot(px, pz)
      if (r > 1e-3) {
        const rDot = (nx * px + nz * pz) / r
        if (rDot < 0) {
          nx -= 2.0 * rDot * (px / r)
          nz -= 2.0 * rDot * (pz / r)
          const nLen = Math.hypot(nx, ny, nz) || 1
          norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
          continue
        }
      }
    }
    norm.setXYZ(i, nx, ny, nz)
  }

  norm.needsUpdate = true
  return geo
}

/**
 * Resamples sparse `[radius, y]` profile anchors (strictly ascending `y`) into a dense, kink-free
 * C2-interpolated `THREE.Vector2[]` lathe profile with smooth cosine dome end-caps.
 */
function sampleC2AxialLatheProfile(
  anchors: readonly [number, number][],
  axialSamples = 22,
  botCapHeight = 0,
  topCapHeight = 0,
): THREE.Vector2[] {
  const n = anchors.length
  const slopes = new Float64Array(n)
  const secants = new Float64Array(Math.max(1, n - 1))

  for (let i = 0; i < n - 1; i++) {
    const dy = Math.max(1e-6, anchors[i + 1][1] - anchors[i][1])
    secants[i] = (anchors[i + 1][0] - anchors[i][0]) / dy
  }
  slopes[0] = secants[0]
  slopes[n - 1] = secants[n - 2]
  for (let i = 1; i < n - 1; i++) {
    if (secants[i - 1] * secants[i] <= 0) {
      slopes[i] = 0
    } else {
      slopes[i] = (secants[i - 1] + secants[i]) * 0.5
    }
  }
  // Fritsch-Carlson monotonicity clamp so smooth interpolation never rings or dips negative
  for (let i = 0; i < n - 1; i++) {
    const d = secants[i]
    if (Math.abs(d) < 1e-8) {
      slopes[i] = 0
      slopes[i + 1] = 0
    } else {
      const a = slopes[i] / d
      const b = slopes[i + 1] / d
      const h = Math.hypot(a, b)
      if (h > 3.0) {
        const tau = 3.0 / h
        slopes[i] = tau * a * d
        slopes[i + 1] = tau * b * d
      }
    }
  }

  const pts: THREE.Vector2[] = []
  const r0 = anchors[0][0]
  const y0 = anchors[0][1]
  const rLast = anchors[n - 1][0]
  const yLast = anchors[n - 1][1]

  if (botCapHeight > 1e-6 && r0 > 1e-5) {
    const capSteps = 4
    for (let c = 0; c < capSteps; c++) {
      const u = c / capSteps
      const ang = u * Math.PI * 0.5
      pts.push(new THREE.Vector2(r0 * Math.sin(ang), y0 - botCapHeight * Math.cos(ang)))
    }
  }

  let segIdx = 0
  for (let s = 0; s <= axialSamples; s++) {
    const u = s / axialSamples
    const y = y0 + (yLast - y0) * u
    while (segIdx < n - 2 && y > anchors[segIdx + 1][1]) {
      segIdx++
    }
    const ya = anchors[segIdx][1]
    const yb = anchors[segIdx + 1][1]
    const h = Math.max(1e-6, yb - ya)
    const tLin = Math.max(0, Math.min(1, (y - ya) / h))
    // Blend cubic Hermite with quintic smoothstep for C2 curvature continuity
    const t2 = tLin * tLin
    const t3 = t2 * tLin
    const h00 = 2 * t3 - 3 * t2 + 1
    const h10 = t3 - 2 * t2 + tLin
    const h01 = -2 * t3 + 3 * t2
    const h11 = t3 - t2
    const rHermite =
      h00 * anchors[segIdx][0] +
      h10 * h * slopes[segIdx] +
      h01 * anchors[segIdx + 1][0] +
      h11 * h * slopes[segIdx + 1]
    const rQuintic =
      anchors[segIdx][0] + (anchors[segIdx + 1][0] - anchors[segIdx][0]) * quinticSmooth01(tLin)
    const r = Math.max(1e-5, rHermite * 0.72 + rQuintic * 0.28)
    pts.push(new THREE.Vector2(r, y))
  }

  if (topCapHeight > 1e-6 && rLast > 1e-5) {
    const capSteps = 4
    for (let c = 1; c <= capSteps; c++) {
      const u = c / capSteps
      const ang = u * Math.PI * 0.5
      pts.push(new THREE.Vector2(rLast * Math.cos(ang), yLast + topCapHeight * Math.sin(ang)))
    }
  }

  return pts
}

/**
 * Builds a closed, end-tapered, seam-welded `TubeGeometry` for organic eyebrows, gouache lips,
 * wisdom smile lines, and soft clavicle bridges (zero open hexagonal pipe ends!).
 */
function createTaperedSmoothTubeGeo(
  tracker: StudioResourceTracker,
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs: number,
  maxRadius: number,
  radialSegs: number,
  tipPower = 0.58,
): THREE.BufferGeometry {
  const tSegs = Math.max(6, Math.min(12, tubularSegs))
  const rSegs = Math.max(6, Math.min(9, radialSegs))
  const geo = new THREE.TubeGeometry(curve, tSegs, maxRadius, rSegs, false)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const ringStride = rSegs + 1
  const cPt = new THREE.Vector3()

  for (let ti = 0; ti <= tSegs; ti++) {
    const u = ti / tSegs
    curve.getPointAt(u, cPt)
    const taper =
      ti === 0 || ti === tSegs ? 0.0 : Math.pow(Math.max(0, Math.sin(u * Math.PI)), tipPower)
    const base = ti * ringStride
    for (let ri = 0; ri <= rSegs; ri++) {
      const idx = base + ri
      const vx = cPt.x + (pos.getX(idx) - cPt.x) * taper
      const vy = cPt.y + (pos.getY(idx) - cPt.y) * taper
      const vz = cPt.z + (pos.getZ(idx) - cPt.z) * taper
      pos.setXYZ(idx, vx, vy, vz)
    }
  }

  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

function createOrganicLimbLatheGeo(
  tracker: StudioResourceTracker,
  segLen: number,
  proximalR: number,
  bellyR: number,
  bellyT: number,
  distalR: number,
  scaleZ = 0.94,
  radialSegs = 12,
): THREE.BufferGeometry {
  // Proximal & distal joint domes sit at `0.98x` of the limb cross-section radius, tucked cleanly
  // inside the C2 limb taper so knee/elbow/hip/shoulder joints bend with zero robot ball bulges!
  const proxDomeR = proximalR * 0.985
  const distDomeR = distalR * 0.985
  const lowMidT = bellyT + (1.0 - bellyT) * 0.55
  const lowMidR =
    bellyR + (distalR - bellyR) * quinticSmooth01((lowMidT - bellyT) / Math.max(0.05, 1.0 - bellyT))
  const highMidT = bellyT * 0.45
  const highMidR =
    proximalR + (bellyR - proximalR) * quinticSmooth01(highMidT / Math.max(0.05, bellyT))

  const anchors: [number, number][] = [
    [distDomeR, -segLen],
    [lowMidR, -segLen * lowMidT],
    [bellyR, -segLen * bellyT],
    [highMidR, -segLen * highMidT],
    [proxDomeR, 0.0],
  ]
  const pts = sampleC2AxialLatheProfile(anchors, 10, distDomeR * 0.72, proxDomeR * 0.78)
  const geo = new THREE.LatheGeometry(pts, Math.max(8, Math.min(11, radialSegs)))
  geo.scale(1.0, 1.0, scaleZ)
  computeSeamlessSmoothNormals(geo, 2e-5, true)
  return trackStudioGeo(tracker, geo)
}

/**
 * Curved, C2-tapered Studio Ghibli finger or 3-finger mitten arc extending along `-Y` with a
 * subtle natural palmar flexion toward `+Z` and rounded fingertip pad.
 */
function createCurvedDigitGeo(
  tracker: StudioResourceTracker,
  segLen: number,
  proximalR: number,
  bellyR: number,
  distalR: number,
  palmarCurveZ: number,
  scaleZ = 0.9,
  radialSegs = 10,
): THREE.BufferGeometry {
  const proxDomeR = proximalR * 0.98
  const anchors: [number, number][] = [
    [distalR * 0.96, -segLen],
    [(bellyR + distalR) * 0.52, -segLen * 0.74],
    [bellyR, -segLen * 0.44],
    [proxDomeR, 0.0],
  ]
  const pts = sampleC2AxialLatheProfile(anchors, 7, distalR * 0.78, proxDomeR * 0.72)
  const geo = new THREE.LatheGeometry(pts, Math.min(8, radialSegs))
  geo.scale(1.0, 1.0, scaleZ)

  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i)
    const t = Math.max(0, Math.min(1, -py / Math.max(1e-4, segLen)))
    // Smooth quadratic palmar arc so digits curve gracefully around tool/instrument shafts
    const dz = palmarCurveZ * t * t
    pos.setZ(i, pos.getZ(i) + dz)
  }

  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

function createLumbarTorsoLatheGeo(
  tracker: StudioResourceTracker,
  lumbarLen: number,
  halfTorsoW: number,
  bodyBuild: GhibliBodyBuild,
): THREE.BufferGeometry {
  const waistMul =
    bodyBuild === 'slender'
      ? 0.72
      : bodyBuild === 'athletic'
        ? 0.77
        : bodyBuild === 'stocky'
          ? 0.93
          : 1.06
  const hipBridgeMul = bodyBuild === 'plump' ? 1.04 : bodyBuild === 'stocky' ? 0.96 : 0.84
  const depthScale =
    bodyBuild === 'plump' ? 0.86 : bodyBuild === 'stocky' ? 0.78 : bodyBuild === 'athletic' ? 0.71 : 0.66

  const anchors: [number, number][] = [
    [halfTorsoW * 0.76 * hipBridgeMul, -lumbarLen * 0.06],
    [halfTorsoW * 0.82 * hipBridgeMul, 0.0],
    [halfTorsoW * 0.78 * waistMul, lumbarLen * 0.46],
    [halfTorsoW * 0.83 * waistMul, lumbarLen * 0.96],
    [halfTorsoW * 0.72 * waistMul, lumbarLen * 1.08],
  ]
  const pts = sampleC2AxialLatheProfile(anchors, 14, lumbarLen * 0.1, lumbarLen * 0.1)
  const geo = new THREE.LatheGeometry(pts, 12)
  geo.scale(1.0, 1.0, depthScale)
  computeSeamlessSmoothNormals(geo, 2e-5, true)
  return trackStudioGeo(tracker, geo)
}

function createThoracicRibcageLatheGeo(
  tracker: StudioResourceTracker,
  thoracicLen: number,
  halfTorsoW: number,
  bodyBuild: GhibliBodyBuild,
): THREE.BufferGeometry {
  const lowerRibMul =
    bodyBuild === 'slender'
      ? 0.75
      : bodyBuild === 'athletic'
        ? 0.82
        : bodyBuild === 'stocky'
          ? 0.96
          : 1.05
  const chestMul =
    bodyBuild === 'athletic'
      ? 1.08
      : bodyBuild === 'stocky'
        ? 1.05
        : bodyBuild === 'plump'
          ? 1.03
          : 0.92
  const depthScale =
    bodyBuild === 'plump' ? 0.85 : bodyBuild === 'stocky' ? 0.79 : bodyBuild === 'athletic' ? 0.74 : 0.68

  const anchors: [number, number][] = [
    [halfTorsoW * 0.76 * lowerRibMul, -thoracicLen * 0.04],
    [halfTorsoW * 0.85 * lowerRibMul, thoracicLen * 0.08],
    [halfTorsoW * 0.95 * chestMul, thoracicLen * 0.48],
    [halfTorsoW * 0.97 * chestMul, thoracicLen * 0.74],
    [halfTorsoW * 0.66, thoracicLen * 0.93],
    [halfTorsoW * 0.38, thoracicLen * 1.0],
  ]
  const pts = sampleC2AxialLatheProfile(anchors, 14, thoracicLen * 0.08, thoracicLen * 0.045)
  const geo = new THREE.LatheGeometry(pts, 14)
  geo.scale(1.0, 1.0, depthScale)
  computeSeamlessSmoothNormals(geo, 2e-5, true)
  return trackStudioGeo(tracker, geo)
}

function createTaperedNeckLatheGeo(
  tracker: StudioResourceTracker,
  neckLen: number,
  headR: number,
  limbScale: number,
): THREE.BufferGeometry {
  const baseR = headR * 0.43 * Math.max(0.92, Math.min(1.1, limbScale))
  const midR = headR * 0.335 * Math.max(0.92, Math.min(1.08, limbScale))
  const topR = headR * 0.36 * Math.max(0.92, Math.min(1.08, limbScale))
  const totalH = neckLen + headR * 0.56

  const anchors: [number, number][] = [
    [baseR * 1.14, -neckLen * 0.1],
    [baseR, 0.0],
    [midR, totalH * 0.46],
    [topR, totalH * 0.86],
    [topR * 0.78, totalH * 0.95],
  ]
  const pts = sampleC2AxialLatheProfile(anchors, 12, neckLen * 0.12, totalH * 0.055)
  const geo = new THREE.LatheGeometry(pts, 12)
  geo.scale(1.0, 1.0, 0.92)
  computeSeamlessSmoothNormals(geo, 2e-5, true)
  return trackStudioGeo(tracker, geo)
}

/**
 * Split Studio Ghibli rearfoot/arch shoe geometry mounted inside `heelPivotL/R` (whose origin
 * sits at `(0, -ankleHeight, heelOffsetZ)` on the `y = 0.000m` ground plane).
 *  - Every plantar sole vertex in `[0, ballSpanZ]` sits at exact `localY = 0.000m`.
 *  - Smooth C2 sole-to-upper bevel eliminates boxy heel bricks while preserving `y = 0.000m` contact.
 */
function createSplitRearShoeGeo(
  tracker: StudioResourceTracker,
  ankleHeight: number,
  footHalfW: number,
  rearSpanZ: number, // negative: `shoeHeelZ - heelOffsetZ`
  ballSpanZ: number, // positive: `ballOffsetZ - heelOffsetZ`
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 12, 8)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const zMin = rearSpanZ
  const zMax = ballSpanZ * 1.06
  const midZ = (zMin + zMax) * 0.5
  const halfLen = (zMax - zMin) * 0.5

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)

    const tZ = (uz + 1.0) * 0.5 // 0 at back of heel, 1 at ball crease
    const widthMul = 0.84 + 0.18 * Math.sin(tZ * Math.PI * 0.78)
    // Gentle C2 plantar sole-edge rounding so lower hemisphere wraps smoothly without a hard brick corner
    const soleEdgeRound = uy < 0.0 ? 1.0 - 0.12 * quinticSmooth01(Math.min(1, -uy)) : 1.0
    const px = ux * footHalfW * widthMul * soleEdgeRound
    const pz = midZ + uz * halfLen

    // Subtle upward heel rocker bevel only behind `heelOffsetZ` (`pz < 0`)
    const heelBevel =
      pz < 0 ? Math.pow(Math.min(1, -pz / Math.max(0.001, -rearSpanZ)), 2) * ankleHeight * 0.12 : 0

    let py: number
    if (uy <= 0.0) {
      // Center of sole (`rPlanar < 0.78`) stays strictly at `heelBevel` (`0.000m` forward of heel);
      // outer 22% perimeter curves smoothly upward by a soft 1.5mm welt fillet
      const rPlanar = Math.hypot(ux, uz * 0.65)
      const perimeterLift =
        rPlanar > 0.78 ? quinticSmooth01((rPlanar - 0.78) / 0.22) * ankleHeight * 0.035 : 0
      py = heelBevel + perimeterLift * (1.0 - Math.min(1, -uy * 0.85))
    } else {
      const collarProfile = 1.04 - 0.34 * quinticSmooth01(tZ)
      py = heelBevel + Math.pow(uy, 0.92) * ankleHeight * collarProfile
    }
    pos.setXYZ(i, px, Math.max(0.0, py), pz)
  }
  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

/**
 * Split Studio Ghibli forefoot/toe shoe geometry mounted inside `ballToePivotL/R` (whose origin
 * sits at `(0, 0, ballOffsetZ - heelOffsetZ)` on the `y = 0.000m` ground plane).
 *  - Every plantar sole vertex sits at exact `localY = 0.000m`.
 *  - Supports upturned embroidered Tày/Dao cloth slipper prow (`hài thêu`, `ref_01.jpg`).
 */
function createSplitForeToeShoeGeo(
  tracker: StudioResourceTracker,
  ankleHeight: number,
  footHalfW: number,
  toeSpanZ: number, // positive: `shoeToeZ - ballOffsetZ`
  upturnedSlipper: boolean,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 12, 8)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const zMin = -toeSpanZ * 0.22 // smooth internal hinge overlap into arch
  const zMax = toeSpanZ
  const midZ = (zMin + zMax) * 0.5
  const halfLen = (zMax - zMin) * 0.5

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)

    const tZ = (uz + 1.0) * 0.5 // 0 at ball hinge, 1 at toe tip
    const taper = upturnedSlipper
      ? 1.02 - 0.42 * Math.pow(tZ, 1.65)
      : 1.02 - 0.22 * Math.pow(tZ, 1.8)
    const soleEdgeRound = uy < 0.0 ? 1.0 - 0.12 * quinticSmooth01(Math.min(1, -uy)) : 1.0
    const px = ux * footHalfW * Math.max(0.32, taper) * soleEdgeRound
    const pz = midZ + uz * halfLen

    // Slight C2 toe-spring bevel at the very front 22% so toe-off rolls smoothly
    const toeSpring =
      tZ > 0.78
        ? Math.pow(quinticSmooth01((tZ - 0.78) / 0.22), 1.5) *
          ankleHeight *
          (upturnedSlipper ? 0.38 : 0.08)
        : 0

    let py: number
    if (uy <= 0.0) {
      py = toeSpring
    } else {
      const vampHeight = ankleHeight * (0.68 - 0.28 * quinticSmooth01(tZ))
      py = toeSpring + Math.pow(uy, 0.92) * vampHeight
      if (upturnedSlipper && tZ > 0.72) {
        const curl = quinticSmooth01((tZ - 0.72) / 0.28)
        py += curl * curl * ankleHeight * 0.26
      }
    }
    pos.setXYZ(i, px, Math.max(0.0, py), pz)
  }
  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

/**
 * Vertex-sculpted Studio Ghibli cranium & face (`36 x 28` segments) with C2-continuous orbital
 * socket concavity, soft zygomatic cheek fullness, gentle heart-shaped jawline/chin contour,
 * seam-welded normals, and Kazuo Oga gouache spherical normal softening.
 */
function createStudioGhibliHeadGeo(
  tracker: StudioResourceTracker,
  headR: number,
  ageCharacter: GhibliAgeCharacter,
  bodyBuild: GhibliBodyBuild,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(headR, 16, 12)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const isChild = ageCharacter === 'child'
  const isPlump = bodyBuild === 'plump'
  const cheekStrength = (isChild ? 0.095 : 0.058) + (isPlump ? 0.045 : 0.0)
  const eyeCenterAbsX = isChild ? 0.375 : 0.365

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    let y = pos.getY(i)
    let z = pos.getZ(i)
    const nx = x / headR
    const ny = y / headR
    const nz = z / headR

    // Smooth C2 Miyazaki zygomatic cheek apples (`ny` around `-0.08..-0.36`)
    if (ny < 0.12 && ny > -0.6) {
      const uCheek = 1.0 - Math.min(1, Math.abs(ny + 0.24) / 0.36)
      const cheekEnv = quinticSmooth01(uCheek)
      const frontWeight = nz > -0.2 ? quinticSmooth01(Math.min(1, (nz + 0.2) / 0.85)) : 0
      x *= 1.0 + cheekStrength * cheekEnv * (0.45 + 0.55 * frontWeight)
      z += headR * cheekStrength * 0.22 * cheekEnv * frontWeight * Math.min(1, Math.abs(nx) * 1.4)
    }

    // Smooth C2 Studio Ghibli heart/inverted-egg lower jaw & chin curve (zero slope kinks)
    if (ny < -0.12) {
      const tJaw = quinticSmooth01(Math.min(1, (-0.12 - ny) / 0.88))
      const jawTaperX = 1.0 - (isChild ? 0.23 : isPlump ? 0.21 : 0.32) * Math.pow(tJaw, 1.15)
      x *= jawTaperX
      const antBlend = quinticSmooth01((nz + 1.0) * 0.5)
      const zScaleAnt = 1.0 - 0.115 * Math.pow(tJaw, 1.55)
      const zScalePost = 1.0 - 0.155 * Math.pow(tJaw, 1.25)
      z *= zScalePost + (zScaleAnt - zScalePost) * antBlend

      // Softly blended Miyazaki chin cushion at lower anterior mandible
      if (nz > 0.15 && ny < -0.48) {
        const chinY = Math.sin(quinticSmooth01(Math.min(1, (-0.48 - ny) / 0.48)) * Math.PI)
        const chinX = quinticSmooth01(Math.max(0, 1.0 - Math.abs(nx) / 0.48))
        const chinZ = quinticSmooth01(Math.min(1, (nz - 0.15) / 0.55))
        z += headR * 0.024 * chinY * chinX * chinZ
      }
    }

    // Subtle C2 orbital eye-socket nestling aligned with wide-set Miyazaki eyes
    if (nz > 0.45 && Math.abs(ny - 0.065) < 0.22) {
      const eyeDistL = Math.hypot(nx + eyeCenterAbsX, (ny - 0.065) * 1.15)
      const eyeDistR = Math.hypot(nx - eyeCenterAbsX, (ny - 0.065) * 1.15)
      const minEyeDist = Math.min(eyeDistL, eyeDistR)
      if (minEyeDist < 0.22) {
        const socketCup = quinticSmooth01(1.0 - minEyeDist / 0.22)
        const zGate = quinticSmooth01(Math.min(1, (nz - 0.45) / 0.3))
        z -= headR * 0.01 * socketCup * zGate
      }
    }

    // Smooth C2 forward brow fullness
    if (nz > 0.2 && ny > 0.16 && ny < 0.48) {
      const browEnv = quinticSmooth01(1.0 - Math.min(1, Math.abs(ny - 0.32) / 0.16))
      const browZ = quinticSmooth01(Math.min(1, (nz - 0.2) / 0.45))
      z += headR * 0.015 * browEnv * browZ
    }

    y *= isChild ? 1.0 : 1.03
    z *= 0.96
    pos.setXYZ(i, x, y, z)
  }

  // First weld UV seam & pole normals, then blend with smooth cranial gouache normal field
  computeSeamlessSmoothNormals(geo)
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const rx = pos.getX(i)
    const ry = pos.getY(i) - headR * 0.04
    const rz = pos.getZ(i) + headR * 0.05
    const rLen = Math.hypot(rx, ry, rz) || 1
    const nx = norm.getX(i) * 0.42 + (rx / rLen) * 0.58
    const ny = norm.getY(i) * 0.42 + (ry / rLen) * 0.58
    const nz = norm.getZ(i) * 0.42 + (rz / rLen) * 0.58
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return trackStudioGeo(tracker, geo)
}

function createSculptedEarGeo(
  tracker: StudioResourceTracker,
  headR: number,
  sideSign: -1 | 1,
): THREE.BufferGeometry {
  const earR = headR * 0.21
  const geo = new THREE.SphereGeometry(earR, 10, 8)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    const y = pos.getY(i)
    let z = pos.getZ(i)
    const nx = x / earR
    const ny = y / earR
    const nz = z / earR

    // Smooth C2 lower earlobe taper + curved outer helix rim & gentle concha hollow
    const lobeTaper =
      ny < -0.15
        ? 1.0 - 0.2 * quinticSmooth01(Math.min(1, (-0.15 - ny) / 0.85))
        : 1.0 + 0.07 * quinticSmooth01(Math.min(1, (ny + 0.15) / 1.15))
    x *= 0.52 * lobeTaper
    z *= 0.74 * lobeTaper

    if (nz > 0) {
      const radialRim = Math.min(1, Math.hypot(nx, ny * 0.85))
      const conchaCup = quinticSmooth01(Math.max(0, 1.0 - radialRim / 0.78))
      const helixRoll = radialRim > 0.68 ? quinticSmooth01((radialRim - 0.68) / 0.32) : 0
      if (sideSign * nx > -0.2) {
        z -= headR * 0.024 * conchaCup
      }
      z += headR * 0.008 * helixRoll
    }
    pos.setXYZ(i, x, y * 1.04, z)
  }
  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

function createSculptedNoseBridgeGeo(
  tracker: StudioResourceTracker,
  headR: number,
  profile: GhibliNoseProfile,
): THREE.BufferGeometry {
  // Smoothly feathered Miyazaki nose bridge & tip (`28 x 22` segments) with cranial normal transfer
  // so the nasal root and alar base melt seamlessly into the surrounding face without polygon edges!
  const baseR = headR * 0.068
  const geo = new THREE.SphereGeometry(baseR, 10, 8)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const widthMul = profile === 'broad_warm' ? 1.08 : profile === 'button' ? 0.92 : 0.86
  const lenMul = profile === 'straight_bridge' ? 1.32 : profile === 'broad_warm' ? 1.18 : 0.98
  const projMul = profile === 'button' ? 0.96 : 1.12

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    let y = pos.getY(i)
    let z = pos.getZ(i)
    const ny = y / baseR // +1 bridge root -> -1 tip/base

    const uBridge = quinticSmooth01((1.0 - ny) * 0.5) // 0 at root, 1 at base
    const bridgeTaper = 0.38 + 0.48 * Math.sin(Math.min(1, uBridge * 1.12) * Math.PI * 0.65)
    x *= widthMul * bridgeTaper
    y *= lenMul
    if (z > 0) {
      const tipDist = Math.min(1, Math.abs(ny + 0.24) / 1.24)
      const tipEnv = 0.22 + 0.78 * quinticSmooth01(1.0 - tipDist)
      z *= projMul * (0.42 + 0.86 * tipEnv)
      // Smooth bell-curve midline highlight (no sharp |x| V-ridge!)
      const xNorm = x / (baseR * 0.62)
      const ridgeBell = Math.exp(-xNorm * xNorm * 2.2)
      z += baseR * 0.14 * ridgeBell * tipEnv
      if (profile === 'button' && ny < -0.08) {
        y += headR * 0.015 * quinticSmooth01(Math.min(1, (-0.08 - ny) / 0.92))
      }
    } else {
      z *= 0.34
    }
    pos.setXYZ(i, x, y, z)
  }

  computeSeamlessSmoothNormals(geo)
  // Softly blend nasal normals toward the underlying anterior face normal (`+Z` cranial arc)
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i) - headR * 0.042
    const pz = pos.getZ(i) + headR * 0.946
    const cLen = Math.hypot(px, py, pz) || 1
    const nx = norm.getX(i) * 0.56 + (px / cLen) * 0.44
    const ny = norm.getY(i) * 0.56 + (py / cLen) * 0.44
    const nz = norm.getZ(i) * 0.56 + (pz / cLen) * 0.44
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return trackStudioGeo(tracker, geo)
}

function createConcaveScleraGeo(
  tracker: StudioResourceTracker,
  radius: number,
  scaleX: number,
  scaleY: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 10, 8)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * scaleX
    const y = pos.getY(i) * scaleY
    let z = pos.getZ(i) * 0.42
    // Subtle corneal cup on the anterior hemisphere so colored iris disc sits cleanly recessed
    if (z > 0) {
      const rNorm = Math.min(1, Math.hypot(x / (radius * scaleX), y / (radius * scaleY)))
      z *= 0.84 + 0.16 * rNorm * rNorm
    }
    pos.setXYZ(i, x, y, z)
  }
  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

function createSculptedPalmGeo(
  tracker: StudioResourceTracker,
  H: number,
  limbScale: number,
): THREE.BufferGeometry {
  const r = 0.0235 * H * limbScale
  const geo = new THREE.SphereGeometry(r, 12, 8)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const rawX = pos.getX(i)
    const rawY = pos.getY(i)
    const rawZ = pos.getZ(i)
    const ny = rawY / r // +1 at wrist dome, -1 at MCP knuckle arch

    // Smooth C2 taper from wrist cross-section (`0.97x` forearm match) to broader MCP knuckle arch
    const mcpSpread = 0.88 + 0.2 * quinticSmooth01(Math.min(1, (1.0 - ny) * 0.55))
    const x = rawX * mcpSpread
    const y = rawY * 1.12 - 0.0145 * H * limbScale
    let z = rawZ * (0.56 + 0.12 * quinticSmooth01(Math.max(0, ny)))

    // Soft palmar hollow on anterior face + gentle dorsal hand arch
    if (z > 0) {
      const hollow = quinticSmooth01(Math.max(0, 1.0 - Math.abs(ny) / 0.72))
      z -= 0.0022 * H * limbScale * hollow
    }
    pos.setXYZ(i, x, y, z)
  }
  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

// ============================================================================
// 3. Expressive 3D Facial Rig Builder
// ============================================================================

interface FacialRigBuildOutput {
  eyeGroupL: THREE.Group
  eyeGroupR: THREE.Group
  pupilL: THREE.Group
  pupilR: THREE.Group
  eyelidL: THREE.Group
  eyelidR: THREE.Group
  eyebrowL: THREE.Group
  eyebrowR: THREE.Group
  jawGroup: THREE.Group
}

function buildExpressiveGhibliHeadAndFace(
  tracker: StudioResourceTracker,
  headPivot: THREE.Group,
  props: SolvedAnatomicalProportions,
  spec: GhibliCharacterSpec,
  skinMat: THREE.MeshStandardMaterial,
  shadedSkinMat: THREE.MeshStandardMaterial,
  hairMat: THREE.MeshStandardMaterial,
): FacialRigBuildOutput {
  const { headR, ageCharacter } = props
  const bodyBuild = spec.bodyBuild
  const face = spec.face

  // 1. Cranium & soft Ghibli cheeks
  const headMesh = new THREE.Mesh(
    createStudioGhibliHeadGeo(tracker, headR, ageCharacter, bodyBuild),
    skinMat,
  )
  headMesh.name = 'sculptedHeadMesh'
  headMesh.castShadow = true
  headPivot.add(headMesh)

  // 2. Sculpted Ghibli ears + warm inner concha shadow hollow
  const conchaGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(new THREE.SphereGeometry(headR * 0.105, 8, 6)),
  )
  for (const s of [-1, 1] as const) {
    const earGroup = new THREE.Group()
    earGroup.name = s < 0 ? 'earGroupL' : 'earGroupR'
    earGroup.position.set(s * headR * 0.94, -headR * 0.04, -headR * 0.05)
    earGroup.rotation.y = -s * 0.16
    earGroup.rotation.z = -s * 0.06

    const earShell = new THREE.Mesh(createSculptedEarGeo(tracker, headR, s), skinMat)
    earShell.castShadow = true
    earGroup.add(earShell)

    const concha = new THREE.Mesh(conchaGeo, shadedSkinMat)
    concha.scale.set(0.38, 0.92, 0.62)
    concha.position.set(s * headR * 0.042, headR * 0.01, headR * 0.032)
    earGroup.add(concha)

    headPivot.add(earGroup)
  }

  // 3. Subtle Miyazaki nose bridge / button wedge + delicate under-tip cel shadow
  const noseProfile: GhibliNoseProfile =
    face.noseProfile ?? (ageCharacter === 'child' ? 'button' : 'straight_bridge')
  const noseGroup = new THREE.Group()
  noseGroup.name = 'sculptedNoseGroup'
  noseGroup.position.set(0, -headR * 0.042, headR * 0.946)
  const noseBridge = new THREE.Mesh(
    createSculptedNoseBridgeGeo(tracker, headR, noseProfile),
    skinMat,
  )
  noseGroup.add(noseBridge)

  const noseUnderShadow = new THREE.Mesh(
    trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.SphereGeometry(headR * 0.036, 8, 6)),
    ),
    shadedSkinMat,
  )
  noseUnderShadow.scale.set(
    noseProfile === 'broad_warm' ? 1.25 : 0.95,
    0.34,
    0.72,
  )
  noseUnderShadow.position.set(0, -headR * 0.048, headR * 0.018)
  noseGroup.add(noseUnderShadow)
  headPivot.add(noseGroup)

  // 4. Layered Wide-Set 3D Eyes (`eyeGroupL/R`, `pupilL/R`, `eyelidL/R`, `eyebrowL/R`)
  const eyeShape: GhibliEyeShape =
    face.eyeShape ??
    (ageCharacter === 'child'
      ? 'bright_child'
      : ageCharacter === 'elder'
        ? 'wise_narrow'
        : 'round_warm')

  const eyeScaleX =
    eyeShape === 'almond_gentle' ? 1.07 : eyeShape === 'wise_narrow' ? 1.05 : 0.98
  const eyeScaleY =
    eyeShape === 'bright_child'
      ? 1.16
      : eyeShape === 'round_warm'
        ? 1.06
        : eyeShape === 'almond_gentle'
          ? 0.94
          : 0.8
  const canthusTilt =
    eyeShape === 'almond_gentle' ? 0.07 : eyeShape === 'wise_narrow' ? -0.05 : 0.02

  const scleraMat = makeStudioGouacheMat(tracker, '#f8f4eb', 0.8)
  const irisMat = makeStudioGouacheMat(tracker, face.irisColor, 0.78)
  const pupilMat = makeStudioGouacheMat(tracker, '#1b1517', 0.78)
  const lashMat = makeStudioRoleGouacheMat(tracker, '#1a1212', 0.86, {
    materialRole: 'hair',
  })
  const catchMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.cumulusIvory, 0.76, {
    emissive: KAZUO_OGA_PALETTE.cumulusIvory,
    emissiveIntensity: 0.18,
  })
  const blushMat = makeStudioRoleGouacheMat(tracker, face.blushColor, 0.9, {
    materialRole: 'skin',
  })

  // +18% Miyazaki expressive eye enlargement with crisp upper lash framing
  const eyeBoost = 1.18
  const scleraR = headR * 0.126 * eyeBoost
  const scleraGeo = createConcaveScleraGeo(tracker, scleraR, eyeScaleX, eyeScaleY)
  const irisGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(new THREE.SphereGeometry(headR * 0.088 * eyeBoost, 10, 8)),
  )
  const pupilGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(new THREE.SphereGeometry(headR * 0.045 * eyeBoost, 8, 6)),
  )
  const catchPrimaryGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(new THREE.SphereGeometry(headR * 0.03 * eyeBoost, 6, 5)),
  )
  const catchSecondaryGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(new THREE.SphereGeometry(headR * 0.016 * eyeBoost, 6, 5)),
  )
  const eyelidCapGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(
      new THREE.SphereGeometry(headR * 0.144 * eyeBoost, 10, 8, 0, Math.PI, 0, Math.PI * 0.62),
    ),
  )
  const lashArcGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(
      new THREE.TorusGeometry(scleraR * 0.99, headR * 0.023, 7, 14, Math.PI * 0.94),
    ),
  )
  const cheekBlushGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(new THREE.SphereGeometry(headR * 0.115, 10, 8)),
  )

  const browArch: GhibliBrowArch =
    face.browArch ??
    (face.expression === 'focused'
      ? 'determined'
      : ageCharacter === 'elder'
        ? 'kind_droop'
        : 'soft_arch')

  let eyeGroupL!: THREE.Group
  let eyeGroupR!: THREE.Group
  let pupilL!: THREE.Group
  let pupilR!: THREE.Group
  let eyelidL!: THREE.Group
  let eyelidR!: THREE.Group
  let eyebrowL!: THREE.Group
  let eyebrowR!: THREE.Group

  const eyeCenterAbsX = ageCharacter === 'child' ? 0.395 : 0.382

  for (const s of [-1, 1] as const) {
    const ex = s * headR * eyeCenterAbsX
    const ey = headR * 0.068
    const ez = headR * 0.884

    const eyeGroup = new THREE.Group()
    eyeGroup.name = s < 0 ? 'eyeGroupL' : 'eyeGroupR'
    eyeGroup.position.set(ex, ey, ez)
    eyeGroup.rotation.y = s * 0.22
    eyeGroup.rotation.z = s * canthusTilt
    headPivot.add(eyeGroup)

    const scleraMesh = new THREE.Mesh(scleraGeo, scleraMat)
    eyeGroup.add(scleraMesh)

    const upperLash = new THREE.Mesh(lashArcGeo, lashMat)
    upperLash.scale.set(eyeScaleX * 1.03, eyeScaleY * 1.02, 0.78)
    upperLash.rotation.z = Math.PI * 0.03
    upperLash.position.set(0, headR * 0.015, scleraR * 0.39)
    eyeGroup.add(upperLash)

    // Saccade-ready iris + pupil + twin Miyazaki catchlight group (with micro outward focus so gaze is never cross-eyed)
    const pupilGroup = new THREE.Group()
    pupilGroup.name = s < 0 ? 'pupilL' : 'pupilR'
    pupilGroup.position.set(0, 0, scleraR * 0.36)
    eyeGroup.add(pupilGroup)

    const gazeOutX = s * headR * 0.008
    const irisMesh = new THREE.Mesh(irisGeo, irisMat)
    irisMesh.scale.set(0.94 * eyeScaleX, 1.06 * eyeScaleY, 0.34)
    irisMesh.position.x = gazeOutX
    pupilGroup.add(irisMesh)

    const pupilCore = new THREE.Mesh(pupilGeo, pupilMat)
    pupilCore.scale.set(0.92, 1.04 * eyeScaleY, 0.32)
    pupilCore.position.set(gazeOutX, 0, headR * 0.018)
    pupilGroup.add(pupilCore)

    const catchMain = new THREE.Mesh(catchPrimaryGeo, catchMat)
    catchMain.scale.set(1.0, 1.0, 0.48)
    catchMain.position.set(
      gazeOutX + headR * 0.033,
      headR * 0.035 * eyeScaleY,
      headR * 0.03,
    )
    pupilGroup.add(catchMain)

    const catchSub = new THREE.Mesh(catchSecondaryGeo, catchMat)
    catchSub.scale.set(1.0, 1.0, 0.48)
    catchSub.position.set(
      gazeOutX - headR * 0.027,
      -headR * 0.031 * eyeScaleY,
      headR * 0.029,
    )
    pupilGroup.add(catchSub)

    // Crescent upper eyelid (`eyelidL` / `eyelidR`) tucked cleanly above iris & catchlights when open
    const lidPivot = new THREE.Group()
    lidPivot.name = s < 0 ? 'eyelidL' : 'eyelidR'
    lidPivot.position.set(0, headR * 0.118 * eyeBoost * eyeScaleY, -headR * 0.016)
    const lidMesh = new THREE.Mesh(eyelidCapGeo, skinMat)
    lidMesh.scale.set(eyeScaleX * 1.04, eyeScaleY, 0.86)
    lidMesh.position.y = -headR * 0.078 * eyeBoost * eyeScaleY
    lidPivot.add(lidMesh)
    lidPivot.scale.set(1.0, 0.18, 1.0)
    eyeGroup.add(lidPivot)

    // Sculpted 3D curved eyebrow arc (`eyebrowL` / `eyebrowR`) aligned over wide-set eyes
    const browPivot = new THREE.Group()
    browPivot.name = s < 0 ? 'eyebrowL' : 'eyebrowR'
    const browBaseY = ey + headR * (0.212 * eyeScaleY + 0.044)
    browPivot.position.set(ex, browBaseY, ez + headR * 0.032)

    const innerY = browArch === 'determined' ? -headR * 0.026 : browArch === 'kind_droop' ? headR * 0.016 : -headR * 0.006
    const peakY = browArch === 'determined' ? headR * 0.016 : headR * 0.028
    const outerY = browArch === 'kind_droop' ? -headR * 0.032 : browArch === 'determined' ? headR * 0.02 : -headR * 0.012
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-s * headR * 0.105, innerY, headR * 0.014),
      new THREE.Vector3(0, peakY, headR * 0.024),
      new THREE.Vector3(s * headR * 0.125, outerY, -headR * 0.014),
    ])
    const browMesh = new THREE.Mesh(
      createTaperedSmoothTubeGeo(tracker, browCurve, 18, headR * 0.02, 14, 0.55),
      hairMat,
    )
    browMesh.scale.set(1.0, 0.78, 0.68)
    browPivot.add(browMesh)
    headPivot.add(browPivot)

    // Warm rosy gouache oval on the outer zygomatic cheek apples below outer eye corner
    const cheek = new THREE.Mesh(cheekBlushGeo, blushMat)
    cheek.scale.set(1.18, 0.58, 0.22)
    cheek.rotation.y = s * 0.46
    cheek.rotation.z = -s * 0.07
    cheek.position.set(s * headR * 0.485, -headR * 0.125, headR * 0.862)
    headPivot.add(cheek)

    // Warm Miyazaki elder wisdom lines (gentle nasolabial smile crease)
    if (ageCharacter === 'elder') {
      const smileLineCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.13, -headR * 0.1, headR * 0.94),
        new THREE.Vector3(s * headR * 0.22, -headR * 0.21, headR * 0.92),
        new THREE.Vector3(s * headR * 0.2, -headR * 0.32, headR * 0.892),
      ])
      const smileCrease = new THREE.Mesh(
        createTaperedSmoothTubeGeo(tracker, smileLineCurve, 14, headR * 0.008, 12, 0.6),
        shadedSkinMat,
      )
      headPivot.add(smileCrease)
    }

    if (s < 0) {
      eyeGroupL = eyeGroup
      pupilL = pupilGroup
      eyelidL = lidPivot
      eyebrowL = browPivot
    } else {
      eyeGroupR = eyeGroup
      pupilR = pupilGroup
      eyelidR = lidPivot
      eyebrowR = browPivot
    }
  }

  // 5. Upper & Lower Gouache Lips + Articulated `jawGroup`
  const lipColor = shiftColorHsl(face.skinTone, -0.022, 0.12, -0.14)
  const upperLipMat = makeStudioRoleGouacheMat(tracker, lipColor, 0.85, { materialRole: 'skin' })
  const lowerLipMat = makeStudioRoleGouacheMat(
    tracker,
    shiftColorHsl(face.skinTone, -0.018, 0.1, -0.1),
    0.84,
    { materialRole: 'skin' },
  )
  const oralShadowMat = makeStudioGouacheMat(tracker, '#5c2f2b', 0.9)

  const expr: GhibliFacialExpression = face.expression
  const smileLift =
    expr === 'cheerful' ? 0.036 : expr === 'warm_smile' ? 0.024 : expr === 'serene' ? 0.01 : -0.008
  const mouthHalfW = headR * (expr === 'cheerful' ? 0.16 : expr === 'focused' ? 0.12 : 0.14)
  const mouthY = -headR * 0.255
  const mouthZ = headR * 0.93

  const upperLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-mouthHalfW, mouthY + smileLift * headR, mouthZ - headR * 0.014),
    new THREE.Vector3(-mouthHalfW * 0.38, mouthY + headR * 0.009, mouthZ + headR * 0.005),
    new THREE.Vector3(0, mouthY + headR * 0.003, mouthZ + headR * 0.009),
    new THREE.Vector3(mouthHalfW * 0.38, mouthY + headR * 0.009, mouthZ + headR * 0.005),
    new THREE.Vector3(mouthHalfW, mouthY + smileLift * headR, mouthZ - headR * 0.014),
  ])
  const upperLip = new THREE.Mesh(
    createTaperedSmoothTubeGeo(tracker, upperLipCurve, 20, headR * 0.012, 14, 0.55),
    upperLipMat,
  )
  headPivot.add(upperLip)

  // Recessed oral cavity shadow tucked deeply behind the closed lip seam (only revealed when `jawGroup` opens)
  const oralCavity = new THREE.Mesh(
    trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.SphereGeometry(mouthHalfW * 0.62, 10, 8)),
    ),
    oralShadowMat,
  )
  oralCavity.scale.set(0.92, 0.42, 0.16)
  oralCavity.position.set(0, mouthY - headR * 0.012, mouthZ - headR * 0.048)
  headPivot.add(oralCavity)

  // Articulated `jawGroup` (hinged at temporomandibular pivot so `+X` rotation opens jaw naturally)
  const jawPivotY = -headR * 0.21
  const jawPivotZ = headR * 0.44
  const jawGroup = new THREE.Group()
  jawGroup.name = 'jawGroup'
  jawGroup.position.set(0, jawPivotY, jawPivotZ)
  headPivot.add(jawGroup)

  const dzLip = mouthZ - jawPivotZ
  const dyLip = mouthY - headR * 0.018 - jawPivotY
  const lowerLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-mouthHalfW * 0.86, dyLip + smileLift * headR * 0.85, dzLip - headR * 0.014),
    new THREE.Vector3(0, dyLip - headR * 0.007, dzLip + headR * 0.006),
    new THREE.Vector3(mouthHalfW * 0.86, dyLip + smileLift * headR * 0.85, dzLip - headR * 0.014),
  ])
  const lowerLip = new THREE.Mesh(
    createTaperedSmoothTubeGeo(tracker, lowerLipCurve, 16, headR * 0.013, 14, 0.55),
    lowerLipMat,
  )
  jawGroup.add(lowerLip)

  return {
    eyeGroupL,
    eyeGroupR,
    pupilL,
    pupilR,
    eyelidL,
    eyelidR,
    eyebrowL,
    eyebrowR,
    jawGroup,
  }
}

// ============================================================================
// 4. Articulated Hand Grip Pose Helper (`gripModeL` / `gripModeR`)
// ============================================================================

function applySingleHandGripPose(
  sideSign: -1 | 1,
  thumbPivot: THREE.Group,
  fingersPivot: THREE.Group,
  mode: HandGripMode,
): void {
  // Note: fingers extend along `-Y` with palmar face toward `+Z`, so `rotation.x < 0` curls fingers inward!
  // `rotation.z = sideSign * adduct` brings thumb across the palm for both Left (-1) and Right (+1).
  switch (mode) {
    case 'cylindrical_grip':
      fingersPivot.rotation.set(-1.18, 0, 0)
      thumbPivot.rotation.set(-0.62, sideSign * 0.28, sideSign * 0.52)
      break
    case 'pinch_delicate':
      fingersPivot.rotation.set(-0.72, 0, sideSign * 0.08)
      thumbPivot.rotation.set(-0.54, sideSign * 0.22, sideSign * 0.46)
      break
    case 'tray_palm_up':
      fingersPivot.rotation.set(-0.18, 0, 0)
      thumbPivot.rotation.set(-0.14, 0, sideSign * 0.16)
      break
    case 'flute_fingered':
      fingersPivot.rotation.set(-0.56, 0, 0)
      thumbPivot.rotation.set(-0.38, sideSign * 0.18, sideSign * 0.34)
      break
    case 'lute_neck_pluck':
      fingersPivot.rotation.set(-0.82, 0, sideSign * 0.06)
      thumbPivot.rotation.set(-0.44, sideSign * 0.2, sideSign * 0.38)
      break
    case 'relaxed_open':
    default:
      fingersPivot.rotation.set(-0.28, 0, 0)
      thumbPivot.rotation.set(-0.18, sideSign * 0.08, sideSign * 0.22)
      break
  }
}

export function applyInitialHandGripPose(
  rig: StudioCharacterRig,
  gripModeL: HandGripMode,
  gripModeR: HandGripMode,
): void {
  applySingleHandGripPose(-1, rig.thumbPivotL, rig.fingersPivotL, gripModeL)
  applySingleHandGripPose(1, rig.thumbPivotR, rig.fingersPivotR, gripModeR)
}

// ============================================================================
// 5. Master Character Studio Assembler (`assembleCharacterInStudio`)
// ============================================================================

export function assembleCharacterInStudio(
  spec: GhibliCharacterSpec,
  options?: GhibliCharacterBuildOptions,
): StudioCharacterRig {
  const tracker = createStudioTracker(options?.sharedUniforms)
  const dioramaScale = options?.dioramaScale ?? DEFAULT_GHIBLI_DIORAMA_SCALE
  const seed = options?.seed ?? 17
  const seatedPose = Boolean(options?.seatedPose)

  // Normalize `wearSilverEarrings` option onto a non-mutating spec view if caller omitted `face.earrings`
  const effectiveSpec: GhibliCharacterSpec =
    options?.wearSilverEarrings !== undefined && spec.face.earrings === undefined
      ? {
          ...spec,
          face: {
            ...spec.face,
            earrings: options.wearSilverEarrings ? 'silver_hoop' : 'none',
          },
        }
      : spec

  const p = solveAnatomicalProportions(effectiveSpec)
  const {
    ageCharacter,
    H,
    headR,
    legLen,
    ankleHeight,
    thighLen,
    shinLen,
    lumbarLen,
    thoracicLen,
    torsoH,
    neckLen,
    upperArmLen,
    forearmLen,
    halfTorsoW,
    clavicleHalfX,
    shoulderSpanHalfX,
    hipHalfX,
    limbScale,
    footHalfW,
    shoeHeelZ,
    heelOffsetZ,
    ballOffsetZ,
    shoeToeZ,
    restThoracicKyphosisRad,
  } = p

  const root = new THREE.Group()
  root.name = options?.id ? `ghibli_studio_char_${options.id}` : 'ghibli_studio_char_rig'

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'bodyGroup'
  bodyGroup.scale.setScalar(dioramaScale)
  root.add(bodyGroup)

  // Core Kazuo Oga gouache base materials with Ghibli character shader roles
  const skinMat = makeStudioRoleGouacheMat(tracker, effectiveSpec.face.skinTone, 0.82, {
    name: 'studioSkinMat',
    materialRole: 'skin',
  })
  const shadedSkinMat = makeStudioRoleGouacheMat(
    tracker,
    shiftColorHsl(effectiveSpec.face.skinTone, -0.014, 0.08, -0.12),
    0.86,
    { name: 'studioShadedSkinMat', materialRole: 'skin' },
  )
  const hairMat = makeStudioRoleGouacheMat(tracker, effectiveSpec.hairColor, 0.88, {
    name: 'studioHairMat',
    materialRole: 'hair',
  })
  const baseTopMat = makeStudioRoleGouacheMat(tracker, effectiveSpec.attire.primaryColor, 0.85, {
    name: 'studioBaseTopMat',
    materialRole: 'cloth',
  })
  const baseTrouserMat = makeStudioRoleGouacheMat(
    tracker,
    effectiveSpec.attire.trouserColor,
    0.86,
    {
      name: 'studioBaseTrouserMat',
      materialRole: 'cloth',
    },
  )
  const baseShoeMat = makeStudioGouacheMat(tracker, effectiveSpec.attire.shoeColor, 0.84, {
    name: 'studioBaseShoeMat',
  })

  // --------------------------------------------------------------------------
  // A. Axial Chain: `pelvisGroup -> lumbarGroup -> thoracicGroup -> neckGroup -> headPivot`
  // --------------------------------------------------------------------------
  const pelvisGroup = new THREE.Group()
  pelvisGroup.name = 'pelvisGroup'
  pelvisGroup.position.set(0, legLen, 0)
  bodyGroup.add(pelvisGroup)

  const pelvisCradle = new THREE.Mesh(
    trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.SphereGeometry(halfTorsoW * 0.78, 14, 10)),
    ),
    baseTrouserMat,
  )
  pelvisCradle.name = 'basePelvisMesh'
  pelvisCradle.scale.set(1.0, 0.58, 0.74)
  pelvisCradle.position.y = -0.012 * H
  pelvisCradle.castShadow = true
  pelvisGroup.add(pelvisCradle)

  const lumbarGroup = new THREE.Group()
  lumbarGroup.name = 'lumbarGroup'
  pelvisGroup.add(lumbarGroup)

  const lumbarMesh = new THREE.Mesh(
    createLumbarTorsoLatheGeo(tracker, lumbarLen, halfTorsoW, effectiveSpec.bodyBuild),
    baseTopMat,
  )
  lumbarMesh.name = 'baseLumbarMesh'
  lumbarMesh.castShadow = true
  lumbarGroup.add(lumbarMesh)

  const thoracicGroup = new THREE.Group()
  thoracicGroup.name = 'thoracicGroup'
  thoracicGroup.position.set(0, lumbarLen, 0)
  thoracicGroup.rotation.x = restThoracicKyphosisRad
  lumbarGroup.add(thoracicGroup)

  const thoracicMesh = new THREE.Mesh(
    createThoracicRibcageLatheGeo(tracker, thoracicLen, halfTorsoW, effectiveSpec.bodyBuild),
    baseTopMat,
  )
  thoracicMesh.name = 'baseThoracicMesh'
  thoracicMesh.castShadow = true
  thoracicGroup.add(thoracicMesh)

  // Warm collarbone notch skin triangle at top of sternum
  const sternalNotch = new THREE.Mesh(
    trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.SphereGeometry(headR * 0.44, 12, 9)),
    ),
    skinMat,
  )
  sternalNotch.scale.set(1.05, 0.42, 0.78)
  sternalNotch.position.set(0, thoracicLen * 0.96, halfTorsoW * 0.12)
  thoracicGroup.add(sternalNotch)

  const backBasketPivot = new THREE.Group()
  backBasketPivot.name = 'backBasketPivot'
  backBasketPivot.position.set(0, thoracicLen * 0.45, -halfTorsoW * 0.68)
  thoracicGroup.add(backBasketPivot)

  const neckGroup = new THREE.Group()
  neckGroup.name = 'neckGroup'
  neckGroup.position.set(0, thoracicLen, 0)
  neckGroup.rotation.x = -restThoracicKyphosisRad * 0.78
  thoracicGroup.add(neckGroup)

  const neckMesh = new THREE.Mesh(
    createTaperedNeckLatheGeo(tracker, neckLen, headR, limbScale),
    skinMat,
  )
  neckMesh.name = 'sculptedNeckMesh'
  neckMesh.castShadow = true
  neckGroup.add(neckMesh)

  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, neckLen + headR * 0.52, 0)
  neckGroup.add(headPivot)

  const faceRig = buildExpressiveGhibliHeadAndFace(
    tracker,
    headPivot,
    p,
    effectiveSpec,
    skinMat,
    shadedSkinMat,
    hairMat,
  )

  // --------------------------------------------------------------------------
  // B. Bilateral Lower Limbs & Split Heel-Toe Ground-Flush Feet (`y = 0.000m`)
  // --------------------------------------------------------------------------
  const isVernacularWideTrouser =
    effectiveSpec.attire.style === 'tay_cham_indigo_tunic' ||
    effectiveSpec.attire.style === 'dao_do_ceremonial_tunic' ||
    effectiveSpec.attire.style === 'dao_shaman_ritual_robe' ||
    effectiveSpec.attire.style === 'shan_tea_harvester_tunic'

  const isUpturnedSlipper =
    effectiveSpec.attire.style === 'tay_cham_indigo_tunic' ||
    effectiveSpec.attire.style === 'dao_do_ceremonial_tunic' ||
    effectiveSpec.attire.style === 'dao_shaman_ritual_robe'

  const calfFlare = isVernacularWideTrouser ? 1.24 : 1.0
  const thighGeo = createOrganicLimbLatheGeo(
    tracker,
    thighLen,
    0.056 * H * limbScale,
    0.051 * H * limbScale,
    0.45,
    0.043 * H * limbScale,
    0.95,
    30,
  )
  const shinGeo = createOrganicLimbLatheGeo(
    tracker,
    shinLen * 0.94,
    0.044 * H * limbScale,
    0.047 * H * limbScale * calfFlare,
    0.42,
    0.048 * H * limbScale * calfFlare,
    0.95,
    30,
  )
  // Continuous sculpted skin calf/shin column tucked inside trousers so rolled-cuff wading pants
  // (`river_fisher_shirt`) flow organically from calf belly down into the ankle without a stick step!
  const bareShinGeo = createOrganicLimbLatheGeo(
    tracker,
    shinLen,
    0.034 * H * limbScale,
    0.035 * H * limbScale,
    0.36,
    0.0255 * H * limbScale,
    0.92,
    30,
  )
  // Smooth C2 ankle bridge spanning `[-0.86 * ankleHeight .. +0.16 * ankleHeight]` (strictly above y = 0!)
  const ankleBridgePts = sampleC2AxialLatheProfile(
    [
      [0.024 * H * limbScale, -ankleHeight * 0.78],
      [0.0246 * H * limbScale, -ankleHeight * 0.36],
      [0.0255 * H * limbScale, ankleHeight * 0.08],
    ],
    18,
    ankleHeight * 0.08,
    ankleHeight * 0.08,
  )
  const ankleBridgeGeo = new THREE.LatheGeometry(ankleBridgePts, 12)
  ankleBridgeGeo.scale(1.0, 1.0, 0.92)
  computeSeamlessSmoothNormals(ankleBridgeGeo, 2e-5, true)
  trackStudioGeo(tracker, ankleBridgeGeo)

  const rearShoeGeo = createSplitRearShoeGeo(
    tracker,
    ankleHeight,
    footHalfW,
    shoeHeelZ - heelOffsetZ,
    ballOffsetZ - heelOffsetZ,
  )
  const foreToeShoeGeo = createSplitForeToeShoeGeo(
    tracker,
    ankleHeight,
    footHalfW,
    shoeToeZ - ballOffsetZ,
    isUpturnedSlipper,
  )

  const buildLegChain = (sideSign: -1 | 1) => {
    const suffix = sideSign < 0 ? 'L' : 'R'
    const hip = new THREE.Group()
    hip.name = `hip${suffix}`
    hip.position.set(sideSign * hipHalfX, 0, 0)
    const thighMesh = new THREE.Mesh(thighGeo, baseTrouserMat)
    thighMesh.name = `baseThigh${suffix}`
    thighMesh.castShadow = true
    hip.add(thighMesh)

    const knee = new THREE.Group()
    knee.name = `knee${suffix}`
    knee.position.set(0, -thighLen, 0)
    const bareShinMesh = new THREE.Mesh(bareShinGeo, skinMat)
    bareShinMesh.name = `sculptedBareShin${suffix}`
    knee.add(bareShinMesh)

    const shinMesh = new THREE.Mesh(shinGeo, baseTrouserMat)
    shinMesh.name = `baseShin${suffix}`
    shinMesh.castShadow = true
    knee.add(shinMesh)
    hip.add(knee)

    const ankle = new THREE.Group()
    ankle.name = `ankle${suffix}`
    ankle.position.set(0, -shinLen, 0)
    const ankleSkin = new THREE.Mesh(ankleBridgeGeo, skinMat)
    ankle.add(ankleSkin)
    knee.add(ankle)

    // `heelPivot` sits directly on the `y = 0.000m` sole plane at `(0, -ankleHeight, heelOffsetZ)`
    const heelPivot = new THREE.Group()
    heelPivot.name = `heelPivot${suffix}`
    heelPivot.position.set(0, -ankleHeight, heelOffsetZ)
    const rearShoeMesh = new THREE.Mesh(rearShoeGeo, baseShoeMat)
    rearShoeMesh.name = `baseShoeHeel${suffix}`
    rearShoeMesh.castShadow = true
    heelPivot.add(rearShoeMesh)
    ankle.add(heelPivot)

    // `ballToePivot` sits on the `y = 0.000m` sole plane at `(0, 0, ballOffsetZ - heelOffsetZ)`
    const ballToePivot = new THREE.Group()
    ballToePivot.name = `ballToePivot${suffix}`
    ballToePivot.position.set(0, 0, ballOffsetZ - heelOffsetZ)
    const foreShoeMesh = new THREE.Mesh(foreToeShoeGeo, baseShoeMat)
    foreShoeMesh.name = `baseShoeToe${suffix}`
    foreShoeMesh.castShadow = true
    ballToePivot.add(foreShoeMesh)
    heelPivot.add(ballToePivot)

    pelvisGroup.add(hip)
    return { hip, knee, ankle, heelPivot, ballToePivot }
  }

  const leftLeg = buildLegChain(-1)
  const rightLeg = buildLegChain(1)

  // --------------------------------------------------------------------------
  // C. Bilateral Upper Limbs & Articulated Hands
  //    `clavicleL/R -> shoulderL/R -> elbowL/R -> wristL/R -> thumbPivot + fingersPivot + propPivot`
  // --------------------------------------------------------------------------
  const isRolledSleeve =
    effectiveSpec.attire.style === 'river_fisher_shirt' ||
    effectiveSpec.attire.style === 'barista_linen_apron' ||
    effectiveSpec.attire.style === 'skipper_life_vest' ||
    effectiveSpec.attire.style === 'plein_air_smock' ||
    effectiveSpec.attire.style === 'school_scarf_uniform'
  const sleeveCuffFlare =
    effectiveSpec.attire.style === 'dao_do_ceremonial_tunic' ||
    effectiveSpec.attire.style === 'dao_shaman_ritual_robe'
      ? 1.2
      : 1.04

  const upperArmGeo = createOrganicLimbLatheGeo(
    tracker,
    upperArmLen,
    0.036 * H * limbScale,
    0.0345 * H * limbScale,
    0.44,
    0.031 * H * limbScale,
    0.94,
    30,
  )
  // Continuous anatomical bare upper-arm skin column (`0.030 -> 0.028 * H * limbScale`) tucked cleanly
  // inside sleeves so short/rolled sleeves transition smoothly across the elbow with zero gap!
  const bareUpperArmGeo = createOrganicLimbLatheGeo(
    tracker,
    upperArmLen,
    0.03 * H * limbScale,
    0.029 * H * limbScale,
    0.44,
    0.028 * H * limbScale,
    0.9,
    30,
  )
  const forearmSleeveGeo = createOrganicLimbLatheGeo(
    tracker,
    forearmLen * (isRolledSleeve ? 0.45 : 0.88),
    0.035 * H * limbScale,
    0.037 * H * limbScale * sleeveCuffFlare,
    0.42,
    0.038 * H * limbScale * sleeveCuffFlare,
    0.94,
    30,
  )
  const bareForearmGeo = createOrganicLimbLatheGeo(
    tracker,
    forearmLen,
    0.0305 * H * limbScale,
    0.029 * H * limbScale,
    0.38,
    0.0215 * H * limbScale,
    0.9,
    30,
  )
  // Tucked `0.98x` wrist joint dome (`0.021 * H * limbScale`) bridging distal forearm into sculpted palm
  const wristDomeGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.021 * H * limbScale, 10, 8)),
  )
  const palmGeo = createSculptedPalmGeo(tracker, H, limbScale)
  const thumbSegGeo = createCurvedDigitGeo(
    tracker,
    0.026 * H * limbScale,
    0.0095 * H * limbScale,
    0.009 * H * limbScale,
    0.0072 * H * limbScale,
    0.0032 * H * limbScale,
    0.92,
    28,
  )
  const indexFingerGeo = createCurvedDigitGeo(
    tracker,
    0.032 * H * limbScale,
    0.0078 * H * limbScale,
    0.0072 * H * limbScale,
    0.0056 * H * limbScale,
    0.0046 * H * limbScale,
    0.92,
    28,
  )
  const mittenClusterGeo = createCurvedDigitGeo(
    tracker,
    0.033 * H * limbScale,
    0.017 * H * limbScale,
    0.016 * H * limbScale,
    0.0125 * H * limbScale,
    0.005 * H * limbScale,
    0.54,
    30,
  )
  // Softened Studio Ghibli deltoid joint dome (`0.0345 * H * limbScale`), tucked inside the
  // slimmed shoulder/sleeve taper so shoulders slope lightly with zero football-pad bulk!
  const shoulderCapGeo = trackStudioGeo(
    tracker,
    computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.0345 * H * limbScale, 12, 9)),
  )

  const buildArmAndHandChain = (sideSign: -1 | 1) => {
    const suffix = sideSign < 0 ? 'L' : 'R'
    const shoulderOffsetFromClavicle = shoulderSpanHalfX - clavicleHalfX

    const clavicle = new THREE.Group()
    clavicle.name = `clavicle${suffix}`
    clavicle.position.set(sideSign * clavicleHalfX, thoracicLen * 0.8, 0)

    // Smoothly tapered collarbone & acromion bridge tucked inside upper trapezius slope
    const clavCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.002 * H, halfTorsoW * 0.2),
      new THREE.Vector3(sideSign * shoulderOffsetFromClavicle * 0.55, 0.003 * H, halfTorsoW * 0.11),
      new THREE.Vector3(sideSign * shoulderOffsetFromClavicle, -0.004 * H, 0),
    ])
    const clavMesh = new THREE.Mesh(
      createTaperedSmoothTubeGeo(tracker, clavCurve, 18, 0.019 * H * limbScale, 16, 0.55),
      baseTopMat,
    )
    clavMesh.scale.set(1.0, 0.74, 1.02)
    clavicle.add(clavMesh)
    thoracicGroup.add(clavicle)

    const shoulder = new THREE.Group()
    shoulder.name = `shoulder${suffix}`
    shoulder.position.set(sideSign * shoulderOffsetFromClavicle, 0, 0)
    const deltoidCap = new THREE.Mesh(shoulderCapGeo, baseTopMat)
    deltoidCap.scale.set(0.9, 0.82, 0.86)
    deltoidCap.position.y = -0.008 * H * limbScale
    shoulder.add(deltoidCap)

    const skinUpperArm = new THREE.Mesh(bareUpperArmGeo, skinMat)
    skinUpperArm.name = `sculptedBareUpperArm${suffix}`
    shoulder.add(skinUpperArm)

    const upperArmMesh = new THREE.Mesh(upperArmGeo, baseTopMat)
    upperArmMesh.name = `baseUpperArm${suffix}`
    upperArmMesh.castShadow = true
    shoulder.add(upperArmMesh)
    clavicle.add(shoulder)

    const elbow = new THREE.Group()
    elbow.name = `elbow${suffix}`
    elbow.position.set(0, -upperArmLen, 0)

    // Underlying anatomical skin forearm + wrist bridge so cuff movement never exposes a gap
    const skinForearm = new THREE.Mesh(bareForearmGeo, skinMat)
    skinForearm.name = `bareForearm${suffix}`
    elbow.add(skinForearm)

    const sleeveForearm = new THREE.Mesh(forearmSleeveGeo, baseTopMat)
    sleeveForearm.name = `baseForearm${suffix}`
    sleeveForearm.castShadow = true
    sleeveForearm.visible = !isRolledSleeve
    elbow.add(sleeveForearm)
    shoulder.add(elbow)

    const wrist = new THREE.Group()
    wrist.name = `wrist${suffix}`
    wrist.position.set(0, -forearmLen, 0)
    elbow.add(wrist)

    const wristDome = new THREE.Mesh(wristDomeGeo, skinMat)
    wristDome.name = `wristDome${suffix}`
    wristDome.scale.set(0.98, 0.84, 0.64)
    wrist.add(wristDome)

    const palmMesh = new THREE.Mesh(palmGeo, skinMat)
    palmMesh.name = `palmMesh${suffix}`
    palmMesh.castShadow = true
    wrist.add(palmMesh)

    // Opposable thumb (`thumbPivotL` / `thumbPivotR`) on medial-palmar thenar eminence
    const thumbPivot = new THREE.Group()
    thumbPivot.name = `thumbPivot${suffix}`
    thumbPivot.position.set(
      -sideSign * 0.017 * H * limbScale,
      -0.01 * H * limbScale,
      0.011 * H * limbScale,
    )
    const thumbMesh = new THREE.Mesh(thumbSegGeo, skinMat)
    thumbPivot.add(thumbMesh)
    wrist.add(thumbPivot)

    // Articulated 4-finger cluster (`fingersPivotL` / `fingersPivotR`: distinct index + 3-finger arc)
    const fingersPivot = new THREE.Group()
    fingersPivot.name = `fingersPivot${suffix}`
    fingersPivot.position.set(0, -0.029 * H * limbScale, 0.003 * H * limbScale)

    const indexMesh = new THREE.Mesh(indexFingerGeo, skinMat)
    indexMesh.position.set(-sideSign * 0.0125 * H * limbScale, 0, 0.002 * H * limbScale)
    fingersPivot.add(indexMesh)

    const clusterMesh = new THREE.Mesh(mittenClusterGeo, skinMat)
    clusterMesh.position.set(sideSign * 0.0065 * H * limbScale, 0, 0)
    clusterMesh.rotation.z = sideSign * 0.04
    fingersPivot.add(clusterMesh)
    wrist.add(fingersPivot)

    // Palmar prop socket centered directly inside closed-finger grip
    const propPivot = new THREE.Group()
    propPivot.name = `propPivot${suffix}`
    propPivot.position.set(0, -0.02 * H * limbScale, 0.015 * H * limbScale)
    wrist.add(propPivot)

    return { clavicle, shoulder, elbow, wrist, thumbPivot, fingersPivot, propPivot }
  }

  const leftArm = buildArmAndHandChain(-1)
  const rightArm = buildArmAndHandChain(1)

  // --------------------------------------------------------------------------
  // D. Initial Motion State & Complete `StudioCharacterRig` Instance
  // --------------------------------------------------------------------------
  const defaultShoulderLPitch = 0
  const defaultShoulderLRoll = -0.06
  const defaultElbowLPitch = -0.16
  const defaultShoulderRPitch = 0
  const defaultShoulderRRoll = 0.06
  const defaultElbowRPitch = -0.16

  const state: StudioMotionState = {
    hemFrontPitch: 0,
    hemBackPitch: 0,
    hemFrontVel: 0,
    hemBackVel: 0,
    hemSideLRoll: 0,
    hemSideLVel: 0,
    hemSideRRoll: 0,
    hemSideRVel: 0,
    sashPitch: 0,
    sashRoll: 0,
    sashPitchVel: 0,
    sashRollVel: 0,
    tasselPitch: 0,
    tasselRoll: 0,
    tasselPitchVel: 0,
    tasselRollVel: 0,
    hairPitch: 0,
    hairPitchVel: 0,
    hairRoll: 0,
    hairRollVel: 0,
    necklacePitch: 0,
    necklacePitchVel: 0,
    basketPitch: 0,
    basketPitchVel: 0,
    pelvisSwayX: 0,
    spineTwistY: 0,
    blinkAmount: 0,
    idleBlend: 0,
    runBlend: 0,
    turnBankRad: 0,
    slopePitchRad: 0,
    smoothedSpeedMps: 0,
    smoothedGaitBlend: 0,
    prevPelvisY: legLen,
    pelvisVelY: 0,
    footOffsetYL: 0,
    footOffsetYR: 0,
    saccadeYaw: 0,
    saccadePitch: 0,
    saccadeTargetYaw: 0,
    saccadeTargetPitch: 0,
    nextSaccadeAt: 0,
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    breathPhase: (seed % 37) * 0.17,
    talkPhase: 0,
    activityBlend: 0,
    gripModeL: 'relaxed_open',
    gripModeR: 'relaxed_open',
  }

  const rig: StudioCharacterRig = {
    root,
    bodyGroup,
    pelvisGroup,
    spineGroup: lumbarGroup,
    lumbarGroup,
    thoracicGroup,
    neckGroup,
    headPivot,
    eyeGroupL: faceRig.eyeGroupL,
    eyeGroupR: faceRig.eyeGroupR,
    pupilL: faceRig.pupilL,
    pupilR: faceRig.pupilR,
    eyelidL: faceRig.eyelidL,
    eyelidR: faceRig.eyelidR,
    eyebrowL: faceRig.eyebrowL,
    eyebrowR: faceRig.eyebrowR,
    jawGroup: faceRig.jawGroup,
    clavicleL: leftArm.clavicle,
    clavicleR: rightArm.clavicle,
    shoulderL: leftArm.shoulder,
    elbowL: leftArm.elbow,
    wristL: leftArm.wrist,
    handL: leftArm.wrist,
    thumbPivotL: leftArm.thumbPivot,
    fingersPivotL: leftArm.fingersPivot,
    propPivotL: leftArm.propPivot,
    shoulderR: rightArm.shoulder,
    elbowR: rightArm.elbow,
    wristR: rightArm.wrist,
    handR: rightArm.wrist,
    thumbPivotR: rightArm.thumbPivot,
    fingersPivotR: rightArm.fingersPivot,
    propPivotR: rightArm.propPivot,
    hipL: leftLeg.hip,
    kneeL: leftLeg.knee,
    ankleL: leftLeg.ankle,
    heelPivotL: leftLeg.heelPivot,
    ballToePivotL: leftLeg.ballToePivot,
    hipR: rightLeg.hip,
    kneeR: rightLeg.knee,
    ankleR: rightLeg.ankle,
    heelPivotR: rightLeg.heelPivot,
    ballToePivotR: rightLeg.ballToePivot,
    legL: leftLeg.hip,
    legR: rightLeg.hip,
    armL: leftArm.shoulder,
    armR: rightArm.shoulder,
    propPivot: rightArm.propPivot,
    pinwheelRotor: null,
    tunicHemFront: null,
    tunicHemBack: null,
    tunicSideL: null,
    tunicSideR: null,
    sashTailPivot: null,
    hairTailL: null,
    hairTailR: null,
    tasselL: null,
    tasselR: null,
    necklaceTorquePivot: null,
    backBasketPivot,
    heightM: H,
    scaledHeightM: H * dioramaScale,
    dioramaScale,
    hipRestY: legLen,
    hipHalfX,
    upperLegLen: thighLen,
    lowerLegLen: shinLen,
    thighLen,
    shinLen,
    ankleHeight,
    heelOffsetZ,
    ballOffsetZ,
    shoeToeZ,
    shoeHeelZ,
    upperArmLen,
    forearmLen,
    clavicleHalfX,
    shoulderSpanHalfX,
    lumbarLen,
    thoracicLen,
    neckLen,
    torsoH,
    headR,
    halfTorsoW,
    limbScale,
    footHalfW,
    ageCharacter,
    bodyBuild: effectiveSpec.bodyBuild,
    restThoracicKyphosisRad,
    restShoulderLPitch: defaultShoulderLPitch,
    restShoulderLRoll: defaultShoulderLRoll,
    restElbowLPitch: defaultElbowLPitch,
    restShoulderRPitch: defaultShoulderRPitch,
    restShoulderRRoll: defaultShoulderRRoll,
    restElbowRPitch: defaultElbowRPitch,
    restArmRPitchRad: defaultShoulderRPitch,
    restArmRRollRad: defaultShoulderRRoll,
    seed,
    heldProp: effectiveSpec.heldProp,
    attireStyle: effectiveSpec.attire.style,
    headgear: effectiveSpec.headgear,
    seatedPose,
    state,
    nocturnalMaterials: tracker.nocturnalMaterials,
    dispose: () => {
      disposeStudioTracker(tracker)
    },
  }

  // Apply clean baseline arm rest rotations prior to atelier dressing & prop attachment
  leftArm.shoulder.rotation.set(defaultShoulderLPitch, 0, defaultShoulderLRoll)
  leftArm.elbow.rotation.x = defaultElbowLPitch
  rightArm.shoulder.rotation.set(defaultShoulderRPitch, 0, defaultShoulderRRoll)
  rightArm.elbow.rotation.x = defaultElbowRPitch

  // --------------------------------------------------------------------------
  // E. Dress in Vernacular Atelier & Attach Held/Worn Props
  // --------------------------------------------------------------------------
  dressCharacterInAtelier(rig, effectiveSpec, tracker, options?.sharedUniforms)

  const propResult: HeldPropAttachResult = attachHeldPropFromAtelier(
    rig,
    effectiveSpec,
    tracker,
    options?.sharedUniforms,
  )

  if (propResult.restShoulderLPitch !== undefined) {
    rig.restShoulderLPitch = propResult.restShoulderLPitch
  } else if (leftArm.shoulder.rotation.x !== defaultShoulderLPitch) {
    rig.restShoulderLPitch = leftArm.shoulder.rotation.x
  }
  if (propResult.restShoulderLRoll !== undefined) {
    rig.restShoulderLRoll = propResult.restShoulderLRoll
  } else if (leftArm.shoulder.rotation.z !== defaultShoulderLRoll) {
    rig.restShoulderLRoll = leftArm.shoulder.rotation.z
  }
  if (propResult.restElbowLPitch !== undefined) {
    rig.restElbowLPitch = propResult.restElbowLPitch
  } else if (leftArm.elbow.rotation.x !== defaultElbowLPitch) {
    rig.restElbowLPitch = leftArm.elbow.rotation.x
  }

  if (propResult.restShoulderRPitch !== undefined) {
    rig.restShoulderRPitch = propResult.restShoulderRPitch
  } else if (rightArm.shoulder.rotation.x !== defaultShoulderRPitch) {
    rig.restShoulderRPitch = rightArm.shoulder.rotation.x
  }
  if (propResult.restShoulderRRoll !== undefined) {
    rig.restShoulderRRoll = propResult.restShoulderRRoll
  } else if (rightArm.shoulder.rotation.z !== defaultShoulderRRoll) {
    rig.restShoulderRRoll = rightArm.shoulder.rotation.z
  }
  if (propResult.restElbowRPitch !== undefined) {
    rig.restElbowRPitch = propResult.restElbowRPitch
  } else if (rightArm.elbow.rotation.x !== defaultElbowRPitch) {
    rig.restElbowRPitch = rightArm.elbow.rotation.x
  }

  rig.restArmRPitchRad = rig.restShoulderRPitch
  rig.restArmRRollRad = rig.restShoulderRRoll
  if (propResult.pinwheelRotor !== undefined) {
    rig.pinwheelRotor = propResult.pinwheelRotor
  }

  leftArm.shoulder.rotation.set(
    rig.restShoulderLPitch,
    leftArm.shoulder.rotation.y,
    rig.restShoulderLRoll,
  )
  leftArm.elbow.rotation.x = rig.restElbowLPitch
  rightArm.shoulder.rotation.set(
    rig.restShoulderRPitch,
    rightArm.shoulder.rotation.y,
    rig.restShoulderRRoll,
  )
  rightArm.elbow.rotation.x = rig.restElbowRPitch

  rig.state.gripModeL = propResult.gripModeL
  rig.state.gripModeR = propResult.gripModeR
  applyInitialHandGripPose(rig, propResult.gripModeL, propResult.gripModeR)

  // --------------------------------------------------------------------------
  // F. Seated Posture Adaptation & Kazuo Oga Matte Gouache Enforcement
  // --------------------------------------------------------------------------
  if (seatedPose) {
    const hipBend = -Math.PI * 0.47
    const kneeBend = Math.PI * 0.47
    leftLeg.hip.rotation.x = hipBend
    rightLeg.hip.rotation.x = hipBend
    leftLeg.knee.rotation.x = kneeBend
    rightLeg.knee.rotation.x = kneeBend
    pelvisGroup.position.y = shinLen + ankleHeight + thighLen * Math.cos(Math.PI * 0.47)
    rig.state.prevPelvisY = pelvisGroup.position.y
    if (rig.tunicHemFront) {
      rig.tunicHemFront.rotation.x = -Math.PI * 0.38
    }
    if (rig.tunicSideL) {
      rig.tunicSideL.rotation.z = -0.18
    }
    if (rig.tunicSideR) {
      rig.tunicSideR.rotation.z = 0.18
    }
  } else {
    // Guarantee exact `y = 0.000m` rest-pose plantar grounding even if atelier overlays
    // added decorative slipper soles with sub-millimeter vertical offset
    root.updateMatrixWorld(true)
    let minFootWorldY = Infinity
    const vScratch = new THREE.Vector3()
    for (const ankleNode of [leftLeg.ankle, rightLeg.ankle]) {
      ankleNode.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry) {
          const posAttr = child.geometry.attributes.position as THREE.BufferAttribute | undefined
          if (!posAttr) return
          for (let i = 0; i < posAttr.count; i++) {
            vScratch.fromBufferAttribute(posAttr, i).applyMatrix4(child.matrixWorld)
            if (vScratch.y < minFootWorldY) {
              minFootWorldY = vScratch.y
            }
          }
        }
      })
    }
    if (Number.isFinite(minFootWorldY) && Math.abs(minFootWorldY) > 1e-5) {
      const deltaLocalY = -minFootWorldY / dioramaScale
      pelvisGroup.position.y += deltaLocalY
      rig.hipRestY = pelvisGroup.position.y
      rig.state.prevPelvisY = pelvisGroup.position.y
      root.updateMatrixWorld(true)
    }
  }

  enforceStudioCharacterGouache(root, options?.sharedUniforms)
  return rig
}
