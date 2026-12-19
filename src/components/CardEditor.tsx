import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { addCard, deleteCard, findDuplicate, updateCard } from '../db/cards.ts'
import { addToDeck } from '../db/decks.ts'
import type { Card } from '../db/types.ts'
import { useDictionary } from '../hooks/useDictionary.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { type Draft, draftToCard, lookupDraft } from '../lib/cardDraft.ts'
import { alsoHeard } from '../lib/alsoHeard.ts'
import { hanOnly } from '../lib/chinese.ts'
import { firstScript, inFirstScript, pinyinFor } from '../lib/display.ts'
import MicMeter from '../speech/MicMeter.tsx'
import { useDictation } from '../speech/useDictation.ts'
import { useSpeakCard } from '../speech/useSpeakCard.ts'
import AlsoHeard from './AlsoHeard.tsx'
import TagInput from './TagInput.tsx'

interface Props {
  /** Card to edit; omit to add a new one. */
  card?: Card
  tagSuggestions: string[]
  /** Tags pre-filled for a new card (e.g. the Library's active tag filter). */
  defaultTags?: string[]
  /** A new card also goes into this deck (the Library's picked deck). */
  deckId?: string
  deckName?: string
  onClose: () => void
  onDeleted?: (card: Card) => void
}

const EMPTY: Draft = { simplified: '', traditional: '', pinyin: '', pinyinTW: '', meaning: '' }

export default function CardEditor({
  card,
  tagSuggestions,
  defaultTags = [],
  deckId,
  deckName,
  onClose,
  onDeleted,
}: Props) {
  const isNew = !card
  const { dict } = useDictionary()
  const settings = useSettings()
  const speakCard = useSpeakCard()
  const [word, setWord] = useState('')
  const [readings, setReadings] = useState<Draft[]>([])
  const [inDictionary, setInDictionary] = useState<boolean | null>(null)
  const [draft, setDraft] = useState<Draft>(
    card
      ? {
          simplified: card.simplified,
          traditional: card.traditional,
          pinyin: card.pinyin,
          pinyinTW: card.pinyinTW ?? '',
          meaning: card.meaning,
        }
      : EMPTY,
  )
  const [tags, setTags] = useState<string[]>(card?.tags ?? defaultTags)
  const [notes, setNotes] = useState(card?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const wordRef = useRef<HTMLInputElement>(null)
  // 🎤: say the word instead of typing it; the recognizer's other guesses become chips.
  const [heardOptions, setHeardOptions] = useState<string[]>([])
  const dictation = useDictation({
    lang: settings.variant,
    onDevice: settings.onDevice,
    onPhrase: (heard) => {
      const best = inFirstScript(hanOnly(heard[0]), settings.script)
      if (!best) return
      setWord(best)
      const script = firstScript(settings.script)
      setHeardOptions([best, ...alsoHeard(heard, dict, settings.variant, script)])
    },
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Add mode: fill in from the dictionary as the word is typed (and again once it loads).
  useEffect(() => {
    if (!isNew) return
    const t = setTimeout(() => {
      if (!word.trim()) {
        setReadings([])
        setInDictionary(null)
        setDraft(EMPTY)
        return
      }
      const found = lookupDraft(word, dict)
      setReadings(found.readings)
      setInDictionary(dict ? found.inDictionary : null)
      setDraft(found.readings[0])
    }, 150)
    return () => clearTimeout(t)
  }, [word, dict, isNew])

  // Warn about another card with the same word and reading.
  const found = useLiveQuery(
    () => (draft.simplified && draft.pinyin ? findDuplicate(draft) : undefined),
    [draft.simplified, draft.traditional, draft.pinyin],
  )
  const duplicate = found && found.id !== card?.id ? found : null

  const set = (k: keyof Draft) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [k]: e.target.value }))
  const canSave =
    draft.simplified.trim() && draft.traditional.trim() && draft.pinyin.trim() && !saving

  async function save(addAnother: boolean) {
    if (!canSave) return
    setSaving(true)
    if (card)
      await updateCard(card.id, {
        ...draftToCard(draft, tags, notes),
        pinyinTW: draft.pinyinTW || undefined,
      })
    else {
      const added = await addCard(draftToCard(draft, tags, notes))
      if (deckId) await addToDeck(deckId, [added.id])
    }
    setSaving(false)
    if (addAnother) {
      setWord('')
      setHeardOptions([])
      wordRef.current?.focus()
    } else onClose()
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="panel"
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? 'Add word' : 'Edit word'}
      >
        <div className="panel-head">
          <h2>{isNew ? 'Add word' : 'Edit word'}</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {isNew && (
          <>
            <div className="word-row">
              <label className="field">
                <span>Word or phrase (either script)</span>
                <input
                  ref={wordRef}
                  className="word-input hanzi"
                  autoFocus
                  value={word}
                  onChange={(e) => {
                    setWord(e.target.value)
                    setHeardOptions([])
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && save(true)}
                  placeholder="e.g. 謝謝 or 谢谢"
                />
              </label>
              {dictation.supported && (
                <button
                  type="button"
                  className={`mic-button ${dictation.active ? 'on' : ''}`}
                  onClick={dictation.active ? dictation.stop : dictation.start}
                  aria-label={dictation.active ? 'Stop listening' : 'Say the word'}
                  title={dictation.active ? 'Stop listening' : 'Say the word'}
                >
                  {dictation.active ? <span className="rec-dot live" aria-hidden="true" /> : '🎤'}
                </button>
              )}
            </div>
            {dictation.active && (
              <div className="dictating">
                <MicMeter stream={dictation.mic.stream} />
                <p className="small muted" aria-live="polite">
                  {dictation.interim ? (
                    <span className="interim hanzi">{dictation.interim}</span>
                  ) : (
                    'Listening… say the word'
                  )}
                </p>
              </div>
            )}
            {!dictation.active && dictation.note && <p className="small err">{dictation.note}</p>}
            <AlsoHeard options={heardOptions} current={word} onPick={setWord} />
            {word.trim() && (
              <p className={`status small ${inDictionary === false ? 'warn-text' : 'muted'}`}>
                {inDictionary === null
                  ? 'Loading dictionary…'
                  : inDictionary
                    ? 'Filled in from the dictionary. Check and edit anything below.'
                    : 'Not in the dictionary: pinyin was generated, so check it, and add a meaning.'}
              </p>
            )}
            {readings.length > 1 && (
              <div className="readings" role="radiogroup" aria-label="Reading">
                {readings.map((r, i) => (
                  <button
                    key={i}
                    role="radio"
                    aria-checked={draft === r}
                    className={`reading ${draft === r ? 'selected' : ''}`}
                    onClick={() => setDraft(r)}
                  >
                    <span className="hanzi">{r[firstScript(settings.script)]}</span>{' '}
                    <strong>{pinyinFor(r, settings.variant)}</strong>
                    <span className="muted small">
                      {' '}
                      {r.meaning.split('; ').slice(0, 2).join('; ')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        <div className="grid2">
          {firstScript(settings.script) === 'traditional' ? (
            <>
              <label className="field">
                <span>Traditional</span>
                <input className="hanzi" value={draft.traditional} onChange={set('traditional')} />
              </label>
              <label className="field">
                <span>Simplified</span>
                <input className="hanzi" value={draft.simplified} onChange={set('simplified')} />
              </label>
            </>
          ) : (
            <>
              <label className="field">
                <span>Simplified</span>
                <input className="hanzi" value={draft.simplified} onChange={set('simplified')} />
              </label>
              <label className="field">
                <span>Traditional</span>
                <input className="hanzi" value={draft.traditional} onChange={set('traditional')} />
              </label>
            </>
          )}
          <label className="field">
            <span>Pinyin (Mainland)</span>
            <input value={draft.pinyin} onChange={set('pinyin')} />
          </label>
          <label className="field">
            <span>Pinyin (Taiwan, if different)</span>
            <input
              value={draft.pinyinTW}
              onChange={set('pinyinTW')}
              placeholder="same as Mainland"
            />
          </label>
        </div>
        <label className="field">
          <span>Meaning</span>
          <textarea rows={2} value={draft.meaning} onChange={set('meaning')} />
        </label>
        <label className="field">
          <span>Tags</span>
          <TagInput tags={tags} onChange={setTags} suggestions={tagSuggestions} />
        </label>
        {isNew && deckId && deckName && (
          <p className="muted small">
            Also goes into the deck <strong>{deckName}</strong>.
          </p>
        )}
        <label className="field">
          <span>Notes</span>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        {duplicate && (
          <p className="warn-text small">
            Already in your library: {duplicate.simplified} ({duplicate.pinyin}). Saving adds a
            second card.
          </p>
        )}

        <div className="row panel-actions">
          <button onClick={() => speakCard(draft)} disabled={!draft.simplified}>
            🔊 Hear it
          </button>
          <span className="spacer" />
          {card && onDeleted && (
            <button
              className="danger"
              onClick={async () => {
                await deleteCard(card.id)
                onDeleted(card)
                onClose()
              }}
            >
              Delete
            </button>
          )}
          {isNew && (
            <button onClick={() => save(true)} disabled={!canSave} aria-keyshortcuts="Enter">
              Save & add another
            </button>
          )}
          <button className="primary" onClick={() => save(false)} disabled={!canSave}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
