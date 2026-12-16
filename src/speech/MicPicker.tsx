import type { ReactNode } from 'react'
import MicMeter from './MicMeter.tsx'
import type { MicState } from './useMic.ts'

/** Turn-on button, then the input picker and the live level meter. */
export default function MicPicker({ mic, children }: { mic: MicState; children?: ReactNode }) {
  if (mic.error)
    return (
      <p className="err">
        Microphone error: {mic.error}{' '}
        <button className="link-button" onClick={() => mic.setDeviceId('')}>
          Use the default mic
        </button>
      </p>
    )
  if (!mic.enabled)
    return (
      <div className="row">
        <button onClick={mic.enable}>Turn on the microphone</button>
        <span className="muted small">Lists your inputs and shows the level.</span>
      </div>
    )
  const track = mic.stream?.getAudioTracks()[0]
  const chosen = mic.devices.find((d) => d.deviceId === mic.deviceId)
  return (
    <>
      <div className="row">
        {/* Both places it's used sit under a "Microphone" heading, so no visible label. */}
        <select
          aria-label="Microphone"
          value={chosen ? mic.deviceId : ''}
          onChange={(e) => mic.setDeviceId(e.target.value)}
        >
          <option value="">Default{track && !mic.deviceId ? ` (${track.label})` : ''}</option>
          {mic.devices.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || 'Microphone'}
            </option>
          ))}
        </select>
        {children}
      </div>
      <MicMeter stream={mic.stream} />
      {mic.deviceId && !chosen && mic.devices.length > 0 && (
        <p className="warn-text small">The saved microphone isn't connected; using another.</p>
      )}
    </>
  )
}
