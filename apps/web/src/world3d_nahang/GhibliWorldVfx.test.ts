import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createNaHangCoupledMechanics } from './CoupledMechanics'
import {
  createGhibliShaderUniforms,
  type NaHangTerrainAccess,
} from './GhibliMaterials'
import {
  DEFAULT_NA_HANG_VFX_SPEC,
  createGhibliWorldVfxDirector,
  type GhibliWorldVfxFrame,
} from './GhibliWorldVfxDirector'
import { createTayWatermillAndForgeGroup } from './objects/TayWatermillAndForge'

function createMockTerrain(options?: {
  groundY?: number
  reservoirWaterY?: number
  tailraceWaterY?: number
  isReservoirWater?: (x: number, z: number) => boolean
  isTailraceWater?: (x: number, z: number) => boolean
}): NaHangTerrainAccess {
  const groundY = options?.groundY ?? 48.0
  const reservoirWaterY = options?.reservoirWaterY ?? 92.0
  const tailraceWaterY = options?.tailraceWaterY ?? 42.0
  return {
    worldWidthM: 1440,
    worldDepthM: 1120,
    reservoirWaterY,
    spillwayWeirY: 89.5,
    tailraceWaterY,
    getTerrainHeight: () => groundY,
    getTerrainNormal: (_x, _z, out = new THREE.Vector3()) => out.set(0, 1, 0),
    getBiomeSample: () => ({
      biome: 'meadow',
      slope: 0.05,
      elevationM: groundY,
      waterProximity: 0.2,
      moisture: 0.5,
    }) as unknown as ReturnType<NaHangTerrainAccess['getBiomeSample']>,
    isReservoirWater: options?.isReservoirWater ?? (() => false),
    isTailraceWater: options?.isTailraceWater ?? (() => false),
  }
}

function makeFrame(overrides: Partial<GhibliWorldVfxFrame> = {}): GhibliWorldVfxFrame {
  return {
    cameraPos: new THREE.Vector3(-550, 56, 415),
    rainIntensity: 0,
    nocturnalGlow: 0,
    spillwayDischarge01: 0.85,
    hearthGlow01: 0.72,
    bellowsAirflow01: 0.5,
    ...overrides,
  }
}

describe('GhibliWorldVfxDirector', () => {
  it('enforces strictly increasing quality-tier budgets (fast < balanced < high)', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    const terrain = createMockTerrain()
    const director = createGhibliWorldVfxDirector({
      terrain,
      sharedUniforms,
      initialTier: 'fast',
    })

    // Enable nocturnal + rain + spillway so all 7 layers report active instance counts
    const fullFrame = makeFrame({
      nocturnalGlow: 0.9,
      rainIntensity: 0.35, // active rain (>0.05) without suppressing petals (<0.45)
      spillwayDischarge01: 1.0,
      hearthGlow01: 0.85,
    })

    director.applyQualityTier('fast')
    director.update(1 / 60, 1.0, fullFrame)
    const fast = { ...director.getDiagnostics() }

    director.applyQualityTier('balanced')
    director.update(1 / 60, 2.0, fullFrame)
    const balanced = { ...director.getDiagnostics() }

    director.applyQualityTier('high')
    director.update(1 / 60, 3.0, fullFrame)
    const high = { ...director.getDiagnostics() }

    expect(fast.activePetals).toBe(DEFAULT_NA_HANG_VFX_SPEC.qualityBudgets.fast.petals)
    expect(balanced.activePetals).toBe(DEFAULT_NA_HANG_VFX_SPEC.qualityBudgets.balanced.petals)
    expect(high.activePetals).toBe(DEFAULT_NA_HANG_VFX_SPEC.qualityBudgets.high.petals)

    expect(fast.activePetals).toBeLessThan(balanced.activePetals)
    expect(balanced.activePetals).toBeLessThan(high.activePetals)

    expect(fast.activeSmokePuffs).toBeLessThan(balanced.activeSmokePuffs)
    expect(balanced.activeSmokePuffs).toBeLessThan(high.activeSmokePuffs)

    expect(fast.activeLanternHalos).toBeLessThan(balanced.activeLanternHalos)
    expect(balanced.activeLanternHalos).toBeLessThan(high.activeLanternHalos)

    expect(fast.activeValleyMistRibbons).toBeLessThan(balanced.activeValleyMistRibbons)
    expect(balanced.activeValleyMistRibbons).toBeLessThan(high.activeValleyMistRibbons)

    expect(fast.activeRainSplashes).toBeLessThan(balanced.activeRainSplashes)
    expect(balanced.activeRainSplashes).toBeLessThan(high.activeRainSplashes)

    expect(fast.activeSpillwayDroplets).toBeLessThan(balanced.activeSpillwayDroplets)
    expect(balanced.activeSpillwayDroplets).toBeLessThan(high.activeSpillwayDroplets)

    expect(fast.totalActiveInstances).toBeLessThan(balanced.totalActiveInstances)
    expect(balanced.totalActiveInstances).toBeLessThan(high.totalActiveInstances)

    director.dispose()
  })

  it('gates lantern halos, moths, and campfire PointLights strictly by nocturnalGlow > 0.08', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    sharedUniforms.uDayFactor.value = 1.0
    const terrain = createMockTerrain()
    const director = createGhibliWorldVfxDirector({
      terrain,
      sharedUniforms,
      initialTier: 'balanced',
    })

    const haloMesh = director.group.getObjectByName('ghibli_vfx_lantern_halos') as THREE.InstancedMesh
    const mothMesh = director.group.getObjectByName('ghibli_vfx_lantern_moths') as THREE.InstancedMesh
    const campfireLights = director.group.children.filter(
      (c): c is THREE.PointLight => c instanceof THREE.PointLight,
    )
    expect(campfireLights.length).toBe(DEFAULT_NA_HANG_VFX_SPEC.campfireEmitters.length)

    // Bright midday: nocturnalGlow <= 0.08 -> lanterns, moths & campfire PointLights OFF
    director.update(1 / 60, 1.0, makeFrame({ nocturnalGlow: 0.05 }))
    const dayDiag = director.getDiagnostics()
    expect(dayDiag.activeLanternHalos).toBe(0)
    expect(dayDiag.activeLanternMoths).toBe(0)
    expect(dayDiag.lanternVisibility01).toBe(0)
    expect(dayDiag.campfireLightIntensity).toBe(0)
    expect(haloMesh.visible).toBe(false)
    expect(mothMesh.visible).toBe(false)
    for (const light of campfireLights) {
      expect(light.visible).toBe(false)
      expect(light.intensity).toBe(0)
    }

    // Nighttime: nocturnalGlow = 0.85 -> lanterns, moths & warm campfire PointLights ON
    sharedUniforms.uDayFactor.value = 0.05
    director.update(1 / 60, 2.0, makeFrame({ nocturnalGlow: 0.85 }))
    const nightDiag = director.getDiagnostics()
    expect(nightDiag.activeLanternHalos).toBe(DEFAULT_NA_HANG_VFX_SPEC.qualityBudgets.balanced.lanternHalos)
    expect(nightDiag.activeLanternMoths).toBeGreaterThan(0)
    expect(nightDiag.lanternVisibility01).toBeGreaterThan(0.9)
    expect(nightDiag.campfireLightIntensity).toBeGreaterThan(1.5)
    expect(haloMesh.visible).toBe(true)
    expect(mothMesh.visible).toBe(true)
    for (const light of campfireLights) {
      expect(light.visible).toBe(true)
      expect(light.intensity).toBeGreaterThan(1.5)
    }

    director.dispose()
  })

  it('gates rain ribbons & splash rings by rainIntensity > 0.05, snaps splashes to max(terrain, water) + 0.04m, and suppresses petals in heavy storm', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    // Submerged terrain (y=36.0) under reservoir water (y=92.0) when x > 0, dry hill (y=55.0) when x <= 0
    const terrain = createMockTerrain({
      groundY: 55.0,
      reservoirWaterY: 92.0,
      isReservoirWater: (x) => x > 0,
    })
    const director = createGhibliWorldVfxDirector({
      terrain,
      sharedUniforms,
      initialTier: 'balanced',
    })

    const rainMesh = director.group.getObjectByName('ghibli_vfx_rain_ribbons') as THREE.InstancedMesh
    const splashMesh = director.group.getObjectByName('ghibli_vfx_rain_splash_rings') as THREE.InstancedMesh
    const petalMesh = director.group.getObjectByName('ghibli_vfx_petals_and_leaves') as THREE.InstancedMesh

    // Dry weather: rain OFF, petals active
    director.update(1 / 60, 1.0, makeFrame({ rainIntensity: 0.02 }))
    expect(director.getDiagnostics().activeRainRibbons).toBe(0)
    expect(director.getDiagnostics().activeRainSplashes).toBe(0)
    expect(director.getDiagnostics().activePetals).toBe(DEFAULT_NA_HANG_VFX_SPEC.qualityBudgets.balanced.petals)
    expect(rainMesh.visible).toBe(false)
    expect(splashMesh.visible).toBe(false)
    expect(petalMesh.visible).toBe(true)

    // Heavy tropical storm over reservoir water (cameraPos.x = 120 so all splashes x > 0 -> waterY = 92.0)
    director.update(
      1 / 60,
      2.0,
      makeFrame({
        cameraPos: new THREE.Vector3(120, 98, -200),
        rainIntensity: 0.92,
      }),
    )
    const stormDiag = director.getDiagnostics()
    expect(stormDiag.activeRainRibbons).toBe(DEFAULT_NA_HANG_VFX_SPEC.qualityBudgets.balanced.rainSplashes)
    expect(stormDiag.activeRainSplashes).toBe(DEFAULT_NA_HANG_VFX_SPEC.qualityBudgets.balanced.rainSplashes)
    expect(rainMesh.visible).toBe(true)
    expect(splashMesh.visible).toBe(true)
    // Petals suppressed smoothly when rainIntensity > 0.45 -> 0 at 0.92
    expect(stormDiag.petalSuppression01).toBe(1)
    expect(stormDiag.activePetals).toBe(0)
    expect(petalMesh.visible).toBe(false)

    // Verify splash rings snapped to max(55.0, 92.0) + 0.04 = 92.04m
    const mat = new THREE.Matrix4()
    const pos = new THREE.Vector3()
    for (let i = 0; i < splashMesh.count; i++) {
      splashMesh.getMatrixAt(i, mat)
      pos.setFromMatrixPosition(mat)
      expect(pos.y).toBeCloseTo(92.04, 4)
    }

    // Move camera over dry land (cameraPos.x = -200 so all splashes x < 0 -> terrainY = 55.0)
    director.update(
      1 / 60,
      3.0,
      makeFrame({
        cameraPos: new THREE.Vector3(-200, 62, 300),
        rainIntensity: 0.75,
      }),
    )
    for (let i = 0; i < splashMesh.count; i++) {
      splashMesh.getMatrixAt(i, mat)
      pos.setFromMatrixPosition(mat)
      expect(pos.y).toBeCloseTo(55.04, 4)
    }

    director.dispose()
  })

  it('peaks valley mist via uMistDensity, tracks forge hearthGlow01 in woodsmoke, and scales spillway spray with discharge', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    const terrain = createMockTerrain()
    const director = createGhibliWorldVfxDirector({
      terrain,
      sharedUniforms,
      initialTier: 'high',
    })

    // Clear midday mist baseline + low hearth + closed spillway
    sharedUniforms.uMistDensity.value = 0.03
    director.update(1 / 60, 1.0, makeFrame({ hearthGlow01: 0.14, bellowsAirflow01: 0, spillwayDischarge01: 0 }))
    const clearMist = director.getDiagnostics().mistVisibility01
    const coldForgeSmoke = director.getDiagnostics().forgeSmokeStrength01
    expect(director.getDiagnostics().activeSpillwayDroplets).toBe(0)

    // Morning valley mist + blazing hearth + full spillway discharge
    sharedUniforms.uMistDensity.value = 0.36
    director.update(1 / 60, 2.0, makeFrame({ hearthGlow01: 0.95, bellowsAirflow01: 0.9, spillwayDischarge01: 0.95 }))
    const peakMist = director.getDiagnostics().mistVisibility01
    const hotForgeSmoke = director.getDiagnostics().forgeSmokeStrength01
    const fullSpillway = director.getDiagnostics().activeSpillwayDroplets

    expect(peakMist).toBeGreaterThan(clearMist * 4)
    expect(peakMist).toBeCloseTo(1.0, 2)
    expect(hotForgeSmoke).toBeGreaterThan(coldForgeSmoke + 0.5)
    expect(fullSpillway).toBeGreaterThan(100)

    director.dispose()
  })

  it('disposes cleanly and makes subsequent update calls safe no-ops', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    const terrain = createMockTerrain()
    const parent = new THREE.Group()
    const director = createGhibliWorldVfxDirector({
      terrain,
      sharedUniforms,
      initialTier: 'balanced',
    })
    parent.add(director.group)

    director.update(1 / 60, 0.5, makeFrame({ nocturnalGlow: 0.7, rainIntensity: 0.5 }))
    expect(director.group.children.length).toBeGreaterThan(0)

    director.dispose()
    expect(director.group.children.length).toBe(0)
    expect(director.group.parent).toBeNull()

    // Safe no-op after dispose + idempotent double-dispose
    expect(() => director.update(1 / 60, 1.0, makeFrame({ nocturnalGlow: 0.8 }))).not.toThrow()
    expect(() => director.dispose()).not.toThrow()
  })

  it('routes campfires into zero-recompile GPU lantern table without adding THREE.PointLight when registerCampfireLantern is provided', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    const terrain = createMockTerrain()
    const registered: Array<{ x: number; y: number; z: number; color: string }> = []
    const director = createGhibliWorldVfxDirector({
      terrain,
      sharedUniforms,
      initialTier: 'balanced',
      registerCampfireLantern: (pos, colorHex) => {
        registered.push({ x: pos.x, y: pos.y, z: pos.z, color: colorHex })
      },
    })

    const pointLights = director.group.children.filter((c) => c instanceof THREE.PointLight)
    expect(pointLights.length).toBe(0)
    expect(registered.length).toBe(DEFAULT_NA_HANG_VFX_SPEC.campfireEmitters.length)

    director.update(1 / 60, 2.0, makeFrame({ nocturnalGlow: 0.85 }))
    expect(director.getDiagnostics().campfireLightIntensity).toBeGreaterThan(1.5)
    director.dispose()
  })
})

describe('TayWatermillAndForge HDR VFX Upgrades', () => {
  it('emits 36 HDR velocity-stretched anvil sparks with floor bounce, bellows hearth surge, and wheel-omega-gated splash droplets', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    const workshop = createTayWatermillAndForgeGroup({ sharedUniforms })
    const mech = createNaHangCoupledMechanics({ initialMillSluice01: 0 })

    const splashInst = workshop.group.getObjectByName('tayMillWheelSplashDroplets') as THREE.InstancedMesh
    const sparkInst = workshop.group.getObjectByName('tayForgeAnvilSparks') as THREE.InstancedMesh
    const shimmerInst = workshop.group.getObjectByName('tayForgeHearthShimmerWisps') as THREE.InstancedMesh

    expect(splashInst).toBeDefined()
    expect(sparkInst).toBeDefined()
    expect(shimmerInst).toBeDefined()
    expect((sparkInst.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeCloseTo(2.6, 2)

    // Stopped wheel (wheelOmegaRadS < 0.02): strictly 0 active wheel splash droplets
    workshop.updateMechanics(1 / 60, 0.5, { ...mech.snapshot, wheelOmegaRadS: 0.01 })
    expect(splashInst.visible).toBe(false)
    expect(splashInst.count).toBe(0)

    // Spinning wheel (wheelOmegaRadS = 2.4): 36 active curved sheet-runoff droplets
    workshop.updateMechanics(1 / 60, 1.0, {
      ...mech.snapshot,
      wheelOmegaRadS: 2.4,
      flumeFlowAtWheel01: 0.9,
      hearthGlow01: 0.5,
      bellowsAirflow01: 0.0,
    })
    expect(splashInst.visible).toBe(true)
    expect(splashInst.count).toBe(36)
    const baseLightIntensity = workshop.hearthPointLight.intensity

    // Bellows surge + anvil strike -> hearth flares brighter & HDR velocity-stretched sparks fire
    workshop.updateMechanics(1 / 60, 1.02, {
      ...mech.snapshot,
      wheelOmegaRadS: 2.4,
      hearthGlow01: 0.5,
      bellowsAirflow01: 0.95,
      anvilImpactVelocity: 3.5,
    })
    expect(workshop.hearthPointLight.intensity).toBeGreaterThan(baseLightIntensity + 0.8)

    // Advance sparks and verify velocity-stretched scale.y in 0.14..0.52m and floor bounce >= 0.27m
    const m = new THREE.Matrix4()
    let activeSparkCount = 0
    for (let step = 0; step < 20; step++) {
      workshop.updateMechanics(1 / 60, 1.04 + step / 60, {
        ...mech.snapshot,
        wheelOmegaRadS: 2.4,
        hearthGlow01: 0.75,
        bellowsAirflow01: 0.6,
        anvilImpactVelocity: 0,
      })
      for (let i = 0; i < sparkInst.count; i++) {
        sparkInst.getMatrixAt(i, m)
        const e = m.elements
        const scaleY = Math.hypot(e[4], e[5], e[6])
        const posY = e[13]
        if (scaleY > 0.001) {
          activeSparkCount++
          expect(scaleY).toBeGreaterThanOrEqual(0.14 - 1e-4)
          expect(scaleY).toBeLessThanOrEqual(0.52 + 1e-4)
          expect(posY).toBeGreaterThanOrEqual(0.27 - 1e-4)
        }
      }
    }
    expect(activeSparkCount).toBeGreaterThan(10)

    workshop.dispose()
  })
})
