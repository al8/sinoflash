import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createBackup, createLibraryExport, parseBackup, restoreBackup } from './backup'
import { addCard, deleteCard, listCards, tagCounts } from './cards'
import { db } from './db'
import {
  addToDeck,
  createDeck,
  deckNameProblem,
  deleteDeck,
  listDecks,
  liveDeckId,
  removeFromDeck,
  renameDeck,
  restoreDeck,
  shareDeck,
  stopSharingDeck,
} from './decks'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const word = (w: string, tags: string[] = []) =>
  addCard({ simplified: w, traditional: w, pinyin: '', meaning: w, tags })
const names = (cards: { simplified: string }[]) => cards.map((c) => c.simplified).join('')
const summary = async () =>
  (await listDecks()).map(({ deck, count }) => `${deck.name}:${count}`).join(' ')

describe('decks', () => {
  it('lists words in a deck, and a word can be in several decks', async () => {
    const [a, b, c] = [await word('一'), await word('二'), await word('三')]
    const hsk = await createDeck('  HSK   1 ')
    const trip = await createDeck('Trip')
    expect(hsk.name).toBe('HSK 1')
    expect(await addToDeck(hsk.id, [a.id, b.id, a.id])).toEqual([a.id, b.id])
    expect(await addToDeck(hsk.id, [b.id, c.id])).toEqual([c.id]) // 二 was already in it
    await addToDeck(trip.id, [b.id])
    expect(names(await listCards({ deckId: hsk.id }))).toBe('一二三')
    expect(names(await listCards({ deckId: trip.id }))).toBe('二')
    expect(names(await listCards())).toBe('一二三')
    expect(await summary()).toBe('HSK 1:3 Trip:1')
  })

  it('narrows search and tags within a deck, and counts tags in it', async () => {
    const [a, b] = [await word('一', ['num']), await word('二', ['num'])]
    await word('茶', ['food'])
    const d = await createDeck('Numbers')
    await addToDeck(d.id, [a.id, b.id])
    expect(names(await listCards({ deckId: d.id, text: '二' }))).toBe('二')
    expect(names(await listCards({ deckId: d.id, tags: ['food'] }))).toBe('')
    expect([...(await tagCounts(d.id))]).toEqual([['num', 2]])
  })

  it('takes words out (and puts them back), never deleting them', async () => {
    const [a, b] = [await word('一'), await word('二')]
    const d = await createDeck('D')
    await addToDeck(d.id, [a.id, b.id])
    expect(await removeFromDeck(d.id, [a.id, a.id])).toEqual([a.id])
    expect(await removeFromDeck(d.id, [a.id])).toEqual([]) // already out
    expect(names(await listCards({ deckId: d.id }))).toBe('二')
    expect(names(await listCards())).toBe('一二')
    expect(await addToDeck(d.id, [a.id])).toEqual([a.id]) // undo
    expect(names(await listCards({ deckId: d.id }))).toBe('一二')
  })

  it('leaves deleted words out of decks and their counts', async () => {
    const [a, b] = [await word('一'), await word('二')]
    const d = await createDeck('D')
    await addToDeck(d.id, [a.id, b.id])
    await deleteCard(a.id)
    expect(names(await listCards({ deckId: d.id }))).toBe('二')
    expect(await summary()).toBe('D:1')
  })

  it('renames, and refuses empty or duplicate names (case ignored)', async () => {
    const d = await createDeck('HSK 1')
    await createDeck('Trip')
    expect(await deckNameProblem(' ')).toBe('A deck needs a name.')
    expect(await deckNameProblem('hsk 1')).toBe("There's already a deck called “hsk 1”.")
    await expect(createDeck('TRIP')).rejects.toThrow('already a deck')
    await expect(renameDeck(d.id, 'trip')).rejects.toThrow('already a deck')
    await renameDeck(d.id, 'hsk 1') // its own name, other case: fine
    await renameDeck(d.id, 'HSK one')
    expect(await summary()).toBe('HSK one:0 Trip:0')
  })

  it('deletes a deck but keeps its words, and can restore it', async () => {
    const a = await word('一')
    const d = await createDeck('D')
    await addToDeck(d.id, [a.id])
    await deleteDeck(d.id)
    expect(await summary()).toBe('')
    expect(names(await listCards())).toBe('一')
    expect(liveDeckId(await listDecks(), d.id)).toBeUndefined()
    expect(await deckNameProblem('D')).toBeNull() // the name is free again
    await restoreDeck(d.id)
    expect(await summary()).toBe('D:1')
    expect(liveDeckId(await listDecks(), d.id)).toBe(d.id)
  })
})

describe('decks in backups', () => {
  async function sample() {
    const [a, b] = [await word('一'), await word('二')]
    const gone = await word('三')
    const d = await createDeck('Keep')
    const old = await createDeck('Old')
    await addToDeck(d.id, [a.id, b.id, gone.id])
    await removeFromDeck(d.id, [b.id])
    await deleteCard(gone.id)
    await deleteDeck(old.id)
    return { a, b, d }
  }

  it('a full backup restores decks exactly (replace)', async () => {
    const { d } = await sample()
    const b = parseBackup(JSON.stringify(await createBackup()))
    expect(b.decks).toHaveLength(2)
    await db.delete()
    await db.open()
    await restoreBackup(b, 'replace')
    expect(await summary()).toBe('Keep:1')
    expect(names(await listCards({ deckId: d.id }))).toBe('一')
  })

  it('a library file has only live decks and their live words, and merges in', async () => {
    const { d } = await sample()
    const raw = await createLibraryExport()
    expect(raw.decks.map((x) => x.name)).toEqual(['Keep'])
    expect(raw.deckCards).toHaveLength(1) // 一 (二 was taken out, 三 is deleted)
    const b = parseBackup(JSON.stringify(raw))
    await db.delete()
    await db.open()
    await restoreBackup(b, 'merge')
    expect(await summary()).toBe('Keep:1')
    expect(names(await listCards({ deckId: d.id }))).toBe('一')
  })

  it('merge keeps the newer edit of a deck', async () => {
    const { d } = await sample()
    const b = parseBackup(JSON.stringify(await createBackup()))
    await new Promise((r) => setTimeout(r, 2))
    await renameDeck(d.id, 'Renamed here')
    await restoreBackup(b, 'merge')
    expect(await summary()).toBe('Renamed here:1')
  })

  it('loads files from before decks', async () => {
    await word('一')
    const old = { ...(await createBackup()) } as Partial<Awaited<ReturnType<typeof createBackup>>>
    delete old.decks
    delete old.deckCards
    const b = parseBackup(JSON.stringify(old))
    expect([b.decks, b.deckCards]).toEqual([[], []])
    await restoreBackup(b, 'merge')
    expect(await summary()).toBe('')
  })

  it('shares by a long random link token, reused until sharing stops', async () => {
    const deck = await createDeck('Tea')
    const token = await shareDeck(deck.id)
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(await shareDeck(deck.id)).toBe(token)
    await stopSharingDeck(deck.id)
    expect((await db.decks.get(deck.id))?.shareToken).toBeUndefined()
    const again = await shareDeck(deck.id)
    expect(again).not.toBe(token)
  })
})
