import * as THREE from 'three'
import {
  bindSharedGhibliUniforms,
  computeGhibliMeadowBaseColor,
  createGhibliGouacheMaterial,
  GHIBLI_COMMON_GLSL,
  GHIBLI_WIND_GLSL,
  sampleCpuGouacheFbm,
} from './GhibliMaterials'
import type { GhibliShaderUniforms, NaHangTerrainAccess } from './GhibliMaterials'

export interface MeadowClearingZone {
  id: string
  /** World-space center [x, z] */
  center: readonly [number, number]
  /** Inner tree-free meadow radius and outer grove-margin feather radius in meters */
  innerRadiusM: number
  outerRadiusM: number
  /** Relative ribbon grass tuft density in [0.4, 1.5] */
  grassDensity?: number
}

export interface ForestsAndMeadowsOptions {
  terrain: NaHangTerrainAccess
  sharedUniforms: GhibliShaderUniforms
  /** Optional custom sunlit meadow clearing definitions */
  meadowClearings?: ReadonlyArray<MeadowClearingZone>
  /** Optional paved/compacted courtyard ellipses to keep 100% clear of trees, shrubs & grass */
  courtyards?: ReadonlyArray<{
    center: readonly [number, number]
    radiiM: readonly [number, number]
    rotationRad?: number
    style?: 'sandstone_cobble' | 'compacted_earth'
  }>
  /** Maximum instanced grass tufts across focal clearings (default: 14000) */
  maxGrassTufts?: number
}

export interface ForestsAndMeadowsSystem {
  readonly group: THREE.Group
  readonly broadleafCanopyA: THREE.InstancedMesh
  readonly broadleafCanopyB: THREE.InstancedMesh
  readonly floweringCanopy: THREE.InstancedMesh
  readonly bambooLeaves: THREE.InstancedMesh
  readonly bambooCulms: THREE.InstancedMesh
  readonly bananaFronds: THREE.InstancedMesh
  readonly bananaStems: THREE.InstancedMesh
  readonly grassMeadowMesh: THREE.InstancedMesh
  update(dt: number, timeSec: number): void
  dispose(): void
}

const UP = new THREE.Vector3(0, 1, 0)
const _tmpPos = new THREE.Vector3()
const _tmpNormal = new THREE.Vector3()
const _tmpQuat = new THREE.Quaternion()
const _tmpEuler = new THREE.Euler()
const _tmpScale = new THREE.Vector3()
const _tmpMatrix = new THREE.Matrix4()
const _tmpColor = new THREE.Color()
const _tmpColor2 = new THREE.Color()

/**
 * Low-discrepancy radical-inverse Halton sequence in `(0, 1)`.
 * Eliminates all rectilinear and diagonal grid-row artifacts in tree & grass scatter!
 */
function halton(index: number, base: number): number {
  let result = 0.0
  let f = 1.0 / base
  let i = index
  while (i > 0) {
    result += f * (i % base)
    i = Math.floor(i / base)
    f /= base
  }
  return result
}

/** Uncorrelated deterministic scalar hash in `[0, 1)` */
function hash11(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

interface GeometryChunk {
  positions: number[]
  normals: number[]
  uvs: number[]
  meta: number[] // [contactAO, rimExposure, toneShift]
  indices: number[]
}

function createEmptyChunk(): GeometryChunk {
  return { positions: [], normals: [], uvs: [], meta: [], indices: [] }
}

/**
 * Merges a sub-geometry into `chunk` with an offset/scale and organic 3D FBM silhouette perturbation
 * so foliage puffs never look like smooth geometric spheres.
 */
function appendOrganicPuffToChunk(
  chunk: GeometryChunk,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
  radiusX: number,
  radiusY: number,
  radiusZ: number,
  puffSeed: number,
  puffToneShift: number
): void {
  const ico = new THREE.IcosahedronGeometry(1.0, 2)
  const posAttr = ico.attributes.position as THREE.BufferAttribute
  const uvAttr = ico.attributes.uv as THREE.BufferAttribute
  const baseVertex = chunk.positions.length / 3

  for (let i = 0; i < posAttr.count; i++) {
    const ux = posAttr.getX(i)
    const uy = posAttr.getY(i)
    const uz = posAttr.getZ(i)

    // Asymmetric Kazuo Oga cumulus-leaf silhouette breakup (flat-ish underside, billowy upper lobes)
    const n1 = sampleCpuGouacheFbm(ux * 1.45 + puffSeed * 3.7, uz * 1.45 - puffSeed * 2.3)
    const n2 = sampleCpuGouacheFbm(uy * 1.8 - puffSeed * 1.9, (ux + uz) * 1.2 + 5.1)
    const lobe = 0.82 + n1 * 0.34 + (n2 - 0.5) * 0.22
    const undersideFlatten = uy < -0.15 ? 0.74 : 1.05

    const px = offsetX + ux * radiusX * lobe
    const py = offsetY + uy * radiusY * lobe * undersideFlatten
    const pz = offsetZ + uz * radiusZ * lobe

    chunk.positions.push(px, py, pz)
    chunk.normals.push(0, 1, 0) // Overridden by crown-center normal transfer below
    chunk.uvs.push(uvAttr ? uvAttr.getX(i) : 0.5, uvAttr ? uvAttr.getY(i) : 0.5)
    chunk.meta.push(1.0, 0.5, puffToneShift)
  }

  if (ico.index) {
    const idxArr = ico.index.array
    for (let i = 0; i < idxArr.length; i++) {
      chunk.indices.push(baseVertex + idxArr[i])
    }
  } else {
    for (let i = 0; i < posAttr.count; i++) {
      chunk.indices.push(baseVertex + i)
    }
  }

  ico.dispose()
}

/**
 * CRITICAL PHASE 2 GATE REQUIREMENT:
 * Overrides every vertex normal on a multi-puff tree crown to blend 75% outward radial vector
 * from `crownCenter` + 25% `UP` `(0, 1, 0)`:
 *   `normal.copy(pos).sub(crownCenter).normalize().lerp(UP, 0.25).normalize()`
 * Also bakes interior `contactAO` (0 = deep lower interior, 1 = sunlit upper exterior)
 * and `rimExposure` (0..1 outer silhouette thickness for backlit chartreuse `foliageSSS`).
 */
function finalizeNormalTransferredCrownGeometry(
  chunk: GeometryChunk,
  crownCenter: THREE.Vector3
): THREE.BufferGeometry {
  const vertCount = chunk.positions.length / 3
  let maxRadius = 0.001
  let minY = Infinity
  let maxY = -Infinity

  for (let i = 0; i < vertCount; i++) {
    const px = chunk.positions[i * 3]
    const py = chunk.positions[i * 3 + 1]
    const pz = chunk.positions[i * 3 + 2]
    const dist = Math.hypot(px - crownCenter.x, py - crownCenter.y, pz - crownCenter.z)
    if (dist > maxRadius) maxRadius = dist
    if (py < minY) minY = py
    if (py > maxY) maxY = py
  }

  const heightSpan = Math.max(0.1, maxY - minY)
  const posVec = new THREE.Vector3()
  const normVec = new THREE.Vector3()

  for (let i = 0; i < vertCount; i++) {
    const i3 = i * 3
    posVec.set(chunk.positions[i3], chunk.positions[i3 + 1], chunk.positions[i3 + 2])

    // Exact 75% radial from crown centroid + 25% UP normal transfer
    normVec.copy(posVec).sub(crownCenter)
    if (normVec.lengthSq() < 1e-6) {
      normVec.set(0, 1, 0)
    } else {
      normVec.normalize()
    }
    normVec.lerp(UP, 0.25).normalize()

    chunk.normals[i3] = normVec.x
    chunk.normals[i3 + 1] = normVec.y
    chunk.normals[i3 + 2] = normVec.z

    const radialNorm = Math.min(1.0, posVec.distanceTo(crownCenter) / maxRadius)
    const verticalNorm = Math.max(0.0, Math.min(1.0, (posVec.y - minY) / heightSpan))

    // Interior & underside puffs receive darker cool viridian contactAO (#22422d)
    const contactAO = Math.max(0.12, Math.min(1.0, radialNorm * 0.56 + verticalNorm * 0.56 - 0.04))
    const rimExposure = Math.max(0.0, Math.min(1.0, Math.pow(radialNorm, 1.25)))

    chunk.meta[i3] = contactAO
    chunk.meta[i3 + 1] = rimExposure
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(chunk.positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(chunk.normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(chunk.uvs, 2))
  geom.setAttribute('aCrownMeta', new THREE.Float32BufferAttribute(chunk.meta, 3))
  geom.setIndex(chunk.indices)
  geom.computeBoundingBox()
  geom.computeBoundingSphere()

  return geom
}

/**
 * Archetype (a): Lush Tropical Broadleaf Canopy (`Chò chỉ / Nghiến`) — 9 to 10 asymmetric puffs.
 * Base crown width ~11.2m at scale 1.0 so scales 1.0..1.95 produce lush 11m-22m overlapping canopies!
 */
function buildBroadleafCrownGeometry(
  variant: 'cho_chi_wide' | 'nghien_tall'
): THREE.BufferGeometry {
  const chunk = createEmptyChunk()

  if (variant === 'cho_chi_wide') {
    // 9 asymmetrically massed spreading banyan / Chò chỉ canopy puffs (~11.4m diameter at scale 1.0)
    const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> =
      [
        [0.0, 7.6, 0.0, 3.45, 2.55, 3.35, 0.08],
        [-2.65, 6.65, 1.05, 3.05, 2.25, 2.95, -0.04],
        [2.75, 6.8, -0.85, 3.15, 2.35, 2.9, 0.05],
        [0.65, 6.45, 2.75, 2.95, 2.15, 2.85, -0.05],
        [-0.95, 6.55, -2.65, 3.0, 2.2, 2.85, 0.03],
        [-3.15, 5.65, -1.55, 2.55, 1.9, 2.5, -0.09],
        [2.95, 5.75, 1.9, 2.65, 1.95, 2.55, -0.06],
        [-1.15, 8.65, -0.55, 2.65, 2.05, 2.5, 0.12],
        [1.45, 8.4, 0.95, 2.45, 1.95, 2.4, 0.1],
      ]
    puffs.forEach((p, idx) => {
      appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 1.3, p[6])
    })
    return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 6.6, 0))
  }

  // 10 asymmetrically massed emergent highland Nghiến canopy puffs (~10.4m diameter at scale 1.0)
  const tallPuffs: ReadonlyArray<
    readonly [number, number, number, number, number, number, number]
  > = [
    [0.0, 9.2, 0.0, 2.95, 2.65, 2.9, 0.1],
    [-2.15, 8.25, 1.15, 2.7, 2.3, 2.6, 0.02],
    [2.25, 8.4, -0.95, 2.75, 2.35, 2.65, 0.06],
    [0.55, 7.9, 2.35, 2.55, 2.15, 2.5, -0.04],
    [-0.8, 8.05, -2.25, 2.6, 2.2, 2.45, -0.02],
    [-2.55, 6.65, -0.95, 2.45, 2.0, 2.3, -0.09],
    [2.4, 6.75, 1.4, 2.45, 2.0, 2.35, -0.07],
    [0.2, 6.35, -1.8, 2.25, 1.85, 2.2, -0.11],
    [-0.65, 10.45, -0.3, 2.35, 1.95, 2.25, 0.14],
    [1.05, 10.1, 0.65, 2.1, 1.8, 2.1, 0.11],
  ]
  tallPuffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 11.7, p[6])
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 8.1, 0))
}

/**
 * Archetype (b): Flowering *Hoa Ban* / *Muồng Hoàng Yến* Accent Crown — 9 airy puffs (~9.2m wide).
 */
function buildFloweringCrownGeometry(): THREE.BufferGeometry {
  const chunk = createEmptyChunk()
  const puffs: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    [0.0, 6.1, 0.0, 2.55, 1.8, 2.45, 0.12],
    [-2.05, 5.5, 0.8, 2.2, 1.6, 2.05, 0.04],
    [2.15, 5.6, -0.7, 2.25, 1.65, 2.1, 0.08],
    [0.55, 5.25, 2.05, 2.05, 1.55, 2.0, -0.03],
    [-0.7, 5.35, -1.95, 2.1, 1.58, 2.05, 0.02],
    [-2.25, 4.7, -1.15, 1.8, 1.38, 1.75, -0.08],
    [2.05, 4.8, 1.4, 1.85, 1.42, 1.8, -0.06],
    [-0.8, 6.85, -0.35, 1.95, 1.5, 1.85, 0.15],
    [1.05, 6.65, 0.7, 1.8, 1.42, 1.75, 0.13],
  ]
  puffs.forEach((p, idx) => {
    appendOrganicPuffToChunk(chunk, p[0], p[1], p[2], p[3], p[4], p[5], idx + 24.5, p[6])
  })
  return finalizeNormalTransferredCrownGeometry(chunk, new THREE.Vector3(0, 5.6, 0))
}

/**
 * Sculpted timber trunk with root flare & forked primary limbs (zero bare cylinder sticks).
 */
function buildSculptedTreeTrunkGeometry(height: number, baseRadius: number): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const appendCurvedBranch = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    r0: number,
    r1: number,
    radialSegs: number,
    heightSegs: number
  ): void => {
    const startVert = positions.length / 3
    const pt = new THREE.Vector3()
    const tang = new THREE.Vector3()
    const right = new THREE.Vector3()
    const binorm = new THREE.Vector3()

    for (let j = 0; j <= heightSegs; j++) {
      const t = j / heightSegs
      const omt = 1.0 - t
      pt.set(
        omt * omt * p0.x + 2 * omt * t * p1.x + t * t * p2.x,
        omt * omt * p0.y + 2 * omt * t * p1.y + t * t * p2.y,
        omt * omt * p0.z + 2 * omt * t * p1.z + t * t * p2.z
      )
      tang
        .set(
          2 * omt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
          2 * omt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
          2 * omt * (p1.z - p0.z) + 2 * t * (p2.z - p1.z)
        )
        .normalize()

      right.crossVectors(tang, new THREE.Vector3(0, 0, 1))
      if (right.lengthSq() < 0.01) right.set(1, 0, 0)
      right.normalize()
      binorm.crossVectors(right, tang).normalize()

      const rootFlare = j === 0 ? 1.48 : j === 1 ? 1.18 : 1.0
      const rad = (r0 + (r1 - r0) * t) * rootFlare

      for (let i = 0; i <= radialSegs; i++) {
        const ang = (i / radialSegs) * Math.PI * 2
        const ca = Math.cos(ang)
        const sa = Math.sin(ang)
        const nx = right.x * ca + binorm.x * sa
        const ny = right.y * ca + binorm.y * sa
        const nz = right.z * ca + binorm.z * sa
        positions.push(pt.x + nx * rad, pt.y + ny * rad, pt.z + nz * rad)
        normals.push(nx, ny, nz)
        uvs.push(i / radialSegs, t)
      }
    }

    const rowStride = radialSegs + 1
    for (let j = 0; j < heightSegs; j++) {
      for (let i = 0; i < radialSegs; i++) {
        const a = startVert + j * rowStride + i
        const b = a + 1
        const c = a + rowStride
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
  }

  // Main trunk sunk -0.65m into terrain so steep slopes never expose floating trunk bases
  appendCurvedBranch(
    new THREE.Vector3(0, -0.65, 0),
    new THREE.Vector3(0.16, height * 0.45, -0.1),
    new THREE.Vector3(-0.06, height * 0.86, 0.08),
    baseRadius,
    baseRadius * 0.48,
    7,
    6
  )

  // Three forked primary limbs reaching up into the foliage puffs
  appendCurvedBranch(
    new THREE.Vector3(0.04, height * 0.62, -0.02),
    new THREE.Vector3(-0.9, height * 0.82, 0.42),
    new THREE.Vector3(-1.75, height * 0.98, 0.78),
    baseRadius * 0.46,
    baseRadius * 0.2,
    5,
    4
  )
  appendCurvedBranch(
    new THREE.Vector3(0.02, height * 0.66, 0.02),
    new THREE.Vector3(1.0, height * 0.84, -0.42),
    new THREE.Vector3(1.85, height * 1.0, -0.65),
    baseRadius * 0.44,
    baseRadius * 0.19,
    5,
    4
  )
  appendCurvedBranch(
    new THREE.Vector3(-0.02, height * 0.7, 0.04),
    new THREE.Vector3(0.28, height * 0.88, 0.92),
    new THREE.Vector3(0.45, height * 1.02, 1.6),
    baseRadius * 0.4,
    baseRadius * 0.18,
    5,
    4
  )

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * Archetype (c): Graceful Feathered Bamboo Clumps (`Tre / Nứa`):
 *  - 8 arched segmented culms with node rings + 9 normal-transferred feathery leaf-spray puffs!
 */
function buildBambooGeometries(): {
  culmGeometry: THREE.BufferGeometry
  leafCrownGeometry: THREE.BufferGeometry
} {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const culmCount = 8
  const radialSegs = 6
  const heightSegs = 8

  const leafChunk = createEmptyChunk()

  for (let k = 0; k < culmCount; k++) {
    const angle = (k / culmCount) * Math.PI * 2 + (k % 2) * 0.24
    const baseDist = 0.28 + (k % 3) * 0.2
    const culmH = 7.4 + (k % 3) * 1.15
    const archReach = 2.05 + (k % 2) * 0.78

    const dirX = Math.cos(angle)
    const dirZ = Math.sin(angle)
    const startVert = positions.length / 3

    for (let j = 0; j <= heightSegs; j++) {
      const t = j / heightSegs
      const arch = t * t * archReach
      const cx = dirX * (baseDist + arch)
      const cy = -0.45 + t * culmH - t * t * 0.52
      const cz = dirZ * (baseDist + arch)

      // Subtle bamboo node ring bulge at each segment joint
      const nodeBulge = j > 0 && j < heightSegs ? 1.12 : 1.0
      const rad = 0.095 * (1.0 - t * 0.6) * nodeBulge

      for (let i = 0; i <= radialSegs; i++) {
        const a = (i / radialSegs) * Math.PI * 2
        const nx = Math.cos(a)
        const nz = Math.sin(a)
        positions.push(cx + nx * rad, cy, cz + nz * rad)
        normals.push(nx, 0.15, nz)
        uvs.push(i / radialSegs, t)
      }
    }

    const stride = radialSegs + 1
    for (let j = 0; j < heightSegs; j++) {
      for (let i = 0; i < radialSegs; i++) {
        const a = startVert + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }

    // Add feathery layered bamboo leaf spray puffs along upper arched culms (8 outer + 1 crown top = 9 puffs)
    const tipX = dirX * (baseDist + archReach * 0.88)
    const tipY = culmH * 0.84
    const tipZ = dirZ * (baseDist + archReach * 0.88)
    appendOrganicPuffToChunk(
      leafChunk,
      tipX,
      tipY,
      tipZ,
      2.05,
      1.02,
      1.95,
      30.0 + k * 2.1,
      ((k % 3) - 1) * 0.06
    )
  }

  // Central upper feathery plume puff (total = 9 puffs)
  appendOrganicPuffToChunk(leafChunk, 0.0, 7.85, 0.0, 2.35, 1.15, 2.35, 49.3, 0.1)

  const culmGeometry = new THREE.BufferGeometry()
  culmGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  culmGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  culmGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  culmGeometry.setIndex(indices)
  culmGeometry.computeBoundingSphere()

  const leafCrownGeometry = finalizeNormalTransferredCrownGeometry(
    leafChunk,
    new THREE.Vector3(0, 6.5, 0)
  )

  return { culmGeometry, leafCrownGeometry }
}

/**
 * Archetype (d): Broad-Leaf Banana Palms (`Chuối rừng`):
 *  - Paired pseudostems + 9 radiating arched broad banana fronds with crown-transferred normals!
 */
function buildBananaPalmGeometries(): {
  stemGeometry: THREE.BufferGeometry
  frondCrownGeometry: THREE.BufferGeometry
} {
  const stemPositions: number[] = []
  const stemNormals: number[] = []
  const stemUvs: number[] = []
  const stemIndices: number[] = []

  const stems: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.0, 0.0, 2.85, 0.22],
    [0.62, 0.4, 1.85, 0.15],
  ]

  for (const [ox, oz, sh, sr] of stems) {
    const baseV = stemPositions.length / 3
    const rSegs = 7
    const hSegs = 4
    for (let j = 0; j <= hSegs; j++) {
      const t = j / hSegs
      const y = -0.45 + t * sh
      const r = sr * (1.15 - t * 0.32)
      for (let i = 0; i <= rSegs; i++) {
        const a = (i / rSegs) * Math.PI * 2
        const nx = Math.cos(a)
        const nz = Math.sin(a)
        stemPositions.push(ox + nx * r + t * ox * 0.15, y, oz + nz * r + t * oz * 0.15)
        stemNormals.push(nx, 0.1, nz)
        stemUvs.push(i / rSegs, t)
      }
    }
    const stride = rSegs + 1
    for (let j = 0; j < hSegs; j++) {
      for (let i = 0; i < rSegs; i++) {
        const a = baseV + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        stemIndices.push(a, c, b, b, c, d)
      }
    }
  }

  const stemGeometry = new THREE.BufferGeometry()
  stemGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stemPositions, 3))
  stemGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(stemNormals, 3))
  stemGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(stemUvs, 2))
  stemGeometry.setIndex(stemIndices)
  stemGeometry.computeBoundingSphere()

  const frondChunk = createEmptyChunk()
  const addFrond = (
    originX: number,
    originY: number,
    originZ: number,
    azimuth: number,
    lengthM: number,
    widthM: number,
    archLift: number,
    droopM: number,
    tone: number
  ): void => {
    const startV = frondChunk.positions.length / 3
    const lenSegs = 7
    const widSegs = 2

    const dirX = Math.cos(azimuth)
    const dirZ = Math.sin(azimuth)
    const perpX = -dirZ
    const perpZ = dirX

    for (let j = 0; j <= lenSegs; j++) {
      const u = j / lenSegs
      const reach = u * lengthM
      const y = originY + Math.sin(u * Math.PI * 0.68) * archLift - u * u * droopM
      const notch = j === 4 ? 0.84 : 1.0
      const halfW = widthM * 0.5 * Math.sin(Math.pow(u, 0.72) * Math.PI) * notch

      for (let i = 0; i <= widSegs; i++) {
        const s = (i / widSegs) * 2.0 - 1.0
        const foldDrop = Math.abs(s) * halfW * 0.28
        const px = originX + dirX * reach + perpX * (s * halfW)
        const py = y - foldDrop
        const pz = originZ + dirZ * reach + perpZ * (s * halfW)

        frondChunk.positions.push(px, py, pz)
        frondChunk.normals.push(0, 1, 0)
        frondChunk.uvs.push(0.5 + s * 0.5, u)
        frondChunk.meta.push(0.35 + u * 0.65, u, tone)
      }
    }

    const stride = widSegs + 1
    for (let j = 0; j < lenSegs; j++) {
      for (let i = 0; i < widSegs; i++) {
        const a = startV + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        frondChunk.indices.push(a, b, c, b, d, c)
      }
    }
  }

  for (let f = 0; f < 6; f++) {
    const az = (f / 6) * Math.PI * 2 + (f % 2) * 0.22
    const upper = f % 2 === 0
    addFrond(
      0.0,
      2.45,
      0.0,
      az,
      upper ? 2.85 : 3.2,
      0.88,
      upper ? 1.4 : 0.95,
      upper ? 0.75 : 1.25,
      upper ? 0.08 : -0.04
    )
  }
  for (let f = 0; f < 3; f++) {
    const az = (f / 3) * Math.PI * 2 + 0.55
    addFrond(0.68, 1.5, 0.44, az, 2.05, 0.66, 0.95, 0.62, 0.1)
  }

  const frondCrownGeometry = finalizeNormalTransferredCrownGeometry(
    frondChunk,
    new THREE.Vector3(0.14, 2.3, 0.1)
  )

  return { stemGeometry, frondCrownGeometry }
}

/**
 * Builds a lush 9-blade curved ribbon grass tuft geometry for Ghibli foreground meadows.
 */
function buildRibbonGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const bladeMeta: number[] = [] // [heightFraction, bladeHash]
  const indices: number[] = []

  const bladeCount = 9
  const segs = 4

  for (let b = 0; b < bladeCount; b++) {
    const az = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.41
    const radialOffset = b === 0 ? 0.03 : 0.16 + (b % 3) * 0.12
    const bladeH = 0.64 + ((b * 37) % 5) * 0.11
    const bladeW = 0.105 + (b % 2) * 0.028
    const droop = 0.24 + (b % 3) * 0.1

    const dirX = Math.cos(az)
    const dirZ = Math.sin(az)
    const perpX = -dirZ
    const perpZ = dirX
    const startV = positions.length / 3

    for (let j = 0; j <= segs; j++) {
      const t = j / segs
      const reach = radialOffset + t * t * droop
      const y = -0.05 + t * bladeH * (1.0 - t * 0.08)
      const halfW = bladeW * 0.5 * (1.0 - Math.pow(t, 1.4) * 0.9)

      const nx = dirX * 0.22
      const ny = 0.975
      const nz = dirZ * 0.22

      for (let side = -1; side <= 1; side += 2) {
        const px = dirX * reach + perpX * (side * halfW)
        const pz = dirZ * reach + perpZ * (side * halfW)
        positions.push(px, y, pz)
        normals.push(nx, ny, nz)
        uvs.push(side < 0 ? 0 : 1, t)
        bladeMeta.push(t, (b + 1) * 0.11)
      }
    }

    for (let j = 0; j < segs; j++) {
      const a = startV + j * 2
      const b1 = a + 1
      const c = a + 2
      const d = a + 3
      indices.push(a, b1, c, b1, d, c)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setAttribute('aBladeMeta', new THREE.Float32BufferAttribute(bladeMeta, 2))
  geom.setIndex(indices)
  geom.computeBoundingSphere()
  return geom
}

/**
 * Custom Painterly Normal-Transferred Canopy Material:
 *  - Coherent traveling wind sway (`GHIBLI_WIND_GLSL`)
 *  - Interior `contactAO` (`#22422d`)
 *  - Backlit warm chartreuse `foliageSSS` (`#b9e35b` / soft blossom glow)
 *  - Warm apricot terminator + cool cobalt shadow lift + dual-tone `valleyMist` / `mieScatter`
 */
function createPainterlyCanopyMaterial(
  sharedUniforms: GhibliShaderUniforms,
  options: {
    name: string
    isBlossom?: boolean
    doubleSided?: boolean
    swayScale?: number
  }
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.01,
    side: options.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    fog: false,
    name: options.name,
  })

  const swayScale = options.swayScale ?? 1.0
  const isBlossom = options.isBlossom ?? false

  mat.customProgramCacheKey = () =>
    `nahang_painterly_canopy_v3_${isBlossom ? 'blossom' : 'leaf'}_${options.doubleSided ? '2s' : '1s'}`

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uSwayScale = { value: swayScale }
    shader.uniforms.uIsBlossom = { value: isBlossom ? 1.0 : 0.0 }
    shader.uniforms.uColInteriorAO = {
      value: new THREE.Color(isBlossom ? '#8f5e84' : '#2a6e6d'),
    }
    shader.uniforms.uColFoliageSSS = {
      value: new THREE.Color(isBlossom ? '#ffe6f0' : '#c8eb59'),
    }
    shader.uniforms.uColSunlitRim = {
      value: new THREE.Color(isBlossom ? '#fff7fb' : '#b8dc56'),
    }
    shader.uniforms.uColUndersideWrap = {
      value: new THREE.Color(isBlossom ? '#7c6fa8' : '#2a6e6d'),
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec3 aCrownMeta;
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec3 vCrownMeta;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        uniform float uSwayScale;
        ${GHIBLI_WIND_GLSL}
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        {
          vec3 instOrigin = vec3(0.0);
          #ifdef USE_INSTANCING
            instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #endif
          vec3 worldAnchor = (modelMatrix * vec4(instOrigin, 1.0)).xyz;
          float gust = sampleTravelingWindGust(worldAnchor.xz, uTime, uWindDir, uWindStrength);
          float heightWeight = smoothstep(0.8, 8.0, transformed.y);
          vec2 wDir = normalize(uWindDir + vec2(0.0001));
          float flutter = sin(uTime * 3.6 + dot(transformed.xz, vec2(1.7, -1.3)) + worldAnchor.x * 0.25) * 0.08 * aCrownMeta.y;

          transformed.x += (wDir.x * gust * 0.58 * heightWeight + normal.x * flutter) * uSwayScale;
          transformed.z += (wDir.y * gust * 0.58 * heightWeight + normal.z * flutter) * uSwayScale;
          transformed.y -= gust * 0.09 * heightWeight * uSwayScale;
        }
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 ghibliLocalPos = vec4(transformed, 1.0);
        vec3 ghibliLocalNormal = objectNormal;
        #ifdef USE_INSTANCING
          ghibliLocalPos = instanceMatrix * ghibliLocalPos;
          ghibliLocalNormal = mat3(instanceMatrix) * ghibliLocalNormal;
        #endif
        vGhibliWorldPos = (modelMatrix * ghibliLocalPos).xyz;
        vGhibliWorldNormal = normalize(mat3(modelMatrix) * ghibliLocalNormal);
        vCrownMeta = aCrownMeta;
        `
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec3 vCrownMeta;
        uniform float uIsBlossom;
        uniform vec3 uColInteriorAO;
        uniform vec3 uColFoliageSSS;
        uniform vec3 uColSunlitRim;
        uniform vec3 uColUndersideWrap;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float contactAO = clamp(vCrownMeta.x, 0.0, 1.0);
          float puffTone = vCrownMeta.z;
          vec3 nCrown = normalize(vGhibliWorldNormal);

          // Multi-scale painterly gouache bristle-brush leaf dabs so puffs read as hand-dabbed clusters
          float leafCluster = ghibliFbm2D(vGhibliWorldPos.xz * 0.56 + vec2(vGhibliWorldPos.y * 0.62));
          float leafBrush = ghibliBrushGrain(vGhibliWorldPos.xz * 0.92 + vec2(-vGhibliWorldPos.y * 0.54));
          float dabStep = smoothstep(0.32, 0.68, leafCluster + (leafBrush - 0.5) * 0.28);
          vec3 col = diffuseColor.rgb * (0.88 + 0.24 * dabStep + puffTone * 0.85);

          // Radiant lime-gold sunlit crown tops (#b8dc56)
          float topSun = smoothstep(-0.08, 0.72, nCrown.y);
          col = mix(col, mix(col, uColSunlitRim, 0.52), topSun * contactAO * (0.58 + 0.35 * dabStep));

          // Cool viridian-teal underside wrap (#2a6e6d) — eliminates dark olive/brown canopy bellies!
          float underBelly = smoothstep(0.24, -0.58, nCrown.y);
          col = mix(col, mix(col, uColUndersideWrap, 0.58), underBelly * 0.68);

          // Luminous cool viridian-teal interior contactAO (#2a6e6d)
          col = mix(uColInteriorAO, col, smoothstep(0.0, 0.82, contactAO));
          col *= mix(1.0, 0.85, uWetness * 0.65);
          diffuseColor.rgb = col;
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(vGhibliWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          float contactAO = clamp(vCrownMeta.x, 0.0, 1.0);
          float rimExposure = clamp(vCrownMeta.y, 0.0, 1.0);
          vec3 sunDir = normalize(uSunDirection);
          float ndl = dot(normalW, sunDir);

          // 1. Lift cast shadows on foliage toward cool cerulean-teal (#2a6e6d / #357482)
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.70
          );

          // 2. Crisp Kazuo Oga golden-lime cel-gouache sunlit crown highlight (NO muddy orange terminator on leaves!)
          float celCrown = smoothstep(0.14, 0.56, ndl) * uDayFactor;
          vec3 crownHighlight = mix(uColSunlitRim, uSunColor, 0.35) * diffuseColor.rgb * celCrown * 0.28;
          outgoingLight += crownHighlight;

          // 3. Generous sky-hemisphere cool viridian-teal wrap fill on canopy undersides (NEVER dark brown/black!)
          float shadeWrap = smoothstep(0.32, -0.45, ndl);
          float bellyWrap = smoothstep(0.28, -0.55, normalW.y);
          vec3 skyTealFill = mix(uColUndersideWrap, mix(uSkyZenithColor, uSkyHorizonColor, 0.35), 0.36);
          float wrapStrength = mix(0.08, 0.28, uDayFactor) * max(shadeWrap, bellyWrap * 0.85);
          outgoingLight += skyTealFill * (0.36 + 0.64 * diffuseColor.rgb) * wrapStrength;

          // 4. Backlit warm chartreuse foliageSSS (#c8eb59) when viewing canopy toward the sun
          vec3 viewToCam = normalize(cameraPosition - vGhibliWorldPos);
          float backScatter = pow(max(dot(viewToCam, -sunDir), 0.0), 2.0);
          float grazRim = pow(1.0 - abs(dot(normalW, viewToCam)), 2.1) * max(ndl * 0.5 + 0.5, 0.0);
          float sssWeight = (backScatter * (0.38 + 0.62 * rimExposure) + grazRim * 0.30) * uDayFactor * (0.42 + 0.58 * contactAO);
          outgoingLight += uColFoliageSSS * sssWeight * mix(0.42, 0.28, uIsBlossom);

          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);
        }
        #include <opaque_fragment>
        `
      )
  }

  return mat
}

/**
 * Self-contained wind-swaying gouache material for bamboo culms (`Tre / Nứa`) & banana stems.
 * Explicitly binds & declares `uTime`, `uWindDir`, `uWindStrength`, and `GHIBLI_WIND_GLSL` in vertex
 * shader and `GHIBLI_COMMON_GLSL` in fragment shader (zero chained `onBeforeCompile` hazards!).
 */
function createBambooCulmMaterial(
  sharedUniforms: GhibliShaderUniforms
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.79,
    metalness: 0.02,
    fog: false,
    name: 'NaHangBambooCulmGouache',
  })

  mat.customProgramCacheKey = () => 'nahang_bamboo_culm_wind_v2'

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        ${GHIBLI_WIND_GLSL}
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        {
          vec3 instOrigin = vec3(0.0);
          #ifdef USE_INSTANCING
            instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #endif
          vec3 worldAnchor = (modelMatrix * vec4(instOrigin, 1.0)).xyz;
          float gust = sampleTravelingWindGust(worldAnchor.xz, uTime, uWindDir, uWindStrength);
          float hWeight = smoothstep(0.4, 7.6, transformed.y);
          vec2 wDir = normalize(uWindDir + vec2(0.0001));
          transformed.x += wDir.x * gust * 0.62 * hWeight;
          transformed.z += wDir.y * gust * 0.62 * hWeight;
        }
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 ghibliLocalPos = vec4(transformed, 1.0);
        vec3 ghibliLocalNormal = objectNormal;
        #ifdef USE_INSTANCING
          ghibliLocalPos = instanceMatrix * ghibliLocalPos;
          ghibliLocalNormal = mat3(instanceMatrix) * ghibliLocalNormal;
        #endif
        vGhibliWorldPos = (modelMatrix * ghibliLocalPos).xyz;
        vGhibliWorldNormal = normalize(mat3(modelMatrix) * ghibliLocalNormal);
        `
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float culmGrain = ghibliBrushGrain(vGhibliWorldPos.xz * 1.1 + vec2(vGhibliWorldPos.y * 0.85));
          diffuseColor.rgb *= (0.92 + 0.16 * culmGrain) * mix(1.0, 0.84, uWetness * 0.7);
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(vGhibliWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            0.18,
            0.25
          );
          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);
        }
        #include <opaque_fragment>
        `
      )
  }

  return mat
}

/**
 * Ground-Blended Ribbon Grass Meadow Shader:
 *  - Brightened root (`* 1.08`) melts warmly into sunlit sage/ochre meadow shader (zero dark stipple!)
 *  - Tips glow warm sunlit sage-straw (`#a2c868` / `#d6c272`)
 *  - Traveling hillside wind waves (`sampleTravelingWindGust`) ripple smoothly across clearings!
 */
function createRibbonGrassMaterial(
  sharedUniforms: GhibliShaderUniforms
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.01,
    side: THREE.DoubleSide,
    fog: false,
    name: 'NaHangRibbonGrassMeadowGouache',
  })

  mat.customProgramCacheKey = () => 'nahang_ribbon_grass_meadow_v3'

  mat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    bindSharedGhibliUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uColTipSage = { value: new THREE.Color('#bae055') }
    shader.uniforms.uColTipGold = { value: new THREE.Color('#f2dd66') }
    shader.uniforms.uColWildflowerTip = { value: new THREE.Color('#fff5b5') }
    shader.uniforms.uColGrassSSS = {
      value: new THREE.Color('#ccf05b'),
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec2 aBladeMeta;
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec2 vBladeMeta;
        varying float vWindGust;
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        ${GHIBLI_WIND_GLSL}
        `
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        #include <beginnormal_vertex>
        // Align grass lighting normal smoothly upward so blades share exact ground luminance (zero dark stipple!)
        objectNormal = normalize(vec3(objectNormal.x * 0.14, 0.99, objectNormal.z * 0.14));
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        {
          vec3 instOrigin = vec3(0.0);
          #ifdef USE_INSTANCING
            instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #endif
          vec3 worldAnchor = (modelMatrix * vec4(instOrigin, 1.0)).xyz;
          float gust = sampleTravelingWindGust(worldAnchor.xz, uTime, uWindDir, uWindStrength);
          float bend = aBladeMeta.x * aBladeMeta.x;
          vec2 wDir = normalize(uWindDir + vec2(0.0001));
          float bladeFlutter = sin(uTime * 5.2 + aBladeMeta.y * 19.0 + worldAnchor.x * 0.5) * 0.05 * bend;

          transformed.x += wDir.x * gust * 0.52 * bend + bladeFlutter;
          transformed.z += wDir.y * gust * 0.52 * bend - bladeFlutter * 0.6;
          transformed.y -= gust * 0.12 * bend;
          vWindGust = gust;
        }
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        vec4 ghibliLocalPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ghibliLocalPos = instanceMatrix * ghibliLocalPos;
        #endif
        vGhibliWorldPos = (modelMatrix * ghibliLocalPos).xyz;
        vGhibliWorldNormal = vec3(0.0, 1.0, 0.0);
        vBladeMeta = aBladeMeta;
        `
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vGhibliWorldPos;
        varying vec3 vGhibliWorldNormal;
        varying vec2 vBladeMeta;
        varying float vWindGust;
        uniform vec3 uColTipSage;
        uniform vec3 uColTipGold;
        uniform vec3 uColWildflowerTip;
        uniform vec3 uColGrassSSS;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          float h = clamp(vBladeMeta.x, 0.0, 1.0);
          // Ground-matched base melts seamlessly into upgraded TerrainShader greens; tips catch warm golden sunlight!
          vec3 warmBase = diffuseColor.rgb * 1.06;
          vec3 tipCol = mix(uColTipSage, uColTipGold, clamp(vBladeMeta.y * 0.78, 0.0, 0.68));
          // Occasional sunlit butter-cream wildflower tip accents
          float flowerTip = step(0.84, vBladeMeta.y) * smoothstep(0.72, 0.98, h);
          tipCol = mix(tipCol, uColWildflowerTip, flowerTip * 0.82);

          vec3 bladeCol = mix(warmBase, mix(warmBase, tipCol, 0.72), smoothstep(0.05, 0.96, h));
          // Traveling wind gust wave brightens bent sunlit grass crests across the clearing!
          bladeCol *= 1.0 + clamp(vWindGust - 0.20, 0.0, 0.90) * h * 0.30 * uDayFactor;
          diffuseColor.rgb = bladeCol * mix(1.0, 0.86, uWetness * 0.65);
        }
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 normalW = normalize(vGhibliWorldNormal);
          // Match cast tree/cliff shadows on grass tufts to terrain's cool cerulean-teal shadow wash!
          outgoingLight = applyGhibliCastShadowCoolTint(
            outgoingLight,
            reflectedLight.directDiffuse,
            diffuseColor.rgb,
            0.74
          );
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            normalW,
            vGhibliWorldPos,
            diffuseColor.rgb,
            0.22,
            0.28
          );
          vec3 viewToCam = normalize(cameraPosition - vGhibliWorldPos);
          float backSun = pow(max(dot(viewToCam, -normalize(uSunDirection)), 0.0), 2.0);
          outgoingLight += uColGrassSSS * backSun * vBladeMeta.x * 0.32 * uDayFactor;
          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vGhibliWorldPos, 1.0);
        }
        #include <opaque_fragment>
        `
      )
  }

  return mat
}

function buildDefaultMeadowClearings(
  worldWidthM: number,
  worldDepthM: number
): MeadowClearingZone[] {
  const sx = worldWidthM / 1440.0
  const sz = worldDepthM / 1120.0
  const scaleR = 0.5 * (sx + sz)

  return [
    {
      id: 'la_ca_quan_riverside_lawn',
      center: [-395 * sx, 285 * sz],
      innerRadiusM: 54 * scaleR,
      outerRadiusM: 92 * scaleR,
      grassDensity: 1.35,
    },
    {
      id: 'na_hang_camping_meadow',
      center: [-485 * sx, 368 * sz],
      innerRadiusM: 58 * scaleR,
      outerRadiusM: 98 * scaleR,
      grassDensity: 1.3,
    },
    {
      id: 'dividing_mole_and_tailrace_lawn',
      center: [-168 * sx, 138 * sz],
      innerRadiusM: 46 * scaleR,
      outerRadiusM: 78 * scaleR,
      grassDensity: 1.25,
    },
    {
      id: 'south_bank_meadow_terrace',
      center: [-18 * sx, 196 * sz],
      innerRadiusM: 58 * scaleR,
      outerRadiusM: 98 * scaleR,
      grassDensity: 1.3,
    },
    {
      id: 'dam_se_overlook_meadow',
      center: [315 * sx, 185 * sz],
      innerRadiusM: 44 * scaleR,
      outerRadiusM: 76 * scaleR,
      grassDensity: 1.2,
    },
    {
      id: 'nw_foothill_homestead_clearing',
      center: [-310 * sx, -110 * sz],
      innerRadiusM: 42 * scaleR,
      outerRadiusM: 74 * scaleR,
      grassDensity: 1.15,
    },
  ]
}

function evaluateClearingFactor(
  x: number,
  z: number,
  clearings: ReadonlyArray<MeadowClearingZone>
): { clearingOpenness: number; marginBand: number; grassBoost: number } {
  let maxOpen = 0.0
  let maxMargin = 0.0
  let maxGrass = 0.0

  for (let i = 0; i < clearings.length; i++) {
    const c = clearings[i]
    const dist = Math.hypot(x - c.center[0], z - c.center[1])
    if (dist >= c.outerRadiusM) continue

    const t = Math.max(
      0.0,
      Math.min(1.0, (dist - c.innerRadiusM) / Math.max(1.0, c.outerRadiusM - c.innerRadiusM))
    )
    const smoothOpen = 1.0 - t * t * (3.0 - 2.0 * t)
    if (smoothOpen > maxOpen) maxOpen = smoothOpen

    const margin = Math.sin(t * Math.PI)
    if (margin > maxMargin) maxMargin = margin

    const g = (c.grassDensity ?? 1.0) * (0.35 + 0.65 * smoothOpen)
    if (g > maxGrass) maxGrass = g
  }

  return { clearingOpenness: maxOpen, marginBand: maxMargin, grassBoost: maxGrass }
}

const DIAG_INV_SQRT2 = Math.SQRT1_2

function isInsideCourtyardOverlay(
  x: number,
  z: number,
  courtyards: ForestsAndMeadowsOptions['courtyards'],
  padM: number
): boolean {
  if (!courtyards) return false
  for (let i = 0; i < courtyards.length; i++) {
    const cy = courtyards[i]
    const dx = x - cy.center[0]
    const dz = z - cy.center[1]
    const maxR = Math.max(cy.radiiM[0], cy.radiiM[1]) + padM
    if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) continue
    const rot = cy.rotationRad ?? 0
    const c = Math.cos(rot)
    const s = Math.sin(rot)
    const lx = dx * c + dz * s
    const lz = -dx * s + dz * c
    const rx = Math.max(1.0, cy.radiiM[0] + padM)
    const rz = Math.max(1.0, cy.radiiM[1] + padM)
    if ((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1.0) {
      return true
    }
  }
  return false
}

function isClearOfWaterAndStructures(
  terrain: NaHangTerrainAccess,
  x: number,
  z: number,
  waterPadM: number,
  structPadM: number,
  courtyards?: ForestsAndMeadowsOptions['courtyards']
): boolean {
  const wd = waterPadM * DIAG_INV_SQRT2
  if (
    terrain.isReservoirWater(x, z) ||
    terrain.isTailraceWater(x, z) ||
    terrain.isReservoirWater(x + waterPadM, z) ||
    terrain.isReservoirWater(x - waterPadM, z) ||
    terrain.isReservoirWater(x, z + waterPadM) ||
    terrain.isReservoirWater(x, z - waterPadM) ||
    terrain.isReservoirWater(x + wd, z + wd) ||
    terrain.isReservoirWater(x - wd, z + wd) ||
    terrain.isReservoirWater(x + wd, z - wd) ||
    terrain.isReservoirWater(x - wd, z - wd) ||
    terrain.isTailraceWater(x + waterPadM, z) ||
    terrain.isTailraceWater(x - waterPadM, z) ||
    terrain.isTailraceWater(x, z + waterPadM) ||
    terrain.isTailraceWater(x, z - waterPadM) ||
    terrain.isTailraceWater(x + wd, z + wd) ||
    terrain.isTailraceWater(x - wd, z + wd) ||
    terrain.isTailraceWater(x + wd, z - wd) ||
    terrain.isTailraceWater(x - wd, z - wd)
  ) {
    return false
  }

  if (isInsideCourtyardOverlay(x, z, courtyards, structPadM * 0.65)) {
    return false
  }

  const checkStruct = terrain.isStructureFootprint
  if (checkStruct) {
    const sd = structPadM * DIAG_INV_SQRT2
    if (
      checkStruct(x, z) ||
      checkStruct(x + structPadM, z) ||
      checkStruct(x - structPadM, z) ||
      checkStruct(x, z + structPadM) ||
      checkStruct(x, z - structPadM) ||
      checkStruct(x + sd, z + sd) ||
      checkStruct(x - sd, z + sd) ||
      checkStruct(x + sd, z - sd) ||
      checkStruct(x - sd, z - sd)
    ) {
      return false
    }

    // Inner half-radius ring prevents narrow workshops, pylons, or 220kV corridors from slipping between center & outer probes
    if (structPadM > 3.2) {
      const mid = structPadM * 0.48
      const md = mid * DIAG_INV_SQRT2
      if (
        checkStruct(x + mid, z) ||
        checkStruct(x - mid, z) ||
        checkStruct(x, z + mid) ||
        checkStruct(x, z - mid) ||
        checkStruct(x + md, z + md) ||
        checkStruct(x - md, z + md) ||
        checkStruct(x + md, z - md) ||
        checkStruct(x - md, z - md)
      ) {
        return false
      }
    }
  }

  return true
}

interface InstanceTransformColor {
  x: number
  y: number
  z: number
  yaw: number
  tiltX: number
  tiltZ: number
  scaleXZ: number
  scaleY: number
  r: number
  g: number
  b: number
}

function populateInstancedMesh(
  geom: THREE.BufferGeometry,
  mat: THREE.Material,
  items: ReadonlyArray<InstanceTransformColor>,
  name: string,
  castShadow: boolean
): THREE.InstancedMesh {
  const count = Math.max(1, items.length)
  const mesh = new THREE.InstancedMesh(geom, mat, count)
  mesh.name = name
  mesh.castShadow = castShadow
  mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false

  if (items.length === 0) {
    mesh.count = 0
    mesh.visible = false
    return mesh
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    _tmpPos.set(it.x, it.y, it.z)
    _tmpEuler.set(it.tiltX, it.yaw, it.tiltZ)
    _tmpQuat.setFromEuler(_tmpEuler)
    _tmpScale.set(it.scaleXZ, it.scaleY, it.scaleXZ)
    _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale)
    mesh.setMatrixAt(i, _tmpMatrix)
    _tmpColor.setRGB(it.r, it.g, it.b)
    mesh.setColorAt(i, _tmpColor)
  }

  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.updateMatrix()
  return mesh
}

/**
 * Builds the Studio Ghibli / Kazuo Oga Na Hang Forests, Bamboo Groves, Banana Palms,
 * Flowering *Hoa Ban* / *Muồng Hoàng Yến* Accents, and Ground-Matched Ribbon Grass Meadows.
 */
export function createNaHangForestsAndMeadows(
  options: ForestsAndMeadowsOptions
): ForestsAndMeadowsSystem {
  const { terrain, sharedUniforms, courtyards } = options
  const clearings =
    options.meadowClearings ?? buildDefaultMeadowClearings(terrain.worldWidthM, terrain.worldDepthM)
  const maxGrassTufts = options.maxGrassTufts ?? 14000

  // Upgraded multi-hue Kazuo Oga Northern Vietnam botanical palette in linear space
  const colLimeGold = new THREE.Color('#b8dc56')
  const colSpringCanopy = new THREE.Color('#84c74c')
  const colLushEmerald = new THREE.Color('#469e4d')
  const colCoolViridian = new THREE.Color('#2b855d')
  const colSauSauAmber = new THREE.Color('#e8b442')
  const colSauSauCopper = new THREE.Color('#db8d3a')
  const colBambooJade = new THREE.Color('#54bd64')
  const colAgedBamboo = new THREE.Color('#b5b864')
  const colBananaEmerald = new THREE.Color('#5cc24e')
  const colHoaBan = new THREE.Color('#f59ec0')
  const colHoaBanIvory = new THREE.Color('#ffe8f1')
  const colMuongGold = new THREE.Color('#f5cf4e')
  const colWarmTimber = new THREE.Color('#7a5b47')
  const colDarkTimber = new THREE.Color('#4d3c34')

  const broadleafAList: InstanceTransformColor[] = []
  const broadleafBList: InstanceTransformColor[] = []
  const trunkAList: InstanceTransformColor[] = []
  const trunkBList: InstanceTransformColor[] = []
  const floweringList: InstanceTransformColor[] = []
  const floweringTrunkList: InstanceTransformColor[] = []
  const bambooLeafList: InstanceTransformColor[] = []
  const bambooCulmList: InstanceTransformColor[] = []
  const bananaFrondList: InstanceTransformColor[] = []
  const bananaStemList: InstanceTransformColor[] = []

  const halfW = terrain.worldWidthM * 0.5 - 14.0
  const halfD = terrain.worldDepthM * 0.5 - 14.0
  const spanX = halfW * 2.0
  const spanZ = halfD * 2.0

  // 1. Halton (2, 3) Quasi-Random Multi-Tier Tropical Forest & Margin Placement
  //    Target: ~2,700-3,300 overlapping 10m-22m canopies across forested hills & the eastern island!
  const treeCandidates = 13500
  const maxTotalTrees = 3250
  let totalTreesPlaced = 0

  for (let idx = 1; idx <= treeCandidates && totalTreesPlaced < maxTotalTrees; idx++) {
    const x = -halfW + halton(idx, 2) * spanX
    const z = -halfD + halton(idx, 3) * spanZ

    // Strict >= 10.0m road clearance & 100% 8-directional water + structure/pylon/courtyard clearance!
    const roadDist = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (roadDist < 10.0) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 4.8, 10.2, courtyards)) continue

    const y = terrain.getTerrainHeight(x, z)
    if (y < terrain.tailraceWaterY + 1.4) continue
    // Extra dam-crest highway corridor buffer (>= 14.5m clear of elevated crest roads)
    if (roadDist < 14.5 && y >= terrain.reservoirWaterY + 2.5) continue

    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    const slope = 1.0 - Math.max(0.0, Math.min(1.0, n.y))
    if (slope > 0.64) continue

    const biome = terrain.getBiomeSample(x, z)
    // Reject bare concrete spillway chute, rockfill dam slope, gravel pads, and built courtyards
    if (biome.built > 0.16 || biome.rock > 0.54) continue
    if (biome.ndvi < 0.38 || (biome.ndvi < 0.44 && biome.forest < 0.38)) continue

    const { clearingOpenness, marginBand } = evaluateClearingFactor(x, z, clearings)
    if (clearingOpenness > 0.62) continue

    const h1 = hash11(idx * 1.73 + 13.1)
    const h2 = hash11(idx * 3.19 + 47.7)

    // Ecological grove clustering: blankets real forested ridges & eastern reservoir island in lush continuous canopy
    const groveMacro = sampleCpuGouacheFbm(x * 0.011 + 2.5, z * 0.011 - 6.2)
    const forestAffinity =
      biome.forest * 0.68 +
      Math.max(0.0, (biome.ndvi - 0.36) * 0.85) +
      groveMacro * 0.42 -
      clearingOpenness * 0.85

    const nearTailraceBank = y < terrain.tailraceWaterY + 13.5
    const nearReservoirBank =
      y >= terrain.reservoirWaterY + 0.8 && y < terrain.reservoirWaterY + 11.0

    const yaw = h1 * Math.PI * 2.0
    const tiltX = (h2 - 0.5) * 0.08
    const tiltZ = (h1 - 0.5) * 0.08

    // (c) Graceful Feathered Bamboo Clumps (`Tre / Nứa`) along riverbanks, island coves & grove margins
    if (
      (nearTailraceBank || nearReservoirBank || marginBand > 0.45) &&
      h1 > 0.62 &&
      slope < 0.46 &&
      bambooLeafList.length < 320
    ) {
      const sc = 0.95 + h2 * 0.52 // ~8m-12.5m wide feathery clump
      _tmpColor.copy(colBambooJade).lerp(colLimeGold, h1 * 0.48)
      bambooLeafList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc * (0.94 + h1 * 0.16),
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      })
      _tmpColor2.copy(colBambooJade).lerp(colAgedBamboo, 0.42 + h2 * 0.35)
      bambooCulmList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc * (0.94 + h1 * 0.16),
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      })
      totalTreesPlaced++
      continue
    }

    // (d) Broad-Leaf Banana Palms (`Chuối rừng`) in damp ravines, village edges & lower slopes
    if (
      (nearTailraceBank || marginBand > 0.42) &&
      h2 > 0.72 &&
      slope < 0.38 &&
      bananaFrondList.length < 180
    ) {
      const sc = 0.95 + h1 * 0.48
      _tmpColor.copy(colBananaEmerald).lerp(colLimeGold, 0.18 + h1 * 0.34)
      bananaFrondList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc,
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      })
      _tmpColor2.copy(colBambooJade).lerp(colAgedBamboo, 0.3)
      bananaStemList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc,
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      })
      totalTreesPlaced++
      continue
    }

    // (b) Flowering *Hoa Ban* (`#f59ec0`) & *Muồng Hoàng Yến* (`#f5cf4e`) accent trees along forest margins & viewpoints
    if (
      (marginBand > 0.32 || (forestAffinity > 0.45 && h2 > 0.86)) &&
      h1 > 0.54 &&
      slope < 0.46 &&
      floweringList.length < 210
    ) {
      const sc = 1.02 + h2 * 0.54 // ~9.5m-14.4m wide blossom crown
      const isHoaBan = h2 > 0.36
      if (isHoaBan) {
        _tmpColor.copy(colHoaBan).lerp(colHoaBanIvory, Math.max(0.0, (h1 - 0.45) * 0.65))
      } else {
        _tmpColor.copy(colMuongGold).lerp(colLimeGold, 0.1)
      }
      floweringList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc,
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      })
      _tmpColor2.copy(colWarmTimber).lerp(colDarkTimber, 0.35)
      floweringTrunkList.push({
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc,
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      })
      totalTreesPlaced++
      continue
    }

    // (a) Dense Interlocking Tropical Broadleaf Groves (`Chò chỉ / Nghiến`) on ridges, gorge slopes & eastern island!
    if (forestAffinity > 0.44 && h1 < Math.min(0.95, (forestAffinity - 0.32) * 1.45)) {
      // Generous 1.0x..1.92x scale -> 10.5m..21.8m wide overlapping multi-puff canopies!
      const sc = 1.0 + Math.min(0.92, (forestAffinity - 0.44) * 0.82 + h2 * 0.52)
      const tallVariant = h2 + slope * 0.3 > 0.58

      // Multi-hue Kazuo Oga botanical tapestry: lime-gold tops, lush emerald midtones, cool viridian depth,
      // plus warm golden-amber Northern Vietnam *Sau sau* (Liquidambar formosana) accent crowns!
      const sauSauRoll = hash11(idx * 5.47 + 91.3)
      if (sauSauRoll > 0.91 && (marginBand > 0.18 || y - terrain.tailraceWaterY > 18.0)) {
        _tmpColor.copy(colSauSauAmber).lerp(colSauSauCopper, h2 * 0.55)
      } else if (h1 > 0.72) {
        _tmpColor.copy(colSpringCanopy).lerp(colLimeGold, 0.32 + h2 * 0.52)
      } else if (h1 > 0.34) {
        _tmpColor.copy(colLushEmerald).lerp(colSpringCanopy, 0.28 + h2 * 0.52)
      } else {
        _tmpColor.copy(colLushEmerald).lerp(colCoolViridian, 0.38 + (1.0 - h2) * 0.42)
      }

      _tmpColor2.copy(colWarmTimber).lerp(colDarkTimber, h2 * 0.55)

      const entry: InstanceTransformColor = {
        x,
        y,
        z,
        yaw,
        tiltX,
        tiltZ,
        scaleXZ: sc,
        scaleY: sc * (0.92 + h1 * 0.2),
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      }
      const trunkEntry: InstanceTransformColor = {
        ...entry,
        r: _tmpColor2.r,
        g: _tmpColor2.g,
        b: _tmpColor2.b,
      }

      if (tallVariant) {
        broadleafBList.push(entry)
        trunkBList.push(trunkEntry)
      } else {
        broadleafAList.push(entry)
        trunkAList.push(trunkEntry)
      }
      totalTreesPlaced++
    }
  }

  // 2. Organic Halton-Sampled Ground-Matched Ribbon Grass Meadows (ZERO Grid Rows, ZERO Dark Stipple!)
  const grassList: InstanceTransformColor[] = []

  // Pass A: Dense organic Halton scatter inside each focal sunlit meadow clearing
  let haltonSeed = 1
  for (let cIdx = 0; cIdx < clearings.length && grassList.length < maxGrassTufts; cIdx++) {
    const zone = clearings[cIdx]
    const rMax = zone.outerRadiusM * 0.96
    const areaSamples = Math.round(rMax * rMax * 0.48 * (zone.grassDensity ?? 1.0))

    for (let s = 0; s < areaSamples && grassList.length < maxGrassTufts; s++, haltonSeed++) {
      const ux = halton(haltonSeed, 2) * 2.0 - 1.0
      const uz = halton(haltonSeed, 3) * 2.0 - 1.0
      const dx = ux * rMax
      const dz = uz * rMax
      const dist = Math.hypot(dx, dz)
      if (dist > rMax) continue

      const x = zone.center[0] + dx
      const z = zone.center[1] + dz
      if (Math.abs(x) > halfW || Math.abs(z) > halfD) continue

      const r1 = hash11(haltonSeed * 2.17 + 5.3)
      const r2 = hash11(haltonSeed * 4.91 + 19.7)

      // Organic patchiness + smooth radial feather at clearing edge
      const patchFbm = sampleCpuGouacheFbm(x * 0.045 + 3.1, z * 0.045 - 2.7)
      const edgeT = Math.max(
        0.0,
        (dist - zone.innerRadiusM * 0.8) / Math.max(1.0, rMax - zone.innerRadiusM * 0.8)
      )
      const keepProb = (1.0 - edgeT * edgeT) * (0.55 + 0.55 * patchFbm)
      if (r1 > keepProb) continue

      const grassRoadDistA = terrain.getRoadDistance?.(x, z) ?? 999.0
      if (grassRoadDistA < 5.6) continue
      if (!isClearOfWaterAndStructures(terrain, x, z, 2.0, 2.4, courtyards)) continue

      const y = terrain.getTerrainHeight(x, z)
      if (y < terrain.tailraceWaterY + 0.45) continue
      if (grassRoadDistA < 14.5 && y >= terrain.reservoirWaterY + 2.5) continue

      const n = terrain.getTerrainNormal(x, z, _tmpNormal)
      if (1.0 - n.y > 0.42) continue

      const biome = terrain.getBiomeSample(x, z)
      if (biome.rock > 0.42 || biome.built > 0.2) continue

      computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)

      const edgeTaper = 1.0 - edgeT * 0.36
      const tuftScale = (0.95 + r2 * 0.72) * edgeTaper
      grassList.push({
        x,
        y,
        z,
        yaw: r1 * Math.PI * 2.0,
        tiltX: n.z * 0.3,
        tiltZ: -n.x * 0.3,
        scaleXZ: tuftScale * 1.32,
        scaleY: tuftScale * (0.96 + r1 * 0.42),
        r: _tmpColor.r,
        g: _tmpColor.g,
        b: _tmpColor.b,
      })
    }
  }

  // Pass B: Cohesive Halton meadow drifts across natural sunlit grassy benches (never a regular grid!)
  const driftCandidates = 18000
  for (let k = 1; k <= driftCandidates && grassList.length < maxGrassTufts; k++, haltonSeed++) {
    const x = -halfW + halton(haltonSeed, 2) * spanX
    const z = -halfD + halton(haltonSeed, 3) * spanZ

    const patchVal = sampleCpuGouacheFbm(x * 0.028 + 11.4, z * 0.028 - 7.9)
    if (patchVal < 0.52) continue

    const r1 = hash11(haltonSeed * 1.63 + 9.2)
    if (r1 > (patchVal - 0.48) * 2.4) continue

    const grassRoadDistB = terrain.getRoadDistance?.(x, z) ?? 999.0
    if (grassRoadDistB < 6.4) continue
    if (!isClearOfWaterAndStructures(terrain, x, z, 2.2, 3.2, courtyards)) continue

    const biome = terrain.getBiomeSample(x, z)
    if (biome.meadow < 0.34 || biome.ndvi < 0.34 || biome.rock > 0.4 || biome.built > 0.18) continue

    const y = terrain.getTerrainHeight(x, z)
    if (y < terrain.tailraceWaterY + 0.5) continue
    if (grassRoadDistB < 14.5 && y >= terrain.reservoirWaterY + 2.5) continue
    const n = terrain.getTerrainNormal(x, z, _tmpNormal)
    if (1.0 - n.y > 0.34) continue

    computeGhibliMeadowBaseColor(terrain, x, z, _tmpColor)
    const r2 = hash11(haltonSeed * 3.71 + 2.8)
    const sc = 0.8 + r2 * 0.58
    grassList.push({
      x,
      y,
      z,
      yaw: r2 * Math.PI * 2.0,
      tiltX: n.z * 0.28,
      tiltZ: -n.x * 0.28,
      scaleXZ: sc * 1.15,
      scaleY: sc,
      r: _tmpColor.r,
      g: _tmpColor.g,
      b: _tmpColor.b,
    })
  }

  // Build Geometries & Materials
  const crownGeomA = buildBroadleafCrownGeometry('cho_chi_wide')
  const crownGeomB = buildBroadleafCrownGeometry('nghien_tall')
  const trunkGeomA = buildSculptedTreeTrunkGeometry(6.2, 0.44)
  const trunkGeomB = buildSculptedTreeTrunkGeometry(7.6, 0.48)

  const flowerCrownGeom = buildFloweringCrownGeometry()
  const flowerTrunkGeom = buildSculptedTreeTrunkGeometry(5.0, 0.3)

  const { culmGeometry, leafCrownGeometry } = buildBambooGeometries()
  const { stemGeometry, frondCrownGeometry } = buildBananaPalmGeometries()
  const grassGeom = buildRibbonGrassTuftGeometry()

  const canopyLeafMaterial = createPainterlyCanopyMaterial(sharedUniforms, {
    name: 'NaHangBroadleafCanopyGouache',
    isBlossom: false,
    doubleSided: false,
    swayScale: 1.0,
  })
  const blossomCanopyMaterial = createPainterlyCanopyMaterial(sharedUniforms, {
    name: 'NaHangHoaBanBlossomCanopyGouache',
    isBlossom: true,
    doubleSided: false,
    swayScale: 0.9,
  })
  const frondCanopyMaterial = createPainterlyCanopyMaterial(sharedUniforms, {
    name: 'NaHangBananaAndBambooFoliageGouache',
    isBlossom: false,
    doubleSided: true,
    swayScale: 1.25,
  })
  const barkMaterial = createGhibliGouacheMaterial({
    color: 0xffffff,
    roughness: 0.89,
    metalness: 0.01,
    brushScale: 0.95,
    brushStrength: 0.11,
    sharedUniforms,
    name: 'NaHangTreeBarkGouache',
  })
  const bambooCulmMaterial = createBambooCulmMaterial(sharedUniforms)
  const grassMaterial = createRibbonGrassMaterial(sharedUniforms)

  // Instanced Meshes
  const broadleafCanopyA = populateInstancedMesh(
    crownGeomA,
    canopyLeafMaterial,
    broadleafAList,
    'NaHangBroadleafChoChiCanopy',
    true
  )
  const broadleafTrunkA = populateInstancedMesh(
    trunkGeomA,
    barkMaterial,
    trunkAList,
    'NaHangBroadleafChoChiTrunks',
    true
  )

  const broadleafCanopyB = populateInstancedMesh(
    crownGeomB,
    canopyLeafMaterial,
    broadleafBList,
    'NaHangBroadleafNghienCanopy',
    true
  )
  const broadleafTrunkB = populateInstancedMesh(
    trunkGeomB,
    barkMaterial,
    trunkBList,
    'NaHangBroadleafNghienTrunks',
    true
  )

  const floweringCanopy = populateInstancedMesh(
    flowerCrownGeom,
    blossomCanopyMaterial,
    floweringList,
    'NaHangFloweringHoaBanCanopy',
    true
  )
  const floweringTrunks = populateInstancedMesh(
    flowerTrunkGeom,
    barkMaterial,
    floweringTrunkList,
    'NaHangFloweringHoaBanTrunks',
    true
  )

  const bambooLeaves = populateInstancedMesh(
    leafCrownGeometry,
    frondCanopyMaterial,
    bambooLeafList,
    'NaHangBambooFeatheredLeaves',
    true
  )
  const bambooCulms = populateInstancedMesh(
    culmGeometry,
    bambooCulmMaterial,
    bambooCulmList,
    'NaHangBambooSegmentedCulms',
    true
  )

  const bananaFronds = populateInstancedMesh(
    frondCrownGeometry,
    frondCanopyMaterial,
    bananaFrondList,
    'NaHangBananaPalmFronds',
    true
  )
  const bananaStems = populateInstancedMesh(
    stemGeometry,
    bambooCulmMaterial,
    bananaStemList,
    'NaHangBananaPseudostems',
    false
  )

  const grassMeadowMesh = populateInstancedMesh(
    grassGeom,
    grassMaterial,
    grassList,
    'NaHangGroundBlendedRibbonGrass',
    false
  )

  const group = new THREE.Group()
  group.name = 'NaHangForestsAndMeadows'
  group.add(
    broadleafCanopyA,
    broadleafTrunkA,
    broadleafCanopyB,
    broadleafTrunkB,
    floweringCanopy,
    floweringTrunks,
    bambooLeaves,
    bambooCulms,
    bananaFronds,
    bananaStems,
    grassMeadowMesh
  )
  group.matrixAutoUpdate = false
  group.updateMatrix()

  const update = (_dt: number, timeSec: number): void => {
    sharedUniforms.uTime.value = timeSec
  }

  const dispose = (): void => {
    crownGeomA.dispose()
    crownGeomB.dispose()
    trunkGeomA.dispose()
    trunkGeomB.dispose()
    flowerCrownGeom.dispose()
    flowerTrunkGeom.dispose()
    culmGeometry.dispose()
    leafCrownGeometry.dispose()
    stemGeometry.dispose()
    frondCrownGeometry.dispose()
    grassGeom.dispose()

    canopyLeafMaterial.dispose()
    blossomCanopyMaterial.dispose()
    frondCanopyMaterial.dispose()
    barkMaterial.dispose()
    bambooCulmMaterial.dispose()
    grassMaterial.dispose()
  }

  return {
    group,
    broadleafCanopyA,
    broadleafCanopyB,
    floweringCanopy,
    bambooLeaves,
    bambooCulms,
    bananaFronds,
    bananaStems,
    grassMeadowMesh,
    update,
    dispose,
  }
}
