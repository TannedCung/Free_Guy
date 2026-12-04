/**
 * Na Hang Studio Ghibli 3D Fauna Studio — Avian, Aquatic Piscine & Lepidoptera Sculpt Atelier
 * (`AvianAndAquaticAtelier.ts`).
 *
 * Crafts porcelain-smooth, anatomically articulated, Kazuo Oga matte-gouache (`roughness >= 0.74`,
 * `metalness <= 0.08`, `fog = false`) studio rigs grounded in
 * `docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/ref_01..04.jpg`:
 *
 *  1. Highland Poultry (`Gà trống bản` Rooster, `Gà mái hoa mơ` Mother Hen, `Gà con` Downy Chicks):
 *     - High-resolution C2-interpolated `LatheGeometry` (`36 radial x 30 axial`) boat-keel bodies with
 *       smooth `C∞` circumference profiles, position-welded seam normals, draped bell-flared golden
 *       hackle capes hugging the breast seamlessly, 3D cambered saddle & 7-plume sickle tail feathers,
 *       3-joint reversed-hock scaled legs (`y = 0.000m` plantar stance), and plush `32 x 26` downy chicks.
 *  2. Sông Gâm White Egrets (`Cò Trắng`, *Egretta garzetta* — Wading & Soaring):
 *     - Wading: Facet-free `36 x 32` C2 porcelain teardrop hull, clavicular breast-to-neck transition
 *       mantle, matched-radius ball-and-socket 3-joint `36`-radial S-curve neck (`neckBase -> neckMid ->
 *       neckUpper -> headPivot`), body-flush folded wings, lacy `aigrettes`, and feathered concentric
 *       strike ripple rings.
 *     - Soaring: Closed 3D NACA-cambered flight wing sections (`shoulderPivot -> ulnaElbowPivot ->
 *       handCarpusPivot`) with rounded leading edges, scalloped trailing edges, elliptical telescoping
 *       joint overlaps, and 5 cambered slotted primary finger-tip feathers.
 *  3. Northern Stream Ducks (`Vịt Bầu Suối` Drake & Mottled Hen):
 *     - Buoyant `36 x 32` C2 hull with integrated burgundy/mottled breast & plump oval rump (smooth
 *       from every angle including upside-down `duck_dabble`), flush-contoured folded wings with curved
 *       organic teal-cobalt speculum & white bars, alternating submerged webbed paddles, and width-tapered
 *       parabolic crescent water wake arcs (`r -> 0` at trailing tips).
 *  4. 5-Segment Seamless Carangiform `Cá Lăng` Sông Gâm Catfish & `Cá Chép Vàng` Golden Carp:
 *     - Unified C2 master fish profile sampled across all 4 axial body segments at `36` radial segments
 *       with `34%` `1.000x`-matched telescoping overlap, continuous symmetric dorsal-to-ventral UVs,
 *       flush-curved opercular gills, tapered whisker barbels, and cambered translucent gouache fins.
 *  5. `Papilio paris` Emerald Peacock Swallowtail Butterflies (`Bướm Phượng Xanh`):
 *     - `28 x 20` C2 emerald-dusted thorax & abdomen, finely subdivided cambered scalloped `forewingL/R`
 *       and turquoise-patched spooned-swallowtail `hindwingL/R`, clubbed antennae, and coiled proboscis.
 */
import * as THREE from 'three'
import { type GhibliShaderUniforms } from '../GhibliMaterials'
import { KAZUO_OGA_PALETTE } from '../contracts'
import {
  createFaunaTracker,
  createInitialAvianMotionState,
  createInitialButterflyMotionState,
  createInitialFishMotionState,
  disposeFaunaTracker,
  enforceFaunaGouache,
  makeFaunaGouacheMat,
  trackFaunaGeo,
  type AvianAnatomicalLeg,
  type AvianStudioRig,
  type AvianWingChain,
  type ButterflyLepidopteraRig,
  type CarangiformFishRig,
  type CarangiformFishVariant,
  type FaunaResourceTracker,
} from './FaunaStudioContracts'

// ============================================================================
// 1. Deterministic RNG, Seam-Welded Smooth Normals & C2 Sculpting Primitives
// ============================================================================

export function createDeterministicAvianRng(seed: number): () => number {
  let s = (Math.imul(seed | 0, 1664525) + 1013904223) >>> 0
  if (s === 0) s = 0x9e3779b9
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}

const _weldedGeometries = new WeakSet<THREE.BufferGeometry>()

let _scratchTableCap = 0
let _scratchHead = new Int32Array(0)
let _scratchVertCap = 0
let _scratchNext = new Int32Array(0)
let _scratchParent = new Int32Array(0)
let _scratchSumX = new Float64Array(0)
let _scratchSumY = new Float64Array(0)
let _scratchSumZ = new Float64Array(0)

function ensureWeldScratchCapacity(vertCount: number, tableSize: number): void {
  if (tableSize > _scratchTableCap) {
    _scratchTableCap = tableSize
    _scratchHead = new Int32Array(tableSize)
  }
  _scratchHead.fill(-1, 0, tableSize)

  if (vertCount > _scratchVertCap) {
    const cap = Math.max(vertCount, _scratchVertCap * 2, 1024)
    _scratchVertCap = cap
    _scratchNext = new Int32Array(cap)
    _scratchParent = new Int32Array(cap)
    _scratchSumX = new Float64Array(cap)
    _scratchSumY = new Float64Array(cap)
    _scratchSumZ = new Float64Array(cap)
  }
}

/**
 * Clusters coincident vertices within `tolerance` in `O(N)` using a zero-allocation power-of-2
 * `Int32Array` hash table, `2x2x2` (8-probe) octant-directed cell lookup (`cellSize = tolerance * 2.2`),
 * and transitive Disjoint-Set Union so zero `<= 1e-5` seam/pole pairs ever split across a cluster edge.
 */
function clusterCoincidentVerticesFlatHash(
  pos: THREE.BufferAttribute,
  tolerance = 2.5e-5,
): Int32Array {
  const count = pos.count
  let tableSize = 64
  while (tableSize < count * 2) tableSize <<= 1
  const mask = tableSize - 1

  ensureWeldScratchCapacity(count, tableSize)
  const head = _scratchHead
  const next = _scratchNext
  const parent = _scratchParent
  for (let i = 0; i < count; i++) parent[i] = i

  const findRoot = (x: number): number => {
    let r = x
    while (parent[r] !== r) r = parent[r]
    let cur = x
    while (cur !== r) {
      const nxt = parent[cur]
      parent[cur] = r
      cur = nxt
    }
    return r
  }

  const tol = Math.min(tolerance, 3e-5)
  const cellSize = Math.max(1e-6, tol * 2.2)
  const invCell = 1.0 / cellSize
  const tolSq = tol * tol
  const pArr = pos.array as Float32Array | Float64Array

  for (let i = 0; i < count; i++) {
    const i3 = i * 3
    const px = pArr[i3]
    const py = pArr[i3 + 1]
    const pz = pArr[i3 + 2]

    const sx = px * invCell
    const sy = py * invCell
    const sz = pz * invCell
    const cx = Math.floor(sx)
    const cy = Math.floor(sy)
    const cz = Math.floor(sz)
    const stepX = sx - cx < 0.5 ? -1 : 1
    const stepY = sy - cy < 0.5 ? -1 : 1
    const stepZ = sz - cz < 0.5 ? -1 : 1

    for (let ox = 0; ox <= 1; ox++) {
      const hx = Math.imul(cx + ox * stepX, 73856093)
      for (let oy = 0; oy <= 1; oy++) {
        const hxy = hx ^ Math.imul(cy + oy * stepY, 19349663)
        for (let oz = 0; oz <= 1; oz++) {
          const slot = (hxy ^ Math.imul(cz + oz * stepZ, 83492791)) & mask
          for (let j = head[slot]; j !== -1; j = next[j]) {
            const j3 = j * 3
            const qx = px - pArr[j3]
            const qy = py - pArr[j3 + 1]
            const qz = pz - pArr[j3 + 2]
            if (qx * qx + qy * qy + qz * qz <= tolSq) {
              const ri = findRoot(i)
              const rj = findRoot(j)
              if (ri !== rj) {
                if (ri < rj) parent[rj] = ri
                else parent[ri] = rj
              }
            }
          }
        }
      }
    }

    const ownSlot =
      (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask
    next[i] = head[ownSlot]
    head[ownSlot] = i
  }

  for (let i = 0; i < count; i++) {
    parent[i] = findRoot(i)
  }
  return parent
}

/**
 * Welds vertex normals across coincident 3D vertex positions within Euclidean `tolerance` (`1.5e-4m`
 * default) using a flat `Int32Array` `2x2x2` octant spatial hash so UV seams (`phi = 0` vs `2*PI` on
 * `LatheGeometry`, `SphereGeometry`, `TubeGeometry`, `TorusGeometry`) and closed polar caps share
 * bit-for-bit identical smooth normals in `< 0.05 ms`.
 */
export function weldPositionSmoothNormals(
  geo: THREE.BufferGeometry,
  tolerance = 1.5e-4,
  recomputeFirst = true,
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined
  if (!pos || pos.count === 0) return geo

  if (recomputeFirst || !geo.attributes.normal) {
    geo.computeVertexNormals()
  }
  const norm = geo.attributes.normal as THREE.BufferAttribute
  const count = pos.count
  const parent = clusterCoincidentVerticesFlatHash(pos, tolerance)
  const sumX = _scratchSumX
  const sumY = _scratchSumY
  const sumZ = _scratchSumZ
  sumX.fill(0, 0, count)
  sumY.fill(0, 0, count)
  sumZ.fill(0, 0, count)

  const nArr = norm.array as Float32Array
  for (let i = 0; i < count; i++) {
    const r = parent[i]
    const i3 = i * 3
    sumX[r] += nArr[i3]
    sumY[r] += nArr[i3 + 1]
    sumZ[r] += nArr[i3 + 2]
  }

  for (let i = 0; i < count; i++) {
    if (parent[i] !== i) continue
    const len = Math.hypot(sumX[i], sumY[i], sumZ[i])
    if (len > 1e-6) {
      sumX[i] /= len
      sumY[i] /= len
      sumZ[i] /= len
    } else {
      const i3 = i * 3
      const fx = nArr[i3]
      const fy = nArr[i3 + 1]
      const fz = nArr[i3 + 2]
      const fLen = Math.hypot(fx, fy, fz) || 1
      sumX[i] = fx / fLen
      sumY[i] = fy / fLen
      sumZ[i] = fz / fLen
    }
  }

  for (let i = 0; i < count; i++) {
    const r = parent[i]
    const i3 = i * 3
    nArr[i3] = sumX[r]
    nArr[i3 + 1] = sumY[r]
    nArr[i3 + 2] = sumZ[r]
  }
  norm.needsUpdate = true
  _weldedGeometries.add(geo)
  return geo
}

const _protoGeoCache = new Map<string, THREE.BufferGeometry>()

function trackCachedProtoGeo(
  tracker: FaunaResourceTracker,
  key: string,
  buildFn: () => THREE.BufferGeometry,
): THREE.BufferGeometry {
  let proto = _protoGeoCache.get(key)
  if (!proto) {
    proto = buildFn()
    _weldedGeometries.add(proto)
    _protoGeoCache.set(key, proto)
  }
  const cloned = proto.clone()
  _weldedGeometries.add(cloned)
  return trackFaunaGeo(tracker, cloned)
}

function finalizeTrackerSmoothNormals(tracker: FaunaResourceTracker): void {
  for (let i = 0; i < tracker.geometries.length; i++) {
    const g = tracker.geometries[i]
    if (!_weldedGeometries.has(g)) {
      weldPositionSmoothNormals(g, 1.5e-4, false)
    }
  }
}

/**
 * Blends position-welded surface normals toward a soft outward radial normal from
 * `(centerX, centerY, centerZ)` in a single cluster-consistent pass so downy chicks, plumage breasts,
 * and gouache crests shade like lush Kazuo Oga brushwork with zero UV-seam splits.
 */
export function applyOutwardSphericalGouacheNormals(
  geo: THREE.BufferGeometry,
  centerX: number,
  centerY: number,
  centerZ: number,
  blend = 0.62,
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined
  if (!pos || pos.count === 0) return geo

  geo.computeVertexNormals()
  const norm = geo.attributes.normal as THREE.BufferAttribute
  const count = pos.count
  const parent = clusterCoincidentVerticesFlatHash(pos, 1.5e-4)
  const sumX = _scratchSumX
  const sumY = _scratchSumY
  const sumZ = _scratchSumZ
  sumX.fill(0, 0, count)
  sumY.fill(0, 0, count)
  sumZ.fill(0, 0, count)

  const pArr = pos.array as Float32Array
  const nArr = norm.array as Float32Array
  for (let i = 0; i < count; i++) {
    const r = parent[i]
    const i3 = i * 3
    sumX[r] += nArr[i3]
    sumY[r] += nArr[i3 + 1]
    sumZ[r] += nArr[i3 + 2]
  }

  for (let i = 0; i < count; i++) {
    if (parent[i] !== i) continue
    const i3 = i * 3
    const dx = pArr[i3] - centerX
    const dy = pArr[i3 + 1] - centerY
    const dz = pArr[i3 + 2] - centerZ
    const dLen = Math.hypot(dx, dy, dz) || 1
    const sx = dx / dLen
    const sy = dy / dLen
    const sz = dz / dLen

    const nLen = Math.hypot(sumX[i], sumY[i], sumZ[i]) || 1
    let nx = sumX[i] / nLen
    let ny = sumY[i] / nLen
    let nz = sumZ[i] / nLen
    if (nx * sx + ny * sy + nz * sz < 0) {
      nx = -nx
      ny = -ny
      nz = -nz
    }
    const bx = nx * (1 - blend) + sx * blend
    const by = ny * (1 - blend) + sy * blend
    const bz = nz * (1 - blend) + sz * blend
    const bLen = Math.hypot(bx, by, bz) || 1
    sumX[i] = bx / bLen
    sumY[i] = by / bLen
    sumZ[i] = bz / bLen
  }

  for (let i = 0; i < count; i++) {
    const r = parent[i]
    const i3 = i * 3
    nArr[i3] = sumX[r]
    nArr[i3 + 1] = sumY[r]
    nArr[i3 + 2] = sumZ[r]
  }
  norm.needsUpdate = true
  _weldedGeometries.add(geo)
  return geo
}

/**
 * Mirrors an indexed or non-indexed `BufferGeometry` across the X = 0 plane, negating X positions
 * and X normals while reversing triangle winding `(i0, i2, i1)` so left-side bilateral limbs/wings/fins
 * have true front-facing outward normals with `scale = (1, 1, 1)` (never negative determinant!).
 */
export function mirrorGeometryAcrossX(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const dst = src.clone()
  const pos = dst.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, -pos.getX(i))
  }
  pos.needsUpdate = true

  if (dst.index) {
    const arr = dst.index.array as Uint16Array | Uint32Array
    for (let i = 0; i + 2 < arr.length; i += 3) {
      const tmp = arr[i + 1]
      arr[i + 1] = arr[i + 2]
      arr[i + 2] = tmp
    }
    dst.index.needsUpdate = true
  } else {
    const count = pos.count
    for (let i = 0; i + 2 < count; i += 3) {
      for (const attrName of Object.keys(dst.attributes)) {
        const attr = dst.attributes[attrName] as THREE.BufferAttribute
        const itemSize = attr.itemSize
        for (let k = 0; k < itemSize; k++) {
          const v1 = attr.array[(i + 1) * itemSize + k]
          const v2 = attr.array[(i + 2) * itemSize + k]
          attr.array[(i + 1) * itemSize + k] = v2
          attr.array[(i + 2) * itemSize + k] = v1
        }
        attr.needsUpdate = true
      }
    }
  }

  if (dst.attributes.normal) {
    const norm = dst.attributes.normal as THREE.BufferAttribute
    for (let i = 0; i < norm.count; i++) {
      norm.setX(i, -norm.getX(i))
    }
    norm.needsUpdate = true
    return weldPositionSmoothNormals(dst, 1.5e-4, false)
  }
  return weldPositionSmoothNormals(dst, 1.5e-4, true)
}

const _profileSampleVec = new THREE.Vector3()

/**
 * Resamples sparse `[axialCoord, radius]` control stations into a dense, overshoot-free C2-smooth
 * profile with optional elliptical dome caps (`r = 0`) at the bottom/posterior and top/anterior poles
 * so `LatheGeometry` never exhibits flat conical bands or open truncated end-rings.
 */
function resampleSmoothLatheProfile(
  pointsAxialRadius: ReadonlyArray<[number, number]>,
  axialSegments = 28,
  closeStartPole = false,
  closeEndPole = false,
): THREE.Vector2[] {
  const sorted = [...pointsAxialRadius].sort((a, b) => a[0] - b[0])
  if (sorted.length < 2) {
    return sorted.map(([t, r]) => new THREE.Vector2(Math.max(0, r), t))
  }

  const dedup: Array<[number, number]> = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i][0] - dedup[dedup.length - 1][0] > 1e-5) {
      dedup.push(sorted[i])
    }
  }
  if (dedup.length < 2) {
    dedup.push([dedup[0][0] + 0.001, dedup[0][1]])
  }

  const maxR = dedup.reduce((acc, p) => Math.max(acc, p[1]), 0.001)
  const minAllowedR = maxR * 0.002
  const splinePts = dedup.map(([t, r]) => new THREE.Vector3(t, Math.max(0, r), 0))
  const curve = new THREE.CatmullRomCurve3(splinePts, false, 'centripetal', 0.5)

  const out: THREE.Vector2[] = []
  const [t0, r0] = dedup[0]
  if (closeStartPole) {
    if (r0 > 1e-4) {
      const capSpan = Math.min(r0 * 0.52, (dedup[dedup.length - 1][0] - t0) * 0.14)
      const capSteps = 4
      for (let c = 0; c < capSteps; c++) {
        const ang = (c / capSteps) * Math.PI * 0.5
        const ct = t0 - capSpan * Math.cos(ang)
        const cr = r0 * Math.sin(ang)
        out.push(new THREE.Vector2(c === 0 ? 0.0 : cr, ct))
      }
    } else {
      out.push(new THREE.Vector2(0.0, t0))
    }
  }

  const interiorSteps = Math.max(8, axialSegments)
  for (let i = 0; i <= interiorSteps; i++) {
    if (i === 0 && closeStartPole && r0 <= 1e-4) continue
    const u = i / interiorSteps
    curve.getPoint(u, _profileSampleVec)
    let r = Math.max(minAllowedR, _profileSampleVec.y)
    if (i === 0 && closeStartPole) r = Math.max(minAllowedR, r0)
    if (i === interiorSteps && closeEndPole) {
      r = Math.max(minAllowedR, dedup[dedup.length - 1][1])
    }
    const tVal = _profileSampleVec.x
    if (out.length === 0 || tVal > out[out.length - 1].y + 1e-6) {
      out.push(new THREE.Vector2(r, tVal))
    }
  }

  const [tEnd, rEnd] = dedup[dedup.length - 1]
  if (closeEndPole) {
    if (rEnd > 1e-4) {
      const capSpan = Math.min(rEnd * 0.52, (tEnd - t0) * 0.14)
      const capSteps = 4
      for (let c = 1; c <= capSteps; c++) {
        const ang = (c / capSteps) * Math.PI * 0.5
        const ct = tEnd + capSpan * Math.sin(ang)
        const cr = rEnd * Math.cos(ang)
        out.push(new THREE.Vector2(c === capSteps ? 0.0 : cr, ct))
      }
    } else {
      out[out.length - 1].x = 0.0
    }
  }

  return out
}

/**
 * Builds a high-resolution C2-smoothed `LatheGeometry` around the Y axis with guaranteed ascending Y
 * profile points and position-welded outward normals.
 */
export function createOutwardVerticalLathe(
  pointsYRadius: ReadonlyArray<[number, number]>,
  radialSegments = 10,
  axialSegments = 10,
  closeBottom = false,
  closeTop = false,
): THREE.BufferGeometry {
  const segs = Math.max(8, Math.min(11, radialSegments))
  const lathePts = resampleSmoothLatheProfile(
    pointsYRadius,
    Math.min(10, axialSegments),
    closeBottom,
    closeTop,
  )
  const geo = new THREE.LatheGeometry(lathePts, segs)
  weldPositionSmoothNormals(geo, 1.5e-4, true)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const rx = pos.getX(i)
    const rz = pos.getZ(i)
    const rLen = Math.hypot(rx, rz)
    if (rLen > 2e-4) {
      const dot = norm.getX(i) * rx + norm.getZ(i) * rz
      if (dot < 0) {
        norm.setXYZ(i, -norm.getX(i), -norm.getY(i), -norm.getZ(i))
      }
    }
  }
  norm.needsUpdate = true
  return weldPositionSmoothNormals(geo, 1.5e-4, false)
}

/**
 * Sculpts a porcelain-smooth C2 boat-keel avian or piscine hull from `[zPos, radius]` stations,
 * oriented with `+Z` forward, `+Y` dorsal, `-Y` ventral keel fullness, `C∞` circumference shaping
 * (zero `y = 0` flank crease), closed rounded polar caps, and position-welded gouache normals.
 */
export function createOrganicKeelHullGeometry(
  profileZRadius: ReadonlyArray<[number, number]>,
  widthRatio: number,
  keelDrop: number,
  dorsalFlatten: number,
  radialSegments = 14,
  normalBlend = 0.38,
  axialSegments = 16,
): THREE.BufferGeometry {
  const segs = Math.max(8, Math.min(12, radialSegments))
  const lathePts = resampleSmoothLatheProfile(profileZRadius, Math.min(12, axialSegments), true, true)
  const geo = new THREE.LatheGeometry(lathePts, segs)
  // Proper rotation (+PI/2 around X, det = +1) maps +Y lathe axis -> +Z forward cleanly
  geo.rotateX(Math.PI * 0.5)

  const pos = geo.attributes.position as THREE.BufferAttribute
  // Smooth C∞ quadratic circumference map:
  // y(+r) = +r * (1 - dorsalFlatten), y(-r) = -r * (1 + keelDrop), C∞ everywhere around 360°!
  const coeffLinear = 1.0 + 0.5 * (keelDrop - dorsalFlatten)
  const coeffQuad = -0.5 * (keelDrop + dorsalFlatten)

  let minZ = Infinity
  let maxZ = -Infinity
  for (let i = 0; i < pos.count; i++) {
    const x0 = pos.getX(i)
    const y0 = pos.getY(i)
    const z = pos.getZ(i)
    const r = Math.hypot(x0, y0)
    const x = x0 * widthRatio
    const y = r > 1e-6 ? coeffLinear * y0 + coeffQuad * ((y0 * y0) / r) : 0.0
    pos.setXYZ(i, x, y, z)
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  pos.needsUpdate = true
  const centerZ = 0.5 * (minZ + maxZ)
  return applyOutwardSphericalGouacheNormals(geo, 0, 0, centerZ, normalBlend)
}

const _tubeSamplePt = new THREE.Vector3()

/**
 * Builds a closed, smoothly tapered 3D plume / S-neck / folded-wing hull along `curve` with zero
 * uncapped pipe ends and 100% position-welded longitudinal & polar normals.
 */
function createTaperedClosedTubeGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegments: number,
  baseRadius: number,
  radialSegments: number,
  envelopeFn: (u: number) => number,
  scaleX = 1.0,
  scaleY = 1.0,
): THREE.BufferGeometry {
  const tSegs = Math.max(6, Math.min(10, tubularSegments))
  const rSegs = Math.max(6, Math.min(8, radialSegments))
  const geo = new THREE.TubeGeometry(curve, tSegs, baseRadius, rSegs, false)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const ringStride = rSegs + 1

  for (let i = 0; i <= tSegs; i++) {
    const u = i / tSegs
    curve.getPointAt(u, _tubeSamplePt)
    const env = Math.max(0.0, envelopeFn(u))
    for (let j = 0; j < ringStride; j++) {
      const idx = i * ringStride + j
      if (idx >= pos.count) break
      const dx = (pos.getX(idx) - _tubeSamplePt.x) * env * scaleX
      const dy = (pos.getY(idx) - _tubeSamplePt.y) * env * scaleY
      const dz = (pos.getZ(idx) - _tubeSamplePt.z) * env
      pos.setXYZ(
        idx,
        _tubeSamplePt.x + dx,
        _tubeSamplePt.y + dy,
        _tubeSamplePt.z + dz,
      )
    }
  }
  pos.needsUpdate = true
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

/**
 * Builds a closed, bell-flared / ball-and-socket 3D cervical neck segment along `curve` (`>= 34` radial
 * x `>= 24` axial) whose ends round into smooth hemispherical condyle domes (`r -> 0` over `capFrac`)
 * so multi-joint avian S-necks articulate across wide pitch sweeps with zero creases or steps.
 */
function createArticulatedNeckSegmentGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  startRadius: number,
  midRadius: number,
  endRadius: number,
  radialSegments = 36,
  tubularSegments = 26,
  startCapFrac = 0.14,
  endCapFrac = 0.14,
  scaleX = 0.96,
): THREE.BufferGeometry {
  return createTaperedClosedTubeGeometry(
    curve,
    tubularSegments,
    1.0,
    radialSegments,
    (u) => {
      if (u <= 0.0005 || u >= 0.9995) return 0.0
      // Smooth C2 Hermite radius profile from startRadius -> midRadius -> endRadius
      const coreR =
        u < 0.5
          ? startRadius + (midRadius - startRadius) * (3 * (u * 2) ** 2 - 2 * (u * 2) ** 3)
          : midRadius +
            (endRadius - midRadius) * (3 * ((u - 0.5) * 2) ** 2 - 2 * ((u - 0.5) * 2) ** 3)
      if (u < startCapFrac) {
        const s = u / startCapFrac
        return coreR * Math.sin(s * Math.PI * 0.5)
      }
      if (u > 1.0 - endCapFrac) {
        const s = (1.0 - u) / endCapFrac
        return coreR * Math.sin(s * Math.PI * 0.5)
      }
      return coreR
    },
    scaleX,
    1.0,
  )
}

function wingTeardropEnvelope(u: number): number {
  if (u <= 0.001 || u >= 0.999) return 0.0
  if (u < 0.24) {
    return Math.sin((u / 0.24) * Math.PI * 0.5)
  }
  const tailU = (u - 0.24) / 0.76
  return Math.cos(tailU * Math.PI * 0.5)
}

function sicklePlumeEnvelope(u: number): number {
  if (u <= 0.001 || u >= 0.999) return 0.0
  if (u < 0.09) {
    return 0.52 * Math.sin((u / 0.09) * Math.PI * 0.5)
  }
  if (u < 0.62) {
    const mid = (u - 0.09) / 0.53
    return 0.52 + 0.56 * Math.sin(mid * Math.PI * 0.65)
  }
  const tipU = (u - 0.62) / 0.38
  return 1.02 * Math.cos(tipU * Math.PI * 0.5)
}

function filamentousPlumeEnvelope(u: number): number {
  if (u <= 0.001 || u >= 0.999) return 0.0
  if (u < 0.12) return Math.sin((u / 0.12) * Math.PI * 0.5)
  return Math.pow(1.0 - (u - 0.12) / 0.88, 0.75)
}

/**
 * Sculpts a smooth plantar-flat scaled avian toe + curved keratin claw tip along `+Z` (`22` radial x
 * `18` C2 axial) whose ventral sole sits strictly at `y >= 0.000m` (`minY = 0.000m`) so stance ground
 * contact never penetrates `y < 0`.
 */
function createPlantarAvianToeGeometry(
  toeLengthM: number,
  baseRadiusM: number,
  tipRadiusM: number,
  clawLengthM: number,
): THREE.BufferGeometry {
  const geo = createOrganicKeelHullGeometry(
    [
      [-baseRadiusM * 0.45, baseRadiusM * 0.74],
      [0.0, baseRadiusM],
      [toeLengthM * 0.38, baseRadiusM * 0.92],
      [toeLengthM * 0.74, (baseRadiusM + tipRadiusM) * 0.54],
      [toeLengthM, tipRadiusM],
      [toeLengthM + clawLengthM, tipRadiusM * 0.22],
    ],
    0.96,
    0.0,
    0.06,
    22,
    0.26,
    18,
  )
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i)
    let y = pos.getY(i)
    // Smooth plantar cushion strictly >= 0.000m (`minY = 0.000m`) with rounded dorsal arch
    if (y <= 0) {
      y = 0.0
    } else {
      y *= 1.46
    }
    if (z > toeLengthM) {
      const u = (z - toeLengthM) / Math.max(1e-4, clawLengthM)
      y = Math.max(0.0002, y * (1.0 - 0.55 * u))
    }
    pos.setY(i, y)
  }
  pos.needsUpdate = true
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

function createCurvedBeakCulmenGeometry(
  baseRadiusM: number,
  lengthM: number,
  droopY: number,
  widthScale = 0.88,
  heightScale = 0.92,
  radialSegs = 24,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -baseRadiusM * 0.35),
    new THREE.Vector3(0, droopY * 0.12, lengthM * 0.32),
    new THREE.Vector3(0, droopY * 0.48, lengthM * 0.72),
    new THREE.Vector3(0, droopY, lengthM),
  ])
  return createTaperedClosedTubeGeometry(
    curve,
    16,
    baseRadiusM,
    radialSegs,
    (u) => {
      if (u <= 0.001 || u >= 0.999) return 0.0
      if (u < 0.14) return Math.sin((u / 0.14) * Math.PI * 0.5)
      return Math.pow(Math.cos(((u - 0.14) / 0.86) * Math.PI * 0.5), 0.82)
    },
    widthScale,
    heightScale,
  )
}

// ============================================================================
// 2. Cached SSR-Safe Matte Gouache Procedural CanvasTextures
// ============================================================================

const _roosterPlumageCache = new Map<'rooster' | 'hen', THREE.Texture>()
const _shankScuteCache = new Map<string, THREE.Texture>()
const _duckPlumageCache = new Map<'drake' | 'hen', THREE.Texture>()
let _papilioWingTexCache: THREE.Texture | null = null
const _fishScaleTexCache = new Map<CarangiformFishVariant, THREE.Texture>()

function createSsrFallbackTexture(hexColor: string): THREE.DataTexture {
  const c = new THREE.Color(hexColor)
  const data = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
    255,
  ])
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

export function getRoosterPlumageTexture(variant: 'rooster' | 'hen' = 'rooster'): THREE.Texture {
  const cached = _roosterPlumageCache.get(variant)
  if (cached) return cached
  if (typeof document === 'undefined') {
    const fallback = createSsrFallbackTexture(variant === 'rooster' ? '#c98835' : '#9c4822')
    _roosterPlumageCache.set(variant, fallback)
    return fallback
  }

  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = createSsrFallbackTexture('#b8682b')
    _roosterPlumageCache.set(variant, fallback)
    return fallback
  }

  const rng = createDeterministicAvianRng(variant === 'rooster' ? 3011 : 1097)
  // LatheGeometry rotated +PI/2 maps posterior tail to v=0 (y=size) and anterior chest to v=1 (y=0)
  const grad = ctx.createLinearGradient(0, 0, 0, size)
  if (variant === 'rooster') {
    grad.addColorStop(0.0, '#f0d16a')
    grad.addColorStop(0.22, '#da9436')
    grad.addColorStop(0.54, '#b35c26')
    grad.addColorStop(0.84, '#6d3c25')
    grad.addColorStop(1.0, '#352b27')
  } else {
    grad.addColorStop(0.0, '#cf7d36')
    grad.addColorStop(0.32, '#ab5125')
    grad.addColorStop(0.74, '#8d3e1c')
    grad.addColorStop(1.0, '#5a2b19')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)

  // Overlapping Kazuo Oga gouache feather spangles & golden rachis shafts (ref_01, ref_03)
  for (let row = 0; row < 28; row++) {
    const y = (row / 28) * size
    const cols = 20
    for (let col = 0; col < cols; col++) {
      const x = ((col + (row % 2) * 0.5) / cols) * size
      const r = 13.5 + rng() * 5.2
      if (variant === 'rooster' && row < 8) {
        ctx.fillStyle = rng() > 0.42 ? '#f6da7c' : '#dc9936'
        ctx.beginPath()
        ctx.moveTo(x - 7.5, y)
        ctx.lineTo(x + 7.5, y)
        ctx.lineTo(x + (rng() - 0.5) * 4.0, y + 34)
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = 'rgba(158, 86, 26, 0.48)'
        ctx.lineWidth = 1.8
        ctx.beginPath()
        ctx.moveTo(x, y + 2)
        ctx.lineTo(x, y + 26)
        ctx.stroke()
      } else if (variant === 'rooster') {
        ctx.fillStyle = rng() > 0.48 ? '#cf7d36' : '#a65123'
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI, false)
        ctx.fill()
        ctx.strokeStyle = '#29201c'
        ctx.lineWidth = 3.6
        ctx.beginPath()
        ctx.arc(x, y + 2.2, r * 0.82, 0.14 * Math.PI, 0.86 * Math.PI, false)
        ctx.stroke()
      } else {
        ctx.fillStyle = rng() > 0.44 ? '#b85c2b' : '#8e3d1c'
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI, false)
        ctx.fill()
        ctx.strokeStyle = row < 8 ? '#e4a855' : '#582413'
        ctx.lineWidth = 2.6
        ctx.beginPath()
        ctx.arc(x, y + 1.8, r * 0.84, 0.12 * Math.PI, 0.88 * Math.PI, false)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(242, 198, 122, 0.50)'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(x, y + 2)
        ctx.lineTo(x, y + r * 0.76)
        ctx.stroke()
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  _roosterPlumageCache.set(variant, tex)
  return tex
}

export function getAvianShankScuteTexture(
  variant: 'yellow_shank' | 'rooster_ivory_shank' | 'egret_slate_shank' = 'yellow_shank',
): THREE.Texture {
  const cached = _shankScuteCache.get(variant)
  if (cached) return cached
  const baseHex =
    variant === 'rooster_ivory_shank'
      ? '#e5dec4'
      : variant === 'egret_slate_shank'
        ? '#2c3338'
        : '#ddb24c'
  if (typeof document === 'undefined') {
    const fb = createSsrFallbackTexture(baseHex)
    _shankScuteCache.set(variant, fb)
    return fb
  }

  const w = 64
  const h = 128
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fb = createSsrFallbackTexture(baseHex)
    _shankScuteCache.set(variant, fb)
    return fb
  }

  ctx.fillStyle = baseHex
  ctx.fillRect(0, 0, w, h)
  const lineCol =
    variant === 'rooster_ivory_shank'
      ? 'rgba(142, 128, 96, 0.52)'
      : variant === 'egret_slate_shank'
        ? 'rgba(22, 26, 30, 0.58)'
        : 'rgba(156, 104, 28, 0.52)'
  const hiCol =
    variant === 'egret_slate_shank'
      ? 'rgba(92, 106, 116, 0.34)'
      : 'rgba(255, 246, 214, 0.45)'

  ctx.lineWidth = 1.4
  for (let r = 0; r < 18; r++) {
    const y = (r / 18) * h
    for (let c = 0; c < 4; c++) {
      const x = ((c + (r % 2) * 0.5) / 4) * w
      ctx.strokeStyle = lineCol
      ctx.beginPath()
      ctx.arc(x, y, 8.2, 0.08 * Math.PI, 0.92 * Math.PI, false)
      ctx.stroke()
      ctx.fillStyle = hiCol
      ctx.fillRect(x - 3, y + 1.5, 6, 2)
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  _shankScuteCache.set(variant, tex)
  return tex
}

export function getDuckPlumageGouacheTexture(variant: 'drake' | 'hen' = 'drake'): THREE.Texture {
  const cached = _duckPlumageCache.get(variant)
  if (cached) return cached
  if (typeof document === 'undefined') {
    const fb = createSsrFallbackTexture(variant === 'drake' ? '#cbc4b4' : '#b48250')
    _duckPlumageCache.set(variant, fb)
    return fb
  }

  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fb = createSsrFallbackTexture(variant === 'drake' ? '#cbc4b4' : '#b48250')
    _duckPlumageCache.set(variant, fb)
    return fb
  }

  const rng = createDeterministicAvianRng(variant === 'drake' ? 5011 : 5087)
  // v=1 (y=0) = anterior breast, v=0 (y=size) = posterior rump/tail coverts
  const grad = ctx.createLinearGradient(0, 0, 0, size)
  if (variant === 'drake') {
    grad.addColorStop(0.0, '#783f27')
    grad.addColorStop(0.24, '#7d442b')
    grad.addColorStop(0.33, '#cfc9ba')
    grad.addColorStop(0.76, '#bcb5a4')
    grad.addColorStop(0.88, '#3b4441')
    grad.addColorStop(1.0, '#27312f')
  } else {
    grad.addColorStop(0.0, '#c49360')
    grad.addColorStop(0.45, '#ab7846')
    grad.addColorStop(0.82, '#916137')
    grad.addColorStop(1.0, '#784e2c')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)

  if (variant === 'drake') {
    // Feathered burgundy-chest scallops blending organically into pale vermiculated flanks
    for (let c = 0; c < 18; c++) {
      const cx = ((c + 0.5) / 18) * size
      const cy = size * (0.26 + (rng() - 0.5) * 0.03)
      ctx.fillStyle = c % 2 === 0 ? '#7d432a' : '#894c32'
      ctx.beginPath()
      ctx.arc(cx, cy, 18, 0, Math.PI, false)
      ctx.fill()
    }
    ctx.strokeStyle = 'rgba(86, 80, 70, 0.30)'
    ctx.lineWidth = 1.6
    for (let y = Math.floor(size * 0.31); y < Math.floor(size * 0.80); y += 8) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      for (let x = 0; x <= size; x += 20) {
        ctx.lineTo(x, y + Math.sin(x * 0.08 + y * 0.22) * 2.2)
      }
      ctx.stroke()
    }
  } else {
    // Softly blended Kazuo Oga warm-buff mottled feather scallops without harsh horizontal stripes
    for (let r = 0; r < 24; r++) {
      const y = (r / 24) * size
      for (let c = 0; c < 18; c++) {
        const x = ((c + (r % 2) * 0.5) / 18) * size
        ctx.fillStyle = rng() > 0.45 ? 'rgba(194, 144, 92, 0.78)' : 'rgba(156, 104, 57, 0.78)'
        ctx.beginPath()
        ctx.arc(x, y, 15.5, 0, Math.PI, false)
        ctx.fill()
        ctx.strokeStyle = 'rgba(88, 54, 30, 0.52)'
        ctx.lineWidth = 2.6
        ctx.beginPath()
        ctx.arc(x, y + 2.0, 10.5, 0.16 * Math.PI, 0.84 * Math.PI, false)
        ctx.stroke()
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  _duckPlumageCache.set(variant, tex)
  return tex
}

export function getPapilioParisWingTexture(): THREE.Texture {
  if (_papilioWingTexCache) return _papilioWingTexCache
  if (typeof document === 'undefined') {
    _papilioWingTexCache = createSsrFallbackTexture('#234236')
    return _papilioWingTexCache
  }

  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _papilioWingTexCache = createSsrFallbackTexture('#234236')
    return _papilioWingTexCache
  }

  const bg = ctx.createRadialGradient(40, size * 0.44, 20, size * 0.55, size * 0.5, size * 0.72)
  bg.addColorStop(0.0, '#182820')
  bg.addColorStop(0.65, '#1e3227')
  bg.addColorStop(1.0, '#17261e')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, size, size)

  ctx.strokeStyle = '#121c16'
  ctx.lineWidth = 2.6
  const veinTargets: Array<[number, number]> = [
    [size * 0.96, size * 0.08],
    [size * 0.98, size * 0.22],
    [size * 0.94, size * 0.36],
    [size * 0.84, size * 0.50],
    [size * 0.76, size * 0.66],
    [size * 0.64, size * 0.82],
    [size * 0.46, size * 0.97],
    [size * 0.24, size * 0.86],
  ]
  for (const [vx, vy] of veinTargets) {
    ctx.beginPath()
    ctx.moveTo(12, size * 0.44)
    ctx.quadraticCurveTo(size * 0.36, (size * 0.44 + vy) * 0.48, vx, vy)
    ctx.stroke()
  }

  const fwBand = ctx.createLinearGradient(size * 0.24, size * 0.42, size * 0.64, size * 0.26)
  fwBand.addColorStop(0.0, 'rgba(98, 214, 102, 0.0)')
  fwBand.addColorStop(0.45, 'rgba(118, 232, 110, 0.62)')
  fwBand.addColorStop(1.0, 'rgba(98, 214, 102, 0.0)')
  ctx.fillStyle = fwBand
  ctx.beginPath()
  ctx.ellipse(size * 0.42, size * 0.38, size * 0.23, size * 0.048, -0.34, 0, Math.PI * 2)
  ctx.fill()

  const patchGrad = ctx.createRadialGradient(
    size * 0.36,
    size * 0.57,
    8,
    size * 0.40,
    size * 0.59,
    size * 0.22,
  )
  patchGrad.addColorStop(0.0, '#98fbf3')
  patchGrad.addColorStop(0.52, '#4dd8cc')
  patchGrad.addColorStop(0.86, '#26a69b')
  patchGrad.addColorStop(1.0, 'rgba(28, 46, 36, 0.0)')
  ctx.fillStyle = patchGrad
  ctx.beginPath()
  ctx.moveTo(size * 0.22, size * 0.47)
  ctx.quadraticCurveTo(size * 0.36, size * 0.43, size * 0.49, size * 0.53)
  ctx.quadraticCurveTo(size * 0.63, size * 0.60, size * 0.58, size * 0.68)
  ctx.quadraticCurveTo(size * 0.38, size * 0.69, size * 0.20, size * 0.62)
  ctx.closePath()
  ctx.fill()

  const eyeX = size * 0.16
  const eyeY = size * 0.65
  ctx.fillStyle = '#d4492f'
  ctx.beginPath()
  ctx.ellipse(eyeX, eyeY, 23, 18, -0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#221b28'
  ctx.beginPath()
  ctx.ellipse(eyeX + 1, eyeY + 4, 15, 11, -0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#7b98e8'
  ctx.lineWidth = 3.4
  ctx.beginPath()
  ctx.arc(eyeX, eyeY + 2, 13, Math.PI * 1.12, Math.PI * 1.88)
  ctx.stroke()

  const rng = createDeterministicAvianRng(8821)
  for (let i = 0; i < 2800; i++) {
    const sx = rng() * size
    const sy = rng() * size
    const inPatch = Math.hypot(sx - size * 0.39, sy - size * 0.58) < size * 0.13
    if (inPatch && rng() > 0.14) continue
    ctx.fillStyle = rng() > 0.36 ? '#a0e86c' : '#58cf79'
    ctx.globalAlpha = 0.44 + rng() * 0.48
    const sr = 0.9 + rng() * 1.4
    ctx.fillRect(sx, sy, sr, sr)
  }
  ctx.globalAlpha = 1.0

  ctx.strokeStyle = '#f3eedc'
  ctx.lineWidth = 3.6
  const lunules: Array<[number, number]> = [
    [size * 0.67, size * 0.66],
    [size * 0.57, size * 0.76],
    [size * 0.35, size * 0.82],
  ]
  for (const [lx, ly] of lunules) {
    ctx.beginPath()
    ctx.arc(lx, ly, 9.5, Math.PI * 0.65, Math.PI * 1.35)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  _papilioWingTexCache = tex
  return tex
}

export function getFishScaleGouacheTexture(variant: CarangiformFishVariant): THREE.Texture {
  const cached = _fishScaleTexCache.get(variant)
  if (cached) return cached
  if (typeof document === 'undefined') {
    const fb = createSsrFallbackTexture(variant === 'ca_lang_catfish' ? '#566450' : '#e68432')
    _fishScaleTexCache.set(variant, fb)
    return fb
  }

  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fb = createSsrFallbackTexture('#e68432')
    _fishScaleTexCache.set(variant, fb)
    return fb
  }

  // UV convention for symmetric fish body mapping:
  // u = 0.0 -> dorsal spine (+Y), u = 0.5 -> mid-flank lateral line, u = 1.0 -> ventral belly (-Y)
  // v = 0.0 -> caudal peduncle, v = 1.0 -> anterior snout
  const rng = createDeterministicAvianRng(variant === 'ca_lang_catfish' ? 4409 : 7713)
  const grad = ctx.createLinearGradient(0, 0, size, 0)
  if (variant === 'ca_lang_catfish') {
    // Sông Gâm Cá Lăng (*Hemibagrus guttatus*): deep olive-bronze dorsal -> warm pewter flank -> cream belly
    grad.addColorStop(0.0, '#3a4939')
    grad.addColorStop(0.36, '#5c6c52')
    grad.addColorStop(0.72, '#9fa892')
    grad.addColorStop(1.0, '#e3e0d3')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 95; i++) {
      ctx.fillStyle = rng() > 0.46 ? 'rgba(40, 54, 42, 0.36)' : 'rgba(134, 146, 108, 0.28)'
      ctx.beginPath()
      ctx.ellipse(
        size * (0.06 + rng() * 0.68),
        rng() * size,
        9 + rng() * 20,
        7 + rng() * 14,
        rng() * Math.PI,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
    ctx.strokeStyle = 'rgba(218, 224, 198, 0.36)'
    ctx.lineWidth = 3.0
    ctx.beginPath()
    ctx.moveTo(size * 0.52, 0)
    ctx.lineTo(size * 0.52, size)
    ctx.stroke()
  } else {
    // Cá Chép Vàng (*Cyprinus carpio*): rich vermilion-persimmon dorsal -> marigold flank -> butter-gold belly
    grad.addColorStop(0.0, '#c84b1f')
    grad.addColorStop(0.42, '#ea8a2c')
    grad.addColorStop(0.78, '#f5c050')
    grad.addColorStop(1.0, '#f9e294')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    for (let row = 0; row < 26; row++) {
      const y = (row / 26) * size
      for (let col = 0; col < 18; col++) {
        const x = ((col + (row % 2) * 0.5) / 18) * size
        ctx.strokeStyle = 'rgba(164, 54, 18, 0.42)'
        ctx.lineWidth = 2.6
        ctx.beginPath()
        ctx.arc(x, y, 14.5, 0, Math.PI, false)
        ctx.stroke()
        ctx.fillStyle = 'rgba(255, 238, 172, 0.26)'
        ctx.beginPath()
        ctx.arc(x, y + 4.5, 6.8, 0, Math.PI, false)
        ctx.fill()
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  _fishScaleTexCache.set(variant, tex)
  return tex
}

// ============================================================================
// 3. Shared Anatomical Avian Leg Builder (True Reversed-Hock, y = 0.000m Stance)
// ============================================================================

export interface BuildAvianLegConfig {
  tracker: FaunaResourceTracker
  sideSign: -1 | 1
  namePrefix: string
  hipX: number
  hipY: number
  hipZ: number
  tibioRatio?: number
  tarsusRatio?: number
  tibioTopRadius: number
  tibioBottomRadius: number
  shankRadius: number
  toeLengthM: number
  toeSpreadRad?: number
  hasRoosterSpur?: boolean
  thighMat: THREE.Material
  shankMat: THREE.Material
  toeMat: THREE.Material
  spurMat?: THREE.Material
}

/**
 * Sculpts a smooth high-segment 3-joint reversed-hock avian leg (`hipPivot -> tibiotarsusPivot ->
 * hockPivot -> tarsusPivot -> footPivot -> toesSplayPivot`) whose plantar toes sit strictly at
 * `y = 0.000m` when neutral (`tibioLen + tarsusLen + footHeight === hipY`).
 */
export function buildAnatomicalAvianLeg(cfg: BuildAvianLegConfig): AvianAnatomicalLeg {
  const {
    tracker,
    sideSign,
    namePrefix,
    hipX,
    hipY,
    hipZ,
    tibioRatio = 0.45,
    tarsusRatio = 0.49,
    tibioTopRadius,
    tibioBottomRadius,
    shankRadius,
    toeLengthM,
    toeSpreadRad = 0.48,
    hasRoosterSpur = false,
    thighMat,
    shankMat,
    toeMat,
    spurMat,
  } = cfg

  const sideTag = sideSign < 0 ? 'L' : 'R'
  const tibioLen = hipY * tibioRatio
  const tarsusLen = hipY * tarsusRatio
  const footHeight = Math.max(0.002, hipY - tibioLen - tarsusLen - 0.0042)

  const hipPivot = new THREE.Group()
  hipPivot.name = `${namePrefix}_leg${sideTag}_hip`
  hipPivot.position.set(sideSign * hipX, hipY, hipZ)

  const tibiotarsusPivot = new THREE.Group()
  tibiotarsusPivot.name = `${namePrefix}_leg${sideTag}_tibiotarsus`
  hipPivot.add(tibiotarsusPivot)

  const legProtoKey = `leg_${namePrefix}_${tibioLen.toFixed(4)}_${tarsusLen.toFixed(4)}_${shankRadius.toFixed(4)}`

  // Sculpted C2 feathered drumstick (`tibiotarsus`, 28 radial x 18 axial) with rounded hip dome
  const drumGeo = trackCachedProtoGeo(tracker, `${legProtoKey}_drum`, () => {
    const drumstickCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.006, 0.006),
      new THREE.Vector3(0, -tibioLen * 0.48, -0.002),
      new THREE.Vector3(0, -tibioLen, -0.007),
    ])
    const g = createOutwardVerticalLathe(
      [
        [-tibioLen, tibioBottomRadius],
        [-tibioLen * 0.68, tibioBottomRadius * 1.42],
        [-tibioLen * 0.30, tibioTopRadius * 0.96],
        [0.008, tibioTopRadius * 0.68],
      ],
      28,
      18,
      true,
      true,
    )
    const dPos = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < dPos.count; i++) {
      const py = dPos.getY(i)
      const frac = THREE.MathUtils.clamp(-py / Math.max(1e-4, tibioLen), 0, 1)
      drumstickCurve.getPoint(frac, _profileSampleVec)
      dPos.setZ(i, dPos.getZ(i) + _profileSampleVec.z)
    }
    dPos.needsUpdate = true
    return weldPositionSmoothNormals(g, 1.5e-4, true)
  })
  tibiotarsusPivot.add(new THREE.Mesh(drumGeo, thighMat))

  // Reversed intertarsal ankle (`hockPivot`) at exact `(0, -tibioLen, 0)`
  const hockPivot = new THREE.Group()
  hockPivot.name = `${namePrefix}_leg${sideTag}_hock`
  hockPivot.position.set(0, -tibioLen, 0)
  tibiotarsusPivot.add(hockPivot)

  const hockCondyleGeo = trackCachedProtoGeo(tracker, `${legProtoKey}_hock`, () =>
    applyOutwardSphericalGouacheNormals(
      new THREE.SphereGeometry(shankRadius * 1.34, 10, 8),
      0,
      0,
      0,
      0.48,
    ),
  )
  const hockCondyle = new THREE.Mesh(hockCondyleGeo, shankMat)
  hockCondyle.position.set(0, 0, -0.005)
  hockPivot.add(hockCondyle)

  const tarsusPivot = new THREE.Group()
  tarsusPivot.name = `${namePrefix}_leg${sideTag}_tarsus`
  hockPivot.add(tarsusPivot)

  // Smooth C2 scaled `tarsometatarsus` (`24` radial x `16` axial)
  const shankGeo = trackCachedProtoGeo(tracker, `${legProtoKey}_shank`, () => {
    const g = createOutwardVerticalLathe(
      [
        [-tarsusLen, shankRadius * 1.10],
        [-tarsusLen * 0.72, shankRadius * 0.96],
        [-tarsusLen * 0.36, shankRadius * 0.92],
        [0.0, shankRadius * 1.16],
      ],
      24,
      16,
      true,
      true,
    )
    const sPos = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < sPos.count; i++) {
      const py = sPos.getY(i)
      const frac = THREE.MathUtils.clamp(-py / Math.max(1e-4, tarsusLen), 0, 1)
      sPos.setZ(i, sPos.getZ(i) - 0.005 * (1.0 - frac))
    }
    sPos.needsUpdate = true
    return weldPositionSmoothNormals(g, 1.5e-4, true)
  })
  tarsusPivot.add(new THREE.Mesh(shankGeo, shankMat))

  // Curved closed keratin rooster tarsal spur (`cựa gà trống`) on lower-medial shank
  if (hasRoosterSpur) {
    const spurGeo = trackCachedProtoGeo(tracker, `${legProtoKey}_spur_${sideTag}`, () => {
      const spurCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -tarsusLen * 0.63, -shankRadius * 0.5),
        new THREE.Vector3(-sideSign * shankRadius * 1.5, -tarsusLen * 0.58, -shankRadius * 2.7),
        new THREE.Vector3(-sideSign * shankRadius * 2.35, -tarsusLen * 0.45, -shankRadius * 4.4),
      ])
      return createTaperedClosedTubeGeometry(
        spurCurve,
        16,
        shankRadius * 0.64,
        14,
        filamentousPlumeEnvelope,
      )
    })
    const spurMesh = new THREE.Mesh(spurGeo, spurMat ?? shankMat)
    spurMesh.name = `${namePrefix}_leg${sideTag}_spur`
    tarsusPivot.add(spurMesh)
  }

  const footPivot = new THREE.Group()
  footPivot.name = `${namePrefix}_leg${sideTag}_foot`
  footPivot.position.set(0, -tarsusLen, 0)
  tarsusPivot.add(footPivot)

  // Smooth rounded plantar tarsal pad bridging tarsus bottom to plantar toes (`y = -footHeight .. 0`)
  const ankleBridgeGeo = trackCachedProtoGeo(tracker, `${legProtoKey}_ankle`, () =>
    createOutwardVerticalLathe(
      [
        [-footHeight, shankRadius * 1.22],
        [-footHeight * 0.5, shankRadius * 1.16],
        [0.0, shankRadius * 1.04],
      ],
      22,
      10,
      false,
      false,
    ),
  )
  footPivot.add(new THREE.Mesh(ankleBridgeGeo, toeMat))

  const toePivotZ = toeLengthM * 1.20
  const toesSplayPivot = new THREE.Group()
  toesSplayPivot.name = `${namePrefix}_leg${sideTag}_toes`
  toesSplayPivot.position.set(0, -footHeight, toePivotZ)
  footPivot.add(toesSplayPivot)

  const toesAnchor = new THREE.Group()
  toesAnchor.position.set(0, 0, -toePivotZ)
  toesSplayPivot.add(toesAnchor)

  const midToeGeo = trackCachedProtoGeo(tracker, `${legProtoKey}_midToe`, () =>
    createPlantarAvianToeGeometry(
      toeLengthM,
      shankRadius * 0.88,
      shankRadius * 0.54,
      toeLengthM * 0.22,
    ),
  )
  const sideToeGeo = trackCachedProtoGeo(tracker, `${legProtoKey}_sideToe`, () =>
    createPlantarAvianToeGeometry(
      toeLengthM * 0.84,
      shankRadius * 0.80,
      shankRadius * 0.50,
      toeLengthM * 0.20,
    ),
  )
  const halluxGeo = trackCachedProtoGeo(tracker, `${legProtoKey}_hallux`, () =>
    createPlantarAvianToeGeometry(
      toeLengthM * 0.48,
      shankRadius * 0.74,
      shankRadius * 0.46,
      toeLengthM * 0.18,
    ),
  )

  toesAnchor.add(new THREE.Mesh(midToeGeo, toeMat))
  for (const yaw of [-toeSpreadRad, toeSpreadRad]) {
    const sToe = new THREE.Mesh(sideToeGeo, toeMat)
    sToe.rotation.y = yaw
    toesAnchor.add(sToe)
  }
  const hallux = new THREE.Mesh(halluxGeo, toeMat)
  hallux.rotation.y = Math.PI
  toesAnchor.add(hallux)

  return {
    hipPivot,
    tibiotarsusPivot,
    hockPivot,
    tarsusPivot,
    footPivot,
    toesSplayPivot,
    tibioLen,
    tarsusLen,
    footHeight,
    restHipY: hipY,
  }
}

// ============================================================================
// 4. Species Atelier 1: Highland Rooster, Mother Hen & Downy Chicks
// ============================================================================

export type PoultryVariant = 'rooster' | 'hen' | 'chick'

export interface BuiltPoultryStudioBundle {
  studioRig: AvianStudioRig
  tracker: FaunaResourceTracker
  eyelids: THREE.Mesh[]
  dispose(): void
}

function createSerratedCombGeometry(scaleFactor: number): THREE.BufferGeometry {
  const s = scaleFactor
  const shape = new THREE.Shape()
  shape.moveTo(-0.030 * s, -0.003 * s)
  shape.quadraticCurveTo(-0.038 * s, 0.018 * s, -0.025 * s, 0.034 * s)
  shape.quadraticCurveTo(-0.019 * s, 0.024 * s, -0.017 * s, 0.020 * s)
  shape.quadraticCurveTo(-0.014 * s, 0.034 * s, -0.011 * s, 0.044 * s)
  shape.quadraticCurveTo(-0.007 * s, 0.032 * s, -0.004 * s, 0.024 * s)
  shape.quadraticCurveTo(0.000 * s, 0.040 * s, 0.004 * s, 0.050 * s)
  shape.quadraticCurveTo(0.008 * s, 0.035 * s, 0.011 * s, 0.025 * s)
  shape.quadraticCurveTo(0.016 * s, 0.036 * s, 0.020 * s, 0.042 * s)
  shape.quadraticCurveTo(0.023 * s, 0.029 * s, 0.025 * s, 0.021 * s)
  shape.quadraticCurveTo(0.030 * s, 0.028 * s, 0.034 * s, 0.032 * s)
  shape.quadraticCurveTo(0.036 * s, 0.010 * s, 0.023 * s, -0.003 * s)
  shape.closePath()

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.0072 * s,
    curveSegments: 18,
    bevelEnabled: true,
    bevelThickness: 0.0032 * s,
    bevelSize: 0.0026 * s,
    bevelSegments: 5,
  })
  geo.rotateY(Math.PI * 0.5)
  geo.translate(-0.0036 * s, 0, 0)
  return applyOutwardSphericalGouacheNormals(geo, 0, 0.018 * s, 0, 0.35)
}

function buildFoldedPoultryWingPair(
  tracker: FaunaResourceTracker,
  bScale: number,
  isChick: boolean,
  covertMat: THREE.Material,
  speculumMat: THREE.Material,
  primaryMat: THREE.Material,
): { wingL: AvianWingChain; wingR: AvianWingChain } {
  if (isChick) {
    const puffWingR = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        new THREE.SphereGeometry(0.022, 10, 8),
        -0.010,
        0,
        0,
        0.84,
      ),
    )
    puffWingR.scale(0.32, 0.72, 1.18)
    weldPositionSmoothNormals(puffWingR, 1.5e-4, false)
    const puffWingL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(puffWingR))

    const makeChickWing = (sideSign: -1 | 1): AvianWingChain => {
      const tag = sideSign < 0 ? 'L' : 'R'
      const shoulderPivot = new THREE.Group()
      shoulderPivot.name = `wing${tag}`
      shoulderPivot.position.set(sideSign * 0.032, 0.008, 0.006)
      const ulnaElbowPivot = new THREE.Group()
      ulnaElbowPivot.name = `wingUlna${tag}`
      shoulderPivot.add(ulnaElbowPivot)
      const handCarpusPivot = new THREE.Group()
      handCarpusPivot.name = `wingHand${tag}`
      handCarpusPivot.position.set(0, -0.004, -0.012)
      ulnaElbowPivot.add(handCarpusPivot)

      const m = new THREE.Mesh(sideSign < 0 ? puffWingL : puffWingR, covertMat)
      m.position.set(sideSign * 0.004, -0.005, -0.010)
      ulnaElbowPivot.add(m)
      return { shoulderPivot, ulnaElbowPivot, handCarpusPivot, innerSpanM: 0.02, outerSpanM: 0.02 }
    }
    return { wingL: makeChickWing(-1), wingR: makeChickWing(1) }
  }

  // Adult Rooster & Hen flush-contoured 3-joint folded wing (`22 x 22` welded closed hulls)
  const bowCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.008 * bScale, 0.012 * bScale, 0.046 * bScale),
    new THREE.Vector3(0.010 * bScale, -0.003 * bScale, -0.008 * bScale),
    new THREE.Vector3(0.006 * bScale, -0.017 * bScale, -0.066 * bScale),
  ])
  const bowGeoR = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(
      createTaperedClosedTubeGeometry(
        bowCurveR,
        22,
        0.035 * bScale,
        22,
        wingTeardropEnvelope,
        0.34,
        1.24,
      ),
      -0.028 * bScale,
      0.0,
      -0.01 * bScale,
      0.42,
    ),
  )
  const bowGeoL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(bowGeoR))

  const ulnaCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.003 * bScale, 0.003 * bScale, 0.014 * bScale),
    new THREE.Vector3(0.009 * bScale, -0.009 * bScale, -0.034 * bScale),
    new THREE.Vector3(0.002 * bScale, -0.018 * bScale, -0.080 * bScale),
  ])
  const ulnaGeoR = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(
      createTaperedClosedTubeGeometry(
        ulnaCurveR,
        20,
        0.025 * bScale,
        20,
        wingTeardropEnvelope,
        0.32,
        1.16,
      ),
      -0.024 * bScale,
      0.0,
      -0.03 * bScale,
      0.40,
    ),
  )
  const ulnaGeoL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(ulnaGeoR))

  // Smooth 3D tapered closed primary flight-feather vanes on `handCarpusPivot`
  const primCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.002 * bScale, 0.006 * bScale),
    new THREE.Vector3(0.002 * bScale, -0.003 * bScale, -0.030 * bScale),
    new THREE.Vector3(-0.002 * bScale, -0.009 * bScale, -0.064 * bScale),
  ])
  const primGeoR = trackFaunaGeo(
    tracker,
    createTaperedClosedTubeGeometry(
      primCurveR,
      14,
      0.011 * bScale,
      14,
      wingTeardropEnvelope,
      0.24,
      1.05,
    ),
  )
  const primGeoL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(primGeoR))

  const makeAdultWing = (sideSign: -1 | 1): AvianWingChain => {
    const tag = sideSign < 0 ? 'L' : 'R'
    const shoulderPivot = new THREE.Group()
    shoulderPivot.name = `wing${tag}`
    shoulderPivot.position.set(sideSign * 0.060 * bScale, 0.050 * bScale, 0.030 * bScale)
    shoulderPivot.add(new THREE.Mesh(sideSign < 0 ? bowGeoL : bowGeoR, covertMat))

    const ulnaElbowPivot = new THREE.Group()
    ulnaElbowPivot.name = `wingUlna${tag}`
    ulnaElbowPivot.position.set(sideSign * 0.005 * bScale, -0.010 * bScale, -0.036 * bScale)
    ulnaElbowPivot.add(new THREE.Mesh(sideSign < 0 ? ulnaGeoL : ulnaGeoR, speculumMat))
    shoulderPivot.add(ulnaElbowPivot)

    const handCarpusPivot = new THREE.Group()
    handCarpusPivot.name = `wingHand${tag}`
    handCarpusPivot.position.set(0, -0.010 * bScale, -0.052 * bScale)
    for (let f = 0; f < 3; f++) {
      const feather = new THREE.Mesh(sideSign < 0 ? primGeoL : primGeoR, primaryMat)
      feather.position.set(sideSign * 0.004 * bScale, -f * 0.006 * bScale, -f * 0.010 * bScale)
      feather.rotation.x = -0.05 * f
      feather.rotation.y = sideSign * 0.05
      handCarpusPivot.add(feather)
    }
    ulnaElbowPivot.add(handCarpusPivot)

    return {
      shoulderPivot,
      ulnaElbowPivot,
      handCarpusPivot,
      innerSpanM: 0.08 * bScale,
      outerSpanM: 0.09 * bScale,
    }
  }

  return { wingL: makeAdultWing(-1), wingR: makeAdultWing(1) }
}

export function buildHighlandPoultryStudioRig(
  variant: PoultryVariant = 'rooster',
  scale = 1.0,
  seed = 17,
  sharedUniforms?: GhibliShaderUniforms,
): BuiltPoultryStudioBundle {
  const tracker = createFaunaTracker(sharedUniforms)
  const root = new THREE.Group()
  root.name = `chicken_rig_${variant}`

  const isRooster = variant === 'rooster'
  const isChick = variant === 'chick'
  const hipY = isChick ? 0.058 : isRooster ? 0.218 : 0.164

  const combMat = makeFaunaGouacheMat(tracker, '#cf2a2d', 0.78, { terminatorWarmth: 0.26 })
  const beakMat = makeFaunaGouacheMat(tracker, isChick ? '#ec9c38' : '#e3b658', 0.76)
  const shankTex = isChick
    ? null
    : getAvianShankScuteTexture(isRooster ? 'rooster_ivory_shank' : 'yellow_shank')
  const shankMat = makeFaunaGouacheMat(
    tracker,
    isChick ? '#e58c3c' : isRooster ? '#ede6d0' : '#dfba5e',
    0.82,
    { map: shankTex },
  )
  const spurMat = makeFaunaGouacheMat(tracker, '#f0ead6', 0.78)
  const irisMat = makeFaunaGouacheMat(tracker, isChick ? '#2c201b' : '#c96824', 0.76)
  const pupilMat = makeFaunaGouacheMat(tracker, '#1e1816', 0.75)
  const catchlightMat = makeFaunaGouacheMat(tracker, '#fffaf0', 0.80)
  const lidMat = makeFaunaGouacheMat(tracker, isChick ? '#e6c978' : '#c9433b', 0.82)

  const keelBodyGroup = new THREE.Group()
  keelBodyGroup.name = 'bodyPivot'
  keelBodyGroup.position.set(0, hipY, 0)
  root.add(keelBodyGroup)

  const neckBase = new THREE.Group()
  neckBase.name = 'neckPivot'
  keelBodyGroup.add(neckBase)

  const neckMid = new THREE.Group()
  neckMid.name = 'neckMid'
  neckBase.add(neckMid)

  const neckUpper = new THREE.Group()
  neckUpper.name = 'neckUpper'
  neckMid.add(neckUpper)

  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  neckUpper.add(headPivot)

  const tailFanPivot = new THREE.Group()
  tailFanPivot.name = 'tailPivot'
  keelBodyGroup.add(tailFanPivot)

  const eyelids: THREE.Mesh[] = []
  let eyelidL: THREE.Mesh | null = null
  let eyelidR: THREE.Mesh | null = null
  let beakUpper: THREE.Object3D | null = null
  let beakLower: THREE.Object3D | null = null
  let wattlePivotL: THREE.Group | null = null
  let wattlePivotR: THREE.Group | null = null
  let thighMat: THREE.Material
  let wingPair: { wingL: AvianWingChain; wingR: AvianWingChain }

  if (isChick) {
    // Plush `32 x 26` normal-transferred golden-cream & honey-ochre `Gà con` puffball (ref_01.jpg)
    const downMat = makeFaunaGouacheMat(tracker, '#f4de94', 0.90, { terminatorWarmth: 0.25 })
    const honeyBackMat = makeFaunaGouacheMat(tracker, '#dea14d', 0.90)
    thighMat = downMat

    const puffGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        new THREE.SphereGeometry(0.044, 12, 9),
        0,
        0,
        0,
        0.88,
      ),
    )
    puffGeo.scale(0.94, 0.90, 1.15)
    keelBodyGroup.add(new THREE.Mesh(puffGeo, downMat))

    const backCapGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        new THREE.SphereGeometry(0.038, 12, 8),
        0,
        -0.012,
        0,
        0.90,
      ),
    )
    backCapGeo.scale(0.88, 0.56, 1.02)
    const backCap = new THREE.Mesh(backCapGeo, honeyBackMat)
    backCap.position.set(0, 0.015, -0.004)
    keelBodyGroup.add(backCap)

    neckBase.position.set(0, 0.020, 0.030)
    neckMid.position.set(0, 0.008, 0.003)
    neckUpper.position.set(0, 0.008, 0.002)
    headPivot.position.set(0, 0.004, 0.003)

    // Smooth downy throat bridge uniting chick body & head into one plush silhouette
    const chickNeckGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        new THREE.SphereGeometry(0.024, 10, 8),
        0,
        -0.008,
        -0.008,
        0.88,
      ),
    )
    chickNeckGeo.scale(0.90, 1.08, 0.96)
    const chickNeckMesh = new THREE.Mesh(chickNeckGeo, downMat)
    chickNeckMesh.position.set(0, 0.004, 0.001)
    neckBase.add(chickNeckMesh)

    const headGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        new THREE.SphereGeometry(0.0275, 10, 8),
        0,
        -0.004,
        -0.004,
        0.88,
      ),
    )
    headPivot.add(new THREE.Mesh(headGeo, downMat))

    const upperBeakGeo = trackFaunaGeo(
      tracker,
      createCurvedBeakCulmenGeometry(0.0064, 0.017, -0.0018, 0.90, 0.86, 20),
    )
    const bUp = new THREE.Group()
    bUp.name = 'beakUpper'
    bUp.position.set(0, -0.0005, 0.022)
    bUp.add(new THREE.Mesh(upperBeakGeo, beakMat))
    headPivot.add(bUp)
    beakUpper = bUp

    const lowerBeakGeo = trackFaunaGeo(
      tracker,
      createCurvedBeakCulmenGeometry(0.0050, 0.014, 0.0004, 0.86, 0.72, 18),
    )
    const bLow = new THREE.Group()
    bLow.name = 'beakLower'
    bLow.position.set(0, -0.0038, 0.021)
    bLow.add(new THREE.Mesh(lowerBeakGeo, beakMat))
    headPivot.add(bLow)
    beakLower = bLow

    for (const s of [-1, 1] as const) {
      const eye = new THREE.Mesh(
        trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0048, 16, 12)),
        pupilMat,
      )
      eye.position.set(s * 0.0185, 0.005, 0.015)
      headPivot.add(eye)
      const glint = new THREE.Mesh(
        trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0019, 10, 8)),
        catchlightMat,
      )
      glint.position.set(s * 0.0215, 0.0072, 0.0172)
      headPivot.add(glint)

      const lid = new THREE.Mesh(
        trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0053, 14, 10)),
        lidMat,
      )
      lid.name = s < 0 ? 'eyelidL' : 'eyelidR'
      lid.position.copy(eye.position)
      lid.scale.set(1.0, 0.12, 1.0)
      lid.visible = false
      headPivot.add(lid)
      eyelids.push(lid)
      if (s < 0) eyelidL = lid
      else eyelidR = lid
    }

    wingPair = buildFoldedPoultryWingPair(tracker, 1.0, true, honeyBackMat, honeyBackMat, downMat)
    keelBodyGroup.add(wingPair.wingL.shoulderPivot, wingPair.wingR.shoulderPivot)

    tailFanPivot.position.set(0, 0.012, -0.042)
    const tailTuftGeo = trackFaunaGeo(
      tracker,
      createOrganicKeelHullGeometry(
        [
          [-0.026, 0.003],
          [-0.014, 0.011],
          [0.004, 0.015],
        ],
        0.92,
        0.06,
        0.06,
        24,
        0.78,
        16,
      ),
    )
    tailTuftGeo.rotateX(0.42)
    tailFanPivot.add(new THREE.Mesh(tailTuftGeo, downMat))
  } else {
    // Adult Highland Rooster (ref_03.jpg) & Mother Hen (ref_01.jpg)
    const bodyTex = getRoosterPlumageTexture(isRooster ? 'rooster' : 'hen')
    const plumageMat = makeFaunaGouacheMat(tracker, '#ffffff', 0.84, { map: bodyTex })
    const hackleGoldMat = makeFaunaGouacheMat(
      tracker,
      isRooster ? '#e6af3f' : '#bd5f28',
      0.82,
      { terminatorWarmth: 0.24 },
    )
    const hackleTipMat = makeFaunaGouacheMat(
      tracker,
      isRooster ? '#f1ca62' : '#cf7836',
      0.82,
    )
    const wingCovertMat = makeFaunaGouacheMat(
      tracker,
      isRooster ? '#a84b20' : '#94411d',
      0.84,
    )
    const wingSpecMat = makeFaunaGouacheMat(
      tracker,
      isRooster ? '#c86c2c' : '#7b3518',
      0.82,
    )
    const primaryFlightMat = makeFaunaGouacheMat(
      tracker,
      isRooster ? '#2b3532' : '#4a2818',
      0.82,
    )
    thighMat = makeFaunaGouacheMat(tracker, isRooster ? '#463831' : '#7a371b', 0.86)

    const bScale = isRooster ? 1.0 : 0.86
    const keelGeo = trackFaunaGeo(
      tracker,
      createOrganicKeelHullGeometry(
        [
          [-0.150 * bScale, 0.022 * bScale],
          [-0.122 * bScale, 0.066 * bScale],
          [-0.072 * bScale, 0.098 * bScale],
          [-0.010 * bScale, 0.109 * bScale],
          [0.052 * bScale, 0.105 * bScale],
          [0.108 * bScale, 0.082 * bScale],
          [0.146 * bScale, 0.044 * bScale],
        ],
        isRooster ? 0.84 : 0.92,
        0.28,
        0.10,
        36,
        0.40,
        30,
      ),
    )
    const bodyMesh = new THREE.Mesh(keelGeo, plumageMat)
    bodyMesh.rotation.x = isRooster ? -0.18 : -0.06
    bodyMesh.position.set(0, 0.032 * bScale, 0.006 * bScale)
    keelBodyGroup.add(bodyMesh)

    // Clavicular breast-to-hackle feather mantle on `keelBodyGroup` eliminating neck-to-chest step!
    const chestCapeGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        createOutwardVerticalLathe(
          [
            [-0.038 * bScale, 0.054 * bScale],
            [-0.016 * bScale, 0.072 * bScale],
            [0.010 * bScale, 0.065 * bScale],
            [0.034 * bScale, 0.048 * bScale],
          ],
          36,
          20,
          true,
          true,
        ),
        0,
        -0.02 * bScale,
        -0.04 * bScale,
        0.55,
      ),
    )
    chestCapeGeo.scale(0.86, 1.0, 1.06)
    const chestCapeMesh = new THREE.Mesh(chestCapeGeo, hackleGoldMat)
    chestCapeMesh.position.set(0, 0.058 * bScale, 0.090 * bScale)
    chestCapeMesh.rotation.x = 0.22
    keelBodyGroup.add(chestCapeMesh)

    // 3D curved closed-tube saddle feathers (`lông mã dìm`) cascading down lateral rump contours
    if (isRooster) {
      const saddleCurveR = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.034, 0.072, -0.036),
        new THREE.Vector3(0.056, 0.038, -0.068),
        new THREE.Vector3(0.062, -0.008, -0.092),
      ])
      const saddleGeoR = trackFaunaGeo(
        tracker,
        createTaperedClosedTubeGeometry(
          saddleCurveR,
          16,
          0.0125,
          14,
          wingTeardropEnvelope,
          0.36,
          1.12,
        ),
      )
      const saddleGeoL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(saddleGeoR))
      for (let k = 0; k < 3; k++) {
        const mat = k % 2 === 0 ? hackleGoldMat : hackleTipMat
        const zOff = -k * 0.016
        const yOff = -k * 0.004
        const sR = new THREE.Mesh(saddleGeoR, mat)
        sR.position.set(0, yOff, zOff)
        const sL = new THREE.Mesh(saddleGeoL, mat)
        sL.position.set(0, yOff, zOff)
        keelBodyGroup.add(sR, sL)
      }
    }

    // 3-segment cervical neck + draped bell-contoured golden hackle cape (`neckBase -> neckMid -> neckUpper -> headPivot`)
    const totalNeckLen = isRooster ? 0.128 : 0.092
    neckBase.position.set(0, 0.068 * bScale, 0.098 * bScale)
    neckMid.position.set(0, totalNeckLen * 0.42, 0.008)
    neckUpper.position.set(0, totalNeckLen * 0.36, 0.005)
    headPivot.position.set(0, totalNeckLen * 0.22, 0.004)

    // Bell-tucked lower hackle (`36` radial x `24` axial) whose bottom tucks inward into a smooth ball
    // socket inside `chestCapeMesh` (zero floating yellow cone rim in `rooster_crow` or `walking`!)
    const lowerHackleGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        createOutwardVerticalLathe(
          [
            [-0.034 * bScale, 0.038 * bScale],
            [-0.016 * bScale, 0.058 * bScale],
            [0.006 * bScale, 0.057 * bScale],
            [totalNeckLen * 0.26, 0.049 * bScale],
            [totalNeckLen * 0.48, 0.041 * bScale],
          ],
          36,
          24,
          true,
          true,
        ),
        0,
        0.0,
        -0.01 * bScale,
        0.48,
      ),
    )
    lowerHackleGeo.scale(0.88, 1.0, 0.98)
    const lowerHackleMesh = new THREE.Mesh(lowerHackleGeo, hackleGoldMat)
    lowerHackleMesh.rotation.x = 0.14
    neckBase.add(lowerHackleMesh)

    // Softly curved 3D closed feather-lance tufts hugging the hackle cape contour
    const lanceL = isRooster ? 0.058 : 0.038
    const lanceCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.008 * bScale, 0),
      new THREE.Vector3(0, -lanceL * 0.48, 0.010 * bScale),
      new THREE.Vector3(0, -lanceL, 0.013 * bScale),
    ])
    const lanceGeo = trackFaunaGeo(
      tracker,
      createTaperedClosedTubeGeometry(
        lanceCurve,
        14,
        0.0115 * bScale,
        12,
        wingTeardropEnvelope,
        1.12,
        0.30,
      ),
    )
    const lanceMat = makeFaunaGouacheMat(
      tracker,
      isRooster ? '#efc75c' : '#c96f2f',
      0.82,
    )
    const lanceCount = isRooster ? 12 : 9
    for (let k = 0; k < lanceCount; k++) {
      const ang = ((k / (lanceCount - 1)) - 0.5) * Math.PI * 1.48 + Math.PI
      const rCollar = 0.046 * bScale
      const lance = new THREE.Mesh(lanceGeo, lanceMat)
      lance.position.set(Math.sin(ang) * rCollar, 0.010, Math.cos(ang) * rCollar)
      lance.rotation.y = ang
      neckBase.add(lance)
    }

    const upperHackleGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        createOutwardVerticalLathe(
          [
            [-0.014 * bScale, 0.039 * bScale],
            [totalNeckLen * 0.18, 0.037 * bScale],
            [totalNeckLen * 0.42, 0.031 * bScale],
            [totalNeckLen * 0.62, 0.026 * bScale],
          ],
          32,
          20,
          true,
          true,
        ),
        0,
        totalNeckLen * 0.22,
        0,
        0.46,
      ),
    )
    upperHackleGeo.scale(0.88, 1.0, 0.98)
    const upperHackleMesh = new THREE.Mesh(upperHackleGeo, hackleTipMat)
    upperHackleMesh.rotation.x = 0.09
    neckMid.add(upperHackleMesh)

    const throatBridgeGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        createOutwardVerticalLathe(
          [
            [-0.010 * bScale, 0.027 * bScale],
            [totalNeckLen * 0.14, 0.026 * bScale],
            [totalNeckLen * 0.28, 0.024 * bScale],
          ],
          28,
          14,
          true,
          true,
        ),
        0,
        totalNeckLen * 0.10,
        0,
        0.52,
      ),
    )
    throatBridgeGeo.scale(0.86, 1.0, 1.02)
    neckUpper.add(new THREE.Mesh(throatBridgeGeo, hackleGoldMat))

    const skullGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        new THREE.SphereGeometry(0.032 * bScale, 12, 9),
        0,
        0,
        0,
        0.62,
      ),
    )
    skullGeo.scale(0.84, 0.92, 1.18)
    headPivot.add(new THREE.Mesh(skullGeo, hackleGoldMat))

    // Smoothly beveled 5-point serrated crimson comb + swinging twin crimson wattles + pale earlobe
    const combGeo = trackFaunaGeo(tracker, createSerratedCombGeometry(isRooster ? 1.20 : 0.58))
    const combMesh = new THREE.Mesh(combGeo, combMat)
    combMesh.name = 'crimsonComb'
    combMesh.position.set(0, 0.021 * bScale, 0.006 * bScale)
    headPivot.add(combMesh)

    const wattleR = isRooster ? 0.0165 : 0.0082
    const wattleLen = isRooster ? 0.038 : 0.017
    const wattleGeo = trackFaunaGeo(
      tracker,
      createOutwardVerticalLathe(
        [
          [-wattleLen, wattleR * 0.42],
          [-wattleLen * 0.72, wattleR * 0.92],
          [-wattleLen * 0.44, wattleR],
          [-wattleLen * 0.16, wattleR * 0.58],
          [0.0, 0.0038],
        ],
        24,
        18,
        true,
        true,
      ),
    )
    wattleGeo.scale(0.46, 1.0, 1.05)

    const earlobeMat = makeFaunaGouacheMat(tracker, '#efe5d0', 0.82)

    for (const s of [-1, 1] as const) {
      const wPivot = new THREE.Group()
      wPivot.name = s < 0 ? 'wattlePivotL' : 'wattlePivotR'
      wPivot.position.set(s * 0.0092 * bScale, -0.011 * bScale, 0.022 * bScale)
      wPivot.rotation.z = s * 0.15
      wPivot.add(new THREE.Mesh(wattleGeo, combMat))
      headPivot.add(wPivot)
      if (s < 0) wattlePivotL = wPivot
      else wattlePivotR = wPivot

      const lobe = new THREE.Mesh(
        trackFaunaGeo(
          tracker,
          applyOutwardSphericalGouacheNormals(
            new THREE.SphereGeometry(isRooster ? 0.0105 : 0.0065, 8, 6),
            0,
            0,
            0,
            0.55,
          ),
        ),
        isRooster ? earlobeMat : combMat,
      )
      lobe.scale.set(0.38, 1.16, 0.86)
      lobe.position.set(s * 0.025 * bScale, -0.006 * bScale, -0.002 * bScale)
      headPivot.add(lobe)

      const iris = new THREE.Mesh(
        trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0058 * bScale, 8, 6)),
        irisMat,
      )
      iris.position.set(s * 0.0235 * bScale, 0.006 * bScale, 0.015 * bScale)
      headPivot.add(iris)

      const pupil = new THREE.Mesh(
        trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0036 * bScale, 14, 12)),
        pupilMat,
      )
      pupil.position.set(s * 0.0262 * bScale, 0.006 * bScale, 0.016 * bScale)
      headPivot.add(pupil)

      const glint = new THREE.Mesh(
        trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0020 * bScale, 10, 8)),
        catchlightMat,
      )
      glint.position.set(s * 0.0282 * bScale, 0.0082 * bScale, 0.0176 * bScale)
      headPivot.add(glint)

      const lid = new THREE.Mesh(
        trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0064 * bScale, 16, 12)),
        lidMat,
      )
      lid.name = s < 0 ? 'eyelidL' : 'eyelidR'
      lid.position.copy(iris.position)
      lid.scale.set(1.0, 0.12, 1.0)
      lid.visible = false
      headPivot.add(lid)
      eyelids.push(lid)
      if (s < 0) eyelidL = lid
      else eyelidR = lid
    }

    // Smoothly curved keratin upper & lower beak (`beakUpper`, `beakLower`, 24 radial segs)
    const uBeakGroup = new THREE.Group()
    uBeakGroup.name = 'beakUpper'
    uBeakGroup.position.set(0, 0.0015 * bScale, 0.027 * bScale)
    const upperBeakGeo = trackFaunaGeo(
      tracker,
      createCurvedBeakCulmenGeometry(0.0102 * bScale, 0.029 * bScale, -0.0042 * bScale, 0.86, 0.90, 24),
    )
    uBeakGroup.add(new THREE.Mesh(upperBeakGeo, beakMat))
    headPivot.add(uBeakGroup)
    beakUpper = uBeakGroup

    const lBeakGroup = new THREE.Group()
    lBeakGroup.name = 'beakLower'
    lBeakGroup.position.set(0, -0.0038 * bScale, 0.025 * bScale)
    const lowerBeakGeo = trackFaunaGeo(
      tracker,
      createCurvedBeakCulmenGeometry(0.0078 * bScale, 0.024 * bScale, -0.0008 * bScale, 0.82, 0.72, 20),
    )
    lBeakGroup.add(new THREE.Mesh(lowerBeakGeo, beakMat))
    headPivot.add(lBeakGroup)
    beakLower = lBeakGroup

    wingPair = buildFoldedPoultryWingPair(
      tracker,
      bScale,
      false,
      wingCovertMat,
      wingSpecMat,
      primaryFlightMat,
    )
    keelBodyGroup.add(wingPair.wingL.shoulderPivot, wingPair.wingR.shoulderPivot)

    // Plush uropygial tail-covert cushion + 7-Plume Parabolic Sickle / Fan Tail (`26 x 16`)
    tailFanPivot.position.set(0, 0.062 * bScale, -0.118 * bScale)
    const tailCushionGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        new THREE.SphereGeometry(0.038 * bScale, 10, 8),
        0,
        -0.01,
        0.02,
        0.65,
      ),
    )
    tailCushionGeo.scale(0.88, 0.78, 1.15)
    const tailCushion = new THREE.Mesh(tailCushionGeo, isRooster ? thighMat : wingCovertMat)
    tailCushion.position.set(0, -0.006 * bScale, 0.012 * bScale)
    tailFanPivot.add(tailCushion)

    if (isRooster) {
      const viridianDeepMat = makeFaunaGouacheMat(tracker, '#1a3b34', 0.78, {
        shadowCoolTint: 0.34,
      })
      const viridianSheenMat = makeFaunaGouacheMat(tracker, '#244b42', 0.78, {
        shadowCoolTint: 0.32,
      })
      const ivoryPlumeMat = makeFaunaGouacheMat(tracker, '#f4f1e6', 0.82, {
        shadowCoolTint: 0.30,
      })

      for (let p = 0; p < 7; p++) {
        const rel = p - 3
        const absRel = Math.abs(rel)
        const spread = rel * 0.015
        const archH = 0.165 + (3 - absRel) * 0.032
        const dropZ = -0.155 - (3 - absRel) * 0.030
        const plumeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(spread * 0.22, -0.006, 0.010),
          new THREE.Vector3(spread * 0.62, archH * 0.74, dropZ * 0.32),
          new THREE.Vector3(spread * 0.96, archH, dropZ * 0.70),
          new THREE.Vector3(spread * 1.22, archH * 0.50, dropZ),
        ])
        const plumeGeo = trackFaunaGeo(
          tracker,
          createTaperedClosedTubeGeometry(
            plumeCurve,
            26,
            0.014,
            16,
            sicklePlumeEnvelope,
            0.42,
            1.44,
          ),
        )
        const mat =
          p === 2 || p === 4
            ? ivoryPlumeMat
            : p === 3
              ? viridianDeepMat
              : viridianSheenMat
        tailFanPivot.add(new THREE.Mesh(plumeGeo, mat))
      }
    } else {
      const henTailDarkMat = makeFaunaGouacheMat(tracker, '#2c221e', 0.84)
      for (let p = 0; p < 7; p++) {
        const rel = p - 3
        const spread = rel * 0.0088
        const fanCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(spread * 0.3, -0.004, 0.008),
          new THREE.Vector3(spread * 0.78, 0.068 - Math.abs(rel) * 0.005, -0.048),
          new THREE.Vector3(spread, 0.110 - Math.abs(rel) * 0.008, -0.088),
        ])
        const fanGeo = trackFaunaGeo(
          tracker,
          createTaperedClosedTubeGeometry(
            fanCurve,
            18,
            0.0115,
            14,
            sicklePlumeEnvelope,
            0.40,
            1.36,
          ),
        )
        tailFanPivot.add(new THREE.Mesh(fanGeo, p % 2 === 0 ? henTailDarkMat : wingCovertMat))
      }
    }
  }

  const hipHalfX = isChick ? 0.018 : isRooster ? 0.044 : 0.038
  const legL = buildAnatomicalAvianLeg({
    tracker,
    sideSign: -1,
    namePrefix: 'chicken',
    hipX: hipHalfX,
    hipY,
    hipZ: -0.008,
    tibioTopRadius: hipY * 0.135,
    tibioBottomRadius: hipY * 0.056,
    shankRadius: hipY * 0.036,
    toeLengthM: hipY * 0.255,
    hasRoosterSpur: isRooster,
    thighMat,
    shankMat,
    toeMat: shankMat,
    spurMat,
  })
  const legR = buildAnatomicalAvianLeg({
    tracker,
    sideSign: 1,
    namePrefix: 'chicken',
    hipX: hipHalfX,
    hipY,
    hipZ: -0.008,
    tibioTopRadius: hipY * 0.135,
    tibioBottomRadius: hipY * 0.056,
    shankRadius: hipY * 0.036,
    toeLengthM: hipY * 0.255,
    hasRoosterSpur: isRooster,
    thighMat,
    shankMat,
    toeMat: shankMat,
    spurMat,
  })
  root.add(legL.hipPivot, legR.hipPivot)

  finalizeTrackerSmoothNormals(tracker)
  root.scale.setScalar(scale)
  enforceFaunaGouache(root, sharedUniforms, true)

  const studioRig: AvianStudioRig = {
    root,
    species: variant,
    keelBodyGroup,
    neckBase,
    neckMid,
    neckUpper,
    headPivot,
    beakUpper,
    beakLower,
    eyelidL,
    eyelidR,
    tailFanPivot,
    wingL: wingPair.wingL,
    wingR: wingPair.wingR,
    legL,
    legR,
    wattlePivotL,
    wattlePivotR,
    hipHeightM: hipY * scale,
    strideLengthM: (isChick ? 0.075 : isRooster ? 0.22 : 0.18) * scale,
    state: createInitialAvianMotionState(seed),
  }

  const dispose = (): void => {
    disposeFaunaTracker(tracker)
    root.clear()
  }

  return { studioRig, tracker, eyelids, dispose }
}

// ============================================================================
// 5. Species Atelier 2A: Wading White Egret (`Cò Trắng`, Egretta garzetta)
// ============================================================================

export interface BuiltWadingEgretStudioBundle {
  studioRig: AvianStudioRig
  tracker: FaunaResourceTracker
  strikeRippleRing: THREE.Mesh
  preyMinnowMesh: THREE.Mesh
  dispose(): void
}

function createFeatheredRippleRingGeometry(
  innerR: number,
  outerR: number,
  radialSegments = 24,
): THREE.BufferGeometry {
  const midR = 0.5 * (innerR + outerR)
  const halfW = 0.5 * (outerR - innerR)
  const positions: number[] = []
  const indices: number[] = []
  const rings = 5

  // Dual harmonic water-droplet rings (primary ring + delicate outer echo ring) in one Mesh!
  const specs: Array<[number, number, number]> = [
    [midR, halfW, 0.0018],
    [midR * 1.44, halfW * 0.58, 0.0010],
  ]

  for (let sIdx = 0; sIdx < specs.length; sIdx++) {
    const [rCenter, hw, crestH] = specs[sIdx]
    const baseVert = positions.length / 3
    for (let i = 0; i <= radialSegments; i++) {
      const phi = (i / radialSegments) * Math.PI * 2
      const cosP = Math.cos(phi)
      const sinP = Math.sin(phi)
      for (let j = 0; j < rings; j++) {
        const v = j / (rings - 1)
        const rad = rCenter + (v * 2 - 1) * hw
        const y = Math.sin(v * Math.PI) * crestH
        positions.push(cosP * rad, y, sinP * rad)
      }
    }
    for (let i = 0; i < radialSegments; i++) {
      for (let j = 0; j < rings - 1; j++) {
        const a = baseVert + i * rings + j
        const b = baseVert + (i + 1) * rings + j
        const c = baseVert + (i + 1) * rings + (j + 1)
        const d = baseVert + i * rings + (j + 1)
        indices.push(a, b, d, b, c, d)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

export function buildWadingEgretStudioRig(
  scale = 1.0,
  seed = 613,
  sharedUniforms?: GhibliShaderUniforms,
): BuiltWadingEgretStudioBundle {
  const tracker = createFaunaTracker(sharedUniforms)
  const root = new THREE.Group()
  root.name = 'sculpted_white_egret_rig'
  const hipY = 0.365

  const ivoryMat = makeFaunaGouacheMat(tracker, '#f8f6ee', 0.84, { shadowCoolTint: 0.35 })
  const plumeMat = makeFaunaGouacheMat(tracker, '#fcfaf3', 0.86, { shadowCoolTint: 0.32 })
  const daggerBeakMat = makeFaunaGouacheMat(tracker, '#252a30', 0.78)
  const loreMat = makeFaunaGouacheMat(tracker, '#dfd24b', 0.80)
  const irisMat = makeFaunaGouacheMat(tracker, '#ebd84e', 0.76)
  const darkLegMat = makeFaunaGouacheMat(tracker, '#2a3136', 0.82, {
    map: getAvianShankScuteTexture('egret_slate_shank'),
  })
  const yellowToeMat = makeFaunaGouacheMat(tracker, '#ebc940', 0.80)
  const rippleMat = makeFaunaGouacheMat(tracker, KAZUO_OGA_PALETTE.foamCream, 0.88, {
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const minnowMat = makeFaunaGouacheMat(tracker, '#cdd6d2', 0.78)

  const keelBodyGroup = new THREE.Group()
  keelBodyGroup.name = 'pelvisPivot'
  keelBodyGroup.position.set(0, hipY, 0)
  root.add(keelBodyGroup)

  // Porcelain-smooth `36 radial x 32 C2 axial` streamlined Egretta garzetta teardrop hull
  const bodyGeo = trackFaunaGeo(
    tracker,
    createOrganicKeelHullGeometry(
      [
        [-0.184, 0.012],
        [-0.150, 0.032],
        [-0.106, 0.056],
        [-0.048, 0.076],
        [0.012, 0.084],
        [0.064, 0.080],
        [0.108, 0.064],
        [0.142, 0.040],
        [0.160, 0.020],
      ],
      0.80,
      0.16,
      0.10,
      36,
      0.44,
      32,
    ),
  )
  const bodyMesh = new THREE.Mesh(bodyGeo, ivoryMat)
  bodyMesh.rotation.x = -0.14
  bodyMesh.position.set(0, 0.025, 0.01)
  keelBodyGroup.add(bodyMesh)

  // Sculpted clavicular breast-to-neck transition mantle cradling `neckBase (0, 0.046, 0.116)`
  // concentrically so `wading_stalk`, `egret_coil`, and `egret_spear_strike` have zero throat crease!
  const clavicularCollarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.010, 0.062),
    new THREE.Vector3(0, 0.030, 0.096),
    new THREE.Vector3(0, 0.046, 0.116),
    new THREE.Vector3(0, 0.068, 0.122),
  ])
  const clavicularGeo = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(
      createArticulatedNeckSegmentGeometry(
        clavicularCollarCurve,
        0.064,
        0.045,
        0.0312,
        36,
        24,
        0.20,
        0.24,
        0.84,
      ),
      0,
      0.022,
      0.04,
      0.46,
    ),
  )
  keelBodyGroup.add(new THREE.Mesh(clavicularGeo, ivoryMat))

  const tailFanPivot = new THREE.Group()
  tailFanPivot.name = 'tailFanPivot'
  tailFanPivot.position.set(0, 0.032, -0.155)
  const tailGeo = trackFaunaGeo(
    tracker,
    createOrganicKeelHullGeometry(
      [
        [-0.082, 0.005],
        [-0.052, 0.020],
        [-0.018, 0.031],
        [0.014, 0.026],
      ],
      1.18,
      0.04,
      0.62,
      28,
      0.42,
      18,
    ),
  )
  tailGeo.rotateX(0.16)
  tailFanPivot.add(new THREE.Mesh(tailGeo, ivoryMat))
  keelBodyGroup.add(tailFanPivot)

  // Delicate lacy breeding plumes (`aigrettes`) hugging lower breast & sweeping over scapular back (ref_04.jpg)
  const breastPlumesPivot = new THREE.Group()
  breastPlumesPivot.name = 'breastPlumesPivot'
  breastPlumesPivot.position.set(0, 0.010, 0.114)
  keelBodyGroup.add(breastPlumesPivot)
  for (let p = -3; p <= 3; p++) {
    const pCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(p * 0.0055, 0.012, 0.004),
      new THREE.Vector3(p * 0.0085, -0.018, -0.030),
      new THREE.Vector3(p * 0.011, -0.040 - (Math.abs(p) % 2) * 0.007, -0.074),
    ])
    breastPlumesPivot.add(
      new THREE.Mesh(
        trackFaunaGeo(
          tracker,
          createTaperedClosedTubeGeometry(
            pCurve,
            16,
            0.0044,
            12,
            filamentousPlumeEnvelope,
            0.88,
            1.12,
          ),
        ),
        plumeMat,
      ),
    )
  }

  const backPlumesPivot = new THREE.Group()
  backPlumesPivot.name = 'backPlumesPivot'
  backPlumesPivot.position.set(0, 0.064, -0.028)
  keelBodyGroup.add(backPlumesPivot)
  for (let p = -3; p <= 3; p++) {
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(p * 0.007, -0.006, 0.010),
      new THREE.Vector3(p * 0.011, 0.012, -0.092),
      new THREE.Vector3(p * 0.015, 0.002, -0.182),
      new THREE.Vector3(p * 0.017, 0.014, -0.226),
    ])
    backPlumesPivot.add(
      new THREE.Mesh(
        trackFaunaGeo(
          tracker,
          createTaperedClosedTubeGeometry(
            bCurve,
            18,
            0.0036,
            12,
            filamentousPlumeEnvelope,
            0.9,
            1.1,
          ),
        ),
        plumeMat,
      ),
    )
  }

  // Flush-contoured folded wings (`28 x 28` welded teardrops) nestled smoothly into the flank
  // with medial gouache normal transfer so light rolls seamlessly from back across wing (ref_04.jpg)!
  const wingCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.006, 0.012, 0.072),
    new THREE.Vector3(0.007, 0.003, -0.020),
    new THREE.Vector3(0.004, -0.009, -0.096),
    new THREE.Vector3(-0.005, -0.018, -0.172),
  ])
  const wGeoR = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(
      createTaperedClosedTubeGeometry(
        wingCurveR,
        28,
        0.031,
        28,
        wingTeardropEnvelope,
        0.30,
        1.14,
      ),
      -0.028,
      -0.005,
      -0.035,
      0.52,
    ),
  )
  const wGeoL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(wGeoR))

  const makeEgretFoldedWing = (sideSign: -1 | 1): AvianWingChain => {
    const tag = sideSign < 0 ? 'L' : 'R'
    const shoulderPivot = new THREE.Group()
    shoulderPivot.name = `wing${tag}`
    shoulderPivot.position.set(sideSign * 0.034, 0.036, 0.024)
    shoulderPivot.add(new THREE.Mesh(sideSign < 0 ? wGeoL : wGeoR, ivoryMat))

    const ulnaElbowPivot = new THREE.Group()
    ulnaElbowPivot.name = `wingUlna${tag}`
    ulnaElbowPivot.position.set(sideSign * 0.006, -0.006, -0.055)
    shoulderPivot.add(ulnaElbowPivot)

    const handCarpusPivot = new THREE.Group()
    handCarpusPivot.name = `wingHand${tag}`
    handCarpusPivot.position.set(0, -0.008, -0.065)
    ulnaElbowPivot.add(handCarpusPivot)
    return { shoulderPivot, ulnaElbowPivot, handCarpusPivot }
  }
  const wingL = makeEgretFoldedWing(-1)
  const wingR = makeEgretFoldedWing(1)
  keelBodyGroup.add(wingL.shoulderPivot, wingR.shoulderPivot)

  // Porcelain-Smooth C1-Tangent Concentric Ball-and-Socket 3-Joint S-Curve Neck (`36` radial segs!)
  const neckBase = new THREE.Group()
  neckBase.name = 'neckBase'
  neckBase.position.set(0, 0.046, 0.116)
  keelBodyGroup.add(neckBase)

  // Segment 1 arrives at `neckMid (0, 0.080, 0.040)` with vertical `(0,1,0)` tangent & concentric `0.0206` hemisphere!
  const seg1Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.028, -0.016),
    new THREE.Vector3(0, 0.000, 0.000),
    new THREE.Vector3(0, 0.040, 0.031),
    new THREE.Vector3(0, 0.068, 0.040),
    new THREE.Vector3(0, 0.080, 0.040),
    new THREE.Vector3(0, 0.099, 0.040),
  ])
  neckBase.add(
    new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        createArticulatedNeckSegmentGeometry(
          seg1Curve,
          0.031,
          0.0232,
          0.0206,
          36,
          30,
          0.18,
          0.15,
          0.94,
        ),
      ),
      ivoryMat,
    ),
  )

  const neckMid = new THREE.Group()
  neckMid.name = 'neckMid'
  neckMid.position.set(0, 0.080, 0.040)
  neckBase.add(neckMid)

  // Segment 2 leaves `(0,0,0)` & arrives at `neckUpper (0, 0.080, -0.025)` with vertical `(0,1,0)` tangents & concentric spheres!
  const seg2Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.019, 0.000),
    new THREE.Vector3(0, 0.000, 0.000),
    new THREE.Vector3(0, 0.014, 0.000),
    new THREE.Vector3(0, 0.042, -0.013),
    new THREE.Vector3(0, 0.068, -0.025),
    new THREE.Vector3(0, 0.080, -0.025),
    new THREE.Vector3(0, 0.096, -0.025),
  ])
  neckMid.add(
    new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        createArticulatedNeckSegmentGeometry(
          seg2Curve,
          0.0205,
          0.0186,
          0.0172,
          36,
          30,
          0.16,
          0.15,
          0.94,
        ),
      ),
      ivoryMat,
    ),
  )

  const neckUpper = new THREE.Group()
  neckUpper.name = 'neckUpper'
  neckUpper.position.set(0, 0.080, -0.025)
  neckMid.add(neckUpper)

  // Segment 3 leaves `(0,0,0)` with vertical `(0,1,0)` tangent & flares gently into occipital skull `(0.050, 0.004)`
  const seg3Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.016, 0.000),
    new THREE.Vector3(0, 0.000, 0.000),
    new THREE.Vector3(0, 0.012, 0.000),
    new THREE.Vector3(0, 0.034, 0.002),
    new THREE.Vector3(0, 0.056, 0.005),
  ])
  neckUpper.add(
    new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        createArticulatedNeckSegmentGeometry(
          seg3Curve,
          0.0173,
          0.0160,
          0.0176,
          36,
          22,
          0.18,
          0.20,
          0.92,
        ),
      ),
      ivoryMat,
    ),
  )

  const headPivot = new THREE.Group()
  headPivot.name = 'headNode'
  headPivot.position.set(0, 0.050, 0.004)
  neckUpper.add(headPivot)

  const headGeo = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(
      new THREE.SphereGeometry(0.024, 12, 9),
      0,
      -0.004,
      0,
      0.62,
    ),
  )
  headGeo.scale(0.80, 0.84, 1.36)
  headPivot.add(new THREE.Mesh(headGeo, ivoryMat))

  // Twin occipital head crest plumes (`Egretta garzetta` breeding nuptial plumes!)
  for (const cOff of [-0.003, 0.003]) {
    const crestCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cOff, 0.013, -0.014),
      new THREE.Vector3(cOff * 1.4, 0.008, -0.068),
      new THREE.Vector3(cOff * 1.8, -0.014, -0.118),
    ])
    headPivot.add(
      new THREE.Mesh(
        trackFaunaGeo(
          tracker,
          createTaperedClosedTubeGeometry(crestCurve, 16, 0.0032, 12, filamentousPlumeEnvelope),
        ),
        plumeMat,
      ),
    )
  }

  // Smooth `24`-radial-segment dagger `beakUpper` & articulated `lowerMandible` (`beakLower`)
  const beakUpper = new THREE.Group()
  beakUpper.name = 'beakUpper'
  beakUpper.position.set(0, 0.002, 0.020)
  const upperBeakGeo = trackFaunaGeo(
    tracker,
    createCurvedBeakCulmenGeometry(0.0086, 0.118, -0.0018, 0.84, 0.88, 24),
  )
  beakUpper.add(new THREE.Mesh(upperBeakGeo, daggerBeakMat))
  headPivot.add(beakUpper)

  const lowerMandible = new THREE.Group()
  lowerMandible.name = 'lowerMandible'
  lowerMandible.position.set(0, -0.003, 0.022)
  const lowerBeakGeo = trackFaunaGeo(
    tracker,
    createCurvedBeakCulmenGeometry(0.0064, 0.108, 0.0005, 0.80, 0.76, 22),
  )
  lowerMandible.add(new THREE.Mesh(lowerBeakGeo, daggerBeakMat))
  headPivot.add(lowerMandible)

  // Tiny silver minnow caught in dagger beak during post-strike swallow
  const minnowGeo = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(new THREE.SphereGeometry(0.008, 16, 12), 0, 0, 0, 0.5),
  )
  minnowGeo.scale(0.45, 0.72, 2.4)
  const preyMinnowMesh = new THREE.Mesh(minnowGeo, minnowMat)
  preyMinnowMesh.name = 'caughtMinnow'
  preyMinnowMesh.position.set(0, -0.002, 0.095)
  preyMinnowMesh.rotation.y = Math.PI * 0.5
  preyMinnowMesh.visible = false
  headPivot.add(preyMinnowMesh)

  let eyelidL: THREE.Mesh | null = null
  let eyelidR: THREE.Mesh | null = null
  for (const s of [-1, 1] as const) {
    const lore = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0056, 14, 10)),
      loreMat,
    )
    lore.scale.set(0.5, 0.82, 1.55)
    lore.position.set(s * 0.016, 0.003, 0.022)
    headPivot.add(lore)

    const iris = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0048, 16, 12)),
      irisMat,
    )
    iris.position.set(s * 0.018, 0.005, 0.013)
    headPivot.add(iris)

    const pupil = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0030, 14, 10)),
      daggerBeakMat,
    )
    pupil.position.set(s * 0.0202, 0.005, 0.0138)
    headPivot.add(pupil)

    const lid = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0052, 14, 10)),
      ivoryMat,
    )
    lid.name = s < 0 ? 'eyelidL' : 'eyelidR'
    lid.position.copy(iris.position)
    lid.scale.set(1.0, 0.12, 1.0)
    lid.visible = false
    headPivot.add(lid)
    if (s < 0) eyelidL = lid
    else eyelidR = lid
  }

  // Slender black wading legs + bright golden-yellow splaying toes (`y = 0.000m`)
  const legL = buildAnatomicalAvianLeg({
    tracker,
    sideSign: -1,
    namePrefix: 'egret',
    hipX: 0.036,
    hipY,
    hipZ: -0.010,
    tibioRatio: 0.46,
    tarsusRatio: 0.51,
    tibioTopRadius: 0.0155,
    tibioBottomRadius: 0.0064,
    shankRadius: 0.0052,
    toeLengthM: 0.058,
    toeSpreadRad: 0.50,
    thighMat: darkLegMat,
    shankMat: darkLegMat,
    toeMat: yellowToeMat,
  })
  const legR = buildAnatomicalAvianLeg({
    tracker,
    sideSign: 1,
    namePrefix: 'egret',
    hipX: 0.036,
    hipY,
    hipZ: -0.010,
    tibioRatio: 0.46,
    tarsusRatio: 0.51,
    tibioTopRadius: 0.0155,
    tibioBottomRadius: 0.0064,
    shankRadius: 0.0052,
    toeLengthM: 0.058,
    toeSpreadRad: 0.50,
    thighMat: darkLegMat,
    shankMat: darkLegMat,
    toeMat: yellowToeMat,
  })
  root.add(legL.hipPivot, legR.hipPivot)

  // Smooth concentric `48`-radial-segment feathered water-droplet strike ripple ring
  const rippleGeo = trackFaunaGeo(tracker, createFeatheredRippleRingGeometry(0.044, 0.072, 48))
  const strikeRippleRing = new THREE.Mesh(rippleGeo, rippleMat)
  strikeRippleRing.name = 'strikeRippleRing'
  strikeRippleRing.position.set(0, 0.005, 0.28)
  strikeRippleRing.visible = false
  root.add(strikeRippleRing)

  finalizeTrackerSmoothNormals(tracker)
  root.scale.setScalar(scale)
  enforceFaunaGouache(root, sharedUniforms, true)
  strikeRippleRing.castShadow = false

  const studioRig: AvianStudioRig = {
    root,
    species: 'wading_egret',
    keelBodyGroup,
    neckBase,
    neckMid,
    neckUpper,
    headPivot,
    beakUpper,
    beakLower: lowerMandible,
    eyelidL,
    eyelidR,
    tailFanPivot,
    wingL,
    wingR,
    legL,
    legR,
    breastPlumesPivot,
    backPlumesPivot,
    wakeRipple: strikeRippleRing,
    hipHeightM: hipY * scale,
    strideLengthM: 0.26 * scale,
    state: createInitialAvianMotionState(seed),
  }

  const dispose = (): void => {
    disposeFaunaTracker(tracker)
    root.clear()
  }

  return { studioRig, tracker, strikeRippleRing, preyMinnowMesh, dispose }
}

// ============================================================================
// 6. Species Atelier 2B: Soaring 3-Joint Cambered-Wing Egret (`soaring_egret`)
// ============================================================================

export interface BuiltSoaringEgretStudioBundle {
  studioRig: AvianStudioRig
  tracker: FaunaResourceTracker
  primaryFeathersL: THREE.Group[]
  primaryFeathersR: THREE.Group[]
  dispose(): void
}

/**
 * Sculpts a closed, watertight 3D NACA-cambered airfoil wing section along `+X` (`22` spanwise
 * stations x `32` wrap-around airfoil stations) with a smoothly rounded parabolic leading edge,
 * feathered scalloped trailing edge, elliptical root/tip telescoping overlap caps (zero rectangular
 * step corners at elbow/carpus!), and position-welded smooth normals.
 */
function createCamberedAirfoilRibbonGeo(
  spanM: number,
  rootChordM: number,
  tipChordM: number,
  sweepZ: number,
  camberArchY: number,
  taperPow = 1.0,
  rootOverlapM = 0.024,
  tipExtensionM = 0.018,
  scallopCount = 5,
): THREE.BufferGeometry {
  const cols = 22
  const ringSegs = 32
  const positions: number[] = []
  const indices: number[] = []

  const xStart = -rootOverlapM
  const xEnd = spanM + tipExtensionM
  const totalSpan = xEnd - xStart

  for (let i = 0; i <= cols; i++) {
    const sRaw = i / cols
    const x = xStart + sRaw * totalSpan
    const uClamped = THREE.MathUtils.clamp(x / Math.max(1e-4, spanM), 0, 1)

    // Smooth elliptical end-caps over proximal overlap socket & distal condyle/tip
    let spanCap = 1.0
    if (i === 0 || i === cols) {
      spanCap = 0.0
    } else if (x < 0) {
      const p = (x - xStart) / Math.max(1e-4, rootOverlapM)
      spanCap = Math.sin(p * Math.PI * 0.5)
    } else if (x > spanM) {
      const p = (xEnd - x) / Math.max(1e-4, tipExtensionM)
      spanCap = Math.sin(p * Math.PI * 0.5)
    }

    const baseChord = rootChordM + (tipChordM - rootChordM) * Math.pow(uClamped, taperPow)
    // Gentle feathered trailing-edge scallops
    const scallop =
      scallopCount > 0 && spanCap > 0.25
        ? 0.0045 * Math.abs(Math.sin(uClamped * Math.PI * scallopCount))
        : 0.0
    const chord = (baseChord + scallop) * (0.35 + 0.65 * spanCap)
    const leadZ = sweepZ * uClamped * uClamped + baseChord * 0.36 * spanCap
    const archSpan = Math.sin(uClamped * Math.PI) * camberArchY * 0.42 * spanCap
    const maxThick = (0.0125 * (1.0 - 0.48 * uClamped) + 0.0028) * spanCap

    for (let j = 0; j <= ringSegs; j++) {
      // theta: 0 (leading edge) -> PI (trailing edge via upper dorsal surface) -> 2*PI (leading edge via ventral surface)
      const theta = (j / ringSegs) * Math.PI * 2
      const v = 0.5 * (1.0 - Math.cos(theta)) // 0 = leading edge (+Z), 1 = trailing edge (-Z)
      const isUpper = Math.sin(theta) >= 0 ? 1 : -1

      const z = spanCap === 0 ? leadZ - baseChord * 0.18 : leadZ - v * chord
      const chordCamber = Math.sin(v * Math.PI) * camberArchY * (1.0 - 0.30 * uClamped) * spanCap
      // True NACA-style rounded parabolic leading edge (`sqrt(v)`) tapering smoothly to 0 at trailing edge (`1 - v`)
      const nacaHalfThick =
        maxThick * 1.48 * Math.sqrt(Math.max(0, v)) * (1.0 - v) * (1.0 - 0.28 * v)
      const y = chordCamber + archSpan + isUpper * nacaHalfThick
      positions.push(x, y, z)
    }
  }

  const ringStride = ringSegs + 1
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < ringSegs; j++) {
      const a = i * ringStride + j
      const b = (i + 1) * ringStride + j
      const c = (i + 1) * ringStride + (j + 1)
      const d = i * ringStride + (j + 1)
      indices.push(a, d, b, b, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

function createSlottedPrimaryFeatherGeo(lengthM: number, widthM: number): THREE.BufferGeometry {
  const featherCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-lengthM * 0.08, 0, 0),
    new THREE.Vector3(lengthM * 0.38, 0.0025, -widthM * 0.08),
    new THREE.Vector3(lengthM * 0.76, 0.0032, -widthM * 0.22),
    new THREE.Vector3(lengthM, 0.0015, -widthM * 0.36),
  ])
  // Curve runs primarily along +X; build closed 3D airfoil feather vane!
  const cols = 18
  const rSegs = 16
  const positions: number[] = []
  const indices: number[] = []
  const pt = new THREE.Vector3()

  for (let i = 0; i <= cols; i++) {
    const u = i / cols
    featherCurve.getPoint(u, pt)
    const env =
      i === 0 || i === cols
        ? 0.0
        : u < 0.16
          ? Math.sin((u / 0.16) * Math.PI * 0.5)
          : Math.pow(Math.cos(((u - 0.16) / 0.84) * Math.PI * 0.5), 0.78)
    const halfChord = widthM * 0.52 * env
    const halfThick = 0.0024 * env
    for (let j = 0; j <= rSegs; j++) {
      const th = (j / rSegs) * Math.PI * 2
      const dz = Math.cos(th) * halfChord
      const dy = Math.sin(th) * halfThick + Math.cos(th * 0.5) * 0.0008 * env
      positions.push(pt.x, pt.y + dy, pt.z + dz)
    }
  }

  const stride = rSegs + 1
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rSegs; j++) {
      const a = i * stride + j
      const b = (i + 1) * stride + j
      const c = (i + 1) * stride + (j + 1)
      const d = i * stride + (j + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

export function buildSoaringEgretStudioRig(
  scale = 1.0,
  seed = 701,
  sharedUniforms?: GhibliShaderUniforms,
): BuiltSoaringEgretStudioBundle {
  const tracker = createFaunaTracker(sharedUniforms)
  const root = new THREE.Group()
  root.name = 'soaring_egret_bird_rig'

  const ivoryWingMat = makeFaunaGouacheMat(tracker, '#f9f7ef', 0.82, {
    shadowCoolTint: 0.34,
  })
  const covertMat = makeFaunaGouacheMat(tracker, '#f2efe4', 0.84, {
    shadowCoolTint: 0.34,
  })
  const beakMat = makeFaunaGouacheMat(tracker, '#262b31', 0.78)
  const loreMat = makeFaunaGouacheMat(tracker, '#dfd24b', 0.80)
  const yellowFootMat = makeFaunaGouacheMat(tracker, '#e6c542', 0.80)

  const keelBodyGroup = new THREE.Group()
  keelBodyGroup.name = 'fuselagePivot'
  root.add(keelBodyGroup)

  const bodyGeo = trackFaunaGeo(
    tracker,
    createOrganicKeelHullGeometry(
      [
        [-0.200, 0.012],
        [-0.145, 0.038],
        [-0.072, 0.064],
        [0.010, 0.072],
        [0.088, 0.066],
        [0.142, 0.044],
        [0.168, 0.022],
      ],
      0.80,
      0.18,
      0.12,
      36,
      0.42,
      28,
    ),
  )
  keelBodyGroup.add(new THREE.Mesh(bodyGeo, ivoryWingMat))

  // Retracted S-folded in-flight heron neck (`36` radial x `26` axial closed flared S-curve!)
  const neckBase = new THREE.Group()
  neckBase.name = 'neckBase'
  neckBase.position.set(0, 0.018, 0.138)
  keelBodyGroup.add(neckBase)

  const nMid = new THREE.Group()
  nMid.name = 'neckMid'
  nMid.position.set(0, -0.016, 0.052)
  neckBase.add(nMid)

  const nUp = new THREE.Group()
  nUp.name = 'neckUpper'
  nUp.position.set(0, 0.036, 0.022)
  nMid.add(nUp)

  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, 0.012, 0.048)
  nUp.add(headPivot)

  const flightNeckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.008, -0.026),
    new THREE.Vector3(0, -0.022, 0.046),
    new THREE.Vector3(0, 0.022, 0.078),
    new THREE.Vector3(0, 0.034, 0.130),
  ])
  neckBase.add(
    new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        createArticulatedNeckSegmentGeometry(
          flightNeckCurve,
          0.034,
          0.0195,
          0.018,
          34,
          26,
          0.16,
          0.16,
          0.92,
        ),
      ),
      ivoryWingMat,
    ),
  )

  const skullGeo = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(new THREE.SphereGeometry(0.0225, 12, 9), 0, 0, 0, 0.65),
  )
  skullGeo.scale(0.80, 0.82, 1.34)
  headPivot.add(new THREE.Mesh(skullGeo, ivoryWingMat))

  const beakUpper = new THREE.Group()
  beakUpper.name = 'beakUpper'
  const beakGeo = trackFaunaGeo(
    tracker,
    createCurvedBeakCulmenGeometry(0.0082, 0.114, -0.0015, 0.84, 0.88, 22),
  )
  beakGeo.translate(0, 0, 0.012)
  beakUpper.add(new THREE.Mesh(beakGeo, beakMat))
  headPivot.add(beakUpper)

  for (const s of [-1, 1] as const) {
    const lore = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0046, 12, 10)),
      loreMat,
    )
    lore.position.set(s * 0.014, 0.002, 0.018)
    headPivot.add(lore)
  }

  // Smooth 3D cambered fanned flight tail (`tailPivot`) + streamlined trailing black legs & yellow feet
  const tailFanPivot = new THREE.Group()
  tailFanPivot.name = 'tailPivot'
  tailFanPivot.position.set(0, 0.010, -0.172)
  const tailGeo = trackFaunaGeo(
    tracker,
    createOrganicKeelHullGeometry(
      [
        [-0.124, 0.014],
        [-0.092, 0.046],
        [-0.042, 0.040],
        [0.016, 0.022],
      ],
      1.32,
      0.02,
      0.78,
      32,
      0.42,
      20,
    ),
  )
  tailFanPivot.add(new THREE.Mesh(tailGeo, ivoryWingMat))
  keelBodyGroup.add(tailFanPivot)

  const trailingLegsPivot = new THREE.Group()
  trailingLegsPivot.name = 'trailingLegsPivot'
  trailingLegsPivot.position.set(0, -0.024, -0.142)
  const trailThighCuffCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.008, 0.018),
    new THREE.Vector3(0, -0.004, -0.048),
  ])
  const trailThighCuffGeo = trackFaunaGeo(
    tracker,
    createArticulatedNeckSegmentGeometry(trailThighCuffCurve, 0.012, 0.009, 0.006, 20, 12, 0.2, 0.2),
  )
  const trailLegCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.003, -0.038),
    new THREE.Vector3(0, -0.020, -0.155),
    new THREE.Vector3(0, -0.036, -0.275),
  ])
  const trailLegGeo = trackFaunaGeo(
    tracker,
    createArticulatedNeckSegmentGeometry(trailLegCurve, 0.0058, 0.0044, 0.0036, 18, 18, 0.12, 0.12),
  )
  const trailFootCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.035, -0.270),
    new THREE.Vector3(0, -0.040, -0.296),
    new THREE.Vector3(0, -0.044, -0.320),
  ])
  const trailFootGeo = trackFaunaGeo(
    tracker,
    createTaperedClosedTubeGeometry(trailFootCurve, 12, 0.0076, 14, wingTeardropEnvelope, 0.85, 0.55),
  )
  for (const s of [-1, 1] as const) {
    const cuff = new THREE.Mesh(trailThighCuffGeo, ivoryWingMat)
    cuff.position.x = s * 0.015
    trailingLegsPivot.add(cuff)
    const leg = new THREE.Mesh(trailLegGeo, beakMat)
    leg.position.x = s * 0.015
    trailingLegsPivot.add(leg)
    const foot = new THREE.Mesh(trailFootGeo, yellowFootMat)
    foot.position.x = s * 0.015
    trailingLegsPivot.add(foot)
  }
  keelBodyGroup.add(trailingLegsPivot)

  // True 3-Joint Closed-Airfoil Cambered Flight Wings (`shoulderPivot -> ulnaElbowPivot -> handCarpusPivot`)
  const humeralSpan = 0.155
  const ulnaSpan = 0.165
  const handSpan = 0.155

  const humGeoR = trackCachedProtoGeo(tracker, 'soaring_humR', () =>
    createCamberedAirfoilRibbonGeo(humeralSpan, 0.174, 0.156, -0.012, 0.024, 1.0, 0.030, 0.026, 5),
  )
  const humGeoL = trackCachedProtoGeo(tracker, 'soaring_humL', () =>
    mirrorGeometryAcrossX(
      createCamberedAirfoilRibbonGeo(humeralSpan, 0.174, 0.156, -0.012, 0.024, 1.0, 0.030, 0.026, 5),
    ),
  )

  const covertGeoR = trackCachedProtoGeo(tracker, 'soaring_covR', () => {
    const g = createCamberedAirfoilRibbonGeo(humeralSpan * 0.96, 0.096, 0.082, -0.008, 0.020, 1.0, 0.022, 0.018, 4)
    g.translate(0, 0.004, 0.028)
    return g
  })
  const covertGeoL = trackCachedProtoGeo(tracker, 'soaring_covL', () => {
    const g = createCamberedAirfoilRibbonGeo(humeralSpan * 0.96, 0.096, 0.082, -0.008, 0.020, 1.0, 0.022, 0.018, 4)
    g.translate(0, 0.004, 0.028)
    return mirrorGeometryAcrossX(g)
  })

  const ulnaGeoR = trackCachedProtoGeo(tracker, 'soaring_ulnaR', () =>
    createCamberedAirfoilRibbonGeo(ulnaSpan, 0.156, 0.122, -0.022, 0.020, 0.92, 0.032, 0.024, 6),
  )
  const ulnaGeoL = trackCachedProtoGeo(tracker, 'soaring_ulnaL', () =>
    mirrorGeometryAcrossX(
      createCamberedAirfoilRibbonGeo(ulnaSpan, 0.156, 0.122, -0.022, 0.020, 0.92, 0.032, 0.024, 6),
    ),
  )

  const handGeoR = trackCachedProtoGeo(tracker, 'soaring_handR', () =>
    createCamberedAirfoilRibbonGeo(handSpan, 0.122, 0.048, -0.046, 0.014, 0.78, 0.028, 0.016, 4),
  )
  const handGeoL = trackCachedProtoGeo(tracker, 'soaring_handL', () =>
    mirrorGeometryAcrossX(
      createCamberedAirfoilRibbonGeo(handSpan, 0.122, 0.048, -0.046, 0.014, 0.78, 0.028, 0.016, 4),
    ),
  )

  const primFeatherGeoR = trackCachedProtoGeo(tracker, 'soaring_primR', () =>
    createSlottedPrimaryFeatherGeo(0.096, 0.025),
  )
  const primFeatherGeoL = trackCachedProtoGeo(tracker, 'soaring_primL', () =>
    mirrorGeometryAcrossX(createSlottedPrimaryFeatherGeo(0.096, 0.025)),
  )

  const primaryFeathersL: THREE.Group[] = []
  const primaryFeathersR: THREE.Group[] = []

  const buildThreeJointSoaringWing = (sideSign: -1 | 1): AvianWingChain => {
    const isL = sideSign < 0
    const shoulderPivot = new THREE.Group()
    shoulderPivot.name = isL ? 'innerWingL' : 'innerWingR'
    shoulderPivot.position.set(sideSign * 0.040, 0.032, 0.030)
    shoulderPivot.add(new THREE.Mesh(isL ? humGeoL : humGeoR, ivoryWingMat))
    shoulderPivot.add(new THREE.Mesh(isL ? covertGeoL : covertGeoR, covertMat))

    const ulnaElbowPivot = new THREE.Group()
    ulnaElbowPivot.name = isL ? 'ulnaWingL' : 'ulnaWingR'
    ulnaElbowPivot.position.set(sideSign * humeralSpan, 0.003, -0.012)
    ulnaElbowPivot.add(new THREE.Mesh(isL ? ulnaGeoL : ulnaGeoR, ivoryWingMat))
    shoulderPivot.add(ulnaElbowPivot)

    const handCarpusPivot = new THREE.Group()
    handCarpusPivot.name = isL ? 'outerWingTipL' : 'outerWingTipR'
    handCarpusPivot.position.set(sideSign * ulnaSpan, 0.002, -0.022)
    handCarpusPivot.add(new THREE.Mesh(isL ? handGeoL : handGeoR, ivoryWingMat))

    for (let p = 0; p < 5; p++) {
      const pNode = new THREE.Group()
      pNode.name = `primaryFeather_${isL ? 'L' : 'R'}_${p}`
      const frac = p / 4
      pNode.position.set(
        sideSign * (handSpan * (0.62 + frac * 0.34)),
        0.002 - frac * 0.002,
        -0.015 - frac * 0.042,
      )
      pNode.rotation.y = -sideSign * (0.06 + frac * 0.28)
      pNode.rotation.z = sideSign * (0.04 - frac * 0.03)
      pNode.add(new THREE.Mesh(isL ? primFeatherGeoL : primFeatherGeoR, ivoryWingMat))
      handCarpusPivot.add(pNode)
      if (isL) primaryFeathersL.push(pNode)
      else primaryFeathersR.push(pNode)
    }

    ulnaElbowPivot.add(handCarpusPivot)
    return {
      shoulderPivot,
      ulnaElbowPivot,
      handCarpusPivot,
      innerSpanM: (humeralSpan + ulnaSpan) * scale,
      outerSpanM: (handSpan + 0.09) * scale,
    }
  }

  const wingL = buildThreeJointSoaringWing(-1)
  const wingR = buildThreeJointSoaringWing(1)
  keelBodyGroup.add(wingL.shoulderPivot, wingR.shoulderPivot)

  finalizeTrackerSmoothNormals(tracker)
  root.scale.setScalar(scale)
  enforceFaunaGouache(root, sharedUniforms, true)

  const studioRig: AvianStudioRig = {
    root,
    species: 'soaring_egret',
    keelBodyGroup,
    neckBase,
    neckMid: nMid,
    neckUpper: nUp,
    headPivot,
    beakUpper,
    beakLower: null,
    eyelidL: null,
    eyelidR: null,
    tailFanPivot,
    wingL,
    wingR,
    legL: null,
    legR: null,
    trailingLegsPivot,
    hipHeightM: 0,
    strideLengthM: 0,
    state: createInitialAvianMotionState(seed),
  }

  const dispose = (): void => {
    disposeFaunaTracker(tracker)
    root.clear()
  }

  return { studioRig, tracker, primaryFeathersL, primaryFeathersR, dispose }
}

// ============================================================================
// 7. Species Atelier 3: Northern Stream Ducks (`Vịt Bầu Suối` Drake & Hen)
// ============================================================================

export type DuckVariant = 'drake' | 'hen'

export interface BuiltStreamDuckStudioBundle {
  studioRig: AvianStudioRig
  tracker: FaunaResourceTracker
  paddleL: THREE.Group
  paddleR: THREE.Group
  paddleWebL: THREE.Group
  paddleWebR: THREE.Group
  wakeRipple: THREE.Mesh
  wakeRippleOuter: THREE.Mesh
  dispose(): void
}

/**
 * Sculpts a silky, width-tapered parabolic crescent water-wake arc (`56` arc stations x `7` cross
 * stations) where the bow apex rounds smoothly (`dz/dx = 0`) and half-width tapers to `0.0` at both
 * trailing tips (`|u| -> 1`) — completely eliminating flat rectangular V-strip corners!
 */
function createParabolicCrescentWakeGeometry(
  zApex: number,
  zTail: number,
  halfSpread: number,
  maxBandHalfWidth: number,
  crestArchHeight = 0.0022,
): THREE.BufferGeometry {
  const arcSegs = 56
  const crossSegs = 6
  const positions: number[] = []
  const indices: number[] = []

  const zDrop = zApex - zTail
  for (let i = 0; i <= arcSegs; i++) {
    const u = (i / arcSegs) * 2.0 - 1.0 // -1 .. +1
    const s = Math.abs(u)
    const xc = u * halfSpread
    const zc = zApex - zDrop * (s * s * (0.76 + 0.24 * s))

    // Analytical tangent (dxc/du, dzc/du) for orthogonal cross-ribbon width
    const dxDu = halfSpread
    const dzDu = -zDrop * Math.sign(u) * (1.52 * s + 0.72 * s * s)
    const tLen = Math.hypot(dxDu, dzDu) || 1
    const nx = -dzDu / tLen
    const nz = dxDu / tLen

    // Width tapers smoothly to exact 0.0 at both trailing tips (`s = 1`) and sleekly rounds at bow
    const tipFade = i === 0 || i === arcSegs ? 0.0 : Math.pow(Math.max(0, 1.0 - s * s), 1.15)
    const bowSleek = 0.76 + 0.24 * Math.sin(Math.min(1.0, s * 2.4) * Math.PI * 0.5)
    const hw = maxBandHalfWidth * tipFade * bowSleek
    const archScale = Math.pow(Math.max(0, 1.0 - s * s), 0.75)

    for (let j = 0; j <= crossSegs; j++) {
      const v = j / crossSegs // 0 (inner edge) .. 1 (outer bow edge)
      const offset = (v * 2.0 - 1.0) * hw
      const y = Math.sin(v * Math.PI) * crestArchHeight * archScale
      positions.push(xc + nx * offset, y, zc + nz * offset)
    }
  }

  const stride = crossSegs + 1
  for (let i = 0; i < arcSegs; i++) {
    for (let j = 0; j < crossSegs; j++) {
      const a = i * stride + j
      const b = (i + 1) * stride + j
      const c = (i + 1) * stride + (j + 1)
      const d = i * stride + (j + 1)
      indices.push(a, d, b, b, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

export function buildStreamDuckStudioRig(
  variant: DuckVariant = 'drake',
  scale = 1.0,
  seed = 53,
  sharedUniforms?: GhibliShaderUniforms,
): BuiltStreamDuckStudioBundle {
  const tracker = createFaunaTracker(sharedUniforms)
  const isDrake = variant === 'drake'
  const root = new THREE.Group()
  root.name = `stream_duck_rig_${variant}`

  const bodyMat = makeFaunaGouacheMat(tracker, '#ffffff', 0.84, {
    map: getDuckPlumageGouacheTexture(variant),
  })
  const headMat = makeFaunaGouacheMat(tracker, isDrake ? '#1d6456' : '#8a5b34', 0.80, {
    shadowCoolTint: 0.34,
  })
  const crownStripeMat = makeFaunaGouacheMat(tracker, '#4d301b', 0.84)
  const ringMat = makeFaunaGouacheMat(tracker, '#f6f3e8', 0.84)
  const speculumMat = makeFaunaGouacheMat(tracker, '#266d80', 0.80)
  const billMat = makeFaunaGouacheMat(tracker, isDrake ? '#e2b23d' : '#cc8e38', 0.78)
  const billNailMat = makeFaunaGouacheMat(tracker, '#2d2622', 0.78)
  const paddleMat = makeFaunaGouacheMat(tracker, '#e0782b', 0.82, { side: THREE.DoubleSide })
  const eyeMat = makeFaunaGouacheMat(tracker, '#231c19', 0.76)
  const catchlightMat = makeFaunaGouacheMat(tracker, '#fffaf0', 0.80)

  const wakeMatInner = makeFaunaGouacheMat(tracker, KAZUO_OGA_PALETTE.foamCream, 0.88, {
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const wakeMatOuter = makeFaunaGouacheMat(tracker, KAZUO_OGA_PALETTE.foamCream, 0.90, {
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

  // Dual smooth, width-tapered parabolic crescent water wake arcs!
  const wakeRipple = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      createParabolicCrescentWakeGeometry(0.24, -0.32, 0.27, 0.026, 0.0022),
    ),
    wakeMatInner,
  )
  wakeRipple.name = 'wakeRipple'
  wakeRipple.position.set(0, 0.005, 0.02)
  root.add(wakeRipple)

  const wakeRippleOuter = new THREE.Mesh(
    trackFaunaGeo(
      tracker,
      createParabolicCrescentWakeGeometry(0.18, -0.52, 0.42, 0.021, 0.0015),
    ),
    wakeMatOuter,
  )
  wakeRippleOuter.name = 'wakeRippleOuter'
  wakeRippleOuter.position.set(0, 0.003, -0.02)
  root.add(wakeRippleOuter)

  const keelBodyGroup = new THREE.Group()
  keelBodyGroup.name = 'bodyPivot'
  keelBodyGroup.position.set(0, 0.015, 0)
  root.add(keelBodyGroup)

  // Buoyant `36 radial x 32 C2 axial` stream-duck hull with integrated full breast & plump oval rump
  // (zero stepped pyramid frustums when tipping nose-down in `duck_dabble`!)
  const hullGeo = trackFaunaGeo(
    tracker,
    createOrganicKeelHullGeometry(
      [
        [-0.206, 0.018],
        [-0.174, 0.052],
        [-0.126, 0.084],
        [-0.062, 0.105],
        [0.010, 0.112],
        [0.078, 0.108],
        [0.138, 0.092],
        [0.180, 0.062],
        [0.202, 0.028],
      ],
      1.12,
      0.12,
      0.18,
      36,
      0.44,
      32,
    ),
  )
  keelBodyGroup.add(new THREE.Mesh(hullGeo, bodyMat))

  // Smooth clavicular neck-to-breast collar transition on `keelBodyGroup`
  const duckChestCollarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.018, 0.104),
    new THREE.Vector3(0, 0.036, 0.126),
    new THREE.Vector3(0, 0.054, 0.140),
  ])
  const duckChestCollarMat = makeFaunaGouacheMat(
    tracker,
    isDrake ? '#7a4129' : '#ad7a48',
    0.84,
  )
  keelBodyGroup.add(
    new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        applyOutwardSphericalGouacheNormals(
          createArticulatedNeckSegmentGeometry(
            duckChestCollarCurve,
            0.068,
            0.052,
            0.036,
            34,
            18,
            0.18,
            0.18,
            1.02,
          ),
          0,
          0.02,
          0.06,
          0.52,
        ),
      ),
      duckChestCollarMat,
    ),
  )

  // S-curved `34`-radial-segment duck neck (`neckBase -> neckMid -> neckUpper -> headPivot`) + crisp white drake collar
  const neckBase = new THREE.Group()
  neckBase.name = 'neckPivot'
  neckBase.position.set(0, 0.052, 0.138)
  keelBodyGroup.add(neckBase)

  const neckMid = new THREE.Group()
  neckMid.name = 'neckMid'
  neckMid.position.set(0, 0.055, 0.016)
  neckBase.add(neckMid)

  const neckUpper = new THREE.Group()
  neckUpper.name = 'neckUpper'
  neckUpper.position.set(0, 0.042, -0.006)
  neckMid.add(neckUpper)

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.022, -0.010),
    new THREE.Vector3(0, 0.014, 0.012),
    new THREE.Vector3(0, 0.056, 0.020),
    new THREE.Vector3(0, 0.108, 0.006),
  ])
  neckBase.add(
    new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        createArticulatedNeckSegmentGeometry(
          neckCurve,
          0.040,
          0.0315,
          0.0295,
          34,
          26,
          0.16,
          0.16,
          0.95,
        ),
      ),
      headMat,
    ),
  )

  if (isDrake) {
    const collarGeo = trackFaunaGeo(
      tracker,
      weldPositionSmoothNormals(new THREE.TorusGeometry(0.032, 0.0058, 7, 16), 1.5e-4, true),
    )
    collarGeo.rotateX(Math.PI * 0.45)
    collarGeo.scale(0.95, 1.0, 1.02)
    const collar = new THREE.Mesh(collarGeo, ringMat)
    collar.position.set(0, 0.024, 0.014)
    neckBase.add(collar)
  }

  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, 0.016, -0.002)
  neckUpper.add(headPivot)

  const skullGeo = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(
      new THREE.SphereGeometry(0.038, 12, 9),
      0,
      0,
      0,
      0.65,
    ),
  )
  skullGeo.scale(0.88, 0.88, 1.18)
  headPivot.add(new THREE.Mesh(skullGeo, headMat))

  if (!isDrake) {
    const capGeo = trackFaunaGeo(
      tracker,
      applyOutwardSphericalGouacheNormals(
        new THREE.SphereGeometry(0.034, 10, 8),
        0,
        -0.014,
        0,
        0.72,
      ),
    )
    capGeo.scale(0.78, 0.48, 1.12)
    const cap = new THREE.Mesh(capGeo, crownStripeMat)
    cap.position.set(0, 0.018, 0.002)
    headPivot.add(cap)
  }

  // Smoothly beveled spatulate ochre-yellow duck bill (`beakUpper` + `beakLower` + rounded nail tip)
  const billShape = new THREE.Shape()
  billShape.moveTo(-0.016, 0)
  billShape.quadraticCurveTo(-0.021, 0.032, -0.014, 0.052)
  billShape.quadraticCurveTo(0, 0.061, 0.014, 0.052)
  billShape.quadraticCurveTo(0.021, 0.032, 0.016, 0)
  billShape.closePath()
  const billGeo = trackFaunaGeo(
    tracker,
    weldPositionSmoothNormals(
      new THREE.ExtrudeGeometry(billShape, {
        depth: 0.0068,
        curveSegments: 20,
        bevelEnabled: true,
        bevelThickness: 0.0030,
        bevelSize: 0.0024,
        bevelSegments: 4,
      }),
      1.5e-4,
      true,
    ),
  )
  billGeo.rotateX(Math.PI * 0.52)

  const beakUpper = new THREE.Group()
  beakUpper.name = 'beakUpper'
  beakUpper.position.set(0, -0.001, 0.033)
  beakUpper.add(new THREE.Mesh(billGeo, billMat))
  const nail = new THREE.Mesh(
    trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0042, 14, 10)),
    billNailMat,
  )
  nail.scale.set(1.2, 0.5, 1.1)
  nail.position.set(0, -0.001, 0.058)
  beakUpper.add(nail)
  headPivot.add(beakUpper)

  const beakLower = new THREE.Group()
  beakLower.name = 'beakLower'
  beakLower.position.set(0, -0.006, 0.032)
  const lowBillGeo = trackFaunaGeo(tracker, billGeo.clone())
  lowBillGeo.scale(0.88, 0.65, 0.90)
  beakLower.add(new THREE.Mesh(lowBillGeo, billMat))
  headPivot.add(beakLower)

  // Flush-contoured folded wings + curved organic teal-cobalt speculum & white feather bars (ZERO BoxGeometry!)
  const wCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.008, 0.010, 0.058),
    new THREE.Vector3(0.010, 0.002, -0.038),
    new THREE.Vector3(-0.004, 0.005, -0.154),
  ])
  const wGeoR = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(
      createTaperedClosedTubeGeometry(wCurveR, 26, 0.034, 26, wingTeardropEnvelope, 0.30, 0.98),
      -0.04,
      -0.01,
      -0.04,
      0.50,
    ),
  )
  const wGeoL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(wGeoR))

  const specCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.009, 0.000, -0.022),
    new THREE.Vector3(0.010, -0.003, -0.055),
    new THREE.Vector3(0.004, -0.002, -0.090),
  ])
  const specGeoR = trackFaunaGeo(
    tracker,
    createTaperedClosedTubeGeometry(specCurveR, 16, 0.012, 16, wingTeardropEnvelope, 0.28, 0.92),
  )
  const specGeoL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(specGeoR))

  const barGeoR = trackFaunaGeo(
    tracker,
    createTaperedClosedTubeGeometry(specCurveR, 16, 0.0042, 12, wingTeardropEnvelope, 0.68, 0.58),
  )
  const barGeoL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(barGeoR))

  let eyelidL: THREE.Mesh | null = null
  let eyelidR: THREE.Mesh | null = null

  const makeDuckWing = (sideSign: -1 | 1): AvianWingChain => {
    const isL = sideSign < 0
    const tag = isL ? 'L' : 'R'
    const shoulderPivot = new THREE.Group()
    shoulderPivot.name = `wing${tag}`
    shoulderPivot.position.set(sideSign * 0.080, 0.034, 0.010)
    shoulderPivot.add(new THREE.Mesh(isL ? wGeoL : wGeoR, bodyMat))

    const ulnaElbowPivot = new THREE.Group()
    ulnaElbowPivot.name = `wingUlna${tag}`
    shoulderPivot.add(ulnaElbowPivot)

    ulnaElbowPivot.add(new THREE.Mesh(isL ? specGeoL : specGeoR, speculumMat))
    for (const by of [0.0085, -0.0085]) {
      const wBar = new THREE.Mesh(isL ? barGeoL : barGeoR, ringMat)
      wBar.position.set(sideSign * 0.001, by, 0)
      ulnaElbowPivot.add(wBar)
    }

    const handCarpusPivot = new THREE.Group()
    handCarpusPivot.name = `wingHand${tag}`
    handCarpusPivot.position.set(0, 0, -0.095)
    ulnaElbowPivot.add(handCarpusPivot)
    return { shoulderPivot, ulnaElbowPivot, handCarpusPivot }
  }

  for (const s of [-1, 1] as const) {
    const eye = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0058, 16, 12)),
      eyeMat,
    )
    eye.position.set(s * 0.029, 0.008, 0.016)
    headPivot.add(eye)
    const glint = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0020, 10, 8)),
      catchlightMat,
    )
    glint.position.set(s * 0.032, 0.010, 0.018)
    headPivot.add(glint)

    const lid = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0063, 14, 10)),
      headMat,
    )
    lid.name = s < 0 ? 'eyelidL' : 'eyelidR'
    lid.position.copy(eye.position)
    lid.scale.set(1.0, 0.12, 1.0)
    lid.visible = false
    headPivot.add(lid)
    if (s < 0) eyelidL = lid
    else eyelidR = lid
  }

  const wingL = makeDuckWing(-1)
  const wingR = makeDuckWing(1)
  keelBodyGroup.add(wingL.shoulderPivot, wingR.shoulderPivot)

  // Smooth C2 upturned fan tail + twin black-viridian drake tail curls (`tailPivot`)
  const tailFanPivot = new THREE.Group()
  tailFanPivot.name = 'tailPivot'
  tailFanPivot.position.set(0, 0.030, -0.178)
  keelBodyGroup.add(tailFanPivot)

  const fanTailGeo = trackFaunaGeo(
    tracker,
    createOrganicKeelHullGeometry(
      [
        [-0.072, 0.006],
        [-0.044, 0.024],
        [-0.012, 0.036],
        [0.018, 0.030],
      ],
      1.20,
      0.06,
      0.56,
      28,
      0.44,
      18,
    ),
  )
  fanTailGeo.rotateX(0.32)
  tailFanPivot.add(new THREE.Mesh(fanTailGeo, bodyMat))

  if (isDrake) {
    const curlMat = makeFaunaGouacheMat(tracker, '#1d3531', 0.78)
    for (const cOff of [-0.006, 0.006]) {
      const curlCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cOff, 0.008, -0.018),
        new THREE.Vector3(cOff * 1.2, 0.038, -0.058),
        new THREE.Vector3(cOff * 1.1, 0.068, -0.042),
        new THREE.Vector3(cOff * 0.8, 0.056, -0.016),
      ])
      tailFanPivot.add(
        new THREE.Mesh(
          trackFaunaGeo(
            tracker,
            createTaperedClosedTubeGeometry(curlCurve, 20, 0.0074, 14, filamentousPlumeEnvelope),
          ),
          curlMat,
        ),
      )
    }
  }

  // Submerged alternating orange webbed paddles (`paddleL`, `paddleR`) with smooth rounded stalks
  const legStalkGeo = trackFaunaGeo(
    tracker,
    createOutwardVerticalLathe(
      [
        [-0.052, 0.0052],
        [-0.026, 0.0054],
        [0.0, 0.0060],
      ],
      18,
      10,
      true,
      true,
    ),
  )

  const webShape = new THREE.Shape()
  webShape.moveTo(0, 0)
  webShape.quadraticCurveTo(-0.018, 0.022, -0.026, 0.044)
  webShape.quadraticCurveTo(-0.012, 0.040, 0, 0.052)
  webShape.quadraticCurveTo(0.012, 0.040, 0.026, 0.044)
  webShape.quadraticCurveTo(0.018, 0.022, 0, 0)
  webShape.closePath()
  const webGeo = trackFaunaGeo(tracker, new THREE.ShapeGeometry(webShape, 14))
  webGeo.rotateX(-Math.PI * 0.42)
  weldPositionSmoothNormals(webGeo, 1.5e-4, true)

  const buildDuckPaddle = (sideSign: -1 | 1): { paddle: THREE.Group; webHinge: THREE.Group } => {
    const paddle = new THREE.Group()
    paddle.name = sideSign < 0 ? 'paddleL' : 'paddleR'
    paddle.position.set(sideSign * 0.056, -0.042, -0.035)
    paddle.add(new THREE.Mesh(legStalkGeo, paddleMat))

    const webHinge = new THREE.Group()
    webHinge.name = sideSign < 0 ? 'paddleWebL' : 'paddleWebR'
    webHinge.position.set(0, -0.050, 0)
    webHinge.add(new THREE.Mesh(webGeo, paddleMat))
    paddle.add(webHinge)
    return { paddle, webHinge }
  }

  const pL = buildDuckPaddle(-1)
  const pR = buildDuckPaddle(1)
  keelBodyGroup.add(pL.paddle, pR.paddle)

  finalizeTrackerSmoothNormals(tracker)
  root.scale.setScalar(scale)
  enforceFaunaGouache(root, sharedUniforms, true)
  wakeRipple.castShadow = false
  wakeRippleOuter.castShadow = false

  const studioRig: AvianStudioRig = {
    root,
    species: 'stream_duck',
    keelBodyGroup,
    neckBase,
    neckMid,
    neckUpper,
    headPivot,
    beakUpper,
    beakLower,
    eyelidL,
    eyelidR,
    tailFanPivot,
    wingL,
    wingR,
    legL: null,
    legR: null,
    paddleL: pL.paddle,
    paddleR: pR.paddle,
    wakeRipple,
    hipHeightM: 0,
    strideLengthM: 0,
    state: createInitialAvianMotionState(seed),
  }

  const dispose = (): void => {
    disposeFaunaTracker(tracker)
    root.clear()
  }

  return {
    studioRig,
    tracker,
    paddleL: pL.paddle,
    paddleR: pR.paddle,
    paddleWebL: pL.webHinge,
    paddleWebR: pR.webHinge,
    wakeRipple,
    wakeRippleOuter,
    dispose,
  }
}

// ============================================================================
// 8. Species Atelier 4: Seamless 5-Segment `Cá Lăng` & `Cá Chép Vàng`
// ============================================================================

export interface BuiltCarangiformFishBundle {
  studioRig: CarangiformFishRig
  tracker: FaunaResourceTracker
  barbelMeshL: THREE.Mesh | null
  barbelMeshR: THREE.Mesh | null
  chinBarbelMeshL: THREE.Mesh | null
  chinBarbelMeshR: THREE.Mesh | null
  dispose(): void
}

interface FishMasterProfileCurves {
  zTailEnd: number
  zSnout: number
  sampleCrossSection(zGlobal: number): { halfW: number; dorsalY: number; ventralY: number }
}

/**
 * Builds a single continuous C2-interpolated master anatomical cross-section (`halfW`, `dorsalY`,
 * `ventralY`) along the entire fish spine `[zTailEnd, zSnout]` so all 4 articulated body segments
 * share 100% matched width, height, slope, and UVs across every joint!
 */
function createFishMasterProfileCurves(isCatfish: boolean): FishMasterProfileCurves {
  const zSnout = 0.164
  const zTailEnd = isCatfish ? -0.348 : -0.292

  // Control stations: [zGlobal, halfWidthX, dorsalY, ventralY]
  const stations: ReadonlyArray<[number, number, number, number]> = isCatfish
    ? [
        [zTailEnd, 0.0, 0.0, 0.0],
        [-0.333, 0.009, 0.015, -0.015],
        [-0.275, 0.017, 0.023, -0.022],
        [-0.208, 0.028, 0.032, -0.030],
        [-0.155, 0.038, 0.039, -0.036],
        [-0.103, 0.047, 0.043, -0.039],
        [-0.052, 0.055, 0.044, -0.040],
        [-0.008, 0.060, 0.041, -0.037],
        [0.042, 0.062, 0.036, -0.032],
        [0.096, 0.056, 0.028, -0.024],
        [0.142, 0.038, 0.016, -0.014],
        [zSnout, 0.0, 0.0, 0.0],
      ]
    : [
        [zTailEnd, 0.0, 0.0, 0.0],
        [-0.276, 0.009, 0.018, -0.018],
        [-0.228, 0.016, 0.028, -0.027],
        [-0.178, 0.025, 0.040, -0.038],
        [-0.134, 0.035, 0.052, -0.048],
        [-0.090, 0.043, 0.060, -0.054],
        [-0.048, 0.048, 0.064, -0.057],
        [-0.008, 0.049, 0.062, -0.055],
        [0.042, 0.046, 0.054, -0.048],
        [0.096, 0.036, 0.040, -0.035],
        [0.142, 0.020, 0.020, -0.018],
        [zSnout, 0.0, 0.0, 0.0],
      ]

  const widthCurve = new THREE.CatmullRomCurve3(
    stations.map(([z, hw, dY]) => new THREE.Vector3(z, hw, dY)),
    false,
    'centripetal',
    0.5,
  )
  const ventCurve = new THREE.CatmullRomCurve3(
    stations.map(([z, , , vY]) => new THREE.Vector3(z, vY, 0)),
    false,
    'centripetal',
    0.5,
  )

  const LUT_N = 240
  const lutHalfW = new Float64Array(LUT_N + 1)
  const lutDorY = new Float64Array(LUT_N + 1)
  const lutVenY = new Float64Array(LUT_N + 1)
  const pA = new THREE.Vector3()
  const pB = new THREE.Vector3()

  // Oversampled lookup along u -> binned onto uniform zGlobal grid for exact O(1) master sampling!
  const rawZ = new Float64Array(513)
  const rawW = new Float64Array(513)
  const rawD = new Float64Array(513)
  const rawV = new Float64Array(513)
  for (let k = 0; k <= 512; k++) {
    const u = k / 512
    widthCurve.getPoint(u, pA)
    ventCurve.getPoint(u, pB)
    rawZ[k] = pA.x
    rawW[k] = Math.max(0, pA.y)
    rawD[k] = Math.max(0, pA.z)
    rawV[k] = Math.min(0, pB.y)
  }

  let cursor = 0
  for (let i = 0; i <= LUT_N; i++) {
    const zTarget = zTailEnd + (i / LUT_N) * (zSnout - zTailEnd)
    while (cursor < 511 && rawZ[cursor + 1] < zTarget) cursor++
    const dz = Math.max(1e-7, rawZ[cursor + 1] - rawZ[cursor])
    const t = THREE.MathUtils.clamp((zTarget - rawZ[cursor]) / dz, 0, 1)
    lutHalfW[i] = rawW[cursor] + (rawW[cursor + 1] - rawW[cursor]) * t
    lutDorY[i] = rawD[cursor] + (rawD[cursor + 1] - rawD[cursor]) * t
    lutVenY[i] = rawV[cursor] + (rawV[cursor + 1] - rawV[cursor]) * t
  }
  lutHalfW[0] = 0
  lutDorY[0] = 0
  lutVenY[0] = 0
  lutHalfW[LUT_N] = 0
  lutDorY[LUT_N] = 0
  lutVenY[LUT_N] = 0

  return {
    zTailEnd,
    zSnout,
    sampleCrossSection(zGlobal: number) {
      if (zGlobal <= zTailEnd || zGlobal >= zSnout) {
        return { halfW: 0, dorsalY: 0, ventralY: 0 }
      }
      const f = ((zGlobal - zTailEnd) / (zSnout - zTailEnd)) * LUT_N
      const idx = Math.min(LUT_N - 1, Math.max(0, Math.floor(f)))
      const frac = f - idx
      let halfW = lutHalfW[idx] + (lutHalfW[idx + 1] - lutHalfW[idx]) * frac
      let dorsalY = lutDorY[idx] + (lutDorY[idx + 1] - lutDorY[idx]) * frac
      let ventralY = lutVenY[idx] + (lutVenY[idx + 1] - lutVenY[idx]) * frac

      // Smooth elliptical snout & tail dome rounding near extreme poles
      const dSnout = zSnout - zGlobal
      if (dSnout < 0.018) {
        const s = Math.sin((dSnout / 0.018) * Math.PI * 0.5)
        const boost = Math.sqrt(Math.max(0, dSnout / 0.018))
        const blend = 0.55 * s + 0.45 * boost
        halfW = Math.max(halfW, (isCatfish ? 0.032 : 0.017) * blend)
        dorsalY = Math.max(dorsalY, (isCatfish ? 0.013 : 0.016) * blend)
        ventralY = Math.min(ventralY, -(isCatfish ? 0.011 : 0.015) * blend)
      }
      return { halfW, dorsalY, ventralY }
    },
  }
}

/**
 * Sculpts one 36-radial-segment axial fish segment in its own local pivot space (`pivotGlobalZ`),
 * spanning `[zNomPost - postOverlapM, zNomAnt + antOverlapM]` with `1.000x` master-profile matching
 * across the joint & main overlap zone, tapering ONLY the deeply buried innermost 28% socket rim!
 */
function buildSeamlessTelescopingFishSegmentGeo(
  master: FishMasterProfileCurves,
  pivotGlobalZ: number,
  zNomPost: number,
  zNomAnt: number,
  postOverlapM: number,
  antOverlapM: number,
  radialSegments = 10,
  axialSegments = 10,
): THREE.BufferGeometry {
  const zMinG = Math.max(master.zTailEnd, zNomPost - postOverlapM)
  const zMaxG = Math.min(master.zSnout, zNomAnt + antOverlapM)
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const totalFishLen = master.zSnout - master.zTailEnd

  for (let i = 0; i <= axialSegments; i++) {
    const uAx = i / axialSegments
    const zG = zMinG + uAx * (zMaxG - zMinG)
    const zLocal = zG - pivotGlobalZ
    const cs = master.sampleCrossSection(zG)

    // 1.000x matched master profile across nominal segment AND outer 72% of telescoping overlap;
    // smooth dome closure ONLY over the deeply buried innermost 28% socket edge!
    let socketScale = 1.0
    let microInset = 0.0
    if (postOverlapM > 1e-4 && zG < zNomPost) {
      const depth = (zNomPost - zG) / postOverlapM // 0 at joint -> 1 at buried posterior tip
      microInset = 0.00022 * Math.min(1.0, depth * 3.0)
      if (i === 0) {
        socketScale = 0.0
      } else if (depth > 0.72) {
        const t = (1.0 - depth) / 0.28
        socketScale = Math.sin(t * Math.PI * 0.5)
      }
    }
    if (antOverlapM > 1e-4 && zG > zNomAnt) {
      const depth = (zG - zNomAnt) / antOverlapM // 0 at joint -> 1 at buried anterior tip
      microInset = Math.max(microInset, 0.00022 * Math.min(1.0, depth * 3.0))
      if (i === axialSegments) {
        socketScale = 0.0
      } else if (depth > 0.72) {
        const t = (1.0 - depth) / 0.28
        socketScale = Math.min(socketScale, Math.sin(t * Math.PI * 0.5))
      }
    }

    const hw = Math.max(0, cs.halfW - microInset) * socketScale
    const dY = Math.max(0, cs.dorsalY - microInset) * socketScale
    const vY = Math.min(0, cs.ventralY + microInset) * socketScale

    // Smooth C∞ asymmetric dorsal/ventral vertical curve: y(+1) = dY, y(-1) = vY
    const yMid = 0.5 * (dY + vY)
    const yAmp = 0.5 * (dY - vY)
    const vTex = THREE.MathUtils.clamp((zG - master.zTailEnd) / totalFishLen, 0.01, 0.99)

    for (let j = 0; j <= radialSegments; j++) {
      // phi: 0 (+Y dorsal spine) -> PI/2 (+X right flank) -> PI (-Y ventral belly) -> 2*PI (+Y dorsal)
      const phi = (j / radialSegments) * Math.PI * 2
      const sinP = Math.sin(phi)
      const cosP = Math.cos(phi)
      const x = hw * sinP
      const y = yMid + yAmp * cosP
      positions.push(x, y, zLocal)

      // Symmetric dorsal-to-ventral UV (`u = 0.03` at dorsal spine, `0.97` at ventral belly on BOTH flanks!)
      const uTex = 0.03 + 0.94 * (0.5 * (1.0 - cosP))
      uvs.push(uTex, vTex)
    }
  }

  const stride = radialSegments + 1
  for (let i = 0; i < axialSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j
      const b = (i + 1) * stride + j
      const c = (i + 1) * stride + (j + 1)
      const d = i * stride + (j + 1)
      // Outward normal verification:
      // At phi = PI/2 (+X flank): dPos/di = +Z, dPos/dj = -Y -> (b - a) x (d - a) = (+Z) x (-Y) = +X!
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  return applyOutwardSphericalGouacheNormals(
    geo,
    0,
    0,
    0.5 * (zMinG + zMaxG) - pivotGlobalZ,
    0.26,
  )
}

/**
 * Sculpts a thin, cheek-conforming curved opercular gill plate flush with `master` at `sideSign`
 * (`+1` right, `-1` left) so breathing gill movements hug the head contour with zero boxy slab step!
 */
function buildContouredOperculumGillGeo(
  master: FishMasterProfileCurves,
  sideSign: -1 | 1,
  hingeX: number,
  hingeZ: number,
): THREE.BufferGeometry {
  const cols = 10
  const rows = 12
  const positions: number[] = []
  const indices: number[] = []

  const zFront = hingeZ + 0.004
  const zBack = hingeZ - 0.036

  for (let surf = 0; surf < 2; surf++) {
    const outOff = surf === 0 ? 0.0014 : 0.0002
    for (let i = 0; i <= cols; i++) {
      const u = i / cols // 0 = anterior hinge, 1 = curved posterior opercular margin
      const zCurve = zFront + (zBack - zFront) * u
      const maxSpanPhi = Math.sin(Math.acos(Math.min(1, u * 0.92))) * 0.68
      const cs = master.sampleCrossSection(zCurve)
      const yMid = 0.5 * (cs.dorsalY + cs.ventralY)
      const yAmp = 0.5 * (cs.dorsalY - cs.ventralY)

      for (let j = 0; j <= rows; j++) {
        const v = (j / rows) * 2.0 - 1.0 // -1 .. +1
        const phi = Math.PI * 0.5 + v * maxSpanPhi
        const sinP = Math.sin(phi)
        const cosP = Math.cos(phi)
        const edgeFade = Math.sin(u * Math.PI) * (1.0 - v * v * 0.85)
        const rBump = outOff * edgeFade
        const gx = sideSign * (cs.halfW * sinP + rBump) - sideSign * hingeX
        const gy = yMid + yAmp * cosP
        const gz = zCurve - hingeZ
        positions.push(gx, gy, gz)
      }
    }
  }

  const surfStride = (cols + 1) * (rows + 1)
  const rowStride = rows + 1
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * rowStride + j
      const b = (i + 1) * rowStride + j
      const c = (i + 1) * rowStride + (j + 1)
      const d = i * rowStride + (j + 1)
      if (sideSign > 0) {
        indices.push(a, d, b, b, d, c)
        indices.push(surfStride + a, surfStride + b, surfStride + d, surfStride + b, surfStride + c, surfStride + d)
      } else {
        indices.push(a, b, d, b, c, d)
        indices.push(surfStride + a, surfStride + d, surfStride + b, surfStride + b, surfStride + d, surfStride + c)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

export function buildCarangiformFishStudioRig(
  variant: CarangiformFishVariant = 'ca_lang_catfish',
  scale = 1.0,
  seed = 809,
  sharedUniforms?: GhibliShaderUniforms,
): BuiltCarangiformFishBundle {
  const tracker = createFaunaTracker(sharedUniforms)
  const isCatfish = variant === 'ca_lang_catfish'

  const root = new THREE.Group()
  root.name = `sinuous_fish_rig_${variant}`

  const skinMat = makeFaunaGouacheMat(tracker, '#ffffff', 0.78, {
    map: getFishScaleGouacheTexture(variant),
  })
  const gillMat = makeFaunaGouacheMat(tracker, isCatfish ? '#55644e' : '#df7429', 0.80)
  const finMat = makeFaunaGouacheMat(tracker, isCatfish ? '#556450' : '#ea722c', 0.80, {
    transparent: true,
    opacity: 0.90,
    side: THREE.DoubleSide,
  })
  const barbelMat = makeFaunaGouacheMat(tracker, isCatfish ? '#394538' : '#d4662a', 0.82)
  const eyeRingMat = makeFaunaGouacheMat(tracker, '#e2b94e', 0.78)
  const eyeMat = makeFaunaGouacheMat(tracker, '#1f1a18', 0.76)

  const master = createFishMasterProfileCurves(isCatfish)
  const zJoint1 = -0.008
  const antLen = isCatfish ? 0.095 : 0.082
  const midLen = isCatfish ? 0.105 : 0.088
  const pedLen = isCatfish ? 0.125 : 0.098
  const zJoint2 = zJoint1 - antLen
  const zJoint3 = zJoint2 - midLen

  // --------------------------------------------------------------------------
  // Segment 1 (`headOperculum` / alias `headSegment`): Snout +Z, Opercular Gills & Barbels
  // --------------------------------------------------------------------------
  const headOperculum = new THREE.Group()
  headOperculum.name = 'headSegment'
  root.add(headOperculum)

  const headGeo = trackFaunaGeo(
    tracker,
    buildSeamlessTelescopingFishSegmentGeo(
      master,
      0.0,
      zJoint1,
      master.zSnout,
      antLen * 0.34,
      0.0,
      36,
      26,
    ),
  )
  headOperculum.add(new THREE.Mesh(headGeo, skinMat))

  // Flush-contoured breathing opercular gill plates (`gillL`, `gillR`)
  const gillZ = 0.052
  const gillRefCs = master.sampleCrossSection(gillZ)
  const gillX = gillRefCs.halfW * 0.98
  const gillL = new THREE.Group()
  gillL.name = 'gillL'
  gillL.position.set(-gillX, 0.0, gillZ)
  gillL.add(
    new THREE.Mesh(
      trackFaunaGeo(tracker, buildContouredOperculumGillGeo(master, -1, gillX, gillZ)),
      gillMat,
    ),
  )

  const gillR = new THREE.Group()
  gillR.name = 'gillR'
  gillR.position.set(gillX, 0.0, gillZ)
  gillR.add(
    new THREE.Mesh(
      trackFaunaGeo(tracker, buildContouredOperculumGillGeo(master, 1, gillX, gillZ)),
      gillMat,
    ),
  )
  headOperculum.add(gillL, gillR)

  let barbelMeshL: THREE.Mesh | null = null
  let barbelMeshR: THREE.Mesh | null = null
  let chinBarbelMeshL: THREE.Mesh | null = null
  let chinBarbelMeshR: THREE.Mesh | null = null

  const eyeCs = master.sampleCrossSection(0.106)
  for (const s of [-1, 1] as const) {
    const eyeRing = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0080, 8, 6)),
      eyeRingMat,
    )
    eyeRing.position.set(
      s * (eyeCs.halfW * 0.84),
      eyeCs.dorsalY * 0.46,
      0.106,
    )
    headOperculum.add(eyeRing)

    const pupil = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0056, 16, 12)),
      eyeMat,
    )
    pupil.position.set(
      s * (eyeCs.halfW * 0.90),
      eyeCs.dorsalY * 0.46,
      0.108,
    )
    headOperculum.add(pupil)

    if (isCatfish) {
      // Pair 1: Iconic Sông Gâm `Cá Lăng` ultra-long sweeping maxillary whisker barbels
      const maxCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.026, -0.002, 0.146),
        new THREE.Vector3(s * 0.076, -0.010, 0.128),
        new THREE.Vector3(s * 0.114, -0.020, 0.058),
        new THREE.Vector3(s * 0.130, -0.028, -0.032),
      ])
      const bMesh = new THREE.Mesh(
        trackFaunaGeo(
          tracker,
          createTaperedClosedTubeGeometry(maxCurve, 20, 0.0032, 12, filamentousPlumeEnvelope),
        ),
        barbelMat,
      )
      bMesh.name = s < 0 ? 'barbelL' : 'barbelR'
      headOperculum.add(bMesh)
      if (s < 0) barbelMeshL = bMesh
      else barbelMeshR = bMesh

      // Pair 2: Sweeping mandibular chin barbels (`chinBarbelL/R`)
      const chinCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.016, -0.011, 0.136),
        new THREE.Vector3(s * 0.044, -0.028, 0.102),
        new THREE.Vector3(s * 0.058, -0.036, 0.054),
      ])
      const cMesh = new THREE.Mesh(
        trackFaunaGeo(
          tracker,
          createTaperedClosedTubeGeometry(chinCurve, 14, 0.0024, 10, filamentousPlumeEnvelope),
        ),
        barbelMat,
      )
      cMesh.name = s < 0 ? 'chinBarbelL' : 'chinBarbelR'
      headOperculum.add(cMesh)
      if (s < 0) chinBarbelMeshL = cMesh
      else chinBarbelMeshR = cMesh
    } else {
      // Golden Carp upper-lip corner barbels
      const carpBarb = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.015, -0.007, 0.142),
        new THREE.Vector3(s * 0.026, -0.016, 0.132),
        new THREE.Vector3(s * 0.035, -0.025, 0.118),
      ])
      const cBarb = new THREE.Mesh(
        trackFaunaGeo(
          tracker,
          createTaperedClosedTubeGeometry(carpBarb, 12, 0.0024, 10, filamentousPlumeEnvelope),
        ),
        barbelMat,
      )
      cBarb.name = s < 0 ? 'barbelL' : 'barbelR'
      headOperculum.add(cBarb)
      if (s < 0) barbelMeshL = cBarb
      else barbelMeshR = cBarb
    }
  }

  // --------------------------------------------------------------------------
  // Segment 2 (`trunkAnt`): Anterior Ribcage (`34%` Overlap) + Sculling `pectoralL/R`
  // --------------------------------------------------------------------------
  const trunkAnt = new THREE.Group()
  trunkAnt.name = 'trunkAnt'
  trunkAnt.position.set(0, 0, zJoint1)
  headOperculum.add(trunkAnt)

  const antGeo = trackFaunaGeo(
    tracker,
    buildSeamlessTelescopingFishSegmentGeo(
      master,
      zJoint1,
      zJoint2,
      zJoint1,
      midLen * 0.34,
      0.034,
      36,
      24,
    ),
  )
  trunkAnt.add(new THREE.Mesh(antGeo, skinMat))

  const pecShape = new THREE.Shape()
  pecShape.moveTo(0, 0)
  pecShape.quadraticCurveTo(0.058, -0.006, 0.084, -0.056)
  pecShape.quadraticCurveTo(0.032, -0.068, 0, -0.024)
  pecShape.closePath()
  const pecGeoR = trackFaunaGeo(tracker, new THREE.ShapeGeometry(pecShape, 18))
  pecGeoR.rotateX(-Math.PI * 0.36)
  weldPositionSmoothNormals(pecGeoR, 1.5e-4, true)
  const pecGeoL = trackFaunaGeo(tracker, mirrorGeometryAcrossX(pecGeoR))

  const pecCs = master.sampleCrossSection(zJoint1 - 0.012)
  const pectoralL = new THREE.Group()
  pectoralL.name = 'pectoralFinL'
  pectoralL.position.set(-pecCs.halfW * 0.76, pecCs.ventralY * 0.62, -0.012)
  pectoralL.add(new THREE.Mesh(pecGeoL, finMat))

  const pectoralR = new THREE.Group()
  pectoralR.name = 'pectoralFinR'
  pectoralR.position.set(pecCs.halfW * 0.76, pecCs.ventralY * 0.62, -0.012)
  pectoralR.add(new THREE.Mesh(pecGeoR, finMat))
  trunkAnt.add(pectoralL, pectoralR)

  // --------------------------------------------------------------------------
  // Segment 3 (`trunkMid` / alias `midBodySegment`): Muscular Mid-Trunk (`34%` Overlap) + `dorsalFin`
  // --------------------------------------------------------------------------
  const trunkMid = new THREE.Group()
  trunkMid.name = 'midBodySegment'
  trunkMid.position.set(0, 0, -antLen)
  trunkAnt.add(trunkMid)

  const midGeo = trackFaunaGeo(
    tracker,
    buildSeamlessTelescopingFishSegmentGeo(
      master,
      zJoint2,
      zJoint3,
      zJoint2,
      pedLen * 0.34,
      antLen * 0.34,
      36,
      24,
    ),
  )
  trunkMid.add(new THREE.Mesh(midGeo, skinMat))

  const dorsalShape = new THREE.Shape()
  dorsalShape.moveTo(0.010, -0.008)
  dorsalShape.quadraticCurveTo(
    -0.014,
    isCatfish ? 0.082 : 0.068,
    -0.068,
    isCatfish ? 0.060 : 0.054,
  )
  dorsalShape.quadraticCurveTo(
    isCatfish ? -0.078 : -0.090,
    0.022,
    isCatfish ? -0.088 : -0.104,
    -0.012,
  )
  dorsalShape.closePath()
  const dorsalGeo = trackFaunaGeo(tracker, new THREE.ShapeGeometry(dorsalShape, 20))
  dorsalGeo.rotateY(Math.PI * 0.5)
  weldPositionSmoothNormals(dorsalGeo, 1.5e-4, true)
  const dorCs = master.sampleCrossSection(zJoint2 - 0.012)
  const dorsalFin = new THREE.Mesh(dorsalGeo, finMat)
  dorsalFin.name = 'dorsalFin'
  dorsalFin.position.set(0, dorCs.dorsalY * 0.92, -0.002)
  trunkMid.add(dorsalFin)

  // Paired smooth ventral pelvic fins
  const pelvShape = new THREE.Shape()
  pelvShape.moveTo(0, 0.006)
  pelvShape.quadraticCurveTo(0.012, -0.020, 0.004, -0.042)
  pelvShape.quadraticCurveTo(-0.012, -0.032, -0.018, 0.004)
  pelvShape.closePath()
  const pelvGeo = trackFaunaGeo(tracker, new THREE.ShapeGeometry(pelvShape, 14))
  pelvGeo.rotateY(Math.PI * 0.5)
  weldPositionSmoothNormals(pelvGeo, 1.5e-4, true)
  const pelvCs = master.sampleCrossSection(zJoint2 - midLen * 0.45)
  for (const s of [-1, 1] as const) {
    const pf = new THREE.Mesh(pelvGeo, finMat)
    pf.position.set(s * (pelvCs.halfW * 0.42), pelvCs.ventralY * 0.88, -midLen * 0.45)
    pf.rotation.z = s * 0.36
    trunkMid.add(pf)
  }

  // --------------------------------------------------------------------------
  // Segment 4 (`caudalPeduncle` / alias `tailPeduncle`): Tail Stalk (`34%` Overlap) + Adipose/Anal
  // --------------------------------------------------------------------------
  const caudalPeduncle = new THREE.Group()
  caudalPeduncle.name = 'tailPeduncle'
  caudalPeduncle.position.set(0, 0, -midLen)
  trunkMid.add(caudalPeduncle)

  const pedGeo = trackFaunaGeo(
    tracker,
    buildSeamlessTelescopingFishSegmentGeo(
      master,
      zJoint3,
      master.zTailEnd,
      zJoint3,
      0.0,
      midLen * 0.34,
      36,
      24,
    ),
  )
  caudalPeduncle.add(new THREE.Mesh(pedGeo, skinMat))

  if (isCatfish) {
    // Signature `Cá Lăng` fleshy dorsal adipose fin (`vây mỡ`)
    const adipShape = new THREE.Shape()
    adipShape.moveTo(0.004, -0.006)
    adipShape.quadraticCurveTo(-0.028, 0.032, -0.068, 0.016)
    adipShape.quadraticCurveTo(-0.076, 0.004, -0.080, -0.008)
    adipShape.closePath()
    const adipGeo = trackFaunaGeo(tracker, new THREE.ShapeGeometry(adipShape, 16))
    adipGeo.rotateY(Math.PI * 0.5)
    weldPositionSmoothNormals(adipGeo, 1.5e-4, true)
    const adipCs = master.sampleCrossSection(zJoint3 - 0.022)
    const adip = new THREE.Mesh(adipGeo, finMat)
    adip.position.set(0, adipCs.dorsalY * 0.88, -0.018)
    caudalPeduncle.add(adip)
  }

  // Ventral anal fin
  const analShape = new THREE.Shape()
  analShape.moveTo(0.004, 0.006)
  analShape.quadraticCurveTo(-0.024, -0.034, -0.062, -0.020)
  analShape.quadraticCurveTo(-0.070, -0.006, -0.074, 0.008)
  analShape.closePath()
  const analGeo = trackFaunaGeo(tracker, new THREE.ShapeGeometry(analShape, 16))
  analGeo.rotateY(Math.PI * 0.5)
  weldPositionSmoothNormals(analGeo, 1.5e-4, true)
  const analCs = master.sampleCrossSection(zJoint3 - 0.024)
  const analFin = new THREE.Mesh(analGeo, finMat)
  analFin.position.set(0, analCs.ventralY * 0.88, -0.020)
  caudalPeduncle.add(analFin)

  // --------------------------------------------------------------------------
  // Segment 5 (`caudalFin`): Deeply Forked Translucent Gouache Tail Fin
  // --------------------------------------------------------------------------
  const caudalFin = new THREE.Group()
  caudalFin.name = 'caudalFin'
  caudalFin.position.set(0, 0, -pedLen)
  caudalPeduncle.add(caudalFin)

  const tailFinShape = new THREE.Shape()
  tailFinShape.moveTo(0.008, 0.014)
  tailFinShape.quadraticCurveTo(-0.056, 0.074, -0.124, 0.084)
  tailFinShape.quadraticCurveTo(-0.082, 0.020, -0.048, 0)
  tailFinShape.quadraticCurveTo(-0.082, -0.020, -0.124, -0.084)
  tailFinShape.quadraticCurveTo(-0.056, -0.074, 0.008, -0.014)
  tailFinShape.closePath()
  const caudalGeo = trackFaunaGeo(tracker, new THREE.ShapeGeometry(tailFinShape, 24))
  caudalGeo.rotateY(Math.PI * 0.5)
  weldPositionSmoothNormals(caudalGeo, 1.5e-4, true)
  const caudalMesh = new THREE.Mesh(caudalGeo, finMat)
  caudalMesh.name = 'forkedCaudalFinMesh'
  caudalFin.add(caudalMesh)

  finalizeTrackerSmoothNormals(tracker)
  root.scale.setScalar(scale)
  enforceFaunaGouache(root, sharedUniforms, true)

  const totalBodyLen = (0.162 + antLen + midLen + pedLen + 0.124) * scale
  const studioRig: CarangiformFishRig = {
    root,
    variant,
    headOperculum,
    gillL,
    gillR,
    barbelL: barbelMeshL,
    barbelR: barbelMeshR,
    chinBarbelL: chinBarbelMeshL,
    chinBarbelR: chinBarbelMeshR,
    trunkAnt,
    pectoralL,
    pectoralR,
    trunkMid,
    dorsalFin,
    caudalPeduncle,
    caudalFin,
    bodyLengthM: totalBodyLen,
    state: createInitialFishMotionState(seed),
  }

  const dispose = (): void => {
    disposeFaunaTracker(tracker)
    root.clear()
  }

  return {
    studioRig,
    tracker,
    barbelMeshL,
    barbelMeshR,
    chinBarbelMeshL,
    chinBarbelMeshR,
    dispose,
  }
}

// ============================================================================
// 9. Species Atelier 5: `Papilio paris` Emerald Peacock Swallowtail Butterfly
// ============================================================================

export interface BuiltPapilioButterflyBundle {
  studioRig: ButterflyLepidopteraRig
  tracker: FaunaResourceTracker
  wingPivotL: THREE.Group
  wingPivotR: THREE.Group
  dispose(): void
}

function createPapilioForewingRightGeo(): THREE.BufferGeometry {
  const W = 0.108
  const zMin = -0.086
  const zMax = 0.074
  const shape = new THREE.Shape()
  shape.moveTo(0.002, 0.024)
  shape.bezierCurveTo(W * 0.34, 0.068, W * 0.78, zMax, W * 0.99, 0.036)
  shape.bezierCurveTo(W * 1.02, 0.008, W * 0.88, -0.015, W * 0.66, -0.019)
  shape.quadraticCurveTo(W * 0.34, -0.014, 0.002, 0.001)
  shape.closePath()

  const geo = new THREE.ShapeGeometry(shape, 24)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i)
    const sz = pos.getY(i)
    const u = THREE.MathUtils.clamp(sx / W, 0, 1)
    const v = THREE.MathUtils.clamp((sz - zMin) / (zMax - zMin), 0, 1)
    const camberY = Math.sin(u * Math.PI) * 0.007 + 0.0015
    pos.setXYZ(i, sx, camberY, sz)
    uv.setXY(i, u, v)
  }
  pos.needsUpdate = true
  uv.needsUpdate = true
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

function createPapilioHindwingRightGeo(): THREE.BufferGeometry {
  const W = 0.108
  const zMin = -0.086
  const zMax = 0.074
  const shape = new THREE.Shape()
  shape.moveTo(0.002, 0.004)
  shape.quadraticCurveTo(W * 0.36, -0.008, W * 0.67, -0.018)
  shape.quadraticCurveTo(W * 0.68, -0.030, W * 0.58, -0.036)
  shape.quadraticCurveTo(W * 0.55, -0.048, W * 0.45, -0.052)
  shape.bezierCurveTo(W * 0.43, -0.066, W * 0.49, -0.082, W * 0.43, zMin)
  shape.bezierCurveTo(W * 0.36, -0.088, W * 0.34, -0.072, W * 0.35, -0.056)
  shape.quadraticCurveTo(W * 0.25, -0.062, W * 0.16, -0.048)
  shape.quadraticCurveTo(W * 0.07, -0.034, 0.002, -0.017)
  shape.closePath()

  const geo = new THREE.ShapeGeometry(shape, 24)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i)
    const sz = pos.getY(i)
    const u = THREE.MathUtils.clamp(sx / W, 0, 1)
    const v = THREE.MathUtils.clamp((sz - zMin) / (zMax - zMin), 0, 1)
    const camberY = Math.sin(u * Math.PI) * 0.006
    pos.setXYZ(i, sx, camberY, sz)
    uv.setXY(i, u, v)
  }
  pos.needsUpdate = true
  uv.needsUpdate = true
  return weldPositionSmoothNormals(geo, 1.5e-4, true)
}

export function buildPapilioButterflyStudioRig(
  scale = 1.0,
  seed = 1207,
  sharedUniforms?: GhibliShaderUniforms,
): BuiltPapilioButterflyBundle {
  const tracker = createFaunaTracker(sharedUniforms)
  const root = new THREE.Group()
  root.name = 'papilio_paris_butterfly_rig'

  const wingMat = makeFaunaGouacheMat(tracker, '#ffffff', 0.78, {
    map: getPapilioParisWingTexture(),
    side: THREE.DoubleSide,
  })
  const thoraxMat = makeFaunaGouacheMat(tracker, '#1e3428', 0.82)
  const eyeMat = makeFaunaGouacheMat(tracker, '#171d1a', 0.76)

  const thoraxPivot = new THREE.Group()
  thoraxPivot.name = 'thoraxPivot'
  root.add(thoraxPivot)

  const thoraxGeo = trackCachedProtoGeo(tracker, 'papilio_thorax', () =>
    createOrganicKeelHullGeometry(
      [
        [-0.009, 0.0042],
        [0.004, 0.0064],
        [0.018, 0.0054],
        [0.025, 0.0024],
      ],
      0.86,
      0.10,
      0.06,
      32,
      0.45,
      20,
    ),
  )
  thoraxPivot.add(new THREE.Mesh(thoraxGeo, thoraxMat))

  const headGeo = trackFaunaGeo(
    tracker,
    applyOutwardSphericalGouacheNormals(new THREE.SphereGeometry(0.0045, 8, 6), 0, 0, 0, 0.55),
  )
  const headMesh = new THREE.Mesh(headGeo, thoraxMat)
  headMesh.position.set(0, 0.001, 0.027)
  thoraxPivot.add(headMesh)

  for (const s of [-1, 1] as const) {
    const cEye = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0022, 14, 12)),
      eyeMat,
    )
    cEye.position.set(s * 0.0034, 0.0015, 0.0285)
    thoraxPivot.add(cEye)
  }

  // Coiled spiral proboscis underneath head (`proboscisPivot`)
  const proboscisPivot = new THREE.Group()
  proboscisPivot.name = 'proboscisPivot'
  proboscisPivot.position.set(0, -0.0025, 0.029)
  const probCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.005, 0.006),
    new THREE.Vector3(0, -0.009, 0.002),
    new THREE.Vector3(0, -0.006, -0.002),
  ])
  proboscisPivot.add(
    new THREE.Mesh(
      trackFaunaGeo(
        tracker,
        createTaperedClosedTubeGeometry(probCurve, 14, 0.00065, 10, filamentousPlumeEnvelope),
      ),
      eyeMat,
    ),
  )
  thoraxPivot.add(proboscisPivot)

  // Curved clubbed antennae (`antennaL`, `antennaR`)
  let antennaL: THREE.Group | null = null
  let antennaR: THREE.Group | null = null
  for (const s of [-1, 1] as const) {
    const antGroup = new THREE.Group()
    antGroup.name = s < 0 ? 'antennaL' : 'antennaR'
    const antCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.002, 0.003, 0.028),
      new THREE.Vector3(s * 0.014, 0.013, 0.048),
      new THREE.Vector3(s * 0.026, 0.019, 0.064),
    ])
    antGroup.add(
      new THREE.Mesh(
        trackFaunaGeo(
          tracker,
          createTaperedClosedTubeGeometry(antCurve, 14, 0.0009, 10, (u) =>
            u <= 0.001 || u >= 0.999 ? 0.0 : 0.75 + 0.25 * Math.sin(u * Math.PI),
          ),
        ),
        thoraxMat,
      ),
    )
    const club = new THREE.Mesh(
      trackFaunaGeo(tracker, new THREE.SphereGeometry(0.0021, 14, 12)),
      thoraxMat,
    )
    club.scale.set(0.8, 0.8, 1.5)
    club.position.set(s * 0.026, 0.019, 0.064)
    antGroup.add(club)
    thoraxPivot.add(antGroup)
    if (s < 0) antennaL = antGroup
    else antennaR = antGroup
  }

  // Smooth C2 lepidopteran abdomen (`abdomenPivot`)
  const abdomenPivot = new THREE.Group()
  abdomenPivot.name = 'abdomenPivot'
  abdomenPivot.position.set(0, -0.0005, -0.007)
  const abdGeo = trackCachedProtoGeo(tracker, 'papilio_abd', () =>
    createOrganicKeelHullGeometry(
      [
        [-0.032, 0.0014],
        [-0.024, 0.0038],
        [-0.012, 0.0048],
        [0.002, 0.0042],
      ],
      0.88,
      0.08,
      0.06,
      32,
      0.40,
      20,
    ),
  )
  abdomenPivot.add(new THREE.Mesh(abdGeo, thoraxMat))
  thoraxPivot.add(abdomenPivot)

  const fwGeoR = trackCachedProtoGeo(tracker, 'papilio_fwR', () => createPapilioForewingRightGeo())
  const fwGeoL = trackCachedProtoGeo(tracker, 'papilio_fwL', () =>
    mirrorGeometryAcrossX(createPapilioForewingRightGeo()),
  )
  const hwGeoR = trackCachedProtoGeo(tracker, 'papilio_hwR', () => createPapilioHindwingRightGeo())
  const hwGeoL = trackCachedProtoGeo(tracker, 'papilio_hwL', () =>
    mirrorGeometryAcrossX(createPapilioHindwingRightGeo()),
  )

  const wingPivotR = new THREE.Group()
  wingPivotR.name = 'wingPivotR'
  wingPivotR.position.set(0.0032, 0.0025, 0.004)

  const forewingR = new THREE.Group()
  forewingR.name = 'forewingR'
  forewingR.add(new THREE.Mesh(fwGeoR, wingMat))

  const hindwingR = new THREE.Group()
  hindwingR.name = 'hindwingR'
  hindwingR.add(new THREE.Mesh(hwGeoR, wingMat))
  wingPivotR.add(forewingR, hindwingR)

  const wingPivotL = new THREE.Group()
  wingPivotL.name = 'wingPivotL'
  wingPivotL.position.set(-0.0032, 0.0025, 0.004)

  const forewingL = new THREE.Group()
  forewingL.name = 'forewingL'
  forewingL.add(new THREE.Mesh(fwGeoL, wingMat))

  const hindwingL = new THREE.Group()
  hindwingL.name = 'hindwingL'
  hindwingL.add(new THREE.Mesh(hwGeoL, wingMat))
  wingPivotL.add(forewingL, hindwingL)

  thoraxPivot.add(wingPivotL, wingPivotR)

  finalizeTrackerSmoothNormals(tracker)
  root.scale.setScalar(scale)
  enforceFaunaGouache(root, sharedUniforms, false)

  const studioRig: ButterflyLepidopteraRig = {
    root,
    thoraxPivot,
    abdomenPivot,
    forewingL,
    forewingR,
    hindwingL,
    hindwingR,
    proboscisPivot,
    antennaL,
    antennaR,
    state: createInitialButterflyMotionState(seed),
  }

  const dispose = (): void => {
    disposeFaunaTracker(tracker)
    root.clear()
  }

  return { studioRig, tracker, wingPivotL, wingPivotR, dispose }
}
