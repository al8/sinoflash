import { useEffect, useState } from 'react'
import { type TagUndo, editTags } from '../db/cards.ts'
import type { Card } from '../db/types.ts'
import TagInput from './TagInput.tsx'

interface Props {
  /** The selected words. */
  cards: Card[]
  tagSuggestions: string[]
  onClose: () => void
  onDone: (message: string, undo: TagUndo) => void
}

const words = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`

/** Library → Select → Tags…: add tags to, and remove tags from, the selected words. */
export default function BulkTagsPanel({ cards, tagSuggestions, onClose, onDone }: Props) {
  const [add, setAdd] = useState<string[]>([])
  const [remove, setRemove] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // The tags these words have, with how many of them have each (most common first).
  const have = new Map<string, number>()
  for (const c of cards) for (const t of c.tags) have.set(t, (have.get(t) ?? 0) + 1)
  const haveList = [...have].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const toggle = (t: string) =>
    setRemove(remove.includes(t) ? remove.filter((x) => x !== t) : [...remove, t])

  async function apply() {
    setBusy(true)
    try {
      const undo = await editTags(
        cards.map((c) => c.id),
        { add, remove },
      )
      const did = [
        add.length && `added ${add.join(', ')}`,
        remove.length && `removed ${remove.join(', ')}`,
      ].filter(Boolean)
      onDone(
        undo.words ? `Tags ${did.join('; ')} on ${words(undo.words)}` : 'No tags changed',
        undo,
      )
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel" role="dialog" aria-modal="true" aria-label="Edit tags">
        <div className="panel-head">
          <h2>Edit tags of {words(cards.length)}</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <label className="field">
          <span>Add tags</span>
          <TagInput tags={add} onChange={setAdd} suggestions={tagSuggestions} />
        </label>

        <div className="field">
          <span>Remove tags</span>
          {haveList.length ? (
            <div className="tag-filter" aria-label="Remove tags">
              {haveList.map(([t, n]) => (
                <button
                  key={t}
                  className={`chip toggle removing ${remove.includes(t) ? 'on' : ''}`}
                  aria-pressed={remove.includes(t)}
                  title={`On ${n} of the ${words(cards.length)}`}
                  onClick={() => toggle(t)}
                >
                  {t} <span className="count">{n}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="muted small">These words have no tags.</p>
          )}
          <p className="hint">
            Click a tag to remove it from these words; the number is how many of them have it.
          </p>
        </div>

        <div className="row panel-actions">
          <span className="spacer" />
          <button onClick={onClose}>Cancel</button>
          <button
            className="primary"
            disabled={busy || (!add.length && !remove.length)}
            onClick={() => void apply()}
          >
            Apply to {words(cards.length)}
          </button>
        </div>
      </div>
    </div>
  )
}
