import { updateSettings } from '../../db/settings.ts'
import { useSettings } from '../../hooks/useSettings.ts'

/** Settings → App → Learn: the passive-learning pause. (The English voice is under Speech → Read-aloud.) */
export default function LearnSettings() {
  const s = useSettings()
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
    </div>
  )
}
