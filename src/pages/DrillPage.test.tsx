import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { addCard } from '../db/cards'
import { db } from '../db/db'
import { updateSettings } from '../db/settings'
import { resetRecognizerQueue } from '../speech/recognizer'
import DrillPage from './DrillPage'
import { countdownTiming } from '../lib/drill'

/** Just enough of Chrome's SpeechRecognition: captures audio, then hears what we say. */
class FakeRecognition extends EventTarget {
  static last: FakeRecognition | null = null
  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 1
  start() {
    FakeRecognition.last = this
    setTimeout(() => this.dispatchEvent(new Event('audiostart')), 0)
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
    this.dispatchEvent(new Event('end')) // one utterance per listen, as in Chrome
  }
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <DrillPage />
    </MemoryRouter>,
  )

const word = (simplified: string, traditional: string, pinyin: string, meaning: string) =>
  addCard({ simplified, traditional, pinyin, meaning, tags: [] })

/** Wait for a fresh listen to be capturing (each utterance ends one), then say something.
 * With `startedMs`, speech starts at once and the result comes that much later. */
const spokenTo = new Set<FakeRecognition>()
async function say(text: string, startedMs?: number) {
  await waitFor(() => {
    expect(FakeRecognition.last).not.toBeNull()
    expect(spokenTo.has(FakeRecognition.last!)).toBe(false)
    expect(screen.queryByText(/Getting the mic ready/)).not.toBeInTheDocument()
  })
  const rec = FakeRecognition.last!
  spokenTo.add(rec)
  if (startedMs !== undefined) {
    act(() => void rec.dispatchEvent(new Event('speechstart')))
    await act(() => new Promise((r) => setTimeout(r, startedMs)))
  }
  act(() => rec.say(text))
}

/** Start drill, then wait out Ready · Set · Go (shortened in these tests). */
async function clickStart() {
  fireEvent.click(screen.getByRole('button', { name: /Start drill/ }))
  await waitFor(() => expect(document.querySelector('.learn-hanzi')).not.toBeNull())
}

const outcomes = async () => (await db.results.orderBy('at').toArray()).map((r) => r.outcome)

beforeEach(async () => {
  await db.delete()
  await db.open()
  resetRecognizerQueue()
  FakeRecognition.last = null
  vi.stubGlobal('SpeechRecognition', FakeRecognition)
  countdownTiming.stepMs = 1
})
afterEach(() => vi.unstubAllGlobals())

describe('Drill page', () => {
  it('points to the Library when there are no words', async () => {
    renderPage()
    expect(await screen.findByText('No words yet.')).toBeInTheDocument()
  })

  describe('with words', () => {
    beforeEach(async () => {
      await updateSettings({ sessionOrder: 'cards', script: 'traditional', variant: 'zh-TW' })
      await word('你好', '你好', 'nǐ hǎo', 'hello')
      await word('谢谢', '謝謝', 'xiè xie', 'thank you')
      await word('垃圾', '垃圾', 'lā jī', 'garbage')
    })

    const start = async () => {
      renderPage()
      await screen.findByText(/matching cards/) // cards loaded: Start is enabled
      await clickStart()
      await screen.findByText('1 of 3')
    }

    it('counts Ready · Set · Go before the first card, with the mic open but not listening', async () => {
      countdownTiming.stepMs = 200
      renderPage()
      await screen.findByText(/matching cards/)
      fireEvent.click(screen.getByRole('button', { name: /Start drill/ }))
      expect(await screen.findByText('Ready…')).toBeInTheDocument()
      expect(document.querySelector('.learn-hanzi')).toBeNull() // the card is hidden
      expect(screen.getByRole('button', { name: /Skip/ })).toBeDisabled()
      expect(FakeRecognition.last).toBeNull() // not listening yet
      expect(await screen.findByText('Set…')).toBeInTheDocument()
      expect(await screen.findByText('Go!')).toBeInTheDocument()
      await waitFor(() => expect(document.querySelector('.learn-hanzi')).not.toBeNull())
      expect(screen.queryByText('Go!')).not.toBeInTheDocument()
      await waitFor(() => expect(FakeRecognition.last).not.toBeNull()) // listening now
    })

    it('"Ready…" waits for the mic permission prompt, then counts on', async () => {
      let allow!: (s: MediaStream) => void
      const track = { stop: vi.fn(), label: 'Test mic', readyState: 'live' }
      const stream = { getTracks: () => [track], getAudioTracks: () => [track] }
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: vi.fn(() => new Promise<MediaStream>((r) => (allow = r))),
          enumerateDevices: vi.fn(async () => []),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        },
      })
      onTestFinished(() => {
        delete (navigator as { mediaDevices?: unknown }).mediaDevices
      })
      renderPage()
      await screen.findByText(/matching cards/)
      fireEvent.click(screen.getByRole('button', { name: /Start drill/ }))
      expect(await screen.findByText('Allow the microphone to start')).toBeInTheDocument()
      await new Promise((r) => setTimeout(r, 50)) // well past a 1 ms step: still waiting
      expect(screen.getByText('Ready…')).toBeInTheDocument()
      act(() => allow(stream as unknown as MediaStream))
      await waitFor(() => expect(document.querySelector('.learn-hanzi')).not.toBeNull())
    })

    it('sets up: order and length are remembered, the count follows the filter', async () => {
      renderPage()
      expect(await screen.findByText('3 of 3 matching cards')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '10' }))
      await waitFor(async () => expect((await db.settings.get('sessionLength'))?.value).toBe(10))
      expect(screen.getByRole('button', { name: 'Card number' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      fireEvent.click(screen.getByRole('button', { name: /All cards/ }))
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
        target: { value: 'thank' },
      })
      expect(await screen.findByText('1 of 1 matching card')).toBeInTheDocument()
    })

    it('a correct first answer is fast and moves straight on; the score counts it', async () => {
      await start()
      expect(screen.getByText('你好')).toBeInTheDocument()
      expect(screen.queryByText('nǐ hǎo')).not.toBeInTheDocument() // hidden until it ends
      await say('你好')
      expect(await screen.findByText('2 of 3')).toBeInTheDocument()
      expect(screen.getByLabelText('1 correct, 0 skipped')).toBeInTheDocument()
      await waitFor(async () => expect(await outcomes()).toEqual(['correct-fast']))
    })

    it('fast goes by when you started speaking, not when recognition finished', async () => {
      await updateSettings({ fastThresholdMs: 150 })
      await start()
      await say('你好', 300) // started at once, recognized after the window: still fast
      await screen.findByText('2 of 3')
      await new Promise((r) => setTimeout(r, 300)) // waited past the window before speaking
      await say('謝謝')
      await screen.findByText('3 of 3')
      await waitFor(async () => expect(await outcomes()).toEqual(['correct-fast', 'correct']))
      // The start time is saved: speech start, or the result's time if none was reported.
      const starts = (await db.results.orderBy('at').toArray()).map((r) => r.startMs ?? -1)
      expect(starts[0]).toBeLessThan(150)
      expect(starts[1]).toBeGreaterThanOrEqual(300)
    })

    it('Weakest first starts with the lowest correct %', async () => {
      const [garbage] = await db.cards.where('simplified').equals('垃圾').toArray()
      await db.results.add({
        id: 'old',
        cardId: garbage.id,
        sessionId: 'past',
        outcome: 'skip',
        timeMs: 1000,
        at: 1,
        appVersion: 'test',
      })
      await updateSettings({ sessionOrder: 'weakest' })
      await start()
      expect(screen.getByText('垃圾')).toBeInTheDocument()
    })

    it('after a wrong try: Mark correct anyway, or a later correct answer (not fast)', async () => {
      await start()
      expect(screen.queryByRole('button', { name: /Mark correct anyway/ })).not.toBeInTheDocument()
      await say('再見')
      fireEvent.click(await screen.findByRole('button', { name: /Mark correct anyway/ }))
      expect(await screen.findByText('2 of 3')).toBeInTheDocument()
      await say('再見')
      await say('謝謝')
      expect(await screen.findByText('3 of 3')).toBeInTheDocument()
      await waitFor(async () => expect(await outcomes()).toEqual(['correct-manual', 'correct']))
    })

    it('Skip is partial after a partly right try; voice "skip" and 不知道 skip too', async () => {
      await start()
      await say('你們') // 你 right
      fireEvent.click(screen.getByRole('button', { name: /Skip/ }))
      expect(await screen.findByText('2 of 3')).toBeInTheDocument()
      await say('skip')
      expect(await screen.findByText('3 of 3')).toBeInTheDocument()
      await say('不知道')
      expect(await screen.findByText('Drill done')).toBeInTheDocument()
      await waitFor(async () =>
        expect(await outcomes()).toEqual(['incorrect-partial', 'skip', 'skip']),
      )
    })

    it('Say counts as skipped, shows the answer to practise, and Resume goes on', async () => {
      await start()
      fireEvent.click(screen.getByRole('button', { name: /Say/ }))
      expect(await screen.findByText('nǐ hǎo')).toBeInTheDocument()
      expect(screen.getByText('↷ Skipped')).toBeInTheDocument()
      expect(screen.getByText('Reviewing 1 of 3')).toBeInTheDocument()
      fireEvent.click(screen.getAllByRole('button', { name: 'Resume' })[0])
      expect(await screen.findByText('2 of 3')).toBeInTheDocument()
      expect(screen.queryByText('xiè xie')).not.toBeInTheDocument()
      await waitFor(async () => expect(await outcomes()).toEqual(['skip']))
    })

    it('Back reviews a finished card; → and Space come back to the live one', async () => {
      await start()
      await say('你好')
      await screen.findByText('2 of 3')
      fireEvent.keyDown(window, { key: 'ArrowLeft' })
      expect(screen.getByText('Reviewing 1 of 3')).toBeInTheDocument()
      expect(screen.getByText('nǐ hǎo')).toBeInTheDocument()
      expect(screen.getByText('✓ Fast')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Skip/ })).toBeDisabled()
      fireEvent.keyDown(window, { key: 'ArrowRight' })
      expect(screen.getByText('2 of 3')).toBeInTheDocument()
      fireEvent.keyDown(window, { key: 'ArrowLeft' })
      fireEvent.keyDown(window, { key: ' ' })
      expect(screen.getByText('2 of 3')).toBeInTheDocument()
    })

    it('Space pauses (hiding the word) and resumes', async () => {
      await start()
      fireEvent.keyDown(window, { key: ' ' })
      expect(screen.getByText('Paused')).toBeInTheDocument()
      expect(screen.queryByText('你好')).not.toBeInTheDocument()
      fireEvent.keyDown(window, { key: ' ' })
      expect(screen.getByText('你好')).toBeInTheDocument()
    })

    it('End shows the summary with what was answered; results stay saved', async () => {
      await start()
      await say('你好')
      await screen.findByText('2 of 3')
      fireEvent.click(screen.getByRole('button', { name: /End/ }))
      expect(await screen.findByText('Drill done')).toBeInTheDocument()
      expect(screen.getByText(/ended after 1 of 3/)).toBeInTheDocument()
      expect(screen.getByText('hello')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Hear 你好' })).toBeInTheDocument()
      expect(screen.getByTitle('Time on the card (pauses excluded)')).toHaveTextContent(
        /^\d+\.\d s$/,
      )
      const [session] = await db.sessions.toArray()
      await waitFor(async () => expect((await db.sessions.get(session.id))?.endedAt).toBeDefined())
      expect(screen.queryByText(/manually marked correct/)).not.toBeInTheDocument() // 0: hidden
      expect(screen.queryByText(/partly right/)).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'New drill' }))
      expect(await screen.findByRole('button', { name: /Start drill/ })).toBeInTheDocument()
    })

    it('Try again runs the same cards as a new session, without the countdown', async () => {
      await updateSettings({ sessionLength: 10 })
      await start()
      await say('再見')
      fireEvent.click(await screen.findByRole('button', { name: /Mark correct anyway/ }))
      fireEvent.click(await screen.findByRole('button', { name: /End/ }))
      expect(await screen.findByText(/1 manually marked correct/)).toBeInTheDocument()
      expect(screen.getByText('✓ Marked correct')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /Try again/ }))
      expect(await screen.findByText('1 of 3')).toBeInTheDocument()
      expect(screen.getByText('你好')).toBeInTheDocument() // straight in: no countdown
      expect(screen.queryByText('Ready…')).not.toBeInTheDocument()
      expect(await db.sessions.count()).toBe(2)
    })

    describe('timed', () => {
      it('the setup shows only the duration; a custom one is saved', async () => {
        renderPage()
        await screen.findByText(/matching cards/)
        fireEvent.click(screen.getByRole('button', { name: /Timed/ }))
        expect(await screen.findByRole('group', { name: 'Duration' })).toBeInTheDocument()
        expect(screen.queryByRole('group', { name: 'Order' })).not.toBeInTheDocument()
        expect(screen.queryByRole('group', { name: 'Length' })).not.toBeInTheDocument()
        fireEvent.change(screen.getByRole('spinbutton', { name: /Other duration/ }), {
          target: { value: '45' },
        })
        await waitFor(async () => expect((await db.settings.get('drillSeconds'))?.value).toBe(45))
        fireEvent.click(screen.getByRole('button', { name: /Set/ }))
        expect(await screen.findByRole('group', { name: 'Length' })).toBeInTheDocument()
      })

      it('counts down; the cards come round again; at zero it shows the score', async () => {
        await updateSettings({ drillMode: 'timed', drillSeconds: 2 })
        renderPage()
        await screen.findByText(/matching cards/)
        await clickStart()
        expect(await screen.findByRole('timer')).toHaveTextContent('0:02')
        const answer = () => document.querySelector('.learn-hanzi')!.textContent!
        for (let i = 0; i < 4; i++) await say(answer()) // 3 cards, then a 4th: reshuffled
        await waitFor(() =>
          expect(screen.getByLabelText('4 correct, 0 skipped')).toBeInTheDocument(),
        )
        expect(await screen.findByText('Drill done', {}, { timeout: 4000 })).toBeInTheDocument()
        expect(screen.getByText(/correct in 2 s/)).toBeInTheDocument()
        const [session] = await db.sessions.toArray()
        expect(session.timedSeconds).toBe(2)
      }, 8000)

      it('the card time runs out on is shown as expired, not saved or scored', async () => {
        await updateSettings({ drillMode: 'timed', drillSeconds: 1 })
        renderPage()
        await screen.findByText(/matching cards/)
        await clickStart()
        expect(await screen.findByText('Drill done', {}, { timeout: 3000 })).toBeInTheDocument()
        expect(screen.getByText('⏱ Expired (not counted)')).toBeInTheDocument()
        expect(screen.getByText(/correct in 1 s/)).toBeInTheDocument()
        expect(await db.results.count()).toBe(0)
      }, 8000)

      it('pausing stops the countdown', async () => {
        await updateSettings({ drillMode: 'timed', drillSeconds: 1 })
        renderPage()
        await screen.findByText(/matching cards/)
        await clickStart()
        await screen.findByRole('timer')
        fireEvent.keyDown(window, { key: ' ' })
        await new Promise((r) => setTimeout(r, 1300))
        expect(screen.queryByText('Drill done')).not.toBeInTheDocument()
        fireEvent.keyDown(window, { key: ' ' })
        expect(await screen.findByText('Drill done', {}, { timeout: 3000 })).toBeInTheDocument()
      }, 8000)
    })
  })
})
