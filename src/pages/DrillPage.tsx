// Drill: set up a session, say each card, see the summary. Results are saved per card.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { listCards } from '../db/cards.ts'
import { endSession, startSession } from '../db/results.ts'
import { db } from '../db/db.ts'
import type { Card, CardFilter, Outcome, Session } from '../db/types.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { drillDeck } from '../lib/drill.ts'
import { newSeed } from '../lib/shuffle.ts'
import { statsByCard } from '../lib/stats.ts'
import DrillRun, { type Expired } from './drill/DrillRun.tsx'
import DrillSetup from './drill/DrillSetup.tsx'
import DrillSummary from './drill/DrillSummary.tsx'

type Phase =
  | { kind: 'setup' }
  | { kind: 'run'; session: Session; cards: Card[]; plan: Plan; countdown: boolean }
  | {
      kind: 'done'
      cards: Card[]
      outcomes: (Outcome | null)[]
      times: number[]
      expired?: Expired
      plan: Plan
    }

/** What a drill was started with, so Try again can run it again. */
interface Plan {
  /** The matching cards (a timed drill reshuffles them in again). */
  pool: Card[]
  /** Set drill: the cards drilled (Try again uses the same ones). */
  set?: Card[]
  filter: CardFilter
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

  /** A set drill's cards in the chosen order (weakest first uses the latest results). */
  async function deck(cards: readonly Card[], length: number) {
    const order = settings.sessionOrder
    const stats = order === 'weakest' ? statsByCard(await db.results.toArray()) : undefined
    return drillDeck(cards, order, length, newSeed(), stats)
  }

  /** Start a drill: a set drill uses `plan.set` (reordered), a timed one the shuffled pool. */
  async function begin(plan: Plan, countdown = false) {
    const timed = plan.timedSeconds !== undefined
    const cards = timed
      ? drillDeck(plan.pool, 'random', 0, newSeed())
      : await deck(plan.set ?? plan.pool, 0)
    const session = await startSession(plan.filter, settings, plan.timedSeconds)
    setPhase({ kind: 'run', session, cards, plan, countdown })
  }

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
        pool={phase.plan.pool}
        timedSeconds={phase.plan.timedSeconds}
        settings={settings}
        countdown={phase.countdown}
        onEnd={(cards, outcomes, times, expired) => {
          void endSession(phase.session.id)
          setPhase({ kind: 'done', cards, outcomes, times, expired, plan: phase.plan })
        }}
      />
    )

  if (phase.kind === 'done')
    return (
      <DrillSummary
        cards={phase.cards}
        outcomes={phase.outcomes}
        times={phase.times}
        timedSeconds={phase.plan.timedSeconds}
        expired={phase.expired}
        settings={settings}
        onAgain={() => setPhase({ kind: 'setup' })}
        onRetry={() => void begin(phase.plan)}
      />
    )

  return (
    <section>
      <h1>Drill</h1>
      <DrillSetup
        settings={settings}
        onStart={(matching, filter) => {
          if (settings.drillMode === 'timed')
            return void begin({ pool: matching, filter, timedSeconds: settings.drillSeconds }, true)
          // A set drill picks its cards once; Try again repeats the same ones.
          void deck(matching, settings.sessionLength).then((set) =>
            begin({ pool: matching, set, filter }, true),
          )
        }}
      />
    </section>
  )
}
