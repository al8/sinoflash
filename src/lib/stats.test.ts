import { describe, expect, it } from 'vitest'
import type { Card, Outcome, Result, Session, StudyTime } from '../db/types'
import {
  addDays,
  cardFlags,
  dayKey,
  formatDuration,
  median,
  rangeStart,
  studyBins,
  setProgress,
  statsByCard,
  studySummary,
  tagProgress,
  timedDurations,
  timedProgress,
  weakestFirst,
} from './stats'

const day = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00`).getTime()
let n = 0
const res = (
  cardId: string,
  outcome: Outcome,
  at: number,
  extra: Partial<Result> = {},
): Result => ({
  id: String(n++),
  cardId,
  sessionId: 's1',
  outcome,
  timeMs: 1000,
  at,
  appVersion: 'test',
  ...extra,
})
const card = (id: string, tags: string[] = []) => ({ id, tags }) as Card

describe('stats', () => {
  it('median', () => {
    expect(median([])).toBeNull()
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
  })

  it('per-card stats: tally, last seen, median start', () => {
    const s = statsByCard([
      res('a', 'correct-fast', 10, { startMs: 1000 }),
      res('a', 'skip', 30),
      res('a', 'correct', 20, { startMs: 3000 }),
    ]).get('a')!
    expect(s).toMatchObject({ total: 3, correct: 2, skipped: 1, fast: 1, lastSeen: 30 })
    expect(s.medianStartMs).toBe(2000)
    expect(s.starts).toBe(2)
  })

  it('flags need 2+ drills: often skipped, often marked correct, slow to start', () => {
    const flags = (rs: Result[]) => cardFlags(statsByCard(rs).get('a'), 3000)
    expect(flags([res('a', 'skip', 1)])).toEqual([]) // one drill isn't enough
    expect(flags([res('a', 'skip', 1), res('a', 'correct', 2), res('a', 'correct', 3)])).toEqual([
      'often-skipped', // 1 of 3 ≥ 30%
    ])
    expect(flags([res('a', 'correct-manual', 1), res('a', 'correct', 2)])).toEqual(['often-marked'])
    const slow = [
      res('a', 'correct', 1, { startMs: 3500 }),
      res('a', 'correct', 2, { startMs: 4000 }),
    ]
    expect(flags(slow)).toEqual(['slow-start'])
    expect(cardFlags(statsByCard(slow).get('a'), 5000)).toEqual([]) // within a longer window
    expect(flags([res('a', 'correct', 1, { startMs: 9000 }), res('a', 'correct', 2)])).toEqual([]) // 1 start
  })

  it('weakest first: lowest correct %, ties least recently seen, then never drilled', () => {
    const stats = statsByCard([
      res('good', 'correct', 5),
      res('bad', 'skip', 5),
      res('bad-old', 'skip', 1),
      res('half', 'correct', 5),
      res('half', 'skip', 6),
    ])
    const order = weakestFirst(
      [card('new'), card('good'), card('half'), card('bad'), card('bad-old')],
      stats,
    )
    expect(order.map((c) => c.id)).toEqual(['bad-old', 'bad', 'half', 'good', 'new'])
  })

  it('days and ranges', () => {
    expect(dayKey(day('2026-03-09', 23))).toBe('2026-03-09')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    const now = day('2026-03-09', 15)
    expect(rangeStart('1h', now)).toBe(now - 3_600_000)
    expect(rangeStart('3h', now)).toBe(now - 3 * 3_600_000)
    expect(rangeStart('today', now)).toBe(day('2026-03-09', 0))
    expect(rangeStart('3d', now)).toBe(day('2026-03-07', 0))
    expect(rangeStart('7d', now)).toBe(day('2026-03-03', 0))
    expect(rangeStart('all', now)).toBeNull()
  })

  it('set progress per day, timed progress per session of one duration', () => {
    const sessions = [
      { id: 'set', startedAt: day('2026-03-01') },
      { id: 't60', startedAt: day('2026-03-02'), timedSeconds: 60 },
      { id: 't30', startedAt: day('2026-03-03'), timedSeconds: 30 },
    ] as Session[]
    const results = [
      res('a', 'correct', day('2026-03-01'), { sessionId: 'set' }),
      res('b', 'skip', day('2026-03-01'), { sessionId: 'set' }),
      res('a', 'correct', day('2026-03-02'), { sessionId: 't60' }),
      res('b', 'correct-fast', day('2026-03-02'), { sessionId: 't60' }),
      res('a', 'correct', day('2026-03-03'), { sessionId: 't30' }),
    ]
    expect(setProgress(results, sessions)).toEqual([
      { at: day('2026-03-01'), correctPct: 50, total: 2 }, // per drill
    ])
    expect(timedProgress(results, sessions, 60)).toEqual([
      { at: day('2026-03-02'), correct: 2, perMinute: 2 },
    ])
    expect(timedProgress(results, sessions, 30)[0].perMinute).toBe(2)
    expect(timedDurations(sessions)).toEqual([30, 60])
  })

  it('per-tag correct %', () => {
    const tags = tagProgress(
      [card('a', ['hsk1']), card('b', ['hsk1', 'food'])],
      [res('a', 'correct', 1), res('b', 'skip', 2)],
    )
    expect(tags.map((t) => [t.tag, t.tally.correctPct])).toEqual([
      ['food', 0],
      ['hsk1', 50],
    ])
  })

  it('study time: today, this week (from Monday), every day, active streak', () => {
    const row = (d: string, bucket: StudyTime['bucket'], ms: number): StudyTime => ({
      id: `${d}|${bucket}`,
      start: day(d, 0),
      day: d,
      bucket,
      ms,
    })
    // 2026-03-11 is a Wednesday.
    const now = day('2026-03-11')
    const s = studySummary(
      [
        row('2026-03-08', 'drill', 1000), // Sunday: last week
        row('2026-03-09', 'learn', 2000),
        row('2026-03-10', 'drill', 3000),
        row('2026-03-10', 'passive', 9000),
        row('2026-03-11', 'passive', 5000), // passive only today
      ],
      '2026-03-08',
      now,
    )
    expect(s.today).toEqual({ drill: 0, learn: 0, passive: 5000 })
    expect(s.week).toEqual({ drill: 3000, learn: 2000, passive: 14000 })
    expect(s.days.map((d) => d.day)).toEqual([
      '2026-03-08',
      '2026-03-09',
      '2026-03-10',
      '2026-03-11',
    ])
    // Today has only passive, so the streak counts back from yesterday: 10th, 9th, 8th.
    expect(s.streak).toBe(3)
  })

  it('study time in bins for short ranges', () => {
    const at = (h: number, m: number) => new Date(2026, 2, 9, h, m).getTime()
    const slot = (h: number, m: number, bucket: StudyTime['bucket'], ms: number): StudyTime => ({
      id: `${at(h, m)}|${bucket}`,
      start: at(h, m),
      day: '2026-03-09',
      bucket,
      ms,
    })
    const bins = studyBins(
      [
        slot(9, 0, 'drill', 1000),
        slot(9, 10, 'learn', 2000),
        slot(9, 20, 'drill', 500),
        slot(8, 0, 'drill', 9),
      ],
      at(9, 5), // from 9:05 → the bar starting 9:00
      at(9, 25),
      15 * 60_000,
    )
    expect(bins.map((b) => [b.start, b.drill, b.learn])).toEqual([
      [at(9, 0), 1000, 2000],
      [at(9, 15), 500, 0],
    ])
  })

  it('formats durations', () => {
    expect(formatDuration(20_000)).toBe('20 s')
    expect(formatDuration(75_000)).toBe('1 min')
    expect(formatDuration(3_725_000)).toBe('1 h 2 min')
  })
})
