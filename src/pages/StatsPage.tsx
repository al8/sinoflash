// Stats: Overview (charts and study time), Cards (sortable table) and Sessions (each drill).
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { FilterPanel, FilterToggle } from '../components/CardFilterControls.tsx'
import { listCards, tagCounts } from '../db/cards.ts'
import { loadStats } from '../db/stats.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { type CardFilterState, filterKey, isFiltering, NO_FILTER } from '../lib/cardFilter.ts'
import { inRange, type Range, RANGE_LABEL, rangeStart } from '../lib/stats.ts'
import CardDetail from './stats/CardDetail.tsx'
import CardsTable from './stats/CardsTable.tsx'
import Overview from './stats/Overview.tsx'
import SessionsTab from './stats/SessionsTab.tsx'

type Tab = 'overview' | 'cards' | 'sessions'
const TABS: [Tab, string][] = [
  ['overview', 'Overview'],
  ['cards', 'Cards'],
  ['sessions', 'Sessions'],
]
const RANGES = Object.keys(RANGE_LABEL) as Range[]

export default function StatsPage() {
  const settings = useSettings()
  const [tab, setTab] = useState<Tab>('overview')
  const [range, setRange] = useState<Range>('today')
  // The clock the rolling ranges (1 h, 3 h) and today's bars go by, kept current.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const [cardId, setCardId] = useState<string | null>(null)
  const [filter, setFilter] = useState<CardFilterState>(NO_FILTER)
  const [filtersOpen, setFiltersOpen] = useState(false)
  // The matching cards' ids, or null for all cards (deleted ones included).
  const matching = useLiveQuery(
    async () => (isFiltering(filter) ? new Set((await listCards(filter)).map((c) => c.id)) : null),
    [filterKey(filter)],
  )
  // All of it, all time: the tabs filter by range (a single user's history is small).
  const data = useLiveQuery(() => loadStats(null), [])
  const tags = useLiveQuery(tagCounts, [])

  const start = rangeStart(range, now)
  // Overview and Cards count only the matching cards' results.
  const results =
    data?.results.filter((r) => inRange(r.at, start) && (!matching || matching.has(r.cardId))) ?? []
  const sessions = data?.sessions.filter((s) => inRange(s.startedAt, start)) ?? []
  const card = data?.cards.find((c) => c.id === cardId)

  return (
    <section className="stats">
      <h1>Stats</h1>
      <div className="row stats-bar">
        <div className="tabs" role="tablist" aria-label="Stats views">
          {TABS.map(([value, label]) => (
            <button
              key={value}
              role="tab"
              id={`tab-${value}`}
              aria-selected={tab === value}
              aria-controls="stats-panel"
              className={tab === value ? 'on' : ''}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="spacer" />
        {tab !== 'sessions' && (
          <div className="row" role="group" aria-label="Range">
            {RANGES.map((r) => (
              <button
                key={r}
                className={`chip toggle ${range === r ? 'on' : ''}`}
                aria-pressed={range === r}
                onClick={() => setRange(r)}
              >
                {RANGE_LABEL[r]}
              </button>
            ))}
          </div>
        )}
      </div>
      {tab !== 'sessions' && (
        <>
          <div className="row stats-filter">
            <FilterToggle
              filter={filter}
              open={filtersOpen}
              onToggle={() => setFiltersOpen(!filtersOpen)}
              controls="stats-filters"
            />
            {isFiltering(filter) && tab === 'overview' && (
              <span className="muted small">Study time isn’t per card, so it isn’t filtered.</span>
            )}
          </div>
          <FilterPanel id="stats-filters" open={filtersOpen} filter={filter} onChange={setFilter} />
        </>
      )}

      <div id="stats-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {!data ? null : tab === 'overview' ? (
          <Overview
            data={data}
            results={results}
            sessions={sessions}
            range={range}
            start={start}
            now={now}
            settings={settings}
            onOpenCard={setCardId}
          />
        ) : tab === 'cards' ? (
          <CardsTable
            results={results}
            cards={data.cards}
            settings={settings}
            onOpenCard={setCardId}
          />
        ) : (
          <SessionsTab
            sessions={data.sessions}
            results={data.results}
            cards={data.cards}
            settings={settings}
          />
        )}
      </div>

      {card && data && (
        <CardDetail
          key={card.id}
          card={card}
          results={data.results}
          settings={settings}
          tagSuggestions={[...(tags?.keys() ?? [])]}
          onClose={() => setCardId(null)}
        />
      )}
    </section>
  )
}
