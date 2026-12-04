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
import {
  disposeHydratedGlbClone,
  findGlbNodeByName,
  getSharedGlbAssetRegistry,
  mountGlbNodeAtPivot,
  type SharedGlbAssetRegistry,
} from '../SharedGlbAssetRegistry'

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
  glbRegistry?: SharedGlbAssetRegistry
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
  ironwoodDark: THREE.MeshStandardMaterial
  bambooCulm: THREE.MeshStandardMaterial
  bambooGreen: THREE.MeshStandardMaterial
  nongWeave: THREE.MeshStandardMaterial
  rattanCord: THREE.MeshStandardMaterial
  chumSanhGlaze: THREE.MeshStandardMaterial
  madderRedCloth: THREE.MeshStandardMaterial
  redWineLabel: THREE.MeshStandardMaterial
  yeastBallIvory: THREE.MeshStandardMaterial
  forestHerbLeaf: THREE.MeshStandardMaterial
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
    ironwoodDark: mat(KAZUO_OGA_PALETTE.darkStiltTimber, 0.87),
    bambooCulm: mat(KAZUO_OGA_PALETTE.agedBamboo, 0.81),
    bambooGreen: mat(KAZUO_OGA_PALETTE.bambooJade, 0.8),
    nongWeave: mat('#d8c089', 0.86, {
      map: getNongTreRadialWeaveTexture(),
      side: THREE.DoubleSide,
    }),
    rattanCord: mat('#8e673a', 0.87),
    chumSanhGlaze: mat('#683f27', 0.77, { metalness: 0.04 }),
    madderRedCloth: mat('#bd3229', 0.84, { side: THREE.DoubleSide }),
    redWineLabel: mat('#ffffff', 0.83, {
      map: getRedWineLabelTexture(),
      side: THREE.DoubleSide,
    }),
    yeastBallIvory: mat('#f2ecdc', 0.88, { terminatorWarmth: 0.24 }),
    forestHerbLeaf: mat(KAZUO_OGA_PALETTE.richMoss, 0.83, { side: THREE.DoubleSide }),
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
    nocturnalMaterials: [amberLantern],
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
  root.userData.__distilleryDisposed = true
  const cl = root.userData.__distilleryGlbClone as THREE.Object3D | undefined
  if (cl) {
    disposeHydratedGlbClone(cl)
    root.userData.__distilleryGlbClone = undefined
  }
  const seenGeos = new Set<THREE.BufferGeometry>()
  const seenMats = new Set<THREE.Material>()
  root.traverse((obj) => {
    let cur: THREE.Object3D | null = obj
    let isShared = false
    while (cur) {
      if (cur.userData?.__ghibliSharedPrototypeClone || cur.userData?.__ghibliHydratedNode) {
        isShared = true
        break
      }
      cur = cur.parent
    }
    if (isShared) return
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

  const namedNodes: Record<string, THREE.Object3D> = {}
  const registerShell = (name: string): THREE.Group => {
    const g = new THREE.Group()
    g.name = name
    namedNodes[name] = g
    root.add(g)
    return g
  }

  // Synchronous named node shells matching `RUOU_MEN_LA_DISTILLERY_SCULPT_SPEC`
  registerShell('dressedStonePlinthSkirt')
  registerShell('tayPalmThatchWorkshopShed')
  registerShell('woodFiredTwinClayHearth')
  registerShell('twinChoGoDistillationStills')
  registerShell('springBambooAqueductTrough')
  registerShell('menLaBambooDryingRack')
  registerShell('herbMortarAndCornBaskets')
  registerShell('rafterHangingCornBunches')
  registerShell('chumSanhAgingCellarRow')
  registerShell('tastingTableAndSignboard')

  const monitorRoofPivot = registerShell('Cutaway_MonitorThatchRoof')
  monitorRoofPivot.position.set(0, 5.72, 0)

  const steamEmitter0 = new THREE.Object3D()
  steamEmitter0.name = 'SteamEmitterSocket_0'
  steamEmitter0.position.set(-3.15, 2.58, -1.35)
  root.add(steamEmitter0)
  namedNodes.SteamEmitterSocket_0 = steamEmitter0

  const steamEmitter1 = new THREE.Object3D()
  steamEmitter1.name = 'SteamEmitterSocket_1'
  steamEmitter1.position.set(-1.55, 2.58, -1.35)
  root.add(steamEmitter1)
  namedNodes.SteamEmitterSocket_1 = steamEmitter1

  const lanternPivot0 = new THREE.Group()
  lanternPivot0.name = 'LanternPivot_0'
  lanternPivot0.position.set(-2.85, 3.12, 4.10)
  root.add(lanternPivot0)
  namedNodes.LanternPivot_0 = lanternPivot0

  const lanternPivot1 = new THREE.Group()
  lanternPivot1.name = 'LanternPivot_1'
  lanternPivot1.position.set(2.85, 3.12, 4.10)
  root.add(lanternPivot1)
  namedNodes.LanternPivot_1 = lanternPivot1

  const lanternPivots: THREE.Group[] = [lanternPivot0, lanternPivot1]

  const { group: risingGhibliSteamPlumes, updateSteam } = buildRisingGhibliSteamPlumes(mats, rng)
  root.add(risingGhibliSteamPlumes)
  namedNodes.risingGhibliSteamPlumes = risingGhibliSteamPlumes

  const doorwaySocket = new THREE.Object3D()
  doorwaySocket.name = 'doorwaySocket'
  doorwaySocket.position.set(0, 0.48, 4.65)
  root.add(doorwaySocket)
  namedNodes.doorwaySocket = doorwaySocket

  const tastingSocket = new THREE.Object3D()
  tastingSocket.name = 'tastingSocket'
  tastingSocket.position.set(3.25, 0.48, 4.10)
  root.add(tastingSocket)
  namedNodes.tastingSocket = tastingSocket

  root.userData.__distilleryDisposed = false
  root.userData.__distilleryHydrated = false

  // Async M2 `.glb` hydration onto synchronous pivots & sockets
  const registry = options.glbRegistry ?? getSharedGlbAssetRegistry(options.sharedUniforms)
  const hydrationPromise = registry
    .hydratePrototypeClone('ruou_men_la_distillery.glb')
    .then((glbRoot) => {
      if (!glbRoot) return null
      if (root.userData.__distilleryDisposed) {
        disposeHydratedGlbClone(glbRoot)
        return null
      }

      mountGlbNodeAtPivot(
        findGlbNodeByName(glbRoot, 'Cutaway_MonitorThatchRoof'),
        monitorRoofPivot
      )
      mountGlbNodeAtPivot(findGlbNodeByName(glbRoot, 'LanternPivot_0'), lanternPivot0)
      mountGlbNodeAtPivot(findGlbNodeByName(glbRoot, 'LanternPivot_1'), lanternPivot1)

      const glbDoorway = findGlbNodeByName(glbRoot, 'DoorwaySocket')
      if (glbDoorway) {
        doorwaySocket.position.copy(glbDoorway.position)
        glbDoorway.removeFromParent()
      }
      const glbTasting = findGlbNodeByName(glbRoot, 'TastingSocket')
      if (glbTasting) {
        tastingSocket.position.copy(glbTasting.position)
        glbTasting.removeFromParent()
      }
      const glbSteam0 = findGlbNodeByName(glbRoot, 'SteamEmitterSocket_0')
      if (glbSteam0) {
        steamEmitter0.position.copy(glbSteam0.position)
        glbSteam0.removeFromParent()
      }
      const glbSteam1 = findGlbNodeByName(glbRoot, 'SteamEmitterSocket_1')
      if (glbSteam1) {
        steamEmitter1.position.copy(glbSteam1.position)
        glbSteam1.removeFromParent()
      }

      glbRoot.name = 'RuouMenLaDistilleryGlbShell'
      root.add(glbRoot)
      root.userData.__distilleryGlbClone = glbRoot
      root.userData.__distilleryHydrated = true
      return glbRoot
    })
    .catch(() => null)
  root.userData.__glbHydrationPromise = hydrationPromise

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
