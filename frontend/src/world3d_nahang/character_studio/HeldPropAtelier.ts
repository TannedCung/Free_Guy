/**
 * Na Hang Studio Ghibli 3D Character Studio — Multi-Part Held & Worn Prop Atelier
 * (`HeldPropAtelier.ts`).
 *
 * Sculpts all 17 authentic Tuyên Quang / Na Hang occupational, daily-life, and Tày–Red Dao
 * cultural craft props aligned directly inside `rig.propPivotL`, `rig.propPivotR`, and
 * `rig.backBasketPivot` palm/back sockets (zero floating props!), returning exact bilateral
 * `HandGripMode`s and natural rest-pose arm angles.
 *
 * Strict invariants:
 *  - Every held grip/shaft/handle passes directly through `(0, 0, 0)` of `propPivotL/R`.
 *  - 100% Matte Kazuo Oga Gouache (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`).
 *  - Deterministic disposal through `StudioResourceTracker`.
 */
import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from '../contracts'
import type { GhibliShaderUniforms } from '../GhibliMaterials'
import {
  TWO_PI,
  enforceStudioCharacterGouache,
  makeStudioGouacheMat,
  trackStudioGeo,
  type GhibliCharacterSpec,
  type HandGripMode,
  type HeldPropAttachResult,
  type StudioCharacterRig,
  type StudioResourceTracker,
} from './CharacterStudioContracts'
import {
  getLinenApronAndPlaidTexture,
  getRedDaoBrocadeTexture,
  getTayIndigoWeaveTexture,
  getWovenBambooGuiTexture,
} from './VernacularAtelier'

// ============================================================================
// Internal Smooth-Normal, Beveled Extrusion & C2 Turned-Lathe Prop Helpers
// ============================================================================

function clearNamedChildren(parent: THREE.Group, prefix: string): void {
  for (let i = parent.children.length - 1; i >= 0; i--) {
    if (parent.children[i].name.startsWith(prefix)) {
      parent.remove(parent.children[i])
    }
  }
}

function clearPropSocket(socket: THREE.Group): void {
  for (let i = socket.children.length - 1; i >= 0; i--) {
    socket.remove(socket.children[i])
  }
}

function quinticSmooth01(x: number): number {
  const t = x < 0 ? 0 : x > 1 ? 1 : x
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
}

let _pHead = new Int32Array(1024)
let _pCap = 512
let _pNext = new Int32Array(_pCap)
let _pCX = new Float32Array(_pCap)
let _pCY = new Float32Array(_pCap)
let _pCZ = new Float32Array(_pCap)
let _pSumNX = new Float32Array(_pCap)
let _pSumNY = new Float32Array(_pCap)
let _pSumNZ = new Float32Array(_pCap)
let _pVertCid = new Int32Array(_pCap)

/**
 * Welds duplicate UV-seam (`phi = 0 / 2π`), pole-cap, and non-indexed `ExtrudeGeometry` bevel
 * normals within `1e-4m` via a zero-string flat `Int32Array` `2x2x2` spatial hash.
 */
function computeSeamlessSmoothNormals<T extends THREE.BufferGeometry>(geo: T, eps = 2e-5): T {
  geo.computeVertexNormals()
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined
  if (!pos || !norm || pos.count === 0) return geo

  const n = pos.count
  if (n > _pCap) {
    while (_pCap < n) _pCap <<= 1
    _pNext = new Int32Array(_pCap)
    _pCX = new Float32Array(_pCap)
    _pCY = new Float32Array(_pCap)
    _pCZ = new Float32Array(_pCap)
    _pSumNX = new Float32Array(_pCap)
    _pSumNY = new Float32Array(_pCap)
    _pSumNZ = new Float32Array(_pCap)
    _pVertCid = new Int32Array(_pCap)
  }

  let tableSize = 64
  while (tableSize < n * 2) tableSize <<= 1
  if (tableSize > _pHead.length) {
    _pHead = new Int32Array(tableSize)
  }
  _pHead.fill(-1, 0, tableSize)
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
          for (let cid = _pHead[slot]; cid !== -1; cid = _pNext[cid]) {
            const ddx = x - _pCX[cid]
            const ddy = y - _pCY[cid]
            const ddz = z - _pCZ[cid]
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
      _pCX[matched] = x
      _pCY[matched] = y
      _pCZ[matched] = z
      _pSumNX[matched] = 0
      _pSumNY[matched] = 0
      _pSumNZ[matched] = 0
      const slot =
        (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask
      _pNext[matched] = _pHead[slot]
      _pHead[slot] = matched
    } else if (matchedDistSq <= 1e-10) {
      pos.setXYZ(i, _pCX[matched], _pCY[matched], _pCZ[matched])
    }

    _pVertCid[i] = matched
    _pSumNX[matched] += norm.getX(i)
    _pSumNY[matched] += norm.getY(i)
    _pSumNZ[matched] += norm.getZ(i)
  }

  for (let c = 0; c < clusterCount; c++) {
    const len = Math.hypot(_pSumNX[c], _pSumNY[c], _pSumNZ[c])
    if (len > 1e-8) {
      const inv = 1.0 / len
      _pSumNX[c] *= inv
      _pSumNY[c] *= inv
      _pSumNZ[c] *= inv
    } else {
      _pSumNX[c] = 0
      _pSumNY[c] = 1
      _pSumNZ[c] = 0
    }
  }

  for (let i = 0; i < n; i++) {
    const cid = _pVertCid[i]
    norm.setXYZ(i, _pSumNX[cid], _pSumNY[cid], _pSumNZ[cid])
  }

  norm.needsUpdate = true
  return geo
}

function makeRoundedRectShape(halfW: number, halfH: number, radius: number): THREE.Shape {
  const r = Math.max(1e-5, Math.min(radius, halfW * 0.92, halfH * 0.92))
  const s = new THREE.Shape()
  s.moveTo(-halfW + r, -halfH)
  s.lineTo(halfW - r, -halfH)
  s.absarc(halfW - r, -halfH + r, r, -Math.PI * 0.5, 0, false)
  s.lineTo(halfW, halfH - r)
  s.absarc(halfW - r, halfH - r, r, 0, Math.PI * 0.5, false)
  s.lineTo(-halfW + r, halfH)
  s.absarc(-halfW + r, halfH - r, r, Math.PI * 0.5, Math.PI, false)
  s.lineTo(-halfW, -halfH + r)
  s.absarc(-halfW + r, -halfH + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}

/**
 * Replaces sharp-edged `THREE.BoxGeometry` with a centered, rounded-corner, 3D-beveled
 * `THREE.ExtrudeGeometry` of exact outer dimensions `(wx, wy, wz)` and welded smooth normals.
 */
function createRoundedBevelBlockGeo(
  tracker: StudioResourceTracker,
  wx: number,
  wy: number,
  wz: number,
  cornerFrac = 0.22,
  bevelFrac = 0.24,
  curveSegs = 5,
  bevelSegs = 2,
): THREE.BufferGeometry {
  // Extrude along the thinnest axis so broad faces receive generous rounded silhouette corners
  let dimA: number
  let dimB: number
  let extDim: number
  let axisMode: 'x' | 'y' | 'z'

  if (wy <= wx && wy <= wz) {
    dimA = wx
    dimB = wz
    extDim = wy
    axisMode = 'y'
  } else if (wz <= wx && wz <= wy) {
    dimA = wx
    dimB = wy
    extDim = wz
    axisMode = 'z'
  } else {
    dimA = wz
    dimB = wy
    extDim = wx
    axisMode = 'x'
  }

  const minPlanarHalf = Math.min(dimA, dimB) * 0.5
  const bevel = Math.max(1e-5, Math.min(extDim * bevelFrac, minPlanarHalf * 0.42))
  const coreDepth = Math.max(1e-5, extDim - 2.0 * bevel)
  const innerHalfA = Math.max(1e-4, dimA * 0.5 - bevel)
  const innerHalfB = Math.max(1e-4, dimB * 0.5 - bevel)
  const cornerR = Math.min(minPlanarHalf * cornerFrac * 2.0, innerHalfA * 0.88, innerHalfB * 0.88)

  const shape = makeRoundedRectShape(innerHalfA, innerHalfB, cornerR)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSegs,
    curveSegments: curveSegs,
    steps: 1,
  })

  geo.translate(0, 0, -coreDepth * 0.5)
  if (axisMode === 'y') {
    geo.rotateX(-Math.PI * 0.5)
  } else if (axisMode === 'x') {
    geo.rotateY(Math.PI * 0.5)
  }

  // Normalize planar UVs across `[0..1]` for woven cloth/linen textures
  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined
  if (uv) {
    const invWx = 1.0 / Math.max(1e-4, wx)
    const invWy = 1.0 / Math.max(1e-4, wy)
    const invWz = 1.0 / Math.max(1e-4, wz)
    for (let i = 0; i < pos.count; i++) {
      const u = axisMode === 'x' ? pos.getZ(i) * invWz + 0.5 : pos.getX(i) * invWx + 0.5
      const v = axisMode === 'y' ? pos.getZ(i) * invWz + 0.5 : pos.getY(i) * invWy + 0.5
      uv.setXY(i, u, v)
    }
    uv.needsUpdate = true
  }

  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

/**
 * Resamples `[radius, y]` anchors (ascending `y`) into a C2-smooth `THREE.LatheGeometry`
 * with `26–32` radial segments and welded seam normals.
 */
function createSmoothTurnedLatheGeo(
  tracker: StudioResourceTracker,
  anchors: readonly [number, number][],
  radialSegs = 12,
  axialSamples = 14,
  botCapH = 0,
  topCapH = 0,
): THREE.BufferGeometry {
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
    slopes[i] = secants[i - 1] * secants[i] <= 0 ? 0 : (secants[i - 1] + secants[i]) * 0.5
  }

  const pts: THREE.Vector2[] = []
  const r0 = anchors[0][0]
  const y0 = anchors[0][1]
  const rLast = anchors[n - 1][0]
  const yLast = anchors[n - 1][1]

  if (botCapH > 1e-6 && r0 > 1e-5) {
    for (let c = 0; c < 3; c++) {
      const ang = (c / 3) * Math.PI * 0.5
      pts.push(new THREE.Vector2(r0 * Math.sin(ang), y0 - botCapH * Math.cos(ang)))
    }
  }

  let segIdx = 0
  for (let s = 0; s <= axialSamples; s++) {
    const y = y0 + (yLast - y0) * (s / axialSamples)
    while (segIdx < n - 2 && y > anchors[segIdx + 1][1]) segIdx++
    const ya = anchors[segIdx][1]
    const yb = anchors[segIdx + 1][1]
    const h = Math.max(1e-6, yb - ya)
    const t = Math.max(0, Math.min(1, (y - ya) / h))
    const t2 = t * t
    const t3 = t2 * t
    const rH =
      (2 * t3 - 3 * t2 + 1) * anchors[segIdx][0] +
      (t3 - 2 * t2 + t) * h * slopes[segIdx] +
      (-2 * t3 + 3 * t2) * anchors[segIdx + 1][0] +
      (t3 - t2) * h * slopes[segIdx + 1]
    const rQ = anchors[segIdx][0] + (anchors[segIdx + 1][0] - anchors[segIdx][0]) * quinticSmooth01(t)
    pts.push(new THREE.Vector2(Math.max(1e-5, rH * 0.68 + rQ * 0.32), y))
  }

  if (topCapH > 1e-6 && rLast > 1e-5) {
    for (let c = 1; c <= 3; c++) {
      const ang = (c / 3) * Math.PI * 0.5
      pts.push(new THREE.Vector2(rLast * Math.cos(ang), yLast + topCapH * Math.sin(ang)))
    }
  }

  const geo = new THREE.LatheGeometry(pts, Math.max(8, Math.min(12, radialSegs)))
  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

function createSmoothShaftGeo(
  tracker: StudioResourceTracker,
  rTop: number,
  rBot: number,
  len: number,
  radialSegs = 10,
): THREE.BufferGeometry {
  const half = len * 0.5
  const cap = Math.min(len * 0.22, Math.min(rTop, rBot) * 0.45)
  const axialSegs = Math.max(2, Math.min(10, Math.round(len / Math.max(1e-4, Math.max(rTop, rBot)))))
  return createSmoothTurnedLatheGeo(
    tracker,
    [
      [rBot, -half + cap],
      [(rBot + rTop) * 0.5, 0],
      [rTop, half - cap],
    ],
    radialSegs,
    axialSegs,
    cap,
    cap,
  )
}

function createTaperedCurvedCulmGeo(
  tracker: StudioResourceTracker,
  curve: THREE.CatmullRomCurve3,
  uStart: number,
  uEnd: number,
  tubularSegs: number,
  radialSegs: number,
  radiusFn: (u: number) => number,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(Math.max(8, tubularSegs * 2), false)
  const ringStride = radialSegs + 1
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const _p = new THREE.Vector3()
  const _t = new THREE.Vector3()
  const _n = new THREE.Vector3()
  const _b = new THREE.Vector3()

  const sampleFrame = (u: number) => {
    curve.getPointAt(u, _p)
    curve.getTangentAt(u, _t).normalize()
    const frameCount = frames.normals.length - 1
    const fIdx = Math.max(0, Math.min(frameCount, Math.round(u * frameCount)))
    _n.copy(frames.normals[fIdx])
    _n.addScaledVector(_t, -_n.dot(_t))
    if (_n.lengthSq() < 1e-6) {
      _n.set(Math.abs(_t.x) < 0.8 ? 1 : 0, Math.abs(_t.x) < 0.8 ? 0 : 1, 0)
      _n.addScaledVector(_t, -_n.dot(_t))
    }
    _n.normalize()
    _b.crossVectors(_t, _n).normalize()
  }

  for (let i = 0; i <= tubularSegs; i++) {
    const frac = i / tubularSegs
    const u = uStart + (uEnd - uStart) * frac
    const r = Math.max(1e-4, radiusFn(u))
    sampleFrame(u)
    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * TWO_PI
      const c = Math.cos(ang)
      const s = Math.sin(ang)
      positions.push(
        _p.x + r * (c * _n.x + s * _b.x),
        _p.y + r * (c * _n.y + s * _b.y),
        _p.z + r * (c * _n.z + s * _b.z),
      )
      uvs.push(j / radialSegs, frac)
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j
      const b = (i + 1) * ringStride + j
      const c = (i + 1) * ringStride + (j + 1)
      const d = i * ringStride + (j + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  // Closed hemispherical start & end caps so culm tips are watertight
  const startR = Math.max(1e-4, radiusFn(uStart))
  sampleFrame(uStart)
  const startPoleIdx = positions.length / 3
  positions.push(
    _p.x - _t.x * startR * 0.48,
    _p.y - _t.y * startR * 0.48,
    _p.z - _t.z * startR * 0.48,
  )
  uvs.push(0.5, 0)
  for (let j = 0; j < radialSegs; j++) {
    indices.push(startPoleIdx, j + 1, j)
  }

  const endR = Math.max(1e-4, radiusFn(uEnd))
  sampleFrame(uEnd)
  const endPoleIdx = positions.length / 3
  positions.push(
    _p.x + _t.x * endR * 0.48,
    _p.y + _t.y * endR * 0.48,
    _p.z + _t.z * endR * 0.48,
  )
  uvs.push(0.5, 1)
  const lastRingOffset = tubularSegs * ringStride
  for (let j = 0; j < radialSegs; j++) {
    indices.push(endPoleIdx, lastRingOffset + j, lastRingOffset + j + 1)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  computeSeamlessSmoothNormals(geo)
  return trackStudioGeo(tracker, geo)
}

function createSoftTeaPuffGeo(
  tracker: StudioResourceTracker,
  radius: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 20, 16)
  geo.scale(sx, sy, sz)
  computeSeamlessSmoothNormals(geo)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i) + radius * 0.14
    const pz = pos.getZ(i)
    const len = Math.hypot(px, py, pz) || 1
    const nx = norm.getX(i) * 0.3 + (px / len) * 0.7
    const ny = norm.getY(i) * 0.3 + (py / len) * 0.7
    const nz = norm.getZ(i) * 0.3 + (pz / len) * 0.7
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return trackStudioGeo(tracker, geo)
}

/**
 * Mounts the full highland woven bamboo `Gùi` back-basket on `rig.backBasketPivot` with
 * smoked-rattan rim, 4 vertical stays, brimming silvery-white Shan Tuyết tea buds, and
 * twin curved rattan shoulder straps arching cleanly over `clavicleL/R`.
 */
function attachShanTeaGuiOnBackSocket(
  rig: StudioCharacterRig,
  tracker: StudioResourceTracker,
): void {
  clearNamedChildren(rig.backBasketPivot, 'atelierHarvesterGui')
  clearNamedChildren(rig.backBasketPivot, 'prop_shanTeaGui')

  const H = rig.heightM
  const halfTorsoW = rig.halfTorsoW
  const thoracicLen = rig.thoracicLen

  const guiGroup = new THREE.Group()
  guiGroup.name = 'prop_shanTeaGuiBasket'
  rig.backBasketPivot.add(guiGroup)

  const guiMat = makeStudioGouacheMat(tracker, '#c9aa6e', 0.84, {
    map: getWovenBambooGuiTexture(),
    side: THREE.DoubleSide,
  })
  const rattanMat = makeStudioGouacheMat(tracker, '#5c3d22', 0.86)
  const silverBudMat = makeStudioGouacheMat(tracker, '#e2ebd0', 0.81)
  const jadeLeafMat = makeStudioGouacheMat(tracker, '#68914e', 0.84)

  // Flared woven bamboo Gùi body (`28`-seg C2 `LatheGeometry` centered behind upper/mid back)
  const basketMesh = new THREE.Mesh(
    createSmoothTurnedLatheGeo(
      tracker,
      [
        [0.072 * H, -0.13 * H],
        [0.098 * H, 0.02 * H],
        [0.136 * H, 0.2 * H],
      ],
      28,
      20,
      0.012 * H,
      0,
    ),
    guiMat,
  )
  basketMesh.position.set(0, 0, -0.078 * H)
  basketMesh.rotation.x = -0.08
  basketMesh.castShadow = true
  guiGroup.add(basketMesh)

  // Foot ring + top smoked-rattan rim + 4 vertical bamboo stay ribs
  const footRing = new THREE.Mesh(
    trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.072 * H, 0.009 * H, 12, 28)),
    ),
    rattanMat,
  )
  footRing.rotation.x = Math.PI * 0.5 - 0.08
  footRing.position.set(0, -0.132 * H, -0.068 * H)
  guiGroup.add(footRing)

  const topRim = new THREE.Mesh(
    trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.136 * H, 0.012 * H, 14, 30)),
    ),
    rattanMat,
  )
  topRim.rotation.x = Math.PI * 0.5 - 0.08
  topRim.position.set(0, 0.198 * H, -0.094 * H)
  guiGroup.add(topRim)

  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TWO_PI + Math.PI * 0.25
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.071 * H, -0.13 * H, -0.068 * H + Math.sin(a) * 0.071 * H),
      new THREE.Vector3(Math.cos(a) * 0.102 * H, 0.03 * H, -0.08 * H + Math.sin(a) * 0.102 * H),
      new THREE.Vector3(Math.cos(a) * 0.135 * H, 0.195 * H, -0.094 * H + Math.sin(a) * 0.135 * H),
    ])
    const rib = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TubeGeometry(ribCurve, 16, 0.0055 * H, 12, false)),
      ),
      rattanMat,
    )
    guiGroup.add(rib)
  }

  // Lush mound of freshly plucked `Chè Shan Tuyết` silver-white buds & jade leaves
  for (let b = 0; b < 8; b++) {
    const ang = b === 0 ? 0 : ((b - 1) / 7) * TWO_PI
    const rad = b === 0 ? 0 : 0.068 * H
    const puff = new THREE.Mesh(
      createSoftTeaPuffGeo(tracker, (b === 0 ? 0.072 : 0.05) * H, 1.06, 0.72, 1.06),
      b % 2 === 0 ? silverBudMat : jadeLeafMat,
    )
    puff.position.set(
      Math.cos(ang) * rad,
      0.196 * H + (b === 0 ? 0.025 * H : 0),
      -0.092 * H + Math.sin(ang) * rad,
    )
    guiGroup.add(puff)
  }

  // Twin curved woven rattan shoulder straps arching cleanly over `clavicleL/R`
  // Note: `backBasketPivot` sits on `thoracicGroup` at `(0, thoracicLen * 0.45, -halfTorsoW * 0.68)`
  const strapAnchorZ = halfTorsoW * 0.68
  const topClavY = thoracicLen * 0.56
  for (const s of [-1, 1] as const) {
    const sx = s * Math.max(0.072 * H, rig.clavicleHalfX * 1.48)
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.82, 0.13 * H, -0.02 * H),
      new THREE.Vector3(sx, topClavY, strapAnchorZ + 0.012 * H),
      new THREE.Vector3(sx * 1.02, 0.05 * H, strapAnchorZ + halfTorsoW * 0.48),
      new THREE.Vector3(sx * 0.86, -0.1 * H, 0.01 * H),
    ])
    const strap = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TubeGeometry(strapCurve, 22, 0.011 * H, 14, false)),
      ),
      rattanMat,
    )
    guiGroup.add(strap)
  }
}

// ============================================================================
// Master Held & Worn Prop Builder (`attachHeldPropFromAtelier`)
// ============================================================================

export function attachHeldPropFromAtelier(
  rig: StudioCharacterRig,
  spec: GhibliCharacterSpec,
  tracker: StudioResourceTracker,
  sharedUniforms?: GhibliShaderUniforms,
): HeldPropAttachResult & { gripModeL: HandGripMode; gripModeR: HandGripMode } {
  if (sharedUniforms && !tracker.sharedUniforms) {
    tracker.sharedUniforms = sharedUniforms
  }

  // Clean existing prop attachments on re-entry
  clearPropSocket(rig.propPivotL)
  clearPropSocket(rig.propPivotR)
  clearNamedChildren(rig.backBasketPivot, 'prop_')
  clearNamedChildren(rig.thoracicGroup, 'prop_')
  clearNamedChildren(rig.lumbarGroup, 'prop_')
  clearNamedChildren(rig.ankleR, 'prop_')
  rig.pinwheelRotor = null

  const H = rig.heightM
  const prop = spec.heldProp

  const res: HeldPropAttachResult = {
    gripModeL: 'relaxed_open',
    gripModeR: 'relaxed_open',
    restShoulderLPitch: 0,
    restShoulderLRoll: -0.06,
    restElbowLPitch: -0.16,
    restShoulderRPitch: 0,
    restShoulderRRoll: 0.06,
    restElbowRPitch: -0.16,
    pinwheelRotor: null,
  }

  if (prop === 'none') {
    rig.state.gripModeL = res.gripModeL
    rig.state.gripModeR = res.gripModeR
    return res
  }

  // Shared Kazuo Oga gouache craft materials (`roughness >= 0.74`, `metalness <= 0.08`)
  const woodMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.warmTimber, 0.84)
  const darkIronwoodMat = makeStudioGouacheMat(tracker, '#432b1d', 0.84)
  const bambooWovenMat = makeStudioGouacheMat(tracker, '#caa96d', 0.84, {
    map: getWovenBambooGuiTexture(),
    side: THREE.DoubleSide,
  })
  const curedBambooMat = makeStudioGouacheMat(tracker, '#ccb176', 0.82)
  const rattanMat = makeStudioGouacheMat(tracker, '#5e3f23', 0.86)
  const creamPaperMat = makeStudioGouacheMat(tracker, '#f4eee0', 0.82)
  const brassMat = makeStudioGouacheMat(tracker, '#d8aa49', 0.76, { metalness: 0.07 })
  const silverMat = makeStudioGouacheMat(tracker, '#d5dce4', 0.76, { metalness: 0.07 })
  const forgedIronMat = makeStudioGouacheMat(tracker, '#373c44', 0.78, { metalness: 0.07 })
  const crimsonSilkMat = makeStudioGouacheMat(tracker, '#c92d27', 0.84, { side: THREE.DoubleSide })

  // --------------------------------------------------------------------------
  // 1. `dam_clipboard_gauge`: EVN Inspection Clipboard + Analog Piezometer Gauge + Stylus Pen
  // --------------------------------------------------------------------------
  if (prop === 'dam_clipboard_gauge') {
    res.restShoulderLPitch = -0.36
    res.restShoulderLRoll = 0.08
    res.restElbowLPitch = -0.78
    res.restShoulderRPitch = -0.34
    res.restShoulderRRoll = -0.06
    res.restElbowRPitch = -0.72
    res.gripModeL = 'pinch_delicate'
    res.gripModeR = 'pinch_delicate'

    // Left hand grips left bezel of clipboard right at `(0, 0, 0)`
    const clipGroup = new THREE.Group()
    clipGroup.name = 'prop_damClipboardGauge'
    clipGroup.rotation.set(0.88, -0.18, -0.14)
    rig.propPivotL.add(clipGroup)

    const board = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.115 * H, 0.01 * H, 0.155 * H, 0.22, 0.3),
      woodMat,
    )
    board.position.set(0.048 * H, 0, -0.02 * H)
    board.castShadow = true
    clipGroup.add(board)

    const paper = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.098 * H, 0.005 * H, 0.132 * H, 0.12, 0.22),
      creamPaperMat,
    )
    paper.position.set(0.048 * H, 0.007 * H, -0.016 * H)
    clipGroup.add(paper)

    // Ruled hydrological inspection lines on log sheet
    const inkMat = makeStudioGouacheMat(tracker, '#4a5c70', 0.86)
    const ruleGeo = createRoundedBevelBlockGeo(tracker, 0.076 * H, 0.002 * H, 0.004 * H, 0.35, 0.25)
    for (let ln = 0; ln < 4; ln++) {
      const rule = new THREE.Mesh(ruleGeo, inkMat)
      rule.position.set(0.048 * H, 0.01 * H, 0.02 * H - ln * 0.022 * H)
      clipGroup.add(rule)
    }

    const metalClip = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.048 * H, 0.012 * H, 0.02 * H, 0.28, 0.3),
      silverMat,
    )
    metalClip.position.set(0.048 * H, 0.011 * H, -0.084 * H)
    clipGroup.add(metalClip)

    // Mounted brass-bezel analog piezometer pressure gauge at top-right of clipboard
    const gaugeCase = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.026 * H, 0.026 * H, 0.014 * H, 28),
      brassMat,
    )
    gaugeCase.position.set(0.088 * H, 0.014 * H, -0.072 * H)
    const dialFace = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CircleGeometry(0.021 * H, 28)),
      creamPaperMat,
    )
    dialFace.rotation.x = -Math.PI * 0.5
    dialFace.position.set(0.088 * H, 0.0215 * H, -0.072 * H)
    const needle = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.003 * H, 0.002 * H, 0.017 * H, 0.38, 0.3),
      crimsonSilkMat,
    )
    needle.rotation.y = 0.52
    needle.position.set(0.091 * H, 0.0225 * H, -0.075 * H)
    clipGroup.add(gaugeCase, dialFace, needle)

    // Right hand holds turned inspection stylus pen passing directly through `(0, 0, 0)`
    const penShaft = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0042 * H, 0.0038 * H, 0.095 * H, 20),
      silverMat,
    )
    penShaft.rotation.z = 0.42
    penShaft.rotation.x = 0.65
    rig.propPivotR.add(penShaft)
  }

  // --------------------------------------------------------------------------
  // 2. `woven_brocade_basket`: Market Bamboo Basket + Rolled Tày & Red Dao Brocade Bolts
  // --------------------------------------------------------------------------
  else if (prop === 'woven_brocade_basket') {
    res.restShoulderRPitch = -0.14
    res.restShoulderRRoll = 0.15
    res.restElbowRPitch = -0.34
    res.gripModeL = 'relaxed_open'
    res.gripModeR = 'cylindrical_grip'

    const basketRoot = new THREE.Group()
    basketRoot.name = 'prop_wovenBrocadeBasket'
    basketRoot.rotation.set(0.48, 0, -0.15)
    rig.propPivotR.add(basketRoot)

    const handle = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(
          new THREE.TorusGeometry(0.076 * H, 0.0082 * H, 14, 30, Math.PI),
        ),
      ),
      rattanMat,
    )
    handle.scale.set(0.92, 1.28, 1.0)
    handle.position.set(0, -0.097 * H, 0)
    basketRoot.add(handle)

    const basketBody = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.068 * H, -0.192 * H],
          [0.084 * H, -0.145 * H],
          [0.096 * H, -0.097 * H],
        ],
        28,
        18,
        0.01 * H,
        0,
      ),
      bambooWovenMat,
    )
    basketBody.castShadow = true
    basketRoot.add(basketBody)

    const rim = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.096 * H, 0.0085 * H, 12, 28)),
      ),
      rattanMat,
    )
    rim.rotation.x = Math.PI * 0.5
    rim.position.y = -0.097 * H
    basketRoot.add(rim)

    // 3 rolled textile bolts (Red Dao brocade, Tày indigo, hand-loomed linen) nestled inside rim
    const boltGeo = createSmoothShaftGeo(tracker, 0.023 * H, 0.023 * H, 0.132 * H, 24)
    const boltSpecs: [string, THREE.Texture, number, number, number][] = [
      ['#f2ead8', getRedDaoBrocadeTexture(), -0.022, -0.088, 0.34],
      ['#36517a', getTayIndigoWeaveTexture(), 0.024, -0.092, -0.26],
      ['#e8dfd0', getLinenApronAndPlaidTexture(), 0.0, -0.098, 0.1],
    ]
    for (let i = 0; i < boltSpecs.length; i++) {
      const [col, tex, bx, by, rotZ] = boltSpecs[i]
      const bolt = new THREE.Mesh(
        boltGeo,
        makeStudioGouacheMat(tracker, col, 0.82, { map: tex }),
      )
      bolt.rotation.z = Math.PI * 0.5 + rotZ
      bolt.rotation.y = i * 0.45
      bolt.position.set(bx * H, by * H, (i - 1) * 0.022 * H)
      basketRoot.add(bolt)
    }
  }

  // --------------------------------------------------------------------------
  // 3. `hv_insulated_meter`: 220kV Switchyard Clamp Multimeter (L) + Insulated HV Probe (R)
  // --------------------------------------------------------------------------
  else if (prop === 'hv_insulated_meter') {
    res.restShoulderLPitch = -0.34
    res.restShoulderLRoll = 0.06
    res.restElbowLPitch = -0.72
    res.restShoulderRPitch = -0.32
    res.restShoulderRRoll = -0.06
    res.restElbowRPitch = -0.68
    res.gripModeL = 'cylindrical_grip'
    res.gripModeR = 'pinch_delicate'

    const meterGroup = new THREE.Group()
    meterGroup.name = 'prop_hvInsulatedMeter'
    meterGroup.rotation.set(0.95, -0.12, 0)
    rig.propPivotL.add(meterGroup)

    const housingMat = makeStudioGouacheMat(tracker, '#e5a836', 0.79)
    const rubberMat = makeStudioGouacheMat(tracker, '#282e36', 0.86)
    const lcdMat = makeStudioGouacheMat(tracker, '#9eb59a', 0.78, {
      emissive: '#8fb088',
      emissiveIntensity: 0.15,
    })

    // Ergonomic rounded & beveled handheld multimeter housing (zero raw rectangular cube!)
    const body = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.068 * H, 0.032 * H, 0.122 * H, 0.34, 0.32),
      housingMat,
    )
    body.position.set(0.018 * H, 0.008 * H, -0.012 * H)
    body.castShadow = true
    meterGroup.add(body)

    const lcd = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.046 * H, 0.004 * H, 0.036 * H, 0.22, 0.25),
      lcdMat,
    )
    lcd.position.set(0.018 * H, 0.025 * H, -0.034 * H)
    const dial = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.016 * H, 0.016 * H, 0.008 * H, 24),
      rubberMat,
    )
    dial.position.set(0.018 * H, 0.026 * H, 0.012 * H)
    const clampJaw = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(
          new THREE.TorusGeometry(0.022 * H, 0.006 * H, 12, 26, Math.PI * 1.4),
        ),
      ),
      crimsonSilkMat,
    )
    clampJaw.rotation.x = Math.PI * 0.5
    clampJaw.position.set(0.018 * H, 0.008 * H, -0.088 * H)
    meterGroup.add(lcd, dial, clampJaw)

    // Right hand holds ergonomic insulated red 220kV probe wand centered at `(0, 0, 0)`
    const probeGroup = new THREE.Group()
    probeGroup.name = 'prop_hvTestProbe'
    probeGroup.rotation.set(1.02, 0.14, 0)
    rig.propPivotR.add(probeGroup)

    const wand = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0075 * H, 0.0085 * H, 0.11 * H, 22),
      crimsonSilkMat,
    )
    wand.rotation.x = Math.PI * 0.5
    wand.position.z = -0.01 * H
    const guard = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.013 * H, 0.0035 * H, 12, 24)),
      ),
      rubberMat,
    )
    guard.position.z = -0.032 * H
    const metalTip = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.0035 * H, -0.017 * H],
          [0.0018 * H, 0.004 * H],
          [0.0002 * H, 0.017 * H],
        ],
        20,
        10,
      ),
      silverMat,
    )
    metalTip.rotation.x = -Math.PI * 0.5
    metalTip.position.z = -0.08 * H
    probeGroup.add(wand, guard, metalTip)
  }

  // --------------------------------------------------------------------------
  // 4. `phin_coffee_tray`: Wooden Café Tray + Condensed-Milk Glass + Aluminum Phin + Ceramic Cup
  // --------------------------------------------------------------------------
  else if (prop === 'phin_coffee_tray') {
    res.restShoulderRPitch = -0.42
    res.restShoulderRRoll = 0.05
    res.restElbowRPitch = -0.96
    res.gripModeL = 'relaxed_open'
    res.gripModeR = 'tray_palm_up'

    const trayGroup = new THREE.Group()
    trayGroup.name = 'prop_phinCoffeeTray'
    trayGroup.position.set(0, -0.022 * H, 0.01 * H)
    trayGroup.rotation.x = 1.38
    rig.propPivotR.add(trayGroup)

    const trayDisc = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.104 * H, 0.001 * H],
          [0.112 * H, 0.006 * H],
          [0.118 * H, 0.013 * H],
        ],
        32,
        14,
        0.001 * H,
        0.001 * H,
      ),
      woodMat,
    )
    trayDisc.castShadow = true
    const trayRim = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.116 * H, 0.007 * H, 14, 32)),
      ),
      darkIronwoodMat,
    )
    trayRim.rotation.x = Math.PI * 0.5
    trayRim.position.y = 0.015 * H
    trayGroup.add(trayDisc, trayRim)

    // 1) Condensed milk glass (`ly cà phê sữa`: ivory condensed milk base + dark espresso + glass wall)
    const milkLayer = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.021 * H, 0.019 * H, 0.018 * H, 26),
      makeStudioGouacheMat(tracker, '#f3ead3', 0.78),
    )
    milkLayer.position.set(-0.032 * H, 0.023 * H, 0.018 * H)
    const coffeeLayer = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.023 * H, 0.021 * H, 0.034 * H, 26),
      makeStudioGouacheMat(tracker, '#3a2218', 0.78),
    )
    coffeeLayer.position.set(-0.032 * H, 0.049 * H, 0.018 * H)
    const glassRim = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.024 * H, 0.003 * H, 12, 26)),
      ),
      makeStudioGouacheMat(tracker, '#d8e8ec', 0.76),
    )
    glassRim.rotation.x = Math.PI * 0.5
    glassRim.position.set(-0.032 * H, 0.068 * H, 0.018 * H)
    trayGroup.add(milkLayer, coffeeLayer, glassRim)

    // 2) Authentic aluminum `Phin` drip filter perched on the glass
    const phinSaucer = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.034 * H, 0.034 * H, 0.004 * H, 28),
      silverMat,
    )
    phinSaucer.position.set(-0.032 * H, 0.071 * H, 0.018 * H)
    const phinChamber = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.026 * H, 0.024 * H, 0.038 * H, 28),
      silverMat,
    )
    phinChamber.position.set(-0.032 * H, 0.092 * H, 0.018 * H)
    const phinLid = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.028 * H, 0.028 * H, 0.006 * H, 28),
      silverMat,
    )
    phinLid.position.set(-0.032 * H, 0.113 * H, 0.018 * H)
    const phinKnob = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.0055 * H, 18, 14)),
      ),
      silverMat,
    )
    phinKnob.position.set(-0.032 * H, 0.119 * H, 0.018 * H)
    trayGroup.add(phinSaucer, phinChamber, phinLid, phinKnob)

    // 3) Glazed ceramic cup & saucer of hot Shan Tuyết tea + contoured brass spoon
    const saucer = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.024 * H, -0.003 * H],
          [0.036 * H, 0.003 * H],
        ],
        28,
        10,
        0.001 * H,
        0.001 * H,
      ),
      creamPaperMat,
    )
    saucer.position.set(0.038 * H, 0.017 * H, -0.016 * H)
    const ceramicCup = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.019 * H, -0.021 * H],
          [0.024 * H, 0],
          [0.0265 * H, 0.021 * H],
        ],
        28,
        14,
        0.002 * H,
        0.001 * H,
      ),
      makeStudioGouacheMat(tracker, '#cfe0d2', 0.78),
    )
    ceramicCup.position.set(0.038 * H, 0.04 * H, -0.016 * H)
    const cupHandle = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(
          new THREE.TorusGeometry(0.012 * H, 0.003 * H, 12, 22, Math.PI),
        ),
      ),
      makeStudioGouacheMat(tracker, '#cfe0d2', 0.78),
    )
    cupHandle.rotation.z = -Math.PI * 0.5
    cupHandle.position.set(0.062 * H, 0.042 * H, -0.016 * H)
    const spoon = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.007 * H, 0.003 * H, 0.068 * H, 0.42, 0.34),
      brassMat,
    )
    spoon.position.set(0.012 * H, 0.016 * H, 0.042 * H)
    spoon.rotation.y = 0.35
    trayGroup.add(saucer, ceramicCup, cupHandle, spoon)
  }

  // --------------------------------------------------------------------------
  // 5. `bamboo_fish_trap`: Sông Gâm Woven Split-Bamboo `Đó Tre` Funnel Trap
  // --------------------------------------------------------------------------
  else if (prop === 'bamboo_fish_trap') {
    res.restShoulderRPitch = -0.24
    res.restShoulderRRoll = 0.08
    res.restElbowRPitch = -0.52
    res.gripModeL = 'relaxed_open'
    res.gripModeR = 'cylindrical_grip'

    const trapGroup = new THREE.Group()
    trapGroup.name = 'prop_bambooFishTrap'
    trapGroup.rotation.x = 0.76
    rig.propPivotR.add(trapGroup)

    // Braided rattan carrying loop passing directly through `(0, 0, 0)` palm grip
    const carryLoop = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.028 * H, 0.0055 * H, 12, 26)),
      ),
      rattanMat,
    )
    carryLoop.position.set(0, -0.024 * H, 0)
    trapGroup.add(carryLoop)

    // Smooth C2 tapered `đó tre` torpedo funnel body suspended below carry loop
    const trapBody = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.011 * H, -0.18 * H],
          [0.036 * H, -0.1 * H],
          [0.068 * H, 0.04 * H],
          [0.076 * H, 0.145 * H],
        ],
        28,
        22,
        0.008 * H,
        0,
      ),
      bambooWovenMat,
    )
    trapBody.rotation.x = Math.PI * 0.48
    trapBody.position.set(0.015 * H, -0.088 * H, 0)
    trapBody.castShadow = true
    trapGroup.add(trapBody)

    // Inverted inner bamboo funnel throat (`hom đó`)
    const trapThroat = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.038 * H, 0.1 * H],
          [0.074 * H, 0.144 * H],
        ],
        28,
        10,
      ),
      bambooWovenMat,
    )
    trapThroat.rotation.x = Math.PI * 0.48
    trapThroat.position.set(0.015 * H, -0.088 * H, 0)
    trapGroup.add(trapThroat)

    // 3 dark rattan reinforcement hoops around trap belly & mouth
    const hoopOffsets: [number, number][] = [
      [0.145 * H, 0.075 * H],
      [0.035 * H, 0.067 * H],
      [-0.095 * H, 0.037 * H],
    ]
    for (let h = 0; h < hoopOffsets.length; h++) {
      const hoop = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.TorusGeometry(hoopOffsets[h][1], 0.005 * H, 12, 28)),
        ),
        rattanMat,
      )
      hoop.position.set(0.015 * H, -0.088 * H, hoopOffsets[h][0])
      trapGroup.add(hoop)
    }
  }

  // --------------------------------------------------------------------------
  // 6. `coiled_mooring_rope`: Heavy Hemp Mooring Hawser Coil & Spliced Toggle
  // --------------------------------------------------------------------------
  else if (prop === 'coiled_mooring_rope') {
    res.restShoulderRPitch = -0.25
    res.restShoulderRRoll = 0.08
    res.restElbowRPitch = -0.52
    res.gripModeL = 'relaxed_open'
    res.gripModeR = 'cylindrical_grip'

    const ropeMat = makeStudioGouacheMat(tracker, '#bfa068', 0.88)
    const ropeShadeMat = makeStudioGouacheMat(tracker, '#9d7e4a', 0.89)
    const ropeGroup = new THREE.Group()
    ropeGroup.name = 'prop_coiledMooringRope'
    ropeGroup.rotation.x = 0.77
    rig.propPivotR.add(ropeGroup)

    // Top bight of all 3 concentric coils passes directly through `(0, 0, 0)` leather chafing grip!
    for (let c = 0; c < 3; c++) {
      const r = (0.072 + c * 0.006) * H
      const loop = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.TorusGeometry(r, 0.0135 * H, 14, 30)),
        ),
        c % 2 === 0 ? ropeMat : ropeShadeMat,
      )
      loop.rotation.y = Math.PI * 0.5 + (c - 1) * 0.16
      loop.position.set((c - 1) * 0.013 * H, -r, 0)
      loop.castShadow = true
      ropeGroup.add(loop)
    }

    const leatherGrip = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.022 * H, 0.022 * H, 0.044 * H, 24),
      rattanMat,
    )
    leatherGrip.rotation.z = Math.PI * 0.5
    ropeGroup.add(leatherGrip)

    // Hanging whipped rope tail & turned wooden mooring toggle
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.01 * H, -0.02 * H, 0.02 * H),
      new THREE.Vector3(0.022 * H, -0.14 * H, 0.055 * H),
      new THREE.Vector3(0.015 * H, -0.21 * H, 0.042 * H),
    ])
    const ropeTail = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TubeGeometry(tailCurve, 18, 0.011 * H, 14, false)),
      ),
      ropeMat,
    )
    const toggle = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.008 * H, 0.008 * H, 0.052 * H, 20),
      woodMat,
    )
    toggle.rotation.z = 0.65
    toggle.position.set(0.018 * H, -0.11 * H, 0.048 * H)
    ropeGroup.add(ropeTail, toggle)
  }

  // --------------------------------------------------------------------------
  // 7. `plein_air_sketchbook`: Open Watercolor Pad & Mini Palette (L) + Sable Brush (R)
  // --------------------------------------------------------------------------
  else if (prop === 'plein_air_sketchbook') {
    res.restShoulderLPitch = -0.4
    res.restShoulderLRoll = 0.08
    res.restElbowLPitch = -0.86
    res.restShoulderRPitch = -0.38
    res.restShoulderRRoll = -0.08
    res.restElbowRPitch = -0.78
    res.gripModeL = 'tray_palm_up'
    res.gripModeR = 'pinch_delicate'

    // Open watercolor pad resting across upturned left palm `(0, 0, 0)`
    const padGroup = new THREE.Group()
    padGroup.name = 'prop_openWatercolorSketchbook'
    padGroup.position.set(0.015 * H, -0.018 * H, 0.008 * H)
    padGroup.rotation.set(1.26, -0.15, -0.08)
    rig.propPivotL.add(padGroup)

    const coverMat = makeStudioGouacheMat(tracker, '#2d4363', 0.85)
    const lakeWashMat = makeStudioGouacheMat(tracker, KAZUO_OGA_PALETTE.waterShallowJade, 0.82)
    const karstWashMat = makeStudioGouacheMat(tracker, '#587c68', 0.84)

    const coverGeo = createRoundedBevelBlockGeo(tracker, 0.082 * H, 0.006 * H, 0.125 * H, 0.18, 0.28)
    const pageGeo = createRoundedBevelBlockGeo(tracker, 0.076 * H, 0.006 * H, 0.116 * H, 0.12, 0.24)
    for (const s of [-1, 1] as const) {
      const leaf = new THREE.Group()
      leaf.rotation.z = -s * 0.16
      const cover = new THREE.Mesh(coverGeo, coverMat)
      cover.position.set(s * 0.042 * H, 0, 0)
      const page = new THREE.Mesh(pageGeo, creamPaperMat)
      page.position.set(s * 0.041 * H, 0.005 * H, 0)
      leaf.add(cover, page)

      if (s > 0) {
        // Miniature painted gouache study of Sông Gâm jade water & karst mountains on right page!
        const riverStroke = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.PlaneGeometry(0.058 * H, 0.042 * H)),
          lakeWashMat,
        )
        riverStroke.rotation.x = -Math.PI * 0.5
        riverStroke.position.set(0.041 * H, 0.0086 * H, 0.022 * H)
        const mountainStroke = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.PlaneGeometry(0.058 * H, 0.036 * H)),
          karstWashMat,
        )
        mountainStroke.rotation.x = -Math.PI * 0.5
        mountainStroke.position.set(0.041 * H, 0.0086 * H, -0.02 * H)
        leaf.add(riverStroke, mountainStroke)
      }
      padGroup.add(leaf)
    }

    const spine = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.007 * H, 0.007 * H, 0.126 * H, 20),
      rattanMat,
    )
    spine.rotation.x = Math.PI * 0.5
    padGroup.add(spine)

    // Clipped corner mini gouache palette with smooth beveled rim
    const palette = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.032 * H, 0.032 * H, 0.005 * H, 28),
      woodMat,
    )
    palette.position.set(-0.056 * H, 0.012 * H, 0.042 * H)
    padGroup.add(palette)

    // Right hand holds plein-air watercolor brush passing directly through `(0, 0, 0)`
    const brushGroup = new THREE.Group()
    brushGroup.name = 'prop_watercolorBrush'
    brushGroup.rotation.set(1.05, 0.22, 0.18)
    rig.propPivotR.add(brushGroup)

    const handle = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0038 * H, 0.0058 * H, 0.135 * H, 20),
      darkIronwoodMat,
    )
    handle.rotation.x = Math.PI * 0.5
    handle.position.z = 0.01 * H
    const ferrule = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0042 * H, 0.0048 * H, 0.02 * H, 20),
      brassMat,
    )
    ferrule.rotation.x = Math.PI * 0.5
    ferrule.position.z = -0.065 * H
    const bristleTip = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.0046 * H, -0.012 * H],
          [0.003 * H, 0.001 * H],
          [0.0003 * H, 0.012 * H],
        ],
        20,
        12,
      ),
      makeStudioGouacheMat(tracker, '#2c7696', 0.78),
    )
    bristleTip.rotation.x = -Math.PI * 0.5
    bristleTip.position.z = -0.086 * H
    brushGroup.add(handle, ferrule, bristleTip)
  }

  // --------------------------------------------------------------------------
  // 8. `school_satchel_pinwheel`: Cross-Body Satchel + Spinning 6-Vane Gouache Pinwheel
  // --------------------------------------------------------------------------
  else if (prop === 'school_satchel_pinwheel') {
    res.restShoulderRPitch = -0.46
    res.restShoulderRRoll = 0.06
    res.restElbowRPitch = -0.72
    res.gripModeL = 'relaxed_open'
    res.gripModeR = 'cylindrical_grip'

    // 1) Cross-body highland student satchel mounted on `backBasketPivot` + diagonal strap
    const satchelGroup = new THREE.Group()
    satchelGroup.name = 'prop_schoolCrossBodySatchel'
    rig.backBasketPivot.add(satchelGroup)

    const satchelMat = makeStudioGouacheMat(tracker, '#b84c38', 0.84, {
      map: getLinenApronAndPlaidTexture(),
    })
    const bagBody = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.155 * H, 0.145 * H, 0.072 * H, 0.28, 0.34),
      satchelMat,
    )
    bagBody.position.set(-rig.halfTorsoW * 0.52, -0.14 * H, 0.02 * H)
    bagBody.rotation.y = -0.28
    bagBody.castShadow = true
    const bagFlap = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.16 * H, 0.068 * H, 0.078 * H, 0.34, 0.34),
      rattanMat,
    )
    bagFlap.position.set(-rig.halfTorsoW * 0.52, -0.095 * H, 0.022 * H)
    bagFlap.rotation.y = -0.28
    const clasp = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.02 * H, 0.024 * H, 0.012 * H, 0.36, 0.3),
      brassMat,
    )
    clasp.position.set(-rig.halfTorsoW * 0.58, -0.12 * H, -0.018 * H)
    satchelGroup.add(bagBody, bagFlap, clasp)

    const strapZ = rig.halfTorsoW * 0.68
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-rig.halfTorsoW * 0.52, -0.07 * H, 0.01 * H),
      new THREE.Vector3(rig.clavicleHalfX * 1.35, rig.thoracicLen * 0.56, strapZ + 0.01 * H),
      new THREE.Vector3(0.02 * H, 0.02 * H, strapZ + rig.halfTorsoW * 0.72),
      new THREE.Vector3(-rig.halfTorsoW * 0.62, -0.1 * H, strapZ * 0.5),
    ])
    const crossStrap = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TubeGeometry(strapCurve, 22, 0.0095 * H, 14, false)),
      ),
      rattanMat,
    )
    satchelGroup.add(crossStrap)

    // 2) Bamboo stick gripped right through `(0, 0, 0)` + 6-vane gouache pinwheel (`pinwheelRotor`)
    const pinwheelGroup = new THREE.Group()
    pinwheelGroup.name = 'prop_gouachePinwheel6Vane'
    pinwheelGroup.rotation.x = 0.88
    rig.propPivotR.add(pinwheelGroup)

    const stick = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0055 * H, 0.0065 * H, 0.25 * H, 20),
      curedBambooMat,
    )
    stick.position.set(0, 0.085 * H, 0)
    pinwheelGroup.add(stick)

    const rotor = new THREE.Group()
    rotor.name = 'pinwheelRotor'
    rotor.position.set(0, 0.205 * H, 0.016 * H)
    const vanePalette = [
      '#e24d3e',
      '#f0be46',
      '#58a272',
      '#4686b8',
      '#e89bb0',
      '#efe5cc',
    ]
    const vaneGeo = createSmoothTurnedLatheGeo(
      tracker,
      [
        [0.024 * H, -0.032 * H],
        [0.018 * H, -0.004 * H],
        [0.002 * H, 0.034 * H],
      ],
      20,
      12,
      0.004 * H,
      0.002 * H,
    )
    for (let v = 0; v < 6; v++) {
      const ang = (v / 6) * TWO_PI
      const vane = new THREE.Mesh(
        vaneGeo,
        makeStudioGouacheMat(tracker, vanePalette[v], 0.8, { side: THREE.DoubleSide }),
      )
      vane.scale.set(1.0, 1.0, 0.32)
      vane.position.set(Math.cos(ang) * 0.033 * H, Math.sin(ang) * 0.033 * H, 0)
      vane.rotation.set(0.28, 0, ang - Math.PI * 0.55)
      rotor.add(vane)
    }
    const hubBead = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.011 * H, 20, 16)),
      ),
      woodMat,
    )
    hubBead.position.z = 0.006 * H
    rotor.add(hubBead)

    pinwheelGroup.add(rotor)
    res.pinwheelRotor = rotor
    rig.pinwheelRotor = rotor
  }

  // --------------------------------------------------------------------------
  // 9. `bamboo_wine_ladle`: Long Cured-Bamboo Corn-Wine Distiller's Ladle (`Gáo Tre`)
  // --------------------------------------------------------------------------
  else if (prop === 'bamboo_wine_ladle') {
    res.restShoulderRPitch = -0.38
    res.restShoulderRRoll = 0.06
    res.restElbowRPitch = -0.66
    res.gripModeL = 'relaxed_open'
    res.gripModeR = 'cylindrical_grip'

    const ladleGroup = new THREE.Group()
    ladleGroup.name = 'prop_bambooWineLadle'
    ladleGroup.rotation.x = 1.04
    rig.propPivotR.add(ladleGroup)

    // Bamboo shaft passing directly through `(0, 0, 0)` palm grip
    const shaft = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.008 * H, 0.0095 * H, 0.44 * H, 20),
      curedBambooMat,
    )
    shaft.rotation.x = Math.PI * 0.42
    shaft.position.set(0, -0.03 * H, 0.14 * H)
    ladleGroup.add(shaft)

    const nodeRingGeo = trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.01 * H, 0.0025 * H, 10, 22)),
    )
    for (const d of [0.04, 0.18]) {
      const nodeRing = new THREE.Mesh(nodeRingGeo, rattanMat)
      nodeRing.rotation.x = -0.08
      nodeRing.position.set(0, -0.03 * H - (d - 0.14) * 0.25 * H, d * H)
      ladleGroup.add(nodeRing)
    }

    // Hollowed bamboo-node ladle cup brimming with golden-amber corn wine
    const cup = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.028 * H, -0.035 * H],
          [0.033 * H, 0],
          [0.0355 * H, 0.035 * H],
        ],
        28,
        14,
        0.003 * H,
        0.002 * H,
      ),
      bambooWovenMat,
    )
    cup.position.set(0, -0.085 * H, 0.345 * H)
    const wineSurface = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CircleGeometry(0.031 * H, 28)),
      makeStudioGouacheMat(tracker, '#e6b85c', 0.76),
    )
    wineSurface.rotation.x = -Math.PI * 0.5
    wineSurface.position.set(0, -0.052 * H, 0.345 * H)
    ladleGroup.add(cup, wineSurface)
  }

  // --------------------------------------------------------------------------
  // 10. `dao_drum_beater_bell`: Cast-Bronze `Chuông Dao` Bell (L) + Padded Drumstick (R)
  // --------------------------------------------------------------------------
  else if (prop === 'dao_drum_beater_bell') {
    res.restShoulderLPitch = -0.46
    res.restShoulderLRoll = 0.08
    res.restElbowLPitch = -0.78
    res.restShoulderRPitch = -0.42
    res.restShoulderRRoll = -0.08
    res.restElbowRPitch = -0.7
    res.gripModeL = 'cylindrical_grip'
    res.gripModeR = 'cylindrical_grip'

    // Left hand: Cast-bronze `chuông Dao` ritual bell gripped right through `(0, 0, 0)` stem!
    const bellGroup = new THREE.Group()
    bellGroup.name = 'prop_daoBronzeBell'
    bellGroup.rotation.x = 1.18
    rig.propPivotL.add(bellGroup)

    const gripStem = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.009 * H, 0.011 * H, 0.095 * H, 24),
      brassMat,
    )
    const prongFinial = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.016 * H, 0.004 * H, 12, 24)),
      ),
      brassMat,
    )
    prongFinial.position.y = 0.052 * H

    const bellSkirt = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.052 * H, -0.118 * H],
          [0.037 * H, -0.072 * H],
          [0.024 * H, -0.048 * H],
          [0.015 * H, -0.037 * H],
        ],
        28,
        20,
        0,
        0.004 * H,
      ),
      brassMat,
    )
    bellSkirt.castShadow = true
    const clapper = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.011 * H, 20, 16)),
      ),
      forgedIronMat,
    )
    clapper.position.y = -0.108 * H
    const silkTie = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.PlaneGeometry(0.018 * H, 0.095 * H, 2, 6)),
      crimsonSilkMat,
    )
    silkTie.position.set(0.014 * H, 0.012 * H, -0.01 * H)
    bellGroup.add(gripStem, prongFinial, bellSkirt, clapper, silkTie)

    // Right hand: Turned wooden ritual drumstick with crimson cloth-padded mallet head
    const stickGroup = new THREE.Group()
    stickGroup.name = 'prop_daoPaddedDrumstick'
    stickGroup.rotation.x = 1.1
    rig.propPivotR.add(stickGroup)

    const stick = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0085 * H, 0.011 * H, 0.28 * H, 22),
      darkIronwoodMat,
    )
    stick.rotation.x = Math.PI * 0.5
    stick.position.z = 0.095 * H
    const cordGrip = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.012 * H, 0.012 * H, 0.065 * H, 22),
      crimsonSilkMat,
    )
    cordGrip.rotation.x = Math.PI * 0.5
    const paddedHead = new THREE.Mesh(
      createSoftTeaPuffGeo(tracker, 0.025 * H, 1.0, 1.0, 1.16),
      crimsonSilkMat,
    )
    paddedHead.position.z = 0.242 * H
    stickGroup.add(stick, cordGrip, paddedHead)
  }

  // --------------------------------------------------------------------------
  // 11. `shan_tea_gui_basket`: Back-Mounted Bamboo `Gùi` + Plucked Silver-Tip Tea Sprig (R)
  // --------------------------------------------------------------------------
  else if (prop === 'shan_tea_gui_basket') {
    res.restShoulderRPitch = -0.36
    res.restShoulderRRoll = -0.04
    res.restElbowRPitch = -0.72
    res.gripModeL = 'relaxed_open'
    res.gripModeR = 'pinch_delicate'

    attachShanTeaGuiOnBackSocket(rig, tracker)

    // Freshly plucked `1 tôm 2 lá` Shan Tuyết silver-tip tea sprig pinched right at `(0, 0, 0)`!
    const sprigGroup = new THREE.Group()
    sprigGroup.name = 'prop_pluckedShanTeaSprig'
    sprigGroup.rotation.set(1.08, 0.15, 0.12)
    rig.propPivotR.add(sprigGroup)

    const stemMat = makeStudioGouacheMat(tracker, '#5e8544', 0.84)
    const leafMat = makeStudioGouacheMat(tracker, '#6d9b4e', 0.82, { side: THREE.DoubleSide })
    const silverTipMat = makeStudioGouacheMat(tracker, '#e8f0d8', 0.78)

    const stem = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0028 * H, 0.0036 * H, 0.088 * H, 16),
      stemMat,
    )
    stem.position.y = 0.032 * H
    sprigGroup.add(stem)

    const leafGeo = createSmoothTurnedLatheGeo(
      tracker,
      [
        [0.005 * H, -0.025 * H],
        [0.018 * H, -0.004 * H],
        [0.002 * H, 0.026 * H],
      ],
      20,
      14,
      0.002 * H,
      0.002 * H,
    )
    for (const s of [-1, 1] as const) {
      const leaf = new THREE.Mesh(leafGeo, leafMat)
      leaf.scale.set(1.0, 1.0, 0.24)
      leaf.position.set(s * 0.022 * H, 0.042 * H + (s > 0 ? 0.01 * H : 0), 0)
      leaf.rotation.z = -s * 0.68
      sprigGroup.add(leaf)
    }

    const silverBud = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.0055 * H, -0.022 * H],
          [0.0095 * H, -0.005 * H],
          [0.0012 * H, 0.022 * H],
        ],
        20,
        14,
        0.002 * H,
        0.002 * H,
      ),
      silverTipMat,
    )
    silverBud.position.set(0, 0.086 * H, 0)
    sprigGroup.add(silverBud)
  }

  // --------------------------------------------------------------------------
  // 12. `bamboo_flute_sao`: Transverse Bamboo Flute (`Sáo Trúc`) with 6 Finger Holes & Tassel
  // --------------------------------------------------------------------------
  else if (prop === 'bamboo_flute_sao') {
    res.restShoulderRPitch = -0.8
    res.restShoulderRRoll = -0.22
    res.restElbowRPitch = -1.2
    res.restShoulderLPitch = -0.74
    res.restShoulderLRoll = 0.28
    res.restElbowLPitch = -1.14
    res.gripModeL = 'flute_fingered'
    res.gripModeR = 'flute_fingered'

    const fluteGroup = new THREE.Group()
    fluteGroup.name = 'prop_bambooFluteSao'
    rig.propPivotR.add(fluteGroup)

    // Transverse flute tube passing right across `(0, 0, 0)` finger pads toward left hand & lips
    const tube = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0105 * H, 0.0105 * H, 0.38 * H, 26),
      curedBambooMat,
    )
    tube.rotation.z = Math.PI * 0.5
    tube.position.set(-0.085 * H, 0, 0)
    tube.castShadow = true
    fluteGroup.add(tube)

    // Rattan end-bindings + 6 dark sculpted finger holes + embouchure blowhole
    const holeMat = makeStudioGouacheMat(tracker, '#221b16', 0.88)
    const bandGeo = trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.011 * H, 0.0026 * H, 10, 24)),
    )
    for (const rx of [-0.265, 0.095]) {
      const band = new THREE.Mesh(bandGeo, crimsonSilkMat)
      band.rotation.y = Math.PI * 0.5
      band.position.set(rx * H, 0, 0)
      fluteGroup.add(band)
    }

    const holeGeo = createSmoothShaftGeo(tracker, 0.0034 * H, 0.0034 * H, 0.004 * H, 18)
    const holeOffsets = [-0.21, -0.13, -0.1, -0.07, -0.03, 0.0, 0.03]
    for (let h = 0; h < holeOffsets.length; h++) {
      const hole = new THREE.Mesh(holeGeo, holeMat)
      hole.position.set(holeOffsets[h] * H, 0.0095 * H, 0)
      fluteGroup.add(hole)
    }

    // Swaying crimson silk knot & tassel at far end of flute
    const knot = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.0095 * H, 18, 14)),
      ),
      brassMat,
    )
    knot.position.set(-0.268 * H, -0.016 * H, 0)
    const tassel = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.016 * H, -0.041 * H],
          [0.011 * H, -0.004 * H],
          [0.003 * H, 0.041 * H],
        ],
        24,
        14,
        0.003 * H,
        0.002 * H,
      ),
      crimsonSilkMat,
    )
    tassel.position.set(-0.268 * H, -0.058 * H, 0)
    fluteGroup.add(knot, tassel)
  }

  // --------------------------------------------------------------------------
  // 13. `dan_tinh_lute`: Tày Bottle-Gourd 3-String `Đàn Tính` + Silk Tassel + `Chùm Xóc Nhạc`
  // --------------------------------------------------------------------------
  else if (prop === 'dan_tinh_lute') {
    res.restShoulderRPitch = -0.66
    res.restShoulderRRoll = -0.2
    res.restElbowRPitch = -0.88
    res.restShoulderLPitch = -0.62
    res.restShoulderLRoll = 0.16
    res.restElbowLPitch = -0.86
    res.gripModeL = 'lute_neck_pluck'
    res.gripModeR = 'lute_neck_pluck'

    const gourdMat = makeStudioGouacheMat(tracker, '#d89538', 0.78)
    const soundboardMat = makeStudioGouacheMat(tracker, '#e8cfa2', 0.83)
    const stringMat = makeStudioGouacheMat(tracker, '#f4ebd2', 0.78)

    const luteGroup = new THREE.Group()
    luteGroup.name = 'prop_danTinhLute'
    const neckTiltZ = 0.92
    // Offset forward (+Z) clear of ribs & right forearm so soundboard and 3 strings sit cleanly in front
    luteGroup.position.set(0.068 * H, 0.092 * H, rig.halfTorsoW * 1.18 + 0.052 * H)
    luteGroup.rotation.set(0.04, 0.12, neckTiltZ)
    rig.lumbarGroup.add(luteGroup)

    // 1) Hollow dried bottle-gourd resonator (`bầu đàn`) + paulownia soundboard + rosette & bridge
    const gourdR = 0.064 * H
    const gourdGeo = createSmoothTurnedLatheGeo(
      tracker,
      [
        [gourdR * 0.54, -0.084 * H],
        [gourdR * 0.92, -0.052 * H],
        [gourdR, -0.014 * H],
        [gourdR * 0.94, 0.028 * H],
      ],
      30,
      22,
      0.01 * H,
      0,
    )
    gourdGeo.rotateX(Math.PI * 0.5)
    computeSeamlessSmoothNormals(gourdGeo)
    const gourdMesh = new THREE.Mesh(gourdGeo, gourdMat)
    gourdMesh.castShadow = true
    luteGroup.add(gourdMesh)

    const faceZ = 0.0285 * H
    const faceBoard = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CircleGeometry(gourdR * 0.94, 30)),
      soundboardMat,
    )
    faceBoard.position.z = faceZ
    const rosette = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(gourdR * 0.24, 0.0025 * H, 10, 26)),
      ),
      darkIronwoodMat,
    )
    rosette.position.set(0, 0.012 * H, faceZ + 0.002 * H)
    const bridge = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.032 * H, 0.006 * H, 0.009 * H, 0.3, 0.3),
      darkIronwoodMat,
    )
    bridge.position.set(0, -0.022 * H, faceZ + 0.0045 * H)
    luteGroup.add(faceBoard, rosette, bridge)

    // 2) Long slender ironwood neck (`cần đàn`) + curved dragon-scroll pegbox + 3 tuning pegs + 3 strings
    const neckLen = 0.49 * H
    const neckMesh = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0085 * H, 0.0115 * H, neckLen, 22),
      darkIronwoodMat,
    )
    neckMesh.position.set(0, neckLen * 0.5 - 0.035 * H, 0.012 * H)
    neckMesh.castShadow = true
    luteGroup.add(neckMesh)

    const neckTopY = neckLen - 0.035 * H
    const scrollCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, neckTopY - 0.01 * H, 0.012 * H),
      new THREE.Vector3(0, neckTopY + 0.034 * H, 0.018 * H),
      new THREE.Vector3(0, neckTopY + 0.058 * H, 0.044 * H),
      new THREE.Vector3(0, neckTopY + 0.044 * H, 0.06 * H),
    ])
    const peghead = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TubeGeometry(scrollCurve, 18, 0.0078 * H, 14, false)),
      ),
      darkIronwoodMat,
    )
    luteGroup.add(peghead)

    const pegGeo = createSmoothShaftGeo(tracker, 0.0026 * H, 0.0038 * H, 0.046 * H, 18)
    for (let p = 0; p < 3; p++) {
      const side = p === 1 ? -1 : 1
      const py = neckTopY - (0.048 - p * 0.022) * H
      const peg = new THREE.Mesh(pegGeo, woodMat)
      peg.rotation.z = Math.PI * 0.5
      peg.position.set(side * 0.021 * H, py, 0.013 * H)
      luteGroup.add(peg)
    }

    const strLen = neckTopY + 0.004 * H
    const strGeo = trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.CylinderGeometry(0.0011 * H, 0.0011 * H, strLen, 12)),
    )
    for (let s = -1; s <= 1; s++) {
      const str = new THREE.Mesh(strGeo, stringMat)
      str.position.set(s * 0.0065 * H, (neckTopY - 0.04 * H) * 0.5, faceZ + 0.008 * H)
      str.rotation.x = -0.032
      luteGroup.add(str)
    }

    // 3) Swaying crimson silk tassel hanging vertically from headstock
    const tasselMount = new THREE.Group()
    tasselMount.position.set(0, neckTopY + 0.042 * H, 0.056 * H)
    tasselMount.rotation.z = -neckTiltZ
    const goldKnot = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.009 * H, 18, 14)),
      ),
      brassMat,
    )
    goldKnot.position.y = -0.024 * H
    const fringe = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.021 * H, -0.048 * H],
          [0.014 * H, -0.006 * H],
          [0.003 * H, 0.048 * H],
        ],
        24,
        14,
        0.003 * H,
        0.002 * H,
      ),
      crimsonSilkMat,
    )
    fringe.position.y = -0.074 * H
    tasselMount.add(goldKnot, fringe)
    luteGroup.add(tasselMount)

    // 4) Plucked bamboo/horn plectrum in right hand `(0, 0, 0)` + brass `Chùm Xóc Nhạc` ankle ring
    const pick = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.015 * H, 0.026 * H, 0.004 * H, 0.42, 0.34),
      curedBambooMat,
    )
    rig.propPivotR.add(pick)

    const xocGroup = new THREE.Group()
    xocGroup.name = 'prop_chumXocNhacAnkle'
    xocGroup.position.set(0, 0.014 * H, 0.008 * H)
    const xocRing = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.046 * H, 0.006 * H, 12, 26)),
      ),
      brassMat,
    )
    xocRing.rotation.x = Math.PI * 0.5
    xocGroup.add(xocRing)
    const jingleGeo = trackStudioGeo(
      tracker,
      computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.012 * H, 20, 16)),
    )
    for (let b = -1; b <= 1; b++) {
      const ang = b * 0.46
      const jingle = new THREE.Mesh(jingleGeo, brassMat)
      jingle.position.set(Math.sin(ang) * 0.051 * H, 0, Math.cos(ang) * 0.051 * H)
      xocGroup.add(jingle)
    }
    rig.ankleR.add(xocGroup)
  }

  // --------------------------------------------------------------------------
  // 14. `loom_shuttle_beater`: Boat Shuttle + Yarn Bobbin (R) & Weaver's Beater Sword (L)
  // --------------------------------------------------------------------------
  else if (prop === 'loom_shuttle_beater') {
    res.restShoulderLPitch = -0.58
    res.restShoulderLRoll = 0.14
    res.restElbowLPitch = -0.82
    res.restShoulderRPitch = -0.58
    res.restShoulderRRoll = -0.14
    res.restElbowRPitch = -0.82
    res.gripModeL = 'cylindrical_grip'
    res.gripModeR = 'pinch_delicate'

    // Right hand: Polished boat-shaped hardwood loom shuttle (`con thoi thổ cẩm`) + wound yarn bobbin
    const shuttleGroup = new THREE.Group()
    shuttleGroup.name = 'prop_loomBoatShuttle'
    rig.propPivotR.add(shuttleGroup)

    const boatGeo = createSmoothTurnedLatheGeo(
      tracker,
      [
        [0.004 * H, -0.102 * H],
        [0.0165 * H, -0.064 * H],
        [0.022 * H, 0],
        [0.0165 * H, 0.064 * H],
        [0.004 * H, 0.102 * H],
      ],
      28,
      22,
      0.004 * H,
      0.004 * H,
    )
    boatGeo.rotateZ(Math.PI * 0.5)
    boatGeo.scale(1.0, 0.62, 0.88)
    computeSeamlessSmoothNormals(boatGeo)
    const boatBody = new THREE.Mesh(boatGeo, woodMat)
    boatBody.castShadow = true

    const bobbin = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.01 * H, 0.01 * H, 0.078 * H, 22),
      crimsonSilkMat,
    )
    bobbin.rotation.z = Math.PI * 0.5
    bobbin.position.y = 0.006 * H
    const weftThread = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(
          new THREE.CylinderGeometry(0.0014 * H, 0.0014 * H, 0.095 * H, 12),
        ),
      ),
      crimsonSilkMat,
    )
    weftThread.rotation.z = 0.85
    weftThread.position.set(-0.045 * H, -0.022 * H, 0.02 * H)
    shuttleGroup.add(boatBody, bobbin, weftThread)

    // Left hand: Carved beveled ironwood weaver's beater batten (`dao dệt`) gripped at `(0, 0, 0)`
    const beaterGroup = new THREE.Group()
    beaterGroup.name = 'prop_loomBeaterSword'
    beaterGroup.rotation.z = -0.12
    rig.propPivotL.add(beaterGroup)

    const beaterGrip = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0085 * H, 0.0095 * H, 0.085 * H, 20),
      darkIronwoodMat,
    )
    beaterGrip.rotation.z = Math.PI * 0.5
    const beaterBlade = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.28 * H, 0.008 * H, 0.036 * H, 0.34, 0.36),
      darkIronwoodMat,
    )
    beaterBlade.position.set(0.165 * H, 0, 0)
    beaterGroup.add(beaterGrip, beaterBlade)
  }

  // --------------------------------------------------------------------------
  // 15. `forging_tongs_hammer`: Blacksmith Tongs + Glowing Billet (L) & Cross-Peen Hammer (R)
  // --------------------------------------------------------------------------
  else if (prop === 'forging_tongs_hammer') {
    res.restShoulderLPitch = -0.52
    res.restShoulderLRoll = 0.1
    res.restElbowLPitch = -0.68
    res.restShoulderRPitch = -0.48
    res.restShoulderRRoll = -0.12
    res.restElbowRPitch = -0.78
    res.gripModeL = 'cylindrical_grip'
    res.gripModeR = 'cylindrical_grip'

    // Miyazaki gouache blackbody glowing forge billet materials (`roughness >= 0.76`, `nocturnal: true`)
    const billetOuterMat = makeStudioGouacheMat(tracker, '#df5216', 0.78, {
      emissive: '#ef5d18',
      emissiveIntensity: 0.68,
      nocturnal: true,
    })
    const billetCoreMat = makeStudioGouacheMat(tracker, '#ffd56c', 0.76, {
      emissive: '#ffbe42',
      emissiveIntensity: 0.82,
      nocturnal: true,
    })
    const wornStrikeEdgeMat = makeStudioGouacheMat(tracker, '#6d7580', 0.76, { metalness: 0.08 })

    // Left hand: Forged iron tongs (`kìm rèn`) with twin reins passing directly through `(0, 0, 0)`!
    const tongsGroup = new THREE.Group()
    tongsGroup.name = 'prop_forgingTongsAndBillet'
    tongsGroup.rotation.x = 1.15
    rig.propPivotL.add(tongsGroup)

    const reinGeo = createSmoothShaftGeo(tracker, 0.0055 * H, 0.0068 * H, 0.34 * H, 18)
    for (const sx of [-1, 1] as const) {
      const rein = new THREE.Mesh(reinGeo, forgedIronMat)
      rein.rotation.x = Math.PI * 0.5
      rein.rotation.y = -sx * 0.065
      rein.position.set(sx * 0.009 * H, 0, 0.11 * H)
      tongsGroup.add(rein)
    }
    const pivotBoss = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.013 * H, 0.013 * H, 0.016 * H, 22),
      forgedIronMat,
    )
    pivotBoss.position.set(0, 0, 0.235 * H)
    tongsGroup.add(pivotBoss)

    // Clamped chamfered glowing `dao quắm` ember iron billet + hot marigold core highlight
    const hotBillet = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.03 * H, 0.013 * H, 0.145 * H, 0.26, 0.3),
      billetOuterMat,
    )
    hotBillet.position.set(0, 0, 0.34 * H)
    const hotCore = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.02 * H, 0.015 * H, 0.088 * H, 0.3, 0.3),
      billetCoreMat,
    )
    hotCore.position.set(0, 0, 0.352 * H)
    tongsGroup.add(hotBillet, hotCore)

    // Right hand: Ash-hafted cross-peen blacksmith hammer (`búa rèn`) gripped right at `(0, 0, 0)`!
    const hammerGroup = new THREE.Group()
    hammerGroup.name = 'prop_crossPeenHammer'
    hammerGroup.rotation.x = 1.12
    rig.propPivotR.add(hammerGroup)

    const haft = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0085 * H, 0.0108 * H, 0.27 * H, 22),
      woodMat,
    )
    haft.rotation.x = Math.PI * 0.5
    haft.position.z = 0.09 * H
    haft.castShadow = true

    // Chamfered forged striking poll + rounded cross-peen wedge (zero raw BoxGeometry!)
    const hammerHead = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.038 * H, 0.056 * H, 0.038 * H, 0.28, 0.28),
      forgedIronMat,
    )
    hammerHead.position.set(0, -0.01 * H, 0.205 * H)
    hammerHead.castShadow = true

    const strikeFace = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.036 * H, 0.008 * H, 0.036 * H, 0.28, 0.3),
      wornStrikeEdgeMat,
    )
    strikeFace.position.set(0, -0.04 * H, 0.205 * H)

    const crossPeen = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.036 * H, 0.03 * H, 0.02 * H, 0.38, 0.36),
      forgedIronMat,
    )
    crossPeen.position.set(0, 0.031 * H, 0.205 * H)

    hammerGroup.add(haft, hammerHead, strikeFace, crossPeen)
  }

  // --------------------------------------------------------------------------
  // 16. `tea_roasting_paddle`: Seasoned Wooden Tea-Roasting Stir Paddle (R) + Bamboo Scoop (L)
  // --------------------------------------------------------------------------
  else if (prop === 'tea_roasting_paddle') {
    res.restShoulderLPitch = -0.46
    res.restShoulderLRoll = 0.12
    res.restElbowLPitch = -0.74
    res.restShoulderRPitch = -0.52
    res.restShoulderRRoll = -0.12
    res.restElbowRPitch = -0.76
    res.gripModeL = 'pinch_delicate'
    res.gripModeR = 'cylindrical_grip'

    const roastedLeafMat = makeStudioGouacheMat(tracker, '#4a6b3c', 0.85)
    const silverTipMat = makeStudioGouacheMat(tracker, '#dce5c8', 0.8)

    // Right hand: Wooden Shan Tuyết wok roasting paddle (`xẻng gỗ sao chè`) gripped at `(0, 0, 0)`
    const paddleGroup = new THREE.Group()
    paddleGroup.name = 'prop_teaRoastingPaddle'
    paddleGroup.rotation.x = 1.15
    rig.propPivotR.add(paddleGroup)

    const shaft = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0085 * H, 0.01 * H, 0.28 * H, 20),
      curedBambooMat,
    )
    shaft.rotation.x = Math.PI * 0.46
    shaft.position.set(0, -0.01 * H, 0.1 * H)

    const blade = new THREE.Mesh(
      createRoundedBevelBlockGeo(tracker, 0.072 * H, 0.009 * H, 0.125 * H, 0.38, 0.34),
      woodMat,
    )
    blade.rotation.x = -0.14
    blade.position.set(0, -0.025 * H, 0.275 * H)
    blade.castShadow = true
    paddleGroup.add(shaft, blade)

    for (let l = 0; l < 4; l++) {
      const leaf = new THREE.Mesh(
        createSoftTeaPuffGeo(tracker, 0.011 * H, 1.3, 0.5, 0.85),
        l % 2 === 0 ? roastedLeafMat : silverTipMat,
      )
      leaf.position.set(
        (l - 1.5) * 0.014 * H,
        -0.018 * H,
        0.265 * H + (l % 2) * 0.022 * H,
      )
      paddleGroup.add(leaf)
    }

    // Left hand: Small woven bamboo tea-aroma tasting scoop (`xúc trà tre`) pinched at `(0, 0, 0)`
    const scoopGroup = new THREE.Group()
    scoopGroup.name = 'prop_teaTastingScoop'
    scoopGroup.rotation.x = 1.18
    rig.propPivotL.add(scoopGroup)

    const scoopDish = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(
          new THREE.CylinderGeometry(
            0.036 * H,
            0.028 * H,
            0.068 * H,
            26,
            4,
            false,
            0,
            Math.PI * 1.25,
          ),
        ),
      ),
      bambooWovenMat,
    )
    scoopDish.rotation.z = Math.PI * 0.5
    scoopDish.rotation.y = Math.PI * 0.5
    scoopDish.position.set(0, 0, 0.03 * H)
    const samplePuff = new THREE.Mesh(
      createSoftTeaPuffGeo(tracker, 0.018 * H, 1.1, 0.65, 1.1),
      silverTipMat,
    )
    samplePuff.position.set(0, 0.006 * H, 0.038 * H)
    scoopGroup.add(scoopDish, samplePuff)
  }

  // --------------------------------------------------------------------------
  // 17. `bamboo_fishing_rod`: Curved Tapered Segmented Golden-Bamboo Rod + Bobber
  // --------------------------------------------------------------------------
  else if (prop === 'bamboo_fishing_rod') {
    res.restShoulderLPitch = -0.14
    res.restShoulderLRoll = -0.05
    res.restElbowLPitch = -0.28
    res.restShoulderRPitch = -0.46
    res.restShoulderRRoll = 0.02
    res.restElbowRPitch = -0.72
    res.gripModeL = 'relaxed_open'
    res.gripModeR = 'cylindrical_grip'

    const goldenBambooMat = makeStudioGouacheMat(tracker, '#d8af56', 0.78)
    const bambooNodeMat = makeStudioGouacheMat(tracker, '#5c3b1e', 0.86)
    const rattanGripMat = makeStudioGouacheMat(tracker, '#704926', 0.85, {
      map: getWovenBambooGuiTexture(),
    })
    const silkLineMat = makeStudioGouacheMat(tracker, '#f0ead8', 0.8)
    const bobberCrimsonMat = makeStudioGouacheMat(tracker, '#cf2c24', 0.78)
    const bobberIvoryMat = makeStudioGouacheMat(tracker, '#f5efe0', 0.78)

    const rodGroup = new THREE.Group()
    rodGroup.name = 'prop_bambooFishingRod'
    rodGroup.rotation.set(1.18, -0.14, 0)
    rig.propPivotR.add(rodGroup)

    // Graceful bamboo arch passing directly through `(0, 0, 0)` right palm center
    const rodCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.13 * H, -0.22 * H),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.08 * H, 0.14 * H),
      new THREE.Vector3(0, 0.28 * H, 0.52 * H),
      new THREE.Vector3(0, 0.44 * H, 0.86 * H),
      new THREE.Vector3(0, 0.49 * H, 1.12 * H),
    ])

    const nodeUs = [0.27, 0.4, 0.53, 0.66, 0.79, 0.91]
    const culmRadiusAtU = (u: number): number => {
      const baseR = (0.0112 - 0.0089 * Math.pow(Math.max(0, Math.min(1, u)), 0.84)) * H
      let swell = 0
      for (let k = 0; k < nodeUs.length; k++) {
        const du = (u - nodeUs[k]) / 0.016
        swell += Math.exp(-du * du) * 0.12
      }
      return baseR * (1.0 + swell)
    }

    // 1. Curved tapered segmented golden-bamboo culm
    const culmMesh = new THREE.Mesh(
      createTaperedCurvedCulmGeo(tracker, rodCurve, 0, 1, 38, 16, culmRadiusAtU),
      goldenBambooMat,
    )
    culmMesh.castShadow = true
    rodGroup.add(culmMesh)

    // 2. Dark bamboo nodal rings along the culm
    const _zAxis = new THREE.Vector3(0, 0, 1)
    const _pt = new THREE.Vector3()
    const _tan = new THREE.Vector3()
    for (let k = 0; k < nodeUs.length; k++) {
      const u = nodeUs[k]
      rodCurve.getPointAt(u, _pt)
      rodCurve.getTangentAt(u, _tan).normalize()
      const rNode = culmRadiusAtU(u) * 0.96
      const ring = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.TorusGeometry(rNode, rNode * 0.26, 10, 22)),
        ),
        bambooNodeMat,
      )
      ring.position.copy(_pt)
      ring.quaternion.setFromUnitVectors(_zAxis, _tan)
      rodGroup.add(ring)
    }

    // 3. Rattan palm grip wrap (main right grip + fore-grip wrap) & rounded butt pommel
    const palmGripMesh = new THREE.Mesh(
      createTaperedCurvedCulmGeo(
        tracker,
        new THREE.CatmullRomCurve3([
          rodCurve.getPointAt(0.03),
          rodCurve.getPointAt(0.11),
          rodCurve.getPointAt(0.19),
          rodCurve.getPointAt(0.24),
        ]),
        0,
        1,
        14,
        16,
        (t) => culmRadiusAtU(0.03 + t * 0.21) * 1.28,
      ),
      rattanGripMat,
    )
    palmGripMesh.castShadow = true
    rodGroup.add(palmGripMesh)

    const foreGripMesh = new THREE.Mesh(
      createTaperedCurvedCulmGeo(
        tracker,
        new THREE.CatmullRomCurve3([
          rodCurve.getPointAt(0.26),
          rodCurve.getPointAt(0.3),
          rodCurve.getPointAt(0.34),
        ]),
        0,
        1,
        10,
        16,
        (t) => culmRadiusAtU(0.26 + t * 0.08) * 1.2,
      ),
      rattanGripMat,
    )
    rodGroup.add(foreGripMesh)

    for (const collarU of [0.03, 0.24, 0.26, 0.34]) {
      rodCurve.getPointAt(collarU, _pt)
      rodCurve.getTangentAt(collarU, _tan).normalize()
      const rCollar = culmRadiusAtU(collarU) * 1.26
      const collar = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(
            new THREE.TorusGeometry(rCollar, 0.0022 * H, 10, 20),
          ),
        ),
        bambooNodeMat,
      )
      collar.position.copy(_pt)
      collar.quaternion.setFromUnitVectors(_zAxis, _tan)
      rodGroup.add(collar)
    }

    const buttPt = rodCurve.getPointAt(0)
    const buttCap = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.0135 * H, 18, 14)),
      ),
      bambooNodeMat,
    )
    buttCap.position.copy(buttPt)
    rodGroup.add(buttCap)

    // 4. Brass line guides along underside of rod + tip-top guide eyelet
    const guideUs = [0.43, 0.6, 0.77, 0.91]
    for (let g = 0; g < guideUs.length; g++) {
      const u = guideUs[g]
      rodCurve.getPointAt(u, _pt)
      rodCurve.getTangentAt(u, _tan).normalize()
      const rShaft = culmRadiusAtU(u)
      const eyeR = (0.0068 - g * 0.001) * H
      const sleeve = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(
            new THREE.TorusGeometry(rShaft * 1.12, 0.0014 * H, 8, 18),
          ),
        ),
        brassMat,
      )
      sleeve.position.copy(_pt)
      sleeve.quaternion.setFromUnitVectors(_zAxis, _tan)
      rodGroup.add(sleeve)

      const eye = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          computeSeamlessSmoothNormals(new THREE.TorusGeometry(eyeR, 0.0013 * H, 8, 18)),
        ),
        brassMat,
      )
      eye.position.set(_pt.x, _pt.y - rShaft - eyeR * 0.85, _pt.z)
      eye.quaternion.setFromUnitVectors(_zAxis, _tan)
      rodGroup.add(eye)
    }

    const tipPt = rodCurve.getPointAt(1.0)
    const tipEye = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.0036 * H, 0.0011 * H, 8, 16)),
      ),
      brassMat,
    )
    tipEye.position.set(tipPt.x, tipPt.y - 0.003 * H, tipPt.z + 0.002 * H)
    rodGroup.add(tipEye)

    // 5. Taut silk line dropping vertically from rod tip to crimson & ivory bobber
    const lineDropLen = 0.42 * H
    const silkLine = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0013 * H, 0.0013 * H, lineDropLen, 10),
      silkLineMat,
    )
    silkLine.position.set(tipPt.x, tipPt.y - lineDropLen * 0.5 - 0.003 * H, tipPt.z + 0.002 * H)
    rodGroup.add(silkLine)

    // 6. Sculpted two-tone crimson & ivory fishing bobber (`phao câu`)
    const bobberGroup = new THREE.Group()
    bobberGroup.name = 'prop_bambooRodBobber'
    bobberGroup.position.set(tipPt.x, tipPt.y - lineDropLen - 0.022 * H, tipPt.z + 0.002 * H)
    rodGroup.add(bobberGroup)

    const quillStem = new THREE.Mesh(
      createSmoothShaftGeo(tracker, 0.0018 * H, 0.0018 * H, 0.068 * H, 12),
      bambooNodeMat,
    )
    const swivelBead = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.SphereGeometry(0.0034 * H, 12, 10)),
      ),
      brassMat,
    )
    swivelBead.position.y = 0.032 * H

    const bobberTopCrimson = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.0145 * H, 0],
          [0.0132 * H, 0.009 * H],
          [0.0085 * H, 0.017 * H],
          [0.0025 * H, 0.021 * H],
        ],
        22,
        12,
        0,
        0.002 * H,
      ),
      bobberCrimsonMat,
    )
    const bobberBottomIvory = new THREE.Mesh(
      createSmoothTurnedLatheGeo(
        tracker,
        [
          [0.0025 * H, -0.025 * H],
          [0.0095 * H, -0.015 * H],
          [0.0142 * H, -0.005 * H],
          [0.0145 * H, 0],
        ],
        22,
        12,
        0.002 * H,
        0,
      ),
      bobberIvoryMat,
    )
    const bobberBelt = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        computeSeamlessSmoothNormals(new THREE.TorusGeometry(0.0144 * H, 0.0018 * H, 10, 22)),
      ),
      bambooNodeMat,
    )
    bobberBelt.rotation.x = Math.PI * 0.5

    bobberGroup.add(quillStem, swivelBead, bobberTopCrimson, bobberBottomIvory, bobberBelt)
  }

  // Sync rest posture & hand grip modes directly onto `rig` for standalone callers
  rig.restShoulderLPitch = res.restShoulderLPitch ?? rig.restShoulderLPitch
  rig.restShoulderLRoll = res.restShoulderLRoll ?? rig.restShoulderLRoll
  rig.restElbowLPitch = res.restElbowLPitch ?? rig.restElbowLPitch
  rig.restShoulderRPitch = res.restShoulderRPitch ?? rig.restShoulderRPitch
  rig.restShoulderRRoll = res.restShoulderRRoll ?? rig.restShoulderRRoll
  rig.restElbowRPitch = res.restElbowRPitch ?? rig.restElbowRPitch
  rig.restArmRPitchRad = rig.restShoulderRPitch
  rig.restArmRRollRad = rig.restShoulderRRoll
  rig.state.gripModeL = res.gripModeL
  rig.state.gripModeR = res.gripModeR

  enforceStudioCharacterGouache(rig.bodyGroup, sharedUniforms ?? tracker.sharedUniforms)
  return res
}
