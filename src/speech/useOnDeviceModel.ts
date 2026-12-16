import { useCallback, useEffect, useRef, useState } from 'react'
import type { Variant } from '../db/types.ts'
import { webSpeechRecognizer as recognizer } from './recognizer.ts'

export type ModelStatus = SpeechAvailability | 'unsupported' | 'checking'

export interface OnDeviceModel {
  status: ModelStatus
  /** Progress or problem with a download started here, or null. */
  message: string | null
  install: () => Promise<void>
}

const POLL_MS = 3000
const GIVE_UP_MS = 10 * 60_000

/**
 * The on-device recognition model for a language: its status, and a download button.
 * Chrome's install() resolves as soon as the download is accepted, so the download
 * itself is followed by polling available() until it reports 'available'.
 */
export function useOnDeviceModel(lang: Variant): OnDeviceModel {
  const [status, setStatus] = useState<{ lang: Variant; value: ModelStatus } | null>(null)
  const [msg, setMsg] = useState<{ lang: Variant; text: string } | null>(null)
  const setMessage = useCallback((text: string) => setMsg({ lang, text }), [lang])
  const timer = useRef<number | null>(null)
  const stopPolling = () => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
  }

  useEffect(() => {
    let live = true
    recognizer
      .onDeviceStatus(lang)
      .then((value) => live && setStatus({ lang, value }))
      .catch(() => live && setStatus({ lang, value: 'unsupported' }))
    return () => {
      live = false
      stopPolling()
    }
  }, [lang])

  const install = useCallback(async () => {
    stopPolling()
    let ok: boolean
    try {
      ok = await recognizer.installOnDevice(lang)
    } catch (e) {
      setMessage(`Download failed: ${String(e)}`)
      return
    }
    if (!ok) {
      setMessage(`Chrome refused the ${lang} download.`)
      return
    }
    const startedAt = Date.now()
    const poll = async () => {
      const value = await recognizer.onDeviceStatus(lang)
      const secs = Math.round((Date.now() - startedAt) / 1000)
      setStatus({ lang, value })
      if (value === 'available') {
        setMessage(`Downloaded in ${secs} s.`)
        stopPolling()
      } else if (Date.now() - startedAt > GIVE_UP_MS) {
        setMessage(`Still "${value}" after 10 minutes. Check chrome://components.`)
        stopPolling()
      } else setMessage(`Downloading… (${value}, ${secs} s)`)
    }
    timer.current = window.setInterval(poll, POLL_MS)
    void poll()
  }, [lang, setMessage])

  return {
    // A status for another language is stale while the new one loads.
    status: status?.lang === lang ? status.value : 'checking',
    message: msg?.lang === lang ? msg.text : null,
    install,
  }
}
