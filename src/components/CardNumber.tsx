// A card's number in the library, editable in place: type a new number and the card
// moves to that spot (the cards from there on move down one).
import { useState } from 'react'
import { moveCard } from '../db/cards.ts'
import type { Card } from '../db/types.ts'

interface Props {
  card: Card
  number: number | undefined
  total: number
}

export default function CardNumber({ card, number, total }: Props) {
  const [draft, setDraft] = useState<string | null>(null) // null: not editing

  if (number === undefined) return <span className="card-number" />

  const commit = () => {
    const to = Number(draft)
    setDraft(null)
    if (draft?.trim() && Number.isFinite(to) && to !== number) void moveCard(card.id, to)
  }

  return draft === null ? (
    <button
      className="card-number"
      title="Change the card's number"
      aria-label={`Card number ${number}. Change`}
      onClick={(e) => {
        e.stopPropagation() // not the row's edit panel
        setDraft(String(number))
      }}
    >
      {number}
    </button>
  ) : (
    <input
      className="card-number"
      type="number"
      inputMode="numeric"
      min={1}
      max={total}
      aria-label={`New number for ${card.simplified}`}
      value={draft}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation() // Enter/Space mustn't open the row's edit panel
        if (e.key === 'Enter') commit()
        else if (e.key === 'Escape') setDraft(null)
      }}
      onBlur={commit}
    />
  )
}
