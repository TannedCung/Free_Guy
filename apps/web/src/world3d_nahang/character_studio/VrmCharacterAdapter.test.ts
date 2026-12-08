import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import {
  MToonMaterial,
  MToonMaterialOutlineWidthMode,
  VRMExpressionPresetName,
  VRMHumanBoneName,
  type VRM,
} from '@pixiv/three-vrm'
import {
  RED_DAO_HERO_SPEC,
  VrmCharacterAdapter,
  computeVrmBlinkWeight,
  computeVrmVisemeWeights,
  convertStandardMaterialToGhibliMToon,
  convertStandardMaterialToGlossyCornea,
  createBaHoaFourWayComparisonShowcaseGroup,
  createVrmCharacterAdapter,
  createVrmHeroVerticalSliceShowcaseGroup,
  discoverGlbMorphTargetBindings,
  harmonizeVrmMaterialsForGhibli,
  isEyeMaterial,
  isGlossyCorneaMaterial,
  isMetallicOrnamentMaterial,
  mapGhibliExpressionToVrmWeights,
  normalizeAndGroundSkinnedRoot,
} from './VrmCharacterAdapter'
import type { StudioMotionParams } from './CharacterStudioContracts'
import { createNaHangAgentAvatars } from '../AgentAvatar3D'

function makeMotionParams(overrides?: Partial<StudioMotionParams>): StudioMotionParams {
  return {
    stridePhaseRad: 0.75,
    gaitBlend: 0.85,
    elapsedSec: 1.4,
    dt: 1 / 60,
    gust: 0.35,
    gazeYawRad: 0.28,
    gazePitchRad: 0.08,
    speedMps: 1.35,
    runBlend: 0.1,
    turnRateRadPerSec: 0.15,
    groundSlopeRad: 0.04,
    activityPose: 'locomotion',
    activityPhase: 1.9,
    talkIntensity: 0,
    ...overrides,
  }
}

interface MockVrmBundle {
  gltf: GLTF
  vrm: VRM
  bones: Record<string, THREE.Object3D>
  expressionValues: Map<string, number>
  lookAtState: { yaw: number; pitch: number; autoUpdate: boolean }
  mtoonMat: MToonMaterial
  updateSpy: ReturnType<typeof vi.fn>
  springGravityDir: THREE.Vector3
}

function createMockVrmGltf(): MockVrmBundle {
  const scene = new THREE.Group()
  scene.name = 'mock_vrm_scene'

  const bones: Record<string, THREE.Object3D> = {}
  const boneNames: VRMHumanBoneName[] = [
    VRMHumanBoneName.Hips,
    VRMHumanBoneName.Spine,
    VRMHumanBoneName.Chest,
    VRMHumanBoneName.UpperChest,
    VRMHumanBoneName.Neck,
    VRMHumanBoneName.Head,
    VRMHumanBoneName.LeftShoulder,
    VRMHumanBoneName.LeftUpperArm,
    VRMHumanBoneName.LeftLowerArm,
    VRMHumanBoneName.LeftHand,
    VRMHumanBoneName.RightShoulder,
    VRMHumanBoneName.RightUpperArm,
    VRMHumanBoneName.RightLowerArm,
    VRMHumanBoneName.RightHand,
    VRMHumanBoneName.LeftUpperLeg,
    VRMHumanBoneName.LeftLowerLeg,
    VRMHumanBoneName.LeftFoot,
    VRMHumanBoneName.RightUpperLeg,
    VRMHumanBoneName.RightLowerLeg,
    VRMHumanBoneName.RightFoot,
  ]
  for (const name of boneNames) {
    const node = new THREE.Object3D()
    node.name = `norm_${name}`
    bones[name] = node
    scene.add(node)
  }
  bones[VRMHumanBoneName.Hips].position.set(0, 0.9, 0)

  // Real SkinnedMesh spanning y = 0.05..1.65 (height = 1.60m, lifted +0.05m to test grounding!)
  const geo = new THREE.BoxGeometry(0.45, 1.6, 0.28)
  geo.translate(0, 0.85, 0)
  const posCount = geo.attributes.position.count
  const skinIndices = new Uint16Array(posCount * 4)
  const skinWeights = new Float32Array(posCount * 4)
  for (let i = 0; i < posCount; i++) {
    skinWeights[i * 4] = 1
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4))

  const mtoonMat = new MToonMaterial({
    shadingToonyFactor: 0.95,
    shadingShiftFactor: 0.25,
    giEqualizationFactor: 0.1,
    fog: true,
  })

  const rootBone = new THREE.Bone()
  const skeleton = new THREE.Skeleton([rootBone])
  const skinned = new THREE.SkinnedMesh(geo, mtoonMat)
  skinned.add(rootBone)
  skinned.bind(skeleton)
  scene.add(skinned)

  const expressionValues = new Map<string, number>()
  const lookAtState = { yaw: 0, pitch: 0, autoUpdate: true }
  const springGravityDir = new THREE.Vector3(0, -1, 0)
  const updateSpy = vi.fn()

  const vrm = {
    scene,
    meta: { metaVersion: '1' },
    materials: [mtoonMat],
    humanoid: {
      getNormalizedBoneNode: (name: VRMHumanBoneName) => bones[name] ?? null,
    },
    expressionManager: {
      setValue: (name: string, weight: number) => {
        expressionValues.set(name, weight)
      },
      getValue: (name: string) => expressionValues.get(name) ?? 0,
    },
    lookAt: lookAtState,
    springBoneManager: {
      joints: new Set([
        {
          settings: {
            gravityDir: springGravityDir,
            gravityPower: 1.0,
          },
        },
      ]),
    },
    update: updateSpy,
  } as unknown as VRM

  const gltf = {
    scene,
    scenes: [scene],
    animations: [],
    cameras: [],
    asset: { version: '2.0' },
    parser: {},
    userData: { vrm },
  } as unknown as GLTF

  return {
    gltf,
    vrm,
    bones,
    expressionValues,
    lookAtState,
    mtoonMat,
    updateSpy,
    springGravityDir,
  }
}

function createMockRiggedGlb(): { gltf: GLTF; mat: THREE.MeshStandardMaterial; headBone: THREE.Bone } {
  const scene = new THREE.Group()
  const hips = new THREE.Bone()
  hips.name = 'mixamorig:Hips'
  const spine = new THREE.Bone()
  spine.name = 'mixamorig:Spine'
  const headBone = new THREE.Bone()
  headBone.name = 'mixamorig:Head'
  const rightArm = new THREE.Bone()
  rightArm.name = 'mixamorig:RightArm'
  hips.add(spine)
  spine.add(headBone, rightArm)

  const geo = new THREE.BoxGeometry(0.4, 1.5, 0.25)
  geo.translate(0, 0.75, 0)
  const posCount = geo.attributes.position.count
  const skinIndices = new Uint16Array(posCount * 4)
  const skinWeights = new Float32Array(posCount * 4)
  for (let i = 0; i < posCount; i++) skinWeights[i * 4] = 1
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4))

  const mat = new THREE.MeshStandardMaterial({
    color: '#c83430',
    roughness: 0.2,
    metalness: 0.35,
    fog: true,
  })
  const skinned = new THREE.SkinnedMesh(geo, mat)
  skinned.add(hips)
  skinned.bind(new THREE.Skeleton([hips, spine, headBone, rightArm]))
  scene.add(skinned)

  const gltf = {
    scene,
    scenes: [scene],
    animations: [],
    cameras: [],
    asset: { version: '2.0' },
    parser: {},
    userData: {},
  } as unknown as GLTF

  return { gltf, mat, headBone }
}

describe('VrmCharacterAdapter — pure expression, viseme, blink & material helpers', () => {
  it('computes zero visemes when silent and bounded active aa/ih/ou visemes when speaking', () => {
    const silent = computeVrmVisemeWeights(0, 2.5, 101)
    expect(silent).toEqual({ aa: 0, ih: 0, ou: 0 })

    let maxAa = 0
    let maxIh = 0
    let maxOu = 0
    for (let i = 0; i < 40; i++) {
      const w = computeVrmVisemeWeights(0.85, i * 0.08, 101)
      expect(w.aa).toBeGreaterThanOrEqual(0)
      expect(w.aa).toBeLessThanOrEqual(1)
      expect(w.ih).toBeGreaterThanOrEqual(0)
      expect(w.ih).toBeLessThanOrEqual(1)
      expect(w.ou).toBeGreaterThanOrEqual(0)
      expect(w.ou).toBeLessThanOrEqual(1)
      maxAa = Math.max(maxAa, w.aa)
      maxIh = Math.max(maxIh, w.ih)
      maxOu = Math.max(maxOu, w.ou)
    }
    expect(maxAa).toBeGreaterThan(0.25)
    expect(maxIh).toBeGreaterThan(0.15)
    expect(maxOu).toBeGreaterThan(0.15)
  })

  it('produces naturalistic periodic blinks strictly within [0, 1]', () => {
    let maxBlink = 0
    let zeroCount = 0
    for (let i = 0; i < 300; i++) {
      const b = computeVrmBlinkWeight(i * 0.025, 202)
      expect(b).toBeGreaterThanOrEqual(0)
      expect(b).toBeLessThanOrEqual(1)
      maxBlink = Math.max(maxBlink, b)
      if (b === 0) zeroCount++
    }
    expect(maxBlink).toBeGreaterThan(0.75)
    expect(zeroCount).toBeGreaterThan(200)
  })

  it('maps all 4 Ghibli facial expressions cleanly to VRM preset weights and boosts waving warmth', () => {
    const warm = mapGhibliExpressionToVrmWeights('warm_smile', 'locomotion', 0)
    const cheerful = mapGhibliExpressionToVrmWeights('cheerful', 'locomotion', 0)
    const focused = mapGhibliExpressionToVrmWeights('focused', 'locomotion', 0)
    const serene = mapGhibliExpressionToVrmWeights('serene', 'locomotion', 0)
    const waving = mapGhibliExpressionToVrmWeights('warm_smile', 'waving', 0)
    const talking = mapGhibliExpressionToVrmWeights('cheerful', 'conversing', 0.9)

    expect(cheerful.happy ?? 0).toBeGreaterThan(warm.happy ?? 0)
    expect(focused.neutral ?? 0).toBeGreaterThan(0.5)
    expect(serene.relaxed ?? 0).toBeGreaterThan(0.6)
    expect(waving.happy ?? 0).toBeGreaterThan(warm.happy ?? 0)
    // Speech moderates happy weight slightly so aa/ih/ou mouth visemes remain crisp
    expect(talking.happy ?? 0).toBeLessThan(0.92)
  })

  it('harmonizes both MToonMaterial and PBR MeshStandardMaterial for Na Hang gouache lighting', () => {
    const { gltf, vrm, mtoonMat } = createMockVrmGltf()
    const report = harmonizeVrmMaterialsForGhibli(gltf.scene, vrm)
    expect(report.mtoonTuned).toBe(1)
    expect(report.skinnedMeshes).toBe(1)
    expect(mtoonMat.fog).toBe(false)
    expect(mtoonMat.shadingToonyFactor).toBeGreaterThanOrEqual(0.34)
    expect(mtoonMat.shadingToonyFactor).toBeLessThanOrEqual(0.66)
    expect(mtoonMat.giEqualizationFactor).toBeGreaterThanOrEqual(0.55)

    const { gltf: glbGltf, mat: pbrMat } = createMockRiggedGlb()
    const pbrReport = harmonizeVrmMaterialsForGhibli(glbGltf.scene, null, {
      upgradeSkinnedGlbToMToon: false,
    })
    expect(pbrReport.pbrTuned).toBe(1)
    expect(pbrReport.mtoonUpgraded).toBe(0)
    expect(pbrReport.skinnedMeshes).toBe(1)
    expect(pbrMat.fog).toBe(false)
    expect(pbrMat.roughness).toBeGreaterThanOrEqual(0.74)
    expect(pbrMat.metalness).toBeLessThanOrEqual(0.08)

    // Default skinned_glb harmonization upgrades MeshStandardMaterial -> MToonMaterial preserving textures!
    const { gltf: mtoonGlbGltf, mat: srcStdMat } = createMockRiggedGlb()
    const dummyMap = new THREE.DataTexture(new Uint8Array([200, 120, 90, 255]), 1, 1)
    srcStdMat.map = dummyMap
    const upgradeReport = harmonizeVrmMaterialsForGhibli(mtoonGlbGltf.scene, null)
    expect(upgradeReport.mtoonUpgraded).toBe(1)
    expect(upgradeReport.skinnedMeshes).toBe(1)
    const skinnedMesh = mtoonGlbGltf.scene.children[0] as THREE.SkinnedMesh
    expect(skinnedMesh.material).toBeInstanceOf(MToonMaterial)
    const upgradedMat = skinnedMesh.material as MToonMaterial
    expect(upgradedMat.map).toBe(dummyMap)
    expect(upgradedMat.shadeMultiplyTexture).toBe(dummyMap)
    expect(upgradedMat.fog).toBe(false)
    expect(upgradedMat.shadingToonyFactor).toBeCloseTo(0.56, 2)
    expect(upgradedMat.shadingShiftFactor).toBeCloseTo(-0.12, 2)
    expect(upgradedMat.giEqualizationFactor).toBeCloseTo(0.88, 2)
    dummyMap.dispose()
    upgradedMat.dispose()
  })

  it('converts MeshStandardMaterial to Ghibli MToonMaterial preserving normalMap and opacity', () => {
    const mapTex = new THREE.DataTexture(new Uint8Array([180, 140, 110, 255]), 1, 1)
    const normTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)
    const src = new THREE.MeshStandardMaterial({
      name: 'ba_hoa_tunic',
      color: '#2c3856',
      map: mapTex,
      normalMap: normTex,
      transparent: true,
      alphaTest: 0.4,
    })
    const mtoon = convertStandardMaterialToGhibliMToon(src)
    expect(mtoon.map).toBe(mapTex)
    expect(mtoon.shadeMultiplyTexture).toBe(mapTex)
    expect(mtoon.normalMap).toBe(normTex)
    expect(mtoon.transparent).toBe(true)
    expect(mtoon.alphaTest).toBeCloseTo(0.4, 2)
    expect(mtoon.fog).toBe(false)
    expect(mtoon.giEqualizationFactor).toBeGreaterThanOrEqual(0.85)
    expect(mtoon.outlineWidthMode).toBe(MToonMaterialOutlineWidthMode.WorldCoordinates)
    expect(mtoon.outlineWidthFactor).toBeCloseTo(0.0013, 4)
    expect(mtoon.outlineLightingMixFactor).toBeCloseTo(0.65, 2)
    src.dispose()
    mtoon.dispose()
    mapTex.dispose()
    normTex.dispose()
  })

  it('preserves metallic silver clasps as PBR while converting skin/cloth/eyes to per-material MToon with selective outlines', () => {
    const root = new THREE.Group()
    const hips = new THREE.Bone()
    hips.name = 'hips'
    const geo = new THREE.BoxGeometry(0.4, 1.5, 0.25)
    geo.clearGroups()
    geo.addGroup(0, 12, 0)
    geo.addGroup(12, 12, 1)
    geo.addGroup(24, 6, 2)
    geo.addGroup(30, 6, 3)
    const posCount = geo.attributes.position.count
    const skinIdx = new Uint16Array(posCount * 4)
    const skinW = new Float32Array(posCount * 4)
    for (let i = 0; i < posCount; i++) skinW[i * 4] = 1
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4))
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4))

    const skinMat = new THREE.MeshStandardMaterial({ name: 'Mat_FaceSkin', color: '#f0cbb0' })
    const indigoMat = new THREE.MeshStandardMaterial({ name: 'Mat_IndigoCloth', color: '#24304a' })
    const eyeMat = new THREE.MeshStandardMaterial({ name: 'Mat_Eyes', color: '#ffffff' })
    const hairMat = new THREE.MeshStandardMaterial({ name: 'Mat_Hair', color: '#3b3332' })
    const silverMat = new THREE.MeshStandardMaterial({
      name: 'Mat_SilverClasps',
      color: '#e5e7ec',
      metalness: 0.88,
      roughness: 0.26,
    })

    expect(isMetallicOrnamentMaterial(silverMat)).toBe(true)
    expect(isMetallicOrnamentMaterial(indigoMat)).toBe(false)
    expect(isEyeMaterial(eyeMat)).toBe(true)

    const mesh = new THREE.SkinnedMesh(geo, [skinMat, indigoMat, eyeMat, hairMat, silverMat])
    mesh.name = 'BaHoa_Studio'
    mesh.add(hips)
    mesh.bind(new THREE.Skeleton([hips]))
    mesh.morphTargetDictionary = { blink: 0 }
    mesh.morphTargetInfluences = [0]
    root.add(mesh)

    const report = harmonizeVrmMaterialsForGhibli(root, null)
    expect(report.mtoonUpgraded).toBe(4)
    expect(report.metallicPreserved).toBe(1)
    expect(report.outlineMeshesCreated).toBe(1)

    const mats = mesh.material as THREE.Material[]
    // Face skin: luminous Studio Ghibli softness & ZERO black ink outline (point-light safe!)
    expect(mats[0]).toBeInstanceOf(MToonMaterial)
    expect((mats[0] as MToonMaterial).shadingToonyFactor).toBeCloseTo(0.42, 2)
    expect((mats[0] as MToonMaterial).giEqualizationFactor).toBeCloseTo(0.72, 2)
    expect((mats[0] as MToonMaterial).outlineWidthMode).toBe(MToonMaterialOutlineWidthMode.None)
    expect((mats[0] as MToonMaterial).outlineWidthFactor).toBe(0)
    // Indigo cloth: soft painterly indigo-sepia cel contour (0.0013m)
    expect(mats[1]).toBeInstanceOf(MToonMaterial)
    expect((mats[1] as MToonMaterial).outlineWidthMode).toBe(
      MToonMaterialOutlineWidthMode.WorldCoordinates,
    )
    expect((mats[1] as MToonMaterial).outlineWidthFactor).toBeCloseTo(0.0013, 4)
    expect((mats[1] as MToonMaterial).giEqualizationFactor).toBeGreaterThanOrEqual(0.9)
    // Eyes & Hair upgraded to luminous MToon WITHOUT creepy dark ink outlines
    expect(mats[2]).toBeInstanceOf(MToonMaterial)
    expect((mats[2] as MToonMaterial).outlineWidthMode).toBe(MToonMaterialOutlineWidthMode.None)
    expect(mats[3]).toBeInstanceOf(MToonMaterial)
    expect((mats[3] as MToonMaterial).outlineWidthMode).toBe(MToonMaterialOutlineWidthMode.None)
    // Silver clasps preserved as reflective PBR MeshStandardMaterial!
    expect(mats[4]).toBe(silverMat)
    expect(silverMat.metalness).toBeGreaterThanOrEqual(0.85)
    expect(silverMat.roughness).toBeLessThanOrEqual(0.32)

    // Paired back-face outline SkinnedMesh shares exact morphTargetInfluences & ONLY outlines cloth (skips skin/eye/hair/silver)
    const outlineMesh = root.children.find((c) => c.userData?.__ghibliMToonOutline) as
      | THREE.SkinnedMesh
      | undefined
    expect(outlineMesh).toBeDefined()
    expect(outlineMesh!.morphTargetInfluences).toBe(mesh.morphTargetInfluences)
    const outlineSlots = outlineMesh!.material as THREE.Material[]
    expect(outlineSlots[0].visible).toBe(false)
    expect((outlineSlots[1] as MToonMaterial).isOutline).toBe(true)
    expect(outlineSlots[2].visible).toBe(false)
    expect(outlineSlots[3].visible).toBe(false)
    expect(outlineSlots[4].visible).toBe(false)

    geo.dispose()
    for (const m of mats) m.dispose()
    for (const m of outlineSlots) m.dispose()
  })

  it('preserves glossy cornea materials as MeshPhysicalMaterial with clearcoat and skips outlines, plus preserves baked normalMap & aoMap on MToon', () => {
    const root = new THREE.Group()
    const normalTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)
    const aoTex = new THREE.DataTexture(new Uint8Array([210, 210, 210, 255]), 1, 1)

    const clothMat = new THREE.MeshStandardMaterial({
      name: 'Mat_IndigoCloth',
      color: '#202b47',
      normalMap: normalTex,
      normalScale: new THREE.Vector2(0.8, 0.8),
      aoMap: aoTex,
      aoMapIntensity: 0.92,
    })
    const corneaMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Cornea',
      color: '#ffffff',
      transparent: true,
      opacity: 0.18,
      roughness: 0.04,
      metalness: 0.0,
    })
    const glassMat = new THREE.MeshStandardMaterial({
      name: 'Eye_GlassShell',
      transparent: true,
      opacity: 0.25,
    })
    const glassesWireMat = new THREE.MeshStandardMaterial({
      name: 'Mat_GlassesWire',
      color: '#a88c58',
      metalness: 0.85,
      roughness: 0.28,
    })
    const glassesLensMat = new THREE.MeshStandardMaterial({
      name: 'Mat_GlassesLens',
      transparent: true,
      opacity: 0.14,
    })

    expect(isGlossyCorneaMaterial(corneaMat)).toBe(true)
    expect(isGlossyCorneaMaterial(glassMat)).toBe(true)
    expect(isGlossyCorneaMaterial(glassesLensMat)).toBe(true)
    expect(isGlossyCorneaMaterial(glassesWireMat)).toBe(false)
    expect(isMetallicOrnamentMaterial(glassesWireMat)).toBe(true)
    expect(isGlossyCorneaMaterial(clothMat)).toBe(false)

    const directCornea = convertStandardMaterialToGlossyCornea(corneaMat, { disableFog: true })
    expect(directCornea).toBeInstanceOf(THREE.MeshPhysicalMaterial)
    expect(directCornea.clearcoat).toBe(1.0)
    expect(directCornea.clearcoatRoughness).toBeLessThanOrEqual(0.05)
    expect(directCornea.transparent).toBe(true)
    expect(directCornea.depthWrite).toBe(false)
    expect(directCornea.fog).toBe(false)

    const hips = new THREE.Bone()
    hips.name = 'hips'
    const geo = new THREE.BoxGeometry(0.4, 1.4, 0.3)
    const posCount = geo.attributes.position.count
    const skinIdx = new Uint16Array(posCount * 4)
    const skinW = new Float32Array(posCount * 4)
    for (let i = 0; i < posCount; i++) skinW[i * 4] = 1
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4))
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4))

    const mesh = new THREE.SkinnedMesh(geo, [clothMat, corneaMat])
    mesh.add(hips)
    mesh.bind(new THREE.Skeleton([hips]))
    root.add(mesh)

    const report = harmonizeVrmMaterialsForGhibli(root, null, {
      upgradeSkinnedGlbToMToon: true,
      enableOutlines: true,
      disableFog: true,
    })

    expect(report.mtoonUpgraded).toBe(1)
    expect(report.corneaPreserved).toBe(1)
    expect(report.outlineMeshesCreated).toBe(1)

    const mats = mesh.material as THREE.Material[]
    expect(mats[0]).toBeInstanceOf(MToonMaterial)
    const mtoonCloth = mats[0] as MToonMaterial
    expect(mtoonCloth.normalMap).toBe(normalTex)
    expect(mtoonCloth.normalScale.x).toBeGreaterThanOrEqual(1.0)
    expect(mtoonCloth.normalScale.y).toBeGreaterThanOrEqual(1.0)
    expect(mtoonCloth.userData.sourceAoMap).toBe(aoTex)
    expect(mtoonCloth.userData.aoMapIntensity).toBeCloseTo(0.92, 2)

    expect(mats[1]).toBeInstanceOf(THREE.MeshPhysicalMaterial)
    const physicalCornea = mats[1] as THREE.MeshPhysicalMaterial
    expect(physicalCornea.clearcoat).toBe(1.0)
    expect(physicalCornea.fog).toBe(false)

    // Cornea slot must be hidden in the paired back-face ink outline mesh
    const outlineMesh = root.children.find((c) => c.userData.__ghibliMToonOutline === true) as
      | THREE.Mesh
      | undefined
    expect(outlineMesh).toBeDefined()
    const outlineSlots = outlineMesh!.material as THREE.Material[]
    expect(outlineSlots[0]).toBeInstanceOf(MToonMaterial)
    expect(outlineSlots[1].visible).toBe(false)

    directCornea.dispose()
    glassMat.dispose()
    glassesWireMat.dispose()
    glassesLensMat.dispose()
    normalTex.dispose()
    aoTex.dispose()
    geo.dispose()
    for (const m of mats) m.dispose()
    for (const m of outlineSlots) m.dispose()
  })

  it('normalizes height and seats lowest vertex flush at y = 0.000m', () => {
    const { gltf } = createMockVrmGltf()
    const res = normalizeAndGroundSkinnedRoot(gltf.scene, 2.2)
    expect(res.scale).toBeCloseTo(2.2 / 1.6, 2)
    const box = new THREE.Box3().setFromObject(gltf.scene)
    expect(box.min.y).toBeCloseTo(0, 2)
    expect(box.max.y - box.min.y).toBeCloseTo(2.2, 2)
  })
})

describe('VrmCharacterAdapter — runtime hydration, signal mapping & procedural fallback', () => {
  it('stays in procedural_fallback when assetUrl is omitted and drives procedural rig safely', async () => {
    const adapter = createVrmCharacterAdapter({
      spec: RED_DAO_HERO_SPEC,
      assetUrl: null,
    })
    const mode = await adapter.readyPromise
    expect(mode).toBe('procedural_fallback')
    expect(adapter.mode).toBe('procedural_fallback')
    expect(adapter.proceduralRig.bodyGroup.visible).toBe(true)

    expect(() => adapter.update(makeMotionParams())).not.toThrow()
    adapter.dispose()
  })

  it('falls back cleanly to procedural rig when asset loading rejects', async () => {
    const onModeChange = vi.fn()
    const adapter = createVrmCharacterAdapter({
      spec: RED_DAO_HERO_SPEC,
      assetUrl: '/vrm/missing.vrm',
      loadGltf: () => Promise.reject(new Error('404 Not Found')),
      onModeChange,
    })

    const mode = await adapter.readyPromise
    expect(mode).toBe('procedural_fallback')
    expect(adapter.mode).toBe('procedural_fallback')
    expect(adapter.proceduralRig.bodyGroup.visible).toBe(true)
    expect(onModeChange).toHaveBeenCalledWith(
      'procedural_fallback',
      expect.objectContaining({ error: expect.any(Error) }),
    )

    expect(() => adapter.update(makeMotionParams({ activityPose: 'waving' }))).not.toThrow()
    adapter.dispose()
  })

  it('hydrates a VRM 1.0 asset and maps walk, wave, talk visemes, expressions, blink, gaze & SpringBones', async () => {
    const mock = createMockVrmGltf()
    const onModeChange = vi.fn()

    const adapter = new VrmCharacterAdapter({
      spec: RED_DAO_HERO_SPEC,
      assetUrl: '/vrm/test_hero.vrm',
      expression: 'cheerful',
      loadGltf: async () => mock.gltf,
      onModeChange,
    })

    const mode = await adapter.readyPromise
    expect(mode).toBe('vrm')
    expect(adapter.mode).toBe('vrm')
    expect(adapter.skinnedMeshCount).toBe(1)
    expect(adapter.proceduralRig.bodyGroup.visible).toBe(false)
    expect(mock.lookAtState.autoUpdate).toBe(false)
    expect(onModeChange).toHaveBeenCalledWith('vrm', { url: '/vrm/test_hero.vrm' })

    // 1. Walk pose + gaze + wind gust
    adapter.update(
      makeMotionParams({
        activityPose: 'locomotion',
        gaitBlend: 1.0,
        stridePhaseRad: Math.PI * 0.5,
        gazeYawRad: 0.4,
        gazePitchRad: 0.12,
        gust: 0.8,
        talkIntensity: 0,
        dt: 0.2, // intentionally large dt to verify <= 0.05 clamping for SpringBone stability!
      }),
    )

    expect(mock.updateSpy).toHaveBeenCalledWith(0.05)
    // Arms lowered out of T-pose
    expect(mock.bones[VRMHumanBoneName.LeftUpperArm].rotation.z).toBeLessThan(-0.8)
    expect(mock.bones[VRMHumanBoneName.RightUpperArm].rotation.z).toBeGreaterThan(0.8)
    // Legs swinging in opposite directions
    expect(mock.bones[VRMHumanBoneName.LeftUpperLeg].rotation.x).toBeLessThan(-0.1)
    expect(mock.bones[VRMHumanBoneName.RightUpperLeg].rotation.x).toBeGreaterThan(0.1)
    // Gaze applied to lookAt & head
    expect(mock.lookAtState.yaw).toBeGreaterThan(1)
    expect(mock.bones[VRMHumanBoneName.Head].rotation.y).toBeGreaterThan(0.01)
    // Wind gust deflected SpringBone gravityDir away from pure (0, -1, 0)
    expect(Math.abs(mock.springGravityDir.x)).toBeGreaterThan(0.05)

    // 2. Waving + talking -> raises right arm & drives aa/ih/ou visemes + cheerful happy expression
    for (let i = 0; i < 20; i++) {
      adapter.update(
        makeMotionParams({
          activityPose: 'waving',
          gaitBlend: 0,
          talkIntensity: 0.9,
          elapsedSec: 2.0 + i * 0.03,
          dt: 0.03,
        }),
      )
    }

    expect(mock.bones[VRMHumanBoneName.RightUpperArm].rotation.z).toBeLessThan(0.1)
    expect(mock.expressionValues.get(VRMExpressionPresetName.Happy) ?? 0).toBeGreaterThan(0.4)
    const visemeSum =
      (mock.expressionValues.get(VRMExpressionPresetName.Aa) ?? 0) +
      (mock.expressionValues.get(VRMExpressionPresetName.Ih) ?? 0) +
      (mock.expressionValues.get(VRMExpressionPresetName.Ou) ?? 0)
    expect(visemeSum).toBeGreaterThan(0.2)

    adapter.dispose()
    expect(adapter.isDisposed()).toBe(true)
    expect(adapter.vrm).toBeNull()
  })

  it('hydrates a plain rigged .glb SkinnedMesh with MToon upgrade, Blender rest quaternions & morph-target expressions/visemes', async () => {
    const { gltf, headBone } = createMockRiggedGlb()
    // Simulate a Blender-exported 180°-flipped thigh rest quaternion (bone +Y pointing down)
    const skinned = gltf.scene.children[0] as THREE.SkinnedMesh
    const flippedLeg = new THREE.Bone()
    flippedLeg.name = 'leftUpperLeg'
    flippedLeg.quaternion.set(1, 0, 0, 0)
    skinned.children[0].add(flippedLeg)

    // Attach case-insensitive glTF morph targets matching Blender shape keys
    skinned.morphTargetDictionary = {
      Blink: 0,
      HAPPY: 1,
      aa: 2,
      ih: 3,
      OU: 4,
    }
    skinned.morphTargetInfluences = [0, 0, 0, 0, 0]

    expect(discoverGlbMorphTargetBindings(gltf.scene)).toHaveLength(5)

    const adapter = createVrmCharacterAdapter({
      spec: RED_DAO_HERO_SPEC,
      assetUrl: '/vrm/rigged_villager.glb',
      expression: 'cheerful',
      loadGltf: async () => gltf,
    })

    const mode = await adapter.readyPromise
    expect(mode).toBe('skinned_glb')
    expect(adapter.skinnedMeshCount).toBe(1)
    expect(adapter.glbMorphTargetCount).toBe(5)
    expect(skinned.material).toBeInstanceOf(MToonMaterial)

    adapter.setBlinkOverride(0.85)
    adapter.update(
      makeMotionParams({
        gazeYawRad: 0.5,
        gaitBlend: 0,
        activityPose: 'waving',
        talkIntensity: 0.9,
        elapsedSec: 1.6,
        dt: 0,
      }),
    )
    expect(headBone.rotation.y).toBeCloseTo(0.21, 2)
    // At gaitBlend = 0, Blender's 180°-flipped leg bone preserves its exact rest quaternion (no leg inversion!)
    expect(Math.abs(flippedLeg.quaternion.x)).toBeGreaterThan(0.99)
    expect(Math.abs(flippedLeg.quaternion.w)).toBeLessThan(0.05)

    // Morph targets driven directly by blink, happy expression, and talk visemes (aa/ih/ou)
    expect(skinned.morphTargetInfluences[0]).toBeCloseTo(0.85, 2)
    expect(skinned.morphTargetInfluences[1]).toBeGreaterThan(0.35)
    const glbVisemeSum =
      skinned.morphTargetInfluences[2] +
      skinned.morphTargetInfluences[3] +
      skinned.morphTargetInfluences[4]
    expect(glbVisemeSum).toBeGreaterThan(0.2)

    adapter.dispose()
  })

  it('drives all 12 VRM morph targets, eye gaze bones, finger curl & secondary cloth springs on 55-bone skinned_glb', async () => {
    const { gltf } = createMockRiggedGlb()
    const skinned = gltf.scene.children[0] as THREE.SkinnedMesh
    const hips = skinned.children[0]

    const leftEye = new THREE.Bone()
    leftEye.name = 'leftEye'
    const rightEye = new THREE.Bone()
    rightEye.name = 'rightEye'
    const leftIndex1 = new THREE.Bone()
    leftIndex1.name = 'leftIndex1'
    const rightIndex1 = new THREE.Bone()
    rightIndex1.name = 'rightIndex1'
    const sashTailL1 = new THREE.Bone()
    sashTailL1.name = 'sashTailL1'
    const tasselR1 = new THREE.Bone()
    tasselR1.name = 'tasselR1'
    const tunicFront1 = new THREE.Bone()
    tunicFront1.name = 'tunicFront1'
    hips.add(leftEye, rightEye, leftIndex1, rightIndex1, sashTailL1, tasselR1, tunicFront1)

    const all12 = [
      'blink',
      'blinkLeft',
      'blinkRight',
      'happy',
      'sad',
      'angry',
      'surprised',
      'aa',
      'ih',
      'ou',
      'ee',
      'oh',
    ]
    const dict: Record<string, number> = {}
    all12.forEach((k, i) => {
      dict[k] = i
    })
    skinned.morphTargetDictionary = dict
    skinned.morphTargetInfluences = new Array<number>(all12.length).fill(0)

    const adapter = createVrmCharacterAdapter({
      spec: RED_DAO_HERO_SPEC,
      assetUrl: '/vrm/ba_hoa_studio_v1.glb',
      expression: 'cheerful',
      loadGltf: async () => gltf,
    })

    const mode = await adapter.readyPromise
    expect(mode).toBe('skinned_glb')
    expect(adapter.glbMorphTargetCount).toBe(12)

    // Verify morph override + live gaze + finger curl + wind-driven secondary springs
    adapter.setMorphOverride(VRMExpressionPresetName.Surprised, 0.72)
    adapter.setMorphOverride(VRMExpressionPresetName.Oh, 0.64)
    for (let i = 0; i < 10; i++) {
      adapter.update(
        makeMotionParams({
          gazeYawRad: 0.45,
          gazePitchRad: 0.15,
          gaitBlend: 0.9,
          stridePhaseRad: Math.PI * 0.5,
          gust: 0.9,
          talkIntensity: 0.85,
          activityPose: 'waving',
          elapsedSec: 1.0 + i * 0.02,
          dt: 0.02,
        }),
      )
    }

    // All 12 morphs wired (overrides + live visemes)
    expect(skinned.morphTargetInfluences[dict.surprised]).toBeCloseTo(0.72, 2)
    expect(skinned.morphTargetInfluences[dict.oh]).toBeCloseTo(0.64, 2)
    const activeVisemeSum =
      skinned.morphTargetInfluences[dict.aa] +
      skinned.morphTargetInfluences[dict.ih] +
      skinned.morphTargetInfluences[dict.ou] +
      skinned.morphTargetInfluences[dict.ee]
    expect(activeVisemeSum).toBeGreaterThan(0.2)

    // Eye gaze bones rotated away from identity
    expect(Math.abs(leftEye.quaternion.y)).toBeGreaterThan(0.02)
    expect(Math.abs(rightEye.quaternion.y)).toBeGreaterThan(0.02)

    // Resting left hand curled more than waving right hand
    expect(Math.abs(leftIndex1.quaternion.z)).toBeGreaterThan(Math.abs(rightIndex1.quaternion.z))

    // Secondary cloth/tassel springs deflected by Na Hang breeze & walk stride
    expect(Math.abs(sashTailL1.quaternion.x)).toBeGreaterThan(0.02)
    expect(Math.abs(tasselR1.quaternion.x)).toBeGreaterThan(0.02)
    expect(Math.abs(tunicFront1.quaternion.x)).toBeGreaterThan(0.01)

    adapter.clearMorphOverrides()
    adapter.dispose()
  })

  it('builds the 4-way Bà Hoa comparison showcase with Raw PBR + MToon slots', async () => {
    const fourWay = createBaHoaFourWayComparisonShowcaseGroup({
      loadGltf: async () => createMockRiggedGlb().gltf,
    })
    const modes = await fourWay.readyPromise
    expect(modes).toEqual(['skinned_glb', 'skinned_glb', 'skinned_glb'])
    fourWay.setShowcasePose('locomotion', 0.4)
    fourWay.update(1 / 60, 2.0)
    fourWay.dispose()
  })

  it('cancels stale async loads if disposed mid-flight', async () => {
    const mock = createMockVrmGltf()
    let resolveLoad!: (g: GLTF) => void
    const pending = new Promise<GLTF>((resolve) => {
      resolveLoad = resolve
    })

    const adapter = createVrmCharacterAdapter({
      spec: RED_DAO_HERO_SPEC,
      assetUrl: '/vrm/slow.vrm',
      loadGltf: () => pending,
    })

    adapter.dispose()
    resolveLoad(mock.gltf)
    const mode = await adapter.readyPromise

    expect(mode).toBe('procedural_fallback')
    expect(adapter.vrm).toBeNull()
    expect(adapter.skinnedRoot).toBeNull()
  })

  it('builds the Phase 1 vertical-slice showcase with side-by-side comparison and VRM hydration', async () => {
    const mock = createMockVrmGltf()
    const showcase = createVrmHeroVerticalSliceShowcaseGroup({
      assetUrl: '/vrm/test_slice.vrm',
      loadGltf: async () => mock.gltf,
    })

    const mode = await showcase.readyPromise
    expect(mode).toBe('vrm')
    expect(showcase.namedNodes.vrmHeroSkinnedCharacter).toBeDefined()
    expect(showcase.namedNodes.proceduralComparisonHero).toBeDefined()

    showcase.setShowcasePose('conversing', 0.85)
    showcase.update(1 / 60, 3.2)
    expect(mock.updateSpy).toHaveBeenCalled()
    showcase.dispose()
  })

  it('wires opt-in VRM hero hydration into AgentAvatar3D without breaking existing 31 personas', async () => {
    const mock = createMockVrmGltf()
    const world = {
      getWalkableHeight: () => 0,
      sampleGroundY: () => 0,
    }
    const avatarSys = createNaHangAgentAvatars({
      world,
      vrmHeroAssetUrl: '/vrm/hero_villager.vrm',
      vrmLoadGltf: async () => mock.gltf,
    })

    expect(avatarSys.avatars.length).toBeGreaterThanOrEqual(8)
    const hero = avatarSys.avatars[0]
    expect(hero.vrmAdapter).toBeTruthy()
    const mode = await hero.vrmAdapter!.readyPromise
    expect(mode).toBe('vrm')
    expect(hero.bodyGroup.visible).toBe(false)
    expect(hero.root.visible).toBe(true)

    avatarSys.update(1 / 30, 1.5, null, null, 0.4)
    expect(mock.updateSpy).toHaveBeenCalled()

    avatarSys.dispose()
    expect(hero.vrmAdapter!.isDisposed()).toBe(true)
  })

  it('plays embedded glTF AnimationMixer clips semantically, supports deterministic seek & preserves baked morph tracks', async () => {
    const { gltf, headBone } = createMockRiggedGlb()
    headBone.name = 'head'
    const skinned = gltf.scene.children[0] as THREE.SkinnedMesh
    skinned.name = 'BaHoa_Body'
    skinned.morphTargetDictionary = { happy: 0, blink: 1, aa: 2 }
    skinned.morphTargetInfluences = [0, 0, 0]

    const qStart = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0))
    const qMidWalk = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.65, 0))
    const qMidGreet = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, -0.4, 0))

    const idleClip = new THREE.AnimationClip('Idle_Alive', 2.0, [
      new THREE.QuaternionKeyframeTrack(
        `${headBone.name}.quaternion`,
        [0, 1.0, 2.0],
        [
          qStart.x,
          qStart.y,
          qStart.z,
          qStart.w,
          qStart.x,
          qStart.y,
          qStart.z,
          qStart.w,
          qStart.x,
          qStart.y,
          qStart.z,
          qStart.w,
        ],
      ),
    ])

    const walkClip = new THREE.AnimationClip('Walk_Natural', 1.2, [
      new THREE.QuaternionKeyframeTrack(
        `${headBone.name}.quaternion`,
        [0, 0.6, 1.2],
        [
          qStart.x,
          qStart.y,
          qStart.z,
          qStart.w,
          qMidWalk.x,
          qMidWalk.y,
          qMidWalk.z,
          qMidWalk.w,
          qStart.x,
          qStart.y,
          qStart.z,
          qStart.w,
        ],
      ),
    ])

    const greetClip = new THREE.AnimationClip('Greet_Wave_Talk', 1.5, [
      new THREE.QuaternionKeyframeTrack(
        `${headBone.name}.quaternion`,
        [0, 0.75, 1.5],
        [
          qStart.x,
          qStart.y,
          qStart.z,
          qStart.w,
          qMidGreet.x,
          qMidGreet.y,
          qMidGreet.z,
          qMidGreet.w,
          qStart.x,
          qStart.y,
          qStart.z,
          qStart.w,
        ],
      ),
      // Embedded morph track driving happy=0.9 & aa=0.75 at t=0.75s
      new THREE.NumberKeyframeTrack(
        'BaHoa_Body.morphTargetInfluences',
        [0, 0.75, 1.5],
        [0, 0, 0, 0.9, 0.1, 0.75, 0, 0, 0],
      ),
    ])

    gltf.animations = [idleClip, walkClip, greetClip]

    const adapter = createVrmCharacterAdapter({
      spec: RED_DAO_HERO_SPEC,
      assetUrl: '/vrm/ba_hoa_aaa_hero.glb',
      expression: 'cheerful',
      loadGltf: async () => gltf,
    })

    const mode = await adapter.readyPromise
    expect(mode).toBe('skinned_glb')
    expect(adapter.embeddedClipNames).toEqual(['Idle_Alive', 'Walk_Natural', 'Greet_Wave_Talk'])
    expect(adapter.activeClipName).toBe('Idle_Alive')

    // 1. Semantic auto-routing: locomotion -> Walk_Natural
    adapter.update(
      makeMotionParams({
        activityPose: 'locomotion',
        gaitBlend: 0.9,
        dt: 1 / 60,
      }),
    )
    expect(adapter.activeClipName).toBe('Walk_Natural')

    // 2. Semantic auto-routing: waving -> Greet_Wave_Talk
    adapter.update(
      makeMotionParams({
        activityPose: 'waving',
        gaitBlend: 0,
        dt: 1 / 60,
      }),
    )
    expect(adapter.activeClipName).toBe('Greet_Wave_Talk')

    // 3. Semantic auto-routing: idle (gaitBlend = 0) -> Idle_Alive
    adapter.update(
      makeMotionParams({
        activityPose: 'locomotion',
        gaitBlend: 0,
        dt: 1 / 60,
      }),
    )
    expect(adapter.activeClipName).toBe('Idle_Alive')

    // 4. Deterministic clip override & exact time seek for filmstrip capture
    adapter.setClipOverride('Walk_Natural')
    expect(adapter.activeClipName).toBe('Walk_Natural')
    expect(adapter.seekAnimationTime(0.6)).toBe(true)
    expect(headBone.quaternion.angleTo(qMidWalk)).toBeLessThan(0.05)

    // 5. Baked morph track plays natively on Greet_Wave_Talk; manual override layers cleanly on top
    adapter.setClipOverride('Greet_Wave_Talk')
    expect(adapter.activeClipName).toBe('Greet_Wave_Talk')
    expect(adapter.seekAnimationTime(0.75)).toBe(true)
    expect(skinned.morphTargetInfluences[0]).toBeCloseTo(0.9, 1)
    expect(skinned.morphTargetInfluences[2]).toBeCloseTo(0.75, 1)

    adapter.setMorphOverride(VRMExpressionPresetName.Blink, 0.88)
    adapter.update(
      makeMotionParams({
        activityPose: 'waving',
        gaitBlend: 0,
        dt: 0,
      }),
    )
    expect(skinned.morphTargetInfluences[1]).toBeCloseTo(0.88, 2)

    adapter.setClipOverride(null)
    adapter.clearMorphOverrides()
    adapter.dispose()
  })

  it('drives full 5-clip cast state machine (Idle/Walk/Run/Wave/Work), velocity-matched timeScale, additive gaze & zero AgentAvatar3D procedural bleed-through', async () => {
    const makeFiveClipRig = () => {
      const { gltf, headBone } = createMockRiggedGlb()
      const qId = new THREE.Quaternion()
      const qRun = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0, 0))
      const qWork = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, 0.2, 0))
      const mkClip = (name: string, dur: number, qMid: THREE.Quaternion) =>
        new THREE.AnimationClip(name, dur, [
          new THREE.QuaternionKeyframeTrack(
            'mixamorig:Head.quaternion',
            [0, dur * 0.5, dur],
            [qId.x, qId.y, qId.z, qId.w, qMid.x, qMid.y, qMid.z, qMid.w, qId.x, qId.y, qId.z, qId.w],
          ),
        ])
      gltf.animations = [
        mkClip('Idle_Alive', 3.6, qId),
        mkClip('Walk_Natural', 1.2, qId),
        mkClip('Run_Natural', 0.7, qRun),
        mkClip('Greet_Wave_Talk', 3.0, qId),
        mkClip('Work_Craft', 3.2, qWork),
      ]
      return { gltf, headBone }
    }

    const { gltf, headBone } = makeFiveClipRig()
    const adapter = createVrmCharacterAdapter({
      spec: RED_DAO_HERO_SPEC,
      assetUrl: '/ghibli-kit/ba_hoa_red_dao_matriarch.glb',
      loadGltf: async () => gltf,
    })

    expect(await adapter.readyPromise).toBe('skinned_glb')
    expect(adapter.activeClipName).toBe('Idle_Alive')

    // Walking -> Walk_Natural with velocity-matched timeScale
    adapter.update(makeMotionParams({ activityPose: 'locomotion', gaitBlend: 0.9, speedMps: 2.64, runBlend: 0, dt: 0 }))
    expect(adapter.activeClipName).toBe('Walk_Natural')
    expect(adapter.activeTimeScale).toBeGreaterThan(1.7)

    // Walking while carrying tray/prop (Chị Hương regression!) -> STILL Walk_Natural
    adapter.update(makeMotionParams({ activityPose: 'serving_phin_coffee', gaitBlend: 0.85, speedMps: 1.32, runBlend: 0, dt: 0 }))
    expect(adapter.activeClipName).toBe('Walk_Natural')
    expect(adapter.activeTimeScale).toBeCloseTo(1.0, 1)

    // Sprinting -> Run_Natural
    adapter.update(makeMotionParams({ activityPose: 'locomotion', gaitBlend: 1.0, speedMps: 5.4, runBlend: 0.95, dt: 0 }))
    expect(adapter.activeClipName).toBe('Run_Natural')
    expect(adapter.activeTimeScale).toBeGreaterThan(1.05)

    // Craft work when stationary -> Work_Craft
    adapter.update(makeMotionParams({ activityPose: 'forging_iron', gaitBlend: 0, speedMps: 0, runBlend: 0, dt: 0 }))
    expect(adapter.activeClipName).toBe('Work_Craft')

    // Waving -> Greet_Wave_Talk
    adapter.update(makeMotionParams({ activityPose: 'waving', gaitBlend: 0, speedMps: 0, runBlend: 0, dt: 0 }))
    expect(adapter.activeClipName).toBe('Greet_Wave_Talk')

    // Additive head gaze rotates head bone cleanly AFTER mixer evaluation
    adapter.update(makeMotionParams({ activityPose: 'locomotion', gaitBlend: 0, speedMps: 0, gazeYawRad: 0.72, dt: 0 }))
    expect(headBone.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(0.15)
    adapter.dispose()

    // AgentAvatar3D zero procedural bleed-through check across update frames!
    const avatars = createNaHangAgentAvatars(
      { getWalkableHeight: () => 10 },
      {
        enableAaaCastGlbs: true,
        vrmLoadGltf: async () => makeFiveClipRig().gltf,
      },
    )
    expect(avatars.avatars.length).toBeGreaterThanOrEqual(31)
    await Promise.all(avatars.avatars.map((a) => a.vrmAdapter?.readyPromise))
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 1000)
    cam.position.copy(avatars.avatars[0].root.position).add(new THREE.Vector3(0, 4, 8))
    avatars.update(0.016, 1.0, cam)
    let lod0Count = 0
    for (const av of avatars.avatars) {
      expect(av.vrmAdapter?.mode).toBe('skinned_glb')
      const dist = av.root.position.distanceTo(cam.position)
      if (dist <= 78) {
        lod0Count++
        expect(av.bodyGroup.visible).toBe(false)
        expect(av.vrmAdapter?.root.visible).toBe(true)
      } else {
        // Distant LOD1 handoff must remain strictly mutually exclusive (never double-rendered)
        expect(av.vrmAdapter?.root.visible).toBe(false)
      }
    }
    expect(lod0Count).toBeGreaterThanOrEqual(1)
    avatars.dispose()
  })
})
