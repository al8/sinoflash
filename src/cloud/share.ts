// Opening a deck someone shared by link: fetch it (no account needed), keep a read-only copy
// in "Shared with me", and copy it into your own library. No sign-in library here: an
// anonymous token comes straight from the auth service.
import { addCard, findDuplicate } from '../db/cards.ts'
import { db } from '../db/db.ts'
import { addToDeck, createDeck, deckNameProblem } from '../db/decks.ts'
import type { Card, Deck, SharedDeck } from '../db/types.ts'
import { AUTH_URL, DATA_API_URL } from './config.ts'

export { shareUrl } from './shareUrl.ts'

interface Fetched {
  id: string
  name: string
  cards: Card[]
}

/** A short-lived token for anonymous Data API calls. */
async function anonymousToken(): Promise<string> {
  const res = await fetch(`${AUTH_URL}/token/anonymous`, { credentials: 'omit' })
  if (!res.ok) throw new Error(`The sign-in service said ${res.status}.`)
  const { token } = (await res.json()) as { token: string }
  return token
}

/** The deck behind a link, or null if it isn't shared (any more). Throws if unreachable. */
async function fetchShared(token: string): Promise<Fetched | null> {
  const res = await fetch(`${DATA_API_URL}/rpc/shared_deck`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await anonymousToken()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ token }),
  })
  if (!res.ok) throw new Error(`The sharing service said ${res.status}.`)
  return (await res.json()) as Fetched | null
}

export type OpenResult =
  | { state: 'ok'; deck: SharedDeck }
  /** Not shared (any more), or a wrong link. `deck`: the copy kept from before, if any. */
  | { state: 'gone'; deck?: SharedDeck }
  /** Couldn't reach the service. `deck`: the copy kept from before, if any. */
  | { state: 'offline'; deck?: SharedDeck; message: string }

/**
 * Open a shared deck: fetch it and keep it in "Shared with me" (put back on the list if it
 * was taken off). Offline, falls back to the copy kept from before.
 */
export async function openSharedDeck(token: string): Promise<OpenResult> {
  const kept = await db.sharedDecks.get(token)
  let fetched: Fetched | null
  try {
    fetched = await fetchShared(token)
  } catch (e) {
    const message =
      e instanceof TypeError || !navigator.onLine
        ? "Couldn't reach the sharing service. Check your connection."
        : (e as Error).message
    return { state: 'offline', deck: kept?.cards ? kept : undefined, message }
  }
  const now = Date.now()
  if (!fetched) {
    if (kept && !kept.gone) await db.sharedDecks.update(token, { gone: true, updatedAt: now })
    return { state: 'gone', deck: kept?.cards ? { ...kept, gone: true } : undefined }
  }
  const deck: SharedDeck = {
    token,
    deckId: fetched.id,
    name: fetched.name,
    cards: fetched.cards,
    fetchedAt: now,
    savedAt: kept && !kept.removedAt ? kept.savedAt : now,
    // Only a change to what's on the list counts as an edit (for sync), not a refresh.
    updatedAt:
      !kept || kept.removedAt || kept.name !== fetched.name || kept.gone ? now : kept.updatedAt,
  }
  await db.sharedDecks.put(deck)
  return { state: 'ok', deck }
}

const REFRESH_MS = 60 * 60_000

/**
 * Re-check the decks on "Shared with me" that weren't checked in the last hour (or whose words
 * haven't been fetched on this device yet): picks up the owner's changes and stopped links.
 * Quietly does nothing offline.
 */
export async function refreshSharedDecks(maxAgeMs = REFRESH_MS): Promise<void> {
  const now = Date.now()
  const due = (await db.sharedDecks.toArray()).filter(
    (d) => !d.removedAt && !d.gone && (!d.cards || !d.fetchedAt || now - d.fetchedAt >= maxAgeMs),
  )
  for (const d of due) {
    const r = await openSharedDeck(d.token).catch(() => null)
    if (r?.state === 'offline') return
  }
}

/** Take a deck off "Shared with me" (the link still works; opening it adds it back). */
export const removeSharedDeck = (token: string) =>
  db.sharedDecks.update(token, {
    removedAt: Date.now(),
    updatedAt: Date.now(),
    cards: undefined,
  })

export interface CopyResult {
  deck: Deck
  added: number
  /** Words you already had (matched by hanzi and reading): put in the deck, not duplicated. */
  existing: number
}

/** Copy a shared deck into your library as a new deck of your own. */
export async function copySharedDeck(shared: SharedDeck): Promise<CopyResult> {
  let name = shared.name
  for (let n = 2; await deckNameProblem(name); n++) name = `${shared.name} (${n})`
  const deck = await createDeck(name)
  const ids: string[] = []
  let added = 0
  for (const c of shared.cards ?? []) {
    const have = await findDuplicate(c)
    if (have) ids.push(have.id)
    else {
      const card = await addCard({
        simplified: c.simplified,
        traditional: c.traditional,
        pinyin: c.pinyin,
        pinyinTW: c.pinyinTW,
        meaning: c.meaning,
        notes: c.notes,
        tags: c.tags,
      })
      ids.push(card.id)
      added++
    }
  }
  await addToDeck(deck.id, ids)
  return { deck, added, existing: ids.length - added }
}
