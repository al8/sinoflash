import 'fake-indexeddb/auto'
import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db/db'
import { useRecentActivity, useStudyTime } from './useStudyTime'

vi.mock('../db/stats.ts', () => ({ addStudyTime: vi.fn(() => Promise.resolve()) }))
const { addStudyTime } = await import('../db/stats.ts')
/** Moves the clock on a second at a time, letting React run effects as it would live. */
const wait = (ms: number) => {
  for (let t = 0; t < ms; t += 1000) act(() => void vi.advanceTimersByTime(Math.min(1000, ms - t)))
}
const added = () =>
  vi.mocked(addStudyTime).mock.calls.reduce<Record<string, number>>((t, [b, ms]) => {
    t[b] = (t[b] ?? 0) + ms
    return t
  }, {})

function Learn({ playing }: { playing: boolean }) {
  const activity = useRecentActivity()
  useStudyTime('passive', playing)
  useStudyTime('learn', !playing && activity.active)
  return null
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(addStudyTime).mockClear()
})
afterEach(() => vi.useRealTimers())

describe('study time', () => {
  it('counts learn time only within 5 s of activity, and passive time separately', () => {
    const view = render(<Learn playing={false} />)
    wait(20_000) // idle after 5 s
    expect(added()).toEqual({ learn: 5000 })

    fireEvent.keyDown(window, { key: 'a' }) // active again
    wait(2000)
    fireEvent.pointerDown(window)
    wait(20_000)
    expect(added()).toEqual({ learn: 12_000 })

    view.rerender(<Learn playing />)
    wait(30_000) // passive the whole time, no activity needed
    view.unmount()
    expect(added()).toEqual({ learn: 12_000, passive: 30_000 })
  })

  it('stops while the page is hidden', () => {
    function Drill() {
      useStudyTime('drill', true)
      return null
    }
    const view = render(<Drill />)
    wait(3000)
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    fireEvent(document, new Event('visibilitychange'))
    wait(60_000)
    hidden.mockRestore()
    fireEvent(document, new Event('visibilitychange'))
    wait(2000)
    view.unmount()
    expect(added()).toEqual({ drill: 5000 })
    void db // keeps fake-indexeddb set up for imports
  })
})
