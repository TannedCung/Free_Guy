import { useEffect, useRef } from 'react'
import * as THREE from 'three'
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
import {
  createRuouMenLaDistilleryGroup,
} from './objects/RuouMenLaDistillery'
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

declare global {
  interface Window {
    __naHangTurntableReady?: boolean
    __naHangRenderTurntable?: (objectId: string, azimuthDeg: number, elevationDeg?: number) => boolean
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
])

function buildHeroObjectById(objectId: string): HeroObjectBuildResult {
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
    case 'nahang_water_buffalo_dog':
      return createWaterBuffaloAndDogShowcaseGroup()
    case 'nahang_poultry_egret_fauna':
      return createPoultryEgretFaunaShowcaseGroup()
    default:
      return createTayStiltHouseGroup()
  }
}

export default function TurntableHarness() {
  const hostRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const width = host.clientWidth || 1360
    const height = host.clientHeight || 768

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(1)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.innerHTML = ''
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#dbe8ef')
    scene.fog = new THREE.FogExp2('#dbe8ef', 0.00055)

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.5, 4500)

    // Warm Studio Ghibli sunlit key + sky-cobalt hemisphere fill
    const hemiLight = new THREE.HemisphereLight('#e8f2ff', '#5d6e52', 1.15)
    scene.add(hemiLight)

    const sunLight = new THREE.DirectionalLight('#fff2d6', 2.05)
    sunLight.position.set(220, 310, 180)
    sunLight.castShadow = true
    sunLight.shadow.mapSize.set(2048, 2048)
    sunLight.shadow.bias = -0.0004
    scene.add(sunLight)

    const rimLight = new THREE.DirectionalLight('#9ec0e6', 0.55)
    rimLight.position.set(-200, 140, -190)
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

    let activeGroup: THREE.Group | null = null
    let activeId = ''
    const cachedCenter = new THREE.Vector3()
    let cachedRadius = 20

    const renderTurntable = (objectId: string, azimuthDeg: number, elevationDeg = 22): boolean => {
      if (activeId !== objectId || !activeGroup) {
        if (activeGroup) {
          scene.remove(activeGroup)
          activeGroup.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.geometry?.dispose()
            }
          })
        }
        const built = buildHeroObjectById(objectId)
        activeGroup = built.group
        activeId = objectId
        scene.add(activeGroup)
        activeGroup.updateMatrixWorld(true)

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

        const isWater = WATER_BASED_IDS.has(objectId)
        plinthMat.color.set(isWater ? KAZUO_OGA_PALETTE.waterShallowJade : KAZUO_OGA_PALETTE.sunlitSage)
        plinthMat.roughness = isWater ? 0.42 : 0.88

        const shadowSpan = Math.max(40, cachedRadius * 1.45)
        sunLight.shadow.camera.left = -shadowSpan
        sunLight.shadow.camera.right = shadowSpan
        sunLight.shadow.camera.top = shadowSpan
        sunLight.shadow.camera.bottom = -shadowSpan
        sunLight.shadow.camera.near = 1
        sunLight.shadow.camera.far = 1400
        sunLight.shadow.camera.updateProjectionMatrix()
      }

      const az = THREE.MathUtils.degToRad(azimuthDeg)
      const el = THREE.MathUtils.degToRad(elevationDeg)
      const distMult = CLOSEUP_CREATURE_SHOWCASE_IDS.has(objectId) ? 1.38 : 1.92
      const dist = cachedRadius * distMult
      camera.position.set(
        cachedCenter.x + Math.sin(az) * Math.cos(el) * dist,
        cachedCenter.y + Math.sin(el) * dist,
        cachedCenter.z + Math.cos(az) * Math.cos(el) * dist,
      )
      camera.lookAt(cachedCenter)
      renderer.render(scene, camera)
      return true
    }

    window.__naHangRenderTurntable = renderTurntable
    renderTurntable('cfrd_dam_spillway', -35, 24)
    window.__naHangTurntableReady = true

    return () => {
      window.__naHangTurntableReady = false
      delete window.__naHangRenderTurntable
      plinthGeo.dispose()
      plinthMat.dispose()
      renderer.dispose()
    }
  }, [])

  return <div ref={hostRef} className="w-screen h-screen overflow-hidden bg-slate-200" />
}
