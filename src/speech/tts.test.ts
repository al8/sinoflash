import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { speak, stopSpeaking } from './tts'

class FakeUtterance extends EventTarget {
  voice: unknown = null
  lang = ''
  rate = 1
  text: string
  constructor(text: string) {
    super()
    this.text = text
  }
}

const synth = { speaking: false, pending: false, speak: vi.fn(), cancel: vi.fn() }

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  vi.stubGlobal('speechSynthesis', synth)
  synth.speaking = synth.pending = false
  synth.speak.mockClear()
  synth.cancel.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('speak', () => {
  it('speaks immediately without cancelling when idle', () => {
    speak('你好', { lang: 'zh-TW', rate: 0.9 })
    expect(synth.cancel).not.toHaveBeenCalled()
    expect(synth.speak).toHaveBeenCalledTimes(1)
    const u = synth.speak.mock.calls[0][0] as FakeUtterance
    expect([u.text, u.lang, u.rate]).toEqual(['你好', 'zh-TW', 0.9])
  })

  it('on replay while speaking, cancels and then speaks after a short delay', () => {
    synth.speaking = true
    speak('你好', { lang: 'zh-TW' })
    expect(synth.cancel).toHaveBeenCalledTimes(1)
    expect(synth.speak).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(synth.speak).toHaveBeenCalledTimes(1)
  })

  it('only plays the last of several rapid replays', () => {
    synth.speaking = true
    speak('一', { lang: 'zh-TW' })
    speak('二', { lang: 'zh-TW' })
    vi.advanceTimersByTime(100)
    expect(synth.speak).toHaveBeenCalledTimes(1)
    expect((synth.speak.mock.calls[0][0] as FakeUtterance).text).toBe('二')
  })

  it('resolves when the utterance ends', async () => {
    const done = speak('你好', { lang: 'zh-TW' })
    const u = synth.speak.mock.calls[0][0] as FakeUtterance
    u.dispatchEvent(new Event('start'))
    u.dispatchEvent(new Event('end'))
    await expect(done).resolves.toBe('done')
  })

  it("resolves 'interrupted' when replaced or stopped", async () => {
    const first = speak('一', { lang: 'zh-TW' })
    const second = speak('二', { lang: 'zh-TW' })
    await expect(first).resolves.toBe('interrupted')
    stopSpeaking()
    await expect(second).resolves.toBe('interrupted')
  })

  it("doesn't hang if Chrome never fires 'end'", async () => {
    const done = speak('你好', { lang: 'zh-TW' })
    ;(synth.speak.mock.calls[0][0] as FakeUtterance).dispatchEvent(new Event('start'))
    vi.advanceTimersByTime(10_000)
    await expect(done).resolves.toBe('done')
  })
})
