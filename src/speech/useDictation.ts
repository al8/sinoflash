import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Variant } from '../db/types.ts'
import { type Listening, webSpeechRecognizer as recognizer } from './recognizer.ts'
import { type MicState, useMic } from './useMic.ts'

export interface Dictation {
  supported: boolean
  active: boolean
  start: () => void
  stop: () => void
  /** What's being heard so far ('' when nothing). */
  interim: string
  /** Why the last listen ended without a word, or an error, until the next start. */
  note: string | null
  mic: MicState
}

/**
 * Dictating words: listens in the selected variant and passes each thing said (the
 * recognizer's guesses, best first) to `onPhrase`. The mic opens only while listening.
 * With `continuous` it keeps listening for the next word until stopped; otherwise it
 * stops after one. Unmounting stops it.
 */
export function useDictation({
  lang,
  onDevice = false,
  continuous = false,
  onPhrase,
}: {
  lang: Variant
  onDevice?: boolean
  continuous?: boolean
  onPhrase: (heard: string[]) => void
}): Dictation {
  const [active, setActive] = useState(false)
  const mic = useMic({ open: active })
  const [interim, setInterim] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const rec = useRef<Listening | null>(null)
  const activeRef = useRef(false)
  const gotWord = useRef(false)
  const restart = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef({ lang, onDevice, continuous, onPhrase, stream: mic.stream })
  useLayoutEffect(() => {
    latest.current = { lang, onDevice, continuous, onPhrase, stream: mic.stream }
  })

  const finish = (message: string | null = null) => {
    activeRef.current = false
    clearTimeout(restart.current)
    setActive(false)
    setInterim('')
    setNote(message ?? (gotWord.current ? null : "Didn't hear anything. Try again."))
  }
  const finishRef = useRef(finish)
  useLayoutEffect(() => {
    finishRef.current = finish
  })

  const listen = useRef(() => {})
  useLayoutEffect(() => {
    listen.current = () => {
      const { lang, onDevice, stream } = latest.current
      const l: Listening = recognizer.listen(
        { lang, onDevice, track: stream?.getAudioTracks()[0] },
        {
          onInterim: (t) => rec.current === l && setInterim(t),
          onResult: (o) => {
            if (rec.current !== l) return
            setInterim('')
            const heard = o.alternatives.map((a) => a.transcript).filter(Boolean)
            if (!heard.length) return
            gotWord.current = true
            latest.current.onPhrase(heard)
          },
          onEnd: (o) => {
            if (rec.current !== l) return
            rec.current = null
            setInterim('')
            if (!activeRef.current) return finishRef.current()
            if (o.reason === 'error') return finishRef.current(`Recognition error: ${o.error}`)
            if (!latest.current.continuous) return finishRef.current()
            restart.current = setTimeout(() => activeRef.current && listen.current(), 100)
          },
        },
      )
      rec.current = l
    }
  })

  function start() {
    if (!recognizer.supported || activeRef.current) return
    gotWord.current = false
    activeRef.current = true
    setNote(null)
    setActive(true)
  }

  function stop() {
    if (!activeRef.current) return
    activeRef.current = false
    clearTimeout(restart.current)
    // stop() (not abort) keeps a word already on its way; onEnd then finishes.
    if (rec.current) rec.current.stop()
    else finish()
  }

  // Start listening once the mic has opened (so the chosen input is used).
  useEffect(() => {
    if (active && mic.ready && !rec.current && activeRef.current) listen.current()
  }, [active, mic.ready])

  useEffect(
    () => () => {
      activeRef.current = false
      clearTimeout(restart.current)
      const old = rec.current
      rec.current = null
      old?.abort()
    },
    [],
  )

  return {
    supported: recognizer.supported,
    active,
    start,
    stop,
    interim,
    note: note ?? (mic.error ? `Microphone error: ${mic.error}` : null),
    mic,
  }
}
