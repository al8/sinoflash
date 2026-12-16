import type { Variant } from '../db/types.ts'
import { hanOnly, toPinyinSyllables, toSimplified, toTraditional } from './chinese.ts'
import type { DictEntry, Dictionary } from './dictionary.ts'

/** Most chips shown under a dictated word. */
export const ALSO_HEARD_MAX = 6

/** Entries that are only a cross-reference or a name make poor guesses. */
const POOR_GUESS = /^(old |archaic |ancient )?variant of|^(see |surname |used in )/i

/** Most likely first: HSK words by level, then the rest (excluding cross-references). */
function rank(entries: DictEntry[]): DictEntry[] {
  const hsk = entries.filter((e) => e.hsk > 0).sort((a, b) => a.hsk - b.hsk)
  const other = entries.filter((e) => !e.hsk && !POOR_GUESS.test(e.meaning))
  return [...hsk, ...other]
}

/**
 * What else a dictated word might have been, for chips to swap in: the recognizer's other
 * guesses first, then common dictionary words read the same way (same pinyin and tones,
 * by the selected variant's reading). Words are written in `script`, without punctuation;
 * the best guess itself and repeats are left out.
 *
 * @param heard the recognizer's guesses, best first
 */
export function alsoHeard(
  heard: string[],
  dict: Dictionary | null,
  variant: Variant,
  script: 'simplified' | 'traditional',
  max = ALSO_HEARD_MAX,
): string[] {
  const write = script === 'traditional' ? toTraditional : toSimplified
  const best = hanOnly(heard[0] ?? '')
  if (!best) return []
  const seen = new Set([toSimplified(best)])
  const out: string[] = []
  const add = (word: string) => {
    const key = toSimplified(word)
    if (!word || seen.has(key) || out.length >= max) return
    seen.add(key)
    out.push(word)
  }
  for (const h of heard.slice(1)) add(write(hanOnly(h)))

  const entries = dict?.lookup(best) ?? []
  const own = entries[0]
  const reading = own
    ? variant === 'zh-TW'
      ? (own.pinyinTW ?? own.pinyin)
      : own.pinyin
    : toPinyinSyllables(best).join(' ')
  if (dict && reading) for (const e of rank(dict.homophones(reading, variant))) add(e[script])
  return out
}
