import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type Listening,
  type ListenOutcome,
  recognitionFeatures,
  resetRecognizerQueue,
  webSpeechRecognizer as r,
} from './recognizer'

/** Minimal stand-in for Chrome's SpeechRecognition with the newer extras. */
class FakeRecognition extends EventTarget {
  static last: FakeRecognition
  static available = vi.fn(async () => 'available' as const)
  static install = vi.fn(async () => true)
  lang = ''
  continuous = true
  interimResults = false
  maxAlternatives = 1
  // Chrome defines these on the prototype (see below), which is what feature detection checks.
  declare processLocally: boolean
  declare phrases: unknown[]
  declare quality: string
  startedWith: unknown = 'not started'
  rejectTrack = false
  constructor() {
    super()
    FakeRecognition.last = this
  }
  start(track?: unknown) {
    if (track && this.rejectTrack) throw new TypeError('no track support')
    this.startedWith = track
  }
  stop() {
    this.emit('end')
  }
  abort() {
    this.emit('error', { error: 'aborted' })
    this.emit('end')
  }
  emit(type: string, props: object = {}) {
    this.dispatchEvent(Object.assign(new Event(type), props))
  }
  /** A final result with these alternatives. */
  final(...alts: string[]) {
    const result = Object.assign(
      alts.map((transcript) => ({ transcript, confidence: 0.9 })),
      { isFinal: true },
    )
    this.emit('result', { results: [result] })
  }
  interim(text: string) {
    this.emit('result', { results: [Object.assign([{ transcript: text }], { isFinal: false })] })
  }
}
Object.assign(FakeRecognition.prototype, { processLocally: false, phrases: [], quality: '' })
class FakePhrase {
  phrase: string
  boost: number
  constructor(phrase: string, boost: number) {
    this.phrase = phrase
    this.boost = boost
  }
}

beforeEach(() => {
  resetRecognizerQueue()
  vi.stubGlobal('SpeechRecognition', FakeRecognition)
  vi.stubGlobal('SpeechRecognitionPhrase', FakePhrase)
})
afterEach(() => vi.unstubAllGlobals())

function listen(opts: Partial<Parameters<typeof r.listen>[0]> = {}) {
  const ends: ListenOutcome[] = []
  const results: ListenOutcome[] = []
  const interims: string[] = []
  const l = r.listen(
    { lang: 'zh-TW', ...opts },
    {
      onEnd: (o) => ends.push(o),
      onResult: (o) => results.push(o),
      onInterim: (t) => interims.push(t),
    },
  )
  return { l, rec: FakeRecognition.last, ends, results, interims }
}

describe('webSpeechRecognizer', () => {
  it('detects features', () => {
    expect(r.supported).toBe(true)
    expect(recognitionFeatures()).toEqual({ supported: true, onDevice: true, boost: true })
  })

  it("is off on iPhone and iPad, where Safari's recognizer breaks after a stop", () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get')
    ua.mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15',
    )
    expect(r.supported).toBe(false)
    expect(recognitionFeatures().supported).toBe(false)
    // iPadOS says it's a Mac; touch gives it away.
    ua.mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15')
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true })
    expect(r.supported).toBe(false)
    delete (navigator as { maxTouchPoints?: number }).maxTouchPoints
    vi.restoreAllMocks()
    expect(r.supported).toBe(true)
  })

  it('sets up one utterance in the chosen language', () => {
    const { rec, l } = listen()
    expect(rec.lang).toBe('zh-TW')
    expect(rec.continuous).toBe(false)
    expect(rec.interimResults).toBe(true)
    expect(rec.maxAlternatives).toBe(5)
    expect(rec.quality).toBe('command')
    expect(l.applied).toEqual(['command', 'cloud'])
  })

  it('boosts only on-device', () => {
    const cloud = listen({ boost: ['行'] })
    expect(cloud.rec.phrases).toEqual([])
    const local = listen({ onDevice: true, boost: ['行'], boostWeight: 7 })
    expect(local.rec.processLocally).toBe(true)
    expect(local.rec.phrases).toEqual([new FakePhrase('行', 7)])
    expect(local.l.applied).toEqual(['command', 'on-device', 'boost 行×7'])
  })

  it('uses the chosen mic, or the default if the browser refuses a track', () => {
    const track = { kind: 'audio' } as unknown as MediaStreamTrack
    const a = listen({ track })
    expect(a.rec.startedWith).toBe(track)
    expect(a.l.applied).toContain('chosen mic')
    a.rec.emit('end')

    // Make the next instance reject tracks.
    const start = FakeRecognition.prototype.start
    FakeRecognition.prototype.start = function (this: FakeRecognition, t?: unknown) {
      this.rejectTrack = true
      start.call(this, t)
    }
    const b = listen({ track })
    FakeRecognition.prototype.start = start
    expect(b.rec.startedWith).toBeUndefined()
    expect(b.l.applied).toContain('default mic (browser ignores the chosen one)')
  })

  it('waits for the previous recognizer to end before starting the next', async () => {
    const a = listen()
    // Chrome ends an aborted recognizer a little later, and ignores a start() before that…
    const b = listen()
    expect(b.rec.startedWith).toBe('not started')
    a.rec.emit('end')
    // …so b starts only once a has really ended.
    await vi.waitFor(() => expect(b.rec.startedWith).toBeUndefined())
    // Nothing running: the next one starts at once.
    b.rec.emit('end')
    expect(listen().rec.startedWith).toBeUndefined()
  })

  it('never calls a handler before listen() returns, even while waiting for the previous', async () => {
    listen() // still running, so the next listen waits for it
    const seen: string[] = []
    // Like the tester: handlers compare against the Listening that listen() returns.
    const l: Listening = r.listen(
      { lang: 'zh-TW' },
      { onEvent: (ev) => seen.push(`${ev} ${l ? 'ok' : 'none'}`) },
    )
    expect(seen).toEqual([])
    await vi.waitFor(() => expect(seen).toContain('waiting for the previous recognizer to end ok'))
  })

  it('a listen cancelled before it starts never starts', async () => {
    const a = listen()
    const b = listen()
    b.l.abort()
    a.rec.emit('end')
    await vi.waitFor(() => expect(b.ends.map((e) => e.reason)).toEqual(['aborted']))
    expect(b.rec.startedWith).toBe('not started')
  })

  it('reports interim text, the final result at once, then ends with it', () => {
    const { rec, ends, results, interims } = listen()
    rec.interim('我')
    rec.emit('speechstart')
    rec.final('我們', '我门')
    expect(interims).toEqual(['我'])
    expect(results).toHaveLength(1)
    expect(results[0].alternatives.map((a) => a.transcript)).toEqual(['我們', '我门'])
    expect(results[0].afterSpeechMs).not.toBeNull()
    expect(ends).toHaveLength(0) // not until the recognizer really stops
    rec.emit('end')
    expect(ends).toEqual(results)
  })

  it.each([
    ['silence', () => {}, 'no-speech'],
    ['speech but nothing returned', (f: FakeRecognition) => f.emit('speechstart'), 'no-result'],
    [
      'no-speech error',
      (f: FakeRecognition) => f.emit('error', { error: 'no-speech' }),
      'no-speech',
    ],
    ['network error', (f: FakeRecognition) => f.emit('error', { error: 'network' }), 'error'],
  ])('ends exactly once on %s', (_, act, reason) => {
    const { rec, ends } = listen()
    act(rec)
    rec.emit('end')
    rec.emit('end')
    expect(ends.map((e) => e.reason)).toEqual([reason])
  })

  it('grades the last interim text when Chrome ends without a final result', () => {
    const { rec, ends, results } = listen()
    rec.emit('speechstart')
    rec.interim('你')
    rec.interim('你好')
    rec.emit('end')
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ reason: 'result', fromInterim: true })
    expect(results[0].alternatives.map((a) => a.transcript)).toEqual(['你好'])
    expect(ends).toEqual(results)
  })

  it('abort discards interim text too', () => {
    const { rec, l, ends, results } = listen()
    rec.interim('你好')
    l.abort()
    expect(results).toHaveLength(0)
    expect(ends.map((e) => e.reason)).toEqual(['aborted'])
  })

  it('abort discards a result', () => {
    const { rec, l, ends } = listen()
    rec.final('你好')
    l.abort()
    expect(ends.map((e) => e.reason)).toEqual(['aborted'])
  })

  it('checks and installs the on-device model', async () => {
    expect(await r.onDeviceStatus('zh-CN')).toBe('available')
    expect(FakeRecognition.available).toHaveBeenCalledWith({
      langs: ['zh-CN'],
      processLocally: true,
    })
    expect(await r.installOnDevice('zh-TW')).toBe(true)
  })

  it('reports no support without the API', async () => {
    vi.stubGlobal('SpeechRecognition', undefined)
    expect(r.supported).toBe(false)
    expect(recognitionFeatures().supported).toBe(false)
    expect(await r.onDeviceStatus('zh-TW')).toBe('unsupported')
    expect(() => r.listen({ lang: 'zh-TW' })).toThrow()
  })
})
