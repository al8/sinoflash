// The card filter's state as the 🔍 controls edit it (deck, search, tags, result flags).
import type { CardFlag } from '../db/types.ts'

export interface CardFilterState {
  /** One deck's words (absent = all cards). */
  deckId?: string
  text: string
  tags: string[]
  flags: CardFlag[]
}

export const NO_FILTER: CardFilterState = { text: '', tags: [], flags: [] }

export const isFiltering = (f: CardFilterState) =>
  !!f.deckId || f.text.trim() !== '' || f.tags.length > 0 || f.flags.length > 0

/** A dependency key for queries that use the filter. */
export const filterKey = (f: CardFilterState) =>
  [f.deckId ?? '', f.text, f.tags.join('|'), f.flags.join('|')].join('\n')
