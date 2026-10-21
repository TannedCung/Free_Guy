/**
 * Na Hang Studio Ghibli 3D Character Studio — Vernacular Costume, Textile & Hair Atelier
 * (`VernacularAtelier.ts`).
 *
 * Reconstructed directly from `docs/na_hang_ghibli_refs/ghibli_tay_dao_characters/ref_01.jpg..ref_04.jpg`:
 *  - `ref_01.jpg`: Tày 5-panel `Áo chàm` (`áo năm thân`) with asymmetric right-underarm brass button
 *    placket (`cúc đồng`), stand mandarin collar, 4 split skirt flaps, wide silk sash, folded `Khăn chàm`,
 *    silver `Kiềng cổ` torque & `Xà tích` hip chain, and upturned embroidered `hài thêu` cloth slippers.
 *  - `ref_02.jpg` & `ref_03.jpg`: Red Dao ceremonial tunic with wide folded scarlet `Khăn đỏ` turban,
 *    crisscrossing black-and-white woven inner arch band, twin crimson yarn tassels, 18 fluffy crimson
 *    wool collar pom-poms (`chùm bông đỏ`) with silver spacer beads, 7 embossed square silver `nẹp bạc`
 *    chest clasps, cross-stitch lapels, rear `ấn hậu` brocade patch, striped cuffs, and `xà cạp` leg wraps.
 *  - `ref_04.jpg`: Dao/Tày `Thầy Tào` ceremonial 5-peak scalloped crown with turned spire finial &
 *    ribbons, plus sacred golden-dragon, phoenix, cloud-scroll & Yin-Yang tapestry robe panels.
 *
 * Strict invariants:
 *  - 100% Matte Kazuo Oga Gouache (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`).
 *  - Split heel-and-forefoot shoes sit flush at `y = 0.000m` across `heelPivotL/R -> ballToePivotL/R`
 *    with anatomical heel/toe rocker bevels so dynamic gait never penetrates the ground.
 */
import * as THREE from 'three'
import { KAZUO_OGA_PALETTE } from '../contracts'
import type { GhibliShaderUniforms } from '../GhibliMaterials'
import {
  TWO_PI,
  enforceStudioCharacterGouache,
  makeStudioGouacheMat,
  seededUnit,
  trackStudioGeo,
  type GhibliCharacterSpec,
  type GhibliEarringStyle,
  type GhibliGlassesStyle,
  type GhibliHairStyle,
  type GhibliHeadgear,
  type StudioCharacterRig,
  type StudioResourceTracker,
} from './CharacterStudioContracts'

// ============================================================================
// 1. SSR-Safe Cached Hand-Painted Gouache `CanvasTexture` Generators
// ============================================================================

let _tayIndigoWeaveTex: THREE.Texture | null = null
let _redDaoBrocadeTex: THREE.Texture | null = null
let _ritualRobeTapestryTex: THREE.Texture | null = null
let _wovenBambooGuiTex: THREE.Texture | null = null
let _linenApronAndPlaidTex: THREE.Texture | null = null
let _daoBlackWhiteArchTex: THREE.Texture | null = null

function createProceduralSsrTexture(
  paletteHexes: readonly string[],
  mode: 'weave' | 'brocade' | 'tapestry' | 'herringbone' | 'plaid' | 'stripes',
): THREE.DataTexture {
  const size = 32
  const colors = paletteHexes.map((h) => new THREE.Color(h))
  const data = new Uint8Array(size * size * 4)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let idx = 0
      if (mode === 'weave') {
        idx = y >= 28 ? 2 : (x + y) % 2 === 0 ? 0 : 1
      } else if (mode === 'brocade') {
        idx = y > 21 ? (y >> 1) % colors.length : ((x >> 2) ^ (y >> 2)) % colors.length
      } else if (mode === 'tapestry') {
        const dx = x - 16
        const dy = y - 14
        idx = dx * dx + dy * dy < 36 ? 2 : x < 3 || x > 28 ? 1 : (x + y) % 5 === 0 ? 3 : 0
      } else if (mode === 'herringbone') {
        idx = ((x >> 1) + (y >> 1)) % colors.length
      } else if (mode === 'stripes') {
        idx = (x >> 2) % colors.length
      } else {
        idx = x % 8 === 0 || y % 8 === 0 ? 2 : (x + y) % 2 === 0 ? 0 : 1
      }
      const c = colors[idx % colors.length]
      const grain = 0.94 + 0.12 * seededUnit(x * 31 + y, 7.3)
      const o = (y * size + x) * 4
      data[o] = Math.min(255, Math.round(c.r * 255 * grain))
      data[o + 1] = Math.min(255, Math.round(c.g * 255 * grain))
      data[o + 2] = Math.min(255, Math.round(c.b * 255 * grain))
      data[o + 3] = 255
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

function finalizeAtelierCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/**
 * Deep plant-dyed Tày `vải chàm` (`Strobilanthes cusia`) slub-cotton indigo weave (`ref_01.jpg`)
 * with organic warp/weft thread grain, subtle sun-washed patina, and pale-indigo double hem selvedge.
 */
export function getTayIndigoWeaveTexture(): THREE.Texture {
  if (_tayIndigoWeaveTex) return _tayIndigoWeaveTex
  if (typeof document === 'undefined') {
    _tayIndigoWeaveTex = createProceduralSsrTexture(['#243654', '#2f466b', '#7590b2'], 'weave')
    return _tayIndigoWeaveTex
  }
  const S = 512
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _tayIndigoWeaveTex = createProceduralSsrTexture(['#243654', '#2f466b', '#7590b2'], 'weave')
    return _tayIndigoWeaveTex
  }

  // Organic vat-dyed chàm indigo wash (deep collar/shoulder -> softly sun-aged hem)
  const grad = ctx.createLinearGradient(0, 0, 0, S)
  grad.addColorStop(0.0, '#21324e')
  grad.addColorStop(0.52, '#2b4062')
  grad.addColorStop(0.88, '#354e75')
  grad.addColorStop(1.0, '#3c5780')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, S, S)

  // Gouache dry-brush cloudiness & warm aged patina mottling
  for (let i = 0; i < 64; i++) {
    const px = seededUnit(i, 1.7) * S
    const py = seededUnit(i, 4.9) * S
    const pr = 28 + seededUnit(i, 8.3) * 68
    const g2 = ctx.createRadialGradient(px, py, 2, px, py, pr)
    const warm = i % 3 === 0
    g2.addColorStop(0, warm ? 'rgba(182, 196, 218, 0.055)' : 'rgba(15, 24, 42, 0.075)')
    g2.addColorStop(1, 'rgba(30, 46, 72, 0.0)')
    ctx.fillStyle = g2
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2)
  }

  // Hand-spun cotton warp & weft slub threads
  for (let y = 0; y < S; y += 3) {
    const light = y % 6 === 0
    ctx.fillStyle = light ? 'rgba(205, 222, 246, 0.055)' : 'rgba(12, 19, 34, 0.085)'
    ctx.fillRect(0, y, S, 1.5)
    if (y % 15 === 0) {
      const slubX = seededUnit(y, 12.1) * (S - 90)
      const slubW = 36 + seededUnit(y, 19.4) * 64
      ctx.fillStyle = 'rgba(222, 232, 248, 0.09)'
      ctx.fillRect(slubX, y, slubW, 1.5)
    }
  }
  for (let x = 0; x < S; x += 3) {
    ctx.fillStyle = x % 9 === 0 ? 'rgba(196, 215, 242, 0.05)' : 'rgba(14, 22, 38, 0.065)'
    ctx.fillRect(x, 0, 1.5, S)
  }

  // Authentic pale-indigo selvedge border & hand-basted running stitch (`ref_01.jpg` cuff & hem)
  ctx.fillStyle = '#5e799c'
  ctx.fillRect(0, S - 38, S, 5)
  ctx.fillStyle = '#7e99ba'
  ctx.fillRect(0, S - 24, S, 7)
  ctx.fillStyle = '#1d2c45'
  ctx.fillRect(0, S - 15, S, 3)

  ctx.fillStyle = '#b9cbe0'
  for (let x = 6; x < S; x += 14) {
    ctx.fillRect(x, S - 46, 7, 2.5)
    ctx.fillRect(x + 4, S - 10, 6, 2)
  }

  _tayIndigoWeaveTex = finalizeAtelierCanvasTexture(canvas)
  return _tayIndigoWeaveTex
}

/**
 * Red Dao (`Người Dao Đỏ`) scarlet/ivory/ochre geometric cross-stitch sun-star (`ngôi sao tám cánh`),
 * swastika-fret (`chữ vạn`), and pine-tree (`cây thông`) lapel & tri-band cuff brocade (`ref_02.jpg`, `ref_03.jpg`).
 */
export function getRedDaoBrocadeTexture(): THREE.Texture {
  if (_redDaoBrocadeTex) return _redDaoBrocadeTex
  if (typeof document === 'undefined') {
    _redDaoBrocadeTex = createProceduralSsrTexture(
      ['#21263a', '#9e2224', '#f3ead6', '#dfa93e'],
      'brocade',
    )
    return _redDaoBrocadeTex
  }
  const S = 512
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _redDaoBrocadeTex = createProceduralSsrTexture(
      ['#21263a', '#9e2224', '#f3ead6', '#dfa93e'],
      'brocade',
    )
    return _redDaoBrocadeTex
  }

  // Deep indigo-slate woven cotton ground
  ctx.fillStyle = '#1e2336'
  ctx.fillRect(0, 0, S, S)

  // Upper 66% (0..336): Scarlet-madder cross-stitch geometric lapel embroidery (`ref_02.jpg`, `ref_03.jpg`)
  ctx.fillStyle = '#781c21'
  ctx.fillRect(22, 0, S - 44, 336)

  // Woven ivory, ochre & scarlet vertical border stripes (`ref_03.jpg` crisp multi-line framing)
  const borderX = [28, 38, 48, S - 28, S - 38, S - 48]
  const borderCols = ['#f4ecd8', '#cf2b27', '#e0ac42', '#f4ecd8', '#cf2b27', '#e0ac42']
  for (let b = 0; b < borderX.length; b++) {
    ctx.strokeStyle = borderCols[b]
    ctx.lineWidth = 4.5
    ctx.beginPath()
    ctx.moveTo(borderX[b], 0)
    ctx.lineTo(borderX[b], 336)
    ctx.stroke()
  }

  // Sawtooth white cross-stitch outer guard ticks (`ref_03.jpg`)
  ctx.fillStyle = '#f2ead7'
  for (let y = 8; y < 330; y += 18) {
    ctx.fillRect(10, y, 10, 6)
    ctx.fillRect(S - 20, y, 10, 6)
  }

  // 4x4 grid of Red Dao 8-point sun-stars & hooked pine/fret motifs
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const cx = 98 + col * 105
      const cy = 44 + row * 82
      const isSunStar = (row + col) % 2 === 0
      const mainStroke = isSunStar ? '#f5eedc' : '#e5b349'
      const subStroke = isSunStar ? '#e5b349' : '#f5eedc'

      // Stepped diamond frame
      ctx.strokeStyle = mainStroke
      ctx.lineWidth = 4.5
      ctx.beginPath()
      ctx.moveTo(cx - 34, cy)
      ctx.lineTo(cx, cy - 28)
      ctx.lineTo(cx + 34, cy)
      ctx.lineTo(cx, cy + 28)
      ctx.closePath()
      ctx.stroke()

      if (isSunStar) {
        // 8-pointed Red Dao sun-star (`họa tiết mặt trời / tám cánh`)
        ctx.strokeStyle = subStroke
        ctx.lineWidth = 3.5
        for (let a = 0; a < 4; a++) {
          const ang = (a * Math.PI) / 4
          const rx = Math.cos(ang) * 20
          const ry = Math.sin(ang) * 18
          ctx.beginPath()
          ctx.moveTo(cx - rx, cy - ry)
          ctx.lineTo(cx + rx, cy + ry)
          ctx.stroke()
        }
        ctx.fillStyle = '#cf2a26'
        ctx.fillRect(cx - 6, cy - 6, 12, 12)
        ctx.fillStyle = '#f5eedc'
        ctx.fillRect(cx - 2, cy - 2, 4, 4)
      } else {
        // Stylized highland pine & hooked cross-stitch arms (`cây thông / chữ vạn`, `ref_03.jpg`)
        ctx.strokeStyle = mainStroke
        ctx.lineWidth = 3.5
        ctx.beginPath()
        ctx.moveTo(cx, cy - 20)
        ctx.lineTo(cx, cy + 20)
        ctx.moveTo(cx - 20, cy)
        ctx.lineTo(cx + 20, cy)
        ctx.stroke()
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            ctx.fillStyle = subStroke
            ctx.fillRect(cx + sx * 16 - 4, cy + sy * 12 - 3, 8, 6)
            ctx.fillRect(cx + sx * 24 - 3, cy + sy * 18 - 3, 6, 6)
          }
        }
      }
    }
  }

  // Lower 34% (336..512): Authentic `ref_02.jpg` tri-band striped cuffs & `xà cạp` leg-wrap bands
  const bands: [number, number, string][] = [
    [336, 36, '#dda63b'], // Wide golden-ochre diamond brocade cuff top band
    [372, 12, '#1e2438'],
    [384, 18, '#c92d28'],
    [402, 10, '#f4ecd8'],
    [412, 16, '#8b1f23'],
    [428, 12, '#e4b44c'],
    [440, 12, '#f4ecd8'],
    [452, 18, '#c92d28'],
    [470, 10, '#f4ecd8'],
    [480, 32, '#1b2236'],
  ]
  for (let i = 0; i < bands.length; i++) {
    ctx.fillStyle = bands[i][2]
    ctx.fillRect(0, bands[i][0], S, bands[i][1])
  }
  // Tiny diamond lattice inside golden-ochre band (`ref_02.jpg` forearm cuff detail)
  ctx.strokeStyle = '#75231e'
  ctx.lineWidth = 2.5
  for (let x = 16; x < S; x += 28) {
    ctx.beginPath()
    ctx.moveTo(x - 10, 354)
    ctx.lineTo(x, 342)
    ctx.lineTo(x + 10, 354)
    ctx.lineTo(x, 366)
    ctx.closePath()
    ctx.stroke()
  }

  // Subtle horizontal embroidery thread rib grain across full canvas
  for (let y = 0; y < S; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255, 246, 228, 0.05)' : 'rgba(12, 14, 24, 0.08)'
    ctx.fillRect(0, y, S, 1.5)
  }

  _redDaoBrocadeTex = finalizeAtelierCanvasTexture(canvas)
  return _redDaoBrocadeTex
}

/**
 * Crisp black-and-white woven arch band texture specifically for the inner forehead fold
 * of the Red Dao `Khăn đỏ` turban (`ref_03.jpg`).
 */
function getDaoBlackWhiteArchTexture(): THREE.Texture {
  if (_daoBlackWhiteArchTex) return _daoBlackWhiteArchTex
  if (typeof document === 'undefined') {
    _daoBlackWhiteArchTex = createProceduralSsrTexture(
      ['#f5efe0', '#1d1f29', '#f5efe0', '#8f2224'],
      'stripes',
    )
    return _daoBlackWhiteArchTex
  }
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _daoBlackWhiteArchTex = createProceduralSsrTexture(
      ['#f5efe0', '#1d1f29', '#f5efe0', '#8f2224'],
      'stripes',
    )
    return _daoBlackWhiteArchTex
  }
  const cols: [number, number, string][] = [
    [0, 14, '#b82824'],
    [14, 20, '#f4ecda'],
    [34, 24, '#1b1e28'],
    [58, 14, '#f4ecda'],
    [72, 24, '#1b1e28'],
    [96, 18, '#f4ecda'],
    [114, 14, '#b82824'],
  ]
  for (let i = 0; i < cols.length; i++) {
    ctx.fillStyle = cols[i][2]
    ctx.fillRect(cols[i][0], 0, cols[i][1], 128)
  }
  for (let y = 0; y < 128; y += 4) {
    ctx.fillStyle = 'rgba(20, 20, 28, 0.10)'
    ctx.fillRect(0, y, 128, 1.5)
  }
  _daoBlackWhiteArchTex = finalizeAtelierCanvasTexture(canvas)
  return _daoBlackWhiteArchTex
}

/**
 * Ceremonial Dao/Tày `Thầy Tào / Lễ Cấp Sắc` sacred tapestry texture (`ref_04.jpg`):
 * washed slate-indigo border, charcoal-indigo sacred field, central Yin-Yang & coral-gold
 * *Đại La Thiên* oval mandala, twin golden dragons, crimson-gold phoenixes, cloud scrolls,
 * celestial pantheon figures, and cosmic wave trigrams.
 */
export function getRitualRobeTapestryTexture(): THREE.Texture {
  if (_ritualRobeTapestryTex) return _ritualRobeTapestryTex
  if (typeof document === 'undefined') {
    _ritualRobeTapestryTex = createProceduralSsrTexture(
      ['#1c202b', '#506780', '#e3ba60', '#c85840'],
      'tapestry',
    )
    return _ritualRobeTapestryTex
  }
  const S = 512
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _ritualRobeTapestryTex = createProceduralSsrTexture(
      ['#1c202b', '#506780', '#e3ba60', '#c85840'],
      'tapestry',
    )
    return _ritualRobeTapestryTex
  }

  // Washed slate-indigo cotton outer border (`ref_04.jpg` wide faded blue-grey selvedge)
  ctx.fillStyle = '#4e657e'
  ctx.fillRect(0, 0, S, S)
  ctx.strokeStyle = '#6c859e'
  ctx.lineWidth = 3
  ctx.strokeRect(14, 10, S - 28, S - 20)

  // Deep charcoal-indigo sacred inner tapestry panel
  ctx.fillStyle = '#1b1f2a'
  ctx.fillRect(32, 22, S - 64, S - 52)
  ctx.strokeStyle = '#d8b058'
  ctx.lineWidth = 2.5
  ctx.strokeRect(38, 28, S - 76, S - 64)

  // Sun (`日`) & Moon (`月`) celestial discs in upper corners (`ref_04.jpg`)
  for (const dir of [-1, 1] as const) {
    const dx = 256 + dir * 156
    ctx.beginPath()
    ctx.arc(dx, 68, 20, 0, TWO_PI)
    ctx.fillStyle = dir > 0 ? '#d85c42' : '#e8cf86'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#f2dda0'
    ctx.stroke()
  }

  // Central sacred coral-vermilion & gold oval medallion + Yin-Yang cosmic core (`ref_04.jpg`)
  ctx.save()
  ctx.translate(256, 162)
  ctx.scale(0.76, 1.08)
  ctx.beginPath()
  ctx.arc(0, 0, 68, 0, TWO_PI)
  ctx.fillStyle = '#c86446'
  ctx.fill()
  ctx.lineWidth = 9
  ctx.strokeStyle = '#ecd188'
  ctx.stroke()
  ctx.restore()

  // Yin-Yang (`Âm Dương`) medallion emblem at heart of sacred oval
  ctx.save()
  ctx.translate(256, 162)
  ctx.beginPath()
  ctx.arc(0, 0, 26, 0, TWO_PI)
  ctx.fillStyle = '#f3e4b8'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(0, 0, 26, -Math.PI * 0.5, Math.PI * 0.5)
  ctx.arc(0, 13, 13, Math.PI * 0.5, -Math.PI * 0.5, true)
  ctx.arc(0, -13, 13, Math.PI * 0.5, -Math.PI * 0.5)
  ctx.fillStyle = '#202432'
  ctx.fill()
  ctx.fillStyle = '#202432'
  ctx.beginPath()
  ctx.arc(0, -13, 4.5, 0, TWO_PI)
  ctx.fill()
  ctx.fillStyle = '#f3e4b8'
  ctx.beginPath()
  ctx.arc(0, 13, 4.5, 0, TWO_PI)
  ctx.fill()
  ctx.restore()

  // Sacred *Kỳ Lân* golden square cartouche below oval (`ref_04.jpg`)
  ctx.strokeStyle = '#e0b861'
  ctx.lineWidth = 3.5
  ctx.strokeRect(198, 240, 116, 78)
  ctx.fillStyle = '#e4be66'
  ctx.beginPath()
  ctx.ellipse(256, 282, 30, 18, -0.15, 0, TWO_PI)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(232, 264, 11, 0, TWO_PI)
  ctx.fill()

  // Twin ascending golden dragons & crimson-winged phoenixes + cloud scrolls (`ref_04.jpg`)
  for (const dir of [-1, 1] as const) {
    // Ascending golden dragon body
    ctx.strokeStyle = '#e7bf63'
    ctx.lineWidth = 13
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(256 + dir * 94, 292)
    ctx.bezierCurveTo(256 + dir * 142, 242, 256 + dir * 74, 174, 256 + dir * 114, 108)
    ctx.stroke()

    // Dragon spine crest scales
    ctx.strokeStyle = '#b94432'
    ctx.lineWidth = 3.5
    ctx.setLineDash([5, 6])
    ctx.stroke()
    ctx.setLineDash([])

    // Crimson & gold phoenix with spread plumes on outer upper flank
    const px = 256 + dir * 162
    const py = 152
    ctx.strokeStyle = '#d44b38'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.quadraticCurveTo(px + dir * 42, py - 36, px + dir * 24, py - 68)
    ctx.stroke()
    ctx.strokeStyle = '#f1d68a'
    ctx.lineWidth = 4.5
    for (let f = 0; f < 3; f++) {
      ctx.beginPath()
      ctx.moveTo(px, py + f * 6)
      ctx.quadraticCurveTo(px + dir * 44, py + 12 + f * 16, px + dir * 32, py + 38 + f * 12)
      ctx.stroke()
    }

    // Auspicious cloud scrolls (`vân mây`)
    ctx.strokeStyle = '#dfc17a'
    ctx.lineWidth = 3
    for (let c = 0; c < 3; c++) {
      const cy = 118 + c * 92
      ctx.beginPath()
      ctx.arc(256 + dir * 184, cy, 12, 0, Math.PI * 1.45)
      ctx.stroke()
    }
  }

  // Two rows of haloed celestial Daoist pantheon figures (`ref_04.jpg` lower court)
  for (let row = 0; row < 2; row++) {
    const ry = 352 + row * 56
    for (let i = 0; i < 9; i++) {
      const fx = 88 + i * 42
      ctx.strokeStyle = '#e5c678'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(fx, ry - 14, 9, 0, TWO_PI)
      ctx.stroke()
      ctx.fillStyle = (i + row) % 2 === 0 ? '#dfc072' : '#c86f52'
      ctx.fillRect(fx - 8, ry - 4, 16, 30)
      ctx.beginPath()
      ctx.arc(fx, ry - 13, 6, 0, TWO_PI)
      ctx.fillStyle = '#ecd5a4'
      ctx.fill()
    }
  }

  // Sacred cosmic waves & *Bát Quái* trigrams along bottom hem (`ref_04.jpg`)
  ctx.strokeStyle = '#e2ba64'
  ctx.lineWidth = 4
  for (let wx = 68; wx <= S - 68; wx += 54) {
    ctx.beginPath()
    ctx.arc(wx, 468, 26, Math.PI, 0)
    ctx.stroke()
    // Trigram bars
    ctx.lineWidth = 2.5
    for (let t = 0; t < 3; t++) {
      ctx.beginPath()
      ctx.moveTo(wx - 9, 452 + t * 5)
      ctx.lineTo(wx + 9, 452 + t * 5)
      ctx.stroke()
    }
    ctx.lineWidth = 4
  }

  // Hand-embroidered silk & cotton couching texture grain
  for (let y = 0; y < S; y += 4) {
    ctx.fillStyle = 'rgba(15, 18, 26, 0.08)'
    ctx.fillRect(0, y, S, 1.5)
  }

  _ritualRobeTapestryTex = finalizeAtelierCanvasTexture(canvas)
  return _ritualRobeTapestryTex
}

/**
 * Warm honey & hearth-smoked split-bamboo herringbone / 2-2 twill basketry weave
 * (`getWovenBambooGuiTexture`) for `Gùi` tea baskets, `Nón lá` hats, `đó tre` fish traps & trays.
 */
export function getWovenBambooGuiTexture(): THREE.Texture {
  if (_wovenBambooGuiTex) return _wovenBambooGuiTex
  if (typeof document === 'undefined') {
    _wovenBambooGuiTex = createProceduralSsrTexture(
      ['#d4b77b', '#b59254', '#8f6d38', '#5e4024'],
      'herringbone',
    )
    return _wovenBambooGuiTex
  }
  const S = 256
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _wovenBambooGuiTex = createProceduralSsrTexture(
      ['#d4b77b', '#b59254', '#8f6d38', '#5e4024'],
      'herringbone',
    )
    return _wovenBambooGuiTex
  }

  ctx.fillStyle = '#b79558'
  ctx.fillRect(0, 0, S, S)

  // 2/2 herringbone split-bamboo splints with vascular fiber striations & contact AO
  const cell = 16
  const tones = ['#d7bc82', '#c19f62', '#a58247', '#8b6935']
  for (let y = 0; y < S; y += cell) {
    for (let x = 0; x < S; x += cell) {
      const gx = (x / cell) | 0
      const gy = (y / cell) | 0
      const zig = ((gx % 4 < 2 ? gx + gy : gx - gy + 32) | 0) % 4
      ctx.fillStyle = tones[zig]
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2)

      // Fine longitudinal bamboo culm fibers
      ctx.fillStyle = 'rgba(255, 244, 214, 0.14)'
      if (zig % 2 === 0) {
        ctx.fillRect(x + 2, y + 4, cell - 4, 1.5)
        ctx.fillRect(x + 2, y + 10, cell - 4, 1.5)
      } else {
        ctx.fillRect(x + 4, y + 2, 1.5, cell - 4)
        ctx.fillRect(x + 10, y + 2, 1.5, cell - 4)
      }

      // Inter-splint contact shadow
      ctx.fillStyle = 'rgba(54, 34, 14, 0.25)'
      ctx.fillRect(x, y + cell - 2, cell, 2)
      ctx.fillRect(x + cell - 2, y, 2, cell)
    }
  }

  // Smoked rattan rim & waist lashing bands with cross-whipping marks
  const lashY = [0, 122, 242]
  for (let i = 0; i < lashY.length; i++) {
    const ly = lashY[i]
    ctx.fillStyle = '#5c3e23'
    ctx.fillRect(0, ly, S, 12)
    ctx.strokeStyle = '#8b633c'
    ctx.lineWidth = 2.5
    for (let lx = 6; lx < S; lx += 16) {
      ctx.beginPath()
      ctx.moveTo(lx, ly + 1)
      ctx.lineTo(lx + 8, ly + 11)
      ctx.stroke()
    }
  }

  _wovenBambooGuiTex = finalizeAtelierCanvasTexture(canvas)
  return _wovenBambooGuiTex
}

/**
 * Warm hand-loomed café linen & subtle highland craftsman plaid/selvedge cloth texture
 * (`getLinenApronAndPlaidTexture`) for barista aprons, plein-air painter smocks, sun hats & satchels.
 */
export function getLinenApronAndPlaidTexture(): THREE.Texture {
  if (_linenApronAndPlaidTex) return _linenApronAndPlaidTex
  if (typeof document === 'undefined') {
    _linenApronAndPlaidTex = createProceduralSsrTexture(
      ['#e5dccb', '#cfc2ab', '#5d7488'],
      'plaid',
    )
    return _linenApronAndPlaidTex
  }
  const S = 256
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _linenApronAndPlaidTex = createProceduralSsrTexture(
      ['#e5dccb', '#cfc2ab', '#5d7488'],
      'plaid',
    )
    return _linenApronAndPlaidTex
  }

  const grad = ctx.createLinearGradient(0, 0, S, S)
  grad.addColorStop(0.0, '#eae1d0')
  grad.addColorStop(0.6, '#ddd1bc')
  grad.addColorStop(1.0, '#cfc1a8')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, S, S)

  // Subtle café / artisan woven check pinstripes
  ctx.fillStyle = 'rgba(72, 96, 118, 0.13)'
  for (let p = 24; p < S; p += 64) {
    ctx.fillRect(p, 0, 3, S)
    ctx.fillRect(p + 6, 0, 1.5, S)
    ctx.fillRect(0, p, S, 3)
  }
  ctx.fillStyle = 'rgba(176, 92, 68, 0.11)'
  for (let p = 56; p < S; p += 64) {
    ctx.fillRect(0, p, S, 2)
    ctx.fillRect(p, 0, 2, S)
  }

  // Tactile unbleached flax linen thread slubs
  for (let y = 0; y < S; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255, 252, 244, 0.14)' : 'rgba(92, 74, 52, 0.08)'
    ctx.fillRect(0, y, S, 1.5)
  }
  for (let x = 0; x < S; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? 'rgba(255, 250, 240, 0.11)' : 'rgba(86, 68, 48, 0.07)'
    ctx.fillRect(x, 0, 1.5, S)
  }

  // Woven hem selvedge stripe
  ctx.fillStyle = 'rgba(66, 88, 110, 0.32)'
  ctx.fillRect(0, S - 18, S, 5)
  ctx.fillStyle = 'rgba(178, 86, 62, 0.28)'
  ctx.fillRect(0, S - 10, S, 3)

  _linenApronAndPlaidTex = finalizeAtelierCanvasTexture(canvas)
  return _linenApronAndPlaidTex
}

// ============================================================================
// 2. Sculpted Gouache Garment, Footwear, Hair & Headgear Geometry Builders
// ============================================================================

function createSoftOrganicPuffGeo(
  tracker: StudioResourceTracker,
  radius: number,
  sx: number,
  sy: number,
  sz: number,
  segsW = 12,
  segsH = 9,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, segsW, segsH)
  geo.scale(sx, sy, sz)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i) + radius * 0.14
    const pz = pos.getZ(i)
    const len = Math.hypot(px, py, pz) || 1
    const nx = norm.getX(i) * 0.28 + (px / len) * 0.72
    const ny = norm.getY(i) * 0.28 + (py / len) * 0.72
    const nz = norm.getZ(i) * 0.28 + (pz / len) * 0.72
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return trackStudioGeo(tracker, geo)
}

function createCranialHairShellGeo(
  tracker: StudioResourceTracker,
  radius: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 16, 12)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) * sx
    let py = pos.getY(i) * sy
    let pz = pos.getZ(i) * sz

    // Carve an open Studio Ghibli facial arch on the front lower hemisphere so crown hair
    // and folded headscarves never mask the forehead, eyebrows, eyes, or nose.
    const nx = px / (radius * sx)
    const ny = py / (radius * sy)
    if (pz > radius * 0.18 && ny < 0.34 && Math.abs(nx) < 0.72) {
      const archLat = Math.cos((Math.abs(nx) / 0.72) * Math.PI * 0.5)
      const archVert = Math.min(1, (0.34 - ny) / 0.26)
      const pullBack = archLat * archVert
      pz = pz * (1 - 0.68 * pullBack) - radius * 0.18 * pullBack
      py += radius * 0.16 * pullBack
    }
    pos.setXYZ(i, px, py, pz)
  }

  geo.computeVertexNormals()
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i) + radius * 0.14
    const pz = pos.getZ(i)
    const len = Math.hypot(px, py, pz) || 1
    const nx = norm.getX(i) * 0.32 + (px / len) * 0.68
    const ny = norm.getY(i) * 0.32 + (py / len) * 0.68
    const nz = norm.getZ(i) * 0.32 + (pz / len) * 0.68
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
  return trackStudioGeo(tracker, geo)
}

function createLatheGarmentTubeGeo(
  tracker: StudioResourceTracker,
  segLen: number,
  topR: number,
  midR: number,
  botR: number,
  scaleZ = 0.94,
  openBottom = false,
  radialSegs = 14,
): THREE.BufferGeometry {
  // Ordered strictly bottom-to-top (ascending Y) so THREE.LatheGeometry winds outward normals!
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(botR, -segLen),
    new THREE.Vector2(botR * 1.03, -segLen * 0.88),
    new THREE.Vector2(midR, -segLen * 0.48),
    new THREE.Vector2(topR, 0.0),
    new THREE.Vector2(topR * 0.84, segLen * 0.04),
  ]
  if (!openBottom) {
    pts.unshift(new THREE.Vector2(0.0001, -segLen))
    pts.push(new THREE.Vector2(0.0001, segLen * 0.06))
  }
  const geo = new THREE.LatheGeometry(pts, radialSegs)
  geo.scale(1.0, 1.0, scaleZ)
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

function createAxialGarmentBodiceGeo(
  tracker: StudioResourceTracker,
  segH: number,
  rBot: number,
  rMid: number,
  rTop: number,
  depthScale: number,
  capTop = false,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rBot * 0.94, -segH * 0.05),
    new THREE.Vector2(rBot, 0.0),
    new THREE.Vector2(rMid, segH * 0.52),
    new THREE.Vector2(rTop, segH * 0.92),
    new THREE.Vector2(rTop * 0.68, segH * 1.02),
  ]
  if (capTop) {
    pts.push(new THREE.Vector2(0.0001, segH * 1.04))
  }
  const geo = new THREE.LatheGeometry(pts, 18)
  geo.scale(1.0, 1.0, depthScale)
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

/**
 * Curved split front/back skirt flap (`tunicHemFront` / `tunicHemBack`) with soft vertical pleats
 * and authentic rounded lower corners (`ref_01.jpg` 5-panel `Áo chàm`).
 */
function createSplitSkirtFlapGeo(
  tracker: StudioResourceTracker,
  topHalfW: number,
  botHalfW: number,
  panelLen: number,
  curveDepthZ: number,
  sideSign: 1 | -1,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 14, 9)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2.0 // -1 .. +1
    const v = 0.5 - pos.getY(i) // 0 (waist) .. 1 (hem)
    const halfW = topHalfW + (botHalfW - topHalfW) * Math.pow(v, 0.84)
    const cornerRound =
      v > 0.8 ? Math.pow((v - 0.8) / 0.2, 2) * Math.pow(Math.abs(u), 2.8) * panelLen * 0.115 : 0
    const px = u * halfW
    const py = -v * panelLen + cornerRound
    const archZ = Math.cos(u * Math.PI * 0.45) * curveDepthZ * (1.0 + v * 0.2)
    const pleatZ = Math.sin(u * Math.PI * 3.0) * 0.0065 * v
    pos.setXYZ(i, px, py, sideSign * (archZ + pleatZ))
  }
  if (sideSign < 0) {
    const idx = geo.index
    if (idx) {
      const arr = idx.array as Uint16Array | Uint32Array
      for (let k = 0; k < arr.length; k += 3) {
        const tmp = arr[k + 1]
        arr[k + 1] = arr[k + 2]
        arr[k + 2] = tmp
      }
      idx.needsUpdate = true
    }
  }
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

/**
 * Conformal curved skirt hem brocade trim band (`v in [vStart, vEnd]`) sharing the exact
 * parametric surface (`archZ + pleatZ + cornerRound`) of `createSplitSkirtFlapGeo` so it stays
 * flush (+2.2mm) against `tunicHemFront` in standing, striding, and seated/scooter poses.
 */
function createCurvedSkirtHemTrimGeo(
  tracker: StudioResourceTracker,
  topHalfW: number,
  botHalfW: number,
  panelLen: number,
  curveDepthZ: number,
  vStart: number,
  vEnd: number,
  outOffsetZ: number,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 14, 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2.0 // -1 .. +1
    const tV = 0.5 - pos.getY(i) // 0 .. 1 across trim band
    const v = vStart + tV * (vEnd - vStart)
    const halfW = topHalfW + (botHalfW - topHalfW) * Math.pow(v, 0.84) * 0.97
    const cornerRound =
      v > 0.8 ? Math.pow((v - 0.8) / 0.2, 2) * Math.pow(Math.abs(u), 2.8) * panelLen * 0.115 : 0
    const px = u * halfW
    const py = -v * panelLen + cornerRound
    const archZ = Math.cos(u * Math.PI * 0.45) * curveDepthZ * (1.0 + v * 0.2)
    const pleatZ = Math.sin(u * Math.PI * 3.0) * 0.0065 * v
    pos.setXYZ(i, px, py, archZ + pleatZ + outOffsetZ)
    // Sample the crisp striped Red Dao brocade band along the lower register of `getRedDaoBrocadeTexture`
    uv.setXY(i, (u + 1.0) * 0.5, 0.32 - tV * 0.28)
  }
  uv.needsUpdate = true
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

/**
 * Lateral hip/side split skirt panel (`tunicSideL` / `tunicSideR`) completing the 4-way
 * articulated Tày 5-panel `Áo chàm` & Red Dao ceremonial tunic drape.
 */
function createSideSkirtPanelGeo(
  tracker: StudioResourceTracker,
  topHalfZ: number,
  botHalfZ: number,
  panelLen: number,
  outwardArchX: number,
  sideSign: -1 | 1,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 8, 7)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2.0 // -1 .. +1 along Z
    const v = 0.5 - pos.getY(i) // 0 (waist) .. 1 (hem)
    const halfZ = topHalfZ + (botHalfZ - topHalfZ) * Math.pow(v, 0.86)
    const cornerRound =
      v > 0.82 ? Math.pow((v - 0.82) / 0.18, 2) * Math.pow(Math.abs(u), 2.5) * panelLen * 0.09 : 0
    const pz = u * halfZ
    const py = -v * panelLen + cornerRound
    const px = sideSign * (Math.cos(u * Math.PI * 0.46) * outwardArchX * (1.0 + v * 0.34))
    pos.setXYZ(i, px, py, pz)
  }
  if (sideSign < 0) {
    const idx = geo.index
    if (idx) {
      const arr = idx.array as Uint16Array | Uint32Array
      for (let k = 0; k < arr.length; k += 3) {
        const tmp = arr[k + 1]
        arr[k + 1] = arr[k + 2]
        arr[k + 2] = tmp
      }
      idx.needsUpdate = true
    }
  }
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

/**
 * Rear heel & midfoot shoe/slipper geometry mounted on `heelPivotL/R` (rest `y = 0.000m`).
 * Plantar sole sits strictly at `y = 0.000m` forward of `heelOffsetZ`, with a gentle anatomical
 * `5mm` rear heel-counter rocker bevel behind `heelOffsetZ` for smooth heel-strike roll.
 */
function createSplitShoeHeelGeo(
  tracker: StudioResourceTracker,
  H: number,
  ankleHeight: number,
  footHalfW: number,
  heelOffsetZ: number,
  ballOffsetZ: number,
  shoeHeelZ: number,
  bootCollarMul: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 14, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const zMin = shoeHeelZ - heelOffsetZ
  const zMax = ballOffsetZ - heelOffsetZ + 0.009 * H
  const midZ = (zMin + zMax) * 0.5
  const halfLen = Math.max(0.01 * H, (zMax - zMin) * 0.5)
  const rearSpan = Math.max(0.006 * H, -zMin)

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)

    const t = (uz + 1) * 0.5 // 0 (back of heel) .. 1 (ball joint)
    const widthMul = 0.82 + 0.18 * Math.sin(t * Math.PI * 0.72)
    const px = ux * footHalfW * widthMul
    const pz = midZ + uz * halfLen

    // Anatomical rear heel rocker bevel strictly >= 0.000m; flat plantar sole at 0.000m
    const rearRocker =
      pz < -0.003 * H ? Math.pow(Math.min(1, (-pz - 0.003 * H) / rearSpan), 2) * 0.0055 * H : 0

    let py: number
    if (uy <= 0) {
      py = rearRocker
    } else {
      const topH = ankleHeight * (bootCollarMul - 0.26 * t)
      py = rearRocker + uy * topH
    }
    pos.setXYZ(i, px, Math.max(0, py), pz)
  }
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

/**
 * Forefoot & upturned toe-box shoe/slipper geometry mounted on `ballToePivotL/R` (rest `y = 0.000m`).
 * Forefoot ball contact sits flush at `y = 0.000m`; Tày/Dao `hài thêu` cloth slippers (`ref_01.jpg`)
 * sculpt a graceful upturned embroidered prow at the tip.
 */
function createSplitShoeForefootGeo(
  tracker: StudioResourceTracker,
  H: number,
  ankleHeight: number,
  footHalfW: number,
  ballOffsetZ: number,
  shoeToeZ: number,
  upturnedSlipper: boolean,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 14, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const zMin = -0.009 * H
  const zMax = Math.max(0.024 * H, shoeToeZ - ballOffsetZ)
  const midZ = (zMin + zMax) * 0.5
  const halfLen = (zMax - zMin) * 0.5

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)

    const foreT = Math.max(0, Math.min(1, (uz + 1) * 0.5))
    const taper = upturnedSlipper
      ? 1.02 - 0.42 * Math.pow(foreT, 1.65)
      : 1.02 - 0.22 * Math.pow(foreT, 1.8)
    const px = ux * footHalfW * Math.max(0.32, taper)
    const pz = midZ + uz * halfLen

    // Flat 0.000m contact under ball of foot; gentle toe rocker / upturned hài thêu prow at very tip
    const tipStart = upturnedSlipper ? 0.66 : 0.74
    const tipFrac = foreT > tipStart ? (foreT - tipStart) / (1 - tipStart) : 0
    const soleLift = upturnedSlipper
      ? tipFrac * tipFrac * ankleHeight * 0.26
      : tipFrac * tipFrac * 0.0032 * H

    let py: number
    if (uy <= 0) {
      py = soleLift
    } else {
      const vampH = ankleHeight * (0.76 - 0.34 * foreT)
      const prowCurl = upturnedSlipper ? tipFrac * tipFrac * ankleHeight * 0.48 : 0
      py = soleLift + uy * vampH + prowCurl * (0.4 + 0.6 * uy)
    }
    pos.setXYZ(i, px, Math.max(0, py), pz)
  }
  geo.computeVertexNormals()
  return trackStudioGeo(tracker, geo)
}

function clearDirectMeshPlaceholders(group: THREE.Group): void {
  for (let i = group.children.length - 1; i >= 0; i--) {
    const child = group.children[i]
    if (child instanceof THREE.Mesh) {
      group.remove(child)
    }
  }
}

function clearNamedSubgroup(parent: THREE.Group, prefix: string): void {
  for (let i = parent.children.length - 1; i >= 0; i--) {
    const child = parent.children[i]
    if (child.name.startsWith(prefix)) {
      parent.remove(child)
    }
  }
}

function removeNamedChildMesh(parent: THREE.Group, exactName: string): void {
  for (let i = parent.children.length - 1; i >= 0; i--) {
    const child = parent.children[i]
    if (child.name === exactName) {
      parent.remove(child)
    }
  }
}

// ============================================================================
// 3. Hairstyles, Headgear, Eyewear, Earrings & Facial Hair Sculptors
// ============================================================================

function sculptCharacterHairstyle(
  rig: StudioCharacterRig,
  spec: GhibliCharacterSpec,
  tracker: StudioResourceTracker,
): void {
  clearNamedSubgroup(rig.headPivot, 'atelierHair_')
  const headR = rig.headR
  const hairStyle: GhibliHairStyle = spec.hairStyle
  const hg = spec.headgear

  const hairGroup = new THREE.Group()
  hairGroup.name = `atelierHair_${hairStyle}`
  rig.headPivot.add(hairGroup)

  const baseHairColor =
    hairStyle === 'elder_silver_bun' && spec.hairColor === '#201e24'
      ? '#b8bcc4'
      : spec.hairColor
  const hairMat = makeStudioGouacheMat(tracker, baseHairColor, 0.87)
  const tieMat = makeStudioGouacheMat(tracker, spec.attire.accentColor || '#c83830', 0.82)
  const silverPinMat = makeStudioGouacheMat(tracker, '#dce2ea', 0.76, { metalness: 0.06 })
  const woodPinMat = makeStudioGouacheMat(tracker, '#6d4428', 0.83)

  // Tame upper crown dome under snug helmets/caps/turbans so hair never pokes through headgear
  const snugCrown =
    hg === 'evn_hard_hat' ||
    hg === 'skipper_visored_cap' ||
    hg === 'khan_cham_tay' ||
    hg === 'khan_do_dao_turban' ||
    hg === 'dao_ritual_crown'
  const crownScaleY = snugCrown ? 0.84 : 0.96
  const crownY = snugCrown ? headR * 0.14 : headR * 0.2

  if (hairStyle === 'dao_shaved_forehead') {
    // Authentic Red Dao married woman's high groomed hairline (`cạo trán`, `ref_02.jpg`)
    const rearCap = new THREE.Mesh(
      createCranialHairShellGeo(tracker, headR * 1.01, 0.99, 0.84, 0.92),
      hairMat,
    )
    rearCap.position.set(0, headR * 0.12, -headR * 0.2)
    hairGroup.add(rearCap)

    const lowCoil = new THREE.Group()
    lowCoil.name = 'daoNapeCoil'
    lowCoil.position.set(0, -headR * 0.16, -headR * 0.92)
    const coilMesh = new THREE.Mesh(
      createSoftOrganicPuffGeo(tracker, headR * 0.36, 1.08, 0.86, 0.88),
      hairMat,
    )
    coilMesh.position.z = -headR * 0.12
    lowCoil.add(coilMesh)
    hairGroup.add(lowCoil)
    rig.hairTailL = lowCoil
    rig.hairTailR = null
    return
  }

  // Sculpted normal-softened cranial hair shell with open facial hairline arch
  const crownCap = new THREE.Mesh(
    createCranialHairShellGeo(tracker, headR * 1.045, 1.03, crownScaleY, 0.98),
    hairMat,
  )
  crownCap.position.set(0, crownY, -headR * 0.12)
  crownCap.castShadow = true
  hairGroup.add(crownCap)

  // Soft Ghibli temple sideburn locks framing the ears cleanly outside the orbital window
  for (const s of [-1, 1] as const) {
    const templeLock = new THREE.Mesh(
      createSoftOrganicPuffGeo(tracker, headR * 0.22, 0.52, 1.14, 0.68),
      hairMat,
    )
    templeLock.position.set(s * headR * 0.88, headR * 0.1, headR * 0.24)
    templeLock.rotation.z = s * 0.12
    hairGroup.add(templeLock)
  }

  if (hairStyle === 'tay_chignon_bun' || hairStyle === 'elder_silver_bun') {
    const isElder = hairStyle === 'elder_silver_bun'
    const bunPivot = new THREE.Group()
    bunPivot.name = isElder ? 'elderSilverBunPivot' : 'tayChignonBunPivot'
    bunPivot.position.set(0, isElder ? headR * 0.18 : -headR * 0.1, -headR * 0.94)

    const bunMesh = new THREE.Mesh(
      createSoftOrganicPuffGeo(tracker, headR * (isElder ? 0.4 : 0.45), 1.08, 0.92, 0.96),
      hairMat,
    )
    bunMesh.position.set(0, 0, -headR * 0.18)
    bunMesh.castShadow = true
    bunPivot.add(bunMesh)

    // Braided wrap ring at bun base + turned wooden/silver `trâm cài tóc` hairpin + coral bead
    const wrapRing = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TorusGeometry(headR * 0.28, headR * 0.055, 7, 14)),
      tieMat,
    )
    wrapRing.position.set(0, 0, -headR * 0.04)
    bunPivot.add(wrapRing)

    const pin = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.CylinderGeometry(headR * 0.022, headR * 0.032, headR * 1.06, 8),
      ),
      isElder ? woodPinMat : silverPinMat,
    )
    pin.rotation.z = Math.PI * 0.42
    pin.position.set(0, headR * 0.04, -headR * 0.22)
    bunPivot.add(pin)

    const pinBead = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.055, 8, 7)),
      makeStudioGouacheMat(tracker, isElder ? '#7fa88e' : '#c83b32', 0.78),
    )
    pinBead.position.set(headR * 0.52, headR * 0.17, -headR * 0.22)
    bunPivot.add(pinBead)

    hairGroup.add(bunPivot)
    rig.hairTailL = bunPivot
    rig.hairTailR = null
  } else if (hairStyle === 'long_indigo_braid') {
    // Long single dorsal braid woven with indigo & crimson silk cord
    const braidPivot = new THREE.Group()
    braidPivot.name = 'longIndigoBraidPivot'
    braidPivot.position.set(0, -headR * 0.24, -headR * 0.92)
    for (let k = 0; k < 5; k++) {
      const segR = headR * (0.27 - k * 0.032)
      const puff = new THREE.Mesh(
        createSoftOrganicPuffGeo(tracker, segR, 0.92, 1.24, 0.88),
        hairMat,
      )
      puff.position.set(0, -headR * (0.2 + k * 0.34), -headR * 0.06 * k)
      braidPivot.add(puff)

      if (k % 2 === 1) {
        const cordWrap = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.TorusGeometry(segR * 0.78, headR * 0.032, 6, 10)),
          tieMat,
        )
        cordWrap.rotation.x = Math.PI * 0.5
        cordWrap.position.set(0, -headR * (0.2 + k * 0.34), -headR * 0.06 * k)
        braidPivot.add(cordWrap)
      }
    }
    const endTassel = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.ConeGeometry(headR * 0.14, headR * 0.34, 8)),
      tieMat,
    )
    endTassel.position.set(0, -headR * 1.82, -headR * 0.26)
    braidPivot.add(endTassel)

    hairGroup.add(braidPivot)
    rig.hairTailL = braidPivot
    rig.hairTailR = null
  } else if (hairStyle === 'braided_pigtails' || hairStyle === 'wavy_bob') {
    // Cheerful twin pigtails or soft Studio Ghibli chin-length wavy bob (bangs seated high above brows)
    for (let f = -1; f <= 1; f++) {
      const bang = new THREE.Mesh(
        createSoftOrganicPuffGeo(tracker, headR * 0.23, 0.84, 0.5, 0.62),
        hairMat,
      )
      bang.position.set(f * headR * 0.32, headR * (snugCrown ? 0.52 : 0.6), headR * 0.72)
      bang.rotation.z = -f * 0.12
      hairGroup.add(bang)
    }

    for (const s of [-1, 1] as const) {
      const tailPivot = new THREE.Group()
      tailPivot.name = s < 0 ? 'hairTailL' : 'hairTailR'
      tailPivot.position.set(s * headR * 0.88, -headR * 0.18, -headR * 0.16)
      const segs = hairStyle === 'braided_pigtails' ? 4 : 2
      for (let k = 0; k < segs; k++) {
        const puff = new THREE.Mesh(
          createSoftOrganicPuffGeo(
            tracker,
            headR * (hairStyle === 'braided_pigtails' ? 0.26 - k * 0.035 : 0.31 - k * 0.03),
            hairStyle === 'wavy_bob' ? 0.72 : 0.86,
            1.22,
            0.9,
          ),
          hairMat,
        )
        puff.position.set(s * headR * 0.06 * k, -headR * (0.2 + k * 0.3), headR * 0.03 * k)
        tailPivot.add(puff)
      }
      if (hairStyle === 'braided_pigtails') {
        const topTie = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.TorusGeometry(headR * 0.14, headR * 0.042, 6, 12)),
          tieMat,
        )
        topTie.rotation.x = Math.PI * 0.5
        topTie.position.set(0, -headR * 0.06, 0)
        const tipTie = topTie.clone()
        tipTie.scale.setScalar(0.82)
        tipTie.position.set(s * headR * 0.16, -headR * 0.98, headR * 0.1)
        tailPivot.add(topTie, tipTie)
      }
      hairGroup.add(tailPivot)
      if (s < 0) rig.hairTailL = tailPivot
      else rig.hairTailR = tailPivot
    }
  } else {
    // `windswept_fringe`, `short_parted`, `cropped_neat` (seated cleanly above eyebrows)
    const tuftCount = hairStyle === 'windswept_fringe' ? 5 : hairStyle === 'short_parted' ? 4 : 3
    const tuftR = hairStyle === 'cropped_neat' ? headR * 0.21 : headR * 0.26
    for (let t = 0; t < tuftCount; t++) {
      const frac = tuftCount > 1 ? (t / (tuftCount - 1)) * 2 - 1 : 0
      const tuft = new THREE.Mesh(
        createSoftOrganicPuffGeo(tracker, tuftR, 0.82, 0.5, 0.64),
        hairMat,
      )
      tuft.position.set(
        frac * headR * 0.46,
        headR * (snugCrown ? 0.52 : 0.62),
        headR * (hairStyle === 'cropped_neat' ? 0.68 : 0.73),
      )
      tuft.rotation.z =
        hairStyle === 'windswept_fringe'
          ? 0.28 - t * 0.04
          : hairStyle === 'short_parted'
            ? t === 0
              ? 0.22
              : -0.18
            : frac * -0.12
      hairGroup.add(tuft)
    }
    if (hairStyle === 'windswept_fringe') {
      const napePivot = new THREE.Group()
      napePivot.name = 'windsweptNapeTuft'
      napePivot.position.set(0, -headR * 0.26, -headR * 0.9)
      for (let n = -1; n <= 1; n++) {
        const feather = new THREE.Mesh(
          createSoftOrganicPuffGeo(tracker, headR * 0.22, 0.72, 1.15, 0.68),
          hairMat,
        )
        feather.position.set(n * headR * 0.28, -headR * 0.14, -headR * 0.06)
        feather.rotation.x = 0.28
        napePivot.add(feather)
      }
      hairGroup.add(napePivot)
      rig.hairTailL = napePivot
    } else {
      rig.hairTailL = null
    }
    rig.hairTailR = null
  }
}

function sculptCharacterHeadgear(
  rig: StudioCharacterRig,
  spec: GhibliCharacterSpec,
  tracker: StudioResourceTracker,
): void {
  clearNamedSubgroup(rig.headPivot, 'atelierHeadgear_')
  rig.tasselL = null
  rig.tasselR = null

  const headgear: GhibliHeadgear = spec.headgear
  if (headgear === 'none') return

  const headR = rig.headR
  const gearGroup = new THREE.Group()
  gearGroup.name = `atelierHeadgear_${headgear}`
  rig.headPivot.add(gearGroup)

  if (headgear === 'khan_do_dao_turban') {
    // Authentic wide folded hexagonal/winged scarlet Red Dao `Khăn đỏ` (`ref_02.jpg`, `ref_03.jpg`)
    const scarletMat = makeStudioGouacheMat(tracker, '#c92422', 0.86)
    const deepScarletMat = makeStudioGouacheMat(tracker, '#9d1a1a', 0.88)
    const archBandMat = makeStudioGouacheMat(tracker, '#f4ecda', 0.82, {
      map: getDaoBlackWhiteArchTexture(),
    })
    const brocadeBackMat = makeStudioGouacheMat(tracker, '#f2ead6', 0.83, {
      map: getRedDaoBrocadeTexture(),
      side: THREE.DoubleSide,
    })
    const goldYarnMat = makeStudioGouacheMat(tracker, '#e3b243', 0.82)

    // Sculpted hexagonal-pleated upper scarlet dome (`6-fold hexagonal turban silhouette`)
    const domeGeo = new THREE.CylinderGeometry(headR * 1.48, headR * 1.02, headR * 0.94, 6, 4)
    const dPos = domeGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < dPos.count; i++) {
      const vx = dPos.getX(i)
      const vy = dPos.getY(i)
      const vz = dPos.getZ(i)
      const ny = (vy + headR * 0.47) / (headR * 0.94)
      const swell = 1.0 + 0.24 * Math.sin(ny * Math.PI)
      dPos.setXYZ(i, vx * swell * 1.18, vy + headR * 0.72, vz * swell * 1.04)
    }
    domeGeo.computeVertexNormals()
    const dome = new THREE.Mesh(trackStudioGeo(tracker, domeGeo), scarletMat)
    dome.castShadow = true
    gearGroup.add(dome)

    // Center vertical fold crease ridge (`ref_02.jpg` prominent center-top fold seam)
    const centerCreaseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-headR * 0.06, headR * 0.74, headR * 0.92),
      new THREE.Vector3(0, headR * 1.28, headR * 0.48),
      new THREE.Vector3(headR * 0.05, headR * 1.24, -headR * 0.45),
    ])
    const centerFold = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TubeGeometry(centerCreaseCurve, 12, headR * 0.24, 9, false)),
      deepScarletMat,
    )
    centerFold.scale.set(0.72, 0.88, 1.0)
    gearGroup.add(centerFold)

    // Overarching left & right folded scarlet wings (`ref_02.jpg`, `ref_03.jpg`)
    for (const s of [-1, 1] as const) {
      const wingCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.08, headR * 1.14, headR * 0.56),
        new THREE.Vector3(s * headR * 1.22, headR * 0.88, headR * 0.32),
        new THREE.Vector3(s * headR * 1.84, headR * (s > 0 ? 0.22 : 0.34), -headR * 0.08),
        new THREE.Vector3(s * headR * 1.28, headR * 0.14, -headR * 0.74),
      ])
      const wing = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.TubeGeometry(wingCurve, 16, headR * 0.44, 10, false)),
        s > 0 ? scarletMat : deepScarletMat,
      )
      wing.scale.set(1.0, 0.78, 0.96)
      wing.castShadow = true
      gearGroup.add(wing)

      // Crisscrossing black-and-white woven inner forehead arch band (`ref_03.jpg`)
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.84, -headR * 0.2, headR * 0.54),
        new THREE.Vector3(s * headR * 0.64, headR * 0.64, headR * 0.84),
        new THREE.Vector3(-s * headR * 0.22, headR * 1.15, headR * 0.72),
      ])
      const archBand = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.TubeGeometry(archCurve, 14, headR * 0.098, 8, false)),
        archBandMat,
      )
      archBand.scale.set(1.12, 1.0, 0.58)
      gearGroup.add(archBand)

      //Lush multi-strand crimson & golden-ochre yarn side tassels (`tasselL` / `tasselR`)
      const tPivot = new THREE.Group()
      tPivot.name = s < 0 ? 'tasselL' : 'tasselR'
      tPivot.position.set(s * headR * 1.26, headR * 0.08, -headR * 0.04)
      for (let j = 0; j < 6; j++) {
        const ang = (j - 2.5) * 0.22
        const strandCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(s * headR * 0.14, -headR * 0.36, Math.sin(ang) * headR * 0.16),
          new THREE.Vector3(s * headR * 0.07, -headR * 0.78, Math.sin(ang) * headR * 0.24),
        ])
        const strand = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.TubeGeometry(strandCurve, 8, headR * 0.046, 6, false)),
          j === 2 || j === 4 ? goldYarnMat : scarletMat,
        )
        tPivot.add(strand)
      }
      gearGroup.add(tPivot)
      if (s < 0) rig.tasselL = tPivot
      else rig.tasselR = tPivot
    }

    // Embroidered rear drape panel covering the nape (`180°` turntable completeness)
    const rearDrape = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.PlaneGeometry(headR * 1.45, headR * 0.92, 4, 3)),
      brocadeBackMat,
    )
    rearDrape.position.set(0, headR * 0.14, -headR * 1.04)
    rearDrape.rotation.x = 0.16
    gearGroup.add(rearDrape)
  } else if (headgear === 'dao_ritual_crown') {
    // `Thầy Tào` upturned scalloped 5-peak ceremonial festival crown (`ref_04.jpg`)
    const crownTapestryMat = makeStudioGouacheMat(tracker, '#ecd084', 0.8, {
      map: getRitualRobeTapestryTexture(),
      side: THREE.DoubleSide,
    })
    const darkPipingMat = makeStudioGouacheMat(tracker, '#1f2432', 0.86)
    const spireMat = makeStudioGouacheMat(tracker, '#d8aa49', 0.76, { metalness: 0.06 })
    const crimsonRibbonMat = makeStudioGouacheMat(tracker, '#bc302a', 0.84, {
      side: THREE.DoubleSide,
    })

    const headband = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.CylinderGeometry(headR * 1.1, headR * 1.03, headR * 0.44, 18),
      ),
      darkPipingMat,
    )
    headband.position.y = headR * 0.5
    gearGroup.add(headband)

    // Upturned 5-peak scalloped brocade crown bowl (`ref_04.jpg` 5 front-to-side-to-rear peaks)
    const crestGeo = new THREE.CylinderGeometry(
      headR * 1.66,
      headR * 1.04,
      headR * 0.72,
      30,
      4,
      true,
    )
    const cPos = crestGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i)
      const vy = cPos.getY(i)
      const vz = cPos.getZ(i)
      const theta = Math.atan2(vx, vz)
      const vFrac = (vy + headR * 0.36) / (headR * 0.72)
      if (vFrac > 0.25) {
        const fivePeak = Math.cos(theta * 5.0) * headR * 0.16 * vFrac
        const frontProminence = Math.cos(theta) * headR * 0.11 * vFrac
        const upturn = vFrac * vFrac * headR * 0.12
        cPos.setXYZ(i, vx * (1 + 0.08 * vFrac), vy + fivePeak + frontProminence, vz + (vz > 0 ? upturn : -upturn * 0.6))
      }
    }
    crestGeo.computeVertexNormals()
    const crest = new THREE.Mesh(trackStudioGeo(tracker, crestGeo), crownTapestryMat)
    crest.position.y = headR * 0.84
    crest.castShadow = true
    gearGroup.add(crest)

    // Sacred front brass/silver mirror disc (`gương hộ tâm`) on crown center peak
    const mirrorBoss = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CylinderGeometry(headR * 0.15, headR * 0.15, headR * 0.04, 14)),
      spireMat,
    )
    mirrorBoss.rotation.x = Math.PI * 0.42
    mirrorBoss.position.set(0, headR * 0.88, headR * 1.38)
    gearGroup.add(mirrorBoss)

    // Lathe-turned wooden/brass pagoda spire finial + curved auspicious pin (`ref_04.jpg`)
    const finialPts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(headR * 0.24, headR * 0.08),
      new THREE.Vector2(headR * 0.15, headR * 0.28),
      new THREE.Vector2(headR * 0.21, headR * 0.44),
      new THREE.Vector2(headR * 0.11, headR * 0.62),
      new THREE.Vector2(headR * 0.05, headR * 0.8),
      new THREE.Vector2(0.001, headR * 0.9),
    ]
    const finial = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.LatheGeometry(finialPts, 14)),
      spireMat,
    )
    finial.position.y = headR * 0.94
    gearGroup.add(finial)

    const crossPinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-headR * 0.48, headR * 1.24, 0),
      new THREE.Vector3(0, headR * 1.14, 0),
      new THREE.Vector3(headR * 0.44, headR * 1.18, 0),
    ])
    const crossPin = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TubeGeometry(crossPinCurve, 8, headR * 0.022, 6, false)),
      spireMat,
    )
    gearGroup.add(crossPin)

    // Trailing crimson & gold brocade side ribbons (`tasselL` / `tasselR`)
    for (const s of [-1, 1] as const) {
      const rPivot = new THREE.Group()
      rPivot.name = s < 0 ? 'tasselL' : 'tasselR'
      rPivot.position.set(s * headR * 1.08, headR * 0.36, -headR * 0.12)
      const mainRibbon = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.PlaneGeometry(headR * 0.18, headR * 1.18, 1, 5)),
        crimsonRibbonMat,
      )
      mainRibbon.position.y = -headR * 0.58
      const brocadeTrim = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.PlaneGeometry(headR * 0.09, headR * 1.05, 1, 4)),
        crownTapestryMat,
      )
      brocadeTrim.position.set(s * headR * 0.04, -headR * 0.52, headR * 0.015)
      rPivot.add(mainRibbon, brocadeTrim)
      gearGroup.add(rPivot)
      if (s < 0) rig.tasselL = rPivot
      else rig.tasselR = rPivot
    }
  } else if (headgear === 'khan_cham_tay') {
    // Authentic folded Tày indigo `Khăn chàm` (`ref_01.jpg` high crown wrap + right-side ear point)
    const chamMat = makeStudioGouacheMat(
      tracker,
      spec.headgearColor || KAZUO_OGA_PALETTE.tayIndigo,
      0.86,
      { map: getTayIndigoWeaveTexture(), side: THREE.DoubleSide },
    )
    const innerFoldMat = makeStudioGouacheMat(tracker, '#1f2e48', 0.88)

    const outerWrap = new THREE.Mesh(
      createCranialHairShellGeo(tracker, headR * 1.12, 1.07, 0.96, 1.06),
      chamMat,
    )
    outerWrap.position.set(-headR * 0.02, headR * 0.38, -headR * 0.2)
    outerWrap.rotation.x = -0.18
    outerWrap.castShadow = true
    gearGroup.add(outerWrap)

    // High diagonal forehead cloth fold band seated cleanly above eyebrows (`ref_01.jpg`)
    const browFold = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.TorusGeometry(headR * 1.01, headR * 0.095, 8, 18, Math.PI * 1.08),
      ),
      innerFoldMat,
    )
    browFold.rotation.set(Math.PI * 0.44, 0, -0.04)
    browFold.position.set(0, headR * 0.54, -headR * 0.06)
    gearGroup.add(browFold)

    // Asymmetric folded right-ear drape point (`ref_01.jpg` foreground figure)
    const sideFlap = new THREE.Group()
    sideFlap.name = 'tasselR'
    sideFlap.position.set(headR * 1.02, headR * 0.24, -headR * 0.04)
    const flapMesh = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.ConeGeometry(headR * 0.34, headR * 0.76, 9)),
      chamMat,
    )
    flapMesh.rotation.z = Math.PI * 0.88
    flapMesh.scale.set(0.42, 1.0, 1.12)
    flapMesh.position.set(headR * 0.08, -headR * 0.3, 0)
    sideFlap.add(flapMesh)
    gearGroup.add(sideFlap)
    rig.tasselR = sideFlap
  } else if (headgear === 'non_la_conical') {
    // Lathe-turned Northern Vietnam `Nón lá` palm-leaf conical hat with inner bamboo ribs & silk chin strap
    const palmMat = makeStudioGouacheMat(tracker, spec.headgearColor || '#dbc48c', 0.84, {
      map: getWovenBambooGuiTexture(),
      side: THREE.DoubleSide,
    })
    const bambooRibMat = makeStudioGouacheMat(tracker, '#7c5732', 0.85)
    const strapMat = makeStudioGouacheMat(tracker, '#c84b42', 0.83)

    const conePts = [
      new THREE.Vector2(headR * 2.34, 0),
      new THREE.Vector2(headR * 1.56, headR * 0.42),
      new THREE.Vector2(headR * 0.82, headR * 0.82),
      new THREE.Vector2(0.001, headR * 1.24),
    ]
    const hatGroup = new THREE.Group()
    hatGroup.position.set(0, headR * 0.4, -headR * 0.04)
    hatGroup.rotation.x = -0.09
    gearGroup.add(hatGroup)

    const shell = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.LatheGeometry(conePts, 24)),
      palmMat,
    )
    shell.castShadow = true
    hatGroup.add(shell)

    // 3 concentric inner bamboo hoop ribs (`vành nón`) + outer brim ring + stitched apex cap
    const ribSpecs: [number, number][] = [
      [headR * 2.33, 0.0],
      [headR * 1.78, headR * 0.3],
      [headR * 1.22, headR * 0.6],
    ]
    for (let r = 0; r < ribSpecs.length; r++) {
      const hoop = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.TorusGeometry(ribSpecs[r][0], headR * (r === 0 ? 0.042 : 0.026), 6, 22),
        ),
        bambooRibMat,
      )
      hoop.rotation.x = Math.PI * 0.5
      hoop.position.y = ribSpecs[r][1]
      hatGroup.add(hoop)
    }

    const apexCap = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.ConeGeometry(headR * 0.16, headR * 0.18, 10)),
      bambooRibMat,
    )
    apexCap.position.y = headR * 1.2
    hatGroup.add(apexCap)

    // Soft silk chin ribbon (`quai nón lụa`) curving neatly beneath the jaw
    const chinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-headR * 0.94, headR * 0.38, headR * 0.08),
      new THREE.Vector3(-headR * 0.68, -headR * 0.56, headR * 0.42),
      new THREE.Vector3(0, -headR * 0.84, headR * 0.58),
      new THREE.Vector3(headR * 0.68, -headR * 0.56, headR * 0.42),
      new THREE.Vector3(headR * 0.94, headR * 0.38, headR * 0.08),
    ])
    const chinStrap = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TubeGeometry(chinCurve, 16, headR * 0.026, 6, false)),
      strapMat,
    )
    gearGroup.add(chinStrap)
  } else if (headgear === 'evn_hard_hat') {
    // Ribbed EVN dam safety helmet with central ridge, rain-gutter rim, visor, badge & chin-clip
    const helmMat = makeStudioGouacheMat(tracker, spec.headgearColor || '#efb83c', 0.78)
    const darkStrapMat = makeStudioGouacheMat(tracker, '#2f3540', 0.85)
    const badgeMat = makeStudioGouacheMat(tracker, '#c8342d', 0.8)

    const shell = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.SphereGeometry(headR * 1.14, 18, 12, 0, TWO_PI, 0, Math.PI * 0.52),
      ),
      helmMat,
    )
    shell.position.y = headR * 0.31
    shell.castShadow = true
    gearGroup.add(shell)

    // Raised structural crown rib
    const crownRib = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(headR * 0.22, headR * 0.15, headR * 1.68)),
      helmMat,
    )
    crownRib.position.set(0, headR * 1.38, -headR * 0.04)
    gearGroup.add(crownRib)

    // Rain-gutter brim & extended front visor seated cleanly above eyebrows & safety glasses
    const gutter = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.CylinderGeometry(headR * 1.15, headR * 1.24, headR * 0.08, 18),
      ),
      helmMat,
    )
    gutter.scale.set(1.02, 1.0, 1.15)
    gutter.position.set(0, headR * 0.35, headR * 0.1)
    gearGroup.add(gutter)

    // Front EVN safety crest badge
    const badge = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CircleGeometry(headR * 0.17, 12)),
      badgeMat,
    )
    badge.position.set(0, headR * 0.74, headR * 1.08)
    badge.rotation.x = -0.34
    gearGroup.add(badge)

    // Side suspension clips
    for (const s of [-1, 1] as const) {
      const clip = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.BoxGeometry(headR * 0.06, headR * 0.22, headR * 0.12)),
        darkStrapMat,
      )
      clip.position.set(s * headR * 1.02, headR * 0.2, headR * 0.04)
      gearGroup.add(clip)
    }
  } else if (headgear === 'skipper_visored_cap') {
    // Tourist boat captain peaked cap with flat structured crown, dark visor, gold braid & badge
    const crownMat = makeStudioGouacheMat(
      tracker,
      spec.headgearColor || KAZUO_OGA_PALETTE.tourBoatTealTrim,
      0.82,
    )
    const visorMat = makeStudioGouacheMat(tracker, '#1f2736', 0.78)
    const goldBraidMat = makeStudioGouacheMat(tracker, '#e2b84e', 0.78)

    const band = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.CylinderGeometry(headR * 1.06, headR * 1.04, headR * 0.26, 18),
      ),
      visorMat,
    )
    band.position.y = headR * 0.52
    gearGroup.add(band)

    const flatTop = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.CylinderGeometry(headR * 1.24, headR * 1.06, headR * 0.28, 18),
      ),
      crownMat,
    )
    flatTop.scale.set(1.0, 1.0, 1.08)
    flatTop.position.set(0, headR * 0.75, -headR * 0.04)
    flatTop.rotation.x = -0.09
    flatTop.castShadow = true
    gearGroup.add(flatTop)

    const visor = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.CylinderGeometry(headR * 1.05, headR * 1.18, headR * 0.055, 16, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
      ),
      visorMat,
    )
    visor.scale.set(1.0, 1.0, 1.28)
    visor.position.set(0, headR * 0.43, headR * 0.2)
    visor.rotation.x = 0.05
    gearGroup.add(visor)

    const goldCord = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.TorusGeometry(headR * 1.06, headR * 0.032, 6, 16, Math.PI * 0.9),
      ),
      goldBraidMat,
    )
    goldCord.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.05)
    goldCord.position.set(0, headR * 0.46, headR * 0.04)
    gearGroup.add(goldCord)

    const anchorCrest = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CircleGeometry(headR * 0.13, 10)),
      goldBraidMat,
    )
    anchorCrest.position.set(0, headR * 0.64, headR * 1.08)
    gearGroup.add(anchorCrest)
  } else if (headgear === 'canvas_sun_hat') {
    // Plein-air painter's weathered linen sun hat with wide stitched brim & ribbon hatband
    const canvasMat = makeStudioGouacheMat(
      tracker,
      spec.headgearColor || KAZUO_OGA_PALETTE.sandstoneCobble,
      0.85,
      { map: getLinenApronAndPlaidTexture(), side: THREE.DoubleSide },
    )
    const bandMat = makeStudioGouacheMat(
      tracker,
      spec.attire.secondaryColor || KAZUO_OGA_PALETTE.tourBoatTealTrim,
      0.83,
      { side: THREE.DoubleSide },
    )

    const crownPts = [
      new THREE.Vector2(headR * 1.78, 0),
      new THREE.Vector2(headR * 1.08, headR * 0.12),
      new THREE.Vector2(headR * 1.02, headR * 0.62),
      new THREE.Vector2(headR * 0.88, headR * 0.76),
      new THREE.Vector2(0.001, headR * 0.78),
    ]
    const sunHat = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.LatheGeometry(crownPts, 20)),
      canvasMat,
    )
    sunHat.position.y = headR * 0.32
    sunHat.rotation.x = -0.06
    sunHat.castShadow = true
    gearGroup.add(sunHat)

    const hatBand = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.CylinderGeometry(headR * 1.07, headR * 1.09, headR * 0.14, 18),
      ),
      bandMat,
    )
    hatBand.position.y = headR * 0.48
    gearGroup.add(hatBand)

    const ribbonTail = new THREE.Group()
    ribbonTail.name = 'tasselR'
    ribbonTail.position.set(0, headR * 0.42, -headR * 1.08)
    for (const s of [-1, 1] as const) {
      const tail = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.PlaneGeometry(headR * 0.13, headR * 0.56, 1, 3)),
        bandMat,
      )
      tail.position.set(s * headR * 0.09, -headR * 0.26, -headR * 0.04)
      tail.rotation.z = s * 0.18
      ribbonTail.add(tail)
    }
    gearGroup.add(ribbonTail)
    rig.tasselR = ribbonTail
  }
}

function sculptFacialAccessoriesAndBeard(
  rig: StudioCharacterRig,
  spec: GhibliCharacterSpec,
  tracker: StudioResourceTracker,
): void {
  clearNamedSubgroup(rig.headPivot, 'atelierFaceAcc_')
  clearNamedSubgroup(rig.jawGroup, 'atelierBeard_')

  const headR = rig.headR
  const accGroup = new THREE.Group()
  accGroup.name = 'atelierFaceAcc_root'
  rig.headPivot.add(accGroup)

  // 1. Cultural Earrings (`silver_hoop`, `dao_tassel_stud`)
  let earringStyle: GhibliEarringStyle = spec.face.earrings ?? 'none'
  if (spec.face.earrings === undefined) {
    if (spec.attire.style === 'dao_do_ceremonial_tunic') {
      earringStyle = 'dao_tassel_stud'
    } else if (spec.attire.style === 'tay_cham_indigo_tunic' && spec.face.facialHair !== 'mustache' && spec.face.facialHair !== 'wispy_beard') {
      earringStyle = 'silver_hoop'
    }
  }

  if (earringStyle !== 'none') {
    const silverMat = makeStudioGouacheMat(tracker, '#dde3eb', 0.75, { metalness: 0.07 })
    const crimsonSilkMat = makeStudioGouacheMat(tracker, '#cf2824', 0.85)
    for (const s of [-1, 1] as const) {
      if (earringStyle === 'silver_hoop') {
        const hoop = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.TorusGeometry(headR * 0.115, headR * 0.02, 7, 14)),
          silverMat,
        )
        hoop.rotation.y = Math.PI * 0.5
        hoop.position.set(s * headR * 0.99, -headR * 0.24, -headR * 0.04)
        accGroup.add(hoop)
      } else {
        // Red Dao embossed silver flower stud + dangling crimson silk & silver drop (`ref_02.jpg`)
        const stud = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.SphereGeometry(headR * 0.055, 8, 6)),
          silverMat,
        )
        stud.position.set(s * headR * 0.99, -headR * 0.17, -headR * 0.03)
        const dropRing = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.TorusGeometry(headR * 0.085, headR * 0.016, 6, 12)),
          silverMat,
        )
        dropRing.rotation.y = Math.PI * 0.5
        dropRing.position.set(s * headR * 1.0, -headR * 0.27, -headR * 0.03)
        const tasselDrop = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.ConeGeometry(headR * 0.045, headR * 0.16, 6)),
          crimsonSilkMat,
        )
        tasselDrop.position.set(s * headR * 1.0, -headR * 0.39, -headR * 0.03)
        accGroup.add(stud, dropRing, tasselDrop)
      }
    }
  }

  // 2. Eyewear (`round_wire`, `safety_clear`)
  const glasses: GhibliGlassesStyle = spec.face.glasses ?? 'none'
  if (glasses !== 'none') {
    const isSafety = glasses === 'safety_clear'
    const frameMat = makeStudioGouacheMat(
      tracker,
      isSafety ? '#3e4754' : '#574638',
      0.77,
      { metalness: 0.06 },
    )
    const lensTintMat = makeStudioGouacheMat(tracker, '#dceaf2', 0.75, {
      transparent: true,
      opacity: isSafety ? 0.34 : 0.22,
    })

    for (const s of [-1, 1] as const) {
      const eyePos = s < 0 ? rig.eyeGroupL.position : rig.eyeGroupR.position
      const ex = eyePos.x
      const ey = eyePos.y + headR * 0.01
      const ez = Math.max(eyePos.z + headR * 0.055, headR * 0.96)

      const rim = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.TorusGeometry(
            headR * (isSafety ? 0.185 : 0.168),
            headR * (isSafety ? 0.023 : 0.017),
            7,
            16,
          ),
        ),
        frameMat,
      )
      rim.scale.set(isSafety ? 1.14 : 1.0, isSafety ? 0.88 : 1.0, 1.0)
      rim.position.set(ex, ey, ez)
      accGroup.add(rim)

      const lens = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.CircleGeometry(headR * 0.158, 14)),
        lensTintMat,
      )
      lens.scale.set(isSafety ? 1.12 : 1.0, isSafety ? 0.86 : 1.0, 1.0)
      lens.position.set(ex, ey, ez + headR * 0.004)
      accGroup.add(lens)

      // Ear temple arms extending back over the ears
      const temple = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.CylinderGeometry(headR * 0.014, headR * 0.014, headR * 0.92, 6),
        ),
        frameMat,
      )
      temple.rotation.x = Math.PI * 0.5
      temple.position.set(ex + s * headR * (isSafety ? 0.21 : 0.175), ey + headR * 0.015, headR * 0.48)
      accGroup.add(temple)
    }

    // Nose bridge arch + safety top brow guard aligned with live eye spacing
    const bridgeHalfSpan = Math.max(
      headR * 0.09,
      Math.abs(rig.eyeGroupR.position.x) - headR * 0.16,
    )
    const bridgeZ = Math.max(rig.eyeGroupL.position.z + headR * 0.06, headR * 0.965)
    const bridgeY = rig.eyeGroupL.position.y + headR * 0.02
    const bridge = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.TorusGeometry(bridgeHalfSpan, headR * 0.017, 6, 10, Math.PI * 0.85),
      ),
      frameMat,
    )
    bridge.position.set(0, bridgeY, bridgeZ)
    bridge.rotation.z = Math.PI * 0.08
    accGroup.add(bridge)

    if (isSafety) {
      const browBar = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.BoxGeometry(
            (Math.abs(rig.eyeGroupR.position.x) + headR * 0.22) * 2,
            headR * 0.034,
            headR * 0.075,
          ),
        ),
        frameMat,
      )
      browBar.position.set(0, bridgeY + headR * 0.15, bridgeZ - headR * 0.025)
      accGroup.add(browBar)
    }
  }

  // 3. Facial Hair (`mustache`, `wispy_beard`)
  const facialHair = spec.face.facialHair ?? 'none'
  if (facialHair !== 'none') {
    const beardMat = makeStudioGouacheMat(tracker, spec.hairColor, 0.88)

    // Upper-lip sculpted twin-wing mustache on `headPivot`
    for (const s of [-1, 1] as const) {
      const wingCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.02, -headR * 0.16, headR * 0.94),
        new THREE.Vector3(s * headR * 0.14, -headR * 0.19, headR * 0.91),
        new THREE.Vector3(s * headR * 0.25, -headR * 0.24, headR * 0.83),
      ])
      const wing = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.TubeGeometry(wingCurve, 7, headR * 0.042, 6, false)),
        beardMat,
      )
      accGroup.add(wing)
    }

    if (facialHair === 'wispy_beard') {
      // Mount chin beard on `jawGroup` when near chin so speech jaw motion animates beard naturally!
      const beardGroup = new THREE.Group()
      beardGroup.name = 'atelierBeard_wispy'
      const jawWorldOffset = rig.jawGroup.position
      const tuft = new THREE.Mesh(
        createSoftOrganicPuffGeo(tracker, headR * 0.2, 0.92, 1.48, 0.68),
        beardMat,
      )
      tuft.position.set(
        -jawWorldOffset.x,
        -headR * 0.56 - jawWorldOffset.y,
        headR * 0.82 - jawWorldOffset.z,
      )
      tuft.rotation.x = 0.14
      const tip = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.ConeGeometry(headR * 0.11, headR * 0.28, 7)),
        beardMat,
      )
      tip.rotation.x = Math.PI - 0.15
      tip.position.set(
        -jawWorldOffset.x,
        -headR * 0.78 - jawWorldOffset.y,
        headR * 0.84 - jawWorldOffset.z,
      )
      beardGroup.add(tuft, tip)
      rig.jawGroup.add(beardGroup)
    }
  }
}

// ============================================================================
// 4. Master Atelier Garment & Ornament Tailor (`dressCharacterInAtelier`)
// ============================================================================

function addCompactHarvesterBackGui(
  rig: StudioCharacterRig,
  tracker: StudioResourceTracker,
): void {
  clearNamedSubgroup(rig.backBasketPivot, 'atelierHarvesterGui')
  const H = rig.heightM
  const guiGroup = new THREE.Group()
  guiGroup.name = 'atelierHarvesterGui'
  rig.backBasketPivot.add(guiGroup)

  const guiMat = makeStudioGouacheMat(tracker, '#c8a96e', 0.84, {
    map: getWovenBambooGuiTexture(),
    side: THREE.DoubleSide,
  })
  const rattanMat = makeStudioGouacheMat(tracker, '#5f4024', 0.86)
  const teaBudMat = makeStudioGouacheMat(tracker, '#dde6ca', 0.82)
  const teaLeafMat = makeStudioGouacheMat(tracker, '#6d9452', 0.84)

  const guiPts = [
    new THREE.Vector2(0.001, -0.11 * H),
    new THREE.Vector2(0.068 * H, -0.1 * H),
    new THREE.Vector2(0.092 * H, 0.03 * H),
    new THREE.Vector2(0.126 * H, 0.19 * H),
  ]
  const basket = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.LatheGeometry(guiPts, 14)),
    guiMat,
  )
  basket.position.set(0, 0, -0.065 * H)
  basket.rotation.x = -0.08
  basket.castShadow = true
  guiGroup.add(basket)

  const rim = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.TorusGeometry(0.126 * H, 0.011 * H, 6, 16)),
    rattanMat,
  )
  rim.rotation.x = Math.PI * 0.5 - 0.08
  rim.position.set(0, 0.188 * H, -0.08 * H)
  guiGroup.add(rim)

  for (let b = 0; b < 6; b++) {
    const ang = (b / 5) * TWO_PI
    const r = b === 0 ? 0 : 0.056 * H
    const puff = new THREE.Mesh(
      createSoftOrganicPuffGeo(tracker, (b === 0 ? 0.064 : 0.044) * H, 1.05, 0.72, 1.05),
      b % 2 === 0 ? teaBudMat : teaLeafMat,
    )
    puff.position.set(
      Math.cos(ang) * r,
      0.186 * H + (b === 0 ? 0.02 * H : 0),
      -0.078 * H + Math.sin(ang) * r,
    )
    guiGroup.add(puff)
  }
}

export function dressCharacterInAtelier(
  rig: StudioCharacterRig,
  spec: GhibliCharacterSpec,
  tracker: StudioResourceTracker,
  sharedUniforms?: GhibliShaderUniforms,
): void {
  if (sharedUniforms && !tracker.sharedUniforms) {
    tracker.sharedUniforms = sharedUniforms
  }

  // Clean any previous atelier garment groups & base cloth placeholders when tailoring the rig
  clearNamedSubgroup(rig.pelvisGroup, 'atelier_')
  clearNamedSubgroup(rig.lumbarGroup, 'atelier_')
  clearNamedSubgroup(rig.thoracicGroup, 'atelier_')
  clearNamedSubgroup(rig.shoulderL, 'atelier_')
  clearNamedSubgroup(rig.shoulderR, 'atelier_')
  clearNamedSubgroup(rig.elbowL, 'atelier_')
  clearNamedSubgroup(rig.elbowR, 'atelier_')
  clearNamedSubgroup(rig.hipL, 'atelier_')
  clearNamedSubgroup(rig.hipR, 'atelier_')
  clearNamedSubgroup(rig.kneeL, 'atelier_')
  clearNamedSubgroup(rig.kneeR, 'atelier_')

  removeNamedChildMesh(rig.pelvisGroup, 'basePelvisMesh')
  removeNamedChildMesh(rig.lumbarGroup, 'baseLumbarMesh')
  removeNamedChildMesh(rig.thoracicGroup, 'baseThoracicMesh')
  removeNamedChildMesh(rig.shoulderL, 'baseUpperArmL')
  removeNamedChildMesh(rig.shoulderR, 'baseUpperArmR')
  removeNamedChildMesh(rig.elbowL, 'baseForearmL')
  removeNamedChildMesh(rig.elbowR, 'baseForearmR')
  removeNamedChildMesh(rig.hipL, 'baseThighL')
  removeNamedChildMesh(rig.hipR, 'baseThighR')
  removeNamedChildMesh(rig.kneeL, 'baseShinL')
  removeNamedChildMesh(rig.kneeR, 'baseShinR')

  rig.tunicHemFront = null
  rig.tunicHemBack = null
  rig.tunicSideL = null
  rig.tunicSideR = null
  rig.sashTailPivot = null
  rig.necklaceTorquePivot = null

  const H = rig.heightM
  const lumbarLen = rig.lumbarLen
  const thoracicLen = rig.thoracicLen
  const halfTorsoW = rig.halfTorsoW
  const limbScale = rig.limbScale
  const style = spec.attire.style

  const depthScale =
    rig.bodyBuild === 'plump'
      ? 0.88
      : rig.bodyBuild === 'stocky'
        ? 0.8
        : rig.bodyBuild === 'athletic'
          ? 0.74
          : 0.68

  const isIndigoVernacular =
    style === 'tay_cham_indigo_tunic' ||
    style === 'dao_do_ceremonial_tunic' ||
    style === 'shan_tea_harvester_tunic'
  const isLinenCraft = style === 'barista_linen_apron' || style === 'plein_air_smock'

  const primTex = isIndigoVernacular
    ? getTayIndigoWeaveTexture()
    : isLinenCraft
      ? getLinenApronAndPlaidTexture()
      : null

  const primMat = makeStudioGouacheMat(tracker, spec.attire.primaryColor, 0.85, {
    map: primTex,
  })
  const secMat = makeStudioGouacheMat(tracker, spec.attire.secondaryColor, 0.84, {
    map: style === 'barista_linen_apron' ? getLinenApronAndPlaidTexture() : null,
    side: THREE.DoubleSide,
  })
  const accMat = makeStudioGouacheMat(tracker, spec.attire.accentColor, 0.8, {
    side: THREE.DoubleSide,
  })
  const trouserMat = makeStudioGouacheMat(tracker, spec.attire.trouserColor, 0.86, {
    map: isIndigoVernacular ? getTayIndigoWeaveTexture() : null,
  })
  const silverMat = makeStudioGouacheMat(tracker, '#dde3eb', 0.75, { metalness: 0.07 })
  const brassMat = makeStudioGouacheMat(tracker, '#d8aa49', 0.76, { metalness: 0.07 })
  const leatherMat = makeStudioGouacheMat(tracker, '#593b25', 0.84)

  // Sync clavicle & shoulder deltoid cap fabrics to the textured primary garment weave
  for (const grp of [rig.clavicleL, rig.clavicleR, rig.shoulderL, rig.shoulderR]) {
    for (let i = 0; i < grp.children.length; i++) {
      const ch = grp.children[i]
      if (ch instanceof THREE.Mesh && ch.name === '') {
        ch.material = primMat
      }
    }
  }

  // --------------------------------------------------------------------------
  // A. Axial Garment Bodice (`lumbarGroup` + `thoracicGroup` + Stand Collar)
  // --------------------------------------------------------------------------
  const waistMul =
    rig.bodyBuild === 'slender'
      ? 0.8
      : rig.bodyBuild === 'athletic'
        ? 0.85
        : rig.bodyBuild === 'stocky'
          ? 0.98
          : 1.09
  const chestMul =
    rig.bodyBuild === 'athletic'
      ? 1.1
      : rig.bodyBuild === 'stocky'
        ? 1.06
        : rig.bodyBuild === 'plump'
          ? 1.05
          : 0.96

  const lumbarBodice = new THREE.Group()
  lumbarBodice.name = 'atelier_lumbarBodice'
  const lumbarMesh = new THREE.Mesh(
    createAxialGarmentBodiceGeo(
      tracker,
      lumbarLen * 1.12,
      halfTorsoW * 0.92 * waistMul,
      halfTorsoW * 0.88 * waistMul,
      halfTorsoW * 0.96 * chestMul,
      depthScale,
      false,
    ),
    primMat,
  )
  lumbarMesh.castShadow = true
  lumbarBodice.add(lumbarMesh)
  rig.lumbarGroup.add(lumbarBodice)

  const thoracicBodice = new THREE.Group()
  thoracicBodice.name = 'atelier_thoracicBodice'
  const thoracicMesh = new THREE.Mesh(
    createAxialGarmentBodiceGeo(
      tracker,
      thoracicLen * 1.03,
      halfTorsoW * 0.95 * chestMul,
      halfTorsoW * 1.04 * chestMul,
      halfTorsoW * 0.96 * chestMul,
      depthScale,
      true,
    ),
    primMat,
  )
  thoracicMesh.castShadow = true
  thoracicBodice.add(thoracicMesh)

  // Continuous sloped raglan / trapezius shoulder-yoke mantle bridging chest into upper-arm sleeves
  // so shoulder-to-torso transitions read as soft hand-tailored cloth rather than vertical pill seams
  const yokeSpanX = rig.shoulderSpanHalfX + 0.038 * H * limbScale
  const yokeGeo = createSoftOrganicPuffGeo(
    tracker,
    1.0,
    yokeSpanX,
    thoracicLen * 0.24,
    halfTorsoW * chestMul * depthScale * 0.9,
    16,
    10,
  )
  const yokeMesh = new THREE.Mesh(yokeGeo, primMat)
  yokeMesh.name = 'atelier_shoulderYokeMantle'
  yokeMesh.position.set(0, thoracicLen * 0.81, 0)
  yokeMesh.castShadow = true
  thoracicBodice.add(yokeMesh)

  // Stand mandarin / work-shirt collar encircling base of neck
  const collarMat =
    style === 'skipper_life_vest'
      ? accMat
      : style === 'dao_do_ceremonial_tunic'
        ? makeStudioGouacheMat(tracker, '#1e2c46', 0.86)
        : primMat
  const standCollar = new THREE.Mesh(
    trackStudioGeo(
      tracker,
      new THREE.CylinderGeometry(
        rig.headR * 0.46,
        rig.headR * 0.54,
        0.032 * H,
        16,
        1,
        true,
        style === 'dao_do_ceremonial_tunic' ? 0.35 : 0,
        style === 'dao_do_ceremonial_tunic' ? TWO_PI - 0.7 : TWO_PI,
      ),
    ),
    collarMat,
  )
  standCollar.position.set(0, thoracicLen * 1.01, 0)
  thoracicBodice.add(standCollar)
  rig.thoracicGroup.add(thoracicBodice)

  // --------------------------------------------------------------------------
  // B. 4-Panel Articulated Split Tunic Skirts & Waist Sash (`pelvisGroup` / `lumbarGroup`)
  // --------------------------------------------------------------------------
  const isLongSplitTunic =
    style === 'tay_cham_indigo_tunic' ||
    style === 'dao_do_ceremonial_tunic' ||
    style === 'dao_shaman_ritual_robe' ||
    style === 'shan_tea_harvester_tunic'

  if (isLongSplitTunic) {
    const panelLen =
      style === 'tay_cham_indigo_tunic' || style === 'dao_shaman_ritual_robe'
        ? 0.295 * H
        : style === 'dao_do_ceremonial_tunic'
          ? 0.255 * H
          : 0.2 * H

    const panelTex =
      style === 'dao_shaman_ritual_robe'
        ? getRitualRobeTapestryTexture()
        : getTayIndigoWeaveTexture()
    const panelMat = makeStudioGouacheMat(
      tracker,
      style === 'dao_shaman_ritual_robe' ? '#e5d6b6' : spec.attire.primaryColor,
      0.85,
      { map: panelTex, side: THREE.DoubleSide },
    )

    const waistAnchorY = lumbarLen * 0.2

    const tunicHemFront = new THREE.Group()
    tunicHemFront.name = 'atelier_tunicHemFront'
    tunicHemFront.position.set(0, waistAnchorY, 0.012 * H)
    const frontFlap = new THREE.Mesh(
      createSplitSkirtFlapGeo(
        tracker,
        halfTorsoW * 0.82,
        halfTorsoW * 1.06,
        panelLen,
        halfTorsoW * depthScale * 0.96,
        1,
      ),
      panelMat,
    )
    frontFlap.castShadow = true
    tunicHemFront.add(frontFlap)

    // Red Dao embroidered skirt hem border band (`ref_02.jpg`) laminated flush onto curved `frontFlap`
    if (style === 'dao_do_ceremonial_tunic') {
      const hemTrim = new THREE.Mesh(
        createCurvedSkirtHemTrimGeo(
          tracker,
          halfTorsoW * 0.82,
          halfTorsoW * 1.06,
          panelLen,
          halfTorsoW * depthScale * 0.96,
          0.82,
          0.96,
          0.0022 * H,
        ),
        makeStudioGouacheMat(tracker, '#f2ead6', 0.82, {
          map: getRedDaoBrocadeTexture(),
          side: THREE.DoubleSide,
        }),
      )
      tunicHemFront.add(hemTrim)
    }
    rig.pelvisGroup.add(tunicHemFront)
    rig.tunicHemFront = tunicHemFront

    const tunicHemBack = new THREE.Group()
    tunicHemBack.name = 'atelier_tunicHemBack'
    tunicHemBack.position.set(0, waistAnchorY, -0.012 * H)
    const backFlap = new THREE.Mesh(
      createSplitSkirtFlapGeo(
        tracker,
        halfTorsoW * 0.82,
        halfTorsoW * 1.08,
        panelLen,
        halfTorsoW * depthScale * 0.96,
        -1,
      ),
      panelMat,
    )
    backFlap.castShadow = true
    tunicHemBack.add(backFlap)
    rig.pelvisGroup.add(tunicHemBack)
    rig.tunicHemBack = tunicHemBack

    // Bilateral hip split panels (`tunicSideL` / `tunicSideR`) for authentic 5-panel `Áo chàm` silhouette
    for (const s of [-1, 1] as const) {
      const sidePivot = new THREE.Group()
      sidePivot.name = s < 0 ? 'atelier_tunicSideL' : 'atelier_tunicSideR'
      sidePivot.position.set(s * halfTorsoW * 0.78 * waistMul, waistAnchorY, 0)
      const sideFlap = new THREE.Mesh(
        createSideSkirtPanelGeo(
          tracker,
          halfTorsoW * depthScale * 0.48,
          halfTorsoW * depthScale * 0.74,
          panelLen * 0.92,
          0.028 * H,
          s,
        ),
        panelMat,
      )
      sideFlap.castShadow = true
      sidePivot.add(sideFlap)
      rig.pelvisGroup.add(sidePivot)
      if (s < 0) rig.tunicSideL = sidePivot
      else rig.tunicSideR = sidePivot
    }

    if (rig.seatedPose) {
      tunicHemFront.rotation.x = -Math.PI * 0.38
      if (rig.tunicSideL) rig.tunicSideL.rotation.z = -0.14
      if (rig.tunicSideR) rig.tunicSideR.rotation.z = 0.14
    }
  }

  // Sculpted waist sash (`thắt lưng lụa`) or utility belt on `lumbarGroup`
  const beltIsLeather =
    style === 'hv_grid_coveralls' ||
    style === 'evn_inspector_vest' ||
    style === 'school_scarf_uniform'
  const sashHeight = isLongSplitTunic ? 0.064 * H : 0.036 * H
  const sashBand = new THREE.Mesh(
    trackStudioGeo(
      tracker,
      new THREE.CylinderGeometry(
        halfTorsoW * 0.91 * waistMul,
        halfTorsoW * 0.94 * waistMul,
        sashHeight,
        18,
      ),
    ),
    beltIsLeather ? leatherMat : secMat,
  )
  sashBand.scale.set(1.02, 1.0, depthScale * 1.04)
  sashBand.position.y = lumbarLen * 0.28
  lumbarBodice.add(sashBand)

  if (beltIsLeather) {
    const buckle = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.036 * H, 0.038 * H, 0.016 * H)),
      brassMat,
    )
    buckle.position.set(0, lumbarLen * 0.28, halfTorsoW * 0.94 * waistMul * depthScale)
    lumbarBodice.add(buckle)
  }

  if (isLongSplitTunic || style === 'river_fisher_shirt' || style === 'barista_linen_apron') {
    const sashTailPivot = new THREE.Group()
    sashTailPivot.name = 'atelier_sashTailPivot'
    const isRearBow = style === 'barista_linen_apron' || style === 'tay_cham_indigo_tunic'
    const isFrontStreamers = style === 'dao_shaman_ritual_robe'

    if (isFrontStreamers) {
      // `Thầy Tào` multi-colored embroidered ritual streamers (`dải phướn`, `ref_04.jpg`)
      sashTailPivot.position.set(0, lumbarLen * 0.22, halfTorsoW * depthScale * 0.98)
      const streamerCols = ['#e2b454', '#c63f34', '#4a6b8c', '#d8a648', '#c63f34', '#e2b454']
      for (let st = 0; st < streamerCols.length; st++) {
        const sx = (st - 2.5) * 0.036 * H
        const streamer = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.PlaneGeometry(0.028 * H, 0.27 * H, 1, 5)),
          makeStudioGouacheMat(tracker, streamerCols[st], 0.84, { side: THREE.DoubleSide }),
        )
        streamer.position.set(sx, -0.135 * H, 0.008 * H)
        sashTailPivot.add(streamer)
      }
    } else {
      sashTailPivot.position.set(
        isRearBow ? 0.02 * H : halfTorsoW * 0.62 * waistMul,
        lumbarLen * 0.26,
        isRearBow ? -halfTorsoW * depthScale * 0.96 : -halfTorsoW * depthScale * 0.56,
      )
      const knot = new THREE.Mesh(
        createSoftOrganicPuffGeo(tracker, 0.024 * H, 1.35, 0.9, 0.85),
        secMat,
      )
      sashTailPivot.add(knot)
      for (let r = 0; r < 2; r++) {
        const tail = new THREE.Mesh(
          trackStudioGeo(tracker, new THREE.PlaneGeometry(0.038 * H, 0.21 * H, 1, 5)),
          secMat,
        )
        tail.position.set((r - 0.5) * 0.03 * H, -0.105 * H, -0.008 * H * (r + 1))
        tail.rotation.z = (r - 0.5) * 0.18
        sashTailPivot.add(tail)
      }
    }
    lumbarBodice.add(sashTailPivot)
    rig.sashTailPivot = sashTailPivot
  }

  // --------------------------------------------------------------------------
  // C. Heritage & Occupational Chest / Jewelry / Pocket Craft Details
  // --------------------------------------------------------------------------
  let cuffMatOverride: THREE.MeshStandardMaterial | null = null
  let shortRolledSleeves = false

  if (style === 'tay_cham_indigo_tunic' || style === 'shan_tea_harvester_tunic') {
    // 1. Silver `Kiềng cổ` crescent torque on `necklaceTorquePivot` with lotus-bud terminals
    const torquePivot = new THREE.Group()
    torquePivot.name = 'atelier_necklaceTorquePivot'
    torquePivot.position.set(0, thoracicLen * 0.94, 0.008 * H)
    const torqueRing = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.TorusGeometry(0.066 * H, 0.0075 * H, 8, 20, Math.PI * 1.72),
      ),
      silverMat,
    )
    torqueRing.rotation.set(Math.PI * 0.56, 0, -Math.PI * 0.36)
    torquePivot.add(torqueRing)
    for (const s of [-1, 1] as const) {
      const lotusTip = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.SphereGeometry(0.011 * H, 8, 6)),
        silverMat,
      )
      lotusTip.position.set(s * 0.026 * H, 0.01 * H, -0.056 * H)
      torquePivot.add(lotusTip)
    }
    thoracicBodice.add(torquePivot)
    rig.necklaceTorquePivot = torquePivot

    // 2. Asymmetric right-underarm `Áo năm thân` diagonal seam + 5 brass `cúc đồng` buttons (`ref_01.jpg`)
    const zChest = halfTorsoW * chestMul * depthScale
    const placketCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.008 * H, thoracicLen * 0.96, zChest * 0.72),
      new THREE.Vector3(halfTorsoW * 0.48, thoracicLen * 0.72, zChest * 0.92),
      new THREE.Vector3(halfTorsoW * 0.82, thoracicLen * 0.34, zChest * 0.56),
      new THREE.Vector3(halfTorsoW * 0.86 * waistMul, 0.02 * H, zChest * 0.24),
    ])
    const placketPipe = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TubeGeometry(placketCurve, 12, 0.0048 * H, 6, false)),
      makeStudioGouacheMat(tracker, '#19263c', 0.88),
    )
    thoracicBodice.add(placketPipe)

    for (let b = 0; b < 5; b++) {
      const pt = placketCurve.getPoint(0.08 + b * 0.21)
      const brassBtn = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.SphereGeometry(0.0068 * H, 7, 6)),
        brassMat,
      )
      brassBtn.position.set(pt.x + 0.003 * H, pt.y, pt.z + 0.004 * H)
      thoracicBodice.add(brassBtn)
    }

    // 3. Swinging `Xà tích` silver hip chain + miniature gourd (`hồ lô`), coin & fish charms
    const zWaist = halfTorsoW * waistMul * depthScale
    const chainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(halfTorsoW * 0.82 * waistMul, lumbarLen * 0.28, zWaist * 0.35),
      new THREE.Vector3(halfTorsoW * 0.98 * waistMul, -0.04 * H, 0.02 * H),
      new THREE.Vector3(halfTorsoW * 0.84 * waistMul, -0.13 * H, -zWaist * 0.32),
    ])
    const xaTich = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TubeGeometry(chainCurve, 14, 0.0052 * H, 6, false)),
      silverMat,
    )
    lumbarBodice.add(xaTich)

    const charmDropPt = chainCurve.getPoint(0.55)
    // Tiny silver bottle gourd (`hồ lô bạc`) + silver fish charm (`cá bạc`)
    const gourdBot = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.SphereGeometry(0.011 * H, 7, 6)),
      silverMat,
    )
    gourdBot.position.set(charmDropPt.x + 0.006 * H, charmDropPt.y - 0.024 * H, charmDropPt.z + 0.01 * H)
    const gourdTop = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.SphereGeometry(0.0075 * H, 7, 6)),
      silverMat,
    )
    gourdTop.position.set(charmDropPt.x + 0.006 * H, charmDropPt.y - 0.011 * H, charmDropPt.z + 0.01 * H)
    const fishCharm = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.ConeGeometry(0.0085 * H, 0.026 * H, 6)),
      silverMat,
    )
    fishCharm.scale.set(0.45, 1.0, 1.0)
    fishCharm.position.set(charmDropPt.x + 0.008 * H, charmDropPt.y - 0.034 * H, charmDropPt.z - 0.014 * H)
    lumbarBodice.add(gourdBot, gourdTop, fishCharm)

    if (style === 'shan_tea_harvester_tunic' && spec.heldProp !== 'shan_tea_gui_basket') {
      addCompactHarvesterBackGui(rig, tracker)
    }
  } else if (style === 'dao_do_ceremonial_tunic') {
    // Red Dao cross-stitch lapels + 18 fluffy crimson wool pom-poms (`chùm bông đỏ`) + 7 embossed silver `nẹp bạc` clasps
    const brocadeMat = makeStudioGouacheMat(tracker, '#f4ecdc', 0.82, {
      map: getRedDaoBrocadeTexture(),
      side: THREE.DoubleSide,
    })
    cuffMatOverride = brocadeMat
    const pomMat = makeStudioGouacheMat(tracker, '#d12222', 0.91)
    const zFront = halfTorsoW * chestMul * depthScale

    for (const s of [-1, 1] as const) {
      const lapelCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.05 * H, thoracicLen * 0.98, zFront * 0.56),
        new THREE.Vector3(s * 0.046 * H, thoracicLen * 0.48, zFront * 1.03),
        new THREE.Vector3(s * 0.038 * H, -lumbarLen * 0.52, zFront * 0.94),
      ])
      const lapel = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.TubeGeometry(lapelCurve, 14, 0.022 * H, 7, false)),
        brocadeMat,
      )
      lapel.scale.set(1.18, 1.0, 0.42)
      thoracicBodice.add(lapel)

      // 9 fluffy 3D crimson wool pom-poms + silver spacer beads per lapel = 18 pom-poms (`ref_03.jpg`)
      for (let p = 0; p < 9; p++) {
        const t = p / 8
        const pt = lapelCurve.getPoint(t)
        const pom = new THREE.Mesh(
          createSoftOrganicPuffGeo(tracker, 0.016 * H, 1.08, 0.96, 1.08, 9, 7),
          pomMat,
        )
        pom.position.set(pt.x + s * 0.024 * H, pt.y, pt.z + 0.011 * H)
        thoracicBodice.add(pom)

        if (p < 8) {
          const midPt = lapelCurve.getPoint(t + 0.0625)
          const silverBead = new THREE.Mesh(
            trackStudioGeo(tracker, new THREE.SphereGeometry(0.0055 * H, 7, 6)),
            silverMat,
          )
          silverBead.position.set(midPt.x + s * 0.023 * H, midPt.y, midPt.z + 0.01 * H)
          thoracicBodice.add(silverBead)
        }
      }
    }

    // 7 square embossed silver `nẹp bạc` chest clasps with central circular boss (`ref_02.jpg`)
    const torquePivot = new THREE.Group()
    torquePivot.name = 'atelier_necklaceTorquePivot'
    thoracicBodice.add(torquePivot)
    rig.necklaceTorquePivot = torquePivot

    for (let c = 0; c < 7; c++) {
      const cy = thoracicLen * 0.78 - c * (thoracicLen + lumbarLen * 0.48) * 0.145
      const cz = zFront * (c < 4 ? 1.04 : 0.97)
      const claspPlate = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.BoxGeometry(0.038 * H, 0.028 * H, 0.011 * H)),
        silverMat,
      )
      claspPlate.position.set(0, cy, cz)
      const boss = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.SphereGeometry(0.0085 * H, 8, 6)),
        silverMat,
      )
      boss.scale.set(1.0, 1.0, 0.55)
      boss.position.set(0, cy, cz + 0.006 * H)
      torquePivot.add(claspPlate, boss)
    }

    // Authentic Red Dao embroidered rear upper-back `ấn hậu` brocade seal patch (`180°` view)
    const anHauPatch = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.PlaneGeometry(0.11 * H, 0.11 * H)),
      brocadeMat,
    )
    anHauPatch.rotation.y = Math.PI
    anHauPatch.position.set(0, thoracicLen * 0.58, -zFront * 1.03)
    thoracicBodice.add(anHauPatch)

    // Woven sage-indigo shoulder-to-hip satchel strap routed cleanly outside the 7 `nẹp bạc` clasps
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(halfTorsoW * 0.72, thoracicLen * 0.93, -0.01 * H),
      new THREE.Vector3(halfTorsoW * 0.68, thoracicLen * 0.48, zFront * 0.86),
      new THREE.Vector3(halfTorsoW * 0.92 * waistMul, -lumbarLen * 0.42, zFront * 0.34),
      new THREE.Vector3(halfTorsoW * 0.76, thoracicLen * 0.46, -zFront * 0.82),
      new THREE.Vector3(halfTorsoW * 0.72, thoracicLen * 0.93, -0.01 * H),
    ])
    const crossStrap = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TubeGeometry(strapCurve, 16, 0.0095 * H, 6, false)),
      makeStudioGouacheMat(tracker, '#5c6b63', 0.86),
    )
    const hipPouch = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.032 * H, 0.082 * H, 0.076 * H)),
      brocadeMat,
    )
    hipPouch.position.set(halfTorsoW * 0.96 * waistMul, -lumbarLen * 0.46, 0.02 * H)
    thoracicBodice.add(crossStrap, hipPouch)
  } else if (style === 'dao_shaman_ritual_robe') {
    // `Thầy Tào` torso-conforming curved tapestry vestment over-robe (`ref_04.jpg`, zero boxy boards!)
    const tapestryMat = makeStudioGouacheMat(tracker, '#efe3c6', 0.82, {
      map: getRitualRobeTapestryTexture(),
      side: THREE.DoubleSide,
    })
    cuffMatOverride = tapestryMat

    // Build front-and-back mandala-centered UV lathe shells hugging thoracic & lumbar contours
    const makeTapestryShellGeo = (
      segH: number,
      rBot: number,
      rMid: number,
      rTop: number,
      vStart: number,
      vEnd: number,
    ): THREE.BufferGeometry => {
      const pts = [
        new THREE.Vector2(rBot, -segH * 0.03),
        new THREE.Vector2(rMid, segH * 0.48),
        new THREE.Vector2(rTop, segH * 0.95),
        new THREE.Vector2(rTop * 0.72, segH * 1.01),
      ]
      // phiStart = -PI/2 starts at -X so u=0.25 (+Z front) & u=0.75 (-Z back) hit mandala center u=0.5!
      const geo = new THREE.LatheGeometry(pts, 28, -Math.PI * 0.5, TWO_PI)
      geo.scale(1.0, 1.0, depthScale * 1.04)
      const uv = geo.attributes.uv as THREE.BufferAttribute
      for (let i = 0; i < uv.count; i++) {
        const uRaw = uv.getX(i)
        const vRaw = uv.getY(i)
        uv.setXY(i, uRaw * 2.0, vStart + vRaw * (vEnd - vStart))
      }
      uv.needsUpdate = true
      geo.computeVertexNormals()
      return trackStudioGeo(tracker, geo)
    }

    const thoracicRobeShell = new THREE.Mesh(
      makeTapestryShellGeo(
        thoracicLen * 1.01,
        halfTorsoW * 0.99 * chestMul,
        halfTorsoW * 1.07 * chestMul,
        halfTorsoW * 0.88 * chestMul,
        0.38,
        0.96,
      ),
      tapestryMat,
    )
    thoracicRobeShell.castShadow = true
    thoracicBodice.add(thoracicRobeShell)

    const lumbarRobeShell = new THREE.Mesh(
      makeTapestryShellGeo(
        lumbarLen * 1.08,
        halfTorsoW * 0.95 * waistMul,
        halfTorsoW * 0.92 * waistMul,
        halfTorsoW * 0.99 * chestMul,
        0.04,
        0.42,
      ),
      tapestryMat,
    )
    lumbarRobeShell.castShadow = true
    lumbarBodice.add(lumbarRobeShell)

    // Crimson & gold ceremonial V-yoke collar piping hugging the curved chest
    const zFront = halfTorsoW * chestMul * depthScale * 1.05
    const collarTrimMat = makeStudioGouacheMat(tracker, '#b8322a', 0.84)
    for (const s of [-1, 1] as const) {
      const vCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * rig.headR * 0.48, thoracicLen * 0.99, zFront * 0.42),
        new THREE.Vector3(s * 0.036 * H, thoracicLen * 0.72, zFront * 0.98),
        new THREE.Vector3(0, thoracicLen * 0.52, zFront * 1.03),
      ])
      const vTrim = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.TubeGeometry(vCurve, 8, 0.0085 * H, 6, false)),
        collarTrimMat,
      )
      thoracicBodice.add(vTrim)
    }
  } else if (style === 'evn_inspector_vest') {
    // EVN hi-vis safety vest with sleeveless shoulder taper, reflective stripes, pen, ID & radio
    const vestMesh = new THREE.Mesh(
      createAxialGarmentBodiceGeo(
        tracker,
        thoracicLen * 0.95,
        halfTorsoW * 1.02 * chestMul,
        halfTorsoW * 1.06 * chestMul,
        halfTorsoW * 0.76 * chestMul,
        depthScale * 1.05,
        false,
      ),
      secMat,
    )
    thoracicBodice.add(vestMesh)

    const zVest = halfTorsoW * 1.08 * chestMul * depthScale * 1.05
    for (const sy of [thoracicLen * 0.24, thoracicLen * 0.52]) {
      const stripe = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.CylinderGeometry(
            halfTorsoW * 1.09 * chestMul,
            halfTorsoW * 1.09 * chestMul,
            0.022 * H,
            18,
          ),
        ),
        accMat,
      )
      stripe.scale.set(1.0, 1.0, depthScale * 1.06)
      stripe.position.y = sy
      thoracicBodice.add(stripe)
    }

    // Left breast pocket + clipped silver ballpoint pen + right laminated EVN ID badge + shoulder radio mic
    const pocket = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.048 * H, 0.054 * H, 0.012 * H)),
      secMat,
    )
    pocket.position.set(-halfTorsoW * 0.42, thoracicLen * 0.64, zVest * 0.92)
    const pen = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CylinderGeometry(0.0035 * H, 0.0035 * H, 0.052 * H, 6)),
      silverMat,
    )
    pen.position.set(-halfTorsoW * 0.34, thoracicLen * 0.72, zVest * 0.95)

    const idCard = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.042 * H, 0.056 * H, 0.008 * H)),
      makeStudioGouacheMat(tracker, '#f4efe2', 0.8),
    )
    idCard.position.set(halfTorsoW * 0.42, thoracicLen * 0.64, zVest * 0.92)
    const idHeader = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.042 * H, 0.014 * H, 0.009 * H)),
      makeStudioGouacheMat(tracker, '#2b5f9e', 0.8),
    )
    idHeader.position.set(halfTorsoW * 0.42, thoracicLen * 0.662, zVest * 0.922)

    const radioClip = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.028 * H, 0.044 * H, 0.022 * H)),
      makeStudioGouacheMat(tracker, '#2a303a', 0.82),
    )
    radioClip.position.set(-halfTorsoW * 0.56, thoracicLen * 0.86, zVest * 0.68)
    const antenna = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.CylinderGeometry(0.0025 * H, 0.0035 * H, 0.055 * H, 5)),
      makeStudioGouacheMat(tracker, '#20242c', 0.84),
    )
    antenna.position.set(-halfTorsoW * 0.56, thoracicLen * 0.91, zVest * 0.68)
    thoracicBodice.add(pocket, pen, idCard, idHeader, radioClip, antenna)
  } else if (style === 'hv_grid_coveralls') {
    // 220kV switchyard insulated coveralls with center zip placket, hi-vis chest strip & tool holster
    const zChest = halfTorsoW * chestMul * depthScale
    const zipPlacket = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.BoxGeometry(0.022 * H, thoracicLen + lumbarLen * 0.8, 0.01 * H),
      ),
      makeStudioGouacheMat(tracker, '#2d3a48', 0.85),
    )
    zipPlacket.position.set(0, thoracicLen * 0.35, zChest * 0.98)
    const chestChevron = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.CylinderGeometry(
          halfTorsoW * 1.03 * chestMul,
          halfTorsoW * 1.03 * chestMul,
          0.024 * H,
          18,
        ),
      ),
      accMat,
    )
    chestChevron.scale.set(1.0, 1.0, depthScale * 1.03)
    chestChevron.position.y = thoracicLen * 0.62
    thoracicBodice.add(zipPlacket, chestChevron)

    const pouch = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.068 * H, 0.076 * H, 0.048 * H)),
      leatherMat,
    )
    pouch.position.set(halfTorsoW * 0.94 * waistMul, lumbarLen * 0.16, 0.02 * H)
    lumbarBodice.add(pouch)
  } else if (style === 'barista_linen_apron') {
    shortRolledSleeves = true
    const zChest = halfTorsoW * chestMul * depthScale
    // Linen bib + neck loop + curved wrap-around café skirt apron + pocket with order pad
    const bib = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(halfTorsoW * 1.12, thoracicLen * 0.72, 0.012 * H)),
      secMat,
    )
    bib.position.set(0, thoracicLen * 0.38, zChest * 0.98)
    const neckStrap = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TorusGeometry(0.068 * H, 0.008 * H, 6, 16)),
      secMat,
    )
    neckStrap.rotation.x = Math.PI * 0.56
    neckStrap.position.set(0, thoracicLen * 0.92, 0.015 * H)
    thoracicBodice.add(bib, neckStrap)

    const apronSkirt = new THREE.Mesh(
      createSplitSkirtFlapGeo(
        tracker,
        halfTorsoW * 0.76,
        halfTorsoW * 0.92,
        0.23 * H,
        halfTorsoW * depthScale * 0.98,
        1,
      ),
      secMat,
    )
    apronSkirt.position.set(0, lumbarLen * 0.24, 0.014 * H)
    const apronPocket = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.095 * H, 0.068 * H, 0.014 * H)),
      accMat,
    )
    apronPocket.position.set(0, -0.055 * H, halfTorsoW * depthScale * 1.06)
    lumbarBodice.add(apronSkirt, apronPocket)
  } else if (style === 'river_fisher_shirt') {
    shortRolledSleeves = true
    const zChest = halfTorsoW * chestMul * depthScale
    for (let f = 0; f < 4; f++) {
      const frog = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.BoxGeometry(0.028 * H, 0.008 * H, 0.01 * H)),
        secMat,
      )
      frog.position.set(0, thoracicLen * (0.82 - f * 0.2), zChest * 0.98)
      thoracicBodice.add(frog)
    }
  } else if (style === 'skipper_life_vest') {
    shortRolledSleeves = true
    // Sculpted buoyant river-cruise life-vest with black webbing straps, buckles & rescue whistle
    const vestMesh = new THREE.Mesh(
      createAxialGarmentBodiceGeo(
        tracker,
        thoracicLen * 0.94,
        halfTorsoW * 1.08 * chestMul,
        halfTorsoW * 1.14 * chestMul,
        halfTorsoW * 0.98 * chestMul,
        depthScale * 1.12,
        false,
      ),
      secMat,
    )
    thoracicBodice.add(vestMesh)
    const strapMat = makeStudioGouacheMat(tracker, '#252b36', 0.85)
    const zVest = halfTorsoW * 1.14 * chestMul * depthScale * 1.12
    for (const sy of [thoracicLen * 0.28, thoracicLen * 0.58]) {
      const strap = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.CylinderGeometry(
            halfTorsoW * 1.15 * chestMul,
            halfTorsoW * 1.15 * chestMul,
            0.02 * H,
            18,
          ),
        ),
        strapMat,
      )
      strap.scale.set(1.0, 1.0, depthScale * 1.13)
      strap.position.y = sy
      const buckle = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.BoxGeometry(0.032 * H, 0.026 * H, 0.014 * H)),
        strapMat,
      )
      buckle.position.set(0, sy, zVest)
      thoracicBodice.add(strap, buckle)
    }
    const whistle = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.016 * H, 0.028 * H, 0.014 * H)),
      makeStudioGouacheMat(tracker, '#efb83c', 0.78),
    )
    whistle.position.set(halfTorsoW * 0.44, thoracicLen * 0.72, zVest * 0.88)
    thoracicBodice.add(whistle)
  } else if (style === 'plein_air_smock') {
    shortRolledSleeves = true
    const zChest = halfTorsoW * chestMul * depthScale
    // Loose neckerchief + front knot + smock hem + kangaroo pocket dabbed with gouache paint spots
    const neckerchief = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TorusGeometry(0.068 * H, 0.018 * H, 7, 16)),
      secMat,
    )
    neckerchief.rotation.x = Math.PI * 0.52
    neckerchief.position.set(0, thoracicLen * 0.92, 0.012 * H)
    const scarfKnot = new THREE.Mesh(
      createSoftOrganicPuffGeo(tracker, 0.019 * H, 1.15, 0.95, 0.85),
      secMat,
    )
    scarfKnot.position.set(0.018 * H, thoracicLen * 0.83, zChest * 0.88)
    thoracicBodice.add(neckerchief, scarfKnot)

    const smockFlap = new THREE.Mesh(
      createSplitSkirtFlapGeo(
        tracker,
        halfTorsoW * 0.84,
        halfTorsoW * 0.98,
        0.15 * H,
        halfTorsoW * depthScale * 0.98,
        1,
      ),
      primMat,
    )
    smockFlap.position.set(0, lumbarLen * 0.24, 0.01 * H)
    const pocket = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.BoxGeometry(0.11 * H, 0.065 * H, 0.018 * H)),
      primMat,
    )
    pocket.position.set(0, -0.02 * H, halfTorsoW * depthScale * 1.02)
    lumbarBodice.add(smockFlap, pocket)

    // Colorful Kazuo Oga gouache paint dabs on smock pocket + 2 pocket brushes
    const dabCols = ['#2f6ea6', '#d84a38', '#e6b848', '#4f7942']
    for (let d = 0; d < dabCols.length; d++) {
      const dab = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.SphereGeometry(0.0085 * H, 6, 5)),
        makeStudioGouacheMat(tracker, dabCols[d], 0.82),
      )
      dab.scale.set(1.2, 0.9, 0.35)
      dab.position.set(
        (d - 1.5) * 0.022 * H,
        -0.022 * H + (d % 2) * 0.012 * H,
        halfTorsoW * depthScale * 1.02 + 0.01 * H,
      )
      lumbarBodice.add(dab)
    }
  } else if (style === 'school_scarf_uniform') {
    shortRolledSleeves = true
    // Crisp white student shirt + iconic Vietnamese crimson pioneer scarf (`khăn quàng đỏ`)!
    const scarfMat = makeStudioGouacheMat(tracker, '#cf2824', 0.84, { side: THREE.DoubleSide })
    const zChest = halfTorsoW * chestMul * depthScale

    const scarfRing = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.TorusGeometry(0.066 * H, 0.016 * H, 7, 16)),
      scarfMat,
    )
    scarfRing.rotation.x = Math.PI * 0.54
    scarfRing.position.set(0, thoracicLen * 0.93, 0.01 * H)

    const rearTriangle = new THREE.Mesh(
      trackStudioGeo(tracker, new THREE.ConeGeometry(0.095 * H, 0.16 * H, 3)),
      scarfMat,
    )
    rearTriangle.scale.set(1.15, 1.0, 0.25)
    rearTriangle.rotation.x = Math.PI
    rearTriangle.position.set(0, thoracicLen * 0.78, -zChest * 0.92)

    const frontKnot = new THREE.Mesh(
      createSoftOrganicPuffGeo(tracker, 0.021 * H, 1.1, 1.0, 0.85),
      scarfMat,
    )
    frontKnot.position.set(0, thoracicLen * 0.82, zChest * 0.92)
    thoracicBodice.add(scarfRing, rearTriangle, frontKnot)

    for (const s of [-1, 1] as const) {
      const tail = new THREE.Mesh(
        trackStudioGeo(tracker, new THREE.ConeGeometry(0.024 * H, 0.15 * H, 4)),
        scarfMat,
      )
      tail.scale.set(1.0, 1.0, 0.28)
      tail.rotation.set(Math.PI - 0.08, 0, s * 0.14)
      tail.position.set(s * 0.02 * H, thoracicLen * 0.64, zChest * 1.02)
      thoracicBodice.add(tail)
    }
  }

  // --------------------------------------------------------------------------
  // D. Sleeves & Cuffs (`shoulderL/R` -> `elbowL/R`)
  // --------------------------------------------------------------------------
  const upperSleeveLen = shortRolledSleeves ? rig.upperArmLen * 0.76 : rig.upperArmLen * 1.02
  const upperSleeveGeo = createLatheGarmentTubeGeo(
    tracker,
    upperSleeveLen,
    0.048 * H * limbScale,
    0.044 * H * limbScale,
    0.041 * H * limbScale,
    0.95,
    shortRolledSleeves,
  )

  const cuffFlare =
    style === 'dao_do_ceremonial_tunic' || style === 'dao_shaman_ritual_robe' ? 1.32 : 1.12
  const foreSleeveGeo = !shortRolledSleeves
    ? createLatheGarmentTubeGeo(
        tracker,
        rig.forearmLen * 0.86,
        0.041 * H * limbScale,
        0.043 * H * limbScale * cuffFlare,
        0.048 * H * limbScale * cuffFlare,
        0.95,
        true,
      )
    : null

  const rolledCuffGeo = shortRolledSleeves
    ? trackStudioGeo(
        tracker,
        new THREE.TorusGeometry(0.042 * H * limbScale, 0.009 * H * limbScale, 7, 14),
      )
    : null

  for (const s of [-1, 1] as const) {
    const shGroup = new THREE.Group()
    shGroup.name = 'atelier_upperSleeve'
    const upMesh = new THREE.Mesh(upperSleeveGeo, primMat)
    upMesh.castShadow = true
    shGroup.add(upMesh)

    if (shortRolledSleeves && rolledCuffGeo) {
      const roll = new THREE.Mesh(rolledCuffGeo, style === 'skipper_life_vest' ? accMat : primMat)
      roll.rotation.x = Math.PI * 0.5
      roll.position.y = -upperSleeveLen
      shGroup.add(roll)
    }
    if (style === 'hv_grid_coveralls') {
      const armBand = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.CylinderGeometry(
            0.046 * H * limbScale,
            0.046 * H * limbScale,
            0.018 * H,
            12,
          ),
        ),
        accMat,
      )
      armBand.position.y = -rig.upperArmLen * 0.52
      shGroup.add(armBand)
    }
    ;(s < 0 ? rig.shoulderL : rig.shoulderR).add(shGroup)

    if (!shortRolledSleeves && foreSleeveGeo) {
      const elGroup = new THREE.Group()
      elGroup.name = 'atelier_foreSleeve'
      const sleeveMat = cuffMatOverride ?? primMat
      sleeveMat.side = THREE.DoubleSide
      const foreMesh = new THREE.Mesh(foreSleeveGeo, sleeveMat)
      foreMesh.castShadow = true
      elGroup.add(foreMesh)

      // Recessed dark-indigo inner cuff shadow cone bridging outer cuff hem inward to wrist
      // so wide sleeves never appear as hollow sky-backed rings from front camera views
      const innerCuffPts = [
        new THREE.Vector2(0.0475 * H * limbScale * cuffFlare, -rig.forearmLen * 0.855),
        new THREE.Vector2(0.022 * H * limbScale, -rig.forearmLen * 0.68),
      ]
      const innerCuffGeo = trackStudioGeo(tracker, new THREE.LatheGeometry(innerCuffPts, 14))
      innerCuffGeo.scale(1.0, 1.0, 0.95)
      innerCuffGeo.computeVertexNormals()
      const innerCuffLiner = new THREE.Mesh(
        innerCuffGeo,
        makeStudioGouacheMat(tracker, '#141c2c', 0.9, { side: THREE.DoubleSide }),
      )
      elGroup.add(innerCuffLiner)

      // Tày `Áo chàm` woven royal-indigo / celadon open-ended cuff selvedge ring (`ref_01.jpg`)
      if (style === 'tay_cham_indigo_tunic') {
        const selvedge = new THREE.Mesh(
          trackStudioGeo(
            tracker,
            new THREE.CylinderGeometry(
              0.0485 * H * limbScale * cuffFlare,
              0.0505 * H * limbScale * cuffFlare,
              0.022 * H,
              14,
              1,
              true,
            ),
          ),
          makeStudioGouacheMat(tracker, '#4a6f9e', 0.84, { side: THREE.DoubleSide }),
        )
        selvedge.position.y = -rig.forearmLen * 0.81
        elGroup.add(selvedge)
      }
      ;(s < 0 ? rig.elbowL : rig.elbowR).add(elGroup)
    }
  }

  // --------------------------------------------------------------------------
  // E. Trousers & `Xà Cạp` Leg Wraps (`pelvisGroup` -> `hipL/R` -> `kneeL/R`)
  // --------------------------------------------------------------------------
  const pelvisBreech = new THREE.Group()
  pelvisBreech.name = 'atelier_pelvisTrouserCap'
  const breechMesh = new THREE.Mesh(
    trackStudioGeo(tracker, new THREE.SphereGeometry(halfTorsoW * 0.84 * waistMul, 14, 10)),
    trouserMat,
  )
  breechMesh.scale.set(1.02, 0.58, depthScale * 0.98)
  breechMesh.position.y = -0.008 * H
  pelvisBreech.add(breechMesh)
  rig.pelvisGroup.add(pelvisBreech)

  const wideTrouserFlare =
    style === 'tay_cham_indigo_tunic' || style === 'dao_shaman_ritual_robe' ? 1.32 : 1.06
  const hasXaCapLegWraps =
    style === 'dao_do_ceremonial_tunic' || style === 'shan_tea_harvester_tunic'
  const rolledWadingCalf = style === 'river_fisher_shirt'

  const thighTrouserGeo = createLatheGarmentTubeGeo(
    tracker,
    rig.thighLen * 1.02,
    0.062 * H * limbScale,
    0.056 * H * limbScale,
    0.05 * H * limbScale,
    0.96,
    false,
  )

  const calfLen = rolledWadingCalf ? rig.shinLen * 0.62 : rig.shinLen * 0.94
  const calfTrouserGeo = createLatheGarmentTubeGeo(
    tracker,
    calfLen,
    0.05 * H * limbScale,
    0.052 * H * limbScale * wideTrouserFlare,
    0.056 * H * limbScale * (hasXaCapLegWraps ? 0.94 : wideTrouserFlare),
    0.96,
    true,
  )

  const xaCapMat =
    style === 'dao_do_ceremonial_tunic'
      ? makeStudioGouacheMat(tracker, '#f2ead6', 0.83, { map: getRedDaoBrocadeTexture() })
      : makeStudioGouacheMat(tracker, '#2c3d59', 0.86, { map: getTayIndigoWeaveTexture() })

  for (const s of [-1, 1] as const) {
    const hipWrap = new THREE.Group()
    hipWrap.name = 'atelier_thighTrouser'
    const thighMesh = new THREE.Mesh(thighTrouserGeo, trouserMat)
    thighMesh.castShadow = true
    hipWrap.add(thighMesh)
    ;(s < 0 ? rig.hipL : rig.hipR).add(hipWrap)

    const kneeWrap = new THREE.Group()
    kneeWrap.name = 'atelier_calfTrouser'
    const calfMesh = new THREE.Mesh(calfTrouserGeo, trouserMat)
    calfMesh.castShadow = true
    kneeWrap.add(calfMesh)

    if (hasXaCapLegWraps) {
      // Traditional highland `xà cạp` bound cloth shin wraps + crimson cord tie
      const wrapTube = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.CylinderGeometry(
            0.05 * H * limbScale,
            0.044 * H * limbScale,
            rig.shinLen * 0.56,
            14,
          ),
        ),
        xaCapMat,
      )
      wrapTube.position.y = -rig.shinLen * 0.64
      const cordTie = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.TorusGeometry(0.051 * H * limbScale, 0.006 * H, 6, 14),
        ),
        makeStudioGouacheMat(tracker, '#c82c26', 0.84),
      )
      cordTie.rotation.x = Math.PI * 0.5
      cordTie.position.y = -rig.shinLen * 0.38
      kneeWrap.add(wrapTube, cordTie)
    } else if (rolledWadingCalf) {
      const calfRoll = new THREE.Mesh(
        trackStudioGeo(
          tracker,
          new THREE.TorusGeometry(0.052 * H * limbScale, 0.01 * H * limbScale, 7, 14),
        ),
        trouserMat,
      )
      calfRoll.rotation.x = Math.PI * 0.5
      calfRoll.position.y = -calfLen
      kneeWrap.add(calfRoll)
    } else if (style === 'hv_grid_coveralls') {
      const kneePad = new THREE.Mesh(
        createSoftOrganicPuffGeo(tracker, 0.036 * H * limbScale, 1.15, 1.25, 0.55),
        makeStudioGouacheMat(tracker, '#2a333e', 0.84),
      )
      kneePad.position.set(0, -rig.shinLen * 0.14, 0.038 * H * limbScale)
      kneeWrap.add(kneePad)
    }
    ;(s < 0 ? rig.kneeL : rig.kneeR).add(kneeWrap)
  }

  // --------------------------------------------------------------------------
  // F. Split Heel-to-Toe Cultural Footwear (`heelPivotL/R` -> `ballToePivotL/R`)
  // --------------------------------------------------------------------------
  const isEmbroideredSlipper =
    style === 'tay_cham_indigo_tunic' ||
    style === 'dao_do_ceremonial_tunic' ||
    style === 'dao_shaman_ritual_robe'
  const isWorkBoot = style === 'evn_inspector_vest' || style === 'hv_grid_coveralls'

  const shoeUpperMat = makeStudioGouacheMat(tracker, spec.attire.shoeColor, 0.84, {
    map: isEmbroideredSlipper ? getRedDaoBrocadeTexture() : null,
  })
  const soleWeltMat = makeStudioGouacheMat(
    tracker,
    isEmbroideredSlipper ? '#dfd6c2' : '#2f2722',
    0.88,
  )

  const heelShoeGeo = createSplitShoeHeelGeo(
    tracker,
    H,
    rig.ankleHeight,
    rig.footHalfW * 1.04,
    rig.heelOffsetZ,
    rig.ballOffsetZ,
    rig.shoeHeelZ,
    isWorkBoot ? 1.34 : 1.04,
  )
  const foreShoeGeo = createSplitShoeForefootGeo(
    tracker,
    H,
    rig.ankleHeight,
    rig.footHalfW * 1.04,
    rig.ballOffsetZ,
    rig.shoeToeZ,
    isEmbroideredSlipper,
  )

  for (const s of [-1, 1] as const) {
    const heelPivot = s < 0 ? rig.heelPivotL : rig.heelPivotR
    const ballPivot = s < 0 ? rig.ballToePivotL : rig.ballToePivotR

    // Replace any raw placeholder foot meshes so the split cultural shoe is clean & exact at y = 0.000m
    clearDirectMeshPlaceholders(heelPivot)
    clearDirectMeshPlaceholders(ballPivot)
    clearNamedSubgroup(heelPivot, 'atelier_shoeHeel')
    clearNamedSubgroup(ballPivot, 'atelier_shoeFore')

    const heelShoeGroup = new THREE.Group()
    heelShoeGroup.name = 'atelier_shoeHeel'
    const heelMesh = new THREE.Mesh(heelShoeGeo, shoeUpperMat)
    heelMesh.castShadow = true
    heelShoeGroup.add(heelMesh)
    heelPivot.add(heelShoeGroup)

    const foreShoeGroup = new THREE.Group()
    foreShoeGroup.name = 'atelier_shoeFore'
    const foreMesh = new THREE.Mesh(foreShoeGeo, shoeUpperMat)
    foreMesh.castShadow = true
    foreShoeGroup.add(foreMesh)

    // Contrast stitched cloth/leather welt trim above `y = 0.004 * H` (never below y = 0!)
    const welt = new THREE.Mesh(
      trackStudioGeo(
        tracker,
        new THREE.TorusGeometry(rig.footHalfW * 0.86, 0.0045 * H, 5, 14, Math.PI * 1.15),
      ),
      soleWeltMat,
    )
    welt.rotation.set(Math.PI * 0.5, 0, -Math.PI * 0.08)
    welt.scale.set(1.0, 1.28, 0.8)
    welt.position.set(0, 0.0075 * H, (rig.shoeToeZ - rig.ballOffsetZ) * 0.36)
    foreShoeGroup.add(welt)

    ballPivot.add(foreShoeGroup)
  }

  // --------------------------------------------------------------------------
  // G. Hairstyles, Headgear, Glasses, Earrings & Facial Hair (`headPivot`)
  // --------------------------------------------------------------------------
  sculptCharacterHairstyle(rig, spec, tracker)
  sculptCharacterHeadgear(rig, spec, tracker)
  sculptFacialAccessoriesAndBeard(rig, spec, tracker)

  // Guarantee 100% Kazuo Oga matte gouache (`roughness >= 0.74`, `metalness <= 0.08`, `fog = false`)
  enforceStudioCharacterGouache(rig.bodyGroup, sharedUniforms ?? tracker.sharedUniforms)
}
