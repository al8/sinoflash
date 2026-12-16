// Stats → Sessions: every drill, newest first; open one for its summary, or delete it.
import { useState } from 'react'
import { tally } from '../../db/results.ts'
import { deleteSession } from '../../db/stats.ts'
import type { Card, Result, Session, Settings } from '../../db/types.ts'
import { formatDuration } from '../../lib/stats.ts'
import DrillSummary from '../drill/DrillSummary.tsx'
import { dateTime } from './format.ts'

export default function SessionsTab({
  sessions,
  results,
  cards,
  settings,
}: {
  sessions: Session[]
  results: Result[]
  cards: Card[]
  settings: Settings
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const byId = new Map(cards.map((c) => [c.id, c]))
  const bySession = new Map<string, Result[]>()
  for (const r of results) bySession.set(r.sessionId, [...(bySession.get(r.sessionId) ?? []), r])
  const list = [...sessions].sort((a, b) => b.startedAt - a.startedAt)
  const name = (s: Session) =>
    `${s.timedSeconds ? `Timed ${s.timedSeconds} s` : 'Set'} · ${dateTime(s.startedAt)}`

  const session = list.find((s) => s.id === open)
  if (session) {
    const rs = (bySession.get(session.id) ?? [])
      .filter((r) => byId.has(r.cardId))
      .sort((a, b) => a.at - b.at)
    return (
      <div className="session-detail">
        <div className="row">
          <button
            className="link-button"
            onClick={() => {
              setOpen(null)
              setConfirming(false)
            }}
          >
            ‹ Sessions
          </button>
          <span className="spacer" />
          {confirming ? (
            <span className="row confirm">
              <span className="small">
                Delete this session and its {rs.length} {rs.length === 1 ? 'result' : 'results'}?
                This can’t be undone.
              </span>
              <button
                className="danger"
                onClick={() =>
                  void deleteSession(session.id).then(() => {
                    setOpen(null)
                    setConfirming(false)
                  })
                }
              >
                Delete
              </button>
              <button onClick={() => setConfirming(false)}>Cancel</button>
            </span>
          ) : (
            <button onClick={() => setConfirming(true)}>🗑 Delete session</button>
          )}
        </div>
        <DrillSummary
          title={name(session)}
          cards={rs.map((r) => byId.get(r.cardId)!)}
          outcomes={rs.map((r) => r.outcome)}
          times={rs.map((r) => r.timeMs)}
          timedSeconds={session.timedSeconds}
          settings={settings}
        />
      </div>
    )
  }

  if (list.length === 0) return <p className="muted">No drills yet.</p>

  return (
    <ul className="sessions">
      {list.map((s) => {
        const rs = bySession.get(s.id) ?? []
        const t = tally(rs)
        const time = rs.reduce((sum, r) => sum + r.timeMs, 0)
        return (
          <li key={s.id}>
            <button className="link-row" onClick={() => setOpen(s.id)}>
              <span>
                <strong>{s.timedSeconds ? `Timed ${s.timedSeconds} s` : 'Set'}</strong>{' '}
                <span className="muted small">{dateTime(s.startedAt)}</span>
              </span>
              <span>
                {s.timedSeconds ? (
                  <>
                    <span className="ok">{t.correct}</span> correct in {s.timedSeconds} s
                  </>
                ) : (
                  <>
                    <span className="ok">{t.correct}</span>/{t.total} correct
                  </>
                )}
              </span>
              <span className="muted small">{formatDuration(time)}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
