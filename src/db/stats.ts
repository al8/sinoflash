// Loading what the Stats page and the result-based filters need.
import { cardFlags, dayKey, slotStart, statsByCard } from '../lib/stats.ts'
import { recordDeletions } from '../cloud/syncState.ts'
import { db } from './db.ts'
import { getSettings } from './settings.ts'
import type { Card, CardFlag, Result, Session, StudyBucket, StudyTime } from './types.ts'

/** Add study time to a bucket, in the 5-minute slot of `at` (when it was measured). */
export async function addStudyTime(bucket: StudyBucket, ms: number, at = Date.now()) {
  if (ms <= 0) return
  const start = slotStart(at)
  const id = `${start}|${bucket}`
  await db.transaction('rw', db.study, async () => {
    const row = await db.study.get(id)
    await db.study.put({
      id,
      start,
      day: dayKey(start),
      bucket,
      ms: (row?.ms ?? 0) + Math.round(ms),
      updatedAt: Date.now(),
    })
  })
}

export interface StatsData {
  results: Result[]
  sessions: Session[]
  /** Every card, deleted ones too (old results still name them). */
  cards: Card[]
  study: StudyTime[]
}

/** Everything from `fromDay` (YYYY-MM-DD) on, or all time. */
export async function loadStats(fromDay: string | null): Promise<StatsData> {
  const from = fromDay ? new Date(`${fromDay}T00:00`).getTime() : 0
  const [results, sessions, library, study, shared] = await Promise.all([
    db.results.where('at').aboveOrEqual(from).toArray(),
    db.sessions.where('startedAt').aboveOrEqual(from).toArray(),
    db.cards.toArray(),
    fromDay ? db.study.where('day').aboveOrEqual(fromDay).toArray() : db.study.toArray(),
    db.sharedDecks.toArray(),
  ])
  // Words drilled from decks shared with you count too (they aren't in your library).
  const ids = new Set(library.map((c) => c.id))
  const cards = [...library]
  for (const d of shared)
    for (const c of d.cards ?? [])
      if (!ids.has(c.id)) {
        ids.add(c.id)
        cards.push(c)
      }
  return { results, sessions, cards, study }
}

/** Delete a session and its results (e.g. a test run). Sync deletes them in the account too. */
export async function deleteSession(id: string): Promise<void> {
  const resultIds = await db.transaction('rw', db.sessions, db.results, async () => {
    const ids = (await db.results.where('sessionId').equals(id).primaryKeys()) as string[]
    await db.results.bulkDelete(ids)
    await db.sessions.delete(id)
    return ids
  })
  recordDeletions([
    { kind: 'session', id },
    ...resultIds.map((r) => ({ kind: 'result' as const, id: r })),
  ])
}

/** A card's results, oldest first. */
export const cardHistory = (cardId: string) =>
  db.results.where('cardId').equals(cardId).sortBy('at')

/** Each live card's result-based flags (all-time history). */
export async function flagsByCard(): Promise<Map<string, CardFlag[]>> {
  const [results, settings] = await Promise.all([db.results.toArray(), getSettings()])
  const stats = statsByCard(results)
  const out = new Map<string, CardFlag[]>()
  for (const [id, s] of stats) {
    const flags = cardFlags(s, settings.fastThresholdMs)
    if (flags.length) out.set(id, flags)
  }
  return out
}

/** How many live cards have each flag. */
export async function flagCounts(): Promise<Map<CardFlag, number>> {
  const [flags, live] = await Promise.all([
    flagsByCard(),
    db.cards.filter((c) => !c.deletedAt).primaryKeys(),
  ])
  const counts = new Map<CardFlag, number>()
  for (const id of live)
    for (const f of flags.get(id) ?? []) counts.set(f, (counts.get(f) ?? 0) + 1)
  return counts
}
