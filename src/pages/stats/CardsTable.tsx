// Stats → Cards: every card drilled in the range, sortable by each measure.
import { useState } from 'react'
import CardHanzi from '../../components/CardHanzi.tsx'
import type { Card, Result, Settings } from '../../db/types.ts'
import { type CardStat, statsByCard } from '../../lib/stats.ts'
import { useSpeakCard } from '../../speech/useSpeakCard.ts'
import { pct, seconds, share, shortDate } from './format.ts'

interface Row {
  card: Card
  s: CardStat
  fastPct: number | null
}

type SortKey =
  'card' | 'shown' | 'correct' | 'fast' | 'skip' | 'marked' | 'partial' | 'start' | 'seen'

const COLUMNS: {
  key: SortKey
  label: string
  title?: string
  value: (r: Row) => number | string
}[] = [
  { key: 'card', label: 'Card', value: (r) => r.card.position ?? 0 },
  { key: 'shown', label: 'Shown', value: (r) => r.s.total },
  { key: 'correct', label: 'Correct', value: (r) => r.s.correctPct ?? -1 },
  { key: 'fast', label: 'Fast', value: (r) => r.fastPct ?? -1 },
  { key: 'skip', label: 'Skipped', value: (r) => r.s.skipPct ?? -1 },
  { key: 'marked', label: 'Marked', title: 'Manually marked correct', value: (r) => r.s.manual },
  { key: 'partial', label: 'Partly', title: 'Skipped, partly right', value: (r) => r.s.partial },
  {
    key: 'start',
    label: 'Start',
    title: 'Median time to start speaking',
    value: (r) => r.s.medianStartMs ?? Infinity,
  },
  { key: 'seen', label: 'Last seen', value: (r) => r.s.lastSeen },
]

export default function CardsTable({
  results,
  cards,
  settings,
  onOpenCard,
}: {
  results: Result[]
  cards: Card[]
  settings: Settings
  onOpenCard: (id: string) => void
}) {
  // Weakest first to begin with.
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'correct', asc: true })
  const speakCard = useSpeakCard()
  const byId = new Map(cards.map((c) => [c.id, c]))
  const rows: Row[] = [...statsByCard(results)]
    .map(([id, s]) => ({ card: byId.get(id)!, s, fastPct: share(s.fast, s.total) }))
    .filter((r) => r.card)
  const col = COLUMNS.find((c) => c.key === sort.key)!
  rows.sort((a, b) => {
    const [x, y] = [col.value(a), col.value(b)]
    const d = x < y ? -1 : x > y ? 1 : 0
    return (sort.asc ? d : -d) || b.s.lastSeen - a.s.lastSeen
  })

  if (rows.length === 0) return <p className="muted">No cards drilled in this range.</p>

  return (
    <div className="table-scroll stats-table-wrap">
      <table className="stats-table">
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                scope="col"
                aria-sort={sort.key === c.key ? (sort.asc ? 'ascending' : 'descending') : undefined}
              >
                <button
                  className="sort"
                  title={c.title}
                  onClick={() =>
                    setSort((s) =>
                      // A new column starts with what's most useful: weakest/most first.
                      s.key === c.key
                        ? { key: c.key, asc: !s.asc }
                        : { key: c.key, asc: c.key === 'correct' || c.key === 'card' },
                    )
                  }
                >
                  {c.label}
                  <span aria-hidden="true">
                    {sort.key === c.key ? (sort.asc ? ' ▲' : ' ▼') : ''}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ card, s, fastPct }) => (
            <tr key={card.id} onClick={() => onOpenCard(card.id)}>
              <td>
                <span className="hanzi-cell">
                  <button
                    className="link-button"
                    aria-label={`${card.simplified} details`}
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpenCard(card.id)
                    }}
                  >
                    <CardHanzi card={card} script={settings.script} className="hanzi" />
                  </button>
                  <button
                    className="speak"
                    aria-label={`Hear ${card.simplified}`}
                    title="Hear it"
                    onClick={(e) => {
                      e.stopPropagation() // play only; don't open the card
                      speakCard(card)
                    }}
                  >
                    🔊
                  </button>
                </span>
                {card.deletedAt && <span className="muted small"> (deleted)</span>}
              </td>
              <td>{s.total}</td>
              <td>{pct(s.correctPct)}</td>
              <td>{pct(fastPct)}</td>
              <td>{pct(s.skipPct)}</td>
              <td>{s.manual}</td>
              <td>{s.partial}</td>
              <td>{seconds(s.medianStartMs)}</td>
              <td className="muted">{shortDate(s.lastSeen)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
