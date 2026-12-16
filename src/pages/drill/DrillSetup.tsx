// The drill's setup card: what to drill (filter), order, length, a mic check, Start.
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import FlagFilter from '../../components/FlagFilter.tsx'
import PronunciationTester from '../../components/PronunciationTester.tsx'
import TagFilter from '../../components/TagFilter.tsx'
import { listCards, tagCounts } from '../../db/cards.ts'
import { updateSettings } from '../../db/settings.ts'
import type { Card, CardFilter, CardFlag, Settings } from '../../db/types.ts'
import { FLAG_LABEL } from '../../lib/stats.ts'

const LENGTHS = [10, 20, 50, 0] // 0 = all
const DURATIONS = [15, 30, 60, 90] // seconds
const MIN_SECONDS = 5
const MAX_SECONDS = 3600

export default function DrillSetup({
  settings,
  onStart,
}: {
  settings: Settings
  onStart: (cards: Card[], filter: CardFilter) => void
}) {
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [flags, setFlags] = useState<CardFlag[]>([])
  const [filtersOpen, setFiltersOpen] = useState(false)
  // The custom duration as typed (saved once it's a valid number of seconds).
  const [custom, setCustom] = useState(() =>
    DURATIONS.includes(settings.drillSeconds) ? '' : String(settings.drillSeconds),
  )
  const timed = settings.drillMode === 'timed'
  const cards = useLiveQuery(
    () => listCards({ text, tags, flags }),
    [text, tags.join('|'), flags.join('|')],
  )
  const counts = useLiveQuery(tagCounts, [])
  const filtering = text.trim() !== '' || tags.length > 0 || flags.length > 0

  const length = settings.sessionLength
  const matching = cards?.length ?? 0
  const drilling = length > 0 ? Math.min(length, matching) : matching

  return (
    <div className="drill-setup">
      <div className="segmented" role="group" aria-label="Drill mode">
        {(
          [
            ['set', 'Set', 'A set of cards'],
            ['timed', 'Timed', 'As many as you can in the time'],
          ] as const
        ).map(([value, label, hint]) => (
          <button
            key={value}
            className={settings.drillMode === value ? 'on' : ''}
            aria-pressed={settings.drillMode === value}
            onClick={() => void updateSettings({ drillMode: value })}
          >
            <strong>{label}</strong>
            <span className="small muted">{hint}</span>
          </button>
        ))}
      </div>

      <div className="setup-row">
        <span className="setup-label">Cards</span>
        <button
          className="filter-toggle always"
          aria-expanded={filtersOpen}
          aria-controls="drill-filters"
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <span aria-hidden="true">🔍</span>{' '}
          {filtering
            ? [text.trim() && `“${text.trim()}”`, ...tags, ...flags.map((f) => FLAG_LABEL[f])]
                .filter(Boolean)
                .join(' · ')
            : 'All cards'}
          {filtering && <span className="filter-dot" aria-label="(filtered)" />}
        </button>
      </div>
      <div id="drill-filters" className={`learn-filters ${filtersOpen ? 'open' : 'closed'}`}>
        <input
          type="search"
          className="search"
          placeholder="Search hanzi, pinyin or meaning"
          aria-label="Search"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <TagFilter counts={counts} selected={tags} onChange={setTags} />
        <FlagFilter selected={flags} onChange={setFlags} />
      </div>

      {timed ? (
        <div className="setup-row" role="group" aria-label="Duration">
          <span className="setup-label">Duration (s)</span>
          {DURATIONS.map((n) => (
            <button
              key={n}
              className={`chip toggle ${settings.drillSeconds === n && !custom ? 'on' : ''}`}
              aria-pressed={settings.drillSeconds === n && !custom}
              onClick={() => {
                setCustom('')
                void updateSettings({ drillSeconds: n })
              }}
            >
              {n}
            </button>
          ))}
          <label className="custom-seconds">
            <input
              type="number"
              inputMode="numeric"
              min={MIN_SECONDS}
              max={MAX_SECONDS}
              placeholder="Other"
              aria-label="Other duration in seconds"
              className={custom ? 'on' : ''}
              value={custom}
              onChange={(e) => {
                setCustom(e.target.value)
                const n = Math.round(Number(e.target.value))
                if (n >= MIN_SECONDS && n <= MAX_SECONDS) void updateSettings({ drillSeconds: n })
              }}
            />
          </label>
        </div>
      ) : (
        <>
          <div className="setup-row" role="group" aria-label="Order">
            <span className="setup-label">Order</span>
            {(
              [
                ['random', 'Random'],
                ['cards', 'Card number'],
                ['weakest', 'Weakest first'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                className={`chip toggle ${settings.sessionOrder === value ? 'on' : ''}`}
                aria-pressed={settings.sessionOrder === value}
                onClick={() => void updateSettings({ sessionOrder: value })}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="setup-row" role="group" aria-label="Length">
            <span className="setup-label">Length</span>
            {LENGTHS.map((n) => (
              <button
                key={n}
                className={`chip toggle ${length === n ? 'on' : ''}`}
                aria-pressed={length === n}
                onClick={() => void updateSettings({ sessionLength: n })}
              >
                {n || 'All'}
              </button>
            ))}
          </div>
        </>
      )}

      <p className="muted small">
        {cards === undefined
          ? ''
          : matching === 0
            ? 'No words match.'
            : timed
              ? `${matching} matching ${matching === 1 ? 'card' : 'cards'}, shuffled (they come round again if time remains) · ${settings.drillSeconds} s`
              : `${drilling} of ${matching} matching ${matching === 1 ? 'card' : 'cards'}`}
      </p>

      <div className="mic-check">
        <span className="setup-label">Mic check</span>
        <p className="muted small">
          Say Chinese to check if the mic is hearing and understanding you.
        </p>
        <PronunciationTester settings={settings} />
      </div>

      <button
        className="primary start"
        disabled={!cards || matching === 0}
        onClick={() => cards && onStart(cards, { text: text.trim() || undefined, tags, flags })}
      >
        ▶ Start drill
      </button>
    </div>
  )
}
