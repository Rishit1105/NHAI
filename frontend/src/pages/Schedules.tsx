import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh, fmtRange } from '@/lib/fmt'
import { PageHeader, Src, AreaFindings, RuleTable, openEvidence } from '@/components/Common'
import { SEV_HEX } from '@/components/Severity'

const SPAN = 8000

export default function Schedules() {
  const [sb, setSb] = useState<any>(null)
  const [ts, setTs] = useState<any>(null)
  const review = useStore(s => s.review)
  useEffect(() => { api.extracted<any>('schedule_b').then(s => { setSb(s); setA(s?.extent?.from ?? 0) }); api.extracted('tcs_schedule').then(setTs) }, [])
  const [a, setA] = useState(0)
  const ch0 = sb?.extent.from ?? 0, ch1 = sb?.extent.to ?? SPAN
  const b = Math.min(ch1, a + SPAN)

  const tsMap = useMemo(() => new Map((ts?.tcs ?? []).map((t: any) => [t.sr, t])), [ts])
  const obs = (review?.observations ?? []).filter(o => o.area === 'schedule' && o.ch_from !== null)

  return (
    <div className="mx-auto max-w-[1480px] px-6 py-5">
      <PageHeader title="Schedule cross-check" req="Requirement iii" actions={<Link to="/drawings" className="btn btn-sm no-underline">Open drawings</Link>}>
        Chainages, typical cross-sections, side roads, separators and structures are laid on one chainage axis, document against document. Arithmetic (length = to − from, stated totals), continuity and coverage are checked, and so is every cross-reference between Schedule B, the TCS schedule and the structure lists.
      </PageHeader>

      <section className="panel">
        <div className="panel-head">
          <span className="panel-title">Linear schedule diagram</span>
          <span className="ml-2 text-[11.5px] text-ink-3">every bar drawn at its stated chainage extent · click a bar for its source row</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button className="btn btn-sm" onClick={() => setA(x => Math.max(ch0, x - SPAN / 2))} disabled={a <= ch0} aria-label="Previous"><ChevronLeft size={14} /></button>
            <span className="ch w-[150px] text-center text-[12px] text-ink-2">{fmtCh(a)} – {fmtCh(b)}</span>
            <button className="btn btn-sm" onClick={() => setA(x => Math.min(ch1 - SPAN / 2, x + SPAN / 2))} disabled={b >= ch1} aria-label="Next"><ChevronRight size={14} /></button>
          </div>
        </div>
        <div className="px-4 py-3">{sb && ts ? <Diagram sb={sb} ts={ts} a={a} b={b} obs={obs} /> : <div className="h-[300px] animate-pulse rounded bg-sheet-2" />}</div>
        {sb && <Overview ch0={ch0} ch1={ch1} a={a} b={b} onPick={c => setA(Math.max(ch0, Math.min(ch1 - SPAN, c - SPAN / 2)))} obs={obs} />}
      </section>

      <div className="mt-4 grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-4">
        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title">Typical cross-section schedule</span><span className="ml-auto text-[11.5px] text-ink-3">Schedule B Annex · TCS schedule (separate document)</span></div>
          <div className="max-h-[520px] overflow-y-auto">
            <table className="tbl">
              <thead><tr><th>Sr</th><th>From – To</th><th className="r">Length</th><th className="r">To − From</th><th>Schedule B</th><th>TCS schedule</th><th></th></tr></thead>
              <tbody>
                {(sb?.tcs ?? []).map((t: any) => {
                  const o: any = tsMap.get(t.sr)
                  const arith = Math.abs(t.to - t.from - t.length) < 0.6
                  const same = o && o.tcs === t.tcs && o.from === t.from && o.to === t.to
                  return (
                    <tr key={t.sr} className={!arith || !same ? 'bg-crit-tint/40' : ''}>
                      <td className="num">{t.sr}</td>
                      <td className="ch whitespace-nowrap text-ink"><Src ev={t.ev}>{fmtRange(t.from, t.to)}</Src></td>
                      <td className="r num">{t.length}</td>
                      <td className={`r num ${arith ? '' : 'font-semibold text-crit'}`}>{(t.to - t.from).toFixed(0)}</td>
                      <td className="font-mono text-[11.5px]">{t.tcs}</td>
                      <td className="font-mono text-[11.5px]">{o ? <Src ev={o.ev}>{o.tcs}</Src> : '—'}</td>
                      <td>{arith && same ? <span className="text-[11px] text-ok">✓</span> : <span className="text-[11px] font-semibold text-crit">check</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title">Side roads (Schedule B §2.8)</span></div>
          <div className="max-h-[520px] overflow-y-auto">
            <table className="tbl">
              <thead><tr><th>Type</th><th>From – To</th><th className="r">LHS</th><th className="r">RHS</th><th className="r">Width</th><th>TCS</th></tr></thead>
              <tbody>
                {sb && (['service_roads', 'slip_roads', 'connecting_roads', 'separators'] as const).flatMap(k => sb[k].map((x: any) => {
                  const len = x.to - x.from
                  const bad = (x.lhs && Math.abs(x.lhs - len) > 1) || (x.rhs && Math.abs(x.rhs - len) > 1) || x.width > 15
                  return (
                    <tr key={k + x.sr} className={bad ? 'bg-crit-tint/40' : ''}>
                      <td className="whitespace-nowrap">{k.replace('_', ' ').replace(/s$/, '')} {x.sr}</td>
                      <td className="ch whitespace-nowrap text-ink"><Src ev={x.ev}>{fmtRange(x.from, x.to)}</Src></td>
                      <td className={`r num ${x.lhs && Math.abs(x.lhs - len) > 1 ? 'font-semibold text-crit' : ''}`}>{x.lhs ?? '—'}</td>
                      <td className={`r num ${x.rhs && Math.abs(x.rhs - len) > 1 ? 'font-semibold text-crit' : ''}`}>{x.rhs ?? '—'}</td>
                      <td className={`r num ${x.width > 15 ? 'font-semibold text-crit' : ''}`}>{x.width}</td>
                      <td className="font-mono text-[11.5px]">{x.tcs ?? '—'}</td>
                    </tr>
                  )
                }))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4">
        <RuleTable area="schedule" />
        <AreaFindings area="schedule" />
      </div>
    </div>
  )
}

function Diagram({ sb, ts, a, b, obs }: { sb: any; ts: any; a: number; b: number; obs: any[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<{ x: number; y: number; t: React.ReactNode } | null>(null)
  const W = 1000, L = 130, R = 8
  const x = (c: number) => L + ((Math.max(a, Math.min(b, c)) - a) / (b - a)) * (W - L - R)
  const vis = (f: number, t: number) => t >= a && f <= b
  const rows: { label: string; items: { f: number; t: number; label: string; ev: any; tone: string; detail: React.ReactNode }[] }[] = [
    { label: 'Schedule B · TCS', items: sb.tcs.map((t: any, i: number) => ({ f: t.from, t: t.to, label: t.tcs, ev: t.ev, tone: i % 2 ? '#b9c5d2' : '#cfd8e1', detail: <>{t.tcs} · {t.length} m<br /><span className="text-ink-3">{t.desc?.slice(0, 120)}</span></> })) },
    { label: 'TCS schedule', items: ts.tcs.map((t: any, i: number) => ({ f: t.from, t: t.to, label: t.tcs, ev: t.ev, tone: i % 2 ? '#b9c5d2' : '#cfd8e1', detail: <>{t.tcs} · {t.length} m</> })) },
    { label: 'Service roads', items: sb.service_roads.map((s: any) => ({ f: s.from, t: s.to, label: `SR${s.sr}`, ev: s.ev, tone: '#7f9ec7', detail: <>Service road {s.sr} · LHS {s.lhs ?? '—'} · RHS {s.rhs ?? '—'} · {s.width} m · {s.tcs}</> })) },
    { label: 'Slip / connecting', items: [...sb.slip_roads, ...sb.connecting_roads].map((s: any) => ({ f: s.from, t: s.to, label: s.tcs ?? '', ev: s.ev, tone: '#9cb3d1', detail: <>Slip/connecting road {s.sr} · {s.total} m · {s.tcs}</> })) },
    { label: 'Separators', items: sb.separators.map((s: any) => ({ f: s.from, t: s.to, label: `S${s.sr}`, ev: s.ev, tone: '#a1a9b3', detail: <>Separator {s.sr} · LHS {s.lhs ?? '—'} · RHS {s.rhs ?? '—'}</> })) },
    { label: 'Underpasses', items: [...sb.vup, ...sb.lvup, ...sb.pup].map((v: any) => ({ f: v.ch - 12, t: v.ch + 12, label: v.kind, ev: v.ev, tone: '#1f5f94', detail: <>{v.kind} at {fmtCh(v.ch)} · {v.clear_span} × {v.vertical_clearance} m</> })) },
    { label: 'Flyovers / bridges', items: [...sb.flyovers.map((f: any) => ({ ...f, kind: 'Flyover', total_length: f.span_sum })), ...sb.new_major_bridges.map((m: any) => ({ ...m, kind: 'Major bridge' }))].map((v: any) => ({ f: v.ch - v.total_length / 2, t: v.ch + v.total_length / 2, label: v.kind, ev: v.ev, tone: '#244d82', detail: <>{v.kind} at {fmtCh(v.ch)} · {v.total_length} m</> })) },
  ]
  const RH = 26
  const H = rows.length * RH + 46
  const ticks: number[] = []; for (let k = Math.ceil(a / 1000) * 1000; k <= b; k += 1000) ticks.push(k)
  const show = (e: React.MouseEvent, t: React.ReactNode) => { const r = ref.current!.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, t }) }
  return (
    <div ref={ref} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" style={{ height: H }} preserveAspectRatio="none">
        {ticks.map(t => <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={H - 18} stroke="var(--color-rule)" vectorEffect="non-scaling-stroke" />)}
        {rows.map((r, ri) => (
          <g key={r.label} transform={`translate(0 ${ri * RH})`}>
            {r.items.filter(i => vis(i.f, i.t)).map((i, k) => {
              const w = Math.max(1.5, x(i.t) - x(i.f))
              return (
                <g key={k} className="cursor-pointer" onClick={() => openEvidence(i.ev, `${r.label} · ${fmtRange(i.f, i.t)}`)} onMouseMove={e => show(e, <><b className="ch">{fmtRange(Math.round(i.f), Math.round(i.t))}</b><br />{i.detail}</>)} onMouseLeave={() => setTip(null)}>
                  <rect x={x(i.f)} y={5} width={w} height={RH - 10} rx={2} fill={i.tone} stroke="#fff" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                </g>
              )
            })}
          </g>
        ))}
        <g transform={`translate(0 ${rows.length * RH})`}>
          {obs.filter(o => vis(o.ch_from, o.ch_to ?? o.ch_from)).map(o => (
            <g key={o.id} className="cursor-pointer" onMouseMove={e => show(e, <><b>{o.title}</b><br /><span className="font-mono">{o.rule_id}</span> · {o.severity_final}</>)} onMouseLeave={() => setTip(null)}>
              {o.ch_to && o.ch_to > o.ch_from && <rect x={x(o.ch_from)} y={8} width={Math.max(1.5, x(o.ch_to) - x(o.ch_from))} height={4} fill={SEV_HEX[o.severity_final as keyof typeof SEV_HEX]} opacity={0.5} />}
              <rect x={x(o.ch_from) - 2} y={2} width={4} height={16} fill={SEV_HEX[o.severity_final as keyof typeof SEV_HEX]} />
            </g>
          ))}
        </g>
      </svg>
      {rows.map((r, ri) => <div key={r.label} className="pointer-events-none absolute left-0 flex items-center text-[11.5px] font-semibold text-ink-2" style={{ top: ri * RH, height: RH }}>{r.label}</div>)}
      <div className="pointer-events-none absolute left-0 flex items-center text-[11.5px] font-semibold text-ink-2" style={{ top: rows.length * RH, height: 20 }}>Findings</div>
      {rows.flatMap((r, ri) => r.items.filter(i => vis(i.f, i.t) && (x(i.t) - x(i.f)) > 46 && i.label).map((i, k) => (
        <div key={ri + '-' + k} className="pointer-events-none absolute truncate px-1 font-mono text-[10px] leading-none text-ink" style={{ left: `${(x(i.f) / W) * 100}%`, width: `${((x(i.t) - x(i.f)) / W) * 100}%`, top: ri * RH + 9 }}>{i.label}</div>
      )))}
      {ticks.map(t => <span key={t} className="ch pointer-events-none absolute -translate-x-1/2 text-[10.5px] text-ink-3" style={{ left: `${(x(t) / W) * 100}%`, top: H - 16 }}>{fmtCh(t)}</span>)}
      {tip && <div className="pointer-events-none absolute z-10 max-w-[320px] rounded-md border border-rule bg-sheet px-2 py-1.5 text-[11.5px] leading-relaxed text-ink-2 shadow-md" style={{ left: Math.min(tip.x + 12, (ref.current?.clientWidth ?? 800) - 330), top: tip.y + 12 }}>{tip.t}</div>}
    </div>
  )
}

function Overview({ ch0, ch1, a, b, onPick, obs }: { ch0: number; ch1: number; a: number; b: number; onPick: (c: number) => void; obs: any[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const p = (c: number) => ((c - ch0) / (ch1 - ch0)) * 100
  return (
    <div ref={ref} className="relative mx-4 mb-3 h-6 cursor-pointer rounded bg-sheet-2" onClick={e => { const r = ref.current!.getBoundingClientRect(); onPick(ch0 + ((e.clientX - r.left) / r.width) * (ch1 - ch0)) }}>
      {obs.map(o => <span key={o.id} className="absolute top-1 h-4 w-[2px]" style={{ left: `${p(o.ch_from)}%`, background: SEV_HEX[o.severity_final as keyof typeof SEV_HEX] }} />)}
      <span className="absolute inset-y-0 rounded border-2 border-reg bg-reg/10" style={{ left: `${p(a)}%`, width: `${p(b) - p(a)}%` }} />
    </div>
  )
}
