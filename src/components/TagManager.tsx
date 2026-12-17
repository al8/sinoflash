import { useEffect, useState } from 'react'
import { type TagUndo, deleteTag, renameTag } from '../db/cards.ts'

interface Props {
  /** Tags in use, with how many words have each. */
  counts: Map<string, number>
  onClose: () => void
  onDone: (message: string, undo: TagUndo) => void
}

const words = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`
const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, '-')

type Editing = { tag: string; mode: 'rename'; to: string } | { tag: string; mode: 'delete' } | null

/** Library → Manage tags…: rename (or merge) and delete tags across the whole library. */
export default function TagManager({ counts, onClose, onDone }: Props) {
  const [editing, setEditing] = useState<Editing>(null)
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

  async function run(action: () => Promise<TagUndo>, message: (undo: TagUndo) => string) {
    setBusy(true)
    try {
      const undo = await action()
      setEditing(null)
      onDone(message(undo), undo)
    } finally {
      setBusy(false)
    }
  }

  const rename = (from: string, to: string) => {
    const t = norm(to)
    if (!t || t === from) return setEditing(null)
    const merge = counts.has(t)
    void run(
      () => renameTag(from, t),
      (u) => `${merge ? 'Merged' : 'Renamed'} ${from} into ${t} on ${words(u.words)}`,
    )
  }

  const tags = [...counts.keys()]

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel" role="dialog" aria-modal="true" aria-label="Manage tags">
        <div className="panel-head">
          <h2>Manage tags</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p className="hint">
          Changes apply to every word in the library. Renaming a tag to one that's already used
          merges the two.
        </p>
        {tags.length === 0 && <p className="muted">No tags yet.</p>}
        <ul className="tag-manager">
          {tags.map((t) => {
            const e = editing?.tag === t ? editing : null
            const target = e?.mode === 'rename' ? norm(e.to) : ''
            return (
              <li key={t}>
                {e?.mode === 'rename' ? (
                  <form
                    className="tag-rename"
                    onSubmit={(ev) => {
                      ev.preventDefault()
                      rename(t, e.to)
                    }}
                  >
                    <input
                      autoFocus
                      aria-label={`New name for ${t}`}
                      value={e.to}
                      onChange={(ev) => setEditing({ ...e, to: ev.target.value })}
                    />
                    <button type="submit" className="primary" disabled={busy || !target}>
                      {target && target !== t && counts.has(target) ? 'Merge' : 'Rename'}
                    </button>
                    <button type="button" onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                    {target && target !== t && counts.has(target) && (
                      <span className="small muted">
                        {target} is already on {words(counts.get(target)!)}: they'll be merged.
                      </span>
                    )}
                  </form>
                ) : e?.mode === 'delete' ? (
                  <div className="tag-rename">
                    <span className="warn-text small">
                      Remove <strong>{t}</strong> from {words(counts.get(t)!)}? The words stay.
                    </span>
                    <button
                      className="danger"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => deleteTag(t),
                          (u) => `Removed ${t} from ${words(u.words)}`,
                        )
                      }
                    >
                      Delete tag
                    </button>
                    <button onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                ) : (
                  <>
                    <span className="chip">
                      {t} <span className="count">{counts.get(t)}</span>
                    </span>
                    <span className="spacer" />
                    <button
                      className="link-button"
                      onClick={() => setEditing({ tag: t, mode: 'rename', to: t })}
                    >
                      Rename
                    </button>
                    <button
                      className="link-button"
                      onClick={() => setEditing({ tag: t, mode: 'delete' })}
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
