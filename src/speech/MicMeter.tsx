import { useEffect, useRef } from 'react'

/** Live input-level bar for a mic stream. Updates the DOM directly to avoid re-rendering. */
export default function MicMeter({
  stream,
  kind = 'bar',
}: {
  stream: MediaStream | null
  /** 'bar': a level bar; 'dot': a small dot that brightens and grows with the level. */
  kind?: 'bar' | 'dot'
}) {
  const barRef = useRef<HTMLElement | null>(null)
  const setBar = (el: HTMLElement | null) => {
    barRef.current = el
  }

  useEffect(() => {
    const bar = barRef.current
    if (!stream || !bar) return
    const ctx = new AudioContext()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    ctx.createMediaStreamSource(stream).connect(analyser)
    const data = new Float32Array(analyser.fftSize)
    let frame = 0
    const tick = () => {
      analyser.getFloatTimeDomainData(data)
      let sum = 0
      for (const v of data) sum += v * v
      const rms = Math.sqrt(sum / data.length)
      // Map roughly -60 dB..0 dB onto 0..100%.
      const db = 20 * Math.log10(rms || 1e-6)
      const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100))
      bar.style.setProperty('--level', String(pct / 100))
      bar.dataset.loud = pct > 55 ? 'yes' : 'no'
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(frame)
      bar.style.setProperty('--level', '0')
      void ctx.close()
    }
  }, [stream])

  if (kind === 'dot') return <span ref={setBar} className="meter-dot" aria-hidden="true" />
  return (
    <div className="meter" aria-label="Microphone level">
      <div ref={setBar} className="meter-bar" />
    </div>
  )
}
