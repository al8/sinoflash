import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Card, Settings } from '../db/types.ts'
import { matchAnswer, type MatchResult } from '../lib/match.ts'
import { type VoiceCommand, voiceCommand } from '../lib/voiceCommands.ts'
import MicChip from '../speech/MicChip.tsx'
import { type Listening, webSpeechRecognizer as recognizer } from '../speech/recognizer.ts'
import { useMic } from '../speech/useMic.ts'

type Outcome = { kind: 'graded'; result: MatchResult } | { kind: 'nothing'; message: string } | null

/**
 * Press to talk: listens and grades every attempt at the card's word until stopped,
 * showing whether it was recognized, what was heard, and which characters were right.
 * When stopped, the last result stays. Unscored. While `disabled` (audio playing) it
 * pauses and resumes afterwards. With `autoStart` it starts listening on its own; with
 * `onCommand`, saying "next" / "previous" is passed up instead of graded. The parent keys
 * it by card, so a new card starts fresh; unmounting turns the mic off.
 */
export default function PronunciationTester({
  card,
  settings,
  disabled = false,
  autoStart = false,
  onResult,
  onCommand,
}: {
  card: Card
  settings: Settings
  /** e.g. while audio plays: pauses listening and disables the button. */
  disabled?: boolean
  /** Start listening as soon as it appears. */
  autoStart?: boolean
  /** The latest graded try (null when cleared), for highlighting the card's characters. */
  onResult?: (result: MatchResult | null) => void
  /** "next" / "previous" was said (and wasn't the answer itself). */
  onCommand?: (command: VoiceCommand) => void
}) {
  const mic = useMic()
  const [active, setActive] = useState(autoStart)
  const [interim, setInterim] = useState('')
  const [outcome, setOutcome] = useState<Outcome>(null)
  const rec = useRef<Listening | null>(null)
  const activeRef = useRef(autoStart)
  const alive = useRef(false) // mounted (StrictMode mounts, unmounts and mounts again)
  const disabledRef = useRef(disabled)
  const graded = useRef(false) // anything graded since Say it was pressed
  const restart = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // The parent's latest callbacks: a listen outlives the render it started in.
  const parent = useRef({ onResult, onCommand })
  useLayoutEffect(() => {
    parent.current = { onResult, onCommand }
  })

  const finish = (message?: string) => {
    activeRef.current = false
    clearTimeout(restart.current)
    setActive(false)
    setInterim('')
    if (message) setOutcome({ kind: 'nothing', message })
    else if (!graded.current)
      setOutcome({ kind: 'nothing', message: "Didn't hear anything. Try again." })
  }

  const usedStream = useRef<MediaStream | null>(null) // the mic the current listen uses

  function listenOnce() {
    if (!recognizer.supported) return
    const word = settings.variant === 'zh-TW' ? card.traditional : card.simplified
    usedStream.current = mic.stream
    const l: Listening = recognizer.listen(
      {
        lang: settings.variant,
        onDevice: settings.onDevice,
        boost: settings.boost ? [word] : [],
        track: mic.stream?.getAudioTracks()[0],
      },
      {
        // Ignore a listen that was replaced (e.g. aborted for a new mic) or abandoned.
        onInterim: (t) => rec.current === l && setInterim(t),
        onResult: (o) => {
          if (rec.current !== l) return
          setInterim('') // show the grade now, not when the recognizer finally ends
          const heard = o.alternatives.map((a) => a.transcript)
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
      const old = rec.current
      rec.current = null
      old?.abort()
    }
  }, [])

  // Start once the mic is ready (autoStart); pause while audio plays and carry on after.
  useEffect(() => {
    disabledRef.current = disabled
    if (!activeRef.current || !mic.ready) return
    if (disabled) {
      clearTimeout(restart.current)
      rec.current?.abort()
    } else if (!rec.current) listen.current()
  }, [disabled, mic.ready])

  // A different mic was chosen (or opened late) while listening: switch to it.
  useEffect(() => {
    if (!activeRef.current || disabledRef.current || !rec.current) return
    if (!mic.stream || usedStream.current === mic.stream) return
    const old = rec.current
    rec.current = null
    old.abort()
    listen.current()
  }, [mic.stream])

  if (!recognizer.supported)
    return <p className="muted small">Speech recognition isn't available in this browser.</p>

  return (
    <div className="tester">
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
          ) : (
            '🎤 Say it'
          )}
        </button>
        <MicChip mic={mic} />
      </div>
      <p className="tester-result" aria-live="polite">
        {active && disabled && <span className="muted small">Paused while audio plays. </span>}
        {interim ? (
          <span className="interim">{interim}</span>
        ) : (
          outcome?.kind === 'graded' && <Graded result={outcome.result} />
        )}
        {!active && outcome?.kind === 'nothing' && <span className="muted">{outcome.message}</span>}
      </p>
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
