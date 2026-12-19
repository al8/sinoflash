import { type SettingRow, db } from './db.ts'
import { DEFAULT_SETTINGS, type Settings } from './types.ts'

/** All settings, with defaults for anything never changed. */
export async function getSettings(): Promise<Settings> {
  const rows = await db.settings.toArray()
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Partial<Settings>
  return { ...DEFAULT_SETTINGS, ...saved }
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  const updatedAt = Date.now()
  const rows = Object.entries(patch).map(
    ([key, value]) => ({ key, value, updatedAt }) as SettingRow,
  )
  await db.settings.bulkPut(rows)
}
