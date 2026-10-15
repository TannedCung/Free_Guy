/**
 * Na Hang V2 — diurnal presets + 12 atmospheric weather profile vectors + smooth transition engine (pure TS).
 * Every transition A -> B interpolates all 22 fields with cubic smoothstep s(t) = t^2 (3 - 2t).
 */
export type WeatherId =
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
export type DiurnalId = 'dawn' | 'day' | 'sunset' | 'night'

export interface WeatherProfileVector {
  zenith: [number, number, number]
  horizon: [number, number, number]
  fogDensity: number
  cloudScale: number
  extraCloudScale: number
  cloudDarkness: number
  windMultiplier: number
  waveMultiplier: number
  sunMultiplier: number
  rainIntensity: number
  snowIntensity: number
  snowWindSlant: number
  lightningRate: number
  boltRate: number
  sunbeamOpacity: number
  sunMotes: number
  rainbow: number
  mistBanks: number
  windRibbons: number
  splashRings: number
  wetness: number
  snowFrost: number
}

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
const P = (zenith: string, horizon: string, o: Partial<WeatherProfileVector>): WeatherProfileVector => ({
  zenith: hex(zenith), horizon: hex(horizon), fogDensity: 0.00058, cloudScale: 1, extraCloudScale: 0, cloudDarkness: 0, windMultiplier: 1, waveMultiplier: 1,
  sunMultiplier: 1, rainIntensity: 0, snowIntensity: 0, snowWindSlant: 0.28, lightningRate: 0, boltRate: 0, sunbeamOpacity: 0, sunMotes: 0, rainbow: 0,
  mistBanks: 0, windRibbons: 0, splashRings: 0, wetness: 0, snowFrost: 0, ...o,
})

export const WEATHER_PROFILES: Record<WeatherId, WeatherProfileVector> = {
  clear: P('#2f80ed', '#e8f6f9', {}),
  shiny: P('#1d72e8', '#fff9db', { fogDensity: 0.00038, cloudScale: 0.78, windMultiplier: 0.85, sunMultiplier: 1.32, sunbeamOpacity: 0.55, sunMotes: 1 }),
  cloudy: P('#526f8e', '#cfdbe6', { fogDensity: 0.00095, cloudScale: 1.48, extraCloudScale: 1.35, cloudDarkness: 0.25, windMultiplier: 1.25, sunMultiplier: 0.54, wetness: 0.12 }),
  windy: P('#3a86e0', '#e3f1f7', { fogDensity: 0.00062, cloudScale: 1.1, windMultiplier: 2.85, waveMultiplier: 1.95, windRibbons: 1 }),
  misty: P('#769eb0', '#deefef', { fogDensity: 0.00185, cloudScale: 1.32, windMultiplier: 0.65, waveMultiplier: 0.75, sunMultiplier: 0.7, mistBanks: 1, wetness: 0.28 }),
  drizzling: P('#5a7a94', '#c8dce3', { fogDensity: 0.00128, cloudScale: 1.38, extraCloudScale: 0.8, cloudDarkness: 0.35, windMultiplier: 1.18, waveMultiplier: 1.2, sunMultiplier: 0.6, rainIntensity: 0.38, splashRings: 0.6, wetness: 0.62 }),
  rain: P('#38506b', '#9bb0c2', { fogDensity: 0.00142, cloudScale: 1.55, extraCloudScale: 1.2, cloudDarkness: 0.55, windMultiplier: 1.65, waveMultiplier: 1.52, sunMultiplier: 0.45, rainIntensity: 0.78, splashRings: 1, wetness: 0.88 }),
  showering: P('#3b6ea5', '#dbe8d5', { fogDensity: 0.00105, cloudScale: 1.42, extraCloudScale: 0.7, cloudDarkness: 0.3, windMultiplier: 1.85, waveMultiplier: 1.4, sunMultiplier: 0.86, rainIntensity: 0.92, sunbeamOpacity: 0.62, rainbow: 1, splashRings: 1, wetness: 0.92 }),
  thundery: P('#1e2640', '#6f7b99', { fogDensity: 0.00135, cloudScale: 1.68, extraCloudScale: 1.4, cloudDarkness: 0.75, windMultiplier: 2.25, waveMultiplier: 1.75, sunMultiplier: 0.35, rainIntensity: 0.2, lightningRate: 0.55, windRibbons: 0.6, wetness: 0.45 }),
  thunderstorm: P('#0f172a', '#4b5c78', { fogDensity: 0.00168, cloudScale: 1.82, extraCloudScale: 1.6, cloudDarkness: 0.9, windMultiplier: 3.25, waveMultiplier: 2.35, sunMultiplier: 0.25, rainIntensity: 1.0, lightningRate: 0.9, boltRate: 1, splashRings: 1, windRibbons: 0.8, wetness: 1.0 }),
  snowy: P('#6590b8', '#eaf4fc', { fogDensity: 0.00125, cloudScale: 1.42, extraCloudScale: 0.9, cloudDarkness: 0.2, windMultiplier: 1.15, waveMultiplier: 0.85, sunMultiplier: 0.62, snowIntensity: 0.68, snowWindSlant: 0.28, mistBanks: 0.4, snowFrost: 0.56 }),
  blizzard: P('#7a94ad', '#e4eef7', { fogDensity: 0.00235, cloudScale: 1.75, extraCloudScale: 1.5, cloudDarkness: 0.35, windMultiplier: 3.45, waveMultiplier: 2.1, sunMultiplier: 0.4, snowIntensity: 1.0, snowWindSlant: 2.35, windRibbons: 0.96, snowFrost: 0.88 }),
}

export const WEATHER_IDS = Object.keys(WEATHER_PROFILES) as WeatherId[]

export const DIURNAL_PRESETS: Record<DiurnalId, { hours: number; label: string; emoji: string }> = {
  dawn: { hours: 6.1, label: 'Bình minh', emoji: '🌅' },
  day: { hours: 10.25, label: 'Ban ngày', emoji: '☀️' },
  sunset: { hours: 17.6, label: 'Hoàng hôn', emoji: '🌇' },
  night: { hours: 22.0, label: 'Ban đêm', emoji: '🌙' },
}

export const WEATHER_META: Record<WeatherId, { label: string; emoji: string }> = {
  clear: { label: 'Quang đãng', emoji: '🌤️' }, shiny: { label: 'Nắng vàng', emoji: '☀️' }, cloudy: { label: 'Nhiều mây', emoji: '☁️' },
  windy: { label: 'Gió lộng', emoji: '🌬️' }, misty: { label: 'Sương mù', emoji: '🌫️' }, drizzling: { label: 'Mưa phùn', emoji: '🌦️' },
  rain: { label: 'Mưa', emoji: '🌧️' }, showering: { label: 'Mưa bóng mây', emoji: '🌈' }, thundery: { label: 'Sấm chớp', emoji: '🌩️' },
  thunderstorm: { label: 'Giông bão', emoji: '⛈️' }, snowy: { label: 'Tuyết', emoji: '🌨️' }, blizzard: { label: 'Bão tuyết', emoji: '❄️' },
}

export const smoothstep01 = (t: number): number => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

export function lerpProfile(a: WeatherProfileVector, b: WeatherProfileVector, t: number, out?: WeatherProfileVector): WeatherProfileVector {
  const s = smoothstep01(t)
  const o = out ?? ({ ...a, zenith: [0, 0, 0], horizon: [0, 0, 0] } as WeatherProfileVector)
  for (const k of Object.keys(a) as (keyof WeatherProfileVector)[]) {
    const va = a[k]
    const vb = b[k]
    if (Array.isArray(va)) {
      const arr = o[k] as [number, number, number]
      for (let i = 0; i < 3; i++) arr[i] = va[i] + ((vb as [number, number, number])[i] - va[i]) * s
    } else (o[k] as number) = (va as number) + ((vb as number) - (va as number)) * s
  }
  return o
}

/** Solar elevation (sin) & azimuth from the 24 h orbital clock. */
export function solarState(hours: number): { sinElev: number; x: number; y: number; z: number; dayFactor: number; nightFactor: number; golden: number } {
  const th = ((hours - 6) / 24) * Math.PI * 2
  const sinElev = Math.sin(th)
  const x = 0.86 * Math.cos(th)
  const y = sinElev
  const z = 0.42
  const dayFactor = Math.min(1, Math.max(0, (sinElev + 0.08) / 0.35))
  const nightFactor = Math.min(1, Math.max(0, (0.12 - sinElev) / 0.32))
  const golden = Math.max(0, 1 - Math.abs(sinElev - 0.12) / 0.3) * (sinElev > -0.1 ? 1 : 0)
  return { sinElev, x, y, z, dayFactor, nightFactor, golden }
}
