import { lazy, Suspense } from 'react'
import { Link } from 'react-router'
import { useAccountHint } from '../cloud/syncState.ts'
import {
  DisplaySettings,
  DrillSettings,
  LanguageSettings,
} from '../components/settings/DrillSettings.tsx'
import DataSettings from '../components/settings/DataSettings.tsx'
import LearnSettings from '../components/settings/LearnSettings.tsx'
import SpeechSettings from '../components/settings/SpeechSettings.tsx'

// Loaded on its own: it brings in the sign-in library, which the rest of the app doesn't need.
const AccountSettings = lazy(() => import('../components/settings/AccountSettings.tsx'))

/** e.g. "17 Dec 2026, 15:42" in the browser's own date style. */
const BUILT_FORMAT: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }

export default function SettingsPage() {
  const account = useAccountHint()
  return (
    <section className="settings-page">
      <h1>Settings</h1>

      <h2>Account</h2>
      <Suspense fallback={<p className="muted small">Loading…</p>}>
        <AccountSettings />
      </Suspense>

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

      <h2>Data</h2>
      <DataSettings />

      <h2>About</h2>
      <p>
        SinoFlash {__APP_VERSION__}
        <span className="muted">
          {account ? ' · synced with your account' : ' · data stays in this browser'}
        </span>
      </p>
      <p className="small muted" data-testid="build">
        Built {new Date(__BUILD_TIME__).toLocaleString(undefined, BUILT_FORMAT)}
        {__BUILD_COMMIT__ && (
          <>
            {' '}
            from commit <code>{__BUILD_COMMIT__}</code>
          </>
        )}
        {import.meta.env.DEV && ' (development server: the time it started)'}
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
