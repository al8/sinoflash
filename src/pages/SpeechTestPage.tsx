// Throwaway diagnostics page (CP1): can this browser/device recognize Mandarin well
// enough, and which TTS voices does it have? Not part of the real drill code.
import { useEffect, useRef, useState } from 'react'
import { toPinyinSyllables, toSimplified, toTraditional } from '../lib/chinese.ts'

type Variant = 'zh-TW' | 'zh-CN'

interface Alt {
  transcript: string
  confidence: number
}
interface Run {
  id: number
  variant: Variant
  target: Sample | null
  alternatives: Alt[]
  /** ms from pressing Listen to the final result */
  totalMs: number | null
  /** ms from when speech was detected to the final result */
  afterSpeechMs: number | null
  error?: string
}

interface Sample {
  hanzi: string
  pinyin: Record<Variant, string>
  meaning: string
}
// Readings differ between Taiwan and Mainland for some words (e.g. 垃圾).
const SAMPLES: Sample[] = [
  { hanzi: '你好', pinyin: { 'zh-TW': 'nǐ hǎo', 'zh-CN': 'nǐ hǎo' }, meaning: 'hello' },
  { hanzi: '謝謝', pinyin: { 'zh-TW': 'xiè xie', 'zh-CN': 'xiè xie' }, meaning: 'thank you' },
  { hanzi: '是', pinyin: { 'zh-TW': 'shì', 'zh-CN': 'shì' }, meaning: 'to be; yes' },
  { hanzi: '行', pinyin: { 'zh-TW': 'xíng', 'zh-CN': 'xíng' }, meaning: 'OK; to walk' },
  // 行 alone often returns nothing; these test whether context helps.
  { hanzi: '不行', pinyin: { 'zh-TW': 'bù xíng', 'zh-CN': 'bù xíng' }, meaning: 'no way; not OK' },
  {
    hanzi: '行不行',
    pinyin: { 'zh-TW': 'xíng bù xíng', 'zh-CN': 'xíng bù xíng' },
    meaning: 'OK or not?',
  },
  { hanzi: '垃圾', pinyin: { 'zh-TW': 'lè sè', 'zh-CN': 'lā jī' }, meaning: 'garbage' },
  {
    hanzi: '我想喝茶',
    pinyin: { 'zh-TW': 'wǒ xiǎng hē chá', 'zh-CN': 'wǒ xiǎng hē chá' },
    meaning: 'I want to drink tea',
  },
  {
    hanzi: '我們明天見',
    pinyin: { 'zh-TW': 'wǒmen míngtiān jiàn', 'zh-CN': 'wǒmen míngtiān jiàn' },
    meaning: 'see you tomorrow',
  },
]
// Rough lenient check for this page only (the real matcher comes in CP4):
// compare toneless pinyin, accepting either the Taiwan or the Mainland reading.
const stripTones = (p: string) =>
  p
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z]/gi, '')
    .toLowerCase()
function matchIndex(target: Sample, alternatives: Alt[]): number {
  const wanted = new Set(Object.values(target.pinyin).map(stripTones))
  return alternatives.findIndex((a) =>
    wanted.has(stripTones(toPinyinSyllables(a.transcript, { tones: false }).join(''))),
  )
}

const PREFERRED_VOICE: Record<Variant, string> = { 'zh-TW': 'Meijia', 'zh-CN': 'Tingting' }

const RecognitionCtor =
  typeof window !== 'undefined'
    ? (window.SpeechRecognition ?? window.webkitSpeechRecognition)
    : undefined

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}

export default function SpeechTestPage() {
  const [variant, setVariant] = useState<Variant>('zh-TW')
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [runs, setRuns] = useState<Run[]>([])
  const [log, setLog] = useState<string[]>([])
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voiceURI, setVoiceURI] = useState('')
  const [ttsText, setTtsText] = useState('你好，我們明天見')
  const [rate, setRate] = useState(0.9)
  const [target, setTarget] = useState<Sample | null>(null)
  const recRef = useRef<SpeechRecognition | null>(null)

  const addLog = (msg: string) =>
    setLog((l) => [`${new Date().toISOString().slice(11, 23)}  ${msg}`, ...l].slice(0, 60))

  // TTS voices load asynchronously in most browsers.
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const load = () =>
      setVoices(speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('zh')))
    load()
    speechSynthesis.addEventListener('voiceschanged', load)
    return () => speechSynthesis.removeEventListener('voiceschanged', load)
  }, [])

  // Default voice for the variant: preferred macOS voice, then same locale, then any zh.
  // An explicit pick (voiceURI) wins; switching variant resets to the default.
  const defaultVoice =
    voices.find((v) => v.name.includes(PREFERRED_VOICE[variant])) ??
    voices.find((v) => v.lang.replace('_', '-') === variant) ??
    voices[0]
  const selectedURI = voiceURI || defaultVoice?.voiceURI || ''

  useEffect(() => () => recRef.current?.abort(), [])

  function listen() {
    if (!RecognitionCtor) return
    recRef.current?.abort()
    const rec = new RecognitionCtor()
    rec.lang = variant
    rec.continuous = false
    rec.interimResults = true
    rec.maxAlternatives = 5
    const startedAt = performance.now()
    let speechStartAt: number | null = null
    let finished = false
    const finish = (run: Omit<Run, 'id' | 'variant' | 'target'>) => {
      if (finished) return
      finished = true
      setRuns((r) => [{ id: Date.now(), variant, target, ...run }, ...r].slice(0, 20))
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
      rec.addEventListener(ev, () =>
        addLog(`${ev} (+${Math.round(performance.now() - startedAt)} ms)`),
      )
    rec.addEventListener('speechstart', () => {
      speechStartAt = performance.now()
      addLog(`speechstart (+${Math.round(speechStartAt - startedAt)} ms)`)
    })
    rec.addEventListener('result', (e) => {
      const result = e.results[e.results.length - 1]
      if (!result.isFinal) {
        setInterim(result[0].transcript)
        return
      }
      const alternatives: Alt[] = []
      for (let i = 0; i < result.length; i++)
        alternatives.push({ transcript: result[i].transcript, confidence: result[i].confidence })
      const now = performance.now()
      addLog(`final result: ${alternatives.map((a) => a.transcript).join(' | ')}`)
      finish({
        alternatives,
        totalMs: Math.round(now - startedAt),
        afterSpeechMs: speechStartAt === null ? null : Math.round(now - speechStartAt),
      })
    })
    rec.addEventListener('nomatch', () => {
      addLog('nomatch')
      finish({ ...noResult, error: 'no match' })
    })
    rec.addEventListener('error', (e) => {
      addLog(`error: ${e.error}${e.message ? ` (${e.message})` : ''}`)
      if (e.error !== 'aborted') finish({ ...noResult, error: e.error })
    })
    rec.addEventListener('end', () => {
      addLog('end')
      // Chrome sometimes ends with no result, no nomatch and no error: record that too.
      finish({
        ...noResult,
        error: speechStartAt === null ? 'no speech detected' : 'heard speech but returned nothing',
      })
      setListening(false)
      setInterim('')
    })
    recRef.current = rec
    setListening(true)
    try {
      rec.start()
    } catch (err) {
      addLog(`start() threw: ${String(err)}`)
      setListening(false)
    }
  }

  function speak(text: string) {
    if (!('speechSynthesis' in window)) return
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    const voice = voices.find((v) => v.voiceURI === selectedURI)
    if (voice) u.voice = voice
    u.lang = voice?.lang ?? variant
    u.rate = rate
    u.addEventListener('error', (e) => addLog(`tts error: ${e.error}`))
    speechSynthesis.speak(u)
  }

  const env: [string, string][] = [
    ['Secure context (mic allowed)', window.isSecureContext ? 'yes' : 'NO'],
    [
      'SpeechRecognition',
      window.SpeechRecognition
        ? 'yes (standard)'
        : window.webkitSpeechRecognition
          ? 'yes (webkit)'
          : 'NOT SUPPORTED',
    ],
    [
      'speechSynthesis',
      'speechSynthesis' in window ? `yes, ${voices.length} Chinese voices` : 'NOT SUPPORTED',
    ],
    ['Installed app (standalone)', isStandalone() ? 'yes' : 'no (browser tab)'],
    ['User agent', navigator.userAgent],
  ]

  return (
    <section className="speech-test">
      <h1>Speech test</h1>
      <p className="muted">
        Diagnostics for CP1: check Mandarin recognition and read-aloud voices on this device.
      </p>

      <table className="env">
        <tbody>
          {env.map(([k, v]) => (
            <tr key={k}>
              <th>{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="row">
        <label>
          Variant{' '}
          <select
            value={variant}
            onChange={(e) => {
              setVariant(e.target.value as Variant)
              setVoiceURI('')
            }}
          >
            <option value="zh-TW">Taiwan (zh-TW)</option>
            <option value="zh-CN">Mainland (zh-CN)</option>
          </select>
        </label>
      </div>

      <h2>Recognition</h2>
      <p className="muted">
        Tap a word to hear it and make it the target, then press Listen and say it back.
      </p>
      <div className="samples">
        {SAMPLES.map((s) => (
          <button
            key={s.hanzi}
            className={`sample ${target === s ? 'selected' : ''}`}
            onClick={() => {
              setTarget(s)
              speak(s.hanzi)
            }}
          >
            <span className="hanzi">{s.hanzi}</span>
            <span className="pinyin">{s.pinyin[variant]}</span>
            <span className="meaning">{s.meaning}</span>
          </button>
        ))}
      </div>
      <div className="row">
        <button
          className={`mic ${listening ? 'on' : ''}`}
          onClick={listening ? () => recRef.current?.stop() : listen}
          disabled={!RecognitionCtor}
        >
          {listening ? '● Listening… (tap to stop)' : '🎤 Listen'}
        </button>
        {interim && <span className="interim">{interim}</span>}
      </div>

      {runs.map((run) => {
        const hit = run.target ? matchIndex(run.target, run.alternatives) : -1
        return (
          <div key={run.id} className="run">
            <div className="run-head">
              {run.target && (
                <span className={hit >= 0 ? 'ok' : 'err'}>
                  {hit >= 0 ? '✓' : '✗'} target {run.target.hanzi} ({run.target.pinyin[run.variant]}
                  ){hit > 0 && ` · matched guess #${hit + 1}`}
                </span>
              )}
              <span className="muted">
                {run.variant}
                {run.totalMs !== null && ` · result ${run.totalMs} ms after Listen`}
                {run.afterSpeechMs !== null &&
                  `, ${run.afterSpeechMs} ms after you started speaking`}
              </span>
              {run.error && <strong className="err">{run.error}</strong>}
            </div>
            {run.alternatives.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Heard</th>
                    <th>Simplified</th>
                    <th>Traditional</th>
                    <th>Pinyin</th>
                    <th>Conf.</th>
                  </tr>
                </thead>
                <tbody>
                  {run.alternatives.map((a, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td className="hanzi">{a.transcript}</td>
                      <td className="hanzi">{toSimplified(a.transcript)}</td>
                      <td className="hanzi">{toTraditional(a.transcript)}</td>
                      <td>{toPinyinSyllables(a.transcript).join(' ')}</td>
                      <td>{a.confidence ? a.confidence.toFixed(2) : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )
      })}

      <h2>Read aloud (TTS)</h2>
      <div className="row">
        <select value={selectedURI} onChange={(e) => setVoiceURI(e.target.value)}>
          {voices.length === 0 && <option value="">(no Chinese voices found)</option>}
          {voices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name} · {v.lang}
              {v.localService ? ' · local' : ' · network'}
            </option>
          ))}
        </select>
        <label>
          Rate {rate.toFixed(1)}{' '}
          <input
            type="range"
            min="0.5"
            max="1.5"
            step="0.1"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
          />
        </label>
      </div>
      <div className="row">
        <input className="tts-text" value={ttsText} onChange={(e) => setTtsText(e.target.value)} />
        <button onClick={() => speak(ttsText)}>🔊 Say</button>
      </div>
      <p className="pinyin">{toPinyinSyllables(ttsText).join(' ')}</p>

      <h2>Event log</h2>
      <pre className="log">{log.join('\n') || '(empty)'}</pre>
    </section>
  )
}
