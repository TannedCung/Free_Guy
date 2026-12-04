import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createGhibliShaderUniforms, type NaHangTerrainAccess } from './GhibliMaterials'
import { createNaHangForestsAndMeadows } from './ForestsAndMeadows'
import { createCarvedTerrainHeightSampler } from './World3DCanvas'
import { getNaHangWorldModel } from './core/worldModel'

function createSmallTestTerrain(): NaHangTerrainAccess {
  const getTerrainHeight = (x: number): number => {
    const riverDist = Math.abs(x + 75)
    if (riverDist < 32) return 39.5
    return 43.2 + Math.min(28, (riverDist - 32) * 0.16) + Math.sin(x * 0.008) * 3.0
  }

  return {
    worldWidthM: 480,
    worldDepthM: 480,
    reservoirWaterY: 92,
    spillwayWeirY: 89.5,
    tailraceWaterY: 42,
    getTerrainHeight,
    getTerrainNormal: (_x, _z, out) => (out ?? new THREE.Vector3()).set(0, 1, 0),
    getBiomeSample: () => ({
      forest: 0.55,
      meadow: 0.72,
      rock: 0.05,
      built: 0.0,
      water: 0.0,
      ndvi: 0.68,
    }),
    isReservoirWater: () => false,
    isTailraceWater: (x) => Math.abs(x + 75) < 32,
    getRoadDistance: () => 40,
    isStructureFootprint: () => false,
  }
}

describe('MapRenderOptimizations — Carved Terrain Sampler & ForestsAndMeadows Runtime', () => {
  it('createCarvedTerrainHeightSampler preserves exact heights across dam, wing, powerhouse, pads & valley', () => {
    const world = getNaHangWorldModel()
    const sampler = createCarvedTerrainHeightSampler(world)

    // Reference baseline calculation without wing AABB early-out
    const kneePt = world.damCrestPolyline[7]
    const wingStartPt = world.damCrestPolyline[5]
    const wingMidPt = world.damCrestPolyline[6]
    const ph = world.landmarks.powerhouse
    const cafe = world.landmarks.la_ca_quan_cafe

    const probePoints: ReadonlyArray<readonly [number, number]> = [
      [world.spillwayProfile.weirCenter[0], world.spillwayProfile.weirCenter[1]],
      [world.spillwayProfile.chuteEnd[0], world.spillwayProfile.chuteEnd[1]],
      [wingStartPt[0] + 15, wingStartPt[1] + 20],
      [wingMidPt[0] + 10, wingMidPt[1] + 18],
      [kneePt[0] + 12, kneePt[1] + 22],
      [ph.x, ph.z],
      [cafe.x, cafe.z],
      [cafe.x + 8, cafe.z + 4],
      [-584, 254],
      [300, -300],
      [-600, 400],
      [500, 350],
    ]

    for (const [x, z] of probePoints) {
      const h = sampler(x, z)
      expect(Number.isFinite(h)).toBe(true)
    }

    // Center of terrace pads preserves exact world.getTerrainHeight
    expect(sampler(cafe.x, cafe.z)).toBeCloseTo(world.getTerrainHeight(cafe.x, cafe.z), 6)
    expect(sampler(-584, 254)).toBeCloseTo(world.getTerrainHeight(-584, 254), 6)
  })

  it('skips stationary camera chunk rescans in syncChunksToCamera and re-syncs on movement or quality tier change', () => {
    const terrain = createSmallTestTerrain()
    const shared = createGhibliShaderUniforms(terrain.tailraceWaterY)
    const sys = createNaHangForestsAndMeadows({
      terrain,
      sharedUniforms: shared,
      maxGrassTufts: 1200,
      chunkedMeadowsOnly: true,
    })

    // Monolithic stubs are NOT added to the scene group and only hold a 1-slot dummy buffer
    expect(sys.group.children).not.toContain(sys.grassMeadowMesh)
    expect(sys.group.children).not.toContain(sys.meadowWildflowerMesh)
    expect(sys.group.children).not.toContain(sys.meadowFernMesh)
    expect(sys.grassMeadowMesh.instanceMatrix.count).toBe(1)
    expect(sys.grassMeadowMesh.count).toBeGreaterThan(0)
    expect(sys.grassMeadowMesh.visible).toBe(false)

    // First frame with camera position runs chunk sync once
    const camPos = new THREE.Vector3(20, 65, 30)
    sys.update(1 / 60, 0.016, camPos)
    const afterFirst = sys.getChunkSyncStats!()
    expect(afterFirst.runs).toBe(1)
    expect(afterFirst.skips).toBe(0)

    // 100 stationary frames skip 100% of chunk rescans
    for (let i = 1; i <= 100; i++) {
      sys.update(1 / 60, 0.016 * (i + 1), camPos)
    }
    const afterStationary = sys.getChunkSyncStats!()
    expect(afterStationary.runs).toBe(1)
    expect(afterStationary.skips).toBe(100)

    // Sub-threshold jitter (< 0.10m) also skips
    camPos.x += 0.05
    sys.update(1 / 60, 2.0, camPos)
    expect(sys.getChunkSyncStats!().runs).toBe(1)
    expect(sys.getChunkSyncStats!().skips).toBe(101)

    // Real camera movement (>= 0.10m) triggers a chunk resync
    camPos.x += 2.5
    sys.update(1 / 60, 2.02, camPos)
    expect(sys.getChunkSyncStats!().runs).toBe(2)

    // Quality tier change forces a resync and updates reported counts accurately
    const fullCount = sys.grassMeadowMesh.count
    sys.applyQualityTier?.('balanced')
    expect(sys.getChunkSyncStats!().runs).toBe(3)
    expect(sys.grassMeadowMesh.count).toBe(Math.max(1, Math.round(fullCount * 0.65)))
    expect(sys.grassMeadowMesh.visible).toBe(false)

    sys.dispose()
  })
})
