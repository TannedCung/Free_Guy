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
import { makeStudioRoleGouacheMat } from './StudioRoleMaterials'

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
    _tayIndigoWeaveTex = createProceduralSsrTexture(['#304970', '#3d5a84', '#8aa5c7'], 'weave')
    return _tayIndigoWeaveTex
  }
  const S = 512
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    _tayIndigoWeaveTex = createProceduralSsrTexture(['#304970', '#3d5a84', '#8aa5c7'], 'weave')
    return _tayIndigoWeaveTex
  }

  // Organic vat-dyed chàm indigo wash (lifted luminous Tày indigo so folds & embroidery stay vivid)
  const grad = ctx.createLinearGradient(0, 0, 0, S)
  grad.addColorStop(0.0, '#304970')
  grad.addColorStop(0.52, '#39557d')
  grad.addColorStop(0.88, '#41608a')
  grad.addColorStop(1.0, '#476691')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, S, S)

  // Gouache dry-brush cloudiness & warm aged patina mottling
  for (let i = 0; i < 64; i++) {
    const px = seededUnit(i, 1.7) * S
    const py = seededUnit(i, 4.9) * S
    const pr = 28 + seededUnit(i, 8.3) * 68
    const g2 = ctx.createRadialGradient(px, py, 2, px, py, pr)
    const warm = i % 3 === 0
    g2.addColorStop(0, warm ? 'rgba(198, 214, 236, 0.075)' : 'rgba(22, 36, 62, 0.06)')
    g2.addColorStop(1, 'rgba(48, 73, 112, 0.0)')
    ctx.fillStyle = g2
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2)
  }

  // Hand-spun cotton warp & weft slub threads
  for (let y = 0; y < S; y += 3) {
    const light = y % 6 === 0
    ctx.fillStyle = light ? 'rgba(214, 229, 250, 0.07)' : 'rgba(18, 30, 52, 0.07)'
    ctx.fillRect(0, y, S, 1.5)
    if (y % 15 === 0) {
      const slubX = seededUnit(y, 12.1) * (S - 90)
      const slubW = 36 + seededUnit(y, 19.4) * 64
      ctx.fillStyle = 'rgba(228, 238, 252, 0.11)'
      ctx.fillRect(slubX, y, slubW, 1.5)
    }
  }
  for (let x = 0; x < S; x += 3) {
    ctx.fillStyle = x % 9 === 0 ? 'rgba(208, 225, 248, 0.065)' : 'rgba(20, 32, 54, 0.055)'
    ctx.fillRect(x, 0, 1.5, S)
  }

  // Authentic pale-indigo selvedge border & hand-basted running stitch (`ref_01.jpg` cuff & hem)
  ctx.fillStyle = '#708eb3'
  ctx.fillRect(0, S - 38, S, 5)
  ctx.fillStyle = '#92aecf'
  ctx.fillRect(0, S - 24, S, 7)
  ctx.fillStyle = '#263b5c'
  ctx.fillRect(0, S - 15, S, 3)

  ctx.fillStyle = '#cadcf0'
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

/**
 * Welds normals across coincident UV-seam and pole vertices (`LatheGeometry`, `SphereGeometry`,
 * `TorusGeometry`, `TubeGeometry`, `CylinderGeometry`) using a 3x3x3 neighbor-searched spatial hash
 * so `phi = 0 / 2π` seams and rounded dome poles never produce vertical lighting creases, while
 * keeping separate vertex indices intact so texture UVs never wrap backwards.
 */
export function weldCoincidentSeamNormals<T extends THREE.BufferGeometry>(
  geo: T,
  eps = 1.2e-4,
): T {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined
  if (!pos || pos.count === 0) return geo
  if (!geo.attributes.normal) {
    geo.computeVertexNormals()
  }
  const norm = geo.attributes.normal as THREE.BufferAttribute
  const n = pos.count

  let tableSize = 64
  while (tableSize < n * 2) tableSize <<= 1
  const mask = tableSize - 1
  const head = new Int32Array(tableSize).fill(-1)
  const next = new Int32Array(n).fill(-1)
  const clusterX = new Float32Array(n)
  const clusterY = new Float32Array(n)
  const clusterZ = new Float32Array(n)
  const sumNX = new Float32Array(n)
  const sumNY = new Float32Array(n)
  const sumNZ = new Float32Array(n)
  const vertCluster = new Int32Array(n)
  let clusterCount = 0

  const cellSize = eps * 2.2
  const invCell = 1.0 / cellSize
  const epsSq = eps * eps

  for (let i = 0; i < n; i++) {
    const rawX = pos.getX(i)
    const rawY = pos.getY(i)
    const rawZ = pos.getZ(i)
    const x = Math.abs(rawX) < 1e-7 ? 0 : rawX
    const y = Math.abs(rawY) < 1e-7 ? 0 : rawY
    const z = Math.abs(rawZ) < 1e-7 ? 0 : rawZ
    if (x !== rawX || y !== rawY || z !== rawZ) {
      pos.setXYZ(i, x, y, z)
    }

    const sx = x * invCell
    const sy = y * invCell
    const sz = z * invCell
    const cx = Math.floor(sx)
    const cy = Math.floor(sy)
    const cz = Math.floor(sz)
    const stepX = sx - cx < 0.5 ? -1 : 1
    const stepY = sy - cy < 0.5 ? -1 : 1
    const stepZ = sz - cz < 0.5 ? -1 : 1

    let matched = -1
    let matchedDistSq = Infinity
    outer: for (let ox = 0; ox <= 1; ox++) {
      const gx = cx + ox * stepX
      const hx = Math.imul(gx, 73856093)
      for (let oy = 0; oy <= 1; oy++) {
        const gy = cy + oy * stepY
        const hxy = hx ^ Math.imul(gy, 19349663)
        for (let oz = 0; oz <= 1; oz++) {
          const gz = cz + oz * stepZ
          const slot = (hxy ^ Math.imul(gz, 83492791)) & mask
          for (let cid = head[slot]; cid !== -1; cid = next[cid]) {
            const ddx = x - clusterX[cid]
            const ddy = y - clusterY[cid]
            const ddz = z - clusterZ[cid]
            const dSq = ddx * ddx + ddy * ddy + ddz * ddz
            if (dSq <= epsSq) {
              matched = cid
              matchedDistSq = dSq
              break outer
            }
          }
        }
      }
    }

    if (matched < 0) {
      matched = clusterCount++
      clusterX[matched] = x
      clusterY[matched] = y
      clusterZ[matched] = z
      const slot =
        (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask
      next[matched] = head[slot]
      head[slot] = matched
    } else if (matchedDistSq <= 1e-10) {
      pos.setXYZ(i, clusterX[matched], clusterY[matched], clusterZ[matched])
    }

    vertCluster[i] = matched
    sumNX[matched] += norm.getX(i)
    sumNY[matched] += norm.getY(i)
    sumNZ[matched] += norm.getZ(i)
  }

  for (let c = 0; c < clusterCount; c++) {
    const len = Math.hypot(sumNX[c], sumNY[c], sumNZ[c])
    if (len > 1e-6) {
      sumNX[c] /= len
      sumNY[c] /= len
      sumNZ[c] /= len
    } else {
      const rLen = Math.hypot(clusterX[c], clusterY[c], clusterZ[c])
      if (rLen > 1e-6) {
        sumNX[c] = clusterX[c] / rLen
        sumNY[c] = clusterY[c] / rLen
        sumNZ[c] = clusterZ[c] / rLen
      } else {
        sumNX[c] = 0
        sumNY[c] = 1
        sumNZ[c] = 0
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const cid = vertCluster[i]
    norm.setXYZ(i, sumNX[cid], sumNY[cid], sumNZ[cid])
  }
  pos.needsUpdate = true
  norm.needsUpdate = true
  return geo
}

function trackSmoothAtelierGeo<T extends THREE.BufferGeometry>(
  tracker: StudioResourceTracker,
  geo: T,
): T {
  weldCoincidentSeamNormals(geo)
  return trackStudioGeo(tracker, geo)
}

function darkenAtelierHex(hex: string, lightnessDelta = -0.26, satDelta = -0.04): THREE.Color {
  const c = new THREE.Color(hex)
  const hsl = { h: 0, s: 0, l: 0 }
  c.getHSL(hsl)
  c.setHSL(
    hsl.h,
    Math.max(0.03, Math.min(0.85, hsl.s + satDelta)),
    Math.max(0.06, Math.min(0.88, hsl.l + lightnessDelta)),
  )
  return c
}

/**
 * Applies Studio Ghibli soft volume normal transfer toward a shared centroid `(cx, cy, cz)` in the
 * geometry's local space (`~0.55` blend), preceded by seam normal welding so adjacent hair locks,
 * bangs, buns, and wool pom-poms shade as unified plush gouache forms.
 */
function applyCentroidNormalTransfer(
  geo: THREE.BufferGeometry,
  cx: number,
  cy: number,
  cz: number,
  blend = 0.56,
): void {
  geo.computeVertexNormals()
  weldCoincidentSeamNormals(geo)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const norm = geo.attributes.normal as THREE.BufferAttribute
  const keep = 1.0 - blend
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - cx
    const dy = pos.getY(i) - cy
    const dz = pos.getZ(i) - cz
    const len = Math.hypot(dx, dy, dz) || 1
    const nx = norm.getX(i) * keep + (dx / len) * blend
    const ny = norm.getY(i) * keep + (dy / len) * blend
    const nz = norm.getZ(i) * keep + (dz / len) * blend
    const nLen = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen)
  }
  norm.needsUpdate = true
}

function createSoftOrganicPuffGeo(
  tracker: StudioResourceTracker,
  radius: number,
  sx: number,
  sy: number,
  sz: number,
  segsW = 10,
  segsH = 8,
  centroidOffsetX = 0,
  centroidOffsetY = -radius * 0.14,
  centroidOffsetZ = 0,
  normalBlend = 0.56,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, Math.min(12, segsW), Math.min(8, segsH))
  geo.scale(sx, sy, sz)
  applyCentroidNormalTransfer(
    geo,
    centroidOffsetX,
    centroidOffsetY,
    centroidOffsetZ,
    normalBlend,
  )
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Plush spherical Red Dao crimson wool pom-pom (`chùm bông đỏ`) with low-poly smooth normals,
 * subtle brushed yarn fullness, welded seams, and soft radial plush normal transfer.
 */
function createPlushWoolPomGeo(
  tracker: StudioResourceTracker,
  radius: number,
  segsW = 10,
  segsH = 8,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, Math.min(10, segsW), Math.min(8, segsH))
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const r = Math.hypot(x, y, z) || 1
    const theta = Math.atan2(x, z)
    const phi = Math.acos(Math.max(-1, Math.min(1, y / r)))
    // Gentle C∞ wool yarn loft modulation (no sharp spikes, pure plushness)
    const loft = 1.0 + 0.042 * Math.sin(theta * 5.0) * Math.sin(phi * 4.0)
    pos.setXYZ(i, x * loft * 1.06, y * loft * 0.98, z * loft * 1.06)
  }
  applyCentroidNormalTransfer(geo, 0, -radius * 0.08, -radius * 0.12, 0.64)
  return trackSmoothAtelierGeo(tracker, geo)
}

function createCranialHairShellGeo(
  tracker: StudioResourceTracker,
  radius: number,
  sx: number,
  sy: number,
  sz: number,
  centroidOffsetX = 0,
  centroidOffsetY = -radius * 0.12,
  centroidOffsetZ = radius * 0.06,
  normalBlend = 0.56,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 16, 12)
  const pos = geo.attributes.position as THREE.BufferAttribute

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) * sx
    let py = pos.getY(i) * sy
    let pz = pos.getZ(i) * sz

    // Carve an open Studio Ghibli facial arch on the front lower hemisphere so crown hair
    // and folded headscarves never mask the forehead, eyebrows, eyes, or nose.
    const nx = px / (radius * sx)
    const ny = py / (radius * sy)
    if (pz > radius * 0.14 && ny < 0.36 && Math.abs(nx) < 0.74) {
      const archLat = Math.cos((Math.abs(nx) / 0.74) * Math.PI * 0.5)
      const archVert = Math.min(1, (0.36 - ny) / 0.26)
      const pullBack = archLat * archVert
      pz = pz * (1 - 0.7 * pullBack) - radius * 0.2 * pullBack
      py += radius * 0.17 * pullBack
    }
    pos.setXYZ(i, px, py, pz)
  }

  applyCentroidNormalTransfer(
    geo,
    centroidOffsetX,
    centroidOffsetY,
    centroidOffsetZ,
    normalBlend,
  )
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Evaluates a monotone cubic Hermite C1/C2-smooth axial profile `(r, y)` so `THREE.LatheGeometry`
 * never exhibits abrupt linear cone kinks, overshoot pinches, or inverted normals.
 */
function sampleMonotoneSmoothLatheProfile(
  controlPts: readonly [number, number][],
  subdivisionsPerSpan = 4,
): THREE.Vector2[] {
  const n = controlPts.length
  if (n < 2) {
    return controlPts.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y))
  }

  const rs = controlPts.map((p) => Math.max(0, p[0]))
  const ys = controlPts.map((p) => p[1])
  const dr: number[] = new Array(n - 1)
  const dy: number[] = new Array(n - 1)
  const slopes: number[] = new Array(n - 1)

  for (let i = 0; i < n - 1; i++) {
    dy[i] = Math.max(1e-6, ys[i + 1] - ys[i])
    dr[i] = rs[i + 1] - rs[i]
    slopes[i] = dr[i] / dy[i]
  }

  const tangents: number[] = new Array(n)
  tangents[0] = slopes[0]
  tangents[n - 1] = slopes[n - 2]
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0
    } else {
      tangents[i] = (slopes[i - 1] + slopes[i]) * 0.5
    }
  }
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slopes[i]) < 1e-8) {
      tangents[i] = 0
      tangents[i + 1] = 0
    } else {
      const a = tangents[i] / slopes[i]
      const b = tangents[i + 1] / slopes[i]
      const h = Math.hypot(a, b)
      if (h > 3.0) {
        const tau = 3.0 / h
        tangents[i] = tau * a * slopes[i]
        tangents[i + 1] = tau * b * slopes[i]
      }
    }
  }

  const out: THREE.Vector2[] = []
  const subs = Math.max(1, subdivisionsPerSpan)
  for (let i = 0; i < n - 1; i++) {
    const y0 = ys[i]
    const y1 = ys[i + 1]
    const h = y1 - y0
    if (h <= 1e-6) {
      if (out.length === 0) out.push(new THREE.Vector2(rs[i], y0))
      continue
    }
    const r0 = rs[i]
    const r1 = rs[i + 1]
    const m0 = tangents[i] * h
    const m1 = tangents[i + 1] * h
    const steps = i === n - 2 ? subs : subs
    for (let s = 0; s < steps; s++) {
      const t = s / subs
      const t2 = t * t
      const t3 = t2 * t
      const h00 = 2 * t3 - 3 * t2 + 1
      const h10 = t3 - 2 * t2 + t
      const h01 = -2 * t3 + 3 * t2
      const h11 = t3 - t2
      const r = Math.max(0, h00 * r0 + h10 * m0 + h01 * r1 + h11 * m1)
      const y = y0 + t * h
      out.push(new THREE.Vector2(r, y))
    }
  }
  out.push(new THREE.Vector2(rs[n - 1], ys[n - 1]))
  return out
}

function createSmoothC2LatheGeo(
  tracker: StudioResourceTracker,
  controlPts: readonly [number, number][],
  radialSegs = 12,
  subdivisionsPerSpan = 3,
  scaleZ = 1.0,
): THREE.BufferGeometry {
  const pts = sampleMonotoneSmoothLatheProfile(controlPts, Math.min(3, subdivisionsPerSpan))
  const geo = new THREE.LatheGeometry(pts, Math.max(10, Math.min(14, radialSegs)))
  if (scaleZ !== 1.0) {
    geo.scale(1.0, 1.0, scaleZ)
  }
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Closed-tip organic `TubeGeometry` builder that tapers both ends into smooth hemispherical
 * capsules (`taperStart`, `taperEnd`) and welds the `phi = 0 / 2π` seam so curved fabric folds,
 * turban wings, headbands, straps, mustaches, and brow bars never leave open pipe holes.
 */
function createSmoothTaperedTubeGeo(
  tracker: StudioResourceTracker,
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs: number,
  radius: number,
  radialSegs = 8,
  opts?: {
    taperStart?: number
    taperEnd?: number
    minTipScale?: number
    scaleX?: number
    scaleY?: number
    scaleZ?: number
  },
): THREE.BufferGeometry {
  const tSegs = Math.max(6, Math.min(14, tubularSegs))
  const rSegs = Math.max(6, Math.min(10, radialSegs))
  const geo = new THREE.TubeGeometry(curve, tSegs, radius, rSegs, false)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const taperStart = opts?.taperStart ?? 0.16
  const taperEnd = opts?.taperEnd ?? 0.16
  const minTip = opts?.minTipScale ?? 0.0
  const sx = opts?.scaleX ?? 1.0
  const sy = opts?.scaleY ?? 1.0
  const sz = opts?.scaleZ ?? 1.0
  const ringStride = rSegs + 1
  const center = new THREE.Vector3()

  for (let ring = 0; ring <= tSegs; ring++) {
    const u = ring / tSegs
    curve.getPointAt(u, center)
    const envS =
      taperStart > 0 && u < taperStart
        ? minTip + (1.0 - minTip) * Math.sin((u / taperStart) * Math.PI * 0.5)
        : 1.0
    const envE =
      taperEnd > 0 && u > 1.0 - taperEnd
        ? minTip + (1.0 - minTip) * Math.sin(((1.0 - u) / taperEnd) * Math.PI * 0.5)
        : 1.0
    const env = envS * envE
    const baseIdx = ring * ringStride
    for (let j = 0; j <= rSegs; j++) {
      const idx = baseIdx + j
      const vx = center.x + (pos.getX(idx) - center.x) * env * sx
      const vy = center.y + (pos.getY(idx) - center.y) * env * sy
      const vz = center.z + (pos.getZ(idx) - center.z) * env * sz
      pos.setXYZ(idx, vx, vy, vz)
    }
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Watertight C∞ rounded cushion / contoured patch / embossed silver medallion / pouch geometry
 * mapped smoothly onto an elliptical torso or hip cylinder (`ZERO BoxGeometry`!).
 */
function createCurvedTorsoPatchGeo(
  tracker: StudioResourceTracker,
  opts: {
    width: number
    height: number
    thickness: number
    torsoRadiusX: number
    torsoRadiusZ: number
    centerTheta?: number
    pitchSlopeZPerY?: number
    slopeXPerY?: number
    squareness?: number
    bevelSharpness?: number
    uSegs?: number
    vSegs?: number
  },
): THREE.BufferGeometry {
  const uSegs = opts.uSegs ?? 24
  const vSegs = opts.vSegs ?? 18
  const geo = new THREE.SphereGeometry(1.0, uSegs, vSegs)
  const pos = geo.attributes.position as THREE.BufferAttribute

  const halfW = opts.width * 0.5
  const halfH = opts.height * 0.5
  const halfT = opts.thickness * 0.5
  const rx0 = Math.max(0.02, opts.torsoRadiusX)
  const rz0 = Math.max(0.02, opts.torsoRadiusZ)
  const avgR = (rx0 + rz0) * 0.5
  const centerTheta = opts.centerTheta ?? 0.0
  const slopeZ = opts.pitchSlopeZPerY ?? 0.0
  const slopeX = opts.slopeXPerY ?? 0.0
  const sq = Math.max(0.0, Math.min(0.52, opts.squareness ?? 0.48))
  const bev = Math.max(1.2, opts.bevelSharpness ?? 2.4)
  const bevNorm = Math.tanh(bev)

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    const r2 = ux * ux + uy * uy
    const sin2 = r2 > 1e-8 ? (uy * uy) / r2 : 0
    const cos2 = r2 > 1e-8 ? (ux * ux) / r2 : 0

    // Monotonic C∞ rounded-rectangle cushion mapping
    const lx = ux * (1.0 + sq * sin2) * halfW
    const ly = uy * (1.0 + sq * cos2) * halfH
    const lz = (Math.tanh(uz * bev) / bevNorm) * halfT

    const theta = centerTheta + lx / avgR
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    const curRx = Math.max(0.01, rx0 + ly * slopeX)
    const curRz = Math.max(0.01, rz0 + ly * slopeZ)

    const surfX = curRx * sinT
    const surfZ = curRz * cosT

    // Outward normal to ellipse `(curRx * sinT, curRz * cosT)`
    const nxRaw = sinT / curRx
    const nzRaw = cosT / curRz
    const nLen = Math.hypot(nxRaw, nzRaw) || 1
    const nx = nxRaw / nLen
    const nz = nzRaw / nLen

    const outOffset = lz + halfT * 0.52
    pos.setXYZ(i, surfX + nx * outOffset, ly, surfZ + nz * outOffset)
  }

  pos.needsUpdate = true
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Standalone rounded 3D capsule / beveled cushion (for helmet clips, contoured knee pads,
 * order pads, and sleek rounded accessories without `BoxGeometry`).
 */
function createRoundedCushionGeo(
  tracker: StudioResourceTracker,
  width: number,
  height: number,
  depth: number,
  squareness = 0.46,
  bevelSharpness = 2.2,
  uSegs = 22,
  vSegs = 16,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, uSegs, vSegs)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const halfW = width * 0.5
  const halfH = height * 0.5
  const halfD = depth * 0.5
  const sq = Math.max(0, Math.min(0.52, squareness))
  const bevNorm = Math.tanh(bevelSharpness)

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    const r2 = ux * ux + uy * uy
    const sin2 = r2 > 1e-8 ? (uy * uy) / r2 : 0
    const cos2 = r2 > 1e-8 ? (ux * ux) / r2 : 0
    const px = ux * (1.0 + sq * sin2) * halfW
    const py = uy * (1.0 + sq * cos2) * halfH
    const pz = (Math.tanh(uz * bevelSharpness) / bevNorm) * halfD
    pos.setXYZ(i, px, py, pz)
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Seamless high-segment (`32` radial segs) sleeve & trouser tube builder with smooth hemispherical
 * joint domes centered directly on the proximal/distal hinge pivots so shoulder, elbow, hip, and
 * knee bends never exhibit flat step ridges, gaps, or inward V-pinch sausage creases.
 */
function createLatheGarmentTubeGeo(
  tracker: StudioResourceTracker,
  segLen: number,
  topR: number,
  midR: number,
  botR: number,
  scaleZ = 0.95,
  openBottom = false,
  radialSegs = 12,
  rolledHemFlare = false,
): THREE.BufferGeometry {
  // Ordered strictly bottom-to-top (ascending Y) so THREE.LatheGeometry winds outward normals!
  const pts: THREE.Vector2[] = []

  if (!openBottom) {
    // Smooth hemispherical distal joint dome centered at `(0, -segLen, 0)`
    const domeSteps = 4
    const domeH = botR * 0.86
    for (let d = 0; d < domeSteps; d++) {
      const t = (d / domeSteps) * Math.PI * 0.5 // 0 (bottom pole) -> pi/2 (equator at -segLen)
      const r = d === 0 ? 0 : botR * Math.sin(t)
      const y = -segLen - domeH * Math.cos(t)
      pts.push(new THREE.Vector2(r, y))
    }
  } else if (rolledHemFlare) {
    // Plush integrated rolled sleeve/trouser cuff lip curling smoothly inward at `-segLen`
    pts.push(new THREE.Vector2(botR * 0.86, -segLen - botR * 0.06))
    pts.push(new THREE.Vector2(botR * 1.07, -segLen - botR * 0.02))
    pts.push(new THREE.Vector2(botR * 1.1, -segLen + segLen * 0.055))
    pts.push(new THREE.Vector2(botR * 1.03, -segLen + segLen * 0.12))
  }

  // Smooth C2 shaft samples from `-segLen` up to `0.0`
  const shaftStartFrac = openBottom && rolledHemFlare ? 0.16 : 0.0
  const shaftCtrl: [number, number][] = [
    [botR, -segLen * (1.0 - shaftStartFrac)],
    [botR + (midR - botR) * 0.36, -segLen * 0.78],
    [midR, -segLen * 0.48],
    [midR + (topR - midR) * 0.64, -segLen * 0.2],
    [topR, 0.0],
  ]
  const shaftPts = sampleMonotoneSmoothLatheProfile(shaftCtrl, 2)
  for (let i = 0; i < shaftPts.length; i++) {
    if (pts.length === 0 || shaftPts[i].y > pts[pts.length - 1].y + 1e-5) {
      pts.push(shaftPts[i])
    }
  }

  // Smooth hemispherical proximal joint dome centered at `(0, 0, 0)` (zero flat lid or V-pinch!)
  const topDomeSteps = 4
  const topDomeH = topR * 0.88
  for (let d = 1; d <= topDomeSteps; d++) {
    const t = (d / topDomeSteps) * Math.PI * 0.5 // 0 (equator at 0) -> pi/2 (top pole)
    const r = d === topDomeSteps ? 0 : topR * Math.cos(t)
    const y = topDomeH * Math.sin(t)
    pts.push(new THREE.Vector2(r, y))
  }

  const geo = new THREE.LatheGeometry(pts, Math.max(10, Math.min(14, radialSegs)))
  geo.scale(1.0, 1.0, scaleZ)
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Recessed dark/skin-matched inner cuff liner bridging smoothly from an open/rolled sleeve or
 * trouser cuff rim inward and upward into the bare limb shaft so background sky NEVER shows through!
 */
function createRecessedInnerCuffLinerGeo(
  tracker: StudioResourceTracker,
  outerR: number,
  outerY: number,
  innerR: number,
  innerY: number,
  scaleZ = 0.95,
  radialSegs = 12,
): THREE.BufferGeometry {
  // Ensure strictly ascending Y (`outerY < innerY`)
  const y0 = Math.min(outerY, innerY - 0.004)
  const y1 = Math.max(innerY, y0 + 0.004)
  const ym = y0 + (y1 - y0) * 0.45
  const rm = outerR * 0.48 + innerR * 0.52
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(outerR * 0.985, y0),
    new THREE.Vector2(rm, ym),
    new THREE.Vector2(innerR, y1),
    new THREE.Vector2(0, y1 + 0.002),
  ]
  const geo = new THREE.LatheGeometry(pts, Math.max(10, Math.min(12, radialSegs)))
  geo.scale(1.0, 1.0, scaleZ)
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Anatomical bare distal upper-arm or lower-calf skin bridge tucked inside short/rolled sleeves
 * and wading trousers, ending in a smooth joint hemisphere at `-boneLen` that meets `bareForearm`
 * or `ankleSkin` with zero gap across all joint flex angles.
 */
function createBareLimbSegmentBridgeGeo(
  tracker: StudioResourceTracker,
  startY: number,
  endY: number,
  startR: number,
  midR: number,
  endR: number,
  scaleZ = 0.91,
  radialSegs = 12,
): THREE.BufferGeometry {
  // `endY < startY` (e.g. `startY = -0.50 * len`, `endY = -1.00 * len`)
  const pts: THREE.Vector2[] = []
  const domeSteps = 4
  const domeH = endR * 0.86
  for (let d = 0; d < domeSteps; d++) {
    const t = (d / domeSteps) * Math.PI * 0.5
    pts.push(new THREE.Vector2(d === 0 ? 0 : endR * Math.sin(t), endY - domeH * Math.cos(t)))
  }
  const shaftPts = sampleMonotoneSmoothLatheProfile(
    [
      [endR, endY],
      [midR, (startY + endY) * 0.5],
      [startR, startY],
      [startR * 0.65, startY + startR * 0.35],
      [0, startY + startR * 0.55],
    ],
    2,
  )
  for (let i = 0; i < shaftPts.length; i++) {
    if (pts.length === 0 || shaftPts[i].y > pts[pts.length - 1].y + 1e-5) {
      pts.push(shaftPts[i])
    }
  }
  const geo = new THREE.LatheGeometry(pts, Math.max(10, Math.min(12, radialSegs)))
  geo.scale(1.0, 1.0, scaleZ)
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
}

function createAxialGarmentBodiceGeo(
  tracker: StudioResourceTracker,
  segH: number,
  rBot: number,
  rMid: number,
  rTop: number,
  depthScale: number,
  capTop = false,
  radialSegs = 14,
): THREE.BufferGeometry {
  const ctrl: [number, number][] = [
    [rBot * 0.93, -segH * 0.06],
    [rBot, 0.0],
    [rBot * 0.45 + rMid * 0.55, segH * 0.26],
    [rMid, segH * 0.54],
    [rMid * 0.42 + rTop * 0.58, segH * 0.78],
    [rTop, segH * 0.93],
    [rTop * 0.66, segH * 1.02],
  ]
  if (capTop) {
    ctrl.push([rTop * 0.32, segH * 1.05])
    ctrl.push([0, segH * 1.065])
  }
  return createSmoothC2LatheGeo(tracker, ctrl, Math.min(14, radialSegs), 2, depthScale)
}

/**
 * Conformal C2 lathe band hugging a torso bodice shell (`vest` hi-vis stripes, coveralls chest
 * band, waist sash) with softly rounded top/bottom edges.
 */
function createConformalBodiceBandGeo(
  tracker: StudioResourceTracker,
  centerY: number,
  bandHeight: number,
  rBottom: number,
  rTop: number,
  depthScale: number,
  radialSegs = 14,
): THREE.BufferGeometry {
  const h2 = bandHeight * 0.5
  const rMid = (rBottom + rTop) * 0.5 + bandHeight * 0.06
  const ctrl: [number, number][] = [
    [rBottom * 0.975, centerY - h2],
    [rBottom * 1.004, centerY - h2 * 0.62],
    [rMid * 1.008, centerY],
    [rTop * 1.004, centerY + h2 * 0.62],
    [rTop * 0.975, centerY + h2],
  ]
  return createSmoothC2LatheGeo(tracker, ctrl, radialSegs, 2, depthScale)
}

/**
 * Smooth rounded wraparound horizontal buoyancy chambers for `skipper_life_vest` (Panel 6),
 * hugging the ribcage organically with 3 plush C2 quilted lobes and recessed strap channels.
 */
function createSkipperBuoyancyVestGeo(
  tracker: StudioResourceTracker,
  segH: number,
  halfTorsoW: number,
  chestMul: number,
  depthScale: number,
): THREE.BufferGeometry {
  const radialSegs = 38
  const axialSteps = 30
  const pts: THREE.Vector2[] = []
  const baseR = halfTorsoW * chestMul

  pts.push(new THREE.Vector2(baseR * 0.94, -segH * 0.03))
  for (let s = 0; s <= axialSteps; s++) {
    const t = s / axialSteps // 0 (waist) -> 1 (upper chest)
    const y = t * segH
    const silhouette =
      t < 0.55
        ? 1.04 + 0.08 * Math.sin((t / 0.55) * Math.PI * 0.5)
        : 1.12 - 0.18 * Math.pow((t - 0.55) / 0.45, 1.45)

    // 3 plush horizontal wraparound buoyancy pillows separated by 2 soft strap channels at t=0.31 & t=0.63
    const ch1 = Math.exp(-Math.pow((t - 0.31) / 0.055, 2))
    const ch2 = Math.exp(-Math.pow((t - 0.63) / 0.055, 2))
    const endTaper = Math.sin(Math.min(1, t / 0.09) * Math.PI * 0.5) *
      Math.sin(Math.min(1, (1 - t) / 0.11) * Math.PI * 0.5)
    const chamberQuilt = 0.038 * endTaper * (1.0 - 0.82 * Math.max(ch1, ch2))

    pts.push(new THREE.Vector2(baseR * (silhouette + chamberQuilt), y))
  }
  pts.push(new THREE.Vector2(baseR * 0.86, segH * 1.02))

  const geo = new THREE.LatheGeometry(pts, radialSegs)
  geo.scale(1.0, 1.0, depthScale * 1.08)

  // Subtle front center zipper part groove along +Z (`theta ~ 0`) for tailored PFD realism
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    if (z > 0) {
      const ang = Math.atan2(Math.abs(x), z)
      if (ang < 0.14) {
        const groove = Math.cos((ang / 0.14) * Math.PI * 0.5)
        pos.setXYZ(i, x, y, z - 0.008 * halfTorsoW * groove)
      }
    }
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Torso-conforming doubly-curved cylindrical-shell linen chest bib for `barista_linen_apron`
 * (Panel 4) with plush rounded cloth edge bevels (`ZERO` flat rigid `BoxGeometry`!).
 */
function createCurvedApronBibShellGeo(
  tracker: StudioResourceTracker,
  yBot: number,
  yTop: number,
  rBot: number,
  rMid: number,
  rTop: number,
  depthScale: number,
  botHalfTheta: number,
  topHalfTheta: number,
  thickness: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 14, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const halfT = thickness * 0.5
  const bevNorm = Math.tanh(2.5)

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    const r2 = ux * ux + uy * uy
    const sin2 = r2 > 1e-8 ? (uy * uy) / r2 : 0
    const cos2 = r2 > 1e-8 ? (ux * ux) / r2 : 0

    // Rounded-corner cloth trapezoid in normalized `[-1, +1]` coordinates
    const qx = ux * (1.0 + 0.48 * sin2)
    const qy = uy * (1.0 + 0.48 * cos2)
    const v = Math.max(0, Math.min(1, (qy + 1.0) * 0.5)) // 0 (waist) -> 1 (upper chest)
    const lz = (Math.tanh(uz * 2.5) / bevNorm) * halfT

    const halfTheta = botHalfTheta + (topHalfTheta - botHalfTheta) * Math.pow(v, 0.88)
    const theta = qx * halfTheta
    const py = yBot + v * (yTop - yBot)

    // Match underlying thoracic bodice profile curve smoothly
    const rProfile =
      v < 0.54
        ? rBot + (rMid - rBot) * Math.sin((v / 0.54) * Math.PI * 0.5)
        : rMid + (rTop - rMid) * (1.0 - Math.cos(((v - 0.54) / 0.46) * Math.PI * 0.5))

    const rx = rProfile * 1.008
    const rz = rProfile * depthScale * 1.012
    const sinT = Math.sin(theta)
    const cosT = Math.cos(theta)
    const nxRaw = sinT / rx
    const nzRaw = cosT / rz
    const nLen = Math.hypot(nxRaw, nzRaw) || 1

    const off = lz + halfT * 0.65
    pos.setXYZ(
      i,
      rx * sinT + (nxRaw / nLen) * off,
      py,
      rz * cosT + (nzRaw / nLen) * off,
    )
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
}

/**
 * Conformal rounded cloth patch pocket laminated directly onto `createSplitSkirtFlapGeo`'s
 * exact curved/pleated front apron or smock surface (`ZERO BoxGeometry`!).
 */
function createConformalSkirtPocketGeo(
  tracker: StudioResourceTracker,
  topHalfW: number,
  botHalfW: number,
  panelLen: number,
  curveDepthZ: number,
  uHalfSpan: number,
  vStart: number,
  vEnd: number,
  thickness: number,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 14, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const halfT = thickness * 0.5
  const bevNorm = Math.tanh(2.4)

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    const r2 = ux * ux + uy * uy
    const sin2 = r2 > 1e-8 ? (uy * uy) / r2 : 0
    const cos2 = r2 > 1e-8 ? (ux * ux) / r2 : 0

    const qx = ux * (1.0 + 0.46 * sin2)
    const qy = uy * (1.0 + 0.46 * cos2)
    const u = qx * uHalfSpan
    const tV = Math.max(0, Math.min(1, (1.0 - qy) * 0.5)) // 0 (pocket top) -> 1 (pocket bottom)
    const v = vStart + tV * (vEnd - vStart)

    // Extra rounded lower pocket corners like hand-stitched linen/canvas workwear
    const botCornerRound = tV > 0.65 ? Math.pow((tV - 0.65) / 0.35, 2) * Math.pow(Math.abs(qx), 2.2) * 0.08 : 0
    const uEff = u * (1.0 - botCornerRound)

    const halfW = topHalfW + (botHalfW - topHalfW) * Math.pow(v, 0.84)
    const px = uEff * halfW
    const py = -v * panelLen
    const archZ = Math.cos(uEff * Math.PI * 0.45) * curveDepthZ * (1.0 + v * 0.2)
    const pleatZ = Math.sin(uEff * Math.PI * 3.0) * 0.0065 * v
    const lz = (Math.tanh(uz * 2.4) / bevNorm) * halfT

    pos.setXYZ(i, px, py, archZ + pleatZ + halfT * 0.65 + lz)
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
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
  wrapFactor = 0.45,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 26, 16)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2.0 // -1 .. +1
    const v = 0.5 - pos.getY(i) // 0 (waist) .. 1 (hem)
    const halfW = topHalfW + (botHalfW - topHalfW) * Math.pow(v, 0.84)
    const cornerRound =
      v > 0.78 ? Math.pow((v - 0.78) / 0.22, 2) * Math.pow(Math.abs(u), 2.6) * panelLen * 0.12 : 0
    const theta = u * Math.PI * wrapFactor
    const px = wrapFactor > 0.5 ? Math.sin(theta) * halfW : u * halfW
    const py = -v * panelLen + cornerRound
    const archZ = Math.cos(theta) * curveDepthZ * (1.0 + v * 0.2)
    const pleatZ = Math.sin(u * Math.PI * 3.0) * 0.006 * v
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
  return trackSmoothAtelierGeo(tracker, geo)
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
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 26, 4)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const uv = geo.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2.0 // -1 .. +1
    const tV = 0.5 - pos.getY(i) // 0 .. 1 across trim band
    const v = vStart + tV * (vEnd - vStart)
    const halfW = topHalfW + (botHalfW - topHalfW) * Math.pow(v, 0.84) * 0.97
    const cornerRound =
      v > 0.78 ? Math.pow((v - 0.78) / 0.22, 2) * Math.pow(Math.abs(u), 2.6) * panelLen * 0.12 : 0
    const px = u * halfW
    const py = -v * panelLen + cornerRound
    const archZ = Math.cos(u * Math.PI * 0.45) * curveDepthZ * (1.0 + v * 0.2)
    const pleatZ = Math.sin(u * Math.PI * 3.0) * 0.006 * v
    pos.setXYZ(i, px, py, archZ + pleatZ + outOffsetZ)
    // Sample the crisp striped Red Dao brocade band along the lower register of `getRedDaoBrocadeTexture`
    uv.setXY(i, (u + 1.0) * 0.5, 0.32 - tV * 0.28)
  }
  uv.needsUpdate = true
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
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
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 16, 12)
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
  return trackSmoothAtelierGeo(tracker, geo)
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
  const zMax = ballOffsetZ - heelOffsetZ + 0.011 * H
  const midZ = (zMin + zMax) * 0.5
  const halfLen = Math.max(0.01 * H, (zMax - zMin) * 0.5)
  const rearSpan = Math.max(0.006 * H, -zMin)

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)

    const t = (uz + 1) * 0.5 // 0 (back of heel) .. 1 (ball joint)
    const widthMul = 0.84 + 0.16 * Math.sin(t * Math.PI * 0.74)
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
      py = rearRocker + Math.pow(uy, 0.88) * topH
    }
    pos.setXYZ(i, px, Math.max(0, py), pz)
  }
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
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
  const zMin = -0.011 * H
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
      py = soleLift + Math.pow(uy, 0.88) * vampH + prowCurl * (0.4 + 0.6 * uy)
    }
    pos.setXYZ(i, px, Math.max(0, py), pz)
  }
  geo.computeVertexNormals()
  return trackSmoothAtelierGeo(tracker, geo)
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
  const hairMat = makeStudioRoleGouacheMat(tracker, baseHairColor, 0.87, {
    materialRole: 'hair',
  })
  const tieMat = makeStudioRoleGouacheMat(tracker, spec.attire.accentColor || '#c83830', 0.82, {
    materialRole: 'cloth',
  })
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

  // Shared cranial centroid in `headPivot` space for unified Studio Ghibli ~0.56 normal transfer
  const cranialCX = 0
  const cranialCY = headR * 0.08
  const cranialCZ = -headR * 0.06
  const hairTransferBlend = 0.56

  if (hairStyle === 'dao_shaved_forehead') {
    // Authentic Red Dao married woman's high groomed hairline (`cạo trán`, `ref_02.jpg`)
    const rearX = 0
    const rearY = headR * 0.12
    const rearZ = -headR * 0.2
    const rearCap = new THREE.Mesh(
      createCranialHairShellGeo(
        tracker,
        headR * 1.01,
        0.99,
        0.84,
        0.92,
        cranialCX - rearX,
        cranialCY - rearY,
        cranialCZ - rearZ,
        hairTransferBlend,
      ),
      hairMat,
    )
    rearCap.position.set(rearX, rearY, rearZ)
    hairGroup.add(rearCap)

    const lowCoil = new THREE.Group()
    lowCoil.name = 'daoNapeCoil'
    lowCoil.position.set(0, -headR * 0.16, -headR * 0.92)
    const coilMesh = new THREE.Mesh(
      createSoftOrganicPuffGeo(
        tracker,
        headR * 0.36,
        1.08,
        0.86,
        0.88,
        26,
        20,
        0,
        headR * 0.24,
        headR * 0.56,
        hairTransferBlend,
      ),
      hairMat,
    )
    coilMesh.position.z = -headR * 0.12
    lowCoil.add(coilMesh)
    hairGroup.add(lowCoil)
    rig.hairTailL = lowCoil
    rig.hairTailR = null
    return
  }

  // Sculpted 38x28 normal-transferred cranial hair shell with open facial hairline arch
  const crownZ = -headR * 0.12
  const crownCap = new THREE.Mesh(
    createCranialHairShellGeo(
      tracker,
      headR * 1.05,
      1.035,
      crownScaleY,
      0.985,
      cranialCX,
      cranialCY - crownY,
      cranialCZ - crownZ,
      hairTransferBlend,
    ),
    hairMat,
  )
  crownCap.position.set(0, crownY, crownZ)
  crownCap.castShadow = true
  hairGroup.add(crownCap)

  // Layered Studio Ghibli face-framing side-locks & sweeping temple wisps (breaks helmet silhouette!)
  const isLongFramingStyle =
    hairStyle === 'tay_chignon_bun' ||
    hairStyle === 'elder_silver_bun' ||
    hairStyle === 'long_indigo_braid' ||
    hairStyle === 'braided_pigtails' ||
    hairStyle === 'wavy_bob'
  for (const s of [-1, 1] as const) {
    const tx = s * headR * 0.88
    const ty = headR * 0.1
    const tz = headR * 0.24
    const templeLock = new THREE.Mesh(
      createSoftOrganicPuffGeo(
        tracker,
        headR * 0.23,
        0.56,
        1.16,
        0.72,
        24,
        18,
        cranialCX - tx,
        cranialCY - ty,
        cranialCZ - tz,
        hairTransferBlend,
      ),
      hairMat,
    )
    templeLock.position.set(tx, ty, tz)
    templeLock.rotation.z = s * 0.1
    hairGroup.add(templeLock)

    // Tapered Studio Ghibli cheek-framing side-lock sweeping gently forward beside ears & temples
    const lockLenMul = isLongFramingStyle ? 1.0 : 0.62
    const sideLockCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * headR * 0.78, headR * (snugCrown ? 0.32 : 0.44), headR * 0.44),
      new THREE.Vector3(s * headR * 0.89, headR * 0.08, headR * 0.48),
      new THREE.Vector3(
        s * headR * (isLongFramingStyle ? 0.84 : 0.86),
        -headR * (0.26 * lockLenMul),
        headR * (isLongFramingStyle ? 0.44 : 0.34),
      ),
      new THREE.Vector3(
        s * headR * (isLongFramingStyle ? 0.72 : 0.82),
        -headR * (0.56 * lockLenMul),
        headR * (isLongFramingStyle ? 0.34 : 0.24),
      ),
    ])
    const sideLock = new THREE.Mesh(
      createSmoothTaperedTubeGeo(tracker, sideLockCurve, 18, headR * (isLongFramingStyle ? 0.108 : 0.086), 14, {
        taperStart: 0.24,
        taperEnd: 0.78,
        scaleX: 0.68,
        scaleZ: 0.92,
      }),
      hairMat,
    )
    hairGroup.add(sideLock)
  }

  // Layered Miyazaki parted curtain bangs for bun & long-braid styles so foreheads feel softly framed
  if (
    hairStyle === 'tay_chignon_bun' ||
    hairStyle === 'elder_silver_bun' ||
    hairStyle === 'long_indigo_braid'
  ) {
    const bangTopY = headR * (snugCrown ? 0.48 : 0.62)
    for (const s of [-1, 1] as const) {
      const curtainCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.06, bangTopY + headR * 0.06, headR * 0.72),
        new THREE.Vector3(s * headR * 0.34, bangTopY - headR * 0.03, headR * 0.82),
        new THREE.Vector3(s * headR * 0.64, headR * (snugCrown ? 0.24 : 0.3), headR * 0.72),
        new THREE.Vector3(s * headR * 0.82, headR * 0.04, headR * 0.52),
      ])
      const curtainWisp = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, curtainCurve, 16, headR * (snugCrown ? 0.088 : 0.112), 14, {
          taperStart: 0.28,
          taperEnd: 0.68,
          scaleY: 0.68,
          scaleZ: 0.72,
        }),
        hairMat,
      )
      hairGroup.add(curtainWisp)

      // Delicate inner brow-skimming forehead wisp for layered Studio Ghibli softness
      const innerWispCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.14, bangTopY + headR * 0.01, headR * 0.78),
        new THREE.Vector3(s * headR * 0.26, headR * (snugCrown ? 0.35 : 0.43), headR * 0.87),
        new THREE.Vector3(s * headR * 0.42, headR * (snugCrown ? 0.28 : 0.33), headR * 0.84),
      ])
      const innerWisp = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, innerWispCurve, 12, headR * 0.062, 10, {
          taperStart: 0.3,
          taperEnd: 0.75,
          scaleZ: 0.65,
        }),
        hairMat,
      )
      hairGroup.add(innerWisp)
    }
  }

  if (hairStyle === 'tay_chignon_bun' || hairStyle === 'elder_silver_bun') {
    const isElder = hairStyle === 'elder_silver_bun'
    const bunPivot = new THREE.Group()
    bunPivot.name = isElder ? 'elderSilverBunPivot' : 'tayChignonBunPivot'
    const bpx = 0
    const bpy = isElder ? headR * 0.18 : -headR * 0.1
    const bpz = -headR * 0.92
    bunPivot.position.set(bpx, bpy, bpz)

    const bmz = -headR * 0.16
    const bunMesh = new THREE.Mesh(
      createSoftOrganicPuffGeo(
        tracker,
        headR * (isElder ? 0.41 : 0.46),
        1.1,
        0.94,
        0.98,
        30,
        22,
        0,
        (cranialCY - bpy) * 0.45,
        headR * 0.42,
        hairTransferBlend,
      ),
      hairMat,
    )
    bunMesh.position.set(0, 0, bmz)
    bunMesh.castShadow = true
    bunPivot.add(bunMesh)

    // Plush braided wrap ring at bun base + turned wooden/silver `trâm cài tóc` hairpin + coral bead
    const wrapRing = new THREE.Mesh(
      trackSmoothAtelierGeo(tracker, new THREE.TorusGeometry(headR * 0.28, headR * 0.056, 8, 16)),
      tieMat,
    )
    wrapRing.position.set(0, 0, -headR * 0.03)
    bunPivot.add(wrapRing)

    const pinGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [0, -headR * 0.53],
        [headR * 0.015, -headR * 0.46],
        [headR * 0.025, 0],
        [headR * 0.033, headR * 0.48],
        [0, headR * 0.53],
      ],
      20,
      2,
    )
    const pin = new THREE.Mesh(pinGeo, isElder ? woodPinMat : silverPinMat)
    pin.rotation.z = Math.PI * 0.42
    pin.position.set(0, headR * 0.04, -headR * 0.22)
    bunPivot.add(pin)

    const pinBead = new THREE.Mesh(
      trackSmoothAtelierGeo(tracker, new THREE.SphereGeometry(headR * 0.056, 10, 8)),
      makeStudioGouacheMat(tracker, isElder ? '#7fa88e' : '#c83b32', 0.78),
    )
    pinBead.position.set(headR * 0.52, headR * 0.17, -headR * 0.22)
    bunPivot.add(pinBead)

    hairGroup.add(bunPivot)
    rig.hairTailL = bunPivot
    rig.hairTailR = null
  } else if (hairStyle === 'long_indigo_braid') {
    // Continuous plush Studio Ghibli dorsal braid with inner core spine + cranial/spine normal transfer
    const braidPivot = new THREE.Group()
    braidPivot.name = 'longIndigoBraidPivot'
    braidPivot.position.set(0, -headR * 0.22, -headR * 0.9)

    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, headR * 0.04, headR * 0.04),
      new THREE.Vector3(0, -headR * 0.56, -headR * 0.08),
      new THREE.Vector3(0, -headR * 1.18, -headR * 0.18),
      new THREE.Vector3(0, -headR * 1.66, -headR * 0.23),
    ])
    const braidCore = new THREE.Mesh(
      createSmoothTaperedTubeGeo(tracker, spineCurve, 24, headR * 0.19, 20, {
        taperStart: 0.14,
        taperEnd: 0.28,
        scaleX: 0.94,
        scaleZ: 0.88,
      }),
      hairMat,
    )
    braidPivot.add(braidCore)

    for (let k = 0; k < 6; k++) {
      const segR = headR * (0.275 - k * 0.026)
      const py = -headR * (0.16 + k * 0.27)
      const pz = -headR * 0.046 * k
      const puff = new THREE.Mesh(
        createSoftOrganicPuffGeo(
          tracker,
          segR,
          0.96,
          1.34,
          0.92,
          24,
          18,
          0,
          headR * 0.18,
          headR * 0.16,
          hairTransferBlend,
        ),
        hairMat,
      )
      puff.position.set(0, py, pz)
      braidPivot.add(puff)

      if (k === 1 || k === 4) {
        const cordWrap = new THREE.Mesh(
          trackSmoothAtelierGeo(
            tracker,
            new THREE.TorusGeometry(segR * 0.8, headR * 0.034, 7, 14),
          ),
          tieMat,
        )
        cordWrap.rotation.x = Math.PI * 0.5
        cordWrap.position.set(0, py, pz)
        braidPivot.add(cordWrap)
      }
    }

    // Soft teardrop silk-and-hair brush tassel tip (zero sharp low-poly cone!)
    const endTasselGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [0, -headR * 0.2],
        [headR * 0.065, -headR * 0.12],
        [headR * 0.135, 0.0],
        [headR * 0.105, headR * 0.11],
        [0, headR * 0.16],
      ],
      26,
      3,
    )
    const endTassel = new THREE.Mesh(endTasselGeo, tieMat)
    endTassel.position.set(0, -headR * 1.78, -headR * 0.24)
    braidPivot.add(endTassel)

    hairGroup.add(braidPivot)
    rig.hairTailL = braidPivot
    rig.hairTailR = null
  } else if (hairStyle === 'braided_pigtails' || hairStyle === 'wavy_bob') {
    // Unified Studio Ghibli swept bangs sharing exact cranial-centroid normal transfer (`~0.56`)
    const bangY = headR * (snugCrown ? 0.54 : 0.6)
    const bangZ = headR * 0.71
    for (let f = -2; f <= 2; f++) {
      const bx = f * headR * 0.185
      const by = bangY - Math.abs(f) * headR * 0.014
      const bz = bangZ - f * f * headR * 0.022
      const bang = new THREE.Mesh(
        createSoftOrganicPuffGeo(
          tracker,
          headR * 0.24,
          1.08,
          0.46,
          0.66,
          24,
          18,
          cranialCX - bx,
          cranialCY - by,
          cranialCZ - bz,
          0.58,
        ),
        hairMat,
      )
      bang.position.set(bx, by, bz)
      bang.rotation.z = -f * 0.06
      hairGroup.add(bang)
    }

    // Swept tapered Studio Ghibli fringe tips layering naturally over the soft bangs
    for (let w = -1; w <= 1; w++) {
      const wispCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(w * headR * 0.22, bangY + headR * 0.05, headR * 0.76),
        new THREE.Vector3(w * headR * 0.26 + headR * 0.05, bangY - headR * 0.09, headR * 0.87),
        new THREE.Vector3(w * headR * 0.29 + headR * 0.08, bangY - headR * 0.2, headR * 0.88),
      ])
      const wisp = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, wispCurve, 12, headR * 0.068, 10, {
          taperStart: 0.22,
          taperEnd: 0.78,
          scaleZ: 0.62,
        }),
        hairMat,
      )
      hairGroup.add(wisp)
    }

    for (const s of [-1, 1] as const) {
      const tailPivot = new THREE.Group()
      tailPivot.name = s < 0 ? 'hairTailL' : 'hairTailR'
      const tpx = s * headR * 0.86
      const tpy = -headR * 0.16
      const tpz = -headR * 0.16
      tailPivot.position.set(tpx, tpy, tpz)

      if (hairStyle === 'braided_pigtails') {
        const coreCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(s * headR * 0.08, -headR * 0.48, headR * 0.04),
          new THREE.Vector3(s * headR * 0.15, -headR * 0.96, headR * 0.09),
        ])
        const core = new THREE.Mesh(
          createSmoothTaperedTubeGeo(tracker, coreCurve, 18, headR * 0.15, 18, {
            taperStart: 0.15,
            taperEnd: 0.25,
          }),
          hairMat,
        )
        tailPivot.add(core)
      }

      const segs = hairStyle === 'braided_pigtails' ? 5 : 3
      for (let k = 0; k < segs; k++) {
        const px = s * headR * 0.042 * k
        const py = -headR * (0.16 + k * (hairStyle === 'braided_pigtails' ? 0.21 : 0.22))
        const pz = headR * 0.022 * k
        const puff = new THREE.Mesh(
          createSoftOrganicPuffGeo(
            tracker,
            headR * (hairStyle === 'braided_pigtails' ? 0.25 - k * 0.024 : 0.32 - k * 0.025),
            hairStyle === 'wavy_bob' ? 0.78 : 0.92,
            1.32,
            0.94,
            24,
            18,
            (cranialCX - tpx - px) * 0.55,
            headR * 0.18,
            (cranialCZ - tpz - pz) * 0.55,
            hairTransferBlend,
          ),
          hairMat,
        )
        puff.position.set(px, py, pz)
        tailPivot.add(puff)
      }
      if (hairStyle === 'braided_pigtails') {
        const topTie = new THREE.Mesh(
          trackSmoothAtelierGeo(
            tracker,
            new THREE.TorusGeometry(headR * 0.145, headR * 0.042, 7, 14),
          ),
          tieMat,
        )
        topTie.rotation.x = Math.PI * 0.5
        topTie.position.set(0, -headR * 0.06, 0)
        const tipTie = new THREE.Mesh(
          trackSmoothAtelierGeo(
            tracker,
            new THREE.TorusGeometry(headR * 0.115, headR * 0.036, 7, 14),
          ),
          tieMat,
        )
        tipTie.rotation.x = Math.PI * 0.5
        tipTie.position.set(s * headR * 0.16, -headR * 0.98, headR * 0.09)
        tailPivot.add(topTie, tipTie)
      }
      hairGroup.add(tailPivot)
      if (s < 0) rig.hairTailL = tailPivot
      else rig.hairTailR = tailPivot
    }
  } else {
    // `windswept_fringe`, `short_parted`, `cropped_neat` — lush overlapping fringe unified with crown
    const tuftCount = hairStyle === 'windswept_fringe' ? 6 : hairStyle === 'short_parted' ? 5 : 4
    const tuftR = hairStyle === 'cropped_neat' ? headR * 0.21 : headR * 0.25
    const baseY = headR * (snugCrown ? 0.54 : 0.61)
    const baseZ = headR * (hairStyle === 'cropped_neat' ? 0.67 : 0.71)
    for (let t = 0; t < tuftCount; t++) {
      const frac = tuftCount > 1 ? (t / (tuftCount - 1)) * 2 - 1 : 0
      const tx = frac * headR * 0.44
      const ty = baseY - frac * frac * headR * 0.025
      const tz = baseZ - frac * frac * headR * 0.06
      const tuft = new THREE.Mesh(
        createSoftOrganicPuffGeo(
          tracker,
          tuftR,
          1.06,
          0.46,
          0.66,
          22,
          16,
          cranialCX - tx,
          cranialCY - ty,
          cranialCZ - tz,
          0.58,
        ),
        hairMat,
      )
      tuft.position.set(tx, ty, tz)
      tuft.rotation.z =
        hairStyle === 'windswept_fringe'
          ? 0.22 - t * 0.035
          : hairStyle === 'short_parted'
            ? t === 0
              ? 0.18
              : -0.14
            : frac * -0.09
      hairGroup.add(tuft)
    }
    // Layered tapered Miyazaki forehead fringe strands breaking up smooth hairline
    const strandCount = hairStyle === 'windswept_fringe' ? 4 : 3
    for (let st = 0; st < strandCount; st++) {
      const u = strandCount > 1 ? (st / (strandCount - 1)) * 2 - 1 : 0
      const sx = u * headR * 0.34
      const sweepDir = hairStyle === 'windswept_fringe' ? 0.11 : u >= 0 ? 0.06 : -0.06
      const strandCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, baseY + headR * 0.04, baseZ + headR * 0.06),
        new THREE.Vector3(sx + sweepDir * headR * 0.5, baseY - headR * 0.09, headR * 0.87 - u * u * headR * 0.05),
        new THREE.Vector3(sx + sweepDir * headR, baseY - headR * 0.21, headR * 0.86 - u * u * headR * 0.06),
      ])
      const strand = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, strandCurve, 12, headR * 0.064, 10, {
          taperStart: 0.25,
          taperEnd: 0.8,
          scaleZ: 0.6,
        }),
        hairMat,
      )
      hairGroup.add(strand)
    }
    if (hairStyle === 'windswept_fringe') {
      const napePivot = new THREE.Group()
      napePivot.name = 'windsweptNapeTuft'
      napePivot.position.set(0, -headR * 0.26, -headR * 0.9)
      for (let n = -1; n <= 1; n++) {
        const fx = n * headR * 0.26
        const fy = -headR * 0.14
        const fz = -headR * 0.06
        const feather = new THREE.Mesh(
          createSoftOrganicPuffGeo(
            tracker,
            headR * 0.23,
            0.84,
            1.16,
            0.72,
            22,
            16,
            -fx,
            headR * 0.26,
            headR * 0.45,
            hairTransferBlend,
          ),
          hairMat,
        )
        feather.position.set(fx, fy, fz)
        feather.rotation.x = 0.26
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
    // Authentic wide softly-folded scarlet Red Dao `Khăn đỏ` (`ref_02.jpg`, `ref_03.jpg`)
    // Built on a 44-radial-segment C2 cloth cushion (ZERO 6-sided stop-sign facets!)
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

    const domeGeo = new THREE.SphereGeometry(1.0, 20, 13)
    const dPos = domeGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < dPos.count; i++) {
      const ux = dPos.getX(i)
      const uy = dPos.getY(i)
      const uz = dPos.getZ(i)
      const theta = Math.atan2(ux, uz)
      const vFrac = (uy + 1.0) * 0.5 // 0 (underside) -> 1 (crown)

      // Gentle 6-fold soft woven-cloth fullness across 44 smooth segments (never flat polygon faces!)
      const softPleat = 1.0 + 0.042 * Math.cos(theta * 6.0) * Math.sin(vFrac * Math.PI)
      const flare = 0.68 + 0.48 * Math.sin(Math.pow(vFrac, 0.72) * Math.PI * 0.78)
      const px = ux * headR * 1.66 * flare * softPleat
      const pz = uz * headR * 1.44 * flare * softPleat - headR * 0.04
      // Keep entire scarlet canopy cleanly above `y = 0.35 * headR` so brow & eyes stay open
      const py = headR * 0.35 + Math.pow(vFrac, 0.86) * headR * 0.92
      dPos.setXYZ(i, px, py, pz)
    }
    applyCentroidNormalTransfer(domeGeo, 0, headR * 0.55, -headR * 0.04, 0.42)
    const dome = new THREE.Mesh(trackSmoothAtelierGeo(tracker, domeGeo), scarletMat)
    dome.castShadow = true
    gearGroup.add(dome)

    // Center vertical fold crease bolster with closed capsule ends (`ref_02.jpg`)
    const centerCreaseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-headR * 0.05, headR * 0.72, headR * 0.96),
      new THREE.Vector3(0, headR * 1.28, headR * 0.48),
      new THREE.Vector3(headR * 0.04, headR * 1.24, -headR * 0.52),
    ])
    const centerFold = new THREE.Mesh(
      createSmoothTaperedTubeGeo(tracker, centerCreaseCurve, 28, headR * 0.22, 20, {
        taperStart: 0.22,
        taperEnd: 0.24,
        scaleX: 0.74,
        scaleY: 0.88,
      }),
      deepScarletMat,
    )
    gearGroup.add(centerFold)

    // Overarching left & right folded scarlet cloth wings with closed rounded tips (`ref_02.jpg`, `ref_03.jpg`)
    for (const s of [-1, 1] as const) {
      const wingCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.08, headR * 1.12, headR * 0.56),
        new THREE.Vector3(s * headR * 1.22, headR * 0.88, headR * 0.32),
        new THREE.Vector3(s * headR * 1.82, headR * (s > 0 ? 0.24 : 0.34), -headR * 0.08),
        new THREE.Vector3(s * headR * 1.24, headR * 0.16, -headR * 0.74),
      ])
      const wing = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, wingCurve, 36, headR * 0.42, 24, {
          taperStart: 0.2,
          taperEnd: 0.22,
          scaleY: 0.78,
          scaleZ: 0.96,
        }),
        s > 0 ? scarletMat : deepScarletMat,
      )
      wing.castShadow = true
      gearGroup.add(wing)

      // Crisscrossing black-and-white woven inner forehead arch band (`ref_03.jpg`)
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.86, -headR * 0.18, headR * 0.52),
        new THREE.Vector3(s * headR * 0.64, headR * 0.64, headR * 0.84),
        new THREE.Vector3(-s * headR * 0.22, headR * 1.14, headR * 0.72),
      ])
      const archBand = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, archCurve, 28, headR * 0.096, 18, {
          taperStart: 0.18,
          taperEnd: 0.2,
          scaleX: 1.08,
          scaleZ: 0.62,
        }),
        archBandMat,
      )
      gearGroup.add(archBand)

      // Lush multi-strand crimson & golden-ochre yarn side tassels (`tasselL` / `tasselR`)
      const tPivot = new THREE.Group()
      tPivot.name = s < 0 ? 'tasselL' : 'tasselR'
      tPivot.position.set(s * headR * 1.26, headR * 0.08, -headR * 0.04)
      for (let j = 0; j < 6; j++) {
        const ang = (j - 2.5) * 0.22
        const endX = s * headR * 0.07
        const endY = -headR * 0.78
        const endZ = Math.sin(ang) * headR * 0.24
        const strandCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(s * headR * 0.14, -headR * 0.36, Math.sin(ang) * headR * 0.16),
          new THREE.Vector3(endX, endY, endZ),
        ])
        const isGold = j === 2 || j === 4
        const strand = new THREE.Mesh(
          createSmoothTaperedTubeGeo(tracker, strandCurve, 16, headR * 0.044, 12, {
            taperStart: 0.16,
            taperEnd: 0.14,
            minTipScale: 0.45,
          }),
          isGold ? goldYarnMat : scarletMat,
        )
        tPivot.add(strand)

        if (j % 2 === 0) {
          const tipFluff = new THREE.Mesh(
            createPlushWoolPomGeo(tracker, headR * 0.068, 16, 12),
            isGold ? goldYarnMat : scarletMat,
          )
          tipFluff.position.set(endX, endY - headR * 0.02, endZ)
          tPivot.add(tipFluff)
        }
      }
      gearGroup.add(tPivot)
      if (s < 0) rig.tasselL = tPivot
      else rig.tasselR = tPivot
    }

    // Curved cylindrical embroidered rear nape drape (`180°` turntable completeness)
    const rearDrapeGeo = new THREE.PlaneGeometry(1.0, 1.0, 22, 12)
    const rdPos = rearDrapeGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < rdPos.count; i++) {
      const u = rdPos.getX(i) * 2.0 // -1 .. +1
      const v = 0.5 - rdPos.getY(i) // 0 (crown) .. 1 (nape hem)
      const ang = u * 0.68
      const rNape = headR * (1.02 + 0.14 * v)
      const cornerRound = v > 0.8 ? Math.pow((v - 0.8) / 0.2, 2) * Math.pow(Math.abs(u), 2.4) * headR * 0.1 : 0
      rdPos.setXYZ(
        i,
        Math.sin(ang) * rNape,
        headR * (0.58 - v * 0.9) + cornerRound,
        -Math.cos(ang) * rNape,
      )
    }
    rearDrapeGeo.computeVertexNormals()
    const rearDrape = new THREE.Mesh(trackSmoothAtelierGeo(tracker, rearDrapeGeo), brocadeBackMat)
    gearGroup.add(rearDrape)
  } else if (headgear === 'dao_ritual_crown') {
    // `Thầy Tào` upturned scalloped 5-peak ceremonial festival crown (`ref_04.jpg`, 44 radial segs!)
    const crownTapestryMat = makeStudioGouacheMat(tracker, '#ecd084', 0.8, {
      map: getRitualRobeTapestryTexture(),
      side: THREE.DoubleSide,
    })
    const darkPipingMat = makeStudioGouacheMat(tracker, '#1f2432', 0.86)
    const spireMat = makeStudioGouacheMat(tracker, '#d8aa49', 0.76, { metalness: 0.06 })
    const crimsonRibbonMat = makeStudioGouacheMat(tracker, '#bc302a', 0.84, {
      side: THREE.DoubleSide,
    })

    const headbandGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [headR * 1.01, headR * 0.28],
        [headR * 1.05, headR * 0.36],
        [headR * 1.09, headR * 0.56],
        [headR * 1.06, headR * 0.72],
      ],
      40,
      3,
    )
    const headband = new THREE.Mesh(headbandGeo, darkPipingMat)
    gearGroup.add(headband)

    // Smooth 44x16 upturned 5-peak scalloped brocade crown bowl (`ref_04.jpg`)
    const crestGeo = new THREE.CylinderGeometry(
      headR * 1.66,
      headR * 1.04,
      headR * 0.72,
      44,
      16,
      true,
    )
    const cPos = crestGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i)
      const vy = cPos.getY(i)
      const vz = cPos.getZ(i)
      const theta = Math.atan2(vx, vz)
      const vFrac = (vy + headR * 0.36) / (headR * 0.72)
      const smoothV = vFrac * vFrac * (3.0 - 2.0 * vFrac)
      const fivePeak = Math.cos(theta * 5.0) * headR * 0.16 * smoothV
      const frontProminence = Math.cos(theta) * headR * 0.11 * smoothV
      const upturn = smoothV * smoothV * headR * 0.12
      cPos.setXYZ(
        i,
        vx * (1 + 0.08 * smoothV),
        vy + fivePeak + frontProminence,
        vz + (vz > 0 ? upturn : -upturn * 0.6),
      )
    }
    crestGeo.computeVertexNormals()
    const crest = new THREE.Mesh(trackSmoothAtelierGeo(tracker, crestGeo), crownTapestryMat)
    crest.position.y = headR * 0.84
    crest.castShadow = true
    gearGroup.add(crest)

    // 3D piped dark-indigo trim rim tracing the scalloped 5-peak crown edge (`0` paper-razor edge!)
    const rimPts: THREE.Vector3[] = []
    const rimSamples = 60
    for (let k = 0; k < rimSamples; k++) {
      const theta = (k / rimSamples) * TWO_PI
      const rTop = headR * 1.66 * 1.08
      const vx = Math.sin(theta) * rTop
      const vzRaw = Math.cos(theta) * rTop
      const py =
        headR * 0.84 +
        headR * 0.36 +
        Math.cos(theta * 5.0) * headR * 0.16 +
        Math.cos(theta) * headR * 0.11
      const pz = vzRaw + (vzRaw > 0 ? headR * 0.12 : -headR * 0.072)
      rimPts.push(new THREE.Vector3(vx, py, pz))
    }
    const rimCurve = new THREE.CatmullRomCurve3(rimPts, true)
    const crestRim = new THREE.Mesh(
      trackSmoothAtelierGeo(tracker, new THREE.TubeGeometry(rimCurve, 28, headR * 0.032, 7, true)),
      darkPipingMat,
    )
    gearGroup.add(crestRim)

    // Domed sacred front brass/silver mirror medallion (`gương hộ tâm`) on crown center peak
    const mirrorBoss = new THREE.Mesh(
      createRoundedCushionGeo(
        tracker,
        headR * 0.3,
        headR * 0.3,
        headR * 0.055,
        0.04,
        2.2,
        28,
        16,
      ),
      spireMat,
    )
    mirrorBoss.rotation.x = -0.38
    mirrorBoss.position.set(0, headR * 0.9, headR * 1.38)
    gearGroup.add(mirrorBoss)

    // Smooth 36-segment C2 lathe-turned wooden/brass pagoda spire finial + curved pin (`ref_04.jpg`)
    const finialGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [0, 0],
        [headR * 0.24, headR * 0.08],
        [headR * 0.15, headR * 0.28],
        [headR * 0.21, headR * 0.44],
        [headR * 0.11, headR * 0.62],
        [headR * 0.05, headR * 0.8],
        [0, headR * 0.9],
      ],
      36,
      3,
    )
    const finial = new THREE.Mesh(finialGeo, spireMat)
    finial.position.y = headR * 0.94
    gearGroup.add(finial)

    const crossPinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-headR * 0.48, headR * 1.24, 0),
      new THREE.Vector3(0, headR * 1.14, 0),
      new THREE.Vector3(headR * 0.44, headR * 1.18, 0),
    ])
    const crossPin = new THREE.Mesh(
      createSmoothTaperedTubeGeo(tracker, crossPinCurve, 20, headR * 0.024, 14, {
        taperStart: 0.2,
        taperEnd: 0.2,
      }),
      spireMat,
    )
    gearGroup.add(crossPin)

    // Smoothly draped crimson & gold brocade side ribbons (`tasselL` / `tasselR`)
    for (const s of [-1, 1] as const) {
      const rPivot = new THREE.Group()
      rPivot.name = s < 0 ? 'tasselL' : 'tasselR'
      rPivot.position.set(s * headR * 1.08, headR * 0.36, -headR * 0.12)
      const makeDrapedRibbon = (w: number, len: number, zOff: number): THREE.BufferGeometry => {
        const g = new THREE.PlaneGeometry(w, len, 6, 16)
        const p = g.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < p.count; i++) {
          const v = 0.5 - p.getY(i) / len // 0 .. 1
          const swayX = s * Math.sin(v * Math.PI * 0.9) * headR * 0.055
          const swayZ = Math.sin(v * Math.PI * 1.3) * headR * 0.035 + zOff
          p.setXYZ(i, p.getX(i) + swayX, p.getY(i), swayZ)
        }
        g.computeVertexNormals()
        return trackSmoothAtelierGeo(tracker, g)
      }
      const mainRibbon = new THREE.Mesh(
        makeDrapedRibbon(headR * 0.18, headR * 1.18, 0),
        crimsonRibbonMat,
      )
      mainRibbon.position.y = -headR * 0.58
      const brocadeTrim = new THREE.Mesh(
        makeDrapedRibbon(headR * 0.09, headR * 1.05, headR * 0.014),
        crownTapestryMat,
      )
      brocadeTrim.position.set(s * headR * 0.035, -headR * 0.52, 0)
      rPivot.add(mainRibbon, brocadeTrim)
      gearGroup.add(rPivot)
      if (s < 0) rig.tasselL = rPivot
      else rig.tasselR = rPivot
    }
  } else if (headgear === 'khan_cham_tay') {
    // Authentic folded Tày indigo `Khăn chàm` (`ref_01.jpg` high crown wrap + soft folded ear tab)
    const chamMat = makeStudioRoleGouacheMat(
      tracker,
      spec.headgearColor || KAZUO_OGA_PALETTE.tayIndigo,
      0.86,
      { map: getTayIndigoWeaveTexture(), side: THREE.DoubleSide, materialRole: 'cloth' },
    )
    const innerFoldMat = makeStudioRoleGouacheMat(tracker, '#2c4166', 0.88, {
      materialRole: 'cloth',
    })

    // Forward-seated outer crown wrap completely covering the upper forehead with zero skin poke-through
    const outerWrap = new THREE.Mesh(
      createCranialHairShellGeo(
        tracker,
        headR * 1.15,
        1.07,
        0.96,
        1.09,
        headR * 0.01,
        -headR * 0.24,
        headR * 0.08,
        0.52,
      ),
      chamMat,
    )
    outerWrap.position.set(-headR * 0.01, headR * 0.34, -headR * 0.03)
    outerWrap.rotation.x = -0.07
    outerWrap.castShadow = true
    gearGroup.add(outerWrap)

    // Sealed inner forehead linen under-cap bridging seamlessly behind the diagonal brow fold
    const innerCrownCap = new THREE.Mesh(
      createCranialHairShellGeo(
        tracker,
        headR * 1.1,
        1.05,
        0.82,
        1.07,
        0,
        -headR * 0.22,
        0,
        0.52,
      ),
      innerFoldMat,
    )
    innerCrownCap.position.set(0, headR * 0.34, headR * 0.04)
    innerCrownCap.rotation.x = -0.04
    gearGroup.add(innerCrownCap)

    // Smooth 36-segment diagonal forehead cloth fold band seated cleanly above eyebrows (`ref_01.jpg`)
    const browFoldCurvePts: THREE.Vector3[] = []
    for (let k = 0; k <= 16; k++) {
      const ang = -Math.PI * 0.56 + (k / 16) * Math.PI * 1.12
      browFoldCurvePts.push(
        new THREE.Vector3(
          Math.sin(ang) * headR * 1.04,
          headR * (0.48 - 0.04 * Math.sin(ang)) - Math.pow(Math.sin(ang), 2) * headR * 0.11,
          Math.cos(ang) * headR * 1.05 + headR * 0.01,
        ),
      )
    }
    const browFold = new THREE.Mesh(
      createSmoothTaperedTubeGeo(
        tracker,
        new THREE.CatmullRomCurve3(browFoldCurvePts),
        36,
        headR * 0.115,
        18,
        { taperStart: 0.16, taperEnd: 0.16, scaleZ: 0.84 },
      ),
      innerFoldMat,
    )
    gearGroup.add(browFold)

    // Softly draped rounded cloth right-ear fold (`ref_01.jpg`, replacing sharp 9-seg ConeGeometry spike!)
    const sideFlap = new THREE.Group()
    sideFlap.name = 'tasselR'
    sideFlap.position.set(headR * 1.01, headR * 0.24, -headR * 0.04)
    const flapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-headR * 0.02, headR * 0.08, headR * 0.04),
      new THREE.Vector3(headR * 0.09, -headR * 0.22, -headR * 0.02),
      new THREE.Vector3(headR * 0.05, -headR * 0.54, -headR * 0.1),
    ])
    const flapMesh = new THREE.Mesh(
      createSmoothTaperedTubeGeo(tracker, flapCurve, 22, headR * 0.22, 20, {
        taperStart: 0.24,
        taperEnd: 0.55,
        scaleX: 0.36,
        scaleZ: 1.18,
      }),
      chamMat,
    )
    sideFlap.add(flapMesh)
    gearGroup.add(sideFlap)
    rig.tasselR = sideFlap
  } else if (headgear === 'non_la_conical') {
    // 40-radial-segment Northern Vietnam `Nón lá` palm-leaf conical hat with C2 bell-cone curve
    const palmMat = makeStudioGouacheMat(tracker, spec.headgearColor || '#dbc48c', 0.84, {
      map: getWovenBambooGuiTexture(),
      side: THREE.DoubleSide,
    })
    const bambooRibMat = makeStudioGouacheMat(tracker, '#7c5732', 0.85)
    const strapMat = makeStudioGouacheMat(tracker, '#c84b42', 0.83)

    const hatGroup = new THREE.Group()
    hatGroup.position.set(0, headR * 0.4, -headR * 0.04)
    hatGroup.rotation.x = -0.09
    gearGroup.add(hatGroup)

    const shellGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [headR * 2.35, -headR * 0.015],
        [headR * 2.34, 0.0],
        [headR * 1.82, headR * 0.28],
        [headR * 1.28, headR * 0.58],
        [headR * 0.74, headR * 0.88],
        [headR * 0.28, headR * 1.12],
        [0, headR * 1.25],
      ],
      40,
      4,
    )
    const shell = new THREE.Mesh(shellGeo, palmMat)
    shell.castShadow = true
    hatGroup.add(shell)

    // 3 concentric 40-segment inner bamboo hoop ribs (`vành nón`) + stitched turned apex cap
    const ribSpecs: [number, number][] = [
      [headR * 2.34, 0.0],
      [headR * 1.79, headR * 0.3],
      [headR * 1.24, headR * 0.6],
    ]
    for (let r = 0; r < ribSpecs.length; r++) {
      const hoop = new THREE.Mesh(
        trackSmoothAtelierGeo(
          tracker,
          new THREE.TorusGeometry(ribSpecs[r][0], headR * (r === 0 ? 0.042 : 0.026), 8, 20),
        ),
        bambooRibMat,
      )
      hoop.rotation.x = Math.PI * 0.5
      hoop.position.y = ribSpecs[r][1]
      hatGroup.add(hoop)
    }

    const apexCapGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [headR * 0.17, headR * 1.12],
        [headR * 0.09, headR * 1.2],
        [0, headR * 1.275],
      ],
      36,
      3,
    )
    const apexCap = new THREE.Mesh(apexCapGeo, bambooRibMat)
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
      createSmoothTaperedTubeGeo(tracker, chinCurve, 32, headR * 0.026, 14, {
        taperStart: 0.1,
        taperEnd: 0.1,
      }),
      strapMat,
    )
    gearGroup.add(chinStrap)
  } else if (headgear === 'evn_hard_hat') {
    // Smooth 38-segment molded EVN dam safety helmet (`ZERO BoxGeometry` bricks!)
    const helmMat = makeStudioGouacheMat(tracker, spec.headgearColor || '#efb83c', 0.78)
    const darkStrapMat = makeStudioGouacheMat(tracker, '#2f3540', 0.85)
    const badgeMat = makeStudioGouacheMat(tracker, '#c8342d', 0.8)

    const shell = new THREE.Mesh(
      trackSmoothAtelierGeo(
        tracker,
        new THREE.SphereGeometry(headR * 1.14, 18, 12, 0, TWO_PI, 0, Math.PI * 0.52),
      ),
      helmMat,
    )
    shell.position.y = headR * 0.31
    shell.castShadow = true
    gearGroup.add(shell)

    // Dome-conforming curved structural crest rib tapering seamlessly into front & rear shell
    const ribPts: THREE.Vector3[] = []
    for (let k = 0; k <= 12; k++) {
      const ang = -0.92 + (k / 12) * 1.84
      ribPts.push(
        new THREE.Vector3(
          0,
          headR * 0.31 + Math.cos(ang) * headR * 1.15,
          Math.sin(ang) * headR * 1.15,
        ),
      )
    }
    const crownRib = new THREE.Mesh(
      createSmoothTaperedTubeGeo(
        tracker,
        new THREE.CatmullRomCurve3(ribPts),
        28,
        headR * 0.115,
        18,
        { taperStart: 0.24, taperEnd: 0.24, scaleX: 0.92, scaleY: 0.76 },
      ),
      helmMat,
    )
    gearGroup.add(crownRib)

    // Molded rain-gutter rim & extended curved front peak visor (`38` radial segments)
    const gutterGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [headR * 1.12, headR * 0.3],
        [headR * 1.23, headR * 0.32],
        [headR * 1.24, headR * 0.36],
        [headR * 1.14, headR * 0.4],
      ],
      38,
      2,
      1.15,
    )
    const gutter = new THREE.Mesh(gutterGeo, helmMat)
    gutter.position.set(0, 0, headR * 0.09)
    gearGroup.add(gutter)

    // Domed front EVN safety crest medallion flush on the front slope
    const badge = new THREE.Mesh(
      createRoundedCushionGeo(
        tracker,
        headR * 0.33,
        headR * 0.33,
        headR * 0.04,
        0.04,
        2.2,
        28,
        16,
      ),
      badgeMat,
    )
    badge.position.set(0, headR * 0.74, headR * 1.07)
    badge.rotation.x = -0.34
    gearGroup.add(badge)

    // Smooth rounded side suspension tabs (replacing raw BoxGeometry!)
    const clipGeo = createRoundedCushionGeo(
      tracker,
      headR * 0.065,
      headR * 0.21,
      headR * 0.12,
      0.42,
      2.2,
      18,
      14,
    )
    for (const s of [-1, 1] as const) {
      const clip = new THREE.Mesh(clipGeo, darkStrapMat)
      clip.position.set(s * headR * 1.03, headR * 0.22, headR * 0.04)
      gearGroup.add(clip)
    }
  } else if (headgear === 'skipper_visored_cap') {
    // Smooth 38-segment tourist boat captain peaked cap with sculpted crown, crescent visor & braid
    const crownMat = makeStudioGouacheMat(
      tracker,
      spec.headgearColor || KAZUO_OGA_PALETTE.tourBoatTealTrim,
      0.82,
    )
    const visorMat = makeStudioGouacheMat(tracker, '#1f2736', 0.78)
    const goldBraidMat = makeStudioGouacheMat(tracker, '#e2b84e', 0.78)

    const bandGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [headR * 1.02, headR * 0.38],
        [headR * 1.055, headR * 0.5],
        [headR * 1.06, headR * 0.65],
      ],
      38,
      2,
    )
    const band = new THREE.Mesh(bandGeo, visorMat)
    gearGroup.add(band)

    const crownGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [headR * 1.05, 0],
        [headR * 1.15, headR * 0.12],
        [headR * 1.25, headR * 0.22],
        [headR * 1.22, headR * 0.27],
        [headR * 0.82, headR * 0.3],
        [0, headR * 0.315],
      ],
      38,
      3,
      1.08,
    )
    const flatTop = new THREE.Mesh(crownGeo, crownMat)
    flatTop.position.set(0, headR * 0.62, -headR * 0.04)
    flatTop.rotation.x = -0.09
    flatTop.castShadow = true
    gearGroup.add(flatTop)

    // Smooth curved contoured crescent bill visor (`36` radial segments)
    const visorCurvePts: THREE.Vector3[] = []
    for (let k = 0; k <= 16; k++) {
      const ang = -Math.PI * 0.42 + (k / 16) * Math.PI * 0.84
      const billDepth = Math.cos((ang / (Math.PI * 0.42)) * Math.PI * 0.5)
      visorCurvePts.push(
        new THREE.Vector3(
          Math.sin(ang) * headR * 1.08,
          headR * (0.42 - 0.04 * billDepth),
          Math.cos(ang) * headR * 1.05 + billDepth * headR * 0.26,
        ),
      )
    }
    const visor = new THREE.Mesh(
      createSmoothTaperedTubeGeo(
        tracker,
        new THREE.CatmullRomCurve3(visorCurvePts),
        36,
        headR * 0.14,
        18,
        { taperStart: 0.22, taperEnd: 0.22, scaleY: 0.22, scaleZ: 1.18 },
      ),
      visorMat,
    )
    gearGroup.add(visor)

    const goldCord = new THREE.Mesh(
      trackSmoothAtelierGeo(
        tracker,
        new THREE.TorusGeometry(headR * 1.065, headR * 0.032, 7, 18, Math.PI * 0.9),
      ),
      goldBraidMat,
    )
    goldCord.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.05)
    goldCord.position.set(0, headR * 0.46, headR * 0.04)
    gearGroup.add(goldCord)

    const anchorCrest = new THREE.Mesh(
      createRoundedCushionGeo(
        tracker,
        headR * 0.25,
        headR * 0.25,
        headR * 0.036,
        0.04,
        2.2,
        24,
        14,
      ),
      goldBraidMat,
    )
    anchorCrest.position.set(0, headR * 0.64, headR * 1.08)
    gearGroup.add(anchorCrest)
  } else if (headgear === 'canvas_sun_hat') {
    // Smooth 38-segment plein-air painter's weathered linen sun hat with C2 soft-draped brim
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

    const sunHatGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [headR * 1.8, -headR * 0.02],
        [headR * 1.79, 0.0],
        [headR * 1.44, headR * 0.06],
        [headR * 1.1, headR * 0.14],
        [headR * 1.04, headR * 0.42],
        [headR * 0.99, headR * 0.66],
        [headR * 0.84, headR * 0.77],
        [headR * 0.44, headR * 0.8],
        [0, headR * 0.81],
      ],
      38,
      3,
    )
    const sunHat = new THREE.Mesh(sunHatGeo, canvasMat)
    sunHat.position.y = headR * 0.32
    sunHat.rotation.x = -0.06
    sunHat.castShadow = true
    gearGroup.add(sunHat)

    const hatBandGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [headR * 1.095, headR * 0.41],
        [headR * 1.075, headR * 0.48],
        [headR * 1.055, headR * 0.55],
      ],
      38,
      2,
    )
    const hatBand = new THREE.Mesh(hatBandGeo, bandMat)
    hatBand.rotation.x = -0.06
    gearGroup.add(hatBand)

    const ribbonTail = new THREE.Group()
    ribbonTail.name = 'tasselR'
    ribbonTail.position.set(0, headR * 0.42, -headR * 1.08)
    for (const s of [-1, 1] as const) {
      const rGeo = new THREE.PlaneGeometry(headR * 0.13, headR * 0.56, 4, 12)
      const rp = rGeo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < rp.count; i++) {
        const v = 0.5 - rp.getY(i) / (headR * 0.56)
        rp.setZ(i, -Math.sin(v * Math.PI * 0.85) * headR * 0.05)
      }
      rGeo.computeVertexNormals()
      const tail = new THREE.Mesh(trackSmoothAtelierGeo(tracker, rGeo), bandMat)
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
    } else if (
      spec.attire.style === 'tay_cham_indigo_tunic' &&
      spec.face.facialHair !== 'mustache' &&
      spec.face.facialHair !== 'wispy_beard'
    ) {
      earringStyle = 'silver_hoop'
    }
  }

  if (earringStyle !== 'none') {
    const silverMat = makeStudioGouacheMat(tracker, '#dde3eb', 0.75, { metalness: 0.07 })
    const crimsonSilkMat = makeStudioGouacheMat(tracker, '#cf2824', 0.85)
    const studGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.SphereGeometry(headR * 0.055, 16, 12),
    )
    const dropRingGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.TorusGeometry(headR * 0.085, headR * 0.016, 7, 14),
    )
    const tasselDropGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [0, -headR * 0.08],
        [headR * 0.046, -headR * 0.05],
        [headR * 0.028, headR * 0.04],
        [0, headR * 0.08],
      ],
      20,
      2,
    )
    const hoopGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.TorusGeometry(headR * 0.115, headR * 0.02, 7, 14),
    )
    for (const s of [-1, 1] as const) {
      if (earringStyle === 'silver_hoop') {
        const hoop = new THREE.Mesh(hoopGeo, silverMat)
        hoop.rotation.y = Math.PI * 0.5
        hoop.position.set(s * headR * 0.99, -headR * 0.24, -headR * 0.04)
        accGroup.add(hoop)
      } else {
        // Red Dao embossed silver flower stud + dangling crimson silk & silver drop (`ref_02.jpg`)
        const stud = new THREE.Mesh(studGeo, silverMat)
        stud.position.set(s * headR * 0.99, -headR * 0.17, -headR * 0.03)
        const dropRing = new THREE.Mesh(dropRingGeo, silverMat)
        dropRing.rotation.y = Math.PI * 0.5
        dropRing.position.set(s * headR * 1.0, -headR * 0.27, -headR * 0.03)
        const tasselDrop = new THREE.Mesh(tasselDropGeo, crimsonSilkMat)
        tasselDrop.position.set(s * headR * 1.0, -headR * 0.39, -headR * 0.03)
        accGroup.add(stud, dropRing, tasselDrop)
      }
    }
  }

  // 2. Eyewear (`round_wire`, `safety_clear` — crisp thin wire rims + subtle specular edge gleam, ZERO opaque lens discs!)
  const glasses: GhibliGlassesStyle = spec.face.glasses ?? 'none'
  if (glasses !== 'none') {
    const isSafety = glasses === 'safety_clear'
    const frameMat = makeStudioGouacheMat(
      tracker,
      isSafety ? '#3e4754' : '#574638',
      0.77,
      { metalness: 0.06 },
    )
    const rimGleamMat = makeStudioGouacheMat(tracker, '#f4f8fc', 0.75, {
      emissive: '#ffffff',
      emissiveIntensity: 0.16,
    })

    const rimRadius = headR * (isSafety ? 0.195 : 0.178)
    const rimGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.TorusGeometry(
        rimRadius,
        headR * (isSafety ? 0.018 : 0.0135),
        12,
        28,
      ),
    )
    const gleamArcGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.TorusGeometry(
        rimRadius * 0.84,
        headR * 0.0055,
        6,
        12,
        Math.PI * 0.24,
      ),
    )

    for (const s of [-1, 1] as const) {
      const eyePos = s < 0 ? rig.eyeGroupL.position : rig.eyeGroupR.position
      const ex = eyePos.x
      const ey = eyePos.y + headR * 0.01
      const ez = Math.max(eyePos.z + headR * 0.06, headR * 0.965)

      const rim = new THREE.Mesh(rimGeo, frameMat)
      rim.scale.set(isSafety ? 1.12 : 1.0, isSafety ? 0.88 : 1.0, 1.0)
      rim.position.set(ex, ey, ez)
      accGroup.add(rim)

      // Delicate upper-corner Miyazaki specular edge gleam keeping eyes 100% unobstructed
      const gleam = new THREE.Mesh(gleamArcGeo, rimGleamMat)
      gleam.scale.set(isSafety ? 1.1 : 1.0, isSafety ? 0.86 : 1.0, 1.0)
      gleam.rotation.z = Math.PI * 0.18
      gleam.position.set(ex, ey, ez + headR * 0.006)
      accGroup.add(gleam)

      // Smooth curved ear temple arms extending back over the ears
      const templeX = ex + s * headR * (isSafety ? 0.215 : 0.18)
      const templeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(templeX, ey + headR * 0.015, ez - headR * 0.01),
        new THREE.Vector3(templeX + s * headR * 0.02, ey + headR * 0.02, headR * 0.42),
        new THREE.Vector3(templeX + s * headR * 0.01, ey - headR * 0.03, -headR * 0.02),
      ])
      const temple = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, templeCurve, 16, headR * 0.015, 12, {
          taperStart: 0.12,
          taperEnd: 0.18,
        }),
        frameMat,
      )
      accGroup.add(temple)
    }

    // Nose bridge arch + smooth curved safety top brow guard aligned with live eye spacing
    const bridgeHalfSpan = Math.max(
      headR * 0.09,
      Math.abs(rig.eyeGroupR.position.x) - headR * 0.16,
    )
    const bridgeZ = Math.max(rig.eyeGroupL.position.z + headR * 0.06, headR * 0.965)
    const bridgeY = rig.eyeGroupL.position.y + headR * 0.02
    const bridge = new THREE.Mesh(
      trackSmoothAtelierGeo(
        tracker,
        new THREE.TorusGeometry(bridgeHalfSpan, headR * 0.017, 6, 12, Math.PI * 0.85),
      ),
      frameMat,
    )
    bridge.position.set(0, bridgeY, bridgeZ)
    bridge.rotation.z = Math.PI * 0.08
    accGroup.add(bridge)

    if (isSafety) {
      const browSpanX = Math.abs(rig.eyeGroupR.position.x) + headR * 0.22
      const browCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-browSpanX, bridgeY + headR * 0.145, bridgeZ - headR * 0.055),
        new THREE.Vector3(0, bridgeY + headR * 0.16, bridgeZ + headR * 0.008),
        new THREE.Vector3(browSpanX, bridgeY + headR * 0.145, bridgeZ - headR * 0.055),
      ])
      const browBar = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, browCurve, 24, headR * 0.024, 14, {
          taperStart: 0.16,
          taperEnd: 0.16,
          scaleY: 0.72,
          scaleZ: 1.35,
        }),
        frameMat,
      )
      accGroup.add(browBar)
    }
  }

  // 3. Facial Hair (`mustache`, `wispy_beard`)
  const facialHair = spec.face.facialHair ?? 'none'
  if (facialHair !== 'none') {
    const beardMat = makeStudioRoleGouacheMat(tracker, spec.hairColor, 0.88, {
      materialRole: 'hair',
    })

    // Upper-lip sculpted twin-wing mustache on `headPivot` with smooth tapered tips
    for (const s of [-1, 1] as const) {
      const wingCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * headR * 0.015, -headR * 0.16, headR * 0.945),
        new THREE.Vector3(s * headR * 0.14, -headR * 0.19, headR * 0.91),
        new THREE.Vector3(s * headR * 0.26, -headR * 0.24, headR * 0.825),
      ])
      const wing = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, wingCurve, 16, headR * 0.044, 14, {
          taperStart: 0.22,
          taperEnd: 0.55,
        }),
        beardMat,
      )
      accGroup.add(wing)
    }

    if (facialHair === 'wispy_beard') {
      // Seamless single C2 curved teardrop Studio Ghibli elder beard lock on `jawGroup`
      const beardGroup = new THREE.Group()
      beardGroup.name = 'atelierBeard_wispy'
      const jawWorldOffset = rig.jawGroup.position
      const beardCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -headR * 0.4 - jawWorldOffset.y, headR * 0.81 - jawWorldOffset.z),
        new THREE.Vector3(0, -headR * 0.62 - jawWorldOffset.y, headR * 0.83 - jawWorldOffset.z),
        new THREE.Vector3(0, -headR * 0.9 - jawWorldOffset.y, headR * 0.86 - jawWorldOffset.z),
      ])
      const beardLock = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, beardCurve, 22, headR * 0.145, 20, {
          taperStart: 0.28,
          taperEnd: 0.62,
          scaleX: 1.12,
          scaleZ: 0.72,
        }),
        beardMat,
      )
      beardGroup.add(beardLock)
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

  const basketGeo = createSmoothC2LatheGeo(
    tracker,
    [
      [0, -0.11 * H],
      [0.068 * H, -0.1 * H],
      [0.092 * H, 0.03 * H],
      [0.126 * H, 0.19 * H],
    ],
    34,
    3,
  )
  const basket = new THREE.Mesh(basketGeo, guiMat)
  basket.position.set(0, 0, -0.065 * H)
  basket.rotation.x = -0.08
  basket.castShadow = true
  guiGroup.add(basket)

  const rim = new THREE.Mesh(
    trackSmoothAtelierGeo(tracker, new THREE.TorusGeometry(0.126 * H, 0.011 * H, 7, 18)),
    rattanMat,
  )
  rim.rotation.x = Math.PI * 0.5 - 0.08
  rim.position.set(0, 0.188 * H, -0.08 * H)
  guiGroup.add(rim)

  for (let b = 0; b < 6; b++) {
    const ang = (b / 5) * TWO_PI
    const r = b === 0 ? 0 : 0.056 * H
    const px = Math.cos(ang) * r
    const py = 0.186 * H + (b === 0 ? 0.02 * H : 0)
    const pz = -0.078 * H + Math.sin(ang) * r
    const puff = new THREE.Mesh(
      createSoftOrganicPuffGeo(
        tracker,
        (b === 0 ? 0.064 : 0.046) * H,
        1.08,
        0.74,
        1.08,
        22,
        16,
        -px,
        0.16 * H - py,
        -0.078 * H - pz,
        0.58,
      ),
      b % 2 === 0 ? teaBudMat : teaLeafMat,
    )
    puff.position.set(px, py, pz)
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

  const primMat = makeStudioRoleGouacheMat(tracker, spec.attire.primaryColor, 0.85, {
    map: primTex,
    materialRole: 'cloth',
  })
  const secMat = makeStudioRoleGouacheMat(tracker, spec.attire.secondaryColor, 0.84, {
    map: style === 'barista_linen_apron' ? getLinenApronAndPlaidTexture() : null,
    side: THREE.DoubleSide,
    materialRole: 'cloth',
  })
  const accMat = makeStudioRoleGouacheMat(tracker, spec.attire.accentColor, 0.8, {
    side: THREE.DoubleSide,
    materialRole: 'cloth',
  })
  const trouserMat = makeStudioRoleGouacheMat(tracker, spec.attire.trouserColor, 0.86, {
    map: isIndigoVernacular ? getTayIndigoWeaveTexture() : null,
    materialRole: 'cloth',
  })
  const skinBridgeMat = makeStudioRoleGouacheMat(tracker, spec.face.skinTone, 0.82, {
    materialRole: 'skin',
  })
  const innerSleeveLinerMat = makeStudioRoleGouacheMat(
    tracker,
    darkenAtelierHex(spec.attire.primaryColor, -0.34, -0.06),
    0.9,
    { side: THREE.DoubleSide, materialRole: 'cloth' },
  )
  const innerTrouserLinerMat = makeStudioRoleGouacheMat(
    tracker,
    darkenAtelierHex(spec.attire.trouserColor, -0.32, -0.05),
    0.9,
    { side: THREE.DoubleSide, materialRole: 'cloth' },
  )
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
      36,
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
      36,
    ),
    primMat,
  )
  thoracicMesh.castShadow = true
  thoracicBodice.add(thoracicMesh)

  // Sculpted sloped raglan / trapezius shoulder-yoke mantle smoothly embracing collarbone-to-deltoid
  // aligned with the slimmed Ghibli shoulder canon so silhouettes stay graceful and light
  const yokeSpanX = rig.shoulderSpanHalfX + 0.022 * H * limbScale
  const yokeGeo = new THREE.SphereGeometry(1.0, 16, 11)
  const yPos = yokeGeo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < yPos.count; i++) {
    const ux = yPos.getX(i)
    const uy = yPos.getY(i)
    const uz = yPos.getZ(i)
    // Gentle trapezius slope: higher near base of neck (`|ux| -> 0`), sloping gracefully to deltoid tips
    const neckSlopeLift = (1.0 - Math.min(1, ux * ux)) * thoracicLen * 0.085
    yPos.setXYZ(
      i,
      ux * yokeSpanX,
      uy * thoracicLen * 0.22 + neckSlopeLift,
      uz * halfTorsoW * chestMul * depthScale * 0.92,
    )
  }
  applyCentroidNormalTransfer(yokeGeo, 0, -thoracicLen * 0.18, 0, 0.44)
  const yokeMesh = new THREE.Mesh(trackSmoothAtelierGeo(tracker, yokeGeo), primMat)
  yokeMesh.name = 'atelier_shoulderYokeMantle'
  yokeMesh.position.set(0, thoracicLen * 0.8, 0)
  yokeMesh.castShadow = true
  thoracicBodice.add(yokeMesh)

  // Smooth 36-segment stand mandarin / work-shirt collar encircling base of neck
  const collarMat =
    style === 'skipper_life_vest'
      ? accMat
      : style === 'dao_do_ceremonial_tunic'
        ? makeStudioRoleGouacheMat(tracker, '#293c5e', 0.86, {
            side: THREE.DoubleSide,
            materialRole: 'cloth',
          })
        : primMat
  const standCollar = new THREE.Mesh(
    trackSmoothAtelierGeo(
      tracker,
      new THREE.CylinderGeometry(
        rig.headR * 0.46,
        rig.headR * 0.54,
        0.032 * H,
        36,
        3,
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
    const panelMat = makeStudioRoleGouacheMat(
      tracker,
      style === 'dao_shaman_ritual_robe' ? '#e5d6b6' : spec.attire.primaryColor,
      0.85,
      { map: panelTex, side: THREE.DoubleSide, materialRole: 'cloth' },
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

  // Conformal 36-segment waist sash (`thắt lưng lụa`) or utility belt on `lumbarGroup`
  const beltIsLeather =
    style === 'hv_grid_coveralls' ||
    style === 'evn_inspector_vest' ||
    style === 'school_scarf_uniform'
  const sashHeight = isLongSplitTunic ? 0.064 * H : 0.036 * H
  const beltRx = halfTorsoW * 0.93 * waistMul * 1.02
  const beltRz = beltRx * depthScale * 1.02
  const sashBand = new THREE.Mesh(
    createConformalBodiceBandGeo(
      tracker,
      lumbarLen * 0.28,
      sashHeight,
      halfTorsoW * 0.94 * waistMul * 1.02,
      halfTorsoW * 0.91 * waistMul * 1.02,
      depthScale * 1.04,
      36,
    ),
    beltIsLeather ? leatherMat : secMat,
  )
  lumbarBodice.add(sashBand)

  if (beltIsLeather) {
    // Contoured beveled brass belt buckle flush on waist belt (replacing raw BoxGeometry!)
    const buckle = new THREE.Mesh(
      createCurvedTorsoPatchGeo(tracker, {
        width: 0.038 * H,
        height: 0.036 * H,
        thickness: 0.008 * H,
        torsoRadiusX: beltRx,
        torsoRadiusZ: beltRz,
        centerTheta: 0,
        squareness: 0.44,
        bevelSharpness: 2.3,
        uSegs: 22,
        vSegs: 16,
      }),
      brassMat,
    )
    buckle.position.y = lumbarLen * 0.28
    lumbarBodice.add(buckle)
  }

  if (isLongSplitTunic || style === 'river_fisher_shirt' || style === 'barista_linen_apron') {
    const sashTailPivot = new THREE.Group()
    sashTailPivot.name = 'atelier_sashTailPivot'
    const isRearBow = style === 'barista_linen_apron' || style === 'tay_cham_indigo_tunic'
    const isFrontStreamers = style === 'dao_shaman_ritual_robe'

    const makeDrapedSashRibbonGeo = (w: number, len: number, curveZ: number): THREE.BufferGeometry => {
      const g = new THREE.PlaneGeometry(w, len, 6, 14)
      const p = g.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) {
        const v = 0.5 - p.getY(i) / len // 0 .. 1
        p.setZ(i, Math.sin(v * Math.PI * 0.9) * curveZ)
      }
      g.computeVertexNormals()
      return trackSmoothAtelierGeo(tracker, g)
    }

    if (isFrontStreamers) {
      // `Thầy Tào` multi-colored embroidered ritual streamers (`dải phướn`, `ref_04.jpg`)
      sashTailPivot.position.set(0, lumbarLen * 0.22, halfTorsoW * depthScale * 0.98)
      const streamerCols = ['#e2b454', '#c63f34', '#4a6b8c', '#d8a648', '#c63f34', '#e2b454']
      const streamerGeo = makeDrapedSashRibbonGeo(0.028 * H, 0.27 * H, 0.01 * H)
      for (let st = 0; st < streamerCols.length; st++) {
        const sx = (st - 2.5) * 0.036 * H
        const streamer = new THREE.Mesh(
          streamerGeo,
          makeStudioRoleGouacheMat(tracker, streamerCols[st], 0.84, {
            side: THREE.DoubleSide,
            materialRole: 'cloth',
          }),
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
        createSoftOrganicPuffGeo(tracker, 0.024 * H, 1.35, 0.9, 0.85, 22, 16),
        secMat,
      )
      sashTailPivot.add(knot)
      const tailGeo = makeDrapedSashRibbonGeo(0.038 * H, 0.21 * H, -0.01 * H)
      for (let r = 0; r < 2; r++) {
        const tail = new THREE.Mesh(tailGeo, secMat)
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
      trackSmoothAtelierGeo(
        tracker,
        new THREE.TorusGeometry(0.066 * H, 0.0075 * H, 7, 18, Math.PI * 1.72),
      ),
      silverMat,
    )
    torqueRing.rotation.set(Math.PI * 0.56, 0, -Math.PI * 0.36)
    torquePivot.add(torqueRing)
    const lotusTipGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.SphereGeometry(0.011 * H, 16, 12),
    )
    for (const s of [-1, 1] as const) {
      const lotusTip = new THREE.Mesh(lotusTipGeo, silverMat)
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
      createSmoothTaperedTubeGeo(tracker, placketCurve, 24, 0.0048 * H, 12, {
        taperStart: 0.12,
        taperEnd: 0.12,
      }),
      makeStudioGouacheMat(tracker, '#19263c', 0.88),
    )
    thoracicBodice.add(placketPipe)

    const brassBtnGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.SphereGeometry(0.0068 * H, 16, 12),
    )
    for (let b = 0; b < 5; b++) {
      const pt = placketCurve.getPoint(0.08 + b * 0.21)
      const brassBtn = new THREE.Mesh(brassBtnGeo, brassMat)
      brassBtn.position.set(pt.x + 0.003 * H, pt.y, pt.z + 0.004 * H)
      thoracicBodice.add(brassBtn)
    }

    // 3. Swinging `Xà tích` silver hip chain + C2 bottle gourd (`hồ lô`) & smooth fish charm
    const zWaist = halfTorsoW * waistMul * depthScale
    const chainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(halfTorsoW * 0.82 * waistMul, lumbarLen * 0.28, zWaist * 0.35),
      new THREE.Vector3(halfTorsoW * 0.98 * waistMul, -0.04 * H, 0.02 * H),
      new THREE.Vector3(halfTorsoW * 0.84 * waistMul, -0.13 * H, -zWaist * 0.32),
    ])
    const xaTich = new THREE.Mesh(
      createSmoothTaperedTubeGeo(tracker, chainCurve, 24, 0.0052 * H, 12, {
        taperStart: 0.1,
        taperEnd: 0.1,
      }),
      silverMat,
    )
    lumbarBodice.add(xaTich)

    const charmDropPt = chainCurve.getPoint(0.55)
    const gourdGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [0, -0.016 * H],
        [0.011 * H, -0.009 * H],
        [0.005 * H, -0.001 * H],
        [0.008 * H, 0.006 * H],
        [0, 0.013 * H],
      ],
      22,
      2,
    )
    const gourdCharm = new THREE.Mesh(gourdGeo, silverMat)
    gourdCharm.position.set(
      charmDropPt.x + 0.006 * H,
      charmDropPt.y - 0.016 * H,
      charmDropPt.z + 0.01 * H,
    )
    const fishCharmGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [0, -0.014 * H],
        [0.005 * H, -0.01 * H],
        [0.0085 * H, 0],
        [0.005 * H, 0.009 * H],
        [0, 0.013 * H],
      ],
      20,
      2,
      0.46,
    )
    const fishCharm = new THREE.Mesh(fishCharmGeo, silverMat)
    fishCharm.position.set(
      charmDropPt.x + 0.008 * H,
      charmDropPt.y - 0.032 * H,
      charmDropPt.z - 0.014 * H,
    )
    lumbarBodice.add(gourdCharm, fishCharm)

    if (style === 'shan_tea_harvester_tunic' && spec.heldProp !== 'shan_tea_gui_basket') {
      addCompactHarvesterBackGui(rig, tracker)
    }
  } else if (style === 'dao_do_ceremonial_tunic') {
    // Red Dao cross-stitch lapels + 18 plush crimson wool pom-poms (`>= 20x16` segs) +
    // 7 thin beveled embossed silver `nẹp bạc` medallions seated flush on chest (`ZERO BoxGeometry`!)
    const brocadeMat = makeStudioRoleGouacheMat(tracker, '#f4ecdc', 0.82, {
      map: getRedDaoBrocadeTexture(),
      side: THREE.DoubleSide,
      materialRole: 'cloth',
    })
    cuffMatOverride = brocadeMat
    const pomMat = makeStudioRoleGouacheMat(tracker, '#d12222', 0.91, { materialRole: 'cloth' })
    const zFront = halfTorsoW * chestMul * depthScale
    const pomGeo = createPlushWoolPomGeo(tracker, 0.0162 * H, 20, 16)
    const silverBeadGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.SphereGeometry(0.0056 * H, 16, 12),
    )

    for (const s of [-1, 1] as const) {
      const lapelCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.05 * H, thoracicLen * 0.98, zFront * 0.56),
        new THREE.Vector3(s * 0.046 * H, thoracicLen * 0.48, zFront * 1.015),
        new THREE.Vector3(s * 0.038 * H, -lumbarLen * 0.52, zFront * 0.93),
      ])
      const lapel = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, lapelCurve, 28, 0.022 * H, 18, {
          taperStart: 0.14,
          taperEnd: 0.14,
          scaleX: 1.16,
          scaleZ: 0.36,
        }),
        brocadeMat,
      )
      thoracicBodice.add(lapel)

      // 9 plush 3D crimson wool pom-poms (`20x16` segs) + silver spacer beads per lapel = 18 pom-poms
      for (let p = 0; p < 9; p++) {
        const t = p / 8
        const pt = lapelCurve.getPoint(t)
        const pom = new THREE.Mesh(pomGeo, pomMat)
        pom.position.set(pt.x + s * 0.023 * H, pt.y, pt.z + 0.008 * H)
        thoracicBodice.add(pom)

        if (p < 8) {
          const midPt = lapelCurve.getPoint(t + 0.0625)
          const silverBead = new THREE.Mesh(silverBeadGeo, silverMat)
          silverBead.position.set(midPt.x + s * 0.022 * H, midPt.y, midPt.z + 0.007 * H)
          thoracicBodice.add(silverBead)
        }
      }
    }

    // 7 thin beveled embossed silver `nẹp bạc` medallions curved flush onto the front bodice contour
    const torquePivot = new THREE.Group()
    torquePivot.name = 'atelier_necklaceTorquePivot'
    thoracicBodice.add(torquePivot)
    rig.necklaceTorquePivot = torquePivot

    const evalDaoFrontBodiceZ = (yInThoracic: number): number => {
      if (yInThoracic >= 0) {
        const u = Math.min(1, yInThoracic / Math.max(1e-4, thoracicLen))
        const rMul =
          u < 0.54
            ? 0.95 + 0.09 * Math.sin((u / 0.54) * Math.PI * 0.5)
            : 1.04 - 0.08 * Math.pow((u - 0.54) / 0.46, 1.4)
        return halfTorsoW * chestMul * rMul * depthScale
      }
      const uL = Math.max(0, Math.min(1, (yInThoracic + lumbarLen) / Math.max(1e-4, lumbarLen)))
      const rLumbar =
        halfTorsoW * (0.9 * waistMul + (0.95 * chestMul - 0.9 * waistMul) * Math.pow(uL, 1.2))
      // Account slightly for waist sash band around `lumbarLen * 0.28` (`yInThoracic = -0.72 * lumbarLen`)
      const sashBump =
        Math.exp(-Math.pow((yInThoracic + lumbarLen * 0.72) / (0.045 * H), 2)) * 0.006 * H
      return rLumbar * depthScale + sashBump
    }

    const bossGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.SphereGeometry(0.0076 * H, 8, 6),
    )

    for (let c = 0; c < 7; c++) {
      const cy = thoracicLen * 0.78 - c * (thoracicLen + lumbarLen * 0.48) * 0.145
      const cz = evalDaoFrontBodiceZ(cy)
      const slopeZ = (evalDaoFrontBodiceZ(cy + 0.012 * H) - evalDaoFrontBodiceZ(cy - 0.012 * H)) / (0.024 * H)
      const claspMedallion = new THREE.Mesh(
        createCurvedTorsoPatchGeo(tracker, {
          width: 0.036 * H,
          height: 0.025 * H,
          thickness: 0.004 * H,
          torsoRadiusX: halfTorsoW * chestMul,
          torsoRadiusZ: cz,
          centerTheta: 0,
          pitchSlopeZPerY: slopeZ,
          squareness: 0.48,
          bevelSharpness: 2.5,
          uSegs: 24,
          vSegs: 16,
        }),
        silverMat,
      )
      claspMedallion.position.y = cy

      const boss = new THREE.Mesh(bossGeo, silverMat)
      boss.scale.set(1.0, 1.0, 0.34)
      boss.position.set(0, cy, cz + 0.0042 * H)
      torquePivot.add(claspMedallion, boss)
    }

    // Conformal curved rear upper-back `ấn hậu` brocade seal patch (`180°` turntable view)
    const anHauPatch = new THREE.Mesh(
      createCurvedTorsoPatchGeo(tracker, {
        width: 0.108 * H,
        height: 0.108 * H,
        thickness: 0.0032 * H,
        torsoRadiusX: halfTorsoW * 1.02 * chestMul,
        torsoRadiusZ: zFront * 1.02,
        centerTheta: Math.PI,
        squareness: 0.5,
        bevelSharpness: 2.6,
        uSegs: 24,
        vSegs: 18,
      }),
      brocadeMat,
    )
    anHauPatch.position.y = thoracicLen * 0.56
    thoracicBodice.add(anHauPatch)

    // Smooth woven sage-indigo cross-body strap + contoured rounded brocade hip satchel (`ZERO BoxGeometry`!)
    const strapCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(halfTorsoW * 0.72, thoracicLen * 0.93, -0.01 * H),
        new THREE.Vector3(halfTorsoW * 0.68, thoracicLen * 0.48, zFront * 0.88),
        new THREE.Vector3(halfTorsoW * 0.93 * waistMul, -lumbarLen * 0.42, zFront * 0.34),
        new THREE.Vector3(halfTorsoW * 0.76, thoracicLen * 0.46, -zFront * 0.84),
      ],
      true,
    )
    const crossStrap = new THREE.Mesh(
      trackSmoothAtelierGeo(tracker, new THREE.TubeGeometry(strapCurve, 18, 0.0092 * H, 7, true)),
      makeStudioGouacheMat(tracker, '#5c6b63', 0.86),
    )
    const hipSatchel = new THREE.Mesh(
      createCurvedTorsoPatchGeo(tracker, {
        width: 0.078 * H,
        height: 0.082 * H,
        thickness: 0.028 * H,
        torsoRadiusX: halfTorsoW * 0.95 * waistMul,
        torsoRadiusZ: halfTorsoW * 0.95 * waistMul * depthScale,
        centerTheta: Math.PI * 0.46,
        squareness: 0.44,
        bevelSharpness: 2.1,
        uSegs: 24,
        vSegs: 18,
      }),
      brocadeMat,
    )
    hipSatchel.position.y = -lumbarLen * 0.46
    thoracicBodice.add(crossStrap, hipSatchel)
  } else if (style === 'dao_shaman_ritual_robe') {
    // `Thầy Tào` 38-segment C2 torso-conforming curved tapestry vestment over-robe (`ref_04.jpg`)
    const tapestryMat = makeStudioGouacheMat(tracker, '#efe3c6', 0.82, {
      map: getRitualRobeTapestryTexture(),
      side: THREE.DoubleSide,
    })
    cuffMatOverride = tapestryMat

    const makeTapestryShellGeo = (
      segH: number,
      rBot: number,
      rMid: number,
      rTop: number,
      vStart: number,
      vEnd: number,
    ): THREE.BufferGeometry => {
      const pts = sampleMonotoneSmoothLatheProfile(
        [
          [rBot, -segH * 0.03],
          [rBot * 0.45 + rMid * 0.55, segH * 0.24],
          [rMid, segH * 0.5],
          [rMid * 0.4 + rTop * 0.6, segH * 0.78],
          [rTop, segH * 0.95],
          [rTop * 0.72, segH * 1.01],
        ],
        3,
      )
      // phiStart = -PI/2 starts at -X so u=0.25 (+Z front) & u=0.75 (-Z back) hit mandala center u=0.5!
      const geo = new THREE.LatheGeometry(pts, 18, -Math.PI * 0.5, TWO_PI)
      geo.scale(1.0, 1.0, depthScale * 1.04)
      const uv = geo.attributes.uv as THREE.BufferAttribute
      for (let i = 0; i < uv.count; i++) {
        const uRaw = uv.getX(i)
        const vRaw = uv.getY(i)
        uv.setXY(i, uRaw * 2.0, vStart + vRaw * (vEnd - vStart))
      }
      uv.needsUpdate = true
      geo.computeVertexNormals()
      return trackSmoothAtelierGeo(tracker, geo)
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

    // Smooth crimson & gold ceremonial V-yoke collar piping hugging the curved chest
    const zFront = halfTorsoW * chestMul * depthScale * 1.05
    const collarTrimMat = makeStudioGouacheMat(tracker, '#b8322a', 0.84)
    for (const s of [-1, 1] as const) {
      const vCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * rig.headR * 0.48, thoracicLen * 0.99, zFront * 0.42),
        new THREE.Vector3(s * 0.036 * H, thoracicLen * 0.72, zFront * 0.98),
        new THREE.Vector3(0, thoracicLen * 0.52, zFront * 1.03),
      ])
      const vTrim = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, vCurve, 20, 0.0085 * H, 14, {
          taperStart: 0.16,
          taperEnd: 0.18,
        }),
        collarTrimMat,
      )
      thoracicBodice.add(vTrim)
    }
  } else if (style === 'evn_inspector_vest') {
    // EVN hi-vis safety vest with 36-seg C2 bodice, conformal stripes & torso-hugging rounded pouches/ID/radio
    const vestH = thoracicLen * 0.95
    const vestRBot = halfTorsoW * 1.01 * chestMul
    const vestRMid = halfTorsoW * 1.06 * chestMul
    const vestRTop = halfTorsoW * 0.84 * chestMul
    const vestDepth = depthScale * 1.04

    const vestMesh = new THREE.Mesh(
      createAxialGarmentBodiceGeo(
        tracker,
        vestH,
        vestRBot,
        vestRMid,
        vestRTop,
        vestDepth,
        false,
        36,
      ),
      secMat,
    )
    thoracicBodice.add(vestMesh)

    const evalVestRadius = (y: number): number => {
      const t = Math.max(0, Math.min(1, y / Math.max(1e-4, vestH)))
      return t < 0.54
        ? vestRBot + (vestRMid - vestRBot) * Math.sin((t / 0.54) * Math.PI * 0.5)
        : vestRMid + (vestRTop - vestRMid) * Math.pow((t - 0.54) / 0.46, 1.3)
    }

    // Conformal hi-vis reflective chest stripes hugging `vestMesh` seamlessly (`0` flower-pot overhang!)
    for (const sy of [thoracicLen * 0.24, thoracicLen * 0.5]) {
      const rLo = evalVestRadius(sy - 0.011 * H)
      const rHi = evalVestRadius(sy + 0.011 * H)
      const stripe = new THREE.Mesh(
        createConformalBodiceBandGeo(tracker, sy, 0.022 * H, rLo, rHi, vestDepth * 1.006, 36),
        accMat,
      )
      thoracicBodice.add(stripe)
    }

    // Contoured left breast pocket + clipped rounded silver pen + right laminated EVN ID badge + rounded radio
    const chestY = thoracicLen * 0.65
    const rChest = evalVestRadius(chestY)
    const zChest = rChest * vestDepth
    const slopeVest =
      ((evalVestRadius(chestY + 0.02 * H) - evalVestRadius(chestY - 0.02 * H)) / (0.04 * H)) *
      vestDepth

    const pocket = new THREE.Mesh(
      createCurvedTorsoPatchGeo(tracker, {
        width: 0.048 * H,
        height: 0.052 * H,
        thickness: 0.0055 * H,
        torsoRadiusX: rChest,
        torsoRadiusZ: zChest,
        centerTheta: -0.38,
        pitchSlopeZPerY: slopeVest,
        squareness: 0.46,
        uSegs: 22,
        vSegs: 16,
      }),
      makeStudioGouacheMat(tracker, darkenAtelierHex(spec.attire.secondaryColor, -0.1, 0), 0.85),
    )
    pocket.position.y = chestY

    const penGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [0, -0.024 * H],
        [0.0032 * H, -0.018 * H],
        [0.0034 * H, 0.02 * H],
        [0, 0.025 * H],
      ],
      16,
      2,
    )
    const pen = new THREE.Mesh(penGeo, silverMat)
    pen.position.set(
      Math.sin(-0.31) * (rChest + 0.005 * H),
      chestY + 0.018 * H,
      Math.cos(-0.31) * (zChest + 0.006 * H),
    )
    pen.rotation.x = slopeVest * 0.7

    const idCard = new THREE.Mesh(
      createCurvedTorsoPatchGeo(tracker, {
        width: 0.042 * H,
        height: 0.054 * H,
        thickness: 0.0042 * H,
        torsoRadiusX: rChest,
        torsoRadiusZ: zChest,
        centerTheta: 0.38,
        pitchSlopeZPerY: slopeVest,
        squareness: 0.48,
        uSegs: 22,
        vSegs: 16,
      }),
      makeStudioGouacheMat(tracker, '#f4efe2', 0.8),
    )
    idCard.position.y = chestY

    const idHeader = new THREE.Mesh(
      createCurvedTorsoPatchGeo(tracker, {
        width: 0.041 * H,
        height: 0.014 * H,
        thickness: 0.0048 * H,
        torsoRadiusX: rChest,
        torsoRadiusZ: zChest,
        centerTheta: 0.38,
        pitchSlopeZPerY: slopeVest,
        squareness: 0.48,
        uSegs: 20,
        vSegs: 12,
      }),
      makeStudioGouacheMat(tracker, '#2b5f9e', 0.8),
    )
    idHeader.position.y = chestY + 0.019 * H

    // Rounded contoured shoulder walkie-talkie handset + smooth tapered flexible antenna (`ZERO BoxGeometry`!)
    const radioY = thoracicLen * 0.81
    const rRadio = evalVestRadius(radioY)
    const zRadio = rRadio * vestDepth
    const radioGroup = new THREE.Group()
    radioGroup.position.set(
      Math.sin(-0.46) * (rRadio + 0.008 * H),
      radioY,
      Math.cos(-0.46) * (zRadio + 0.008 * H),
    )
    radioGroup.rotation.set(-0.22, -0.36, 0.08)

    const radioBody = new THREE.Mesh(
      createRoundedCushionGeo(tracker, 0.027 * H, 0.044 * H, 0.016 * H, 0.42, 2.2, 22, 16),
      makeStudioGouacheMat(tracker, '#2a303a', 0.82),
    )
    const antennaGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [0.0036 * H, 0],
        [0.0026 * H, 0.042 * H],
        [0.0022 * H, 0.052 * H],
        [0, 0.056 * H],
      ],
      16,
      2,
    )
    const antenna = new THREE.Mesh(
      antennaGeo,
      makeStudioGouacheMat(tracker, '#20242c', 0.84),
    )
    antenna.position.set(-0.006 * H, 0.02 * H, 0)
    radioGroup.add(radioBody, antenna)

    thoracicBodice.add(pocket, pen, idCard, idHeader, radioGroup)
  } else if (style === 'hv_grid_coveralls') {
    // 220kV switchyard insulated coveralls with curved front zip seam, conformal hi-vis band & rounded hip holster
    const zChest = halfTorsoW * chestMul * depthScale
    const zipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, thoracicLen * 0.96, zChest * 0.95),
      new THREE.Vector3(0, thoracicLen * 0.52, zChest * 1.045),
      new THREE.Vector3(0, 0.0, zChest * 0.955),
      new THREE.Vector3(0, -lumbarLen * 0.68, halfTorsoW * 0.9 * waistMul * depthScale),
    ])
    const zipPlacket = new THREE.Mesh(
      createSmoothTaperedTubeGeo(tracker, zipCurve, 26, 0.01 * H, 14, {
        taperStart: 0.1,
        taperEnd: 0.1,
        scaleX: 1.15,
        scaleZ: 0.42,
      }),
      makeStudioGouacheMat(tracker, '#2d3a48', 0.85),
    )

    const chestChevron = new THREE.Mesh(
      createConformalBodiceBandGeo(
        tracker,
        thoracicLen * 0.6,
        0.024 * H,
        halfTorsoW * 1.035 * chestMul,
        halfTorsoW * 1.02 * chestMul,
        depthScale * 1.01,
        36,
      ),
      accMat,
    )
    thoracicBodice.add(zipPlacket, chestChevron)

    // Contoured rounded leather electrician's hip tool pouch + soft buttoned flap (`ZERO BoxGeometry`!)
    const hipRx = halfTorsoW * 0.93 * waistMul
    const hipRz = hipRx * depthScale
    const pouch = new THREE.Mesh(
      createCurvedTorsoPatchGeo(tracker, {
        width: 0.072 * H,
        height: 0.076 * H,
        thickness: 0.032 * H,
        torsoRadiusX: hipRx,
        torsoRadiusZ: hipRz,
        centerTheta: Math.PI * 0.44,
        squareness: 0.42,
        bevelSharpness: 2.0,
        uSegs: 24,
        vSegs: 18,
      }),
      leatherMat,
    )
    pouch.position.y = lumbarLen * 0.14
    const pouchFlap = new THREE.Mesh(
      createCurvedTorsoPatchGeo(tracker, {
        width: 0.074 * H,
        height: 0.028 * H,
        thickness: 0.035 * H,
        torsoRadiusX: hipRx,
        torsoRadiusZ: hipRz,
        centerTheta: Math.PI * 0.44,
        squareness: 0.38,
        bevelSharpness: 2.0,
        uSegs: 22,
        vSegs: 14,
      }),
      makeStudioGouacheMat(tracker, darkenAtelierHex('#593b25', -0.06, 0), 0.84),
    )
    pouchFlap.position.y = lumbarLen * 0.14 + 0.024 * H
    lumbarBodice.add(pouch, pouchFlap)
  } else if (style === 'barista_linen_apron') {
    shortRolledSleeves = true
    // Torso-conforming doubly-curved cylindrical-shell linen chest bib (replacing flat BoxGeometry!)
    const bibRBot = halfTorsoW * 0.96 * chestMul
    const bibRMid = halfTorsoW * 1.05 * chestMul
    const bibRTop = halfTorsoW * 0.97 * chestMul
    const bib = new THREE.Mesh(
      createCurvedApronBibShellGeo(
        tracker,
        thoracicLen * 0.02,
        thoracicLen * 0.74,
        bibRBot,
        bibRMid,
        bibRTop,
        depthScale,
        0.64,
        0.46,
        0.0052 * H,
      ),
      secMat,
    )

    // Continuous 3D curved halter neck strap looping seamlessly from upper bib corners around neck
    const topBibX = Math.sin(0.42) * bibRTop * 1.01
    const topBibZ = Math.cos(0.42) * bibRTop * depthScale * 1.02
    const halterCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-topBibX, thoracicLen * 0.72, topBibZ),
      new THREE.Vector3(-rig.headR * 0.54, thoracicLen * 0.96, 0.01 * H),
      new THREE.Vector3(0, thoracicLen * 1.0, -rig.headR * 0.52),
      new THREE.Vector3(rig.headR * 0.54, thoracicLen * 0.96, 0.01 * H),
      new THREE.Vector3(topBibX, thoracicLen * 0.72, topBibZ),
    ])
    const neckStrap = new THREE.Mesh(
      createSmoothTaperedTubeGeo(tracker, halterCurve, 32, 0.0075 * H, 14, {
        taperStart: 0.12,
        taperEnd: 0.12,
        scaleZ: 0.75,
      }),
      secMat,
    )
    thoracicBodice.add(bib, neckStrap)

    const skirtTopHalfW = halfTorsoW * 0.84
    const skirtBotHalfW = halfTorsoW * 0.98
    const skirtLen = 0.235 * H
    const skirtCurveZ = halfTorsoW * depthScale * 0.99

    const apronSkirt = new THREE.Mesh(
      createSplitSkirtFlapGeo(
        tracker,
        skirtTopHalfW,
        skirtBotHalfW,
        skirtLen,
        skirtCurveZ,
        1,
        0.54,
      ),
      secMat,
    )
    apronSkirt.position.set(0, lumbarLen * 0.24, 0.012 * H)

    // Conformal curved cloth patch pocket laminated directly onto `apronSkirt` (`ZERO BoxGeometry`!)
    const apronPocket = new THREE.Mesh(
      createConformalSkirtPocketGeo(
        tracker,
        skirtTopHalfW,
        skirtBotHalfW,
        skirtLen,
        skirtCurveZ,
        0.52,
        0.22,
        0.54,
        0.0055 * H,
      ),
      accMat,
    )
    apronPocket.position.set(0, lumbarLen * 0.24, 0.014 * H)

    // Tucked rounded-corner café order pad peeking above pocket rim
    const padNotes = new THREE.Mesh(
      createRoundedCushionGeo(tracker, 0.038 * H, 0.042 * H, 0.0045 * H, 0.44, 2.2, 18, 14),
      makeStudioGouacheMat(tracker, '#f6f1e4', 0.82),
    )
    padNotes.position.set(
      0.018 * H,
      lumbarLen * 0.24 - skirtLen * 0.2,
      skirtCurveZ * 1.04 + 0.016 * H,
    )
    padNotes.rotation.z = -0.08
    lumbarBodice.add(apronSkirt, apronPocket, padNotes)
  } else if (style === 'river_fisher_shirt') {
    shortRolledSleeves = true
    // Extend traditional `Áo bà ba` / river-fisher shirt hem cleanly below the belt & pelvis line
    // to close any bare-belly/waistline gap across stride, casting, and seated postures
    const fisherHemH = 0.115 * H
    const fisherHemMesh = new THREE.Mesh(
      createAxialGarmentBodiceGeo(
        tracker,
        fisherHemH,
        halfTorsoW * 1.03 * waistMul,
        halfTorsoW * 0.99 * waistMul,
        halfTorsoW * 0.95 * waistMul,
        depthScale * 1.04,
        false,
        36,
      ),
      primMat,
    )
    fisherHemMesh.name = 'atelier_riverFisherShirtHem'
    fisherHemMesh.position.y = -0.072 * H
    fisherHemMesh.castShadow = true
    lumbarBodice.add(fisherHemMesh)

    // Traditional knotted cloth `cúc vải` frog-toggle closures flush on front chest (`ZERO BoxGeometry`!)
    const knotGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.SphereGeometry(0.0058 * H, 14, 10),
    )
    for (let f = 0; f < 4; f++) {
      const fy = thoracicLen * (0.82 - f * 0.2)
      const u = fy / Math.max(1e-4, thoracicLen)
      const rMul =
        u < 0.54
          ? 0.95 + 0.09 * Math.sin((u / 0.54) * Math.PI * 0.5)
          : 1.04 - 0.08 * Math.pow((u - 0.54) / 0.46, 1.4)
      const fz = halfTorsoW * chestMul * rMul * depthScale * 1.01
      const frogCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.016 * H, fy, fz * 0.985),
        new THREE.Vector3(0, fy + 0.002 * H, fz + 0.003 * H),
        new THREE.Vector3(0.016 * H, fy, fz * 0.985),
      ])
      const frogLoop = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, frogCurve, 14, 0.0038 * H, 12, {
          taperStart: 0.22,
          taperEnd: 0.22,
        }),
        secMat,
      )
      const frogKnot = new THREE.Mesh(knotGeo, secMat)
      frogKnot.position.set(0.004 * H, fy, fz + 0.004 * H)
      thoracicBodice.add(frogLoop, frogKnot)
    }
  } else if (style === 'skipper_life_vest') {
    shortRolledSleeves = true
    // Smooth 3-chamber quilted wraparound buoyancy PFD hugging ribcage (`ZERO` boxy foam bricks!)
    const vestH = thoracicLen * 0.94
    const vestMesh = new THREE.Mesh(
      createSkipperBuoyancyVestGeo(tracker, vestH, halfTorsoW, chestMul, depthScale),
      secMat,
    )
    thoracicBodice.add(vestMesh)

    const strapMat = makeStudioGouacheMat(tracker, '#252b36', 0.85)
    const baseRx = halfTorsoW * chestMul
    for (const frac of [0.31, 0.63]) {
      const sy = vestH * frac
      const sil =
        frac < 0.55
          ? 1.04 + 0.08 * Math.sin((frac / 0.55) * Math.PI * 0.5)
          : 1.12 - 0.18 * Math.pow((frac - 0.55) / 0.45, 1.45)
      const rChannel = baseRx * (sil + 0.012)
      const zChannel = rChannel * depthScale * 1.08

      const strap = new THREE.Mesh(
        createConformalBodiceBandGeo(
          tracker,
          sy,
          0.019 * H,
          rChannel,
          rChannel,
          depthScale * 1.085,
          38,
        ),
        strapMat,
      )
      const buckle = new THREE.Mesh(
        createCurvedTorsoPatchGeo(tracker, {
          width: 0.032 * H,
          height: 0.024 * H,
          thickness: 0.0065 * H,
          torsoRadiusX: rChannel,
          torsoRadiusZ: zChannel,
          centerTheta: 0,
          squareness: 0.42,
          uSegs: 20,
          vSegs: 14,
        }),
        strapMat,
      )
      buckle.position.y = sy
      thoracicBodice.add(strap, buckle)
    }

    // Lathe-turned rounded rescue pea-whistle flush on upper life-vest lobe (`ZERO BoxGeometry`!)
    const whistleGeo = createSmoothC2LatheGeo(
      tracker,
      [
        [0, -0.014 * H],
        [0.0075 * H, -0.009 * H],
        [0.0078 * H, 0.006 * H],
        [0.0045 * H, 0.013 * H],
        [0, 0.016 * H],
      ],
      22,
      2,
      0.78,
    )
    const whistle = new THREE.Mesh(
      whistleGeo,
      makeStudioGouacheMat(tracker, '#efb83c', 0.78),
    )
    const rWhistle = baseRx * 1.07
    whistle.position.set(
      Math.sin(0.38) * rWhistle,
      vestH * 0.78,
      Math.cos(0.38) * rWhistle * depthScale * 1.09 + 0.004 * H,
    )
    whistle.rotation.z = -0.14
    thoracicBodice.add(whistle)
  } else if (style === 'plein_air_smock') {
    shortRolledSleeves = true
    const zChest = halfTorsoW * chestMul * depthScale
    // Loose draped neckerchief + front knot + curved smock hem + conformal kangaroo pocket
    const neckerchief = new THREE.Mesh(
      trackSmoothAtelierGeo(tracker, new THREE.TorusGeometry(0.068 * H, 0.018 * H, 7, 16)),
      secMat,
    )
    neckerchief.rotation.x = Math.PI * 0.52
    neckerchief.position.set(0, thoracicLen * 0.92, 0.012 * H)
    const scarfKnot = new THREE.Mesh(
      createSoftOrganicPuffGeo(tracker, 0.019 * H, 1.15, 0.95, 0.85, 20, 14),
      secMat,
    )
    scarfKnot.position.set(0.018 * H, thoracicLen * 0.83, zChest * 0.88)
    thoracicBodice.add(neckerchief, scarfKnot)

    const smockTopW = halfTorsoW * 0.84
    const smockBotW = halfTorsoW * 0.98
    const smockLen = 0.155 * H
    const smockCurveZ = halfTorsoW * depthScale * 0.98

    const smockFlap = new THREE.Mesh(
      createSplitSkirtFlapGeo(tracker, smockTopW, smockBotW, smockLen, smockCurveZ, 1),
      primMat,
    )
    smockFlap.position.set(0, lumbarLen * 0.24, 0.01 * H)

    const pocket = new THREE.Mesh(
      createConformalSkirtPocketGeo(
        tracker,
        smockTopW,
        smockBotW,
        smockLen,
        smockCurveZ,
        0.56,
        0.16,
        0.58,
        0.006 * H,
      ),
      makeStudioGouacheMat(tracker, darkenAtelierHex(spec.attire.primaryColor, -0.06, 0), 0.85),
    )
    pocket.position.set(0, lumbarLen * 0.24, 0.011 * H)
    lumbarBodice.add(smockFlap, pocket)

    // Smooth Kazuo Oga gouache paint dabs on smock pocket
    const dabCols = ['#2f6ea6', '#d84a38', '#e6b848', '#4f7942']
    const dabGeo = trackSmoothAtelierGeo(
      tracker,
      new THREE.SphereGeometry(0.0082 * H, 16, 12),
    )
    for (let d = 0; d < dabCols.length; d++) {
      const uDab = (d - 1.5) * 0.22
      const vDab = 0.34 + (d % 2) * 0.08
      const halfW = smockTopW + (smockBotW - smockTopW) * Math.pow(vDab, 0.84)
      const archZ = Math.cos(uDab * Math.PI * 0.45) * smockCurveZ * (1.0 + vDab * 0.2)
      const dab = new THREE.Mesh(dabGeo, makeStudioGouacheMat(tracker, dabCols[d], 0.82))
      dab.scale.set(1.2, 0.9, 0.28)
      dab.position.set(
        uDab * halfW,
        lumbarLen * 0.24 - vDab * smockLen,
        0.011 * H + archZ + 0.007 * H,
      )
      lumbarBodice.add(dab)
    }
  } else if (style === 'school_scarf_uniform') {
    shortRolledSleeves = true
    // Crisp white student shirt + smoothly draped crimson pioneer scarf (`khăn quàng đỏ`, zero low-poly cones!)
    const scarfMat = makeStudioGouacheMat(tracker, '#cf2824', 0.84, { side: THREE.DoubleSide })
    const zChest = halfTorsoW * chestMul * depthScale

    const scarfRing = new THREE.Mesh(
      trackSmoothAtelierGeo(tracker, new THREE.TorusGeometry(0.066 * H, 0.016 * H, 7, 16)),
      scarfMat,
    )
    scarfRing.rotation.x = Math.PI * 0.54
    scarfRing.position.set(0, thoracicLen * 0.93, 0.01 * H)

    // Smooth curved triangular rear pioneer scarf drape hugging the upper back
    const rearTriGeo = new THREE.PlaneGeometry(1.0, 1.0, 18, 12)
    const rtPos = rearTriGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < rtPos.count; i++) {
      const u = rtPos.getX(i) * 2.0 // -1 .. +1
      const v = 0.5 - rtPos.getY(i) // 0 (collar) .. 1 (tip)
      const triW = 0.092 * H * Math.pow(1.0 - v * 0.94, 0.85)
      const ang = (u * triW) / Math.max(0.03, halfTorsoW * chestMul)
      const rBack = halfTorsoW * chestMul * (0.98 + 0.05 * Math.sin(v * Math.PI))
      rtPos.setXYZ(
        i,
        Math.sin(ang) * rBack,
        thoracicLen * 0.91 - v * 0.165 * H,
        -Math.cos(ang) * rBack * depthScale - 0.004 * H,
      )
    }
    rearTriGeo.computeVertexNormals()
    const rearTriangle = new THREE.Mesh(trackSmoothAtelierGeo(tracker, rearTriGeo), scarfMat)

    const frontKnot = new THREE.Mesh(
      createSoftOrganicPuffGeo(tracker, 0.021 * H, 1.12, 1.0, 0.86, 22, 16),
      scarfMat,
    )
    frontKnot.position.set(0, thoracicLen * 0.82, zChest * 0.92)
    thoracicBodice.add(scarfRing, rearTriangle, frontKnot)

    // Softly draped curved silk pioneer scarf tails (replacing 4-sided ConeGeometry spikes!)
    for (const s of [-1, 1] as const) {
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.008 * H, thoracicLen * 0.81, zChest * 0.94),
        new THREE.Vector3(s * 0.022 * H, thoracicLen * 0.67, zChest * 1.03),
        new THREE.Vector3(s * 0.03 * H, thoracicLen * 0.51, zChest * 1.01),
      ])
      const tail = new THREE.Mesh(
        createSmoothTaperedTubeGeo(tracker, tailCurve, 20, 0.021 * H, 18, {
          taperStart: 0.18,
          taperEnd: 0.65,
          scaleX: 1.08,
          scaleZ: 0.24,
        }),
        scarfMat,
      )
      thoracicBodice.add(tail)
    }
  }

  // --------------------------------------------------------------------------
  // D. Seamless 32-Seg Sleeves, Bare Upper-Arm Bridges & Recessed Inner Cuff Liners
  // --------------------------------------------------------------------------
  const upperSleeveLen = shortRolledSleeves ? rig.upperArmLen * 0.78 : rig.upperArmLen
  const upperSleeveBotR = 0.0405 * H * limbScale
  const upperSleeveGeo = createLatheGarmentTubeGeo(
    tracker,
    upperSleeveLen,
    0.0445 * H * limbScale,
    0.0422 * H * limbScale,
    upperSleeveBotR,
    0.95,
    shortRolledSleeves,
    32,
    shortRolledSleeves,
  )

  const cuffFlare =
    style === 'dao_do_ceremonial_tunic' || style === 'dao_shaman_ritual_robe' ? 1.32 : 1.12
  const foreSleeveGeo = !shortRolledSleeves
    ? createLatheGarmentTubeGeo(
        tracker,
        rig.forearmLen * 0.86,
        0.0402 * H * limbScale,
        0.0425 * H * limbScale * cuffFlare,
        0.0475 * H * limbScale * cuffFlare,
        0.95,
        true,
        32,
        false,
      )
    : null

  // For EVERY short/rolled sleeve:
  //  1) Smooth conformal rolled cuff trim collar
  //  2) Dark recessed inner cuff shadow liner sealing the cuff ring so sky NEVER shows through!
  //  3) Anatomical bare distal upper-arm + elbow hemisphere bridging seamlessly into `bareForearm`!
  const shortRolledTrimGeo = shortRolledSleeves
    ? createSmoothC2LatheGeo(
        tracker,
        [
          [upperSleeveBotR * 0.92, -upperSleeveLen - 0.004 * H],
          [upperSleeveBotR * 1.12, -upperSleeveLen + 0.004 * H],
          [upperSleeveBotR * 1.11, -upperSleeveLen + 0.018 * H],
          [upperSleeveBotR * 0.99, -upperSleeveLen + 0.026 * H],
        ],
        32,
        2,
        0.95,
      )
    : null

  const shortSleeveInnerLinerGeo = shortRolledSleeves
    ? createRecessedInnerCuffLinerGeo(
        tracker,
        upperSleeveBotR * 0.97,
        -upperSleeveLen - 0.002 * H,
        0.0275 * H * limbScale,
        -upperSleeveLen + 0.036 * H,
        0.95,
        32,
      )
    : null

  const bareDistalUpperArmGeo = shortRolledSleeves
    ? createBareLimbSegmentBridgeGeo(
        tracker,
        -rig.upperArmLen * 0.48,
        -rig.upperArmLen,
        0.0325 * H * limbScale,
        0.0318 * H * limbScale,
        0.031 * H * limbScale,
        0.91,
        32,
      )
    : null

  const longSleeveInnerLinerGeo = !shortRolledSleeves
    ? createRecessedInnerCuffLinerGeo(
        tracker,
        0.047 * H * limbScale * cuffFlare,
        -rig.forearmLen * 0.855,
        0.0195 * H * limbScale,
        -rig.forearmLen * 0.66,
        0.95,
        32,
      )
    : null

  for (const s of [-1, 1] as const) {
    const shGroup = new THREE.Group()
    shGroup.name = 'atelier_upperSleeve'
    // Keep `upMesh` strictly as `children[0]` for outward Lathe normal test invariant!
    const upMesh = new THREE.Mesh(upperSleeveGeo, primMat)
    upMesh.castShadow = true
    shGroup.add(upMesh)

    if (
      shortRolledSleeves &&
      shortRolledTrimGeo &&
      shortSleeveInnerLinerGeo &&
      bareDistalUpperArmGeo
    ) {
      const roll = new THREE.Mesh(
        shortRolledTrimGeo,
        style === 'skipper_life_vest' ? accMat : primMat,
      )
      const shortInnerLiner = new THREE.Mesh(shortSleeveInnerLinerGeo, innerSleeveLinerMat)
      const bareDistalArm = new THREE.Mesh(bareDistalUpperArmGeo, skinBridgeMat)
      bareDistalArm.castShadow = true
      shGroup.add(roll, shortInnerLiner, bareDistalArm)
    }

    if (style === 'hv_grid_coveralls') {
      const armBand = new THREE.Mesh(
        createConformalBodiceBandGeo(
          tracker,
          -rig.upperArmLen * 0.5,
          0.018 * H,
          0.0428 * H * limbScale,
          0.0432 * H * limbScale,
          0.955,
          32,
        ),
        accMat,
      )
      shGroup.add(armBand)
    }
    ;(s < 0 ? rig.shoulderL : rig.shoulderR).add(shGroup)

    if (!shortRolledSleeves && foreSleeveGeo && longSleeveInnerLinerGeo) {
      const elGroup = new THREE.Group()
      elGroup.name = 'atelier_foreSleeve'
      const sleeveMat = cuffMatOverride ?? primMat
      sleeveMat.side = THREE.DoubleSide
      // Keep `foreMesh` strictly as `children[0]`!
      const foreMesh = new THREE.Mesh(foreSleeveGeo, sleeveMat)
      foreMesh.castShadow = true
      elGroup.add(foreMesh)

      const innerCuffLiner = new THREE.Mesh(longSleeveInnerLinerGeo, innerSleeveLinerMat)
      elGroup.add(innerCuffLiner)

      // Tày `Áo chàm` woven royal-indigo / celadon cuff selvedge band (`ref_01.jpg`, 32 radial segs)
      if (style === 'tay_cham_indigo_tunic') {
        const selvedge = new THREE.Mesh(
          createSmoothC2LatheGeo(
            tracker,
            [
              [0.048 * H * limbScale * cuffFlare, -rig.forearmLen * 0.855],
              [0.0492 * H * limbScale * cuffFlare, -rig.forearmLen * 0.81],
              [0.0472 * H * limbScale * cuffFlare, -rig.forearmLen * 0.765],
            ],
            32,
            2,
            0.95,
          ),
          makeStudioGouacheMat(tracker, '#4a6f9e', 0.84, { side: THREE.DoubleSide }),
        )
        elGroup.add(selvedge)
      }
      ;(s < 0 ? rig.elbowL : rig.elbowR).add(elGroup)
    }
  }

  // --------------------------------------------------------------------------
  // E. Seamless 32-Seg Trousers, Wading Calf Bridge & `Xà Cạp` Leg Wraps
  // --------------------------------------------------------------------------
  const pelvisBreech = new THREE.Group()
  pelvisBreech.name = 'atelier_pelvisTrouserCap'
  const breechGeo = new THREE.SphereGeometry(1.0, 16, 11)
  const bPos = breechGeo.attributes.position as THREE.BufferAttribute
  const breechHalfX = Math.max(halfTorsoW * 0.88 * waistMul, rig.hipHalfX + 0.052 * H * limbScale)
  for (let i = 0; i < bPos.count; i++) {
    bPos.setXYZ(
      i,
      bPos.getX(i) * breechHalfX,
      bPos.getY(i) * 0.056 * H - 0.01 * H,
      bPos.getZ(i) * halfTorsoW * 0.88 * waistMul * depthScale,
    )
  }
  applyCentroidNormalTransfer(breechGeo, 0, 0.02 * H, 0, 0.42)
  const breechMesh = new THREE.Mesh(trackSmoothAtelierGeo(tracker, breechGeo), trouserMat)
  pelvisBreech.add(breechMesh)
  rig.pelvisGroup.add(pelvisBreech)

  const wideTrouserFlare =
    style === 'tay_cham_indigo_tunic' || style === 'dao_shaman_ritual_robe' ? 1.32 : 1.06
  const hasXaCapLegWraps =
    style === 'dao_do_ceremonial_tunic' || style === 'shan_tea_harvester_tunic'
  const rolledWadingCalf = style === 'river_fisher_shirt'

  const kneeJointR = 0.0485 * H * limbScale
  const thighTrouserGeo = createLatheGarmentTubeGeo(
    tracker,
    rig.thighLen,
    0.0585 * H * limbScale,
    0.0535 * H * limbScale,
    kneeJointR,
    0.96,
    false,
    32,
    false,
  )

  const calfLen = rolledWadingCalf ? rig.shinLen * 0.64 : rig.shinLen * 0.94
  const calfBotR = 0.055 * H * limbScale * (hasXaCapLegWraps ? 0.92 : wideTrouserFlare)
  const calfTrouserGeo = createLatheGarmentTubeGeo(
    tracker,
    calfLen,
    kneeJointR * 0.994,
    0.051 * H * limbScale * wideTrouserFlare,
    calfBotR,
    0.96,
    true,
    32,
    rolledWadingCalf,
  )

  const calfInnerLinerGeo = createRecessedInnerCuffLinerGeo(
    tracker,
    calfBotR * 0.97,
    -calfLen,
    rolledWadingCalf ? 0.032 * H * limbScale : 0.023 * H * limbScale,
    -calfLen + 0.038 * H,
    0.96,
    32,
  )

  const bareLowerCalfGeo = rolledWadingCalf
    ? createBareLimbSegmentBridgeGeo(
        tracker,
        -rig.shinLen * 0.46,
        -rig.shinLen,
        0.0375 * H * limbScale,
        0.0325 * H * limbScale,
        0.026 * H * limbScale,
        0.92,
        32,
      )
    : null

  const xaCapMat =
    style === 'dao_do_ceremonial_tunic'
      ? makeStudioGouacheMat(tracker, '#f2ead6', 0.83, { map: getRedDaoBrocadeTexture() })
      : makeStudioGouacheMat(tracker, '#2c3d59', 0.86, { map: getTayIndigoWeaveTexture() })

  const xaCapGeo = hasXaCapLegWraps
    ? createSmoothC2LatheGeo(
        tracker,
        [
          [0.024 * H * limbScale, -rig.shinLen * 0.93],
          [0.043 * H * limbScale, -rig.shinLen * 0.91],
          [0.047 * H * limbScale, -rig.shinLen * 0.64],
          [0.051 * H * limbScale, -rig.shinLen * 0.37],
          [0.048 * H * limbScale, -rig.shinLen * 0.34],
        ],
        32,
        3,
        0.96,
      )
    : null

  const xaCapCordGeo = hasXaCapLegWraps
    ? trackSmoothAtelierGeo(
        tracker,
        new THREE.TorusGeometry(0.051 * H * limbScale, 0.006 * H, 7, 16),
      )
    : null

  const kneePadGeo =
    style === 'hv_grid_coveralls'
      ? createRoundedCushionGeo(
          tracker,
          0.064 * H * limbScale,
          0.078 * H * limbScale,
          0.024 * H * limbScale,
          0.38,
          2.1,
          22,
          16,
        )
      : null

  for (const s of [-1, 1] as const) {
    const hipWrap = new THREE.Group()
    hipWrap.name = 'atelier_thighTrouser'
    // Keep `thighMesh` strictly as `children[0]`!
    const thighMesh = new THREE.Mesh(thighTrouserGeo, trouserMat)
    thighMesh.castShadow = true
    hipWrap.add(thighMesh)
    ;(s < 0 ? rig.hipL : rig.hipR).add(hipWrap)

    const kneeWrap = new THREE.Group()
    kneeWrap.name = 'atelier_calfTrouser'
    // Keep `calfMesh` strictly as `children[0]`!
    const calfMesh = new THREE.Mesh(calfTrouserGeo, trouserMat)
    calfMesh.castShadow = true
    kneeWrap.add(calfMesh)

    const calfInnerLiner = new THREE.Mesh(calfInnerLinerGeo, innerTrouserLinerMat)
    kneeWrap.add(calfInnerLiner)

    if (hasXaCapLegWraps && xaCapGeo && xaCapCordGeo) {
      // Smooth 32-segment highland `xà cạp` bound cloth shin wraps + crimson cord tie
      const wrapTube = new THREE.Mesh(xaCapGeo, xaCapMat)
      const cordTie = new THREE.Mesh(
        xaCapCordGeo,
        makeStudioGouacheMat(tracker, '#c82c26', 0.84),
      )
      cordTie.rotation.x = Math.PI * 0.5
      cordTie.scale.set(1.0, 0.96, 1.0)
      cordTie.position.y = -rig.shinLen * 0.39
      kneeWrap.add(wrapTube, cordTie)
    } else if (rolledWadingCalf && bareLowerCalfGeo) {
      // Bare lower-calf skin bridge smoothly connecting rolled wading cuff to `ankleSkin`!
      const bareLowerCalf = new THREE.Mesh(bareLowerCalfGeo, skinBridgeMat)
      bareLowerCalf.castShadow = true
      kneeWrap.add(bareLowerCalf)
    } else if (style === 'hv_grid_coveralls' && kneePadGeo) {
      const kneePad = new THREE.Mesh(
        kneePadGeo,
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
  const weltGeo = trackSmoothAtelierGeo(
    tracker,
    new THREE.TorusGeometry(rig.footHalfW * 0.86, 0.0045 * H, 6, 14, Math.PI * 1.15),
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
    const welt = new THREE.Mesh(weltGeo, soleWeltMat)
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
