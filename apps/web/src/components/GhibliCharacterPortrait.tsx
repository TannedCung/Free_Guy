import { memo, useId } from 'react'
import type { GhibliCharacterSpec } from '../world3d_nahang/character_studio/CharacterStudioContracts'
import {
  inferPlayerStyleIndexFromText,
  resolvePlayerStudioProfile,
} from '../world_shared/playerProfileHelpers'

export interface GhibliCharacterPortraitProps {
  /** Direct Character Studio spec (used inside DropCharacterOverlay presets & active HUD) */
  studioSpec?: GhibliCharacterSpec
  /** Character name (used for accessible label and fallback archetype inference) */
  name?: string
  /** Optional bio/traits/currently text for deterministic archetype inference */
  bioText?: string
  /** Optional age for age-appropriate hair/expression inference */
  age?: number | null
  /** Optional explicit preset styleIndex (0..13) */
  styleIndex?: number
  /** Rendered diameter in CSS pixels */
  size?: number
  /** Optional rounded shape style */
  rounded?: 'full' | 'xl' | 'lg'
  /** Optional extra CSS classes */
  className?: string
  /** Optional test ID */
  'data-testid'?: string
}

function resolvePortraitSpec(props: GhibliCharacterPortraitProps): GhibliCharacterSpec {
  if (props.studioSpec) return props.studioSpec
  const text = [props.name, props.bioText].filter(Boolean).join(' ')
  const inferredStyle =
    props.styleIndex !== undefined
      ? props.styleIndex
      : inferPlayerStyleIndexFromText(text || 'Na Hang Explorer', 1)
  const resolved = resolvePlayerStudioProfile({
    name: props.name || 'Na Hang Villager',
    pronunciatio: '🧭',
    styleIndex: inferredStyle,
    age: props.age ?? undefined,
    traits: props.bioText,
  })
  return resolved.studioSpec
}

/**
 * Hand-crafted Studio Ghibli / Kazuo Oga Na Hang Tày–Dao SVG portrait card.
 * Mirrors the character's 3D `GhibliCharacterSpec` (attire, headgear, hair, face, eyewear,
 * jewelry, and warm valley lighting) without external network images.
 */
export const GhibliCharacterPortrait = memo(function GhibliCharacterPortrait(
  props: GhibliCharacterPortraitProps,
) {
  const { size = 48, rounded = 'xl', className = '', name } = props
  const spec = resolvePortraitSpec(props)
  const uid = useId().replace(/:/g, '')

  const skin = spec.face.skinTone || '#e8c4a6'
  const blush = spec.face.blushColor || '#e29482'
  const iris = spec.face.irisColor || '#2f2119'
  const hair =
    spec.hairStyle === 'elder_silver_bun' && spec.hairColor === '#201e24'
      ? '#b8bcc4'
      : spec.hairColor || '#1f1d24'
  const primary = spec.attire.primaryColor || '#304970'
  const secondary = spec.attire.secondaryColor || '#b84b36'
  const accent = spec.attire.accentColor || '#e2b54d'
  const headgearColor = spec.headgearColor || primary

  const style = spec.attire.style
  const hg = spec.headgear
  const hairStyle = spec.hairStyle
  const expr = spec.face.expression
  const glasses = spec.face.glasses ?? 'none'
  const earrings = spec.face.earrings ?? 'none'
  const facialHair = spec.face.facialHair ?? 'none'

  const isTayIndigo =
    style === 'tay_cham_indigo_tunic' || style === 'shan_tea_harvester_tunic'
  const isRedDao = style === 'dao_do_ceremonial_tunic'
  const isRitualRobe = style === 'dao_shaman_ritual_robe'
  const isEvnHiVis = style === 'evn_inspector_vest' || style === 'hv_grid_coveralls'
  const isSkipper = style === 'skipper_life_vest'
  const isApron = style === 'barista_linen_apron'
  const isSchoolScarf = style === 'school_scarf_uniform'

  const radiusClass =
    rounded === 'full' ? 'rounded-full' : rounded === 'lg' ? 'rounded-lg' : 'rounded-xl'

  const mouthPath =
    expr === 'cheerful'
      ? 'M55 77 Q64 84 73 77'
      : expr === 'focused'
        ? 'M58 78 Q64 78.5 70 78'
        : expr === 'serene'
          ? 'M57 77.5 Q64 81 71 77.5'
          : 'M56 77 Q64 82.5 72 77'

  return (
    <span
      className={`inline-flex shrink-0 overflow-hidden border border-[#f6d99a]/45 shadow-sm bg-[#e6f0e9] ${radiusClass} ${className}`}
      style={{ width: size, height: size }}
      data-testid={props['data-testid']}
      role="img"
      aria-label={name ? `Portrait of ${name}` : 'Na Hang character portrait'}
    >
      <svg
        viewBox="0 0 128 128"
        width={size}
        height={size}
        xmlns="http://www.w3.org/2000/svg"
        className="block w-full h-full"
      >
        <defs>
          <linearGradient id={`sky_${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9fd4cf" />
            <stop offset="56%" stopColor="#d9ebd9" />
            <stop offset="100%" stopColor="#f5e6c4" />
          </linearGradient>
          <radialGradient id={`skinGrad_${uid}`} cx="42%" cy="34%" r="68%">
            <stop offset="0%" stopColor={skin} />
            <stop offset="78%" stopColor={skin} />
            <stop offset="100%" stopColor="#cf9574" />
          </radialGradient>
          <radialGradient id={`sunHalo_${uid}`} cx="78%" cy="22%" r="48%">
            <stop offset="0%" stopColor="#fff8df" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#fff8df" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Painted Kazuo Oga Na Hang karst & sky backdrop */}
        <rect width="128" height="128" fill={`url(#sky_${uid})`} />
        <circle cx="96" cy="28" r="32" fill={`url(#sunHalo_${uid})`} />
        {/* Soft distant Na Hang limestone karst peaks */}
        <path
          d="M-4 94 Q16 58 34 74 Q50 48 70 72 Q90 54 110 70 Q122 62 132 76 L132 128 L-4 128 Z"
          fill="#6d9c8e"
          opacity="0.52"
        />
        <path
          d="M-4 104 Q24 76 48 92 Q76 74 102 90 Q118 82 132 94 L132 128 L-4 128 Z"
          fill="#4b7b6c"
          opacity="0.45"
        />

        {/* Back hair volume behind neck & shoulders */}
        {(hairStyle === 'tay_chignon_bun' || hairStyle === 'elder_silver_bun') && (
          <g>
            <circle cx="64" cy="40" r="18" fill={hair} />
            <path d="M52 30 Q64 24 76 30" stroke={accent} strokeWidth="2.8" fill="none" />
          </g>
        )}
        {hairStyle === 'long_indigo_braid' && (
          <path
            d="M40 58 Q36 92 42 120 L86 120 Q92 92 88 58 Z"
            fill={hair}
          />
        )}
        {hairStyle === 'braided_pigtails' && (
          <g fill={hair}>
            <ellipse cx="35" cy="84" rx="7.5" ry="18" transform="rotate(10 35 84)" />
            <ellipse cx="93" cy="84" rx="7.5" ry="18" transform="rotate(-10 93 84)" />
            <circle cx="33" cy="96" r="3.4" fill={accent} />
            <circle cx="95" cy="96" r="3.4" fill={accent} />
          </g>
        )}
        {hairStyle === 'wavy_bob' && (
          <path
            d="M36 56 Q31 80 40 94 L88 94 Q97 80 92 56 Z"
            fill={hair}
          />
        )}

        {/* Back brim of Nón lá / Sun hat (behind head) */}
        {hg === 'non_la_conical' && (
          <ellipse cx="64" cy="44" rx="54" ry="16" fill="#bfa166" />
        )}
        {hg === 'canvas_sun_hat' && (
          <ellipse cx="64" cy="44" rx="44" ry="13" fill={headgearColor} opacity="0.92" />
        )}

        {/* Shoulders & vernacular attire */}
        <path
          d="M18 128 C20 100 38 89 64 89 C90 89 108 100 110 128 Z"
          fill={primary}
        />
        {/* Sunlit Miyazaki cloth shoulder rim highlight */}
        <path
          d="M22 114 C28 98 44 91 64 91 C84 91 100 98 106 114"
          fill="none"
          stroke="#fff3d4"
          strokeOpacity="0.28"
          strokeWidth="2.5"
        />

        {/* Attire-specific cultural details */}
        {isTayIndigo && (
          <g>
            {/* Asymmetric Áo năm thân diagonal placket & brass buttons */}
            <path d="M64 92 Q78 102 88 128" stroke="#1e2e4a" strokeWidth="2.2" fill="none" />
            <circle cx="71" cy="98" r="2.1" fill="#e5be5c" />
            <circle cx="77" cy="107" r="2.1" fill="#e5be5c" />
            <circle cx="82" cy="117" r="2.1" fill="#e5be5c" />
            {/* Silver Kiềng cổ crescent torque */}
            <path
              d="M47 93 Q64 106 81 93"
              stroke="#e8edf4"
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
            />
          </g>
        )}

        {isRedDao && (
          <g>
            {/* Scarlet cross-stitch lapels + fluffy red wool pom-poms */}
            <path d="M51 92 L58 128 M77 92 L70 128" stroke="#c82824" strokeWidth="5.5" />
            <path d="M51 92 L58 128 M77 92 L70 128" stroke="#f5ebd6" strokeWidth="1.4" strokeDasharray="3 3" />
            {[-18, -11, -4, 4, 11, 18].map((dx, i) => (
              <circle
                key={i}
                cx={64 + dx}
                cy={95 + Math.abs(dx) * 0.28}
                r="4.2"
                fill="#d62624"
              />
            ))}
            <rect x="60" y="108" width="8" height="7" rx="1.2" fill="#e4eaf2" />
            <rect x="60" y="118" width="8" height="7" rx="1.2" fill="#e4eaf2" />
          </g>
        )}

        {isRitualRobe && (
          <g>
            <path d="M46 92 L64 114 L82 92" stroke="#e4b74b" strokeWidth="4" fill="none" />
            <circle cx="64" cy="118" r="6" fill="#c9362c" stroke="#f0c85c" strokeWidth="1.6" />
          </g>
        )}

        {isEvnHiVis && (
          <g>
            <path d="M40 94 L40 128 M88 94 L88 128" stroke="#f4d862" strokeWidth="4.2" />
            <path d="M42 114 L86 114" stroke="#f4d862" strokeWidth="3.2" />
          </g>
        )}

        {isSkipper && (
          <g>
            <path d="M36 96 L52 96 L52 128 L34 128 Z" fill={secondary} />
            <path d="M76 96 L92 96 L94 128 L76 128 Z" fill={secondary} />
            <line x1="36" y1="114" x2="92" y2="114" stroke="#252c36" strokeWidth="3" />
          </g>
        )}

        {isApron && (
          <g>
            <path d="M44 96 L84 96 L88 128 L40 128 Z" fill={secondary} />
            <line x1="48" y1="90" x2="48" y2="100" stroke={secondary} strokeWidth="3" />
            <line x1="80" y1="90" x2="80" y2="100" stroke={secondary} strokeWidth="3" />
          </g>
        )}

        {isSchoolScarf && (
          <polygon points="48,92 80,92 64,113" fill="#d4322a" />
        )}

        {/* Neck & warm collar shadow */}
        <rect x="56" y="79" width="16" height="17" rx="6" fill={`url(#skinGrad_${uid})`} />
        <ellipse cx="64" cy="86" rx="8.5" ry="4" fill="#c58768" opacity="0.34" />

        {/* Ears & optional silver earrings */}
        <ellipse cx="40" cy="64" rx="4.4" ry="6.2" fill={skin} />
        <ellipse cx="88" cy="64" rx="4.4" ry="6.2" fill={skin} />
        {earrings !== 'none' && (
          <g stroke="#e4eaf2" strokeWidth="1.8" fill="none">
            <circle cx="39.5" cy="72" r="3.1" />
            <circle cx="88.5" cy="72" r="3.1" />
          </g>
        )}

        {/* Sculpted Ghibli head & cheeks */}
        <path
          d="M41 56 C41 37 51 31 64 31 C77 31 87 37 87 56 C87 72 77 86 64 87 C51 86 41 72 41 56 Z"
          fill={`url(#skinGrad_${uid})`}
        />

        {/* Rosy Miyazaki cheek blush ovals */}
        <ellipse cx="49" cy="69" rx="6.2" ry="3.2" fill={blush} opacity="0.45" />
        <ellipse cx="79" cy="69" rx="6.2" ry="3.2" fill={blush} opacity="0.45" />

        {/* Expressive Studio Ghibli eyes (+18% scale with dark upper lash arcs & twin catchlights) */}
        <g>
          {/* Left eye */}
          <ellipse cx="53.5" cy="61.5" rx="5.2" ry="4.8" fill="#fbf7ef" />
          <circle cx="54" cy="61.8" r="3.6" fill={iris} />
          <circle cx="54" cy="62" r="2.0" fill="#181214" />
          <circle cx="55.3" cy="60.2" r="1.35" fill="#ffffff" />
          <circle cx="52.6" cy="63.3" r="0.7" fill="#ffffff" />
          <path
            d="M47.8 60.2 Q53.5 55.2 59.2 60.2"
            stroke="#1b1414"
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
          />

          {/* Right eye */}
          <ellipse cx="74.5" cy="61.5" rx="5.2" ry="4.8" fill="#fbf7ef" />
          <circle cx="74" cy="61.8" r="3.6" fill={iris} />
          <circle cx="74" cy="62" r="2.0" fill="#181214" />
          <circle cx="75.3" cy="60.2" r="1.35" fill="#ffffff" />
          <circle cx="72.6" cy="63.3" r="0.7" fill="#ffffff" />
          <path
            d="M68.8 60.2 Q74.5 55.2 80.2 60.2"
            stroke="#1b1414"
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
          />

          {/* Soft eyebrows */}
          <path d="M48.5 53.5 Q53.5 51.5 58.5 53.5" stroke={hair} strokeWidth="1.7" strokeLinecap="round" fill="none" />
          <path d="M69.5 53.5 Q74.5 51.5 79.5 53.5" stroke={hair} strokeWidth="1.7" strokeLinecap="round" fill="none" />
        </g>

        {/* Delicate Ghibli nose shadow & expressive lips */}
        <path d="M63.5 65.5 Q62.5 69.5 65 70.5" stroke="#b97d5e" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        <path d={mouthPath} stroke="#a65246" strokeWidth="2.0" strokeLinecap="round" fill="none" />

        {/* Optional elder mustache / wispy beard */}
        {facialHair !== 'none' && (
          <g fill={hair} opacity="0.9">
            <path d="M55 75 Q64 72 73 75 Q68 78 64 76.5 Q60 78 55 75 Z" />
            {facialHair === 'wispy_beard' && (
              <path d="M58 84 Q64 95 70 84 Q64 87 58 84 Z" />
            )}
          </g>
        )}

        {/* Crisp wire glasses (unobstructed eyes + subtle upper specular arc) */}
        {glasses !== 'none' && (
          <g>
            <circle
              cx="53.5"
              cy="61.5"
              r="7.6"
              fill="none"
              stroke={glasses === 'safety_clear' ? '#3d4654' : '#5b4636'}
              strokeWidth="1.6"
            />
            <circle
              cx="74.5"
              cy="61.5"
              r="7.6"
              fill="none"
              stroke={glasses === 'safety_clear' ? '#3d4654' : '#5b4636'}
              strokeWidth="1.6"
            />
            <path d="M61 61.5 Q64 59.5 67 61.5" stroke="#4a403a" strokeWidth="1.5" fill="none" />
            <path d="M49 57 Q51.5 55.5 54 56" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" opacity="0.85" fill="none" />
            <path d="M70 57 Q72.5 55.5 75 56" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" opacity="0.85" fill="none" />
          </g>
        )}

        {/* Layered Studio Ghibli face-framing bangs & side-locks */}
        {hairStyle !== 'dao_shaved_forehead' && (
          <g fill={hair}>
            {/* Upper crown hair */}
            <path d="M39 56 C38 33 50 26 64 26 C78 26 90 33 89 56 C86 46 80 41 64 41 C48 41 42 46 39 56 Z" />
            {/* Layered parted bangs & side-locks framing temples */}
            <path d="M41 44 C46 47 52 50 56 44 C51 53 45 56 40 68 C38 58 38 49 41 44 Z" />
            <path d="M87 44 C82 47 76 50 72 44 C77 53 83 56 88 68 C90 58 90 49 87 44 Z" />
            <path d="M55 38 Q61 48 64 51 Q67 46 72 38 Z" />
          </g>
        )}

        {/* Vernacular Headgear */}
        {hg === 'non_la_conical' && (
          <g>
            <path d="M10 44 L64 11 L118 44 Q64 52 10 44 Z" fill={headgearColor || '#dbc48c'} />
            <path d="M22 43 Q64 49 106 43" stroke="#9e7b44" strokeWidth="1.2" fill="none" opacity="0.6" />
            <path d="M35 35 Q64 40 93 35" stroke="#9e7b44" strokeWidth="1.1" fill="none" opacity="0.55" />
            <path d="M48 26 Q64 29 80 26" stroke="#9e7b44" strokeWidth="1.0" fill="none" opacity="0.5" />
            {/* Crimson chin ribbon */}
            <path d="M41 56 Q44 82 64 89 Q84 82 87 56" stroke="#c8433b" strokeWidth="1.6" fill="none" opacity="0.85" />
          </g>
        )}

        {hg === 'khan_cham_tay' && (
          <g>
            {/* Folded Tày indigo Khăn chàm seated cleanly across upper forehead */}
            <path
              d="M36 48 C36 27 49 20 64 20 C79 20 92 27 92 48 C83 43 74 41 64 41 C54 41 45 43 36 48 Z"
              fill={headgearColor || '#334d75'}
            />
            <path
              d="M38 45 Q64 36 90 45"
              stroke="#5c7da8"
              strokeWidth="3.5"
              strokeLinecap="round"
              fill="none"
            />
            <path d="M88 45 Q95 58 92 74 Q88 68 86 52 Z" fill={headgearColor || '#334d75'} />
          </g>
        )}

        {hg === 'khan_do_dao_turban' && (
          <g>
            {/* Wide folded scarlet Red Dao turban + woven black-white inner arch band */}
            <path
              d="M28 45 C26 24 44 16 64 16 C84 16 102 24 100 45 C89 41 77 39 64 39 C51 39 39 41 28 45 Z"
              fill="#c62624"
            />
            <path d="M38 43 Q64 35 90 43" stroke="#f4ecda" strokeWidth="4.5" fill="none" />
            <path d="M38 43 Q64 35 90 43" stroke="#222530" strokeWidth="2.5" strokeDasharray="4 4" fill="none" />
            <line x1="34" y1="45" x2="32" y2="66" stroke="#d42b28" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="94" y1="45" x2="96" y2="66" stroke="#d42b28" strokeWidth="3.2" strokeLinecap="round" />
          </g>
        )}

        {hg === 'dao_ritual_crown' && (
          <g>
            <path
              d="M38 45 L42 22 L53 31 L64 15 L75 31 L86 22 L90 45 Z"
              fill="#e4b94c"
              stroke="#242938"
              strokeWidth="1.6"
            />
            <circle cx="64" cy="31" r="4.2" fill="#c7352c" />
          </g>
        )}

        {hg === 'evn_hard_hat' && (
          <g>
            <path
              d="M36 47 C37 26 49 19 64 19 C79 19 91 26 92 47 Z"
              fill={headgearColor || '#efb83c'}
            />
            <rect x="33" y="44" width="62" height="5.5" rx="2.7" fill="#d99f28" />
            <rect x="59" y="21" width="10" height="23" rx="3" fill="#f7d06b" opacity="0.7" />
          </g>
        )}

        {hg === 'skipper_visored_cap' && (
          <g>
            <path d="M38 45 C40 27 50 22 64 22 C78 22 88 27 90 45 Z" fill="#2c4469" />
            <path d="M38 44 Q64 39 90 44" stroke="#e4b84c" strokeWidth="2.6" fill="none" />
            <ellipse cx="64" cy="46" rx="26" ry="4.2" fill="#1e2736" />
          </g>
        )}

        {hg === 'canvas_sun_hat' && (
          <g>
            <path d="M40 44 C42 27 52 22 64 22 C76 22 86 27 88 44 Z" fill={headgearColor || '#d4b378'} />
            <path d="M40 42 Q64 39 88 42" stroke="#b84b36" strokeWidth="3.2" fill="none" />
          </g>
        )}

        {/* Warm painterly inner vignette frame */}
        <rect
          x="1.5"
          y="1.5"
          width="125"
          height="125"
          rx={rounded === 'full' ? 62.5 : 18}
          fill="none"
          stroke="#fff6e0"
          strokeOpacity="0.45"
          strokeWidth="2.5"
        />
      </svg>
    </span>
  )
})

export default GhibliCharacterPortrait
