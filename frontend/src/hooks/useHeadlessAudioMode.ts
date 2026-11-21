import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  persistHeadlessPolicy,
  resolveHeadlessState,
  resolveInitialHeadlessPolicy,
  type HeadlessPolicy,
  type HeadlessReason,
} from '../utils/headlessMode'

export interface UseHeadlessAudioModeOptions {
  isCaptureMode?: boolean
  initialSearch?: string
}

export interface UseHeadlessAudioModeResult {
  isHeadless: boolean
  reason: HeadlessReason
  policy: HeadlessPolicy
  isTabHidden: boolean
  isWindowBlurred: boolean
  setPolicy: (next: HeadlessPolicy) => void
  toggleManualHeadless: () => void
  resumeVideo: () => void
}

function readDocumentHidden(): boolean {
  if (typeof document === 'undefined') return false
  return document.visibilityState === 'hidden' || Boolean(document.hidden)
}

/**
 * Tracks browser tab visibility (`visibilitychange`), OS window focus (`blur`/`focus`),
 * and manual `[H]` / HUD headless toggle while ensuring `?capture=1` stays strictly active.
 */
export function useHeadlessAudioMode(
  options: UseHeadlessAudioModeOptions = {},
): UseHeadlessAudioModeResult {
  const { isCaptureMode = false, initialSearch } = options

  const [policy, setPolicyState] = useState<HeadlessPolicy>(() =>
    resolveInitialHeadlessPolicy(initialSearch),
  )
  const [isTabHidden, setIsTabHidden] = useState<boolean>(readDocumentHidden)
  // Must initialize to false so initial mounts and jsdom tests never start falsely blurred
  const [isWindowBlurred, setIsWindowBlurred] = useState<boolean>(false)

  const handleSetPolicy = useCallback((next: HeadlessPolicy) => {
    setPolicyState(next)
    persistHeadlessPolicy(next)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    const onVisibilityChange = () => {
      const hidden = readDocumentHidden()
      setIsTabHidden(hidden)
      if (!hidden && (typeof document.hasFocus !== 'function' || document.hasFocus())) {
        setIsWindowBlurred(false)
      }
    }

    const onWindowBlur = () => {
      setIsWindowBlurred(true)
    }

    const onWindowFocus = () => {
      setIsWindowBlurred(false)
    }

    const onPointerWake = () => {
      setIsWindowBlurred(false)
    }

    const onKeyDown = (ev: KeyboardEvent) => {
      setIsWindowBlurred(false)
      const target = ev.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) {
        return
      }
      if (!isCaptureMode && ev.key.toLowerCase() === 'h') {
        setPolicyState((prev) => (prev === 'always' ? 'auto' : 'always'))
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('blur', onWindowBlur)
    window.addEventListener('focus', onWindowFocus)
    window.addEventListener('pointerdown', onPointerWake, { capture: true })
    window.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('blur', onWindowBlur)
      window.removeEventListener('focus', onWindowFocus)
      window.removeEventListener('pointerdown', onPointerWake, { capture: true })
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isCaptureMode])

  const { isHeadless, reason } = useMemo(
    () =>
      resolveHeadlessState({
        policy,
        isTabHidden,
        isWindowBlurred,
        isCaptureMode: Boolean(isCaptureMode),
      }),
    [policy, isTabHidden, isWindowBlurred, isCaptureMode],
  )

  const toggleManualHeadless = useCallback(() => {
    if (isCaptureMode) return
    if (isHeadless) {
      if (reason === 'window_blurred') {
        setIsWindowBlurred(false)
      } else if (reason === 'manual') {
        setPolicyState('auto')
        setIsWindowBlurred(false)
      }
      return
    }
    setPolicyState('always')
  }, [isCaptureMode, isHeadless, reason])

  const resumeVideo = useCallback(() => {
    setIsWindowBlurred(false)
    setPolicyState((prev) => (prev === 'always' ? 'auto' : prev))
  }, [])

  return {
    isHeadless,
    reason,
    policy,
    isTabHidden,
    isWindowBlurred,
    setPolicy: handleSetPolicy,
    toggleManualHeadless,
    resumeVideo,
  }
}
