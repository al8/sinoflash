// Drill: set up a session, say each card, see the summary. Results are saved per card.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { listCards } from '../db/cards.ts'
import { endSession, startSession } from '../db/results.ts'
import type { Card, Outcome, Session } from '../db/types.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { drillDeck } from '../lib/drill.ts'
import { newSeed } from '../lib/shuffle.ts'
import DrillRun from './drill/DrillRun.tsx'
import DrillSetup from './drill/DrillSetup.tsx'
import DrillSummary from './drill/DrillSummary.tsx'

type Phase =
  | { kind: 'setup' }
  | { kind: 'run'; session: Session; cards: Card[]; pool: Card[] }
  | {
      kind: 'done'
      cards: Card[]
      outcomes: (Outcome | null)[]
      times: number[]
      timedSeconds?: number
    }

export default function DrillPage() {
  const settings = useSettings()
  const total = useLiveQuery(async () => (await listCards()).length, [])
  const [phase, setPhase] = useState<Phase>({ kind: 'setup' })

  // Leaving the page mid-session ends it (its results are already saved).
  const running = useRef<string | null>(null)
  useEffect(() => {
    running.current = phase.kind === 'run' ? phase.session.id : null
  }, [phase])
  useEffect(
    () => () => {
      if (running.current) void endSession(running.current)
    },
    [],
  )

  if (total === 0)
    return (
      <section>
        <h1>Drill</h1>
        <div className="empty">
          <p className="hanzi big">说</p>
          <p>No words yet.</p>
          <p className="muted">
            Add some in the <Link to="/library">Library</Link> first.
          </p>
        </div>
      </section>
    )

  if (phase.kind === 'run')
    return (
      <DrillRun
        key={phase.session.id}
        session={phase.session}
        cards={phase.cards}
        pool={phase.pool}
        timedSeconds={phase.session.timedSeconds}
        settings={settings}
        onEnd={(cards, outcomes, times) => {
          void endSession(phase.session.id)
          setPhase({
            kind: 'done',
            cards,
            outcomes,
            times,
            timedSeconds: phase.session.timedSeconds,
          })
        }}
      />
    )

  if (phase.kind === 'done')
    return (
      <DrillSummary
        cards={phase.cards}
        outcomes={phase.outcomes}
        times={phase.times}
        timedSeconds={phase.timedSeconds}
        settings={settings}
        onAgain={() => setPhase({ kind: 'setup' })}
      />
    )

  return (
    <section>
      <h1>Drill</h1>
      <DrillSetup
        settings={settings}
        onStart={async (matching, filter) => {
          const timed = settings.drillMode === 'timed'
          const cards = timed
            ? drillDeck(matching, 'random', 0, newSeed()) // timed: always shuffled, all of them
            : drillDeck(matching, settings.sessionOrder, settings.sessionLength, newSeed())
          const seconds = timed ? settings.drillSeconds : undefined
          const session = await startSession(filter, settings, seconds)
          setPhase({ kind: 'run', session, cards, pool: matching })
        }}
      />
    </section>
  )
}
