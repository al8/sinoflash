import 'fake-indexeddb/auto'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { addCard } from '../db/cards'
import { db } from '../db/db'
import { updateSettings } from '../db/settings'
import LearnPage from './LearnPage'

const renderPage = () =>
  render(
    <MemoryRouter>
      <LearnPage />
    </MemoryRouter>,
  )

const card = (
  simplified: string,
  traditional: string,
  pinyin: string,
  meaning: string,
  tags: string[] = [],
) => addCard({ simplified, traditional, pinyin, meaning, notes: '', tags })

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('Learn page', () => {
  it('points to the Library when there are no words', async () => {
    renderPage()
    expect(await screen.findByText('No words yet.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Library' })).toHaveAttribute('href', '/library')
  })

  describe('with words', () => {
    beforeEach(async () => {
      await updateSettings({ script: 'traditional' })
      await card('你好', '你好', 'nǐ hǎo', 'hello', ['greetings'])
      await new Promise((r) => setTimeout(r, 2)) // distinct updatedAt for ordering
      await card('谢谢', '謝謝', 'xiè xie', 'thank you', ['greetings'])
      await new Promise((r) => setTimeout(r, 2))
      await card('垃圾', '垃圾', 'lā jī', 'garbage')
    })

    it('shows the hanzi first, in the order added; tap reveals pinyin and meaning', async () => {
      renderPage()
      expect(await screen.findByText('你好')).toBeInTheDocument()
      expect(screen.getByText('1 of 3')).toBeInTheDocument()
      expect(screen.queryByText('nǐ hǎo')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Show pinyin and meaning' }))
      expect(screen.getByText('nǐ hǎo')).toBeInTheDocument()
      expect(screen.getByText('hello')).toBeInTheDocument()
    })

    it('moves with the buttons and arrow keys, hiding the answer again', async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.click(screen.getByRole('button', { name: 'Show pinyin and meaning' }))
      fireEvent.click(screen.getByRole('button', { name: 'Next card' }))
      expect(screen.getByText('謝謝')).toBeInTheDocument()
      expect(screen.queryByText('thank you')).not.toBeInTheDocument()
      fireEvent.keyDown(document.body, { key: 'ArrowRight' })
      expect(screen.getByText('3 of 3')).toBeInTheDocument()
      fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
      expect(screen.getByText('2 of 3')).toBeInTheDocument()
      fireEvent.keyDown(document.body, { key: 'Enter' })
      expect(screen.getByText('thank you')).toBeInTheDocument()
    })

    it('Next shows the answer first, then moves on; → moves on at once', async () => {
      renderPage()
      await screen.findByText('你好')
      expect(screen.queryByRole('button', { name: 'Next card' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Show answer' }))
      expect(screen.getByText('1 of 3')).toBeInTheDocument()
      expect(screen.getByText('hello')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Next card' }))
      expect(screen.getByText('2 of 3')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Show answer' })).toBeInTheDocument()
      fireEvent.keyDown(document.body, { key: 'ArrowRight' })
      expect(screen.getByText('3 of 3')).toBeInTheDocument()
    })

    it('once shown, the answer stays shown on that card', async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.click(screen.getByRole('button', { name: 'Show pinyin and meaning' }))
      fireEvent.click(screen.getByText('hello')) // tapping the card again
      fireEvent.keyDown(document.body, { key: 'Enter' })
      expect(screen.getByText('hello')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Next card' }))
      expect(screen.getByText('2 of 3')).toBeInTheDocument()
    })

    it('is always Next during passive learning', async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.click(screen.getByRole('button', { name: 'Passive learning' }))
      fireEvent.click(screen.getByRole('button', { name: 'Next card' }))
      expect(screen.getByText('2 of 3')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Stop passive learning' }))
    })

    it('wraps round: previous from the first card goes to the last, and back', async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.click(screen.getByRole('button', { name: 'Previous card' }))
      expect(screen.getByText('3 of 3')).toBeInTheDocument()
      expect(screen.getByText('垃圾')).toBeInTheDocument()
      fireEvent.keyDown(document.body, { key: 'ArrowRight' })
      expect(screen.getByText('1 of 3')).toBeInTheDocument()
    })

    it('Space plays the word, which shows the pinyin and meaning', async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.keyDown(document.body, { key: ' ' })
      expect(await screen.findByText('nǐ hǎo')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Passive learning' })).toBeInTheDocument() // not started
    })

    it('Play and Slow show the pinyin and meaning', async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.click(screen.getByRole('button', { name: /Play$/ }))
      expect(await screen.findByText('nǐ hǎo')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Next card' }))
      expect(screen.queryByText('xiè xie')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /Slow/ }))
      expect(await screen.findByText('xiè xie')).toBeInTheDocument()
    })

    it('filters by tag', async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.click(await screen.findByRole('button', { name: /greetings/ }))
      expect(await screen.findByText('1 of 2')).toBeInTheDocument()
    })

    it('shuffles without losing cards', async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.click(screen.getByRole('button', { name: /Shuffle/ }))
      expect(screen.getByText('1 of 3')).toBeInTheDocument()
      const seen = new Set<string>()
      for (let i = 0; i < 3; i++) {
        const h = document.querySelector('.learn-hanzi')!.textContent!
        seen.add(h)
        const age = ['你好', '謝謝', '垃圾'].indexOf(h) + 1
        expect(screen.getByText(`${age} of 3`)).toBeInTheDocument() // by age, 1 = oldest
        fireEvent.keyDown(document.body, { key: 'ArrowRight' })
      }
      expect(seen).toEqual(new Set(['你好', '謝謝', '垃圾']))
    })

    it('S toggles shuffle and keeps the card showing', async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.keyDown(document.body, { key: 'ArrowRight' })
      const before = document.querySelector('.learn-hanzi')!.textContent
      fireEvent.keyDown(window, { key: 's' })
      expect(screen.getByRole('button', { name: /Shuffle/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(document.querySelector('.learn-hanzi')!.textContent).toBe(before)
      expect(screen.getByText('2 of 3')).toBeInTheDocument() // its place by age, not in the shuffle
      fireEvent.keyDown(window, { key: 's' })
      expect(screen.getByRole('button', { name: /Shuffle/ })).toHaveAttribute(
        'aria-pressed',
        'false',
      )
      expect(document.querySelector('.learn-hanzi')!.textContent).toBe(before)
      expect(screen.getByText('2 of 3')).toBeInTheDocument()
    })
  })
})
