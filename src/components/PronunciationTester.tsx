import { useEffect, useRef, useState } from 'react'
import type { Card, Settings } from '../db/types.ts'
import { matchAnswer, type MatchResult } from '../lib/match.ts'
import MicChip from '../speech/MicChip.tsx'
import { type Listening, webSpeechRecognizer as recognizer } from '../speech/recognizer.ts'
import { useMic } from '../speech/useMic.ts'

type Outcome = { kind: 'graded'; result: MatchResult } | { kind: 'nothing'; message: string } | null

/**
 * Press to talk: listens and grades every attempt at the card's word until stopped,
 * showing whether it was recognized, what was heard, and which characters were right.
 * When stopped, the last result stays. Unscored. While `disabled` (audio playing) it
 * pauses and resumes afterwards. The parent keys it by card, so a new card starts fresh;
 * unmounting turns the mic off.
 */
export default function PronunciationTester({
  card,
  settings,
  disabled = false,
  onResult,
}: {
  card: Card
  settings: Settings
  /** e.g. while audio plays: pauses listening and disables the button. */
  disabled?: boolean
  /** The latest graded try (null when cleared), for highlighting the card's characters. */
  onResult?: (result: MatchResult | null) => void
}) {
  const mic = useMic()
  const [active, setActive] = useState(false)
  const [interim, setInterim] = useState('')
  const [outcome, setOutcome] = useState<Outcome>(null)
  const rec = useRef<Listening | null>(null)
  const activeRef = useRef(false)
  const disabledRef = useRef(disabled)
  const graded = useRef(false) // anything graded since Say it was pressed
  const restart = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const finish = (message?: string) => {
    activeRef.current = false
    clearTimeout(restart.current)
    setActive(false)
    setInterim('')
    if (message) setOutcome({ kind: 'nothing', message })
    else if (!graded.current)
      setOutcome({ kind: 'nothing', message: "Didn't hear anything. Try again." })
  }

  function listenOnce() {
    const word = settings.variant === 'zh-TW' ? card.traditional : card.simplified
    rec.current = recognizer.listen(
      {
        lang: settings.variant,
        onDevice: settings.onDevice,
        boost: settings.boost ? [word] : [],
        track: mic.stream?.getAudioTracks()[0],
      },
      {
        onInterim: setInterim,
        onResult: (o) => {
          const result = matchAnswer(
            o.alternatives.map((a) => a.transcript),
            card,
            settings,
          )
          graded.current = true
          setOutcome({ kind: 'graded', result })
          onResult?.(result)
        },
        onEnd: (o) => {
          rec.current = null
          setInterim('')
          if (!activeRef.current) return finish()
          if (o.reason === 'error') return finish(`Recognition error: ${o.error}`)
          // One utterance is over: keep listening for the next try (unless audio is playing).
          if (!disabledRef.current) restart.current = setTimeout(listenOnce, 100)
        },
      },
    )
  }

  function start() {
    rec.current?.abort()
    graded.current = false
    activeRef.current = true
    setActive(true)
    setOutcome(null)
    onResult?.(null)
    if (!disabledRef.current) listenOnce()
  }

  function stop() {
    activeRef.current = false
    clearTimeout(restart.current)
    // stop() (not abort) so a result already on its way is still graded; onEnd finishes.
    if (rec.current) rec.current.stop()
    else finish()
  }

  // Pause while audio plays; carry on afterwards.
  useEffect(() => {
    disabledRef.current = disabled
    if (!activeRef.current) return
    if (disabled) {
      clearTimeout(restart.current)
      rec.current?.abort()
    } else if (!rec.current) listenOnce()
    // listenOnce reads the latest props; only `disabled` should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled])

  useEffect(
    () => () => {
      activeRef.current = false
      clearTimeout(restart.current)
      rec.current?.abort()
    },
    [],
  )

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
          {active ? '● Listening… tap to stop' : '🎤 Say it'}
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
        {result.heard && <span className="muted"> (heard {result.heard})</span>}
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
