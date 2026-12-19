import type { DeckInfo } from '../db/decks.ts'

const NEW = '__new'
const MANAGE = '__manage'
const RULE = '──────────'

/**
 * Which words a page works on: the whole library or one deck. A plain menu, so it suits
 * phones and many decks. With onNew / onManage it also offers New deck… and Manage decks….
 */
export default function DeckPicker({
  decks,
  value,
  onChange,
  allLabel = 'All words',
  total,
  onNew,
  onManage,
}: {
  decks: DeckInfo[] | undefined
  /** The picked deck's id, or undefined for all words. */
  value: string | undefined
  onChange: (deckId: string | undefined) => void
  allLabel?: string
  /** How many words in the whole library (shown after allLabel). */
  total?: number
  onNew?: () => void
  onManage?: () => void
}) {
  const list = decks ?? []
  return (
    <select
      className="deck-picker"
      aria-label="Deck"
      value={value ?? ''}
      onChange={(e) => {
        const v = e.target.value
        if (v === NEW) onNew?.()
        else if (v === MANAGE) onManage?.()
        else onChange(v || undefined)
      }}
    >
      <option value="">
        {allLabel}
        {total !== undefined ? ` (${total})` : ''}
      </option>
      {list.length > 0 && <option disabled>{RULE}</option>}
      {list.map(({ deck, count }) => (
        <option key={deck.id} value={deck.id}>
          {deck.name} ({count})
        </option>
      ))}
      {(onNew || (onManage && list.length > 0)) && <option disabled>{RULE}</option>}
      {onNew && <option value={NEW}>New deck…</option>}
      {onManage && list.length > 0 && <option value={MANAGE}>Manage decks…</option>}
    </select>
  )
}
