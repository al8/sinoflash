// Stored data. IDs are UUIDs; cards and sessions carry updatedAt (and cards a soft-delete
// deletedAt) so a hosted database / sync can be added later without reshaping the data.

export interface Card {
  id: string
  simplified: string
  traditional: string
  /** Mainland reading, tone marks, space between syllables. */
  pinyin: string
  /** Taiwan reading of the whole word, when different. */
  pinyinTW?: string
  meaning: string
  notes: string
  tags: string[]
  /** Sort key for the card's number (1 = first). New cards go last; it can be moved.
   * Shown numbers are the rank among live cards, so deletions leave no gaps. */
  position: number
  createdAt: number
  updatedAt: number
  /** Set when deleted (kept for history and future sync); deleted cards are hidden. */
  deletedAt?: number
}

export type NewCard = Pick<Card, 'simplified' | 'traditional' | 'pinyin' | 'meaning'> &
  Partial<Pick<Card, 'pinyinTW' | 'notes' | 'tags'>>

/** A named list of your words (like a playlist). A word can be in any number of decks. */
export interface Deck {
  id: string
  name: string
  /** Set while it's shared by link (random; the link is …/d/<token>). */
  shareToken?: string
  createdAt: number
  updatedAt: number
  /** Set when deleted (kept for future sync); its words stay in the library. */
  deletedAt?: number
}

/** A word in a deck. The id is `${deckId}|${cardId}`, so a word is in a deck at most once. */
export interface DeckCard {
  id: string
  deckId: string
  cardId: string
  /** When it was (last) added: removing and adding again moves it to now. */
  addedAt: number
  updatedAt: number
  /** Set when the word is taken out of the deck. */
  deletedAt?: number
}

/**
 * A deck someone shared with you by link, kept in your "Shared with me" list: a read-only
 * copy of its words, refreshed when you open the link. Not part of your library.
 */
export interface SharedDeck {
  token: string
  /** The deck's id in its owner's account. */
  deckId: string
  name: string
  /** Its words as last fetched (absent if this device hasn't fetched them yet). */
  cards?: Card[]
  fetchedAt?: number
  /** The link stopped working (sharing stopped, or the deck was deleted). */
  gone?: boolean
  savedAt: number
  updatedAt: number
  /** Taken off your list. */
  removedAt?: number
}

/** What a drill (or Learn mode) draws its cards from. */
export interface CardFilter {
  /** Only the words in this deck (absent = the whole library). `shared:<token>` = a deck
   * shared with you (its words, not your library's). */
  deckId?: string
  /** Cards having any of these tags (all of them with tagMatch 'all'). */
  tags?: string[]
  /** How several tags combine: 'any' (default; also in drills saved before Dec 17, 2026 the
   * rule was 'all', but saved filters are only a record) or 'all' (Library's Match switch). */
  tagMatch?: 'any' | 'all'
  /** Matches hanzi (either script), pinyin (tones optional) or meaning. */
  text?: string
  /** Cards with all of these result-based flags (from drill history). */
  flags?: CardFlag[]
}

/** Result-based card flags (see lib/stats.ts for the rules). */
export type CardFlag = 'often-skipped' | 'often-marked' | 'slow-start'

/** Study-time buckets: active (drill, learn) and passive (passive learning playing). */
export type StudyBucket = 'drill' | 'learn' | 'passive'

/** Time studied on one day in one bucket. */
/** Study time in one 5-minute slot and bucket. */
export interface StudyTime {
  /** `${start}|${bucket}` */
  id: string
  /** When the slot starts (ms). */
  start: number
  /** Its local date, YYYY-MM-DD. */
  day: string
  bucket: StudyBucket
  ms: number
  /** When the slot last grew (absent in slots from before sync). */
  updatedAt?: number
}

/**
 * One per card. `incorrect-partial` = skipped (Skip or Say) after a try that got some
 * characters right; it counts as skipped in the score.
 */
export type Outcome = 'correct-fast' | 'correct' | 'correct-manual' | 'incorrect-partial' | 'skip'
export const CORRECT_OUTCOMES: readonly Outcome[] = ['correct-fast', 'correct', 'correct-manual']
export const SKIPPED_OUTCOMES: readonly Outcome[] = ['incorrect-partial', 'skip']

export interface Session {
  id: string
  startedAt: number
  endedAt?: number
  filter: CardFilter
  /** Timed drill: its length in seconds (absent for a set drill). */
  timedSeconds?: number
  /** Settings that affect scoring, as they were for this session. */
  settings: Pick<Settings, 'variant' | 'tones' | 'fastThresholdMs' | 'script'>
  updatedAt: number
}

/** One per card shown in a drill. */
export interface Result {
  id: string
  cardId: string
  sessionId: string
  outcome: Outcome
  /** Time on the card, excluding paused time. */
  timeMs: number
  /** Time until you started speaking (first try); absent if you never spoke, or before CP7. */
  startMs?: number
  at: number
  appVersion: string
}

export type Variant = 'zh-TW' | 'zh-CN'

export type Theme = 'system' | 'light' | 'dark'

/** Which character forms cards show: one, or both in this order ('both' = simplified first). */
export type Script = 'both' | 'both-traditional' | 'simplified' | 'traditional'

export interface Settings {
  variant: Variant
  script: Script
  tones: 'lenient' | 'strict'
  boost: boolean
  onDevice: boolean
  micDeviceId: string
  voiceURI: string
  englishVoiceURI: string
  /** Chinese read-aloud speed. */
  rate: number
  /** English read-aloud speed (meanings in passive learning). */
  englishRate: number
  fastThresholdMs: number
  /** Drill mode: a set of cards (order + length), or timed (shuffled, against the clock). */
  drillMode: 'set' | 'timed'
  /** Timed drill: how long, in seconds. */
  drillSeconds: number
  /** Drill length: cards per session, 0 = all matching. */
  sessionLength: number
  /** Drill order: random, card-number order, or weakest first (from drill history). */
  sessionOrder: 'random' | 'cards' | 'weakest'
  learnPauseMs: number
  /** Colour theme: follow the device, or always light / dark. */
  theme: Theme
  lastBackupAt: number | null
}

export const DEFAULT_SETTINGS: Settings = {
  variant: 'zh-TW',
  script: 'both-traditional',
  tones: 'lenient',
  boost: true,
  onDevice: true,
  micDeviceId: '',
  voiceURI: '',
  englishVoiceURI: '',
  rate: 0.9,
  englishRate: 1,
  fastThresholdMs: 3000,
  drillMode: 'set',
  drillSeconds: 60,
  sessionLength: 20,
  sessionOrder: 'random',
  learnPauseMs: 1000,
  theme: 'system',
  lastBackupAt: null,
}
