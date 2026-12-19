// Sync between this browser's IndexedDB and the signed-in account (Neon Data API, table
// sync_rows; see server/schema.sql). Loaded only when someone is signed in.
//
// Each sync pushes local records changed since the last push, then pulls rows the server
// changed since the last pull. The newer timestamp wins, both here and on the server.
// - cards, decks, deck words, drills: their updatedAt (deletes are soft, so they win too)
// - results: their time (they never change); study slots: kept per device, summed in Stats
// - settings: only the learning ones (SYNCED_SETTINGS); per-device ones stay here
// Drills deleted here for good are pushed as deletions (data: null).
import type { Table } from 'dexie'
import { db, type SettingRow } from '../db/db.ts'
import type {
  Card,
  Deck,
  DeckCard,
  Result,
  Session,
  Settings,
  SharedDeck,
  StudyTime,
} from '../db/types.ts'
import { accessToken } from './auth.ts'
import { DATA_API_URL } from './config.ts'
import {
  type Deletion,
  type SyncKind,
  type SyncMarks,
  accountHint,
  clearDeletions,
  deviceId,
  onLocalChange,
  pendingDeletions,
  setSyncMarks,
  setSyncStatus,
  syncMarks,
  syncStatus,
  whileApplyingRemote,
} from './syncState.ts'

/** Settings that follow you between devices. The rest (mic, voices, speeds…) stay per device. */
export const SYNCED_SETTINGS: readonly (keyof Settings)[] = [
  'variant',
  'script',
  'tones',
  'fastThresholdMs',
  'drillMode',
  'drillSeconds',
  'sessionLength',
  'sessionOrder',
  'learnPauseMs',
  'theme',
]

export interface Row {
  kind: SyncKind
  id: string
  data: unknown
  updated_at: number
}
interface PulledRow extends Row {
  seq: number
}

const PAGE = 1000
const BATCH = 500
/** Pull a little before the last seq: a write that committed late isn't missed. */
const OVERLAP = 100

class SignedOut extends Error {}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await accessToken()
  if (!token) throw new SignedOut('Signed out')
  const res = await fetch(DATA_API_URL + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`The sync service said ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`)
  }
  return res
}

/** Every row the server changed after `seq`, oldest first. */
async function pullSince(seq: number): Promise<PulledRow[]> {
  const out: PulledRow[] = []
  for (let after = seq; ;) {
    const res = await api(
      `/sync_rows?select=kind,id,data,updated_at,seq&seq=gt.${after}&order=seq.asc&limit=${PAGE}`,
    )
    const page = (await res.json()) as PulledRow[]
    out.push(...page)
    if (page.length < PAGE) return out
    after = page[page.length - 1].seq
  }
}

async function push(rows: Row[]): Promise<void> {
  for (let i = 0; i < rows.length; i += BATCH)
    await api('/rpc/push_rows', {
      method: 'POST',
      body: JSON.stringify({ rows: rows.slice(i, i + BATCH) }),
    })
}

const studyCloudId = (s: StudyTime) => `${s.id}|${deviceId()}`
/** A slot from another device (pulled) has its device in the id: `start|bucket|device`. */
const isOtherDevice = (s: StudyTime) => s.id.split('|').length > 2

/** Local records changed at or after `since` (0 = everything), as rows to push. */
export async function localRows(since: number): Promise<Row[]> {
  const [cards, decks, links, sessions, results, study, settings, saved] = await Promise.all([
    db.cards.toArray(),
    db.decks.toArray(),
    db.deckCards.toArray(),
    db.sessions.toArray(),
    db.results.toArray(),
    db.study.toArray(),
    db.settings.toArray(),
    db.sharedDecks.toArray(),
  ])
  const rows: Row[] = []
  const add = (kind: SyncKind, id: string, data: unknown, at: number) => {
    if (at >= since) rows.push({ kind, id, data, updated_at: at })
  }
  for (const c of cards) add('card', c.id, c, c.updatedAt)
  for (const d of decks) add('deck', d.id, d, d.updatedAt)
  for (const l of links) add('deckCard', l.id, l, l.updatedAt)
  for (const s of sessions) add('session', s.id, s, s.updatedAt)
  for (const r of results) add('result', r.id, r, r.at)
  for (const s of study)
    if (!isOtherDevice(s)) add('study', studyCloudId(s), s, s.updatedAt ?? s.start)
  for (const s of settings)
    if (SYNCED_SETTINGS.includes(s.key)) add('setting', s.key, s, s.updatedAt ?? 0)
  // Only what's on the list: the words come from the link when it's opened.
  for (const { cards: _c, fetchedAt: _f, ...d } of saved) add('savedDeck', d.token, d, d.updatedAt)
  return rows
}

/** Write pulled rows here where they're new or newer. Returns how many it wrote. */
export async function applyRows(rows: Row[]): Promise<number> {
  const mine = `|${deviceId()}`
  return whileApplyingRemote(() =>
    db.transaction(
      'rw',
      [
        db.cards,
        db.decks,
        db.deckCards,
        db.sessions,
        db.results,
        db.study,
        db.settings,
        db.sharedDecks,
      ],
      async () => {
        let written = 0
        for (const r of rows) {
          if (r.kind === 'study' && r.id.endsWith(mine)) continue // our own slots: ours win
          if (r.kind === 'setting' && !SYNCED_SETTINGS.includes(r.id as keyof Settings)) continue
          // One code path for every table; keys are strings in all of them.
          const table = tableFor(r.kind) as unknown as Table<Record<string, unknown>, string>
          const local = (await table.get(r.id)) as Record<string, unknown> | undefined
          if (r.data === null) {
            if (local) {
              await table.delete(r.id)
              written++
            }
            continue
          }
          if (local && stamp(r.kind, local) >= r.updated_at) continue
          const record =
            r.kind === 'study'
              ? { ...(r.data as StudyTime), id: r.id }
              : r.kind === 'savedDeck'
                ? keepFetched(r.data as SharedDeck, local as SharedDeck | undefined)
                : r.data
          await table.put(record as Record<string, unknown>)
          written++
        }
        return written
      },
    ),
  )
}

function tableFor(kind: SyncKind) {
  switch (kind) {
    case 'card':
      return db.cards
    case 'deck':
      return db.decks
    case 'deckCard':
      return db.deckCards
    case 'session':
      return db.sessions
    case 'result':
      return db.results
    case 'study':
      return db.study
    case 'setting':
      return db.settings
    case 'savedDeck':
      return db.sharedDecks
  }
}

/** A pulled "Shared with me" entry keeps the words this device fetched (if still listed). */
function keepFetched(d: SharedDeck, local?: SharedDeck): SharedDeck {
  if (d.removedAt || !local?.cards) return { ...d, cards: undefined, fetchedAt: undefined }
  return { ...d, cards: local.cards, fetchedAt: local.fetchedAt }
}

/** A local record's timestamp, compared with a pulled row's updated_at. */
function stamp(kind: SyncKind, r: Record<string, unknown>): number {
  if (kind === 'result') return (r as unknown as Result).at
  if (kind === 'study') {
    const s = r as unknown as StudyTime
    return s.updatedAt ?? s.start
  }
  if (kind === 'setting') return (r as unknown as SettingRow).updatedAt ?? 0
  return (r as unknown as Card | Deck | DeckCard | Session | SharedDeck).updatedAt
}

// ---- the engine ----

let running: Promise<void> | null = null
let again = false

/** Sync now (or right after the sync that's running). */
export function syncNow(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      do {
        again = false
        await syncOnce()
      } while (again)
    } finally {
      running = null
    }
  })()
  return running
}

async function syncOnce(): Promise<void> {
  const account = accountHint()
  if (!account) return setSyncStatus({ state: 'off' })
  if (!navigator.onLine) return setSyncStatus({ state: 'offline' })
  const marks = syncMarks(account.id)
  // Waiting for an answer to the first-sync question: don't ask the server again.
  if (!marks && syncStatus().state === 'ask') return
  setSyncStatus({ state: 'syncing' })
  try {
    if (!marks) {
      // First sync of this account on this device: ask if it has words the account doesn't.
      const ask = await firstSyncQuestion()
      if (ask) return setSyncStatus(ask)
      return await syncWith(account.id, { pushedAt: 0, pulledSeq: 0 })
    }
    await syncWith(account.id, marks)
  } catch (e) {
    if (e instanceof SignedOut) return setSyncStatus({ state: 'off' })
    if (!navigator.onLine || e instanceof TypeError) return setSyncStatus({ state: 'offline' })
    setSyncStatus({ state: 'error', message: (e as Error).message })
  }
}

async function syncWith(userId: string, marks: SyncMarks): Promise<void> {
  const startedAt = Date.now()
  const deletions = pendingDeletions()
  const rows = dedupe([
    ...(await localRows(marks.pushedAt)),
    ...deletions.map((d: Deletion) => ({ kind: d.kind, id: d.id, data: null, updated_at: d.at })),
  ])
  await push(rows)
  clearDeletions(deletions)
  const pulled = await pullSince(Math.max(0, marks.pulledSeq - OVERLAP))
  await applyRows(pulled)
  const pulledSeq = pulled.reduce((m, r) => Math.max(m, r.seq), marks.pulledSeq)
  setSyncMarks(userId, { pushedAt: startedAt, pulledSeq })
  setSyncStatus({ state: 'synced', at: Date.now() })
  void fetchSavedDecks().catch(() => {}) // best effort; never fails the sync
}

/** Fetch the words of decks saved on another device (and re-check old ones). */
async function fetchSavedDecks() {
  const { refreshSharedDecks } = await import('./share.ts')
  await refreshSharedDecks()
}

/** One row per record (the push function refuses repeats); the newest wins. */
function dedupe(rows: Row[]): Row[] {
  const byKey = new Map<string, Row>()
  for (const r of rows) {
    const k = `${r.kind}|${r.id}`
    const had = byKey.get(k)
    if (!had || r.updated_at >= had.updated_at) byKey.set(k, r)
  }
  return [...byKey.values()]
}

/** The question for a first sync, or null if there's nothing to ask (no words only here). */
async function firstSyncQuestion() {
  const res = await api('/sync_rows?select=id,deletedAt:data->>deletedAt&kind=eq.card')
  const account = (await res.json()) as { id: string; deletedAt: string | null }[]
  const inAccount = new Set(account.map((r) => r.id))
  const live = (await db.cards.toArray()).filter((c) => !c.deletedAt)
  const deviceOnly = live.filter((c) => !inAccount.has(c.id)).length
  if (deviceOnly === 0) return null
  return {
    state: 'ask' as const,
    deviceOnly,
    inAccount: account.filter((r) => r.deletedAt === null).length,
  }
}

/**
 * Answer the first-sync question. 'merge': add this device's records to the account (and the
 * account's here). 'replace': drop this device's words, decks, drills and study time, then
 * take the account's (settings here are kept, then the account's learning settings win).
 */
export async function answerFirstSync(choice: 'merge' | 'replace'): Promise<void> {
  const account = accountHint()
  if (!account) return
  if (choice === 'replace') {
    await whileApplyingRemote(() =>
      db.transaction(
        'rw',
        [db.cards, db.decks, db.deckCards, db.sessions, db.results, db.study],
        async () => {
          await Promise.all([db.cards.clear(), db.decks.clear(), db.deckCards.clear()])
          await Promise.all([db.sessions.clear(), db.results.clear(), db.study.clear()])
        },
      ),
    )
    clearDeletions(pendingDeletions())
    // Nothing old to push: only changes from now on (settings changed later still go up).
    setSyncMarks(account.id, { pushedAt: Date.now(), pulledSeq: 0 })
  } else setSyncMarks(account.id, { pushedAt: 0, pulledSeq: 0 })
  await syncNow()
}

/**
 * For signing out and clearing this device: sync first (so nothing is lost), then remove this
 * device's words, decks, drills, study time and Shared with me. Settings stay. Throws, and
 * clears nothing, if the sync doesn't finish.
 */
export async function clearDeviceAfterSync(): Promise<void> {
  const account = accountHint()
  if (!account) return
  await syncNow()
  const s = syncStatus()
  if (s.state !== 'synced')
    throw new Error(
      s.state === 'ask'
        ? 'This device has words that aren’t in your account yet: answer the question above first.'
        : s.state === 'offline'
          ? 'You’re offline, so this device couldn’t sync: nothing was cleared.'
          : `This device couldn’t sync, so nothing was cleared.${s.state === 'error' ? ` ${s.message}` : ''}`,
    )
  await whileApplyingRemote(() =>
    db.transaction(
      'rw',
      [db.cards, db.decks, db.deckCards, db.sessions, db.results, db.study, db.sharedDecks],
      async () => {
        await Promise.all([db.cards.clear(), db.decks.clear(), db.deckCards.clear()])
        await Promise.all([db.sessions.clear(), db.results.clear(), db.study.clear()])
        await db.sharedDecks.clear()
      },
    ),
  )
  clearDeletions(pendingDeletions())
  setSyncMarks(account.id, null) // signing in again here starts fresh
}

// ---- when to sync ----

let stopFns: (() => void)[] = []
const DEBOUNCE_MS = 3000
const EVERY_MS = 2 * 60_000

/** Start syncing for the signed-in account: now, after local changes, on focus, every 2 min. */
export function startSync() {
  stopSync()
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void syncNow(), DEBOUNCE_MS)
  }
  const onFocus = () => document.visibilityState === 'visible' && void syncNow()
  const onOnline = () => void syncNow()
  const onOffline = () => syncStatus().state !== 'ask' && setSyncStatus({ state: 'offline' })
  const unsubscribe = onLocalChange(soon)
  document.addEventListener('visibilitychange', onFocus)
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  const every = setInterval(
    () => document.visibilityState === 'visible' && void syncNow(),
    EVERY_MS,
  )
  stopFns = [
    unsubscribe,
    () => clearTimeout(timer),
    () => clearInterval(every),
    () => document.removeEventListener('visibilitychange', onFocus),
    () => window.removeEventListener('online', onOnline),
    () => window.removeEventListener('offline', onOffline),
  ]
  void syncNow()
}

export function stopSync() {
  for (const f of stopFns) f()
  stopFns = []
  setSyncStatus({ state: 'off' })
}
