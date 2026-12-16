// End of a drill: the score, then every card with its result, pinyin and meaning.
import CardHanzi from '../../components/CardHanzi.tsx'
import { tally } from '../../db/results.ts'
import type { Card, Outcome, Settings } from '../../db/types.ts'
import { pinyinFor } from '../../lib/display.ts'
import { OUTCOME_LABEL } from '../../lib/drill.ts'

export default function DrillSummary({
  cards,
  outcomes,
  settings,
  onAgain,
}: {
  cards: Card[]
  outcomes: (Outcome | null)[]
  settings: Settings
  onAgain: () => void
}) {
  const shown = cards
    .map((card, i) => ({ card, outcome: outcomes[i] }))
    .filter((x): x is { card: Card; outcome: Outcome } => x.outcome !== null)
  const t = tally(shown)

  return (
    <section className="drill-summary">
      <h1>Drill done</h1>
      {t.total === 0 ? (
        <p className="muted">No cards were answered.</p>
      ) : (
        <>
          <p className="summary-score">
            <span className="ok">✓ {t.correct}</span> correct ·{' '}
            <span className="muted">↷ {t.skipped}</span> skipped · {t.total} total
          </p>
          <p className="muted small">
            {t.fast} fast · {t.manual} you said right · {t.partial} partly right
            {shown.length < cards.length && ` · ended after ${shown.length} of ${cards.length}`}
          </p>
          <ul className="summary-list">
            {shown.map(({ card, outcome }) => (
              <li key={card.id}>
                <CardHanzi card={card} script={settings.script} className="hanzi" />
                <span className="pinyin">{pinyinFor(card, settings.variant)}</span>
                <span className="meaning muted">{card.meaning}</span>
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
