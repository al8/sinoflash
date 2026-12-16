// Stats from drill results and study time. Pure functions, so they're easy to test.
import { tally, type Tally } from '../db/results.ts'
import type { Card, CardFlag, Result, Session, StudyBucket, StudyTime } from '../db/types.ts'

export interface CardStat extends Tally {
  lastSeen: number
  /** Median time to start speaking, over results that recorded it. */
  medianStartMs: number | null
  /** How many results recorded a start time. */
  starts: number
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const v = [...values].sort((a, b) => a - b)
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

/** Each card's stats from these results (only cards that have results). */
export function statsByCard(results: readonly Result[]): Map<string, CardStat> {
  const byCard = new Map<string, Result[]>()
  for (const r of results) {
    const list = byCard.get(r.cardId)
    if (list) list.push(r)
    else byCard.set(r.cardId, [r])
  }
  const out = new Map<string, CardStat>()
  for (const [id, rs] of byCard) {
    const starts = rs.map((r) => r.startMs).filter((s): s is number => s !== undefined)
    out.set(id, {
      ...tally(rs),
      lastSeen: Math.max(...rs.map((r) => r.at)),
      medianStartMs: median(starts),
      starts: starts.length,
    })
  }
  return out
}

/** Needed before a card can be flagged: enough history to mean something. */
export const FLAG_MIN_RESULTS = 2
export const FLAG_SHARE = 0.3

export const FLAG_LABEL: Record<CardFlag, string> = {
  'often-skipped': 'Often skipped',
  'often-marked': 'Often marked correct',
  'slow-start': 'Slow to start',
}

/**
 * Often skipped / often marked correct: at least 30% of 2+ drills. Slow to start: over 2+
 * recorded starts, the median start is later than the fast window.
 */
export function cardFlags(s: CardStat | undefined, fastMs: number): CardFlag[] {
  if (!s) return []
  const flags: CardFlag[] = []
  const enough = s.total >= FLAG_MIN_RESULTS
  if (enough && s.skipped / s.total >= FLAG_SHARE) flags.push('often-skipped')
  if (enough && s.manual / s.total >= FLAG_SHARE) flags.push('often-marked')
  if (s.starts >= FLAG_MIN_RESULTS && s.medianStartMs !== null && s.medianStartMs > fastMs)
    flags.push('slow-start')
  return flags
}

/**
 * Weakest first: drilled cards by correct % (lowest first), then cards never drilled;
 * ties go to the one seen least recently.
 */
export function weakestFirst(cards: readonly Card[], stats: Map<string, CardStat>): Card[] {
  const drilled = cards.filter((c) => stats.has(c.id))
  const never = cards.filter((c) => !stats.has(c.id))
  drilled.sort((a, b) => {
    const sa = stats.get(a.id)!
    const sb = stats.get(b.id)!
    return (sa.correctPct ?? 0) - (sb.correctPct ?? 0) || sa.lastSeen - sb.lastSeen
  })
  return [...drilled, ...never]
}

// ---- dates and ranges ----

/** Local date as YYYY-MM-DD. */
export function dayKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The day before (or `n` days before) a YYYY-MM-DD date. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return dayKey(new Date(y, m - 1, d + n).getTime())
}

export type Range = '7' | '30' | '90' | 'all'
export const RANGE_LABEL: Record<Range, string> = {
  '7': '7 days',
  '30': '30 days',
  '90': '90 days',
  all: 'All',
}

/** The first day in the range (today counts as one of its days), or null for all time. */
export function rangeStartDay(range: Range, now = Date.now()): string | null {
  return range === 'all' ? null : addDays(dayKey(now), -(Number(range) - 1))
}

export const inRange = (at: number, startDay: string | null) =>
  startDay === null || dayKey(at) >= startDay

// ---- charts ----

/** Set drills: correct % per day (only days with results). */
export function setProgress(
  results: readonly Result[],
  sessions: readonly Session[],
): { day: string; correctPct: number; total: number }[] {
  const setIds = new Set(sessions.filter((s) => !s.timedSeconds).map((s) => s.id))
  const byDay = new Map<string, Result[]>()
  for (const r of results) {
    if (!setIds.has(r.sessionId)) continue
    const k = dayKey(r.at)
    byDay.set(k, [...(byDay.get(k) ?? []), r])
  }
  return [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, rs]) => {
      const t = tally(rs)
      return { day, correctPct: t.correctPct ?? 0, total: t.total }
    })
}

/** Timed drills of one duration: correct answers per minute, per session. */
export function timedProgress(
  results: readonly Result[],
  sessions: readonly Session[],
  seconds: number,
): { at: number; perMinute: number; correct: number }[] {
  const correctBy = new Map<string, number>()
  for (const r of results) {
    if (r.outcome.startsWith('correct'))
      correctBy.set(r.sessionId, (correctBy.get(r.sessionId) ?? 0) + 1)
  }
  return sessions
    .filter((s) => s.timedSeconds === seconds)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((s) => {
      const correct = correctBy.get(s.id) ?? 0
      return { at: s.startedAt, correct, perMinute: correct / (seconds / 60) }
    })
}

/** The durations of the timed drills played, shortest first. */
export const timedDurations = (sessions: readonly Session[]) =>
  [...new Set(sessions.map((s) => s.timedSeconds).filter((s): s is number => !!s))].sort(
    (a, b) => a - b,
  )

/** Correct % per tag, over the results of cards with that tag. */
export function tagProgress(
  cards: readonly Card[],
  results: readonly Result[],
): { tag: string; tally: Tally }[] {
  const tagsOf = new Map(cards.map((c) => [c.id, c.tags]))
  const byTag = new Map<string, Result[]>()
  for (const r of results)
    for (const t of tagsOf.get(r.cardId) ?? []) byTag.set(t, [...(byTag.get(t) ?? []), r])
  return [...byTag]
    .map(([tag, rs]) => ({ tag, tally: tally(rs) }))
    .sort((a, b) => a.tag.localeCompare(b.tag))
}

// ---- study time ----

export type BucketTimes = Record<StudyBucket, number>
const none = (): BucketTimes => ({ drill: 0, learn: 0, passive: 0 })
export const activeMs = (t: BucketTimes) => t.drill + t.learn

export interface StudySummary {
  today: BucketTimes
  /** This calendar week, Monday to today. */
  week: BucketTimes
  /** Every day from `fromDay` to today (empty days included), oldest first. */
  days: ({ day: string } & BucketTimes)[]
  /** Days in a row with active study (Drill or Learn), up to today, or yesterday if today
   * has none yet. Passive alone doesn't count. */
  streak: number
}

export function studySummary(rows: readonly StudyTime[], fromDay: string, now = Date.now()) {
  const byDay = new Map<string, BucketTimes>()
  for (const r of rows) {
    const t = byDay.get(r.day) ?? none()
    t[r.bucket] += r.ms
    byDay.set(r.day, t)
  }
  const today = dayKey(now)
  const weekday = (new Date(now).getDay() + 6) % 7 // Monday = 0
  const monday = addDays(today, -weekday)
  const week = none()
  for (const [day, t] of byDay)
    if (day >= monday && day <= today)
      for (const b of ['drill', 'learn', 'passive'] as const) week[b] += t[b]

  const days: StudySummary['days'] = []
  for (let d = fromDay; d <= today; d = addDays(d, 1))
    days.push({ day: d, ...(byDay.get(d) ?? none()) })

  let streak = 0
  let d = activeMs(byDay.get(today) ?? none()) > 0 ? today : addDays(today, -1)
  while (activeMs(byDay.get(d) ?? none()) > 0) {
    streak++
    d = addDays(d, -1)
  }
  return { today: byDay.get(today) ?? none(), week, days, streak } satisfies StudySummary
}

/** 75 000 ms → "1 min", 3 725 000 → "1 h 2 min", 20 000 → "20 s". */
export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s} s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}
