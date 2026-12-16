// Learn mode: browse cards, hear them, try saying them, or let auto-play read them.
// Nothing here is recorded.
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import CardHanzi from '../components/CardHanzi.tsx'
import PronunciationTester from '../components/PronunciationTester.tsx'
import TagFilter from '../components/TagFilter.tsx'
import { listCards, tagCounts } from '../db/cards.ts'
import type { Card, Settings } from '../db/types.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { useWakeLock } from '../hooks/useWakeLock.ts'
import { autoPlay } from '../lib/autoPlay.ts'
import { pinyinFor } from '../lib/display.ts'
import type { MatchResult } from '../lib/match.ts'
import { newSeed, shuffled } from '../lib/shuffle.ts'
import type { VoiceCommand } from '../lib/voiceCommands.ts'
import { speak, stopSpeaking } from '../speech/tts.ts'
import { pickVoice, useVoices } from '../speech/voices.ts'

const SLOW = 0.5 // × the read-aloud speed

/** Characters shown on the card (both forms when the script setting is Both). */
const hanziLength = (c: Card, script: Settings['script']) =>
  script === 'simplified'
    ? c.simplified.length
    : script === 'traditional' || c.simplified === c.traditional
      ? c.traditional.length
      : c.simplified.length + c.traditional.length

type Auto = 'off' | 'playing' | 'ended'

export default function LearnPage() {
  const settings = useSettings()
  const voices = useVoices()
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [shuffle, setShuffle] = useState(false)
  const [seed, setSeed] = useState(newSeed)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [tried, setTried] = useState<MatchResult | null>(null)
  const [auto, setAuto] = useState<Auto>('off')
  const [looping, setLooping] = useState(false)

  // Oldest first, like a deck in the order words were added.
  const cards = useLiveQuery(
    async () => (await listCards({ text, tags })).reverse(),
    [text, tags.join('|')],
  )
  const counts = useLiveQuery(tagCounts, [])
  const total = useLiveQuery(async () => (await listCards()).length, [])
  const deck = cards ? (shuffle ? shuffled(cards, seed) : cards) : []
  const at = Math.min(index, Math.max(deck.length - 1, 0))
  const card: Card | undefined = deck[at]

  // Auto-play reads these between renders (it runs outside React).
  const deckRef = useRef(deck)
  const loopRef = useRef(looping)
  useEffect(() => {
    deckRef.current = deck
    loopRef.current = looping
  })
  const run = useRef<AbortController | null>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null) // touch start, for swiping
  const swiped = useRef(false)

  const zhText = (c: Card) => (settings.variant === 'zh-TW' ? c.traditional : c.simplified)
  const zhVoice = pickVoice(voices, settings.variant, settings.voiceURI)
  const enVoice = pickVoice(voices, 'en', settings.englishVoiceURI)

  const show = (i: number) => {
    setIndex(i)
    setRevealed(false)
    setTried(null)
  }

  const stopAuto = useCallback(() => {
    run.current?.abort()
    run.current = null
    stopSpeaking()
    setAuto('off')
  }, [])

  function startAuto(from: number) {
    run.current?.abort()
    stopSpeaking()
    const ctrl = new AbortController()
    run.current = ctrl
    setAuto('playing')
    void autoPlay({
      start: from,
      count: () => deckRef.current.length,
      pauseMs: settings.learnPauseMs,
      loop: () => loopRef.current,
      signal: ctrl.signal,
      onCard: show,
      onReveal: () => setRevealed(true),
      onRound: () => {
        if (!shuffle || !cards) return
        const s = newSeed()
        deckRef.current = shuffled(cards, s) // the next say() needs the new order now
        setSeed(s)
      },
      say: (i, lang) => {
        const c = deckRef.current[i]
        if (!c) return Promise.resolve()
        return lang === 'zh'
          ? speak(zhText(c), { voice: zhVoice, lang: settings.variant, rate: settings.rate })
          : speak(c.meaning || '(no meaning)', {
              voice: enVoice,
              lang: 'en-US',
              rate: settings.rate,
            })
      },
    }).then((end) => {
      if (run.current !== ctrl) return // replaced by a newer run
      run.current = null
      if (end === 'finished') setAuto('ended')
    })
  }

  /** Show card i; past either end it wraps round (last ↔ first). */
  const go = (to: number) => {
    if (deck.length === 0) return
    const i = ((to % deck.length) + deck.length) % deck.length
    if (auto === 'playing') startAuto(i)
    else {
      if (auto === 'ended') setAuto('off')
      stopSpeaking()
      show(i)
    }
  }

  // Voice commands arrive from the tester's recognizer callbacks: use the latest state.
  const onCommand = (c: VoiceCommand) => {
    if (c === 'dont-know')
      void play(true) // reveals the answer and says it slowly, once
    else go(at + (c === 'next' ? 1 : -1))
  }
  const commandRef = useRef(onCommand)
  useEffect(() => {
    commandRef.current = onCommand
  })

  async function play(slow = false) {
    if (!card) return
    setRevealed(true)
    setSpeaking(true)
    await speak(zhText(card), {
      voice: zhVoice,
      lang: settings.variant,
      rate: settings.rate * (slow ? SLOW : 1),
    })
    setSpeaking(false)
  }

  const toggleAuto = () => (auto === 'playing' ? stopAuto() : startAuto(auto === 'ended' ? 0 : at))

  // Stop everything when leaving the page.
  useEffect(() => stopAuto, [stopAuto])
  useWakeLock(auto === 'playing')

  // Keys: Space play, Enter reveal, ←/→ previous/next.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  const onKey = (e: KeyboardEvent) => {
    const el = e.target instanceof Element ? e.target : null
    if (el?.closest('input, textarea, select, [contenteditable]')) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const onControl = el?.closest('button, [role="button"]')
    if (e.key === 'ArrowLeft') go(at - 1)
    else if (e.key === 'ArrowRight') go(at + 1)
    else if (e.key === ' ' && !onControl) {
      if (auto !== 'playing') void play()
    } else if (e.key === 'Enter' && !onControl) setRevealed((r) => !r)
    else return
    e.preventDefault()
  }
  useEffect(() => {
    keys.current = onKey
  })
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const setFilter = (f: () => void) => {
    stopAuto()
    f()
    show(0)
  }

  if (total === 0)
    return (
      <section>
        <h1>Learn</h1>
        <div className="empty">
          <p className="hanzi big">学</p>
          <p>No words yet.</p>
          <p className="muted">
            Add some in the <Link to="/library">Library</Link> first.
          </p>
        </div>
      </section>
    )

  const playing = auto === 'playing'
  return (
    <section className="learn">
      <div className="row page-head">
        <h1>Learn</h1>
        <span className="muted">{deck.length > 0 && `${at + 1} of ${deck.length}`}</span>
      </div>

      <input
        type="search"
        className="search"
        placeholder="Search hanzi, pinyin or meaning"
        aria-label="Search"
        value={text}
        onChange={(e) => setFilter(() => setText(e.target.value))}
      />
      <TagFilter counts={counts} selected={tags} onChange={(t) => setFilter(() => setTags(t))} />

      {cards && !card ? (
        <p className="muted">No words match.</p>
      ) : card ? (
        <>
          {/* The card with Prev / Next on its edges; on a phone, swipe it too. */}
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
              swiped.current = true // the click that follows shouldn't flip the card
              go(at + (dx < 0 ? 1 : -1))
            }}
          >
            <button
              className="card-nav prev"
              onClick={() => go(at - 1)}
              disabled={deck.length < 2}
              aria-label="Previous card"
            >
              <span aria-hidden="true">‹</span>
              Prev
            </button>
            <div
              className={`learn-card ${revealed ? 'revealed' : ''}`}
              role="button"
              tabIndex={0}
              aria-expanded={revealed}
              aria-label={revealed ? 'Hide pinyin and meaning' : 'Show pinyin and meaning'}
              onClick={() => {
                if (swiped.current) swiped.current = false
                else setRevealed((r) => !r)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setRevealed((r) => !r)
                }
              }}
            >
              <CardHanzi
                card={card}
                script={settings.script}
                matched={tried?.matched}
                className={`hanzi learn-hanzi ${hanziLength(card, settings.script) > 8 ? 'long' : ''}`}
              />
              {revealed ? (
                <div className="learn-answer">
                  <p className="pinyin">{pinyinFor(card, settings.variant)}</p>
                  <p className="meaning">{card.meaning || <em className="muted">no meaning</em>}</p>
                  {card.notes && <p className="notes small muted">{card.notes}</p>}
                </div>
              ) : (
                <p className="muted small learn-hint">Tap to show pinyin and meaning</p>
              )}
            </div>
            <button
              className="card-nav next"
              onClick={() => go(at + 1)}
              disabled={deck.length < 2}
              aria-label="Next card"
            >
              <span aria-hidden="true">›</span>
              Next
            </button>
          </div>

          <div className="card-actions">
            <button onClick={() => play()} disabled={playing}>
              🔊 Play
            </button>
            <button onClick={() => play(true)} disabled={playing}>
              🐢 Slow
            </button>
          </div>

          {playing ? (
            <p className="muted small status-line">
              Auto-play: Chinese, meaning, Chinese, then the next card
              {looping ? ', round and round' : ''}. The mic is off.
            </p>
          ) : (
            <PronunciationTester
              key={card.id}
              card={card}
              settings={settings}
              disabled={speaking}
              autoStart
              onResult={(r) => {
                setTried(r)
                if (r?.correct) setRevealed(true)
              }}
              onCommand={(c) => commandRef.current(c)}
            />
          )}
          {auto === 'ended' && (
            <p className="muted small status-line" role="status">
              Reached the end. Turn on 🔁 Loop to keep going round.
            </p>
          )}

          {/* Pinned to the bottom of the screen, within thumb reach on a phone. */}
          <div className="transport" role="toolbar" aria-label="Auto-play">
            <button
              className={`toggle ${shuffle ? 'on' : ''}`}
              aria-pressed={shuffle}
              onClick={() => {
                stopAuto()
                if (!shuffle) setSeed(newSeed())
                setShuffle(!shuffle)
                show(0)
              }}
            >
              <span aria-hidden="true">🔀</span>
              Shuffle
            </button>
            <button
              className={`main ${playing ? 'on' : ''}`}
              onClick={toggleAuto}
              aria-label={playing ? 'Stop auto-play' : 'Auto-play'}
            >
              <span aria-hidden="true">{playing ? '⏸' : '▶'}</span>
              {playing ? 'Stop' : 'Auto-play'}
            </button>
            <button
              className={`toggle ${looping ? 'on' : ''}`}
              aria-pressed={looping}
              title="Auto-play starts over at the end (reshuffled if shuffle is on)"
              onClick={() => {
                loopRef.current = !looping // a running auto-play sees it at the end
                setLooping(!looping)
              }}
            >
              <span aria-hidden="true">🔁</span>
              Loop
            </button>
          </div>

          <p className="muted small keys">
            Keys: <kbd>Space</kbd> play · <kbd>Enter</kbd> show/hide · <kbd>←</kbd> <kbd>→</kbd>{' '}
            previous/next
          </p>
        </>
      ) : null}
    </section>
  )
}
