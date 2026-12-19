import { useEffect, useState } from 'react'
import { type DeckInfo, addToDeck, createDeck, removeFromDeck } from '../db/decks.ts'
import type { Deck } from '../db/types.ts'

interface Props {
  decks: DeckInfo[]
  cardIds: string[]
  onClose: () => void
  /** A message for the toast, and how to undo (absent when nothing changed). */
  onDone: (message: string, undo?: () => void) => void
}

const words = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`

/** Library → Select → Add to deck…: put the selected words into a deck (or a new one). */
export default function AddToDeckPanel({ decks, cardIds, onClose, onDone }: Props) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function add(getDeck: () => Promise<Deck>) {
    setBusy(true)
    setError(null)
    try {
      const deck = await getDeck()
      const added = await addToDeck(deck.id, cardIds)
      const already = cardIds.length - added.length
      onClose()
      if (added.length === 0)
        return onDone(
          cardIds.length === 1
            ? `It's already in ${deck.name}`
            : `All ${cardIds.length} are already in ${deck.name}`,
        )
      onDone(
        `Added ${words(added.length)} to ${deck.name}` +
          (already ? `; ${already} ${already === 1 ? 'was' : 'were'} already in it` : ''),
        () => void removeFromDeck(deck.id, added),
      )
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel" role="dialog" aria-modal="true" aria-label="Add to deck">
        <div className="panel-head">
          <h2>Add {words(cardIds.length)} to a deck</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {decks.length > 0 && (
          <ul className="tag-manager">
            {decks.map(({ deck, count }) => (
              <li key={deck.id}>
                <span>
                  <strong>{deck.name}</strong> <span className="muted small">{words(count)}</span>
                </span>
                <span className="spacer" />
                <button
                  disabled={busy}
                  aria-label={`Add to ${deck.name}`}
                  onClick={() => void add(async () => deck)}
                >
                  Add here
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="tag-rename add-to-new-deck"
          onSubmit={(e) => {
            e.preventDefault()
            void add(() => createDeck(name))
          }}
        >
          <input
            autoFocus={decks.length === 0}
            aria-label="New deck name"
            placeholder="New deck name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="primary" disabled={busy || !name.trim()}>
            Create and add
          </button>
        </form>
        {error && (
          <p className="warn-text small" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
