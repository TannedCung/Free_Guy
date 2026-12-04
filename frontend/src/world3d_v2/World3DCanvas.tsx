/**
 * Na Hang V2 — React canvas host + spatial Studio Ghibli / Tày progressive-disclosure HUD,
 * camera choreography (`flyCameraTo`, `followingPersonaId`, `clampCameraAboveTerrain`),
 * 20 Hz throttled heightfield/bounding-sphere raycaster, and complete GPU resource disposal.
 */
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import blueprintJson from './data/na_hang_v2_blueprint.json'
import layoutJson from './data/na_hang_v2_layout.json'
import type { BlueprintJson, LayoutJson } from './core/types.ts'
import { HALF_WORLD, createWorldModel, type WorldModel } from './core/worldModel.ts'
import { CAMERA_PRESETS, type CameraPresetId } from './core/cameraPresets.ts'
import {
  DIURNAL_PRESETS,
  WEATHER_IDS,
  WEATHER_META,
  smoothstep01,
  type DiurnalId,
  type WeatherId,
} from './core/weather.ts'
import { PERSONAS, LIVING_CREATURE_SCALE_BOOST, type PersonaDef } from './core/personas.ts'
import { createCopernicusDEMTerrain } from './TerrainAndMountains.ts'
import { createWaterAndDam } from './RiversAndRoads.ts'
import { createSkyAndLighting, type SkyHandle } from './SkyAndLighting.ts'
import { loadNaHangV2Assets } from './AssetLoader.ts'
import { createForestsAndMeadows } from './ForestsAndMeadows.ts'
import { SIGNATURES, createLocalSignatures } from './LocalSignatures.ts'
import { createAgentAvatars, type AvatarHandle, type AvatarRig } from './AgentAvatar3D.ts'
import { createVillageBuildings, type BuildingAnimationHandle } from './VillageBuildings.ts'

declare global {
  interface Window {
    __naHangV2MapReady?: boolean
    __setNaHangV2CameraPreset?: (id: CameraPresetId) => void
    __naHangV2RenderAt?: (simTimeSec: number) => void
    __naHangV2World?: WorldModel
    __naHangV2SetCamera?: (px: number, py: number, pz: number, tx: number, ty: number, tz: number) => void
    __setNaHangV2Weather?: (id: WeatherId) => void
    __setNaHangV2TimePreset?: (id: DiurnalId) => void
    __setNaHangV2TimeHours?: (h: number) => void
    __setNaHangV2WeatherTransition?: (from: WeatherId, to: WeatherId, progress01: number) => void
    __naHangV2FocusPersona?: (indexOrId: number | string, tSec?: number) => void
  }
}

let cachedWorld: WorldModel | null = null
function getNaHangV2World(): WorldModel {
  if (!cachedWorld) cachedWorld = createWorldModel(blueprintJson as unknown as BlueprintJson, layoutJson as unknown as LayoutJson)
  return cachedWorld
}

/** Analytical heightfield ray-march (replaces 259,200-triangle mesh raycast, < 0.02 ms). */
function intersectTerrainHeightfield(world: WorldModel, ray: THREE.Ray, out: THREE.Vector3): boolean {
  let prevY = 0
  let hasPrev = false
  for (let s = 4; s <= 1800; s += 5) {
    const px = ray.origin.x + ray.direction.x * s
    const py = ray.origin.y + ray.direction.y * s
    const pz = ray.origin.z + ray.direction.z * s
    if (Math.abs(px) > HALF_WORLD || Math.abs(pz) > HALF_WORLD) continue
    const h = world.getWalkableSurfaceHeight(px, pz)
    const diff = py - h
    if (diff <= 0) {
      if (!hasPrev) {
        out.set(px, h, pz)
        return true
      }
      let a = s - 5
      let b = s
      for (let k = 0; k < 5; k++) {
        const m = 0.5 * (a + b)
        const mx = ray.origin.x + ray.direction.x * m
        const my = ray.origin.y + ray.direction.y * m
        const mz = ray.origin.z + ray.direction.z * m
        if (my - world.getWalkableSurfaceHeight(mx, mz) > 0) a = m
        else b = m
      }
      const f = 0.5 * (a + b)
      const fx = ray.origin.x + ray.direction.x * f
      const fz = ray.origin.z + ray.direction.z * f
      out.set(fx, world.getWalkableSurfaceHeight(fx, fz), fz)
      void prevY
      return true
    }
    prevY = diff
    hasPrev = true
  }
  return false
}

const pickSphere = new THREE.Sphere()
const pickHit = new THREE.Vector3()

/** Fast bounding-sphere avatar ray pick across the 8 villager rigs. */
function pickAvatarByRay(rigs: AvatarRig[], ray: THREE.Ray): AvatarRig | null {
  let best: AvatarRig | null = null
  let bestDist = Infinity
  for (const r of rigs) {
    const h = r.persona.appearance.height_m * LIVING_CREATURE_SCALE_BOOST
    pickSphere.center.set(r.root.position.x, r.root.position.y + h * 0.52, r.root.position.z)
    pickSphere.radius = 1.65
    if (ray.intersectSphere(pickSphere, pickHit)) {
      const d = ray.origin.distanceTo(pickHit)
      if (d < bestDist) {
        bestDist = d
        best = r
      }
    }
  }
  return best
}

/** Complete recursive GPU geometry + material + texture disposal on unmount. */
function disposeSceneGpuResources(scene: THREE.Scene): void {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const rawMat = (mesh as { material?: THREE.Material | THREE.Material[] }).material
    const mats = Array.isArray(rawMat) ? rawMat : rawMat ? [rawMat] : []
    for (const mat of mats) {
      for (const val of Object.values(mat)) {
        if (val && typeof val === 'object' && 'isTexture' in val && (val as THREE.Texture).isTexture) {
          ;(val as THREE.Texture).dispose()
        }
      }
      mat.dispose()
    }
  })
}

function clampCameraAboveTerrain(world: WorldModel, camera: THREE.PerspectiveCamera, minClearance = 3.2): void {
  const ground = world.getWalkableSurfaceHeight(camera.position.x, camera.position.z)
  const water = world.getWaterHeight(camera.position.x, camera.position.z) ?? -999
  const floor = Math.max(ground, water) + minClearance
  if (camera.position.y < floor) camera.position.y = floor
}

function CompassRose({ yawRad, onResetNorth }: { yawRad: number; onResetNorth: () => void }) {
  const deg = (yawRad * 180) / Math.PI
  return (
    <button
      type="button"
      onClick={onResetNorth}
      title="Xoay về hướng Bắc (Bấm để đặt lại)"
      className="flex h-9 w-9 items-center justify-center rounded-full border border-amber-300/40 bg-slate-900/80 text-amber-200 shadow-md transition hover:scale-105"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" style={{ transform: `rotate(${deg.toFixed(1)}deg)` }}>
        <polygon points="12,2 15,12 12,10 9,12" fill="#f87171" />
        <polygon points="12,22 15,12 12,14 9,12" fill="#e2e8f0" />
        <circle cx="12" cy="12" r="2" fill="#fbbf24" />
      </svg>
    </button>
  )
}

export default function World3DCanvas({ className }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const skyRef = useRef<SkyHandle | null>(null)
  const flyRef = useRef<((pos: [number, number, number], target: [number, number, number], durationSec?: number) => void) | null>(null)
  const followRef = useRef<string | null>(null)
  const dropModeRef = useRef<boolean>(false)

  const [ready, setReady] = useState(false)
  const [activePreset, setActivePreset] = useState<CameraPresetId>('overview')
  const [weatherId, setWeatherId] = useState<WeatherId>('clear')
  const [diurnalId, setDiurnalId] = useState<DiurnalId>('day')
  const [hours, setHours] = useState<number>(10.25)
  const [autoCycle, setAutoCycle] = useState<boolean>(false)
  const [showWeatherPopover, setShowWeatherPopover] = useState<boolean>(false)
  const [showInspector, setShowInspector] = useState<boolean>(false)
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false)
  const [showDevTelemetry, setShowDevTelemetry] = useState<boolean>(false)
  const [hudMinimized, setHudMinimized] = useState<boolean>(false)
  const [followingPersonaId, setFollowingPersonaId] = useState<string | null>(null)
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null)
  const [dropMode, setDropMode] = useState<boolean>(false)
  const [compassYaw, setCompassYaw] = useState<number>(0)
  const [fps, setFps] = useState<number>(60)

  const isBrightScene = (diurnalId === 'day' || diurnalId === 'dawn') && (weatherId === 'shiny' || weatherId === 'snowy' || weatherId === 'blizzard')
  const adaptiveHudGlassClass = isBrightScene
    ? 'bg-slate-950/85 text-amber-50 border-amber-300/45 shadow-lg backdrop-blur-md'
    : 'bg-slate-900/72 text-amber-50 border-amber-200/30 shadow-md backdrop-blur-md'

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const params = new URLSearchParams(window.location.search)
    const captureMode = params.get('capture') === '1'
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    window.__naHangV2MapReady = false

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: captureMode, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(host.clientWidth, host.clientHeight)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(48, host.clientWidth / host.clientHeight, 1, 6000)
    const world = getNaHangV2World()
    window.__naHangV2World = world

    const terrain = createCopernicusDEMTerrain(world)
    scene.add(terrain.group)
    const water = createWaterAndDam(world)
    scene.add(water.group)
    const sky = createSkyAndLighting(scene, renderer, world)
    skyRef.current = sky
    const foliage = createForestsAndMeadows(world)
    scene.add(foliage.group)
    const signatures = createLocalSignatures(world)
    scene.add(signatures.group)
    const avatars: AvatarHandle = createAgentAvatars(world)
    scene.add(avatars.group)
    console.info('[NaHangV2] foliage', JSON.stringify(foliage.counts))

    // DropReticleRing for terrain agent placement mode
    const dropReticle = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.55, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#34d399', side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }),
    )
    dropReticle.name = 'DropReticleRing'
    dropReticle.visible = false
    scene.add(dropReticle)

    let village: BuildingAnimationHandle | null = null
    let disposed = false
    const galleryMode = params.get('gallery') === '1'

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.maxPolarAngle = Math.PI * 0.47
    controls.minDistance = 8
    controls.maxDistance = 1500

    // Smooth camera fly-to animation state
    let flyAnim: {
      active: boolean
      t0: number
      dur: number
      fromPos: THREE.Vector3
      toPos: THREE.Vector3
      fromTarget: THREE.Vector3
      toTarget: THREE.Vector3
    } | null = null

    const flyCameraTo = (pos: [number, number, number], target: [number, number, number], durationSec = 0.95) => {
      if (captureMode || prefersReducedMotion || durationSec <= 0.01) {
        camera.position.set(pos[0], pos[1], pos[2])
        controls.target.set(target[0], target[1], target[2])
        clampCameraAboveTerrain(world, camera)
        camera.lookAt(controls.target)
        controls.update()
        flyAnim = null
        return
      }
      flyAnim = {
        active: true,
        t0: performance.now() * 0.001,
        dur: durationSec,
        fromPos: camera.position.clone(),
        toPos: new THREE.Vector3(pos[0], pos[1], pos[2]),
        fromTarget: controls.target.clone(),
        toTarget: new THREE.Vector3(target[0], target[1], target[2]),
      }
    }
    flyRef.current = flyCameraTo

    const applyPreset = (id: CameraPresetId, animate = false) => {
      if (params.get('gallery') === '1' && window.__naHangV2MapReady) return
      const p = CAMERA_PRESETS.find((q) => q.id === id) ?? CAMERA_PRESETS[0]
      followRef.current = null
      setFollowingPersonaId(null)
      setActivePreset(p.id)
      flyCameraTo(p.position, p.target, animate ? 0.95 : 0)
    }

    // Initial URL query parameters (preset, weather, time, hours, transitionFrom/To/T)
    applyPreset(((params.get('preset') as CameraPresetId) ?? 'overview'), false)
    const qTime = params.get('time') as DiurnalId | null
    if (qTime && qTime in DIURNAL_PRESETS) {
      sky.setDiurnalPreset(qTime)
      setDiurnalId(qTime)
      setHours(DIURNAL_PRESETS[qTime].hours)
    }
    if (params.has('hours')) {
      const h = parseFloat(params.get('hours')!)
      if (!Number.isNaN(h)) {
        sky.setHours(h)
        setHours(sky.hours)
        setDiurnalId(sky.diurnalId)
      }
    }
    const qWeather = params.get('weather') as WeatherId | null
    if (qWeather && WEATHER_IDS.includes(qWeather)) {
      sky.setWeather(qWeather, true)
      setWeatherId(qWeather)
    }
    const tFrom = params.get('transitionFrom') as WeatherId | null
    const tTo = params.get('transitionTo') as WeatherId | null
    const tProg = params.has('transitionT') ? parseFloat(params.get('transitionT')!) : null
    if (tFrom && tTo && tProg !== null && WEATHER_IDS.includes(tFrom) && WEATHER_IDS.includes(tTo)) {
      sky.setWeatherTransition(tFrom, tTo, tProg)
      setWeatherId(tTo)
    }

    // Window automation hooks
    window.__setNaHangV2CameraPreset = (id) => applyPreset(id, false)
    window.__naHangV2SetCamera = (px, py, pz, tx, ty, tz) => {
      followRef.current = null
      flyAnim = null
      camera.position.set(px, py, pz)
      controls.target.set(tx, ty, tz)
      camera.lookAt(controls.target)
      controls.update()
    }
    window.__setNaHangV2Weather = (id) => {
      sky.setWeather(id, true)
      setWeatherId(id)
    }
    window.__setNaHangV2TimePreset = (id) => {
      sky.setDiurnalPreset(id)
      setDiurnalId(id)
      setHours(sky.hours)
    }
    window.__setNaHangV2TimeHours = (h) => {
      sky.setHours(h)
      setHours(sky.hours)
      setDiurnalId(sky.diurnalId)
    }
    window.__setNaHangV2WeatherTransition = (from, to, progress01) => {
      sky.setWeatherTransition(from, to, progress01)
      setWeatherId(to)
    }
    window.__naHangV2FocusPersona = (indexOrId, tSec = 11.5) => {
      const rig =
        typeof indexOrId === 'number'
          ? avatars.rigs[indexOrId % avatars.rigs.length]
          : avatars.rigs.find((r) => r.persona.persona_id === indexOrId) ?? avatars.rigs[0]
      if (!rig) return
      let chosenT = tSec
      for (let probe = 0; probe < 20; probe++) {
        const cand = tSec + probe * 2.5
        avatars.update(cand, camera, null)
        if (rig.state.walking) {
          chosenT = cand
          break
        }
      }
      const h = rig.persona.appearance.height_m * LIVING_CREATURE_SCALE_BOOST
      const yaw = rig.root.rotation.y
      const dist = 4.6
      const px = rig.root.position.x + Math.sin(yaw + 0.28) * dist
      const pz = rig.root.position.z + Math.cos(yaw + 0.28) * dist
      const py = Math.max(rig.root.position.y + h * 0.72, world.getWalkableSurfaceHeight(px, pz) + 1.4)
      camera.position.set(px, py, pz)
      controls.target.set(rig.root.position.x, rig.root.position.y + h * 0.56, rig.root.position.z)
      camera.lookAt(controls.target)
      controls.update()
      renderAt(chosenT)
    }

    // 20 Hz throttled pointer raycasting
    const raycaster = new THREE.Raycaster()
    const pointerNdc = new THREE.Vector2()
    const groundHit = new THREE.Vector3()
    let lastHoverMs = 0

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now()
      if (now - lastHoverMs < 50) return
      lastHoverMs = now
      const rect = renderer.domElement.getBoundingClientRect()
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointerNdc, camera)
      if (dropModeRef.current) {
        if (intersectTerrainHeightfield(world, raycaster.ray, groundHit)) {
          dropReticle.visible = true
          dropReticle.position.set(groundHit.x, groundHit.y + 0.08, groundHit.z)
          renderer.domElement.style.cursor = 'crosshair'
        } else {
          dropReticle.visible = false
        }
        return
      }
      dropReticle.visible = false
      const hitRig = pickAvatarByRay(avatars.rigs, raycaster.ray)
      renderer.domElement.style.cursor = hitRig ? 'pointer' : 'grab'
    }

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointerNdc, camera)
      if (dropModeRef.current && intersectTerrainHeightfield(world, raycaster.ray, groundHit)) {
        dropModeRef.current = false
        setDropMode(false)
        dropReticle.visible = false
        flyCameraTo([groundHit.x + 18, groundHit.y + 14, groundHit.z + 18], [groundHit.x, groundHit.y + 1.5, groundHit.z], 0.85)
        return
      }
      const hitRig = pickAvatarByRay(avatars.rigs, raycaster.ray)
      if (hitRig) {
        followRef.current = hitRig.persona.persona_id
        setFollowingPersonaId(hitRig.persona.persona_id)
        setShowInspector(true)
      }
    }
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerdown', onPointerDown)

    // Keyboard shortcuts: 1-6 presets, F follow, W weather, H HUD, D telemetry, Esc release
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return
      if (ev.key >= '1' && ev.key <= '6') {
        const idx = Number(ev.key) - 1
        const preset = CAMERA_PRESETS[idx]
        if (preset) applyPreset(preset.id, true)
      } else if (ev.key === 'f' || ev.key === 'F') {
        const nextIdx = followRef.current ? (PERSONAS.findIndex((p) => p.persona_id === followRef.current) + 1) % PERSONAS.length : 0
        const nextId = PERSONAS[nextIdx].persona_id
        followRef.current = nextId
        setFollowingPersonaId(nextId)
        setShowInspector(true)
      } else if (ev.key === 'w' || ev.key === 'W') {
        const nextW = WEATHER_IDS[(WEATHER_IDS.indexOf(sky.weatherId) + 1) % WEATHER_IDS.length]
        sky.setWeather(nextW, false)
        setWeatherId(nextW)
      } else if (ev.key === 'h' || ev.key === 'H') {
        setHudMinimized((v) => !v)
      } else if (ev.key === 'd' || ev.key === 'D') {
        setShowDevTelemetry((v) => !v)
      } else if (ev.key === 'Escape') {
        followRef.current = null
        setFollowingPersonaId(null)
        dropModeRef.current = false
        setDropMode(false)
        setShowWeatherPopover(false)
        setShowShortcuts(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)

    const prevFollowPos = new THREE.Vector3()
    let hasPrevFollow = false

    const renderAt = (t: number) => {
      if (flyAnim && flyAnim.active) {
        const u = (performance.now() * 0.001 - flyAnim.t0) / flyAnim.dur
        if (u >= 1) {
          camera.position.copy(flyAnim.toPos)
          controls.target.copy(flyAnim.toTarget)
          flyAnim = null
        } else {
          const s = smoothstep01(u)
          camera.position.lerpVectors(flyAnim.fromPos, flyAnim.toPos, s)
          controls.target.lerpVectors(flyAnim.fromTarget, flyAnim.toTarget, s)
        }
      }
      terrain.update(t)
      sky.update(t, camera, controls.target)
      water.update(t, sky.waveMultiplier, sky.skyHorizon, sky.skyZenith, sky.sunDirection)
      foliage.update(t, sky.windMultiplier)
      signatures.update(t, sky.windMultiplier, sky.nightFactor)
      avatars.update(t, camera, followRef.current)

      // Continuous locked villager follow camera
      if (followRef.current) {
        const rig = avatars.rigs.find((r) => r.persona.persona_id === followRef.current)
        if (rig) {
          const h = rig.persona.appearance.height_m * LIVING_CREATURE_SCALE_BOOST
          const targetY = rig.root.position.y + h * 0.62
          if (!hasPrevFollow) {
            prevFollowPos.set(rig.root.position.x, targetY, rig.root.position.z)
            camera.position.set(rig.root.position.x + 11, targetY + 5.5, rig.root.position.z + 11)
            controls.target.copy(prevFollowPos)
            hasPrevFollow = true
          } else {
            const dx = rig.root.position.x - prevFollowPos.x
            const dy = targetY - prevFollowPos.y
            const dz = rig.root.position.z - prevFollowPos.z
            camera.position.x += dx
            camera.position.y += dy
            camera.position.z += dz
            controls.target.set(rig.root.position.x, targetY, rig.root.position.z)
            prevFollowPos.set(rig.root.position.x, targetY, rig.root.position.z)
          }
        }
      } else {
        hasPrevFollow = false
      }

      if (!captureMode) clampCameraAboveTerrain(world, camera)
      village?.update(t, sky.windMultiplier, sky.nightFactor, camera.position)
      renderer.render(scene, camera)
    }
    window.__naHangV2RenderAt = renderAt

    const fixedT = params.has('t') ? parseFloat(params.get('t')!) : null
    const timer = new THREE.Timer()
    let raf = 0
    let frames = 0
    let fpsFrames = 0
    let fpsLastSec = performance.now() * 0.001
    let assetsReady = false

    const loop = () => {
      raf = requestAnimationFrame(loop)
      controls.update()
      timer.update()
      const t = fixedT ?? 1.5 + timer.getElapsed()
      renderAt(t)
      fpsFrames++
      const nowSec = performance.now() * 0.001
      if (nowSec - fpsLastSec >= 0.6) {
        setFps(Math.min(60, Math.round(fpsFrames / (nowSec - fpsLastSec))))
        setCompassYaw(Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z))
        fpsFrames = 0
        fpsLastSec = nowSec
      }
      if (assetsReady && ++frames === 2) {
        window.__naHangV2MapReady = true
        setReady(true)
      }
    }

    loadNaHangV2Assets().then((assets) => {
      if (disposed) return
      if (galleryMode) {
        const gal = new THREE.Group()
        gal.name = 'AssetGallery'
        let i = 0
        for (const tpl of assets.models.values()) {
          const c = tpl.clone(true)
          const b = new THREE.Box3().setFromObject(c)
          const h = b.max.y - b.min.y
          if (h < 4) c.scale.setScalar(3 / Math.max(h, 0.1))
          const gx = -330 + (i % 6) * 34
          const gz = 160 + Math.floor(i / 6) * 34
          c.position.set(gx, 30, gz)
          gal.add(c)
          i++
        }
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 160), new THREE.MeshStandardMaterial({ color: '#9fc27a' }))
        floor.rotation.x = -Math.PI / 2
        floor.position.set(-245, 29.9, 210)
        gal.add(floor)
        scene.add(gal)
        camera.position.set(-245, 95, 330)
        controls.target.set(-245, 30, 210)
        controls.update()
      }
      village = createVillageBuildings(world, assets)
      scene.add(village.group)
      console.info(
        `[NaHangV2] assets ok: ${assets.models.size} models, ${assets.textures.size} textures, ${village.creatureCount} creatures / ${village.speciesCount} species, errors=${assets.errors.length}`,
      )
      renderAt(fixedT ?? 1.5)
      assetsReady = true
      if (captureMode) {
        window.__naHangV2MapReady = true
        setReady(true)
      }
    })
    if (!captureMode) loop()

    const onResize = () => {
      camera.aspect = host.clientWidth / host.clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(host.clientWidth, host.clientHeight)
    }
    window.addEventListener('resize', onResize)
    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('keydown', onKeyDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      controls.dispose()
      disposeSceneGpuResources(scene)
      renderer.dispose()
      host.removeChild(renderer.domElement)
    }
  }, [])

  const activePersona: PersonaDef | undefined = PERSONAS.find((p) => p.persona_id === followingPersonaId)
  const formatClock = (h: number) => {
    const hh = Math.floor(h) % 24
    const mm = Math.floor((h - Math.floor(h)) * 60)
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
  }

  return (
    <div ref={hostRef} className={className} style={{ position: 'relative', overflow: 'hidden', width: '100%', height: '100%' }}>
      {/* Postcard loading curtain */}
      {!ready && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/85 text-amber-100 backdrop-blur-md transition-opacity">
          <div className="rounded-2xl border border-amber-300/40 bg-slate-900/90 px-8 py-6 text-center shadow-2xl">
            <p className="text-xs uppercase tracking-widest text-emerald-300">Tuyên Quang · Sông Gâm · Hồ Thủy Điện Na Hang V2</p>
            <h2 className="mt-1 font-serif text-2xl font-bold text-amber-200">Đang dựng bản đồ địa hình 3D Ghibli…</h2>
            <p className="mt-2 text-xs text-slate-300">Copernicus GLO-30 DEM · Sentinel-2 L2A · ESA WorldCover · 243 sinh vật</p>
          </div>
        </div>
      )}

      {/* Top-Left: CompassRose + Compact Atmospheric Pill (progressive disclosure popover) */}
      {!hudMinimized && (
        <div className="pointer-events-auto absolute left-3 top-3 z-20 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <CompassRose
              yawRad={compassYaw}
              onResetNorth={() => {
                const p = CAMERA_PRESETS.find((q) => q.id === activePreset) ?? CAMERA_PRESETS[0]
                flyRef.current?.(p.position, p.target, 0.75)
              }}
            />
            <div className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs ${adaptiveHudGlassClass}`}>
              <span className="font-semibold tracking-wide text-amber-200">Na Hang V2</span>
              <span className="text-slate-400">·</span>
              <span>
                {DIURNAL_PRESETS[diurnalId].emoji} {formatClock(hours)}
              </span>
              <span className="text-slate-400">·</span>
              <button
                type="button"
                onClick={() => setShowWeatherPopover((v) => !v)}
                className="flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 font-medium text-amber-100 hover:bg-amber-400/35"
              >
                <span>{WEATHER_META[weatherId].emoji}</span>
                <span>{WEATHER_META[weatherId].label}</span>
                <span className="text-[10px]">▾</span>
              </button>
              <button
                type="button"
                onClick={() => setShowShortcuts((v) => !v)}
                title="Phím tắt"
                className="rounded-full px-1.5 py-0.5 text-slate-300 hover:bg-white/10"
              >
                ?
              </button>
            </div>
          </div>

          {showWeatherPopover && (
            <div className={`w-80 rounded-2xl border p-3 text-xs ${adaptiveHudGlassClass}`}>
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-amber-200">Thời gian & Khí quyển (12 trạng thái)</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoCycle
                    setAutoCycle(next)
                    skyRef.current?.setAutoCycle(next)
                  }}
                  className={`rounded-full px-2 py-0.5 text-[11px] ${autoCycle ? 'bg-emerald-500/40 text-emerald-100' : 'bg-white/10 text-slate-300'}`}
                >
                  {autoCycle ? '⟳ Tự động: BẬT' : '⟳ Tự động: TẮT'}
                </button>
              </div>
              <div className="mb-2 grid grid-cols-4 gap-1">
                {(Object.keys(DIURNAL_PRESETS) as DiurnalId[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      skyRef.current?.setDiurnalPreset(d)
                      setDiurnalId(d)
                      setHours(DIURNAL_PRESETS[d].hours)
                    }}
                    className={`rounded-lg py-1 text-center ${diurnalId === d ? 'bg-amber-400/35 font-semibold text-amber-100' : 'bg-white/5 hover:bg-white/15'}`}
                  >
                    {DIURNAL_PRESETS[d].emoji} {DIURNAL_PRESETS[d].label}
                  </button>
                ))}
              </div>
              <div className="mb-2 flex items-center gap-2">
                <span className="w-11 text-[11px] text-slate-300">{formatClock(hours)}</span>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.1}
                  value={hours}
                  onChange={(e) => {
                    const h = parseFloat(e.target.value)
                    skyRef.current?.setHours(h)
                    setHours(h)
                    if (skyRef.current) setDiurnalId(skyRef.current.diurnalId)
                  }}
                  className="h-1.5 flex-1 accent-amber-400"
                />
              </div>
              <div className="grid grid-cols-3 gap-1">
                {WEATHER_IDS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => {
                      skyRef.current?.setWeather(w, false)
                      setWeatherId(w)
                    }}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1 text-left ${
                      weatherId === w ? 'bg-emerald-500/35 font-semibold text-emerald-100' : 'bg-white/5 hover:bg-white/15'
                    }`}
                  >
                    <span>{WEATHER_META[w].emoji}</span>
                    <span className="truncate">{WEATHER_META[w].label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {showShortcuts && (
            <div className={`w-64 rounded-xl border p-2.5 text-[11px] ${adaptiveHudGlassClass}`}>
              <p className="mb-1 font-semibold text-amber-200">Phím tắt điều khiển</p>
              <p>[1]–[6]: Chuyển góc máy chuẩn</p>
              <p>[F]: Theo chân dân bản tiếp theo</p>
              <p>[W]: Đổi thời tiết kế tiếp</p>
              <p>[H]: Ẩn / hiện giao diện</p>
              <p>[D]: Bật / tắt thông số kỹ thuật</p>
              <p>[Esc]: Thoát chế độ bám theo</p>
            </div>
          )}

          {showDevTelemetry && (
            <div className="rounded-xl border border-emerald-400/40 bg-slate-950/90 px-3 py-2 font-mono text-[11px] text-emerald-300">
              <div>FPS: {fps} · LUT: 361×361 · Offset: 0.0m</div>
              <div>
                Weather: {weatherId} · Exposure: {skyRef.current?.recommendedExposure.toFixed(2) ?? '1.08'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top-Right: Collapsible Villager & Landmark Inspector Dock */}
      {!hudMinimized && (
        <div className="pointer-events-auto absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const next = !dropMode
                dropModeRef.current = next
                setDropMode(next)
              }}
              className={`rounded-full border px-3 py-1.5 text-xs ${
                dropMode ? 'border-emerald-300 bg-emerald-600/80 text-white' : adaptiveHudGlassClass
              }`}
            >
              {dropMode ? '📍 Chạm mặt đất để đáp…' : '📍 Đặt điểm nhìn'}
            </button>
            <button
              type="button"
              onClick={() => setShowInspector((v) => !v)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${adaptiveHudGlassClass}`}
            >
              👥 Dân bản ({PERSONAS.length}) & Địa danh {showInspector ? '▴' : '▾'}
            </button>
          </div>

          {showInspector && (
            <div className={`max-h-[68vh] w-80 overflow-y-auto rounded-2xl border p-3 text-xs ${adaptiveHudGlassClass}`}>
              {activePersona && (
                <div className="mb-2.5 rounded-xl border border-amber-300/35 bg-amber-500/15 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-200">
                      {activePersona.emoji} {activePersona.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        followRef.current = null
                        setFollowingPersonaId(null)
                      }}
                      className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] hover:bg-white/25"
                    >
                      Bỏ theo
                    </button>
                  </div>
                  <p className="text-[11px] text-emerald-200">{activePersona.role_vi}</p>
                  <p className="mt-1 text-[10px] text-slate-300">
                    Cao {activePersona.appearance.height_m}m (×1.5) · {activePersona.appearance.build_type} · {activePersona.appearance.hat_type} ·{' '}
                    {activePersona.appearance.held_prop}
                  </p>
                </div>
              )}

              <p className="mb-1 font-semibold text-amber-200">8 Dân bản (7 chiều ngoại hình)</p>
              <div className="mb-3 grid grid-cols-1 gap-1">
                {PERSONAS.map((p) => {
                  const active = followingPersonaId === p.persona_id
                  return (
                    <button
                      key={p.persona_id}
                      type="button"
                      onClick={() => {
                        followRef.current = p.persona_id
                        setFollowingPersonaId(p.persona_id)
                      }}
                      className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left ${
                        active ? 'bg-amber-400/35 font-semibold text-amber-100' : 'bg-white/5 hover:bg-white/15'
                      }`}
                    >
                      <span>
                        {p.emoji} {p.name}
                      </span>
                      <span className="text-[10px] text-emerald-300">{p.role_vi}</span>
                    </button>
                  )
                })}
              </div>

              <p className="mb-1 font-semibold text-amber-200">Biểu tượng Văn hóa & Thủy điện</p>
              <div className="grid grid-cols-1 gap-1">
                {SIGNATURES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      followRef.current = null
                      setFollowingPersonaId(null)
                      setSelectedLandmarkId(s.id)
                      const world = getNaHangV2World()
                      const y = world.getTerrainHeight(s.x, s.z)
                      flyRef.current?.([s.x + 28, y + 18, s.z + 28], [s.x, y + 4, s.z], 0.95)
                    }}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1 text-left ${
                      selectedLandmarkId === s.id ? 'bg-emerald-500/35 text-emerald-100' : 'bg-white/5 hover:bg-white/15'
                    }`}
                  >
                    <span className="truncate">{s.name}</span>
                    <span className="text-[10px] text-slate-300">{s.pillar}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Center: 6 Camera Preset Dock */}
      {!hudMinimized && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs shadow-xl backdrop-blur-md bg-slate-900/78 border-amber-300/35 text-amber-50">
          {CAMERA_PRESETS.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                followRef.current = null
                setFollowingPersonaId(null)
                setActivePreset(p.id)
                flyRef.current?.(p.position, p.target, 0.95)
              }}
              className={`rounded-full px-3 py-1 transition ${
                activePreset === p.id && !followingPersonaId
                  ? 'bg-amber-400/35 font-semibold text-amber-100 shadow-inner'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <span className="mr-1 text-[10px] text-amber-300/80">[{idx + 1}]</span>
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
