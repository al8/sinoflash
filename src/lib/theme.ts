import type { Theme } from '../db/types.ts'

/** localStorage copy of the theme, read by the inline script in index.html before first paint. */
export const THEME_KEY = 'sinoflash.theme'

export const THEMES: Theme[] = ['system', 'light', 'dark']

export const THEME_LABEL: Record<Theme, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
}

/** Page background per mode, for the browser/OS chrome colour (theme-color). */
const BG = { light: '#fffaf5', dark: '#171412' }

/** The toggle's order: System → Light → Dark → System. */
export function nextTheme(theme: Theme): Theme {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]
}

/** Apply a theme to the page: data-theme on <html> drives CSS color-scheme. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  if (theme === 'system') delete root.dataset.theme
  else root.dataset.theme = theme
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Private mode or storage blocked: the setting still applies; only the first paint may flash.
  }
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute('content', theme === 'system' ? 'light dark' : theme)
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const mode =
      theme === 'system' ? (meta.getAttribute('media')?.includes('dark') ? 'dark' : 'light') : theme
    meta.setAttribute('content', BG[mode])
  }
}
