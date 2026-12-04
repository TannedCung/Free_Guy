/**
 * Na Hang Hydroelectric Dam & Tày Valley — Studio Ghibli × Tày Highland Musical Score
 * (`GhibliTayMusicScore.ts`)
 *
 * Strictly NON-SPATIAL stereo chamber score (`0` 3D `PannerNode`s — camera rotation NEVER pans BGM!).
 * Blends Joe Hisaishi-inspired pastoral harmony (`maj7`, `add9`, `6/9`, `IVmaj7#11` Lydian voicings)
 * with authentic Northern Vietnam Tày *Hát Then – Đàn Tính* heritage (*Hát Then* multi-formant highland
 * vocalise with `luyến láy` grace slurs, *Đàn Tính* hollow gourd lute, *Chùm Xóc Nhạc* ceremonial brass
 * jingle-rings & gourd pulse, and *Sáo Trúc* bamboo transverse flute), generous valley breathing rests
 * (`isResting = true`), smooth suite/mode crossfades, and dynamic spillway-cascade / monsoon-storm ducking.
 */
import type { DiurnalPresetId } from '../contracts'
import { resolveAssetUrl } from '../../config/env'
import type {
  AudioAssetBankApi,
  AudioFrameContext,
  NaHangMusicMode,
  NaHangMusicSuiteId,
  NonSpatialMusicModule,
  SharedAudioBuffers,
} from './audioContracts'

const SCHEDULE_AHEAD_SEC = 0.22
const MAX_PAST_EVENT_TOLERANCE_SEC = 0.035
const DIURNAL_FADE_OUT_SEC = 1.8
const DIURNAL_FADE_IN_SEC = 0.75
const MODE_SWITCH_FADE_OUT_SEC = 1.2
const MODE_SWITCH_FADE_IN_SEC = 0.55
const ASSET_HOTSWAP_CROSSFADE_SEC = 0.45
const ASSET_TRACK_TRIM_GAIN = 1.0
const ASSET_WAIT_GRACE_SEC = 2.0
const MAX_DUAL_DECK_OVERLAP_SEC = 4.2

interface BgmMovementSpec {
  readonly assetId: string
  readonly title: string
}

const SUITE_BGM_PLAYLISTS: Record<NaHangMusicSuiteId, ReadonlyArray<BgmMovementSpec>> = {
  signature_theme: [
    {
      assetId: 'bgm_nahang_signature_theme',
      title:
        'Legend of Sông Gâm & Đàn Tính — Na Hang Signature Theme (Đàn Tính, Sáo Trúc, Felt Piano & Strings)',
    },
  ],
  dawn: [
    {
      assetId: 'bgm_dawn_mist',
      title: 'Misty Gorge Awakening — I. F Lydian Dawn Suite (Sáo Trúc, Đàn Tính & Felt Piano)',
    },
    {
      assetId: 'bgm_dawn_bamboo_dew',
      title: 'Misty Gorge Awakening — II. Dew on Bamboo Groves (Celesta, Sáo Trúc & Đàn Tính)',
    },
  ],
  day: [
    {
      assetId: 'bgm_nahang_signature_theme',
      title:
        'Legend of Sông Gâm & Đàn Tính — Na Hang Signature Theme (Đàn Tính, Sáo Trúc, Felt Piano & Strings)',
    },
    {
      assetId: 'bgm_day_terraces',
      title: 'Sunlit Tày Terraces — I. Pastoral Stroll (G Lydian Piano & Đàn Tính)',
    },
    {
      assetId: 'bgm_day_river_breeze',
      title: 'Sunlit Tày Terraces — II. Sông Gâm Breeze (D6/9 Flute, Cello & Đàn Tính)',
    },
    {
      assetId: 'bgm_day_shan_tuyet_clouds',
      title: 'Sunlit Tày Terraces — III. Clouds Over Ancient Tea Trees (C Lydian & Đàn Tính)',
    },
  ],
  golden_sunset: [
    {
      assetId: 'bgm_sunset_hearth',
      title: 'Amber Dusk Over Sông Gâm — I. Hearthside Ballad (Solo Cello & Đàn Tính)',
    },
    {
      assetId: 'bgm_sunset_golden_boats',
      title: 'Amber Dusk Over Sông Gâm — II. Returning Sampans (Ab Lydian Cello & Gourd Lute)',
    },
  ],
  night: [
    {
      assetId: 'bgm_night_starlight',
      title: 'Starlit Valley Nocturne — I. Db Major 9 Lullaby (Felt Piano, Celesta & Đàn Tính)',
    },
    {
      assetId: 'bgm_night_firefly_cove',
      title: 'Starlit Valley Nocturne — II. Firefly Cove Lullaby (Celesta, Flute & Đàn Tính)',
    },
  ],
  hat_then_dan_tinh: [
    {
      assetId: 'bgm_hat_then_dan_tinh',
      title: 'Hát Then & Đàn Tính — I. Sacred Gourd Lute (Xóc Nhạc, Sáo Trúc & Strings)',
    },
    {
      assetId: 'bgm_hat_then_moon_dance',
      title: 'Hát Then & Đàn Tính — II. Highland Lantern Dance (F Major 9 & D Pentatonic)',
    },
    {
      assetId: 'bgm_hat_then_brocade_loom',
      title: 'Hát Then & Đàn Tính — III. Song of the Brocade Loom (D Pentatonic & G Add9)',
    },
  ],
}

// Pre-baked warm soft-saturation glottal transfer curve (evaluated once at module load — zero runtime GC)
const GLOTTAL_SOFT_SAT_CURVE: Float32Array<ArrayBuffer> = (() => {
  const samples = 257
  const curve = new Float32Array(new ArrayBuffer(samples * 4))
  const drive = 1.42
  const norm = Math.tanh(drive)
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1
    curve[i] = Math.tanh(x * drive) / norm
  }
  return curve
})()

// Fixed orchestral stereo stage seating (strictly StereoPannerNode — NEVER 3D HRTF PannerNode)
const STEREO_PAN = {
  feltPiano: -0.14,
  hatThenVoice: -0.04,
  saoTruc: 0.06,
  danTinh: 0.22,
  xocNhac: 0.25,
  stringsLeft: -0.32,
  stringsRight: 0.32, // Solo Cello & warm right-side chamber strings
  celesta: -0.26,
} as const

type InstrumentKind =
  | 'piano'
  | 'dan_tinh'
  | 'sao_truc'
  | 'hat_then_voice'
  | 'xoc_nhac'
  | 'cello'
  | 'strings'
  | 'celesta'

interface ScoreEvent {
  readonly timeSec: number
  readonly instrument: InstrumentKind
  readonly freqHz: number
  readonly durationSec: number
  readonly velocity: number
  readonly slideFromHz?: number
  readonly slideDurationSec?: number
  readonly stringSide?: -1 | 1
}

interface ChamberCueSpec {
  readonly id: string
  readonly title: string
  readonly durationSec: number
  readonly restAfterSec: number
  readonly events: ReadonlyArray<ScoreEvent>
}

interface DiurnalSuiteSpec {
  readonly id: NaHangMusicSuiteId
  readonly suiteTitle: string
  readonly restTitle: string
  readonly cues: ReadonlyArray<ChamberCueSpec>
}

interface ActiveVoiceHandle {
  endTime: number
  stopAt: (when: number) => void
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20)
}

// ============================================================================
// Pitch & Score Composition Helpers (Evaluated Once at Module Load — Zero Runtime GC)
// ============================================================================
const PITCH_CLASS_SEMITONES: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
}

const NOTE_HZ_CACHE = new Map<string, number>()

function noteHz(note: string): number {
  const cached = NOTE_HZ_CACHE.get(note)
  if (cached !== undefined) return cached
  const match = /^([A-G](?:#|b)?)(-?\d)$/.exec(note)
  if (!match) return 440
  const semi = PITCH_CLASS_SEMITONES[match[1]] ?? 9
  const octave = Number(match[2])
  const midi = (octave + 1) * 12 + semi
  const hz = 440 * Math.pow(2, (midi - 69) / 12)
  NOTE_HZ_CACHE.set(note, hz)
  return hz
}

function humanRubatoOffset(index: number, scaleSec = 0.009): number {
  return Math.sin(index * 1.73205 + 0.618) * scaleSec
}

function addRolledPianoChord(
  events: ScoreEvent[],
  beat: number,
  bpm: number,
  notes: ReadonlyArray<string>,
  durBeats: number,
  velocity: number,
  rollSec = 0.032,
  rubatoSec = 0,
): void {
  const beatSec = 60 / bpm
  const baseTime = Math.max(0, beat * beatSec + rubatoSec)
  const durSec = Math.max(0.25, durBeats * beatSec)
  const count = notes.length
  for (let i = 0; i < count; i++) {
    const isBass = i === 0
    const isTop = i === count - 1 && count > 2
    const voiceContour = isBass ? 0.96 : isTop ? 1.08 : 0.82
    events.push({
      timeSec: baseTime + i * rollSec,
      instrument: 'piano',
      freqHz: noteHz(notes[i]),
      durationSec: durSec,
      velocity: clamp(velocity * voiceContour, 0.1, 0.95),
    })
  }
}

type MelodyTuple = readonly [beat: number, note: string, durBeats: number, vel: number, ornamentOrSlurFrom?: string]

function addPianoLine(events: ScoreEvent[], bpm: number, notes: ReadonlyArray<MelodyTuple>): void {
  const beatSec = 60 / bpm
  for (let i = 0; i < notes.length; i++) {
    const [beat, note, durBeats, vel] = notes[i]
    events.push({
      timeSec: Math.max(0, beat * beatSec + humanRubatoOffset(i, 0.01)),
      instrument: 'piano',
      freqHz: noteHz(note),
      durationSec: Math.max(0.22, durBeats * beatSec),
      velocity: clamp(vel, 0.1, 0.95),
    })
  }
}

function addDanTinhPhrase(events: ScoreEvent[], bpm: number, notes: ReadonlyArray<MelodyTuple>): void {
  const beatSec = 60 / bpm
  for (let i = 0; i < notes.length; i++) {
    const [beat, note, durBeats, vel, graceFrom] = notes[i]
    events.push({
      timeSec: Math.max(0, beat * beatSec + humanRubatoOffset(i + 5, 0.008)),
      instrument: 'dan_tinh',
      freqHz: noteHz(note),
      durationSec: Math.max(0.2, durBeats * beatSec),
      velocity: clamp(vel, 0.12, 0.92),
      slideFromHz: graceFrom ? noteHz(graceFrom) : undefined,
      slideDurationSec: graceFrom ? 0.06 : undefined, // Authentic 60ms Tày pentatonic grace-note slide
    })
  }
}

function addSaoTrucPhrase(events: ScoreEvent[], bpm: number, notes: ReadonlyArray<MelodyTuple>): void {
  const beatSec = 60 / bpm
  for (let i = 0; i < notes.length; i++) {
    const [beat, note, durBeats, vel, slurFrom] = notes[i]
    events.push({
      timeSec: Math.max(0, beat * beatSec + humanRubatoOffset(i + 11, 0.011)),
      instrument: 'sao_truc',
      freqHz: noteHz(note),
      durationSec: Math.max(0.24, durBeats * beatSec),
      velocity: clamp(vel, 0.12, 0.92),
      slideFromHz: slurFrom ? noteHz(slurFrom) : undefined,
      slideDurationSec: slurFrom ? 0.044 : undefined,
    })
  }
}

function addCelloLine(events: ScoreEvent[], bpm: number, notes: ReadonlyArray<MelodyTuple>): void {
  const beatSec = 60 / bpm
  for (let i = 0; i < notes.length; i++) {
    const [beat, note, durBeats, vel, slurFrom] = notes[i]
    events.push({
      timeSec: Math.max(0, beat * beatSec + humanRubatoOffset(i + 17, 0.012)),
      instrument: 'cello',
      freqHz: noteHz(note),
      durationSec: Math.max(0.45, durBeats * beatSec),
      velocity: clamp(vel, 0.12, 0.9),
      slideFromHz: slurFrom ? noteHz(slurFrom) : undefined,
      slideDurationSec: slurFrom ? 0.055 : undefined,
    })
  }
}

function addStringsPad(
  events: ScoreEvent[],
  beat: number,
  bpm: number,
  leftNotes: ReadonlyArray<string>,
  rightNotes: ReadonlyArray<string>,
  durBeats: number,
  velocity: number,
): void {
  const beatSec = 60 / bpm
  const start = Math.max(0, beat * beatSec)
  const durSec = Math.max(0.8, durBeats * beatSec)
  for (let i = 0; i < leftNotes.length; i++) {
    events.push({
      timeSec: start + i * 0.018,
      instrument: 'strings',
      freqHz: noteHz(leftNotes[i]),
      durationSec: durSec,
      velocity: clamp(velocity, 0.08, 0.8),
      stringSide: -1,
    })
  }
  for (let i = 0; i < rightNotes.length; i++) {
    events.push({
      timeSec: start + i * 0.02,
      instrument: 'strings',
      freqHz: noteHz(rightNotes[i]),
      durationSec: durSec,
      velocity: clamp(velocity * 1.04, 0.08, 0.82),
      stringSide: 1,
    })
  }
}

function addCelestaDrops(events: ScoreEvent[], bpm: number, notes: ReadonlyArray<MelodyTuple>): void {
  const beatSec = 60 / bpm
  for (let i = 0; i < notes.length; i++) {
    const [beat, note, durBeats, vel] = notes[i]
    events.push({
      timeSec: Math.max(0, beat * beatSec + humanRubatoOffset(i + 23, 0.007)),
      instrument: 'celesta',
      freqHz: noteHz(note),
      durationSec: Math.max(0.6, durBeats * beatSec),
      velocity: clamp(vel, 0.1, 0.85),
    })
  }
}

function addHatThenVocalPhrase(events: ScoreEvent[], bpm: number, notes: ReadonlyArray<MelodyTuple>): void {
  const beatSec = 60 / bpm
  for (let i = 0; i < notes.length; i++) {
    const [beat, note, durBeats, vel, luyenLayFrom] = notes[i]
    events.push({
      timeSec: Math.max(0, beat * beatSec + humanRubatoOffset(i + 29, 0.012)),
      instrument: 'hat_then_voice',
      freqHz: noteHz(note),
      durationSec: Math.max(0.32, durBeats * beatSec),
      velocity: clamp(vel, 0.12, 0.88),
      slideFromHz: luyenLayFrom ? noteHz(luyenLayFrom) : undefined,
      slideDurationSec: luyenLayFrom ? 0.088 : undefined, // Expressive 88ms Tày `luyến láy` vocal grace slur
    })
  }
}

type XocNhacHitTuple = readonly [beat: number, vel: number, pulseHz?: number]

function addXocNhacPattern(events: ScoreEvent[], bpm: number, hits: ReadonlyArray<XocNhacHitTuple>): void {
  const beatSec = 60 / bpm
  for (let i = 0; i < hits.length; i++) {
    const [beat, vel, pulseHz] = hits[i]
    events.push({
      timeSec: Math.max(0, beat * beatSec + humanRubatoOffset(i + 37, 0.005)),
      instrument: 'xoc_nhac',
      freqHz: pulseHz ?? 185,
      durationSec: 0.12,
      velocity: clamp(vel, 0.08, 0.65),
    })
  }
}

function finalizeCue(
  id: string,
  title: string,
  durationSec: number,
  restAfterSec: number,
  events: ScoreEvent[],
): ChamberCueSpec {
  events.sort((a, b) => a.timeSec - b.timeSec)
  return { id, title, durationSec, restAfterSec, events }
}

// ============================================================================
// 4 Original Lyrical Diurnal Suites (Joe Hisaishi × Tày Pentatonic/Lydian)
// ============================================================================
function buildDawnSuite(): DiurnalSuiteSpec {
  const bpm = 66 // ~66 BPM, F Lydian / D Pentatonic

  // Cue 1A: 7 bars (28 beats = 25.45s + 2.35s mist ring = 27.8s), 14.2s valley breathing rest
  const evA: ScoreEvent[] = []
  addStringsPad(evA, 0, bpm, ['A3', 'C4', 'G4'], ['F2', 'C3', 'E4'], 4.0, 0.23)
  addRolledPianoChord(evA, 0.5, bpm, ['F2', 'C3', 'G3', 'A3', 'E4'], 3.5, 0.28, 0.04)
  addCelestaDrops(evA, bpm, [
    [0.0, 'C6', 2.4, 0.34],
    [1.0, 'G5', 2.2, 0.28],
    [2.0, 'A5', 2.2, 0.31],
    [3.0, 'B5', 2.6, 0.29], // F Lydian #11 morning mist shimmer
  ])

  addRolledPianoChord(evA, 4.0, bpm, ['F2', 'C3', 'A3', 'E4', 'G4'], 2.0, 0.3, 0.036)
  addRolledPianoChord(evA, 6.0, bpm, ['F2', 'D3', 'G3', 'B3', 'D4'], 2.0, 0.31, 0.036)
  addSaoTrucPhrase(evA, bpm, [
    [4.25, 'C5', 1.25, 0.5],
    [5.5, 'D5', 0.5, 0.46, 'C5'],
    [6.0, 'F5', 1.0, 0.56, 'D5'],
    [7.0, 'G5', 1.0, 0.6],
  ])

  addStringsPad(evA, 8.0, bpm, ['F3', 'C4', 'E4'], ['D2', 'A2', 'G3'], 4.0, 0.27)
  addRolledPianoChord(evA, 8.0, bpm, ['D2', 'A2', 'F3', 'C4', 'E4'], 3.8, 0.32, 0.038)
  addSaoTrucPhrase(evA, bpm, [
    [8.0, 'A5', 2.2, 0.65, 'G5'],
    [10.25, 'G5', 0.75, 0.48],
    [11.0, 'F5', 1.05, 0.44, 'G5'],
  ])
  // Tày Đàn Tính call-and-response answer across the misty gorge
  addDanTinhPhrase(evA, bpm, [
    [9.5, 'A3', 0.75, 0.44, 'G3'],
    [10.25, 'C4', 0.75, 0.4],
    [11.0, 'D4', 0.55, 0.46, 'C4'],
    [11.55, 'F4', 0.85, 0.38],
  ])

  addStringsPad(evA, 12.0, bpm, ['A3', 'C4', 'E4'], ['Bb1', 'F2', 'D3'], 4.0, 0.29)
  addRolledPianoChord(evA, 12.0, bpm, ['Bb1', 'F2', 'A3', 'C4', 'E4'], 2.0, 0.34, 0.036)
  addRolledPianoChord(evA, 14.0, bpm, ['A2', 'E3', 'G3', 'C4', 'E4'], 2.0, 0.32, 0.036)
  addSaoTrucPhrase(evA, bpm, [
    [12.25, 'D5', 0.75, 0.5],
    [13.0, 'F5', 1.0, 0.56],
    [14.0, 'A5', 1.0, 0.64, 'F5'],
    [15.0, 'C6', 1.0, 0.68, 'A5'],
  ])

  addRolledPianoChord(evA, 16.0, bpm, ['G2', 'D3', 'A3', 'B3', 'D4'], 2.0, 0.35, 0.035)
  addRolledPianoChord(evA, 18.0, bpm, ['C2', 'G2', 'F3', 'G3', 'C4'], 2.0, 0.33, 0.035)
  addSaoTrucPhrase(evA, bpm, [
    [16.0, 'B5', 1.5, 0.66, 'C6'],
    [17.5, 'A5', 0.5, 0.52],
    [18.0, 'G5', 1.8, 0.56, 'A5'],
  ])
  addDanTinhPhrase(evA, bpm, [
    [18.5, 'D4', 0.5, 0.42, 'C4'],
    [19.0, 'C4', 0.5, 0.38],
    [19.5, 'A3', 0.75, 0.4],
  ])

  addStringsPad(evA, 20.0, bpm, ['F3', 'A3', 'C4'], ['D2', 'A2', 'G3'], 4.0, 0.25)
  addRolledPianoChord(evA, 20.0, bpm, ['D2', 'A2', 'F3', 'G3', 'C4'], 2.0, 0.31, 0.038)
  addRolledPianoChord(evA, 22.0, bpm, ['C2', 'G2', 'D3', 'G3', 'A3'], 2.0, 0.3, 0.038)
  addDanTinhPhrase(evA, bpm, [
    [20.0, 'F4', 1.0, 0.48, 'D4'],
    [21.0, 'D4', 0.75, 0.44],
    [21.75, 'C4', 0.75, 0.42],
    [22.5, 'A3', 0.75, 0.45, 'G3'],
    [23.25, 'G3', 0.9, 0.38],
  ])
  addCelestaDrops(evA, bpm, [
    [21.0, 'A5', 2.2, 0.27],
    [23.0, 'G5', 2.2, 0.25],
  ])

  addStringsPad(evA, 24.0, bpm, ['A3', 'C4', 'D4'], ['F2', 'C3', 'G3'], 3.8, 0.23)
  addRolledPianoChord(evA, 24.0, bpm, ['F2', 'C3', 'G3', 'A3', 'D4', 'G4'], 4.2, 0.35, 0.044, 0.025)
  addSaoTrucPhrase(evA, bpm, [
    [24.2, 'F5', 1.3, 0.46, 'G5'],
    [25.5, 'G5', 0.6, 0.4],
    [26.1, 'A5', 2.1, 0.44, 'G5'],
  ])
  addCelestaDrops(evA, bpm, [
    [25.5, 'C6', 2.6, 0.29],
    [26.8, 'F6', 2.8, 0.23],
  ])

  // Cue 1B: Answering gourd lute, misty Hát Then vocalise & cello pedal over F Lydian mist (26.6s, rest 13.4s)
  const evB: ScoreEvent[] = []
  addStringsPad(evB, 0, bpm, ['A3', 'E4'], ['D2', 'A2', 'F3'], 4.0, 0.22)
  addRolledPianoChord(evB, 0, bpm, ['D2', 'A2', 'F3', 'C4', 'E4'], 3.8, 0.29, 0.04)
  addDanTinhPhrase(evB, bpm, [
    [0.5, 'D4', 1.0, 0.46, 'C4'],
    [1.5, 'F4', 1.0, 0.48],
    [2.5, 'G4', 0.75, 0.5, 'F4'],
    [3.25, 'A4', 1.0, 0.52],
  ])
  addXocNhacPattern(evB, bpm, [
    [0.5, 0.18, 185],
    [2.5, 0.15, 192],
    [4.5, 0.2, 185],
    [6.5, 0.15, 190],
  ])
  addCelestaDrops(evB, bpm, [
    [1.0, 'A5', 2.4, 0.28],
    [3.0, 'C6', 2.4, 0.26],
  ])

  addRolledPianoChord(evB, 4.0, bpm, ['F2', 'C3', 'A3', 'B3', 'E4', 'G4'], 3.8, 0.32, 0.04)
  addCelloLine(evB, bpm, [
    [4.0, 'F2', 4.0, 0.36],
    [8.0, 'Bb2', 4.0, 0.38, 'F2'],
    [12.0, 'A2', 2.0, 0.36],
    [14.0, 'D3', 2.0, 0.38, 'A2'],
  ])
  addDanTinhPhrase(evB, bpm, [
    [4.5, 'G4', 0.75, 0.46],
    [5.25, 'F4', 0.75, 0.42],
    [6.0, 'D4', 1.0, 0.45, 'C4'],
    [7.0, 'C4', 1.1, 0.4],
  ])
  // Distant morning Hát Then highland vocalise floating across the gorge mist before Sáo Trúc answers
  addHatThenVocalPhrase(evB, bpm, [
    [4.25, 'A4', 1.25, 0.44, 'G4'],
    [5.5, 'G4', 0.75, 0.4],
    [6.25, 'F4', 1.0, 0.42, 'G4'],
    [7.25, 'D4', 0.85, 0.38],
  ])

  addStringsPad(evB, 8.0, bpm, ['A3', 'C4', 'E4'], ['Bb2', 'F3'], 4.0, 0.26)
  addRolledPianoChord(evB, 8.0, bpm, ['Bb1', 'F2', 'A3', 'C4', 'D4', 'E4'], 3.8, 0.33, 0.038)
  addSaoTrucPhrase(evB, bpm, [
    [8.25, 'F5', 1.25, 0.52],
    [9.5, 'G5', 0.5, 0.48],
    [10.0, 'A5', 1.25, 0.6, 'G5'],
    [11.25, 'B5', 0.85, 0.58, 'A5'],
  ])

  addRolledPianoChord(evB, 12.0, bpm, ['A2', 'E3', 'G3', 'C4', 'E4'], 2.0, 0.31, 0.036)
  addRolledPianoChord(evB, 14.0, bpm, ['D2', 'A2', 'F3', 'C4', 'E4'], 2.0, 0.32, 0.036)
  addSaoTrucPhrase(evB, bpm, [
    [12.0, 'C6', 1.5, 0.62, 'B5'],
    [13.5, 'A5', 0.5, 0.5],
    [14.0, 'F5', 1.8, 0.52, 'A5'],
  ])
  addDanTinhPhrase(evB, bpm, [
    [14.5, 'A3', 0.5, 0.4, 'G3'],
    [15.0, 'C4', 0.5, 0.42],
    [15.5, 'D4', 0.7, 0.44],
  ])
  addXocNhacPattern(evB, bpm, [
    [14.5, 0.17, 185],
    [20.5, 0.19, 185],
    [23.0, 0.15, 192],
  ])

  addRolledPianoChord(evB, 16.0, bpm, ['G2', 'D3', 'B3', 'D4', 'F4'], 2.0, 0.31, 0.036)
  addRolledPianoChord(evB, 18.0, bpm, ['C2', 'G2', 'F3', 'A3', 'D4'], 2.0, 0.31, 0.036)
  addPianoLine(evB, bpm, [
    [16.5, 'A5', 1.0, 0.48],
    [17.5, 'G5', 0.5, 0.44],
    [18.0, 'F5', 1.0, 0.46],
    [19.0, 'D5', 1.0, 0.42],
  ])
  addHatThenVocalPhrase(evB, bpm, [
    [16.0, 'D4', 1.0, 0.4, 'C4'],
    [17.0, 'F4', 1.0, 0.44],
    [18.0, 'A4', 1.25, 0.46, 'G4'],
    [19.25, 'G4', 0.75, 0.42],
    [20.0, 'F4', 2.4, 0.44, 'G4'],
  ])

  addStringsPad(evB, 20.0, bpm, ['G3', 'A3', 'C4'], ['F2', 'C3', 'D4'], 6.0, 0.24)
  addRolledPianoChord(evB, 20.0, bpm, ['F2', 'C3', 'G3', 'A3', 'E4'], 2.5, 0.33, 0.04)
  addRolledPianoChord(evB, 22.5, bpm, ['F2', 'C3', 'G3', 'A3', 'D4', 'C5'], 4.2, 0.34, 0.045, 0.02)
  addDanTinhPhrase(evB, bpm, [
    [20.5, 'C4', 0.75, 0.42],
    [21.25, 'D4', 0.75, 0.44, 'C4'],
    [22.0, 'A3', 1.0, 0.42],
    [23.0, 'F3', 2.4, 0.4],
  ])
  addCelestaDrops(evB, bpm, [
    [23.0, 'G5', 2.4, 0.26],
    [24.5, 'A5', 2.8, 0.24],
  ])

  return {
    id: 'dawn',
    suiteTitle: 'Mist Over Sông Gâm Gorge',
    restTitle: 'Mist Over Sông Gâm Gorge — Valley Breathing Rest',
    cues: [
      finalizeCue('dawn_1', 'Mist Over Sông Gâm Gorge — I. Dewdrops & Sáo Trúc', 27.8, 14.2, evA),
      finalizeCue('dawn_2', 'Mist Over Sông Gâm Gorge — II. Answering Đàn Tính & Hát Then', 26.6, 13.4, evB),
    ],
  }
}

function buildDaySuite(): DiurnalSuiteSpec {
  const bpm = 78 // ~78 BPM, G Major add9 / E Pentatonic

  // Cue 2A: 8 bars (32 beats = 24.62s + 2.58s cadence ring = 27.2s), 13.8s valley breathing rest
  const evA: ScoreEvent[] = []
  addRolledPianoChord(evA, 0, bpm, ['G2', 'D3', 'A3', 'B3', 'D4'], 3.8, 0.42, 0.03)
  addDanTinhPhrase(evA, bpm, [
    [0.0, 'G3', 0.55, 0.44],
    [0.5, 'D4', 0.55, 0.38],
    [1.0, 'E4', 0.55, 0.46, 'D4'],
    [1.5, 'B3', 0.55, 0.36],
    [2.0, 'A3', 0.55, 0.42],
    [2.5, 'D4', 0.55, 0.38],
    [3.0, 'B3', 0.95, 0.4],
  ])
  addPianoLine(evA, bpm, [
    [1.0, 'D5', 1.0, 0.62],
    [2.0, 'E5', 0.75, 0.6],
    [2.75, 'G5', 1.25, 0.66],
  ])

  addStringsPad(evA, 4.0, bpm, ['E4', 'G4'], ['C3', 'B3'], 4.0, 0.24)
  addRolledPianoChord(evA, 4.0, bpm, ['C2', 'G2', 'E3', 'B3', 'D4'], 3.8, 0.42, 0.03)
  addDanTinhPhrase(evA, bpm, [
    [4.0, 'G3', 0.55, 0.4],
    [4.5, 'D4', 0.55, 0.36],
    [5.0, 'E4', 0.85, 0.44],
    [6.0, 'G4', 0.85, 0.46, 'E4'],
    [7.0, 'D4', 0.95, 0.4],
  ])
  addPianoLine(evA, bpm, [
    [4.0, 'A5', 1.5, 0.68],
    [5.5, 'G5', 0.5, 0.56],
    [6.0, 'E5', 1.0, 0.6],
    [7.0, 'D5', 1.0, 0.55],
  ])

  addRolledPianoChord(evA, 8.0, bpm, ['E2', 'B2', 'G3', 'D4', 'F#4'], 3.8, 0.41, 0.03)
  addPianoLine(evA, bpm, [
    [8.0, 'B4', 1.0, 0.56],
    [9.0, 'D5', 1.0, 0.6],
    [10.0, 'E5', 2.0, 0.64],
  ])
  addDanTinhPhrase(evA, bpm, [
    [10.5, 'E4', 0.5, 0.52, 'D4'],
    [11.0, 'G4', 0.5, 0.54],
    [11.5, 'A4', 0.55, 0.58, 'G4'],
  ])

  addRolledPianoChord(evA, 12.0, bpm, ['D2', 'A2', 'F#3', 'B3', 'E4'], 3.8, 0.4, 0.032)
  addDanTinhPhrase(evA, bpm, [
    [12.0, 'B4', 1.0, 0.62, 'A4'],
    [13.0, 'A4', 0.5, 0.54],
    [13.5, 'G4', 0.5, 0.52],
    [14.0, 'E4', 1.0, 0.56, 'D4'],
    [15.0, 'D4', 1.0, 0.5],
  ])

  addStringsPad(evA, 16.0, bpm, ['B3', 'E4', 'G4'], ['C2', 'G2', 'D3'], 4.0, 0.32)
  addRolledPianoChord(evA, 16.0, bpm, ['C2', 'G2', 'B3', 'E4', 'F#4'], 2.0, 0.44, 0.03) // Cmaj7(#11)
  addRolledPianoChord(evA, 18.0, bpm, ['C2', 'A2', 'D4', 'F#4', 'A4'], 2.0, 0.44, 0.03)
  addSaoTrucPhrase(evA, bpm, [
    [16.25, 'G5', 0.75, 0.56],
    [17.0, 'A5', 1.0, 0.62, 'G5'],
    [18.0, 'B5', 1.25, 0.68, 'A5'],
    [19.25, 'D6', 0.75, 0.7, 'B5'],
  ])

  addStringsPad(evA, 20.0, bpm, ['A3', 'D4', 'F#4'], ['B2', 'E3', 'G3'], 4.0, 0.32)
  addRolledPianoChord(evA, 20.0, bpm, ['B1', 'F#2', 'A3', 'D4', 'F#4'], 2.0, 0.42, 0.03)
  addRolledPianoChord(evA, 22.0, bpm, ['E2', 'B2', 'G3', 'D4', 'F#4'], 2.0, 0.42, 0.03)
  addSaoTrucPhrase(evA, bpm, [
    [20.0, 'B5', 1.5, 0.66, 'D6'],
    [21.5, 'A5', 0.5, 0.56],
    [22.0, 'G5', 1.25, 0.62, 'A5'],
    [23.25, 'E5', 0.75, 0.52],
  ])
  addDanTinhPhrase(evA, bpm, [
    [22.5, 'B3', 0.5, 0.44],
    [23.0, 'D4', 0.5, 0.46],
    [23.5, 'E4', 0.6, 0.48, 'D4'],
  ])

  addRolledPianoChord(evA, 24.0, bpm, ['A1', 'E2', 'G3', 'C4', 'E4'], 2.0, 0.42, 0.032)
  addRolledPianoChord(evA, 26.0, bpm, ['D2', 'A2', 'G3', 'C4', 'E4'], 2.0, 0.43, 0.032)
  addPianoLine(evA, bpm, [
    [24.0, 'G5', 1.0, 0.58],
    [25.0, 'A5', 1.0, 0.62],
    [26.0, 'B5', 1.25, 0.64],
    [27.25, 'A5', 0.75, 0.56],
  ])
  addSaoTrucPhrase(evA, bpm, [
    [24.0, 'E5', 1.0, 0.52],
    [25.0, 'G5', 1.0, 0.56, 'E5'],
    [26.0, 'G5', 1.25, 0.58],
    [27.25, 'F#5', 0.75, 0.48],
  ])
  addCelloLine(evA, bpm, [
    [24.0, 'A2', 2.0, 0.4],
    [26.0, 'D2', 2.0, 0.42],
    [28.0, 'G2', 4.0, 0.44],
  ])

  addStringsPad(evA, 28.0, bpm, ['B3', 'D4', 'G4'], ['G2', 'D3', 'A3'], 3.8, 0.27)
  addRolledPianoChord(evA, 28.0, bpm, ['G2', 'D3', 'A3', 'B3', 'E4', 'G4', 'D5'], 4.2, 0.46, 0.038, 0.02)
  addDanTinhPhrase(evA, bpm, [
    [28.5, 'E4', 0.5, 0.5, 'D4'],
    [29.0, 'G4', 0.6, 0.52],
    [29.6, 'A4', 0.6, 0.48, 'G4'],
    [30.2, 'B4', 2.4, 0.54, 'A4'],
  ])

  // Cue 2B: Hát Then Courtyard Duet — Hát Then vocalise, Đàn Tính, Xóc Nhạc & Sáo Trúc trading sunlit E-pentatonic / G6/9 phrases (26.2s, rest 15.0s)
  const evB: ScoreEvent[] = []
  addRolledPianoChord(evB, 0, bpm, ['E2', 'B2', 'G3', 'B3', 'D4'], 2.0, 0.38, 0.03)
  addRolledPianoChord(evB, 2.0, bpm, ['G2', 'D3', 'A3', 'B3', 'E4'], 2.0, 0.39, 0.03)
  addDanTinhPhrase(evB, bpm, [
    [0.0, 'E4', 0.75, 0.54, 'D4'],
    [0.75, 'G4', 0.75, 0.52],
    [1.5, 'A4', 0.5, 0.56, 'G4'],
    [2.0, 'B4', 1.0, 0.58],
    [3.0, 'A4', 0.5, 0.5],
    [3.5, 'G4', 0.6, 0.48],
  ])
  addXocNhacPattern(evB, bpm, [
    [0.0, 0.23, 185],
    [1.5, 0.16, 194],
    [2.0, 0.24, 185],
    [3.5, 0.16, 192],
  ])
  addHatThenVocalPhrase(evB, bpm, [
    [0.5, 'E4', 1.0, 0.46, 'D4'],
    [1.5, 'G4', 0.5, 0.44],
    [2.0, 'B4', 1.25, 0.52, 'A4'],
    [3.25, 'A4', 0.75, 0.46, 'B4'],
  ])

  addRolledPianoChord(evB, 4.0, bpm, ['C2', 'G2', 'D3', 'E3', 'B3'], 2.0, 0.4, 0.03)
  addRolledPianoChord(evB, 6.0, bpm, ['D2', 'A2', 'F#3', 'A3', 'E4'], 2.0, 0.4, 0.03)
  addSaoTrucPhrase(evB, bpm, [
    [4.0, 'E5', 1.0, 0.58],
    [5.0, 'G5', 0.5, 0.56, 'E5'],
    [5.5, 'A5', 0.5, 0.6, 'G5'],
    [6.0, 'F#5', 1.25, 0.6, 'A5'],
    [7.25, 'D5', 0.75, 0.5],
  ])

  addStringsPad(evB, 8.0, bpm, ['B3', 'D4', 'G4'], ['G2', 'D3', 'F#3'], 4.0, 0.28)
  addRolledPianoChord(evB, 8.0, bpm, ['G2', 'D3', 'A3', 'B3', 'F#4'], 2.0, 0.41, 0.03)
  addRolledPianoChord(evB, 10.0, bpm, ['E2', 'B2', 'G3', 'D4', 'F#4'], 2.0, 0.41, 0.03)
  addPianoLine(evB, bpm, [
    [8.0, 'B5', 1.25, 0.64],
    [9.25, 'A5', 0.75, 0.58],
    [10.0, 'G5', 1.0, 0.62],
    [11.0, 'E5', 1.0, 0.56],
  ])
  addHatThenVocalPhrase(evB, bpm, [
    [8.0, 'B4', 1.25, 0.52, 'A4'],
    [9.25, 'A4', 0.75, 0.48],
    [10.0, 'G4', 1.0, 0.5, 'A4'],
    [11.0, 'E4', 1.1, 0.45],
  ])
  addXocNhacPattern(evB, bpm, [
    [8.0, 0.22, 185],
    [9.5, 0.16, 194],
    [10.0, 0.22, 185],
    [11.5, 0.16, 192],
  ])
  addDanTinhPhrase(evB, bpm, [
    [10.5, 'B3', 0.5, 0.44],
    [11.0, 'D4', 0.5, 0.46],
    [11.5, 'E4', 0.6, 0.48, 'D4'],
  ])

  addRolledPianoChord(evB, 12.0, bpm, ['A1', 'E2', 'G3', 'B3', 'C4', 'E4'], 2.0, 0.41, 0.032)
  addRolledPianoChord(evB, 14.0, bpm, ['D2', 'A2', 'G3', 'B3', 'C4', 'E4'], 2.0, 0.42, 0.032)
  addPianoLine(evB, bpm, [
    [12.0, 'E5', 1.0, 0.6],
    [13.0, 'G5', 1.0, 0.62],
    [14.0, 'A5', 1.5, 0.64],
    [15.5, 'B5', 0.5, 0.6],
  ])

  addStringsPad(evB, 16.0, bpm, ['B3', 'E4', 'G4'], ['C3', 'G3', 'D4'], 4.0, 0.31)
  addRolledPianoChord(evB, 16.0, bpm, ['C2', 'G2', 'E3', 'B3', 'D4', 'F#4'], 4.0, 0.43, 0.035)
  addSaoTrucPhrase(evB, bpm, [
    [16.0, 'A5', 1.25, 0.62],
    [17.25, 'G5', 0.75, 0.56],
    [18.0, 'E5', 1.0, 0.58, 'G5'],
    [19.0, 'D5', 1.0, 0.52],
  ])
  addCelloLine(evB, bpm, [
    [16.0, 'C3', 2.0, 0.4],
    [18.0, 'B2', 2.0, 0.4, 'C3'],
    [20.0, 'A2', 2.0, 0.42],
    [22.0, 'D2', 2.0, 0.44],
    [24.0, 'G2', 4.5, 0.44],
  ])

  addRolledPianoChord(evB, 20.0, bpm, ['A2', 'E3', 'G3', 'C4', 'E4'], 2.0, 0.4, 0.032)
  addRolledPianoChord(evB, 22.0, bpm, ['D2', 'A2', 'F#3', 'C4', 'E4'], 2.0, 0.4, 0.032)
  addDanTinhPhrase(evB, bpm, [
    [20.0, 'G4', 0.75, 0.52, 'E4'],
    [20.75, 'E4', 0.75, 0.48],
    [21.5, 'D4', 0.5, 0.46],
    [22.0, 'E4', 1.0, 0.5, 'D4'],
    [23.0, 'A4', 1.0, 0.52, 'G4'],
  ])
  addXocNhacPattern(evB, bpm, [
    [20.0, 0.23, 185],
    [21.5, 0.16, 194],
    [22.0, 0.22, 185],
    [24.0, 0.2, 188],
  ])
  addHatThenVocalPhrase(evB, bpm, [
    [20.0, 'G4', 1.0, 0.48, 'E4'],
    [21.0, 'A4', 1.0, 0.5, 'G4'],
    [22.0, 'B4', 1.25, 0.54, 'A4'],
    [23.25, 'A4', 0.75, 0.46],
    [24.0, 'G4', 2.8, 0.48, 'A4'],
  ])

  addStringsPad(evB, 24.0, bpm, ['A3', 'B3', 'D4'], ['G2', 'D3', 'E4'], 4.2, 0.26)
  addRolledPianoChord(evB, 24.0, bpm, ['G2', 'D3', 'A3', 'B3', 'E4', 'G4'], 4.5, 0.44, 0.04, 0.02)
  addSaoTrucPhrase(evB, bpm, [[24.25, 'G5', 3.2, 0.54, 'A5']])
  addDanTinhPhrase(evB, bpm, [
    [25.0, 'D4', 0.75, 0.44],
    [25.75, 'G4', 2.6, 0.48, 'E4'],
  ])

  return {
    id: 'day',
    suiteTitle: 'Sunlit Tày Terraces & Emerald Reservoir',
    restTitle: 'Sunlit Tày Terraces — Valley Breathing Rest',
    cues: [
      finalizeCue('day_1', 'Sunlit Tày Terraces — I. Pastoral Flight', 27.2, 13.8, evA),
      finalizeCue('day_2', 'Sunlit Tày Terraces — II. Hát Then Courtyard Duet', 26.2, 15.0, evB),
    ],
  }
}

function buildGoldenSunsetSuite(): DiurnalSuiteSpec {
  const bpm = 68 // ~68 BPM, Eb Major7 / C Minor9 -> Ab Lydian

  // Cue 3A: 7 bars (28 beats = 24.71s + 2.89s cello/piano sunset ring = 27.6s), 14.6s breathing rest
  const evA: ScoreEvent[] = []
  addPianoLine(evA, bpm, [
    [0.0, 'Eb2', 3.8, 0.4],
    [0.5, 'Bb2', 3.3, 0.36],
    [1.0, 'G3', 2.8, 0.38],
    [1.5, 'D4', 2.4, 0.42],
    [2.0, 'F4', 2.0, 0.44],
    [3.0, 'Bb3', 1.2, 0.35],
  ])
  addCelloLine(evA, bpm, [
    [1.5, 'Bb3', 1.5, 0.64],
    [3.0, 'G3', 1.0, 0.58, 'Bb3'],
  ])

  addStringsPad(evA, 4.0, bpm, ['Eb3', 'G3', 'Bb3'], ['C2', 'G2', 'D3'], 4.0, 0.25)
  addPianoLine(evA, bpm, [
    [4.0, 'C2', 3.8, 0.4],
    [4.5, 'G2', 3.3, 0.36],
    [5.0, 'Eb3', 2.8, 0.38],
    [5.5, 'Bb3', 2.4, 0.4],
    [6.0, 'D4', 2.0, 0.44],
    [7.0, 'G4', 1.2, 0.38],
  ])
  addCelloLine(evA, bpm, [
    [4.0, 'G3', 1.25, 0.62],
    [5.25, 'F3', 0.75, 0.56, 'G3'],
    [6.0, 'Eb3', 1.25, 0.6, 'F3'],
    [7.25, 'G3', 0.75, 0.58],
  ])

  // Modulate into Ab Lydian (Abmaj7#11: Ab - Eb - G - Bb - C - D)
  addStringsPad(evA, 8.0, bpm, ['G3', 'C4', 'Eb4'], ['Ab1', 'Eb2', 'Bb2'], 4.0, 0.33)
  addRolledPianoChord(evA, 8.0, bpm, ['Ab1', 'Eb2', 'G3', 'C4', 'D4'], 3.8, 0.43, 0.038)
  addPianoLine(evA, bpm, [
    [8.5, 'G5', 1.5, 0.6],
    [10.0, 'F5', 1.0, 0.56],
    [11.0, 'Eb5', 1.0, 0.54],
  ])
  addCelloLine(evA, bpm, [
    [8.0, 'C4', 2.25, 0.68, 'G3'],
    [10.25, 'Bb3', 1.75, 0.62, 'C4'],
  ])

  addRolledPianoChord(evA, 12.0, bpm, ['F2', 'C3', 'Ab3', 'Eb4', 'G4'], 2.0, 0.42, 0.035)
  addRolledPianoChord(evA, 14.0, bpm, ['Bb1', 'F2', 'Ab3', 'C4', 'Eb4', 'G4'], 2.0, 0.42, 0.035)
  addPianoLine(evA, bpm, [
    [12.0, 'D5', 1.0, 0.56],
    [13.0, 'C5', 1.0, 0.54],
    [14.0, 'Bb4', 2.0, 0.52],
  ])
  addCelloLine(evA, bpm, [
    [12.0, 'Ab3', 1.5, 0.6],
    [13.5, 'G3', 0.5, 0.54],
    [14.0, 'F3', 2.0, 0.58, 'G3'],
  ])
  addDanTinhPhrase(evA, bpm, [
    [14.5, 'G4', 0.5, 0.44, 'F4'],
    [15.0, 'F4', 0.5, 0.4],
    [15.5, 'Eb4', 0.7, 0.42],
  ])

  addStringsPad(evA, 16.0, bpm, ['G3', 'Bb3', 'Eb4'], ['C2', 'G2', 'D3'], 2.0, 0.3)
  addStringsPad(evA, 18.0, bpm, ['G3', 'C4', 'D4'], ['Ab1', 'Eb2', 'Bb2'], 2.0, 0.32)
  addRolledPianoChord(evA, 16.0, bpm, ['C2', 'G2', 'Bb3', 'D4', 'F4'], 2.0, 0.4, 0.035)
  addRolledPianoChord(evA, 18.0, bpm, ['Ab1', 'Eb2', 'G3', 'Bb3', 'C4', 'D4'], 2.0, 0.42, 0.035)
  addSaoTrucPhrase(evA, bpm, [
    [16.25, 'G5', 1.25, 0.5],
    [17.5, 'Bb5', 0.5, 0.54, 'G5'],
    [18.0, 'C6', 1.25, 0.6, 'Bb5'],
    [19.25, 'Bb5', 0.75, 0.52],
  ])
  addCelloLine(evA, bpm, [
    [16.0, 'Eb3', 2.0, 0.54],
    [18.0, 'Eb3', 2.0, 0.56],
  ])

  addRolledPianoChord(evA, 20.0, bpm, ['F2', 'C3', 'Ab3', 'C4', 'Eb4', 'G4'], 2.0, 0.4, 0.036)
  addRolledPianoChord(evA, 22.0, bpm, ['Bb1', 'F2', 'Ab3', 'C4', 'Eb4', 'F4'], 2.0, 0.39, 0.036)
  addSaoTrucPhrase(evA, bpm, [
    [20.0, 'G5', 1.5, 0.52, 'Bb5'],
    [21.5, 'F5', 0.5, 0.46],
    [22.0, 'F5', 1.8, 0.48],
  ])
  addCelloLine(evA, bpm, [
    [20.0, 'Ab3', 1.25, 0.56],
    [21.25, 'G3', 0.75, 0.5],
    [22.0, 'F3', 2.0, 0.54],
  ])
  addDanTinhPhrase(evA, bpm, [
    [22.5, 'C4', 0.5, 0.42],
    [23.0, 'Eb4', 0.5, 0.44, 'D4'],
    [23.5, 'F4', 0.7, 0.4],
  ])

  addStringsPad(evA, 24.0, bpm, ['G3', 'Bb3', 'D4'], ['Eb2', 'Bb2', 'F3'], 3.8, 0.26)
  addRolledPianoChord(evA, 24.0, bpm, ['Eb2', 'Bb2', 'G3', 'Bb3', 'D4', 'F4', 'G4'], 4.2, 0.42, 0.044, 0.025)
  addCelloLine(evA, bpm, [
    [24.0, 'G3', 1.5, 0.54, 'F3'],
    [25.5, 'Eb3', 2.8, 0.5, 'G3'],
  ])
  addDanTinhPhrase(evA, bpm, [
    [25.0, 'Bb3', 0.75, 0.42],
    [25.75, 'Eb4', 0.75, 0.44, 'D4'],
    [26.5, 'G4', 2.4, 0.46, 'F4'],
  ])

  // Cue 3B: Ab Lydian Dusk & Returning Sampans (26.4s, rest 13.6s)
  const evB: ScoreEvent[] = []
  addStringsPad(evB, 0, bpm, ['G3', 'C4', 'D4'], ['Ab1', 'Eb2', 'Bb2'], 4.0, 0.27)
  addRolledPianoChord(evB, 0, bpm, ['Ab1', 'Eb2', 'G3', 'Bb3', 'C4', 'D4'], 3.8, 0.39, 0.04)
  addDanTinhPhrase(evB, bpm, [
    [0.5, 'Eb4', 0.75, 0.46, 'D4'],
    [1.25, 'G4', 0.75, 0.48],
    [2.0, 'Bb4', 1.0, 0.5, 'G4'],
    [3.0, 'G4', 1.0, 0.44],
  ])

  addRolledPianoChord(evB, 4.0, bpm, ['G2', 'D3', 'Bb3', 'D4', 'F4'], 2.0, 0.38, 0.036)
  addRolledPianoChord(evB, 6.0, bpm, ['C2', 'G2', 'Bb3', 'D4', 'Eb4'], 2.0, 0.39, 0.036)
  addPianoLine(evB, bpm, [
    [4.0, 'Bb5', 1.5, 0.56],
    [5.5, 'G5', 0.5, 0.5],
    [6.0, 'G5', 1.0, 0.54],
    [7.0, 'F5', 1.0, 0.5],
  ])

  addStringsPad(evB, 8.0, bpm, ['Ab3', 'C4', 'Eb4'], ['F2', 'C3', 'G3'], 4.0, 0.3)
  addRolledPianoChord(evB, 8.0, bpm, ['F2', 'C3', 'Ab3', 'Eb4', 'G4'], 2.0, 0.4, 0.036)
  addRolledPianoChord(evB, 10.0, bpm, ['Bb1', 'F2', 'Ab3', 'D4', 'G4'], 2.0, 0.4, 0.036)
  addCelloLine(evB, bpm, [
    [8.0, 'C4', 1.5, 0.62],
    [9.5, 'Bb3', 0.5, 0.56],
    [10.0, 'Ab3', 1.0, 0.6, 'Bb3'],
    [11.0, 'G3', 1.0, 0.56],
    [12.0, 'Bb3', 2.5, 0.62, 'G3'],
    [14.5, 'G3', 1.5, 0.54],
  ])

  addRolledPianoChord(evB, 12.0, bpm, ['Eb2', 'Bb2', 'G3', 'D4', 'F4'], 2.0, 0.4, 0.038)
  addRolledPianoChord(evB, 14.0, bpm, ['C2', 'G2', 'Bb3', 'D4', 'Eb4'], 2.0, 0.4, 0.038)
  addDanTinhPhrase(evB, bpm, [
    [13.0, 'F4', 0.5, 0.42],
    [13.5, 'G4', 0.5, 0.45, 'F4'],
    [14.0, 'Eb4', 1.0, 0.44],
    [15.0, 'C4', 1.0, 0.42],
  ])

  addStringsPad(evB, 16.0, bpm, ['G3', 'Bb3', 'D4'], ['Ab1', 'Eb2', 'C3'], 4.0, 0.3)
  addRolledPianoChord(evB, 16.0, bpm, ['Ab1', 'Eb2', 'G3', 'C4', 'D4', 'Eb4'], 2.0, 0.41, 0.038)
  addRolledPianoChord(evB, 18.0, bpm, ['Bb1', 'F2', 'Ab3', 'C4', 'Eb4'], 2.0, 0.39, 0.038)
  addPianoLine(evB, bpm, [
    [16.0, 'G5', 1.25, 0.56],
    [17.25, 'F5', 0.75, 0.5],
    [18.0, 'Eb5', 1.25, 0.52],
    [19.25, 'D5', 0.75, 0.48],
  ])

  addStringsPad(evB, 20.0, bpm, ['G3', 'Bb3', 'D4'], ['Eb2', 'Bb2', 'F3'], 5.8, 0.25)
  addRolledPianoChord(evB, 20.0, bpm, ['Eb2', 'Bb2', 'G3', 'Bb3', 'D4', 'F4'], 2.5, 0.4, 0.042)
  addRolledPianoChord(evB, 22.5, bpm, ['Eb2', 'Bb2', 'G3', 'C4', 'D4', 'Bb4'], 4.2, 0.38, 0.046, 0.025)
  addCelloLine(evB, bpm, [
    [20.0, 'F3', 1.5, 0.52],
    [21.5, 'G3', 1.0, 0.5, 'F3'],
    [22.5, 'Eb3', 3.6, 0.48, 'G3'],
  ])
  addDanTinhPhrase(evB, bpm, [
    [23.0, 'G3', 0.75, 0.38],
    [23.75, 'Bb3', 0.75, 0.4],
    [24.5, 'Eb4', 2.4, 0.42, 'D4'],
  ])

  return {
    id: 'golden_sunset',
    suiteTitle: 'Amber Lanterns on Hào Nam Cove',
    restTitle: 'Amber Lanterns on Hào Nam Cove — Valley Breathing Rest',
    cues: [
      finalizeCue('sunset_1', 'Amber Lanterns on Hào Nam Cove — I. Cello & Sunset Water', 27.6, 14.6, evA),
      finalizeCue('sunset_2', 'Amber Lanterns on Hào Nam Cove — II. Ab Lydian Dusk', 26.4, 13.6, evB),
    ],
  }
}

function buildNightSuite(): DiurnalSuiteSpec {
  const bpm = 56 // ~56 BPM, Db Major9 / Bb Pentatonic

  // Cue 4A: 6 bars (24 beats = 25.71s + 2.09s starlight decay = 27.8s), 15.2s breathing rest
  const evA: ScoreEvent[] = []
  addRolledPianoChord(evA, 0, bpm, ['Db3', 'Ab3', 'F4', 'C5'], 3.8, 0.27, 0.048)
  addPianoLine(evA, bpm, [
    [2.0, 'Eb5', 2.0, 0.31],
    [3.0, 'Db5', 1.6, 0.27],
  ])
  addCelestaDrops(evA, bpm, [
    [1.0, 'Ab5', 2.8, 0.29],
    [3.25, 'F6', 3.0, 0.23],
  ])

  addStringsPad(evA, 4.0, bpm, ['Db4', 'F4'], ['Bb2', 'F3'], 4.0, 0.18)
  addRolledPianoChord(evA, 4.0, bpm, ['Bb2', 'F3', 'C4', 'Db4', 'Ab4'], 3.8, 0.27, 0.046)
  addPianoLine(evA, bpm, [
    [5.5, 'C5', 1.5, 0.29],
    [7.0, 'Bb4', 1.5, 0.25],
  ])
  addDanTinhPhrase(evA, bpm, [
    [5.0, 'Bb3', 1.0, 0.34, 'Ab3'],
    [6.0, 'Db4', 1.0, 0.32],
    [7.0, 'Eb4', 1.2, 0.35, 'Db4'],
  ])

  addRolledPianoChord(evA, 8.0, bpm, ['Gb2', 'Db3', 'Bb3', 'F4', 'Ab4'], 3.8, 0.28, 0.048)
  addPianoLine(evA, bpm, [
    [9.0, 'C5', 1.5, 0.32], // Gbmaj9(#11) nocturnal shimmer
    [10.5, 'Bb4', 1.5, 0.28],
  ])
  addCelestaDrops(evA, bpm, [
    [8.5, 'C6', 2.8, 0.25],
    [11.0, 'Ab5', 2.6, 0.23],
  ])
  addDanTinhPhrase(evA, bpm, [
    [9.5, 'F4', 1.0, 0.35, 'Eb4'],
    [10.5, 'Db4', 0.75, 0.31],
    [11.25, 'Bb3', 1.2, 0.29],
  ])

  addStringsPad(evA, 12.0, bpm, ['Gb3', 'Bb3', 'Db4'], ['Eb2', 'Bb2', 'F3'], 4.0, 0.19)
  addRolledPianoChord(evA, 12.0, bpm, ['F2', 'Db3', 'Ab3', 'Db4', 'F4'], 2.0, 0.27, 0.045)
  addRolledPianoChord(evA, 14.0, bpm, ['Eb2', 'Bb2', 'Gb3', 'Db4', 'F4'], 2.2, 0.27, 0.045)
  addPianoLine(evA, bpm, [
    [12.5, 'Ab4', 1.5, 0.32],
    [14.0, 'Bb4', 1.0, 0.32],
    [15.0, 'Ab4', 1.2, 0.28],
  ])
  addCelestaDrops(evA, bpm, [[14.75, 'Eb6', 2.6, 0.23]])

  addRolledPianoChord(evA, 16.0, bpm, ['Bb2', 'F3', 'Ab3', 'Db4', 'Eb4'], 2.0, 0.26, 0.046)
  addRolledPianoChord(evA, 18.0, bpm, ['Ab2', 'Eb3', 'Gb3', 'C4', 'F4'], 2.2, 0.27, 0.046)
  addDanTinhPhrase(evA, bpm, [
    [16.5, 'Ab3', 0.8, 0.31],
    [17.3, 'Bb3', 0.8, 0.33, 'Ab3'],
    [18.2, 'Db4', 0.9, 0.33],
    [19.1, 'Eb4', 1.1, 0.29, 'Db4'],
  ])

  addStringsPad(evA, 20.0, bpm, ['F3', 'Bb3', 'C4'], ['Db2', 'Ab2', 'Eb3'], 3.6, 0.17)
  addRolledPianoChord(evA, 20.0, bpm, ['Db2', 'Ab2', 'F3', 'Bb3', 'Eb4', 'Ab4'], 4.0, 0.29, 0.052, 0.03)
  addDanTinhPhrase(evA, bpm, [
    [21.2, 'F4', 1.4, 0.31, 'Eb4'],
    [22.4, 'Db4', 2.4, 0.28],
  ])
  addCelestaDrops(evA, bpm, [
    [21.8, 'Ab5', 2.8, 0.25],
    [23.0, 'Db6', 3.0, 0.21],
  ])

  // Cue 4B: Firefly Reflections — hushed Sáo Trúc night sigh, celesta stars & lullaby Đàn Tính (25.6s, rest 14.8s)
  const evB: ScoreEvent[] = []
  addStringsPad(evB, 0, bpm, ['Db4', 'F4'], ['Bb2', 'F3', 'Ab3'], 4.0, 0.17)
  addRolledPianoChord(evB, 0, bpm, ['Bb2', 'F3', 'C4', 'Db4', 'F4'], 3.8, 0.26, 0.048)
  addCelestaDrops(evB, bpm, [
    [0.5, 'F6', 2.8, 0.24],
    [2.5, 'Db6', 2.8, 0.25],
  ])
  addDanTinhPhrase(evB, bpm, [
    [1.5, 'F3', 1.0, 0.3],
    [2.5, 'Bb3', 1.5, 0.33, 'Ab3'],
  ])

  addRolledPianoChord(evB, 4.0, bpm, ['Gb2', 'Db3', 'Ab3', 'Bb3', 'F4'], 3.8, 0.27, 0.048)
  addSaoTrucPhrase(evB, bpm, [
    [4.5, 'F5', 1.75, 0.4],
    [6.25, 'Eb5', 0.75, 0.36, 'F5'],
    [7.0, 'Db5', 1.25, 0.38, 'Eb5'],
  ])

  addRolledPianoChord(evB, 8.0, bpm, ['Db2', 'Ab2', 'F3', 'C4', 'Eb4'], 3.8, 0.27, 0.048)
  addSaoTrucPhrase(evB, bpm, [
    [8.25, 'Bb4', 1.75, 0.38, 'Db5'],
    [10.0, 'Ab4', 2.0, 0.34, 'Bb4'],
  ])
  addCelestaDrops(evB, bpm, [
    [9.5, 'Ab5', 2.8, 0.24],
    [11.2, 'Eb6', 2.8, 0.22],
  ])

  addStringsPad(evB, 12.0, bpm, ['Gb3', 'Bb3', 'Db4'], ['Eb2', 'Bb2'], 4.0, 0.18)
  addRolledPianoChord(evB, 12.0, bpm, ['Eb2', 'Bb2', 'Gb3', 'Db4', 'F4'], 2.0, 0.26, 0.046)
  addRolledPianoChord(evB, 14.0, bpm, ['Ab2', 'Eb3', 'Gb3', 'Bb3', 'Db4'], 2.0, 0.26, 0.046)
  addPianoLine(evB, bpm, [
    [12.5, 'Bb4', 1.5, 0.3],
    [14.0, 'Ab4', 1.0, 0.29],
    [15.0, 'F4', 1.2, 0.27],
  ])

  addStringsPad(evB, 16.0, bpm, ['F3', 'Ab3', 'C4'], ['Db2', 'Ab2', 'Eb3'], 5.5, 0.17)
  addRolledPianoChord(evB, 16.0, bpm, ['Db2', 'Ab2', 'Eb3', 'F3', 'C4', 'F4'], 2.5, 0.28, 0.05)
  addRolledPianoChord(evB, 18.5, bpm, ['Db2', 'Ab2', 'F3', 'Bb3', 'Eb4', 'Ab4'], 3.8, 0.27, 0.054, 0.03)
  addDanTinhPhrase(evB, bpm, [
    [16.8, 'Ab3', 0.9, 0.3],
    [17.7, 'Bb3', 0.9, 0.32, 'Ab3'],
    [18.8, 'Db4', 2.6, 0.3],
  ])
  addCelestaDrops(evB, bpm, [
    [19.5, 'F5', 2.8, 0.23],
    [20.8, 'Ab5', 3.0, 0.21],
  ])

  return {
    id: 'night',
    suiteTitle: 'Starlight & Fireflies on Calm Water',
    restTitle: 'Starlight & Fireflies — Valley Breathing Rest',
    cues: [
      finalizeCue('night_1', 'Starlight & Fireflies — I. Nocturne & Lullaby', 27.8, 15.2, evA),
      finalizeCue('night_2', 'Starlight & Fireflies — II. Bamboo Breath Under Stars', 25.6, 14.8, evB),
    ],
  }
}

/**
 * Featured Cultural Suite: "Khúc Hát Then Nà Hang — Đàn Tính, Xóc Nhạc & Sáo Trúc"
 *
 * Authentic Northern Vietnam Tày *Hát Then – Đàn Tính* highland chamber performance
 * (`D–E–G–A–B` / `G–A–B–D–E` pentatonic) harmonized with Joe Hisaishi pastoral voicings
 * (`Gmaj9`, `Em9`, `Cmaj7#11`, `D6/9sus4`), interlocking *Đàn Tính* gourd-lute ostinatos,
 * gentle ceremonial *Chùm Xóc Nhạc* brass ring & foot pulse, lyrical 4-bar *Hát Then*
 * vocalise phrases with `luyến láy` grace slurs, and *Sáo Trúc* bamboo flute canon answers.
 */
function buildHatThenDanTinhSuite(): DiurnalSuiteSpec {
  // Movement I: 74 BPM, G–A–B–D–E Pentatonic over Gmaj9 -> Em9 -> Cmaj7#11 -> D6/9 (26.8s, rest 12.2s)
  const bpmA = 74
  const evA: ScoreEvent[] = []

  // Bars 1–2 (Beats 0–8): Interlocking Đàn Tính gourd ostinato + Chùm Xóc Nhạc pulse + 4-bar Hát Then opening
  addRolledPianoChord(evA, 0.0, bpmA, ['G2', 'D3', 'A3', 'B3', 'F#4'], 3.8, 0.36, 0.034) // Gmaj9
  addStringsPad(evA, 0.0, bpmA, ['B3', 'D4', 'G4'], ['G2', 'D3', 'A3'], 4.0, 0.23)
  addDanTinhPhrase(evA, bpmA, [
    [0.0, 'D4', 0.5, 0.54],
    [0.5, 'G4', 0.5, 0.5, 'E4'],
    [1.0, 'A4', 0.5, 0.56, 'G4'],
    [1.5, 'G4', 0.5, 0.48],
    [2.0, 'E4', 0.5, 0.52, 'D4'],
    [2.5, 'G4', 0.5, 0.48],
    [3.0, 'D4', 0.5, 0.46],
    [3.5, 'E4', 0.5, 0.5, 'D4'],
  ])
  addXocNhacPattern(evA, bpmA, [
    [0.0, 0.32, 185],
    [1.0, 0.2, 192],
    [1.5, 0.22, 196],
    [2.0, 0.3, 185],
    [3.0, 0.2, 192],
    [3.5, 0.22, 196],
  ])

  addRolledPianoChord(evA, 4.0, bpmA, ['E2', 'B2', 'G3', 'D4', 'F#4'], 3.8, 0.36, 0.034) // Em9
  addStringsPad(evA, 4.0, bpmA, ['G3', 'B3', 'D4'], ['E2', 'B2', 'F#3'], 4.0, 0.25)
  addDanTinhPhrase(evA, bpmA, [
    [4.0, 'E4', 0.5, 0.52, 'D4'],
    [4.5, 'G4', 0.5, 0.48],
    [5.0, 'B4', 0.5, 0.56, 'A4'],
    [5.5, 'A4', 0.5, 0.5],
    [6.0, 'G4', 0.5, 0.52, 'E4'],
    [6.5, 'E4', 0.5, 0.46],
    [7.0, 'D4', 0.5, 0.48],
    [7.5, 'E4', 0.5, 0.46, 'D4'],
  ])
  addXocNhacPattern(evA, bpmA, [
    [4.0, 0.3, 185],
    [5.0, 0.19, 192],
    [5.5, 0.22, 196],
    [6.0, 0.29, 185],
    [7.0, 0.19, 192],
    [7.5, 0.21, 195],
  ])

  // Lyrical 4-bar Hát Then vocalise phrase #1 (Beats 1.0–8.8) with authentic `luyến láy` pentatonic slurs
  addHatThenVocalPhrase(evA, bpmA, [
    [1.0, 'D4', 1.0, 0.54, 'B3'],
    [2.0, 'G4', 1.25, 0.62, 'E4'],
    [3.25, 'A4', 0.75, 0.6, 'G4'],
    [4.0, 'B4', 1.5, 0.66, 'A4'],
    [5.5, 'A4', 0.75, 0.58, 'B4'],
    [6.25, 'G4', 1.0, 0.6, 'A4'],
    [7.25, 'E4', 1.45, 0.55, 'G4'],
  ])

  // Bars 3–4 (Beats 8–16): Sáo Trúc answers in canon over Hisaishi Cmaj7#11 & D6/9sus4 while Đàn Tính & Xóc Nhạc groove
  addRolledPianoChord(evA, 8.0, bpmA, ['C2', 'G2', 'B3', 'E4', 'F#4'], 3.8, 0.38, 0.032) // Cmaj7#11
  addStringsPad(evA, 8.0, bpmA, ['B3', 'E4', 'G4'], ['C2', 'G2', 'D3'], 4.0, 0.28)
  addSaoTrucPhrase(evA, bpmA, [
    [8.25, 'G5', 0.75, 0.56, 'E5'],
    [9.0, 'A5', 1.0, 0.6, 'G5'],
    [10.0, 'B5', 1.25, 0.66, 'A5'],
    [11.25, 'D6', 0.75, 0.68, 'B5'],
  ])
  addDanTinhPhrase(evA, bpmA, [
    [8.0, 'G3', 0.5, 0.48],
    [8.5, 'D4', 0.5, 0.46],
    [9.0, 'E4', 0.5, 0.52, 'D4'],
    [9.5, 'G4', 0.5, 0.5],
    [10.0, 'A4', 0.5, 0.54, 'G4'],
    [10.5, 'G4', 0.5, 0.48],
    [11.0, 'E4', 0.5, 0.5],
    [11.5, 'D4', 0.5, 0.46],
  ])
  addXocNhacPattern(evA, bpmA, [
    [8.0, 0.28, 185],
    [9.5, 0.2, 195],
    [10.0, 0.27, 185],
    [11.5, 0.2, 194],
  ])

  addRolledPianoChord(evA, 12.0, bpmA, ['D2', 'A2', 'G3', 'B3', 'E4'], 2.0, 0.37, 0.032) // D6/9sus4
  addRolledPianoChord(evA, 14.0, bpmA, ['E2', 'B2', 'G3', 'D4', 'F#4'], 2.0, 0.37, 0.032) // Em9
  addCelloLine(evA, bpmA, [
    [12.0, 'D2', 2.0, 0.4],
    [14.0, 'E2', 2.0, 0.42, 'D2'],
  ])
  addSaoTrucPhrase(evA, bpmA, [
    [12.0, 'B5', 1.25, 0.62, 'D6'],
    [13.25, 'A5', 0.75, 0.56],
    [14.0, 'G5', 1.25, 0.58, 'A5'],
    [15.25, 'E5', 0.75, 0.5],
  ])
  addDanTinhPhrase(evA, bpmA, [
    [12.0, 'D4', 0.5, 0.52],
    [12.5, 'E4', 0.5, 0.5, 'D4'],
    [13.0, 'G4', 0.5, 0.54],
    [13.5, 'A4', 0.5, 0.56, 'G4'],
    [14.0, 'B4', 0.75, 0.58, 'A4'],
    [14.75, 'A4', 0.5, 0.5],
    [15.25, 'G4', 0.75, 0.52],
  ])
  addXocNhacPattern(evA, bpmA, [
    [12.0, 0.29, 185],
    [13.5, 0.2, 194],
    [14.0, 0.28, 185],
    [15.5, 0.2, 192],
  ])

  // Bars 5–6 (Beats 16–24): High lyrical 4-bar Hát Then phrase #2 + Sáo Trúc canon counterpoint
  addRolledPianoChord(evA, 16.0, bpmA, ['G2', 'D3', 'A3', 'B3', 'F#4'], 2.0, 0.39, 0.032) // Gmaj9
  addRolledPianoChord(evA, 18.0, bpmA, ['C2', 'G2', 'B3', 'E4', 'F#4'], 2.0, 0.4, 0.032) // Cmaj7#11
  addStringsPad(evA, 16.0, bpmA, ['B3', 'D4', 'F#4'], ['G2', 'D3', 'A3'], 4.0, 0.29)
  addHatThenVocalPhrase(evA, bpmA, [
    [16.0, 'G4', 1.0, 0.6, 'E4'],
    [17.0, 'A4', 1.0, 0.62, 'G4'],
    [18.0, 'B4', 1.25, 0.68, 'A4'],
    [19.25, 'D5', 1.0, 0.7, 'B4'],
    [20.25, 'B4', 1.0, 0.64, 'D5'],
    [21.25, 'A4', 0.75, 0.58],
    [22.0, 'G4', 1.0, 0.62, 'A4'],
    [23.0, 'E4', 1.0, 0.56, 'G4'],
  ])
  // Sáo Trúc canon echo weaving into the vocal breaths
  addSaoTrucPhrase(evA, bpmA, [
    [19.5, 'B5', 0.75, 0.5, 'A5'],
    [20.25, 'D6', 1.0, 0.54, 'B5'],
    [22.5, 'G5', 0.75, 0.48, 'E5'],
    [23.25, 'A5', 0.75, 0.5, 'G5'],
  ])
  addDanTinhPhrase(evA, bpmA, [
    [16.0, 'G3', 0.5, 0.5],
    [16.5, 'D4', 0.5, 0.48],
    [17.0, 'E4', 0.5, 0.52, 'D4'],
    [17.5, 'G4', 0.5, 0.5],
    [18.0, 'E4', 0.5, 0.52],
    [18.5, 'G4', 0.5, 0.5],
    [19.0, 'A4', 0.5, 0.54, 'G4'],
    [19.5, 'B4', 0.5, 0.52],
  ])
  addXocNhacPattern(evA, bpmA, [
    [16.0, 0.31, 185],
    [17.0, 0.19, 192],
    [17.5, 0.22, 196],
    [18.0, 0.3, 185],
    [19.0, 0.19, 192],
    [19.5, 0.22, 196],
  ])

  addRolledPianoChord(evA, 20.0, bpmA, ['E2', 'B2', 'G3', 'D4', 'F#4'], 2.0, 0.39, 0.032) // Em9
  addRolledPianoChord(evA, 22.0, bpmA, ['A1', 'E2', 'G3', 'B3', 'D4'], 2.0, 0.38, 0.032) // Am11
  addStringsPad(evA, 20.0, bpmA, ['G3', 'B3', 'E4'], ['E2', 'B2', 'D3'], 4.0, 0.28)
  addDanTinhPhrase(evA, bpmA, [
    [20.0, 'E4', 0.5, 0.52, 'D4'],
    [20.5, 'G4', 0.5, 0.48],
    [21.0, 'A4', 0.5, 0.54, 'G4'],
    [21.5, 'G4', 0.5, 0.48],
    [22.0, 'E4', 0.5, 0.5],
    [22.5, 'D4', 0.5, 0.48],
    [23.0, 'B3', 0.5, 0.46],
    [23.5, 'D4', 0.5, 0.5, 'B3'],
  ])
  addXocNhacPattern(evA, bpmA, [
    [20.0, 0.3, 185],
    [21.5, 0.21, 195],
    [22.0, 0.28, 185],
    [23.5, 0.2, 192],
  ])

  // Bars 7–8 (Beats 24–32): Pastoral Gmaj9 river-valley cadence & lingering gourd harmonic
  addRolledPianoChord(evA, 24.0, bpmA, ['C2', 'G2', 'B3', 'E4', 'F#4'], 2.0, 0.38, 0.034) // Cmaj7#11
  addRolledPianoChord(evA, 26.0, bpmA, ['D2', 'A2', 'G3', 'B3', 'E4'], 2.0, 0.38, 0.034) // D6/9sus4
  addRolledPianoChord(evA, 28.0, bpmA, ['G2', 'D3', 'A3', 'B3', 'E4', 'G4', 'D5'], 3.6, 0.42, 0.04, 0.02)
  addStringsPad(evA, 24.0, bpmA, ['A3', 'B3', 'D4'], ['G2', 'D3', 'F#3'], 7.2, 0.26)
  addCelloLine(evA, bpmA, [
    [24.0, 'C3', 2.0, 0.4],
    [26.0, 'D2', 2.0, 0.42],
    [28.0, 'G2', 3.6, 0.44],
  ])
  addHatThenVocalPhrase(evA, bpmA, [
    [24.0, 'E4', 1.0, 0.56, 'D4'],
    [25.0, 'G4', 1.0, 0.6, 'E4'],
    [26.0, 'A4', 1.5, 0.62, 'G4'],
    [27.5, 'G4', 3.0, 0.58, 'A4'],
  ])
  addSaoTrucPhrase(evA, bpmA, [
    [26.5, 'D5', 1.5, 0.5, 'E5'],
    [28.0, 'G5', 3.2, 0.54, 'A5'],
  ])
  addDanTinhPhrase(evA, bpmA, [
    [24.0, 'E4', 0.5, 0.5, 'D4'],
    [24.5, 'G4', 0.5, 0.5],
    [25.0, 'A4', 0.5, 0.52, 'G4'],
    [25.5, 'B4', 0.5, 0.52],
    [26.0, 'A4', 0.75, 0.5],
    [26.75, 'E4', 0.75, 0.48],
    [27.5, 'D4', 0.5, 0.48],
    [28.0, 'G4', 1.0, 0.54, 'E4'],
    [29.0, 'D4', 0.5, 0.46],
    [29.5, 'G4', 2.4, 0.52, 'E4'],
  ])
  addXocNhacPattern(evA, bpmA, [
    [24.0, 0.28, 185],
    [25.5, 0.19, 194],
    [26.0, 0.27, 185],
    [28.0, 0.3, 185],
    [29.5, 0.18, 192],
  ])
  addCelestaDrops(evA, bpmA, [[28.5, 'D6', 2.6, 0.26]])

  // Movement II: 76 BPM, D–E–G–A–B Tày Pentatonic "Điệu Tính Lượn Sông Gâm" (25.8s, rest 13.0s)
  const bpmB = 76
  const evB: ScoreEvent[] = []

  // Bars 1–2 (Beats 0–8): Lively ceremonial Tính Tẩu gourd ostinato & 4-bar Hát Then Lượn melody
  addRolledPianoChord(evB, 0.0, bpmB, ['D2', 'A2', 'G3', 'B3', 'E4'], 2.0, 0.35, 0.03) // D6/9sus4
  addRolledPianoChord(evB, 2.0, bpmB, ['G2', 'D3', 'A3', 'B3', 'F#4'], 2.0, 0.37, 0.03) // Gmaj9
  addDanTinhPhrase(evB, bpmB, [
    [0.0, 'D4', 0.5, 0.56],
    [0.5, 'E4', 0.5, 0.52, 'D4'],
    [1.0, 'G4', 0.5, 0.56, 'E4'],
    [1.5, 'A4', 0.5, 0.52],
    [2.0, 'B4', 0.5, 0.58, 'A4'],
    [2.5, 'A4', 0.5, 0.5],
    [3.0, 'G4', 0.5, 0.52],
    [3.5, 'E4', 0.5, 0.48],
  ])
  addXocNhacPattern(evB, bpmB, [
    [0.0, 0.32, 185],
    [1.0, 0.2, 193],
    [1.5, 0.23, 197],
    [2.0, 0.31, 185],
    [3.0, 0.2, 193],
    [3.5, 0.22, 196],
  ])

  addRolledPianoChord(evB, 4.0, bpmB, ['E2', 'B2', 'G3', 'D4', 'F#4'], 2.0, 0.37, 0.03) // Em9
  addRolledPianoChord(evB, 6.0, bpmB, ['C2', 'G2', 'B3', 'E4', 'F#4'], 2.0, 0.38, 0.03) // Cmaj7#11
  addStringsPad(evB, 4.0, bpmB, ['G3', 'B3', 'E4'], ['E2', 'B2', 'D3'], 4.0, 0.25)
  addDanTinhPhrase(evB, bpmB, [
    [4.0, 'E4', 0.5, 0.52, 'D4'],
    [4.5, 'G4', 0.5, 0.5],
    [5.0, 'A4', 0.5, 0.54, 'G4'],
    [5.5, 'G4', 0.5, 0.48],
    [6.0, 'E4', 0.5, 0.52],
    [6.5, 'D4', 0.5, 0.48],
    [7.0, 'E4', 0.5, 0.5, 'D4'],
    [7.5, 'G4', 0.5, 0.52],
  ])
  addXocNhacPattern(evB, bpmB, [
    [4.0, 0.3, 185],
    [5.5, 0.21, 195],
    [6.0, 0.3, 185],
    [7.5, 0.21, 194],
  ])

  // 4-bar Hát Then Lượn phrase #1 (Beats 0.5–8.0) answered in 2-beat canon by Sáo Trúc!
  addHatThenVocalPhrase(evB, bpmB, [
    [0.5, 'A4', 1.0, 0.58, 'G4'],
    [1.5, 'B4', 1.0, 0.64, 'A4'],
    [2.5, 'A4', 0.75, 0.58],
    [3.25, 'G4', 0.75, 0.6, 'A4'],
    [4.0, 'E4', 1.25, 0.6, 'G4'],
    [5.25, 'D4', 0.75, 0.54],
    [6.0, 'E4', 1.0, 0.58, 'D4'],
    [7.0, 'G4', 1.2, 0.6, 'E4'],
  ])
  // Sáo Trúc 2-beat canon imitation starting at Beat 2.5 & blossoming through Bar 4 (Beats 8–16)
  addSaoTrucPhrase(evB, bpmB, [
    [2.5, 'A5', 0.75, 0.48, 'G5'],
    [3.25, 'B5', 0.75, 0.52, 'A5'],
    [6.5, 'E5', 0.75, 0.48, 'D5'],
    [7.25, 'G5', 0.75, 0.52, 'E5'],
    [8.0, 'A5', 1.25, 0.62, 'G5'],
    [9.25, 'B5', 0.75, 0.64, 'A5'],
    [10.0, 'D6', 1.25, 0.68, 'B5'],
    [11.25, 'B5', 0.75, 0.58],
    [12.0, 'A5', 1.25, 0.6, 'B5'],
    [13.25, 'G5', 0.75, 0.54],
    [14.0, 'E5', 1.25, 0.56, 'G5'],
    [15.25, 'D5', 0.75, 0.5],
  ])

  addRolledPianoChord(evB, 8.0, bpmB, ['G2', 'D3', 'A3', 'B3', 'F#4'], 2.0, 0.39, 0.032) // Gmaj9
  addRolledPianoChord(evB, 10.0, bpmB, ['E2', 'B2', 'G3', 'D4', 'F#4'], 2.0, 0.39, 0.032) // Em9
  addRolledPianoChord(evB, 12.0, bpmB, ['C2', 'G2', 'B3', 'E4', 'F#4'], 2.0, 0.4, 0.032) // Cmaj7#11
  addRolledPianoChord(evB, 14.0, bpmB, ['D2', 'A2', 'G3', 'B3', 'E4'], 2.0, 0.39, 0.032) // D6/9
  addStringsPad(evB, 8.0, bpmB, ['B3', 'D4', 'G4'], ['G2', 'D3', 'F#3'], 4.0, 0.28)
  addStringsPad(evB, 12.0, bpmB, ['B3', 'E4', 'G4'], ['C2', 'G2', 'D3'], 4.0, 0.29)
  addDanTinhPhrase(evB, bpmB, [
    [8.0, 'G3', 0.5, 0.5],
    [8.5, 'B3', 0.5, 0.48],
    [9.0, 'D4', 0.5, 0.52],
    [9.5, 'E4', 0.5, 0.52, 'D4'],
    [10.0, 'G4', 0.5, 0.54],
    [10.5, 'E4', 0.5, 0.48],
    [11.0, 'D4', 0.5, 0.5],
    [11.5, 'B3', 0.5, 0.46],
    [12.0, 'E4', 0.5, 0.52, 'D4'],
    [12.5, 'G4', 0.5, 0.5],
    [13.0, 'A4', 0.5, 0.54, 'G4'],
    [13.5, 'B4', 0.5, 0.54],
    [14.0, 'A4', 0.75, 0.52, 'G4'],
    [14.75, 'G4', 0.5, 0.48],
    [15.25, 'E4', 0.75, 0.5, 'D4'],
  ])
  addXocNhacPattern(evB, bpmB, [
    [8.0, 0.3, 185],
    [9.5, 0.21, 195],
    [10.0, 0.29, 185],
    [11.5, 0.2, 193],
    [12.0, 0.3, 185],
    [13.5, 0.21, 195],
    [14.0, 0.28, 185],
    [15.5, 0.2, 192],
  ])

  // Bars 5–8 (Beats 16–32): Radiant duet of Hát Then & Sáo Trúc over Em9 -> Cmaj7#11 -> Gmaj9
  addRolledPianoChord(evB, 16.0, bpmB, ['E2', 'B2', 'G3', 'D4', 'F#4'], 2.0, 0.4, 0.032) // Em9
  addRolledPianoChord(evB, 18.0, bpmB, ['B1', 'F#2', 'A3', 'D4', 'F#4'], 2.0, 0.39, 0.032) // Bm7
  addRolledPianoChord(evB, 20.0, bpmB, ['C2', 'G2', 'B3', 'E4', 'F#4'], 2.0, 0.41, 0.032) // Cmaj7#11
  addRolledPianoChord(evB, 22.0, bpmB, ['D2', 'A2', 'G3', 'B3', 'E4'], 2.0, 0.4, 0.032) // D6/9sus4
  addStringsPad(evB, 16.0, bpmB, ['A3', 'D4', 'F#4'], ['E2', 'B2', 'G3'], 4.0, 0.29)
  addStringsPad(evB, 20.0, bpmB, ['B3', 'E4', 'G4'], ['C2', 'G2', 'D3'], 4.0, 0.3)
  addCelloLine(evB, bpmB, [
    [16.0, 'E2', 2.0, 0.4],
    [18.0, 'B2', 2.0, 0.4, 'E2'],
    [20.0, 'C3', 2.0, 0.42],
    [22.0, 'D2', 2.0, 0.42],
    [24.0, 'G2', 4.0, 0.44],
    [28.0, 'G2', 3.6, 0.44],
  ])

  // 4-bar Hát Then phrase #2 (Beats 16.0–24.0) soaring to D5 then gliding home through D–E–G–A–B
  addHatThenVocalPhrase(evB, bpmB, [
    [16.0, 'E4', 1.0, 0.58, 'D4'],
    [17.0, 'G4', 1.0, 0.62, 'E4'],
    [18.0, 'A4', 1.25, 0.64, 'G4'],
    [19.25, 'B4', 0.75, 0.66, 'A4'],
    [20.0, 'D5', 1.5, 0.68, 'B4'],
    [21.5, 'B4', 0.5, 0.6],
    [22.0, 'A4', 1.0, 0.62, 'B4'],
    [23.0, 'G4', 1.0, 0.58, 'A4'],
  ])
  // Sáo Trúc canon answer in Bars 6–8 (Beats 20.5–31.0)
  addSaoTrucPhrase(evB, bpmB, [
    [20.5, 'B5', 1.0, 0.52, 'A5'],
    [21.5, 'D6', 0.5, 0.56, 'B5'],
    [22.0, 'B5', 1.0, 0.54],
    [23.0, 'A5', 1.0, 0.5],
    [24.0, 'G5', 1.5, 0.58, 'A5'],
    [25.5, 'E5', 0.5, 0.5],
    [26.0, 'D5', 1.0, 0.52],
    [27.0, 'E5', 1.0, 0.52, 'D5'],
    [28.0, 'G5', 3.2, 0.56, 'E5'],
  ])
  // Closing Hát Then cadence sigh (Beats 24.0–30.5)
  addHatThenVocalPhrase(evB, bpmB, [
    [24.0, 'E4', 1.0, 0.56, 'G4'],
    [25.0, 'D4', 1.0, 0.52],
    [26.0, 'G4', 1.5, 0.58, 'E4'],
    [27.5, 'G4', 3.0, 0.55, 'A4'],
  ])

  addRolledPianoChord(evB, 24.0, bpmB, ['G2', 'D3', 'A3', 'B3', 'E4'], 2.0, 0.39, 0.034)
  addRolledPianoChord(evB, 26.0, bpmB, ['C2', 'G2', 'A3', 'D4', 'E4'], 2.0, 0.38, 0.034)
  addRolledPianoChord(evB, 28.0, bpmB, ['G2', 'D3', 'A3', 'B3', 'E4', 'G4', 'B4'], 3.6, 0.42, 0.04, 0.02)
  addStringsPad(evB, 24.0, bpmB, ['A3', 'B3', 'D4'], ['G2', 'D3', 'E4'], 7.2, 0.25)
  addDanTinhPhrase(evB, bpmB, [
    [16.0, 'E4', 0.5, 0.5],
    [16.5, 'G4', 0.5, 0.48],
    [17.0, 'B4', 0.5, 0.52, 'A4'],
    [17.5, 'A4', 0.5, 0.48],
    [18.0, 'F#4', 0.5, 0.46],
    [18.5, 'A4', 0.5, 0.5, 'G4'],
    [19.0, 'B4', 0.5, 0.52],
    [19.5, 'A4', 0.5, 0.48],
    [20.0, 'G4', 0.5, 0.52, 'E4'],
    [20.5, 'A4', 0.5, 0.5],
    [21.0, 'B4', 0.5, 0.54, 'A4'],
    [21.5, 'G4', 0.5, 0.48],
    [22.0, 'E4', 0.5, 0.5],
    [22.5, 'G4', 0.5, 0.5],
    [23.0, 'A4', 0.5, 0.52, 'G4'],
    [23.5, 'E4', 0.5, 0.48],
    [24.0, 'D4', 0.5, 0.5],
    [24.5, 'G4', 0.5, 0.52, 'E4'],
    [25.0, 'A4', 0.5, 0.52],
    [25.5, 'G4', 0.5, 0.48],
    [26.0, 'E4', 0.75, 0.5, 'D4'],
    [26.75, 'D4', 0.75, 0.48],
    [27.5, 'E4', 0.5, 0.5, 'D4'],
    [28.0, 'G4', 1.0, 0.54, 'E4'],
    [29.0, 'A4', 0.5, 0.48, 'G4'],
    [29.5, 'G4', 2.2, 0.52],
  ])
  addXocNhacPattern(evB, bpmB, [
    [16.0, 0.3, 185],
    [17.5, 0.21, 195],
    [18.0, 0.29, 185],
    [19.5, 0.2, 193],
    [20.0, 0.31, 185],
    [21.5, 0.21, 196],
    [22.0, 0.29, 185],
    [23.5, 0.2, 193],
    [24.0, 0.28, 185],
    [26.0, 0.26, 185],
    [28.0, 0.29, 185],
    [29.5, 0.18, 192],
  ])
  addCelestaDrops(evB, bpmB, [[28.5, 'B5', 2.6, 0.24]])

  return {
    id: 'hat_then_dan_tinh',
    suiteTitle: 'Khúc Hát Then Nà Hang — Đàn Tính, Xóc Nhạc & Sáo Trúc',
    restTitle: 'Khúc Hát Then Nà Hang — Valley Breathing Rest',
    cues: [
      finalizeCue(
        'hat_then_1',
        'Khúc Hát Then Nà Hang — I. Lời Then Bên Hồ Ngọc (Đàn Tính & Xóc Nhạc)',
        26.8,
        12.2,
        evA,
      ),
      finalizeCue(
        'hat_then_2',
        'Khúc Hát Then Nà Hang — II. Điệu Tính Lượn Sông Gâm (Hát Then & Sáo Trúc Canon)',
        25.8,
        13.0,
        evB,
      ),
    ],
  }
}

function buildSignatureThemeSuite(): DiurnalSuiteSpec {
  const bpm = 88 // G Lydian / G add9 signature main leitmotif
  const ev: ScoreEvent[] = []

  // Bars 1-2: Iconic Đàn Tính pentatonic-Lydian call answered by Felt Piano open fifths & Cmaj9#11
  addRolledPianoChord(ev, 0.0, bpm, ['G2', 'D3', 'A3', 'B3', 'D4'], 4.0, 0.36, 0.032)
  addDanTinhPhrase(ev, bpm, [
    [0.5, 'D4', 0.75, 0.62],
    [1.25, 'E4', 0.75, 0.58, 'D4'],
    [2.0, 'G4', 1.0, 0.68, 'E4'],
    [3.0, 'A4', 1.0, 0.64, 'G4'],
  ])
  addRolledPianoChord(ev, 4.0, bpm, ['C2', 'G2', 'E3', 'B3', 'F#4'], 4.0, 0.38, 0.034)
  addDanTinhPhrase(ev, bpm, [
    [4.0, 'B4', 1.25, 0.72, 'A4'],
    [5.25, 'A4', 0.75, 0.58],
    [6.0, 'F#4', 1.0, 0.64, 'G4'],
    [7.0, 'G4', 1.0, 0.68],
  ])
  addXocNhacPattern(ev, bpm, [
    [2.0, 0.22, 188],
    [6.0, 0.24, 188],
  ])

  // Bars 3-4: Sáo Trúc highland bamboo flute sings the soaring main theme over lush strings & Cello
  addStringsPad(ev, 8.0, bpm, ['B3', 'D4', 'A4'], ['E2', 'B2', 'G3'], 4.0, 0.34)
  addRolledPianoChord(ev, 8.0, bpm, ['E2', 'B2', 'G3', 'D4', 'F#4'], 4.0, 0.38, 0.032)
  addSaoTrucPhrase(ev, bpm, [
    [8.0, 'D5', 1.25, 0.72, 'B4'],
    [9.25, 'E5', 0.75, 0.66, 'D5'],
    [10.0, 'F#5', 1.0, 0.76, 'E5'],
    [11.0, 'G5', 1.0, 0.78],
  ])
  addCelloLine(ev, bpm, [
    [8.0, 'E3', 2.0, 0.52],
    [10.0, 'F#3', 2.0, 0.56, 'E3'],
  ])

  // Bars 5-6: Panoramic climax lift (Cmaj9#11 -> D13sus4 -> Gadd9) with Celesta & Đàn Tính
  addStringsPad(ev, 12.0, bpm, ['C4', 'E4', 'B4'], ['C2', 'G2', 'D3'], 4.0, 0.38)
  addRolledPianoChord(ev, 12.0, bpm, ['C2', 'G2', 'E3', 'B3', 'D4', 'F#4'], 2.0, 0.42, 0.03)
  addRolledPianoChord(ev, 14.0, bpm, ['D2', 'A2', 'G3', 'B3', 'E4'], 2.0, 0.4, 0.03)
  addSaoTrucPhrase(ev, bpm, [
    [12.0, 'A5', 1.5, 0.8, 'G5'],
    [13.5, 'B5', 0.5, 0.74, 'A5'],
    [14.0, 'A5', 1.0, 0.72],
    [15.0, 'F#5', 1.0, 0.66, 'G5'],
  ])
  addXocNhacPattern(ev, bpm, [
    [12.0, 0.28, 190],
    [14.0, 0.26, 190],
  ])

  // Bars 7-8: Warm Gadd9 resolution with Celesta dewdrops & Đàn Tính cyclic echo
  addStringsPad(ev, 16.0, bpm, ['A3', 'B3', 'D4'], ['G2', 'D3', 'G3'], 5.5, 0.3)
  addRolledPianoChord(ev, 16.0, bpm, ['G2', 'D3', 'A3', 'B3', 'G4'], 5.5, 0.36, 0.038)
  addDanTinhPhrase(ev, bpm, [
    [16.0, 'G4', 1.5, 0.66, 'E4'],
    [17.5, 'A4', 1.0, 0.56, 'G4'],
    [18.5, 'D5', 2.5, 0.62, 'B4'],
  ])
  addCelestaDrops(ev, bpm, [
    [17.0, 'D6', 2.4, 0.32],
    [18.5, 'B5', 2.6, 0.28],
    [20.0, 'G5', 3.0, 0.26],
  ])

  return {
    id: 'signature_theme',
    suiteTitle: 'Legend of Sông Gâm & Đàn Tính — Na Hang Signature Theme',
    restTitle: 'Legend of Sông Gâm & Đàn Tính — Valley Echo Rest',
    cues: [
      finalizeCue(
        'signature_1',
        'Legend of Sông Gâm & Đàn Tính — Na Hang Signature Theme (Đàn Tính, Sáo Trúc, Felt Piano & Strings)',
        16.8,
        8.5,
        ev,
      ),
    ],
  }
}

const MUSIC_SUITES: Record<NaHangMusicSuiteId, DiurnalSuiteSpec> = {
  signature_theme: buildSignatureThemeSuite(),
  dawn: buildDawnSuite(),
  day: buildDaySuite(),
  golden_sunset: buildGoldenSunsetSuite(),
  night: buildNightSuite(),
  hat_then_dan_tinh: buildHatThenDanTinhSuite(),
}

// ============================================================================
// Main Factory: `createGhibliTayMusicScore`
// ============================================================================
function createFixedStereoPanner(ctx: AudioContext, panValue: number): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner()
    panner.pan.value = panValue
    return panner
  }
  const fallback = ctx.createGain()
  fallback.gain.value = 1.0
  return fallback
}

export function createGhibliTayMusicScore(
  ctx: AudioContext,
  musicDestination: AudioNode,
  sharedBuffers: SharedAudioBuffers,
  assetBank?: AudioAssetBankApi,
): NonSpatialMusicModule {
  // --------------------------------------------------------------------------
  // 1. Non-Spatial Orchestral Stereo Stage + Warm Chamber Reverb + Ducking Bus
  // --------------------------------------------------------------------------
  const duckingGain = ctx.createGain()
  duckingGain.gain.value = 1.0
  duckingGain.connect(musicDestination)

  const suiteCrossfadeGain = ctx.createGain()
  suiteCrossfadeGain.gain.value = 1.0

  const masterScoreTrim = ctx.createGain()
  masterScoreTrim.gain.value = 0.96
  suiteCrossfadeGain.connect(masterScoreTrim)
  masterScoreTrim.connect(duckingGain)

  // Dedicated submix gain for fallback procedural synthesis — KEPT DISCONNECTED from suiteCrossfadeGain
  // until offline fallback synth actually plays, so chamberConvolver + 18 filters cost 0.0% WebAudio CPU!
  const synthMasterTrim = ctx.createGain()
  synthMasterTrim.gain.value = 0.58
  let synthStageConnected = false
  const connectSynthStageIfNeeded = (): void => {
    if (!synthStageConnected && !disposed) {
      synthMasterTrim.connect(suiteCrossfadeGain)
      synthStageConnected = true
    }
  }
  const disconnectSynthStage = (): void => {
    if (synthStageConnected) {
      try {
        synthMasterTrim.disconnect()
      } catch {
        // Ignore already disconnected
      }
      synthStageConnected = false
    }
  }

  const synthSubmixGain = ctx.createGain()
  synthSubmixGain.gain.value = 1.0
  synthSubmixGain.connect(synthMasterTrim)

  // Dry (~66%) + Warm Timber Chamber Convolver (~34% wet)
  const drySumGain = ctx.createGain()
  drySumGain.gain.value = 0.66
  drySumGain.connect(synthSubmixGain)

  const reverbSendGain = ctx.createGain()
  reverbSendGain.gain.value = 0.34

  const chamberHighpass = ctx.createBiquadFilter()
  chamberHighpass.type = 'highpass'
  chamberHighpass.frequency.value = 115
  chamberHighpass.Q.value = 0.6

  const chamberLowpass = ctx.createBiquadFilter()
  chamberLowpass.type = 'lowpass'
  chamberLowpass.frequency.value = 5400
  chamberLowpass.Q.value = 0.55

  const chamberConvolver = ctx.createConvolver()
  chamberConvolver.buffer = sharedBuffers.warmChamberIr

  reverbSendGain.connect(chamberHighpass)
  chamberHighpass.connect(chamberLowpass)
  chamberLowpass.connect(chamberConvolver)
  chamberConvolver.connect(synthSubmixGain)

  const connectToChamberStage = (stereoStageNode: AudioNode, wetBoost = 1.0): void => {
    stereoStageNode.connect(drySumGain)
    if (Math.abs(wetBoost - 1.0) < 0.01) {
      stereoStageNode.connect(reverbSendGain)
    } else {
      const sendTrim = ctx.createGain()
      sendTrim.gain.value = wetBoost
      stereoStageNode.connect(sendTrim)
      sendTrim.connect(reverbSendGain)
    }
  }

  // Channel 1: Warm Studio Ghibli Felt Piano (-0.14)
  const pianoInput = ctx.createGain()
  pianoInput.gain.value = 0.94
  const pianoBodyWarmth = ctx.createBiquadFilter()
  pianoBodyWarmth.type = 'peaking'
  pianoBodyWarmth.frequency.value = 245
  pianoBodyWarmth.Q.value = 0.9
  pianoBodyWarmth.gain.value = 2.1
  const pianoFeltShelf = ctx.createBiquadFilter()
  pianoFeltShelf.type = 'highshelf'
  pianoFeltShelf.frequency.value = 4100
  pianoFeltShelf.gain.value = -2.8
  const pianoPan = createFixedStereoPanner(ctx, STEREO_PAN.feltPiano)
  pianoInput.connect(pianoBodyWarmth)
  pianoBodyWarmth.connect(pianoFeltShelf)
  pianoFeltShelf.connect(pianoPan)
  connectToChamberStage(pianoPan, 1.0)

  // Channel 2: Tày Đàn Tính — Dual-Formant Hollow Gourd Resonator (+0.22)
  const danTinhInput = ctx.createGain()
  danTinhInput.gain.value = 0.92
  // Formant 1: Hollow dried gourd cavity Helmholtz resonance (315 Hz peaking)
  const gourdBodyFormant = ctx.createBiquadFilter()
  gourdBodyFormant.type = 'peaking'
  gourdBodyFormant.frequency.value = 315
  gourdBodyFormant.Q.value = 4.1
  gourdBodyFormant.gain.value = 7.4
  // Formant 2a: Paulownia wood-top plate peaking resonance (565 Hz)
  const gourdWoodPeak = ctx.createBiquadFilter()
  gourdWoodPeak.type = 'peaking'
  gourdWoodPeak.frequency.value = 565
  gourdWoodPeak.Q.value = 3.6
  gourdWoodPeak.gain.value = 5.6
  // Formant 2b: Parallel wood-top air bandpass branch (565 Hz) for authentic hollow gourd bloom
  const gourdAirBandpass = ctx.createBiquadFilter()
  gourdAirBandpass.type = 'bandpass'
  gourdAirBandpass.frequency.value = 565
  gourdAirBandpass.Q.value = 4.5
  const gourdAirMix = ctx.createGain()
  gourdAirMix.gain.value = 0.36
  const gourdSilkTame = ctx.createBiquadFilter()
  gourdSilkTame.type = 'lowpass'
  gourdSilkTame.frequency.value = 4600
  gourdSilkTame.Q.value = 0.65
  const danTinhPan = createFixedStereoPanner(ctx, STEREO_PAN.danTinh)

  danTinhInput.connect(gourdBodyFormant)
  gourdBodyFormant.connect(gourdWoodPeak)
  gourdWoodPeak.connect(gourdSilkTame)
  danTinhInput.connect(gourdAirBandpass)
  gourdAirBandpass.connect(gourdAirMix)
  gourdAirMix.connect(gourdSilkTame)
  gourdSilkTame.connect(danTinhPan)
  connectToChamberStage(danTinhPan, 0.98)

  // Channel 3: Highland Bamboo Flute — Sáo Trúc (+0.06)
  const saoTrucInput = ctx.createGain()
  saoTrucInput.gain.value = 0.88
  const fluteBambooBody = ctx.createBiquadFilter()
  fluteBambooBody.type = 'peaking'
  fluteBambooBody.frequency.value = 1180
  fluteBambooBody.Q.value = 1.4
  fluteBambooBody.gain.value = 2.4
  const saoTrucPan = createFixedStereoPanner(ctx, STEREO_PAN.saoTruc)
  saoTrucInput.connect(fluteBambooBody)
  fluteBambooBody.connect(saoTrucPan)
  connectToChamberStage(saoTrucPan, 1.18)

  // Channel 4: Warm Chamber Strings & Solo Cello (±0.32)
  const stringsLeftInput = ctx.createGain()
  stringsLeftInput.gain.value = 0.86
  const stringsLeftPan = createFixedStereoPanner(ctx, STEREO_PAN.stringsLeft)
  stringsLeftInput.connect(stringsLeftPan)
  connectToChamberStage(stringsLeftPan, 1.08)

  const stringsRightInput = ctx.createGain()
  stringsRightInput.gain.value = 0.88
  const celloChestBody = ctx.createBiquadFilter()
  celloChestBody.type = 'peaking'
  celloChestBody.frequency.value = 218
  celloChestBody.Q.value = 1.6
  celloChestBody.gain.value = 2.8
  const stringsRightPan = createFixedStereoPanner(ctx, STEREO_PAN.stringsRight)
  stringsRightInput.connect(celloChestBody)
  celloChestBody.connect(stringsRightPan)
  connectToChamberStage(stringsRightPan, 1.08)

  // Channel 5: Dewdrop Celesta (-0.26)
  const celestaInput = ctx.createGain()
  celestaInput.gain.value = 0.84
  const celestaPan = createFixedStereoPanner(ctx, STEREO_PAN.celesta)
  celestaInput.connect(celestaPan)
  connectToChamberStage(celestaPan, 1.16)

  // Channel 6: Expressive Tày Hát Then Highland Vocalise (-0.04)
  const hatThenInput = ctx.createGain()
  hatThenInput.gain.value = 0.9
  const vocalChestWarmth = ctx.createBiquadFilter()
  vocalChestWarmth.type = 'peaking'
  vocalChestWarmth.frequency.value = 340
  vocalChestWarmth.Q.value = 1.1
  vocalChestWarmth.gain.value = 1.8
  const vocalVelvetShelf = ctx.createBiquadFilter()
  vocalVelvetShelf.type = 'highshelf'
  vocalVelvetShelf.frequency.value = 3800
  vocalVelvetShelf.gain.value = -3.2
  const hatThenPan = createFixedStereoPanner(ctx, STEREO_PAN.hatThenVoice)
  hatThenInput.connect(vocalChestWarmth)
  vocalChestWarmth.connect(vocalVelvetShelf)
  vocalVelvetShelf.connect(hatThenPan)
  connectToChamberStage(hatThenPan, 1.24)

  // Channel 7: Ceremonial Tày Chùm Xóc Nhạc Brass Jingle-Ring & Gourd Pulse (+0.25)
  const xocNhacInput = ctx.createGain()
  xocNhacInput.gain.value = 0.84
  const xocNhacSilkShelf = ctx.createBiquadFilter()
  xocNhacSilkShelf.type = 'highshelf'
  xocNhacSilkShelf.frequency.value = 6200
  xocNhacSilkShelf.gain.value = -2.4
  const xocNhacPan = createFixedStereoPanner(ctx, STEREO_PAN.xocNhac)
  xocNhacInput.connect(xocNhacSilkShelf)
  xocNhacSilkShelf.connect(xocNhacPan)
  connectToChamberStage(xocNhacPan, 0.94)

  // --------------------------------------------------------------------------
  // 2. Voice Lifecycle Registry (Pruned on Note Spawn — Zero Per-Frame Churn)
  // --------------------------------------------------------------------------
  const activeVoices: ActiveVoiceHandle[] = []
  let noiseOffsetCursor = 0.13
  let disposed = false

  const nextNoiseOffset = (): number => {
    const bufDur = sharedBuffers.pinkNoise.duration || 4.0
    const maxOffset = Math.max(0.01, bufDur - 0.06)
    noiseOffsetCursor = (noiseOffsetCursor + 0.4179) % maxOffset
    return bufDur > 0.08 ? noiseOffsetCursor : 0
  }

  const registerVoice = (now: number, endTime: number, stopAt: (when: number) => void): void => {
    let writeIdx = 0
    for (let i = 0; i < activeVoices.length; i++) {
      if (activeVoices[i].endTime > now) {
        activeVoices[writeIdx++] = activeVoices[i]
      }
    }
    activeVoices.length = writeIdx
    activeVoices.push({ endTime, stopAt })
  }

  const stopAllVoicesAt = (when: number): void => {
    const safeWhen = Math.max(0, when)
    for (let i = 0; i < activeVoices.length; i++) {
      activeVoices[i].stopAt(safeWhen)
    }
    activeVoices.length = 0
  }

  // --------------------------------------------------------------------------
  // 3. Seven Hand-Crafted Organic Acoustic Instrument Synthesizers
  // --------------------------------------------------------------------------

  /**
   * 1. Warm Studio Ghibli Felt Piano:
   *    1f triangle/sine blend + +1.4c unison string + velocity-scaled 2f/3f/4f partials
   *    + 18ms lowpass wooden hammer felt thump + two-stage soundboard decay & lush damper release.
   */
  const playFeltPiano = (ev: ScoreEvent, startTime: number, now: number): void => {
    const f = ev.freqHz
    const vel = ev.velocity
    const dur = ev.durationSec
    const releaseSec = clamp(0.42 + (320 / Math.max(80, f)) * 0.18, 0.38, 0.72)
    const stopTime = startTime + dur + releaseSec + 0.04

    const noteFilter = ctx.createBiquadFilter()
    noteFilter.type = 'lowpass'
    const attackCutoff = clamp(f * (3.1 + vel * 4.4), 680, 6200)
    const sustainCutoff = clamp(f * 2.05, 420, 2300)
    noteFilter.frequency.setValueAtTime(attackCutoff, startTime)
    noteFilter.frequency.exponentialRampToValueAtTime(sustainCutoff, startTime + Math.min(1.4, dur * 0.75 + 0.25))
    noteFilter.Q.value = 0.65

    const envGain = ctx.createGain()
    const peakGain = 0.22 * Math.pow(vel, 1.18) * clamp(Math.pow(260 / Math.max(70, f), 0.14), 0.76, 1.18)
    const stage1Time = startTime + 0.006
    const stage2Time = startTime + Math.min(0.14, dur * 0.35 + 0.02)
    const noteOffTime = Math.max(stage2Time + 0.02, startTime + dur)
    const stage1Sustain = Math.max(0.0002, peakGain * 0.58)
    const registerDecayTau = clamp(3.8 - (f / 900) * 1.6, 1.4, 4.2)
    const damperStartGain = Math.max(
      0.0002,
      stage1Sustain * Math.exp(-Math.max(0.01, noteOffTime - stage2Time) / registerDecayTau),
    )

    envGain.gain.setValueAtTime(0.0001, startTime)
    envGain.gain.linearRampToValueAtTime(peakGain, stage1Time)
    envGain.gain.exponentialRampToValueAtTime(stage1Sustain, stage2Time)
    envGain.gain.exponentialRampToValueAtTime(damperStartGain, noteOffTime)
    envGain.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + releaseSec)

    noteFilter.connect(envGain)
    envGain.connect(pianoInput)

    // 1f sine + 1f triangle + +1.4 cent unison string
    const oscSine = ctx.createOscillator()
    oscSine.type = 'sine'
    oscSine.frequency.setValueAtTime(f, startTime)
    const gSine = ctx.createGain()
    gSine.gain.value = 0.54
    oscSine.connect(gSine)
    gSine.connect(noteFilter)

    const oscTriMain = ctx.createOscillator()
    oscTriMain.type = 'triangle'
    oscTriMain.frequency.setValueAtTime(f, startTime)
    const gTriMain = ctx.createGain()
    gTriMain.gain.value = 0.34
    oscTriMain.connect(gTriMain)
    gTriMain.connect(noteFilter)

    const oscUnison = ctx.createOscillator()
    oscUnison.type = 'triangle'
    oscUnison.frequency.setValueAtTime(f, startTime)
    oscUnison.detune.setValueAtTime(1.4, startTime) // +1.4 cents piano unison string
    const gUnison = ctx.createGain()
    gUnison.gain.value = 0.28
    oscUnison.connect(gUnison)
    gUnison.connect(noteFilter)

    // Velocity-scaled 2f, 3f, 4f harmonics with subtle piano stretch tuning
    const osc2f = ctx.createOscillator()
    osc2f.type = 'sine'
    osc2f.frequency.setValueAtTime(f * 2.0006, startTime)
    const g2f = ctx.createGain()
    g2f.gain.value = 0.22 * (0.45 + 0.55 * vel)
    osc2f.connect(g2f)
    g2f.connect(noteFilter)

    const osc3f = ctx.createOscillator()
    osc3f.type = 'sine'
    osc3f.frequency.setValueAtTime(f * 3.002, startTime)
    const g3f = ctx.createGain()
    g3f.gain.value = 0.1 * vel
    osc3f.connect(g3f)
    g3f.connect(noteFilter)

    let osc4f: OscillatorNode | null = null
    if (f * 4 < 9500) {
      osc4f = ctx.createOscillator()
      osc4f.type = 'sine'
      osc4f.frequency.setValueAtTime(f * 4.0045, startTime)
      const g4f = ctx.createGain()
      g4f.gain.value = 0.045 * vel * vel
      osc4f.connect(g4f)
      g4f.connect(noteFilter)
    }

    // Subtle 18ms lowpass-filtered wooden hammer felt thump from sharedBuffers.pinkNoise
    const hammerNoise = ctx.createBufferSource()
    hammerNoise.buffer = sharedBuffers.pinkNoise
    const hammerFilter = ctx.createBiquadFilter()
    hammerFilter.type = 'lowpass'
    hammerFilter.frequency.setValueAtTime(310 + vel * 540, startTime)
    hammerFilter.Q.value = 1.05
    const hammerGain = ctx.createGain()
    const thumpPeak = Math.max(0.0002, 0.048 * vel)
    hammerGain.gain.setValueAtTime(0.0001, startTime)
    hammerGain.gain.linearRampToValueAtTime(thumpPeak, startTime + 0.0025)
    hammerGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.018)
    hammerNoise.connect(hammerFilter)
    hammerFilter.connect(hammerGain)
    hammerGain.connect(pianoInput)

    oscSine.start(startTime)
    oscTriMain.start(startTime)
    oscUnison.start(startTime)
    osc2f.start(startTime)
    osc3f.start(startTime)
    osc4f?.start(startTime)
    hammerNoise.start(startTime, nextNoiseOffset(), 0.03)

    oscSine.stop(stopTime)
    oscTriMain.stop(stopTime)
    oscUnison.stop(stopTime)
    osc2f.stop(stopTime)
    osc3f.stop(stopTime)
    osc4f?.stop(stopTime)

    oscSine.onended = () => {
      try {
        envGain.disconnect()
        hammerGain.disconnect()
      } catch {
        // Safe cleanup
      }
    }

    registerVoice(now, stopTime, (when) => {
      try {
        oscSine.stop(when)
        oscTriMain.stop(when)
        oscUnison.stop(when)
        osc2f.stop(when)
        osc3f.stop(when)
        osc4f?.stop(when)
      } catch {
        // Already stopped
      }
    })
  }

  /**
   * 2. Tày Đàn Tính (Traditional 2/3-String Gourd Lute of Tuyên Quang / Na Hang):
   *    Silk-string pluck transient (sawtooth + triangle harmonic pair with fast high-harmonic
   *    pluck rolloff) routed into the dual-formant hollow gourd resonator (315 Hz + 565 Hz)
   *    with optional 60ms pentatonic grace-note upward pitch slides.
   */
  const playDanTinh = (ev: ScoreEvent, startTime: number, now: number): void => {
    const targetHz = ev.freqHz
    const startHz = ev.slideFromHz ?? targetHz * 1.0025
    const slideDur = ev.slideFromHz ? (ev.slideDurationSec ?? 0.06) : 0.038
    const vel = ev.velocity
    const ringDur = clamp(ev.durationSec * 1.25 + 0.38, 0.45, 2.6)
    const stopTime = startTime + ringDur + 0.05

    // Fast high-harmonic silk-string pluck rolloff
    const pluckLowpass = ctx.createBiquadFilter()
    pluckLowpass.type = 'lowpass'
    const brightPluckHz = clamp(targetHz * (5.6 + vel * 3.4), 1650, 5400)
    const warmSilkHz = clamp(targetHz * 2.35, 740, 2150)
    pluckLowpass.frequency.setValueAtTime(brightPluckHz, startTime)
    pluckLowpass.frequency.exponentialRampToValueAtTime(warmSilkHz, startTime + 0.068)
    pluckLowpass.Q.value = 1.15

    const envGain = ctx.createGain()
    const peak = 0.24 * Math.pow(vel, 1.12)
    envGain.gain.setValueAtTime(0.0001, startTime)
    envGain.gain.linearRampToValueAtTime(peak, startTime + 0.0045)
    envGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.46), startTime + 0.095)
    envGain.gain.exponentialRampToValueAtTime(0.0001, startTime + ringDur)

    pluckLowpass.connect(envGain)
    envGain.connect(danTinhInput)

    const oscSaw = ctx.createOscillator()
    oscSaw.type = 'sawtooth'
    oscSaw.frequency.setValueAtTime(startHz, startTime)
    oscSaw.frequency.exponentialRampToValueAtTime(targetHz, startTime + slideDur)
    const gSaw = ctx.createGain()
    gSaw.gain.value = 0.42
    oscSaw.connect(gSaw)
    gSaw.connect(pluckLowpass)

    const oscTri = ctx.createOscillator()
    oscTri.type = 'triangle'
    oscTri.frequency.setValueAtTime(startHz, startTime)
    oscTri.frequency.exponentialRampToValueAtTime(targetHz, startTime + slideDur)
    oscTri.detune.setValueAtTime(-1.8, startTime) // Subtle silk double-course warmth
    const gTri = ctx.createGain()
    gTri.gain.value = 0.64
    oscTri.connect(gTri)
    gTri.connect(pluckLowpass)

    // Fingertip / plectrum silk-pluck micro-transient
    const pluckNoise = ctx.createBufferSource()
    pluckNoise.buffer = sharedBuffers.pinkNoise
    const noiseBand = ctx.createBiquadFilter()
    noiseBand.type = 'bandpass'
    noiseBand.frequency.setValueAtTime(1420, startTime)
    noiseBand.Q.value = 2.0
    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.0001, startTime)
    noiseGain.gain.linearRampToValueAtTime(Math.max(0.0002, 0.052 * vel), startTime + 0.002)
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.016)
    pluckNoise.connect(noiseBand)
    noiseBand.connect(noiseGain)
    noiseGain.connect(danTinhInput)

    oscSaw.start(startTime)
    oscTri.start(startTime)
    pluckNoise.start(startTime, nextNoiseOffset(), 0.028)

    oscSaw.stop(stopTime)
    oscTri.stop(stopTime)

    oscTri.onended = () => {
      try {
        envGain.disconnect()
        noiseGain.disconnect()
      } catch {
        // Safe cleanup
      }
    }

    registerVoice(now, stopTime, (when) => {
      try {
        oscSaw.stop(when)
        oscTri.stop(when)
      } catch {
        // Already stopped
      }
    })
  }

  /**
   * 3. Highland Bamboo Flute (*Sáo Trúc*):
   *    Gentle breathy embouchure chiff (pinkNoise bandpass ~2.2 kHz on attack + subtle continuous breath)
   *    + warm woody harmonics (1f + 0.32*2f + 0.14*3f) + delayed 5.1 Hz vibrato blooming 0.26s after onset.
   */
  const playSaoTruc = (ev: ScoreEvent, startTime: number, now: number): void => {
    const targetHz = ev.freqHz
    const startHz = ev.slideFromHz ?? targetHz
    const hasSlur = ev.slideFromHz !== undefined
    const vel = ev.velocity
    const dur = ev.durationSec
    const attackSec = hasSlur ? 0.065 : 0.105
    const releaseSec = 0.24
    const noteOffTime = Math.max(startTime + attackSec + 0.03, startTime + dur)
    const stopTime = noteOffTime + releaseSec + 0.05

    const boreFilter = ctx.createBiquadFilter()
    boreFilter.type = 'lowpass'
    boreFilter.frequency.setValueAtTime(clamp(targetHz * 4.3, 1850, 5600), startTime)
    boreFilter.Q.value = 0.7

    const envGain = ctx.createGain()
    const peak = 0.185 * Math.pow(vel, 1.1)
    envGain.gain.setValueAtTime(0.0001, startTime)
    envGain.gain.linearRampToValueAtTime(peak, startTime + attackSec)
    envGain.gain.linearRampToValueAtTime(peak * 0.88, noteOffTime)
    envGain.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + releaseSec)

    boreFilter.connect(envGain)
    envGain.connect(saoTrucInput)

    // 1f + 0.32*2f + 0.14*3f woody bamboo harmonics
    const osc1 = ctx.createOscillator()
    osc1.type = 'sine'
    const osc2 = ctx.createOscillator()
    osc2.type = 'sine'
    const osc3 = ctx.createOscillator()
    osc3.type = 'sine'

    osc1.frequency.setValueAtTime(startHz, startTime)
    osc2.frequency.setValueAtTime(startHz * 2, startTime)
    osc3.frequency.setValueAtTime(startHz * 3, startTime)
    if (hasSlur) {
      const glideEnd = startTime + (ev.slideDurationSec ?? 0.044)
      osc1.frequency.exponentialRampToValueAtTime(targetHz, glideEnd)
      osc2.frequency.exponentialRampToValueAtTime(targetHz * 2, glideEnd)
      osc3.frequency.exponentialRampToValueAtTime(targetHz * 3, glideEnd)
    }

    const g1 = ctx.createGain()
    g1.gain.value = 1.0
    const g2 = ctx.createGain()
    g2.gain.value = 0.32
    const g3 = ctx.createGain()
    g3.gain.value = 0.14

    osc1.connect(g1)
    osc2.connect(g2)
    osc3.connect(g3)
    g1.connect(boreFilter)
    g2.connect(boreFilter)
    g3.connect(boreFilter)

    // Expressive delayed 5.1 Hz vibrato blooming 0.26s after note onset
    const vibLfo = ctx.createOscillator()
    vibLfo.type = 'sine'
    vibLfo.frequency.setValueAtTime(5.1, startTime)
    const vibDepth = ctx.createGain()
    const vibOnset = startTime + 0.26
    vibDepth.gain.setValueAtTime(0, startTime)
    if (noteOffTime > vibOnset + 0.05) {
      vibDepth.gain.setValueAtTime(0, vibOnset)
      vibDepth.gain.linearRampToValueAtTime(14.5, Math.min(noteOffTime, vibOnset + 0.36))
    }
    vibLfo.connect(vibDepth)
    vibDepth.connect(osc1.detune)
    vibDepth.connect(osc2.detune)
    vibDepth.connect(osc3.detune)

    // Embouchure chiff burst (2.2 kHz pinkNoise bandpass) + subtle continuous bamboo breath
    const breathSrc = ctx.createBufferSource()
    breathSrc.buffer = sharedBuffers.pinkNoise
    breathSrc.loop = true
    const chiffBand = ctx.createBiquadFilter()
    chiffBand.type = 'bandpass'
    chiffBand.frequency.setValueAtTime(2200, startTime)
    chiffBand.Q.value = 2.5
    const breathGain = ctx.createGain()
    const chiffPeak = Math.max(0.0002, (hasSlur ? 0.022 : 0.044) * vel)
    const sustainBreath = Math.max(0.00015, 0.0095 * vel)
    breathGain.gain.setValueAtTime(0.0001, startTime)
    breathGain.gain.linearRampToValueAtTime(chiffPeak, startTime + 0.018)
    breathGain.gain.exponentialRampToValueAtTime(sustainBreath, startTime + 0.075)
    breathGain.gain.setValueAtTime(sustainBreath, Math.max(startTime + 0.076, noteOffTime))
    breathGain.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + releaseSec * 0.85)

    breathSrc.connect(chiffBand)
    chiffBand.connect(breathGain)
    breathGain.connect(saoTrucInput)

    osc1.start(startTime)
    osc2.start(startTime)
    osc3.start(startTime)
    vibLfo.start(startTime)
    breathSrc.start(startTime, nextNoiseOffset())

    osc1.stop(stopTime)
    osc2.stop(stopTime)
    osc3.stop(stopTime)
    vibLfo.stop(stopTime)
    breathSrc.stop(stopTime)

    osc1.onended = () => {
      try {
        envGain.disconnect()
        breathGain.disconnect()
        vibDepth.disconnect()
      } catch {
        // Safe cleanup
      }
    }

    registerVoice(now, stopTime, (when) => {
      try {
        osc1.stop(when)
        osc2.stop(when)
        osc3.stop(when)
        vibLfo.stop(when)
        breathSrc.stop(when)
      } catch {
        // Already stopped
      }
    })
  }

  /**
   * 4. Warm Chamber Strings (Solo Cello & Sustained Chamber Strings):
   *    Slow-attack (0.35s–0.75s) detuned warm saw/triangle ensemble filtered through
   *    a warm wooden body lowpass (950–1550 Hz).
   */
  const playChamberStrings = (ev: ScoreEvent, startTime: number, now: number): void => {
    const isSoloCello = ev.instrument === 'cello'
    const targetHz = ev.freqHz
    const startHz = ev.slideFromHz ?? targetHz
    const vel = ev.velocity
    const dur = ev.durationSec
    const attackSec = isSoloCello
      ? clamp(0.35 + (1 - vel) * 0.14, 0.35, 0.52)
      : clamp(0.52 + (1 - vel) * 0.22, 0.45, 0.75)
    const releaseSec = isSoloCello ? 0.52 : 0.78
    const noteOffTime = Math.max(startTime + attackSec + 0.05, startTime + dur)
    const stopTime = noteOffTime + releaseSec + 0.05

    const woodLowpass = ctx.createBiquadFilter()
    woodLowpass.type = 'lowpass'
    const bodyCutoffHz = isSoloCello
      ? clamp(950 + vel * 460, 950, 1440)
      : clamp(980 + vel * 520, 960, 1550)
    woodLowpass.frequency.setValueAtTime(bodyCutoffHz, startTime)
    woodLowpass.Q.value = isSoloCello ? 0.85 : 0.62

    const envGain = ctx.createGain()
    const peak = (isSoloCello ? 0.2 : 0.115) * Math.pow(vel, 1.12)
    envGain.gain.setValueAtTime(0.0001, startTime)
    envGain.gain.linearRampToValueAtTime(peak, startTime + attackSec)
    envGain.gain.linearRampToValueAtTime(peak * 0.9, noteOffTime)
    envGain.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + releaseSec)

    woodLowpass.connect(envGain)
    if (isSoloCello || ev.stringSide === 1) {
      envGain.connect(stringsRightInput)
    } else {
      envGain.connect(stringsLeftInput)
    }

    const oscSawA = ctx.createOscillator()
    oscSawA.type = 'sawtooth'
    oscSawA.detune.setValueAtTime(isSoloCello ? -3.6 : -7.4, startTime)

    const oscSawB = ctx.createOscillator()
    oscSawB.type = 'sawtooth'
    oscSawB.detune.setValueAtTime(isSoloCello ? 3.6 : 7.4, startTime)

    const oscTri = ctx.createOscillator()
    oscTri.type = 'triangle'
    oscTri.detune.setValueAtTime(1.2, startTime)

    oscSawA.frequency.setValueAtTime(startHz, startTime)
    oscSawB.frequency.setValueAtTime(startHz, startTime)
    oscTri.frequency.setValueAtTime(startHz, startTime)
    if (ev.slideFromHz !== undefined) {
      const glideEnd = startTime + (ev.slideDurationSec ?? 0.055)
      oscSawA.frequency.exponentialRampToValueAtTime(targetHz, glideEnd)
      oscSawB.frequency.exponentialRampToValueAtTime(targetHz, glideEnd)
      oscTri.frequency.exponentialRampToValueAtTime(targetHz, glideEnd)
    }

    const gSawA = ctx.createGain()
    gSawA.gain.value = 0.34
    const gSawB = ctx.createGain()
    gSawB.gain.value = 0.34
    const gTri = ctx.createGain()
    gTri.gain.value = 0.52

    oscSawA.connect(gSawA)
    oscSawB.connect(gSawB)
    oscTri.connect(gTri)
    gSawA.connect(woodLowpass)
    gSawB.connect(woodLowpass)
    gTri.connect(woodLowpass)

    let vibLfo: OscillatorNode | null = null
    let vibDepth: GainNode | null = null
    if (isSoloCello) {
      vibLfo = ctx.createOscillator()
      vibLfo.type = 'sine'
      vibLfo.frequency.setValueAtTime(4.85, startTime)
      vibDepth = ctx.createGain()
      const vibStart = startTime + 0.3
      vibDepth.gain.setValueAtTime(0, startTime)
      if (noteOffTime > vibStart + 0.06) {
        vibDepth.gain.setValueAtTime(0, vibStart)
        vibDepth.gain.linearRampToValueAtTime(12.0, Math.min(noteOffTime, vibStart + 0.38))
      }
      vibLfo.connect(vibDepth)
      vibDepth.connect(oscSawA.detune)
      vibDepth.connect(oscSawB.detune)
      vibDepth.connect(oscTri.detune)
      vibLfo.start(startTime)
      vibLfo.stop(stopTime)
    }

    oscSawA.start(startTime)
    oscSawB.start(startTime)
    oscTri.start(startTime)

    oscSawA.stop(stopTime)
    oscSawB.stop(stopTime)
    oscTri.stop(stopTime)

    oscTri.onended = () => {
      try {
        envGain.disconnect()
        vibDepth?.disconnect()
      } catch {
        // Safe cleanup
      }
    }

    registerVoice(now, stopTime, (when) => {
      try {
        oscSawA.stop(when)
        oscSawB.stop(when)
        oscTri.stop(when)
        vibLfo?.stop(when)
      } catch {
        // Already stopped
      }
    })
  }

  /**
   * 5. Dewdrop Celesta / Bell Harmonics:
   *    Pure bell-like 1f + 2.76f soft chime for morning mist & night stars.
   */
  const playCelesta = (ev: ScoreEvent, startTime: number, now: number): void => {
    const f = ev.freqHz
    const vel = ev.velocity
    const ringSec = clamp(ev.durationSec * 0.95 + 0.7, 1.3, 3.2)
    const stopTime = startTime + ringSec + 0.05

    const outGain = ctx.createGain()
    outGain.gain.value = 1.0
    outGain.connect(celestaInput)

    // 1f warm bell fundamental
    const oscFund = ctx.createOscillator()
    oscFund.type = 'sine'
    oscFund.frequency.setValueAtTime(f, startTime)
    const gFund = ctx.createGain()
    const fundPeak = 0.16 * Math.pow(vel, 1.15)
    gFund.gain.setValueAtTime(0.0001, startTime)
    gFund.gain.linearRampToValueAtTime(fundPeak, startTime + 0.004)
    gFund.gain.exponentialRampToValueAtTime(0.0001, startTime + ringSec)
    oscFund.connect(gFund)
    gFund.connect(outGain)

    // 2.76f struck-bar metallic bell shimmer overtone
    const oscChime = ctx.createOscillator()
    oscChime.type = 'sine'
    oscChime.frequency.setValueAtTime(f * 2.76, startTime)
    const gChime = ctx.createGain()
    const chimePeak = Math.max(0.0002, fundPeak * 0.28 * (0.55 + 0.45 * vel))
    gChime.gain.setValueAtTime(0.0001, startTime)
    gChime.gain.linearRampToValueAtTime(chimePeak, startTime + 0.0025)
    gChime.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.58, ringSec * 0.42))
    oscChime.connect(gChime)
    gChime.connect(outGain)

    oscFund.start(startTime)
    oscChime.start(startTime)
    oscFund.stop(stopTime)
    oscChime.stop(stopTime)

    oscFund.onended = () => {
      try {
        outGain.disconnect()
      } catch {
        // Safe cleanup
      }
    }

    registerVoice(now, stopTime, (when) => {
      try {
        oscFund.stop(when)
        oscChime.stop(when)
      } catch {
        // Already stopped
      }
    })
  }

  /**
   * 6. Expressive Tày Hát Then Multi-Formant Highland Vocalise (`hat_then_voice`):
   *    Blends fundamental `triangle` + soft 2nd-harmonic `sine` + gentle glottal warmth
   *    (lowpass-tamed `sawtooth` at low mix through `softSaturation` WaveShaper) into a
   *    parallel 3-formant `BiquadFilterNode('bandpass')` open highland `/a/–/ơ/` vowel bank
   *    (`F1 ≈ 660 Hz Q=5.5`, `F2 ≈ 1180 Hz Q=7.0`, `F3 ≈ 2520 Hz Q=9.0` + warm chest support)
   *    with subtle `3200 Hz` breathy air shimmer, natural delayed diaphragm vibrato (`5.2 Hz`,
   *    `±4.5 cents` after `0.20s`), and graceful pentatonic `luyến láy` vocal slurs.
   */
  const playHatThenVoice = (ev: ScoreEvent, startTime: number, now: number): void => {
    const targetHz = ev.freqHz
    const hasSlur = ev.slideFromHz !== undefined
    const startHz = ev.slideFromHz ?? targetHz * 0.995
    const glideDur = hasSlur ? (ev.slideDurationSec ?? 0.088) : 0.042
    const vel = ev.velocity
    const dur = ev.durationSec
    const attackSec = hasSlur ? 0.085 : 0.132
    const releaseSec = 0.32
    const noteOffTime = Math.max(startTime + attackSec + 0.06, startTime + dur)
    const stopTime = noteOffTime + releaseSec + 0.05

    // Lyrical vocal phrase envelope (gentle Studio Ghibli warmth — zero clicks)
    const envGain = ctx.createGain()
    const peak = 0.165 * Math.pow(vel, 1.08)
    const midSwellTime = startTime + attackSec + Math.min(0.45, Math.max(0.04, (noteOffTime - startTime - attackSec) * 0.45))
    envGain.gain.setValueAtTime(0.0001, startTime)
    envGain.gain.linearRampToValueAtTime(peak, startTime + attackSec)
    envGain.gain.linearRampToValueAtTime(peak * 1.05, midSwellTime)
    envGain.gain.linearRampToValueAtTime(Math.max(0.0002, peak * 0.86), noteOffTime)
    envGain.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + releaseSec)
    envGain.connect(hatThenInput)

    // Glottal source mix -> parallel 3-formant `/a/–/ơ/` vowel bank + chest fundamental warmth
    const glottalMix = ctx.createGain()
    glottalMix.gain.value = 1.0

    let vocalSourceOut: AudioNode = glottalMix
    if (typeof ctx.createWaveShaper === 'function') {
      const softSat = ctx.createWaveShaper()
      softSat.curve = GLOTTAL_SOFT_SAT_CURVE
      softSat.oversample = 'none'
      glottalMix.connect(softSat)
      vocalSourceOut = softSat
    }

    // Parallel 3-Formant `BiquadFilterNode('bandpass')` Vowel Bank (`/ơ/` blooming gently into open `/a/`)
    const f1Band = ctx.createBiquadFilter()
    f1Band.type = 'bandpass'
    f1Band.frequency.setValueAtTime(638, startTime)
    f1Band.frequency.exponentialRampToValueAtTime(660, startTime + 0.14)
    f1Band.Q.value = 5.5
    const f1Gain = ctx.createGain()
    f1Gain.gain.value = 0.9

    const f2Band = ctx.createBiquadFilter()
    f2Band.type = 'bandpass'
    f2Band.frequency.setValueAtTime(1148, startTime)
    f2Band.frequency.exponentialRampToValueAtTime(1180, startTime + 0.14)
    f2Band.Q.value = 7.0
    const f2Gain = ctx.createGain()
    f2Gain.gain.value = 0.46

    const f3Band = ctx.createBiquadFilter()
    f3Band.type = 'bandpass'
    f3Band.frequency.setValueAtTime(2520, startTime)
    f3Band.Q.value = 9.0
    const f3Gain = ctx.createGain()
    f3Gain.gain.value = 0.18

    // Warm chest resonance support so highland pentatonic fundamentals (D4–B4) stay full & never nasal
    const chestBody = ctx.createBiquadFilter()
    chestBody.type = 'lowpass'
    chestBody.frequency.setValueAtTime(520, startTime)
    chestBody.Q.value = 0.65
    const chestGain = ctx.createGain()
    chestGain.gain.value = 0.42

    vocalSourceOut.connect(f1Band)
    f1Band.connect(f1Gain)
    f1Gain.connect(envGain)

    vocalSourceOut.connect(f2Band)
    f2Band.connect(f2Gain)
    f2Gain.connect(envGain)

    vocalSourceOut.connect(f3Band)
    f3Band.connect(f3Gain)
    f3Gain.connect(envGain)

    vocalSourceOut.connect(chestBody)
    chestBody.connect(chestGain)
    chestGain.connect(envGain)

    // Fundamental `triangle` + soft 2nd-harmonic `sine` + low-mix filtered glottal `sawtooth`
    const oscTri = ctx.createOscillator()
    oscTri.type = 'triangle'
    oscTri.frequency.setValueAtTime(startHz, startTime)
    oscTri.frequency.exponentialRampToValueAtTime(targetHz, startTime + glideDur)
    const gTri = ctx.createGain()
    gTri.gain.value = 0.62
    oscTri.connect(gTri)
    gTri.connect(glottalMix)

    const osc2f = ctx.createOscillator()
    osc2f.type = 'sine'
    osc2f.frequency.setValueAtTime(startHz * 2, startTime)
    osc2f.frequency.exponentialRampToValueAtTime(targetHz * 2, startTime + glideDur)
    const g2f = ctx.createGain()
    g2f.gain.value = 0.28
    osc2f.connect(g2f)
    g2f.connect(glottalMix)

    const oscSaw = ctx.createOscillator()
    oscSaw.type = 'sawtooth'
    oscSaw.frequency.setValueAtTime(startHz, startTime)
    oscSaw.frequency.exponentialRampToValueAtTime(targetHz, startTime + glideDur)
    oscSaw.detune.setValueAtTime(-1.2, startTime)
    const sawTame = ctx.createBiquadFilter()
    sawTame.type = 'lowpass'
    sawTame.frequency.setValueAtTime(clamp(targetHz * 5.0, 1450, 3200), startTime)
    sawTame.Q.value = 0.6
    const gSaw = ctx.createGain()
    gSaw.gain.value = 0.15
    oscSaw.connect(sawTame)
    sawTame.connect(gSaw)
    gSaw.connect(glottalMix)

    // Natural delayed diaphragm vibrato (5.2 Hz, ±4.5 cents ramping in after 0.20s)
    const vibLfo = ctx.createOscillator()
    vibLfo.type = 'sine'
    vibLfo.frequency.setValueAtTime(5.2, startTime)
    const vibDepth = ctx.createGain()
    const vibOnset = startTime + 0.2
    vibDepth.gain.setValueAtTime(0, startTime)
    if (noteOffTime > vibOnset + 0.04) {
      vibDepth.gain.setValueAtTime(0, vibOnset)
      vibDepth.gain.linearRampToValueAtTime(4.5, Math.min(noteOffTime, vibOnset + 0.26))
    }
    vibLfo.connect(vibDepth)
    vibDepth.connect(oscTri.detune)
    vibDepth.connect(osc2f.detune)
    vibDepth.connect(oscSaw.detune)

    // Subtle breathy vocal air shimmer from `sharedBuffers.pinkNoise` bandpass at 3200 Hz
    const airSrc = ctx.createBufferSource()
    airSrc.buffer = sharedBuffers.pinkNoise
    airSrc.loop = true
    const airBand = ctx.createBiquadFilter()
    airBand.type = 'bandpass'
    airBand.frequency.setValueAtTime(3200, startTime)
    airBand.Q.value = 2.8
    const airGain = ctx.createGain()
    const airPeak = Math.max(0.0002, (hasSlur ? 0.009 : 0.014) * vel)
    const airSustain = Math.max(0.00015, 0.0055 * vel)
    airGain.gain.setValueAtTime(0.0001, startTime)
    airGain.gain.linearRampToValueAtTime(airPeak, startTime + 0.024)
    airGain.gain.exponentialRampToValueAtTime(airSustain, startTime + 0.09)
    airGain.gain.setValueAtTime(airSustain, Math.max(startTime + 0.092, noteOffTime))
    airGain.gain.exponentialRampToValueAtTime(0.0001, noteOffTime + releaseSec * 0.85)
    airSrc.connect(airBand)
    airBand.connect(airGain)
    airGain.connect(hatThenInput)

    oscTri.start(startTime)
    osc2f.start(startTime)
    oscSaw.start(startTime)
    vibLfo.start(startTime)
    airSrc.start(startTime, nextNoiseOffset())

    oscTri.stop(stopTime)
    osc2f.stop(stopTime)
    oscSaw.stop(stopTime)
    vibLfo.stop(stopTime)
    airSrc.stop(stopTime)

    oscTri.onended = () => {
      try {
        envGain.disconnect()
        airGain.disconnect()
        vibDepth.disconnect()
      } catch {
        // Safe cleanup
      }
    }

    registerVoice(now, stopTime, (when) => {
      try {
        oscTri.stop(when)
        osc2f.stop(when)
        oscSaw.stop(when)
        vibLfo.stop(when)
        airSrc.stop(when)
      } catch {
        // Already stopped
      }
    })
  }

  /**
   * 7. Authentic Tày Chùm Xóc Nhạc (`xoc_nhac` — Ceremonial Brass Jingle-Ring & Gourd/Foot Pulse):
   *    Delicate ceremonial brass ring jingle (`3` high-Q metallic partials around `2920 Hz`,
   *    `4180 Hz`, `5640 Hz` + tiny filtered pink-noise shimmer at `4800 Hz`, `0.09s` decay,
   *    plus soft `185 Hz` foot-pulse warmth) gently marking beats alongside *Đàn Tính*.
   */
  const playXocNhac = (ev: ScoreEvent, startTime: number, now: number): void => {
    const vel = ev.velocity
    const ratio = clamp(ev.freqHz / 185, 0.92, 1.08)
    const attackSec = 0.009 // Smooth >= 0.008s cascade ring brush attack (zero clicks)
    const decayEnd = startTime + attackSec + 0.09
    const stopTime = decayEnd + 0.045

    const outGain = ctx.createGain()
    outGain.gain.value = 1.0
    outGain.connect(xocNhacInput)

    // High-Q metallic ring cluster resonance shaping the 3 brass ring partials
    const ringResonator = ctx.createBiquadFilter()
    ringResonator.type = 'peaking'
    ringResonator.frequency.setValueAtTime(4180 * ratio, startTime)
    ringResonator.Q.value = 6.5
    ringResonator.gain.value = 2.4
    ringResonator.connect(outGain)

    const p1 = ctx.createOscillator()
    p1.type = 'sine'
    p1.frequency.setValueAtTime(2920 * ratio, startTime)
    const g1 = ctx.createGain()
    const peak1 = Math.max(0.0002, 0.042 * vel)
    g1.gain.setValueAtTime(0.0001, startTime)
    g1.gain.linearRampToValueAtTime(peak1, startTime + attackSec)
    g1.gain.exponentialRampToValueAtTime(0.0001, decayEnd)
    p1.connect(g1)
    g1.connect(ringResonator)

    const p2 = ctx.createOscillator()
    p2.type = 'sine'
    p2.frequency.setValueAtTime(4180 * ratio, startTime)
    const g2 = ctx.createGain()
    const peak2 = Math.max(0.0002, 0.03 * vel)
    g2.gain.setValueAtTime(0.0001, startTime)
    g2.gain.linearRampToValueAtTime(peak2, startTime + attackSec + 0.0015)
    g2.gain.exponentialRampToValueAtTime(0.0001, decayEnd - 0.006)
    p2.connect(g2)
    g2.connect(ringResonator)

    const p3 = ctx.createOscillator()
    p3.type = 'sine'
    p3.frequency.setValueAtTime(5640 * ratio, startTime)
    const g3 = ctx.createGain()
    const peak3 = Math.max(0.0002, 0.019 * vel)
    g3.gain.setValueAtTime(0.0001, startTime)
    g3.gain.linearRampToValueAtTime(peak3, startTime + attackSec + 0.0025)
    g3.gain.exponentialRampToValueAtTime(0.0001, decayEnd - 0.012)
    p3.connect(g3)
    g3.connect(ringResonator)

    // Tiny filtered pink-noise brass ring shimmer around 4800 Hz (0.09s decay)
    const shimmerSrc = ctx.createBufferSource()
    shimmerSrc.buffer = sharedBuffers.pinkNoise
    const shimmerBand = ctx.createBiquadFilter()
    shimmerBand.type = 'bandpass'
    shimmerBand.frequency.setValueAtTime(4800 * ratio, startTime)
    shimmerBand.Q.value = 5.2
    const shimmerGain = ctx.createGain()
    const shimmerPeak = Math.max(0.0002, 0.028 * vel)
    shimmerGain.gain.setValueAtTime(0.0001, startTime)
    shimmerGain.gain.linearRampToValueAtTime(shimmerPeak, startTime + attackSec)
    shimmerGain.gain.exponentialRampToValueAtTime(0.0001, decayEnd)
    shimmerSrc.connect(shimmerBand)
    shimmerBand.connect(shimmerGain)
    shimmerGain.connect(outGain)

    // Soft 185 Hz ceremonial foot-pulse / hollow gourd warmth
    const pulseOsc = ctx.createOscillator()
    pulseOsc.type = 'sine'
    pulseOsc.frequency.setValueAtTime(185 * ratio, startTime)
    pulseOsc.frequency.exponentialRampToValueAtTime(140 * ratio, startTime + 0.078)
    const pulseLowpass = ctx.createBiquadFilter()
    pulseLowpass.type = 'lowpass'
    pulseLowpass.frequency.setValueAtTime(340, startTime)
    pulseLowpass.Q.value = 0.7
    const pulseGain = ctx.createGain()
    const pulsePeak = Math.max(0.0002, 0.05 * vel)
    pulseGain.gain.setValueAtTime(0.0001, startTime)
    pulseGain.gain.linearRampToValueAtTime(pulsePeak, startTime + attackSec)
    pulseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + attackSec + 0.085)
    pulseOsc.connect(pulseLowpass)
    pulseLowpass.connect(pulseGain)
    pulseGain.connect(outGain)

    p1.start(startTime)
    p2.start(startTime)
    p3.start(startTime)
    pulseOsc.start(startTime)
    shimmerSrc.start(startTime, nextNoiseOffset(), 0.13)

    p1.stop(stopTime)
    p2.stop(stopTime)
    p3.stop(stopTime)
    pulseOsc.stop(stopTime)

    p1.onended = () => {
      try {
        outGain.disconnect()
      } catch {
        // Safe cleanup
      }
    }

    registerVoice(now, stopTime, (when) => {
      try {
        p1.stop(when)
        p2.stop(when)
        p3.stop(when)
        pulseOsc.stop(when)
      } catch {
        // Already stopped
      }
    })
  }

  const triggerScoreEvent = (ev: ScoreEvent, startTime: number, now: number): void => {
    connectSynthStageIfNeeded()
    switch (ev.instrument) {
      case 'piano':
        playFeltPiano(ev, startTime, now)
        break
      case 'dan_tinh':
        playDanTinh(ev, startTime, now)
        break
      case 'sao_truc':
        playSaoTruc(ev, startTime, now)
        break
      case 'hat_then_voice':
        playHatThenVoice(ev, startTime, now)
        break
      case 'xoc_nhac':
        playXocNhac(ev, startTime, now)
        break
      case 'cello':
      case 'strings':
        playChamberStrings(ev, startTime, now)
        break
      case 'celesta':
        playCelesta(ev, startTime, now)
        break
    }
  }

  // --------------------------------------------------------------------------
  // 4. Dual-Deck Seamless `.ogg` Overlap Crossfader + Offline Synth Fallback
  // --------------------------------------------------------------------------
  interface AssetDeckHandle {
    source: AudioBufferSourceNode
    gainNode: GainNode
    endTime: number
  }

  let initialized = false
  let audioStarted = false
  let musicMode: NaHangMusicMode = 'auto_diurnal'
  let lastObservedDiurnal: DiurnalPresetId = 'day'
  let lastKnownAudioTime = 0
  let activeSuiteId: NaHangMusicSuiteId = 'day'
  let pendingSuiteId: NaHangMusicSuiteId | null = null
  let pendingFadeInSec = DIURNAL_FADE_IN_SEC
  let transitionCompleteTime = 0

  const cueIndices: Record<NaHangMusicSuiteId, number> = {
    signature_theme: 0,
    dawn: 0,
    day: 0,
    golden_sunset: 0,
    night: 0,
    hat_then_dan_tinh: 0,
  }

  const movementCursors: Record<NaHangMusicSuiteId, number> = {
    signature_theme: 0,
    dawn: 0,
    day: 0,
    golden_sunset: 0,
    night: 0,
    hat_then_dan_tinh: 0,
  }

  let isResting = false
  let cueStartTime = 0
  let eventCursor = 0
  let restEndTime = 0
  let currentDuckingDb = 0
  let lastAppliedDuckingDb = 999

  interface StreamDeckSlot {
    el: HTMLAudioElement
    mediaNode: MediaElementAudioSourceNode
    gainNode: GainNode
    pauseTimer: ReturnType<typeof setTimeout> | null
  }

  let streamDisabledByError = false
  const canStreamMediaElementBgm = (() => {
    if (
      !assetBank ||
      typeof window === 'undefined' ||
      typeof Audio !== 'function' ||
      typeof ctx.createMediaElementSource !== 'function' ||
      /jsdom/i.test(typeof navigator !== 'undefined' ? navigator.userAgent || '' : '')
    ) {
      return false
    }
    try {
      const probe = new Audio()
      if (typeof probe.canPlayType === 'function') {
        return Boolean(probe.canPlayType('audio/ogg; codecs="vorbis"') || probe.canPlayType('audio/ogg'))
      }
    } catch {
      return false
    }
    return true
  })()

  const streamDecks: [StreamDeckSlot | null, StreamDeckSlot | null] = [null, null]
  let activeStreamSlot: 0 | 1 = 1
  let activeStreamDeck: StreamDeckSlot | null = null
  let activeTrackIsStreaming = false
  let streamCrossfadeTriggered = false
  let lastStreamPlayRetryTime = -10

  let activeDeck: AssetDeckHandle | null = null
  const fadingOutDecks: AssetDeckHandle[] = []
  let activeTrackUsingAsset = false
  let activeAssetBuffer: AudioBuffer | null = null
  let activeAssetDurationSec = 0
  let activeAssetId = SUITE_BGM_PLAYLISTS.day[0].assetId
  let activeAssetTitle = SUITE_BGM_PLAYLISTS.day[0].title
  const subscribedAssetIds = new Set<string>()

  const fallbackFromStreamingToSynth = (now: number): void => {
    if (streamDisabledByError) return
    streamDisabledByError = true
    stopAllAssetDecksAt(now)
    const target = resolveTargetSuite(lastObservedDiurnal)
    beginCue(target, now + 0.04, true, MODE_SWITCH_FADE_IN_SEC)
  }

  const getOrCreateStreamDeck = (slotIdx: 0 | 1): StreamDeckSlot => {
    const existing = streamDecks[slotIdx]
    if (existing) {
      if (existing.pauseTimer !== null) {
        clearTimeout(existing.pauseTimer)
        existing.pauseTimer = null
      }
      return existing
    }
    const el = new Audio()
    el.preload = 'metadata'
    el.loop = false
    el.onerror = () => {
      if (el.error) {
        fallbackFromStreamingToSynth(Math.max(ctx.currentTime || 0, lastKnownAudioTime))
      }
    }
    const mediaNode = ctx.createMediaElementSource(el)
    const gainNode = ctx.createGain()
    gainNode.gain.value = 0.0001
    mediaNode.connect(gainNode)
    gainNode.connect(suiteCrossfadeGain)
    const created: StreamDeckSlot = {
      el,
      mediaNode,
      gainNode,
      pauseTimer: null,
    }
    streamDecks[slotIdx] = created
    return created
  }

  const fadeOutStreamingDeck = (deck: StreamDeckSlot, now: number, fadeSec: number): void => {
    if (deck.pauseTimer !== null) {
      clearTimeout(deck.pauseTimer)
      deck.pauseTimer = null
    }
    const p = deck.gainNode.gain
    const held = clamp(p.value || ASSET_TRACK_TRIM_GAIN, 0.0001, ASSET_TRACK_TRIM_GAIN)
    p.cancelScheduledValues(now)
    p.setValueAtTime(held, now)
    if (fadeSec > 0.02) {
      p.linearRampToValueAtTime(0.0001, now + fadeSec)
      deck.pauseTimer = setTimeout(() => {
        deck.pauseTimer = null
        try {
          deck.el.pause()
        } catch {
          // Ignore pause errors
        }
      }, Math.ceil((fadeSec + 0.15) * 1000))
    } else {
      p.setValueAtTime(0.0001, now)
      try {
        deck.el.pause()
      } catch {
        // Ignore pause errors
      }
    }
  }

  const launchStreamingMovement = (
    movement: BgmMovementSpec,
    cursor: number,
    startAt: number,
    fadeInTrackSec: number,
  ): void => {
    disconnectSynthStage()
    const nextSlot: 0 | 1 = activeStreamSlot === 0 ? 1 : 0
    const deck = getOrCreateStreamDeck(nextSlot)
    const targetUrl = resolveAssetUrl(`/assets/na_hang_audio/bgm/${movement.assetId}.ogg`)
    if (!deck.el.src.endsWith(targetUrl)) {
      deck.el.src = targetUrl
    }
    try {
      deck.el.currentTime = 0
    } catch {
      // Metadata still opening
    }

    const gp = deck.gainNode.gain
    gp.cancelScheduledValues(startAt)
    if (fadeInTrackSec > 0.02) {
      gp.setValueAtTime(0.0001, startAt)
      gp.linearRampToValueAtTime(ASSET_TRACK_TRIM_GAIN, startAt + fadeInTrackSec)
    } else {
      gp.setValueAtTime(ASSET_TRACK_TRIM_GAIN, startAt)
    }

    if (ctx.state === 'running') {
      lastStreamPlayRetryTime = startAt
      void deck.el.play().catch((err: unknown) => {
        const errName = (err as { name?: string } | null)?.name
        if (deck.el.error || errName === 'NotSupportedError') {
          fallbackFromStreamingToSynth(Math.max(ctx.currentTime || 0, lastKnownAudioTime))
        }
      })
    }

    activeStreamSlot = nextSlot
    activeStreamDeck = deck
    activeTrackUsingAsset = true
    activeTrackIsStreaming = true
    streamCrossfadeTriggered = false
    activeAssetId = movement.assetId
    activeAssetTitle = movement.title
    activeAssetDurationSec = 210
    movementCursors[activeSuiteId] = cursor
    cueStartTime = startAt
    isResting = false
  }

  const stopSingleDeck = (deck: AssetDeckHandle, when: number): void => {
    try {
      deck.source.stop(Math.max(0, when))
    } catch {
      try {
        deck.source.disconnect()
        deck.gainNode.disconnect()
      } catch {
        // Ignore already disconnected
      }
    }
  }

  const pruneFadingOutDecks = (now: number): void => {
    let writeIdx = 0
    for (let i = 0; i < fadingOutDecks.length; i++) {
      if (fadingOutDecks[i].endTime > now) {
        fadingOutDecks[writeIdx++] = fadingOutDecks[i]
      }
    }
    fadingOutDecks.length = writeIdx
  }

  const stopAllAssetDecksAt = (when: number): void => {
    if (activeStreamDeck) {
      fadeOutStreamingDeck(activeStreamDeck, when, 0)
      activeStreamDeck = null
    }
    for (let s = 0; s < 2; s++) {
      const sd = streamDecks[s]
      if (sd) {
        if (sd.pauseTimer !== null) {
          clearTimeout(sd.pauseTimer)
          sd.pauseTimer = null
        }
        try {
          sd.el.pause()
        } catch {
          // Ignore pause errors
        }
      }
    }
    activeTrackIsStreaming = false
    streamCrossfadeTriggered = false

    if (activeDeck) {
      stopSingleDeck(activeDeck, when)
      activeDeck = null
    }
    for (let i = 0; i < fadingOutDecks.length; i++) {
      stopSingleDeck(fadingOutDecks[i], when)
    }
    fadingOutDecks.length = 0
    activeTrackUsingAsset = false
    activeAssetBuffer = null
    activeAssetDurationSec = 0
  }

  const stopAllPlaybackAt = (when: number): void => {
    stopAllVoicesAt(when)
    stopAllAssetDecksAt(when)
  }

  const pickAvailableMovement = (
    suiteId: NaHangMusicSuiteId,
    preferredCursor: number,
  ): { cursor: number; movement: BgmMovementSpec; buffer: AudioBuffer } | null => {
    if (!assetBank) return null
    const playlist = SUITE_BGM_PLAYLISTS[suiteId]
    const n = playlist.length
    const base = ((preferredCursor % n) + n) % n
    for (let k = 0; k < n; k++) {
      const idx = (base + k) % n
      const mov = playlist[idx]
      const buf = assetBank.getBuffer(mov.assetId)
      if (buf && buf.duration > 0.25) {
        return { cursor: idx, movement: mov, buffer: buf }
      }
    }
    return null
  }

  const launchDeck = (
    buf: AudioBuffer,
    movement: BgmMovementSpec,
    cursor: number,
    startAt: number,
    fadeInTrackSec: number,
  ): void => {
    pruneFadingOutDecks(startAt)
    const dur = Math.max(0.35, buf.duration)
    const trackGain = ctx.createGain()
    if (fadeInTrackSec > 0) {
      trackGain.gain.setValueAtTime(0.0001, startAt)
      trackGain.gain.linearRampToValueAtTime(ASSET_TRACK_TRIM_GAIN, startAt + fadeInTrackSec)
    } else {
      trackGain.gain.setValueAtTime(ASSET_TRACK_TRIM_GAIN, startAt)
    }
    // Strictly non-spatial 2ch stereo path -> suiteCrossfadeGain -> masterScoreTrim -> duckingGain -> musicDestination
    trackGain.connect(suiteCrossfadeGain)

    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = false
    src.connect(trackGain)
    src.start(startAt)

    const deck: AssetDeckHandle = {
      source: src,
      gainNode: trackGain,
      endTime: startAt + dur + 0.1,
    }

    src.onended = () => {
      if (activeDeck === deck) {
        activeDeck = null
      }
      try {
        src.disconnect()
        trackGain.disconnect()
      } catch {
        // Safe cleanup
      }
    }

    activeDeck = deck
    disconnectSynthStage()
    activeTrackUsingAsset = true
    activeTrackIsStreaming = false
    activeAssetBuffer = buf
    activeAssetDurationSec = dur
    activeAssetId = movement.assetId
    activeAssetTitle = movement.title
    movementCursors[activeSuiteId] = cursor
    cueStartTime = startAt
    isResting = false

    // Warm-prefetch the next movement in this suite's playlist so Dual-Deck crossfade is instant
    const playlist = SUITE_BGM_PLAYLISTS[activeSuiteId]
    if (assetBank && playlist.length > 1) {
      const nextMov = playlist[(cursor + 1) % playlist.length]
      assetBank.getBuffer(nextMov.assetId)
    }
  }

  const crossfadeToNextMovementDeck = (now: number, overlapSec: number): void => {
    const outgoing = activeDeck
    activeDeck = null
    if (outgoing) {
      if (now < cueStartTime + activeAssetDurationSec) {
        const outParam = outgoing.gainNode.gain
        const heldOut = clamp(outParam.value || ASSET_TRACK_TRIM_GAIN, 0.0001, ASSET_TRACK_TRIM_GAIN)
        outParam.cancelScheduledValues(now)
        outParam.setValueAtTime(heldOut, now)
        outParam.linearRampToValueAtTime(0.0001, now + overlapSec)
        const stopAt = now + overlapSec + 0.08
        outgoing.endTime = stopAt
        stopSingleDeck(outgoing, stopAt)
        pruneFadingOutDecks(now)
        fadingOutDecks.push(outgoing)
      } else {
        stopSingleDeck(outgoing, now)
      }
    }

    const playlist = SUITE_BGM_PLAYLISTS[activeSuiteId]
    const nextPreferredCursor = (movementCursors[activeSuiteId] + 1) % playlist.length
    const resolved = pickAvailableMovement(activeSuiteId, nextPreferredCursor)

    const startAt = now + 0.005
    if (resolved) {
      launchDeck(resolved.buffer, resolved.movement, resolved.cursor, startAt, overlapSec)
    } else if (activeAssetBuffer && activeAssetBuffer.duration > 0.25) {
      const curIdx = movementCursors[activeSuiteId] % playlist.length
      launchDeck(activeAssetBuffer, playlist[curIdx], curIdx, startAt, overlapSec)
    }
    // Subscribe to any secondary movement in the playlist that may still be decoding
    ensureAssetReadySubscriptions(activeSuiteId)
  }

  const ensureAssetReadySubscriptions = (suiteId: NaHangMusicSuiteId): void => {
    if (!assetBank) return
    const playlist = SUITE_BGM_PLAYLISTS[suiteId]
    for (let i = 0; i < playlist.length; i++) {
      const movement = playlist[i]
      const movCursor = i
      const subKey = `${suiteId}:${movement.assetId}`
      if (subscribedAssetIds.has(subKey)) continue
      subscribedAssetIds.add(subKey)
      assetBank.onAssetReady(movement.assetId, (decodedBuf) => {
        if (
          disposed ||
          !audioStarted ||
          pendingSuiteId !== null ||
          activeSuiteId !== suiteId ||
          activeTrackUsingAsset ||
          decodedBuf.duration <= 0.25
        ) {
          return
        }
        if (ctx.state === 'suspended' && (ctx.currentTime || 0) <= 0 && lastKnownAudioTime <= 0) {
          return
        }
        const swapNow = Math.max(ctx.currentTime || 0, lastKnownAudioTime) + 0.02
        if (isResting) {
          const suiteParam = suiteCrossfadeGain.gain
          suiteParam.cancelScheduledValues(swapNow)
          suiteParam.setValueAtTime(0.0001, swapNow)
          suiteParam.linearRampToValueAtTime(1.0, swapNow + DIURNAL_FADE_IN_SEC)
          synthSubmixGain.gain.cancelScheduledValues(swapNow)
          synthSubmixGain.gain.setValueAtTime(0.0001, swapNow)
          launchDeck(decodedBuf, movement, movCursor, swapNow, 0)
          return
        }
        const synthParam = synthSubmixGain.gain
        const heldSynth = clamp(synthParam.value || 1.0, 0.0001, 1.0)
        synthParam.cancelScheduledValues(swapNow)
        synthParam.setValueAtTime(heldSynth, swapNow)
        synthParam.linearRampToValueAtTime(0.0001, swapNow + ASSET_HOTSWAP_CROSSFADE_SEC)
        stopAllVoicesAt(swapNow + ASSET_HOTSWAP_CROSSFADE_SEC + 0.05)
        launchDeck(decodedBuf, movement, movCursor, swapNow, ASSET_HOTSWAP_CROSSFADE_SEC)
      })
    }
  }

  const resolveTargetSuite = (diurnal: DiurnalPresetId): NaHangMusicSuiteId =>
    musicMode === 'hat_then_dan_tinh'
      ? 'hat_then_dan_tinh'
      : musicMode === 'signature_theme'
        ? 'signature_theme'
        : diurnal

  const getActiveCue = (): ChamberCueSpec => {
    const suite = MUSIC_SUITES[activeSuiteId]
    const idx = cueIndices[activeSuiteId] % suite.cues.length
    return suite.cues[idx]
  }

  const beginCue = (
    suiteId: NaHangMusicSuiteId,
    startAt: number,
    fadeFromZero: boolean,
    fadeInSec = DIURNAL_FADE_IN_SEC,
  ): void => {
    stopAllAssetDecksAt(startAt)
    activeSuiteId = suiteId
    pendingSuiteId = null
    isResting = false
    cueStartTime = startAt
    eventCursor = 0

    const param = suiteCrossfadeGain.gain
    param.cancelScheduledValues(startAt)
    if (fadeFromZero) {
      param.setValueAtTime(0.0001, startAt)
      param.linearRampToValueAtTime(1.0, startAt + fadeInSec)
    } else {
      param.setTargetAtTime(1.0, startAt, 0.25)
    }

    const preferredCursor = movementCursors[suiteId]
    const resolved = pickAvailableMovement(suiteId, preferredCursor)
    const synthParam = synthSubmixGain.gain
    synthParam.cancelScheduledValues(startAt)
    if (resolved) {
      synthParam.setValueAtTime(0.0001, startAt)
      launchDeck(resolved.buffer, resolved.movement, resolved.cursor, startAt, 0)
      ensureAssetReadySubscriptions(suiteId)
    } else if (!streamDisabledByError && canStreamMediaElementBgm) {
      synthParam.setValueAtTime(0.0001, startAt)
      const playlist = SUITE_BGM_PLAYLISTS[suiteId]
      const idx = ((preferredCursor % playlist.length) + playlist.length) % playlist.length
      launchStreamingMovement(playlist[idx], idx, startAt, 0)
    } else {
      const playlist = SUITE_BGM_PLAYLISTS[suiteId]
      const fallbackMov = playlist[preferredCursor % playlist.length]
      activeAssetId = fallbackMov.assetId
      activeAssetTitle = fallbackMov.title

      const bankStats = assetBank?.getStats()
      const expectingBrowserAsset =
        Boolean(assetBank) &&
        typeof fetch === 'function' &&
        bankStats !== undefined &&
        !bankStats.ready &&
        bankStats.failedCount === 0
      // Hold procedural synth muted briefly while .ogg BGM finishes decoding so code music never leaks first
      synthParam.setValueAtTime(expectingBrowserAsset ? 0.0001 : 1.0, startAt)
      if (expectingBrowserAsset) {
        synthParam.setValueAtTime(0.0001, startAt + ASSET_WAIT_GRACE_SEC)
        synthParam.linearRampToValueAtTime(1.0, startAt + ASSET_WAIT_GRACE_SEC + 0.4)
      }
      ensureAssetReadySubscriptions(suiteId)
    }
  }

  const enterBreathingRest = (now: number, restDurationSec: number): void => {
    isResting = true
    restEndTime = now + restDurationSec
    const param = suiteCrossfadeGain.gain
    param.cancelScheduledValues(now)
    param.setTargetAtTime(0.0001, now, 0.42)
  }

  const setMusicMode = (nextMode: NaHangMusicMode): void => {
    if (disposed || nextMode === musicMode) return
    musicMode = nextMode
    if (nextMode === 'hat_then_dan_tinh') {
      cueIndices.hat_then_dan_tinh = 0
      movementCursors.hat_then_dan_tinh = 0
    } else if (nextMode === 'signature_theme') {
      cueIndices.signature_theme = 0
      movementCursors.signature_theme = 0
    }
    const targetSuite = resolveTargetSuite(lastObservedDiurnal)

    if (!audioStarted || (ctx.state === 'suspended' && ctx.currentTime <= 0 && lastKnownAudioTime <= 0)) {
      activeSuiteId = targetSuite
      pendingSuiteId = null
      isResting = false
      return
    }

    const now = Math.max(ctx.currentTime || 0, lastKnownAudioTime)
    if (isResting) {
      beginCue(targetSuite, now + 0.04, true, MODE_SWITCH_FADE_IN_SEC)
      return
    }

    if (targetSuite === activeSuiteId && pendingSuiteId === null) {
      return
    }

    // Smooth 1.2s mode-switch crossfade regardless of diurnal preset
    pendingSuiteId = targetSuite
    pendingFadeInSec = MODE_SWITCH_FADE_IN_SEC
    transitionCompleteTime = now + MODE_SWITCH_FADE_OUT_SEC
    const param = suiteCrossfadeGain.gain
    const heldGain = clamp(param.value || 1.0, 0.0001, 1.0)
    param.cancelScheduledValues(now)
    param.setValueAtTime(heldGain, now)
    param.linearRampToValueAtTime(0.0001, transitionCompleteTime)
  }

  const getMusicMode = (): NaHangMusicMode => musicMode

  const computeTargetDuckingDb = (frame: AudioFrameContext): number => {
    // Spillway cascade roar proximity ducking: up to -6.5 dB right beside roaring spillway
    const cascadeFactor = clamp(frame.cascadeRoarProximity, 0, 1)
    const cascadeDb = -6.5 * cascadeFactor

    // Monsoon storm & heavy tropical rain ducking: up to -5.5 dB
    const rainFactor = clamp(frame.rainIntensity, 0, 1)
    const weatherSeverity =
      frame.weather === 'monsoon_storm'
        ? 1.0
        : frame.weather === 'tropical_rain'
          ? 0.62
          : frame.weather === 'sun_shower_rainbow'
            ? 0.24
            : 0.0
    const stormSeverity = clamp(Math.max(rainFactor, weatherSeverity * 0.88 + rainFactor * 0.12), 0, 1)
    const stormDb = -5.5 * stormSeverity

    return clamp(cascadeDb + stormDb, -9.0, 0.0)
  }

  const update = (frame: AudioFrameContext): void => {
    if (disposed) return

    lastObservedDiurnal = frame.diurnal
    const now = Number.isFinite(frame.audioTime) && frame.audioTime >= 0 ? frame.audioTime : ctx.currentTime
    lastKnownAudioTime = now
    const targetSuite = resolveTargetSuite(frame.diurnal)

    // 1. Smooth cascade & monsoon-storm ducking (completely independent of listener orientation!)
    const targetDuckDb = computeTargetDuckingDb(frame)
    if (!initialized) {
      currentDuckingDb = targetDuckDb
      activeSuiteId = targetSuite
      initialized = true
    } else {
      const safeDt = clamp(frame.dt > 0 ? frame.dt : 1 / 60, 0.001, 0.5)
      const alpha = 1.0 - Math.exp(-safeDt / 0.22)
      currentDuckingDb += (targetDuckDb - currentDuckingDb) * alpha
      if (Math.abs(targetDuckDb - currentDuckingDb) < 0.005) {
        currentDuckingDb = targetDuckDb
      }
    }

    if (Math.abs(currentDuckingDb - lastAppliedDuckingDb) > 0.002) {
      lastAppliedDuckingDb = currentDuckingDb
      duckingGain.gain.setTargetAtTime(dbToLinear(currentDuckingDb), now, 0.075)
    }

    // Hold oscillator scheduling while browser autoplay gate keeps AudioContext suspended at t = 0
    if (ctx.state === 'suspended' && now <= 0) {
      if (targetSuite !== activeSuiteId) {
        activeSuiteId = targetSuite
        pendingSuiteId = null
        isResting = false
      }
      return
    }

    if (!audioStarted) {
      audioStarted = true
      beginCue(activeSuiteId, now + 0.04, true)
    }

    // 2. Graceful crossfade when `targetSuite` changes (1.8s diurnal crossfade or 1.2s mode switch)
    if (pendingSuiteId !== null) {
      if (targetSuite !== pendingSuiteId) {
        pendingSuiteId = targetSuite
      }
      if (now >= transitionCompleteTime) {
        stopAllPlaybackAt(now)
        beginCue(pendingSuiteId, now + 0.04, true, pendingFadeInSec)
      } else {
        return
      }
    } else if (targetSuite !== activeSuiteId) {
      if (isResting) {
        // Already silent in valley breathing rest -> switch cleanly into the new suite
        beginCue(targetSuite, now + 0.05, true)
      } else {
        pendingSuiteId = targetSuite
        pendingFadeInSec = DIURNAL_FADE_IN_SEC
        transitionCompleteTime = now + DIURNAL_FADE_OUT_SEC
        const param = suiteCrossfadeGain.gain
        const heldGain = clamp(param.value || 1.0, 0.0001, 1.0)
        param.cancelScheduledValues(now)
        param.setValueAtTime(heldGain, now)
        param.linearRampToValueAtTime(0.0001, transitionCompleteTime)
        return
      }
    }

    // 3a. Dual-Deck Seamless Overlap Crossfader (`Deck A <-> Deck B`) for 2ch Stereo `.ogg` Movements
    if (activeTrackUsingAsset) {
      if (activeTrackIsStreaming && activeStreamDeck) {
        const el = activeStreamDeck.el
        if (
          el.paused &&
          !el.ended &&
          !streamDisabledByError &&
          ctx.state === 'running' &&
          now - lastStreamPlayRetryTime > 1.0
        ) {
          lastStreamPlayRetryTime = now
          void el.play().catch((err: unknown) => {
            const errName = (err as { name?: string } | null)?.name
            if (el.error || errName === 'NotSupportedError') {
              fallbackFromStreamingToSynth(now)
            }
          })
        }
        const elDur = Number.isFinite(el.duration) && el.duration > 5 ? el.duration : 210
        const elCur = el.currentTime || 0
        activeAssetDurationSec = elDur
        if (!streamCrossfadeTriggered && (el.ended || (elDur > 12 && elCur >= elDur - MAX_DUAL_DECK_OVERLAP_SEC))) {
          streamCrossfadeTriggered = true
          const outgoingStream = activeStreamDeck
          fadeOutStreamingDeck(outgoingStream, now, MAX_DUAL_DECK_OVERLAP_SEC)
          const playlist = SUITE_BGM_PLAYLISTS[activeSuiteId]
          const nextIdx = (movementCursors[activeSuiteId] + 1) % playlist.length
          launchStreamingMovement(playlist[nextIdx], nextIdx, now + 0.01, MAX_DUAL_DECK_OVERLAP_SEC)
        }
        return
      }
      const overlapSec = clamp(Math.min(MAX_DUAL_DECK_OVERLAP_SEC, activeAssetDurationSec * 0.22), 0.08, MAX_DUAL_DECK_OVERLAP_SEC)
      if (now >= cueStartTime + activeAssetDurationSec - overlapSec) {
        crossfadeToNextMovementDeck(now, overlapSec)
      }
      return
    }

    // 3b. Serene Valley Breathing Rest (`isResting = true`, offline procedural synth fallback)
    if (isResting) {
      if (now >= restEndTime) {
        const suite = MUSIC_SUITES[activeSuiteId]
        cueIndices[activeSuiteId] = (cueIndices[activeSuiteId] + 1) % suite.cues.length
        beginCue(activeSuiteId, now + 0.05, true)
      }
      return
    }

    // 4. Offline / Pre-Decode Fallback: Sample-Accurate Lookahead Web Audio Scheduler (`0.22s`)
    const cue = getActiveCue()
    const events = cue.events
    const horizon = now + SCHEDULE_AHEAD_SEC

    while (eventCursor < events.length) {
      const ev = events[eventCursor]
      const scheduledAt = cueStartTime + ev.timeSec
      if (scheduledAt > horizon) {
        break
      }
      // Skip notes older than tolerance (e.g. after background tab resume) so notes never pile up
      if (scheduledAt >= now - MAX_PAST_EVENT_TOLERANCE_SEC) {
        triggerScoreEvent(ev, Math.max(now + 0.003, scheduledAt), now)
      }
      eventCursor++
    }

    // Transition into valley breathing silence once the complete offline chamber cue finishes
    if (now >= cueStartTime + cue.durationSec) {
      enterBreathingRest(now, cue.restAfterSec)
    }
  }

  const getMusicStatus = () => {
    const reportedSuite = pendingSuiteId ?? activeSuiteId
    const playlist = SUITE_BGM_PLAYLISTS[reportedSuite]
    const movIdx = movementCursors[reportedSuite] % playlist.length

    if (activeTrackUsingAsset && pendingSuiteId === null) {
      return {
        suite: reportedSuite,
        isResting: false,
        activeCueName: activeAssetTitle,
        duckingDb: Math.round(currentDuckingDb * 100) / 100,
        usingAsset: true,
        assetId: activeAssetId,
      }
    }

    const suiteSpec = MUSIC_SUITES[reportedSuite]
    const cueIdx = cueIndices[reportedSuite] % suiteSpec.cues.length
    const activeCueName = isResting ? suiteSpec.restTitle : suiteSpec.cues[cueIdx].title

    return {
      suite: reportedSuite,
      isResting,
      activeCueName,
      duckingDb: Math.round(currentDuckingDb * 100) / 100,
      usingAsset: activeTrackUsingAsset,
      assetId: playlist[movIdx].assetId,
    }
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    stopAllPlaybackAt(ctx.currentTime)
    for (let s = 0; s < 2; s++) {
      const sd = streamDecks[s]
      if (sd) {
        if (sd.pauseTimer !== null) {
          clearTimeout(sd.pauseTimer)
          sd.pauseTimer = null
        }
        try {
          sd.el.pause()
          sd.el.removeAttribute('src')
          sd.el.load()
          sd.mediaNode.disconnect()
          sd.gainNode.disconnect()
        } catch {
          // Ignore already closed
        }
        streamDecks[s] = null
      }
    }
    try {
      pianoInput.disconnect()
      pianoPan.disconnect()
      danTinhInput.disconnect()
      danTinhPan.disconnect()
      saoTrucInput.disconnect()
      saoTrucPan.disconnect()
      hatThenInput.disconnect()
      hatThenPan.disconnect()
      xocNhacInput.disconnect()
      xocNhacPan.disconnect()
      stringsLeftInput.disconnect()
      stringsLeftPan.disconnect()
      stringsRightInput.disconnect()
      stringsRightPan.disconnect()
      celestaInput.disconnect()
      celestaPan.disconnect()
      drySumGain.disconnect()
      reverbSendGain.disconnect()
      chamberConvolver.disconnect()
      synthSubmixGain.disconnect()
      synthMasterTrim.disconnect()
      suiteCrossfadeGain.disconnect()
      masterScoreTrim.disconnect()
      duckingGain.disconnect()
    } catch {
      // Safe cleanup if AudioContext is already closed
    }
  }

  return {
    name: 'GhibliTayMusicScore',
    update,
    setMusicMode,
    getMusicMode,
    getMusicStatus,
    dispose,
  }
}
