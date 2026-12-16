import 'fake-indexeddb/auto'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeAll, describe, expect, it } from 'vitest'
import App from './App'

beforeAll(() => {
  // jsdom has no matchMedia; the speech test page uses it to detect installed-app mode.
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList
})

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )

describe('App shell', () => {
  it('redirects / to the Drill page', () => {
    renderAt('/')
    expect(screen.getByRole('heading', { name: 'Drill' })).toBeInTheDocument()
  })

  it.each(['Learn', 'Library', 'Stats', 'Settings'])('renders the %s page', (name) => {
    renderAt(`/${name.toLowerCase()}`)
    expect(screen.getByRole('heading', { name })).toBeInTheDocument()
  })

  it('links to the speech test from Settings, not the main navigation', () => {
    renderAt('/settings')
    expect(screen.getByRole('link', { name: 'Speech test' })).toHaveAttribute(
      'href',
      '/settings/speech-test',
    )
    expect(screen.getByRole('navigation')).not.toHaveTextContent('Speech test')
  })

  it('shows the version and dictionary attribution under Settings → About', () => {
    renderAt('/settings')
    expect(screen.getByText(/SinoFlash \d+\.\d+\.\d+/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'CC-CEDICT' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' })).toBeInTheDocument()
  })

  it('renders the speech test page and reports missing speech support in jsdom', () => {
    renderAt('/speech-test') // old address redirects to /settings/speech-test
    expect(screen.getByRole('heading', { name: 'Speech test' })).toBeInTheDocument()
    const row = screen.getByText('SpeechRecognition', { selector: 'th' }).closest('tr')!
    expect(row).toHaveTextContent('NOT SUPPORTED')
    expect(screen.getByRole('button', { name: /Listen/ })).toBeDisabled()
  })
})
