import { useCallback, useEffect, useState } from 'react'

export interface MicState {
  /** Audio inputs; labels are empty until mic permission is granted. */
  devices: MediaDeviceInfo[]
  /** '' = the browser's default microphone. */
  deviceId: string
  setDeviceId: (id: string) => void
  echoCancellation: boolean
  setEchoCancellation: (on: boolean) => void
  /** Live stream from the chosen mic, or null until enabled. */
  stream: MediaStream | null
  error: string | null
  /** True once the mic has been turned on (stream may briefly be null while switching). */
  enabled: boolean
  enable: () => void
}

/**
 * Opens the chosen microphone and keeps it open, so it can feed a level meter
 * and be handed to SpeechRecognition.start(track).
 */
export function useMic(): MicState {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [deviceId, setDeviceId] = useState('')
  const [echoCancellation, setEchoCancellation] = useState(true)
  const [enabled, setEnabled] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<string | null>(null)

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
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refreshDevices)
  }, [refreshDevices])

  // (Re)open the stream whenever the device or echo setting changes.
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let opened: MediaStream | null = null
    navigator.mediaDevices
      .getUserMedia({
        audio: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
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
    deviceId,
    setDeviceId,
    echoCancellation,
    setEchoCancellation,
    stream,
    error,
    enabled,
    enable: () => setEnabled(true),
  }
}
