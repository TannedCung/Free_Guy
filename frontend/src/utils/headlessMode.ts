export type HeadlessPolicy = 'auto' | 'always' | 'tab_only' | 'off'
export type HeadlessReason = 'active' | 'tab_hidden' | 'window_blurred' | 'manual'

export const HEADLESS_POLICY_STORAGE_KEY = 'freeguy:headless-policy'
export const HEADLESS_TICK_INTERVAL_MS = 100

function normalizeHeadlessQueryParam(raw: string | null | undefined): HeadlessPolicy | null {
  if (!raw) return null
  const normalized = raw.trim().toLowerCase()
  if (
    normalized === '1' ||
    normalized === 'true' ||
    normalized === 'always' ||
    normalized === 'on'
  ) {
    return 'always'
  }
  if (normalized === 'tab' || normalized === 'tab_only') {
    return 'tab_only'
  }
  if (normalized === '0' || normalized === 'false' || normalized === 'off') {
    return 'off'
  }
  if (normalized === 'auto') {
    return 'auto'
  }
  return null
}

function normalizeStoredHeadlessPolicy(raw: string | null | undefined): HeadlessPolicy | null {
  if (!raw) return null
  const normalized = raw.trim().toLowerCase()
  if (normalized === 'auto' || normalized === 'tab_only' || normalized === 'off') {
    return normalized
  }
  return null
}

export function resolveInitialHeadlessPolicy(search?: string): HeadlessPolicy {
  const effectiveSearch =
    search !== undefined ? search : typeof window !== 'undefined' ? window.location.search : ''
  try {
    const params = new URLSearchParams(effectiveSearch)
    const fromUrl = normalizeHeadlessQueryParam(params.get('headless'))
    if (fromUrl !== null) return fromUrl
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const fromStorage = normalizeStoredHeadlessPolicy(
        localStorage.getItem(HEADLESS_POLICY_STORAGE_KEY),
      )
      if (fromStorage !== null) return fromStorage
    }
  } catch {
    // Ignore storage access failures in restricted contexts
  }

  return 'auto'
}

export function persistHeadlessPolicy(policy: HeadlessPolicy): void {
  if (policy === 'always') return
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HEADLESS_POLICY_STORAGE_KEY, policy)
    }
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export interface HeadlessStateInput {
  policy: HeadlessPolicy
  isTabHidden: boolean
  isWindowBlurred: boolean
  isCaptureMode: boolean
}

export interface HeadlessStateResolution {
  isHeadless: boolean
  reason: HeadlessReason
}

/**
 * Resolves whether 3D/2D video rendering should pause while 10 Hz spatial audio
 * and follow-character listener tracking remain active.
 */
export function resolveHeadlessState({
  policy,
  isTabHidden,
  isWindowBlurred,
  isCaptureMode,
}: HeadlessStateInput): HeadlessStateResolution {
  if (isCaptureMode) {
    return { isHeadless: false, reason: 'active' }
  }
  if (policy === 'off') {
    return { isHeadless: false, reason: 'active' }
  }
  if (policy === 'always') {
    return { isHeadless: true, reason: 'manual' }
  }
  if (isTabHidden) {
    return { isHeadless: true, reason: 'tab_hidden' }
  }
  if (policy === 'auto' && isWindowBlurred) {
    return { isHeadless: true, reason: 'window_blurred' }
  }
  return { isHeadless: false, reason: 'active' }
}
