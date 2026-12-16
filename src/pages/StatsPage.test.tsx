import 'fake-indexeddb/auto'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addCard } from '../db/cards'
import { db } from '../db/db'
import { addStudyTime } from '../db/stats'
import type { Outcome } from '../db/types'
import { speak } from '../speech/tts'
import StatsPage from './StatsPage'

vi.mock('../speech/tts', async (actual) => ({
  ...(await actual<typeof import('../speech/tts')>()),
  speak: vi.fn(() => Promise.resolve()),
}))

const renderPage = () =>
  render(
    <MemoryRouter>
      <StatsPage />
    </MemoryRouter>,
  )

let n = 0
async function drill(at: number, outcomes: [string, Outcome, number?][], timedSeconds?: number) {
  const sessionId = `s${n++}`
  await db.sessions.add({
    id: sessionId,
    startedAt: at,
    endedAt: at + 60_000,
    filter: {},
    timedSeconds,
    settings: { variant: 'zh-TW', tones: 'lenient', fastThresholdMs: 3000, script: 'both' },
    updatedAt: at,
  })
  for (const [i, [cardId, outcome, startMs]] of outcomes.entries())
    await db.results.add({
      id: `${sessionId}-${i}`,
      cardId,
      sessionId,
      outcome,
      timeMs: 2000,
      startMs,
      at: at + i * 1000,
      appVersion: 'test',
    })
  return sessionId
}

beforeEach(async () => {
  vi.mocked(speak).mockClear()
  await db.delete()
  await db.open()
})

describe('Stats page', () => {
  it('shows nothing-yet messages without data', async () => {
    renderPage()
    expect(await screen.findByText('No set drills in this range.')).toBeInTheDocument()
    expect(screen.getByText('No drills yet.')).toBeInTheDocument()
  })

  describe('with drills', () => {
    let hello: string
    let thanks: string
    beforeEach(async () => {
      hello = (
        await addCard({
          simplified: '你好',
          traditional: '你好',
          pinyin: 'nǐ hǎo',
          meaning: 'hello',
          tags: ['greet'],
        })
      ).id
      thanks = (
        await addCard({
          simplified: '谢谢',
          traditional: '謝謝',
          pinyin: 'xiè xie',
          meaning: 'thanks',
          tags: ['greet'],
        })
      ).id
      const now = Date.now()
      await drill(now - 2 * 86_400_000, [
        [hello, 'correct-fast', 800],
        [thanks, 'skip'],
      ])
      await drill(now - 3_600_000, [
        [hello, 'correct', 2000],
        [thanks, 'correct-manual', 4000],
      ])
      await drill(
        now - 60_000,
        [
          [hello, 'correct'],
          [thanks, 'correct'],
        ],
        30,
      )
      await addStudyTime('drill', 120_000)
      await addStudyTime('passive', 600_000)
    })

    it('Overview: headline, charts with table views, weakest cards, tags, study time', async () => {
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'All' }))
      const tiles = (await screen.findByText('Cards shown')).closest('.tiles')!
      expect(tiles).toHaveTextContent(/Cards shown6/)
      expect(tiles).toHaveTextContent(/Correct83%/) // 5 of 6
      expect(tiles).toHaveTextContent(/Fast17%/)
      expect(
        screen.getByRole('img', { name: /Set drills, correct % per drill/ }),
      ).toBeInTheDocument()
      expect(screen.getByRole('img', { name: /Timed 30 s drills/ })).toHaveAccessibleName(
        /4/, // 2 correct in 30 s = 4 a minute
      )
      // Only 谢谢 missed: it's the weakest card.
      const weakest = screen.getByRole('heading', { name: 'Weakest cards' }).parentElement!
      expect(within(weakest).getByText('thanks')).toBeInTheDocument()
      expect(within(weakest).queryByText('hello')).not.toBeInTheDocument()
      // 🔊 plays it without opening the card.
      fireEvent.click(within(weakest).getByRole('button', { name: 'Hear 谢谢' }))
      expect(vi.mocked(speak).mock.calls.map(([text]) => text)).toEqual(['謝謝']) // Taiwan reads the Traditional form
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      const byTag = screen.getByRole('heading', { name: 'By tag' }).parentElement!
      expect(within(byTag).getByText('greet')).toBeInTheDocument()
      // Active time is drill + learn; passive is kept apart.
      expect(screen.getAllByText('2 min').length).toBeGreaterThan(0)
      expect(screen.getAllByText(/Passive 10 min/).length).toBe(2)
      expect(screen.getByText('1 day')).toBeInTheDocument() // streak
      expect(screen.getByRole('img', { name: /Study time per day/ })).toBeInTheDocument()
    })

    it('Cards: sortable table; a row opens the card with its history', async () => {
      renderPage()
      fireEvent.click(await screen.findByRole('tab', { name: 'Cards' }))
      fireEvent.click(screen.getByRole('button', { name: 'All' }))
      const rows = () => screen.getAllByRole('row').slice(1)
      await waitFor(() => expect(rows()).toHaveLength(2))
      expect(within(rows()[0]).getByText('67%')).toBeInTheDocument() // weakest first
      fireEvent.click(screen.getByRole('button', { name: /Correct/ }))
      expect(within(rows()[0]).getByText('100%')).toBeInTheDocument()

      // 🔊 plays the card without opening it.
      fireEvent.click(screen.getByRole('button', { name: 'Hear 你好' }))
      expect(vi.mocked(speak).mock.calls.map(([text]) => text)).toEqual(['你好'])
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: '你好 details' }))
      const dialog = await screen.findByRole('dialog', { name: 'Card stats' })
      expect(within(dialog).getAllByRole('listitem')).toHaveLength(3)
      expect(within(dialog).getByText(/median start 1.4 s/)).toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('button', { name: /Edit/ }))
      expect(await screen.findByRole('dialog', { name: 'Edit word' })).toBeInTheDocument()
    })

    it('ranges from the last hour to all time; it opens on Today', async () => {
      await drill(Date.now() - 40 * 86_400_000, [[hello, 'skip']])
      renderPage()
      fireEvent.click(await screen.findByRole('tab', { name: 'Cards' }))
      expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true')
      // How many times 你好 was shown.
      const shown = () =>
        screen.getByRole('button', { name: '你好 details' }).closest('tr')!.cells[1].textContent
      for (const [range, n] of [
        ['1 h', '1'],
        ['3 h', '2'],
        ['3 days', '3'],
        ['All', '4'],
      ]) {
        fireEvent.click(screen.getByRole('button', { name: range }))
        await waitFor(() => expect(shown()).toBe(n))
      }
    })

    it('the card filter narrows Overview and Cards to the matching cards', async () => {
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'All' }))
      fireEvent.click(screen.getByRole('button', { name: /All cards/ }))
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
        target: { value: 'hello' },
      })
      await waitFor(() =>
        expect(screen.getByText('Cards shown').closest('.tiles')).toHaveTextContent(
          /Cards shown3.*Correct100%/,
        ),
      )
      expect(screen.getByText(/Study time isn’t per card/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('tab', { name: 'Cards' }))
      await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2))
      expect(screen.getByRole('button', { name: '你好 details' })).toBeInTheDocument()
      // Sessions show whole drills: no card filter there.
      fireEvent.click(screen.getByRole('tab', { name: 'Sessions' }))
      expect(screen.queryByRole('button', { name: /hello/ })).not.toBeInTheDocument()
      expect(await screen.findAllByRole('listitem')).toHaveLength(3)
    })

    it('short ranges chart study time in minutes', async () => {
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: '1 h' }))
      expect(await screen.findByRole('img', { name: /Study time per 5 min/ })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '7 days' }))
      expect(screen.getByRole('img', { name: /Study time per day/ })).toBeInTheDocument()
    })

    it('Sessions: newest first; open one for its summary; delete after confirming', async () => {
      renderPage()
      fireEvent.click(await screen.findByRole('tab', { name: 'Sessions' }))
      const items = await screen.findAllByRole('listitem')
      expect(items).toHaveLength(3)
      expect(items[0]).toHaveTextContent(/Timed 30 s.*2 correct in 30 s/)
      expect(items[2]).toHaveTextContent(/1\/2 correct/)

      fireEvent.click(within(items[2]).getByRole('button'))
      expect(await screen.findByRole('heading', { name: /^Set ·/ })).toBeInTheDocument()
      expect(screen.getByText('↷ Skipped')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Try again/ })).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /Delete session/ }))
      expect(screen.getByText(/its 2 results\? This can’t be undone/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
      await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2))
      expect(await db.results.count()).toBe(4)
    })
  })
})
