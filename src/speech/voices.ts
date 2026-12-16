import { useSyncExternalStore } from 'react'

/**
 * Picking a voice. If only `lang` is given, Chrome uses the first voice it lists for that
 * language; on macOS that's "Eddy", one of the lower-quality Apple voices. So always pick
 * explicitly.
 */

/** Preferred voices by language (best first). Enhanced/Premium versions rank higher still. */
const PREFERRED: Record<string, string[]> = {
  'zh-TW': ['Meijia'],
  'zh-CN': ['Tingting', 'Lili', 'Lilian'],
  'zh-HK': ['Sinji'],
  en: ['Samantha', 'Ava', 'Allison', 'Alex', 'Daniel', 'Karen', 'Moira'],
}

/** Apple's lower-quality voice set, which exists for most languages: avoid unless nothing else. */
const LOW_QUALITY =
  /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Junior|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Kathy|Ralph)\b/

const norm = (lang: string) => lang.replace('_', '-')
const matchesLang = (v: SpeechSynthesisVoice, lang: string) =>
  lang.length === 2 ? norm(v.lang).startsWith(lang + '-') || v.lang === lang : norm(v.lang) === lang

function score(v: SpeechSynthesisVoice, lang: string): number {
  const prefs = PREFERRED[lang] ?? PREFERRED[lang.slice(0, 2)] ?? []
  const rank = prefs.findIndex((p) => v.name.startsWith(p))
  let s = 0
  if (rank >= 0) s += 100 - rank
  if (/\((Premium|Enhanced)\)/.test(v.name)) s += 50
  if (LOW_QUALITY.test(v.name)) s -= 200
  if (v.localService) s += 5 // offline, and no network delay
  return s
}

/** Best voice for a language, or the user's choice (voiceURI) when it's available for it. */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  lang: string,
  voiceURI = '',
): SpeechSynthesisVoice | undefined {
  // A choice saved for the other variant (e.g. Meijia after switching to Mainland) is ignored.
  const chosen = voiceURI && voices.find((v) => v.voiceURI === voiceURI && matchesLang(v, lang))
  if (chosen) return chosen
  return voicesFor(voices, lang)[0]
}

/** Voices for a language, best first. */
export function voicesFor(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice[] {
  return voices.filter((v) => matchesLang(v, lang)).sort((a, b) => score(b, lang) - score(a, lang))
}

// Voices load asynchronously: getVoices() can return [] at first, and Chrome then fires
// 'voiceschanged', possibly before a component has subscribed. Keep one cached list that is
// refreshed on every change and re-read lazily while it's still empty, so it's never missed.
let cache: SpeechSynthesisVoice[] = []
const hasSynth = () => typeof speechSynthesis !== 'undefined'

function snapshot(): SpeechSynthesisVoice[] {
  if (cache.length === 0 && hasSynth()) {
    const now = speechSynthesis.getVoices()
    if (now.length) cache = now
  }
  return cache
}

function subscribe(onChange: () => void): () => void {
  if (!hasSynth()) return () => {}
  const handler = () => {
    cache = speechSynthesis.getVoices()
    onChange()
  }
  speechSynthesis.addEventListener('voiceschanged', handler)
  return () => speechSynthesis.removeEventListener('voiceschanged', handler)
}

/** All voices; re-renders when they arrive or change. */
export function useVoices(): SpeechSynthesisVoice[] {
  return useSyncExternalStore(subscribe, snapshot, () => cache)
}
