/**
 * Na Hang V2 — water bodies (reservoir + Sông Gâm), CFRD dam structures, gated spillway, intake,
 * penstocks and tailrace.
 *
 * Water: 4-wave trochoidal Gerstner displacement (damped in shallows) + dual-phase flow-map advection,
 * Beer–Lambert depth absorption, Voronoi caustics, Schlick-Fresnel sky reflection and shoreline/plunge foam.
 * The upstream reservoir discards fragments on the downstream side of the water divide
 * (damUpstreamSignedDistance < 1.5 m) so it can never overhang the canyon; the river does the opposite.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { WorldModel } from './core/worldModel.ts'
import { CREST_HALF_WIDTH, HALF_WORLD, WORLD_SIZE } from './core/worldModel.ts'
import { clamp, closestOnPolyline, cumulativeLengths, pointAtStation } from './core/mathUtils.ts'
import type { XZ } from './core/types.ts'
import { sharedTerrainUniforms } from './TerrainAndMountains.ts'

export interface WaterAnimationHandle {
  group: THREE.Group
  update(elapsedSec: number, waveMultiplier: number, skyHorizon: THREE.Color, skyZenith: THREE.Color, sunDir: THREE.Vector3): void
}

const WATER_TEX_N = 241

/** RGBA8: R depth/24, G/B flow (0.5 +- 0.5), A divide signed distance (sd/240 + 0.5). */
function buildWaterDataTexture(world: WorldModel): THREE.DataTexture {
  const n = WATER_TEX_N
  const data = new Uint8Array(n * n * 4)
  const sp = world.layout.spillway
  const intake = world.layout.powerhouse.intake_xz
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = -HALF_WORLD + (i / (n - 1)) * WORLD_SIZE
      const z = -HALF_WORLD + (j / (n - 1)) * WORLD_SIZE
      const sd = world.damUpstreamSignedDistance(x, z)
      const ty = world.getTerrainHeight(x, z)
      const level = sd > 0 ? world.RESERVOIR_WATER_Y : world.RIVER_WATER_Y
      const depth = level - ty
      let fx = 0
      let fz = 0
      if (sd > 0) {
        // reservoir converges gently toward the power intake and the spillway weir (0.08–0.25 m/s)
        const di = Math.hypot(intake[0] - x, intake[1] - z)
        const ds = Math.hypot(sp.weir_center[0] - x, sp.weir_center[1] - z)
        const tx = di < ds ? intake[0] : sp.weir_center[0]
        const tz = di < ds ? intake[1] : sp.weir_center[1]
        const L = Math.hypot(tx - x, tz - z) || 1
        const speed = clamp(1 - Math.min(di, ds) / 700, 0.32, 1)
        fx = ((tx - x) / L) * speed
        fz = ((tz - z) / L) * speed
      } else {
        ;[fx, fz] = world.riverFlowAt(x, z)
      }
      // texture row 0 = north (v = 1 after flipY=false mapping below)
      const k = (j * n + i) * 4
      data[k] = clamp(Math.round((depth / 24) * 255), 0, 255)
      data[k + 1] = clamp(Math.round((0.5 + 0.5 * fx) * 255), 0, 255)
      data[k + 2] = clamp(Math.round((0.5 + 0.5 * fz) * 255), 0, 255)
      data[k + 3] = clamp(Math.round((sd / 240 + 0.5) * 255), 0, 255)
    }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  tex.flipY = false
  tex.needsUpdate = true
  return tex
}

const WATER_VERT = /* glsl */ `
uniform float uTime; uniform float uWave; uniform float uLevel; uniform sampler2D uWaterData;
varying vec3 vWorldPos; varying vec3 vNormalW; varying vec2 vXZ; varying float vDepth;
vec2 dataUv(vec2 xz) { return vec2((xz.x + ${HALF_WORLD.toFixed(1)}) / ${WORLD_SIZE.toFixed(1)}, (xz.y + ${HALF_WORLD.toFixed(1)}) / ${WORLD_SIZE.toFixed(1)}); }
vec3 gerstnerWave(vec4 wave, vec3 p, inout vec3 tangent, inout vec3 binormal) {
  float steepness = wave.z; float wavelength = wave.w;
  float k = 2.0 * 3.14159265 / wavelength; float c = sqrt(9.8 / k);
  vec2 d = normalize(wave.xy); float f = k * (dot(d, p.xz) - c * uTime); float a = steepness / k;
  tangent += vec3(-d.x * d.x * (steepness * sin(f)), d.x * (steepness * cos(f)), -d.x * d.y * (steepness * sin(f)));
  binormal += vec3(-d.x * d.y * (steepness * sin(f)), d.y * (steepness * cos(f)), -d.y * d.y * (steepness * sin(f)));
  return vec3(d.x * (a * cos(f)), a * sin(f), d.y * (a * cos(f)));
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 wd = texture2D(uWaterData, dataUv(wp.xz));
  float depth = wd.r * 24.0;
  float damp = smoothstep(0.0, 2.2, depth) * uWave;
  vec3 tangent = vec3(1.0, 0.0, 0.0); vec3 binormal = vec3(0.0, 0.0, 1.0);
  vec3 p = wp.xyz; vec3 disp = vec3(0.0);
  disp += gerstnerWave(vec4(1.0, 0.31, 0.055 * damp, 31.0), p, tangent, binormal);
  disp += gerstnerWave(vec4(-0.42, 1.0, 0.045 * damp, 19.0), p, tangent, binormal);
  disp += gerstnerWave(vec4(0.73, -0.69, 0.035 * damp, 11.5), p, tangent, binormal);
  disp += gerstnerWave(vec4(-0.91, -0.37, 0.028 * damp, 6.7), p, tangent, binormal);
  p += disp;
  vNormalW = normalize(cross(binormal, tangent)); // refined per-fragment below
  vWorldPos = p; vXZ = wp.xz; vDepth = depth;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const WATER_FRAG = /* glsl */ `
uniform float uTime; uniform float uKind; uniform float uFlowSpeed; uniform sampler2D uWaterData; uniform float uWave;
uniform vec3 uSkyHorizon; uniform vec3 uSkyZenith; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uDayFactor;
uniform vec3 uShallow; uniform vec3 uDeep; uniform vec2 uFoamA; uniform vec2 uFoamB; uniform float uWetness;
uniform vec3 fogColor; uniform float fogDensity;
varying vec3 vWorldPos; varying vec3 vNormalW; varying vec2 vXZ; varying float vDepth;
vec2 dataUv(vec2 xz) { return vec2((xz.x + ${HALF_WORLD.toFixed(1)}) / ${WORLD_SIZE.toFixed(1)}, (xz.y + ${HALF_WORLD.toFixed(1)}) / ${WORLD_SIZE.toFixed(1)}); }
vec2 hash22(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float voronoiEdge(vec2 x) {
  vec2 n = floor(x); vec2 f = fract(x); float md = 8.0; float md2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); vec2 o = hash22(n + g); vec2 r = g + o - f; float d = dot(r, r);
    if (d < md) { md2 = md; md = d; } else if (d < md2) { md2 = d; }
  }
  return sqrt(md2) - sqrt(md);
}
float ripple(vec2 uv) {
  // rotated multi-angle non-periodic ripple pattern (no polka-dot sin(x)+cos(z) grid)
  float a = sin(dot(uv, vec2(0.83, 0.56)) * 1.7 + sin(uv.y * 0.37) * 2.1);
  float b = sin(dot(uv, vec2(-0.47, 0.88)) * 2.3 + sin(uv.x * 0.29) * 1.7);
  float c = sin(dot(uv, vec2(0.21, -0.98)) * 3.1 + a);
  return (a + b * 0.6 + c * 0.35) / 1.95;
}
void main() {
  vec4 wd = texture2D(uWaterData, dataUv(vXZ));
  float sd = (wd.a - 0.5) * 240.0;
  float damSignedDist = sd;
  if (uKind < 0.5 && damSignedDist < 1.5) discard;   // reservoir never overhangs downstream
  if (uKind > 0.5 && damSignedDist > -1.5) discard;  // river never appears upstream
  float depth = vDepth;
  if (depth < -0.05) discard;
  vec2 flow = (wd.gb - 0.5) * 2.0;
  // dual-phase flow map
  float rate = 0.18;
  float phase0 = fract(uTime * rate); float phase1 = fract(uTime * rate + 0.5);
  float flowMix = abs(phase0 - 0.5) * 2.0;
  vec2 uvA = vXZ * 0.16 - flow * phase0 * uFlowSpeed * 6.0;
  vec2 uvB = vXZ * 0.16 - flow * phase1 * uFlowSpeed * 6.0 + vec2(0.37, 0.71);
  float rip = mix(ripple(uvA), ripple(uvB), flowMix);
  // per-fragment analytic Gerstner normal (avoids faceted glitter from interpolated vertex normals)
  vec3 tg = vec3(1.0, 0.0, 0.0); vec3 bn = vec3(0.0, 0.0, 1.0);
  float dampF = smoothstep(0.0, 2.2, depth) * uWave;
  vec4 W[4]; W[0] = vec4(1.0, 0.31, 0.055, 31.0); W[1] = vec4(-0.42, 1.0, 0.045, 19.0); W[2] = vec4(0.73, -0.69, 0.035, 11.5); W[3] = vec4(-0.91, -0.37, 0.028, 6.7);
  for (int i = 0; i < 4; i++) {
    float st = W[i].z * dampF; float k = 6.2831853 / W[i].w; float c = sqrt(9.8 / k); vec2 d = normalize(W[i].xy);
    float f = k * (dot(d, vXZ) - c * uTime);
    tg += vec3(-d.x * d.x * st * sin(f), d.x * st * cos(f), -d.x * d.y * st * sin(f));
    bn += vec3(-d.x * d.y * st * sin(f), d.y * st * cos(f), -d.y * d.y * st * sin(f));
  }
  float distFade = 1.0 - smoothstep(120.0, 700.0, length(cameraPosition - vWorldPos));
  vec3 N = normalize(normalize(cross(bn, tg)) + vec3(rip * 0.05, 0.0, rip * 0.04) * distFade);
  vec3 V = normalize(cameraPosition - vWorldPos);
  // Beer–Lambert absorption
  float effDepth = max(depth, 0.0);
  vec3 body = mix(uShallow, uDeep, 1.0 - exp(-effDepth * 0.52));
  // Voronoi caustics in the shallows (dual panning)
  float cz = voronoiEdge(vXZ * 0.22 + uTime * 0.05) * voronoiEdge(vXZ * 0.31 - uTime * 0.04);
  body += vec3(0.85, 1.0, 0.9) * smoothstep(0.02, 0.0, cz) * 0.22 * (1.0 - smoothstep(0.0, 3.5, effDepth)) * uDayFactor;
  // Schlick Fresnel sky reflection
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, clamp(R.y * 1.6, 0.0, 1.0));
  vec3 col = mix(body, sky, clamp(fres * 0.85, 0.0, 0.85));
  // sun glitter
  vec3 H = normalize(uSunDir + V);
  float spec = (pow(max(dot(N, H), 0.0), 380.0) * 1.6 + pow(max(dot(N, H), 0.0), 40.0) * 0.12) * uDayFactor;
  col += uSunColor * spec;
  // foam: shoreline + plunge pool / tailrace outlet churn
  float shoreFoam = (1.0 - smoothstep(0.05, 0.7, effDepth)) * smoothstep(-0.25, 0.6, ripple(vXZ * 0.9 + uTime * 0.3));
  float dA = length(vXZ - uFoamA); float dB = length(vXZ - uFoamB);
  float churn = (1.0 - smoothstep(4.0, 34.0, min(dA, dB))) * (0.55 + 0.45 * ripple(vXZ * 1.3 - flow * uTime * 4.0));
  float foam = clamp(max(shoreFoam * 0.75, churn), 0.0, 1.0);
  col = mix(col, vec3(0.95, 0.98, 1.0), foam * 0.85);
  col *= mix(1.0, 0.9, uWetness);
  float alpha = mix(0.55, 0.94, smoothstep(0.0, 2.5, effDepth));
  alpha = max(alpha, foam * 0.9) * smoothstep(-0.05, 0.12, depth);
  // exponential fog (matches scene FogExp2)
  float fogDepth = length(vWorldPos - cameraPosition);
  float fogFactor = 1.0 - exp(-fogDensity * fogDensity * fogDepth * fogDepth);
  col = mix(col, fogColor, clamp(fogFactor, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`

function makeWaterMesh(world: WorldModel, dataTex: THREE.DataTexture, kind: 'reservoir' | 'river', level: number, foamA: XZ, foamB: XZ) {
  // extends 200 m beyond the DEM window so lake/river continue into the amphitheater skirt
  const geo = new THREE.PlaneGeometry(WORLD_SIZE + 400, WORLD_SIZE + 400, 320, 320)
  geo.rotateX(-Math.PI / 2)
  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uWave: { value: kind === 'reservoir' ? 1.0 : 0.45 },
        uLevel: { value: level },
        uKind: { value: kind === 'reservoir' ? 0 : 1 },
        uFlowSpeed: { value: kind === 'reservoir' ? 0.12 : 0.9 },
        uWaterData: { value: dataTex },
        uSkyHorizon: { value: new THREE.Color('#dcefff') },
        uSkyZenith: { value: new THREE.Color('#3f86d8') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
        uSunColor: { value: new THREE.Color('#fff2d6') },
        uDayFactor: { value: 1 },
        uShallow: { value: new THREE.Color(kind === 'reservoir' ? '#5fc3b0' : '#7cc9b5') },
        uDeep: { value: new THREE.Color(kind === 'reservoir' ? '#0f5a5c' : '#1d6f68') },
        uFoamA: { value: new THREE.Vector2(foamA[0], foamA[1]) },
        uFoamB: { value: new THREE.Vector2(foamB[0], foamB[1]) },
        uWetness: { value: 0 },
      },
    ]),
  })
  mat.uniforms.uWaterData.value = dataTex
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.y = level
  mesh.name = kind === 'reservoir' ? 'NaHangReservoirWater' : 'SongGamRiverWater'
  mesh.renderOrder = 2
  void world
  return mesh
}

// ---------------------------------------------------------------------------------------------
// Structures
// ---------------------------------------------------------------------------------------------
const concreteMat = new THREE.MeshStandardMaterial({ color: '#cfd0ca', roughness: 0.86, metalness: 0.02 })
const concreteDarkMat = new THREE.MeshStandardMaterial({ color: '#a7aaa4', roughness: 0.9, metalness: 0.02 })
const steelMat = new THREE.MeshStandardMaterial({ color: '#4f6f8a', roughness: 0.74, metalness: 0.08 })
const gateMat = new THREE.MeshStandardMaterial({ color: '#d9673f', roughness: 0.76, metalness: 0.06 })
const railMat = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.8, metalness: 0.02 })
export const lampGlowMat = new THREE.MeshStandardMaterial({ color: '#fff2c4', emissive: '#ffcf70', emissiveIntensity: 0.6, roughness: 0.5 })

function boxBetween(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, thick: number): THREE.BufferGeometry {
  const len = Math.hypot(bx - ax, bz - az)
  const g = new THREE.BoxGeometry(thick, y1 - y0, len + 0.02)
  g.rotateY(Math.atan2(bx - ax, bz - az))
  g.translate((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2)
  return g
}

/** Offset a polyline laterally (+ = right of travel in +X east/+Z south frame). */
function offsetPolyline(pts: XZ[], off: number, step = 4): XZ[] {
  const cum = cumulativeLengths(pts)
  const total = cum[cum.length - 1]
  const out: XZ[] = []
  const n = Math.max(2, Math.ceil(total / step) + 1)
  for (let k = 0; k < n; k++) {
    const p = pointAtStation(pts, cum, (k / (n - 1)) * total)
    out.push([p.x - p.tz * off, p.z + p.tx * off])
  }
  return out
}

function buildDamStructures(world: WorldModel, group: THREE.Group) {
  const crest = world.damAxis.crestLine
  const Y = world.DAM_CREST_Y
  const total = world.damAxis.crestLength
  const portal = 14 // open portals at both crest ends where the crest road meets QL279 / abutment road
  // Upstream wave wall (reservoir side = LEFT of travel -> negative offset)
  const wave = offsetPolyline(crest, -(CREST_HALF_WIDTH - 0.5), 4)
  const parapet = offsetPolyline(crest, CREST_HALF_WIDTH - 0.4, 4)
  const waveGeos: THREE.BufferGeometry[] = []
  const railGeos: THREE.BufferGeometry[] = []
  const postGeos: THREE.BufferGeometry[] = []
  const lampGeos: THREE.BufferGeometry[] = []
  const lampHeadGeos: THREE.BufferGeometry[] = []
  const segLen = total / (wave.length - 1)
  for (let i = 0; i < wave.length - 1; i++) {
    const s0 = i * segLen
    if (s0 < portal || s0 > total - portal) continue
    const [ax, az] = wave[i]
    const [bx, bz] = wave[i + 1]
    waveGeos.push(boxBetween(ax, az, bx, bz, Y - 0.6, Y + 1.25, 0.6))
    const [cx, cz] = parapet[i]
    const [dx, dz] = parapet[i + 1]
    railGeos.push(boxBetween(cx, cz, dx, dz, Y + 0.95, Y + 1.08, 0.12))
    railGeos.push(boxBetween(cx, cz, dx, dz, Y + 0.5, Y + 0.6, 0.1))
    const post = new THREE.BoxGeometry(0.16, 1.1, 0.16)
    post.translate(cx, Y + 0.55, cz)
    postGeos.push(post)
    if (i % 10 === 0) {
      const pole = new THREE.CylinderGeometry(0.09, 0.12, 6.2, 6)
      pole.translate(cx, Y + 3.1, cz)
      lampGeos.push(pole)
      const head = new THREE.SphereGeometry(0.34, 10, 8)
      head.translate(cx, Y + 6.3, cz)
      lampHeadGeos.push(head)
    }
  }
  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material, name: string, shadow = true) => {
    if (!geos.length) return
    const m = new THREE.Mesh(mergeGeometries(geos), mat)
    m.name = name
    m.castShadow = shadow
    m.receiveShadow = true
    m.matrixAutoUpdate = false
    m.updateMatrix()
    group.add(m)
  }
  add(waveGeos, concreteMat, 'DamWaveWall')
  add(railGeos, railMat, 'DamDownstreamRail', false)
  add(postGeos, railMat, 'DamRailPosts', false)
  add(lampGeos, steelMat, 'DamLampPoles')
  add(lampHeadGeos, lampGlowMat, 'DamLampHeads', false)

  // Phase 2.6: Interior dead-end cul-de-sac stone curb rings & red/white safety bollards
  const curbGeos: THREE.BufferGeometry[] = []
  const bollardWhiteGeos: THREE.BufferGeometry[] = []
  const bollardRedGeos: THREE.BufferGeometry[] = []
  for (const t of world.turnarounds) {
    const r = t.radius - 0.5
    const dirX = t.x - t.endX
    const dirZ = t.z - t.endZ
    const baseYaw = Math.atan2(dirX, dirZ)
    for (let k = -5; k <= 5; k++) {
      const ang = baseYaw + (k / 5) * (Math.PI * 0.65)
      const bx = t.x + Math.sin(ang) * r
      const bz = t.z + Math.cos(ang) * r
      const by = world.getTerrainHeight(bx, bz)
      const curb = new THREE.BoxGeometry(0.45, 0.28, 1.35)
      curb.rotateY(ang + Math.PI / 2)
      curb.translate(bx, by + 0.14, bz)
      curbGeos.push(curb)
      if (k % 2 === 0) {
        const bw = new THREE.CylinderGeometry(0.14, 0.16, 0.72, 8)
        bw.translate(bx, by + 0.36, bz)
        bollardWhiteGeos.push(bw)
        const br = new THREE.CylinderGeometry(0.145, 0.145, 0.24, 8)
        br.translate(bx, by + 0.56, bz)
        bollardRedGeos.push(br)
      }
    }
  }
  add(curbGeos, concreteDarkMat, 'TurnaroundStoneCurbs', false)
  add(bollardWhiteGeos, railMat, 'TurnaroundBollardWhite', false)
  add(bollardRedGeos, gateMat, 'TurnaroundBollardRed', false)
}

function buildSpillway(world: WorldModel, group: THREE.Group): { chuteWaterMats: THREE.ShaderMaterial[]; sprayPoints: THREE.Points } {
  const sp = world.layout.spillway
  const [wx, wz] = sp.weir_center
  const [ux, uz] = sp.weir_dir // along the weir (bridge direction)
  const [fx, fz] = sp.flow_dir
  const deckY = world.DAM_CREST_Y
  const bays = sp.bays
  const pierT = 3.2
  const span = sp.weir_width_m
  const bayW = (span - pierT * (bays + 1)) / bays
  const geosPier: THREE.BufferGeometry[] = []
  const geosGateClosed: THREE.BufferGeometry[] = []
  const geosDeck: THREE.BufferGeometry[] = []
  const geosRail: THREE.BufferGeometry[] = []
  const yaw = Math.atan2(fx, fz)
  const place = (g: THREE.BufferGeometry, along: number, flowOff: number, y: number) => {
    g.rotateY(yaw)
    g.translate(wx + ux * along + fx * flowOff, y, wz + uz * along + fz * flowOff)
    return g
  }
  const floor = sp.sill_y
  // weir sill / ogee crest block
  geosPier.push(place(new THREE.BoxGeometry(span, 6, 14), 0, 2, floor - 3))
  for (let p = 0; p <= bays; p++) {
    const along = -span / 2 + pierT / 2 + p * (bayW + pierT)
    // pier with rounded upstream nose
    geosPier.push(place(new THREE.BoxGeometry(pierT, deckY - floor + 1, 22), along, 0, (deckY + floor) / 2))
    const nose = new THREE.CylinderGeometry(pierT / 2, pierT / 2, deckY - floor + 1, 12)
    geosPier.push(place(nose, along, -11, (deckY + floor) / 2))
  }
  // radial (Tainter) gates — curved skin plates; open bays are lifted clear of the flow
  for (let b = 0; b < bays; b++) {
    const along = -span / 2 + pierT + bayW / 2 + b * (bayW + pierT)
    const open = sp.open_bays.includes(b)
    const R = 16
    const skin = new THREE.CylinderGeometry(R, R, bayW - 0.3, 24, 1, true, -0.42, 0.84)
    skin.rotateZ(Math.PI / 2)
    // pivot sits downstream; skin arc faces upstream
    skin.translate(0, 0, 0)
    const lift = open ? 7.5 : 0
    const g = place(skin, along, 13 - R * Math.cos(0) + 0.2, floor + 6.2 + lift)
    geosGateClosed.push(g)
  }
  // bridge deck + parapets across the spillway at crest height (OSM 938726543)
  const [b0, b1] = world.layout.dam.spillway_bridge
  geosDeck.push(boxBetween(b0[0], b0[1], b1[0], b1[1], deckY - 1.4, deckY, 7.6))
  const bl = Math.hypot(b1[0] - b0[0], b1[1] - b0[1])
  const bnx = -(b1[1] - b0[1]) / bl
  const bnz = (b1[0] - b0[0]) / bl
  for (const side of [-1, 1]) {
    const ox = bnx * side * 3.6
    const oz = bnz * side * 3.6
    geosRail.push(boxBetween(b0[0] + ox, b0[1] + oz, b1[0] + ox, b1[1] + oz, deckY, deckY + 1.05, 0.28))
  }
  // chute training walls
  const cl = sp.centerline
  const clCum = cumulativeLengths(cl)
  const L = clCum[clCum.length - 1]
  const wallGeos: THREE.BufferGeometry[] = []
  const nSeg = 40
  const halfAt = (s: number) => sp.weir_width_m / 2 + (sp.end_width_m / 2 - sp.weir_width_m / 2) * Math.min(1, Math.max(0, s / (L * 0.7)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, s / (L * 0.7)))))
  for (let k = 0; k < nSeg; k++) {
    const s0 = (k / nSeg) * L
    const s1 = ((k + 1) / nSeg) * L
    const p0 = pointAtStation(cl, clCum, s0)
    const p1 = pointAtStation(cl, clCum, s1)
    for (const side of [-1, 1]) {
      const h0 = halfAt(s0) + 1.2
      const h1 = halfAt(s1) + 1.2
      const ax = p0.x - p0.tz * h0 * side
      const az = p0.z + p0.tx * h0 * side
      const bx = p1.x - p1.tz * h1 * side
      const bz = p1.z + p1.tx * h1 * side
      const fy0 = world.getRawCarvedHeight(p0.x, p0.z)
      const top = Math.max(fy0 + 5.5, Math.min(world.getTerrainHeight(ax, az) + 0.8, fy0 + 26))
      wallGeos.push(boxBetween(ax, az, bx, bz, fy0 - 2, top, 2.2))
    }
  }
  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material, name: string) => {
    const m = new THREE.Mesh(mergeGeometries(geos), mat)
    m.name = name
    m.castShadow = true
    m.receiveShadow = true
    group.add(m)
  }
  add(geosPier, concreteMat, 'SpillwayPiersAndWeir')
  add(geosGateClosed, gateMat, 'SpillwayTainterGates')
  add(geosDeck, concreteDarkMat, 'SpillwayBridgeDeck')
  add(geosRail, railMat, 'SpillwayBridgeParapets')
  add(wallGeos, concreteDarkMat, 'SpillwayChuteTrainingWalls')

  // chute water ribbons for open bays (flow accelerates downhill: vUv.y 1 -> 0 in time)
  const chuteWaterMats: THREE.ShaderMaterial[] = []
  for (const b of sp.open_bays) {
    const alongC = -span / 2 + pierT + bayW / 2 + b * (bayW + pierT)
    const frac = alongC / (span / 2) // -1..1 relative lateral position, preserved as the chute narrows
    const n = 90
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    for (let k = 0; k <= n; k++) {
      const s = -6 + (k / n) * (L + 6)
      const p = pointAtStation(cl, clCum, Math.max(0, s))
      const hw = halfAt(Math.max(0, s))
      const cx = p.x - p.tz * frac * hw * -1
      const cz = p.z + p.tx * frac * hw * -1
      const w = (bayW / span) * hw * 2 * 0.92
      const y = (s < 0 ? world.RESERVOIR_WATER_Y - 0.2 + (s / 6) * 0 : world.getRawCarvedHeight(cx, cz) + 0.7)
      for (const side of [-1, 1]) {
        pos.push(cx - p.tz * (w / 2) * side, y, cz + p.tx * (w / 2) * side)
        uv.push(side < 0 ? 0 : 1, 1 - k / n)
      }
      if (k < n) {
        const base = k * 2
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          float accel = 1.0 + (1.0 - vUv.y) * 2.5;            // gravity: faster further down the chute
          vec2 q = vec2(vUv.x * 6.0, vUv.y * 40.0 + uTime * 6.0 * accel);
          float streak = n(q) * 0.6 + n(q * 2.3) * 0.4;
          float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
          vec3 c = mix(vec3(0.62, 0.86, 0.88), vec3(0.97, 0.99, 1.0), smoothstep(0.35, 0.8, streak));
          gl_FragColor = vec4(c, (0.72 + 0.25 * streak) * edge);
          #include <colorspace_fragment>
        }`,
    })
    const mesh = new THREE.Mesh(g, mat)
    mesh.name = `SpillwayChuteWater_bay${b}`
    mesh.renderOrder = 3
    group.add(mesh)
    chuteWaterMats.push(mat)
  }
  // plunge-pool spray (soft radial sprites, never square points)
  const end = pointAtStation(cl, clCum, L)
  const sprayN = 260
  const sp3 = new Float32Array(sprayN * 3)
  const seeds = new Float32Array(sprayN)
  for (let i = 0; i < sprayN; i++) {
    seeds[i] = Math.random()
    sp3[i * 3] = end.x
    sp3[i * 3 + 1] = world.RIVER_WATER_Y
    sp3[i * 3 + 2] = end.z
  }
  const sprayGeo = new THREE.BufferGeometry()
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sp3, 3))
  sprayGeo.setAttribute('seed', new THREE.BufferAttribute(seeds, 1))
  const sprayPoints = new THREE.Points(sprayGeo, new THREE.PointsMaterial({ size: 3.2, map: softDotTexture(), transparent: true, depthWrite: false, opacity: 0.55, color: '#f2fbff' }))
  sprayPoints.name = 'SpillwayPlungeSpray'
  sprayPoints.userData.center = [end.x, end.z]
  group.add(sprayPoints)
  return { chuteWaterMats, sprayPoints }
}

let _softDot: THREE.CanvasTexture | null = null
export function softDotTexture(): THREE.CanvasTexture {
  if (_softDot) return _softDot
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.45, 'rgba(255,255,255,0.55)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  _softDot = new THREE.CanvasTexture(c)
  return _softDot
}

function buildIntakeAndPenstocks(world: WorldModel, group: THREE.Group) {
  const ph = world.layout.powerhouse
  const [ix, iz] = ph.intake_xz
  const bedY = world.getTerrainHeight(ix, iz)
  const topY = world.DAM_CREST_Y + 4
  const geos: THREE.BufferGeometry[] = []
  const tower = new THREE.BoxGeometry(14, topY - bedY, 11)
  tower.translate(ix, (topY + bedY) / 2, iz)
  geos.push(tower)
  const roof = new THREE.BoxGeometry(16, 1.2, 13)
  roof.translate(ix, topY + 0.6, iz)
  geos.push(roof)
  // trash-rack piers on the reservoir face
  const back = [Math.sin(ph.yaw + Math.PI), Math.cos(ph.yaw + Math.PI)]
  for (let k = -2; k <= 2; k++) {
    const p = new THREE.BoxGeometry(0.9, topY - bedY, 0.9)
    const side = [Math.cos(ph.yaw), -Math.sin(ph.yaw)]
    p.translate(ix + side[0] * k * 2.8 + back[0] * 6, (topY + bedY) / 2, iz + side[1] * k * 2.8 + back[1] * 6)
    geos.push(p)
  }
  const m = new THREE.Mesh(mergeGeometries(geos), concreteMat)
  m.name = 'PowerIntakeTower'
  m.castShadow = true
  group.add(m)
  // gantry crane on top
  const gantry = new THREE.Mesh(new THREE.BoxGeometry(15, 0.8, 1.0), gateMat)
  gantry.position.set(ix, topY + 6, iz)
  gantry.rotation.y = ph.yaw
  group.add(gantry)
  for (const sx of [-7, 7]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 5.4, 0.7), gateMat)
    leg.position.set(ix + Math.cos(ph.yaw) * sx, topY + 3.3, iz - Math.sin(ph.yaw) * sx)
    group.add(leg)
  }
  // access footbridge from the abutment road (nearest walkable point on the divide side)
  const shore = world.layout.dam.water_divide.reduce(
    (best, p) => (Math.hypot(p[0] - ix, p[1] - iz) < Math.hypot(best[0] - ix, best[1] - iz) ? p : best),
    world.layout.dam.water_divide[0],
  )
  const fb = new THREE.Mesh(boxBetween(ix, iz, shore[0], shore[1], world.DAM_CREST_Y - 0.8, world.DAM_CREST_Y, 3.0), concreteDarkMat)
  fb.name = 'IntakeAccessFootbridge'
  group.add(fb)

  // three steel penstocks: from the powerhouse back wall up the abutment slope to a tunnel portal
  const front = [Math.sin(ph.yaw), Math.cos(ph.yaw)]
  const side = [Math.cos(ph.yaw), -Math.sin(ph.yaw)]
  const pipes: THREE.BufferGeometry[] = []
  for (const k of [-1, 0, 1]) {
    const pts: THREE.Vector3[] = []
    for (let s = 0; s <= 56; s += 4) {
      const x = ph.x - front[0] * (ph.d / 2 + s) + side[0] * k * 8
      const z = ph.z - front[1] * (ph.d / 2 + s) + side[1] * k * 8
      const ground = world.getTerrainHeight(x, z)
      pts.push(new THREE.Vector3(x, Math.max(ground + 1.6, (world.pads.find((p) => p.id === ph.id)?.padY ?? ground) + 3 + s * 0.05), z))
    }
    pipes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 1.25, 10, false))
  }
  const pm = new THREE.Mesh(mergeGeometries(pipes), steelMat)
  pm.name = 'Penstocks'
  pm.castShadow = true
  group.add(pm)
  // tunnel portal at the upper end
  const pe = [ph.x - front[0] * (ph.d / 2 + 58), ph.z - front[1] * (ph.d / 2 + 58)]
  const portal = new THREE.Mesh(new THREE.BoxGeometry(30, 12, 4), concreteDarkMat)
  portal.position.set(pe[0], world.getTerrainHeight(pe[0], pe[1]) + 4, pe[1])
  portal.rotation.y = ph.yaw
  portal.name = 'PenstockTunnelPortal'
  group.add(portal)

  // tailrace canal walls
  const tr = ph.tailrace
  const walls: THREE.BufferGeometry[] = []
  for (const off of [-11.5, 11.5]) {
    const line = offsetPolyline(tr, off, 3)
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i]
      const [bx, bz] = line[i + 1]
      const top = Math.max(world.RIVER_WATER_Y + 3, world.getTerrainHeight(ax, az) + 0.6)
      walls.push(boxBetween(ax, az, bx, bz, world.RIVER_WATER_Y - 4.5, top, 1.4))
    }
  }
  const wm = new THREE.Mesh(mergeGeometries(walls), concreteDarkMat)
  wm.name = 'TailraceCanalWalls'
  wm.receiveShadow = true
  group.add(wm)
}

export function createWaterAndDam(world: WorldModel): WaterAnimationHandle {
  const group = new THREE.Group()
  group.name = 'NaHangV2WaterAndDam'
  const dataTex = buildWaterDataTexture(world)
  const sp = world.layout.spillway
  const chuteEnd = sp.centerline[sp.centerline.length - 1]
  const tailEnd = world.layout.powerhouse.tailrace[0]
  const reservoir = makeWaterMesh(world, dataTex, 'reservoir', world.RESERVOIR_WATER_Y, [sp.weir_center[0], sp.weir_center[1]], [9999, 9999])
  const river = makeWaterMesh(world, dataTex, 'river', world.RIVER_WATER_Y, chuteEnd, tailEnd)
  group.add(reservoir, river)
  const structures = new THREE.Group()
  structures.name = 'DamStructures'
  buildDamStructures(world, structures)
  const { chuteWaterMats, sprayPoints } = buildSpillway(world, structures)
  buildIntakeAndPenstocks(world, structures)
  group.add(structures)

  const sprayPos = sprayPoints.geometry.attributes.position as THREE.BufferAttribute
  const sprayCenter = sprayPoints.userData.center as [number, number]
  const seeds = (sprayPoints.geometry.attributes.seed as THREE.BufferAttribute).array as Float32Array
  const waterMats = [reservoir.material as THREE.ShaderMaterial, river.material as THREE.ShaderMaterial]
  return {
    group,
    update(elapsedSec, waveMultiplier, skyHorizon, skyZenith, sunDir) {
      for (const m of waterMats) {
        m.uniforms.uTime.value = elapsedSec
        m.uniforms.uSkyHorizon.value.copy(skyHorizon)
        m.uniforms.uSkyZenith.value.copy(skyZenith)
        m.uniforms.uSunDir.value.copy(sunDir)
        m.uniforms.uDayFactor.value = sharedTerrainUniforms.uDayFactor.value
        m.uniforms.uSunColor.value.copy(sharedTerrainUniforms.uSunColor.value)
        m.uniforms.uWetness.value = sharedTerrainUniforms.uWetness.value
      }
      waterMats[0].uniforms.uWave.value = 1.0 * waveMultiplier
      waterMats[1].uniforms.uWave.value = 0.45 * waveMultiplier
      for (const m of chuteWaterMats) m.uniforms.uTime.value = elapsedSec
      // spray: ballistic arcs from the flip-bucket impact zone
      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i]
        const life = (elapsedSec * 0.55 + s) % 1
        const ang = s * 40.0
        const r = 2 + life * (8 + s * 14)
        sprayPos.setXYZ(i, sprayCenter[0] + Math.cos(ang) * r, world.RIVER_WATER_Y + 0.5 + Math.sin(life * Math.PI) * (6 + s * 9), sprayCenter[1] + Math.sin(ang) * r)
      }
      sprayPos.needsUpdate = true
    },
  }
}

export function closestRoadStation(world: WorldModel, x: number, z: number) {
  const info = world.getRoadInfo(x, z)
  return info.road ? closestOnPolyline(x, z, info.road.points, info.road.cum) : null
}
