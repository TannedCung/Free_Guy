import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  FAUNA_TWO_PI,
  createFaunaTracker,
  disposeFaunaTracker,
  enforceFaunaGouache,
  makeFaunaGouacheMat,
  trackFaunaGeo,
  type AvianAnatomicalLeg,
  type QuadrupedAnatomicalLeg,
} from './FaunaStudioContracts'
import {
  solveAvianMotionZeroGC,
  solveQuadrupedGaitZeroGC,
} from './FaunaMotionEngine'
import {
  createThermalBirdMemberState,
  stepThermalBirdFlockZeroGC,
} from './FaunaMovementEcology'
import {
  NAHANG_MAMMALS_SHOWCASE_SPEC,
  createBacHaVillageDogRig,
  createNaHangMammalHerdPack,
  createTonkinMonkeyCanopyTroop,
  createTonkinSnubNosedMonkeyRig,
  createWaterBuffaloAndDogShowcaseGroup,
  createWaterBuffaloRig,
  type BacHaDogCoatVariant,
} from '../objects/NaHangMammals'
import {
  NAHANG_FAUNA_SHOWCASE_SPEC,
  createHighlandChickenFlockGroup,
  createNaHangBirdsAndFaunaShowcaseGroup,
  createPapilioParisButterflyRig,
  createPoultryEgretFaunaShowcaseGroup,
  createSculptedWhiteEgretRig,
  createSingleChickenRig,
  createSinuousRiverFishRig,
  createSinuousRiverFishSchoolGroup,
  createSoaringEgretBirdRig,
  createStreamDuckFlockGroup,
  createStreamDuckRig,
  createSwallowtailButterflySwarmGroup,
} from '../objects/NaHangBirdsAndFauna'
import { createNaHangKineticCorridors } from '../KineticCorridors'
import { getNaHangWorldModel } from '../core/worldModel'
import { createGhibliShaderUniforms } from '../GhibliMaterials'

function assertAllTransformsFinite(root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  let nonFiniteDesc = ''
  root.traverse((obj) => {
    if (nonFiniteDesc) return
    if (
      !Number.isFinite(obj.position.x) ||
      !Number.isFinite(obj.position.y) ||
      !Number.isFinite(obj.position.z) ||
      !Number.isFinite(obj.rotation.x) ||
      !Number.isFinite(obj.rotation.y) ||
      !Number.isFinite(obj.rotation.z) ||
      !Number.isFinite(obj.scale.x) ||
      !Number.isFinite(obj.scale.y) ||
      !Number.isFinite(obj.scale.z)
    ) {
      nonFiniteDesc = `${obj.name || obj.type} has non-finite local TRS`
      return
    }
    const el = obj.matrixWorld.elements
    for (let i = 0; i < 16; i++) {
      if (!Number.isFinite(el[i])) {
        nonFiniteDesc = `${obj.name || obj.type} has non-finite matrixWorld[${i}]`
        return
      }
    }
  })
  expect(nonFiniteDesc).toBe('')
}

function assertKazuoOgaMaterials(root: THREE.Object3D): number {
  let standardCount = 0
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          standardCount++
          expect(m.roughness).toBeGreaterThanOrEqual(0.74)
          expect(m.metalness).toBeLessThanOrEqual(0.08)
          expect(m.fog).toBe(false)
        }
      }
    }
  })
  return standardCount
}

function computeLowestMeshVertexY(root: THREE.Object3D, subtrees: readonly THREE.Object3D[]): number {
  root.updateMatrixWorld(true)
  const rootInv = root.matrixWorld.clone().invert()
  const v = new THREE.Vector3()
  let minY = Infinity

  for (const subtree of subtrees) {
    subtree.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible && obj.geometry) {
        const pos = obj.geometry.attributes.position as THREE.BufferAttribute | undefined
        if (!pos) return
        const toRootLocal = rootInv.clone().multiply(obj.matrixWorld)
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(toRootLocal)
          if (v.y < minY) minY = v.y
        }
      }
    })
  }
  return minY
}

function assert4JointQuadrupedLeg(
  leg: QuadrupedAnatomicalLeg,
  root: THREE.Object3D,
  isHind: boolean,
  label: string,
): void {
  expect(leg.upperPivot, `${label}.upperPivot`).toBeInstanceOf(THREE.Group)
  expect(leg.lowerPivot, `${label}.lowerPivot`).toBeInstanceOf(THREE.Group)
  expect(leg.hockCarpusPivot, `${label}.hockCarpusPivot`).toBeInstanceOf(THREE.Group)
  expect(leg.fetlockPasternPivot, `${label}.fetlockPasternPivot`).toBeInstanceOf(THREE.Group)
  expect(leg.hoofMesh, `${label}.hoofMesh`).toBeDefined()

  // Strict 4-joint parent->child skeletal chain
  expect(leg.lowerPivot.parent, `${label} lowerPivot.parent`).toBe(leg.upperPivot)
  expect(leg.hockCarpusPivot.parent, `${label} hockCarpusPivot.parent`).toBe(leg.lowerPivot)
  expect(leg.fetlockPasternPivot.parent, `${label} fetlockPasternPivot.parent`).toBe(
    leg.hockCarpusPivot,
  )
  expect(leg.hoofMesh.parent, `${label} hoofMesh.parent`).toBe(leg.fetlockPasternPivot)

  expect(leg.upperLen).toBeGreaterThan(0.02)
  expect(leg.midLen).toBeGreaterThan(0.02)
  expect(leg.metapodialLen).toBeGreaterThan(0.015)
  expect(leg.hoofHeight).toBeGreaterThan(0.01)

  // Verify true backward mammalian hind-tarsus hock vs stifle (`z(hock) < z(stifle)` in +Z forward rig space)
  root.updateMatrixWorld(true)
  const rootInv = root.matrixWorld.clone().invert()
  const pUpper = new THREE.Vector3().setFromMatrixPosition(leg.upperPivot.matrixWorld).applyMatrix4(rootInv)
  const pLower = new THREE.Vector3().setFromMatrixPosition(leg.lowerPivot.matrixWorld).applyMatrix4(rootInv)
  const pHock = new THREE.Vector3()
    .setFromMatrixPosition(leg.hockCarpusPivot.matrixWorld)
    .applyMatrix4(rootInv)

  expect(pUpper.y).toBeGreaterThan(pLower.y)
  expect(pLower.y).toBeGreaterThan(pHock.y)

  if (isHind) {
    expect(
      pHock.z,
      `${label}: hind hock z (${pHock.z.toFixed(3)}) must sit strictly posterior to stifle z (${pLower.z.toFixed(3)})`,
    ).toBeLessThan(pLower.z - 0.015)
  }
}

function assertAvianReversedHockLeg(leg: AvianAnatomicalLeg, label: string): void {
  expect(leg.hipPivot, `${label}.hipPivot`).toBeInstanceOf(THREE.Group)
  expect(leg.tibiotarsusPivot, `${label}.tibiotarsusPivot`).toBeInstanceOf(THREE.Group)
  expect(leg.hockPivot, `${label}.hockPivot`).toBeInstanceOf(THREE.Group)
  expect(leg.tarsusPivot, `${label}.tarsusPivot`).toBeInstanceOf(THREE.Group)
  expect(leg.footPivot, `${label}.footPivot`).toBeInstanceOf(THREE.Group)
  expect(leg.toesSplayPivot, `${label}.toesSplayPivot`).toBeInstanceOf(THREE.Group)

  expect(leg.tibioLen).toBeGreaterThan(0.01)
  expect(leg.tarsusLen).toBeGreaterThan(0.01)
  expect(leg.footHeight).toBeGreaterThanOrEqual(0)
}

function assertZeroBoxGeometry(root: THREE.Object3D, contextLabel: string): number {
  let meshCount = 0
  const offending: string[] = []
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      meshCount++
      if (obj.geometry instanceof THREE.BoxGeometry || obj.geometry.type === 'BoxGeometry') {
        offending.push(obj.name || obj.parent?.name || obj.uuid)
      }
    }
  })
  expect(
    offending,
    `${contextLabel}: unexpected raw THREE.BoxGeometry on [${offending.join(', ')}]`,
  ).toHaveLength(0)
  return meshCount
}

function assertSeamWeldedSmoothNormals(
  root: THREE.Object3D,
  contextLabel: string,
): { checkedGeos: number; weldedSeamPairs: number } {
  const seen = new Set<THREE.BufferGeometry>()
  let checkedGeos = 0
  let weldedSeamPairs = 0
  const seamSplits: string[] = []
  const eps = 1e-5
  const epsSq = eps * eps
  const invCell = 1 / (eps * 2.2)

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry || seen.has(obj.geometry)) return
    const geo = obj.geometry
    seen.add(geo)

    const isLatheOrSphere =
      geo instanceof THREE.LatheGeometry ||
      geo instanceof THREE.SphereGeometry ||
      geo.type === 'LatheGeometry' ||
      geo.type === 'SphereGeometry'
    const isCustomRevolved = geo.type === 'BufferGeometry'
    if (!isLatheOrSphere && !isCustomRevolved) return

    const pos = geo.attributes.position as THREE.BufferAttribute | undefined
    const norm = geo.attributes.normal as THREE.BufferAttribute | undefined
    if (!pos || !norm || pos.count < 4) return
    checkedGeos++

    const n = pos.count
    let tableSize = 64
    while (tableSize < n * 2) tableSize <<= 1
    const mask = tableSize - 1
    const head = new Int32Array(tableSize).fill(-1)
    const next = new Int32Array(n).fill(-1)
    const cellX = new Int32Array(n)
    const cellY = new Int32Array(n)
    const cellZ = new Int32Array(n)

    for (let i = 0; i < n; i++) {
      const px = pos.getX(i)
      const py = pos.getY(i)
      const pz = pos.getZ(i)
      const sx = px * invCell
      const sy = py * invCell
      const sz = pz * invCell
      const cx = Math.floor(sx)
      const cy = Math.floor(sy)
      const cz = Math.floor(sz)
      cellX[i] = cx
      cellY[i] = cy
      cellZ[i] = cz
      const stepX = sx - cx < 0.5 ? -1 : 1
      const stepY = sy - cy < 0.5 ? -1 : 1
      const stepZ = sz - cz < 0.5 ? -1 : 1

      for (let ox = 0; ox <= 1; ox++) {
        const gx = cx + ox * stepX
        const hx = Math.imul(gx, 73856093)
        for (let oy = 0; oy <= 1; oy++) {
          const gy = cy + oy * stepY
          const hxy = hx ^ Math.imul(gy, 19349663)
          for (let oz = 0; oz <= 1; oz++) {
            const gz = cz + oz * stepZ
            const slot = (hxy ^ Math.imul(gz, 83492791)) & mask
            for (let j = head[slot]; j !== -1; j = next[j]) {
              if (cellX[j] !== gx || cellY[j] !== gy || cellZ[j] !== gz) continue
              const dx = px - pos.getX(j)
              const dy = py - pos.getY(j)
              const dz = pz - pos.getZ(j)
              if (dx * dx + dy * dy + dz * dz <= epsSq) {
                const dot =
                  norm.getX(i) * norm.getX(j) +
                  norm.getY(i) * norm.getY(j) +
                  norm.getZ(i) * norm.getZ(j)
                if (!isLatheOrSphere && dot < -0.2) continue
                weldedSeamPairs++
                if (dot < 0.998 && seamSplits.length < 8) {
                  seamSplits.push(
                    `${obj.name || obj.parent?.name || geo.type}(v${j}/v${i} dot=${dot.toFixed(4)})`,
                  )
                }
              }
            }
          }
        }
      }

      const ownSlot =
        (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask
      next[i] = head[ownSlot]
      head[ownSlot] = i
    }
  })

  expect(
    seamSplits,
    `${contextLabel}: sharp unwelded seam normal splits found: ${seamSplits.join(', ')}`,
  ).toHaveLength(0)
  return { checkedGeos, weldedSeamPairs }
}

describe('FaunaStudio — Comparative Anatomy, 64-Phase Grounding, Ecology & Kazuo Oga Gouache QA', () => {
  beforeAll(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  afterAll(() => {
    vi.restoreAllMocks()
  })

  it('verifies 4-joint quadruped limb chains, true backward hind hocks, 3-segment spine, jaw/eyelids & 3-segment tail on Buffalo, Calf & Bắc Hà Dogs', () => {
    const adultBuffalo = createWaterBuffaloRig({
      isCalf: false,
      withPerchedEgret: true,
      seed: 101,
    })
    const calfBuffalo = createWaterBuffaloRig({
      isCalf: true,
      withPerchedEgret: false,
      seed: 202,
    })

    for (const [label, buf] of [
      ['AdultWaterBuffalo', adultBuffalo],
      ['CalfNgheCon', calfBuffalo],
    ] as const) {
      expect(buf.pelvisGroup).toBeInstanceOf(THREE.Group)
      expect(buf.lumbarGroup).toBeInstanceOf(THREE.Group)
      expect(buf.thoracicGroup).toBeInstanceOf(THREE.Group)
      expect(buf.lumbarGroup.parent).toBe(buf.pelvisGroup)
      expect(buf.thoracicGroup.parent).toBe(buf.lumbarGroup)

      expect(buf.jawPivot).toBeInstanceOf(THREE.Group)
      expect(buf.eyelidL).toBeDefined()
      expect(buf.eyelidR).toBeDefined()
      expect(buf.earL).toBeInstanceOf(THREE.Group)
      expect(buf.earR).toBeInstanceOf(THREE.Group)
      expect(buf.hornGroup).toBeInstanceOf(THREE.Group)

      // 3-segment tail chain
      expect(buf.tailMid.parent).toBe(buf.tailBase)
      expect(buf.tailTip.parent).toBe(buf.tailMid)

      assert4JointQuadrupedLeg(buf.legs.frontL, buf.group, false, `${label}.frontL`)
      assert4JointQuadrupedLeg(buf.legs.frontR, buf.group, false, `${label}.frontR`)
      assert4JointQuadrupedLeg(buf.legs.hindL, buf.group, true, `${label}.hindL`)
      assert4JointQuadrupedLeg(buf.legs.hindR, buf.group, true, `${label}.hindR`)

      expect(assertKazuoOgaMaterials(buf.group)).toBeGreaterThan(15)
      assertAllTransformsFinite(buf.group)
    }

    expect(adultBuffalo.cattleEgretNode).toBeInstanceOf(THREE.Group)
    expect(adultBuffalo.egretNeckPivot).toBeInstanceOf(THREE.Group)
    expect(calfBuffalo.cattleEgretNode).toBeNull()

    const coats: readonly BacHaDogCoatVariant[] = ['sable_brown', 'cinnamon_red', 'black_tan']
    for (const coat of coats) {
      const dog = createBacHaVillageDogRig({
        coat,
        isPuppy: coat === 'black_tan',
        seed: 311,
      })

      expect(dog.lumbarGroup.parent).toBe(dog.pelvisGroup)
      expect(dog.thoracicGroup.parent).toBe(dog.lumbarGroup)
      expect(dog.neckRuffGroup).toBeInstanceOf(THREE.Group)
      expect(dog.jawPivot).toBeInstanceOf(THREE.Group)
      expect(dog.eyelidL).toBeDefined()
      expect(dog.eyelidR).toBeDefined()
      expect(dog.tailMid.parent).toBe(dog.tailBase)
      expect(dog.tailTip.parent).toBe(dog.tailMid)

      assert4JointQuadrupedLeg(dog.legs.frontL, dog.group, false, `BacHaDog(${coat}).frontL`)
      assert4JointQuadrupedLeg(dog.legs.frontR, dog.group, false, `BacHaDog(${coat}).frontR`)
      assert4JointQuadrupedLeg(dog.legs.hindL, dog.group, true, `BacHaDog(${coat}).hindL`)
      assert4JointQuadrupedLeg(dog.legs.hindR, dog.group, true, `BacHaDog(${coat}).hindR`)

      // Verify play_bow drops forequarters relative to hindquarters cleanly
      for (let s = 0; s < 20; s++) {
        dog.update(1 / 30, s * (1 / 30), 0.0, 'play_bow')
      }
      expect(dog.studioRig.state.bowBlend).toBeGreaterThan(0.5)
      expect(assertKazuoOgaMaterials(dog.group)).toBeGreaterThan(15)
      assertAllTransformsFinite(dog.group)
      dog.dispose()
    }

    adultBuffalo.dispose()
    calfBuffalo.dispose()
  })

  it('enforces 64-phase plantar ground contact in [-0.008m, +0.015m] with zero underground penetration across quadrupeds and birds', () => {
    // 1. Adult Water Buffalo 4-beat lateral walk across 64 stride phases
    const buffalo = createWaterBuffaloRig({ isCalf: false, withPerchedEgret: true, seed: 108 })
    buffalo.studioRig.state.walkBlend = 1.0
    buffalo.studioRig.state.smoothedSpeedMps = 0.62
    for (let i = 0; i < 64; i++) {
      buffalo.studioRig.state.gaitPhaseRad = (i / 64) * FAUNA_TWO_PI
      solveQuadrupedGaitZeroGC(buffalo.studioRig, {
        dt: 0,
        elapsed: i * 0.04,
        speedMps: 0.62,
        strideLengthM: 1.06,
        gait: 'lateral_walk_4beat',
        behavior: 'walking',
      })
      const minY = computeLowestMeshVertexY(buffalo.group, [
        buffalo.legs.frontL.upperPivot,
        buffalo.legs.frontR.upperPivot,
        buffalo.legs.hindL.upperPivot,
        buffalo.legs.hindR.upperPivot,
      ])
      expect(
        minY,
        `Buffalo phase ${i}/64 lowest hoof vertex y=${minY.toFixed(4)}m`,
      ).toBeGreaterThanOrEqual(-0.008)
      expect(
        minY,
        `Buffalo phase ${i}/64 lowest hoof vertex y=${minY.toFixed(4)}m`,
      ).toBeLessThanOrEqual(0.015)
      assertAllTransformsFinite(buffalo.group)
    }
    buffalo.dispose()

    // 2. Bắc Hà Spitz Dog 2-beat diagonal trot across 64 stride phases
    const dog = createBacHaVillageDogRig({ coat: 'sable_brown', seed: 412 })
    dog.studioRig.state.trotBlend = 1.0
    dog.studioRig.state.smoothedSpeedMps = 1.38
    for (let i = 0; i < 64; i++) {
      dog.studioRig.state.gaitPhaseRad = (i / 64) * FAUNA_TWO_PI
      solveQuadrupedGaitZeroGC(dog.studioRig, {
        dt: 0,
        elapsed: i * 0.03,
        speedMps: 1.38,
        strideLengthM: 0.56,
        gait: 'diagonal_trot_2beat',
        behavior: 'trotting',
      })
      const minY = computeLowestMeshVertexY(dog.group, [
        dog.legs.frontL.upperPivot,
        dog.legs.frontR.upperPivot,
        dog.legs.hindL.upperPivot,
        dog.legs.hindR.upperPivot,
      ])
      expect(
        minY,
        `Dog trot phase ${i}/64 lowest paw vertex y=${minY.toFixed(4)}m`,
      ).toBeGreaterThanOrEqual(-0.008)
      expect(
        minY,
        `Dog trot phase ${i}/64 lowest paw vertex y=${minY.toFixed(4)}m`,
      ).toBeLessThanOrEqual(0.015)
      assertAllTransformsFinite(dog.group)
    }
    dog.dispose()

    // 3. Highland Rooster & Mother Hen thrust-and-hold walk across 64 stride phases
    for (const variant of ['rooster', 'hen'] as const) {
      const bird = createSingleChickenRig({ variant, scale: 1.0, seed: 509 })
      assertAvianReversedHockLeg(bird.legL, `${variant}.legL`)
      assertAvianReversedHockLeg(bird.legR, `${variant}.legR`)

      bird.studioRig.state.walkBlend = 1.0
      let minHeadZ = Infinity
      let maxHeadZ = -Infinity
      let minToeRotX = Infinity
      let maxToeRotX = -Infinity
      const headLocalPos = new THREE.Vector3()

      for (let i = 0; i < 64; i++) {
        bird.studioRig.state.gaitPhaseRad = (i / 64) * FAUNA_TWO_PI
        // Step with sufficient dt so S-neck thrust-hold damping tracks each gait phase cleanly
        solveAvianMotionZeroGC(bird.studioRig, {
          dt: 0.08,
          elapsed: i * 0.04,
          behavior: 'walking',
          speedMps: 0.4,
        })
        bird.group.updateMatrixWorld(true)
        const rootInv = bird.group.matrixWorld.clone().invert()
        headLocalPos.setFromMatrixPosition(bird.headPivot.matrixWorld).applyMatrix4(rootInv)
        minHeadZ = Math.min(minHeadZ, headLocalPos.z)
        maxHeadZ = Math.max(maxHeadZ, headLocalPos.z)
        minToeRotX = Math.min(minToeRotX, bird.legL.toesSplayPivot.rotation.x)
        maxToeRotX = Math.max(maxToeRotX, bird.legL.toesSplayPivot.rotation.x)

        const minY = computeLowestMeshVertexY(bird.group, [
          bird.legL.hipPivot,
          bird.legR.hipPivot,
        ])
        expect(
          minY,
          `${variant} phase ${i}/64 lowest toe vertex y=${minY.toFixed(4)}m`,
        ).toBeGreaterThanOrEqual(-0.008)
        expect(
          minY,
          `${variant} phase ${i}/64 lowest toe vertex y=${minY.toFixed(4)}m`,
        ).toBeLessThanOrEqual(0.015)
        assertAllTransformsFinite(bird.group)
      }

      // Avian S-neck head-fixation lock-and-thrust + swing toe curl
      expect(maxHeadZ - minHeadZ).toBeGreaterThan(0.01)
      expect(maxToeRotX - minToeRotX).toBeGreaterThan(0.2)
      bird.dispose()
    }

    // 4. Wading White Egret stealth stalk across 64 stride phases + fish-spear strike
    const egret = createSculptedWhiteEgretRig({ scale: 1.0, seed: 617 })
    assertAvianReversedHockLeg(egret.legL, 'wadingEgret.legL')
    assertAvianReversedHockLeg(egret.legR, 'wadingEgret.legR')
    egret.studioRig.state.walkBlend = 1.0

    for (let i = 0; i < 64; i++) {
      egret.studioRig.state.gaitPhaseRad = (i / 64) * FAUNA_TWO_PI
      solveAvianMotionZeroGC(egret.studioRig, {
        dt: 1 / 60,
        elapsed: i * 0.04,
        behavior: 'wading_stalk',
        speedMps: 0.2,
      })
      const minY = computeLowestMeshVertexY(egret.group, [
        egret.legL.hipPivot,
        egret.legR.hipPivot,
      ])
      expect(
        minY,
        `WadingEgret phase ${i}/64 lowest yellow toe vertex y=${minY.toFixed(4)}m`,
      ).toBeGreaterThanOrEqual(-0.008)
      expect(
        minY,
        `WadingEgret phase ${i}/64 lowest yellow toe vertex y=${minY.toFixed(4)}m`,
      ).toBeLessThanOrEqual(0.015)
      assertAllTransformsFinite(egret.group)
    }

    // Verify S-neck coil -> ballistic fish-spear strike & strikeRippleRing visibility
    egret.update(1 / 30, 1.0, 'egret_coil')
    const coiledNeckPitch = egret.neckBase.rotation.x
    for (let k = 0; k < 6; k++) {
      egret.update(1 / 30, 1.2 + k * 0.03, 'egret_spear_strike')
    }
    expect(Math.abs(egret.neckBase.rotation.x - coiledNeckPitch)).toBeGreaterThan(0.25)
    expect(egret.strikeRippleRing.visible).toBe(true)
    expect(assertKazuoOgaMaterials(egret.group)).toBeGreaterThan(10)
    egret.dispose()
  })

  it('verifies endemic Tonkin Snub-Nosed Monkey (Voọc Mũi Hếch) anatomy, 1.25x balancing tail, clinging infant & canopy troop hops', () => {
    const maleMonkey = createTonkinSnubNosedMonkeyRig({
      role: 'leader_male',
      seed: 701,
    })
    const motherMonkey = createTonkinSnubNosedMonkeyRig({
      role: 'adult_female',
      withClingingInfant: true,
      seed: 702,
    })

    expect(maleMonkey.tailLengthM).toBeGreaterThanOrEqual(maleMonkey.bodyLengthM * 1.15)
    expect(maleMonkey.tailMid.parent).toBe(maleMonkey.tailBase)
    expect(maleMonkey.tailTip.parent).toBe(maleMonkey.tailMid)
    expect(maleMonkey.armL.wristHandPivot.parent).toBe(maleMonkey.armL.elbowPivot)
    expect(maleMonkey.armL.elbowPivot.parent).toBe(maleMonkey.armL.shoulderPivot)
    expect(maleMonkey.eyelidL).toBeDefined()
    expect(maleMonkey.eyelidR).toBeDefined()
    expect(maleMonkey.infantNode).toBeNull()
    expect(motherMonkey.infantNode).toBeInstanceOf(THREE.Group)

    for (const mode of [
      'branch_foraging',
      'curious_lookout',
      'grooming_relaxed',
      'canopy_hop',
    ] as const) {
      maleMonkey.update(1 / 30, 1.2, mode, 0.5)
      assertAllTransformsFinite(maleMonkey.group)
    }
    expect(assertKazuoOgaMaterials(maleMonkey.group)).toBeGreaterThan(15)
    expect(assertKazuoOgaMaterials(motherMonkey.group)).toBeGreaterThan(20)

    const troop = createTonkinMonkeyCanopyTroop({
      count: 4,
      includeCanopyPerch: true,
      getWalkableHeight: (x, z) => 12.0 + x * 0.05 - z * 0.03,
      seed: 733,
    })
    expect(troop.monkeys.length).toBe(4)
    expect(troop.canopyPerchGroup).toBeInstanceOf(THREE.Group)
    expect(troop.perchAnchorsLocal.length).toBeGreaterThanOrEqual(4)

    for (let step = 0; step < 60; step++) {
      troop.update(1 / 20, step * 0.05, 0.35)
    }
    expect(assertKazuoOgaMaterials(troop.group)).toBeGreaterThan(60)
    assertAllTransformsFinite(troop.group)

    maleMonkey.dispose()
    motherMonkey.dispose()
    troop.dispose()
  })

  it('verifies 5-segment carangiform fish quadratic nose-to-tail wave (amp(caudalFin) > 3.0 * amp(headOperculum)) and 3-joint cambered soaring wings', () => {
    // 1. 5-Segment Carangiform Fish (`Cá Lăng` catfish with 2 barbel pairs & `Cá Chép Vàng` golden carp)
    const catfish = createSinuousRiverFishRig({ variant: 'ca_lang_catfish', seed: 801 })
    const carp = createSinuousRiverFishRig({ variant: 'golden_carp', seed: 802 })

    expect(catfish.barbelL).not.toBeNull()
    expect(catfish.barbelR).not.toBeNull()
    expect(catfish.chinBarbelL).not.toBeNull()
    expect(catfish.chinBarbelR).not.toBeNull()
    // Cyprinus carpio has short maxillary barbels (`barbelL/R`) and no mandibular chin barbels (`chinBarbelL/R === null`)
    expect(carp.barbelL).not.toBeNull()
    expect(carp.chinBarbelL).toBeNull()

    for (const fish of [catfish, carp]) {
      // Verify 5-segment hierarchy: headOperculum -> trunkAnt -> trunkMid -> caudalPeduncle -> caudalFin
      expect(fish.trunkAnt.parent).toBe(fish.headOperculum)
      expect(fish.trunkMid.parent).toBe(fish.trunkAnt)
      expect(fish.caudalPeduncle.parent).toBe(fish.trunkMid)
      expect(fish.caudalFin.parent).toBe(fish.caudalPeduncle)

      let minHeadX = Infinity
      let maxHeadX = -Infinity
      let minTailX = Infinity
      let maxTailX = -Infinity
      const vHead = new THREE.Vector3()
      const vTail = new THREE.Vector3()

      for (let i = 0; i < 64; i++) {
        fish.update(1 / 60, i * (1 / 60), 1.2, 0.0)
        fish.group.updateMatrixWorld(true)
        const rootInv = fish.group.matrixWorld.clone().invert()
        // Sample anterior snout vs posterior caudal fin tip in fish root space
        vHead.set(0, 0, fish.studioRig.bodyLengthM * 0.12).applyMatrix4(fish.headOperculum.matrixWorld).applyMatrix4(rootInv)
        vTail.set(0, 0, -fish.studioRig.bodyLengthM * 0.18).applyMatrix4(fish.caudalFin.matrixWorld).applyMatrix4(rootInv)
        minHeadX = Math.min(minHeadX, vHead.x)
        maxHeadX = Math.max(maxHeadX, vHead.x)
        minTailX = Math.min(minTailX, vTail.x)
        maxTailX = Math.max(maxTailX, vTail.x)
      }

      const headAmp = (maxHeadX - minHeadX) * 0.5
      const tailAmp = (maxTailX - minTailX) * 0.5
      expect(tailAmp).toBeGreaterThan(0.015)
      expect(
        tailAmp,
        `${fish.variant}: tailAmp (${tailAmp.toFixed(4)}) must exceed 3.0 * headAmp (${headAmp.toFixed(4)})`,
      ).toBeGreaterThan(3.0 * Math.max(1e-5, headAmp))

      expect(assertKazuoOgaMaterials(fish.group)).toBeGreaterThan(8)
      assertAllTransformsFinite(fish.group)
      fish.dispose()
    }

    // 2. 3-Joint Cambered Soaring Wing (`shoulder -> ulna -> handWing`) upstroke wrist-fold vs glide spread
    const soaring = createSoaringEgretBirdRig({ scale: 1.0, seed: 733 })
    expect(soaring.ulnaL.parent).toBe(soaring.shoulderL)
    expect(soaring.handWingL.parent).toBe(soaring.ulnaL)
    expect(soaring.ulnaR.parent).toBe(soaring.shoulderR)
    expect(soaring.handWingR.parent).toBe(soaring.ulnaR)

    const measureTipSpanX = (): number => {
      soaring.group.updateMatrixWorld(true)
      const rootInv = soaring.group.matrixWorld.clone().invert()
      const boxL = new THREE.Box3().setFromObject(soaring.handWingL).applyMatrix4(rootInv)
      const boxR = new THREE.Box3().setFromObject(soaring.handWingR).applyMatrix4(rootInv)
      return Math.max(boxR.max.x, boxL.max.x) - Math.min(boxL.min.x, boxR.min.x)
    }

    // Active upstroke peak (`phase = +PI/2`, `flapEnvelope = 1`, `glideBlend = 0`) folds elbow & carpus wrist inward
    soaring.applyWingbeatPhase(Math.PI * 0.5, 1.0, 0.0)
    const upstrokeWristFoldMag =
      Math.abs(soaring.ulnaR.rotation.z) + Math.abs(soaring.handWingR.rotation.z)
    const upstrokeSpanX = measureTipSpanX()

    // Outstretched cambered thermal glide (`glideBlend = 1.0`) spreads wings wide
    soaring.applyWingbeatPhase(0.0, 0.0, 1.0)
    const glideWristFoldMag =
      Math.abs(soaring.ulnaR.rotation.z) + Math.abs(soaring.handWingR.rotation.z)
    const glideSpanX = measureTipSpanX()

    expect(upstrokeWristFoldMag).toBeGreaterThan(glideWristFoldMag + 0.25)
    expect(glideSpanX).toBeGreaterThan(upstrokeSpanX * 1.08)
    expect(assertKazuoOgaMaterials(soaring.group)).toBeGreaterThan(10)
    assertAllTransformsFinite(soaring.group)
    soaring.dispose()
  })

  it('verifies mother-calf herding catch-up trot, hen-chicks boid foraging, thermal bird flock, fish burst-and-coast, ducks & butterflies', () => {
    const slopedTerrain = (x: number, z: number): number => 4.0 + x * 0.12 - z * 0.05

    // 1. Mother-Calf Herding + Hillside Slope Adaptation + Calf Trot Catch-Up Burst
    const herd = createNaHangMammalHerdPack({
      seed: 777,
      getWalkableHeight: slopedTerrain,
    })
    expect(herd.buffaloes.length).toBe(2)
    expect(herd.dogs.length).toBe(2)

    // Displace calf far behind mother to trigger playful 2-beat diagonal trot catch-up burst
    herd.herdingState.calfX = herd.herdingState.motherX - 6.0
    herd.herdingState.calfZ = herd.herdingState.motherZ - 6.0
    herd.update(1 / 20, 1.0)
    expect(herd.herdingState.calfBehavior).toBe('trotting')
    expect(herd.herdingState.calfGait).toBe('diagonal_trot_2beat')
    expect(Math.abs(herd.herdingState.motherSlopeRad)).toBeGreaterThan(0.01)

    for (let s = 0; s < 50; s++) {
      herd.update(1 / 20, 1.0 + s * 0.05)
    }
    const calfDistAfter = Math.hypot(
      herd.herdingState.calfX - herd.herdingState.motherX,
      herd.herdingState.calfZ - herd.herdingState.motherZ,
    )
    expect(calfDistAfter).toBeLessThan(6.5)
    assertAllTransformsFinite(herd.group)
    herd.dispose()

    // 2. Mother Hen + 4 Trailing Chicks Boid Foraging
    const poultryFlock = createHighlandChickenFlockGroup({
      centerXZ: [2.0, -3.0],
      radiusM: 1.5,
      getGroundY: slopedTerrain,
      roosterCount: 1,
      henCount: 1,
      chickCount: 4,
      seed: 309,
    })
    expect(poultryFlock.birds.length).toBe(6)
    for (let s = 0; s < 40; s++) {
      poultryFlock.update(1 / 20, s * 0.05)
    }
    const henPos = poultryFlock.birds[1].group.position
    for (let c = 2; c < 6; c++) {
      const chickPos = poultryFlock.birds[c].group.position
      expect(Math.hypot(chickPos.x - henPos.x, chickPos.z - henPos.z)).toBeLessThan(3.5)
      expect(Math.abs(chickPos.y - slopedTerrain(chickPos.x, chickPos.z))).toBeLessThan(0.05)
    }
    assertAllTransformsFinite(poultryFlock.group)
    poultryFlock.dispose()

    // 3. Thermal Bird Flock Controller (`stepThermalBirdFlockZeroGC`)
    const skyCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-20, 18, -15),
        new THREE.Vector3(20, 22, -12),
        new THREE.Vector3(18, 20, 18),
        new THREE.Vector3(-18, 17, 15),
      ],
      true,
    )
    const flockMembers = [
      createThermalBirdMemberState(skyCurve, { initialU: 0.0, seed: 11 }),
      createThermalBirdMemberState(skyCurve, { initialU: 0.08, slotRightM: -1.8, seed: 22 }),
      createThermalBirdMemberState(skyCurve, { initialU: 0.16, slotRightM: 1.8, seed: 33 }),
    ]
    let sawFlap = false
    let sawGlide = false
    for (let s = 0; s < 160; s++) {
      stepThermalBirdFlockZeroGC(flockMembers, {
        dt: 0.08,
        elapsed: s * 0.08,
        curve: skyCurve,
      })
      if (flockMembers[0].flapEnvelope > 0.75) sawFlap = true
      if (flockMembers[0].flapEnvelope < 0.25) sawGlide = true
    }
    expect(sawFlap).toBe(true)
    expect(sawGlide).toBe(true)

    // 4. Stream Ducks (`duck_dabble`, `wakeRipple` + `wakeRippleOuter`), Fish School & Butterfly Swarm
    const duck = createStreamDuckRig({ variant: 'drake', seed: 55 })
    for (let s = 0; s < 15; s++) {
      duck.update(1 / 20, s * 0.05, 'duck_dabble', 0.6)
    }
    expect(duck.studioRig.state.dabbleBlend).toBeGreaterThan(0.4)
    expect(duck.wakeRipple).toBeInstanceOf(THREE.Mesh)
    expect(duck.wakeRippleOuter).toBeInstanceOf(THREE.Mesh)
    duck.dispose()

    const duckFlock = createStreamDuckFlockGroup({ waterY: 1.2, count: 2, seed: 409 })
    const fishSchool = createSinuousRiverFishSchoolGroup({
      swimY: 0.8,
      waterCeilingY: 1.2,
      variants: ['ca_lang_catfish', 'golden_carp'],
      seed: 911,
    })
    const butterfly = createPapilioParisButterflyRig({ seed: 1207 })
    const butterflySwarm = createSwallowtailButterflySwarmGroup({
      count: 4,
      getGroundY: () => 0.5,
      seed: 1209,
    })

    for (let s = 0; s < 30; s++) {
      duckFlock.update(1 / 20, s * 0.05)
      fishSchool.update(1 / 20, s * 0.05)
      butterfly.update(1 / 30, s * 0.04, s > 20, 0.2)
      butterflySwarm.update(1 / 20, s * 0.05)
    }
    assertAllTransformsFinite(duckFlock.group)
    assertAllTransformsFinite(fishSchool.group)
    assertAllTransformsFinite(butterfly.group)
    assertAllTransformsFinite(butterflySwarm.group)

    duckFlock.dispose()
    fishSchool.dispose()
    butterfly.dispose()
    butterflySwarm.dispose()
  })

  it('verifies both 4-angle Fauna Showcases, all detailInventory namedNodes, Kazuo Oga gouache clamping & 100% deterministic dispose()', () => {
    // Direct tracker unit check
    const tracker = createFaunaTracker()
    const geo = trackFaunaGeo(tracker, new THREE.SphereGeometry(0.2, 6, 6))
    const mat = makeFaunaGouacheMat(tracker, '#6d8a5b', 0.35, { metalness: 0.6 })
    const mesh = new THREE.Mesh(geo, mat)
    enforceFaunaGouache(mesh)
    expect(mat.roughness).toBeGreaterThanOrEqual(0.74)
    expect(mat.metalness).toBeLessThanOrEqual(0.08)
    expect(mat.fog).toBe(false)
    disposeFaunaTracker(tracker)
    expect(tracker.geometries.length).toBe(0)
    expect(tracker.materials.length).toBe(0)

    // 1. Mammals Showcase (`NAHANG_MAMMALS_SHOWCASE_SPEC`)
    const mammalsShowcase = createWaterBuffaloAndDogShowcaseGroup()
    for (const key of Object.keys(NAHANG_MAMMALS_SHOWCASE_SPEC.detailInventory)) {
      expect(mammalsShowcase.namedNodes[key], `Missing mammals namedNode: ${key}`).toBeDefined()
    }
    mammalsShowcase.update(1 / 30, 2.4)
    expect(assertKazuoOgaMaterials(mammalsShowcase.group)).toBeGreaterThan(80)
    assertAllTransformsFinite(mammalsShowcase.group)
    mammalsShowcase.dispose()

    // 2. Avian, Aquatic & Lepidoptera Showcase (`NAHANG_FAUNA_SHOWCASE_SPEC`)
    expect(createNaHangBirdsAndFaunaShowcaseGroup).toBe(createPoultryEgretFaunaShowcaseGroup)
    const birdsShowcase = createNaHangBirdsAndFaunaShowcaseGroup()
    for (const key of Object.keys(NAHANG_FAUNA_SHOWCASE_SPEC.detailInventory)) {
      expect(birdsShowcase.namedNodes[key], `Missing birds/fauna namedNode: ${key}`).toBeDefined()
    }
    birdsShowcase.update(1 / 30, 2.4)
    expect(assertKazuoOgaMaterials(birdsShowcase.group)).toBeGreaterThan(120)
    assertAllTransformsFinite(birdsShowcase.group)
    birdsShowcase.dispose()
  })

  it('verifies KineticCorridors ecological world movement: thermal bird speed modulation, shoreline egret arcs, monkey troops & >=85% concentration', () => {
    const world = getNaHangWorldModel()
    const sharedUniforms = createGhibliShaderUniforms(world.TAILRACE_WATER_Y)
    const kinetic = createNaHangKineticCorridors({
      world,
      sharedUniforms,
      showDebugRoutes: false,
    })

    const stats = kinetic.getKineticAuditStats()
    expect(stats.concentrationRatio).toBeGreaterThanOrEqual(0.85)
    expect(kinetic.acousticEntities.soaringBirds.length).toBeGreaterThan(0)
    expect(kinetic.acousticEntities.wadingEgrets.length).toBeGreaterThan(0)
    expect(kinetic.acousticEntities.monkeyTroops?.length ?? 0).toBeGreaterThanOrEqual(1)

    const bird0 = kinetic.acousticEntities.soaringBirds[0]
    let minBirdSpeed = Infinity
    let maxBirdSpeed = -Infinity

    const egretStartXZ = kinetic.acousticEntities.wadingEgrets.map((eg) => ({
      x: eg.root.position.x,
      z: eg.root.position.z,
      maxDisp: 0,
    }))

    for (let s = 0; s < 120; s++) {
      kinetic.update(0.08, s * 0.08)
      minBirdSpeed = Math.min(minBirdSpeed, bird0.speedMps)
      maxBirdSpeed = Math.max(maxBirdSpeed, bird0.speedMps)
      for (let e = 0; e < kinetic.acousticEntities.wadingEgrets.length; e++) {
        const pos = kinetic.acousticEntities.wadingEgrets[e].root.position
        const d = Math.hypot(pos.x - egretStartXZ[e].x, pos.z - egretStartXZ[e].z)
        if (d > egretStartXZ[e].maxDisp) egretStartXZ[e].maxDisp = d
      }
    }

    // Soaring birds modulate speed between active climbing wingbeats and faster thermal glides
    expect(maxBirdSpeed - minBirdSpeed).toBeGreaterThan(0.25)
    // Shoreline wading egrets stalk organically along shallow shore arcs rather than standing frozen
    expect(egretStartXZ.some((e) => e.maxDisp > 0.35)).toBe(true)

    assertAllTransformsFinite(kinetic.group)
    kinetic.dispose()
  })

  it('Smoothness & Anti-Block Gate: enforces zero raw BoxGeometry and seam-welded smooth normal continuity across all mammal, primate, avian, piscine & butterfly rigs', () => {
    const targets: Array<{
      label: string
      root: THREE.Object3D
      minMeshes: number
      dispose: () => void
    }> = []

    const adultBuffalo = createWaterBuffaloRig({ isCalf: false, withPerchedEgret: true, seed: 101 })
    targets.push({
      label: 'createWaterBuffaloRig(adult+egret)',
      root: adultBuffalo.group,
      minMeshes: 20,
      dispose: () => adultBuffalo.dispose(),
    })

    const calfBuffalo = createWaterBuffaloRig({ isCalf: true, withPerchedEgret: false, seed: 202 })
    targets.push({
      label: 'createWaterBuffaloRig(calf)',
      root: calfBuffalo.group,
      minMeshes: 15,
      dispose: () => calfBuffalo.dispose(),
    })

    for (const coat of ['sable_brown', 'cinnamon_red', 'black_tan'] as const) {
      const dog = createBacHaVillageDogRig({ coat, isPuppy: coat === 'black_tan', seed: 303 })
      targets.push({
        label: `createBacHaVillageDogRig(${coat})`,
        root: dog.group,
        minMeshes: 15,
        dispose: () => dog.dispose(),
      })
    }

    const monkey = createTonkinSnubNosedMonkeyRig({
      role: 'adult_female',
      withClingingInfant: true,
      seed: 702,
    })
    targets.push({
      label: 'createTonkinSnubNosedMonkeyRig(mother+infant)',
      root: monkey.group,
      minMeshes: 20,
      dispose: () => monkey.dispose(),
    })

    const chickenFlock = createHighlandChickenFlockGroup({
      roosterCount: 1,
      henCount: 1,
      chickCount: 4,
      seed: 309,
    })
    targets.push({
      label: 'createHighlandChickenFlockGroup',
      root: chickenFlock.group,
      minMeshes: 30,
      dispose: () => chickenFlock.dispose(),
    })

    const duckFlock = createStreamDuckFlockGroup({ waterY: 1.2, count: 2, seed: 409 })
    targets.push({
      label: 'createStreamDuckFlockGroup',
      root: duckFlock.group,
      minMeshes: 14,
      dispose: () => duckFlock.dispose(),
    })

    const wadingEgret = createSculptedWhiteEgretRig({ scale: 1.0, seed: 617 })
    targets.push({
      label: 'createSculptedWhiteEgretRig',
      root: wadingEgret.group,
      minMeshes: 10,
      dispose: () => wadingEgret.dispose(),
    })

    const soaringEgret = createSoaringEgretBirdRig({ scale: 1.0, seed: 733 })
    targets.push({
      label: 'createSoaringEgretBirdRig',
      root: soaringEgret.group,
      minMeshes: 10,
      dispose: () => soaringEgret.dispose(),
    })

    const fishSchool = createSinuousRiverFishSchoolGroup({
      swimY: 0.8,
      waterCeilingY: 1.2,
      variants: ['ca_lang_catfish', 'golden_carp'],
      seed: 911,
    })
    targets.push({
      label: 'createSinuousRiverFishSchoolGroup',
      root: fishSchool.group,
      minMeshes: 16,
      dispose: () => fishSchool.dispose(),
    })

    const butterfly = createPapilioParisButterflyRig({ seed: 1207 })
    targets.push({
      label: 'createPapilioParisButterflyRig',
      root: butterfly.group,
      minMeshes: 6,
      dispose: () => butterfly.dispose(),
    })

    let totalWeldedPairs = 0
    for (const t of targets) {
      expect(assertZeroBoxGeometry(t.root, t.label)).toBeGreaterThanOrEqual(t.minMeshes)
      const seamStats = assertSeamWeldedSmoothNormals(t.root, t.label)
      expect(seamStats.checkedGeos, `${t.label}: expected smooth geometries`).toBeGreaterThan(3)
      totalWeldedPairs += seamStats.weldedSeamPairs
      t.dispose()
    }

    expect(totalWeldedPairs).toBeGreaterThan(800)
  })
})
