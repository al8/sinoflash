import 'fake-indexeddb/auto'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db/db'
import { createDeck, listSharedDecks, shareDeck } from '../db/decks'
import SharedDeckPage from './SharedDeckPage'

let shared: unknown
const TOKEN = 'abcdefghijklmnopqrstuv'

beforeEach(async () => {
  await db.delete()
  await db.open()
  shared = {
    id: 'd1',
    name: 'Tea words',
    cards: [
      { id: 'c1', simplified: '茶', traditional: '茶', pinyin: 'chá', meaning: 'tea', tags: [] },
    ],
  }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      const body = url.endsWith('/token/anonymous') ? { token: 'anon' } : shared
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))
    }),
  )
})
afterEach(() => vi.unstubAllGlobals())

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname + l.search}</p>
}
const renderPage = (token = TOKEN) =>
  render(
    <MemoryRouter initialEntries={[`/d/${token}`]}>
      <Routes>
        <Route path="/d/:token" element={<SharedDeckPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )

describe('a shared deck’s page', () => {
  it('shows the deck and starts Learn or Drill on it', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Tea words' })).toBeInTheDocument()
    expect(screen.getByText('1 word')).toBeInTheDocument()
    expect(screen.getByText('tea')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Drill' }))
    expect(screen.getByTestId('where')).toHaveTextContent(`/drill?deck=shared%3A${TOKEN}`)
  })

  it('copies it into your library', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Copy to my library' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Copied to your library as the deck Tea words: 1 word added.',
    )
    expect(await db.cards.count()).toBe(1)
  })

  it('says when a link is no longer shared', async () => {
    shared = null
    renderPage()
    expect(await screen.findByText(/isn't shared any more/)).toBeInTheDocument()
  })

  it('knows your own deck', async () => {
    const deck = await createDeck('Mine')
    const token = await shareDeck(deck.id)
    shared = { id: deck.id, name: 'Mine', cards: [] }
    renderPage(token)
    expect(await screen.findByText(/this is your deck/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy to my library' })).toBeNull()
    // Not listed under Shared with me: it's already one of your decks.
    expect(await listSharedDecks()).toEqual([])
  })
})
