import * as THREE from 'three'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'
import {
  createGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'

// ============================================================================
// Phase 3 ObjectSculptSpec Exports (1:1 mapped to sculpt_spec.json & child nodes)
// ============================================================================

const DISTILLERY_REF_PHOTOS = [
  'docs/na_hang_ghibli_refs/ruou_men_la_distillery/ref_01.jpg',
  'docs/na_hang_ghibli_refs/ruou_men_la_distillery/ref_02.jpg',
  'docs/na_hang_ghibli_refs/ruou_men_la_distillery/ref_03.jpg',
  'docs/na_hang_ghibli_refs/ruou_men_la_distillery/ref_04.jpg',
  'docs/na_hang_ghibli_refs/ruou_men_la_distillery/ref_05.jpg',
]

export const RUOU_MEN_LA_DISTILLERY_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'ruou_men_la_distillery',
  realWorldName:
    'Xưởng Nấu Rượu Ngô Men Lá Truyền Thống Na Hang (Artisanal Forest-Leaf Yeast Corn Wine Distillery)',
  boundsM: [14.0, 6.6, 11.0],
  topologyClasses: {
    dressedStonePlinthSkirt: 'lofted-embankment',
    tayPalmThatchWorkshopShed: 'sloped-prism',
    woodFiredTwinClayHearth: 'sloped-prism',
    twinChoGoDistillationStills: 'lathe-cylindrical',
    springBambooAqueductTrough: 'swept-channel',
    menLaBambooDryingRack: 'articulated-truss',
    yeastBallsAndCornCobs: 'instanced-repetition',
    chumSanhAgingCellarRow: 'lathe-cylindrical',
  },
  detailInventory: {
    dressedStonePlinthSkirt:
      'Battered dressed mountain-stone & compacted-earth plinth skirt (y = -4.2m .. +0.22m) with stepped green-slate flagstone threshold and cobbled hearth apron for zero-gap hillside seating',
    tayPalmThatchWorkshopShed:
      '6 lathe-turned dark ironwood columns (cột gỗ nghiến), mortised tie-beams, diagonal timber knee braces, layered palm-thatch pitched roof (mái cọ) with raised smoke-vent monitor ridge (lỗ thoát khói), and 4 warm amber nocturnal bamboo lanterns',
    woodFiredTwinClayHearth:
      'Sculpted red-clay & weathered brick twin-chamber wood-fired hearth (bếp lò đắp đất) with twin arched firebox portals revealing glowing orange-amber firewood embers & ash, rear brick flue stub, and stacked split oak logs (củi dẻ)',
    twinChoGoDistillationStills:
      'Twin 3-tier traditional distillation columns: hammered-copper bottom boiling cauldrons (nồi bung), tapered wooden stave steaming barrels (chõ gỗ) bound with braided bamboo hoops & clay-luted seams, flared top cold-water condensing pans (chậu ngưng tụ), and angled bamboo distillate spouts (vòi rượu tre) dripping into glazed terracotta receiving jars (chum hứng rượu)',
    springBambooAqueductTrough:
      'Elevated split-bamboo mountain spring aqueduct flume (ống máng tre dẫn nước suối) carried on 3 forked bamboo Y-posts, feeding cool spring water into both top condensing pans with a return overflow pipe and wooden cooling tub',
    menLaBambooDryingRack:
      '4-tier lashed-bamboo drying rack (giàn phơi nong tre) holding 6 circular woven bamboo trays (nong tre with radial weave CanvasTexture) filled with concentric rings of round ivory-cream bánh men lá yeast cakes and 20-herb forest leaf bundles',
    herbMortarAndCornBaskets:
      'Carved hardwood mortar & pestle plus lever foot-pestle (cối giã lá thuốc) alongside 3 woven bamboo baskets brimming with golden highland corn kernels (ngô nương hạt vàng)',
    rafterHangingCornBunches:
      '10 heavy bunches of golden-orange dried highland corn cobs (chùm ngô nương treo xà) tied by husks across horizontal bamboo rafter poles beneath the eaves',
    chumSanhAgingCellarRow:
      'Row of 9 lathe-turned glazed brown earthenware fermentation & aging jars (chum sành ủ rượu in 3 sizes) sealed with vibrant madder-red cloth caps tied with bamboo twine (vải đỏ buộc miệng chum) and diamond red calligraphy labels',
    tastingTableAndSignboard:
      "Rustic hardwood tasting table & twin benches with lathe-turned ceramic flagon (nậm rượu), 4 stoneware cups (chén sành), and hand-painted wooden fascia signboard reading 'RƯỢU NGÔ MEN LÁ NA HANG'",
    risingGhibliSteamPlumes:
      '18 soft matte gouache rising steam puffs curling upward from the twin chõ gỗ stills and roof smoke-vent monitor plus glistening distillate droplets animated via zero-GC update(dt, elapsed)',
  },
  unseenSidesNote:
    'Reference photos ref_01..ref_05 capture the steaming wooden chõ gỗ barrel seated in its wide boiling cauldron, angled bamboo distillate spout & receiving jar, wood-fired brick/clay hearth firebox, round white bánh men lá yeast balls on drying racks, earthenware chum sành fermentation cellar, and golden maize bunches hung from Tày rafters. Because open-sided Tày craft sheds are photographed primarily from the front courtyard and interior work bays, the 4-sided open post-and-beam palm-thatch shelter, rear mountain-spring bamboo aqueduct intake (-Z/+X flank), and deep battered stone plinth skirt (y = -4.2m .. +0.22m) are reconstructed using authentic Tày 3-bay axial timber symmetry so all 4 azimuths (0°/90°/180°/270°) read as a complete, lived-in hillside distillery.',
  referencePhotos: DISTILLERY_REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 34, elevationDeg: 18, distanceScale: 1.55 },
}

export const MEN_LA_JAR_CLUSTER_PROP_SCULPT_SPEC: ObjectSculptSpec = {
  objectId: 'men_la_jar_cluster_prop',
  realWorldName: 'Cụm Chum Sành Rượu Men Lá & Nong Phơi Bánh Men (Courtyard Craft Vignette)',
  boundsM: [3.2, 1.55, 2.6],
  topologyClasses: {
    stoneCourtyardSkirt: 'lofted-embankment',
    redClothChumSanhJars: 'lathe-cylindrical',
    tiltedNongBambooTrestle: 'articulated-truss',
    yeastCakeRing: 'instanced-repetition',
  },
  detailInventory: {
    stoneCourtyardSkirt:
      'Compact battered mountain-stone courtyard pad & slope skirt (3.2m x 2.6m, y = -2.8m .. +0.12m)',
    redClothChumSanhJars:
      '4 lathe-turned glazed brown chum sành wine jars in mixed sizes with vibrant madder-red cloth caps tied with bamboo twine and diamond red labels',
    tiltedNongBambooTrestle:
      'Cross-lashed timber & bamboo trestle supporting a sun-tilted circular woven nong tre tray filled with white bánh men lá yeast balls, forest herb sprigs, and a warm mini bamboo lantern',
  },
  unseenSidesNote:
    'All 4 chum sành aging jars, the cross-lashed bamboo trestle, and the battered courtyard stone skirt down to y = -2.8m are sculpted symmetrically in full 3D so the vignette seats cleanly on sloped village courtyards from any camera azimuth.',
  referencePhotos: DISTILLERY_REF_PHOTOS,
  heroCameraSpherical: { azimuthDeg: 32, elevationDeg: 20, distanceScale: 1.6 },
}

// ============================================================================
// Public Options & Result Interfaces
// ============================================================================

export interface RuouMenLaDistilleryOptions {
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
  worldX?: number
  worldZ?: number
}

export interface RuouMenLaDistilleryResult extends HeroObjectBuildResult {
  update: (dt: number, elapsed: number) => void
  dispose: () => void
}

export type MenLaJarClusterPropOptions = RuouMenLaDistilleryOptions

export interface MenLaJarClusterPropResult extends HeroObjectBuildResult {
  update: (dt: number, elapsed: number) => void
  dispose: () => void
}

// ============================================================================
// Zero-GC Module Scratch Objects & Procedural Gouache CanvasTextures
// ============================================================================

const _scratchDummy = new THREE.Object3D()
const _textureCache = new Map<string, THREE.Texture>()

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

function getCachedCanvasTexture(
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
    const fb = makeSolidFallbackTexture(fallbackHex)
    _textureCache.set(key, fb)
    return fb
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fb = makeSolidFallbackTexture(fallbackHex)
    _textureCache.set(key, fb)
    return fb
  }
  draw(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  if (repeatX > 1 || repeatY > 1) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(repeatX, repeatY)
  }
  tex.needsUpdate = true
  _textureCache.set(key, tex)
  return tex
}

function getNongTreRadialWeaveTexture(): THREE.Texture {
  return getCachedCanvasTexture('menla_nong_tre_v1', 256, 256, '#c8ae74', (ctx, w, h) => {
    const cx = w * 0.5
    const cy = h * 0.5
    ctx.fillStyle = '#c8ae74'
    ctx.fillRect(0, 0, w, h)
    // Herringbone bamboo splint background
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const odd = ((x >> 3) + (y >> 3)) & 1
        ctx.fillStyle = odd ? '#d5be87' : '#b4965b'
        ctx.fillRect(x, y, 7, 7)
      }
    }
    // Concentric woven rattan rings & radial bamboo ribs
    ctx.strokeStyle = '#8b6a3b'
    ctx.lineWidth = 2.2
    for (let r = 18; r < w * 0.48; r += 18) {
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.strokeStyle = '#9e7c47'
    ctx.lineWidth = 1.6
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + Math.cos(ang) * w * 0.49, cy + Math.sin(ang) * h * 0.49)
      ctx.stroke()
    }
  })
}

function getRedWineLabelTexture(): THREE.Texture {
  return getCachedCanvasTexture('menla_jar_label_v1', 128, 128, '#b9342b', (ctx, w, h) => {
    ctx.fillStyle = '#b9342b'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#e5be5c'
    ctx.lineWidth = 5
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.strokeStyle = '#f2e4c4'
    ctx.lineWidth = 2
    ctx.strokeRect(15, 15, w - 30, h - 30)
    // Stylized vertical calligraphy brush strokes ("MEN LÁ")
    ctx.fillStyle = '#241814'
    ctx.font = 'bold 26px serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('RƯỢU', w * 0.5, h * 0.38)
    ctx.fillStyle = '#f5e6c4'
    ctx.font = 'bold 20px serif'
    ctx.fillText('MEN LÁ', w * 0.5, h * 0.66)
  })
}

function getDistillerySignboardTexture(): THREE.Texture {
  return getCachedCanvasTexture('menla_signboard_v1', 512, 128, '#5a3a24', (ctx, w, h) => {
    ctx.fillStyle = '#533521'
    ctx.fillRect(0, 0, w, h)
    // Hand-planed horizontal timber grain
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(122,82,52,0.28)' : 'rgba(42,24,14,0.24)'
      ctx.fillRect(0, i * 7, w, 4)
    }
    ctx.strokeStyle = '#d8ae58'
    ctx.lineWidth = 5
    ctx.strokeRect(8, 8, w - 16, h - 16)
    // Tày brocade diamond end-motifs
    ctx.fillStyle = '#bd392e'
    for (const dx of [32, w - 32]) {
      ctx.beginPath()
      ctx.moveTo(dx, h * 0.26)
      ctx.lineTo(dx + 15, h * 0.5)
      ctx.lineTo(dx, h * 0.74)
      ctx.lineTo(dx - 15, h * 0.5)
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillStyle = '#f5ebd2'
    ctx.font = 'bold 28px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('RƯỢU NGÔ MEN LÁ NA HANG', w * 0.5, h * 0.43)
    ctx.fillStyle = '#e5be62'
    ctx.font = 'bold 16px Georgia, serif'
    ctx.fillText('Ủ MEN 20 VỊ LÁ RỪNG CỔ TRUYỀN', w * 0.5, h * 0.75)
  })
}

function getHearthEmberBedTexture(): THREE.Texture {
  return getCachedCanvasTexture('menla_hearth_embers_v1', 128, 128, '#e85d1a', (ctx, w, h) => {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.55, 8, w * 0.5, h * 0.5, w * 0.55)
    grad.addColorStop(0, '#ffd45e')
    grad.addColorStop(0.45, '#f0671f')
    grad.addColorStop(0.82, '#8c2814')
    grad.addColorStop(1, '#3b231c')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    const rng = mulberry32(9041)
    for (let i = 0; i < 36; i++) {
      const x = rng() * w
      const y = rng() * h
      ctx.fillStyle = rng() > 0.45 ? 'rgba(255,222,110,0.65)' : 'rgba(46,28,22,0.58)'
      ctx.beginPath()
      ctx.arc(x, y, 3 + rng() * 7, 0, Math.PI * 2)
      ctx.fill()
    }
  })
}

function getMountainStoneRiprapTexture(): THREE.Texture {
  return getCachedCanvasTexture(
    'menla_stone_riprap_v1',
    256,
    256,
    '#918a7d',
    (ctx, w, h) => {
      ctx.fillStyle = '#6c665c'
      ctx.fillRect(0, 0, w, h)
      const rng = mulberry32(4417)
      const rows = 6
      const rowH = h / rows
      for (let r = 0; r < rows; r++) {
        let x = (r % 2) * -18
        while (x < w) {
          const bw = 34 + rng() * 32
          const shade = rng()
          ctx.fillStyle = shade > 0.62 ? '#aba290' : shade > 0.28 ? '#8f887b' : '#7b786e'
          ctx.beginPath()
          ctx.roundRect(x + 2, r * rowH + 2, bw - 4, rowH - 4, 5)
          ctx.fill()
          if (rng() > 0.72) {
            ctx.fillStyle = 'rgba(79,121,66,0.28)'
            ctx.fillRect(x + 4, r * rowH + rowH - 9, bw - 8, 5)
          }
          x += bw
        }
      }
    },
    4,
    2
  )
}

// ============================================================================
// Pass 4 Ghibli Gouache Material Palette (roughness >= 0.76, metalness <= 0.06)
// ============================================================================

interface DistilleryMaterials {
  stoneRiprap: THREE.MeshStandardMaterial
  greenSlate: THREE.MeshStandardMaterial
  earthenFloor: THREE.MeshStandardMaterial
  ironwoodDark: THREE.MeshStandardMaterial
  warmTimber: THREE.MeshStandardMaterial
  palmThatchUpper: THREE.MeshStandardMaterial
  palmThatchLower: THREE.MeshStandardMaterial
  bambooCulm: THREE.MeshStandardMaterial
  bambooGreen: THREE.MeshStandardMaterial
  nongWeave: THREE.MeshStandardMaterial
  rattanCord: THREE.MeshStandardMaterial
  hearthClayBrick: THREE.MeshStandardMaterial
  sootFlue: THREE.MeshStandardMaterial
  woodAsh: THREE.MeshStandardMaterial
  hearthEmbers: THREE.MeshStandardMaterial
  hammeredCopper: THREE.MeshStandardMaterial
  choGoStaveWood: THREE.MeshStandardMaterial
  clayLuteSeal: THREE.MeshStandardMaterial
  coolSpringWater: THREE.MeshStandardMaterial
  chumSanhGlaze: THREE.MeshStandardMaterial
  madderRedCloth: THREE.MeshStandardMaterial
  redWineLabel: THREE.MeshStandardMaterial
  yeastBallIvory: THREE.MeshStandardMaterial
  forestHerbLeaf: THREE.MeshStandardMaterial
  goldenMaize: THREE.MeshStandardMaterial
  dryCornHusk: THREE.MeshStandardMaterial
  celadonCeramic: THREE.MeshStandardMaterial
  signboardWood: THREE.MeshStandardMaterial
  amberLantern: THREE.MeshStandardMaterial
  gouacheSteam: THREE.MeshStandardMaterial
  spiritDroplet: THREE.MeshStandardMaterial
  nocturnalMaterials: THREE.MeshStandardMaterial[]
}

function createDistilleryMaterials(sharedUniforms?: GhibliShaderUniforms): DistilleryMaterials {
  const mat = (
    color: string,
    roughness = 0.85,
    extra: Partial<Parameters<typeof createGhibliGouacheMaterial>[0]> = {}
  ): THREE.MeshStandardMaterial =>
    createGhibliGouacheMaterial({
      color,
      roughness: Math.max(0.76, roughness),
      metalness: Math.min(0.06, extra.metalness ?? 0.02),
      sharedUniforms,
      ...extra,
    })

  const hearthEmbers = mat('#e85f1c', 0.86, {
    map: getHearthEmberBedTexture(),
    emissive: '#ff6218',
    emissiveIntensity: 1.42,
    name: 'ruouMenLaHearthEmbers',
  })

  const amberLantern = mat(KAZUO_OGA_PALETTE.lanternAmber, 0.78, {
    emissive: '#ffad3b',
    emissiveIntensity: 1.24,
    name: 'ruouMenLaAmberLantern',
  })

  return {
    stoneRiprap: mat(KAZUO_OGA_PALETTE.buffLimestone, 0.91, {
      map: getMountainStoneRiprapTexture(),
      brushScale: 0.68,
    }),
    greenSlate: mat(KAZUO_OGA_PALETTE.slateIndigo, 0.86),
    earthenFloor: mat(KAZUO_OGA_PALETTE.ochreShoulder, 0.93, { brushScale: 0.76 }),
    ironwoodDark: mat(KAZUO_OGA_PALETTE.darkStiltTimber, 0.87),
    warmTimber: mat(KAZUO_OGA_PALETTE.warmTimber, 0.83),
    palmThatchUpper: mat(KAZUO_OGA_PALETTE.palmThatch, 0.92, { side: THREE.DoubleSide }),
    palmThatchLower: mat('#856e45', 0.93, { side: THREE.DoubleSide }),
    bambooCulm: mat(KAZUO_OGA_PALETTE.agedBamboo, 0.81),
    bambooGreen: mat(KAZUO_OGA_PALETTE.bambooJade, 0.8),
    nongWeave: mat('#d8c089', 0.86, {
      map: getNongTreRadialWeaveTexture(),
      side: THREE.DoubleSide,
    }),
    rattanCord: mat('#8e673a', 0.87),
    hearthClayBrick: mat('#a8533b', 0.9, { brushScale: 0.82 }),
    sootFlue: mat('#584d46', 0.92),
    woodAsh: mat('#9b958b', 0.94),
    hearthEmbers,
    hammeredCopper: mat('#a8643e', 0.77, { metalness: 0.06 }),
    choGoStaveWood: mat('#5c3d26', 0.86),
    clayLuteSeal: mat('#d7c7a7', 0.91),
    coolSpringWater: mat(KAZUO_OGA_PALETTE.waterShallowJade, 0.76, {
      transparent: true,
      opacity: 0.86,
    }),
    chumSanhGlaze: mat('#683f27', 0.77, { metalness: 0.04 }),
    madderRedCloth: mat('#bd3229', 0.84, { side: THREE.DoubleSide }),
    redWineLabel: mat('#ffffff', 0.83, {
      map: getRedWineLabelTexture(),
      side: THREE.DoubleSide,
    }),
    yeastBallIvory: mat('#f2ecdc', 0.88, { terminatorWarmth: 0.24 }),
    forestHerbLeaf: mat(KAZUO_OGA_PALETTE.richMoss, 0.83, { side: THREE.DoubleSide }),
    goldenMaize: mat('#e69524', 0.8, { terminatorWarmth: 0.26 }),
    dryCornHusk: mat('#dfd1a7', 0.87, { side: THREE.DoubleSide }),
    celadonCeramic: mat('#cdd8c8', 0.77),
    signboardWood: mat('#ffffff', 0.84, { map: getDistillerySignboardTexture() }),
    amberLantern,
    gouacheSteam: mat('#f7f4ec', 0.9, {
      transparent: true,
      opacity: 0.54,
      aerialPerspectiveScale: 0.5,
    }),
    spiritDroplet: mat('#eef7f5', 0.76, {
      transparent: true,
      opacity: 0.85,
    }),
    nocturnalMaterials: [hearthEmbers, amberLantern],
  }
}

// ============================================================================
// Pass 1 & 2: Lofted Battered Stone Plinth Skirt & Tày Palm-Thatch Workshop Shed
// ============================================================================

function createLoftedBatteredEmbankmentGeometry(
  topW: number,
  topD: number,
  botW: number,
  botD: number,
  yBot: number,
  yTop: number
): THREE.BufferGeometry {
  const tw = topW * 0.5
  const td = topD * 0.5
  const bw = botW * 0.5
  const bd = botD * 0.5
  // 8 corner points: 0..3 bottom CCW, 4..7 top CCW
  const pts = [
    [-bw, yBot, bd],
    [bw, yBot, bd],
    [bw, yBot, -bd],
    [-bw, yBot, -bd],
    [-tw, yTop, td],
    [tw, yTop, td],
    [tw, yTop, -td],
    [-tw, yTop, -td],
  ]
  const quads = [
    [0, 1, 5, 4], // +Z front
    [1, 2, 6, 5], // +X right
    [2, 3, 7, 6], // -Z rear
    [3, 0, 4, 7], // -X left
    [4, 5, 6, 7], // +Y top deck
  ]
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  let vBase = 0
  for (let q = 0; q < quads.length; q++) {
    const [a, b, c, d] = quads[q]
    for (const idx of [a, b, c, d]) {
      positions.push(pts[idx][0], pts[idx][1], pts[idx][2])
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1)
    indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3)
    vBase += 4
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function buildDressedStonePlinthSkirt(mats: DistilleryMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = 'dressedStonePlinthSkirt'

  // Battered mountain-stone plinth plunging to y = -4.20m for zero hillside floating
  const plinthMesh = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(13.6, 10.6, 15.3, 12.3, -4.2, 0.22),
    mats.stoneRiprap
  )
  plinthMesh.castShadow = true
  plinthMesh.receiveShadow = true
  group.add(plinthMesh)

  // Compacted workshop floor pad + cobbled sandstone hearth apron
  const floorPad = new THREE.Mesh(new THREE.BoxGeometry(13.1, 0.05, 10.1), mats.earthenFloor)
  floorPad.position.set(0, 0.225, 0)
  floorPad.receiveShadow = true
  group.add(floorPad)

  const hearthApron = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.05, 4.3), mats.greenSlate)
  hearthApron.position.set(-2.35, 0.235, -1.2)
  hearthApron.receiveShadow = true
  group.add(hearthApron)

  // Stepped green-slate front threshold (z = +5.25 .. +6.05) with deep stone cheek skirt
  const stepCheek = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(3.5, 0.95, 4.2, 1.45, -4.2, 0.04),
    mats.stoneRiprap
  )
  stepCheek.position.set(0, 0, 5.55)
  stepCheek.receiveShadow = true
  group.add(stepCheek)

  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(3.3 - s * 0.14, 0.08, 0.34),
      mats.greenSlate
    )
    step.position.set(0, 0.18 - s * 0.07, 5.26 + s * 0.28)
    step.castShadow = true
    step.receiveShadow = true
    group.add(step)
  }

  return group
}

function buildBambooLanternNode(mats: DistilleryMaterials, scale = 1.0): THREE.Group {
  const lantern = new THREE.Group()
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012 * scale, 0.012 * scale, 0.28 * scale, 6),
    mats.rattanCord
  )
  cord.position.y = -0.14 * scale
  lantern.add(cord)

  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11 * scale, 0.095 * scale, 0.28 * scale, 10),
    mats.amberLantern
  )
  core.position.y = -0.38 * scale
  lantern.add(core)

  for (const dy of [-0.24, -0.52]) {
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14 * scale, 0.14 * scale, 0.035 * scale, 10),
      mats.ironwoodDark
    )
    cap.position.y = dy * scale
    lantern.add(cap)
  }
  return lantern
}

function buildTayPalmThatchWorkshopShed(
  mats: DistilleryMaterials,
  lanternPivotsOut: THREE.Group[]
): THREE.Group {
  const group = new THREE.Group()
  group.name = 'tayPalmThatchWorkshopShed'

  // 6 lathe-turned dark ironwood columns (cột gỗ nghiến) + stone plinth pads + deep footings
  const colProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.165, 0),
    new THREE.Vector2(0.155, 0.9),
    new THREE.Vector2(0.145, 2.35),
    new THREE.Vector2(0.125, 2.68),
    new THREE.Vector2(0.15, 2.79),
    new THREE.Vector2(0, 2.79),
  ]
  const colGeo = new THREE.LatheGeometry(colProfile, 12)
  const padGeo = new THREE.CylinderGeometry(0.23, 0.28, 0.16, 8)
  const deepFootingGeo = new THREE.CylinderGeometry(0.15, 0.18, 4.4, 8)

  const colXs = [-5.6, 0.0, 5.6]
  const colZs = [-3.9, 3.9]
  for (const cx of colXs) {
    for (const cz of colZs) {
      const pad = new THREE.Mesh(padGeo, mats.greenSlate)
      pad.position.set(cx, 0.3, cz)
      pad.receiveShadow = true
      group.add(pad)

      const col = new THREE.Mesh(colGeo, mats.ironwoodDark)
      col.position.set(cx, 0.36, cz)
      col.castShadow = true
      col.receiveShadow = true
      group.add(col)

      const deepPost = new THREE.Mesh(deepFootingGeo, mats.ironwoodDark)
      deepPost.position.set(cx, -1.98, cz)
      group.add(deepPost)

      // Diagonal timber knee braces (kẻ bẩy) along X and Z
      for (const dirX of cx === 0 ? [-1, 1] : [cx < 0 ? 1 : -1]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.92), mats.warmTimber)
        brace.position.set(cx + dirX * 0.34, 2.74, cz)
        brace.rotation.y = Math.PI * 0.5
        brace.rotation.x = dirX * 0.78
        brace.castShadow = true
        group.add(brace)
      }
    }

    // Mortised transverse tie-beam (xà ngang) + king-post (trụ trốn) + gable rafters
    const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 8.6), mats.ironwoodDark)
    tieBeam.position.set(cx, 3.16, 0)
    tieBeam.castShadow = true
    group.add(tieBeam)

    const kingPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.42, 8), mats.ironwoodDark)
    kingPost.position.set(cx, 4.38, 0)
    kingPost.castShadow = true
    group.add(kingPost)
  }

  // Longitudinal wall-plates (xà dọc) & ridge pole (thượng lương)
  for (const pz of [-3.9, 0, 3.9]) {
    const py = pz === 0 ? 5.56 : 3.22
    const plate = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.16, 0.16), mats.ironwoodDark)
    plate.position.set(0, py, pz)
    plate.castShadow = true
    group.add(plate)
  }

  // Breathable low woven-bamboo wainscot half-screens on rear (-Z) and west (-X) bays
  const rearScreen = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.88, 0.05), mats.nongWeave)
  rearScreen.position.set(0, 0.74, -3.9)
  rearScreen.castShadow = true
  group.add(rearScreen)

  const westScreen = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.88, 7.6), mats.nongWeave)
  westScreen.position.set(-5.6, 0.74, 0)
  westScreen.castShadow = true
  group.add(westScreen)

  // Layered 33-deg pitched palm-thatch roof (mái cọ) built via sloped gable extrusion + 3 frond courses
  const pitchRad = (33 * Math.PI) / 180
  const roofShape = new THREE.Shape()
  roofShape.moveTo(-5.15, 3.05)
  roofShape.lineTo(0, 5.65)
  roofShape.lineTo(5.15, 3.05)
  roofShape.lineTo(4.92, 2.92)
  roofShape.lineTo(0, 5.42)
  roofShape.lineTo(-4.92, 2.92)
  roofShape.closePath()
  const roofUnderlayGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 13.7, bevelEnabled: false })
  roofUnderlayGeo.translate(0, 0, -6.85)
  roofUnderlayGeo.rotateY(Math.PI * 0.5)
  const roofUnderlay = new THREE.Mesh(roofUnderlayGeo, mats.palmThatchLower)
  roofUnderlay.castShadow = true
  roofUnderlay.receiveShadow = true
  group.add(roofUnderlay)

  for (const sideZ of [-1, 1]) {
    for (let tier = 0; tier < 3; tier++) {
      const zCenter = sideZ * (4.15 - tier * 1.48)
      const yCenter = 3.55 + tier * 0.78
      const course = new THREE.Mesh(
        new THREE.BoxGeometry(13.85 - tier * 0.12, 0.11, 2.05),
        tier % 2 === 0 ? mats.palmThatchUpper : mats.palmThatchLower
      )
      course.position.set(0, yCenter, zCenter)
      course.rotation.x = sideZ * pitchRad * 0.84
      course.castShadow = true
      course.receiveShadow = true
      group.add(course)
    }
    const eavePole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 13.9, 8), mats.bambooCulm)
    eavePole.rotation.z = Math.PI * 0.5
    eavePole.position.set(0, 2.96, sideZ * 5.05)
    group.add(eavePole)
  }

  // Raised smoke-vent monitor ridge (lỗ thoát khói, y = 5.55m .. 6.45m) above distillation bay
  const monitorX = -1.35
  for (const mx of [monitorX - 2.1, monitorX, monitorX + 2.1]) {
    for (const mz of [-0.62, 0.62]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.09), mats.ironwoodDark)
      strut.position.set(mx, 5.72, mz)
      group.add(strut)
    }
  }
  for (const sideZ of [-1, 1]) {
    const monSlope = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.09, 1.28), mats.palmThatchUpper)
    monSlope.position.set(monitorX, 6.18, sideZ * 0.52)
    monSlope.rotation.x = sideZ * 0.46
    monSlope.castShadow = true
    group.add(monSlope)
  }
  const monCrest = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5.0, 8), mats.bambooCulm)
  monCrest.rotation.z = Math.PI * 0.5
  monCrest.position.set(monitorX, 6.44, 0)
  group.add(monCrest)

  // 4 warm amber nocturnal bamboo lanterns at front & flank eaves
  const lanternCoords: [number, number, number][] = [
    [-2.85, 2.98, 4.65],
    [2.85, 2.98, 4.65],
    [-6.15, 2.98, 0.0],
    [6.15, 2.98, 0.0],
  ]
  for (const [lx, ly, lz] of lanternCoords) {
    const pivot = buildBambooLanternNode(mats, 1.0)
    pivot.position.set(lx, ly, lz)
    group.add(pivot)
    lanternPivotsOut.push(pivot)
  }

  return group
}

// ============================================================================
// Pass 3A: Twin Clay Wood-Fired Hearth, Chõ Gỗ Stills & Spring Bamboo Aqueduct
// ============================================================================

function buildWoodFiredTwinClayHearth(mats: DistilleryMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = 'woodFiredTwinClayHearth'

  const hx = -2.35
  const hz = -1.35

  // Sculpted battered red-clay & weathered brick twin hearth body (sloped-prism)
  const hearthBody = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(3.45, 1.72, 3.78, 2.02, 0.23, 0.96),
    mats.hearthClayBrick
  )
  hearthBody.position.set(hx, 0, hz)
  hearthBody.castShadow = true
  hearthBody.receiveShadow = true
  group.add(hearthBody)

  // Brick top coping rim
  const topSlab = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.06, 1.78), mats.sootFlue)
  topSlab.position.set(hx, 0.97, hz)
  topSlab.receiveShadow = true
  group.add(topSlab)

  // Twin arched firebox portals (+Z) with glowing orange-amber embers, ash & protruding logs
  const archGeo = new THREE.TorusGeometry(0.28, 0.065, 8, 14, Math.PI)
  const emberGeo = new THREE.CircleGeometry(0.3, 14)
  emberGeo.rotateX(-Math.PI * 0.5)

  for (const sx of [-3.15, -1.55]) {
    const arch = new THREE.Mesh(archGeo, mats.hearthClayBrick)
    arch.position.set(sx, 0.52, hz + 0.92)
    group.add(arch)

    const sootBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.36), mats.sootFlue)
    sootBack.position.set(sx, 0.46, hz + 0.72)
    group.add(sootBack)

    const emberBed = new THREE.Mesh(emberGeo, mats.hearthEmbers)
    emberBed.position.set(sx, 0.28, hz + 0.82)
    group.add(emberBed)

    const ashApron = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.03, 10), mats.woodAsh)
    ashApron.position.set(sx, 0.25, hz + 1.06)
    group.add(ashApron)

    // Protruding split oak fire-logs feeding into firebox
    for (let li = 0; li < 3; li++) {
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.048, 0.62, 7),
        li === 1 ? mats.sootFlue : mats.warmTimber
      )
      log.rotation.x = Math.PI * 0.47
      log.rotation.z = (li - 1) * 0.16
      log.position.set(sx + (li - 1) * 0.09, 0.31 + (li % 2) * 0.04, hz + 1.02)
      log.castShadow = true
      group.add(log)
    }
  }

  // Rear soot-stained brick chimney flue stub + terracotta rain hood
  const flueShaft = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(0.46, 0.42, 0.62, 0.56, 0.23, 2.42),
    mats.sootFlue
  )
  flueShaft.position.set(hx, 0, hz - 1.02)
  flueShaft.castShadow = true
  group.add(flueShaft)

  const flueCap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.22, 4), mats.hearthClayBrick)
  flueCap.rotation.y = Math.PI * 0.25
  flueCap.position.set(hx, 2.58, hz - 1.02)
  group.add(flueCap)

  // Stacked split oak firewood crib (củi dẻ) beside hearth (-X)
  const cribX = -4.65
  for (const postDz of [-0.46, 0.46]) {
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.86, 6), mats.ironwoodDark)
    stake.position.set(cribX, 0.65, hz + postDz)
    group.add(stake)
  }
  const logGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.84, 7)
  logGeo.rotateZ(Math.PI * 0.5)
  for (let row = 0; row < 4; row++) {
    const cols = 4 - (row % 2)
    for (let col = 0; col < cols; col++) {
      const log = new THREE.Mesh(logGeo, row % 2 === 0 ? mats.warmTimber : mats.ironwoodDark)
      log.position.set(
        cribX,
        0.3 + row * 0.105,
        hz - ((cols - 1) * 0.12) * 0.5 + col * 0.12
      )
      log.castShadow = true
      group.add(log)
    }
  }

  return group
}

function buildTwinChoGoDistillationStills(mats: DistilleryMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = 'twinChoGoDistillationStills'

  // Tier 1: Hammered-copper bottom boiling cauldron (nồi bung)
  const cauldronGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.44, 0),
      new THREE.Vector2(0.56, 0.18),
      new THREE.Vector2(0.53, 0.34),
      new THREE.Vector2(0.59, 0.39),
      new THREE.Vector2(0.46, 0.39),
    ],
    18
  )

  // Tier 2: Tapered dark-timber stave steaming barrel (chõ gỗ)
  const choGoGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.39, 0),
      new THREE.Vector2(0.42, 0.02),
      new THREE.Vector2(0.45, 0.44),
      new THREE.Vector2(0.47, 0.84),
      new THREE.Vector2(0.43, 0.85),
      new THREE.Vector2(0.40, 0.44),
    ],
    18
  )

  // Tier 3: Flared cold-water condensing pan (chậu ngưng tụ)
  const condenserPanGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.36, 0.03),
      new THREE.Vector2(0.53, 0.24),
      new THREE.Vector2(0.56, 0.28),
      new THREE.Vector2(0.51, 0.28),
      new THREE.Vector2(0.34, 0.06),
      new THREE.Vector2(0, 0.05),
    ],
    18
  )

  // Receiving terracotta jar (chum hứng rượu)
  const recvJarGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.15, 0),
      new THREE.Vector2(0.22, 0.22),
      new THREE.Vector2(0.19, 0.42),
      new THREE.Vector2(0.12, 0.50),
      new THREE.Vector2(0.145, 0.55),
      new THREE.Vector2(0.11, 0.55),
    ],
    16
  )

  const hz = -1.35
  for (const sx of [-3.15, -1.55]) {
    const stillUnit = new THREE.Group()
    stillUnit.position.set(sx, 0, hz)

    const cauldron = new THREE.Mesh(cauldronGeo, mats.hammeredCopper)
    cauldron.position.y = 0.92
    cauldron.castShadow = true
    stillUnit.add(cauldron)

    for (const sideX of [-1, 1]) {
      const handle = new THREE.Mesh(
        new THREE.TorusGeometry(0.075, 0.016, 6, 12, Math.PI),
        mats.ironwoodDark
      )
      handle.position.set(sideX * 0.56, 1.24, 0)
      handle.rotation.z = -sideX * 0.65
      stillUnit.add(handle)
    }

    // Clay-luted steam seal collar (vòng trát cám / đất sét)
    const lowerSeal = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.038, 8, 20), mats.clayLuteSeal)
    lowerSeal.rotation.x = Math.PI * 0.5
    lowerSeal.position.y = 1.29
    stillUnit.add(lowerSeal)

    // Wooden stave chõ gỗ barrel + vertical stave seam ribs + 3 braided bamboo hoops
    const choGo = new THREE.Mesh(choGoGeo, mats.choGoStaveWood)
    choGo.position.y = 1.28
    choGo.castShadow = true
    stillUnit.add(choGo)

    for (let st = 0; st < 12; st++) {
      const ang = (st / 12) * Math.PI * 2
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.82, 0.022), mats.ironwoodDark)
      rib.position.set(Math.cos(ang) * 0.448, 1.69, Math.sin(ang) * 0.448)
      rib.rotation.y = -ang
      stillUnit.add(rib)
    }

    for (const [hy, hr] of [
      [1.42, 0.435],
      [1.70, 0.455],
      [1.98, 0.468],
    ]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(hr, 0.02, 7, 22), mats.bambooCulm)
      hoop.rotation.x = Math.PI * 0.5
      hoop.position.y = hy
      stillUnit.add(hoop)
    }

    const upperSeal = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.03, 7, 20), mats.clayLuteSeal)
    upperSeal.rotation.x = Math.PI * 0.5
    upperSeal.position.y = 2.11
    stillUnit.add(upperSeal)

    // Top cold-water condensing pan + cool spring water surface disk
    const pan = new THREE.Mesh(condenserPanGeo, mats.hammeredCopper)
    pan.position.y = 2.08
    pan.castShadow = true
    stillUnit.add(pan)

    const waterDisk = new THREE.Mesh(new THREE.CircleGeometry(0.49, 16), mats.coolSpringWater)
    waterDisk.rotation.x = -Math.PI * 0.5
    waterDisk.position.y = 2.31
    stillUnit.add(waterDisk)

    // Angled bamboo distillate spout (vòi rượu tre) dripping into glazed receiving jar
    const spoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.84, 0.42),
      new THREE.Vector3(0, 1.48, 0.92),
      new THREE.Vector3(0, 1.02, 1.34),
    ])
    const spout = new THREE.Mesh(
      new THREE.TubeGeometry(spoutCurve, 12, 0.028, 8, false),
      mats.bambooCulm
    )
    spout.castShadow = true
    stillUnit.add(spout)

    // Stone stool + glazed receiving jar + bamboo filter funnel at z = +1.37 (world z = +0.02)
    const jarPad = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.14, 10), mats.greenSlate)
    jarPad.position.set(0, 0.31, 1.37)
    stillUnit.add(jarPad)

    const recvJar = new THREE.Mesh(recvJarGeo, mats.chumSanhGlaze)
    recvJar.position.set(0, 0.38, 1.37)
    recvJar.castShadow = true
    stillUnit.add(recvJar)

    const funnel = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.12, 10, 1, true), mats.nongWeave)
    funnel.rotation.x = Math.PI
    funnel.position.set(0, 0.96, 1.37)
    stillUnit.add(funnel)

    group.add(stillUnit)
  }

  return group
}

function buildSpringBambooAqueductTrough(mats: DistilleryMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = 'springBambooAqueductTrough'

  // Swept bamboo aqueduct flume (ống máng tre dẫn nước suối) from rear hillside to both stills
  const flumeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-6.45, 2.88, -3.55),
    new THREE.Vector3(-4.75, 2.71, -2.35),
    new THREE.Vector3(-3.15, 2.54, -1.35),
    new THREE.Vector3(-1.35, 2.46, -1.35),
  ])
  const flumeMesh = new THREE.Mesh(
    new THREE.TubeGeometry(flumeCurve, 24, 0.068, 10, false),
    mats.bambooGreen
  )
  flumeMesh.castShadow = true
  group.add(flumeMesh)

  // Bamboo nodal rings along the flume
  for (let i = 1; i <= 7; i++) {
    const t = i / 8
    const pt = flumeCurve.getPoint(t)
    const tang = flumeCurve.getTangent(t)
    const nodeRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.014, 6, 12), mats.rattanCord)
    nodeRing.position.copy(pt)
    nodeRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tang)
    group.add(nodeRing)
  }

  // 3 forked bamboo Y-posts supporting the aqueduct flume
  for (const t of [0.1, 0.42, 0.74]) {
    const pt = flumeCurve.getPoint(t)
    const postH = pt.y - 0.22 - 0.18
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.058, postH, 8),
      mats.bambooCulm
    )
    stem.position.set(pt.x, 0.22 + postH * 0.5, pt.z)
    stem.castShadow = true
    group.add(stem)

    for (const forkSign of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.34, 7), mats.bambooCulm)
      prong.position.set(pt.x, pt.y - 0.08, pt.z + forkSign * 0.09)
      prong.rotation.x = forkSign * 0.46
      group.add(prong)
    }
  }

  // Twin feeder spigots pouring cool spring water into both condensing pans
  for (const [sx, sy] of [
    [-3.15, 2.52],
    [-1.55, 2.47],
  ]) {
    const spigot = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 7), mats.bambooCulm)
    spigot.position.set(sx, sy - 0.1, -1.35)
    group.add(spigot)

    const stream = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.02, sy - 2.3, 7),
      mats.coolSpringWater
    )
    stream.position.set(sx, 2.3 + (sy - 2.3) * 0.5, -1.35)
    group.add(stream)
  }

  // Return overflow bamboo pipe & hooped wooden cooling tub at (-0.32, 0.24, -1.55)
  const overflowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.05, 2.26, -1.35),
    new THREE.Vector3(-0.55, 1.65, -1.48),
    new THREE.Vector3(-0.34, 0.78, -1.55),
  ])
  const overflowPipe = new THREE.Mesh(
    new THREE.TubeGeometry(overflowCurve, 12, 0.032, 8, false),
    mats.bambooCulm
  )
  group.add(overflowPipe)

  const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.52, 14), mats.choGoStaveWood)
  tub.position.set(-0.32, 0.49, -1.55)
  tub.castShadow = true
  group.add(tub)

  const tubHoop = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.018, 6, 16), mats.bambooCulm)
  tubHoop.rotation.x = Math.PI * 0.5
  tubHoop.position.set(-0.32, 0.56, -1.55)
  group.add(tubHoop)

  const tubWater = new THREE.Mesh(new THREE.CircleGeometry(0.38, 14), mats.coolSpringWater)
  tubWater.rotation.x = -Math.PI * 0.5
  tubWater.position.set(-0.32, 0.76, -1.55)
  group.add(tubWater)

  return group
}

// ============================================================================
// Pass 3B: Yeast Rack, Herb Mortar, Corn Bunches, Chum Sành Cellar, Sign & Steam
// ============================================================================

function populateNongTrayYeastBalls(
  trayCenters: [number, number, number][],
  trayRadius: number,
  mats: DistilleryMaterials,
  rng: () => number
): THREE.InstancedMesh {
  const ringRadii = [0.0, trayRadius * 0.27, trayRadius * 0.54, trayRadius * 0.78]
  const ringCounts = [1, 6, 12, 18]
  const perTray = 37
  const total = trayCenters.length * perTray
  const ballGeo = new THREE.SphereGeometry(0.036, 9, 7)
  ballGeo.scale(1.06, 0.76, 1.04)
  const inst = new THREE.InstancedMesh(ballGeo, mats.yeastBallIvory, total)
  inst.castShadow = true
  let idx = 0
  for (const [cx, cy, cz] of trayCenters) {
    for (let rIdx = 0; rIdx < ringRadii.length; rIdx++) {
      const rad = ringRadii[rIdx]
      const cnt = ringCounts[rIdx]
      for (let k = 0; k < cnt; k++) {
        const ang = (k / cnt) * Math.PI * 2 + rIdx * 0.35
        const jitter = (rng() - 0.5) * 0.012
        _scratchDummy.position.set(
          cx + Math.cos(ang) * (rad + jitter),
          cy + 0.026,
          cz + Math.sin(ang) * (rad + jitter)
        )
        _scratchDummy.rotation.set(0, rng() * Math.PI, 0)
        const sc = 0.92 + rng() * 0.18
        _scratchDummy.scale.set(sc, sc, sc)
        _scratchDummy.updateMatrix()
        inst.setMatrixAt(idx++, _scratchDummy.matrix)
      }
    }
  }
  inst.instanceMatrix.needsUpdate = true
  return inst
}

function buildMenLaBambooDryingRack(mats: DistilleryMaterials, rng: () => number): THREE.Group {
  const group = new THREE.Group()
  group.name = 'menLaBambooDryingRack'

  const rx = 3.45
  const rz = 0.95
  // 4 corner bamboo posts + diagonal X-bracing (articulated-truss)
  for (const dx of [-1.18, 1.18]) {
    for (const dz of [-0.48, 0.48]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.046, 1.98, 8), mats.bambooCulm)
      post.position.set(rx + dx, 0.22 + 0.99, rz + dz)
      post.castShadow = true
      group.add(post)
    }
    const diag = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.12, 6), mats.bambooGreen)
    diag.position.set(rx + dx, 1.18, rz)
    diag.rotation.x = dx > 0 ? 0.46 : -0.46
    group.add(diag)
  }

  const tierYs = [0.58, 0.98, 1.38, 1.78]
  for (const ty of tierYs) {
    for (const dz of [-0.46, 0.46]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.52, 8), mats.bambooCulm)
      rail.rotation.z = Math.PI * 0.5
      rail.position.set(rx, ty, rz + dz)
      group.add(rail)
    }
  }

  // 6 circular woven nong tre trays across the 4 tiers + concentric bánh men lá yeast balls
  const traySpecs: [number, number, number][] = [
    [rx - 0.58, tierYs[0] + 0.03, rz],
    [rx + 0.58, tierYs[0] + 0.03, rz],
    [rx - 0.58, tierYs[1] + 0.03, rz],
    [rx + 0.58, tierYs[1] + 0.03, rz],
    [rx - 0.58, tierYs[2] + 0.03, rz],
    [rx + 0.58, tierYs[3] + 0.03, rz],
  ]
  const trayDiskGeo = new THREE.CylinderGeometry(0.45, 0.43, 0.024, 20)
  const trayRimGeo = new THREE.TorusGeometry(0.45, 0.022, 7, 22)
  trayRimGeo.rotateX(Math.PI * 0.5)

  for (const [tx, ty, tz] of traySpecs) {
    const disk = new THREE.Mesh(trayDiskGeo, mats.nongWeave)
    disk.position.set(tx, ty, tz)
    disk.castShadow = true
    disk.receiveShadow = true
    group.add(disk)

    const rim = new THREE.Mesh(trayRimGeo, mats.rattanCord)
    rim.position.set(tx, ty + 0.012, tz)
    group.add(rim)
  }

  const yeastInst = populateNongTrayYeastBalls(traySpecs, 0.41, mats, rng)
  yeastInst.name = 'yeastBallsInstanced'
  group.add(yeastInst)

  // 20-herb forest leaf bundles (bó lá thuốc rừng) on top tier & hanging from rack ends
  for (let hb = 0; hb < 5; hb++) {
    const bundle = new THREE.Group()
    bundle.position.set(rx + 0.35 + (hb - 2) * 0.18, tierYs[2] + 0.08, rz + (hb % 2) * 0.14 - 0.07)
    const leaves = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 1), mats.forestHerbLeaf)
    leaves.scale.set(1.35, 0.62, 0.95)
    bundle.add(leaves)
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 5, 10), mats.rattanCord)
    tie.rotation.y = Math.PI * 0.5
    bundle.add(tie)
    group.add(bundle)
  }

  return group
}

function buildHerbMortarAndCornBaskets(mats: DistilleryMaterials, rng: () => number): THREE.Group {
  const group = new THREE.Group()
  group.name = 'herbMortarAndCornBaskets'

  // Carved hardwood upright mortar (cối gỗ, ref_02) + hand pestle + lever foot-pestle
  const mortarGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.19, 0),
      new THREE.Vector2(0.16, 0.14),
      new THREE.Vector2(0.22, 0.48),
      new THREE.Vector2(0.24, 0.64),
      new THREE.Vector2(0.18, 0.64),
      new THREE.Vector2(0.14, 0.24),
      new THREE.Vector2(0, 0.22),
    ],
    14
  )
  const mortar = new THREE.Mesh(mortarGeo, mats.ironwoodDark)
  mortar.position.set(1.25, 0.23, 2.25)
  mortar.castShadow = true
  group.add(mortar)

  const pestle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.78, 8), mats.warmTimber)
  pestle.position.set(1.31, 0.76, 2.25)
  pestle.rotation.z = -0.24
  pestle.castShadow = true
  group.add(pestle)

  // Fulcrum post + horizontal lever beam for foot-pestle (cối giã lá thuốc)
  const fulcrum = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.18), mats.ironwoodDark)
  fulcrum.position.set(0.62, 0.44, 2.25)
  group.add(fulcrum)
  const leverBeam = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.075, 0.085), mats.warmTimber)
  leverBeam.position.set(0.76, 0.66, 2.25)
  leverBeam.rotation.z = 0.14
  leverBeam.castShadow = true
  group.add(leverBeam)

  // 3 flared woven bamboo baskets brimming with golden highland corn kernels (ref_01)
  const basketCoords: [number, number][] = [
    [-0.55, 2.55],
    [0.12, 2.78],
    [-0.18, 2.08],
  ]
  for (let bi = 0; bi < basketCoords.length; bi++) {
    const [bx, bz] = basketCoords[bi]
    const sc = 0.88 + (bi % 2) * 0.16
    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28 * sc, 0.19 * sc, 0.36 * sc, 14),
      mats.nongWeave
    )
    basket.position.set(bx, 0.23 + 0.18 * sc, bz)
    basket.castShadow = true
    group.add(basket)

    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(0.255 * sc, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      mats.goldenMaize
    )
    mound.scale.y = 0.55 + rng() * 0.12
    mound.position.set(bx, 0.23 + 0.31 * sc, bz)
    group.add(mound)
  }

  return group
}

function buildRafterHangingCornBunches(mats: DistilleryMaterials, rng: () => number): THREE.Group {
  const group = new THREE.Group()
  group.name = 'rafterHangingCornBunches'

  // Horizontal green-aged bamboo poles beneath front & east rafters
  const frontPole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 10.6, 8), mats.bambooGreen)
  frontPole.rotation.z = Math.PI * 0.5
  frontPole.position.set(0, 2.94, 3.88)
  group.add(frontPole)

  const bunchAnchors: [number, number, number][] = [
    [-4.6, 2.86, 3.88],
    [-3.65, 2.86, 3.88],
    [-2.7, 2.86, 3.88],
    [-1.75, 2.86, 3.88],
    [1.75, 2.86, 3.88],
    [2.7, 2.86, 3.88],
    [3.65, 2.86, 3.88],
    [4.6, 2.86, 3.88],
    [5.58, 2.86, -1.35],
    [5.58, 2.86, 1.35],
  ]

  const cobsPerBunch = 12
  const cobGeo = new THREE.CylinderGeometry(0.026, 0.036, 0.24, 7)
  const cobInst = new THREE.InstancedMesh(
    cobGeo,
    mats.goldenMaize,
    bunchAnchors.length * cobsPerBunch
  )
  cobInst.castShadow = true

  let cIdx = 0
  for (const [ax, ay, az] of bunchAnchors) {
    // Splayed pale dry corn husks crown (ref_05)
    const huskCrown = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.18, 7), mats.dryCornHusk)
    huskCrown.position.set(ax, ay + 0.04, az)
    group.add(huskCrown)

    for (let k = 0; k < cobsPerBunch; k++) {
      const ang = (k / cobsPerBunch) * Math.PI * 2 + rng() * 0.25
      const ring = k < 6 ? 0.065 : 0.105
      const drop = k < 6 ? -0.14 : -0.26
      _scratchDummy.position.set(ax + Math.cos(ang) * ring, ay + drop, az + Math.sin(ang) * ring)
      _scratchDummy.rotation.set(Math.sin(ang) * 0.28, -ang, -Math.cos(ang) * 0.28)
      _scratchDummy.scale.set(1, 0.92 + rng() * 0.2, 1)
      _scratchDummy.updateMatrix()
      cobInst.setMatrixAt(cIdx++, _scratchDummy.matrix)
    }
  }
  cobInst.instanceMatrix.needsUpdate = true
  group.add(cobInst)

  return group
}

function buildSingleChumSanhJar(
  heightM: number,
  radiusM: number,
  mats: DistilleryMaterials
): THREE.Group {
  const jarGroup = new THREE.Group()
  const bodyGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(radiusM * 0.62, 0),
      new THREE.Vector2(radiusM * 0.96, heightM * 0.38),
      new THREE.Vector2(radiusM, heightM * 0.64),
      new THREE.Vector2(radiusM * 0.72, heightM * 0.86),
      new THREE.Vector2(radiusM * 0.52, heightM * 0.95),
      new THREE.Vector2(radiusM * 0.58, heightM),
      new THREE.Vector2(0, heightM),
    ],
    16
  )
  const jarMesh = new THREE.Mesh(bodyGeo, mats.chumSanhGlaze)
  jarMesh.castShadow = true
  jarMesh.receiveShadow = true
  jarGroup.add(jarMesh)

  // Vibrant madder-red cloth cap draped over mouth + bamboo twine tie
  const capGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, heightM + 0.035),
      new THREE.Vector2(radiusM * 0.56, heightM + 0.025),
      new THREE.Vector2(radiusM * 0.64, heightM - 0.04),
      new THREE.Vector2(radiusM * 0.76, heightM - 0.13),
    ],
    14
  )
  const redCap = new THREE.Mesh(capGeo, mats.madderRedCloth)
  redCap.castShadow = true
  jarGroup.add(redCap)

  const twine = new THREE.Mesh(
    new THREE.TorusGeometry(radiusM * 0.57, 0.014, 6, 16),
    mats.bambooCulm
  )
  twine.rotation.x = Math.PI * 0.5
  twine.position.y = heightM - 0.045
  jarGroup.add(twine)

  // Diamond red calligraphy wine label on front belly (+Z)
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(radiusM * 0.62, radiusM * 0.62),
    mats.redWineLabel
  )
  label.position.set(0, heightM * 0.55, radiusM * 0.99)
  label.rotation.z = Math.PI * 0.25
  label.rotation.x = -0.12
  jarGroup.add(label)

  return jarGroup
}

function buildChumSanhAgingCellarRow(mats: DistilleryMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = 'chumSanhAgingCellarRow'

  // Timber sleeper planks along shaded rear-east cellar bay
  for (const rz of [-2.85, -1.95]) {
    const sleeper = new THREE.Mesh(new THREE.BoxGeometry(4.85, 0.05, 0.44), mats.warmTimber)
    sleeper.position.set(2.85, 0.255, rz)
    sleeper.receiveShadow = true
    group.add(sleeper)
  }

  // 9 lathe-turned glazed brown chum sành aging jars in 3 sizes
  const jarLayout: [number, number, number, number, number][] = [
    [0.75, -2.85, 0.9, 0.33, 0.12],
    [1.68, -2.85, 0.92, 0.34, -0.08],
    [2.62, -2.85, 0.88, 0.33, 0.05],
    [3.55, -2.85, 0.78, 0.29, -0.15],
    [4.42, -2.85, 0.76, 0.28, 0.18],
    [1.18, -1.95, 0.76, 0.29, -0.06],
    [2.12, -1.95, 0.74, 0.28, 0.14],
    [3.05, -1.95, 0.64, 0.25, -0.1],
    [3.92, -1.95, 0.62, 0.24, 0.09],
  ]

  for (const [jx, jz, jh, jr, rotY] of jarLayout) {
    const jar = buildSingleChumSanhJar(jh, jr, mats)
    jar.position.set(jx, 0.28, jz)
    jar.rotation.y = rotY
    group.add(jar)
  }

  return group
}

function buildTastingTableAndSignboard(mats: DistilleryMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = 'tastingTableAndSignboard'

  const tx = 3.25
  const tz = 3.25
  // Rustic hardwood tasting table + 4 mortised legs + twin benches
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.065, 0.78), mats.warmTimber)
  tableTop.position.set(tx, 0.94, tz)
  tableTop.castShadow = true
  tableTop.receiveShadow = true
  group.add(tableTop)

  for (const lx of [-0.66, 0.66]) {
    for (const lz of [-0.3, 0.3]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.7, 0.075), mats.ironwoodDark)
      leg.position.set(tx + lx, 0.58, tz + lz)
      leg.castShadow = true
      group.add(leg)
    }
  }

  for (const bz of [-0.62, 0.62]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.05, 0.28), mats.warmTimber)
    bench.position.set(tx, 0.64, tz + bz)
    bench.castShadow = true
    group.add(bench)
    for (const blx of [-0.54, 0.54]) {
      const bLeg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.22), mats.ironwoodDark)
      bLeg.position.set(tx + blx, 0.43, tz + bz)
      group.add(bLeg)
    }
  }

  // Woven serving tray + lathe-turned ceramic wine flagon (nậm rượu) + 4 stoneware cups
  const servingTray = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.02, 16), mats.nongWeave)
  servingTray.position.set(tx, 0.985, tz)
  group.add(servingTray)

  const flagonGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.065, 0),
      new THREE.Vector2(0.095, 0.09),
      new THREE.Vector2(0.032, 0.2),
      new THREE.Vector2(0.046, 0.27),
      new THREE.Vector2(0.025, 0.31),
      new THREE.Vector2(0, 0.31),
    ],
    14
  )
  const flagon = new THREE.Mesh(flagonGeo, mats.celadonCeramic)
  flagon.position.set(tx - 0.05, 0.995, tz - 0.02)
  flagon.castShadow = true
  group.add(flagon)

  const flagonTie = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 5, 12), mats.madderRedCloth)
  flagonTie.rotation.x = Math.PI * 0.5
  flagonTie.position.set(tx - 0.05, 1.2, tz - 0.02)
  group.add(flagonTie)

  const cupGeo = new THREE.CylinderGeometry(0.028, 0.02, 0.045, 10)
  for (let ci = 0; ci < 4; ci++) {
    const ca = (ci / 4) * Math.PI * 2 + 0.4
    const cup = new THREE.Mesh(cupGeo, mats.celadonCeramic)
    cup.position.set(tx + 0.06 + Math.cos(ca) * 0.1, 1.018, tz + Math.sin(ca) * 0.1)
    group.add(cup)
  }

  // Hand-painted carved wooden fascia signboard ('RƯỢU NGÔ MEN LÁ NA HANG')
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.68, 0.07), mats.ironwoodDark)
  signFrame.position.set(0, 3.18, 4.06)
  signFrame.castShadow = true
  group.add(signFrame)

  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(3.32, 0.56), mats.signboardWood)
  signFace.position.set(0, 3.18, 4.101)
  group.add(signFace)

  return group
}

function buildRisingGhibliSteamPlumes(
  mats: DistilleryMaterials,
  rng: () => number
): { group: THREE.Group; updateSteam: (dt: number, elapsed: number) => void } {
  const group = new THREE.Group()
  group.name = 'risingGhibliSteamPlumes'

  const steamCount = 18
  const puffGeo = new THREE.IcosahedronGeometry(0.16, 1)
  const steamInst = new THREE.InstancedMesh(puffGeo, mats.gouacheSteam, steamCount)
  steamInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  steamInst.frustumCulled = false
  group.add(steamInst)

  const baseX = new Float32Array(steamCount)
  const baseY = new Float32Array(steamCount)
  const baseZ = new Float32Array(steamCount)
  const spanY = new Float32Array(steamCount)
  const phase = new Float32Array(steamCount)
  const speed = new Float32Array(steamCount)

  for (let i = 0; i < steamCount; i++) {
    if (i < 6) {
      baseX[i] = -3.15
      baseY[i] = 2.34
      baseZ[i] = -1.35
      spanY[i] = 2.45
    } else if (i < 12) {
      baseX[i] = -1.55
      baseY[i] = 2.34
      baseZ[i] = -1.35
      spanY[i] = 2.45
    } else {
      baseX[i] = -2.35 + (i - 14.5) * 0.55
      baseY[i] = 5.95
      baseZ[i] = (rng() - 0.5) * 0.45
      spanY[i] = 1.45
    }
    phase[i] = (i % 6) / 6 + rng() * 0.08
    speed[i] = 0.24 + rng() * 0.08
  }

  // 6 glistening spirit & spring-water droplets
  const dropCount = 6
  const dropGeo = new THREE.SphereGeometry(0.018, 7, 6)
  dropGeo.scale(0.85, 1.45, 0.85)
  const dropInst = new THREE.InstancedMesh(dropGeo, mats.spiritDroplet, dropCount)
  dropInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  dropInst.frustumCulled = false
  group.add(dropInst)

  const dropAnchors: [number, number, number, number][] = [
    [-3.15, 1.02, 0.88, -0.01],
    [-3.15, 1.02, 0.88, -0.01],
    [-1.55, 1.02, 0.88, -0.01],
    [-1.55, 1.02, 0.88, -0.01],
    [-3.15, 2.44, 2.31, -1.35],
    [-1.55, 2.40, 2.31, -1.35],
  ]

  let driftAccum = 0
  const updateSteam = (dt: number, elapsed: number): void => {
    driftAccum += Math.max(0, Math.min(0.1, dt)) * 0.35
    for (let i = 0; i < steamCount; i++) {
      const u = (elapsed * speed[i] + phase[i]) % 1
      const curl = Math.sin(u * 6.283 + i * 1.3 + driftAccum) * (0.08 + u * 0.24)
      const swayZ = Math.cos(u * 4.71 + i * 0.9) * (0.06 + u * 0.18)
      const archEnvelope = Math.sin(u * Math.PI)
      const sc = (0.45 + u * 1.45) * (0.35 + 0.65 * archEnvelope)
      _scratchDummy.position.set(baseX[i] + curl, baseY[i] + u * spanY[i], baseZ[i] + swayZ)
      _scratchDummy.rotation.set(u * 1.2, u * 1.8 + i, 0)
      _scratchDummy.scale.set(sc, sc * 0.82, sc)
      _scratchDummy.updateMatrix()
      steamInst.setMatrixAt(i, _scratchDummy.matrix)
    }
    steamInst.instanceMatrix.needsUpdate = true

    for (let d = 0; d < dropCount; d++) {
      const [dx, yTop, yBot, dz] = dropAnchors[d]
      const du = (elapsed * 1.45 + d * 0.5) % 1
      const fallY = yTop - du * du * (yTop - yBot)
      const dScale = 0.75 + 0.35 * Math.sin(du * Math.PI)
      _scratchDummy.position.set(dx, fallY, dz)
      _scratchDummy.rotation.set(0, 0, 0)
      _scratchDummy.scale.set(dScale, dScale, dScale)
      _scratchDummy.updateMatrix()
      dropInst.setMatrixAt(d, _scratchDummy.matrix)
    }
    dropInst.instanceMatrix.needsUpdate = true
  }

  return { group, updateSteam }
}

function disposeObjectGroup(root: THREE.Group): void {
  const seenGeos = new Set<THREE.BufferGeometry>()
  const seenMats = new Set<THREE.Material>()
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !seenGeos.has(obj.geometry)) {
        seenGeos.add(obj.geometry)
        obj.geometry.dispose()
      }
      const mList = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mList) {
        if (m && !seenMats.has(m)) {
          seenMats.add(m)
          m.dispose()
        }
      }
    }
  })
}

// ============================================================================
// Public Hero & Courtyard Prop Builders
// ============================================================================

export function createRuouMenLaDistilleryGroup(
  options: RuouMenLaDistilleryOptions = {}
): RuouMenLaDistilleryResult {
  const rng = mulberry32(options.seed ?? 20260918)
  const mats = createDistilleryMaterials(options.sharedUniforms)
  const worldX = options.worldX ?? 0
  const worldZ = options.worldZ ?? 0

  const root = new THREE.Group()
  root.name = 'ruou_men_la_distillery'

  const lanternPivots: THREE.Group[] = []
  const dressedStonePlinthSkirt = buildDressedStonePlinthSkirt(mats)
  const tayPalmThatchWorkshopShed = buildTayPalmThatchWorkshopShed(mats, lanternPivots)
  const woodFiredTwinClayHearth = buildWoodFiredTwinClayHearth(mats)
  const twinChoGoDistillationStills = buildTwinChoGoDistillationStills(mats)
  const springBambooAqueductTrough = buildSpringBambooAqueductTrough(mats)
  const menLaBambooDryingRack = buildMenLaBambooDryingRack(mats, rng)
  const herbMortarAndCornBaskets = buildHerbMortarAndCornBaskets(mats, rng)
  const rafterHangingCornBunches = buildRafterHangingCornBunches(mats, rng)
  const chumSanhAgingCellarRow = buildChumSanhAgingCellarRow(mats)
  const tastingTableAndSignboard = buildTastingTableAndSignboard(mats)
  const { group: risingGhibliSteamPlumes, updateSteam } = buildRisingGhibliSteamPlumes(mats, rng)

  const doorwaySocket = new THREE.Object3D()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(0, 0.22, 5.25)

  const tastingSocket = new THREE.Object3D()
  tastingSocket.name = 'tastingSocket'
  tastingSocket.position.set(3.25, 0.22, 4.25)

  root.add(
    dressedStonePlinthSkirt,
    tayPalmThatchWorkshopShed,
    woodFiredTwinClayHearth,
    twinChoGoDistillationStills,
    springBambooAqueductTrough,
    menLaBambooDryingRack,
    herbMortarAndCornBaskets,
    rafterHangingCornBunches,
    chumSanhAgingCellarRow,
    tastingTableAndSignboard,
    risingGhibliSteamPlumes,
    doorwaySocket,
    tastingSocket
  )

  const namedNodes: Record<string, THREE.Object3D> = {
    dressedStonePlinthSkirt,
    tayPalmThatchWorkshopShed,
    woodFiredTwinClayHearth,
    twinChoGoDistillationStills,
    springBambooAqueductTrough,
    menLaBambooDryingRack,
    herbMortarAndCornBaskets,
    rafterHangingCornBunches,
    chumSanhAgingCellarRow,
    tastingTableAndSignboard,
    risingGhibliSteamPlumes,
    doorwaySocket,
    tastingSocket,
  }

  let swayX = 0
  let swayZ = 0
  const update = (dt: number, elapsed: number): void => {
    updateSteam(dt, elapsed)
    const gust = sampleTravelingWindGust(worldX, worldZ, elapsed)
    const damp = 1.0 - Math.exp(-7.0 * Math.max(0.001, Math.min(0.1, dt)))
    swayX += (Math.sin(elapsed * 2.1) * 0.08 * gust - swayX) * damp
    swayZ += (Math.cos(elapsed * 1.7) * 0.11 * gust - swayZ) * damp
    for (let i = 0; i < lanternPivots.length; i++) {
      const sign = i % 2 === 0 ? 1 : -0.85
      lanternPivots[i].rotation.x = swayX * sign
      lanternPivots[i].rotation.z = swayZ * sign
    }
  }
  update(0.016, 0)

  return {
    spec: RUOU_MEN_LA_DISTILLERY_SCULPT_SPEC,
    group: root,
    namedNodes,
    nocturnalMaterials: mats.nocturnalMaterials,
    update,
    dispose: () => disposeObjectGroup(root),
  }
}

export function createMenLaJarClusterPropGroup(
  options: MenLaJarClusterPropOptions = {}
): MenLaJarClusterPropResult {
  const rng = mulberry32(options.seed ?? 20261004)
  const mats = createDistilleryMaterials(options.sharedUniforms)
  const worldX = options.worldX ?? 0
  const worldZ = options.worldZ ?? 0

  const root = new THREE.Group()
  root.name = 'men_la_jar_cluster_prop'

  // 1. Stone courtyard pad & deep hillside skirt (3.2m x 2.6m, y = -2.8m .. +0.12m)
  const stoneCourtyardSkirt = new THREE.Group()
  stoneCourtyardSkirt.name = 'stoneCourtyardSkirt'
  const skirtMesh = new THREE.Mesh(
    createLoftedBatteredEmbankmentGeometry(3.05, 2.45, 3.55, 2.95, -2.8, 0.12),
    mats.stoneRiprap
  )
  skirtMesh.castShadow = true
  skirtMesh.receiveShadow = true
  stoneCourtyardSkirt.add(skirtMesh)
  const slateTop = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.04, 2.25), mats.greenSlate)
  slateTop.position.y = 0.13
  slateTop.receiveShadow = true
  stoneCourtyardSkirt.add(slateTop)

  // 2. 4 red-cloth chum sành aging jars in mixed sizes
  const redClothChumSanhJars = new THREE.Group()
  redClothChumSanhJars.name = 'redClothChumSanhJars'
  const clusterJars: [number, number, number, number, number][] = [
    [-0.86, -0.42, 0.86, 0.32, 0.2],
    [-0.18, -0.52, 0.74, 0.28, -0.14],
    [-0.95, 0.34, 0.66, 0.25, 0.38],
    [-0.32, 0.28, 0.56, 0.22, -0.05],
  ]
  for (const [jx, jz, jh, jr, ry] of clusterJars) {
    const jar = buildSingleChumSanhJar(jh, jr, mats)
    jar.position.set(jx, 0.15, jz)
    jar.rotation.y = ry
    redClothChumSanhJars.add(jar)
  }

  // 3. Sun-tilted nong tre yeast tray on cross-lashed bamboo trestle + mini lantern
  const tiltedNongBambooTrestle = new THREE.Group()
  tiltedNongBambooTrestle.name = 'tiltedNongBambooTrestle'
  const tx = 0.68
  const tz = 0.05
  for (const dx of [-0.38, 0.38]) {
    for (const signZ of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.92, 7), mats.bambooCulm)
      leg.position.set(tx + dx, 0.54, tz + signZ * 0.2)
      leg.rotation.x = signZ * 0.34
      leg.castShadow = true
      tiltedNongBambooTrestle.add(leg)
    }
  }
  const trayPivot = new THREE.Group()
  trayPivot.position.set(tx, 0.88, tz)
  trayPivot.rotation.x = 0.34
  const nongDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.44, 0.024, 20), mats.nongWeave)
  nongDisk.castShadow = true
  trayPivot.add(nongDisk)
  const nongRim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.022, 7, 22), mats.rattanCord)
  nongRim.rotation.x = Math.PI * 0.5
  trayPivot.add(nongRim)
  const yeastCakeRing = populateNongTrayYeastBalls([[0, 0.01, 0]], 0.41, mats, rng)
  yeastCakeRing.name = 'yeastCakeRing'
  trayPivot.add(yeastCakeRing)
  for (let hs = 0; hs < 3; hs++) {
    const ha = (hs / 3) * Math.PI * 2 + 0.5
    const herbSprig = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.068, 1),
      mats.forestHerbLeaf
    )
    herbSprig.scale.set(1.4, 0.48, 0.85)
    herbSprig.position.set(Math.cos(ha) * 0.24, 0.048, Math.sin(ha) * 0.24)
    herbSprig.rotation.y = -ha
    trayPivot.add(herbSprig)
  }
  tiltedNongBambooTrestle.add(trayPivot)

  const lanternPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.038, 1.42, 7),
    mats.bambooGreen
  )
  lanternPost.position.set(1.18, 0.84, -0.62)
  lanternPost.castShadow = true
  tiltedNongBambooTrestle.add(lanternPost)
  const miniLantern = buildBambooLanternNode(mats, 0.76)
  miniLantern.position.set(1.06, 1.52, -0.52)
  tiltedNongBambooTrestle.add(miniLantern)

  root.add(stoneCourtyardSkirt, redClothChumSanhJars, tiltedNongBambooTrestle)

  let lSway = 0
  const update = (dt: number, elapsed: number): void => {
    const gust = sampleTravelingWindGust(worldX, worldZ, elapsed)
    const damp = 1.0 - Math.exp(-7.0 * Math.max(0.001, Math.min(0.1, dt)))
    lSway += (Math.sin(elapsed * 2.3) * 0.12 * gust - lSway) * damp
    miniLantern.rotation.z = lSway
  }
  update(0.016, 0)

  return {
    spec: MEN_LA_JAR_CLUSTER_PROP_SCULPT_SPEC,
    group: root,
    namedNodes: {
      stoneCourtyardSkirt,
      redClothChumSanhJars,
      tiltedNongBambooTrestle,
      yeastCakeRing,
    },
    nocturnalMaterials: [mats.amberLantern],
    update,
    dispose: () => disposeObjectGroup(root),
  }
}
