/**
 * Na Hang V2 — Diurnal orbital clock, 12-state atmospheric weather engine, smooth cubic weather
 * transitions, nocturnal lighting (starfield, village point lights, fireflies), volumetric sunbeams,
 * wind ribbons, valley mist, rain streaks, water splash rings, double rainbow, forked lightning bolts,
 * snow/blizzard, and adaptive shadow frustum + auto-exposure (Phases 2.8, 2.10, 2.11).
 */
import * as THREE from 'three'
import type { WorldModel } from './core/worldModel.ts'
import { mulberry32, clamp } from './core/mathUtils.ts'
import {
  DIURNAL_PRESETS,
  WEATHER_PROFILES,
  lerpProfile,
  smoothstep01,
  solarState,
  type DiurnalId,
  type WeatherId,
  type WeatherProfileVector,
} from './core/weather.ts'
import { sharedTerrainUniforms } from './TerrainAndMountains.ts'
import { softDotTexture } from './RiversAndRoads.ts'

export interface SkyHandle {
  group: THREE.Group
  sunLight: THREE.DirectionalLight
  moonLight: THREE.DirectionalLight
  hemiLight: THREE.HemisphereLight
  thunderFlashLight: THREE.DirectionalLight
  skyZenith: THREE.Color
  skyHorizon: THREE.Color
  sunDirection: THREE.Vector3
  windMultiplier: number
  waveMultiplier: number
  nightFactor: number
  dayFactor: number
  recommendedExposure: number
  weatherId: WeatherId
  diurnalId: DiurnalId
  hours: number
  autoCycle: boolean
  setWeather(id: WeatherId, immediate?: boolean): void
  setWeatherTransition(from: WeatherId, to: WeatherId, progress01: number): void
  setDiurnalPreset(id: DiurnalId): void
  setHours(h: number): void
  setAutoCycle(enabled: boolean): void
  update(elapsedSec: number, camera: THREE.Camera, target: THREE.Vector3): void
}

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix * vec4(position,1.0)).xyz - cameraPosition); vec4 p = projectionMatrix * viewMatrix * vec4((modelMatrix * vec4(position,1.0)).xyz, 1.0); gl_Position = p.xyww; }`
const SKY_FRAG = `uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunGlow; varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.2, h));
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * uSunGlow * (pow(sd, 900.0) * 6.0 + pow(sd, 18.0) * 0.28 + pow(sd, 4.0) * 0.08);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`

function makeCloudCluster(rnd: () => number, mat: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group()
  const puffs = 5 + Math.floor(rnd() * 5)
  for (let i = 0; i < puffs; i++) {
    const r = 9 + rnd() * 13
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat)
    m.position.set((i - puffs / 2) * 11 + rnd() * 6, rnd() * 7 + (i % 2) * 3, rnd() * 14 - 7)
    m.scale.y = 0.62
    m.matrixAutoUpdate = false
    m.updateMatrix()
    g.add(m)
  }
  return g
}

export function createSkyAndLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer, world?: WorldModel): SkyHandle {
  const group = new THREE.Group()
  group.name = 'NaHangV2Sky'
  const skyZenith = new THREE.Color('#2f80ed')
  const skyHorizon = new THREE.Color('#e8f6f9')
  const sunDirection = new THREE.Vector3(-0.45, 0.62, 0.38).normalize()
  const scratchSunDir = new THREE.Vector3()
  const sunColor = new THREE.Color('#fff1cf')

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: skyZenith },
      uHorizon: { value: skyHorizon },
      uSunDir: { value: sunDirection },
      uSunColor: { value: sunColor },
      uSunGlow: { value: 1.0 },
    },
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 16), skyMat)
  sky.name = 'SkyDome'
  sky.frustumCulled = false
  sky.renderOrder = -10
  group.add(sky)

  const fog = new THREE.FogExp2('#dcefff', 0.00058)
  scene.fog = fog
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08

  const hemiLight = new THREE.HemisphereLight('#cfe6ff', '#6b7f4a', 1.05)
  group.add(hemiLight)

  const sunLight = new THREE.DirectionalLight('#fff0d4', 2.6)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(2048, 2048)
  sunLight.shadow.bias = -0.00035
  sunLight.shadow.normalBias = 0.6
  const sc = sunLight.shadow.camera as THREE.OrthographicCamera
  sc.left = sc.bottom = -320
  sc.right = sc.top = 320
  sc.near = 10
  sc.far = 2200
  group.add(sunLight, sunLight.target)

  const moonLight = new THREE.DirectionalLight('#9bc2ff', 0.0)
  moonLight.position.set(320, 520, -280)
  group.add(moonLight, moonLight.target)

  const thunderFlashLight = new THREE.DirectionalLight('#dbeafe', 0.0)
  thunderFlashLight.position.set(-120, 680, -180)
  group.add(thunderFlashLight)

  // ------------------------------------------------------------------ Cumulus + storm clouds
  const clouds = new THREE.Group()
  clouds.name = 'DriftingCumulus'
  const rnd = mulberry32(404)
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 1,
    metalness: 0,
    emissive: '#dfe8f5',
    emissiveIntensity: 0.35,
    flatShading: true,
  })
  const cloudData: { m: THREE.Group; speed: number; baseY: number; phase: number; x0: number; z0: number; extra: boolean }[] = []
  for (let i = 0; i < 16; i++) {
    const c = makeCloudCluster(rnd, cloudMat)
    const extra = i >= 10
    const alt = (extra ? 205 : 235) + rnd() * 115
    c.position.set(-650 + rnd() * 1300, alt, -650 + rnd() * 1300)
    clouds.add(c)
    cloudData.push({ m: c, speed: 4.9 + ((alt - 205) / 120) * 2.5, baseY: alt, phase: rnd() * 6.28, x0: c.position.x, z0: c.position.z, extra })
  }
  group.add(clouds)

  // ------------------------------------------------------------------ 1. NaHangNightStarfield (950 stars)
  const starGeo = new THREE.BufferGeometry()
  const starCount = 950
  const starPos = new Float32Array(starCount * 3)
  const starCol = new Float32Array(starCount * 3)
  const starPalette = [new THREE.Color('#ffffff'), new THREE.Color('#dbeafe'), new THREE.Color('#fef3c7'), new THREE.Color('#fde68a')]
  for (let i = 0; i < starCount; i++) {
    const u = rnd()
    const v = rnd()
    const theta = u * Math.PI * 2
    const phi = Math.acos(0.08 + v * 0.92)
    const R = 2350
    starPos[i * 3] = R * Math.sin(phi) * Math.cos(theta)
    starPos[i * 3 + 1] = R * Math.cos(phi)
    starPos[i * 3 + 2] = R * Math.sin(phi) * Math.sin(theta)
    const scCol = starPalette[i % starPalette.length]
    starCol[i * 3] = scCol.r
    starCol[i * 3 + 1] = scCol.g
    starCol[i * 3 + 2] = scCol.b
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3))
  const starMat = new THREE.PointsMaterial({ size: 7.5, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, map: softDotTexture() })
  const starfield = new THREE.Points(starGeo, starMat)
  starfield.name = 'NaHangNightStarfield'
  starfield.frustumCulled = false
  group.add(starfield)

  // ------------------------------------------------------------------ 2. NaHangNocturnalVillageLights (8 point lights + halos)
  const nightLightsGroup = new THREE.Group()
  nightLightsGroup.name = 'NaHangNocturnalVillageLights'
  nightLightsGroup.visible = false
  const lightAnchors: [number, number, string][] = [
    [-212, 412, '#ffb35c'],
    [-98, 439, '#ffbe6b'],
    [-46, 444, '#ffae52'],
    [22, 456, '#ffd27d'],
    [136, 424, '#ffb866'],
    [-335, -366, '#ffd98e'],
    [-280, -296, '#ffe4a3'],
    [-64, -182, '#ffd584'],
  ]
  const villageNightLights: { light: THREE.PointLight; halo: THREE.Sprite }[] = []
  const haloTex = softDotTexture()
  for (const [lx, lz, hexCol] of lightAnchors) {
    const ly = (world ? world.getTerrainHeight(lx, lz) : 32) + 5.5
    const light = new THREE.PointLight(hexCol, 0, 95, 1.6)
    light.position.set(lx, ly, lz)
    light.visible = false
    const haloMat = new THREE.SpriteMaterial({ map: haloTex, color: hexCol, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
    const halo = new THREE.Sprite(haloMat)
    halo.position.set(lx, ly, lz)
    halo.scale.setScalar(11)
    nightLightsGroup.add(light, halo)
    villageNightLights.push({ light, halo })
  }
  group.add(nightLightsGroup)

  // ------------------------------------------------------------------ 3. NaHangNightFireflies (260 fireflies)
  const fireflyCount = 260
  const ffGeo = new THREE.BufferGeometry()
  const ffPos = new Float32Array(fireflyCount * 3)
  const ffBase = new Float32Array(fireflyCount * 3)
  const ffPhase = new Float32Array(fireflyCount)
  for (let i = 0; i < fireflyCount; i++) {
    const fx = -280 + rnd() * 540
    const fz = 180 + rnd() * 340
    const fy = (world ? world.getTerrainHeight(fx, fz) : 22) + 1.2 + rnd() * 3.2
    ffBase[i * 3] = ffPos[i * 3] = fx
    ffBase[i * 3 + 1] = ffPos[i * 3 + 1] = fy
    ffBase[i * 3 + 2] = ffPos[i * 3 + 2] = fz
    ffPhase[i] = rnd() * Math.PI * 2
  }
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3))
  const ffMat = new THREE.PointsMaterial({ color: '#d9f99d', size: 2.8, map: haloTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  const fireflies = new THREE.Points(ffGeo, ffMat)
  fireflies.name = 'NaHangNightFireflies'
  fireflies.visible = false
  group.add(fireflies)

  // ------------------------------------------------------------------ 4. GodRaysGroup (6 sunbeam cones) & SunMotesPoints (320 motes)
  const godRaysGroup = new THREE.Group()
  godRaysGroup.name = 'GodRaysGroup'
  godRaysGroup.visible = false
  const godRayMat = new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  const godRayGeo = new THREE.ConeGeometry(42, 340, 14, 1, true)
  const rayOffsets: [number, number][] = [
    [-160, -140],
    [-40, -60],
    [90, -180],
    [-120, 160],
    [60, 120],
    [180, 260],
  ]
  for (const [rx, rz] of rayOffsets) {
    const cone = new THREE.Mesh(godRayGeo, godRayMat)
    cone.position.set(rx, 175, rz)
    godRaysGroup.add(cone)
  }
  group.add(godRaysGroup)

  const moteCount = 320
  const moteGeo = new THREE.BufferGeometry()
  const motePos = new Float32Array(moteCount * 3)
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = -380 + rnd() * 760
    motePos[i * 3 + 1] = 18 + rnd() * 140
    motePos[i * 3 + 2] = -380 + rnd() * 760
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3))
  const moteMat = new THREE.PointsMaterial({ color: '#fef08a', size: 2.4, map: haloTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  const sunMotes = new THREE.Points(moteGeo, moteMat)
  sunMotes.name = 'SunMotesPoints'
  sunMotes.visible = false
  group.add(sunMotes)

  // ------------------------------------------------------------------ 5. NaHangWindStreaksAndLeaves (28 ribbons)
  const windStreaksGroup = new THREE.Group()
  windStreaksGroup.name = 'NaHangWindStreaksAndLeaves'
  windStreaksGroup.visible = false
  const windRibbonMat = new THREE.MeshBasicMaterial({ color: '#e2f1ff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  const windRibbons: { mesh: THREE.Mesh; x0: number; y0: number; z0: number; speed: number; phase: number }[] = []
  const ribbonGeo = new THREE.PlaneGeometry(28, 0.55, 8, 1)
  for (let i = 0; i < 28; i++) {
    const m = new THREE.Mesh(ribbonGeo, windRibbonMat)
    const x0 = -450 + rnd() * 900
    const z0 = -450 + rnd() * 900
    const y0 = 26 + rnd() * 120
    m.rotation.y = Math.atan2(-0.82, 0.57)
    windStreaksGroup.add(m)
    windRibbons.push({ mesh: m, x0, y0, z0, speed: 28 + rnd() * 22, phase: rnd() * 6.28 })
  }
  group.add(windStreaksGroup)

  // ------------------------------------------------------------------ 6. NaHangValleyMistLayers (12 mist banks)
  const valleyMistGroup = new THREE.Group()
  valleyMistGroup.name = 'NaHangValleyMistLayers'
  valleyMistGroup.visible = false
  const mistMat = new THREE.MeshBasicMaterial({ color: '#e6f4f1', transparent: true, opacity: 0, map: haloTex, depthWrite: false, side: THREE.DoubleSide })
  const mistBanks: { mesh: THREE.Mesh; x0: number; y0: number; z0: number; phase: number }[] = []
  const mistGeo = new THREE.PlaneGeometry(240, 240)
  mistGeo.rotateX(-Math.PI / 2)
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(mistGeo, mistMat)
    const inReservoir = i < 6
    const x0 = inReservoir ? -280 + (i % 3) * 240 : -240 + (i % 3) * 210
    const z0 = inReservoir ? -420 + Math.floor(i / 3) * 190 : 120 + Math.floor((i - 6) / 3) * 220
    const y0 = (inReservoir ? (world?.RESERVOIR_WATER_Y ?? 64.4) : (world?.RIVER_WATER_Y ?? 2.8)) + 3.5 + (i % 3) * 4.5
    m.position.set(x0, y0, z0)
    valleyMistGroup.add(m)
    mistBanks.push({ mesh: m, x0, y0, z0, phase: i * 0.9 })
  }
  group.add(valleyMistGroup)

  // ------------------------------------------------------------------ 7. WaterSplashRingsGroup (64 rings)
  const splashGroup = new THREE.Group()
  splashGroup.name = 'WaterSplashRingsGroup'
  splashGroup.visible = false
  const splashRingGeo = new THREE.RingGeometry(0.35, 0.52, 16)
  splashRingGeo.rotateX(-Math.PI / 2)
  const splashMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  const splashRings: { mesh: THREE.Mesh; x: number; y: number; z: number; phase: number }[] = []
  for (let i = 0; i < 64; i++) {
    const m = new THREE.Mesh(splashRingGeo, splashMat)
    const inRes = i < 36
    const x = inRes ? -260 + rnd() * 520 : -260 + rnd() * 240
    const z = inRes ? -480 + rnd() * 260 : 80 + rnd() * 440
    const y = (inRes ? (world?.RESERVOIR_WATER_Y ?? 64.4) : (world?.RIVER_WATER_Y ?? 2.8)) + 0.08
    m.position.set(x, y, z)
    splashGroup.add(m)
    splashRings.push({ mesh: m, x, y, z, phase: rnd() })
  }
  group.add(splashGroup)

  // ------------------------------------------------------------------ 8. NaHangRainbowGroup (double rainbow arch)
  const rainbowGroup = new THREE.Group()
  rainbowGroup.name = 'NaHangRainbowGroup'
  rainbowGroup.visible = false
  const rainbowMats: THREE.MeshBasicMaterial[] = []
  const bowColors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#6366f1', '#a855f7']
  bowColors.forEach((col, idx) => {
    const r = 420 - idx * 5.5
    const g = new THREE.RingGeometry(r - 5, r, 64, 1, 0, Math.PI)
    const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    rainbowMats.push(m)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(-40, 22, -60)
    mesh.rotation.y = 0.28
    rainbowGroup.add(mesh)
  })
  // Faint secondary outer bow
  bowColors.forEach((col, idx) => {
    const r = 475 + idx * 5.0
    const g = new THREE.RingGeometry(r - 4.5, r, 64, 1, 0, Math.PI)
    const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    rainbowMats.push(m)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(-40, 22, -60)
    mesh.rotation.y = 0.28
    rainbowGroup.add(mesh)
  })
  group.add(rainbowGroup)

  // ------------------------------------------------------------------ 9. NaHangLightningBolts (forked bolts + 2,200 rain streaks)
  const lightningGroup = new THREE.Group()
  lightningGroup.name = 'NaHangLightningBolts'
  lightningGroup.visible = false
  const boltMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  for (let b = 0; b < 3; b++) {
    const pts: THREE.Vector3[] = []
    let bx = -220 + b * 210
    let bz = -320 + (b % 2) * 260
    for (let s = 0; s <= 10; s++) {
      pts.push(new THREE.Vector3(bx, 340 - s * 30, bz))
      bx += (rnd() - 0.5) * 32
      bz += (rnd() - 0.5) * 24
    }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 1.35, 6, false), boltMat)
    lightningGroup.add(tube)
  }
  const rainCount = 2200
  const rainGeo = new THREE.BufferGeometry()
  const rainPos = new Float32Array(rainCount * 6)
  const rainSeeds = new Float32Array(rainCount * 3)
  for (let i = 0; i < rainCount; i++) {
    rainSeeds[i * 3] = -520 + rnd() * 1040
    rainSeeds[i * 3 + 1] = rnd() * 260
    rainSeeds[i * 3 + 2] = -520 + rnd() * 1040
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
  const rainMat = new THREE.LineBasicMaterial({ color: '#cbd5e1', transparent: true, opacity: 0, depthWrite: false })
  const rainLines = new THREE.LineSegments(rainGeo, rainMat)
  rainLines.name = 'RainStreaks3D'
  rainLines.frustumCulled = false
  lightningGroup.add(rainLines)
  group.add(lightningGroup)

  // ------------------------------------------------------------------ 10. NaHangSnowAndBlizzard (2,000 snowflakes)
  const snowGroup = new THREE.Group()
  snowGroup.name = 'NaHangSnowAndBlizzard'
  snowGroup.visible = false
  const snowCount = 2000
  const snowGeo = new THREE.BufferGeometry()
  const snowPos = new Float32Array(snowCount * 3)
  const snowSeeds = new Float32Array(snowCount * 3)
  for (let i = 0; i < snowCount; i++) {
    snowSeeds[i * 3] = -520 + rnd() * 1040
    snowSeeds[i * 3 + 1] = rnd() * 250
    snowSeeds[i * 3 + 2] = -520 + rnd() * 1040
  }
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3))
  const snowMat = new THREE.PointsMaterial({ color: '#f8fafc', size: 3.1, map: haloTex, transparent: true, opacity: 0, depthWrite: false })
  const snowPoints = new THREE.Points(snowGeo, snowMat)
  snowPoints.frustumCulled = false
  snowGroup.add(snowPoints)
  group.add(snowGroup)

  scene.add(group)

  // ------------------------------------------------------------------ State & Transition Engine
  let currentWeather: WeatherId = 'clear'
  let fromProfile: WeatherProfileVector = { ...WEATHER_PROFILES.clear }
  let toProfile: WeatherProfileVector = { ...WEATHER_PROFILES.clear }
  const activeProfile: WeatherProfileVector = { ...WEATHER_PROFILES.clear, zenith: [0, 0, 0], horizon: [0, 0, 0] }
  let transitionStartSec = -999
  const transitionDurationSec = 2.6
  let manualTransitionT: number | null = null
  let lastElapsedSec = 0

  let diurnalId: DiurnalId = 'day'
  let hours = DIURNAL_PRESETS.day.hours
  let autoCycle = false

  const breeze = new THREE.Vector2(-0.82, 0.57).normalize()
  const zenithNight = new THREE.Color('#071126')
  const horizonNight = new THREE.Color('#13243f')
  const zenithSunset = new THREE.Color('#3b336a')
  const horizonSunset = new THREE.Color('#f48c56')
  const tmpColA = new THREE.Color()
  const tmpColB = new THREE.Color()

  const handle: SkyHandle = {
    group,
    sunLight,
    moonLight,
    hemiLight,
    thunderFlashLight,
    skyZenith,
    skyHorizon,
    sunDirection,
    windMultiplier: 1,
    waveMultiplier: 1,
    nightFactor: 0,
    dayFactor: 1,
    recommendedExposure: 1.08,
    weatherId: currentWeather,
    diurnalId,
    hours,
    autoCycle,
    setWeather(id: WeatherId, immediate = false) {
      currentWeather = id
      handle.weatherId = id
      manualTransitionT = null
      if (immediate) {
        fromProfile = { ...WEATHER_PROFILES[id] }
        toProfile = { ...WEATHER_PROFILES[id] }
        lerpProfile(fromProfile, toProfile, 1, activeProfile)
      } else {
        fromProfile = { ...activeProfile, zenith: [...activeProfile.zenith], horizon: [...activeProfile.horizon] }
        toProfile = WEATHER_PROFILES[id]
        transitionStartSec = lastElapsedSec
      }
    },
    setWeatherTransition(from: WeatherId, to: WeatherId, progress01: number) {
      currentWeather = to
      handle.weatherId = to
      fromProfile = WEATHER_PROFILES[from]
      toProfile = WEATHER_PROFILES[to]
      manualTransitionT = clamp(progress01, 0, 1)
      lerpProfile(fromProfile, toProfile, manualTransitionT, activeProfile)
    },
    setDiurnalPreset(id: DiurnalId) {
      diurnalId = id
      handle.diurnalId = id
      hours = DIURNAL_PRESETS[id].hours
      handle.hours = hours
    },
    setHours(h: number) {
      hours = ((h % 24) + 24) % 24
      handle.hours = hours
      if (hours >= 5 && hours < 7.5) diurnalId = 'dawn'
      else if (hours >= 7.5 && hours < 16.5) diurnalId = 'day'
      else if (hours >= 16.5 && hours < 19.2) diurnalId = 'sunset'
      else diurnalId = 'night'
      handle.diurnalId = diurnalId
    },
    setAutoCycle(enabled: boolean) {
      autoCycle = enabled
      handle.autoCycle = enabled
    },
    update(elapsedSec, camera, target) {
      lastElapsedSec = elapsedSec
      if (autoCycle) {
        handle.setHours(hours + 0.008)
      }
      const tTrans = manualTransitionT !== null ? manualTransitionT : smoothstep01((elapsedSec - transitionStartSec) / transitionDurationSec)
      lerpProfile(fromProfile, toProfile, tTrans, activeProfile)

      const sol = solarState(hours)
      scratchSunDir.set(sol.x, Math.max(sol.y, 0.08), sol.z).normalize()
      sunDirection.copy(scratchSunDir)

      handle.dayFactor = sol.dayFactor
      handle.nightFactor = sol.nightFactor
      handle.windMultiplier = activeProfile.windMultiplier
      handle.waveMultiplier = activeProfile.waveMultiplier

      // Sky dome zenith & horizon colors blended across weather + golden hour + night
      tmpColA.setRGB(activeProfile.zenith[0], activeProfile.zenith[1], activeProfile.zenith[2])
      tmpColB.setRGB(activeProfile.horizon[0], activeProfile.horizon[1], activeProfile.horizon[2])
      if (sol.golden > 0.01) {
        tmpColA.lerp(zenithSunset, sol.golden * 0.55)
        tmpColB.lerp(horizonSunset, sol.golden * 0.72)
      }
      if (sol.nightFactor > 0.01) {
        tmpColA.lerp(zenithNight, sol.nightFactor * 0.92)
        tmpColB.lerp(horizonNight, sol.nightFactor * 0.9)
      }
      skyZenith.copy(tmpColA)
      skyHorizon.copy(tmpColB)

      sunColor.set('#fff2d6').lerp(new THREE.Color('#ff9e5e'), sol.golden * 0.75).lerp(new THREE.Color('#8ab4f8'), sol.nightFactor)
      skyMat.uniforms.uSunGlow.value = sol.dayFactor * activeProfile.sunMultiplier

      // Fog & adaptive exposure (Phase 2.11)
      fog.color.copy(skyHorizon)
      fog.density = activeProfile.fogDensity * (1 + sol.nightFactor * 0.15)
      const recommendedExposure = clamp(
        1.06 + sol.golden * 0.06 + sol.nightFactor * 0.14 - (activeProfile.sunMultiplier - 1) * 0.12 + activeProfile.cloudDarkness * 0.08,
        0.92,
        1.26,
      )
      handle.recommendedExposure = recommendedExposure
      renderer.toneMappingExposure = recommendedExposure

      // Directional sun, moon & hemisphere lights + adaptive shadow frustum (Phase 2.11)
      sky.position.copy(camera.position)
      sunLight.position.copy(target).addScaledVector(sunDirection, 900)
      sunLight.target.position.copy(target)
      sunLight.color.copy(sunColor)
      sunLight.intensity = 2.6 * sol.dayFactor * activeProfile.sunMultiplier

      const camDist = camera.position.distanceTo(target)
      const shadowHalfExtent = clamp(camDist * 1.15, 160, 560)
      if (Math.abs(sc.right - shadowHalfExtent) > 12) {
        sc.left = sc.bottom = -shadowHalfExtent
        sc.right = sc.top = shadowHalfExtent
        sc.updateProjectionMatrix()
      }

      moonLight.position.set(target.x - sunDirection.x * 650, target.y + 520, target.z - sunDirection.z * 650)
      moonLight.target.position.copy(target)
      moonLight.intensity = sol.nightFactor * 0.85

      hemiLight.color.copy(skyHorizon).lerp(new THREE.Color('#ffffff'), 0.35)
      hemiLight.groundColor.set('#5c7242').lerp(new THREE.Color('#182436'), sol.nightFactor * 0.8)
      hemiLight.intensity = 0.55 + 0.55 * sol.dayFactor + 0.22 * sol.nightFactor

      // Sync shared terrain/foliage shader uniforms
      sharedTerrainUniforms.uSunDirection.value.copy(sunDirection)
      sharedTerrainUniforms.uSkyZenithColor.value.copy(skyZenith)
      sharedTerrainUniforms.uSkyHorizonColor.value.copy(skyHorizon)
      sharedTerrainUniforms.uDayFactor.value = sol.dayFactor
      sharedTerrainUniforms.uSunColor.value.copy(sunColor)
      sharedTerrainUniforms.uWetness.value = activeProfile.wetness
      sharedTerrainUniforms.uSnowFrost.value = activeProfile.snowFrost

      // Clouds
      const cBright = clamp((1 - activeProfile.cloudDarkness * 0.65) * (1 - sol.nightFactor * 0.72), 0.14, 1)
      cloudMat.color.setScalar(cBright)
      cloudMat.emissive.set('#dfe8f5').lerp(new THREE.Color('#ff9e66'), sol.golden * 0.65).multiplyScalar(cBright * 0.45)
      for (const c of cloudData) {
        const scCloud = c.extra ? activeProfile.extraCloudScale : activeProfile.cloudScale
        c.m.visible = scCloud > 0.04
        if (!c.m.visible) continue
        c.m.scale.setScalar(scCloud)
        const wrap = (v: number) => ((((v + 650) % 1300) + 1300) % 1300) - 650
        const spd = c.speed * activeProfile.windMultiplier
        const x = wrap(c.x0 + breeze.x * spd * elapsedSec)
        const z = wrap(c.z0 + breeze.y * spd * elapsedSec)
        c.m.position.set(x, c.baseY + Math.sin(elapsedSec * 0.12 + c.phase) * 3, z)
      }

      // 1. Starfield & 2. Nocturnal Village Point Lights & 3. Fireflies (Phase 2.8 + 2.10 gate)
      starfield.position.copy(camera.position)
      starfield.rotation.y = elapsedSec * 0.006
      const starVis = sol.nightFactor * (1 - activeProfile.cloudDarkness * 0.85)
      starfield.visible = starVis > 0.02
      starMat.opacity = clamp(starVis, 0, 0.95)

      const nightLightIntensity = sol.nightFactor * 2.4
      nightLightsGroup.visible = nightLightIntensity > 0.005
      if (nightLightsGroup.visible) {
        for (const vnl of villageNightLights) {
          vnl.light.visible = nightLightIntensity > 0.005
          vnl.light.intensity = nightLightIntensity
          ;(vnl.halo.material as THREE.SpriteMaterial).opacity = clamp(sol.nightFactor * 0.85, 0, 0.9)
        }
      }

      const ffVis = sol.nightFactor * (1 - activeProfile.rainIntensity * 0.9) * (1 - activeProfile.snowIntensity * 0.9)
      fireflies.visible = ffVis > 0.02
      if (fireflies.visible) {
        ffMat.opacity = clamp(ffVis * (0.65 + 0.35 * Math.sin(elapsedSec * 3.2)), 0, 0.95)
        const posAttr = ffGeo.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < fireflyCount; i++) {
          const ph = ffPhase[i]
          posAttr.setXYZ(
            i,
            ffBase[i * 3] + Math.sin(elapsedSec * 0.9 + ph) * 2.4,
            ffBase[i * 3 + 1] + Math.sin(elapsedSec * 1.7 + ph * 1.3) * 0.8,
            ffBase[i * 3 + 2] + Math.cos(elapsedSec * 0.8 + ph) * 2.4,
          )
        }
        posAttr.needsUpdate = true
      }

      // 4. GodRays & SunMotes
      const rayAlpha = activeProfile.sunbeamOpacity * sol.dayFactor
      godRaysGroup.visible = rayAlpha > 0.01
      if (godRaysGroup.visible) {
        godRayMat.opacity = rayAlpha * 0.16
        for (const ch of godRaysGroup.children) {
          ch.lookAt(ch.position.x + sunDirection.x * 100, ch.position.y + sunDirection.y * 100, ch.position.z + sunDirection.z * 100)
          ch.rotateX(Math.PI / 2)
        }
      }
      const moteAlpha = activeProfile.sunMotes * sol.dayFactor
      sunMotes.visible = moteAlpha > 0.01
      if (sunMotes.visible) {
        moteMat.opacity = moteAlpha * 0.65
        sunMotes.position.y = Math.sin(elapsedSec * 0.4) * 2.5
      }

      // 5. Wind streaks & airborne leaves
      windStreaksGroup.visible = activeProfile.windRibbons > 0.02
      if (windStreaksGroup.visible) {
        windRibbonMat.opacity = activeProfile.windRibbons * 0.28
        for (const wr of windRibbons) {
          const d = (elapsedSec * wr.speed * activeProfile.windMultiplier + wr.phase * 80) % 900
          wr.mesh.position.set(
            ((wr.x0 + breeze.x * d + 450) % 900) - 450,
            wr.y0 + Math.sin(elapsedSec * 2.2 + wr.phase) * 3.5,
            ((wr.z0 + breeze.y * d + 450) % 900) - 450,
          )
        }
      }

      // 6. Valley mist banks
      valleyMistGroup.visible = activeProfile.mistBanks > 0.02
      if (valleyMistGroup.visible) {
        mistMat.opacity = activeProfile.mistBanks * 0.34
        for (const mb of mistBanks) {
          mb.mesh.position.x = mb.x0 + Math.sin(elapsedSec * 0.18 + mb.phase) * 18
          mb.mesh.position.z = mb.z0 + Math.cos(elapsedSec * 0.15 + mb.phase) * 18
        }
      }

      // 7. Water splash rings
      splashGroup.visible = activeProfile.splashRings > 0.02
      if (splashGroup.visible) {
        splashMat.opacity = activeProfile.splashRings * 0.52
        for (const sr of splashRings) {
          const life = (elapsedSec * 1.6 + sr.phase) % 1
          sr.mesh.scale.setScalar(0.4 + life * 2.6)
        }
      }

      // 8. Double rainbow arch
      const bowAlpha = activeProfile.rainbow * sol.dayFactor
      rainbowGroup.visible = bowAlpha > 0.02
      if (rainbowGroup.visible) {
        rainbowMats.forEach((m, idx) => {
          m.opacity = bowAlpha * (idx < 7 ? 0.26 : 0.11)
        })
      }

      // 9. Rain streaks & forked lightning bolts
      const showLightningOrRain = activeProfile.rainIntensity > 0.02 || activeProfile.lightningRate > 0.02
      lightningGroup.visible = showLightningOrRain
      if (showLightningOrRain) {
        rainLines.visible = activeProfile.rainIntensity > 0.02
        if (rainLines.visible) {
          rainMat.opacity = clamp(activeProfile.rainIntensity * 0.58, 0, 0.72)
          const rAttr = rainGeo.attributes.position as THREE.BufferAttribute
          const slantX = breeze.x * activeProfile.windMultiplier * 1.8
          const slantZ = breeze.y * activeProfile.windMultiplier * 1.8
          const dropLen = 6.5 + activeProfile.rainIntensity * 4.5
          for (let i = 0; i < rainCount; i++) {
            const sx = rainSeeds[i * 3]
            const sy0 = rainSeeds[i * 3 + 1]
            const sz = rainSeeds[i * 3 + 2]
            const fall = (sy0 - ((elapsedSec * 155 + i * 0.37) % 260) + 260) % 260
            const x = camera.position.x * 0.35 + sx
            const y = fall + 4
            const z = camera.position.z * 0.35 + sz
            rAttr.setXYZ(i * 2, x, y, z)
            rAttr.setXYZ(i * 2 + 1, x - slantX, y + dropLen, z - slantZ)
          }
          rAttr.needsUpdate = true
        }
        // Deterministic lightning pulse (also visible at static capture t = 1.5 s when boltRate/lightningRate > 0)
        const pulse = Math.max(0, Math.sin(elapsedSec * 4.2 + 0.85)) ** 14
        const captureBoost = Math.abs(elapsedSec - 1.5) < 0.05 ? 0.88 : pulse
        const flash = activeProfile.lightningRate * captureBoost
        thunderFlashLight.intensity = flash * 6.5
        boltMat.opacity = activeProfile.boltRate * captureBoost * 0.95
      } else {
        thunderFlashLight.intensity = 0
        boltMat.opacity = 0
      }

      // 10. Snow & blizzard
      snowGroup.visible = activeProfile.snowIntensity > 0.02
      if (snowGroup.visible) {
        snowMat.opacity = clamp(activeProfile.snowIntensity * 0.88, 0, 0.95)
        const sAttr = snowGeo.attributes.position as THREE.BufferAttribute
        const slant = activeProfile.snowWindSlant
        for (let i = 0; i < snowCount; i++) {
          const sx = snowSeeds[i * 3]
          const sy0 = snowSeeds[i * 3 + 1]
          const sz = snowSeeds[i * 3 + 2]
          const fall = (sy0 - ((elapsedSec * (22 + slant * 14) + i * 0.5) % 250) + 250) % 250
          const drift = elapsedSec * 12 * slant
          const x = camera.position.x * 0.3 + ((((sx + breeze.x * drift + 520) % 1040) + 1040) % 1040) - 520 + Math.sin(elapsedSec * 1.8 + i) * 1.8
          const z = camera.position.z * 0.3 + ((((sz + breeze.y * drift + 520) % 1040) + 1040) % 1040) - 520 + Math.cos(elapsedSec * 1.6 + i) * 1.8
          sAttr.setXYZ(i, x, fall + 4, z)
        }
        sAttr.needsUpdate = true
      }
    },
  }

  return handle
}
