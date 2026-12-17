import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import {
  type Backup,
  type RestoreSummary,
  backupFileName,
  createBackup,
  createLibraryExport,
  dataCounts,
  parseBackup,
  restoreBackup,
} from '../../db/backup.ts'
import { requestPersistentStorage } from '../../db/db.ts'
import { updateSettings } from '../../db/settings.ts'
import { useSettings } from '../../hooks/useSettings.ts'
import { loadDictionary } from '../../lib/dictionary.ts'

/** The last backup counts as old after this long (shown in amber). */
export const BACKUP_OLD_DAYS = 7
const DAY = 86_400_000

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const dateText = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** "today", "yesterday", "5 days ago". */
function ago(ms: number, now: number): string {
  const days = Math.floor(
    (new Date(now).setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / DAY,
  )
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

/** Download `data` as a JSON file. */
function download(data: unknown, fileName: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Settings → Data: backup to a file, the library alone, restore, and where data is kept. */
export default function DataSettings() {
  return (
    <div className="settings-group">
      <BackupSetting />
      <LibrarySetting />
      <RestoreSetting />
      <StorageSetting />
    </div>
  )
}

function BackupSetting() {
  const { lastBackupAt } = useSettings()
  const counts = useLiveQuery(dataCounts)
  const [now] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const old = !lastBackupAt || now - lastBackupAt > BACKUP_OLD_DAYS * DAY

  async function exportBackup() {
    setBusy(true)
    try {
      const backup = await createBackup()
      download(backup, backupFileName(backup.exportedAt))
      await updateSettings({ lastBackupAt: backup.exportedAt })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="setting">
      <span className="setting-name">Backup</span>
      <div className="row">
        <button onClick={() => void exportBackup()} disabled={busy}>
          ⬇ Export backup
        </button>
        <span className={`small ${old ? 'warn-text' : 'muted'}`} role="status">
          {lastBackupAt
            ? `Last backup ${dateText(lastBackupAt)} (${ago(lastBackupAt, now)})`
            : 'Never backed up'}
        </span>
      </div>
      <p className="hint">
        Saves a file with everything
        {counts
          ? `: ${plural(counts.cards, 'word')}, ${plural(counts.sessions, 'drill')} with ${plural(counts.results, 'result')}, study time and settings`
          : ''}
        . Keep it somewhere safe, like iCloud Drive. Your words live only in this browser, so this
        is the way to keep them, or to move them to another browser or computer.
      </p>
    </div>
  )
}

function LibrarySetting() {
  const counts = useLiveQuery(dataCounts)
  const [busy, setBusy] = useState(false)

  async function exportLibrary() {
    setBusy(true)
    try {
      const library = await createLibraryExport()
      download(library, backupFileName(library.exportedAt, 'library'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="setting">
      <span className="setting-name">Library</span>
      <div className="row">
        <button onClick={() => void exportLibrary()} disabled={busy || counts?.cards === 0}>
          ⬇ Export library
        </button>
      </div>
      <p className="hint">
        Saves just your words{counts ? ` (${plural(counts.cards, 'word')})` : ''}, with their
        pinyin, meanings, notes, tags and numbers: no drill history, study time or settings. To
        bring them in, choose the file under Restore; it's merged with the words already there.
      </p>
    </div>
  )
}

type RestoreState =
  | { step: 'idle' }
  | { step: 'chosen'; file: string; backup: Backup; confirmReplace: boolean }
  | { step: 'done'; mode: 'merge' | 'replace'; summary: RestoreSummary }
  | { step: 'error'; message: string }

function RestoreSetting() {
  const [state, setState] = useState<RestoreState>({ step: 'idle' })
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const counts = useLiveQuery(dataCounts)

  async function choose(file: File | undefined) {
    if (!file) return
    try {
      setState({
        step: 'chosen',
        file: file.name,
        backup: parseBackup(await file.text()),
        confirmReplace: false,
      })
    } catch (e) {
      setState({ step: 'error', message: e instanceof Error ? e.message : String(e) })
    }
    if (input.current) input.current.value = '' // choosing the same file again still works
  }

  async function restore(backup: Backup, mode: 'merge' | 'replace') {
    setBusy(true)
    try {
      setState({ step: 'done', mode, summary: await restoreBackup(backup, mode) })
    } catch (e) {
      setState({ step: 'error', message: `Restore failed, nothing was changed: ${String(e)}` })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="setting">
      <span className="setting-name">Restore</span>
      <div className="row">
        <button onClick={() => input.current?.click()} disabled={busy}>
          ⬆ Choose backup or library file…
        </button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Backup file"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
      </div>

      {state.step === 'chosen' && (
        <div className="restore-box setting-extra">
          <p>
            <strong>{state.file}</strong>
            <br />
            <span className="small muted">
              {state.backup.kind === 'library' ? (
                <>
                  Library only, exported {dateText(state.backup.exportedAt)} ·{' '}
                  {plural(state.backup.cards.filter((c) => !c.deletedAt).length, 'word')}
                </>
              ) : (
                <>
                  Backed up {dateText(state.backup.exportedAt)} ·{' '}
                  {plural(state.backup.cards.filter((c) => !c.deletedAt).length, 'word')} ·{' '}
                  {plural(state.backup.sessions.length, 'drill')} ·{' '}
                  {plural(state.backup.results.length, 'result')}
                </>
              )}
            </span>
          </p>
          {state.backup.kind === 'library' ? (
            <div className="row">
              <button
                className="primary"
                disabled={busy}
                onClick={() => void restore(state.backup, 'merge')}
              >
                Merge words into this app
              </button>
              <button disabled={busy} onClick={() => setState({ step: 'idle' })}>
                Cancel
              </button>
            </div>
          ) : !state.confirmReplace ? (
            <div className="row">
              <button
                className="primary"
                disabled={busy}
                onClick={() => void restore(state.backup, 'merge')}
              >
                Merge into this app
              </button>
              <button
                className="danger"
                disabled={busy}
                onClick={() => setState({ ...state, confirmReplace: true })}
              >
                Replace everything…
              </button>
              <button disabled={busy} onClick={() => setState({ step: 'idle' })}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              <p className="warn-text small">
                This deletes everything here
                {counts
                  ? ` (${plural(counts.cards, 'word')}, ${plural(counts.sessions, 'drill')})`
                  : ''}{' '}
                and restores the backup as it was, settings included. It can't be undone; export a
                backup first if you might want this data back.
              </p>
              <div className="row">
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => void restore(state.backup, 'replace')}
                >
                  Yes, replace everything
                </button>
                <button
                  disabled={busy}
                  onClick={() => setState({ ...state, confirmReplace: false })}
                >
                  Back
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {state.step === 'done' && (
        <p className="ok small setting-extra" role="status">
          {state.mode === 'replace'
            ? `Restored ${plural(state.summary.cardsAdded, 'word')} and ${plural(state.summary.sessionsAdded, 'drill')}.`
            : mergeMessage(state.summary)}
        </p>
      )}
      {state.step === 'error' && (
        <p className="err small setting-extra" role="alert">
          {state.message}
        </p>
      )}
      <p className="hint">
        <strong>Merge</strong> adds what's missing here and keeps the newer edit of each word;
        nothing is deleted and your settings stay. <strong>Replace</strong> makes this app an exact
        copy of the backup. Either way, this computer's microphone and voices stay. A library file
        can only be merged.
      </p>
    </div>
  )
}

function mergeMessage(s: RestoreSummary): string {
  const parts = [
    s.cardsAdded && `${plural(s.cardsAdded, 'word')} added`,
    s.cardsUpdated && `${plural(s.cardsUpdated, 'word')} updated`,
    s.sessionsAdded && `${plural(s.sessionsAdded, 'drill')} added`,
    s.resultsAdded && !s.sessionsAdded && `${plural(s.resultsAdded, 'result')} added`,
  ].filter(Boolean)
  return parts.length
    ? `Merged: ${parts.join(', ')}.`
    : 'Merged: nothing new; this app already had it all.'
}

/** Whether the dictionary is saved for offline use (cached by the service worker). */
async function dictionaryOffline(): Promise<boolean | null> {
  if (!('caches' in window) || !navigator.serviceWorker?.controller) return null
  const cache = await caches.open('dictionary')
  return (await cache.keys()).length > 0
}

function StorageSetting() {
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [usage, setUsage] = useState<number | null>(null)
  const [dict, setDict] = useState<boolean | null | 'saving'>(null)
  const [checked, setChecked] = useState(0)

  useEffect(() => {
    let live = true
    void (async () => {
      const p = navigator.storage?.persisted ? await navigator.storage.persisted() : false
      const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null
      const d = await dictionaryOffline()
      if (!live) return
      setPersisted(p)
      setUsage(est?.usage ?? null)
      setDict(d)
    })()
    return () => {
      live = false
    }
  }, [checked])

  async function saveDictionary() {
    setDict('saving')
    await loadDictionary().catch(() => undefined)
    setChecked((n) => n + 1)
  }

  return (
    <div className="setting">
      <span className="setting-name">Storage</span>
      <ul className="storage-status small">
        <li>
          {persisted === null ? (
            'Checking…'
          ) : persisted ? (
            <span className="ok">✓ Kept: the browser won't clear it to free up space.</span>
          ) : (
            <>
              <span className="warn-text">
                Not protected: the browser may clear it when space runs low.
              </span>{' '}
              <button
                className="link-button"
                onClick={() => void requestPersistentStorage().then(() => setChecked((n) => n + 1))}
              >
                Ask again
              </button>
            </>
          )}
        </li>
        {usage !== null && <li>Using {formatBytes(usage)} in this browser.</li>}
        <li>
          {dict === null ? (
            <span className="muted">
              Offline: off here. It's on in the installed app (<code>npm run app</code>).
            </span>
          ) : dict === 'saving' ? (
            'Saving the dictionary…'
          ) : dict ? (
            <span className="ok">✓ Works offline, dictionary included.</span>
          ) : (
            <>
              Works offline, but the dictionary (for adding words) isn't saved yet.{' '}
              <button className="link-button" onClick={() => void saveDictionary()}>
                Save it now
              </button>
            </>
          )}
        </li>
      </ul>
      <p className="hint">
        Words and history are kept in this browser only, at this address. Installing the app and
        keeping storage protected help keep them safe; a backup file is the sure way.
      </p>
    </div>
  )
}

function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(1)} GB`
}
