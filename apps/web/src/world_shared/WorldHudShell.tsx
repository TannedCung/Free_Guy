import { memo, useState, type ReactNode } from 'react'
import {
  CAMERA_PRESET_BUTTONS,
  CRAFT_STATION_METAS,
  DIURNAL_PRESETS,
  WEATHER_PRESETS,
  type CameraPresetButton,
  type CraftStationMeta,
  type CraftTourStationId,
  type DiurnalPresetId,
  type NaHangMusicMode,
  type NaHangPresetId,
  type NaHangWeatherId,
  type RenderQualitySetting,
  type UnityTelemetryState,
} from './contracts'

const QUALITY_TIER_OPTIONS: ReadonlyArray<{ id: RenderQualitySetting; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'fast', label: 'Fast' },
  { id: 'balanced', label: 'Bal' },
  { id: 'high', label: 'High' },
]

export interface WorldHudShellProps {
  /** When false (e.g. `?capture=1` without `?simhud=1`), hides all HUD chrome */
  visible?: boolean
  /** Renderer display name for telemetry pill (default `'Unity 6 URP'`) */
  rendererName?: string
  /** Active graphics backend badge (e.g. `'WebGPU'`, `'WebGL2'`, `'Three.js'`) */
  graphicsApi?: string

  // Atmospheric controls
  diurnal: DiurnalPresetId
  onSelectDiurnal: (next: DiurnalPresetId) => void
  weather: NaHangWeatherId
  onSelectWeather: (next: NaHangWeatherId) => void
  /** Optional collapsible atmosphere mode for compact viewports */
  atmosphereCollapsible?: boolean
  compactWeatherLabels?: boolean

  // Quality tier controls (optional)
  qualitySetting?: RenderQualitySetting
  onSelectQuality?: (next: RenderQualitySetting) => void

  // Music & Audio controls
  musicMuted: boolean
  audioUnlocked?: boolean
  musicMode?: NaHangMusicMode
  musicToggleLabel?: string
  onToggleMusic: () => void
  onChangeMusicMode?: (next: NaHangMusicMode) => void

  // Architectural [C] cutaway & workshop sluice controls
  cutawayOpen: boolean
  onToggleCutaway: () => void
  sluicePct: number
  onSluiceChange: (nextPct: number) => void

  // Craft & Artisans close-up tour
  activeStationId?: CraftTourStationId | null
  activeStationLabel?: string | null
  craftStations?: ReadonlyArray<CraftStationMeta>
  showCraftStationChips?: boolean
  onCycleCraftTour?: (delta: number) => void
  onClickCraftTour?: () => void
  onSelectCraftStation?: (station: CraftStationMeta) => void

  // Ghibli Cinematic Director Reel (`🎬 Cinema [V]`)
  cinematicActive?: boolean
  cinematicShotIndex?: number
  cinematicShotCount?: number
  cinematicShotTitle?: string | null
  cinematicShotSubtitle?: string | null
  onToggleCinematic?: () => void
  onStepCinematic?: (delta: number) => void

  // Camera preset dock
  presets?: ReadonlyArray<CameraPresetButton>
  activePreset: NaHangPresetId
  suppressPresetHighlight?: boolean
  useShortPresetLabels?: boolean
  onSelectPreset: (next: NaHangPresetId) => void

  // Telemetry & diagnostics
  telemetry?: UnityTelemetryState
  telemetryText?: string
  devTelemetrySlot?: ReactNode

  // Composable UI slots
  topLeftHeaderSlot?: ReactNode
  topLeftExtraSlot?: ReactNode
  worldBubblesSlot?: ReactNode
  leftDrawerSlot?: ReactNode
  topRightSlot?: ReactNode
  bottomCenterExtraSlot?: ReactNode
  overlaySlot?: ReactNode
  children?: ReactNode
}

const HUD_CONTAINER_CONTAIN_STYLE = { contain: 'layout style paint' } as const

export const WorldHudShell = memo(function WorldHudShell({
  visible = true,
  rendererName = 'Unity 6 URP',
  graphicsApi = 'WebGL2',
  diurnal,
  onSelectDiurnal,
  weather,
  onSelectWeather,
  atmosphereCollapsible = false,
  compactWeatherLabels = false,
  qualitySetting,
  onSelectQuality,
  musicMuted,
  audioUnlocked = false,
  musicMode = 'auto_diurnal',
  musicToggleLabel,
  onToggleMusic,
  onChangeMusicMode,
  cutawayOpen,
  onToggleCutaway,
  sluicePct,
  onSluiceChange,
  activeStationId = null,
  activeStationLabel = null,
  craftStations = CRAFT_STATION_METAS,
  showCraftStationChips = false,
  onCycleCraftTour,
  onClickCraftTour,
  onSelectCraftStation,
  cinematicActive = false,
  cinematicShotIndex = 0,
  cinematicShotCount = 12,
  cinematicShotTitle = null,
  cinematicShotSubtitle = null,
  onToggleCinematic,
  onStepCinematic,
  presets = CAMERA_PRESET_BUTTONS,
  activePreset,
  suppressPresetHighlight = false,
  useShortPresetLabels = false,
  onSelectPreset,
  telemetry = { fps: 60, agents: 41, spatialVoices: 0 },
  telemetryText,
  devTelemetrySlot,
  topLeftHeaderSlot,
  topLeftExtraSlot,
  worldBubblesSlot,
  leftDrawerSlot,
  topRightSlot,
  bottomCenterExtraSlot,
  overlaySlot,
  children,
}: WorldHudShellProps) {
  const [atmosphereExpanded, setAtmosphereExpanded] = useState(false)

  if (!visible) {
    return null
  }

  const clampedSluicePct = Math.max(0, Math.min(100, Math.round(sluicePct)))
  const activeStationMeta =
    activeStationId !== null
      ? craftStations.find((s) => s.id === activeStationId) ?? null
      : null
  const resolvedStationLabel = activeStationLabel ?? activeStationMeta?.shortLabel ?? null

  const resolvedMusicLabel =
    musicToggleLabel ??
    (musicMuted
      ? '🔇 Muted'
      : musicMode === 'hat_then_dan_tinh'
        ? '🎶 Hát Then'
        : musicMode === 'signature_theme'
          ? '✨ Signature'
          : audioUnlocked
            ? '🔊 Tày: Auto'
            : '🔈 Tày: Auto')

  const showAtmosphereRows = !atmosphereCollapsible || atmosphereExpanded

  return (
    <>
      {worldBubblesSlot}

      {/* Top-Left Compact Atmosphere, Audio, Quality, [C] Cutaway, Sluice Flow & Craft Tour Bar */}
      <div
        style={HUD_CONTAINER_CONTAIN_STYLE}
        className="pointer-events-auto absolute top-2.5 left-3 z-10 flex max-w-[520px] flex-col gap-1 rounded-xl border border-[#e6dfd0]/25 bg-[#1b2c33]/96 px-2.5 py-1.5 text-[10px] text-[#f2ecdc] shadow-md"
      >
        {topLeftHeaderSlot}

        {/* Row 1: Diurnal Sun Presets + Graphics API / Quality + Music Controls */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          {showAtmosphereRows ? (
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#b9c7c2]">
                Sun
              </span>
              {DIURNAL_PRESETS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectDiurnal(opt.id)}
                  className={`rounded px-1.5 py-0.5 font-semibold transition ${
                    diurnal === opt.id
                      ? 'bg-[#ffb65c] text-[#1d2b32]'
                      : 'bg-[#263d46] text-[#e6dfd0] hover:bg-[#314f5b]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              data-testid="hud-atmosphere-toggle"
              onClick={() => setAtmosphereExpanded(true)}
              className="rounded-lg border border-[#e6dfd0]/25 bg-[#2a3d46]/80 px-2 py-0.5 text-[10px] font-semibold text-[#f7dca1] hover:bg-[#364f5a]"
            >
              {diurnal.replace('_', ' ')} • {weather.split('_')[0]}
            </button>
          )}

          <div className="flex flex-wrap items-center gap-1">
            {atmosphereCollapsible && atmosphereExpanded && (
              <button
                type="button"
                data-testid="hud-atmosphere-toggle"
                onClick={() => setAtmosphereExpanded(false)}
                className="rounded border border-[#e6dfd0]/25 bg-[#2a3d46]/80 px-1.5 py-0.5 text-[9px] font-semibold text-[#f7dca1] hover:bg-[#364f5a]"
              >
                Hide Sky
              </button>
            )}

            <span
              data-testid="unity-graphics-api"
              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${
                graphicsApi === 'WebGPU'
                  ? 'border-[#8bc44a]/45 bg-[#243b27]/85 text-[#b8eb7c]'
                  : 'border-[#4cb8a8]/45 bg-[#1d393c]/85 text-[#8ce8d8]'
              }`}
              title="Active 3D Graphics Backend"
            >
              {graphicsApi}
            </span>

            {qualitySetting !== undefined && onSelectQuality && (
              <div
                data-testid="hud-quality-toggle"
                className="flex items-center gap-0.5 rounded border border-[#e6dfd0]/15 bg-[#15242a]/85 p-0.5"
                role="group"
                aria-label="Render quality tier"
              >
                {QUALITY_TIER_OPTIONS.map((opt) => {
                  const selected = qualitySetting === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectQuality(opt.id)}
                      className={`rounded px-1 py-0.5 text-[9px] font-semibold transition ${
                        selected
                          ? 'bg-[#ffb65c] text-[#1d2b32]'
                          : 'text-[#d4cdbe] hover:bg-[#2a424c]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            )}

            <button
              type="button"
              data-testid="unity-music-toggle"
              data-audio-mute-toggle="true"
              onClick={onToggleMusic}
              title="Toggle Regional Tày Đàn Tính & Sáo Trúc Soundscape [M]"
              className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold transition ${
                !musicMuted
                  ? 'border-[#4cb8a8]/50 bg-[#21454a]/90 text-[#9ff0e2] hover:bg-[#2a575d]'
                  : 'border-[#e6dfd0]/20 bg-[#263840]/80 text-[#b9ae98] hover:bg-[#324954]'
              }`}
            >
              {resolvedMusicLabel}
            </button>

            {onChangeMusicMode && (
              <button
                type="button"
                data-testid="hud-music-mode-toggle"
                onClick={() =>
                  onChangeMusicMode(
                    musicMode === 'auto_diurnal'
                      ? 'hat_then_dan_tinh'
                      : musicMode === 'hat_then_dan_tinh'
                        ? 'signature_theme'
                        : 'auto_diurnal',
                  )
                }
                title="Cycle Score Mode: Auto Diurnal • Hát Then & Đàn Tính • Signature Theme"
                className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold transition ${
                  musicMode === 'hat_then_dan_tinh'
                    ? 'border-[#d95d43]/60 bg-[#522921] text-[#ffe5db]'
                    : musicMode === 'signature_theme'
                      ? 'border-[#f5b942]/70 bg-[#4c3a1f] text-[#ffe29e]'
                      : 'border-[#e6dfd0]/20 bg-[#263840]/80 text-[#ffe29e] hover:bg-[#324954]'
                }`}
              >
                {musicMode === 'hat_then_dan_tinh'
                  ? '🎶 Hát Then'
                  : musicMode === 'signature_theme'
                    ? '✨ Signature'
                    : '🎵 Auto'}
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Northern Vietnam Subtropical Sky / Weather Presets */}
        {showAtmosphereRows && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#b9c7c2]">
              Sky
            </span>
            {WEATHER_PRESETS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectWeather(opt.id)}
                className={`rounded px-1.5 py-0.5 font-semibold transition ${
                  weather === opt.id
                    ? 'bg-[#4cb8a8] text-[#132524]'
                    : 'bg-[#263d46] text-[#e6dfd0] hover:bg-[#314f5b]'
                }`}
              >
                {compactWeatherLabels ? opt.shortLabel : opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Row 3: [C] Architectural Cutaway + Sluice Flow 0-100% + Craft & Artisans ◀ ▶ Tour */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#e6dfd0]/15 pt-1">
          <button
            type="button"
            data-testid="unity-cutaway-toggle"
            onClick={onToggleCutaway}
            title="Toggle Open-Shell Architectural Cutaway [C]"
            className={`rounded border px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
              cutawayOpen
                ? 'border-[#ffb65c]/70 bg-[#ffb65c] text-[#1d2b32]'
                : 'border-[#e6dfd0]/20 bg-[#263d46] text-[#f2ecdc] hover:bg-[#314f5b]'
            }`}
          >
            {cutawayOpen ? '🪟 [C] Cutaway: On' : '🏠 [C] Cutaway'}
          </button>

          <label className="flex items-center gap-1 text-[9.5px] font-medium text-[#b9c7c2]">
            <span className="text-[#8ce8d8]">Sluice</span>
            <input
              type="range"
              min={0}
              max={100}
              value={clampedSluicePct}
              aria-label="Sluice Flow"
              data-testid="unity-sluice-slider"
              onChange={(e) => onSluiceChange(Number(e.target.value))}
              className="h-1.5 w-16 cursor-pointer accent-[#4cb8a8]"
            />
            <span
              data-testid="unity-sluice-value"
              className="w-7 text-right font-mono text-[9px] text-[#f2ecdc]"
            >
              {clampedSluicePct}%
            </span>
          </label>

          {(onToggleCinematic || onStepCinematic) && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                data-testid="unity-cinema-prev"
                aria-label="Previous cinematic shot"
                onClick={() => onStepCinematic?.(-1)}
                className="rounded-l border border-[#e6dfd0]/20 bg-[#263d46] px-1.5 py-0.5 text-[9.5px] font-bold text-[#9ef0e6] hover:bg-[#314f5b]"
              >
                ◀
              </button>
              <button
                type="button"
                data-testid="unity-cinema-toggle"
                onClick={onToggleCinematic}
                title="Toggle @Hmdnshi_Yuri Studio Ghibli 2.35:1 Cinematic Reel [V]"
                className={`border-y px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                  cinematicActive
                    ? 'border-[#9ef0e6]/70 bg-[#214f56] text-[#d6fff8]'
                    : 'border-[#e6dfd0]/20 bg-[#263d46] text-[#9ef0e6] hover:bg-[#314f5b]'
                }`}
              >
                {cinematicActive
                  ? `🎬 ${cinematicShotIndex + 1}/${cinematicShotCount}`
                  : '🎬 Cinema [V]'}
              </button>
              <button
                type="button"
                data-testid="unity-cinema-next"
                aria-label="Next cinematic shot"
                onClick={() => onStepCinematic?.(1)}
                className="rounded-r border border-[#e6dfd0]/20 bg-[#263d46] px-1.5 py-0.5 text-[9.5px] font-bold text-[#9ef0e6] hover:bg-[#314f5b]"
              >
                ▶
              </button>
            </div>
          )}

          {(onCycleCraftTour || onClickCraftTour) && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                data-testid="unity-craft-prev"
                aria-label="Previous craft station"
                onClick={() => onCycleCraftTour?.(-1)}
                className="rounded-l border border-[#e6dfd0]/20 bg-[#263d46] px-1.5 py-0.5 text-[9.5px] font-bold text-[#ffe29e] hover:bg-[#314f5b]"
              >
                ◀
              </button>
              <button
                type="button"
                data-testid="unity-craft-tour"
                onClick={() => {
                  if (onClickCraftTour) {
                    onClickCraftTour()
                  } else {
                    onCycleCraftTour?.(1)
                  }
                }}
                title="1.8m Close-Up Master Artisans & Cutaway Workshops Tour"
                className={`border-y px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                  resolvedStationLabel
                    ? 'border-[#8bc44a]/60 bg-[#2c472c] text-[#d6f5a6]'
                    : 'border-[#e6dfd0]/20 bg-[#263d46] text-[#ffe29e] hover:bg-[#314f5b]'
                }`}
              >
                {resolvedStationLabel ?? 'Craft & Artisans'}
              </button>
              <button
                type="button"
                data-testid="unity-craft-next"
                aria-label="Next craft station"
                onClick={() => onCycleCraftTour?.(1)}
                className="rounded-r border border-[#e6dfd0]/20 bg-[#263d46] px-1.5 py-0.5 text-[9.5px] font-bold text-[#ffe29e] hover:bg-[#314f5b]"
              >
                ▶
              </button>
            </div>
          )}
        </div>

        {/* Optional Quick-Jump Craft Tour Station Chips */}
        {showCraftStationChips && craftStations.length > 0 && (
          <div
            data-testid="hud-craft-chips"
            className="flex flex-wrap items-center gap-1 border-t border-[#e6dfd0]/15 pt-1"
          >
            {craftStations.map((st) => {
              const active = activeStationId === st.id
              return (
                <button
                  key={st.id}
                  type="button"
                  data-testid={`hud-craft-chip-${st.id}`}
                  onClick={() => onSelectCraftStation?.(st)}
                  className={`rounded px-1.5 py-0.5 text-[9px] font-semibold transition ${
                    active
                      ? 'bg-[#8bc44a] text-[#172617]'
                      : 'bg-[#263d46] text-[#ffe29e] hover:bg-[#314f5b]'
                  }`}
                >
                  {st.pronunciatio} {st.shortLabel}
                </button>
              )
            })}
          </div>
        )}

        {topLeftExtraSlot}
      </div>

      {leftDrawerSlot}
      {topRightSlot}
      {bottomCenterExtraSlot}

      {/* Bottom-Center [1]..[N] Camera Preset Dock */}
      {!cinematicActive && (
        <div
          style={HUD_CONTAINER_CONTAIN_STYLE}
          className="pointer-events-auto absolute bottom-2.5 left-1/2 z-10 flex -translate-x-1/2 flex-wrap items-center gap-1 rounded-xl border border-[#e6dfd0]/25 bg-[#1b2c33]/96 px-2.5 py-1 text-[10.5px] shadow-md"
        >
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPreset(p.id)}
              className={`rounded-md px-2 py-0.5 font-semibold transition ${
                activePreset === p.id && !suppressPresetHighlight
                  ? 'bg-[#8bc44a] text-[#172617]'
                  : 'bg-[#253b44] text-[#ece5d5] hover:bg-[#32505c]'
              }`}
            >
              <span className="mr-1 opacity-70">[{p.key}]</span>
              {useShortPresetLabels ? p.shortLabel : p.label}
            </button>
          ))}
        </div>
      )}

      {/* Bottom-Right Live Telemetry Pill */}
      <div
        data-testid="unity-telemetry-pill"
        style={HUD_CONTAINER_CONTAIN_STYLE}
        className="pointer-events-none absolute bottom-2.5 right-3 z-10 rounded-lg border border-[#e6dfd0]/20 bg-[#1b2c33]/95 px-2.5 py-1 text-[10px] text-[#cfd8d3]"
      >
        {telemetryText ??
          `${rendererName} (${graphicsApi}) · ${Math.round(telemetry.fps)} FPS · ${telemetry.agents} Villagers · ${telemetry.spatialVoices}/24 Voices`}
      </div>

      {devTelemetrySlot}
      {overlaySlot}
      {cinematicActive && (
        <>
          <div
            data-testid="cinematic-letterbox-top"
            className="pointer-events-none absolute inset-x-0 top-0 z-[8] h-[8.5vh] border-b border-[#e6dfd0]/10 bg-[#070d10]/94"
          />
          <div
            data-testid="cinematic-letterbox-bottom"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-[8] flex h-[9.5vh] flex-col items-center justify-center border-t border-[#e6dfd0]/10 bg-[#070d10]/94 px-6 text-center"
          >
            {cinematicShotTitle && (
              <div className="text-[11px] font-semibold tracking-wide text-[#f6efe0] [text-shadow:0_1px_2px_rgba(0,0,0,0.75)]">
                [{cinematicShotIndex + 1}/{cinematicShotCount}] {cinematicShotTitle}
              </div>
            )}
            {cinematicShotSubtitle && (
              <div className="max-w-[54vw] truncate text-[9.5px] tracking-wider text-[#9ef0e6]/90">
                {cinematicShotSubtitle}
              </div>
            )}
          </div>
        </>
      )}
      {children}
    </>
  )
})
