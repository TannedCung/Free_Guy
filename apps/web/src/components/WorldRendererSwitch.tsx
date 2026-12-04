import { Suspense, lazy, useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { World3DCanvasProps, NaHangPresetId } from '../world3d_nahang/World3DCanvas'
import type { DiurnalPresetId, NaHangWeatherId } from '../world3d_nahang/contracts'
import {
  persistQualitySetting,
  resolveEffectiveQualityTier,
  resolveInitialQualitySetting,
  type RenderQualitySetting,
  type RenderQualityTier,
} from '../utils/renderQuality'
import { useHeadlessAudioMode } from '../hooks/useHeadlessAudioMode'

const UnityWorldHost = lazy(() => import('../unity/UnityWorldHost'))
const ThreeWorld3DCanvas = lazy(() => import('../world3d_nahang/World3DCanvas'))

export type WorldRendererKind = 'unity' | 'three'

export interface WorldRendererSwitchProps extends World3DCanvasProps {
  hideRendererToggle?: boolean
}

const QUALITY_OPTIONS: ReadonlyArray<{ id: RenderQualitySetting; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'fast', label: 'Fast' },
  { id: 'balanced', label: 'Bal' },
  { id: 'high', label: 'High' },
]

/**
 * Dual-renderer host keeping the legacy Three.js world3d_nahang implementation 100% intact
 * behind `?renderer=three`, while routing default 3D sessions to Unity 6 Web (`?renderer=unity`).
 * Uses React.lazy code-splitting so the browser downloads only the active 3D engine,
 * and hides all switcher chrome when `?capture=1` is present for clean visual gate captures.
 */
export default function WorldRendererSwitch({
  hideRendererToggle = false,
  ...canvasProps
}: WorldRendererSwitchProps) {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawParam = (searchParams.get('renderer') || 'unity').toLowerCase()
  const activeRenderer: WorldRendererKind = rawParam === 'three' ? 'three' : 'unity'
  const isCaptureMode = searchParams.get('capture') === '1'
  const shouldHideToggle = hideRendererToggle || isCaptureMode
  const {
    isHeadless,
    reason: headlessReason,
    isTabHidden,
    setPolicy: setHeadlessPolicy,
    toggleManualHeadless,
    resumeVideo,
  } = useHeadlessAudioMode({
    isCaptureMode,
    initialSearch: searchParams.toString(),
  })

  const [qualitySetting, setQualitySetting] = useState<RenderQualitySetting>(() =>
    resolveInitialQualitySetting(searchParams.toString()),
  )
  const [autoDowngradedTier, setAutoDowngradedTier] = useState<RenderQualityTier | null>(null)

  const effectiveQualityTier = useMemo(
    () => resolveEffectiveQualityTier(qualitySetting, isCaptureMode, autoDowngradedTier),
    [qualitySetting, isCaptureMode, autoDowngradedTier],
  )

  const handleAutoDowngrade = useCallback(
    () => setAutoDowngradedTier((p) => (p === 'fast' ? p : 'fast')),
    [],
  )

  const handleSelectQuality = useCallback(
    (nextSetting: RenderQualitySetting) => {
      setQualitySetting(nextSetting)
      setAutoDowngradedTier(null)
      persistQualitySetting(nextSetting)
      if (searchParams.has('quality')) {
        const next = new URLSearchParams(searchParams)
        next.set('quality', nextSetting)
        setSearchParams(next, { replace: true })
      }
    },
    [searchParams, setSearchParams],
  )

  const urlPreset = searchParams.get('preset') as NaHangPresetId | null
  const urlDiurnal = searchParams.get('diurnal') as DiurnalPresetId | null
  const urlWeather = searchParams.get('weather') as NaHangWeatherId | null

  const setRenderer = useCallback(
    (target: WorldRendererKind) => {
      const next = new URLSearchParams(searchParams)
      next.set('renderer', target)
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  const autoButtonLabel =
    qualitySetting === 'auto'
      ? `Auto (${effectiveQualityTier === 'fast' ? 'Fast' : effectiveQualityTier === 'high' ? 'High' : 'Bal'})`
      : 'Auto'
  const isInsecureContext =
    typeof window !== 'undefined' && window.isSecureContext === false

  return (
    <div className={`relative ${canvasProps.className ?? 'w-full h-full'}`}>
      <Suspense fallback={<div className="h-full w-full bg-[#1c2d35]" />}>
        {activeRenderer === 'three' ? (
          <ThreeWorld3DCanvas
            {...canvasProps}
            headless={isHeadless}
            qualityTier={effectiveQualityTier}
            onAutoDowngradeQuality={
              qualitySetting === 'auto' && !isCaptureMode ? handleAutoDowngrade : undefined
            }
          />
        ) : (
          <UnityWorldHost
            {...canvasProps}
            headless={isHeadless}
            captureMode={isCaptureMode}
            initialPreset={urlPreset}
            initialDiurnal={urlDiurnal}
            initialWeather={urlWeather}
            qualityTier={effectiveQualityTier}
            onAutoDowngradeQuality={
              qualitySetting === 'auto' && !isCaptureMode ? handleAutoDowngrade : undefined
            }
            onSwitchToThree={() => setRenderer('three')}
          />
        )}
      </Suspense>

      {isHeadless && !isTabHidden && !shouldHideToggle && (
        <div
          data-testid="headless-standby-banner"
          className="pointer-events-auto absolute top-14 left-1/2 z-30 flex -translate-x-1/2 flex-wrap items-center gap-2.5 rounded-xl border border-[#4cb8a8]/50 bg-[#15242a]/97 px-3.5 py-2 text-xs text-[#ece5d5] shadow-lg ring-1 ring-inset ring-[#9ff0e2]/15"
        >
          <div className="flex flex-col leading-tight">
            <div className="flex items-center gap-2 font-bold text-[#9ff0e2]">
              <span>🎧 Headless Audio-Only Mode · 3D Video Paused (0 GPU Draws)</span>
              <span className="rounded border border-[#4cb8a8]/40 bg-[#1f3b42] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#cbeee7]">
                {headlessReason === 'manual' ? 'Manual [H]' : 'App Unfocused'}
              </span>
            </div>
            <span className="text-[10.5px] text-[#cbbda4]">
              Spatial soundscape &amp; character-follow listener active (10 Hz)
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="headless-resume-video"
              onClick={resumeVideo}
              className="rounded-lg bg-[#8bc44a] px-2.5 py-1 text-[10.5px] font-bold text-[#142315] shadow transition hover:bg-[#9ad359]"
            >
              ▶ Resume Video
            </button>
            {headlessReason === 'window_blurred' && (
              <button
                type="button"
                data-testid="headless-keep-video-multimonitor"
                onClick={() => {
                  setHeadlessPolicy('tab_only')
                  resumeVideo()
                }}
                title="Only pause 3D rendering when switching tabs or minimizing (keeps video live when focusing another window)"
                className="rounded-lg border border-[#e6dfd0]/25 bg-[#233840] px-2 py-1 text-[10px] font-semibold text-[#ece5d5] transition hover:bg-[#314b55]"
              >
                📌 Tab-Only Auto
              </button>
            )}
          </div>
        </div>
      )}

      {!shouldHideToggle && (
        <div
          style={{ contain: 'layout style paint' }}
          className="pointer-events-auto absolute top-2.5 right-3 z-30 flex flex-wrap items-center gap-1 rounded-lg border border-[#e6dfd0]/25 bg-[#1b2c33]/96 p-0.5 text-[10px] font-semibold text-[#ece5d5] shadow-md"
          title="Switch between Unity 6 Web (WebGPU/WebGL2) and the retained Three.js renderer"
        >
          <button
            type="button"
            onClick={() => setRenderer('unity')}
            className={`rounded px-2 py-0.5 transition ${
              activeRenderer === 'unity'
                ? 'bg-[#8bc44a] text-[#152416]'
                : 'text-[#d4cdbe] hover:bg-[#2a424c]'
            }`}
          >
            Unity 6 Web
          </button>
          <button
            type="button"
            onClick={() => setRenderer('three')}
            className={`rounded px-2 py-0.5 transition ${
              activeRenderer === 'three'
                ? 'bg-[#4cb8a8] text-[#122423]'
                : 'text-[#d4cdbe] hover:bg-[#2a424c]'
            }`}
          >
            Three.js
          </button>

          <span className="mx-0.5 h-3.5 w-px bg-[#e6dfd0]/20" aria-hidden="true" />

          <div
            data-testid="quality-tier-selector"
            className="flex items-center gap-0.5"
            role="group"
            aria-label="Render quality tier"
          >
            {QUALITY_OPTIONS.map((opt) => {
              const isSelected = qualitySetting === opt.id
              const label = opt.id === 'auto' ? autoButtonLabel : opt.label
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectQuality(opt.id)}
                  title={`Render quality: ${label}`}
                  className={`rounded px-1.5 py-0.5 text-[9.5px] transition ${
                    isSelected
                      ? 'bg-[#ffb65c] text-[#1d2b32]'
                      : 'text-[#d4cdbe] hover:bg-[#2a424c]'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>

          <span className="mx-0.5 h-3.5 w-px bg-[#e6dfd0]/20" aria-hidden="true" />

          <button
            type="button"
            data-testid="headless-mode-toggle"
            aria-pressed={isHeadless}
            onClick={toggleManualHeadless}
            title="Headless Audio-Only Mode [H]: stops 3D GPU video rendering while keeping spatial sound & character-follow active"
            className={`rounded px-2 py-0.5 text-[9.5px] transition ${
              isHeadless
                ? 'bg-[#4cb8a8] text-[#102126]'
                : 'text-[#d4cdbe] hover:bg-[#2a424c]'
            }`}
          >
            {isHeadless ? '🎧 Audio-Only' : '🎧 Headless'}
          </button>

          {isInsecureContext && (
            <span
              data-testid="insecure-http-webgpu-badge"
              title="Plain HTTP over IP disables browser WebGPU (navigator.gpu). Use HTTPS or chrome://flags/#unsafely-treat-insecure-origin-as-secure to unlock WebGPU."
              className="rounded border border-[#ffb65c]/35 bg-[#3b2f1c] px-1.5 py-0.5 text-[9px] font-medium text-[#ffd699]"
            >
              HTTP→WebGL2
            </span>
          )}
        </div>
      )}
    </div>
  )
}
