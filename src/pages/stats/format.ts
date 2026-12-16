// Date and number formatting shared by the Stats tabs.
export const shortDay = (day: string) =>
  new Date(`${day}T00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const shortDate = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const dateTime = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

/** A percentage, or a dash when there's nothing to divide. */
export const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v)}%`)

export const share = (part: number, total: number) => (total ? (part / total) * 100 : null)

export const seconds = (ms: number | null | undefined) =>
  ms === null || ms === undefined ? '–' : `${(ms / 1000).toFixed(1)} s`

export const timeOfDay = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** A time today ("4:31 PM"), or with its date on another day ("Dec 6, 4:31 PM"). */
export const when = (ms: number, now: number) =>
  new Date(ms).toDateString() === new Date(now).toDateString() ? timeOfDay(ms) : dateTime(ms)
