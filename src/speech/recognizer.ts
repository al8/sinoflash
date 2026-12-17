// SpeechRecognizer: one listen = one utterance, ending on its own after silence.
// The Web Speech API implementation below is the only engine in V1; the interface lets
// another engine (e.g. a cloud service) replace it later.
//
// Chrome extras are each feature-detected and reported in `applied`:
//   processLocally (on-device), phrases (boosting; on-device only), quality, start(track).
import type { Variant } from '../db/types.ts'
import { rlog } from '../lib/remoteLog.ts'

export interface Alternative {
  transcript: string
  confidence: number
}

export interface ListenOptions {
  lang: Variant
  /** Recognize on-device when the browser supports it. */
  onDevice?: boolean
  /** Words or phrases to favour (Chrome: on-device only). */
  boost?: string[]
  /** Boost weight, 0–10. */
  boostWeight?: number
  /** Recognize from this microphone instead of the browser default. */
  track?: MediaStreamTrack
  /** Chrome recognition mode: 'command' (default) | 'dictation' | 'conversation'. */
  quality?: string
  maxAlternatives?: number
}

export type EndReason = 'result' | 'no-speech' | 'no-result' | 'error' | 'aborted'

export interface ListenOutcome {
  reason: EndReason
  /** Final alternatives, best first (empty unless reason is 'result'). */
  alternatives: Alternative[]
  /** Error code from the browser, for reason 'error'. */
  error?: string
  /** ms from listen() to the final result. */
  totalMs: number | null
  /** ms from detected speech to the final result. */
  afterSpeechMs: number | null
  /** Chrome ended without a final result, so this is the last interim text instead. */
  fromInterim?: boolean
}

export interface ListenHandlers {
  onSpeechStart?: () => void
  onInterim?: (text: string) => void
  /** The final result, as soon as it arrives (before the recognizer has fully ended). */
  onResult?: (outcome: ListenOutcome) => void
  /** Always called exactly once, after the recognizer has stopped. */
  onEnd?: (outcome: ListenOutcome) => void
  /** Every browser event, with ms since listen(), for diagnostics. */
  onEvent?: (name: string, ms: number) => void
}

export interface Listening {
  /** Stop listening and keep any result. */
  stop(): void
  /** Stop listening and discard; onEnd reports 'aborted'. */
  abort(): void
  /** The options actually in effect, e.g. ["command", "on-device", "boost 行×5", "chosen mic"]. */
  applied: string[]
}

export interface SpeechRecognizer {
  readonly supported: boolean
  listen(opts: ListenOptions, handlers?: ListenHandlers): Listening
  /** On-device model state for a language; 'unsupported' if the browser can't say. */
  onDeviceStatus(lang: Variant): Promise<SpeechAvailability | 'unsupported'>
  /** Ask the browser to download the on-device model. Resolves before the download ends. */
  installOnDevice(lang: Variant): Promise<boolean>
}

// Chrome silently ignores a recognizer started while the previous one is still shutting
// down (e.g. right after abort()): no events at all, though the mic is live. So each
// listen waits for the previous recognizer's 'end' (or 1.5 s at most) before starting.
let lastEnd: Promise<void> | null = null
let listenCount = 0 // numbers each listen in the phone diagnostics log
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
/** For tests: forget any recognizer still running. */
export const resetRecognizerQueue = () => {
  lastEnd = null
}

/**
 * Safari on iPhone and iPad (every iOS browser is Safari underneath). Its recognizer goes deaf
 * for the rest of the page visit as soon as a listen is stopped or aborted, or anything is
 * read aloud, and only a page reload brings it back (tested with scripts/speech-lab.html,
 * Dec 2026). So speech recognition is treated as unavailable there: the 🎤 buttons hide and
 * drills use Mark correct / Skip. Read-aloud still works.
 */
export const isIOS = (): boolean =>
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) // iPadOS reports a Mac

const ctor = (): SpeechRecognitionConstructor | undefined =>
  typeof window === 'undefined'
    ? undefined
    : isIOS()
      ? undefined
      : (window.SpeechRecognition ?? window.webkitSpeechRecognition)

/** Which optional features this browser's recognizer has. */
export function recognitionFeatures() {
  const R = ctor()
  const proto = R?.prototype as object | undefined
  return {
    supported: !!R,
    onDevice: !!proto && 'processLocally' in proto && !!R?.available,
    boost: !!proto && 'phrases' in proto && typeof window.SpeechRecognitionPhrase === 'function',
  }
}

export const webSpeechRecognizer: SpeechRecognizer = {
  get supported() {
    return !!ctor()
  },

  listen(opts, handlers = {}) {
    const R = ctor()
    if (!R) throw new Error('Speech recognition is not supported in this browser')
    const rec = new R()
    const id = ++listenCount
    const log = (m: string) => rlog(`rec#${id} ${m}`)
    const previous = lastEnd
    let resolveEnd!: () => void
    const myEnd = new Promise<void>((r) => (resolveEnd = r))
    lastEnd = myEnd
    const ended_ = () => {
      if (lastEnd === myEnd) lastEnd = null
      resolveEnd()
    }
    let started = false
    let cancelled: EndReason | null = null
    rec.lang = opts.lang
    rec.continuous = false // ends by itself after a pause
    rec.interimResults = true
    rec.maxAlternatives = opts.maxAlternatives ?? 5

    const applied: string[] = []
    if ('quality' in rec) {
      rec.quality = opts.quality ?? 'command'
      applied.push(rec.quality)
    }
    const local = !!opts.onDevice && 'processLocally' in rec
    if (local) rec.processLocally = true
    applied.push(local ? 'on-device' : 'cloud')
    // Chrome rejects phrases in the cloud ("phrases-not-supported"), so boost only on-device.
    const boost = opts.boost?.filter(Boolean) ?? []
    if (local && boost.length && 'phrases' in rec && window.SpeechRecognitionPhrase) {
      const weight = opts.boostWeight ?? 5
      rec.phrases = boost.map((p) => new window.SpeechRecognitionPhrase!(p, weight))
      applied.push(`boost ${boost.join(', ')}×${weight}`)
    }

    const startedAt = performance.now()
    const since = () => Math.round(performance.now() - startedAt)
    log(
      `listen ${opts.lang} [${applied.join(', ')}] track=${opts.track ? opts.track.readyState : 'none'}${previous ? ' (waiting for previous)' : ''}`,
    )
    let speechAt: number | null = null
    let result: ListenOutcome | null = null
    let lastInterim = ''
    let error: string | null = null
    let ended = false
    const end = (outcome: ListenOutcome) => {
      if (ended) return
      ended = true
      log(
        `done: ${outcome.reason}${outcome.error ? ` ${outcome.error}` : ''}${outcome.fromInterim ? ' (from interim)' : ''} @${since()}`,
      )
      handlers.onEnd?.(outcome)
    }
    const noResult = { alternatives: [], totalMs: null, afterSpeechMs: null }

    for (const ev of [
      'start',
      'audiostart',
      'soundstart',
      'soundend',
      'speechend',
      'audioend',
    ] as const)
      rec.addEventListener(ev, () => {
        log(`${ev} @${since()}`)
        handlers.onEvent?.(ev, since())
      })
    rec.addEventListener('speechstart', () => {
      speechAt = performance.now()
      log(`speechstart @${since()}`)
      handlers.onEvent?.('speechstart', since())
      handlers.onSpeechStart?.()
    })
    rec.addEventListener('result', (e) => {
      const last = e.results[e.results.length - 1]
      if (!last.isFinal) {
        lastInterim = last[0].transcript
        log(`interim @${since()} "${lastInterim}"`)
        handlers.onInterim?.(lastInterim)
        return
      }
      log(
        `final @${since()} ${Array.from(last, (a) => `"${a.transcript}"`).join(' | ')}${result ? ' (ignored: already have one)' : ''}`,
      )
      if (result) return
      const alternatives: Alternative[] = []
      for (let i = 0; i < last.length; i++)
        alternatives.push({ transcript: last[i].transcript, confidence: last[i].confidence })
      const now = performance.now()
      handlers.onEvent?.('result', since())
      result = {
        reason: 'result',
        alternatives,
        totalMs: Math.round(now - startedAt),
        afterSpeechMs: speechAt === null ? null : Math.round(now - speechAt),
      }
      handlers.onResult?.(result)
    })
    rec.addEventListener('nomatch', () => {
      log(`nomatch @${since()}`)
      handlers.onEvent?.('nomatch', since())
    })
    rec.addEventListener('error', (e) => {
      log(`error @${since()} ${e.error} ${e.message ?? ''}`)
      handlers.onEvent?.(`error ${e.error}`, since())
      error = e.error
    })
    rec.addEventListener('end', () => {
      ended_()
      log(`end @${since()}`)
      handlers.onEvent?.('end', since())
      if (result) return end(result)
      if (error === 'aborted') return end({ reason: 'aborted', ...noResult })
      // Chrome sometimes shows interim text and then ends without a final result. The
      // interim text was heard, so grade it rather than drop it.
      if (lastInterim.trim() && (!error || error === 'no-speech')) {
        result = {
          reason: 'result',
          alternatives: [{ transcript: lastInterim, confidence: 0 }],
          totalMs: since(),
          afterSpeechMs: speechAt === null ? null : Math.round(performance.now() - speechAt),
          fromInterim: true,
        }
        handlers.onResult?.(result)
        return end(result)
      }
      if (error === 'no-speech') return end({ reason: 'no-speech', ...noResult })
      if (error) return end({ reason: 'error', error, ...noResult })
      // Chrome sometimes ends with no result and no error.
      end({ reason: speechAt === null ? 'no-speech' : 'no-result', ...noResult })
    })

    const begin = () => {
      if (cancelled) {
        ended_()
        return end({ reason: cancelled, ...noResult })
      }
      started = true
      log(`start() @${since()}`)
      try {
        if (opts.track) {
          try {
            rec.start(opts.track)
            applied.push('chosen mic')
          } catch (err) {
            if (!(err instanceof TypeError)) throw err
            rec.start() // this browser can't take a track: use its default mic
            applied.push('default mic (browser ignores the chosen one)')
          }
        } else rec.start()
      } catch (err) {
        log(`start() threw: ${err instanceof Error ? err.message : String(err)}`)
        ended_()
        queueMicrotask(() =>
          end({
            reason: 'error',
            error: err instanceof Error ? err.message : String(err),
            ...noResult,
          }),
        )
      }
    }
    // Never call a handler before listen() has returned: callers compare the returned
    // Listening against the current one, and reading it early is a ReferenceError (seen in
    // Safari, whose previous recognizer is often still ending when the next card listens).
    if (!previous) begin()
    else {
      queueMicrotask(() =>
        handlers.onEvent?.('waiting for the previous recognizer to end', since()),
      )
      void Promise.race([previous, sleep(1500)])
        .then(() => sleep(50))
        .then(begin)
    }

    return {
      applied,
      stop: () => {
        log(`stop() @${since()}`)
        if (started) rec.stop()
        else cancelled ??= 'no-speech'
      },
      abort: () => {
        log(`abort() @${since()}`)
        error = 'aborted'
        result = null
        if (started) rec.abort()
        else cancelled = 'aborted'
      },
    }
  },

  async onDeviceStatus(lang) {
    const R = ctor()
    if (!R?.available) return 'unsupported'
    return R.available({ langs: [lang], processLocally: true })
  },

  async installOnDevice(lang) {
    const R = ctor()
    if (!R?.install) return false
    return R.install({ langs: [lang], processLocally: true })
  },
}
