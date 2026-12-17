import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Card, Settings } from '../db/types.ts'
import { heardPinyin, matchAnswer, type MatchResult } from '../lib/match.ts'
import { type VoiceCommand, voiceCommand } from '../lib/voiceCommands.ts'
import MicChip from '../speech/MicChip.tsx'
import MicMeter from '../speech/MicMeter.tsx'
import { isIOS, type Listening, webSpeechRecognizer as recognizer } from '../speech/recognizer.ts'
import { useMic } from '../speech/useMic.ts'
import { rlog } from '../lib/remoteLog.ts'

type Outcome =
  | { kind: 'graded'; result: MatchResult }
  | { kind: 'heard'; text: string; pinyin: string } // mic check: no card to grade against
  | { kind: 'nothing'; message: string }
  | null

/** Show the button and mic chip anyway if the mic hasn't started capturing by then. */
const STALL_MS = 5000

/**
 * Press to talk: listens and grades every attempt at the card's word until stopped,
 * showing whether it was recognized, what was heard, and which characters were right.
 * When stopped, the last result stays. Unscored. While `disabled` (audio playing) it
 * pauses and resumes afterwards. With `autoStart` it starts listening on its own; with
 * `onCommand`, saying "next" / "previous" is passed up instead of graded. The parent keys
 * it by card, so a new card starts fresh; unmounting turns the mic off.
 *
 * Without a `card` it's a mic check: it shows what was heard, ungraded. With
 * `hideControls` only the result line shows (with a small listening dot); the button and
 * mic chip come back when something's wrong (stopped, a mic or recognition error, or the
 * mic not capturing within 5 s).
 *
 * `inline` is the compact Settings check: a small button with the result beside it, the
 * mic opened only while listening (with a level bar then), and no mic chip.
 */
export default function PronunciationTester({
  card,
  settings,
  disabled = false,
  autoStart = false,
  hideControls = false,
  onResult,
  onCommand,
  onCapture,
  onSpeechStart,
  inline = false,
  warmUp = false,
  onMicSettled,
}: {
  /** The card to grade against; without one, just show what was heard (mic check). */
  card?: Card
  settings: Settings
  /** e.g. while audio plays: pauses listening and disables the button. */
  disabled?: boolean
  /** Start listening as soon as it appears. */
  autoStart?: boolean
  /** The latest graded try (null when cleared), for highlighting the card's characters. */
  onResult?: (result: MatchResult | null) => void
  /** "next" / "previous" was said (and wasn't the answer itself). */
  onCommand?: (command: VoiceCommand) => void
  /** Only the result line, unless something's wrong. */
  hideControls?: boolean
  /** The mic started capturing audio (each listen). */
  onCapture?: () => void
  /** The recognizer heard speech begin (each listen). */
  onSpeechStart?: () => void
  /** Compact: result beside the button; the mic is open (with a level bar) only while listening. */
  inline?: boolean
  /** Held before use (the drill's countdown): open the mic now, asking for permission if it
   * isn't remembered (Safari asks on each visit), so the prompt doesn't come mid-card. */
  warmUp?: boolean
  /** With warmUp: the mic is open, or failed (the error shows once it's in use). */
  onMicSettled?: () => void
}) {
  const [active, setActive] = useState(autoStart)
  const mic = useMic({ open: !inline || active })
  const [interim, setInterim] = useState('')
  const [outcome, setOutcome] = useState<Outcome>(null)
  const rec = useRef<Listening | null>(null)
  const activeRef = useRef(autoStart)
  const alive = useRef(false) // mounted (StrictMode mounts, unmounts and mounts again)
  const disabledRef = useRef(disabled)
  const graded = useRef(false) // anything graded since Say it was pressed
  const restart = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // The parent's latest callbacks: a listen outlives the render it started in.
  const parent = useRef({ onResult, onCommand, onCapture, onSpeechStart })
  useLayoutEffect(() => {
    parent.current = { onResult, onCommand, onCapture, onSpeechStart }
  })
  const [stalled, setStalled] = useState(false) // listening, but the mic never started
  const stall = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const captured = useRef(false) // the mic has captured audio since this mounted

  const finish = (message?: string) => {
    activeRef.current = false
    clearTimeout(restart.current)
    clearTimeout(stall.current)
    setActive(false)
    setInterim('')
    if (message) setOutcome({ kind: 'nothing', message })
    else if (!graded.current)
      setOutcome({ kind: 'nothing', message: "Didn't hear anything. Try again." })
  }

  const usedStream = useRef<MediaStream | null>(null) // the mic the current listen uses

  function listenOnce() {
    if (!recognizer.supported) return
    const word = card ? (settings.variant === 'zh-TW' ? card.traditional : card.simplified) : ''
    usedStream.current = mic.stream
    rlog(`tester: listen for ${word || '(mic check)'}`)
    if (!captured.current) {
      clearTimeout(stall.current)
      stall.current = setTimeout(() => setStalled(true), STALL_MS)
    }
    const l: Listening = recognizer.listen(
      {
        lang: settings.variant,
        onDevice: settings.onDevice,
        boost: settings.boost && word ? [word] : [],
        track: mic.stream?.getAudioTracks()[0],
      },
      {
        // Ignore a listen that was replaced (e.g. aborted for a new mic) or abandoned.
        onInterim: (t) => rec.current === l && setInterim(t),
        onSpeechStart: () => rec.current === l && parent.current.onSpeechStart?.(),
        onEvent: (ev) => {
          if (rec.current !== l || ev !== 'audiostart') return
          captured.current = true
          clearTimeout(stall.current)
          setStalled(false)
          parent.current.onCapture?.()
        },
        onResult: (o) => {
          if (rec.current !== l) return
          setInterim('') // show the grade now, not when the recognizer finally ends
          const heard = o.alternatives.map((a) => a.transcript)
          if (!card) {
            const text = heard[0] ?? ''
            graded.current = true
            return setOutcome({ kind: 'heard', text, pinyin: heardPinyin(text) })
          }
          const result = matchAnswer(heard, card, settings)
          const { onResult, onCommand } = parent.current
          const command = !result.correct && onCommand ? voiceCommand(heard) : null
          if (command) return onCommand?.(command)
          graded.current = true
          setOutcome({ kind: 'graded', result })
          onResult?.(result)
        },
        onEnd: (o) => {
          if (rec.current !== l || !alive.current) return
          rec.current = null
          setInterim('')
          if (!activeRef.current) return finish()
          if (o.reason === 'error') return finish(`Recognition error: ${o.error}`)
          // One utterance is over: keep listening for the next try (unless audio is playing).
          if (!disabledRef.current) restart.current = setTimeout(() => listen.current(), 100)
        },
      },
    )
    rec.current = l
  }
  // Timers and effects call the latest version (current mic, card and settings).
  const listen = useRef(listenOnce)
  useEffect(() => {
    listen.current = listenOnce
  })

  function start() {
    const old = rec.current
    rec.current = null
    old?.abort()
    graded.current = false
    activeRef.current = true
    setActive(true)
    setOutcome(null)
    onResult?.(null)
    // Not ready yet: the effect below starts listening once the mic is.
    if (!disabledRef.current && mic.ready) listenOnce()
  }

  function stop() {
    activeRef.current = false
    clearTimeout(restart.current)
    // stop() (not abort) so a result already on its way is still graded; onEnd finishes.
    if (rec.current) rec.current.stop()
    else finish()
  }

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTimeout(restart.current)
      clearTimeout(stall.current)
      const old = rec.current
      rec.current = null
      old?.abort()
    }
  }, [])

  // Start once the mic is ready (autoStart); pause while audio plays and carry on after.
  useEffect(() => {
    disabledRef.current = disabled
    rlog(
      `tester: ${disabled ? 'paused (audio)' : 'unpaused'} active=${activeRef.current} micReady=${mic.ready}`,
    )
    if (!activeRef.current || !mic.ready) return
    if (disabled) {
      clearTimeout(restart.current)
      rec.current?.abort()
    } else if (!rec.current) listen.current()
  }, [disabled, mic.ready])

  const warm = useRef({ settled: onMicSettled, enable: mic.enable })
  useLayoutEffect(() => {
    warm.current = { settled: onMicSettled, enable: mic.enable }
  })
  useEffect(() => {
    if (!warmUp) return
    const noMic = !recognizer.supported || !navigator.mediaDevices
    if (noMic || mic.stream || mic.error) return warm.current.settled?.()
    if (mic.ready && !mic.enabled) warm.current.enable() // not allowed yet: ask now
  }, [warmUp, mic.ready, mic.enabled, mic.stream, mic.error])

  // A different mic was chosen (or opened late) while listening: switch to it.
  useEffect(() => {
    if (!activeRef.current || disabledRef.current || !rec.current) return
    if (!mic.stream || usedStream.current === mic.stream) return
    const old = rec.current
    rec.current = null
    rlog('tester: mic stream changed, restarting')
    old.abort()
    listen.current()
  }, [mic.stream])

  if (!recognizer.supported)
    return (
      <p className="muted small">
        {isIOS()
          ? "Speech recognition isn't reliable on iPhone and iPad yet, so it's off here. Use Mark correct, or practise speaking on the Mac."
          : "Speech recognition isn't available in this browser."}
      </p>
    )

  const showControls = !hideControls || !active || !!mic.error || stalled
  const result = (
    <p className="tester-result" aria-live="polite">
      {!showControls && !disabled && (
        <span className="rec-dot live small-dot" role="img" aria-label="Listening" />
      )}
      {active && disabled && <span className="muted small">Paused while audio plays. </span>}
      {interim ? (
        <span className="interim">{interim}</span>
      ) : (
        <>
          {outcome?.kind === 'graded' && <Graded result={outcome.result} />}
          {outcome?.kind === 'heard' && (
            <span>
              Heard <span lang="zh">{outcome.text || '…'}</span>{' '}
              <span className="muted">{outcome.pinyin}</span>
            </span>
          )}
        </>
      )}
      {!active && outcome?.kind === 'nothing' && <span className="muted">{outcome.message}</span>}
    </p>
  )
  return (
    <div className={`tester ${inline ? 'inline' : ''}`}>
      {showControls && (
        <div className="tester-controls">
          <button
            className={`mic say-it ${active ? 'on' : ''}`}
            disabled={disabled && !active}
            onClick={active ? stop : start}
          >
            {active ? (
              <>
                {/* Pulses while the mic is live; steady while paused for audio. */}
                <span className={`rec-dot ${disabled ? '' : 'live'}`} aria-hidden="true" />
                Listening… tap to stop
              </>
            ) : card ? (
              '🎤 Say it'
            ) : (
              '🎤 Test the 中文 recognition'
            )}
          </button>
          {inline ? result : <MicChip mic={mic} />}
        </div>
      )}
      {inline && active && <MicMeter stream={mic.stream} />}
      {inline && mic.error && <p className="small err">Microphone error: {mic.error}</p>}
      {stalled && active && (
        <p className="small err">
          The mic hasn't started. Check the input, or tap to stop and start again.
        </p>
      )}
      {!inline && result}
    </div>
  )
}

function Graded({ result }: { result: MatchResult }) {
  if (result.correct)
    return (
      <span className="ok" role="status">
        ✓ Correct
        {result.heard && (
          <span className="muted">
            {' '}
            (heard <span lang="zh">{result.heard}</span> {result.heardPinyin})
          </span>
        )}
      </span>
    )
  return (
    <span className="err" role="status">
      {result.partial ? '◐ Partly right' : '✗ Not quite'}
      {result.heard && (
        <span className="muted">
          {' '}
          — heard <span lang="zh">{result.heard}</span> {result.heardPinyin}
        </span>
      )}
    </span>
  )
}
