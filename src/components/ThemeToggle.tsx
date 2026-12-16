import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { getSettings, updateSettings } from '../db/settings.ts'
import type { Theme } from '../db/types.ts'
import { THEME_LABEL, applyTheme, nextTheme } from '../lib/theme.ts'

const ICON: Record<Theme, string> = {
  system: '◐',
  light: '☀︎',
  dark: '☾︎',
}

/** Top-bar button: cycles System → Light → Dark, and applies the saved theme to the page. */
export default function ThemeToggle() {
  // Undefined until loaded, so the default never overrides the theme index.html already applied.
  const theme = useLiveQuery(async () => (await getSettings()).theme)

  useEffect(() => {
    if (theme) applyTheme(theme)
  }, [theme])

  const current = theme ?? 'system'
  const next = nextTheme(current)
  const label = `Theme: ${THEME_LABEL[current]}. Switch to ${THEME_LABEL[next]}`
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => void updateSettings({ theme: next })}
    >
      <span aria-hidden="true">{ICON[current]}</span>
    </button>
  )
}
