// Stats → Overview: headline numbers, progress charts (Set and Timed kept apart), weakest
// cards, per-tag correct %, and study time.
import { useState } from 'react'
import CardHanzi from '../../components/CardHanzi.tsx'
import { LineChart, PercentBars, StackedBars } from '../../components/charts/Charts.tsx'
import { tally } from '../../db/results.ts'
import type { StatsData } from '../../db/stats.ts'
import type { Card, Result, Session, Settings } from '../../db/types.ts'
import {
  activeMs,
  type BucketTimes,
  dayKey,
  formatDuration,
  type Range,
  setProgress,
  statsByCard,
  studyBins,
  studyBinMs,
  studySummary,
  tagProgress,
  timedDurations,
  timedProgress,
  weakestFirst,
} from '../../lib/stats.ts'
import { useSpeakCard } from '../../speech/useSpeakCard.ts'
import { pct, share, shortDay, timeOfDay, when } from './format.ts'

const MINUTE = 60_000

const STACKS = [
  { key: 'drill', label: 'Drill' },
  { key: 'learn', label: 'Learn' },
  { key: 'passive', label: 'Passive' },
] as const

export default function Overview({
  data,
  results,
  sessions,
  range,
  start,
  now,
  settings,
  onOpenCard,
}: {
  data: StatsData
  /** Results and sessions in the chosen range. */
  results: Result[]
  sessions: Session[]
  range: Range
  /** When the range starts (ms), or null for all time. */
  start: number | null
  now: number
  settings: Settings
  onOpenCard: (id: string) => void
}) {
  const t = tally(results)
  const cardsById = new Map(data.cards.map((c) => [c.id, c]))

  // Set: correct % per day. Timed: correct per minute, per session, for one duration.
  const setRuns = setProgress(results, sessions)
  const durations = timedDurations(sessions)
  const [chosen, setChosen] = useState<number | null>(null)
  const seconds =
    chosen !== null && durations.includes(chosen)
      ? chosen
      : durations.includes(settings.drillSeconds)
        ? settings.drillSeconds
        : durations.at(-1)
  const timed = seconds ? timedProgress(results, sessions, seconds) : []

  const speakCard = useSpeakCard()
  const stats = statsByCard(results)
  const weakest = weakestFirst(
    [...stats.keys()].map((id) => cardsById.get(id)).filter((c): c is Card => !!c),
    stats,
  )
    .filter((c) => (stats.get(c.id)?.correctPct ?? 100) < 100)
    .slice(0, 5)

  const tags = tagProgress(
    data.cards.filter((c) => !c.deletedAt),
    results,
  ).sort((a, b) => (a.tally.correctPct ?? 0) - (b.tally.correctPct ?? 0))

  const firstStudyDay = data.study.reduce<string | null>(
    (min, r) => (min === null || r.day < min ? r.day : min),
    null,
  )
  // No study time yet: a start after today leaves the per-day chart empty.
  const study = studySummary(
    data.study,
    // No study time yet: a start after today leaves the per-day chart empty.
    start !== null ? dayKey(start) : (firstStudyDay ?? '9999-12-31'),
    now,
  )
  // Short ranges chart study time in minutes or hours; longer ones per day.
  const binMs = studyBinMs(range)
  const studyColumns =
    binMs && start !== null
      ? studyBins(data.study, start, now, binMs).map((b) => ({ ...b, label: timeOfDay(b.start) }))
      : study.days.map((d) => ({ ...d, label: shortDay(d.day) }))

  return (
    <div className="stats-overview">
      <div className="tiles">
        <Tile label="Cards shown" value={String(t.total)} />
        <Tile label="Correct" value={pct(t.correctPct)} />
        <Tile label="Fast" value={pct(share(t.fast, t.total))} />
      </div>

      <section className="stats-block">
        <h2>Set drills</h2>
        <p className="muted small">Correct % in each drill.</p>
        {setRuns.length ? (
          <LineChart
            label="Set drills, correct % per drill"
            valueHead="Correct"
            max={100}
            format={(v) => `${Math.round(v)}%`}
            points={setRuns.map((d) => ({
              label: when(d.at, now),
              at: d.at,
              value: d.correctPct,
              note: `${d.total} ${d.total === 1 ? 'card' : 'cards'}`,
            }))}
          />
        ) : (
          <p className="muted">No set drills in this range.</p>
        )}
      </section>

      <section className="stats-block">
        <div className="row block-head">
          <h2>Timed drills</h2>
          {durations.length > 1 && (
            <div className="row" role="group" aria-label="Timed drill length">
              {durations.map((s) => (
                <button
                  key={s}
                  className={`chip toggle ${s === seconds ? 'on' : ''}`}
                  aria-pressed={s === seconds}
                  onClick={() => setChosen(s)}
                >
                  {s} s
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="muted small">
          Correct per minute in each {seconds ? `${seconds} s ` : ''}drill.
        </p>
        {timed.length ? (
          <LineChart
            label={`Timed ${seconds} s drills, correct per minute`}
            valueHead="Correct / min"
            format={(v) => (Number.isInteger(v) ? String(v) : v.toFixed(1))}
            points={timed.map((s) => ({
              label: when(s.at, now),
              at: s.at,
              value: s.perMinute,
              note: `${s.correct} correct in ${seconds} s`,
            }))}
          />
        ) : (
          <p className="muted">No timed drills in this range.</p>
        )}
      </section>

      <section className="stats-block">
        <h2>Weakest cards</h2>
        {weakest.length ? (
          <ul className="weakest">
            {weakest.map((c) => {
              const s = stats.get(c.id)!
              return (
                // The row opens the card; the hanzi is its keyboard-reachable button, 🔊 only plays.
                <li key={c.id} className="link-row" onClick={() => onOpenCard(c.id)}>
                  <span className="hanzi-cell">
                    <button
                      className="link-button"
                      aria-label={`${c.simplified} details`}
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenCard(c.id)
                      }}
                    >
                      <CardHanzi card={c} script={settings.script} className="hanzi" />
                    </button>
                    <button
                      className="speak"
                      aria-label={`Hear ${c.simplified}`}
                      title="Hear it"
                      onClick={(e) => {
                        e.stopPropagation() // play only; don't open the card
                        speakCard(c)
                      }}
                    >
                      🔊
                    </button>
                  </span>
                  <span className="muted small">{c.meaning}</span>
                  <span className="small">
                    {pct(s.correctPct)} of {s.total}
                  </span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="muted">
            {stats.size
              ? 'Every card drilled in this range was right every time.'
              : 'No drills yet.'}
          </p>
        )}
      </section>

      {tags.length > 0 && (
        <section className="stats-block">
          <h2>By tag</h2>
          <p className="muted small">Correct %, weakest first.</p>
          <PercentBars
            rows={tags.map(({ tag, tally: tt }) => ({
              label: tag,
              pct: tt.correctPct ?? 0,
              note: `of ${tt.total}`,
            }))}
          />
        </section>
      )}

      <section className="stats-block">
        <h2>Study time</h2>
        <div className="tiles">
          <StudyTile label="Today" t={study.today} />
          <StudyTile label="This week" t={study.week} />
          <Tile
            label="Streak"
            value={`${study.streak} ${study.streak === 1 ? 'day' : 'days'}`}
            note="Days in a row with Drill or Learn"
          />
        </div>
        {studyColumns.some((d) => activeMs(d) + d.passive > 0) && (
          <StackedBars
            label={`Study time per ${binMs ? `${binMs / 60_000} min` : 'day'}, by Drill, Learn and Passive`}
            columnHead={binMs ? 'From' : 'Day'}
            stacks={[...STACKS]}
            // Scaled in minutes, so the axis gets round minute marks.
            format={(min) => formatDuration(min * MINUTE)}
            columns={studyColumns.map((d) => ({
              label: d.label,
              drill: d.drill / MINUTE,
              learn: d.learn / MINUTE,
              passive: d.passive / MINUTE,
            }))}
          />
        )}
      </section>
    </div>
  )
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="tile">
      <span className="tile-label small muted">{label}</span>
      <span className="tile-value">{value}</span>
      {note && <span className="small muted">{note}</span>}
    </div>
  )
}

/** Active time (Drill + Learn) as the headline; passive listening kept apart. */
function StudyTile({ label, t }: { label: string; t: BucketTimes }) {
  return (
    <Tile
      label={`${label}, active`}
      value={formatDuration(activeMs(t))}
      note={`Drill ${formatDuration(t.drill)} · Learn ${formatDuration(t.learn)} · Passive ${formatDuration(t.passive)}`}
    />
  )
}
