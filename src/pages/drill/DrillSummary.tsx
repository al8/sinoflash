// End of a drill: the score, then every card with its result, pinyin and meaning.
import CardHanzi from '../../components/CardHanzi.tsx'
import { tally } from '../../db/results.ts'
import type { Card, Outcome, Settings } from '../../db/types.ts'
import { pinyinFor } from '../../lib/display.ts'
import { OUTCOME_LABEL } from '../../lib/drill.ts'

export default function DrillSummary({
  cards,
  outcomes,
  times,
  timedSeconds,
  settings,
  onAgain,
}: {
  /** Timed drill: its length (the score is how many were right in that time). */
  timedSeconds?: number
  cards: Card[]
  outcomes: (Outcome | null)[]
  /** ms spent on each card (paused time excluded). */
  times: number[]
  settings: Settings
  onAgain: () => void
}) {
  const shown = cards
    .map((card, i) => ({ card, i, outcome: outcomes[i], timeMs: times[i] ?? 0 }))
    .filter(
      (x): x is { card: Card; i: number; outcome: Outcome; timeMs: number } => x.outcome !== null,
    )
  const t = tally(shown)

  return (
    <section className="drill-summary">
      <h1>Drill done</h1>
      {t.total === 0 ? (
        <p className="muted">No cards were answered.</p>
      ) : (
        <>
          {timedSeconds ? (
            <p className="summary-score">
              <span className="ok">✓ {t.correct}</span> correct in {timedSeconds} s ·{' '}
              <span className="muted">↷ {t.skipped}</span> skipped
            </p>
          ) : (
            <p className="summary-score">
              <span className="ok">✓ {t.correct}</span> correct ·{' '}
              <span className="muted">↷ {t.skipped}</span> skipped · {t.total} total
            </p>
          )}
          <p className="muted small">
            {(shown.reduce((sum, x) => sum + x.timeMs, 0) / 1000).toFixed(1)} s in all · {t.fast}{' '}
            fast · {t.manual} you said right · {t.partial} partly right
            {!timedSeconds &&
              shown.length < cards.length &&
              ` · ended after ${shown.length} of ${cards.length}`}
          </p>
          <ul className="summary-list">
            {shown.map(({ card, i, outcome, timeMs }) => (
              <li key={i /* a timed drill can show a card twice */}>
                <CardHanzi card={card} script={settings.script} className="hanzi" />
                <span className="pinyin">{pinyinFor(card, settings.variant)}</span>
                <span className="meaning muted">{card.meaning}</span>
                <span className="time muted small" title="Time on the card (pauses excluded)">
                  {(timeMs / 1000).toFixed(1)} s
                </span>
                <span className={`small result-badge ${outcome}`}>{OUTCOME_LABEL[outcome]}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <button className="primary" onClick={onAgain}>
        New drill
      </button>
    </section>
  )
}
