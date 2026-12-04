import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import blueprintRaw from '@regions/na_hang/nahang_blueprint.json' with { type: 'json' }
import { createNaHangWorldModel } from './core/worldModel'
import type { BlueprintJsonData } from './core/worldTypes'
import {
  createDamAndSpillwayGroup,
  getSpillwayHydraulicsSpec,
} from './objects/DamAndSpillway'

describe('DamForebayOpenData — Open-Dataset DEM, Plunge Pool & Dividing Mole Grading', () => {
  const blueprint = blueprintRaw as unknown as BlueprintJsonData
  const world = createNaHangWorldModel(blueprint)
  const sp = world.spillwayProfile

  const worldFromSpillwayCoords = (sChute: number, seLat: number): [number, number] => {
    const latAxis = -seLat
    const x = sp.weirCenter[0] + sp.flowDir[0] * sChute + sp.weirAxisDir[0] * latAxis
    const z = sp.weirCenter[1] + sp.flowDir[1] * sChute + sp.weirAxisDir[1] * latAxis
    return [x, z]
  }

  it('keeps the entire spillway discharge ray open 42.0m plunge-pool water (bathymetry <= 39.5m, 0 blocking cliff)', () => {
    for (let sChute = sp.chuteLengthM + 8.0; sChute <= sp.chuteLengthM + 140.0; sChute += 4.0) {
      for (let seLat = -24.0; seLat <= 24.0; seLat += 4.0) {
        const [x, z] = worldFromSpillwayCoords(sChute, seLat)
        const h = world.getTerrainHeight(x, z)
        const inWater = world.isTailraceWater(x, z)

        expect(
          inWater,
          `Expected plunge-pool water at sChute=${sChute.toFixed(1)}m, seLat=${seLat.toFixed(1)}m xz=(${x.toFixed(1)}, ${z.toFixed(1)}), got dry h=${h.toFixed(2)}m`,
        ).toBe(true)
        expect(
          h,
          `Expected submerged plunge bathymetry <= 39.5m at sChute=${sChute.toFixed(1)}m, seLat=${seLat.toFixed(1)}m, got ${h.toFixed(2)}m`,
        ).toBeLessThanOrEqual(39.5)
      }
    }

    // Also verify the ski-jump entry zone right off the 95m flip-bucket lip (`sChute = 104m .. chuteLengthM + 8m`)
    // has zero dry dirt shelf under the airborne water jet
    for (let sChute = 104.0; sChute <= sp.chuteLengthM + 8.0; sChute += 6.0) {
      for (const seLat of [-18.0, 0.0, 18.0]) {
        const [x, z] = worldFromSpillwayCoords(sChute, seLat)
        expect(world.isTailraceWater(x, z)).toBe(true)
        expect(world.getTerrainHeight(x, z)).toBeLessThanOrEqual(39.5)
      }
    }
  })

  it('fuses Copernicus GLO-30 DEM + Sentinel-2 / WorldCover water truth in NW plunge pocket and prevents CFRD shelf leak', () => {
    const realW = blueprint.meta.real_width_m
    const realD = blueprint.meta.real_depth_m
    const demN = blueprint.copernicus_dem.core_n
    const demCore = blueprint.copernicus_dem.core_elev_m
    const s2W = blueprint.sentinel2.width
    const s2H = blueprint.sentinel2.height
    const waterMask = blueprint.sentinel2.water_mask_grid
    const coverGrid = blueprint.esa_worldcover.class_grid

    // Former bug coordinates where `5e` / `5e-bis` extruded a 66m-68.5m cliff over 42m Copernicus DEM water
    for (const [rx, rz] of [
      [-261.0, -36.0],
      [-278.0, -25.0],
      [-260.0, 36.0],
      [-285.0, 85.0],
    ] as const) {
      const u = (rx + realW * 0.5) / realW
      const vSouth = (realD * 0.5 - rz) / realD
      const demVal = demCore[Math.round(vSouth * (demN - 1))][Math.round(u * (demN - 1))]
      expect(demVal).toBeLessThanOrEqual(45.0)

      const [x, z] = world.projectRealMetersToDiorama(rx, rz)
      expect(world.isTailraceWater(x, z)).toBe(true)
      expect(world.getTerrainHeight(x, z)).toBeLessThanOrEqual(39.5)
    }

    const pointInPoly = (px: number, pz: number, poly: ReadonlyArray<readonly [number, number]>): boolean => {
      let inside = false
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i]
        const [xj, zj] = poly[j]
        if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) {
          inside = !inside
        }
      }
      return inside
    }

    // Verify open-dataset water pixels inside the plunge pool (`rx in [-320..-210], rz in [0..180]` outside Dividing Mole) are tailrace water
    let verifiedOpenDataCells = 0
    for (let rz = 0; rz <= 180; rz += 20) {
      for (let rx = -320; rx <= -210; rx += 20) {
        const [x, z] = world.projectRealMetersToDiorama(rx, rz)
        if (pointInPoly(x, z, world.dividingMolePolygon)) continue
        const u = (rx + realW * 0.5) / realW
        const vSouth = (realD * 0.5 - rz) / realD
        const demVal = demCore[Math.round(vSouth * (demN - 1))][Math.round(u * (demN - 1))]
        const satW = waterMask[Math.round(vSouth * (s2H - 1))][Math.round(u * (s2W - 1))]
        const wc = coverGrid[Math.round(vSouth * (s2H - 1))][Math.round(u * (s2W - 1))]
        if ((satW > 0.45 || wc === 80) && demVal <= 44.5) {
          expect(world.isTailraceWater(x, z)).toBe(true)
          expect(world.getTerrainHeight(x, z)).toBeLessThan(world.TAILRACE_WATER_Y - 0.5)
          verifiedOpenDataCells++
        }
      }
    }
    expect(verifiedOpenDataCells).toBeGreaterThanOrEqual(20)

    // Verify `dam_crest_road` NW switchback stays completely clear of tailrace/plunge water
    for (const s of world.roads.dam_crest_road.samples) {
      if (s.onDeck) continue
      expect(world.isTailraceWater(s.x, s.z)).toBe(false)
    }
  })

  it('eliminates 62m-65m camel-hump cones across the Dividing Mole & Spillway-Powerhouse civil root (<= 52.5m)', () => {
    for (let sChute = 45.0; sChute <= 185.0; sChute += 4.0) {
      for (let seLat = 32.0; seLat <= 75.0; seLat += 2.5) {
        const [x, z] = worldFromSpillwayCoords(sChute, seLat)
        if (world.isTailraceWater(x, z)) continue
        const h = world.getTerrainHeight(x, z)
        expect(
          h,
          `Camel-hump bulge at sChute=${sChute.toFixed(1)}m, seLat=${seLat.toFixed(1)}m xz=(${x.toFixed(1)}, ${z.toFixed(1)}): h=${h.toFixed(2)}m > 52.5m`,
        ).toBeLessThanOrEqual(52.5)
      }
    }

    // Explicitly check the two former camel-hump apexes (`was 65.6m` at (-123, -20) and `was 62.0m` at (-67, -20))
    expect(world.getTerrainHeight(-123.0, -20.0)).toBeLessThanOrEqual(49.5)
    expect(world.getTerrainHeight(-67.0, -20.0)).toBeLessThanOrEqual(49.5)

    // Verify Dividing Mole landmark crown stays dry and flat around 47.5m (`TAILRACE_WATER_Y + 5.5m`)
    const moleLm = world.landmarks.dividing_mole
    expect(world.isTailraceWater(moleLm.x, moleLm.z)).toBe(false)
    const moleCrownH = world.getTerrainHeight(moleLm.x, moleLm.z)
    expect(moleCrownH).toBeGreaterThanOrEqual(46.0)
    expect(moleCrownH).toBeLessThanOrEqual(48.5)
  })

  it('seats DamAndSpillway concrete training walls cleanly to -8m skirt without jutting into the 70.8m spillway jet', () => {
    const opts = {
      embankmentLengthM: 420.0,
      crestHeightM: world.DAM_CREST_Y - world.TAILRACE_WATER_Y,
      spillwayDropM: 33.5,
      gateOpeningRatio: 0.3,
      segmentMode: 'nw_headworks' as const,
      includeDividingMole: false,
    }
    const build = createDamAndSpillwayGroup(opts)
    const hyd = getSpillwayHydraulicsSpec(opts)
    build.group.updateMatrixWorld(true)

    const nwWall = build.group.getObjectByName('nwChuteTrainingWall') as THREE.Mesh | undefined
    const seWall = build.group.getObjectByName('seChuteTrainingWall') as THREE.Mesh | undefined
    expect(nwWall).toBeDefined()
    expect(seWall).toBeDefined()

    const nwBox = new THREE.Box3().setFromObject(nwWall!)
    const seBox = new THREE.Box3().setFromObject(seWall!)

    // Deep bedrock foundation skirts (`y = -8m` below tailrace datum) -> 0 floating gaps
    expect(nwBox.min.y).toBeLessThanOrEqual(-7.9)
    expect(seBox.min.y).toBeLessThanOrEqual(-7.9)

    // Downstream wing tie-ins extend smoothly past flipBucketLipZ (95m)
    expect(nwBox.max.z).toBeGreaterThanOrEqual(hyd.flipBucketLipZ + 20.0)
    expect(seBox.max.z).toBeGreaterThanOrEqual(hyd.flipBucketLipZ + 16.0)

    // Neither wall protrudes inside the clear 70.8m spillway chute/jet corridor (`chuteCenterX ± 35.4m`)
    const halfClear = hyd.chuteClearWidthM * 0.5
    expect(nwBox.max.x).toBeLessThanOrEqual(hyd.chuteCenterX - halfClear + 0.05)
    expect(seBox.min.x).toBeGreaterThanOrEqual(hyd.chuteCenterX + halfClear - 0.05)
  })
})
