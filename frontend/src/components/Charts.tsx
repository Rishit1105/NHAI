import { useMemo, useRef, useState } from 'react'

/** Planned vs actual cumulative progress. Single y-axis (0–100 %), hover crosshair + tooltip. */
export function SCurve({ data, today, height = 150 }: { data: { day: number; planned: number; actual: number | null }[]; today: number; height?: number }) {
  const W = 420, H = height, L = 34, R = 10, T = 10, B = 22
  const maxD = Math.max(1, ...data.map(d => d.day))
  const x = (d: number) => L + (d / maxD) * (W - L - R)
  const y = (v: number) => T + (1 - v) * (H - T - B)
  const path = (k: 'planned' | 'actual') => data.filter(d => d[k] !== null).map((d, i) => `${i ? 'L' : 'M'}${x(d.day).toFixed(1)},${y(d[k] as number).toFixed(1)}`).join('')
  const [hov, setHov] = useState<number | null>(null)
  const ref = useRef<SVGSVGElement>(null)
  const hd = hov !== null ? data.reduce((p, d) => (Math.abs(d.day - hov) < Math.abs(p.day - hov) ? d : p), data[0]) : null
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block w-full" style={{ height }}
        onMouseMove={e => { const r = ref.current!.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHov(Math.max(0, Math.min(maxD, ((px - L) / (W - L - R)) * maxD))) }}
        onMouseLeave={() => setHov(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map(v => (
          <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-rule)" />
            <text x={L - 6} y={y(v) + 3.5} fontSize={10} textAnchor="end" fill="#66717e">{v * 100}%</text></g>
        ))}
        <path d={path('planned')} fill="none" stroke="#8b95a0" strokeWidth={2} strokeDasharray="5 4" />
        <path d={path('actual')} fill="none" stroke="#1554c0" strokeWidth={2} />
        <line x1={x(today)} x2={x(today)} y1={T} y2={H - B} stroke="#1554c0" strokeOpacity={0.35} />
        <text x={x(today) + 4} y={H - B - 4} fontSize={10} fill="#1554c0">today</text>
        <text x={L} y={H - 6} fontSize={10} fill="#66717e">day 0</text>
        <text x={W - R} y={H - 6} fontSize={10} textAnchor="end" fill="#66717e">day {Math.round(maxD)}</text>
        {hd && <>
          <line x1={x(hd.day)} x2={x(hd.day)} y1={T} y2={H - B} stroke="#18212d" strokeOpacity={0.25} />
          <circle cx={x(hd.day)} cy={y(hd.planned)} r={4} fill="#fff" stroke="#8b95a0" strokeWidth={2} />
          {hd.actual !== null && <circle cx={x(hd.day)} cy={y(hd.actual)} r={4} fill="#fff" stroke="#1554c0" strokeWidth={2} />}
        </>}
      </svg>
      {hd && (
        <div className="pointer-events-none absolute top-1 rounded-md border border-rule bg-sheet px-2 py-1 text-[11px] shadow-sm" style={{ left: `${Math.min(70, (x(hd.day) / W) * 100)}%` }}>
          <div className="font-semibold text-ink">Day {hd.day}</div>
          <div className="text-ink-2">Planned <span className="num">{(hd.planned * 100).toFixed(1)}%</span></div>
          {hd.actual !== null && <div className="text-ink-2">Actual <span className="num">{(hd.actual * 100).toFixed(1)}%</span></div>}
        </div>
      )}
      <div className="mt-1 flex gap-4 text-[11px] text-ink-2">
        <span className="flex items-center gap-1.5"><svg width="18" height="4"><line x1="0" x2="18" y1="2" y2="2" stroke="#1554c0" strokeWidth="2" /></svg>Actual (simulated feed)</span>
        <span className="flex items-center gap-1.5"><svg width="18" height="4"><line x1="0" x2="18" y1="2" y2="2" stroke="#8b95a0" strokeWidth="2" strokeDasharray="5 4" /></svg>Planned</span>
      </div>
    </div>
  )
}

/** Horizontal bar with a hover tooltip; value labels in text ink. */
export function Bar({ value, max = 1, color = '#1554c0', label, right, title }: { value: number; max?: number; color?: string; label: React.ReactNode; right: React.ReactNode; title?: string }) {
  return (
    <div className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1" title={title}>
      <div className="truncate text-[12px] text-ink-2">{label}</div>
      <div className="num text-right text-[12px] font-semibold text-ink">{right}</div>
      <div className="col-span-2 h-[6px] overflow-hidden rounded-full bg-rule">
        <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} />
      </div>
    </div>
  )
}

/** Segmented bar for severity counts (2px surface gaps between fills). */
export function Segmented({ parts, height = 12 }: { parts: { key: string; value: number; color: string }[]; height?: number }) {
  const tot = parts.reduce((a, b) => a + b.value, 0) || 1
  return (
    <div className="flex w-full gap-[2px] overflow-hidden rounded-[4px]" style={{ height }}>
      {parts.filter(p => p.value > 0).map(p => <div key={p.key} title={`${p.key}: ${p.value}`} style={{ width: `${(p.value / tot) * 100}%`, background: p.color }} />)}
    </div>
  )
}

export function useMax(arr: number[]) { return useMemo(() => Math.max(1, ...arr), [arr]) }
