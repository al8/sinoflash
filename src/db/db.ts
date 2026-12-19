import Dexie, { type EntityTable } from 'dexie'
import { localChanged } from '../cloud/syncState.ts'
import type {
  Card,
  Deck,
  DeckCard,
  Result,
  Session,
  Settings,
  SharedDeck,
  StudyTime,
} from './types.ts'

export interface SettingRow {
  key: keyof Settings
  value: Settings[keyof Settings]
  /** When it was last changed (absent in rows from before sync). */
  updatedAt?: number
}

export class SinoFlashDB extends Dexie {
  cards!: EntityTable<Card, 'id'>
  sessions!: EntityTable<Session, 'id'>
  results!: EntityTable<Result, 'id'>
  settings!: EntityTable<SettingRow, 'key'>
  study!: EntityTable<StudyTime, 'id'>
  decks!: EntityTable<Deck, 'id'>
  deckCards!: EntityTable<DeckCard, 'id'>
  sharedDecks!: EntityTable<SharedDeck, 'token'>

  constructor(name = 'sinoflash') {
    super(name)
    // Schema is versioned: to change it, add db.version(2).stores({...}).upgrade(...) below,
    // never edit version 1 (existing browsers already have it).
    this.version(1).stores({
      cards: 'id, simplified, traditional, *tags, updatedAt',
      sessions: 'id, startedAt',
      results: 'id, cardId, sessionId, at',
      settings: 'key',
    })
    // v2: cards get a position (their number), first numbered in the order they were added.
    this.version(2)
      .stores({ cards: 'id, simplified, traditional, *tags, updatedAt, position' })
      .upgrade(async (tx) => {
        const cards = await tx.table<Card, string>('cards').toArray()
        cards.sort((a, b) => a.createdAt - b.createdAt)
        await Promise.all(cards.map((c, i) => tx.table('cards').update(c.id, { position: i + 1 })))
      })
    // v3: study time per day and bucket (drill / learn / passive).
    this.version(3).stores({ study: 'id, day' })
    // v4: study time in 5-minute slots (short Stats ranges chart it). Day totals from v3 become
    // one slot at the start of their day.
    this.version(4)
      .stores({ study: 'id, day, start' })
      .upgrade(async (tx) => {
        const study = tx.table('study')
        const old = await study.toArray()
        await study.clear()
        await study.bulkPut(
          old.map((r) => {
            const start = new Date(`${r.day}T00:00`).getTime()
            return { ...r, id: `${start}|${r.bucket}`, start }
          }),
        )
      })
    // v5: decks (named lists of words) and which words are in each.
    this.version(5).stores({ decks: 'id, name', deckCards: 'id, deckId, cardId' })
    // v6: decks shared with you by link ("Shared with me").
    this.version(6).stores({ sharedDecks: 'token' })
  }
}

export const db = new SinoFlashDB()

// Any change to synced data tells the sync engine (if one is running) to sync soon.
for (const table of [
  db.cards,
  db.decks,
  db.deckCards,
  db.sessions,
  db.results,
  db.study,
  db.settings,
  db.sharedDecks,
]) {
  table.hook('creating', () => void localChanged())
  table.hook('updating', () => void localChanged())
  table.hook('deleting', () => void localChanged())
}

/**
 * Ask the browser not to evict our data under storage pressure (Safari is aggressive).
 * Returns whether storage is persistent. Safe to call repeatedly.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}
