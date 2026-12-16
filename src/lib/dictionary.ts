import type { Variant } from '../db/types.ts'
import { hanOnly, toSimplified } from './chinese.ts'

/** One reading of a word from the bundled CC-CEDICT subset (see src/data/README.md). */
export interface DictEntry {
  traditional: string
  simplified: string
  /** Mainland reading, tone marks, syllables separated by spaces. */
  pinyin: string
  /** Whole-word Taiwan reading when it differs (e.g. 垃圾 lè sè), else undefined. */
  pinyinTW?: string
  /** English senses joined with "; ". */
  meaning: string
  /** HSK 3.0 level (1–6, 7 = levels 7–9), or 0 if not an HSK word. */
  hsk: number
}

type Row = [string, string, string, string, string, number]

export class Dictionary {
  private index = new Map<string, DictEntry[]>()
  private byPinyin = new Map<Variant, Map<string, DictEntry[]>>()
  readonly size: number
  readonly sourceDate: string

  constructor(rows: Row[], sourceDate: string) {
    for (const [traditional, simplified, pinyin, pinyinTW, meaning, hsk] of rows) {
      const e: DictEntry = { traditional, simplified, pinyin, meaning, hsk }
      if (pinyinTW) e.pinyinTW = pinyinTW
      this.add(simplified, e)
      if (traditional !== simplified) this.add(traditional, e)
    }
    this.size = rows.length
    this.sourceDate = sourceDate
  }

  private add(key: string, e: DictEntry) {
    const list = this.index.get(key)
    if (list) list.push(e)
    else this.index.set(key, [e])
  }

  /**
   * All readings of a word typed in either script, most likely first (HSK reading, then more
   * senses). Punctuation and spaces are ignored. Returns [] if the word isn't in the dictionary.
   */
  lookup(word: string): DictEntry[] {
    const han = hanOnly(word)
    if (!han) return []
    return this.index.get(han) ?? this.index.get(toSimplified(han)) ?? []
  }

  /**
   * Words read exactly like `pinyin` (tone marks, syllables separated by spaces; case
   * ignored) in the given variant: Taiwan uses a word's Taiwan reading where it has one.
   * Dictionary order. Each variant's pinyin index is built on first use.
   */
  homophones(pinyin: string, variant: Variant = 'zh-CN'): DictEntry[] {
    let idx = this.byPinyin.get(variant)
    if (!idx) {
      idx = new Map<string, DictEntry[]>()
      const seen = new Set<DictEntry>()
      for (const list of this.index.values())
        for (const e of list) {
          if (seen.has(e)) continue
          seen.add(e)
          const key = pinyinKey(variant === 'zh-TW' ? (e.pinyinTW ?? e.pinyin) : e.pinyin)
          const at = idx.get(key)
          if (at) at.push(e)
          else idx.set(key, [e])
        }
      this.byPinyin.set(variant, idx)
    }
    return idx.get(pinyinKey(pinyin)) ?? []
  }
}

/** Pinyin normalized for comparing: composed tone marks, lower case, single spaces. */
export const pinyinKey = (p: string): string =>
  p.normalize('NFC').toLowerCase().trim().split(/\s+/).join(' ')

let loading: Promise<Dictionary> | null = null

/** Loads the dictionary on first use (a separate ~0.6 MB gzipped chunk), then reuses it. */
export function loadDictionary(): Promise<Dictionary> {
  loading ??= import('../data/dictionary.json').then(
    (m) => new Dictionary(m.default.entries as Row[], m.default.sourceDate),
  )
  return loading
}
