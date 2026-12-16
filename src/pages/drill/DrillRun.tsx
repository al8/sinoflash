// A running drill: one card at a time, graded by voice, one result per card.
// Layout (thumb bar): counter · score · End on top; the card with ‹ Back on its edge and
// the fast-window bar; the result line; Skip · ( Pause ) · Say pinned at the bottom.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import CardHanzi from '../../components/CardHanzi.tsx'
import PronunciationTester from '../../components/PronunciationTester.tsx'
import { recordResult } from '../../db/results.ts'
import type { Card, Outcome, Session, Settings } from '../../db/types.ts'
import { CORRECT_OUTCOMES, SKIPPED_OUTCOMES } from '../../db/types.ts'
import { useWakeLock } from '../../hooks/useWakeLock.ts'
import { pinyinFor } from '../../lib/display.ts'
import { CardClock, correctOutcome, giveUpOutcome, OUTCOME_LABEL } from '../../lib/drill.ts'
import type { MatchResult } from '../../lib/match.ts'
import type { VoiceCommand } from '../../lib/voiceCommands.ts'
import { speak, stopSpeaking } from '../../speech/tts.ts'
import { pickVoice, useVoices } from '../../speech/voices.ts'

const SLOW = 0.5 // × the read-aloud speed

/** Characters shown (both forms when the script is Both), for the long-card font size. */
const hanziLength = (c: Card, script: Settings['script']) =>
  script === 'simplified'
    ? c.simplified.length
    : script === 'traditional' || c.simplified === c.traditional
      ? c.traditional.length
      : c.simplified.length + c.traditional.length

export default function DrillRun({
  session,
  cards,
  settings,
  onEnd,
}: {
  session: Session
  cards: Card[]
  settings: Settings
  /** The session is over (all cards done, or End): the results so far. */
  onEnd: (outcomes: (Outcome | null)[], times: number[]) => void
}) {
  const voices = useVoices()
  const [outcomes, setOutcomes] = useState<(Outcome | null)[]>(() => cards.map(() => null))
  const [times, setTimes] = useState<number[]>(() => cards.map(() => 0)) // ms on each card
  const [current, setCurrent] = useState(0) // the first unfinished card
  const [view, setView] = useState(0) // the card on screen (< current while reviewing)
  const [paused, setPaused] = useState(false)
  const [tried, setTried] = useState<MatchResult | null>(null) // latest try on the live card
  const [practice, setPractice] = useState<MatchResult | null>(null) // latest try in review
  const [tries, setTries] = useState(0)
  const [captured, setCaptured] = useState(false) // the mic has captured for the live card
  const [bar, setBar] = useState({ key: 0, elapsedMs: 0 }) // fast bar: restarted on resume
  const [speaking, setSpeaking] = useState(false)
  // When the first try began (clock time), for correct-fast: starting in time is enough.
  const [spokeAt, setSpokeAt] = useState<number | null>(null)

  const clock = useRef(new CardClock())
  const partial = useRef(false) // a try on the live card got some characters right
  const swipe = useRef<{ x: number; y: number } | null>(null)

  const total = cards.length
  const reviewing = view < current
  const live = !reviewing && current < total
  const card = cards[view] as Card | undefined
  const threshold = settings.fastThresholdMs

  /** Run the clock only while the live card is on screen, unpaused, and the mic captures. */
  const syncClock = (next: { live: boolean; paused: boolean; captured: boolean }) => {
    const running = next.live && !next.paused && next.captured
    const was = clock.current.running
    clock.current.run(running)
    if (running && !was) setBar((b) => ({ key: b.key + 1, elapsedMs: clock.current.elapsed() }))
  }

  /** The live card ends with this result; move on (or, for Say, stay on it to review). */
  function finish(outcome: Outcome, stay = false) {
    if (!live) return
    const c = cards[current]
    const timeMs = clock.current.elapsed()
    void recordResult(session.id, c.id, outcome, timeMs)
    const next = outcomes.map((o, i) => (i === current ? outcome : o))
    const nextTimes = times.map((t, i) => (i === current ? timeMs : t))
    setOutcomes(next)
    setTimes(nextTimes)
    clock.current.reset()
    partial.current = false
    setTries(0)
    setTried(null)
    setPractice(null)
    setCaptured(false)
    setSpokeAt(null)
    setCurrent(current + 1)
    if (stay) setView(current)
    else if (current + 1 >= total) onEnd(next, nextTimes)
    else setView(current + 1)
  }

  function onResult(r: MatchResult | null) {
    if (!r || !live || paused) return
    const firstTry = tries === 0
    setTries(tries + 1)
    if (r.correct) {
      const startedMs = spokeAt ?? clock.current.elapsed()
      finish(
        correctOutcome({ firstTry, falseStart: r.falseStart, startedMs, thresholdMs: threshold }),
      )
    } else {
      if (r.partial) partial.current = true
      setTried(r)
    }
  }

  const skip = () => finish(giveUpOutcome(partial.current))

  /** Say: the card counts as skipped; show and play it, and practise until Resume. */
  function say() {
    if (!live || paused) return
    const c = cards[current]
    finish(giveUpOutcome(partial.current), true)
    void play(c)
  }

  async function play(c: Card | undefined, slow = false) {
    if (!c) return
    stopSpeaking()
    setSpeaking(true)
    await speak(settings.variant === 'zh-TW' ? c.traditional : c.simplified, {
      voice: pickVoice(voices, settings.variant, settings.voiceURI),
      lang: settings.variant,
      rate: settings.rate * (slow ? SLOW : 1),
    })
    setSpeaking(false)
  }

  /** Show card i (review), or the live card again; past the end the session is over. */
  function goTo(i: number) {
    if (i < 0) return
    stopSpeaking()
    setSpeaking(false)
    setPractice(null)
    if (i >= current && current >= total) return onEnd(outcomes, times)
    const to = Math.min(i, current)
    setView(to)
    // Back to the live card: carry on (unpause, so Resume always means resume).
    if (to === current) setPaused(false)
    syncClock({ live: to === current, paused: to === current ? false : paused, captured })
  }

  function togglePause() {
    if (reviewing) return goTo(current) // the main button reads Resume while reviewing
    const p = !paused
    setPaused(p)
    syncClock({ live, paused: p, captured })
  }

  function onCapture() {
    if (!live || captured) return
    setCaptured(true)
    syncClock({ live, paused, captured: true })
  }

  /** Speech began: the first try's start time decides correct-fast. */
  function onSpeechStart() {
    if (!live || paused || tries > 0 || spokeAt !== null) return
    setSpokeAt(clock.current.elapsed())
  }

  function onCommand(c: VoiceCommand) {
    if (c === 'next' || c === 'skip' || c === 'dont-know') skip() // "previous" is ignored
  }

  // Keys: Space pause/resume, ← back, → forward while reviewing. Results are buttons only.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  useLayoutEffect(() => {
    keys.current = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('input, textarea, select, [contenteditable]')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === ' ' && !el?.closest('button')) togglePause()
      else if (e.key === 'ArrowLeft') goTo(view - 1)
      else if (e.key === 'ArrowRight' && reviewing) goTo(view + 1)
      else return
      e.preventDefault()
    }
  })
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
  useEffect(() => () => stopSpeaking(), [])
  useWakeLock(!paused)

  const done = outcomes.filter((o): o is Outcome => o !== null)
  const correct = done.filter((o) => CORRECT_OUTCOMES.includes(o)).length
  const skipped = done.filter((o) => SKIPPED_OUTCOMES.includes(o)).length
  const result = outcomes[view]
  const showWord = !(live && paused)
  const highlight = reviewing ? practice?.matched : tried?.matched

  return (
    <section className="drill">
      <div className="row drill-head">
        <h1>Drill</h1>
        <span className="muted">
          {reviewing ? 'Reviewing ' : ''}
          {Math.min(view + 1, total)} of {total}
        </span>
        <span className="score" aria-label={`${correct} correct, ${skipped} skipped`}>
          <span className="ok">✓ {correct}</span> · <span className="muted">↷ {skipped}</span>
        </span>
        <span className="spacer" />
        <button className="small" onClick={() => onEnd(outcomes, times)}>
          ■ End
        </button>
      </div>

      {card && (
        <div
          className="card-stage"
          onPointerDown={(e) => {
            swipe.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }
          }}
          onPointerUp={(e) => {
            const from = swipe.current
            swipe.current = null
            if (!from) return
            const dx = e.clientX - from.x
            const dy = e.clientY - from.y
            if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return
            if (dx > 0) goTo(view - 1)
            else if (reviewing) goTo(view + 1) // never skips the live card
          }}
        >
          <button
            className="card-nav prev"
            onClick={() => goTo(view - 1)}
            disabled={view === 0}
            aria-label="Previous card"
          >
            <span aria-hidden="true">‹</span>
            Back
          </button>

          <div className={`learn-card drill-card ${reviewing ? 'revealed' : ''}`}>
            {showWord ? (
              <CardHanzi
                card={card}
                script={settings.script}
                matched={highlight}
                className={`hanzi learn-hanzi ${hanziLength(card, settings.script) > 8 ? 'long' : ''}`}
              />
            ) : (
              <p className="muted paused-note">Paused</p>
            )}
            {reviewing && (
              <div className="learn-answer">
                <p className="pinyin">{pinyinFor(card, settings.variant)}</p>
                <p className="meaning">{card.meaning || <em className="muted">no meaning</em>}</p>
                {result && (
                  <p className={`small result-badge ${result}`}>{OUTCOME_LABEL[result]}</p>
                )}
              </div>
            )}
            {live && !captured && !paused && (
              <p className="muted small mic-wait">
                <span className="rec-dot" aria-hidden="true" /> Getting the mic ready…
              </p>
            )}
            {live && captured && !paused && tries === 0 && (
              <div
                key={bar.key}
                className="fast-bar"
                role="presentation"
                style={{
                  animationDuration: `${threshold}ms`,
                  animationDelay: `-${bar.elapsedMs}ms`,
                  // Started speaking in time: the bar stops where it was.
                  animationPlayState: spokeAt !== null ? 'paused' : undefined,
                }}
              />
            )}
          </div>

          {reviewing && (
            <button
              className="card-nav next"
              onClick={() => goTo(view + 1)}
              aria-label={view + 1 === current ? 'Resume' : 'Next card'}
            >
              <span aria-hidden="true">›</span>
              {view + 1 === current ? (current >= total ? 'Finish' : 'Resume') : 'Next'}
            </button>
          )}
        </div>
      )}

      {reviewing && (
        <div className="card-actions">
          <button onClick={() => play(card)}>
            <span aria-hidden="true">🔊</span> Play
          </button>
          <button onClick={() => play(card, true)}>
            <span aria-hidden="true">🐢</span> Slow
          </button>
        </div>
      )}

      {card && !(live && paused) && (
        <PronunciationTester
          key={`${view}-${reviewing ? 'review' : 'live'}`}
          card={card}
          settings={settings}
          disabled={speaking}
          autoStart
          hideControls
          onResult={reviewing ? setPractice : onResult}
          onCommand={live ? onCommand : undefined}
          onCapture={live ? onCapture : undefined}
          onSpeechStart={live ? onSpeechStart : undefined}
        />
      )}
      {live && tries > 0 && !paused && (
        <p className="said-right">
          <button className="link-button" onClick={() => finish('correct-manual')}>
            ✓ I said it right
          </button>
        </p>
      )}

      {/* Pinned to the bottom of the screen on a phone, within thumb reach. */}
      <div className="transport" role="toolbar" aria-label="Drill">
        <button onClick={skip} disabled={!live || paused}>
          <span aria-hidden="true">↷</span>
          Skip
        </button>
        <button
          className={`main ${paused || reviewing ? '' : 'on'}`}
          onClick={togglePause}
          aria-label={paused || reviewing ? 'Resume' : 'Pause'}
        >
          <span aria-hidden="true">{paused || reviewing ? '▶' : '⏸'}</span>
          {paused || reviewing ? 'Resume' : 'Pause'}
        </button>
        <button onClick={say} disabled={!live || paused}>
          <span aria-hidden="true">🔊</span>
          Say
        </button>
      </div>
    </section>
  )
}
