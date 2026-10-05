import type * as THREE from 'three'

/**
 * Master Kazuo Oga / Studio Ghibli gouache color script for Na Hang Hydroelectric Dam & Valley.
 * Strict rules (Phase 2):
 *  - Large terrain surfaces keep controlled saturation (S <= 0.52).
 *  - Static stylized materials clamp roughness >= 0.74, metalness <= 0.08 (matte gouache).
 *  - Zero neon lime (#4ce020), zero pure black (#111111), zero flat grey cones (#888888).
 */
export const KAZUO_OGA_PALETTE = {
  // Foliage & Meadow Gouache Greens / Ochres
  sunlitSage: '#7fa650',
  richMoss: '#4f7942',
  deepViridian: '#2b5339',
  foliageInteriorAO: '#22422d',
  foliageBacklitChartreuse: '#b9e35b',
  strawOchre: '#b8a45c',
  hoaBanBlush: '#f2b8c6',
  bambooJade: '#5e8c4a',

  // Limestone, Slate & Road Pigments
  buffLimestone: '#b9ae98',
  slateIndigo: '#6c7682',
  weatheredAsphalt: '#4a5058',
  ochreShoulder: '#b79f78',
  sandstoneCobble: '#c4ae88',
  creamMarking: '#e6dfd0',

  // Civil Engineering &Vernacular Architecture
  concreteSunlit: '#cfc8ba',
  concreteWeathered: '#9a958b',
  riprapWarmGrey: '#8d887e',
  terracottaRoof: '#b8523b',
  weatheredClayTile: '#8f4736',
  palmThatch: '#9c8458',
  warmTimber: '#7a5236',
  darkStiltTimber: '#4d3524',
  agedBamboo: '#bfa36f',
  tayIndigo: '#2e4365',
  steelBlueGrey: '#516478',
  pontoonBlue: '#2f6ea6',
  tourBoatCream: '#efe8d8',
  tourBoatTealTrim: '#2d7278',
  lanternAmber: '#f6b94d',

  // Hydrological Beer-Lambert & Sky Optics
  waterShallowJade: '#4cb8a8',
  waterDeepEmerald: '#17565e',
  foamCream: '#f4f7f5',
  cumulusIvory: '#fffaf0',
  cumulusPeriwinkle: '#9fb2d4',
  shadowCobaltLift: '#335994',
  terminatorApricot: '#ff944d',
} as const

export type TopologyClass =
  | 'sloped-prism'
  | 'lofted-embankment'
  | 'swept-channel'
  | 'curved-ribbon'
  | 'lathe-cylindrical'
  | 'instanced-repetition'
  | 'articulated-truss'

export interface ObjectSculptSpec {
  objectId: string
  realWorldName: string
  /** Bounding dimensions [widthX, heightY, depthZ] in meters at 1:1 local scale */
  boundsM: [number, number, number]
  topologyClasses: Record<string, TopologyClass>
  /** Every entry MUST map 1:1 to a named child group/mesh in the procedural builder */
  detailInventory: Record<string, string>
  unseenSidesNote: string
  /** Local paths under docs/na_hang_ghibli_refs/<objectId>/ (strictly <= 5 photos) */
  referencePhotos: string[]
  /** Preferred camera azimuth/elevation for hero reference comparison */
  heroCameraSpherical?: { azimuthDeg: number; elevationDeg: number; distanceScale: number }
}

export interface HeroObjectBuildResult {
  spec: ObjectSculptSpec
  group: THREE.Group
  /** Named runtime pivots / sockets (e.g., radialGateArms, doorwaySocket, lanternNodes) */
  namedNodes: Record<string, THREE.Object3D>
  /** Emissive materials toggled/scaled during sunset & night */
  nocturnalMaterials: THREE.MeshStandardMaterial[]
}

export interface BiomeSample {
  forest: number
  meadow: number
  rock: number
  built: number
  water: number
  ndvi: number
}

export type DiurnalPresetId = 'dawn' | 'day' | 'golden_sunset' | 'night'

/** Climate-authentic Northern Vietnam weather states (zero snow/blizzard) */
export type NaHangWeatherId =
  | 'clear'
  | 'sunny_breeze'
  | 'morning_valley_mist'
  | 'sun_shower_rainbow'
  | 'tropical_rain'
  | 'monsoon_storm'
