// Learn mode auto-play: for each card, Chinese → pause → (reveal) English → pause →
// Chinese → pause → next card. Stops when aborted; at the end it finishes, or with
// `loop` starts over from the first card.

export interface AutoPlayOptions {
  /** Card index to start from (that card plays from its first step). */
  start: number
  /** Number of cards; read again at the end of each round. */
  count: () => number
  pauseMs: number
  /** Keep cycling instead of stopping at the end. Read at the end of each round. */
  loop: () => boolean
  signal: AbortSignal
  /** Speak card i in Chinese or English; resolves when the speech has finished. */
  say: (i: number, lang: 'zh' | 'en') => Promise<unknown>
  /** Card i is now showing (hidden: hanzi only). */
  onCard: (i: number) => void
  /** Reveal card i's pinyin and meaning. */
  onReveal: (i: number) => void
  /** A new round is starting (e.g. reshuffle). Called before the first card of each loop. */
  onRound?: () => void
  /** Defaults to setTimeout; ends early when aborted. */
  wait?: (ms: number, signal: AbortSignal) => Promise<void>
}

export type AutoPlayEnd = 'finished' | 'stopped'

export const abortableWait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(done, ms)
    function done() {
      clearTimeout(t)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done)
  })

export async function autoPlay(o: AutoPlayOptions): Promise<AutoPlayEnd> {
  const wait = o.wait ?? abortableWait
  const stopped = () => o.signal.aborted
  let i = o.start
  for (;;) {
    if (i >= o.count()) {
      if (!o.loop() || o.count() === 0) return 'finished'
      o.onRound?.()
      i = 0
    }
    o.onCard(i)
    for (const step of ['zh', 'pause', 'en', 'pause', 'zh', 'pause'] as const) {
      if (stopped()) return 'stopped'
      if (step === 'pause') await wait(o.pauseMs, o.signal)
      else {
        if (step === 'en') o.onReveal(i)
        await o.say(i, step)
      }
    }
    if (stopped()) return 'stopped'
    i++
  }
}
