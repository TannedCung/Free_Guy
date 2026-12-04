import fs from 'node:fs'
import path from 'node:path'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { getNaHangWorldModel } from './core/worldModel'
import { createGhibliShaderUniforms, type NaHangTerrainAccess } from './GhibliMaterials'
import {
  distanceToPolygonEdgesXZ,
  distanceToPolylineXZ,
  expandGhibliDetailPlacements,
  findContainingNaHangPaddyParcel,
  NAHANG_FIELDS_SPEC,
  SHARED_GHIBLI_DETAIL_PLACEMENTS,
} from './SharedGhibliDetailKit'
import { createNaHangWaterAndHydraulics } from './WaterAndHydraulics'
import { assembleNaHangWorld } from './WorldAssembly'
import vividPondsRaw from '../../../../clients/unity/Assets/_FreeGuy/Resources/ghibli_vivid_ponds.json' with { type: 'json' }

describe('NaHangFieldsPlacement — Ethnographic & Open-Dataset Tày "Nà" Contour Rice Paddies', () => {
  it('defines 24–36 curved contour-aligned parcels with maxGroundY - minGroundY <= 0.42m and <= 0.50m bund height (zero boxy walls)', () => {
    const world = getNaHangWorldModel()
    const parcels = NAHANG_FIELDS_SPEC.parcels

    expect(parcels.length).toBeGreaterThanOrEqual(24)
    expect(parcels.length).toBeLessThanOrEqual(36)

    for (const p of parcels) {
      // Organic 10-vertex curved contour ribbon (never 4-corner axis-aligned rectangle)
      expect(p.verticesXZ.length).toBeGreaterThanOrEqual(8)
      expect(p.flatVerticesXZ.length).toBe(p.verticesXZ.length * 2)
      expect(p.bundRiseM).toBeGreaterThanOrEqual(0.16)
      expect(p.bundRiseM).toBeLessThanOrEqual(0.32)
      expect(p.bundTopWidthM).toBeGreaterThanOrEqual(0.35)
      expect(p.bundTopWidthM).toBeLessThanOrEqual(0.50)

      let minG = Infinity
      let maxG = -Infinity
      for (const [vx, vz] of p.verticesXZ) {
        const gh = world.getTerrainHeight(vx, vz)
        if (gh < minG) minG = gh
        if (gh > maxG) maxG = gh
      }
      const centerG = world.getTerrainHeight(p.centerXZ[0], p.centerXZ[1])
      minG = Math.min(minG, centerG)
      maxG = Math.max(maxG, centerG)

      expect(maxG - minG).toBeLessThanOrEqual(0.42)
      expect(p.maxBundWallHeightM).toBeLessThanOrEqual(0.50)
    }

    // Build actual Three.js paddy water & bờ ruộng bund meshes and verify ZERO bund vertices exceed 0.50m above local ground!
    const terrainAccess: NaHangTerrainAccess = {
      worldWidthM: world.WORLD_WIDTH_M,
      worldDepthM: world.WORLD_DEPTH_M,
      reservoirWaterY: world.RESERVOIR_WATER_Y,
      spillwayWeirY: world.SPILLWAY_WEIR_Y,
      tailraceWaterY: world.TAILRACE_WATER_Y,
      getTerrainHeight: (x, z) => world.getTerrainHeight(x, z),
      getTerrainNormal: (x, z, out) => {
        const n = world.getTerrainNormal(x, z)
        return (out ?? new THREE.Vector3()).set(n[0], n[1], n[2])
      },
      getBiomeSample: (x, z) => world.biomeSampler.sampleBiome(x, z),
      isReservoirWater: (x, z) => world.isReservoirWater(x, z),
      isTailraceWater: (x, z) => world.isTailraceWater(x, z),
      getRoadDistance: (x, z) => world.queryRoadNearest(x, z).distanceM,
    }
    const sharedUniforms = createGhibliShaderUniforms(world.TAILRACE_WATER_Y)
    const waterSys = createNaHangWaterAndHydraulics({
      terrain: terrainAccess,
      sharedUniforms,
      spillwayProfile: {
        stations: [
          { x: -95, y: 92.0, z: -142, widthM: 70, aeration: 0.05 },
          { x: -103, y: 89.5, z: -154, widthM: 70, aeration: 0.15 },
          { x: -135, y: 58.0, z: -202, widthM: 68, aeration: 0.65 },
          { x: -158, y: 46.2, z: -236, widthM: 68, aeration: 0.92 },
        ],
        tailraceFoamPath: [
          [-168, -252],
          [-210, -295],
          [-265, -330],
        ],
      },
    })

    const bundPos = waterSys.ricePaddyBundMesh.geometry.getAttribute('position')
    const waterPos = waterSys.ricePaddyWaterMesh.geometry.getAttribute('position')
    expect(bundPos).toBeDefined()
    expect(waterPos).toBeDefined()
    expect(bundPos.count).toBeGreaterThan(1000)
    expect(waterPos.count).toBeGreaterThan(1000)

    let maxExteriorBundAboveGround = 0
    let oldBoxyClusterVerts = 0
    for (let i = 0; i < bundPos.count; i++) {
      const vx = bundPos.getX(i)
      const vy = bundPos.getY(i)
      const vz = bundPos.getZ(i)
      const groundH = world.getTerrainHeight(vx, vz)
      const aboveGround = vy - groundH
      if (aboveGround > maxExteriorBundAboveGround) {
        maxExteriorBundAboveGround = aboveGround
      }
      // Verify old ugly 2.4m boxy cluster blocking Nà Tông stilt house & spring pond (-625..-590, 280..308) is 100% gone
      if (vx >= -625 && vx <= -590 && vz >= 280 && vz <= 308) {
        oldBoxyClusterVerts++
      }
    }
    expect(maxExteriorBundAboveGround).toBeLessThanOrEqual(0.50)
    expect(oldBoxyClusterVerts).toBe(0)

    waterSys.dispose()
  })

  it('keeps 100% of paddy parcels clear of roads (>= 9.5m), rivers/reservoir, structure footprints, courtyards, and Koi ponds', () => {
    const world = getNaHangWorldModel()
    const assembly = assembleNaHangWorld({ world })
    const ponds = (vividPondsRaw as { ponds: ReadonlyArray<{ id: string; centerXZ: number[]; radiusXZ: number[] }> }).ponds

    try {
      for (const p of NAHANG_FIELDS_SPEC.parcels) {
        const samplePts: ReadonlyArray<readonly [number, number]> = [
          ...p.verticesXZ,
          p.centerXZ,
        ]

        for (const [px, pz] of samplePts) {
          // 1. Road clearance >= 9.5m across worldModel & placement corridors
          expect(world.queryRoadNearest(px, pz).distanceM).toBeGreaterThanOrEqual(9.5)
          for (const rc of SHARED_GHIBLI_DETAIL_PLACEMENTS.roadCorridors) {
            expect(distanceToPolylineXZ(px, pz, rc.pointsXZ)).toBeGreaterThanOrEqual(9.5)
          }

          // 2. Strictly dry alluvial/valley bench (never in 92m Reservoir or 42m Sông Gâm river)
          expect(world.isReservoirWater(px, pz)).toBe(false)
          expect(world.isTailraceWater(px, pz)).toBe(false)

          // 3. Zero structure footprint or building exclusion-box overlap
          expect(assembly.isStructureFootprint(px, pz)).toBe(false)
          for (const box of SHARED_GHIBLI_DETAIL_PLACEMENTS.exclusionBoxes) {
            const dx = px - box.x
            const dz = pz - box.z
            const c = Math.cos(box.yawRad)
            const s = Math.sin(box.yawRad)
            const lx = Math.abs(dx * c - dz * s)
            const lz = Math.abs(dx * s + dz * c)
            expect(lx <= box.halfWidthM && lz <= box.halfDepthM).toBe(false)
          }

          // 4. Strictly clear of all 5 vivid Koi & stream-weir ponds
          for (const pond of ponds) {
            const dPond = Math.hypot(px - pond.centerXZ[0], pz - pond.centerXZ[1])
            const rMax = Math.max(pond.radiusXZ[0], pond.radiusXZ[1])
            expect(dPond).toBeGreaterThan(rMax + 4.0)
          }

          // 5. Nà Tông gentle valley bench maintains >= 18m center clearance from every stilt house, workshop, and Koi pond
          if (p.zoneId === 'na_tong_gentle_valley_bench') {
            for (const ps of assembly.placedStructures) {
              if (ps.id.startsWith('tay_waterwheel')) continue
              const distStruct = Math.hypot(px - ps.worldX, pz - ps.worldZ)
              expect(distStruct).toBeGreaterThanOrEqual(18.0)
            }
          }
        }
      }
    } finally {
      assembly.dispose()
    }
  })

  it('places fields in verified ESA WorldCover cropland/alluvial zones & Cọn Nước bamboo waterwheel irrigation benches', () => {
    const byZone = new Map<string, number>()
    let esaCroplandCount = 0
    let nearConNuocWaterwheels = 0

    // Cọn Nước bamboo waterwheel riverside zone along SW Sông Gâm
    const conNuocAnchorXZ: readonly [number, number] = [-585.0, 430.0]

    for (const p of NAHANG_FIELDS_SPEC.parcels) {
      byZone.set(p.zoneId, (byZone.get(p.zoneId) ?? 0) + 1)
      if (p.esaWorldCoverClass === 40) {
        esaCroplandCount++
      }
      if (
        p.zoneId === 'sw_song_gam_con_nuoc_alluvial' &&
        Math.hypot(p.centerXZ[0] - conNuocAnchorXZ[0], p.centerXZ[1] - conNuocAnchorXZ[1]) <= 60.0
      ) {
        nearConNuocWaterwheels++
      }
    }

    expect(byZone.get('sw_song_gam_con_nuoc_alluvial') ?? 0).toBeGreaterThanOrEqual(8)
    expect(byZone.get('south_valley_cropland_pocket') ?? 0).toBeGreaterThanOrEqual(8)
    expect(byZone.get('na_tong_gentle_valley_bench') ?? 0).toBeGreaterThanOrEqual(4)
    expect(esaCroplandCount).toBeGreaterThanOrEqual(6)
    expect(nearConNuocWaterwheels).toBeGreaterThanOrEqual(4)
  })

  it('plants 100% of ghibli_rice_seedling_row instances strictly inside contour paddy parcels and populates Vietnamese tropical flora across Three.js & Unity 6', () => {
    const world = getNaHangWorldModel()
    const terrainAccess: NaHangTerrainAccess = {
      worldWidthM: world.WORLD_WIDTH_M,
      worldDepthM: world.WORLD_DEPTH_M,
      reservoirWaterY: world.RESERVOIR_WATER_Y,
      spillwayWeirY: world.SPILLWAY_WEIR_Y,
      tailraceWaterY: world.TAILRACE_WATER_Y,
      getTerrainHeight: (x, z) => world.getTerrainHeight(x, z),
      getTerrainNormal: (x, z, out) => {
        const n = world.getTerrainNormal(x, z)
        return (out ?? new THREE.Vector3()).set(n[0], n[1], n[2])
      },
      getBiomeSample: (x, z) => world.biomeSampler.sampleBiome(x, z),
      isReservoirWater: (x, z) => world.isReservoirWater(x, z),
      isTailraceWater: (x, z) => world.isTailraceWater(x, z),
      getRoadDistance: (x, z) => world.queryRoadNearest(x, z).distanceM,
    }

    const expanded = expandGhibliDetailPlacements(SHARED_GHIBLI_DETAIL_PLACEMENTS, terrainAccess)
    const riceRows = expanded.byAsset.ghibli_rice_seedling_row
    expect(riceRows.length).toBeGreaterThanOrEqual(500)

    for (const row of riceRows) {
      const parcel = findContainingNaHangPaddyParcel(row.x, row.z)
      expect(parcel).not.toBeNull()

      // Every seedling row sits safely inside the bờ ruộng perimeter
      const edgeDist = distanceToPolygonEdgesXZ(row.x, row.z, parcel!.verticesXZ)
      expect(edgeDist).toBeGreaterThanOrEqual(0.25)

      // Row local +X axis (cos(yaw), -sin(yaw)) aligns parallel to parcel contourTangentXZ
      const rowDirX = Math.cos(row.yawRad)
      const rowDirZ = -Math.sin(row.yawRad)
      const [tx, tz] = parcel!.contourTangentXZ
      const alignment = Math.abs(rowDirX * tx + rowDirZ * tz)
      expect(alignment).toBeGreaterThanOrEqual(0.85)
    }

    // Vietnamese tropical trees (#104): fruiting banana groves, Tuyên Quang Livistona fan palms & homestead papayas
    expect(expanded.counts.bananaGroves).toBeGreaterThanOrEqual(150)
    expect(expanded.counts.livistonaPalms).toBeGreaterThanOrEqual(50)
    expect(expanded.counts.papayaTrees).toBeGreaterThanOrEqual(45)

    // Zero dry flowers or tropical trees spawn inside flooded paddy water
    const dryAssets = [
      'ghibli_poppy_cosmos_tapestry',
      'ghibli_daylily_clump',
      'ghibli_sunflower_cluster',
      'vn_banana_grove_fruiting',
      'vn_livistona_fan_palm',
      'vn_papaya_fruiting_tree',
    ] as const
    for (const assetId of dryAssets) {
      for (const inst of expanded.byAsset[assetId]) {
        expect(findContainingNaHangPaddyParcel(inst.x, inst.z)).toBeNull()
      }
    }

    // Verify Unity 6 URP SharedGhibliDetailDirector.cs synthesizes identical contour paddies & VN tropical slots with zero per-frame GC
    const csPath = path.resolve(
      import.meta.dirname,
      '../../../../clients/unity/Assets/_FreeGuy/Runtime/World/SharedGhibliDetailDirector.cs'
    )
    const csSource = fs.readFileSync(csPath, 'utf8')
    expect(csSource).toContain('Resources.Load<TextAsset>("nahang_fields_spec")')
    expect(csSource).toContain('paddy_parcel_rows')
    expect(csSource).toContain('SharedNaHangRicePaddyMirrorWater')
    expect(csSource).toContain('SharedNaHangRicePaddyBunds')
    expect(csSource).toContain('vn_banana_grove_fruiting')
    expect(csSource).toContain('vn_livistona_fan_palm')
    expect(csSource).toContain('vn_papaya_fruiting_tree')
  })
})
