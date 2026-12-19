import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import AddToDeckPanel from '../components/AddToDeckPanel.tsx'
import BulkTagsPanel from '../components/BulkTagsPanel.tsx'
import CardEditor from '../components/CardEditor.tsx'
import DeckManager from '../components/DeckManager.tsx'
import DeckPicker from '../components/DeckPicker.tsx'
import ImportPanel from '../components/ImportPanel.tsx'
import TagFilter from '../components/TagFilter.tsx'
import TagManager from '../components/TagManager.tsx'
import CardNumber from '../components/CardNumber.tsx'
import {
  cardNumbers,
  deleteCards,
  listCards,
  restoreCard,
  restoreCards,
  tagCounts,
  undoTags,
} from '../db/cards.ts'
import { addToDeck, listDecks, liveDeckId, removeFromDeck, restoreDeck } from '../db/decks.ts'
import type { Card } from '../db/types.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { hanziText, pinyinFor } from '../lib/display.ts'
import { useSpeakCard } from '../speech/useSpeakCard.ts'

type Panel =
  | { kind: 'add' }
  | { kind: 'edit'; card: Card }
  | { kind: 'import' }
  | { kind: 'bulk-tags' }
  | { kind: 'manage-tags' }
  | { kind: 'decks'; startNew?: boolean }
  | { kind: 'add-to-deck' }
  | null

export default function LibraryPage() {
  const settings = useSettings()
  const speakCard = useSpeakCard()
  const [chosenDeck, setDeck] = useState<string | undefined>()
  const [text, setText] = useState('')
  const [chosenTags, setTags] = useState<string[]>([])
  // With 2+ tags picked: words with any of them (default) or all of them.
  const [tagMatch, setTagMatch] = useState<'any' | 'all'>('any')
  const [panel, setPanel] = useState<Panel>(null)
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null)
  // Select mode: checkboxes on the rows, for editing the tags of many words at once.
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [confirmDelete, setConfirmDelete] = useState(false)

  const decks = useLiveQuery(listDecks, [])
  // A deck that's been deleted drops back to all words.
  const deckId = liveDeckId(decks, chosenDeck)
  const deck = decks?.find((d) => d.deck.id === deckId)
  const counts = useLiveQuery(() => tagCounts(deckId), [deckId])
  // A tag that's no longer used (renamed, deleted, not in the deck) drops out of the filter.
  const tags = chosenTags.filter((t) => !counts || counts.has(t))
  const cards = useLiveQuery(
    () => listCards({ text, tags, tagMatch, deckId }),
    [text, tags.join('|'), tagMatch, deckId],
  )
  const numbers = useLiveQuery(cardNumbers, [])
  const allCards = useLiveQuery(() => listCards(), [])
  const libraryTotal = allCards?.length
  // The words this page is on: the picked deck's, or the whole library's.
  const total = deckId ? deck?.count : libraryTotal
  const allTags = useLiveQuery(() => tagCounts(), [])
  const tagNames = [...(allTags?.keys() ?? [])]

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(t)
  }, [toast])

  const filtered = text.trim() !== '' || tags.length > 0
  const shown = cards ?? []
  const allShown = shown.length > 0 && shown.every((c) => selected.has(c.id))
  const toggleSelected = (id: string) => {
    const next = new Set(selected)
    if (!next.delete(id)) next.add(id)
    setSelected(next)
  }
  const stopSelecting = () => {
    setSelecting(false)
    setSelected(new Set())
    setConfirmDelete(false)
  }
  async function deleteSelected() {
    const ids = await deleteCards([...selected])
    setSelected(new Set())
    setConfirmDelete(false)
    const n = ids.length
    setToast({ msg: `Deleted ${n} ${n === 1 ? 'word' : 'words'}`, undo: () => restoreCards(ids) })
  }
  async function removeSelected() {
    if (!deck) return
    const ids = await removeFromDeck(deck.deck.id, [...selected])
    setSelected(new Set())
    const n = ids.length
    setToast({
      msg: `Took ${n} ${n === 1 ? 'word' : 'words'} out of ${deck.deck.name}`,
      undo: () => void addToDeck(deck.deck.id, ids),
    })
  }
  const openRow = (c: Card) =>
    selecting ? toggleSelected(c.id) : setPanel({ kind: 'edit', card: c })

  return (
    <section>
      <div className="row page-head">
        <h1>Library</h1>
        {libraryTotal !== 0 && (
          <DeckPicker
            decks={decks}
            value={deckId}
            onChange={setDeck}
            total={libraryTotal}
            onNew={() => setPanel({ kind: 'decks', startNew: true })}
            onManage={() => setPanel({ kind: 'decks' })}
          />
        )}
        <span className="muted">
          {total === undefined
            ? ''
            : filtered
              ? `${cards?.length ?? 0} of ${total}`
              : `${total} ${total === 1 ? 'word' : 'words'}`}
        </span>
        <span className="spacer" />
        {!selecting && (
          <>
            {libraryTotal !== 0 && <button onClick={() => setSelecting(true)}>Select</button>}
            <button onClick={() => setPanel({ kind: 'import' })}>Add a list…</button>
            <button className="primary" onClick={() => setPanel({ kind: 'add' })}>
              + Add word
            </button>
          </>
        )}
      </div>

      {selecting && (
        <div className="row select-bar" role="toolbar" aria-label="Selected words">
          <strong role="status">{selected.size} selected</strong>
          <button
            onClick={() =>
              setSelected(
                allShown
                  ? new Set([...selected].filter((id) => !shown.some((c) => c.id === id)))
                  : new Set([...selected, ...shown.map((c) => c.id)]),
              )
            }
            disabled={shown.length === 0}
          >
            {allShown
              ? filtered
                ? 'Unselect shown'
                : 'Unselect all'
              : filtered
                ? `Select all shown (${shown.length})`
                : `Select all (${shown.length})`}
          </button>
          <span className="spacer" />
          {confirmDelete ? (
            <>
              <span className="warn-text small">
                Delete {selected.size} {selected.size === 1 ? 'word' : 'words'}?
              </span>
              <button className="danger" onClick={() => void deleteSelected()}>
                Yes, delete
              </button>
              <button onClick={() => setConfirmDelete(false)}>Cancel</button>
            </>
          ) : (
            <>
              <button
                className="danger"
                disabled={selected.size === 0}
                onClick={() => setConfirmDelete(true)}
              >
                Delete…
              </button>
              {deck && (
                <button disabled={selected.size === 0} onClick={() => void removeSelected()}>
                  Remove from deck
                </button>
              )}
              <button
                disabled={selected.size === 0}
                onClick={() => setPanel({ kind: 'add-to-deck' })}
              >
                Add to deck…
              </button>
              <button
                className="primary"
                disabled={selected.size === 0}
                onClick={() => setPanel({ kind: 'bulk-tags' })}
              >
                Edit tags…
              </button>
              <button onClick={stopSelecting}>Done</button>
            </>
          )}
        </div>
      )}

      {libraryTotal !== 0 && (
        <>
          <input
            type="search"
            className="search"
            placeholder="Search hanzi, pinyin (tones optional) or meaning"
            aria-label="Search"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <TagFilter counts={counts} selected={tags} onChange={setTags}>
            {tags.length >= 2 && (
              <div
                role="radiogroup"
                aria-label="Match tags"
                className="tag-match small"
                title="Any: words with any of these tags. All: words with every one of them."
              >
                <span className="muted" aria-hidden="true">
                  Match
                </span>
                {(['any', 'all'] as const).map((m) => (
                  <label key={m}>
                    <input
                      type="radio"
                      name="tag-match"
                      checked={tagMatch === m}
                      onChange={() => setTagMatch(m)}
                    />
                    {m === 'any' ? 'Any' : 'All'}
                  </label>
                ))}
              </div>
            )}
            <button
              className="link-button small manage-tags"
              onClick={() => setPanel({ kind: 'manage-tags' })}
            >
              Manage tags…
            </button>
          </TagFilter>
        </>
      )}

      {libraryTotal === 0 ? (
        <div className="empty">
          <p className="hanzi big">字</p>
          <p>Your library is empty.</p>
          <p className="muted">
            Add words one at a time, or paste or say a list with <strong>Add a list</strong>. Pinyin
            and meanings are filled in from the dictionary.
          </p>
        </div>
      ) : deck && total === 0 ? (
        <div className="empty">
          <p>
            <strong>{deck.deck.name}</strong> has no words yet.
          </p>
          <p className="muted">
            Pick <strong>All words</strong>, choose <strong>Select</strong>, tick some words, then{' '}
            <strong>Add to deck…</strong>. Words you add while this deck is picked go into it too.
          </p>
        </div>
      ) : cards && cards.length === 0 ? (
        <p className="muted">No words match.</p>
      ) : (
        <ul className={`card-list ${selecting ? 'selecting' : ''}`}>
          {cards?.map((c) => (
            <li key={c.id}>
              {/* A clickable row (not a <button>) so it can contain the 🔊 button. */}
              <div
                className={`card-row ${selecting && selected.has(c.id) ? 'selected' : ''}`}
                role={selecting ? 'checkbox' : 'button'}
                aria-checked={selecting ? selected.has(c.id) : undefined}
                tabIndex={0}
                aria-label={selecting ? `Select ${c.simplified}` : `Edit ${c.simplified}`}
                onClick={() => openRow(c)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    openRow(c)
                  }
                }}
              >
                {selecting ? (
                  <span className="card-number select-cell" aria-hidden="true">
                    <input type="checkbox" checked={selected.has(c.id)} readOnly tabIndex={-1} />
                    {numbers?.get(c.id)}
                  </span>
                ) : (
                  <CardNumber card={c} number={numbers?.get(c.id)} total={total ?? 0} />
                )}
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
        <CardEditor
          tagSuggestions={tagNames}
          defaultTags={tags}
          deckId={deckId}
          deckName={deck?.deck.name}
          onClose={() => setPanel(null)}
        />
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
          deckId={deckId}
          deckName={deck?.deck.name}
          onClose={() => setPanel(null)}
          onImported={(added, tagged) => setToast({ msg: importedMessage(added, tagged) })}
        />
      )}

      {panel?.kind === 'bulk-tags' && (
        <BulkTagsPanel
          cards={(allCards ?? []).filter((c) => selected.has(c.id))}
          tagSuggestions={tagNames}
          onClose={() => setPanel(null)}
          onDone={(msg, undo) =>
            setToast({ msg, undo: undo.before.length ? () => void undoTags(undo) : undefined })
          }
        />
      )}
      {panel?.kind === 'manage-tags' && allTags && (
        <TagManager
          counts={allTags}
          onClose={() => setPanel(null)}
          onDone={(msg, undo) =>
            setToast({ msg, undo: undo.before.length ? () => void undoTags(undo) : undefined })
          }
        />
      )}

      {panel?.kind === 'decks' && decks && (
        <DeckManager
          decks={decks}
          startNew={panel.startNew}
          onClose={() => setPanel(null)}
          onCreated={(d) => {
            setDeck(d.id)
            setPanel(null)
            setToast({ msg: `Created ${d.name}` })
          }}
          onDeleted={(d) => setToast({ msg: `Deleted ${d.name}`, undo: () => restoreDeck(d.id) })}
        />
      )}
      {panel?.kind === 'add-to-deck' && decks && (
        <AddToDeckPanel
          decks={decks}
          cardIds={[...selected]}
          onClose={() => setPanel(null)}
          onDone={(msg, undo) => setToast({ msg, undo })}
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

/** "Added 3 words", "Updated 2 words", or "Added 3 words; updated 2". */
function importedMessage(added: number, updated: number): string {
  const words = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`
  if (!updated) return `Added ${words(added)}`
  if (!added) return `Updated ${words(updated)}`
  return `Added ${words(added)}; updated ${updated}`
}
