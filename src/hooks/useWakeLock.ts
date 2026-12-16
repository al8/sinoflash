import { useEffect } from 'react'

/**
 * Keep the screen on while `active` (Screen Wake Lock API, where supported).
 * The browser drops the lock when the tab is hidden, so it's requested again on return.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let live = true
    const acquire = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (live) lock = l
          else void l.release()
        })
        .catch(() => {}) // e.g. battery saver: just don't keep the screen on
    }
    acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release()
    }
  }, [active])
}
