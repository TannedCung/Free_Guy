import { useEffect, useMemo, useState } from 'react'
import { fetchCharacters, type Character } from '../api/characters'
import type { Agent } from '../api/simulations'
import {
  DEFAULT_PLAYER_PRESETS,
  inferPlayerStyleIndexFromText,
  resolvePlayerStudioProfile,
  type DropPlaceOption,
  type PlayerCharacterSpec,
  type PlayerTelemetrySnapshot,
} from './PlayerController'

const EMOJI_CHOICES = ['🧭', '🪕', '🌺', '🍵', '🎨', '🛥️', '☕', '📋', '🪈', '🎐'] as const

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

function buildSpecFromSavedCharacter(
  ch: Character,
  fallbackStyleIndex = 6,
): PlayerCharacterSpec {
  const bioText = [
    ch.name,
    ch.traits,
    ch.backstory,
    ch.currently,
    ch.lifestyle,
    ch.living_area,
    ch.daily_plan,
  ]
    .filter(Boolean)
    .join(' ')
  const inferredStyle = inferPlayerStyleIndexFromText(bioText, fallbackStyleIndex)
  const matchedPreset = DEFAULT_PLAYER_PRESETS.find((p) => p.index === inferredStyle)
  return {
    characterId: ch.id,
    agentId: ch.name,
    name: ch.name,
    pronunciatio: matchedPreset?.icon ?? '🧭',
    styleIndex: inferredStyle,
    traits: ch.traits,
    currently: ch.currently || 'Exploring Na Hang Valley',
    age: ch.age,
    backstory: ch.backstory,
    lifestyle: ch.lifestyle,
    livingArea: ch.living_area,
    dailyPlan: ch.daily_plan,
    styleManuallyChosen: false,
  }
}

function dispatchPlayerEmoteKeyTap(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }))
  window.setTimeout(() => {
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'f', bubbles: true }))
  }, 90)
}

function StudioSwatchTrio({
  primaryHex,
  secondaryHex,
  trouserHex,
}: {
  primaryHex: string
  secondaryHex: string
  trouserHex: string
}) {
  return (
    <span className="inline-flex items-center -space-x-1 shrink-0" aria-hidden="true">
      <span
        className="h-3 w-3 rounded-full border border-white/45 shadow-sm"
        style={{ backgroundColor: primaryHex }}
      />
      <span
        className="h-3 w-3 rounded-full border border-white/40 shadow-sm"
        style={{ backgroundColor: secondaryHex }}
      />
      <span
        className="h-3 w-3 rounded-full border border-white/35 shadow-sm"
        style={{ backgroundColor: trouserHex }}
      />
    </span>
  )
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
            onChangePendingSpec(buildSpecFromSavedCharacter(match, 6))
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
            ...buildSpecFromSavedCharacter(first, pendingSpec.styleIndex),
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

  const pendingStudioProfile = useMemo(() => {
    const draftAge = ageStr ? parseInt(ageStr, 10) : pendingSpec.age
    return resolvePlayerStudioProfile({
      ...pendingSpec,
      age: typeof draftAge === 'number' && !Number.isNaN(draftAge) ? draftAge : pendingSpec.age,
      traits: tab === 'quick' && traits ? traits : pendingSpec.traits,
      currently: tab === 'quick' && currently ? currently : pendingSpec.currently,
    })
  }, [ageStr, currently, pendingSpec, tab, traits])

  const activeStudioProfile = useMemo(
    () => (activePlayer ? resolvePlayerStudioProfile(activePlayer) : null),
    [activePlayer],
  )

  const handleSelectSavedChar = (charId: number) => {
    setSelectedCharId(charId)
    const found = savedChars.find((c) => c.id === charId)
    if (!found) return
    onChangePendingSpec({
      ...pendingSpec,
      ...buildSpecFromSavedCharacter(found, pendingSpec.styleIndex),
    })
  }

  const handleSelectSimAgent = (agentId: string) => {
    setSelectedSimAgentId(agentId)
    const ag = simAgents?.find((a) => a.id === agentId)
    if (!ag) return
    const inferredStyle = inferPlayerStyleIndexFromText(
      `${ag.name} ${ag.innate ?? ''} ${ag.currently ?? ''}`,
      pendingSpec.styleIndex,
    )
    const matchedPreset = DEFAULT_PLAYER_PRESETS.find((p) => p.index === inferredStyle)
    onChangePendingSpec({
      ...pendingSpec,
      characterId: null,
      agentId: ag.id,
      name: ag.name,
      pronunciatio: ag.pronunciatio?.trim() || matchedPreset?.icon || '🧭',
      styleIndex: inferredStyle,
      traits: ag.innate ?? undefined,
      age: ag.age,
      currently: ag.currently || 'Exploring Na Hang Valley',
      styleManuallyChosen: false,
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
        age: chosen.age,
        backstory: chosen.backstory,
        lifestyle: chosen.lifestyle,
        livingArea: chosen.living_area,
        dailyPlan: chosen.daily_plan,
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
        age: ag.age,
        traits: ag.innate ?? pendingSpec.traits,
      })
    } else {
      const cleanName = pendingSpec.name.trim() || defaultExplorerName
      const parsedAge = ageStr ? parseInt(ageStr, 10) : undefined
      onChangePendingSpec({
        ...pendingSpec,
        characterId: null,
        agentId: cleanName,
        name: cleanName,
        age: parsedAge !== undefined && !Number.isNaN(parsedAge) ? parsedAge : undefined,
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
        <div className="pointer-events-auto absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full border border-[#f6b94d]/50 bg-[#18252c]/96 px-3 py-1.5 text-xs text-[#faf4e4] shadow-md ring-1 ring-inset ring-white/10">
          {activePlayer && activeStudioProfile ? (
            <>
              <StudioSwatchTrio
                primaryHex={activeStudioProfile.preset.accentHex}
                secondaryHex={activeStudioProfile.preset.secondaryHex}
                trouserHex={activeStudioProfile.preset.trouserHex}
              />
              <span className="flex items-center gap-1.5 font-bold text-[#ffe29e] pr-0.5">
                <span>{activePlayer.pronunciatio}</span>
                <span className="max-w-[128px] truncate">{activePlayer.name}</span>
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
              {isControlling && (
                <button
                  type="button"
                  onClick={dispatchPlayerEmoteKeyTap}
                  className={`hidden sm:inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-semibold transition ${
                    playerTelemetry?.activeEmote
                      ? 'bg-[#3b5d56] text-[#d9fff4] ring-1 ring-[#7fe3cf]/60'
                      : 'bg-[#263a43] text-[#f2e8d2] hover:bg-[#344f5b]'
                  }`}
                  title={`Press [F] — ${activeStudioProfile.emoteLabel} / Wave`}
                >
                  <span>👋</span>
                  <span className="text-[#ffe29e] font-bold">F</span>
                </button>
              )}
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
                title="Switch or customize character in Character Studio"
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

      {/* ── Step 1 Modal: Na Hang 7D Character Studio & Archetype Selector ── */}
      {wizardStep === 'character' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#0d161b]/72 p-4">
          <div className="w-full max-w-[492px] rounded-2xl border border-[#e6dfd0]/30 bg-[#1b2930]/95 p-4.5 text-[#f6f1e3] shadow-2xl">
            <div className="flex items-center justify-between mb-1 px-0.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#e5a946] text-xs font-bold text-[#172126]">
                  1
                </span>
                <h3 className="text-sm font-bold tracking-wide text-[#ffe29e]">
                  Character Studio — Choose Your Explorer
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onChangeWizardStep('closed')}
                className="text-base text-[#b9ae98] hover:text-white leading-none px-1"
              >
                ✕
              </button>
            </div>
            <p className="text-[11px] text-[#cbbfa8] mb-3 px-0.5">
              Step 1 of 2 — Craft a 32-joint Na Hang cultural archetype or drop your own character.
            </p>

            {/* Source Tabs */}
            <div className="flex gap-1.5 mb-3 rounded-xl bg-[#131e24] p-1 text-[11px]">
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

            <form onSubmit={handleProceedToPlaceStep} className="space-y-3">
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
                    <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                      {selectableSavedChars.map((ch) => {
                        const active = selectedCharId === ch.id
                        const resolved = resolvePlayerStudioProfile(buildSpecFromSavedCharacter(ch))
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
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 text-xs font-bold text-[#faf4e4] truncate">
                                <StudioSwatchTrio
                                  primaryHex={resolved.preset.accentHex}
                                  secondaryHex={resolved.preset.secondaryHex}
                                  trouserHex={resolved.preset.trouserHex}
                                />
                                <span className="truncate">{ch.name}</span>
                              </span>
                              <span className="flex items-center gap-1.5 shrink-0">
                                <span className="rounded bg-[#1b2c34] px-1.5 py-0.5 text-[9.5px] font-medium text-[#9de0d3]">
                                  {resolved.preset.icon} {resolved.preset.attireTag}
                                </span>
                                {ch.age !== null && (
                                  <span className="text-[10px] text-[#9fb2b8]">Age {ch.age}</span>
                                )}
                              </span>
                            </div>
                            {(ch.traits || ch.currently) && (
                              <div className="text-[10px] text-[#cbbfa8] truncate mt-0.5">
                                {ch.traits || ch.currently}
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
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                  {simAgents.map((ag) => {
                    const active = selectedSimAgentId === ag.id
                    const styleIdx = inferPlayerStyleIndexFromText(
                      `${ag.name} ${ag.innate ?? ''} ${ag.currently ?? ''}`,
                      6,
                    )
                    const resolved = resolvePlayerStudioProfile({
                      name: ag.name,
                      pronunciatio: ag.pronunciatio ?? '🧭',
                      styleIndex: styleIdx,
                      traits: ag.innate ?? undefined,
                      age: ag.age,
                    })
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
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#faf4e4] truncate">
                            {ag.pronunciatio ?? resolved.preset.icon} {ag.name}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded bg-[#1b2c34] px-1.5 py-0.5 text-[9.5px] text-[#9de0d3] shrink-0">
                            <StudioSwatchTrio
                              primaryHex={resolved.preset.accentHex}
                              secondaryHex={resolved.preset.secondaryHex}
                              trouserHex={resolved.preset.trouserHex}
                            />
                            <span>{resolved.preset.attireTag}</span>
                          </span>
                        </div>
                        {ag.currently && (
                          <div className="text-[10px] text-[#cbbfa8] truncate mt-0.5">
                            {ag.currently}
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}

              {tab === 'quick' && (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#cbbfa8] mb-1">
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
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#cbbfa8] mb-1">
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
                          placeholder="curious, musical, warm"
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

              {/* Emoji Badge & 7D Character Studio Cultural Archetype Cards */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#cbbfa8]">
                    7D Studio Archetype, Attire &amp; Held Prop
                  </label>
                  <span className="text-[10px] text-[#8fd4c8]">
                    {DEFAULT_PLAYER_PRESETS.length} Na Hang Styles
                  </span>
                </div>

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

                <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
                  {DEFAULT_PLAYER_PRESETS.map((st) => {
                    const selected = pendingStudioProfile.preset.index === st.index
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          onChangePendingSpec({
                            ...pendingSpec,
                            styleIndex: st.index,
                            pronunciatio: tab === 'quick' ? st.icon : pendingSpec.pronunciatio,
                            styleManuallyChosen: true,
                          })
                        }
                        className={`rounded-xl border px-2.5 py-1.5 text-left transition ${
                          selected
                            ? 'border-[#e5a946] bg-[#263c46] shadow-sm'
                            : 'border-[#e6dfd0]/15 bg-[#152127] hover:bg-[#1e2f37]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold text-[#faf4e4] truncate">
                            {st.icon} {st.label}
                          </span>
                          <StudioSwatchTrio
                            primaryHex={st.accentHex}
                            secondaryHex={st.secondaryHex}
                            trouserHex={st.trouserHex}
                          />
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <span className="rounded bg-[#1b2d35] px-1.5 py-0.2 text-[9px] font-medium text-[#d8efe9] truncate">
                            {st.attireTag}
                          </span>
                          <span className="rounded bg-[#1b2d35] px-1.5 py-0.2 text-[9px] text-[#cbbfa8] truncate">
                            {st.headgearTag}
                          </span>
                          <span className="rounded bg-[#22343d] px-1.5 py-0.2 text-[9px] text-[#ffe29e] truncate">
                            {st.propTag}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Active 7D Studio Rig Summary & Compact Controls Preview */}
              <div className="rounded-xl border border-[#e6dfd0]/15 bg-[#142026]/90 px-3 py-2 text-[10px] text-[#d8cfc0] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-[#faf4e4] truncate">
                    <StudioSwatchTrio
                      primaryHex={pendingStudioProfile.preset.accentHex}
                      secondaryHex={pendingStudioProfile.preset.secondaryHex}
                      trouserHex={pendingStudioProfile.preset.trouserHex}
                    />
                    <span className="truncate">
                      {pendingStudioProfile.preset.attireTag} ·{' '}
                      {pendingStudioProfile.preset.headgearTag} ·{' '}
                      {pendingStudioProfile.preset.propTag}
                    </span>
                  </span>
                  <span className="shrink-0 rounded bg-[#243942] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#9de0d3]">
                    [F] {pendingStudioProfile.emoteLabel}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] text-[#b8ae99]">
                  <span className="rounded border border-[#e6dfd0]/20 bg-[#1b2b33] px-1.5 py-0.2 font-semibold text-[#ffe29e]">
                    WASD / Click-to-Walk
                  </span>
                  <span className="rounded border border-[#e6dfd0]/20 bg-[#1b2b33] px-1.5 py-0.2 font-semibold text-[#ffe29e]">
                    Shift Sprint
                  </span>
                  <span className="rounded border border-[#e6dfd0]/20 bg-[#1b2b33] px-1.5 py-0.2 font-semibold text-[#8fd4c8]">
                    F Wave / Action
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-0.5">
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
        <div className="pointer-events-auto absolute left-3 top-20 z-30 w-[312px] max-w-[calc(100vw-24px)] rounded-2xl border border-[#f6b94d]/50 bg-[#18252c]/97 p-3.5 text-[#f6f1e3] shadow-lg ring-1 ring-inset ring-white/10">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#e5a946] text-[11px] font-bold text-[#172126]">
                2
              </span>
              <h3 className="text-xs font-bold text-[#ffe29e] truncate">
                Pick a Place for {pendingSpec.pronunciatio}{' '}
                {pendingSpec.name || defaultExplorerName}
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

          {/* Compact Selected Studio Outfit Badge */}
          <div className="mb-2 flex items-center justify-between gap-1.5 rounded-lg border border-[#e6dfd0]/15 bg-[#131f25]/90 px-2.5 py-1 text-[10px] text-[#cbbfa8]">
            <span className="flex items-center gap-1.5 truncate">
              <StudioSwatchTrio
                primaryHex={pendingStudioProfile.preset.accentHex}
                secondaryHex={pendingStudioProfile.preset.secondaryHex}
                trouserHex={pendingStudioProfile.preset.trouserHex}
              />
              <span className="font-semibold text-[#faf4e4] truncate">
                {pendingStudioProfile.preset.label}
              </span>
            </span>
            <span className="shrink-0 text-[#9de0d3]">{pendingStudioProfile.preset.propTag}</span>
          </div>

          <div className="mb-2.5 rounded-lg border border-[#4cb8a8]/35 bg-[#1f343c]/90 px-2.5 py-1.5 text-[11px] text-[#d9f3ed]">
            ✨ <strong>Click anywhere on the 3D map</strong> to drop right there — or choose a
            landmark below:
          </div>

          <div className="max-h-[242px] overflow-y-auto space-y-1 pr-1 mb-2.5">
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
          className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full border border-[#e6dfd0]/30 bg-[#152228]/96 px-3.5 py-1 text-[10.5px] font-medium text-[#e9e2d2] shadow-md ring-1 ring-inset ring-white/10 whitespace-nowrap"
        >
          <span>
            <span className="text-[#ffe29e] font-bold">[WASD / Click-to-Walk]</span> Move
          </span>
          <span className="opacity-45">•</span>
          <span className={playerTelemetry?.isRunning ? 'text-[#ffd075]' : ''}>
            <span className="text-[#ffe29e] font-bold">[Shift]</span> Sprint
          </span>
          <span className="opacity-45">•</span>
          <span>
            <span className="text-[#ffe29e] font-bold">[Space]</span> Hop
          </span>
          <span className="opacity-45">•</span>
          <span className={playerTelemetry?.activeEmote ? 'text-[#9de0d3]' : ''}>
            <span className="text-[#8fd4c8] font-bold">[F]</span>{' '}
            {activeStudioProfile?.emoteLabel ?? 'Wave / Action'}
          </span>
        </div>
      )}
    </>
  )
}

export default DropCharacterOverlay
