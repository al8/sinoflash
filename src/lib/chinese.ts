import * as OpenCC from 'opencc-js'
import { pinyin } from 'pinyin-pro'

// Taiwan-standard conversion (tw) in both directions.
const t2s = OpenCC.Converter({ from: 'tw', to: 'cn' })
const s2t = OpenCC.Converter({ from: 'cn', to: 'tw' })

export const toSimplified = (text: string): string => t2s(text)
export const toTraditional = (text: string): string => s2t(text)

/** Only Han characters, so punctuation and spaces are ignored when comparing. */
export const hanOnly = (text: string): string => text.replace(/[^\p{Script=Han}]/gu, '')

/**
 * Pinyin syllables for the Han characters in `text`, e.g. "你好！" -> ["nǐ", "hǎo"].
 * Converted from simplified so both scripts give the same result.
 */
export function toPinyinSyllables(text: string, opts: { tones?: boolean } = {}): string[] {
  const han = hanOnly(toSimplified(text))
  if (!han) return []
  return pinyin(han, { type: 'array', toneType: opts.tones === false ? 'none' : 'symbol' })
}

/** "Nǐ hǎo" -> "ni hao"; also handles ü -> u (ignores tones and case for searching). */
export const stripTones = (p: string): string =>
  p
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
