import { describe, expect, it } from 'vitest'
import type { Card } from '../db/types'
import type { CardStat } from './stats'
import { CardClock, correctOutcome, drillDeck, giveUpOutcome } from './drill'

const cards = Array.from({ length: 10 }, (_, i) => ({ id: String(i) }) as Card)

describe('drill', () => {
  it('builds the deck in card order or shuffled, cut to the length (0 = all)', () => {
    expect(drillDeck(cards, 'cards', 3, 1).map((c) => c.id)).toEqual(['0', '1', '2'])
    expect(drillDeck(cards, 'cards', 0, 1)).toHaveLength(10)
    const random = drillDeck(cards, 'random', 0, 42)
    expect(random.map((c) => c.id).sort()).toEqual(cards.map((c) => c.id).sort())
    expect(random.map((c) => c.id)).not.toEqual(cards.map((c) => c.id))
    expect(drillDeck(cards, 'random', 4, 42)).toEqual(random.slice(0, 4))
    const stats = new Map([['7', { correctPct: 0, lastSeen: 1 } as CardStat]])
    expect(drillDeck(cards, 'weakest', 2, 1, stats).map((c) => c.id)).toEqual(['7', '0'])
  })

  it('is fast only on a clean first try started within the window', () => {
    const base = { firstTry: true, falseStart: false, startedMs: 2000, thresholdMs: 3000 }
    expect(correctOutcome(base)).toBe('correct-fast')
    expect(correctOutcome({ ...base, startedMs: 3001 })).toBe('correct')
    expect(correctOutcome({ ...base, firstTry: false })).toBe('correct')
    expect(correctOutcome({ ...base, falseStart: true })).toBe('correct')
  })

  it('gives up as partial only after a partly right try', () => {
    expect(giveUpOutcome(true)).toBe('incorrect-partial')
    expect(giveUpOutcome(false)).toBe('skip')
  })

  it('clock counts only running time', () => {
    const c = new CardClock()
    c.run(true, 100)
    c.run(true, 150) // already running: no restart
    expect(c.elapsed(300)).toBe(200)
    c.run(false, 300)
    expect(c.elapsed(1000)).toBe(200) // paused time doesn't count
    c.run(true, 1000)
    expect(c.elapsed(1100)).toBe(300)
    expect(c.running).toBe(true)
    c.reset()
    expect(c.elapsed(5000)).toBe(0)
  })
})
