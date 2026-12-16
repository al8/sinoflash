/** "Also heard" chips under a dictated word: tap one to use it instead. */
export default function AlsoHeard({
  options,
  current,
  onPick,
}: {
  /** The dictated word and its alternatives (the order they're shown in). */
  options: string[]
  /** The word in use now; it isn't shown as a chip. */
  current: string
  onPick: (word: string) => void
}) {
  const others = options.filter((o) => o !== current)
  if (!others.length) return null
  return (
    <div className="also-heard" role="group" aria-label="Also heard">
      <span className="muted small">Also heard:</span>
      {others.map((o) => (
        <button key={o} type="button" className="chip hanzi" lang="zh" onClick={() => onPick(o)}>
          {o}
        </button>
      ))}
    </div>
  )
}
