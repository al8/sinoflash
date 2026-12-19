import { useEffect, useState } from 'react'
import { shareUrl } from '../cloud/shareUrl.ts'
import { useAccountHint, useSyncStatus } from '../cloud/syncState.ts'
import {
  type DeckInfo,
  createDeck,
  deleteDeck,
  renameDeck,
  shareDeck,
  stopSharingDeck,
} from '../db/decks.ts'
import type { Deck } from '../db/types.ts'

interface Props {
  decks: DeckInfo[]
  /** Opened from New deck…: the name box is focused. */
  startNew?: boolean
  onClose: () => void
  onCreated: (deck: Deck) => void
  onDeleted: (deck: Deck, words: number) => void
}

const words = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`

type Editing =
  | { id: string; mode: 'rename'; to: string }
  | { id: string; mode: 'delete' }
  | { id: string; mode: 'share' }
  | null

/** Library → Manage decks…: create, rename and delete decks. Words always stay. */
export default function DeckManager({ decks, startNew, onClose, onCreated, onDeleted }: Props) {
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<Editing>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (editing) setEditing(null)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, editing])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel" role="dialog" aria-modal="true" aria-label="Decks">
        <div className="panel-head">
          <h2>Decks</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p className="hint">
          A deck is a list of your words; a word can be in several decks and keeps one score.
          Deleting a deck never deletes its words.
        </p>
        <form
          className="tag-rename"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              const deck = await createDeck(name)
              setName('')
              onCreated(deck)
            })
          }}
        >
          <input
            autoFocus={startNew}
            aria-label="New deck name"
            placeholder="New deck name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="primary" disabled={busy || !name.trim()}>
            Create deck
          </button>
        </form>
        {error && (
          <p className="warn-text small" role="alert">
            {error}
          </p>
        )}
        <ul className="tag-manager">
          {decks.map(({ deck, count }) => {
            const e = editing?.id === deck.id ? editing : null
            return (
              <li key={deck.id}>
                {e?.mode === 'rename' ? (
                  <form
                    className="tag-rename"
                    onSubmit={(ev) => {
                      ev.preventDefault()
                      void run(async () => {
                        if (e.to.trim() !== deck.name) await renameDeck(deck.id, e.to)
                        setEditing(null)
                      })
                    }}
                  >
                    <input
                      autoFocus
                      aria-label={`New name for ${deck.name}`}
                      value={e.to}
                      onChange={(ev) => setEditing({ ...e, to: ev.target.value })}
                    />
                    <button type="submit" className="primary" disabled={busy || !e.to.trim()}>
                      Rename
                    </button>
                    <button type="button" onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                  </form>
                ) : e?.mode === 'share' ? (
                  <SharePanel deck={deck} onDone={() => setEditing(null)} />
                ) : e?.mode === 'delete' ? (
                  <div className="tag-rename">
                    <span className="warn-text small">
                      Delete <strong>{deck.name}</strong>? Its {words(count)} stay in your library.
                    </span>
                    <button
                      className="danger"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await deleteDeck(deck.id)
                          setEditing(null)
                          onDeleted(deck, count)
                        })
                      }
                    >
                      Delete deck
                    </button>
                    <button onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                ) : (
                  <>
                    <span>
                      <strong>{deck.name}</strong>{' '}
                      <span className="muted small">
                        {words(count)}
                        {deck.shareToken ? ' · shared by link' : ''}
                      </span>
                    </span>
                    <span className="spacer" />
                    <button
                      className="link-button"
                      onClick={() => {
                        setError(null)
                        setEditing({ id: deck.id, mode: 'share' })
                      }}
                    >
                      Share…
                    </button>
                    <button
                      className="link-button"
                      onClick={() => {
                        setError(null)
                        setEditing({ id: deck.id, mode: 'rename', to: deck.name })
                      }}
                    >
                      Rename
                    </button>
                    <button
                      className="link-button"
                      onClick={() => setEditing({ id: deck.id, mode: 'delete' })}
                    >
                      Delete
                    </button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/** Share… on a deck: its link (made on first open), Copy, and Stop sharing. */
function SharePanel({ deck, onDone }: { deck: Deck; onDone: () => void }) {
  const account = useAccountHint()
  const status = useSyncStatus()
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const token = deck.shareToken

  useEffect(() => {
    if (!account || token) return
    // Make the link and send it to the account straight away, so it works at once.
    void shareDeck(deck.id).then(() => import('../cloud/sync.ts').then((m) => m.syncNow()))
  }, [account, token, deck.id])

  if (!account)
    return (
      <div className="tag-rename share-panel">
        <span className="small">
          Sign in under <strong>Settings → Account</strong> to share decks by link.
        </span>
        <button onClick={onDone}>OK</button>
      </div>
    )
  const url = token ? shareUrl(token) : ''
  const notLive =
    status.state === 'ask'
      ? 'The link works once this device has synced: answer the question under Settings → Account.'
      : status.state === 'offline'
        ? "You're offline: the link works once this device syncs."
        : status.state === 'error'
          ? `The link works once this device syncs. ${status.message}`
          : null
  return (
    <div className="share-panel">
      <p className="small">
        Anyone with this link can study <strong>{deck.name}</strong>, no account needed. They see
        your changes; they can't edit it.
      </p>
      <div className="tag-rename">
        <input
          readOnly
          aria-label={`Link to ${deck.name}`}
          value={url || 'Making a link…'}
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          className="primary"
          disabled={!url}
          onClick={() =>
            void navigator.clipboard.writeText(url).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            })
          }
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      {notLive && <p className="warn-text small">{notLive}</p>}
      <div className="tag-rename">
        <button
          className="danger"
          disabled={!token || busy}
          onClick={() => {
            setBusy(true)
            void stopSharingDeck(deck.id)
              .then(() => import('../cloud/sync.ts').then((m) => m.syncNow()))
              .finally(onDone)
          }}
        >
          Stop sharing
        </button>
        <span className="muted small">The link stops working; you can share again later.</span>
        <span className="spacer" />
        <button onClick={onDone}>Done</button>
      </div>
    </div>
  )
}
