// Small hand-drawn SVG charts for the Stats page: a line chart, stacked day bars and
// horizontal value bars. Each has a hover tooltip and a table view (colour is never the only
// way to read it). Colours come from the --series-* tokens in index.css.
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'

/** The element's width, kept up to date (charts are drawn at their real size, so text stays
 * legible on a phone). */
function useWidth<T extends HTMLElement>(fallback = 600) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(fallback)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/** A round number at or above `max` for the top of the y axis (its half is a gridline too). */
function niceMax(max: number): number {
  if (max <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(max))
  return ([1, 2, 3, 4, 5, 6, 8, 10].find((m) => m * p >= max) ?? 10) * p
}

/** A path for a bar with only its far (top) end rounded; the base stays square. */
function barPath(x: number, y: number, w: number, h: number, r = 4) {
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  // Kept inside the chart: anchored left of the point near the right edge.
  const right = x > width * 0.6
  return (
    <div
      className="chart-tip"
      role="status"
      style={right ? { right: width - x + 10 } : { left: x + 10 }}
    >
      {children}
    </div>
  )
}

function TableView({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="chart-table">
      <summary className="small muted">Table</summary>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

const H = 180
const PAD = { top: 14, right: 16, bottom: 24, left: 40 }

export interface LinePoint {
  /** Axis/tooltip label (e.g. a date). */
  label: string
  value: number
  /** When it was (ms): points are placed by time, so gaps between days show. */
  at: number
  /** Extra tooltip line. */
  note?: string
}

/** One series over time: a 2px line with dots, a crosshair and a tooltip on hover. */
export function LineChart({
  points,
  max,
  format,
  label,
  valueHead,
}: {
  points: LinePoint[]
  /** Fixed top of the y axis (e.g. 100 for a percentage); otherwise rounded up from the data. */
  max?: number
  format: (v: number) => string
  /** Accessible name. */
  label: string
  /** The table view's value column. */
  valueHead: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const top = max ?? niceMax(Math.max(...points.map((p) => p.value)))
  const plotW = width - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const t0 = points[0]?.at ?? 0
  const span = (points.at(-1)?.at ?? 0) - t0
  const x = (i: number) => PAD.left + (span > 0 ? ((points[i].at - t0) / span) * plotW : plotW / 2)
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join('')
  const last = points.length - 1
  const pick = (clientX: number, el: Element) => {
    const px = clientX - el.getBoundingClientRect().left
    let best = 0
    for (let i = 1; i < points.length; i++)
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i
    setHover(best)
  }
  const h = hover !== null ? points[hover] : undefined

  return (
    <div className="chart" ref={ref}>
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={`${label}: ${points.map((p) => `${p.label} ${format(p.value)}`).join(', ')}`}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
        onPointerLeave={() => setHover(null)}
      >
        {[0, top / 2, top].map((v) => (
          <g key={v} className="grid">
            <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
            <text x={PAD.left - 6} y={y(v)} dy="0.32em" textAnchor="end">
              {format(v)}
            </text>
          </g>
        ))}
        <g className="axis-label">
          <text x={x(0)} y={H - 6} textAnchor={span > 0 ? 'start' : 'middle'}>
            {points[0]?.label}
          </text>
          {span > 0 && (
            <text x={x(last)} y={H - 6} textAnchor="end">
              {points[last].label}
            </text>
          )}
        </g>
        {h && hover !== null && (
          <line
            className="crosshair"
            x1={x(hover)}
            x2={x(hover)}
            y1={PAD.top}
            y2={PAD.top + plotH}
          />
        )}
        <path className="series-line" d={d} />
        {points.map((p, i) => (
          <circle
            key={i}
            className="series-dot"
            cx={x(i)}
            cy={y(p.value)}
            r={i === hover ? 5 : 4}
          />
        ))}
        {points.length > 0 && (
          // The latest value, labelled directly.
          <text
            className="direct-label"
            x={x(last)}
            y={y(points[last].value) - 10}
            textAnchor="end"
          >
            {format(points[last].value)}
          </text>
        )}
      </svg>
      {h && hover !== null && (
        <Tooltip x={x(hover)} width={width}>
          <strong>{format(h.value)}</strong> · {h.label}
          {h.note && <div className="muted">{h.note}</div>}
        </Tooltip>
      )}
      <TableView
        head={['', valueHead]}
        rows={points.map((p) => [p.label + (p.note ? ` (${p.note})` : ''), format(p.value)])}
      />
    </div>
  )
}

export interface Stack {
  key: string
  label: string
}

/** Columns (e.g. days) stacked by series, with a legend, a 2px gap between segments and a
 * tooltip per column. */
export function StackedBars<K extends string>({
  columns,
  stacks,
  format,
  label,
  columnHead,
}: {
  columns: ({ label: string } & Record<K, number>)[]
  stacks: { key: K; label: string }[]
  format: (v: number) => string
  label: string
  columnHead: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const total = (c: Record<K, number>) => stacks.reduce((s, k) => s + c[k.key], 0)
  const top = niceMax(Math.max(0, ...columns.map(total)))
  const plotW = width - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const slot = plotW / Math.max(columns.length, 1)
  const barW = Math.max(2, Math.min(28, slot - 2))
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH
  const h = hover !== null ? columns[hover] : undefined
  const last = columns.length - 1

  return (
    <div className="chart" ref={ref}>
      <ul className="legend small">
        {stacks.map((s, i) => (
          <li key={s.key}>
            <span className={`swatch series-${i + 1}`} aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ul>
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={label}
        onPointerMove={(e) => {
          const px = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left
          const i = Math.floor(px / slot)
          setHover(i >= 0 && i < columns.length ? i : null)
        }}
        onPointerLeave={() => setHover(null)}
      >
        {[0, top / 2, top].map((v) => (
          <g key={v} className="grid">
            <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
            <text x={PAD.left - 6} y={y(v)} dy="0.32em" textAnchor="end">
              {format(v)}
            </text>
          </g>
        ))}
        {hover !== null && (
          <rect
            className="hover-band"
            x={PAD.left + hover * slot}
            y={PAD.top}
            width={slot}
            height={plotH}
          />
        )}
        {columns.map((c, i) => {
          const x = PAD.left + i * slot + (slot - barW) / 2
          let base = 0
          const shown = stacks.map((s, si) => ({ s, si })).filter(({ s }) => c[s.key] > 0)
          return (
            <g key={i}>
              {shown.map(({ s, si }, n) => {
                const v = c[s.key]
                const y0 = y(base)
                base += v
                const y1 = y(base)
                // A 2px surface gap between segments; only the top one is rounded.
                const hgt = Math.max(0, y0 - y1 - (n > 0 ? 2 : 0))
                const yTop = y1
                return n === shown.length - 1 ? (
                  <path
                    key={s.key}
                    className={`fill series-${si + 1}`}
                    d={barPath(x, yTop, barW, hgt)}
                  />
                ) : (
                  <rect
                    key={s.key}
                    className={`fill series-${si + 1}`}
                    x={x}
                    y={yTop}
                    width={barW}
                    height={hgt}
                  />
                )
              })}
            </g>
          )
        })}
        <g className="axis-label">
          <text x={PAD.left} y={H - 6}>
            {columns[0]?.label}
          </text>
          {columns.length > 1 && (
            <text x={width - PAD.right} y={H - 6} textAnchor="end">
              {columns[last].label}
            </text>
          )}
        </g>
      </svg>
      {h && hover !== null && (
        <Tooltip x={PAD.left + (hover + 0.5) * slot} width={width}>
          <strong>{h.label}</strong>
          {stacks.map((s, i) => (
            <div key={s.key}>
              <span className={`swatch series-${i + 1}`} aria-hidden="true" /> {s.label}{' '}
              {format(h[s.key])}
            </div>
          ))}
        </Tooltip>
      )}
      <TableView
        head={[columnHead, ...stacks.map((s) => s.label)]}
        rows={columns.map((c) => [c.label, ...stacks.map((s) => format(c[s.key]))])}
      />
    </div>
  )
}

/** Labelled horizontal bars on a 0–100 track (e.g. correct % per tag), values written out. */
export function PercentBars({ rows }: { rows: { label: string; pct: number; note: string }[] }) {
  return (
    <ul className="pct-bars">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${Math.round(r.pct)}% (${r.note})`}>
          <span className="pct-label">{r.label}</span>
          <span className="pct-track" aria-hidden="true">
            <span className="pct-fill" style={{ width: `${r.pct}%` }} />
          </span>
          <span className="pct-value small">
            {Math.round(r.pct)}% <span className="muted">{r.note}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
