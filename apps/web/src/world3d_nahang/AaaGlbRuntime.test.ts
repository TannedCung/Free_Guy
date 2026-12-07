import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import {
  getAaaClips,
  isAaaGltf,
  isAaaPbrMaterial,
  type GltfLike,
} from './AaaGlbRuntime'
import { createGhibliShaderUniforms } from './GhibliMaterials'
import { extractPrototypeGeometryAndSocketsFromGltf } from './SharedGhibliDetailKit'
import {
  disposeHydratedGlbClone,
  getHydratedCloneAnimationController,
  hydrateAaaLandmarkGroup,
  SharedGlbAssetRegistry,
} from './SharedGlbAssetRegistry'
import { AAA_CAST_GLB_BY_PERSONA_ID, resolveAaaCastGlbUrl } from './AgentAvatar3D'

function makeTex(r: number, g: number, b: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat)
  t.needsUpdate = true
  return t
}

function makeFakeAaaGltf(opts?: {
  withClips?: boolean
  withWebpExtensionOnly?: boolean
  multiMaterial?: boolean
}): GltfLike {
  const scene = new THREE.Group()
  scene.name = 'Scene'

  const baseTex = makeTex(200, 140, 90)
  const normalTex = makeTex(128, 128, 255)
  const ormTex = makeTex(255, 180, 220)
  const mat1 = new THREE.MeshStandardMaterial({
    name: 'Mat_CopperStill',
    map: baseTex,
    normalMap: normalTex,
    roughnessMap: ormTex,
    metalnessMap: ormTex,
    roughness: 0.3,
    metalness: 0.94,
  })
  const mesh1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat1)
  mesh1.name = 'CopperStill_Game'
  scene.add(mesh1)

  if (opts?.multiMaterial) {
    const leafTex = makeTex(90, 175, 70)
    const mat2 = new THREE.MeshStandardMaterial({
      name: 'Mat_WillowLeaves',
      map: leafTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1.0,
    })
    const mesh2 = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat2)
    mesh2.name = 'CanopyLeaves_Game'
    scene.add(mesh2)
  }

  const wire0 = new THREE.Object3D()
  wire0.name = 'WireSocket_0'
  wire0.position.set(0.5, 6.2, 0.1)
  scene.add(wire0)

  const clips: THREE.AnimationClip[] = opts?.withClips
    ? [
        new THREE.AnimationClip('Idle_Alive', 2.0, [
          new THREE.VectorKeyframeTrack('CopperStill_Game.position', [0, 1, 2], [0, 0, 0, 0, 0.2, 0, 0, 0, 0]),
        ]),
        new THREE.AnimationClip('Walk_Natural', 1.0, [
          new THREE.VectorKeyframeTrack('CopperStill_Game.position', [0, 0.5, 1], [0, 0, 0, 0, 0.5, 0, 0, 0, 0]),
        ]),
      ]
    : []

  if (opts?.withWebpExtensionOnly) {
    return {
      scene,
      animations: clips,
      parser: { json: { extensionsUsed: ['EXT_texture_webp'] } },
    }
  }

  scene.userData.fg_aaa = true
  return {
    scene,
    animations: clips,
    asset: { extras: { fg_aaa: true } },
  }
}

describe('AaaGlbRuntime & Track 3 PBR-Preserving Hydration', () => {
  it('detects AAA GLBs via extras.fg_aaa or EXT_texture_webp without hijacking legacy GLBs', () => {
    const aaaByExtras = makeFakeAaaGltf()
    const aaaByWebp = makeFakeAaaGltf({ withWebpExtensionOnly: true })
    const legacyScene = new THREE.Group()
    legacyScene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()))

    expect(isAaaGltf(aaaByExtras)).toBe(true)
    expect(isAaaGltf(aaaByWebp)).toBe(true)
    expect(isAaaGltf({ scene: legacyScene })).toBe(false)
    expect(isAaaGltf(legacyScene)).toBe(false)
  })

  it('preserves baked PBR textures, roughness/metalness, and animation clips in SharedGlbAssetRegistry', async () => {
    const gltf = makeFakeAaaGltf({ withClips: true, multiMaterial: true })
    const origMat = (gltf.scene.getObjectByName('CopperStill_Game') as THREE.Mesh)
      .material as THREE.MeshStandardMaterial
    const origMap = origMat.map
    const origNormal = origMat.normalMap
    const loadTextureSpy = vi.fn(async () => makeTex(10, 20, 30))

    const reg = new SharedGlbAssetRegistry({
      sharedUniforms: createGhibliShaderUniforms(),
      allowInJsdom: true,
      loadTexture: loadTextureSpy,
      loadGltfScene: async () => gltf,
    })

    const clone = await reg.hydratePrototypeClone('ruou_men_la_distillery.glb')
    expect(clone).not.toBeNull()
    expect(clone!.userData.__fgAaaPrototype).toBe(true)
    // AAA path does not block on KazuoOgaPaletteAtlas
    expect(loadTextureSpy).not.toHaveBeenCalled()

    const clonedMesh = clone!.getObjectByName('CopperStill_Game') as THREE.Mesh
    const mat = clonedMesh.material as THREE.MeshStandardMaterial
    expect(isAaaPbrMaterial(mat)).toBe(true)
    expect(mat.map).toBe(origMap)
    expect(mat.normalMap).toBe(origNormal)
    expect(mat.metalness).toBeCloseTo(0.94, 4)
    expect(mat.roughness).toBeCloseTo(0.3, 4)
    expect(mat.fog).toBe(false)

    // MASK foliage material must not enter transparent sort pass
    const leafMat = (clone!.getObjectByName('CanopyLeaves_Game') as THREE.Mesh)
      .material as THREE.MeshStandardMaterial
    expect(leafMat.alphaTest).toBeCloseTo(0.42, 4)
    expect(leafMat.transparent).toBe(false)
    expect(leafMat.side).toBe(THREE.DoubleSide)

    // Animation clips survive clone via WeakMap side-table
    expect(getAaaClips(clone).map((c) => c.name)).toEqual(['Idle_Alive', 'Walk_Natural'])

    disposeHydratedGlbClone(clone)
    reg.dispose()
  })

  it('preserves multi-material PBR groups & wire sockets in SharedGhibliDetailKit extraction', () => {
    const gltf = makeFakeAaaGltf({ multiMaterial: true })
    const res = extractPrototypeGeometryAndSocketsFromGltf(
      gltf as unknown as GLTF,
      createGhibliShaderUniforms()
    )
    expect(res.geometry).not.toBeNull()
    expect(res.materials).toHaveLength(2)
    expect(res.geometry!.groups).toHaveLength(2)
    expect(res.textures && res.textures.length).toBeGreaterThanOrEqual(3)
    expect(res.wireSocketsXYZ).toEqual([0.5, 6.2, 0.1])
    res.geometry?.dispose()
    res.materials?.forEach((m) => m.dispose())
    res.textures?.forEach((t) => t.dispose())
  })

  it('hydrates landmarks cleanly, hides procedural children, drives animations, and skips non-AAA', async () => {
    const gltf = makeFakeAaaGltf({ withClips: true })
    const reg = new SharedGlbAssetRegistry({
      sharedUniforms: createGhibliShaderUniforms(),
      allowInJsdom: true,
      loadGltfScene: async () => gltf,
    })

    const root = new THREE.Group()
    const procBody = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial())
    procBody.name = 'ProceduralHouse'
    const socket = new THREE.Object3D()
    socket.name = 'doorwaySocket'
    root.add(procBody, socket)

    const clone = await hydrateAaaLandmarkGroup(root, 'tay_stilt_house_terracotta.glb', {
      registry: reg,
      autoPlayMotion: 'idle',
    })
    expect(clone).not.toBeNull()
    expect(procBody.visible).toBe(false)
    expect(socket.visible).toBe(true)
    expect(reg.getActiveAnimationCount()).toBe(1)

    const ctrl = getHydratedCloneAnimationController(clone)
    expect(ctrl?.activeClipName).toBe('Idle_Alive')
    reg.updateAnimations(0.5)
    expect(ctrl?.setMotionState('move', 0)).toBe(true)
    expect(ctrl?.activeClipName).toBe('Walk_Natural')

    disposeHydratedGlbClone(clone)
    expect(reg.getActiveAnimationCount()).toBe(0)
    reg.dispose()
  })

  it('maps all 16 Na Hang persona IDs to their locked AAA cast GLBs', () => {
    expect(Object.keys(AAA_CAST_GLB_BY_PERSONA_ID).length).toBeGreaterThanOrEqual(16)
    expect(resolveAaaCastGlbUrl('nahang_tay_weaver', '/ghibli-kit')).toBe(
      '/ghibli-kit/nahang_tay_weaver.glb'
    )
    expect(resolveAaaCastGlbUrl('sim_archetype_blacksmith', '/ghibli-kit/')).toBe(
      '/ghibli-kit/sim_archetype_blacksmith.glb'
    )
    expect(resolveAaaCastGlbUrl('unknown_npc_999', '/ghibli-kit')).toBeNull()
  })
})
