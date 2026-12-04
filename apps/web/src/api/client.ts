/**
 * Authenticated fetch wrapper.
 *
 * Auth tokens live exclusively in httpOnly cookies set by the server —
 * JavaScript never reads or writes them.
 *   • includes credentials (cookies) on every request
 *   • attaches X-CSRFToken on unsafe HTTP methods
 *   • deduplicates concurrent 401 token refreshes with a single-flight mutex
 */

import { API_BASE_URL } from '../config/env'

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const NO_REFRESH_PATHS = ['/auth/login/', '/auth/register/', '/auth/token/refresh/']

let refreshInFlight: Promise<boolean> | null = null

function readCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null
  const prefix = `${encodeURIComponent(name)}=`
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return null
}

async function ensureCsrfToken(): Promise<string | null> {
  const existing = readCookie('csrftoken')
  if (existing) return existing
  try {
    await fetch(`${API_BASE_URL}/auth/csrf/`, {
      method: 'GET',
      credentials: 'include',
    })
  } catch {
    return null
  }
  return readCookie('csrftoken')
}

async function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const headers = new Headers()
        const csrf = await ensureCsrfToken()
        if (csrf) headers.set('X-CSRFToken', csrf)
        const res = await fetch(`${API_BASE_URL}/auth/token/refresh/`, {
          method: 'POST',
          credentials: 'include',
          headers,
        })
        return res.ok
      } catch {
        return false
      } finally {
        refreshInFlight = null
      }
    })()
  }
  return refreshInFlight
}

export async function apiFetch(
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase()
  const headers = new Headers(init.headers)

  if (UNSAFE_METHODS.has(method) && !headers.has('X-CSRFToken')) {
    const csrf = await ensureCsrfToken()
    if (csrf) {
      headers.set('X-CSRFToken', csrf)
    }
  }

  const opts: RequestInit = { ...init, headers, credentials: 'include' }
  let res = await fetch(`${API_BASE_URL}${input}`, opts)

  const shouldRefresh =
    res.status === 401 && !NO_REFRESH_PATHS.some((path) => input.startsWith(path))

  if (shouldRefresh) {
    const refreshed = await refreshSession()
    if (refreshed) {
      res = await fetch(`${API_BASE_URL}${input}`, opts)
    }
  }

  return res
}
