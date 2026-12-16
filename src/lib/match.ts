// Grade what the recognizer heard against a card.
//
// Recognizers return characters, so homophones and the other script are common
// (说 vs 說, 是 vs 事). The answer is compared as pinyin instead:
//   1. Same characters (after converting both to Simplified, ignoring punctuation) → correct.
//   2. Otherwise the heard characters' possible readings must spell the card's pinyin,
//      syllable by syllable. Lenient ignores tones and accepts the Taiwan or the Mainland
//      reading; strict needs the tones of the selected variant's reading.
import { pinyin } from 'pinyin-pro'
import type { Card, Settings } from '../db/types.ts'
import { hanOnly, stripTones, toSimplified } from './chinese.ts'

export type ToneMode = Settings['tones']
export type MatchCard = Pick<Card, 'simplified' | 'traditional' | 'pinyin' | 'pinyinTW'>

export interface MatchOptions {
  tones: ToneMode
  variant: Settings['variant']
}

export interface MatchResult {
  correct: boolean
  /** Which alternative matched, or -1. */
  index: number
  /** The matching alternative, else the recognizer's best guess ('' if none). */
  heard: string
  /** Pinyin of `heard`, for showing what was heard. The recognizer only returns characters,
   * so this is their reading; the card's own characters get the card's reading. */
  heardPinyin: string
  /** Per character of the card: was it said right? All true when correct. */
  matched: boolean[]
  /** Wrong, but at least one character was right. */
  partial: boolean
  /** Correct only because wrong words before the answer were forgiven. In the drill this
   * is plain `correct`, never `correct-fast`. */
  falseStart: boolean
}

const DIGITS = '零一二三四五六七八九'

/** Recognizers sometimes write numbers as digits: "3" → 三, "12" → 十二, "2024" → 二零二四. */
export function digitsToHanzi(text: string): string {
  return text.replace(/\d+/g, (n) => {
    const v = Number(n)
    if (n.length > 2 || n.startsWith('0') || v < 10) return [...n].map((d) => DIGITS[+d]).join('')
    const tens = Math.floor(v / 10)
    const ones = v % 10
    return (tens > 1 ? DIGITS[tens] : '') + '十' + (ones ? DIGITS[ones] : '')
  })
}

/** Lowercase pinyin letters only. Toneless also folds ü/v into u ("lǜ", "lv" → "lu"). */
function normalize(p: string, tones: boolean): string {
  const s = p.normalize('NFC').toLowerCase()
  if (!tones)
    return stripTones(s)
      .replace(/v/g, 'u')
      .replace(/[^a-z]/g, '')
  return s.replace(/[^\p{Letter}]/gu, '')
}

/** Characters in a comparable form: Simplified Han only. */
const comparableHan = (text: string) => hanOnly(toSimplified(digitsToHanzi(text)))

/**
 * Every reading each character could have: all its dictionary readings, plus the
 * reading in context (which includes tone changes such as 不客气 bú).
 */
function readingOptions(han: string, tones: boolean): string[][] {
  const toneType = tones ? 'symbol' : 'none'
  const inContext = pinyin(han, { type: 'array', toneType })
  return [...han].map((ch, i) => {
    const all = pinyin(ch, { type: 'array', multiple: true, toneType, toneSandhi: false })
    const options = new Set([inContext[i], ...all].map((p) => normalize(p, tones)))
    // A neutral-tone syllable on the card (written without a mark, e.g. 謝謝 xiè xie)
    // accepts any tone in strict mode, so also offer each reading without its tone.
    if (tones) for (const p of [...options]) options.add(normalize(p, false))
    return [...options].filter(Boolean)
  })
}

/**
 * Split `target` into one reading per character, choosing from each character's options,
 * or null if the readings can't spell it exactly.
 */
function spell(options: string[][], target: string): string[] | null {
  const memo = new Map<string, string[] | null>()
  const go = (char: number, pos: number): string[] | null => {
    if (char === options.length) return pos === target.length ? [] : null
    const key = `${char}:${pos}`
    if (memo.has(key)) return memo.get(key)!
    let found: string[] | null = null
    for (const o of options[char]) {
      if (!target.startsWith(o, pos)) continue
      const rest = go(char + 1, pos + o.length)
      if (rest) {
        found = [o, ...rest]
        break
      }
    }
    memo.set(key, found)
    return found
  }
  return go(0, 0)
}
const spells = (options: string[][], target: string) => spell(options, target) !== null

/** The card readings an answer may match, the selected variant's first. */
function acceptedReadings(card: MatchCard, opts: MatchOptions): string[] {
  const tw = card.pinyinTW?.trim()
  const own = opts.variant === 'zh-TW' && tw ? tw : card.pinyin
  const other = own === card.pinyin ? tw : card.pinyin
  return opts.tones === 'lenient' && other ? [own, other] : [own]
}

/**
 * How one recognized transcript matches the card: 'clean', 'false-start', or null (wrong).
 * For cards of two or more characters, wrong words *before* the answer are forgiven
 * (a false start like 嗯…你好 or 我們明…我們明天見): the answer may end it. Anything
 * after it still makes it wrong. Single characters must be said alone (else 不行 would
 * pass for 行).
 */
export function matchKind(
  heard: string,
  card: MatchCard,
  opts: MatchOptions,
): 'clean' | 'false-start' | null {
  const han = comparableHan(heard)
  if (!han) return null
  const simp = comparableHan(card.simplified)
  const trad = comparableHan(card.traditional)
  const forgiving = [...simp].length >= 2
  if (han === simp || han === trad) return 'clean'
  if (forgiving && ((simp && han.endsWith(simp)) || (trad && han.endsWith(trad))))
    return 'false-start'
  const tones = opts.tones === 'strict'
  const options = readingOptions(han, tones)
  const targets = acceptedReadings(card, opts)
    .map((r) => normalize(r, tones))
    .filter(Boolean)
  // Try the whole transcript, then (2+ characters) without its first character, and so on.
  for (let start = 0; start < (forgiving ? options.length : 1); start++) {
    const tail = options.slice(start)
    if (targets.some((t) => spells(tail, t))) return start === 0 ? 'clean' : 'false-start'
  }
  return null
}

/** Does one recognized transcript match the card (see matchKind)? */
export const matchesCard = (heard: string, card: MatchCard, opts: MatchOptions): boolean =>
  matchKind(heard, card, opts) !== null

/**
 * The card's syllable for each of its characters. Split by the characters' known readings;
 * else by the spaces in the card's pinyin (e.g. Taiwan 垃圾 lè sè, not a reading the
 * library knows); else, if the pinyin was edited so it doesn't fit, the usual readings.
 */
function cardSyllables(
  options: string[][],
  han: string,
  reading: string,
  tones: boolean,
): string[] {
  const bySpelling = spell(options, normalize(reading, tones))
  if (bySpelling) return bySpelling
  const bySpaces = reading
    .split(/[\s'’-]+/)
    .map((p) => normalize(p, tones))
    .filter(Boolean)
  if (bySpaces.length === options.length) return bySpaces
  return pinyin(han, { type: 'array', toneType: tones ? 'symbol' : 'none' }).map((p) =>
    normalize(p, tones),
  )
}

/**
 * Which of the card's characters were said right, for feedback on a wrong try.
 * Heard and card characters are aligned (longest common subsequence), so an extra or a
 * missing character doesn't shift the rest. A character is right if it's the same
 * character or one of its readings is the card's syllable at that position.
 */
export function matchedChars(heard: string, card: MatchCard, opts: MatchOptions): boolean[] {
  const want = comparableHan(card.simplified)
  const got = comparableHan(heard)
  const none = [...want].map(() => false)
  if (!want || !got) return none
  const tones = opts.tones === 'strict'
  const gotChars = [...got]
  const wantChars = [...want]
  const gotOptions = readingOptions(got, tones)
  const wantOptions = readingOptions(want, tones)

  let best = none
  for (const reading of acceptedReadings(card, opts)) {
    const syllables = cardSyllables(wantOptions, want, reading, tones)
    const same = (i: number, j: number) =>
      gotChars[i] === wantChars[j] || gotOptions[i].includes(syllables[j])
    // LCS table: lcs[i][j] = best alignment of got[i..] with want[j..].
    const n = gotChars.length
    const m = wantChars.length
    const lcs = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        lcs[i][j] = same(i, j) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    const marks = [...none]
    for (let i = 0, j = 0; i < n && j < m;) {
      if (same(i, j) && lcs[i][j] === lcs[i + 1][j + 1] + 1) {
        marks[j] = true
        i++
        j++
      } else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++
      else j++
    }
    if (marks.filter(Boolean).length > best.filter(Boolean).length) best = marks
  }
  return best
}

/** Pinyin for showing what was heard, e.g. "請不行" → "qǐng bù xíng". */
export function heardPinyin(heard: string, card?: MatchCard, opts?: MatchOptions): string {
  const han = comparableHan(heard)
  if (!han) return ''
  const syllables = pinyin(han, { type: 'array' })
  // Where the card's own characters were heard, read them the way the card does in the
  // selected variant (Taiwan 垃圾 lè sè, not the dictionary's lā jī).
  const want = card ? comparableHan(card.simplified) : ''
  const at = want ? han.lastIndexOf(want) : -1
  if (card && opts && at >= 0) {
    const [own] = acceptedReadings(card, { ...opts, tones: 'strict' })
    const from = [...han.slice(0, at)].length
    cardSyllables(readingOptions(want, true), want, own, true).forEach(
      (p, k) => (syllables[from + k] = p),
    )
  }
  return syllables.join(' ')
}

/** Grade the recognizer's alternatives (best first) against a card. */
export function matchAnswer(
  alternatives: readonly string[],
  card: MatchCard,
  opts: MatchOptions,
): MatchResult {
  // Prefer a clean match among the alternatives over one that needed a false start forgiven.
  const kinds = alternatives.map((a) => matchKind(a, card, opts))
  const clean = kinds.indexOf('clean')
  const index = clean >= 0 ? clean : kinds.indexOf('false-start')
  const size = [...comparableHan(card.simplified)].length
  if (index >= 0) {
    const heard = alternatives[index]
    const matched = new Array<boolean>(size).fill(true)
    return {
      correct: true,
      index,
      heard,
      heardPinyin: heardPinyin(heard, card, opts),
      matched,
      partial: false,
      falseStart: kinds[index] === 'false-start',
    }
  }
  // Wrong: report the alternative with the most characters right (the best guess on a tie).
  let heard = alternatives[0] ?? ''
  let matched = new Array<boolean>(size).fill(false)
  let count = 0
  for (const alt of alternatives) {
    const marks = matchedChars(alt, card, opts)
    const c = marks.filter(Boolean).length
    if (c > count) [heard, matched, count] = [alt, marks, c]
  }
  return {
    correct: false,
    index: -1,
    heard,
    heardPinyin: heardPinyin(heard, card, opts),
    matched,
    partial: count > 0,
    falseStart: false,
  }
}
