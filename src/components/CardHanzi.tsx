import { Fragment } from 'react'
import type { Card, Settings } from '../db/types.ts'

const isHan = (ch: string) => /\p{Script=Han}/u.test(ch)

/** One script form, with the characters at `matched` positions (Han characters only) marked. */
function Form({ text, matched }: { text: string; matched?: boolean[] }) {
  if (!matched) return <>{text}</>
  let han = 0
  return (
    <>
      {[...text].map((ch, i) => {
        const right = isHan(ch) && matched[han++]
        return right ? (
          <span key={i} className="char-right">
            {ch}
          </span>
        ) : (
          ch
        )
      })}
    </>
  )
}

/**
 * The card's hanzi for the script setting ("Both" shows 简 / 繁, or one form if identical).
 * `matched` highlights the characters said right (green, bold); the rest stay unchanged.
 */
export default function CardHanzi({
  card,
  script,
  matched,
  className = 'hanzi',
}: {
  card: Pick<Card, 'simplified' | 'traditional'>
  script: Settings['script']
  matched?: boolean[]
  className?: string
}) {
  const forms =
    script === 'simplified'
      ? [card.simplified]
      : script === 'traditional' || card.simplified === card.traditional
        ? [script === 'traditional' ? card.traditional : card.simplified]
        : [card.simplified, card.traditional]
  return (
    <span className={className} lang="zh">
      {forms.map((f, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="script-sep"> / </span>}
          <span className="form">
            <Form text={f} matched={matched} />
          </span>
        </Fragment>
      ))}
    </span>
  )
}
