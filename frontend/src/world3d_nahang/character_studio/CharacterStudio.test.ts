import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  DEFAULT_GHIBLI_DIORAMA_SCALE,
  TWO_PI,
  type BuiltGhibliCharacterRig,
  type CharacterActivityPose,
  type GhibliAttireStyle,
  type GhibliBodyBuild,
  type GhibliCharacterSpec,
  type GhibliHairStyle,
  type GhibliHeadgear,
  type GhibliHeldProp,
  type HandGripMode,
  type StudioCharacterRig,
} from './CharacterStudioContracts'
import { assembleCharacterInStudio } from './SkeletonRigStudio'
import {
  animateGhibliCharacterWalkZeroGC,
  applyHandGripPoseZeroGC,
  isStudioCharacterRig,
  solveCharacterMotionZeroGC,
} from './MotionEngine'
import {
  getLinenApronAndPlaidTexture,
  getRedDaoBrocadeTexture,
  getRitualRobeTapestryTexture,
  getTayIndigoWeaveTexture,
  getWovenBambooGuiTexture,
} from './VernacularAtelier'
import {
  HERO_PERSONAS_CATALOG,
  resolveSimulationAgentStudioSpec,
} from './HeroPersonasCatalog'
import {
  CRAFT_ARTISAN_ROLES,
  createArticulatedScooterRiderGroup,
  createNaHangCraftArtisanGroup,
} from './CraftArtisansCatalog'
import {
  GHIBLI_CHARACTERS_SHOWCASE_SPEC,
  createGhibliCharactersShowcaseGroup,
} from '../objects/GhibliCharacterRig'
import { createNaHangAgentAvatars } from '../AgentAvatar3D'
import {
  DEFAULT_PLAYER_PRESETS,
  createNaHangPlayerController,
  resolvePlayerStudioProfile,
} from '../PlayerController'
import { getNaHangWorldModel } from '../core/worldModel'
import type { Agent } from '../../api/simulations'

const ALL_ATTIRE_STYLES: readonly GhibliAttireStyle[] = [
  'evn_inspector_vest',
  'tay_cham_indigo_tunic',
  'dao_do_ceremonial_tunic',
  'dao_shaman_ritual_robe',
  'shan_tea_harvester_tunic',
  'hv_grid_coveralls',
  'barista_linen_apron',
  'river_fisher_shirt',
  'skipper_life_vest',
  'plein_air_smock',
  'school_scarf_uniform',
]

const ALL_HELD_PROPS: readonly GhibliHeldProp[] = [
  'dam_clipboard_gauge',
  'woven_brocade_basket',
  'hv_insulated_meter',
  'phin_coffee_tray',
  'bamboo_fish_trap',
  'coiled_mooring_rope',
  'plein_air_sketchbook',
  'school_satchel_pinwheel',
  'bamboo_wine_ladle',
  'dao_drum_beater_bell',
  'shan_tea_gui_basket',
  'bamboo_flute_sao',
  'dan_tinh_lute',
  'loom_shuttle_beater',
  'forging_tongs_hammer',
  'tea_roasting_paddle',
  'bamboo_fishing_rod',
  'none',
]

const ALL_HAIR_STYLES: readonly GhibliHairStyle[] = [
  'tay_chignon_bun',
  'short_parted',
  'cropped_neat',
  'wavy_bob',
  'braided_pigtails',
  'windswept_fringe',
  'dao_shaved_forehead',
  'elder_silver_bun',
  'long_indigo_braid',
]

const ALL_HEADGEAR: readonly GhibliHeadgear[] = [
  'evn_hard_hat',
  'khan_cham_tay',
  'non_la_conical',
  'skipper_visored_cap',
  'canvas_sun_hat',
  'khan_do_dao_turban',
  'dao_ritual_crown',
  'none',
]

const ALL_ACTIVITY_POSES: readonly CharacterActivityPose[] = [
  'locomotion',
  'conversing',
  'waving',
  'inspecting_clipboard',
  'serving_phin_coffee',
  'fishing_trap',
  'fishing_rod_cast',
  'sketching_easel',
  'playing_flute',
  'playing_dan_tinh',
  'weaving_loom',
  'distilling_wine',
  'drumming_ritual',
  'roasting_tea',
  'forging_iron',
  'riding_scooter',
  'seated_rest',
]

const ALL_GRIP_MODES: readonly HandGripMode[] = [
  'relaxed_open',
  'cylindrical_grip',
  'pinch_delicate',
  'tray_palm_up',
  'flute_fingered',
  'lute_neck_pluck',
]

function makeSpec(overrides?: Partial<GhibliCharacterSpec>): GhibliCharacterSpec {
  return {
    stature: 'average',
    heightM: 1.62,
    bodyBuild: 'athletic',
    widthScale: 1.0,
    face: {
      skinTone: '#e8c4a6',
      irisColor: '#3a281d',
      blushColor: '#e29482',
      expression: 'warm_smile',
      eyeShape: 'round_warm',
      browArch: 'soft_arch',
      noseProfile: 'straight_bridge',
      ageCharacter: 'adult',
      earrings: 'silver_hoop',
      glasses: 'none',
      facialHair: 'none',
    },
    hairStyle: 'tay_chignon_bun',
    hairColor: '#1d1c22',
    headgear: 'khan_cham_tay',
    headgearColor: '#21314d',
    attire: {
      style: 'tay_cham_indigo_tunic',
      primaryColor: '#233452',
      secondaryColor: '#171f2e',
      accentColor: '#d4ab52',
      trouserColor: '#1b273d',
      shoeColor: '#352724',
    },
    heldProp: 'none',
    ...overrides,
  }
}

function computeLowestFootWorldY(rig: StudioCharacterRig): number {
  rig.root.updateMatrixWorld(true)
  let minY = Infinity
  const v = new THREE.Vector3()
  for (const ankle of [rig.ankleL, rig.ankleR]) {
    ankle.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        const pos = obj.geometry.attributes.position as THREE.BufferAttribute | undefined
        if (!pos) return
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld)
          if (v.y < minY) minY = v.y
        }
      }
    })
  }
  return minY
}

function assertAllTransformsFinite(root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  root.traverse((obj) => {
    expect(Number.isFinite(obj.position.x)).toBe(true)
    expect(Number.isFinite(obj.position.y)).toBe(true)
    expect(Number.isFinite(obj.position.z)).toBe(true)
    expect(Number.isFinite(obj.rotation.x)).toBe(true)
    expect(Number.isFinite(obj.rotation.y)).toBe(true)
    expect(Number.isFinite(obj.rotation.z)).toBe(true)
    expect(Number.isFinite(obj.scale.x)).toBe(true)
    expect(Number.isFinite(obj.scale.y)).toBe(true)
    expect(Number.isFinite(obj.scale.z)).toBe(true)
    for (let i = 0; i < 16; i++) {
      expect(Number.isFinite(obj.matrixWorld.elements[i])).toBe(true)
    }
  })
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

function computeOutwardRadialNormalDot(mesh: THREE.Mesh): number {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute
  const norm = mesh.geometry.attributes.normal as THREE.BufferAttribute
  let dotSum = 0
  let samples = 0
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const r = Math.hypot(x, z)
    if (r > 1e-3) {
      dotSum += (norm.getX(i) * x + norm.getZ(i) * z) / r
      samples++
    }
  }
  return samples > 0 ? dotSum / samples : 1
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

function assertFaceUnoccludedByHairAndHeadgear(rig: StudioCharacterRig, contextLabel: string): void {
  rig.headPivot.updateMatrixWorld(true)
  const headInv = rig.headPivot.matrixWorld.clone().invert()
  const v = new THREE.Vector3()
  const headR = rig.headR

  for (const child of rig.headPivot.children) {
    if (!child.name.startsWith('atelierHair_') && !child.name.startsWith('atelierHeadgear_')) {
      continue
    }
    child.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible && obj.geometry) {
        const pos = obj.geometry.attributes.position as THREE.BufferAttribute | undefined
        if (!pos) return
        const toHeadLocal = headInv.clone().multiply(obj.matrixWorld)
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(toHeadLocal)
          // Frontal eye-nose-mouth window: |x| < 0.50*headR, y in [-0.30*headR, +0.22*headR]
          if (Math.abs(v.x) < 0.5 * headR && v.y > -0.3 * headR && v.y < 0.22 * headR) {
            expect(
              v.z,
              `${contextLabel}: ${child.name} occludes face/eyes at headPivot local (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)}) vs eyeZ=${(0.88 * headR).toFixed(3)}`,
            ).toBeLessThan(0.82 * headR)
          }
        }
      }
    })
  }
}

describe('CharacterStudio — 32-Joint Anatomy, Biomechanical IK, Atelier & Kazuo Oga QA', () => {
  beforeAll(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  afterAll(() => {
    vi.restoreAllMocks()
  })

  it('builds all 32+ anatomical joints cleanly across child, slender, athletic, stocky, plump, elder & seatedPose archetypes', () => {
    const archetypes: Array<{
      name: string
      spec: GhibliCharacterSpec
      seatedPose?: boolean
    }> = [
      {
        name: 'child',
        spec: makeSpec({
          stature: 'short',
          heightM: 1.24,
          bodyBuild: 'slender',
          face: {
            skinTone: '#efd0b4',
            irisColor: '#3a271d',
            blushColor: '#eb9a88',
            expression: 'cheerful',
            ageCharacter: 'child',
            eyeShape: 'bright_child',
            noseProfile: 'button',
          },
          hairStyle: 'braided_pigtails',
          headgear: 'none',
          attire: {
            style: 'school_scarf_uniform',
            primaryColor: '#f3efe6',
            secondaryColor: '#cc2929',
            accentColor: '#cc2929',
            trouserColor: '#223046',
            shoeColor: '#362c29',
          },
        }),
      },
      { name: 'slender', spec: makeSpec({ bodyBuild: 'slender', widthScale: 0.92 }) },
      { name: 'athletic', spec: makeSpec({ bodyBuild: 'athletic', widthScale: 1.0 }) },
      { name: 'stocky', spec: makeSpec({ bodyBuild: 'stocky', widthScale: 1.08 }) },
      { name: 'plump', spec: makeSpec({ bodyBuild: 'plump', widthScale: 1.14 }) },
      {
        name: 'elder',
        spec: makeSpec({
          stature: 'short',
          heightM: 1.54,
          bodyBuild: 'slender',
          face: {
            skinTone: '#deb896',
            irisColor: '#3b2b20',
            blushColor: '#d68f7c',
            expression: 'serene',
            ageCharacter: 'elder',
            eyeShape: 'wise_narrow',
            browArch: 'kind_droop',
            facialHair: 'wispy_beard',
          },
          hairStyle: 'elder_silver_bun',
          headgear: 'non_la_conical',
        }),
      },
      {
        name: 'seatedPose',
        spec: makeSpec({ bodyBuild: 'slender', heldProp: 'loom_shuttle_beater' }),
        seatedPose: true,
      },
    ]

    let childHeadRatio = 0
    let adultHeadRatio = 0

    for (const arch of archetypes) {
      const rig = assembleCharacterInStudio(arch.spec, {
        id: arch.name,
        seed: 42,
        seatedPose: arch.seatedPose,
      })

      expect(isStudioCharacterRig(rig)).toBe(true)

      // Verify all 32+ required anatomical joints & parent-child topology
      const requiredJoints: Array<[string, THREE.Object3D | null | undefined, THREE.Object3D]> = [
        ['pelvisGroup', rig.pelvisGroup, rig.bodyGroup],
        ['lumbarGroup', rig.lumbarGroup, rig.pelvisGroup],
        ['thoracicGroup', rig.thoracicGroup, rig.lumbarGroup],
        ['neckGroup', rig.neckGroup, rig.thoracicGroup],
        ['headPivot', rig.headPivot, rig.neckGroup],
        ['eyeGroupL', rig.eyeGroupL, rig.headPivot],
        ['eyeGroupR', rig.eyeGroupR, rig.headPivot],
        ['pupilL', rig.pupilL, rig.eyeGroupL],
        ['pupilR', rig.pupilR, rig.eyeGroupR],
        ['eyelidL', rig.eyelidL, rig.eyeGroupL],
        ['eyelidR', rig.eyelidR, rig.eyeGroupR],
        ['eyebrowL', rig.eyebrowL, rig.headPivot],
        ['eyebrowR', rig.eyebrowR, rig.headPivot],
        ['jawGroup', rig.jawGroup, rig.headPivot],
        ['clavicleL', rig.clavicleL, rig.thoracicGroup],
        ['clavicleR', rig.clavicleR, rig.thoracicGroup],
        ['shoulderL', rig.shoulderL, rig.clavicleL],
        ['shoulderR', rig.shoulderR, rig.clavicleR],
        ['elbowL', rig.elbowL, rig.shoulderL],
        ['elbowR', rig.elbowR, rig.shoulderR],
        ['wristL', rig.wristL, rig.elbowL],
        ['wristR', rig.wristR, rig.elbowR],
        ['thumbPivotL', rig.thumbPivotL, rig.wristL],
        ['thumbPivotR', rig.thumbPivotR, rig.wristR],
        ['fingersPivotL', rig.fingersPivotL, rig.wristL],
        ['fingersPivotR', rig.fingersPivotR, rig.wristR],
        ['propPivotL', rig.propPivotL, rig.wristL],
        ['propPivotR', rig.propPivotR, rig.wristR],
        ['hipL', rig.hipL, rig.pelvisGroup],
        ['hipR', rig.hipR, rig.pelvisGroup],
        ['kneeL', rig.kneeL, rig.hipL],
        ['kneeR', rig.kneeR, rig.hipR],
        ['ankleL', rig.ankleL, rig.kneeL],
        ['ankleR', rig.ankleR, rig.kneeR],
        ['heelPivotL', rig.heelPivotL, rig.ankleL],
        ['heelPivotR', rig.heelPivotR, rig.ankleR],
        ['ballToePivotL', rig.ballToePivotL, rig.heelPivotL],
        ['ballToePivotR', rig.ballToePivotR, rig.heelPivotR],
        ['backBasketPivot', rig.backBasketPivot, rig.thoracicGroup],
      ]

      expect(requiredJoints.length).toBeGreaterThanOrEqual(32)
      for (const [label, node, expectedParent] of requiredJoints) {
        expect(node, `${arch.name}: missing ${label}`).toBeInstanceOf(THREE.Object3D)
        expect(node?.parent, `${arch.name}: wrong parent for ${label}`).toBe(expectedParent)
      }

      // Backward-compatibility aliases
      expect(rig.spineGroup).toBe(rig.lumbarGroup)
      expect(rig.handL).toBe(rig.wristL)
      expect(rig.handR).toBe(rig.wristR)
      expect(rig.legL).toBe(rig.hipL)
      expect(rig.legR).toBe(rig.hipR)
      expect(rig.armL).toBe(rig.shoulderL)
      expect(rig.armR).toBe(rig.shoulderR)
      expect(rig.propPivot).toBe(rig.propPivotR)
      expect(rig.dioramaScale).toBeCloseTo(DEFAULT_GHIBLI_DIORAMA_SCALE, 5)

      if (arch.name === 'child') childHeadRatio = rig.headR / rig.heightM
      if (arch.name === 'athletic') adultHeadRatio = rig.headR / rig.heightM
      if (arch.name === 'elder') expect(rig.restThoracicKyphosisRad).toBeGreaterThan(0.04)

      assertAllTransformsFinite(rig.root)
      const matCount = assertKazuoOgaMaterials(rig.root)
      expect(matCount).toBeGreaterThan(8)

      rig.dispose()
    }

    // 5.2-head Miyazaki child canon has larger head-to-height ratio than 6.8-head adult canon
    expect(childHeadRatio).toBeGreaterThan(adultHeadRatio * 1.18)
  })

  it('maintains plantar stance-foot grounding within [-0.008m, +0.015m] at rest and across 64 walk & 64 run stride phases', () => {
    const builds: readonly GhibliBodyBuild[] = ['slender', 'athletic', 'stocky', 'plump']
    const footwearStyles: readonly GhibliAttireStyle[] = [
      'tay_cham_indigo_tunic', // upturned embroidered slipper
      'evn_inspector_vest', // work boot
      'school_scarf_uniform', // standard shoe
    ]

    for (let i = 0; i < builds.length; i++) {
      const build = builds[i]
      const style = footwearStyles[i % footwearStyles.length]
      const rig = assembleCharacterInStudio(
        makeSpec({
          bodyBuild: build,
          heightM: i === 0 ? 1.24 : 1.64,
          stature: i === 0 ? 'short' : 'average',
          attire: {
            style,
            primaryColor: '#253652',
            secondaryColor: '#c92d27',
            accentColor: '#e2b84e',
            trouserColor: '#1d283d',
            shoeColor: '#332622',
          },
        }),
        { seed: 100 + i, dioramaScale: DEFAULT_GHIBLI_DIORAMA_SCALE },
      )

      // 1. Initial assembled rest pose
      const initialMinY = computeLowestFootWorldY(rig)
      expect(initialMinY).toBeGreaterThanOrEqual(-0.008)
      expect(initialMinY).toBeLessThanOrEqual(0.015)

      // 2. Living idle (`gaitBlend = 0`)
      solveCharacterMotionZeroGC(rig, {
        stridePhaseRad: 0,
        gaitBlend: 0,
        elapsedSec: 1.5,
        dt: 1 / 60,
      })
      const idleMinY = computeLowestFootWorldY(rig)
      expect(idleMinY).toBeGreaterThanOrEqual(-0.008)
      expect(idleMinY).toBeLessThanOrEqual(0.015)

      // 3. 64 sampled stride phases [0 .. 2π) of Walk (`gaitBlend = 1, runBlend = 0`)
      for (let step = 0; step < 64; step++) {
        const phase = (step / 64) * TWO_PI
        solveCharacterMotionZeroGC(rig, {
          stridePhaseRad: phase,
          gaitBlend: 1,
          runBlend: 0,
          speedMps: 1.45,
          elapsedSec: step * (1 / 60),
          dt: 1 / 60,
        })
        const walkMinY = computeLowestFootWorldY(rig)
        expect(
          walkMinY,
          `Walk grounding out of bounds (${walkMinY.toFixed(5)}m) for ${build}/${style} at step ${step}`,
        ).toBeGreaterThanOrEqual(-0.008)
        expect(
          walkMinY,
          `Walk floating out of bounds (${walkMinY.toFixed(5)}m) for ${build}/${style} at step ${step}`,
        ).toBeLessThanOrEqual(0.015)

        // Physiological knee flexion: never hyperextends backward
        expect(rig.kneeL.rotation.x).toBeGreaterThanOrEqual(-1e-5)
        expect(rig.kneeR.rotation.x).toBeGreaterThanOrEqual(-1e-5)
      }

      // 4. 64 sampled stride phases [0 .. 2π) of Run (`gaitBlend = 1, runBlend = 1`)
      for (let step = 0; step < 64; step++) {
        const phase = (step / 64) * TWO_PI
        solveCharacterMotionZeroGC(rig, {
          stridePhaseRad: phase,
          gaitBlend: 1,
          runBlend: 1,
          speedMps: 4.5,
          elapsedSec: 2.0 + step * (1 / 60),
          dt: 1 / 60,
        })
        const runMinY = computeLowestFootWorldY(rig)
        expect(
          runMinY,
          `Run grounding out of bounds (${runMinY.toFixed(5)}m) for ${build}/${style} at step ${step}`,
        ).toBeGreaterThanOrEqual(-0.008)
        expect(
          runMinY,
          `Run floating out of bounds (${runMinY.toFixed(5)}m) for ${build}/${style} at step ${step}`,
        ).toBeLessThanOrEqual(0.015)

        expect(rig.kneeL.rotation.x).toBeGreaterThanOrEqual(-1e-5)
        expect(rig.kneeR.rotation.x).toBeGreaterThanOrEqual(-1e-5)
      }

      rig.dispose()
    }
  })

  it('builds all 11 attire styles, 9 hairstyles, 8 headgears & 16+ held props with strict Kazuo Oga materials and deterministic dispose()', () => {
    // Verify SSR-safe procedural gouache textures cache cleanly
    expect(getTayIndigoWeaveTexture()).toBe(getTayIndigoWeaveTexture())
    expect(getRedDaoBrocadeTexture()).toBe(getRedDaoBrocadeTexture())
    expect(getRitualRobeTapestryTexture()).toBe(getRitualRobeTapestryTexture())
    expect(getWovenBambooGuiTexture()).toBe(getWovenBambooGuiTexture())
    expect(getLinenApronAndPlaidTexture()).toBe(getLinenApronAndPlaidTexture())

    const totalCases = Math.max(
      ALL_ATTIRE_STYLES.length,
      ALL_HELD_PROPS.length,
      ALL_HAIR_STYLES.length,
      ALL_HEADGEAR.length,
    )

    for (let i = 0; i < totalCases; i++) {
      const attireStyle = ALL_ATTIRE_STYLES[i % ALL_ATTIRE_STYLES.length]
      const heldProp = ALL_HELD_PROPS[i % ALL_HELD_PROPS.length]
      const hairStyle = ALL_HAIR_STYLES[i % ALL_HAIR_STYLES.length]
      const headgear = ALL_HEADGEAR[i % ALL_HEADGEAR.length]

      const rig = assembleCharacterInStudio(
        makeSpec({
          hairStyle,
          headgear,
          heldProp,
          face: {
            skinTone: '#e5bf9e',
            irisColor: '#36241a',
            blushColor: '#de8e7b',
            expression: i % 2 === 0 ? 'warm_smile' : 'focused',
            glasses: i % 3 === 0 ? 'round_wire' : i % 3 === 1 ? 'safety_clear' : 'none',
            facialHair: i % 4 === 0 ? 'wispy_beard' : i % 4 === 1 ? 'mustache' : 'none',
            earrings: i % 3 === 0 ? 'dao_tassel_stud' : 'silver_hoop',
          },
          attire: {
            style: attireStyle,
            primaryColor: '#233452',
            secondaryColor: '#c42e28',
            accentColor: '#e2b64d',
            trouserColor: '#1d293e',
            shoeColor: '#342622',
          },
        }),
        { seed: 200 + i },
      )

      if (heldProp !== 'none') {
        const totalPropChildren =
          rig.propPivotL.children.length +
          rig.propPivotR.children.length +
          rig.backBasketPivot.children.length
        expect(totalPropChildren, `Expected attached prop geometry for ${heldProp}`).toBeGreaterThan(
          0,
        )
      }
      if (heldProp === 'school_satchel_pinwheel') {
        expect(rig.pinwheelRotor).not.toBeNull()
      }

      assertAllTransformsFinite(rig.root)
      assertFaceUnoccludedByHairAndHeadgear(rig, `${attireStyle}/${hairStyle}/${headgear}`)

      // Verify outward-facing LatheGeometry normals on limb, sleeve & trouser tubes (never inside-out)
      rig.bodyGroup.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh &&
          obj.visible &&
          (obj.name === 'bareForearmL' ||
            obj.name === 'baseThighL' ||
            obj.parent?.name === 'atelier_upperSleeve' ||
            obj.parent?.name === 'atelier_foreSleeve' ||
            obj.parent?.name === 'atelier_thighTrouser' ||
            obj.parent?.name === 'atelier_calfTrouser')
        ) {
          // Only check primary Lathe/tube meshes (not small Torus/Box trims)
          if (obj.parent?.children[0] === obj || obj.name.startsWith('ba')) {
            expect(
              computeOutwardRadialNormalDot(obj),
              `Inverted inward normals on ${obj.name || obj.parent?.name}`,
            ).toBeGreaterThan(0.2)
          }
        }
      })

      const standardMatCount = assertKazuoOgaMaterials(rig.root)
      expect(standardMatCount).toBeGreaterThan(8)

      // Spy on geometry & material disposal to verify deterministic cleanup
      let disposedGeos = 0
      let disposedMats = 0
      const seenGeos = new Set<THREE.BufferGeometry>()
      const seenMats = new Set<THREE.Material>()
      rig.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.geometry && !seenGeos.has(obj.geometry)) {
            seenGeos.add(obj.geometry)
            const orig = obj.geometry.dispose.bind(obj.geometry)
            vi.spyOn(obj.geometry, 'dispose').mockImplementation(() => {
              disposedGeos++
              orig()
            })
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (const m of mats) {
            if (m && !seenMats.has(m)) {
              seenMats.add(m)
              const origM = m.dispose.bind(m)
              vi.spyOn(m, 'dispose').mockImplementation(() => {
                disposedMats++
                origM()
              })
            }
          }
        }
      })

      rig.dispose()
      expect(disposedGeos).toBe(seenGeos.size)
      expect(disposedMats).toBe(seenMats.size)
    }
  })

  it('executes all 16 CharacterActivityPoses, all 6 HandGripModes, slope/turn adaptation & legacy wrapper without NaNs', () => {
    const rig = assembleCharacterInStudio(
      makeSpec({
        attire: {
          style: 'dao_do_ceremonial_tunic',
          primaryColor: '#1e283b',
          secondaryColor: '#c92626',
          accentColor: '#e6dcc5',
          trouserColor: '#182131',
          shoeColor: '#2d2221',
        },
        headgear: 'khan_do_dao_turban',
        heldProp: 'school_satchel_pinwheel',
      }),
      { seed: 77 },
    )

    for (const grip of ALL_GRIP_MODES) {
      applyHandGripPoseZeroGC(rig, grip, grip, 0.5)
      assertAllTransformsFinite(rig.root)
    }

    for (let p = 0; p < ALL_ACTIVITY_POSES.length; p++) {
      const pose = ALL_ACTIVITY_POSES[p]
      for (let frame = 0; frame < 6; frame++) {
        animateGhibliCharacterWalkZeroGC(rig, {
          stridePhaseRad: frame * 0.45,
          gaitBlend: pose === 'locomotion' ? 0.85 : 0.0,
          speedMps: pose === 'locomotion' ? 3.6 : 0.0,
          turnRateRadPerSec: frame % 2 === 0 ? 1.4 : -1.2,
          groundSlopeRad: frame % 2 === 0 ? 0.22 : -0.18,
          footGroundOffsetYL: 0.03,
          footGroundOffsetYR: -0.02,
          elapsedSec: p * 1.2 + frame * (1 / 30),
          dt: 1 / 30,
          gust: 0.45,
          activityPose: pose,
          activityPhase: frame * 0.7,
          talkIntensity: 0.85,
        })
      }
      assertAllTransformsFinite(rig.root)
    }

    // Verify anti-clipping tunic hem ordering during standing stride
    solveCharacterMotionZeroGC(rig, {
      stridePhaseRad: 0.15,
      gaitBlend: 1,
      runBlend: 0.5,
      elapsedSec: 5.0,
      dt: 0,
      activityPose: 'locomotion',
    })
    if (rig.tunicHemFront && rig.tunicHemBack) {
      const minHipRx = Math.min(rig.hipL.rotation.x, rig.hipR.rotation.x, 0)
      const maxHipRx = Math.max(rig.hipL.rotation.x, rig.hipR.rotation.x, 0)
      expect(rig.tunicHemFront.rotation.x).toBeLessThanOrEqual(minHipRx + 1e-4)
      expect(rig.tunicHemBack.rotation.x).toBeGreaterThanOrEqual(maxHipRx - 1e-4)
    }

    rig.dispose()

    // Also verify legacy BuiltGhibliCharacterRig fallback path executes cleanly
    const mkG = () => new THREE.Group()
    const legacyRig: BuiltGhibliCharacterRig = {
      root: mkG(),
      bodyGroup: mkG(),
      pelvisGroup: mkG(),
      spineGroup: mkG(),
      headPivot: mkG(),
      hipL: mkG(),
      kneeL: mkG(),
      ankleL: mkG(),
      hipR: mkG(),
      kneeR: mkG(),
      ankleR: mkG(),
      shoulderL: mkG(),
      elbowL: mkG(),
      handL: mkG(),
      propPivotL: mkG(),
      shoulderR: mkG(),
      elbowR: mkG(),
      handR: mkG(),
      propPivotR: mkG(),
      legL: mkG(),
      legR: mkG(),
      armL: mkG(),
      armR: mkG(),
      propPivot: mkG(),
      pinwheelRotor: mkG(),
      eyelidL: mkG(),
      eyelidR: mkG(),
      tunicHemFront: mkG(),
      tunicHemBack: mkG(),
      sashTailPivot: mkG(),
      hairTailL: mkG(),
      hairTailR: mkG(),
      tasselL: mkG(),
      tasselR: mkG(),
      heightM: 1.65,
      scaledHeightM: 1.65,
      dioramaScale: 1.0,
      hipRestY: 0.78,
      hipHalfX: 0.1,
      upperLegLen: 0.37,
      lowerLegLen: 0.35,
      ankleHeight: 0.06,
      shoeToeZ: 0.14,
      shoeHeelZ: -0.05,
      restShoulderLPitch: 0,
      restShoulderLRoll: -0.06,
      restElbowLPitch: -0.15,
      restShoulderRPitch: 0,
      restShoulderRRoll: 0.06,
      restElbowRPitch: -0.15,
      restArmRPitchRad: 0,
      restArmRRollRad: 0.06,
      seed: 11,
      heldProp: 'none',
      attireStyle: 'tay_cham_indigo_tunic',
      headgear: 'khan_cham_tay',
      seatedPose: false,
      state: {
        hemFrontPitch: 0,
        hemBackPitch: 0,
        sashPitch: 0,
        sashRoll: 0,
        tasselPitch: 0,
        tasselRoll: 0,
        hairPitch: 0,
        pelvisSwayX: 0,
        spineTwistY: 0,
        blinkAmount: 0,
        idleBlend: 0,
      },
      nocturnalMaterials: [],
      dispose: () => {},
    }
    expect(isStudioCharacterRig(legacyRig)).toBe(false)
    animateGhibliCharacterWalkZeroGC(legacyRig, {
      stridePhaseRad: 1.1,
      gaitBlend: 1,
      elapsedSec: 2.0,
      dt: 1 / 60,
    })
    expect(Number.isFinite(legacyRig.pelvisGroup.position.y)).toBe(true)
  })

  it('Wave 2: verifies all 31 HeroPersonasCatalog villagers (8 core + 23 all-corner), bamboo_fishing_rod & fishing_rod_cast, LLM resolver & AgentAvatar3D runtime', () => {
    expect(HERO_PERSONAS_CATALOG).toHaveLength(31)

    const seenIds = new Set<string>()
    for (let i = 0; i < HERO_PERSONAS_CATALOG.length; i++) {
      const entry = HERO_PERSONAS_CATALOG[i]
      expect(entry.focalZone).toBeTruthy()
      expect(entry.corridorId).toBeTruthy()
      expect(seenIds.has(entry.id)).toBe(false)
      seenIds.add(entry.id)

      const rig = assembleCharacterInStudio(entry.appearance, {
        id: entry.id,
        seed: 300 + i,
      })
      expect(isStudioCharacterRig(rig)).toBe(true)
      assertFaceUnoccludedByHairAndHeadgear(rig, `HeroPersona:${entry.id}`)
      expect(assertKazuoOgaMaterials(rig.root)).toBeGreaterThan(8)
      assertZeroBoxGeometry(rig.root, `HeroPersona:${entry.id}`)
      assertSeamWeldedSmoothNormals(rig.root, `HeroPersona:${entry.id}`)

      solveCharacterMotionZeroGC(rig, {
        stridePhaseRad: 0.4,
        gaitBlend: 0,
        elapsedSec: 1.2,
        dt: 1 / 30,
        activityPose: entry.motionSignature.stationPose,
        activityPhase: 1.0,
      })
      assertAllTransformsFinite(rig.root)
      rig.dispose()
    }

    // Explicit bamboo_fishing_rod & fishing_rod_cast casting/mend choreography verification
    const anglerRig = assembleCharacterInStudio(
      makeSpec({
        headgear: 'non_la_conical',
        attire: {
          style: 'river_fisher_shirt',
          primaryColor: '#457463',
          secondaryColor: '#cdb175',
          accentColor: '#bd563e',
          trouserColor: '#374239',
          shoeColor: '#4d3525',
        },
        heldProp: 'bamboo_fishing_rod',
      }),
      { seed: 711 },
    )
    const rodGroup = anglerRig.propPivotR.getObjectByName('prop_bambooFishingRod')
    expect(rodGroup).toBeDefined()
    expect(rodGroup?.getObjectByName('prop_bambooRodBobber')).toBeDefined()
    expect(assertKazuoOgaMaterials(anglerRig.root)).toBeGreaterThan(12)
    assertZeroBoxGeometry(anglerRig.root, 'bamboo_fishing_rod')
    assertSeamWeldedSmoothNormals(anglerRig.root, 'bamboo_fishing_rod')

    for (let step = 0; step < 12; step++) {
      solveCharacterMotionZeroGC(anglerRig, {
        stridePhaseRad: 0,
        gaitBlend: 0,
        elapsedSec: step * 0.25,
        dt: 1 / 30,
        activityPose: 'fishing_rod_cast',
        activityPhase: step * 0.45,
      })
    }
    expect(anglerRig.shoulderR.rotation.x).toBeLessThan(-0.35)
    expect(anglerRig.shoulderL.rotation.x).toBeLessThan(-0.55)
    expect(anglerRig.state.gripModeR).toBe('cylindrical_grip')
    assertAllTransformsFinite(anglerRig.root)
    anglerRig.dispose()

    // Verify dynamic simulation agent cultural & age resolver
    const sampleAgents: Agent[] = [
      {
        id: 'dao_1',
        name: 'Triệu Thị Mẩy',
        first_name: 'Mẩy',
        last_name: 'Triệu',
        age: 34,
        innate: 'warm, creative Red Dao brocade weaver',
        currently: 'wearing Khăn đỏ turban and greeting neighbors',
        location: { maze: 'na_hang', x: 52, y: 64 },
      },
      {
        id: 'then_2',
        name: 'Nông Thị Then',
        first_name: 'Then',
        last_name: 'Nông',
        age: 62,
        innate: 'musical elder',
        currently: 'playing Đàn tính Hát Then by the stilt house',
        location: { maze: 'na_hang', x: 48, y: 60 },
      },
      {
        id: 'child_3',
        name: 'Bé Nam',
        first_name: 'Nam',
        last_name: 'Hoàng',
        age: 10,
        innate: 'energetic curious child',
        currently: 'running with pinwheel on Sông Gâm bridge',
        location: { maze: 'na_hang', x: 45, y: 72 },
      },
    ]

    for (let idx = 0; idx < sampleAgents.length; idx++) {
      const resolved = resolveSimulationAgentStudioSpec(sampleAgents[idx], idx)
      const rig = assembleCharacterInStudio(resolved.spec, { seed: 400 + idx })
      expect(isStudioCharacterRig(rig)).toBe(true)
      if (idx === 0) expect(resolved.spec.headgear).toBe('khan_do_dao_turban')
      if (idx === 2) expect(rig.ageCharacter).toBe('child')
      assertAllTransformsFinite(rig.root)
      rig.dispose()
    }

    // Step live AgentAvatar3D corridor & proximity social loop
    const world = getNaHangWorldModel()
    const cam = new THREE.PerspectiveCamera(45, 1.6, 0.5, 2000)
    cam.position.set(-560, 85, 360)
    cam.lookAt(-590, 52, 330)
    cam.updateMatrixWorld(true)

    const avatarsHandle = createNaHangAgentAvatars({ world })
    expect(avatarsHandle.avatars).toHaveLength(31)
    for (let step = 0; step < 8; step++) {
      avatarsHandle.update(1 / 30, step * (1 / 30), cam)
    }
    assertAllTransformsFinite(avatarsHandle.group)
    avatarsHandle.dispose()
  })

  it('Wave 2: verifies all 7 CraftArtisanRoles + workstations, scooter rider & 4-angle GhibliCharactersShowcaseGroup', () => {
    expect(CRAFT_ARTISAN_ROLES).toHaveLength(7)

    for (let i = 0; i < CRAFT_ARTISAN_ROLES.length; i++) {
      const role = CRAFT_ARTISAN_ROLES[i]
      const artisan = createNaHangCraftArtisanGroup({
        role,
        seed: 500 + i,
        includeWorkstation: true,
      })
      expect(isStudioCharacterRig(artisan.rig)).toBe(true)
      expect(artisan.workstationGroup).not.toBeNull()
      expect(assertKazuoOgaMaterials(artisan.group)).toBeGreaterThan(10)

      for (let step = 0; step < 8; step++) {
        artisan.update(1 / 30, step * (1 / 30))
      }
      assertAllTransformsFinite(artisan.group)

      if (!artisan.rig.seatedPose) {
        const minY = computeLowestFootWorldY(artisan.rig)
        expect(minY).toBeGreaterThanOrEqual(-0.008)
        expect(minY).toBeLessThanOrEqual(0.03)
      }
      artisan.dispose()
    }

    const scooterRider = createArticulatedScooterRiderGroup({
      shirtColor: '#294066',
      trouserColor: '#1d293e',
      headgear: 'khan_do_dao_turban',
      seed: 612,
    })
    expect(isStudioCharacterRig(scooterRider.rig)).toBe(true)
    for (let step = 0; step < 6; step++) {
      scooterRider.update(1 / 30, step * (1 / 30), 0.18, 7.2, 0.35)
    }
    assertAllTransformsFinite(scooterRider.group)
    expect(assertKazuoOgaMaterials(scooterRider.group)).toBeGreaterThan(8)
    scooterRider.dispose()

    const showcase = createGhibliCharactersShowcaseGroup()
    for (const key of Object.keys(GHIBLI_CHARACTERS_SHOWCASE_SPEC.detailInventory)) {
      expect(showcase.namedNodes[key], `Missing showcase namedNode: ${key}`).toBeDefined()
    }
    showcase.update(1 / 30, 2.4)
    assertAllTransformsFinite(showcase.group)
    expect(assertKazuoOgaMaterials(showcase.group)).toBeGreaterThan(40)
    showcase.dispose()
  })

  it('Wave 2: verifies PlayerController 32-joint Studio presets, Shift sprint, KeyF emotes & terrain slope grounding', () => {
    expect(DEFAULT_PLAYER_PRESETS.length).toBeGreaterThanOrEqual(12)
    for (const preset of DEFAULT_PLAYER_PRESETS) {
      const profile = resolvePlayerStudioProfile({
        name: preset.label,
        pronunciatio: preset.icon,
        styleIndex: preset.index,
        styleManuallyChosen: true,
      })
      expect(profile.studioSpec.attire.style).toBe(preset.studioSpec.attire.style)
    }

    const world = getNaHangWorldModel()
    const controller = createNaHangPlayerController({ world })
    const cam = new THREE.PerspectiveCamera(50, 1.6, 0.5, 2000)
    const drop = controller.dropPlaces[0]
    cam.position.set(drop.camPos[0], drop.camPos[1], drop.camPos[2])
    cam.lookAt(drop.x, drop.y + 1.5, drop.z)
    cam.updateMatrixWorld(true)

    const dropRes = controller.dropPlayerAt(
      {
        name: 'Red Dao Explorer',
        pronunciatio: '🌺',
        styleIndex: 1,
        backstory: 'Red Dao festival traveler wearing Khăn đỏ turban',
      },
      drop.x,
      drop.z,
      drop.yawRad,
    )
    expect(dropRes.snapped).toBe(false)
    expect(controller.hasActivePlayer()).toBe(true)

    // Walk -> Sprint (`shift` + `w` on La Cà Quán open promenade)
    const cafeDrop =
      controller.dropPlaces.find((p) => p.id === 'la_ca_quan_cafe') ?? controller.dropPlaces[0]
    controller.dropPlayerAt(
      {
        name: 'Red Dao Explorer',
        pronunciatio: '🌺',
        styleIndex: 1,
        backstory: 'Red Dao festival traveler wearing Khăn đỏ turban',
      },
      cafeDrop.x,
      cafeDrop.z,
      cafeDrop.yawRad,
    )
    cam.position.set(cafeDrop.camPos[0], cafeDrop.camPos[1], cafeDrop.camPos[2])
    cam.lookAt(cafeDrop.x, cafeDrop.y + 1.5, cafeDrop.z)
    cam.updateMatrixWorld(true)

    const sprintKeys = new Set<string>(['w', 'shift'])
    for (let step = 0; step < 20; step++) {
      controller.update(1 / 30, step * (1 / 30), cam, sprintKeys, true, 0.35)
    }
    const sprintSnap = controller.sampleTelemetry()
    expect(sprintSnap).not.toBeNull()
    expect(sprintSnap!.isRunning).toBe(true)

    // Verify 'waving' with a right-hand prop (Bà Liên / Anh Đức) waves with free LEFT arm instead of lifting basket overhead
    const basketRig = assembleCharacterInStudio(
      makeSpec({ heldProp: 'woven_brocade_basket' }),
      { seed: 88 },
    )
    solveCharacterMotionZeroGC(basketRig, {
      stridePhaseRad: 0,
      gaitBlend: 0,
      elapsedSec: 1.5,
      dt: 0,
      activityPose: 'waving',
      activityPhase: 1.0,
    })
    expect(basketRig.shoulderL.rotation.x).toBeLessThan(-1.5)
    expect(basketRig.shoulderR.rotation.x).toBeGreaterThan(-0.8)
    basketRig.dispose()

    // Stationary `KeyF` emote
    const idleKeys = new Set<string>()
    controller.triggerEmote()
    for (let step = 0; step < 6; step++) {
      controller.update(1 / 30, 1.0 + step * (1 / 30), cam, idleKeys, true, 0.25)
    }
    const emoteSnap = controller.sampleTelemetry()
    expect(emoteSnap?.activeEmote).not.toBeNull()
    assertAllTransformsFinite(controller.group)
    controller.dispose()
  })

  it('Smoothness & Anti-Block Gate: enforces zero raw BoxGeometry and seam-welded smooth normal continuity across all bodies, garments, headgear, props & workstations', () => {
    let totalWeldedPairs = 0

    // 1. All 11 attire styles + 9 hairstyles + 8 headgears on pure body/garment rigs (`heldProp: 'none'`)
    const garmentCases = Math.max(
      ALL_ATTIRE_STYLES.length,
      ALL_HAIR_STYLES.length,
      ALL_HEADGEAR.length,
    )
    for (let i = 0; i < garmentCases; i++) {
      const attireStyle = ALL_ATTIRE_STYLES[i % ALL_ATTIRE_STYLES.length]
      const hairStyle = ALL_HAIR_STYLES[i % ALL_HAIR_STYLES.length]
      const headgear = ALL_HEADGEAR[i % ALL_HEADGEAR.length]

      const rig = assembleCharacterInStudio(
        makeSpec({
          hairStyle,
          headgear,
          heldProp: 'none',
          attire: {
            style: attireStyle,
            primaryColor: '#233452',
            secondaryColor: '#c42e28',
            accentColor: '#e2b64d',
            trouserColor: '#1d293e',
            shoeColor: '#342622',
          },
        }),
        { seed: 700 + i },
      )

      const label = `GarmentSmooth(${attireStyle}/${hairStyle}/${headgear})`
      expect(assertZeroBoxGeometry(rig.root, label)).toBeGreaterThan(20)
      const seamStats = assertSeamWeldedSmoothNormals(rig.root, label)
      expect(seamStats.checkedGeos).toBeGreaterThan(15)
      expect(seamStats.weldedSeamPairs).toBeGreaterThan(50)
      totalWeldedPairs += seamStats.weldedSeamPairs
      rig.dispose()
    }

    // 2. All held props (`HeldPropAtelier`) & all 7 craft artisans + workstations (`CraftArtisansCatalog`)
    for (let i = 0; i < ALL_HELD_PROPS.length; i++) {
      const heldProp = ALL_HELD_PROPS[i]
      if (heldProp === 'none') continue
      const rig = assembleCharacterInStudio(makeSpec({ heldProp }), { seed: 800 + i })
      expect(assertZeroBoxGeometry(rig.root, `HeldPropSmooth(${heldProp})`)).toBeGreaterThan(20)
      const seamStats = assertSeamWeldedSmoothNormals(rig.root, `HeldPropSmooth(${heldProp})`)
      totalWeldedPairs += seamStats.weldedSeamPairs
      rig.dispose()
    }

    for (let i = 0; i < CRAFT_ARTISAN_ROLES.length; i++) {
      const role = CRAFT_ARTISAN_ROLES[i]
      const artisan = createNaHangCraftArtisanGroup({
        role,
        seed: 900 + i,
        includeWorkstation: true,
      })
      expect(assertZeroBoxGeometry(artisan.group, `CraftSmooth(${role})`)).toBeGreaterThan(25)
      const seamStats = assertSeamWeldedSmoothNormals(artisan.group, `CraftSmooth(${role})`)
      totalWeldedPairs += seamStats.weldedSeamPairs
      artisan.dispose()
    }

    expect(totalWeldedPairs).toBeGreaterThan(2000)
  })
})
