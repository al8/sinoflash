export interface SpeakOptions {
  voice?: SpeechSynthesisVoice
  lang: string
  rate?: number
  onError?: (error: string) => void
}

/** How a speak() call finished. */
export type SpeakEnd = 'done' | 'interrupted' | 'error'

// Hold a reference to the current utterance: Chrome can garbage-collect it mid-speech
// and drop its events.
let current: { u: SpeechSynthesisUtterance; finish: (how: SpeakEnd) => void } | null = null

/**
 * Speak `text`, replacing anything already playing. Safe to call repeatedly (replay).
 * Resolves when it has finished, or with 'interrupted' if replaced or stopped.
 *
 * Works around a Chrome bug: speak() called right after cancel() is sometimes dropped
 * silently (the utterance "ends" without starting). Only cancel when something is
 * actually queued, and give the engine a moment before speaking again.
 */
export function speak(text: string, opts: SpeakOptions): Promise<SpeakEnd> {
  if (!('speechSynthesis' in window)) return Promise.resolve('error')
  const synth = window.speechSynthesis
  current?.finish('interrupted')

  const u = new SpeechSynthesisUtterance(text)
  if (opts.voice) u.voice = opts.voice
  u.lang = opts.voice?.lang ?? opts.lang
  u.rate = opts.rate ?? 1

  return new Promise<SpeakEnd>((resolve) => {
    let watchdog: ReturnType<typeof setTimeout> | undefined
    const finish = (how: SpeakEnd) => {
      if (current?.u !== u) return
      current = null
      clearTimeout(watchdog)
      resolve(how)
    }
    current = { u, finish }
    u.addEventListener('error', (e) => {
      if (e.error === 'interrupted' || e.error === 'canceled') return finish('interrupted')
      opts.onError?.(e.error)
      finish('error')
    })
    u.addEventListener('end', () => finish('done'))
    // Chrome occasionally never fires 'end', or takes an utterance and never starts it
    // (seen with the first English line after loading). Don't let a sequence (passive
    // learning) hang on either: give up on a line that hasn't started within 4 s.
    watchdog = setTimeout(() => {
      if (current?.u !== u) return
      finish('error')
      synth.cancel()
    }, 4000)
    u.addEventListener('start', () => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => finish('done'), 3000 + (text.length * 700) / u.rate)
    })

    if (synth.speaking || synth.pending) {
      synth.cancel()
      setTimeout(() => current?.u === u && synth.speak(u), 60)
    } else {
      synth.speak(u)
    }
  })
}

/** Stop anything playing; its speak() resolves 'interrupted'. */
export function stopSpeaking(): void {
  if (!('speechSynthesis' in window)) return
  const was = current
  was?.finish('interrupted')
  if (window.speechSynthesis.speaking || window.speechSynthesis.pending)
    window.speechSynthesis.cancel()
}
