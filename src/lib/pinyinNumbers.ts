// Convert numbered pinyin (CC-CEDICT style, e.g. "la1 ji1", "nu:3", "xiang4 r5")
// to tone marks ("lā jī", "nǚ", "xiàng r").

const MARKS: Record<string, string[]> = {
  a: ['a', 'ā', 'á', 'ǎ', 'à'],
  e: ['e', 'ē', 'é', 'ě', 'è'],
  i: ['i', 'ī', 'í', 'ǐ', 'ì'],
  o: ['o', 'ō', 'ó', 'ǒ', 'ò'],
  u: ['u', 'ū', 'ú', 'ǔ', 'ù'],
  ü: ['ü', 'ǖ', 'ǘ', 'ǚ', 'ǜ'],
}

/** Index of the vowel that carries the tone mark, per standard pinyin rules. */
function markIndex(syl: string): number {
  const lower = syl.toLowerCase()
  for (const v of ['a', 'e']) {
    const i = lower.indexOf(v)
    if (i >= 0) return i
  }
  const ou = lower.indexOf('ou')
  if (ou >= 0) return ou
  for (let i = lower.length - 1; i >= 0; i--) if ('iouü'.includes(lower[i])) return i
  return -1
}

/** One syllable, e.g. "Lu:4" -> "Lǜ". Tokens that aren't numbered syllables pass through. */
export function syllableToMarks(token: string): string {
  const m = /^([A-Za-zÜü:]+?)([1-5])$/.exec(token)
  const base = (m ? m[1] : token).replace(/u:/g, 'ü').replace(/U:/g, 'Ü').replace(/v/g, 'ü')
  if (!m) return base
  const tone = Number(m[2]) % 5 // 5 (neutral) -> 0
  const i = markIndex(base)
  if (i < 0 || tone === 0) return base
  const ch = base[i]
  const marked = MARKS[ch.toLowerCase()][tone]
  return (
    base.slice(0, i) + (ch === ch.toUpperCase() ? marked.toUpperCase() : marked) + base.slice(i + 1)
  )
}

/** "ni3 hao3" -> "nǐ hǎo". Keeps spaces and non-syllable tokens (e.g. "·", ","). */
export function numberedToMarks(pinyin: string): string {
  return pinyin.split(' ').map(syllableToMarks).join(' ')
}
