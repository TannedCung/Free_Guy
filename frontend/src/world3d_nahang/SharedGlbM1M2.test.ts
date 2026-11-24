import fs from 'node:fs'
import path from 'node:path'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createNaHangCoupledMechanics } from './CoupledMechanics'
import { createNaHangWorldModel } from './core/worldModel'
import {
  bindLoadedGlbToGhibliPipeline,
  createGhibliGouacheMaterial,
  createGhibliShaderUniforms,
} from './GhibliMaterials'
import { createNaHangKineticCorridors } from './KineticCorridors'
import { extractPrototypeGeometryAndSocketsFromGltf } from './SharedGhibliDetailKit'
import { disposeHydratedGlbClone, SharedGlbAssetRegistry } from './SharedGlbAssetRegistry'
import {
  createDamAndSpillwayGroup,
  setDamRadialGateOpening,
} from './objects/DamAndSpillway'
import {
  createPowerhouseGroup,
  updatePowerhouseMechanics,
} from './objects/PowerhouseAndGrid'
import { createRuouMenLaDistilleryGroup } from './objects/RuouMenLaDistillery'
import { createTayWatermillAndForgeGroup } from './objects/TayWatermillAndForge'

function makeAtlasTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([220, 180, 140, 255]), 1, 1, THREE.RGBAFormat)
  tex.flipY = true
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

function makeFakeGlbMesh(
  name: string,
  opts?: {
    withColor?: boolean
    withUv1?: boolean
    windWeight?: number
    nightGlow?: number
    craftMatId?: number
  },
): THREE.Mesh {
  const geom = new THREE.BoxGeometry(1, 1, 1)
  const count = geom.attributes.position.count
  if (opts?.withColor !== false) {
    const col = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      col[i * 4] = 0.85
      col[i * 4 + 1] = opts?.windWeight ?? 0.0
      col[i * 4 + 2] = 0.35
      col[i * 4 + 3] = opts?.nightGlow ?? 0.9
    }
    geom.setAttribute('color', new THREE.BufferAttribute(col, 4))
  }
  if (opts?.withUv1 !== false) {
    const uv1 = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      uv1[i * 2] = 0.42
      uv1[i * 2 + 1] = opts?.craftMatId ?? 0.25
    }
    geom.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2))
  }
  const tmpTex = new THREE.DataTexture(new Uint8Array([1, 2, 3, 255]), 1, 1, THREE.RGBAFormat)
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tmpTex,
    vertexColors: true,
    roughness: 0.45,
    metalness: 0.8,
  })
  const mesh = new THREE.Mesh(geom, mat)
  mesh.name = name
  return mesh
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 12; i++) {
    await Promise.resolve()
  }
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('M1/M2/M3 Shared .glb Pipeline & Hero Landmark Cutover', () => {
  it('eliminates all legacy JSON copies in frontend/src/world3d_nahang/data/', () => {
    const dataDir = path.join(__dirname, 'data')
    if (fs.existsSync(dataDir)) {
      const jsonFiles = fs.readdirSync(dataDir).filter((f) => f.endsWith('.json'))
      expect(jsonFiles).toEqual([])
    }
  })

  it('packs v2 uv1 into SharedGhibliDetailKit aGhibliColor0 when uv1 is present and preserves legacy fallback', () => {
    const gV2 = new THREE.BoxGeometry(1, 1, 1)
    const count = gV2.attributes.position.count
    const cArr = new Float32Array(count * 4)
    const u1Arr = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      cArr[i * 4] = 0.82 // AO
      cArr[i * 4 + 1] = 0.61 // windWeight
      cArr[i * 4 + 2] = 0.44 // sss
      cArr[i * 4 + 3] = 0.0
      u1Arr[i * 2] = 0.77 // windPhase
      u1Arr[i * 2 + 1] = 0.75
    }
    gV2.setAttribute('color', new THREE.BufferAttribute(cArr, 4))
    gV2.setAttribute('uv1', new THREE.BufferAttribute(u1Arr, 2))
    const rootV2 = new THREE.Group()
    const mV2 = new THREE.Mesh(gV2, new THREE.MeshStandardMaterial())
    rootV2.add(mV2)

    const extracted = extractPrototypeGeometryAndSocketsFromGltf({ scene: rootV2 } as unknown as GLTF)
    expect(extracted.geometry).not.toBeNull()
    const geom = extracted.geometry!
    const packed = geom.getAttribute('aGhibliColor0')
    expect(packed.getX(0)).toBeCloseTo(0.82, 4)
    expect(packed.getY(0)).toBeCloseTo(0.44, 4)
    expect(packed.getZ(0)).toBeCloseTo(0.77, 4)
    expect(packed.getW(0)).toBeCloseTo(0.61, 4)
    expect(geom.getAttribute('uv1')).toBeUndefined()
  })

  it('bindLoadedGlbToGhibliPipeline promotes color/uv1 -> aGhibliColor0/aGhibliMeta1, configures atlas, swaps & disposes PBR mats', () => {
    const sharedUniforms = createGhibliShaderUniforms(42)
    const atlas = makeAtlasTexture()
    const root = new THREE.Group()
    const windMesh = makeFakeGlbMesh('FoliageBanner', { windWeight: 0.75, craftMatId: 0.0 })
    const staticMesh = makeFakeGlbMesh('WetFlume', {
      withColor: true,
      withUv1: true,
      windWeight: 0.0,
      nightGlow: 0.85,
      craftMatId: 0.25,
    })
    const bareMesh = makeFakeGlbMesh('BareBox', { withColor: false, withUv1: false })
    const matDisposeSpy = vi.spyOn(windMesh.material as THREE.Material, 'dispose')
    const texDisposeSpy = vi.spyOn((windMesh.material as THREE.MeshStandardMaterial).map!, 'dispose')
    const atlasDisposeSpy = vi.spyOn(atlas, 'dispose')

    root.add(windMesh, staticMesh, bareMesh)
    const res = bindLoadedGlbToGhibliPipeline(root, atlas, { sharedUniforms })

    expect(res.meshCount).toBe(3)
    expect(res.disposedMaterialCount).toBe(3)
    expect(atlas.flipY).toBe(false)
    expect(atlas.colorSpace).toBe(THREE.SRGBColorSpace)
    expect(matDisposeSpy).toHaveBeenCalledTimes(1)
    expect(texDisposeSpy).toHaveBeenCalledTimes(1)
    expect(atlasDisposeSpy).not.toHaveBeenCalled()

    const swapped = windMesh.material as THREE.MeshStandardMaterial
    expect(swapped.vertexColors).toBe(false)
    expect(swapped.map).toBe(atlas)
    expect(swapped.defines?.USE_GHIBLI_PACKED_ATTRS).toBe(1)
    expect(swapped.customProgramCacheKey()).toContain('ghibli_gouache_v6_')
    expect(swapped.customProgramCacheKey().endsWith('_1')).toBe(true)

    const col0 = staticMesh.geometry.getAttribute('aGhibliColor0')
    const meta1 = staticMesh.geometry.getAttribute('aGhibliMeta1')
    expect(col0.itemSize).toBe(4)
    expect(col0.getX(0)).toBeCloseTo(0.85, 4)
    expect(col0.getW(0)).toBeCloseTo(0.85, 4)
    expect(meta1.itemSize).toBe(2)
    expect(meta1.getX(0)).toBeCloseTo(0.42, 4)
    expect(meta1.getY(0)).toBeCloseTo(0.25, 4)

    const bareCol0 = bareMesh.geometry.getAttribute('aGhibliColor0')
    expect(bareCol0.getX(0)).toBe(1)
    expect(bareCol0.getY(0)).toBe(0)

    expect(windMesh.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial)
    expect(staticMesh.customDepthMaterial).toBeUndefined()

    // Idempotency check if re-run on already-swapped subtree
    const resAgain = bindLoadedGlbToGhibliPipeline(root, atlas, { sharedUniforms })
    expect(resAgain.meshCount).toBe(3)
    expect(staticMesh.geometry.getAttribute('aGhibliColor0').getX(0)).toBeCloseTo(0.85, 4)

    // Verify packed vertex & fragment shader hooks inject cleanly on Standard shader source
    const mockShader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      defines: (swapped.defines ?? {}) as Record<string, string | number | boolean>,
    } as unknown as THREE.WebGLProgramParametersWithUniforms
    swapped.onBeforeCompile(mockShader, {} as THREE.WebGLRenderer)
    expect(mockShader.vertexShader).toContain('attribute vec4 aGhibliColor0;')
    expect(mockShader.vertexShader).toContain('attribute vec2 aGhibliMeta1;')
    expect(mockShader.vertexShader).toContain('sampleTravelingWindGust')
    expect(mockShader.fragmentShader).toContain('vBakedAO')
    expect(mockShader.fragmentShader).toContain('vSubsurfaceWeight')
    expect(mockShader.fragmentShader).toContain('vNightGlow')
    expect(mockShader.fragmentShader).toContain('vCraftMatId')
    expect(mockShader.fragmentShader).toContain('uNightFactor')
    expect(mockShader.fragmentShader).toContain('RE_Direct_Physical')
  })

  it('SharedGlbAssetRegistry caches atlas & prototypes once and guards jsdom & mid-flight dispose', async () => {
    const jsdomSafe = new SharedGlbAssetRegistry()
    expect(await jsdomSafe.loadPaletteAtlas()).toBeNull()
    expect(await jsdomSafe.loadPrototype('evn_powerhouse_342mw.glb')).toBeNull()
    jsdomSafe.dispose()

    const atlas = makeAtlasTexture()
    const loadTex = vi.fn(async () => atlas)
    const loadGltf = vi.fn(async (url: string) => {
      const g = new THREE.Group()
      g.name = url
      g.add(makeFakeGlbMesh('BodyMesh', { windWeight: 0.0, craftMatId: 0.0 }))
      return g
    })
    const reg = new SharedGlbAssetRegistry({
      loadTexture: loadTex,
      loadGltfScene: loadGltf,
    })

    const [c1, c2] = await Promise.all([
      reg.hydratePrototypeClone('vehicle_mountain_scooter.glb'),
      reg.hydratePrototypeClone('vehicle_mountain_scooter.glb'),
    ])
    expect(loadTex).toHaveBeenCalledTimes(1)
    expect(loadGltf).toHaveBeenCalledTimes(1)
    expect(c1).not.toBeNull()
    expect(c2).not.toBeNull()

    const protoGeom = (c1!.children[0] as THREE.Mesh).geometry
    const protoMat = (c1!.children[0] as THREE.Mesh).material as THREE.Material
    const geomDisposeSpy = vi.spyOn(protoGeom, 'dispose')
    const matDisposeSpy = vi.spyOn(protoMat, 'dispose')
    disposeHydratedGlbClone(c1)
    expect(geomDisposeSpy).not.toHaveBeenCalled()
    expect(matDisposeSpy).not.toHaveBeenCalled()

    reg.dispose()
    expect(geomDisposeSpy).toHaveBeenCalledTimes(1)
    expect(matDisposeSpy).toHaveBeenCalledTimes(1)

    // Mid-flight dispose cancellation test
    let resolveDelayed!: (obj: THREE.Object3D) => void
    const delayedAtlas = makeAtlasTexture()
    const delayedMesh = makeFakeGlbMesh('InflightMesh')
    const delayedGeomDispose = vi.spyOn(delayedMesh.geometry, 'dispose')
    const inflightReg = new SharedGlbAssetRegistry({
      loadTexture: async () => delayedAtlas,
      loadGltfScene: () =>
        new Promise((resolve) => {
          resolveDelayed = resolve
        }),
    })
    const pending = inflightReg.loadPrototype('delayed.glb')
    inflightReg.dispose()
    const gDelayed = new THREE.Group()
    gDelayed.add(delayedMesh)
    resolveDelayed(gDelayed)
    expect(await pending).toBeNull()
    expect(delayedGeomDispose).toHaveBeenCalledTimes(1)
  })

  it('hydrates PowerhouseAndGrid, RuouMenLaDistillery, TayWatermillAndForge, and DamAndSpillway onto live synchronous pivots', async () => {
    const atlas = makeAtlasTexture()
    const makeSceneForFile = (file: string): THREE.Object3D => {
      const root = new THREE.Group()
      if (file.includes('evn_powerhouse_342mw')) {
        root.name = 'EVNPowerhouse342MWRoot'
        for (let i = 0; i < 3; i++) {
          const r = makeFakeGlbMesh(`FrancisRotor_${i}`)
          r.position.set([-31.8, -5.4, 21.0][i], 0, 2.0)
          root.add(r)
          for (let p = 0; p < 3; p++) {
            const s = new THREE.Object3D()
            s.name = `TakeoffSocket_U${i + 1}_P${p}`
            s.position.set([-31.8, -5.4, 21.0][i] + [-2.4, 0, 2.4][p], 25.95, -26.0)
            root.add(s)
          }
        }
        const hatch = makeFakeGlbMesh('Cutaway_RoofHatchPivot')
        hatch.position.set(-5.5, 26.6, -1.2)
        const clere = makeFakeGlbMesh('Cutaway_ClerestoryPivot')
        clere.position.set(-5.5, 25.4, -1.2)
        const shutter = makeFakeGlbMesh('Cutaway_LowerFrontShutter')
        shutter.position.set(-5.5, 19.2, 14.6)
        const crane = makeFakeGlbMesh('IndoorBridgeCrane340T')
        const gantry = makeFakeGlbMesh('TailraceGantryCrane')
        const interior = makeFakeGlbMesh('PowerhouseTurbineHallInterior')
        root.add(hatch, clere, shutter, crane, gantry, interior)
      } else if (file.includes('ruou_men_la_distillery')) {
        root.name = 'RuouMenLaDistilleryRoot'
        const roof = makeFakeGlbMesh('Cutaway_MonitorThatchRoof')
        roof.position.set(0, 5.72, 0)
        const l0 = makeFakeGlbMesh('LanternPivot_0')
        l0.position.set(-2.85, 3.12, 4.1)
        const l1 = makeFakeGlbMesh('LanternPivot_1')
        l1.position.set(2.85, 3.12, 4.1)
        root.add(roof, l0, l1)
      } else if (file.includes('tay_watermill_forge')) {
        root.name = 'TayWatermillForgeRoot'
        const posByNode: Record<string, [number, number, number]> = {
          SluiceGateLeaf: [-3.65, 4.907, -3.55],
          SluiceHandwheel: [-3.13, 5.46, -3.49],
          MillWheelRotor: [-3.65, 2.08, -0.55],
          MainDriveShaft: [0, 2.08, -0.55],
          SawPinionCountershaft: [-1.82, 1.264, -0.55],
          SawZCrankWheel: [-1.6, 1.264, 0.2],
          BellowsSubShaft: [2.08, 1.12, -0.55],
          BellowsLeftLeaf: [1.76, 0.88, -1.56],
          BellowsRightLeaf: [2.4, 0.88, -1.56],
          BellowsLeftAccordion: [1.76, 0.7, -1.14],
          BellowsRightAccordion: [2.4, 0.7, -1.14],
          ForgeCamShaft: [3.12, 1.072, -0.55],
          TripHammerHelve: [3.55, 1.28, -1.15],
          HearthEmberCore: [3.35, 0.96, -1.56],
          HotIronBillet: [3.55, 0.925, 0.45],
        }
        for (const n of [
          'SluiceGateLeaf',
          'SluiceHandwheel',
          'MillWheelRotor',
          'MainDriveShaft',
          'SawPinionCountershaft',
          'SawZCrankWheel',
          'SawPitmanRod',
          'SawFrameSash',
          'SawLogCarriage',
          'SawRatchetWheel',
          'SawFeedPawl',
          'BellowsSubShaft',
          'BellowsLeftLeaf',
          'BellowsRightLeaf',
          'BellowsLeftAccordion',
          'BellowsRightAccordion',
          'BellowsLeftPitmanRod',
          'BellowsRightPitmanRod',
          'ForgeCamShaft',
          'TripHammerHelve',
          'HearthEmberCore',
          'HotIronBillet',
          'Cutaway_RoofFrontFlap',
          'Cutaway_ShutterWest',
          'Cutaway_ShutterEast',
          'Cutaway_FrontPostsFade',
        ]) {
          const m = makeFakeGlbMesh(n)
          const p = posByNode[n]
          if (p) m.position.set(p[0], p[1], p[2])
          root.add(m)
        }
      } else if (file.includes('spillway_headworks_4bay')) {
        root.name = 'SpillwayHeadworks4BayRoot'
        for (let i = 0; i < 4; i++) {
          const g = makeFakeGlbMesh(`RadialGate_${i}`)
          g.position.set([-27.9, -9.3, 9.3, 27.9][i], 4.4, 9.6)
          root.add(g)
        }
        const crane = makeFakeGlbMesh('SpillwayGantryCrane')
        crane.position.set(9.3, 7.12, 0)
        root.add(crane)
      }
      return root
    }

    const reg = new SharedGlbAssetRegistry({
      loadTexture: async () => atlas,
      loadGltfScene: async (url) => makeSceneForFile(url),
    })

    const ph = createPowerhouseGroup({ glbRegistry: reg })
    expect(ph.namedNodes.unitRotor_0).toBeDefined()
    expect(ph.namedNodes.powerhouseTakeoff_U3_P2).toBeDefined()
    expect(ph.namedNodes.downstreamRoofFlapPivot).toBeDefined()
    expect(ph.namedNodes.clerestoryShutterPivot).toBeDefined()
    expect(ph.namedNodes.lowerFrontCutawayGroup).toBeDefined()
    updatePowerhouseMechanics(ph, Math.PI * 0.25, 1.0)
    expect(ph.namedNodes.downstreamRoofFlapPivot.rotation.x).toBeLessThan(-1.0)

    const dist = createRuouMenLaDistilleryGroup({ glbRegistry: reg })
    expect(dist.namedNodes.SteamEmitterSocket_0).toBeDefined()
    expect(dist.namedNodes.Cutaway_MonitorThatchRoof).toBeDefined()
    expect(dist.namedNodes.risingGhibliSteamPlumes).toBeDefined()
    dist.update(0.016, 1.2)

    const mill = createTayWatermillAndForgeGroup({ glbRegistry: reg })
    expect(mill.namedNodes.sluiceGateLeaf).toBeDefined()
    expect(mill.namedNodes.wheelRotor).toBeDefined()
    expect(mill.namedNodes.sawFrameSash).toBeDefined()
    expect(mill.namedNodes.tripHammerHelvePivot).toBeDefined()
    expect(mill.namedNodes.blacksmithAnchor).toBeDefined()
    const mech = createNaHangCoupledMechanics()
    mill.updateMechanics(0.016, 0.5, mech.snapshot)

    const damNw = createDamAndSpillwayGroup({ segmentMode: 'nw_headworks', glbRegistry: reg })
    const damSe = createDamAndSpillwayGroup({ segmentMode: 'se_embankment', glbRegistry: reg })
    expect((damNw.group.userData.__radialGatePivots as THREE.Object3D[]).length).toBe(4)
    setDamRadialGateOpening(damNw, 0.8)
    expect(damNw.namedNodes.radialGateLeaf_0.rotation.x).toBeGreaterThan(0.2)
    expect(damSe.group.userData.__glbHydrationPromise).toBeUndefined()

    await flushMicrotasks()
    expect(ph.group.userData.__powerhouseHydrated).toBe(true)
    expect(ph.namedNodes.unitRotor_0.children.length).toBeGreaterThan(0)
    expect(dist.group.userData.__distilleryHydrated).toBe(true)
    expect(dist.namedNodes.Cutaway_MonitorThatchRoof.children.length).toBeGreaterThan(0)
    expect(mill.group.userData.__watermillHydrated).toBe(true)
    expect(mill.namedNodes.wheelRotor.children.length).toBeGreaterThan(0)
    mill.updateMechanics(0.016, 0.7, mech.snapshot)
    expect(mill.namedNodes.bellowsLeftRod.position.x).toBeCloseTo(1.76, 4)
    expect(mill.namedNodes.bellowsRightRod.position.x).toBeCloseTo(2.4, 4)
    expect(mill.namedNodes.elevatedWoodenFlumeAndJet.position.x).toBeCloseTo(-0.1, 4)

    const emberDisposeSpy = vi.spyOn(
      ((mill.namedNodes.coalBedMesh.children[0] as THREE.Mesh).material as THREE.Material),
      'dispose',
    )
    const billetDisposeSpy = vi.spyOn(
      ((mill.namedNodes.hotBilletMesh.children[0] as THREE.Mesh).material as THREE.Material),
      'dispose',
    )
    expect(damNw.group.userData.__damHydrated).toBe(true)
    expect(damNw.namedNodes.radialGateLeaf_0.children.length).toBeGreaterThan(0)

    mill.dispose()
    expect(emberDisposeSpy).toHaveBeenCalledTimes(1)
    expect(billetDisposeSpy).toHaveBeenCalledTimes(1)
    dist.dispose()
    reg.dispose()
  })

  it('wires kinetic_corridors.json C2 splines & hydrates scooters/boats in KineticCorridors', async () => {
    const atlas = makeAtlasTexture()
    const reg = new SharedGlbAssetRegistry({
      loadTexture: async () => atlas,
      loadGltfScene: async (url) => {
        const root = new THREE.Group()
        if (url.includes('vehicle_mountain_scooter')) {
          const wf = makeFakeGlbMesh('WheelFront')
          wf.position.set(0, 0.273, 0.64)
          const wr = makeFakeGlbMesh('WheelRear')
          wr.position.set(0, 0.273, -0.62)
          const fork = makeFakeGlbMesh('SteeringFork')
          const seat = new THREE.Object3D()
          seat.name = 'RiderSeatSocket'
          seat.position.set(0, 0.84, -0.18)
          root.add(wf, wr, fork, seat)
        } else {
          const flag = makeFakeGlbMesh('FlagPivot')
          flag.position.set(0, 2.5, -5.0)
          root.add(makeFakeGlbMesh('HullMesh'), flag)
        }
        return root
      },
    })

    const world = createNaHangWorldModel()
    const kinetic = createNaHangKineticCorridors({ world, glbRegistry: reg })
    expect(Array.isArray(kinetic.group.userData.__kineticCorridorsManifest)).toBe(true)
    expect((kinetic.group.userData.__kineticCorridorsManifest as unknown[]).length).toBe(4)

    await flushMicrotasks()
    kinetic.update(0.016, 1.0)
    const wheel = kinetic.group.getObjectByName('WheelFront')
    expect(wheel).toBeDefined()
    expect(wheel!.children.length).toBeGreaterThan(0)
    kinetic.dispose()
    reg.dispose()
  })

  it('createGhibliGouacheMaterial supports usePackedAttrs option cleanly', () => {
    const atlas = makeAtlasTexture()
    const m = createGhibliGouacheMaterial({
      color: 0xffffff,
      map: atlas,
      usePackedAttrs: true,
    })
    expect(m.defines?.USE_GHIBLI_PACKED_ATTRS).toBe(1)
    expect(m.customProgramCacheKey()).toContain('ghibli_gouache_v6_')
    m.dispose()
    atlas.dispose()
  })
})
