// The 🔍 card filter shared by Drill setup and Stats: a toggle naming what's filtered, and a
// panel with the deck, search, tag chips and the result-based chips.
import { useLiveQuery } from 'dexie-react-hooks'
import { tagCounts } from '../db/cards.ts'
import { listDecks, listSharedDecks, sharedToken } from '../db/decks.ts'
import { type CardFilterState, isFiltering } from '../lib/cardFilter.ts'
import { FLAG_LABEL } from '../lib/stats.ts'
import DeckPicker from './DeckPicker.tsx'
import FlagFilter from './FlagFilter.tsx'
import TagFilter from './TagFilter.tsx'

export function FilterToggle({
  filter,
  open,
  onToggle,
  controls,
}: {
  filter: CardFilterState
  open: boolean
  onToggle: () => void
  /** The panel's id. */
  controls: string
}) {
  const filtering = isFiltering(filter)
  const decks = useLiveQuery(listDecks, [])
  const shared = useLiveQuery(listSharedDecks, [])
  const token = sharedToken(filter.deckId)
  const deckName = token
    ? shared?.find((d) => d.token === token)?.name
    : decks?.find((d) => d.deck.id === filter.deckId)?.deck.name
  return (
    <button
      className="filter-toggle always"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
    >
      <span aria-hidden="true">🔍</span>{' '}
      {filtering
        ? [
            deckName,
            filter.text.trim() && `“${filter.text.trim()}”`,
            filter.tags.join(' or '),
            ...filter.flags.map((f) => FLAG_LABEL[f]),
          ]
            .filter(Boolean)
            .join(' · ')
        : 'All cards'}
      {filtering && <span className="filter-dot" aria-label="(filtered)" />}
    </button>
  )
}

export function FilterPanel({
  id,
  open,
  filter,
  onChange,
}: {
  id: string
  open: boolean
  filter: CardFilterState
  onChange: (f: CardFilterState) => void
}) {
  const counts = useLiveQuery(() => tagCounts(filter.deckId), [filter.deckId])
  const decks = useLiveQuery(listDecks, [])
  const shared = useLiveQuery(listSharedDecks, [])
  return (
    <div id={id} className={`learn-filters ${open ? 'open' : 'closed'}`}>
      {(decks?.length ?? 0) + (shared?.length ?? 0) > 0 && (
        <DeckPicker
          decks={decks}
          shared={shared}
          value={filter.deckId}
          allLabel="All cards"
          onChange={(deckId) => {
            // Tags are counted within the deck, so a new deck starts with none picked.
            const { deckId: _, ...rest } = filter
            onChange(deckId ? { ...rest, tags: [], deckId } : { ...rest, tags: [] })
          }}
        />
      )}
      <input
        type="search"
        className="search"
        placeholder="Search hanzi, pinyin or meaning"
        aria-label="Search"
        value={filter.text}
        onChange={(e) => onChange({ ...filter, text: e.target.value })}
      />
      <TagFilter
        counts={counts}
        selected={filter.tags}
        onChange={(tags) => onChange({ ...filter, tags })}
      />
      <FlagFilter selected={filter.flags} onChange={(flags) => onChange({ ...filter, flags })} />
    </div>
  )
}
