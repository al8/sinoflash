import { useEffect, useState } from 'react'
import {
  type Account,
  currentAccount,
  sendCode,
  signInWithCode,
  signOut,
} from '../../cloud/auth.ts'
import { answerFirstSync, startSync, stopSync, syncNow } from '../../cloud/sync.ts'
import { accountHint, setAccountHint, useSyncStatus } from '../../cloud/syncState.ts'

/** Remember who's signed in (so the app syncs on load) and start syncing. */
function begin(account: Account) {
  const hint = accountHint()
  if (hint?.id !== account.id) setAccountHint(account)
  startSync()
}
function end() {
  stopSync()
  setAccountHint(null)
}

type State =
  | { status: 'checking' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; account: Account }
  /** The sign-in service couldn't be reached to check. */
  | { status: 'unknown'; error: string }

/**
 * Settings → Account: optional sign-in with an emailed code. Signed in, your words, decks,
 * drills, study time and learning settings sync with your account.
 */
export default function AccountSettings() {
  const [state, setState] = useState<State>({ status: 'checking' })
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  // Ask the sign-in service who's signed in (the state starts as 'checking').
  const load = () =>
    currentAccount()
      .then((account) => {
        if (account) {
          begin(account)
          setState({ status: 'signed-in', account })
        } else {
          if (accountHint()) end() // the session ended (e.g. it expired)
          setState({ status: 'signed-out' })
        }
      })
      .catch((e: Error) => {
        // Offline: if this device was signed in, say so (sync waits until it's back online).
        const hint = accountHint()
        setState(
          hint ? { status: 'signed-in', account: hint } : { status: 'unknown', error: e.message },
        )
      })
  useEffect(() => void load(), [])
  const check = () => {
    setState({ status: 'checking' })
    void load()
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const send = (to: string) =>
    run(async () => {
      await sendCode(to)
      setSentTo(to.trim())
      setCode('')
      setNote(`Sent a code to ${to.trim()}.`)
    })

  const errorLine = error && (
    <p className="hint warn-text" role="alert">
      {error}
    </p>
  )

  if (state.status === 'checking')
    return (
      <div className="settings-group">
        <div className="setting">
          <span className="setting-name">Account</span>
          <span className="muted small">Checking…</span>
        </div>
      </div>
    )

  if (state.status === 'unknown')
    return (
      <div className="settings-group">
        <div className="setting">
          <span className="setting-name">Account</span>
          <div className="row">
            <span className="warn-text small">{state.error}</span>
            <button onClick={check}>Try again</button>
          </div>
        </div>
      </div>
    )

  if (state.status === 'signed-in')
    return (
      <div className="settings-group">
        <div className="setting">
          <span className="setting-name">Account</span>
          <div className="row">
            <span>
              Signed in as <strong>{state.account.email}</strong>
            </span>
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await signOut()
                  end()
                  setSentTo(null)
                  setState({ status: 'signed-out' })
                })
              }
            >
              Sign out
            </button>
          </div>
          {errorLine}
          <SyncStatusLine />
          <p className="hint">
            Your words, decks, drills, study time and learning settings sync with your account, so
            every device you sign in on has them. Microphone, voices and read-aloud speeds stay per
            device. Everything also stays on this device and works offline; signing out keeps it
            here.
          </p>
        </div>
      </div>
    )

  return (
    <div className="settings-group">
      <div className="setting">
        <span className="setting-name">Sign in</span>
        {sentTo === null ? (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              void send(email)
            }}
          >
            <input
              type="email"
              aria-label="Email"
              placeholder="you@example.com"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button type="submit" className="primary" disabled={busy || !email.trim()}>
              Send sign-in code
            </button>
          </form>
        ) : (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              void run(async () => {
                const account = await signInWithCode(sentTo, code)
                begin(account)
                setSentTo(null)
                setCode('')
                setState({ status: 'signed-in', account })
              })
            }}
          >
            <input
              aria-label="Code from the email"
              placeholder="Code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button type="submit" className="primary" disabled={busy || !code.trim()}>
              Sign in
            </button>
            <button
              type="button"
              className="link-button"
              disabled={busy}
              onClick={() => void send(sentTo)}
            >
              Send again
            </button>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setSentTo(null)
                setError(null)
                setNote(null)
              }}
            >
              Use a different email
            </button>
          </form>
        )}
        {note && !error && (
          <p className="hint" role="status">
            {note} It can take a minute; check your spam folder too. It comes from
            auth@mail.myneon.app.
          </p>
        )}
        {errorLine}
        <p className="hint">
          Optional: SinoFlash works fully without an account. Signing in syncs your words, decks,
          drills and study time between devices. There's no password: you get a code by email each
          time.
        </p>
      </div>
    </div>
  )
}

const words = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`
const time = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** The sync state, with Sync now / Try again, and the first-sync question when there is one. */
function SyncStatusLine() {
  const status = useSyncStatus()
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [busy, setBusy] = useState(false)
  const answer = async (choice: 'merge' | 'replace') => {
    setBusy(true)
    try {
      await answerFirstSync(choice)
    } finally {
      setBusy(false)
      setConfirmReplace(false)
    }
  }

  if (status.state === 'ask')
    return (
      <div className="sync-ask" role="group" aria-label="Set up sync">
        {status.inAccount === 0 ? (
          <p>
            Your account is empty. Upload this device's {words(status.deviceOnly)}, with their
            decks, drills and study time?
          </p>
        ) : (
          <p>
            This device has {words(status.deviceOnly)} that aren't in your account (it has{' '}
            {words(status.inAccount)}). Add them to your account?
          </p>
        )}
        {confirmReplace ? (
          <div className="row">
            <span className="warn-text small">
              This removes this device's words, decks, drills and study time, then loads your
              account's. Settings stay.
            </span>
            <button className="danger" disabled={busy} onClick={() => void answer('replace')}>
              Yes, use my account's
            </button>
            <button onClick={() => setConfirmReplace(false)}>Cancel</button>
          </div>
        ) : (
          <div className="row">
            <button className="primary" disabled={busy} onClick={() => void answer('merge')}>
              {status.inAccount === 0 ? 'Upload them' : 'Add them to my account'}
            </button>
            {status.inAccount > 0 && (
              <button disabled={busy} onClick={() => setConfirmReplace(true)}>
                No, use my account's words here
              </button>
            )}
          </div>
        )}
      </div>
    )

  return (
    <div className="row small" role="status" aria-label="Sync">
      {status.state === 'syncing' ? (
        <span className="muted">Syncing…</span>
      ) : status.state === 'synced' ? (
        <span className="muted">Synced at {time(status.at)}</span>
      ) : status.state === 'offline' ? (
        <span className="muted">Offline: changes will sync when you're back online.</span>
      ) : status.state === 'error' ? (
        <span className="warn-text">Sync failed. {status.message}</span>
      ) : (
        <span className="muted">Not syncing.</span>
      )}
      {status.state !== 'syncing' && (
        <button className="link-button" onClick={() => void syncNow()}>
          {status.state === 'error' ? 'Try again' : 'Sync now'}
        </button>
      )}
    </div>
  )
}
