/**
 * Na Hang Living Diorama — GPU-Instanced Kazuo Oga Studio Ghibli World VFX Director
 * (`GhibliWorldVfxDirector.ts`)
 *
 * Implements 7 cohesive, zero-per-frame-GC, gouache GPU-instanced environmental VFX layers:
 *  1. Windborne Hoa Ban petals (`#f6cfd5`) & Bamboo leaves (`#6ba34a`) using `GHIBLI_WIND_GLSL`
 *  2. Curling Tày stilt-house `cổ diêm` & forge chimney woodsmoke + distillery steam
 *  3. Layered 3-stop cel gouache campfires (HDR > 1.3 for selective Bloom) + rising embers + nocturnal PointLights
 *  4. Nocturnal amber lantern halos & orbiting moths (strictly gated by `nocturnalGlow > 0.08`)
 *  5. Valley-hugging drifting river mist ribbons (peaking in `morning_valley_mist`, smooth 10m..26m camera fade)
 *  6. Camera-anchored volumetric rain ribbons + terrain/water-snapped raindrop splash rings (`rainIntensity > 0.05`)
 *  7. High-velocity spillway aerated ballistic spray droplets arcing off the ski-jump flip bucket
 */

import * as THREE from 'three'
import {
  GHIBLI_WIND_GLSL,
  bindSharedGhibliUniforms,
  type GhibliShaderUniforms,
  type NaHangTerrainAccess,
} from './GhibliMaterials'

export type GhibliVfxQualityTier = 'fast' | 'balanced' | 'high'

export interface GhibliVfxDiurnalPostPreset {
  readonly bloomIntensity: number
  readonly vignette: number
  readonly contrast: number
  readonly saturation: number
  readonly warmTintHex: string
}

export interface GhibliVfxPostProcessingSpec {
  readonly threeBloomThreshold: number
  readonly unityBloomThreshold: number
  readonly bloomRadius: number
  readonly bloomScatter: number
  readonly diurnal: {
    readonly day: GhibliVfxDiurnalPostPreset
    readonly dawn: GhibliVfxDiurnalPostPreset
    readonly golden_sunset: GhibliVfxDiurnalPostPreset
    readonly night: GhibliVfxDiurnalPostPreset
  }
}

export interface GhibliVfxTierBudget {
  readonly petals: number
  readonly smokePuffs: number
  readonly campfires: number
  readonly lanternHalos: number
  readonly valleyMistRibbons: number
  readonly rainSplashes: number
  readonly spillwayDroplets: number
}

export interface GhibliVfxWoodsmokeEmitter {
  readonly id: string
  readonly landmarkId: string
  readonly posXYZ: readonly number[]
  readonly unityPosXYZ?: readonly number[]
  readonly radiusM: number
  readonly riseHeightM: number
  readonly coupledToHearth?: boolean
  readonly isSteam?: boolean
}

export interface GhibliVfxCampfireEmitter {
  readonly id: string
  readonly landmarkId: string
  readonly posXYZ: readonly number[]
  readonly radiusM: number
  readonly flameHeightM: number
  readonly emberRate: number
}

export interface GhibliVfxLanternHaloAnchor {
  readonly id: string
  readonly posXYZ: readonly number[]
  readonly radiusM: number
  readonly colorHex: string
  readonly hasMoths: boolean
}

export interface GhibliVfxPetalZone {
  readonly id: string
  readonly centerXZ: readonly number[]
  readonly radiusM: number
  readonly minY: number
  readonly maxY: number
  readonly kind: 'hoa_ban_petal' | 'bamboo_leaf' | string
}

export interface GhibliVfxValleyMistRibbon {
  readonly id: string
  readonly posXYZ: readonly number[]
  readonly widthM: number
  readonly lengthM: number
  readonly yawRad: number
}

export interface GhibliVfxSpillwaySprayAnchor {
  readonly lipPosXYZ: readonly number[]
  readonly impactPosXYZ: readonly number[]
  readonly curtainWidthM: number
}

export interface GhibliVfxSpec {
  readonly schemaVersion: string
  readonly regionSlug: string
  readonly coordinateSystem: string
  readonly postProcessing?: GhibliVfxPostProcessingSpec
  readonly qualityBudgets: {
    readonly fast: GhibliVfxTierBudget
    readonly balanced: GhibliVfxTierBudget
    readonly high: GhibliVfxTierBudget
  }
  readonly woodsmokeEmitters: ReadonlyArray<GhibliVfxWoodsmokeEmitter>
  readonly campfireEmitters: ReadonlyArray<GhibliVfxCampfireEmitter>
  readonly lanternHaloAnchors: ReadonlyArray<GhibliVfxLanternHaloAnchor>
  readonly petalAndLeafZones: ReadonlyArray<GhibliVfxPetalZone>
  readonly valleyMistRibbons: ReadonlyArray<GhibliVfxValleyMistRibbon>
  readonly spillwaySprayAnchor: GhibliVfxSpillwaySprayAnchor
}

export const DEFAULT_NA_HANG_VFX_SPEC: GhibliVfxSpec = {
  schemaVersion: '1.0.0',
  regionSlug: 'na_hang',
  coordinateSystem: 'three_right_handed_y_up',
  postProcessing: {
    threeBloomThreshold: 1.04,
    unityBloomThreshold: 1.02,
    bloomRadius: 0.58,
    bloomScatter: 0.65,
    diurnal: {
      day: {
        bloomIntensity: 0.24,
        vignette: 0.12,
        contrast: 6,
        saturation: 5,
        warmTintHex: '#fff5e2',
      },
      dawn: {
        bloomIntensity: 0.3,
        vignette: 0.16,
        contrast: 7,
        saturation: 7,
        warmTintHex: '#ffe1c6',
      },
      golden_sunset: {
        bloomIntensity: 0.34,
        vignette: 0.18,
        contrast: 8,
        saturation: 9,
        warmTintHex: '#ffd1a1',
      },
      night: {
        bloomIntensity: 0.42,
        vignette: 0.22,
        contrast: 9,
        saturation: 4,
        warmTintHex: '#d7e3ff',
      },
    },
  },
  qualityBudgets: {
    fast: {
      petals: 48,
      smokePuffs: 36,
      campfires: 2,
      lanternHalos: 16,
      valleyMistRibbons: 10,
      rainSplashes: 32,
      spillwayDroplets: 40,
    },
    balanced: {
      petals: 110,
      smokePuffs: 72,
      campfires: 2,
      lanternHalos: 28,
      valleyMistRibbons: 20,
      rainSplashes: 64,
      spillwayDroplets: 90,
    },
    high: {
      petals: 180,
      smokePuffs: 112,
      campfires: 2,
      lanternHalos: 42,
      valleyMistRibbons: 32,
      rainSplashes: 96,
      spillwayDroplets: 140,
    },
  },
  woodsmokeEmitters: [
    {
      id: 'forge_chimney',
      landmarkId: 'tay_watermill_and_forge',
      posXYZ: [-629.65, 72.5, 224.45],
      unityPosXYZ: [-489.2, 49.0, -378.1],
      radiusM: 0.55,
      riseHeightM: 17.5,
      coupledToHearth: true,
    },
    {
      id: 'distillery_still_0',
      landmarkId: 'ruou_men_la_distillery_hero',
      posXYZ: [-582.4, 71.2, 252.8],
      radiusM: 0.42,
      riseHeightM: 10.5,
      isSteam: true,
    },
    {
      id: 'distillery_still_1',
      landmarkId: 'ruou_men_la_distillery_hero',
      posXYZ: [-585.8, 71.2, 255.1],
      radiusM: 0.42,
      riseHeightM: 10.0,
      isSteam: true,
    },
    {
      id: 'tay_homestead_west_1_smoke',
      landmarkId: 'tay_homestead_west_1',
      posXYZ: [-623.36, 73.2, 274.9],
      radiusM: 0.52,
      riseHeightM: 14.0,
    },
    {
      id: 'tay_homestead_west_2_smoke',
      landmarkId: 'tay_homestead_west_2',
      posXYZ: [-605.33, 73.8, 229.98],
      radiusM: 0.5,
      riseHeightM: 13.5,
    },
    {
      id: 'tay_homestead_west_3_smoke',
      landmarkId: 'tay_homestead_west_3',
      posXYZ: [-526.6, 86.5, 30.46],
      radiusM: 0.5,
      riseHeightM: 14.2,
    },
    {
      id: 'tay_homestead_south_1_smoke',
      landmarkId: 'tay_homestead_south_1',
      posXYZ: [-396.54, 65.8, 430.16],
      radiusM: 0.48,
      riseHeightM: 13.2,
    },
    {
      id: 'tay_homestead_south_2_smoke',
      landmarkId: 'tay_homestead_south_2',
      posXYZ: [-426.33, 66.0, 436.96],
      radiusM: 0.48,
      riseHeightM: 12.8,
    },
    {
      id: 'tay_homestead_south_3_smoke',
      landmarkId: 'tay_homestead_south_3',
      posXYZ: [-641.3, 57.6, 514.16],
      radiusM: 0.52,
      riseHeightM: 14.5,
    },
  ],
  campfireEmitters: [
    {
      id: 'la_ca_quan_campfire',
      landmarkId: 'la_ca_quan_cafe',
      posXYZ: [-550.11, 48.68, 409.96],
      radiusM: 0.62,
      flameHeightM: 1.25,
      emberRate: 1.0,
    },
    {
      id: 'na_hang_camping_campfire',
      landmarkId: 'na_hang_camping',
      posXYZ: [-617.79, 50.25, 491.14],
      radiusM: 1.05,
      flameHeightM: 1.65,
      emberRate: 1.15,
    },
  ],
  lanternHaloAnchors: [
    // La Cà Quán waterfront café terrace
    { id: 'lantern_cafe_1', posXYZ: [-544.5, 50.2, 402.8], radiusM: 1.65, colorHex: '#ffba52', hasMoths: true },
    { id: 'lantern_cafe_2', posXYZ: [-550.2, 50.1, 404.6], radiusM: 1.6, colorHex: '#ffad42', hasMoths: true },
    { id: 'lantern_cafe_3', posXYZ: [-547.8, 49.8, 409.5], radiusM: 1.55, colorHex: '#ffc76b', hasMoths: true },
    { id: 'lantern_cafe_4', posXYZ: [-541.8, 49.6, 406.4], radiusM: 1.5, colorHex: '#ffb347', hasMoths: false },
    // Na Hang Camping & riverside festival lawn
    { id: 'lantern_camp_1', posXYZ: [-612.8, 52.8, 488.2], radiusM: 1.7, colorHex: '#ffba52', hasMoths: true },
    { id: 'lantern_camp_2', posXYZ: [-619.6, 53.0, 493.8], radiusM: 1.65, colorHex: '#ffa83d', hasMoths: true },
    { id: 'lantern_camp_3', posXYZ: [-607.4, 52.4, 483.1], radiusM: 1.5, colorHex: '#ffc96e', hasMoths: true },
    { id: 'lantern_camp_4', posXYZ: [-622.5, 52.6, 486.4], radiusM: 1.55, colorHex: '#ffb549', hasMoths: false },
    // Sông Gâm bridge luminaires
    { id: 'lantern_bridge_1', posXYZ: [-632.0, 56.2, 402.5], radiusM: 2.1, colorHex: '#ffd182', hasMoths: true },
    { id: 'lantern_bridge_2', posXYZ: [-645.2, 56.6, 417.8], radiusM: 2.1, colorHex: '#ffd182', hasMoths: false },
    { id: 'lantern_bridge_3', posXYZ: [-658.4, 56.8, 433.2], radiusM: 2.1, colorHex: '#ffd182', hasMoths: true },
    { id: 'lantern_bridge_4', posXYZ: [-671.6, 56.4, 448.6], radiusM: 2.1, colorHex: '#ffd182', hasMoths: false },
    { id: 'lantern_bridge_5', posXYZ: [-682.5, 55.8, 461.4], radiusM: 2.0, colorHex: '#ffc973', hasMoths: true },
    // Hào Nam pier waterfront lanterns
    { id: 'lantern_pier_1', posXYZ: [-289.5, 95.8, -280.4], radiusM: 1.85, colorHex: '#ffbc57', hasMoths: true },
    { id: 'lantern_pier_2', posXYZ: [-296.4, 95.6, -274.2], radiusM: 1.85, colorHex: '#ffad44', hasMoths: true },
    { id: 'lantern_pier_3', posXYZ: [-282.8, 95.5, -286.6], radiusM: 1.75, colorHex: '#ffc96e', hasMoths: false },
    { id: 'lantern_pier_4', posXYZ: [-302.1, 95.4, -268.8], radiusM: 1.75, colorHex: '#ffb54a', hasMoths: true },
    // Tày homestead west 1 & 2 eaves
    { id: 'lantern_west1_1', posXYZ: [-620.8, 70.6, 277.8], radiusM: 1.6, colorHex: '#ffb344', hasMoths: true },
    { id: 'lantern_west1_2', posXYZ: [-626.2, 70.4, 272.1], radiusM: 1.55, colorHex: '#ffa83a', hasMoths: false },
    { id: 'lantern_west2_1', posXYZ: [-602.6, 71.1, 232.6], radiusM: 1.6, colorHex: '#ffbc55', hasMoths: true },
    { id: 'lantern_west2_2', posXYZ: [-608.4, 70.9, 227.4], radiusM: 1.55, colorHex: '#ffb040', hasMoths: false },
    // Tày watermill & blacksmith forge
    { id: 'lantern_forge_1', posXYZ: [-630.8, 69.2, 228.5], radiusM: 1.8, colorHex: '#ff9d36', hasMoths: true },
    { id: 'lantern_forge_2', posXYZ: [-635.6, 69.0, 224.2], radiusM: 1.7, colorHex: '#ffae42', hasMoths: true },
    { id: 'lantern_forge_3', posXYZ: [-633.2, 68.4, 229.8], radiusM: 1.55, colorHex: '#ffc05e', hasMoths: false },
    // Rượu men lá distillery
    { id: 'lantern_distillery_1', posXYZ: [-581.5, 69.4, 256.8], radiusM: 1.65, colorHex: '#ffb64b', hasMoths: true },
    { id: 'lantern_distillery_2', posXYZ: [-586.8, 69.3, 251.4], radiusM: 1.6, colorHex: '#ffa73c', hasMoths: false },
    // Southern village ridge lanterns
    { id: 'lantern_south1_1', posXYZ: [-395.2, 62.4, 427.6], radiusM: 1.6, colorHex: '#ffba52', hasMoths: true },
    { id: 'lantern_south3_1', posXYZ: [-639.0, 54.4, 511.2], radiusM: 1.65, colorHex: '#ffb448', hasMoths: true },
  ],
  petalAndLeafZones: [
    {
      id: 'hoa_ban_natong_plaza',
      centerXZ: [-604.0, 253.0],
      radiusM: 46.0,
      minY: 64.5,
      maxY: 82.0,
      kind: 'hoa_ban_petal',
    },
    {
      id: 'hoa_ban_la_ca_promenade',
      centerXZ: [-546.0, 408.0],
      radiusM: 44.0,
      minY: 46.5,
      maxY: 62.0,
      kind: 'hoa_ban_petal',
    },
    {
      id: 'hoa_ban_camping_meadow',
      centerXZ: [-616.0, 486.0],
      radiusM: 48.0,
      minY: 48.5,
      maxY: 65.0,
      kind: 'hoa_ban_petal',
    },
    {
      id: 'bamboo_watermill_gorge',
      centerXZ: [-633.0, 226.0],
      radiusM: 42.0,
      minY: 64.0,
      maxY: 80.5,
      kind: 'bamboo_leaf',
    },
    {
      id: 'bamboo_hao_nam_cove',
      centerXZ: [-296.0, -276.0],
      radiusM: 46.0,
      minY: 93.0,
      maxY: 110.0,
      kind: 'bamboo_leaf',
    },
    {
      id: 'bamboo_south_homestead_grove',
      centerXZ: [-412.0, 433.0],
      radiusM: 48.0,
      minY: 56.5,
      maxY: 73.0,
      kind: 'bamboo_leaf',
    },
  ],
  valleyMistRibbons: [
    { id: 'mist_gam_tailrace_upper', posXYZ: [-265.0, 43.1, 138.0], widthM: 56.0, lengthM: 128.0, yawRad: 0.62 },
    { id: 'mist_gam_cafe_bend', posXYZ: [-492.0, 43.05, 362.0], widthM: 52.0, lengthM: 122.0, yawRad: 0.78 },
    { id: 'mist_gam_bridge_reach', posXYZ: [-648.0, 43.18, 432.0], widthM: 58.0, lengthM: 132.0, yawRad: 0.44 },
    { id: 'mist_reservoir_hao_nam', posXYZ: [-260.0, 93.2, -258.0], widthM: 76.0, lengthM: 150.0, yawRad: -0.35 },
    { id: 'mist_reservoir_north_cove', posXYZ: [22.0, 93.2, -412.0], widthM: 84.0, lengthM: 162.0, yawRad: 0.18 },
  ],
  spillwaySprayAnchor: {
    lipPosXYZ: [-164.0, 49.5, -57.0],
    impactPosXYZ: [-202.0, 43.2, 12.0],
    curtainWidthM: 58.0,
  },
}

export interface GhibliWorldVfxOptions {
  terrain: NaHangTerrainAccess
  sharedUniforms: GhibliShaderUniforms
  initialTier?: GhibliVfxQualityTier
  isCaptureMode?: boolean
  vfxSpec?: GhibliVfxSpec
  /**
   * Optional zero-recompile GPU lantern uniform callback (`skySys.registerNocturnalLantern`).
   * When provided, campfires register into the shared shader lantern table instead of adding
   * dynamic `THREE.PointLight` nodes, preserving `NUM_POINT_LIGHTS === 0` across all PBR shaders.
   */
  registerCampfireLantern?: (
    pos: THREE.Vector3,
    colorHex: string,
    baseIntensity?: number,
    radius?: number,
  ) => void
}

export interface GhibliWorldVfxFrame {
  cameraPos: THREE.Vector3
  rainIntensity: number
  nocturnalGlow: number
  spillwayDischarge01: number
  hearthGlow01: number
  bellowsAirflow01?: number
}

export interface GhibliWorldVfxDiagnostics {
  tier: GhibliVfxQualityTier
  activePetals: number
  activeSmokePuffs: number
  activeCampfires: number
  activeCampfireEmbers: number
  activeLanternHalos: number
  activeLanternMoths: number
  activeValleyMistRibbons: number
  activeRainRibbons: number
  activeRainSplashes: number
  activeSpillwayDroplets: number
  petalSuppression01: number
  mistVisibility01: number
  lanternVisibility01: number
  rainActive01: number
  forgeSmokeStrength01: number
  campfireLightIntensity: number
  totalActiveInstances: number
}

export interface GhibliWorldVfxSystem {
  readonly group: THREE.Group
  applyQualityTier(tier: GhibliVfxQualityTier): void
  update(dt: number, timeSec: number, frame: GhibliWorldVfxFrame): void
  getDiagnostics(): GhibliWorldVfxDiagnostics
  dispose(): void
}

// ============================================================================
// Zero-GC Module Scratch Math & Deterministic Hash Helpers
// ============================================================================

const _mat4 = new THREE.Matrix4()
const _zeroScaleMat4 = new THREE.Matrix4().makeScale(0, 0, 0)
const _pos = new THREE.Vector3()
const _quat = new THREE.Quaternion()
const _rainQuat = new THREE.Quaternion()
const _identityQuat = new THREE.Quaternion()
const _euler = new THREE.Euler()
const _scale = new THREE.Vector3()
const _dir = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const _color = new THREE.Color()

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0
  if (Math.abs(denom) < 1e-7) return x >= edge1 ? 1 : 0
  const t = clamp01((x - edge0) / denom)
  return t * t * (3 - 2 * t)
}

function hash01(seed: number): number {
  let n = (seed | 0) ^ 0x9e3779b9
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function safeVec3(arr: readonly number[] | undefined, fallbackX: number, fallbackY: number, fallbackZ: number): [number, number, number] {
  if (!arr || arr.length < 3) return [fallbackX, fallbackY, fallbackZ]
  return [arr[0], arr[1], arr[2]]
}

function buildBoundingSphereFromAabb(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  padM: number,
): THREE.Sphere {
  const cx = (minX + maxX) * 0.5
  const cy = (minY + maxY) * 0.5
  const cz = (minZ + maxZ) * 0.5
  const hx = (maxX - minX) * 0.5
  const hy = (maxY - minY) * 0.5
  const hz = (maxZ - minZ) * 0.5
  const radius = Math.hypot(hx, hy, hz) + padM
  return new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.max(1.0, radius))
}

function safeVec2(arr: readonly number[] | undefined, fallbackX: number, fallbackZ: number): [number, number] {
  if (!arr || arr.length < 2) return [fallbackX, fallbackZ]
  return [arr[0], arr[1]]
}

function setQuatFromUpToDir(dir: THREE.Vector3, outQuat: THREE.Quaternion): void {
  if (dir.y < -0.9995) {
    outQuat.set(1, 0, 0, 0)
    return
  }
  outQuat.setFromUnitVectors(_up, dir)
}

/**
 * Builds two orthogonal quads intersecting along the Y axis so velocity-aligned
 * streaks (rain ribbons, spillway droplets) stay volumetric from every camera angle.
 */
function createCrossedRibbonGeometry(width: number, height: number): THREE.BufferGeometry {
  const hw = width * 0.5
  const hh = height * 0.5
  const positions = new Float32Array([
    // Plane A (XY)
    -hw, -hh, 0,
     hw, -hh, 0,
     hw,  hh, 0,
    -hw,  hh, 0,
    // Plane B (ZY)
    0, -hh, -hw,
    0, -hh,  hw,
    0,  hh,  hw,
    0,  hh, -hw,
  ])
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ])
  const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeBoundingSphere()
  return geo
}

// ============================================================================
// Custom Kazuo Oga Gouache VFX Shaders (WebGL2 / WebGPU Target-Safe)
// ============================================================================

function createPetalLeafMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uPetalOpacity: { value: 1.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliHoaBanPetalAndBambooLeafMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindStrength;
      uniform vec2 uWindDir;

      attribute float aKind;
      attribute float aSeed;

      varying vec2 vUv;
      varying float vKind;
      varying float vSeed;
      varying float vSunRim;

      ${GHIBLI_WIND_GLSL}

      void main() {
        vUv = uv;
        vKind = aKind;
        vSeed = aSeed;

        vec3 localPos = position;
        // Gentle aerodynamic wing-cupping flutter synced to shared traveling wind wave
        float flutterPhase = uTime * (3.6 + aSeed * 2.4) + aSeed * 19.7;
        localPos.z += sin(flutterPhase + uv.x * 3.14159) * 0.032;

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(localPos, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(localPos, 1.0);
        #endif

        float gust = sampleTravelingWindGust(worldPos.xz, uTime, uWindDir, uWindStrength);
        float dirLen = max(length(uWindDir), 0.0001);
        vec2 wDir = uWindDir / dirLen;

        // Live GPU gust surge + vertical buoyant bob
        worldPos.xz += wDir * (gust * 0.65 * sin(uTime * 1.45 + aSeed * 11.3));
        worldPos.y += sin(uTime * 2.1 + aSeed * 17.1) * 0.14 * (0.4 + gust);

        vSunRim = clamp(0.45 + 0.55 * sin(flutterPhase), 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunColor;
      uniform float uDayFactor;
      uniform float uPetalOpacity;
      uniform sampler2D uNoiseLut;

      varying vec2 vUv;
      varying float vKind;
      varying float vSeed;
      varying float vSunRim;

      void main() {
        if (uPetalOpacity <= 0.01) discard;
        vec2 p = vUv * 2.0 - 1.0;

        float mask = 0.0;
        vec3 col = vec3(0.965, 0.812, 0.835); // #f6cfd5 Hoa Ban petal

        if (vKind < 0.5) {
          // Delicate notched Hoa Ban orchid-tree petal
          vec2 q = vec2(p.x * 1.15, p.y);
          float notch = smoothstep(0.15, 0.95, q.y) * 0.24 * (1.0 - abs(q.x) * 1.8);
          float d = length(vec2(q.x, q.y + notch)) - 0.82;
          mask = 1.0 - smoothstep(-0.14, 0.04, d);
          vec3 petalBase = vec3(0.965, 0.812, 0.835); // #f6cfd5
          vec3 petalHeart = vec3(0.905, 0.635, 0.715);
          col = mix(petalHeart, petalBase, smoothstep(-0.6, 0.55, p.y));
        } else {
          // Graceful tapered bamboo leaf (#6ba34a)
          float halfW = max(0.02, 0.42 * (1.0 - p.y * p.y) * (0.85 + 0.25 * (1.0 - p.y)));
          float d = abs(p.x) - halfW;
          float endCap = 1.0 - smoothstep(0.84, 0.98, abs(p.y));
          mask = (1.0 - smoothstep(-0.08, 0.04, d)) * endCap;
          vec3 leafSun = vec3(0.420, 0.639, 0.290); // #6ba34a
          vec3 leafShade = vec3(0.275, 0.486, 0.208);
          float vein = 1.0 - smoothstep(0.0, 0.09, abs(p.x));
          col = mix(leafShade, leafSun, 0.55 + 0.35 * vSunRim + 0.1 * vein);
        }

        if (mask <= 0.02) discard;
        float grain = texture2D(uNoiseLut, vUv * 0.55 + vec2(vSeed, vSeed * 0.7)).b;
        col *= (0.92 + 0.14 * grain);
        vec3 lit = col * mix(vec3(0.42, 0.48, 0.64), uSunColor * 1.06, clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(lit, mask * uPetalOpacity * 0.92);
      }
    `,
  })
}

function createWoodsmokeMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uGlobalSmokeScale: { value: 1.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliGouacheWoodsmokeMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    // View-aligned billboard always faces camera (+camRight x +camUp = +camZ)
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute vec4 aSmokeMeta; // x=life01, y=seed, z=isSteam, w=strength

      varying vec2 vUv;
      varying vec4 vSmokeMeta;
      varying float vCamDist;

      void main() {
        vUv = uv;
        vSmokeMeta = aSmokeMeta;

        #ifdef USE_INSTANCING
          vec3 centerWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float sx = length(vec3(instanceMatrix[0].x, instanceMatrix[0].y, instanceMatrix[0].z));
          float sy = length(vec3(instanceMatrix[1].x, instanceMatrix[1].y, instanceMatrix[1].z));
        #else
          vec3 centerWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float sx = 1.0;
          float sy = 1.0;
        #endif

        // View-aligned billboard with slow swirl rotation
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float ang = aSmokeMeta.y * 6.28318 + aSmokeMeta.x * 1.4;
        float c = cos(ang);
        float s = sin(ang);
        vec2 rotPos = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
        vec3 worldPos = centerWorld + camRight * (rotPos.x * sx) + camUp * (rotPos.y * sy);

        vCamDist = length(cameraPosition - worldPos);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDayFactor;
      uniform vec3 uSunColor;
      uniform vec3 uSkyHorizonColor;
      uniform sampler2D uNoiseLut;
      uniform float uGlobalSmokeScale;

      varying vec2 vUv;
      varying vec4 vSmokeMeta;
      varying float vCamDist;

      void main() {
        float life = vSmokeMeta.x;
        float seed = vSmokeMeta.y;
        float isSteam = vSmokeMeta.z;
        float strength = vSmokeMeta.w * uGlobalSmokeScale;
        if (strength <= 0.01) discard;

        vec2 p = vUv * 2.0 - 1.0;
        // Soft multi-lobed Kazuo Oga gouache cloud puff
        float l1 = length(p - vec2(-0.18, 0.08));
        float l2 = length(p - vec2(0.20, -0.06));
        float l3 = length(p - vec2(0.02, -0.18));
        float d = min(l1, min(l2, l3));
        float fbm = texture2D(uNoiseLut, vUv * 0.65 + vec2(seed * 1.7, -uTime * 0.06 - life * 0.35)).g;

        float erode = mix(0.22, 0.62, life);
        float puffMask = (1.0 - smoothstep(0.32, 0.88, d + (fbm - 0.5) * 0.38)) * smoothstep(erode - 0.25, erode + 0.38, fbm + 0.32);
        // Zero hard border guarantee
        float borderFade = 1.0 - smoothstep(0.68, 0.96, length(p));
        float lifeFade = smoothstep(0.0, 0.14, life) * (1.0 - smoothstep(0.58, 1.0, life));
        float nearFade = smoothstep(3.0, 9.0, vCamDist);

        float alpha = puffMask * borderFade * lifeFade * nearFade * strength * mix(0.56, 0.44, isSteam);
        if (alpha <= 0.01) discard;

        vec3 warmTop = mix(vec3(0.94, 0.90, 0.84), vec3(0.97, 0.98, 0.99), isSteam);
        vec3 coolBase = mix(vec3(0.55, 0.61, 0.70), vec3(0.70, 0.78, 0.86), isSteam);
        float topMix = smoothstep(-0.55, 0.65, p.y + (fbm - 0.5) * 0.35);
        vec3 smokeCol = mix(coolBase, warmTop, topMix);

        vec3 dayTint = mix(vec3(0.40, 0.47, 0.62), mix(uSkyHorizonColor, uSunColor, 0.52), clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(smokeCol * dayTint, alpha);
      }
    `,
  })
}

function createCampfireFlameMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uFlameIntensity: { value: 1.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliCelCampfireFlameMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindStrength;
      uniform vec2 uWindDir;

      attribute float aFlameSeed;

      varying vec2 vUv;
      varying float vSeed;

      void main() {
        vUv = uv;
        vSeed = aFlameSeed;

        vec3 p = position;
        float tip = smoothstep(0.0, 1.0, uv.y);
        float sway = sin(uTime * 7.8 + aFlameSeed * 13.1 + uv.y * 4.5) * 0.14 * tip;
        p.x += sway;

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(p, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(p, 1.0);
        #endif

        float dirLen = max(length(uWindDir), 0.0001);
        vec2 wDir = uWindDir / dirLen;
        worldPos.xz += wDir * (tip * tip * 0.28 * clamp(uWindStrength, 0.0, 1.5));

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlameIntensity;
      uniform sampler2D uNoiseLut;

      varying vec2 vUv;
      varying float vSeed;

      void main() {
        if (uFlameIntensity <= 0.01) discard;

        float fbm = texture2D(uNoiseLut, vec2(vUv.x * 0.8 + vSeed * 0.37, vUv.y * 0.9 - uTime * 1.15)).g;
        float xNorm = (vUv.x * 2.0 - 1.0) + (fbm - 0.5) * 0.42 * vUv.y;
        float widthProfile = (1.0 - pow(vUv.y, 1.28)) * (0.85 + 0.3 * sin(vUv.y * 3.14159));
        float dist = abs(xNorm) / max(0.05, widthProfile);

        float silhouette = 1.0 - smoothstep(0.76, 0.98, dist);
        float baseFade = smoothstep(0.0, 0.12, vUv.y);
        float tipFade = 1.0 - smoothstep(0.78, 1.0, vUv.y + (fbm - 0.5) * 0.22);
        float mask = silhouette * baseFade * tipFade;
        if (mask <= 0.02) discard;

        // 3-stop Kazuo Oga cel gouache flame: #fff4b8 -> #ff9c38 -> #d9481e
        float coreField = (1.0 - dist * 0.9) * (1.0 - vUv.y * 0.82) + (fbm - 0.5) * 0.16;
        vec3 colOuter = vec3(0.851, 0.282, 0.118); // #d9481e
        vec3 colMid   = vec3(1.000, 0.612, 0.220); // #ff9c38
        vec3 colCore  = vec3(1.000, 0.957, 0.722); // #fff4b8

        float bandMid = smoothstep(0.28, 0.42, coreField);
        float bandCore = smoothstep(0.58, 0.72, coreField);
        vec3 col = mix(colOuter, colMid, bandMid);
        col = mix(col, colCore, bandCore);

        // HDR > 1.3 so Three.js selective UnrealBloomPass catches the glowing flame heart
        float hdrGain = mix(1.32, 1.85, bandCore) * uFlameIntensity;
        gl_FragColor = vec4(col * hdrGain, mask * clamp(uFlameIntensity, 0.0, 1.0));
      }
    `,
  })
}

function createCampfireEmberMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uEmberGain: { value: 1.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliCampfireEmberMoteMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // View-aligned billboard always faces camera
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec3 centerWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float s = length(vec3(instanceMatrix[0].x, instanceMatrix[0].y, instanceMatrix[0].z));
        #else
          vec3 centerWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float s = 0.08;
        #endif
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = centerWorld + (camRight * position.x + camUp * position.y) * s;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uEmberGain;
      varying vec2 vUv;
      void main() {
        float r = length(vUv * 2.0 - 1.0);
        if (r >= 0.96) discard;
        float glow = pow(1.0 - smoothstep(0.0, 0.94, r), 2.2);
        vec3 col = mix(vec3(0.95, 0.34, 0.10), vec3(1.0, 0.93, 0.68), smoothstep(0.45, 0.0, r));
        gl_FragColor = vec4(col * 1.75 * uEmberGain, glow * clamp(uEmberGain, 0.0, 1.0));
      }
    `,
  })
}

function createLanternHaloMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uLanternAlpha: { value: 0.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliNocturnalLanternHaloMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // View-aligned billboard always faces camera
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute float aLanternSeed;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vSeed;

      void main() {
        vUv = uv;
        vSeed = aLanternSeed;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 0.73, 0.32);
        #endif

        #ifdef USE_INSTANCING
          vec3 centerWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float radius = length(vec3(instanceMatrix[0].x, instanceMatrix[0].y, instanceMatrix[0].z));
        #else
          vec3 centerWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float radius = 1.6;
        #endif

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = centerWorld + (camRight * position.x + camUp * position.y) * radius;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLanternAlpha;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vSeed;

      void main() {
        if (uLanternAlpha <= 0.005) discard;
        float r = length(vUv * 2.0 - 1.0);
        // Zero hard quad borders: reaches exact 0.0 inside r <= 0.92
        if (r >= 0.94) discard;
        float softHalo = pow(1.0 - smoothstep(0.0, 0.92, r), 3.0);
        float innerCore = exp(-r * r * 18.0) * 0.48;
        float flicker = 0.94 + 0.06 * sin(uTime * 5.2 + vSeed * 21.3) * cos(uTime * 3.1 + vSeed * 9.7);

        float intensity = clamp((softHalo * 0.28 + innerCore) * uLanternAlpha * flicker, 0.0, 0.72);
        vec3 col = mix(vColor, vec3(1.0, 0.94, 0.76), clamp(innerCore, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.12, intensity);
      }
    `,
  })
}

function createLanternMothMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uMothAlpha: { value: 0.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliNocturnalLanternMothMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aMothSeed;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 p = position;
        // High-frequency wingbeat folding along X wingtips
        float flap = sin(uTime * 28.0 + aMothSeed * 37.0);
        p.y += abs(p.x) * flap * 0.65;

        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(p, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(p, 1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uMothAlpha;
      varying vec2 vUv;

      void main() {
        if (uMothAlpha <= 0.01) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float wingL = length((p - vec2(-0.42, 0.05)) * vec2(1.4, 1.8));
        float wingR = length((p - vec2(0.42, 0.05)) * vec2(1.4, 1.8));
        float d = min(wingL, wingR);
        float mask = 1.0 - smoothstep(0.46, 0.72, d);
        if (mask <= 0.02) discard;
        gl_FragColor = vec4(vec3(1.0, 0.92, 0.74) * 1.15, mask * uMothAlpha * 0.88);
      }
    `,
  })
}

function createValleyMistMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uMistBoost: { value: 0.25 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliValleyMistRibbonMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aMistSeed;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vSeed;

      void main() {
        vUv = uv;
        vSeed = aMistSeed;
        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
        #endif
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uMistDensity;
      uniform float uMistBoost;
      uniform float uDayFactor;
      uniform float uWindStrength;
      uniform vec2 uWindDir;
      uniform vec3 uSkyHorizonColor;
      uniform vec3 uSunColor;
      uniform sampler2D uNoiseLut;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vSeed;

      void main() {
        float dirLen = max(length(uWindDir), 0.0001);
        vec2 wDir = uWindDir / dirLen;
        float driftSpeed = 0.014 * (0.45 + uWindStrength * 0.85);
        vec2 uvA = vUv * vec2(1.4, 2.2) - wDir * (uTime * driftSpeed) + vec2(vSeed, vSeed * 0.53);
        vec2 uvB = vUv * vec2(2.3, 1.6) - wDir * (uTime * driftSpeed * 1.45) + vec2(vSeed * 0.37, 0.21);

        float nA = texture2D(uNoiseLut, uvA).g;
        float nB = texture2D(uNoiseLut, uvB).r;
        float wispy = smoothstep(0.24, 0.86, nA * 0.68 + nB * 0.32);

        // Soft elliptical feather — zero hard quad borders
        vec2 p = vUv * 2.0 - 1.0;
        float edgeMask = 1.0 - smoothstep(0.28, 0.96, length(p));

        // Smooth camera near-fade 10m..26m
        float camDist = length(cameraPosition - vWorldPos);
        float nearFade = smoothstep(10.0, 26.0, camDist);

        float mistStrength = clamp(uMistBoost, 0.0, 1.0);
        float alpha = wispy * edgeMask * nearFade * mistStrength * (0.38 + 0.34 * clamp(uMistDensity * 2.2, 0.0, 1.0));
        if (alpha <= 0.005) discard;

        vec3 dayMist = mix(uSkyHorizonColor, mix(vec3(0.92, 0.96, 0.98), uSunColor, 0.28), 0.52);
        vec3 nightMist = vec3(0.24, 0.32, 0.46);
        vec3 mistCol = mix(nightMist, dayMist, clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(mistCol, alpha);
      }
    `,
  })
}

function createRainRibbonMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uRainAlpha: { value: 0.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliVolumetricRainRibbonMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vCamDist;

      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
        #endif
        vCamDist = length(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uRainAlpha;
      uniform float uDayFactor;
      varying vec2 vUv;
      varying float vCamDist;

      void main() {
        if (uRainAlpha <= 0.01) discard;
        float across = 1.0 - smoothstep(0.0, 0.92, abs(vUv.x * 2.0 - 1.0));
        float along = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.68, 1.0, vUv.y));
        float nearFade = smoothstep(5.5, 11.5, vCamDist);
        float alpha = across * along * nearFade * uRainAlpha * 0.24;
        if (alpha <= 0.005) discard;
        vec3 col = mix(vec3(0.54, 0.64, 0.78), vec3(0.86, 0.92, 0.96), clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
}

function createRainSplashRingMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uRainAlpha: { value: 0.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliRaindropSplashRingMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aSplashLife;
      varying vec2 vUv;
      varying float vLife;

      void main() {
        vUv = uv;
        vLife = aSplashLife;
        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uRainAlpha;
      uniform float uDayFactor;

      varying vec2 vUv;
      varying float vLife;

      void main() {
        if (uRainAlpha <= 0.01) discard;
        float r = length(vUv * 2.0 - 1.0);
        if (r >= 0.96) discard;

        float ringRadius = mix(0.14, 0.86, vLife);
        float ringWidth = mix(0.14, 0.05, vLife);
        float ring = 1.0 - smoothstep(ringWidth * 0.35, ringWidth, abs(r - ringRadius));
        float crown = (1.0 - smoothstep(0.0, 0.22, r)) * (1.0 - smoothstep(0.0, 0.28, vLife));
        float fade = (1.0 - vLife) * (1.0 - smoothstep(0.82, 0.96, r));

        float alpha = (ring + crown * 0.75) * fade * uRainAlpha * 0.65;
        if (alpha <= 0.008) discard;
        vec3 col = mix(vec3(0.62, 0.72, 0.84), vec3(0.92, 0.97, 0.98), clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
}

function createSpillwaySprayMaterial(sharedUniforms: GhibliShaderUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uDischargeAlpha: { value: 0.0 },
  }
  bindSharedGhibliUniforms(uniforms, sharedUniforms)

  return new THREE.ShaderMaterial({
    name: 'ghibliSpillwayBallisticSprayMat',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec2 aSprayMeta; // x=life01, y=seed
      varying vec2 vUv;
      varying vec2 vMeta;

      void main() {
        vUv = uv;
        vMeta = aSprayMeta;
        #ifdef USE_INSTANCING
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uDischargeAlpha;
      uniform float uDayFactor;
      uniform vec3 uSunColor;
      uniform sampler2D uNoiseLut;

      varying vec2 vUv;
      varying vec2 vMeta;

      void main() {
        if (uDischargeAlpha <= 0.01) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r >= 0.96) discard;

        float fbm = texture2D(uNoiseLut, vUv * 0.7 + vec2(vMeta.y, vMeta.x * 0.5)).g;
        float droplet = (1.0 - smoothstep(0.24, 0.92, r + (fbm - 0.5) * 0.26));
        float lifeFade = smoothstep(0.0, 0.08, vMeta.x) * (1.0 - smoothstep(0.78, 1.0, vMeta.x));
        float alpha = droplet * lifeFade * uDischargeAlpha * 0.84;
        if (alpha <= 0.008) discard;

        vec3 aeratedFoam = mix(vec3(0.72, 0.91, 0.92), vec3(0.98, 0.995, 1.0), smoothstep(0.68, 0.0, r));
        vec3 lit = aeratedFoam * mix(vec3(0.45, 0.54, 0.68), mix(vec3(0.95, 0.98, 1.0), uSunColor, 0.36), clamp(uDayFactor, 0.0, 1.0));
        gl_FragColor = vec4(lit, alpha);
      }
    `,
  })
}

// ============================================================================
// Factory: createGhibliWorldVfxDirector
// ============================================================================

export function createGhibliWorldVfxDirector(
  options: GhibliWorldVfxOptions,
): GhibliWorldVfxSystem {
  const { terrain, sharedUniforms } = options
  const spec = options.vfxSpec ?? DEFAULT_NA_HANG_VFX_SPEC
  const isCaptureMode = options.isCaptureMode ?? false
  let currentTier: GhibliVfxQualityTier = options.initialTier ?? (isCaptureMode ? 'high' : 'balanced')

  const group = new THREE.Group()
  group.name = 'ghibli_world_vfx_director'
  group.matrixAutoUpdate = false
  group.updateMatrix()

  const maxPetals = Math.max(
    1,
    spec.qualityBudgets.fast.petals,
    spec.qualityBudgets.balanced.petals,
    spec.qualityBudgets.high.petals,
  )
  const maxSmoke = Math.max(
    1,
    spec.qualityBudgets.fast.smokePuffs,
    spec.qualityBudgets.balanced.smokePuffs,
    spec.qualityBudgets.high.smokePuffs,
  )
  const maxHalos = Math.max(
    1,
    spec.qualityBudgets.fast.lanternHalos,
    spec.qualityBudgets.balanced.lanternHalos,
    spec.qualityBudgets.high.lanternHalos,
  )
  const maxMist = Math.max(
    1,
    spec.qualityBudgets.fast.valleyMistRibbons,
    spec.qualityBudgets.balanced.valleyMistRibbons,
    spec.qualityBudgets.high.valleyMistRibbons,
  )
  const maxRainSplashes = Math.max(
    1,
    spec.qualityBudgets.fast.rainSplashes,
    spec.qualityBudgets.balanced.rainSplashes,
    spec.qualityBudgets.high.rainSplashes,
  )
  const maxSpillway = Math.max(
    1,
    spec.qualityBudgets.fast.spillwayDroplets,
    spec.qualityBudgets.balanced.spillwayDroplets,
    spec.qualityBudgets.high.spillwayDroplets,
  )

  const geometriesToDispose: THREE.BufferGeometry[] = []
  const materialsToDispose: THREE.Material[] = []

  // ==========================================================================
  // Layer 1: Windborne Hoa Ban Petals (#f6cfd5) & Bamboo Leaves (#6ba34a)
  // ==========================================================================
  const petalGeo = new THREE.PlaneGeometry(0.22, 0.30, 2, 2)
  const petalPosAttr = petalGeo.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < petalPosAttr.count; i++) {
    const px = petalPosAttr.getX(i)
    const py = petalPosAttr.getY(i)
    petalPosAttr.setZ(i, (px * px + py * py) * 0.45)
  }
  petalPosAttr.needsUpdate = true

  const petalKindArr = new Float32Array(maxPetals)
  const petalSeedArr = new Float32Array(maxPetals)
  const petalZoneIdx = new Uint16Array(maxPetals)
  const petalX = new Float32Array(maxPetals)
  const petalY = new Float32Array(maxPetals)
  const petalZ = new Float32Array(maxPetals)
  const petalFallSpeed = new Float32Array(maxPetals)
  const petalDriftMul = new Float32Array(maxPetals)

  const petalZones = spec.petalAndLeafZones.length > 0 ? spec.petalAndLeafZones : DEFAULT_NA_HANG_VFX_SPEC.petalAndLeafZones
  const petalZoneCount = petalZones.length
  const petalZoneCx = new Float32Array(petalZoneCount)
  const petalZoneCz = new Float32Array(petalZoneCount)
  const petalZoneRad = new Float32Array(petalZoneCount)
  const petalZoneRadSq = new Float32Array(petalZoneCount)
  const petalZoneMinY = new Float32Array(petalZoneCount)
  const petalZoneMaxY = new Float32Array(petalZoneCount)
  const petalZoneActive = new Uint8Array(petalZoneCount)
  let petalMinX = Infinity, petalMinY = Infinity, petalMinZ = Infinity
  let petalMaxX = -Infinity, petalMaxY = -Infinity, petalMaxZ = -Infinity
  for (let z = 0; z < petalZoneCount; z++) {
    const zone = petalZones[z]
    const [cx, cz] = safeVec2(zone.centerXZ, -560, 360)
    petalZoneCx[z] = cx
    petalZoneCz[z] = cz
    petalZoneRad[z] = zone.radiusM
    petalZoneRadSq[z] = zone.radiusM * zone.radiusM
    petalZoneMinY[z] = zone.minY
    petalZoneMaxY[z] = zone.maxY
    petalMinX = Math.min(petalMinX, cx - zone.radiusM)
    petalMaxX = Math.max(petalMaxX, cx + zone.radiusM)
    petalMinY = Math.min(petalMinY, zone.minY)
    petalMaxY = Math.max(petalMaxY, zone.maxY)
    petalMinZ = Math.min(petalMinZ, cz - zone.radiusM)
    petalMaxZ = Math.max(petalMaxZ, cz + zone.radiusM)
  }

  for (let i = 0; i < maxPetals; i++) {
    const zIdx = i % petalZoneCount
    const zone = petalZones[zIdx]
    const cx = petalZoneCx[zIdx]
    const cz = petalZoneCz[zIdx]
    const ang = hash01(i * 31 + 17) * Math.PI * 2
    const rad = Math.sqrt(hash01(i * 47 + 29)) * petalZoneRad[zIdx]
    const spanY = Math.max(4.0, petalZoneMaxY[zIdx] - petalZoneMinY[zIdx])
    petalZoneIdx[i] = zIdx
    petalKindArr[i] = zone.kind === 'bamboo_leaf' ? 1.0 : 0.0
    petalSeedArr[i] = hash01(i * 73 + 11)
    petalX[i] = cx + Math.cos(ang) * rad
    petalZ[i] = cz + Math.sin(ang) * rad
    petalY[i] = petalZoneMinY[zIdx] + hash01(i * 59 + 41) * spanY
    petalFallSpeed[i] = zone.kind === 'bamboo_leaf' ? 0.55 + hash01(i * 83) * 0.45 : 0.36 + hash01(i * 83) * 0.34
    petalDriftMul[i] = 0.72 + hash01(i * 97 + 3) * 0.65
  }

  petalGeo.setAttribute('aKind', new THREE.InstancedBufferAttribute(petalKindArr, 1))
  petalGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(petalSeedArr, 1))
  const petalMat = createPetalLeafMaterial(sharedUniforms)
  const petalMesh = new THREE.InstancedMesh(petalGeo, petalMat, maxPetals)
  petalMesh.name = 'ghibli_vfx_petals_and_leaves'
  petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  petalMesh.boundingSphere = buildBoundingSphereFromAabb(
    petalMinX, petalMinY, petalMinZ,
    petalMaxX, petalMaxY, petalMaxZ,
    18.0,
  )
  petalMesh.frustumCulled = true
  petalMesh.matrixAutoUpdate = false
  petalMesh.updateMatrix()
  petalMesh.renderOrder = 16
  group.add(petalMesh)
  geometriesToDispose.push(petalGeo)
  materialsToDispose.push(petalMat)

  // ==========================================================================
  // Layer 2: Curling Tày Stilt-House & Forge Chimney Woodsmoke / Steam
  // ==========================================================================
  const smokeGeo = new THREE.PlaneGeometry(1.0, 1.0, 1, 1)
  const smokeMetaArr = new Float32Array(maxSmoke * 4)
  const smokeMetaAttr = new THREE.InstancedBufferAttribute(smokeMetaArr, 4)
  smokeMetaAttr.setUsage(THREE.DynamicDrawUsage)
  smokeGeo.setAttribute('aSmokeMeta', smokeMetaAttr)

  const smokeEmitters = spec.woodsmokeEmitters.length > 0 ? spec.woodsmokeEmitters : DEFAULT_NA_HANG_VFX_SPEC.woodsmokeEmitters
  const smokeEmitterIdx = new Uint16Array(maxSmoke)
  const smokePhase = new Float32Array(maxSmoke)
  const smokeSeed = new Float32Array(maxSmoke)
  const smokeEmitX = new Float32Array(smokeEmitters.length)
  const smokeEmitY = new Float32Array(smokeEmitters.length)
  const smokeEmitZ = new Float32Array(smokeEmitters.length)
  const smokeEmitActive = new Uint8Array(smokeEmitters.length)
  let smokeMinX = Infinity, smokeMinY = Infinity, smokeMinZ = Infinity
  let smokeMaxX = -Infinity, smokeMaxY = -Infinity, smokeMaxZ = -Infinity

  for (let e = 0; e < smokeEmitters.length; e++) {
    const em = smokeEmitters[e]
    const [ex, ey, ez] = safeVec3(em.posXYZ, -629.65, 72.5, 224.45)
    smokeEmitX[e] = ex
    smokeEmitY[e] = ey
    smokeEmitZ[e] = ez
    const horizPad = 18.0 + em.radiusM * 5.0
    smokeMinX = Math.min(smokeMinX, ex - horizPad)
    smokeMaxX = Math.max(smokeMaxX, ex + horizPad)
    smokeMinY = Math.min(smokeMinY, ey - 2.0)
    smokeMaxY = Math.max(smokeMaxY, ey + em.riseHeightM * 1.25 + 6.0)
    smokeMinZ = Math.min(smokeMinZ, ez - horizPad)
    smokeMaxZ = Math.max(smokeMaxZ, ez + horizPad)
  }

  // Allocate slightly more puffs to the hero forge chimney for dramatic plume fidelity
  for (let i = 0; i < maxSmoke; i++) {
    const eIdx = i < Math.min(18, Math.floor(maxSmoke * 0.22)) ? 0 : i % smokeEmitters.length
    smokeEmitterIdx[i] = eIdx
    smokePhase[i] = hash01(i * 43 + 7)
    smokeSeed[i] = hash01(i * 89 + 19)
  }

  const smokeMat = createWoodsmokeMaterial(sharedUniforms)
  const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, maxSmoke)
  smokeMesh.name = 'ghibli_vfx_woodsmoke_plumes'
  smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  smokeMesh.boundingSphere = buildBoundingSphereFromAabb(
    smokeMinX, smokeMinY, smokeMinZ,
    smokeMaxX, smokeMaxY, smokeMaxZ,
    8.0,
  )
  smokeMesh.frustumCulled = true
  smokeMesh.matrixAutoUpdate = false
  smokeMesh.updateMatrix()
  smokeMesh.renderOrder = 15
  group.add(smokeMesh)
  geometriesToDispose.push(smokeGeo)
  materialsToDispose.push(smokeMat)

  // ==========================================================================
  // Layer 3: Layered Cel Gouache Campfires + Crackling Embers + Nocturnal Lights
  // ==========================================================================
  const campfireEmitters = spec.campfireEmitters.length > 0 ? spec.campfireEmitters : DEFAULT_NA_HANG_VFX_SPEC.campfireEmitters
  const campfireCount = campfireEmitters.length
  const flamesPerFire = 3
  const totalFlames = Math.max(1, campfireCount * flamesPerFire)

  const flameGeo = new THREE.PlaneGeometry(1.0, 1.0, 2, 4)
  flameGeo.translate(0, 0.5, 0)
  const flameSeedArr = new Float32Array(totalFlames)
  for (let i = 0; i < totalFlames; i++) {
    flameSeedArr[i] = hash01(i * 67 + 23)
  }
  flameGeo.setAttribute('aFlameSeed', new THREE.InstancedBufferAttribute(flameSeedArr, 1))
  const flameMat = createCampfireFlameMaterial(sharedUniforms)
  const flameMesh = new THREE.InstancedMesh(flameGeo, flameMat, totalFlames)
  flameMesh.name = 'ghibli_vfx_cel_campfires'
  flameMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  flameMesh.frustumCulled = true
  flameMesh.matrixAutoUpdate = false
  flameMesh.updateMatrix()
  flameMesh.renderOrder = 17
  group.add(flameMesh)
  geometriesToDispose.push(flameGeo)
  materialsToDispose.push(flameMat)

  const campfireBaseX = new Float32Array(campfireCount)
  const campfireBaseY = new Float32Array(campfireCount)
  const campfireBaseZ = new Float32Array(campfireCount)
  const campfireActive = new Uint8Array(campfireCount)
  const campfireLights: THREE.PointLight[] = []
  const registerCampfireLantern = options.registerCampfireLantern
  let cfMinX = Infinity, cfMinY = Infinity, cfMinZ = Infinity
  let cfMaxX = -Infinity, cfMaxY = -Infinity, cfMaxZ = -Infinity

  for (let c = 0; c < campfireCount; c++) {
    const cf = campfireEmitters[c]
    const [cx, cy, cz] = safeVec3(cf.posXYZ, -550.11, 48.68, 409.96)
    const groundY = terrain.getTerrainHeight(cx, cz)
    const seatedY = Number.isFinite(groundY) ? Math.max(groundY + 0.04, cy) : cy
    campfireBaseX[c] = cx
    campfireBaseY[c] = seatedY
    campfireBaseZ[c] = cz
    cfMinX = Math.min(cfMinX, cx - cf.radiusM - 4.0)
    cfMaxX = Math.max(cfMaxX, cx + cf.radiusM + 4.0)
    cfMinY = Math.min(cfMinY, seatedY - 1.0)
    cfMaxY = Math.max(cfMaxY, seatedY + cf.flameHeightM * 3.0 + 3.0)
    cfMinZ = Math.min(cfMinZ, cz - cf.radiusM - 4.0)
    cfMaxZ = Math.max(cfMaxZ, cz + cf.radiusM + 4.0)

    if (registerCampfireLantern) {
      _pos.set(cx, seatedY + 0.85, cz)
      registerCampfireLantern(_pos, '#ff9838', 2.4, 22.0)
    } else {
      const light = new THREE.PointLight('#ff9838', 0, 19, 1.5)
      light.name = `ghibli_vfx_campfire_light_${cf.id}`
      light.castShadow = false
      light.visible = false
      light.position.set(cx, seatedY + 0.85, cz)
      light.matrixAutoUpdate = false
      light.updateMatrix()
      group.add(light)
      campfireLights.push(light)
    }
  }

  const campfireBoundsSphere = buildBoundingSphereFromAabb(
    cfMinX, cfMinY, cfMinZ,
    cfMaxX, cfMaxY, cfMaxZ,
    4.0,
  )
  flameMesh.boundingSphere = campfireBoundsSphere.clone()

  const maxCampfireEmbers = Math.max(12, campfireCount * 18)
  const emberPhaseOffset = new Float32Array(maxCampfireEmbers)
  for (let i = 0; i < maxCampfireEmbers; i++) {
    emberPhaseOffset[i] = hash01(i * 31 + 7)
  }
  const emberGeo = new THREE.PlaneGeometry(1.0, 1.0, 1, 1)
  const emberMat = createCampfireEmberMaterial(sharedUniforms)
  const emberMesh = new THREE.InstancedMesh(emberGeo, emberMat, maxCampfireEmbers)
  emberMesh.name = 'ghibli_vfx_campfire_embers'
  emberMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  emberMesh.boundingSphere = campfireBoundsSphere.clone()
  emberMesh.frustumCulled = true
  emberMesh.matrixAutoUpdate = false
  emberMesh.updateMatrix()
  emberMesh.renderOrder = 18
  group.add(emberMesh)
  geometriesToDispose.push(emberGeo)
  materialsToDispose.push(emberMat)

  // ==========================================================================
  // Layer 4: Nocturnal Amber Lantern Halos & Orbiting Moths
  // ==========================================================================
  const lanternAnchors = spec.lanternHaloAnchors.length > 0 ? spec.lanternHaloAnchors : DEFAULT_NA_HANG_VFX_SPEC.lanternHaloAnchors
  const totalLanternCapacity = Math.max(maxHalos, lanternAnchors.length)

  const haloGeo = new THREE.PlaneGeometry(1.0, 1.0, 1, 1)
  const haloSeedArr = new Float32Array(totalLanternCapacity)
  for (let i = 0; i < totalLanternCapacity; i++) {
    haloSeedArr[i] = hash01(i * 53 + 13)
  }
  haloGeo.setAttribute('aLanternSeed', new THREE.InstancedBufferAttribute(haloSeedArr, 1))
  const haloMat = createLanternHaloMaterial(sharedUniforms)
  const haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, totalLanternCapacity)
  haloMesh.name = 'ghibli_vfx_lantern_halos'
  haloMesh.frustumCulled = true
  haloMesh.matrixAutoUpdate = false
  haloMesh.updateMatrix()
  haloMesh.visible = false
  haloMesh.renderOrder = 18

  const lanternAnchorX = new Float32Array(totalLanternCapacity)
  const lanternAnchorY = new Float32Array(totalLanternCapacity)
  const lanternAnchorZ = new Float32Array(totalLanternCapacity)
  const lanternHasMoth = new Uint8Array(totalLanternCapacity)
  let lanMinX = Infinity, lanMinY = Infinity, lanMinZ = Infinity
  let lanMaxX = -Infinity, lanMaxY = -Infinity, lanMaxZ = -Infinity

  for (let i = 0; i < totalLanternCapacity; i++) {
    const a = lanternAnchors[i % lanternAnchors.length]
    const [lx, ly, lz] = safeVec3(a.posXYZ, -544.5, 50.2, 402.8)
    const jitter = i >= lanternAnchors.length ? 1.8 : 0.0
    const px = lx + (hash01(i * 19) - 0.5) * jitter
    const pz = lz + (hash01(i * 23) - 0.5) * jitter
    lanternAnchorX[i] = px
    lanternAnchorY[i] = ly
    lanternAnchorZ[i] = pz
    lanternHasMoth[i] = a.hasMoths ? 1 : 0
    lanMinX = Math.min(lanMinX, px)
    lanMaxX = Math.max(lanMaxX, px)
    lanMinY = Math.min(lanMinY, ly)
    lanMaxY = Math.max(lanMaxY, ly)
    lanMinZ = Math.min(lanMinZ, pz)
    lanMaxZ = Math.max(lanMaxZ, pz)

    _pos.set(px, ly, pz)
    _quat.identity()
    _scale.setScalar(Math.max(0.6, a.radiusM))
    _mat4.compose(_pos, _quat, _scale)
    haloMesh.setMatrixAt(i, _mat4)
    _color.set(a.colorHex || '#ffba52')
    haloMesh.setColorAt(i, _color)
  }
  const lanternBoundsSphere = buildBoundingSphereFromAabb(
    lanMinX, lanMinY, lanMinZ,
    lanMaxX, lanMaxY, lanMaxZ,
    6.0,
  )
  haloMesh.boundingSphere = lanternBoundsSphere.clone()
  haloMesh.instanceMatrix.needsUpdate = true
  if (haloMesh.instanceColor) haloMesh.instanceColor.needsUpdate = true
  group.add(haloMesh)
  geometriesToDispose.push(haloGeo)
  materialsToDispose.push(haloMat)

  const maxMoths = Math.max(8, totalLanternCapacity * 2)
  const mothGeo = new THREE.PlaneGeometry(0.14, 0.10, 2, 1)
  const mothSeedArr = new Float32Array(maxMoths)
  const mothAnchorIdx = new Uint16Array(maxMoths)
  const mothAnchorPool: number[] = []
  for (let i = 0; i < totalLanternCapacity; i++) {
    if (lanternHasMoth[i] === 1) mothAnchorPool.push(i)
  }
  if (mothAnchorPool.length === 0) mothAnchorPool.push(0)
  for (let i = 0; i < maxMoths; i++) {
    mothSeedArr[i] = hash01(i * 101 + 31)
    mothAnchorIdx[i] = mothAnchorPool[i % mothAnchorPool.length]
  }
  mothGeo.setAttribute('aMothSeed', new THREE.InstancedBufferAttribute(mothSeedArr, 1))
  const mothMat = createLanternMothMaterial(sharedUniforms)
  const mothMesh = new THREE.InstancedMesh(mothGeo, mothMat, maxMoths)
  mothMesh.name = 'ghibli_vfx_lantern_moths'
  mothMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mothMesh.boundingSphere = lanternBoundsSphere.clone()
  mothMesh.frustumCulled = true
  mothMesh.matrixAutoUpdate = false
  mothMesh.updateMatrix()
  mothMesh.visible = false
  mothMesh.renderOrder = 19
  group.add(mothMesh)
  geometriesToDispose.push(mothGeo)
  materialsToDispose.push(mothMat)

  // ==========================================================================
  // Layer 5: Valley-Hugging Drifting River Mist Ribbons
  // ==========================================================================
  const mistGeo = new THREE.PlaneGeometry(1.0, 1.0, 1, 1)
  mistGeo.rotateX(-Math.PI * 0.5)
  const mistSeedArr = new Float32Array(maxMist)
  const mistBaseX = new Float32Array(maxMist)
  const mistBaseY = new Float32Array(maxMist)
  const mistBaseZ = new Float32Array(maxMist)
  const mistWidth = new Float32Array(maxMist)
  const mistLength = new Float32Array(maxMist)
  const mistYaw = new Float32Array(maxMist)

  const mistSpecs = spec.valleyMistRibbons.length > 0 ? spec.valleyMistRibbons : DEFAULT_NA_HANG_VFX_SPEC.valleyMistRibbons
  let mistMinX = Infinity, mistMinY = Infinity, mistMinZ = Infinity
  let mistMaxX = -Infinity, mistMaxY = -Infinity, mistMaxZ = -Infinity
  for (let i = 0; i < maxMist; i++) {
    const src = mistSpecs[i % mistSpecs.length]
    const layer = Math.floor(i / mistSpecs.length)
    const [mx, my, mz] = safeVec3(src.posXYZ, -492.0, 43.1, 362.0)
    const s = hash01(i * 61 + 5)
    mistSeedArr[i] = s
    mistBaseX[i] = mx + (hash01(i * 29 + 3) - 0.5) * src.widthM * 0.42
    // Keep strictly hugging river/reservoir water plane (y=43.0..43.2 or y=93.2..93.6)
    mistBaseY[i] = my + (layer % 3) * 0.14
    mistBaseZ[i] = mz + (hash01(i * 37 + 11) - 0.5) * src.lengthM * 0.34
    mistWidth[i] = src.widthM * (0.78 + 0.36 * s)
    mistLength[i] = src.lengthM * (0.76 + 0.38 * hash01(i * 41))
    mistYaw[i] = src.yawRad + (s - 0.5) * 0.22
    const span = Math.max(mistWidth[i], mistLength[i]) * 0.65 + 12.0
    mistMinX = Math.min(mistMinX, mistBaseX[i] - span)
    mistMaxX = Math.max(mistMaxX, mistBaseX[i] + span)
    mistMinY = Math.min(mistMinY, mistBaseY[i] - 2.0)
    mistMaxY = Math.max(mistMaxY, mistBaseY[i] + 2.0)
    mistMinZ = Math.min(mistMinZ, mistBaseZ[i] - span)
    mistMaxZ = Math.max(mistMaxZ, mistBaseZ[i] + span)
  }
  mistGeo.setAttribute('aMistSeed', new THREE.InstancedBufferAttribute(mistSeedArr, 1))
  const mistMat = createValleyMistMaterial(sharedUniforms)
  const mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, maxMist)
  mistMesh.name = 'ghibli_vfx_valley_mist_ribbons'
  mistMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mistMesh.boundingSphere = buildBoundingSphereFromAabb(
    mistMinX, mistMinY, mistMinZ,
    mistMaxX, mistMaxY, mistMaxZ,
    12.0,
  )
  mistMesh.frustumCulled = true
  mistMesh.matrixAutoUpdate = false
  mistMesh.updateMatrix()
  mistMesh.renderOrder = 14
  group.add(mistMesh)
  geometriesToDispose.push(mistGeo)
  materialsToDispose.push(mistMat)

  // ==========================================================================
  // Layer 6: Camera-Anchored Volumetric Rain Ribbons + Splash Rings
  // ==========================================================================
  const rainRibbonGeo = createCrossedRibbonGeometry(0.022, 1.35)
  const rainRibbonMat = createRainRibbonMaterial(sharedUniforms)
  const rainRibbonMesh = new THREE.InstancedMesh(rainRibbonGeo, rainRibbonMat, maxRainSplashes)
  rainRibbonMesh.name = 'ghibli_vfx_rain_ribbons'
  rainRibbonMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  rainRibbonMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 36.0)
  rainRibbonMesh.frustumCulled = true
  rainRibbonMesh.matrixAutoUpdate = false
  rainRibbonMesh.updateMatrix()
  rainRibbonMesh.visible = false
  rainRibbonMesh.renderOrder = 20
  group.add(rainRibbonMesh)
  geometriesToDispose.push(rainRibbonGeo)
  materialsToDispose.push(rainRibbonMat)

  const rainOffsetX = new Float32Array(maxRainSplashes)
  const rainOffsetY = new Float32Array(maxRainSplashes)
  const rainOffsetZ = new Float32Array(maxRainSplashes)
  const rainFallSpeed = new Float32Array(maxRainSplashes)
  for (let i = 0; i < maxRainSplashes; i++) {
    const ang = hash01(i * 71 + 1) * Math.PI * 2
    const rad = 6.0 + Math.sqrt(hash01(i * 79 + 7)) * 22.0
    rainOffsetX[i] = Math.cos(ang) * rad
    rainOffsetZ[i] = Math.sin(ang) * rad
    rainOffsetY[i] = hash01(i * 83 + 13) * 22.0 - 4.0
    rainFallSpeed[i] = 17.5 + hash01(i * 97 + 17) * 7.5
  }

  const splashRingGeo = new THREE.PlaneGeometry(0.54, 0.54, 1, 1)
  splashRingGeo.rotateX(-Math.PI * 0.5)
  const splashLifeArr = new Float32Array(maxRainSplashes)
  const splashLifeAttr = new THREE.InstancedBufferAttribute(splashLifeArr, 1)
  splashLifeAttr.setUsage(THREE.DynamicDrawUsage)
  splashRingGeo.setAttribute('aSplashLife', splashLifeAttr)

  const splashRingMat = createRainSplashRingMaterial(sharedUniforms)
  const splashRingMesh = new THREE.InstancedMesh(splashRingGeo, splashRingMat, maxRainSplashes)
  splashRingMesh.name = 'ghibli_vfx_rain_splash_rings'
  splashRingMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  splashRingMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 42.0)
  splashRingMesh.frustumCulled = true
  splashRingMesh.matrixAutoUpdate = false
  splashRingMesh.updateMatrix()
  splashRingMesh.visible = false
  splashRingMesh.renderOrder = 15
  group.add(splashRingMesh)
  geometriesToDispose.push(splashRingGeo)
  materialsToDispose.push(splashRingMat)

  const splashWorldX = new Float32Array(maxRainSplashes)
  const splashWorldY = new Float32Array(maxRainSplashes)
  const splashWorldZ = new Float32Array(maxRainSplashes)
  const splashDur = new Float32Array(maxRainSplashes)
  let splashSeedCounter = 1337
  for (let i = 0; i < maxRainSplashes; i++) {
    splashLifeArr[i] = hash01(i * 59 + 9)
    splashDur[i] = 0.28 + hash01(i * 67 + 3) * 0.24
  }

  // ==========================================================================
  // Layer 7: High-Velocity Spillway Aerated Ballistic Spray Droplets
  // ==========================================================================
  const sprayAnchor = spec.spillwaySprayAnchor ?? DEFAULT_NA_HANG_VFX_SPEC.spillwaySprayAnchor
  const [lipX, lipY, lipZ] = safeVec3(sprayAnchor.lipPosXYZ, -164.0, 49.5, -57.0)
  const [impX, impY, impZ] = safeVec3(sprayAnchor.impactPosXYZ, -202.0, 43.2, 12.0)
  const curtainWidthM = Math.max(4.0, sprayAnchor.curtainWidthM || 58.0)

  const travelDx = impX - lipX
  const travelDy = impY - lipY
  const travelDz = impZ - lipZ
  const horizLen = Math.hypot(travelDx, travelDz) || 1.0
  // Horizontal perpendicular vector across spillway flip-bucket width
  const rightX = -travelDz / horizLen
  const rightZ = travelDx / horizLen

  const sprayGeo = createCrossedRibbonGeometry(1.0, 1.0)
  const sprayMetaArr = new Float32Array(maxSpillway * 2)
  const sprayMetaAttr = new THREE.InstancedBufferAttribute(sprayMetaArr, 2)
  sprayMetaAttr.setUsage(THREE.DynamicDrawUsage)
  sprayGeo.setAttribute('aSprayMeta', sprayMetaAttr)

  const sprayMidX = (lipX + impX) * 0.5
  const sprayMidY = (lipY + impY) * 0.5
  const sprayMidZ = (lipZ + impZ) * 0.5

  const sprayMat = createSpillwaySprayMaterial(sharedUniforms)
  const sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, maxSpillway)
  sprayMesh.name = 'ghibli_vfx_spillway_spray'
  sprayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  sprayMesh.boundingSphere = buildBoundingSphereFromAabb(
    Math.min(lipX, impX) - curtainWidthM * 0.85,
    Math.min(lipY, impY) - 6.0,
    Math.min(lipZ, impZ) - curtainWidthM * 0.85,
    Math.max(lipX, impX) + curtainWidthM * 0.85,
    Math.max(lipY, impY) + 28.0,
    Math.max(lipZ, impZ) + curtainWidthM * 0.85,
    18.0,
  )
  sprayMesh.frustumCulled = true
  sprayMesh.matrixAutoUpdate = false
  sprayMesh.updateMatrix()
  sprayMesh.renderOrder = 16
  group.add(sprayMesh)
  geometriesToDispose.push(sprayGeo)
  materialsToDispose.push(sprayMat)

  const sprayLateral = new Float32Array(maxSpillway)
  const sprayPhase = new Float32Array(maxSpillway)
  const spraySpeed = new Float32Array(maxSpillway)
  const sprayArcLift = new Float32Array(maxSpillway)
  const spraySeed = new Float32Array(maxSpillway)
  for (let i = 0; i < maxSpillway; i++) {
    sprayLateral[i] = (hash01(i * 41 + 5) - 0.5) * curtainWidthM
    sprayPhase[i] = hash01(i * 53 + 11)
    spraySpeed[i] = 0.42 + hash01(i * 67 + 23) * 0.24
    sprayArcLift[i] = 9.5 + hash01(i * 79 + 37) * 6.5
    spraySeed[i] = hash01(i * 29 + 1)
  }

  // ==========================================================================
  // Active Tier Budgets & Zero-GC Diagnostics
  // ==========================================================================
  let budgetPetals = spec.qualityBudgets[currentTier].petals
  let budgetSmoke = spec.qualityBudgets[currentTier].smokePuffs
  let budgetLanternHalos = Math.min(totalLanternCapacity, spec.qualityBudgets[currentTier].lanternHalos)
  let budgetMist = spec.qualityBudgets[currentTier].valleyMistRibbons
  let budgetRainSplashes = spec.qualityBudgets[currentTier].rainSplashes
  let budgetSpillway = spec.qualityBudgets[currentTier].spillwayDroplets
  let budgetCampfireEmbers = currentTier === 'fast' ? Math.min(12, maxCampfireEmbers) : currentTier === 'balanced' ? Math.min(24, maxCampfireEmbers) : maxCampfireEmbers

  const diagnostics: GhibliWorldVfxDiagnostics = {
    tier: currentTier,
    activePetals: budgetPetals,
    activeSmokePuffs: budgetSmoke,
    activeCampfires: campfireCount,
    activeCampfireEmbers: budgetCampfireEmbers,
    activeLanternHalos: 0,
    activeLanternMoths: 0,
    activeValleyMistRibbons: budgetMist,
    activeRainRibbons: 0,
    activeRainSplashes: 0,
    activeSpillwayDroplets: 0,
    petalSuppression01: 0,
    mistVisibility01: 0,
    lanternVisibility01: 0,
    rainActive01: 0,
    forgeSmokeStrength01: 0,
    campfireLightIntensity: 0,
    totalActiveInstances: 0,
  }

  const syncCountsFromTier = (): void => {
    const b = spec.qualityBudgets[currentTier]
    budgetPetals = Math.min(maxPetals, b.petals)
    budgetSmoke = Math.min(maxSmoke, b.smokePuffs)
    budgetLanternHalos = Math.min(totalLanternCapacity, b.lanternHalos)
    budgetMist = Math.min(maxMist, b.valleyMistRibbons)
    budgetRainSplashes = Math.min(maxRainSplashes, b.rainSplashes)
    budgetSpillway = Math.min(maxSpillway, b.spillwayDroplets)
    budgetCampfireEmbers =
      currentTier === 'fast'
        ? Math.min(12, maxCampfireEmbers)
        : currentTier === 'balanced'
          ? Math.min(24, maxCampfireEmbers)
          : maxCampfireEmbers

    petalMesh.count = budgetPetals
    smokeMesh.count = budgetSmoke
    emberMesh.count = budgetCampfireEmbers
    mistMesh.count = budgetMist
    diagnostics.tier = currentTier
  }

  syncCountsFromTier()

  let mistForceRebuild = true
  let vfxFrameTick = 0

  const applyQualityTier = (tier: GhibliVfxQualityTier): void => {
    currentTier = tier
    syncCountsFromTier()
    mistForceRebuild = true
  }

  let disposed = false
  let splashesInitialized = false

  const respawnSplashAt = (idx: number, camX: number, camZ: number): void => {
    splashSeedCounter = (splashSeedCounter + 1) | 0
    const ang = hash01(splashSeedCounter * 37 + idx * 13) * Math.PI * 2
    const rad = 2.4 + Math.sqrt(hash01(splashSeedCounter * 53 + idx * 19)) * 21.5
    const sx = camX + Math.cos(ang) * rad
    const sz = camZ + Math.sin(ang) * rad
    const terrainY = terrain.getTerrainHeight(sx, sz)
    const waterY = terrain.isReservoirWater(sx, sz)
      ? terrain.reservoirWaterY
      : terrain.isTailraceWater(sx, sz)
        ? terrain.tailraceWaterY
        : -1e9
    const safeTerrainY = Number.isFinite(terrainY) ? terrainY : 0
    splashWorldX[idx] = sx
    splashWorldY[idx] = Math.max(safeTerrainY, waterY) + 0.04
    splashWorldZ[idx] = sz
  }

  const update = (rawDt: number, timeSec: number, frame: GhibliWorldVfxFrame): void => {
    if (disposed) return
    const dt = Math.max(0, Math.min(0.1, rawDt))
    vfxFrameTick = (vfxFrameTick + 1) | 0
    const camPos = frame.cameraPos
    const camX = camPos.x
    const camY = camPos.y
    const camZ = camPos.z
    const rainIntensity = clamp01(frame.rainIntensity)
    const nocturnalGlow = clamp01(frame.nocturnalGlow)
    const spillwayDischarge = clamp01(frame.spillwayDischarge01)
    const hearthGlow = clamp01(frame.hearthGlow01)
    const bellowsAirflow = clamp01(frame.bellowsAirflow01 ?? 0)

    const dayFactor = clamp01(sharedUniforms.uDayFactor.value)
    const mistDensity = Math.max(0, sharedUniforms.uMistDensity.value)
    const windStrength = Math.max(0.05, sharedUniforms.uWindStrength.value)
    const wLen = Math.hypot(sharedUniforms.uWindDir.value.x, sharedUniforms.uWindDir.value.y) || 1.0
    const windDirX = sharedUniforms.uWindDir.value.x / wLen
    const windDirZ = sharedUniforms.uWindDir.value.y / wLen

    // ------------------------------------------------------------------------
    // 1. Windborne Hoa Ban Petals & Bamboo Leaves (suppressed when rain > 0.45)
    // ------------------------------------------------------------------------
    const fullValleyVfx = isCaptureMode || currentTier === 'high'
    const petalSuppression = smoothstep(0.45, 0.85, rainIntensity)
    const petalOpacity = 1.0 - petalSuppression
    petalMat.uniforms.uPetalOpacity.value = petalOpacity
    let anyPetalZoneNear = fullValleyVfx
    for (let z = 0; z < petalZoneCount; z++) {
      const zdx = petalZoneCx[z] - camX
      const zdz = petalZoneCz[z] - camZ
      const maxRange = petalZoneRad[z] + 260.0
      const active = fullValleyVfx || zdx * zdx + zdz * zdz <= maxRange * maxRange
      petalZoneActive[z] = active ? 1 : 0
      if (active) anyPetalZoneNear = true
    }
    const petalsVisible = petalOpacity > 0.015 && budgetPetals > 0 && anyPetalZoneNear
    petalMesh.visible = petalsVisible
    diagnostics.petalSuppression01 = petalSuppression

    if (petalsVisible) {
      petalMesh.count = budgetPetals
      const timeSecFloor7 = Math.floor(timeSec * 7)
      const timeSecFloor11 = Math.floor(timeSec * 11)
      for (let i = 0; i < budgetPetals; i++) {
        const zIdx = petalZoneIdx[i]
        if (petalZoneActive[zIdx] === 0) {
          petalMesh.setMatrixAt(i, _zeroScaleMat4)
          continue
        }
        const cx = petalZoneCx[zIdx]
        const cz = petalZoneCz[zIdx]
        const zoneRad = petalZoneRad[zIdx]
        const driftSpeed = (0.85 + windStrength * 2.4) * petalDriftMul[i]
        petalX[i] += (windDirX * driftSpeed + Math.sin(timeSec * 0.9 + petalSeedArr[i] * 14.0) * 0.35) * dt
        petalZ[i] += (windDirZ * driftSpeed + Math.cos(timeSec * 0.8 + petalSeedArr[i] * 17.0) * 0.35) * dt
        petalY[i] -= petalFallSpeed[i] * dt

        const dx = petalX[i] - cx
        const dz = petalZ[i] - cz
        const outOfRad = dx * dx + dz * dz > petalZoneRadSq[zIdx]
        if (petalY[i] < petalZoneMinY[zIdx] || outOfRad) {
          const ang = hash01(i * 41 + timeSecFloor7) * Math.PI * 2
          const r = Math.sqrt(hash01(i * 59 + timeSecFloor11)) * zoneRad * 0.92
          petalX[i] = cx + Math.cos(ang) * r - windDirX * zoneRad * 0.25
          petalZ[i] = cz + Math.sin(ang) * r - windDirZ * zoneRad * 0.25
          petalY[i] = petalZoneMaxY[zIdx] - hash01(i * 73) * 2.5
        }

        const spin = timeSec * (1.6 + petalSeedArr[i] * 1.9) + petalSeedArr[i] * 6.28
        _pos.set(petalX[i], petalY[i], petalZ[i])
        _euler.set(
          Math.sin(spin * 0.7) * 0.95,
          spin,
          Math.cos(spin * 0.85) * 0.75,
        )
        _quat.setFromEuler(_euler)
        const s = (0.82 + petalSeedArr[i] * 0.48) * (0.55 + 0.45 * petalOpacity)
        _scale.set(s, s, s)
        _mat4.compose(_pos, _quat, _scale)
        petalMesh.setMatrixAt(i, _mat4)
      }
      petalMesh.instanceMatrix.needsUpdate = true
      diagnostics.activePetals = budgetPetals
    } else {
      petalMesh.count = 0
      diagnostics.activePetals = 0
    }

    // ------------------------------------------------------------------------
    // 2. Curling Tày Stilt-House & Forge Chimney Woodsmoke
    // ------------------------------------------------------------------------
    const stiltChimneyBoost = 0.32 + 0.68 * clamp01(nocturnalGlow * 0.95 + (1.0 - dayFactor) * 0.55)
    const forgeSmokeStrength = clamp01(0.16 + hearthGlow * 0.82 + bellowsAirflow * 0.22)
    const rainSmokeDamp = 1.0 - 0.35 * rainIntensity
    diagnostics.forgeSmokeStrength01 = forgeSmokeStrength

    const SMOKE_CULL_DIST_SQ = 720.0 * 720.0
    let anySmokeNear = fullValleyVfx
    for (let e = 0; e < smokeEmitters.length; e++) {
      const edx = smokeEmitX[e] - camX
      const edz = smokeEmitZ[e] - camZ
      const active = fullValleyVfx || edx * edx + edz * edz <= SMOKE_CULL_DIST_SQ
      smokeEmitActive[e] = active ? 1 : 0
      if (active) anySmokeNear = true
    }

    if (budgetSmoke > 0 && anySmokeNear) {
      smokeMesh.count = budgetSmoke
      smokeMesh.visible = true
      for (let i = 0; i < budgetSmoke; i++) {
        const eIdx = smokeEmitterIdx[i]
        if (smokeEmitActive[eIdx] === 0) {
          smokeMesh.setMatrixAt(i, _zeroScaleMat4)
          continue
        }
        const em = smokeEmitters[eIdx]
        const isForge = Boolean(em.coupledToHearth)
        const isSteam = Boolean(em.isSteam)
        const strength = (isForge ? forgeSmokeStrength : isSteam ? 0.78 : stiltChimneyBoost) * rainSmokeDamp
        const riseSpeed = isForge ? 0.14 + hearthGlow * 0.14 + bellowsAirflow * 0.06 : isSteam ? 0.24 : 0.11

        smokePhase[i] = (smokePhase[i] + dt * riseSpeed) % 1.0
        const life = smokePhase[i]
        const riseH = em.riseHeightM * (isForge ? 0.55 + 0.65 * hearthGlow : 1.0)
        const bend = life * life * (2.6 + windStrength * 7.8)
        const swirlAng = timeSec * 1.1 + smokeSeed[i] * 12.0 + life * 4.5
        const swirlR = em.radiusM * (0.4 + life * 2.1)

        _pos.set(
          smokeEmitX[eIdx] + windDirX * bend + Math.cos(swirlAng) * swirlR,
          smokeEmitY[eIdx] + life * riseH,
          smokeEmitZ[eIdx] + windDirZ * bend + Math.sin(swirlAng) * swirlR,
        )
        const puffSize = em.radiusM * (1.35 + life * (isSteam ? 3.2 : 5.4)) * (0.65 + 0.45 * strength)
        _scale.set(puffSize, puffSize, puffSize)
        _mat4.compose(_pos, _identityQuat, _scale)
        smokeMesh.setMatrixAt(i, _mat4)

        const mOff = i * 4
        smokeMetaArr[mOff] = life
        smokeMetaArr[mOff + 1] = smokeSeed[i]
        smokeMetaArr[mOff + 2] = isSteam ? 1.0 : 0.0
        smokeMetaArr[mOff + 3] = strength
      }
      smokeMesh.instanceMatrix.needsUpdate = true
      smokeMetaAttr.needsUpdate = true
      diagnostics.activeSmokePuffs = budgetSmoke
    } else {
      smokeMesh.count = 0
      smokeMesh.visible = false
      diagnostics.activeSmokePuffs = 0
    }

    // ------------------------------------------------------------------------
    // 3. Layered Cel Gouache Campfires + Crackling Embers + Nocturnal Lights
    // ------------------------------------------------------------------------
    const fireRainFactor = 1.0 - 0.55 * smoothstep(0.35, 0.95, rainIntensity)
    const flameIntensity = (0.52 + 0.62 * clamp01(nocturnalGlow + (1.0 - dayFactor) * 0.45)) * fireRainFactor
    flameMat.uniforms.uFlameIntensity.value = flameIntensity
    emberMat.uniforms.uEmberGain.value = flameIntensity

    const CAMPFIRE_CULL_DIST_SQ = 340.0 * 340.0
    let anyCampfireNear = fullValleyVfx
    for (let c = 0; c < campfireCount; c++) {
      const cdx = campfireBaseX[c] - camX
      const cdz = campfireBaseZ[c] - camZ
      const active = fullValleyVfx || cdx * cdx + cdz * cdz <= CAMPFIRE_CULL_DIST_SQ
      campfireActive[c] = active ? 1 : 0
      if (active) anyCampfireNear = true
    }

    let flameCursor = 0
    let maxCampLightIntensity = 0
    for (let c = 0; c < campfireCount; c++) {
      const cf = campfireEmitters[c]
      const cx = campfireBaseX[c]
      const cy = campfireBaseY[c]
      const cz = campfireBaseZ[c]

      if (campfireActive[c] === 1) {
        const breath = 0.92 + 0.12 * Math.sin(timeSec * 6.4 + c * 2.3)
        for (let t = 0; t < flamesPerFire; t++) {
          const yaw = (t / flamesPerFire) * Math.PI + c * 0.45
          const tongueScale = t === 0 ? 1.0 : t === 1 ? 0.84 : 0.72
          _pos.set(cx, cy, cz)
          _euler.set(0, yaw, 0)
          _quat.setFromEuler(_euler)
          _scale.set(
            cf.radiusM * 1.85 * tongueScale,
            cf.flameHeightM * tongueScale * breath * (0.72 + 0.35 * flameIntensity),
            1.0,
          )
          _mat4.compose(_pos, _quat, _scale)
          flameMesh.setMatrixAt(flameCursor, _mat4)
          flameCursor++
        }
      } else {
        for (let t = 0; t < flamesPerFire; t++) {
          flameMesh.setMatrixAt(flameCursor, _zeroScaleMat4)
          flameCursor++
        }
      }

      // Warm nocturnal fire illumination — strictly gated when `nocturnalGlow <= 0.08`
      const light = campfireLights[c]
      if (nocturnalGlow > 0.08 && campfireActive[c] === 1) {
        const nightRamp = smoothstep(0.08, 0.38, nocturnalGlow)
        const flicker = 0.90 + 0.10 * Math.sin(timeSec * 11.3 + c * 3.7) * Math.cos(timeSec * 7.1 + c)
        const intensity = (1.8 + 2.8 * nightRamp) * flicker * fireRainFactor
        if (light) {
          light.visible = true
          light.intensity = intensity
        }
        if (intensity > maxCampLightIntensity) maxCampLightIntensity = intensity
      } else if (light) {
        light.visible = false
        light.intensity = 0
      }
    }
    flameMesh.visible = anyCampfireNear && totalFlames > 0
    flameMesh.count = flameMesh.visible ? totalFlames : 0
    if (flameMesh.visible) {
      flameMesh.instanceMatrix.needsUpdate = true
    }
    diagnostics.activeCampfires = flameMesh.visible ? campfireCount : 0
    diagnostics.campfireLightIntensity = maxCampLightIntensity

    if (anyCampfireNear && budgetCampfireEmbers > 0) {
      emberMesh.visible = true
      emberMesh.count = budgetCampfireEmbers
      for (let i = 0; i < budgetCampfireEmbers; i++) {
        const c = i % campfireCount
        if (campfireActive[c] === 0) {
          emberMesh.setMatrixAt(i, _zeroScaleMat4)
          continue
        }
        const cf = campfireEmitters[c]
        const rate = (0.36 + 0.14 * (i % 4)) * cf.emberRate
        const u = (timeSec * rate + emberPhaseOffset[i]) % 1.0
        const swirl = timeSec * 2.6 + i * 2.1
        const rad = cf.radiusM * (0.25 + 0.65 * u)
        _pos.set(
          campfireBaseX[c] + Math.cos(swirl) * rad + windDirX * u * windStrength * 0.75,
          campfireBaseY[c] + 0.25 + u * (cf.flameHeightM * 2.35),
          campfireBaseZ[c] + Math.sin(swirl) * rad + windDirZ * u * windStrength * 0.75,
        )
        const s = Math.sin(u * Math.PI) * 0.11 * (0.6 + 0.5 * flameIntensity)
        _scale.set(s, s, s)
        _mat4.compose(_pos, _identityQuat, _scale)
        emberMesh.setMatrixAt(i, _mat4)
      }
      emberMesh.instanceMatrix.needsUpdate = true
      diagnostics.activeCampfireEmbers = budgetCampfireEmbers
    } else {
      emberMesh.visible = false
      emberMesh.count = 0
      diagnostics.activeCampfireEmbers = 0
    }

    // ------------------------------------------------------------------------
    // 4. Nocturnal Amber Lantern Halos & Orbiting Moths (nocturnalGlow > 0.08)
    // ------------------------------------------------------------------------
    const lanternsActive = nocturnalGlow > 0.08
    if (lanternsActive) {
      const lanternRamp = smoothstep(0.08, 0.35, nocturnalGlow)
      haloMat.uniforms.uLanternAlpha.value = lanternRamp
      haloMesh.visible = budgetLanternHalos > 0
      haloMesh.count = budgetLanternHalos

      const activeMoths = Math.min(maxMoths, Math.max(4, Math.floor(budgetLanternHalos * 0.85)))
      // Moths shelter in heavy rain
      const mothAlpha = lanternRamp * (1.0 - smoothstep(0.35, 0.75, rainIntensity))
      mothMat.uniforms.uMothAlpha.value = mothAlpha
      const MOTH_CULL_DIST_SQ = 180.0 * 180.0
      if (mothAlpha > 0.02 && activeMoths > 0) {
        let visibleMothCount = 0
        for (let i = 0; i < activeMoths; i++) {
          const aIdx = mothAnchorIdx[i]
          const adx = lanternAnchorX[aIdx] - camX
          const adz = lanternAnchorZ[aIdx] - camZ
          if (!fullValleyVfx && adx * adx + adz * adz > MOTH_CULL_DIST_SQ) {
            mothMesh.setMatrixAt(i, _zeroScaleMat4)
            continue
          }
          visibleMothCount++
          const seed = mothSeedArr[i]
          const orbitSpeed = 2.1 + seed * 1.9
          const t = timeSec * orbitSpeed + seed * 18.0
          const orbitR = 0.26 + seed * 0.44
          const mx = lanternAnchorX[aIdx] + Math.cos(t) * orbitR
          const my = lanternAnchorY[aIdx] + Math.sin(t * 1.7 + seed * 5.0) * 0.24
          const mz = lanternAnchorZ[aIdx] + Math.sin(t * 0.92) * orbitR

          _pos.set(mx, my, mz)
          _euler.set(0.22 * Math.sin(t * 2.0), -t, 0)
          _quat.setFromEuler(_euler)
          _scale.setScalar(0.85 + seed * 0.4)
          _mat4.compose(_pos, _quat, _scale)
          mothMesh.setMatrixAt(i, _mat4)
        }
        mothMesh.visible = visibleMothCount > 0
        mothMesh.count = mothMesh.visible ? activeMoths : 0
        if (mothMesh.visible) {
          mothMesh.instanceMatrix.needsUpdate = true
        }
        diagnostics.activeLanternMoths = visibleMothCount
      } else {
        mothMesh.visible = false
        mothMesh.count = 0
        diagnostics.activeLanternMoths = 0
      }

      diagnostics.activeLanternHalos = budgetLanternHalos
      diagnostics.lanternVisibility01 = lanternRamp
    } else {
      haloMat.uniforms.uLanternAlpha.value = 0
      haloMesh.visible = false
      haloMesh.count = 0
      mothMat.uniforms.uMothAlpha.value = 0
      mothMesh.visible = false
      mothMesh.count = 0
      diagnostics.activeLanternHalos = 0
      diagnostics.activeLanternMoths = 0
      diagnostics.lanternVisibility01 = 0
    }

    // ------------------------------------------------------------------------
    // 5. Valley-Hugging Drifting River Mist Ribbons (peaks via uMistDensity)
    // ------------------------------------------------------------------------
    const mistVis = clamp01(0.08 + smoothstep(0.03, 0.34, mistDensity) * 0.92)
    mistMat.uniforms.uMistBoost.value = mistVis
    mistMesh.visible = mistVis > 0.02 && budgetMist > 0
    mistMesh.count = mistMesh.visible ? budgetMist : 0
    diagnostics.mistVisibility01 = mistVis
    diagnostics.activeValleyMistRibbons = mistMesh.visible ? budgetMist : 0

    // Mist shader scrolls UVs smoothly at 60 FPS via uTime; full 60 Hz drift on HIGH/capture, 30 Hz on balanced/fast
    if (mistMesh.visible && (mistForceRebuild || fullValleyVfx || (vfxFrameTick & 1) === 0)) {
      mistForceRebuild = false
      for (let i = 0; i < budgetMist; i++) {
        const s = mistSeedArr[i]
        const driftOffset = Math.sin(timeSec * (0.08 + s * 0.05) + s * 11.0) * 8.5
        const bobY = Math.sin(timeSec * 0.24 + s * 7.0) * 0.08
        _pos.set(
          mistBaseX[i] + windDirX * driftOffset,
          mistBaseY[i] + bobY,
          mistBaseZ[i] + windDirZ * driftOffset,
        )
        _euler.set(0, mistYaw[i], 0)
        _quat.setFromEuler(_euler)
        _scale.set(mistWidth[i], 1.0, mistLength[i])
        _mat4.compose(_pos, _quat, _scale)
        mistMesh.setMatrixAt(i, _mat4)
      }
      mistMesh.instanceMatrix.needsUpdate = true
    }

    // ------------------------------------------------------------------------
    // 6. Camera-Anchored Volumetric Rain Ribbons + Expanding Splash Rings
    // ------------------------------------------------------------------------
    const rainActive = rainIntensity > 0.05 && budgetRainSplashes > 0
    if (rainActive) {
      const rainRamp = smoothstep(0.05, 0.28, rainIntensity)
      rainRibbonMat.uniforms.uRainAlpha.value = rainRamp
      splashRingMat.uniforms.uRainAlpha.value = rainRamp
      rainRibbonMesh.visible = true
      splashRingMesh.visible = true
      rainRibbonMesh.count = budgetRainSplashes
      splashRingMesh.count = budgetRainSplashes
      if (rainRibbonMesh.boundingSphere) {
        rainRibbonMesh.boundingSphere.center.set(camX, camY + 6.0, camZ)
      }
      if (splashRingMesh.boundingSphere) {
        splashRingMesh.boundingSphere.center.set(camX, camY, camZ)
      }

      // Slant ribbons cleanly along wind direction matching SkyAndLighting diagonal monsoon streaks
      _dir.set(windDirX * windStrength * 5.2, -16.5, windDirZ * windStrength * 5.2).normalize()
      setQuatFromUpToDir(_dir, _rainQuat)

      for (let i = 0; i < budgetRainSplashes; i++) {
        rainOffsetY[i] -= rainFallSpeed[i] * dt
        if (rainOffsetY[i] < -4.0) {
          rainOffsetY[i] += 22.0
        }
        _pos.set(
          camX + rainOffsetX[i],
          camY + rainOffsetY[i],
          camZ + rainOffsetZ[i],
        )
        const lenScale = 0.72 + 0.55 * rainIntensity
        _scale.set(1.0, lenScale, 1.0)
        _mat4.compose(_pos, _rainQuat, _scale)
        rainRibbonMesh.setMatrixAt(i, _mat4)

        // Expanding terrain/water-snapped splash rings
        const sdx = splashWorldX[i] - camX
        const sdz = splashWorldZ[i] - camZ
        if (!splashesInitialized || sdx * sdx + sdz * sdz > 28.0 * 28.0) {
          respawnSplashAt(i, camX, camZ)
        }
        splashLifeArr[i] += dt / splashDur[i]
        if (splashLifeArr[i] >= 1.0) {
          splashLifeArr[i] %= 1.0
          respawnSplashAt(i, camX, camZ)
        }
        _pos.set(splashWorldX[i], splashWorldY[i], splashWorldZ[i])
        const ringScale = 0.72 + 0.62 * rainIntensity
        _scale.set(ringScale, 1.0, ringScale)
        _mat4.compose(_pos, _identityQuat, _scale)
        splashRingMesh.setMatrixAt(i, _mat4)
      }
      splashesInitialized = true
      rainRibbonMesh.instanceMatrix.needsUpdate = true
      splashRingMesh.instanceMatrix.needsUpdate = true
      splashLifeAttr.needsUpdate = true

      diagnostics.activeRainRibbons = budgetRainSplashes
      diagnostics.activeRainSplashes = budgetRainSplashes
      diagnostics.rainActive01 = rainRamp
    } else {
      rainRibbonMat.uniforms.uRainAlpha.value = 0
      splashRingMat.uniforms.uRainAlpha.value = 0
      rainRibbonMesh.visible = false
      splashRingMesh.visible = false
      rainRibbonMesh.count = 0
      splashRingMesh.count = 0
      splashesInitialized = false
      diagnostics.activeRainRibbons = 0
      diagnostics.activeRainSplashes = 0
      diagnostics.rainActive01 = 0
    }

    // ------------------------------------------------------------------------
    // 7. High-Velocity Spillway Aerated Ballistic Spray Droplets
    // ------------------------------------------------------------------------
    const sDx = sprayMidX - camX
    const sDy = sprayMidY - camY
    const sDz = sprayMidZ - camZ
    const SPILLWAY_CULL_DIST_SQ = 820.0 * 820.0
    const spillwayInRange = fullValleyVfx || sDx * sDx + sDy * sDy + sDz * sDz <= SPILLWAY_CULL_DIST_SQ
    const spillwayActive = spillwayDischarge > 0.02 && budgetSpillway > 0 && spillwayInRange
    if (spillwayActive) {
      const activeSpray = Math.max(8, Math.round(budgetSpillway * (0.28 + 0.72 * spillwayDischarge)))
      sprayMat.uniforms.uDischargeAlpha.value = smoothstep(0.02, 0.25, spillwayDischarge)
      sprayMesh.visible = true
      sprayMesh.count = activeSpray

      for (let i = 0; i < activeSpray; i++) {
        const u = (sprayPhase[i] + timeSec * spraySpeed[i] * (0.65 + 0.55 * spillwayDischarge)) % 1.0
        const lat = sprayLateral[i] * (0.85 + 0.45 * u)
        const arcH = sprayArcLift[i] * (0.45 + 0.65 * spillwayDischarge)
        // Exact parabolic trajectory passing through lip (u=0) -> impact (u=1)
        const px = lipX + travelDx * u + rightX * lat + windDirX * u * u * windStrength * 3.4
        const py = lipY + travelDy * u + 4.0 * arcH * u * (1.0 - u)
        const pz = lipZ + travelDz * u + rightZ * lat + windDirZ * u * u * windStrength * 3.4

        // Analytical tangent velocity for ballistic stretch orientation
        const vx = travelDx + windDirX * 2.0 * u * windStrength * 3.4
        const vy = travelDy + 4.0 * arcH * (1.0 - 2.0 * u)
        const vz = travelDz + windDirZ * 2.0 * u * windStrength * 3.4
        _dir.set(vx, vy, vz).normalize()
        setQuatFromUpToDir(_dir, _quat)

        _pos.set(px, py, pz)
        const baseW = (1.35 + u * 3.1) * (0.55 + 0.6 * spillwayDischarge)
        const stretchL = baseW * (1.5 + 0.75 * (1.0 - u * 0.4))
        _scale.set(baseW, stretchL, baseW)
        _mat4.compose(_pos, _quat, _scale)
        sprayMesh.setMatrixAt(i, _mat4)

        sprayMetaArr[i * 2] = u
        sprayMetaArr[i * 2 + 1] = spraySeed[i]
      }
      sprayMesh.instanceMatrix.needsUpdate = true
      sprayMetaAttr.needsUpdate = true
      diagnostics.activeSpillwayDroplets = activeSpray
    } else {
      sprayMat.uniforms.uDischargeAlpha.value = 0
      sprayMesh.visible = false
      sprayMesh.count = 0
      diagnostics.activeSpillwayDroplets = 0
    }

    diagnostics.totalActiveInstances =
      diagnostics.activePetals +
      diagnostics.activeSmokePuffs +
      diagnostics.activeCampfires * flamesPerFire +
      diagnostics.activeCampfireEmbers +
      diagnostics.activeLanternHalos +
      diagnostics.activeLanternMoths +
      diagnostics.activeValleyMistRibbons +
      diagnostics.activeRainRibbons +
      diagnostics.activeRainSplashes +
      diagnostics.activeSpillwayDroplets
  }

  const getDiagnostics = (): GhibliWorldVfxDiagnostics => diagnostics

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    for (let i = 0; i < campfireLights.length; i++) {
      campfireLights[i].dispose()
    }
    for (let i = 0; i < geometriesToDispose.length; i++) {
      geometriesToDispose[i].dispose()
    }
    for (let i = 0; i < materialsToDispose.length; i++) {
      materialsToDispose[i].dispose()
    }
    geometriesToDispose.length = 0
    materialsToDispose.length = 0
    group.clear()
    if (group.parent) {
      group.parent.remove(group)
    }
  }

  return {
    group,
    applyQualityTier,
    update,
    getDiagnostics,
    dispose,
  }
}
