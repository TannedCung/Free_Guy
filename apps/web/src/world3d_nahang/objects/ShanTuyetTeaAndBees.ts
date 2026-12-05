import * as THREE from 'three'
import { hydrateAaaLandmarkGroup } from '../SharedGlbAssetRegistry'
import {
  createGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'

// ============================================================================
// ObjectSculptSpec Exports (1:1 mapped to sculpt_spec.json & named child groups)
// ============================================================================

export const SHAN_TUYET_TEA_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'shan_tuyet_ancient_tea',
  realWorldName: 'Vườn Chè Shan Tuyết Cổ Thụ & Lò Sao Chè Thủ Công Na Hang (Sinh Long / Hồng Thái)',
  boundsM: [12.5, 6.6, 10.5],
  topologyClasses: {
    stoneTerraceSkirtPad: 'lofted-embankment',
    ancientShanTeaTrees: 'swept-channel',
    epiphyticMossAndOrchids: 'curved-ribbon',
    ogaGouacheTeaCrowns: 'sloped-prism',
    bambooHarvestLadderAndGui: 'articulated-truss',
    roastingShelterPavilion: 'sloped-prism',
    castIronWokWoodStove: 'lathe-cylindrical',
    bambooWitheringTraysRack: 'instanced-repetition',
    teaTastingTableAndSignboard: 'lathe-cylindrical',
    roastingSteamWisps: 'curved-ribbon',
  },
  detailInventory: {
    stoneTerraceSkirtPad:
      'Terraced dry-stone highland tea garden pad (12.5m × 10.5m) with battered buff-limestone & mossy riprap retaining skirt extending y = -3.8m .. +0.20m and stepped flagstone entry',
    ancientShanTeaTrees:
      '3 centuries-old Chè Shan Tuyết Cổ Thụ trees (4.8m–6.6m tall) with multi-forked spline-swept gnarled trunks & boughs textured in pale silver-lichen & mossy bark',
    epiphyticMossAndOrchids:
      'Epiphytic emerald moss cushions and tiny blooming mountain orchids (phong lan rừng) nestled in the ancient tea branch forks',
    ogaGouacheTeaCrowns:
      'Normal-transferred Kazuo Oga gouache tea-leaf crowns (#3d9449) crowned with sunlit silvery-white downy búp chè tuyết young shoot clusters (#edf5e8 / #c8e6b8)',
    bambooHarvestLadderAndGui:
      'Lashed bamboo harvesting ladder (thang tre hái chè) leaning naturally against the largest ancient trunk + woven bamboo gùi baskets overflowing with silver-tipped tea shoots',
    roastingShelterPavilion:
      'Compact open bamboo-and-palm-thatch Sao Chè shelter corner with deep slope-safe timber post footings (y = -3.8m .. +2.95m) and warm hanging amber bamboo lantern',
    castIronWokWoodStove:
      'Soot-weathered stone-and-clay wood-fired stove housing a tilted concave cast-iron tea-roasting wok (chảo gang sao chè) over glowing nocturnal wood embers + split firewood stack',
    bambooWitheringTraysRack:
      'Tiered bamboo rack & round braided nong tre withering/rolling trays displaying fresh emerald leaves alongside dark twisted roasted Shan Tuyết tea',
    teaTastingTableAndSignboard:
      "Low warm-timber tea-tasting table with lathe-turned clay teapot (ấm đất nung), bamboo tea scoop, ceramic cups, wooden stools, and rustic signboard reading 'CHÈ SHAN TUYẾT CỔ THỤ'",
    roastingSteamWisps:
      'Animated translucent gouache steam wisps rising gently and curling from the hot cast-iron roasting wok in update(dt, elapsed)',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_03 capture the gnarled silver-lichen multi-forked Shan Tuyết tree trunks and crowns from eye-to-canopy angles, braided round nong tre bamboo withering trays from above, and the front operator side of the stone/clay wood-fired cast-iron wok stove. Rear/downslope faces are reconstructed from authentic Sinh Long / Hồng Thái highland tea-garden engineering: a full 360-degree battered dry-stone retaining skirt plunging to y = -3.8m so hillside seating never floats, asymmetric radial branch forks on all azimuths, a rear firebox chimney flue & split-firewood crib behind the roasting stove, and 4-sided eave overhangs on the bamboo-and-thatch shelter.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/shan_tuyet_tea_and_bees/ref_01.jpg',
    'docs/na_hang_ghibli_refs/shan_tuyet_tea_and_bees/ref_02.jpg',
    'docs/na_hang_ghibli_refs/shan_tuyet_tea_and_bees/ref_03.jpg',
    'docs/na_hang_ghibli_refs/shan_tuyet_tea_and_bees/ref_04.jpg',
    'docs/na_hang_ghibli_refs/shan_tuyet_tea_and_bees/ref_05.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 36,
    elevationDeg: 18,
    distanceScale: 1.58,
  },
}

export const FOREST_BEEHIVE_AND_SWARM_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'forest_beehive_and_swarm',
  realWorldName: 'Tổ Ong Khoái Rừng & Đõ Ong Truyền Thống Người Tày Na Hang',
  boundsM: [5.6, 4.4, 4.8],
  topologyClasses: {
    mossyBoughAndKarstOutcrop: 'swept-channel',
    wildGiantCrescentComb: 'lofted-embankment',
    tayLogHiveStiltCradles: 'articulated-truss',
    hollowedLogBeehives: 'lathe-cylindrical',
    thatchHiveRainCaps: 'sloped-prism',
    wildflowerForagingBushes: 'curved-ribbon',
    beekeeperSmokerAndJarProps: 'lathe-cylindrical',
    animatedGhibliHoneybeeSwarm: 'instanced-repetition',
  },
  detailInventory: {
    mossyBoughAndKarstOutcrop:
      'Gnarled mossy forest bough cantilevered from a weathered buff-limestone karst outcrop with deep slope-safe stone & root skirt (y = -3.2m .. +3.8m)',
    wildGiantCrescentComb:
      'Sculpted ~1.1m golden-ochre & translucent-amber crescent wild giant honeycomb (tổ ong khoái rừng) with upper honey bulge (bầu mật) and procedural hexagonal wax cell relief',
    tayLogHiveStiltCradles:
      'Notched dark-timber stilt cradles & cross-braced apiary rack plunging down to y = -3.2m with limestone collar pads for gap-free hillside seating',
    hollowedLogBeehives:
      'Pair of horizontal hollowed tree-trunk beehives (đõ ong truyền thống) with rough mossy bark, sealed wooden end-disks, clay-caulked bee entry notches, and alighting ledges',
    thatchHiveRainCaps:
      'Twin pitched split-bamboo & palm-thatch (lá cọ) rain-shelter caps protecting the horizontal hollowed-log hives from mountain rain',
    wildflowerForagingBushes:
      'Clustered mountain wildflower & forest-herb bushes in sunlit blossoms (blush-pink, golden-ochre, and highland lavender-cream) surrounding the apiary',
    beekeeperSmokerAndJarProps:
      'Traditional woven bamboo harvest basket, smoked bundle prop, and lathe-turned glazed earthenware forest-honey jar (hũ mật ong rừng) beside the stilt rack',
    animatedGhibliHoneybeeSwarm:
      'Instanced plump golden-amber & dark-chocolate striped Studio Ghibli forest honeybees + high-frequency fluttering sunlit-ivory wing pairs flying zero-allocation 3D Lissajous floral orbits',
  },
  unseenSidesNote:
    'Reference photo ref_04 shows the lateral crescent profile, swollen upper honey pocket (bầu mật), and hexagonal cell relief of a wild Apis dorsata comb beneath an inclined tree limb; ref_05 details a rough-barked hollowed tree-trunk cavity sealed with fitted timber and golden clay/beeswax around the bee entrance slot. Both faces of the bilateral crescent comb, the opposite wooden end-cap disks of the horizontal Tày đõ ong logs, the split-bamboo/palm-thatch rain roofs, and the deep y = -3.2m stilt/karst footings are reconstructed symmetrically so the module reads cleanly from all 360 degrees.',
  referencePhotos: SHAN_TUYET_TEA_SCULPT_SPEC.referencePhotos,
  heroCameraSpherical: {
    azimuthDeg: 32,
    elevationDeg: 16,
    distanceScale: 1.55,
  },
}

// ============================================================================
// Public Builder Options & Result Interfaces
// ============================================================================

export interface ShanTuyetTeaOptions {
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
  /** World XZ anchor used to phase-lock lantern & canopy wind gusts */
  worldX?: number
  worldZ?: number
}

export interface ShanTuyetTeaBuildResult extends HeroObjectBuildResult {
  update: (dt: number, elapsed: number) => void
}

export type ForestBeesMode = 'wild_branch_comb' | 'traditional_log_apiary' | 'both'

export interface ForestBeesOptions {
  mode?: ForestBeesMode
  beeCount?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
  worldX?: number
  worldZ?: number
}

export interface ForestBeesBuildResult extends HeroObjectBuildResult {
  mode: ForestBeesMode
  beeCount: number
  update: (dt: number, elapsed: number) => void
}

// ============================================================================
// Deterministic PRNG, Procedural CanvasTextures & Normal-Transfer Helpers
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

function makeSolidFallbackTexture(hex: string): THREE.DataTexture {
  const c = new THREE.Color(hex)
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

const _textureCache = new Map<string, THREE.Texture>()

function buildCachedCanvasTexture(
  key: string,
  width: number,
  height: number,
  fallbackHex: string,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.Texture {
  const cached = _textureCache.get(key)
  if (cached) return cached
  if (typeof document === 'undefined') {
    const fallback = makeSolidFallbackTexture(fallbackHex)
    _textureCache.set(key, fallback)
    return fallback
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = makeSolidFallbackTexture(fallbackHex)
    _textureCache.set(key, fallback)
    return fallback
  }
  draw(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.needsUpdate = true
  _textureCache.set(key, tex)
  return tex
}

function getSilverLichenBarkTexture(): THREE.Texture {
  return buildCachedCanvasTexture(
    'shan_silver_lichen_bark_v1',
    256,
    256,
    '#8f9486',
    (ctx, w, h) => {
      const rng = mulberry32(4109)
      ctx.fillStyle = '#6f6b5f'
      ctx.fillRect(0, 0, w, h)
      // Longitudinal gnarled bark furrows
      for (let i = 0; i < 85; i++) {
        const x = rng() * w
        ctx.strokeStyle = rng() > 0.45 ? '#524d43' : '#858173'
        ctx.lineWidth = 1.4 + rng() * 3.2
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.bezierCurveTo(
          x + (rng() - 0.5) * 18,
          h * 0.33,
          x + (rng() - 0.5) * 18,
          h * 0.66,
          x,
          h
        )
        ctx.stroke()
      }
      // Pale silvery-white Shan Tuyết highland lichen crust & emerald moss cushions (ref_01)
      for (let i = 0; i < 95; i++) {
        const cx = rng() * w
        const cy = rng() * h
        const rx = 5 + rng() * 18
        const ry = 4 + rng() * 14
        ctx.fillStyle =
          rng() > 0.34 ? 'rgba(214, 220, 208, 0.56)' : 'rgba(84, 126, 68, 0.48)'
        ctx.beginPath()
        ctx.ellipse(cx, cy, rx, ry, rng() * Math.PI, 0, Math.PI * 2)
        ctx.fill()
      }
    },
    1.5,
    2.5
  )
}

function getHoneycombWaxTexture(): THREE.Texture {
  return buildCachedCanvasTexture(
    'nahang_wild_honeycomb_v1',
    256,
    256,
    '#e4af3a',
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h)
      grad.addColorStop(0.0, '#d97a1e')
      grad.addColorStop(0.36, '#e7aa32')
      grad.addColorStop(0.75, '#efd063')
      grad.addColorStop(1.0, '#f3dc7e')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)

      // Translucent amber honey pocket glow (bầu mật in ref_04)
      const rad = ctx.createRadialGradient(w * 0.48, h * 0.28, 6, w * 0.48, h * 0.28, w * 0.34)
      rad.addColorStop(0, 'rgba(235, 108, 18, 0.85)')
      rad.addColorStop(1, 'rgba(235, 108, 18, 0.0)')
      ctx.fillStyle = rad
      ctx.fillRect(0, 0, w, h)

      // Crisp hexagonal wax cell lattice
      const r = 6.2
      const dx = r * 1.732
      const dy = r * 1.5
      ctx.strokeStyle = 'rgba(138, 78, 18, 0.48)'
      ctx.lineWidth = 1.15
      for (let row = -1; row < h / dy + 2; row++) {
        for (let col = -1; col < w / dx + 2; col++) {
          const cx = col * dx + (row % 2 === 0 ? 0 : dx * 0.5)
          const cy = row * dy
          ctx.beginPath()
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3 + Math.PI / 6
            const px = cx + Math.cos(a) * (r * 0.92)
            const py = cy + Math.sin(a) * (r * 0.92)
            if (k === 0) ctx.moveTo(px, py)
            else ctx.lineTo(px, py)
          }
          ctx.closePath()
          ctx.stroke()
        }
      }
    },
    1,
    1
  )
}

function getBambooWeaveTexture(): THREE.Texture {
  return buildCachedCanvasTexture(
    'shan_bamboo_nong_weave_v1',
    128,
    128,
    KAZUO_OGA_PALETTE.agedBamboo,
    (ctx, w, h) => {
      ctx.fillStyle = '#c2a46d'
      ctx.fillRect(0, 0, w, h)
      const step = 16
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const odd = ((x + y) / step) % 2 === 0
          ctx.fillStyle = odd ? '#cfb279' : '#a98a54'
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2)
        }
      }
    },
    2,
    2
  )
}

function getBeeStripeTexture(): THREE.Texture {
  return buildCachedCanvasTexture('ghibli_forest_bee_stripes_v1', 64, 64, '#e39e2b', (ctx, w, h) => {
    // Along Y UV axis of sphere/capsule: head -> thorax -> golden/chocolate striped abdomen
    const bands: Array<[number, string]> = [
      [0.0, '#3e291c'],
      [0.22, '#d88e24'],
      [0.42, '#3b2619'],
      [0.56, '#f0b63a'],
      [0.72, '#3b2619'],
      [0.86, '#eba934'],
      [1.0, '#362217'],
    ]
    const g = ctx.createLinearGradient(0, 0, 0, h)
    for (const [stop, col] of bands) g.addColorStop(stop, col)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  })
}

function getTeaSignboardTexture(): THREE.Texture {
  return buildCachedCanvasTexture('shan_tuyet_signboard_v1', 512, 160, '#6c472d', (ctx, w, h) => {
    ctx.fillStyle = '#68442b'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#d8c298'
    ctx.lineWidth = 6
    ctx.strokeRect(12, 12, w - 24, h - 24)
    ctx.fillStyle = '#f5ecd8'
    ctx.font = 'bold 34px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('CHÈ SHAN TUYẾT CỔ THỤ', w * 0.5, h * 0.44)
    ctx.fillStyle = '#dfbe7d'
    ctx.font = '600 20px Georgia, serif'
    ctx.fillText('SINH LONG · HỒNG THÁI · NA HANG', w * 0.5, h * 0.74)
  })
}

/**
 * Transfers Kazuo Oga outward-radiating canopy normals onto foliage tuft geometry so
 * multi-lobe ancient tea crowns shade as lush painterly gouache clouds rather than hard polyhedra.
 */
function applyCanopyNormalTransfer(
  geometry: THREE.BufferGeometry,
  clusterCenter: THREE.Vector3,
  upwardBias = 0.34
): THREE.BufferGeometry {
  const pos = geometry.attributes.position
  const norm = geometry.attributes.normal
  const v = new THREE.Vector3()
  const radial = new THREE.Vector3()
  const orig = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    orig.fromBufferAttribute(norm, i)
    radial.subVectors(v, clusterCenter)
    radial.y += upwardBias
    if (radial.lengthSq() < 1e-5) radial.set(0, 1, 0)
    else radial.normalize()
    radial.lerp(orig, 0.22).normalize()
    norm.setXYZ(i, radial.x, radial.y, radial.z)
  }
  norm.needsUpdate = true
  return geometry
}

// ============================================================================
// Matte Gouache Material Palette & Spline-Swept Gnarled Limb Builder
// ============================================================================

interface TeaGardenMaterialSet {
  stoneSkirt: THREE.MeshStandardMaterial
  gardenSoil: THREE.MeshStandardMaterial
  flagstone: THREE.MeshStandardMaterial
  silverBark: THREE.MeshStandardMaterial
  mossCushion: THREE.MeshStandardMaterial
  orchidPetal: THREE.MeshStandardMaterial
  teaCrownEmerald: THREE.MeshStandardMaterial
  teaCrownDeep: THREE.MeshStandardMaterial
  snowBudSilver: THREE.MeshStandardMaterial
  bambooCulm: THREE.MeshStandardMaterial
  bambooWeave: THREE.MeshStandardMaterial
  palmThatch: THREE.MeshStandardMaterial
  darkTimber: THREE.MeshStandardMaterial
  warmTimber: THREE.MeshStandardMaterial
  sootMasonry: THREE.MeshStandardMaterial
  castIronWok: THREE.MeshStandardMaterial
  roastedTeaLeaf: THREE.MeshStandardMaterial
  clayTeapot: THREE.MeshStandardMaterial
  ceramicCup: THREE.MeshStandardMaterial
  signboard: THREE.MeshStandardMaterial
  stoveEmbers: THREE.MeshStandardMaterial
  pavilionLantern: THREE.MeshStandardMaterial
  steamWisp: THREE.MeshStandardMaterial
  nocturnalMaterials: THREE.MeshStandardMaterial[]
}

function createTeaGardenMaterials(sharedUniforms?: GhibliShaderUniforms): TeaGardenMaterialSet {
  const mat = (
    color: string,
    roughness = 0.85,
    extra: Partial<Parameters<typeof createGhibliGouacheMaterial>[0]> = {}
  ) =>
    createGhibliGouacheMaterial({
      color,
      roughness,
      metalness: extra.metalness ?? 0.02,
      sharedUniforms,
      ...extra,
    })

  const stoveEmbers = mat('#d95b26', 0.86, {
    emissive: '#ff6b1a',
    emissiveIntensity: 1.35,
    name: 'shanTeaStoveEmbers',
  })
  const pavilionLantern = mat(KAZUO_OGA_PALETTE.lanternAmber, 0.78, {
    emissive: '#ffad3b',
    emissiveIntensity: 1.18,
    name: 'shanTeaPavilionLantern',
  })

  return {
    stoneSkirt: mat(KAZUO_OGA_PALETTE.buffLimestone, 0.91, { brushScale: 0.72 }),
    gardenSoil: mat('#624f3c', 0.94, { brushScale: 0.85 }),
    flagstone: mat(KAZUO_OGA_PALETTE.sandstoneCobble, 0.88),
    silverBark: mat('#cfd4c6', 0.89, { map: getSilverLichenBarkTexture() }),
    mossCushion: mat('#4d8341', 0.9, { terminatorWarmth: 0.22 }),
    orchidPetal: mat(KAZUO_OGA_PALETTE.hoaBanBlush, 0.79, { side: THREE.DoubleSide }),
    teaCrownEmerald: mat('#3d9449', 0.76, {
      terminatorWarmth: 0.25,
      shadowCoolTint: 0.28,
      brushStrength: 0.12,
    }),
    teaCrownDeep: mat(KAZUO_OGA_PALETTE.richMoss, 0.81),
    snowBudSilver: mat('#edf5e8', 0.76, {
      emissive: '#c8e6b8',
      emissiveIntensity: 0.06,
    }),
    bambooCulm: mat(KAZUO_OGA_PALETTE.agedBamboo, 0.82),
    bambooWeave: mat('#d6bc88', 0.86, {
      map: getBambooWeaveTexture(),
      side: THREE.DoubleSide,
    }),
    palmThatch: mat(KAZUO_OGA_PALETTE.palmThatch, 0.92, { side: THREE.DoubleSide }),
    darkTimber: mat(KAZUO_OGA_PALETTE.darkStiltTimber, 0.87),
    warmTimber: mat(KAZUO_OGA_PALETTE.warmTimber, 0.83),
    sootMasonry: mat('#7a736a', 0.92, { brushStrength: 0.14 }),
    castIronWok: mat('#3a3f46', 0.76, { metalness: 0.08, side: THREE.DoubleSide }),
    roastedTeaLeaf: mat('#2f3f2d', 0.88),
    clayTeapot: mat(KAZUO_OGA_PALETTE.terracottaRoof, 0.78),
    ceramicCup: mat(KAZUO_OGA_PALETTE.tourBoatCream, 0.76),
    signboard: mat('#ffffff', 0.84, { map: getTeaSignboardTexture() }),
    stoveEmbers,
    pavilionLantern,
    steamWisp: mat('#f4f8f2', 0.92, {
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    }),
    nocturnalMaterials: [stoveEmbers, pavilionLantern],
  }
}

/**
 * Sweeps a tapered, organically gnarled trunk/bough along a 3D Catmull-Rom spline (`swept-channel`).
 */
function createSweptTaperedLimbGeometry(
  controlPoints: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  tubularSegments = 20,
  radialSegments = 9,
  gnarlAmp = 0.08
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(controlPoints)
  const frames = curve.computeFrenetFrames(tubularSegments, false)
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const p = new THREE.Vector3()
  const dir = new THREE.Vector3()

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments
    curve.getPointAt(t, p)
    const baseR = radiusStart + (radiusEnd - radiusStart) * Math.pow(t, 0.78)
    const N = frames.normals[i]
    const B = frames.binormals[i]
    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments
      const theta = u * Math.PI * 2
      const burl =
        1 +
        gnarlAmp * Math.sin(theta * 3 + t * 9.5) +
        gnarlAmp * 0.55 * Math.cos(theta * 2 - t * 6.2)
      const r = Math.max(0.025, baseR * burl)
      dir.set(0, 0, 0).addScaledVector(N, Math.cos(theta)).addScaledVector(B, Math.sin(theta))
      positions.push(p.x + dir.x * r, p.y + dir.y * r, p.z + dir.z * r)
      uvs.push(u, t * 2.4)
    }
  }

  const ringStride = radialSegments + 1
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j
      const b = (i + 1) * ringStride + j
      const c = (i + 1) * ringStride + (j + 1)
      const d = i * ringStride + (j + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function buildStoneTerraceSkirtPad(
  mats: TeaGardenMaterialSet,
  rng: () => number
): THREE.Group {
  const group = new THREE.Group()
  group.name = 'stoneTerraceSkirtPad'

  // Pass 1 & 2: Lofted battered dry-stone highland retaining terrace (12.5m × 10.5m, y = -3.8m .. +0.20m)
  const topW = 12.5
  const topD = 10.5
  const botW = 14.8
  const botD = 12.8
  const yTop = 0.2
  const yBot = -6.2

  const skirtGeo = new THREE.BoxGeometry(1, 1, 1, 6, 4, 6)
  const pos = skirtGeo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) // -0.5 .. 0.5
    const ny = pos.getY(i) // -0.5 .. 0.5
    const nz = pos.getZ(i)
    const t = ny + 0.5 // 0 at bottom (-3.8m), 1 at top (+0.20m)
    const w = botW + (topW - botW) * t
    const d = botD + (topD - botD) * t
    // Subtle corner chamfer + hand-laid dry-stone bulge
    const stoneRipple = Math.sin(nx * 9.0 + nz * 7.0) * 0.09 * (1 - t * 0.4)
    pos.setXYZ(i, nx * w + stoneRipple, yBot + (yTop - yBot) * t, nz * d + stoneRipple)
  }
  skirtGeo.computeVertexNormals()
  const skirtMesh = new THREE.Mesh(skirtGeo, mats.stoneSkirt)
  skirtMesh.castShadow = true
  skirtMesh.receiveShadow = true
  group.add(skirtMesh)

  // Rich highland humus & fallen tea-leaf mulch bed on top of terrace
  const soilBed = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.08, 9.8), mats.gardenSoil)
  soilBed.position.set(0, 0.19, 0)
  soilBed.receiveShadow = true
  group.add(soilBed)

  // Dry-stone coping stones & mossy corner boulders around terrace rim
  const rimCount = 26
  for (let i = 0; i < rimCount; i++) {
    const angle = (i / rimCount) * Math.PI * 2
    // Leave front entry gap around +Z
    if (Math.sin(angle) > 0.86 && Math.abs(Math.cos(angle)) < 0.26) continue
    const rx = Math.cos(angle) * 5.95
    const rz = Math.sin(angle) * 4.95
    const stone = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.28 + rng() * 0.12, 0),
      i % 4 === 0 ? mats.mossCushion : mats.stoneSkirt
    )
    stone.scale.set(1.35, 0.62, 1.05)
    stone.position.set(rx, 0.26, rz)
    stone.rotation.y = angle + rng() * 0.4
    stone.castShadow = true
    stone.receiveShadow = true
    group.add(stone)
  }

  // Stepped sandstone flagstone entry stairs on +Z front edge
  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(1.95 - s * 0.08, 0.18, 0.48),
      mats.flagstone
    )
    step.position.set(0.3, 0.14 - s * 0.18, 5.05 + s * 0.36)
    step.castShadow = true
    step.receiveShadow = true
    group.add(step)
  }

  return group
}

function populateAncientShanTeaTrees(
  mats: TeaGardenMaterialSet,
  rng: () => number,
  treesGroup: THREE.Group,
  epiphytesGroup: THREE.Group,
  crownsGroup: THREE.Group
): THREE.Group[] {
  const crownPivotRefs: THREE.Group[] = []
  const treeSpecs = [
    { x: -2.85, z: -1.15, h: 6.6, trunkR: 0.44, yaw: 0.25 }, // Hero tree (6.6m) with ladder
    { x: -3.55, z: 2.35, h: 5.6, trunkR: 0.37, yaw: 2.15 }, // Second ancient tree (5.6m)
    { x: 0.55, z: -2.65, h: 4.8, trunkR: 0.33, yaw: -1.15 }, // Third ancient tree (4.8m)
  ]

  const tuftUnitGeo = new THREE.IcosahedronGeometry(1, 2)
  // Soft elliptical tea blossom petal & warm golden stamen cluster (replaces spiky white cones!)
  const blossomPetalGeo = new THREE.SphereGeometry(0.052, 6, 5)
  blossomPetalGeo.scale(1.0, 0.32, 1.38)
  const blossomCenterGeo = new THREE.SphereGeometry(0.034, 6, 5)
  const blossomCenterMat = createGhibliGouacheMaterial({
    color: '#e8c456',
    roughness: 0.82,
    metalness: 0.01,
    sharedUniforms: mats.snowBudSilver.userData.__ghibliUniforms as GhibliShaderUniforms | undefined,
    name: 'shanTeaBlossomStamen',
  })

  const buildScallopedTeaTuftGeo = (
    rx: number,
    ry: number,
    rz: number,
    seed: number
  ): THREE.BufferGeometry => {
    const geo = tuftUnitGeo.clone()
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const ux = pos.getX(i)
      const uy = pos.getY(i)
      const uz = pos.getZ(i)
      const az = Math.atan2(uz, ux)
      const el = Math.asin(Math.max(-1, Math.min(1, uy)))
      // Painterly scalloped leaf-cluster silhouette instead of smooth hamburger buns
      const scallop =
        1.0 +
        0.16 * Math.sin(az * 5.0 + seed * 2.3 + el * 2.0) +
        0.09 * Math.cos(az * 7.0 - seed * 3.7 - el * 2.8)
      const underFlatten = uy < -0.15 ? 0.72 : 1.04
      pos.setXYZ(i, ux * rx * scallop, uy * ry * scallop * underFlatten, uz * rz * scallop)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    applyCanopyNormalTransfer(geo, new THREE.Vector3(0, -0.16, 0), 0.38)
    return geo
  }

  const addTeaBlossomCluster = (
    parent: THREE.Group,
    cx: number,
    cy: number,
    cz: number,
    rotY: number
  ): void => {
    const cluster = new THREE.Group()
    cluster.position.set(cx, cy, cz)
    cluster.rotation.set((rng() - 0.5) * 0.42, rotY, (rng() - 0.5) * 0.42)
    // 5-petal cupped white Shan Tuyết tea blossom rosette + golden stamen heart
    for (let pi = 0; pi < 5; pi++) {
      const pa = (pi / 5) * Math.PI * 2
      const petal = new THREE.Mesh(blossomPetalGeo, mats.snowBudSilver)
      petal.position.set(Math.cos(pa) * 0.048, 0.012, Math.sin(pa) * 0.048)
      petal.rotation.set(-0.24, -pa + Math.PI * 0.5, 0)
      cluster.add(petal)
    }
    const heart = new THREE.Mesh(blossomCenterGeo, blossomCenterMat)
    heart.position.y = 0.022
    cluster.add(heart)
    parent.add(cluster)
  }

  for (let ti = 0; ti < treeSpecs.length; ti++) {
    const spec = treeSpecs[ti]
    const treeNode = new THREE.Group()
    treeNode.position.set(spec.x, 0.2, spec.z)
    treeNode.rotation.y = spec.yaw
    treesGroup.add(treeNode)

    const forkY = spec.h * 0.31
    // Main gnarled trunk from root flare (-0.25m) to primary fork
    const mainTrunkGeo = createSweptTaperedLimbGeometry(
      [
        new THREE.Vector3(0, -0.25, 0),
        new THREE.Vector3(0.14, forkY * 0.48, -0.09),
        new THREE.Vector3(-0.08, forkY, 0.11),
      ],
      spec.trunkR * 1.28,
      spec.trunkR * 0.78,
      16,
      10,
      0.11
    )
    const mainTrunk = new THREE.Mesh(mainTrunkGeo, mats.silverBark)
    mainTrunk.castShadow = true
    mainTrunk.receiveShadow = true
    treeNode.add(mainTrunk)

    // 4 spreading gnarled boughs + secondary forks (matching ref_01 climbing forks!)
    const boughCount = 4
    const treeCrownPivot = new THREE.Group()
    treeCrownPivot.position.set(spec.x, 0.2, spec.z)
    crownsGroup.add(treeCrownPivot)
    crownPivotRefs.push(treeCrownPivot)

    for (let bi = 0; bi < boughCount; bi++) {
      const az = spec.yaw + (bi / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.38
      const reach = (1.35 + (bi % 2) * 0.42) * (spec.h / 6.0)
      const topY = spec.h * (0.72 + (bi % 3) * 0.08) - 0.2
      const midPt = new THREE.Vector3(
        Math.cos(az) * reach * 0.56,
        forkY + (topY - forkY) * 0.46,
        Math.sin(az) * reach * 0.56
      )
      const tipPt = new THREE.Vector3(Math.cos(az) * reach, topY, Math.sin(az) * reach)

      const boughGeo = createSweptTaperedLimbGeometry(
        [new THREE.Vector3(-0.06, forkY * 0.94, 0.08), midPt, tipPt],
        spec.trunkR * 0.56,
        0.085,
        16,
        8,
        0.1
      )
      const boughMesh = new THREE.Mesh(boughGeo, mats.silverBark)
      boughMesh.position.set(spec.x, 0.2, spec.z)
      boughMesh.castShadow = true
      boughMesh.receiveShadow = true
      treesGroup.add(boughMesh)

      // Epiphytic moss cushions & blooming mountain orchids (phong lan rừng) in branch forks
      const mossWorld = new THREE.Vector3(spec.x + midPt.x, 0.2 + midPt.y + 0.06, spec.z + midPt.z)
      const mossPad = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mats.mossCushion)
      mossPad.scale.set(1.35, 0.55, 1.1)
      mossPad.position.copy(mossWorld)
      epiphytesGroup.add(mossPad)

      for (let oi = 0; oi < 3; oi++) {
        const oa = az + (oi - 1) * 0.65
        const petal = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.24, 1, 3), mats.orchidPetal)
        petal.position.set(
          mossWorld.x + Math.cos(oa) * 0.14,
          mossWorld.y + 0.11,
          mossWorld.z + Math.sin(oa) * 0.14
        )
        petal.rotation.set(0.48, -oa, 0.2)
        epiphytesGroup.add(petal)
      }

      // Soft layered scalloped emerald tea-leaf foliage tiers + delicate white Shan Tuyết blossom sprays
      const clusterGroup = new THREE.Group()
      clusterGroup.position.copy(tipPt)
      treeCrownPivot.add(clusterGroup)

      for (let li = 0; li < 6; li++) {
        const la = (li / 6) * Math.PI * 2 + bi * 0.75
        const isLower = li < 2
        const rx = (isLower ? 0.66 : 0.48) + rng() * 0.18
        const ry = (isLower ? 0.38 : 0.30) + rng() * 0.10
        const rz = (isLower ? 0.62 : 0.46) + rng() * 0.18
        const puffGeo = buildScallopedTeaTuftGeo(rx, ry, rz, ti * 11.3 + bi * 4.7 + li * 1.9)
        const puff = new THREE.Mesh(
          puffGeo,
          isLower ? mats.teaCrownDeep : mats.teaCrownEmerald
        )
        const radialDist = isLower ? 0.34 : 0.44
        puff.position.set(
          Math.cos(la) * radialDist,
          isLower ? -0.14 + li * 0.06 : 0.10 + (li % 3) * 0.12,
          Math.sin(la) * radialDist
        )
        puff.castShadow = true
        puff.receiveShadow = true
        clusterGroup.add(puff)

        // Delicate white Shan Tuyết tea blossoms nestled on sunlit upper foliage clusters
        if (!isLower && li % 2 === 0) {
          for (let sb = 0; sb < 2; sb++) {
            const ba = la + sb * 2.4 + 0.5
            addTeaBlossomCluster(
              clusterGroup,
              puff.position.x + Math.cos(ba) * rx * 0.46,
              puff.position.y + ry * 0.76,
              puff.position.z + Math.sin(ba) * rz * 0.46,
              ba
            )
          }
        }
      }
    }

    // Layered scalloped upper crown clusters reaching exact target height spec.h
    const apexSpecs: ReadonlyArray<[number, number, number, number, number, number]> = [
      [0.0, spec.h - 0.76, 0.0, 0.88, 0.52, 0.84],
      [-0.48, spec.h - 0.94, 0.32, 0.62, 0.38, 0.58],
      [0.46, spec.h - 0.92, -0.28, 0.60, 0.36, 0.56],
    ]
    for (let ai = 0; ai < apexSpecs.length; ai++) {
      const [ax, ay, az, arx, ary, arz] = apexSpecs[ai]
      const apexGeo = buildScallopedTeaTuftGeo(arx, ary, arz, ti * 7.1 + ai * 3.3)
      const apexMesh = new THREE.Mesh(apexGeo, ai === 0 ? mats.teaCrownEmerald : mats.teaCrownDeep)
      apexMesh.position.set(ax, ay, az)
      apexMesh.castShadow = true
      treeCrownPivot.add(apexMesh)
    }
    addTeaBlossomCluster(treeCrownPivot, 0.22, spec.h - 0.36, 0.18, 0.6)
    addTeaBlossomCluster(treeCrownPivot, -0.26, spec.h - 0.44, -0.15, 2.4)
  }

  return crownPivotRefs
}

function buildNongTreTray(
  mats: TeaGardenMaterialSet,
  radius: number,
  isRoasted: boolean
): THREE.Group {
  const tray = new THREE.Group()
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radius * 0.88, 0.005),
    new THREE.Vector2(radius, 0.055),
    new THREE.Vector2(radius * 0.96, 0.062),
    new THREE.Vector2(radius * 0.86, 0.015),
    new THREE.Vector2(0.0, 0.012),
  ]
  const trayGeo = new THREE.LatheGeometry(profile, 22)
  const trayMesh = new THREE.Mesh(trayGeo, mats.bambooWeave)
  trayMesh.castShadow = true
  trayMesh.receiveShadow = true
  tray.add(trayMesh)

  const leafHeap = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.76, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.48),
    isRoasted ? mats.roastedTeaLeaf : mats.teaCrownEmerald
  )
  leafHeap.scale.set(1, 0.16, 1)
  leafHeap.position.y = 0.012
  tray.add(leafHeap)
  return tray
}

function buildBambooHarvestLadderAndGui(mats: TeaGardenMaterialSet): THREE.Group {
  const group = new THREE.Group()
  group.name = 'bambooHarvestLadderAndGui'

  // 3.85m lashed bamboo harvest ladder leaning at 22 deg against hero 6.6m tree
  const ladder = new THREE.Group()
  ladder.position.set(-2.05, 0.2, -0.35)
  ladder.rotation.y = 0.72
  ladder.rotation.x = (-22 * Math.PI) / 180
  const len = 3.85
  const railGeo = new THREE.CylinderGeometry(0.032, 0.04, len, 8)
  for (const sx of [-0.21, 0.21]) {
    const rail = new THREE.Mesh(railGeo, mats.bambooCulm)
    rail.position.set(sx, len * 0.5, 0)
    rail.castShadow = true
    ladder.add(rail)
  }
  const rungGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.48, 7)
  rungGeo.rotateZ(Math.PI * 0.5)
  for (let r = 0; r < 10; r++) {
    const rung = new THREE.Mesh(rungGeo, mats.bambooCulm)
    rung.position.set(0, 0.34 + r * 0.36, 0.02)
    rung.castShadow = true
    ladder.add(rung)
  }
  group.add(ladder)

  // 3 woven bamboo gùi harvest baskets overflowing with silver-tipped tea shoots
  const guiCoords: Array<[number, number, number]> = [
    [-1.45, 0.2, 0.38],
    [-1.02, 0.2, 0.72],
    [-2.55, 0.2, 1.65],
  ]
  const guiProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.15, 0.0),
    new THREE.Vector2(0.22, 0.36),
    new THREE.Vector2(0.26, 0.58),
    new THREE.Vector2(0.24, 0.59),
    new THREE.Vector2(0.19, 0.35),
  ]
  const guiGeo = new THREE.LatheGeometry(guiProfile, 14)
  for (let i = 0; i < guiCoords.length; i++) {
    const [gx, gy, gz] = guiCoords[i]
    const gui = new THREE.Group()
    gui.position.set(gx, gy, gz)
    gui.rotation.y = i * 1.1
    const basket = new THREE.Mesh(guiGeo, mats.bambooWeave)
    basket.castShadow = true
    gui.add(basket)
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), mats.teaCrownEmerald)
    leaves.scale.set(1, 0.55, 1)
    leaves.position.y = 0.54
    gui.add(leaves)
    const silverTips = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), mats.snowBudSilver)
    silverTips.scale.set(1.3, 0.55, 1.3)
    silverTips.position.y = 0.64
    gui.add(silverTips)
    group.add(gui)
  }

  return group
}

function buildRoastingShelterAndWorkshop(mats: TeaGardenMaterialSet): {
  pavilionGroup: THREE.Group
  stoveGroup: THREE.Group
  traysGroup: THREE.Group
  tableAndSignGroup: THREE.Group
  steamGroup: THREE.Group
  lanternPivot: THREE.Group
  steamMeshes: THREE.Mesh[]
} {
  // 1. Open bamboo-and-palm-thatch Sao Chè pavilion (deep footings y = -3.8m .. +2.35m, ridge +3.15m)
  const pavilionGroup = new THREE.Group()
  pavilionGroup.name = 'roastingShelterPavilion'
  const px = 3.25
  const pz = -1.55
  const spanX = 3.4
  const spanZ = 3.0
  const postTotalH = 2.35 - -6.2
  const postGeo = new THREE.CylinderGeometry(0.085, 0.105, postTotalH, 9)
  const padGeo = new THREE.CylinderGeometry(0.17, 0.21, 0.14, 8)

  for (const dx of [-spanX * 0.5, spanX * 0.5]) {
    for (const dz of [-spanZ * 0.5, spanZ * 0.5]) {
      const post = new THREE.Mesh(postGeo, mats.darkTimber)
      post.position.set(px + dx, -6.2 + postTotalH * 0.5, pz + dz)
      post.castShadow = true
      pavilionGroup.add(post)
      const collar = new THREE.Mesh(padGeo, mats.stoneSkirt)
      collar.position.set(px + dx, 0.26, pz + dz)
      pavilionGroup.add(collar)
    }
  }

  const hearthSlab = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.12, 3.3), mats.flagstone)
  hearthSlab.position.set(px, 0.24, pz)
  hearthSlab.receiveShadow = true
  pavilionGroup.add(hearthSlab)

  // Gable roof slopes (sloped-prism palm thatch mái cọ)
  const slopeW = 2.28
  const roofSlopeGeo = new THREE.BoxGeometry(slopeW, 0.11, spanZ + 0.85)
  for (const side of [-1, 1]) {
    const slope = new THREE.Mesh(roofSlopeGeo, mats.palmThatch)
    slope.position.set(px + side * 0.96, 2.74, pz)
    slope.rotation.z = -side * 0.42
    slope.castShadow = true
    slope.receiveShadow = true
    pavilionGroup.add(slope)
  }
  const ridgePole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, spanZ + 0.95, 8),
    mats.bambooCulm
  )
  ridgePole.rotation.x = Math.PI * 0.5
  ridgePole.position.set(px, 3.15, pz)
  pavilionGroup.add(ridgePole)

  // Hanging warm amber bamboo lantern
  const lanternPivot = new THREE.Group()
  lanternPivot.name = 'roastingPavilionLantern'
  lanternPivot.position.set(px - 0.85, 2.68, pz + 0.95)
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.36, 5), mats.darkTimber)
  cord.position.y = -0.18
  lanternPivot.add(cord)
  const lanternBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.11, 0.28, 10),
    mats.pavilionLantern
  )
  lanternBody.position.y = -0.44
  lanternPivot.add(lanternBody)
  pavilionGroup.add(lanternPivot)

  // 2. Wood-fired masonry stove + tilted 0.84m cast-iron roasting wok (chảo gang sao chè, ref_03)
  const stoveGroup = new THREE.Group()
  stoveGroup.name = 'castIronWokWoodStove'
  const sx = px + 0.35
  const sz = pz - 0.25
  const stoveBody = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.74, 1.12), mats.sootMasonry)
  stoveBody.position.set(sx, 0.67, sz)
  stoveBody.castShadow = true
  stoveBody.receiveShadow = true
  stoveGroup.add(stoveBody)

  const flue = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.95, 9), mats.sootMasonry)
  flue.position.set(sx + 0.42, 1.68, sz - 0.46)
  flue.castShadow = true
  stoveGroup.add(flue)

  // Glowing nocturnal firebox embers + firewood logs
  const emberBed = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 6), mats.stoveEmbers)
  emberBed.scale.set(1.15, 0.45, 0.85)
  emberBed.position.set(sx - 0.15, 0.44, sz + 0.48)
  stoveGroup.add(emberBed)

  for (let fw = 0; fw < 6; fw++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.68, 7), mats.warmTimber)
    log.rotation.z = Math.PI * 0.5
    log.position.set(sx - 0.88, 0.36 + Math.floor(fw / 3) * 0.11, sz - 0.18 + (fw % 3) * 0.13)
    stoveGroup.add(log)
  }

  // Lathe-turned 0.84m concave cast-iron wok tilted 16 deg toward front operator
  const wokPivot = new THREE.Group()
  wokPivot.position.set(sx - 0.06, 1.06, sz + 0.04)
  wokPivot.rotation.x = (16 * Math.PI) / 180
  const wokPts: THREE.Vector2[] = []
  for (let i = 0; i <= 8; i++) {
    const t = i / 8
    wokPts.push(new THREE.Vector2(t * 0.42, t * t * 0.21))
  }
  const wokMesh = new THREE.Mesh(new THREE.LatheGeometry(wokPts, 24), mats.castIronWok)
  wokMesh.castShadow = true
  wokPivot.add(wokMesh)
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12), mats.castIronWok)
    handle.position.set(side * 0.43, 0.21, 0)
    wokPivot.add(handle)
  }
  const wokTea = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 7), mats.roastedTeaLeaf)
  wokTea.scale.set(1, 0.24, 1)
  wokTea.position.y = 0.08
  wokPivot.add(wokTea)
  stoveGroup.add(wokPivot)

  // 3. Tiered bamboo withering rack & braided nong tre trays (ref_02)
  const traysGroup = new THREE.Group()
  traysGroup.name = 'bambooWitheringTraysRack'
  const rx = 0.85
  const rz = 0.65
  for (const dx of [-0.52, 0.52]) {
    for (const dz of [-0.48, 0.48]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.28, 7), mats.bambooCulm)
      leg.position.set(rx + dx, 0.84, rz + dz)
      traysGroup.add(leg)
    }
  }
  for (let tier = 0; tier < 3; tier++) {
    const tray = buildNongTreTray(mats, 0.46, tier === 0)
    tray.position.set(rx, 0.48 + tier * 0.38, rz)
    traysGroup.add(tray)
  }
  // Sunlit courtyard nong tre trays
  const groundTrays: Array<[number, number, boolean]> = [
    [-0.35, 1.85, false],
    [0.65, 2.35, false],
    [1.62, 1.92, true],
  ]
  for (const [tx, tz, roasted] of groundTrays) {
    const gt = buildNongTreTray(mats, 0.48, roasted)
    gt.position.set(tx, 0.22, tz)
    traysGroup.add(gt)
  }

  // 4. Tea-tasting table, lathe-turned clay teapot (ấm đất nung) & rustic signboard
  const tableAndSignGroup = new THREE.Group()
  tableAndSignGroup.name = 'teaTastingTableAndSignboard'
  const tbx = 3.15
  const tbz = 2.05
  const tabletop = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.07, 0.78), mats.warmTimber)
  tabletop.position.set(tbx, 0.66, tbz)
  tabletop.castShadow = true
  tableAndSignGroup.add(tabletop)
  for (const lx of [-0.52, 0.52]) {
    for (const lz of [-0.3, 0.3]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.44, 7), mats.darkTimber)
      leg.position.set(tbx + lx, 0.42, tbz + lz)
      tableAndSignGroup.add(leg)
    }
  }
  for (let st = 0; st < 3; st++) {
    const sa = (st / 3) * Math.PI * 2 + 0.4
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.34, 10), mats.warmTimber)
    stool.position.set(tbx + Math.cos(sa) * 0.85, 0.37, tbz + Math.sin(sa) * 0.72)
    stool.castShadow = true
    tableAndSignGroup.add(stool)
  }
  // Lathe-turned clay teapot + 4 ceramic cups + bamboo scoop
  const potPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.075, 0),
    new THREE.Vector2(0.105, 0.08),
    new THREE.Vector2(0.068, 0.155),
    new THREE.Vector2(0.045, 0.175),
    new THREE.Vector2(0, 0.185),
  ]
  const teapot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 14), mats.clayTeapot)
  teapot.position.set(tbx - 0.12, 0.695, tbz)
  tableAndSignGroup.add(teapot)
  for (let c = 0; c < 4; c++) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.026, 0.052, 10), mats.ceramicCup)
    cup.position.set(tbx + 0.16 + (c % 2) * 0.14, 0.72, tbz - 0.12 + Math.floor(c / 2) * 0.22)
    tableAndSignGroup.add(cup)
  }
  const scoop = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 7), mats.bambooCulm)
  scoop.rotation.z = Math.PI * 0.48
  scoop.position.set(tbx - 0.34, 0.71, tbz + 0.14)
  tableAndSignGroup.add(scoop)

  // Rustic signboard 'CHÈ SHAN TUYẾT CỔ THỤ'
  const signX = 2.15
  const signZ = 4.35
  for (const sxOff of [-0.62, 0.62]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.85, 8), mats.darkTimber)
    post.position.set(signX + sxOff, 0.95, signZ)
    post.castShadow = true
    tableAndSignGroup.add(post)
  }
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.46, 0.06), mats.signboard)
  plaque.position.set(signX, 1.48, signZ)
  plaque.castShadow = true
  tableAndSignGroup.add(plaque)

  // 5. Animated curved-ribbon roasting steam wisps rising from hot cast-iron wok
  const steamGroup = new THREE.Group()
  steamGroup.name = 'roastingSteamWisps'
  steamGroup.position.set(sx - 0.06, 1.24, sz + 0.08)
  const steamMeshes: THREE.Mesh[] = []
  const wispGeo = new THREE.PlaneGeometry(0.18, 0.56, 2, 6)
  const wPos = wispGeo.attributes.position
  for (let i = 0; i < wPos.count; i++) {
    const wy = wPos.getY(i)
    wPos.setZ(i, Math.sin(wy * 7.5) * 0.055)
  }
  wispGeo.computeVertexNormals()
  for (let w = 0; w < 5; w++) {
    const wispMat = mats.steamWisp.clone()
    const wisp = new THREE.Mesh(wispGeo, wispMat)
    wisp.name = `steamWisp_${w}`
    steamGroup.add(wisp)
    steamMeshes.push(wisp)
  }

  return {
    pavilionGroup,
    stoveGroup,
    traysGroup,
    tableAndSignGroup,
    steamGroup,
    lanternPivot,
    steamMeshes,
  }
}

export function createShanTuyetAncientTeaGroup(
  options?: ShanTuyetTeaOptions
): ShanTuyetTeaBuildResult {
  const rng = mulberry32(options?.seed ?? 20260519)
  const worldX = options?.worldX ?? 0
  const worldZ = options?.worldZ ?? 0
  const mats = createTeaGardenMaterials(options?.sharedUniforms)

  const root = new THREE.Group()
  root.name = SHAN_TUYET_TEA_SCULPT_SPEC.objectId

  const stoneTerraceSkirtPad = buildStoneTerraceSkirtPad(mats, rng)
  const ancientShanTeaTrees = new THREE.Group()
  ancientShanTeaTrees.name = 'ancientShanTeaTrees'
  const epiphyticMossAndOrchids = new THREE.Group()
  epiphyticMossAndOrchids.name = 'epiphyticMossAndOrchids'
  const ogaGouacheTeaCrowns = new THREE.Group()
  ogaGouacheTeaCrowns.name = 'ogaGouacheTeaCrowns'

  const crownPivots = populateAncientShanTeaTrees(
    mats,
    rng,
    ancientShanTeaTrees,
    epiphyticMossAndOrchids,
    ogaGouacheTeaCrowns
  )
  const bambooHarvestLadderAndGui = buildBambooHarvestLadderAndGui(mats)
  const workshop = buildRoastingShelterAndWorkshop(mats)

  root.add(
    stoneTerraceSkirtPad,
    ancientShanTeaTrees,
    epiphyticMossAndOrchids,
    ogaGouacheTeaCrowns,
    bambooHarvestLadderAndGui,
    workshop.pavilionGroup,
    workshop.stoveGroup,
    workshop.traysGroup,
    workshop.tableAndSignGroup,
    workshop.steamGroup
  )

  const doorwaySocket = new THREE.Object3D()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(0.3, 0.2, 5.2)
  root.add(doorwaySocket)
  hydrateAaaLandmarkGroup(root, 'cultural_craft_pavilion.glb', {
    sharedUniforms: options?.sharedUniforms,
    proceduralNodesToHide: [
      workshop.pavilionGroup,
      workshop.stoveGroup,
      workshop.traysGroup,
      workshop.tableAndSignGroup,
    ],
  })

  const namedNodes: Record<string, THREE.Object3D> = {
    stoneTerraceSkirtPad,
    ancientShanTeaTrees,
    epiphyticMossAndOrchids,
    ogaGouacheTeaCrowns,
    bambooHarvestLadderAndGui,
    roastingShelterPavilion: workshop.pavilionGroup,
    castIronWokWoodStove: workshop.stoveGroup,
    bambooWitheringTraysRack: workshop.traysGroup,
    teaTastingTableAndSignboard: workshop.tableAndSignGroup,
    roastingSteamWisps: workshop.steamGroup,
    roastingPavilionLantern: workshop.lanternPivot,
    doorwaySocket,
  }

  let smoothedGust = 0.2
  const update = (dt: number, elapsed: number): void => {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1)
    const rawGust = sampleTravelingWindGust(worldX, worldZ, elapsed)
    const damp = 1 - Math.exp(-4.5 * clampedDt)
    smoothedGust += (rawGust - smoothedGust) * damp

    // Gentle breeze sway on hanging bamboo lantern & ancient tea crowns
    workshop.lanternPivot.rotation.z = Math.sin(elapsed * 2.1) * 0.055 * (0.4 + smoothedGust)
    workshop.lanternPivot.rotation.x = Math.cos(elapsed * 1.65) * 0.035 * (0.4 + smoothedGust)
    for (let i = 0; i < crownPivots.length; i++) {
      crownPivots[i].rotation.z = Math.sin(elapsed * 1.35 + i * 1.4) * 0.016 * smoothedGust
    }

    // Rising, curling translucent gouache steam wisps from hot cast-iron wok (zero-GC)
    const count = workshop.steamMeshes.length
    for (let i = 0; i < count; i++) {
      const wisp = workshop.steamMeshes[i]
      const phase = (elapsed * 0.42 + i / count) % 1
      const angle = phase * 3.2 + i * 1.256
      wisp.position.set(
        Math.cos(angle) * (0.06 + phase * 0.14) + smoothedGust * phase * 0.18,
        phase * 1.18,
        Math.sin(angle) * (0.06 + phase * 0.12)
      )
      wisp.rotation.y = angle
      const s = 0.65 + phase * 0.85
      wisp.scale.set(s, 0.8 + phase * 0.55, s)
      const mat = wisp.material as THREE.MeshStandardMaterial
      mat.opacity = Math.sin(phase * Math.PI) * 0.36
    }
  }
  update(0.016, 0)

  return {
    spec: SHAN_TUYET_TEA_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials: mats.nocturnalMaterials,
    update,
  }
}

// ============================================================================
// Forest Beehive & Animated Ghibli Honeybee Swarm (`Ong Rừng Na Hang`)
// ============================================================================

const _beePos = new THREE.Vector3()
const _beeVel = new THREE.Vector3()
const _beeQuat = new THREE.Quaternion()
const _wingQuat = new THREE.Quaternion()
const _flapQuat = new THREE.Quaternion()
const _beeScale = new THREE.Vector3(1, 1, 1.48)
const _wingScale = new THREE.Vector3(1, 1, 1)
const _beeMat4 = new THREE.Matrix4()
const _wingOffset = new THREE.Vector3()
const _wingWorldPos = new THREE.Vector3()
const _zForward = new THREE.Vector3(0, 0, 1)
const _xAxis = new THREE.Vector3(0, 0, 1)

/**
 * Lofts a bilateral asymmetric crescent giant honeycomb (`tổ ong khoái`, `1.12m × 0.68m`)
 * with swollen upper honey storage bulge (`bầu mật`, `0.22m` thick) tapering to a crisp golden rim.
 */
function createWildCrescentCombGeometry(): THREE.BufferGeometry {
  const uSegs = 24
  const vSegs = 14
  const width = 1.12
  const maxDrop = 0.68
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  // Build front (+Z) and back (-Z) crescent shells stitched seamlessly along lower rim
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const signZ = sideIdx === 0 ? 1 : -1
    for (let iu = 0; iu <= uSegs; iu++) {
      const uNorm = iu / uSegs // 0 .. 1
      const u = uNorm - 0.5 // -0.5 .. +0.5
      const spanEnv = Math.max(0, 1 - 4 * u * u)
      const localDrop = maxDrop * Math.pow(spanEnv, 0.56) * (1 + 0.14 * u)
      const boughSlopeY = -u * width * 0.42 // follows ~23 deg inclined bough

      for (let iv = 0; iv <= vSegs; iv++) {
        const v = iv / vSegs // 0 at bough attachment -> 1 at crescent bottom edge
        // Swollen upper honey pocket (bầu mật ~0.22m total thickness -> 0.11m half-thickness)
        const honeyBulge = Math.sin(Math.min(1, v * 2.3) * Math.PI) * 0.068
        const broodTaper = (1 - v * 0.84) * 0.048
        const rimClose = Math.sin((1 - v) * Math.PI * 0.5)
        const halfThick = (honeyBulge + broodTaper) * Math.pow(spanEnv, 0.45) * rimClose

        const x = u * width
        const y = boughSlopeY - v * localDrop
        const z = signZ * halfThick
        positions.push(x, y, z)
        uvs.push(uNorm, v)
      }
    }
  }

  const stride = vSegs + 1
  const sideVertCount = (uSegs + 1) * stride
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const base = sideIdx * sideVertCount
    for (let iu = 0; iu < uSegs; iu++) {
      for (let iv = 0; iv < vSegs; iv++) {
        const a = base + iu * stride + iv
        const b = base + (iu + 1) * stride + iv
        const c = base + (iu + 1) * stride + (iv + 1)
        const d = base + iu * stride + (iv + 1)
        if (sideIdx === 0) indices.push(a, d, b, b, d, c)
        else indices.push(a, b, d, b, c, d)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function createForestBeehiveAndSwarmGroup(
  options?: ForestBeesOptions
): ForestBeesBuildResult {
  const mode: ForestBeesMode = options?.mode ?? 'both'
  const beeCount = Math.max(1, Math.floor(options?.beeCount ?? 28))
  const rng = mulberry32(options?.seed ?? 20260902)
  const sharedUniforms = options?.sharedUniforms
  const showWild = mode === 'wild_branch_comb' || mode === 'both'
  const showApiary = mode === 'traditional_log_apiary' || mode === 'both'

  const mat = (
    color: string,
    roughness = 0.85,
    extra: Partial<Parameters<typeof createGhibliGouacheMaterial>[0]> = {}
  ) =>
    createGhibliGouacheMaterial({
      color,
      roughness,
      metalness: extra.metalness ?? 0.02,
      sharedUniforms,
      ...extra,
    })

  const stoneMat = mat(KAZUO_OGA_PALETTE.buffLimestone, 0.91)
  const barkMat = mat('#b6bba9', 0.89, { map: getSilverLichenBarkTexture() })
  const mossMat = mat('#4b823f', 0.9)
  const darkTimberMat = mat(KAZUO_OGA_PALETTE.darkStiltTimber, 0.87)
  const warmTimberMat = mat(KAZUO_OGA_PALETTE.warmTimber, 0.83)
  const clayCaulkMat = mat('#c89c54', 0.88)
  const bambooMat = mat(KAZUO_OGA_PALETTE.agedBamboo, 0.82)
  const weaveMat = mat('#d4ba84', 0.86, { map: getBambooWeaveTexture(), side: THREE.DoubleSide })
  const thatchMat = mat(KAZUO_OGA_PALETTE.palmThatch, 0.92, { side: THREE.DoubleSide })
  const leafMat = mat('#438e48', 0.78, { side: THREE.DoubleSide })
  const honeyJarMat = mat('#b86828', 0.76)

  const combWaxMat = mat('#efc856', 0.77, {
    map: getHoneycombWaxTexture(),
    emissive: '#e07c18',
    emissiveIntensity: 0.22,
    terminatorWarmth: 0.3,
    name: 'wildHoneycombAmberGlow',
  })
  const beeBodyMat = mat('#f2b63d', 0.76, {
    map: getBeeStripeTexture(),
    emissive: '#9c5a10',
    emissiveIntensity: 0.08,
  })
  const beeWingMat = mat('#fffdf4', 0.75, {
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  })

  const root = new THREE.Group()
  root.name = FOREST_BEEHIVE_AND_SWARM_SCULPT_SPEC.objectId

  // Create all 8 1:1 spec-mapped child groups
  const mossyBoughAndKarstOutcrop = new THREE.Group()
  mossyBoughAndKarstOutcrop.name = 'mossyBoughAndKarstOutcrop'
  const wildGiantCrescentComb = new THREE.Group()
  wildGiantCrescentComb.name = 'wildGiantCrescentComb'
  const tayLogHiveStiltCradles = new THREE.Group()
  tayLogHiveStiltCradles.name = 'tayLogHiveStiltCradles'
  const hollowedLogBeehives = new THREE.Group()
  hollowedLogBeehives.name = 'hollowedLogBeehives'
  const thatchHiveRainCaps = new THREE.Group()
  thatchHiveRainCaps.name = 'thatchHiveRainCaps'
  const wildflowerForagingBushes = new THREE.Group()
  wildflowerForagingBushes.name = 'wildflowerForagingBushes'
  const beekeeperSmokerAndJarProps = new THREE.Group()
  beekeeperSmokerAndJarProps.name = 'beekeeperSmokerAndJarProps'
  const animatedGhibliHoneybeeSwarm = new THREE.Group()
  animatedGhibliHoneybeeSwarm.name = 'animatedGhibliHoneybeeSwarm'

  const wildOffsetX = mode === 'both' ? -1.15 : 0.0
  const apiaryOffsetX = mode === 'both' ? 1.05 : 0.0
  const focalAnchors: THREE.Vector3[] = []

  // 1 & 2: Karst Outcrop, Cantilevered Mossy Bough & Wild Giant Crescent Comb (ref_04)
  if (showWild) {
    // Deep slope-safe buff-limestone karst outcrop skirt (y = -3.2m .. +0.55m)
    const karstSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.42, 3.75, 9), stoneMat)
    karstSkirt.position.set(wildOffsetX - 0.85, -3.2 + 1.875, -0.45)
    karstSkirt.castShadow = true
    karstSkirt.receiveShadow = true
    mossyBoughAndKarstOutcrop.add(karstSkirt)

    const trunkPts = [
      new THREE.Vector3(wildOffsetX - 0.92, -0.3, -0.45),
      new THREE.Vector3(wildOffsetX - 0.78, 1.85, -0.32),
      new THREE.Vector3(wildOffsetX - 0.25, 3.58, -0.08),
      new THREE.Vector3(wildOffsetX + 1.15, 2.98, 0.22),
    ]
    const boughGeo = createSweptTaperedLimbGeometry(trunkPts, 0.34, 0.11, 22, 9, 0.09)
    const boughMesh = new THREE.Mesh(boughGeo, barkMat)
    boughMesh.castShadow = true
    boughMesh.receiveShadow = true
    mossyBoughAndKarstOutcrop.add(boughMesh)

    // Moss pads & forest canopy tuft at bough tip (reaching ~3.8m)
    const tipFoliageGeo = new THREE.IcosahedronGeometry(0.68, 2)
    tipFoliageGeo.scale(1.2, 0.65, 1.0)
    applyCanopyNormalTransfer(tipFoliageGeo, new THREE.Vector3(0, -0.15, 0), 0.35)
    const tipFoliage = new THREE.Mesh(tipFoliageGeo, leafMat)
    tipFoliage.position.set(wildOffsetX + 0.95, 3.35, 0.2)
    tipFoliage.castShadow = true
    mossyBoughAndKarstOutcrop.add(tipFoliage)

    // Golden-amber crescent wild giant comb (tổ ong khoái) beneath inclined bough
    const combAnchor = new THREE.Vector3(wildOffsetX + 0.38, 3.22, 0.06)
    const combMesh = new THREE.Mesh(createWildCrescentCombGeometry(), combWaxMat)
    combMesh.position.copy(combAnchor)
    combMesh.rotation.y = -0.21
    combMesh.castShadow = true
    wildGiantCrescentComb.add(combMesh)

    focalAnchors.push(new THREE.Vector3(combAnchor.x, combAnchor.y - 0.38, combAnchor.z + 0.06))
  }

  // 3, 4, 5 & 7: Traditional Tày Hollowed-Log Beehives on Deep Stilts (ref_05)
  if (showApiary) {
    const hiveOffsetsZ = [-0.68, 0.68]
    const stiltTotalH = 1.08 - -3.2
    const stiltGeo = new THREE.CylinderGeometry(0.055, 0.07, stiltTotalH, 8)
    const padGeo = new THREE.CylinderGeometry(0.13, 0.16, 0.12, 8)

    for (let hi = 0; hi < hiveOffsetsZ.length; hi++) {
      const hz = hiveOffsetsZ[hi]
      // Deep stilt cradles plunging to y = -3.2m
      for (const dx of [-0.36, 0.36]) {
        for (const dz of [-0.15, 0.15]) {
          const stilt = new THREE.Mesh(stiltGeo, darkTimberMat)
          stilt.position.set(apiaryOffsetX + dx, -3.2 + stiltTotalH * 0.5, hz + dz)
          stilt.castShadow = true
          tayLogHiveStiltCradles.add(stilt)

          const pad = new THREE.Mesh(padGeo, stoneMat)
          pad.position.set(apiaryOffsetX + dx, 0.04, hz + dz)
          tayLogHiveStiltCradles.add(pad)
        }
        const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.44), darkTimberMat)
        crossBar.position.set(apiaryOffsetX + dx, 0.6, hz)
        tayLogHiveStiltCradles.add(crossBar)
      }

      // Horizontal hollowed-log beehive (đõ ong thân cây khoét rỗng: 1.08m × Ø0.38m at y = 0.78m)
      const hiveNode = new THREE.Group()
      hiveNode.position.set(apiaryOffsetX, 0.78, hz)
      const logShell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.19, 0.19, 1.08, 14),
        barkMat
      )
      logShell.rotation.z = Math.PI * 0.5
      logShell.castShadow = true
      logShell.receiveShadow = true
      hiveNode.add(logShell)

      // Sealed wooden end-disks + ochre clay/beeswax caulked seam rings (ref_05)
      for (const endSign of [-1, 1]) {
        const endCap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.15, 0.15, 0.04, 12),
          warmTimberMat
        )
        endCap.rotation.z = Math.PI * 0.5
        endCap.position.x = endSign * 0.53
        hiveNode.add(endCap)

        const clayRing = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.022, 6, 14), clayCaulkMat)
        clayRing.rotation.y = Math.PI * 0.5
        clayRing.position.x = endSign * 0.535
        hiveNode.add(clayRing)
      }

      // Front clay-caulked bee entry notch + wooden alighting ledge
      const clayPatch = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.03), clayCaulkMat)
      clayPatch.position.set(0, -0.02, 0.185)
      hiveNode.add(clayPatch)
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.024, 0.09), warmTimberMat)
      ledge.position.set(0, -0.055, 0.22)
      hiveNode.add(ledge)
      hollowedLogBeehives.add(hiveNode)

      // Pitched split-bamboo & palm-thatch rain-shelter cap (lá cọ)
      const capGroup = new THREE.Group()
      capGroup.position.set(apiaryOffsetX, 1.18, hz)
      for (const s of [-1, 1]) {
        const slope = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.06, 0.44), thatchMat)
        slope.position.set(0, 0, s * 0.16)
        slope.rotation.x = s * 0.48
        slope.castShadow = true
        capGroup.add(slope)
      }
      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.36, 7), bambooMat)
      ridge.rotation.z = Math.PI * 0.5
      ridge.position.y = 0.11
      capGroup.add(ridge)
      thatchHiveRainCaps.add(capGroup)

      focalAnchors.push(new THREE.Vector3(apiaryOffsetX, 0.76, hz + 0.32))
    }

    // Beekeeper basket, smoke bundle & glazed forest-honey earthenware jar (hũ mật ong rừng)
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.16, 0.34, 12), weaveMat)
    basket.position.set(apiaryOffsetX + 0.65, 0.17, 0.12)
    basket.castShadow = true
    beekeeperSmokerAndJarProps.add(basket)

    const smokeTorch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.46, 8), thatchMat)
    smokeTorch.rotation.z = 0.38
    smokeTorch.position.set(apiaryOffsetX + 0.72, 0.34, 0.18)
    beekeeperSmokerAndJarProps.add(smokeTorch)

    const jarPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.11, 0),
      new THREE.Vector2(0.15, 0.16),
      new THREE.Vector2(0.095, 0.29),
      new THREE.Vector2(0.11, 0.33),
      new THREE.Vector2(0, 0.34),
    ]
    const honeyJar = new THREE.Mesh(new THREE.LatheGeometry(jarPts, 14), honeyJarMat)
    honeyJar.position.set(apiaryOffsetX + 0.58, 0.0, -0.28)
    honeyJar.castShadow = true
    beekeeperSmokerAndJarProps.add(honeyJar)
  }

  // 6: Wildflower Foraging Bushes around base
  const blossomMats = [
    mat(KAZUO_OGA_PALETTE.hoaBanBlush, 0.78),
    mat('#f2be46', 0.78),
    mat('#ebe3f5', 0.78),
  ]
  const bushCount = 7
  for (let bi = 0; bi < bushCount; bi++) {
    const angle = (bi / bushCount) * Math.PI * 2 + 0.3
    const dist = 1.15 + (bi % 2) * 0.55
    const bx = (mode === 'both' ? 0.1 : 0) + Math.cos(angle) * dist
    const bz = Math.sin(angle) * (dist * 0.85)
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 1), mossMat)
    bush.scale.set(1.25, 0.72, 1.15)
    bush.position.set(bx, 0.18, bz)
    bush.castShadow = true
    wildflowerForagingBushes.add(bush)

    for (let fl = 0; fl < 5; fl++) {
      const fa = (fl / 5) * Math.PI * 2 + bi
      const flower = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.055, 0),
        blossomMats[(bi + fl) % blossomMats.length]
      )
      flower.position.set(bx + Math.cos(fa) * 0.22, 0.34 + (fl % 2) * 0.06, bz + Math.sin(fa) * 0.2)
      wildflowerForagingBushes.add(flower)
    }
    if (bi % 3 === 0) focalAnchors.push(new THREE.Vector3(bx, 0.55, bz))
  }

  // 8: Instanced Studio Ghibli Golden-Striped Honeybee Swarm + Fluttering Ivory Wings
  const bodyGeo = new THREE.SphereGeometry(0.028, 10, 8)
  bodyGeo.rotateX(Math.PI * 0.5)
  const wingGeo = new THREE.CircleGeometry(0.026, 7)
  wingGeo.rotateX(-Math.PI * 0.5)
  wingGeo.scale(1.35, 1, 0.72)

  const bodyInst = new THREE.InstancedMesh(bodyGeo, beeBodyMat, beeCount)
  const leftWingInst = new THREE.InstancedMesh(wingGeo, beeWingMat, beeCount)
  const rightWingInst = new THREE.InstancedMesh(wingGeo, beeWingMat, beeCount)
  for (const inst of [bodyInst, leftWingInst, rightWingInst]) {
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    inst.frustumCulled = false
    animatedGhibliHoneybeeSwarm.add(inst)
  }

  // Pre-allocated typed orbit tables (zero GC in update!)
  const anchorX = new Float32Array(beeCount)
  const anchorY = new Float32Array(beeCount)
  const anchorZ = new Float32Array(beeCount)
  const radX = new Float32Array(beeCount)
  const radY = new Float32Array(beeCount)
  const radZ = new Float32Array(beeCount)
  const freqX = new Float32Array(beeCount)
  const freqY = new Float32Array(beeCount)
  const freqZ = new Float32Array(beeCount)
  const phaseArr = new Float32Array(beeCount)

  for (let i = 0; i < beeCount; i++) {
    const anchor = focalAnchors[i % focalAnchors.length]
    anchorX[i] = anchor.x
    anchorY[i] = anchor.y
    anchorZ[i] = anchor.z
    radX[i] = 0.24 + rng() * 0.48
    radY[i] = 0.14 + rng() * 0.28
    radZ[i] = 0.24 + rng() * 0.48
    freqX[i] = 1.15 + rng() * 0.85
    freqY[i] = 1.65 + rng() * 1.05
    freqZ[i] = 1.35 + rng() * 0.95
    phaseArr[i] = rng() * Math.PI * 2
  }

  root.add(
    mossyBoughAndKarstOutcrop,
    wildGiantCrescentComb,
    tayLogHiveStiltCradles,
    hollowedLogBeehives,
    thatchHiveRainCaps,
    wildflowerForagingBushes,
    beekeeperSmokerAndJarProps,
    animatedGhibliHoneybeeSwarm
  )

  const namedNodes: Record<string, THREE.Object3D> = {
    mossyBoughAndKarstOutcrop,
    wildGiantCrescentComb,
    tayLogHiveStiltCradles,
    hollowedLogBeehives,
    thatchHiveRainCaps,
    wildflowerForagingBushes,
    beekeeperSmokerAndJarProps,
    animatedGhibliHoneybeeSwarm,
  }

  const update = (_dt: number, elapsed: number): void => {
    for (let i = 0; i < beeCount; i++) {
      const ph = phaseArr[i]
      const fx = freqX[i]
      const fy = freqY[i]
      const fz = freqZ[i]
      const rx = radX[i]
      const ry = radY[i]
      const rz = radZ[i]

      const tx = elapsed * fx + ph
      const ty = elapsed * fy + ph * 1.7
      const tz = elapsed * fz + ph * 0.6

      _beePos.set(
        anchorX[i] + Math.sin(tx) * rx,
        anchorY[i] + Math.sin(ty) * ry,
        anchorZ[i] + Math.cos(tz) * rz
      )
      // Analytic C-infinity velocity tangent for silky heading alignment
      _beeVel.set(
        Math.cos(tx) * rx * fx,
        Math.cos(ty) * ry * fy * 0.45,
        -Math.sin(tz) * rz * fz
      )
      if (_beeVel.lengthSq() < 1e-6) _beeVel.set(0, 0, 1)
      else _beeVel.normalize()

      _beeQuat.setFromUnitVectors(_zForward, _beeVel)
      _beeMat4.compose(_beePos, _beeQuat, _beeScale)
      bodyInst.setMatrixAt(i, _beeMat4)

      // High-frequency fluttering translucent ivory wing pairs
      const flap = Math.sin(elapsed * 46.0 + ph * 5.0) * 0.72
      for (let side = -1; side <= 1; side += 2) {
        _wingOffset.set(side * 0.024, 0.018, 0.004).applyQuaternion(_beeQuat)
        _wingWorldPos.copy(_beePos).add(_wingOffset)
        _flapQuat.setFromAxisAngle(_xAxis, side * (0.45 + flap))
        _wingQuat.copy(_beeQuat).multiply(_flapQuat)
        _beeMat4.compose(_wingWorldPos, _wingQuat, _wingScale)
        if (side < 0) leftWingInst.setMatrixAt(i, _beeMat4)
        else rightWingInst.setMatrixAt(i, _beeMat4)
      }
    }
    bodyInst.instanceMatrix.needsUpdate = true
    leftWingInst.instanceMatrix.needsUpdate = true
    rightWingInst.instanceMatrix.needsUpdate = true
  }
  update(0.016, 0)

  return {
    spec: FOREST_BEEHIVE_AND_SWARM_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials: [combWaxMat],
    mode,
    beeCount,
    update,
  }
}
