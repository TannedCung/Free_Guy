import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createNaHangWorldModel, SKIRT_HALF_EXTENT_M } from './core/worldModel'
import { createGhibliGouacheMaterial, createGhibliShaderUniforms } from './GhibliMaterials'
import { createNaHangSkyAndLighting } from './SkyAndLighting'
import { createNaHangTerrainSystem } from './TerrainShader'
import { createTayWatermillAndForgeGroup } from './objects/TayWatermillAndForge'
import { createNaHangCoupledMechanics } from './CoupledMechanics'

describe('TerrainParityAndGhibliEnv — Track B & Tracks E2/E3/E4 Verification', () => {
  it('eliminates phantom dry-valley tailrace puddle, places waterfront anchors on real open water, and keeps SKIRT_HALF_EXTENT_M inside dem_skirt bounds', () => {
    const world = createNaHangWorldModel()

    // 1. Zero phantom dry-valley tailrace puddle behind SE CFRD dam (x in [50..107], z in [96..180] Three.js +Z=South)
    let phantomWetCells = 0
    for (let x = 50; x <= 108; x += 6) {
      for (let z = 96; z <= 180; z += 6) {
        if (world.isTailraceWater(x, z)) phantomWetCells++
      }
    }
    expect(phantomWetCells).toBe(0)

    // 2. Waterfront anchors sit in real open reservoir water (< 90m bed, >= 2m water depth)
    const pier = world.landmarks.hao_nam_pier
    const village = world.landmarks.lang_chai_floating_village
    expect(world.isReservoirWater(pier.x, pier.z)).toBe(true)
    expect(world.getTerrainHeight(pier.x, pier.z)).toBeLessThan(90.0)
    expect(world.isReservoirWater(village.x, village.z)).toBe(true)
    expect(world.getTerrainHeight(village.x, village.z)).toBeLessThan(90.0)

    // 3. SKIRT_HALF_EXTENT_M stays 100% inside real 2.4x Copernicus skirt DEM bounds (±3180m X, ±2332.8m Z)
    expect(SKIRT_HALF_EXTENT_M).toBeLessThanOrEqual(1280)
    const [rxMax, rzMax] = world.unprojectDioramaToRealMeters(SKIRT_HALF_EXTENT_M, SKIRT_HALF_EXTENT_M)
    const [rxMin, rzMin] = world.unprojectDioramaToRealMeters(-SKIRT_HALF_EXTENT_M, -SKIRT_HALF_EXTENT_M)
    expect(Math.abs(rxMax)).toBeLessThanOrEqual(3180)
    expect(Math.abs(rxMin)).toBeLessThanOrEqual(3180)
    expect(Math.abs(rzMax)).toBeLessThanOrEqual(2332.8)
    expect(Math.abs(rzMin)).toBeLessThanOrEqual(2332.8)
  })

  it('eliminates the 18.98m core-to-skirt perimeter cliff seam using blended getTerrainHeight', () => {
    const world = createNaHangWorldModel()
    const sharedUniforms = createGhibliShaderUniforms(world.TAILRACE_WATER_Y)
    const terrainAccess = {
      worldWidthM: world.WORLD_WIDTH_M,
      worldDepthM: world.WORLD_DEPTH_M,
      reservoirWaterY: world.RESERVOIR_WATER_Y,
      spillwayWeirY: world.SPILLWAY_WEIR_Y,
      tailraceWaterY: world.TAILRACE_WATER_Y,
      getTerrainHeight: (x: number, z: number) => world.getTerrainHeight(x, z),
      getSkirtTerrainHeight: (x: number, z: number) => world.getTerrainHeight(x, z),
      getTerrainNormal: (x: number, z: number, out?: THREE.Vector3) => {
        const n = world.getTerrainNormal(x, z)
        return (out ?? new THREE.Vector3()).set(n[0], n[1], n[2])
      },
      getBiomeSample: (x: number, z: number) => world.biomeSampler.sampleBiome(x, z),
      isReservoirWater: (x: number, z: number) => world.isReservoirWater(x, z),
      isTailraceWater: (x: number, z: number) => world.isTailraceWater(x, z),
    }

    const terrainSys = createNaHangTerrainSystem({
      terrain: terrainAccess,
      sharedUniforms,
      skirtHalfExtentM: world.SKIRT_HALF_EXTENT_M,
    })

    // Check every vertex on the skirt mesh near the core boundary (within 15m of ±720/±560) matches blended terrain height
    const pos = terrainSys.skirtMesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const halfW = world.WORLD_WIDTH_M * 0.5
    const halfD = world.WORLD_DEPTH_M * 0.5
    let maxPerimeterJump = 0
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      const dx = Math.abs(x) - halfW
      const dz = Math.abs(z) - halfD
      const over = Math.max(dx, dz)
      if (over >= -1.0 && over <= 15.0) {
        const refY = world.getTerrainHeight(x, z)
        maxPerimeterJump = Math.max(maxPerimeterJump, Math.abs(y - refY))
      }
    }
    expect(maxPerimeterJump).toBeLessThan(1.5)
    terrainSys.dispose()
  })

  it('upgrades SkyCathedralLUT to 2048x256, dims night clouds to deep indigo, and supports materialRole on Ghibli gouache materials', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    const sky = createNaHangSkyAndLighting({
      sharedUniforms,
      initialDiurnal: 'night',
      initialWeather: 'clear',
    })

    const skyMat = sky.skyDomeMesh.material as THREE.ShaderMaterial
    const lutTex = skyMat.uniforms.uSkyCathedralLut.value as THREE.DataTexture
    expect(lutTex.image.width).toBe(2048)
    expect(lutTex.image.height).toBe(256)

    const nightCloudTop = skyMat.uniforms.uCloudTopTint.value as THREE.Color
    // Deep moonlit indigo (never bright lavender > 0.30 linear luminance)
    const luma = 0.2126 * nightCloudTop.r + 0.7152 * nightCloudTop.g + 0.0722 * nightCloudTop.b
    expect(luma).toBeLessThan(0.15)
    sky.dispose()

    const skinMat = createGhibliGouacheMaterial({
      color: '#f2c8a8',
      sharedUniforms,
      materialRole: 'skin',
    })
    const clothMat = createGhibliGouacheMaterial({
      color: '#344e76',
      sharedUniforms,
      materialRole: 'cloth',
    })
    const hairMat = createGhibliGouacheMaterial({
      color: '#201c1a',
      sharedUniforms,
      materialRole: 'hair',
    })
    expect(skinMat.userData.__ghibliMaterialRole).toBe('skin')
    expect(clothMat.userData.__ghibliMaterialRole).toBe('cloth')
    expect(hairMat.userData.__ghibliMaterialRole).toBe('hair')
    expect(skinMat.customProgramCacheKey()).toContain('ghibli_gouache_v6_')
    skinMat.dispose()
    clothMat.dispose()
    hairMat.dispose()
  })

  it('immediately hides watermill cutaway shutters and front posts when setCutawayOpen(true) is triggered', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    const mill = createTayWatermillAndForgeGroup({ sharedUniforms })
    const mech = createNaHangCoupledMechanics({ initialCutawayOpen: false })

    // Initially closed -> cutaway shell visible
    mill.updateMechanics(0.016, 0.1, mech.snapshot)
    expect(mill.namedNodes.shutterLeftGroup.visible).toBe(true)
    expect(mill.namedNodes.Cutaway_FrontPostsFade.visible).toBe(true)

    // Trigger setCutawayOpen(true) without stepping damping -> immediately clears sawmill_cutaway viewport!
    mech.setCutawayOpen(true)
    mill.updateMechanics(0.016, 0.2, mech.snapshot)
    expect(mill.namedNodes.shutterLeftGroup.visible).toBe(false)
    expect(mill.namedNodes.shutterRightGroup.visible).toBe(false)
    expect(mill.namedNodes.Cutaway_FrontPostsFade.visible).toBe(false)
    expect(mill.namedNodes.cutawayRoofFrontGroup.visible).toBe(false)
    mill.dispose()
  })
})
