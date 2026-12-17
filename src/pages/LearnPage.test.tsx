import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addCard } from '../db/cards'
import { db } from '../db/db'
import { updateSettings } from '../db/settings'
import { resetRecognizerQueue } from '../speech/recognizer'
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
      fireEvent.click(screen.getByRole('button', { name: 'Slow' }))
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

  describe('Say it and advance', () => {
    /** Just enough of Chrome's SpeechRecognition to say a final answer. */
    class FakeRecognition extends EventTarget {
      static last: FakeRecognition | null = null
      lang = ''
      continuous = false
      interimResults = false
      maxAlternatives = 1
      start() {
        FakeRecognition.last = this
      }
      stop() {
        this.dispatchEvent(new Event('end'))
      }
      abort() {
        this.dispatchEvent(Object.assign(new Event('error'), { error: 'aborted' }))
        this.dispatchEvent(new Event('end'))
      }
      say(text: string) {
        const result = Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal: true })
        this.dispatchEvent(Object.assign(new Event('result'), { results: [result] }))
      }
    }
    beforeEach(async () => {
      resetRecognizerQueue()
      FakeRecognition.last = null
      vi.stubGlobal('SpeechRecognition', FakeRecognition)
      await card('你好', '你好', 'nǐ hǎo', 'hello')
      await card('谢谢', '謝謝', 'xiè xie', 'thank you')
    })
    afterEach(() => vi.unstubAllGlobals())

    const turnOn = async () => {
      renderPage()
      await screen.findByText('你好')
      fireEvent.click(screen.getByRole('button', { name: /Say it and advance/ }))
    }
    const sayRight = async () => {
      await waitFor(() => expect(FakeRecognition.last).not.toBeNull())
      act(() => FakeRecognition.last!.say('你好'))
    }

    it('after a correct answer, counts down on Next, then moves on', async () => {
      await turnOn()
      await sayRight()
      expect(screen.getByRole('button', { name: 'Next card' })).toHaveClass('advancing')
      expect(screen.getByText('1 of 2')).toBeInTheDocument()
      expect(await screen.findByText('2 of 2', {}, { timeout: 4000 })).toBeInTheDocument()
    }, 8000)

    it('any button or key cancels the countdown', async () => {
      await turnOn()
      await sayRight()
      const next = screen.getByRole('button', { name: 'Next card' })
      expect(next).toHaveClass('advancing')
      fireEvent.keyDown(window, { key: 'x' })
      expect(next).not.toHaveClass('advancing')
    })

    it('is off when Learn opens: no listening until turned on, and off again stops it', async () => {
      renderPage()
      await screen.findByText('你好')
      const toggle = screen.getByRole('button', { name: /Say it and advance/ })
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      await new Promise((r) => setTimeout(r, 50))
      expect(FakeRecognition.last).toBeNull() // the mic isn't used
      fireEvent.click(toggle)
      expect(toggle).toHaveAttribute('aria-pressed', 'true')
      await sayRight()
      expect(screen.getByRole('button', { name: 'Next card' })).toHaveClass('advancing')
      fireEvent.click(toggle) // off: cancels the countdown and stops listening
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      expect(screen.getByRole('button', { name: 'Next card' })).not.toHaveClass('advancing')
      expect(screen.queryByRole('img', { name: 'Listening' })).not.toBeInTheDocument()
    })

    it('passive learning turns it off, and it stays off (disabled) until passive learning stops', async () => {
      await turnOn()
      const toggle = screen.getByRole('button', { name: /Say it and advance/ })
      await waitFor(() => expect(FakeRecognition.last).not.toBeNull()) // listening
      fireEvent.click(screen.getByRole('button', { name: 'Passive learning' }))
      expect(toggle).toHaveAttribute('aria-pressed', 'false')
      expect(toggle).toBeDisabled()
      expect(screen.queryByRole('img', { name: 'Listening' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Stop passive learning' }))
      expect(toggle).toBeEnabled()
      expect(toggle).toHaveAttribute('aria-pressed', 'false') // stays off
    })
  })
})
