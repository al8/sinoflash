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

/** Local midnight at the start of a YYYY-MM-DD date. */
export const dayStart = (day: string) => new Date(`${day}T00:00`).getTime()

const MINUTE = 60_000
const HOUR = 60 * MINUTE

export type Range = '1h' | '3h' | 'today' | '3d' | '7d' | 'all'
export const RANGE_LABEL: Record<Range, string> = {
  '1h': '1 h',
  '3h': '3 h',
  today: 'Today',
  '3d': '3 days',
  '7d': '7 days',
  all: 'All',
}

/** When the range starts (ms), or null for all time. Hours are rolling; days are calendar days,
 * today counting as one. */
export function rangeStart(range: Range, now: number): number | null {
  const today = dayKey(now)
  switch (range) {
    case '1h':
      return now - HOUR
    case '3h':
      return now - 3 * HOUR
    case 'today':
      return dayStart(today)
    case '3d':
      return dayStart(addDays(today, -2))
    case '7d':
      return dayStart(addDays(today, -6))
    case 'all':
      return null
  }
}

export const inRange = (at: number, start: number | null) => start === null || at >= start

/** The study-time chart's bar width for a range: minutes for short ranges, null = per day. */
export function studyBinMs(range: Range): number | null {
  return range === '1h'
    ? 5 * MINUTE
    : range === '3h'
      ? 15 * MINUTE
      : range === 'today'
        ? HOUR
        : null
}

// ---- charts ----

/** Set drills: correct % per session (sessions with results only), oldest first. */
export function setProgress(
  results: readonly Result[],
  sessions: readonly Session[],
): { at: number; correctPct: number; total: number }[] {
  const bySession = new Map<string, Result[]>()
  for (const r of results) bySession.set(r.sessionId, [...(bySession.get(r.sessionId) ?? []), r])
  return sessions
    .filter((s) => !s.timedSeconds && bySession.has(s.id))
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((s) => {
      const t = tally(bySession.get(s.id)!)
      return { at: s.startedAt, correctPct: t.correctPct ?? 0, total: t.total }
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

/** Study time is stored in slots this long (so short ranges can chart it). */
export const STUDY_SLOT_MS = 5 * MINUTE
export const slotStart = (ms: number) => Math.floor(ms / STUDY_SLOT_MS) * STUDY_SLOT_MS

/** Study time in bars `binMs` wide (a multiple of the slot) from `from` to `now`, oldest first. */
export function studyBins(
  rows: readonly StudyTime[],
  from: number,
  now: number,
  binMs: number,
): ({ start: number } & BucketTimes)[] {
  const first = Math.floor(from / binMs) * binMs
  const bins: ({ start: number } & BucketTimes)[] = []
  for (let t = first; t <= now; t += binMs) bins.push({ start: t, ...none() })
  for (const r of rows) {
    const i = Math.floor((r.start - first) / binMs)
    if (i >= 0 && i < bins.length) bins[i][r.bucket] += r.ms
  }
  return bins
}

/** 75 000 ms → "1 min", 3 725 000 → "1 h 2 min", 20 000 → "20 s". */
export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s} s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}
