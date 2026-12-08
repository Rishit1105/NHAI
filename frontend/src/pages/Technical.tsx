import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { fmtCh } from '@/lib/fmt'
import { PageHeader, Src, AreaFindings, RuleTable, openEvidence } from '@/components/Common'

interface H { sr: number; type: string; radius: number | null; transition: number | null; start: number; end: number; speed: number; e: number | null; ev: any }
interface V { sr: number; pvi: number; elev: number; g_in: number | null; g_out: number | null; A: number | null; curve: string | null; K: number | null; speed: number | null; L: number | null; ev: any }

function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; html: React.ReactNode } | null>(null)
  return { tip, setTip }
}

/** Horizontal curves: radius by chainage on a log axis against IRC:SP:84 Table 2.6 thresholds. */
function RadiusChart({ hcr }: { hcr: H[] }) {
  const curves = hcr.filter(h => h.radius)
  const ch0 = hcr[0]?.start ?? 0, ch1 = hcr[hcr.length - 1]?.end ?? 1
  const W = 1000, Hh = 250, L = 56, R = 14, T = 12, B = 26
  const lo = Math.log10(150), hi = Math.log10(20000)
  const x = (c: number) => L + ((c - ch0) / (ch1 - ch0)) * (W - L - R)
  const y = (r: number) => T + (1 - (Math.log10(Math.max(150, Math.min(20000, r))) - lo) / (hi - lo)) * (Hh - T - B)
  const { tip, setTip } = useTip()
  const ref = useRef<HTMLDivElement>(null)
  const col = (r: number) => (r < 250 ? '#b3261e' : r < 400 ? '#e8710a' : '#1f5f94')
  return (
    <div ref={ref} className="relative">
      <svg viewBox={`0 0 ${W} ${Hh}`} className="block h-[250px] w-full" preserveAspectRatio="none">
        {[200, 500, 1000, 2000, 5000, 10000].map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-rule)" vectorEffect="non-scaling-stroke" /></g>)}
        <line x1={L} x2={W - R} y1={y(250)} y2={y(250)} stroke="#b3261e" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        <line x1={L} x2={W - R} y1={y(400)} y2={y(400)} stroke="#e8710a" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        {curves.map(h => (
          <rect key={h.sr} x={x(h.start)} width={Math.max(1.6, x(h.end) - x(h.start))} y={y(h.radius!) - 3} height={6} rx={2} fill={col(h.radius!)}
            onMouseEnter={e => { const r = ref.current!.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, html: <><b className="ch">{fmtCh(h.start)} – {fmtCh(h.end)}</b><br />R = {h.radius} m · {h.type}<br />design speed {h.speed} km/h · e {h.e ?? '—'}%<br />transition {h.transition ? `${h.transition} m` : 'none'}</> }) }}
            onMouseLeave={() => setTip(null)} onClick={() => openEvidence(h.ev, `HCR row ${h.sr}`)} className="cursor-pointer" />
        ))}
      </svg>
      {[200, 500, 1000, 2000, 5000, 10000].map(v => <span key={v} className="num pointer-events-none absolute left-0 w-[50px] -translate-y-1/2 text-right text-[10.5px] text-ink-3" style={{ top: `${(y(v) / Hh) * 100}%` }}>{v >= 1000 ? `${v / 1000}k` : v} m</span>)}
      <span className="pointer-events-none absolute left-[58px] -translate-y-[115%] rounded-sm bg-sheet/90 px-1 text-[10.5px] font-semibold text-crit" style={{ top: `${(y(250) / Hh) * 100}%` }}>absolute min. 250 m</span>
      <span className="pointer-events-none absolute left-[58px] -translate-y-[115%] rounded-sm bg-sheet/90 px-1 text-[10.5px] font-semibold text-major-ink" style={{ top: `${(y(400) / Hh) * 100}%` }}>desirable min. 400 m</span>
      {tip && <div className="pointer-events-none absolute z-10 rounded-md border border-rule bg-sheet px-2 py-1.5 text-[11.5px] leading-relaxed text-ink-2 shadow-md" style={{ left: Math.min(tip.x + 12, (ref.current?.clientWidth ?? 600) - 220), top: tip.y + 10 }}>{tip.html}</div>}
    </div>
  )
}

/** Vertical profile: design grade line from PVIs, segments coloured by gradient against Table 2.8. */
function ProfileChart({ vcr }: { vcr: V[] }) {
  const pts = vcr.filter(v => v.elev)
  const ch0 = pts[0]?.pvi ?? 0, ch1 = pts[pts.length - 1]?.pvi ?? 1
  const e0 = Math.min(...pts.map(p => p.elev)) - 10, e1 = Math.max(...pts.map(p => p.elev)) + 10
  const W = 1000, Hh = 230, L = 56, R = 14, T = 10, B = 24
  const x = (c: number) => L + ((c - ch0) / (ch1 - ch0)) * (W - L - R)
  const y = (e: number) => T + (1 - (e - e0) / (e1 - e0)) * (Hh - T - B)
  const { tip, setTip } = useTip()
  const ref = useRef<HTMLDivElement>(null)
  const ticks = useMemo(() => { const s = Math.ceil(e0 / 50) * 50, o = []; for (let v = s; v <= e1; v += 50) o.push(v); return o }, [e0, e1])
  return (
    <div ref={ref} className="relative">
      <svg viewBox={`0 0 ${W} ${Hh}`} className="block h-[230px] w-full" preserveAspectRatio="none">
        {ticks.map(v => <line key={v} x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-rule)" vectorEffect="non-scaling-stroke" />)}
        <path d={`M${x(pts[0].pvi)},${Hh - B} ` + pts.map(p => `L${x(p.pvi)},${y(p.elev)}`).join(' ') + ` L${x(pts[pts.length - 1].pvi)},${Hh - B}Z`} fill="#1f5f94" opacity={0.06} />
        {pts.slice(0, -1).map((p, i) => {
          const q = pts[i + 1]
          const g = Math.abs(((q.elev - p.elev) / (q.pvi - p.pvi)) * 100)
          const c = g > 3.3 + 1e-6 ? '#b3261e' : g > 2.5 + 1e-6 ? '#e8710a' : '#1f5f94'
          return <line key={i} x1={x(p.pvi)} y1={y(p.elev)} x2={x(q.pvi)} y2={y(q.elev)} stroke={c} strokeWidth={2} vectorEffect="non-scaling-stroke"
            onMouseEnter={e => { const r = ref.current!.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, html: <><b className="ch">{fmtCh(p.pvi)} → {fmtCh(q.pvi)}</b><br />grade {g.toFixed(2)}%<br />FRL {p.elev.toFixed(2)} → {q.elev.toFixed(2)} m</> }) }}
            onMouseLeave={() => setTip(null)} />
        })}
        {pts.map(p => p.curve && <circle key={p.sr} cx={x(p.pvi)} cy={y(p.elev)} r={2.6} fill="#fff" stroke={p.curve === 'Crest' ? '#18212d' : '#66717e'} strokeWidth={1.2} vectorEffect="non-scaling-stroke" className="cursor-pointer" onClick={() => openEvidence(p.ev, `VCR PVI ${p.sr}`)} />)}
      </svg>
      {ticks.map(v => <span key={v} className="num pointer-events-none absolute left-0 w-[50px] -translate-y-1/2 text-right text-[10.5px] text-ink-3" style={{ top: `${(y(v) / Hh) * 100}%` }}>{v} m</span>)}
      {tip && <div className="pointer-events-none absolute z-10 rounded-md border border-rule bg-sheet px-2 py-1.5 text-[11.5px] leading-relaxed text-ink-2 shadow-md" style={{ left: Math.min(tip.x + 12, (ref.current?.clientWidth ?? 600) - 200), top: tip.y + 10 }}>{tip.html}</div>}
    </div>
  )
}

export default function Technical() {
  const [cr, setCr] = useState<{ hcr: H[]; vcr: V[]; k_table: Record<string, any> } | null>(null)
  const [dm, setDm] = useState<any>(null)
  const [sb, setSb] = useState<any>(null)
  useEffect(() => { api.extracted('curve_report').then(setCr); api.extracted('dpr_main').then(setDm); api.extracted('schedule_b').then(setSb) }, [])
  const hc = cr?.hcr.filter(h => h.radius) ?? []
  const below = hc.filter(h => h.radius! < 250).length, belowD = hc.filter(h => h.radius! >= 250 && h.radius! < 400).length
  const layers = ['BC', 'DBM', 'Reinforced WMM', 'GSB', 'Subgrade']
  const minKey: Record<string, string> = { BC: 'BC', DBM: 'DBM', 'Reinforced WMM': 'Reinforced WMM', GSB: 'GSB', Subgrade: 'Subgrade' }

  return (
    <div className="mx-auto max-w-[1480px] px-6 py-5">
      <PageHeader title="Technical validation" req="Requirement ii">
        Geometry, pavement and structure parameters are checked against IRC:SP:84-2019 Section 2 tables (as quoted in Schedule B), IRC:37, IRC:5 and Schedule B Clause 5.3.1. Each threshold carries its clause; every flagged curve opens its HCR / VCR row.
      </PageHeader>

      <div className="grid grid-cols-2 gap-4">
        <section className="panel col-span-2">
          <div className="panel-head"><span className="panel-title">Horizontal curves: radius against IRC:SP:84 Table 2.6</span>
            <span className="ml-auto flex gap-3 text-[11.5px] text-ink-2">
              <span><span className="num font-semibold text-ink">{hc.length}</span> curves</span>
              <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-crit" /><span className="num font-semibold text-ink">{below}</span> below 250 m</span>
              <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-major" /><span className="num font-semibold text-ink">{belowD}</span> 250–400 m</span>
              <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-reg" />≥ 400 m</span>
            </span></div>
          <div className="px-3 pb-2 pt-3">{cr ? <RadiusChart hcr={cr.hcr} /> : <div className="h-[250px] animate-pulse rounded bg-sheet-2" />}</div>
        </section>
        <section className="panel col-span-2">
          <div className="panel-head"><span className="panel-title">Vertical profile: grade against Table 2.8 (ruling 2.5 %, limiting 3.3 %)</span>
            <span className="ml-auto flex gap-3 text-[11.5px] text-ink-2">
              <span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-reg" />≤ 2.5 %</span><span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-major" />2.5–3.3 %</span><span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-crit" />&gt; 3.3 %</span>
              <span className="flex items-center gap-1"><svg width="8" height="8"><circle cx="4" cy="4" r="3" fill="#fff" stroke="#18212d" /></svg>vertical curve</span>
            </span></div>
          <div className="px-3 pb-2 pt-3">{cr ? <ProfileChart vcr={cr.vcr} /> : <div className="h-[230px] animate-pulse rounded bg-sheet-2" />}</div>
        </section>

        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title">Pavement crust: DPR vs Schedule B Cl. 5.3.1</span></div>
          {dm && sb && <table className="tbl">
            <thead><tr><th>Layer</th><th className="r">DPR main c/w (mm)</th><th className="r">Schedule B minimum (mm)</th><th>Result</th></tr></thead>
            <tbody>
              {layers.map(k => {
                const d = dm.pavement_flexible[k], m = sb.pavement_min.flexible[minKey[k]]
                const ok = d && m ? d.mcw >= m.value : null
                return <tr key={k}><td className="font-medium text-ink">{k}</td>
                  <td className="r num">{d ? <Src ev={d.ev}>{d.mcw}</Src> : '—'}</td>
                  <td className="r num">{m ? <Src ev={m.ev}>{m.value}</Src> : '—'}</td>
                  <td>{ok === null ? '—' : ok ? <span className="font-semibold text-ok">complies</span> : <span className="font-semibold text-crit">{m.value - d.mcw} mm short</span>}</td></tr>
              })}
            </tbody>
          </table>}
          {dm && sb && <div className="border-t border-rule px-4 py-2 text-[12px] text-ink-2">Design traffic: computed <Src ev={dm.msa_computed.ev}>{dm.msa_computed.value} msa</Src>, adopted <Src ev={dm.msa_design.ev}>{dm.msa_design.value} msa</Src>, contract minimum <Src ev={sb.min_msa.ev}>{sb.min_msa.value} msa</Src>. Design life <Src ev={dm.design_life.ev}>{dm.design_life.value} years</Src>.</div>}
        </section>

        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title">Grade-separated structures: clearance (Cl. 2.10.2)</span></div>
          {sb && <table className="tbl">
            <thead><tr><th>Type</th><th className="r">No.</th><th className="r">Vertical (m)</th><th className="r">Horizontal (m)</th><th className="r">Required</th></tr></thead>
            <tbody>
              {(['VUP', 'LVUP', 'PUP'] as const).map(k => {
                const list = sb[k.toLowerCase()] as any[]
                const uc = sb.underpass_clearances[k === 'PUP' ? 'SVUP' : k]; const req = uc ? `${uc.vertical} × ${uc.horizontal}${k === 'PUP' ? ' (SVUP)' : ''}` : '—'
                const vc = [...new Set(list.map(v => v.vertical_clearance))].join(', ')
                const hc2 = [...new Set(list.map(v => v.clear_span))].join(', ')
                return <tr key={k}><td className="font-medium text-ink">{k}</td><td className="r num">{list.length}</td><td className="r num"><Src ev={list[0]?.ev}>{vc}</Src></td><td className="r num">{hc2}</td><td className="r num text-ink-3">{req}</td></tr>
              })}
            </tbody>
          </table>}
          <div className="border-t border-rule px-4 py-2 text-[12px] text-ink-3">IRC:5 span classification, extra widening on curves (Table 2.5), superelevation (Cl. 2.9.3) and sight-distance K-values (Table 2.7) are checked by the rules below.</div>
        </section>
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4">
        <RuleTable area="technical" />
        <AreaFindings area="technical" />
      </div>
    </div>
  )
}
