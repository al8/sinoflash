import { stripTones } from '../lib/chinese.ts'
import { db } from './db.ts'
import type { Card, CardFilter, NewCard } from './types.ts'

const normTag = (t: string) => t.trim().toLowerCase().replace(/\s+/g, '-')
export const normalizeTags = (tags: string[] = []) =>
  [...new Set(tags.map(normTag).filter(Boolean))].sort()

export async function addCard(input: NewCard): Promise<Card> {
  const now = Date.now()
  const card: Card = {
    id: crypto.randomUUID(),
    simplified: input.simplified.trim(),
    traditional: input.traditional.trim(),
    pinyin: input.pinyin.trim(),
    meaning: input.meaning.trim(),
    notes: input.notes?.trim() ?? '',
    tags: normalizeTags(input.tags),
    createdAt: now,
    updatedAt: now,
  }
  if (input.pinyinTW?.trim()) card.pinyinTW = input.pinyinTW.trim()
  await db.cards.add(card)
  return card
}

/** Adds many cards in one transaction (bulk import). */
export async function addCards(inputs: NewCard[]): Promise<Card[]> {
  return db.transaction('rw', db.cards, () => Promise.all(inputs.map(addCard)))
}

export async function updateCard(
  id: string,
  patch: Partial<Omit<Card, 'id' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  const changes: Partial<Card> = { ...patch, updatedAt: Date.now() }
  if (patch.tags) changes.tags = normalizeTags(patch.tags)
  await db.cards.update(id, changes)
}

/** Soft delete: hidden everywhere, but kept so past results still make sense. */
export const deleteCard = (id: string) => updateCard(id, { deletedAt: Date.now() })
export const restoreCard = (id: string) => updateCard(id, { deletedAt: undefined })

export function matchesFilter(card: Card, filter: CardFilter): boolean {
  if (card.deletedAt) return false
  if (filter.tags?.length && !filter.tags.every((t) => card.tags.includes(normTag(t)))) return false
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

/** Live (not deleted) cards matching the filter, newest first. */
export async function listCards(filter: CardFilter = {}): Promise<Card[]> {
  const all = await db.cards.orderBy('updatedAt').reverse().toArray()
  return all.filter((c) => matchesFilter(c, filter))
}

/** Tags in use, with how many live cards have each. */
export async function tagCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  await db.cards.each((c) => {
    if (c.deletedAt) return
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
