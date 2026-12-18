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

/** Settings → App → Cards: which pronunciation (Taiwan or Mainland Mandarin) and which script(s) the cards show. */
export function LanguageSettings() {
  const s = useSettings()
  return (
    <div className="settings-subgroup">
      <h3>
        Cards <span className="muted">· how Chinese sounds and looks</span>
      </h3>
      <div className="setting">
        <span className="setting-name" id="variant-label">
          Pronunciation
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
                onChange={() => void updateSettings({ variant: v })}
              />
              {name}
            </label>
          ))}
        </div>
        <p className="hint">
          How it listens to you, how it reads aloud, and which pinyin readings count (e.g. 垃圾 lèsè
          / lājī).
        </p>
      </div>

      <div className="setting">
        <label className="setting-name" htmlFor="script">
          Script
        </label>
        <select
          id="script"
          value={s.script}
          onChange={(e) => void updateSettings({ script: e.target.value as Settings['script'] })}
        >
          <option value="both-traditional">Traditional + Simplified (繁 / 简)</option>
          <option value="both">Simplified + Traditional (简 / 繁)</option>
          <option value="simplified">Simplified only (简)</option>
          <option value="traditional">Traditional only (繁)</option>
        </select>
        <p className="hint">
          Which character forms the cards show, in this order. When both forms are the same, it's
          shown once. Words you say when adding them are written in the first one.
        </p>
      </div>
    </div>
  )
}
