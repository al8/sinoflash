import { Link } from 'react-router'
import {
  DisplaySettings,
  DrillSettings,
  LanguageSettings,
} from '../components/settings/DrillSettings.tsx'
import LearnSettings from '../components/settings/LearnSettings.tsx'
import SpeechSettings from '../components/settings/SpeechSettings.tsx'

const COMING: [string, string, string][] = [['Data', 'Backup export/import, storage status', 'CP8']]

export default function SettingsPage() {
  return (
    <section className="settings-page">
      <h1>Settings</h1>

      <h2>App</h2>
      <div className="settings-group">
        <LanguageSettings />
        <DrillSettings />
        <LearnSettings />
      </div>

      <h2>Speech</h2>
      <SpeechSettings />

      <h2>Display</h2>
      <DisplaySettings />

      <h2>Diagnostics</h2>
      <p>
        <Link to="/settings/speech-test">Speech test</Link>
        <span className="muted"> — check the mic, recognition and voices on this device.</span>
      </p>

      {COMING.map(([name, what, cp]) => (
        <div key={name}>
          <h2>{name}</h2>
          <p className="muted">
            {what} (coming in {cp}).
          </p>
        </div>
      ))}

      <h2>About</h2>
      <p>
        SinoFlash {__APP_VERSION__}
        <span className="muted"> · data stays in this browser</span>
      </p>
      <p className="small muted">
        Dictionary:{' '}
        <a
          href="https://www.mdbg.net/chinese/dictionary?page=cc-cedict"
          target="_blank"
          rel="noreferrer"
        >
          CC-CEDICT
        </a>{' '}
        (MDBG; CEDICT © 1997, 1998 Paul Andrew Denisowski), used under{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
          CC BY-SA 4.0
        </a>
        . HSK levels:{' '}
        <a
          href="https://github.com/drkameleon/complete-hsk-vocabulary"
          target="_blank"
          rel="noreferrer"
        >
          complete-hsk-vocabulary
        </a>{' '}
        (MIT).
      </p>
    </section>
  )
}
