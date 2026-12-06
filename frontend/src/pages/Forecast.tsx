import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, Info, RotateCcw } from 'lucide-react'
import { api, type OverrunInfo, type OverrunInput, type OverrunOut } from '@/lib/api'
import { useStore } from '@/lib/store'
import { PageHeader } from '@/components/Common'

const EASE = [0.16, 1, 0.3, 1] as const
const FLAGS: { k: keyof OverrunInput; label: string }[] = [
  { k: 'greenfield', label: 'Greenfield / expressway' }, { k: 'rehab', label: 'Upgrading an existing road' },
  { k: 'bypass', label: 'Bypass or ring road' }, { k: 'bridge', label: 'Major bridge / ROB' },
  { k: 'elevated', label: 'Flyover / interchange' }, { k: 'tunnel', label: 'Tunnel' },
  { k: 'hill_road', label: 'Ghat or hill section' }, { k: 'balance_work', label: 'Balance work (re-awarded)' },
  { k: 'package', label: 'Package of a larger corridor' }, { k: 'paved_shoulder', label: 'Two-lane with paved shoulder' },
  { k: 'bharatmala', label: 'Bharatmala' }, { k: 'connectivity', label: 'Port / border connectivity' },
]
const RISK_TONE = { High: 'border-crit/40 bg-crit-tint text-crit', Medium: 'border-major/40 bg-major-tint text-major-ink', Low: 'border-ok/40 bg-ok-tint text-ok' }
const title = (s: string) => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/\bAnd\b/g, 'and')

/**
 * DPR-stage overrun forecast. A discrete-time survival model trained on MoSPI's monthly project-monitoring panel
 * (NHAI, MoRTH, NHIDCL, BRO projects of ₹150 Cr and above) predicts when the project will finish and how likely the
 * cost is to be revised up, from what the DPR states. Every number comes from /api/overrun.
 */
export default function Forecast() {
  const corridorId = useStore(s => s.corridorId)
  const corridors = useStore(s => s.corridors)
  const [info, setInfo] = useState<OverrunInfo | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [x, setX] = useState<OverrunInput | null>(null)
  const [base, setBase] = useState<{ inputs: OverrunInput; sources: Record<string, string>; synthetic: boolean } | null>(null)
  const [out, setOut] = useState<OverrunOut | null>(null)
  const [busy, setBusy] = useState(false)
  const [more, setMore] = useState(false)
  const seq = useRef(0)

  useEffect(() => { api.overrunInfo().then(setInfo).catch(e => setErr(String(e.message ?? e))) }, [])
  useEffect(() => {
    api.overrunPrefill(corridorId).then(p => { setBase(p); setX(p.inputs) }).catch(e => setErr(String(e.message ?? e)))
  }, [corridorId])
  useEffect(() => {
    if (!x || !(x.cost_cr > 0) || !(x.duration_months >= 3)) return
    const n = ++seq.current
    setBusy(true)
    const t = setTimeout(() => {
      api.overrun(x).then(r => { if (n === seq.current) { setOut(r); setErr(null) } })
        .catch(e => { if (n === seq.current) setErr(String(e.message ?? e)) })
        .finally(() => { if (n === seq.current) setBusy(false) })
    }, 250)
    return () => clearTimeout(t)
  }, [x])

  const set = <K extends keyof OverrunInput>(k: K, v: OverrunInput[K]) => setX(p => (p ? { ...p, [k]: v } : p))
  const changed = useMemo(() => base && x ? (Object.keys(x) as (keyof OverrunInput)[]).filter(k => x[k] !== base.inputs[k]) : [], [x, base])
  const corridor = corridors.find(c => c.id === corridorId)

  return (
    <div className="mx-auto flex h-full max-w-[1480px] flex-col px-6 py-5">
      <PageHeader title="Overrun forecast" req="ML · MoSPI outcomes">
        Two in five highway projects finish late and one in five costs more than sanctioned, and audits trace much of it to the DPR. This model learned from {info ? info.n_projects.toLocaleString('en-IN') : '…'} NHAI, MoRTH and NHIDCL projects tracked month by month in MoSPI's monitoring reports. It reads the DPR's own figures and gives the finish date and cost risk before the project is sanctioned, with the reasons.
      </PageHeader>

      {err && <div className="mb-3 rounded-md border border-crit/30 bg-crit-tint px-3 py-2 text-[12.5px] text-crit">{err}</div>}

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[360px_1fr]">
        {/* ---------------------------------------------------------------- inputs */}
        <section className="panel flex min-h-0 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
            <div>
              <div className="text-[13px] font-semibold text-ink">Project, as the DPR states it</div>
              <div className="text-[11.5px] text-ink-3">{corridor?.name ?? corridorId}{base?.synthetic ? ' · synthetic DPR' : ' · real DPR'}</div>
            </div>
            <button className="btn h-7 px-2 text-[12px]" disabled={!changed.length} onClick={() => base && setX(base.inputs)} title="Back to the DPR's figures"><RotateCcw size={13} />DPR values</button>
          </div>
          {x && info ? (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              <Field label="Project name" src={base?.sources.name}>
                <input className="field w-full" value={x.name} onChange={e => set('name', e.target.value)} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Agency">
                  <select className="field w-full" value={x.agency} onChange={e => set('agency', e.target.value)}>
                    {['NHAI', 'MoRTH', 'NHIDCL', 'BRO'].map(a => <option key={a}>{a}</option>)}
                  </select>
                </Field>
                <Field label="State" src={base?.sources.state}>
                  <select className="field w-full" value={(x.state || '').toUpperCase()} onChange={e => set('state', e.target.value)}>
                    {!info.categories.state.includes((x.state || '').toUpperCase()) && <option value={(x.state || '').toUpperCase()}>{x.state || 'Choose'}</option>}
                    {info.categories.state.filter(s => s !== 'UNKNOWN').map(s => <option key={s} value={s}>{title(s)}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Num label="Total project cost" unit="₹ Cr" v={x.cost_cr} on={v => set('cost_cr', v ?? 0)} src={base?.sources.cost_cr} />
                <Num label="Construction period" unit="months" v={x.duration_months} on={v => set('duration_months', v ?? 0)} src={base?.sources.duration_months} />
                <Num label="Length" unit="km" v={x.length_km ?? null} on={v => set('length_km', v)} src={base?.sources.length_km} />
                <Field label="Lanes" src={base?.sources.lanes}>
                  <select className="field w-full" value={x.lanes ?? ''} onChange={e => set('lanes', e.target.value ? Number(e.target.value) : null)}>
                    <option value="">Not stated</option>
                    {[2, 4, 6, 8].map(n => <option key={n} value={n}>{n} lanes</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Kind of work" src={base?.sources.greenfield}>
                <div className="flex flex-wrap gap-1.5">
                  {FLAGS.map(f => {
                    const on = !!x[f.k]
                    return (
                      <button key={f.k} type="button" onClick={() => set(f.k, !on as never)}
                        className={`rounded-full border px-2.5 py-1 text-[11.5px] transition-colors ${on ? 'border-reg bg-reg-tint font-medium text-reg-2' : 'border-rule bg-sheet text-ink-3 hover:border-rule-2 hover:text-ink-2'}`}>
                        {f.label}
                      </button>
                    )
                  })}
                </div>
              </Field>
              {changed.length > 0 && <p className="text-[11.5px] text-ink-3">{changed.length} value{changed.length > 1 ? 's' : ''} changed from the DPR: the forecast is a what-if.</p>}
            </div>
          ) : <div className="m-4 h-64 animate-pulse rounded-lg bg-sheet-2" />}
        </section>

        {/* ---------------------------------------------------------------- forecast */}
        <section className="flex min-h-0 flex-col gap-4 overflow-y-auto">
          {out ? (
            <>
              <div className={`panel grid grid-cols-2 gap-px overflow-hidden bg-rule p-0 transition-opacity md:grid-cols-4 ${busy ? 'opacity-70' : ''}`}>
                <Kpi l="Expected delay" v={`${out.delay_months.median > 0 ? '+' : ''}${out.delay_months.median.toFixed(0)}`} u="months"
                  sub={`80% band ${fmtD(out.delay_months.p10)} to ${fmtD(out.delay_months.p90)} months`} tone={out.delay_months.median > 12 ? 'text-crit' : out.delay_months.median > 3 ? 'text-major-ink' : 'text-ok'} />
                <Kpi l="Chance of slipping 12+ months" v={`${Math.round(out.p_delay_over_12m * 100)}`} u="%"
                  sub={<span className={`rounded border px-1.5 py-px text-[11px] font-semibold ${RISK_TONE[out.risk]}`}>{out.risk} risk</span>} />
                <Kpi l="Chance of finishing on time" v={`${Math.round(out.p_on_time * 100)}`} u="%" sub={`planned ${out.planned_months.toFixed(0)} months from sanction`} />
                <Kpi l="Chance of a cost revision > 5%" v={`${Math.round(out.p_cost_overrun * 100)}`} u="%"
                  sub={`expected escalation ${out.expected_cost_overrun_pct.toFixed(1)}%`} tone={out.p_cost_overrun > 0.4 ? 'text-major-ink' : undefined} />
              </div>

              <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
                <div className="panel px-4 py-3">
                  <div className="text-[13px] font-semibold text-ink">When will it be finished?</div>
                  <div className="text-[11.5px] text-ink-3">Share of comparable projects completed, by months from sanction.</div>
                  <FinishChart out={out} />
                </div>
                <div className="panel px-4 py-3">
                  <div className="text-[13px] font-semibold text-ink">Why: what moves the finish date</div>
                  <div className="text-[11.5px] text-ink-3">Months added (red) or saved (green) against a typical project, one input at a time.</div>
                  <Drivers rows={out.drivers.slice(0, 7).map(d => ({ text: d.text, v: d.months ?? 0, sub: d.p_late_pts ? `${d.p_late_pts > 0 ? '+' : ''}${d.p_late_pts} pts risk of 12+ months` : '' }))} unit="mo" />
                  {out.cost_drivers.length > 0 && (
                    <>
                      <div className="mt-4 text-[13px] font-semibold text-ink">What moves the cost risk</div>
                      <Drivers rows={out.cost_drivers.slice(0, 4).map(d => ({ text: d.text, v: d.pts ?? 0, sub: '' }))} unit="pts" />
                    </>
                  )}
                </div>
              </div>

              <div className="panel">
                <button className="flex w-full items-center justify-between px-4 py-2.5 text-left" onClick={() => setMore(m => !m)}>
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-ink"><Info size={14} className="text-reg" />How far to trust this</span>
                  <span className="flex items-center gap-3 text-[11.5px] text-ink-3">
                    {info && <>Cost AUC {info.metrics.cost_auc.toFixed(2)} · timing AUC {info.metrics.hazard_auc_same_clock.toFixed(2)} at the same point of life · {info.n_completions} completions</>}
                    <ChevronDown size={15} className={`transition-transform ${more ? 'rotate-180' : ''}`} />
                  </span>
                </button>
                <AnimatePresence initial={false}>
                  {more && info && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: EASE }} className="overflow-hidden">
                      <Trust info={info} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </>
          ) : <div className="panel h-72 animate-pulse bg-sheet-2" />}
        </section>
      </div>
    </div>
  )
}

const fmtD = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(0)}`

function Field({ label, src, children }: { label: string; src?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11.5px] font-medium text-ink-2">{label}</span>
      {children}
      {src && <span className="mt-0.5 block truncate text-[10.5px] text-ink-4" title={src}>{src}</span>}
    </label>
  )
}

function Num({ label, unit, v, on, src }: { label: string; unit: string; v: number | null; on: (v: number | null) => void; src?: string }) {
  return (
    <Field label={label} src={src}>
      <div className="relative">
        <input className="field num w-full pr-12" type="number" min={0} step="any" value={v ?? ''} onChange={e => on(e.target.value === '' ? null : Number(e.target.value))} />
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-[11px] text-ink-4">{unit}</span>
      </div>
    </Field>
  )
}

function Kpi({ l, v, u, sub, tone }: { l: string; v: string; u: string; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className="bg-sheet px-4 py-3">
      <div className="text-[11.5px] text-ink-3">{l}</div>
      <motion.div key={v} initial={{ opacity: 0.4, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE }}
        className={`num mt-0.5 text-[26px] font-semibold leading-none tracking-[-0.02em] ${tone ?? 'text-ink'}`}>{v}<span className="ml-1 text-[13px] font-medium text-ink-3">{u}</span></motion.div>
      {sub && <div className="mt-1.5 text-[11.5px] text-ink-3">{sub}</div>}
    </div>
  )
}

function FinishChart({ out }: { out: OverrunOut }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 560, H = 220, L = 34, R = 12, T = 12, B = 28
  const pts = out.curve
  const maxM = Math.max(pts[pts.length - 1]?.month ?? 60, out.planned_months + 24)
  const x = (m: number) => L + (m / maxM) * (W - L - R)
  const y = (p: number) => T + (1 - p) * (H - T - B)
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.month).toFixed(1)},${y(p.p_done).toFixed(1)}`).join('')
  const plan = out.planned_months, f = out.finish_months
  const ticks = Array.from({ length: Math.floor(maxM / 12) + 1 }, (_, i) => i * 12)
  const hp = hover != null ? pts.reduce((a, b) => (Math.abs(b.month - hover) < Math.abs(a.month - hover) ? b : a), pts[0]) : null
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={`Median finish ${f.median} months from sanction against ${plan} planned`}
      onMouseMove={e => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); setHover(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * maxM) }}
      onMouseLeave={() => setHover(null)}>
      {[0, 0.25, 0.5, 0.75, 1].map(p => <g key={p}><line x1={L} x2={W - R} y1={y(p)} y2={y(p)} stroke="#eceee9" /><text x={L - 6} y={y(p) + 3.5} textAnchor="end" fontSize="10" fill="#8b95a0">{p * 100}%</text></g>)}
      {ticks.map(m => <text key={m} x={x(m)} y={H - 10} textAnchor="middle" fontSize="10" fill="#8b95a0">{m}</text>)}
      <text x={W - R} y={H - 0} textAnchor="end" fontSize="9.5" fill="#8b95a0">months from sanction</text>
      <rect x={x(f.p10)} y={T} width={Math.max(0, x(f.p90) - x(f.p10))} height={H - T - B} fill="#e6edf6" opacity="0.7" />
      <line x1={x(plan)} x2={x(plan)} y1={T} y2={H - B} stroke="#18212d" strokeDasharray="3 3" />
      <text x={x(plan) + 4} y={T + 10} fontSize="10" fill="#18212d">planned</text>
      <line x1={x(plan + 12)} x2={x(plan + 12)} y1={T} y2={H - B} stroke="#b3261e" strokeDasharray="2 3" opacity="0.7" />
      <text x={x(plan + 12) + 4} y={T + 22} fontSize="10" fill="#b3261e">+12 months</text>
      <motion.path d={d} fill="none" stroke="#2c5c9a" strokeWidth="2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, ease: EASE }} key={d} />
      <circle cx={x(f.median)} cy={y(0.5)} r="4.5" fill="#2c5c9a" stroke="#fff" strokeWidth="2" />
      <text x={x(f.median) + 7} y={y(0.5) + 14} fontSize="10.5" fill="#244d82" fontWeight="600">median {f.median.toFixed(0)} mo</text>
      {hp && (
        <g pointerEvents="none">
          <line x1={x(hp.month)} x2={x(hp.month)} y1={T} y2={H - B} stroke="#66717e" strokeWidth="1" />
          <circle cx={x(hp.month)} cy={y(hp.p_done)} r="4" fill="#fff" stroke="#2c5c9a" strokeWidth="2" />
          <g transform={`translate(${Math.min(x(hp.month) + 8, W - 150)},${Math.max(y(hp.p_done) - 34, T)})`}>
            <rect width="140" height="28" rx="4" fill="#18212d" opacity="0.92" />
            <text x="8" y="12" fontSize="10" fill="#fff">month {hp.month} ({fmtD(hp.month - plan)} vs plan)</text>
            <text x="8" y="23" fontSize="10" fill="#cbd1ca">{Math.round(hp.p_done * 100)}% of such projects done</text>
          </g>
        </g>
      )}
    </svg>
  )
}

function Drivers({ rows, unit }: { rows: { text: string; v: number; sub: string }[]; unit: string }) {
  if (!rows.length) return <p className="mt-3 text-[12px] text-ink-3">Every input is close to a typical project.</p>
  const max = Math.max(...rows.map(r => Math.abs(r.v)), 1)
  return (
    <ul className="mt-2 space-y-1.5">
      {rows.map((r, i) => (
        <motion.li key={r.text} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03, duration: 0.25, ease: EASE }}
          className="grid grid-cols-[minmax(0,1fr)_110px_68px] items-center gap-2 text-[12px]">
          <span className="truncate text-ink-2" title={r.sub || r.text}>{r.text}</span>
          <span className="relative h-2.5 rounded-full bg-[#f0f2ef]">
            <span className="absolute inset-y-0 left-1/2 w-px bg-rule-2" />
            <span className={`absolute inset-y-0 rounded-full ${r.v > 0 ? 'left-1/2 bg-crit/75' : 'right-1/2 bg-ok/75'}`} style={{ width: `${(Math.abs(r.v) / max) * 50}%` }} />
          </span>
          <span className={`num whitespace-nowrap text-right font-semibold ${r.v > 0 ? 'text-crit' : 'text-ok'}`}>{r.v > 0 ? '+' : ''}{r.v.toFixed(unit === 'mo' ? 1 : 0)} {unit}</span>
        </motion.li>
      ))}
    </ul>
  )
}

function Trust({ info }: { info: OverrunInfo }) {
  const m = info.metrics
  return (
    <div className="grid gap-5 border-t border-rule px-4 py-4 text-[12px] text-ink-2 lg:grid-cols-3">
      <div>
        <div className="mb-1.5 font-semibold text-ink">Data</div>
        <p className="leading-relaxed">{info.source}: {info.reports.length} monthly reports, {info.reports[0]} to {info.reports[info.reports.length - 1]}. {info.n_projects.toLocaleString('en-IN')} projects ({Object.entries(info.by_agency).map(([a, n]) => `${a} ${n}`).join(', ')}), followed month by month: {info.n_completions} left the ongoing list as completed, {info.n_censored} are still running or were lost to follow-up.</p>
        <p className="mt-2 leading-relaxed text-ink-3">A survival model, so projects still running count for the months they have survived instead of being dropped, and projects already under way in June 2024 enter only from when they were first seen.</p>
      </div>
      <div>
        <div className="mb-1.5 font-semibold text-ink">Out-of-sample skill (5-fold, by project)</div>
        <table className="w-full text-[12px]">
          <tbody>
            <Row k="Cost revision > 5%, AUC" v={m.cost_auc.toFixed(3)} b={`base rate ${Math.round(m.cost_rate * 100)}%`} />
            <Row k="Finish timing, same point of life" v={m.hazard_auc_same_clock.toFixed(3)} b={`${m.hazard_auc_same_clock_clock_only.toFixed(3)} with the clock alone`} />
            <Row k="Monthly completion, AUC" v={m.hazard_auc.toFixed(3)} b={`${m.hazard_auc_clock_only.toFixed(3)} clock only`} />
            <Row k="12+ month slip, Brier" v={m.late12_brier.toFixed(3)} b={`AUC ${m.late12_auc.toFixed(2)}; resolved projects skew old, ${Math.round(m.late12_rate * 100)}% late`} />
          </tbody>
        </table>
        <div className="mt-3 mb-1 font-semibold text-ink">Calibration of the 12-month risk</div>
        <div className="flex items-end gap-1.5">
          {info.calibration.map((c, i) => (
            <div key={i} className="flex-1 text-center" title={`${c.n} projects: predicted ${Math.round(c.predicted * 100)}%, observed ${Math.round(c.observed * 100)}%`}>
              <div className="relative mx-auto h-14 w-full rounded-sm bg-[#f0f2ef]">
                <div className="absolute inset-x-1 bottom-0 rounded-sm bg-reg/70" style={{ height: `${c.observed * 100}%` }} />
                <div className="absolute inset-x-0 h-0.5 bg-ink" style={{ bottom: `${c.predicted * 100}%` }} />
              </div>
              <div className="num mt-0.5 text-[10px] text-ink-4">{Math.round(c.predicted * 100)}%</div>
            </div>
          ))}
        </div>
        <div className="mt-1 text-[10.5px] text-ink-4">bar = observed share, line = predicted, five groups of projects</div>
      </div>
      <div>
        <div className="mb-1.5 font-semibold text-ink">Limits</div>
        <ul className="list-disc space-y-1 pl-4 leading-relaxed">
          <li>Completion is inferred when a project leaves the ongoing list between two reports; the month is placed inside that gap.</li>
          <li>MoSPI notes agencies under-report revised costs, so cost risk is a floor.</li>
          <li>Timing is hard to call from headline figures: the clock explains most of when projects finish, and the inputs add a modest, measurable edge. Treat the delay as a range, not a date.</li>
          <li>Features come from the project name and headline figures; a DPR's own defects are not yet inputs. The appraisal findings on the other pages are the second half of the picture.</li>
          <li>Average effect of each input on the finish date: {info.importance.slice(0, 4).map(d => `${d.label.toLowerCase()} ${d.months.toFixed(1)} mo`).join(', ')}.</li>
        </ul>
      </div>
    </div>
  )
}

function Row({ k, v, b }: { k: string; v: string; b: string }) {
  return <tr className="border-b border-[#eceee9] last:border-0"><td className="py-1 pr-2 text-ink-3">{k}</td><td className="num py-1 pr-2 text-right font-semibold text-ink">{v}</td><td className="py-1 text-[11px] text-ink-4">{b}</td></tr>
}
