import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Agent } from '../api/simulations'
import {
  buildNaHangAgentAvatars,
  type AgentSimulationHandle,
  type PersonaState3D,
  type WorldSyncFrame3D,
} from './AgentAvatar3D'
import { loadNaHangStaticAssets } from './AssetLoader'
import { createStylizedRenderer } from './RendererFactory'
import {
  buildNaHangTerrainAndMountains,
  createNaHangHeightSampler,
  DAM_CREST_Y,
  RESERVOIR_WATER_Y,
  type NaHangHeightSampler,
} from './TerrainAndMountains'
import { buildRiversAndRoads, type WaterAnimationHandle } from './RiversAndRoads'
import {
  buildVillageBuildings,
  type BuildingAnimationHandle,
  type BuildingLandmarkInfo,
} from './VillageBuildings'
import { buildForestsAndMeadows, type FoliageAnimationHandle } from './ForestsAndMeadows'
import {
  setupGhibliSkyAndLighting,
  TIME_OF_DAY_PRESETS,
  WEATHER_STATE_LIST,
  type TimeOfDayPresetId,
  type WeatherAndDayNightHandle,
  type WeatherEnvironmentSnapshot,
  type WeatherStateId,
} from './SkyAndLighting'

export type CameraPresetId =
  | 'overview'
  | 'dam_and_lake'
  | 'buildings_closeup'
  | 'karst_mountains'
  | 'forest_and_meadow'
  | 'song_gam_valley'

export interface CameraPreset {
  id: CameraPresetId
  shortLabel: string
  shortcutKey: string
  label: string
  position: [number, number, number]
  target: [number, number, number]
}

const NA_HANG_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'overview',
    shortLabel: 'Overview',
    shortcutKey: '1',
    label: '1. Toàn cảnh Hồ Thủy Điện Na Hang (996X+4RX)',
    position: [-290, 235, 340],
    target: [25, 32, -35],
  },
  {
    id: 'dam_and_lake',
    shortLabel: 'Hydro Dam',
    shortcutKey: '2',
    label: '2. Đập Thủy Điện, Đập Tràn & Nhà Máy',
    position: [-155, 78, 135],
    target: [-15, DAM_CREST_Y - 8, 5],
  },
  {
    id: 'buildings_closeup',
    shortLabel: 'Tày Village',
    shortcutKey: '3',
    label: '3. Cận cảnh Nhà Sàn Tày & Lakeview Café (996X+4RX)',
    position: [138, 60, 96],
    target: [168, 44, 136],
  },
  {
    id: 'karst_mountains',
    shortLabel: 'Đền Pác Tạ',
    shortcutKey: '4',
    label: '4. Núi Đá Vôi Pác Tạ & Đền Pác Tạ (Copernicus DEM)',
    position: [-152, 74, -148],
    target: [-248, 60, -252],
  },
  {
    id: 'forest_and_meadow',
    shortLabel: 'Marina & Hoa Ban',
    shortcutKey: '5',
    label: '5. Bến Thuyền Du Lịch, Tàu Hồ Na Hang & Rừng Hoa Ban',
    position: [215, 62, 108],
    target: [172, RESERVOIR_WATER_Y + 4, 46],
  },
  {
    id: 'song_gam_valley',
    shortLabel: 'Sông Gâm Valley',
    shortcutKey: '6',
    label: '6. Thung Lũng Sông Gâm, Cầu Sông Gâm & Tiệm Bánh QL279',
    position: [-125, 58, 178],
    target: [-175, 18, 138],
  },
]

interface CameraFlightState {
  active: boolean
  startPos: THREE.Vector3
  endPos: THREE.Vector3
  startTarget: THREE.Vector3
  endTarget: THREE.Vector3
  elapsedSec: number
  durationSec: number
}

declare global {
  interface Window {
    __setNaHangCameraPreset?: (presetId: CameraPresetId) => void
    __setNaHangWeather?: (weatherId: WeatherStateId, durationSec?: number) => void
    __setNaHangWeatherTransition?: (
      fromWeather: WeatherStateId,
      toWeather: WeatherStateId,
      progress01: number,
    ) => void
    __setNaHangTimeOfDay?: (presetOrHours: TimeOfDayPresetId | number, durationSec?: number) => void
    __getNaHangWeatherSnapshot?: () => WeatherEnvironmentSnapshot | null
    __naHangMapReady?: boolean
  }
}

export interface World3DCanvasProps {
  className?: string
  agents?: Agent[]
  dropMode?: boolean
  onMapClick?: (worldX: number, worldZ: number) => void
  initialPreset?: CameraPresetId
  showHudOverlay?: boolean
}

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}m ${rem.toString().padStart(2, '0')}s`
}

/**
 * Enforces Phase 2.9 Terrain-Floor & Water Surface Camera Collision Guard:
 * Clamps the orbit target inside `[-480, +480]` and guarantees `camera.position.y`
 * stays at least `5.0m` above both `getTerrainHeight` and `getWaterHeight`.
 */
function clampCameraAboveTerrain(
  camera: THREE.PerspectiveCamera,
  target: THREE.Vector3,
  sampler: NaHangHeightSampler,
): void {
  target.x = THREE.MathUtils.clamp(target.x, -480, 480)
  target.z = THREE.MathUtils.clamp(target.z, -480, 480)
  const minTargetFloor = Math.max(
    sampler.getTerrainHeight(target.x, target.z),
    sampler.getWaterHeight(target.x, target.z) ?? -999,
  )
  target.y = Math.max(target.y, minTargetFloor + 1.5)

  const camTerrainY = sampler.getTerrainHeight(camera.position.x, camera.position.z)
  const camWaterY = sampler.getWaterHeight(camera.position.x, camera.position.z) ?? -999
  const minCameraY = Math.max(camTerrainY, camWaterY) + 5.0
  if (camera.position.y < minCameraY) {
    camera.position.y = minCameraY
  }
}

const scratchRayMarchPt = new THREE.Vector3()
const scratchAvatarCenter = new THREE.Vector3()

/**
 * Phase 2.10 Optimization #4: Analytical Heightfield Ray-Marching + Binary Refinement.
 * Replaces brute-force `raycaster.intersectObject(terrainMesh, true)` (260,000 triangles)
 * with 72 coarse steps + 6 binary-search refinements against the O(1) `terrainHeightLut`.
 */
function intersectTerrainHeightfield(
  ray: THREE.Ray,
  sampler: NaHangHeightSampler,
  outPoint: THREE.Vector3,
): boolean {
  const maxDist = 1400
  const steps = 72
  const stepDist = maxDist / steps
  let prevT = 4.0

  for (let i = 1; i <= steps; i++) {
    const t = i * stepDist
    ray.at(t, scratchRayMarchPt)
    if (Math.abs(scratchRayMarchPt.x) > 540 || Math.abs(scratchRayMarchPt.z) > 540) {
      prevT = t
      continue
    }
    const surfY = sampler.getWalkableSurfaceHeight(scratchRayMarchPt.x, scratchRayMarchPt.z)
    if (scratchRayMarchPt.y <= surfY) {
      let lo = prevT
      let hi = t
      for (let b = 0; b < 6; b++) {
        const mid = 0.5 * (lo + hi)
        ray.at(mid, scratchRayMarchPt)
        const midY = sampler.getWalkableSurfaceHeight(scratchRayMarchPt.x, scratchRayMarchPt.z)
        if (scratchRayMarchPt.y <= midY) {
          hi = mid
        } else {
          lo = mid
        }
      }
      ray.at(0.5 * (lo + hi), outPoint)
      outPoint.y = sampler.getWalkableSurfaceHeight(outPoint.x, outPoint.z)
      return true
    }
    prevT = t
  }
  return false
}

/**
 * Phase 2.10 Optimization #4: Analytical Bounding-Sphere Avatar Picking.
 * Tests the ray against each persona's 2.6m bounding sphere instead of traversing 320 sub-meshes.
 */
function pickAvatarByRay(ray: THREE.Ray, personas: PersonaState3D[]): PersonaState3D | null {
  let bestPersona: PersonaState3D | null = null
  let bestDistSq = Infinity
  const pickRadiusSq = 2.6 * 2.6

  for (let i = 0; i < personas.length; i++) {
    const p = personas[i]
    scratchAvatarCenter.set(p.current_x, p.current_y + 1.8, p.current_z)
    const distToRaySq = ray.distanceSqToPoint(scratchAvatarCenter)
    if (distToRaySq <= pickRadiusSq) {
      const camDistSq = ray.origin.distanceToSquared(scratchAvatarCenter)
      if (camDistSq < bestDistSq) {
        bestDistSq = camDistSq
        bestPersona = p
      }
    }
  }
  return bestPersona
}

/**
 * Phase 2.10 Optimization #6: Complete GPU Resource Disposal on Unmount.
 * Traverses the scene graph and disposes all geometries, materials, and textures.
 */
function disposeSceneGpuResources(scene: THREE.Scene): void {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose()
    }
    const disposeMat = (mat: THREE.Material) => {
      const anyMat = mat as unknown as Record<string, unknown>
      const texKeys = ['map', 'alphaMap', 'roughnessMap', 'normalMap', 'emissiveMap']
      for (const k of texKeys) {
        const tex = anyMat[k] as THREE.Texture | undefined
        if (tex && typeof tex.dispose === 'function') {
          tex.dispose()
        }
      }
      mat.dispose()
    }
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach(disposeMat)
    } else if (mesh.material && typeof mesh.material.dispose === 'function') {
      disposeMat(mesh.material)
    }
  })
}

export default function World3DCanvas({
  className,
  dropMode = false,
  onMapClick,
  initialPreset = 'overview',
  showHudOverlay = true,
}: World3DCanvasProps) {
  const urlParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const queryPreset = urlParams?.get('preset') as CameraPresetId | null
  const resolvedPreset: CameraPresetId =
    queryPreset && NA_HANG_CAMERA_PRESETS.some((p) => p.id === queryPreset)
      ? queryPreset
      : initialPreset
  const isAutomatedCapture =
    urlParams?.get('record_video') === '1' || urlParams?.get('capture_showcase') === '1'
  const initialHudVisible = urlParams?.get('hud') === '0' ? false : showHudOverlay
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const containerRef = useRef<HTMLDivElement>(null)
  const [hudVisible, setHudVisible] = useState<boolean>(initialHudVisible)
  const [isMapReady, setIsMapReady] = useState<boolean>(isAutomatedCapture)
  const [activePreset, setActivePreset] = useState<CameraPresetId>(resolvedPreset)
  const [backendLabel, setBackendLabel] = useState<string>('WebGL2')
  const [landmarks, setLandmarks] = useState<BuildingLandmarkInfo[]>([])
  const [simSnapshot, setSimSnapshot] = useState<WorldSyncFrame3D | null>(null)
  const [weatherSnapshot, setWeatherSnapshot] = useState<WeatherEnvironmentSnapshot | null>(null)

  // Phase 2.9 Progressive-Disclosure HUD & Spatial Selection States
  const [showWeatherPopover, setShowWeatherPopover] = useState<boolean>(false)
  const [showLandmarksDrawer, setShowLandmarksDrawer] = useState<boolean>(false)
  const [showDevTelemetry, setShowDevTelemetry] = useState<boolean>(false)
  const [selectedPersonaId, setSelectedPersonaId] = useState<string | null>(null)
  const [followingPersonaId, setFollowingPersonaId] = useState<string | null>(null)
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null)
  const [compassDeg, setCompassDeg] = useState<number>(0)

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const targetRef = useRef<THREE.Vector3>(new THREE.Vector3(20, 35, -60))
  const samplerRef = useRef<NaHangHeightSampler | null>(null)
  const agentHandleRef = useRef<AgentSimulationHandle | null>(null)
  const weatherHandleRef = useRef<WeatherAndDayNightHandle | null>(null)
  const selectedPersonaIdRef = useRef<string | null>(null)
  const followingPersonaIdRef = useRef<string | null>(null)
  const dropModeRef = useRef<boolean>(dropMode)
  const onMapClickRef = useRef<typeof onMapClick>(onMapClick)

  const sphericalRef = useRef<{ radius: number; phi: number; theta: number }>({
    radius: 480,
    phi: 1.05,
    theta: -0.55,
  })
  const flightRef = useRef<CameraFlightState>({
    active: false,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    endTarget: new THREE.Vector3(),
    elapsedSec: 0,
    durationSec: 0.95,
  })

  useEffect(() => {
    dropModeRef.current = dropMode
    onMapClickRef.current = onMapClick
  }, [dropMode, onMapClick])

  useEffect(() => {
    selectedPersonaIdRef.current = selectedPersonaId
  }, [selectedPersonaId])

  useEffect(() => {
    followingPersonaIdRef.current = followingPersonaId
  }, [followingPersonaId])

  const syncSphericalFromCamera = useCallback(() => {
    if (!cameraRef.current) return
    const offset = new THREE.Vector3().subVectors(cameraRef.current.position, targetRef.current)
    const sph = new THREE.Spherical().setFromVector3(offset)
    sphericalRef.current = {
      radius: sph.radius,
      phi: sph.phi,
      theta: sph.theta,
    }
    setCompassDeg(Math.round((sph.theta * 180) / Math.PI))
  }, [])

  /**
   * Smoothly flies the camera to a target position & lookAt point using cubic smoothstep
   * (`durationSec = 0` snaps immediately for deterministic headless screenshot/video scripts).
   */
  const flyCameraTo = useCallback(
    (
      destPos: [number, number, number],
      destTarget: [number, number, number],
      durationSec = prefersReducedMotion ? 0.0 : 0.95,
    ) => {
      const cam = cameraRef.current
      if (!cam) return
      if (durationSec <= 0.01) {
        flightRef.current.active = false
        cam.position.set(...destPos)
        targetRef.current.set(...destTarget)
        if (samplerRef.current) {
          clampCameraAboveTerrain(cam, targetRef.current, samplerRef.current)
        }
        cam.lookAt(targetRef.current)
        syncSphericalFromCamera()
        return
      }
      flightRef.current = {
        active: true,
        startPos: cam.position.clone(),
        endPos: new THREE.Vector3(...destPos),
        startTarget: targetRef.current.clone(),
        endTarget: new THREE.Vector3(...destTarget),
        elapsedSec: 0,
        durationSec,
      }
    },
    [prefersReducedMotion, syncSphericalFromCamera],
  )

  const applyCameraPreset = useCallback(
    (presetId: CameraPresetId, instant = false) => {
      const preset =
        NA_HANG_CAMERA_PRESETS.find((p) => p.id === presetId) ?? NA_HANG_CAMERA_PRESETS[0]
      setActivePreset(preset.id)
      setSelectedPersonaId(null)
      setFollowingPersonaId(null)
      setSelectedLandmarkId(null)
      flyCameraTo(preset.position, preset.target, instant ? 0.0 : prefersReducedMotion ? 0.0 : 0.95)
    },
    [flyCameraTo, prefersReducedMotion],
  )

  const focusOnPersona = useCallback(
    (p: PersonaState3D, lockFollow = true) => {
      setSelectedPersonaId(p.identity.persona_id)
      setFollowingPersonaId(lockFollow ? p.identity.persona_id : null)
      setSelectedLandmarkId(null)
      setShowLandmarksDrawer(false)
      flyCameraTo(
        [p.current_x - 30, p.current_y + 24, p.current_z + 36],
        [p.current_x, p.current_y + 3.2, p.current_z],
        prefersReducedMotion ? 0.0 : 0.85,
      )
    },
    [flyCameraTo, prefersReducedMotion],
  )

  const focusOnLandmark = (lm: BuildingLandmarkInfo) => {
    setSelectedLandmarkId(lm.id)
    setSelectedPersonaId(null)
    setFollowingPersonaId(null)
    flyCameraTo(
      [lm.position.x - 42, lm.position.y + 32, lm.position.z + 52],
      [lm.position.x, lm.position.y + 6, lm.position.z],
      prefersReducedMotion ? 0.0 : 0.95,
    )
  }

  const handleSelectWeather = (weatherId: WeatherStateId) => {
    if (!weatherHandleRef.current) return
    weatherHandleRef.current.setWeather(weatherId, prefersReducedMotion ? 0.2 : 2.2)
    setWeatherSnapshot({ ...weatherHandleRef.current.getSnapshot() })
    fetch('/api/v2/simulation/weather', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ weather: weatherId, transition_duration_s: 2.2 }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((frame: WorldSyncFrame3D | null) => {
        if (frame && agentHandleRef.current) {
          agentHandleRef.current.syncFromServerFrame(frame)
          setSimSnapshot(agentHandleRef.current.getSnapshot())
        }
      })
      .catch(() => {
        // Standalone client simulation already updated weather
      })
  }

  const handleSelectTimePreset = (presetId: TimeOfDayPresetId) => {
    if (!weatherHandleRef.current) return
    weatherHandleRef.current.setTimeOfDayPreset(presetId, prefersReducedMotion ? 0.2 : 1.8)
    setWeatherSnapshot({ ...weatherHandleRef.current.getSnapshot() })
    fetch('/api/v2/simulation/weather', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diurnal_phase: presetId }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((frame: WorldSyncFrame3D | null) => {
        if (frame && agentHandleRef.current) {
          agentHandleRef.current.syncFromServerFrame(frame)
          setSimSnapshot(agentHandleRef.current.getSnapshot())
        }
      })
      .catch(() => {
        // Standalone client simulation already updated diurnal preset
      })
  }

  const handleToggleAutoWeather = () => {
    if (!weatherHandleRef.current) return
    const snap = weatherHandleRef.current.getSnapshot()
    weatherHandleRef.current.setAutoCycle(!snap.autoCycleWeather, !snap.autoCycleDayNight)
    setWeatherSnapshot({ ...weatherHandleRef.current.getSnapshot() })
  }

  const handleTriggerGlobalSync = () => {
    if (agentHandleRef.current) {
      const snap = agentHandleRef.current.triggerGlobal5MinSyncNow()
      setSimSnapshot(snap)
    }
    fetch('/api/v2/simulation/sync-now', { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((frame: WorldSyncFrame3D | null) => {
        if (frame && agentHandleRef.current) {
          agentHandleRef.current.syncFromServerFrame(frame)
          setSimSnapshot(agentHandleRef.current.getSnapshot())
        }
      })
      .catch(() => {
        // Standalone client simulation already handled sync pulse
      })
  }

  const handleSetTimeScale = (scale: number) => {
    if (agentHandleRef.current) {
      agentHandleRef.current.setTimeScale(scale)
      setSimSnapshot(agentHandleRef.current.getSnapshot())
    }
    fetch('/api/v2/simulation/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ time_scale: scale }),
    }).catch(() => {
      // Standalone client simulation already updated timeScale
    })
  }

  // Phase 2.9 Keyboard Navigation Shortcuts (1-6 Presets, F Follow, W Weather, H HUD, D Dev, Esc Detach)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      const idx = Number.parseInt(e.key, 10)
      if (idx >= 1 && idx <= NA_HANG_CAMERA_PRESETS.length) {
        applyCameraPreset(NA_HANG_CAMERA_PRESETS[idx - 1].id)
        return
      }
      if (e.key === 'Escape') {
        setFollowingPersonaId(null)
        setSelectedPersonaId(null)
        setSelectedLandmarkId(null)
        setShowWeatherPopover(false)
        setShowLandmarksDrawer(false)
      } else if (e.key === 'h' || e.key === 'H') {
        setHudVisible((v) => !v)
      } else if (e.key === 'd' || e.key === 'D') {
        setShowDevTelemetry((v) => !v)
      } else if (e.key === 'w' || e.key === 'W') {
        setShowWeatherPopover((v) => !v)
      } else if (e.key === 'f' || e.key === 'F') {
        const snap = agentHandleRef.current?.getSnapshot()
        if (!snap || snap.personas.length === 0) return
        const curIdx = snap.personas.findIndex(
          (p) => p.identity.persona_id === selectedPersonaIdRef.current,
        )
        const nextP = snap.personas[(curIdx + 1) % snap.personas.length]
        focusOnPersona(nextP, true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let disposed = false
    const width = container.clientWidth || 1280
    const height = container.clientHeight || 720

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(48, width / height, 2.0, 3500)
    cameraRef.current = camera

    const { renderer, backendName } = createStylizedRenderer(width, height)
    container.innerHTML = ''
    container.appendChild(renderer.domElement)

    // 1. Setup Studio Ghibli Sky Dome, Diurnal Day/Night & 12-Weather System
    const skyHandle = setupGhibliSkyAndLighting(scene)
    weatherHandleRef.current = skyHandle
    const sampler = createNaHangHeightSampler()
    samplerRef.current = sampler

    // 2. Phase 2.9 Surface-Snapped 3D Drop Reticle Ring (for `dropMode` placement)
    const reticleGeo = new THREE.RingGeometry(1.3, 1.85, 32)
    reticleGeo.rotateX(-Math.PI / 2)
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
    const dropReticle = new THREE.Mesh(reticleGeo, reticleMat)
    dropReticle.name = 'DropReticleRing'
    dropReticle.visible = false
    scene.add(dropReticle)

    // Position initial camera directly
    const initPreset =
      NA_HANG_CAMERA_PRESETS.find((p) => p.id === resolvedPreset) ?? NA_HANG_CAMERA_PRESETS[0]
    camera.position.set(...initPreset.position)
    targetRef.current.set(...initPreset.target)
    camera.lookAt(targetRef.current)
    syncSphericalFromCamera()

    let waterHandle: WaterAnimationHandle | null = null
    let foliageHandle: FoliageAnimationHandle | null = null
    let buildingHandle: BuildingAnimationHandle | null = null
    let agentHandle: AgentSimulationHandle | null = null
    const scratchDesiredTarget = new THREE.Vector3()
    const scratchCamOffset = new THREE.Vector3()

    const stepAndRenderScene = (elapsedSec: number, dtSec: number) => {
      // Smooth Camera Flight Interpolation (`flyCameraTo`)
      if (flightRef.current.active) {
        flightRef.current.elapsedSec += dtSec
        const rawT = Math.min(1.0, flightRef.current.elapsedSec / flightRef.current.durationSec)
        const s = rawT * rawT * (3 - 2 * rawT)
        camera.position.lerpVectors(flightRef.current.startPos, flightRef.current.endPos, s)
        targetRef.current.lerpVectors(flightRef.current.startTarget, flightRef.current.endTarget, s)
        clampCameraAboveTerrain(camera, targetRef.current, sampler)
        camera.lookAt(targetRef.current)
        syncSphericalFromCamera()
        if (rawT >= 1.0) {
          flightRef.current.active = false
        }
      } else if (followingPersonaIdRef.current && agentHandle) {
        // Continuous Locked Persona Follow-Cam (Zero-allocation scratch vectors)
        const snap = agentHandle.getSnapshot()
        const followed = snap.personas.find(
          (p) => p.identity.persona_id === followingPersonaIdRef.current,
        )
        if (followed) {
          scratchDesiredTarget.set(
            followed.current_x,
            followed.current_y + 3.2,
            followed.current_z,
          )
          targetRef.current.lerp(scratchDesiredTarget, Math.min(1.0, dtSec * 6.5))
          scratchCamOffset.setFromSphericalCoords(
            sphericalRef.current.radius,
            sphericalRef.current.phi,
            sphericalRef.current.theta,
          )
          camera.position.copy(targetRef.current).add(scratchCamOffset)
          clampCameraAboveTerrain(camera, targetRef.current, sampler)
          camera.lookAt(targetRef.current)
        }
      }

      const envSnap = skyHandle.updateSky(
        elapsedSec,
        dtSec,
        targetRef.current,
        sphericalRef.current.radius,
      )
      renderer.toneMappingExposure = envSnap.recommendedExposure
      waterHandle?.update(
        elapsedSec,
        envSnap.waveMultiplier,
        envSnap.skyHorizonColor,
        envSnap.skyZenithColor,
        envSnap.sunDirection,
      )
      foliageHandle?.update(elapsedSec, envSnap.windMultiplier)
      buildingHandle?.update(elapsedSec, envSnap.windMultiplier, envSnap.nightFactor, camera.position)
      agentHandle?.update(elapsedSec, dtSec, camera.position, selectedPersonaIdRef.current)
      renderer.render(scene, camera)
      return envSnap
    }

    let animId = 0
    let startTime = 0
    let prevNow = 0
    let lastHudSync = 0
    const animate = (now: number) => {
      animId = requestAnimationFrame(animate)
      if (startTime === 0) {
        startTime = now
        prevNow = now
        lastHudSync = now
      }
      const dtSec = (now - prevNow) * 0.001
      prevNow = now
      const elapsedSec = 1.5 + (now - startTime) * 0.001

      const envSnap = stepAndRenderScene(elapsedSec, dtSec)

      if (initialHudVisible && now - startTime > 4500 && now - lastHudSync >= 350) {
        lastHudSync = now
        if (agentHandle) {
          setSimSnapshot(agentHandle.getSnapshot())
        }
        setWeatherSnapshot({ ...envSnap })
      }
    }
    const urlParamsInit = new URLSearchParams(window.location.search)
    const isRecordVideo =
      urlParamsInit.get('record_video') === '1' || urlParamsInit.get('capture_showcase') === '1'
    if (!isRecordVideo) {
      animId = requestAnimationFrame(animate)
    }

    // 3. Load Static Assets (.gltf models + painted .png textures) & Construct Hybrid World + 3D Personas
    loadNaHangStaticAssets().then((assets) => {
      if (disposed) return

      const terrainGroup = buildNaHangTerrainAndMountains(sampler, assets)
      scene.add(terrainGroup)

      const riversRes = buildRiversAndRoads(sampler, assets)
      scene.add(riversRes.group)
      waterHandle = riversRes.waterHandle

      const bldgsRes = buildVillageBuildings(sampler, assets)
      scene.add(bldgsRes.group)
      buildingHandle = bldgsRes.buildingHandle

      const foliageRes = buildForestsAndMeadows(sampler, assets)
      scene.add(foliageRes.group)
      foliageHandle = foliageRes.foliageHandle

      agentHandle = buildNaHangAgentAvatars(sampler, initialHudVisible)
      agentHandleRef.current = agentHandle
      scene.add(agentHandle.group)

      const initEnvSnap = stepAndRenderScene(1.5, 0.016)
      if (initialHudVisible) {
        setBackendLabel(backendName)
        setLandmarks(bldgsRes.landmarks)
        setSimSnapshot(agentHandle.getSnapshot())
        setWeatherSnapshot({ ...initEnvSnap })
      }

      window.__setNaHangCameraPreset = (presetId: CameraPresetId) => {
        applyCameraPreset(presetId, true)
        stepAndRenderScene(1.5, 0.016)
      }
      window.__setNaHangWeather = (weatherId: WeatherStateId, durationSec = 0.0) => {
        skyHandle.setWeather(weatherId, durationSec)
        const snap = stepAndRenderScene(1.5, 0.016)
        setWeatherSnapshot({ ...snap })
      }
      window.__setNaHangWeatherTransition = (
        fromW: WeatherStateId,
        toW: WeatherStateId,
        progress01: number,
      ) => {
        skyHandle.setWeatherTransition(fromW, toW, progress01)
        const snap = stepAndRenderScene(1.5, 0.016)
        setWeatherSnapshot({ ...snap })
      }
      window.__setNaHangTimeOfDay = (
        presetOrHours: TimeOfDayPresetId | number,
        durationSec = 0.0,
      ) => {
        if (typeof presetOrHours === 'number') {
          skyHandle.setTimeOfDayHours(presetOrHours)
        } else {
          skyHandle.setTimeOfDayPreset(presetOrHours, durationSec)
        }
        const snap = stepAndRenderScene(1.5, 0.016)
        setWeatherSnapshot({ ...snap })
      }
      window.__getNaHangWeatherSnapshot = () => skyHandle.getSnapshot()
      window.__naHangMapReady = true
      setIsMapReady(true)

      // Automated Showcase PNG & Video Frame Recorder (?capture_showcase=1 / ?record_video=1)
      const params = new URLSearchParams(window.location.search)
      if (params.get('capture_showcase') === '1') {
        const captureShots = async () => {
          const shots: Array<{
            name: string
            preset: CameraPresetId
            time: TimeOfDayPresetId
            weather?: WeatherStateId
            fromW?: WeatherStateId
            toW?: WeatherStateId
            t?: number
            simSec: number
          }> = [
            {
              name: 'phase2_8_weather_01_shiny_sunbeams_day.png',
              preset: 'overview',
              time: 'day',
              weather: 'shiny',
              simSec: 2.0,
            },
            {
              name: 'phase2_8_weather_02_misty_dawn_karst.png',
              preset: 'karst_mountains',
              time: 'dawn',
              weather: 'misty',
              simSec: 5.5,
            },
            {
              name: 'phase2_8_weather_03_windy_drizzling_transition.png',
              preset: 'song_gam_valley',
              time: 'day',
              fromW: 'windy',
              toW: 'drizzling',
              t: 0.5,
              simSec: 9.0,
            },
            {
              name: 'phase2_8_weather_04_rain_cloudy_village.png',
              preset: 'buildings_closeup',
              time: 'day',
              fromW: 'cloudy',
              toW: 'rain',
              t: 0.85,
              simSec: 12.5,
            },
            {
              name: 'phase2_8_weather_05_showering_sunset_rainbow.png',
              preset: 'dam_and_lake',
              time: 'sunset',
              weather: 'showering',
              simSec: 16.0,
            },
            {
              name: 'phase2_8_weather_06_thunderstorm_lightning.png',
              preset: 'overview',
              time: 'sunset',
              fromW: 'thundery',
              toW: 'thunderstorm',
              t: 0.95,
              simSec: 19.5,
            },
            {
              name: 'phase2_8_weather_07_night_clear_lanterns_fireflies.png',
              preset: 'buildings_closeup',
              time: 'night',
              weather: 'clear',
              simSec: 23.0,
            },
            {
              name: 'phase2_8_weather_08_snowy_blizzard_transition.png',
              preset: 'forest_and_meadow',
              time: 'day',
              fromW: 'snowy',
              toW: 'blizzard',
              t: 0.68,
              simSec: 26.5,
            },
            {
              name: 'phase2_8_weather_09_lush_meadow_grass_and_fauna.png',
              preset: 'forest_and_meadow',
              time: 'day',
              weather: 'clear',
              simSec: 30.0,
            },
          ]

          for (const s of shots) {
            if (disposed) return
            applyCameraPreset(s.preset, true)
            skyHandle.setTimeOfDayPreset(s.time, 0.0)
            if (s.fromW && s.toW && typeof s.t === 'number') {
              skyHandle.setWeatherTransition(s.fromW, s.toW, s.t)
            } else if (s.weather) {
              skyHandle.setWeather(s.weather, 0.0)
            }
            stepAndRenderScene(s.simSec, 2.5)
            const pngUrl = renderer.domElement.toDataURL('image/png')
            try {
              await fetch(`/__shot/${s.name}`, { method: 'POST', body: pngUrl })
            } catch {
              // ignore network errors
            }
          }
          try {
            await fetch('/__shots_done', { method: 'POST', body: 'done' })
          } catch {
            // ignore
          }
        }
        void captureShots()
      } else if (params.get('record_video') === '1') {
        const isWeatherTour = params.get('weather_tour') === '1'
        const recordSequence = async () => {
          const totalFrames = isWeatherTour ? 60 : 48
          const tourStops: { pos: [number, number, number]; target: [number, number, number] }[] = [
            { pos: [-210, 225, 310], target: [-15, 22, -10] }, // 1. Overview
            { pos: [-95, 76, 118], target: [-8, 22, -8] }, // 2. Dam, Spillway, Cọc Vải Phạ & Waterwheels
            { pos: [110, 56, 185], target: [165, 35, 130] }, // 3. QL279 Arch Gate, Carp-Dragon Monument & Café
            { pos: [215, 62, 115], target: [168, 29, 38] }, // 4. Bến Thuyền Marina, Lồng Tông Pole & Thác Mơ
            { pos: [-210, 72, -180], target: [-255, 42, -255] }, // 5. Đền Pác Tạ & Limestone Karst Peaks
            { pos: [-125, 58, 178], target: [-175, 18, 138] }, // 6. Sông Gâm Bridge & Twin Bamboo Waterwheels
            { pos: [-185, 195, 285], target: [10, 24, 15] }, // 7. Valley Finale Sweep
          ]
          const weatherSequence: Array<{ weather: WeatherStateId; hours: number }> = [
            { weather: 'clear', hours: 6.1 },        // Dawn Clear
            { weather: 'shiny', hours: 10.2 },       // Morning Shiny (Sunbeams)
            { weather: 'windy', hours: 11.5 },       // Midday Windy
            { weather: 'cloudy', hours: 13.0 },      // Afternoon Cloudy
            { weather: 'misty', hours: 14.2 },       // Highland Misty
            { weather: 'drizzling', hours: 15.0 },   // Drizzling
            { weather: 'rain', hours: 15.8 },        // Steady Rain
            { weather: 'thundery', hours: 16.5 },    // Thundery
            { weather: 'thunderstorm', hours: 17.0 },// Thunderstorm + Lightning Bolts
            { weather: 'showering', hours: 17.6 },   // Sun-Shower + Double Rainbow at Sunset
            { weather: 'snowy', hours: 21.5 },       // Starlit Night Snowfall + Village Lanterns
            { weather: 'blizzard', hours: 22.8 },    // Night Blizzard Finale
          ]

          for (let f = 0; f < totalFrames; f++) {
            if (disposed) return
            const u = f / (totalFrames - 1)
            const segFloat = u * (tourStops.length - 1)
            const segIdx = Math.min(tourStops.length - 2, Math.floor(segFloat))
            const segT = segFloat - segIdx
            const smoothT = segT * segT * (3 - 2 * segT)
            const a = tourStops[segIdx]
            const b = tourStops[segIdx + 1]

            camera.position.set(
              THREE.MathUtils.lerp(a.pos[0], b.pos[0], smoothT),
              THREE.MathUtils.lerp(a.pos[1], b.pos[1], smoothT),
              THREE.MathUtils.lerp(a.pos[2], b.pos[2], smoothT),
            )
            targetRef.current.set(
              THREE.MathUtils.lerp(a.target[0], b.target[0], smoothT),
              THREE.MathUtils.lerp(a.target[1], b.target[1], smoothT),
              THREE.MathUtils.lerp(a.target[2], b.target[2], smoothT),
            )
            camera.lookAt(targetRef.current)

            if (isWeatherTour) {
              const wFloat = u * (weatherSequence.length - 1)
              const wIdx = Math.min(weatherSequence.length - 2, Math.floor(wFloat))
              const wT = wFloat - wIdx
              const wa = weatherSequence[wIdx]
              const wb = weatherSequence[wIdx + 1]
              skyHandle.setWeatherTransition(wa.weather, wb.weather, wT)
              skyHandle.setTimeOfDayHours(THREE.MathUtils.lerp(wa.hours, wb.hours, wT))
            }

            const simTime = 1.5 + f * 0.45
            stepAndRenderScene(simTime, 0.45)

            const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.9)
            try {
              await fetch(`/__frame/${f}`, { method: 'POST', body: dataUrl })
            } catch {
              // ignore network errors outside recorder server
            }
          }
          try {
            await fetch('/__done', { method: 'POST', body: 'ok' })
          } catch {
            // ignore
          }
        }
        void recordSequence()
      }
    })

    // 4. Interactive Orbit, Pan, Terrain-Collision Guard & Analytical 3D Raycast Picking
    const raycaster = new THREE.Raycaster()
    const pointerNdc = new THREE.Vector2()
    const scratchHitPoint = new THREE.Vector3()
    const scratchPanForward = new THREE.Vector3()
    const scratchPanRight = new THREE.Vector3()
    let isDragging = false
    let isPanning = false
    let downX = 0
    let downY = 0
    let prevX = 0
    let prevY = 0
    let lastHoverRaycastMs = 0

    const resolveAvatarFromObject = (obj: THREE.Object3D | null): string | null => {
      let cur: THREE.Object3D | null = obj
      while (cur) {
        if (typeof cur.userData?.personaId === 'string') {
          return cur.userData.personaId
        }
        cur = cur.parent
      }
      return null
    }

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true
      isPanning = e.button === 2 || e.shiftKey
      downX = e.clientX
      downY = e.clientY
      prevX = e.clientX
      prevY = e.clientY
    }

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect()
      pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
      pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1

      if (!isDragging) {
        // Throttled 20Hz Analytical Hover Raycasting for 3D Avatars & DropMode Ground Reticle
        const nowMs = performance.now()
        if (nowMs - lastHoverRaycastMs < 50) return
        lastHoverRaycastMs = nowMs

        raycaster.setFromCamera(pointerNdc, camera)
        if (dropModeRef.current) {
          if (intersectTerrainHeightfield(raycaster.ray, sampler, scratchHitPoint)) {
            const walkY = scratchHitPoint.y
            const waterY = sampler.getWaterHeight(scratchHitPoint.x, scratchHitPoint.z)
            const inWater = waterY !== null && walkY < waterY + 1.0
            dropReticle.visible = true
            dropReticle.position.set(scratchHitPoint.x, walkY + 0.08, scratchHitPoint.z)
            reticleMat.color.setHex(inWater ? 0xf87171 : 0x34d399)
            renderer.domElement.style.cursor = inWater ? 'not-allowed' : 'crosshair'
          } else {
            dropReticle.visible = false
          }
          return
        }
        dropReticle.visible = false
        if (agentHandle) {
          const hoveredPersona = pickAvatarByRay(raycaster.ray, agentHandle.getSnapshot().personas)
          renderer.domElement.style.cursor = hoveredPersona ? 'pointer' : 'grab'
        }
        return
      }

      const dx = e.clientX - prevX
      const dy = e.clientY - prevY
      prevX = e.clientX
      prevY = e.clientY

      // Detach camera flight & follow-cam when user manually drags
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) {
        flightRef.current.active = false
        if (followingPersonaIdRef.current) {
          setFollowingPersonaId(null)
        }
      }

      if (isPanning) {
        const panScale = sphericalRef.current.radius * 0.0015
        scratchPanForward
          .subVectors(targetRef.current, camera.position)
          .setY(0)
          .normalize()
        scratchPanRight.set(-scratchPanForward.z, 0, scratchPanForward.x)
        targetRef.current.addScaledVector(scratchPanRight, -dx * panScale)
        targetRef.current.addScaledVector(scratchPanForward, dy * panScale)
      } else {
        sphericalRef.current.theta -= dx * 0.0055
        sphericalRef.current.phi = THREE.MathUtils.clamp(
          sphericalRef.current.phi - dy * 0.0055,
          0.18,
          Math.PI * 0.46,
        )
        setCompassDeg(Math.round((sphericalRef.current.theta * 180) / Math.PI))
      }
      scratchCamOffset.setFromSphericalCoords(
        sphericalRef.current.radius,
        sphericalRef.current.phi,
        sphericalRef.current.theta,
      )
      camera.position.copy(targetRef.current).add(scratchCamOffset)
      clampCameraAboveTerrain(camera, targetRef.current, sampler)
      camera.lookAt(targetRef.current)
    }

    const onPointerUp = (e: PointerEvent) => {
      const wasDragging = isDragging
      isDragging = false
      if (!wasDragging) return

      // Direct 3D Click Selection if pointer barely moved (< 5px)
      const dragDist = Math.hypot(e.clientX - downX, e.clientY - downY)
      if (dragDist < 5) {
        const rect = renderer.domElement.getBoundingClientRect()
        pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
        pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
        raycaster.setFromCamera(pointerNdc, camera)

        if (dropModeRef.current && onMapClickRef.current) {
          if (intersectTerrainHeightfield(raycaster.ray, sampler, scratchHitPoint)) {
            onMapClickRef.current(scratchHitPoint.x, scratchHitPoint.z)
          }
          return
        }

        if (agentHandle) {
          const snap = agentHandle.getSnapshot()
          const picked = pickAvatarByRay(raycaster.ray, snap.personas)
          if (picked) {
            focusOnPersona(picked, true)
            return
          }
          const hits = raycaster.intersectObjects(agentHandle.group.children, true)
          for (const h of hits) {
            const pid = resolveAvatarFromObject(h.object)
            if (pid) {
              const found = snap.personas.find((p) => p.identity.persona_id === pid)
              if (found) {
                focusOnPersona(found, true)
                return
              }
            }
          }
        }
      }
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      flightRef.current.active = false
      sphericalRef.current.radius = THREE.MathUtils.clamp(
        sphericalRef.current.radius * (1 + e.deltaY * 0.001),
        35,
        1200,
      )
      scratchCamOffset.setFromSphericalCoords(
        sphericalRef.current.radius,
        sphericalRef.current.phi,
        sphericalRef.current.theta,
      )
      camera.position.copy(targetRef.current).add(scratchCamOffset)
      clampCameraAboveTerrain(camera, targetRef.current, sampler)
      camera.lookAt(targetRef.current)
    }

    const domEl = renderer.domElement
    domEl.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    domEl.addEventListener('wheel', onWheel, { passive: false })

    const onResize = () => {
      if (!container) return
      const w = container.clientWidth || 1280
      const h = container.clientHeight || 720
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)

    return () => {
      disposed = true
      cancelAnimationFrame(animId)
      domEl.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      domEl.removeEventListener('wheel', onWheel)
      window.removeEventListener('resize', onResize)
      disposeSceneGpuResources(scene)
      renderer.dispose()
    }
  }, [resolvedPreset, initialHudVisible, applyCameraPreset, focusOnPersona, syncSphericalFromCamera])

  const selectedPersona =
    simSnapshot?.personas.find((p) => p.identity.persona_id === selectedPersonaId) ?? null
  const followedPersona =
    simSnapshot?.personas.find((p) => p.identity.persona_id === followingPersonaId) ?? null
  const selectedLandmark = landmarks.find((l) => l.id === selectedLandmarkId) ?? null
  const activeWeatherMeta =
    WEATHER_STATE_LIST.find((w) => w.id === weatherSnapshot?.currentWeather) ??
    WEATHER_STATE_LIST[0]
  // Phase 2.11: Luminance-Adaptive Sky-Tinted HUD Glass (shifts border glow & contrast with diurnal/weather luminance)
  const adaptiveHudGlassClass =
    (weatherSnapshot?.nightFactor ?? 0) > 0.45 || (weatherSnapshot?.goldenFactor ?? 0) > 0.35
      ? 'bg-slate-950/86 border-amber-400/40 shadow-amber-500/10'
      : (weatherSnapshot?.frostAmount ?? 0) > 0.25
        ? 'bg-slate-950/88 border-sky-300/35 shadow-sky-400/10'
        : 'bg-slate-950/82 border-amber-300/25 shadow-black/40'

  return (
    <div className={`relative w-full h-full min-h-[600px] overflow-hidden select-none ${className ?? ''}`}>
      <div ref={containerRef} className="w-full h-full min-h-[600px]" />

      {/* Phase 2.9 Postcard Loading Curtain (Smoothly fades out once 3D assets & DEM road canvas initialize) */}
      {!isMapReady && !isAutomatedCapture && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-md text-amber-50 transition-opacity duration-500">
          <div className="px-6 py-5 rounded-2xl bg-slate-900/90 border border-amber-400/30 shadow-2xl max-w-md text-center">
            <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
              Studio Ghibli · Tuyên Quang Highland Reserve
            </div>
            <div className="text-lg font-bold mt-1 text-white">
              Hồ Thủy Điện Na Hang & Thung Lũng Sông Gâm
            </div>
            <div className="text-xs text-slate-300 mt-1.5">
              Synthesizing Copernicus 30m DEM, 7-Pass Terrain Roads, 179 Local Fauna & 8 Highland Villagers…
            </div>
            <div className="mt-3 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full w-2/3 bg-gradient-to-r from-emerald-400 via-amber-300 to-sky-400 animate-pulse rounded-full" />
            </div>
          </div>
        </div>
      )}

      {/* Floating Follow-Cam Status Pill (Top-Center) */}
      {hudVisible && followedPersona && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-950/85 backdrop-blur-md border border-amber-400/50 text-amber-100 shadow-lg pointer-events-auto">
          <span className="text-xs font-semibold">
            🎯 Following <span className="text-amber-300 font-bold">{followedPersona.identity.name}</span>
          </span>
          <span className="text-[11px] text-slate-300 hidden sm:inline">
            · {followedPersona.current_action}
          </span>
          <button
            type="button"
            onClick={() => setFollowingPersonaId(null)}
            className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 border border-amber-400/40 transition-colors"
          >
            Detach (Esc)
          </button>
        </div>
      )}

      {hudVisible && (
        <>
          {/* Top-Left Compact Region Pill, Compass Rose & Progressive-Disclosure Weather Popover */}
          <div className="absolute top-3 left-3 z-20 flex flex-col gap-2 max-w-[390px] pointer-events-auto">
            <div className={`flex items-center gap-2 backdrop-blur-md text-amber-50 px-3 py-2 rounded-xl border shadow-lg transition-colors duration-300 ${adaptiveHudGlassClass}`}>
              {/* Live Rotating Compass Rose (`-Z = North`) */}
              <div
                className="w-8 h-8 rounded-full bg-slate-900 border border-amber-400/35 flex items-center justify-center shrink-0 shadow-inner"
                title="Cardinal Compass (-Z = North)"
              >
                <div
                  className="text-[11px] font-bold text-amber-300 transition-transform duration-150"
                  style={{ transform: `rotate(${compassDeg}deg)` }}
                >
                  ▲N
                </div>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="font-bold text-xs text-amber-100 truncate">
                    Hồ Thủy Điện Na Hang · QL279
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  Tuyên Quang Karst Reserve · {backendLabel}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowDevTelemetry((v) => !v)}
                title="Toggle Developer Telemetry (Shortcut: D)"
                className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors ${
                  showDevTelemetry
                    ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                    : 'bg-slate-900/90 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                🔧 Dev
              </button>
            </div>

            {/* Compact Atmospheric Pill (Expands into 4-Diurnal + 12-Weather Drawer on Click) */}
            {weatherSnapshot && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowWeatherPopover((v) => !v)}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/82 backdrop-blur-md hover:bg-slate-900/90 text-amber-50 border border-sky-400/30 shadow-md text-xs font-medium transition-colors"
                  >
                    <span>🕒 {weatherSnapshot.timeOfDayLabel}</span>
                    <span className="text-slate-500">·</span>
                    <span>
                      {activeWeatherMeta.icon} {activeWeatherMeta.label}
                    </span>
                    <span className="text-[10px] text-sky-300 ml-1">
                      {showWeatherPopover ? '▴' : '▾'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleAutoWeather}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold backdrop-blur-md border shadow-md transition-colors ${
                      weatherSnapshot.autoCycleWeather
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                        : 'bg-slate-950/82 text-slate-200 hover:bg-slate-900 border-white/15'
                    }`}
                  >
                    {weatherSnapshot.autoCycleWeather ? '🔄 Auto ON' : '🔄 Auto Tour'}
                  </button>
                </div>

                {showWeatherPopover && (
                  <div className="bg-slate-950/92 backdrop-blur-md text-white p-3 rounded-xl border border-sky-400/35 shadow-2xl">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                        Diurnal Cycle & 12 Weather States
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowWeatherPopover(false)}
                        className="text-xs text-slate-400 hover:text-white px-1"
                      >
                        ✕
                      </button>
                    </div>

                    {/* 4 Diurnal Time-of-Day Presets */}
                    <div className="grid grid-cols-4 gap-1 mb-2">
                      {TIME_OF_DAY_PRESETS.map((tp) => {
                        const active = weatherSnapshot.timeOfDayPreset === tp.id
                        return (
                          <button
                            key={tp.id}
                            type="button"
                            onClick={() => handleSelectTimePreset(tp.id)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                              active
                                ? 'bg-amber-400 text-slate-950 font-semibold shadow'
                                : 'bg-slate-800/90 text-slate-200 hover:bg-slate-700'
                            }`}
                          >
                            {tp.icon} {tp.label}
                          </button>
                        )
                      })}
                    </div>

                    {/* 12 Weather State Grid */}
                    <div className="grid grid-cols-3 gap-1">
                      {WEATHER_STATE_LIST.map((w) => {
                        const isCur = weatherSnapshot.currentWeather === w.id
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => handleSelectWeather(w.id)}
                            title={`${w.label} (${w.viLabel}): ${w.summary}`}
                            className={`px-2 py-1 rounded-lg text-[11px] font-medium truncate text-left transition-colors ${
                              isCur
                                ? 'bg-sky-400 text-slate-950 font-bold shadow'
                                : 'bg-slate-800/85 text-slate-200 hover:bg-slate-700'
                            }`}
                          >
                            {w.icon} {w.label}
                          </button>
                        )
                      })}
                    </div>

                    {showDevTelemetry && (
                      <div className="mt-2 pt-1.5 border-t border-slate-800 flex items-center justify-between text-[10px] font-mono text-slate-300">
                        <span>
                          {weatherSnapshot.isTransitioning
                            ? `${weatherSnapshot.previousWeather} → ${weatherSnapshot.currentWeather} (${Math.round(weatherSnapshot.transitionProgress * 100)}%)`
                            : `State: ${weatherSnapshot.currentWeather.toUpperCase()}`}
                        </span>
                        <span>
                          💨{weatherSnapshot.windMultiplier.toFixed(1)}x · 🌧️
                          {Math.round(weatherSnapshot.rainIntensity * 100)}% · ❄️
                          {Math.round(weatherSnapshot.snowIntensity * 100)}%
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Top-Right Progressive-Disclosure Villager & Landmark Dock */}
          {simSnapshot && (
            <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2 max-w-[360px] pointer-events-auto">
              {/* Compact Villager Avatar Strip + Landmarks Toggle */}
              <div className="flex flex-wrap items-center justify-end gap-1 bg-slate-950/82 backdrop-blur-md p-1.5 rounded-xl border border-amber-300/25 shadow-lg">
                {simSnapshot.personas.map((p) => {
                  const isSel = selectedPersonaId === p.identity.persona_id
                  const shortName = p.identity.name.split(' ').slice(-1)[0]
                  return (
                    <button
                      key={p.identity.persona_id}
                      type="button"
                      onClick={() =>
                        isSel ? setSelectedPersonaId(null) : focusOnPersona(p, true)
                      }
                      title={`${p.identity.name} — ${p.identity.occupation}`}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors ${
                        isSel
                          ? 'bg-amber-400 text-slate-950 font-bold shadow'
                          : 'bg-slate-900/90 text-amber-50 hover:bg-slate-800'
                      }`}
                    >
                      <span>{p.current_emoji}</span>
                      <span>{shortName}</span>
                    </button>
                  )
                })}

                <button
                  type="button"
                  onClick={() => setShowLandmarksDrawer((v) => !v)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    showLandmarksDrawer || selectedLandmark
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                      : 'bg-slate-900/90 text-emerald-200 border-emerald-500/30 hover:bg-slate-800'
                  }`}
                >
                  🏛️ {landmarks.length}
                </button>
              </div>

              {/* Selected Villager Inspector Card (Only shown when a persona is selected) */}
              {selectedPersona && (
                <div className="w-80 bg-slate-950/90 backdrop-blur-md text-amber-50 rounded-xl border border-amber-400/40 shadow-2xl p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <span>{selectedPersona.current_emoji}</span>
                        <span>{selectedPersona.identity.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {selectedPersona.identity.occupation}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPersonaId(null)
                        setFollowingPersonaId(null)
                      }}
                      className="text-xs text-slate-400 hover:text-white px-1"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="mt-2 text-xs text-white bg-slate-900/80 rounded-lg px-2.5 py-1.5 border border-white/10">
                    {selectedPersona.current_action}
                  </div>

                  {selectedPersona.identity.appearance && (
                    <div className="mt-2 space-y-1 text-[11px] text-slate-200">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full border border-white/30"
                          style={{ backgroundColor: selectedPersona.identity.appearance.skin_tone }}
                        />
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full border border-white/30"
                          style={{ backgroundColor: selectedPersona.identity.appearance.hair_color }}
                        />
                        <span className="text-amber-200 font-medium">
                          {selectedPersona.identity.appearance.height_m.toFixed(2)}m ·{' '}
                          {selectedPersona.identity.appearance.build_type}
                        </span>
                      </div>
                      <div className="truncate text-slate-300">
                        🎩 {selectedPersona.identity.appearance.hat_label}
                      </div>
                      <div className="truncate text-slate-300">
                        👘 {selectedPersona.identity.appearance.outfit_label}
                      </div>
                      <div className="truncate text-emerald-300">
                        🧺 {selectedPersona.identity.appearance.held_prop_label}
                      </div>
                    </div>
                  )}

                  <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() =>
                        setFollowingPersonaId(
                          followingPersonaId === selectedPersona.identity.persona_id
                            ? null
                            : selectedPersona.identity.persona_id,
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                        followingPersonaId === selectedPersona.identity.persona_id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-amber-200 hover:bg-slate-700'
                      }`}
                    >
                      {followingPersonaId === selectedPersona.identity.persona_id
                        ? '🎯 Following Live'
                        : '🎯 Follow Villager'}
                    </button>

                    {showDevTelemetry && (
                      <span className="font-mono text-[10px] text-slate-400">
                        📍({selectedPersona.current_x.toFixed(0)},{' '}
                        {selectedPersona.current_z.toFixed(0)}) · {selectedPersona.retrieval_cadence_s}s
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Collapsible Landmarks Wayfinding Drawer */}
              {showLandmarksDrawer && (
                <div className="w-80 bg-slate-950/90 backdrop-blur-md text-amber-50 rounded-xl border border-emerald-400/35 shadow-2xl p-3 max-h-72 overflow-y-auto">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      Nà Hang Landmarks ({landmarks.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLandmarksDrawer(false)}
                      className="text-xs text-slate-400 hover:text-white px-1"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="space-y-1">
                    {landmarks.map((lm) => {
                      const active = selectedLandmarkId === lm.id
                      return (
                        <button
                          key={lm.id}
                          type="button"
                          onClick={() => focusOnLandmark(lm)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors flex items-center justify-between ${
                            active
                              ? 'bg-emerald-400 text-slate-950 font-semibold'
                              : 'bg-slate-900/80 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{lm.name}</span>
                          <span className="text-[10px] opacity-75 ml-2 shrink-0">{lm.role}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Gated Developer Telemetry & Simulation Time-Scale Drawer (`showDevTelemetry`) */}
              {showDevTelemetry && (
                <div className="w-80 bg-slate-950/90 backdrop-blur-md text-white rounded-xl border border-emerald-400/35 shadow-xl p-3">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      🔧 Dev Telemetry · Sync #{simSnapshot.global_sync_count}
                    </span>
                    <span className="font-mono text-xs text-emerald-300">
                      {formatCountdown(simSnapshot.seconds_until_map_refresh)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-2">
                    {([1, 5, 30, 60] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => handleSetTimeScale(sc)}
                        className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                          simSnapshot.time_scale === sc
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {sc}x
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleTriggerGlobalSync}
                      className="ml-auto px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow transition-colors"
                    >
                      ⚡ Sync 5m Now
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Bottom Concise Camera Preset Dock + Micro Controls Hint */}
          <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center gap-1.5 bg-slate-950/80 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-amber-300/20 shadow-lg pointer-events-auto">
            {NA_HANG_CAMERA_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyCameraPreset(preset.id)}
                title={preset.label}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  activePreset === preset.id && !selectedPersonaId && !selectedLandmarkId
                    ? 'bg-amber-400 text-slate-950 font-semibold shadow'
                    : 'bg-slate-900/90 text-amber-50 hover:bg-slate-800'
                }`}
              >
                <span className="text-[10px] font-mono px-1 rounded bg-black/25">
                  {preset.shortcutKey}
                </span>
                <span>{preset.shortLabel}</span>
              </button>
            ))}
            <span className="ml-auto text-[11px] text-slate-300 px-2 hidden lg:inline">
              Drag: Orbit · Shift+Drag: Pan · Click 3D Villager: Follow · Keys: 1–6, F, W, H, D
            </span>
          </div>
        </>
      )}
    </div>
  )
}
