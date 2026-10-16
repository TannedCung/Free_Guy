/**
 * Na Hang V2 — individualised 3D villagers (PersonaAppearance3D, 7 dimensions) walking the road graph.
 * Shoe soles sit at y = +0.005 m and the aura ring at 0.025 m so feet are flush on the terrain-integrated roads.
 */
import * as THREE from 'three'
import type { WorldModel } from './core/worldModel.ts'
import { buildRoadGraph } from './core/roadGraph.ts'
import { buildPersonaPlan, samplePersona, type PersonaPlan, type ExtraPlaces } from './core/personaRoutes.ts'
import { LIVING_CREATURE_SCALE_BOOST, PERSONAS, type PersonaDef } from './core/personas.ts'
import { SIGNATURES } from './LocalSignatures.ts'

export { LIVING_CREATURE_SCALE_BOOST }
export const MAX_TRAIL_POINTS = 128
export type BadgeLodTier = 'near' | 'mid' | 'far'

export interface AvatarRig {
  persona: PersonaDef
  plan: PersonaPlan
  root: THREE.Group
  legL: THREE.Object3D
  legR: THREE.Object3D
  armL: THREE.Object3D
  armR: THREE.Object3D
  badge: THREE.Sprite
  badgeTier: BadgeLodTier | null
  auraRing: THREE.Mesh
  trailAttr: THREE.BufferAttribute
  trailGeometry: THREE.BufferGeometry
  lastWaypointKey: string
  state: ReturnType<typeof samplePersona>
}

export interface AvatarHandle {
  group: THREE.Group
  rigs: AvatarRig[]
  update(elapsedSec: number, camera: THREE.Camera, selectedId: string | null): void
}

const std = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.02, ...extra })

function limb(len: number, r: number, mat: THREE.Material): THREE.Group {
  const pivot = new THREE.Group()
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 4, 8), mat)
  m.position.y = -len / 2
  m.castShadow = true
  pivot.add(m)
  return pivot
}

/** Builds a rig in metres for the persona's real height, then applies the 1.5x visibility boost. */
export function createVillagerRig(p: PersonaDef): { root: THREE.Group; legL: THREE.Object3D; legR: THREE.Object3D; armL: THREE.Object3D; armR: THREE.Object3D } {
  const a = p.appearance
  const H = a.height_m
  const ws = a.width_scale
  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)
  const skin = std(a.skin_tone)
  const prim = std(a.primary_color)
  const sec = std(a.secondary_color)
  const acc = std(a.accent_color)
  const hair = std(a.hair_color, { roughness: 0.9 })
  const shoe = std('#2b2320')
  const legLen = 0.46 * H
  const torsoH = 0.3 * H
  const headR = 0.085 * H
  const hipY = legLen + 0.01
  const tw = 0.17 * H * ws // half torso width
  // legs + shoes (soles at +0.005 m)
  const legL = limb(legLen, 0.045 * H * (0.85 + ws * 0.15), sec)
  const legR = limb(legLen, 0.045 * H * (0.85 + ws * 0.15), sec)
  legL.position.set(-tw * 0.45, hipY, 0)
  legR.position.set(tw * 0.45, hipY, 0)
  for (const lg of [legL, legR]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.1 * H, 0.05 * H, 0.17 * H), shoe)
    s.position.set(0, -legLen + 0.025 * H + 0.005 - 0.01, 0.03 * H)
    lg.add(s)
    body.add(lg)
  }
  // torso (tunic) with build-specific silhouette
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(tw * 0.62, torsoH * 0.6, 4, 10), prim)
  torso.scale.set(1, 1, 0.62)
  torso.position.y = hipY + torsoH * 0.48
  torso.castShadow = true
  body.add(torso)
  if (a.build_type === 'plump' || a.build_type === 'stocky') {
    const belly = new THREE.Mesh(new THREE.SphereGeometry(tw * 0.62, 14, 10), prim)
    belly.scale.set(1, 0.9, 0.75)
    belly.position.set(0, hipY + torsoH * 0.32, tw * 0.25)
    body.add(belly)
  }
  if (a.build_type === 'athletic') {
    const sh = new THREE.Mesh(new THREE.BoxGeometry(tw * 2.3, 0.07 * H, tw * 0.9), prim)
    sh.position.y = hipY + torsoH * 0.86
    body.add(sh)
  }
  // multi-layered clothing accents
  const layer = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, z = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(0, y, z)
    body.add(m)
    return m
  }
  layer(new THREE.CylinderGeometry(tw * 0.66, tw * 0.7, 0.05 * H, 14), acc, hipY + torsoH * 0.12) // waist sash / belt
  const cs = a.clothing_style
  if (cs.includes('hi_vis')) layer(new THREE.BoxGeometry(tw * 1.32, torsoH * 0.7, tw * 0.86), std(a.accent_color, { emissive: a.accent_color, emissiveIntensity: 0.25 }), hipY + torsoH * 0.5)
  if (cs.includes('apron')) layer(new THREE.BoxGeometry(tw * 1.0, torsoH * 0.95, 0.02), sec, hipY + torsoH * 0.32, tw * 0.48)
  if (cs.includes('torque')) layer(new THREE.TorusGeometry(0.05 * H, 0.008 * H, 6, 16).rotateX(Math.PI / 2), std('#d9dde6', { metalness: 0.08 }), hipY + torsoH * 0.98)
  if (cs.includes('life_preserver')) layer(new THREE.TorusGeometry(0.075 * H, 0.022 * H, 8, 16).rotateX(Math.PI / 2), std('#e8452c'), hipY + torsoH * 0.95)
  if (cs.includes('medallion')) layer(new THREE.CylinderGeometry(0.03 * H, 0.03 * H, 0.01, 12).rotateX(Math.PI / 2), acc, hipY + torsoH * 0.72, tw * 0.42)
  if (cs.includes('ao_dai')) layer(new THREE.ConeGeometry(tw * 0.95, legLen * 0.75, 12, 1, true), prim, hipY - legLen * 0.3)
  if (cs.includes('red_dao')) {
    for (const s of [-1, 1]) layer(new THREE.BoxGeometry(0.03 * H, torsoH * 0.8, 0.012), std('#d7262e'), hipY + torsoH * 0.5, tw * 0.4).position.x = s * tw * 0.25
    for (let i = 0; i < 5; i++) layer(new THREE.SphereGeometry(0.008 * H, 6, 4), std('#e6e8ee', { metalness: 0.08 }), hipY + torsoH * (0.2 + i * 0.14), tw * 0.44).position.x = tw * 0.25
  }
  if (cs.includes('scarf')) layer(new THREE.TorusGeometry(0.05 * H, 0.016 * H, 6, 14).rotateX(Math.PI / 2), acc, hipY + torsoH * 0.98)
  // arms
  const armLen = 0.36 * H
  const armL = limb(armLen, 0.034 * H * (0.85 + ws * 0.15), prim)
  const armR = limb(armLen, 0.034 * H * (0.85 + ws * 0.15), prim)
  armL.position.set(-tw * 0.95 - (a.build_type === 'athletic' ? 0.02 * H : 0), hipY + torsoH * 0.88, 0)
  armR.position.set(tw * 0.95 + (a.build_type === 'athletic' ? 0.02 * H : 0), hipY + torsoH * 0.88, 0)
  for (const ar of [armL, armR]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.03 * H, 8, 6), skin)
    hand.position.y = -armLen
    ar.add(hand)
    body.add(ar)
  }
  // head: expressive Ghibli face on +Z
  const headY = hipY + torsoH + 0.04 * H + headR
  body.add(layer(new THREE.CylinderGeometry(0.03 * H, 0.035 * H, 0.06 * H, 8), skin, hipY + torsoH + 0.02 * H))
  const head = new THREE.Mesh(new THREE.SphereGeometry(headR, 18, 14), skin)
  head.scale.set(0.94 + (ws - 1) * 0.28, 1.0, 0.95)
  head.position.y = headY
  head.castShadow = true
  body.add(head)
  const face = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, headY + y, z)
    body.add(m)
    return m
  }
  const white = std('#ffffff', { roughness: 0.5 })
  const eye = std('#1a1410', { roughness: 0.35 })
  for (const s of [-1, 1]) {
    face(new THREE.SphereGeometry(headR * 0.2, 10, 8), white, s * headR * 0.36, headR * 0.08, headR * 0.82).scale.set(1.0, 1.05, 0.55)
    face(new THREE.SphereGeometry(headR * 0.13, 8, 6), eye, s * headR * 0.36, headR * 0.08, headR * 0.91)
    face(new THREE.SphereGeometry(headR * 0.045, 6, 4), white, s * headR * 0.31, headR * 0.14, headR * 0.99) // catchlight
    face(new THREE.BoxGeometry(headR * 0.3, headR * 0.05, headR * 0.05), hair, s * headR * 0.36, headR * 0.34, headR * 0.88).rotation.z = -s * 0.15
    face(new THREE.SphereGeometry(headR * 0.13, 8, 6), std('#f29b9b', { transparent: true, opacity: 0.55 }), s * headR * 0.55, -headR * 0.18, headR * 0.74).scale.set(1, 0.6, 0.3)
    face(new THREE.SphereGeometry(headR * 0.17, 8, 6), skin, s * headR * 0.98, 0, 0).scale.set(0.45, 1, 0.8) // ears
  }
  face(new THREE.SphereGeometry(headR * 0.1, 8, 6), skin, 0, -headR * 0.06, headR * 1.0) // button nose
  face(new THREE.TorusGeometry(headR * 0.13, headR * 0.02, 4, 10, Math.PI), std('#a0453f'), 0, -headR * 0.38, headR * 0.86).rotation.z = Math.PI
  if (a.has_glasses) {
    for (const s of [-1, 1]) face(new THREE.TorusGeometry(headR * 0.2, headR * 0.03, 6, 16), std('#222222'), s * headR * 0.37, headR * 0.08, headR * 0.99)
    face(new THREE.BoxGeometry(headR * 0.2, headR * 0.03, headR * 0.03), std('#222222'), 0, headR * 0.1, headR * 1.0)
  }
  // hair styles (cap tilted backward so the front +Z face & eyes remain completely open)
  const cap = face(new THREE.SphereGeometry(headR * 1.04, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, headR * 0.14, -headR * 0.12)
  cap.rotation.x = -0.52
  cap.scale.set(head.scale.x * 1.02, 1, 1)
  face(new THREE.BoxGeometry(headR * 1.35, headR * 0.16, headR * 0.22), hair, 0, headR * 0.68, headR * 0.58) // bangs above eyebrows
  switch (a.hair_style) {
    case 'long_twin_braids':
      for (const s of [-1, 1])
        for (let i = 0; i < 5; i++) {
          face(new THREE.SphereGeometry(headR * 0.2, 8, 6), hair, s * headR * 0.75, -headR * (0.4 + i * 0.32), headR * 0.25)
          if (i === 4) face(new THREE.TorusGeometry(headR * 0.12, headR * 0.05, 6, 10), std('#d7262e'), s * headR * 0.75, -headR * 1.9, headR * 0.25)
        }
      break
    case 'wavy_bob':
      for (let i = 0; i < 9; i++) {
        const ang = Math.PI * 0.15 + (i / 8) * Math.PI * 0.7
        face(new THREE.SphereGeometry(headR * 0.32, 8, 6), hair, Math.cos(ang) * headR * 0.95 * (i % 2 ? 1 : -1), -headR * 0.45, -Math.sin(ang) * headR * 0.5)
      }
      break
    case 'high_bun_with_tendrils':
      face(new THREE.SphereGeometry(headR * 0.42, 10, 8), hair, 0, headR * 1.15, -headR * 0.15)
      face(new THREE.CylinderGeometry(headR * 0.03, headR * 0.03, headR * 1.3, 5), std('#c9b26b'), 0, headR * 1.2, -headR * 0.15).rotation.z = 1.2
      for (const s of [-1, 1]) face(new THREE.CylinderGeometry(headR * 0.04, headR * 0.02, headR * 0.7, 5), hair, s * headR * 0.8, -headR * 0.25, headR * 0.4)
      break
    case 'cropped_captain_with_mustache':
      face(new THREE.BoxGeometry(headR * 0.62, headR * 0.12, headR * 0.15), hair, 0, -headR * 0.24, headR * 0.92)
      break
    case 'elder_topknot_and_long_beard':
      face(new THREE.SphereGeometry(headR * 0.3, 10, 8), hair, 0, headR * 1.05, -headR * 0.2)
      face(new THREE.ConeGeometry(headR * 0.42, 0.48 * (H / 1.86), 10), hair, 0, -headR * 1.25 - 0.1, headR * 0.6).rotation.x = Math.PI
      break
    case 'ponytail_with_headband':
      face(new THREE.TorusGeometry(headR * 0.98, headR * 0.07, 6, 20).rotateX(Math.PI / 2 - 0.25), acc, 0, headR * 0.35, 0)
      face(new THREE.CapsuleGeometry(headR * 0.18, headR * 1.1, 4, 8), hair, 0, -headR * 0.35, -headR * 1.05).rotation.x = 0.4
      break
    default:
      for (const s of [-1, 1]) face(new THREE.BoxGeometry(headR * 0.12, headR * 0.45, headR * 0.15), hair, s * headR * 0.92, -headR * 0.1, headR * 0.2)
  }
  // custom 3D hats
  const hc = std(a.hat_color)
  switch (a.hat_type) {
    case 'tay_indigo_headscarf':
      face(new THREE.CylinderGeometry(headR * 1.05, headR * 1.1, headR * 0.55, 16), hc, 0, headR * 0.62, 0)
      face(new THREE.BoxGeometry(headR * 0.5, headR * 0.12, headR * 0.6), hc, headR * 0.9, headR * 0.75, -headR * 0.4).rotation.z = -0.5
      break
    case 'engineer_hard_hat':
      face(new THREE.SphereGeometry(headR * 1.12, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hc, 0, headR * 0.35, 0)
      face(new THREE.CylinderGeometry(headR * 1.3, headR * 1.3, headR * 0.06, 18), hc, 0, headR * 0.36, headR * 0.15)
      break
    case 'artist_beret':
      face(new THREE.SphereGeometry(headR * 1.1, 14, 8), hc, headR * 0.2, headR * 0.82, 0).scale.set(1, 0.28, 1)
      break
    case 'captain_non_la':
      face(new THREE.ConeGeometry(headR * 2.6, headR * 1.3, 20, 1, true), hc, 0, headR * 1.2, 0)
      break
    case 'traditional_khan_xep':
      face(new THREE.TorusGeometry(headR * 0.92, headR * 0.2, 8, 18).rotateX(Math.PI / 2), hc, 0, headR * 0.62, 0)
      break
    case 'baker_kerchief': {
      const ker = face(new THREE.SphereGeometry(headR * 1.08, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), hc, 0, headR * 0.34, -headR * 0.08)
      ker.rotation.x = -0.36
      face(new THREE.ConeGeometry(headR * 0.18, headR * 0.4, 5), hc, 0, headR * 0.2, -headR * 1.05).rotation.x = -1.4
      break
    }
    case 'red_dao_headdress':
      face(new THREE.CylinderGeometry(headR * 1.15, headR * 1.05, headR * 0.7, 16), hc, 0, headR * 0.75, 0)
      for (let i = 0; i < 8; i++) face(new THREE.SphereGeometry(headR * 0.12, 6, 4), std('#f2c230'), Math.cos((i / 8) * 6.28) * headR * 1.15, headR * 0.45, Math.sin((i / 8) * 6.28) * headR * 1.15)
      break
    case 'tay_bamboo_hat':
      face(new THREE.ConeGeometry(headR * 1.9, headR * 0.7, 16, 1, true), hc, 0, headR * 1.05, 0)
      break
  }
  // held / worn props
  const pm = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = true
    parent.add(m)
    return m
  }
  const bambooM = std('#c9a66b')
  switch (a.held_prop) {
    case 'tea_basket':
      pm(new THREE.CylinderGeometry(0.16 * H, 0.1 * H, 0.32 * H, 10, 1, true), bambooM, body, 0, hipY + torsoH * 0.5, -tw * 0.9)
      pm(new THREE.SphereGeometry(0.05 * H, 8, 6), std('#6b4a30'), armR, 0, -armLen - 0.03 * H, 0.04 * H)
      break
    case 'clipboard':
      pm(new THREE.BoxGeometry(0.14 * H, 0.19 * H, 0.012), std('#8a6a44'), armL, 0, -armLen, 0.05 * H)
      break
    case 'copper_kettle':
      pm(new THREE.SphereGeometry(0.055 * H, 10, 8), std('#c46a35', { metalness: 0.08 }), armR, 0, -armLen - 0.05 * H, 0.03 * H)
      pm(new THREE.CylinderGeometry(0.01 * H, 0.008 * H, 0.1 * H, 5), std('#c46a35'), armR, 0.04 * H, -armLen - 0.03 * H, 0.06 * H).rotation.z = -0.8
      pm(new THREE.BoxGeometry(0.12 * H, 0.1 * H, 0.04 * H), std('#7a4a2a'), body, -tw * 0.9, hipY - 0.02 * H, 0)
      break
    case 'boat_oar':
      pm(new THREE.CylinderGeometry(0.015 * H, 0.015 * H, 1.15 * H, 6), std('#7a5434'), armR, 0, -armLen + 0.25 * H, 0.05 * H)
      pm(new THREE.BoxGeometry(0.1 * H, 0.26 * H, 0.015 * H), std('#7a5434'), armR, 0, -armLen - 0.32 * H, 0.05 * H)
      break
    case 'dragon_lantern_staff':
      pm(new THREE.CylinderGeometry(0.016 * H, 0.018 * H, 1.05 * H, 6), std('#5a3a22'), armR, 0, -armLen + 0.3 * H, 0.04 * H)
      pm(new THREE.SphereGeometry(0.07 * H, 10, 8), std('#d7262e', { emissive: '#ff4a2a', emissiveIntensity: 0.9 }), armR, 0.08 * H, -armLen + 0.62 * H, 0.04 * H).scale.set(1, 1.3, 1)
      pm(new THREE.ConeGeometry(0.03 * H, 0.08 * H, 6), std('#d9a62e'), armR, 0, -armLen + 0.86 * H, 0.04 * H)
      break
    case 'banh_ngo_tray':
      pm(new THREE.CylinderGeometry(0.17 * H, 0.17 * H, 0.015 * H, 16), bambooM, armL, 0.08 * H, -armLen + 0.02 * H, 0.12 * H)
      for (let i = 0; i < 5; i++) pm(new THREE.SphereGeometry(0.035 * H, 8, 6), std('#f2c230'), armL, 0.08 * H + Math.cos(i * 1.26) * 0.09 * H, -armLen + 0.05 * H, 0.12 * H + Math.sin(i * 1.26) * 0.09 * H).scale.set(1, 0.5, 1)
      break
    case 'herb_basket':
      pm(new THREE.CylinderGeometry(0.11 * H, 0.08 * H, 0.12 * H, 10, 1, true), bambooM, armL, 0, -armLen - 0.05 * H, 0.03 * H)
      for (let i = 0; i < 4; i++) pm(new THREE.SphereGeometry(0.04 * H, 6, 4), std('#c0392b'), armL, Math.cos(i) * 0.05 * H, -armLen + 0.01 * H, 0.03 * H + Math.sin(i) * 0.05 * H)
      break
    case 'dan_tinh_lute': {
      // small half-gourd bowl, very long fretless neck (1:4), sickle headstock, red/yellow tassels
      const lute = new THREE.Group()
      pm(new THREE.SphereGeometry(0.09 * H, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), std('#c98a3e'), lute, 0, 0, 0).rotation.x = -Math.PI / 2
      pm(new THREE.BoxGeometry(0.025 * H, 0.5 * H, 0.02 * H), std('#6b3f22'), lute, 0, 0.3 * H, 0)
      pm(new THREE.TorusGeometry(0.05 * H, 0.012 * H, 6, 10, Math.PI), std('#6b3f22'), lute, -0.04 * H, 0.57 * H, 0)
      pm(new THREE.ConeGeometry(0.015 * H, 0.08 * H, 5), std('#d7262e'), lute, -0.08 * H, 0.52 * H, 0)
      lute.position.set(0.02 * H, hipY + torsoH * 0.5, tw * 0.75)
      lute.rotation.z = 0.9
      body.add(lute)
      break
    }
  }
  root.scale.setScalar(LIVING_CREATURE_SCALE_BOOST)
  return { root, legL, legR, armL, armR }
}

function badgeTexture(p: PersonaDef, tier: BadgeLodTier, selected: boolean, activity: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = tier === 'far' ? 112 : tier === 'mid' ? 136 : 160
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(15,23,42,0.82)'
  g.strokeStyle = selected ? '#fbbf24' : 'rgba(254,243,199,0.55)'
  g.lineWidth = selected ? 8 : 4
  g.beginPath()
  g.roundRect(6, 6, c.width - 12, c.height - 12, 40)
  g.fill()
  g.stroke()
  g.fillStyle = '#fef3c7'
  g.textAlign = 'center'
  if (tier === 'far') {
    g.font = 'bold 60px sans-serif'
    g.fillText(`${p.emoji} ${p.short_name}`, 256, 78)
  } else {
    g.font = 'bold 44px sans-serif'
    g.fillText(`${p.emoji} ${p.name}`, 256, 58)
    g.font = '30px sans-serif'
    g.fillStyle = '#34d399'
    g.fillText(tier === 'near' ? `${activity}` : p.role_vi, 256, 104)
    if (tier === 'near') {
      g.fillStyle = '#fbbf24'
      g.font = '24px sans-serif'
      g.fillText(`${p.appearance.height_class} · ${p.appearance.build_type}`, 256, 140)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const scratchCamDist = new THREE.Vector3()

export function createAgentAvatars(world: WorldModel): AvatarHandle {
  const group = new THREE.Group()
  group.name = 'NaHangV2Villagers'
  const graph = buildRoadGraph(world)
  const extra: ExtraPlaces = {}
  for (const s of SIGNATURES) extra[s.id] = [s.x, s.z]
  const rigs: AvatarRig[] = []
  for (const p of PERSONAS) {
    const plan = buildPersonaPlan(world, graph, p, extra)
    const parts = createVillagerRig(p)
    parts.root.userData.personaId = p.persona_id
    parts.root.name = `Villager_${p.persona_id}`
    const aura = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: p.appearance.accent_color, transparent: true, opacity: 0.55, depthWrite: false }))
    aura.position.y = 0.025
    parts.root.add(aura)
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture(p, 'mid', false, ''), depthWrite: false, transparent: true }))
    badge.position.y = p.appearance.height_m + 0.55
    badge.scale.set(4.6 / LIVING_CREATURE_SCALE_BOOST, 1.05 / LIVING_CREATURE_SCALE_BOOST, 1)
    badge.renderOrder = 10
    parts.root.add(badge)
    group.add(parts.root)
    // pre-allocated route trail (only rebuilt when the waypoint key changes)
    const trailPositions = new Float32Array(MAX_TRAIL_POINTS * 3)
    const trailAttr = new THREE.BufferAttribute(trailPositions, 3)
    const trailGeometry = new THREE.BufferGeometry()
    trailGeometry.setAttribute('position', trailAttr)
    trailGeometry.setDrawRange(0, 0)
    const trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({ color: p.appearance.accent_color, transparent: true, opacity: 0.7 }))
    trail.frustumCulled = false
    group.add(trail)
    rigs.push({ persona: p, plan, root: parts.root, legL: parts.legL, legR: parts.legR, armL: parts.armL, armR: parts.armR, badge, badgeTier: null, auraRing: aura, trailAttr, trailGeometry, lastWaypointKey: '', state: samplePersona(plan, 0) })
  }
  return {
    group,
    rigs,
    update(t, camera, selectedId) {
      for (const r of rigs) {
        const s = samplePersona(r.plan, t)
        r.state = s
        r.root.position.set(s.x, world.getWalkableSurfaceHeight(s.x, s.z), s.z)
        const targetYaw = s.heading
        r.root.rotation.y = targetYaw
        const swing = s.walking ? Math.sin(t * 7.5 * r.persona.speed_mps) * 0.5 : 0
        r.legL.rotation.x = swing
        r.legR.rotation.x = -swing
        r.armL.rotation.x = -swing * 0.7
        r.armR.rotation.x = swing * 0.7
        // 3-tier distance LOD badge
        const d = scratchCamDist.copy(camera.position).sub(r.root.position).length()
        const selected = selectedId === r.persona.persona_id
        const tier: BadgeLodTier = selected || d < 65 ? 'near' : d <= 220 ? 'mid' : 'far'
        const key = `${tier}:${selected}:${s.walking ? s.nextPlace : s.currentPlace}`
        if (key !== r.badge.userData.key) {
          r.badge.userData.key = key
          ;(r.badge.material as THREE.SpriteMaterial).map?.dispose()
          const act = s.walking ? `🚶 → ${s.nextPlace.replace(/_/g, ' ')}` : `💬 "${r.persona.greeting.slice(0, 26)}…"`
          ;(r.badge.material as THREE.SpriteMaterial).map = badgeTexture(r.persona, tier, selected, act)
          r.badge.material.needsUpdate = true
          const sc = tier === 'far' ? [3.6, 0.85] : tier === 'mid' ? [4.6, 1.05] : [5.5, 1.22]
          const k = tier === 'far' ? Math.max(1, d / 160) : 1
          r.badge.scale.set((sc[0] * k) / LIVING_CREATURE_SCALE_BOOST, (sc[1] * k) / LIVING_CREATURE_SCALE_BOOST, 1)
          r.badgeTier = tier
        }
        // trail of the current leg (rebuilt only when the waypoint changes)
        const wpKey = `${s.nextPlace}:${s.walking}`
        if (wpKey !== r.lastWaypointKey) {
          r.lastWaypointKey = wpKey
          const startK = r.plan.cum.findIndex((c) => c >= s.station)
          let n = 0
          for (let k = Math.max(0, startK); k < r.plan.points.length && n < MAX_TRAIL_POINTS; k += 2) {
            const [x, z] = r.plan.points[k]
            r.trailAttr.setXYZ(n++, x, world.getWalkableSurfaceHeight(x, z) + 0.15, z)
            const stopHere = r.plan.stops.some((st) => Math.abs(st.station - r.plan.cum[k]) < 1 && r.plan.cum[k] > s.station + 1)
            if (stopHere) break
          }
          r.trailGeometry.setDrawRange(0, s.walking ? n : 0)
          r.trailAttr.needsUpdate = true
        }
      }
    },
  }
}
