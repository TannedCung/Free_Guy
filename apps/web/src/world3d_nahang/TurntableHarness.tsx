import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { VRMExpressionPresetName } from '@pixiv/three-vrm'
import { KAZUO_OGA_PALETTE, type HeroObjectBuildResult } from './contracts'
import { createDamAndSpillwayGroup } from './objects/DamAndSpillway'
import { createPowerhouseGroup, createSubstation220kVGroup } from './objects/PowerhouseAndGrid'
import { createGamRiverBridgeGroup } from './objects/GamRiverBridge'
import {
  createTayStiltHouseGroup,
  createLaCaQuanCafeGroup,
  createNaHangCampingClusterGroup,
} from './objects/TayVernacularBuildings'
import {
  createFloatingFishCageVillageGroup,
  createNaHangTourBoatGroup,
} from './objects/FloatingVillageAndBoats'
import { createRuouMenLaDistilleryGroup } from './objects/RuouMenLaDistillery'
import {
  createTayWaterwheelGroup,
  createCayNeuCeremonialPoleGroup,
  createThoCamBrocadeWorkshopGroup,
  createDaoFestivalBellDrumGroup,
} from './objects/TayDaoCulturalProps'
import {
  createShanTuyetAncientTeaGroup,
  createForestBeehiveAndSwarmGroup,
} from './objects/ShanTuyetTeaAndBees'
import { createGhibliCharactersShowcaseGroup } from './objects/GhibliCharacterRig'
import { createWaterBuffaloAndDogShowcaseGroup } from './objects/NaHangMammals'
import { createPoultryEgretFaunaShowcaseGroup } from './objects/NaHangBirdsAndFauna'
import {
  createBaHoaFourWayComparisonShowcaseGroup,
  createVrmHeroVerticalSliceShowcaseGroup,
  isGlossyCorneaMaterial,
  type VrmHeroShowcaseResult,
  type VrmRenderMode,
} from './character_studio/VrmCharacterAdapter'
import type { CharacterActivityPose } from './character_studio/CharacterStudioContracts'

declare global {
  interface Window {
    __naHangTurntableReady?: boolean
    __naHangTurntableVrmMode?: VrmRenderMode | null
    __naHangTurntableSkinnedMeshes?: number
    __naHangTurntableMorphTargets?: number
    __naHangTurntableModes?: readonly VrmRenderMode[] | null
    __naHangTurntableClips?: readonly string[]
    __naHangTurntableActiveClip?: string | null
    __naHangTurntableAssetDiag?: {
      url: string | null
      triangles: number
      meshes: number
      skinnedMeshes: number
      boneCount: number
      clips: string[]
      activeClip: string | null
      nodeNames: string[]
      bboxSize: [number, number, number]
      minY: number
    } | null
    __naHangRenderTurntable?: (objectId: string, azimuthDeg: number, elevationDeg?: number) => boolean
    __naHangRenderTurntableAsync?: (
      objectId: string,
      azimuthDeg: number,
      elevationDeg?: number,
    ) => Promise<boolean>
    __naHangSetShowcasePose?: (pose: CharacterActivityPose, talkIntensity?: number) => void
    __naHangSetMorphOverrides?: (
      overrides: Partial<Record<VRMExpressionPresetName, number>> | null,
    ) => void
    __naHangSeekClip?: (clipName: string, timeSec: number) => boolean
    __naHangTurntableSetCamera?: (az: number, el: number, zoom?: number, yOffset?: number) => void
  }
}

const WATER_BASED_IDS = new Set([
  'gam_river_bridge',
  'floating_fish_cages',
  'na_hang_tour_boat',
  'tay_waterwheel',
])

const CLOSEUP_CREATURE_SHOWCASE_IDS = new Set([
  'ghibli_tay_dao_characters',
  'nahang_water_buffalo_dog',
  'nahang_poultry_egret_fauna',
  'vrm_hero_vertical_slice',
  'vrm_hero_solo',
  'procedural_hero_solo',
  'ba_hoa_four_way_comparison',
])

const VRM_SHOWCASE_IDS = new Set([
  'vrm_hero_vertical_slice',
  'vrm_hero_solo',
  'procedural_hero_solo',
  'ba_hoa_four_way_comparison',
])

type GlbAssetDiag = NonNullable<Window['__naHangTurntableAssetDiag']>

type BuiltShowcaseEntry = HeroObjectBuildResult & {
  update?: (dt: number, elapsed: number) => void
  dispose?: () => void
  readyPromise?: Promise<VrmRenderMode | readonly VrmRenderMode[] | void>
  setShowcasePose?: (pose: CharacterActivityPose, talkIntensity?: number) => void
  seekClip?: (clipName: string, timeSec: number) => boolean
  getAssetDiag?: () => GlbAssetDiag | null
  adapter?: VrmHeroShowcaseResult['adapter']
  adapters?: readonly VrmHeroShowcaseResult['adapter'][]
}

function createGlbAssetSoloShowcaseGroup(
  assetUrl: string | null,
  options?: { liftY?: number; hidePad?: boolean },
): BuiltShowcaseEntry {
  const group = new THREE.Group()
  group.name = 'glb_asset_solo_showcase'
  const assetHost = new THREE.Group()
  assetHost.name = 'glb_asset_host'
  group.add(assetHost)

  let mixer: THREE.AnimationMixer | null = null
  let clips: THREE.AnimationClip[] = []
  let activeAction: THREE.AnimationAction | null = null
  let activeClipName: string | null = null
  let diag: GlbAssetDiag | null = null
  let disposed = false

  const selectAndSeek = (clipName: string, timeSec: number): boolean => {
    if (!mixer || clips.length === 0) return false
    const target =
      clips.find((c) => c.name === clipName) ??
      clips.find((c) => c.name.toLowerCase().includes(clipName.toLowerCase())) ??
      clips[0]
    if (!target) return false
    if (activeClipName !== target.name || !activeAction) {
      mixer.stopAllAction()
      activeAction = mixer.clipAction(target)
      activeAction.reset()
      activeAction.setLoop(THREE.LoopRepeat, Infinity)
      activeAction.enabled = true
      activeAction.setEffectiveTimeScale(1)
      activeAction.setEffectiveWeight(1)
      activeAction.play()
      activeClipName = target.name
    }
    const dur = target.duration
    const clamped =
      dur > 1e-4 ? ((timeSec % dur) + dur) % dur : Math.max(0, timeSec)
    activeAction.stopFading()
    activeAction.paused = false
    activeAction.time = clamped
    mixer.update(0)
    assetHost.updateMatrixWorld(true)
    if (diag) diag.activeClip = activeClipName
    return true
  }

  const readyPromise = (async () => {
    if (!assetUrl) return
    const loader = new GLTFLoader()
    const gltf = await loader.loadAsync(assetUrl)
    if (disposed) return

    const root = gltf.scene
    let triangles = 0
    let meshes = 0
    let skinnedMeshes = 0
    const boneSet = new Set<THREE.Object3D>()
    const nodeNames: string[] = []

    root.traverse((obj) => {
      if (obj.name) nodeNames.push(obj.name)
      if ((obj as THREE.Bone).isBone) boneSet.add(obj)
      if (obj instanceof THREE.Mesh) {
        meshes += 1
        if (obj instanceof THREE.SkinnedMesh) {
          skinnedMeshes += 1
          obj.frustumCulled = false
          obj.skeleton?.bones.forEach((b) => boneSet.add(b))
        }
        const geom = obj.geometry
        if (geom) {
          const index = geom.getIndex()
          const pos = geom.getAttribute('position')
          if (index) {
            triangles += Math.floor(index.count / 3)
          } else if (pos) {
            triangles += Math.floor(pos.count / 3)
          }
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        let replaced = false
        const nextMats = mats.map((m) => {
          if (!m) return m
          if (isGlossyCorneaMaterial(m)) {
            replaced = true
            obj.castShadow = false
            obj.receiveShadow = false
            obj.renderOrder = 2
            return new THREE.MeshPhysicalMaterial({
              name: m.name || 'Mat_Cornea',
              color: new THREE.Color('#ffffff'),
              transparent: true,
              opacity: 0.14,
              roughness: 0.04,
              metalness: 0.0,
              clearcoat: 1.0,
              clearcoatRoughness: 0.03,
              reflectivity: 0.9,
              depthWrite: false,
              side: THREE.FrontSide,
              fog: false,
            })
          }
          if (m instanceof THREE.MeshStandardMaterial) {
            m.fog = false
            m.envMapIntensity = m.metalness >= 0.5 || m.metalnessMap ? 1.15 : 0.65
          }
          return m
        })
        if (replaced) {
          obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0]
        } else {
          obj.castShadow = true
          obj.receiveShadow = true
        }
      }
    })

    assetHost.add(root)
    assetHost.updateMatrixWorld(true)

    const box = new THREE.Box3().setFromObject(assetHost)
    const sz = box.getSize(new THREE.Vector3())
    const nativeMinY = Number(box.min.y.toFixed(5))
    if (options?.liftY && Number.isFinite(options.liftY)) {
      assetHost.position.y = options.liftY
      assetHost.updateMatrixWorld(true)
    }

    if (!options?.hidePad) {
      // Add a clean subtle sandstone turntable disc matched to the asset's real-world footprint
      const padRadius = Math.max(0.28, Math.hypot(sz.x, sz.z) * 0.72)
      const padGeo = new THREE.CylinderGeometry(padRadius, padRadius * 1.04, 0.016, 48)
      const padMat = new THREE.MeshStandardMaterial({
        color: '#e9e1cf',
        roughness: 0.9,
        metalness: 0.02,
        fog: false,
      })
      const pad = new THREE.Mesh(padGeo, padMat)
      pad.position.set((box.min.x + box.max.x) * 0.5, -0.0085, (box.min.z + box.max.z) * 0.5)
      pad.receiveShadow = true
      group.add(pad)
    }

    clips = Array.isArray(gltf.animations) ? gltf.animations : []
    if (clips.length > 0) {
      mixer = new THREE.AnimationMixer(root)
      selectAndSeek(clips[0].name, 0)
    }

    diag = {
      url: assetUrl,
      triangles,
      meshes,
      skinnedMeshes,
      boneCount: boneSet.size,
      clips: clips.map((c) => c.name),
      activeClip: activeClipName,
      nodeNames,
      bboxSize: [Number(sz.x.toFixed(4)), Number(sz.y.toFixed(4)), Number(sz.z.toFixed(4))],
      minY: nativeMinY,
    }
  })()

  return {
    spec: {
      objectId: 'glb_asset_solo',
      realWorldName: assetUrl ?? 'GLB Asset Showcase',
      boundsM: [2, 2, 2],
      topologyClasses: {},
      detailInventory: { glb_asset_host: 'Loaded glTF/GLB asset container' },
      unseenSidesNote: 'Full 360-degree GLB asset turntable inspection.',
      referencePhotos: [],
    },
    group,
    namedNodes: { glb_asset_host: assetHost },
    nocturnalMaterials: [],
    readyPromise,
    seekClip: selectAndSeek,
    getAssetDiag: () => diag,
    update: (dt: number) => {
      if (mixer && activeAction && dt > 0) {
        mixer.update(dt)
      }
    },
    dispose: () => {
      disposed = true
      mixer?.stopAllAction()
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose()
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          mats.forEach((m) => m?.dispose())
        }
      })
    },
  }
}

function isVrmShowcaseResult(entry: BuiltShowcaseEntry): entry is VrmHeroShowcaseResult {
  return 'adapter' in entry && entry.adapter !== undefined
}

function buildHeroObjectById(
  objectId: string,
  vrmOpts?: {
    assetUrl?: string | null
    slot2Url?: string | null
    slot3Url?: string | null
    slot4Url?: string | null
    slot2MToon?: boolean
    upgradeSkinnedGlbToMToon?: boolean
    enableOutlines?: boolean
    initialPose?: CharacterActivityPose
    initialTalkIntensity?: number
    initialBlinkOverride?: number | null
    liftY?: number
    hidePad?: boolean
    onModeChange?: (mode: VrmRenderMode) => void
  },
): BuiltShowcaseEntry {
  switch (objectId) {
    case 'cfrd_dam_spillway':
      return createDamAndSpillwayGroup()
    case 'powerhouse':
      return createPowerhouseGroup()
    case 'substation_220kv':
      return createSubstation220kVGroup()
    case 'gam_river_bridge':
      return createGamRiverBridgeGroup()
    case 'tay_stilt_house':
      return createTayStiltHouseGroup({ variant: 'palm_thatch', seed: 7 })
    case 'la_ca_quan_cafe': {
      const cafe = createLaCaQuanCafeGroup()
      const camp = createNaHangCampingClusterGroup()
      camp.group.position.set(18, 0, 4)
      cafe.group.add(camp.group)
      return cafe
    }
    case 'floating_fish_cages':
      return createFloatingFishCageVillageGroup({ variant: 'restaurant_raft' })
    case 'na_hang_tour_boat':
      return createNaHangTourBoatGroup({ variant: 'hao_nam_cruiser' })
    case 'ruou_men_la_distillery': {
      const dist = createRuouMenLaDistilleryGroup({ seed: 101 })
      dist.update(1 / 30, 2.4)
      return dist
    }
    case 'tay_waterwheel': {
      const wheel = createTayWaterwheelGroup({ seed: 202 })
      wheel.update(1 / 30, 2.4)
      return wheel
    }
    case 'cay_neu_ceremonial_pole': {
      const pole = createCayNeuCeremonialPoleGroup({ seed: 303 })
      pole.update(1 / 30, 2.4)
      return pole
    }
    case 'tho_cam_brocade_workshop': {
      const loom = createThoCamBrocadeWorkshopGroup({ seed: 404 })
      loom.update(1 / 30, 2.4)
      return loom
    }
    case 'dao_festival_bell_drum': {
      const dao = createDaoFestivalBellDrumGroup({ seed: 505 })
      dao.update(1 / 30, 2.4)
      return dao
    }
    case 'shan_tuyet_ancient_tea': {
      const tea = createShanTuyetAncientTeaGroup({ seed: 606 })
      tea.update(1 / 30, 2.4)
      return tea
    }
    case 'forest_beehive_and_swarm': {
      const bees = createForestBeehiveAndSwarmGroup({ mode: 'both', beeCount: 28, seed: 707 })
      bees.update(1 / 30, 2.4)
      return bees
    }
    case 'ghibli_tay_dao_characters':
      return createGhibliCharactersShowcaseGroup()
    case 'vrm_hero_vertical_slice':
      return createVrmHeroVerticalSliceShowcaseGroup({
        ...(vrmOpts?.assetUrl ? { assetUrl: vrmOpts.assetUrl } : {}),
        materialOptions: {
          upgradeSkinnedGlbToMToon: vrmOpts?.upgradeSkinnedGlbToMToon ?? true,
          enableOutlines: vrmOpts?.enableOutlines ?? true,
        },
        initialPose: vrmOpts?.initialPose ?? 'waving',
        initialTalkIntensity: vrmOpts?.initialTalkIntensity ?? 0.68,
        initialBlinkOverride: vrmOpts?.initialBlinkOverride,
        includeProceduralComparison: true,
        onModeChange: (mode) => vrmOpts?.onModeChange?.(mode),
      })
    case 'vrm_hero_solo':
      return createVrmHeroVerticalSliceShowcaseGroup({
        ...(vrmOpts?.assetUrl ? { assetUrl: vrmOpts.assetUrl } : {}),
        materialOptions: {
          upgradeSkinnedGlbToMToon: vrmOpts?.upgradeSkinnedGlbToMToon ?? true,
          enableOutlines: vrmOpts?.enableOutlines ?? true,
        },
        initialPose: vrmOpts?.initialPose ?? 'waving',
        initialTalkIntensity: vrmOpts?.initialTalkIntensity ?? 0.68,
        initialBlinkOverride: vrmOpts?.initialBlinkOverride,
        includeProceduralComparison: false,
        onModeChange: (mode) => vrmOpts?.onModeChange?.(mode),
      })
    case 'ba_hoa_four_way_comparison':
      return createBaHoaFourWayComparisonShowcaseGroup({
        ...(vrmOpts?.slot2Url ? { rawTrellisUrl: vrmOpts.slot2Url } : {}),
        ...(vrmOpts?.slot3Url ? { projectedTrellisUrl: vrmOpts.slot3Url } : {}),
        ...(vrmOpts?.slot4Url ? { sculptedBaseUrl: vrmOpts.slot4Url } : {}),
        rawTrellisMToon: vrmOpts?.slot2MToon ?? false,
        initialPose: vrmOpts?.initialPose ?? 'waving',
        initialTalkIntensity: vrmOpts?.initialTalkIntensity ?? 0.65,
      })
    case 'procedural_hero_solo':
      return createVrmHeroVerticalSliceShowcaseGroup({
        assetUrl: null,
        initialPose: vrmOpts?.initialPose ?? 'waving',
        initialTalkIntensity: vrmOpts?.initialTalkIntensity ?? 0.68,
        includeProceduralComparison: false,
        onModeChange: (mode) => vrmOpts?.onModeChange?.(mode),
      })
    case 'glb_asset_solo':
      return createGlbAssetSoloShowcaseGroup(vrmOpts?.assetUrl ?? null, {
        liftY: vrmOpts?.liftY,
        hidePad: vrmOpts?.hidePad,
      })
    case 'nahang_water_buffalo_dog':
      return createWaterBuffaloAndDogShowcaseGroup()
    case 'nahang_poultry_egret_fauna':
      return createPoultryEgretFaunaShowcaseGroup()
    default:
      return createTayStiltHouseGroup()
  }
}

const VALID_POSES: readonly CharacterActivityPose[] = [
  'locomotion',
  'waving',
  'conversing',
  'seated_rest',
]

function parsePoseParam(raw: string | null): CharacterActivityPose {
  if (raw && (VALID_POSES as readonly string[]).includes(raw)) {
    return raw as CharacterActivityPose
  }
  return 'waving'
}

export default function TurntableHarness() {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const search = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const initialObject = search?.get('object') || 'cfrd_dam_spillway'
  const isCapture = search?.get('capture') === '1'
  const [activeObjectId, setActiveObjectId] = useState(initialObject)
  const [vrmMode, setVrmMode] = useState<VrmRenderMode | null>(null)
  const [skinnedCount, setSkinnedCount] = useState(0)
  const [activePose, setActivePose] = useState<CharacterActivityPose>(
    parsePoseParam(search?.get('pose') ?? null),
  )

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const params = new URLSearchParams(window.location.search)
    const startObj = params.get('object') || 'cfrd_dam_spillway'
    const startAz = Number(params.get('az') ?? (VRM_SHOWCASE_IDS.has(startObj) ? 14 : -35))
    const startEl = Number(params.get('el') ?? (VRM_SHOWCASE_IDS.has(startObj) ? 13 : 24))
    const startPose = parsePoseParam(params.get('pose'))
    const rawTalk = params.get('talk')
    const startTalk = rawTalk !== null && Number.isFinite(Number(rawTalk)) ? Number(rawTalk) : 0.68
    const rawBlink = params.get('blink')
    const startBlink =
      rawBlink !== null && Number.isFinite(Number(rawBlink)) ? Number(rawBlink) : null
    const rawZoom = params.get('zoom')
    let zoomScale =
      rawZoom !== null && Number.isFinite(Number(rawZoom)) && Number(rawZoom) > 0.15
        ? Number(rawZoom)
        : 1.0
    const rawYOffset = params.get('yOffset')
    let yOffset =
      rawYOffset !== null && Number.isFinite(Number(rawYOffset)) ? Number(rawYOffset) : 0
    const rawLiftY = params.get('liftY')
    const liftY = rawLiftY !== null && Number.isFinite(Number(rawLiftY)) ? Number(rawLiftY) : 0
    const hidePad = params.get('hidePad') === '1'
    const initialClipParam = params.get('clip')?.trim() || null
    const rawClipTime = params.get('clipTime')
    const initialClipTime =
      rawClipTime !== null && Number.isFinite(Number(rawClipTime)) ? Number(rawClipTime) : null
    const shaderMode = params.get('shader')?.trim().toLowerCase()
    const upgradeMToon = shaderMode !== 'pbr'
    const enableOutlines = params.get('outlines') !== '0'
    const rawAssetUrl = params.get('assetUrl')?.trim() || null
    const customAssetUrl = rawAssetUrl && rawAssetUrl.startsWith('/') ? rawAssetUrl : null
    const parseRelUrl = (key: string): string | null => {
      const v = params.get(key)?.trim() || null
      return v && v.startsWith('/') ? v : null
    }
    const slot2Url = parseRelUrl('slot2')
    const slot3Url = parseRelUrl('slot3')
    const slot4Url = parseRelUrl('slot4')
    const slot2MToon = params.get('slot2MToon') === '1'

    const width = host.clientWidth || 1360
    const height = host.clientHeight || 768

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(1)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.0
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.innerHTML = ''
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#e4f0f5')
    scene.fog = new THREE.FogExp2('#e4f0f5', 0.0005)

    // Subtle studio PMREM environment so preserved metallic silver clasps (`Mat_SilverClasps`) glint warmly
    const pmrem = new THREE.PMREMGenerator(renderer)
    const roomEnv = new RoomEnvironment()
    const envTarget = pmrem.fromScene(roomEnv, 0.04)
    scene.environment = envTarget.texture
    scene.environmentIntensity = 0.55
    roomEnv.dispose()

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.2, 4500)

    // Warm pastoral Studio Ghibli (Totoro / Kiki) afternoon sunlight + sunlit meadow bounce + golden rim
    const hemiLight = new THREE.HemisphereLight('#fff6e6', '#98aa7e', 1.12)
    scene.add(hemiLight)

    const sunLight = new THREE.DirectionalLight('#fff4da', 1.72)
    sunLight.position.set(190, 290, 210)
    sunLight.castShadow = true
    sunLight.shadow.mapSize.set(2048, 2048)
    sunLight.shadow.bias = -0.0004
    scene.add(sunLight)

    const rimLight = new THREE.DirectionalLight('#ffe4b5', 0.48)
    rimLight.position.set(-200, 155, -190)
    scene.add(rimLight)

    // Plinth plane at y = -0.02m so underground/underwater skirts sit cleanly below datum
    const plinthGeo = new THREE.CircleGeometry(1400, 72)
    plinthGeo.rotateX(-Math.PI / 2)
    const plinthMat = new THREE.MeshStandardMaterial({
      color: KAZUO_OGA_PALETTE.sunlitSage,
      roughness: 0.88,
      metalness: 0.02,
    })
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat)
    plinthMesh.position.y = -0.02
    plinthMesh.receiveShadow = true
    scene.add(plinthMesh)

    let activeEntry: BuiltShowcaseEntry | null = null
    let activeGroup: THREE.Group | null = null
    let activeId = ''
    let currentAz = startAz
    let currentEl = startEl
    const cachedCenter = new THREE.Vector3()
    let cachedRadius = 20
    let rafId = 0
    let lastFrameMs = 0
    let simElapsedSec = 1.2
    let unmounted = false

    const updateCameraAndBounds = (objectId: string): void => {
      if (!activeGroup) return
      activeGroup.updateMatrixWorld(true)

      if (VRM_SHOWCASE_IDS.has(objectId)) {
        // Consistent framing between solo procedural, solo VRM, side-by-side, and 4-way comparison
        cachedCenter.set(0, 1.18 + yOffset, 0.05)
        cachedRadius =
          objectId === 'ba_hoa_four_way_comparison'
            ? 3.75
            : objectId === 'vrm_hero_vertical_slice'
              ? 2.55
              : 2.15
      } else if (objectId === 'glb_asset_solo') {
        const hostChild = activeGroup.getObjectByName('glb_asset_host') ?? activeGroup
        const rawBox = new THREE.Box3().setFromObject(hostChild)
        if (!rawBox.isEmpty()) {
          rawBox.getCenter(cachedCenter)
          const sz = rawBox.getSize(new THREE.Vector3())
          cachedCenter.y += yOffset * Math.max(0.25, sz.y)
          cachedRadius = Math.max(0.18, Math.hypot(sz.x, sz.y * 1.15, sz.z) * 0.56)
        } else {
          cachedCenter.set(0, 0.5, 0)
          cachedRadius = 1.0
        }
        camera.near = Math.max(0.01, Math.min(0.2, cachedRadius * 0.04))
        camera.updateProjectionMatrix()
      } else {
        const rawBox = new THREE.Box3().setFromObject(activeGroup)
        // Clamp min.y to -1.0m for framing so deep -8m foundation skirts don't pull framing underground
        const visibleMinY = Math.max(rawBox.min.y, -1.0)
        const visibleBox = new THREE.Box3(
          new THREE.Vector3(rawBox.min.x, visibleMinY, rawBox.min.z),
          rawBox.max.clone(),
        )
        visibleBox.getCenter(cachedCenter)
        const sz = visibleBox.getSize(new THREE.Vector3())
        cachedRadius = Math.max(4.4, Math.hypot(sz.x, sz.y * 1.15, sz.z) * 0.5)
      }

      const isWater = WATER_BASED_IDS.has(objectId)
      plinthMat.color.set(isWater ? KAZUO_OGA_PALETTE.waterShallowJade : KAZUO_OGA_PALETTE.sunlitSage)
      plinthMat.roughness = isWater ? 0.42 : 0.88

      const shadowSpan =
        objectId === 'glb_asset_solo'
          ? Math.max(1.4, cachedRadius * 2.4)
          : Math.max(12, cachedRadius * 1.65)
      sunLight.shadow.camera.left = -shadowSpan
      sunLight.shadow.camera.right = shadowSpan
      sunLight.shadow.camera.top = shadowSpan
      sunLight.shadow.camera.bottom = -shadowSpan
      sunLight.shadow.camera.near = 1
      sunLight.shadow.camera.far = 1400
      sunLight.shadow.camera.updateProjectionMatrix()
    }

    const renderCurrentCamera = (objectId: string, azimuthDeg: number, elevationDeg: number): void => {
      const az = THREE.MathUtils.degToRad(azimuthDeg)
      const el = THREE.MathUtils.degToRad(elevationDeg)
      const distMult =
        objectId === 'glb_asset_solo'
          ? 2.15
          : VRM_SHOWCASE_IDS.has(objectId)
            ? 1.85
            : CLOSEUP_CREATURE_SHOWCASE_IDS.has(objectId)
              ? 1.38
              : 1.92
      const dist = (cachedRadius * distMult) / zoomScale
      camera.position.set(
        cachedCenter.x + Math.sin(az) * Math.cos(el) * dist,
        cachedCenter.y + Math.sin(el) * dist,
        cachedCenter.z + Math.cos(az) * Math.cos(el) * dist,
      )
      camera.lookAt(cachedCenter)
      renderer.render(scene, camera)
    }

    const disposeActiveEntry = (): void => {
      if (activeEntry?.dispose) {
        activeEntry.dispose()
      } else if (activeGroup) {
        activeGroup.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry?.dispose()
          }
        })
      }
      if (activeGroup) {
        scene.remove(activeGroup)
      }
      activeEntry = null
      activeGroup = null
    }

    const loadObjectIfNeeded = (objectId: string): BuiltShowcaseEntry => {
      if (activeId === objectId && activeEntry) {
        return activeEntry
      }
      disposeActiveEntry()
      const built = buildHeroObjectById(objectId, {
        assetUrl: customAssetUrl,
        slot2Url,
        slot3Url,
        slot4Url,
        slot2MToon,
        upgradeSkinnedGlbToMToon: upgradeMToon,
        enableOutlines,
        initialPose: startPose,
        initialTalkIntensity: startTalk,
        initialBlinkOverride: startBlink,
        liftY,
        hidePad,
        onModeChange: (mode) => {
          if (unmounted) return
          window.__naHangTurntableVrmMode = mode
          setVrmMode(mode)
          if (isVrmShowcaseResult(built)) {
            window.__naHangTurntableSkinnedMeshes = built.adapter.skinnedMeshCount
            window.__naHangTurntableMorphTargets = built.adapter.glbMorphTargetCount
            setSkinnedCount(built.adapter.skinnedMeshCount)
            // Prime 12 physics/pose frames once VRM mounts so hair SpringBones & pose settle cleanly
            for (let s = 0; s < 12; s++) {
              built.update(1 / 60, simElapsedSec + s * (1 / 60))
            }
            simElapsedSec += 12 / 60
            renderCurrentCamera(objectId, currentAz, currentEl)
          }
        },
      })
      activeEntry = built
      activeGroup = built.group
      activeId = objectId
      setActiveObjectId(objectId)
      if (isVrmShowcaseResult(built)) {
        window.__naHangTurntableVrmMode = built.adapter.mode
        window.__naHangTurntableSkinnedMeshes = built.adapter.skinnedMeshCount
        window.__naHangTurntableMorphTargets = built.adapter.glbMorphTargetCount
        window.__naHangTurntableModes = [built.adapter.mode]
        setVrmMode(built.adapter.mode)
        setSkinnedCount(built.adapter.skinnedMeshCount)
      } else if (built.adapters) {
        window.__naHangTurntableModes = built.adapters.map((a) => a.mode)
        window.__naHangTurntableVrmMode = null
        window.__naHangTurntableSkinnedMeshes = built.adapters.reduce(
          (acc, a) => acc + a.skinnedMeshCount,
          0,
        )
        window.__naHangTurntableMorphTargets = built.adapters.reduce(
          (acc, a) => acc + a.glbMorphTargetCount,
          0,
        )
        setVrmMode(null)
        setSkinnedCount(window.__naHangTurntableSkinnedMeshes)
      } else {
        window.__naHangTurntableVrmMode = null
        window.__naHangTurntableSkinnedMeshes = 0
        window.__naHangTurntableMorphTargets = 0
        window.__naHangTurntableModes = null
        setVrmMode(null)
        setSkinnedCount(0)
      }
      scene.add(activeGroup)
      updateCameraAndBounds(objectId)
      return built
    }

    const renderTurntable = (objectId: string, azimuthDeg: number, elevationDeg = 22): boolean => {
      currentAz = azimuthDeg
      currentEl = elevationDeg
      loadObjectIfNeeded(objectId)
      renderCurrentCamera(objectId, azimuthDeg, elevationDeg)
      return true
    }

    const renderTurntableAsync = async (
      objectId: string,
      azimuthDeg: number,
      elevationDeg = 22,
    ): Promise<boolean> => {
      currentAz = azimuthDeg
      currentEl = elevationDeg
      const built = loadObjectIfNeeded(objectId)
      if (built.readyPromise) {
        await built.readyPromise
      }
      if (unmounted) return false
      if (built.adapters) {
        window.__naHangTurntableModes = built.adapters.map((a) => a.mode)
        window.__naHangTurntableSkinnedMeshes = built.adapters.reduce(
          (acc, a) => acc + a.skinnedMeshCount,
          0,
        )
        window.__naHangTurntableMorphTargets = built.adapters.reduce(
          (acc, a) => acc + a.glbMorphTargetCount,
          0,
        )
      } else if (isVrmShowcaseResult(built)) {
        window.__naHangTurntableVrmMode = built.adapter.mode
        window.__naHangTurntableSkinnedMeshes = built.adapter.skinnedMeshCount
        window.__naHangTurntableMorphTargets = built.adapter.glbMorphTargetCount
        window.__naHangTurntableClips = built.adapter.embeddedClipNames
        window.__naHangTurntableActiveClip = built.adapter.activeClipName
        if (initialClipParam) {
          built.adapter.setClipOverride(initialClipParam)
          window.__naHangTurntableActiveClip = built.adapter.activeClipName
          if (initialClipTime !== null) {
            built.adapter.seekAnimationTime(initialClipTime)
          }
        }
      } else if (built.getAssetDiag) {
        const diag = built.getAssetDiag()
        window.__naHangTurntableAssetDiag = diag
        window.__naHangTurntableSkinnedMeshes = diag?.skinnedMeshes ?? 0
        window.__naHangTurntableClips = diag?.clips ?? []
        window.__naHangTurntableActiveClip = diag?.activeClip ?? null
        if (initialClipParam && built.seekClip) {
          built.seekClip(initialClipParam, initialClipTime ?? 0)
          window.__naHangTurntableActiveClip = built.getAssetDiag()?.activeClip ?? null
        }
      }
      if (built.update && initialClipTime === null) {
        for (let s = 0; s < 16; s++) {
          built.update(1 / 60, simElapsedSec + s * (1 / 60))
        }
        simElapsedSec += 16 / 60
      }
      updateCameraAndBounds(objectId)
      renderCurrentCamera(objectId, azimuthDeg, elevationDeg)
      return true
    }

    const setShowcasePose = (pose: CharacterActivityPose, talkIntensity?: number): void => {
      setActivePose(pose)
      if (activeEntry?.setShowcasePose) {
        activeEntry.setShowcasePose(pose, talkIntensity)
        if (activeEntry.update) {
          for (let s = 0; s < 10; s++) {
            activeEntry.update(1 / 60, simElapsedSec + s * (1 / 60))
          }
          simElapsedSec += 10 / 60
        }
        renderCurrentCamera(activeId, currentAz, currentEl)
      }
    }

    const setMorphOverrides = (
      overrides: Partial<Record<VRMExpressionPresetName, number>> | null,
    ): void => {
      if (!activeEntry || !isVrmShowcaseResult(activeEntry)) return
      activeEntry.adapter.clearMorphOverrides()
      if (overrides) {
        const entries = Object.entries(overrides) as Array<[VRMExpressionPresetName, number]>
        for (let i = 0; i < entries.length; i++) {
          activeEntry.adapter.setMorphOverride(entries[i][0], entries[i][1])
        }
      }
      activeEntry.update(1 / 60, simElapsedSec)
      simElapsedSec += 1 / 60
      renderCurrentCamera(activeId, currentAz, currentEl)
    }

    const seekClip = (clipName: string, timeSec: number): boolean => {
      if (!activeEntry) return false
      if (isVrmShowcaseResult(activeEntry)) {
        activeEntry.adapter.setClipOverride(clipName)
        const ok = activeEntry.adapter.seekAnimationTime(timeSec)
        window.__naHangTurntableClips = activeEntry.adapter.embeddedClipNames
        window.__naHangTurntableActiveClip = activeEntry.adapter.activeClipName
        renderCurrentCamera(activeId, currentAz, currentEl)
        return ok
      }
      if (activeEntry.seekClip) {
        const ok = activeEntry.seekClip(clipName, timeSec)
        const diag = activeEntry.getAssetDiag?.()
        window.__naHangTurntableAssetDiag = diag ?? null
        window.__naHangTurntableClips = diag?.clips ?? []
        window.__naHangTurntableActiveClip = diag?.activeClip ?? null
        renderCurrentCamera(activeId, currentAz, currentEl)
        return ok
      }
      return false
    }

    const setCamera = (az: number, el: number, zoom?: number, nextYOffset?: number): void => {
      currentAz = az
      currentEl = el
      if (zoom !== undefined && Number.isFinite(zoom) && zoom > 0.15) {
        zoomScale = zoom
      }
      if (nextYOffset !== undefined && Number.isFinite(nextYOffset)) {
        yOffset = nextYOffset
      }
      updateCameraAndBounds(activeId)
      renderCurrentCamera(activeId, currentAz, currentEl)
    }

    window.__naHangRenderTurntable = renderTurntable
    window.__naHangRenderTurntableAsync = renderTurntableAsync
    window.__naHangSetShowcasePose = setShowcasePose
    window.__naHangSetMorphOverrides = setMorphOverrides
    window.__naHangSeekClip = seekClip
    window.__naHangTurntableSetCamera = setCamera

    renderTurntable(startObj, startAz, startEl)
    window.__naHangTurntableReady = true

    const animate = (nowMs: number) => {
      if (unmounted) return
      rafId = window.requestAnimationFrame(animate)
      if (!activeEntry?.update || !VRM_SHOWCASE_IDS.has(activeId)) return
      const dt = lastFrameMs > 0 ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60
      lastFrameMs = nowMs
      simElapsedSec += dt
      activeEntry.update(dt, simElapsedSec)
      renderCurrentCamera(activeId, currentAz, currentEl)
    }
    const isCaptureMode = params.get('capture') === '1'
    if (!isCaptureMode) {
      rafId = window.requestAnimationFrame(animate)
    }

    return () => {
      unmounted = true
      window.cancelAnimationFrame(rafId)
      window.__naHangTurntableReady = false
      delete window.__naHangRenderTurntable
      delete window.__naHangRenderTurntableAsync
      delete window.__naHangSetShowcasePose
      delete window.__naHangSetMorphOverrides
      delete window.__naHangSeekClip
      delete window.__naHangTurntableSetCamera
      delete window.__naHangTurntableVrmMode
      delete window.__naHangTurntableSkinnedMeshes
      delete window.__naHangTurntableMorphTargets
      delete window.__naHangTurntableModes
      delete window.__naHangTurntableClips
      delete window.__naHangTurntableActiveClip
      disposeActiveEntry()
      envTarget.dispose()
      pmrem.dispose()
      plinthGeo.dispose()
      plinthMat.dispose()
      renderer.dispose()
    }
  }, [])

  const showVrmHud = !isCapture && VRM_SHOWCASE_IDS.has(activeObjectId)

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-200">
      <div ref={hostRef} className="h-full w-full" />
      {showVrmHud && (
        <div className="fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-[#e6dfd0]/30 bg-[#1d2b32]/90 px-3.5 py-2 text-xs text-[#f2ead8] shadow-lg backdrop-blur-sm">
          <span className="font-semibold text-[#f3ca6b]">
            {vrmMode === 'vrm'
              ? `VRM 1.0 SkinnedMesh (${skinnedCount} meshes)`
              : vrmMode === 'skinned_glb'
                ? `Skinned GLB (${skinnedCount} meshes)`
                : 'Procedural Ghibli Fallback'}
          </span>
          <span className="text-[#e6dfd0]/40">|</span>
          {(['waving', 'conversing', 'locomotion', 'seated_rest'] as const).map((pose) => (
            <button
              key={pose}
              type="button"
              onClick={() => window.__naHangSetShowcasePose?.(pose)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                activePose === pose
                  ? 'bg-[#d99b38] text-[#182226]'
                  : 'bg-[#2a3f49] text-[#e6dfd0] hover:bg-[#375360]'
              }`}
            >
              {pose === 'locomotion'
                ? 'Walk'
                : pose === 'waving'
                  ? 'Wave'
                  : pose === 'conversing'
                    ? 'Talk'
                    : 'Seated'}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
