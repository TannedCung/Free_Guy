import * as THREE from 'three'
import { GHIBLI_KIT_BASE_URL, hydrateAaaLandmarkGroup } from '../SharedGlbAssetRegistry'
import { resolveAaaCastGlbUrlForSpec } from '../AaaGlbRuntime'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import {
  assembleCharacterInStudio,
  applyInitialHandGripPose,
} from '../character_studio/SkeletonRigStudio'
import type { GhibliCharacterSpec, StudioMotionParams } from '../character_studio/CharacterStudioContracts'
import {
  createVrmCharacterAdapter,
  RED_DAO_HERO_SPEC,
  type VrmCharacterAdapter,
} from '../character_studio/VrmCharacterAdapter'
import type { GhibliShaderUniforms } from '../GhibliMaterials'
import { coalesceStaticGouacheLeafMeshes } from '../GhibliMeshCoalescer'

// ============================================================================
// ObjectSculptSpec Exports (1:1 mapped to sculpt_spec.json & named child groups)
// ============================================================================

export const FLOATING_VILLAGE_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'floating_village_fish_cages',
  realWorldName: 'Bè cá Hồ Thủy điện Na Hang & Ẩm Thực Làng Chài Tuấn Hoài',
  boundsM: [26.0, 6.4, 22.0],
  topologyClasses: {
    hdpePontoonBarrels: 'lathe-cylindrical',
    catwalkPlankGrid: 'instanced-repetition',
    submergedAquacultureNets: 'swept-channel',
    floatingDiningHouse: 'sloped-prism',
    netLiftingWinch: 'articulated-truss',
    hangingBambooFishTraps: 'lathe-cylindrical',
  },
  detailInventory: {
    hdpePontoonBarrels:
      'Clustered buoyant blue HDPE pontoon drums (#2f6ea6) nestled at the y = 0m waterline beneath raft beams',
    catwalkPlankGrid:
      'Interlocking timber & lashed-bamboo catwalk corridors framing 6 square 4.2m × 4.2m open-water fish pens',
    submergedAquacultureNets:
      '6 dark-olive woven aquaculture mesh cages dipping from +0.35m collar rails down to y = -3.2m underwater',
    floatingDiningHouse:
      'Floating Tày-style hipped-roof timber & bamboo dining pavilion with open-air water-view verandas',
    langChaiSignboard:
      "Hand-painted wooden fascia signboard reading 'ẨM THỰC LÀNG CHÀI TUẤN HOÀI' lit by warm amber lanterns",
    diningVerandaTables:
      'Low timber dining tables, woven stools, and ceramic hotpot/tea ware on the open floating veranda',
    hangingBambooFishTraps:
      'Lathe-woven conical bamboo fish traps (nơm cá, đó tre) and coiled aquaculture ropes hung under the eaves',
    netLiftingWinch:
      'Articulated timber A-frame & cylindrical rope-drum winch (trục tời kéo lưới) + feed buckets at the outer cage corner',
    articulatedGangplank:
      'Railed timber & bamboo shore-access gangplank with rope lashings and solar mast lantern',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_03 show the surface catwalks, pontoon drum arrays, net winch, and floating house exteriors. Submerged net cage skirts (y = 0m to -3.2m), under-deck cross-bracing, and rear kitchen service deck of the floating restaurant are reconstructed symmetrically so underwater Beer-Lambert refraction reveals realistic suspended fish nets and pontoon undersides.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_01.jpg',
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_02.jpg',
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_03.jpg',
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_04.jpg',
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_05.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 42,
    elevationDeg: 22,
    distanceScale: 1.55,
  },
}

export const NA_HANG_BOAT_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'na_hang_tour_boat',
  realWorldName: 'Thuyền Du Lịch Hào Nam — Na Hang Reservoir Cruiser & Wooden Sampan',
  boundsM: [18.6, 5.4, 3.9],
  topologyClasses: {
    flaredDisplacementHull: 'swept-channel',
    wheelhouseCabin: 'sloped-prism',
    passengerSaloonDeck: 'instanced-repetition',
    archedSunCanopy: 'curved-ribbon',
    orangeLifebuoys: 'lathe-cylindrical',
    flagNode: 'curved-ribbon',
  },
  detailInventory: {
    flaredDisplacementHull:
      '18.6m lofted swept-channel displacement hull in cream (#efe8d8) with teal-indigo waterline & rub-rail trim (#2d7278)',
    bowForedeckAndBollard:
      'Raked pointed foredeck with twin-horn mooring bollard, anchor fairlead, coiled hawser rope, and bow guardrails',
    wheelhouseCabin:
      'Raised pilot house with angled multi-pane windshield, wooden helm wheel, and warm nocturnal cabin glow',
    passengerSaloonDeck:
      'Open-air & glazed passenger deck lined with warm timber benches, tables, and twin forward companionway stairs',
    archedSunCanopy:
      "Cambered sun-canopy roof on angled stanchions with 'THUYỀN DU LỊCH HÀO NAM' fascia sign",
    rolledWeatherCurtains:
      'Rolled tan/ochre canvas rain curtains and woven bamboo valance tied neatly beneath the canopy eaves',
    orangeLifebuoys:
      '4 toroidal safety-orange rescue lifebuoys with white grab-bands mounted along port and starboard rails',
    hullTireFenders:
      '6 matte dark-slate cylindrical rubber fenders hung along port and starboard gunwales',
    flagNode:
      'Forward mast pivot flying a sculpted wavy red Vietnamese national flag with golden five-pointed star',
    sternRudderAndWakeGuard:
      'Transom boarding step, submerged rudder blade, propeller skeg, and warm stern navigation lantern',
  },
  unseenSidesNote:
    'Reference photos ref_04 (3/4 port-bow) and ref_05 (full starboard broadside) together document nearly 360 degrees of the Na Hang reservoir cruiser. Below-waterline keel, skeg, rudder blade (y = 0m to -0.85m), and transom boarding platform are lofted bilaterally from naval displacement hull geometry.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_01.jpg',
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_02.jpg',
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_03.jpg',
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_04.jpg',
    'docs/na_hang_ghibli_refs/floating_village_boats/ref_05.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 52,
    elevationDeg: 16,
    distanceScale: 1.5,
  },
}

const TOURIST_PIER_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'hao_nam_tourist_pier',
  realWorldName: 'Bến Thuyền Du Lịch Hào Nam (Reservoir Boat Pier & Ticket Pavilion)',
  boundsM: [22.0, 6.2, 14.0],
  topologyClasses: {
    concreteSlipwayRamp: 'lofted-embankment',
    floatingPontoonDock: 'lathe-cylindrical',
    articulatedGangway: 'articulated-truss',
    ticketWaitingPavilion: 'sloped-prism',
  },
  detailInventory: {
    concreteSlipwayRamp:
      'Sloped concrete & stone-riprap slipway embankment plunging to y = -6.0m for seamless reservoir shoreline seating',
    ticketWaitingPavilion:
      "Tày hipped-roof timber ticket & passenger waiting pavilion with 'BẾN THUYỀN HÀO NAM' fascia signboard",
    articulatedGangway:
      'Hinged railed wooden gangway bridging the shore slipway to the floating pontoon dock',
    floatingPontoonDock:
      'Buoyant blue-drum pontoon landing stage at y = 0m with timber decking, mooring bollards, and tire fenders',
    lifeJacketSafetyRack:
      'Covered timber safety rack holding rows of bright orange passenger buoyancy vests and pier lanterns',
  },
  unseenSidesNote:
    'Submerged slipway toe (y = -6.0m..0m) and under-dock pontoon straps are reconstructed symmetrically for varying reservoir water levels.',
  referencePhotos: FLOATING_VILLAGE_SCULPT_SPEC.referencePhotos,
  heroCameraSpherical: {
    azimuthDeg: 36,
    elevationDeg: 20,
    distanceScale: 1.6,
  },
}

// ============================================================================
// Studio Ghibli Matte Gouache Material & Procedural Canvas Texture Helpers
// ============================================================================

interface GouacheMatOpts {
  color: string
  roughness?: number
  metalness?: number
  map?: THREE.Texture
  alphaMap?: THREE.Texture
  transparent?: boolean
  opacity?: number
  side?: THREE.Side
  emissive?: string
  emissiveIntensity?: number
}

/**
 * Enforces Studio Ghibli matte gouache rule: roughness >= 0.74, metalness <= 0.08.
 */
function createGouacheMaterial(opts: GouacheMatOpts): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(opts.color),
    roughness: Math.max(0.74, opts.roughness ?? 0.85),
    metalness: Math.min(0.08, opts.metalness ?? 0.03),
    map: opts.map ?? null,
    alphaMap: opts.alphaMap ?? null,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1.0,
    side: opts.side ?? THREE.FrontSide,
  })
  if (opts.emissive) {
    mat.emissive = new THREE.Color(opts.emissive)
    mat.emissiveIntensity = opts.emissiveIntensity ?? 0.9
  }
  return mat
}

const texCache = new Map<string, THREE.Texture>()

function createFallbackTexture(hexA: string, hexB: string, size = 64): THREE.DataTexture {
  const cA = new THREE.Color(hexA)
  const cB = new THREE.Color(hexB)
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const t = ((x >> 2) + (y >> 2)) % 2 === 0 ? 0.3 : 0.75
      const c = cA.clone().lerp(cB, t)
      data[i] = Math.round(c.r * 255)
      data[i + 1] = Math.round(c.g * 255)
      data[i + 2] = Math.round(c.b * 255)
      data[i + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function getCachedCanvasTexture(
  key: string,
  fallbackA: string,
  fallbackB: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repX = 1,
  repY = 1,
): THREE.Texture {
  const fullKey = `${key}_${repX}_${repY}`
  const hit = texCache.get(fullKey)
  if (hit) return hit

  if (typeof document === 'undefined') {
    const fb = createFallbackTexture(fallbackA, fallbackB)
    fb.repeat.set(repX, repY)
    texCache.set(fullKey, fb)
    return fb
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fb = createFallbackTexture(fallbackA, fallbackB)
    fb.repeat.set(repX, repY)
    texCache.set(fullKey, fb)
    return fb
  }
  draw(ctx, w, h)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repX, repY)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  texCache.set(fullKey, tex)
  return tex
}

function getWeatheredDeckPlankTexture(repX = 3, repY = 3): THREE.Texture {
  return getCachedCanvasTexture(
    'raft_deck_planks',
    KAZUO_OGA_PALETTE.warmTimber,
    KAZUO_OGA_PALETTE.darkStiltTimber,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#7e583b'
      ctx.fillRect(0, 0, w, h)
      const count = 8
      const pw = w / count
      for (let i = 0; i < count; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#876042' : '#734e33'
        ctx.fillRect(i * pw + 2, 0, pw - 4, h)
        ctx.fillStyle = '#3f2a1b'
        ctx.fillRect(i * pw, 0, 2, h)
      }
    },
    repX,
    repY,
  )
}

function getAquacultureNetTexture(repX = 6, repY = 4): THREE.Texture {
  return getCachedCanvasTexture(
    'aquaculture_mesh_net',
    '#284a37',
    '#1b3326',
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#1f3b2c'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#3e6b50'
      ctx.lineWidth = 2
      const step = 16
      for (let x = -h; x < w + h; x += step) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x + h, h)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(x + h, 0)
        ctx.lineTo(x, h)
        ctx.stroke()
      }
    },
    repX,
    repY,
  )
}

function getClayRoofTexture(repX = 5, repY = 3): THREE.Texture {
  return getCachedCanvasTexture(
    'raft_clay_roof',
    KAZUO_OGA_PALETTE.terracottaRoof,
    KAZUO_OGA_PALETTE.weatheredClayTile,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#a44b37'
      ctx.fillRect(0, 0, w, h)
      const cols = 8
      const rows = 6
      const cw = w / cols
      const rh = h / rows
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#b4533d' : '#964432'
          ctx.fillRect(c * cw + 1, r * rh + 1, cw - 2, rh - 3)
          ctx.fillStyle = 'rgba(52, 24, 18, 0.4)'
          ctx.fillRect(c * cw, (r + 1) * rh - 3, cw, 3)
        }
      }
    },
    repX,
    repY,
  )
}

function getBambooBasketTexture(repX = 3, repY = 2): THREE.Texture {
  return getCachedCanvasTexture(
    'raft_bamboo_weave',
    KAZUO_OGA_PALETTE.agedBamboo,
    KAZUO_OGA_PALETTE.warmTimber,
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#b89a63'
      ctx.fillRect(0, 0, w, h)
      const cell = 16
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          ctx.fillStyle = ((x / cell + y / cell) & 1) === 0 ? '#caa971' : '#9e804b'
          ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2)
        }
      }
    },
    repX,
    repY,
  )
}

function getWaterfrontSignTexture(
  line1: string,
  line2: string,
  bgHex: string,
  fgHex: string,
  borderHex: string,
): THREE.Texture {
  return getCachedCanvasTexture(
    `wf_sign_${line1}_${line2}`,
    bgHex,
    fgHex,
    512,
    144,
    (ctx, w, h) => {
      ctx.fillStyle = bgHex
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = borderHex
      ctx.lineWidth = 6
      ctx.strokeRect(8, 8, w - 16, h - 16)
      ctx.fillStyle = fgHex
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 42px Georgia, serif'
      ctx.fillText(line1, w / 2, line2 ? h * 0.42 : h * 0.52)
      if (line2) {
        ctx.fillStyle = borderHex
        ctx.font = 'bold 22px sans-serif'
        ctx.fillText(line2, w / 2, h * 0.75)
      }
    },
    1,
    1,
  )
}

function enableShadows(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
}

// ============================================================================
// Topological Geometry Builders (Hipped Roof, Moulded HDPE Drum, Lofted Hull)
// ============================================================================

function createHippedRoofGeometry(
  eaveW: number,
  eaveD: number,
  ridgeLen: number,
  riseH: number,
  thick = 0.2,
): THREE.BufferGeometry {
  const hw = eaveW * 0.5
  const hd = eaveD * 0.5
  const hr = Math.max(0.4, Math.min(hw - 0.5, ridgeLen * 0.5))
  const pos: number[] = []
  const uvs: number[] = []

  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    u: number,
    v: number,
  ) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d)
    uvs.push(0, 0, u, 0, u, v, 0, 0, u, v, 0, v)
  }
  const tri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    u: number,
    v: number,
  ) => {
    pos.push(...a, ...b, ...c)
    uvs.push(0, 0, u, 0, u * 0.5, v)
  }

  quad([-hw, thick, hd], [hw, thick, hd], [hr, riseH + thick, 0], [-hr, riseH + thick, 0], 4, 2)
  quad([hw, thick, -hd], [-hw, thick, -hd], [-hr, riseH + thick, 0], [hr, riseH + thick, 0], 4, 2)
  tri([hw, thick, hd], [hw, thick, -hd], [hr, riseH + thick, 0], 3, 2)
  tri([-hw, thick, -hd], [-hw, thick, hd], [-hr, riseH + thick, 0], 3, 2)

  quad([hw, 0, hd], [-hw, 0, hd], [-hr, riseH, 0], [hr, riseH, 0], 2, 1)
  quad([-hw, 0, -hd], [hw, 0, -hd], [hr, riseH, 0], [-hr, riseH, 0], 2, 1)
  tri([hw, 0, -hd], [hw, 0, hd], [hr, riseH, 0], 2, 1)
  tri([-hw, 0, hd], [-hw, 0, -hd], [-hr, riseH, 0], 2, 1)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  return geo
}

/**
 * Moulded horizontal 200L blue HDPE pontoon barrel (`lathe-cylindrical`) with ribbed chimes.
 */
function createPontoonBarrelGeometry(radius = 0.29, length = 0.92): THREE.BufferGeometry {
  const hl = length * 0.5
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -hl),
    new THREE.Vector2(radius * 0.92, -hl),
    new THREE.Vector2(radius * 1.03, -hl + 0.05),
    new THREE.Vector2(radius * 0.97, -hl * 0.36),
    new THREE.Vector2(radius * 1.04, -hl * 0.3),
    new THREE.Vector2(radius * 0.97, 0),
    new THREE.Vector2(radius * 1.04, hl * 0.3),
    new THREE.Vector2(radius * 0.97, hl * 0.36),
    new THREE.Vector2(radius * 1.03, hl - 0.05),
    new THREE.Vector2(radius * 0.92, hl),
    new THREE.Vector2(0.01, hl),
  ]
  const geo = new THREE.LatheGeometry(pts, 12)
  geo.rotateZ(Math.PI * 0.5)
  return geo
}

/**
 * Conical woven bamboo fish trap (`nơm cá`, `lathe-cylindrical`).
 */
function createBambooFishTrapGeometry(scale = 1.0): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.24 * scale, 0.0),
    new THREE.Vector2(0.21 * scale, 0.22 * scale),
    new THREE.Vector2(0.14 * scale, 0.48 * scale),
    new THREE.Vector2(0.075 * scale, 0.68 * scale),
    new THREE.Vector2(0.09 * scale, 0.74 * scale),
  ]
  return new THREE.LatheGeometry(pts, 10)
}

interface HullStation {
  z: number
  halfBeamDeck: number
  halfBeamChine: number
  keelY: number
  chineY: number
  deckY: number
}

/**
 * Multi-station naval lofting (`swept-channel`) for flared displacement boat hulls & wooden sampans.
 * Produces clean hydrodynamic bow entry, flared sheerline, bilge chine, and closed transom/stem.
 */
function createLoftedBoatHullGeometry(stations: HullStation[], yMinBand?: number, yMaxBand?: number): THREE.BufferGeometry {
  // Each station defines 7 cross-sectional points from port gunwale -> keel -> starboard gunwale:
  // 0: Port gunwale (-halfBeamDeck, deckY)
  // 1: Port upper flare (-halfBeamDeck * 0.93, (deckY + chineY) * 0.52)
  // 2: Port chine (-halfBeamChine, chineY)
  // 3: Center keel (0, keelY)
  // 4: Starboard chine (+halfBeamChine, chineY)
  // 5: Starboard upper flare (+halfBeamDeck * 0.93, (deckY + chineY) * 0.52)
  // 6: Starboard gunwale (+halfBeamDeck, deckY)
  const ptsPerStation = 7
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const clampY = (y: number) => {
    let out = y
    if (yMinBand !== undefined) out = Math.max(yMinBand, out)
    if (yMaxBand !== undefined) out = Math.min(yMaxBand, out)
    return out
  }

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s]
    const vCoord = s / (stations.length - 1)
    const flareY = (st.deckY + st.chineY) * 0.54
    const flareX = st.halfBeamDeck * 0.94

    const ring: [number, number, number][] = [
      [-st.halfBeamDeck, clampY(st.deckY), st.z],
      [-flareX, clampY(flareY), st.z],
      [-st.halfBeamChine, clampY(st.chineY), st.z],
      [0, clampY(st.keelY), st.z],
      [st.halfBeamChine, clampY(st.chineY), st.z],
      [flareX, clampY(flareY), st.z],
      [st.halfBeamDeck, clampY(st.deckY), st.z],
    ]

    for (let p = 0; p < ptsPerStation; p++) {
      positions.push(ring[p][0], ring[p][1], ring[p][2])
      uvs.push(p / (ptsPerStation - 1), vCoord * 4)
    }
  }

  // Loft quads between station s and s+1 (outward normals)
  for (let s = 0; s < stations.length - 1; s++) {
    for (let p = 0; p < ptsPerStation - 1; p++) {
      const a = s * ptsPerStation + p
      const b = (s + 1) * ptsPerStation + p
      const c = (s + 1) * ptsPerStation + (p + 1)
      const d = s * ptsPerStation + (p + 1)
      indices.push(a, d, c, a, c, b)
    }
  }

  // Close stern transom (station 0, facing -Z)
  const s0 = 0
  indices.push(s0 + 0, s0 + 1, s0 + 6)
  indices.push(s0 + 1, s0 + 5, s0 + 6)
  indices.push(s0 + 1, s0 + 2, s0 + 5)
  indices.push(s0 + 2, s0 + 4, s0 + 5)
  indices.push(s0 + 2, s0 + 3, s0 + 4)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Lofted cambered fore-to-aft deck surface matching the exact gunwale sheerline of `stations`.
 */
function createLoftedHullDeckGeometry(stations: HullStation[], deckInset = 0.05, camber = 0.08): THREE.BufferGeometry {
  const cols = 5
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s]
    const v = s / (stations.length - 1)
    const hw = Math.max(0.01, st.halfBeamDeck - deckInset)
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1) // 0..1 from port (-X) to starboard (+X)
      const nx = u * 2 - 1 // -1..+1
      const x = nx * hw
      const y = st.deckY - 0.04 + (1 - nx * nx) * camber
      positions.push(x, y, st.z)
      uvs.push((x + 2.0) * 0.8, v * 6)
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = s * cols + c
      const b = (s + 1) * cols + c
      const d = s * cols + (c + 1)
      const e = (s + 1) * cols + (c + 1)
      // Upward normal (+Y): (a -> b -> e) and (a -> e -> d)
      indices.push(a, b, e, a, e, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// ============================================================================
// 1. Floating Fish-Cage Village & `Ẩm Thực Làng Chài` — 4-Pass Sculpt
// ============================================================================

export function createFloatingFishCageVillageGroup(options?: {
  variant?: 'restaurant_raft' | 'cage_grid'
}): HeroObjectBuildResult {
  const variant = options?.variant ?? 'restaurant_raft'
  const root = new THREE.Group()
  root.name = `floating_fish_cage_village_${variant}`
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  // Pass 4 Harmonized Kazuo Oga Matte Gouache Materials
  const pontoonBlueMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.pontoonBlue,
    roughness: 0.78,
  })
  const steelFrameMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.steelBlueGrey,
    roughness: 0.8,
    metalness: 0.06,
  })
  const deckTimberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.warmTimber,
    map: getWeatheredDeckPlankTexture(4, 4),
    roughness: 0.86,
  })
  const darkTimberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.darkStiltTimber,
    roughness: 0.88,
  })
  const bambooMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    roughness: 0.84,
  })
  const bambooWeaveMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    map: getBambooBasketTexture(3, 2),
    roughness: 0.86,
    side: THREE.DoubleSide,
  })
  const netMeshMat = createGouacheMaterial({
    color: '#2d523d',
    map: getAquacultureNetTexture(5, 3),
    roughness: 0.9,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
  })
  const clayRoofMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.terracottaRoof,
    map: getClayRoofTexture(5, 3),
    roughness: 0.83,
  })
  const thatchMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.palmThatch,
    roughness: 0.91,
  })
  const lanternAmberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    emissive: '#f7ac3c',
    emissiveIntensity: 1.05,
    roughness: 0.76,
  })
  nocturnalMaterials.push(lanternAmberMat)

  // Layout:
  // z = -8.2m .. -1.0m : Floating Restaurant Deck (`Ẩm Thực Làng Chài`) or Watchman Raft
  // z = -1.0m .. +9.6m : 3 × 2 = 6 Open-Water Square Fish Pens (each 4.2m × 4.2m with 0.85m catwalk corridors)
  const cageCols = 3
  const cageRows = 2
  const penInner = 3.8
  const walkwayW = 0.88
  const pitch = penInner + walkwayW // 4.68m
  const gridTotalW = cageCols * pitch + walkwayW // 14.92m
  const gridStartZ = -0.8
  const gridTotalD = cageRows * pitch + walkwayW // 10.24m
  const deckTopY = 0.36

  // --------------------------------------------------------------------------
  // 1. `hdpePontoonBarrels`: Buoyant Blue HDPE Drums (`y = 0m` waterline)
  // --------------------------------------------------------------------------
  const hdpePontoonBarrels = new THREE.Group()
  hdpePontoonBarrels.name = 'hdpePontoonBarrels'
  namedNodes.hdpePontoonBarrels = hdpePontoonBarrels
  root.add(hdpePontoonBarrels)

  const barrelPositions: [number, number, number][] = []
  // Under longitudinal catwalks (4 lines along X)
  for (let ix = 0; ix <= cageCols; ix++) {
    const wx = -gridTotalW * 0.5 + walkwayW * 0.5 + ix * pitch
    for (let bz = gridStartZ + 0.8; bz <= gridStartZ + gridTotalD - 0.6; bz += 1.65) {
      barrelPositions.push([wx, 0.02, bz])
    }
  }
  // Under transverse catwalks (3 lines along Z)
  for (let iz = 0; iz <= cageRows; iz++) {
    const wz = gridStartZ + walkwayW * 0.5 + iz * pitch
    for (let ic = 0; ic < cageCols; ic++) {
      const cx = -gridTotalW * 0.5 + walkwayW + ic * pitch + penInner * 0.5
      barrelPositions.push([cx - 0.95, 0.02, wz])
      barrelPositions.push([cx + 0.95, 0.02, wz])
    }
  }
  // Under floating dining house raft (`z = -7.8m .. -1.2m`)
  const houseW = variant === 'restaurant_raft' ? 11.4 : 5.6
  const houseD = variant === 'restaurant_raft' ? 6.8 : 4.2
  const houseCenterZ = gridStartZ - houseD * 0.5 - 0.15
  for (let hx = -houseW * 0.45; hx <= houseW * 0.45 + 0.01; hx += 1.85) {
    for (let hz = houseCenterZ - houseD * 0.4; hz <= houseCenterZ + houseD * 0.4 + 0.01; hz += 1.75) {
      barrelPositions.push([hx, 0.02, hz])
    }
  }

  const barrelGeo = createPontoonBarrelGeometry(0.28, 0.9)
  const barrelInst = new THREE.InstancedMesh(barrelGeo, pontoonBlueMat, barrelPositions.length)
  const bDummy = new THREE.Object3D()
  for (let i = 0; i < barrelPositions.length; i++) {
    const [bx, by, bz] = barrelPositions[i]
    bDummy.position.set(bx, by, bz)
    bDummy.rotation.set(0, i % 2 === 0 ? 0 : Math.PI * 0.5, 0)
    bDummy.updateMatrix()
    barrelInst.setMatrixAt(i, bDummy.matrix)
  }
  barrelInst.instanceMatrix.needsUpdate = true
  hdpePontoonBarrels.add(barrelInst)

  // --------------------------------------------------------------------------
  // 2. `catwalkPlankGrid`: Timber & Lashed-Bamboo Catwalks Framing 6 Open Fish Pens
  // --------------------------------------------------------------------------
  const catwalkPlankGrid = new THREE.Group()
  catwalkPlankGrid.name = 'catwalkPlankGrid'
  namedNodes.catwalkPlankGrid = catwalkPlankGrid
  root.add(catwalkPlankGrid)

  // Longitudinal walkways (running along Z)
  for (let ix = 0; ix <= cageCols; ix++) {
    const wx = -gridTotalW * 0.5 + walkwayW * 0.5 + ix * pitch
    const steelRail = new THREE.Mesh(
      new THREE.BoxGeometry(walkwayW - 0.12, 0.1, gridTotalD),
      steelFrameMat,
    )
    steelRail.position.set(wx, deckTopY - 0.09, gridStartZ + gridTotalD * 0.5)
    catwalkPlankGrid.add(steelRail)

    const plankWalk = new THREE.Mesh(
      new THREE.BoxGeometry(walkwayW, 0.065, gridTotalD),
      deckTimberMat,
    )
    plankWalk.position.set(wx, deckTopY, gridStartZ + gridTotalD * 0.5)
    catwalkPlankGrid.add(plankWalk)
  }

  // Transverse walkways (running along X between longitudinal strips)
  for (let iz = 0; iz <= cageRows; iz++) {
    const wz = gridStartZ + walkwayW * 0.5 + iz * pitch
    for (let ic = 0; ic < cageCols; ic++) {
      const segCenterX = -gridTotalW * 0.5 + walkwayW + ic * pitch + penInner * 0.5
      const steelCross = new THREE.Mesh(
        new THREE.BoxGeometry(penInner, 0.1, walkwayW - 0.12),
        steelFrameMat,
      )
      steelCross.position.set(segCenterX, deckTopY - 0.09, wz)
      catwalkPlankGrid.add(steelCross)

      const plankCross = new THREE.Mesh(
        new THREE.BoxGeometry(penInner + 0.06, 0.065, walkwayW),
        deckTimberMat,
      )
      plankCross.position.set(segCenterX, deckTopY, wz)
      catwalkPlankGrid.add(plankCross)
    }
  }

  // Lashed bamboo perimeter safety rails along outer edge of cage grid
  for (const sx of [-1, 1]) {
    const bRail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, gridTotalD, 7), bambooMat)
    bRail.rotation.x = Math.PI * 0.5
    bRail.position.set(sx * (gridTotalW * 0.5 - 0.1), deckTopY + 0.24, gridStartZ + gridTotalD * 0.5)
    catwalkPlankGrid.add(bRail)
  }

  // --------------------------------------------------------------------------
  // 3. `submergedAquacultureNets`: 6 Open-Top Mesh Fish Cages Dipping to y = -3.2m
  // --------------------------------------------------------------------------
  const submergedAquacultureNets = new THREE.Group()
  submergedAquacultureNets.name = 'submergedAquacultureNets'
  namedNodes.submergedAquacultureNets = submergedAquacultureNets
  root.add(submergedAquacultureNets)

  // Open-top tapered 4-wall + bottom mesh net bag geometry (`y = +0.48m` collar down to `y = -3.2m`)
  const netCollarTop = deckTopY + 0.18
  const netBottomY = -3.2
  const netH = netCollarTop - netBottomY
  const netWallGeo = new THREE.CylinderGeometry(
    (penInner - 0.18) * Math.SQRT1_2,
    (penInner - 0.55) * Math.SQRT1_2,
    netH,
    4,
    2,
    true,
  )
  netWallGeo.rotateY(Math.PI * 0.25)

  for (let iz = 0; iz < cageRows; iz++) {
    for (let ix = 0; ix < cageCols; ix++) {
      const penX = -gridTotalW * 0.5 + walkwayW + ix * pitch + penInner * 0.5
      const penZ = gridStartZ + walkwayW + iz * pitch + penInner * 0.5

      const netCage = new THREE.Mesh(netWallGeo, netMeshMat)
      netCage.position.set(penX, (netCollarTop + netBottomY) * 0.5, penZ)
      submergedAquacultureNets.add(netCage)

      // Bottom submerged net floor
      const netFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(penInner - 0.55, penInner - 0.55),
        netMeshMat,
      )
      netFloor.rotation.x = -Math.PI * 0.5
      netFloor.position.set(penX, netBottomY, penZ)
      submergedAquacultureNets.add(netFloor)

      // Above-deck galvanized net-tie collar pipes (`ref_03.jpg`)
      for (const s of [-1, 1]) {
        const collarX = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, penInner - 0.12, 6),
          steelFrameMat,
        )
        collarX.rotation.z = Math.PI * 0.5
        collarX.position.set(penX, netCollarTop, penZ + s * (penInner * 0.5 - 0.1))
        submergedAquacultureNets.add(collarX)

        const collarZ = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, penInner - 0.12, 6),
          steelFrameMat,
        )
        collarZ.rotation.x = Math.PI * 0.5
        collarZ.position.set(penX + s * (penInner * 0.5 - 0.1), netCollarTop, penZ)
        submergedAquacultureNets.add(collarZ)
      }
    }
  }

  // --------------------------------------------------------------------------
  // 4. `floatingDiningHouse`: Floating Tày-Style Hipped-Roof Restaurant / Watch House
  // --------------------------------------------------------------------------
  const floatingDiningHouse = new THREE.Group()
  floatingDiningHouse.name = 'floatingDiningHouse'
  namedNodes.floatingDiningHouse = floatingDiningHouse
  root.add(floatingDiningHouse)

  const houseDeck = new THREE.Mesh(
    new THREE.BoxGeometry(houseW + 0.6, 0.14, houseD + 0.6),
    deckTimberMat,
  )
  houseDeck.position.set(0, deckTopY + 0.02, houseCenterZ)
  floatingDiningHouse.add(houseDeck)

  const eaveY = deckTopY + (variant === 'restaurant_raft' ? 2.85 : 2.35)
  const postCols = variant === 'restaurant_raft' ? 4 : 2
  for (let px = 0; px < postCols; px++) {
    const xPos = -houseW * 0.44 + (px / (postCols - 1)) * (houseW * 0.88)
    for (const zPos of [houseCenterZ - houseD * 0.42, houseCenterZ + houseD * 0.42]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.12, eaveY - deckTopY, 8),
        darkTimberMat,
      )
      post.position.set(xPos, (eaveY + deckTopY) * 0.5, zPos)
      floatingDiningHouse.add(post)
    }
  }

  // Rear enclosed bamboo-weave kitchen & live-fish prep bay
  const kitchenW = houseW * 0.42
  const kitchenBox = new THREE.Mesh(
    new THREE.BoxGeometry(kitchenW, eaveY - deckTopY - 0.2, houseD * 0.65),
    bambooWeaveMat,
  )
  kitchenBox.position.set(-houseW * 0.22, (eaveY + deckTopY) * 0.5, houseCenterZ - houseD * 0.1)
  floatingDiningHouse.add(kitchenBox)

  // Warm glowing kitchen service window
  const serviceWindow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), lanternAmberMat)
  serviceWindow.position.set(-houseW * 0.22, deckTopY + 1.5, houseCenterZ + houseD * 0.23)
  floatingDiningHouse.add(serviceWindow)

  // Broad 4-sided hipped roof over floating house
  const houseRoofGeo = createHippedRoofGeometry(
    houseW + 2.1,
    houseD + 2.0,
    houseW * 0.52,
    variant === 'restaurant_raft' ? 2.15 : 1.55,
    0.2,
  )
  const houseRoof = new THREE.Mesh(
    houseRoofGeo,
    variant === 'restaurant_raft' ? clayRoofMat : thatchMat,
  )
  houseRoof.position.set(0, eaveY - 0.1, houseCenterZ)
  floatingDiningHouse.add(houseRoof)

  // Perimeter wooden veranda balustrade on the floating house
  const vRailTop = new THREE.Mesh(new THREE.BoxGeometry(houseW + 0.4, 0.07, 0.08), deckTimberMat)
  vRailTop.position.set(0, deckTopY + 0.84, houseCenterZ - houseD * 0.46)
  floatingDiningHouse.add(vRailTop)

  // --------------------------------------------------------------------------
  // 5. `langChaiSignboard`: 'ẨM THỰC LÀNG CHÀI TUẤN HOÀI' Sign & Warm Lanterns
  // --------------------------------------------------------------------------
  const langChaiSignboard = new THREE.Group()
  langChaiSignboard.name = 'langChaiSignboard'
  namedNodes.langChaiSignboard = langChaiSignboard
  root.add(langChaiSignboard)

  const signTitle = variant === 'restaurant_raft' ? 'ẨM THỰC LÀNG CHÀI' : 'BÈ CÁ LÒNG HỒ'
  const signSub = variant === 'restaurant_raft' ? 'TUẤN HOÀI • HỒ NA HANG' : 'THỦY ĐIỆN NA HANG'
  const signMat = createGouacheMaterial({
    color: '#ffffff',
    map: getWaterfrontSignTexture(signTitle, signSub, '#4c3220', '#fbf0da', '#f6b94d'),
    roughness: 0.79,
  })
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(variant === 'restaurant_raft' ? 3.8 : 2.6, 0.92, 0.1),
    signMat,
  )
  signMesh.position.set(0, eaveY + 0.12, houseCenterZ + houseD * 0.5 + 0.25)
  langChaiSignboard.add(signMesh)

  for (const lx of [-2.3, 0, 2.3]) {
    if (variant !== 'restaurant_raft' && lx !== 0) continue
    const hLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.36, 10), lanternAmberMat)
    hLantern.position.set(lx, eaveY - 0.28, houseCenterZ + houseD * 0.48)
    langChaiSignboard.add(hLantern)
  }

  // --------------------------------------------------------------------------
  // 6. `diningVerandaTables`: Open-Air Floating Dining Tables & Stools
  // --------------------------------------------------------------------------
  const diningVerandaTables = new THREE.Group()
  diningVerandaTables.name = 'diningVerandaTables'
  namedNodes.diningVerandaTables = diningVerandaTables
  root.add(diningVerandaTables)

  const tableXs = variant === 'restaurant_raft' ? [1.2, 3.6] : [1.2]
  for (const tx of tableXs) {
    const tbl = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 0.95), deckTimberMat)
    tbl.position.set(tx, deckTopY + 0.72, houseCenterZ + 0.35)
    diningVerandaTables.add(tbl)

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.68, 8), darkTimberMat)
    leg.position.set(tx, deckTopY + 0.36, houseCenterZ + 0.35)
    diningVerandaTables.add(leg)

    for (const sz of [-0.72, 0.72]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.32), deckTimberMat)
      bench.position.set(tx, deckTopY + 0.44, houseCenterZ + 0.35 + sz)
      diningVerandaTables.add(bench)
    }
  }

  // --------------------------------------------------------------------------
  // 7. `hangingBambooFishTraps`: Conical Bamboo `nơm cá` Traps & Coiled Ropes
  // --------------------------------------------------------------------------
  const hangingBambooFishTraps = new THREE.Group()
  hangingBambooFishTraps.name = 'hangingBambooFishTraps'
  namedNodes.hangingBambooFishTraps = hangingBambooFishTraps
  root.add(hangingBambooFishTraps)

  const trapGeo = createBambooFishTrapGeometry(1.0)
  for (let t = 0; t < 4; t++) {
    const trap = new THREE.Mesh(trapGeo, bambooWeaveMat)
    trap.position.set(
      -houseW * 0.44 + t * 0.72,
      eaveY - 0.85 - (t % 2) * 0.16,
      houseCenterZ + houseD * 0.46,
    )
    trap.rotation.z = (t % 2 === 0 ? 1 : -1) * 0.16
    hangingBambooFishTraps.add(trap)
  }

  // Coiled aquaculture hawser rope on catwalk corner
  const ropeCoil = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.075, 8, 16), bambooMat)
  ropeCoil.rotation.x = Math.PI * 0.5
  ropeCoil.position.set(gridTotalW * 0.5 - 0.45, deckTopY + 0.1, gridStartZ + 0.5)
  hangingBambooFishTraps.add(ropeCoil)

  // --------------------------------------------------------------------------
  // 8. `netLiftingWinch`: Timber A-Frame Rope-Drum Winch (`trục tời kéo lưới`, ref_03)
  // --------------------------------------------------------------------------
  const netLiftingWinch = new THREE.Group()
  netLiftingWinch.name = 'netLiftingWinch'
  namedNodes.netLiftingWinch = netLiftingWinch
  root.add(netLiftingWinch)

  const winchX = -gridTotalW * 0.5 + walkwayW * 0.5
  const winchZ = gridStartZ + pitch
  for (const dz of [-0.42, 0.42]) {
    const legA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.08, 0.08), darkTimberMat)
    legA.position.set(winchX - 0.16, deckTopY + 0.52, winchZ + dz)
    legA.rotation.z = -0.22
    netLiftingWinch.add(legA)

    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.08, 0.08), darkTimberMat)
    legB.position.set(winchX + 0.16, deckTopY + 0.52, winchZ + dz)
    legB.rotation.z = 0.22
    netLiftingWinch.add(legB)
  }
  const ropeDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.82, 12), bambooMat)
  ropeDrum.rotation.x = Math.PI * 0.5
  ropeDrum.position.set(winchX, deckTopY + 0.92, winchZ)
  netLiftingWinch.add(ropeDrum)

  // Fish-feed barrels beside the catwalk
  for (let fb = 0; fb < 2; fb++) {
    const feedDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.68, 10), pontoonBlueMat)
    feedDrum.position.set(winchX, deckTopY + 0.36, winchZ + 1.15 + fb * 0.62)
    netLiftingWinch.add(feedDrum)
  }

  // --------------------------------------------------------------------------
  // 9. `articulatedGangplank`: Shoreward Timber & Bamboo Gangplank + Solar Mast Lamp
  // --------------------------------------------------------------------------
  const articulatedGangplank = new THREE.Group()
  articulatedGangplank.name = 'articulatedGangplank'
  namedNodes.articulatedGangplank = articulatedGangplank
  root.add(articulatedGangplank)

  const gangLen = 5.4
  const gangStartZ = houseCenterZ - houseD * 0.5
  const gangPlank = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.1, gangLen), deckTimberMat)
  gangPlank.position.set(1.8, deckTopY + 0.28, gangStartZ - gangLen * 0.5 + 0.2)
  gangPlank.rotation.x = -0.09
  articulatedGangplank.add(gangPlank)

  for (const sx of [-0.62, 0.62]) {
    const gRail = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, gangLen, 7), bambooMat)
    gRail.rotation.x = Math.PI * 0.5 - 0.09
    gRail.position.set(1.8 + sx, deckTopY + 1.08, gangStartZ - gangLen * 0.5 + 0.2)
    articulatedGangplank.add(gRail)
  }

  // Tall catwalk navigation/solar mast lantern (`ref_01.jpg`)
  const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 3.6, 8), steelFrameMat)
  mastPole.position.set(0, deckTopY + 1.8, gridStartZ + gridTotalD - 0.45)
  articulatedGangplank.add(mastPole)

  const mastLantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), lanternAmberMat)
  mastLantern.position.set(0, deckTopY + 3.65, gridStartZ + gridTotalD - 0.45)
  articulatedGangplank.add(mastLantern)
  namedNodes.lanternGlow = mastLantern

  const doorwaySocket = new THREE.Group()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(1.8, deckTopY + 0.52, gangStartZ - gangLen + 0.3)
  root.add(doorwaySocket)
  namedNodes.doorwaySocket = doorwaySocket

  enableShadows(root)
  hydrateAaaLandmarkGroup(
    root,
    variant === 'cage_grid' ? 'floating_fish_raft.glb' : 'floating_restaurant_raft.glb'
  )

  return {
    spec: FLOATING_VILLAGE_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials,
  }
}

// ============================================================================
// 2. `Thuyền Du Lịch Hào Nam` Na Hang Tour Boat & Wooden Sampan — 4-Pass Sculpt
// ============================================================================

function createFivePointStarGeometry(outerR: number, innerR: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR
    const angle = (i * Math.PI) / 5 - Math.PI * 0.5
    const x = Math.cos(angle) * r
    const y = -Math.sin(angle) * r
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
}

const _boatCoalesceMatCacheByUniforms = new WeakMap<
  GhibliShaderUniforms,
  Map<string, THREE.MeshStandardMaterial>
>()
const _boatFallbackCoalesceMatCache = new Map<string, THREE.MeshStandardMaterial>()

function getBoatCoalesceMatCache(
  sharedUniforms?: GhibliShaderUniforms,
): Map<string, THREE.MeshStandardMaterial> {
  if (!sharedUniforms) return _boatFallbackCoalesceMatCache
  let cache = _boatCoalesceMatCacheByUniforms.get(sharedUniforms)
  if (!cache) {
    cache = new Map()
    _boatCoalesceMatCacheByUniforms.set(sharedUniforms, cache)
  }
  return cache
}

function createSeatedBoatCrewRig(
  role: 'sampan_boatman' | 'cruiser_skipper' | 'cruiser_guest',
  seed: number,
  sharedUniforms?: GhibliShaderUniforms,
) {
  const spec: GhibliCharacterSpec =
    role === 'cruiser_skipper'
      ? {
          stature: 'average',
          heightM: 1.68,
          bodyBuild: 'athletic',
          widthScale: 1.0,
          face: {
            skinTone: '#e2b793',
            irisColor: '#2c2019',
            blushColor: '#dc8d7b',
            expression: 'warm_smile',
            eyeShape: 'round_warm',
            browArch: 'soft_arch',
            noseProfile: 'broad_warm',
            ageCharacter: 'adult',
            earrings: 'none',
            glasses: 'none',
            facialHair: 'none',
          },
          hairStyle: 'cropped_neat',
          hairColor: '#1e1c22',
          headgear: 'non_la_conical',
          headgearColor: '#dcc48b',
          attire: {
            style: 'skipper_life_vest',
            primaryColor: '#36557e',
            secondaryColor: '#d96230',
            accentColor: '#f0b842',
            trouserColor: '#283850',
            shoeColor: '#3d2d24',
          },
          heldProp: 'none',
        }
      : role === 'sampan_boatman'
        ? {
            stature: 'average',
            heightM: 1.65,
            bodyBuild: 'slender',
            widthScale: 1.0,
            face: {
              skinTone: '#dfb38e',
              irisColor: '#2c2019',
              blushColor: '#dd8e7c',
              expression: 'serene',
              eyeShape: 'wise_narrow',
              browArch: 'kind_droop',
              noseProfile: 'broad_warm',
              ageCharacter: 'elder',
              earrings: 'none',
              glasses: 'none',
              facialHair: 'wispy_beard',
            },
            hairStyle: 'elder_silver_bun',
            hairColor: '#b8bcc4',
            headgear: 'non_la_conical',
            headgearColor: '#d9c088',
            attire: {
              style: 'river_fisher_shirt',
              primaryColor: '#344f76',
              secondaryColor: '#b84b36',
              accentColor: '#d9ad54',
              trouserColor: '#25354c',
              shoeColor: '#483428',
            },
            heldProp: 'none',
          }
        : {
            stature: 'average',
            heightM: 1.6,
            bodyBuild: 'slender',
            widthScale: 0.96,
            face: {
              skinTone: '#ecc5a8',
              irisColor: '#33241c',
              blushColor: '#e59484',
              expression: 'cheerful',
              eyeShape: 'almond_gentle',
              browArch: 'soft_arch',
              noseProfile: 'straight_bridge',
              ageCharacter: 'adult',
              earrings: 'silver_hoop',
              glasses: 'none',
              facialHair: 'none',
            },
            hairStyle: 'tay_chignon_bun',
            hairColor: '#1f1d24',
            headgear: 'non_la_conical',
            headgearColor: '#dfd09c',
            attire: {
              style: 'tay_cham_indigo_tunic',
              primaryColor: '#35527a',
              secondaryColor: '#c44638',
              accentColor: '#e2b54d',
              trouserColor: '#263752',
              shoeColor: '#3b2b26',
            },
            heldProp: 'none',
          }

  const rig = assembleCharacterInStudio(spec, {
    id: `boat_crew_${role}_${seed}`,
    dioramaScale: 0.94,
    seatedPose: true,
    seed,
    sharedUniforms,
  })
  if (role === 'sampan_boatman') {
    rig.thoracicGroup.rotation.x = 0.14
    rig.shoulderL.rotation.set(-0.82, 0.24, 0.18)
    rig.elbowL.rotation.x = -0.58
    rig.shoulderR.rotation.set(-0.82, -0.24, -0.18)
    rig.elbowR.rotation.x = -0.58
    applyInitialHandGripPose(rig, 'cylindrical_grip', 'cylindrical_grip')
  } else if (role === 'cruiser_skipper') {
    rig.thoracicGroup.rotation.x = 0.08
    rig.shoulderL.rotation.set(-0.92, 0.2, 0.14)
    rig.elbowL.rotation.x = -0.52
    rig.shoulderR.rotation.set(-0.92, -0.2, -0.14)
    rig.elbowR.rotation.x = -0.52
    applyInitialHandGripPose(rig, 'cylindrical_grip', 'cylindrical_grip')
  } else {
    rig.thoracicGroup.rotation.x = 0.04
    rig.headPivot.rotation.y = 0.24
    rig.shoulderL.rotation.set(-0.36, 0.12, -0.12)
    rig.elbowL.rotation.x = -0.78
    rig.shoulderR.rotation.set(-0.32, -0.12, 0.12)
    rig.elbowR.rotation.x = -0.72
    applyInitialHandGripPose(rig, 'relaxed_open', 'relaxed_open')
  }
  // Seated boat crew are static relative to the hull pivot — coalesce their ~55-75 studio meshes
  // into ~3-5 role/weave-preserving draw calls while keeping 100% identical geometry & textiles!
  const replacedGeos = new Set<THREE.BufferGeometry>()
  coalesceStaticGouacheLeafMeshes(rig.root, {
    flattenStaticSubtree: true,
    sharedUniforms,
    sharedMaterialCache: getBoatCoalesceMatCache(sharedUniforms),
    protectedMaterials: new Set<THREE.Material>(rig.nocturnalMaterials),
    bakeLowEmissive: true,
    mergeFrontWithDoubleSide: true,
    pruneEmptyGroups: true,
    replacedGeometries: replacedGeos,
  })
  replacedGeos.forEach((g) => g.dispose())
  return rig
}

export function createNaHangTourBoatGroup(options?: {
  variant?: 'hao_nam_cruiser' | 'wooden_sampan'
  sharedUniforms?: GhibliShaderUniforms
  /** Set true when caller (e.g. `KineticCorridors`) manages its own AAA boat GLB hydration & animation controller. */
  skipInternalAaaHydration?: boolean
}): HeroObjectBuildResult {
  const variant = options?.variant ?? 'hao_nam_cruiser'
  const sharedUniforms = options?.sharedUniforms
  const skipInternalAaaHydration = Boolean(options?.skipInternalAaaHydration)
  const root = new THREE.Group()
  root.name = `na_hang_tour_boat_${variant}`
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  // Hull pivot group so Phase 5 watercraft spline motion can gently roll/pitch `boatHull`
  const boatHull = new THREE.Group()
  boatHull.name = 'boatHull'
  namedNodes.boatHull = boatHull
  root.add(boatHull)

  // Shared Ghibli Matte Gouache Materials
  const creamHullMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.tourBoatCream,
    roughness: 0.78,
    side: THREE.DoubleSide,
  })
  const tealTrimMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.tourBoatTealTrim,
    roughness: 0.78,
    side: THREE.DoubleSide,
  })
  const terracottaTrimMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.terracottaRoof,
    roughness: 0.8,
    side: THREE.DoubleSide,
  })
  const warmTimberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.warmTimber,
    map: getWeatheredDeckPlankTexture(3, 4),
    roughness: 0.84,
    side: THREE.DoubleSide,
  })
  const darkTimberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.darkStiltTimber,
    roughness: 0.87,
    side: THREE.DoubleSide,
  })
  const bambooWeaveMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    map: getBambooBasketTexture(4, 2),
    roughness: 0.86,
    side: THREE.DoubleSide,
  })
  const canvasCurtainMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.ochreShoulder,
    roughness: 0.88,
  })
  const lifebuoyOrangeMat = createGouacheMaterial({
    color: '#d96230',
    roughness: 0.78,
  })
  const tireRubberMat = createGouacheMaterial({
    color: '#2e353d',
    roughness: 0.9,
  })
  const flagRedMat = createGouacheMaterial({
    color: '#c9382e',
    roughness: 0.82,
    side: THREE.DoubleSide,
  })
  const flagStarGoldMat = createGouacheMaterial({
    color: '#f5c242',
    roughness: 0.78,
  })
  const cabinGlowMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    emissive: '#f7ad3b',
    emissiveIntensity: 0.95,
    roughness: 0.75,
  })
  nocturnalMaterials.push(cabinGlowMat)

  // ==========================================================================
  // Variant B: Traditional Wooden River Sampan (`wooden_sampan`, ~8.4m × 1.68m)
  // ==========================================================================
  if (variant === 'wooden_sampan') {
    const sampanStations: HullStation[] = [
      { z: -4.2, halfBeamDeck: 0.18, halfBeamChine: 0.08, keelY: 0.28, chineY: 0.36, deckY: 0.68 },
      { z: -3.4, halfBeamDeck: 0.56, halfBeamChine: 0.36, keelY: -0.18, chineY: -0.02, deckY: 0.48 },
      { z: -1.8, halfBeamDeck: 0.82, halfBeamChine: 0.62, keelY: -0.32, chineY: -0.14, deckY: 0.4 },
      { z: 0.0, halfBeamDeck: 0.85, halfBeamChine: 0.66, keelY: -0.34, chineY: -0.15, deckY: 0.38 },
      { z: 1.8, halfBeamDeck: 0.8, halfBeamChine: 0.58, keelY: -0.31, chineY: -0.12, deckY: 0.42 },
      { z: 3.3, halfBeamDeck: 0.48, halfBeamChine: 0.28, keelY: -0.12, chineY: 0.04, deckY: 0.54 },
      { z: 4.25, halfBeamDeck: 0.06, halfBeamChine: 0.02, keelY: 0.38, chineY: 0.48, deckY: 0.76 },
    ]

    const flaredDisplacementHull = new THREE.Group()
    flaredDisplacementHull.name = 'flaredDisplacementHull'
    namedNodes.flaredDisplacementHull = flaredDisplacementHull
    boatHull.add(flaredDisplacementHull)

    const hullMesh = new THREE.Mesh(createLoftedBoatHullGeometry(sampanStations), darkTimberMat)
    flaredDisplacementHull.add(hullMesh)

    const tealWaterline = new THREE.Mesh(
      createLoftedBoatHullGeometry(sampanStations, -0.35, 0.06),
      tealTrimMat,
    )
    tealWaterline.scale.set(1.01, 1.0, 1.002)
    flaredDisplacementHull.add(tealWaterline)

    const floorDeck = new THREE.Mesh(
      createLoftedHullDeckGeometry(sampanStations, 0.14, -0.12),
      warmTimberMat,
    )
    flaredDisplacementHull.add(floorDeck)

    // Arched woven-bamboo `mui thuyền` tunnel canopy (`archedSunCanopy`)
    const archedSunCanopy = new THREE.Group()
    archedSunCanopy.name = 'archedSunCanopy'
    namedNodes.archedSunCanopy = archedSunCanopy
    boatHull.add(archedSunCanopy)

    const canopyGeo = new THREE.CylinderGeometry(0.84, 0.84, 3.1, 12, 1, true, 0, Math.PI)
    canopyGeo.rotateZ(Math.PI * 0.5)
    canopyGeo.rotateY(Math.PI * 0.5)
    const canopyMesh = new THREE.Mesh(canopyGeo, bambooWeaveMat)
    canopyMesh.position.set(0, 0.38, -0.15)
    canopyMesh.scale.set(0.98, 1.08, 1.0)
    archedSunCanopy.add(canopyMesh)

    // Passenger thwarts & wooden oars (`passengerSaloonDeck`)
    const passengerSaloonDeck = new THREE.Group()
    passengerSaloonDeck.name = 'passengerSaloonDeck'
    namedNodes.passengerSaloonDeck = passengerSaloonDeck
    boatHull.add(passengerSaloonDeck)

    for (const tz of [-2.1, -0.7, 0.8, 2.0]) {
      const thwart = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.055, 0.28), warmTimberMat)
      thwart.position.set(0, 0.34, tz)
      passengerSaloonDeck.add(thwart)
    }
    for (const s of [-1, 1]) {
      const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 3.2, 7), warmTimberMat)
      oar.rotation.x = Math.PI * 0.48
      oar.rotation.z = s * 0.14
      oar.position.set(s * 0.74, 0.48, 0.4)
      passengerSaloonDeck.add(oar)
    }

    // Seated Nón lá sampan boatman/rower on the aft thwart so sampans are lively manned vessels
    const sampanBoatman = createSeatedBoatCrewRig('sampan_boatman', 401, sharedUniforms)
    const boatmanPelvisY = sampanBoatman.pelvisGroup.position.y * sampanBoatman.dioramaScale
    sampanBoatman.root.name = 'sampanBoatmanCrew'
    sampanBoatman.root.position.set(0, 0.37 - boatmanPelvisY + 0.05, -2.08)
    passengerSaloonDeck.add(sampanBoatman.root)
    namedNodes.boatCrew = sampanBoatman.root
    nocturnalMaterials.push(...sampanBoatman.nocturnalMaterials)

    // Bow mooring post, bamboo fish creel & warm bow lantern
    const bowForedeckAndBollard = new THREE.Group()
    bowForedeckAndBollard.name = 'bowForedeckAndBollard'
    namedNodes.bowForedeckAndBollard = bowForedeckAndBollard
    boatHull.add(bowForedeckAndBollard)

    const bowLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.24, 8), cabinGlowMat)
    bowLantern.position.set(0, 0.94, 3.65)
    bowForedeckAndBollard.add(bowLantern)
    namedNodes.lanternGlow = bowLantern

    const creel = new THREE.Mesh(createBambooFishTrapGeometry(0.75), bambooWeaveMat)
    creel.position.set(0.22, 0.28, 2.55)
    bowForedeckAndBollard.add(creel)

    // Small bamboo flagstaff at stern (`flagNode`)
    const flagNode = new THREE.Group()
    flagNode.name = 'flagNode'
    flagNode.position.set(0, 1.38, -3.75)
    boatHull.add(flagNode)
    namedNodes.flagNode = flagNode

    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.05, 6), warmTimberMat)
    staff.position.set(0, -0.35, 0)
    flagNode.add(staff)

    const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.36), flagRedMat)
    pennant.position.set(0, 0.0, -0.28)
    pennant.rotation.y = Math.PI * 0.5
    flagNode.add(pennant)

    // Ensure remaining spec keys exist cleanly on sampan variant
    for (const emptyKey of [
      'wheelhouseCabin',
      'rolledWeatherCurtains',
      'orangeLifebuoys',
      'hullTireFenders',
      'sternRudderAndWakeGuard',
    ]) {
      const g = new THREE.Group()
      g.name = emptyKey
      namedNodes[emptyKey] = g
      boatHull.add(g)
    }

    enableShadows(root)
    const sampanReplaced = new Set<THREE.BufferGeometry>()
    coalesceStaticGouacheLeafMeshes(boatHull, {
      excludeObjects: new Set<THREE.Object3D>([flagNode, bowLantern, sampanBoatman.root]),
      skipExcludedSubtrees: true,
      flattenStaticSubtree: true,
      sharedUniforms,
      sharedMaterialCache: getBoatCoalesceMatCache(sharedUniforms),
      protectedMaterials: new Set<THREE.Material>(nocturnalMaterials),
      bakeLowEmissive: true,
      mergeFrontWithDoubleSide: true,
      pruneEmptyGroups: false,
      replacedGeometries: sampanReplaced,
    })
    sampanReplaced.forEach((g) => g.dispose())
    if (!skipInternalAaaHydration) {
      hydrateAaaLandmarkGroup(root, 'boat_wooden_sampan.glb', {
        mountParent: boatHull,
        autoPlayMotion: 'idle',
        onHydrated: (glbClone) => {
          const isJsdomCrew =
            typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
          if (isJsdomCrew) return
          const rowerSocket = glbClone.getObjectByName('RowerSeatSocket')
          const boatmanAdapter = createVrmCharacterAdapter({
            spec: RED_DAO_HERO_SPEC,
            buildOptions: {
              id: 'moored_sampan_boatman',
              dioramaScale: 0.94,
              seed: 401,
              sharedUniforms,
            },
            assetUrl: resolveAaaCastGlbUrlForSpec(
              null,
              'sampan_boatman',
              'Sampan Boatman',
              GHIBLI_KIT_BASE_URL,
            ),
            expression: 'warm_smile',
            materialOptions: {
              sharedUniforms,
              enableOutlines: false,
            },
            seatedPosture: 'boat',
            castShadow: false,
          })
          if (rowerSocket) {
            boatmanAdapter.root.position.copy(rowerSocket.position)
            boatmanAdapter.root.position.y -= 0.34
            rowerSocket.parent?.add(boatmanAdapter.root)
          } else {
            boatmanAdapter.root.position.set(0, 0.14, -2.08)
            glbClone.add(boatmanAdapter.root)
          }
          const boatCrewMotion: StudioMotionParams = {
            stridePhaseRad: 0,
            gaitBlend: 0,
            elapsedSec: 0.5,
            dt: 1 / 60,
            gust: 0.2,
            activityPose: 'seated_rest',
            activityPhase: 0.5,
          }
          void boatmanAdapter.readyPromise.then(() => {
            boatmanAdapter.update(boatCrewMotion)
          })
          const existingCrew = root.userData.__aaaCrewAdapters as VrmCharacterAdapter[] | undefined
          if (existingCrew) {
            existingCrew.push(boatmanAdapter)
          } else {
            root.userData.__aaaCrewAdapters = [boatmanAdapter]
          }
        },
      })
    }
    return {
      spec: NA_HANG_BOAT_SCULPT_SPEC,
      group: root,
      namedNodes,
      nocturnalMaterials,
    }
  }

  // ==========================================================================
  // Variant A: `Thuyền Du Lịch Hào Nam` Na Hang Reservoir Cruiser (~18.6m × 3.8m)
  // Reconstructed directly from ref_04.jpg & ref_05.jpg!
  // ==========================================================================
  const cruiserStations: HullStation[] = [
    { z: -9.1, halfBeamDeck: 1.52, halfBeamChine: 1.28, keelY: -0.62, chineY: -0.28, deckY: 0.88 },
    { z: -7.6, halfBeamDeck: 1.74, halfBeamChine: 1.48, keelY: -0.78, chineY: -0.4, deckY: 0.84 },
    { z: -5.0, halfBeamDeck: 1.84, halfBeamChine: 1.58, keelY: -0.84, chineY: -0.44, deckY: 0.82 },
    { z: -2.0, halfBeamDeck: 1.88, halfBeamChine: 1.62, keelY: -0.85, chineY: -0.45, deckY: 0.82 },
    { z: 1.2, halfBeamDeck: 1.88, halfBeamChine: 1.6, keelY: -0.84, chineY: -0.44, deckY: 0.84 },
    { z: 4.0, halfBeamDeck: 1.78, halfBeamChine: 1.42, keelY: -0.78, chineY: -0.38, deckY: 0.9 },
    { z: 6.2, halfBeamDeck: 1.42, halfBeamChine: 0.96, keelY: -0.58, chineY: -0.2, deckY: 1.0 },
    { z: 7.9, halfBeamDeck: 0.78, halfBeamChine: 0.38, keelY: -0.22, chineY: 0.08, deckY: 1.1 },
    { z: 9.25, halfBeamDeck: 0.05, halfBeamChine: 0.02, keelY: 0.42, chineY: 0.68, deckY: 1.22 },
  ]

  // 1. `flaredDisplacementHull`: Swept/lofted cream hull (`#efe8d8`) + teal waterline & rub-rail (`#2d7278`)
  const flaredDisplacementHull = new THREE.Group()
  flaredDisplacementHull.name = 'flaredDisplacementHull'
  namedNodes.flaredDisplacementHull = flaredDisplacementHull
  boatHull.add(flaredDisplacementHull)

  const mainCreamHull = new THREE.Mesh(createLoftedBoatHullGeometry(cruiserStations), creamHullMat)
  flaredDisplacementHull.add(mainCreamHull)

  // Teal-indigo lower hull & boot-top waterline stripe (`y = -0.86m .. +0.14m`)
  const lowerTealHull = new THREE.Mesh(
    createLoftedBoatHullGeometry(cruiserStations, -0.86, 0.14),
    tealTrimMat,
  )
  lowerTealHull.scale.set(1.008, 1.0, 1.002)
  flaredDisplacementHull.add(lowerTealHull)

  // Terracotta-red sheer gunwale rub-rail band (`ref_04.jpg`)
  const gunwaleBand = new THREE.Mesh(
    createLoftedBoatHullGeometry(cruiserStations, 0.74, 1.24),
    terracottaTrimMat,
  )
  gunwaleBand.scale.set(1.014, 1.0, 1.003)
  flaredDisplacementHull.add(gunwaleBand)

  // Cambered main deck surface matching the exact lofted sheerline
  const mainDeckMesh = new THREE.Mesh(
    createLoftedHullDeckGeometry(cruiserStations, 0.08, 0.06),
    warmTimberMat,
  )
  flaredDisplacementHull.add(mainDeckMesh)

  // 2. `bowForedeckAndBollard`: Pointed foredeck, twin-horn mooring bollard, coiled rope & bow rails
  const bowForedeckAndBollard = new THREE.Group()
  bowForedeckAndBollard.name = 'bowForedeckAndBollard'
  namedNodes.bowForedeckAndBollard = bowForedeckAndBollard
  boatHull.add(bowForedeckAndBollard)

  // Twin-horn cast mooring bollard (`z = +7.75m`, ref_04)
  const bollardBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.26), darkTimberMat)
  bollardBase.position.set(0, 1.08, 7.75)
  bowForedeckAndBollard.add(bollardBase)
  for (const bx of [-0.13, 0.13]) {
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.36, 8), terracottaTrimMat)
    horn.position.set(bx, 1.26, 7.75)
    bowForedeckAndBollard.add(horn)
  }
  const bollardCross = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.48, 8), terracottaTrimMat)
  bollardCross.rotation.z = Math.PI * 0.5
  bollardCross.position.set(0, 1.32, 7.75)
  bowForedeckAndBollard.add(bollardCross)

  // Coiled mooring hawser on foredeck
  const bowRope = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.065, 8, 16), bambooWeaveMat)
  bowRope.rotation.x = Math.PI * 0.5
  bowRope.position.set(0.42, 1.04, 6.85)
  bowForedeckAndBollard.add(bowRope)

  // Swept tubular cream bow guardrails (`z = +5.2m .. +8.6m`)
  for (const side of [-1, 1]) {
    const bowRailPts = [
      new THREE.Vector3(side * 1.62, 1.62, 4.8),
      new THREE.Vector3(side * 1.32, 1.68, 6.3),
      new THREE.Vector3(side * 0.72, 1.76, 7.9),
      new THREE.Vector3(side * 0.16, 1.84, 8.85),
    ]
    const railCurve = new THREE.CatmullRomCurve3(bowRailPts)
    const railTube = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 12, 0.032, 6, false), creamHullMat)
    bowForedeckAndBollard.add(railTube)

    for (const pt of bowRailPts) {
      const stanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6), creamHullMat)
      stanchion.position.set(pt.x, pt.y - 0.36, pt.z)
      bowForedeckAndBollard.add(stanchion)
    }
  }

  // 3. `passengerSaloonDeck`: Lower glazed passenger saloon + twin forward companionway stairs + upper benches
  const passengerSaloonDeck = new THREE.Group()
  passengerSaloonDeck.name = 'passengerSaloonDeck'
  namedNodes.passengerSaloonDeck = passengerSaloonDeck
  boatHull.add(passengerSaloonDeck)

  const saloonW = 3.08
  const saloonH = 1.48
  const saloonLen = 11.4 // z = -7.2m .. +4.2m
  const saloonCenterZ = -1.5
  const upperDeckY = 0.84 + saloonH // 2.32m

  // Cream saloon superstructure body
  const saloonBody = new THREE.Mesh(
    new THREE.BoxGeometry(saloonW, saloonH, saloonLen),
    creamHullMat,
  )
  saloonBody.position.set(0, 0.84 + saloonH * 0.5, saloonCenterZ)
  passengerSaloonDeck.add(saloonBody)

  // Teal trim stripe along saloon waist
  const saloonStripe = new THREE.Mesh(
    new THREE.BoxGeometry(saloonW + 0.05, 0.14, saloonLen + 0.05),
    tealTrimMat,
  )
  saloonStripe.position.set(0, 1.15, saloonCenterZ)
  passengerSaloonDeck.add(saloonStripe)

  // 7 rhythmic framed saloon windows per side with warm amber interior glow (`ref_04.jpg`)
  for (const side of [-1, 1]) {
    for (let w = 0; w < 7; w++) {
      const wz = -6.0 + w * 1.55
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 1.12), darkTimberMat)
      winFrame.position.set(side * (saloonW * 0.5 + 0.01), 1.72, wz)
      passengerSaloonDeck.add(winFrame)

      const winGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.56), cabinGlowMat)
      winGlow.rotation.y = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5
      winGlow.position.set(side * (saloonW * 0.5 + 0.055), 1.72, wz)
      passengerSaloonDeck.add(winGlow)
    }
  }

  // Twin symmetrical forward companionway stairs rising from foredeck to upper viewing deck (`ref_04.jpg`!)
  for (const side of [-1, 1]) {
    const stairGrp = new THREE.Group()
    stairGrp.position.set(side * 1.06, 0.9, 4.85)
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 1.78), terracottaTrimMat)
    ramp.position.set(0, saloonH * 0.5, -0.05)
    ramp.rotation.x = Math.atan2(saloonH, 1.45)
    stairGrp.add(ramp)
    passengerSaloonDeck.add(stairGrp)
  }

  // Upper promenade viewing deck + wooden passenger benches (`instanced-repetition`)
  const upperDeckPlank = new THREE.Mesh(
    new THREE.BoxGeometry(saloonW + 0.28, 0.1, saloonLen + 0.4),
    warmTimberMat,
  )
  upperDeckPlank.position.set(0, upperDeckY + 0.04, saloonCenterZ)
  passengerSaloonDeck.add(upperDeckPlank)

  // Upper deck perimeter safety railings
  for (const side of [-1, 1]) {
    const uRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, saloonLen + 0.2), creamHullMat)
    uRail.position.set(side * (saloonW * 0.5 + 0.08), upperDeckY + 0.86, saloonCenterZ)
    passengerSaloonDeck.add(uRail)

    for (let st = 0; st < 9; st++) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.82, 6), creamHullMat)
      post.position.set(
        side * (saloonW * 0.5 + 0.08),
        upperDeckY + 0.45,
        -7.0 + st * 1.4,
      )
      passengerSaloonDeck.add(post)
    }
  }

  // Instanced passenger viewing benches along upper deck aft of the forward wheelhouse (`z = -5.6m .. +0.2m`)
  const benchRows = 4
  const benchGeo = new THREE.BoxGeometry(0.95, 0.07, 0.42)
  const benchInst = new THREE.InstancedMesh(benchGeo, warmTimberMat, benchRows * 2)
  const bnDummy = new THREE.Object3D()
  let bnIdx = 0
  for (let r = 0; r < benchRows; r++) {
    for (const side of [-1, 1]) {
      bnDummy.position.set(side * 0.85, upperDeckY + 0.46, -5.0 + r * 1.55)
      bnDummy.updateMatrix()
      benchInst.setMatrixAt(bnIdx++, bnDummy.matrix)
    }
  }
  benchInst.instanceMatrix.needsUpdate = true
  passengerSaloonDeck.add(benchInst)

  // Seated Tày Nón lá sightseer on upper promenade bench enjoying the Na Hang karst vistas
  const cruiserGuest = createSeatedBoatCrewRig('cruiser_guest', 509, sharedUniforms)
  const guestPelvisY = cruiserGuest.pelvisGroup.position.y * cruiserGuest.dioramaScale
  cruiserGuest.root.name = 'cruiserSightseerPassenger'
  cruiserGuest.root.position.set(0.85, upperDeckY + 0.5 - guestPelvisY + 0.04, -1.9)
  cruiserGuest.root.rotation.y = -Math.PI * 0.35
  passengerSaloonDeck.add(cruiserGuest.root)
  nocturnalMaterials.push(...cruiserGuest.nocturnalMaterials)

  // 4. `wheelhouseCabin`: Raised Pilot Wheelhouse with Angled Forward Windshield (`sloped-prism`)
  const wheelhouseCabin = new THREE.Group()
  wheelhouseCabin.name = 'wheelhouseCabin'
  namedNodes.wheelhouseCabin = wheelhouseCabin
  boatHull.add(wheelhouseCabin)

  // Extrude across X (-1.18 .. +1.18): rotateY(-Math.PI * 0.5) maps shape +X -> +Z (bow-facing!)
  const whShape = new THREE.Shape()
  whShape.moveTo(-1.35, 0) // aft base (z = -1.35 local)
  whShape.lineTo(1.45, 0) // forward base (z = +1.45 local)
  whShape.lineTo(1.12, 1.46) // raked forward windshield top (z = +1.12 local)
  whShape.lineTo(-1.35, 1.46) // aft roof top
  whShape.closePath()
  const whGeo = new THREE.ExtrudeGeometry(whShape, { depth: 2.36, bevelEnabled: false })
  whGeo.rotateY(-Math.PI * 0.5)
  const whCenterZ = 2.15
  const whMesh = new THREE.Mesh(whGeo, creamHullMat)
  whMesh.position.set(1.18, upperDeckY + 0.08, whCenterZ)
  wheelhouseCabin.add(whMesh)

  // Teal waist trim around wheelhouse base
  const whTrim = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.14, 2.82), tealTrimMat)
  whTrim.position.set(0, upperDeckY + 0.22, whCenterZ + 0.04)
  wheelhouseCabin.add(whTrim)

  // Raked forward 3-pane pilot windshield flush on the bow-facing slope
  const slopeAngle = Math.atan2(1.45 - 1.12, 1.46) // ~0.222 rad backward lean
  const wsGroup = new THREE.Group()
  wsGroup.position.set(0, upperDeckY + 0.96, whCenterZ + 1.27)
  wsGroup.rotation.x = -slopeAngle
  const wsFrame = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.76, 0.06), darkTimberMat)
  wsGroup.add(wsFrame)
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 0.62), cabinGlowMat)
  windshield.position.z = 0.036
  wsGroup.add(windshield)
  for (const mx of [-0.64, 0.64]) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.66, 0.08), darkTimberMat)
    mullion.position.set(mx, 0, 0.02)
    wsGroup.add(mullion)
  }
  wheelhouseCabin.add(wsGroup)

  // Seated Nón lá cruiser skipper at the open aft-helm station + wooden ship's wheel
  const helmSeat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.42), warmTimberMat)
  helmSeat.position.set(0, upperDeckY + 0.56, whCenterZ - 1.56)
  const helmPost = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.52, 8), darkTimberMat)
  helmPost.position.set(0, upperDeckY + 0.3, whCenterZ - 1.56)
  const helmWheel = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 8, 16), darkTimberMat)
  helmWheel.position.set(0, upperDeckY + 0.96, whCenterZ - 1.08)
  helmWheel.rotation.x = 0.25
  wheelhouseCabin.add(helmSeat, helmPost, helmWheel)

  const cruiserSkipper = createSeatedBoatCrewRig('cruiser_skipper', 503, sharedUniforms)
  const skipperPelvisY = cruiserSkipper.pelvisGroup.position.y * cruiserSkipper.dioramaScale
  cruiserSkipper.root.name = 'cruiserSkipperCrew'
  cruiserSkipper.root.position.set(0, upperDeckY + 0.6 - skipperPelvisY + 0.04, whCenterZ - 1.58)
  wheelhouseCabin.add(cruiserSkipper.root)
  namedNodes.boatCrew = cruiserSkipper.root
  nocturnalMaterials.push(...cruiserSkipper.nocturnalMaterials)

  // 5. `archedSunCanopy`: Cambered Sun-Canopy Roof & 'THUYỀN DU LỊCH HÀO NAM' Signboard
  const archedSunCanopy = new THREE.Group()
  archedSunCanopy.name = 'archedSunCanopy'
  namedNodes.archedSunCanopy = archedSunCanopy
  boatHull.add(archedSunCanopy)

  const canopyY = upperDeckY + 1.62
  const canopyLen = 10.6 // z = -6.2m .. +4.4m
  const canopyCenterZ = -0.9

  // Cambered curved-ribbon canopy shell
  const camberedArc = new THREE.CylinderGeometry(
    2.45,
    2.45,
    canopyLen,
    14,
    1,
    true,
    -Math.PI * 0.24,
    Math.PI * 0.48,
  )
  camberedArc.rotateX(Math.PI * 0.5)
  const canopyShell = new THREE.Mesh(camberedArc, creamHullMat)
  canopyShell.position.set(0, canopyY - 1.55, canopyCenterZ)
  archedSunCanopy.add(canopyShell)

  // Terracotta & teal fascia trim strips along canopy edges (`ref_04.jpg`)
  for (const side of [-1, 1]) {
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, canopyLen + 0.1), terracottaTrimMat)
    fascia.position.set(side * 1.66, canopyY + 0.18, canopyCenterZ)
    archedSunCanopy.add(fascia)

    // Angled canopy support stanchions
    for (const sz of [-5.8, -3.4, -1.0, 1.5, 3.9]) {
      const cPost = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 1.68, 8), tealTrimMat)
      cPost.position.set(side * 1.52, upperDeckY + 0.9, sz)
      cPost.rotation.z = -side * 0.06
      archedSunCanopy.add(cPost)
    }
  }

  // Forward rooftop signboard `'THUYỀN DU LỊCH HÀO NAM'` (`ref_04.jpg`)
  const boatSignMat = createGouacheMaterial({
    color: '#ffffff',
    map: getWaterfrontSignTexture('THUYỀN DU LỊCH HÀO NAM', 'LÒNG HỒ NA HANG • ĐT: 0978.864.112', '#efe8d8', '#b83b2b', '#2d7278'),
    roughness: 0.78,
  })
  const boatSign = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.66, 0.1), boatSignMat)
  boatSign.position.set(0, canopyY + 0.62, 4.15)
  archedSunCanopy.add(boatSign)

  // 6. `rolledWeatherCurtains`: Rolled Canvas Weather Curtains & Bamboo Eave Valance (`ref_05.jpg`)
  const rolledWeatherCurtains = new THREE.Group()
  rolledWeatherCurtains.name = 'rolledWeatherCurtains'
  namedNodes.rolledWeatherCurtains = rolledWeatherCurtains
  boatHull.add(rolledWeatherCurtains)

  for (const side of [-1, 1]) {
    for (let c = 0; c < 4; c++) {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 2.15, 8), canvasCurtainMat)
      roll.rotation.x = Math.PI * 0.5
      roll.position.set(side * 1.56, canopyY + 0.05, -4.6 + c * 2.4)
      rolledWeatherCurtains.add(roll)
    }
  }

  // 7. `orangeLifebuoys`: 4 Toroidal Rescue Lifebuoys on Upper Deck Rails (`ref_04.jpg`)
  const orangeLifebuoys = new THREE.Group()
  orangeLifebuoys.name = 'orangeLifebuoys'
  namedNodes.orangeLifebuoys = orangeLifebuoys
  boatHull.add(orangeLifebuoys)

  const buoyGeo = new THREE.TorusGeometry(0.28, 0.085, 10, 18)
  for (const side of [-1, 1]) {
    for (const bz of [-0.6, 2.4]) {
      const buoy = new THREE.Mesh(buoyGeo, lifebuoyOrangeMat)
      buoy.rotation.y = Math.PI * 0.5
      buoy.position.set(side * (saloonW * 0.5 + 0.16), upperDeckY + 0.52, bz)
      orangeLifebuoys.add(buoy)
    }
  }

  // 8. `hullTireFenders`: 6 Dark-Slate Rubber Tire Fenders Along Port & Starboard Gunwales (`ref_04.jpg`)
  const hullTireFenders = new THREE.Group()
  hullTireFenders.name = 'hullTireFenders'
  namedNodes.hullTireFenders = hullTireFenders
  boatHull.add(hullTireFenders)

  const tireGeo = new THREE.TorusGeometry(0.24, 0.095, 8, 14)
  for (const side of [-1, 1]) {
    for (const fz of [-4.6, -0.5, 3.6]) {
      const tire = new THREE.Mesh(tireGeo, tireRubberMat)
      tire.rotation.y = Math.PI * 0.5
      tire.position.set(side * 1.9, 0.46, fz)
      hullTireFenders.add(tire)
    }
  }

  // 9. `flagNode`: Forward Mast Pivot Flying Wavy Red Vietnamese Flag with Golden Star (`ref_04.jpg`)
  const mastBase = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 1.75, 8), creamHullMat)
  mastBase.position.set(0, canopyY + 1.18, 4.25)
  archedSunCanopy.add(mastBase)

  const flagNode = new THREE.Group()
  flagNode.name = 'flagNode'
  flagNode.position.set(0, canopyY + 1.88, 4.25)
  boatHull.add(flagNode)
  namedNodes.flagNode = flagNode

  // Curved-ribbon wavy flag geometry extending aft (-Z) from the halyard at z = 0
  const flagW = 1.05
  const flagH = 0.68
  const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 10, 4)
  flagGeo.rotateY(Math.PI * 0.5)
  const fPos = flagGeo.attributes.position
  for (let i = 0; i < fPos.count; i++) {
    const zLocal = fPos.getZ(i) - flagW * 0.5 // 0 at mast -> -flagW at trailing edge
    fPos.setZ(i, zLocal)
    const dist = Math.abs(zLocal) / flagW
    fPos.setX(i, Math.sin(dist * Math.PI * 2.2) * 0.09 * dist)
  }
  flagGeo.computeVertexNormals()
  const flagCloth = new THREE.Mesh(flagGeo, flagRedMat)
  flagNode.add(flagCloth)

  const starGeo = createFivePointStarGeometry(0.19, 0.076, 0.05)
  starGeo.rotateY(Math.PI * 0.5)
  const starMesh = new THREE.Mesh(starGeo, flagStarGoldMat)
  starMesh.position.set(-0.025, 0, -flagW * 0.48)
  flagNode.add(starMesh)

  // 10. `sternRudderAndWakeGuard`: Transom Boarding Step, Submerged Rudder & Stern Lantern
  const sternRudderAndWakeGuard = new THREE.Group()
  sternRudderAndWakeGuard.name = 'sternRudderAndWakeGuard'
  namedNodes.sternRudderAndWakeGuard = sternRudderAndWakeGuard
  boatHull.add(sternRudderAndWakeGuard)

  const swimStep = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 0.68), warmTimberMat)
  swimStep.position.set(0, 0.28, -9.38)
  sternRudderAndWakeGuard.add(swimStep)

  const rudderBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.58), tealTrimMat)
  rudderBlade.position.set(0, -0.52, -8.85)
  sternRudderAndWakeGuard.add(rudderBlade)

  const sternLantern = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), cabinGlowMat)
  sternLantern.position.set(0, upperDeckY + 0.96, -7.05)
  sternRudderAndWakeGuard.add(sternLantern)
  namedNodes.lanternGlow = sternLantern

  const doorwaySocket = new THREE.Group()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(1.75, 0.92, 4.9)
  boatHull.add(doorwaySocket)
  namedNodes.doorwaySocket = doorwaySocket

  enableShadows(root)
  const cruiserReplaced = new Set<THREE.BufferGeometry>()
  coalesceStaticGouacheLeafMeshes(boatHull, {
    excludeObjects: new Set<THREE.Object3D>([flagNode, sternLantern, cruiserSkipper.root, cruiserGuest.root]),
    skipExcludedSubtrees: true,
    flattenStaticSubtree: true,
    sharedUniforms,
    sharedMaterialCache: getBoatCoalesceMatCache(sharedUniforms),
    protectedMaterials: new Set<THREE.Material>(nocturnalMaterials),
    bakeLowEmissive: true,
    mergeFrontWithDoubleSide: true,
    pruneEmptyGroups: false,
    replacedGeometries: cruiserReplaced,
  })
  cruiserReplaced.forEach((g) => g.dispose())
  if (!skipInternalAaaHydration) {
    hydrateAaaLandmarkGroup(root, 'boat_hao_nam_cruiser.glb', {
      mountParent: boatHull,
      autoPlayMotion: 'idle',
      onHydrated: (glbClone) => {
        const isJsdomCrew =
          typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')
        if (isJsdomCrew) return
        const helmSocket = glbClone.getObjectByName('CaptainHelmSocket')
        const skipperAdapter = createVrmCharacterAdapter({
          spec: RED_DAO_HERO_SPEC,
          buildOptions: {
            id: 'moored_cruiser_skipper',
            dioramaScale: 0.96,
            seed: 503,
            sharedUniforms,
          },
          assetUrl: resolveAaaCastGlbUrlForSpec(
            null,
            'cruiser_skipper',
            'Boat Skipper',
            GHIBLI_KIT_BASE_URL,
          ),
          expression: 'cheerful',
          materialOptions: {
            sharedUniforms,
            enableOutlines: false,
          },
          seatedPosture: 'boat',
          castShadow: false,
        })
        if (helmSocket) {
          skipperAdapter.root.position.copy(helmSocket.position)
          skipperAdapter.root.position.y -= 0.36
          helmSocket.parent?.add(skipperAdapter.root)
        } else {
          skipperAdapter.root.position.set(0, upperDeckY + 0.16, whCenterZ - 1.58)
          glbClone.add(skipperAdapter.root)
        }
        const skipperMotion: StudioMotionParams = {
          stridePhaseRad: 0,
          gaitBlend: 0,
          elapsedSec: 0.5,
          dt: 1 / 60,
          gust: 0.2,
          activityPose: 'seated_rest',
          activityPhase: 0.5,
        }
        void skipperAdapter.readyPromise.then(() => {
          skipperAdapter.update(skipperMotion)
        })
        const existingCrew = root.userData.__aaaCrewAdapters as VrmCharacterAdapter[] | undefined
        if (existingCrew) {
          existingCrew.push(skipperAdapter)
        } else {
          root.userData.__aaaCrewAdapters = [skipperAdapter]
        }
      },
    })
  }

  return {
    spec: NA_HANG_BOAT_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials,
  }
}

// ============================================================================
// 3. `Bến thuyền Hào Nam` Reservoir Tourist Pier — 4-Pass Procedural Sculpt
// ============================================================================

export function createTouristPierGroup(): HeroObjectBuildResult {
  const root = new THREE.Group()
  root.name = 'hao_nam_tourist_pier'
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  const concreteMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.concreteSunlit,
    roughness: 0.88,
  })
  const stoneSkirtMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.riprapWarmGrey,
    roughness: 0.92,
  })
  const pontoonBlueMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.pontoonBlue,
    roughness: 0.78,
  })
  const deckTimberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.warmTimber,
    map: getWeatheredDeckPlankTexture(4, 3),
    roughness: 0.85,
  })
  const darkTimberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.darkStiltTimber,
    roughness: 0.88,
  })
  const tileRoofMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.terracottaRoof,
    map: getClayRoofTexture(5, 3),
    roughness: 0.82,
  })
  const vestOrangeMat = createGouacheMaterial({
    color: '#d96230',
    roughness: 0.8,
  })
  const tireMat = createGouacheMaterial({
    color: '#2e353d',
    roughness: 0.9,
  })
  const pierLampMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    emissive: '#f7ad3b',
    emissiveIntensity: 1.05,
    roughness: 0.76,
  })
  nocturnalMaterials.push(pierLampMat)

  // 1. `concreteSlipwayRamp`: Sloped concrete/stone embankment (`y = -6.0m` deep skirt up to `+1.35m` shore plaza)
  // rotateY(-Math.PI * 0.5) maps shape +X -> +Z so shore plaza sits at z = -6.8..-3.2 (under pavilion!)
  // and slopes down from z = -3.2 (y=1.35) to z = +0.2 (y=0.28) meeting the gangway!
  const concreteSlipwayRamp = new THREE.Group()
  concreteSlipwayRamp.name = 'concreteSlipwayRamp'
  namedNodes.concreteSlipwayRamp = concreteSlipwayRamp
  root.add(concreteSlipwayRamp)

  const rampShape = new THREE.Shape()
  rampShape.moveTo(-6.8, -6.0)
  rampShape.lineTo(0.2, -6.0)
  rampShape.lineTo(0.2, 0.28)
  rampShape.lineTo(-3.2, 1.35)
  rampShape.lineTo(-6.8, 1.35)
  rampShape.closePath()
  const rampGeo = new THREE.ExtrudeGeometry(rampShape, { depth: 8.6, bevelEnabled: false })
  rampGeo.rotateY(-Math.PI * 0.5)
  const rampMesh = new THREE.Mesh(rampGeo, concreteMat)
  rampMesh.position.set(4.3, 0, 0)
  concreteSlipwayRamp.add(rampMesh)

  // Stone riprap wing-walls flanking the shore plaza & slipway
  for (const sx of [-4.8, 4.8]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.42, 7.0), stoneSkirtMat)
    wing.position.set(sx, -2.29, -3.3)
    concreteSlipwayRamp.add(wing)
  }

  // 2. `ticketWaitingPavilion`: Tày Hipped-Roof Timber Ticket & Waiting Pavilion on Shore Plaza
  // Enriched with warm carved timber eaves, diagonal knee-braces, balustrade railings & glowing lanterns
  const ticketWaitingPavilion = new THREE.Group()
  ticketWaitingPavilion.name = 'ticketWaitingPavilion'
  namedNodes.ticketWaitingPavilion = ticketWaitingPavilion
  root.add(ticketWaitingPavilion)

  const plazaY = 1.35
  const pavZ = -4.8
  const warmEaveTimberMat = createGouacheMaterial({
    color: '#9c6b42',
    roughness: 0.83,
  })
  const lanternCapMat = createGouacheMaterial({
    color: '#4a3324',
    roughness: 0.84,
  })

  for (const px of [-2.8, 0, 2.8]) {
    for (const pz of [pavZ - 1.5, pavZ + 1.5]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.145, 2.68, 8), darkTimberMat)
      col.position.set(px, plazaY + 1.34, pz)
      ticketWaitingPavilion.add(col)

      // Dressed stone post plinth base
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.24, 8), stoneSkirtMat)
      plinth.position.set(px, plazaY + 0.12, pz)
      ticketWaitingPavilion.add(plinth)

      // Carved diagonal timber knee-braces supporting the overhanging eaves
      for (const braceDir of [-1, 1]) {
        if ((px === -2.8 && braceDir === -1) || (px === 2.8 && braceDir === 1)) continue
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.09), warmEaveTimberMat)
        brace.position.set(px + braceDir * 0.24, plazaY + 2.34, pz)
        brace.rotation.z = braceDir * 0.62
        ticketWaitingPavilion.add(brace)
      }
    }
  }

  // Warm timber tie-beams & exposed eave fascia boards framing the roof soffit
  for (const pz of [pavZ - 1.5, pavZ + 1.5]) {
    const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.18, 0.16), warmEaveTimberMat)
    tieBeam.position.set(0, plazaY + 2.54, pz)
    ticketWaitingPavilion.add(tieBeam)
  }
  for (const px of [-2.8, 0, 2.8]) {
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 3.4), warmEaveTimberMat)
    crossBeam.position.set(px, plazaY + 2.54, pavZ)
    ticketWaitingPavilion.add(crossBeam)
  }
  for (const ez of [pavZ - 2.34, pavZ + 2.34]) {
    const eaveFascia = new THREE.Mesh(new THREE.BoxGeometry(7.72, 0.16, 0.09), warmEaveTimberMat)
    eaveFascia.position.set(0, plazaY + 2.54, ez)
    ticketWaitingPavilion.add(eaveFascia)
  }
  for (const ex of [-3.76, 3.76]) {
    const sideFascia = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 4.78), warmEaveTimberMat)
    sideFascia.position.set(ex, plazaY + 2.54, pavZ)
    ticketWaitingPavilion.add(sideFascia)
  }

  const pavRoof = new THREE.Mesh(createHippedRoofGeometry(7.6, 4.8, 4.0, 1.85, 0.2), tileRoofMat)
  pavRoof.position.set(0, plazaY + 2.55, pavZ)
  ticketWaitingPavilion.add(pavRoof)

  // Terracotta ridge crest beam & turned timber gable finials
  const ridgeCrest = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.16, 0.22), darkTimberMat)
  ridgeCrest.position.set(0, plazaY + 4.58, pavZ)
  ticketWaitingPavilion.add(ridgeCrest)
  for (const fx of [-2.08, 2.08]) {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), warmEaveTimberMat)
    finial.position.set(fx, plazaY + 4.66, pavZ)
    ticketWaitingPavilion.add(finial)
  }

  // 4 hanging warm amber timber-and-paper eave lanterns at the pavilion corners
  for (const lx of [-3.32, 3.32]) {
    for (const lz of [pavZ - 1.92, pavZ + 1.92]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6), darkTimberMat)
      cord.position.set(lx, plazaY + 2.36, lz)
      const capTop = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.09, 8), lanternCapMat)
      capTop.position.set(lx, plazaY + 2.18, lz)
      const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.28, 10), pierLampMat)
      globe.position.set(lx, plazaY + 2.0, lz)
      const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.05, 8), lanternCapMat)
      capBot.position.set(lx, plazaY + 1.84, lz)
      ticketWaitingPavilion.add(cord, capTop, globe, capBot)
    }
  }

  // Timber balustrade railings along the back and side perimeter of the waiting pavilion
  const rearTopRail = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.08, 0.1), warmEaveTimberMat)
  rearTopRail.position.set(0, plazaY + 0.92, pavZ - 1.52)
  const rearBotRail = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.06, 0.08), darkTimberMat)
  rearBotRail.position.set(0, plazaY + 0.28, pavZ - 1.52)
  ticketWaitingPavilion.add(rearTopRail, rearBotRail)
  for (let b = -6; b <= 6; b++) {
    const baluster = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.66, 6), warmEaveTimberMat)
    baluster.position.set(b * 0.44, plazaY + 0.6, pavZ - 1.52)
    ticketWaitingPavilion.add(baluster)
  }
  for (const sx of [-2.82, 2.82]) {
    const sideTop = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 3.0), warmEaveTimberMat)
    sideTop.position.set(sx, plazaY + 0.92, pavZ)
    const sideBot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 3.0), darkTimberMat)
    sideBot.position.set(sx, plazaY + 0.28, pavZ)
    ticketWaitingPavilion.add(sideTop, sideBot)
    for (let sb = -3; sb <= 3; sb++) {
      const sBal = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.66, 6), warmEaveTimberMat)
      sBal.position.set(sx, plazaY + 0.6, pavZ + sb * 0.42)
      ticketWaitingPavilion.add(sBal)
    }
  }

  const pierSignMat = createGouacheMaterial({
    color: '#ffffff',
    map: getWaterfrontSignTexture('BẾN THUYỀN HÀO NAM', 'THAM QUAN LÒNG HỒ NA HANG', '#2d5760', '#fbf2df', '#f6b94d'),
    roughness: 0.79,
  })
  const pierSign = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.9, 0.1), pierSignMat)
  pierSign.position.set(0, plazaY + 2.75, pavZ + 2.15)
  ticketWaitingPavilion.add(pierSign)

  // Grounded waiting benches with timber legs & slatted backrests inside pavilion
  for (const bx of [-1.4, 1.4]) {
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.46), deckTimberMat)
    benchSeat.position.set(bx, plazaY + 0.45, pavZ - 0.15)
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.34, 0.06), warmEaveTimberMat)
    benchBack.position.set(bx, plazaY + 0.72, pavZ - 0.38)
    benchBack.rotation.x = -0.14
    ticketWaitingPavilion.add(benchSeat, benchBack)
    for (const lx of [-0.72, 0.72]) {
      const legF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.08), darkTimberMat)
      legF.position.set(bx + lx, plazaY + 0.225, pavZ + 0.02)
      const legB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.86, 0.08), darkTimberMat)
      legB.position.set(bx + lx, plazaY + 0.43, pavZ - 0.36)
      ticketWaitingPavilion.add(legF, legB)
    }
  }

  // 3. `articulatedGangway`: Hinged Railed Wooden Gangway to Floating Dock (`z = -0.2m .. +2.9m`)
  const articulatedGangway = new THREE.Group()
  articulatedGangway.name = 'articulatedGangway'
  namedNodes.articulatedGangway = articulatedGangway
  root.add(articulatedGangway)

  const gangDeck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 3.4), deckTimberMat)
  gangDeck.position.set(0, 0.4, 1.35)
  gangDeck.rotation.x = 0.05
  articulatedGangway.add(gangDeck)

  for (const sx of [-0.96, 0.96]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 3.4), warmEaveTimberMat)
    rail.position.set(sx, 1.25, 1.35)
    rail.rotation.x = 0.05
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 3.4), darkTimberMat)
    midRail.position.set(sx, 0.84, 1.35)
    midRail.rotation.x = 0.05
    articulatedGangway.add(rail, midRail)

    for (let gp = 0; gp < 5; gp++) {
      const gz = -0.2 + gp * 0.78
      const gDeckY = 0.4 - (gz - 1.35) * 0.05
      const gPost = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.88, 6), darkTimberMat)
      gPost.position.set(sx, gDeckY + 0.44, gz)
      articulatedGangway.add(gPost)
    }
  }

  // 4. `floatingPontoonDock`: Buoyant Blue-Drum Landing Stage at `y = 0m` (`z = +2.8m .. +7.2m`, width = `16.0m`)
  const floatingPontoonDock = new THREE.Group()
  floatingPontoonDock.name = 'floatingPontoonDock'
  namedNodes.floatingPontoonDock = floatingPontoonDock
  root.add(floatingPontoonDock)

  const dockW = 16.0
  const dockD = 4.4
  const dockCenterZ = 5.0
  const dockTopY = 0.38

  const dockDrumGeo = createPontoonBarrelGeometry(0.28, 0.95)
  const drumCoords: [number, number][] = []
  for (let dx = -dockW * 0.45; dx <= dockW * 0.45 + 0.01; dx += 1.8) {
    for (const dz of [dockCenterZ - 1.5, dockCenterZ, dockCenterZ + 1.5]) {
      drumCoords.push([dx, dz])
    }
  }
  const dockDrumInst = new THREE.InstancedMesh(dockDrumGeo, pontoonBlueMat, drumCoords.length)
  const dDummy = new THREE.Object3D()
  for (let i = 0; i < drumCoords.length; i++) {
    dDummy.position.set(drumCoords[i][0], 0.02, drumCoords[i][1])
    dDummy.updateMatrix()
    dockDrumInst.setMatrixAt(i, dDummy.matrix)
  }
  dockDrumInst.instanceMatrix.needsUpdate = true
  floatingPontoonDock.add(dockDrumInst)

  const dockSurface = new THREE.Mesh(new THREE.BoxGeometry(dockW, 0.14, dockD), deckTimberMat)
  dockSurface.position.set(0, dockTopY, dockCenterZ)
  floatingPontoonDock.add(dockSurface)

  // Mooring bollards & berthing tire fenders along outer water edge (`z = +7.2m`)
  const fenderGeo = new THREE.TorusGeometry(0.26, 0.1, 8, 14)
  for (const bx of [-6.4, -2.2, 2.2, 6.4]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.44, 8), darkTimberMat)
    bollard.position.set(bx, dockTopY + 0.24, dockCenterZ + dockD * 0.42)
    floatingPontoonDock.add(bollard)

    const fender = new THREE.Mesh(fenderGeo, tireMat)
    fender.position.set(bx, 0.24, dockCenterZ + dockD * 0.5 + 0.08)
    floatingPontoonDock.add(fender)
  }

  // Warm pier post lanterns on floating dock corners
  for (const lx of [-7.2, 7.2]) {
    const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 2.4, 8), darkTimberMat)
    lPost.position.set(lx, dockTopY + 1.2, dockCenterZ - dockD * 0.4)
    floatingPontoonDock.add(lPost)

    const lampGlobe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.34, 10), pierLampMat)
    lampGlobe.position.set(lx, dockTopY + 2.48, dockCenterZ - dockD * 0.4)
    floatingPontoonDock.add(lampGlobe)
  }

  // 5. `lifeJacketSafetyRack`: Covered Safety Rack Stocked with Orange Buoyancy Vests
  const lifeJacketSafetyRack = new THREE.Group()
  lifeJacketSafetyRack.name = 'lifeJacketSafetyRack'
  namedNodes.lifeJacketSafetyRack = lifeJacketSafetyRack
  root.add(lifeJacketSafetyRack)

  const rackFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.55, 0.55), darkTimberMat)
  rackFrame.scale.set(1, 0.08, 1)
  rackFrame.position.set(-4.8, dockTopY + 1.58, dockCenterZ - 1.3)
  lifeJacketSafetyRack.add(rackFrame)

  for (let v = 0; v < 5; v++) {
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 0.36), vestOrangeMat)
    vest.position.set(-5.55 + v * 0.38, dockTopY + 1.12, dockCenterZ - 1.3)
    lifeJacketSafetyRack.add(vest)
  }

  const doorwaySocket = new THREE.Group()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(0, plazaY + 0.08, -6.8)
  root.add(doorwaySocket)
  namedNodes.doorwaySocket = doorwaySocket

  enableShadows(root)
  hydrateAaaLandmarkGroup(root, 'tourist_pier_pavilion.glb')

  return {
    spec: TOURIST_PIER_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials,
  }
}
