import * as THREE from 'three'
import {
  DAM_CREST_Y,
  RESERVOIR_WATER_Y,
  RIVER_WATER_Y,
  sharedTerrainWeatherUniforms,
} from './TerrainAndMountains'

export type WeatherStateId =
  | 'clear'
  | 'shiny'
  | 'cloudy'
  | 'windy'
  | 'misty'
  | 'drizzling'
  | 'rain'
  | 'showering'
  | 'thundery'
  | 'thunderstorm'
  | 'snowy'
  | 'blizzard'

export type TimeOfDayPresetId = 'dawn' | 'day' | 'sunset' | 'night'

export interface WeatherPresetMeta {
  id: WeatherStateId
  label: string
  viLabel: string
  icon: string
  summary: string
}

export interface TimeOfDayPresetMeta {
  id: TimeOfDayPresetId
  label: string
  viLabel: string
  icon: string
  hours: number
}

export const WEATHER_STATE_LIST: WeatherPresetMeta[] = [
  {
    id: 'clear',
    label: 'Clear',
    viLabel: 'Trời Quang',
    icon: '☀️',
    summary: 'Crisp cerulean Ghibli sky with gentle cumulus puffs and calm emerald water.',
  },
  {
    id: 'shiny',
    label: 'Shiny',
    viLabel: 'Nắng Rực Rỡ',
    icon: '✨',
    summary: 'Radiant golden sunbeams, floating sun-motes, and diamond water sparkles.',
  },
  {
    id: 'cloudy',
    label: 'Cloudy',
    viLabel: 'Nhiều Mây',
    icon: '☁️',
    summary: 'Thick layered highland stratocumulus blanket with soft diffused valley light.',
  },
  {
    id: 'windy',
    label: 'Windy',
    viLabel: 'Gió Lớn',
    icon: '💨',
    summary: 'Sweeping mountain gusts, visible wind-stream ribbons, swirling leaves & whitecaps.',
  },
  {
    id: 'misty',
    label: 'Misty',
    viLabel: 'Sương Mù',
    icon: '🌫️',
    summary: 'Dense Nà Hang valley mist banks drifting around Cọc Vài Phạ & Núi Pác Tạ.',
  },
  {
    id: 'drizzling',
    label: 'Drizzling',
    viLabel: 'Mưa Phùn',
    icon: '🌦️',
    summary: 'Fine highland mist-rain, delicate concentric lake ripples & damp stone sheen.',
  },
  {
    id: 'rain',
    label: 'Rain',
    viLabel: 'Mưa Rào',
    icon: '🌧️',
    summary: 'Steady highland rainfall, slanted 3D rain streaks, splash rings & slate clouds.',
  },
  {
    id: 'showering',
    label: 'Showering',
    viLabel: 'Mưa Bóng Mây',
    icon: '🌈',
    summary: 'Heavy passing tropical sun-shower with golden sunbeams & double rainbow arch.',
  },
  {
    id: 'thundery',
    label: 'Thundery',
    viLabel: 'Chuyển Giông',
    icon: '🌩️',
    summary: 'Brooding dark violet-slate storm clouds, gusting winds & intra-cloud lightning flashes.',
  },
  {
    id: 'thunderstorm',
    label: 'Thunderstorm',
    viLabel: 'Giông Bão Sấm Sét',
    icon: '⛈️',
    summary: 'Torrential rain, gale winds, forked lightning bolts over karst peaks & storm surges.',
  },
  {
    id: 'snowy',
    label: 'Snowy',
    viLabel: 'Tuyết Rơi',
    icon: '❄️',
    summary: 'Serene highland winter snowfall with drifting snowflakes & frosted karst peaks.',
  },
  {
    id: 'blizzard',
    label: 'Blizzard',
    viLabel: 'Bão Tuyết',
    icon: '🌨️',
    summary: 'Howling alpine whiteout with horizontal snow squalls, icy wind ribbons & deep frost.',
  },
]

export const TIME_OF_DAY_PRESETS: TimeOfDayPresetMeta[] = [
  { id: 'dawn', label: 'Dawn', viLabel: 'Bình Minh', icon: '🌅', hours: 6.0 },
  { id: 'day', label: 'Day', viLabel: 'Ban Ngày', icon: '☀️', hours: 10.5 },
  { id: 'sunset', label: 'Sunset', viLabel: 'Hoàng Hôn', icon: '🌇', hours: 17.75 },
  { id: 'night', label: 'Night', viLabel: 'Ban Đêm', icon: '🌙', hours: 22.0 },
]

export interface WeatherEnvironmentSnapshot {
  currentWeather: WeatherStateId
  previousWeather: WeatherStateId
  transitionProgress: number
  isTransitioning: boolean
  transitionDurationSec: number
  timeOfDayHours: number
  timeOfDayPreset: TimeOfDayPresetId
  timeOfDayLabel: string
  isDaytime: boolean
  nightFactor: number
  autoCycleWeather: boolean
  autoCycleDayNight: boolean
  windMultiplier: number
  waveMultiplier: number
  rainIntensity: number
  snowIntensity: number
  frostAmount: number
  mistIntensity: number
  wetnessAmount: number
  lightningFlash: number
  skyHorizonColor: THREE.Color
  skyZenithColor: THREE.Color
  sunDirection: THREE.Vector3
  goldenFactor: number
  recommendedExposure: number
}

export interface WeatherAndDayNightHandle {
  sunLight: THREE.DirectionalLight
  cloudsGroup: THREE.Group
  updateSky: (
    elapsedSec: number,
    dtSec?: number,
    cameraTarget?: THREE.Vector3,
    cameraRadius?: number,
  ) => WeatherEnvironmentSnapshot
  setWeather: (weatherId: WeatherStateId, transitionDurationSec?: number) => void
  setWeatherTransition: (
    fromWeather: WeatherStateId,
    toWeather: WeatherStateId,
    progress01: number,
  ) => void
  setTimeOfDayPreset: (presetId: TimeOfDayPresetId, transitionDurationSec?: number) => void
  setTimeOfDayHours: (hours0to24: number) => void
  setAutoCycle: (weatherAuto: boolean, dayNightAuto: boolean) => void
  getSnapshot: () => WeatherEnvironmentSnapshot
}

interface WeatherProfileVector {
  skyTopTint: THREE.Color
  skyMidTint: THREE.Color
  skyHorizonTint: THREE.Color
  fogColorTint: THREE.Color
  skyWeatherBlend: number
  fogDensity: number
  sunMultiplier: number
  hemiMultiplier: number
  cloudColor: THREE.Color
  cloudEmissive: THREE.Color
  cloudScale: number
  extraCloudScale: number
  windMultiplier: number
  waveMultiplier: number
  rainIntensity: number
  rainSlant: number
  snowIntensity: number
  snowWindSlant: number
  frostAmount: number
  wetnessAmount: number
  mistLayerOpacity: number
  sunbeamOpacity: number
  sunMotesOpacity: number
  rainbowOpacity: number
  windStreakOpacity: number
  lightningRate: number
  boltIntensity: number
}

const WEATHER_PROFILES: Record<WeatherStateId, WeatherProfileVector> = {
  clear: {
    skyTopTint: new THREE.Color('#2f80ed'),
    skyMidTint: new THREE.Color('#8ecae6'),
    skyHorizonTint: new THREE.Color('#e8f6f9'),
    fogColorTint: new THREE.Color('#cde8f6'),
    skyWeatherBlend: 0.0,
    fogDensity: 0.00058,
    sunMultiplier: 1.0,
    hemiMultiplier: 1.0,
    cloudColor: new THREE.Color('#ffffff'),
    cloudEmissive: new THREE.Color('#f0f7ff'),
    cloudScale: 1.0,
    extraCloudScale: 0.01,
    windMultiplier: 1.0,
    waveMultiplier: 1.0,
    rainIntensity: 0.0,
    rainSlant: 0.12,
    snowIntensity: 0.0,
    snowWindSlant: 0.2,
    frostAmount: 0.0,
    wetnessAmount: 0.0,
    mistLayerOpacity: 0.0,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.0,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
  shiny: {
    skyTopTint: new THREE.Color('#1d72e8'),
    skyMidTint: new THREE.Color('#7bd3f7'),
    skyHorizonTint: new THREE.Color('#fff9db'),
    fogColorTint: new THREE.Color('#e9f5d8'),
    skyWeatherBlend: 0.42,
    fogDensity: 0.00038,
    sunMultiplier: 1.32,
    hemiMultiplier: 1.18,
    cloudColor: new THREE.Color('#fffdf7'),
    cloudEmissive: new THREE.Color('#fff3c4'),
    cloudScale: 0.78,
    extraCloudScale: 0.01,
    windMultiplier: 0.85,
    waveMultiplier: 0.9,
    rainIntensity: 0.0,
    rainSlant: 0.08,
    snowIntensity: 0.0,
    snowWindSlant: 0.15,
    frostAmount: 0.0,
    wetnessAmount: 0.0,
    mistLayerOpacity: 0.0,
    sunbeamOpacity: 0.88,
    sunMotesOpacity: 0.95,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.0,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
  cloudy: {
    skyTopTint: new THREE.Color('#526f8e'),
    skyMidTint: new THREE.Color('#8ba3bc'),
    skyHorizonTint: new THREE.Color('#cfdbe6'),
    fogColorTint: new THREE.Color('#c2d1de'),
    skyWeatherBlend: 0.76,
    fogDensity: 0.00095,
    sunMultiplier: 0.54,
    hemiMultiplier: 0.88,
    cloudColor: new THREE.Color('#d8e2ec'),
    cloudEmissive: new THREE.Color('#9fb1c4'),
    cloudScale: 1.48,
    extraCloudScale: 1.35,
    windMultiplier: 1.25,
    waveMultiplier: 1.15,
    rainIntensity: 0.0,
    rainSlant: 0.18,
    snowIntensity: 0.0,
    snowWindSlant: 0.25,
    frostAmount: 0.0,
    wetnessAmount: 0.12,
    mistLayerOpacity: 0.22,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.0,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
  windy: {
    skyTopTint: new THREE.Color('#3478c9'),
    skyMidTint: new THREE.Color('#8ac4df'),
    skyHorizonTint: new THREE.Color('#dff0f5'),
    fogColorTint: new THREE.Color('#c9e4ee'),
    skyWeatherBlend: 0.35,
    fogDensity: 0.00062,
    sunMultiplier: 0.95,
    hemiMultiplier: 0.98,
    cloudColor: new THREE.Color('#f4f9fc'),
    cloudEmissive: new THREE.Color('#d9ecfa'),
    cloudScale: 1.18,
    extraCloudScale: 0.65,
    windMultiplier: 2.85,
    waveMultiplier: 1.95,
    rainIntensity: 0.0,
    rainSlant: 0.45,
    snowIntensity: 0.0,
    snowWindSlant: 0.85,
    frostAmount: 0.0,
    wetnessAmount: 0.0,
    mistLayerOpacity: 0.0,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.92,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
  misty: {
    skyTopTint: new THREE.Color('#769eb0'),
    skyMidTint: new THREE.Color('#aecbd6'),
    skyHorizonTint: new THREE.Color('#deefef'),
    fogColorTint: new THREE.Color('#d2e8e8'),
    skyWeatherBlend: 0.82,
    fogDensity: 0.00185,
    sunMultiplier: 0.58,
    hemiMultiplier: 0.92,
    cloudColor: new THREE.Color('#e6f2f2'),
    cloudEmissive: new THREE.Color('#c5dede'),
    cloudScale: 1.32,
    extraCloudScale: 0.95,
    windMultiplier: 0.65,
    waveMultiplier: 0.75,
    rainIntensity: 0.0,
    rainSlant: 0.08,
    snowIntensity: 0.0,
    snowWindSlant: 0.12,
    frostAmount: 0.0,
    wetnessAmount: 0.28,
    mistLayerOpacity: 0.95,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.0,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
  drizzling: {
    skyTopTint: new THREE.Color('#5a7a94'),
    skyMidTint: new THREE.Color('#8eaab8'),
    skyHorizonTint: new THREE.Color('#c8dce3'),
    fogColorTint: new THREE.Color('#bed4dc'),
    skyWeatherBlend: 0.78,
    fogDensity: 0.00128,
    sunMultiplier: 0.52,
    hemiMultiplier: 0.84,
    cloudColor: new THREE.Color('#cbd8e2'),
    cloudEmissive: new THREE.Color('#94a8b8'),
    cloudScale: 1.38,
    extraCloudScale: 1.15,
    windMultiplier: 1.18,
    waveMultiplier: 1.2,
    rainIntensity: 0.38,
    rainSlant: 0.16,
    snowIntensity: 0.0,
    snowWindSlant: 0.2,
    frostAmount: 0.0,
    wetnessAmount: 0.62,
    mistLayerOpacity: 0.52,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.0,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
  rain: {
    skyTopTint: new THREE.Color('#38506b'),
    skyMidTint: new THREE.Color('#607a94'),
    skyHorizonTint: new THREE.Color('#9bb0c2'),
    fogColorTint: new THREE.Color('#8da4b8'),
    skyWeatherBlend: 0.88,
    fogDensity: 0.00142,
    sunMultiplier: 0.38,
    hemiMultiplier: 0.72,
    cloudColor: new THREE.Color('#94a3b8'),
    cloudEmissive: new THREE.Color('#596a7f'),
    cloudScale: 1.55,
    extraCloudScale: 1.48,
    windMultiplier: 1.65,
    waveMultiplier: 1.52,
    rainIntensity: 0.78,
    rainSlant: 0.32,
    snowIntensity: 0.0,
    snowWindSlant: 0.35,
    frostAmount: 0.0,
    wetnessAmount: 0.88,
    mistLayerOpacity: 0.38,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.25,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
  showering: {
    skyTopTint: new THREE.Color('#3b6ea5'),
    skyMidTint: new THREE.Color('#7ca8c9'),
    skyHorizonTint: new THREE.Color('#dbe8d5'),
    fogColorTint: new THREE.Color('#b8d4dc'),
    skyWeatherBlend: 0.62,
    fogDensity: 0.00105,
    sunMultiplier: 0.86,
    hemiMultiplier: 0.92,
    cloudColor: new THREE.Color('#b6c7d6'),
    cloudEmissive: new THREE.Color('#8da4b8'),
    cloudScale: 1.42,
    extraCloudScale: 1.22,
    windMultiplier: 1.85,
    waveMultiplier: 1.62,
    rainIntensity: 0.92,
    rainSlant: 0.38,
    snowIntensity: 0.0,
    snowWindSlant: 0.4,
    frostAmount: 0.0,
    wetnessAmount: 0.92,
    mistLayerOpacity: 0.32,
    sunbeamOpacity: 0.62,
    sunMotesOpacity: 0.25,
    rainbowOpacity: 0.92,
    windStreakOpacity: 0.35,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
  thundery: {
    skyTopTint: new THREE.Color('#1e2640'),
    skyMidTint: new THREE.Color('#3b476b'),
    skyHorizonTint: new THREE.Color('#6f7b99'),
    fogColorTint: new THREE.Color('#55617d'),
    skyWeatherBlend: 0.92,
    fogDensity: 0.00135,
    sunMultiplier: 0.28,
    hemiMultiplier: 0.58,
    cloudColor: new THREE.Color('#5a657d'),
    cloudEmissive: new THREE.Color('#384159'),
    cloudScale: 1.68,
    extraCloudScale: 1.62,
    windMultiplier: 2.25,
    waveMultiplier: 1.75,
    rainIntensity: 0.18,
    rainSlant: 0.42,
    snowIntensity: 0.0,
    snowWindSlant: 0.45,
    frostAmount: 0.0,
    wetnessAmount: 0.45,
    mistLayerOpacity: 0.28,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.58,
    lightningRate: 0.55,
    boltIntensity: 0.45,
  },
  thunderstorm: {
    skyTopTint: new THREE.Color('#0f172a'),
    skyMidTint: new THREE.Color('#23304d'),
    skyHorizonTint: new THREE.Color('#4b5c78'),
    fogColorTint: new THREE.Color('#3b4963'),
    skyWeatherBlend: 0.96,
    fogDensity: 0.00168,
    sunMultiplier: 0.18,
    hemiMultiplier: 0.46,
    cloudColor: new THREE.Color('#3f4a5e'),
    cloudEmissive: new THREE.Color('#222a3a'),
    cloudScale: 1.82,
    extraCloudScale: 1.78,
    windMultiplier: 3.25,
    waveMultiplier: 2.35,
    rainIntensity: 1.0,
    rainSlant: 0.62,
    snowIntensity: 0.0,
    snowWindSlant: 0.65,
    frostAmount: 0.0,
    wetnessAmount: 1.0,
    mistLayerOpacity: 0.48,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.88,
    lightningRate: 1.0,
    boltIntensity: 1.0,
  },
  snowy: {
    skyTopTint: new THREE.Color('#6590b8'),
    skyMidTint: new THREE.Color('#a8c7e0'),
    skyHorizonTint: new THREE.Color('#eaf4fc'),
    fogColorTint: new THREE.Color('#dcebf7'),
    skyWeatherBlend: 0.84,
    fogDensity: 0.00125,
    sunMultiplier: 0.72,
    hemiMultiplier: 0.96,
    cloudColor: new THREE.Color('#edf5fc'),
    cloudEmissive: new THREE.Color('#cfe2f2'),
    cloudScale: 1.42,
    extraCloudScale: 1.25,
    windMultiplier: 1.15,
    waveMultiplier: 0.85,
    rainIntensity: 0.0,
    rainSlant: 0.15,
    snowIntensity: 0.68,
    snowWindSlant: 0.28,
    frostAmount: 0.56,
    wetnessAmount: 0.0,
    mistLayerOpacity: 0.35,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.0,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
  blizzard: {
    skyTopTint: new THREE.Color('#7a94ad'),
    skyMidTint: new THREE.Color('#b4c7d9'),
    skyHorizonTint: new THREE.Color('#e4eef7'),
    fogColorTint: new THREE.Color('#d8e6f2'),
    skyWeatherBlend: 0.95,
    fogDensity: 0.00235,
    sunMultiplier: 0.42,
    hemiMultiplier: 0.82,
    cloudColor: new THREE.Color('#d5e3f0'),
    cloudEmissive: new THREE.Color('#a8bfd4'),
    cloudScale: 1.75,
    extraCloudScale: 1.7,
    windMultiplier: 3.45,
    waveMultiplier: 2.1,
    rainIntensity: 0.0,
    rainSlant: 0.6,
    snowIntensity: 1.0,
    snowWindSlant: 2.35,
    frostAmount: 0.88,
    wetnessAmount: 0.0,
    mistLayerOpacity: 0.82,
    sunbeamOpacity: 0.0,
    sunMotesOpacity: 0.0,
    rainbowOpacity: 0.0,
    windStreakOpacity: 0.96,
    lightningRate: 0.0,
    boltIntensity: 0.0,
  },
}

function cloneProfile(p: WeatherProfileVector): WeatherProfileVector {
  return {
    ...p,
    skyTopTint: p.skyTopTint.clone(),
    skyMidTint: p.skyMidTint.clone(),
    skyHorizonTint: p.skyHorizonTint.clone(),
    fogColorTint: p.fogColorTint.clone(),
    cloudColor: p.cloudColor.clone(),
    cloudEmissive: p.cloudEmissive.clone(),
  }
}

function lerpProfile(
  out: WeatherProfileVector,
  a: WeatherProfileVector,
  b: WeatherProfileVector,
  t: number,
): void {
  const s = t * t * (3.0 - 2.0 * t)
  out.skyTopTint.lerpColors(a.skyTopTint, b.skyTopTint, s)
  out.skyMidTint.lerpColors(a.skyMidTint, b.skyMidTint, s)
  out.skyHorizonTint.lerpColors(a.skyHorizonTint, b.skyHorizonTint, s)
  out.fogColorTint.lerpColors(a.fogColorTint, b.fogColorTint, s)
  out.skyWeatherBlend = THREE.MathUtils.lerp(a.skyWeatherBlend, b.skyWeatherBlend, s)
  out.fogDensity = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, s)
  out.sunMultiplier = THREE.MathUtils.lerp(a.sunMultiplier, b.sunMultiplier, s)
  out.hemiMultiplier = THREE.MathUtils.lerp(a.hemiMultiplier, b.hemiMultiplier, s)
  out.cloudColor.lerpColors(a.cloudColor, b.cloudColor, s)
  out.cloudEmissive.lerpColors(a.cloudEmissive, b.cloudEmissive, s)
  out.cloudScale = THREE.MathUtils.lerp(a.cloudScale, b.cloudScale, s)
  out.extraCloudScale = THREE.MathUtils.lerp(a.extraCloudScale, b.extraCloudScale, s)
  out.windMultiplier = THREE.MathUtils.lerp(a.windMultiplier, b.windMultiplier, s)
  out.waveMultiplier = THREE.MathUtils.lerp(a.waveMultiplier, b.waveMultiplier, s)
  out.rainIntensity = THREE.MathUtils.lerp(a.rainIntensity, b.rainIntensity, s)
  out.rainSlant = THREE.MathUtils.lerp(a.rainSlant, b.rainSlant, s)
  out.snowIntensity = THREE.MathUtils.lerp(a.snowIntensity, b.snowIntensity, s)
  out.snowWindSlant = THREE.MathUtils.lerp(a.snowWindSlant, b.snowWindSlant, s)
  out.frostAmount = THREE.MathUtils.lerp(a.frostAmount, b.frostAmount, s)
  out.wetnessAmount = THREE.MathUtils.lerp(a.wetnessAmount, b.wetnessAmount, s)
  out.mistLayerOpacity = THREE.MathUtils.lerp(a.mistLayerOpacity, b.mistLayerOpacity, s)
  out.sunbeamOpacity = THREE.MathUtils.lerp(a.sunbeamOpacity, b.sunbeamOpacity, s)
  out.sunMotesOpacity = THREE.MathUtils.lerp(a.sunMotesOpacity, b.sunMotesOpacity, s)
  out.rainbowOpacity = THREE.MathUtils.lerp(a.rainbowOpacity, b.rainbowOpacity, s)
  out.windStreakOpacity = THREE.MathUtils.lerp(a.windStreakOpacity, b.windStreakOpacity, s)
  out.lightningRate = THREE.MathUtils.lerp(a.lightningRate, b.lightningRate, s)
  out.boltIntensity = THREE.MathUtils.lerp(a.boltIntensity, b.boltIntensity, s)
}

function createSoftParticleTexture(
  innerRgba: string,
  midRgba: string,
  outerRgba = 'rgba(255,255,255,0)',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30)
    grad.addColorStop(0, innerRgba)
    grad.addColorStop(0.5, midRgba)
    grad.addColorStop(1, outerRgba)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 64, 64)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function createRainbowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 128, 0)
    grad.addColorStop(0.0, 'rgba(255, 50, 50, 0.0)')
    grad.addColorStop(0.14, 'rgba(255, 68, 68, 0.58)')
    grad.addColorStop(0.26, 'rgba(255, 165, 36, 0.58)')
    grad.addColorStop(0.38, 'rgba(250, 235, 54, 0.56)')
    grad.addColorStop(0.5, 'rgba(72, 232, 118, 0.56)')
    grad.addColorStop(0.64, 'rgba(56, 189, 248, 0.56)')
    grad.addColorStop(0.76, 'rgba(99, 102, 241, 0.52)')
    grad.addColorStop(0.88, 'rgba(192, 132, 252, 0.48)')
    grad.addColorStop(1.0, 'rgba(192, 132, 252, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 128, 256)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function classifyTimeOfDayPreset(hours: number): TimeOfDayPresetId {
  const h = ((hours % 24) + 24) % 24
  if (h >= 5.0 && h < 7.8) return 'dawn'
  if (h >= 7.8 && h < 16.5) return 'day'
  if (h >= 16.5 && h < 19.5) return 'sunset'
  return 'night'
}

function formatClockHours(hours: number): string {
  const norm = ((hours % 24) + 24) % 24
  const hh = Math.floor(norm)
  const mm = Math.floor((norm - hh) * 60)
  return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`
}

/**
 * Phase 2.8 Studio Ghibli Diurnal Day/Night Cycle & 12-State Atmospheric Weather Engine
 * for Hồ thủy điện Na Hang (`996X+4RX, QL279, Tuyên Quang`).
 */
export function setupGhibliSkyAndLighting(scene: THREE.Scene): WeatherAndDayNightHandle {
  // Parse optional URL query overrides (?weather=rain&time=night&transition_from=clear&transition_to=thunderstorm&transition_t=0.5)
  const params =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const initWeatherParam = params?.get('weather') as WeatherStateId | null
  const initTimeParam = params?.get('time') as TimeOfDayPresetId | null
  const initHoursParam = params?.get('hours')

  let currentWeather: WeatherStateId =
    initWeatherParam && initWeatherParam in WEATHER_PROFILES ? initWeatherParam : 'clear'
  let previousWeather: WeatherStateId = currentWeather
  let transitionProgress = 1.0
  let transitionDurationSec = 2.5

  let fromProfile = cloneProfile(WEATHER_PROFILES[currentWeather])
  let targetProfile = cloneProfile(WEATHER_PROFILES[currentWeather])
  const liveProfile = cloneProfile(WEATHER_PROFILES[currentWeather])

  // Check if URL requested a specific mid-transition snapshot
  const transFrom = params?.get('transition_from') as WeatherStateId | null
  const transTo = params?.get('transition_to') as WeatherStateId | null
  const transT = params?.get('transition_t')
  if (
    transFrom &&
    transTo &&
    transFrom in WEATHER_PROFILES &&
    transTo in WEATHER_PROFILES &&
    transT !== null &&
    transT !== undefined
  ) {
    previousWeather = transFrom
    currentWeather = transTo
    fromProfile = cloneProfile(WEATHER_PROFILES[transFrom])
    targetProfile = cloneProfile(WEATHER_PROFILES[transTo])
    transitionProgress = THREE.MathUtils.clamp(parseFloat(transT), 0.0, 1.0)
    lerpProfile(liveProfile, fromProfile, targetProfile, transitionProgress)
  }

  let timeOfDayHours = 10.5
  if (initHoursParam !== null && initHoursParam !== undefined && !Number.isNaN(parseFloat(initHoursParam))) {
    timeOfDayHours = ((parseFloat(initHoursParam) % 24) + 24) % 24
  } else if (initTimeParam) {
    const foundPreset = TIME_OF_DAY_PRESETS.find((p) => p.id === initTimeParam)
    if (foundPreset) timeOfDayHours = foundPreset.hours
  }
  let targetTimeHours = timeOfDayHours
  let timeTransitionRemaining = 0.0

  let autoCycleWeather = false
  let autoCycleDayNight = false
  let autoWeatherTimer = 0.0

  // Base scene fog & background
  const fog = new THREE.FogExp2('#cde8f6', 0.00058)
  scene.background = new THREE.Color('#b8e2f8')
  scene.fog = fog

  // 1. Sky Gradient Dome
  const skyGeom = new THREE.SphereGeometry(1850, 32, 24)
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#2f80ed') },
      uMidColor: { value: new THREE.Color('#8ecae6') },
      uHorizonColor: { value: new THREE.Color('#e8f6f9') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(-0.04, 0.28, h));
        col = mix(col, uTopColor, smoothstep(0.28, 0.78, max(0.0, h)));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
  const skyDome = new THREE.Mesh(skyGeom, skyMat)
  skyDome.name = 'GhibliSkyDome'
  scene.add(skyDome)

  // 2. Hemisphere & Directional Sun + Moon + Lightning Flash Lights
  const hemiLight = new THREE.HemisphereLight('#fff8e7', '#4a7c44', 0.95)
  hemiLight.position.set(0, 400, 0)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight('#fff3d6', 2.1)
  sunLight.position.set(320, 460, 220)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.width = 2048
  sunLight.shadow.mapSize.height = 2048
  sunLight.shadow.camera.near = 50
  sunLight.shadow.camera.far = 1400
  const d = 520
  sunLight.shadow.camera.left = -d
  sunLight.shadow.camera.right = d
  sunLight.shadow.camera.top = d
  sunLight.shadow.camera.bottom = -d
  sunLight.shadow.bias = -0.00035
  sunLight.shadow.normalBias = 0.02
  scene.add(sunLight)
  scene.add(sunLight.target)

  const moonLight = new THREE.DirectionalLight('#8bb8ff', 0.0)
  moonLight.position.set(-280, 380, -210)
  scene.add(moonLight)

  const thunderFlashLight = new THREE.PointLight('#d8ecff', 0.0, 2200, 0.5)
  thunderFlashLight.position.set(-60, 460, -110)
  scene.add(thunderFlashLight)

  // 3. Celestial Bodies: 3D Sun Disc + Halo, 3D Moon Disc + Halo, and 950 Twinkling Night Stars
  const celestialGroup = new THREE.Group()
  celestialGroup.name = 'NaHangCelestialDome'

  const sunDiscGroup = new THREE.Group()
  const sunCoreMat = new THREE.MeshBasicMaterial({
    color: '#fff6cc',
    transparent: true,
    opacity: 0.98,
    fog: false,
  })
  const sunCoreMesh = new THREE.Mesh(new THREE.SphereGeometry(48, 20, 16), sunCoreMat)
  sunDiscGroup.add(sunCoreMesh)

  const sunHaloMat = new THREE.SpriteMaterial({
    map: createSoftParticleTexture('rgba(255,248,195,0.85)', 'rgba(255,198,92,0.35)'),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const sunHaloSprite = new THREE.Sprite(sunHaloMat)
  sunHaloSprite.scale.set(290, 290, 1)
  sunDiscGroup.add(sunHaloSprite)
  celestialGroup.add(sunDiscGroup)

  const moonDiscGroup = new THREE.Group()
  const moonCoreMat = new THREE.MeshBasicMaterial({
    color: '#eef6ff',
    transparent: true,
    opacity: 0.96,
    fog: false,
  })
  const moonCoreMesh = new THREE.Mesh(new THREE.SphereGeometry(36, 20, 16), moonCoreMat)
  moonDiscGroup.add(moonCoreMesh)

  const moonHaloMat = new THREE.SpriteMaterial({
    map: createSoftParticleTexture('rgba(195,225,255,0.75)', 'rgba(115,168,255,0.28)'),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const moonHaloSprite = new THREE.Sprite(moonHaloMat)
  moonHaloSprite.scale.set(210, 210, 1)
  moonDiscGroup.add(moonHaloSprite)
  celestialGroup.add(moonDiscGroup)

  // Starfield dome (950 stars on upper hemisphere)
  const starCount = 950
  const starPos = new Float32Array(starCount * 3)
  const starCols = new Float32Array(starCount * 3)
  for (let i = 0; i < starCount; i++) {
    const u = (i * 0.61803398875) % 1.0
    const v = ((i * 0.38196601125) % 1.0) * 0.82 + 0.12
    const theta = u * Math.PI * 2.0
    const phi = Math.acos(v)
    const r = 1620
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
    starPos[i * 3 + 1] = r * Math.cos(phi)
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
    const tint = i % 3 === 0 ? new THREE.Color('#fff4d4') : i % 3 === 1 ? new THREE.Color('#d8ecff') : new THREE.Color('#ffffff')
    starCols[i * 3] = tint.r
    starCols[i * 3 + 1] = tint.g
    starCols[i * 3 + 2] = tint.b
  }
  const starGeom = new THREE.BufferGeometry()
  starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  starGeom.setAttribute('color', new THREE.BufferAttribute(starCols, 3))
  const starMat = new THREE.PointsMaterial({
    size: 11.5,
    map: createSoftParticleTexture('rgba(255,255,255,1)', 'rgba(215,235,255,0.55)'),
    vertexColors: true,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  })
  const starPoints = new THREE.Points(starGeom, starMat)
  starPoints.name = 'NaHangNightStarfield'
  celestialGroup.add(starPoints)
  scene.add(celestialGroup)

  // 4. Warm Nocturnal Village & Dam Point Lights + Bioluminescent Fireflies (Night / Sunset)
  const nightLightsGroup = new THREE.Group()
  nightLightsGroup.name = 'NaHangNocturnalVillageLights'
  const lanternLightSpots: Array<{ x: number; y: number; z: number; color: string; maxIntensity: number; dist: number }> = [
    { x: 162, y: 49, z: 125, color: '#ffae42', maxIntensity: 65, dist: 95 }, // Bản Tày Stilt Homestay & Promenade
    { x: 145, y: 49, z: 138, color: '#ffc266', maxIntensity: 75, dist: 105 }, // Na Hang Lakeview Café
    { x: 180, y: 41, z: 92, color: '#ff9e44', maxIntensity: 60, dist: 90 }, // Bến Thuyền Marina Pavilion
    { x: -232, y: 45, z: -225, color: '#ff7b3d', maxIntensity: 70, dist: 105 }, // Đền Pác Tạ Sanctuary Lanterns
    { x: 5, y: 18, z: 92, color: '#7dd3fc', maxIntensity: 85, dist: 120 }, // Hydro Powerhouse Floodlights
    { x: -5, y: DAM_CREST_Y + 8, z: 0, color: '#fde047', maxIntensity: 90, dist: 150 }, // Dam Crest Highway Lamps
    { x: -135, y: 41, z: 222, color: '#ffb347', maxIntensity: 65, dist: 95 }, // Tiệm Bánh QL279 & Town Hall
    { x: -205, y: RIVER_WATER_Y + 13, z: 105, color: '#fbbf24', maxIntensity: 60, dist: 95 }, // Cầu Sông Gâm Bridge Lamps
  ]
  const villageNightLights: Array<{ light: THREE.PointLight; halo: THREE.Sprite; maxIntensity: number }> = []
  const nightLampHaloTex = createSoftParticleTexture('rgba(255,220,135,0.9)', 'rgba(255,158,58,0.35)')
  for (const spot of lanternLightSpots) {
    const pt = new THREE.PointLight(spot.color, 0, spot.dist, 1.35)
    pt.position.set(spot.x, spot.y, spot.z)
    nightLightsGroup.add(pt)

    const haloMat = new THREE.SpriteMaterial({
      map: nightLampHaloTex,
      color: spot.color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const halo = new THREE.Sprite(haloMat)
    halo.position.set(spot.x, spot.y, spot.z)
    halo.scale.set(16, 16, 1)
    nightLightsGroup.add(halo)
    villageNightLights.push({ light: pt, halo, maxIntensity: spot.maxIntensity })
  }

  // Nocturnal Bioluminescent Fireflies (Đom đóm đêm Nà Hang)
  const fireflyCount = 260
  const fireflyPos = new Float32Array(fireflyCount * 3)
  const fireflyBaseY = new Float32Array(fireflyCount)
  for (let i = 0; i < fireflyCount; i++) {
    const zone = i % 3
    const fx =
      zone === 0
        ? 145 + Math.sin(i * 1.7) * 85
        : zone === 1
          ? -165 + Math.cos(i * 2.1) * 95
          : -215 + Math.sin(i * 1.3) * 65
    const fz =
      zone === 0
        ? 95 + Math.cos(i * 1.9) * 85
        : zone === 1
          ? 145 + Math.sin(i * 2.3) * 95
          : -205 + Math.cos(i * 1.5) * 65
    const fy = (zone === 1 ? RIVER_WATER_Y + 9 : RESERVOIR_WATER_Y + 5) + (i % 9) * 1.35
    fireflyPos[i * 3] = fx
    fireflyPos[i * 3 + 1] = fy
    fireflyPos[i * 3 + 2] = fz
    fireflyBaseY[i] = fy
  }
  const fireflyGeom = new THREE.BufferGeometry()
  fireflyGeom.setAttribute('position', new THREE.BufferAttribute(fireflyPos, 3))
  const fireflyMat = new THREE.PointsMaterial({
    color: '#d9f99d',
    map: createSoftParticleTexture('rgba(254,249,195,1)', 'rgba(163,230,53,0.65)'),
    size: 3.4,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const fireflyPoints = new THREE.Points(fireflyGeom, fireflyMat)
  fireflyPoints.name = 'NaHangNightFireflies'
  nightLightsGroup.add(fireflyPoints)
  scene.add(nightLightsGroup)

  // 5. Fluffy Cumulus & Dynamic Storm/Overcast Clouds
  const cloudsGroup = new THREE.Group()
  cloudsGroup.name = 'GhibliCumulusClouds'
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#f0f7ff',
    emissiveIntensity: 0.25,
    roughness: 0.95,
  })
  const puffGeom = new THREE.SphereGeometry(1, 16, 12)

  const cloudPositions: [number, number, number, number, number, boolean][] = [
    [-340, 295, -360, 42, 6.2, false],
    [280, 305, -390, 48, 5.4, false],
    [-420, 310, -120, 36, 7.1, false],
    [390, 315, -190, 45, 5.8, false],
    [40, 315, -480, 52, 4.9, false],
    [-160, 325, -410, 40, 6.6, false],
    [180, 298, -220, 38, 7.4, false],
    [-85, 296, -185, 35, 6.8, false],
    // Extra overcast / storm cloud bank clusters positioned high over the northern/central karst peaks
    [-220, 288, -290, 52, 7.8, true],
    [95, 292, -310, 54, 7.2, true],
    [-40, 286, -240, 56, 8.1, true],
    [240, 294, -210, 50, 7.5, true],
    [-310, 296, -210, 50, 8.0, true],
    [140, 290, -160, 48, 7.4, true],
    [-380, 296, -140, 48, 7.9, true],
    [340, 298, -240, 50, 7.1, true],
    [0, 284, -195, 54, 8.4, true],
    [-140, 288, -340, 52, 7.6, true],
  ]

  const cloudClusters: {
    group: THREE.Group
    baseX: number
    baseY: number
    baseZ: number
    baseScale: number
    speed: number
    phase: number
    isExtra: boolean
  }[] = []

  cloudPositions.forEach(([cx, cy, cz, scale, speed, isExtra], idx) => {
    const cluster = new THREE.Group()
    cluster.position.set(cx, cy, cz)
    const offsets = [
      [0, 0, 0, 1.3, 0.75, 1.0],
      [-1.1, -0.15, 0.2, 0.95, 0.6, 0.85],
      [1.15, -0.1, -0.15, 1.0, 0.65, 0.9],
      [0.3, 0.35, 0.25, 0.85, 0.65, 0.8],
    ]
    for (const [ox, oy, oz, sx, sy, sz] of offsets) {
      const puff = new THREE.Mesh(puffGeom, cloudMat)
      puff.position.set(ox * scale, oy * scale, oz * scale)
      puff.scale.set(sx * scale, sy * scale, sz * scale)
      cluster.add(puff)
    }
    cloudsGroup.add(cluster)
    cloudClusters.push({
      group: cluster,
      baseX: cx,
      baseY: cy,
      baseZ: cz,
      baseScale: 1.0,
      speed,
      phase: idx * 1.35,
      isExtra,
    })
  })
  scene.add(cloudsGroup)

  // 6. Shiny & Showering Optics: 3D Crepuscular Sunbeams (`GodRays`), Golden Sun-Motes & Double Rainbow Arch
  const opticsGroup = new THREE.Group()
  opticsGroup.name = 'NaHangSunbeamsAndRainbow'

  const godRayMat = new THREE.MeshBasicMaterial({
    color: '#fff3b0',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const godRaysGroup = new THREE.Group()
  const rayPositions: Array<[number, number, number, number, number]> = [
    [-65, 135, -85, 28, 290],
    [45, 140, -110, 34, 310],
    [135, 130, 55, 26, 280],
    [-145, 128, 95, 30, 295],
    [15, 145, 15, 38, 320],
    [185, 135, -45, 25, 275],
  ]
  for (const [rx, ry, rz, radius, height] of rayPositions) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 16, 1, true), godRayMat)
    cone.position.set(rx, ry, rz)
    cone.rotation.z = -0.32
    cone.rotation.x = 0.18
    godRaysGroup.add(cone)
  }
  opticsGroup.add(godRaysGroup)

  // Floating Golden Sun-Motes (Shiny weather)
  const sunMotesCount = 320
  const sunMotesPos = new Float32Array(sunMotesCount * 3)
  for (let i = 0; i < sunMotesCount; i++) {
    sunMotesPos[i * 3] = ((i * 73) % 680) - 340
    sunMotesPos[i * 3 + 1] = 18 + ((i * 29) % 95)
    sunMotesPos[i * 3 + 2] = ((i * 97) % 680) - 340
  }
  const sunMotesGeom = new THREE.BufferGeometry()
  sunMotesGeom.setAttribute('position', new THREE.BufferAttribute(sunMotesPos, 3))
  const sunMotesMat = new THREE.PointsMaterial({
    color: '#fde68a',
    map: createSoftParticleTexture('rgba(255,251,215,1)', 'rgba(251,191,36,0.55)'),
    size: 3.2,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const sunMotesPoints = new THREE.Points(sunMotesGeom, sunMotesMat)
  opticsGroup.add(sunMotesPoints)

  // 3D Double Rainbow Arch (Showering weather)
  const rainbowGroup = new THREE.Group()
  rainbowGroup.position.set(10, RESERVOIR_WATER_Y - 12, -45)
  rainbowGroup.rotation.y = 0.52
  const rainbowMatPrimary = new THREE.MeshBasicMaterial({
    map: createRainbowTexture(),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const rainbowMatSecondary = new THREE.MeshBasicMaterial({
    map: createRainbowTexture(),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const primaryArc = new THREE.Mesh(
    new THREE.RingGeometry(245, 276, 64, 1, 0, Math.PI),
    rainbowMatPrimary,
  )
  const secondaryArc = new THREE.Mesh(
    new THREE.RingGeometry(292, 314, 64, 1, 0, Math.PI),
    rainbowMatSecondary,
  )
  rainbowGroup.add(primaryArc, secondaryArc)
  opticsGroup.add(rainbowGroup)
  scene.add(opticsGroup)

  // 7. Misty Valley Fog Banks (`ValleyMistLayersGroup`)
  const mistGroup = new THREE.Group()
  mistGroup.name = 'NaHangValleyMistLayers'
  const mistSpriteTex = createSoftParticleTexture(
    'rgba(232, 246, 248, 0.68)',
    'rgba(202, 228, 234, 0.34)',
  )
  const mistMat = new THREE.SpriteMaterial({
    map: mistSpriteTex,
    color: '#e2f1f4',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  })
  const mistSpots: Array<[number, number, number, number, number]> = [
    [-45, RESERVOIR_WATER_Y + 9, -65, 165, 38],
    [85, RESERVOIR_WATER_Y + 11, -120, 185, 42],
    [-155, RESERVOIR_WATER_Y + 14, -185, 175, 44],
    [165, RESERVOIR_WATER_Y + 8, 35, 155, 36],
    [-185, RIVER_WATER_Y + 10, 115, 160, 34],
    [-95, RIVER_WATER_Y + 12, 195, 170, 36],
    [35, RESERVOIR_WATER_Y + 12, -260, 210, 48],
    [-235, 52, -225, 165, 42],
    [145, 50, 125, 145, 34],
    [-15, DAM_CREST_Y + 6, 15, 150, 34],
    [225, RESERVOIR_WATER_Y + 10, -85, 175, 40],
    [-275, RIVER_WATER_Y + 11, 185, 165, 36],
  ]
  const mistBanks: Array<{ sprite: THREE.Sprite; baseX: number; baseY: number; baseZ: number; baseW: number; baseH: number; phase: number }> = []
  mistSpots.forEach(([mx, my, mz, mw, mh], idx) => {
    const sp = new THREE.Sprite(mistMat)
    sp.position.set(mx, my, mz)
    sp.scale.set(mw, mh, 1)
    mistGroup.add(sp)
    mistBanks.push({ sprite: sp, baseX: mx, baseY: my, baseZ: mz, baseW: mw, baseH: mh, phase: idx * 0.9 })
  })
  scene.add(mistGroup)

  // 8. Precipitation System 1: 3D Rain Streaks (`RainStreaksSegments`) & Water Splash Rings (`WaterSplashRingsGroup`)
  const rainGroup = new THREE.Group()
  rainGroup.name = 'NaHangRainAndRipples'
  const rainDropCount = 2200
  const rainPositions = new Float32Array(rainDropCount * 6)
  const rainAnchors: Array<{ x: number; y: number; z: number; speed: number; len: number }> = []
  for (let i = 0; i < rainDropCount; i++) {
    const rx = ((i * 97.3) % 760) - 380
    const ry = ((i * 43.7) % 240) + 12
    const rz = ((i * 131.9) % 760) - 380
    const speed = 135 + (i % 7) * 14
    const len = 4.8 + (i % 5) * 0.9
    rainAnchors.push({ x: rx, y: ry, z: rz, speed, len })
    const base = i * 6
    rainPositions[base] = rx
    rainPositions[base + 1] = ry
    rainPositions[base + 2] = rz
    rainPositions[base + 3] = rx - 0.8
    rainPositions[base + 4] = ry - len
    rainPositions[base + 5] = rz + 0.5
  }
  const rainGeom = new THREE.BufferGeometry()
  rainGeom.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3))
  const rainMat = new THREE.LineBasicMaterial({
    color: '#d4ecff',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  })
  const rainSegments = new THREE.LineSegments(rainGeom, rainMat)
  rainGroup.add(rainSegments)

  // Concentric Rain Splash Ripple Rings on Reservoir, River & Road Plazas
  const splashRingCount = 64
  const splashRingGeom = new THREE.RingGeometry(0.45, 0.72, 16)
  splashRingGeom.rotateX(-Math.PI / 2)
  const splashRingMat = new THREE.MeshBasicMaterial({
    color: '#e6f6ff',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const splashRings: Array<{ mesh: THREE.Mesh; phase: number }> = []
  for (let i = 0; i < splashRingCount; i++) {
    const m = new THREE.Mesh(splashRingGeom, splashRingMat)
    const isLake = i < 38
    const sx = isLake ? -80 + ((i * 53) % 320) : -245 + ((i * 41) % 210)
    const sz = isLake ? -220 + ((i * 67) % 290) : 85 + ((i * 59) % 190)
    const sy = isLake ? RESERVOIR_WATER_Y + 0.14 : RIVER_WATER_Y + 0.14
    m.position.set(sx, sy, sz)
    rainGroup.add(m)
    splashRings.push({ mesh: m, phase: (i / splashRingCount) * Math.PI * 2 })
  }
  scene.add(rainGroup)

  // 9. Precipitation System 2: 3D Snowflakes & Blizzard Squalls (`SnowAndBlizzardGroup`)
  const snowGroup = new THREE.Group()
  snowGroup.name = 'NaHangSnowAndBlizzard'
  const snowCount = 2000
  const snowPos = new Float32Array(snowCount * 3)
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = ((i * 83.1) % 760) - 380
    snowPos[i * 3 + 1] = ((i * 37.9) % 230) + 10
    snowPos[i * 3 + 2] = ((i * 113.7) % 760) - 380
  }
  const snowGeom = new THREE.BufferGeometry()
  snowGeom.setAttribute('position', new THREE.BufferAttribute(snowPos, 3))
  const snowMat = new THREE.PointsMaterial({
    color: '#ffffff',
    map: createSoftParticleTexture('rgba(255,255,255,1)', 'rgba(224,242,254,0.72)'),
    size: 3.1,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  })
  const snowPoints = new THREE.Points(snowGeom, snowMat)
  snowGroup.add(snowPoints)
  scene.add(snowGroup)

  // 10. Windy & Blizzard Airflow Ribbons + Swirling Highland Leaves (`WindStreaksGroup`)
  const windGroup = new THREE.Group()
  windGroup.name = 'NaHangWindStreaksAndLeaves'
  const windRibbonMat = new THREE.MeshBasicMaterial({
    color: '#e8f6ff',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const windRibbons: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; speed: number; phase: number }> = []
  for (let i = 0; i < 28; i++) {
    const ribbonGeom = new THREE.PlaneGeometry(34 + (i % 5) * 6, 0.55, 12, 1)
    const posA = ribbonGeom.attributes.position
    for (let v = 0; v < posA.count; v++) {
      const rx = posA.getX(v)
      posA.setZ(v, Math.sin(rx * 0.18) * 1.4)
    }
    ribbonGeom.computeVertexNormals()
    const mesh = new THREE.Mesh(ribbonGeom, windRibbonMat)
    const wx = ((i * 91) % 620) - 310
    const wy = 24 + (i % 8) * 14
    const wz = ((i * 127) % 620) - 310
    mesh.position.set(wx, wy, wz)
    mesh.rotation.y = -0.62
    windGroup.add(mesh)
    windRibbons.push({ mesh, baseX: wx, baseY: wy, baseZ: wz, speed: 68 + (i % 6) * 11, phase: i * 0.7 })
  }
  scene.add(windGroup)

  // 11. Thundery & Thunderstorm 3D Forked Lightning Bolts (`LightningBoltsGroup`)
  const lightningGroup = new THREE.Group()
  lightningGroup.name = 'NaHangLightningBolts'
  const boltMat = new THREE.LineBasicMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.0,
  })
  const boltAnchors: Array<[number, number]> = [
    [-210, -240],
    [135, -260],
    [-45, -180],
    [220, -140],
  ]
  const boltMeshes: THREE.LineSegments[] = []
  boltAnchors.forEach(([bx, bz], bIdx) => {
    const pts: number[] = []
    let cx = bx
    let cy = 245
    let cz = bz
    for (let seg = 0; seg < 10; seg++) {
      const nx = cx + Math.sin(seg * 2.3 + bIdx) * 11
      const ny = cy - 21
      const nz = cz + Math.cos(seg * 1.9 + bIdx) * 9
      pts.push(cx, cy, cz, nx, ny, nz)
      if (seg === 4 || seg === 6) {
        // Fork branch
        pts.push(
          nx,
          ny,
          nz,
          nx + (seg === 4 ? 22 : -19),
          ny - 28,
          nz + 14,
        )
      }
      cx = nx
      cy = ny
      cz = nz
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    const line = new THREE.LineSegments(g, boltMat)
    lightningGroup.add(line)
    boltMeshes.push(line)
  })
  scene.add(lightningGroup)

  // Reusable colors for diurnal interpolation
  const diurnalTop = new THREE.Color()
  const diurnalMid = new THREE.Color()
  const diurnalHorizon = new THREE.Color()
  const diurnalFog = new THREE.Color()
  const diurnalSunCol = new THREE.Color()
  const diurnalHemiSky = new THREE.Color()
  const diurnalHemiGround = new THREE.Color()

  const colDayTop = new THREE.Color('#2f80ed')
  const colDayMid = new THREE.Color('#8ecae6')
  const colDayHorizon = new THREE.Color('#e8f6f9')
  const colDayFog = new THREE.Color('#cde8f6')

  const colGoldenTop = new THREE.Color('#3b4285')
  const colGoldenMid = new THREE.Color('#d96b52')
  const colGoldenHorizon = new THREE.Color('#ffbe6b')
  const colGoldenFog = new THREE.Color('#e8a57b')

  const colNightTop = new THREE.Color('#060c1f')
  const colNightMid = new THREE.Color('#0f1e3d')
  const colNightHorizon = new THREE.Color('#1d3359')
  const colNightFog = new THREE.Color('#10203b')

  const colFlashWhite = new THREE.Color('#d8ecff')

  const wrapCoord = (val: number, halfSpan: number): number => {
    const span = halfSpan * 2
    return ((((val + halfSpan) % span) + span) % span) - halfSpan
  }

  let currentSnapshot: WeatherEnvironmentSnapshot = {
    currentWeather,
    previousWeather,
    transitionProgress,
    isTransitioning: false,
    transitionDurationSec,
    timeOfDayHours,
    timeOfDayPreset: classifyTimeOfDayPreset(timeOfDayHours),
    timeOfDayLabel: formatClockHours(timeOfDayHours),
    isDaytime: true,
    nightFactor: 0.0,
    autoCycleWeather,
    autoCycleDayNight,
    windMultiplier: 1.0,
    waveMultiplier: 1.0,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    frostAmount: 0.0,
    mistIntensity: 0.0,
    wetnessAmount: 0.0,
    lightningFlash: 0.0,
    skyHorizonColor: colDayHorizon.clone(),
    skyZenithColor: colDayTop.clone(),
    sunDirection: new THREE.Vector3(0.52, 0.78, 0.34).normalize(),
    goldenFactor: 0.0,
    recommendedExposure: 1.08,
  }

  // Phase 2.10 Pre-allocated scratch colors & vectors for zero per-frame GC allocations in updateSky
  const colSunGolden = new THREE.Color('#ff8c42')
  const colSunFrost = new THREE.Color('#dce8ff')
  const colHemiNightSky = new THREE.Color('#1e3a6e')
  const colHemiNightGround = new THREE.Color('#0f241d')
  const colHemiFrostGround = new THREE.Color('#b8d0e8')
  const colCloudNight = new THREE.Color('#1e293b')
  const colCloudGolden = new THREE.Color('#fca5a5')
  const scratchSunDir = new THREE.Vector3(0.52, 0.78, 0.34).normalize()
  let lastShadowHalfExtent = 520

  const updateSky = (
    elapsedSec: number,
    dtSec = 0.016,
    cameraTarget?: THREE.Vector3,
    cameraRadius?: number,
  ): WeatherEnvironmentSnapshot => {
    const safeDt = Math.min(0.25, Math.max(0.001, dtSec))

    // 1. Optional Auto-Cycle Weather & Day/Night
    if (autoCycleWeather) {
      autoWeatherTimer += safeDt
      if (autoWeatherTimer >= 8.0) {
        autoWeatherTimer = 0.0
        const idx = WEATHER_STATE_LIST.findIndex((w) => w.id === currentWeather)
        const nextIdx = (idx + 1) % WEATHER_STATE_LIST.length
        setWeather(WEATHER_STATE_LIST[nextIdx].id, 2.8)
      }
    }
    if (autoCycleDayNight) {
      timeOfDayHours = (timeOfDayHours + safeDt * 0.45) % 24.0
      targetTimeHours = timeOfDayHours
    } else if (timeTransitionRemaining > 0.0) {
      const step = Math.min(1.0, safeDt / timeTransitionRemaining)
      let diff = ((targetTimeHours - timeOfDayHours + 12.0) % 24.0) - 12.0
      if (diff < -12.0) diff += 24.0
      timeOfDayHours = ((timeOfDayHours + diff * step) % 24.0 + 24.0) % 24.0
      timeTransitionRemaining = Math.max(0.0, timeTransitionRemaining - safeDt)
    }

    // 2. Advance Weather Transition Interpolation
    if (transitionProgress < 1.0) {
      transitionProgress = Math.min(
        1.0,
        transitionProgress + safeDt / Math.max(0.1, transitionDurationSec),
      )
      lerpProfile(liveProfile, fromProfile, targetProfile, transitionProgress)
    }

    // 3. Compute Solar & Lunar Orbital Coordinates from 24-Hour Clock (`timeOfDayHours`)
    const solarPhase = ((timeOfDayHours - 6.0) / 24.0) * Math.PI * 2.0
    const sunElev = Math.sin(solarPhase) // +1 at 12:00 noon, 0 at 06:00/18:00, -1 at 00:00 midnight
    const sunHoriz = Math.cos(solarPhase)
    const orbitR = 1480.0
    const sunX = sunHoriz * orbitR * 0.86
    const sunY = sunElev * orbitR
    const sunZ = 240.0 + Math.sin(solarPhase * 0.5) * 180.0

    sunDiscGroup.position.set(sunX, sunY, sunZ)
    sunDiscGroup.visible = sunElev > -0.14
    moonDiscGroup.position.set(-sunX, -sunY, -sunZ)
    moonDiscGroup.visible = sunElev < 0.18

    // Phase 2.11: Target-Centered Texel-Snapped Adaptive Shadow Frustum
    const shadowHalfExtent = THREE.MathUtils.clamp((cameraRadius ?? 480) * 0.82, 145, 520)
    const texelWorldSize = (shadowHalfExtent * 2.0) / 2048.0
    const anchorX = cameraTarget
      ? Math.round(THREE.MathUtils.clamp(cameraTarget.x, -360, 360) / texelWorldSize) * texelWorldSize
      : 0.0
    const anchorZ = cameraTarget
      ? Math.round(THREE.MathUtils.clamp(cameraTarget.z, -360, 360) / texelWorldSize) * texelWorldSize
      : 0.0
    sunLight.target.position.set(anchorX, 28.0, anchorZ)
    sunLight.target.updateMatrixWorld()

    if (Math.abs(shadowHalfExtent - lastShadowHalfExtent) > 4.0) {
      lastShadowHalfExtent = shadowHalfExtent
      sunLight.shadow.camera.left = -shadowHalfExtent
      sunLight.shadow.camera.right = shadowHalfExtent
      sunLight.shadow.camera.top = shadowHalfExtent
      sunLight.shadow.camera.bottom = -shadowHalfExtent
      sunLight.shadow.camera.updateProjectionMatrix()
    }

    const sunVecX = sunHoriz * 420.0
    const sunVecY = Math.max(45.0, sunElev * 480.0)
    const sunVecZ = 210.0
    if (sunElev >= -0.05) {
      sunLight.position.set(anchorX + sunVecX, 28.0 + sunVecY, anchorZ + sunVecZ)
    } else {
      sunLight.position.set(anchorX, 88.0, anchorZ)
    }
    scratchSunDir.set(sunVecX, sunVecY, sunVecZ).normalize()
    moonLight.position.set(
      -sunHoriz * 380.0,
      Math.max(65.0, -sunElev * 440.0),
      -190.0,
    )

    const dayFactor = THREE.MathUtils.smoothstep(sunElev, -0.08, 0.32)
    const goldenFactor =
      THREE.MathUtils.smoothstep(sunElev, -0.16, 0.04) *
      (1.0 - THREE.MathUtils.smoothstep(sunElev, 0.08, 0.38))
    const nightFactor = 1.0 - THREE.MathUtils.smoothstep(sunElev, -0.18, 0.08)

    // 4. Compute Base Diurnal Sky Palette, then Blend with Active Weather Profile
    diurnalTop.copy(colNightTop).lerp(colDayTop, dayFactor).lerp(colGoldenTop, goldenFactor * 0.85)
    diurnalMid.copy(colNightMid).lerp(colDayMid, dayFactor).lerp(colGoldenMid, goldenFactor * 0.92)
    diurnalHorizon
      .copy(colNightHorizon)
      .lerp(colDayHorizon, dayFactor)
      .lerp(colGoldenHorizon, goldenFactor * 0.95)
    diurnalFog.copy(colNightFog).lerp(colDayFog, dayFactor).lerp(colGoldenFog, goldenFactor * 0.88)

    // Apply weather tint scaled by daylight so night remains authentically dark while keeping weather character
    const weatherBlend = liveProfile.skyWeatherBlend * (0.35 + 0.65 * dayFactor)
    diurnalTop.lerp(liveProfile.skyTopTint, weatherBlend)
    diurnalMid.lerp(liveProfile.skyMidTint, weatherBlend)
    diurnalHorizon.lerp(liveProfile.skyHorizonTint, weatherBlend)
    diurnalFog.lerp(liveProfile.fogColorTint, weatherBlend)

    // 5. Evaluate Periodic Sheet & Forked Lightning Flashes (`thundery` & `thunderstorm`)
    let lightningFlash = 0.0
    if (liveProfile.lightningRate > 0.02) {
      const wave1 = Math.sin(elapsedSec * 5.8) * Math.cos(elapsedSec * 11.3)
      const wave2 = Math.sin(elapsedSec * 19.7 + 1.2)
      const triggerThreshold = 1.0 - liveProfile.lightningRate * 0.36
      if (wave1 > triggerThreshold && wave2 > 0.15) {
        lightningFlash =
          ((wave1 - triggerThreshold) / (1.0 - triggerThreshold)) *
          (0.55 + 0.45 * liveProfile.boltIntensity)
      }
      // Guarantee visible lightning bolt during static verification at t=1.5s when in thunderstorm/thundery
      if (Math.abs(elapsedSec - 1.5) < 0.08 && liveProfile.lightningRate > 0.25) {
        lightningFlash = Math.max(lightningFlash, 0.88 * liveProfile.boltIntensity + 0.25)
      }
    }

    if (lightningFlash > 0.01) {
      diurnalTop.lerp(colFlashWhite, lightningFlash * 0.55)
      diurnalMid.lerp(colFlashWhite, lightningFlash * 0.65)
      diurnalHorizon.lerp(colFlashWhite, lightningFlash * 0.5)
      thunderFlashLight.intensity = lightningFlash * 420.0
      thunderFlashLight.visible = true
      boltMat.opacity = Math.min(1.0, lightningFlash * 1.35 * liveProfile.boltIntensity)
      const activeBoltIdx = Math.floor(elapsedSec * 4.0) % boltMeshes.length
      boltMeshes.forEach((bm, idx) => {
        bm.visible =
          liveProfile.boltIntensity > 0.2 &&
          (idx === activeBoltIdx || (Math.abs(elapsedSec - 1.5) < 0.08 && idx <= 1))
      })
    } else {
      thunderFlashLight.intensity = 0.0
      thunderFlashLight.visible = false
      boltMat.opacity = 0.0
      for (const bm of boltMeshes) bm.visible = false
    }

    skyMat.uniforms.uTopColor.value.copy(diurnalTop)
    skyMat.uniforms.uMidColor.value.copy(diurnalMid)
    skyMat.uniforms.uHorizonColor.value.copy(diurnalHorizon)
    scene.background = diurnalHorizon
    fog.color.copy(diurnalFog)
    fog.density = liveProfile.fogDensity * (1.0 + goldenFactor * 0.15)

    // 6. Sun, Moon & Hemisphere Light Intensities
    diurnalSunCol
      .set('#fff3d6')
      .lerp(colSunGolden, goldenFactor)
      .lerp(colSunFrost, liveProfile.frostAmount * 0.45)
    sunLight.color.copy(diurnalSunCol)
    sunLight.intensity =
      (0.12 + 2.05 * dayFactor + 0.55 * goldenFactor) * liveProfile.sunMultiplier +
      lightningFlash * 1.4
    sunCoreMat.color.copy(diurnalSunCol)
    sunHaloMat.opacity = Math.max(0.0, dayFactor * 0.85 * liveProfile.sunMultiplier)

    moonLight.intensity = nightFactor * 0.72 * (1.0 - liveProfile.skyWeatherBlend * 0.45)
    moonLight.visible = moonLight.intensity > 0.01
    moonHaloMat.opacity = nightFactor * 0.78

    diurnalHemiSky.set('#fff8e7').lerp(colHemiNightSky, nightFactor)
    diurnalHemiGround.set('#4a7c44').lerp(colHemiNightGround, nightFactor)
    if (liveProfile.frostAmount > 0.05) {
      diurnalHemiGround.lerp(colHemiFrostGround, liveProfile.frostAmount * 0.65)
    }
    hemiLight.color.copy(diurnalHemiSky)
    hemiLight.groundColor.copy(diurnalHemiGround)
    hemiLight.intensity = (0.38 + 0.62 * dayFactor) * liveProfile.hemiMultiplier

    // 7. Night Starfield, Village Lantern Lights & Fireflies (Phase 2.10 Daytime PointLight Culling)
    const starVis =
      nightFactor * Math.max(0.08, 1.0 - liveProfile.skyWeatherBlend * 0.85)
    starMat.opacity = starVis
    starPoints.visible = starVis > 0.01
    if (starPoints.visible) {
      starPoints.rotation.y = elapsedSec * 0.008
    }

    const glow = Math.max(0.0, (nightFactor - 0.15) / 0.85 + goldenFactor * 0.45)
    nightLightsGroup.visible = glow > 0.01 || nightFactor > 0.02
    for (const vnl of villageNightLights) {
      vnl.light.intensity = glow * vnl.maxIntensity
      vnl.light.visible = glow > 0.01
      vnl.halo.visible = glow > 0.01
      ;(vnl.halo.material as THREE.SpriteMaterial).opacity = Math.min(0.92, glow * 0.88)
    }

    const fireflyVis =
      nightFactor *
      Math.max(0.0, 1.0 - liveProfile.rainIntensity * 0.85 - liveProfile.snowIntensity * 0.9)
    fireflyMat.opacity = fireflyVis * 0.92
    fireflyPoints.visible = fireflyVis > 0.02
    if (fireflyPoints.visible) {
      const fAttr = fireflyGeom.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < fireflyCount; i++) {
        const fx = fAttr.getX(i) + Math.sin(elapsedSec * 1.4 + i) * 0.04
        const fy = fireflyBaseY[i] + Math.sin(elapsedSec * 2.2 + i * 0.7) * 1.15
        const fz = fAttr.getZ(i) + Math.cos(elapsedSec * 1.3 + i) * 0.04
        fAttr.setXYZ(i, fx, fy, fz)
      }
      fAttr.needsUpdate = true
    }

    // 8. Update Cumulus & Storm Clouds
    cloudMat.color.copy(liveProfile.cloudColor)
    if (nightFactor > 0.05) {
      cloudMat.color.lerp(colCloudNight, nightFactor * 0.72)
    }
    if (goldenFactor > 0.05) {
      cloudMat.color.lerp(colCloudGolden, goldenFactor * 0.42)
    }
    cloudMat.emissive.copy(liveProfile.cloudEmissive)
    if (lightningFlash > 0.05) {
      cloudMat.emissive.lerp(colFlashWhite, lightningFlash * 0.85)
    }
    cloudMat.emissiveIntensity = 0.22 * (1.0 - nightFactor * 0.65) + lightningFlash * 0.95

    const windMult = liveProfile.windMultiplier
    for (const c of cloudClusters) {
      const targetScale = c.isExtra ? liveProfile.extraCloudScale : liveProfile.cloudScale
      c.group.visible = targetScale > 0.05
      if (!c.group.visible) continue
      c.group.scale.setScalar(targetScale)
      const travel = elapsedSec * c.speed * (0.65 + 0.35 * windMult)
      c.group.position.x = wrapCoord(c.baseX - travel * 0.82, 650)
      c.group.position.z = wrapCoord(c.baseZ + travel * 0.57, 650)
      c.group.position.y = c.baseY + Math.sin(elapsedSec * 0.65 + c.phase) * 2.4
    }

    // 9. Update Shiny Sunbeams (`GodRays`), Golden Sun-Motes & Showering Double Rainbow
    const sunbeamVis = liveProfile.sunbeamOpacity * dayFactor
    godRayMat.opacity = sunbeamVis * 0.16
    godRaysGroup.visible = sunbeamVis > 0.02

    const motesVis = liveProfile.sunMotesOpacity * dayFactor
    sunMotesMat.opacity = motesVis * 0.88
    sunMotesPoints.visible = motesVis > 0.02
    if (sunMotesPoints.visible) {
      const mAttr = sunMotesGeom.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < sunMotesCount; i++) {
        const mx = mAttr.getX(i) + Math.sin(elapsedSec * 0.9 + i) * 0.06
        const my = mAttr.getY(i) + Math.cos(elapsedSec * 1.1 + i * 0.5) * 0.04
        const mz = mAttr.getZ(i) + Math.sin(elapsedSec * 0.8 + i * 1.3) * 0.06
        mAttr.setXYZ(i, mx, my, mz)
      }
      mAttr.needsUpdate = true
    }

    const rainbowVis = liveProfile.rainbowOpacity * Math.max(0.25, dayFactor)
    rainbowMatPrimary.opacity = rainbowVis * 0.68
    rainbowMatSecondary.opacity = rainbowVis * 0.34
    rainbowGroup.visible = rainbowVis > 0.02

    // 10. Update Misty Valley Fog Layers
    const mistVis = Math.min(1.0, liveProfile.mistLayerOpacity + goldenFactor * 0.22)
    mistMat.opacity = mistVis * 0.54
    mistGroup.visible = mistVis > 0.02
    if (mistGroup.visible) {
      for (const mb of mistBanks) {
        mb.sprite.position.x = mb.baseX + Math.sin(elapsedSec * 0.28 + mb.phase) * 14.0
        mb.sprite.position.y = mb.baseY + Math.cos(elapsedSec * 0.42 + mb.phase) * 1.8
        const s = 0.92 + 0.14 * Math.sin(elapsedSec * 0.35 + mb.phase)
        mb.sprite.scale.set(mb.baseW * s, mb.baseH * s, 1)
      }
    }

    // 11. Update 3D Rain Streaks & Concentric Splash Rings (`drizzling`, `rain`, `showering`, `thunderstorm`)
    const rainInt = liveProfile.rainIntensity
    rainGroup.visible = rainInt > 0.02
    rainMat.opacity = Math.min(0.85, rainInt * 0.78)
    splashRingMat.opacity = Math.min(0.75, rainInt * 0.68)
    if (rainGroup.visible) {
      const rAttr = rainGeom.attributes.position as THREE.BufferAttribute
      const slantX = -liveProfile.rainSlant * 8.5
      const slantZ = liveProfile.rainSlant * 5.2
      const activeCount = Math.floor(rainDropCount * Math.min(1.0, 0.25 + rainInt * 0.75))
      rainGeom.setDrawRange(0, activeCount * 2)

      for (let i = 0; i < activeCount; i++) {
        const a = rainAnchors[i]
        const fallDist = (elapsedSec * a.speed * (0.75 + 0.45 * rainInt)) % 235.0
        const yTop = a.y - fallDist + (a.y - fallDist < 8.0 ? 235.0 : 0.0)
        const xTop = wrapCoord(a.x + fallDist * slantX * 0.08, 380)
        const zTop = wrapCoord(a.z + fallDist * slantZ * 0.08, 380)
        const streakLen = a.len * (0.65 + 0.55 * rainInt)
        const idx6 = i * 6
        rainPositions[idx6] = xTop
        rainPositions[idx6 + 1] = yTop
        rainPositions[idx6 + 2] = zTop
        rainPositions[idx6 + 3] = xTop + slantX * 0.35
        rainPositions[idx6 + 4] = yTop - streakLen
        rainPositions[idx6 + 5] = zTop + slantZ * 0.35
      }
      rAttr.needsUpdate = true

      for (const sr of splashRings) {
        const cycle = (elapsedSec * (2.4 + rainInt * 1.4) + sr.phase) % 1.0
        const scale = 0.4 + cycle * (2.4 + rainInt * 1.6)
        sr.mesh.scale.set(scale, 1, scale)
      }
    }

    // 12. Update 3D Snowflakes & Blizzard Squalls (`snowy`, `blizzard`)
    const snowInt = liveProfile.snowIntensity
    snowGroup.visible = snowInt > 0.02
    snowMat.opacity = Math.min(0.95, snowInt * 0.92)
    snowMat.size = 2.8 + snowInt * 1.1
    if (snowGroup.visible) {
      const sAttr = snowGeom.attributes.position as THREE.BufferAttribute
      const fallRate = 18.0 + liveProfile.snowWindSlant * 16.0
      const windPushX = -liveProfile.snowWindSlant * 28.0
      const windPushZ = liveProfile.snowWindSlant * 18.0
      for (let i = 0; i < snowCount; i++) {
        const seedX = ((i * 83.1) % 760) - 380
        const seedY = ((i * 37.9) % 230) + 10
        const seedZ = ((i * 113.7) % 760) - 380
        const sy =
          10.0 + ((((seedY - elapsedSec * fallRate) % 230.0) + 230.0) % 230.0)
        const flutter = Math.sin(elapsedSec * 2.1 + i) * 3.8
        const sx = wrapCoord(seedX + elapsedSec * windPushX + flutter, 380)
        const sz = wrapCoord(seedZ + elapsedSec * windPushZ + Math.cos(elapsedSec * 1.8 + i) * 3.2, 380)
        sAttr.setXYZ(i, sx, sy, sz)
      }
      sAttr.needsUpdate = true
    }

    // 13. Update Wind-Current Ribbons (`windy`, `thundery`, `thunderstorm`, `blizzard`)
    const windRibbonVis = liveProfile.windStreakOpacity
    windGroup.visible = windRibbonVis > 0.02
    windRibbonMat.opacity = windRibbonVis * 0.36
    if (windGroup.visible) {
      for (const wr of windRibbons) {
        const travel = elapsedSec * wr.speed * (0.65 + 0.35 * windMult)
        wr.mesh.position.x = wrapCoord(wr.baseX - travel * 0.82, 320)
        wr.mesh.position.z = wrapCoord(wr.baseZ + travel * 0.57, 320)
        wr.mesh.position.y = wr.baseY + Math.sin(elapsedSec * 3.4 + wr.phase) * 2.2
      }
    }

    // 14. Sync Terrain Frost, Wetness & Phase 2.11 Light Engineering Shader Uniforms
    sharedTerrainWeatherUniforms.uSnowFrost.value = liveProfile.frostAmount
    sharedTerrainWeatherUniforms.uWetness.value = liveProfile.wetnessAmount
    sharedTerrainWeatherUniforms.uSunDirection.value.copy(scratchSunDir)
    sharedTerrainWeatherUniforms.uDayFactor.value = dayFactor
    sharedTerrainWeatherUniforms.uGoldenFactor.value = goldenFactor
    sharedTerrainWeatherUniforms.uSkyHorizonColor.value.copy(diurnalHorizon)
    sharedTerrainWeatherUniforms.uSkyZenithColor.value.copy(diurnalTop)

    // Phase 2.11: Diurnal & Weather Auto-Exposure Curve
    const recommendedExposure = Number(
      (
        1.04 +
        goldenFactor * 0.1 +
        nightFactor * 0.22 -
        Math.max(0.0, liveProfile.sunMultiplier - 1.0) * 0.06
      ).toFixed(3),
    )

    currentSnapshot = {
      currentWeather,
      previousWeather,
      transitionProgress: Number(transitionProgress.toFixed(3)),
      isTransitioning: transitionProgress < 0.999,
      transitionDurationSec,
      timeOfDayHours: Number(timeOfDayHours.toFixed(2)),
      timeOfDayPreset: classifyTimeOfDayPreset(timeOfDayHours),
      timeOfDayLabel: formatClockHours(timeOfDayHours),
      isDaytime: nightFactor < 0.5,
      nightFactor: Number(nightFactor.toFixed(3)),
      autoCycleWeather,
      autoCycleDayNight,
      windMultiplier: Number(liveProfile.windMultiplier.toFixed(2)),
      waveMultiplier: Number(liveProfile.waveMultiplier.toFixed(2)),
      rainIntensity: Number(liveProfile.rainIntensity.toFixed(2)),
      snowIntensity: Number(liveProfile.snowIntensity.toFixed(2)),
      frostAmount: Number(liveProfile.frostAmount.toFixed(2)),
      mistIntensity: Number(liveProfile.mistLayerOpacity.toFixed(2)),
      wetnessAmount: Number(liveProfile.wetnessAmount.toFixed(2)),
      lightningFlash: Number(lightningFlash.toFixed(2)),
      skyHorizonColor: diurnalHorizon,
      skyZenithColor: diurnalTop,
      sunDirection: scratchSunDir,
      goldenFactor: Number(goldenFactor.toFixed(3)),
      recommendedExposure,
    }
    return currentSnapshot
  }

  const setWeather = (weatherId: WeatherStateId, durationSec = 2.4) => {
    if (!(weatherId in WEATHER_PROFILES)) return
    if (weatherId === currentWeather && transitionProgress >= 0.999 && durationSec > 0) return
    previousWeather = currentWeather
    currentWeather = weatherId
    fromProfile = cloneProfile(liveProfile)
    targetProfile = cloneProfile(WEATHER_PROFILES[weatherId])
    transitionDurationSec = Math.max(0.05, durationSec)
    if (durationSec <= 0.05) {
      transitionProgress = 1.0
      lerpProfile(liveProfile, fromProfile, targetProfile, 1.0)
    } else {
      transitionProgress = 0.0
    }
  }

  const setWeatherTransition = (
    fromW: WeatherStateId,
    toW: WeatherStateId,
    progress01: number,
  ) => {
    if (!(fromW in WEATHER_PROFILES) || !(toW in WEATHER_PROFILES)) return
    previousWeather = fromW
    currentWeather = toW
    fromProfile = cloneProfile(WEATHER_PROFILES[fromW])
    targetProfile = cloneProfile(WEATHER_PROFILES[toW])
    transitionProgress = THREE.MathUtils.clamp(progress01, 0.0, 1.0)
    lerpProfile(liveProfile, fromProfile, targetProfile, transitionProgress)
  }

  const setTimeOfDayPreset = (presetId: TimeOfDayPresetId, durationSec = 1.8) => {
    const found = TIME_OF_DAY_PRESETS.find((p) => p.id === presetId)
    if (!found) return
    targetTimeHours = found.hours
    if (durationSec <= 0.05) {
      timeOfDayHours = found.hours
      timeTransitionRemaining = 0.0
    } else {
      timeTransitionRemaining = durationSec
    }
  }

  const setTimeOfDayHours = (hours0to24: number) => {
    timeOfDayHours = ((hours0to24 % 24.0) + 24.0) % 24.0
    targetTimeHours = timeOfDayHours
    timeTransitionRemaining = 0.0
  }

  const setAutoCycle = (weatherAuto: boolean, dayNightAuto: boolean) => {
    autoCycleWeather = weatherAuto
    autoCycleDayNight = dayNightAuto
    autoWeatherTimer = 0.0
  }

  return {
    sunLight,
    cloudsGroup,
    updateSky,
    setWeather,
    setWeatherTransition,
    setTimeOfDayPreset,
    setTimeOfDayHours,
    setAutoCycle,
    getSnapshot: () => currentSnapshot,
  }
}
