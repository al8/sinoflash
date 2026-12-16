import { useEffect, useState } from 'react'
import { addCards, findDuplicate, normalizeTags } from '../db/cards.ts'
import { useDictionary } from '../hooks/useDictionary.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { type Draft, draftToCard, lookupDraft, parseImport } from '../lib/cardDraft.ts'
import { pinyinFor } from '../lib/display.ts'
import TagInput from './TagInput.tsx'

interface Row {
  key: number
  line: number
  include: boolean
  readings: Draft[]
  draft: Draft
  tags: string[]
  inDictionary: boolean
  /** Same word + reading already in the library. */
  existing: boolean
  /** Same word + reading earlier in this import. */
  repeated: boolean
}

interface Props {
  tagSuggestions: string[]
  onClose: () => void
  onImported: (count: number) => void
}

const EXAMPLE = `你好
謝謝, thank you, hsk1;polite
垃圾\tgarbage\thome`

export default function ImportPanel({ tagSuggestions, onClose, onImported }: Props) {
  const { dict } = useDictionary()
  const settings = useSettings()
  const [text, setText] = useState('')
  const [allTags, setAllTags] = useState<string[]>([])
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  async function preview() {
    if (!dict) return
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
      const existing = !!(await findDuplicate(draft))
      out.push({
        key: i,
        line: l.line,
        include: !existing && !repeated,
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

  const chosen = rows?.filter((r) => r.include) ?? []
  const missingMeaning = chosen.filter((r) => !r.draft.meaning.trim()).length

  async function importRows() {
    setBusy(true)
    await addCards(chosen.map((r) => draftToCard(r.draft, normalizeTags([...r.tags, ...allTags]))))
    setBusy(false)
    onImported(chosen.length)
    onClose()
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel wide" role="dialog" aria-modal="true" aria-label="Import words">
        <div className="panel-head">
          <h2>Import words</h2>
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
              onChange={(e) => setText(e.target.value)}
              placeholder={EXAMPLE}
            />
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
              Check the rows, fix anything that needs it, then import. Tags for every word:{' '}
              {allTags.length ? allTags.join(', ') : 'none'}.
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
                          aria-label={`Add ${r.draft.simplified}`}
                          checked={r.include}
                          onChange={(e) => update(r.key, { include: e.target.checked })}
                        />
                      </td>
                      <td className="hanzi nowrap">
                        {r.draft.simplified}
                        {r.draft.traditional !== r.draft.simplified && (
                          <span className="muted"> / {r.draft.traditional}</span>
                        )}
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
                            onChange={(e) => {
                              const pick = r.readings[Number(e.target.value)]
                              update(r.key, {
                                draft: { ...pick, meaning: r.draft.meaning || pick.meaning },
                              })
                            }}
                          >
                            {r.readings.map((x, i) => (
                              <option key={i} value={i}>
                                {pinyinFor(x, settings.variant)}{' '}
                                {x.traditional !== r.draft.simplified ? x.traditional : ''} —{' '}
                                {x.meaning.split('; ')[0]}
                              </option>
                            ))}
                          </select>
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
                          className="meaning-input"
                          value={r.draft.meaning}
                          onChange={(e) => setField(r, 'meaning', e.target.value)}
                        />
                      </td>
                      <td className="small">{normalizeTags([...r.tags, ...allTags]).join(', ')}</td>
                      <td className="small">
                        {r.existing && <span className="warn-text">Already in library</span>}
                        {r.repeated && <span className="warn-text">Repeated above</span>}
                        {!r.inDictionary && (
                          <span className="warn-text">Not in dictionary: check pinyin</span>
                        )}
                        {r.readings.length > 1 && !r.existing && !r.repeated && (
                          <span className="muted">{r.readings.length} readings</span>
                        )}
                        {r.include && !r.draft.meaning.trim() && (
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
                Add {chosen.length} {chosen.length === 1 ? 'word' : 'words'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
