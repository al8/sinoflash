import { useId, useState } from 'react'

interface Props {
  tags: string[]
  onChange: (tags: string[]) => void
  /** Existing tags to suggest. */
  suggestions?: string[]
  placeholder?: string
}

/** Tag chips: type and press Enter or comma to add; × removes. */
export default function TagInput({
  tags,
  onChange,
  suggestions = [],
  placeholder = 'Add tag…',
}: Props) {
  const [text, setText] = useState('')
  const listId = useId()
  const add = (raw: string) => {
    const t = raw.trim().toLowerCase().replace(/\s+/g, '-')
    if (t && !tags.includes(t)) onChange([...tags, t])
    setText('')
  }
  return (
    <div className="tag-input">
      {tags.map((t) => (
        <span key={t} className="chip">
          {t}
          <button
            type="button"
            aria-label={`Remove tag ${t}`}
            onClick={() => onChange(tags.filter((x) => x !== t))}
          >
            ×
          </button>
        </span>
      ))}
      <input
        value={text}
        list={listId}
        placeholder={placeholder}
        aria-label="Add tag"
        onChange={(e) => {
          const v = e.target.value
          if (/[,，;；]$/.test(v)) add(v.slice(0, -1))
          else setText(v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add(text)
          } else if (e.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1))
        }}
        onBlur={() => text && add(text)}
      />
      <datalist id={listId}>
        {suggestions
          .filter((s) => !tags.includes(s))
          .map((s) => (
            <option key={s} value={s} />
          ))}
      </datalist>
    </div>
  )
}
