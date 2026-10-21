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
    // 5.2-head Studio Ghibli child canon (Mei / Sosuke / highland flute child)
    headR = 0.094 * H
    legLen = 0.444 * H
    ankleHeight = 0.05 * H
    lumbarLen = 0.132 * H
    thoracicLen = 0.182 * H
    neckLen = 0.04 * H
    upperArmLen = 0.15 * H
    forearmLen = 0.138 * H
    baseTorsoFactor = 0.144
  } else if (ageCharacter === 'youth') {
    // 6.0-head juvenile/teen canon (Chihiro / Pazu / highland student)
    headR = 0.082 * H
    legLen = 0.462 * H
    ankleHeight = 0.051 * H
    lumbarLen = 0.136 * H
    thoracicLen = 0.192 * H
    neckLen = 0.045 * H
    upperArmLen = 0.16 * H
    forearmLen = 0.146 * H
    baseTorsoFactor = 0.139
  } else if (ageCharacter === 'elder') {
    // 6.5-head elder canon with gentle warm upper-thoracic kyphosis
    headR = 0.077 * H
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
    // 6.8-head Miyazaki adult canon (Ashitaka / San / Poppy Hill villagers)
    headR = 0.074 * H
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
  const clavicleHalfX = halfTorsoW * 0.34
  const shoulderSpanHalfX = halfTorsoW * 0.94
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
// 2. Organic `LatheGeometry` & Vertex-Sculpted Anatomical Primitives
// ============================================================================

function createOrganicLimbLatheGeo(
  tracker: StudioResourceTracker,
  segLen: number,
  proximalR: number,
  bellyR: number,
  bellyT: number,
  distalR: number,
  scaleZ = 0.94,
  radialSegs = 14,
): THREE.BufferGeometry {
  // Strictly ascending `y` from distal tip (`-segLen`) up to proximal cap (`+proximalR * 0.55`)
  // so `THREE.LatheGeometry` winds all triangles with outward-pointing normals!
  const pts = [
    new THREE.Vector2(0.0001, -segLen - distalR * 0.32),
    new THREE.Vector2(distalR * 0.72, -segLen - distalR * 0.24),
    new THREE.Vector2(distalR, -segLen),
    new THREE.Vector2((bellyR + distalR) * 0.51, -segLen * (bellyT + (1.0 - bellyT) * 0.56)),
    new THREE.Vector2(bellyR, -segLen * bellyT),
    new THREE.Vector2(proximalR, 0.0),
    new THREE.Vector2(proximalR * 0.78, proximalR * 0.34),
    new THREE.Vector2(0.0001, proximalR * 0.55),
  ]
  const geo = new THREE.LatheGeometry(pts, radialSegs)
  geo.scale(1.0, 1.0, scaleZ)
  geo.computeVertexNormals()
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

  const pts = [
    new THREE.Vector2(0.0001, -lumbarLen * 0.16),
    new THREE.Vector2(halfTorsoW * 0.72 * hipBridgeMul, -lumbarLen * 0.08),
    new THREE.Vector2(halfTorsoW * 0.82 * hipBridgeMul, 0.0),
    new THREE.Vector2(halfTorsoW * 0.78 * waistMul, lumbarLen * 0.46),
    new THREE.Vector2(halfTorsoW * 0.83 * waistMul, lumbarLen * 0.96),
    new THREE.Vector2(halfTorsoW * 0.66 * waistMul, lumbarLen * 1.12),
    new THREE.Vector2(0.0001, lumbarLen * 1.18),
  ]
  const geo = new THREE.LatheGeometry(pts, 18)
  geo.scale(1.0, 1.0, depthScale)
  geo.computeVertexNormals()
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

  const pts = [
    new THREE.Vector2(0.0001, -thoracicLen * 0.12),
    new THREE.Vector2(halfTorsoW * 0.74 * lowerRibMul, -thoracicLen * 0.04),
    new THREE.Vector2(halfTorsoW * 0.84 * lowerRibMul, thoracicLen * 0.06),
    new THREE.Vector2(halfTorsoW * 0.95 * chestMul, thoracicLen * 0.48),
    new THREE.Vector2(halfTorsoW * 0.98 * chestMul, thoracicLen * 0.76),
    new THREE.Vector2(halfTorsoW * 0.64, thoracicLen * 0.95),
    new THREE.Vector2(halfTorsoW * 0.36, thoracicLen * 1.02),
    new THREE.Vector2(0.0001, thoracicLen * 1.04),
  ]
  const geo = new THREE.LatheGeometry(pts, 18)
  geo.scale(1.0, 1.0, depthScale)
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

function createTaperedNeckLatheGeo(
  tracker: StudioResourceTracker,
  neckLen: number,
  headR: number,
  limbScale: number,
): THREE.BufferGeometry {
  const baseR = headR * 0.43 * Math.max(0.92, Math.min(1.1, limbScale))
  const midR = headR * 0.33 * Math.max(0.92, Math.min(1.08, limbScale))
  const topR = headR * 0.36 * Math.max(0.92, Math.min(1.08, limbScale))
  const totalH = neckLen + headR * 0.56

  const pts = [
    new THREE.Vector2(0.0001, -neckLen * 0.22),
    new THREE.Vector2(baseR * 1.12, -neckLen * 0.08),
    new THREE.Vector2(baseR, 0.0),
    new THREE.Vector2(midR, totalH * 0.46),
    new THREE.Vector2(topR, totalH * 0.88),
    new THREE.Vector2(topR * 0.72, totalH),
    new THREE.Vector2(0.0001, totalH),
  ]
  const geo = new THREE.LatheGeometry(pts, 14)
  geo.scale(1.0, 1.0, 0.92)
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

/**
 * Split Studio Ghibli rearfoot/arch shoe geometry mounted inside `heelPivotL/R` (whose origin
 * sits at `(0, -ankleHeight, heelOffsetZ)` on the `y = 0.000m` ground plane).
 *  - Every plantar sole vertex in `[0, ballSpanZ]` sits at exact `localY = 0.000m`.
 *  - The short heel rocker behind `heelOffsetZ` (`localZ < 0`) curves gently upward (`localY >= 0`)
 *    so heel-strike dorsiflexion never pokes below `y = 0`.
 */
function createSplitRearShoeGeo(
  tracker: StudioResourceTracker,
  ankleHeight: number,
  footHalfW: number,
  rearSpanZ: number, // negative: `shoeHeelZ - heelOffsetZ`
  ballSpanZ: number, // positive: `ballOffsetZ - heelOffsetZ`
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 14, 10)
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
    const px = ux * footHalfW * widthMul
    const pz = midZ + uz * halfLen

    // Subtle upward heel rocker bevel only behind `heelOffsetZ` (`pz < 0`)
    const heelBevel =
      pz < 0 ? Math.pow(Math.min(1, -pz / Math.max(0.001, -rearSpanZ)), 2) * ankleHeight * 0.12 : 0

    let py: number
    if (uy <= 0.0) {
      py = heelBevel
    } else {
      const collarProfile = 1.04 - 0.34 * tZ
      py = heelBevel + uy * ankleHeight * collarProfile
    }
    pos.setXYZ(i, px, Math.max(0.0, py), pz)
  }
  geo.computeVertexNormals()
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
  const geo = new THREE.SphereGeometry(1.0, 14, 10)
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
    const px = ux * footHalfW * Math.max(0.32, taper)
    const pz = midZ + uz * halfLen

    // Slight toe-spring bevel at the very front 22% so toe-off rolls smoothly
    const toeSpring =
      tZ > 0.78
        ? Math.pow((tZ - 0.78) / 0.22, 2) * ankleHeight * (upturnedSlipper ? 0.38 : 0.08)
        : 0

    let py: number
    if (uy <= 0.0) {
      py = toeSpring
    } else {
      const vampHeight = ankleHeight * (0.68 - 0.28 * tZ)
      py = toeSpring + uy * vampHeight
      if (upturnedSlipper && tZ > 0.74) {
        const curl = (tZ - 0.74) / 0.26
        py += curl * curl * ankleHeight * 0.26
      }
    }
    pos.setXYZ(i, px, Math.max(0.0, py), pz)
  }
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

/**
 * Vertex-sculpted Studio Ghibli cranium & face with orbital socket concavity, soft zygomatic
 * cheek fullness, gentle jawline taper, and normal-transfer softening for Kazuo Oga gouache light.
 */
function createStudioGhibliHeadGeo(
  tracker: StudioResourceTracker,
  headR: number,
  ageCharacter: GhibliAgeCharacter,
  bodyBuild: GhibliBodyBuild,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(headR, 28, 20)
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

    // Warm Miyazaki zygomatic cheek apples (`ny` around `-0.08..-0.36`)
    if (ny < 0.08 && ny > -0.56) {
      const cheekEnv = Math.cos(((ny + 0.24) / 0.32) * Math.PI * 0.5)
      x *= 1.0 + cheekStrength * Math.max(0, cheekEnv)
    }

    // Graceful tapered Studio Ghibli heart/inverted-egg lower jaw & chin curve
    if (ny < -0.15) {
      const tJaw = Math.min(1, (-0.15 - ny) / 0.85)
      const jawTaperX = 1.0 - (isChild ? 0.23 : isPlump ? 0.21 : 0.33) * Math.pow(tJaw, 1.32)
      x *= jawTaperX
      if (nz > 0) {
        z *= 1.0 - 0.12 * Math.pow(tJaw, 1.8)
        // Subtle defined Miyazaki chin contour at lower anterior mandible
        if (nz > 0.25 && ny < -0.52) {
          const chinArc = Math.sin(Math.min(1, (-0.52 - ny) / 0.44) * Math.PI)
          z += headR * 0.024 * chinArc
        }
      } else {
        z *= 1.0 - 0.16 * Math.pow(tJaw, 1.4)
      }
    }

    // Subtle orbital eye-socket nestling aligned with wide-set Miyazaki eyes
    if (nz > 0.55 && Math.abs(ny - 0.065) < 0.19) {
      const eyeDistL = Math.hypot(nx + eyeCenterAbsX, (ny - 0.065) * 1.15)
      const eyeDistR = Math.hypot(nx - eyeCenterAbsX, (ny - 0.065) * 1.15)
      const minEyeDist = Math.min(eyeDistL, eyeDistR)
      if (minEyeDist < 0.2) {
        const socketCup = Math.cos((minEyeDist / 0.2) * Math.PI * 0.5)
        z -= headR * 0.01 * socketCup
      }
    }

    // Slight forward brow fullness
    if (nz > 0.3 && ny > 0.2 && ny < 0.44) {
      z += headR * 0.016 * Math.cos(((ny - 0.32) / 0.12) * Math.PI * 0.5)
    }

    y *= isChild ? 1.0 : 1.03
    z *= 0.96
    pos.setXYZ(i, x, y, z)
  }

  geo.computeVertexNormals()
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const rx = pos.getX(i)
    const ry = pos.getY(i) - headR * 0.04
    const rz = pos.getZ(i) + headR * 0.05
    const rLen = Math.hypot(rx, ry, rz) || 1
    const nx = norm.getX(i) * 0.46 + (rx / rLen) * 0.54
    const ny = norm.getY(i) * 0.46 + (ry / rLen) * 0.54
    const nz = norm.getZ(i) * 0.46 + (rz / rLen) * 0.54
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
  const geo = new THREE.SphereGeometry(headR * 0.21, 10, 9)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    const y = pos.getY(i)
    let z = pos.getZ(i)
    const ny = y / (headR * 0.21)
    // Taper lower earlobe gently and cup forward helix rim
    const lobeTaper = ny < -0.2 ? 1.0 - 0.18 * ((-0.2 - ny) / 0.8) : 1.0 + 0.08 * ny
    x *= 0.52 * lobeTaper
    z *= 0.72 * lobeTaper
    if (sideSign * x > 0 && z > 0) {
      z -= headR * 0.022 * Math.max(0, 1.0 - Math.abs(ny))
    }
    pos.setXYZ(i, x, y * 1.04, z)
  }
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

function createSculptedNoseBridgeGeo(
  tracker: StudioResourceTracker,
  headR: number,
  profile: GhibliNoseProfile,
): THREE.BufferGeometry {
  // Subtle, slender Miyazaki button/bridge wedge (never a bulbous sphere!)
  const baseR = headR * 0.068
  const geo = new THREE.SphereGeometry(baseR, 12, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const widthMul = profile === 'broad_warm' ? 1.08 : profile === 'button' ? 0.92 : 0.86
  const lenMul = profile === 'straight_bridge' ? 1.32 : profile === 'broad_warm' ? 1.18 : 0.98
  const projMul = profile === 'button' ? 0.98 : 1.16

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    let y = pos.getY(i)
    let z = pos.getZ(i)
    const ny = y / baseR // +1 bridge root -> -1 tip/base

    // Crisp narrow upper bridge tapering gently to a delicate wedge tip
    const bridgeTaper = ny > 0 ? 0.36 + 0.36 * (1.0 - ny) : 0.72 + 0.14 * (1.0 + ny)
    x *= widthMul * bridgeTaper
    y *= lenMul
    if (z > 0) {
      // Peak forward projection near the lower-middle nasal tip (`ny ~ -0.25`)
      const tipEnv = Math.max(0.25, Math.cos(((ny + 0.25) / 1.25) * Math.PI * 0.5))
      z *= projMul * (0.45 + 0.88 * tipEnv)
      // Gentle triangular Miyazaki highlight ridge along midline
      const ridgeBoost = Math.max(0, 1.0 - Math.abs(x / (baseR * 0.6))) * baseR * 0.16 * tipEnv
      z += ridgeBoost
      if (profile === 'button' && ny < -0.1) {
        y += headR * 0.016 * (-0.1 - ny)
      }
    } else {
      z *= 0.32
    }
    pos.setXYZ(i, x, y, z)
  }
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

function createConcaveScleraGeo(
  tracker: StudioResourceTracker,
  radius: number,
  scaleX: number,
  scaleY: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 12, 10)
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
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

function createSculptedPalmGeo(
  tracker: StudioResourceTracker,
  H: number,
  limbScale: number,
): THREE.BufferGeometry {
  const r = 0.024 * H * limbScale
  const geo = new THREE.SphereGeometry(r, 10, 9)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.92
    const y = pos.getY(i) * 1.14 - 0.015 * H * limbScale
    let z = pos.getZ(i) * 0.56
    const ny = pos.getY(i) / r
    // Slightly broader across MCP knuckles than wrist crease + subtle palmar hollow
    if (ny < 0) x *= 1.08
    if (z > 0 && Math.abs(ny) < 0.6) z -= 0.0025 * H * limbScale
    pos.setXYZ(i, x, y, z)
  }
  geo.computeVertexNormals()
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
  const conchaGeo = trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.105, 8, 7))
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
    trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.036, 8, 6)),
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
  const pupilMat = makeStudioGouacheMat(tracker, '#201a1c', 0.78)
  const lashMat = makeStudioGouacheMat(tracker, '#2a201e', 0.86)
  const catchMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.cumulusIvory, 0.76, {
    emissive: KAZUO_OGA_PALETTE.cumulusIvory,
    emissiveIntensity: 0.16,
  })
  const blushMat = makeStudioGouacheMat(tracker, face.blushColor, 0.9)

  const scleraR = headR * 0.126
  const scleraGeo = createConcaveScleraGeo(tracker, scleraR, eyeScaleX, eyeScaleY)
  const irisGeo = trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.088, 14, 10))
  const pupilGeo = trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.045, 10, 8))
  const catchPrimaryGeo = trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.03, 8, 6))
  const catchSecondaryGeo = trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.016, 6, 5))
  const eyelidCapGeo = trackStudioGeo(
    tracker,
    new THREE.SphereGeometry(headR * 0.144, 12, 8, 0, Math.PI, 0, Math.PI * 0.62),
  )
  const lashArcGeo = trackStudioGeo(
    tracker,
    new THREE.TorusGeometry(scleraR * 0.98, headR * 0.017, 5, 12, Math.PI * 0.88),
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

  const eyeCenterAbsX = ageCharacter === 'child' ? 0.375 : 0.365

  for (const s of [-1, 1] as const) {
    const ex = s * headR * eyeCenterAbsX
    const ey = headR * 0.065
    const ez = headR * 0.888

    const eyeGroup = new THREE.Group()
    eyeGroup.name = s < 0 ? 'eyeGroupL' : 'eyeGroupR'
    eyeGroup.position.set(ex, ey, ez)
    eyeGroup.rotation.y = s * 0.22
    eyeGroup.rotation.z = s * canthusTilt
    headPivot.add(eyeGroup)

    const scleraMesh = new THREE.Mesh(scleraGeo, scleraMat)
    eyeGroup.add(scleraMesh)

    const upperLash = new THREE.Mesh(lashArcGeo, lashMat)
    upperLash.scale.set(eyeScaleX, eyeScaleY, 0.72)
    upperLash.rotation.z = Math.PI * 0.06
    upperLash.position.set(0, headR * 0.01, scleraR * 0.38)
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
    pupilCore.position.set(gazeOutX, 0, headR * 0.016)
    pupilGroup.add(pupilCore)

    const catchMain = new THREE.Mesh(catchPrimaryGeo, catchMat)
    catchMain.scale.set(1.0, 1.0, 0.48)
    catchMain.position.set(gazeOutX + headR * 0.029, headR * 0.031 * eyeScaleY, headR * 0.027)
    pupilGroup.add(catchMain)

    const catchSub = new THREE.Mesh(catchSecondaryGeo, catchMat)
    catchSub.scale.set(1.0, 1.0, 0.48)
    catchSub.position.set(gazeOutX - headR * 0.024, -headR * 0.028 * eyeScaleY, headR * 0.026)
    pupilGroup.add(catchSub)

    // Crescent upper eyelid (`eyelidL` / `eyelidR`) tucked cleanly above iris & catchlights when open
    const lidPivot = new THREE.Group()
    lidPivot.name = s < 0 ? 'eyelidL' : 'eyelidR'
    lidPivot.position.set(0, headR * 0.118 * eyeScaleY, -headR * 0.018)
    const lidMesh = new THREE.Mesh(eyelidCapGeo, skinMat)
    lidMesh.scale.set(eyeScaleX * 1.04, eyeScaleY, 0.86)
    lidMesh.position.y = -headR * 0.078 * eyeScaleY
    lidPivot.add(lidMesh)
    lidPivot.scale.set(1.0, 0.18, 1.0)
    eyeGroup.add(lidPivot)

    // Sculpted 3D curved eyebrow arc (`eyebrowL` / `eyebrowR`) aligned over wide-set eyes
    const browPivot = new THREE.Group()
    browPivot.name = s < 0 ? 'eyebrowL' : 'eyebrowR'
    const browBaseY = ey + headR * (0.185 * eyeScaleY + 0.042)
    browPivot.position.set(ex, browBaseY, ez + headR * 0.028)

    const innerY = browArch === 'determined' ? -headR * 0.026 : browArch === 'kind_droop' ? headR * 0.016 : -headR * 0.006
    const peakY = browArch === 'determined' ? headR * 0.016 : headR * 0.028
    const outerY = browArch === 'kind_droop' ? -headR * 0.032 : browArch === 'determined' ? headR * 0.02 : -headR * 0.012
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-s * headR * 0.105, innerY, headR * 0.014),
      new THREE.Vector3(0, peakY, headR * 0.024),
      new THREE.Vector3(s * headR * 0.125, outerY, -headR * 0.014),
    ])
    const browMesh = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TubeGeometry(browCurve, 8, headR * 0.02, 6, false)),
      hairMat,
    )
    browMesh.scale.set(1.0, 0.78, 0.68)
    browPivot.add(browMesh)
    headPivot.add(browPivot)

    // Warm rosy gouache oval on the outer zygomatic cheek apples below outer eye corner
    const cheek = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.115, 10, 7)),
      blushMat,
    )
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
        trackStudioGeo(tracker, new THREE.TubeGeometry(smileLineCurve, 6, headR * 0.008, 5, false)),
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
  const upperLipMat = makeStudioGouacheMat(tracker, lipColor, 0.85)
  const lowerLipMat = makeStudioGouacheMat(
    tracker,
    shiftColorHsl(face.skinTone, -0.018, 0.1, -0.1),
    0.84,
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
    trackStudioGeo(tracker, new THREE.TubeGeometry(upperLipCurve, 10, headR * 0.012, 6, false)),
    upperLipMat,
  )
  headPivot.add(upperLip)

  // Recessed oral cavity shadow tucked deeply behind the closed lip seam (only revealed when `jawGroup` opens)
  const oralCavity = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.SphereGeometry(mouthHalfW * 0.62, 8, 6)),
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
    trackStudioGeo(tracker, new THREE.TubeGeometry(lowerLipCurve, 8, headR * 0.013, 6, false)),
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

  // Core Kazuo Oga gouache base materials
  const skinMat = makeStudioGouacheMat(tracker, effectiveSpec.face.skinTone, 0.82, {
    name: 'studioSkinMat',
  })
  const shadedSkinMat = makeStudioGouacheMat(
    tracker,
    shiftColorHsl(effectiveSpec.face.skinTone, -0.014, 0.08, -0.12),
    0.86,
    { name: 'studioShadedSkinMat' },
  )
  const hairMat = makeStudioGouacheMat(tracker, effectiveSpec.hairColor, 0.88, {
    name: 'studioHairMat',
  })
  const baseTopMat = makeStudioGouacheMat(tracker, effectiveSpec.attire.primaryColor, 0.85, {
    name: 'studioBaseTopMat',
  })
  const baseTrouserMat = makeStudioGouacheMat(tracker, effectiveSpec.attire.trouserColor, 0.86, {
    name: 'studioBaseTrouserMat',
  })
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
    trackStudioGeo(tracker, new THREE.SphereGeometry(halfTorsoW * 0.78, 14, 10)),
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
    trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.44, 10, 8)),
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
  )
  const shinGeo = createOrganicLimbLatheGeo(
    tracker,
    shinLen * 0.94,
    0.044 * H * limbScale,
    0.047 * H * limbScale * calfFlare,
    0.42,
    0.048 * H * limbScale * calfFlare,
    0.95,
  )
  const ankleBridgeGeo = trackStudioGeo(
    tracker,
    new THREE.CylinderGeometry(
      0.026 * H * limbScale,
      0.024 * H * limbScale,
      ankleHeight * 1.15,
      10,
    ),
  )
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
    const shinMesh = new THREE.Mesh(shinGeo, baseTrouserMat)
    shinMesh.name = `baseShin${suffix}`
    shinMesh.castShadow = true
    knee.add(shinMesh)
    hip.add(knee)

    const ankle = new THREE.Group()
    ankle.name = `ankle${suffix}`
    ankle.position.set(0, -shinLen, 0)
    const ankleSkin = new THREE.Mesh(ankleBridgeGeo, skinMat)
    ankleSkin.position.y = -ankleHeight * 0.35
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
    0.042 * H * limbScale,
    0.039 * H * limbScale,
    0.44,
    0.034 * H * limbScale,
    0.94,
  )
  const forearmSleeveGeo = createOrganicLimbLatheGeo(
    tracker,
    forearmLen * (isRolledSleeve ? 0.45 : 0.88),
    0.035 * H * limbScale,
    0.037 * H * limbScale * sleeveCuffFlare,
    0.42,
    0.038 * H * limbScale * sleeveCuffFlare,
    0.94,
  )
  const bareForearmGeo = createOrganicLimbLatheGeo(
    tracker,
    forearmLen,
    0.031 * H * limbScale,
    0.029 * H * limbScale,
    0.38,
    0.021 * H * limbScale,
    0.9,
    12,
  )
  const palmGeo = createSculptedPalmGeo(tracker, H, limbScale)
  const thumbSegGeo = createOrganicLimbLatheGeo(
    tracker,
    0.026 * H * limbScale,
    0.0095 * H * limbScale,
    0.009 * H * limbScale,
    0.45,
    0.0072 * H * limbScale,
    0.92,
    8,
  )
  const indexFingerGeo = createOrganicLimbLatheGeo(
    tracker,
    0.032 * H * limbScale,
    0.0078 * H * limbScale,
    0.0072 * H * limbScale,
    0.48,
    0.0056 * H * limbScale,
    0.92,
    8,
  )
  const mittenClusterGeo = createOrganicLimbLatheGeo(
    tracker,
    0.033 * H * limbScale,
    0.017 * H * limbScale,
    0.016 * H * limbScale,
    0.48,
    0.0125 * H * limbScale,
    0.52,
    10,
  )
  const shoulderCapGeo = trackStudioGeo(
    tracker,
    new THREE.SphereGeometry(0.044 * H * limbScale, 12, 9),
  )

  const buildArmAndHandChain = (sideSign: -1 | 1) => {
    const suffix = sideSign < 0 ? 'L' : 'R'
    const shoulderOffsetFromClavicle = shoulderSpanHalfX - clavicleHalfX

    const clavicle = new THREE.Group()
    clavicle.name = `clavicle${suffix}`
    clavicle.position.set(sideSign * clavicleHalfX, thoracicLen * 0.8, 0)

    // Sculpted collarbone & acromion bridge across upper shoulder
    const clavCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.008 * H, halfTorsoW * 0.24),
      new THREE.Vector3(sideSign * shoulderOffsetFromClavicle * 0.55, 0.012 * H, halfTorsoW * 0.14),
      new THREE.Vector3(sideSign * shoulderOffsetFromClavicle, 0.002 * H, 0),
    ])
    const clavMesh = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TubeGeometry(clavCurve, 6, 0.024 * H * limbScale, 7, false)),
      baseTopMat,
    )
    clavMesh.scale.set(1.0, 0.78, 1.05)
    clavicle.add(clavMesh)
    thoracicGroup.add(clavicle)

    const shoulder = new THREE.Group()
    shoulder.name = `shoulder${suffix}`
    shoulder.position.set(sideSign * shoulderOffsetFromClavicle, 0, 0)
    const deltoidCap = new THREE.Mesh(shoulderCapGeo, baseTopMat)
    deltoidCap.scale.set(1.02, 0.95, 0.92)
    shoulder.add(deltoidCap)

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
