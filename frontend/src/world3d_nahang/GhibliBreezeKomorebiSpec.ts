/**
 * Single-Source-of-Truth Cross-Engine Studio Ghibli Breeze & Komorebi Specification
 * (`frontend/src/world3d_nahang/data/ghibli_breeze_and_komorebi.json`).
 *
 * Consumed directly by Three.js (`ForestsAndMeadows.ts`, `GhibliMaterials.ts`,
 * `GhibliSunbeams.ts`, `SkyAndLighting.ts`) AND compiled by `tools/gis_to_unity/compile_region.py`
 * into Unity 6's `world_vectors.json` (`WorldManifestModels.cs` -> `breeze_and_komorebi`).
 */
import rawSpec from './data/ghibli_breeze_and_komorebi.json'

export type SharedCanopyAnchorKind = 'broadleaf' | 'hoa_ban' | 'bamboo'
export type SharedQualityTier = 'fast' | 'balanced' | 'high'

export interface SharedWindFieldSpec {
  readonly warpSpatialFreq: number
  readonly warpTimeFreq: number
  readonly warpAmp: number
  readonly primarySpatialFreq: number
  readonly primaryTimeFreq: number
  readonly secondarySpatialFreq: number
  readonly secondaryTimeFreq: number
  readonly secondaryCrossFreq: number
  readonly microSpatialFreq: number
  readonly microTimeFreq: number
  readonly microCrossFreq: number
  readonly primaryWeight: number
  readonly secondaryWeight: number
  readonly baseGustFloor: number
  readonly gustSwellGain: number
  readonly microFlutterGain: number
  readonly minWindStrength: number
  readonly defaultDirXZ: readonly [number, number]
  readonly clearWindStrength: number
  readonly sunnyBreezeWindStrength: number
  readonly gustCrestSheenHex: string
  readonly gustCrestSheenStrength: number
  readonly grassQuadraticBendM: number
  readonly grassForeshortenRatio: number
}

export interface SharedMeadowClearingZone {
  readonly id: string
  readonly label: string
  /** Canonical Three.js right-handed world coordinates `[x_east, z_south]` in meters */
  readonly center: readonly [number, number]
  readonly innerRadiusM: number
  readonly outerRadiusM: number
  readonly grassDensity: number
}

export interface SharedMeadowScatterSpec {
  readonly highMaxGrassTufts: number
  readonly balancedScale: number
  readonly fastScale: number
  readonly wildflowerRatio: number
  readonly wildflowerPigmentsHex: readonly [string, string, string]
  readonly meadowClearings: ReadonlyArray<SharedMeadowClearingZone>
}

export interface SharedKomorebiGroveZone {
  readonly id: string
  readonly landmarkName: string
  /** Canonical Three.js right-handed world coordinates `[x_east, z_south]` in meters */
  readonly center: readonly [number, number]
  readonly radiusM: number
  readonly crownHeightOffsetM: number
  readonly crownRadiusM: number
  readonly shaftCount: number
  readonly kind: SharedCanopyAnchorKind
  readonly intensityBoost: number
}

export interface SharedKomorebiSpec {
  readonly maxShaftsHigh: number
  readonly balancedScale: number
  readonly fastScale: number
  readonly pollenMoteCount: number
  readonly fresnelPower: number
  readonly leafShutterScrollSpeed: number
  readonly groundDappleScale: number
  readonly tyndallMistBoost: number
  readonly rainSuppressionScale: number
  readonly nearFadeStartM: number
  readonly nearFadeEndM: number
  readonly dayColorHex: string
  readonly dayTipHex: string
  readonly goldenSunsetColorHex: string
  readonly goldenSunsetTipHex: string
  readonly dawnColorHex: string
  readonly komorebiGroves: ReadonlyArray<SharedKomorebiGroveZone>
}

export interface GhibliBreezeAndKomorebiSpec {
  readonly schemaVersion: string
  readonly coordinateSystem: 'three_right_handed_y_up'
  readonly referenceWorldWidthM: number
  readonly referenceWorldDepthM: number
  readonly windField: SharedWindFieldSpec
  readonly meadowScatter: SharedMeadowScatterSpec
  readonly komorebi: SharedKomorebiSpec
}

export interface SharedHeroKomorebiAnchor {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly crownRadiusM: number
  readonly kind: SharedCanopyAnchorKind
  readonly groveId: string
  readonly landmarkName: string
  readonly intensityBoost: number
}

export type HeightQueryOrTerrain =
  | ((x: number, z: number) => number)
  | { getTerrainHeight(x: number, z: number): number }
  | { getHeightAt(x: number, z: number): number }

function normalizeKind(kind: string): SharedCanopyAnchorKind {
  if (kind === 'hoa_ban' || kind === 'bamboo') {
    return kind
  }
  return 'broadleaf'
}

function buildTypedSpec(): GhibliBreezeAndKomorebiSpec {
  const wf = rawSpec.windField
  const ms = rawSpec.meadowScatter
  const km = rawSpec.komorebi

  const clearings: SharedMeadowClearingZone[] = ms.meadowClearings.map((c) => ({
    id: c.id,
    label: c.label,
    center: [c.center[0], c.center[1]] as const,
    innerRadiusM: c.innerRadiusM,
    outerRadiusM: c.outerRadiusM,
    grassDensity: c.grassDensity,
  }))

  const groves: SharedKomorebiGroveZone[] = km.komorebiGroves.map((g) => ({
    id: g.id,
    landmarkName: g.landmarkName,
    center: [g.center[0], g.center[1]] as const,
    radiusM: g.radiusM,
    crownHeightOffsetM: g.crownHeightOffsetM,
    crownRadiusM: g.crownRadiusM,
    shaftCount: g.shaftCount,
    kind: normalizeKind(g.kind),
    intensityBoost: g.intensityBoost,
  }))

  return {
    schemaVersion: rawSpec.schemaVersion,
    coordinateSystem: 'three_right_handed_y_up',
    referenceWorldWidthM: rawSpec.referenceWorldWidthM,
    referenceWorldDepthM: rawSpec.referenceWorldDepthM,
    windField: {
      warpSpatialFreq: wf.warpSpatialFreq,
      warpTimeFreq: wf.warpTimeFreq,
      warpAmp: wf.warpAmp,
      primarySpatialFreq: wf.primarySpatialFreq,
      primaryTimeFreq: wf.primaryTimeFreq,
      secondarySpatialFreq: wf.secondarySpatialFreq,
      secondaryTimeFreq: wf.secondaryTimeFreq,
      secondaryCrossFreq: wf.secondaryCrossFreq,
      microSpatialFreq: wf.microSpatialFreq,
      microTimeFreq: wf.microTimeFreq,
      microCrossFreq: wf.microCrossFreq,
      primaryWeight: wf.primaryWeight,
      secondaryWeight: wf.secondaryWeight,
      baseGustFloor: wf.baseGustFloor,
      gustSwellGain: wf.gustSwellGain,
      microFlutterGain: wf.microFlutterGain,
      minWindStrength: wf.minWindStrength,
      defaultDirXZ: [wf.defaultDirXZ[0], wf.defaultDirXZ[1]] as const,
      clearWindStrength: wf.clearWindStrength,
      sunnyBreezeWindStrength: wf.sunnyBreezeWindStrength,
      gustCrestSheenHex: wf.gustCrestSheenHex,
      gustCrestSheenStrength: wf.gustCrestSheenStrength,
      grassQuadraticBendM: wf.grassQuadraticBendM,
      grassForeshortenRatio: wf.grassForeshortenRatio,
    },
    meadowScatter: {
      highMaxGrassTufts: ms.highMaxGrassTufts,
      balancedScale: ms.balancedScale,
      fastScale: ms.fastScale,
      wildflowerRatio: ms.wildflowerRatio,
      wildflowerPigmentsHex: [
        ms.wildflowerPigmentsHex[0],
        ms.wildflowerPigmentsHex[1],
        ms.wildflowerPigmentsHex[2],
      ] as const,
      meadowClearings: clearings,
    },
    komorebi: {
      maxShaftsHigh: km.maxShaftsHigh,
      balancedScale: km.balancedScale,
      fastScale: km.fastScale,
      pollenMoteCount: km.pollenMoteCount,
      fresnelPower: km.fresnelPower,
      leafShutterScrollSpeed: km.leafShutterScrollSpeed,
      groundDappleScale: km.groundDappleScale,
      tyndallMistBoost: km.tyndallMistBoost,
      rainSuppressionScale: km.rainSuppressionScale,
      nearFadeStartM: km.nearFadeStartM,
      nearFadeEndM: km.nearFadeEndM,
      dayColorHex: km.dayColorHex,
      dayTipHex: km.dayTipHex,
      goldenSunsetColorHex: km.goldenSunsetColorHex,
      goldenSunsetTipHex: km.goldenSunsetTipHex,
      dawnColorHex: km.dawnColorHex,
      komorebiGroves: groves,
    },
  }
}

export const GHIBLI_BREEZE_AND_KOMOREBI_SPEC: GhibliBreezeAndKomorebiSpec = buildTypedSpec()

const WIND = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField
const GOLDEN_ANGLE_RAD = 2.399963229728653

/**
 * Pure zero-GC CPU evaluation of the cross-engine Studio Ghibli traveling wind gust wave
 * reading exact harmonic constants from `ghibli_breeze_and_komorebi.json`.
 */
export function evaluateSharedTravelingGust(
  x: number,
  z: number,
  timeSec: number,
  windDirX = WIND.defaultDirXZ[0],
  windDirZ = WIND.defaultDirXZ[1],
  windStrength = WIND.clearWindStrength
): number {
  const dirLen = Math.hypot(windDirX, windDirZ) || 1.0
  const dx = windDirX / dirLen
  const dz = windDirZ / dirLen

  const along = x * dx + z * dz
  const across = -x * dz + z * dx

  const warp =
    Math.sin(across * WIND.warpSpatialFreq + timeSec * WIND.warpTimeFreq) * WIND.warpAmp
  const primaryWave = Math.sin(
    along * WIND.primarySpatialFreq - timeSec * WIND.primaryTimeFreq + warp
  )
  const secondaryWave = Math.sin(
    along * WIND.secondarySpatialFreq -
      timeSec * WIND.secondaryTimeFreq +
      across * WIND.secondaryCrossFreq
  )
  const microFlutter = Math.sin(
    along * WIND.microSpatialFreq - timeSec * WIND.microTimeFreq + across * WIND.microCrossFreq
  )

  const rawEnvelope =
    0.5 + 0.5 * (primaryWave * WIND.primaryWeight + secondaryWave * WIND.secondaryWeight)
  const clampedEnv = Math.max(0.0, Math.min(1.0, rawEnvelope))
  const gustSwell = clampedEnv * clampedEnv * (3.0 - 2.0 * clampedEnv)
  const strengthScale = Math.max(WIND.minWindStrength, windStrength)

  return (
    (WIND.baseGustFloor +
      WIND.gustSwellGain * gustSwell +
      WIND.microFlutterGain * microFlutter * gustSwell) *
    strengthScale
  )
}

/**
 * Pure zero-GC CPU `[0, 1]` gust crest sheen intensity matching Kazuo Oga hillside wind waves.
 */
export function evaluateSharedWindCrest01(
  x: number,
  z: number,
  timeSec: number,
  windDirX = WIND.defaultDirXZ[0],
  windDirZ = WIND.defaultDirXZ[1],
  windStrength = WIND.clearWindStrength
): number {
  const gust = evaluateSharedTravelingGust(x, z, timeSec, windDirX, windDirZ, windStrength)
  const t = Math.max(0.0, Math.min(1.0, (gust - 0.16) / 0.58))
  return t * t * (3.0 - 2.0 * t)
}

/**
 * Returns the shared Na Hang sunlit meadow clearings scaled cleanly to `(worldWidthM, worldDepthM)`.
 * Compatible 1:1 with `MeadowClearingZone` in `ForestsAndMeadows.ts`.
 */
export function getSharedMeadowClearings(
  worldWidthM = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.referenceWorldWidthM,
  worldDepthM = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.referenceWorldDepthM
): SharedMeadowClearingZone[] {
  const sx = worldWidthM / GHIBLI_BREEZE_AND_KOMOREBI_SPEC.referenceWorldWidthM
  const sz = worldDepthM / GHIBLI_BREEZE_AND_KOMOREBI_SPEC.referenceWorldDepthM
  const sr = 0.5 * (sx + sz)

  return GHIBLI_BREEZE_AND_KOMOREBI_SPEC.meadowScatter.meadowClearings.map((zone) => ({
    id: zone.id,
    label: zone.label,
    center: [zone.center[0] * sx, zone.center[1] * sz] as const,
    innerRadiusM: zone.innerRadiusM * sr,
    outerRadiusM: zone.outerRadiusM * sr,
    grassDensity: zone.grassDensity,
  }))
}

function resolveHeightFn(source: HeightQueryOrTerrain): (x: number, z: number) => number {
  if (typeof source === 'function') {
    return source
  }
  if ('getTerrainHeight' in source) {
    return (x: number, z: number) => source.getTerrainHeight(x, z)
  }
  return (x: number, z: number) => source.getHeightAt(x, z)
}

function deterministicHash01(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

/**
 * Deterministically expands the 7 curated hero `komorebiGroves` from `ghibli_breeze_and_komorebi.json`
 * into 3D `CanopySunbeamAnchor`-compatible anchors seated on `getHeightAt(x, z) + crownHeightOffsetM`.
 */
export function getSharedHeroKomorebiAnchors(
  getHeightAt: HeightQueryOrTerrain
): SharedHeroKomorebiAnchor[] {
  const sampleH = resolveHeightFn(getHeightAt)
  const groves = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.komorebi.komorebiGroves
  const anchors: SharedHeroKomorebiAnchor[] = []

  for (let gIdx = 0; gIdx < groves.length; gIdx++) {
    const grove = groves[gIdx]
    const count = Math.max(1, Math.round(grove.shaftCount))
    for (let k = 0; k < count; k++) {
      const radialFrac = k === 0 ? 0.0 : 0.48 * Math.sqrt(k / Math.max(1, count - 1))
      const radius = grove.radiusM * radialFrac
      const angle = k * GOLDEN_ANGLE_RAD + 0.37
      const ax = grove.center[0] + Math.cos(angle) * radius
      const az = grove.center[1] + Math.sin(angle) * radius
      const jitter = deterministicHash01(gIdx * 19.7 + k * 7.3)
      const groundY = sampleH(ax, az)
      const ay = groundY + grove.crownHeightOffsetM * (0.94 + 0.12 * jitter)

      anchors.push({
        x: ax,
        y: ay,
        z: az,
        crownRadiusM: grove.crownRadiusM * (0.92 + 0.16 * jitter),
        kind: grove.kind,
        groveId: grove.id,
        landmarkName: grove.landmarkName,
        intensityBoost: grove.intensityBoost,
      })
    }
  }

  return anchors
}

export function resolveSharedGrassTuftBudget(tier: SharedQualityTier): number {
  const ms = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.meadowScatter
  if (tier === 'fast') {
    return Math.round(ms.highMaxGrassTufts * ms.fastScale)
  }
  if (tier === 'balanced') {
    return Math.round(ms.highMaxGrassTufts * ms.balancedScale)
  }
  return ms.highMaxGrassTufts
}

export function resolveSharedKomorebiShaftBudget(tier: SharedQualityTier): number {
  const km = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.komorebi
  if (tier === 'fast') {
    return Math.round(km.maxShaftsHigh * km.fastScale)
  }
  if (tier === 'balanced') {
    return Math.round(km.maxShaftsHigh * km.balancedScale)
  }
  return km.maxShaftsHigh
}

/**
 * Generates GLSL wind helpers (`sampleTravelingWindGust` and `sampleGhibliWindSheen`)
 * parameterized directly from `ghibli_breeze_and_komorebi.json`.
 */
export function buildSharedGhibliWindGlsl(
  wind: SharedWindFieldSpec = GHIBLI_BREEZE_AND_KOMOREBI_SPEC.windField
): string {
  const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`)
  return /* glsl */ `
float sampleTravelingWindGust(vec2 worldXZ, float timeSec, vec2 windDir, float windStrength) {
  float dirLen = max(length(windDir), 0.0001);
  vec2 d = windDir / dirLen;
  float along = dot(worldXZ, d);
  float across = worldXZ.x * (-d.y) + worldXZ.y * d.x;

  float warp = sin(across * ${f(wind.warpSpatialFreq)} + timeSec * ${f(wind.warpTimeFreq)}) * ${f(wind.warpAmp)};
  float primaryWave = sin(along * ${f(wind.primarySpatialFreq)} - timeSec * ${f(wind.primaryTimeFreq)} + warp);
  float secondaryWave = sin(along * ${f(wind.secondarySpatialFreq)} - timeSec * ${f(wind.secondaryTimeFreq)} + across * ${f(wind.secondaryCrossFreq)});
  float microFlutter = sin(along * ${f(wind.microSpatialFreq)} - timeSec * ${f(wind.microTimeFreq)} + across * ${f(wind.microCrossFreq)});

  float rawEnvelope = clamp(0.5 + 0.5 * (primaryWave * ${f(wind.primaryWeight)} + secondaryWave * ${f(wind.secondaryWeight)}), 0.0, 1.0);
  float gustSwell = rawEnvelope * rawEnvelope * (3.0 - 2.0 * rawEnvelope);
  float strengthScale = max(${f(wind.minWindStrength)}, windStrength);

  return (${f(wind.baseGustFloor)} + ${f(wind.gustSwellGain)} * gustSwell + ${f(wind.microFlutterGain)} * microFlutter * gustSwell) * strengthScale;
}

float sampleGhibliWindSheen(vec2 worldXZ, float timeSec, vec2 windDir, float windStrength) {
  float gust = sampleTravelingWindGust(worldXZ, timeSec, windDir, windStrength);
  return smoothstep(0.16, 0.74, gust);
}
`
}

export const GHIBLI_SHARED_WIND_GLSL: string = buildSharedGhibliWindGlsl()
