import { useEffect, useRef } from 'react'

/** Live input-level bar for a mic stream. Updates the DOM directly to avoid re-rendering. */
export default function MicMeter({ stream }: { stream: MediaStream | null }) {
  const barRef = useRef<HTMLDivElement>(null)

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
      bar.style.width = `${pct}%`
      bar.dataset.loud = pct > 55 ? 'yes' : 'no'
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(frame)
      bar.style.width = '0%'
      void ctx.close()
    }
  }, [stream])

  return (
    <div className="meter" aria-label="Microphone level">
      <div ref={barRef} className="meter-bar" />
    </div>
  )
}
