import * as THREE from 'three'
import {
  createGhibliGouacheMaterial,
  enforceGhibliGouacheMaterial,
  sampleTravelingWindGust,
  type GhibliShaderUniforms,
} from '../GhibliMaterials'
import {
  KAZUO_OGA_PALETTE,
  type HeroObjectBuildResult,
  type ObjectSculptSpec,
} from '../contracts'

// ============================================================================
// ObjectSculptSpec Export (1:1 mapped to sculpt_spec.json & named child groups)
// ============================================================================

export const NAHANG_FAUNA_SHOWCASE_SPEC: ObjectSculptSpec = {
  objectId: 'nahang_poultry_egret_fauna',
  realWorldName:
    'Đàn Gà Bản, Vịt Bầu Suối, Cò Trắng Sông Gâm, Cá Lăng & Bướm Phượng Xanh Na Hang',
  boundsM: [7.8, 2.8, 6.0],
  topologyClasses: {
    courtyardRiverbankDioramaBase: 'swept-channel',
    roosterHackleAndCombRig: 'lathe-cylindrical',
    roosterSickleTailAndScaledLegs: 'swept-channel',
    motherHenAndGoldenChicksFlock: 'instanced-repetition',
    northernStreamDucksAndRipples: 'lathe-cylindrical',
    wadingWhiteEgretsSNeck: 'swept-channel',
    soaringCamberedWingEgret: 'curved-ribbon',
    sinuousCaLangCatfishRig: 'lathe-cylindrical',
    sinuousGoldenCarpSchool: 'swept-channel',
    papilioParisButterflySwarm: 'curved-ribbon',
  },
  detailInventory: {
    courtyardRiverbankDioramaBase:
      '7.8m × 6.0m half-homestead earthen/grassy courtyard & half-crystal-jade Sông Gâm stream channel with mossy limestone cobbles, bamboo paddy tray, wildflowers, and slope-safe y = -2.2m .. 0m foundation skirt',
    roosterHackleAndCombRig:
      'Highland Gà trống bản rooster (ref_03.jpg) with boat-keel LatheGeometry torso, flared golden-ochre hackle collar & speckled umber breast via getRoosterPlumageTexture(), 5-point extruded crimson comb, pale earlobes, and twin crimson wattles',
    roosterSickleTailAndScaledLegs:
      '5-plume parabolic TubeGeometry arched sickle tail in crisp ivory-white & iridescent deep viridian-slate plus 2-joint scaled walking/scratching legs (thigh -> tarsus -> 3-toe foot + spur) flush at y = 0.000m',
    motherHenAndGoldenChicksFlock:
      'Warm russet-chestnut Gà mái hoa mơ mother hen + 4 normal-transferred downy golden-cream Gà con chicks (ref_01.jpg) executing avian head thrust-bob walks, 7 Hz multi-tap grain pecking, and ground scratching',
    northernStreamDucksAndRipples:
      'Pair of buoyant LatheGeometry Vịt bầu suối stream ducks (emerald-head white-ringed drake with curly tail & warm mottled buff female) with submerged alternating webbed paddles (paddleL/paddleR), dabbling tip-ups, and foamCream V-ripples',
    wadingWhiteEgretsSNeck:
      'Pair of Egretta garzetta Cò trắng wading egrets (ref_04.jpg) with teardrop ivory LatheGeometry bodies, lacy breeding plumes (aigrettes), 3-joint S-curve necks (neckBase -> neckMid -> headNode) with fish-spear strike, and 2-joint yellow-toed wading legs',
    soaringCamberedWingEgret:
      'Streamlined soaring Cò trắng with trailing legs and 2-joint cambered wings (innerWingL/R -> outerWingTipL/R) exhibiting -0.65 rad outer primary-feather phase lag during Studio Ghibli fluid wingbeats',
    sinuousCaLangCatfishRig:
      "3-segment sinuous Cá Lăng Sông Gâm river catfish (headSegment -> midBodySegment -> tailPeduncle -> forked caudalFin) with long curved whisker barbels (barbelL/barbelR) and olive-slate mottled getFishScaleGouacheTexture('ca_lang_catfish')",
    sinuousGoldenCarpSchool:
      "Pair of 3-segment sinuous Cá Chép Vàng golden carp textured with vermilion-gold getFishScaleGouacheTexture('golden_carp') scales swimming via traveling sinusoidal axial body waves in the crystal-jade stream channel",
    papilioParisButterflySwarm:
      'Swarm of 6 Bướm Phượng Xanh (Papilio paris, ref_02.jpg) swallowtail butterflies with scalloped forewings, spooned swallowtail hindwings, getPapilioParisWingTexture() (#1b2a22 base, #4cd4c8 turquoise patch, crimson eyespot), clubbed antennae, and 3D Lissajous flight',
  },
  unseenSidesNote:
    'Reference photo ref_01 captures the dorsal/three-quarter view of the russet-chestnut mother hen and golden downy chicks pecking courtyard grain; ref_02 captures the full dorsal open-wing venation and markings of Papilio paris; ref_03 captures the right-front lateral profile of the highland rooster comb, wattles, golden hackle, speckled breast, white-and-viridian sickle tail, and scaled shanks; ref_04 captures the right lateral wading profile and water reflection of Egretta garzetta. Unseen bilateral flanks, ventral feather contours, ventral butterfly wing shading, submerged duck webbed paddles, and 3-segment underwater fish anatomy are reconstructed via strict bilateral biological symmetry, with a full 360-degree y = -2.2m .. 0m stone-and-earth diorama skirt.',
  referencePhotos: [
    'docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/ref_01.jpg',
    'docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/ref_02.jpg',
    'docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/ref_03.jpg',
    'docs/na_hang_ghibli_refs/nahang_poultry_egret_fauna/ref_04.jpg',
  ],
  heroCameraSpherical: {
    azimuthDeg: 28,
    elevationDeg: 22,
    distanceScale: 1.62,
  },
}

// ============================================================================
// Zero-GC Module-Scope Scratch Math & Biomechanics Helpers
// ============================================================================

const _v3A = new THREE.Vector3()
const _v3B = new THREE.Vector3()
const _v3C = new THREE.Vector3()
const _tanA = new THREE.Vector3()
const _tanB = new THREE.Vector3()

function createDeterministicRng(seed: number): () => number {
  let s = (Math.imul(seed | 0, 1664525) + 1013904223) >>> 0
  if (s === 0) s = 0x9e3779b9
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}

function expDamp(current: number, target: number, stiffness: number, dt: number): number {
  const alpha = 1.0 - Math.exp(-stiffness * Math.max(0, Math.min(0.12, dt)))
  return current + (target - current) * alpha
}

function expDampAngle(currentRad: number, targetRad: number, stiffness: number, dt: number): number {
  let diff = ((targetRad - currentRad + Math.PI) % (Math.PI * 2)) - Math.PI
  if (diff < -Math.PI) diff += Math.PI * 2
  const alpha = 1.0 - Math.exp(-stiffness * Math.max(0, Math.min(0.12, dt)))
  return currentRad + diff * alpha
}

function sampleClosedCurveZeroGC(
  curve: THREE.CatmullRomCurve3,
  u: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3
): number {
  const eps = 0.004
  const u1 = ((u % 1.0) + 1.0) % 1.0
  const u0 = (u1 - eps + 1.0) % 1.0
  const u2 = (u1 + eps) % 1.0
  curve.getPointAt(u0, _v3A)
  curve.getPointAt(u1, outPos)
  curve.getPointAt(u2, _v3C)

  _tanA.subVectors(outPos, _v3A)
  _tanB.subVectors(_v3C, outPos)
  const lenA = _tanA.length() || 1e-5
  const lenB = _tanB.length() || 1e-5
  _tanA.divideScalar(lenA)
  _tanB.divideScalar(lenB)

  outTan.subVectors(_v3C, _v3A)
  const chord = outTan.length() || 1e-5
  outTan.divideScalar(chord)

  const crossY = _tanA.z * _tanB.x - _tanA.x * _tanB.z
  return crossY / Math.max(0.25, 0.5 * (lenA + lenB))
}

/**
 * Blends surface normals toward a soft spherical puff normal so downy chicks,
 * plumage collars, and organic avian breasts shade like Kazuo Oga gouache brushstrokes.
 */
function applySoftSphericalNormals(
  geo: THREE.BufferGeometry,
  centerX: number,
  centerY: number,
  centerZ: number,
  blend = 0.68
): THREE.BufferGeometry {
  geo.computeVertexNormals()
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - centerX
    const dy = pos.getY(i) - centerY
    const dz = pos.getZ(i) - centerZ
    const dLen = Math.hypot(dx, dy, dz) || 1
    const sx = dx / dLen
    const sy = dy / dLen
    const sz = dz / dLen
    const nx = norm.getX(i) * (1 - blend) + sx * blend
    const ny = norm.getY(i) * (1 - blend) + sy * blend
    const nz = norm.getZ(i) * (1 - blend) + sz * blend
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return geo
}

/**
 * Sculpts an organic boat-keel avian or watercraft hull from a 2D Lathe profile
 * oriented with +Z forward, +Y dorsal, and deeper ventral keel fullness.
 */
function createBoatKeelLatheGeometry(
  profilePts: ReadonlyArray<[number, number]>,
  widthRatio: number,
  keelDrop: number,
  dorsalFlatten: number,
  radialSegments = 18
): THREE.BufferGeometry {
  const lathePts = profilePts.map(([zPos, radius]) => new THREE.Vector2(Math.max(0.001, radius), zPos))
  const geo = new THREE.LatheGeometry(lathePts, radialSegments)
  geo.rotateX(Math.PI * 0.5)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * widthRatio
    let y = pos.getY(i)
    const z = pos.getZ(i)
    if (y < 0) {
      y *= 1.0 + keelDrop
    } else {
      y *= 1.0 - dorsalFlatten
    }
    pos.setXYZ(i, x, y, z)
  }
  applySoftSphericalNormals(geo, 0, 0, 0, 0.36)
  return geo
}

function enforceGroupGouacheMaterials(
  root: THREE.Object3D,
  sharedUniforms?: GhibliShaderUniforms,
  castShadow = true
): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadow
      obj.receiveShadow = true
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) enforceGhibliGouacheMaterial(m, sharedUniforms)
      } else if (obj.material) {
        enforceGhibliGouacheMaterial(obj.material, sharedUniforms)
      }
    }
  })
}

// ============================================================================
// 1. Procedural Matte Gouache CanvasTextures (Cached & SSR-Safe)
// ============================================================================

const _roosterPlumageCache = new Map<'rooster' | 'hen', THREE.Texture>()
let _papilioWingTexCache: THREE.Texture | null = null
const _fishScaleTexCache = new Map<'ca_lang_catfish' | 'golden_carp', THREE.Texture>()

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

  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fallback = createSsrFallbackTexture('#b8682b')
    _roosterPlumageCache.set(variant, fallback)
    return fallback
  }

  const rng = createDeterministicRng(variant === 'rooster' ? 3011 : 1097)
  const grad = ctx.createLinearGradient(0, 0, 0, size)
  if (variant === 'rooster') {
    // Top (v=1 anterior chest/neck) golden-ochre hackle -> mid speckled russet -> lower umber thigh
    grad.addColorStop(0.0, '#eab94f')
    grad.addColorStop(0.30, '#d28931')
    grad.addColorStop(0.58, '#a85523')
    grad.addColorStop(0.84, '#6e3c24')
    grad.addColorStop(1.0, '#362d29')
  } else {
    grad.addColorStop(0.0, '#c87732')
    grad.addColorStop(0.28, '#a64d23')
    grad.addColorStop(0.72, '#8f3f1d')
    grad.addColorStop(1.0, '#5a2d1b')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)

  // Overlapping hand-painted Kazuo Oga gouache feather arcs & spangles (ref_01.jpg, ref_03.jpg)
  for (let row = 0; row < 22; row++) {
    const y = (row / 22) * size
    const cols = 16
    for (let col = 0; col < cols; col++) {
      const x = ((col + (row % 2) * 0.5) / cols) * size
      const r = 8 + rng() * 3.5
      if (variant === 'rooster' && row < 7) {
        // Pointed golden-straw hackle lance strokes
        ctx.fillStyle = rng() > 0.45 ? '#f2d374' : '#d89634'
        ctx.beginPath()
        ctx.moveTo(x - 4, y)
        ctx.lineTo(x + 4, y)
        ctx.lineTo(x + (rng() - 0.5) * 3, y + 18)
        ctx.closePath()
        ctx.fill()
      } else if (variant === 'rooster') {
        // Speckled russet-buff feather with dark umber-charcoal crescent lacing (matte gouache)
        ctx.fillStyle = rng() > 0.5 ? '#c67532' : '#9e4c21'
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI, false)
        ctx.fill()
        ctx.strokeStyle = '#2b221e'
        ctx.lineWidth = 2.4
        ctx.beginPath()
        ctx.arc(x, y + 1.5, r * 0.82, 0.15 * Math.PI, 0.85 * Math.PI, false)
        ctx.stroke()
      } else {
        // Warm russet-chestnut hen feather with golden-cinnamon shaft & soft umber margin
        ctx.fillStyle = rng() > 0.45 ? '#b45828' : '#893b1b'
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI, false)
        ctx.fill()
        ctx.strokeStyle = row < 6 ? '#dfa04e' : '#5c2614'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.arc(x, y + 1, r * 0.85, 0.12 * Math.PI, 0.88 * Math.PI, false)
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

  // UV convention for unilateral right-wing plane (mirrored via UV/scale for left wing):
  // u = 0.0 (thorax hinge) -> u = 1.0 (outer wing margin); v = 1.0 (forewing apex) -> v = 0.0 (swallowtail tip)
  const bg = ctx.createRadialGradient(40, size * 0.44, 20, size * 0.55, size * 0.5, size * 0.72)
  bg.addColorStop(0.0, '#1b2a22')
  bg.addColorStop(0.65, '#203328')
  bg.addColorStop(1.0, '#1c2b23')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, size, size)

  // Subtle radiating wing venation in deep forest-slate (#16221b)
  ctx.strokeStyle = '#16221b'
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
    ctx.moveTo(14, size * 0.44)
    ctx.quadraticCurveTo(size * 0.36, (size * 0.44 + vy) * 0.48, vx, vy)
    ctx.stroke()
  }

  // Soft emerald-chartreuse post-discal forewing band (ref_02.jpg)
  const fwBand = ctx.createLinearGradient(size * 0.28, size * 0.42, size * 0.62, size * 0.28)
  fwBand.addColorStop(0.0, 'rgba(98, 212, 102, 0.0)')
  fwBand.addColorStop(0.45, 'rgba(116, 224, 108, 0.55)')
  fwBand.addColorStop(1.0, 'rgba(98, 212, 102, 0.0)')
  ctx.fillStyle = fwBand
  ctx.beginPath()
  ctx.ellipse(size * 0.42, size * 0.39, size * 0.22, size * 0.05, -0.35, 0, Math.PI * 2)
  ctx.fill()

  // Luminous turquoise-jade hindwing patch (#4cd4c8 -> #86f5ed, ref_02.jpg)
  const patchGrad = ctx.createRadialGradient(
    size * 0.36,
    size * 0.56,
    8,
    size * 0.40,
    size * 0.58,
    size * 0.21
  )
  patchGrad.addColorStop(0.0, '#8cf7ee')
  patchGrad.addColorStop(0.55, '#4cd4c8')
  patchGrad.addColorStop(0.88, '#28a99e')
  patchGrad.addColorStop(1.0, 'rgba(32, 51, 40, 0.0)')
  ctx.fillStyle = patchGrad
  ctx.beginPath()
  ctx.moveTo(size * 0.24, size * 0.47)
  ctx.quadraticCurveTo(size * 0.36, size * 0.44, size * 0.47, size * 0.53)
  ctx.quadraticCurveTo(size * 0.60, size * 0.60, size * 0.56, size * 0.66)
  ctx.quadraticCurveTo(size * 0.38, size * 0.67, size * 0.21, size * 0.61)
  ctx.closePath()
  ctx.fill()

  // Tornal terracotta-crimson eyespot ring (ocellus) + violet-blue arc & plum pupil
  const eyeX = size * 0.16
  const eyeY = size * 0.64
  ctx.fillStyle = '#cf472e'
  ctx.beginPath()
  ctx.ellipse(eyeX, eyeY, 22, 17, -0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#251e2b'
  ctx.beginPath()
  ctx.ellipse(eyeX + 1, eyeY + 4, 15, 11, -0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#7592e0'
  ctx.lineWidth = 3.2
  ctx.beginPath()
  ctx.arc(eyeX, eyeY + 2, 13, Math.PI * 1.12, Math.PI * 1.88)
  ctx.stroke()

  // Fine chartreuse-gold & emerald iridescent scale speckles across velvet wings
  const rng = createDeterministicRng(8821)
  for (let i = 0; i < 2400; i++) {
    const sx = rng() * size
    const sy = rng() * size
    // Lighter dusting over the turquoise patch core so patch stays luminous
    const inPatch = Math.hypot(sx - size * 0.38, sy - size * 0.57) < size * 0.12
    if (inPatch && rng() > 0.15) continue
    ctx.fillStyle = rng() > 0.38 ? '#9ce368' : '#58c977'
    ctx.globalAlpha = 0.42 + rng() * 0.48
    const sr = 0.9 + rng() * 1.35
    ctx.fillRect(sx, sy, sr, sr)
  }
  ctx.globalAlpha = 1.0

  // Pale cream marginal lunules along scalloped hindwing notches
  ctx.strokeStyle = '#efe9d5'
  ctx.lineWidth = 3.5
  const lunules: Array<[number, number]> = [
    [size * 0.66, size * 0.66],
    [size * 0.57, size * 0.76],
    [size * 0.34, size * 0.81],
  ]
  for (const [lx, ly] of lunules) {
    ctx.beginPath()
    ctx.arc(lx, ly, 9, Math.PI * 0.65, Math.PI * 1.35)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  _papilioWingTexCache = tex
  return tex
}

export function getFishScaleGouacheTexture(
  variant: 'ca_lang_catfish' | 'golden_carp'
): THREE.Texture {
  const cached = _fishScaleTexCache.get(variant)
  if (cached) return cached
  if (typeof document === 'undefined') {
    const fb = createSsrFallbackTexture(variant === 'ca_lang_catfish' ? '#566450' : '#e68432')
    _fishScaleTexCache.set(variant, fb)
    return fb
  }

  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const fb = createSsrFallbackTexture('#e68432')
    _fishScaleTexCache.set(variant, fb)
    return fb
  }

  const rng = createDeterministicRng(variant === 'ca_lang_catfish' ? 4409 : 7713)
  const grad = ctx.createLinearGradient(0, 0, size, 0)
  if (variant === 'ca_lang_catfish') {
    // Olive-slate dorsal -> bronze-sage lateral -> pale cream-silver catfish belly
    grad.addColorStop(0.0, '#414f40')
    grad.addColorStop(0.45, '#64725a')
    grad.addColorStop(0.78, '#aeb5a2')
    grad.addColorStop(1.0, '#dfdcd0')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    for (let i = 0; i < 68; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(44, 58, 46, 0.46)' : 'rgba(122, 134, 102, 0.34)'
      ctx.beginPath()
      ctx.ellipse(rng() * size * 0.78, rng() * size, 6 + rng() * 14, 4 + rng() * 9, rng() * 3, 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    // Warm vermilion-gold carp dorsal -> tangerine flank -> butter-gold belly
    grad.addColorStop(0.0, '#cc4f22')
    grad.addColorStop(0.42, '#ea8c2f')
    grad.addColorStop(0.80, '#f4be52')
    grad.addColorStop(1.0, '#f8de8e')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    for (let row = 0; row < 18; row++) {
      const y = (row / 18) * size
      for (let col = 0; col < 14; col++) {
        const x = ((col + (row % 2) * 0.5) / 14) * size
        ctx.strokeStyle = 'rgba(168, 58, 22, 0.45)'
        ctx.lineWidth = 1.8
        ctx.beginPath()
        ctx.arc(x, y, 9.5, 0, Math.PI, false)
        ctx.stroke()
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  _fishScaleTexCache.set(variant, tex)
  return tex
}

// ============================================================================
// 2. Hero Creature Group 1: Đàn Gà Bản (Rooster, Mother Hen & Golden Chicks)
// ============================================================================

export type ChickenVariant = 'rooster' | 'hen' | 'chick'

export interface SingleChickenRigOptions {
  variant?: ChickenVariant
  scale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface ChickenLegJoints {
  thigh: THREE.Group
  tarsus: THREE.Group
  foot: THREE.Group
}

export interface SingleChickenRig {
  group: THREE.Group
  variant: ChickenVariant
  hipHeightM: number
  bodyPivot: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  eyelids: THREE.Mesh[]
  wingL: THREE.Group
  wingR: THREE.Group
  tailPivot: THREE.Group
  legL: ChickenLegJoints
  legR: ChickenLegJoints
  update(dt: number, elapsed: number): void
}

function createFivePointCombGeometry(scaleFactor: number): THREE.ExtrudeGeometry {
  const s = scaleFactor
  const shape = new THREE.Shape()
  shape.moveTo(-0.028 * s, 0)
  shape.quadraticCurveTo(-0.036 * s, 0.018 * s, -0.024 * s, 0.032 * s)
  shape.lineTo(-0.017 * s, 0.019 * s)
  shape.lineTo(-0.011 * s, 0.041 * s)
  shape.lineTo(-0.004 * s, 0.023 * s)
  shape.lineTo(0.004 * s, 0.046 * s)
  shape.lineTo(0.011 * s, 0.024 * s)
  shape.lineTo(0.019 * s, 0.040 * s)
  shape.lineTo(0.024 * s, 0.020 * s)
  shape.lineTo(0.032 * s, 0.031 * s)
  shape.quadraticCurveTo(0.034 * s, 0.010 * s, 0.022 * s, 0)
  shape.closePath()

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.007 * s,
    bevelEnabled: true,
    bevelThickness: 0.0025 * s,
    bevelSize: 0.002 * s,
    bevelSegments: 2,
  })
  geo.rotateY(Math.PI * 0.5)
  geo.translate(0, 0, 0)
  return geo
}

function buildChickenLeg(
  sideSign: number,
  hipX: number,
  hipY: number,
  hipZ: number,
  isRooster: boolean,
  thighMat: THREE.Material,
  shankMat: THREE.Material
): ChickenLegJoints {
  const toeRadius = hipY * 0.035
  const thighLen = hipY * 0.465
  const tarsusLen = hipY * 0.50

  const thigh = new THREE.Group()
  thigh.name = sideSign < 0 ? 'chicken_legL_thigh' : 'chicken_legR_thigh'
  thigh.position.set(sideSign * hipX, hipY, hipZ)

  const thighGeo = new THREE.CylinderGeometry(hipY * 0.055, hipY * 0.11, thighLen, 9)
  thighGeo.translate(0, -thighLen * 0.5, 0)
  thigh.add(new THREE.Mesh(thighGeo, thighMat))

  const tarsus = new THREE.Group()
  tarsus.name = sideSign < 0 ? 'chicken_legL_tarsus' : 'chicken_legR_tarsus'
  tarsus.position.set(0, -thighLen, 0)
  thigh.add(tarsus)

  const shankGeo = new THREE.CylinderGeometry(toeRadius * 0.85, toeRadius * 1.15, tarsusLen, 8)
  shankGeo.translate(0, -tarsusLen * 0.5, 0)
  tarsus.add(new THREE.Mesh(shankGeo, shankMat))

  if (isRooster) {
    const spurGeo = new THREE.ConeGeometry(toeRadius * 0.75, tarsusLen * 0.28, 6)
    spurGeo.rotateX(-Math.PI * 0.62)
    spurGeo.rotateZ(sideSign * 0.32)
    const spur = new THREE.Mesh(spurGeo, shankMat)
    spur.position.set(-sideSign * toeRadius * 0.9, -tarsusLen * 0.58, -toeRadius * 1.4)
    tarsus.add(spur)
  }

  const foot = new THREE.Group()
  foot.name = sideSign < 0 ? 'chicken_legL_foot' : 'chicken_legR_foot'
  foot.position.set(0, -tarsusLen, 0)
  tarsus.add(foot)

  const toeLen = hipY * 0.25
  for (const yaw of [-0.46, 0.0, 0.46]) {
    const toeGeo = new THREE.CylinderGeometry(toeRadius * 0.58, toeRadius * 0.92, toeLen, 6)
    toeGeo.rotateX(Math.PI * 0.5)
    toeGeo.translate(0, 0, toeLen * 0.48)
    const toe = new THREE.Mesh(toeGeo, shankMat)
    toe.rotation.y = yaw
    foot.add(toe)
  }
  const halluxGeo = new THREE.CylinderGeometry(toeRadius * 0.55, toeRadius * 0.8, toeLen * 0.52, 6)
  halluxGeo.rotateX(-Math.PI * 0.5)
  halluxGeo.translate(0, 0, -toeLen * 0.24)
  foot.add(new THREE.Mesh(halluxGeo, shankMat))

  return { thigh, tarsus, foot }
}

export function createSingleChickenRig(options: SingleChickenRigOptions = {}): SingleChickenRig {
  const variant: ChickenVariant = options.variant ?? 'rooster'
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 17
  const sharedUniforms = options.sharedUniforms

  const group = new THREE.Group()
  group.name = `chicken_rig_${variant}`

  const isRooster = variant === 'rooster'
  const isChick = variant === 'chick'
  const hipY = isChick ? 0.056 : isRooster ? 0.215 : 0.162

  const combMat = createGhibliGouacheMaterial({
    color: '#cf2d30',
    roughness: 0.78,
    sharedUniforms,
  })
  const beakMat = createGhibliGouacheMaterial({
    color: isChick ? '#eb9b38' : '#e2b659',
    roughness: 0.76,
    sharedUniforms,
  })
  const shankMat = createGhibliGouacheMaterial({
    color: isChick ? '#e38b3d' : isRooster ? '#e5dec8' : '#d6ae5a',
    roughness: 0.82,
    sharedUniforms,
  })
  const eyeMat = createGhibliGouacheMaterial({
    color: '#261e1b',
    roughness: 0.75,
    sharedUniforms,
  })
  const catchlightMat = createGhibliGouacheMaterial({
    color: '#fffaf0',
    roughness: 0.8,
    sharedUniforms,
  })

  const bodyPivot = new THREE.Group()
  bodyPivot.name = 'bodyPivot'
  bodyPivot.position.set(0, hipY, 0)
  group.add(bodyPivot)

  const neckPivot = new THREE.Group()
  neckPivot.name = 'neckPivot'
  bodyPivot.add(neckPivot)

  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  neckPivot.add(headPivot)

  const wingL = new THREE.Group()
  wingL.name = 'wingL'
  const wingR = new THREE.Group()
  wingR.name = 'wingR'
  bodyPivot.add(wingL, wingR)

  const tailPivot = new THREE.Group()
  tailPivot.name = 'tailPivot'
  bodyPivot.add(tailPivot)

  const eyelids: THREE.Mesh[] = []
  let thighMat: THREE.Material

  if (isChick) {
    // Pass 1-4 Chick: Soft normal-transferred round golden-cream downy puff (ref_01.jpg)
    const downMat = createGhibliGouacheMaterial({
      color: '#f3dc92',
      roughness: 0.9,
      sharedUniforms,
    })
    const honeyBackMat = createGhibliGouacheMaterial({
      color: '#dda04e',
      roughness: 0.9,
      sharedUniforms,
    })
    thighMat = downMat

    const puffGeo = applySoftSphericalNormals(new THREE.SphereGeometry(0.043, 14, 12), 0, 0, 0, 0.85)
    puffGeo.scale(0.92, 0.88, 1.12)
    bodyPivot.add(new THREE.Mesh(puffGeo, downMat))

    const backCapGeo = applySoftSphericalNormals(
      new THREE.SphereGeometry(0.036, 12, 10),
      0,
      0.01,
      0,
      0.85
    )
    backCapGeo.scale(0.85, 0.55, 0.98)
    const backCap = new THREE.Mesh(backCapGeo, honeyBackMat)
    backCap.position.set(0, 0.016, -0.004)
    bodyPivot.add(backCap)

    neckPivot.position.set(0, 0.022, 0.032)
    headPivot.position.set(0, 0.018, 0.008)
    const headGeo = applySoftSphericalNormals(new THREE.SphereGeometry(0.026, 12, 10), 0, 0, 0, 0.88)
    headPivot.add(new THREE.Mesh(headGeo, downMat))

    const beakGeo = new THREE.ConeGeometry(0.007, 0.019, 7)
    beakGeo.rotateX(Math.PI * 0.5)
    const beak = new THREE.Mesh(beakGeo, beakMat)
    beak.position.set(0, -0.002, 0.028)
    headPivot.add(beak)

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 7, 6), eyeMat)
      eye.position.set(s * 0.018, 0.005, 0.015)
      headPivot.add(eye)
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0018, 5, 5), catchlightMat)
      glint.position.set(s * 0.021, 0.007, 0.017)
      headPivot.add(glint)

      const wGeo = applySoftSphericalNormals(new THREE.SphereGeometry(0.022, 9, 8), 0, 0, 0, 0.8)
      wGeo.scale(0.32, 0.68, 1.15)
      const wMesh = new THREE.Mesh(wGeo, honeyBackMat)
      wMesh.position.set(s * 0.006, -0.006, -0.01)
      const wTarget = s < 0 ? wingL : wingR
      wTarget.position.set(s * 0.034, 0.008, 0.005)
      wTarget.add(wMesh)
    }

    tailPivot.position.set(0, 0.012, -0.044)
    const tailTuftGeo = new THREE.ConeGeometry(0.014, 0.026, 7)
    tailTuftGeo.rotateX(-Math.PI * 0.36)
    tailPivot.add(new THREE.Mesh(tailTuftGeo, downMat))
  } else {
    // Adult Rooster (ref_03.jpg) & Mother Hen (ref_01.jpg)
    const bodyTex = getRoosterPlumageTexture(isRooster ? 'rooster' : 'hen')
    const plumageMat = createGhibliGouacheMaterial({
      color: '#ffffff',
      map: bodyTex,
      roughness: 0.84,
      sharedUniforms,
    })
    const hackleMat = createGhibliGouacheMaterial({
      color: isRooster ? '#e2a93b' : '#b85c27',
      roughness: 0.82,
      sharedUniforms,
    })
    const wingMat = createGhibliGouacheMaterial({
      color: isRooster ? '#9e471e' : '#8c3d1b',
      roughness: 0.84,
      sharedUniforms,
    })
    thighMat = createGhibliGouacheMaterial({
      color: isRooster ? '#473932' : '#7b381b',
      roughness: 0.86,
      sharedUniforms,
    })

    const bScale = isRooster ? 1.0 : 0.86
    const keelGeo = createBoatKeelLatheGeometry(
      [
        [-0.145 * bScale, 0.018 * bScale],
        [-0.115 * bScale, 0.068 * bScale],
        [-0.060 * bScale, 0.098 * bScale],
        [0.010 * bScale, 0.106 * bScale],
        [0.075 * bScale, 0.095 * bScale],
        [0.125 * bScale, 0.064 * bScale],
        [0.150 * bScale, 0.026 * bScale],
      ],
      0.82,
      0.28,
      0.10,
      18
    )
    const bodyMesh = new THREE.Mesh(keelGeo, plumageMat)
    bodyMesh.rotation.x = isRooster ? -0.18 : -0.06
    bodyMesh.position.set(0, 0.032 * bScale, 0.005 * bScale)
    bodyPivot.add(bodyMesh)

    // Flared hackle neck collar (LatheGeometry bell)
    neckPivot.position.set(0, 0.068 * bScale, 0.098 * bScale)
    const neckLen = isRooster ? 0.125 : 0.088
    const hacklePts = [
      new THREE.Vector2(0.066 * bScale, -0.018),
      new THREE.Vector2(0.056 * bScale, neckLen * 0.28),
      new THREE.Vector2(0.042 * bScale, neckLen * 0.68),
      new THREE.Vector2(0.028 * bScale, neckLen),
    ]
    const hackleGeo = new THREE.LatheGeometry(hacklePts, 16)
    applySoftSphericalNormals(hackleGeo, 0, neckLen * 0.4, 0, 0.45)
    const hackleMesh = new THREE.Mesh(hackleGeo, hackleMat)
    hackleMesh.rotation.x = 0.16
    neckPivot.add(hackleMesh)

    headPivot.position.set(0, neckLen * 0.96, 0.016)
    const skullGeo = applySoftSphericalNormals(
      new THREE.SphereGeometry(0.032 * bScale, 12, 10),
      0,
      0,
      0,
      0.6
    )
    skullGeo.scale(0.84, 0.92, 1.15)
    headPivot.add(new THREE.Mesh(skullGeo, hackleMat))

    // 5-point serrated crimson comb + twin crimson wattles + pale earlobe (ref_03.jpg)
    const combGeo = createFivePointCombGeometry(isRooster ? 1.18 : 0.62)
    const combMesh = new THREE.Mesh(combGeo, combMat)
    combMesh.position.set(0, 0.022 * bScale, 0.006 * bScale)
    headPivot.add(combMesh)

    const wattleR = isRooster ? 0.016 : 0.008
    const wattleLen = isRooster ? 0.036 : 0.016
    const wattleGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.003, 0),
        new THREE.Vector2(wattleR, -wattleLen * 0.58),
        new THREE.Vector2(wattleR * 0.55, -wattleLen),
        new THREE.Vector2(0.001, -wattleLen * 1.05),
      ],
      10
    )
    wattleGeo.scale(0.45, 1.0, 1.0)
    const earlobeMat = createGhibliGouacheMaterial({
      color: '#ede3cf',
      roughness: 0.82,
      sharedUniforms,
    })
    const lidMat = createGhibliGouacheMaterial({
      color: '#c9433b',
      roughness: 0.82,
      sharedUniforms,
    })

    for (const s of [-1, 1]) {
      const wattle = new THREE.Mesh(wattleGeo, combMat)
      wattle.position.set(s * 0.009 * bScale, -0.012 * bScale, 0.022 * bScale)
      wattle.rotation.z = s * 0.14
      headPivot.add(wattle)

      if (isRooster) {
        const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.010, 8, 7), earlobeMat)
        lobe.scale.set(0.38, 1.15, 0.85)
        lobe.position.set(s * 0.026, -0.006, -0.002)
        headPivot.add(lobe)
      }

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0055 * bScale, 8, 7), eyeMat)
      eye.position.set(s * 0.024 * bScale, 0.006 * bScale, 0.015 * bScale)
      headPivot.add(eye)
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0022 * bScale, 5, 5), catchlightMat)
      glint.position.set(s * 0.028 * bScale, 0.008 * bScale, 0.017 * bScale)
      headPivot.add(glint)

      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0062 * bScale, 8, 6), lidMat)
      lid.position.copy(eye.position)
      lid.scale.set(1, 0.12, 1)
      lid.visible = false
      headPivot.add(lid)
      eyelids.push(lid)

      // Cambered folded wing shell
      const wCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.01, 0.04 * bScale),
        new THREE.Vector3(s * 0.016 * bScale, -0.012 * bScale, -0.03 * bScale),
        new THREE.Vector3(s * 0.006 * bScale, -0.028 * bScale, -0.11 * bScale),
      ])
      const wShellGeo = new THREE.TubeGeometry(wCurve, 10, 0.034 * bScale, 8, false)
      wShellGeo.scale(0.38, 1.28, 1.0)
      const wTarget = s < 0 ? wingL : wingR
      wTarget.position.set(s * 0.068 * bScale, 0.052 * bScale, 0.028 * bScale)
      wTarget.add(new THREE.Mesh(wShellGeo, wingMat))
    }

    const upperBeakGeo = new THREE.ConeGeometry(0.011 * bScale, 0.032 * bScale, 8)
    upperBeakGeo.rotateX(Math.PI * 0.54)
    const upperBeak = new THREE.Mesh(upperBeakGeo, beakMat)
    upperBeak.position.set(0, -0.001 * bScale, 0.044 * bScale)
    headPivot.add(upperBeak)

    // 5-plume arched sickle tail (TubeGeometry parabolic arcs for rooster, fan tail for hen)
    tailPivot.position.set(0, 0.062 * bScale, -0.118 * bScale)
    if (isRooster) {
      const viridianMat = createGhibliGouacheMaterial({
        color: '#1e3d36',
        roughness: 0.78,
        sharedUniforms,
      })
      const creamPlumeMat = createGhibliGouacheMaterial({
        color: '#f2efe4',
        roughness: 0.82,
        sharedUniforms,
      })
      for (let p = 0; p < 5; p++) {
        const spread = (p - 2) * 0.018
        const archH = 0.19 + (2 - Math.abs(p - 2)) * 0.036
        const dropZ = -0.17 - (2 - Math.abs(p - 2)) * 0.035
        const plumeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(spread * 0.25, 0, 0),
          new THREE.Vector3(spread * 0.65, archH * 0.72, dropZ * 0.34),
          new THREE.Vector3(spread, archH, dropZ * 0.72),
          new THREE.Vector3(spread * 1.18, archH * 0.56, dropZ),
        ])
        const plumeGeo = new THREE.TubeGeometry(plumeCurve, 14, 0.013, 6, false)
        plumeGeo.scale(0.52, 1.35, 1.0)
        // Alternate white & deep viridian-slate sickles just like ref_03.jpg!
        const isCream = p === 1 || p === 3
        tailPivot.add(new THREE.Mesh(plumeGeo, isCream ? creamPlumeMat : viridianMat))
      }
    } else {
      const henTailDarkMat = createGhibliGouacheMaterial({
        color: '#2e2420',
        roughness: 0.84,
        sharedUniforms,
      })
      for (let p = 0; p < 5; p++) {
        const spread = (p - 2) * 0.011
        const fanCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(spread * 0.3, 0, 0),
          new THREE.Vector3(spread * 0.8, 0.065, -0.045),
          new THREE.Vector3(spread, 0.105, -0.085),
        ])
        const fanGeo = new THREE.TubeGeometry(fanCurve, 8, 0.011, 6, false)
        fanGeo.scale(0.45, 1.3, 1.0)
        tailPivot.add(new THREE.Mesh(fanGeo, p % 2 === 0 ? henTailDarkMat : wingMat))
      }
    }
  }

  const hipHalfX = isChick ? 0.018 : isRooster ? 0.044 : 0.038
  const legL = buildChickenLeg(-1, hipHalfX, hipY, -0.008, isRooster, thighMat, shankMat)
  const legR = buildChickenLeg(1, hipHalfX, hipY, -0.008, isRooster, thighMat, shankMat)
  group.add(legL.thigh, legR.thigh)

  group.scale.setScalar(scale)
  enforceGroupGouacheMaterials(group, sharedUniforms)

  const phaseOffset = (seed % 97) * 0.13
  const update = (_dt: number, elapsed: number): void => {
    const t = elapsed + phaseOffset
    const cycle = t % 5.2
    if (cycle < 1.8) {
      // Rapid 7 Hz multi-tap ground pecking
      const peckWave = Math.abs(Math.sin(cycle * Math.PI * 7.0))
      bodyPivot.rotation.x = 0.28 + peckWave * 0.14
      neckPivot.rotation.x = 0.52 + peckWave * 0.36
      headPivot.rotation.x = 0.18
      legL.thigh.rotation.x = 0
      legR.thigh.rotation.x = 0
    } else {
      // Alert standing breathe + avian head-scan
      bodyPivot.rotation.x = Math.sin(t * 2.4) * 0.03
      neckPivot.rotation.x = -0.06 + Math.sin(t * 3.1) * 0.04
      headPivot.rotation.y = Math.sin(t * 1.7) * 0.32
      headPivot.rotation.x = 0
    }
    tailPivot.rotation.x = Math.sin(t * 3.8) * 0.05
    const blinking = (t * 0.45) % 1.0 > 0.95
    for (let i = 0; i < eyelids.length; i++) {
      eyelids[i].visible = blinking
    }
  }

  return {
    group,
    variant,
    hipHeightM: hipY * scale,
    bodyPivot,
    neckPivot,
    headPivot,
    eyelids,
    wingL,
    wingR,
    tailPivot,
    legL,
    legR,
    update,
  }
}

// ============================================================================
// 2B. Highland Chicken Flock State Machine (Walk, 7 Hz Peck, Scratch & Flap)
// ============================================================================

export interface HighlandChickenFlockOptions {
  centerXZ?: [number, number]
  radiusM?: number
  getGroundY?: (x: number, z: number) => number
  roosterCount?: number
  henCount?: number
  chickCount?: number
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface HighlandChickenFlockResult {
  group: THREE.Group
  birds: SingleChickenRig[]
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  update(dt: number, elapsed: number): void
}

type ChickenBehaviorMode = 0 | 1 | 2 | 3 // 0=walk, 1=peck(7Hz), 2=scratch_scan, 3=proud_flap

interface ChickenAgentState {
  rig: SingleChickenRig
  x: number
  z: number
  yaw: number
  targetX: number
  targetZ: number
  mode: ChickenBehaviorMode
  timer: number
  modeDuration: number
  gaitPhase: number
  bodyPitch: number
  neckPitch: number
  headYaw: number
  targetHeadYaw: number
  wingFlapAngle: number
  tailSway: number
  motherIndex: number
}

export function createHighlandChickenFlockGroup(
  options: HighlandChickenFlockOptions = {}
): HighlandChickenFlockResult {
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const radiusM = options.radiusM ?? 1.45
  const getGroundY = options.getGroundY ?? (() => 0)
  const roosterCount = options.roosterCount ?? 1
  const henCount = options.henCount ?? 2
  const chickCount = options.chickCount ?? 5
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 307
  const sharedUniforms = options.sharedUniforms

  const rng = createDeterministicRng(seed)
  const group = new THREE.Group()
  group.name = 'highland_chicken_flock_group'

  const birds: SingleChickenRig[] = []
  const states: ChickenAgentState[] = []
  const henIndices: number[] = []

  const spawnBird = (variant: ChickenVariant, motherIndex: number): void => {
    const rig = createSingleChickenRig({
      variant,
      scale: dioramaScale * (0.94 + rng() * 0.12),
      seed: Math.floor(rng() * 10000),
      sharedUniforms,
    })
    const ang = rng() * Math.PI * 2
    const dist = Math.sqrt(rng()) * radiusM * (variant === 'chick' ? 0.55 : 0.78)
    const bx = cx + Math.cos(ang) * dist
    const bz = cz + Math.sin(ang) * dist
    const by = getGroundY(bx, bz) + 0.003
    const initYaw = rng() * Math.PI * 2

    rig.group.position.set(bx, by, bz)
    rig.group.rotation.y = initYaw
    group.add(rig.group)

    const idx = birds.length
    birds.push(rig)
    if (variant === 'hen') henIndices.push(idx)

    const nextAng = rng() * Math.PI * 2
    const nextDist = (0.25 + rng() * 0.65) * radiusM
    states.push({
      rig,
      x: bx,
      z: bz,
      yaw: initYaw,
      targetX: cx + Math.cos(nextAng) * nextDist,
      targetZ: cz + Math.sin(nextAng) * nextDist,
      mode: (idx % 3) as ChickenBehaviorMode,
      timer: rng() * 0.6,
      modeDuration: 1.1 + rng() * 1.2,
      gaitPhase: rng() * Math.PI * 2,
      bodyPitch: 0,
      neckPitch: 0,
      headYaw: 0,
      targetHeadYaw: 0,
      wingFlapAngle: 0,
      tailSway: 0,
      motherIndex,
    })
  }

  for (let i = 0; i < roosterCount; i++) spawnBird('rooster', -1)
  for (let i = 0; i < henCount; i++) spawnBird('hen', -1)
  for (let i = 0; i < chickCount; i++) {
    const mIdx = henIndices.length > 0 ? henIndices[i % henIndices.length] : -1
    spawnBird('chick', mIdx)
  }

  const pickNextWaypoint = (st: ChickenAgentState): void => {
    if (st.motherIndex >= 0 && st.motherIndex < states.length) {
      const mom = states[st.motherIndex]
      const a = rng() * Math.PI * 2
      const r = (0.18 + rng() * 0.36) * dioramaScale
      const tx = mom.x + Math.cos(a) * r
      const tz = mom.z + Math.sin(a) * r
      const dx = tx - cx
      const dz = tz - cz
      const d = Math.hypot(dx, dz)
      if (d > radiusM * 0.92) {
        st.targetX = cx + (dx / d) * radiusM * 0.88
        st.targetZ = cz + (dz / d) * radiusM * 0.88
      } else {
        st.targetX = tx
        st.targetZ = tz
      }
      return
    }
    const a = rng() * Math.PI * 2
    const r = (0.2 + rng() * 0.72) * radiusM
    st.targetX = cx + Math.cos(a) * r
    st.targetZ = cz + Math.sin(a) * r
  }

  const update = (dt: number, elapsed: number): void => {
    const safeDt = Math.max(0.0001, Math.min(0.08, dt))
    for (let i = 0; i < states.length; i++) {
      const st = states[i]
      const rig = st.rig
      st.timer += safeDt

      if (st.timer >= st.modeDuration) {
        st.timer = 0
        if (st.mode === 0) {
          st.mode = 1
          st.modeDuration = 0.85 + rng() * 0.55
        } else if (st.mode === 1) {
          if (rig.variant === 'rooster' && rng() > 0.52) {
            st.mode = 3
            st.modeDuration = 1.15
          } else {
            st.mode = 2
            st.modeDuration = 1.35 + rng() * 0.55
          }
        } else {
          st.mode = 0
          st.modeDuration = 1.6 + rng() * 1.3
          pickNextWaypoint(st)
        }
      }

      let tgtBodyPitch = 0.02
      let tgtNeckPitch = -0.05
      let tgtWingFlap = 0
      let legLThigh = 0
      let legLTarsus = 0
      let legRThigh = 0
      let legRTarsus = 0
      let bodyRoll = 0
      let hipBobY = 0

      if (st.mode === 0) {
        // Walk state with avian head thrust-and-hold & flush stance foot
        const dx = st.targetX - st.x
        const dz = st.targetZ - st.z
        const dist = Math.hypot(dx, dz)
        if (dist < 0.12 * dioramaScale) {
          pickNextWaypoint(st)
        } else {
          const desiredYaw = Math.atan2(dx, dz)
          st.yaw = expDampAngle(st.yaw, desiredYaw, 7.5, safeDt)
          const walkSpeed =
            (rig.variant === 'chick' ? 0.34 : rig.variant === 'rooster' ? 0.44 : 0.38) *
            dioramaScale
          st.x += Math.sin(st.yaw) * walkSpeed * safeDt
          st.z += Math.cos(st.yaw) * walkSpeed * safeDt
          const cadence = rig.variant === 'chick' ? 13.5 : 9.2
          st.gaitPhase += safeDt * cadence

          const sL = Math.sin(st.gaitPhase)
          const sR = -sL
          const liftL = Math.max(0, sL)
          const liftR = Math.max(0, sR)
          legLThigh = -sL * 0.44 - liftL * 0.22
          legLTarsus = liftL * 0.58
          legRThigh = -sR * 0.44 - liftR * 0.22
          legRTarsus = liftR * 0.58

          // Classic avian double-frequency head thrust-and-hold!
          const thrustHold = Math.sin(st.gaitPhase * 2.0)
          tgtBodyPitch = 0.06 + Math.abs(sL) * 0.04
          tgtNeckPitch = 0.12 + thrustHold * 0.24
          bodyRoll = sL * 0.055
          hipBobY = Math.abs(sL) * 0.006
          st.targetHeadYaw = 0
        }
      } else if (st.mode === 1) {
        // Rapid 3-tap ground pecking at 7 Hz!
        const burstEnv = st.timer < 0.46 ? 1.0 : st.timer < 0.68 ? 0.15 : 1.0
        const peckTap = Math.abs(Math.sin(st.timer * Math.PI * 7.0)) * burstEnv
        tgtBodyPitch = (rig.variant === 'chick' ? 0.34 : 0.42) + peckTap * 0.14
        tgtNeckPitch = 0.56 + peckTap * 0.42
        st.targetHeadYaw = Math.sin(st.timer * 4.0) * 0.08
      } else if (st.mode === 2) {
        // Single-foot ground scratch (first 0.65s) -> alert head-up scan!
        if (st.timer < 0.65) {
          const scratchStroke = Math.sin(st.timer * Math.PI * 6.5)
          bodyRoll = -0.07
          tgtBodyPitch = 0.16
          tgtNeckPitch = 0.22
          legRThigh = 0.36 + scratchStroke * 0.48
          legRTarsus = Math.max(0, -scratchStroke) * 0.62
        } else {
          tgtBodyPitch = -0.08
          tgtNeckPitch = -0.18
          const stepIdx = Math.floor((st.timer - 0.65) * 2.8)
          st.targetHeadYaw = ((stepIdx % 3) - 1) * 0.42
        }
      } else {
        // Rooster proud chest-puff & 4-beat wing-flap!
        tgtBodyPitch = -0.24
        tgtNeckPitch = -0.26
        tgtWingFlap = 0.35 + Math.abs(Math.sin(st.timer * Math.PI * 7.5)) * 0.88
        hipBobY = 0.012
      }

      st.bodyPitch = expDamp(st.bodyPitch, tgtBodyPitch, 14.0, safeDt)
      st.neckPitch = expDamp(st.neckPitch, tgtNeckPitch, 18.0, safeDt)
      st.headYaw = expDamp(st.headYaw, st.targetHeadYaw, 16.0, safeDt)
      st.wingFlapAngle = expDamp(st.wingFlapAngle, tgtWingFlap, 20.0, safeDt)
      st.tailSway = expDamp(
        st.tailSway,
        Math.sin(elapsed * 3.4 + i * 1.7) * 0.07 + bodyRoll * 0.9,
        10.0,
        safeDt
      )

      const groundY = getGroundY(st.x, st.z) + 0.003
      rig.group.position.set(st.x, groundY, st.z)
      rig.group.rotation.y = st.yaw

      rig.bodyPivot.position.y = (rig.hipHeightM / rig.group.scale.y) + hipBobY
      rig.bodyPivot.rotation.set(st.bodyPitch, 0, bodyRoll)
      rig.neckPivot.rotation.set(st.neckPitch, 0, 0)
      rig.headPivot.rotation.set(-st.bodyPitch * 0.25, st.headYaw, 0)

      rig.wingL.rotation.z = -st.wingFlapAngle
      rig.wingR.rotation.z = st.wingFlapAngle
      rig.tailPivot.rotation.set(-st.bodyPitch * 0.35 + Math.sin(elapsed * 4.2 + i) * 0.04, st.tailSway, 0)

      rig.legL.thigh.rotation.x = expDamp(rig.legL.thigh.rotation.x, legLThigh, 18.0, safeDt)
      rig.legL.tarsus.rotation.x = expDamp(rig.legL.tarsus.rotation.x, legLTarsus, 18.0, safeDt)
      rig.legL.foot.rotation.x = -(rig.legL.thigh.rotation.x + rig.legL.tarsus.rotation.x) * 0.85

      rig.legR.thigh.rotation.x = expDamp(rig.legR.thigh.rotation.x, legRThigh, 18.0, safeDt)
      rig.legR.tarsus.rotation.x = expDamp(rig.legR.tarsus.rotation.x, legRTarsus, 18.0, safeDt)
      rig.legR.foot.rotation.x = -(rig.legR.thigh.rotation.x + rig.legR.tarsus.rotation.x) * 0.85

      const blink = ((elapsed * 0.52 + i * 0.31) % 1.0) > 0.955
      for (let e = 0; e < rig.eyelids.length; e++) {
        rig.eyelids[e].visible = blink
      }
    }
  }

  return { group, birds, nocturnalMaterials: [], update }
}

// ============================================================================
// 3. Hero Creature Group 2: Vịt Bầu Suối (Northern Stream Ducks)
// ============================================================================

export type StreamDuckVariant = 'drake' | 'hen'

export interface StreamDuckRigOptions {
  variant?: StreamDuckVariant
  scale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface StreamDuckRig {
  group: THREE.Group
  variant: StreamDuckVariant
  bodyPivot: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  tailPivot: THREE.Group
  wingL: THREE.Group
  wingR: THREE.Group
  paddleL: THREE.Group
  paddleR: THREE.Group
  wakeRipple: THREE.Mesh
  update(dt: number, elapsed: number): void
}

export function createStreamDuckRig(options: StreamDuckRigOptions = {}): StreamDuckRig {
  const variant: StreamDuckVariant = options.variant ?? 'drake'
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 53
  const sharedUniforms = options.sharedUniforms
  const isDrake = variant === 'drake'

  const group = new THREE.Group()
  group.name = `stream_duck_rig_${variant}`

  const bodyMat = createGhibliGouacheMaterial({
    color: isDrake ? '#c7bfae' : '#b78552',
    roughness: 0.84,
    sharedUniforms,
  })
  const breastMat = createGhibliGouacheMaterial({
    color: isDrake ? '#7d442b' : '#9c6b3d',
    roughness: 0.84,
    sharedUniforms,
  })
  const headMat = createGhibliGouacheMaterial({
    color: isDrake ? '#1f6457' : '#8c5d36',
    roughness: 0.8,
    sharedUniforms,
  })
  const ringMat = createGhibliGouacheMaterial({
    color: '#f5f2e6',
    roughness: 0.84,
    sharedUniforms,
  })
  const speculumMat = createGhibliGouacheMaterial({
    color: '#296c7d',
    roughness: 0.8,
    sharedUniforms,
  })
  const billMat = createGhibliGouacheMaterial({
    color: isDrake ? '#e0b03e' : '#cc8e39',
    roughness: 0.78,
    sharedUniforms,
  })
  const paddleMat = createGhibliGouacheMaterial({
    color: '#de782c',
    roughness: 0.82,
    side: THREE.DoubleSide,
    sharedUniforms,
  })
  const eyeMat = createGhibliGouacheMaterial({
    color: '#241d1a',
    roughness: 0.76,
    sharedUniforms,
  })
  const wakeMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.foamCream,
    roughness: 0.88,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    sharedUniforms,
  })
  wakeMat.depthWrite = false

  // Translucent foamCream V-ripple ring on water surface (stays level while body tips up!)
  const wakeShape = new THREE.Shape()
  wakeShape.moveTo(0, 0.25)
  wakeShape.quadraticCurveTo(0.18, 0.04, 0.27, -0.32)
  wakeShape.lineTo(0.21, -0.34)
  wakeShape.quadraticCurveTo(0.13, 0.01, 0, 0.18)
  wakeShape.quadraticCurveTo(-0.13, 0.01, -0.21, -0.34)
  wakeShape.lineTo(-0.27, -0.32)
  wakeShape.quadraticCurveTo(-0.18, 0.04, 0, 0.25)
  const wakeGeo = new THREE.ShapeGeometry(wakeShape, 10)
  wakeGeo.rotateX(-Math.PI * 0.5)
  const wakeRipple = new THREE.Mesh(wakeGeo, wakeMat)
  wakeRipple.name = 'wakeRipple'
  wakeRipple.position.set(0, 0.006, 0.02)
  group.add(wakeRipple)

  const bodyPivot = new THREE.Group()
  bodyPivot.name = 'bodyPivot'
  bodyPivot.position.set(0, 0.015, 0)
  group.add(bodyPivot)

  // Buoyant watercraft-hull LatheGeometry duck body
  const hullGeo = createBoatKeelLatheGeometry(
    [
      [-0.20, 0.014],
      [-0.14, 0.066],
      [-0.05, 0.104],
      [0.05, 0.108],
      [0.14, 0.088],
      [0.19, 0.036],
    ],
    1.12,
    0.08,
    0.22,
    18
  )
  bodyPivot.add(new THREE.Mesh(hullGeo, bodyMat))

  const breastGeo = applySoftSphericalNormals(new THREE.SphereGeometry(0.086, 12, 10), 0, 0, 0, 0.65)
  breastGeo.scale(1.04, 0.78, 0.92)
  const breastMesh = new THREE.Mesh(breastGeo, breastMat)
  breastMesh.position.set(0, 0.014, 0.115)
  bodyPivot.add(breastMesh)

  // S-curved duck neck + white drake collar ring + spatulate yellow bill
  const neckPivot = new THREE.Group()
  neckPivot.name = 'neckPivot'
  neckPivot.position.set(0, 0.052, 0.138)
  bodyPivot.add(neckPivot)

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.01, 0),
    new THREE.Vector3(0, 0.045, 0.022),
    new THREE.Vector3(0, 0.105, 0.006),
  ])
  neckPivot.add(new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 10, 0.031, 10, false), headMat))

  if (isDrake) {
    const collarGeo = new THREE.TorusGeometry(0.032, 0.0065, 7, 14)
    collarGeo.rotateX(Math.PI * 0.45)
    const collar = new THREE.Mesh(collarGeo, ringMat)
    collar.position.set(0, 0.026, 0.015)
    neckPivot.add(collar)
  }

  const headPivot = new THREE.Group()
  headPivot.name = 'headPivot'
  headPivot.position.set(0, 0.112, 0.008)
  neckPivot.add(headPivot)

  const skullGeo = applySoftSphericalNormals(new THREE.SphereGeometry(0.038, 12, 10), 0, 0, 0, 0.65)
  skullGeo.scale(0.88, 0.88, 1.18)
  headPivot.add(new THREE.Mesh(skullGeo, headMat))

  // Flat ochre-yellow spatulate duck bill
  const billShape = new THREE.Shape()
  billShape.moveTo(-0.017, 0)
  billShape.quadraticCurveTo(-0.021, 0.032, -0.014, 0.052)
  billShape.quadraticCurveTo(0, 0.062, 0.014, 0.052)
  billShape.quadraticCurveTo(0.021, 0.032, 0.017, 0)
  billShape.closePath()
  const billGeo = new THREE.ExtrudeGeometry(billShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.002,
    bevelSegments: 2,
  })
  billGeo.rotateX(Math.PI * 0.52)
  const billMesh = new THREE.Mesh(billGeo, billMat)
  billMesh.position.set(0, -0.002, 0.034)
  headPivot.add(billMesh)

  const wingL = new THREE.Group()
  wingL.name = 'wingL'
  const wingR = new THREE.Group()
  wingR.name = 'wingR'
  bodyPivot.add(wingL, wingR)

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 7, 6), eyeMat)
    eye.position.set(s * 0.029, 0.008, 0.016)
    headPivot.add(eye)

    const wCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.008, 0.05),
      new THREE.Vector3(s * 0.016, 0.002, -0.04),
      new THREE.Vector3(s * 0.005, 0.006, -0.14),
    ])
    const wGeo = new THREE.TubeGeometry(wCurve, 10, 0.032, 8, false)
    wGeo.scale(0.36, 0.95, 1.0)
    const wNode = s < 0 ? wingL : wingR
    wNode.position.set(s * 0.088, 0.035, 0.01)
    wNode.add(new THREE.Mesh(wGeo, bodyMat))

    const specGeo = new THREE.BoxGeometry(0.008, 0.018, 0.058)
    const spec = new THREE.Mesh(specGeo, speculumMat)
    spec.position.set(s * 0.014, -0.004, -0.055)
    wNode.add(spec)
  }

  // Upturned curly drake tail feather (TubeGeometry curl) + pointed fan tail
  const tailPivot = new THREE.Group()
  tailPivot.name = 'tailPivot'
  tailPivot.position.set(0, 0.032, -0.178)
  bodyPivot.add(tailPivot)

  const fanTailGeo = new THREE.ConeGeometry(0.034, 0.075, 7)
  fanTailGeo.scale(1.15, 0.35, 1.0)
  fanTailGeo.rotateX(-Math.PI * 0.36)
  tailPivot.add(new THREE.Mesh(fanTailGeo, bodyMat))

  if (isDrake) {
    const curlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.01, -0.02),
      new THREE.Vector3(0, 0.036, -0.055),
      new THREE.Vector3(0, 0.064, -0.042),
      new THREE.Vector3(0, 0.056, -0.018),
    ])
    const curlMat = createGhibliGouacheMaterial({
      color: '#203632',
      roughness: 0.78,
      sharedUniforms,
    })
    tailPivot.add(new THREE.Mesh(new THREE.TubeGeometry(curlCurve, 12, 0.007, 6, false), curlMat))
  }

  // Submerged alternating webbed paddles (paddleL, paddleR)
  const buildWebbedPaddle = (sideSign: number): THREE.Group => {
    const pGroup = new THREE.Group()
    pGroup.name = sideSign < 0 ? 'paddleL' : 'paddleR'
    pGroup.position.set(sideSign * 0.056, -0.042, -0.035)
    const legStalkGeo = new THREE.CylinderGeometry(0.0055, 0.005, 0.052, 6)
    legStalkGeo.translate(0, -0.026, 0)
    pGroup.add(new THREE.Mesh(legStalkGeo, paddleMat))

    const webShape = new THREE.Shape()
    webShape.moveTo(0, 0)
    webShape.lineTo(-0.024, 0.042)
    webShape.quadraticCurveTo(0, 0.052, 0.024, 0.042)
    webShape.closePath()
    const webGeo = new THREE.ShapeGeometry(webShape)
    webGeo.rotateX(-Math.PI * 0.42)
    const webMesh = new THREE.Mesh(webGeo, paddleMat)
    webMesh.position.set(0, -0.05, 0)
    pGroup.add(webMesh)
    return pGroup
  }

  const paddleL = buildWebbedPaddle(-1)
  const paddleR = buildWebbedPaddle(1)
  bodyPivot.add(paddleL, paddleR)

  group.scale.setScalar(scale)
  enforceGroupGouacheMaterials(group, sharedUniforms)
  wakeRipple.castShadow = false

  const phaseOffset = (seed % 71) * 0.19
  const update = (_dt: number, elapsed: number): void => {
    const t = elapsed + phaseOffset
    const cyc = t % 8.4
    // Occasional dabbling tip-up (head dips underwater while curly tail points skyward!)
    const dabble =
      cyc > 5.8 && cyc < 7.5 ? Math.sin(((cyc - 5.8) / 1.7) * Math.PI) : 0
    bodyPivot.rotation.x = dabble * 1.28 + Math.sin(t * 2.6) * 0.035
    bodyPivot.position.y = 0.015 + Math.sin(t * 2.9) * 0.007 - dabble * 0.025
    neckPivot.rotation.x = dabble * 0.35 + Math.sin(t * 3.1) * 0.05
    tailPivot.rotation.y = Math.sin(t * 9.5) * (cyc > 7.5 && cyc < 8.1 ? 0.34 : 0.05)

    const padSpeed = dabble > 0.2 ? 11.0 : 6.4
    paddleL.rotation.x = Math.sin(t * padSpeed) * 0.65
    paddleR.rotation.x = -Math.sin(t * padSpeed) * 0.65
    const ripplePulse = 0.92 + 0.14 * Math.sin(t * 3.8)
    wakeRipple.scale.set(ripplePulse, 1, ripplePulse)
  }

  return {
    group,
    variant,
    bodyPivot,
    neckPivot,
    headPivot,
    tailPivot,
    wingL,
    wingR,
    paddleL,
    paddleR,
    wakeRipple,
    update,
  }
}

export interface StreamDuckFlockOptions {
  loopPointsXZ?: ReadonlyArray<[number, number]>
  centerXZ?: [number, number]
  radiusM?: number
  waterY?: number
  count?: number
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface StreamDuckFlockResult {
  group: THREE.Group
  ducks: StreamDuckRig[]
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  update(dt: number, elapsed: number): void
}

export function createStreamDuckFlockGroup(
  options: StreamDuckFlockOptions = {}
): StreamDuckFlockResult {
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const r = options.radiusM ?? 1.25
  const waterY = options.waterY ?? 0
  const count = Math.max(1, options.count ?? 3)
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 409
  const sharedUniforms = options.sharedUniforms

  const rawPts: ReadonlyArray<[number, number]> = options.loopPointsXZ ?? [
    [cx - r * 0.72, cz - r * 0.58],
    [cx + r * 0.68, cz - r * 0.45],
    [cx + r * 0.82, cz + r * 0.56],
    [cx - r * 0.55, cz + r * 0.68],
  ]
  const curve = new THREE.CatmullRomCurve3(
    rawPts.map(([px, pz]) => new THREE.Vector3(px, waterY, pz)),
    true,
    'centripetal'
  )
  curve.updateArcLengths()
  const loopLen = Math.max(0.5, curve.getLength())

  const group = new THREE.Group()
  group.name = 'northern_stream_duck_flock'
  const ducks: StreamDuckRig[] = []
  const uArr = new Float32Array(count)
  const yawArr = new Float32Array(count)
  const pitchArr = new Float32Array(count)
  const rollArr = new Float32Array(count)

  for (let i = 0; i < count; i++) {
    const duck = createStreamDuckRig({
      variant: i % 2 === 0 ? 'drake' : 'hen',
      scale: dioramaScale * (i % 2 === 0 ? 1.02 : 0.94),
      seed: seed + i * 31,
      sharedUniforms,
    })
    const u0 = (i / count) % 1.0
    uArr[i] = u0
    sampleClosedCurveZeroGC(curve, u0, _v3B, _tanA)
    const initYaw = Math.atan2(_tanA.x, _tanA.z)
    yawArr[i] = initYaw
    duck.group.position.set(_v3B.x, waterY, _v3B.z)
    duck.group.rotation.y = initYaw
    group.add(duck.group)
    ducks.push(duck)
  }

  const update = (dt: number, elapsed: number): void => {
    const safeDt = Math.max(0.0001, Math.min(0.08, dt))
    for (let i = 0; i < count; i++) {
      const duck = ducks[i]
      const cyc = (elapsed + i * 2.9) % 9.2
      const isDabbling = cyc > 6.4 && cyc < 8.1
      const dabbleEnv = isDabbling ? Math.sin(((cyc - 6.4) / 1.7) * Math.PI) : 0
      const swimSpeed = (isDabbling ? 0.08 : 0.42) * dioramaScale
      uArr[i] = (uArr[i] + (swimSpeed * safeDt) / loopLen) % 1.0

      const curv = sampleClosedCurveZeroGC(curve, uArr[i], _v3B, _tanA)
      const desiredYaw = Math.atan2(_tanA.x, _tanA.z)
      yawArr[i] = expDampAngle(yawArr[i], desiredYaw, 5.5, safeDt)
      rollArr[i] = expDamp(rollArr[i], Math.max(-0.22, Math.min(0.22, -curv * 0.35)), 6.0, safeDt)
      pitchArr[i] = expDamp(
        pitchArr[i],
        dabbleEnv * 1.32 + Math.sin(elapsed * 2.7 + i * 1.4) * 0.035,
        8.5,
        safeDt
      )

      const lateralOffset = (i % 2 === 0 ? 1 : -1) * 0.09 * dioramaScale
      const nx = -_tanA.z
      const nz = _tanA.x
      duck.group.position.set(
        _v3B.x + nx * lateralOffset,
        waterY,
        _v3B.z + nz * lateralOffset
      )
      duck.group.rotation.y = yawArr[i]

      duck.bodyPivot.position.y =
        0.015 + Math.sin(elapsed * 3.1 + i * 1.9) * 0.008 - dabbleEnv * 0.026
      duck.bodyPivot.rotation.set(pitchArr[i], 0, rollArr[i])
      duck.neckPivot.rotation.x = dabbleEnv * 0.32 + Math.sin(elapsed * 3.6 + i) * 0.05
      duck.headPivot.rotation.y = dabbleEnv < 0.1 ? Math.sin(elapsed * 1.8 + i * 2.1) * 0.22 : 0

      // Brisk tail-wag shake right after resurfacing from dabble!
      const isShakingTail = cyc >= 8.1 && cyc < 8.75
      duck.tailPivot.rotation.y = Math.sin(elapsed * 18.0 + i) * (isShakingTail ? 0.36 : 0.04)

      const padOmega = isDabbling ? 11.5 : 6.8
      duck.paddleL.rotation.x = Math.sin(elapsed * padOmega + i) * 0.68
      duck.paddleR.rotation.x = -Math.sin(elapsed * padOmega + i) * 0.68
      const wakeScale = 0.88 + 0.18 * Math.sin(elapsed * 4.2 + i * 1.3) + dabbleEnv * 0.22
      duck.wakeRipple.scale.set(wakeScale, 1, wakeScale)
    }
  }

  return { group, ducks, nocturnalMaterials: [], update }
}

// ============================================================================
// 4A. Hero Creature Group 3A: Multi-Joint Wading Cò Trắng (Egretta garzetta)
// ============================================================================

export interface EgretWadingLegJoints {
  tibiotarsus: THREE.Group
  ankleHinge: THREE.Group
  tarsus: THREE.Group
  foot: THREE.Group
}

export interface SculptedWhiteEgretOptions {
  scale?: number
  seed?: number
  walkRadiusM?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface SculptedWhiteEgretRig {
  group: THREE.Group
  pelvisPivot: THREE.Group
  neckBase: THREE.Group
  neckMid: THREE.Group
  headNode: THREE.Group
  lowerMandible: THREE.Group
  breastPlumesPivot: THREE.Group
  backPlumesPivot: THREE.Group
  wingL: THREE.Group
  wingR: THREE.Group
  legL: EgretWadingLegJoints
  legR: EgretWadingLegJoints
  update(dt: number, elapsed: number): void
}

function buildEgretWadingLeg(
  sideSign: number,
  hipX: number,
  hipY: number,
  legMat: THREE.Material,
  yellowToeMat: THREE.Material
): EgretWadingLegJoints {
  const toeRadius = 0.005
  const tibioLen = (hipY - toeRadius) * 0.48
  const tarsusLen = (hipY - toeRadius) * 0.52

  const tibiotarsus = new THREE.Group()
  tibiotarsus.name = sideSign < 0 ? 'egret_legL' : 'egret_legR'
  tibiotarsus.position.set(sideSign * hipX, hipY, -0.01)

  const tibioGeo = new THREE.CylinderGeometry(0.0065, 0.013, tibioLen, 8)
  tibioGeo.translate(0, -tibioLen * 0.5, 0)
  tibiotarsus.add(new THREE.Mesh(tibioGeo, legMat))

  const ankleHinge = new THREE.Group()
  ankleHinge.name = sideSign < 0 ? 'ankleHingeL' : 'ankleHingeR'
  ankleHinge.position.set(0, -tibioLen, 0)
  tibiotarsus.add(ankleHinge)

  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 7, 6), legMat)
  ankleHinge.add(knob)

  const tarsus = new THREE.Group()
  tarsus.name = sideSign < 0 ? 'tarsusL' : 'tarsusR'
  ankleHinge.add(tarsus)

  const tarsusGeo = new THREE.CylinderGeometry(0.0045, 0.0062, tarsusLen, 8)
  tarsusGeo.translate(0, -tarsusLen * 0.5, 0)
  tarsus.add(new THREE.Mesh(tarsusGeo, legMat))

  const foot = new THREE.Group()
  foot.name = sideSign < 0 ? 'egretFootL' : 'egretFootR'
  foot.position.set(0, -tarsusLen, 0)
  tarsus.add(foot)

  // Signature Egretta garzetta bright golden-yellow splayed toes (ref_04.jpg)
  for (const yaw of [-0.48, 0.0, 0.48]) {
    const toeGeo = new THREE.CylinderGeometry(0.0028, 0.0045, 0.058, 6)
    toeGeo.rotateX(Math.PI * 0.5)
    toeGeo.translate(0, 0, 0.028)
    const toe = new THREE.Mesh(toeGeo, yellowToeMat)
    toe.rotation.y = yaw
    foot.add(toe)
  }
  const hindToeGeo = new THREE.CylinderGeometry(0.0025, 0.004, 0.028, 6)
  hindToeGeo.rotateX(-Math.PI * 0.5)
  hindToeGeo.translate(0, 0, -0.014)
  foot.add(new THREE.Mesh(hindToeGeo, yellowToeMat))

  return { tibiotarsus, ankleHinge, tarsus, foot }
}

export function createSculptedWhiteEgretRig(
  options: SculptedWhiteEgretOptions = {}
): SculptedWhiteEgretRig {
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 613
  const walkRadiusM = options.walkRadiusM ?? 0.0
  const sharedUniforms = options.sharedUniforms

  const group = new THREE.Group()
  group.name = 'sculpted_white_egret_rig'
  const hipY = 0.365

  const ivoryMat = createGhibliGouacheMaterial({
    color: '#f8f6ee',
    roughness: 0.84,
    shadowCoolTint: 0.34,
    sharedUniforms,
  })
  const plumeMat = createGhibliGouacheMaterial({
    color: '#fbf9f2',
    roughness: 0.86,
    sharedUniforms,
  })
  const daggerBeakMat = createGhibliGouacheMaterial({
    color: '#252a30',
    roughness: 0.78,
    sharedUniforms,
  })
  const loreMat = createGhibliGouacheMaterial({
    color: '#d8cf52',
    roughness: 0.8,
    sharedUniforms,
  })
  const darkLegMat = createGhibliGouacheMaterial({
    color: '#2b3236',
    roughness: 0.82,
    sharedUniforms,
  })
  const yellowToeMat = createGhibliGouacheMaterial({
    color: '#e2c444',
    roughness: 0.8,
    sharedUniforms,
  })

  const pelvisPivot = new THREE.Group()
  pelvisPivot.name = 'pelvisPivot'
  pelvisPivot.position.set(0, hipY, 0)
  group.add(pelvisPivot)

  // Sleek teardrop LatheGeometry ivory body (ref_04.jpg)
  const bodyGeo = createBoatKeelLatheGeometry(
    [
      [-0.175, 0.012],
      [-0.120, 0.046],
      [-0.045, 0.074],
      [0.035, 0.082],
      [0.105, 0.066],
      [0.145, 0.030],
    ],
    0.78,
    0.16,
    0.12,
    18
  )
  const bodyMesh = new THREE.Mesh(bodyGeo, ivoryMat)
  bodyMesh.rotation.x = -0.14
  bodyMesh.position.set(0, 0.025, 0.01)
  pelvisPivot.add(bodyMesh)

  // Delicate lacy trailing breeding plumes (aigrettes) along breast & scapular back (ref_04.jpg)
  const breastPlumesPivot = new THREE.Group()
  breastPlumesPivot.name = 'breastPlumesPivot'
  breastPlumesPivot.position.set(0, 0.005, 0.118)
  pelvisPivot.add(breastPlumesPivot)
  for (let p = -2; p <= 2; p++) {
    const pCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(p * 0.009, 0.015, 0),
      new THREE.Vector3(p * 0.013, -0.045, 0.018),
      new THREE.Vector3(p * 0.016, -0.095, -0.005),
    ])
    breastPlumesPivot.add(new THREE.Mesh(new THREE.TubeGeometry(pCurve, 8, 0.0038, 5, false), plumeMat))
  }

  const backPlumesPivot = new THREE.Group()
  backPlumesPivot.name = 'backPlumesPivot'
  backPlumesPivot.position.set(0, 0.068, -0.035)
  pelvisPivot.add(backPlumesPivot)
  for (let p = -2; p <= 2; p++) {
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(p * 0.011, 0, 0),
      new THREE.Vector3(p * 0.015, 0.014, -0.095),
      new THREE.Vector3(p * 0.019, -0.012, -0.185),
    ])
    backPlumesPivot.add(new THREE.Mesh(new THREE.TubeGeometry(bCurve, 9, 0.0036, 5, false), plumeMat))
  }

  const wingL = new THREE.Group()
  wingL.name = 'wingL'
  const wingR = new THREE.Group()
  wingR.name = 'wingR'
  pelvisPivot.add(wingL, wingR)
  for (const s of [-1, 1]) {
    const wCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.012, 0.06),
      new THREE.Vector3(s * 0.014, -0.006, -0.04),
      new THREE.Vector3(s * 0.005, -0.022, -0.145),
    ])
    const wGeo = new THREE.TubeGeometry(wCurve, 10, 0.028, 8, false)
    wGeo.scale(0.35, 1.25, 1.0)
    const wTarget = s < 0 ? wingL : wingR
    wTarget.position.set(s * 0.056, 0.042, 0.02)
    wTarget.add(new THREE.Mesh(wGeo, ivoryMat))
  }

  // True 3-Joint Articulated S-Curve Neck (neckBase -> neckMid -> headNode)
  const neckBase = new THREE.Group()
  neckBase.name = 'neckBase'
  neckBase.position.set(0, 0.048, 0.118)
  pelvisPivot.add(neckBase)

  const seg1Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.008, -0.005),
    new THREE.Vector3(0, 0.042, 0.042),
    new THREE.Vector3(0, 0.098, 0.048),
  ])
  neckBase.add(new THREE.Mesh(new THREE.TubeGeometry(seg1Curve, 10, 0.021, 9, false), ivoryMat))

  const neckMid = new THREE.Group()
  neckMid.name = 'neckMid'
  neckMid.position.set(0, 0.096, 0.046)
  neckBase.add(neckMid)

  const seg2Curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.005, 0),
    new THREE.Vector3(0, 0.058, -0.036),
    new THREE.Vector3(0, 0.122, -0.028),
  ])
  neckMid.add(new THREE.Mesh(new THREE.TubeGeometry(seg2Curve, 10, 0.016, 9, false), ivoryMat))

  const headNode = new THREE.Group()
  headNode.name = 'headNode'
  headNode.position.set(0, 0.120, -0.026)
  neckMid.add(headNode)

  const headGeo = applySoftSphericalNormals(new THREE.SphereGeometry(0.024, 12, 10), 0, 0, 0, 0.65)
  headGeo.scale(0.80, 0.84, 1.32)
  headNode.add(new THREE.Mesh(headGeo, ivoryMat))

  // Trailing white occipital crest plumes + yellow lore + black dagger beak
  const crestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.012, -0.015),
    new THREE.Vector3(0, 0.006, -0.068),
    new THREE.Vector3(0, -0.012, -0.105),
  ])
  headNode.add(new THREE.Mesh(new THREE.TubeGeometry(crestCurve, 8, 0.0032, 5, false), plumeMat))

  const upperBeakGeo = new THREE.ConeGeometry(0.0085, 0.118, 8)
  upperBeakGeo.rotateX(Math.PI * 0.5)
  upperBeakGeo.translate(0, 0.002, 0.078)
  headNode.add(new THREE.Mesh(upperBeakGeo, daggerBeakMat))

  const lowerMandible = new THREE.Group()
  lowerMandible.name = 'lowerMandible'
  lowerMandible.position.set(0, -0.003, 0.022)
  const lowerBeakGeo = new THREE.ConeGeometry(0.0062, 0.108, 7)
  lowerBeakGeo.rotateX(Math.PI * 0.5)
  lowerBeakGeo.translate(0, 0, 0.054)
  lowerMandible.add(new THREE.Mesh(lowerBeakGeo, daggerBeakMat))
  headNode.add(lowerMandible)

  for (const s of [-1, 1]) {
    const lore = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 5), loreMat)
    lore.scale.set(0.5, 0.8, 1.5)
    lore.position.set(s * 0.016, 0.003, 0.022)
    headNode.add(lore)
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 7, 6), daggerBeakMat)
    eye.position.set(s * 0.018, 0.005, 0.013)
    headNode.add(eye)
  }

  const legL = buildEgretWadingLeg(-1, 0.036, hipY, darkLegMat, yellowToeMat)
  const legR = buildEgretWadingLeg(1, 0.036, hipY, darkLegMat, yellowToeMat)
  group.add(legL.tibiotarsus, legR.tibiotarsus)

  group.scale.setScalar(scale)
  enforceGroupGouacheMaterials(group, sharedUniforms)

  let nBasePitch = 0
  let nMidPitch = 0
  let headPitch = 0
  let headYaw = 0
  const phaseOffset = (seed % 89) * 0.23

  const update = (dt: number, elapsed: number): void => {
    const safeDt = Math.max(0.0001, Math.min(0.08, dt))
    const t = elapsed + phaseOffset
    const cyc = t % 9.0

    let tgtBase = 0.04
    let tgtMid = -0.08
    let tgtHead = 0.08
    let tgtHeadYaw = 0
    let tgtBodyPitch = 0
    let jawOpen = 0
    let strideAmp = 0

    if (cyc < 4.6) {
      // Stealthy high-stepping heron walk + head-stabilized scanning
      strideAmp = 1.0
      const stepPhase = cyc * 2.4
      tgtBase = 0.08 - Math.sin(stepPhase * 2.0) * 0.06
      tgtMid = -0.10 + Math.sin(stepPhase * 2.0) * 0.05
      tgtHead = 0.06
      tgtHeadYaw = Math.sin(cyc * 1.4) * 0.24
      if (walkRadiusM > 0.01) {
        const loopAng = elapsed * 0.38 + phaseOffset
        group.position.x = Math.cos(loopAng) * walkRadiusM
        group.position.z = Math.sin(loopAng) * walkRadiusM
        group.rotation.y = Math.atan2(-Math.sin(loopAng), Math.cos(loopAng))
      }
    } else if (cyc < 6.3) {
      // Coiled S-silhouette laser-aiming down at shallow fish
      tgtBodyPitch = 0.16
      tgtBase = 0.34
      tgtMid = -0.48
      tgtHead = 0.56
    } else if (cyc < 6.68) {
      // Rapid S-neck uncoil fish-spear strike!
      tgtBodyPitch = 0.36
      tgtBase = 0.92
      tgtMid = 0.38
      tgtHead = 0.28
      jawOpen = 0.22
    } else if (cyc < 7.85) {
      // Swallow head-toss skyward with throat gulp!
      const tossBob = Math.sin((cyc - 6.68) * 14.0) * 0.08
      tgtBodyPitch = -0.10
      tgtBase = -0.22 + tossBob
      tgtMid = 0.14
      tgtHead = -0.44 + tossBob
      jawOpen = 0.08
    } else {
      // Calm poised S-curve lookout
      tgtBase = 0.02
      tgtMid = -0.06
      tgtHead = 0.06
    }

    const stiff = cyc >= 6.3 && cyc < 6.68 ? 32.0 : 10.0
    nBasePitch = expDamp(nBasePitch, tgtBase, stiff, safeDt)
    nMidPitch = expDamp(nMidPitch, tgtMid, stiff, safeDt)
    headPitch = expDamp(headPitch, tgtHead, stiff, safeDt)
    headYaw = expDamp(headYaw, tgtHeadYaw, 9.0, safeDt)

    pelvisPivot.rotation.x = expDamp(pelvisPivot.rotation.x, tgtBodyPitch, 10.0, safeDt)
    neckBase.rotation.x = nBasePitch
    neckMid.rotation.x = nMidPitch
    headNode.rotation.set(headPitch, headYaw, 0)
    lowerMandible.rotation.x = jawOpen

    // High-stepping heron knee-lifts (ankleHinge flexes during swing while stance foot stays flush!)
    const walkWave = Math.sin(t * 2.4) * strideAmp
    const liftL = Math.max(0, walkWave)
    const liftR = Math.max(0, -walkWave)

    legL.tibiotarsus.rotation.x = -walkWave * 0.34 - liftL * 0.36
    legL.ankleHinge.rotation.x = liftL * 0.95
    legL.foot.rotation.x = -(legL.tibiotarsus.rotation.x + legL.ankleHinge.rotation.x) * 0.88 + liftL * 0.32

    legR.tibiotarsus.rotation.x = walkWave * 0.34 - liftR * 0.36
    legR.ankleHinge.rotation.x = liftR * 0.95
    legR.foot.rotation.x = -(legR.tibiotarsus.rotation.x + legR.ankleHinge.rotation.x) * 0.88 + liftR * 0.32

    pelvisPivot.rotation.z = walkWave * 0.045
    breastPlumesPivot.rotation.x = Math.sin(t * 2.8) * 0.06 - pelvisPivot.rotation.x * 0.5
    backPlumesPivot.rotation.x = Math.sin(t * 2.5 + 1.1) * 0.05
  }

  return {
    group,
    pelvisPivot,
    neckBase,
    neckMid,
    headNode,
    lowerMandible,
    breastPlumesPivot,
    backPlumesPivot,
    wingL,
    wingR,
    legL,
    legR,
    update,
  }
}

// ============================================================================
// 4B. Hero Creature Group 3B: Soaring 2-Joint Cambered Wing Egret
// ============================================================================

export interface SoaringEgretBirdOptions {
  scale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface SoaringEgretBirdRig {
  group: THREE.Group
  fuselagePivot: THREE.Group
  innerWingL: THREE.Group
  outerWingTipL: THREE.Group
  innerWingR: THREE.Group
  outerWingTipR: THREE.Group
  tailPivot: THREE.Group
  trailingLegsPivot: THREE.Group
  applyWingbeatPhase(phaseRad: number, flapEnvelope?: number): void
  update(dt: number, elapsed: number): void
}

function createCamberedWingSegmentGeo(
  spanM: number,
  rootChordM: number,
  tipChordM: number,
  sweepZ: number,
  camberArchY: number,
  isOuterTip: boolean
): THREE.BufferGeometry {
  // Builds a cambered 3D airfoil ribbon along +X (mirrored via scale.x = -1 for left wing)
  const cols = 6
  const rows = 4
  const positions: number[] = []
  const indices: number[] = []

  for (let i = 0; i <= cols; i++) {
    const u = i / cols
    const x = u * spanM
    const chord = rootChordM + (tipChordM - rootChordM) * (isOuterTip ? Math.pow(u, 0.75) : u)
    const leadZ = sweepZ * u * u
    const archSpan = Math.sin(u * Math.PI) * camberArchY * 0.45
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      const z = leadZ + (0.36 - v) * chord
      const chordCamber = Math.sin(v * Math.PI) * camberArchY * (1.0 - 0.35 * u)
      positions.push(x, chordCamber + archSpan, z)
    }
  }

  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j
      const b = (i + 1) * (rows + 1) + j
      const c = (i + 1) * (rows + 1) + (j + 1)
      const d = i * (rows + 1) + (j + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function createSoaringEgretBirdRig(
  options: SoaringEgretBirdOptions = {}
): SoaringEgretBirdRig {
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 701
  const sharedUniforms = options.sharedUniforms

  const group = new THREE.Group()
  group.name = 'soaring_egret_bird_rig'

  const ivoryWingMat = createGhibliGouacheMaterial({
    color: '#f8f6ee',
    roughness: 0.82,
    side: THREE.DoubleSide,
    shadowCoolTint: 0.32,
    sharedUniforms,
  })
  const beakMat = createGhibliGouacheMaterial({
    color: '#262b31',
    roughness: 0.78,
    sharedUniforms,
  })
  const yellowFootMat = createGhibliGouacheMaterial({
    color: '#e0c243',
    roughness: 0.8,
    sharedUniforms,
  })

  const fuselagePivot = new THREE.Group()
  fuselagePivot.name = 'fuselagePivot'
  group.add(fuselagePivot)

  const bodyGeo = createBoatKeelLatheGeometry(
    [
      [-0.19, 0.012],
      [-0.12, 0.044],
      [-0.02, 0.068],
      [0.08, 0.064],
      [0.16, 0.032],
    ],
    0.78,
    0.18,
    0.14,
    16
  )
  fuselagePivot.add(new THREE.Mesh(bodyGeo, ivoryWingMat))

  // Tucked flight S-neck + black dagger beak
  const flightNeckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0.14),
    new THREE.Vector3(0, -0.015, 0.195),
    new THREE.Vector3(0, 0.035, 0.215),
    new THREE.Vector3(0, 0.042, 0.265),
  ])
  fuselagePivot.add(
    new THREE.Mesh(new THREE.TubeGeometry(flightNeckCurve, 10, 0.018, 8, false), ivoryWingMat)
  )
  const beakGeo = new THREE.ConeGeometry(0.008, 0.115, 7)
  beakGeo.rotateX(Math.PI * 0.5)
  const beak = new THREE.Mesh(beakGeo, beakMat)
  beak.position.set(0, 0.042, 0.325)
  fuselagePivot.add(beak)

  // Fanned flight tail + long trailing heron legs
  const tailPivot = new THREE.Group()
  tailPivot.name = 'tailPivot'
  tailPivot.position.set(0, 0.01, -0.17)
  const tailShape = new THREE.Shape()
  tailShape.moveTo(0, 0)
  tailShape.lineTo(-0.055, -0.105)
  tailShape.quadraticCurveTo(0, -0.125, 0.055, -0.105)
  tailShape.closePath()
  const tailGeo = new THREE.ShapeGeometry(tailShape)
  tailGeo.rotateX(-Math.PI * 0.5)
  tailPivot.add(new THREE.Mesh(tailGeo, ivoryWingMat))
  fuselagePivot.add(tailPivot)

  const trailingLegsPivot = new THREE.Group()
  trailingLegsPivot.name = 'trailingLegsPivot'
  trailingLegsPivot.position.set(0, -0.018, -0.13)
  for (const s of [-1, 1]) {
    const legGeo = new THREE.CylinderGeometry(0.004, 0.0055, 0.28, 6)
    legGeo.rotateX(Math.PI * 0.48)
    const leg = new THREE.Mesh(legGeo, beakMat)
    leg.position.set(s * 0.018, -0.008, -0.14)
    trailingLegsPivot.add(leg)
    const foot = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.042, 5), yellowFootMat)
    foot.rotation.x = -Math.PI * 0.5
    foot.position.set(s * 0.018, -0.015, -0.29)
    trailingLegsPivot.add(foot)
  }
  fuselagePivot.add(trailingLegsPivot)

  // 2-Joint Cambered Wings (innerWing -> outerWingTip)
  const innerSpan = 0.24
  const outerSpan = 0.27
  const innerGeoR = createCamberedWingSegmentGeo(innerSpan, 0.165, 0.135, -0.025, 0.024, false)
  const outerGeoR = createCamberedWingSegmentGeo(outerSpan, 0.135, 0.036, -0.085, 0.016, true)

  const innerWingR = new THREE.Group()
  innerWingR.name = 'innerWingR'
  innerWingR.position.set(0.042, 0.032, 0.03)
  innerWingR.add(new THREE.Mesh(innerGeoR, ivoryWingMat))

  const outerWingTipR = new THREE.Group()
  outerWingTipR.name = 'outerWingTipR'
  outerWingTipR.position.set(innerSpan, 0.004, -0.025)
  outerWingTipR.add(new THREE.Mesh(outerGeoR, ivoryWingMat))
  innerWingR.add(outerWingTipR)

  const innerWingL = new THREE.Group()
  innerWingL.name = 'innerWingL'
  innerWingL.position.set(-0.042, 0.032, 0.03)
  const innerMeshL = new THREE.Mesh(innerGeoR, ivoryWingMat)
  innerMeshL.scale.x = -1
  innerWingL.add(innerMeshL)

  const outerWingTipL = new THREE.Group()
  outerWingTipL.name = 'outerWingTipL'
  outerWingTipL.position.set(-innerSpan, 0.004, -0.025)
  const outerMeshL = new THREE.Mesh(outerGeoR, ivoryWingMat)
  outerMeshL.scale.x = -1
  outerWingTipL.add(outerMeshL)
  innerWingL.add(outerWingTipL)

  fuselagePivot.add(innerWingL, innerWingR)

  group.scale.setScalar(scale)
  enforceGroupGouacheMaterials(group, sharedUniforms)

  const phaseSeed = (seed % 83) * 0.29

  const applyWingbeatPhase = (phaseRad: number, flapEnvelope = 1.0): void => {
    // Inner wing primary stroke + outer primary-feather -0.65 rad phase lag!
    const innerStroke = Math.sin(phaseRad) * 0.56 * flapEnvelope + (1.0 - flapEnvelope) * 0.08
    const outerLagStroke =
      Math.sin(phaseRad - 0.65) * 0.64 * flapEnvelope - (1.0 - flapEnvelope) * 0.06
    const wristPitch = Math.cos(phaseRad - 0.5) * 0.16 * flapEnvelope

    innerWingR.rotation.z = innerStroke
    outerWingTipR.rotation.z = outerLagStroke
    outerWingTipR.rotation.x = wristPitch

    innerWingL.rotation.z = -innerStroke
    outerWingTipL.rotation.z = -outerLagStroke
    outerWingTipL.rotation.x = wristPitch

    fuselagePivot.position.y = -Math.sin(phaseRad) * 0.024 * flapEnvelope
    trailingLegsPivot.rotation.x = Math.sin(phaseRad - 0.8) * 0.06 * flapEnvelope
  }

  const update = (_dt: number, elapsed: number): void => {
    const t = elapsed + phaseSeed
    // Natural cycle: 4.5s rhythmic Studio Ghibli wingbeats -> 2.5s thermal cambered glide
    const cyc = t % 7.0
    const glideBlend =
      cyc < 4.5 ? 1.0 : cyc < 5.0 ? 1.0 - (cyc - 4.5) * 2.0 : cyc > 6.5 ? (cyc - 6.5) * 2.0 : 0.08
    applyWingbeatPhase(t * 7.2, glideBlend)
  }

  return {
    group,
    fuselagePivot,
    innerWingL,
    outerWingTipL,
    innerWingR,
    outerWingTipR,
    tailPivot,
    trailingLegsPivot,
    applyWingbeatPhase,
    update,
  }
}

// ============================================================================
// 5A. Hero Creature Group 4A: 3-Segment Sinuous Cá Lăng & Cá Chép River Fish
// ============================================================================

export type RiverFishVariant = 'ca_lang_catfish' | 'golden_carp'

export interface SinuousRiverFishOptions {
  variant?: RiverFishVariant
  scale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface SinuousRiverFishRig {
  group: THREE.Group
  variant: RiverFishVariant
  headSegment: THREE.Group
  midBodySegment: THREE.Group
  tailPeduncle: THREE.Group
  caudalFin: THREE.Group
  barbelL: THREE.Mesh | null
  barbelR: THREE.Mesh | null
  pectoralFinL: THREE.Group
  pectoralFinR: THREE.Group
  update(dt: number, elapsed: number, speedScale?: number): void
}

export function createSinuousRiverFishRig(
  options: SinuousRiverFishOptions = {}
): SinuousRiverFishRig {
  const variant: RiverFishVariant = options.variant ?? 'ca_lang_catfish'
  const scale = options.scale ?? 1.0
  const seed = options.seed ?? 809
  const sharedUniforms = options.sharedUniforms
  const isCatfish = variant === 'ca_lang_catfish'

  const group = new THREE.Group()
  group.name = `sinuous_fish_rig_${variant}`

  const skinMat = createGhibliGouacheMaterial({
    color: '#ffffff',
    map: getFishScaleGouacheTexture(variant),
    roughness: 0.78,
    sharedUniforms,
  })
  const finMat = createGhibliGouacheMaterial({
    color: isCatfish ? '#556350' : '#ea722c',
    roughness: 0.8,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    sharedUniforms,
  })
  const barbelMat = createGhibliGouacheMaterial({
    color: isCatfish ? '#3b463a' : '#d6682c',
    roughness: 0.82,
    sharedUniforms,
  })
  const eyeMat = createGhibliGouacheMaterial({
    color: '#221d1a',
    roughness: 0.76,
    sharedUniforms,
  })

  // Segment 1: headSegment (+Z snout forward, pivots near center of mass)
  const headSegment = new THREE.Group()
  headSegment.name = 'headSegment'
  group.add(headSegment)

  const headGeo = createBoatKeelLatheGeometry(
    [
      [-0.015, isCatfish ? 0.056 : 0.064],
      [0.045, isCatfish ? 0.054 : 0.060],
      [0.105, isCatfish ? 0.042 : 0.044],
      [0.155, 0.014],
    ],
    isCatfish ? 1.18 : 0.76,
    0.05,
    isCatfish ? 0.34 : 0.06,
    16
  )
  headSegment.add(new THREE.Mesh(headGeo, skinMat))

  let barbelL: THREE.Mesh | null = null
  let barbelR: THREE.Mesh | null = null

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.007, 7, 6), eyeMat)
    eye.position.set(s * (isCatfish ? 0.038 : 0.032), 0.012, 0.105)
    headSegment.add(eye)

    if (isCatfish) {
      // Famous Cá Lăng Sông Gâm long sweeping maxillary whisker barbels!
      const bCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.026, -0.002, 0.142),
        new THREE.Vector3(s * 0.072, -0.010, 0.128),
        new THREE.Vector3(s * 0.108, -0.020, 0.065),
        new THREE.Vector3(s * 0.122, -0.026, -0.015),
      ])
      const bMesh = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 10, 0.0028, 5, false), barbelMat)
      bMesh.name = s < 0 ? 'barbelL' : 'barbelR'
      headSegment.add(bMesh)
      if (s < 0) barbelL = bMesh
      else barbelR = bMesh

      // Shorter mandibular chin barbel
      const chinCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.016, -0.012, 0.132),
        new THREE.Vector3(s * 0.036, -0.026, 0.105),
        new THREE.Vector3(s * 0.046, -0.034, 0.068),
      ])
      headSegment.add(
        new THREE.Mesh(new THREE.TubeGeometry(chinCurve, 6, 0.002, 5, false), barbelMat)
      )
    } else {
      // Short golden carp corner barbels
      const carpBarb = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.016, -0.008, 0.138),
        new THREE.Vector3(s * 0.032, -0.022, 0.122),
      ])
      headSegment.add(
        new THREE.Mesh(new THREE.TubeGeometry(carpBarb, 5, 0.0022, 5, false), barbelMat)
      )
    }
  }

  // Segment 2: midBodySegment (with dorsal fin + pectoralFinL/R)
  const midBodySegment = new THREE.Group()
  midBodySegment.name = 'midBodySegment'
  midBodySegment.position.set(0, 0, -0.01)
  headSegment.add(midBodySegment)

  const midLen = isCatfish ? 0.18 : 0.15
  const midGeo = createBoatKeelLatheGeometry(
    [
      [-midLen, isCatfish ? 0.038 : 0.042],
      [-midLen * 0.5, isCatfish ? 0.052 : 0.062],
      [0.012, isCatfish ? 0.056 : 0.064],
    ],
    isCatfish ? 0.92 : 0.72,
    0.08,
    isCatfish ? 0.18 : 0.04,
    16
  )
  midBodySegment.add(new THREE.Mesh(midGeo, skinMat))

  // Cambered dorsal fin
  const dorsalShape = new THREE.Shape()
  dorsalShape.moveTo(0, 0)
  dorsalShape.quadraticCurveTo(-0.02, isCatfish ? 0.078 : 0.065, -0.075, isCatfish ? 0.058 : 0.052)
  dorsalShape.lineTo(-0.11, 0)
  dorsalShape.closePath()
  const dorsalGeo = new THREE.ShapeGeometry(dorsalShape)
  dorsalGeo.rotateY(Math.PI * 0.5)
  const dorsalFin = new THREE.Mesh(dorsalGeo, finMat)
  dorsalFin.name = 'dorsalFin'
  dorsalFin.position.set(0, isCatfish ? 0.044 : 0.056, -0.02)
  midBodySegment.add(dorsalFin)

  const pectoralFinL = new THREE.Group()
  pectoralFinL.name = 'pectoralFinL'
  const pectoralFinR = new THREE.Group()
  pectoralFinR.name = 'pectoralFinR'
  const pecShape = new THREE.Shape()
  pecShape.moveTo(0, 0)
  pecShape.quadraticCurveTo(0.055, -0.01, 0.075, -0.055)
  pecShape.quadraticCurveTo(0.028, -0.062, 0, -0.022)
  pecShape.closePath()
  const pecGeoR = new THREE.ShapeGeometry(pecShape)
  pecGeoR.rotateX(-Math.PI * 0.36)
  pectoralFinR.position.set(0.038, -0.022, 0.005)
  pectoralFinR.add(new THREE.Mesh(pecGeoR, finMat))

  const pecMeshL = new THREE.Mesh(pecGeoR, finMat)
  pecMeshL.scale.x = -1
  pectoralFinL.position.set(-0.038, -0.022, 0.005)
  pectoralFinL.add(pecMeshL)
  midBodySegment.add(pectoralFinL, pectoralFinR)

  // Segment 3: tailPeduncle (+ catfish adipose fin)
  const tailPeduncle = new THREE.Group()
  tailPeduncle.name = 'tailPeduncle'
  tailPeduncle.position.set(0, 0, -midLen + 0.008)
  midBodySegment.add(tailPeduncle)

  const pedLen = isCatfish ? 0.14 : 0.11
  const pedGeo = createBoatKeelLatheGeometry(
    [
      [-pedLen, 0.015],
      [-pedLen * 0.5, 0.028],
      [0.01, isCatfish ? 0.038 : 0.042],
    ],
    0.72,
    0.05,
    0.05,
    14
  )
  tailPeduncle.add(new THREE.Mesh(pedGeo, skinMat))

  if (isCatfish) {
    const adipShape = new THREE.Shape()
    adipShape.moveTo(0, 0)
    adipShape.quadraticCurveTo(-0.03, 0.032, -0.065, 0.018)
    adipShape.lineTo(-0.075, 0)
    const adipGeo = new THREE.ShapeGeometry(adipShape)
    adipGeo.rotateY(Math.PI * 0.5)
    const adip = new THREE.Mesh(adipGeo, finMat)
    adip.position.set(0, 0.025, -0.025)
    tailPeduncle.add(adip)
  }

  // Segment 4: Forked bilobed caudalFin
  const caudalFin = new THREE.Group()
  caudalFin.name = 'caudalFin'
  caudalFin.position.set(0, 0, -pedLen)
  tailPeduncle.add(caudalFin)

  const tailFinShape = new THREE.Shape()
  tailFinShape.moveTo(0, 0.012)
  tailFinShape.quadraticCurveTo(-0.055, 0.068, -0.115, 0.078)
  tailFinShape.quadraticCurveTo(-0.078, 0.018, -0.048, 0)
  tailFinShape.quadraticCurveTo(-0.078, -0.018, -0.115, -0.078)
  tailFinShape.quadraticCurveTo(-0.055, -0.068, 0, -0.012)
  tailFinShape.closePath()
  const caudalGeo = new THREE.ShapeGeometry(tailFinShape)
  caudalGeo.rotateY(Math.PI * 0.5)
  caudalFin.add(new THREE.Mesh(caudalGeo, finMat))

  group.scale.setScalar(scale)
  enforceGroupGouacheMaterials(group, sharedUniforms)

  const phaseOffset = (seed % 79) * 0.37
  const update = (_dt: number, elapsed: number, speedScale = 1.0): void => {
    const omega = (isCatfish ? 6.8 : 7.6) * speedScale
    const phi = omega * elapsed + phaseOffset
    // True traveling sinusoidal axial body wave: yaw_k = amp_k * sin(omega * t - k * 0.85)
    headSegment.rotation.y = -0.055 * Math.sin(phi)
    midBodySegment.rotation.y = 0.145 * Math.sin(phi - 0.85)
    tailPeduncle.rotation.y = 0.245 * Math.sin(phi - 1.70)
    caudalFin.rotation.y = 0.340 * Math.sin(phi - 2.55)

    pectoralFinL.rotation.z = -0.18 + Math.sin(phi * 0.8) * 0.16
    pectoralFinR.rotation.z = 0.18 - Math.sin(phi * 0.8) * 0.16
  }

  return {
    group,
    variant,
    headSegment,
    midBodySegment,
    tailPeduncle,
    caudalFin,
    barbelL,
    barbelR,
    pectoralFinL,
    pectoralFinR,
    update,
  }
}

export interface SinuousRiverFishSchoolOptions {
  loopPointsXZ?: ReadonlyArray<[number, number]>
  centerXZ?: [number, number]
  radiusM?: number
  swimY?: number
  variants?: ReadonlyArray<RiverFishVariant>
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export function createSinuousRiverFishSchoolGroup(options: SinuousRiverFishSchoolOptions = {}): {
  group: THREE.Group
  fish: SinuousRiverFishRig[]
  update(dt: number, elapsed: number): void
} {
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const r = options.radiusM ?? 1.15
  const swimY = options.swimY ?? -0.18
  const variants = options.variants ?? ['ca_lang_catfish', 'golden_carp', 'golden_carp']
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 911
  const sharedUniforms = options.sharedUniforms

  const rawPts = options.loopPointsXZ ?? [
    [cx - r * 0.65, cz - r * 0.72],
    [cx + r * 0.62, cz - r * 0.48],
    [cx + r * 0.70, cz + r * 0.65],
    [cx - r * 0.58, cz + r * 0.58],
  ]
  const curve = new THREE.CatmullRomCurve3(
    rawPts.map(([px, pz]) => new THREE.Vector3(px, swimY, pz)),
    true,
    'centripetal'
  )
  curve.updateArcLengths()
  const loopLen = Math.max(0.5, curve.getLength())

  const group = new THREE.Group()
  group.name = 'sinuous_river_fish_school'
  const fish: SinuousRiverFishRig[] = []
  const uArr = new Float32Array(variants.length)
  const yawArr = new Float32Array(variants.length)

  for (let i = 0; i < variants.length; i++) {
    const rig = createSinuousRiverFishRig({
      variant: variants[i],
      scale: dioramaScale * (variants[i] === 'ca_lang_catfish' ? 1.08 : 0.92),
      seed: seed + i * 47,
      sharedUniforms,
    })
    const u0 = (i / variants.length) % 1.0
    uArr[i] = u0
    sampleClosedCurveZeroGC(curve, u0, _v3B, _tanA)
    yawArr[i] = Math.atan2(_tanA.x, _tanA.z)
    rig.group.position.set(_v3B.x, swimY - (i % 2) * 0.04, _v3B.z)
    rig.group.rotation.y = yawArr[i]
    group.add(rig.group)
    fish.push(rig)
  }

  const update = (dt: number, elapsed: number): void => {
    const safeDt = Math.max(0.0001, Math.min(0.08, dt))
    for (let i = 0; i < fish.length; i++) {
      const speed = (0.52 + (i % 3) * 0.09) * dioramaScale
      uArr[i] = (uArr[i] + (speed * safeDt) / loopLen) % 1.0
      const curv = sampleClosedCurveZeroGC(curve, uArr[i], _v3B, _tanA)
      yawArr[i] = expDampAngle(yawArr[i], Math.atan2(_tanA.x, _tanA.z), 7.5, safeDt)

      const lat = Math.sin(elapsed * 1.4 + i * 2.1) * 0.08 * dioramaScale
      fish[i].group.position.set(
        _v3B.x - _tanA.z * lat,
        swimY - (i % 2) * 0.045 + Math.sin(elapsed * 2.0 + i) * 0.015,
        _v3B.z + _tanA.x * lat
      )
      fish[i].group.rotation.set(0, yawArr[i], Math.max(-0.24, Math.min(0.24, -curv * 0.4)))
      fish[i].update(safeDt, elapsed, 1.0 + (i % 2) * 0.15)
    }
  }

  return { group, fish, update }
}

// ============================================================================
// 5B. Hero Creature Group 4B: Bướm Phượng Xanh (Papilio paris Swallowtail Swarm)
// ============================================================================

export interface PapilioButterflyRigOptions {
  scale?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface PapilioButterflyRig {
  group: THREE.Group
  wingPivotL: THREE.Group
  wingPivotR: THREE.Group
  setWingFlapAngle(angleRad: number): void
}

let _cachedPapilioRightWingGeo: THREE.BufferGeometry | null = null

function getPapilioRightWingGeometry(): THREE.BufferGeometry {
  if (_cachedPapilioRightWingGeo) return _cachedPapilioRightWingGeo

  // Unilateral right-wing silhouette in XY (then rotated flat to XZ with +X span, +Z forewing, -Z swallowtail)
  const W = 0.108
  const zMin = -0.086
  const zMax = 0.074
  const shape = new THREE.Shape()
  // Start at anterior thorax wing root
  shape.moveTo(0.002, 0.024)
  // Sweeping arched forewing costal margin to rounded falcate apex (ref_02.jpg)
  shape.bezierCurveTo(W * 0.34, 0.068, W * 0.78, zMax, W * 0.98, 0.036)
  // Gently scalloped outer forewing margin down to forewing tornus
  shape.bezierCurveTo(W * 1.02, 0.008, W * 0.88, -0.014, W * 0.66, -0.018)
  // Scalloped crenate hindwing notches leading to the spooned swallowtail!
  shape.quadraticCurveTo(W * 0.68, -0.030, W * 0.58, -0.036)
  shape.quadraticCurveTo(W * 0.55, -0.048, W * 0.45, -0.052)
  // Narrow neck widening into characteristic spatulate/spooned swallowtail (đuôi phượng)!
  shape.bezierCurveTo(W * 0.43, -0.066, W * 0.49, -0.082, W * 0.43, zMin)
  shape.bezierCurveTo(W * 0.36, -0.088, W * 0.34, -0.072, W * 0.35, -0.056)
  // Inner scalloped notch & tornal eyespot lobe back to abdomen margin
  shape.quadraticCurveTo(W * 0.25, -0.062, W * 0.16, -0.048)
  shape.quadraticCurveTo(W * 0.07, -0.034, 0.002, -0.016)
  shape.closePath()

  const geo = new THREE.ShapeGeometry(shape, 10)
  // Rotate so shape X -> +X lateral span, shape Y -> -Z/+Z fore-aft, with gentle dorsal camber
  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i)
    const sz = pos.getY(i)
    const u = Math.max(0, Math.min(1, sx / W))
    const v = Math.max(0, Math.min(1, (sz - zMin) / (zMax - zMin)))
    const camberY = Math.sin(u * Math.PI) * 0.008
    pos.setXYZ(i, sx, camberY, sz)
    uv.setXY(i, u, v)
  }
  pos.needsUpdate = true
  uv.needsUpdate = true
  geo.computeVertexNormals()
  _cachedPapilioRightWingGeo = geo
  return geo
}

export function createPapilioParisButterflyRig(
  options: PapilioButterflyRigOptions = {}
): PapilioButterflyRig {
  const scale = options.scale ?? 1.0
  const sharedUniforms = options.sharedUniforms

  const group = new THREE.Group()
  group.name = 'papilio_paris_butterfly_rig'

  const wingMat = createGhibliGouacheMaterial({
    color: '#ffffff',
    map: getPapilioParisWingTexture(),
    roughness: 0.78,
    side: THREE.DoubleSide,
    sharedUniforms,
  })
  const thoraxMat = createGhibliGouacheMaterial({
    color: '#1e3328',
    roughness: 0.82,
    sharedUniforms,
  })

  // Slender emerald-velvet thorax + abdomen + head + clubbed antennae
  const bodyPts = [
    new THREE.Vector2(0.0015, -0.036),
    new THREE.Vector2(0.0048, -0.018),
    new THREE.Vector2(0.0058, 0.008),
    new THREE.Vector2(0.0045, 0.024),
    new THREE.Vector2(0.001, 0.031),
  ]
  const bodyGeo = new THREE.LatheGeometry(bodyPts, 8)
  bodyGeo.rotateX(Math.PI * 0.5)
  group.add(new THREE.Mesh(bodyGeo, thoraxMat))

  for (const s of [-1, 1]) {
    const antCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.002, 0.003, 0.028),
      new THREE.Vector3(s * 0.014, 0.012, 0.048),
      new THREE.Vector3(s * 0.026, 0.018, 0.064),
    ])
    group.add(new THREE.Mesh(new THREE.TubeGeometry(antCurve, 6, 0.0009, 4, false), thoraxMat))
    const club = new THREE.Mesh(new THREE.SphereGeometry(0.002, 5, 5), thoraxMat)
    club.position.set(s * 0.026, 0.018, 0.064)
    group.add(club)
  }

  const rightWingGeo = getPapilioRightWingGeometry()

  const wingPivotR = new THREE.Group()
  wingPivotR.name = 'wingPivotR'
  wingPivotR.position.set(0.003, 0.002, 0.004)
  wingPivotR.add(new THREE.Mesh(rightWingGeo, wingMat))

  const wingPivotL = new THREE.Group()
  wingPivotL.name = 'wingPivotL'
  wingPivotL.position.set(-0.003, 0.002, 0.004)
  const leftMesh = new THREE.Mesh(rightWingGeo, wingMat)
  leftMesh.scale.x = -1
  wingPivotL.add(leftMesh)

  group.add(wingPivotL, wingPivotR)
  group.scale.setScalar(scale)
  enforceGroupGouacheMaterials(group, sharedUniforms, false)

  const setWingFlapAngle = (angleRad: number): void => {
    wingPivotR.rotation.z = angleRad
    wingPivotL.rotation.z = -angleRad
  }

  return { group, wingPivotL, wingPivotR, setWingFlapAngle }
}

export interface SwallowtailButterflySwarmOptions {
  count?: number
  centerXZ?: [number, number]
  radiusM?: number
  heightRangeM?: [number, number]
  getGroundY?: (x: number, z: number) => number
  dioramaScale?: number
  seed?: number
  sharedUniforms?: GhibliShaderUniforms
}

export interface SwallowtailButterflySwarmResult {
  group: THREE.Group
  butterflies: PapilioButterflyRig[]
  nocturnalMaterials: THREE.MeshStandardMaterial[]
  update(dt: number, elapsed: number): void
}

export function createSwallowtailButterflySwarmGroup(
  options: SwallowtailButterflySwarmOptions = {}
): SwallowtailButterflySwarmResult {
  const count = Math.max(1, options.count ?? 6)
  const [cx, cz] = options.centerXZ ?? [0, 0]
  const radiusM = options.radiusM ?? 1.45
  const [minH, maxH] = options.heightRangeM ?? [0.42, 1.48]
  const getGroundY = options.getGroundY ?? (() => 0)
  const dioramaScale = options.dioramaScale ?? 1.0
  const seed = options.seed ?? 1207
  const sharedUniforms = options.sharedUniforms

  const rng = createDeterministicRng(seed)
  const group = new THREE.Group()
  group.name = 'papilio_paris_butterfly_swarm'

  const butterflies: PapilioButterflyRig[] = []
  // Pre-allocated typed buffers — zero heap allocations inside update(dt, elapsed)!
  const freqX = new Float32Array(count)
  const freqZ = new Float32Array(count)
  const freqY = new Float32Array(count)
  const phase = new Float32Array(count)
  const radX = new Float32Array(count)
  const radZ = new Float32Array(count)
  const flapHz = new Float32Array(count)
  const prevX = new Float32Array(count)
  const prevZ = new Float32Array(count)
  const smoothYaw = new Float32Array(count)

  for (let i = 0; i < count; i++) {
    const rig = createPapilioParisButterflyRig({
      scale: dioramaScale * (0.9 + rng() * 0.25),
      sharedUniforms,
    })
    freqX[i] = 0.42 + rng() * 0.34
    freqZ[i] = 0.64 + rng() * 0.42
    freqY[i] = 1.15 + rng() * 0.65
    phase[i] = rng() * Math.PI * 2
    radX[i] = (0.45 + rng() * 0.55) * radiusM
    radZ[i] = (0.45 + rng() * 0.55) * radiusM
    flapHz[i] = 10.2 + rng() * 3.6 // 10-14 Hz asymmetric clap-and-glide wingbeats!

    const x0 = cx + Math.sin(phase[i]) * radX[i]
    const z0 = cz + Math.sin(phase[i] * 1.5 + 0.8) * radZ[i]
    prevX[i] = x0
    prevZ[i] = z0
    rig.group.position.set(x0, getGroundY(x0, z0) + 0.5 * (minH + maxH), z0)
    group.add(rig.group)
    butterflies.push(rig)
  }

  const update = (dt: number, elapsed: number): void => {
    const safeDt = Math.max(0.0001, Math.min(0.08, dt))
    const midH = 0.5 * (minH + maxH)
    const halfSpanH = 0.5 * (maxH - minH)

    for (let i = 0; i < count; i++) {
      const p = phase[i]
      // Smooth 3D Lissajous / figure-8 floral hovering orbit + gentle traveling wind drift
      const windPush = sampleTravelingWindGust(prevX[i], prevZ[i], elapsed) * 0.14
      const nx =
        cx +
        Math.sin(elapsed * freqX[i] + p) * radX[i] +
        Math.cos(elapsed * freqX[i] * 0.5 - p) * radX[i] * 0.24 +
        windPush
      const nz =
        cz +
        Math.sin(elapsed * freqZ[i] + p * 1.7) * radZ[i] +
        windPush * 0.6

      // Asymmetric 10-14 Hz clap-and-glide wingbeat with brief cambered glide window
      const glideMod = 0.5 + 0.5 * Math.sin(elapsed * 1.35 + p)
      const beatWave = Math.sin(elapsed * Math.PI * 2 * flapHz[i] + p)
      // Asymmetric stroke: brisk high dorsal clap (+1.12 rad) & softer ventral glide (-0.42 rad)
      const shapedStroke = beatWave >= 0 ? Math.pow(beatWave, 0.72) * 1.12 : beatWave * 0.52
      const wingAngle = glideMod > 0.18 ? shapedStroke : 0.18 + Math.sin(elapsed * 5.0 + p) * 0.12
      butterflies[i].setWingFlapAngle(wingAngle)

      const ny =
        getGroundY(nx, nz) +
        midH +
        Math.sin(elapsed * freqY[i] + p) * halfSpanH -
        wingAngle * 0.018

      const vx = nx - prevX[i]
      const vz = nz - prevZ[i]
      if (vx * vx + vz * vz > 1e-7) {
        smoothYaw[i] = expDampAngle(smoothYaw[i], Math.atan2(vx, vz), 8.5, safeDt)
      }
      prevX[i] = nx
      prevZ[i] = nz

      butterflies[i].group.position.set(nx, ny, nz)
      butterflies[i].group.rotation.set(
        -0.16 + Math.sin(elapsed * 3.8 + p) * 0.08,
        smoothYaw[i],
        Math.sin(elapsed * 2.4 + p) * 0.14
      )
    }
  }

  return { group, butterflies, nocturnalMaterials: [], update }
}

// ============================================================================
// 6. 4-Angle Turntable Showcase (7.8m × 6.0m Half-Courtyard / Half-Stream Base)
// ============================================================================

export function createPoultryEgretFaunaShowcaseGroup(
  sharedUniforms?: GhibliShaderUniforms
): HeroObjectBuildResult & { update(dt: number, elapsed: number): void } {
  const group = new THREE.Group()
  group.name = 'nahang_poultry_egret_fauna_showcase'

  const baseGroup = new THREE.Group()
  baseGroup.name = 'courtyardRiverbankDioramaBase'
  group.add(baseGroup)

  // Deep slope-safe foundation skirt (7.8m × 6.0m, y = -2.2m .. 0.0m)
  const skirtMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.riprapWarmGrey,
    roughness: 0.9,
    sharedUniforms,
  })
  const earthMat = createGhibliGouacheMaterial({
    color: '#9e8462',
    roughness: 0.9,
    sharedUniforms,
  })
  const meadowMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.sunlitSage,
    roughness: 0.88,
    sharedUniforms,
  })
  const sandBedMat = createGhibliGouacheMaterial({
    color: '#959883',
    roughness: 0.88,
    sharedUniforms,
  })
  const jadeStreamMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.waterShallowJade,
    roughness: 0.76,
    transparent: true,
    opacity: 0.76,
    sharedUniforms,
  })
  const bambooMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.agedBamboo,
    roughness: 0.85,
    sharedUniforms,
  })
  const grainMat = createGhibliGouacheMaterial({
    color: '#ecc654',
    roughness: 0.82,
    sharedUniforms,
  })

  // Lower foundation block (y = -2.20m .. -0.34m) across full 7.8m × 6.0m footprint
  const skirtGeo = new THREE.BoxGeometry(7.8, 1.86, 6.0)
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat)
  skirtMesh.position.set(0, -1.27, 0)
  baseGroup.add(skirtMesh)

  // Left half (x = -3.9m .. +0.25m): Homestead earthen & grassy courtyard deck (y = -0.34m .. +0.12m)
  const yardSlabGeo = new THREE.BoxGeometry(4.15, 0.46, 6.0)
  const yardSlab = new THREE.Mesh(yardSlabGeo, earthMat)
  yardSlab.position.set(-1.825, -0.11, 0)
  baseGroup.add(yardSlab)

  const turfBorderGeo = new THREE.BoxGeometry(4.05, 0.04, 5.88)
  const turfBorder = new THREE.Mesh(turfBorderGeo, meadowMat)
  turfBorder.position.set(-1.85, 0.12, 0)
  baseGroup.add(turfBorder)

  // Earthen pecking clearing patch in center of courtyard (matching ref_01.jpg!)
  const dirtPatchGeo = new THREE.CylinderGeometry(1.48, 1.56, 0.03, 24)
  const dirtPatch = new THREE.Mesh(dirtPatchGeo, earthMat)
  dirtPatch.position.set(-1.85, 0.135, 0.15)
  baseGroup.add(dirtPatch)

  // Right half (x = +0.25m .. +3.9m): Crystal-jade Sông Gâm shallow stream channel
  const bedGeo = new THREE.BoxGeometry(3.65, 0.08, 6.0)
  const bedMesh = new THREE.Mesh(bedGeo, sandBedMat)
  bedMesh.position.set(2.075, -0.30, 0)
  baseGroup.add(bedMesh)

  for (const sideZ of [-2.92, 2.92]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(3.65, 0.34, 0.16), skirtMat)
    sill.position.set(2.075, -0.17, sideZ)
    baseGroup.add(sill)
  }
  const outerBank = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 6.0), meadowMat)
  outerBank.position.set(3.74, -0.13, 0)
  baseGroup.add(outerBank)

  const waterGeo = new THREE.PlaneGeometry(3.38, 5.68, 12, 16)
  waterGeo.rotateX(-Math.PI * 0.5)
  const waterMesh = new THREE.Mesh(waterGeo, jadeStreamMat)
  waterMesh.position.set(1.94, -0.02, 0)
  baseGroup.add(waterMesh)

  // Braided bamboo winnowing tray (mẹt thóc) + scattered corn grains + mossy bank cobbles + wildflowers
  const trayRim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.026, 8, 22), bambooMat)
  trayRim.rotation.x = Math.PI * 0.5
  trayRim.position.set(-2.65, 0.165, -1.15)
  baseGroup.add(trayRim)
  const trayDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.015, 20), bambooMat)
  trayDisc.position.set(-2.65, 0.155, -1.15)
  baseGroup.add(trayDisc)

  const rng = createDeterministicRng(2026)
  const grainInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.012, 5, 4), grainMat, 42)
  const dummy = new THREE.Object3D()
  for (let i = 0; i < 42; i++) {
    const a = rng() * Math.PI * 2
    const r = rng() * 1.15
    dummy.position.set(-1.85 + Math.cos(a) * r, 0.152, 0.15 + Math.sin(a) * r)
    dummy.scale.set(1.2, 0.6, 0.9)
    dummy.updateMatrix()
    grainInst.setMatrixAt(i, dummy.matrix)
  }
  baseGroup.add(grainInst)

  // Mossy shoreline boulders & blooming wildflower clusters along x ≈ +0.15m bank
  const mossRockMat = createGhibliGouacheMaterial({
    color: '#7d8572',
    roughness: 0.88,
    sharedUniforms,
  })
  const leafMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.richMoss,
    roughness: 0.86,
    sharedUniforms,
  })
  const blossomPinkMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.hoaBanBlush,
    roughness: 0.82,
    sharedUniforms,
  })
  const blossomGoldMat = createGhibliGouacheMaterial({
    color: KAZUO_OGA_PALETTE.lanternAmber,
    roughness: 0.82,
    sharedUniforms,
  })

  for (let b = 0; b < 11; b++) {
    const bz = -2.5 + b * 0.5
    const cobbleGeo = applySoftSphericalNormals(
      new THREE.DodecahedronGeometry(0.16 + (b % 3) * 0.05, 1),
      0,
      0,
      0,
      0.7
    )
    cobbleGeo.scale(1.25, 0.62, 1.05)
    const cobble = new THREE.Mesh(cobbleGeo, mossRockMat)
    cobble.position.set(0.22 + (b % 2) * 0.14, 0.02, bz)
    baseGroup.add(cobble)
  }

  const flowerAnchors: Array<[number, number]> = [
    [-0.22, -1.65],
    [-0.15, -0.35],
    [-0.25, 1.25],
    [-0.18, 2.10],
    [3.58, -1.10],
    [3.55, 1.35],
  ]
  for (let f = 0; f < flowerAnchors.length; f++) {
    const [fx, fz] = flowerAnchors[f]
    const fy = fx < 1.0 ? 0.14 : 0.08
    const bushGeo = applySoftSphericalNormals(new THREE.SphereGeometry(0.24, 10, 8), 0, 0, 0, 0.82)
    bushGeo.scale(1.15, 0.72, 1.1)
    const bush = new THREE.Mesh(bushGeo, leafMat)
    bush.position.set(fx, fy + 0.1, fz)
    baseGroup.add(bush)
    for (let k = 0; k < 5; k++) {
      const ka = (k / 5) * Math.PI * 2 + f
      const bloom = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 7, 6),
        (f + k) % 2 === 0 ? blossomPinkMat : blossomGoldMat
      )
      bloom.position.set(fx + Math.cos(ka) * 0.14, fy + 0.22 + (k % 2) * 0.04, fz + Math.sin(ka) * 0.14)
      baseGroup.add(bloom)
    }
  }

  const getCourtyardY = (x: number, z: number): number => {
    const d = Math.hypot(x + 1.85, z - 0.15)
    return d < 1.52 ? 0.15 : 0.14
  }

  // 1. Proud Highland Rooster (ref_03.jpg) — split cleanly into the 2 spec-mapped nodes
  const heroRooster = createSingleChickenRig({
    variant: 'rooster',
    scale: 1.36,
    seed: 303,
    sharedUniforms,
  })
  heroRooster.group.name = 'roosterHackleAndCombRig'
  heroRooster.group.position.set(-1.12, getCourtyardY(-1.12, -0.82) + 0.003, -0.82)
  heroRooster.group.rotation.y = 0.62

  const roosterLegsAndTailNode = new THREE.Group()
  roosterLegsAndTailNode.name = 'roosterSickleTailAndScaledLegs'
  roosterLegsAndTailNode.add(heroRooster.legL.thigh, heroRooster.legR.thigh)
  heroRooster.group.add(roosterLegsAndTailNode)
  group.add(heroRooster.group)

  // 2. Russet Mother Hen + 4 Golden Chicks (ref_01.jpg)
  const henBrood = createHighlandChickenFlockGroup({
    centerXZ: [-1.95, 0.35],
    radiusM: 1.15,
    getGroundY: getCourtyardY,
    roosterCount: 0,
    henCount: 1,
    chickCount: 4,
    dioramaScale: 1.32,
    seed: 109,
    sharedUniforms,
  })
  henBrood.group.name = 'motherHenAndGoldenChicksFlock'
  group.add(henBrood.group)

  // 3. Pair of Paddling Vịt Bầu Suối Stream Ducks
  const duckPair = createStreamDuckFlockGroup({
    loopPointsXZ: [
      [1.35, -1.65],
      [2.55, -1.25],
      [2.65, 1.35],
      [1.45, 1.55],
    ],
    waterY: -0.02,
    count: 2,
    dioramaScale: 1.24,
    seed: 512,
    sharedUniforms,
  })
  duckPair.group.name = 'northernStreamDucksAndRipples'
  group.add(duckPair.group)

  // 4. Two Stalking S-Neck Cò Trắng Egrets in Shallow Jade Stream (ref_04.jpg)
  const wadingEgretsGroup = new THREE.Group()
  wadingEgretsGroup.name = 'wadingWhiteEgretsSNeck'
  const egretA = createSculptedWhiteEgretRig({ scale: 1.25, seed: 601, sharedUniforms })
  egretA.group.position.set(0.72, -0.16, -0.95)
  egretA.group.rotation.y = 1.18
  const egretB = createSculptedWhiteEgretRig({ scale: 1.20, seed: 647, sharedUniforms })
  egretB.group.position.set(0.82, -0.18, 1.18)
  egretB.group.rotation.y = 0.72
  wadingEgretsGroup.add(egretA.group, egretB.group)
  group.add(wadingEgretsGroup)

  // 5. Soaring 2-Joint Cambered-Wing Egret Overhead
  const soaringEgret = createSoaringEgretBirdRig({ scale: 1.18, seed: 733, sharedUniforms })
  soaringEgret.group.name = 'soaringCamberedWingEgret'
  soaringEgret.group.position.set(1.65, 2.08, 0.15)
  group.add(soaringEgret.group)

  // 6. Sinuous Cá Lăng Sông Gâm Catfish + Pair of Sinuous Golden Carp in Stream Channel
  const caLangSchool = createSinuousRiverFishSchoolGroup({
    loopPointsXZ: [
      [1.65, -2.05],
      [2.85, -0.95],
      [2.78, 1.75],
      [1.58, 0.95],
    ],
    swimY: -0.18,
    variants: ['ca_lang_catfish'],
    dioramaScale: 1.26,
    seed: 811,
    sharedUniforms,
  })
  caLangSchool.group.name = 'sinuousCaLangCatfishRig'
  group.add(caLangSchool.group)

  const goldenCarpSchool = createSinuousRiverFishSchoolGroup({
    loopPointsXZ: [
      [1.28, -0.85],
      [2.38, -1.85],
      [2.92, 0.65],
      [1.52, 1.95],
    ],
    swimY: -0.16,
    variants: ['golden_carp', 'golden_carp'],
    dioramaScale: 1.22,
    seed: 929,
    sharedUniforms,
  })
  goldenCarpSchool.group.name = 'sinuousGoldenCarpSchool'
  group.add(goldenCarpSchool.group)

  // 7. Swarm of 6 Bướm Phượng Xanh (Papilio paris) Swallowtail Butterflies Over Wildflowers (ref_02.jpg)
  const butterflySwarm = createSwallowtailButterflySwarmGroup({
    count: 6,
    centerXZ: [-0.25, 0.15],
    radiusM: 1.55,
    heightRangeM: [0.48, 1.45],
    getGroundY: (x, z) => (x < 0.25 ? getCourtyardY(x, z) : 0.0),
    dioramaScale: 1.35,
    seed: 1207,
    sharedUniforms,
  })
  butterflySwarm.group.name = 'papilioParisButterflySwarm'
  group.add(butterflySwarm.group)

  enforceGroupGouacheMaterials(group, sharedUniforms)
  waterMesh.castShadow = false

  const update = (dt: number, elapsed: number): void => {
    heroRooster.update(dt, elapsed)
    henBrood.update(dt, elapsed)
    duckPair.update(dt, elapsed)
    egretA.update(dt, elapsed)
    egretB.update(dt, elapsed + 3.4)

    // Smooth overhead circle & banking roll for the soaring cambered-wing egret
    const skyAng = elapsed * 0.55
    const sx = 1.45 + Math.cos(skyAng) * 1.35
    const sz = Math.sin(skyAng) * 1.55
    soaringEgret.group.position.set(sx, 2.05 + Math.sin(elapsed * 1.4) * 0.12, sz)
    soaringEgret.group.rotation.set(0.04, Math.atan2(-Math.sin(skyAng), Math.cos(skyAng)), -0.22)
    soaringEgret.update(dt, elapsed)

    caLangSchool.update(dt, elapsed)
    goldenCarpSchool.update(dt, elapsed)
    butterflySwarm.update(dt, elapsed)
  }

  // Prime poses at t = 1.85s so single-frame turntable captures exhibit lively organic silhouettes
  update(1 / 30, 1.85)

  return {
    spec: NAHANG_FAUNA_SHOWCASE_SPEC,
    group,
    namedNodes: {
      courtyardRiverbankDioramaBase: baseGroup,
      roosterHackleAndCombRig: heroRooster.group,
      roosterSickleTailAndScaledLegs: roosterLegsAndTailNode,
      motherHenAndGoldenChicksFlock: henBrood.group,
      northernStreamDucksAndRipples: duckPair.group,
      wadingWhiteEgretsSNeck: wadingEgretsGroup,
      soaringCamberedWingEgret: soaringEgret.group,
      sinuousCaLangCatfishRig: caLangSchool.group,
      sinuousGoldenCarpSchool: goldenCarpSchool.group,
      papilioParisButterflySwarm: butterflySwarm.group,
    },
    nocturnalMaterials: [],
    update,
  }
}
