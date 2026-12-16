export interface SpeakOptions {
  voice?: SpeechSynthesisVoice
  lang: string
  rate?: number
  onError?: (error: string) => void
}

// Hold a reference to the current utterance: Chrome can garbage-collect it mid-speech
// and drop its events.
let current: SpeechSynthesisUtterance | null = null

/**
 * Speak `text`, replacing anything already playing. Safe to call repeatedly (replay).
 *
 * Works around a Chrome bug: speak() called right after cancel() is sometimes dropped
 * silently (the utterance "ends" without starting). Only cancel when something is
 * actually queued, and give the engine a moment before speaking again.
 */
export function speak(text: string, opts: SpeakOptions): void {
  if (!('speechSynthesis' in window)) return
  const u = new SpeechSynthesisUtterance(text)
  if (opts.voice) u.voice = opts.voice
  u.lang = opts.voice?.lang ?? opts.lang
  u.rate = opts.rate ?? 1
  u.addEventListener('error', (e) => {
    if (e.error !== 'interrupted' && e.error !== 'canceled') opts.onError?.(e.error)
  })
  u.addEventListener('end', () => {
    if (current === u) current = null
  })
  current = u

  const synth = window.speechSynthesis
  if (synth.speaking || synth.pending) {
    synth.cancel()
    setTimeout(() => current === u && synth.speak(u), 60)
  } else {
    synth.speak(u)
  }
}
