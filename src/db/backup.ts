// JSON backup of everything: the library, drill history, study time and settings.
// Restoring either merges into what's here (default) or replaces it all.
import { type SettingRow, db } from './db.ts'
import type { Card, Result, Session, Settings, StudyTime } from './types.ts'

/** Bumped if the file's shape changes; older files must still load. */
export const BACKUP_FORMAT = 1

/** Settings tied to one computer (or to backing up itself): never exported or restored. */
export const DEVICE_SETTINGS: readonly (keyof Settings)[] = [
  'micDeviceId',
  'voiceURI',
  'englishVoiceURI',
  'lastBackupAt',
]

export interface Backup {
  app: 'sinoflash'
  format: number
  exportedAt: number
  appVersion: string
  cards: Card[]
  sessions: Session[]
  results: Result[]
  study: StudyTime[]
  /** Only settings that were changed from their defaults (device ones left out). */
  settings: Partial<Settings>
}

export async function createBackup(): Promise<Backup> {
  return db.transaction(
    'r',
    [db.cards, db.sessions, db.results, db.study, db.settings],
    async () => {
      const rows = await db.settings.toArray()
      return {
        app: 'sinoflash' as const,
        format: BACKUP_FORMAT,
        exportedAt: Date.now(),
        appVersion: __APP_VERSION__,
        cards: await db.cards.orderBy('position').toArray(),
        sessions: await db.sessions.orderBy('startedAt').toArray(),
        results: await db.results.orderBy('at').toArray(),
        study: await db.study.orderBy('start').toArray(),
        settings: Object.fromEntries(
          rows.filter((r) => !DEVICE_SETTINGS.includes(r.key)).map((r) => [r.key, r.value]),
        ) as Partial<Settings>,
      }
    },
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

/** e.g. sinoflash-backup-2026-12-16.json (local date). */
export function backupFileName(at: number): string {
  const d = new Date(at)
  return `sinoflash-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}

/** Read a backup file's text; throws an Error with a message for people if it isn't one. */
export function parseBackup(text: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("This file isn't a SinoFlash backup (it isn't JSON).")
  }
  const b = data as Partial<Backup> | null
  if (!b || typeof b !== 'object' || b.app !== 'sinoflash')
    throw new Error("This file isn't a SinoFlash backup.")
  if (typeof b.format !== 'number' || b.format > BACKUP_FORMAT)
    throw new Error('This backup is from a newer version of SinoFlash. Update the app first.')
  for (const key of ['cards', 'sessions', 'results', 'study'] as const)
    if (!Array.isArray(b[key])) throw new Error(`This backup is damaged: "${key}" is missing.`)
  if (b.cards!.some((c) => !c || typeof c.id !== 'string' || typeof c.simplified !== 'string'))
    throw new Error('This backup is damaged: a word is missing its ID or hanzi.')
  return { ...b, settings: b.settings ?? {} } as Backup
}

export interface RestoreSummary {
  cardsAdded: number
  cardsUpdated: number
  sessionsAdded: number
  resultsAdded: number
}

/**
 * Restore a backup.
 * - merge: matched by ID. A card is replaced only by a newer edit; drills, results and study
 *   slots that aren't here are added (a slot in both keeps the longer time). Nothing is
 *   deleted, and settings stay as they are. Card numbers then follow position order, with
 *   ties (a card new here landing on an existing number) going to the earlier-created card.
 * - replace: everything is wiped, then the backup is restored as it was, settings included
 *   (device settings, like the microphone, keep their current values).
 */
export async function restoreBackup(
  backup: Backup,
  mode: 'merge' | 'replace',
): Promise<RestoreSummary> {
  return db.transaction(
    'rw',
    [db.cards, db.sessions, db.results, db.study, db.settings],
    async () => {
      if (mode === 'replace') {
        await Promise.all([db.cards.clear(), db.sessions.clear(), db.results.clear()])
        await db.study.clear()
        const keep = (await db.settings.toArray()).filter((r) => DEVICE_SETTINGS.includes(r.key))
        await db.settings.clear()
        await db.settings.bulkPut(keep)
        const restored = Object.entries(backup.settings)
          .filter(([k]) => !DEVICE_SETTINGS.includes(k as keyof Settings))
          .map(([key, value]) => ({ key, value }) as SettingRow)
        await db.settings.bulkPut(restored)
        await db.cards.bulkPut(backup.cards)
        await db.sessions.bulkPut(backup.sessions)
        await db.results.bulkPut(backup.results)
        await db.study.bulkPut(backup.study)
        return {
          cardsAdded: backup.cards.length,
          cardsUpdated: 0,
          sessionsAdded: backup.sessions.length,
          resultsAdded: backup.results.length,
        }
      }

      // Merge.
      const have = new Map((await db.cards.toArray()).map((c) => [c.id, c]))
      let cardsAdded = 0
      let cardsUpdated = 0
      for (const c of backup.cards) {
        const mine = have.get(c.id)
        if (!mine) cardsAdded++
        else if (c.updatedAt > mine.updatedAt) cardsUpdated++
        else continue
        have.set(c.id, c)
      }
      // Renumber so positions are unique again (a card new here may share a number).
      const ordered = [...have.values()].sort(
        (a, b) => a.position - b.position || a.createdAt - b.createdAt,
      )
      await db.cards.bulkPut(ordered.map((c, i) => ({ ...c, position: i + 1 })))

      const missing = <T extends { id: string }>(rows: T[], found: (T | undefined)[]) =>
        rows.filter((_, i) => !found[i])
      const sessions = missing(
        backup.sessions,
        await db.sessions.bulkGet(backup.sessions.map((r) => r.id)),
      )
      const results = missing(
        backup.results,
        await db.results.bulkGet(backup.results.map((r) => r.id)),
      )
      await db.sessions.bulkAdd(sessions)
      await db.results.bulkAdd(results)
      const sessionsAdded = sessions.length
      const resultsAdded = results.length

      const slots = await db.study.bulkGet(backup.study.map((s) => s.id))
      await db.study.bulkPut(
        backup.study.map((s, i) => (slots[i] && slots[i].ms > s.ms ? slots[i] : s)),
      )
      return { cardsAdded, cardsUpdated, sessionsAdded, resultsAdded }
    },
  )
}

/** How much is stored: shown with the backup controls. */
export async function dataCounts() {
  const cards = await db.cards.filter((c) => !c.deletedAt).count()
  return { cards, sessions: await db.sessions.count(), results: await db.results.count() }
}
