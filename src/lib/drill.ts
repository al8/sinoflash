// The drill's rules, kept free of React so they're easy to test.
import type { Card, Outcome, Settings } from '../db/types.ts'
import { shuffled } from './shuffle.ts'
import { type CardStat, weakestFirst } from './stats.ts'

/**
 * The session's cards: random, card-number or weakest-first order (which needs the cards'
 * stats), cut to the length (0 = all).
 */
export function drillDeck(
  cards: readonly Card[],
  order: Settings['sessionOrder'],
  length: number,
  seed: number,
  stats: Map<string, CardStat> = new Map(),
): Card[] {
  const ordered =
    order === 'random'
      ? shuffled([...cards], seed)
      : order === 'weakest'
        ? weakestFirst(cards, stats)
        : [...cards]
  return length > 0 ? ordered.slice(0, length) : ordered
}

/**
 * A correct answer's result: `correct-fast` only on the first try, said cleanly (no
 * forgiven false start), having **started** within the fast window (so a long phrase isn't
 * penalized for taking longer to say); otherwise `correct`.
 */
export function correctOutcome(o: {
  firstTry: boolean
  falseStart: boolean
  /** When the answer began: speech start, or the result if speech start wasn't reported. */
  startedMs: number
  thresholdMs: number
}): Outcome {
  return o.firstTry && !o.falseStart && o.startedMs <= o.thresholdMs ? 'correct-fast' : 'correct'
}

/** Skip, Say or a skip command: `incorrect-partial` if a try got some characters right. */
export const giveUpOutcome = (partial: boolean): Outcome => (partial ? 'incorrect-partial' : 'skip')

export const OUTCOME_LABEL: Record<Outcome, string> = {
  'correct-fast': '✓ Fast',
  correct: '✓ Correct',
  'correct-manual': '✓ Marked correct',
  'incorrect-partial': '◐ Skipped (partly right)',
  skip: '↷ Skipped',
}

/**
 * A card's clock: it runs only while the card is live, not paused, and the mic is
 * capturing. Time is counted in pieces so pauses never count.
 */
export class CardClock {
  private total = 0
  private since: number | null = null

  /** Start or stop the clock (idempotent). */
  run(running: boolean, now = performance.now()): void {
    if (running && this.since === null) this.since = now
    else if (!running && this.since !== null) {
      this.total += now - this.since
      this.since = null
    }
  }

  get running(): boolean {
    return this.since !== null
  }

  elapsed(now = performance.now()): number {
    return this.total + (this.since === null ? 0 : now - this.since)
  }

  reset(): void {
    this.total = 0
    this.since = null
  }
}

/** Drill: the countdown before the first card, one step per `countdownTiming.stepMs`. */
export const COUNTDOWN = ['Ready…', 'Set…', 'Go!'] as const
export const countdownTiming = { stepMs: 800 } // tests shorten it
