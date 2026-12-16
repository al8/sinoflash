// A card's stats and every result it has had, with 🔊 and Edit.
import { useEffect, useState } from 'react'
import CardEditor from '../../components/CardEditor.tsx'
import CardHanzi from '../../components/CardHanzi.tsx'
import type { Card, Result, Settings } from '../../db/types.ts'
import { pinyinFor } from '../../lib/display.ts'
import { OUTCOME_LABEL } from '../../lib/drill.ts'
import { cardFlags, FLAG_LABEL, statsByCard } from '../../lib/stats.ts'
import { useSpeakCard } from '../../speech/useSpeakCard.ts'
import { dateTime, pct, seconds, share } from './format.ts'

export default function CardDetail({
  card,
  results,
  settings,
  tagSuggestions,
  onClose,
}: {
  card: Card
  /** All results (all time); this card's are picked out. */
  results: Result[]
  settings: Settings
  tagSuggestions: string[]
  onClose: () => void
}) {
  const [editing, setEditing] = useState(false)
  const speakCard = useSpeakCard()
  const history = results.filter((r) => r.cardId === card.id).sort((a, b) => b.at - a.at)
  const s = statsByCard(history).get(card.id)
  const flags = cardFlags(s, settings.fastThresholdMs)

  useEffect(() => {
    if (editing) return // the editor handles Escape itself
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, onClose])

  if (editing)
    return (
      <CardEditor
        card={card}
        tagSuggestions={tagSuggestions}
        onClose={() => setEditing(false)}
        onDeleted={onClose}
      />
    )

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel card-detail" role="dialog" aria-modal="true" aria-label="Card stats">
        <div className="panel-head">
          <CardHanzi card={card} script={settings.script} className="hanzi big" />
          <button className="icon" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p>
          <span className="pinyin">{pinyinFor(card, settings.variant)}</span>{' '}
          <span className="muted">{card.meaning}</span>
        </p>
        <div className="row">
          <button onClick={() => speakCard(card)}>🔊 Hear it</button>
          <button onClick={() => setEditing(true)} disabled={!!card.deletedAt}>
            ✎ Edit
          </button>
          {card.deletedAt && <span className="muted small">Deleted from the Library</span>}
        </div>

        {s ? (
          <>
            <p className="small detail-stats">
              Shown {s.total} · correct {pct(s.correctPct)} · fast {pct(share(s.fast, s.total))} ·
              skipped {pct(s.skipPct)}
              {s.manual > 0 && ` · ${s.manual} manually marked correct`}
              {s.partial > 0 && ` · ${s.partial} partly right`} · median start{' '}
              {seconds(s.medianStartMs)}
            </p>
            {flags.length > 0 && (
              <p className="row">
                {flags.map((f) => (
                  <span key={f} className="chip small">
                    {FLAG_LABEL[f]}
                  </span>
                ))}
              </p>
            )}
            <h3>History</h3>
            <ol className="timeline">
              {history.map((r) => (
                <li key={r.id}>
                  <span className="muted small">{dateTime(r.at)}</span>
                  <span className={`small result-badge ${r.outcome}`}>
                    {OUTCOME_LABEL[r.outcome]}
                  </span>
                  <span className="small muted" title="Time on the card · time to start speaking">
                    {seconds(r.timeMs)}
                    {r.startMs !== undefined && ` · started ${seconds(r.startMs)}`}
                  </span>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="muted">Not drilled yet.</p>
        )}
      </div>
    </div>
  )
}
