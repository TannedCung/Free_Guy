/**
 * Centralized runtime environment configuration for the Free Guy SPA.
 * Never place secrets or API keys in VITE_* environment variables.
 */

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, '')
}

const rawApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1'
export const API_BASE_URL = stripTrailingSlashes(rawApiBase)

const rawAssetBase = (import.meta.env.VITE_ASSET_BASE_URL as string | undefined) || '/assets'
export const ASSET_BASE_URL = stripTrailingSlashes(rawAssetBase)

const rawGhibliKitBase =
  (import.meta.env.VITE_GHIBLI_KIT_BASE_URL as string | undefined) ||
  (import.meta.env.VITE_ASSET_BASE_URL ? `${ASSET_BASE_URL}/ghibli-kit` : '/ghibli-kit')
export const GHIBLI_KIT_BASE_URL = stripTrailingSlashes(rawGhibliKitBase)

export const VRM_HERO_SAMPLE_URL =
  (import.meta.env.VITE_VRM_HERO_URL as string | undefined)?.trim() ||
  '/vrm/VRM1_Constraint_Twist_Sample.vrm'

export const UNITY_BUILD_BASE_URL = stripTrailingSlashes(
  (import.meta.env.VITE_UNITY_BUILD_BASE_URL as string | undefined) ||
    (import.meta.env.VITE_ASSET_BASE_URL ? `${ASSET_BASE_URL}/unity-build` : '/unity-build'),
)

export const UNITY_ADDRESSABLES_URL = stripTrailingSlashes(
  (import.meta.env.VITE_UNITY_ADDRESSABLES_URL as string | undefined) ||
    (import.meta.env.VITE_ASSET_BASE_URL
      ? `${ASSET_BASE_URL}/unity-addressables`
      : '/unity-addressables'),
)

export const V1_WS_BASE_URL = stripTrailingSlashes(
  (import.meta.env.VITE_WS_BASE_URL as string | undefined) || '',
)

export const V2_WS_BASE_URL = stripTrailingSlashes(
  (import.meta.env.VITE_V2_WS_BASE_URL as string | undefined) || '',
)

export function resolveAssetUrl(relativePath: string): string {
  const normalized = relativePath.replace(/^\/+/, '')
  if (normalized.startsWith('assets/')) {
    return `${ASSET_BASE_URL}/${normalized.slice('assets/'.length)}`
  }
  return `${ASSET_BASE_URL}/${normalized}`
}

export function buildV2SimulationWsUrl(simId: string, ticket?: string): string {
  const path = `/api/v2/simulations/${encodeURIComponent(simId)}/ws`
  const query = ticket ? `?ticket=${encodeURIComponent(ticket)}` : ''
  if (V2_WS_BASE_URL) {
    return `${V2_WS_BASE_URL}${path}${query}`
  }
  const proto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = typeof window !== 'undefined' ? window.location.host : 'localhost:3000'
  return `${proto}//${host}${path}${query}`
}
