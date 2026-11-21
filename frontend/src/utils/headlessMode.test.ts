import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import {
  HEADLESS_POLICY_STORAGE_KEY,
  HEADLESS_TICK_INTERVAL_MS,
  resolveHeadlessState,
  resolveInitialHeadlessPolicy,
} from './headlessMode'
import { useHeadlessAudioMode } from '../hooks/useHeadlessAudioMode'

describe('headlessMode state machine & useHeadlessAudioMode', () => {
  const originalHiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden')
  const originalVisibilityDescriptor = Object.getOwnPropertyDescriptor(
    document,
    'visibilityState',
  )

  const setDocumentHiddenState = (hidden: boolean) => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    })
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    })
  }

  beforeEach(() => {
    window.localStorage.removeItem(HEADLESS_POLICY_STORAGE_KEY)
    window.history.replaceState({}, '', '/map3d')
    setDocumentHiddenState(false)
  })

  afterEach(() => {
    window.localStorage.removeItem(HEADLESS_POLICY_STORAGE_KEY)
    window.history.replaceState({}, '', '/map3d')
    if (originalHiddenDescriptor) {
      Object.defineProperty(document, 'hidden', originalHiddenDescriptor)
    }
    if (originalVisibilityDescriptor) {
      Object.defineProperty(document, 'visibilityState', originalVisibilityDescriptor)
    }
  })

  it('resolves initial policy from URL query params and localStorage fallback', () => {
    expect(HEADLESS_TICK_INTERVAL_MS).toBe(100)
    expect(resolveInitialHeadlessPolicy('')).toBe('auto')
    expect(resolveInitialHeadlessPolicy('?headless=1')).toBe('always')
    expect(resolveInitialHeadlessPolicy('?headless=true')).toBe('always')
    expect(resolveInitialHeadlessPolicy('?headless=tab')).toBe('tab_only')
    expect(resolveInitialHeadlessPolicy('?headless=0')).toBe('off')

    window.localStorage.setItem(HEADLESS_POLICY_STORAGE_KEY, 'tab_only')
    expect(resolveInitialHeadlessPolicy('')).toBe('tab_only')
    expect(resolveInitialHeadlessPolicy('?headless=auto')).toBe('auto')
  })

  it('resolves active/headless states across auto, tab_only, always, off, and capture immunity', () => {
    expect(
      resolveHeadlessState({
        policy: 'auto',
        isTabHidden: false,
        isWindowBlurred: false,
        isCaptureMode: false,
      }),
    ).toEqual({ isHeadless: false, reason: 'active' })

    expect(
      resolveHeadlessState({
        policy: 'auto',
        isTabHidden: false,
        isWindowBlurred: true,
        isCaptureMode: false,
      }),
    ).toEqual({ isHeadless: true, reason: 'window_blurred' })

    expect(
      resolveHeadlessState({
        policy: 'tab_only',
        isTabHidden: false,
        isWindowBlurred: true,
        isCaptureMode: false,
      }),
    ).toEqual({ isHeadless: false, reason: 'active' })

    expect(
      resolveHeadlessState({
        policy: 'tab_only',
        isTabHidden: true,
        isWindowBlurred: false,
        isCaptureMode: false,
      }),
    ).toEqual({ isHeadless: true, reason: 'tab_hidden' })

    expect(
      resolveHeadlessState({
        policy: 'always',
        isTabHidden: false,
        isWindowBlurred: false,
        isCaptureMode: true,
      }),
    ).toEqual({ isHeadless: false, reason: 'active' })
  })

  it('tracks tab visibilitychange, window blur/focus/pointerdown, [H] shortcut, and capture immunity', () => {
    const { result, unmount } = renderHook(() => useHeadlessAudioMode({ isCaptureMode: false }))

    expect(result.current.isHeadless).toBe(false)
    expect(result.current.reason).toBe('active')
    expect(result.current.policy).toBe('auto')

    // Switching OS window/app triggers window_blurred standby
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(result.current.isHeadless).toBe(true)
    expect(result.current.reason).toBe('window_blurred')

    // Returning focus wakes rendering immediately
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(result.current.isHeadless).toBe(false)
    expect(result.current.reason).toBe('active')

    // Pointer interaction also clears blur standby
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(result.current.isHeadless).toBe(true)
    act(() => {
      window.dispatchEvent(new Event('pointerdown'))
    })
    expect(result.current.isHeadless).toBe(false)

    // Switching browser tab hides document
    act(() => {
      setDocumentHiddenState(true)
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current.isHeadless).toBe(true)
    expect(result.current.reason).toBe('tab_hidden')

    act(() => {
      setDocumentHiddenState(false)
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current.isHeadless).toBe(false)

    // Manual [H] hotkey toggles Audio-Only Standby; ignored inside inputs
    const inputEl = document.createElement('input')
    document.body.appendChild(inputEl)
    act(() => {
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true }))
    })
    expect(result.current.isHeadless).toBe(false)
    document.body.removeChild(inputEl)

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }))
    })
    expect(result.current.isHeadless).toBe(true)
    expect(result.current.reason).toBe('manual')

    act(() => {
      result.current.resumeVideo()
    })
    expect(result.current.isHeadless).toBe(false)

    // tab_only policy ignores OS window blur while honoring hidden tabs
    act(() => {
      result.current.setPolicy('tab_only')
    })
    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(result.current.isHeadless).toBe(false)

    act(() => {
      setDocumentHiddenState(true)
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current.isHeadless).toBe(true)
    expect(result.current.reason).toBe('tab_hidden')

    unmount()
  })

  it('keeps ?capture=1 sessions strictly active across blur, hidden tab, and manual hotkeys', () => {
    const { result, unmount } = renderHook(() => useHeadlessAudioMode({ isCaptureMode: true }))

    act(() => {
      window.dispatchEvent(new Event('blur'))
      setDocumentHiddenState(true)
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }))
      result.current.toggleManualHeadless()
    })

    expect(result.current.isHeadless).toBe(false)
    expect(result.current.reason).toBe('active')
    unmount()
  })
})
