import { useEffect, useRef, useState } from 'react'
import { addCards, findDuplicate, normalizeTags, updateCard } from '../db/cards.ts'
import { addToDeck } from '../db/decks.ts'
import { useDictionary } from '../hooks/useDictionary.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { type Draft, draftToCard, lookupDraft, parseImport } from '../lib/cardDraft.ts'
import { alsoHeard } from '../lib/alsoHeard.ts'
import { hanOnly } from '../lib/chinese.ts'
import { firstScript, inFirstScript, pinyinFor, scriptForms } from '../lib/display.ts'
import type { Card, Script } from '../db/types.ts'
import MicMeter from '../speech/MicMeter.tsx'
import { useDictation } from '../speech/useDictation.ts'
import AlsoHeard from './AlsoHeard.tsx'
import TagInput from './TagInput.tsx'

interface Row {
  key: number
  line: number
  include: boolean
  readings: Draft[]
  draft: Draft
  tags: string[]
  inDictionary: boolean
  /** The card with the same word + reading already in the library: importing the row adds
   * its new tags to that card instead of adding a word. */
  existing: Card | null
  /** Same word + reading earlier in this import. */
  repeated: boolean
}

interface Props {
  tagSuggestions: string[]
  /** The words go into this deck too (the Library's picked deck), new and existing ones. */
  deckId?: string
  deckName?: string
  onClose: () => void
  /** Words added, and existing words updated (new tags or a new meaning). */
  onImported: (added: number, updated: number) => void
}

const EXAMPLE = `你好
謝謝, thank you, hsk1;polite
垃圾\tgarbage\thome`

export default function ImportPanel({
  tagSuggestions,
  deckId,
  deckName,
  onClose,
  onImported,
}: Props) {
  const { dict } = useDictionary()
  const settings = useSettings()
  const [text, setText] = useState('')
  const [allTags, setAllTags] = useState<string[]>([])
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)
  const textRef = useRef<HTMLTextAreaElement>(null)
  // 🎤 Dictate: each word said goes on a new line; chips offer alternatives for the newest.
  const [last, setLast] = useState<{ line: number; options: string[] } | null>(null)
  const dictation = useDictation({
    lang: settings.variant,
    onDevice: settings.onDevice,
    continuous: true,
    onPhrase: (heard) => {
      const word = inFirstScript(hanOnly(heard[0]), settings.script)
      if (!word) return
      const lines = text.trim() ? text.replace(/\s+$/, '').split('\n') : []
      lines.push(word)
      setText(lines.join('\n') + '\n')
      setLast({
        line: lines.length - 1,
        options: [word, ...alsoHeard(heard, dict, settings.variant, firstScript(settings.script))],
      })
    },
  })
  const lastWord = last ? (text.split('\n')[last.line] ?? '').split(/[,\t]/)[0].trim() : ''
  function pick(word: string) {
    if (!last) return
    const lines = text.split('\n')
    if (last.line >= lines.length) return
    lines[last.line] = lines[last.line].replace(/^[^,\t]*/, word)
    setText(lines.join('\n'))
  }

  // Keep the newest dictated line in view.
  useEffect(() => {
    const el = textRef.current
    if (el && dictation.active) el.scrollTop = el.scrollHeight
  }, [text, dictation.active])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function preview() {
    if (!dict) return
    dictation.stop()
    setBusy(true)
    const seen = new Set<string>()
    const out: Row[] = []
    for (const [i, l] of parseImport(text).entries()) {
      const found = lookupDraft(l.word, dict)
      const draft = { ...found.readings[0] }
      if (l.meaning) draft.meaning = l.meaning
      const key = `${draft.simplified}|${draft.pinyin}`
      const repeated = seen.has(key)
      seen.add(key)
      const existing = (await findDuplicate(draft)) ?? null
      // Already in the library: start from the card's own meaning, to edit if wanted.
      if (existing) draft.meaning = existing.meaning
      out.push({
        key: i,
        line: l.line,
        include: !repeated && (!existing || newTags(existing, l.tags).length > 0),
        readings: found.readings,
        draft,
        tags: l.tags,
        inDictionary: found.inDictionary,
        existing,
        repeated,
      })
    }
    setRows(out)
    setBusy(false)
  }

  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs!.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const setField = (r: Row, k: keyof Draft, v: string) =>
    update(r.key, { draft: { ...r.draft, [k]: v } })
  /** Editing an existing word's meaning ticks the row when it's a change. */
  function setMeaning(r: Row, meaning: string) {
    const next = { ...r, draft: { ...r.draft, meaning } }
    update(r.key, {
      draft: next.draft,
      ...(r.existing && !r.repeated ? { include: hasChanges(next) } : {}),
    })
  }

  /** The row's tags (its own plus the ones for every word). */
  const rowTags = (r: Pick<Row, 'tags'>) => normalizeTags([...r.tags, ...allTags])
  /** Tags the import would add to an existing card. */
  function newTags(card: Card, tags: string[]) {
    const have = new Set(normalizeTags(card.tags))
    return rowTags({ tags }).filter((t) => !have.has(t))
  }

  /** An existing word's meaning, if the row changes it (a blank one keeps the card's). */
  function newMeaning(r: Pick<Row, 'existing' | 'draft'>): string | null {
    const m = r.draft.meaning.trim()
    return r.existing && m && m !== r.existing.meaning.trim() ? m : null
  }
  const hasChanges = (r: Pick<Row, 'existing' | 'draft' | 'tags'>) =>
    !!r.existing && (newTags(r.existing, r.tags).length > 0 || newMeaning(r) !== null)

  const chosen = rows?.filter((r) => r.include) ?? []
  const toAdd = chosen.filter((r) => !r.existing)
  const toUpdate = chosen.filter(hasChanges)
  const missingMeaning = toAdd.filter((r) => !r.draft.meaning.trim()).length

  async function importRows() {
    setBusy(true)
    const added = await addCards(toAdd.map((r) => draftToCard(r.draft, rowTags(r))))
    if (deckId)
      await addToDeck(deckId, [
        ...added.map((c) => c.id),
        ...chosen.filter((r) => r.existing).map((r) => r.existing!.id),
      ])
    for (const r of toUpdate) {
      const meaning = newMeaning(r)
      await updateCard(r.existing!.id, {
        tags: [...r.existing!.tags, ...rowTags(r)],
        ...(meaning !== null ? { meaning } : {}),
      })
    }
    setBusy(false)
    onImported(toAdd.length, toUpdate.length)
    onClose()
  }

  /** Pick another reading; the row may now match a different card (or none). */
  async function pickReading(r: Row, pick: Draft) {
    const draft = { ...pick, meaning: (!r.existing && r.draft.meaning) || pick.meaning }
    const existing = (await findDuplicate(draft)) ?? null
    if (existing) draft.meaning = existing.meaning
    update(r.key, {
      draft,
      existing,
      include: !r.repeated && (!existing || newTags(existing, r.tags).length > 0),
    })
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel wide" role="dialog" aria-modal="true" aria-label="Add a list of words">
        <div className="panel-head">
          <h2>Add a list of words</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {!rows ? (
          <>
            <p className="muted small">
              One word or phrase per line, in either script. Optionally add a meaning and tags:{' '}
              <code>hanzi, meaning, tag1;tag2</code> (commas or tabs, so you can paste from a
              spreadsheet). Anything left out is filled in from the dictionary.
            </p>
            <textarea
              className="import-text hanzi"
              rows={10}
              autoFocus
              value={text}
              ref={textRef}
              onChange={(e) => setText(e.target.value)}
              placeholder={EXAMPLE}
            />
            {dictation.supported && (
              <div className="dictate">
                <div className="row dictate-row">
                  <button
                    type="button"
                    className={`mic say-it ${dictation.active ? 'on' : ''}`}
                    onClick={dictation.active ? dictation.stop : dictation.start}
                    aria-pressed={dictation.active}
                  >
                    {dictation.active ? (
                      <>
                        <span className="rec-dot live" aria-hidden="true" />
                        Listening… tap to stop
                      </>
                    ) : (
                      '🎤 Dictate'
                    )}
                  </button>
                  <span className="small muted" aria-live="polite">
                    {dictation.active ? (
                      dictation.interim ? (
                        <span className="interim hanzi">{dictation.interim}</span>
                      ) : (
                        'Say a word, pause, then the next.'
                      )
                    ) : (
                      !dictation.note && 'Say words instead of typing them, one per line.'
                    )}
                  </span>
                </div>
                {dictation.active && <MicMeter stream={dictation.mic.stream} />}
                {!dictation.active && dictation.note && (
                  <p className="small err">{dictation.note}</p>
                )}
                {last && <AlsoHeard options={last.options} current={lastWord} onPick={pick} />}
              </div>
            )}
            <label className="field">
              <span>Tags for every word</span>
              <TagInput tags={allTags} onChange={setAllTags} suggestions={tagSuggestions} />
            </label>
            <div className="row panel-actions">
              <span className="muted small">{parseImport(text).length} lines</span>
              <span className="spacer" />
              <button
                className="primary"
                onClick={preview}
                disabled={!dict || busy || !parseImport(text).length}
              >
                {dict ? 'Preview' : 'Loading dictionary…'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="muted small">
              Check the rows, fix anything that needs it, then add them. Tags for every word:{' '}
              {allTags.length ? allTags.join(', ') : 'none'}.
              {deckId && deckName && (
                <>
                  {' '}
                  They all go into the deck <strong>{deckName}</strong>.
                </>
              )}
            </p>
            <div className="table-scroll">
              <table className="import-table">
                <thead>
                  <tr>
                    <th>Add</th>
                    <th>Word</th>
                    <th>Pinyin</th>
                    <th>Meaning</th>
                    <th>Tags</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key} className={r.include ? '' : 'excluded'}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={
                            r.existing
                              ? `Update ${r.draft.simplified}`
                              : `Add ${r.draft.simplified}`
                          }
                          disabled={!!r.existing && !hasChanges(r)}
                          checked={r.include}
                          onChange={(e) => update(r.key, { include: e.target.checked })}
                        />
                      </td>
                      <td className="hanzi nowrap">
                        <BothForms draft={r.draft} script={settings.script} />
                      </td>
                      <td>
                        {r.readings.length > 1 ? (
                          <select
                            aria-label="Reading"
                            value={r.readings.findIndex(
                              (x) =>
                                x.pinyin === r.draft.pinyin &&
                                x.traditional === r.draft.traditional,
                            )}
                            onChange={(e) =>
                              void pickReading(r, r.readings[Number(e.target.value)])
                            }
                          >
                            {r.readings.map((x, i) => (
                              <option key={i} value={i}>
                                {pinyinFor(x, settings.variant)}{' '}
                                {x.traditional !== r.draft.simplified ? x.traditional : ''} —{' '}
                                {x.meaning.split('; ')[0]}
                              </option>
                            ))}
                          </select>
                        ) : r.existing ? (
                          <span className="old">{r.existing.pinyin}</span>
                        ) : (
                          <input
                            aria-label="Pinyin"
                            value={r.draft.pinyin}
                            onChange={(e) => setField(r, 'pinyin', e.target.value)}
                          />
                        )}
                      </td>
                      <td>
                        <input
                          aria-label="Meaning"
                          className={`meaning-input ${r.existing && newMeaning(r) === null ? 'old' : ''}`}
                          value={r.draft.meaning}
                          onChange={(e) => setMeaning(r, e.target.value)}
                        />
                      </td>
                      <td className="small tags-cell">
                        {r.existing ? (
                          <RowTags old={r.existing.tags} added={newTags(r.existing, r.tags)} />
                        ) : (
                          <RowTags old={[]} added={rowTags(r)} />
                        )}
                      </td>
                      <td className="small">
                        {r.existing && (
                          <span className="muted">
                            Already in library
                            {existingNote(
                              newTags(r.existing, r.tags).length > 0,
                              newMeaning(r) !== null,
                            )}
                          </span>
                        )}
                        {r.repeated && <span className="warn-text">Repeated above</span>}
                        {!r.inDictionary && (
                          <span className="warn-text">Not in dictionary: check pinyin</span>
                        )}
                        {r.readings.length > 1 && !r.existing && !r.repeated && (
                          <span className="muted">{r.readings.length} readings</span>
                        )}
                        {r.include && !r.existing && !r.draft.meaning.trim() && (
                          <span className="warn-text"> · no meaning</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row panel-actions">
              <button onClick={() => setRows(null)}>← Edit text</button>
              <span className="spacer" />
              {missingMeaning > 0 && (
                <span className="warn-text small">{missingMeaning} without a meaning</span>
              )}
              <button
                className="primary"
                onClick={importRows}
                disabled={busy || chosen.length === 0}
              >
                {importLabel(toAdd.length, toUpdate.length)}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** Both forms of a preview row, the first script first (the second muted). */
function BothForms({ draft, script }: { draft: Draft; script: Script }) {
  const order = firstScript(script) === 'traditional' ? 'both-traditional' : 'both'
  const [first, second] = scriptForms(draft, order)
  return (
    <>
      {first}
      {second && <span className="muted"> / {second}</span>}
    </>
  )
}

const words = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`

/** "Add 3 words", "Update 2 words", or "Add 3 words · update 2". */
function importLabel(added: number, updated: number): string {
  if (!updated) return `Add ${words(added)}`
  if (!added) return `Update ${words(updated)}`
  return `Add ${words(added)} · update ${updated}`
}

/** What importing does to a word already in the library. */
function existingNote(tags: boolean, meaning: boolean): string {
  if (tags && meaning) return ': adds the new tags and updates the meaning'
  if (tags) return ': adds the new tags'
  if (meaning) return ': updates the meaning'
  return ', nothing new'
}

/** A row's tags: the card's existing ones in gray, the ones being added dark. */
function RowTags({ old, added }: { old: string[]; added: string[] }) {
  return (
    <>
      {[...old.map((t) => ({ t, isNew: false })), ...added.map((t) => ({ t, isNew: true }))].map(
        ({ t, isNew }, i) => (
          <span key={t} className={isNew ? 'new-tag' : 'old'}>
            {i > 0 && ', '}
            {t}
          </span>
        ),
      )}
    </>
  )
}
