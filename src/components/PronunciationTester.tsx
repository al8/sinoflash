import { useEffect, useRef, useState } from 'react'
import type { Card, Settings } from '../db/types.ts'
import { matchAnswer, type MatchResult } from '../lib/match.ts'
import MicMeter from '../speech/MicMeter.tsx'
import { type Listening, webSpeechRecognizer as recognizer } from '../speech/recognizer.ts'
import { useMic } from '../speech/useMic.ts'

type Outcome = { kind: 'graded'; result: MatchResult } | { kind: 'nothing'; message: string } | null

/**
 * Press to talk: say the card's word and see whether it was recognized, what was heard,
 * and which characters were right. Unscored. The parent keys it by card, so a new card
 * starts fresh; unmounting turns the mic off.
 */
export default function PronunciationTester({
  card,
  settings,
  disabled = false,
  onResult,
}: {
  card: Card
  settings: Settings
  /** e.g. while audio plays: stops listening and disables the button. */
  disabled?: boolean
  /** The latest graded try (null when cleared), for highlighting the card's characters. */
  onResult?: (result: MatchResult | null) => void
}) {
  const mic = useMic()
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [outcome, setOutcome] = useState<Outcome>(null)
  const rec = useRef<Listening | null>(null)

  useEffect(() => () => rec.current?.abort(), [])
  useEffect(() => {
    if (disabled) rec.current?.abort()
  }, [disabled])

  function start() {
    rec.current?.abort()
    setOutcome(null)
    onResult?.(null)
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
          setOutcome({ kind: 'graded', result })
          onResult?.(result)
        },
        onEnd: (o) => {
          rec.current = null
          setListening(false)
          setInterim('')
          if (o.reason === 'no-speech')
            setOutcome({ kind: 'nothing', message: "Didn't hear anything. Try again." })
          else if (o.reason === 'no-result')
            setOutcome({ kind: 'nothing', message: "Couldn't make that out. Try again." })
          else if (o.reason === 'error')
            setOutcome({ kind: 'nothing', message: `Recognition error: ${o.error}` })
        },
      },
    )
    setListening(true)
  }

  if (!recognizer.supported)
    return <p className="muted small">Speech recognition isn't available in this browser.</p>

  return (
    <div className="tester">
      <div className="row">
        <button
          className={`mic ${listening ? 'on' : ''}`}
          disabled={disabled}
          onClick={listening ? () => rec.current?.stop() : start}
        >
          {listening ? '● Listening… (tap to stop)' : '🎤 Say it'}
        </button>
        {interim && <span className="interim">{interim}</span>}
        {!listening && outcome?.kind === 'graded' && <Graded result={outcome.result} />}
        {!listening && outcome?.kind === 'nothing' && (
          <span className="muted">{outcome.message}</span>
        )}
      </div>
      {mic.stream ? (
        <MicMeter stream={mic.stream} />
      ) : (
        !mic.enabled && (
          <button className="link-button small" onClick={mic.enable}>
            Show mic level
          </button>
        )
      )}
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
