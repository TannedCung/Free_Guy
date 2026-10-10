import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { getNaHangWorldModel } from './core/worldModel'
import {
  createGhibliShaderUniforms,
  type NaHangTerrainAccess,
} from './GhibliMaterials'
import { createNaHangTerrainSystem, type RoadOverlayPolyline } from './TerrainShader'
import { createNaHangWaterAndHydraulics, type SpillwayStation } from './WaterAndHydraulics'
import { createNaHangForestsAndMeadows } from './ForestsAndMeadows'
import { createNaHangSkyAndLighting } from './SkyAndLighting'
import type { DiurnalPresetId, NaHangWeatherId } from './contracts'

declare global {
  interface Window {
    __naHangMapReady?: boolean
    __naHangSetStageMode?: (mode: 'terrain_blockout' | 'style_gate') => void
    __naHangSetCamera?: (
      px: number,
      py: number,
      pz: number,
      tx: number,
      ty: number,
      tz: number,
    ) => void
    __naHangSetTimePreset?: (preset: DiurnalPresetId) => void
    __naHangSetWeather?: (weather: NaHangWeatherId) => void
    __naHangRenderAt?: (simTimeSec: number) => void
  }
}

export default function StyleGateHarness() {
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
    renderer.toneMappingExposure = 1.06
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.innerHTML = ''
    host.appendChild(renderer.domElement)

    const world = getNaHangWorldModel()
    const sharedUniforms = createGhibliShaderUniforms(world.TAILRACE_WATER_Y)

    const terrainAccess: NaHangTerrainAccess = {
      worldWidthM: world.WORLD_WIDTH_M,
      worldDepthM: world.WORLD_DEPTH_M,
      reservoirWaterY: world.RESERVOIR_WATER_Y,
      spillwayWeirY: world.SPILLWAY_WEIR_Y,
      tailraceWaterY: world.TAILRACE_WATER_Y,
      getTerrainHeight: (x, z) => world.getTerrainHeight(x, z),
      getSkirtTerrainHeight: (x, z) => world.getSkirtTerrainHeight(x, z),
      getTerrainNormal: (x, z, out) => {
        const target = out ?? new THREE.Vector3()
        const n = world.getTerrainNormal(x, z)
        return target.set(n[0], n[1], n[2])
      },
      getBiomeSample: (x, z) => world.biomeSampler.sampleBiome(x, z),
      isReservoirWater: (x, z) => world.isReservoirWater(x, z),
      isTailraceWater: (x, z) => world.isTailraceWater(x, z),
      getRoadDistance: (x, z) => world.queryRoadNearest(x, z).distanceM,
      isStructureFootprint: (x, z) => {
        for (const lm of Object.values(world.landmarks)) {
          if (lm.category === 'natural_feature') continue
          const dx = Math.abs(x - lm.x)
          const dz = Math.abs(z - lm.z)
          if (dx <= lm.footprintM[0] * 0.58 + 8 && dz <= lm.footprintM[1] * 0.58 + 8) {
            return true
          }
        }
        return false
      },
    }

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(46, width / height, 1.0, 5200)
    const camTarget = new THREE.Vector3(-40, 56, 40)
    camera.position.set(-230, 112, 265)
    camera.lookAt(camTarget)

    const roadOverlays: RoadOverlayPolyline[] = Object.values(world.roads).map((r) => ({
      id: r.id,
      style: r.roadClass === 'highway' ? 'ql279_highway' : 'secondary_asphalt',
      points: r.samples.filter((s) => !s.onDeck).map((s) => [s.x, s.z] as const),
      widthM: r.widthM,
      shoulderM: r.roadClass === 'highway' ? 3.2 : 2.2,
    }))

    const skySys = createNaHangSkyAndLighting({
      sharedUniforms,
      terrain: terrainAccess,
      initialDiurnal: 'day',
      initialWeather: 'sunny_breeze',
      enableShadows: true,
      shadowMapSize: 2048,
    })
    scene.add(skySys.group)

    const terrainSys = createNaHangTerrainSystem({
      terrain: terrainAccess,
      sharedUniforms,
      skirtHalfExtentM: world.SKIRT_HALF_EXTENT_M,
      roads: roadOverlays,
    })
    scene.add(terrainSys.group)

    // Build spillway water profile from worldModel.spillwayProfile
    const sp = world.spillwayProfile
    const stations: SpillwayStation[] = []
    for (let i = 0; i <= 18; i++) {
      const u = i / 18
      const x = THREE.MathUtils.lerp(sp.weirCenter[0], sp.chuteEnd[0], u)
      const z = THREE.MathUtils.lerp(sp.weirCenter[1], sp.chuteEnd[1], u)
      stations.push({
        x,
        y: sp.sampleChuteY(u),
        z,
        widthM: THREE.MathUtils.lerp(sp.weirWidthM, sp.chuteEndWidthM, u),
        aeration: Math.min(1, u * 1.15),
      })
    }
    const waterSys = createNaHangWaterAndHydraulics({
      terrain: terrainAccess,
      sharedUniforms,
      skirtHalfExtentM: world.SKIRT_HALF_EXTENT_M,
      spillwayProfile: {
        stations,
        tailraceFoamPath: [sp.chuteEnd, sp.plungePoolCenter, sp.tailraceMergeXZ],
        tailraceFoamWidthM: 32,
      },
    })
    scene.add(waterSys.group)

    const foliageSys = createNaHangForestsAndMeadows({
      terrain: terrainAccess,
      sharedUniforms,
    })
    scene.add(foliageSys.group)

    let lastSimT = 0
    const renderAt = (simTimeSec: number) => {
      const dt = Math.max(0.016, Math.min(0.1, Math.abs(simTimeSec - lastSimT) || 0.033))
      lastSimT = simTimeSec
      skySys.update(dt, simTimeSec, camTarget)
      waterSys.update(dt, simTimeSec)
      foliageSys.update(dt, simTimeSec)
      renderer.render(scene, camera)
    }

    window.__naHangSetStageMode = (mode) => {
      foliageSys.group.visible = mode !== 'terrain_blockout'
      skySys.cloudsGroup.visible = mode !== 'terrain_blockout'
    }
    window.__naHangSetCamera = (px, py, pz, tx, ty, tz) => {
      camera.position.set(px, py, pz)
      camTarget.set(tx, ty, tz)
      camera.lookAt(camTarget)
    }
    window.__naHangSetTimePreset = (preset) => {
      skySys.setDiurnalPreset(preset, true)
    }
    window.__naHangSetWeather = (weather) => {
      skySys.setWeather(weather, true)
    }
    window.__naHangRenderAt = renderAt

    renderAt(1.0)
    window.__naHangMapReady = true

    return () => {
      window.__naHangMapReady = false
      foliageSys.dispose()
      waterSys.dispose()
      terrainSys.dispose()
      skySys.dispose()
      renderer.dispose()
    }
  }, [])

  return <div ref={hostRef} className="w-screen h-screen overflow-hidden" />
}
