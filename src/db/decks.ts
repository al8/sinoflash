// Decks: named lists of your words, like playlists. A word lives once in the library and can
// be in any number of decks; its progress stays on the word. Deleting a deck, or taking a
// word out of one, never deletes the word. Everything is soft-deleted (kept for sync).
import { db } from './db.ts'
import type { Card, Deck, DeckCard, SharedDeck } from './types.ts'

export interface DeckInfo {
  deck: Deck
  /** Live (not deleted) words in it. */
  count: number
}

const linkId = (deckId: string, cardId: string) => `${deckId}|${cardId}`
const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ')

/** Live decks by name, each with how many live words it has. */
export async function listDecks(): Promise<DeckInfo[]> {
  const [decks, links, cards] = await Promise.all([
    db.decks.toArray(),
    db.deckCards.toArray(),
    db.cards.toArray(),
  ])
  const liveCard = new Set(cards.filter((c) => !c.deletedAt).map((c) => c.id))
  const counts = new Map<string, number>()
  for (const l of links)
    if (!l.deletedAt && liveCard.has(l.cardId))
      counts.set(l.deckId, (counts.get(l.deckId) ?? 0) + 1)
  return decks
    .filter((d) => !d.deletedAt)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((deck) => ({ deck, count: counts.get(deck.id) ?? 0 }))
}

/** The ids of the words in a deck (deleted words included; callers keep only live ones). */
export async function deckCardIds(deckId: string): Promise<Set<string>> {
  const links = await db.deckCards.where('deckId').equals(deckId).toArray()
  return new Set(links.filter((l) => !l.deletedAt).map((l) => l.cardId))
}

/** A live deck with this name (case ignored), other than `except`. */
async function nameTaken(name: string, except?: string): Promise<boolean> {
  const n = cleanName(name).toLowerCase()
  const decks = await db.decks.toArray()
  return decks.some((d) => !d.deletedAt && d.id !== except && d.name.toLowerCase() === n)
}

/** Check a deck name: an error for people, or null if it's fine. */
export async function deckNameProblem(name: string, except?: string): Promise<string | null> {
  const n = cleanName(name)
  if (!n) return 'A deck needs a name.'
  if (await nameTaken(n, except)) return `There's already a deck called “${n}”.`
  return null
}

export async function createDeck(name: string): Promise<Deck> {
  const problem = await deckNameProblem(name)
  if (problem) throw new Error(problem)
  const now = Date.now()
  const deck: Deck = {
    id: crypto.randomUUID(),
    name: cleanName(name),
    createdAt: now,
    updatedAt: now,
  }
  await db.decks.add(deck)
  return deck
}

export async function renameDeck(id: string, name: string): Promise<void> {
  const problem = await deckNameProblem(name, id)
  if (problem) throw new Error(problem)
  await db.decks.update(id, { name: cleanName(name), updatedAt: Date.now() })
}

/** Delete a deck (its words stay in the library). */
export const deleteDeck = (id: string) =>
  db.decks.update(id, { deletedAt: Date.now(), updatedAt: Date.now() })
export const restoreDeck = (id: string) =>
  db.decks.update(id, { deletedAt: undefined, updatedAt: Date.now() })

/** Put words into a deck; returns the ids it added (ones already in it are left alone). */
export function addToDeck(deckId: string, cardIds: string[]): Promise<string[]> {
  return db.transaction('rw', db.deckCards, async () => {
    const ids = [...new Set(cardIds)]
    const have = await db.deckCards.bulkGet(ids.map((c) => linkId(deckId, c)))
    const now = Date.now()
    const added = ids.filter((_, i) => !have[i] || have[i].deletedAt)
    await db.deckCards.bulkPut(
      added.map((cardId): DeckCard => ({
        id: linkId(deckId, cardId),
        deckId,
        cardId,
        addedAt: now,
        updatedAt: now,
      })),
    )
    return added
  })
}

/** Take words out of a deck; returns the ids it removed (for undo). */
export function removeFromDeck(deckId: string, cardIds: string[]): Promise<string[]> {
  return db.transaction('rw', db.deckCards, async () => {
    const ids = [...new Set(cardIds)]
    const have = await db.deckCards.bulkGet(ids.map((c) => linkId(deckId, c)))
    const now = Date.now()
    const live = have.filter((l): l is DeckCard => !!l && !l.deletedAt)
    for (const l of live) await db.deckCards.update(l.id, { deletedAt: now, updatedAt: now })
    return live.map((l) => l.cardId)
  })
}

/** The picked deck, unless it's been deleted (then: all words). Shared decks are checked
 * against `shared` when given. */
export function liveDeckId(
  decks: DeckInfo[] | undefined,
  id: string | undefined,
  shared?: SharedDeck[],
) {
  if (!id || !decks) return id
  const token = sharedToken(id)
  if (token) return !shared || shared.some((d) => d.token === token) ? id : undefined
  return decks.some((d) => d.deck.id === id) ? id : undefined
}

// ---- sharing by link ----

/** A random link token: 128 bits, URL-safe (22 characters). */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** Share a deck by link (it works once the deck has synced); returns its token. */
export async function shareDeck(id: string): Promise<string> {
  const deck = await db.decks.get(id)
  if (!deck) throw new Error('That deck is gone.')
  if (deck.shareToken) return deck.shareToken
  const shareToken = newToken()
  await db.decks.update(id, { shareToken, updatedAt: Date.now() })
  return shareToken
}

/** Stop sharing: the old link stops working (once this has synced). */
export const stopSharingDeck = (id: string) =>
  db.decks.update(id, { shareToken: undefined, updatedAt: Date.now() })

/** The deck picker's value for a deck shared with you. */
export const sharedDeckKey = (token: string) => `shared:${token}`
/** The token, if a picker value / filter deckId is a shared deck. */
export const sharedToken = (deckId: string | undefined) =>
  deckId?.startsWith('shared:') ? deckId.slice('shared:'.length) : null

/** Decks shared with you (your "Shared with me" list), by name. Your own decks (a link you
 * opened yourself) aren't listed: they're already in your decks. */
export async function listSharedDecks(): Promise<SharedDeck[]> {
  const own = new Set((await db.decks.toArray()).filter((d) => !d.deletedAt).map((d) => d.id))
  return (await db.sharedDecks.toArray())
    .filter((d) => !d.removedAt && !own.has(d.deckId))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

/** The words of a deck shared with you, as last fetched. */
export async function sharedDeckCards(token: string): Promise<Card[]> {
  const deck = await db.sharedDecks.get(token)
  return deck && !deck.removedAt ? (deck.cards ?? []) : []
}
