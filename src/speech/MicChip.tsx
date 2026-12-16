import { useEffect, useRef, useState } from 'react'
import MicMeter from './MicMeter.tsx'
import type { MicState } from './useMic.ts'

/** "MacBook Air Microphone (Built-in)" → "MacBook Air". */
function shortName(label: string): string {
  const s = label
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\b(Microphone|Mic)\b/gi, '')
    .trim()
  return s || label || 'Microphone'
}

/**
 * Compact microphone control: the current input with a live level dot. Tapping it opens
 * the list of inputs and a level meter. The choice is saved and shared app-wide.
 */
export default function MicChip({ mic }: { mic: MicState }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const track = mic.stream?.getAudioTracks()[0]
  const chosen = mic.devices.find((d) => d.deviceId === mic.deviceId)
  const name = mic.error ? 'Mic error' : !mic.enabled ? 'Mic off' : shortName(track?.label ?? '')

  return (
    <div className="mic-chip" ref={root}>
      <button
        className="chip"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Microphone"
        onClick={() => setOpen(!open)}
      >
        🎙 <span className="mic-chip-name">{name}</span>
        {mic.stream && <MicMeter stream={mic.stream} kind="dot" />} ▾
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="Microphone">
          {mic.error && <p className="err small">{mic.error}</p>}
          {!mic.enabled ? (
            <button onClick={mic.enable}>Turn on the microphone</button>
          ) : (
            <>
              <fieldset className="mic-list">
                <legend className="small muted">Input</legend>
                {[{ deviceId: '', label: 'Default' }, ...mic.devices].map((d) => (
                  <label key={d.deviceId || 'default'}>
                    <input
                      type="radio"
                      name="mic"
                      checked={(chosen ? mic.deviceId : '') === d.deviceId}
                      onChange={() => mic.setDeviceId(d.deviceId)}
                    />
                    {d.deviceId
                      ? d.label || 'Microphone'
                      : `Default${track && !chosen ? ` (${shortName(track.label)})` : ''}`}
                  </label>
                ))}
              </fieldset>
              <MicMeter stream={mic.stream} />
              <p className="small muted">Speak to check the level.</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
