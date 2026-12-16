// Learn mode "passive learning" (auto-play): for each card, Chinese → short pause → (reveal) English → shorter
// pause → Chinese → pause → next card. The pause setting is the gap between cards; the
// pauses within a card are fractions of it (PAUSE_SHARE). Stops when aborted; at the end it finishes, or with
// `loop` starts over from the first card.

export interface AutoPlayOptions {
  /** Card index to start from (that card plays from its first step). */
  start: number
  /** Number of cards; read again at the end of each round. */
  count: () => number
  /** The pause between cards; pauses within a card are shorter (PAUSE_SHARE). */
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
  /** Index of the card after card i. Defaults to i + 1; lets the order change mid-run
   * (e.g. shuffle turned on), by finding where the current card is now. */
  next?: (i: number) => number
  /** Defaults to setTimeout; ends early when aborted. */
  wait?: (ms: number, signal: AbortSignal) => Promise<void>
}

export type AutoPlayEnd = 'finished' | 'stopped'

/** Each pause as a share of the setting: after the Chinese, after the meaning, between cards. */
export const PAUSE_SHARE = { afterChinese: 0.6, afterMeaning: 0.3, betweenCards: 1 } as const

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
    const steps = [
      'zh',
      PAUSE_SHARE.afterChinese,
      'en',
      PAUSE_SHARE.afterMeaning,
      'zh',
      PAUSE_SHARE.betweenCards,
    ] as const
    for (const step of steps) {
      if (stopped()) return 'stopped'
      if (typeof step === 'number') await wait(Math.round(o.pauseMs * step), o.signal)
      else {
        if (step === 'en') o.onReveal(i)
        await o.say(i, step)
      }
    }
    if (stopped()) return 'stopped'
    i = o.next ? o.next(i) : i + 1
  }
}
