import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useState } from 'react'
import { getSettings, updateSettings } from '../db/settings.ts'
import { rlog } from '../lib/remoteLog.ts'

export interface MicState {
  /** Audio inputs; labels are empty until mic permission is granted. */
  devices: MediaDeviceInfo[]
  /** The browser's default input, e.g. "MacBook Air Microphone (Built-in)" ('' if unknown). */
  defaultLabel: string
  /** '' = the browser's default microphone. Saved in settings, shared by every page. */
  deviceId: string
  setDeviceId: (id: string) => void
  echoCancellation: boolean
  setEchoCancellation: (on: boolean) => void
  /** Live stream from the chosen mic, or null until enabled. */
  stream: MediaStream | null
  error: string | null
  /** True once the mic is allowed and turned on (the stream may still be closed: see `open`,
   * or briefly null while switching). */
  enabled: boolean
  /** Settled: the stream is open, failed, or the mic won't turn on by itself (no permission
   * yet). Wait for this before listening, so recognition uses the chosen input. */
  ready: boolean
  enable: () => void
}

/**
 * Opens the chosen microphone and keeps it open, so it can feed a level meter
 * and be handed to SpeechRecognition.start(track). If the saved mic is unplugged,
 * the browser falls back to another one.
 *
 * With `open: false` the stream stays closed (no mic in use): it only lists the inputs,
 * e.g. for a picker. Turning it on then just asks for permission. Switch `open` to true
 * to open the stream, e.g. only while listening.
 */
export function useMic({ open = true }: { open?: boolean } = {}): MicState {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [defaultLabel, setDefaultLabel] = useState('')
  // Undefined until settings load, so the mic isn't opened twice (default, then saved).
  const deviceId = useLiveQuery(async () => (await getSettings()).micDeviceId)
  const setDeviceId = (id: string) => void updateSettings({ micDeviceId: id })
  const [echoCancellation, setEchoCancellation] = useState(true)
  const [enabled, setEnabled] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Permission state known (nothing to check without the APIs).
  const [checked, setChecked] = useState(() => !navigator.mediaDevices || !navigator.permissions)

  const refreshDevices = useCallback(async () => {
    const all = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === 'audioinput',
    )
    setDevices(all.filter((d) => d.deviceId !== 'default'))
    // Chrome lists the default as "Default - <name>"; Safari doesn't list it.
    const def = all.find((d) => d.deviceId === 'default')?.label ?? ''
    setDefaultLabel(def.replace(/^Default\s*-\s*/, ''))
  }, [])

  // Turn on automatically if the mic was already allowed for this site.
  useEffect(() => {
    if (!navigator.mediaDevices) return
    navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((p) => {
        if (p.state !== 'granted') return
        setEnabled(true)
        void refreshDevices() // labels are there once allowed, even with no stream open
      })
      .catch(() => {})
      .finally(() => setChecked(true))
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refreshDevices)
  }, [refreshDevices])

  // (Re)open the stream whenever the device or echo setting changes.
  useEffect(() => {
    if (!enabled || !open || deviceId === undefined) return
    let cancelled = false
    let opened: MediaStream | null = null
    navigator.mediaDevices
      .getUserMedia({
        audio: {
          ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
          echoCancellation,
          noiseSuppression: echoCancellation,
        },
      })
      .then(async (s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop())
        rlog(`mic opened: ${s.getAudioTracks()[0]?.label ?? '?'}`)
        opened = s
        setStream(s)
        setError(null)
        await refreshDevices()
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      cancelled = true
      if (opened) rlog('mic closed')
      opened?.getTracks().forEach((t) => t.stop())
      setStream(null)
    }
  }, [enabled, open, deviceId, echoCancellation, refreshDevices])

  // Turned on while closed: ask for permission (to list the inputs by name), then let go.
  const allow = () =>
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then(async (s) => {
        s.getTracks().forEach((t) => t.stop())
        setError(null)
        setEnabled(true)
        await refreshDevices()
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))

  return {
    devices,
    defaultLabel,
    deviceId: deviceId ?? '',
    setDeviceId,
    echoCancellation,
    setEchoCancellation,
    stream,
    error,
    enabled,
    ready: error !== null || stream !== null || (checked && !enabled),
    enable: () => (open ? setEnabled(true) : void allow()),
  }
}
