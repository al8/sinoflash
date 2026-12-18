import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db/db'
import { updateSettings } from '../db/settings'
import { resetRecognizerQueue } from '../speech/recognizer'
import CardEditor from './CardEditor'
import ImportPanel from './ImportPanel'

/** Just enough of Chrome's SpeechRecognition to say something and end. */
class FakeRecognition extends EventTarget {
  static last: FakeRecognition | null = null
  static started = 0
  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 1
  start() {
    FakeRecognition.last = this
    FakeRecognition.started++
  }
  stop() {
    this.dispatchEvent(new Event('end'))
  }
  abort() {
    this.dispatchEvent(Object.assign(new Event('error'), { error: 'aborted' }))
    this.dispatchEvent(new Event('end'))
  }
  /** Say something; the recognizer's guesses, best first. Then the listen ends. */
  say(...guesses: string[]) {
    const result = Object.assign(
      guesses.map((transcript) => ({ transcript, confidence: 0.9 })),
      { isFinal: true },
    )
    this.dispatchEvent(Object.assign(new Event('result'), { results: [result] }))
    this.dispatchEvent(new Event('end'))
  }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  resetRecognizerQueue()
  FakeRecognition.last = null
  FakeRecognition.started = 0
  vi.stubGlobal('SpeechRecognition', FakeRecognition)
})
afterEach(() => vi.unstubAllGlobals())

/** Wait for listen number `n` to start, then say something. */
const sayNext = async (n: number, ...guesses: string[]) => {
  await waitFor(() => expect(FakeRecognition.started).toBe(n), { timeout: 3000 })
  act(() => FakeRecognition.last!.say(...guesses))
}

describe('Add word by voice', () => {
  it('fills the word from what was said, and swaps in another guess', async () => {
    render(<CardEditor tagSuggestions={[]} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Say the word' }))
    expect(await screen.findByText(/Listening/)).toBeInTheDocument()
    await sayNext(1, '是。', '事')
    const input = screen.getByPlaceholderText(/謝謝/)
    expect(input).toHaveValue('是')
    // One listen only.
    expect(screen.getByRole('button', { name: 'Say the word' })).toBeInTheDocument()

    const chips = screen.getByRole('group', { name: 'Also heard' })
    const first = chips.querySelector('button')!
    expect(first).toHaveTextContent('事') // the recognizer's own guess first
    fireEvent.click(first)
    expect(input).toHaveValue('事')
    // The original guess becomes a chip in its place.
    expect(screen.getByRole('button', { name: '是' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByDisplayValue(/matter|thing/)).toBeInTheDocument())

    // Typing over it clears the chips.
    fireEvent.change(input, { target: { value: '你好' } })
    expect(screen.queryByRole('group', { name: 'Also heard' })).not.toBeInTheDocument()
  }, 10000)

  it('writes what was said in the first script of the Script setting', async () => {
    await updateSettings({ script: 'both-traditional' })
    render(<CardEditor tagSuggestions={[]} onClose={() => {}} />)
    await waitFor(() =>
      expect(document.querySelector('.grid2 .field > span')).toHaveTextContent('Traditional'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Say the word' }))
    await sayNext(1, '谢谢')
    expect(screen.getByPlaceholderText(/謝謝/)).toHaveValue('謝謝')
  })

  it('says so when nothing was heard', async () => {
    render(<CardEditor tagSuggestions={[]} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Say the word' }))
    await waitFor(() => expect(FakeRecognition.started).toBe(1))
    act(() => FakeRecognition.last!.stop())
    expect(await screen.findByText(/Didn't hear anything/)).toBeInTheDocument()
  })
})

describe('Import: Dictate', () => {
  it('keeps listening, one line per word; chips swap the newest line', async () => {
    await updateSettings({ script: 'both' })
    render(<ImportPanel tagSuggestions={[]} onClose={() => {}} onImported={() => {}} />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: '你好, hi' } })
    fireEvent.click(screen.getByRole('button', { name: '🎤 Dictate' }))
    await sayNext(1, '謝謝')
    await sayNext(2, '是', '市')
    expect(box.value).toBe('你好, hi\n谢谢\n是\n') // simplified first (the Script setting)
    fireEvent.click(screen.getByRole('button', { name: '市' }))
    expect(box.value).toBe('你好, hi\n谢谢\n市\n')

    fireEvent.click(screen.getByRole('button', { name: /tap to stop/ }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '🎤 Dictate' })).toBeInTheDocument(),
    )
    expect(screen.getByText('3 lines')).toBeInTheDocument()
  }, 10000)
})
