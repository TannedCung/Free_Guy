import * as THREE from 'three'
import { hydrateAaaLandmarkGroup } from '../SharedGlbAssetRegistry'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'

// ---------------------------------------------------------------------------
// Step 2 Spec — 1:1 Code-Mapped ObjectSculptSpec (`Cầu Sông Gâm / Cầu Ba Đạo QL279`)
// ---------------------------------------------------------------------------

export const GAM_BRIDGE_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'gam_river_bridge',
  realWorldName: 'Cầu Sông Gâm / Cầu Ba Đạo QL279 (Thị trấn Na Hang, Tuyên Quang)',
  boundsM: [196, 26, 13.6],
  topologyClasses: {
    haunchedBoxGirder: 'sloped-prism',
    batteredRiverPiers: 'lofted-embankment',
    cantileverDeckAndBarriers: 'swept-channel',
    tubularGuardrails: 'instanced-repetition',
    curvedStreetlamps: 'curved-ribbon',
    abutmentsAndWingWalls: 'sloped-prism',
  },
  detailInventory: {
    haunchedBoxGirderGroup:
      '3-span variable-depth balanced-cantilever prestressed concrete box-girder (parabolic haunch soffit deep over piers, slender at midspan, inclined webs, segmental concrete joints)',
    riverPiersAndPileCapsGroup:
      'Twin rounded-nose semicircular-cutwater battered concrete river piers with bearing pads, waterline moss/silt weathering, beveled pile-cap footings, and deep riverbed piles (y = -10m)',
    roadwayDeckAndSidewalksGroup:
      'Cambered 2-lane weathered-asphalt QL279 carriageway with cream/amber lane markings, expansion joints, and raised cantilevered concrete pedestrian sidewalks',
    newJerseyBarriersGroup:
      'Sloped concrete New Jersey crash barriers with drainage scupper slots and under-deck rainwater drain spouts',
    steelTubularRailingsGroup:
      'Instanced galvanized steel stanchions, twin tubular handrails, and scenic teal-trimmed river balustrade panels along both sides',
    navigationClearanceSignsGroup:
      'Center-span river-channel navigation clearance diamond/square waterway markers mounted on upstream and downstream box-girder fascias',
    streetlampsGroup:
      'Paired tall tapered streetlamp poles with swept gooseneck arms and warm-amber nocturnal luminaires',
    abutmentWestGroup:
      'Left-bank (-X) reinforced-concrete and dressed-stone abutment with flared trapezoidal wing-walls, approach transition slab, W-beam guardrail, and riverside inspection steps',
    abutmentEastGroup:
      'Right-bank (+X) reinforced-concrete and dressed-stone abutment with flared trapezoidal wing-walls, approach transition slab, W-beam guardrail, and deep bank foundation skirt (y = -6m)',
  },
  unseenSidesNote:
    'Photos ref_01..ref_05 show the side elevation of the parabolic haunched box-girder, aerial view of the 3 spans and twin rounded-nose piers on pile caps, and roadway deck/barriers/streetlamps; upstream and downstream faces are bilaterally symmetric across the roadway centerline, while submerged riverbed bored piles (y = -10m) below the visible pile caps follow standard Vietnamese TCVN 11823 river bridge foundation design.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/gam_river_bridge/ref_01.jpg',
    'docs/na_hang_ghibli_refs/gam_river_bridge/ref_02.jpg',
    'docs/na_hang_ghibli_refs/gam_river_bridge/ref_03.jpg',
    'docs/na_hang_ghibli_refs/gam_river_bridge/ref_04.jpg',
    'docs/na_hang_ghibli_refs/gam_river_bridge/ref_05.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 32,
    elevationDeg: 14,
    distanceScale: 1.15,
  },
}

// ---------------------------------------------------------------------------
// Options Interface
// ---------------------------------------------------------------------------

export interface GamRiverBridgeOptions {
  /** Total 3-span main girder length between abutments in meters (default 168, matching Cầu Ba Đạo 169.2m) */
  spanLengthM?: number
  /** Total bridge deck width including cantilevered sidewalks in meters (default 11.0) */
  deckWidthM?: number
  /** Elevation of bridge roadway deck above nominal river waterline y = 0 in meters (default 13.5) */
  pierHeightM?: number
  /**
   * Vertical datum convention:
   * - `'waterline'` (default): y = 0 is river water surface; riverbed piles descend to y = -10m and deck is at y = +pierHeightM
   * - `'deck'`: shifts root contents so roadway deck abutment level sits at y = 0
   */
  originMode?: 'waterline' | 'deck'
  /** Length of straight stone-masonry approach transition slab beyond each abutment in meters (default 14.0) */
  approachLengthM?: number
  /** Initial emissive intensity for nocturnal streetlamps (default 0.22) */
  nightGlowIntensity?: number
}

// ---------------------------------------------------------------------------
// Procedural Gouache Canvas Textures & Material Helpers
// ---------------------------------------------------------------------------

const BRIDGE_TEX_CACHE = new Map<string, THREE.Texture>()

function hashBridge(ix: number, iy: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 91.3) * 43758.5453
  return n - Math.floor(n)
}

function makeFallbackTexture(
  width: number,
  height: number,
  pixelFn: (x: number, y: number) => [number, number, number, number],
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const buf = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const [r, g, b, a] = pixelFn(x, y)
      buf[idx] = r
      buf[idx + 1] = g
      buf[idx + 2] = b
      buf[idx + 3] = a
    }
  }
  const tex = new THREE.DataTexture(buf, width, height, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.needsUpdate = true
  return tex
}

function getBridgeTexture(
  key: string,
  width: number,
  height: number,
  drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  fallbackFn: (x: number, y: number) => [number, number, number, number],
  repeatX = 1,
  repeatY = 1,
): THREE.Texture {
  const fullKey = `${key}_${repeatX}_${repeatY}`
  const hit = BRIDGE_TEX_CACHE.get(fullKey)
  if (hit) return hit

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (ctx) {
      drawFn(ctx, width, height)
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.wrapS = THREE.RepeatWrapping
      tex.wrapT = THREE.RepeatWrapping
      tex.repeat.set(repeatX, repeatY)
      tex.needsUpdate = true
      BRIDGE_TEX_CACHE.set(fullKey, tex)
      return tex
    }
  }

  const fb = makeFallbackTexture(width, height, fallbackFn, repeatX, repeatY)
  BRIDGE_TEX_CACHE.set(fullKey, fb)
  return fb
}

function getBoxGirderConcreteTexture(repeatX = 12, repeatY = 2): THREE.Texture {
  const base = new THREE.Color(KAZUO_OGA_PALETTE.concreteSunlit)
  const br = Math.round(base.r * 255)
  const bg = Math.round(base.g * 255)
  const bb = Math.round(base.b * 255)

  return getBridgeTexture(
    'br_box_girder_concrete',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = KAZUO_OGA_PALETTE.concreteSunlit
      ctx.fillRect(0, 0, w, h)

      // Gouache warm buff-grey tonal brushwork
      for (let i = 0; i < 360; i++) {
        const px = hashBridge(i, 1, 11) * w
        const py = hashBridge(i, 2, 11) * h
        const rw = 12 + hashBridge(i, 3, 11) * 26
        const rh = 6 + hashBridge(i, 4, 11) * 14
        const d = (hashBridge(i, 5, 11) - 0.5) * 22
        ctx.fillStyle = `rgba(${Math.min(255, Math.max(0, br + d))},${Math.min(255, Math.max(0, bg + d))},${Math.min(255, Math.max(0, bb + d * 0.9))},0.22)`
        ctx.fillRect(px, py, rw, rh)
      }

      // Segmental balanced-cantilever vertical concrete joint seams (visible in ref_01.jpg!)
      ctx.strokeStyle = 'rgba(74, 78, 84, 0.28)'
      ctx.lineWidth = 2
      for (let x = 32; x < w; x += 64) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, h)
        ctx.stroke()
      }

      // Vertical rainwater drip streaks from deck overhang
      for (let x = 10; x < w; x += 22) {
        const len = 30 + hashBridge(x, 9, 17) * 75
        const grad = ctx.createLinearGradient(x, 0, x, len)
        grad.addColorStop(0, 'rgba(72, 80, 68, 0.2)')
        grad.addColorStop(1, 'rgba(72, 80, 68, 0)')
        ctx.fillStyle = grad
        ctx.fillRect(x, 0, 5, len)
      }
    },
    (x, y) => {
      const seam = x % 64 < 2 ? -18 : 0
      const n = Math.round((hashBridge(x, y, 11) - 0.5) * 14) + seam
      return [
        Math.min(255, Math.max(0, br + n)),
        Math.min(255, Math.max(0, bg + n)),
        Math.min(255, Math.max(0, bb + n)),
        255,
      ]
    },
    repeatX,
    repeatY,
  )
}

function getAsphaltCarriagewayTexture(repeatAlongSpan = 18): THREE.Texture {
  return getBridgeTexture(
    'br_asphalt_roadway',
    256,
    256,
    (ctx, w, h) => {
      // U runs along span X (wrapped), V runs across carriageway width Z (0..1, not wrapped)
      ctx.fillStyle = KAZUO_OGA_PALETTE.weatheredAsphalt
      ctx.fillRect(0, 0, w, h)

      // Subtle warm aggregate grain + tire wear tracks
      for (let i = 0; i < 900; i++) {
        const px = hashBridge(i, 1, 53) * w
        const py = hashBridge(i, 2, 53) * h
        const v = (hashBridge(i, 3, 53) - 0.5) * 26
        ctx.fillStyle = `rgba(${80 + v},${86 + v},${94 + v},0.25)`
        ctx.fillRect(px, py, 3, 2)
      }
      // Lighter worn wheel paths in both lanes
      ctx.fillStyle = 'rgba(130, 134, 140, 0.12)'
      ctx.fillRect(0, h * 0.2, w, h * 0.18)
      ctx.fillRect(0, h * 0.62, w, h * 0.18)

      // Outer continuous cream edge lines (ref_05.jpg!)
      ctx.fillStyle = KAZUO_OGA_PALETTE.creamMarking
      ctx.fillRect(0, h * 0.055, w, h * 0.028)
      ctx.fillRect(0, h * 0.917, w, h * 0.028)

      // Warm amber dashed centerline (ref_05.jpg!)
      ctx.fillStyle = '#e5be5c'
      ctx.fillRect(w * 0.12, h * 0.486, w * 0.56, h * 0.028)
    },
    (x, y) => {
      const vNorm = y / 256
      if ((vNorm > 0.055 && vNorm < 0.083) || (vNorm > 0.917 && vNorm < 0.945)) {
        return [230, 223, 208, 255]
      }
      if (vNorm > 0.486 && vNorm < 0.514 && x > 30 && x < 175) {
        return [229, 190, 92, 255]
      }
      const n = Math.round((hashBridge(x, y, 53) - 0.5) * 16)
      return [74 + n, 80 + n, 88 + n, 255]
    },
    repeatAlongSpan,
    1,
  )
}

function getDressedStoneAbutmentTexture(repeatX = 4, repeatY = 3): THREE.Texture {
  return getBridgeTexture(
    'br_dressed_stone',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#5c6166'
      ctx.fillRect(0, 0, w, h)
      const cols = [
        KAZUO_OGA_PALETTE.buffLimestone,
        KAZUO_OGA_PALETTE.riprapWarmGrey,
        KAZUO_OGA_PALETTE.sandstoneCobble,
        '#7e847b',
      ]
      const rows = 8
      const rh = h / rows
      for (let r = 0; r < rows; r++) {
        let x = (r % 2) * -16
        while (x < w) {
          const bw = 26 + hashBridge(r, x, 67) * 20
          ctx.fillStyle = cols[Math.floor(hashBridge(x, r, 71) * cols.length)]
          ctx.beginPath()
          ctx.roundRect(x + 2, r * rh + 2, bw - 4, rh - 4, 3)
          ctx.fill()
          x += bw
        }
      }
    },
    (x, y) => {
      const joint = y % 16 < 2 || (x + Math.floor(y / 16) * 11) % 26 < 2
      if (joint) return [88, 92, 96, 255]
      const n = Math.round((hashBridge(Math.floor(x / 5), Math.floor(y / 5), 67) - 0.5) * 24)
      return [156 + n, 148 + n, 132 + n, 255]
    },
    repeatX,
    repeatY,
  )
}

function makeBridgeGouacheMat(params: {
  color: string
  roughness?: number
  metalness?: number
  map?: THREE.Texture
}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: params.color,
    map: params.map ?? null,
    roughness: Math.max(0.74, params.roughness ?? 0.84),
    metalness: Math.min(0.08, params.metalness ?? 0.04),
  })
}

// ---------------------------------------------------------------------------
// Parametric Bridge Profile Functions (Longitudinal Camber & Parabolic Haunch)
// ---------------------------------------------------------------------------

/**
 * Gentle parabolic bridge roadway longitudinal arch camber y_deck(x):
 * equals pierHeightM at abutments (x = ±L/2) and rises smoothly by camberCrownM at midspan (x = 0).
 */
function evalDeckElevationY(
  x: number,
  halfSpanL: number,
  abutmentDeckY: number,
  camberCrownM: number,
): number {
  const norm = THREE.MathUtils.clamp(x / halfSpanL, -1, 1)
  return abutmentDeckY + camberCrownM * (1 - norm * norm)
}

/**
 * Balanced-cantilever variable-depth parabolic haunch depth d(x) below y_deck(x):
 * - Maximum depth dMax over twin river piers at x = ±pierX (with flat K0 pier table width)
 * - Graceful parabolic taper (u^1.85) down to slender dMin at center-span crown (x = 0) and abutments (x = ±L/2)!
 */
function evalGirderDepthM(
  x: number,
  halfSpanL: number,
  pierX: number,
  dMin: number,
  dMax: number,
): number {
  const ax = Math.abs(x)
  const pierTableHalfW = 1.9
  if (Math.abs(ax - pierX) <= pierTableHalfW) {
    return dMax
  }
  if (ax < pierX - pierTableHalfW) {
    const u = ax / Math.max(1e-3, pierX - pierTableHalfW)
    return dMin + (dMax - dMin) * Math.pow(u, 1.85)
  }
  const sideLen = Math.max(1e-3, halfSpanL - (pierX + pierTableHalfW))
  const u = Math.max(0, (halfSpanL - ax) / sideLen)
  return dMin + (dMax - dMin) * Math.pow(u, 1.85)
}

/**
 * Lofts a closed 2D profile ring sequence along X into a clean non-indexed faceted/smooth BufferGeometry
 * with solid end caps and world-proportioned UVs.
 */
function createLoftedProfileGeometry(
  stationsX: number[],
  ringAtStation: (x: number, idx: number) => Array<[number, number]>, // array of [y, z] in consistent CCW order
  uvScaleX = 0.06,
  uvScaleRing = 0.08,
): THREE.BufferGeometry {
  const rings = stationsX.map((x, idx) => ringAtStation(x, idx))
  const ringVerts = rings[0].length
  const positions: number[] = []
  const uvs: number[] = []

  const pushTri = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
  ) => {
    positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2])
    uvs.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1])
  }

  for (let s = 0; s < stationsX.length - 1; s++) {
    const x0 = stationsX[s]
    const x1 = stationsX[s + 1]
    const r0 = rings[s]
    const r1 = rings[s + 1]

    let arcDist = 0
    for (let k = 0; k < ringVerts; k++) {
      const kn = (k + 1) % ringVerts
      const segLen = Math.hypot(r0[kn][0] - r0[k][0], r0[kn][1] - r0[k][1])
      const v0 = arcDist * uvScaleRing
      const v1 = (arcDist + segLen) * uvScaleRing
      arcDist += segLen

      const a00: [number, number, number] = [x0, r0[k][0], r0[k][1]]
      const a01: [number, number, number] = [x0, r0[kn][0], r0[kn][1]]
      const a10: [number, number, number] = [x1, r1[k][0], r1[k][1]]
      const a11: [number, number, number] = [x1, r1[kn][0], r1[kn][1]]

      const u0 = x0 * uvScaleX
      const u1 = x1 * uvScaleX

      pushTri(a00, a10, a11, [u0, v0], [u1, v0], [u1, v1])
      pushTri(a00, a11, a01, [u0, v0], [u1, v1], [u0, v1])
    }
  }

  // End caps at start (x0) and end (xLast) via centroid fan
  for (const [endIdx, flip] of [
    [0, true],
    [stationsX.length - 1, false],
  ] as const) {
    const xe = stationsX[endIdx]
    const re = rings[endIdx]
    let cy = 0
    let cz = 0
    for (const [py, pz] of re) {
      cy += py
      cz += pz
    }
    cy /= ringVerts
    cz /= ringVerts
    const center: [number, number, number] = [xe, cy, cz]

    for (let k = 0; k < ringVerts; k++) {
      const kn = (k + 1) % ringVerts
      const pA: [number, number, number] = [xe, re[k][0], re[k][1]]
      const pB: [number, number, number] = [xe, re[kn][0], re[kn][1]]
      if (flip) {
        pushTri(center, pB, pA, [0.5, 0.5], [0, 1], [1, 0])
      } else {
        pushTri(center, pA, pB, [0.5, 0.5], [1, 0], [0, 1])
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds a rounded-nose (stadium / semicircular-cutwater) battered concrete river pier shaft
 * lofted vertically from yBottom to yTop (`lofted-embankment`).
 */
function createRoundedNosePierGeometry(
  yBottom: number,
  yTop: number,
  bottomThicknessX: number,
  bottomLengthZ: number,
  topThicknessX: number,
  topLengthZ: number,
  ringsCount = 8,
): THREE.BufferGeometry {
  const semiSegs = 8
  const makeStadiumRing = (halfW: number, halfL: number): Array<[number, number]> => {
    // Returns [x, z] perimeter points in CCW order around Y
    const straightHalfZ = Math.max(0.1, halfL - halfW)
    const pts: Array<[number, number]> = []
    // +Z semicircular cutwater nose (angle 0 .. PI)
    for (let i = 0; i <= semiSegs; i++) {
      const ang = (i / semiSegs) * Math.PI
      pts.push([Math.cos(ang) * halfW, straightHalfZ + Math.sin(ang) * halfW])
    }
    // -Z semicircular cutwater nose (angle PI .. 2*PI)
    for (let i = 0; i <= semiSegs; i++) {
      const ang = Math.PI + (i / semiSegs) * Math.PI
      pts.push([Math.cos(ang) * halfW, -straightHalfZ + Math.sin(ang) * halfW])
    }
    return pts
  }

  const ringCount = Math.max(2, ringsCount)
  const rings: Array<{ y: number; pts: Array<[number, number]> }> = []
  for (let r = 0; r <= ringCount; r++) {
    const t = r / ringCount
    // Flare slightly outward near pier capital top (t > 0.86) to support the box-girder K0 table
    const capFlare = t > 0.86 ? Math.pow((t - 0.86) / 0.14, 1.5) * 0.28 : 0
    const hw = THREE.MathUtils.lerp(bottomThicknessX * 0.5, topThicknessX * 0.5, t) + capFlare
    const hl = THREE.MathUtils.lerp(bottomLengthZ * 0.5, topLengthZ * 0.5, t) + capFlare * 1.15
    rings.push({
      y: THREE.MathUtils.lerp(yBottom, yTop, t),
      pts: makeStadiumRing(hw, hl),
    })
  }

  const nPts = rings[0].pts.length
  const positions: number[] = []
  const uvs: number[] = []

  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r]
    const r1 = rings[r + 1]
    for (let k = 0; k < nPts; k++) {
      const kn = (k + 1) % nPts
      const [x00, z00] = r0.pts[k]
      const [x01, z01] = r0.pts[kn]
      const [x10, z10] = r1.pts[k]
      const [x11, z11] = r1.pts[kn]

      // Outward normal around Y
      positions.push(
        x00, r0.y, z00,
        x01, r0.y, z01,
        x11, r1.y, z11,

        x00, r0.y, z00,
        x11, r1.y, z11,
        x10, r1.y, z10,
      )
      const u0 = k / nPts
      const u1 = (k + 1) / nPts
      const v0 = (r0.y - yBottom) * 0.12
      const v1 = (r1.y - yBottom) * 0.12
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1)
    }
  }

  // Top & bottom caps
  const topRing = rings[rings.length - 1]
  for (let k = 0; k < nPts; k++) {
    const kn = (k + 1) % nPts
    positions.push(
      0, topRing.y, 0,
      topRing.pts[kn][0], topRing.y, topRing.pts[kn][1],
      topRing.pts[k][0], topRing.y, topRing.pts[k][1],
    )
    uvs.push(0.5, 0.5, 1, 0, 0, 1)
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds a battered trapezoidal retaining / wing wall prism between two Z/X footprints.
 */
function createBatteredBoxFrustum(
  bx: number,
  bz: number,
  tx: number,
  tz: number,
  y0: number,
  y1: number,
): THREE.BufferGeometry {
  const hbx = bx * 0.5
  const hbz = bz * 0.5
  const htx = tx * 0.5
  const htz = tz * 0.5

  const pos = new Float32Array([
    -hbx, y0, -hbz,
    hbx, y0, -hbz,
    hbx, y0, hbz,
    -hbx, y0, hbz,
    -htx, y1, -htz,
    htx, y1, -htz,
    htx, y1, htz,
    -htx, y1, htz,
  ])
  const idx = [
    3, 2, 6, 3, 6, 7,
    1, 0, 4, 1, 4, 5,
    2, 1, 5, 2, 5, 6,
    0, 3, 7, 0, 7, 4,
    7, 6, 5, 7, 5, 4,
    0, 1, 2, 0, 2, 3,
  ]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex(idx)
  const p = g.getAttribute('position')
  const uvs = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    uvs[i * 2] = (p.getX(i) + p.getZ(i)) * 0.09
    uvs[i * 2 + 1] = p.getY(i) * 0.09
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  const nonIdx = g.toNonIndexed()
  nonIdx.computeVertexNormals()
  return nonIdx
}

// ---------------------------------------------------------------------------
// Main Procedural Builder — `createGamRiverBridgeGroup`
// ---------------------------------------------------------------------------

export function createGamRiverBridgeGroup(
  options: GamRiverBridgeOptions = {},
): HeroObjectBuildResult {
  const spanLengthM = Math.max(60, options.spanLengthM ?? 168.0)
  const deckWidthM = Math.max(7.5, options.deckWidthM ?? 11.0)
  const pierHeightM = Math.max(6.5, options.pierHeightM ?? 13.5)
  const originMode = options.originMode ?? 'waterline'
  const nightGlow = options.nightGlowIntensity ?? 0.24

  const root = new THREE.Group()
  root.name = 'GamRiverQL279Bridge'

  // Internal assembly anchored at waterline y = 0; shifted if originMode === 'deck'
  const bridgeAssembly = new THREE.Group()
  bridgeAssembly.name = 'bridgeWaterlineDatumAssembly'
  if (originMode === 'deck') {
    bridgeAssembly.position.y = -pierHeightM
  }
  root.add(bridgeAssembly)

  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  // Proportions derived cleanly from spanLengthM & deckWidthM
  const halfSpanL = spanLengthM * 0.5
  const pierX = spanLengthM * 0.24 // 0.26L side spans + 0.48L main river span!
  const camberCrownM = THREE.MathUtils.clamp(spanLengthM * 0.0052, 0.5, 1.15)
  const girderDepthMax = THREE.MathUtils.clamp(spanLengthM * 0.0355, 3.8, 6.4) // ~5.95m over piers (matches ref_01.jpg bold haunch!)
  const girderDepthMin = THREE.MathUtils.clamp(spanLengthM * 0.0112, 1.45, 2.2) // ~1.88m slender crown at midspan
  const approachLenM = Math.max(2.0, options.approachLengthM ?? 14.0)
  const halfDeckZ = deckWidthM * 0.5
  const sidewalkWidthM = Math.min(1.55, deckWidthM * 0.145)
  const halfCarriagewayZ = halfDeckZ - sidewalkWidthM

  // Studio Ghibli matte gouache materials (roughness >= 0.74, metalness <= 0.08)
  const boxGirderMat = makeBridgeGouacheMat({
    color: '#dfd8ca',
    map: getBoxGirderConcreteTexture(Math.round(spanLengthM / 12), 1),
    roughness: 0.85,
  })
  const pierConcreteMat = makeBridgeGouacheMat({
    color: '#c4bdb0',
    map: getBoxGirderConcreteTexture(2, 2),
    roughness: 0.87,
  })
  const pileCapMat = makeBridgeGouacheMat({
    color: KAZUO_OGA_PALETTE.concreteWeathered,
    roughness: 0.9,
  })
  const mossSiltMat = makeBridgeGouacheMat({
    color: '#556e46', // subtle river moss & Sông Gâm silt waterline weathering
    roughness: 0.93,
  })
  const stoneMasonryMat = makeBridgeGouacheMat({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    map: getDressedStoneAbutmentTexture(4, 3),
    roughness: 0.9,
  })
  const asphaltMat = makeBridgeGouacheMat({
    color: '#ffffff',
    map: getAsphaltCarriagewayTexture(Math.round(spanLengthM / 9)),
    roughness: 0.88,
  })
  const barrierConcreteMat = makeBridgeGouacheMat({
    color: '#d8d1c3',
    roughness: 0.84,
  })
  const sidewalkMat = makeBridgeGouacheMat({
    color: '#c8c1b2',
    roughness: 0.86,
  })
  const galvanizedSteelMat = makeBridgeGouacheMat({
    color: '#738290',
    roughness: 0.76,
    metalness: 0.08,
  })
  const scenicPanelTealMat = makeBridgeGouacheMat({
    color: KAZUO_OGA_PALETTE.tourBoatTealTrim,
    roughness: 0.78,
  })
  const bearingDarkMat = makeBridgeGouacheMat({
    color: '#343a40',
    roughness: 0.88,
  })
  const navSignRedMat = makeBridgeGouacheMat({ color: '#c84638', roughness: 0.78 })
  const navSignWhiteMat = makeBridgeGouacheMat({ color: KAZUO_OGA_PALETTE.creamMarking, roughness: 0.78 })
  const navSignYellowMat = makeBridgeGouacheMat({ color: '#e2b63b', roughness: 0.78 })

  const streetlampGlowMat = new THREE.MeshStandardMaterial({
    color: '#fae6ad',
    emissive: new THREE.Color(KAZUO_OGA_PALETTE.lanternAmber),
    emissiveIntensity: nightGlow * 1.5,
    roughness: 0.76,
    metalness: 0.03,
  })
  nocturnalMaterials.push(streetlampGlowMat)

  // Sampling stations along X for the 3-span girder (-halfSpanL .. +halfSpanL)
  const numStations = 68
  const girderStationsX: number[] = []
  for (let i = 0; i <= numStations; i++) {
    girderStationsX.push(-halfSpanL + (i / numStations) * spanLengthM)
  }

  // -------------------------------------------------------------------------
  // PASS 1 & 2A: 3-Span Variable-Depth Haunched Box-Girder (`haunchedBoxGirderGroup`)
  // -------------------------------------------------------------------------
  const haunchedBoxGirderGroup = new THREE.Group()
  haunchedBoxGirderGroup.name = 'haunchedBoxGirderGroup'
  namedNodes.haunchedBoxGirderGroup = haunchedBoxGirderGroup
  bridgeAssembly.add(haunchedBoxGirderGroup)

  const topWebHalfZ = deckWidthM * 0.295
  const botSoffitHalfZ = deckWidthM * 0.215
  const wingEdgeThick = 0.28
  const wingRootThick = 0.58

  const boxGirderGeo = createLoftedProfileGeometry(girderStationsX, (x) => {
    const yDeck = evalDeckElevationY(x, halfSpanL, pierHeightM, camberCrownM)
    const depth = evalGirderDepthM(x, halfSpanL, pierX, girderDepthMin, girderDepthMax)
    const yBot = yDeck - depth

    // Closed 8-vertex trapezoidal single-cell box-girder profile with cantilevered deck wings (CCW in Y-Z)
    return [
      [yDeck, -halfDeckZ],
      [yDeck - wingEdgeThick, -halfDeckZ],
      [yDeck - wingRootThick, -topWebHalfZ],
      [yBot, -botSoffitHalfZ],
      [yBot, botSoffitHalfZ],
      [yDeck - wingRootThick, topWebHalfZ],
      [yDeck - wingEdgeThick, halfDeckZ],
      [yDeck, halfDeckZ],
    ]
  })
  const boxGirderMesh = new THREE.Mesh(boxGirderGeo, boxGirderMat)
  boxGirderMesh.name = 'haunchedBoxGirderLoft'
  haunchedBoxGirderGroup.add(boxGirderMesh)

  // Subtle segmental balanced-cantilever closure & K0 pier-table diaphragm ribs (`đúc hẫng cân bằng`, ref_01.jpg!)
  for (const pxSign of [-1, 1]) {
    const px = pxSign * pierX
    const yD = evalDeckElevationY(px, halfSpanL, pierHeightM, camberCrownM)
    const k0Collar = new THREE.Mesh(
      createBatteredBoxFrustum(
        3.8,
        botSoffitHalfZ * 2.06,
        3.8,
        topWebHalfZ * 2.04,
        yD - girderDepthMax - 0.04,
        yD - wingRootThick,
      ),
      pierConcreteMat,
    )
    k0Collar.position.set(px, 0, 0)
    haunchedBoxGirderGroup.add(k0Collar)
  }

  // Midspan closure segment collar (`hợp long giữa nhịp` at x = 0, visible in ref_01.jpg!)
  const midY = evalDeckElevationY(0, halfSpanL, pierHeightM, camberCrownM)
  const closureBand = new THREE.Mesh(
    createBatteredBoxFrustum(
      1.8,
      botSoffitHalfZ * 2.05,
      1.8,
      topWebHalfZ * 2.03,
      midY - girderDepthMin - 0.04,
      midY - wingRootThick,
    ),
    pierConcreteMat,
  )
  haunchedBoxGirderGroup.add(closureBand)

  // -------------------------------------------------------------------------
  // PASS 2B: Twin Rounded-Nose Battered River Piers & Pile-Cap Footings (`riverPiersAndPileCapsGroup`)
  // -------------------------------------------------------------------------
  const riverPiersAndPileCapsGroup = new THREE.Group()
  riverPiersAndPileCapsGroup.name = 'riverPiersAndPileCapsGroup'
  namedNodes.riverPiersAndPileCapsGroup = riverPiersAndPileCapsGroup
  bridgeAssembly.add(riverPiersAndPileCapsGroup)

  const pierPositionsX = [-pierX, pierX]
  pierPositionsX.forEach((px, idx) => {
    const pierUnit = new THREE.Group()
    pierUnit.name = `riverPier_P${idx + 1}`
    pierUnit.position.x = px

    const yDeckAtPier = evalDeckElevationY(px, halfSpanL, pierHeightM, camberCrownM)
    const ySoffitAtPier = yDeckAtPier - girderDepthMax
    const pileCapTopY = 0.82
    const pileCapBotY = -1.15

    // 1. Beveled rectangular reinforced-concrete pile-cap footing at waterline (ref_02.jpg!)
    const pileCapW = 7.6
    const pileCapL = Math.max(8.6, botSoffitHalfZ * 2 + 4.0)
    const pileCap = new THREE.Mesh(
      createBatteredBoxFrustum(
        pileCapW + 0.5,
        pileCapL + 0.5,
        pileCapW,
        pileCapL,
        pileCapBotY,
        pileCapTopY,
      ),
      pileCapMat,
    )
    pierUnit.add(pileCap)

    // 2. Deep cylindrical riverbed bored piles plunging down to y = -10.0m into riverbed!
    for (const pileX of [-2.1, 2.1]) {
      for (const pileZ of [-2.8, 0, 2.8]) {
        const boredPile = new THREE.Mesh(
          new THREE.CylinderGeometry(0.68, 0.72, 9.0, 12),
          pileCapMat,
        )
        boredPile.position.set(pileX, -5.5, pileZ)
        pierUnit.add(boredPile)
      }
    }

    // 3. Battered rounded-nose (semicircular cutwater) concrete pier shaft
    const botThickX = 2.85
    const botLenZ = Math.max(6.8, botSoffitHalfZ * 2 + 2.1)
    const topThickX = 2.25
    const topLenZ = Math.max(5.8, botSoffitHalfZ * 2 + 1.1)

    const pierShaft = new THREE.Mesh(
      createRoundedNosePierGeometry(
        pileCapTopY - 0.05,
        ySoffitAtPier - 0.28,
        botThickX,
        botLenZ,
        topThickX,
        topLenZ,
        9,
      ),
      pierConcreteMat,
    )
    pierUnit.add(pierShaft)

    // 4. Subtle waterline moss & river-silt weathering band around pier base & pile-cap top (y = -0.55m .. +1.75m)
    const mossCollar = new THREE.Mesh(
      createRoundedNosePierGeometry(
        -0.55,
        1.75,
        botThickX + 0.14,
        botLenZ + 0.14,
        botThickX + 0.04,
        botLenZ + 0.04,
        2,
      ),
      mossSiltMat,
    )
    pierUnit.add(mossCollar)

    // 5. Twin elastomeric / pot bridge bearing pads between pier capital and K0 box-girder soffit
    for (const bz of [-botSoffitHalfZ * 0.62, botSoffitHalfZ * 0.62]) {
      const bearing = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.34, 1.35), bearingDarkMat)
      bearing.position.set(0, ySoffitAtPier - 0.14, bz)
      pierUnit.add(bearing)
    }

    riverPiersAndPileCapsGroup.add(pierUnit)
    namedNodes[pierUnit.name] = pierUnit
  })

  // -------------------------------------------------------------------------
  // PASS 3A: Cambered Roadway Deck & Cantilevered Sidewalks (`roadwayDeckAndSidewalksGroup`)
  // -------------------------------------------------------------------------
  const roadwayDeckAndSidewalksGroup = new THREE.Group()
  roadwayDeckAndSidewalksGroup.name = 'roadwayDeckAndSidewalksGroup'
  namedNodes.roadwayDeckAndSidewalksGroup = roadwayDeckAndSidewalksGroup
  bridgeAssembly.add(roadwayDeckAndSidewalksGroup)

  // Include approach road slabs in continuous stations (-halfSpanL - approachLenM .. +halfSpanL + approachLenM)
  const fullDeckStationsX: number[] = [-halfSpanL - approachLenM, -halfSpanL - approachLenM * 0.5]
  fullDeckStationsX.push(...girderStationsX)
  fullDeckStationsX.push(halfSpanL + approachLenM * 0.5, halfSpanL + approachLenM)

  const evalFullRoadY = (x: number): number => {
    if (Math.abs(x) <= halfSpanL) {
      return evalDeckElevationY(x, halfSpanL, pierHeightM, camberCrownM)
    }
    // Gentle 1.5% approach grade outside abutments (flat when short world-seated collar is used)
    const distOut = Math.abs(x) - halfSpanL
    return approachLenM <= 5.0 ? pierHeightM : pierHeightM - distOut * 0.015
  }

  // Custom strip geometry for cambered 2-lane weathered asphalt carriageway so V maps cleanly 0..1 across lanes!
  {
    const pos: number[] = []
    const uv: number[] = []
    for (let i = 0; i < fullDeckStationsX.length - 1; i++) {
      const x0 = fullDeckStationsX[i]
      const x1 = fullDeckStationsX[i + 1]
      const y0 = evalFullRoadY(x0) + 0.045
      const y1 = evalFullRoadY(x1) + 0.045
      const crown0 = y0 + 0.055
      const crown1 = y1 + 0.055

      // Left lane (-halfCarriagewayZ .. 0) and right lane (0 .. +halfCarriagewayZ) with slight cross-fall
      const u0 = (x0 + halfSpanL + approachLenM) / (spanLengthM + approachLenM * 2)
      const u1 = (x1 + halfSpanL + approachLenM) / (spanLengthM + approachLenM * 2)

      // Left half
      pos.push(
        x0, y0, -halfCarriagewayZ,
        x1, y1, -halfCarriagewayZ,
        x1, crown1, 0,
        x0, y0, -halfCarriagewayZ,
        x1, crown1, 0,
        x0, crown0, 0,
      )
      uv.push(u0, 0, u1, 0, u1, 0.5, u0, 0, u1, 0.5, u0, 0.5)

      // Right half
      pos.push(
        x0, crown0, 0,
        x1, crown1, 0,
        x1, y1, halfCarriagewayZ,
        x0, crown0, 0,
        x1, y1, halfCarriagewayZ,
        x0, y0, halfCarriagewayZ,
      )
      uv.push(u0, 0.5, u1, 0.5, u1, 1, u0, 0.5, u1, 1, u0, 1)
    }
    const roadGeo = new THREE.BufferGeometry()
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    roadGeo.computeVertexNormals()
    const roadMesh = new THREE.Mesh(roadGeo, asphaltMat)
    roadwayDeckAndSidewalksGroup.add(roadMesh)
  }

  // Raised cantilevered concrete pedestrian sidewalks on both sides
  for (const sideZ of [-1, 1]) {
    const zInner = sideZ * halfCarriagewayZ
    const zOuter = sideZ * (halfDeckZ - 0.36)
    const zMin = Math.min(zInner, zOuter)
    const zMax = Math.max(zInner, zOuter)

    const swGeo = createLoftedProfileGeometry(fullDeckStationsX, (x) => {
      const y = evalFullRoadY(x)
      return [
        [y, zMin],
        [y - 0.02, zMax],
        [y + 0.21, zMax],
        [y + 0.22, zMin],
      ]
    })
    roadwayDeckAndSidewalksGroup.add(new THREE.Mesh(swGeo, sidewalkMat))
  }

  // Steel expansion joint comb strips across roadway at both abutments (x = ±halfSpanL)
  for (const ex of [-halfSpanL, halfSpanL]) {
    const expJoint = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.08, halfCarriagewayZ * 2),
      galvanizedSteelMat,
    )
    expJoint.position.set(ex, pierHeightM + 0.07, 0)
    roadwayDeckAndSidewalksGroup.add(expJoint)
  }

  // -------------------------------------------------------------------------
  // PASS 3B: Sloped New Jersey Concrete Barriers & Scupper Drains (`newJerseyBarriersGroup`)
  // -------------------------------------------------------------------------
  const newJerseyBarriersGroup = new THREE.Group()
  newJerseyBarriersGroup.name = 'newJerseyBarriersGroup'
  namedNodes.newJerseyBarriersGroup = newJerseyBarriersGroup
  bridgeAssembly.add(newJerseyBarriersGroup)

  for (const sideZ of [-1, 1]) {
    // Authentic sloped New Jersey concrete parapet along outer deck edge (ref_05.jpg!)
    const njGeo = createLoftedProfileGeometry(girderStationsX, (x) => {
      const y = evalDeckElevationY(x, halfSpanL, pierHeightM, camberCrownM)
      const zOut = sideZ * halfDeckZ
      const zTopIn = sideZ * (halfDeckZ - 0.24)
      const zMidIn = sideZ * (halfDeckZ - 0.32)
      const zToeIn = sideZ * (halfDeckZ - 0.46)

      if (sideZ > 0) {
        return [
          [y, zToeIn],
          [y, zOut],
          [y + 0.82, zOut],
          [y + 0.82, zTopIn],
          [y + 0.32, zMidIn],
        ]
      }
      return [
        [y, zOut],
        [y, zToeIn],
        [y + 0.32, zMidIn],
        [y + 0.82, zTopIn],
        [y + 0.82, zOut],
      ]
    })
    newJerseyBarriersGroup.add(new THREE.Mesh(njGeo, barrierConcreteMat))
  }

  // Scupper drainage slots at barrier toe (ref_05.jpg) & under-wing rainwater drain spouts (ref_01.jpg!)
  const scupperCountPerSide = Math.max(8, Math.round(spanLengthM / 12))
  const spoutGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.62, 8)
  const slotGeo = new THREE.BoxGeometry(0.38, 0.14, 0.5)
  const spoutInst = new THREE.InstancedMesh(spoutGeo, galvanizedSteelMat, scupperCountPerSide * 2)
  const slotInst = new THREE.InstancedMesh(slotGeo, bearingDarkMat, scupperCountPerSide * 2)
  const sDummy = new THREE.Object3D()
  let scIdx = 0
  for (const sideZ of [-1, 1]) {
    for (let i = 0; i < scupperCountPerSide; i++) {
      const sx = -halfSpanL + ((i + 0.5) / scupperCountPerSide) * spanLengthM
      const sy = evalDeckElevationY(sx, halfSpanL, pierHeightM, camberCrownM)

      sDummy.position.set(sx, sy - 0.48, sideZ * (halfDeckZ - 0.48))
      sDummy.rotation.set(sideZ * 0.15, 0, 0)
      sDummy.updateMatrix()
      spoutInst.setMatrixAt(scIdx, sDummy.matrix)

      sDummy.position.set(sx, sy + 0.08, sideZ * (halfDeckZ - 0.24))
      sDummy.rotation.set(0, 0, 0)
      sDummy.updateMatrix()
      slotInst.setMatrixAt(scIdx, sDummy.matrix)
      scIdx++
    }
  }
  spoutInst.instanceMatrix.needsUpdate = true
  slotInst.instanceMatrix.needsUpdate = true
  newJerseyBarriersGroup.add(spoutInst, slotInst)

  // -------------------------------------------------------------------------
  // PASS 3C: Steel Tubular Railings & Scenic Na Hang Panels (`steelTubularRailingsGroup`)
  // -------------------------------------------------------------------------
  const steelTubularRailingsGroup = new THREE.Group()
  steelTubularRailingsGroup.name = 'steelTubularRailingsGroup'
  namedNodes.steelTubularRailingsGroup = steelTubularRailingsGroup
  bridgeAssembly.add(steelTubularRailingsGroup)

  // Twin swept horizontal tubular steel handrails above the New Jersey barriers (ref_05.jpg!)
  for (const sideZ of [-1, 1]) {
    const railZ = sideZ * (halfDeckZ - 0.12)
    for (const railOffsetY of [1.04, 1.28]) {
      const railPts = girderStationsX
        .filter((_, idx) => idx % 4 === 0 || idx === girderStationsX.length - 1)
        .map(
          (x) =>
            new THREE.Vector3(
              x,
              evalDeckElevationY(x, halfSpanL, pierHeightM, camberCrownM) + railOffsetY,
              railZ,
            ),
        )
      const railCurve = new THREE.CatmullRomCurve3(railPts)
      const railTube = new THREE.Mesh(
        new THREE.TubeGeometry(railCurve, 36, 0.042, 6, false),
        galvanizedSteelMat,
      )
      steelTubularRailingsGroup.add(railTube)
    }
  }

  // Instanced steel stanchion posts + periodic teal scenic river emblem panels (ref_04.jpg!)
  const postSpacing = 2.8
  const postCountPerSide = Math.floor(spanLengthM / postSpacing) + 1
  const postGeo = new THREE.BoxGeometry(0.09, 0.52, 0.09)
  const postInst = new THREE.InstancedMesh(postGeo, galvanizedSteelMat, postCountPerSide * 2)
  const panelPositions: THREE.Vector3[] = []

  let postIdx = 0
  for (const sideZ of [-1, 1]) {
    const railZ = sideZ * (halfDeckZ - 0.12)
    for (let i = 0; i < postCountPerSide; i++) {
      const px = -halfSpanL + (i / (postCountPerSide - 1)) * spanLengthM
      const py = evalDeckElevationY(px, halfSpanL, pierHeightM, camberCrownM) + 1.06
      sDummy.position.set(px, py, railZ)
      sDummy.rotation.set(0, 0, 0)
      sDummy.updateMatrix()
      postInst.setMatrixAt(postIdx++, sDummy.matrix)

      if (i > 0 && i < postCountPerSide - 1 && i % 5 === 0) {
        panelPositions.push(new THREE.Vector3(px + postSpacing * 0.5, py + 0.06, railZ))
      }
    }
  }
  postInst.instanceMatrix.needsUpdate = true
  steelTubularRailingsGroup.add(postInst)

  if (panelPositions.length > 0) {
    const panelGeo = new THREE.BoxGeometry(1.45, 0.24, 0.05)
    const panelInst = new THREE.InstancedMesh(panelGeo, scenicPanelTealMat, panelPositions.length)
    panelPositions.forEach((pos, idx) => {
      sDummy.position.copy(pos)
      sDummy.rotation.set(0, 0, 0)
      sDummy.updateMatrix()
      panelInst.setMatrixAt(idx, sDummy.matrix)
    })
    panelInst.instanceMatrix.needsUpdate = true
    steelTubularRailingsGroup.add(panelInst)
  }

  // -------------------------------------------------------------------------
  // PASS 3D: Waterway Navigation Clearance Signs (`navigationClearanceSignsGroup`, ref_02.jpg!)
  // -------------------------------------------------------------------------
  const navigationClearanceSignsGroup = new THREE.Group()
  navigationClearanceSignsGroup.name = 'navigationClearanceSignsGroup'
  namedNodes.navigationClearanceSignsGroup = navigationClearanceSignsGroup
  bridgeAssembly.add(navigationClearanceSignsGroup)

  const midDeckY = evalDeckElevationY(0, halfSpanL, pierHeightM, camberCrownM)
  for (const sideZ of [-1, 1]) {
    const signZ = sideZ * (halfDeckZ + 0.08)
    // Center yellow navigation channel square marker
    const centerSign = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.1, 0.08), navSignYellowMat)
    centerSign.position.set(0, midDeckY - 0.55, signZ)
    navigationClearanceSignsGroup.add(centerSign)

    // Flanking red/white waterway channel boundary diamond markers (ref_02.jpg!)
    for (const dx of [-5.2, 5.2]) {
      const redBoard = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.08), navSignRedMat)
      redBoard.rotation.z = Math.PI * 0.25
      redBoard.position.set(dx, midDeckY - 0.55, signZ)

      const whiteInner = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.1), navSignWhiteMat)
      whiteInner.rotation.z = Math.PI * 0.25
      whiteInner.position.set(dx, midDeckY - 0.55, signZ)
      navigationClearanceSignsGroup.add(redBoard, whiteInner)
    }
  }

  // -------------------------------------------------------------------------
  // PASS 3E: Curved Gooseneck Streetlamp Poles (`streetlampsGroup`, `curved-ribbon`)
  // -------------------------------------------------------------------------
  const streetlampsGroup = new THREE.Group()
  streetlampsGroup.name = 'streetlampsGroup'
  namedNodes.streetlampsGroup = streetlampsGroup
  bridgeAssembly.add(streetlampsGroup)

  const lampCountPerSide = Math.max(5, Math.round(spanLengthM / 26))
  const poleHeightM = 7.4

  for (let i = 0; i < lampCountPerSide; i++) {
    const lx = -halfSpanL + ((i + 0.5) / lampCountPerSide) * spanLengthM
    const ly = evalDeckElevationY(lx, halfSpanL, pierHeightM, camberCrownM)

    for (const sideZ of [-1, 1]) {
      const lampUnit = new THREE.Group()
      lampUnit.position.set(lx, ly + 0.22, sideZ * (halfDeckZ - 0.34))

      // Tapered galvanized lamp pole
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.115, poleHeightM, 8),
        galvanizedSteelMat,
      )
      pole.position.y = poleHeightM * 0.5
      lampUnit.add(pole)

      // Swept gooseneck bracket curving inward over carriageway (ref_04 & ref_05!)
      const inwardDir = -sideZ
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, poleHeightM - 0.15, 0),
        new THREE.Vector3(0, poleHeightM + 0.95, inwardDir * 0.55),
        new THREE.Vector3(0, poleHeightM + 1.32, inwardDir * 1.65),
      ])
      const armMesh = new THREE.Mesh(
        new THREE.TubeGeometry(armCurve, 10, 0.042, 6, false),
        galvanizedSteelMat,
      )
      lampUnit.add(armMesh)

      // Streamlined luminaire hood + warm nocturnal glowing lens underneath
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.68), galvanizedSteelMat)
      hood.position.set(0, poleHeightM + 1.34, inwardDir * 1.82)
      lampUnit.add(hood)

      const bulbLens = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.56), streetlampGlowMat)
      bulbLens.position.set(0, poleHeightM + 1.26, inwardDir * 1.82)
      lampUnit.add(bulbLens)

      streetlampsGroup.add(lampUnit)
    }
  }

  // -------------------------------------------------------------------------
  // PASS 3F: Approach Abutments, Flared Stone Wing-Walls & Inspection Steps
  //          (`abutmentWestGroup`, `abutmentEastGroup`, `sloped-prism`)
  // -------------------------------------------------------------------------
  const buildAbutmentAssembly = (sideSignX: -1 | 1, groupName: string): THREE.Group => {
    const abGroup = new THREE.Group()
    abGroup.name = groupName
    abGroup.position.x = sideSignX * halfSpanL

    const skirtBottomY = -6.5 // Deep slope-safe bank foundation skirt!
    const seatY = pierHeightM - girderDepthMin - 0.32

    // 1. Reinforced-concrete abutment breast wall & bridge seat
    const breastWall = new THREE.Mesh(
      createBatteredBoxFrustum(
        3.8,
        deckWidthM + 1.4,
        3.0,
        deckWidthM + 0.6,
        skirtBottomY,
        seatY,
      ),
      pierConcreteMat,
    )
    breastWall.position.x = sideSignX * 1.1
    abGroup.add(breastWall)

    // Upper ballast backwall behind girder end
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, girderDepthMin + 0.36, deckWidthM + 0.6),
      pierConcreteMat,
    )
    backWall.position.set(sideSignX * 0.9, pierHeightM - (girderDepthMin + 0.36) * 0.5, 0)
    abGroup.add(backWall)

    // 2. Hand-laid stone-masonry approach embankment core tucked cleanly inside `approachLenM`
    const embCoreTopLen = Math.max(1.6, approachLenM - 0.5)
    const embCore = new THREE.Mesh(
      createBatteredBoxFrustum(
        approachLenM + 0.4,
        deckWidthM + 4.8,
        embCoreTopLen,
        deckWidthM + 0.4,
        skirtBottomY,
        pierHeightM - 0.14,
      ),
      stoneMasonryMat,
    )
    embCore.position.x = sideSignX * (approachLenM * 0.5)
    abGroup.add(embCore)

    // 3. Flared trapezoidal dressed-stone wing-walls splaying outward at 25° into both riverbanks
    for (const flankZ of [-1, 1]) {
      const wingPivot = new THREE.Group()
      wingPivot.position.set(sideSignX * 1.4, 0, flankZ * (halfDeckZ + 0.25))
      wingPivot.rotation.y = -sideSignX * flankZ * 0.42

      const wingLen = 10.2
      const xStations = sideSignX > 0 ? [0, wingLen] : [-wingLen, 0]
      const wingWall = new THREE.Mesh(
        createLoftedProfileGeometry(xStations, (sx) => {
          const t = Math.abs(sx) / wingLen
          const topY = THREE.MathUtils.lerp(pierHeightM + 0.55, pierHeightM - 4.8, t)
          const botY = THREE.MathUtils.lerp(skirtBottomY, skirtBottomY + 1.5, t)
          return [
            [botY, -0.58],
            [botY, 0.58],
            [topY, 0.38],
            [topY, -0.38],
          ]
        }),
        stoneMasonryMat,
      )
      wingPivot.add(wingWall)
      abGroup.add(wingPivot)
    }

    // 4. Galvanized steel W-beam approach guardrails along transition roadbed (ref_06!)
    for (const sideZ of [-1, 1]) {
      const gz = sideZ * (halfDeckZ - 0.16)
      const wBeam = new THREE.Mesh(
        new THREE.BoxGeometry(approachLenM, 0.32, 0.1),
        galvanizedSteelMat,
      )
      wBeam.position.set(sideSignX * (approachLenM * 0.5), pierHeightM + 0.62, gz)
      abGroup.add(wBeam)

      for (let d = 1.5; d <= approachLenM - 0.5; d += 2.5) {
        const gPost = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.065, 0.85, 8),
          galvanizedSteelMat,
        )
        gPost.position.set(sideSignX * d, pierHeightM + 0.38, gz)
        abGroup.add(gPost)
      }
    }

    // 5. Riverside stone inspection steps descending alongside abutment flank (visible in ref_01.jpg!)
    const stepCount = 14
    const stepGeo = new THREE.BoxGeometry(0.75, 0.42, 1.25)
    const stepInst = new THREE.InstancedMesh(stepGeo, pierConcreteMat, stepCount)
    for (let s = 0; s < stepCount; s++) {
      const t = s / (stepCount - 1)
      sDummy.position.set(
        sideSignX * THREE.MathUtils.lerp(2.2, 8.8, t),
        THREE.MathUtils.lerp(pierHeightM - 0.35, 1.2, t),
        halfDeckZ + 1.2 + t * 2.1,
      )
      sDummy.rotation.set(0, 0, 0)
      sDummy.updateMatrix()
      stepInst.setMatrixAt(s, sDummy.matrix)
    }
    stepInst.instanceMatrix.needsUpdate = true
    abGroup.add(stepInst)

    return abGroup
  }

  const abutmentWestGroup = buildAbutmentAssembly(-1, 'abutmentWestGroup')
  const abutmentEastGroup = buildAbutmentAssembly(1, 'abutmentEastGroup')
  namedNodes.abutmentWestGroup = abutmentWestGroup
  namedNodes.abutmentEastGroup = abutmentEastGroup
  bridgeAssembly.add(abutmentWestGroup, abutmentEastGroup)

  // Runtime roadway & waterline sockets for Phase 4 world seating & Phase 5 spline connections
  const deckCenterSocket = new THREE.Object3D()
  deckCenterSocket.name = 'deckCenterSocket'
  deckCenterSocket.position.set(0, pierHeightM + camberCrownM, 0)
  bridgeAssembly.add(deckCenterSocket)
  namedNodes.deckCenterSocket = deckCenterSocket

  const approachWestSocket = new THREE.Object3D()
  approachWestSocket.name = 'approachWestSocket'
  approachWestSocket.position.set(-halfSpanL - approachLenM, evalFullRoadY(-halfSpanL - approachLenM), 0)
  bridgeAssembly.add(approachWestSocket)
  namedNodes.approachWestSocket = approachWestSocket

  const approachEastSocket = new THREE.Object3D()
  approachEastSocket.name = 'approachEastSocket'
  approachEastSocket.position.set(halfSpanL + approachLenM, evalFullRoadY(halfSpanL + approachLenM), 0)
  bridgeAssembly.add(approachEastSocket)
  namedNodes.approachEastSocket = approachEastSocket

  root.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.InstancedMesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })

  hydrateAaaLandmarkGroup(root, 'gam_river_bridge.glb', {
    mountParent: bridgeAssembly,
    rotationY: Math.PI * 0.5,
    scale: [1, 1, spanLengthM / 72.4],
  })

  const dynamicSpec: ObjectSculptSpec = {
    ...GAM_BRIDGE_SCULPT_SPEC,
    boundsM: [
      Math.round((spanLengthM + approachLenM * 2) * 10) / 10,
      Math.round((pierHeightM + camberCrownM + poleHeightM + 10.5) * 10) / 10,
      Math.round((deckWidthM + 6.4) * 10) / 10,
    ],
  }

  return {
    spec: dynamicSpec,
    group: root,
    namedNodes,
    nocturnalMaterials,
  }
}
