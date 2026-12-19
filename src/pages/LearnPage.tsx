// Learn mode: browse cards, hear them, try saying them, or let passive learning read them.
// Nothing here is recorded.
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import CardHanzi from '../components/CardHanzi.tsx'
import PronunciationTester from '../components/PronunciationTester.tsx'
import FlagFilter from '../components/FlagFilter.tsx'
import DeckPicker from '../components/DeckPicker.tsx'
import TagFilter from '../components/TagFilter.tsx'
import { listCards, tagCounts } from '../db/cards.ts'
import { listDecks, listSharedDecks, liveDeckId } from '../db/decks.ts'
import { deckFromLink } from '../lib/cardFilter.ts'
import type { Card, CardFlag, Settings } from '../db/types.ts'
import { useSettings } from '../hooks/useSettings.ts'
import { useRecentActivity, useStudyTime } from '../hooks/useStudyTime.ts'
import { useWakeLock } from '../hooks/useWakeLock.ts'
import { autoPlay } from '../lib/autoPlay.ts'
import { pinyinFor } from '../lib/display.ts'
import type { MatchResult } from '../lib/match.ts'
import { newSeed, shuffled, withFirst } from '../lib/shuffle.ts'
import type { VoiceCommand } from '../lib/voiceCommands.ts'
import { speak, stopSpeaking } from '../speech/tts.ts'
import { pickVoice, useVoices } from '../speech/voices.ts'

const SLOW = 0.5 // × the read-aloud speed
const ADVANCE_MS = 3000 // Say it and advance: from a correct answer to the next card

/** Characters shown on the card (both forms when the script setting is Both). */
const hanziLength = (c: Card, script: Settings['script']) =>
  script === 'simplified'
    ? c.simplified.length
    : script === 'traditional' || c.simplified === c.traditional
      ? c.traditional.length
      : c.simplified.length + c.traditional.length

type Auto = 'off' | 'playing' | 'ended'
/** A shuffled order: its seed, and the card kept first (the one showing when shuffled). */
type Order = { seed: number; first?: string }
const shuffledDeck = (cs: Card[], o: Order) => withFirst(shuffled(cs, o.seed), o.first)

export default function LearnPage() {
  const settings = useSettings()
  const voices = useVoices()
  // A deck from the link (?deck=…, e.g. from a shared deck's page), else all words.
  const [chosenDeck, setDeck] = useState<string | undefined>(deckFromLink)
  const [text, setText] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [flags, setFlags] = useState<CardFlag[]>([])
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [shuffle, setShuffle] = useState(false)
  const [order, setOrder] = useState<Order>(() => ({ seed: newSeed() }))
  const [index, setIndex] = useState(0)
  // The answer (pinyin + meaning). Once shown it stays shown until the next card.
  const [revealed, setRevealed] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [tried, setTried] = useState<MatchResult | null>(null)
  const [auto, setAuto] = useState<Auto>('off')
  // Study time: passive learning in its own bucket; otherwise active while there's activity.
  const activity = useRecentActivity()
  useStudyTime('passive', auto === 'playing')
  useStudyTime('learn', auto !== 'playing' && activity.active)
  const [looping, setLooping] = useState(false)
  // Say it and advance: listen on each card, and after a correct answer move on. Off when
  // Learn opens, so the mic isn't used until asked for.
  const [sayIt, setSayIt] = useState(false)
  const [advancing, setAdvancing] = useState<string | null>(null) // card counting down

  // In card-number order (1 = oldest, unless renumbered in the Library).
  const decks = useLiveQuery(listDecks, [])
  const shared = useLiveQuery(listSharedDecks, [])
  const deckId = liveDeckId(decks, chosenDeck, shared) // a deleted deck drops back to all words
  const cards = useLiveQuery(
    () => listCards({ text, tags, flags, deckId }),
    [text, tags.join('|'), flags.join('|'), deckId],
  )
  const counts = useLiveQuery(() => tagCounts(deckId), [deckId])
  const total = useLiveQuery(async () => (await listCards()).length, [])
  const deck = cards ? (shuffle ? shuffledDeck(cards, order) : cards) : []
  const filtering = !!deckId || text.trim() !== '' || tags.length > 0 || flags.length > 0
  const at = Math.min(index, Math.max(deck.length - 1, 0))
  const card: Card | undefined = deck[at]

  // Passive learning reads these between renders (it runs outside React).
  const deckRef = useRef(deck)
  const loopRef = useRef(looping)
  const shuffleRef = useRef(shuffle)
  const cardsRef = useRef(cards)
  const playingCard = useRef<Card | null>(null) // the card passive learning is on
  useEffect(() => {
    deckRef.current = deck
    loopRef.current = looping
    shuffleRef.current = shuffle
    cardsRef.current = cards
  })
  const run = useRef<AbortController | null>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null) // touch start, for swiping
  const swiped = useRef(false)

  const zhText = (c: Card) => (settings.variant === 'zh-TW' ? c.traditional : c.simplified)
  const zhVoice = pickVoice(voices, settings.variant, settings.voiceURI)
  const enVoice = pickVoice(voices, 'en', settings.englishVoiceURI)

  const show = (i: number) => {
    setIndex(i)
    setAdvancing(null)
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
    // Passive learning and Say it and advance don't mix: it turns listening off.
    setSayIt(false)
    setAdvancing(null)
    void autoPlay({
      start: from,
      count: () => deckRef.current.length,
      pauseMs: settings.learnPauseMs,
      loop: () => loopRef.current,
      signal: ctrl.signal,
      onCard: (i) => {
        playingCard.current = deckRef.current[i] ?? null
        show(i)
      },
      onReveal: () => setRevealed(true),
      // A full pass is done and Loop is on: with Shuffle on, reshuffle for the next round.
      onRound: () => {
        const cs = cardsRef.current
        if (!shuffleRef.current || !cs) return
        const o = { seed: newSeed() }
        deckRef.current = shuffledDeck(cs, o) // the next card needs the new order now
        setOrder(o)
      },
      // Shuffle may have been toggled mid-run: carry on after the current card's new place.
      next: (i) => {
        const pos = deckRef.current.findIndex((c) => c.id === playingCard.current?.id)
        return (pos < 0 ? i : pos) + 1
      },
      say: (_i, lang) => {
        const c = playingCard.current
        if (!c) return Promise.resolve()
        return lang === 'zh'
          ? speak(zhText(c), { voice: zhVoice, lang: settings.variant, rate: settings.rate })
          : speak(c.meaning || '(no meaning)', {
              voice: enVoice,
              lang: 'en-US',
              rate: settings.englishRate,
            })
      },
    }).then((end) => {
      if (run.current !== ctrl) return // replaced by a newer run
      run.current = null
      if (end === 'finished') setAuto('ended')
    })
  }

  /** Shuffle on (a fresh order, the current card first) or off (the order added). The same
   * card stays showing, and passive learning carries on in the new order. */
  function toggleShuffle() {
    if (!cards) return
    const on = !shuffle
    const o: Order = { seed: newSeed(), first: card?.id }
    const next = on ? shuffledDeck(cards, o) : cards
    deckRef.current = next
    shuffleRef.current = on
    if (on) setOrder(o)
    setShuffle(on)
    setIndex(
      Math.max(
        0,
        next.findIndex((c) => c.id === card?.id),
      ),
    )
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

  /** Next button and swipe: first show the answer, then move on. Once the answer has been
   * shown on this card (by any means), or during passive learning, it's Next.
   * (→ moves on at once.) */
  const nextReady = revealed || auto === 'playing'
  const counting = !!card && advancing === card.id && auto !== 'playing'
  const forward = () => (nextReady ? go(at + 1) : setRevealed(true))

  // Voice commands arrive from the tester's recognizer callbacks: use the latest state.
  const onCommand = (c: VoiceCommand) => {
    if (c === 'dont-know')
      void play(true) // reveals the answer and says it slowly, once
    else go(at + (c === 'previous' ? -1 : 1)) // next or skip
  }
  // Say it and advance: after a correct answer, go to the next card in 3 s (the Next button
  // brightens as it counts down). Pressing any button or key cancels it.
  const advance = useRef(() => {})
  useLayoutEffect(() => {
    advance.current = () => go(at + 1)
  })
  useEffect(() => {
    if (!counting) return
    const t = setTimeout(() => advance.current(), ADVANCE_MS)
    const cancel = (e: Event) => {
      if (
        e.type === 'keydown' ||
        (e.target instanceof Element && e.target.closest('button, [role="button"], a, input'))
      )
        setAdvancing(null)
    }
    window.addEventListener('pointerdown', cancel, true)
    window.addEventListener('keydown', cancel, true)
    return () => {
      clearTimeout(t)
      window.removeEventListener('pointerdown', cancel, true)
      window.removeEventListener('keydown', cancel, true)
    }
  }, [counting])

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

  // Keys: Space play, Enter show the answer, ←/→ previous/next, S shuffle.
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
    } else if (e.key === 'Enter' && !onControl) setRevealed(true)
    else if (e.key === 's' || e.key === 'S') toggleShuffle()
    else return
    e.preventDefault()
  }
  // Synced before paint, so a key pressed right after a render sees the new state.
  useLayoutEffect(() => {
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
      <div className="row page-head learn-head">
        <h1>Learn</h1>
        {/* The card's place in card-number order, even when shuffled. */}
        <span className="muted">
          {card && cards && `${cards.findIndex((c) => c.id === card.id) + 1} of ${cards.length}`}
        </span>
        <span className="spacer" />
        {/* Phones only: search and tags fold away to leave room for the card. */}
        <button
          className="filter-toggle"
          aria-expanded={filtersOpen}
          aria-controls="learn-filters"
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <span aria-hidden="true">🔍</span> Filter
          {filtering && <span className="filter-dot" aria-label="(on)" />}
        </button>
      </div>

      <div id="learn-filters" className={`learn-filters ${filtersOpen ? 'open' : ''}`}>
        {(decks?.length ?? 0) + (shared?.length ?? 0) > 0 && (
          <DeckPicker
            decks={decks}
            shared={shared}
            value={deckId}
            onChange={(d) =>
              setFilter(() => {
                setDeck(d)
                setTags([]) // tags are counted within the deck
              })
            }
          />
        )}
        <input
          type="search"
          className="search"
          placeholder="Search hanzi, pinyin or meaning"
          aria-label="Search"
          value={text}
          onChange={(e) => setFilter(() => setText(e.target.value))}
        />
        <TagFilter counts={counts} selected={tags} onChange={(t) => setFilter(() => setTags(t))} />
        <FlagFilter selected={flags} onChange={(f) => setFilter(() => setFlags(f))} />
      </div>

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
              if (dx < 0) forward()
              else go(at - 1)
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
              role={revealed ? undefined : 'button'}
              tabIndex={revealed ? undefined : 0}
              aria-label={revealed ? undefined : 'Show pinyin and meaning'}
              onClick={() => {
                if (swiped.current) swiped.current = false
                else setRevealed(true)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setRevealed(true)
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
            {nextReady ? (
              <button
                className={`card-nav next ${counting ? 'advancing' : ''}`}
                onClick={forward}
                disabled={deck.length < 2}
                aria-label="Next card"
              >
                <span aria-hidden="true">›</span>
                Next
              </button>
            ) : (
              <button className="card-nav next show" onClick={forward} aria-label="Show answer">
                <span aria-hidden="true">👁</span>
                Show
              </button>
            )}
          </div>

          <div className="card-actions">
            <button onClick={() => play()} disabled={playing}>
              <span aria-hidden="true">🔊</span> Play
            </button>
            <button onClick={() => play(true)} disabled={playing}>
              <span aria-hidden="true">🐢</span> Slow
            </button>
            <button
              className={`toggle ${shuffle ? 'on' : ''}`}
              aria-pressed={shuffle}
              title="Shuffle the cards (S)"
              onClick={toggleShuffle}
            >
              <span aria-hidden="true">🔀</span> Shuffle
            </button>
            <button
              className={`toggle say-advance ${sayIt ? 'on' : ''}`}
              aria-pressed={sayIt}
              disabled={playing}
              title={
                playing
                  ? 'Not during passive learning'
                  : 'Listen on each card; after a correct answer, go to the next in 3 seconds (any button or key cancels)'
              }
              onClick={() => {
                setSayIt(!sayIt)
                setAdvancing(null)
              }}
            >
              <span aria-hidden="true">🎤</span> Say it and advance
            </button>
          </div>

          {playing ? (
            <p className="muted small status-line">
              Passive learning: Chinese, meaning, Chinese, then the next
              {shuffle ? ' shuffled' : ''} card
              {looping ? ', round and round' : ''}. The mic is off.
            </p>
          ) : (
            sayIt && (
              <PronunciationTester
                key={card.id}
                card={card}
                settings={settings}
                disabled={speaking}
                autoStart
                hideControls
                onResult={(r) => {
                  setTried(r)
                  if (r?.correct) setRevealed(true)
                  if (r?.correct) setAdvancing(card.id)
                }}
                onCommand={(c) => commandRef.current(c)}
                onSpeechStart={activity.ping}
              />
            )
          )}
          {auto === 'ended' && (
            <p className="muted small status-line" role="status">
              Reached the end. Turn on 🔁 Loop to keep going round.
            </p>
          )}

          {/* Pinned to the bottom of the screen, within thumb reach on a phone. */}
          <div className="transport" role="toolbar" aria-label="Passive learning">
            <span aria-hidden="true" />
            <button
              className={`main ${playing ? 'on' : ''}`}
              onClick={toggleAuto}
              aria-label={playing ? 'Stop passive learning' : 'Passive learning'}
              title="Reads each card aloud: Chinese, meaning, Chinese"
            >
              <span aria-hidden="true">{playing ? '⏸' : '▶'}</span>
              {playing ? 'Stop' : 'Passive learning'}
            </button>
            <button
              className={`toggle ${looping ? 'on' : ''}`}
              aria-pressed={looping}
              title="Passive learning starts over at the end (reshuffled if Shuffle is on)"
              onClick={() => {
                loopRef.current = !looping // a running pass sees it at the end
                setLooping(!looping)
              }}
            >
              <span aria-hidden="true">🔁</span>
              Loop
            </button>
          </div>

          <p className="muted small keys">
            Keys: <kbd>Space</kbd> play · <kbd>Enter</kbd> show · <kbd>←</kbd> <kbd>→</kbd>{' '}
            previous/next · <kbd>S</kbd> shuffle
          </p>
        </>
      ) : null}
    </section>
  )
}
