import { useMemo, useRef, useState } from 'react'
import type { Severity, TwinModel, TwinState } from '@/lib/api'
import { fmtCh } from '@/lib/fmt'
import { SEV_HEX } from './Severity'

const STAGE_COL = ['#e4e7e2', '#8c6e4c', '#997852', '#b09169', '#9e998f', '#85827d', '#38393c', '#292a2d']
const KEYS = ['clearing', 'embankment', 'subgrade', 'gsb', 'wmm', 'dbm', 'bc']
const STRUCT_Y: Record<string, string> = { vup: '▲', lvup: '▲', pup: '▲' }

/** Linear chainage strip: every mark drawn at its true chainage extent. Click to move the twin's focus. */
export function ChainageStrip({ model, state, focus, half = 1600, onFocus, selected, onSelect }: {
  model: TwinModel; state: TwinState | null; focus: number; half?: number; onFocus: (ch: number) => void
  selected?: string | null; onSelect?: (id: string) => void
}) {
  const ref = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<{ x: number; ch: number; text?: string } | null>(null)
  const ch0 = model.meta.ch_start, ch1 = model.meta.ch_end
  const W = 1000, PADL = 92, PADR = 12
  const X = (ch: number) => PADL + ((ch - ch0) / (ch1 - ch0)) * (W - PADL - PADR)
  const CH = (x: number) => ch0 + ((x - PADL) / (W - PADL - PADR)) * (ch1 - ch0)

  const bands = useMemo(() => (state?.stretches ?? []).map(s => {
    let stage = 0
    for (let i = 0; i < KEYS.length; i++) { if ((s.p[KEYS[i]] ?? 0) >= 0.999) stage = i + 1; else break }
    let partial = 0
    if (stage < 7) partial = s.p[KEYS[stage]] ?? 0
    return { ...s, stage, partial }
  }), [state])

  const ticks = useMemo(() => {
    const L = ch1 - ch0, stepKm = [1, 2, 5, 10, 20, 25, 50, 100].find(k => L / (k * 1000) <= 7) ?? 100
    const out: number[] = []
    for (let k = Math.ceil(ch0 / (stepKm * 1000)) * stepKm * 1000; k <= ch1; k += stepKm * 1000) out.push(k)
    return out
  }, [ch0, ch1])

  // same snapped window as the twin (TwinView: 400 m grid), so every "in view" readout agrees
  const wc = Math.round(focus / 400) * 400
  const a = Math.max(ch0, wc - half), b = Math.min(ch1, wc + half)
  const sp = new Map((state?.structures_state ?? []).map(x => [x.id, x.overall]))
  const pick = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * W
    return Math.max(ch0, Math.min(ch1, CH(x)))
  }
  const rowY = { prog: 22, str: 46, obs: 70 }

  return (
    <div className="relative select-none">
      <svg ref={ref} viewBox={`0 0 ${W} 96`} className="block h-[104px] w-full cursor-crosshair" preserveAspectRatio="none"
        onClick={e => onFocus(pick(e))}
        onMouseMove={e => { const r = ref.current!.getBoundingClientRect(); setHover({ x: e.clientX - r.left, ch: pick(e) }) }}
        onMouseLeave={() => setHover(null)}>
        {/* view window */}
        <rect x={X(a)} y={4} width={Math.max(2, X(b) - X(a))} height={84} fill="#1554c0" opacity={0.08} />
        <line x1={X(a)} x2={X(a)} y1={4} y2={88} stroke="#1554c0" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
        <line x1={X(b)} x2={X(b)} y1={4} y2={88} stroke="#1554c0" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />

        {/* pavement bands at true extent */}
        <rect x={PADL} y={rowY.prog - 6} width={W - PADL - PADR} height={12} fill="var(--color-rule)" />
        {bands.map(s => (
          <g key={s.id}>
            <rect x={X(s.from)} y={rowY.prog - 6} width={Math.max(0.3, X(s.to) - X(s.from))} height={12} fill={STAGE_COL[s.stage]} />
            {s.partial > 0 && s.stage < 7 && <rect x={X(s.from)} y={rowY.prog - 6} width={Math.max(0.2, (X(s.to) - X(s.from)) * s.partial)} height={4} fill={STAGE_COL[s.stage + 1]} />}
          </g>
        ))}
        {/* structures */}
        <line x1={PADL} x2={W - PADR} y1={rowY.str} y2={rowY.str} stroke="var(--color-rule)" vectorEffect="non-scaling-stroke" />
        {model.structures.map(s => {
          const big = !s.kind.includes('culvert')
          const p = sp.get(s.id) ?? 0
          const w = Math.max(big ? 2.2 : 0.8, X(s.ch + s.length / 2) - X(s.ch - s.length / 2))
          return <rect key={s.id} x={X(s.ch) - w / 2} y={rowY.str - (big ? 6 : 3)} width={w} height={big ? 12 : 6} rx={0.6}
            fill={p >= 1 ? '#1554c0' : p > 0 ? '#7f9ec7' : '#c3ccd6'} />
        })}
        {/* observations at true extent */}
        <line x1={PADL} x2={W - PADR} y1={rowY.obs} y2={rowY.obs} stroke="var(--color-rule)" vectorEffect="non-scaling-stroke" />
        {model.observations.map(o => {
          const col = SEV_HEX[o.severity_final as Severity]
          const sel = selected === o.id
          const w = o.ch_to && o.ch_to > o.ch_from ? X(o.ch_to) - X(o.ch_from) : 0
          return (
            <g key={o.id} onClick={e => { e.stopPropagation(); onSelect?.(o.id); onFocus(o.ch_from + (o.ch_to && o.ch_to > o.ch_from ? Math.min(800, (o.ch_to - o.ch_from) / 2) : 0)) }} className="cursor-pointer">
              {w > 0.5 && <rect x={X(o.ch_from)} y={rowY.obs - 1.5} width={w} height={3} fill={col} opacity={0.55} />}
              <rect x={X(o.ch_from) - (sel ? 2 : 1.2)} y={rowY.obs - (sel ? 9 : 6)} width={sel ? 4 : 2.4} height={sel ? 18 : 12} fill={col} />
            </g>
          )
        })}
        {/* axis */}
        {ticks.map(t => (
          <g key={t}><line x1={X(t)} x2={X(t)} y1={84} y2={88} stroke="#8b95a0" vectorEffect="non-scaling-stroke" /></g>
        ))}
      </svg>
      {/* tick labels as HTML so they keep their shape */}
      <div className="pointer-events-none relative h-4">
        {ticks.map(t => <span key={t} className="ch absolute -translate-x-1/2 text-[10.5px] text-ink-3" style={{ left: `${(X(t) / W) * 100}%` }}>{fmtCh(t)}</span>)}
      </div>
      {/* row labels as HTML so they keep their shape under preserveAspectRatio="none" */}
      {([['Pavement', rowY.prog], ['Structures', rowY.str], ['Findings', rowY.obs]] as const).map(([l, yy]) => (
        <span key={l} className="pointer-events-none absolute left-1 -translate-y-1/2 text-[10.5px] font-semibold text-ink-3" style={{ top: `${(yy / 96) * 104}px` }}>{l}</span>
      ))}
      {/* guide words: the span in view */}
      <div className="pointer-events-none absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-sm bg-sheet/90 px-1 text-[10.5px] font-semibold text-reg" style={{ left: `${(X((a + b) / 2) / W) * 100}%` }}><span className="ch">{fmtCh(a)} – {fmtCh(b)}</span></div>
      {hover && (
        <div className="pointer-events-none absolute top-[26px] -translate-x-1/2 rounded bg-ink px-1.5 py-0.5 text-[10.5px] text-white" style={{ left: hover.x }}>
          <span className="ch">{fmtCh(hover.ch)}</span> · click to view
        </div>
      )}
    </div>
  )
}
export { STRUCT_Y }
