// Speech diagnostics (Settings → Diagnostics): can this browser/device recognize Mandarin
// well, which mic is used, and which TTS voices exist? Standalone; not used by the drill.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { toPinyinSyllables, toSimplified, toTraditional } from '../lib/chinese.ts'
import { matchAnswer, type MatchCard } from '../lib/match.ts'
import MicPicker from '../speech/MicPicker.tsx'
import {
  type Alternative,
  type Listening,
  webSpeechRecognizer as recognizer,
} from '../speech/recognizer.ts'
import { speak as speakText } from '../speech/tts.ts'
import { useOnDeviceModel } from '../speech/useOnDeviceModel.ts'
import { pickVoice, useVoices } from '../speech/voices.ts'
import { useMic } from '../speech/useMic.ts'

type Variant = 'zh-TW' | 'zh-CN'

interface Run {
  id: number
  variant: Variant
  target: Sample | null
  alternatives: Alternative[]
  /** ms from pressing Listen to the final result */
  totalMs: number | null
  /** ms from when speech was detected to the final result */
  afterSpeechMs: number | null
  /** Recognition options used for this try, e.g. "on-device · boost 5 · command". */
  opts: string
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
// Graded with the app's matcher (lenient: tones ignored, Taiwan or Mainland reading).
const asCard = (s: Sample): MatchCard => ({
  simplified: toSimplified(s.hanzi),
  traditional: toTraditional(s.hanzi),
  pinyin: s.pinyin['zh-CN'],
  pinyinTW: s.pinyin['zh-TW'],
})
const grade = (target: Sample, alternatives: Alternative[]) =>
  matchAnswer(
    alternatives.map((a) => a.transcript),
    asCard(target),
    { tones: 'lenient', variant: 'zh-TW' },
  )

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
  const [voiceURI, setVoiceURI] = useState('')
  const [ttsText, setTtsText] = useState('你好，我們明天見')
  const [rate, setRate] = useState(0.9)
  const [target, setTarget] = useState<Sample | null>(null)
  // Ref so listen() reads the latest selection without re-creating handlers.
  const targetRef = useRef<Sample | null>(null)
  const selectTarget = (s: Sample) => {
    targetRef.current = s
    setTarget(s)
  }
  const recRef = useRef<Listening | null>(null)
  const mic = useMic()
  const [quality, setQuality] = useState('command')
  const [boost, setBoost] = useState(false)
  const [boostValue, setBoostValue] = useState(5)
  const [onDevice, setOnDevice] = useState(false)
  const model = useOnDeviceModel(variant)

  const addLog = (msg: string) =>
    setLog((l) => [`${new Date().toISOString().slice(11, 23)}  ${msg}`, ...l].slice(0, 60))

  // Same voice choice as the rest of the app (src/speech/voices.ts); the picker overrides it.
  const allVoices = useVoices()
  const voices = allVoices.filter((v) => v.lang.toLowerCase().startsWith('zh'))
  const defaultVoice = pickVoice(allVoices, variant)
  const selectedURI = voiceURI || defaultVoice?.voiceURI || ''

  useEffect(() => () => recRef.current?.abort(), [])

  function listen() {
    if (!recognizer.supported) return
    recRef.current?.abort()
    const listenTarget = targetRef.current // graded and boosted against the word selected at Listen
    const track = mic.stream?.getAudioTracks()[0]
    let rec: Listening | null = null
    const record = (run: Omit<Run, 'id' | 'variant' | 'target' | 'opts'>) => {
      const opts = [...(rec?.applied ?? [])]
      opts.push(
        `${track?.label ?? 'browser default mic'}${mic.echoCancellation ? '' : ', echo cancel off'}`,
      )
      setRuns((r) =>
        [
          { id: Date.now(), variant, target: listenTarget, opts: opts.join(' · '), ...run },
          ...r,
        ].slice(0, 20),
      )
    }
    rec = recognizer.listen(
      {
        lang: variant,
        quality,
        onDevice,
        boost: boost && listenTarget ? [listenTarget.hanzi] : [],
        boostWeight: boostValue,
        track,
      },
      {
        onEvent: (name, ms) => addLog(`${name} (+${ms} ms)`),
        onInterim: setInterim,
        onResult: (o) => {
          addLog(`final result: ${o.alternatives.map((a) => a.transcript).join(' | ')}`)
          record(o)
        },
        onEnd: (o) => {
          setListening(false)
          setInterim('')
          if (o.reason === 'result' || o.reason === 'aborted') return
          const error =
            o.reason === 'no-speech'
              ? 'no speech detected'
              : o.reason === 'no-result'
                ? 'heard speech but returned nothing'
                : (o.error ?? 'error')
          record({ ...o, error })
        },
      },
    )
    recRef.current = rec
    setListening(true)
  }

  function speak(text: string) {
    speakText(text, {
      voice: voices.find((v) => v.voiceURI === selectedURI),
      lang: variant,
      rate,
      onError: (err) => addLog(`tts error: ${err}`),
    })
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
      <p className="small">
        <Link to="/settings">← Settings</Link>
      </p>
      <h1>Speech test</h1>
      <p className="muted">
        Check Mandarin recognition, the microphone and read-aloud voices on this device.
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

      <h2>Microphone</h2>
      <MicPicker mic={mic}>
        <label title="Off lets the Mac's own voice reach the mic (loopback test). Turn back on for real use.">
          <input
            type="checkbox"
            checked={mic.echoCancellation}
            onChange={(e) => mic.setEchoCancellation(e.target.checked)}
          />{' '}
          Echo cancellation
        </label>
      </MicPicker>
      <p className="muted small">
        The input is shared with the rest of the app (Settings → Speech). Speaker output follows
        macOS (System Settings → Sound → Output).
      </p>

      <h2>Recognition</h2>
      <div className="row options">
        <label>
          Mode{' '}
          <select value={quality} onChange={(e) => setQuality(e.target.value)}>
            <option value="command">command (short phrases)</option>
            <option value="dictation">dictation</option>
            <option value="conversation">conversation</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={onDevice}
            disabled={model.status !== 'available'}
            onChange={(e) => {
              setOnDevice(e.target.checked)
              if (!e.target.checked) setBoost(false)
            }}
          />{' '}
          On-device <span className="muted">({model.status})</span>
        </label>
        {model.status === 'downloadable' && (
          <button onClick={model.install}>Download on-device {variant} model</button>
        )}
        {model.message && <span className="muted small">{model.message}</span>}
        <label title="Bias the recognizer toward the selected target word (Chrome: on-device only)">
          <input
            type="checkbox"
            checked={boost}
            disabled={!onDevice}
            onChange={(e) => setBoost(e.target.checked)}
          />{' '}
          Boost target
          {!onDevice && <span className="muted">(needs on-device)</span>}
          {boost && (
            <input
              type="number"
              min="0"
              max="10"
              step="1"
              value={boostValue}
              onChange={(e) => setBoostValue(Number(e.target.value))}
              className="num"
            />
          )}
        </label>
      </div>
      <p className="muted">
        Tap a word to hear it and make it the target, then press Listen and say it back.
      </p>
      <div className="samples">
        {SAMPLES.map((s) => (
          <button
            key={s.hanzi}
            className={`sample ${target === s ? 'selected' : ''}`}
            onClick={() => {
              selectTarget(s)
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
          disabled={!recognizer.supported}
        >
          {listening ? '● Listening… (tap to stop)' : '🎤 Listen'}
        </button>
        {interim && <span className="interim">{interim}</span>}
      </div>

      {runs.map((run) => {
        const g = run.target ? grade(run.target, run.alternatives) : null
        const hit = g?.index ?? -1
        return (
          <div key={run.id} className="run">
            <div className="run-head">
              {run.target && g && (
                <span className={g.correct ? 'ok' : 'err'}>
                  {g.correct ? '✓' : g.partial ? '◐ partly right:' : '✗'}{' '}
                  {g.partial ? (
                    <span
                      className="char-marks"
                      aria-label={`${run.target.hanzi}, right: ${[...run.target.hanzi].filter((_, i) => g.matched[i]).join('')}`}
                    >
                      {[...run.target.hanzi].map((ch, i) => (
                        <span key={i} className={g.matched[i] ? 'char-right' : undefined}>
                          {ch}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <>target {run.target.hanzi}</>
                  )}{' '}
                  ({run.target.pinyin[run.variant]}){hit > 0 && ` · matched guess #${hit + 1}`}
                </span>
              )}
              <span className="muted">
                {run.variant} · {run.opts}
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
