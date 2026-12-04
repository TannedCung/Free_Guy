import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  computeGhibliMeadowBaseColor,
  createGhibliShaderUniforms,
  GHIBLI_WIND_GLSL,
  sampleGhibliWindSheen,
  sampleTravelingWindGust,
  type NaHangTerrainAccess,
} from './GhibliMaterials'
import {
  createNaHangForestsAndMeadows,
  evaluateFoliagePartingDisplacement,
  evaluateRibbonGrassWindDisplacement,
} from './ForestsAndMeadows'

function createValleyTestTerrain(): {
  terrain: NaHangTerrainAccess
  courtyards: ReadonlyArray<{
    center: readonly [number, number]
    radiiM: readonly [number, number]
    rotationRad?: number
    style?: 'sandstone_cobble' | 'compacted_earth'
  }>
} {
  const courtyards = [
    {
      center: [-598, 254] as const,
      radiiM: [12, 10] as const,
      rotationRad: 0.25,
      style: 'sandstone_cobble' as const,
    },
    {
      center: [-395, 285] as const,
      radiiM: [14, 11] as const,
      rotationRad: -0.4,
      style: 'compacted_earth' as const,
    },
  ]

  const getTerrainHeight = (x: number, z: number): number => {
    // River channel around x in [-110, -40], rising smoothly onto lush hillsides & terraces
    const riverDist = Math.abs(x + 75)
    if (riverDist < 32) {
      return 39.5
    }
    const bankRise = Math.min(28, (riverDist - 32) * 0.16)
    const gentleRoll = Math.sin(x * 0.008) * 4.2 + Math.cos(z * 0.009) * 3.6
    return 43.2 + bankRise + gentleRoll
  }

  const terrain: NaHangTerrainAccess = {
    worldWidthM: 1440,
    worldDepthM: 1120,
    reservoirWaterY: 92,
    spillwayWeirY: 89.5,
    tailraceWaterY: 42,
    getTerrainHeight,
    getTerrainNormal: (x, z, out) => {
      const eps = 1.0
      const hx = getTerrainHeight(x + eps, z) - getTerrainHeight(x - eps, z)
      const hz = getTerrainHeight(x, z + eps) - getTerrainHeight(x, z - eps)
      return (out ?? new THREE.Vector3()).set(-hx, 2 * eps, -hz).normalize()
    },
    getBiomeSample: (x, z) => {
      const patch = 0.5 + 0.5 * Math.sin(x * 0.013 + z * 0.011)
      const forest = Math.max(0.15, Math.min(0.88, 0.36 + patch * 0.48))
      const meadow = Math.max(0.2, Math.min(0.95, 0.92 - patch * 0.45))
      return {
        forest,
        meadow,
        rock: 0.06,
        built: 0.0,
        water: Math.abs(x + 75) < 32 ? 1.0 : 0.0,
        ndvi: 0.68,
      }
    },
    isReservoirWater: (x, z) => x > 420 && z < -260,
    isTailraceWater: (x) => Math.abs(x + 75) < 32,
    // Winding village & valley road along z = 120 + 40 * sin(x * 0.005)
    getRoadDistance: (x, z) => Math.abs(z - (120 + 40 * Math.sin(x * 0.005))),
    isStructureFootprint: (x, z) => Math.hypot(x - 120, z + 40) < 18,
  }

  return { terrain, courtyards }
}

describe('MeadowWindAndFoliage — Studio Ghibli Breeze Waves, Lush Meadows & Komorebi Canopy Anchors', () => {
  it('propagates traveling wind gusts and Kazuo Oga wind-crest sheen coherently across space and time', () => {
    expect(GHIBLI_WIND_GLSL).toContain('float sampleTravelingWindGust(')
    expect(GHIBLI_WIND_GLSL).not.toContain('Math.')
    expect(GHIBLI_WIND_GLSL).toContain('float sampleGhibliWindSheen(')

    const windDirX = 0.82
    const windDirZ = 0.57
    const dirLen = Math.hypot(windDirX, windDirZ)
    const ux = windDirX / dirLen
    const uz = windDirZ / dirLen
    const windStrength = 0.68

    // Find peak gust crest along a 170m transect at t = 1.0s vs t = 2.2s
    let bestAlongT0 = 0
    let maxSheenT0 = -1
    let minSheenT0 = 2
    for (let s = 0; s <= 165; s += 0.5) {
      const x = ux * s
      const z = uz * s
      const gust = sampleTravelingWindGust(x, z, 1.0, ux, uz, windStrength)
      const sheen = sampleGhibliWindSheen(x, z, 1.0, ux, uz, windStrength)
      expect(gust).toBeGreaterThan(0.05)
      expect(sheen).toBeGreaterThanOrEqual(0.0)
      expect(sheen).toBeLessThanOrEqual(1.0)
      if (sheen > maxSheenT0) {
        maxSheenT0 = sheen
        bestAlongT0 = s
      }
      if (sheen < minSheenT0) {
        minSheenT0 = sheen
      }
    }

    // Distinct rolling crests and calm lulls coexist across a hillside
    expect(maxSheenT0).toBeGreaterThan(0.75)
    expect(minSheenT0).toBeLessThan(0.15)

    // Advance time forward by +0.6s -> wave peak translates forward (+s) along wind direction
    let bestAlongT1 = bestAlongT0
    let bestGustNearTranslatedCrest = -1
    for (let ds = 2.0; ds <= 38.0; ds += 0.25) {
      const s = bestAlongT0 + ds
      const g = sampleTravelingWindGust(ux * s, uz * s, 1.6, ux, uz, windStrength)
      if (g > bestGustNearTranslatedCrest) {
        bestGustNearTranslatedCrest = g
        bestAlongT1 = s
      }
    }
    expect(bestAlongT1).toBeGreaterThan(bestAlongT0 + 5.0)

    // Verify strong temporal variation between capture timestamps t = 1.0s and t = 2.35s
    let meanAbsGustDiff = 0
    let meanAbsSheenDiff = 0
    const sampleCount = 60
    for (let i = 0; i < sampleCount; i++) {
      const sx = -600 + i * 3.5
      const sz = 240 + (i % 7) * 4.0
      const g1 = sampleTravelingWindGust(sx, sz, 1.0, ux, uz, windStrength)
      const g2 = sampleTravelingWindGust(sx, sz, 2.35, ux, uz, windStrength)
      const sh1 = sampleGhibliWindSheen(sx, sz, 1.0, ux, uz, windStrength)
      const sh2 = sampleGhibliWindSheen(sx, sz, 2.35, ux, uz, windStrength)
      meanAbsGustDiff += Math.abs(g2 - g1)
      meanAbsSheenDiff += Math.abs(sh2 - sh1)
    }
    expect(meanAbsGustDiff / sampleCount).toBeGreaterThan(0.18)
    expect(meanAbsSheenDiff / sampleCount).toBeGreaterThan(0.22)
  })

  it('locks grass & wildflower roots at 0.00m (bladeHeight01 = 0) while bending upper tips quadratically with -dy arc foreshortening', () => {
    const dispRoot = new THREE.Vector3()
    const dispMid = new THREE.Vector3()
    const dispTip = new THREE.Vector3()

    const wx = 0.82
    const wz = 0.57
    const wLen = Math.hypot(wx, wz)
    const dirX = wx / wLen
    const dirZ = wz / wLen

    // Root (bladeHeight01 = 0) -> strictly 0.000m displacement
    const rootGust = evaluateRibbonGrassWindDisplacement(
      -590,
      252,
      0.0,
      1.35,
      dirX,
      dirZ,
      0.68,
      0.37,
      dispRoot
    )
    expect(rootGust).toBe(0)
    expect(dispRoot.x).toBe(0)
    expect(dispRoot.y).toBe(0)
    expect(dispRoot.z).toBe(0)

    // Mid-blade (0.5) vs Tip (1.0) -> quadratic arc along wind + slight downward foreshortening (-dy)
    evaluateRibbonGrassWindDisplacement(-590, 252, 0.5, 1.35, dirX, dirZ, 0.68, 0.37, dispMid)
    const tipGust = evaluateRibbonGrassWindDisplacement(
      -590,
      252,
      1.0,
      1.35,
      dirX,
      dirZ,
      0.68,
      0.37,
      dispTip
    )
    expect(tipGust).toBeGreaterThan(0.08)

    const midAlong = dispMid.x * dirX + dispMid.z * dirZ
    const tipAlong = dispTip.x * dirX + dispTip.z * dirZ
    // Steady prevailing downwind lean (~28cm) + gust bow ensures strong unified downwind lean
    expect(tipAlong).toBeGreaterThan(0.28)
    // Quadratic bend: tip horizontal projection is ~4x mid-blade horizontal projection
    expect(tipAlong / Math.max(1e-5, midAlong)).toBeCloseTo(4.0, 1)
    expect(dispTip.y).toBeLessThan(0)
    expect(dispTip.y).toBeLessThan(dispMid.y)

    // Character foliage parting stays 100% intact alongside wind
    const partDisp = new THREE.Vector3()
    const interactor = new THREE.Vector4(-590, 62, 252, 1.65)
    expect(evaluateFoliagePartingDisplacement(-589.4, 62, 252, 0.0, interactor, partDisp)).toBe(0)
    expect(partDisp.length()).toBe(0)
    expect(
      evaluateFoliagePartingDisplacement(-589.4, 62, 252, 1.0, interactor, partDisp)
    ).toBeGreaterThan(0.45)
    expect(partDisp.x).toBeGreaterThan(0.25)
  })

  it('populates 52000 15-blade Wind Rises grass tufts, sweeping FBM wildflower drifts, ground-normal transfer, 120-160 canopySunbeamAnchors, and quality scaling', () => {
    const { terrain, courtyards } = createValleyTestTerrain()
    const shared = createGhibliShaderUniforms(terrain.tailraceWaterY)
    const sys = createNaHangForestsAndMeadows({
      terrain,
      sharedUniforms: shared,
      courtyards,
    })

    // 1. Lush 52,000 grass budget + FBM wildflower drifts + ferns with matte gouache finishes (roughness >= 0.78, metalness <= 0.04)
    const fullGrassCount = sys.grassMeadowMesh.count
    const fullWildflowerCount = sys.meadowWildflowerMesh.count
    const fullFernCount = sys.meadowFernMesh.count
    expect(fullGrassCount).toBeGreaterThan(42000)
    expect(fullGrassCount).toBeLessThanOrEqual(52000)
    expect(fullWildflowerCount).toBeGreaterThan(2400)
    expect(fullFernCount).toBeGreaterThan(200)

    for (const mesh of [sys.grassMeadowMesh, sys.meadowWildflowerMesh, sys.meadowFernMesh]) {
      const mat = mesh.material as THREE.MeshStandardMaterial
      expect(mat.roughness).toBeGreaterThanOrEqual(0.78)
      expect(mat.metalness).toBeLessThanOrEqual(0.04)
      expect(mat.fog).toBe(false)
    }

    // Verify 15 slender pointed blades per tuft (30 root vertices at y == 0.00m, 15 single-vertex pointed tips at t == 1.0)
    const grassPos = sys.grassMeadowMesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const grassMeta = sys.grassMeadowMesh.geometry.getAttribute(
      'aBladeMeta'
    ) as THREE.BufferAttribute
    let rootVertChecked = 0
    let tipVertChecked = 0
    for (let i = 0; i < grassPos.count; i++) {
      if (grassMeta.getX(i) === 0) {
        expect(grassPos.getY(i)).toBeCloseTo(0.0, 6)
        rootVertChecked++
      } else if (grassMeta.getX(i) === 1.0) {
        tipVertChecked++
      }
    }
    expect(rootVertChecked).toBe(30) // 15 slender blades * 2 root vertices
    expect(tipVertChecked).toBe(15) // 15 single-vertex pointed brush-stroke tips

    // Verify grass instance root colors match computeGhibliMeadowBaseColor & stay 100% off roads, water, and courtyards
    const mat4 = new THREE.Matrix4()
    const pos = new THREE.Vector3()
    const scaleVec = new THREE.Vector3()
    const quat = new THREE.Quaternion()
    const instCol = new THREE.Color()
    const expectedGroundCol = new THREE.Color()
    const sampleStep = Math.max(1, Math.floor(fullGrassCount / 400))
    for (let i = 0; i < fullGrassCount; i += sampleStep) {
      sys.grassMeadowMesh.getMatrixAt(i, mat4)
      pos.setFromMatrixPosition(mat4)
      expect(terrain.getRoadDistance!(pos.x, pos.z)).toBeGreaterThanOrEqual(4.45)
      expect(terrain.isReservoirWater(pos.x, pos.z)).toBe(false)
      expect(terrain.isTailraceWater(pos.x, pos.z)).toBe(false)
      expect(terrain.isStructureFootprint!(pos.x, pos.z)).toBe(false)
      for (const cy of courtyards) {
        const dx = pos.x - cy.center[0]
        const dz = pos.z - cy.center[1]
        const rot = cy.rotationRad ?? 0
        const lx = dx * Math.cos(rot) + dz * Math.sin(rot)
        const lz = -dx * Math.sin(rot) + dz * Math.cos(rot)
        expect((lx * lx) / (cy.radiiM[0] * cy.radiiM[0]) + (lz * lz) / (cy.radiiM[1] * cy.radiiM[1])).toBeGreaterThan(1.0)
      }

      sys.grassMeadowMesh.getColorAt(i, instCol)
      computeGhibliMeadowBaseColor(terrain, pos.x, pos.z, expectedGroundCol)
      expect(instCol.r).toBeCloseTo(expectedGroundCol.r, 4)
      expect(instCol.g).toBeCloseTo(expectedGroundCol.g, 4)
      expect(instCol.b).toBeCloseTo(expectedGroundCol.b, 4)
    }

    // Verify sweeping *The Wind Rises* FBM wildflower drifts:
    // creamy-white (#f8faf0 with 1.15x height scale), salmon-rose/coral-peach (#f29b8e..#eb867a), and buttercup (#f5cc54)
    const crestWhiteRef = new THREE.Color('#f8faf0')
    const salmonRoseRef = new THREE.Color('#f29b8e')
    const coralPeachRef = new THREE.Color('#eb867a')
    const buttercupRef = new THREE.Color('#f5cc54')
    let sawCrestWhite = false
    let sawSalmonCoral = false
    let sawButtercup = false
    let whiteHeightRatioSum = 0
    let whiteCount = 0

    for (let i = 0; i < Math.min(fullWildflowerCount, 800); i++) {
      sys.meadowWildflowerMesh.getColorAt(i, instCol)
      sys.meadowWildflowerMesh.getMatrixAt(i, mat4)
      mat4.decompose(pos, quat, scaleVec)

      if (
        Math.abs(instCol.r - crestWhiteRef.r) < 1e-3 &&
        Math.abs(instCol.g - crestWhiteRef.g) < 1e-3 &&
        Math.abs(instCol.b - crestWhiteRef.b) < 1e-3
      ) {
        sawCrestWhite = true
        whiteHeightRatioSum += scaleVec.y / (scaleVec.x / 1.18)
        whiteCount++
      } else if (
        Math.abs(instCol.r - buttercupRef.r) < 1e-3 &&
        Math.abs(instCol.b - buttercupRef.b) < 1e-3
      ) {
        sawButtercup = true
      } else if (
        instCol.r >= Math.min(salmonRoseRef.r, coralPeachRef.r) - 1e-3 &&
        instCol.r <= Math.max(salmonRoseRef.r, coralPeachRef.r) + 1e-3 &&
        instCol.g >= Math.min(salmonRoseRef.g, coralPeachRef.g) - 1e-3 &&
        instCol.g <= Math.max(salmonRoseRef.g, coralPeachRef.g) + 1e-3
      ) {
        sawSalmonCoral = true
      }
    }
    expect(sawCrestWhite).toBe(true)
    expect(sawSalmonCoral).toBe(true)
    expect(sawButtercup).toBe(true)
    expect(whiteHeightRatioSum / Math.max(1, whiteCount)).toBeCloseTo(1.15, 2)

    // 2. Verify quality tier scaling: 'high' -> 100%, 'balanced' -> 65%, 'fast' -> 32%
    sys.applyQualityTier?.('balanced')
    expect(sys.grassMeadowMesh.count).toBe(Math.round(fullGrassCount * 0.65))
    expect(sys.meadowWildflowerMesh.count).toBe(Math.round(fullWildflowerCount * 0.65))
    expect(sys.grassMeadowMesh.visible).toBe(true)

    sys.applyQualityTier?.('fast')
    expect(sys.grassMeadowMesh.count).toBe(Math.round(fullGrassCount * 0.32))
    expect(sys.meadowWildflowerMesh.count).toBe(Math.round(fullWildflowerCount * 0.32))
    expect(sys.grassMeadowMesh.visible).toBe(true)

    sys.applyQualityTier?.('high')
    expect(sys.grassMeadowMesh.count).toBe(fullGrassCount)
    expect(sys.meadowWildflowerMesh.count).toBe(fullWildflowerCount)

    // 3. Verify canopySunbeamAnchors (~120-160 deterministic anchors across broadleaf, hoa_ban, bamboo)
    const anchors = sys.canopySunbeamAnchors
    expect(anchors.length).toBeGreaterThanOrEqual(120)
    expect(anchors.length).toBeLessThanOrEqual(160)

    const seenKinds = new Set<string>()
    for (const a of anchors) {
      expect(Number.isFinite(a.x)).toBe(true)
      expect(Number.isFinite(a.y)).toBe(true)
      expect(Number.isFinite(a.z)).toBe(true)
      expect(Math.abs(a.x)).toBeLessThanOrEqual(terrain.worldWidthM * 0.5)
      expect(Math.abs(a.z)).toBeLessThanOrEqual(terrain.worldDepthM * 0.5)
      const groundY = terrain.getTerrainHeight(a.x, a.z)
      expect(a.y).toBeGreaterThan(groundY + 3.5)
      expect(a.y).toBeLessThan(groundY + 18.0)
      expect(a.crownRadiusM).toBeGreaterThan(3.5)
      expect(a.crownRadiusM).toBeLessThan(13.0)
      seenKinds.add(a.kind)
    }
    expect(seenKinds.has('broadleaf')).toBe(true)
    expect(seenKinds.has('hoa_ban')).toBe(true)
    expect(seenKinds.has('bamboo')).toBe(true)

    // 4. Verify GLSL shader hooks: ground-normal transfer, matte gouache BRDF, wind-crest sheen, and 0 Math.* calls
    const grassMat = sys.grassMeadowMesh.material as THREE.MeshStandardMaterial
    const grassShader: THREE.WebGLProgramParametersWithUniforms = {
      uniforms: {},
      vertexShader:
        '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
      fragmentShader:
        '#include <common>\n#include <lights_physical_pars_fragment>\nvoid main() {\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>\n}',
    } as THREE.WebGLProgramParametersWithUniforms
    grassMat.onBeforeCompile(grassShader, {} as THREE.WebGLRenderer)
    expect(grassShader.vertexShader).not.toContain('Math.')
    expect(grassShader.fragmentShader).not.toContain('Math.')
    expect(grassShader.vertexShader).toContain('sampleGhibliWindSheen(')
    expect(grassShader.vertexShader).toContain('normalize(mix(terrainNormal, vec3(0.0, 1.0, 0.0), 0.30))')
    expect(grassShader.fragmentShader).toContain('RE_Direct_GhibliGrassMatte')
    expect(grassShader.fragmentShader).toContain('normal = normalize(mat3(viewMatrix) * normalize(vGhibliWorldNormal));')
    expect(grassShader.fragmentShader).toContain('gustCrest * bladeHeightFactor * 0.34 * uDayFactor')

    const canopyMat = sys.broadleafCanopyA.material as THREE.MeshStandardMaterial
    const canopyShader: THREE.WebGLProgramParametersWithUniforms = {
      uniforms: {},
      vertexShader:
        '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',
      fragmentShader:
        '#include <common>\nvoid main() {\n#include <color_fragment>\n#include <opaque_fragment>\n}',
    } as THREE.WebGLProgramParametersWithUniforms
    canopyMat.onBeforeCompile(canopyShader, {} as THREE.WebGLRenderer)
    expect(canopyShader.vertexShader).not.toContain('Math.')
    expect(canopyShader.fragmentShader).not.toContain('Math.')
    expect(canopyShader.vertexShader).toContain('sampleGhibliWindSheen(')
    expect(canopyShader.fragmentShader).toContain('sssShimmerBoost')

    sys.dispose()
  })
})
