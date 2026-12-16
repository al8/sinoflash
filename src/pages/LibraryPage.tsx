import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import CardEditor from '../components/CardEditor.tsx'
import ImportPanel from '../components/ImportPanel.tsx'
import { listCards, restoreCard, tagCounts } from '../db/cards.ts'
import type { Card } from '../db/types.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { hanziText, pinyinFor } from '../lib/display.ts'
import { useSpeakCard } from '../speech/useSpeakCard.ts'

type Panel = { kind: 'add' } | { kind: 'edit'; card: Card } | { kind: 'import' } | null

export default function LibraryPage() {
  const settings = useSettings()
  const speakCard = useSpeakCard()
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [panel, setPanel] = useState<Panel>(null)
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null)

  const cards = useLiveQuery(() => listCards({ text, tags }), [text, tags.join('|')])
  const counts = useLiveQuery(tagCounts, [])
  const total = useLiveQuery(async () => (await listCards()).length, [])
  const tagNames = [...(counts?.keys() ?? [])]

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(t)
  }, [toast])

  const toggleTag = (t: string) =>
    setTags((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t]))
  const filtered = text.trim() !== '' || tags.length > 0

  return (
    <section>
      <div className="row page-head">
        <h1>Library</h1>
        <span className="muted">
          {total === undefined
            ? ''
            : filtered
              ? `${cards?.length ?? 0} of ${total}`
              : `${total} ${total === 1 ? 'word' : 'words'}`}
        </span>
        <span className="spacer" />
        <button onClick={() => setPanel({ kind: 'import' })}>Import…</button>
        <button className="primary" onClick={() => setPanel({ kind: 'add' })}>
          + Add word
        </button>
      </div>

      {total !== 0 && (
        <>
          <input
            type="search"
            className="search"
            placeholder="Search hanzi, pinyin (tones optional) or meaning"
            aria-label="Search"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {tagNames.length > 0 && (
            <div className="tag-filter" aria-label="Filter by tag">
              {tagNames.map((t) => (
                <button
                  key={t}
                  className={`chip toggle ${tags.includes(t) ? 'on' : ''}`}
                  aria-pressed={tags.includes(t)}
                  onClick={() => toggleTag(t)}
                >
                  {t} <span className="count">{counts?.get(t)}</span>
                </button>
              ))}
              {tags.length > 0 && (
                <button className="link-button small" onClick={() => setTags([])}>
                  Clear
                </button>
              )}
            </div>
          )}
        </>
      )}

      {total === 0 ? (
        <div className="empty">
          <p className="hanzi big">字</p>
          <p>Your library is empty.</p>
          <p className="muted">
            Add words one at a time, or paste a list with <strong>Import</strong>. Pinyin and
            meanings are filled in from the dictionary.
          </p>
        </div>
      ) : cards && cards.length === 0 ? (
        <p className="muted">No words match.</p>
      ) : (
        <ul className="card-list">
          {cards?.map((c) => (
            <li key={c.id}>
              {/* A clickable row (not a <button>) so it can contain the 🔊 button. */}
              <div
                className="card-row"
                role="button"
                tabIndex={0}
                aria-label={`Edit ${c.simplified}`}
                onClick={() => setPanel({ kind: 'edit', card: c })}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setPanel({ kind: 'edit', card: c })
                  }
                }}
              >
                <span className="hanzi-cell">
                  <span className="hanzi">{hanziText(c, settings.script)}</span>
                  <button
                    className="speak"
                    aria-label={`Hear ${c.simplified}`}
                    title="Hear it"
                    onClick={(e) => {
                      e.stopPropagation()
                      speakCard(c)
                    }}
                  >
                    🔊
                  </button>
                </span>
                <span className="pinyin">{pinyinFor(c, settings.variant)}</span>
                <span className="meaning" title={c.meaning || undefined}>
                  {c.meaning || <em className="muted">no meaning</em>}
                </span>
                <span className="tags">
                  {c.tags.map((t) => (
                    <span key={t} className="chip small">
                      {t}
                    </span>
                  ))}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      {panel?.kind === 'add' && (
        <CardEditor tagSuggestions={tagNames} defaultTags={tags} onClose={() => setPanel(null)} />
      )}
      {panel?.kind === 'edit' && (
        <CardEditor
          card={panel.card}
          tagSuggestions={tagNames}
          onClose={() => setPanel(null)}
          onDeleted={(c) =>
            setToast({ msg: `Deleted ${c.simplified}`, undo: () => restoreCard(c.id) })
          }
        />
      )}
      {panel?.kind === 'import' && (
        <ImportPanel
          tagSuggestions={tagNames}
          onClose={() => setPanel(null)}
          onImported={(n) => setToast({ msg: `Added ${n} ${n === 1 ? 'word' : 'words'}` })}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast.msg}
          {toast.undo && (
            <button
              className="link-button"
              onClick={() => {
                toast.undo!()
                setToast(null)
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </section>
  )
}
