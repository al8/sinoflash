import 'fake-indexeddb/auto'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/db.ts'
import { getSettings, updateSettings } from '../db/settings.ts'
import { THEME_KEY, applyTheme, nextTheme } from '../lib/theme.ts'
import ThemeToggle from './ThemeToggle.tsx'

beforeEach(async () => {
  await db.settings.clear()
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

describe('theme', () => {
  it('cycles System → Light → Dark → System', () => {
    expect(nextTheme('system')).toBe('light')
    expect(nextTheme('light')).toBe('dark')
    expect(nextTheme('dark')).toBe('system')
  })

  it('applyTheme sets data-theme and remembers it; System clears it', () => {
    applyTheme('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
    applyTheme('system')
    expect(document.documentElement.dataset.theme).toBeUndefined()
    expect(localStorage.getItem(THEME_KEY)).toBe('system')
  })

  it('the top-bar toggle cycles and saves the setting', async () => {
    render(<ThemeToggle />)
    const button = await screen.findByRole('button', { name: /Theme: System/ })
    fireEvent.click(button)
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'))
    expect((await getSettings()).theme).toBe('light')
    fireEvent.click(await screen.findByRole('button', { name: /Theme: Light/ }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'))
    fireEvent.click(await screen.findByRole('button', { name: /Theme: Dark/ }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBeUndefined())
  })

  it('applies a theme changed elsewhere (Settings)', async () => {
    render(<ThemeToggle />)
    await updateSettings({ theme: 'dark' })
    await screen.findByRole('button', { name: /Theme: Dark/ }, { timeout: 3000 })
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'))
  })
})
