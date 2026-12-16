import { useLiveQuery } from 'dexie-react-hooks'
import { getSettings } from '../db/settings.ts'
import { DEFAULT_SETTINGS, type Settings } from '../db/types.ts'

/** Current settings (live: updates when they change anywhere). Defaults until loaded. */
export function useSettings(): Settings {
  return useLiveQuery(getSettings, [], DEFAULT_SETTINGS)
}
