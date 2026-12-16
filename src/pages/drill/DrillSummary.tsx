// End of a drill: the score, then every card with its result, pinyin and meaning.
import CardHanzi from '../../components/CardHanzi.tsx'
import { tally } from '../../db/results.ts'
import type { Card, Outcome, Settings } from '../../db/types.ts'
import { pinyinFor } from '../../lib/display.ts'
import { OUTCOME_LABEL } from '../../lib/drill.ts'
import { useSpeakCard } from '../../speech/useSpeakCard.ts'
import type { Expired } from './DrillRun.tsx'

export default function DrillSummary({
  cards,
  outcomes,
  times,
  timedSeconds,
  expired,
  settings,
  onAgain,
  onRetry,
  title = 'Drill done',
}: {
  /** The heading (the Sessions tab names the session). */
  title?: string
  /** Timed: the card time ran out on (listed, but not scored). */
  expired?: Expired
  /** Same drill again (same cards / same time). */
  onRetry?: () => void
  /** Timed drill: its length (the score is how many were right in that time). */
  timedSeconds?: number
  cards: Card[]
  outcomes: (Outcome | null)[]
  /** ms spent on each card (paused time excluded). */
  times: number[]
  settings: Settings
  /** Back to the setup card. */
  onAgain?: () => void
}) {
  const shown = cards
    .map((card, i) => ({ card, i, outcome: outcomes[i], timeMs: times[i] ?? 0 }))
    .filter(
      (x): x is { card: Card; i: number; outcome: Outcome; timeMs: number } => x.outcome !== null,
    )
  const t = tally(shown)
  const speakCard = useSpeakCard()
  // The rows: answered cards, plus the expired one (timed) in its place.
  const rows: { card: Card; i: number; outcome: Outcome | 'expired'; timeMs: number }[] = [
    ...shown,
    ...(expired && cards[expired.index]
      ? [
          {
            card: cards[expired.index],
            i: expired.index,
            outcome: 'expired' as const,
            timeMs: expired.timeMs,
          },
        ]
      : []),
  ].sort((a, b) => a.i - b.i)

  return (
    <section className="drill-summary">
      <h1>{title}</h1>
      {rows.length === 0 ? (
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
            fast
            {t.manual > 0 && ` · ${t.manual} manually marked correct`}
            {t.partial > 0 && ` · ${t.partial} partly right`}
            {!timedSeconds &&
              shown.length < cards.length &&
              ` · ended after ${shown.length} of ${cards.length}`}
          </p>
          <ul className="summary-list">
            {rows.map(({ card, i, outcome, timeMs }) => (
              <li key={i /* a timed drill can show a card twice */}>
                <span className="hanzi-cell">
                  <CardHanzi card={card} script={settings.script} className="hanzi" />
                  <button
                    className="speak"
                    aria-label={`Hear ${card.simplified}`}
                    title="Hear it"
                    onClick={() => speakCard(card)}
                  >
                    🔊
                  </button>
                </span>
                <span className="pinyin">{pinyinFor(card, settings.variant)}</span>
                <span className="meaning muted">{card.meaning}</span>
                <span className="time muted small" title="Time on the card (pauses excluded)">
                  {(timeMs / 1000).toFixed(1)} s
                </span>
                <span className={`small result-badge ${outcome}`}>
                  {outcome === 'expired' ? '⏱ Expired (not counted)' : OUTCOME_LABEL[outcome]}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {(onRetry || onAgain) && (
        <div className="row summary-actions">
          {onRetry && (
            <button className="primary" onClick={onRetry}>
              ↻ Try again
            </button>
          )}
          {onAgain && <button onClick={onAgain}>New drill</button>}
        </div>
      )}
    </section>
  )
}
