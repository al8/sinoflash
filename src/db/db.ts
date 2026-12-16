import Dexie, { type EntityTable } from 'dexie'
import type { Card, Result, Session, Settings } from './types.ts'

export interface SettingRow {
  key: keyof Settings
  value: Settings[keyof Settings]
}

export class SinoFlashDB extends Dexie {
  cards!: EntityTable<Card, 'id'>
  sessions!: EntityTable<Session, 'id'>
  results!: EntityTable<Result, 'id'>
  settings!: EntityTable<SettingRow, 'key'>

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
  }
}

export const db = new SinoFlashDB()

/**
 * Ask the browser not to evict our data under storage pressure (Safari is aggressive).
 * Returns whether storage is persistent. Safe to call repeatedly.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}
