/**
 * Na Hang V2 — Phase 2.3 local signatures, each built from the 5-sample synthesis in
 * docs/na_hang_v2_signature_references.md:
 *   Thác Mơ 3-tier cascade · Cây Còn (Lồng Tông) · Cá chép hóa rồng lantern float · Cổng Tam Quan ·
 *   Cọn nước waterwheels · Cá lăng nướng & cơm lam stall · Cổng chào QL279.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { WorldModel } from './core/worldModel.ts'
import type { XZ } from './core/types.ts'
import signaturesJson from './data/na_hang_v2_signatures.json'
import { softDotTexture } from './RiversAndRoads.ts'

export interface SignatureJson {
  id: string
  pillar: string
  name: string
  kind: string
  x: number
  z: number
  y: number
  yaw: number
  rule: Record<string, unknown>
  extra?: { path?: XZ[]; drop_m?: number; flow?: [number, number]; radius_m?: number; spin?: number; span_m?: number; clearance_m?: number }
}
export const SIGNATURES = (signaturesJson as unknown as { signatures: SignatureJson[] }).signatures

export interface SignatureHandle {
  group: THREE.Group
  update(elapsedSec: number, windMultiplier: number, nightFactor: number): void
}

const M = (color: string, rough = 0.82, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: Math.max(0.72, rough), metalness: 0.02, ...extra })
const bamboo = M('#c9b26b')
const bambooAged = M('#8a7b52')
const wood = M('#6b4a30', 0.86)
const lacquer = M('#a3201e')
const tile = M('#9c3b26', 0.86)
const cream = M('#efe3c6')
const ochre = M('#e3c27a')
const gold = M('#d9a62e', 0.74, { metalness: 0.08 })
const stone = M('#a49a88', 0.92)
const limestone = M('#9a9c92', 0.95, { flatShading: true })
const moss = M('#5e8c3a', 0.9, { flatShading: true })
const paddleMat = M('#c7a56a')
const emberMat = new THREE.MeshStandardMaterial({ color: '#b8321a', emissive: '#ff6a1f', emissiveIntensity: 1.6, roughness: 0.8 })
const scaleRed = new THREE.MeshStandardMaterial({ color: '#e8452c', emissive: '#ff5a2a', emissiveIntensity: 0.9, roughness: 0.75 })
const scaleGold = new THREE.MeshStandardMaterial({ color: '#f6a21e', emissive: '#ffb53a', emissiveIntensity: 0.9, roughness: 0.75 })
const finMat = new THREE.MeshStandardMaterial({ color: '#ff7a3d', emissive: '#ff7a3d', emissiveIntensity: 0.7, roughness: 0.75, transparent: true, opacity: 0.82, side: THREE.DoubleSide })
const dragonGreen = new THREE.MeshStandardMaterial({ color: '#2fa36b', emissive: '#2fa36b', emissiveIntensity: 0.5, roughness: 0.78 })
const waveBlue = M('#2e7fd0')
const foamWhite = M('#eaf6ff')

function at(obj: THREE.Object3D, x: number, y: number, z: number, ry = 0) {
  obj.position.set(x, y, z)
  obj.rotation.y = ry
  return obj
}
function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true) {
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = cast
  m.receiveShadow = true
  return m
}
function tubeBetween(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 6): THREE.BufferGeometry {
  const len = a.distanceTo(b)
  const g = new THREE.CylinderGeometry(r, r, len, seg)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  g.applyQuaternion(q)
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  return g
}

// ------------------------------------------------------------------------------- Cây Còn
function buildCayCon(): { g: THREE.Group; ball: THREE.Object3D } {
  const g = new THREE.Group()
  const H = 16.5
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.12, H, 8).translate(0, H / 2, 0), bambooAged))
  for (let k = 1; k < 10; k++) g.add(mesh(new THREE.TorusGeometry(0.12 - k * 0.006, 0.018, 4, 10).rotateX(Math.PI / 2).translate(0, k * 1.6, 0), bamboo, false))
  // leaf tuft kept at the tip (cây nêu style)
  for (let k = 0; k < 7; k++) {
    const leaf = new THREE.ConeGeometry(0.16, 1.5, 4).translate(0, 0.75, 0).rotateZ(0.9).rotateY((k / 7) * Math.PI * 2)
    g.add(mesh(leaf.translate(0, H - 0.3, 0), M('#6e9b3f')))
  }
  // vòng còn: VERTICAL hoop, red sun face / yellow moon face
  const ringY = H - 1.4
  g.add(mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 20).translate(0, ringY, 0), bamboo))
  g.add(mesh(new THREE.CircleGeometry(0.4, 20).translate(0, ringY, 0.01), M('#d7262e', 0.8, { side: THREE.FrontSide })))
  g.add(mesh(new THREE.CircleGeometry(0.4, 20).rotateY(Math.PI).translate(0, ringY, -0.01), M('#f2c230', 0.8, { side: THREE.FrontSide })))
  // quả còn: square cushion with corner tassels and a 50 cm tasselled tail
  const ball = new THREE.Group()
  const colors = ['#e0322b', '#2e9b4f', '#2d63b5', '#8b3fa0']
  const cushion = new THREE.BoxGeometry(0.22, 0.22, 0.1)
  ball.add(mesh(cushion, M(colors[0])))
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    ball.add(mesh(new THREE.ConeGeometry(0.03, 0.12, 5).translate(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0), M(colors[(i + 1) % 4]), false))
  }
  ball.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 4).translate(0, -0.36, 0), M('#f2c230'), false))
  ball.scale.setScalar(1.5)
  g.add(ball)
  // festival field: low bamboo benches + bunting
  for (const s of [-1, 1]) {
    const bench = mesh(new THREE.BoxGeometry(6, 0.12, 0.5), bamboo)
    g.add(at(bench, s * 9, 0.45, 0))
  }
  return { g, ball }
}

// ------------------------------------------------------------------------------- Cá chép hóa rồng float
function buildLanternFloat(): THREE.Group {
  const g = new THREE.Group()
  // wheeled float chassis hidden by a wave skirt
  g.add(mesh(new THREE.BoxGeometry(2.6, 0.5, 7.2).translate(0, 0.75, 0), M('#3a3f46')))
  for (const sx of [-1.2, 1.2]) for (const sz of [-2.6, 2.6]) g.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14).rotateZ(Math.PI / 2).translate(sx, 0.42, sz), M('#1f2328')))
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2
    const wx = Math.cos(a) * 1.45
    const wz = Math.sin(a) * 3.8
    g.add(mesh(new THREE.SphereGeometry(0.62, 10, 8).scale(1, 0.75, 1).translate(wx, 1.1, wz), i % 2 ? waveBlue : foamWhite))
  }
  // horizontal S-curve carp->dragon body (never a vertical torpedo)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.8, -3.4),
    new THREE.Vector3(0.7, 2.6, -2.0),
    new THREE.Vector3(-0.5, 3.4, -0.2),
    new THREE.Vector3(0.4, 3.9, 1.6),
    new THREE.Vector3(0, 4.6, 3.0),
  ])
  const N = 16
  for (let i = 0; i <= N; i++) {
    const t = i / N
    const p = curve.getPointAt(t)
    const r = 0.35 + Math.sin(t * Math.PI) * 0.65
    const body = mesh(new THREE.IcosahedronGeometry(r, 1), i % 2 ? scaleGold : scaleRed)
    body.position.copy(p)
    body.scale.set(1, 0.9, 1.25)
    g.add(body)
    if (i % 3 === 1 && t < 0.8) {
      for (const s of [-1, 1]) {
        const fin = mesh(new THREE.CircleGeometry(0.9, 6, 0, Math.PI * 0.7).rotateY(Math.PI / 2).rotateX(s * 0.6), finMat, false)
        fin.position.copy(p).add(new THREE.Vector3(s * r * 0.9, 0.1, 0))
        g.add(fin)
      }
    }
  }
  // fan tail at the carp end
  const tail = mesh(new THREE.CircleGeometry(1.4, 8, Math.PI * 0.6, Math.PI * 0.8).rotateY(Math.PI / 2), finMat, false)
  tail.position.set(0, 1.9, -4.0)
  g.add(tail)
  // dragon head with horns, whiskers, pearl
  const head = new THREE.Group()
  head.add(mesh(new THREE.BoxGeometry(0.9, 0.8, 1.3), dragonGreen))
  head.add(mesh(new THREE.BoxGeometry(0.7, 0.35, 0.8).translate(0, -0.3, 0.6), scaleRed))
  for (const s of [-1, 1]) {
    head.add(mesh(tubeBetween(new THREE.Vector3(s * 0.25, 0.35, -0.2), new THREE.Vector3(s * 0.6, 1.2, -0.7), 0.06), gold))
    head.add(mesh(tubeBetween(new THREE.Vector3(s * 0.3, -0.2, 0.9), new THREE.Vector3(s * 1.1, -0.4, 1.4), 0.025), gold, false))
    head.add(mesh(new THREE.SphereGeometry(0.12, 8, 6).translate(s * 0.32, 0.18, 0.5), new THREE.MeshStandardMaterial({ color: '#fff3b0', emissive: '#ffe9a8', emissiveIntensity: 1.4 })))
  }
  head.add(mesh(new THREE.SphereGeometry(0.28, 12, 8).translate(0, -0.15, 1.25), new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffe9a8', emissiveIntensity: 1.6 })))
  head.position.copy(curve.getPointAt(1)).add(new THREE.Vector3(0, 0.3, 0.5))
  g.add(head)
  return g
}

// ------------------------------------------------------------------------------- Cổng Tam Quan
function curledRoof(w: number, d: number, y: number, rise: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const hw = w / 2 + 0.9
  const hd = d / 2 + 0.9
  for (const s of [-1, 1]) {
    const geo = new THREE.BufferGeometry()
    const v = new Float32Array([-hw, y, s * hd, hw, y, s * hd, hw * 0.75, y + rise, 0, -hw * 0.75, y + rise, 0])
    geo.setAttribute('position', new THREE.BufferAttribute(v, 3))
    geo.setIndex(s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2])
    geo.computeVertexNormals()
    const m = mesh(geo, mat)
    ;(m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
    g.add(m)
  }
  g.add(mesh(new THREE.BoxGeometry(hw * 1.5, 0.18, 0.22).translate(0, y + rise + 0.08, 0), M('#3e7d5a')))
  // đao: upturn only at the four corners
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(tubeBetween(new THREE.Vector3(sx * hw, y, sz * hd), new THREE.Vector3(sx * (hw + 0.5), y + 0.7, sz * (hd + 0.4)), 0.07), gold, false))
  return g
}
function buildTamQuan(): THREE.Group {
  const g = new THREE.Group()
  // central bay: wider + taller, 2-tier chồng diêm roof; local Z = passage axis
  g.add(mesh(new THREE.BoxGeometry(0.8, 4.6, 1.6).translate(-1.6, 2.3, 0), ochre))
  g.add(mesh(new THREE.BoxGeometry(0.8, 4.6, 1.6).translate(1.6, 2.3, 0), ochre))
  g.add(mesh(new THREE.BoxGeometry(4.0, 1.1, 1.6).translate(0, 4.15, 0), ochre))
  g.add(mesh(new THREE.BoxGeometry(2.2, 0.7, 0.1).translate(0, 4.15, 0.85), lacquer))
  g.add(mesh(new THREE.BoxGeometry(1.8, 0.45, 0.06).translate(0, 4.15, 0.91), gold))
  g.add(curledRoof(4.0, 1.6, 4.7, 0.9, tile))
  g.add(curledRoof(2.8, 1.2, 5.75, 0.75, tile))
  g.add(mesh(new THREE.SphereGeometry(0.22, 10, 8).translate(0, 6.7, 0), gold))
  // side bays (lower, narrower)
  for (const s of [-1, 1]) {
    const cx = s * 3.4
    g.add(mesh(new THREE.BoxGeometry(0.6, 3.2, 1.3).translate(cx + s * 0.9, 1.6, 0), ochre))
    g.add(mesh(new THREE.BoxGeometry(2.4, 0.8, 1.3).translate(cx, 2.9, 0), ochre))
    g.add(curledRoof(2.4, 1.3, 3.3, 0.6, tile))
    g.children[g.children.length - 1].position.x = cx
  }
  // 4 trụ biểu pillars (middle two taller) with lotus finials
  for (const [x, h] of [[-5.4, 5.0], [-2.4, 6.2], [2.4, 6.2], [5.4, 5.0]] as [number, number][]) {
    g.add(mesh(new THREE.BoxGeometry(0.55, h, 0.55).translate(x, h / 2, 1.3), cream))
    g.add(mesh(new THREE.SphereGeometry(0.34, 10, 8).scale(1, 1.3, 1).translate(x, h + 0.35, 1.3), M('#e9a3b8')))
    g.add(mesh(new THREE.BoxGeometry(0.12, h * 0.6, 0.02).translate(x, h * 0.55, 1.59), lacquer))
  }
  g.add(mesh(new THREE.BoxGeometry(12.2, 0.3, 3.2).translate(0, 0.15, 0.4), stone))
  return g
}

// ------------------------------------------------------------------------------- Cọn nước
function buildConNuoc(R: number): { g: THREE.Group; rotor: THREE.Group; flumeWater: THREE.Mesh; splash: THREE.Points } {
  const g = new THREE.Group()
  const rotor = new THREE.Group()
  // log hub + 2 crossed spoke planes (42 spokes) + bamboo rim hoops
  rotor.add(mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.6, 12).rotateX(Math.PI / 2), wood))
  const spokes: THREE.BufferGeometry[] = []
  for (let i = 0; i < 21; i++) {
    const a = (i / 21) * Math.PI * 2
    for (const zz of [-0.4, 0.4]) {
      const a2 = a + (zz > 0 ? 0.08 : -0.08)
      spokes.push(tubeBetween(new THREE.Vector3(0, 0, zz * 0.3), new THREE.Vector3(Math.cos(a2) * R, Math.sin(a2) * R, zz), 0.03, 4))
    }
  }
  rotor.add(mesh(mergeGeometries(spokes)!, bamboo))
  for (const zz of [-0.4, 0.4]) rotor.add(mesh(new THREE.TorusGeometry(R, 0.05, 5, 48).translate(0, 0, zz), bambooAged))
  // woven paddles + ống bương tubes tilted ~45 deg
  const paddles: THREE.BufferGeometry[] = []
  const tubes: THREE.BufferGeometry[] = []
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const p = new THREE.PlaneGeometry(0.5, 0.9)
    p.rotateY(Math.PI / 2)
    p.rotateZ(a)
    p.translate(Math.cos(a) * (R - 0.25), Math.sin(a) * (R - 0.25), 0)
    paddles.push(p)
    const t = new THREE.CylinderGeometry(0.05, 0.05, 0.75, 6)
    t.rotateZ(a + Math.PI / 4)
    t.translate(Math.cos(a) * (R + 0.15), Math.sin(a) * (R + 0.15), 0.55)
    tubes.push(t)
  }
  const pm = mesh(mergeGeometries(paddles)!, paddleMat)
  ;(pm.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
  rotor.add(pm)
  rotor.add(mesh(mergeGeometries(tubes)!, bamboo))
  rotor.position.y = R - 0.7 // bottom paddles dip ~0.7 m into the stream
  g.add(rotor)
  // A-frame posts on rock piles
  for (const zz of [-1.1, 1.1]) {
    for (const s of [-1, 1]) g.add(mesh(tubeBetween(new THREE.Vector3(s * 1.4, -1.5, zz), new THREE.Vector3(0, R - 0.5, zz * 0.9), 0.12, 6), wood))
    g.add(mesh(new THREE.DodecahedronGeometry(0.7, 0).translate(0, -1.2, zz), limestone))
  }
  // top receiving trough at the wheel's crest, slightly to the bank side (+Z), and the aqueduct onto the bank
  const topY = R * 2 - 0.4
  g.add(mesh(new THREE.BoxGeometry(1.2, 0.3, 0.5).translate(0.3, topY, 0.95), bambooAged))
  const flumeLen = 15
  g.add(mesh(new THREE.BoxGeometry(0.45, 0.22, flumeLen).translate(0.3, topY - 0.25, 1.2 + flumeLen / 2), bambooAged))
  for (let k = 2; k < flumeLen; k += 3) {
    const zz = 1.2 + k
    const h = topY - 0.35
    g.add(mesh(tubeBetween(new THREE.Vector3(-0.5, -0.2, zz - 0.4), new THREE.Vector3(1.1, h, zz + 0.4), 0.05, 5), bamboo))
    g.add(mesh(tubeBetween(new THREE.Vector3(1.1, -0.2, zz - 0.4), new THREE.Vector3(-0.5, h, zz + 0.4), 0.05, 5), bamboo))
  }
  const flumeWater = mesh(new THREE.PlaneGeometry(0.32, flumeLen).rotateX(-Math.PI / 2).translate(0.3, topY - 0.12, 1.2 + flumeLen / 2), new THREE.MeshStandardMaterial({ color: '#7fd1c1', emissive: '#2a6f68', emissiveIntensity: 0.2, transparent: true, opacity: 0.85 }), false)
  g.add(flumeWater)
  // pouring splash at the crest
  const n = 40
  const sp = new THREE.BufferGeometry()
  sp.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  const splash = new THREE.Points(sp, new THREE.PointsMaterial({ size: 0.35, map: softDotTexture(), transparent: true, depthWrite: false, color: '#f2faf8', opacity: 0.8 }))
  g.add(splash)
  return { g, rotor, flumeWater, splash }
}

// ------------------------------------------------------------------------------- grill stall
function buildGrillStall(): { g: THREE.Group; smoke: THREE.Mesh[] } {
  const g = new THREE.Group()
  for (const [x, z, h] of [[-1.6, -1, 2.5], [1.6, -1, 2.5], [-1.6, 1.2, 2.1], [1.6, 1.2, 2.1]] as [number, number, number][]) g.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, h, 6).translate(x, h / 2, z), bambooAged))
  const awn = mesh(new THREE.PlaneGeometry(3.8, 2.8).rotateX(-Math.PI / 2 + 0.16).translate(0, 2.35, 0.1), M('#4e8f35', 0.86, { side: THREE.DoubleSide }))
  g.add(awn)
  g.add(mesh(new THREE.BoxGeometry(1.6, 0.5, 0.45).translate(0, 0.25, -0.4), stone))
  g.add(mesh(new THREE.BoxGeometry(1.4, 0.08, 0.32).translate(0, 0.52, -0.4), emberMat, false))
  // cơm lam tubes leaning ~60 deg along the coals
  for (let i = 0; i < 12; i++) {
    const x = -0.7 + i * 0.13
    g.add(mesh(tubeBetween(new THREE.Vector3(x, 0.05, -0.95), new THREE.Vector3(x, 0.45, -0.68), 0.03, 6), i % 3 ? M('#2e2a20') : M('#7fa043'), false))
  }
  // butterflied cá lăng in kẹp tre clamps propped over the coals (no scales, long barbels)
  for (const x of [-0.45, 0, 0.45]) {
    g.add(mesh(new THREE.BoxGeometry(0.3, 0.5, 0.03).translate(x, 0.85, -0.25), M('#c98b3a')))
    g.add(mesh(tubeBetween(new THREE.Vector3(x - 0.17, 0.5, -0.25), new THREE.Vector3(x - 0.17, 1.4, -0.25), 0.012, 4), bamboo, false))
    g.add(mesh(tubeBetween(new THREE.Vector3(x + 0.17, 0.5, -0.25), new THREE.Vector3(x + 0.17, 1.4, -0.25), 0.012, 4), bamboo, false))
  }
  // low table, mẹt tray with peeled rice logs, plastic stools
  g.add(mesh(new THREE.BoxGeometry(1.2, 0.06, 0.7).translate(0, 0.45, 1.1), wood))
  g.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16).translate(0, 0.5, 1.1), M('#c9a66b')))
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 6).rotateZ(Math.PI / 2).translate(-0.1, 0.54, 1.0 + i * 0.07), M('#f3eedc'), false))
  for (const [x, z, c] of [[-0.8, 1.1, '#d93a2f'], [0.8, 1.1, '#2d6cc0'], [0, 1.75, '#d93a2f']] as [number, number, string][]) g.add(mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.26, 10).translate(x, 0.13, z), M(c)))
  const smoke: THREE.Mesh[] = []
  const smokeMat = new THREE.MeshStandardMaterial({ color: '#e8e8e8', transparent: true, opacity: 0.35, roughness: 1, depthWrite: false })
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), smokeMat)
    g.add(s)
    smoke.push(s)
  }
  return { g, smoke }
}

// ------------------------------------------------------------------------------- Cổng chào
function textTexture(lines: string[], w = 1024, h = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#c8102e'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#ffd200'
  let fs = 56
  ctx.font = `bold ${fs}px "Segoe UI", Arial, sans-serif`
  while (fs > 18 && Math.max(...lines.map((l) => ctx.measureText(l).width)) > w * 0.94) {
    fs -= 2
    ctx.font = `bold ${fs}px "Segoe UI", Arial, sans-serif`
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((l, i) => ctx.fillText(l, w / 2, (h / (lines.length + 1)) * (i + 1)))
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
function buildCongChao(span: number, clearance: number): THREE.Group {
  const g = new THREE.Group()
  const half = span / 2 + 0.6
  for (const x of [-half - 2.4, -half, half, half + 2.4]) {
    const h = Math.abs(x) > half + 1 ? clearance + 0.6 : clearance + 2.2
    g.add(mesh(new THREE.BoxGeometry(0.9, h, 0.9).translate(x, h / 2, 0), cream))
    g.add(mesh(new THREE.BoxGeometry(1.1, 0.3, 1.1).translate(x, 0.15, 0), stone))
  }
  // frieze: red band with yellow lettering (front: welcome, back: see you again)
  const frieze = mesh(new THREE.BoxGeometry(span + 2.2, 1.15, 0.6).translate(0, clearance + 0.6, 0), M('#c8102e'))
  g.add(frieze)
  const front = new THREE.Mesh(new THREE.PlaneGeometry(span + 1.6, 1.0), new THREE.MeshBasicMaterial({ map: textTexture(['CHÀO MỪNG QUÝ KHÁCH ĐẾN VỚI NA HANG']) }))
  front.position.set(0, clearance + 0.6, 0.31)
  g.add(front)
  const back = new THREE.Mesh(new THREE.PlaneGeometry(span + 1.6, 1.0), new THREE.MeshBasicMaterial({ map: textTexture(['HẸN GẶP LẠI QUÝ KHÁCH']) }))
  back.position.set(0, clearance + 0.6, -0.31)
  back.rotation.y = Math.PI
  g.add(back)
  // mái đình roof with curled đao + Tày gable motif
  const roof = curledRoof(span + 1.4, 1.6, clearance + 1.25, 1.3, tile)
  g.add(roof)
  g.add(mesh(new THREE.ConeGeometry(0.5, 0.9, 3).rotateZ(Math.PI).translate(0, clearance + 2.9, 0), gold))
  return g
}

// ------------------------------------------------------------------------------- Thác Mơ
function buildThacMo(world: WorldModel, path: XZ[]): { g: THREE.Group; mats: THREE.ShaderMaterial[]; mist: THREE.Points } {
  const g = new THREE.Group()
  const pts = path.map(([x, z]) => new THREE.Vector3(x, world.getTerrainHeight(x, z), z))
  const curve = new THREE.CatmullRomCurve3(pts)
  const mats: THREE.ShaderMaterial[] = []
  // 3 tiers: split the path into thirds; each tier = several thin silk ribbons fanning over the ledge
  const tiers = 3
  for (let t = 0; t < tiers; t++) {
    const u0 = t / tiers
    const u1 = (t + 1) / tiers - 0.04
    const ribbons = 3 + t
    for (let r = 0; r < ribbons; r++) {
      const off = (r - (ribbons - 1) / 2) * (0.9 + t * 0.5)
      const n = 24
      const pos: number[] = []
      const uv: number[] = []
      const idx: number[] = []
      for (let k = 0; k <= n; k++) {
        const u = u0 + ((u1 - u0) * k) / n
        const p = curve.getPointAt(u)
        const tan = curve.getTangentAt(u)
        const side = new THREE.Vector3(-tan.z, 0, tan.x).normalize()
        const w = 0.5 + 0.35 * (k / n) + t * 0.15
        const c = p.clone().addScaledVector(side, off)
        // clamp every vertex to the hill's front face (never slicing a saddle): terrain + 0.35 m
        const ground = world.getTerrainHeight(c.x, c.z)
        c.y = Math.max(c.y, ground) + 0.35
        for (const s of [-1, 1]) {
          const q = c.clone().addScaledVector(side, (s * w) / 2)
          q.y = Math.max(q.y, world.getTerrainHeight(q.x, q.z) + 0.3)
          pos.push(q.x, q.y, q.z)
          uv.push(s < 0 ? 0 : 1, 1 - k / n)
        }
        if (k < n) {
          const b = k * 2
          idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
        }
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      geo.setIndex(idx)
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 }, uSeed: { value: r * 1.7 + t } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform float uTime; uniform float uSeed; varying vec2 vUv;
          float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
          void main(){
            vec2 q = vec2(vUv.x * 4.0 + uSeed, vUv.y * 18.0 + uTime * 3.2);   // downhill flow (vUv.y 1 -> 0)
            float s = n(q) * 0.65 + n(q * 2.7) * 0.35;
            float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);   // soft radial alpha falloff
            vec3 c = mix(vec3(0.6, 0.86, 0.84), vec3(0.97, 0.99, 1.0), smoothstep(0.3, 0.75, s));
            gl_FragColor = vec4(c, (0.55 + 0.4 * s) * edge);
            #include <colorspace_fragment>
          }`,
      })
      mats.push(mat)
      const m = new THREE.Mesh(geo, mat)
      m.renderOrder = 4
      g.add(m)
    }
    // tier plunge pool wedged between mossy limestone boulders
    const pp = curve.getPointAt(Math.min(0.999, u1 + 0.02))
    const py = world.getTerrainHeight(pp.x, pp.z) + 0.25
    const pool = mesh(new THREE.CircleGeometry(1.8 + t * 0.6, 14).rotateX(-Math.PI / 2).translate(pp.x, py, pp.z), new THREE.MeshStandardMaterial({ color: '#4fb3a9', roughness: 0.3, transparent: true, opacity: 0.85 }), false)
    g.add(pool)
    const tanP = curve.getTangentAt(Math.min(0.999, u1 + 0.02))
    const sideP = new THREE.Vector3(-tanP.z, 0, tanP.x).normalize()
    for (let b = 0; b < 6; b++) {
      // flank the pool on both sides only (never floating in front of the curtain)
      const sgn = b % 2 === 0 ? 1 : -1
      const along = (Math.floor(b / 2) - 1) * 1.6
      const lat = 2.6 + t * 0.9 + (b % 3) * 0.4
      const bx = pp.x + sideP.x * sgn * lat + tanP.x * along
      const bz = pp.z + sideP.z * sgn * lat + tanP.z * along
      const a = b * 1.3
      const s = 0.8 + ((b * 37) % 10) / 10
      g.add(at(mesh(new THREE.DodecahedronGeometry(s, 0), limestone), bx, world.getTerrainHeight(bx, bz) + s * 0.4, bz, a))
      g.add(at(mesh(new THREE.DodecahedronGeometry(s, 0).scale(1, 0.3, 1).translate(0, s * 0.75, 0), moss, false), bx, world.getTerrainHeight(bx, bz) + s * 0.4, bz, a))
    }
  }
  // bamboo ladder beside tier 2 (synthesis: rope/bamboo ladder > 10 m)
  const l0 = curve.getPointAt(0.36)
  const l1 = curve.getPointAt(0.62)
  const side = new THREE.Vector3(-curve.getTangentAt(0.5).z, 0, curve.getTangentAt(0.5).x).normalize().multiplyScalar(3.2)
  for (const s of [-0.3, 0.3]) g.add(mesh(tubeBetween(l0.clone().add(side).add(new THREE.Vector3(s, 0.3, 0)), l1.clone().add(side).add(new THREE.Vector3(s, 0.3, 0)), 0.05, 5), bamboo, false))
  // mist at the base
  const end = curve.getPointAt(1)
  const n = 120
  const mp = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    mp[i * 3] = end.x + (Math.random() - 0.5) * 8
    mp[i * 3 + 1] = end.y + Math.random() * 3
    mp[i * 3 + 2] = end.z + (Math.random() - 0.5) * 8
  }
  const mg = new THREE.BufferGeometry()
  mg.setAttribute('position', new THREE.BufferAttribute(mp, 3))
  const mist = new THREE.Points(mg, new THREE.PointsMaterial({ size: 2.6, map: softDotTexture(), transparent: true, depthWrite: false, opacity: 0.32, color: '#f4f8f5' }))
  g.add(mist)
  return { g, mats, mist }
}

// ------------------------------------------------------------------------------- factory
export function createLocalSignatures(world: WorldModel): SignatureHandle {
  const group = new THREE.Group()
  group.name = 'NaHangV2LocalSignatures'
  const updaters: ((t: number, wind: number, night: number) => void)[] = []
  const lanternMats = [scaleRed, scaleGold, finMat, dragonGreen]
  for (const s of SIGNATURES) {
    let obj: THREE.Object3D | null = null
    switch (s.kind) {
      case 'cay_con': {
        const { g, ball } = buildCayCon()
        obj = g
        // a quả còn is thrown toward the ring every ~6 s (ballistic arc from a player 12 m away)
        updaters.push((t) => {
          const u = (t % 6) / 6
          const from = new THREE.Vector3(12, 1.6, 0)
          const to = new THREE.Vector3(0, 15.1, 0)
          ball.position.lerpVectors(from, to, u)
          ball.position.y += Math.sin(u * Math.PI) * 4
          ball.rotation.z = t * 6
        })
        break
      }
      case 'lantern_float':
        obj = buildLanternFloat()
        break
      case 'tam_quan':
        obj = buildTamQuan()
        break
      case 'grill_stall': {
        const { g, smoke } = buildGrillStall()
        obj = g
        updaters.push((t, wind) => {
          smoke.forEach((p, i) => {
            const u = ((t * 0.35 + i / smoke.length) % 1)
            p.position.set(-0.2 + u * 0.8 * wind, 0.7 + u * 4.2, -0.4 + Math.sin(t + i) * 0.2)
            p.scale.setScalar(0.6 + u * 2.4)
            ;(p.material as THREE.MeshStandardMaterial).opacity = 0.35 * (1 - u)
          })
        })
        break
      }
      case 'cong_chao':
        obj = buildCongChao(s.extra?.span_m ?? 12, s.extra?.clearance_m ?? 5.2)
        break
      case 'con_nuoc': {
        const R = s.extra?.radius_m ?? 3.4
        const { g, rotor, flumeWater, splash } = buildConNuoc(R)
        obj = g
        const spin = s.extra?.spin ?? -1
        const phase = s.x * 0.1
        const sp = splash.geometry.attributes.position as THREE.BufferAttribute
        updaters.push((t) => {
          // undershot: submerged paddles move WITH the current (spin sign from the planner/validator)
          rotor.rotation.z = spin * t * 0.68 + phase
          ;(flumeWater.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.15 + 0.1 * Math.sin(t * 6)
          for (let i = 0; i < sp.count; i++) {
            const u = (t * 1.3 + i / sp.count) % 1
            sp.setXYZ(i, 0.3 + Math.sin(i * 7.1) * 0.4, R * 2 - 0.4 + Math.sin(u * Math.PI) * 0.5 - u * 0.8, 0.95 + Math.cos(i * 3.3) * 0.3 + u * 0.4)
          }
          sp.needsUpdate = true
        })
        break
      }
      case 'thac_mo': {
        const { g, mats, mist } = buildThacMo(world, s.extra!.path!)
        group.add(g) // world-space geometry
        g.userData.landmarkId = s.id
        g.name = `Signature_${s.id}`
        const mp = mist.geometry.attributes.position as THREE.BufferAttribute
        const base = Float32Array.from(mp.array as Float32Array)
        updaters.push((t) => {
          for (const m of mats) m.uniforms.uTime.value = t
          for (let i = 0; i < mp.count; i++) mp.setY(i, base[i * 3 + 1] + ((t * 0.6 + i * 0.13) % 3))
          mp.needsUpdate = true
        })
        continue
      }
    }
    if (!obj) continue
    obj.position.set(s.x, s.y, s.z)
    obj.rotation.y = s.yaw
    obj.name = `Signature_${s.id}`
    obj.userData.landmarkId = s.id
    group.add(obj)
  }
  return {
    group,
    update(t, wind, night) {
      for (const u of updaters) u(t, wind, night)
      for (const m of lanternMats) m.emissiveIntensity = 0.7 + night * 1.8
    },
  }
}
