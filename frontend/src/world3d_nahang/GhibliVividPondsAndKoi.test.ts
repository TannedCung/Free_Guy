import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { getNaHangWorldModel } from './core/worldModel'
import { createGhibliShaderUniforms, type NaHangTerrainAccess } from './GhibliMaterials'
import {
  computeFishShadowProjection,
  createGhibliVividPondsAndKoi,
  GHIBLI_VIVID_PONDS_MANIFEST,
  samplePondBedFloorY,
  type VividFishSampleState,
} from './GhibliVividPondsAndKoi'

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

describe('GhibliVividPondsAndKoi — Studio Ghibli Ref 8 & Ref 9 Vivid Koi Ponds & Stream Pools', () => {
  const terrain = createWorldTerrainAccess()

  it('(a) loads all 5 canonical vivid pond & weir-stream zones from ghibli_vivid_ponds.json with valid Na Hang anchors & GLSL hygiene', () => {
    expect(GHIBLI_VIVID_PONDS_MANIFEST.coordinateSystem).toBe('three_right_handed_y_up')
    expect(GHIBLI_VIVID_PONDS_MANIFEST.ponds).toHaveLength(5)

    const ids = GHIBLI_VIVID_PONDS_MANIFEST.ponds.map((p) => p.id)
    expect(ids).toEqual([
      'la_ca_quan_koi_pond',
      'tay_watermill_stream_weir_pool',
      'na_tong_stilt_spring_pond',
      'cay_neu_meadow_creek_pool',
      'hao_nam_crystal_cove_shoal',
    ])
    const coveShoal = GHIBLI_VIVID_PONDS_MANIFEST.ponds.find(
      (p) => p.id === 'hao_nam_crystal_cove_shoal'
    )
    expect(coveShoal?.unitySkipInMeshPass).toBe(true)

    // Palette fidelity against Ref 8 & Ref 9
    expect(GHIBLI_VIVID_PONDS_MANIFEST.palette.vividTurquoiseBedHex).toBe('#59cbc4')
    expect(GHIBLI_VIVID_PONDS_MANIFEST.palette.clearAquaSandBedHex).toBe('#bee9ee')
    expect(GHIBLI_VIVID_PONDS_MANIFEST.palette.driftwoodLogHex).toBe('#9b8c82')
    expect(GHIBLI_VIVID_PONDS_MANIFEST.palette.eelgrassRibbonHex).toBe('#56a872')
    expect(GHIBLI_VIVID_PONDS_MANIFEST.palette.bankFernChartreuseHex).toBe('#9cd654')
    expect(GHIBLI_VIVID_PONDS_MANIFEST.palette.koiOrangeVermilionHex).toBe('#ea5b14')
    expect(GHIBLI_VIVID_PONDS_MANIFEST.palette.koiIvoryWhiteHex).toBe('#fcfbf7')
    expect(GHIBLI_VIVID_PONDS_MANIFEST.palette.fishFloorShadowHex).toBe('#1e4c54')

    let expectedFishTotal = 0
    for (const pond of GHIBLI_VIVID_PONDS_MANIFEST.ponds) {
      expect(pond.clearBedDepthM).toBeGreaterThanOrEqual(0.45)
      expect(pond.clearBedDepthM).toBeLessThanOrEqual(0.85)
      expect(pond.fishCount).toBeGreaterThanOrEqual(5)
      expect(pond.driftwoodLogs.length).toBeGreaterThanOrEqual(1)
      expect(pond.eelgrassTuftCount).toBeGreaterThanOrEqual(10)

      // Every pond sits well clear of road asphalt centerlines
      const roadDist = terrain.getRoadDistance?.(pond.centerXZ[0], pond.centerXZ[1]) ?? 999
      expect(roadDist).toBeGreaterThan(20.0)
      expectedFishTotal += pond.fishCount
    }

    const sharedUniforms = createGhibliShaderUniforms(terrain.tailraceWaterY)
    const sys = createGhibliVividPondsAndKoi({ terrain, sharedUniforms })

    expect(sys.pondCount).toBe(5)
    expect(sys.koiCount).toBe(expectedFishTotal)
    expect(sys.activeKoiCount).toBe(expectedFishTotal)
    expect(sys.koiMesh.count).toBe(expectedFishTotal)
    expect(sys.shadowMesh.count).toBe(expectedFishTotal)

    // Verify zero accidental JS `Math.` leakage & explicit `uPondTime` declarations across custom GLSL ShaderMaterials
    expect((sys.eelgrassMesh.material as THREE.ShaderMaterial).vertexShader).toContain(
      'uniform float uPondTime;'
    )
    expect((sys.causticMesh.material as THREE.ShaderMaterial).vertexShader).toContain(
      'uniform float uPondTime;'
    )
    expect((sys.causticMesh.material as THREE.ShaderMaterial).fragmentShader).toContain(
      'gl_FragColor = vec4(uColCaustic, alpha);'
    )
    sys.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        expect(obj.material.vertexShader).not.toContain('Math.')
        expect(obj.material.fragmentShader).not.toContain('Math.')
      }
    })

    sys.dispose()
  })

  it('(b) animates Koi & crisp offset floor shadows smoothly over time with shadowY < fishY and sun-direction offset', () => {
    const sharedUniforms = createGhibliShaderUniforms(terrain.tailraceWaterY)
    sharedUniforms.uSunDirection.value.set(0.58, 0.68, 0.45).normalize()
    sharedUniforms.uDayFactor.value = 1.0

    const sys = createGhibliVividPondsAndKoi({ terrain, sharedUniforms })
    sys.update(0.016, 0.0)

    const initialSamples: VividFishSampleState[] = []
    for (let i = 0; i < sys.activeKoiCount; i++) {
      const s = sys.sampleFishState(i)!
      expect(s).not.toBeNull()
      expect(s.shadowY).toBeLessThan(s.fishY)
      initialSamples.push({ ...s })
    }

    // Advance time smoothly and verify smooth motion + strict shadowY < fishY across all 32 fish
    sys.update(1 / 60, 1.25)
    let movedFishCount = 0
    const scratch: VividFishSampleState = {
      pondId: '',
      fishIndex: 0,
      fishX: 0,
      fishY: 0,
      fishZ: 0,
      yawRad: 0,
      shadowX: 0,
      shadowY: 0,
      shadowZ: 0,
      swimPhase: 0,
    }

    for (let i = 0; i < sys.activeKoiCount; i++) {
      const cur = sys.sampleFishState(i, scratch)!
      const prev = initialSamples[i]
      const movedDist = Math.hypot(cur.fishX - prev.fishX, cur.fishZ - prev.fishZ)
      if (movedDist > 0.05) {
        movedFishCount++
      }
      // Fish move at plausible natural speeds (never teleporting)
      expect(movedDist).toBeLessThan(2.5)
      // Shadow is strictly projected onto the sunlit pond bed below the swimming Koi
      expect(cur.shadowY).toBeLessThan(cur.fishY - 0.12)
      // Since uSunDirection.x > 0 and .z > 0, projected shadow shifts opposite (-sunDir.xz)
      expect(cur.shadowX).toBeLessThan(cur.fishX)
      expect(cur.shadowZ).toBeLessThan(cur.fishZ)
    }
    expect(movedFishCount).toBe(sys.activeKoiCount)

    // Direct projection helper check at low golden-hour sun
    const pond0 = GHIBLI_VIVID_PONDS_MANIFEST.ponds[0]
    const bedY = samplePondBedFloorY(pond0, pond0.centerXZ[0], pond0.centerXZ[1], 0.73)
    const fishPos = new THREE.Vector3(pond0.centerXZ[0], pond0.waterSurfaceY - 0.18, pond0.centerXZ[1])
    const lowSun = new THREE.Vector3(-0.78, 0.25, 0.58).normalize()
    const shadowOut = new THREE.Vector3()
    computeFishShadowProjection(pond0, fishPos, lowSun, 0.73, shadowOut)
    expect(shadowOut.y).toBeCloseTo(bedY + 0.018, 3)
    expect(shadowOut.y).toBeLessThan(fishPos.y)
    expect(shadowOut.x).toBeGreaterThan(fishPos.x)

    // At moonlit night (uDayFactor = 0.05), sun-cast pond shadows & surface Y-caustics hide cleanly
    sharedUniforms.uDayFactor.value = 0.05
    sys.update(1 / 60, 2.0)
    expect(sys.shadowMesh.visible).toBe(false)
    expect(sys.causticMesh.visible).toBe(false)

    sys.dispose()
  })

  it('(c) executes 600-frame zero-GC update() without reallocating typed buffers or uniform references', () => {
    const sharedUniforms = createGhibliShaderUniforms(terrain.tailraceWaterY)
    const sys = createGhibliVividPondsAndKoi({ terrain, sharedUniforms })

    const koiArrayBefore = sys.koiMesh.instanceMatrix.array
    const shadowArrayBefore = sys.shadowMesh.instanceMatrix.array
    const koiMat = sys.koiMesh.material as THREE.ShaderMaterial
    const shadowMat = sys.shadowMesh.material as THREE.ShaderMaterial
    const camPos = new THREE.Vector3(-532.0, 50.5, 402.0)
    const sampleOut: VividFishSampleState = {
      pondId: '',
      fishIndex: 0,
      fishX: 0,
      fishY: 0,
      fishZ: 0,
      yawRad: 0,
      shadowX: 0,
      shadowY: 0,
      shadowZ: 0,
      swimPhase: 0,
    }

    for (let f = 0; f < 600; f++) {
      const t = f * (1 / 60)
      camPos.x = -532.0 + Math.cos(t) * 2.0
      sys.update(1 / 60, t, camPos)
      const st = sys.sampleFishState(0, sampleOut)
      expect(st).toBe(sampleOut)
      expect(sampleOut.shadowY).toBeLessThan(sampleOut.fishY)
    }

    expect(sys.koiMesh.instanceMatrix.array).toBe(koiArrayBefore)
    expect(sys.shadowMesh.instanceMatrix.array).toBe(shadowArrayBefore)
    expect(koiMat.uniforms.uPondTime.value).toBeCloseTo(599 / 60, 5)
    expect(shadowMat.uniforms.uPondTime.value).toBeCloseTo(599 / 60, 5)

    sys.dispose()
  })

  it('(d) scales active Koi, Y-caustics & eelgrass across high/balanced/fast quality tiers and disposes cleanly', () => {
    const sharedUniforms = createGhibliShaderUniforms(terrain.tailraceWaterY)
    const sys = createGhibliVividPondsAndKoi({ terrain, sharedUniforms })

    sys.applyQualityTier('high')
    const highKoi = sys.activeKoiCount
    const highCaustics = sys.causticMesh.count
    const highEelgrass = sys.eelgrassMesh.count
    expect(highKoi).toBe(sys.koiCount)

    sys.applyQualityTier('balanced')
    const balKoi = sys.activeKoiCount
    const balCaustics = sys.causticMesh.count
    const balEelgrass = sys.eelgrassMesh.count
    expect(balKoi).toBeLessThan(highKoi)
    expect(balKoi).toBeGreaterThanOrEqual(5 * 2)
    expect(sys.koiMesh.count).toBe(balKoi)
    expect(sys.shadowMesh.count).toBe(balKoi)
    expect(balCaustics).toBeLessThan(highCaustics)
    expect(balEelgrass).toBeLessThan(highEelgrass)

    sys.applyQualityTier('fast')
    const fastKoi = sys.activeKoiCount
    const fastCaustics = sys.causticMesh.count
    const fastEelgrass = sys.eelgrassMesh.count
    expect(fastKoi).toBeLessThan(balKoi)
    expect(fastKoi).toBeGreaterThanOrEqual(5 * 2)
    expect(sys.koiMesh.count).toBe(fastKoi)
    expect(sys.shadowMesh.count).toBe(fastKoi)
    expect(fastCaustics).toBeLessThan(balCaustics)
    expect(fastEelgrass).toBeLessThan(balEelgrass)

    // Restore high tier and verify every pond is represented
    sys.applyQualityTier('high')
    expect(sys.activeKoiCount).toBe(highKoi)
    const seenPonds = new Set<string>()
    for (let i = 0; i < sys.activeKoiCount; i++) {
      const st = sys.sampleFishState(i)
      if (st) seenPonds.add(st.pondId)
    }
    expect(seenPonds.size).toBe(5)

    expect(sys.group.children.length).toBeGreaterThan(0)
    sys.dispose()
    expect(sys.group.children.length).toBe(0)
  })
})
