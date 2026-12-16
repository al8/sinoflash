// Build src/data/dictionary.json from CC-CEDICT, adding HSK 3.0 levels from the HSK word list.
// Usage: see src/data/README.md ("Regenerating").
//
//   node scripts/build-dictionary.ts [cedict_ts.u8] [hsk-complete.min.json]
//
// Inputs are downloaded data files (treated as untrusted text: only parsed, never executed).

import { readFileSync, writeFileSync } from 'node:fs'
import { numberedToMarks } from '../src/lib/pinyinNumbers.ts'

const [cedictPath = 'scripts/data/cedict_ts.u8', hskPath = 'scripts/data/hsk-complete.min.json'] =
  process.argv.slice(2)
const OUT = 'src/data/dictionary.json'
const MAX_DEFS = 6

interface HskWord {
  s: string
  l: string[]
  f: { t: string; i: { n: string } }[]
}

// --- HSK: simplified word -> HSK 3.0 level (1..7; 7 means 7–9), plus its readings
const hsk = JSON.parse(readFileSync(hskPath, 'utf8')) as HskWord[]
const hskLevel = new Map<string, number>()
const hskReadings = new Set<string>() // "simplified|pinyin numbers (lowercase)"
for (const w of hsk) {
  const n = w.l.filter((l) => l.startsWith('n')).map((l) => Number(l.slice(1)))
  const level = n.length ? Math.min(...n) : 0
  hskLevel.set(w.s, level)
  for (const f of w.f) hskReadings.add(`${w.s}|${f.i.n.toLowerCase()}`)
}

// --- CC-CEDICT
const text = readFileSync(cedictPath, 'utf8')
const sourceDate = /^#! date=(\S+)/m.exec(text)?.[1] ?? 'unknown'
const LINE = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/

const SKIP_DEF = /^(old |archaic |ancient |Japanese )?variant of |^CL:|^see also |^used in /i
const bracketPinyin = (s: string) =>
  s.replace(
    /\[([A-Za-z:]+[1-5](?: [A-Za-z:]+[1-5])*)\]/g,
    (_, p: string) => `[${numberedToMarks(p)}]`,
  )

type Entry = [
  traditional: string,
  simplified: string,
  pinyin: string,
  pinyinTW: string,
  meaning: string,
  hsk: number,
]
const entries: { e: Entry; inHskReading: boolean; nDefs: number; order: number }[] = []
let order = 0
const stats = { lines: 0, kept: 0, noDefs: 0, properNoun: 0, taiwan: 0 }

for (const line of text.split('\n')) {
  if (line.startsWith('#')) continue
  const m = LINE.exec(line)
  if (!m) continue
  stats.lines++
  const [, trad, simp, pinyinNum, defsRaw] = m
  // "□" stands for a character Unicode can't encode (e.g. biáng); unusable as a card.
  if (simp.includes('□')) continue
  const level = hskLevel.get(simp)
  const inHsk = level !== undefined
  // Everything except proper nouns (capitalised pinyin: names, places, surnames),
  // which are kept only when HSK lists the word. HSK alone misses common words like 你好.
  if (!inHsk && /^[A-Z]/.test(pinyinNum)) {
    stats.properNoun++
    continue
  }

  let pinyinTW = ''
  const defs: string[] = []
  for (const d of defsRaw.split('/')) {
    // A standalone "Taiwan pr. [..]" sense applies to the whole word: that's the Taiwan reading
    // (the first one if several are listed). When the note is embedded in one sense, e.g.
    // 行 "behavior; conduct (Taiwan pr. [xing4])", it only applies to that sense: keep it as text.
    const tw = /^Taiwan pr\. \[([^\]]+)\]/.exec(d.trim())
    if (tw) {
      pinyinTW = numberedToMarks(tw[1])
      continue
    }
    const cleaned = d.trim()
    if (cleaned && !SKIP_DEF.test(cleaned)) defs.push(bracketPinyin(cleaned))
  }
  if (defs.length === 0) {
    stats.noDefs++
    continue
  }
  if (pinyinTW) stats.taiwan++
  const pinyin = numberedToMarks(pinyinNum)
  entries.push({
    e: [trad, simp, pinyin, pinyinTW, defs.slice(0, MAX_DEFS).join('; '), level ?? 0],
    inHskReading: hskReadings.has(`${simp}|${pinyinNum.toLowerCase()}`),
    nDefs: defs.length,
    order: order++,
  })
}

// Order readings of the same word: HSK reading first, then the one with more senses
// (a rough proxy for "more common"), then CC-CEDICT order.
entries.sort(
  (a, b) =>
    a.e[1].localeCompare(b.e[1]) ||
    Number(b.inHskReading) - Number(a.inHskReading) ||
    b.nDefs - a.nDefs ||
    a.order - b.order,
)
stats.kept = entries.length

const out = {
  source: 'CC-CEDICT',
  sourceUrl: 'https://www.mdbg.net/chinese/dictionary?page=cc-cedict',
  sourceDate,
  license: 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)',
  selection:
    'All CC-CEDICT entries except proper nouns not in HSK; HSK 3.0 levels from complete-hsk-vocabulary (MIT)',
  fields: ['traditional', 'simplified', 'pinyin', 'pinyinTW', 'meaning', 'hsk'],
  entries: entries.map((x) => x.e),
}
// One entry per line keeps diffs readable when regenerating.
const json =
  JSON.stringify({ ...out, entries: [] }, null, 2).replace(
    '"entries": []',
    '"entries": [\n' + out.entries.map((e) => '    ' + JSON.stringify(e)).join(',\n') + '\n  ]',
  ) + '\n'
writeFileSync(OUT, json)
console.log(
  `${OUT}: ${stats.kept} entries (${(Buffer.byteLength(json) / 1e6).toFixed(2)} MB) from ${stats.lines} CC-CEDICT lines dated ${sourceDate}; ` +
    `${stats.taiwan} with Taiwan readings; skipped ${stats.properNoun} proper nouns, ${stats.noDefs} variant-only entries`,
)
