// The 🔍 card filter shared by Drill setup and Stats: a toggle naming what's filtered, and a
// panel with search, tag chips and the result-based chips.
import { useLiveQuery } from 'dexie-react-hooks'
import { tagCounts } from '../db/cards.ts'
import { type CardFilterState, isFiltering } from '../lib/cardFilter.ts'
import { FLAG_LABEL } from '../lib/stats.ts'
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
  const counts = useLiveQuery(tagCounts, [])
  return (
    <div id={id} className={`learn-filters ${open ? 'open' : 'closed'}`}>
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
