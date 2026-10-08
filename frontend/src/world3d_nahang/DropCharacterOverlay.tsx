import { useEffect, useState } from 'react'
import { fetchCharacters, type Character } from '../api/characters'
import type { Agent } from '../api/simulations'
import {
  PLAYER_STYLE_PRESETS,
  type DropPlaceOption,
  type PlayerCharacterSpec,
  type PlayerTelemetrySnapshot,
} from './PlayerController'

const EMOJI_CHOICES = ['🧭', '🎒', '☕', '🎨', '🛥️', '⚡', '🧶', '🌟'] as const

export type DropWizardStep = 'closed' | 'character' | 'place'

export interface NewSimCharacterForm {
  name: string
  age?: number
  traits: string
  backstory: string
  currently: string
}

export interface DropCharacterOverlayProps {
  wizardStep: DropWizardStep
  onChangeWizardStep: (step: DropWizardStep) => void
  dropPlaces: readonly DropPlaceOption[]
  previewPlaceId: string | null
  onPreviewPlace: (place: DropPlaceOption) => void
  onConfirmDropAtPlace: (
    spec: PlayerCharacterSpec,
    place: { x: number; z: number; yawRad?: number; label?: string },
    newSimCharForm?: NewSimCharacterForm,
  ) => Promise<void> | void
  pendingSpec: PlayerCharacterSpec
  onChangePendingSpec: (spec: PlayerCharacterSpec) => void
  activePlayer: PlayerCharacterSpec | null
  playerTelemetry: PlayerTelemetrySnapshot | null
  isControlling: boolean
  onToggleControlling: () => void
  onExitPlayer: () => void
  /** Pre-selected backend character ID (e.g. `/map3d?characterId=3`) */
  initialCharacterId?: number | null
  /** Optional simulation context when rendered inside `/simulate/:id` */
  simId?: string
  isSimAdmin?: boolean
  simAgents?: readonly Agent[]
  isAuthenticated?: boolean
  defaultExplorerName?: string
  dropSubmitting?: boolean
  dropError?: string | null
}

function inferStyleIndexFromText(text: string, fallback = 6): number {
  const hay = text.toLowerCase()
  if (hay.includes('dam') || hay.includes('evn') || hay.includes('inspect')) return 0
  if (hay.includes('weav') || hay.includes('chàm') || hay.includes('artisan')) return 1
  if (hay.includes('220') || hay.includes('grid') || hay.includes('power') || hay.includes('tech')) return 2
  if (hay.includes('cafe') || hay.includes('coffee') || hay.includes('barista') || hay.includes('tea')) return 3
  if (hay.includes('fish') || hay.includes('angler')) return 4
  if (hay.includes('boat') || hay.includes('skipper') || hay.includes('captain')) return 5
  if (hay.includes('pinwheel') || hay.includes('school') || hay.includes('runner')) return 7
  return fallback
}

export function DropCharacterOverlay({
  wizardStep,
  onChangeWizardStep,
  dropPlaces,
  previewPlaceId,
  onPreviewPlace,
  onConfirmDropAtPlace,
  pendingSpec,
  onChangePendingSpec,
  activePlayer,
  playerTelemetry,
  isControlling,
  onToggleControlling,
  onExitPlayer,
  initialCharacterId,
  simId,
  isSimAdmin = false,
  simAgents,
  isAuthenticated = false,
  defaultExplorerName = 'Valley Explorer',
  dropSubmitting = false,
  dropError = null,
}: DropCharacterOverlayProps) {
  const [tab, setTab] = useState<'quick' | 'saved' | 'sim_agents'>(() =>
    isAuthenticated ? 'saved' : 'quick',
  )
  const [savedChars, setSavedChars] = useState<Character[]>([])
  const [charsLoading, setCharsLoading] = useState(false)
  const [selectedCharId, setSelectedCharId] = useState<number | null>(initialCharacterId ?? null)
  const [selectedSimAgentId, setSelectedSimAgentId] = useState<string>('')

  // Optional extra fields when creating & dropping a brand-new character into `/simulate/:id`
  const [ageStr, setAgeStr] = useState('')
  const [traits, setTraits] = useState('')
  const [currently, setCurrently] = useState('Exploring Na Hang Valley')
  const [autoLoadedCharId, setAutoLoadedCharId] = useState<number | null>(null)

  // Fetch user's saved characters when authenticated
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    setCharsLoading(true)
    fetchCharacters()
      .then((res) => {
        if (cancelled) return
        setSavedChars(res.characters)
        // Filter selectable characters in simulation mode vs standalone 3D map
        const selectable = simId
          ? res.characters.filter((c) => c.status === 'available')
          : res.characters

        if (initialCharacterId) {
          const match = res.characters.find((c) => c.id === initialCharacterId)
          if (match && autoLoadedCharId !== initialCharacterId) {
            setAutoLoadedCharId(initialCharacterId)
            setSelectedCharId(match.id)
            const inferredStyle = inferStyleIndexFromText(
              `${match.name} ${match.traits} ${match.currently}`,
              6,
            )
            onChangePendingSpec({
              characterId: match.id,
              agentId: match.name,
              name: match.name,
              pronunciatio: '🧭',
              styleIndex: inferredStyle,
              traits: match.traits,
              currently: match.currently || 'Exploring Na Hang Valley',
            })
            onChangeWizardStep('place')
            return
          }
        }

        if (selectable.length === 0) {
          setTab('quick')
        } else if (selectedCharId === null) {
          const first = selectable[0]
          setSelectedCharId(first.id)
          onChangePendingSpec({
            ...pendingSpec,
            characterId: first.id,
            agentId: first.name,
            name: first.name,
            styleIndex: inferStyleIndexFromText(`${first.name} ${first.traits} ${first.currently}`, pendingSpec.styleIndex),
            traits: first.traits,
            currently: first.currently || 'Exploring Na Hang Valley',
          })
        }
      })
      .catch(() => {
        if (!cancelled) setTab('quick')
      })
      .finally(() => {
        if (!cancelled) setCharsLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, initialCharacterId, simId])

  const selectableSavedChars = simId
    ? savedChars.filter((c) => c.status === 'available')
    : savedChars

  const handleSelectSavedChar = (charId: number) => {
    setSelectedCharId(charId)
    const found = savedChars.find((c) => c.id === charId)
    if (!found) return
    onChangePendingSpec({
      ...pendingSpec,
      characterId: found.id,
      agentId: found.name,
      name: found.name,
      styleIndex: inferStyleIndexFromText(`${found.name} ${found.traits} ${found.currently}`, pendingSpec.styleIndex),
      traits: found.traits,
      currently: found.currently || 'Exploring Na Hang Valley',
    })
  }

  const handleSelectSimAgent = (agentId: string) => {
    setSelectedSimAgentId(agentId)
    const ag = simAgents?.find((a) => a.id === agentId)
    if (!ag) return
    onChangePendingSpec({
      ...pendingSpec,
      characterId: null,
      agentId: ag.id,
      name: ag.name,
      pronunciatio: ag.pronunciatio?.trim() || '🧭',
      styleIndex: inferStyleIndexFromText(`${ag.name} ${ag.innate ?? ''} ${ag.currently ?? ''}`, pendingSpec.styleIndex),
      currently: ag.currently || 'Exploring Na Hang Valley',
    })
  }

  const handleProceedToPlaceStep = (e: React.FormEvent) => {
    e.preventDefault()
    if (tab === 'saved') {
      const chosen = selectableSavedChars.find((c) => c.id === selectedCharId)
      if (!chosen) return
      onChangePendingSpec({
        ...pendingSpec,
        characterId: chosen.id,
        agentId: chosen.name,
        name: chosen.name,
        traits: chosen.traits,
        currently: chosen.currently || 'Exploring Na Hang Valley',
      })
    } else if (tab === 'sim_agents') {
      const ag = simAgents?.find((a) => a.id === selectedSimAgentId)
      if (!ag) return
      onChangePendingSpec({
        ...pendingSpec,
        characterId: null,
        agentId: ag.id,
        name: ag.name,
      })
    } else {
      const cleanName = pendingSpec.name.trim() || defaultExplorerName
      onChangePendingSpec({
        ...pendingSpec,
        characterId: null,
        agentId: cleanName,
        name: cleanName,
        traits,
        currently: currently.trim() || 'Exploring Na Hang Valley',
      })
    }
    onChangeWizardStep('place')
  }

  const selectedPlace =
    dropPlaces.find((p) => p.id === previewPlaceId) ?? dropPlaces[0] ?? null

  const buildNewSimCharFormIfNeeded = (): NewSimCharacterForm | undefined => {
    if (!simId || !isSimAdmin) return undefined
    if (tab !== 'quick') return undefined
    return {
      name: pendingSpec.name.trim() || defaultExplorerName,
      age: ageStr ? parseInt(ageStr, 10) : undefined,
      traits,
      backstory: '',
      currently: currently.trim() || 'Exploring Na Hang Valley',
    }
  }

  return (
    <>
      {/* ── Top-Center Active Player Control Pill OR "Drop Your Character" CTA ── */}
      {wizardStep === 'closed' && (
        <div className="pointer-events-auto absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full border border-[#f6b94d]/45 bg-[#18252c]/90 px-3 py-1.5 text-xs text-[#faf4e4] shadow-xl backdrop-blur-md">
          {activePlayer ? (
            <>
              <span className="flex items-center gap-1.5 font-bold text-[#ffe29e] pr-1">
                <span>{activePlayer.pronunciatio}</span>
                <span className="max-w-[130px] truncate">{activePlayer.name}</span>
              </span>
              {playerTelemetry && (
                <span className="hidden md:inline-flex items-center gap-1 rounded-full bg-[#243740] px-2 py-0.5 text-[10.5px] text-[#9de0d3]">
                  📍 {playerTelemetry.locationLabel} • {Math.round(playerTelemetry.y)}m
                </span>
              )}
              <button
                type="button"
                onClick={onToggleControlling}
                className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold transition ${
                  isControlling
                    ? 'bg-[#e5a946] text-[#172126] shadow-sm'
                    : 'bg-[#2a3f49] text-[#f6f1e3] hover:bg-[#36515e]'
                }`}
                title={
                  isControlling
                    ? 'Switch to free camera while keeping character on map'
                    : 'Snap camera back and control character'
                }
              >
                {isControlling ? '🎮 Controlling' : '📷 Resume Control'}
              </button>
              <button
                type="button"
                onClick={() => onChangeWizardStep('place')}
                className="rounded-full bg-[#263a43] px-2.5 py-1 text-[10.5px] font-semibold text-[#e8dfc8] hover:bg-[#344f5b]"
                title="Pick another place on the map to move your character"
              >
                📍 Pick Place
              </button>
              <button
                type="button"
                onClick={() => onChangeWizardStep('character')}
                className="rounded-full bg-[#263a43] px-2 py-1 text-[10.5px] font-semibold text-[#cbbfa8] hover:bg-[#344f5b] hover:text-white"
                title="Switch or customize character"
              >
                🔄
              </button>
              <button
                type="button"
                onClick={onExitPlayer}
                className="rounded-full px-1.5 py-0.5 text-[11px] text-[#b8ab95] hover:text-white"
                title="Remove controlled character from map"
              >
                ✕
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onChangeWizardStep('character')}
              data-testid="open-drop-character-btn"
              className="flex items-center gap-2 rounded-full bg-[#e5a946] px-3.5 py-1 text-xs font-bold text-[#162025] shadow transition hover:bg-[#f2ba5c]"
            >
              <span>🪂</span>
              <span>Drop Your Character</span>
            </button>
          )}
        </div>
      )}

      {/* ── Step 1 Modal: Choose / Customize Your Character ── */}
      {wizardStep === 'character' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-[#e6dfd0]/30 bg-[#1b2930]/95 p-5 text-[#f6f1e3] shadow-2xl">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#e5a946] text-xs font-bold text-[#172126]">
                  1
                </span>
                <h3 className="text-sm font-bold tracking-wide text-[#ffe29e]">
                  Choose Your Character
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onChangeWizardStep('closed')}
                className="text-base text-[#b9ae98] hover:text-white leading-none"
              >
                ✕
              </button>
            </div>
            <p className="text-[11.5px] text-[#cbbfa8] mb-3.5">
              Step 1 of 2 — Select or customize who you want to drop onto the Na Hang 3D map.
            </p>

            {/* Source Tabs */}
            <div className="flex gap-1.5 mb-4 rounded-xl bg-[#131e24] p-1 text-[11px]">
              {isAuthenticated && (
                <button
                  type="button"
                  onClick={() => setTab('saved')}
                  className={`flex-1 rounded-lg py-1.5 font-semibold transition ${
                    tab === 'saved'
                      ? 'bg-[#2b424d] text-[#ffe29e]'
                      : 'text-[#a99e8a] hover:text-[#f6f1e3]'
                  }`}
                >
                  My Characters ({selectableSavedChars.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setTab('quick')}
                className={`flex-1 rounded-lg py-1.5 font-semibold transition ${
                  tab === 'quick'
                    ? 'bg-[#2b424d] text-[#ffe29e]'
                    : 'text-[#a99e8a] hover:text-[#f6f1e3]'
                }`}
              >
                {simId && isSimAdmin ? 'New Character' : 'Quick Explorer'}
              </button>
              {simAgents && simAgents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTab('sim_agents')
                    if (!selectedSimAgentId && simAgents[0]) {
                      handleSelectSimAgent(simAgents[0].id)
                    }
                  }}
                  className={`flex-1 rounded-lg py-1.5 font-semibold transition ${
                    tab === 'sim_agents'
                      ? 'bg-[#2b424d] text-[#ffe29e]'
                      : 'text-[#a99e8a] hover:text-[#f6f1e3]'
                  }`}
                >
                  In Sim ({simAgents.length})
                </button>
              )}
            </div>

            <form onSubmit={handleProceedToPlaceStep} className="space-y-3.5">
              {tab === 'saved' && (
                <div>
                  {charsLoading ? (
                    <p className="text-xs text-[#cbbfa8] py-3">Loading your characters…</p>
                  ) : selectableSavedChars.length === 0 ? (
                    <div className="rounded-xl border border-[#e6dfd0]/15 bg-[#152026] p-3 text-xs text-[#cbbfa8]">
                      No available saved characters yet. Switch to{' '}
                      <button
                        type="button"
                        onClick={() => setTab('quick')}
                        className="font-semibold text-[#e5a946] underline"
                      >
                        {simId && isSimAdmin ? 'New Character' : 'Quick Explorer'}
                      </button>{' '}
                      to create one right now.
                    </div>
                  ) : (
                    <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                      {selectableSavedChars.map((ch) => {
                        const active = selectedCharId === ch.id
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => handleSelectSavedChar(ch.id)}
                            className={`w-full text-left rounded-xl border px-3 py-2 transition ${
                              active
                                ? 'border-[#e5a946] bg-[#263b45]'
                                : 'border-[#e6dfd0]/15 bg-[#152127] hover:bg-[#1e2f37]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-[#faf4e4]">{ch.name}</span>
                              {ch.age !== null && (
                                <span className="text-[10px] text-[#9fb2b8]">Age {ch.age}</span>
                              )}
                            </div>
                            {ch.traits && (
                              <div className="text-[10.5px] text-[#cbbfa8] truncate mt-0.5">
                                {ch.traits}
                              </div>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'sim_agents' && simAgents && (
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                  {simAgents.map((ag) => {
                    const active = selectedSimAgentId === ag.id
                    return (
                      <button
                        key={ag.id}
                        type="button"
                        onClick={() => handleSelectSimAgent(ag.id)}
                        className={`w-full text-left rounded-xl border px-3 py-2 transition ${
                          active
                            ? 'border-[#e5a946] bg-[#263b45]'
                            : 'border-[#e6dfd0]/15 bg-[#152127] hover:bg-[#1e2f37]'
                        }`}
                      >
                        <div className="text-xs font-bold text-[#faf4e4]">
                          {ag.pronunciatio ?? '🧭'} {ag.name}
                        </div>
                        {ag.currently && (
                          <div className="text-[10.5px] text-[#cbbfa8] truncate mt-0.5">
                            {ag.currently}
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}

              {tab === 'quick' && (
                <div className="space-y-2.5">
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#cbbfa8] mb-1">
                        Character Name
                      </label>
                      <input
                        value={pendingSpec.name}
                        onChange={(e) =>
                          onChangePendingSpec({ ...pendingSpec, name: e.target.value })
                        }
                        placeholder={defaultExplorerName}
                        data-testid="drop-character-name-input"
                        className="w-full rounded-lg border border-[#e6dfd0]/25 bg-[#131e24] px-2.5 py-1.5 text-xs text-[#faf4e4] placeholder-[#7c8b92] focus:border-[#e5a946] focus:outline-none"
                      />
                    </div>
                    {simId && isSimAdmin && (
                      <div className="w-20">
                        <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#cbbfa8] mb-1">
                          Age
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={ageStr}
                          onChange={(e) => setAgeStr(e.target.value)}
                          placeholder="28"
                          className="w-full rounded-lg border border-[#e6dfd0]/25 bg-[#131e24] px-2 py-1.5 text-xs text-[#faf4e4] placeholder-[#7c8b92] focus:border-[#e5a946] focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  {simId && isSimAdmin && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#cbbfa8] mb-1">
                          Traits
                        </label>
                        <input
                          value={traits}
                          onChange={(e) => setTraits(e.target.value)}
                          placeholder="curious, adventurous"
                          className="w-full rounded-lg border border-[#e6dfd0]/25 bg-[#131e24] px-2.5 py-1 text-xs text-[#faf4e4] placeholder-[#7c8b92] focus:border-[#e5a946] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#cbbfa8] mb-1">
                          Activity
                        </label>
                        <input
                          value={currently}
                          onChange={(e) => setCurrently(e.target.value)}
                          placeholder="Exploring Na Hang"
                          className="w-full rounded-lg border border-[#e6dfd0]/25 bg-[#131e24] px-2.5 py-1 text-xs text-[#faf4e4] placeholder-[#7c8b92] focus:border-[#e5a946] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Emoji Badge & 3D Outfit Style Picker */}
              <div>
                <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#cbbfa8] mb-1">
                  Badge &amp; 3D Outfit Style
                </label>
                <div className="flex flex-wrap gap-1 mb-2">
                  {EMOJI_CHOICES.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => onChangePendingSpec({ ...pendingSpec, pronunciatio: em })}
                      className={`h-7 w-7 rounded-lg text-sm transition ${
                        pendingSpec.pronunciatio === em
                          ? 'bg-[#e5a946] text-[#172126] ring-2 ring-[#ffe29e]'
                          : 'bg-[#152127] hover:bg-[#243740]'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                  {PLAYER_STYLE_PRESETS.map((st) => {
                    const selected = pendingSpec.styleIndex === st.index
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          onChangePendingSpec({ ...pendingSpec, styleIndex: st.index })
                        }
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${
                          selected
                            ? 'border-[#e5a946] bg-[#273d47]'
                            : 'border-[#e6dfd0]/15 bg-[#152127] hover:bg-[#1e2f37]'
                        }`}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full border border-white/40"
                          style={{ backgroundColor: st.accentHex }}
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-[#faf4e4] truncate">
                            {st.icon} {st.label}
                          </div>
                          <div className="text-[9.5px] text-[#b4a994] truncate">{st.roleHint}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onChangeWizardStep('closed')}
                  className="rounded-lg border border-[#e6dfd0]/20 px-3 py-1.5 text-xs font-semibold text-[#cbbfa8] hover:bg-[#243740]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={tab === 'saved' && selectableSavedChars.length === 0}
                  data-testid="next-pick-place-btn"
                  className="rounded-lg bg-[#e5a946] px-4 py-1.5 text-xs font-bold text-[#172126] shadow hover:bg-[#f2ba5c] disabled:opacity-45"
                >
                  Next: Pick a Place →
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Step 2 Floating Place Picker Drawer (Non-Occluding so Map Can Be Clicked!) ── */}
      {wizardStep === 'place' && (
        <div className="pointer-events-auto absolute left-3 top-20 z-30 w-[304px] max-w-[calc(100vw-24px)] rounded-2xl border border-[#f6b94d]/45 bg-[#18252c]/92 p-3.5 text-[#f6f1e3] shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#e5a946] text-[11px] font-bold text-[#172126]">
                2
              </span>
              <h3 className="text-xs font-bold text-[#ffe29e] truncate">
                Pick a Place for {pendingSpec.pronunciatio} {pendingSpec.name || defaultExplorerName}
              </h3>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onChangeWizardStep('character')}
                className="rounded px-1.5 py-0.5 text-[10.5px] text-[#cbbfa8] hover:bg-[#263a43] hover:text-white"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={() => onChangeWizardStep('closed')}
                className="rounded px-1.5 py-0.5 text-xs text-[#cbbfa8] hover:text-white"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="mb-2.5 rounded-lg border border-[#4cb8a8]/35 bg-[#1f343c]/90 px-2.5 py-1.5 text-[11px] text-[#d9f3ed]">
            ✨ <strong>Click anywhere on the 3D map</strong> to drop right there — or choose a landmark below:
          </div>

          <div className="max-h-[250px] overflow-y-auto space-y-1 pr-1 mb-2.5">
            {dropPlaces.map((pl) => {
              const isSelected = selectedPlace?.id === pl.id
              return (
                <button
                  key={pl.id}
                  type="button"
                  data-testid={`drop-place-${pl.id}`}
                  onClick={() => onPreviewPlace(pl)}
                  onDoubleClick={() =>
                    void onConfirmDropAtPlace(
                      {
                        ...pendingSpec,
                        name: pendingSpec.name.trim() || defaultExplorerName,
                      },
                      { x: pl.x, z: pl.z, yawRad: pl.yawRad, label: pl.shortName },
                      buildNewSimCharFormIfNeeded(),
                    )
                  }
                  className={`w-full text-left rounded-xl border px-2.5 py-1.5 transition ${
                    isSelected
                      ? 'border-[#e5a946] bg-[#28404b]'
                      : 'border-[#e6dfd0]/12 bg-[#142026]/85 hover:bg-[#1e3038]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11.5px] font-semibold text-[#faf4e4] truncate">
                      {pl.icon} {pl.shortName}
                    </span>
                    <span className="text-[10px] text-[#9de0d3] shrink-0">
                      {Math.round(pl.y)}m
                    </span>
                  </div>
                  <div className="text-[10px] text-[#b9ae98] truncate">{pl.description}</div>
                </button>
              )
            })}
          </div>

          {dropError && (
            <div className="mb-2 rounded-lg border border-red-400/40 bg-red-950/60 px-2.5 py-1.5 text-[11px] text-red-200">
              {dropError}
            </div>
          )}

          {selectedPlace && (
            <button
              type="button"
              disabled={dropSubmitting}
              data-testid="confirm-drop-place-btn"
              onClick={() =>
                void onConfirmDropAtPlace(
                  {
                    ...pendingSpec,
                    name: pendingSpec.name.trim() || defaultExplorerName,
                  },
                  {
                    x: selectedPlace.x,
                    z: selectedPlace.z,
                    yawRad: selectedPlace.yawRad,
                    label: selectedPlace.shortName,
                  },
                  buildNewSimCharFormIfNeeded(),
                )
              }
              className="w-full rounded-xl bg-[#e5a946] py-2 px-3 text-xs font-bold text-[#162025] shadow-lg transition hover:bg-[#f2ba5c] disabled:opacity-50"
            >
              {dropSubmitting
                ? 'Dropping Character…'
                : `🪂 Drop at ${selectedPlace.shortName} & Control`}
            </button>
          )}
        </div>
      )}

      {/* ── Bottom-Center Controls Hint Pill When Controlling Player ── */}
      {wizardStep === 'closed' && activePlayer && isControlling && (
        <div
          data-testid="player-controls-hint"
          className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-20 rounded-full border border-[#e6dfd0]/25 bg-[#152228]/85 px-3.5 py-1 text-[10.5px] font-medium text-[#e9e2d2] shadow-lg backdrop-blur-md whitespace-nowrap"
        >
          <span className="text-[#ffe29e] font-bold">[WASD / Arrows]</span> Walk •{' '}
          <span className="text-[#ffe29e] font-bold">[Shift]</span> Run •{' '}
          <span className="text-[#ffe29e] font-bold">[Space]</span> Hop •{' '}
          <span className="text-[#8fd4c8] font-bold">[Click Map]</span> Walk To •{' '}
          <span className="opacity-80">Drag/Scroll Camera</span>
        </div>
      )}
    </>
  )
}

export default DropCharacterOverlay
