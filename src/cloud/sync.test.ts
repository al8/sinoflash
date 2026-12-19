import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addCard, updateCard } from '../db/cards'
import { db } from '../db/db'
import { addToDeck, createDeck } from '../db/decks'
import { endSession, recordResult, startSession } from '../db/results'
import { updateSettings } from '../db/settings'
import { addStudyTime, deleteSession } from '../db/stats'
import { DEFAULT_SETTINGS } from '../db/types'
import { openSharedDeck } from './share'
import { answerFirstSync, clearDeviceAfterSync, syncNow } from './sync'
import { deviceId, setAccountHint, syncMarks, syncStatus } from './syncState'

// A stand-in for the Data API: sync_rows of one account, newer write wins (as push_rows).
interface ServerRow {
  kind: string
  id: string
  data: unknown
  updated_at: number
  seq: number
}
let server: Map<string, ServerRow>
let seq: number

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input))
  const json = (v: unknown) => Promise.resolve(new Response(JSON.stringify(v), { status: 200 }))
  // Opening a deck someone shared (anonymous, not this account's rows).
  if (url.pathname.endsWith('/token/anonymous')) return json({ token: 'anon' })
  if (url.pathname.endsWith('/rpc/shared_deck'))
    return json({
      id: 'theirs',
      name: 'Their deck',
      cards: [{ id: 'tc1', simplified: '猫', traditional: '貓', pinyin: 'māo', meaning: 'cat' }],
    })
  if (url.pathname.endsWith('/rpc/push_rows')) {
    const { rows } = JSON.parse(String(init!.body)) as { rows: Omit<ServerRow, 'seq'>[] }
    const keys = rows.map((r) => `${r.kind}|${r.id}`)
    if (new Set(keys).size !== keys.length) throw new Error('repeated row in one push')
    let n = 0
    for (const r of rows) {
      const had = server.get(`${r.kind}|${r.id}`)
      if (had && had.updated_at >= r.updated_at) continue
      server.set(`${r.kind}|${r.id}`, { ...r, seq: ++seq })
      n++
    }
    return json(n)
  }
  if (url.pathname.endsWith('/sync_rows')) {
    const p = url.searchParams
    const all = [...server.values()]
    if (p.get('kind') === 'eq.card')
      return json(
        all
          .filter((r) => r.kind === 'card')
          .map((r) => ({
            id: r.id,
            deletedAt: (r.data as { deletedAt?: number } | null)?.deletedAt?.toString() ?? null,
          })),
      )
    const after = Number(p.get('seq')!.replace('gt.', ''))
    return json(all.filter((r) => r.seq > after).sort((a, b) => a.seq - b.seq))
  }
  throw new Error(`unexpected request ${url}`)
}

const word = (w: string) => addCard({ simplified: w, traditional: w, pinyin: '', meaning: w })
const localWords = async () =>
  (await db.cards.toArray())
    .filter((c) => !c.deletedAt)
    .map((c) => c.simplified)
    .sort()
    .join('')
const serverKinds = () =>
  [...server.values()]
    .map((r) => r.kind)
    .sort()
    .join(' ')
/** Another browser: empty database, its own device id, never synced. */
async function otherDevice() {
  await db.delete()
  await db.open()
  localStorage.removeItem('sinoflash.sync.device')
  localStorage.removeItem('sinoflash.sync.marks.u1')
  localStorage.removeItem('sinoflash.sync.deletions')
}

beforeEach(async () => {
  server = new Map()
  seq = 0
  localStorage.clear()
  await db.delete()
  await db.open()
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  setAccountHint({ id: 'u1', email: 'me@example.com' })
})
afterEach(() => vi.unstubAllGlobals())

describe('sync', () => {
  it('asks before the first upload, then uploads everything', async () => {
    const [a, b] = [await word('一'), await word('二')]
    const deck = await createDeck('Numbers')
    await addToDeck(deck.id, [a.id, b.id])
    const s = await startSession({}, DEFAULT_SETTINGS)
    await recordResult(s.id, a.id, 'correct', 900)
    await endSession(s.id)
    await addStudyTime('drill', 60_000)

    await syncNow()
    expect(syncStatus()).toEqual({ state: 'ask', deviceOnly: 2, inAccount: 0 })
    expect(server.size).toBe(0)

    await answerFirstSync('merge')
    expect(syncStatus().state).toBe('synced')
    expect(serverKinds()).toBe('card card deck deckCard deckCard result session study')
    expect(server.get(`study|${(await db.study.toArray())[0].id}|${deviceId()}`)).toBeTruthy()
    expect(syncMarks('u1')?.pulledSeq).toBe(8)
  })

  it("doesn't ask when the device has no words of its own", async () => {
    await syncNow()
    expect(syncStatus().state).toBe('synced')
  })

  it('a second device can add its words, or take the account’s instead', async () => {
    await word('一')
    await syncNow()
    await answerFirstSync('merge')

    await otherDevice()
    await word('茶')
    await syncNow()
    expect(syncStatus()).toEqual({ state: 'ask', deviceOnly: 1, inAccount: 1 })
    await answerFirstSync('replace')
    expect(await localWords()).toBe('一')

    await otherDevice()
    await word('水')
    await syncNow()
    await answerFirstSync('merge')
    expect(await localWords()).toBe('一水')
  })

  it('the newer edit wins both ways', async () => {
    const a = await word('一')
    const b = await word('二')
    await syncNow()
    await answerFirstSync('merge')

    // Another device renamed 一 later (newer on the server); here 二 was edited (newer here).
    const row = server.get(`card|${a.id}`)!
    server.set(row.kind + '|' + row.id, {
      ...row,
      data: {
        ...(row.data as object),
        meaning: 'one (from the phone)',
        updatedAt: Date.now() + 5000,
      },
      updated_at: Date.now() + 5000,
      seq: ++seq,
    })
    await new Promise((r) => setTimeout(r, 2))
    await updateCard(b.id, { meaning: 'two (edited here)' })
    await syncNow()
    expect((await db.cards.get(a.id))!.meaning).toBe('one (from the phone)')
    expect((server.get(`card|${b.id}`)!.data as { meaning: string }).meaning).toBe(
      'two (edited here)',
    )
  })

  it('pushes only learning settings, and takes newer ones from the account', async () => {
    await updateSettings({ variant: 'zh-CN', micDeviceId: 'usb-mic', rate: 0.7 })
    await syncNow()
    expect([...server.keys()].sort()).toEqual(['setting|variant'])

    server.set('setting|tones', {
      kind: 'setting',
      id: 'tones',
      data: { key: 'tones', value: 'strict', updatedAt: Date.now() + 1000 },
      updated_at: Date.now() + 1000,
      seq: ++seq,
    })
    server.set('setting|voiceURI', {
      kind: 'setting',
      id: 'voiceURI',
      data: { key: 'voiceURI', value: 'x', updatedAt: Date.now() + 1000 },
      updated_at: Date.now() + 1000,
      seq: ++seq,
    })
    await syncNow()
    expect((await db.settings.get('tones'))?.value).toBe('strict')
    expect(await db.settings.get('voiceURI')).toBeUndefined() // per device: never taken
  })

  it("keeps study time per device: other devices' slots are added, ours aren't overwritten", async () => {
    await addStudyTime('learn', 30_000)
    await syncNow()
    const mine = (await db.study.toArray())[0]
    // The same slot from another device, and our own slot echoed back with a bigger time.
    server.set(`study|${mine.id}|phone`, {
      kind: 'study',
      id: `${mine.id}|phone`,
      data: { ...mine, ms: 45_000, updatedAt: Date.now() + 1000 },
      updated_at: Date.now() + 1000,
      seq: ++seq,
    })
    const echo = server.get(`study|${mine.id}|${deviceId()}`)!
    server.set(echo.kind + '|' + echo.id, {
      ...echo,
      data: { ...mine, ms: 999_999 },
      updated_at: Date.now() + 1000,
      seq: ++seq,
    })
    await syncNow()
    const slots = (await db.study.toArray()).map((s) => `${s.id.split('|').length}:${s.ms}`).sort()
    expect(slots).toEqual(['2:30000', '3:45000'])
  })

  it('deleting a drill deletes it in the account, and on other devices', async () => {
    const a = await word('一')
    const s = await startSession({}, DEFAULT_SETTINGS)
    await recordResult(s.id, a.id, 'skip', 500)
    await syncNow()
    await answerFirstSync('merge')
    expect(serverKinds()).toBe('card result session')

    await deleteSession(s.id)
    await syncNow()
    expect(
      [...server.values()]
        .filter((r) => r.data === null)
        .map((r) => r.kind)
        .sort(),
    ).toEqual(['result', 'session'])

    // Another device that had the drill drops it when it pulls the deletion.
    await otherDevice()
    await syncNow()
    expect(await db.sessions.count()).toBe(0)
    expect(await db.results.count()).toBe(0)
    expect(await localWords()).toBe('一')
  })

  it('keeps Shared with me in step across devices, without copying the words', async () => {
    await syncNow()
    await openSharedDeck('a-shared-token-123456')
    await syncNow()
    const row = server.get('savedDeck|a-shared-token-123456')!
    expect(row.data).toMatchObject({ name: 'Their deck' })
    expect(row.data).not.toHaveProperty('cards')

    await otherDevice()
    await syncNow()
    // The words come from the link, fetched in the background after the sync.
    await vi.waitFor(async () =>
      expect((await db.sharedDecks.get('a-shared-token-123456'))?.cards?.length).toBe(1),
    )
    expect(await db.cards.count()).toBe(0)
  })

  it('clears the device on sign-out only after a sync, keeping settings', async () => {
    await word('一')
    await updateSettings({ sessionLength: 7 })
    await syncNow()
    await answerFirstSync('merge')
    await word('二') // not synced yet: clearing syncs it first
    await clearDeviceAfterSync()
    expect(await db.cards.count()).toBe(0)
    expect(serverKinds()).toContain('card card')
    expect((await db.settings.toArray()).length).toBeGreaterThan(0)
    expect(syncMarks('u1')).toBeNull()

    await word('三')
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    )
    await expect(clearDeviceAfterSync()).rejects.toThrow('nothing was cleared')
    expect(await localWords()).toBe('三')
  })

  it('says offline when there is no connection, and errors in plain words', async () => {
    await syncNow()
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('nope', { status: 500 }))),
    )
    await word('一')
    await syncNow()
    expect(syncStatus()).toMatchObject({ state: 'error' })
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    )
    await syncNow()
    expect(syncStatus()).toEqual({ state: 'offline' })
  })
})
