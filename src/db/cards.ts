import { stripTones } from '../lib/chinese.ts'
import { db } from './db.ts'
import { deckCardIds, sharedDeckCards, sharedToken } from './decks.ts'
import { flagsByCard } from './stats.ts'
import type { Card, CardFilter, NewCard } from './types.ts'

const normTag = (t: string) => t.trim().toLowerCase().replace(/\s+/g, '-')
export const normalizeTags = (tags: string[] = []) =>
  [...new Set(tags.map(normTag).filter(Boolean))].sort()

/** The next free position (after every card, deleted ones included). */
async function nextPosition(): Promise<number> {
  const last = await db.cards.orderBy('position').last()
  return (last?.position ?? 0) + 1
}

/** Adds a card at the end (it gets the next number). */
export async function addCard(input: NewCard, position?: number): Promise<Card> {
  const now = Date.now()
  const card: Card = {
    id: crypto.randomUUID(),
    simplified: input.simplified.trim(),
    traditional: input.traditional.trim(),
    pinyin: input.pinyin.trim(),
    meaning: input.meaning.trim(),
    notes: input.notes?.trim() ?? '',
    tags: normalizeTags(input.tags),
    position: position ?? (await nextPosition()),
    createdAt: now,
    updatedAt: now,
  }
  if (input.pinyinTW?.trim()) card.pinyinTW = input.pinyinTW.trim()
  await db.cards.add(card)
  return card
}

/** Adds many cards in one transaction (bulk import). */
export async function addCards(inputs: NewCard[]): Promise<Card[]> {
  return db.transaction('rw', db.cards, async () => {
    const first = await nextPosition()
    return Promise.all(inputs.map((c, i) => addCard(c, first + i)))
  })
}

/** Live cards in number order (1 = first). */
async function liveCards(): Promise<Card[]> {
  const all = await db.cards.orderBy('position').toArray()
  return all.filter((c) => !c.deletedAt)
}

/** Each live card's number: 1 for the first, in position order, with no gaps. */
export async function cardNumbers(): Promise<Map<string, number>> {
  return new Map((await liveCards()).map((c, i) => [c.id, i + 1]))
}

/**
 * Give a card a new number: it takes that spot and the cards from there on move down one
 * (or up one, when it moves later). Numbers past either end are clamped.
 */
export async function moveCard(id: string, to: number): Promise<void> {
  await db.transaction('rw', db.cards, async () => {
    const cards = await liveCards()
    const from = cards.findIndex((c) => c.id === id)
    if (from < 0) return
    const [card] = cards.splice(from, 1)
    cards.splice(Math.min(Math.max(Math.round(to), 1), cards.length + 1) - 1, 0, card)
    const now = Date.now()
    await Promise.all(
      cards.map((c, i) =>
        c.position === i + 1 ? null : db.cards.update(c.id, { position: i + 1, updatedAt: now }),
      ),
    )
  })
}

export async function updateCard(
  id: string,
  patch: Partial<Omit<Card, 'id' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  const changes: Partial<Card> = { ...patch, updatedAt: Date.now() }
  if (patch.tags) changes.tags = normalizeTags(patch.tags)
  await db.cards.update(id, changes)
}

/** Cards' tags before a bulk tag change (only the cards it changed), so it can be undone. */
export interface TagUndo {
  before: { id: string; tags: string[] }[]
  /** How many of those cards are live (not deleted): the number to show. */
  words: number
}

/** Set each card's tags to `next(tags)`, saving only the cards that actually change. */
async function retag(cards: Card[], next: (tags: string[]) => string[]): Promise<TagUndo> {
  const now = Date.now()
  const undo: TagUndo = { before: [], words: 0 }
  for (const c of cards) {
    const tags = normalizeTags(next(c.tags))
    if (tags.join('|') === c.tags.join('|')) continue
    undo.before.push({ id: c.id, tags: c.tags })
    if (!c.deletedAt) undo.words++
    await db.cards.update(c.id, { tags, updatedAt: now })
  }
  return undo
}

/** Bulk edit: add and remove tags on the given cards (deleted ones are left alone). */
export function editTags(
  ids: string[],
  change: { add?: string[]; remove?: string[] },
): Promise<TagUndo> {
  const add = normalizeTags(change.add)
  const remove = new Set(normalizeTags(change.remove))
  return db.transaction('rw', db.cards, async () => {
    const cards = (await db.cards.bulkGet(ids)).filter((c): c is Card => !!c && !c.deletedAt)
    return retag(cards, (tags) => [...tags.filter((t) => !remove.has(t)), ...add])
  })
}

/**
 * Rename a tag on every card that has it (deleted cards too, so restoring one doesn't bring
 * the old name back). Renaming onto a tag already in use merges the two.
 */
export function renameTag(from: string, to: string): Promise<TagUndo> {
  const [f, t] = [normTag(from), normTag(to)]
  if (!t) throw new Error('A tag needs a name.')
  return db.transaction('rw', db.cards, async () =>
    retag(await db.cards.where('tags').equals(f).toArray(), (tags) =>
      tags.map((x) => (x === f ? t : x)),
    ),
  )
}

/** Remove a tag from every card that has it (deleted cards too). */
export function deleteTag(tag: string): Promise<TagUndo> {
  const f = normTag(tag)
  return db.transaction('rw', db.cards, async () =>
    retag(await db.cards.where('tags').equals(f).toArray(), (tags) => tags.filter((x) => x !== f)),
  )
}

/** Undo a bulk tag change: put the tags back as they were. */
export function undoTags(undo: TagUndo): Promise<void> {
  return db.transaction('rw', db.cards, async () => {
    const now = Date.now()
    for (const { id, tags } of undo.before) await db.cards.update(id, { tags, updatedAt: now })
  })
}

/** Soft delete: hidden everywhere, but kept so past results still make sense. */
export const deleteCard = (id: string) => updateCard(id, { deletedAt: Date.now() })
export const restoreCard = (id: string) => updateCard(id, { deletedAt: undefined })

/** Soft-delete many cards at once; returns the IDs it deleted (for undo). */
export function deleteCards(ids: string[]): Promise<string[]> {
  return db.transaction('rw', db.cards, async () => {
    const live = (await db.cards.bulkGet(ids)).filter((c): c is Card => !!c && !c.deletedAt)
    const now = Date.now()
    for (const c of live) await db.cards.update(c.id, { deletedAt: now, updatedAt: now })
    return live.map((c) => c.id)
  })
}

/** Undo deleteCards: the words come back in their old places. */
export function restoreCards(ids: string[]): Promise<void> {
  return db.transaction('rw', db.cards, async () => {
    const now = Date.now()
    for (const id of ids) await db.cards.update(id, { deletedAt: undefined, updatedAt: now })
  })
}

export function matchesFilter(card: Card, filter: CardFilter): boolean {
  if (card.deletedAt) return false
  if (filter.tags?.length) {
    const has = (t: string) => card.tags.includes(normTag(t))
    if (filter.tagMatch === 'all' ? !filter.tags.every(has) : !filter.tags.some(has)) return false
  }
  const q = filter.text?.trim().toLowerCase()
  if (q) {
    const plainQ = stripTones(q).replace(/\s+/g, '')
    const hay = [
      card.simplified,
      card.traditional,
      card.meaning.toLowerCase(),
      card.notes.toLowerCase(),
    ]
    const pinyins = [card.pinyin, card.pinyinTW ?? ''].map((p) => stripTones(p).replace(/\s+/g, ''))
    if (!hay.some((h) => h.includes(q)) && !pinyins.some((p) => plainQ && p.includes(plainQ)))
      return false
  }
  return true
}

/** Live (not deleted) cards matching the filter, in number order (1 = first). */
export async function listCards(filter: CardFilter = {}): Promise<Card[]> {
  const shared = sharedToken(filter.deckId)
  const inDeck = filter.deckId && !shared ? await deckCardIds(filter.deckId) : null
  // A deck shared with you: its own words, not your library's.
  const source = shared ? await sharedDeckCards(shared) : await liveCards()
  const cards = source.filter((c) => (!inDeck || inDeck.has(c.id)) && matchesFilter(c, filter))
  if (!filter.flags?.length) return cards
  const flags = await flagsByCard() // result-based: from the drill history
  return cards.filter((c) => filter.flags!.every((f) => flags.get(c.id)?.includes(f)))
}

/** Tags in use, with how many live cards have each (in one deck, if given). */
export async function tagCounts(deckId?: string): Promise<Map<string, number>> {
  const shared = sharedToken(deckId)
  const inDeck = deckId && !shared ? await deckCardIds(deckId) : null
  const counts = new Map<string, number>()
  const cards = shared ? await sharedDeckCards(shared) : await db.cards.toArray()
  cards.forEach((c) => {
    if (c.deletedAt || (inDeck && !inDeck.has(c.id))) return
    for (const t of c.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  })
  return new Map([...counts].sort(([a], [b]) => a.localeCompare(b)))
}

/** A live card with the same word (either script) and reading, if any. */
export async function findDuplicate(
  word: Pick<Card, 'simplified' | 'traditional' | 'pinyin'>,
): Promise<Card | undefined> {
  const candidates = await db.cards
    .where('simplified')
    .equals(word.simplified)
    .or('traditional')
    .equals(word.traditional)
    .toArray()
  const p = stripTones(word.pinyin).replace(/\s+/g, '')
  return candidates.find((c) => !c.deletedAt && stripTones(c.pinyin).replace(/\s+/g, '') === p)
}
