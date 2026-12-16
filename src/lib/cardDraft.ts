import { pinyin as pinyinPro } from 'pinyin-pro'
import type { NewCard } from '../db/types.ts'
import { hanOnly, toSimplified, toTraditional } from './chinese.ts'
import type { DictEntry, Dictionary } from './dictionary.ts'

/** An editable card-in-progress (add form, import row). */
export interface Draft {
  simplified: string
  traditional: string
  pinyin: string
  pinyinTW: string
  meaning: string
}

export interface DraftLookup {
  /** One draft per dictionary reading (most likely first), or a single fallback draft. */
  readings: Draft[]
  inDictionary: boolean
}

/** Senses auto-filled into a card's meaning; short enough for a card and to read aloud. */
export const MEANING_SENSES = 3

/** First few senses, without CC-CEDICT's "(bound form)" grammar note. */
export const shortMeaning = (meaning: string, senses = MEANING_SENSES): string =>
  meaning
    .split('; ')
    .map((m) => m.replace(/^\(bound form\) /, ''))
    .slice(0, senses)
    .join('; ')

const fromEntry = (e: DictEntry): Draft => ({
  simplified: e.simplified,
  traditional: e.traditional,
  pinyin: e.pinyin,
  pinyinTW: e.pinyinTW ?? '',
  meaning: shortMeaning(e.meaning),
})

/**
 * Fill in a card from a word typed in either script. Uses the dictionary when it knows the
 * word; otherwise converts the script with OpenCC and generates pinyin (meaning left blank).
 */
export function lookupDraft(word: string, dict: Dictionary | null): DraftLookup {
  const text = word.trim()
  const entries = dict?.lookup(text) ?? []
  if (entries.length) {
    // If the word was typed in traditional, prefer readings whose traditional form matches
    // (e.g. 髮 vs 發 for 发).
    const exactTrad = entries.filter((e) => e.traditional === hanOnly(text))
    const ordered = exactTrad.length
      ? [...exactTrad, ...entries.filter((e) => !exactTrad.includes(e))]
      : entries
    return { readings: ordered.map(fromEntry), inDictionary: true }
  }
  return { readings: [fallbackDraft(text)], inDictionary: false }
}

export function fallbackDraft(word: string): Draft {
  const simplified = toSimplified(word.trim())
  const han = hanOnly(simplified)
  return {
    simplified,
    traditional: toTraditional(simplified),
    pinyin: han ? pinyinPro(han, { type: 'array' }).join(' ') : '',
    pinyinTW: '',
    meaning: '',
  }
}

export const draftToCard = (d: Draft, tags: string[] = [], notes = ''): NewCard => ({
  simplified: d.simplified,
  traditional: d.traditional,
  pinyin: d.pinyin,
  pinyinTW: d.pinyinTW || undefined,
  meaning: d.meaning,
  tags,
  notes,
})

export interface ImportLine {
  line: number
  word: string
  meaning: string
  tags: string[]
}

/**
 * Parse pasted lines / CSV: `hanzi` or `hanzi, meaning, tag1;tag2`. Tab-separated works too,
 * as do full-width commas and semicolons. Blank lines, `#` comments and a header row
 * (first cell "hanzi", "word", "chinese", "simplified" or "traditional") are skipped.
 * A meaning containing commas can be quoted: `行, "OK, fine", hsk1`.
 */
export function parseImport(text: string): ImportLine[] {
  const out: ImportLine[] = []
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line || line.startsWith('#')) return
    const cells = splitCells(line)
    const word = cells[0] ?? ''
    if (i === 0 && /^(hanzi|word|chinese|simplified|traditional)$/i.test(word)) return
    if (!hanOnly(word)) return
    out.push({
      line: i + 1,
      word,
      meaning: cells[1] ?? '',
      tags: (cells[2] ?? '')
        .split(/[;；]/)
        .map((t) => t.trim())
        .filter(Boolean),
    })
  })
  return out
}

function splitCells(line: string): string[] {
  const sep = line.includes('\t') ? '\t' : /[,，]/
  if (sep === '\t') return line.split('\t').map((c) => c.trim())
  const cells: string[] = []
  let cur = ''
  let quoted = false
  for (const ch of line) {
    if (ch === '"') quoted = !quoted
    else if (!quoted && (ch === ',' || ch === '，')) {
      cells.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  cells.push(cur.trim())
  return cells
}
