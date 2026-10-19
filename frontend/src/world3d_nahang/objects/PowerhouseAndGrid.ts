import * as THREE from 'three'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'

// ---------------------------------------------------------------------------
// Step 2 Specs — 1:1 Code-Mapped ObjectSculptSpecs
// ---------------------------------------------------------------------------

export const POWERHOUSE_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'powerhouse_220kv',
  realWorldName: 'Nhà máy Thủy điện Tuyên Quang (3 × 114 MW = 342 MW)',
  boundsM: [98, 32, 48],
  topologyClasses: {
    foundationAndTailraceBays: 'sloped-prism',
    machineHallPilasterFacade: 'instanced-repetition',
    terracottaPitchedRoof: 'sloped-prism',
    clerestoryAndTurbineWindows: 'instanced-repetition',
    machineHallInterior: 'lathe-cylindrical',
    stepUpTransformerDeck: 'lathe-cylindrical',
    hvTakeoffAFrames: 'articulated-truss',
    tailraceGantryCrane: 'articulated-truss',
  },
  detailInventory: {
    foundationSkirtGroup:
      'Deep battered stone-riprap embankment & reinforced-concrete substructure (y = -14m .. 0m) eliminating slope gaps at the CFRD dam toe',
    tailraceDraftTubeBaysGroup:
      '6 rectangular chamfered tailrace draft-tube outlet portals (3 x 114 MW Francis units, 2 bays/unit) with steel stoplog guides and waterline moss staining',
    machineHallShellGroup:
      'Sunlit cream concrete turbine hall + right-end grey concrete erection bay with orange-red roll-up heavy equipment door, personnel canopy, and articulated cutaway front shutters',
    pilasterArrayGroup:
      '10 rhythmic vertical concrete facade pilasters and eave cornice beam articulating the 9 machine-hall bays',
    industrialWindowsGroup:
      'Upper clerestory ribbon glazing and tall dark multi-mullion louvered turbine-hall windows with warm amber nocturnal interior glow',
    terracottaRoofGroup:
      'Warm terracotta-red pitched corrugated/tiled roof (#b8523b) with ridge-hinged downstream cutaway slope, EVN cobalt-blue eave fascia trim, and raised ridge ventilator monitor',
    facadeSignboardGroup:
      "Centered rooftop/eave EVN cobalt-blue signboard reading 'NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG' with nocturnal accent lighting",
    machineHallInteriorGroup:
      'EVN 3 x 114 MW hydroelectric machine hall interior with checkered terrazzo floor, 3 EVN cobalt-blue & warm-cream stator barrels with safety-yellow railings, 3 rotating vertical-shaft spider rotors & 24-pole amber copper field rings, upstream governor & SCADA cabinets, and indoor 340T yellow overhead bridge crane',
    tailraceDeckAndRailingsGroup:
      'Cantilevered downstream concrete tailrace service deck with bright safety-yellow tubular railings, crane rails, and bollard lamps',
    tailraceGantryCraneGroup:
      'Articulated safety-yellow portal gantry crane (cổng trục hạ lưu) straddling the tailrace deck rails with hoist cab and stoplog beam',
    transformerDeckAndTakeoffGroup:
      'Upstream step-up transformer deck with 3 x 220kV main transformers (radiator fins, conservator tanks, Red/Green/Yellow lathe-turned ceramic bushings, blast firewalls) and 3 articulated steel A-frame takeoff portals',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_03 capture the SW downstream tailrace facade, SE erection-bay gable end facing the CFRD dam toe road, and pitched roof; the narrow upstream (-Z) step-up transformer deck tucked against the concrete intake buttresses and NW gable facing the spillway training wall are reconstructed symmetrically from EVN 3x114MW hydro standards and ref_04..ref_05 220kV transformer photography.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/powerhouse_220kv/ref_01.jpg',
    'docs/na_hang_ghibli_refs/powerhouse_220kv/ref_02.jpg',
    'docs/na_hang_ghibli_refs/powerhouse_220kv/ref_03.jpg',
    'docs/na_hang_ghibli_refs/powerhouse_220kv/ref_04.jpg',
    'docs/na_hang_ghibli_refs/powerhouse_220kv/ref_05.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 28,
    elevationDeg: 18,
    distanceScale: 1.35,
  },
}

export const SUBSTATION_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'substation_220kv',
  realWorldName: 'Trạm biến áp 220kV Thủy điện Tuyên Quang',
  boundsM: [88, 24, 64],
  topologyClasses: {
    terracedRetainingPlinth: 'lofted-embankment',
    portalLatticeGantries: 'articulated-truss',
    porcelainInsulatorArrays: 'lathe-cylindrical',
    hvSwitchgearBays: 'instanced-repetition',
    overheadTubularBusbars: 'swept-channel',
    autotransformerBay: 'sloped-prism',
    controlRelayBuilding: 'sloped-prism',
  },
  detailInventory: {
    substationPlinthSkirtGroup:
      'Battered stone-masonry retaining-wall skirt (y = -8m .. 0m), crushed limestone gravel yard apron, and precast concrete cable-trench walkways',
    portalGantriesGroup:
      'Articulated galvanized steel lattice portal gantries with X-braced columns, truss cross-beams, concrete pedestals, and lightning finials',
    tubularBusbarsGroup:
      'Dual 3-phase rigid aluminum tubular busbars and catenary flexible droppers hung from lathe-turned suspension insulator strings',
    sf6AndDisconnectorBaysGroup:
      'Instanced 3-phase SF6 circuit breakers, rotary disconnector switches with vertical operating rods, and CT/VT instrument transformers',
    autotransformerBayGroup:
      'Two 220kV autotransformer bays (AT1, AT4) with radiator fin banks, cylindrical conservator tanks, Red/Green/Yellow ceramic HV bushings, red fire-deluge ring pipes, and concrete blast wall',
    controlBuildingGroup:
      '2-story cream gouache SCADA & relay control house with pitched terracotta roof, mullioned windows with warm nocturnal glow, and EVN signage',
    perimeterFenceAndGateGroup:
      'Perimeter security fence with concrete posts, steel pickets, and yellow-striped sliding vehicular gate facing QL279',
    yardFloodlightsGroup:
      '4 corner lattice floodlight masts with warm-amber nocturnal yard luminaires',
    outgoingLatticePylonGroup:
      'Double-circuit 220kV tapered steel lattice takeoff tower with 3 crossarm tiers and earth-wire peak',
  },
  unseenSidesNote:
    'Photos ref_04..ref_05 and user_roi_map.jpg show the terraced gravel compound, AT4 transformer bay, lattice gantries, rotary disconnectors, and outgoing hill pylons; rear perimeter fencing and the S-facing slope retaining skirt toward QL279 follow standard PTC1/EVN terraced mountain substation civil design.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/powerhouse_220kv/ref_04.jpg',
    'docs/na_hang_ghibli_refs/powerhouse_220kv/ref_05.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 36,
    elevationDeg: 22,
    distanceScale: 1.3,
  },
}

// ---------------------------------------------------------------------------
// Options Interfaces
// ---------------------------------------------------------------------------

export interface PowerhouseBuildOptions {
  scale?: number
  /** Normalized crane X position along the tailrace deck (-1 .. +1, default 0.12) */
  cranePositionRatio?: number
  /** Initial emissive intensity for nocturnal windows/lamps (default 0.18 daytime-ready) */
  nightGlowIntensity?: number
}

export interface Substation220kVBuildOptions {
  scale?: number
  includeOutgoingPylon?: boolean
  nightGlowIntensity?: number
}

export interface LatticePylonBuildOptions {
  /** Total height from base pedestal (y = 0) to earth-wire peak in meters (default 28) */
  heightM?: number
  scale?: number
  withFoundationSkirt?: boolean
}

export interface CatenarySpanOptions {
  /** Vertical sag as a fraction of horizontal span length (default 0.055) */
  sagRatio?: number
  /** Explicit vertical sag override in meters */
  sagMeters?: number
  segments?: number
  conductorRadiusM?: number
  includeEarthWire?: boolean
}

// ---------------------------------------------------------------------------
// Ghibli Matte Gouache Material & Procedural Canvas Texture Helpers
// ---------------------------------------------------------------------------

const TEXTURE_CACHE = new Map<string, THREE.Texture>()

function hash2D(ix: number, iy: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453
  return n - Math.floor(n)
}

function makeDataTextureFallback(
  width: number,
  height: number,
  fillRgba: (x: number, y: number) => [number, number, number, number],
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const [r, g, b, a] = fillRgba(x, y)
      data[idx] = r
      data[idx + 1] = g
      data[idx + 2] = b
      data[idx + 3] = a
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.needsUpdate = true
  return tex
}

function getCachedCanvasTexture(
  key: string,
  width: number,
  height: number,
  drawCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  fallbackPixel: (x: number, y: number) => [number, number, number, number],
  repeatX = 1,
  repeatY = 1,
): THREE.Texture {
  const fullKey = `${key}_${repeatX}_${repeatY}`
  const existing = TEXTURE_CACHE.get(fullKey)
  if (existing) return existing

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (ctx) {
      drawCanvas(ctx, width, height)
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.wrapS = THREE.RepeatWrapping
      tex.wrapT = THREE.RepeatWrapping
      tex.repeat.set(repeatX, repeatY)
      tex.needsUpdate = true
      TEXTURE_CACHE.set(fullKey, tex)
      return tex
    }
  }

  const fallback = makeDataTextureFallback(width, height, fallbackPixel, repeatX, repeatY)
  TEXTURE_CACHE.set(fullKey, fallback)
  return fallback
}

function getWeatheredConcreteTexture(repeatX = 4, repeatY = 2, warmCream = false): THREE.Texture {
  const baseHex = warmCream ? '#f7f1e3' : '#ede6d6'
  const baseColor = new THREE.Color(baseHex)
  const r0 = Math.round(baseColor.r * 255)
  const g0 = Math.round(baseColor.g * 255)
  const b0 = Math.round(baseColor.b * 255)

  return getCachedCanvasTexture(
    warmCream ? 'ph_concrete_cream_v2' : 'ph_concrete_weathered_v2',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = baseHex
      ctx.fillRect(0, 0, w, h)

      // Painterly gouache dry-brush mottling (warm sunlit ivory/limestone)
      for (let i = 0; i < 420; i++) {
        const px = hash2D(i, 1, warmCream ? 3 : 9) * w
        const py = hash2D(i, 2, warmCream ? 3 : 9) * h
        const rw = 10 + hash2D(i, 3, 5) * 28
        const rh = 6 + hash2D(i, 4, 5) * 16
        const delta = (hash2D(i, 5, 7) - 0.45) * 18
        ctx.fillStyle = `rgba(${Math.min(255, Math.max(0, r0 + delta))},${Math.min(255, Math.max(0, g0 + delta))},${Math.min(255, Math.max(0, b0 + delta * 0.85))},0.18)`
        ctx.fillRect(px, py, rw, rh)
      }

      // Soft formwork lift lines & vertical panel seams
      ctx.strokeStyle = warmCream ? 'rgba(128, 120, 106, 0.14)' : 'rgba(108, 106, 98, 0.18)'
      ctx.lineWidth = 1.25
      for (let y = 32; y < h; y += 32) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
      for (let x = 64; x < w; x += 64) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, h)
        ctx.stroke()
      }

      // Subtle warm moss/rain-streak weathering near upper cornice
      for (let x = 8; x < w; x += 18) {
        const len = 18 + hash2D(x, 11, 13) * 44
        const grad = ctx.createLinearGradient(x, 0, x, len)
        grad.addColorStop(0, 'rgba(98, 108, 86, 0.10)')
        grad.addColorStop(1, 'rgba(98, 108, 86, 0)')
        ctx.fillStyle = grad
        ctx.fillRect(x, 0, 5, len)
      }
    },
    (x, y) => {
      const seam = x % 32 === 0 || y % 16 === 0 ? -10 : 0
      const n = Math.round((hash2D(x, y, 4) - 0.48) * 10) + seam
      return [
        Math.min(255, Math.max(0, r0 + n)),
        Math.min(255, Math.max(0, g0 + n)),
        Math.min(255, Math.max(0, b0 + n)),
        255,
      ]
    },
    repeatX,
    repeatY,
  )
}

function getRiprapMasonryTexture(repeatX = 6, repeatY = 2): THREE.Texture {
  return getCachedCanvasTexture(
    'ph_stone_riprap',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#5f6468'
      ctx.fillRect(0, 0, w, h)

      const palettes = [
        KAZUO_OGA_PALETTE.buffLimestone,
        KAZUO_OGA_PALETTE.riprapWarmGrey,
        KAZUO_OGA_PALETTE.concreteWeathered,
        '#7e847b',
      ]
      const rows = 8
      const rowH = h / rows
      for (let r = 0; r < rows; r++) {
        let x = (r % 2) * -18
        while (x < w) {
          const bw = 24 + hash2D(r, x, 21) * 22
          const col = palettes[Math.floor(hash2D(x, r, 31) * palettes.length)]
          ctx.fillStyle = col
          ctx.beginPath()
          ctx.roundRect(x + 2, r * rowH + 2, bw - 4, rowH - 4, 4)
          ctx.fill()
          // Sunlit top bevel
          ctx.fillStyle = 'rgba(255, 250, 235, 0.16)'
          ctx.fillRect(x + 4, r * rowH + 3, bw - 8, 3)
          x += bw
        }
      }
      // Moss flecks in lower mortar joints
      for (let i = 0; i < 90; i++) {
        const mx = hash2D(i, 7, 41) * w
        const my = hash2D(i, 8, 41) * h
        ctx.fillStyle = 'rgba(79, 121, 66, 0.25)'
        ctx.beginPath()
        ctx.arc(mx, my, 2 + hash2D(i, 9, 41) * 4, 0, Math.PI * 2)
        ctx.fill()
      }
    },
    (x, y) => {
      const mortar = y % 16 < 2 || (x + Math.floor(y / 16) * 11) % 24 < 2
      if (mortar) return [88, 92, 96, 255]
      const v = Math.round((hash2D(Math.floor(x / 6), Math.floor(y / 6), 19) - 0.5) * 28)
      return [150 + v, 143 + v, 130 + v, 255]
    },
    repeatX,
    repeatY,
  )
}

function getTerracottaRoofTexture(repeatX = 10, repeatY = 3): THREE.Texture {
  return getCachedCanvasTexture(
    'ph_terracotta_roof',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = KAZUO_OGA_PALETTE.terracottaRoof
      ctx.fillRect(0, 0, w, h)

      // Corrugated rib shading along roof slope
      const ribs = 16
      const ribW = w / ribs
      for (let i = 0; i < ribs; i++) {
        const x = i * ribW
        ctx.fillStyle = 'rgba(255, 224, 196, 0.18)'
        ctx.fillRect(x, 0, ribW * 0.38, h)
        ctx.fillStyle = 'rgba(68, 26, 20, 0.24)'
        ctx.fillRect(x + ribW * 0.55, 0, ribW * 0.35, h)
      }
      // Horizontal purlin lap seams
      ctx.strokeStyle = 'rgba(75, 28, 20, 0.28)'
      ctx.lineWidth = 2
      for (let y = 64; y < h; y += 64) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
    },
    (x, y) => {
      const rib = x % 8 < 3 ? 14 : x % 8 > 5 ? -16 : 0
      const lap = y % 32 === 0 ? -18 : 0
      return [
        Math.min(255, Math.max(0, 184 + rib + lap)),
        Math.min(255, Math.max(0, 82 + Math.round((rib + lap) * 0.6))),
        Math.min(255, Math.max(0, 59 + Math.round((rib + lap) * 0.5))),
        255,
      ]
    },
    repeatX,
    repeatY,
  )
}

function getSwitchyardGravelTexture(repeatX = 10, repeatY = 8): THREE.Texture {
  return getCachedCanvasTexture(
    'sub_gravel_apron',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#8b9096'
      ctx.fillRect(0, 0, w, h)
      const tones = ['#737982', '#9ea3a8', '#aba496', '#646b74', '#b6b0a2']
      for (let i = 0; i < 1600; i++) {
        const px = hash2D(i, 1, 77) * w
        const py = hash2D(i, 2, 77) * h
        const rad = 1.4 + hash2D(i, 3, 77) * 2.8
        ctx.fillStyle = tones[Math.floor(hash2D(i, 4, 77) * tones.length)]
        ctx.beginPath()
        ctx.arc(px, py, rad, 0, Math.PI * 2)
        ctx.fill()
      }
    },
    (x, y) => {
      const n = Math.round((hash2D(x, y, 77) - 0.5) * 42)
      return [136 + n, 140 + n, 145 + n, 255]
    },
    repeatX,
    repeatY,
  )
}

function getVietnameseSignTexture(
  cacheKey: string,
  headline: string,
  subline: string,
): THREE.Texture {
  return getCachedCanvasTexture(
    cacheKey,
    1024,
    192,
    (ctx, w, h) => {
      ctx.fillStyle = KAZUO_OGA_PALETTE.tayIndigo
      ctx.fillRect(0, 0, w, h)

      // Crisp inner cream border
      ctx.strokeStyle = KAZUO_OGA_PALETTE.creamMarking
      ctx.lineWidth = 6
      ctx.strokeRect(10, 10, w - 20, h - 20)

      // EVN red-amber star/emblem badge on left
      ctx.fillStyle = '#d94e34'
      ctx.beginPath()
      ctx.arc(82, h * 0.5, 42, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#fffaf0'
      ctx.lineWidth = 4
      ctx.stroke()

      ctx.fillStyle = '#fffaf0'
      ctx.font = 'bold 44px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(headline, w * 0.54, h * 0.42)

      ctx.fillStyle = KAZUO_OGA_PALETTE.lanternAmber
      ctx.font = 'bold 24px sans-serif'
      ctx.fillText(subline, w * 0.54, h * 0.76)
    },
    (x, y) => {
      const border = x < 4 || x > 251 || y < 4 || y > 43
      return border ? [230, 223, 208, 255] : [46, 67, 101, 255]
    },
    1,
    1,
  )
}

function getMachineHallTerrazzoTexture(repeatX = 16, repeatY = 5): THREE.Texture {
  return getCachedCanvasTexture(
    'ph_terrazzo_checker_floor_v1',
    256,
    256,
    (ctx, w, h) => {
      const cells = 4
      const cw = w / cells
      for (let ry = 0; ry < cells; ry++) {
        for (let rx = 0; rx < cells; rx++) {
          const isWarm = (rx + ry) % 2 === 0
          ctx.fillStyle = isWarm ? '#ede4d0' : '#bcc6c2'
          ctx.fillRect(rx * cw, ry * cw, cw, cw)

          // Painterly gouache terrazzo stone flecks
          for (let f = 0; f < 18; f++) {
            const fx = rx * cw + hash2D(rx * 13 + f, ry, 61) * (cw - 4) + 2
            const fy = ry * cw + hash2D(rx, ry * 17 + f, 63) * (cw - 4) + 2
            ctx.fillStyle =
              f % 3 === 0
                ? 'rgba(184, 82, 59, 0.22)'
                : isWarm
                  ? 'rgba(116, 124, 120, 0.20)'
                  : 'rgba(248, 241, 224, 0.24)'
            ctx.fillRect(fx, fy, 2.5, 2.5)
          }
        }
      }

      // Brass/grout terrazzo tile divider grid
      ctx.strokeStyle = 'rgba(92, 96, 94, 0.34)'
      ctx.lineWidth = 2
      for (let i = 0; i <= cells; i++) {
        const p = i * cw
        ctx.beginPath()
        ctx.moveTo(p, 0)
        ctx.lineTo(p, h)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(0, p)
        ctx.lineTo(w, p)
        ctx.stroke()
      }
    },
    (x, y) => {
      const cx = Math.floor(x / 64)
      const cy = Math.floor(y / 64)
      const grout = x % 64 < 2 || y % 64 < 2
      if (grout) return [110, 114, 112, 255]
      return (cx + cy) % 2 === 0 ? [237, 228, 208, 255] : [188, 198, 194, 255]
    },
    repeatX,
    repeatY,
  )
}

/**
 * Enforces Studio Ghibli Phase 2/3 matte gouache bounds:
 * roughness >= 0.74, metalness <= 0.08, fog = false
 */
function makeGouacheMaterial(params: {
  color: string
  roughness?: number
  metalness?: number
  map?: THREE.Texture
  side?: THREE.Side
}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: params.color,
    map: params.map ?? null,
    roughness: Math.max(0.74, params.roughness ?? 0.84),
    metalness: Math.min(0.08, params.metalness ?? 0.04),
    side: params.side ?? THREE.FrontSide,
    fog: false,
  })
}

function makeNocturnalEmissiveMaterial(
  baseColor: string,
  emissiveColor: string,
  initialIntensity: number,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: baseColor,
    emissive: new THREE.Color(emissiveColor),
    emissiveIntensity: initialIntensity,
    roughness: 0.78,
    metalness: 0.03,
    fog: false,
  })
}

function enableShadows(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.InstancedMesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
}

// ---------------------------------------------------------------------------
// Shared Geometric Builders (Sloped Prisms, Lathe Insulators, Articulated Trusses)
// ---------------------------------------------------------------------------

/**
 * Builds a battered rectangular frustum (lofted embankment / plinth / tapered column)
 * centered on X/Z with bottom at y0 and top at y1 — zero box-soup!
 */
function createBatteredFrustumGeometry(
  bottomWidthX: number,
  bottomDepthZ: number,
  topWidthX: number,
  topDepthZ: number,
  y0: number,
  y1: number,
): THREE.BufferGeometry {
  const bx = bottomWidthX * 0.5
  const bz = bottomDepthZ * 0.5
  const tx = topWidthX * 0.5
  const tz = topDepthZ * 0.5

  const positions = new Float32Array([
    // Bottom 0..3
    -bx, y0, -bz,
    bx, y0, -bz,
    bx, y0, bz,
    -bx, y0, bz,
    // Top 4..7
    -tx, y1, -tz,
    tx, y1, -tz,
    tx, y1, tz,
    -tx, y1, tz,
  ])

  const indices = [
    // +Z front
    3, 2, 6, 3, 6, 7,
    // -Z back
    1, 0, 4, 1, 4, 5,
    // +X right
    2, 1, 5, 2, 5, 6,
    // -X left
    0, 3, 7, 0, 7, 4,
    // +Y top
    7, 6, 5, 7, 5, 4,
    // -Y bottom
    0, 1, 2, 0, 2, 3,
  ]

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setIndex(indices)

  // Compute planar UVs from world-space coordinates for clean tiling
  const posAttr = geom.getAttribute('position')
  const uvs = new Float32Array(posAttr.count * 2)
  for (let i = 0; i < posAttr.count; i++) {
    uvs[i * 2] = (posAttr.getX(i) + posAttr.getZ(i)) * 0.08
    uvs[i * 2 + 1] = posAttr.getY(i) * 0.08
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))

  const nonIndexed = geom.toNonIndexed()
  nonIndexed.computeVertexNormals()
  return nonIndexed
}

/**
 * Creates a pitched gable roof prism extruded along X (lengthX), spanning depthZ along Z.
 */
function createPitchedRoofGeometry(
  lengthX: number,
  depthZ: number,
  eaveThicknessY: number,
  ridgeRiseY: number,
): THREE.ExtrudeGeometry {
  const hz = depthZ * 0.5
  const shape = new THREE.Shape()
  shape.moveTo(-hz, 0)
  shape.lineTo(hz, 0)
  shape.lineTo(hz, eaveThicknessY)
  shape.lineTo(0, eaveThicknessY + ridgeRiseY)
  shape.lineTo(-hz, eaveThicknessY)
  shape.closePath()

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: lengthX,
    bevelEnabled: false,
    steps: 1,
  })
  // ExtrudeGeometry extrudes along +Z; rotate so profile lies in Y-Z and length runs along X
  geom.rotateY(Math.PI * 0.5)
  geom.translate(-lengthX * 0.5, 0, 0)
  geom.computeVertexNormals()
  return geom
}

/**
 * Builds one half (`side = -1` upstream `-Z` or `side = +1` downstream `+Z`) of a vaulted pitched
 * roof slab in local coordinates centered on the ridge peak `(z = 0, y = 0)` so the downstream
 * half hinges cleanly open (`0° -> 78°`) around the exact ridge spine with zero flat ceiling block!
 */
function createVaultedHalfRoofSlabGeometry(
  lengthX: number,
  halfSpanZ: number,
  ridgeDropToEaveTopY: number,
  eaveFasciaDropY: number,
  rafterSlabThickY: number,
  side: -1 | 1,
): THREE.ExtrudeGeometry {
  const zEave = side * halfSpanZ
  const zWallInner = side * Math.max(1.0, halfSpanZ - 2.25)
  const yEaveTop = -ridgeDropToEaveTopY
  const yEaveBot = yEaveTop - eaveFasciaDropY
  const yRidgeBot = -rafterSlabThickY

  const shape = new THREE.Shape()
  if (side > 0) {
    // CCW in (sx = wz, sy = wy): (0, yRidgeBot) -> (+zWall, yEaveBot) -> (+zEave, yEaveBot) -> (+zEave, yEaveTop) -> (0, 0)
    shape.moveTo(0, yRidgeBot)
    shape.lineTo(zWallInner, yEaveBot)
    shape.lineTo(zEave, yEaveBot)
    shape.lineTo(zEave, yEaveTop)
    shape.lineTo(0, 0)
    shape.closePath()
  } else {
    // CCW in (sx = wz, sy = wy): (-zEave, yEaveBot) -> (-zWall, yEaveBot) -> (0, yRidgeBot) -> (0, 0) -> (-zEave, yEaveTop)
    shape.moveTo(zEave, yEaveBot)
    shape.lineTo(zWallInner, yEaveBot)
    shape.lineTo(0, yRidgeBot)
    shape.lineTo(0, 0)
    shape.lineTo(zEave, yEaveTop)
    shape.closePath()
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: lengthX,
    bevelEnabled: false,
    steps: 1,
  })
  // Ry(-PI/2) maps (sx, sy, sz) -> (-sz, sy, +sx), preserving outward normals and wz === sx
  geom.rotateY(-Math.PI * 0.5)
  geom.translate(lengthX * 0.5, 0, 0)

  const posAttr = geom.getAttribute('position')
  const uvs = new Float32Array(posAttr.count * 2)
  for (let i = 0; i < posAttr.count; i++) {
    uvs[i * 2] = (posAttr.getX(i) + lengthX * 0.5) / Math.max(1, lengthX)
    uvs[i * 2 + 1] = Math.abs(posAttr.getZ(i)) / Math.max(1, halfSpanZ)
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.computeVertexNormals()
  return geom
}

/**
 * Builds a thin triangular concrete gable end-wall tympanum filling `Y: yBase .. yPeak` across `Z: zMin .. zMax`
 * extruded across `thicknessX` so hollow vaulted roofs have weather-tight gable ends with zero sky leaks.
 */
function createGableTympanumGeometry(
  thicknessX: number,
  zMin: number,
  zRidge: number,
  zMax: number,
  yBase: number,
  yPeak: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(zMin, yBase)
  shape.lineTo(zMax, yBase)
  shape.lineTo(zRidge, yPeak)
  shape.closePath()

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thicknessX,
    bevelEnabled: false,
    steps: 1,
  })
  geom.rotateY(-Math.PI * 0.5)
  geom.translate(thicknessX * 0.5, 0, 0)

  const posAttr = geom.getAttribute('position')
  const uvs = new Float32Array(posAttr.count * 2)
  for (let i = 0; i < posAttr.count; i++) {
    uvs[i * 2] = posAttr.getZ(i) * 0.08
    uvs[i * 2 + 1] = posAttr.getY(i) * 0.08
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.computeVertexNormals()
  return geom
}

/**
 * Builds the checkered terrazzo generator-hall floor slab (`Y: y0 .. y1`) with 3 circular cutout
 * wells (`holeR`) centered on the 3 vertical-shaft Francis turbine-generator units (`3 x 114 MW`).
 */
function createPerforatedTerrazzoFloorGeometry(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  holeCentersXZ: ReadonlyArray<readonly [number, number]>,
  holeR: number,
): THREE.ExtrudeGeometry {
  // Map (sx = x, sy = -z) + Rx(-PI/2) -> (wx = x, wy = sz, wz = z)
  const shape = new THREE.Shape()
  shape.moveTo(x0, -z1)
  shape.lineTo(x1, -z1)
  shape.lineTo(x1, -z0)
  shape.lineTo(x0, -z0)
  shape.closePath()

  for (const [hx, hz] of holeCentersXZ) {
    const hole = new THREE.Path()
    hole.absarc(hx, -hz, holeR, 0, Math.PI * 2, true)
    shape.holes.push(hole)
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, y1 - y0),
    bevelEnabled: false,
    curveSegments: 24,
    steps: 1,
  })
  geom.rotateX(-Math.PI * 0.5)
  geom.translate(0, y0, 0)

  const posAttr = geom.getAttribute('position')
  const uvs = new Float32Array(posAttr.count * 2)
  const spanX = Math.max(1, x1 - x0)
  const spanZ = Math.max(1, z1 - z0)
  for (let i = 0; i < posAttr.count; i++) {
    uvs[i * 2] = (posAttr.getX(i) - x0) / spanX
    uvs[i * 2 + 1] = (posAttr.getZ(i) - z0) / spanZ
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geom.computeVertexNormals()
  return geom
}

/**
 * Builds a hollow thick-walled cylindrical ring (`outerR` .. `innerR`, `y0` .. `y1`) via `LatheGeometry`
 * for open-bore hydro-generator stator barrels and turbine-pit curbs.
 */
function createHollowRingCylinderGeometry(
  innerR: number,
  outerR: number,
  y0: number,
  y1: number,
  radialSegments = 28,
): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(innerR, y0),
    new THREE.Vector2(outerR, y0),
    new THREE.Vector2(outerR, y1),
    new THREE.Vector2(innerR, y1),
    new THREE.Vector2(innerR, y0),
  ]
  const lathe = new THREE.LatheGeometry(pts, radialSegments)
  lathe.computeVertexNormals()
  return lathe
}

/**
 * Lathe-turned ribbed porcelain HV bushing / insulator column (`lathe-cylindrical`).
 */
function createRibbedInsulatorGeometry(
  height: number,
  baseRadius: number,
  shedCount: number,
  radialSegments = 10,
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = []
  pts.push(new THREE.Vector2(0.001, 0))
  pts.push(new THREE.Vector2(baseRadius * 1.15, 0))
  pts.push(new THREE.Vector2(baseRadius * 1.15, height * 0.06))

  for (let i = 0; i < shedCount; i++) {
    const t0 = 0.07 + (i / shedCount) * 0.85
    const tMid = t0 + (0.45 / shedCount) * 0.85
    const t1 = t0 + (0.9 / shedCount) * 0.85
    const taper = 1 - (i / shedCount) * 0.22
    pts.push(new THREE.Vector2(baseRadius * 0.62 * taper, height * t0))
    pts.push(new THREE.Vector2(baseRadius * 1.28 * taper, height * tMid))
    pts.push(new THREE.Vector2(baseRadius * 0.6 * taper, height * t1))
  }

  pts.push(new THREE.Vector2(baseRadius * 0.52, height * 0.96))
  pts.push(new THREE.Vector2(baseRadius * 0.52, height))
  pts.push(new THREE.Vector2(0.001, height))

  const lathe = new THREE.LatheGeometry(pts, radialSegments)
  lathe.computeVertexNormals()
  return lathe
}

/**
 * Appends a single structural strut cylinder/prism between two 3D points into a BufferGeometry collector
 * or as an InstancedMesh matrix. Using InstancedMesh matrices keeps draw calls ultra-low!
 */
interface StrutSegment {
  a: THREE.Vector3
  b: THREE.Vector3
  thickness: number
}

function buildInstancedStruts(
  segments: StrutSegment[],
  material: THREE.Material,
  name: string,
): THREE.InstancedMesh {
  const unitGeo = new THREE.BoxGeometry(1, 1, 1)
  const inst = new THREE.InstancedMesh(unitGeo, material, Math.max(1, segments.length))
  inst.name = name

  const up = new THREE.Vector3(0, 1, 0)
  const dir = new THREE.Vector3()
  const mid = new THREE.Vector3()
  const quat = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const mat4 = new THREE.Matrix4()

  segments.forEach((seg, idx) => {
    dir.subVectors(seg.b, seg.a)
    const len = dir.length()
    if (len < 1e-4) {
      mat4.makeScale(0.0001, 0.0001, 0.0001)
      inst.setMatrixAt(idx, mat4)
      return
    }
    mid.addVectors(seg.a, seg.b).multiplyScalar(0.5)
    dir.normalize()
    quat.setFromUnitVectors(up, dir)
    scale.set(seg.thickness, len, seg.thickness)
    mat4.compose(mid, quat, scale)
    inst.setMatrixAt(idx, mat4)
  })
  inst.instanceMatrix.needsUpdate = true
  return inst
}

function pushTaperedLatticeColumnSegments(
  out: StrutSegment[],
  centerX: number,
  centerZ: number,
  y0: number,
  y1: number,
  bottomHalfW: number,
  topHalfW: number,
  bays: number,
  chordThickness: number,
  braceThickness: number,
): void {
  const signs: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]

  const cornerAt = (t: number, cornerIdx: number): THREE.Vector3 => {
    const hw = THREE.MathUtils.lerp(bottomHalfW, topHalfW, t)
    const [sx, sz] = signs[cornerIdx]
    return new THREE.Vector3(centerX + sx * hw, THREE.MathUtils.lerp(y0, y1, t), centerZ + sz * hw)
  }

  // 4 corner chords
  for (let c = 0; c < 4; c++) {
    out.push({ a: cornerAt(0, c), b: cornerAt(1, c), thickness: chordThickness })
  }

  // Horizontal girts & X-diagonals on all 4 faces
  for (let b = 0; b < bays; b++) {
    const t0 = b / bays
    const t1 = (b + 1) / bays
    for (let c = 0; c < 4; c++) {
      const next = (c + 1) % 4
      const p00 = cornerAt(t0, c)
      const p01 = cornerAt(t0, next)
      const p10 = cornerAt(t1, c)
      const p11 = cornerAt(t1, next)
      out.push({ a: p10, b: p11, thickness: braceThickness })
      out.push({ a: p00, b: p11, thickness: braceThickness * 0.88 })
      out.push({ a: p01, b: p10, thickness: braceThickness * 0.88 })
    }
  }
}

function pushHorizontalTrussBeamSegments(
  out: StrutSegment[],
  x0: number,
  x1: number,
  yBottom: number,
  yTop: number,
  zCenter: number,
  halfDepthZ: number,
  bays: number,
  chordThickness: number,
  braceThickness: number,
): void {
  const zOffsets = [-halfDepthZ, halfDepthZ]
  for (const dz of zOffsets) {
    out.push({
      a: new THREE.Vector3(x0, yBottom, zCenter + dz),
      b: new THREE.Vector3(x1, yBottom, zCenter + dz),
      thickness: chordThickness,
    })
    out.push({
      a: new THREE.Vector3(x0, yTop, zCenter + dz),
      b: new THREE.Vector3(x1, yTop, zCenter + dz),
      thickness: chordThickness,
    })
  }

  for (let b = 0; b <= bays; b++) {
    const t = b / bays
    const x = THREE.MathUtils.lerp(x0, x1, t)
    out.push({
      a: new THREE.Vector3(x, yBottom, zCenter - halfDepthZ),
      b: new THREE.Vector3(x, yBottom, zCenter + halfDepthZ),
      thickness: braceThickness,
    })
    out.push({
      a: new THREE.Vector3(x, yTop, zCenter - halfDepthZ),
      b: new THREE.Vector3(x, yTop, zCenter + halfDepthZ),
      thickness: braceThickness,
    })
    if (b < bays) {
      const xn = THREE.MathUtils.lerp(x0, x1, (b + 1) / bays)
      for (const dz of zOffsets) {
        out.push({
          a: new THREE.Vector3(x, yBottom, zCenter + dz),
          b: new THREE.Vector3(xn, yTop, zCenter + dz),
          thickness: braceThickness * 0.9,
        })
        out.push({
          a: new THREE.Vector3(x, yTop, zCenter + dz),
          b: new THREE.Vector3(xn, yBottom, zCenter + dz),
          thickness: braceThickness * 0.9,
        })
      }
    }
  }
}

/**
 * Builds a complete 3-phase 220kV step-up / autotransformer unit (modeled from ref_04.jpg AT4!)
 * with radiator fin banks, angled cylindrical conservator tank, Red/Green/Yellow lathe-turned
 * porcelain HV bushings, and red deluge fire-protection ring pipe.
 */
function create220kVTransformerAssembly(
  unitName: string,
  materials: {
    tankMat: THREE.Material
    radiatorMat: THREE.Material
    porcelainMat: THREE.Material
    phaseRedMat: THREE.Material
    phaseGreenMat: THREE.Material
    phaseYellowMat: THREE.Material
    firePipeMat: THREE.Material
  },
  insulatorGeo: THREE.BufferGeometry,
): { group: THREE.Group; phaseTipNodes: THREE.Object3D[] } {
  const group = new THREE.Group()
  group.name = unitName

  // Main oil-filled steel tank (trapezoidal beveled top cover)
  const mainTank = new THREE.Mesh(
    createBatteredFrustumGeometry(5.6, 3.3, 5.4, 3.15, 0.25, 3.85),
    materials.tankMat,
  )
  mainTank.position.y = 0
  group.add(mainTank)

  // Concrete rail skids
  for (const sx of [-1.8, 1.8]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 3.6), materials.radiatorMat)
    skid.position.set(sx, 0.125, 0)
    group.add(skid)
  }

  // Instanced cooling radiator fin banks along front & back (+Z / -Z)
  const finCount = 24
  const finGeo = new THREE.BoxGeometry(0.09, 2.55, 0.78)
  const finInst = new THREE.InstancedMesh(finGeo, materials.radiatorMat, finCount * 2)
  const dummy = new THREE.Object3D()
  let finIdx = 0
  for (const zSide of [-1, 1]) {
    for (let i = 0; i < finCount; i++) {
      const fx = -2.3 + (i / (finCount - 1)) * 4.6
      dummy.position.set(fx, 2.08, zSide * 2.02)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      finInst.setMatrixAt(finIdx++, dummy.matrix)
    }
  }
  finInst.instanceMatrix.needsUpdate = true
  group.add(finInst)

  // Cylindrical conservator expansion tank mounted high on side brackets (ref_04.jpg)
  const conservator = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 4.2, 14),
    materials.tankMat,
  )
  conservator.rotation.z = Math.PI * 0.5
  conservator.position.set(-0.6, 4.95, -1.35)
  group.add(conservator)

  for (const bx of [-2.0, 0.8]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.9), materials.radiatorMat)
    bracket.position.set(bx, 4.25, -1.15)
    bracket.rotation.x = -0.25
    group.add(bracket)
  }

  // 3-phase 220kV turrets + angled ribbed brown porcelain bushings with Red / Green / Yellow phase caps (ref_04.jpg!)
  const phaseMats = [materials.phaseRedMat, materials.phaseGreenMat, materials.phaseYellowMat]
  const phaseXs = [-1.65, 0, 1.65]
  const phaseTipNodes: THREE.Object3D[] = []

  phaseXs.forEach((px, pIdx) => {
    const turretPivot = new THREE.Group()
    turretPivot.position.set(px, 3.82, 0.35)
    turretPivot.rotation.x = 0.14 // Slight forward rake just like ref_04.jpg

    const turretBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.4, 0.72, 10),
      materials.tankMat,
    )
    turretBase.position.y = 0.36
    turretPivot.add(turretBase)

    const bushing = new THREE.Mesh(insulatorGeo, materials.porcelainMat)
    bushing.position.y = 0.72
    turretPivot.add(bushing)

    // EVN Phase A/B/C color-coded terminal cap (Red / Green / Yellow)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.28, 10), phaseMats[pIdx])
    cap.position.y = 3.22
    turretPivot.add(cap)

    const tipSocket = new THREE.Object3D()
    tipSocket.name = `${unitName}_phaseTip_${pIdx}`
    tipSocket.position.set(0, 3.42, 0)
    turretPivot.add(tipSocket)
    phaseTipNodes.push(tipSocket)

    group.add(turretPivot)
  })

  // Red deluge fire-protection ring pipe around tank (visible in EVN 220kV transformer yard)
  const pipeSegs: StrutSegment[] = [
    { a: new THREE.Vector3(-3.1, 3.3, 2.55), b: new THREE.Vector3(3.1, 3.3, 2.55), thickness: 0.08 },
    { a: new THREE.Vector3(-3.1, 3.3, -2.55), b: new THREE.Vector3(3.1, 3.3, -2.55), thickness: 0.08 },
    { a: new THREE.Vector3(-3.1, 3.3, -2.55), b: new THREE.Vector3(-3.1, 3.3, 2.55), thickness: 0.08 },
    { a: new THREE.Vector3(3.1, 3.3, -2.55), b: new THREE.Vector3(3.1, 3.3, 2.55), thickness: 0.08 },
    { a: new THREE.Vector3(-3.1, 0.1, 2.55), b: new THREE.Vector3(-3.1, 3.3, 2.55), thickness: 0.08 },
    { a: new THREE.Vector3(3.1, 0.1, 2.55), b: new THREE.Vector3(3.1, 3.3, 2.55), thickness: 0.08 },
  ]
  group.add(buildInstancedStruts(pipeSegs, materials.firePipeMat, `${unitName}_delugePipe`))

  return { group, phaseTipNodes }
}

// ---------------------------------------------------------------------------
// 1. Powerhouse Procedural Builder (`Nhà máy Thủy điện Tuyên Quang` 342 MW)
// ---------------------------------------------------------------------------

export function createPowerhouseGroup(
  options: PowerhouseBuildOptions = {},
): HeroObjectBuildResult {
  const scale = options.scale ?? 1
  const craneRatio = THREE.MathUtils.clamp(options.cranePositionRatio ?? 0.14, -0.85, 0.85)
  const nightGlow = options.nightGlowIntensity ?? 0.22

  const root = new THREE.Group()
  root.name = 'TuyenQuangPowerhouse342MW'

  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  // Palette-locked matte gouache materials (roughness >= 0.74, metalness <= 0.08)
  const creamWallMat = makeGouacheMaterial({
    color: '#efe7d4',
    map: getWeatheredConcreteTexture(5, 2, true),
    roughness: 0.82,
  })
  const concreteStructuralMat = makeGouacheMaterial({
    color: '#e3dac5',
    map: getWeatheredConcreteTexture(4, 2, false),
    roughness: 0.84,
  })
  const weatheredSubMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.concreteWeathered,
    map: getWeatheredConcreteTexture(6, 3, false),
    roughness: 0.9,
  })
  const riprapMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.riprapWarmGrey,
    map: getRiprapMasonryTexture(8, 3),
    roughness: 0.92,
  })
  const mossWaterlineMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.richMoss,
    roughness: 0.92,
  })
  const terracottaRoofMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.terracottaRoof,
    map: getTerracottaRoofTexture(12, 3),
    roughness: 0.8,
  })
  const roofUnderEaveMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.creamMarking,
    roughness: 0.85,
  })
  const evnBlueFasciaMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.pontoonBlue,
    roughness: 0.78,
  })
  const windowFrameMat = makeGouacheMaterial({
    color: '#38434f',
    roughness: 0.8,
  })
  const safetyYellowMat = makeGouacheMaterial({
    color: '#e5b53a',
    roughness: 0.76,
    metalness: 0.06,
  })
  const craneCabOrangeMat = makeGouacheMaterial({
    color: '#cf653c',
    roughness: 0.78,
  })
  const galvanizedSteelMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.steelBlueGrey,
    roughness: 0.76,
    metalness: 0.08,
  })
  const transformerTankMat = makeGouacheMaterial({
    color: '#b7bcc0',
    roughness: 0.78,
    metalness: 0.07,
  })
  const porcelainBrownMat = makeGouacheMaterial({
    color: '#6b4232',
    roughness: 0.74,
    metalness: 0.05,
  })
  const phaseRedMat = makeGouacheMaterial({ color: '#c44536', roughness: 0.76 })
  const phaseGreenMat = makeGouacheMaterial({ color: '#3b8c5a', roughness: 0.76 })
  const phaseYellowMat = makeGouacheMaterial({ color: '#dfb13b', roughness: 0.76 })
  const darkThroatMat = makeGouacheMaterial({ color: '#24353c', roughness: 0.92 })

  // Nocturnal emissive materials
  const turbineWindowGlowMat = makeNocturnalEmissiveMaterial(
    '#4c5d6b',
    KAZUO_OGA_PALETTE.lanternAmber,
    nightGlow,
  )
  const lanternBulbMat = makeNocturnalEmissiveMaterial(
    '#f6df9e',
    KAZUO_OGA_PALETTE.lanternAmber,
    nightGlow * 1.45,
  )
  nocturnalMaterials.push(turbineWindowGlowMat, lanternBulbMat)

  // -------------------------------------------------------------------------
  // PASS 1: Blockout & Deep Slope-Safe Foundation Skirt (y = -14m .. 0m)
  // -------------------------------------------------------------------------
  const foundationSkirtGroup = new THREE.Group()
  foundationSkirtGroup.name = 'foundationSkirtGroup'
  namedNodes.foundationSkirtGroup = foundationSkirtGroup
  root.add(foundationSkirtGroup)

  // Deep battered stone-riprap embankment & dam-toe apron (y = -14m .. 0m)
  // Positioned under the machine hall & upstream transformer deck (Z: -25 .. +16.2)
  // so the 6 downstream tailrace draft-tube portals (Z: +16.8 .. +23) remain 100% open to the river!
  const mainSubPlinth = new THREE.Mesh(
    createBatteredFrustumGeometry(102, 41, 94, 36.5, -14.0, -0.2),
    riprapMat,
  )
  mainSubPlinth.position.set(1, 0, -2.5)
  foundationSkirtGroup.add(mainSubPlinth)

  // Left-flank (-X) riprap training wall wing beside tailrace bay 1
  const leftFlankWing = new THREE.Mesh(
    createBatteredFrustumGeometry(8.5, 13.5, 5.5, 11.2, -14.0, 0.05),
    riprapMat,
  )
  leftFlankWing.position.set(-46.5, 0, 18.2)
  foundationSkirtGroup.add(leftFlankWing)

  // Right-side (+X) sloped stone revetment berm retracted cleanly inward into the bank (zero overhang over water)
  const rightBerm = new THREE.Mesh(
    createBatteredFrustumGeometry(21.0, 17.5, 16.5, 13.5, -14.0, 0.05),
    riprapMat,
  )
  rightBerm.position.set(28.5, 0, 6.0)
  foundationSkirtGroup.add(rightBerm)

  // Concrete top apron slab across powerhouse + erection bay + upstream transformer deck
  const mainApronSlab = new THREE.Mesh(
    createBatteredFrustumGeometry(95, 37, 94, 36.4, -0.4, 0.15),
    concreteStructuralMat,
  )
  mainApronSlab.position.set(1, 0, -2.2)
  foundationSkirtGroup.add(mainApronSlab)

  // -------------------------------------------------------------------------
  // PASS 2: Structural Sub-Assemblies (Tailrace Piers, Hall Shell, Pilasters,
  //         Pitched Terracotta Roof, Gantry Crane, Upstream Takeoff A-Frames)
  // -------------------------------------------------------------------------

  // 2A. Tailrace Draft-Tube Bays (3 Francis units × 2 rectangular bays = 6 portals, y = -13.5m .. 0m)
  const tailraceDraftTubeBaysGroup = new THREE.Group()
  tailraceDraftTubeBaysGroup.name = 'tailraceDraftTubeBaysGroup'
  namedNodes.tailraceDraftTubeBaysGroup = tailraceDraftTubeBaysGroup
  root.add(tailraceDraftTubeBaysGroup)

  const bayStartX = -43.0
  const bayTotalW = 66.0 // spans X: -43 .. +23 under the 3-unit machine hall
  const bayCount = 6
  const bayPitch = bayTotalW / bayCount

  // Dark recessed backplane inside tailrace draft-tube throats so portals read crisply
  const throatBackWall = new THREE.Mesh(
    new THREE.BoxGeometry(bayTotalW - 1.2, 13.0, 3.2),
    darkThroatMat,
  )
  throatBackWall.position.set(bayStartX + bayTotalW * 0.5, -6.7, 17.6)
  tailraceDraftTubeBaysGroup.add(throatBackWall)

  // 7 vertical battered concrete tailrace piers + stoplog guide grooves (ref_01 & ref_02!)
  const stoplogSegments: StrutSegment[] = []
  for (let i = 0; i <= bayCount; i++) {
    const px = bayStartX + i * bayPitch
    const pierW = i === 0 || i === bayCount ? 2.5 : i % 2 === 0 ? 2.2 : 1.55
    const pier = new THREE.Mesh(
      createBatteredFrustumGeometry(pierW + 0.35, 6.2, pierW, 5.2, -13.8, -0.15),
      weatheredSubMat,
    )
    pier.position.set(px, 0, 19.6)
    tailraceDraftTubeBaysGroup.add(pier)

    // Waterline moss/silt collar near tailrace water elevation (y = -8.8m .. -6.4m)
    const mossCollar = new THREE.Mesh(
      new THREE.BoxGeometry(pierW + 0.32, 2.2, 5.85),
      mossWaterlineMat,
    )
    mossCollar.position.set(px, -7.6, 19.65)
    tailraceDraftTubeBaysGroup.add(mossCollar)

    // Steel stoplog guide channels on pier sides
    stoplogSegments.push({
      a: new THREE.Vector3(px, -11.5, 21.85),
      b: new THREE.Vector3(px, -0.1, 21.85),
      thickness: 0.16,
    })
  }
  tailraceDraftTubeBaysGroup.add(
    buildInstancedStruts(stoplogSegments, galvanizedSteelMat, 'tailraceStoplogGuides'),
  )

  // Deep concrete lintel beam & chamfered portal headers above the 6 draft-tube openings
  const tailraceHeaderBeam = new THREE.Mesh(
    createBatteredFrustumGeometry(bayTotalW + 3.2, 5.8, bayTotalW + 3.4, 6.3, -2.3, 0.15),
    concreteStructuralMat,
  )
  tailraceHeaderBeam.position.set(bayStartX + bayTotalW * 0.5, 0, 19.8)
  tailraceDraftTubeBaysGroup.add(tailraceHeaderBeam)

  //Submerged tailrace training sill / apron floor
  const tailraceApronFloor = new THREE.Mesh(
    new THREE.BoxGeometry(bayTotalW + 6, 1.2, 10.5),
    weatheredSubMat,
  )
  tailraceApronFloor.position.set(bayStartX + bayTotalW * 0.5, -13.4, 22.8)
  tailraceDraftTubeBaysGroup.add(tailraceApronFloor)

  // 2B. Hollow Structural Machine Hall Shell + Right-End Erection Bay (`machineHallShellGroup`)
  //     Engineered for Zero-Empty-Shells `[C]` Cutaway (`0` = 100% closed identical exterior;
  //     `1` = downstream roof hinged open 78° + front shutter retracted for unobstructed Preset 3 view!)
  const machineHallShellGroup = new THREE.Group()
  machineHallShellGroup.name = 'machineHallShellGroup'
  namedNodes.machineHallShellGroup = machineHallShellGroup
  root.add(machineHallShellGroup)

  // Main 3-unit turbine hall envelope: X in [-44, +26] (length 70m), Z in [-8.5, +12.5] (depth 21m), Y in [0.15, 17.5]
  const hallCenterX = -9.0
  const hallLengthX = 70.0
  const hallHeightY = 17.5
  const erectionCenterX = 35.25
  const erectionLengthX = 18.5
  const wallThick = 0.88
  const frontSillTopY = 1.65
  const frontSplitMidY = 12.58
  const ridgePeakY = 22.57 // roofBaseY (17.45) + 0.32 + 0.45 + 4.35

  // Upstream (-Z) full-height gallery wall (X: -44 .. +26, Z: -8.5 .. -7.62)
  const upstreamHallWall = new THREE.Mesh(
    new THREE.BoxGeometry(hallLengthX, hallHeightY - 0.15, wallThick),
    creamWallMat,
  )
  upstreamHallWall.position.set(hallCenterX, (hallHeightY + 0.15) * 0.5, -8.5 + wallThick * 0.5)
  machineHallShellGroup.add(upstreamHallWall)

  // NW (-X) full-height end wall + triangular gable tympanum under vaulted roof
  const nwEndWall = new THREE.Mesh(
    new THREE.BoxGeometry(wallThick, hallHeightY - 0.15, 21.0),
    creamWallMat,
  )
  nwEndWall.position.set(-44.0 + wallThick * 0.5, (hallHeightY + 0.15) * 0.5, 2.0)
  machineHallShellGroup.add(nwEndWall)

  const nwGableTympanum = new THREE.Mesh(
    createGableTympanumGeometry(wallThick, -8.5, 2.15, 12.5, hallHeightY - 0.08, ridgePeakY - 0.58),
    creamWallMat,
  )
  nwGableTympanum.position.set(-44.0 + wallThick * 0.5, 0, 0)
  machineHallShellGroup.add(nwGableTympanum)

  // Downstream (+Z) fixed lower observation dado/sill wall (Y: 0.15 .. 1.65m) + dressed sill coping
  const downstreamDadoWall = new THREE.Mesh(
    new THREE.BoxGeometry(hallLengthX, frontSillTopY - 0.15, wallThick),
    creamWallMat,
  )
  downstreamDadoWall.position.set(hallCenterX, (frontSillTopY + 0.15) * 0.5, 12.5 - wallThick * 0.5)
  machineHallShellGroup.add(downstreamDadoWall)

  const downstreamSillCoping = new THREE.Mesh(
    new THREE.BoxGeometry(hallLengthX + 0.2, 0.16, 1.08),
    concreteStructuralMat,
  )
  downstreamSillCoping.position.set(hallCenterX, frontSillTopY + 0.04, 12.08)
  machineHallShellGroup.add(downstreamSillCoping)

  // Structural crane-arch partition portal at X = +26.0 between Machine Hall and Erection Bay
  for (const [pz0, pz1] of [
    [-8.5, -4.3],
    [8.3, 12.5],
  ] as const) {
    const portalPier = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, hallHeightY - 0.15, pz1 - pz0),
      concreteStructuralMat,
    )
    portalPier.position.set(26.0, (hallHeightY + 0.15) * 0.5, (pz0 + pz1) * 0.5)
    machineHallShellGroup.add(portalPier)
  }
  const portalArchHeader = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 2.35, 12.8),
    concreteStructuralMat,
  )
  portalArchHeader.position.set(26.0, hallHeightY - 1.25, 2.0)
  machineHallShellGroup.add(portalArchHeader)

  // Right-end (+X) hollow Service / Erection Bay walls (X: +26 .. +44.5, Z: -8.2 .. +13.2)
  const erectionBackWall = new THREE.Mesh(
    new THREE.BoxGeometry(erectionLengthX, hallHeightY - 0.45, wallThick),
    concreteStructuralMat,
  )
  erectionBackWall.position.set(erectionCenterX, (hallHeightY - 0.15) * 0.5, -8.2 + wallThick * 0.5)
  machineHallShellGroup.add(erectionBackWall)

  const erectionFrontWall = new THREE.Mesh(
    new THREE.BoxGeometry(erectionLengthX, hallHeightY - 0.45, wallThick),
    concreteStructuralMat,
  )
  erectionFrontWall.position.set(erectionCenterX, (hallHeightY - 0.15) * 0.5, 13.2 - wallThick * 0.5)
  machineHallShellGroup.add(erectionFrontWall)

  const erectionEndWall = new THREE.Mesh(
    new THREE.BoxGeometry(wallThick, hallHeightY - 0.45, 21.4),
    concreteStructuralMat,
  )
  erectionEndWall.position.set(44.5 - wallThick * 0.5, (hallHeightY - 0.15) * 0.5, 2.5)
  machineHallShellGroup.add(erectionEndWall)

  const seGableTympanum = new THREE.Mesh(
    createGableTympanumGeometry(wallThick, -8.2, 2.15, 13.2, hallHeightY - 0.35, ridgePeakY - 0.58),
    concreteStructuralMat,
  )
  seGableTympanum.position.set(44.5 - wallThick * 0.5, 0, 0)
  machineHallShellGroup.add(seGableTympanum)

  // Orange-red corrugated heavy equipment roll-up door on +X gable end (ref_01 & ref_02!)
  const rollUpDoorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 6.4, 5.8),
    concreteStructuralMat,
  )
  rollUpDoorFrame.position.set(44.55, 3.35, 3.2)
  machineHallShellGroup.add(rollUpDoorFrame)

  const rollUpDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.75, 5.6, 4.9), craneCabOrangeMat)
  rollUpDoorLeaf.position.set(44.62, 2.95, 3.2)
  machineHallShellGroup.add(rollUpDoorLeaf)

  // Small concrete security guardhouse + terracotta canopy at SE corner of machine hall (ref_01.jpg!)
  const guardBooth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 3.4), creamWallMat)
  guardBooth.position.set(27.8, 1.75, 14.8)
  machineHallShellGroup.add(guardBooth)

  const guardRoof = new THREE.Mesh(
    createPitchedRoofGeometry(5.2, 4.2, 0.18, 0.65),
    terracottaRoofMat,
  )
  guardRoof.position.set(27.8, 3.35, 14.8)
  machineHallShellGroup.add(guardRoof)

  const doorwaySocket = new THREE.Object3D()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(45.2, 0.15, 3.2)
  machineHallShellGroup.add(doorwaySocket)
  namedNodes.doorwaySocket = doorwaySocket

  // Articulated Cutaway Front Shutter Groups (`0` = 100% flush closed exterior; `1` = open interior view)
  const lowerFrontCutawayGroup = new THREE.Group()
  lowerFrontCutawayGroup.name = 'lowerFrontCutawayGroup'
  namedNodes.lowerFrontCutawayGroup = lowerFrontCutawayGroup
  machineHallShellGroup.add(lowerFrontCutawayGroup)

  const lowerFrontWallMesh = new THREE.Mesh(
    new THREE.BoxGeometry(hallLengthX - 0.16, frontSplitMidY - frontSillTopY, wallThick),
    creamWallMat,
  )
  lowerFrontWallMesh.position.set(
    hallCenterX,
    (frontSillTopY + frontSplitMidY) * 0.5,
    12.5 - wallThick * 0.5,
  )
  lowerFrontCutawayGroup.add(lowerFrontWallMesh)

  const clerestoryHingeY = 17.38
  const clerestoryHingeZ = 12.55
  const clerestoryShutterPivot = new THREE.Group()
  clerestoryShutterPivot.name = 'clerestoryShutterPivot'
  clerestoryShutterPivot.position.set(hallCenterX, clerestoryHingeY, clerestoryHingeZ)
  namedNodes.clerestoryShutterPivot = clerestoryShutterPivot
  machineHallShellGroup.add(clerestoryShutterPivot)

  const upperFrontWallH = hallHeightY - frontSplitMidY
  const upperFrontWallMesh = new THREE.Mesh(
    new THREE.BoxGeometry(hallLengthX - 0.16, upperFrontWallH, wallThick),
    creamWallMat,
  )
  upperFrontWallMesh.position.set(
    0,
    (frontSplitMidY + hallHeightY) * 0.5 - clerestoryHingeY,
    12.5 - wallThick * 0.5 - clerestoryHingeZ,
  )
  clerestoryShutterPivot.add(upperFrontWallMesh)

  // 2C. Rhythmic Vertical Concrete Pilasters (`pilasterArrayGroup`, `instanced-repetition`)
  const pilasterArrayGroup = new THREE.Group()
  pilasterArrayGroup.name = 'pilasterArrayGroup'
  namedNodes.pilasterArrayGroup = pilasterArrayGroup
  root.add(pilasterArrayGroup)

  const hallBays = 9
  const pDummy = new THREE.Object3D()

  // Fixed upstream (-Z) full-height pilasters + downstream (+Z) lower dado pilaster plinths
  const upPilasterGeo = new THREE.BoxGeometry(1.15, hallHeightY - 0.2, 0.72)
  const upPilasterInst = new THREE.InstancedMesh(upPilasterGeo, concreteStructuralMat, hallBays + 1)
  const basePilasterH = frontSillTopY - 0.15
  const basePilasterGeo = new THREE.BoxGeometry(1.15, basePilasterH, 0.72)
  const basePilasterInst = new THREE.InstancedMesh(
    basePilasterGeo,
    concreteStructuralMat,
    hallBays + 1,
  )
  // Downstream lower-cutaway & upper-clerestory pilaster segments (coupled cleanly to front shutters)
  const midPilasterH = frontSplitMidY - frontSillTopY
  const midPilasterGeo = new THREE.BoxGeometry(1.15, midPilasterH, 0.72)
  const midPilasterInst = new THREE.InstancedMesh(midPilasterGeo, concreteStructuralMat, hallBays + 1)
  const topPilasterH = hallHeightY - 0.05 - frontSplitMidY
  const topPilasterGeo = new THREE.BoxGeometry(1.15, topPilasterH, 0.72)
  const topPilasterInst = new THREE.InstancedMesh(topPilasterGeo, concreteStructuralMat, hallBays + 1)

  for (let i = 0; i <= hallBays; i++) {
    const px = -43.2 + (i / hallBays) * (hallLengthX - 1.6)
    pDummy.position.set(px, hallHeightY * 0.5 + 0.05, -8.62)
    pDummy.updateMatrix()
    upPilasterInst.setMatrixAt(i, pDummy.matrix)

    pDummy.position.set(px, 0.15 + basePilasterH * 0.5, 12.62)
    pDummy.updateMatrix()
    basePilasterInst.setMatrixAt(i, pDummy.matrix)

    pDummy.position.set(px, frontSillTopY + midPilasterH * 0.5, 12.62)
    pDummy.updateMatrix()
    midPilasterInst.setMatrixAt(i, pDummy.matrix)

    pDummy.position.set(
      px - hallCenterX,
      frontSplitMidY + topPilasterH * 0.5 - clerestoryHingeY,
      12.62 - clerestoryHingeZ,
    )
    pDummy.updateMatrix()
    topPilasterInst.setMatrixAt(i, pDummy.matrix)
  }
  upPilasterInst.instanceMatrix.needsUpdate = true
  basePilasterInst.instanceMatrix.needsUpdate = true
  midPilasterInst.instanceMatrix.needsUpdate = true
  topPilasterInst.instanceMatrix.needsUpdate = true
  pilasterArrayGroup.add(upPilasterInst, basePilasterInst)
  lowerFrontCutawayGroup.add(midPilasterInst)
  clerestoryShutterPivot.add(topPilasterInst)

  // Perimeter concrete cornice & clerestory sill beams (hollow perimeter strips — zero interior slab!)
  for (const wy of [12.3, 17.2]) {
    // Upstream (-Z) full-length cornice strip
    const upCornice = new THREE.Mesh(
      new THREE.BoxGeometry(hallLengthX + erectionLengthX + 0.8, 0.62, 1.35),
      concreteStructuralMat,
    )
    upCornice.position.set(0.25, wy, -8.32)
    pilasterArrayGroup.add(upCornice)

    // Erection bay (+Z) fixed cornice strip
    const erFrontCornice = new THREE.Mesh(
      new THREE.BoxGeometry(erectionLengthX + 0.6, 0.62, 1.35),
      concreteStructuralMat,
    )
    erFrontCornice.position.set(erectionCenterX + 0.1, wy, 12.62)
    pilasterArrayGroup.add(erFrontCornice)

    // NW (-X) and SE (+X) end-gable cornice strips
    for (const endX of [-43.8, 44.3]) {
      const endCornice = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.62, 22.3),
        concreteStructuralMat,
      )
      endCornice.position.set(endX, wy, 2.15)
      pilasterArrayGroup.add(endCornice)
    }
  }
  // Machine-hall (+Z) front 12.3m sill beam & 17.2m eave cornice beam ride on their cutaway shutters
  const frontMidCornice = new THREE.Mesh(
    new THREE.BoxGeometry(hallLengthX - 0.1, 0.62, 1.35),
    concreteStructuralMat,
  )
  frontMidCornice.position.set(hallCenterX, 12.3, 12.62)
  lowerFrontCutawayGroup.add(frontMidCornice)

  const frontTopCornice = new THREE.Mesh(
    new THREE.BoxGeometry(hallLengthX - 0.1, 0.62, 1.35),
    concreteStructuralMat,
  )
  frontTopCornice.position.set(0, 17.2 - clerestoryHingeY, 12.62 - clerestoryHingeZ)
  clerestoryShutterPivot.add(frontTopCornice)

  // -------------------------------------------------------------------------
  // PASS 3: Form & Strong Detail (Windows, Articulated Cutaway Roof, Signboard,
  //         3x114 MW Machine Hall Interior, Tailrace Deck/Crane & 220kV Yard)
  // -------------------------------------------------------------------------

  // 3A. Tall Multi-Mullion Industrial Turbine-Hall Windows & Clerestory Ribbon (`industrialWindowsGroup`)
  const industrialWindowsGroup = new THREE.Group()
  industrialWindowsGroup.name = 'industrialWindowsGroup'
  namedNodes.industrialWindowsGroup = industrialWindowsGroup
  root.add(industrialWindowsGroup)

  const baySpanX = (hallLengthX - 1.6) / hallBays
  const lowerWinW = baySpanX - 1.55
  const lowerWinH = 9.2
  const upperWinH = 3.1

  const lowerPaneGeo = new THREE.BoxGeometry(lowerWinW, lowerWinH, 0.24)
  const upperPaneGeo = new THREE.BoxGeometry(lowerWinW, upperWinH, 0.24)

  // Upstream (-Z) fixed panes & mullions
  const upLowerPaneInst = new THREE.InstancedMesh(lowerPaneGeo, turbineWindowGlowMat, hallBays)
  const upUpperPaneInst = new THREE.InstancedMesh(upperPaneGeo, turbineWindowGlowMat, hallBays)
  // Downstream (+Z) cutaway panes & mullions
  const downLowerPaneInst = new THREE.InstancedMesh(lowerPaneGeo, turbineWindowGlowMat, hallBays)
  const downUpperPaneInst = new THREE.InstancedMesh(upperPaneGeo, turbineWindowGlowMat, hallBays)

  const upMullionSegs: StrutSegment[] = []
  const downLowerMullionSegs: StrutSegment[] = []
  const downUpperMullionSegs: StrutSegment[] = []

  for (let i = 0; i < hallBays; i++) {
    const cx = -43.2 + (i + 0.5) * baySpanX

    // Upstream (-Z = -8.52)
    pDummy.position.set(cx, 6.4, -8.52)
    pDummy.updateMatrix()
    upLowerPaneInst.setMatrixAt(i, pDummy.matrix)

    pDummy.position.set(cx, 14.65, -8.52)
    pDummy.updateMatrix()
    upUpperPaneInst.setMatrixAt(i, pDummy.matrix)

    const zOutUp = -8.66
    for (const mxOff of [-lowerWinW * 0.25, 0, lowerWinW * 0.25]) {
      upMullionSegs.push(
        {
          a: new THREE.Vector3(cx + mxOff, 1.8, zOutUp),
          b: new THREE.Vector3(cx + mxOff, 11.0, zOutUp),
          thickness: 0.11,
        },
        {
          a: new THREE.Vector3(cx + mxOff, 13.1, zOutUp),
          b: new THREE.Vector3(cx + mxOff, 16.2, zOutUp),
          thickness: 0.1,
        },
      )
    }
    for (const my of [4.1, 6.4, 8.7]) {
      upMullionSegs.push({
        a: new THREE.Vector3(cx - lowerWinW * 0.5, my, zOutUp),
        b: new THREE.Vector3(cx + lowerWinW * 0.5, my, zOutUp),
        thickness: 0.1,
      })
    }

    // Downstream (+Z = +12.52) — lower on `lowerFrontCutawayGroup`, upper on `clerestoryShutterPivot`
    pDummy.position.set(cx, 6.4, 12.52)
    pDummy.updateMatrix()
    downLowerPaneInst.setMatrixAt(i, pDummy.matrix)

    pDummy.position.set(cx - hallCenterX, 14.65 - clerestoryHingeY, 12.52 - clerestoryHingeZ)
    pDummy.updateMatrix()
    downUpperPaneInst.setMatrixAt(i, pDummy.matrix)

    const zOutDown = 12.66
    const zOutDownRel = zOutDown - clerestoryHingeZ
    for (const mxOff of [-lowerWinW * 0.25, 0, lowerWinW * 0.25]) {
      downLowerMullionSegs.push({
        a: new THREE.Vector3(cx + mxOff, 1.8, zOutDown),
        b: new THREE.Vector3(cx + mxOff, 11.0, zOutDown),
        thickness: 0.11,
      })
      downUpperMullionSegs.push({
        a: new THREE.Vector3(cx - hallCenterX + mxOff, 13.1 - clerestoryHingeY, zOutDownRel),
        b: new THREE.Vector3(cx - hallCenterX + mxOff, 16.2 - clerestoryHingeY, zOutDownRel),
        thickness: 0.1,
      })
    }
    for (const my of [4.1, 6.4, 8.7]) {
      downLowerMullionSegs.push({
        a: new THREE.Vector3(cx - lowerWinW * 0.5, my, zOutDown),
        b: new THREE.Vector3(cx + lowerWinW * 0.5, my, zOutDown),
        thickness: 0.1,
      })
    }
  }
  upLowerPaneInst.instanceMatrix.needsUpdate = true
  upUpperPaneInst.instanceMatrix.needsUpdate = true
  downLowerPaneInst.instanceMatrix.needsUpdate = true
  downUpperPaneInst.instanceMatrix.needsUpdate = true

  industrialWindowsGroup.add(
    upLowerPaneInst,
    upUpperPaneInst,
    buildInstancedStruts(upMullionSegs, windowFrameMat, 'turbineUpstreamWindowMullions'),
  )
  lowerFrontCutawayGroup.add(
    downLowerPaneInst,
    buildInstancedStruts(downLowerMullionSegs, windowFrameMat, 'turbineFrontLowerMullions'),
  )
  clerestoryShutterPivot.add(
    downUpperPaneInst,
    buildInstancedStruts(downUpperMullionSegs, windowFrameMat, 'turbineFrontUpperMullions'),
  )

  // Upper clerestory windows on the right-end erection bay (+Z and +X faces, ref_01.jpg!)
  for (const ex of [30.6, 35.4, 40.2]) {
    const eWin = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 0.25), turbineWindowGlowMat)
    eWin.position.set(ex, 14.5, 13.02)
    industrialWindowsGroup.add(eWin)
  }
  for (const ez of [-3.2, 3.2, 9.2]) {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.8, 3.8), turbineWindowGlowMat)
    sideWin.position.set(44.48, 13.6, ez)
    industrialWindowsGroup.add(sideWin)
  }

  // 3B. Ridge-Articulated Pitched Terracotta-Red Roof + EVN Blue Fascia (`terracottaRoofGroup`)
  const terracottaRoofGroup = new THREE.Group()
  terracottaRoofGroup.name = 'terracottaRoofGroup'
  namedNodes.terracottaRoofGroup = terracottaRoofGroup
  root.add(terracottaRoofGroup)

  const roofLengthX = 92.2
  const roofDepthZ = 25.4
  const halfRoofZ = roofDepthZ * 0.5
  const roofCenterX = 0.25
  const roofCenterZ = 2.15
  const roofBaseY = 17.45

  // Upstream (-Z) fixed vaulted roof slope (`Z: -10.55 .. +2.15`, anchored at ridge peak `Y = 22.57`)
  const upstreamRoofSlope = new THREE.Mesh(
    createVaultedHalfRoofSlabGeometry(roofLengthX, halfRoofZ, 4.35, 0.77, 0.68, -1),
    terracottaRoofMat,
  )
  upstreamRoofSlope.position.set(roofCenterX, ridgePeakY, roofCenterZ)
  terracottaRoofGroup.add(upstreamRoofSlope)

  // Upstream EVN cobalt-blue eave fascia trim + upstream half-gable bargeboards
  const upstreamEaveFascia = new THREE.Mesh(
    new THREE.BoxGeometry(roofLengthX + 0.2, 0.92, 0.18),
    evnBlueFasciaMat,
  )
  upstreamEaveFascia.position.set(roofCenterX, roofBaseY + 0.55, roofCenterZ - halfRoofZ - 0.06)
  terracottaRoofGroup.add(upstreamEaveFascia)

  const upstreamBargeGeo = createVaultedHalfRoofSlabGeometry(0.22, halfRoofZ + 0.1, 4.35, 0.95, 0.85, -1)
  for (const gx of [roofCenterX + roofLengthX * 0.5 + 0.05, roofCenterX - roofLengthX * 0.5 - 0.05]) {
    const upGableTrim = new THREE.Mesh(upstreamBargeGeo, evnBlueFasciaMat)
    upGableTrim.position.set(gx, ridgePeakY + 0.2, roofCenterZ)
    terracottaRoofGroup.add(upGableTrim)
  }

  // Raised ridge ventilator monitor along the turbine hall crown (`Z = roofCenterZ`)
  const ridgeMonitorWall = new THREE.Mesh(
    new THREE.BoxGeometry(56.0, 1.15, 3.4),
    windowFrameMat,
  )
  ridgeMonitorWall.position.set(-7.0, roofBaseY + 4.75, roofCenterZ)
  terracottaRoofGroup.add(ridgeMonitorWall)

  const ridgeMonitorCap = new THREE.Mesh(
    createPitchedRoofGeometry(57.4, 4.3, 0.18, 0.72),
    terracottaRoofMat,
  )
  ridgeMonitorCap.position.set(-7.0, roofBaseY + 5.25, roofCenterZ)
  terracottaRoofGroup.add(ridgeMonitorCap)

  // Downstream (+Z) ridge-hinged roof flap (`downstreamRoofFlapPivot` at `(0.25, 22.57, 2.15)`)
  // Opens `0° -> 78°` upward/back along the ridge beam on `[C]` Cutaway!
  const downstreamRoofFlapPivot = new THREE.Group()
  downstreamRoofFlapPivot.name = 'downstreamRoofFlapPivot'
  downstreamRoofFlapPivot.position.set(roofCenterX, ridgePeakY, roofCenterZ)
  namedNodes.downstreamRoofFlapPivot = downstreamRoofFlapPivot
  terracottaRoofGroup.add(downstreamRoofFlapPivot)

  const downstreamRoofSlope = new THREE.Mesh(
    createVaultedHalfRoofSlabGeometry(roofLengthX, halfRoofZ, 4.35, 0.77, 0.68, 1),
    terracottaRoofMat,
  )
  downstreamRoofFlapPivot.add(downstreamRoofSlope)

  // Warm cream under-roof acoustic soffit liner & steel purlins visible when hinged open `78°`!
  const underRoofLinerLenZ = Math.hypot(halfRoofZ - 2.25, 4.44)
  const underRoofPitch = Math.atan2(4.44, halfRoofZ - 2.25)
  const underRoofLiner = new THREE.Mesh(
    new THREE.BoxGeometry(roofLengthX - 1.2, 0.12, underRoofLinerLenZ),
    roofUnderEaveMat,
  )
  underRoofLiner.position.set(0, -2.92, (halfRoofZ - 2.25) * 0.5)
  underRoofLiner.rotation.x = underRoofPitch
  downstreamRoofFlapPivot.add(underRoofLiner)

  for (const purlinFrac of [0.24, 0.52, 0.78]) {
    const purlin = new THREE.Mesh(
      new THREE.BoxGeometry(roofLengthX - 1.4, 0.24, 0.22),
      galvanizedSteelMat,
    )
    purlin.position.set(
      0,
      -0.75 - purlinFrac * 4.25,
      purlinFrac * (halfRoofZ - 2.25),
    )
    purlin.rotation.x = underRoofPitch
    downstreamRoofFlapPivot.add(purlin)
  }

  const downstreamEaveFascia = new THREE.Mesh(
    new THREE.BoxGeometry(roofLengthX + 0.2, 0.92, 0.18),
    evnBlueFasciaMat,
  )
  downstreamEaveFascia.position.set(0, roofBaseY + 0.55 - ridgePeakY, halfRoofZ + 0.06)
  downstreamRoofFlapPivot.add(downstreamEaveFascia)

  const downstreamBargeGeo = createVaultedHalfRoofSlabGeometry(0.22, halfRoofZ + 0.1, 4.35, 0.95, 0.85, 1)
  for (const gxOff of [roofLengthX * 0.5 + 0.05, -roofLengthX * 0.5 - 0.05]) {
    const downGableTrim = new THREE.Mesh(downstreamBargeGeo, evnBlueFasciaMat)
    downGableTrim.position.set(gxOff, 0.2, 0)
    downstreamRoofFlapPivot.add(downGableTrim)
  }

  // 3C. Vietnamese Facade Signboard (`facadeSignboardGroup`) — rides cleanly on downstream roof eave!
  //     Positioned in `downstreamRoofFlapPivot` local coords so at `cutawayAmount01 = 0` its world
  //     transform is 100% identical to `(-8.5, roofBaseY + 0.95, roofCenterZ + halfRoofZ + 0.28)`!
  const facadeSignboardGroup = new THREE.Group()
  facadeSignboardGroup.name = 'facadeSignboardGroup'
  facadeSignboardGroup.position.set(-roofCenterX, -ridgePeakY, -roofCenterZ)
  namedNodes.facadeSignboardGroup = facadeSignboardGroup
  downstreamRoofFlapPivot.add(facadeSignboardGroup)

  const signMat = makeGouacheMaterial({
    color: '#ffffff',
    map: getVietnameseSignTexture(
      'ph_main_signboard',
      'NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG',
      'CÔNG SUẤT 342 MW  •  EVN',
    ),
    roughness: 0.76,
  })
  const signBacking = new THREE.Mesh(new THREE.BoxGeometry(24.5, 2.75, 0.36), evnBlueFasciaMat)
  signBacking.position.set(-8.5, roofBaseY + 0.95, roofCenterZ + halfRoofZ + 0.28)
  facadeSignboardGroup.add(signBacking)

  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(24.1, 2.55), signMat)
  signFace.position.set(-8.5, roofBaseY + 0.95, roofCenterZ + halfRoofZ + 0.48)
  facadeSignboardGroup.add(signFace)

  const signLightBar = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.16, 0.24), lanternBulbMat)
  signLightBar.position.set(-8.5, roofBaseY + 2.42, roofCenterZ + halfRoofZ + 0.52)
  facadeSignboardGroup.add(signLightBar)

  // 3C-Interior. Studio Ghibli Gouache EVN `3 x 114 MW` Machine Hall Interior (`machineHallInteriorGroup`)
  const machineHallInteriorGroup = new THREE.Group()
  machineHallInteriorGroup.name = 'machineHallInteriorGroup'
  namedNodes.machineHallInteriorGroup = machineHallInteriorGroup
  root.add(machineHallInteriorGroup)

  const terrazzoFloorMat = makeGouacheMaterial({
    color: '#ffffff',
    map: getMachineHallTerrazzoTexture(18, 5),
    roughness: 0.78,
    metalness: 0.03,
  })
  const copperPoleMat = makeGouacheMaterial({
    color: '#d48634',
    roughness: 0.75,
    metalness: 0.08,
  })
  const copperCoilDarkMat = makeGouacheMaterial({
    color: '#9e5628',
    roughness: 0.78,
    metalness: 0.07,
  })
  const statorCoreIronMat = makeGouacheMaterial({
    color: '#34414c',
    roughness: 0.82,
    metalness: 0.08,
  })
  const forgedShaftMat = makeGouacheMaterial({
    color: '#637382',
    roughness: 0.76,
    metalness: 0.08,
  })
  const controlCabinetSlateMat = makeGouacheMaterial({
    color: '#2e4152',
    roughness: 0.8,
    metalness: 0.05,
  })
  const timberCribMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.warmTimber,
    roughness: 0.86,
    metalness: 0.02,
  })
  const scadaMimicGlowMat = makeNocturnalEmissiveMaterial(
    '#f2d27a',
    KAZUO_OGA_PALETTE.lanternAmber,
    Math.max(0.32, nightGlow * 1.25),
  )
  nocturnalMaterials.push(scadaMimicGlowMat)

  const hallUnitXs: readonly [number, number, number] = [-31.0, -9.0, 13.0]
  const hallUnitZ = 2.2
  const floorTopY = 0.54
  const pitWellRadius = 4.92

  // 1. Checkered Terrazzo / Concrete Generator Hall Floor with 3 Recessed Francis Pit Cutouts
  const perforatedFloorGeo = createPerforatedTerrazzoFloorGeometry(
    -43.1,
    43.6,
    -7.55,
    11.55,
    0.16,
    floorTopY,
    [
      [hallUnitXs[0], hallUnitZ],
      [hallUnitXs[1], hallUnitZ],
      [hallUnitXs[2], hallUnitZ],
    ],
    pitWellRadius,
  )
  const hallTerrazzoFloor = new THREE.Mesh(perforatedFloorGeo, terrazzoFloorMat)
  hallTerrazzoFloor.name = 'machineHallCheckeredTerrazzoFloor'
  machineHallInteriorGroup.add(hallTerrazzoFloor)

  // Safety-yellow inspection aisle boundary stripes along downstream & upstream walkways
  for (const aisleZ of [-4.45, 9.25]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(67.2, 0.02, 0.18), safetyYellowMat)
    stripe.position.set(-9.0, floorTopY + 0.015, aisleZ)
    machineHallInteriorGroup.add(stripe)
  }

  // Downstream interior observation-sill safety-yellow handrail (`Z = +11.38m`, visible in cutaway!)
  const interiorAisleRailSegs: StrutSegment[] = [
    { a: new THREE.Vector3(-42.8, 2.48, 11.38), b: new THREE.Vector3(24.8, 2.48, 11.38), thickness: 0.07 },
    { a: new THREE.Vector3(-42.8, 2.04, 11.38), b: new THREE.Vector3(24.8, 2.04, 11.38), thickness: 0.055 },
  ]
  for (let rx = -42.8; rx <= 24.81; rx += 4.225) {
    interiorAisleRailSegs.push({
      a: new THREE.Vector3(rx, frontSillTopY, 11.38),
      b: new THREE.Vector3(rx, 2.52, 11.38),
      thickness: 0.075,
    })
  }

  // 2. Shared Geometries for the `3 x 114 MW` Stator Barrels, Turbine Pits & Rotating Spider Rotors
  const pitLinerGeo = createHollowRingCylinderGeometry(4.68, 4.96, -1.55, floorTopY + 0.02, 28)
  const pitBaseFloorGeo = new THREE.CylinderGeometry(4.85, 4.85, 0.24, 28)
  const concretePitCurbGeo = createHollowRingCylinderGeometry(4.55, 5.42, floorTopY, 1.38, 28)
  const statorBlueBarrelGeo = createHollowRingCylinderGeometry(3.86, 4.98, 1.38, 3.68, 28)
  const statorCreamCrownGeo = createHollowRingCylinderGeometry(3.72, 5.08, 3.68, 4.06, 28)
  const statorLaminatedCoreGeo = createHollowRingCylinderGeometry(3.68, 3.88, 1.78, 3.48, 28)
  const statorEndCoilTorusGeo = new THREE.TorusGeometry(3.76, 0.14, 8, 32)
  statorEndCoilTorusGeo.rotateX(Math.PI * 0.5)
  const statorRailTorusGeo = new THREE.TorusGeometry(4.92, 0.042, 6, 32)
  statorRailTorusGeo.rotateX(Math.PI * 0.5)

  const rotorRimGeo = createHollowRingCylinderGeometry(2.86, 3.44, 2.02, 3.38, 28)
  const poleCount = 24
  const poleShoeGeo = new THREE.BoxGeometry(0.32, 1.42, 0.28)
  const exciterDrumGeo = new THREE.CylinderGeometry(1.36, 1.42, 0.76, 20)
  const pmgCapGeo = new THREE.CylinderGeometry(0.62, 0.74, 0.46, 16)

  const unitRotors: THREE.Group[] = []
  const statorRailPostSegs: StrutSegment[] = []

  hallUnitXs.forEach((ux, uIdx) => {
    const unitGroup = new THREE.Group()
    unitGroup.name = `hydroGeneratorUnit_H${uIdx + 1}`
    unitGroup.position.set(ux, 0, hallUnitZ)
    machineHallInteriorGroup.add(unitGroup)
    namedNodes[unitGroup.name] = unitGroup

    // Recessed Francis turbine pit liner & head-cover (`Y = -1.55m .. +0.54m`)
    unitGroup.add(new THREE.Mesh(pitLinerGeo, controlCabinetSlateMat))
    const pitFloor = new THREE.Mesh(pitBaseFloorGeo, darkThroatMat)
    pitFloor.position.y = -1.48
    unitGroup.add(pitFloor)

    const headCover = new THREE.Mesh(
      new THREE.CylinderGeometry(2.45, 2.85, 0.48, 20),
      evnBlueFasciaMat,
    )
    headCover.position.y = -1.05
    unitGroup.add(headCover)

    // Stationary Stator Housing Barrel (cream concrete plinth + EVN cobalt-blue barrel + cream walkway deck)
    unitGroup.add(new THREE.Mesh(concretePitCurbGeo, creamWallMat))
    unitGroup.add(new THREE.Mesh(statorBlueBarrelGeo, evnBlueFasciaMat))
    unitGroup.add(new THREE.Mesh(statorCreamCrownGeo, creamWallMat))
    unitGroup.add(new THREE.Mesh(statorLaminatedCoreGeo, statorCoreIronMat))

    for (const coilY of [1.76, 3.52]) {
      const endCoil = new THREE.Mesh(statorEndCoilTorusGeo, copperCoilDarkMat)
      endCoil.position.y = coilY
      unitGroup.add(endCoil)
    }

    // 12 radial air-cooler heat-exchanger panels around the EVN cobalt-blue stator barrel
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2
      const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.85, 0.22), creamWallMat)
      cooler.position.set(Math.sin(ang) * 5.02, 2.55, Math.cos(ang) * 5.02)
      cooler.rotation.y = ang
      unitGroup.add(cooler)
    }

    // Front EVN unit badge (`H1 / H2 / H3 — 114 MW`) facing Preset 3 (+Z)
    const unitBadge = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 0.14), safetyYellowMat)
    unitBadge.position.set(0, 2.75, 5.1)
    unitGroup.add(unitBadge)

    // Safety-yellow circular tubular handrails around the upper stator deck (`R = 4.92m, Y = 4.06..5.08m`)
    for (const railY of [4.56, 5.06]) {
      const railRing = new THREE.Mesh(statorRailTorusGeo, safetyYellowMat)
      railRing.position.y = railY
      unitGroup.add(railRing)
    }
    const postCount = 16
    for (let p = 0; p < postCount; p++) {
      const ang = (p / postCount) * Math.PI * 2
      // Leave a crisp stair entry gap on `-X` (`p === 12`)
      if (p === 12) continue
      const rx = ux + Math.cos(ang) * 4.92
      const rz = hallUnitZ + Math.sin(ang) * 4.92
      statorRailPostSegs.push({
        a: new THREE.Vector3(rx, 4.04, rz),
        b: new THREE.Vector3(rx, 5.1, rz),
        thickness: 0.065,
      })
    }

    // Steel access stairway climbing from terrazzo hall floor (`Y = 0.54`) up to stator deck (`Y = 4.02`)
    const stairGroup = new THREE.Group()
    stairGroup.position.set(-5.75, 0, 1.85)
    const stairRunZ = 3.8
    const stairRiseY = 3.48
    const stairLen = Math.hypot(stairRunZ, stairRiseY)
    const stairPitch = Math.atan2(stairRiseY, stairRunZ)
    for (const sxOff of [-0.46, 0.46]) {
      const stringer = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.22, stairLen),
        galvanizedSteelMat,
      )
      stringer.position.set(sxOff, floorTopY + stairRiseY * 0.5, 0)
      stringer.rotation.x = stairPitch
      stairGroup.add(stringer)

      const stairHandrail = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.06, stairLen),
        safetyYellowMat,
      )
      stairHandrail.position.set(sxOff, floorTopY + stairRiseY * 0.5 + 0.92, 0)
      stairHandrail.rotation.x = stairPitch
      stairGroup.add(stairHandrail)
    }
    for (let st = 0; st < 9; st++) {
      const f = (st + 0.5) / 9
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.07, 0.34), galvanizedSteelMat)
      tread.position.set(0, floorTopY + f * stairRiseY, (0.5 - f) * stairRunZ)
      stairGroup.add(tread)
    }
    unitGroup.add(stairGroup)

    // Stationary 4-arm EVN cobalt-blue upper bracket cross-bridge (`Giá chữ thập trên`) + thrust bearing pot
    // Oriented at 45° diagonals so all 4 cardinal sightlines into the open stator bore remain wide open!
    for (let arm = 0; arm < 4; arm++) {
      const ang = Math.PI * 0.25 + arm * Math.PI * 0.5
      const bracketArm = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.52, 3.05),
        evnBlueFasciaMat,
      )
      bracketArm.position.set(Math.sin(ang) * 2.48, 4.14, Math.cos(ang) * 2.48)
      bracketArm.rotation.y = ang
      unitGroup.add(bracketArm)
    }
    const thrustBearingHousing = new THREE.Mesh(
      createHollowRingCylinderGeometry(0.64, 1.16, 3.78, 4.48, 20),
      evnBlueFasciaMat,
    )
    unitGroup.add(thrustBearingHousing)

    // --- Rotating Vertical-Shaft Generator-Exciter Spider Rotor (`unitRotors[uIdx]`) ---
    const unitRotor = new THREE.Group()
    unitRotor.name = `unitRotor_${uIdx}`
    unitRotor.position.set(ux, 0, hallUnitZ)
    machineHallInteriorGroup.add(unitRotor)
    namedNodes[unitRotor.name] = unitRotor
    unitRotors.push(unitRotor)

    // Forged steel vertical main turbine-generator shaft (`Y = -1.25m .. +6.05m`) + coupling flange
    const mainShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.54, 0.58, 7.3, 18),
      forgedShaftMat,
    )
    mainShaft.position.y = 2.4
    unitRotor.add(mainShaft)

    const shaftCouplingFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 0.92, 0.32, 18),
      forgedShaftMat,
    )
    shaftCouplingFlange.position.y = 0.42
    unitRotor.add(shaftCouplingFlange)

    // 8-arm painted terracotta-orange & safety-yellow spider rotor hub + laminated rim (`Y = 2.02..3.38m`)
    const spiderHub = new THREE.Mesh(
      new THREE.CylinderGeometry(1.08, 1.14, 1.28, 16),
      craneCabOrangeMat,
    )
    spiderHub.position.y = 2.72
    unitRotor.add(spiderHub)

    unitRotor.add(new THREE.Mesh(rotorRimGeo, craneCabOrangeMat))

    for (let sp = 0; sp < 8; sp++) {
      const sAng = (sp / 8) * Math.PI * 2
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.96, 2.08),
        sp % 2 === 0 ? craneCabOrangeMat : safetyYellowMat,
      )
      spoke.position.set(Math.sin(sAng) * 1.94, 2.76, Math.cos(sAng) * 1.94)
      spoke.rotation.y = sAng
      unitRotor.add(spoke)
    }

    // 4 high-contrast cream/yellow phase-index lugs on upper rotor rim so rotation reads crisply at 220m!
    for (let m = 0; m < 4; m++) {
      const mAng = (m / 4) * Math.PI * 2
      const markerLug = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.16, 0.54),
        m % 2 === 0 ? safetyYellowMat : creamWallMat,
      )
      markerLug.position.set(Math.sin(mAng) * 3.14, 3.44, Math.cos(mAng) * 3.14)
      markerLug.rotation.y = mAng
      unitRotor.add(markerLug)
    }

    // 24 Salient Amber-Copper Field Winding Poles (`Vành cực từ đồng`) spinning inside stator bore!
    const copperPolesInst = new THREE.InstancedMesh(poleShoeGeo, copperPoleMat, poleCount)
    for (let p = 0; p < poleCount; p++) {
      const pAng = (p / poleCount) * Math.PI * 2
      pDummy.position.set(Math.sin(pAng) * 3.55, 2.72, Math.cos(pAng) * 3.55)
      pDummy.rotation.set(0, pAng, 0)
      pDummy.scale.set(1, 1, 1)
      pDummy.updateMatrix()
      copperPolesInst.setMatrixAt(p, pDummy.matrix)
    }
    copperPolesInst.instanceMatrix.needsUpdate = true
    unitRotor.add(copperPolesInst)

    // Elevated Brushless Exciter Rotor Drum, 6-Blade Cooling Fan & PMG Pilot Beacon (`Y = 4.55..6.18m`,
    // proud ABOVE the 4.06m stator deck so spinning motion is crystal-clear from shallow Preset 3!)
    const exciterDrum = new THREE.Mesh(exciterDrumGeo, copperPoleMat)
    exciterDrum.position.y = 4.96
    unitRotor.add(exciterDrum)

    for (let fb = 0; fb < 6; fb++) {
      const fAng = (fb / 6) * Math.PI * 2
      const fanBlade = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.34, 1.56),
        fb % 2 === 0 ? safetyYellowMat : creamWallMat,
      )
      fanBlade.position.set(Math.sin(fAng) * 0.96, 5.46, Math.cos(fAng) * 0.96)
      fanBlade.rotation.set(0.28, fAng, 0)
      unitRotor.add(fanBlade)
    }

    const pmgCap = new THREE.Mesh(pmgCapGeo, craneCabOrangeMat)
    pmgCap.position.y = 5.88
    unitRotor.add(pmgCap)

    const pmgBeaconStripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.18, 0.24),
      creamWallMat,
    )
    pmgBeaconStripe.position.y = 6.08
    unitRotor.add(pmgBeaconStripe)

    // Initial phase offset (120° three-unit visual stagger)
    unitRotor.rotation.y = (uIdx * Math.PI * 2) / 3
  })

  machineHallInteriorGroup.add(
    buildInstancedStruts(
      [...interiorAisleRailSegs, ...statorRailPostSegs],
      safetyYellowMat,
      'machineHallInteriorSafetyRailings',
    ),
  )

  // 3. Upstream (`-Z`) Governor Hydraulic Consoles, Oil Accumulators, SCADA Cabinets & Indoor IPB Ducts
  const upstreamGalleryPlatform = new THREE.Mesh(
    new THREE.BoxGeometry(68.4, 0.38, 2.95),
    concreteStructuralMat,
  )
  upstreamGalleryPlatform.position.set(-9.0, floorTopY + 0.19, -6.08)
  machineHallInteriorGroup.add(upstreamGalleryPlatform)

  const galleryRailSegs: StrutSegment[] = [
    { a: new THREE.Vector3(-42.8, 1.82, -4.68), b: new THREE.Vector3(24.8, 1.82, -4.68), thickness: 0.065 },
    { a: new THREE.Vector3(-42.8, 1.38, -4.68), b: new THREE.Vector3(24.8, 1.38, -4.68), thickness: 0.05 },
  ]
  for (let gx = -42.8; gx <= 24.81; gx += 5.63) {
    galleryRailSegs.push({
      a: new THREE.Vector3(gx, floorTopY + 0.36, -4.68),
      b: new THREE.Vector3(gx, 1.86, -4.68),
      thickness: 0.07,
    })
  }
  machineHallInteriorGroup.add(
    buildInstancedStruts(galleryRailSegs, safetyYellowMat, 'upstreamGalleryGuardrail'),
  )

  // Per-unit Digital Governor Cabinets, Twin High-Pressure Oil Accumulator Vessels & Indoor 3-Phase IPB Ducts
  const oilTankGeo = new THREE.CylinderGeometry(0.56, 0.56, 2.35, 14)
  const oilCapGeo = new THREE.SphereGeometry(0.56, 14, 10)
  hallUnitXs.forEach((ux) => {
    // Governor electro-hydraulic actuator console
    const govConsole = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 2.15, 1.05),
      evnBlueFasciaMat,
    )
    govConsole.position.set(ux - 3.6, floorTopY + 0.38 + 1.08, -6.35)
    machineHallInteriorGroup.add(govConsole)

    const govDialFace = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.68, 0.08),
      scadaMimicGlowMat,
    )
    govDialFace.position.set(ux - 3.6, floorTopY + 0.38 + 1.52, -5.8)
    machineHallInteriorGroup.add(govDialFace)

    // Twin high-pressure governor oil accumulator vessels (oxide-red & EVN cobalt-blue)
    for (const [tOff, tMat] of [
      [-5.65, phaseRedMat],
      [-6.95, evnBlueFasciaMat],
    ] as const) {
      const tank = new THREE.Mesh(oilTankGeo, tMat)
      tank.position.set(ux + tOff, floorTopY + 0.38 + 1.18, -6.35)
      const dome = new THREE.Mesh(oilCapGeo, tMat)
      dome.scale.set(1, 0.55, 1)
      dome.position.set(ux + tOff, floorTopY + 0.38 + 2.35, -6.35)
      machineHallInteriorGroup.add(tank, dome)
    }

    // Indoor 3-phase Isolated-Phase Bus (IPB) ducts from stator barrel (`Z = -2.6`) into upstream wall (`Z = -7.6`)
    for (const pxOff of [-1.4, 0, 1.4]) {
      const indoorIpb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 5.2, 10),
        galvanizedSteelMat,
      )
      indoorIpb.rotation.x = Math.PI * 0.5
      indoorIpb.position.set(ux + pxOff, 3.3, -5.1)
      machineHallInteriorGroup.add(indoorIpb)

      // Vertical busbar riser leg from turbine pit up to horizontal IPB run
      const ipbSupport = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 2.5, 0.22),
        galvanizedSteelMat,
      )
      ipbSupport.position.set(ux + pxOff, 1.95, -3.4)
      machineHallInteriorGroup.add(ipbSupport)
    }
  })

  // Multi-bay EVN SCADA, Excitation & Protection Relay Control Boards between H1|H2 (`X = -20`) and H2|H3 (`X = +2`)
  for (const scadaCenterX of [-20.0, 2.0]) {
    const scadaBank = new THREE.Mesh(
      new THREE.BoxGeometry(8.4, 2.48, 0.92),
      controlCabinetSlateMat,
    )
    scadaBank.position.set(scadaCenterX, floorTopY + 0.38 + 1.24, -6.72)
    machineHallInteriorGroup.add(scadaBank)

    const scadaCrownTrim = new THREE.Mesh(
      new THREE.BoxGeometry(8.56, 0.22, 1.02),
      evnBlueFasciaMat,
    )
    scadaCrownTrim.position.set(scadaCenterX, floorTopY + 0.38 + 2.54, -6.72)
    machineHallInteriorGroup.add(scadaCrownTrim)

    // 5 illuminated SCADA mimic-bus & meter screen bays per control bank
    for (let b = -2; b <= 2; b++) {
      const mimicScreen = new THREE.Mesh(
        new THREE.BoxGeometry(1.28, 0.78, 0.08),
        scadaMimicGlowMat,
      )
      mimicScreen.position.set(scadaCenterX + b * 1.58, floorTopY + 0.38 + 1.62, -6.24)
      machineHallInteriorGroup.add(mimicScreen)

      const phaseLamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.14, 0.08),
        b < 0 ? phaseGreenMat : b === 0 ? phaseYellowMat : phaseRedMat,
      )
      phaseLamp.position.set(scadaCenterX + b * 1.58, floorTopY + 0.38 + 2.18, -6.24)
      machineHallInteriorGroup.add(phaseLamp)
    }

    // Operator engineering desk & chair in front of SCADA bank
    const opDesk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.78, 0.95), creamWallMat)
    opDesk.position.set(scadaCenterX, floorTopY + 0.38 + 0.39, -5.28)
    machineHallInteriorGroup.add(opDesk)
  }

  // 4. Indoor Safety-Yellow `340T` Overhead Double-Girder Bridge Crane & Runway Columns (`Y = 14.3m`)
  const runwayRailY = 14.28
  const runwayZUp = -7.15
  const runwayZDown = 11.05

  // 10 pairs of interior reinforced-concrete crane-runway columns & corbels
  const interiorColGeo = new THREE.BoxGeometry(0.76, runwayRailY - floorTopY, 0.78)
  const interiorColInst = new THREE.InstancedMesh(
    interiorColGeo,
    concreteStructuralMat,
    (hallBays + 1) * 2,
  )
  let icIdx = 0
  for (let i = 0; i <= hallBays; i++) {
    const cx = -43.2 + (i / hallBays) * (hallLengthX - 1.6)
    for (const cz of [runwayZUp - 0.18, runwayZDown + 0.18]) {
      pDummy.position.set(cx, floorTopY + (runwayRailY - floorTopY) * 0.5, cz)
      pDummy.rotation.set(0, 0, 0)
      pDummy.scale.set(1, 1, 1)
      pDummy.updateMatrix()
      interiorColInst.setMatrixAt(icIdx++, pDummy.matrix)
    }
  }
  interiorColInst.instanceMatrix.needsUpdate = true
  machineHallInteriorGroup.add(interiorColInst)

  // Full-length steel crane-runway I-beams spanning Machine Hall + Erection Bay (`X: -43.2 .. +43.2`)
  for (const rz of [runwayZUp, runwayZDown]) {
    const runwayBeam = new THREE.Mesh(
      new THREE.BoxGeometry(86.4, 0.68, 0.48),
      galvanizedSteelMat,
    )
    runwayBeam.position.set(0.0, runwayRailY, rz)
    machineHallInteriorGroup.add(runwayBeam)

    const runwayCapRail = new THREE.Mesh(
      new THREE.BoxGeometry(86.4, 0.14, 0.18),
      safetyYellowMat,
    )
    runwayCapRail.position.set(0.0, runwayRailY + 0.41, rz)
    machineHallInteriorGroup.add(runwayCapRail)
  }

  // Overhead `340T` Double-Girder Safety-Yellow Bridge Crane (`indoorBridgeCraneGroup` at `X = +2.2m`)
  const indoorBridgeCraneGroup = new THREE.Group()
  indoorBridgeCraneGroup.name = 'indoorBridgeCraneGroup'
  const indoorCraneSpanZ = runwayZDown - runwayZUp
  const indoorCraneMidZ = (runwayZUp + runwayZDown) * 0.5
  indoorBridgeCraneGroup.position.set(2.2, runwayRailY + 0.48, indoorCraneMidZ)
  machineHallInteriorGroup.add(indoorBridgeCraneGroup)
  namedNodes.indoorBridgeCraneGroup = indoorBridgeCraneGroup

  // End-truck bogies on `-Z` and `+Z` runway rails
  for (const ez of [-indoorCraneSpanZ * 0.5, indoorCraneSpanZ * 0.5]) {
    const endTruck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.62, 0.72), safetyYellowMat)
    endTruck.position.set(0, 0.28, ez)
    indoorBridgeCraneGroup.add(endTruck)
  }
  // Twin heavy safety-yellow welded box girders spanning across Z
  for (const gxOff of [-1.25, 1.25]) {
    const bridgeGirder = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 1.22, indoorCraneSpanZ + 0.5),
      safetyYellowMat,
    )
    bridgeGirder.position.set(gxOff, 0.92, 0)
    indoorBridgeCraneGroup.add(bridgeGirder)
  }
  // Maintenance catwalk handrail along `+X` bridge girder
  const catwalkDeck = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.1, indoorCraneSpanZ - 0.4),
    galvanizedSteelMat,
  )
  catwalkDeck.position.set(1.85, 1.52, 0)
  indoorBridgeCraneGroup.add(catwalkDeck)

  const catwalkTopRail = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.07, indoorCraneSpanZ - 0.4),
    safetyYellowMat,
  )
  catwalkTopRail.position.set(2.18, 2.38, 0)
  indoorBridgeCraneGroup.add(catwalkTopRail)

  // Central `340T` Crab Hoist Trolley + Wire Ropes + Heavy Rotor-Lifting Hook Block
  const crabTrolley = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.92, 2.85), craneCabOrangeMat)
  crabTrolley.position.set(0, 1.92, 0.25)
  indoorBridgeCraneGroup.add(crabTrolley)

  for (const [rx, rz] of [
    [-0.55, -0.1],
    [0.55, -0.1],
    [-0.55, 0.6],
    [0.55, 0.6],
  ] as const) {
    const wireRope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 3.8, 6),
      galvanizedSteelMat,
    )
    wireRope.position.set(rx, -0.15, rz)
    indoorBridgeCraneGroup.add(wireRope)
  }
  const rotorHookBlock = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.78, 1.05), safetyYellowMat)
  rotorHookBlock.position.set(0, -2.15, 0.25)
  indoorBridgeCraneGroup.add(rotorHookBlock)

  const hookShank = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.085, 8, 16, Math.PI * 1.35),
    forgedShaftMat,
  )
  hookShank.position.set(0, -2.72, 0.25)
  hookShank.rotation.z = Math.PI * 0.85
  indoorBridgeCraneGroup.add(hookShank)

  // 5. Right-End Service / Erection Bay Interior (`X: +28 .. +42`) — Spare Francis Runner on Timber Cribbing
  const spareRunnerGroup = new THREE.Group()
  spareRunnerGroup.name = 'erectionBaySpareFrancisRunner'
  spareRunnerGroup.position.set(34.8, floorTopY, 2.4)
  machineHallInteriorGroup.add(spareRunnerGroup)

  for (const cz of [-1.25, 1.25]) {
    const cribTimber = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.36, 0.42), timberCribMat)
    cribTimber.position.set(0, 0.18, cz)
    spareRunnerGroup.add(cribTimber)
  }
  const runnerBand = new THREE.Mesh(
    createHollowRingCylinderGeometry(1.62, 1.96, 0.36, 1.48, 20),
    copperPoleMat,
  )
  spareRunnerGroup.add(runnerBand)

  const runnerCrown = new THREE.Mesh(
    new THREE.ConeGeometry(1.45, 1.25, 18),
    copperCoilDarkMat,
  )
  runnerCrown.position.y = 1.48
  spareRunnerGroup.add(runnerCrown)

  for (let b = 0; b < 13; b++) {
    const bAng = (b / 13) * Math.PI * 2
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 0.72), copperPoleMat)
    blade.position.set(Math.sin(bAng) * 1.52, 0.94, Math.cos(bAng) * 1.52)
    blade.rotation.set(0.32, bAng + 0.38, 0)
    spareRunnerGroup.add(blade)
  }

  // Tool & spare-bearing workbenches in Erection Bay
  const erWorkbench = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.1, 1.2), evnBlueFasciaMat)
  erWorkbench.position.set(35.0, floorTopY + 0.55, -5.8)
  machineHallInteriorGroup.add(erWorkbench)

  // 3D. Cantilevered Downstream Tailrace Deck, Crane Rails & Safety-Yellow Railings (`tailraceDeckAndRailingsGroup`)
  const tailraceDeckAndRailingsGroup = new THREE.Group()
  tailraceDeckAndRailingsGroup.name = 'tailraceDeckAndRailingsGroup'
  namedNodes.tailraceDeckAndRailingsGroup = tailraceDeckAndRailingsGroup
  root.add(tailraceDeckAndRailingsGroup)

  // Downstream deck spans X: -45 .. +27, Z: +12.5 .. +22.8
  const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(73.0, 0.65, 10.6), concreteStructuralMat)
  deckSlab.position.set(-9.0, 0.18, 17.65)
  tailraceDeckAndRailingsGroup.add(deckSlab)

  // Steel gantry crane rail tracks embedded along the tailrace deck
  for (const rz of [15.2, 21.3]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(70.0, 0.16, 0.22), galvanizedSteelMat)
    rail.position.set(-9.5, 0.56, rz)
    tailraceDeckAndRailingsGroup.add(rail)
  }

  // Bright safety-yellow tubular steel railings around the tailrace deck edge (ref_01 & ref_02!)
  const railSegs: StrutSegment[] = []
  const railEdgeZ = 22.65
  railSegs.push(
    { a: new THREE.Vector3(-45.2, 1.62, railEdgeZ), b: new THREE.Vector3(26.8, 1.62, railEdgeZ), thickness: 0.08 },
    { a: new THREE.Vector3(-45.2, 1.08, railEdgeZ), b: new THREE.Vector3(26.8, 1.08, railEdgeZ), thickness: 0.065 },
    { a: new THREE.Vector3(-45.2, 1.62, 12.8), b: new THREE.Vector3(-45.2, 1.62, railEdgeZ), thickness: 0.08 },
    { a: new THREE.Vector3(-45.2, 1.08, 12.8), b: new THREE.Vector3(-45.2, 1.08, railEdgeZ), thickness: 0.065 },
  )
  for (let rx = -45.2; rx <= 26.81; rx += 3.0) {
    railSegs.push({
      a: new THREE.Vector3(rx, 0.5, railEdgeZ),
      b: new THREE.Vector3(rx, 1.66, railEdgeZ),
      thickness: 0.085,
    })
  }
  tailraceDeckAndRailingsGroup.add(
    buildInstancedStruts(railSegs, safetyYellowMat, 'tailraceSafetyRailings'),
  )

  // Nocturnal bollard/wall lanterns along tailrace deck
  for (let lx = -39; lx <= 21; lx += 15) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.8, 8), galvanizedSteelMat)
    post.position.set(lx, 1.9, 22.35)
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), lanternBulbMat)
    lamp.position.set(lx, 3.38, 22.35)
    tailraceDeckAndRailingsGroup.add(post, lamp)
  }

  // 3E. Signature Safety-Yellow Tailrace Portal Gantry Crane (`tailraceGantryCraneGroup`, `articulated-truss`)
  const tailraceGantryCraneGroup = new THREE.Group()
  tailraceGantryCraneGroup.name = 'tailraceGantryCraneGroup'
  const craneCenterX = -9.5 + craneRatio * 24.0
  tailraceGantryCraneGroup.position.set(craneCenterX, 0.62, 18.25)
  namedNodes.tailraceGantryCraneGroup = tailraceGantryCraneGroup
  root.add(tailraceGantryCraneGroup)

  const craneStruts: StrutSegment[] = []
  const legSpreadX = 4.2
  const legHalfZ = 3.05 // matches rails at 15.2 and 21.3 around 18.25
  const gantryDeckY = 9.4

  // Bogie wheel sills on the two rails
  for (const sz of [-legHalfZ, legHalfZ]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.55, 0.65), safetyYellowMat)
    sill.position.set(0, 0.28, sz)
    tailraceGantryCraneGroup.add(sill)
  }

  // 4 splayed articulated yellow portal legs + cross-bracing (ref_01.jpg!)
  const legTopX = 2.65
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pBot = new THREE.Vector3(sx * legSpreadX, 0.5, sz * legHalfZ)
      const pTop = new THREE.Vector3(sx * legTopX, gantryDeckY, sz * (legHalfZ - 0.35))
      craneStruts.push({ a: pBot, b: pTop, thickness: 0.46 })
    }
    // Portal A-frame cross ties on -X and +X faces
    craneStruts.push(
      {
        a: new THREE.Vector3(sx * 3.45, 4.8, -legHalfZ + 0.15),
        b: new THREE.Vector3(sx * 3.45, 4.8, legHalfZ - 0.15),
        thickness: 0.3,
      },
      {
        a: new THREE.Vector3(sx * legSpreadX, 0.7, -legHalfZ),
        b: new THREE.Vector3(sx * 3.45, 4.8, legHalfZ - 0.15),
        thickness: 0.2,
      },
      {
        a: new THREE.Vector3(sx * legSpreadX, 0.7, legHalfZ),
        b: new THREE.Vector3(sx * 3.45, 4.8, -legHalfZ + 0.15),
        thickness: 0.2,
      },
    )
  }
  // Longitudinal side bracing between legs
  for (const sz of [-1, 1]) {
    craneStruts.push({
      a: new THREE.Vector3(-3.45, 4.8, sz * (legHalfZ - 0.15)),
      b: new THREE.Vector3(3.45, 4.8, sz * (legHalfZ - 0.15)),
      thickness: 0.26,
    })
  }
  tailraceGantryCraneGroup.add(
    buildInstancedStruts(craneStruts, safetyYellowMat, 'tailraceCranePortalStruts'),
  )

  // Upper crane bridge girders + orange hoist house cab (ref_01.jpg shows orange-topped yellow gantry!)
  const cranePlatform = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.75, 7.2), safetyYellowMat)
  cranePlatform.position.set(0, gantryDeckY + 0.35, 0)
  tailraceGantryCraneGroup.add(cranePlatform)

  const hoistCab = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.15, 4.4), craneCabOrangeMat)
  hoistCab.position.set(0, gantryDeckY + 1.8, 0)
  tailraceGantryCraneGroup.add(hoistCab)

  // Suspended stoplog lifting beam & hoist cables
  const hoistBeam = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.42, 0.55), safetyYellowMat)
  hoistBeam.position.set(0, 3.6, 1.8)
  tailraceGantryCraneGroup.add(hoistBeam)
  for (const cx of [-1.8, 1.8]) {
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, gantryDeckY - 3.6, 6),
      galvanizedSteelMat,
    )
    cable.position.set(cx, (gantryDeckY + 3.6) * 0.5, 1.8)
    tailraceGantryCraneGroup.add(cable)
  }

  // 3F. Upstream Step-Up Transformer Deck & 3x 220kV Takeoff A-Frames (`transformerDeckAndTakeoffGroup`)
  const transformerDeckAndTakeoffGroup = new THREE.Group()
  transformerDeckAndTakeoffGroup.name = 'transformerDeckAndTakeoffGroup'
  namedNodes.transformerDeckAndTakeoffGroup = transformerDeckAndTakeoffGroup
  root.add(transformerDeckAndTakeoffGroup)

  // Upstream concrete transformer terrace (Z: -20.5 .. -8.5)
  const transformerDeckSlab = new THREE.Mesh(
    new THREE.BoxGeometry(72.0, 0.8, 12.2),
    concreteStructuralMat,
  )
  transformerDeckSlab.position.set(-9.0, 0.25, -14.5)
  transformerDeckAndTakeoffGroup.add(transformerDeckSlab)

  // Gravel oil pits under the 3 step-up transformers (T1, T2, T3 aligned with the 3 Francis turbine units)
  const unitXs = [-31.0, -9.0, 13.0]
  const sharedBushingGeo = createRibbedInsulatorGeometry(2.45, 0.24, 11)
  const aFrameStruts: StrutSegment[] = []
  const takeoffInsulatorGeo = createRibbedInsulatorGeometry(2.1, 0.16, 9)

  unitXs.forEach((ux, uIdx) => {
    const pit = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.18, 6.8),
      makeGouacheMaterial({
        color: '#93989e',
        map: getSwitchyardGravelTexture(3, 2),
        roughness: 0.9,
      }),
    )
    pit.position.set(ux, 0.68, -14.5)
    transformerDeckAndTakeoffGroup.add(pit)

    const { group: txUnit, phaseTipNodes } = create220kVTransformerAssembly(
      `stepUpTransformer_T${uIdx + 1}`,
      {
        tankMat: transformerTankMat,
        radiatorMat: galvanizedSteelMat,
        porcelainMat: porcelainBrownMat,
        phaseRedMat,
        phaseGreenMat,
        phaseYellowMat,
        firePipeMat: phaseRedMat,
      },
      sharedBushingGeo,
    )
    txUnit.position.set(ux, 0.72, -14.6)
    transformerDeckAndTakeoffGroup.add(txUnit)
    namedNodes[`stepUpTransformer_T${uIdx + 1}`] = txUnit

    // Enclosed Isolated-Phase Bus (IPB) ducts from generator hall wall (-Z = -8.5) into each transformer
    for (const pxOff of [-1.4, 0, 1.4]) {
      const ipb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 4.6, 10),
        galvanizedSteelMat,
      )
      ipb.rotation.x = Math.PI * 0.5
      ipb.position.set(ux + pxOff, 3.3, -10.8)
      transformerDeckAndTakeoffGroup.add(ipb)
    }

    // Articulated 220kV takeoff steel lattice A-frame portal straddling each transformer bay (rising to y = +28.5m)
    const portalHalfSpanX = 5.4
    const portalZ = -18.2
    const portalTopY = 27.5
    for (const sideX of [-1, 1]) {
      pushTaperedLatticeColumnSegments(
        aFrameStruts,
        ux + sideX * portalHalfSpanX,
        portalZ,
        0.65,
        portalTopY,
        0.62,
        0.34,
        9,
        0.13,
        0.075,
      )
      // Lightning finial mast on portal column peak
      aFrameStruts.push({
        a: new THREE.Vector3(ux + sideX * portalHalfSpanX, portalTopY, portalZ),
        b: new THREE.Vector3(ux + sideX * portalHalfSpanX, portalTopY + 3.0, portalZ),
        thickness: 0.08,
      })
    }
    pushHorizontalTrussBeamSegments(
      aFrameStruts,
      ux - portalHalfSpanX,
      ux + portalHalfSpanX,
      portalTopY - 1.35,
      portalTopY,
      portalZ,
      0.38,
      7,
      0.12,
      0.07,
    )

    // 3-phase suspension insulators on the portal cross-beam + jumper riser wires from transformer bushings
    const phaseOffsets = [-2.6, 0, 2.6]
    phaseOffsets.forEach((poff, pIdx) => {
      const ins = new THREE.Mesh(takeoffInsulatorGeo, porcelainBrownMat)
      ins.rotation.x = Math.PI * 0.42
      ins.position.set(ux + poff, portalTopY - 1.4, portalZ + 0.2)
      transformerDeckAndTakeoffGroup.add(ins)

      const socket = new THREE.Object3D()
      socket.name = `powerhouseTakeoff_U${uIdx + 1}_P${pIdx}`
      socket.position.set(ux + poff, portalTopY - 1.55, portalZ - 1.8)
      transformerDeckAndTakeoffGroup.add(socket)
      namedNodes[socket.name] = socket

      // Riser jumper curve from transformer HV bushing tip up to takeoff portal
      const tipLocal = phaseTipNodes[pIdx].position.clone()
      const startPt = new THREE.Vector3(ux + (pIdx - 1) * 1.65, 0.72 + 3.82 + tipLocal.y, -14.1)
      const midPt = new THREE.Vector3(ux + poff * 0.85, 16.5, -16.8)
      const endPt = new THREE.Vector3(ux + poff, portalTopY - 1.45, portalZ)
      const curve = new THREE.CatmullRomCurve3([startPt, midPt, endPt])
      const riserGeo = new THREE.TubeGeometry(curve, 12, 0.045, 6, false)
      transformerDeckAndTakeoffGroup.add(new THREE.Mesh(riserGeo, galvanizedSteelMat))
    })
  })

  // Reinforced-concrete blast firewall dividers between T1|T2 and T2|T3 + end walls
  for (const fwX of [-42.0, -20.0, 2.0, 24.0]) {
    const blastWall = new THREE.Mesh(
      createBatteredFrustumGeometry(0.65, 9.2, 0.52, 8.8, 0.65, 7.8),
      concreteStructuralMat,
    )
    blastWall.position.set(fwX, 0, -13.6)
    transformerDeckAndTakeoffGroup.add(blastWall)
  }

  transformerDeckAndTakeoffGroup.add(
    buildInstancedStruts(aFrameStruts, galvanizedSteelMat, 'powerhouseTakeoffAFrames'),
  )

  // Cache O(1) zero-GC runtime mechanics & cutaway rig on `root.userData`
  const mechanicsRig: PowerhouseMechanicsRig = {
    unitRotors,
    downstreamRoofFlapPivot,
    clerestoryShutterPivot,
    lowerFrontCutawayGroup,
  }
  root.userData.__powerhouseMechanicsRig = mechanicsRig

  if (scale !== 1) {
    root.scale.setScalar(scale)
  }
  enableShadows(root)

  return {
    spec: POWERHOUSE_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials,
  }
}

interface PowerhouseMechanicsRig {
  unitRotors: THREE.Object3D[]
  downstreamRoofFlapPivot: THREE.Object3D
  clerestoryShutterPivot: THREE.Object3D
  lowerFrontCutawayGroup: THREE.Object3D
}

const MAX_CUTAWAY_ROOF_OPEN_RAD = THREE.MathUtils.degToRad(78)
const MAX_CUTAWAY_CLERESTORY_OPEN_RAD = THREE.MathUtils.degToRad(78)
const LOWER_FRONT_CUTAWAY_DROP_M = 11.0
const TWO_PI_OVER_THREE = (Math.PI * 2) / 3

/**
 * Zero-GC runtime updater for the `3 x 114 MW` Tuyên Quang Powerhouse:
 *  - Spins all 3 vertical-shaft generator-exciter spider rotors & 24-pole amber copper field rings
 *    at the inertial `turbineAngleRad` phase (zero `uTime * speed` jumps).
 *  - Articulates `[C]` Open-Shell Cutaway (`cutawayAmount01: 0 -> 1`), hinging the downstream
 *    pitched terracotta roof slope open `78°` along the ridge spine and retracting the downstream
 *    window-wall shutters so all 3 units, governors, SCADA boards, and indoor 340T bridge crane
 *    are 100% unobstructed from Preset 3 (`Powerhouse & 220kV`).
 */
export function updatePowerhouseMechanics(
  powerhouseBuild: HeroObjectBuildResult,
  turbineAngleRad: number,
  cutawayAmount01: number,
): void {
  const c = cutawayAmount01 < 0 ? 0 : cutawayAmount01 > 1 ? 1 : cutawayAmount01
  const rig = (
    powerhouseBuild.group.userData as { __powerhouseMechanicsRig?: PowerhouseMechanicsRig }
  ).__powerhouseMechanicsRig

  if (rig) {
    const rotors = rig.unitRotors
    for (let i = 0; i < rotors.length; i++) {
      rotors[i].rotation.y = turbineAngleRad + i * TWO_PI_OVER_THREE
    }
    rig.downstreamRoofFlapPivot.rotation.x = -c * MAX_CUTAWAY_ROOF_OPEN_RAD
    rig.clerestoryShutterPivot.rotation.x = -c * MAX_CUTAWAY_CLERESTORY_OPEN_RAD
    rig.lowerFrontCutawayGroup.position.y = -c * LOWER_FRONT_CUTAWAY_DROP_M
    rig.lowerFrontCutawayGroup.visible = c < 0.995
    return
  }

  // Fallback lookup via `namedNodes`
  for (let i = 0; i < 3; i++) {
    const rotor = powerhouseBuild.namedNodes[`unitRotor_${i}`]
    if (rotor) rotor.rotation.y = turbineAngleRad + i * TWO_PI_OVER_THREE
  }
  const roofFlap = powerhouseBuild.namedNodes.downstreamRoofFlapPivot
  if (roofFlap) roofFlap.rotation.x = -c * MAX_CUTAWAY_ROOF_OPEN_RAD
  const clerestory = powerhouseBuild.namedNodes.clerestoryShutterPivot
  if (clerestory) clerestory.rotation.x = -c * MAX_CUTAWAY_CLERESTORY_OPEN_RAD
  const lowerFront = powerhouseBuild.namedNodes.lowerFrontCutawayGroup
  if (lowerFront) {
    lowerFront.position.y = -c * LOWER_FRONT_CUTAWAY_DROP_M
    lowerFront.visible = c < 0.995
  }
}

// ---------------------------------------------------------------------------
// 2. 220kV Lattice Transmission Pylon Builder (`createLatticePylonGroup`)
// ---------------------------------------------------------------------------

export function createLatticePylonGroup(
  options: LatticePylonBuildOptions = {},
): THREE.Group {
  const heightM = options.heightM ?? 28.0
  const scale = options.scale ?? 1
  const withFoundationSkirt = options.withFoundationSkirt ?? true

  const pylonGroup = new THREE.Group()
  pylonGroup.name = 'LatticePylon220kV'

  const galvanizedMat = makeGouacheMaterial({
    color: '#677788',
    roughness: 0.76,
    metalness: 0.08,
  })
  const concreteMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.concreteWeathered,
    map: getWeatheredConcreteTexture(2, 2, false),
    roughness: 0.88,
  })
  const glassInsulatorMat = makeGouacheMaterial({
    color: '#4e8e89',
    roughness: 0.74,
    metalness: 0.06,
  })

  const baseHalfW = heightM * 0.125 // ~3.5m half-width (7m base footprint)
  const waistY = heightM * 0.56
  const waistHalfW = heightM * 0.052
  const topCageY = heightM * 0.88
  const topHalfW = heightM * 0.038

  // Deep slope-safe concrete plinth & 4 corner pedestals (y = -5.5m .. +0.6m)
  if (withFoundationSkirt) {
    const skirt = new THREE.Mesh(
      createBatteredFrustumGeometry(
        baseHalfW * 2.55,
        baseHalfW * 2.55,
        baseHalfW * 2.2,
        baseHalfW * 2.2,
        -5.5,
        0.05,
      ),
      makeGouacheMaterial({
        color: KAZUO_OGA_PALETTE.riprapWarmGrey,
        map: getRiprapMasonryTexture(3, 2),
        roughness: 0.92,
      }),
    )
    pylonGroup.add(skirt)
  }

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const ped = new THREE.Mesh(
        createBatteredFrustumGeometry(1.15, 1.15, 0.85, 0.85, -0.4, 0.65),
        concreteMat,
      )
      ped.position.set(sx * baseHalfW, 0, sz * baseHalfW)
      pylonGroup.add(ped)
    }
  }

  const struts: StrutSegment[] = []

  // Lower battered pyramid body (0.6m .. waistY)
  pushTaperedLatticeColumnSegments(
    struts,
    0,
    0,
    0.6,
    waistY,
    baseHalfW,
    waistHalfW,
    6,
    0.14,
    0.075,
  )
  // Upper double-circuit cage (waistY .. topCageY)
  pushTaperedLatticeColumnSegments(
    struts,
    0,
    0,
    waistY,
    topCageY,
    waistHalfW,
    topHalfW,
    5,
    0.12,
    0.065,
  )

  // Pointed earth-wire spire peak (topCageY .. heightM)
  const peakPt = new THREE.Vector3(0, heightM, 0)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      struts.push({
        a: new THREE.Vector3(sx * topHalfW, topCageY, sz * topHalfW),
        b: peakPt,
        thickness: 0.1,
      })
    }
  }

  // 3 tiers of double-circuit tapered crossarms (bottom, widest middle, top — ref_04.jpg background!)
  const tiers = [
    { y: heightM * 0.6, reachX: heightM * 0.175, bodyHalf: waistHalfW * 0.96 },
    { y: heightM * 0.73, reachX: heightM * 0.215, bodyHalf: THREE.MathUtils.lerp(waistHalfW, topHalfW, 0.55) },
    { y: heightM * 0.86, reachX: heightM * 0.165, bodyHalf: topHalfW * 1.02 },
  ]

  const insulatorLen = heightM * 0.082
  const insulatorGeo = createRibbedInsulatorGeometry(insulatorLen, 0.16, 10)
  const leftAttachments: THREE.Vector3[] = []
  const rightAttachments: THREE.Vector3[] = []

  tiers.forEach((tier, tIdx) => {
    for (const side of [-1, 1]) {
      const tip = new THREE.Vector3(side * tier.reachX, tier.y, 0)
      for (const sz of [-1, 1]) {
        // Lower horizontal crossarm chords
        struts.push({
          a: new THREE.Vector3(side * tier.bodyHalf, tier.y, sz * tier.bodyHalf * 0.85),
          b: tip,
          thickness: 0.095,
        })
        // Upper inclined tie chords
        struts.push({
          a: new THREE.Vector3(side * tier.bodyHalf * 0.92, tier.y + heightM * 0.048, sz * tier.bodyHalf * 0.6),
          b: tip,
          thickness: 0.075,
        })
      }
      // Mid web tie
      const midX = side * (tier.bodyHalf + tier.reachX) * 0.5
      struts.push({
        a: new THREE.Vector3(midX, tier.y, -tier.bodyHalf * 0.42),
        b: new THREE.Vector3(midX, tier.y, tier.bodyHalf * 0.42),
        thickness: 0.065,
      })

      // Hanging lathe-turned glass suspension insulator string
      const insMesh = new THREE.Mesh(insulatorGeo, glassInsulatorMat)
      insMesh.position.set(tip.x, tip.y - insulatorLen, 0)
      pylonGroup.add(insMesh)

      const attachLocal = new THREE.Vector3(tip.x, tip.y - insulatorLen, 0)
      const sock = new THREE.Object3D()
      sock.name = `insulatorSocket_${side < 0 ? 'L' : 'R'}${tIdx}`
      sock.position.copy(attachLocal)
      pylonGroup.add(sock)

      if (side < 0) leftAttachments.push(attachLocal)
      else rightAttachments.push(attachLocal)
    }
  })

  const earthSock = new THREE.Object3D()
  earthSock.name = 'earthPeakSocket'
  earthSock.position.copy(peakPt)
  pylonGroup.add(earthSock)

  pylonGroup.add(buildInstancedStruts(struts, galvanizedMat, 'pylonLatticeTruss'))

  pylonGroup.userData.leftPhaseSocketsLocal = leftAttachments
  pylonGroup.userData.rightPhaseSocketsLocal = rightAttachments
  pylonGroup.userData.earthPeakLocal = peakPt.clone()

  if (scale !== 1) {
    pylonGroup.scale.setScalar(scale)
  }
  enableShadows(pylonGroup)
  return pylonGroup
}

// ---------------------------------------------------------------------------
// 3. 220kV Outdoor Switchyard Builder (`Trạm biến áp 220kV TĐ Tuyên Quang`)
// ---------------------------------------------------------------------------

export function createSubstation220kVGroup(
  options: Substation220kVBuildOptions = {},
): HeroObjectBuildResult {
  const scale = options.scale ?? 1
  const includeOutgoingPylon = options.includeOutgoingPylon ?? true
  const nightGlow = options.nightGlowIntensity ?? 0.22

  const root = new THREE.Group()
  root.name = 'TuyenQuang220kVSubstation'

  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  // Matte gouache materials (roughness >= 0.74, metalness <= 0.08)
  const stonePlinthMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    map: getRiprapMasonryTexture(10, 2),
    roughness: 0.9,
  })
  const gravelMat = makeGouacheMaterial({
    color: '#91969c',
    map: getSwitchyardGravelTexture(12, 9),
    roughness: 0.92,
  })
  const concreteMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.concreteSunlit,
    map: getWeatheredConcreteTexture(4, 2, false),
    roughness: 0.86,
  })
  const creamBuildingMat = makeGouacheMaterial({
    color: '#e5dfd0',
    map: getWeatheredConcreteTexture(3, 2, true),
    roughness: 0.84,
  })
  const terracottaMat = makeGouacheMaterial({
    color: KAZUO_OGA_PALETTE.terracottaRoof,
    map: getTerracottaRoofTexture(6, 2),
    roughness: 0.8,
  })
  const galvanizedMat = makeGouacheMaterial({
    color: '#667686',
    roughness: 0.76,
    metalness: 0.08,
  })
  const copperBusbarMat = makeGouacheMaterial({
    color: '#c6985e', // matches golden-tan/copper rigid tubular busbars in ref_05.jpg!
    roughness: 0.75,
    metalness: 0.08,
  })
  const porcelainMat = makeGouacheMaterial({
    color: '#693f30',
    roughness: 0.74,
    metalness: 0.05,
  })
  const glassInsulatorMat = makeGouacheMaterial({
    color: '#4c8e88',
    roughness: 0.74,
    metalness: 0.06,
  })
  const tankMat = makeGouacheMaterial({
    color: '#b8bdc1',
    roughness: 0.78,
    metalness: 0.07,
  })
  const phaseRedMat = makeGouacheMaterial({ color: '#c44536', roughness: 0.76 })
  const phaseGreenMat = makeGouacheMaterial({ color: '#3b8c5a', roughness: 0.76 })
  const phaseYellowMat = makeGouacheMaterial({ color: '#dfb13b', roughness: 0.76 })
  const timberFrameMat = makeGouacheMaterial({ color: KAZUO_OGA_PALETTE.warmTimber, roughness: 0.82 })

  const controlWindowGlowMat = makeNocturnalEmissiveMaterial(
    '#526270',
    KAZUO_OGA_PALETTE.lanternAmber,
    nightGlow,
  )
  const yardFloodBulbMat = makeNocturnalEmissiveMaterial(
    '#fff2c6',
    KAZUO_OGA_PALETTE.lanternAmber,
    nightGlow * 1.6,
  )
  nocturnalMaterials.push(controlWindowGlowMat, yardFloodBulbMat)

  const yardW = 84.0
  const yardD = 58.0

  // -------------------------------------------------------------------------
  // 1. Terraced Stone Retaining-Wall Plinth & Gravel Apron (`substationPlinthSkirtGroup`)
  // -------------------------------------------------------------------------
  const substationPlinthSkirtGroup = new THREE.Group()
  substationPlinthSkirtGroup.name = 'substationPlinthSkirtGroup'
  namedNodes.substationPlinthSkirtGroup = substationPlinthSkirtGroup
  root.add(substationPlinthSkirtGroup)

  // Deep battered stone retaining wall skirt (y = -8m .. 0m) so hillside seating never floats
  const retainingSkirt = new THREE.Mesh(
    createBatteredFrustumGeometry(yardW + 7.0, yardD + 7.0, yardW + 1.2, yardD + 1.2, -8.0, 0.0),
    stonePlinthMat,
  )
  substationPlinthSkirtGroup.add(retainingSkirt)

  // Concrete coping curb around terrace top
  const copingSlab = new THREE.Mesh(
    new THREE.BoxGeometry(yardW + 1.6, 0.35, yardD + 1.6),
    concreteMat,
  )
  copingSlab.position.y = 0.08
  substationPlinthSkirtGroup.add(copingSlab)

  // Crushed limestone gravel yard apron (ref_04 & ref_05!)
  const gravelPad = new THREE.Mesh(new THREE.BoxGeometry(yardW - 0.8, 0.14, yardD - 0.8), gravelMat)
  gravelPad.position.y = 0.25
  substationPlinthSkirtGroup.add(gravelPad)

  // Precast concrete cable-trench walkways & internal service road (ref_04 & ref_05!)
  const roadStrip = new THREE.Mesh(new THREE.BoxGeometry(yardW - 4.0, 0.08, 4.8), concreteMat)
  roadStrip.position.set(0, 0.33, 18.5)
  substationPlinthSkirtGroup.add(roadStrip)

  for (const tz of [-14.0, -2.0, 9.5]) {
    const trench = new THREE.Mesh(new THREE.BoxGeometry(62.0, 0.09, 1.35), concreteMat)
    trench.position.set(-6.0, 0.34, tz)
    substationPlinthSkirtGroup.add(trench)
  }

  // -------------------------------------------------------------------------
  // 2. Articulated Steel Lattice Portal Gantries (`portalGantriesGroup`)
  // -------------------------------------------------------------------------
  const portalGantriesGroup = new THREE.Group()
  portalGantriesGroup.name = 'portalGantriesGroup'
  namedNodes.portalGantriesGroup = portalGantriesGroup
  root.add(portalGantriesGroup)

  const gantryStruts: StrutSegment[] = []
  const gantryZRows = [-21.0, -3.0, 13.0]
  const bayColumnXs = [-35.0, -21.0, -7.0, 7.0, 21.0] // 4 bays spanning X: -35 .. +21
  const gantryBeamY = 14.2

  for (const gz of gantryZRows) {
    for (const gx of bayColumnXs) {
      // Concrete pedestal base (ref_04 & ref_05!)
      const ped = new THREE.Mesh(
        createBatteredFrustumGeometry(1.35, 1.35, 1.05, 1.05, 0.2, 0.85),
        concreteMat,
      )
      ped.position.set(gx, 0, gz)
      portalGantriesGroup.add(ped)

      pushTaperedLatticeColumnSegments(
        gantryStruts,
        gx,
        gz,
        0.85,
        gantryBeamY,
        0.48,
        0.34,
        8,
        0.11,
        0.065,
      )
      // Lightning arrestor finial mast above column
      gantryStruts.push({
        a: new THREE.Vector3(gx, gantryBeamY, gz),
        b: new THREE.Vector3(gx, gantryBeamY + 4.4, gz),
        thickness: 0.075,
      })
    }

    // Continuous multi-bay lattice portal cross-girders
    for (let b = 0; b < bayColumnXs.length - 1; b++) {
      pushHorizontalTrussBeamSegments(
        gantryStruts,
        bayColumnXs[b],
        bayColumnXs[b + 1],
        gantryBeamY - 1.1,
        gantryBeamY,
        gz,
        0.34,
        6,
        0.1,
        0.06,
      )
    }
  }
  portalGantriesGroup.add(
    buildInstancedStruts(gantryStruts, galvanizedMat, 'substationPortalLattice'),
  )

  // Incoming 220kV line-landing sockets on northernmost gantry (-Z = -21m) for powerhouse -> substation stringing!
  const landingBayCenters = [-28.0, -14.0, 0.0]
  const suspGeo = createRibbedInsulatorGeometry(1.85, 0.15, 9)
  landingBayCenters.forEach((bx, bIdx) => {
    ;[-3.6, 0, 3.6].forEach((poff, pIdx) => {
      const ins = new THREE.Mesh(suspGeo, glassInsulatorMat)
      ins.rotation.x = -Math.PI * 0.42
      ins.position.set(bx + poff, gantryBeamY - 0.65, -21.2)
      portalGantriesGroup.add(ins)

      const sock = new THREE.Object3D()
      sock.name = `substationLineLanding_B${bIdx + 1}_P${pIdx}`
      sock.position.set(bx + poff, gantryBeamY - 0.85, -22.9)
      portalGantriesGroup.add(sock)
      namedNodes[sock.name] = sock
    })
  })

  // -------------------------------------------------------------------------
  // 3. Dual 3-Phase Overhead & Rigid Tubular Busbars (`tubularBusbarsGroup`)
  // -------------------------------------------------------------------------
  const tubularBusbarsGroup = new THREE.Group()
  tubularBusbarsGroup.name = 'tubularBusbarsGroup'
  namedNodes.tubularBusbarsGroup = tubularBusbarsGroup
  root.add(tubularBusbarsGroup)

  const busLengthX = 56.0
  const busCenterX = -7.0
  // Dual 3-phase rigid tubular busbar runs (ref_05.jpg shows copper-gold rigid busbars at ~6.8m height!)
  const busZs = [-8.5, -6.7, -4.9, 1.5, 3.3, 5.1]
  for (const bz of busZs) {
    const busTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, busLengthX, 10),
      copperBusbarMat,
    )
    busTube.rotation.z = Math.PI * 0.5
    busTube.position.set(busCenterX, 6.85, bz)
    tubularBusbarsGroup.add(busTube)
  }

  // Upper stranded bay conductors spanning between gantry rows (-21 -> -3 -> +13) with catenary sag
  for (let b = 0; b < 4; b++) {
    const bayX = -28.0 + b * 14.0
    for (const poff of [-3.6, 0, 3.6]) {
      for (const [z0, z1] of [
        [-21.0, -3.0],
        [-3.0, 13.0],
      ]) {
        const p0 = new THREE.Vector3(bayX + poff, gantryBeamY - 0.75, z0)
        const pMid = new THREE.Vector3(bayX + poff, gantryBeamY - 1.85, (z0 + z1) * 0.5)
        const p1 = new THREE.Vector3(bayX + poff, gantryBeamY - 0.75, z1)
        const spanCurve = new THREE.CatmullRomCurve3([p0, pMid, p1])
        const wire = new THREE.Mesh(
          new THREE.TubeGeometry(spanCurve, 12, 0.038, 6, false),
          galvanizedMat,
        )
        tubularBusbarsGroup.add(wire)
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. SF6 Circuit Breakers, Rotary Disconnectors & CT/VTs (`sf6AndDisconnectorBaysGroup`)
  // -------------------------------------------------------------------------
  const sf6AndDisconnectorBaysGroup = new THREE.Group()
  sf6AndDisconnectorBaysGroup.name = 'sf6AndDisconnectorBaysGroup'
  namedNodes.sf6AndDisconnectorBaysGroup = sf6AndDisconnectorBaysGroup
  root.add(sf6AndDisconnectorBaysGroup)

  const postInsGeo = createRibbedInsulatorGeometry(2.35, 0.19, 6, 8)
  const standStruts: StrutSegment[] = []
  const postPositions: THREE.Vector3[] = []
  const sf6TankPositions: THREE.Vector3[] = []
  const disconnectorArmPositions: THREE.Vector3[] = []

  for (let b = 0; b < 4; b++) {
    const bayX = -28.0 + b * 14.0
    for (const poff of [-3.6, 0, 3.6]) {
      const px = bayX + poff

      // (a) Rotary disconnector switches under rigid busbars (ref_05.jpg!)
      for (const dz of [-11.5, -5.8, 3.3]) {
        pushTaperedLatticeColumnSegments(standStruts, px, dz, 0.3, 4.35, 0.22, 0.18, 4, 0.06, 0.04)
        postPositions.push(new THREE.Vector3(px, 4.35, dz))
        disconnectorArmPositions.push(new THREE.Vector3(px, 6.75, dz))
        // Vertical manual operating rod (golden-tan pipe in ref_05.jpg!)
        standStruts.push({
          a: new THREE.Vector3(px + 0.24, 1.1, dz + 0.2),
          b: new THREE.Vector3(px + 0.24, 4.35, dz + 0.2),
          thickness: 0.045,
        })
      }

      // (b) Live-tank SF6 220kV circuit breaker (at z = -15.5) + CT/VT instrument transformer (at z = -18.5)
      for (const eqZ of [-15.5, -18.5]) {
        pushTaperedLatticeColumnSegments(standStruts, px, eqZ, 0.3, 3.6, 0.24, 0.2, 3, 0.065, 0.04)
        postPositions.push(new THREE.Vector3(px, 3.6, eqZ))
      }
      sf6TankPositions.push(new THREE.Vector3(px, 6.15, -15.5))
    }
  }

  sf6AndDisconnectorBaysGroup.add(
    buildInstancedStruts(standStruts, galvanizedMat, 'switchgearSupportStands'),
  )

  const postInst = new THREE.InstancedMesh(postInsGeo, porcelainMat, postPositions.length)
  const dummy = new THREE.Object3D()
  postPositions.forEach((pos, idx) => {
    dummy.position.copy(pos)
    dummy.rotation.set(0, 0, 0)
    dummy.updateMatrix()
    postInst.setMatrixAt(idx, dummy.matrix)
  })
  postInst.instanceMatrix.needsUpdate = true
  sf6AndDisconnectorBaysGroup.add(postInst)

  // Horizontal T-head SF6 interrupter chambers
  const sf6HeadGeo = new THREE.CylinderGeometry(0.22, 0.22, 1.65, 10)
  sf6HeadGeo.rotateX(Math.PI * 0.5)
  const sf6Inst = new THREE.InstancedMesh(sf6HeadGeo, tankMat, sf6TankPositions.length)
  sf6TankPositions.forEach((pos, idx) => {
    dummy.position.copy(pos)
    dummy.rotation.set(0, 0, 0)
    dummy.updateMatrix()
    sf6Inst.setMatrixAt(idx, dummy.matrix)
  })
  sf6Inst.instanceMatrix.needsUpdate = true
  sf6AndDisconnectorBaysGroup.add(sf6Inst)

  // Rotary disconnector blade arms
  const bladeGeo = new THREE.BoxGeometry(0.12, 0.14, 1.9)
  const bladeInst = new THREE.InstancedMesh(bladeGeo, copperBusbarMat, disconnectorArmPositions.length)
  disconnectorArmPositions.forEach((pos, idx) => {
    dummy.position.copy(pos)
    dummy.rotation.set(0, 0.18, 0)
    dummy.updateMatrix()
    bladeInst.setMatrixAt(idx, dummy.matrix)
  })
  bladeInst.instanceMatrix.needsUpdate = true
  sf6AndDisconnectorBaysGroup.add(bladeInst)

  // -------------------------------------------------------------------------
  // 5. 220kV Autotransformer Bays AT1 & AT4 (`autotransformerBayGroup`, ref_04.jpg!)
  // -------------------------------------------------------------------------
  const autotransformerBayGroup = new THREE.Group()
  autotransformerBayGroup.name = 'autotransformerBayGroup'
  namedNodes.autotransformerBayGroup = autotransformerBayGroup
  root.add(autotransformerBayGroup)

  const txBushingGeo = createRibbedInsulatorGeometry(2.5, 0.24, 11)
  const atXs = [-21.0, -7.0]
  atXs.forEach((ax, idx) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.42, 7.2), concreteMat)
    curb.position.set(ax, 0.42, 9.2)
    autotransformerBayGroup.add(curb)

    const { group: atUnit } = create220kVTransformerAssembly(
      `autotransformer_AT${idx === 0 ? 1 : 4}`,
      {
        tankMat,
        radiatorMat: galvanizedMat,
        porcelainMat,
        phaseRedMat,
        phaseGreenMat,
        phaseYellowMat,
        firePipeMat: phaseRedMat,
      },
      txBushingGeo,
    )
    atUnit.position.set(ax, 0.62, 9.2)
    autotransformerBayGroup.add(atUnit)
  })

  // Reinforced-concrete blast divider wall between AT1 and AT4
  const atBlastWall = new THREE.Mesh(
    createBatteredFrustumGeometry(0.65, 8.6, 0.52, 8.2, 0.3, 7.6),
    concreteMat,
  )
  atBlastWall.position.set(-14.0, 0, 9.2)
  autotransformerBayGroup.add(atBlastWall)

  // -------------------------------------------------------------------------
  // 6. 2-Story SCADA & Relay Control Building (`controlBuildingGroup`)
  // -------------------------------------------------------------------------
  const controlBuildingGroup = new THREE.Group()
  controlBuildingGroup.name = 'controlBuildingGroup'
  controlBuildingGroup.position.set(29.5, 0.3, 8.5)
  namedNodes.controlBuildingGroup = controlBuildingGroup
  root.add(controlBuildingGroup)

  const cbW = 16.5
  const cbD = 11.2
  const cbH = 8.4

  const cbPlinth = new THREE.Mesh(new THREE.BoxGeometry(cbW + 0.8, 0.65, cbD + 0.8), concreteMat)
  cbPlinth.position.y = 0.32
  controlBuildingGroup.add(cbPlinth)

  const cbWalls = new THREE.Mesh(
    createBatteredFrustumGeometry(cbW, cbD, cbW - 0.15, cbD - 0.15, 0.65, cbH),
    creamBuildingMat,
  )
  controlBuildingGroup.add(cbWalls)

  // Mid-floor cornice band + terracotta pitched roof
  const cbBelt = new THREE.Mesh(new THREE.BoxGeometry(cbW + 0.35, 0.35, cbD + 0.35), concreteMat)
  cbBelt.position.y = 4.55
  controlBuildingGroup.add(cbBelt)

  const cbRoof = new THREE.Mesh(
    createPitchedRoofGeometry(cbW + 1.8, cbD + 1.8, 0.32, 2.35),
    terracottaMat,
  )
  cbRoof.position.y = cbH
  controlBuildingGroup.add(cbRoof)

  // Mullioned warm-glowing control room windows (2 stories × 4 bays)
  for (const floorY of [2.6, 6.4]) {
    for (const wx of [-5.4, -1.8, 1.8, 5.4]) {
      for (const wz of [cbD * 0.5 + 0.04, -cbD * 0.5 - 0.04]) {
        const winFrame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.65, 0.16), timberFrameMat)
        winFrame.position.set(wx, floorY, wz)
        const winGlass = new THREE.Mesh(
          new THREE.BoxGeometry(2.05, 1.4, 0.2),
          controlWindowGlowMat,
        )
        winGlass.position.set(wx, floorY, wz)
        controlBuildingGroup.add(winFrame, winGlass)
      }
    }
  }

  // Entrance porch canopy & steps facing internal service road (+Z)
  const porchCanopy = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.28, 2.1), concreteMat)
  porchCanopy.position.set(0, 3.85, cbD * 0.5 + 1.0)
  controlBuildingGroup.add(porchCanopy)

  const porchSteps = new THREE.Mesh(
    createBatteredFrustumGeometry(4.2, 2.2, 3.8, 1.2, 0.0, 0.65),
    concreteMat,
  )
  porchSteps.position.set(0, 0, cbD * 0.5 + 0.9)
  controlBuildingGroup.add(porchSteps)

  const subSignMat = makeGouacheMaterial({
    color: '#ffffff',
    map: getVietnameseSignTexture(
      'sub_220kv_signboard',
      'TRẠM BIẾN ÁP 220kV',
      'THỦY ĐIỆN TUYÊN QUANG',
    ),
    roughness: 0.76,
  })
  const subSign = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 1.25), subSignMat)
  subSign.position.set(0, 4.65, cbD * 0.5 + 0.22)
  controlBuildingGroup.add(subSign)

  const subDoorwaySocket = new THREE.Object3D()
  subDoorwaySocket.name = 'substationDoorwaySocket'
  subDoorwaySocket.position.set(0, 0.05, cbD * 0.5 + 2.2)
  controlBuildingGroup.add(subDoorwaySocket)
  namedNodes.substationDoorwaySocket = subDoorwaySocket

  // -------------------------------------------------------------------------
  // 7. Perimeter Security Fence & Vehicular Gate (`perimeterFenceAndGateGroup`)
  // -------------------------------------------------------------------------
  const perimeterFenceAndGateGroup = new THREE.Group()
  perimeterFenceAndGateGroup.name = 'perimeterFenceAndGateGroup'
  namedNodes.perimeterFenceAndGateGroup = perimeterFenceAndGateGroup
  root.add(perimeterFenceAndGateGroup)

  const fenceSegs: StrutSegment[] = []
  const fHalfX = yardW * 0.5 - 0.5
  const fHalfZ = yardD * 0.5 - 0.5
  const gateMinX = 24.0
  const gateMaxX = 35.0

  // North (-Z), West (-X), East (+X), and South (+Z with gate gap)
  const addFenceRun = (x0: number, z0: number, x1: number, z1: number) => {
    const dist = Math.hypot(x1 - x0, z1 - z0)
    const steps = Math.max(2, Math.round(dist / 3.4))
    fenceSegs.push(
      { a: new THREE.Vector3(x0, 2.25, z0), b: new THREE.Vector3(x1, 2.25, z1), thickness: 0.07 },
      { a: new THREE.Vector3(x0, 0.75, z0), b: new THREE.Vector3(x1, 0.75, z1), thickness: 0.07 },
    )
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const fx = THREE.MathUtils.lerp(x0, x1, t)
      const fz = THREE.MathUtils.lerp(z0, z1, t)
      fenceSegs.push({
        a: new THREE.Vector3(fx, 0.25, fz),
        b: new THREE.Vector3(fx, 2.45, fz),
        thickness: 0.16,
      })
    }
  }

  addFenceRun(-fHalfX, -fHalfZ, fHalfX, -fHalfZ)
  addFenceRun(-fHalfX, -fHalfZ, -fHalfX, fHalfZ)
  addFenceRun(fHalfX, -fHalfZ, fHalfX, fHalfZ)
  addFenceRun(-fHalfX, fHalfZ, gateMinX, fHalfZ)
  addFenceRun(gateMaxX, fHalfZ, fHalfX, fHalfZ)

  perimeterFenceAndGateGroup.add(
    buildInstancedStruts(fenceSegs, galvanizedMat, 'substationPerimeterFence'),
  )

  // Concrete gate piers + partially open safety-yellow sliding steel gate facing QL279 (+Z)
  for (const gpx of [gateMinX, gateMaxX]) {
    const gatePier = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.8, 0.85), concreteMat)
    gatePier.position.set(gpx, 1.6, fHalfZ)
    perimeterFenceAndGateGroup.add(gatePier)
  }
  const slidingGate = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 2.0, 0.16),
    makeGouacheMaterial({ color: '#d8aa38', roughness: 0.78 }),
  )
  slidingGate.position.set(gateMinX + 3.4, 1.3, fHalfZ - 0.22)
  perimeterFenceAndGateGroup.add(slidingGate)

  // -------------------------------------------------------------------------
  // 8. Corner Lattice Yard Floodlight Towers (`yardFloodlightsGroup`)
  // -------------------------------------------------------------------------
  const yardFloodlightsGroup = new THREE.Group()
  yardFloodlightsGroup.name = 'yardFloodlightsGroup'
  namedNodes.yardFloodlightsGroup = yardFloodlightsGroup
  root.add(yardFloodlightsGroup)

  const floodStruts: StrutSegment[] = []
  const floodCorners: Array<[number, number]> = [
    [-fHalfX + 2.2, -fHalfZ + 2.2],
    [fHalfX - 2.2, -fHalfZ + 2.2],
    [-fHalfX + 2.2, fHalfZ - 2.2],
    [fHalfX - 2.2, fHalfZ - 2.2],
  ]
  for (const [fx, fz] of floodCorners) {
    pushTaperedLatticeColumnSegments(floodStruts, fx, fz, 0.3, 15.5, 0.36, 0.18, 7, 0.08, 0.05)
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.45, 0.65), yardFloodBulbMat)
    head.position.set(fx, 15.75, fz)
    head.lookAt(0, 2.0, 0)
    yardFloodlightsGroup.add(head)
  }
  yardFloodlightsGroup.add(
    buildInstancedStruts(floodStruts, galvanizedMat, 'substationFloodlightMasts'),
  )

  // -------------------------------------------------------------------------
  // 9. Outgoing 220kV Double-Circuit Lattice Pylon (`outgoingLatticePylonGroup`)
  // -------------------------------------------------------------------------
  const outgoingLatticePylonGroup = new THREE.Group()
  outgoingLatticePylonGroup.name = 'outgoingLatticePylonGroup'
  namedNodes.outgoingLatticePylonGroup = outgoingLatticePylonGroup
  root.add(outgoingLatticePylonGroup)

  if (includeOutgoingPylon) {
    const pylon = createLatticePylonGroup({ heightM: 25.5, withFoundationSkirt: false })
    pylon.position.set(-28.0, 0.25, 22.0)
    outgoingLatticePylonGroup.add(pylon)
  }

  if (scale !== 1) {
    root.scale.setScalar(scale)
  }
  enableShadows(root)

  return {
    spec: SUBSTATION_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials,
  }
}

// ---------------------------------------------------------------------------
// 4. 220kV Catenary Conductor Span & Corridor Stringing Helpers
// ---------------------------------------------------------------------------

/**
 * Builds catenary sag conductor curves between two matching arrays of 3D attachment points
 * (e.g. 3-phase or 6-phase double-circuit spans + optional overhead shield earth wire).
 */
export function create220kVCatenarySpan(
  startPoints: THREE.Vector3[],
  endPoints: THREE.Vector3[],
  options: CatenarySpanOptions = {},
): THREE.Group {
  const sagRatio = options.sagRatio ?? 0.055
  const segments = options.segments ?? 20
  const radius = options.conductorRadiusM ?? 0.055

  const spanGroup = new THREE.Group()
  spanGroup.name = 'Catenary220kVSpan'

  const conductorMat = makeGouacheMaterial({
    color: '#5a6a7a',
    roughness: 0.76,
    metalness: 0.08,
  })

  const count = Math.min(startPoints.length, endPoints.length)
  for (let i = 0; i < count; i++) {
    const a = startPoints[i]
    const b = endPoints[i]
    const horizDist = Math.hypot(b.x - a.x, b.z - a.z)
    const sag = options.sagMeters ?? Math.max(1.2, horizDist * sagRatio)

    const samplePts: THREE.Vector3[] = []
    for (let s = 0; s <= segments; s++) {
      const t = s / segments
      const p = new THREE.Vector3().lerpVectors(a, b, t)
      // True parabolic/catenary gravity sag: 4 * t * (1 - t) peaks at 1.0 at midspan
      p.y -= sag * 4 * t * (1 - t)
      samplePts.push(p)
    }
    const curve = new THREE.CatmullRomCurve3(samplePts)
    const tubeGeo = new THREE.TubeGeometry(curve, segments, radius, 5, false)
    const wireMesh = new THREE.Mesh(tubeGeo, conductorMat)
    wireMesh.castShadow = false
    wireMesh.receiveShadow = false
    spanGroup.add(wireMesh)
  }

  return spanGroup
}

function collectWorldPositionsByPrefix(
  root: THREE.Object3D,
  names: string[],
): THREE.Vector3[] {
  root.updateWorldMatrix(true, true)
  const out: THREE.Vector3[] = []
  for (const name of names) {
    const obj = root.getObjectByName(name)
    if (obj) {
      const wp = new THREE.Vector3()
      obj.getWorldPosition(wp)
      out.push(wp)
    }
  }
  return out
}

/**
 * High-level helper to string continuous 220kV catenary overhead transmission conductors
 * from `Powerhouse` takeoff portals -> intermediate `LatticePylon` tower(s) -> `220kV Substation` landing gantries!
 */
export function string220kVGridCorridor(
  powerhouseGroup: THREE.Object3D,
  pylons: THREE.Object3D[],
  substationGroup: THREE.Object3D,
  options: CatenarySpanOptions = {},
): THREE.Group {
  const corridorGroup = new THREE.Group()
  corridorGroup.name = 'TuyenQuang220kVGridCorridor'
  const includeEarth = options.includeEarthWire ?? true

  // Collect 6-phase double-circuit points (Units 1 & 2 -> Left/Right circuits on pylons -> Bays 1 & 2 at Substation)
  const phLeft = collectWorldPositionsByPrefix(powerhouseGroup, [
    'powerhouseTakeoff_U1_P0',
    'powerhouseTakeoff_U1_P1',
    'powerhouseTakeoff_U1_P2',
  ])
  const phRight = collectWorldPositionsByPrefix(powerhouseGroup, [
    'powerhouseTakeoff_U2_P0',
    'powerhouseTakeoff_U2_P1',
    'powerhouseTakeoff_U2_P2',
  ])

  const subLeft = collectWorldPositionsByPrefix(substationGroup, [
    'substationLineLanding_B1_P0',
    'substationLineLanding_B1_P1',
    'substationLineLanding_B1_P2',
  ])
  const subRight = collectWorldPositionsByPrefix(substationGroup, [
    'substationLineLanding_B2_P0',
    'substationLineLanding_B2_P1',
    'substationLineLanding_B2_P2',
  ])

  const waypoints: Array<{ phases: THREE.Vector3[]; earth?: THREE.Vector3 }> = []

  if (phLeft.length === 3 && phRight.length === 3) {
    const earthStart = phLeft[1].clone().lerp(phRight[1], 0.5).add(new THREE.Vector3(0, 4.2, 0))
    waypoints.push({ phases: [...phLeft, ...phRight], earth: earthStart })
  }

  for (const pylon of pylons) {
    const pL = collectWorldPositionsByPrefix(pylon, [
      'insulatorSocket_L0',
      'insulatorSocket_L1',
      'insulatorSocket_L2',
    ])
    const pR = collectWorldPositionsByPrefix(pylon, [
      'insulatorSocket_R0',
      'insulatorSocket_R1',
      'insulatorSocket_R2',
    ])
    const pEarth = collectWorldPositionsByPrefix(pylon, ['earthPeakSocket'])[0]
    if (pL.length === 3 && pR.length === 3) {
      waypoints.push({ phases: [...pL, ...pR], earth: pEarth })
    }
  }

  if (subLeft.length === 3 && subRight.length === 3) {
    const earthEnd = subLeft[1].clone().lerp(subRight[1], 0.5).add(new THREE.Vector3(0, 4.8, 0))
    waypoints.push({ phases: [...subLeft, ...subRight], earth: earthEnd })
  }

  for (let i = 0; i < waypoints.length - 1; i++) {
    const w0 = waypoints[i]
    const w1 = waypoints[i + 1]
    corridorGroup.add(create220kVCatenarySpan(w0.phases, w1.phases, options))

    if (includeEarth && w0.earth && w1.earth) {
      corridorGroup.add(
        create220kVCatenarySpan([w0.earth], [w1.earth], {
          ...options,
          sagRatio: (options.sagRatio ?? 0.055) * 0.72,
          conductorRadiusM: (options.conductorRadiusM ?? 0.055) * 0.68,
        }),
      )
    }
  }

  return corridorGroup
}
