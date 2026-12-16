import { Link } from 'react-router'

const COMING: [string, string, string][] = [
  ['Speech', 'Variant, on-device model, boost, microphone, tones, voice', 'CP4'],
  ['Display', 'Simplified / Traditional / Both', 'CP6'],
  ['Drill', 'Fast threshold, default session length and order', 'CP6'],
  ['Data', 'Backup export/import, storage status', 'CP8'],
  ['About', 'Version, CC-CEDICT attribution', 'CP2'],
]

export default function SettingsPage() {
  return (
    <section>
      <h1>Settings</h1>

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
    </section>
  )
}
