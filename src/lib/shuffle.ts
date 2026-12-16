/** Small seeded PRNG (mulberry32): the same seed always gives the same order. */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A shuffled copy (Fisher–Yates). Stable for a given seed, so it can be derived in render. */
export function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items]
  const rand = rng(seed)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export const newSeed = () => Math.floor(Math.random() * 2 ** 32)

/** The same items with the one whose id is `firstId` moved to the front (if present). */
export function withFirst<T extends { id: string }>(items: T[], firstId?: string): T[] {
  const i = firstId ? items.findIndex((x) => x.id === firstId) : -1
  return i <= 0 ? items : [items[i], ...items.slice(0, i), ...items.slice(i + 1)]
}
