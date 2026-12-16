import { updateSettings } from '../../db/settings.ts'
import PronunciationTester from '../PronunciationTester.tsx'
import type { Settings } from '../../db/types.ts'
import { useSettings } from '../../hooks/useSettings.ts'
import MicPicker from '../../speech/MicPicker.tsx'
import { recognitionFeatures } from '../../speech/recognizer.ts'
import { speak } from '../../speech/tts.ts'
import { type ModelStatus, useOnDeviceModel } from '../../speech/useOnDeviceModel.ts'
import { useMic } from '../../speech/useMic.ts'
import { pickVoice, useVoices, voicesFor } from '../../speech/voices.ts'

const SAMPLE: Record<Settings['variant'], string> = {
  'zh-TW': '你好，我們明天見',
  'zh-CN': '你好，我们明天见',
}

const MODEL_TEXT: Record<ModelStatus, string> = {
  checking: 'checking…',
  available: 'downloaded',
  downloadable: 'not downloaded yet',
  downloading: 'downloading…',
  unavailable: "isn't available for this language",
  unsupported: "this browser can't recognize on-device",
}

const set = (patch: Partial<Settings>) => void updateSettings(patch)

/** Settings → Speech: variant, recognition, microphone and recognition check, tones, read-aloud voices and speed. */
export default function SpeechSettings() {
  const s = useSettings()
  const model = useOnDeviceModel(s.variant)
  const mic = useMic({ open: false }) // lists the inputs; the check below opens the mic
  const allVoices = useVoices()
  const voices = voicesFor(allVoices, s.variant)
  const best = voices[0]
  const voice = pickVoice(allVoices, s.variant, s.voiceURI)
  const enVoices = voicesFor(allVoices, 'en')
  const enBest = enVoices[0]
  const enVoice = pickVoice(allVoices, 'en', s.englishVoiceURI)
  const features = recognitionFeatures()
  const localReady = model.status === 'available'
  const usingLocal = s.onDevice && localReady
  const boosting = s.boost && usingLocal && features.boost

  return (
    <div className="settings-group">
      <div className="settings-subgroup">
        <h3>
          Language <span className="muted">· for recognition and read-aloud</span>
        </h3>
        <div className="setting">
          <span className="setting-name" id="variant-label">
            Mandarin
          </span>
          <div role="radiogroup" aria-labelledby="variant-label" className="segmented">
            {(
              [
                ['zh-TW', 'Taiwan'],
                ['zh-CN', 'Mainland'],
              ] as const
            ).map(([v, name]) => (
              <label key={v}>
                <input
                  type="radio"
                  name="variant"
                  checked={s.variant === v}
                  onChange={() => set({ variant: v })}
                />
                {name}
              </label>
            ))}
          </div>
          <p className="hint">Recognition language, read-aloud voice, and which pinyin is shown.</p>
        </div>
      </div>

      <div className="settings-subgroup">
        <h3>
          Recognition <span className="muted">· how it hears you</span>
        </h3>
        <div className="setting">
          <span className="setting-name">Microphone</span>
          <div>
            <MicPicker mic={mic} meter={false} />
          </div>
        </div>

        <div className="setting">
          <span className="setting-name">Recognition check</span>
          <PronunciationTester settings={s} inline />
        </div>

        <div className="setting">
          <label className="setting-name" htmlFor="on-device">
            On-device recognition
          </label>
          <div className="row">
            <input
              id="on-device"
              type="checkbox"
              checked={s.onDevice}
              onChange={(e) => set({ onDevice: e.target.checked })}
            />
            <span className="muted small">
              {s.variant} model: {MODEL_TEXT[model.status]}
            </span>
            {model.status === 'downloadable' && <button onClick={model.install}>Download</button>}
          </div>
          {model.message && <p className="hint">{model.message}</p>}
          <p className="hint">
            {usingLocal
              ? 'Recognizes on this Mac: works offline and allows boosting.'
              : !s.onDevice
                ? 'Uses cloud recognition (needs internet; no boosting).'
                : model.status === 'downloadable' || model.status === 'downloading'
                  ? 'Uses cloud recognition until the model is downloaded.'
                  : "Uses cloud recognition: on-device isn't available here."}
          </p>
        </div>

        <div className="setting">
          <label className="setting-name" htmlFor="boost">
            Boost the card's word
          </label>
          <div className="row">
            <input
              id="boost"
              type="checkbox"
              checked={s.boost}
              disabled={!usingLocal || !features.boost}
              onChange={(e) => set({ boost: e.target.checked })}
            />
            <span className="muted small">
              {boosting ? 'on' : !usingLocal ? 'needs on-device recognition' : 'off'}
            </span>
          </div>
          <p className="hint">
            Tells the recognizer which word to expect. Makes single characters like 行 much more
            reliable.
          </p>
        </div>

        <div className="setting">
          <span className="setting-name" id="tones-label">
            Tones
          </span>
          <div role="radiogroup" aria-labelledby="tones-label" className="segmented">
            {(
              [
                ['lenient', 'Lenient'],
                ['strict', 'Strict'],
              ] as const
            ).map(([v, name]) => (
              <label key={v}>
                <input
                  type="radio"
                  name="tones"
                  checked={s.tones === v}
                  onChange={() => set({ tones: v })}
                />
                {name}
              </label>
            ))}
          </div>
          <p className="hint">
            {s.tones === 'lenient'
              ? 'Tones are ignored, and either the Taiwan or the Mainland reading counts.'
              : `Tones must match the ${s.variant === 'zh-TW' ? 'Taiwan' : 'Mainland'} reading.`}{' '}
            The recognizer returns characters, so tones are checked through the characters it heard.
          </p>
        </div>
      </div>

      <div className="settings-subgroup">
        <h3>
          Read-aloud <span className="muted">· how it speaks to you</span>
        </h3>
        <div className="setting">
          <span className="setting-name" id="voices-label">
            Voices
          </span>
          <div className="voice-grid" role="group" aria-labelledby="voices-label">
            <label htmlFor="voice">中文</label>
            <select
              id="voice"
              value={voice && voice !== best ? voice.voiceURI : ''}
              onChange={(e) => set({ voiceURI: e.target.value })}
            >
              <option value="">Best available{best ? ` (${best.name})` : ''}</option>
              {voices.slice(1).map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name}
                  {v.localService ? '' : ' (online)'}
                </option>
              ))}
            </select>
            <button
              aria-label="Test the Chinese voice"
              title="Test at this speed"
              onClick={() => speak(SAMPLE[s.variant], { voice, lang: s.variant, rate: s.rate })}
            >
              🔊
            </button>

            <label htmlFor="english-voice">English</label>
            <select
              id="english-voice"
              value={enVoice && enVoice !== enBest ? enVoice.voiceURI : ''}
              onChange={(e) => set({ englishVoiceURI: e.target.value })}
            >
              <option value="">Best available{enBest ? ` (${enBest.name})` : ''}</option>
              {enVoices.slice(1).map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} · {v.lang}
                  {v.localService ? '' : ' (online)'}
                </option>
              ))}
            </select>
            <button
              aria-label="Test the English voice"
              title="Test at this speed"
              onClick={() =>
                speak('OK; to walk; to go', { voice: enVoice, lang: 'en-US', rate: s.rate })
              }
            >
              🔊
            </button>

            <label htmlFor="rate">Speed</label>
            <div className="row">
              <input
                id="rate"
                type="range"
                min="0.5"
                max="1.3"
                step="0.05"
                value={s.rate}
                onChange={(e) => set({ rate: Number(e.target.value) })}
              />
              <span className="muted small">{s.rate.toFixed(2)}×</span>
            </div>
          </div>
          <p className="hint">
            English reads the meanings during passive learning. Both 🔊 play at this speed.
          </p>
          {voices.length === 0 && (
            <p className="hint warn-text">
              No {s.variant} voices found. Add one in System Settings → Accessibility → Spoken
              Content → System voice → Manage Voices.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
