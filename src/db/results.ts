import { db } from './db.ts'
import {
  CORRECT_OUTCOMES,
  SKIPPED_OUTCOMES,
  type CardFilter,
  type Outcome,
  type Result,
  type Session,
  type Settings,
} from './types.ts'

export async function startSession(
  filter: CardFilter,
  settings: Settings,
  timedSeconds?: number,
): Promise<Session> {
  const now = Date.now()
  const { variant, tones, fastThresholdMs, script } = settings
  const session: Session = {
    id: crypto.randomUUID(),
    startedAt: now,
    filter,
    settings: { variant, tones, fastThresholdMs, script },
    updatedAt: now,
  }
  if (timedSeconds) session.timedSeconds = timedSeconds
  await db.sessions.add(session)
  return session
}

export async function endSession(id: string): Promise<void> {
  const now = Date.now()
  await db.sessions.update(id, { endedAt: now, updatedAt: now })
}

/** Saved as soon as a card ends, so quitting early keeps the results. */
export async function recordResult(
  sessionId: string,
  cardId: string,
  outcome: Outcome,
  timeMs: number,
  /** When you started speaking (first try), if you did. */
  startMs?: number,
): Promise<Result> {
  const result: Result = {
    id: crypto.randomUUID(),
    cardId,
    sessionId,
    outcome,
    timeMs: Math.max(0, Math.round(timeMs)),
    at: Date.now(),
    appVersion: __APP_VERSION__,
  }
  if (startMs !== undefined) result.startMs = Math.max(0, Math.round(startMs))
  await db.results.add(result)
  return result
}

export interface Tally {
  total: number
  correct: number
  /** Includes partial (like fast and manual are part of correct). */
  skipped: number
  fast: number
  manual: number
  partial: number
  /** 0–100, or null when nothing has been shown yet. */
  correctPct: number | null
  skipPct: number | null
}

/** Counts for any set of results (one session, one card, one tag, …). */
export function tally(results: Pick<Result, 'outcome'>[]): Tally {
  const total = results.length
  const count = (pred: (o: Outcome) => boolean) => results.filter((r) => pred(r.outcome)).length
  const correct = count((o) => CORRECT_OUTCOMES.includes(o))
  const skipped = count((o) => SKIPPED_OUTCOMES.includes(o))
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : null)
  return {
    total,
    correct,
    skipped,
    fast: count((o) => o === 'correct-fast'),
    manual: count((o) => o === 'correct-manual'),
    partial: count((o) => o === 'incorrect-partial'),
    correctPct: pct(correct),
    skipPct: pct(skipped),
  }
}

export interface CardStats extends Tally {
  lastSeen: number | null
}

/** Per-card stats for every card that has results. */
export async function cardStats(): Promise<Map<string, CardStats>> {
  const byCard = new Map<string, Result[]>()
  await db.results.each((r) => {
    const list = byCard.get(r.cardId)
    if (list) list.push(r)
    else byCard.set(r.cardId, [r])
  })
  const out = new Map<string, CardStats>()
  for (const [id, rs] of byCard)
    out.set(id, { ...tally(rs), lastSeen: Math.max(...rs.map((r) => r.at)) })
  return out
}

export async function sessionTally(sessionId: string): Promise<Tally> {
  return tally(await db.results.where('sessionId').equals(sessionId).toArray())
}
