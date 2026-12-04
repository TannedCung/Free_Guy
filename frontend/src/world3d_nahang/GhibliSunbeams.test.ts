import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { getNaHangWorldModel } from './core/worldModel'
import { createGhibliShaderUniforms, type NaHangTerrainAccess } from './GhibliMaterials'
import {
  buildCuratedHeroKomorebiAnchors,
  computeKomorebiShaftAxisOffset,
  createGhibliSunbeams,
  DEFAULT_KOMOREBI_OPTICS,
  evaluateKomorebiVisibility,
  type CanopySunbeamAnchor,
} from './GhibliSunbeams'
import { createNaHangSkyAndLighting } from './SkyAndLighting'
import { createNaHangTerrainSystem } from './TerrainShader'

function createWorldTerrainAccess(): NaHangTerrainAccess {
  const world = getNaHangWorldModel()
  const normalScratch = new THREE.Vector3()
  return {
    worldWidthM: world.WORLD_WIDTH_M,
    worldDepthM: world.WORLD_DEPTH_M,
    reservoirWaterY: world.RESERVOIR_WATER_Y,
    spillwayWeirY: world.SPILLWAY_WEIR_Y,
    tailraceWaterY: world.TAILRACE_WATER_Y,
    getTerrainHeight: (x, z) => world.getTerrainHeight(x, z),
    getSkirtTerrainHeight: (x, z) => world.getSkirtTerrainHeight(x, z),
    getTerrainNormal: (x, z, out) => {
      const dst = out ?? normalScratch
      const n = world.getTerrainNormal(x, z)
      return dst.set(n[0], n[1], n[2])
    },
    getBiomeSample: (x, z) => world.biomeSampler.sampleBiome(x, z),
    isReservoirWater: (x, z) => world.isReservoirWater(x, z),
    isTailraceWater: (x, z) => world.isTailraceWater(x, z),
    getRoadDistance: (x, z) => world.queryRoadNearest(x, z).distanceM,
  }
}

function buildSyntheticCanopyAnchors(
  terrain: NaHangTerrainAccess,
  targetCount: number
): CanopySunbeamAnchor[] {
  const anchors: CanopySunbeamAnchor[] = []
  const kinds: ReadonlyArray<CanopySunbeamAnchor['kind']> = ['broadleaf', 'hoa_ban', 'bamboo']
  let idx = 0
  for (let z = -420; z <= 460 && anchors.length < targetCount; z += 36) {
    for (let x = -640; x <= 580 && anchors.length < targetCount; x += 42) {
      if (terrain.isReservoirWater(x, z) || terrain.isTailraceWater(x, z)) continue
      if ((terrain.getRoadDistance?.(x, z) ?? 999) < 12.0) continue
      const y = terrain.getTerrainHeight(x, z) + 9.2
      anchors.push({
        x,
        y,
        z,
        crownRadiusM: 5.8 + (idx % 3) * 1.1,
        kind: kinds[idx % kinds.length],
      })
      idx++
    }
  }
  return anchors
}

describe('GhibliSunbeams — Studio Ghibli Komorebi Canopy Shafts, Pollen & Ground Dapple', () => {
  const terrain = createWorldTerrainAccess()

  it('(a) populates volumetric Komorebi shafts & 260 sunlit pollen motes and executes zero-GC update() ticks', () => {
    const sharedUniforms = createGhibliShaderUniforms(terrain.tailraceWaterY)
    const anchors = buildSyntheticCanopyAnchors(terrain, 130)

    const sys = createGhibliSunbeams({
      terrain,
      sharedUniforms,
      anchors,
      maxShafts: 128,
    })

    expect(sys.activeShaftCount).toBeGreaterThanOrEqual(110)
    expect(sys.activeShaftCount).toBeLessThanOrEqual(128)
    expect(sys.shaftMesh.count).toBe(sys.activeShaftCount)
    expect(sys.pollenPoints.geometry.drawRange.count).toBe(DEFAULT_KOMOREBI_OPTICS.pollenMoteCount)

    // Painterly soft volumetric material invariants (zero hard quad/cylinder borders)
    const shaftMat = sys.shaftMesh.material as THREE.ShaderMaterial
    expect(shaftMat.transparent).toBe(true)
    expect(shaftMat.depthWrite).toBe(false)
    expect(shaftMat.blending).toBe(THREE.AdditiveBlending)
    expect(shaftMat.side).toBe(THREE.DoubleSide)
    expect(shaftMat.fragmentShader).toContain('uFresnelPower')
    expect(shaftMat.fragmentShader).toContain('uLeafShutterSpeed')
    expect(shaftMat.fragmentShader).toContain('gl_FragColor = vec4(rayCol, alpha);')
    expect(shaftMat.fragmentShader).not.toContain('Math.')

    // Curated hero groves must be valid dry-land, off-road positions
    const heroAnchors = buildCuratedHeroKomorebiAnchors(terrain)
    expect(heroAnchors.length).toBeGreaterThanOrEqual(18)
    for (const ha of heroAnchors) {
      expect(terrain.isReservoirWater(ha.x, ha.z)).toBe(false)
      expect(terrain.isTailraceWater(ha.x, ha.z)).toBe(false)
      expect(terrain.getRoadDistance?.(ha.x, ha.z) ?? 999).toBeGreaterThanOrEqual(7.5)
    }

    // Strict -uSunDirection alignment check across midday and golden sunset angles
    const offsetOut = new THREE.Vector3()
    const crossCheck = new THREE.Vector3()
    for (const rawSun of [
      new THREE.Vector3(0.54, 0.72, 0.43).normalize(),
      new THREE.Vector3(-0.75, 0.31, 0.48).normalize(),
      new THREE.Vector3(0.78, 0.31, -0.32).normalize(),
    ]) {
      computeKomorebiShaftAxisOffset(rawSun, 11.5, 1.0, offsetOut)
      expect(offsetOut.y).toBeCloseTo(-11.5, 5)
      crossCheck.copy(offsetOut).normalize().cross(rawSun)
      expect(crossCheck.length()).toBeLessThan(1e-6)
    }

    // Zero-GC / zero-mutation invariant across 600 frames: instanceMatrix version & uniform object identities stay constant
    const initialMatrixRef = sys.shaftMesh.instanceMatrix.array
    const initialObserverVec = shaftMat.uniforms.uObserverPos.value
    const camPos = new THREE.Vector3(-622.5, 70.6, 236.2)

    for (let f = 0; f < 600; f++) {
      const t = f * (1 / 60)
      camPos.x = -622.5 + Math.sin(t) * 3.0
      sys.update(1 / 60, t, camPos)
    }

    expect(sys.shaftMesh.instanceMatrix.array).toBe(initialMatrixRef)
    expect(shaftMat.uniforms.uObserverPos.value).toBe(initialObserverVec)
    expect((shaftMat.uniforms.uKomorebiTime.value as number)).toBeCloseTo(599 / 60, 5)

    sys.dispose()
  })

  it('(b) responds smoothly to diurnal & weather states: radiant in day/golden_sunset, boosted in mist/sun_shower, ~0 at night & monsoon_storm', () => {
    const sharedUniforms = createGhibliShaderUniforms(terrain.tailraceWaterY)
    const sky = createNaHangSkyAndLighting({
      sharedUniforms,
      terrain,
      initialDiurnal: 'day',
      initialWeather: 'clear',
    })
    const anchors = buildSyntheticCanopyAnchors(terrain, 64)
    const sys = createGhibliSunbeams({
      terrain,
      sharedUniforms,
      anchors,
      maxShafts: 64,
    })

    // 1. Clear Day: lively pleasant summer breeze (windStrength = 0.46) + visible Komorebi shafts & sunlit pollen
    sky.setDiurnalPreset('day', true)
    sky.setWeather('clear', true)
    sys.update(0.016, 1.0)
    expect(sharedUniforms.uWindStrength.value).toBeCloseTo(0.46, 3)
    const dayClearIntensity = sys.getEffectiveIntensity()
    expect(dayClearIntensity).toBeGreaterThan(0.85)
    expect(sys.getCurrentPollenIntensity()).toBeGreaterThan(0.85)
    expect(sys.shaftMesh.visible).toBe(true)
    expect(sys.pollenPoints.visible).toBe(true)

    // 2. Sunny Breeze: windStrength = 0.68
    sky.setWeather('sunny_breeze', true)
    sys.update(0.016, 1.5)
    expect(sharedUniforms.uWindStrength.value).toBeCloseTo(0.68, 3)
    expect(sys.getEffectiveIntensity()).toBeGreaterThan(0.85)

    // 3. Golden Sunset: warm long slanted shafts + glowing pollen motes
    sky.setDiurnalPreset('golden_sunset', true)
    sky.setWeather('clear', true)
    sys.update(0.016, 2.0)
    const sunsetIntensity = sys.getEffectiveIntensity()
    expect(sunsetIntensity).toBeGreaterThan(0.9)
    expect(sys.getCurrentPollenIntensity()).toBeGreaterThan(0.75)
    expect(sys.shaftMesh.visible).toBe(true)
    expect(sys.pollenPoints.visible).toBe(true)

    // 4. Morning Valley Mist & Sun-Shower Rainbow: Tyndall scattering boost > clear day
    sky.setDiurnalPreset('day', true)
    sky.setWeather('morning_valley_mist', true)
    sys.update(0.016, 2.5)
    expect(sys.getEffectiveIntensity()).toBeGreaterThan(dayClearIntensity * 1.15)

    sky.setWeather('sun_shower_rainbow', true)
    sys.update(0.016, 3.0)
    expect(sys.getEffectiveIntensity()).toBeGreaterThan(dayClearIntensity * 1.1)

    // 5. Night: sunbeams and daytime pollen motes fade cleanly to 0!
    sky.setDiurnalPreset('night', true)
    sky.setWeather('clear', true)
    sys.update(0.016, 4.0)
    expect(sys.getEffectiveIntensity()).toBe(0)
    expect(sys.getCurrentPollenIntensity()).toBe(0)
    expect(sys.shaftMesh.visible).toBe(false)
    expect(sys.pollenPoints.visible).toBe(false)

    // 6. Tropical Rain & Monsoon Storm: heavy overcast rain fades sunbeams cleanly to 0
    sky.setDiurnalPreset('day', true)
    sky.setWeather('tropical_rain', true)
    sys.update(0.016, 5.0)
    expect(sys.getEffectiveIntensity()).toBe(0)
    expect(sys.shaftMesh.visible).toBe(false)

    sky.setWeather('monsoon_storm', true)
    sys.update(0.016, 5.5)
    expect(sys.getEffectiveIntensity()).toBe(0)
    expect(sys.shaftMesh.visible).toBe(false)

    // Low horizon grazing sun (< 0.06 elevation) also fades to 0
    expect(evaluateKomorebiVisibility(0.8, 0.03, 0.0, 0.04)).toBe(0)

    sys.dispose()
    sky.dispose()
  })

  it('(c) scales activeShaftCount and pollen drawRange cleanly across high, balanced, and fast quality tiers', () => {
    const sharedUniforms = createGhibliShaderUniforms(terrain.tailraceWaterY)
    const anchors = buildSyntheticCanopyAnchors(terrain, 120)
    const sys = createGhibliSunbeams({
      terrain,
      sharedUniforms,
      anchors,
      maxShafts: 120,
      pollenMoteCount: 260,
    })

    sys.applyQualityTier('high')
    const highShafts = sys.activeShaftCount
    const highPollen = sys.pollenPoints.geometry.drawRange.count
    expect(highShafts).toBe(120)
    expect(highPollen).toBe(260)

    sys.applyQualityTier('balanced')
    const balancedShafts = sys.activeShaftCount
    const balancedPollen = sys.pollenPoints.geometry.drawRange.count
    expect(balancedShafts).toBe(Math.round(120 * 0.65))
    expect(sys.shaftMesh.count).toBe(balancedShafts)
    expect(balancedPollen).toBe(Math.round(260 * 0.65))

    sys.applyQualityTier('fast')
    const fastShafts = sys.activeShaftCount
    const fastPollen = sys.pollenPoints.geometry.drawRange.count
    expect(fastShafts).toBe(Math.round(120 * 0.32))
    expect(sys.shaftMesh.count).toBe(fastShafts)
    expect(fastPollen).toBe(Math.round(260 * 0.32))

    expect(highShafts).toBeGreaterThan(balancedShafts)
    expect(balancedShafts).toBeGreaterThan(fastShafts)

    // Restoring high tier restores full counts cleanly
    sys.applyQualityTier('high')
    expect(sys.activeShaftCount).toBe(highShafts)
    expect(sys.pollenPoints.geometry.drawRange.count).toBe(highPollen)

    sys.dispose()
  })

  it('(d) preserves TerrainShader sampleRenderedHeight 0.000m parity and injects Komorebi ground dapple + meadow breeze sheen', () => {
    const sharedUniforms = createGhibliShaderUniforms(terrain.tailraceWaterY)
    const terrainSys = createNaHangTerrainSystem({
      terrain,
      sharedUniforms,
    })

    // Verify TerrainSystem works directly as GhibliSunbeamsOptions.terrain too
    const sunbeamsFromTerrainSys = createGhibliSunbeams({
      terrain: terrainSys,
      sharedUniforms,
      anchors: buildSyntheticCanopyAnchors(terrain, 24),
      maxShafts: 24,
      includeCuratedHeroGroves: false,
    })
    expect(sunbeamsFromTerrainSys.activeShaftCount).toBe(24)

    // Exact Float32 vertex parity check on coreMesh grid vertices (0.000m collision grounding guarantee)
    const coreGeom = terrainSys.coreMesh.geometry
    const posAttr = coreGeom.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < posAttr.count; i += 497) {
      const vx = posAttr.getX(i)
      const vy = posAttr.getY(i)
      const vz = posAttr.getZ(i)
      expect(vy).toBe(Math.fround(terrain.getTerrainHeight(vx, vz)))
      expect(terrainSys.sampleRenderedHeight(vx, vz)).toBeCloseTo(vy, 4)
    }

    // Verify TerrainShader fragment shader compiles cleanly with Komorebi dapple & meadow breeze wave
    const coreMat = terrainSys.coreMesh.material as THREE.MeshStandardMaterial
    const mockShader: THREE.WebGLProgramParametersWithUniforms = {
      uniforms: {},
      vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}',
      fragmentShader:
        '#include <common>\nvoid main() {\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <opaque_fragment>\n}',
    } as unknown as THREE.WebGLProgramParametersWithUniforms
    coreMat.onBeforeCompile(mockShader, null as unknown as THREE.WebGLRenderer)

    expect(mockShader.fragmentShader).toContain('sampleTravelingWindGust')
    expect(mockShader.fragmentShader).toContain('canopyPlaneXZ')
    expect(mockShader.fragmentShader).toContain('ghibliKomorebiSunPool')

    sunbeamsFromTerrainSys.dispose()
    terrainSys.dispose()
  })
})
