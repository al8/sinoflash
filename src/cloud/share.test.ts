import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addCard, listCards, tagCounts } from '../db/cards'
import { db } from '../db/db'
import { deckCardIds, listDecks, listSharedDecks, sharedDeckKey } from '../db/decks'
import type { Card } from '../db/types'
import { copySharedDeck, openSharedDeck, refreshSharedDecks, removeSharedDeck } from './share'

const TOKEN = 'abcdefghijklmnopqrstuv'
const card = (id: string, w: string, tags: string[] = []): Card => ({
  id,
  simplified: w,
  traditional: w,
  pinyin: '',
  meaning: w,
  notes: '',
  tags,
  position: 1,
  createdAt: 1,
  updatedAt: 1,
})
// What the owner's deck holds on the server (null: not shared).
let shared: { id: string; name: string; cards: Card[] } | null
let rpcCalls: { auth: string | null; token: string }[]

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input)
  const json = (v: unknown) => Promise.resolve(new Response(JSON.stringify(v), { status: 200 }))
  if (url.endsWith('/token/anonymous')) return json({ token: 'anon-jwt' })
  if (url.endsWith('/rpc/shared_deck')) {
    const { token } = JSON.parse(String(init!.body)) as { token: string }
    rpcCalls.push({ auth: new Headers(init!.headers).get('Authorization'), token })
    return json(token === TOKEN ? shared : null)
  }
  throw new Error(`unexpected request ${url}`)
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  shared = { id: 'd1', name: 'Tea words', cards: [card('c1', '茶', ['food']), card('c2', '水')] }
  rpcCalls = []
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
})
afterEach(() => vi.unstubAllGlobals())

const names = (cards: { simplified: string }[]) => cards.map((c) => c.simplified).join('')
const key = sharedDeckKey(TOKEN)

describe('a deck shared by link', () => {
  it('opens with an anonymous token and is kept under Shared with me', async () => {
    await addCard({ simplified: '一', traditional: '一', pinyin: '', meaning: 'one' })
    const r = await openSharedDeck(TOKEN)
    expect(r.state).toBe('ok')
    expect(rpcCalls).toEqual([{ auth: 'Bearer anon-jwt', token: TOKEN }])
    expect((await listSharedDecks()).map((d) => d.name)).toEqual(['Tea words'])
    expect(names(await listCards({ deckId: key }))).toBe('茶水')
    expect(await tagCounts(key)).toEqual(new Map([['food', 1]]))
    // Not mixed into your own library.
    expect(names(await listCards({}))).toBe('一')
  })

  it('follows the owner’s changes, and says when it’s no longer shared', async () => {
    await openSharedDeck(TOKEN)
    shared = { ...shared!, name: 'Tea', cards: [card('c1', '茶')] }
    await openSharedDeck(TOKEN)
    expect(names(await listCards({ deckId: key }))).toBe('茶')
    expect((await listSharedDecks())[0].name).toBe('Tea')

    shared = null
    const r = await openSharedDeck(TOKEN)
    expect(r.state).toBe('gone')
    // The copy kept here still works.
    expect(r.deck?.name).toBe('Tea')
    expect(names(await listCards({ deckId: key }))).toBe('茶')
  })

  it('a wrong link is gone, and offline falls back to the kept copy', async () => {
    expect(await openSharedDeck('wrong-token-xxxxxxxxxx')).toEqual({ state: 'gone' })
    await openSharedDeck(TOKEN)
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    )
    const r = await openSharedDeck(TOKEN)
    expect(r).toMatchObject({ state: 'offline', deck: { name: 'Tea words' } })
  })

  it('copies into your library as a new deck, reusing words you have', async () => {
    await addCard({ simplified: '茶', traditional: '茶', pinyin: '', meaning: 'tea (mine)' })
    const r = await openSharedDeck(TOKEN)
    if (r.state !== 'ok') throw new Error('not opened')
    const first = await copySharedDeck(r.deck)
    expect(first).toMatchObject({ added: 1, existing: 1, deck: { name: 'Tea words' } })
    expect(names(await listCards({}))).toBe('茶水')
    expect((await deckCardIds(first.deck.id)).size).toBe(2)
    // Copying again: no new words, and a deck name that doesn't clash.
    const second = await copySharedDeck(r.deck)
    expect(second).toMatchObject({ added: 0, existing: 2, deck: { name: 'Tea words (2)' } })
    expect((await listDecks()).length).toBe(2)
  })

  it('can be taken off the list; opening the link again brings it back', async () => {
    await openSharedDeck(TOKEN)
    await removeSharedDeck(TOKEN)
    expect(await listSharedDecks()).toEqual([])
    expect(await listCards({ deckId: key })).toEqual([])
    await openSharedDeck(TOKEN)
    expect((await listSharedDecks()).length).toBe(1)
  })

  it('re-checks the list now and then, and marks stopped links', async () => {
    await openSharedDeck(TOKEN)
    await refreshSharedDecks()
    expect(rpcCalls.length).toBe(1) // checked just now: not again
    shared = null
    await refreshSharedDecks(0)
    expect(rpcCalls.length).toBe(2)
    expect((await listSharedDecks())[0]).toMatchObject({ gone: true })
    await refreshSharedDecks(0)
    expect(rpcCalls.length).toBe(2) // a stopped link isn't checked again
  })
})
