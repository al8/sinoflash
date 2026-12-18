import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addCard,
  addCards,
  cardNumbers,
  deleteCard,
  findDuplicate,
  listCards,
  moveCard,
  restoreCard,
  tagCounts,
  updateCard,
} from './cards'
import Dexie from 'dexie'
import { db, SinoFlashDB } from './db'
import { cardStats, endSession, recordResult, sessionTally, startSession, tally } from './results'
import { getSettings, updateSettings } from './settings'
import { DEFAULT_SETTINGS } from './types'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const xiexie = {
  simplified: '谢谢',
  traditional: '謝謝',
  pinyin: 'xiè xie',
  meaning: 'thank you',
  tags: ['HSK1', ' greetings ', 'hsk1'],
}
const laji = {
  simplified: '垃圾',
  traditional: '垃圾',
  pinyin: 'lā jī',
  pinyinTW: 'lè sè',
  meaning: 'garbage',
  tags: ['home'],
}

describe('cards', () => {
  it('adds a card with a UUID, timestamps and normalised tags', async () => {
    const c = await addCard(xiexie)
    expect(c.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(c.createdAt).toBe(c.updatedAt)
    expect(c.tags).toEqual(['greetings', 'hsk1'])
    expect(c.notes).toBe('')
    expect(await db.cards.get(c.id)).toEqual(c)
  })

  it('updates fields and bumps updatedAt', async () => {
    const c = await addCard(xiexie)
    await new Promise((r) => setTimeout(r, 2))
    await updateCard(c.id, { meaning: 'thanks', tags: ['Polite Words'] })
    const u = (await db.cards.get(c.id))!
    expect(u.meaning).toBe('thanks')
    expect(u.tags).toEqual(['polite-words'])
    expect(u.updatedAt).toBeGreaterThan(c.updatedAt)
  })

  it('soft-deletes and restores', async () => {
    const c = await addCard(xiexie)
    await deleteCard(c.id)
    expect(await listCards()).toEqual([])
    expect(await db.cards.count()).toBe(1)
    await restoreCard(c.id)
    expect((await listCards()).map((x) => x.id)).toEqual([c.id])
  })

  it('filters by tags and by text in hanzi, pinyin (tones optional) or meaning', async () => {
    await addCards([xiexie, laji])
    const words = async (f: Parameters<typeof listCards>[0]) =>
      (await listCards(f)).map((c) => c.simplified).sort()
    expect(await words({ tags: ['hsk1'] })).toEqual(['谢谢'])
    // Several tags: any of them, unless tagMatch is 'all'; text still narrows.
    expect(await words({ tags: ['hsk1', 'home'] })).toEqual(['垃圾', '谢谢'])
    expect(await words({ tags: ['hsk1', 'home'], tagMatch: 'all' })).toEqual([])
    expect(await words({ tags: ['hsk1', 'greetings'], tagMatch: 'all' })).toEqual(['谢谢'])
    expect(await words({ tags: ['hsk1', 'home'], text: 'garbage' })).toEqual(['垃圾'])
    expect(await words({ text: '謝' })).toEqual(['谢谢'])
    expect(await words({ text: 'xie' })).toEqual(['谢谢'])
    expect(await words({ text: 'lā jī' })).toEqual(['垃圾'])
    expect(await words({ text: 'lese' })).toEqual(['垃圾']) // Taiwan reading
    expect(await words({ text: 'GARBAGE' })).toEqual(['垃圾'])
    expect(await words({})).toEqual(['垃圾', '谢谢'])
  })

  describe('card numbers', () => {
    const word = (w: string) => ({ simplified: w, traditional: w, pinyin: '', meaning: '' })
    const order = async () => (await listCards()).map((c) => c.simplified).join('')
    const add = async (ws: string) => {
      for (const w of ws) await addCard(word(w))
    }

    it('numbers cards in the order added, also when added in bulk, and keeps it on edits', async () => {
      await add('一二')
      await addCards([word('三'), word('四')])
      expect(await order()).toBe('一二三四')
      const [one] = await listCards()
      await updateCard(one.id, { meaning: 'one' })
      expect(await order()).toBe('一二三四')
      expect([...(await cardNumbers()).values()]).toEqual([1, 2, 3, 4])
    })

    it('moves a card to a number; the others move along', async () => {
      await add('一二三四五')
      const id = (w: string) => listCards().then((cs) => cs.find((c) => c.simplified === w)!.id)
      await moveCard(await id('四'), 2)
      expect(await order()).toBe('一四二三五') // pushed down
      await moveCard(await id('一'), 4)
      expect(await order()).toBe('四二三一五') // moved later: the ones between move up
      await moveCard(await id('五'), 0)
      expect(await order()).toBe('五四二三一') // clamped to 1
      await moveCard(await id('五'), 99)
      expect(await order()).toBe('四二三一五') // clamped to the last
    })

    it('numbers live cards without gaps', async () => {
      await add('一二三')
      const [, two] = await listCards()
      await deleteCard(two.id)
      expect([...(await cardNumbers()).values()]).toEqual([1, 2])
      await addCard(word('四'))
      expect(await order()).toBe('一三四')
      await restoreCard(two.id)
      expect(await order()).toBe('一二三四')
    })

    it('upgrades a v1 database: numbered in the order added', async () => {
      await db.delete()
      const v1 = new Dexie('sinoflash-v1-test')
      v1.version(1).stores({ cards: 'id, simplified, traditional, *tags, updatedAt' })
      const at = (w: string, createdAt: number, updatedAt: number) => ({
        ...word(w),
        id: w,
        notes: '',
        tags: [],
        createdAt,
        updatedAt,
      })
      await v1.table('cards').bulkAdd([at('二', 2, 9), at('一', 1, 5), at('三', 3, 3)])
      v1.close()
      const v2 = new SinoFlashDB('sinoflash-v1-test')
      const cards = await v2.cards.orderBy('position').toArray()
      expect(cards.map((c) => [c.simplified, c.position])).toEqual([
        ['一', 1],
        ['二', 2],
        ['三', 3],
      ])
      await v2.delete()
    })
  })

  it('counts tags on live cards', async () => {
    const [a] = await addCards([xiexie, laji])
    expect([...(await tagCounts())]).toEqual([
      ['greetings', 1],
      ['home', 1],
      ['hsk1', 1],
    ])
    await deleteCard(a.id)
    expect([...(await tagCounts())]).toEqual([['home', 1]])
  })

  it('finds duplicates by word (either script) and reading, ignoring tones', async () => {
    await addCard(xiexie)
    expect(
      await findDuplicate({ simplified: '谢谢', traditional: '謝謝', pinyin: 'xie xie' }),
    ).toBeDefined()
    expect(
      await findDuplicate({ simplified: 'x', traditional: '謝謝', pinyin: 'xiè xie' }),
    ).toBeDefined()
    expect(
      await findDuplicate({ simplified: '行', traditional: '行', pinyin: 'xíng' }),
    ).toBeUndefined()
  })
})

describe('results and stats', () => {
  it('tallies correct (all three kinds) and skipped (incl. partial) out of the total', () => {
    const t = tally(
      (
        [
          'correct-fast',
          'correct',
          'correct-manual',
          'skip',
          'correct-fast',
          'incorrect-partial',
        ] as const
      ).map((outcome) => ({ outcome })),
    )
    expect(t).toEqual({
      total: 6,
      correct: 4,
      skipped: 2,
      fast: 2,
      manual: 1,
      partial: 1,
      correctPct: 67,
      skipPct: 33,
    })
    expect(tally([])).toMatchObject({ total: 0, correctPct: null, skipPct: null })
  })

  it('records results per session and derives per-card stats', async () => {
    const [a, b] = await addCards([xiexie, laji])
    const s = await startSession({ tags: ['hsk1'] }, DEFAULT_SETTINGS)
    expect(s.settings).toEqual({
      variant: 'zh-TW',
      tones: 'lenient',
      fastThresholdMs: 3000,
      script: 'both-traditional',
    })
    await recordResult(s.id, a.id, 'correct-fast', 1800.4)
    await recordResult(s.id, b.id, 'skip', 5000)
    const r = await recordResult(s.id, a.id, 'correct', 4200)
    expect(r.timeMs).toBe(4200)
    expect(r.appVersion).toMatch(/^\d+\.\d+\.\d+/)
    await endSession(s.id)

    expect(await sessionTally(s.id)).toMatchObject({ total: 3, correct: 2, skipped: 1 })
    const stats = await cardStats()
    expect(stats.get(a.id)).toMatchObject({
      total: 2,
      correct: 2,
      fast: 1,
      correctPct: 100,
      lastSeen: r.at,
    })
    expect(stats.get(b.id)).toMatchObject({ total: 1, skipped: 1, skipPct: 100 })
    expect((await db.sessions.get(s.id))!.endedAt).toBeGreaterThanOrEqual(s.startedAt)
  })
})

describe('settings', () => {
  it('returns defaults, then saved values', async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS)
    await updateSettings({ variant: 'zh-CN', fastThresholdMs: 4000 })
    expect(await getSettings()).toEqual({
      ...DEFAULT_SETTINGS,
      variant: 'zh-CN',
      fastThresholdMs: 4000,
    })
  })
})
