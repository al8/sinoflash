import { describe, expect, it } from 'vitest'
import { shuffled } from './shuffle'

describe('shuffled', () => {
  const items = Array.from({ length: 20 }, (_, i) => i)
  it('keeps every item, and is stable for a seed', () => {
    const a = shuffled(items, 42)
    expect([...a].sort((x, y) => x - y)).toEqual(items)
    expect(shuffled(items, 42)).toEqual(a)
    expect(shuffled(items, 43)).not.toEqual(a)
    expect(items[0]).toBe(0) // input untouched
  })
})
