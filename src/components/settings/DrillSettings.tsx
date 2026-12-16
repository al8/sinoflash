import { updateSettings } from '../../db/settings.ts'
import { useSettings } from '../../hooks/useSettings.ts'
import { THEMES, THEME_LABEL } from '../../lib/theme.ts'
import type { Settings } from '../../db/types.ts'

/** Settings → Display: the colour theme. */
export function DisplaySettings() {
  const s = useSettings()
  return (
    <div className="settings-group">
      <div className="setting">
        <span className="setting-name" id="theme-label">
          Colours
        </span>
        <div role="radiogroup" aria-labelledby="theme-label" className="segmented">
          {THEMES.map((t) => (
            <label key={t}>
              <input
                type="radio"
                name="theme"
                checked={s.theme === t}
                onChange={() => void updateSettings({ theme: t })}
              />
              {THEME_LABEL[t]}
            </label>
          ))}
        </div>
        <p className="hint">
          System follows this device's light or dark mode. Also the ◐ button in the top bar.
        </p>
      </div>
    </div>
  )
}

/** Settings → App → Drill: the fast-answer window. (Order and length are on the drill's setup.) */
export function DrillSettings() {
  const s = useSettings()
  return (
    <div className="settings-subgroup">
      <h3>
        Drill <span className="muted">· scored speaking practice</span>
      </h3>
      <div className="setting">
        <label className="setting-name" htmlFor="fast-threshold">
          Fast answer within
        </label>
        <div className="row">
          <input
            id="fast-threshold"
            type="range"
            min="1500"
            max="8000"
            step="250"
            value={s.fastThresholdMs}
            onChange={(e) => void updateSettings({ fastThresholdMs: Number(e.target.value) })}
          />
          <span className="muted small">{(s.fastThresholdMs / 1000).toFixed(2)} s</span>
        </div>
        <p className="hint">
          A correct first try this soon after the mic starts counts as fast. About 1 s of it is the
          recognizer's processing.
        </p>
      </div>
    </div>
  )
}

/** Settings → App → Cards: which script(s) the cards show. */
export function CardSettings() {
  const s = useSettings()
  return (
    <div className="settings-subgroup">
      <h3>
        Cards <span className="muted">· what they show</span>
      </h3>
      <div className="setting">
        <label className="setting-name" htmlFor="script">
          Characters
        </label>
        <select
          id="script"
          value={s.script}
          onChange={(e) => void updateSettings({ script: e.target.value as Settings['script'] })}
        >
          <option value="both">Both (简 / 繁)</option>
          <option value="simplified">Simplified</option>
          <option value="traditional">Traditional</option>
        </select>
        <p className="hint">
          Which forms the cards show. Both shows each form once when they're the same.
        </p>
      </div>
    </div>
  )
}
