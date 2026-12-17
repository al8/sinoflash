/** Tag chips with counts; selecting several narrows to cards with all of them. */
export default function TagFilter({
  counts,
  selected,
  onChange,
  children,
}: {
  counts: Map<string, number> | undefined
  selected: string[]
  onChange: (tags: string[]) => void
  /** Shown at the end of the row (e.g. Library's Manage tags…). */
  children?: React.ReactNode
}) {
  const names = [...(counts?.keys() ?? [])]
  if (names.length === 0) return null
  const toggle = (t: string) =>
    onChange(selected.includes(t) ? selected.filter((x) => x !== t) : [...selected, t])
  return (
    <div className="tag-filter" aria-label="Filter by tag">
      {names.map((t) => (
        <button
          key={t}
          className={`chip toggle ${selected.includes(t) ? 'on' : ''}`}
          aria-pressed={selected.includes(t)}
          onClick={() => toggle(t)}
        >
          {t} <span className="count">{counts?.get(t)}</span>
        </button>
      ))}
      {selected.length > 0 && (
        <button className="link-button small" onClick={() => onChange([])}>
          Clear
        </button>
      )}
      {children}
    </div>
  )
}
