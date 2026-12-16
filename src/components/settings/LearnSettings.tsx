import { updateSettings } from '../../db/settings.ts'
import { useSettings } from '../../hooks/useSettings.ts'
import { speak } from '../../speech/tts.ts'
import { pickVoice, useVoices, voicesFor } from '../../speech/voices.ts'

/** Settings → App → Learn: passive-learning pause length and the English voice for meanings. */
export default function LearnSettings() {
  const s = useSettings()
  const allVoices = useVoices()
  const voices = voicesFor(allVoices, 'en')
  const best = voices[0]
  const voice = pickVoice(allVoices, 'en', s.englishVoiceURI)

  return (
    <div className="settings-subgroup">
      <h3>
        Learn <span className="muted">· browsing and passive listening</span>
      </h3>
      <div className="setting">
        <label className="setting-name" htmlFor="learn-pause">
          Passive learning pause
        </label>
        <div className="row">
          <input
            id="learn-pause"
            type="range"
            min="500"
            max="5000"
            step="250"
            value={s.learnPauseMs}
            onChange={(e) => void updateSettings({ learnPauseMs: Number(e.target.value) })}
          />
          <span className="muted small">{(s.learnPauseMs / 1000).toFixed(2)} s</span>
        </div>
        <p className="hint">
          The gap between cards. Within a card it's shorter: 60% after the Chinese, 30% after the
          meaning.
        </p>
      </div>

      <div className="setting">
        <label className="setting-name" htmlFor="english-voice">
          English voice
        </label>
        <div className="row">
          <select
            id="english-voice"
            value={voice && voice !== best ? voice.voiceURI : ''}
            onChange={(e) => void updateSettings({ englishVoiceURI: e.target.value })}
          >
            <option value="">Best available{best ? ` (${best.name})` : ''}</option>
            {voices.slice(1).map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} · {v.lang}
                {v.localService ? '' : ' (online)'}
              </option>
            ))}
          </select>
          <button
            onClick={() => speak('OK; to walk; to go', { voice, lang: 'en-US', rate: s.rate })}
          >
            🔊 Test
          </button>
        </div>
        <p className="hint">Reads meanings during passive learning, at the read-aloud speed.</p>
      </div>
    </div>
  )
}
