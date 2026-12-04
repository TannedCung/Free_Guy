import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export interface NaHangTextures {
  roofClayTiles: THREE.Texture
  roofPalmThatch: THREE.Texture
  wallPlasterTimber: THREE.Texture
  stoneMasonry: THREE.Texture
  damConcreteWeathered: THREE.Texture
  karstLimestoneRock: THREE.Texture
  roadQl279Asphalt: THREE.Texture
}

export interface OpenCC0Models {
  quaterniusBamboo: THREE.Group
  quaterniusRiceCrop: THREE.Group
  quaterniusCornCrop: THREE.Group
  quaterniusWaterBuffalo: THREE.Group
  quaterniusForestDeer: THREE.Group
  quaterniusMarketStand: THREE.Group
  kenneyBambooStage: THREE.Group
}

export interface NaHangModels {
  tayStiltHouse: THREE.Group
  lakeviewCafe: THREE.Group
  pacTaTemple: THREE.Group
  benThuyenPavilion: THREE.Group
  naHangTouristBoat: THREE.Group
  hydroPowerhouse: THREE.Group
  ghibliCottageBakery: THREE.Group
  tonkinSnubNosedMonkey: THREE.Group
  naHangWhiteEgret: THREE.Group
  songGamGoldenCarp: THREE.Group
  naHangHighlandHorse: THREE.Group
  naHangFlyingEgret: THREE.Group
  naHangForestBird: THREE.Group
  naHangLakeDuck: THREE.Group
  naHangMountainGoat: THREE.Group
  openCC0: OpenCC0Models
}

export interface NaHangAssetBundle {
  textures: NaHangTextures
  models: NaHangModels
}

function loadRepeatingTexture(
  loader: THREE.TextureLoader,
  url: string,
  repeatX = 1,
  repeatY = 1,
): Promise<THREE.Texture> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping
        tex.wrapT = THREE.RepeatWrapping
        tex.colorSpace = THREE.SRGBColorSpace
        tex.repeat.set(repeatX, repeatY)
        tex.needsUpdate = true
        resolve(tex)
      },
      undefined,
      () => {
        // Fallback 1x1 white texture if asset server path is unreachable in unit tests
        const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
        fallback.needsUpdate = true
        resolve(fallback)
      },
    )
  })
}

function loadGltfGroup(
  loader: GLTFLoader,
  url: string,
  textures: NaHangTextures,
): Promise<THREE.Group> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh
            mesh.castShadow = true
            mesh.receiveShadow = true
            const mat = mesh.material as THREE.MeshStandardMaterial
            if (mat && mat.name) {
              if (mat.name.includes('roof_clay_tiles') || mat.name.includes('temple_red')) {
                mat.map = textures.roofClayTiles
              } else if (mat.name.includes('roof_thatch')) {
                mat.map = textures.roofPalmThatch
              } else if (mat.name.includes('wall_plaster')) {
                mat.map = textures.wallPlasterTimber
              } else if (mat.name.includes('stone_masonry') || mat.name.includes('footing_stone')) {
                mat.map = textures.stoneMasonry
              } else if (mat.name.includes('dam_concrete')) {
                mat.map = textures.damConcreteWeathered
              }
              mat.needsUpdate = true
            }
          }
        })
        resolve(root)
      },
      undefined,
      () => {
        resolve(new THREE.Group())
      },
    )
  })
}

/**
 * Loads a re-themed Open CC0 `.glb` asset (from Quaternius / Kenney), normalizes its world
 * bounding-box height to `targetHeightM` (and caps its horizontal footprint span to
 * `maxHorizontalSpanM` when specified so flat/wide crop tiles never explode horizontally),
 * centers its ground footprint at `(0, 0, 0)`, and softens PBR material roughness to match
 * our Studio Ghibli / Nintendo lighting.
 */
function loadOpenCC0GlbGroup(
  loader: GLTFLoader,
  url: string,
  targetHeightM: number,
  maxHorizontalSpanM?: number,
): Promise<THREE.Group> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const rawRoot = gltf.scene
        rawRoot.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh
            mesh.castShadow = true
            mesh.receiveShadow = true
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
            for (const m of mats) {
              const std = m as THREE.MeshStandardMaterial
              if (std && typeof std.roughness === 'number') {
                std.roughness = Math.max(std.roughness, 0.72)
                std.metalness = Math.min(std.metalness ?? 0.05, 0.08)
                std.needsUpdate = true
              }
            }
          }
        })
        rawRoot.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(rawRoot)
        const size = new THREE.Vector3()
        const center = new THREE.Vector3()
        box.getSize(size)
        box.getCenter(center)

        const container = new THREE.Group()
        const normalizedNode = new THREE.Group()
        if (size.y > 0.001) {
          rawRoot.position.set(-center.x, -box.min.y, -center.z)
          normalizedNode.add(rawRoot)
          const scaleY = targetHeightM / size.y
          const maxHoriz = Math.max(size.x, size.z, 0.001)
          const scaleXZ =
            typeof maxHorizontalSpanM === 'number'
              ? Math.min(scaleY, maxHorizontalSpanM / maxHoriz)
              : scaleY
          normalizedNode.scale.set(scaleXZ, scaleY, scaleXZ)
        } else {
          normalizedNode.add(rawRoot)
        }
        container.add(normalizedNode)
        resolve(container)
      },
      undefined,
      () => {
        resolve(new THREE.Group())
      },
    )
  })
}

/**
 * Loads all Phase 2.1 static assets (7 painted Studio Ghibli `.png` textures,
 * 7 multi-part architectural `.gltf` models, and 7 Theme-Gated & Palette-Modified
 * Open CC0 `.glb` assets from Quaternius & Kenney) from `/assets/na_hang/`.
 */
export async function loadNaHangStaticAssets(): Promise<NaHangAssetBundle> {
  const texLoader = new THREE.TextureLoader()
  const gltfLoader = new GLTFLoader()

  const [
    roofClayTiles,
    roofPalmThatch,
    wallPlasterTimber,
    stoneMasonry,
    damConcreteWeathered,
    karstLimestoneRock,
    roadQl279Asphalt,
  ] = await Promise.all([
    loadRepeatingTexture(texLoader, '/assets/na_hang/textures/roof_clay_tiles.png', 2, 2),
    loadRepeatingTexture(texLoader, '/assets/na_hang/textures/roof_palm_thatch.png', 2, 2),
    loadRepeatingTexture(texLoader, '/assets/na_hang/textures/wall_plaster_timber.png', 1, 1),
    loadRepeatingTexture(texLoader, '/assets/na_hang/textures/stone_masonry.png', 2, 2),
    loadRepeatingTexture(texLoader, '/assets/na_hang/textures/dam_concrete_weathered.png', 3, 2),
    loadRepeatingTexture(texLoader, '/assets/na_hang/textures/karst_limestone_rock.png', 2, 2),
    loadRepeatingTexture(texLoader, '/assets/na_hang/textures/road_ql279_asphalt.png', 1, 16),
  ])

  const textures: NaHangTextures = {
    roofClayTiles,
    roofPalmThatch,
    wallPlasterTimber,
    stoneMasonry,
    damConcreteWeathered,
    karstLimestoneRock,
    roadQl279Asphalt,
  }

  const [
    tayStiltHouse,
    lakeviewCafe,
    pacTaTemple,
    benThuyenPavilion,
    naHangTouristBoat,
    hydroPowerhouse,
    ghibliCottageBakery,
    tonkinSnubNosedMonkey,
    naHangWhiteEgret,
    songGamGoldenCarp,
    naHangHighlandHorse,
    naHangFlyingEgret,
    naHangForestBird,
    naHangLakeDuck,
    naHangMountainGoat,
    quaterniusBamboo,
    quaterniusRiceCrop,
    quaterniusCornCrop,
    quaterniusWaterBuffalo,
    quaterniusForestDeer,
    quaterniusMarketStand,
    kenneyBambooStage,
  ] = await Promise.all([
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/tay_stilt_house.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/lakeview_cafe.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/pac_ta_temple.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/ben_thuyen_pavilion.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/na_hang_tourist_boat.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/hydro_powerhouse.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/ghibli_cottage_bakery.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/tonkin_snub_nosed_monkey.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/na_hang_white_egret.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/song_gam_golden_carp.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/na_hang_highland_horse.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/na_hang_flying_egret.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/na_hang_forest_bird.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/na_hang_lake_duck.gltf', textures),
    loadGltfGroup(gltfLoader, '/assets/na_hang/models/na_hang_mountain_goat.gltf', textures),
    loadOpenCC0GlbGroup(gltfLoader, '/assets/na_hang/open_cc0/quaternius_bamboo.glb', 8.8, 6.6),
    loadOpenCC0GlbGroup(gltfLoader, '/assets/na_hang/open_cc0/quaternius_rice_crop.glb', 0.78, 1.35),
    loadOpenCC0GlbGroup(gltfLoader, '/assets/na_hang/open_cc0/quaternius_corn_crop.glb', 1.35, 1.15),
    loadOpenCC0GlbGroup(gltfLoader, '/assets/na_hang/open_cc0/quaternius_water_buffalo.glb', 1.64, 2.95),
    loadOpenCC0GlbGroup(gltfLoader, '/assets/na_hang/open_cc0/quaternius_forest_deer.glb', 1.34, 1.45),
    loadOpenCC0GlbGroup(gltfLoader, '/assets/na_hang/open_cc0/quaternius_market_stand.glb', 3.85, 4.4),
    loadOpenCC0GlbGroup(gltfLoader, '/assets/na_hang/open_cc0/kenney_bamboo_stage.glb', 6.2, 2.5),
  ])

  return {
    textures,
    models: {
      tayStiltHouse,
      lakeviewCafe,
      pacTaTemple,
      benThuyenPavilion,
      naHangTouristBoat,
      hydroPowerhouse,
      ghibliCottageBakery,
      tonkinSnubNosedMonkey,
      naHangWhiteEgret,
      songGamGoldenCarp,
      naHangHighlandHorse,
      naHangFlyingEgret,
      naHangForestBird,
      naHangLakeDuck,
      naHangMountainGoat,
      openCC0: {
        quaterniusBamboo,
        quaterniusRiceCrop,
        quaterniusCornCrop,
        quaterniusWaterBuffalo,
        quaterniusForestDeer,
        quaterniusMarketStand,
        kenneyBambooStage,
      },
    },
  }
}
