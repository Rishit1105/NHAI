import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type Geometry, type Severity, type TwinModel } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh } from '@/lib/fmt'
import { SEV_HEX } from '@/components/Severity'

/**
 * Straight-line diagram: the corridor drawn as one strip by chainage, the way highway offices draw it on paper.
 * Every row is read from the DPR (Schedule B cross-sections, structure lists, side roads, design profile) and
 * the findings sit on the same axis, so a defect is seen next to the structure or section it concerns.
 */

const TCS_FILL: Record<string, string> = { standard: '#e7e2d8', builtup: '#d6c7a6', bypass: '#cfe0d3', realign: '#cfe0d3', approach: '#f2dfa0', bridge: '#c8d4dc', overlay: '#eee9df' }
const KIND: Record<string, { sym: string; name: string; row: number }> = {
  major_bridge: { sym: 'MJB', name: 'Major bridge', row: 0 }, minor_bridge: { sym: 'MNB', name: 'Minor bridge', row: 0 },
  flyover: { sym: 'FO', name: 'Flyover', row: 0 }, rob: { sym: 'ROB', name: 'Rail over-bridge', row: 0 },
  vup: { sym: 'VUP', name: 'Vehicular underpass', row: 1 }, lvup: { sym: 'LVUP', name: 'Light vehicle underpass', row: 1 }, pup: { sym: 'PUP', name: 'Pedestrian underpass', row: 1 },
  box_culvert: { sym: 'BC', name: 'Box culvert', row: 2 }, pipe_culvert: { sym: 'PC', name: 'Pipe culvert', row: 2 }, slab_culvert: { sym: 'SC', name: 'Slab culvert', row: 2 },
}
const SEV_ORDER: Severity[] = ['Critical', 'Major', 'Minor', 'Advisory']

export default function StraightLine() {
  const { corridorId } = useStore()
  const nav = useNavigate()
  const [m, setM] = useState<TwinModel | null>(null)
  const [g, setG] = useState<Geometry | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [win, setWin] = useState<[number, number] | null>(null)
  const [proof, setProof] = useState<Proof | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number; text: string; sub?: string } | null>(null)
  const [sevOn, setSevOn] = useState<Record<string, boolean>>({ Critical: true, Major: true, Minor: true, Advisory: false })
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(1200)

  useEffect(() => {
    setM(null); setG(null); setErr(null); setWin(null)
    Promise.all([api.model(corridorId), api.geometry(corridorId)]).then(([a, b]) => { setM(a); setG(b) }).catch(e => setErr(String(e)))
    fetch(`/api/proofcheck?cid=${corridorId}`).then(r => r.ok ? r.json() : null).then(setProof).catch(() => setProof(null))
  }, [corridorId])
  useEffect(() => {
    const el = box.current; if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(700, e.contentRect.width)))
    ro.observe(el); return () => ro.disconnect()
  }, [m])

  const ch0 = m?.meta.ch_start ?? 0, ch1 = m?.meta.ch_end ?? 1
  const [a, b] = win ?? [ch0, ch1]
  const L = 150, R = 16
  const X = (ch: number) => L + ((ch - a) / Math.max(1, b - a)) * (w - L - R)
  const inView = (f: number, t: number) => t >= a && f <= b

  const prof = useMemo(() => {
    if (!g) return null
    const pts = g.points.filter(p => p[0] >= a - 50 && p[0] <= b + 50)
    if (!pts.length) return null
    let lo = Infinity, hi = -Infinity
    for (const p of pts) { lo = Math.min(lo, p[3], p[4]); hi = Math.max(hi, p[3], p[4]) }
    const pad = Math.max(2, (hi - lo) * 0.12)
    return { pts, lo: lo - pad, hi: hi + pad }
  }, [g, a, b])

  const ticks = useMemo(() => {
    const span = b - a, step = [100, 200, 500, 1000, 2000, 5000, 10000].find(s => span / s <= 14) ?? 20000
    const out: number[] = []
    for (let c = Math.ceil(a / step) * step; c <= b; c += step) out.push(c)
    return out
  }, [a, b])

  if (err) return <div className="p-8 text-[13px] text-crit">{err}</div>
  if (!m) return <div className="p-6"><div className="skeleton h-[520px]" /></div>

  const obs = m.observations.filter(o => sevOn[o.severity_final] && o.ch_from !== null)
  const counts = Object.fromEntries(SEV_ORDER.map(s => [s, m.observations.filter(o => o.severity_final === s && o.ch_from !== null).length]))
  const structs = m.structures.filter(s => KIND[s.kind])
  const inScope = new Set((proof?.structures ?? []).filter(r => r.status === 'in_scope').map(r => r.id))
  const kinds = Object.entries(structs.reduce<Record<string, number>>((acc, s) => { acc[s.kind] = (acc[s.kind] ?? 0) + 1; return acc }, {}))

  // rows of the diagram, top to bottom
  const ROWS = [
    { key: 'km', label: 'Chainage', h: 26 },
    { key: 'tcs', label: 'Cross-section', h: 34 },
    { key: 'side', label: 'Service roads', h: 30 },
    { key: 's0', label: 'Bridges', h: 30 },
    { key: 's1', label: 'Underpasses', h: 30 },
    { key: 's2', label: 'Culverts', h: 30 },
    { key: 'prof', label: 'Profile', h: 110 },
    { key: 'obs', label: 'Findings', h: 64 },
  ]
  let y = 0
  const Y: Record<string, { y: number; h: number }> = {}
  for (const r of ROWS) { Y[r.key] = { y, h: r.h }; y += r.h + 6 }
  const H = y

  const tip = (e: React.MouseEvent, text: string, sub?: string) => {
    const r = box.current!.getBoundingClientRect()
    setHover({ x: e.clientX - r.left, y: e.clientY - r.top, text, sub })
  }

  // overview brush
  const OW = w, OX = (ch: number) => L + ((ch - ch0) / Math.max(1, ch1 - ch0)) * (OW - L - R)
  const brushDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = e.currentTarget, r = svg.getBoundingClientRect()
    const toCh = (cx: number) => ch0 + ((cx - r.left - L) / (OW - L - R)) * (ch1 - ch0)
    const start = toCh(e.clientX)
    const move = (ev: PointerEvent) => {
      const c = toCh(ev.clientX), lo = Math.max(ch0, Math.min(start, c)), hi = Math.min(ch1, Math.max(start, c))
      if (hi - lo > 200) setWin([lo, hi])
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  return (
    <div className="flex min-h-full flex-col px-6 pb-24 pt-5">
      {/* heading and figures */}
      <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
        <div className="min-w-[320px] flex-1">
          <div className="label">Straight-line diagram · {m.meta.ref}</div>
          <h1 className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink">{m.meta.name}</h1>
          <p className="mt-1 max-w-[90ch] text-[13px] text-ink-2">The whole corridor on one chainage axis, read from the DPR: cross-sections from Schedule B, every structure, service roads and the design profile. Findings sit under the place they concern. Drag across the overview to zoom; click a finding to open it.</p>
        </div>
        <dl className="flex gap-8">
          {[['Length', `${((ch1 - ch0) / 1000).toFixed(2)} km`], ['Structures', structs.length], ['Cross-sections', new Set(m.segments.map(s => s.tcs)).size], ['Findings on the strip', obs.length]].map(([k, v]) => (
            <div key={k as string}><dt className="label">{k}</dt><dd className="num mt-1 text-[24px] font-semibold leading-none text-ink">{v}</dd></div>
          ))}
        </dl>
      </div>

      {/* controls */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {SEV_ORDER.map(s => (
          <button key={s} onClick={() => setSevOn(v => ({ ...v, [s]: !v[s] }))} aria-pressed={sevOn[s]}
            className={`chip !h-8 !px-3 ${sevOn[s] ? '!border-ink !bg-ink !text-white' : ''}`}>
            <span className="h-2 w-2 rounded-full" style={{ background: SEV_HEX[s] }} />{s}<span className="num opacity-70">{counts[s]}</span>
          </button>
        ))}
        <span className="mx-2 h-5 w-px bg-rule" />
        {kinds.map(([k, n]) => <span key={k} className="chip !h-8 !px-2.5 !text-[11.5px]"><b className="font-mono">{KIND[k].sym}</b>{KIND[k].name}<span className="num text-ink-3">{n}</span></span>)}
        <div className="flex-1" />
        <span className="num text-[12px] text-ink-3">{fmtCh(a)} – {fmtCh(b)}</span>
        {win && <button className="btn btn-sm" onClick={() => setWin(null)}>Whole corridor</button>}
      </div>

      {/* overview brush */}
      <svg width={OW} height={34} className="mt-3 cursor-crosshair select-none" onPointerDown={brushDrag} role="img" aria-label="Overview: drag to choose a stretch">
        <text x={8} y={21} className="fill-ink-3 text-[10.5px] font-mono uppercase tracking-[.1em]">Overview</text>
        <rect x={L} y={8} width={OW - L - R} height={18} rx={3} fill="#1c1917" />
        <line x1={L} x2={OW - R} y1={17} y2={17} stroke="#f2b705" strokeDasharray="10 8" strokeWidth={1.4} />
        {m.observations.filter(o => o.ch_from !== null && (o.severity_final === 'Critical' || o.severity_final === 'Major')).map(o => (
          <rect key={o.id} x={OX(o.ch_from) - 1} y={8} width={2} height={18} fill={SEV_HEX[o.severity_final]} />
        ))}
        {win && <rect x={OX(a)} y={4} width={Math.max(3, OX(b) - OX(a))} height={26} fill="rgba(242,183,5,.18)" stroke="#f2b705" strokeWidth={1.5} rx={3} />}
      </svg>

      {/* the diagram */}
      <div ref={box} className="relative mt-3 flex-1 rounded-xl border border-rule bg-sheet py-3">
        <svg width={w} height={H} className="block" onMouseLeave={() => setHover(null)}>
          {/* row labels and guides */}
          {ROWS.map(r => (
            <g key={r.key}>
              <text x={14} y={Y[r.key].y + Math.min(Y[r.key].h, 30) / 2 + 4} className="fill-ink-3 text-[10.5px] font-mono uppercase tracking-[.08em]">{r.label}</text>
              <line x1={L} x2={w - R} y1={Y[r.key].y + Y[r.key].h + 3} y2={Y[r.key].y + Y[r.key].h + 3} stroke="#e7e2d8" />
            </g>
          ))}
          {ticks.map(t => <line key={`g${t}`} x1={X(t)} x2={X(t)} y1={Y.tcs.y} y2={H} stroke="#efeae0" />)}

          {/* chainage ruler: km stones */}
          {ticks.map(t => (
            <g key={t} transform={`translate(${X(t)},${Y.km.y})`}>
              <path d="M-15,22 L-15,8 A15,8 0 0 1 15,8 L15,22 Z" fill="#fff" stroke="#d3ccbe" />
              <path d="M-15,9 A15,8 0 0 1 15,9 L15,10 L-15,10 Z" fill="#f2b705" />
              <text y={20} textAnchor="middle" className="num fill-ink text-[9.5px] font-semibold">{(t / 1000).toFixed(t % 1000 ? 1 : 0)}</text>
            </g>
          ))}

          {/* cross-sections */}
          {m.segments.filter(s => inView(s.from, s.to)).map((s, i) => {
            const x0 = Math.max(L, X(s.from)), x1 = Math.min(w - R, X(s.to))
            return (
              <g key={i} onMouseMove={e => tip(e, `${s.tcs} · ${fmtCh(s.from)} – ${fmtCh(s.to)}`, s.desc)}>
                <rect x={x0} y={Y.tcs.y + 4} width={Math.max(1, x1 - x0)} height={Y.tcs.h - 8} fill={TCS_FILL[s.kind] ?? '#e7e2d8'} stroke="#fff" />
                {x1 - x0 > 46 && <text x={(x0 + x1) / 2} y={Y.tcs.y + Y.tcs.h / 2 + 4} textAnchor="middle" className="fill-ink-2 text-[10.5px] font-mono">{s.tcs}</text>}
              </g>
            )
          })}

          {/* service roads, LHS above and RHS below the centre line */}
          <line x1={L} x2={w - R} y1={Y.side.y + Y.side.h / 2} y2={Y.side.y + Y.side.h / 2} stroke="#1c1917" strokeWidth={2} />
          {m.side_roads.filter(s => inView(s.from, s.to)).map((s, i) => {
            const x0 = Math.max(L, X(s.from)), x1 = Math.min(w - R, X(s.to)), mid = Y.side.y + Y.side.h / 2
            return (
              <g key={i} onMouseMove={e => tip(e, `${s.label} · ${fmtCh(s.from)} – ${fmtCh(s.to)}`, `${s.lhs ? 'LHS' : ''}${s.lhs && s.rhs ? ' + ' : ''}${s.rhs ? 'RHS' : ''} · ${s.width} m`)}>
                {s.lhs && <rect x={x0} y={mid - 10} width={Math.max(2, x1 - x0)} height={6} rx={1} fill="#6b645c" />}
                {s.rhs && <rect x={x0} y={mid + 4} width={Math.max(2, x1 - x0)} height={6} rx={1} fill="#6b645c" />}
              </g>
            )
          })}

          {/* structures */}
          {structs.filter(s => inView(s.ch - s.length / 2, s.ch + s.length / 2)).map(s => {
            const k = KIND[s.kind], row = Y[`s${k.row}`], x = X(s.ch), wide = Math.max(3, X(s.ch + s.length / 2) - X(s.ch - s.length / 2))
            return (
              <g key={s.id} onMouseMove={e => tip(e, `${s.label} at ${fmtCh(s.ch)}${inScope.has(s.id) ? ' · proof check required' : ''}`, `${s.spans.map(([n, l]) => `${n} × ${l} m`).join(' + ')}${s.clearance ? ` · clearance ${s.clearance} m` : ''} · ${s.source}`)}>
                {k.row === 0 ? <>
                  <rect x={x - wide / 2} y={row.y + 8} width={wide} height={10} fill="#3e5c76" />
                  <path d={`M${x - wide / 2 - 4},${row.y + 22} q${wide / 2 + 4},-10 ${wide + 8},0`} fill="none" stroke="#3e5c76" strokeWidth={1.5} />
                </> : k.row === 1 ? <path d={`M${x - 6},${row.y + 22} L${x},${row.y + 8} L${x + 6},${row.y + 22} Z`} fill="#6b4e71" />
                  : <rect x={x - 3} y={row.y + 10} width={6} height={10} fill="none" stroke="#3f7d5c" strokeWidth={1.6} />}
                {inScope.has(s.id) && <circle cx={x} cy={row.y + 15} r={Math.max(11, wide / 2 + 5)} fill="none" stroke="#f2b705" strokeWidth={2.2} strokeDasharray="4 2" />}
                {(b - a) < 12000 && <text x={x} y={row.y + 31} textAnchor="middle" className="fill-ink-3 text-[8.5px] font-mono">{k.sym}</text>}
              </g>
            )
          })}

          {/* vertical profile */}
          {prof && (() => {
            const { pts, lo, hi } = prof, py = (v: number) => Y.prof.y + Y.prof.h - ((v - lo) / (hi - lo)) * Y.prof.h
            const line = (i: number) => pts.map((p, k) => `${k ? 'L' : 'M'}${Math.max(L, Math.min(w - R, X(p[0]))).toFixed(1)},${py(p[i]).toFixed(1)}`).join(' ')
            const fill = `${line(4)} L${Math.min(w - R, X(pts[pts.length - 1][0]))},${Y.prof.y + Y.prof.h} L${Math.max(L, X(pts[0][0]))},${Y.prof.y + Y.prof.h} Z`
            return <g>
              <path d={fill} fill="#e9e2d2" />
              <path d={line(4)} fill="none" stroke="#a39b8f" strokeWidth={1} />
              <path d={line(3)} fill="none" stroke="#0b6b3a" strokeWidth={1.8} />
              <text x={w - R - 4} y={Y.prof.y + 12} textAnchor="end" className="fill-ink-3 text-[10px] font-mono">{hi.toFixed(0)} m</text>
              <text x={w - R - 4} y={Y.prof.y + Y.prof.h - 4} textAnchor="end" className="fill-ink-3 text-[10px] font-mono">{lo.toFixed(0)} m</text>
              <g className="text-[10px]"><rect x={L + 6} y={Y.prof.y + 4} width={10} height={2} fill="#0b6b3a" /><text x={L + 20} y={Y.prof.y + 8} className="fill-ink-2">Design FRL</text>
                <rect x={L + 86} y={Y.prof.y + 4} width={10} height={2} fill="#a39b8f" /><text x={L + 100} y={Y.prof.y + 8} className="fill-ink-2">Existing ground</text></g>
            </g>
          })()}

          {/* findings: one lane per severity */}
          {obs.filter(o => inView(o.ch_from, o.ch_to ?? o.ch_from)).map(o => {
            const lane = SEV_ORDER.indexOf(o.severity_final), yy = Y.obs.y + 6 + lane * 14
            const x0 = X(o.ch_from), x1 = X(o.ch_to ?? o.ch_from)
            return (
              <g key={o.id} className="cursor-pointer" onClick={() => nav(`/observations?obs=${o.id}`)} onMouseMove={e => tip(e, o.title, `${o.severity_final} · ${o.rule_id} · ${fmtCh(o.ch_from)}`)}>
                {x1 - x0 > 4 ? <rect x={x0} y={yy} width={x1 - x0} height={9} rx={2} fill={SEV_HEX[o.severity_final]} opacity={0.85} />
                  : <circle cx={x0} cy={yy + 4.5} r={4.5} fill={SEV_HEX[o.severity_final]} stroke="#fff" strokeWidth={1} />}
                <line x1={x0} x2={x0} y1={Y.tcs.y} y2={yy} stroke={SEV_HEX[o.severity_final]} strokeOpacity={0.12} />
              </g>
            )
          })}
        </svg>
        {hover && <div className="pointer-events-none absolute z-10 max-w-[340px] rounded-lg bg-night px-3 py-2 text-[12px] text-white shadow-lg" style={{ left: Math.min(hover.x + 14, w - 340), top: hover.y + 14 }}>
          <div className="font-semibold">{hover.text}</div>{hover.sub && <div className="mt-0.5 text-white/70">{hover.sub}</div>}</div>}
      </div>
      {proof && <ProofPanel p={proof} onGo={ch => setWin([Math.max(ch0, ch - 1500), Math.min(ch1, ch + 1500)])} />}
      <p className="mt-3 text-[12px] text-ink-3">Layout: {m.layout_source}. Profile from the design alignment; existing ground from open elevation tiles where the DPR gives none.</p>
    </div>
  )
}

interface Proof {
  criteria: { span_m: number; discharge_m3s: number; source: string }
  count: Record<'in_scope' | 'check_discharge' | 'unknown' | 'out_of_scope', number>
  structures: { id: string; kind: string; label: string; ch: number; spans: [number, number][]; longest: number | null; status: string; why: string[]; source: string }[]
}
const PSTAT: Record<string, [string, string]> = {
  in_scope: ['Proof check required', 'bg-saf text-ink'], check_discharge: ['Discharge not stated', 'bg-minor-tint text-minor'],
  unknown: ['Spans not stated', 'bg-crit-tint text-crit'], out_of_scope: ['Not in scope', 'bg-sheet-2 text-ink-3'],
}

/** structures that need independent design verification, with the reason, beside the strip */
function ProofPanel({ p, onGo }: { p: Proof; onGo: (ch: number) => void }) {
  const shown = p.structures
  return (
    <section className="mt-6 grid gap-6 lg:grid-cols-[minmax(260px,1fr)_3fr]">
      <div>
        <div className="label">Proof-check triage</div>
        <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">{p.count.in_scope} {p.count.in_scope === 1 ? 'structure needs' : 'structures need'} independent design verification</h2>
        <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">In scope: any span of {p.criteria.span_m} m or more, or design discharge of {p.criteria.discharge_m3s.toLocaleString('en-IN')} m³/s or more. Spans come from Schedule B. Discharge is not in the schedules, so major and minor bridges are listed for the officer to confirm rather than cleared.</p>
        <p className="mt-2 text-[11.5px] text-ink-3">{p.criteria.source}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(Object.keys(PSTAT) as (keyof Proof['count'])[]).map(k => <div key={k} className="rounded-lg border border-rule bg-sheet px-3 py-2"><div className="num text-[20px] font-semibold text-ink">{p.count[k]}</div><div className="text-[11.5px] text-ink-3">{PSTAT[k][0]}</div></div>)}
        </div>
      </div>
      <div className="max-h-[440px] overflow-auto rounded-xl border border-rule bg-sheet">
        <table className="w-full text-[12.5px]">
          <thead className="sticky top-0 bg-sheet-2 text-left"><tr className="label">{['Structure', 'Chainage', 'Spans', 'Longest', 'Status', 'Why'].map(h => <th key={h} className="px-3 py-2 font-normal">{h}</th>)}</tr></thead>
          <tbody>{shown.map(r => (
            <tr key={r.id} className={`cursor-pointer border-t border-rule hover:bg-reg-wash ${r.status === 'out_of_scope' ? 'text-ink-3' : ''}`} onClick={() => onGo(r.ch)}>
              <td className={`px-3 py-2 ${r.status === 'out_of_scope' ? '' : 'font-semibold text-ink'}`}>{r.label}</td>
              <td className="num px-3 py-2">{fmtCh(r.ch)}</td>
              <td className="num px-3 py-2 text-ink-2">{r.spans.map(([n, l]) => `${n}×${l}`).join(' + ') || '—'}</td>
              <td className="num px-3 py-2">{r.longest !== null ? `${r.longest} m` : '—'}</td>
              <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${PSTAT[r.status][1]}`}>{PSTAT[r.status][0]}</span></td>
              <td className="px-3 py-2 text-ink-2">{r.why.join('; ') || '—'}</td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-3">No bridge on this corridor needs a proof check.</td></tr>}</tbody>
        </table>
      </div>
    </section>
  )
}
