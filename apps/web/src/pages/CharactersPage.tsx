import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Header from '../components/Header'
import { GhibliCharacterPortrait } from '../components/GhibliCharacterPortrait'
import { fetchCharacters, deleteCharacter, type Character } from '../api/characters'
import {
  inferPlayerStyleIndexFromText,
  resolvePlayerStudioProfile,
} from '../world_shared/playerProfileHelpers'

export default function CharactersPage() {
  const [characters, setCharacters] = useState<Character[]>([])
  const [loading, setLoading] = useState(true)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const load = async () => {
    try {
      const res = await fetchCharacters()
      setCharacters(res.characters)
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const handleDelete = async (char: Character) => {
    if (char.status === 'in_simulation') return
    setDeleteError(null)
    try {
      await deleteCharacter(char.id)
      await load()
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete')
    }
  }

  return (
    <div className="retro-page">
      <Header />
      <main className="retro-main">
        <div className="flex items-center justify-between mb-6">
          <h2 className="retro-title">My Characters</h2>
          <Link
            to="/characters/new"
            className="retro-button retro-button-primary"
          >
            Create character
          </Link>
        </div>

        {deleteError && (
          <div className="retro-panel mb-4 p-3 text-sm text-red-600">
            {deleteError}
          </div>
        )}

        {loading ? (
          <p className="text-gray-500">Loading…</p>
        ) : characters.length === 0 ? (
          <div className="retro-panel retro-empty-state p-8">
            No characters yet.{' '}
            <Link to="/characters/new" className="retro-link">
              Create your first character
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {characters.map((char) => {
              const bioText = [
                char.traits,
                char.backstory,
                char.currently,
                char.lifestyle,
                char.living_area,
                char.daily_plan,
              ]
                .filter(Boolean)
                .join(' ')
              const styleIndex = inferPlayerStyleIndexFromText(`${char.name} ${bioText}`, 1)
              const studioProfile = resolvePlayerStudioProfile({
                name: char.name,
                pronunciatio: '🧭',
                styleIndex,
                age: char.age,
                traits: char.traits,
                currently: char.currently,
              })
              return (
                <div key={char.id} className="retro-panel p-5">
                  <div className="flex items-start gap-3.5 mb-2">
                    <GhibliCharacterPortrait
                      studioSpec={studioProfile.studioSpec}
                      name={char.name}
                      size={60}
                      rounded="xl"
                      data-testid={`character-portrait-${char.id}`}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-gray-900 truncate">{char.name}</h3>
                      <p className="text-xs text-teal-800 font-medium truncate">
                        {studioProfile.preset.attireTag} · {studioProfile.preset.headgearTag}
                      </p>
                      {char.age !== null && (
                        <p className="text-sm text-gray-500">Age: {char.age}</p>
                      )}
                      <p className="text-sm text-gray-500 mt-1">
                        Status:{' '}
                        <span
                          className={
                            char.status === 'in_simulation'
                              ? 'text-green-600 font-medium'
                              : 'text-gray-600'
                          }
                        >
                          {char.status === 'in_simulation' ? 'In simulation' : 'Available'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 mt-3">
                    <Link
                      to={`/map3d?characterId=${char.id}&drop=1`}
                      className="text-sm retro-link font-semibold"
                    >
                      Drop to Map
                    </Link>
                    {char.status === 'in_simulation' ? (
                      <span
                        className="text-sm text-gray-400 cursor-not-allowed"
                        title="Character is in a simulation and cannot be edited"
                      >
                        Edit
                      </span>
                    ) : (
                      <Link
                        to={`/characters/${char.id}/edit`}
                        className="text-sm retro-link"
                      >
                        Edit
                      </Link>
                    )}
                    {char.status === 'in_simulation' ? (
                      <span
                        className="text-sm text-gray-400 cursor-not-allowed"
                        title="Character is in a simulation"
                      >
                        Delete
                      </span>
                    ) : (
                      <button
                        onClick={() => void handleDelete(char)}
                        className="text-sm text-red-600 underline"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}
