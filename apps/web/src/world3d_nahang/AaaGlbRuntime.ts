import * as THREE from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import {
  GHIBLI_COMMON_GLSL,
  GHIBLI_WIND_GLSL,
  bindSharedGhibliUniforms,
  createGhibliShaderUniforms,
  type GhibliShaderUniforms,
} from './GhibliMaterials'

/**
 * AAA Studio Ghibli GLB runtime (Track 3).
 *
 * The legacy `bindLoadedGlbToGhibliPipeline` swaps every glTF material for one palette-atlas
 * gouache material and disposes the original textures. That is correct for the low-poly
 * `ghibli-kit` but destroys the baked PBR maps (BaseColor / Normal / ORM / Emissive / alpha
 * cutouts) of the AAA assets. This module:
 *  - detects AAA GLBs (`asset.extras.fg_aaa`, scene/root `userData.fg_aaa`, WebP textures, or the
 *    filename allow-list),
 *  - keeps every PBR material + texture untouched and layers only a light Ghibli atmosphere hook
 *    (warm terminator, cool shadow lift, nocturnal lanterns, aerial perspective, rain wetness and a
 *    sky-tinted specular fallback because the world scene has no environment map),
 *  - clones skinned prototypes correctly (`SkeletonUtils.clone`) and keeps glTF animation clips in a
 *    side table (Object3D.clone JSON-copies `userData`, so clips must never live there),
 *  - offers a small `AaaAnimationController` around `THREE.AnimationMixer`.
 */

export const FG_AAA_EXTRAS_KEY = 'fg_aaa'

/** Every AAA GLB produced by the Na Hang pipeline (Phases A–D). Used when extras are unavailable. */
export const AAA_GLB_FILENAMES: ReadonlySet<string> = new Set([
  // Phase A — cast (16 locked 65-joint rigged GLBs)
  'ba_hoa_red_dao_matriarch.glb',
  'ba_hoa_aaa_hero.glb',
  'nahang_tay_weaver.glb',
  'nahang_evn_inspector.glb',
  'nahang_tay_schoolchild.glb',
  'nahang_fisherman.glb',
  'nahang_barista.glb',
  'nahang_sketch_artist.glb',
  'nahang_boat_skipper.glb',
  'nahang_grid_tech.glb',
  'sim_archetype_red_dao_woman.glb',
  'sim_archetype_shan_tea_harvester.glb',
  'sim_archetype_hat_then_musician.glb',
  'sim_archetype_ruou_distiller.glb',
  'sim_archetype_dao_ritual_master.glb',
  'sim_archetype_flute_youth.glb',
  'sim_archetype_blacksmith.glb',
  // Phase B — fauna
  'fauna_water_buffalo.glb',
  'fauna_bac_ha_dog.glb',
  'fauna_tonkin_monkey.glb',
  'fauna_mountain_egret.glb',
  'fauna_stream_duck.glb',
  'fauna_river_swallow.glb',
  'fauna_papilio_butterfly.glb',
  // Phase C — vehicles, architecture, foliage, props
  'vehicle_mountain_scooter.glb',
  'boat_hao_nam_cruiser.glb',
  'boat_wooden_sampan.glb',
  'vehicle_wooden_motorboat.glb',
  'tay_stilt_house_nha_san.glb',
  'tay_waterwheel_cluster.glb',
  'gam_river_bridge.glb',
  'floating_fish_raft.glb',
  'ruou_men_la_distillery.glb',
  'ghibli_weeping_willow.glb',
  'karst_limestone_boulder.glb',
  'vn_banana_grove_fruiting.glb',
  'ghibli_sunflower_cluster.glb',
  'ghibli_countryside_utility_pole.glb',
  'ghibli_rice_seedling_row.glb',
  // Track 1 — remaining houses + hydro (Phase D)
  'tay_stilt_house_terracotta.glb',
  'tay_stilt_house_homestay.glb',
  'laca_quan_lakeview_cafe.glb',
  'floating_restaurant_raft.glb',
  'tourist_pier_pavilion.glb',
  'nahang_camping_cluster.glb',
  'tho_cam_brocade_workshop.glb',
  'cultural_craft_pavilion.glb',
  'tay_watermill_forge.glb',
  'evn_powerhouse_342mw.glb',
  'spillway_headworks_4bay.glb',
  'cfrd_dam_spillway.glb',
  'powerhouse_220kv.glb',
])

export function normalizeGlbFilename(urlOrName: string): string {
  const noQuery = urlOrName.split(/[?#]/)[0]
  const base = noQuery.substring(noQuery.lastIndexOf('/') + 1)
  return base.toLowerCase()
}

export function isAaaGlbFilename(urlOrName: string | undefined | null): boolean {
  if (!urlOrName) return false
  return AAA_GLB_FILENAMES.has(normalizeGlbFilename(urlOrName))
}

/** Minimal structural view of a GLTFLoader result (keeps tests free of loader plumbing). */
export interface GltfLike {
  scene: THREE.Object3D
  animations?: THREE.AnimationClip[]
  asset?: { extras?: Record<string, unknown> } & Record<string, unknown>
  parser?: { json?: { extensionsUsed?: string[] } }
}

export function isGltfLike(value: unknown): value is GltfLike {
  if (!value || typeof value !== 'object') return false
  const v = value as { scene?: unknown; isObject3D?: boolean }
  return !v.isObject3D && v.scene instanceof THREE.Object3D
}

function hasAaaMarker(userData: Record<string, unknown> | undefined): boolean {
  return Boolean(userData && userData[FG_AAA_EXTRAS_KEY])
}

/** Scene root or its first two levels carry the `fg_aaa` extras marker. */
export function sceneHasAaaMarker(root: THREE.Object3D): boolean {
  if (hasAaaMarker(root.userData)) return true
  for (const child of root.children) {
    if (hasAaaMarker(child.userData)) return true
    for (const grand of child.children) {
      if (hasAaaMarker(grand.userData)) return true
    }
  }
  return false
}

/**
 * AAA detection: explicit `extras.fg_aaa` marker (stamped on every deployed GLB by
 * `optimize_and_deploy_glbs.py`) or `EXT_texture_webp` (only emitted by the AAA pipeline).
 * Does NOT blindly match by filename so legacy palette-atlas GLBs and existing unit-test mocks
 * keep their M1 shader-swap behavior untouched.
 */
export function isAaaGltf(gltf: GltfLike | THREE.Object3D): boolean {
  if (gltf instanceof THREE.Object3D) {
    return sceneHasAaaMarker(gltf)
  }
  if (hasAaaMarker(gltf.asset?.extras)) return true
  if (sceneHasAaaMarker(gltf.scene)) return true
  if (gltf.parser?.json?.extensionsUsed?.includes('EXT_texture_webp')) return true
  return false
}

// ---------------------------------------------------------------------------------------------
// Animation clip side-table (never stored in userData: Object3D.clone JSON-copies userData)
// ---------------------------------------------------------------------------------------------
const _clipsByRoot = new WeakMap<THREE.Object3D, THREE.AnimationClip[]>()

export function setAaaClips(root: THREE.Object3D, clips: THREE.AnimationClip[] | undefined): void {
  if (clips && clips.length > 0) {
    _clipsByRoot.set(root, clips)
  } else {
    _clipsByRoot.delete(root)
  }
}

export function getAaaClips(root: THREE.Object3D | null | undefined): THREE.AnimationClip[] {
  if (!root) return []
  return _clipsByRoot.get(root) ?? []
}

function containsSkinnedMesh(root: THREE.Object3D): boolean {
  let found = false
  root.traverse((n) => {
    if (!found && (n as THREE.SkinnedMesh).isSkinnedMesh) found = true
  })
  return found
}

/**
 * Clones an AAA prototype for one placement. Geometries, materials and textures stay shared;
 * skinned hierarchies are re-bound to the cloned skeleton. Clips are forwarded to the clone.
 */
export function cloneAaaPrototype(proto: THREE.Object3D): THREE.Object3D {
  const cloned = containsSkinnedMesh(proto) ? skeletonClone(proto) : proto.clone(true)
  setAaaClips(cloned, getAaaClips(proto))
  return cloned
}

// ---------------------------------------------------------------------------------------------
// Material binding
// ---------------------------------------------------------------------------------------------
export interface BindAaaGlbOptions {
  sharedUniforms?: GhibliShaderUniforms
  castShadow?: boolean
  receiveShadow?: boolean
  /** Strength of the warm terminator band (default 0.12 — subtler than matte gouache). */
  terminatorWarmth?: number
  /** Strength of the cool sky shadow lift (default 0.18). */
  shadowCoolTint?: number
  /** Aerial perspective scale (default 1.0, identical to the gouache world). */
  aerialScale?: number
  /** Adds a sky-tinted specular term for glossy/metal pixels when the material has no envMap. */
  skySpecularFallback?: boolean
}

export interface BindAaaGlbResult {
  materials: THREE.Material[]
  textures: THREE.Texture[]
  meshCount: number
  skinnedMeshCount: number
}

const FOLIAGE_MATERIAL_RE = /(leaf|leaves|frond|seedling|willow|petal|grass|foliage|canopy|fern|tress|bamboo_leaf|rice)/i

let _fallbackUniforms: GhibliShaderUniforms | null = null
function getFallbackUniforms(): GhibliShaderUniforms {
  if (!_fallbackUniforms) _fallbackUniforms = createGhibliShaderUniforms()
  return _fallbackUniforms
}

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'iridescenceMap',
] as const

export function collectAaaMaterialTextures(mat: THREE.Material, out: Set<THREE.Texture>): void {
  const rec = mat as unknown as Record<string, unknown>
  for (const slot of TEXTURE_SLOTS) {
    const tex = rec[slot]
    if (tex instanceof THREE.Texture) out.add(tex)
  }
}

export function isAaaPbrMaterial(mat: THREE.Material | null | undefined): boolean {
  return Boolean(mat?.userData?.__fgAaaPbr)
}

/**
 * Layers the Ghibli world atmosphere on top of an untouched PBR material: no albedo brush grain,
 * no roughness/metalness clamps, so copper stills, glazed jars, cornea glass and alpha-cut leaves
 * keep their baked look while still fogging, warming and lantern-lighting like the gouache world.
 */
export function attachAaaGhibliAtmosphereShader(
  material: THREE.MeshStandardMaterial,
  opts: {
    terminatorWarmth: number
    shadowCoolTint: number
    aerialScale: number
    skySpecular: boolean
    foliageWind: boolean
  }
): void {
  if (material.userData.__fgAaaHooked) return
  material.userData.__fgAaaHooked = true
  material.userData.__fgAaaPbr = true

  const prevKey = material.customProgramCacheKey?.bind(material)
  material.customProgramCacheKey = () =>
    `fg_aaa_v1_${opts.skySpecular ? 1 : 0}_${opts.foliageWind ? 1 : 0}_${prevKey ? prevKey() : ''}`

  material.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    const active =
      (material.userData.__ghibliUniforms as GhibliShaderUniforms | undefined) ?? getFallbackUniforms()
    bindSharedGhibliUniforms(shader.uniforms, active)
    shader.uniforms.uFgAaaTerminator = { value: opts.terminatorWarmth }
    shader.uniforms.uFgAaaShadowLift = { value: opts.shadowCoolTint }
    shader.uniforms.uFgAaaAerial = { value: opts.aerialScale }

    const windDecl = opts.foliageWind
      ? /* glsl */ `
        uniform float uTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        ${GHIBLI_WIND_GLSL}
      `
      : ''
    const windBody = opts.foliageWind
      ? /* glsl */ `
        {
          float fgAaaWindWeight = clamp(transformed.y * 0.42, 0.0, 1.0);
          if (fgAaaWindWeight > 0.001) {
            vec4 fgAaaOrigin = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              fgAaaOrigin = instanceMatrix * fgAaaOrigin;
            #endif
            fgAaaOrigin = modelMatrix * fgAaaOrigin;
            float fgAaaGust = sampleTravelingWindGust(fgAaaOrigin.xz, uTime, uWindDir, uWindStrength);
            vec2 fgAaaWindN = length(uWindDir) > 0.0001 ? normalize(uWindDir) : vec2(0.7071, 0.7071);
            float fgAaaSway = sin(uTime * 2.6 + fgAaaOrigin.x * 0.37 + fgAaaOrigin.z * 0.29);
            float fgAaaDisp = fgAaaWindWeight * (0.05 * fgAaaGust + 0.018 * uWindStrength * fgAaaSway);
            transformed.x += fgAaaWindN.x * fgAaaDisp;
            transformed.z += fgAaaWindN.y * fgAaaDisp;
          }
        }
      `
      : ''

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vFgAaaWorldPos;
        varying vec3 vFgAaaWorldNormal;
        ${windDecl}
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        ${windBody}
        `
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        {
          vec4 fgAaaLocal = vec4(transformed, 1.0);
          vec3 fgAaaLocalN = objectNormal;
          #ifdef USE_INSTANCING
            fgAaaLocal = instanceMatrix * fgAaaLocal;
            fgAaaLocalN = mat3(instanceMatrix) * fgAaaLocalN;
          #endif
          vFgAaaWorldPos = (modelMatrix * fgAaaLocal).xyz;
          vFgAaaWorldNormal = normalize(mat3(modelMatrix) * fgAaaLocalN);
        }
        `
      )

    // GHIBLI_COMMON_GLSL declares uTime/uWindStrength/uWindDir too; avoid duplicate declarations
    // in the fragment stage only (wind uniforms live in the vertex stage).
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vFgAaaWorldPos;
        varying vec3 vFgAaaWorldNormal;
        uniform float uFgAaaTerminator;
        uniform float uFgAaaShadowLift;
        uniform float uFgAaaAerial;
        ${GHIBLI_COMMON_GLSL}
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        diffuseColor.rgb *= mix(1.0, 0.86, uWetness * 0.7);
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 fgAaaN = normalize(vFgAaaWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
          ${
            opts.skySpecular
              ? /* glsl */ `
          {
            vec3 fgAaaV = normalize(cameraPosition - vFgAaaWorldPos);
            vec3 fgAaaR = reflect(-fgAaaV, fgAaaN);
            float fgAaaSkyT = clamp(fgAaaR.y * 0.5 + 0.5, 0.0, 1.0);
            vec3 fgAaaSky = mix(uSkyHorizonColor, uSkyZenithColor, fgAaaSkyT) * (0.25 + 0.75 * uDayFactor);
            float fgAaaGloss = 1.0 - clamp(roughnessFactor, 0.0, 1.0);
            vec3 fgAaaF0 = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
            float fgAaaFres = pow(1.0 - max(dot(fgAaaN, fgAaaV), 0.0), 5.0);
            vec3 fgAaaF = fgAaaF0 + (vec3(1.0) - fgAaaF0) * fgAaaFres * fgAaaGloss;
            outgoingLight += fgAaaSky * fgAaaF * (fgAaaGloss * fgAaaGloss) * (0.35 + 0.65 * metalnessFactor);
          }
          `
              : ''
          }
          outgoingLight = applyGhibliCastShadowCoolTint(outgoingLight, reflectedLight.directDiffuse, diffuseColor.rgb, 0.42);
          outgoingLight += computeGhibliTerminatorAndShadowLift(
            fgAaaN, vFgAaaWorldPos, diffuseColor.rgb, uFgAaaTerminator, uFgAaaShadowLift
          );
          outgoingLight += computeGhibliNocturnalLanternLight(fgAaaN, vFgAaaWorldPos, diffuseColor.rgb);
          outgoingLight = applyGhibliAerialPerspective(outgoingLight, vFgAaaWorldPos, uFgAaaAerial);
        }
        #include <opaque_fragment>
        `
      )
  }
  material.needsUpdate = true
}

/**
 * AAA counterpart of `bindLoadedGlbToGhibliPipeline`: keeps PBR materials/textures, enables
 * shadows, fixes glTF alpha-cut sorting, and attaches the light atmosphere hook.
 */
export function bindAaaGlbToGhibliPipeline(
  root: THREE.Object3D,
  options?: BindAaaGlbOptions
): BindAaaGlbResult {
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  let meshCount = 0
  let skinnedMeshCount = 0

  root.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    meshCount++
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshCount++
      // Pad bounding sphere once so animated limbs never pop out while preserving real GPU frustum culling!
      if (mesh.geometry && !mesh.geometry.userData.__paddedSkinnedSphere) {
        mesh.geometry.computeBoundingSphere()
        if (mesh.geometry.boundingSphere) {
          mesh.geometry.boundingSphere.radius = Math.max(
            mesh.geometry.boundingSphere.radius * 1.9,
            mesh.geometry.boundingSphere.radius + 1.4,
          )
        }
        mesh.geometry.userData.__paddedSkinnedSphere = true
      }
      mesh.frustumCulled = true
    }
    mesh.castShadow = options?.castShadow ?? true
    mesh.receiveShadow = options?.receiveShadow ?? true

    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const mat of list) {
      if (!mat || materials.has(mat)) continue
      materials.add(mat)
      collectAaaMaterialTextures(mat, textures)
      if (!(mat instanceof THREE.MeshStandardMaterial)) {
        mat.userData.__fgAaaPbr = true
        continue
      }
      // The world never fogs via THREE.Fog; aerial perspective lives in the shader hook.
      mat.fog = false
      if (mat.alphaTest > 0 && mat.transparent && mat.opacity >= 0.999) {
        // glTF MASK materials must not enter the transparent sort pass.
        mat.transparent = false
      }
      if (options?.sharedUniforms) {
        mat.userData.__ghibliUniforms = options.sharedUniforms
      }
      const isFoliage = mat.alphaTest > 0 || FOLIAGE_MATERIAL_RE.test(mat.name)
      attachAaaGhibliAtmosphereShader(mat, {
        terminatorWarmth: options?.terminatorWarmth ?? 0.12,
        shadowCoolTint: options?.shadowCoolTint ?? 0.18,
        aerialScale: options?.aerialScale ?? 1.0,
        skySpecular: (options?.skySpecularFallback ?? true) && !mat.envMap,
        foliageWind: isFoliage && !(mesh as THREE.SkinnedMesh).isSkinnedMesh,
      })
    }
  })

  root.userData.__fgAaaBound = true
  return {
    materials: [...materials],
    textures: [...textures],
    meshCount,
    skinnedMeshCount,
  }
}

// ---------------------------------------------------------------------------------------------
// Animation
// ---------------------------------------------------------------------------------------------
/** Finds the first clip whose name matches any preference (exact, then case-insensitive contains). */
export function findAaaClip(
  clips: readonly THREE.AnimationClip[],
  preferences: readonly string[]
): THREE.AnimationClip | null {
  for (const pref of preferences) {
    const exact = clips.find((c) => c.name === pref)
    if (exact) return exact
  }
  for (const pref of preferences) {
    const lower = pref.toLowerCase()
    const partial = clips.find((c) => c.name.toLowerCase().includes(lower))
    if (partial) return partial
  }
  return null
}

export type AaaMotionState = 'idle' | 'move' | 'action'

export const AAA_MOTION_CLIP_PREFERENCES: Record<AaaMotionState, readonly string[]> = {
  idle: ['Idle_Alive', 'Idle_Moored', 'Idle_Engine', 'Idle', 'Rest', 'Perch', 'Hover', 'Spin_Steady'],
  move: [
    'Walk_Natural',
    'Run_Natural',
    'Walk',
    'Trot',
    'Run',
    'Fly_Soar',
    'Fly_Flutter',
    'Fly',
    'Flap',
    'Swim',
    'Paddle',
    'Cruise_Lake',
    'Cruise_River',
    'Drive_Cruise',
    'Row_Scull',
    'Cruise',
    'Drive',
    'Row',
    'Spin_Brisk',
  ],
  action: [
    'Play_Wag',
    'Graze_Ruminate',
    'Reach_Greet',
    'Flap_Quack',
    'Dive_Swoop',
    'Glide_Soar',
    'Greet_Wave_Talk',
    'Work_Craft',
    'Helm_Turn',
    'Steer_Turn',
    'Wave',
    'Talk',
    'Dive',
    'Swoop',
    'Steer',
    'Turn',
    'Helm',
    'Forage',
    'Peck',
  ],
}

/**
 * All 16 canonical 65-joint Na Hang AAA Cast GLBs (deployed under `ghibli-kit/`).
 */
export const AAA_CAST_GLB_LIST: readonly string[] = [
  'ba_hoa_red_dao_matriarch.glb',
  'nahang_tay_weaver.glb',
  'nahang_evn_inspector.glb',
  'nahang_tay_schoolchild.glb',
  'nahang_fisherman.glb',
  'nahang_barista.glb',
  'nahang_sketch_artist.glb',
  'nahang_boat_skipper.glb',
  'nahang_grid_tech.glb',
  'sim_archetype_red_dao_woman.glb',
  'sim_archetype_shan_tea_harvester.glb',
  'sim_archetype_hat_then_musician.glb',
  'sim_archetype_ruou_distiller.glb',
  'sim_archetype_dao_ritual_master.glb',
  'sim_archetype_flute_youth.glb',
  'sim_archetype_blacksmith.glb',
]

/** Canonical direct mapping from Na Hang persona / artisan / player IDs to locked 65-joint AAA Cast GLBs. */
export const AAA_CAST_GLB_BY_PERSONA_ID: Readonly<Record<string, string>> = {
  ba_hoa: 'ba_hoa_red_dao_matriarch.glb',
  nahang_elder_weaver: 'ba_hoa_red_dao_matriarch.glb',
  ba_hoa_red_dao_matriarch: 'ba_hoa_red_dao_matriarch.glb',
  nahang_tay_weaver: 'nahang_tay_weaver.glb',
  tay_brocade_weaver: 'nahang_tay_weaver.glb',
  tay_artisan: 'nahang_tay_weaver.glb',
  nahang_evn_inspector: 'nahang_evn_inspector.glb',
  dam_engineer: 'nahang_evn_inspector.glb',
  nahang_tay_schoolchild: 'nahang_tay_schoolchild.glb',
  valley_sprinter: 'nahang_tay_schoolchild.glb',
  nahang_fisherman: 'nahang_fisherman.glb',
  cove_angler: 'nahang_fisherman.glb',
  sampan_boatman: 'nahang_fisherman.glb',
  nahang_barista: 'nahang_barista.glb',
  cafe_host: 'nahang_barista.glb',
  nahang_sketch_artist: 'nahang_sketch_artist.glb',
  explorer_artist: 'nahang_sketch_artist.glb',
  nahang_boat_skipper: 'nahang_boat_skipper.glb',
  river_skipper: 'nahang_boat_skipper.glb',
  cruiser_skipper: 'nahang_boat_skipper.glb',
  nahang_grid_tech: 'nahang_grid_tech.glb',
  grid_specialist: 'nahang_grid_tech.glb',
  sim_archetype_red_dao_woman: 'sim_archetype_red_dao_woman.glb',
  red_dao_explorer: 'sim_archetype_red_dao_woman.glb',
  sim_archetype_shan_tea_harvester: 'sim_archetype_shan_tea_harvester.glb',
  shan_tea_roaster: 'sim_archetype_shan_tea_harvester.glb',
  shan_tea_trekker: 'sim_archetype_shan_tea_harvester.glb',
  sim_archetype_hat_then_musician: 'sim_archetype_hat_then_musician.glb',
  tay_hat_then_singer: 'sim_archetype_hat_then_musician.glb',
  tay_hat_then_traveler: 'sim_archetype_hat_then_musician.glb',
  sim_archetype_ruou_distiller: 'sim_archetype_ruou_distiller.glb',
  tay_ruou_distiller: 'sim_archetype_ruou_distiller.glb',
  sim_archetype_dao_ritual_master: 'sim_archetype_dao_ritual_master.glb',
  dao_ritual_drummer: 'sim_archetype_dao_ritual_master.glb',
  dao_ritual_master: 'sim_archetype_dao_ritual_master.glb',
  sim_archetype_flute_youth: 'sim_archetype_flute_youth.glb',
  buffalo_flute_child: 'sim_archetype_flute_youth.glb',
  highland_flute_wanderer: 'sim_archetype_flute_youth.glb',
  sim_archetype_blacksmith: 'sim_archetype_blacksmith.glb',
  tay_dao_blacksmith: 'sim_archetype_blacksmith.glb',
}

export interface AaaCastSpecHint {
  attire?: { style?: string }
  headgear?: string
  heldProp?: string
  face?: { ageCharacter?: string; facialHair?: string }
}

function hashCastSeedFNV1a(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * Resolves a deterministic 65-joint AAA Cast GLB filename for ANY human character
 * (31 built-in villagers, external Django/FastAPI agents, Player archetypes, Craft Artisans,
 * boat crew, scooter riders, pond anglers) — guaranteeing 100% cast coverage with zero fallbacks.
 */
export function resolveAaaCastGlbFilenameForSpec(
  spec?: AaaCastSpecHint | null,
  personaId?: string | null,
  roleTitle?: string | null
): string {
  const idKey = (personaId ?? '').trim().toLowerCase()
  if (idKey && AAA_CAST_GLB_BY_PERSONA_ID[idKey]) {
    return AAA_CAST_GLB_BY_PERSONA_ID[idKey]
  }

  const prop = spec?.heldProp ?? ''
  if (prop === 'forging_tongs_hammer') return 'sim_archetype_blacksmith.glb'
  if (prop === 'dao_drum_beater_bell') return 'sim_archetype_dao_ritual_master.glb'
  if (prop === 'dan_tinh_lute') return 'sim_archetype_hat_then_musician.glb'
  if (prop === 'bamboo_flute_sao') return 'sim_archetype_flute_youth.glb'
  if (prop === 'bamboo_wine_ladle') return 'sim_archetype_ruou_distiller.glb'
  if (prop === 'shan_tea_gui_basket' || prop === 'tea_roasting_paddle') {
    return 'sim_archetype_shan_tea_harvester.glb'
  }
  if (prop === 'phin_coffee_tray') return 'nahang_barista.glb'
  if (prop === 'dam_clipboard_gauge') return 'nahang_evn_inspector.glb'
  if (prop === 'hv_insulated_meter') return 'nahang_grid_tech.glb'
  if (prop === 'plein_air_sketchbook') return 'nahang_sketch_artist.glb'
  if (prop === 'coiled_mooring_rope') return 'nahang_boat_skipper.glb'
  if (prop === 'bamboo_fish_trap' || prop === 'bamboo_fishing_rod') return 'nahang_fisherman.glb'
  if (prop === 'school_satchel_pinwheel') return 'nahang_tay_schoolchild.glb'
  if (prop === 'loom_shuttle_beater') return 'nahang_tay_weaver.glb'

  const attire = spec?.attire?.style ?? ''
  const headgear = spec?.headgear ?? ''
  const age = spec?.face?.ageCharacter ?? ''
  const facialHair = spec?.face?.facialHair ?? 'none'

  if (attire === 'dao_shaman_ritual_robe' || headgear === 'dao_ritual_crown') {
    return 'sim_archetype_dao_ritual_master.glb'
  }
  if (attire === 'dao_do_ceremonial_tunic' || headgear === 'khan_do_dao_turban') {
    return age === 'elder' ? 'ba_hoa_red_dao_matriarch.glb' : 'sim_archetype_red_dao_woman.glb'
  }
  if (attire === 'evn_inspector_vest') return 'nahang_evn_inspector.glb'
  if (attire === 'hv_grid_coveralls') return 'nahang_grid_tech.glb'
  if (attire === 'barista_linen_apron') return 'nahang_barista.glb'
  if (attire === 'skipper_life_vest' || headgear === 'skipper_visored_cap') {
    return 'nahang_boat_skipper.glb'
  }
  if (attire === 'plein_air_smock' || headgear === 'canvas_sun_hat') {
    return 'nahang_sketch_artist.glb'
  }
  if (attire === 'school_scarf_uniform' || age === 'child') return 'nahang_tay_schoolchild.glb'
  if (attire === 'shan_tea_harvester_tunic') return 'sim_archetype_shan_tea_harvester.glb'
  if (attire === 'river_fisher_shirt') return 'nahang_fisherman.glb'

  const hay = `${idKey} ${(roleTitle ?? '').toLowerCase()}`
  if (/blacksmith|forge|anvil|rèn/.test(hay)) return 'sim_archetype_blacksmith.glb'
  if (/distill|rượu|ruou|men lá|wine/.test(hay)) return 'sim_archetype_ruou_distiller.glb'
  if (/tea|chè|trà|shan/.test(hay)) return 'sim_archetype_shan_tea_harvester.glb'
  if (/then|lute|singer|musician|đàn tính/.test(hay)) return 'sim_archetype_hat_then_musician.glb'
  if (/flute|sáo/.test(hay)) return 'sim_archetype_flute_youth.glb'
  if (/ritual|drum|shaman|thầy|cấp sắc/.test(hay)) return 'sim_archetype_dao_ritual_master.glb'
  if (/dao|matriarch|bà hoa|ba_hoa/.test(hay)) {
    return age === 'elder' || /elder|matriarch|bà/.test(hay)
      ? 'ba_hoa_red_dao_matriarch.glb'
      : 'sim_archetype_red_dao_woman.glb'
  }
  if (/skipper|captain|ferry|cruiser|pier/.test(hay)) return 'nahang_boat_skipper.glb'
  if (/fish|angler|sampan|cove|net|bè cá/.test(hay)) return 'nahang_fisherman.glb'
  if (/barista|cafe|coffee|quán|la cà/.test(hay)) return 'nahang_barista.glb'
  if (/artist|sketch|paint|watercolor/.test(hay)) return 'nahang_sketch_artist.glb'
  if (/grid|220kv|substation|switchyard|tech/.test(hay)) return 'nahang_grid_tech.glb'
  if (/evn|dam|hydro|spillway|engineer|inspector/.test(hay)) return 'nahang_evn_inspector.glb'
  if (/school|child|student|kid|bé/.test(hay)) return 'nahang_tay_schoolchild.glb'
  if (/weaver|brocade|loom|thổ cẩm/.test(hay)) return 'nahang_tay_weaver.glb'

  if (age === 'youth') return 'sim_archetype_flute_youth.glb'
  if (attire === 'tay_cham_indigo_tunic' || headgear === 'khan_cham_tay') {
    if (facialHair && facialHair !== 'none') return 'sim_archetype_ruou_distiller.glb'
    if (age === 'elder') return 'ba_hoa_red_dao_matriarch.glb'
    return 'nahang_tay_weaver.glb'
  }
  if (headgear === 'evn_hard_hat') return 'nahang_evn_inspector.glb'
  if (headgear === 'non_la_conical') {
    return facialHair && facialHair !== 'none'
      ? 'nahang_fisherman.glb'
      : 'sim_archetype_shan_tea_harvester.glb'
  }

  const seedStr = idKey || roleTitle || `${attire}:${headgear}:${age}` || 'nahang_villager'
  return AAA_CAST_GLB_LIST[hashCastSeedFNV1a(seedStr) % AAA_CAST_GLB_LIST.length]
}

export function resolveAaaCastGlbUrlForSpec(
  spec?: AaaCastSpecHint | null,
  personaId?: string | null,
  roleTitle?: string | null,
  baseUrl = '/ghibli-kit'
): string {
  const filename = resolveAaaCastGlbFilenameForSpec(spec, personaId, roleTitle)
  return `${baseUrl.replace(/\/+$/, '')}/${filename}`
}

/**
 * Thin `AnimationMixer` wrapper with cross-fades and motion-state helpers. Deterministic: callers
 * drive time through `update(dt)` or `seek(t)`.
 */
export class AaaAnimationController {
  readonly mixer: THREE.AnimationMixer
  readonly clips: readonly THREE.AnimationClip[]
  private active: THREE.AnimationAction | null = null
  private activeState: AaaMotionState | null = null

  constructor(root: THREE.Object3D, clips?: readonly THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root)
    this.clips = clips ?? getAaaClips(root)
  }

  get clipNames(): string[] {
    return this.clips.map((c) => c.name)
  }

  get activeClipName(): string | null {
    return this.active?.getClip().name ?? null
  }

  get currentMotionState(): AaaMotionState | null {
    return this.activeState
  }

  play(nameOrPreferences: string | readonly string[], fadeSeconds = 0.25): THREE.AnimationAction | null {
    const prefs = typeof nameOrPreferences === 'string' ? [nameOrPreferences] : nameOrPreferences
    const clip = findAaaClip(this.clips, prefs)
    if (!clip) return null
    const next = this.mixer.clipAction(clip)
    if (this.active === next) return next
    next.reset()
    next.enabled = true
    next.setEffectiveWeight(1)
    next.play()
    if (this.active && fadeSeconds > 0) {
      this.active.crossFadeTo(next, fadeSeconds, false)
    } else if (this.active) {
      this.active.stop()
    }
    this.active = next
    return next
  }

  /** Picks idle / move / action clips; returns false when the asset has no matching clip. */
  setMotionState(state: AaaMotionState, fadeSeconds = 0.3): boolean {
    if (this.activeState === state && this.active) return true
    const action =
      this.play(AAA_MOTION_CLIP_PREFERENCES[state], fadeSeconds) ??
      (state !== 'idle' ? this.play(AAA_MOTION_CLIP_PREFERENCES.idle, fadeSeconds) : null)
    if (action) this.activeState = state
    return Boolean(action)
  }

  setTimeScale(scale: number): void {
    if (this.active && Number.isFinite(scale)) {
      this.active.timeScale = Math.max(0, scale)
    }
  }

  update(deltaSeconds: number): void {
    if (deltaSeconds > 0) this.mixer.update(deltaSeconds)
  }

  seek(timeSeconds: number): void {
    this.mixer.setTime(timeSeconds)
  }

  dispose(): void {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.mixer.getRoot())
    this.active = null
    this.activeState = null
  }
}

/** Creates a controller only when the root carries clips (static props return null). */
export function createAaaAnimationController(root: THREE.Object3D): AaaAnimationController | null {
  const clips = getAaaClips(root)
  if (clips.length === 0) return null
  return new AaaAnimationController(root, clips)
}
