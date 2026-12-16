import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { addCard, listCards } from './cards'
import { db } from './db'
import { recordResult, startSession } from './results'
import { addStudyTime, cardHistory, deleteSession, flagCounts, loadStats } from './stats'
import { DEFAULT_SETTINGS } from './types'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const word = (w: string) => addCard({ simplified: w, traditional: w, pinyin: '', meaning: '' })

describe('stats data', () => {
  it('adds study time per 5-minute slot and bucket', async () => {
    const at = new Date('2026-03-09T10:00').getTime()
    await addStudyTime('learn', 1000, at)
    await addStudyTime('learn', 500, at + 4 * 60_000) // same slot
    await addStudyTime('learn', 700, at + 5 * 60_000) // the next one
    await addStudyTime('passive', 2000, at)
    await addStudyTime('drill', 0, at) // nothing to add
    const rows = await db.study.orderBy('id').toArray()
    expect(rows.map((r) => [r.start - at, r.day, r.bucket, r.ms])).toEqual([
      [0, '2026-03-09', 'learn', 1500],
      [0, '2026-03-09', 'passive', 2000],
      [300_000, '2026-03-09', 'learn', 700],
    ])
  })

  it('saves the start time; filters cards by flag; deleting a session removes its results', async () => {
    const a = await word('一')
    const b = await word('二')
    const s = await startSession({}, DEFAULT_SETTINGS)
    await recordResult(s.id, a.id, 'skip', 4000, 3500)
    await recordResult(s.id, a.id, 'skip', 4000, 3800)
    await recordResult(s.id, b.id, 'correct-fast', 900, 400)
    expect((await cardHistory(a.id)).map((r) => r.startMs).sort()).toEqual([3500, 3800])
    expect(await flagCounts()).toEqual(
      new Map([
        ['often-skipped', 1],
        ['slow-start', 1],
      ]),
    )
    const flagged = await listCards({ flags: ['often-skipped', 'slow-start'] })
    expect(flagged.map((c) => c.simplified)).toEqual(['一'])
    expect((await listCards({ flags: ['often-marked'] })).length).toBe(0)

    expect((await loadStats(null)).results).toHaveLength(3)
    await deleteSession(s.id)
    const after = await loadStats(null)
    expect(after.results).toHaveLength(0)
    expect(after.sessions).toHaveLength(0)
  })
})
