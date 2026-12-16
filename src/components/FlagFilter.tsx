import { useLiveQuery } from 'dexie-react-hooks'
import { flagCounts } from '../db/stats.ts'
import type { CardFlag } from '../db/types.ts'
import { FLAG_LABEL } from '../lib/stats.ts'

const FLAGS = Object.keys(FLAG_LABEL) as CardFlag[]

/** Chips for the result-based filters (from drill history), each with its card count. */
export default function FlagFilter({
  selected,
  onChange,
}: {
  selected: CardFlag[]
  onChange: (flags: CardFlag[]) => void
}) {
  const counts = useLiveQuery(flagCounts, [])
  const toggle = (f: CardFlag) =>
    onChange(selected.includes(f) ? selected.filter((x) => x !== f) : [...selected, f])
  return (
    <div className="tag-filter flag-filter" aria-label="Filter by drill results">
      {FLAGS.map((f) => {
        const on = selected.includes(f)
        const n = counts?.get(f) ?? 0
        return (
          <button
            key={f}
            className={`chip toggle ${on ? 'on' : ''}`}
            aria-pressed={on}
            disabled={!on && n === 0}
            title={n === 0 ? 'No cards yet: needs 2+ drills of a card' : undefined}
            onClick={() => toggle(f)}
          >
            {FLAG_LABEL[f]} <span className="count">{n}</span>
          </button>
        )
      })}
    </div>
  )
}
