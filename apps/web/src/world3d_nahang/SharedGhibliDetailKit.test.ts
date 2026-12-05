import fs from 'node:fs'
import path from 'node:path'
import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { getNaHangWorldModel } from './core/worldModel'
import { createGhibliShaderUniforms } from './GhibliMaterials'
import {
  convertThreePlacementToUnity,
  createSharedGhibliDetailKit,
  distanceToPolylineXZ,
  expandGhibliDetailPlacements,
  GHIBLI_DETAIL_ASSET_IDS,
  sampleParabolicCatenaryPoint,
  SHARED_GHIBLI_DETAIL_PLACEMENTS,
  type CustomGlbLoaderLike,
  type CustomTextureLoaderLike,
} from './SharedGhibliDetailKit'

describe('SharedGhibliDetailKit — Cross-Engine Shared .glb Micro-Detail Scatter', () => {
  it('expands ghibli_detail_placements.json deterministically with exact target counts across Na Hang zones', () => {
    const first = expandGhibliDetailPlacements(SHARED_GHIBLI_DETAIL_PLACEMENTS)
    const second = expandGhibliDetailPlacements(SHARED_GHIBLI_DETAIL_PLACEMENTS)

    expect(first).toEqual(second)

    // Hero structural & arboreal targets (#60): 18 willows, 28 cypresses, 14 utility poles (2x7), 12 flower pond islets/steps
    expect(first.counts.willows).toBe(18)
    expect(first.counts.cypresses).toBe(28)
    expect(first.counts.utilityPoles).toBe(14)
    expect(first.counts.pondIslets).toBe(12)

    // 2 pole lines of 7 poles each -> 6 spans/line * 2 lines * 3 sockets (WireSocket_0..2) = 36 sagging catenary spans
    expect(SHARED_GHIBLI_DETAIL_PLACEMENTS.utilityPoleLines).toHaveLength(2)
    expect(SHARED_GHIBLI_DETAIL_PLACEMENTS.utilityPoleLines[0].poles).toHaveLength(7)
    expect(SHARED_GHIBLI_DETAIL_PLACEMENTS.utilityPoleLines[1].poles).toHaveLength(7)
    expect(first.counts.catenarySpans).toBe(36)

    // ~2,000 botanical instances across poppy/cosmos tapestries, rice seedling rows, daylilies, and sunflowers
    expect(first.counts.botanicalTotal).toBeGreaterThanOrEqual(1850)
    expect(first.counts.botanicalTotal).toBeLessThanOrEqual(2150)
    expect(first.byAsset.ghibli_poppy_cosmos_tapestry.length).toBeGreaterThanOrEqual(750)
    expect(first.byAsset.ghibli_rice_seedling_row.length).toBeGreaterThanOrEqual(500)
    expect(first.byAsset.ghibli_daylily_clump.length).toBeGreaterThanOrEqual(350)
    expect(first.byAsset.ghibli_sunflower_cluster.length).toBeGreaterThanOrEqual(220)
  })

  it('keeps QL279 asphalt centerline, bridge decks, indoor floors, and open river channels 100% clear', () => {
    const world = getNaHangWorldModel()
    const expanded = expandGhibliDetailPlacements(SHARED_GHIBLI_DETAIL_PLACEMENTS)
    const ql279Corridor = SHARED_GHIBLI_DETAIL_PLACEMENTS.roadCorridors.find(
      (r) => r.id === 'ql279_main'
    )
    expect(ql279Corridor).toBeDefined()

    const dryAssetIds = [
      'ghibli_poppy_cosmos_tapestry',
      'ghibli_daylily_clump',
      'ghibli_sunflower_cluster',
      'ghibli_rice_seedling_row',
      'ghibli_weeping_willow',
      'ghibli_slender_cypress',
      'ghibli_countryside_utility_pole',
    ] as const

    for (const assetId of dryAssetIds) {
      const items = expanded.byAsset[assetId]
      expect(items.length).toBeGreaterThan(0)
      for (const inst of items) {
        // 1. QL279 asphalt centerline strictly clear (width = 9.0m -> half-width 4.5m + generous shoulder)
        const dQl279 = distanceToPolylineXZ(inst.x, inst.z, ql279Corridor!.pointsXZ)
        expect(dQl279).toBeGreaterThanOrEqual(8.5)

        // 2. Elevated bridge decks strictly clear
        for (const deck of SHARED_GHIBLI_DETAIL_PLACEMENTS.bridgeDecks) {
          const dDeck = distanceToPolylineXZ(inst.x, inst.z, [deck.ax, deck.az, deck.bx, deck.bz])
          expect(dDeck).toBeGreaterThanOrEqual(deck.halfClearanceM)
        }

        // 3. Indoor building footprints strictly clear
        for (const box of SHARED_GHIBLI_DETAIL_PLACEMENTS.exclusionBoxes) {
          const dx = inst.x - box.x
          const dz = inst.z - box.z
          const c = Math.cos(box.yawRad)
          const s = Math.sin(box.yawRad)
          const lx = Math.abs(dx * c - dz * s)
          const lz = Math.abs(dx * s + dz * c)
          expect(lx <= box.halfWidthM && lz <= box.halfDepthM).toBe(false)
        }

        // 4. Dry terrestrial placement (never floating in Reservoir 92m or Sông Gâm 42m channels)
        expect(world.isReservoirWater(inst.x, inst.z)).toBe(false)
        expect(world.isTailraceWater(inst.x, inst.z)).toBe(false)
      }
    }

    // Pond islets & waterfront stone steps sit cleanly at water datums or dry banks without blocking roads/bridges
    for (const islet of expanded.byAsset.ghibli_flower_pond_islet_and_steps) {
      const dQl279 = distanceToPolylineXZ(islet.x, islet.z, ql279Corridor!.pointsXZ)
      expect(dQl279).toBeGreaterThanOrEqual(8.5)
    }
  })

  it('evaluates exact endpoint-pinned parabolic catenary sag and cross-engine RH <-> LH handedness flip', () => {
    const p0 = [-630.0, 62.14, 337.0] as const
    const p1 = [-596.0, 69.52, 319.0] as const
    const sagM = 1.38
    const out = new THREE.Vector3()

    sampleParabolicCatenaryPoint(p0, p1, 0.0, sagM, out)
    expect(out.x).toBeCloseTo(p0[0], 6)
    expect(out.y).toBeCloseTo(p0[1], 6)
    expect(out.z).toBeCloseTo(p0[2], 6)

    sampleParabolicCatenaryPoint(p0, p1, 1.0, sagM, out)
    expect(out.x).toBeCloseTo(p1[0], 6)
    expect(out.y).toBeCloseTo(p1[1], 6)
    expect(out.z).toBeCloseTo(p1[2], 6)

    sampleParabolicCatenaryPoint(p0, p1, 0.5, sagM, out)
    expect(out.x).toBeCloseTo((p0[0] + p1[0]) * 0.5, 6)
    expect(out.y).toBeCloseTo((p0[1] + p1[1]) * 0.5 - sagM, 6)
    expect(out.z).toBeCloseTo((p0[2] + p1[2]) * 0.5, 6)

    const unityPose = convertThreePlacementToUnity(-604.0, 66.2, 253.0, 0.48)
    expect(unityPose.x).toBeCloseTo(-604.0, 6)
    expect(unityPose.y).toBeCloseTo(66.2, 6)
    expect(unityPose.z).toBeCloseTo(-253.0, 6)
    expect(unityPose.yawRad).toBeCloseTo(-0.48, 6)
  })

  it('scales botanical instances across quality tiers, binds Kazuo Oga wind + parting GLSL without Math., and disposes cleanly', () => {
    const sharedUniforms = createGhibliShaderUniforms(42.0)
    const kit = createSharedGhibliDetailKit({
      sharedUniforms,
      qualityTier: 'high',
      autoLoadGlb: false,
    })

    const highCounts = kit.getActiveCounts()
    expect(highCounts.tier).toBe('high')
    expect(highCounts.willowsActive).toBe(18)
    expect(highCounts.cypressesActive).toBe(28)
    expect(highCounts.utilityPolesActive).toBe(14)
    expect(highCounts.pondIsletsActive).toBe(12)

    kit.applyQualityTier('balanced')
    const balancedCounts = kit.getActiveCounts()
    expect(balancedCounts.botanicalActive).toBeLessThan(highCounts.botanicalActive)
    expect(balancedCounts.botanicalActive).toBeGreaterThan(Math.floor(highCounts.botanicalActive * 0.5))
    expect(balancedCounts.utilityPolesActive).toBe(14)

    kit.applyQualityTier('fast')
    const fastCounts = kit.getActiveCounts()
    expect(fastCounts.botanicalActive).toBeLessThan(balancedCounts.botanicalActive)
    expect(fastCounts.utilityPolesActive).toBe(14)
    expect(kit.catenaryWireMesh.geometry.attributes.position.count).toBeGreaterThan(200)

    // Interactor radial parting + time update mutate sharedUniforms in place
    kit.setInteractor(-632.0, 66.2, 228.0, true, 1.85)
    expect(sharedUniforms.uInteractorPos.value.x).toBeCloseTo(-632.0, 5)
    expect(sharedUniforms.uInteractorPos.value.w).toBeCloseTo(1.85, 5)
    kit.update(0.016, 12.5)
    expect(sharedUniforms.uTime.value).toBeCloseTo(12.5, 5)

    // Inspect Kazuo Oga matte gouache material & compiled GLSL hooks on all 8 instanced meshes
    for (const assetId of GHIBLI_DETAIL_ASSET_IDS) {
      const im = kit.instancedMeshes[assetId]
      const mat = im.material as THREE.MeshStandardMaterial
      expect(mat.roughness).toBeCloseTo(0.82, 5)
      expect(mat.metalness).toBeCloseTo(0.02, 5)
      expect(mat.fog).toBe(false)
      expect(im.geometry.getAttribute('aGhibliColor0')).toBeDefined()

      const mockShader: THREE.WebGLProgramParametersWithUniforms = {
        uniforms: {},
        vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader:
          '#include <common>\n#include <lights_physical_pars_fragment>\nvoid main() {\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <lights_physical_fragment>\n#include <opaque_fragment>\n}',
        defines: {},
      } as unknown as THREE.WebGLProgramParametersWithUniforms

      mat.onBeforeCompile(mockShader, {} as THREE.WebGLRenderer)
      expect(mockShader.vertexShader).toContain('sampleTravelingWindGust')
      expect(mockShader.vertexShader).toContain('aGhibliColor0')
      expect(mockShader.vertexShader).toContain('uInteractorPos')
      expect(mockShader.vertexShader).not.toContain('Math.')
      expect(mockShader.fragmentShader).not.toContain('Math.')
    }

    kit.dispose()
    expect(kit.isDisposed()).toBe(true)
    expect(kit.group.children).toHaveLength(0)
  })

  it('hydrates shared .glb geometries + WireSocket_0..2 catenaries and guards against mid-flight dispose()', async () => {
    const buildMockGltf = (withSockets: boolean): GLTF => {
      const scene = new THREE.Group()
      const geo = new THREE.BoxGeometry(0.4, 1.2, 0.4)
      const count = geo.attributes.position.count
      const col = new Float32Array(count * 4)
      for (let i = 0; i < count; i++) {
        col[i * 4] = 0.85
        col[i * 4 + 1] = 0.0
        col[i * 4 + 2] = 0.35
        col[i * 4 + 3] = 0.9
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 4))
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial())
      scene.add(mesh)

      if (withSockets) {
        const s0 = new THREE.Object3D()
        s0.name = 'WireSocket_0'
        s0.position.set(-0.72, 7.32, 0.0)
        const s1 = new THREE.Object3D()
        s1.name = 'WireSocket_1'
        s1.position.set(0.72, 7.32, 0.0)
        const s2 = new THREE.Object3D()
        s2.name = 'WireSocket_2'
        s2.position.set(0.0, 6.52, 0.14)
        scene.add(s0, s1, s2)
      }
      return { scene } as unknown as GLTF
    }

    let loadedAtlasTex: THREE.DataTexture | null = null
    const mockTexLoader: CustomTextureLoaderLike = {
      async loadAsync() {
        loadedAtlasTex = new THREE.DataTexture(new Uint8Array(16), 2, 2)
        return loadedAtlasTex
      },
    }
    const mockGlbLoader: CustomGlbLoaderLike = {
      async loadAsync(url: string) {
        return buildMockGltf(url.includes('ghibli_countryside_utility_pole'))
      },
    }

    const hydratedKit = createSharedGhibliDetailKit({
      autoLoadGlb: true,
      textureLoader: mockTexLoader,
      gltfLoader: mockGlbLoader,
    })
    await hydratedKit.readyPromise

    expect(hydratedKit.isGlbHydrated()).toBe(true)
    expect(loadedAtlasTex).not.toBeNull()
    expect(loadedAtlasTex!.flipY).toBe(false)
    expect(loadedAtlasTex!.colorSpace).toBe(THREE.SRGBColorSpace)
    const poppyAttr = hydratedKit.instancedMeshes.ghibli_poppy_cosmos_tapestry.geometry.getAttribute(
      'aGhibliColor0'
    )
    expect(poppyAttr).toBeDefined()
    expect(poppyAttr.getW(0)).toBeCloseTo(0.9, 4)
    hydratedKit.dispose()

    // Mid-flight dispose() race guard test: dispose while async GLB loads are in flight!
    const pendingGlbResolvers: Array<(val: GLTF) => void> = []
    const slowGlbLoader: CustomGlbLoaderLike = {
      loadAsync() {
        return new Promise<GLTF>((resolve) => {
          pendingGlbResolvers.push(resolve)
        })
      },
    }
    const abortedKit = createSharedGhibliDetailKit({
      autoLoadGlb: true,
      textureLoader: mockTexLoader,
      gltfLoader: slowGlbLoader,
    })
    // Allow texture load microtask to finish so all 8 GLB requests are in flight
    await Promise.resolve()
    await Promise.resolve()
    expect(pendingGlbResolvers.length).toBe(8)
    abortedKit.dispose()
    for (const resolveFn of pendingGlbResolvers) {
      resolveFn(buildMockGltf(false))
    }
    await abortedKit.readyPromise
    expect(abortedKit.isDisposed()).toBe(true)
    expect(abortedKit.isGlbHydrated()).toBe(false)
  })

  it('keeps Unity SharedGhibliDetailDirector.cs synchronized with the JSON schema and zero-GC LateUpdate contract', () => {
    const csPath = path.resolve(
      import.meta.dirname,
      '../../../../clients/unity/Assets/_FreeGuy/Runtime/World/SharedGhibliDetailDirector.cs'
    )
    const csSource = fs.readFileSync(csPath, 'utf8')
    expect(csSource).toContain('[Serializable]')
    expect(csSource).toContain('Resources.Load<TextAsset>("ghibli_detail_placements")')
    expect(csSource).toContain('float zUnity = -zThree;')
    expect(csSource).toContain('float yawUnityRad = -yawThreeRad;')
    expect(csSource).toContain('ChunkSizeM = 160.0f')
    expect(csSource).toMatch(/Graphics\.(DrawMeshInstanced|RenderMeshInstanced)/)

    // Verify LateUpdate has zero heap-allocating `new ` or `foreach` constructs
    // (Unity 6's `RenderParams` is a stack value-type struct with 0 B GC allocation)
    const lateUpdateIdx = csSource.indexOf('private void LateUpdate()')
    expect(lateUpdateIdx).toBeGreaterThan(0)
    const afterLateUpdate = csSource.indexOf('private static void AddInstanceToChunk', lateUpdateIdx)
    const lateUpdateBody = csSource.slice(lateUpdateIdx, afterLateUpdate)
    expect(lateUpdateBody.replace(/\bnew RenderParams\(/g, '')).not.toContain('new ')
    expect(lateUpdateBody).not.toContain('foreach')
  })
})
