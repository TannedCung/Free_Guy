import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import type { GhibliCharacterSpec } from './CharacterStudioContracts'
import { assembleCharacterInStudio } from './SkeletonRigStudio'
import { getTayIndigoWeaveTexture } from './VernacularAtelier'
import { createNaHangTourBoatGroup, createTouristPierGroup } from '../objects/FloatingVillageAndBoats'

function makeBaseSpec(overrides?: Partial<GhibliCharacterSpec>): GhibliCharacterSpec {
  return {
    stature: 'average',
    heightM: 1.64,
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
    headgearColor: '#304970',
    attire: {
      style: 'tay_cham_indigo_tunic',
      primaryColor: '#304970',
      secondaryColor: '#b84b36',
      accentColor: '#d4ab52',
      trouserColor: '#253652',
      shoeColor: '#352724',
    },
    heldProp: 'none',
    ...overrides,
  }
}

describe('Character Studio & Waterfront Polish Verification', () => {
  it('enforces Studio Ghibli head proportions, slimmed shoulders, and materialRole tagging', () => {
    const adultRig = assembleCharacterInStudio(makeBaseSpec({ heightM: 1.65 }))
    const youthRig = assembleCharacterInStudio(
      makeBaseSpec({
        heightM: 1.5,
        face: { ...makeBaseSpec().face, ageCharacter: 'youth' },
      }),
    )
    const childRig = assembleCharacterInStudio(
      makeBaseSpec({
        heightM: 1.25,
        stature: 'short',
        face: { ...makeBaseSpec().face, ageCharacter: 'child' },
      }),
    )

    expect(adultRig.headR).toBeCloseTo(0.088 * 1.65, 4)
    expect(youthRig.headR).toBeCloseTo(0.095 * 1.5, 4)
    expect(childRig.headR).toBeCloseTo(0.108 * 1.25, 4)

    // Slimmed shoulder span (`halfTorsoW * 0.94 * 0.84`)
    expect(adultRig.shoulderSpanHalfX).toBeCloseTo(adultRig.halfTorsoW * 0.94 * 0.84, 4)

    const seenRoles = new Set<string>()
    adultRig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        const role = obj.material.userData.__ghibliMaterialRole
        if (typeof role === 'string') seenRoles.add(role)
      }
    })
    expect(seenRoles.has('skin')).toBe(true)
    expect(seenRoles.has('cloth')).toBe(true)
    expect(seenRoles.has('hair')).toBe(true)

    adultRig.dispose()
    youthRig.dispose()
    childRig.dispose()
  })

  it('removes opaque CircleGeometry lens discs on eyewear and extends river_fisher_shirt hem', () => {
    const spec = makeBaseSpec({
      face: { ...makeBaseSpec().face, glasses: 'safety_clear' },
      attire: { ...makeBaseSpec().attire, style: 'river_fisher_shirt' },
      headgear: 'non_la_conical',
    })
    const rig = assembleCharacterInStudio(spec)
    let circleGeoCount = 0
    let foundFisherHem = false
    rig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry.type === 'CircleGeometry') {
          circleGeoCount++
        }
        if (obj.name === 'atelier_riverFisherShirtHem') {
          foundFisherHem = true
        }
      }
    })
    expect(circleGeoCount).toBe(0)
    expect(foundFisherHem).toBe(true)

    const indigoTex = getTayIndigoWeaveTexture()
    expect(indigoTex).toBeDefined()
    rig.dispose()
  })

  it('populates manned crew on Na Hang cruisers & sampans and enriches the Hào Nam tourist pier', () => {
    const sampan = createNaHangTourBoatGroup({ variant: 'wooden_sampan' })
    const cruiser = createNaHangTourBoatGroup({ variant: 'hao_nam_cruiser' })
    const pier = createTouristPierGroup()

    expect(sampan.namedNodes.boatCrew).toBeDefined()
    expect(cruiser.namedNodes.boatCrew).toBeDefined()
    expect(pier.namedNodes.ticketWaitingPavilion.children.length).toBeGreaterThan(25)
    expect(pier.namedNodes.articulatedGangway.children.length).toBeGreaterThan(8)
  })
})
