import { useEffect, useState } from 'react'
import {
  type Account,
  currentAccount,
  sendCode,
  signInWithCode,
  signOut,
} from '../../cloud/auth.ts'

type State =
  | { status: 'checking' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; account: Account }
  /** The sign-in service couldn't be reached to check. */
  | { status: 'unknown'; error: string }

/**
 * Settings → Account: optional sign-in with an emailed code. Nothing syncs yet; this only
 * signs you in and out (sync and sharing decks come next).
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
      .then((account) =>
        setState(account ? { status: 'signed-in', account } : { status: 'signed-out' }),
      )
      .catch((e: Error) => setState({ status: 'unknown', error: e.message }))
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
                  setSentTo(null)
                  setState({ status: 'signed-out' })
                })
              }
            >
              Sign out
            </button>
          </div>
          {errorLine}
          <p className="hint">
            Nothing is synced yet: your words still live only in this browser. Syncing between
            devices and sharing decks come next.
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
          Optional: SinoFlash works fully without an account. Signing in will let you sync your
          words between devices and share decks (coming soon). There's no password: you get a code
          by email each time.
        </p>
      </div>
    </div>
  )
}
