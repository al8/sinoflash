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
  /** Pinyin of `heard` (from its characters), for showing what was heard. */
  heardPinyin: string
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

/** Can the characters' readings, in order, spell exactly `target`? */
function spells(options: string[][], target: string): boolean {
  const memo = new Map<string, boolean>()
  const go = (char: number, pos: number): boolean => {
    if (char === options.length) return pos === target.length
    const key = `${char}:${pos}`
    const known = memo.get(key)
    if (known !== undefined) return known
    const ok = options[char].some((o) => target.startsWith(o, pos) && go(char + 1, pos + o.length))
    memo.set(key, ok)
    return ok
  }
  return go(0, 0)
}

/** The card readings an answer may match. */
function acceptedReadings(card: MatchCard, opts: MatchOptions): string[] {
  const tw = card.pinyinTW?.trim()
  if (opts.tones === 'lenient') return [card.pinyin, tw ?? ''].filter(Boolean)
  return [opts.variant === 'zh-TW' && tw ? tw : card.pinyin]
}

/** Does one recognized transcript match the card? */
export function matchesCard(heard: string, card: MatchCard, opts: MatchOptions): boolean {
  const han = comparableHan(heard)
  if (!han) return false
  if (han === comparableHan(card.simplified) || han === comparableHan(card.traditional)) return true
  const tones = opts.tones === 'strict'
  const options = readingOptions(han, tones)
  return acceptedReadings(card, opts).some((r) => {
    const target = normalize(r, tones)
    return target.length > 0 && spells(options, target)
  })
}

/** Pinyin for showing what was heard, e.g. "請不行" → "qǐng bù xíng". */
export function heardPinyin(heard: string): string {
  const han = comparableHan(heard)
  return han ? pinyin(han, { type: 'array' }).join(' ') : ''
}

/** Grade the recognizer's alternatives (best first) against a card. */
export function matchAnswer(
  alternatives: readonly string[],
  card: MatchCard,
  opts: MatchOptions,
): MatchResult {
  const index = alternatives.findIndex((a) => matchesCard(a, card, opts))
  const heard = alternatives[Math.max(index, 0)] ?? ''
  return { correct: index >= 0, index, heard, heardPinyin: heardPinyin(heard) }
}
