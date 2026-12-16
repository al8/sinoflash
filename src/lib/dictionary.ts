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
}

let loading: Promise<Dictionary> | null = null

/** Loads the dictionary on first use (a separate ~0.6 MB gzipped chunk), then reuses it. */
export function loadDictionary(): Promise<Dictionary> {
  loading ??= import('../data/dictionary.json').then(
    (m) => new Dictionary(m.default.entries as Row[], m.default.sourceDate),
  )
  return loading
}
