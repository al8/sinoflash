import { describe, expect, it } from 'vitest'
import { autoPlay, type AutoPlayOptions } from './autoPlay'

/** Runs auto-play with instant speech and pauses, recording every step. */
function run(overrides: Partial<AutoPlayOptions> & { stopAfter?: number } = {}) {
  const log: string[] = []
  const ctrl = new AbortController()
  const step = (s: string) => {
    log.push(s)
    if (overrides.stopAfter && log.length >= overrides.stopAfter) ctrl.abort()
  }
  const done = autoPlay({
    start: 0,
    count: () => 2,
    pauseMs: 1000,
    loop: () => false,
    signal: ctrl.signal,
    say: async (i, lang) => step(`${lang}${i}`),
    wait: async (ms) => step(`wait${ms}`),
    onCard: (i) => step(`card${i}`),
    onReveal: (i) => step(`reveal${i}`),
    onRound: () => step('round'),
    ...overrides,
  })
  return { log, done, ctrl }
}

describe('autoPlay', () => {
  it('plays Chinese, English, Chinese with shorter pauses within a card, then finishes', async () => {
    const { log, done } = run()
    expect(await done).toBe('finished')
    const card = (i: number) => [
      `card${i}`,
      `zh${i}`,
      'wait600', // 60% after the Chinese
      `reveal${i}`,
      `en${i}`,
      'wait300', // 30% after the meaning
      `zh${i}`,
      'wait1000', // the full pause between cards
    ]
    expect(log).toEqual([...card(0), ...card(1)])
  })

  it('starts from the given card', async () => {
    const { log, done } = run({ start: 1 })
    await done
    expect(log[0]).toBe('card1')
    expect(log.filter((s) => s.startsWith('card'))).toEqual(['card1'])
  })

  it('stops as soon as it is aborted', async () => {
    const { log, done } = run({ stopAfter: 3 })
    expect(await done).toBe('stopped')
    expect(log).toEqual(['card0', 'zh0', 'wait600'])
  })

  it('loops forever, starting a new round each time', async () => {
    const { log, done } = run({ loop: () => true, stopAfter: 20 })
    expect(await done).toBe('stopped')
    expect(log.filter((s) => s.startsWith('card') || s === 'round')).toEqual([
      'card0',
      'card1',
      'round',
      'card0',
    ])
  })

  it('asks which card comes next (the order can change mid-run)', async () => {
    const { log, done } = run({ count: () => 3, next: (i) => (i === 0 ? 2 : 3) })
    await done
    expect(log.filter((s) => s.startsWith('card'))).toEqual(['card0', 'card2'])
  })

  it('finishes at once with no cards', async () => {
    const { log, done } = run({ count: () => 0, loop: () => true })
    expect(await done).toBe('finished')
    expect(log).toEqual([])
  })
})
