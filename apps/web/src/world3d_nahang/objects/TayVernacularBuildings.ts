import * as THREE from 'three'
import { hydrateAaaLandmarkGroup } from '../SharedGlbAssetRegistry'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'

// ============================================================================
// ObjectSculptSpec Exports (1:1 mapped to sculpt_spec.json & named child groups)
// ============================================================================

export const TAY_STILT_HOUSE_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'tay_stilt_house',
  realWorldName: 'Nhà sàn người Tày Na Hang (Tày Vernacular Stilt Homestead)',
  boundsM: [14.2, 8.6, 10.8],
  topologyClasses: {
    stiltColumnsAndPads: 'lathe-cylindrical',
    hippedMainRoof: 'sloped-prism',
    roofTileOrThatchCourses: 'instanced-repetition',
    woodenStaircase: 'articulated-truss',
    verandaBalustrade: 'instanced-repetition',
    bambooWovenWalls: 'sloped-prism',
  },
  detailInventory: {
    stiltColumnsAndPads:
      '12 turned dark-timber cột nhà sàn columns extending y = -4.5m to +2.4m with stepped buff-limestone chân tảng pad collars at y = 0m',
    elevatedTimberFrame:
      'Mortised hardwood tie-beams (xà ngang, xà dọc), floor joists, and varnished plank deck at y = +2.4m',
    hippedMainRoof:
      'Broad 4-sided sloped-prism hipped roof (palm thatch mái cọ or weathered terracotta clay tile) with ridge beam, gablet vents, and exposed bamboo rafters',
    woodenStaircase:
      '9-tread notched hardwood exterior staircase (cầu thang gỗ 9 bậc) with railed stringers ascending to doorwaySocket',
    bambooWovenWalls:
      '4-bay warm timber wainscot & woven phên nứa bamboo wall panels with articulated wooden fascia trim',
    shutteredWindows:
      'Casement timber windows with propped wooden shutters and warm amber nocturnal lantern/hearth glow',
    dryingVeranda:
      'Cantilevered bamboo-slatted sàn phơi veranda with geometric Tày key-fret timber balustrade and woven sedge tea mat',
    hangingMaizeBundles:
      'Golden dried maize cobs (bắp ngô vàng) and woven bamboo winnowing trays (mẹt tre) suspended from front eave rafters',
    indigoTextilePole:
      'Dyed Tày chàm indigo cloth panels draped over a horizontal bamboo drying pole beside the veranda',
    undercroftHearthProps:
      'Stacked split firewood crib, lathe-turned earthenware rainwater jar (chum sành), and stone footpath slab beneath the stilts',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_03 show the front facade, gable-end 9-step wooden staircase, open veranda, and undercroft column grid. Rear elevation and hillside undercroft are reconstructed using authentic Tày 4-gian axial frame symmetry: continuous 3x4 stilt column grid plunging to y = -4.5m for gap-free slope seating, shuttered rear casement windows, continuous 4-sided hipped eave overhang, and enclosed rear hearth/storage bay.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_01.jpg',
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_02.jpg',
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_03.jpg',
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_04.jpg',
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_05.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 38,
    elevationDeg: 16,
    distanceScale: 1.65,
  },
}

export const RIVERSIDE_CAFE_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'riverside_cafe_la_ca',
  realWorldName: 'La Cà Quán Riverside Café & Na Hang Camping Promenade',
  boundsM: [18.0, 6.8, 14.5],
  topologyClasses: {
    deepFoundationPilings: 'lathe-cylindrical',
    cafeTimberPavilion: 'sloped-prism',
    cantileveredRiverDeck: 'articulated-truss',
    festoonLanternStrings: 'curved-ribbon',
    umbrellaTablesSet: 'lathe-cylindrical',
    glampingTentDecks: 'sloped-prism',
  },
  detailInventory: {
    deepFoundationPilings:
      'Deep dark-timber riverside pilings and stone abutment skirt extending down to y = -6.0m for seamless riverbank seating',
    cafeTimberPavilion:
      'Open-air warm timber & weathered terracotta-tile café pavilion with espresso/tea service bar and bamboo roll-up blinds',
    cantileveredRiverDeck:
      'Cantilevered timber viewing deck with cross-braced wooden railings overlooking the downstream river',
    laCaQuanSignboard:
      "Hand-painted rustic timber signboard reading 'LA CÀ QUÁN' flanked by hanging bamboo lanterns",
    umbrellaTablesSet:
      '4 riverside wooden café tables shaded by cream-and-terracotta octagonal canvas parasols with wooden stools',
    festoonLanternStrings:
      '3 catenary festoon light strings on tall bamboo poles with warm amber nocturnal emissive bulbs',
    tropicalPlanterBoxes:
      'Timber & terracotta planters brimming with lush fern/banana fronds and Hoa Ban / bougainvillea blossoms',
    glampingTentDecks:
      'Cream canvas bell tent and A-frame glamping tent on elevated stilt timber platforms with bamboo pergola entrance',
    riversideCampfireCircle:
      'Ring of river cobbles & driftwood log benches around a warm glowing ember campfire and riverside wooden pier steps',
  },
  unseenSidesNote:
    'Reference photos ref_04 and ref_05 capture the meadow glamping tents on raised wooden decks, riverside café pavilion, and catenary string lights. Bank-side foundation pilings (y = -6.0m..0m) and rear service counter are inferred from standard Northern Vietnam sloped riverbank timber deck engineering.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_01.jpg',
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_02.jpg',
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_03.jpg',
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_04.jpg',
    'docs/na_hang_ghibli_refs/tay_vernacular_village/ref_05.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 34,
    elevationDeg: 20,
    distanceScale: 1.6,
  },
}

// ============================================================================
// Deterministic PRNG & Studio Ghibli Matte Gouache Material / Texture Helpers
// ============================================================================

function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface GouacheMaterialOptions {
  color: string
  roughness?: number
  metalness?: number
  map?: THREE.Texture
  bumpMap?: THREE.Texture
  bumpScale?: number
  side?: THREE.Side
  emissive?: string
  emissiveIntensity?: number
}

const _tayVernacularMatCache = new Map<string, THREE.MeshStandardMaterial>()

/**
 * Enforces Studio Ghibli look-dev gate: roughness >= 0.74, metalness <= 0.08.
 * Reuses cached non-emissive palette materials across repeated Tày vernacular buildings.
 */
function createGouacheMaterial(opts: GouacheMaterialOptions): THREE.MeshStandardMaterial {
  const roughness = Math.max(0.74, opts.roughness ?? 0.86)
  const metalness = Math.min(0.08, opts.metalness ?? 0.02)
  const side = opts.side ?? THREE.FrontSide
  const bumpScale = opts.bumpScale ?? 0.015
  if (!opts.emissive) {
    const key = `${opts.color}|${Math.round(roughness * 100)}|${Math.round(metalness * 100)}|${opts.map?.uuid ?? ''}|${opts.bumpMap?.uuid ?? ''}|${Math.round(bumpScale * 1000)}|${side}`
    const cached = _tayVernacularMatCache.get(key)
    if (cached) return cached
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(opts.color),
      roughness,
      metalness,
      map: opts.map ?? null,
      bumpMap: opts.bumpMap ?? null,
      bumpScale,
      side,
    })
    mat.userData.__ghibliSharedPaletteMat = true
    _tayVernacularMatCache.set(key, mat)
    return mat
  }
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(opts.color),
    roughness,
    metalness,
    map: opts.map ?? null,
    bumpMap: opts.bumpMap ?? null,
    bumpScale,
    side,
  })
  mat.emissive = new THREE.Color(opts.emissive)
  mat.emissiveIntensity = opts.emissiveIntensity ?? 0.85
  return mat
}

const textureCache = new Map<string, THREE.Texture>()

function makeFallbackDataTexture(hexA: string, hexB: string, size = 64): THREE.DataTexture {
  const cA = new THREE.Color(hexA)
  const cB = new THREE.Color(hexB)
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      const checker = ((x >> 2) + (y >> 2)) % 2 === 0 ? 0.25 : 0.75
      const c = cA.clone().lerp(cB, checker)
      data[idx] = Math.round(c.r * 255)
      data[idx + 1] = Math.round(c.g * 255)
      data[idx + 2] = Math.round(c.b * 255)
      data[idx + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function getProceduralTexture(
  key: string,
  fallbackA: string,
  fallbackB: string,
  width: number,
  height: number,
  painter: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.Texture {
  const cacheKey = `${key}_${repeatX}_${repeatY}`
  const existing = textureCache.get(cacheKey)
  if (existing) return existing

  if (typeof document === 'undefined') {
    const fb = makeFallbackDataTexture(fallbackA, fallbackB)
    fb.repeat.set(repeatX, repeatY)
    textureCache.set(cacheKey, fb)
    return fb
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fb = makeFallbackDataTexture(fallbackA, fallbackB)
    fb.repeat.set(repeatX, repeatY)
    textureCache.set(cacheKey, fb)
    return fb
  }

  painter(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  textureCache.set(cacheKey, tex)
  return tex
}

function getBambooWeaveTexture(repeatX = 3, repeatY = 2): THREE.Texture {
  return getProceduralTexture(
    'bamboo_weave_phen_nua',
    KAZUO_OGA_PALETTE.agedBamboo,
    KAZUO_OGA_PALETTE.warmTimber,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#b79964'
      ctx.fillRect(0, 0, w, h)
      const cell = 32
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          const odd = ((x / cell + y / cell) & 1) === 1
          ctx.fillStyle = odd ? '#c9ae79' : '#a88952'
          ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2)
          // Painterly bamboo fiber striations
          ctx.strokeStyle = odd ? '#8f713f' : '#dcc391'
          ctx.lineWidth = 1.5
          ctx.beginPath()
          if (odd) {
            ctx.moveTo(x + 2, y + cell * 0.35)
            ctx.lineTo(x + cell - 2, y + cell * 0.35)
            ctx.moveTo(x + 2, y + cell * 0.7)
            ctx.lineTo(x + cell - 2, y + cell * 0.7)
          } else {
            ctx.moveTo(x + cell * 0.35, y + 2)
            ctx.lineTo(x + cell * 0.35, y + cell - 2)
            ctx.moveTo(x + cell * 0.7, y + 2)
            ctx.lineTo(x + cell * 0.7, y + cell - 2)
          }
          ctx.stroke()
        }
      }
    },
    repeatX,
    repeatY,
  )
}

function getTimberPlankTexture(repeatX = 2, repeatY = 2): THREE.Texture {
  return getProceduralTexture(
    'warm_timber_planks',
    KAZUO_OGA_PALETTE.warmTimber,
    KAZUO_OGA_PALETTE.darkStiltTimber,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#7e5538'
      ctx.fillRect(0, 0, w, h)
      const planks = 8
      const pw = w / planks
      const rng = mulberry32(4091)
      for (let i = 0; i < planks; i++) {
        const shade = Math.round((rng() - 0.5) * 20)
        ctx.fillStyle = `rgb(${124 + shade}, ${84 + Math.round(shade * 0.7)}, ${55 + Math.round(shade * 0.5)})`
        ctx.fillRect(i * pw + 1, 0, pw - 2, h)
        ctx.fillStyle = '#4e3422'
        ctx.fillRect(i * pw, 0, 2, h)
        // Soft gouache grain lines
        ctx.strokeStyle = 'rgba(62, 38, 22, 0.28)'
        ctx.lineWidth = 1.2
        for (let g = 0; g < 5; g++) {
          const gx = i * pw + 4 + rng() * (pw - 8)
          ctx.beginPath()
          ctx.moveTo(gx, 0)
          ctx.bezierCurveTo(gx + 3, h * 0.33, gx - 3, h * 0.66, gx, h)
          ctx.stroke()
        }
      }
    },
    repeatX,
    repeatY,
  )
}

function getPalmThatchTexture(repeatX = 4, repeatY = 3): THREE.Texture {
  return getProceduralTexture(
    'palm_thatch_mai_co',
    KAZUO_OGA_PALETTE.palmThatch,
    KAZUO_OGA_PALETTE.darkStiltTimber,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#967e53'
      ctx.fillRect(0, 0, w, h)
      const rng = mulberry32(8821)
      const rows = 6
      const rh = h / rows
      for (let r = 0; r < rows; r++) {
        const y0 = r * rh
        ctx.fillStyle = r % 2 === 0 ? '#a48b5e' : '#8b7349'
        ctx.fillRect(0, y0, w, rh)
        // Layered frond shadow overlap
        ctx.fillStyle = 'rgba(54, 41, 24, 0.36)'
        ctx.fillRect(0, y0 + rh - 5, w, 5)
        // Individual palm leaf ribs running down slope
        for (let s = 0; s < 48; s++) {
          const x = rng() * w
          ctx.strokeStyle = rng() > 0.45 ? 'rgba(186, 162, 112, 0.45)' : 'rgba(68, 52, 31, 0.4)'
          ctx.lineWidth = 1.4
          ctx.beginPath()
          ctx.moveTo(x, y0 + 1)
          ctx.lineTo(x + (rng() - 0.5) * 6, y0 + rh - 1)
          ctx.stroke()
        }
      }
    },
    repeatX,
    repeatY,
  )
}

function getTerracottaTileTexture(repeatX = 5, repeatY = 4): THREE.Texture {
  return getProceduralTexture(
    'weathered_clay_tiles',
    KAZUO_OGA_PALETTE.terracottaRoof,
    KAZUO_OGA_PALETTE.weatheredClayTile,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#a44b36'
      ctx.fillRect(0, 0, w, h)
      const cols = 8
      const rows = 6
      const cw = w / cols
      const rh = h / rows
      const rng = mulberry32(1773)
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const jitter = Math.round((rng() - 0.5) * 22)
          ctx.fillStyle = `rgb(${168 + jitter}, ${78 + Math.round(jitter * 0.5)}, ${56 + Math.round(jitter * 0.4)})`
          ctx.fillRect(c * cw + 1, r * rh + 1, cw - 2, rh - 3)
          // Curved yin-yang tile rib highlight & moss fleck
          ctx.fillStyle = 'rgba(232, 168, 132, 0.24)'
          ctx.fillRect(c * cw + cw * 0.32, r * rh + 2, cw * 0.26, rh - 5)
          ctx.fillStyle = 'rgba(58, 28, 20, 0.42)'
          ctx.fillRect(c * cw, (r + 1) * rh - 3, cw, 3)
          if (rng() > 0.82) {
            ctx.fillStyle = 'rgba(79, 121, 66, 0.28)'
            ctx.beginPath()
            ctx.arc(c * cw + cw * 0.5, r * rh + rh * 0.65, 4, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }
    },
    repeatX,
    repeatY,
  )
}

function getStoneRiprapTexture(repeatX = 2, repeatY = 2): THREE.Texture {
  return getProceduralTexture(
    'stone_riprap_masonry',
    KAZUO_OGA_PALETTE.buffLimestone,
    KAZUO_OGA_PALETTE.riprapWarmGrey,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#928c80'
      ctx.fillRect(0, 0, w, h)
      const rng = mulberry32(6123)
      const rows = 5
      const rh = h / rows
      for (let r = 0; r < rows; r++) {
        let x = (r % 2) * -22
        while (x < w) {
          const bw = 42 + rng() * 34
          const shade = Math.round((rng() - 0.5) * 24)
          ctx.fillStyle = `rgb(${176 + shade}, ${166 + shade}, ${146 + shade})`
          ctx.beginPath()
          ctx.roundRect(x + 2, r * rh + 2, bw - 4, rh - 4, 6)
          ctx.fill()
          x += bw
        }
      }
    },
    repeatX,
    repeatY,
  )
}

function getHandPaintedSignTexture(
  title: string,
  subtitle: string,
  bgHex = '#563924',
  textHex = '#f7ecd5',
  accentHex = '#f6b94d',
): THREE.Texture {
  return getProceduralTexture(
    `sign_${title}_${subtitle}`,
    bgHex,
    textHex,
    512,
    160,
    (ctx, w, h) => {
      ctx.fillStyle = bgHex
      ctx.fillRect(0, 0, w, h)
      // Wood plank border & warm hand-painted gouache frame
      ctx.strokeStyle = accentHex
      ctx.lineWidth = 6
      ctx.strokeRect(10, 10, w - 20, h - 20)
      ctx.strokeStyle = 'rgba(247, 236, 213, 0.45)'
      ctx.lineWidth = 2
      ctx.strokeRect(18, 18, w - 36, h - 36)

      ctx.fillStyle = textHex
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 52px Georgia, serif'
      ctx.fillText(title, w / 2, subtitle ? h * 0.42 : h * 0.52)

      if (subtitle) {
        ctx.fillStyle = accentHex
        ctx.font = '600 24px sans-serif'
        ctx.fillText(subtitle, w / 2, h * 0.74)
      }
    },
    1,
    1,
  )
}

// ============================================================================
// Non-Box-Soup Topological Geometry Builders (Sloped-Prism, Lathe, Curved)
// ============================================================================

/**
 * Builds a true 4-sided sloped-prism hipped roof shell (outer slope + soffit thickness)
 * with proper down-slope UV coordinates so thatch or clay tile courses align cleanly.
 */
function createHippedRoofShellGeometry(
  eaveWidthX: number,
  eaveDepthZ: number,
  ridgeLengthX: number,
  riseHeightY: number,
  shellThickness = 0.22,
): THREE.BufferGeometry {
  const hw = eaveWidthX * 0.5
  const hd = eaveDepthZ * 0.5
  const hr = Math.max(0.4, Math.min(hw - 0.6, ridgeLengthX * 0.5))

  const positions: number[] = []
  const uvs: number[] = []

  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    uScale: number,
    vScale: number,
  ) => {
    // a (bottom-left), b (bottom-right), c (top-right), d (top-left)
    positions.push(...a, ...b, ...c, ...a, ...c, ...d)
    uvs.push(0, 0, uScale, 0, uScale, vScale, 0, 0, uScale, vScale, 0, vScale)
  }

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    uScale: number,
    vScale: number,
  ) => {
    positions.push(...a, ...b, ...c)
    uvs.push(0, 0, uScale, 0, uScale * 0.5, vScale)
  }

  const slopeFrontLen = Math.hypot(hd, riseHeightY)
  const slopeHipLen = Math.hypot(hw - hr, riseHeightY)
  const t = shellThickness

  // Top 4 slopes (CCW outward)
  // Front (+Z) trapezoid
  pushQuad([-hw, t, hd], [hw, t, hd], [hr, riseHeightY + t, 0], [-hr, riseHeightY + t, 0], eaveWidthX * 0.4, slopeFrontLen * 0.45)
  // Back (-Z) trapezoid
  pushQuad([hw, t, -hd], [-hw, t, -hd], [-hr, riseHeightY + t, 0], [hr, riseHeightY + t, 0], eaveWidthX * 0.4, slopeFrontLen * 0.45)
  // Right (+X) hip triangle
  pushTri([hw, t, hd], [hw, t, -hd], [hr, riseHeightY + t, 0], eaveDepthZ * 0.4, slopeHipLen * 0.45)
  // Left (-X) hip triangle
  pushTri([-hw, t, -hd], [-hw, t, hd], [-hr, riseHeightY + t, 0], eaveDepthZ * 0.4, slopeHipLen * 0.45)

  // Underside soffits (facing downward into veranda/rafters)
  pushQuad([hw, 0, hd], [-hw, 0, hd], [-hr, riseHeightY, 0], [hr, riseHeightY, 0], 2, 1)
  pushQuad([-hw, 0, -hd], [hw, 0, -hd], [hr, riseHeightY, 0], [-hr, riseHeightY, 0], 2, 1)
  pushTri([hw, 0, -hd], [hw, 0, hd], [hr, riseHeightY, 0], 2, 1)
  pushTri([-hw, 0, hd], [-hw, 0, -hd], [-hr, riseHeightY, 0], 2, 1)

  // Eave fascia perimeter band (0 .. t)
  pushQuad([-hw, 0, hd], [hw, 0, hd], [hw, t, hd], [-hw, t, hd], eaveWidthX * 0.5, 0.2)
  pushQuad([hw, 0, -hd], [-hw, 0, -hd], [-hw, t, -hd], [hw, t, -hd], eaveWidthX * 0.5, 0.2)
  pushQuad([hw, 0, hd], [hw, 0, -hd], [hw, t, -hd], [hw, t, hd], eaveDepthZ * 0.5, 0.2)
  pushQuad([-hw, 0, -hd], [-hw, 0, hd], [-hw, t, hd], [-hw, t, -hd], eaveDepthZ * 0.5, 0.2)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  return geo
}

/**
 * Turned dark-timber stilt column (`cột nhà sàn`) with subtle entasis & joinery collar.
 */
function createTurnedStiltColumnGeometry(bottomY: number, topY: number, baseRadius = 0.16): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, bottomY),
    new THREE.Vector2(baseRadius * 1.06, bottomY),
    new THREE.Vector2(baseRadius * 1.02, 0.0),
    new THREE.Vector2(baseRadius * 0.98, 1.2),
    new THREE.Vector2(baseRadius * 1.12, 2.28),
    new THREE.Vector2(baseRadius * 1.12, 2.48),
    new THREE.Vector2(baseRadius * 0.92, 2.54),
    new THREE.Vector2(baseRadius * 0.88, topY),
    new THREE.Vector2(0.01, topY),
  ]
  return new THREE.LatheGeometry(pts, 10)
}

/**
 * Stepped buff-limestone base pad (`chân tảng đá`) seated at y = 0m around each stilt.
 */
function createStonePadCollarGeometry(radius = 0.31, height = 0.42): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.02, -0.18),
    new THREE.Vector2(radius * 1.08, -0.18),
    new THREE.Vector2(radius * 1.04, 0.0),
    new THREE.Vector2(radius * 0.88, height * 0.68),
    new THREE.Vector2(radius * 0.66, height),
    new THREE.Vector2(0.02, height),
  ]
  return new THREE.LatheGeometry(pts, 8)
}

/**
 * Lathe-turned glazed earthenware water jar (`chum sành`) for the stilt house undercroft.
 */
function createEarthenwareJarGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.22, 0.0),
    new THREE.Vector2(0.36, 0.34),
    new THREE.Vector2(0.39, 0.62),
    new THREE.Vector2(0.28, 0.86),
    new THREE.Vector2(0.31, 0.94),
    new THREE.Vector2(0.24, 0.96),
  ]
  return new THREE.LatheGeometry(pts, 14)
}

function setCastReceiveShadow(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
}

// ============================================================================
// 1. Tày Vernacular Stilt Homestead (`Nhà sàn Tày`) — 4-Pass Procedural Sculpt
// ============================================================================

export function createTayStiltHouseGroup(options?: {
  variant?: 'palm_thatch' | 'terracotta_tile' | 'homestay_lodge'
  seed?: number
}): HeroObjectBuildResult {
  const variant = options?.variant ?? 'palm_thatch'
  const seed = options?.seed ?? 1047
  const rng = mulberry32(seed)

  const root = new THREE.Group()
  root.name = `tay_stilt_house_${variant}`
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  // Pass 1 — Blockout Proportions (4-bay traditional vs 5-bay homestay lodge)
  const bayCount = variant === 'homestay_lodge' ? 4 : 3 // 4 column lines = 3 bays, or 5 column lines = 4 bays
  const baySpanX = variant === 'homestay_lodge' ? 2.95 : 2.85
  const bodyWidthX = bayCount * baySpanX // 8.55m or 11.8m
  const bodyDepthZ = variant === 'homestay_lodge' ? 6.6 : 5.8
  const verandaDepthZ = 1.85
  const floorY = 2.4
  const wallTopY = 4.95
  const roofRiseY = variant === 'palm_thatch' ? 2.85 : 2.65
  const deepSkirtBottomY = -4.5

  // Shared Pass 4 Ghibli Matte Materials
  const darkStiltMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.darkStiltTimber,
    roughness: 0.88,
  })
  const warmTimberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.warmTimber,
    map: getTimberPlankTexture(3, 2),
    roughness: 0.84,
  })
  const bambooWeaveMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    map: getBambooWeaveTexture(4, 2),
    roughness: 0.87,
  })
  const agedBambooMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    roughness: 0.82,
  })
  const stonePadMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    map: getStoneRiprapTexture(1, 1),
    roughness: 0.91,
  })
  const roofMat =
    variant === 'terracotta_tile'
      ? createGouacheMaterial({
          color: KAZUO_OGA_PALETTE.terracottaRoof,
          map: getTerracottaTileTexture(6, 4),
          roughness: 0.83,
        })
      : createGouacheMaterial({
          color: KAZUO_OGA_PALETTE.palmThatch,
          map: getPalmThatchTexture(5, 3),
          roughness: 0.92,
        })
  const indigoClothMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.tayIndigo,
    roughness: 0.89,
    side: THREE.DoubleSide,
  })
  const maizeGoldMat = createGouacheMaterial({
    color: '#d99b38',
    roughness: 0.82,
  })
  const earthenwareMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.weatheredClayTile,
    roughness: 0.78,
  })
  const windowGlowMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    emissive: '#f5a638',
    emissiveIntensity: 0.95,
    roughness: 0.76,
  })
  nocturnalMaterials.push(windowGlowMat)

  // --------------------------------------------------------------------------
  // Pass 2 — Structural Frame: 12 Turned Stilt Columns + Stone Pads + Floor Deck
  // --------------------------------------------------------------------------
  const stiltColumnsAndPads = new THREE.Group()
  stiltColumnsAndPads.name = 'stiltColumnsAndPads'
  namedNodes.stiltColumnsAndPads = stiltColumnsAndPads
  root.add(stiltColumnsAndPads)

  const colCountX = 4 // 4 columns × 3 depth rows = 12 sturdy columns
  const colSpacingX = bodyWidthX / (colCountX - 1)
  const zRows = [-bodyDepthZ * 0.5, 0, bodyDepthZ * 0.5]

  const tallColumnGeo = createTurnedStiltColumnGeometry(deepSkirtBottomY, wallTopY, 0.165)
  const midColumnGeo = createTurnedStiltColumnGeometry(deepSkirtBottomY, floorY + 0.12, 0.155)
  const stonePadGeo = createStonePadCollarGeometry(0.31, 0.42)

  for (let ix = 0; ix < colCountX; ix++) {
    const cx = -bodyWidthX * 0.5 + ix * colSpacingX
    for (let iz = 0; iz < zRows.length; iz++) {
      const cz = zRows[iz]
      const isPerimeter = iz !== 1
      const colMesh = new THREE.Mesh(isPerimeter ? tallColumnGeo : midColumnGeo, darkStiltMat)
      colMesh.position.set(cx, 0, cz)
      stiltColumnsAndPads.add(colMesh)

      const padMesh = new THREE.Mesh(stonePadGeo, stonePadMat)
      padMesh.position.set(cx, 0, cz)
      stiltColumnsAndPads.add(padMesh)
    }
  }

  // Additional front veranda support stilts (plunging to -4.5m as well)
  const verandaFrontZ = bodyDepthZ * 0.5 + verandaDepthZ
  const verandaColGeo = createTurnedStiltColumnGeometry(deepSkirtBottomY, floorY + 0.98, 0.125)
  for (let ix = 0; ix < colCountX; ix++) {
    const cx = -bodyWidthX * 0.5 + ix * colSpacingX
    const vCol = new THREE.Mesh(verandaColGeo, darkStiltMat)
    vCol.position.set(cx, 0, verandaFrontZ)
    stiltColumnsAndPads.add(vCol)

    const vPad = new THREE.Mesh(stonePadGeo, stonePadMat)
    vPad.scale.set(0.82, 0.9, 0.82)
    vPad.position.set(cx, 0, verandaFrontZ)
    stiltColumnsAndPads.add(vPad)
  }

  // Elevated Timber Frame (`xà ngang`, `xà dọc`, joists & varnished floor deck at y = +2.4m)
  const elevatedTimberFrame = new THREE.Group()
  elevatedTimberFrame.name = 'elevatedTimberFrame'
  namedNodes.elevatedTimberFrame = elevatedTimberFrame
  root.add(elevatedTimberFrame)

  // Longitudinal tie-beams (`xà dọc`)
  const longBeamGeo = new THREE.BoxGeometry(bodyWidthX + 0.55, 0.22, 0.18)
  for (const cz of zRows) {
    const beam = new THREE.Mesh(longBeamGeo, darkStiltMat)
    beam.position.set(0, floorY - 0.16, cz)
    elevatedTimberFrame.add(beam)
  }

  // Transverse tie-beams (`xà ngang`) cantilevered out under front veranda
  const crossBeamLen = bodyDepthZ + verandaDepthZ + 0.45
  const crossBeamGeo = new THREE.BoxGeometry(0.18, 0.22, crossBeamLen)
  for (let ix = 0; ix < colCountX; ix++) {
    const cx = -bodyWidthX * 0.5 + ix * colSpacingX
    const cBeam = new THREE.Mesh(crossBeamGeo, darkStiltMat)
    cBeam.position.set(cx, floorY - 0.3, verandaDepthZ * 0.5)
    elevatedTimberFrame.add(cBeam)
  }

  // Main interior hardwood plank floor (`y = +2.4m`)
  const mainFloorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidthX + 0.24, 0.12, bodyDepthZ + 0.24),
    warmTimberMat,
  )
  mainFloorMesh.position.set(0, floorY, 0)
  elevatedTimberFrame.add(mainFloorMesh)

  // Wall plate beams at y = wallTopY
  const plateLongGeo = new THREE.BoxGeometry(bodyWidthX + 0.5, 0.18, 0.16)
  for (const cz of [-bodyDepthZ * 0.5, bodyDepthZ * 0.5]) {
    const plate = new THREE.Mesh(plateLongGeo, darkStiltMat)
    plate.position.set(0, wallTopY - 0.08, cz)
    elevatedTimberFrame.add(plate)
  }

  // --------------------------------------------------------------------------
  // Broad 4-Sided Hipped Roof (`sloped-prism` + thatch tiers / tile courses)
  // --------------------------------------------------------------------------
  const hippedMainRoof = new THREE.Group()
  hippedMainRoof.name = 'hippedMainRoof'
  namedNodes.hippedMainRoof = hippedMainRoof
  root.add(hippedMainRoof)

  const eaveOverhang = 1.18
  const roofSpanX = bodyWidthX + eaveOverhang * 2 + 0.6
  const roofSpanZ = bodyDepthZ + verandaDepthZ + eaveOverhang * 2
  const roofCenterZ = verandaDepthZ * 0.5
  const roofBaseY = wallTopY - 0.28
  const ridgeLenX = roofSpanX * 0.46

  const primaryRoofGeo = createHippedRoofShellGeometry(
    roofSpanX,
    roofSpanZ,
    ridgeLenX,
    roofRiseY,
    variant === 'terracotta_tile' ? 0.18 : 0.28,
  )
  const primaryRoofMesh = new THREE.Mesh(primaryRoofGeo, roofMat)
  primaryRoofMesh.position.set(0, roofBaseY, roofCenterZ)
  hippedMainRoof.add(primaryRoofMesh)

  if (variant !== 'terracotta_tile') {
    // Layered shaggy palm-thatch tiers (`mái cọ` stepped courses as in ref_01 & ref_02)
    const upperTierGeo = createHippedRoofShellGeometry(
      roofSpanX * 0.72,
      roofSpanZ * 0.72,
      ridgeLenX * 0.88,
      roofRiseY * 0.76,
      0.24,
    )
    const upperTier = new THREE.Mesh(upperTierGeo, roofMat)
    upperTier.position.set(0, roofBaseY + roofRiseY * 0.31, roofCenterZ)
    hippedMainRoof.add(upperTier)
  } else {
    // Instanced clay ridge tiles along the hipped crest (`instanced-repetition`)
    const ridgeCount = Math.floor(ridgeLenX / 0.28)
    const ridgeTileGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.26, 8, 1, false, 0, Math.PI)
    ridgeTileGeo.rotateZ(Math.PI * 0.5)
    const ridgeInst = new THREE.InstancedMesh(ridgeTileGeo, earthenwareMat, ridgeCount)
    const dummy = new THREE.Object3D()
    for (let i = 0; i < ridgeCount; i++) {
      const rx = -ridgeLenX * 0.5 + (i + 0.5) * (ridgeLenX / ridgeCount)
      dummy.position.set(rx, roofBaseY + roofRiseY + 0.18, roofCenterZ)
      dummy.updateMatrix()
      ridgeInst.setMatrixAt(i, dummy.matrix)
    }
    ridgeInst.instanceMatrix.needsUpdate = true
    hippedMainRoof.add(ridgeInst)
  }

  // Timber/bamboo ridge cap pole & Tày gablet smoke vents (`cổ diêm` seen in ref_02)
  const ridgePole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, ridgeLenX + 0.5, 10),
    darkStiltMat,
  )
  ridgePole.rotation.z = Math.PI * 0.5
  ridgePole.position.set(0, roofBaseY + roofRiseY + 0.28, roofCenterZ)
  hippedMainRoof.add(ridgePole)

  for (const side of [-1, 1]) {
    const gablet = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.52, 3), darkStiltMat)
    gablet.rotation.y = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5
    gablet.position.set(side * (ridgeLenX * 0.5 + 0.05), roofBaseY + roofRiseY - 0.12, roofCenterZ)
    hippedMainRoof.add(gablet)
  }

  // Exposed bamboo eave rafters (`rui mè` instanced along front & back eaves)
  const rafterCount = 16
  const rafterLen = Math.hypot(roofSpanZ * 0.5, roofRiseY)
  const rafterSlopeAngle = Math.atan2(roofRiseY, roofSpanZ * 0.5)
  const rafterGeo = new THREE.CylinderGeometry(0.042, 0.048, rafterLen * 0.42, 6)
  rafterGeo.rotateX(Math.PI * 0.5)
  const rafterInst = new THREE.InstancedMesh(rafterGeo, agedBambooMat, rafterCount * 2)
  const rDummy = new THREE.Object3D()
  let rIdx = 0
  for (const zDir of [-1, 1]) {
    for (let i = 0; i < rafterCount; i++) {
      const rx = -roofSpanX * 0.42 + (i / (rafterCount - 1)) * (roofSpanX * 0.84)
      rDummy.position.set(
        rx,
        roofBaseY + 0.34,
        roofCenterZ + zDir * (roofSpanZ * 0.38),
      )
      rDummy.rotation.set(zDir * rafterSlopeAngle, 0, 0)
      rDummy.updateMatrix()
      rafterInst.setMatrixAt(rIdx++, rDummy.matrix)
    }
  }
  rafterInst.instanceMatrix.needsUpdate = true
  hippedMainRoof.add(rafterInst)

  // --------------------------------------------------------------------------
  // Pass 3 — Form & Strong Vernacular Detail (1:1 DetailInventory Mapping)
  // --------------------------------------------------------------------------

  // 4. `woodenStaircase`: 9-tread notched hardwood staircase (`cầu thang 9 bậc`) + `doorwaySocket`
  const woodenStaircase = new THREE.Group()
  woodenStaircase.name = 'woodenStaircase'
  namedNodes.woodenStaircase = woodenStaircase
  root.add(woodenStaircase)

  const stairX = bodyWidthX * 0.5 + 0.72
  const stairTopZ = verandaFrontZ - 0.35
  const stairRunZ = 2.55
  const stairBottomZ = stairTopZ + stairRunZ
  const stairWidth = 1.08
  const treadCount = 9 // Sacred odd Tày stair count (9 vía)

  // Small landing platform connecting right gable-front veranda to stair top
  const stairLanding = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 0.12, 1.35),
    warmTimberMat,
  )
  stairLanding.position.set(stairX - 0.12, floorY, stairTopZ - 0.35)
  woodenStaircase.add(stairLanding)

  // Support stilts for stair landing (down to deepSkirtBottomY)
  for (const dx of [-0.45, 0.45]) {
    const sPost = new THREE.Mesh(
      createTurnedStiltColumnGeometry(deepSkirtBottomY, floorY + 0.95, 0.11),
      darkStiltMat,
    )
    sPost.position.set(stairX + dx - 0.12, 0, stairTopZ - 0.35)
    woodenStaircase.add(sPost)
  }

  // Twin inclined stringer beams + handrails
  const stringerLen = Math.hypot(stairRunZ, floorY)
  const stringerPitch = Math.atan2(floorY, stairRunZ)
  const stringerGeo = new THREE.BoxGeometry(0.09, 0.24, stringerLen + 0.25)
  const handrailGeo = new THREE.CylinderGeometry(0.04, 0.04, stringerLen + 0.2, 8)
  handrailGeo.rotateX(Math.PI * 0.5)

  for (const side of [-1, 1]) {
    const sx = stairX + side * (stairWidth * 0.5)
    const stringer = new THREE.Mesh(stringerGeo, darkStiltMat)
    stringer.position.set(sx, floorY * 0.5 - 0.06, stairTopZ + stairRunZ * 0.5)
    stringer.rotation.x = stringerPitch
    woodenStaircase.add(stringer)

    const rail = new THREE.Mesh(handrailGeo, warmTimberMat)
    rail.position.set(sx, floorY * 0.5 + 0.78, stairTopZ + stairRunZ * 0.5)
    rail.rotation.x = stringerPitch
    woodenStaircase.add(rail)

    // Bottom newel post seated on ground stone slab
    const botNewel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.96, 8), darkStiltMat)
    botNewel.position.set(sx, 0.42, stairBottomZ - 0.05)
    woodenStaircase.add(botNewel)
  }

  // 9 solid hardwood treads (`instanced-repetition`)
  const treadGeo = new THREE.BoxGeometry(stairWidth - 0.06, 0.065, 0.29)
  const treadInst = new THREE.InstancedMesh(treadGeo, warmTimberMat, treadCount)
  const tDummy = new THREE.Object3D()
  for (let i = 0; i < treadCount; i++) {
    const frac = (i + 0.5) / treadCount
    tDummy.position.set(stairX, frac * floorY, stairBottomZ - frac * stairRunZ)
    tDummy.updateMatrix()
    treadInst.setMatrixAt(i, tDummy.matrix)
  }
  treadInst.instanceMatrix.needsUpdate = true
  woodenStaircase.add(treadInst)

  // Runtime `doorwaySocket` at the threshold of the elevated entrance
  const doorwaySocket = new THREE.Group()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(stairX - 0.15, floorY + 0.06, stairTopZ - 0.2)
  root.add(doorwaySocket)
  namedNodes.doorwaySocket = doorwaySocket

  // 5. `bambooWovenWalls`: Warm timber wainscot + woven `phên nứa` upper wall panels
  const bambooWovenWalls = new THREE.Group()
  bambooWovenWalls.name = 'bambooWovenWalls'
  namedNodes.bambooWovenWalls = bambooWovenWalls
  root.add(bambooWovenWalls)

  const wallH = wallTopY - floorY - 0.12
  const wainscotH = wallH * 0.42
  const upperWallH = wallH - wainscotH

  // Front & rear longitudinal wall assemblies (leaving an open doorway on front right bay)
  for (const zSign of [-1, 1]) {
    const wz = zSign * (bodyDepthZ * 0.5 - 0.06)
    for (let b = 0; b < colCountX - 1; b++) {
      const bx = -bodyWidthX * 0.5 + (b + 0.5) * colSpacingX
      const isFrontDoorBay = zSign === 1 && b === colCountX - 2

      if (isFrontDoorBay) {
        // Framed double wooden doorway opening onto veranda & stair landing
        const sidePanelW = (colSpacingX - 1.25) * 0.5
        for (const s of [-1, 1]) {
          const panel = new THREE.Mesh(
            new THREE.BoxGeometry(sidePanelW, wallH, 0.09),
            warmTimberMat,
          )
          panel.position.set(bx + s * (0.625 + sidePanelW * 0.5), floorY + wallH * 0.5, wz)
          bambooWovenWalls.add(panel)
        }
        // Warm amber hearth/lantern doorway backing glow
        const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.18, wallH - 0.35), windowGlowMat)
        doorGlow.position.set(bx, floorY + (wallH - 0.35) * 0.5, wz - 0.08)
        bambooWovenWalls.add(doorGlow)
      } else {
        const lowerWainscot = new THREE.Mesh(
          new THREE.BoxGeometry(colSpacingX - 0.18, wainscotH, 0.09),
          warmTimberMat,
        )
        lowerWainscot.position.set(bx, floorY + wainscotH * 0.5, wz)
        bambooWovenWalls.add(lowerWainscot)

        const upperWeave = new THREE.Mesh(
          new THREE.BoxGeometry(colSpacingX - 0.2, upperWallH, 0.07),
          bambooWeaveMat,
        )
        upperWeave.position.set(bx, floorY + wainscotH + upperWallH * 0.5, wz)
        bambooWovenWalls.add(upperWeave)
      }
    }
  }

  // Left & right gable-end walls
  for (const xSign of [-1, 1]) {
    const wx = xSign * (bodyWidthX * 0.5 - 0.06)
    const lowerSide = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, wainscotH, bodyDepthZ - 0.2),
      warmTimberMat,
    )
    lowerSide.position.set(wx, floorY + wainscotH * 0.5, 0)
    bambooWovenWalls.add(lowerSide)

    const upperSide = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, upperWallH, bodyDepthZ - 0.22),
      bambooWeaveMat,
    )
    upperSide.position.set(wx, floorY + wainscotH + upperWallH * 0.5, 0)
    bambooWovenWalls.add(upperSide)
  }

  // 6. `shutteredWindows`: Casement wooden windows with propped shutters + warm nocturnal glow
  const shutteredWindows = new THREE.Group()
  shutteredWindows.name = 'shutteredWindows'
  namedNodes.shutteredWindows = shutteredWindows
  root.add(shutteredWindows)

  const addShutteredWindow = (x: number, y: number, z: number, rotY: number) => {
    const winGrp = new THREE.Group()
    winGrp.position.set(x, y, z)
    winGrp.rotation.y = rotY

    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.96, 0.14), darkStiltMat)
    winGrp.add(frame)

    const glowPane = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.78), windowGlowMat)
    glowPane.position.z = 0.08
    winGrp.add(glowPane)

    // Wooden mullions
    for (const mx of [-0.22, 0.22]) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.78, 0.04), darkStiltMat)
      mullion.position.set(mx, 0, 0.095)
      winGrp.add(mullion)
    }

    // Open angled side wooden casement shutters
    for (const s of [-1, 1]) {
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.84, 0.045), warmTimberMat)
      shutter.position.set(s * 0.68, 0, 0.19)
      shutter.rotation.y = -s * 0.58
      winGrp.add(shutter)
    }
    shutteredWindows.add(winGrp)
  }

  // Place windows on front non-door bays, rear bays, and gable sides
  for (let b = 0; b < colCountX - 1; b++) {
    const bx = -bodyWidthX * 0.5 + (b + 0.5) * colSpacingX
    if (b !== colCountX - 2) {
      addShutteredWindow(bx, floorY + 1.48, bodyDepthZ * 0.5 - 0.02, 0)
    }
    addShutteredWindow(bx, floorY + 1.48, -bodyDepthZ * 0.5 + 0.02, Math.PI)
  }
  addShutteredWindow(-bodyWidthX * 0.5 + 0.02, floorY + 1.48, 0, -Math.PI * 0.5)
  addShutteredWindow(bodyWidthX * 0.5 - 0.02, floorY + 1.48, 0, Math.PI * 0.5)

  // 7. `dryingVeranda`: Bamboo-slatted `sàn phơi` + geometric Tày fretwork balustrade + tea mat
  const dryingVeranda = new THREE.Group()
  dryingVeranda.name = 'dryingVeranda'
  namedNodes.dryingVeranda = dryingVeranda
  root.add(dryingVeranda)

  // Instanced round bamboo floor poles across the open veranda (`sàn phơi`)
  const bambooPoleCount = 20
  const vPoleGeo = new THREE.CylinderGeometry(0.038, 0.038, bodyWidthX + 0.3, 7)
  vPoleGeo.rotateZ(Math.PI * 0.5)
  const vPoleInst = new THREE.InstancedMesh(vPoleGeo, agedBambooMat, bambooPoleCount)
  const vpDummy = new THREE.Object3D()
  for (let i = 0; i < bambooPoleCount; i++) {
    const pz = bodyDepthZ * 0.5 + 0.1 + (i / (bambooPoleCount - 1)) * (verandaDepthZ - 0.18)
    vpDummy.position.set(0, floorY - 0.01, pz)
    vpDummy.updateMatrix()
    vPoleInst.setMatrixAt(i, vpDummy.matrix)
  }
  vPoleInst.instanceMatrix.needsUpdate = true
  dryingVeranda.add(vPoleInst)

  // Front Tày geometric balustrade (ref_02 & ref_03)
  const railHeight = 0.88
  const topRail = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidthX + 0.25, 0.075, 0.095),
    warmTimberMat,
  )
  topRail.position.set(0, floorY + railHeight, verandaFrontZ)
  dryingVeranda.add(topRail)

  const botRail = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidthX + 0.25, 0.06, 0.08),
    darkStiltMat,
  )
  botRail.position.set(0, floorY + 0.14, verandaFrontZ)
  dryingVeranda.add(botRail)

  const balusterCount = 26
  const balusterGeo = new THREE.BoxGeometry(0.05, railHeight - 0.16, 0.05)
  const balusterInst = new THREE.InstancedMesh(balusterGeo, warmTimberMat, balusterCount)
  const bDummy = new THREE.Object3D()
  for (let i = 0; i < balusterCount; i++) {
    const bx = -bodyWidthX * 0.48 + (i / (balusterCount - 1)) * (bodyWidthX * 0.96)
    bDummy.position.set(bx, floorY + 0.12 + (railHeight - 0.16) * 0.5, verandaFrontZ)
    bDummy.updateMatrix()
    balusterInst.setMatrixAt(i, bDummy.matrix)
  }
  balusterInst.instanceMatrix.needsUpdate = true
  dryingVeranda.add(balusterInst)

  // Left veranda side rail
  const leftSideRail = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.075, verandaDepthZ),
    warmTimberMat,
  )
  leftSideRail.position.set(-bodyWidthX * 0.5, floorY + railHeight, bodyDepthZ * 0.5 + verandaDepthZ * 0.5)
  dryingVeranda.add(leftSideRail)

  // Woven sedge mat (`chiếu cói`) & low solid-timber tea table on veranda (ref_03)
  const sedgeMat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.02, 1.3), agedBambooMat)
  sedgeMat.position.set(-bodyWidthX * 0.22, floorY + 0.06, bodyDepthZ * 0.5 + verandaDepthZ * 0.52)
  dryingVeranda.add(sedgeMat)

  const lowTeaTable = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.55), warmTimberMat)
  lowTeaTable.position.set(-bodyWidthX * 0.22, floorY + 0.18, bodyDepthZ * 0.5 + verandaDepthZ * 0.52)
  dryingVeranda.add(lowTeaTable)

  // 8. `hangingMaizeBundles`: Golden dried maize cobs (`bắp ngô`) & bamboo winnowing trays (`mẹt tre`)
  const hangingMaizeBundles = new THREE.Group()
  hangingMaizeBundles.name = 'hangingMaizeBundles'
  namedNodes.hangingMaizeBundles = hangingMaizeBundles
  root.add(hangingMaizeBundles)

  const cobGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.015, 0),
      new THREE.Vector2(0.075, 0.1),
      new THREE.Vector2(0.068, 0.34),
      new THREE.Vector2(0.025, 0.46),
    ],
    8,
  )
  const bundleXs = [-bodyWidthX * 0.36, -bodyWidthX * 0.12, bodyWidthX * 0.14]
  for (const bx of bundleXs) {
    const bundle = new THREE.Group()
    bundle.position.set(bx, roofBaseY + 0.06, verandaFrontZ + 0.18)
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.48, 6), agedBambooMat)
    cord.position.y = -0.22
    bundle.add(cord)

    const huskKnot = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 7), agedBambooMat)
    huskKnot.position.y = -0.44
    bundle.add(huskKnot)

    for (let c = 0; c < 6; c++) {
      const ang = (c / 6) * Math.PI * 2 + rng() * 0.3
      const cob = new THREE.Mesh(cobGeo, maizeGoldMat)
      cob.position.set(Math.cos(ang) * 0.095, -0.78 - (c % 2) * 0.07, Math.sin(ang) * 0.095)
      cob.rotation.z = Math.cos(ang) * 0.24
      cob.rotation.x = Math.sin(ang) * 0.24
      bundle.add(cob)
    }
    hangingMaizeBundles.add(bundle)
  }

  // Circular woven bamboo winnowing trays (`mẹt tre`) hung beside veranda post (ref_03)
  for (let m = 0; m < 2; m++) {
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.36 - m * 0.05, 0.36 - m * 0.05, 0.04, 16), bambooWeaveMat)
    tray.rotation.x = Math.PI * 0.5
    tray.position.set(-bodyWidthX * 0.5 + 0.46 + m * 0.58, floorY + 1.55 - m * 0.18, verandaFrontZ - 0.04)
    hangingMaizeBundles.add(tray)
  }

  // Twin warm bamboo lanterns flanking veranda (`nocturnalMaterials`)
  for (const lx of [-bodyWidthX * 0.46, bodyWidthX * 0.36]) {
    const verandaLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.36, 10), windowGlowMat)
    verandaLantern.position.set(lx, roofBaseY - 0.28, verandaFrontZ - 0.06)
    hangingMaizeBundles.add(verandaLantern)
    namedNodes.lanternGlow = verandaLantern
  }

  // 9. `indigoTextilePole`: Tày `vải chàm` indigo textiles drying on a bamboo pole
  const indigoTextilePole = new THREE.Group()
  indigoTextilePole.name = 'indigoTextilePole'
  namedNodes.indigoTextilePole = indigoTextilePole
  root.add(indigoTextilePole)

  const rackZ = verandaFrontZ + 1.15
  const rackX = -bodyWidthX * 0.28
  for (const s of [-1.15, 1.15]) {
    // Deep-seated bamboo fork posts so slope never leaves them floating
    const rPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 5.2, 7), agedBambooMat)
    rPost.position.set(rackX + s, -0.8, rackZ)
    indigoTextilePole.add(rPost)
  }
  const crossPole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 2.75, 8), agedBambooMat)
  crossPole.rotation.z = Math.PI * 0.5
  crossPole.position.set(rackX, 1.72, rackZ)
  indigoTextilePole.add(crossPole)

  // Draped sinusoidal indigo cloth panels
  for (let p = 0; p < 3; p++) {
    const clothShape = new THREE.Shape()
    clothShape.moveTo(0, 0)
    clothShape.lineTo(0.62, 0)
    clothShape.lineTo(0.64, -1.08)
    clothShape.lineTo(-0.02, -1.05)
    clothShape.closePath()
    const clothGeo = new THREE.ExtrudeGeometry(clothShape, { depth: 0.025, bevelEnabled: false })
    const cloth = new THREE.Mesh(clothGeo, indigoClothMat)
    cloth.position.set(rackX - 0.96 + p * 0.76, 1.72, rackZ - 0.01)
    cloth.rotation.x = 0.06 * (p % 2 === 0 ? 1 : -1)
    indigoTextilePole.add(cloth)
  }

  // 10. `undercroftHearthProps`: Stacked split firewood, earthenware water jar (`chum sành`), stone slab
  const undercroftHearthProps = new THREE.Group()
  undercroftHearthProps.name = 'undercroftHearthProps'
  namedNodes.undercroftHearthProps = undercroftHearthProps
  root.add(undercroftHearthProps)

  // Stacked firewood crib (`instanced-repetition`)
  const logRows = 4
  const logsPerRow = 6
  const logGeo = new THREE.CylinderGeometry(0.065, 0.07, 0.88, 6)
  logGeo.rotateX(Math.PI * 0.5)
  const firewoodInst = new THREE.InstancedMesh(logGeo, warmTimberMat, logRows * logsPerRow)
  const fwDummy = new THREE.Object3D()
  let fwIdx = 0
  for (let r = 0; r < logRows; r++) {
    for (let c = 0; c < logsPerRow; c++) {
      fwDummy.position.set(
        -bodyWidthX * 0.34 + c * 0.145 + (r % 2) * 0.04,
        0.08 + r * 0.125,
        -bodyDepthZ * 0.25,
      )
      fwDummy.rotation.y = (rng() - 0.5) * 0.08
      fwDummy.updateMatrix()
      firewoodInst.setMatrixAt(fwIdx++, fwDummy.matrix)
    }
  }
  firewoodInst.instanceMatrix.needsUpdate = true
  undercroftHearthProps.add(firewoodInst)

  // Lathe-turned earthenware rainwater jar (`chum sành`) near staircase foot
  const waterJar = new THREE.Mesh(createEarthenwareJarGeometry(), earthenwareMat)
  waterJar.position.set(stairX - 1.28, 0.0, stairBottomZ - 0.45)
  undercroftHearthProps.add(waterJar)

  const jarLid = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.05, 14), warmTimberMat)
  jarLid.position.set(stairX - 1.28, 0.97, stairBottomZ - 0.45)
  undercroftHearthProps.add(jarLid)

  // Stone threshold slab at foot of stairs (with deep skirt block for sloped ground)
  const thresholdStone = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.4, 0.95), stonePadMat)
  thresholdStone.position.set(stairX, -0.66, stairBottomZ + 0.22)
  undercroftHearthProps.add(thresholdStone)

  if (variant === 'homestay_lodge') {
    const homestaySignMat = createGouacheMaterial({
      color: '#ffffff',
      map: getHandPaintedSignTexture('HOMESTAY BẢN TÀY', 'NA HANG - TUYÊN QUANG'),
      roughness: 0.8,
    })
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.68, 0.09), homestaySignMat)
    signBoard.position.set(0, floorY + railHeight + 1.28, verandaFrontZ + 0.06)
    dryingVeranda.add(signBoard)
  }

  setCastReceiveShadow(root)

  const stiltGlbFile =
    variant === 'terracotta_tile'
      ? 'tay_stilt_house_terracotta.glb'
      : variant === 'homestay_lodge'
        ? 'tay_stilt_house_homestay.glb'
        : 'tay_stilt_house_nha_san.glb'
  hydrateAaaLandmarkGroup(root, stiltGlbFile)

  return {
    spec: TAY_STILT_HOUSE_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials,
  }
}

// ============================================================================
// Shared Catenary Festoon Lantern Helper (`curved-ribbon` + nocturnal bulbs)
// ============================================================================

function buildFestoonCatenaryArc(
  start: THREE.Vector3,
  end: THREE.Vector3,
  sagM: number,
  bulbCount: number,
  cableMat: THREE.Material,
  bulbMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const grp = new THREE.Group()
  const pts: THREE.Vector3[] = []
  const segs = 16
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const p = new THREE.Vector3().lerpVectors(start, end, t)
    p.y -= Math.sin(t * Math.PI) * sagM
    pts.push(p)
  }
  const curve = new THREE.CatmullRomCurve3(pts)
  const cableGeo = new THREE.TubeGeometry(curve, 16, 0.018, 6, false)
  grp.add(new THREE.Mesh(cableGeo, cableMat))

  const bulbGeo = new THREE.SphereGeometry(0.085, 8, 8)
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbCount)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < bulbCount; i++) {
    const t = (i + 1) / (bulbCount + 1)
    const pt = curve.getPoint(t)
    dummy.position.set(pt.x, pt.y - 0.07, pt.z)
    dummy.updateMatrix()
    bulbInst.setMatrixAt(i, dummy.matrix)
  }
  bulbInst.instanceMatrix.needsUpdate = true
  grp.add(bulbInst)
  return grp
}

// ============================================================================
// 2. `La Cà Quán` Riverside Café — 4-Pass Procedural Sculpt
// ============================================================================

export function createLaCaQuanCafeGroup(): HeroObjectBuildResult {
  const root = new THREE.Group()
  root.name = 'la_ca_quan_riverside_cafe'
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  const darkTimberMat = createGouacheMaterial({ color: KAZUO_OGA_PALETTE.darkStiltTimber, roughness: 0.88 })
  const warmTimberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.warmTimber,
    map: getTimberPlankTexture(4, 2),
    roughness: 0.82,
  })
  const bambooMat = createGouacheMaterial({ color: KAZUO_OGA_PALETTE.agedBamboo, roughness: 0.84 })
  const tileRoofMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.terracottaRoof,
    map: getTerracottaTileTexture(5, 3),
    roughness: 0.82,
  })
  const stoneSkirtMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.riprapWarmGrey,
    map: getStoneRiprapTexture(3, 2),
    roughness: 0.92,
  })
  const canvasCreamMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.tourBoatCream,
    roughness: 0.86,
    side: THREE.DoubleSide,
  })
  const sageLeafMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.richMoss,
    roughness: 0.85,
    side: THREE.DoubleSide,
  })
  const blossomMat = createGouacheMaterial({ color: KAZUO_OGA_PALETTE.hoaBanBlush, roughness: 0.82 })
  const lanternBulbMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    emissive: '#f7ad3b',
    emissiveIntensity: 1.1,
    roughness: 0.76,
  })
  nocturnalMaterials.push(lanternBulbMat)

  const deckY = 0.88

  // 1. `deepFoundationPilings`: Stone abutment skirt + deep riverside timber pilings (`y = -6.0m..+0.88m`)
  const deepFoundationPilings = new THREE.Group()
  deepFoundationPilings.name = 'deepFoundationPilings'
  namedNodes.deepFoundationPilings = deepFoundationPilings
  root.add(deepFoundationPilings)

  // Battered stone retaining skirt under rear café pavilion (`y = -6.0m .. +0.84m`)
  const abutmentShape = new THREE.Shape()
  abutmentShape.moveTo(-5.8, -6.0)
  abutmentShape.lineTo(5.8, -6.0)
  abutmentShape.lineTo(5.2, deckY - 0.06)
  abutmentShape.lineTo(-5.2, deckY - 0.06)
  abutmentShape.closePath()
  const abutmentGeo = new THREE.ExtrudeGeometry(abutmentShape, { depth: 5.6, bevelEnabled: false })
  const abutmentMesh = new THREE.Mesh(abutmentGeo, stoneSkirtMat)
  abutmentMesh.position.set(0, 0, -5.8)
  deepFoundationPilings.add(abutmentMesh)

  // Deep timber pilings under cantilevered riverfront deck (`y = -6.0m .. +0.88m`)
  const pilingGeo = createTurnedStiltColumnGeometry(-6.0, deckY + 0.92, 0.14)
  for (const px of [-6.4, -3.2, 0, 3.2, 6.4]) {
    for (const pz of [0.4, 3.1, 5.4]) {
      const piling = new THREE.Mesh(pilingGeo, darkTimberMat)
      piling.position.set(px, 0, pz)
      deepFoundationPilings.add(piling)
    }
  }

  // 2. `cafeTimberPavilion`: Open-air warm timber & clay-tile riverside café pavilion
  const cafeTimberPavilion = new THREE.Group()
  cafeTimberPavilion.name = 'cafeTimberPavilion'
  namedNodes.cafeTimberPavilion = cafeTimberPavilion
  root.add(cafeTimberPavilion)

  const pavCenterZ = -3.0
  const pavW = 9.8
  const pavD = 5.2
  const pavEaveY = deckY + 2.85

  for (const px of [-pavW * 0.46, -pavW * 0.15, pavW * 0.15, pavW * 0.46]) {
    for (const pz of [pavCenterZ - pavD * 0.44, pavCenterZ + pavD * 0.44]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.145, 2.9, 10), darkTimberMat)
      post.position.set(px, deckY + 1.45, pz)
      cafeTimberPavilion.add(post)
    }
  }

  // Sloped-prism hipped-gable terracotta café roof
  const cafeRoofGeo = createHippedRoofShellGeometry(pavW + 1.9, pavD + 1.8, pavW * 0.56, 2.05, 0.2)
  const cafeRoof = new THREE.Mesh(cafeRoofGeo, tileRoofMat)
  cafeRoof.position.set(0, pavEaveY, pavCenterZ)
  cafeTimberPavilion.add(cafeRoof)

  // Espresso & tea counter bar + rear warm timber slatted backdrop + warm counter glow
  const barCounter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.05, 0.85), warmTimberMat)
  barCounter.position.set(-0.6, deckY + 0.52, pavCenterZ - 0.55)
  cafeTimberPavilion.add(barCounter)

  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(pavW - 0.6, 2.55, 0.12),
    createGouacheMaterial({ color: KAZUO_OGA_PALETTE.agedBamboo, map: getBambooWeaveTexture(4, 2), roughness: 0.86 }),
  )
  backWall.position.set(0, deckY + 1.32, pavCenterZ - pavD * 0.43)
  cafeTimberPavilion.add(backWall)

  const barLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.32, 10), lanternBulbMat)
  barLamp.position.set(-0.6, pavEaveY - 0.45, pavCenterZ - 0.55)
  cafeTimberPavilion.add(barLamp)

  // 3. `cantileveredRiverDeck`: Expansive wooden river-view deck + cross-braced railings + entry steps
  const cantileveredRiverDeck = new THREE.Group()
  cantileveredRiverDeck.name = 'cantileveredRiverDeck'
  namedNodes.cantileveredRiverDeck = cantileveredRiverDeck
  root.add(cantileveredRiverDeck)

  const deckPlankSlab = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.16, 11.4), warmTimberMat)
  deckPlankSlab.position.set(0, deckY, -0.1)
  cantileveredRiverDeck.add(deckPlankSlab)

  // Riverfront railing (`z = +5.5m`) & side railings with diagonal knee braces
  const frontTopRail = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.08, 0.1), warmTimberMat)
  frontTopRail.position.set(0, deckY + 0.92, 5.5)
  cantileveredRiverDeck.add(frontTopRail)

  for (const s of [-1, 1]) {
    const sideTopRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 9.2), warmTimberMat)
    sideTopRail.position.set(s * 6.72, deckY + 0.92, 0.9)
    cantileveredRiverDeck.add(sideTopRail)
  }

  // Entry steps on landward side + `doorwaySocket`
  for (let st = 0; st < 4; st++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 0.36), warmTimberMat)
    step.position.set(3.6, 0.12 + st * 0.2, -5.95 - (3 - st) * 0.34)
    cantileveredRiverDeck.add(step)
  }
  const doorwaySocket = new THREE.Group()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(3.6, deckY + 0.08, -5.6)
  root.add(doorwaySocket)
  namedNodes.doorwaySocket = doorwaySocket

  // 4. `laCaQuanSignboard`: Hand-painted `'LA CÀ QUÁN'` wooden fascia & gateway sign
  const laCaQuanSignboard = new THREE.Group()
  laCaQuanSignboard.name = 'laCaQuanSignboard'
  namedNodes.laCaQuanSignboard = laCaQuanSignboard
  root.add(laCaQuanSignboard)

  const signMat = createGouacheMaterial({
    color: '#ffffff',
    map: getHandPaintedSignTexture('LA CÀ QUÁN', 'CÀ PHÊ VEN SÔNG NA HANG'),
    roughness: 0.79,
  })
  const mainSign = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.96, 0.11), signMat)
  mainSign.position.set(0, pavEaveY + 0.18, pavCenterZ + pavD * 0.5 + 0.35)
  laCaQuanSignboard.add(mainSign)

  for (const sx of [-2.05, 2.05]) {
    const signLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.34, 10), lanternBulbMat)
    signLantern.position.set(sx, pavEaveY - 0.08, pavCenterZ + pavD * 0.5 + 0.35)
    laCaQuanSignboard.add(signLantern)
  }

  // 5. `umbrellaTablesSet`: 4 octagonal canvas parasol tables overlooking the river
  const umbrellaTablesSet = new THREE.Group()
  umbrellaTablesSet.name = 'umbrellaTablesSet'
  namedNodes.umbrellaTablesSet = umbrellaTablesSet
  root.add(umbrellaTablesSet)

  const parasolGeo = new THREE.ConeGeometry(1.48, 0.56, 8, 1, true)
  const tablePositions: [number, number][] = [
    [-4.3, 3.1],
    [-1.4, 3.5],
    [1.6, 3.5],
    [4.5, 3.0],
  ]
  for (let i = 0; i < tablePositions.length; i++) {
    const [tx, tz] = tablePositions[i]
    const tGrp = new THREE.Group()
    tGrp.position.set(tx, deckY + 0.08, tz)

    const roundTable = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.06, 12), warmTimberMat)
    roundTable.position.y = 0.72
    tGrp.add(roundTable)

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 2.38, 8), darkTimberMat)
    pole.position.y = 1.19
    tGrp.add(pole)

    const canopy = new THREE.Mesh(parasolGeo, i % 2 === 0 ? canvasCreamMat : tileRoofMat)
    canopy.position.y = 2.26
    tGrp.add(canopy)

    // 3 wooden stools around each table
    for (let s = 0; s < 3; s++) {
      const ang = (s / 3) * Math.PI * 2 + i * 0.4
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.44, 8), warmTimberMat)
      stool.position.set(Math.cos(ang) * 0.96, 0.22, Math.sin(ang) * 0.96)
      tGrp.add(stool)
    }
    umbrellaTablesSet.add(tGrp)
  }

  // 6. `festoonLanternStrings`: 3 catenary festoon arcs on tall bamboo poles (ref_05)
  const festoonLanternStrings = new THREE.Group()
  festoonLanternStrings.name = 'festoonLanternStrings'
  namedNodes.festoonLanternStrings = festoonLanternStrings
  root.add(festoonLanternStrings)

  const poleCoords: [number, number][] = [
    [-6.5, 5.2],
    [0.0, 5.4],
    [6.5, 5.2],
  ]
  for (const [bx, bz] of poleCoords) {
    const bPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 3.8, 8), bambooMat)
    bPole.position.set(bx, deckY + 1.9, bz)
    festoonLanternStrings.add(bPole)
  }
  festoonLanternStrings.add(
    buildFestoonCatenaryArc(
      new THREE.Vector3(-6.5, deckY + 3.65, 5.2),
      new THREE.Vector3(0.0, deckY + 3.7, 5.4),
      0.52,
      7,
      darkTimberMat,
      lanternBulbMat,
    ),
  )
  festoonLanternStrings.add(
    buildFestoonCatenaryArc(
      new THREE.Vector3(0.0, deckY + 3.7, 5.4),
      new THREE.Vector3(6.5, deckY + 3.65, 5.2),
      0.52,
      7,
      darkTimberMat,
      lanternBulbMat,
    ),
  )
  festoonLanternStrings.add(
    buildFestoonCatenaryArc(
      new THREE.Vector3(-4.5, pavEaveY + 0.1, pavCenterZ + pavD * 0.5),
      new THREE.Vector3(4.5, deckY + 3.55, 5.2),
      0.62,
      8,
      darkTimberMat,
      lanternBulbMat,
    ),
  )

  // 7. `tropicalPlanterBoxes`: Planters with arched tropical fronds & Hoa Ban blossoms
  const tropicalPlanterBoxes = new THREE.Group()
  tropicalPlanterBoxes.name = 'tropicalPlanterBoxes'
  namedNodes.tropicalPlanterBoxes = tropicalPlanterBoxes
  root.add(tropicalPlanterBoxes)

  for (const [px, pz] of [
    [-6.1, 4.9],
    [6.1, 4.9],
    [-5.4, 0.2],
    [5.4, 0.2],
  ] as [number, number][]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.48, 0.62), warmTimberMat)
    box.position.set(px, deckY + 0.32, pz)
    tropicalPlanterBoxes.add(box)

    for (let f = 0; f < 5; f++) {
      const ang = (f / 5) * Math.PI * 2
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.95, 5), sageLeafMat)
      frond.position.set(px + Math.cos(ang) * 0.2, deckY + 0.92, pz + Math.sin(ang) * 0.18)
      frond.rotation.z = Math.cos(ang) * 0.42
      frond.rotation.x = Math.sin(ang) * 0.42
      tropicalPlanterBoxes.add(frond)
    }
    const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), blossomMat)
    bloom.position.set(px, deckY + 1.15, pz)
    tropicalPlanterBoxes.add(bloom)
  }

  // 8 & 9: Compact riverside lounge A-frame nook & warm brazier hearth on side terrace
  const glampingTentDecks = new THREE.Group()
  glampingTentDecks.name = 'glampingTentDecks'
  namedNodes.glampingTentDecks = glampingTentDecks
  root.add(glampingTentDecks)

  const miniShade = new THREE.Mesh(new THREE.ConeGeometry(1.55, 1.85, 6), canvasCreamMat)
  miniShade.position.set(-5.1, deckY + 1.25, -2.4)
  glampingTentDecks.add(miniShade)

  const riversideCampfireCircle = new THREE.Group()
  riversideCampfireCircle.name = 'riversideCampfireCircle'
  namedNodes.riversideCampfireCircle = riversideCampfireCircle
  root.add(riversideCampfireCircle)

  const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.36, 10), stoneSkirtMat)
  brazier.position.set(5.1, deckY + 0.26, 1.3)
  riversideCampfireCircle.add(brazier)
  const brazierEmber = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), lanternBulbMat)
  brazierEmber.position.set(5.1, deckY + 0.48, 1.3)
  riversideCampfireCircle.add(brazierEmber)

  setCastReceiveShadow(root)
  hydrateAaaLandmarkGroup(root, 'laca_quan_lakeview_cafe.glb')

  return {
    spec: RIVERSIDE_CAFE_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials,
  }
}

// ============================================================================
// 3. `Na hang Camping` Riverside Glamping Meadow Cluster — 4-Pass Sculpt
// ============================================================================

export function createNaHangCampingClusterGroup(): HeroObjectBuildResult {
  const root = new THREE.Group()
  root.name = 'na_hang_camping_cluster'
  const namedNodes: Record<string, THREE.Object3D> = {}
  const nocturnalMaterials: THREE.MeshStandardMaterial[] = []

  const warmTimberMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.warmTimber,
    map: getTimberPlankTexture(3, 2),
    roughness: 0.84,
  })
  const darkTimberMat = createGouacheMaterial({ color: KAZUO_OGA_PALETTE.darkStiltTimber, roughness: 0.88 })
  const bambooMat = createGouacheMaterial({ color: KAZUO_OGA_PALETTE.agedBamboo, roughness: 0.84 })
  const canvasCreamMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.tourBoatCream,
    roughness: 0.86,
    side: THREE.DoubleSide,
  })
  const canvasAccentMat = createGouacheMaterial({ color: KAZUO_OGA_PALETTE.strawOchre, roughness: 0.86 })
  const stoneMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.buffLimestone,
    map: getStoneRiprapTexture(2, 2),
    roughness: 0.91,
  })
  const mossLeafMat = createGouacheMaterial({ color: KAZUO_OGA_PALETTE.sunlitSage, roughness: 0.85 })

  const tentGlowMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    emissive: '#f5a83b',
    emissiveIntensity: 0.95,
    roughness: 0.76,
  })
  const emberGlowMat = createGouacheMaterial({
    color: KAZUO_OGA_PALETTE.terminatorApricot,
    emissive: '#ff7b29',
    emissiveIntensity: 1.35,
    roughness: 0.78,
  })
  nocturnalMaterials.push(tentGlowMat, emberGlowMat)

  // 1. `deepFoundationPilings`: Deep slope-safe stilts (`y = -6.0m..0.55m`) under every glamping deck
  const deepFoundationPilings = new THREE.Group()
  deepFoundationPilings.name = 'deepFoundationPilings'
  namedNodes.deepFoundationPilings = deepFoundationPilings
  root.add(deepFoundationPilings)

  const tentPlatformSpecs: { x: number; z: number; y: number; rotY: number; kind: 'bell' | 'aframe' }[] = [
    { x: -5.4, z: -2.6, y: 0.55, rotY: 0.28, kind: 'bell' },
    { x: 5.2, z: -2.2, y: 0.62, rotY: -0.32, kind: 'aframe' },
    { x: -0.4, z: -5.2, y: 0.75, rotY: 0.05, kind: 'bell' },
  ]

  const glampingPilingGeo = createTurnedStiltColumnGeometry(-6.0, 0.8, 0.12)
  for (const spec of tentPlatformSpecs) {
    for (const dx of [-2.0, 2.0]) {
      for (const dz of [-2.0, 2.0]) {
        const p = new THREE.Mesh(glampingPilingGeo, darkTimberMat)
        p.position.set(spec.x + dx, spec.y - 0.72, spec.z + dz)
        deepFoundationPilings.add(p)
      }
    }
  }

  // 2. `glampingTentDecks`: Cream canvas Bell Tents & A-Frame Safari Tent on timber decks (ref_04)
  const glampingTentDecks = new THREE.Group()
  glampingTentDecks.name = 'glampingTentDecks'
  namedNodes.glampingTentDecks = glampingTentDecks
  root.add(glampingTentDecks)

  const bellProfile = [
    new THREE.Vector2(0.01, 2.55),
    new THREE.Vector2(0.55, 1.92),
    new THREE.Vector2(1.45, 1.15),
    new THREE.Vector2(1.92, 0.72),
    new THREE.Vector2(1.96, 0.0),
  ]
  const bellTentGeo = new THREE.LatheGeometry(bellProfile, 10)

  const aFrameShape = new THREE.Shape()
  aFrameShape.moveTo(-1.75, 0)
  aFrameShape.lineTo(1.75, 0)
  aFrameShape.lineTo(0, 2.48)
  aFrameShape.closePath()
  const aFrameGeo = new THREE.ExtrudeGeometry(aFrameShape, { depth: 3.6, bevelEnabled: false })

  for (const spec of tentPlatformSpecs) {
    const platGrp = new THREE.Group()
    platGrp.position.set(spec.x, spec.y, spec.z)
    platGrp.rotation.y = spec.rotY

    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 4.8), warmTimberMat)
    platGrp.add(deck)

    if (spec.kind === 'bell') {
      const bell = new THREE.Mesh(bellTentGeo, canvasCreamMat)
      bell.position.set(0, 0.07, -0.25)
      platGrp.add(bell)

      // Glowing canvas A-door vestibule
      const vestibule = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.38, 3), tentGlowMat)
      vestibule.position.set(0, 0.72, 1.52)
      platGrp.add(vestibule)
    } else {
      const aTent = new THREE.Mesh(aFrameGeo, canvasCreamMat)
      aTent.position.set(0, 0.07, -1.95)
      platGrp.add(aTent)

      const ridgeTarpaulin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 3.85), canvasAccentMat)
      ridgeTarpaulin.position.set(0, 2.52, -0.15)
      platGrp.add(ridgeTarpaulin)

      const warmDoor = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.45), tentGlowMat)
      warmDoor.position.set(0, 0.8, 1.68)
      platGrp.add(warmDoor)
    }
    glampingTentDecks.add(platGrp)
  }

  // 3. `cafeTimberPavilion` & `laCaQuanSignboard`: Rustic bamboo pergola gate + 'NA HANG CAMPING' sign
  const cafeTimberPavilion = new THREE.Group()
  cafeTimberPavilion.name = 'cafeTimberPavilion'
  namedNodes.cafeTimberPavilion = cafeTimberPavilion
  root.add(cafeTimberPavilion)

  const laCaQuanSignboard = new THREE.Group()
  laCaQuanSignboard.name = 'laCaQuanSignboard'
  namedNodes.laCaQuanSignboard = laCaQuanSignboard
  root.add(laCaQuanSignboard)

  // Bamboo pergola archway entrance (`ref_04` / `camp_lh_3`)
  for (const gx of [-1.85, 1.85]) {
    const gPost = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 5.8, 8), bambooMat)
    gPost.position.set(gx, 0.9, -7.2)
    cafeTimberPavilion.add(gPost)
  }
  const pergolaHeader = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.5, 8), bambooMat)
  pergolaHeader.rotation.z = Math.PI * 0.5
  pergolaHeader.position.set(0, 3.55, -7.2)
  cafeTimberPavilion.add(pergolaHeader)

  const campSignMat = createGouacheMaterial({
    color: '#ffffff',
    map: getHandPaintedSignTexture('NA HANG CAMPING', 'GLAMPING VEN SÔNG'),
    roughness: 0.8,
  })
  const campSign = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.86, 0.1), campSignMat)
  campSign.position.set(0, 3.05, -7.2)
  laCaQuanSignboard.add(campSign)

  const doorwaySocket = new THREE.Group()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(0, 0.1, -7.2)
  root.add(doorwaySocket)
  namedNodes.doorwaySocket = doorwaySocket

  // 4. `riversideCampfireCircle`: Stone campfire ring, glowing embers, driftwood log benches & river pier steps
  const riversideCampfireCircle = new THREE.Group()
  riversideCampfireCircle.name = 'riversideCampfireCircle'
  namedNodes.riversideCampfireCircle = riversideCampfireCircle
  root.add(riversideCampfireCircle)

  const fireZ = 1.35
  const cobbleCount = 12
  const cobbleGeo = new THREE.DodecahedronGeometry(0.22, 0)
  const cobbleInst = new THREE.InstancedMesh(cobbleGeo, stoneMat, cobbleCount)
  const cDummy = new THREE.Object3D()
  for (let i = 0; i < cobbleCount; i++) {
    const ang = (i / cobbleCount) * Math.PI * 2
    cDummy.position.set(Math.cos(ang) * 0.86, 0.14, fireZ + Math.sin(ang) * 0.86)
    cDummy.scale.set(1.15, 0.72, 1.0)
    cDummy.updateMatrix()
    cobbleInst.setMatrixAt(i, cDummy.matrix)
  }
  cobbleInst.instanceMatrix.needsUpdate = true
  riversideCampfireCircle.add(cobbleInst)

  // Crossed campfire logs + glowing warm apricot/amber ember core
  for (let l = 0; l < 4; l++) {
    const fLog = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 1.05, 7), darkTimberMat)
    fLog.position.set(0, 0.24, fireZ)
    fLog.rotation.z = Math.PI * 0.36
    fLog.rotation.y = (l / 4) * Math.PI * 2
    riversideCampfireCircle.add(fLog)
  }
  const emberCore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), emberGlowMat)
  emberCore.position.set(0, 0.26, fireZ)
  emberCore.scale.set(1.2, 0.75, 1.2)
  riversideCampfireCircle.add(emberCore)
  namedNodes.campfireGlow = emberCore

  // 3 driftwood split-log benches arranged in a welcoming semicircle
  for (let b = 0; b < 3; b++) {
    const ang = -Math.PI * 0.15 + b * (Math.PI * 0.65)
    const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 1.95, 8), warmTimberMat)
    bench.rotation.z = Math.PI * 0.5
    bench.rotation.y = -ang + Math.PI * 0.5
    bench.position.set(Math.cos(ang) * 2.35, 0.22, fireZ + Math.sin(ang) * 2.35)
    riversideCampfireCircle.add(bench)
  }

  // 5. `cantileveredRiverDeck`: Wooden riverside pier steps on deep pilings descending toward the river
  const cantileveredRiverDeck = new THREE.Group()
  cantileveredRiverDeck.name = 'cantileveredRiverDeck'
  namedNodes.cantileveredRiverDeck = cantileveredRiverDeck
  root.add(cantileveredRiverDeck)

  for (let s = 0; s < 5; s++) {
    const stepY = 0.18 - s * 0.2
    const stepZ = 4.4 + s * 0.62
    const pierStep = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.66), warmTimberMat)
    pierStep.position.set(0, stepY, stepZ)
    cantileveredRiverDeck.add(pierStep)
  }
  for (const sx of [-1.25, 1.25]) {
    for (const sz of [4.5, 6.8]) {
      const pierPile = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 6.4, 8), darkTimberMat)
      pierPile.position.set(sx, -2.9, sz)
      cantileveredRiverDeck.add(pierPile)
    }
    const pierRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 3.0), warmTimberMat)
    pierRail.position.set(sx, 0.65, 5.65)
    pierRail.rotation.x = 0.31
    cantileveredRiverDeck.add(pierRail)
  }

  // 6, 7, 8: Communal shade parasol (`umbrellaTablesSet`), festoon arc (`festoonLanternStrings`), meadow ferns (`tropicalPlanterBoxes`)
  const umbrellaTablesSet = new THREE.Group()
  umbrellaTablesSet.name = 'umbrellaTablesSet'
  namedNodes.umbrellaTablesSet = umbrellaTablesSet
  root.add(umbrellaTablesSet)

  const starCanopy = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.25, 6, 1, true), canvasCreamMat)
  starCanopy.position.set(3.4, 2.35, 2.2)
  umbrellaTablesSet.add(starCanopy)
  const starPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.6, 8), bambooMat)
  starPole.position.set(3.4, 1.25, 2.2)
  umbrellaTablesSet.add(starPole)

  const festoonLanternStrings = new THREE.Group()
  festoonLanternStrings.name = 'festoonLanternStrings'
  namedNodes.festoonLanternStrings = festoonLanternStrings
  root.add(festoonLanternStrings)

  for (const [fx, fz] of [
    [-4.8, 1.8],
    [4.8, 1.8],
  ] as [number, number][]) {
    const fPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 3.6, 8), bambooMat)
    fPole.position.set(fx, 1.75, fz)
    festoonLanternStrings.add(fPole)
  }
  festoonLanternStrings.add(
    buildFestoonCatenaryArc(
      new THREE.Vector3(-4.8, 3.4, 1.8),
      new THREE.Vector3(0, 3.45, -7.2),
      0.65,
      8,
      darkTimberMat,
      tentGlowMat,
    ),
  )
  festoonLanternStrings.add(
    buildFestoonCatenaryArc(
      new THREE.Vector3(0, 3.45, -7.2),
      new THREE.Vector3(4.8, 3.4, 1.8),
      0.65,
      8,
      darkTimberMat,
      tentGlowMat,
    ),
  )

  const tropicalPlanterBoxes = new THREE.Group()
  tropicalPlanterBoxes.name = 'tropicalPlanterBoxes'
  namedNodes.tropicalPlanterBoxes = tropicalPlanterBoxes
  root.add(tropicalPlanterBoxes)

  for (const [bx, bz] of [
    [-2.6, -7.0],
    [2.6, -7.0],
  ] as [number, number][]) {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), mossLeafMat)
    bush.position.set(bx, 0.42, bz)
    tropicalPlanterBoxes.add(bush)
  }

  setCastReceiveShadow(root)
  hydrateAaaLandmarkGroup(root, 'nahang_camping_cluster.glb')

  return {
    spec: RIVERSIDE_CAFE_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials,
  }
}
