import { useEffect, useState } from 'react'
import { type DeckInfo, createDeck, deleteDeck, renameDeck } from '../db/decks.ts'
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

type Editing = { id: string; mode: 'rename'; to: string } | { id: string; mode: 'delete' } | null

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
                      <span className="muted small">{words(count)}</span>
                    </span>
                    <span className="spacer" />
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
