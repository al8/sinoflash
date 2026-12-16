// Study time: adds up the time a condition holds while the page is on screen, saving it in
// one bucket (drill, learn or passive) every few seconds and when it stops.
import { useCallback, useEffect, useRef, useState } from 'react'
import { addStudyTime } from '../db/stats.ts'
import type { StudyBucket } from '../db/types.ts'

/** How often running time is saved, so a closed tab loses little. */
export const STUDY_FLUSH_MS = 10_000
/** Learn counts as active study for this long after the last tap, key, mouse move or speech. */
export const ACTIVITY_WINDOW_MS = 5_000

export function useStudyTime(bucket: StudyBucket, counting: boolean) {
  useEffect(() => {
    if (!counting) return
    const visible = () => document.visibilityState !== 'hidden'
    let since: number | null = visible() ? Date.now() : null
    const flush = () => {
      if (since === null) return
      const now = Date.now()
      // A failed write loses a few seconds of study time; never worth an error.
      addStudyTime(bucket, now - since, now).catch(() => {})
      since = now
    }
    const onVisibility = () => {
      if (visible()) since ??= Date.now()
      else {
        flush()
        since = null
      }
    }
    const timer = setInterval(flush, STUDY_FLUSH_MS)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flush)
    return () => {
      flush()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
    }
  }, [bucket, counting])
}

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'mousemove', 'touchstart', 'wheel'] as const

/**
 * Whether there was activity (tap, key, mouse movement, scroll, or a `ping()`, such as the mic
 * hearing speech) within the last `windowMs`.
 */
export function useRecentActivity(windowMs = ACTIVITY_WINDOW_MS) {
  const [active, setActive] = useState(true) // opening the page counts
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const ping = useCallback(() => {
    setActive(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setActive(false), windowMs)
  }, [windowMs])
  useEffect(() => {
    timer.current = setTimeout(() => setActive(false), windowMs)
    for (const e of ACTIVITY_EVENTS) window.addEventListener(e, ping, { passive: true })
    return () => {
      clearTimeout(timer.current)
      for (const e of ACTIVITY_EVENTS) window.removeEventListener(e, ping)
    }
  }, [ping, windowMs])
  return { active, ping }
}
