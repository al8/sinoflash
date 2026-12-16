import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useState } from 'react'
import { getSettings, updateSettings } from '../db/settings.ts'

export interface MicState {
  /** Audio inputs; labels are empty until mic permission is granted. */
  devices: MediaDeviceInfo[]
  /** '' = the browser's default microphone. Saved in settings, shared by every page. */
  deviceId: string
  setDeviceId: (id: string) => void
  echoCancellation: boolean
  setEchoCancellation: (on: boolean) => void
  /** Live stream from the chosen mic, or null until enabled. */
  stream: MediaStream | null
  error: string | null
  /** True once the mic has been turned on (stream may briefly be null while switching). */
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
 */
export function useMic(): MicState {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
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
    const all = await navigator.mediaDevices.enumerateDevices()
    setDevices(all.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default'))
  }, [])

  // Turn on automatically if the mic was already allowed for this site.
  useEffect(() => {
    if (!navigator.mediaDevices) return
    navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((p) => p.state === 'granted' && setEnabled(true))
      .catch(() => {})
      .finally(() => setChecked(true))
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refreshDevices)
  }, [refreshDevices])

  // (Re)open the stream whenever the device or echo setting changes.
  useEffect(() => {
    if (!enabled || deviceId === undefined) return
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
        opened = s
        setStream(s)
        setError(null)
        await refreshDevices()
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      cancelled = true
      opened?.getTracks().forEach((t) => t.stop())
      setStream(null)
    }
  }, [enabled, deviceId, echoCancellation, refreshDevices])

  return {
    devices,
    deviceId: deviceId ?? '',
    setDeviceId,
    echoCancellation,
    setEchoCancellation,
    stream,
    error,
    enabled,
    ready: error !== null || stream !== null || (checked && !enabled),
    enable: () => setEnabled(true),
  }
}
