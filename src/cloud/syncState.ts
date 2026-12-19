// The small, always-loaded side of sync: who's signed in (a hint, so the app knows whether
// to load the sync engine), this device's id, how far each account has synced, deletions
// waiting to be pushed, and the sync status the UI shows. No network code and no sign-in
// library here: those live in sync.ts and auth.ts, loaded only when needed.
import { useSyncExternalStore } from 'react'

export type SyncKind =
  | 'card'
  | 'deck'
  | 'deckCard'
  | 'session'
  | 'result'
  | 'study'
  | 'setting'
  /** A deck shared with you that you keep in "Shared with me" (its words aren't synced). */
  | 'savedDeck'

export interface AccountHint {
  id: string
  email: string
}

const KEY = 'sinoflash.sync'
const read = <T>(k: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(`${KEY}.${k}`)
    return v === null ? fallback : (JSON.parse(v) as T)
  } catch {
    return fallback
  }
}
const write = (k: string, v: unknown) => {
  try {
    if (v === undefined) localStorage.removeItem(`${KEY}.${k}`)
    else localStorage.setItem(`${KEY}.${k}`, JSON.stringify(v))
  } catch {
    // Storage full or blocked: sync just starts over next time.
  }
}

/** This browser's id: study time is kept per device, so two devices don't overwrite it. */
export function deviceId(): string {
  let id = read<string | null>('device', null)
  if (!id) {
    id = crypto.randomUUID()
    write('device', id)
  }
  return id
}

/** The account signed in here (remembered so the app can start syncing on load). */
export const accountHint = () => read<AccountHint | null>('account', null)
export function setAccountHint(a: AccountHint | null) {
  write('account', a ?? undefined)
  notify()
}

/** How far an account has synced on this device. Absent = never (sync asks first). */
export interface SyncMarks {
  /** Local changes from this time on (ms, this device's clock) still need pushing. */
  pushedAt: number
  /** The server's change counter already pulled. */
  pulledSeq: number
}
export const syncMarks = (userId: string) => read<SyncMarks | null>(`marks.${userId}`, null)
export const setSyncMarks = (userId: string, m: SyncMarks | null) =>
  write(`marks.${userId}`, m ?? undefined)

/**
 * After restoring a backup, push and pull everything again (restored records keep their
 * old timestamps, so they'd look already pushed). Accounts that never synced stay that way.
 */
export function resetSyncMarks() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(`${KEY}.marks.`))
        localStorage.setItem(k, JSON.stringify({ pushedAt: 0, pulledSeq: 0 }))
    }
  } catch {
    // ignore
  }
}

/** Records deleted for good here (deleted drills), waiting to be deleted in the account. */
export interface Deletion {
  kind: SyncKind
  id: string
  at: number
}
export const pendingDeletions = () => read<Deletion[]>('deletions', [])
export function recordDeletions(items: { kind: SyncKind; id: string }[]) {
  if (!items.length) return
  const at = Date.now()
  write('deletions', [...pendingDeletions(), ...items.map((d) => ({ ...d, at }))])
  localChanged()
}
/** Forget deletions that have been pushed (ones recorded meanwhile stay). */
export function clearDeletions(pushed: Deletion[]) {
  const done = new Set(pushed.map((d) => `${d.kind}|${d.id}|${d.at}`))
  write(
    'deletions',
    pendingDeletions().filter((d) => !done.has(`${d.kind}|${d.id}|${d.at}`)),
  )
}

// ---- status, shown in Settings → Account and the banner ----

export type SyncStatus =
  | { state: 'off' }
  | { state: 'syncing' }
  | { state: 'synced'; at: number }
  | { state: 'offline' }
  | { state: 'error'; message: string }
  /** First sync here: this device has words the account doesn't. */
  | { state: 'ask'; deviceOnly: number; inAccount: number }

let status: SyncStatus = { state: 'off' }
const listeners = new Set<() => void>()
function notify() {
  for (const l of listeners) l()
}
export const syncStatus = () => status
export function setSyncStatus(s: SyncStatus) {
  status = s
  notify()
}
function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useSyncStatus = () => useSyncExternalStore(subscribe, syncStatus)
export const useAccountHint = () => useSyncExternalStore(subscribe, accountHintSnapshot)
// A stable snapshot (the same object until it changes), as useSyncExternalStore needs.
let hintCache: { raw: string | null; value: AccountHint | null } = { raw: null, value: null }
function accountHintSnapshot(): AccountHint | null {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(`${KEY}.account`)
  } catch {
    // ignore
  }
  if (raw !== hintCache.raw) hintCache = { raw, value: accountHint() }
  return hintCache.value
}

// ---- local changes: the sync engine listens to schedule a sync ----

const changeListeners = new Set<() => void>()
/** Pulled records being written: those aren't local changes. */
let applyingRemote = 0
export async function whileApplyingRemote<T>(f: () => Promise<T>): Promise<T> {
  applyingRemote++
  try {
    return await f()
  } finally {
    applyingRemote--
  }
}
export function localChanged() {
  if (applyingRemote) return
  for (const l of changeListeners) l()
}
export function onLocalChange(l: () => void) {
  changeListeners.add(l)
  return () => changeListeners.delete(l)
}
