import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import {
  bindSharedGhibliUniforms,
  createGhibliShaderUniforms,
  DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M,
  GHIBLI_COMMON_GLSL,
  setGhibliFoliageInteractor,
  type NaHangTerrainAccess,
} from './GhibliMaterials'
import {
  createNaHangForestsAndMeadows,
  evaluateFoliagePartingDisplacement,
} from './ForestsAndMeadows'
import {
  createNaHangInteractiveWorldEffects,
  type ContactBrushPropKind,
  type InteractiveSpatialEffectKind,
  type InteractiveStructureInput,
} from './InteractiveWorldEffects'
import type { CharacterActivityPose } from './character_studio/CharacterStudioContracts'

function makeStructure(
  id: string,
  worldX: number,
  worldY: number,
  worldZ: number,
  yawRad = 0,
  realWorldName = id,
  landmarkId?: string
): InteractiveStructureInput {
  const group = new THREE.Group()
  group.name = id
  group.position.set(worldX, worldY, worldZ)
  group.rotation.y = yawRad
  group.updateMatrixWorld(true)
  return {
    id,
    landmarkId,
    realWorldName,
    group,
    worldX,
    worldY,
    worldZ,
    yawRad,
    footprintM: [8, 8],
  }
}

function makeFlatMeadowTerrain(): NaHangTerrainAccess {
  return {
    worldWidthM: 280,
    worldDepthM: 280,
    reservoirWaterY: 92,
    spillwayWeirY: 88,
    tailraceWaterY: 42,
    getTerrainHeight: () => 56,
    getTerrainNormal: (_x, _z, out) => (out ?? new THREE.Vector3()).set(0, 1, 0),
    getBiomeSample: () => ({
      forest: 0.45,
      meadow: 0.85,
      rock: 0.05,
      built: 0.0,
      water: 0.0,
      ndvi: 0.72,
    }),
    isReservoirWater: () => false,
    isTailraceWater: () => false,
    getRoadDistance: () => 40,
    isStructureFootprint: () => false,
  }
}

describe('Reactive Player-Parting Foliage & Grass Bending (GhibliMaterials + ForestsAndMeadows)', () => {
  it('binds uInteractorPos onto GhibliShaderUniforms, GHIBLI_COMMON_GLSL, and grass/fern shaders', () => {
    const shared = createGhibliShaderUniforms(42.0)
    expect(shared.uInteractorPos.value).toBeInstanceOf(THREE.Vector4)
    expect(shared.uInteractorPos.value.w).toBe(0)
    expect(GHIBLI_COMMON_GLSL).toContain('uniform vec4 uInteractorPos;')

    const targetUniforms: Record<string, THREE.IUniform> = {}
    bindSharedGhibliUniforms(targetUniforms, shared)
    expect(targetUniforms.uInteractorPos).toBe(shared.uInteractorPos)

    setGhibliFoliageInteractor(shared, -412.5, 56.0, 288.0, true)
    expect(shared.uInteractorPos.value.x).toBeCloseTo(-412.5, 4)
    expect(shared.uInteractorPos.value.y).toBeCloseTo(56.0, 4)
    expect(shared.uInteractorPos.value.z).toBeCloseTo(288.0, 4)
    expect(shared.uInteractorPos.value.w).toBeCloseTo(DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M, 4)

    const foliage = createNaHangForestsAndMeadows({
      terrain: makeFlatMeadowTerrain(),
      sharedUniforms: shared,
      maxGrassTufts: 120,
    })
    expect(foliage.grassMeadowMesh).toBeInstanceOf(THREE.InstancedMesh)
    expect(foliage.meadowFernMesh).toBeInstanceOf(THREE.InstancedMesh)

    const grassMat = foliage.grassMeadowMesh.material as THREE.MeshStandardMaterial
    const mockShader: THREE.WebGLProgramParametersWithUniforms = {
      uniforms: {},
      vertexShader:
        '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
      fragmentShader:
        '#include <common>\nvoid main() {\n#include <color_fragment>\n#include <opaque_fragment>\n}',
    } as THREE.WebGLProgramParametersWithUniforms
    grassMat.onBeforeCompile(mockShader, {} as THREE.WebGLRenderer)
    expect(mockShader.uniforms.uInteractorPos).toBe(shared.uInteractorPos)
    expect(mockShader.vertexShader).toContain('smoothstep(interactorRadius, 0.15, distXZ)')

    foliage.setInteractor(0, 0, 0, false)
    expect(shared.uInteractorPos.value.w).toBe(0)
    foliage.dispose()
  })

  it('bends grass blades radially outward and slightly downward within radius while keeping roots anchored', () => {
    const out = new THREE.Vector3()
    const interactor = new THREE.Vector4(10, 56, 20, 1.65)

    // Root (bladeHeight01 = 0) never detaches from ground
    const rootBend = evaluateFoliagePartingDisplacement(10.6, 56, 20.0, 0.0, interactor, out)
    expect(rootBend).toBe(0)
    expect(out.length()).toBe(0)

    // Upper blade (+X from player) bends toward +X and slightly downward (-Y)
    const tipBendEast = evaluateFoliagePartingDisplacement(10.55, 56, 20.0, 1.0, interactor, out)
    expect(tipBendEast).toBeGreaterThan(0.5)
    expect(out.x).toBeGreaterThan(0.3)
    expect(Math.abs(out.z)).toBeLessThan(1e-5)
    expect(out.y).toBeLessThan(-0.1)

    // Upper blade (-Z from player) bends toward -Z
    const tipBendNorth = evaluateFoliagePartingDisplacement(10.0, 56, 19.35, 1.0, interactor, out)
    expect(tipBendNorth).toBeGreaterThan(0.45)
    expect(out.z).toBeLessThan(-0.25)
    expect(out.y).toBeLessThan(-0.1)

    // Outside radius (2.2m > 1.65m) or inactive (w = 0) -> zero bend
    expect(evaluateFoliagePartingDisplacement(12.2, 56, 20.0, 1.0, interactor, out)).toBe(0)
    // Character on bridge 8m overhead -> zero bend on riverbank grass below
    expect(evaluateFoliagePartingDisplacement(10.4, 48, 20.0, 1.0, interactor, out)).toBe(0)
  })
})

describe('InteractiveWorldEffects (Kazuo Oga Style, Proximity Hotspots, Springs & All 10 Interactions)', () => {
  it('enforces matte Kazuo Oga gouache materials on all VFX & focus ring meshes and hides focus ring until active', () => {
    const structures = [makeStructure('dao_festival_bell_drum', 0, 50, 0)]
    const effects = createNaHangInteractiveWorldEffects({
      placedStructures: structures,
      isCaptureMode: true,
    })

    effects.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        const mat = obj.material as THREE.MeshStandardMaterial
        expect(mat).toBeInstanceOf(THREE.MeshStandardMaterial)
        expect(mat.roughness).toBeGreaterThanOrEqual(0.74)
        expect(mat.metalness).toBeLessThanOrEqual(0.08)
        expect(mat.fog).toBe(false)
      }
    })

    // Inactive player in ?capture=1 -> focus ring strictly hidden
    effects.update({
      dt: 1 / 60,
      elapsedSec: 0.5,
      player: { active: false, x: 0, y: 50, z: 1.45 },
    })
    expect(effects.getDiagnostics().focusRingVisible).toBe(false)
    expect(effects.getActivePrompt()).toBeNull()

    // Active player within <= 4.5m -> focus ring visible and prompt exposed
    effects.update({
      dt: 1 / 60,
      elapsedSec: 1.0,
      player: { active: true, x: 0, y: 50, z: 2.8 },
    })
    expect(effects.getDiagnostics().focusRingVisible).toBe(true)
    const prompt = effects.getActivePrompt()
    expect(prompt).not.toBeNull()
    expect(prompt?.id).toBe('dao_festival_bell_drum')
    expect(prompt?.actionLabel).toBe('[E] Ring Dao Bronze Bells & Festival Drum')

    effects.dispose()
  })

  it('selects nearest hotspot within <= 4.5m, separates watermill sluice vs forge bays, and enforces hotspot cooldowns', () => {
    const mill = makeStructure('tay_watermill_forge', 100, 66.2, 200, 0)
    const onToggleMillSluice = vi.fn()
    const onStokeForgeBellows = vi.fn()

    const effects = createNaHangInteractiveWorldEffects({
      placedStructures: [mill],
      hotspotCooldownSec: 0.75,
      onToggleMillSluice,
      onStokeForgeBellows,
    })

    // Far away (> 4.5m) -> no prompt
    effects.update({
      dt: 1 / 60,
      elapsedSec: 1.0,
      player: { active: true, x: 100, y: 66.2, z: 212 },
    })
    expect(effects.getActivePrompt()).toBeNull()

    // Near west sluice gate / footbridge side (local -3.55, +1.35 -> world 96.45, 201.35)
    effects.update({
      dt: 1 / 60,
      elapsedSec: 1.2,
      player: { active: true, x: 96.5, y: 66.4, z: 202.2 },
    })
    expect(effects.getActivePrompt()?.id).toBe('tay_watermill_forge:sluice')
    expect(effects.getActivePrompt()?.actionLabel).toBe('[E] Toggle Mill Sluice Flow')

    const firstTrigger = effects.triggerActiveInteraction()
    expect(firstTrigger?.actionKind).toBe('toggle_mill_sluice')
    expect(onToggleMillSluice).toHaveBeenCalledTimes(1)

    // Immediate repeat within 0.75s cooldown is rejected
    expect(effects.triggerActiveInteraction()).toBeNull()
    expect(onToggleMillSluice).toHaveBeenCalledTimes(1)

    // Advance past 0.75s cooldown -> succeeds again
    effects.update({
      dt: 1 / 60,
      elapsedSec: 2.1,
      player: { active: true, x: 96.5, y: 66.4, z: 202.2 },
    })
    expect(effects.triggerActiveInteraction()?.actionKind).toBe('toggle_mill_sluice')
    expect(onToggleMillSluice).toHaveBeenCalledTimes(2)

    // Move to east open forge bay (local +3.35, +1.05 -> world 103.35, 201.05)
    effects.update({
      dt: 1 / 60,
      elapsedSec: 2.5,
      player: { active: true, x: 103.4, y: 66.4, z: 202.0 },
    })
    expect(effects.getActivePrompt()?.id).toBe('tay_watermill_forge:forge')
    expect(effects.getActivePrompt()?.actionLabel).toBe(
      '[E] Stoke Forge Bellows & Strike Billet'
    )
    expect(effects.triggerActiveInteraction()?.actionKind).toBe('stoke_forge_bellows')
    expect(onStokeForgeBellows).toHaveBeenCalledTimes(1)

    effects.dispose()
  })

  it('applies damped harmonic oscillator brush impulses within <= 1.8m, throttles onContactFoley >= 1.2s, and decays non-destructively to exact rest', () => {
    const cayNeu = makeStructure('cay_neu_tay_village_plaza', 20, 58, 30, 0.48)
    const initialYaw = cayNeu.group.rotation.y
    const foleyEvents: Array<{ kind: ContactBrushPropKind; id: string }> = []

    const effects = createNaHangInteractiveWorldEffects({
      placedStructures: [cayNeu],
      contactCooldownSec: 1.25,
      onContactFoley: (kind, _pos, id) => {
        foleyEvents.push({ kind, id })
      },
    })

    // Walk within 1.8m at t = 1.0s
    effects.update({
      dt: 1 / 60,
      elapsedSec: 1.0,
      player: { active: true, x: 20.9, y: 58, z: 30.6, speedMps: 3.2 },
    })
    expect(foleyEvents).toHaveLength(1)
    expect(foleyEvents[0]).toEqual({
      kind: 'ceremonial_pole',
      id: 'cay_neu_tay_village_plaza',
    })

    // Step 4 frames: spring oscillates visibly while preserving yaw
    let peakTilt = 0
    for (let k = 1; k <= 8; k++) {
      effects.update({
        dt: 1 / 60,
        elapsedSec: 1.0 + k / 60,
        player: { active: true, x: 21.0, y: 58, z: 30.7, speedMps: 3.0 },
      })
      const tilt = Math.hypot(cayNeu.group.rotation.x, cayNeu.group.rotation.z)
      if (tilt > peakTilt) peakTilt = tilt
    }
    expect(peakTilt).toBeGreaterThan(0.01)
    expect(cayNeu.group.rotation.y).toBeCloseTo(initialYaw, 6)
    // Still inside 1.25s cooldown -> foley was NOT spammed!
    expect(foleyEvents).toHaveLength(1)

    // Walk away and let damped harmonic oscillator decay to exact rest over ~2.8s
    let t = 1.2
    for (let step = 0; step < 180; step++) {
      t += 1 / 60
      effects.update({
        dt: 1 / 60,
        elapsedSec: t,
        player: { active: true, x: 35, y: 58, z: 45, speedMps: 0 },
      })
    }
    expect(effects.getDiagnostics().activeSpringCount).toBe(0)
    expect(cayNeu.group.rotation.x).toBeCloseTo(0, 6)
    expect(cayNeu.group.rotation.z).toBeCloseTo(0, 6)
    expect(cayNeu.group.rotation.y).toBeCloseTo(initialYaw, 6)
    expect(cayNeu.group.scale.x).toBeCloseTo(1, 6)
    expect(cayNeu.group.scale.y).toBeCloseTo(1, 6)
    expect(cayNeu.group.scale.z).toBeCloseTo(1, 6)

    // Brush again after cooldown (> 1.25s later) -> fires foley a second time
    effects.update({
      dt: 1 / 60,
      elapsedSec: t + 0.1,
      player: { active: true, x: 20.6, y: 58, z: 30.4, speedMps: 3.4 },
    })
    expect(foleyEvents).toHaveLength(2)

    effects.dispose()
  })

  it('dispatches all 10 signature Na Hang landmark, craft, waterfront, engineering, artisan, villager, and mammal interactions with 3D VFX', () => {
    const structures: InteractiveStructureInput[] = [
      makeStructure('tay_watermill_forge', -633, 66.2, 226),
      makeStructure('dao_festival_bell_drum', -622, 65.0, 246),
      makeStructure('ruou_men_la_distillery_hero', -610, 64.0, 260),
      makeStructure('tho_cam_brocade_workshop', -598, 63.0, 274),
      makeStructure('shan_tuyet_ancient_tea_grove', -576, 67.0, 236),
      makeStructure('cay_neu_tay_village_plaza', -604, 64.0, 253),
      makeStructure('cay_neu_riverside_festival', -600, 46.0, 481),
      makeStructure('la_ca_quan_cafe', -520, 47.0, 310),
      makeStructure('na_hang_camping', -540, 45.5, 470),
      makeStructure('hao_nam_pier', -340, 92.0, -255),
      makeStructure('diem_cau_ca_fishing_spot', 210, 92.0, 180),
      makeStructure('powerhouse_342mw', -32, 49.2, -80, 0, 'Powerhouse', 'powerhouse'),
      makeStructure('cfrd_dam_spillway', 120, 96.65, -40, 0, 'CFRD Dam', 'cfrd_dam'),
    ]

    const artisanGroup = new THREE.Group()
    artisanGroup.position.set(-555, 62, 248)
    artisanGroup.updateMatrixWorld(true)

    const villagerGroup = new THREE.Group()
    villagerGroup.position.set(-515, 47, 295)
    villagerGroup.updateMatrixWorld(true)

    const buffaloGroup = new THREE.Group()
    buffaloGroup.position.set(-580, 62, 268)
    buffaloGroup.updateMatrixWorld(true)

    const dogGroup = new THREE.Group()
    dogGroup.position.set(-585, 62, 270)
    dogGroup.updateMatrixWorld(true)

    const onToggleCutaway = vi.fn()
    const onToggleMillSluice = vi.fn()
    const onAdjustDamGates = vi.fn()
    const onStokeForgeBellows = vi.fn()
    const onGreetArtisan = vi.fn()
    const onGreetVillager = vi.fn()
    const onInteractFauna = vi.fn()
    const spatialEffects: InteractiveSpatialEffectKind[] = []
    const poses: CharacterActivityPose[] = []

    const effects = createNaHangInteractiveWorldEffects({
      placedStructures: structures,
      craftArtisans: [
        {
          id: 'artisan_flute_child',
          name: 'Bé Na',
          title: 'Buffalo Flute Herd Child',
          group: artisanGroup,
        },
      ],
      villagers: [
        {
          id: 'villager_lan',
          persona: { name: 'Chị Lan', shortName: 'Chị Lan' },
          root: villagerGroup,
        },
      ],
      buffaloes: [{ id: 'buffalo_0_0', root: buffaloGroup }],
      dogs: [{ id: 'dog_0_0', root: dogGroup }],
      onToggleCutaway,
      onToggleMillSluice,
      onAdjustDamGates,
      onStokeForgeBellows,
      onGreetArtisan,
      onGreetVillager,
      onInteractFauna,
      onPlaySpatialEffect: (eff) => spatialEffects.push(eff),
      onPlayerInteractPose: (_pos, pose) => poses.push(pose),
    })

    const idsToTrigger = [
      'tay_watermill_forge:sluice',
      'tay_watermill_forge:forge',
      'dao_festival_bell_drum',
      'ruou_men_la_distillery_hero',
      'tho_cam_brocade_workshop',
      'shan_tuyet_ancient_tea_grove',
      'cay_neu_tay_village_plaza',
      'cay_neu_riverside_festival',
      'la_ca_quan_cafe',
      'na_hang_camping',
      'hao_nam_pier',
      'diem_cau_ca_fishing_spot',
      'powerhouse_342mw',
      'cfrd_dam',
      'artisan_flute_child',
      'villager_lan',
      'buffalo_0_0',
      'dog_0_0',
    ]

    let elapsed = 1.0
    for (const id of idsToTrigger) {
      elapsed += 1.0
      effects.update({
        dt: 1 / 60,
        elapsedSec: elapsed,
        player: { active: true, x: 0, y: 50, z: 0 },
      })
      const res = effects.triggerInteractionById(id)
      expect(res, `Expected hotspot ${id} to trigger`).not.toBeNull()
    }

    expect(onToggleMillSluice).toHaveBeenCalledTimes(1)
    expect(onStokeForgeBellows).toHaveBeenCalledTimes(1)
    expect(onToggleCutaway).toHaveBeenCalledTimes(1)
    expect(onAdjustDamGates).toHaveBeenCalledTimes(1)
    expect(onGreetArtisan).toHaveBeenCalledWith('artisan_flute_child', -555, 248)
    expect(onGreetVillager).toHaveBeenCalledWith('villager_lan', -515, 295)
    expect(onInteractFauna).toHaveBeenCalledWith('buffalo_0_0', 'buffalo', -580, 268)
    expect(onInteractFauna).toHaveBeenCalledWith('dog_0_0', 'dog', -585, 270)
    expect(spatialEffects).toHaveLength(idsToTrigger.length)
    expect(poses).toContain('drumming_ritual')
    expect(poses).toContain('distilling_wine')
    expect(poses).toContain('weaving_loom')
    expect(poses).toContain('roasting_tea')
    expect(poses).toContain('fishing_trap')

    const diag = effects.getDiagnostics()
    expect(diag.activeVfxMoteCount).toBeGreaterThan(0)
    expect(diag.activeRingWaveCount).toBeGreaterThan(0)
    expect(diag.activeRippleCount).toBeGreaterThan(0)
    expect(diag.activeLeapingFishCount).toBeGreaterThan(0)
    expect(diag.totalInteractionsTriggered).toBe(idsToTrigger.length)

    effects.dispose()
  })

  it('spawns footstep dust puffs on running/jump-land and expanding aqua-jade water ripples near shorelines or in rain', () => {
    const effects = createNaHangInteractiveWorldEffects({
      world: {
        RESERVOIR_WATER_Y: 92,
        TAILRACE_WATER_Y: 42,
        isTailraceWater: (x) => x < -5.0,
      },
    })

    // Dry landing -> dust puffs
    effects.handleFootstepOrLand({ kind: 'jump_land', x: 10, y: 45, z: 10 })
    expect(effects.getDiagnostics().activeDustCount).toBeGreaterThanOrEqual(4)
    expect(effects.getDiagnostics().activeRippleCount).toBe(0)

    // Shoreline step (x = -3.5 is 1.5m from tailrace water x < -5.0, y = 42.3) -> aqua-jade water ripple!
    effects.handleFootstepOrLand({ kind: 'run_step', x: -3.5, y: 42.3, z: 0 })
    expect(effects.getDiagnostics().activeRippleCount).toBeGreaterThanOrEqual(2)

    // Step particles forward until all expire cleanly
    for (let i = 0; i < 90; i++) {
      effects.update({
        dt: 1 / 30,
        elapsedSec: 2.0 + i / 30,
        player: { active: false, x: 0, y: 45, z: 0 },
      })
    }
    expect(effects.getDiagnostics().activeDustCount).toBe(0)
    expect(effects.getDiagnostics().activeRippleCount).toBe(0)

    effects.dispose()
  })

  it('handles notifyObstacleBump across textile, jar, bee-swarm & sampan props and syncs uInteractorPos', () => {
    const shared = createGhibliShaderUniforms(42)
    const structures: InteractiveStructureInput[] = [
      makeStructure('tho_cam_brocade_workshop', 0, 50, 0),
      makeStructure('men_la_jars_cafe', 15, 50, 0),
      makeStructure('forest_bees_tea_terrace', 30, 50, 0),
      { ...makeStructure('moored_cove_sampan', 45, 42, 0), category: 'moored_vessel' },
    ]
    const contactedKinds: ContactBrushPropKind[] = []

    const villagerRoot = new THREE.Group()
    villagerRoot.position.set(-12, 48, 8)

    const effects = createNaHangInteractiveWorldEffects({
      sharedUniforms: shared,
      placedStructures: structures,
      getVillagers: () => [{ id: 'v1', name: 'Bà Mẩy', root: villagerRoot }],
      onContactFoley: (kind) => contactedKinds.push(kind),
    })

    // Inactive player -> uInteractorPos falls back to nearest walking villager
    effects.update({
      dt: 1 / 60,
      elapsedSec: 1.0,
      player: { active: false, x: 0, y: 0, z: 0 },
    })
    expect(shared.uInteractorPos.value.x).toBeCloseTo(-12, 4)
    expect(shared.uInteractorPos.value.z).toBeCloseTo(8, 4)
    expect(shared.uInteractorPos.value.w).toBeGreaterThan(1.2)

    // Active running player -> uInteractorPos tracks player with sprint bend radius
    effects.update({
      dt: 1 / 60,
      elapsedSec: 1.5,
      rainIntensity: 0.75,
      player: { active: true, x: 5, y: 50, z: 5, isRunning: true, speedMps: 5.2 },
    })
    expect(shared.uInteractorPos.value.x).toBeCloseTo(5, 4)
    expect(shared.uInteractorPos.value.w).toBeGreaterThan(DEFAULT_FOLIAGE_INTERACTOR_RADIUS_M)

    // Rain footsteps spawn water ripples even away from riverbanks
    effects.handleFootstepOrLand({ kind: 'step', x: 5, y: 50, z: 5 })
    expect(effects.getDiagnostics().activeRippleCount).toBeGreaterThanOrEqual(1)

    // Obstacle bumps excite each prop category cleanly
    expect(effects.notifyObstacleBump('tho_cam_brocade_workshop_loom', 'craft_station', 1, 50, 1)).toBe(true)
    expect(effects.notifyObstacleBump('men_la_jars_cafe', 'craft_station', 15, 50, 0.5)).toBe(true)
    expect(effects.notifyObstacleBump('forest_bees_tea_terrace', 'craft_station', 30, 50, 0.5)).toBe(true)
    expect(effects.notifyObstacleBump('moored_cove_sampan', 'vessel', 45, 42, 0.5)).toBe(true)

    expect(contactedKinds).toEqual([
      'hanging_textile',
      'earthenware_jar',
      'bee_swarm',
      'moored_sampan',
    ])

    // Camera NDC pick finds hotspot cleanly
    const cam = new THREE.PerspectiveCamera(50, 1.6, 0.1, 500)
    cam.position.set(0, 52.5, 6.5)
    cam.lookAt(-0.65, 51.2, 1.45)
    cam.updateMatrixWorld(true)
    cam.updateProjectionMatrix()
    const picked = effects.pickHotspotAtNDC(0, 0, cam, 0.25)
    expect(picked?.id).toBe('tho_cam_brocade_workshop')

    effects.dispose()
  })
})
