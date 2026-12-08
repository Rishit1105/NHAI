import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowUpRight, Download, FileText, RefreshCw } from 'lucide-react'
import { api, type Rag, type ReportCorridor, type ReportSummary, type Severity } from '@/lib/api'
import { useStore } from '@/lib/store'
import { SEVERITIES, SEV_HEX, SEV_TINT, SevGlyph } from '@/components/Severity'

const EASE = [0.16, 1, 0.3, 1] as const
// categorical slots in a fixed order (same as the report), so a cause keeps its colour everywhere
const CAT_HEX: Record<string, string> = { Land: '#257de0', Utility: '#f47230', Approval: '#00b894', Material: '#f2a600', Quality: '#ee7fac', Resource: '#008a17', Weather: '#6a4ce2' }
const RAG_UI: Record<Rag, { label: string; text: string; bg: string }> = {
  red: { label: 'At risk', text: 'text-crit', bg: 'bg-crit-tint' }, amber: { label: 'Watch', text: 'text-major-ink', bg: 'bg-major-tint' }, green: { label: 'On track', text: 'text-ok', bg: 'bg-ok-tint' },
}
const AREAS: [string, string][] = [['technical', 'Technical'], ['schedule', 'Schedules'], ['completeness', 'Completeness'], ['cost', 'Cost'], ['extraction', 'Extraction']]
const fdate = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }) : '–')

/**
 * Reports: the portfolio at a glance with the report's conclusions, and the two exports
 * (the conclusive report, print-ready, and the Excel workbook). Figures come from /api/report/summary.
 */
export default function Reports() {
  const [r, setR] = useState<ReportSummary | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const reviewChecks = useStore(s => s.review?.observations.filter(o => o.status !== 'pending_review').length)
  const load = () => { setBusy(true); api.reportSummary().then(x => { setR(x); setErr(null) }).catch(e => setErr(String(e))).finally(() => setBusy(false)) }
  useEffect(load, [reviewChecks])

  return (
    <div className="mx-auto flex h-full max-w-[1440px] flex-col overflow-hidden px-5 pb-4 pt-3.5 lg:px-8">
      <header className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 pb-3">
        <div className="min-w-0">
          <h1 className="text-[19px] font-semibold tracking-[-0.01em] text-ink">Reports</h1>
          <p className="text-[12.5px] text-ink-3">The conclusive report on every highway, with charts, ready to print, and the same data as an Excel workbook.</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {r && <span className="hidden text-[11.5px] text-ink-4 md:inline">As of {r.generated}</span>}
          <button className="btn btn-ghost btn-sm" onClick={load} disabled={busy} aria-label="Refresh figures"><RefreshCw size={13} className={busy ? 'animate-spin' : ''} /></button>
          <a className="btn" href="/api/report/xlsx" title="Summary with charts, issues by cause, layer progress, open issues, parts behind, DPR summary and the full register"><Download size={14} />Workbook (.xlsx)</a>
          <a className="btn btn-primary" href="/api/report/html" target="_blank" rel="noreferrer" title="Summary and actions, portfolio dashboard, DPR appraisal with fixes, a profile per corridor and the full register; print or save as PDF"><FileText size={14} />Open the conclusive report</a>
        </div>
      </header>

      {err && <div className="panel shrink-0 border-crit/40 bg-crit-tint p-3 text-[13px] text-crit">Could not load the report figures: {err}</div>}
      {!r && !err && <div className="grid flex-1 place-items-center text-[13px] text-ink-3">Putting the report together…</div>}
      {r && <Body r={r} />}
    </div>
  )
}

function Body({ r }: { r: ReportSummary }) {
  const gap = (r.physical - r.planned) * 100
  const dpr = r.dpr
  return (
    <>
      <dl className="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-[3px] border border-rule bg-rule sm:grid-cols-3 lg:grid-cols-6">
        <Kpi l="Corridors" v={`${r.corridors.length}`} u={`${Math.round(r.length_km)} km`} />
        <Kpi l="Built" v={`${(r.physical * 100).toFixed(1)}%`} u="length-weighted" />
        <Kpi l="Gap to plan" v={`${gap > 0 ? '+' : ''}${gap.toFixed(1)}`} u={`points · plan ${(r.planned * 100).toFixed(1)}%`} tone={gap < -4 ? 'text-crit' : undefined} />
        <Kpi l="At risk" v={`${r.rag.red ?? 0}`} u={`${r.rag.amber ?? 0} watch · ${r.rag.green ?? 0} on track`} tone="text-crit" />
        <Kpi l="Open issues" v={`${r.issues_open}`} u={`${r.stopped} parts stopped`} />
        <Kpi l="DPR findings" v={dpr ? `${dpr.total}` : '–'} u={dpr ? `${dpr.summary.by_severity.Critical ?? 0} critical · ${dpr.decided} test-checked` : 'no DPR reviewed'} />
      </dl>

      <div className={`mt-3 grid min-h-0 flex-1 gap-3 ${dpr ? 'xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,0.9fr)]' : 'xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]'}`}>
        {/* the corridors */}
        <div className="flex min-h-0 flex-col gap-3">
          <section className="panel flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex shrink-0 items-baseline gap-2 border-b border-rule px-4 py-2.5">
              <span className="text-[13px] font-semibold text-ink">Corridors against plan</span>
              <span className="text-[11.5px] text-ink-3">built (bar) and planned (tick), furthest behind first</span>
              <span className="sim-tag ml-auto">Simulated feed</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {[...r.corridors].sort((a, b) => a.variance_pp - b.variance_pp).map((c, i) => <CorridorRow key={c.id} c={c} i={i} />)}
            </div>
          </section>
          <Causes r={r} />
        </div>

        {/* conclusions */}
        <section className="panel flex min-h-0 flex-col overflow-hidden">
          <div className="shrink-0 border-b border-rule px-4 py-2.5 text-[13px] font-semibold text-ink">What the report concludes</div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {dpr && (
              <div className={`rounded-lg px-3 py-2.5 ${RAG_UI[dpr.verdict[1]].bg}`}>
                <div className={`text-[13px] font-semibold ${RAG_UI[dpr.verdict[1]].text}`}>NH-753B DPR: {dpr.verdict[0]}</div>
                <p className="mt-0.5 text-[12px] leading-relaxed text-ink-2">{dpr.verdict[2]}</p>
              </div>
            )}
            <div className="mt-3 text-[12px] font-semibold text-ink">Key findings</div>
            <ul className="mt-1 space-y-1.5">
              {r.findings.map((f, i) => <li key={i} className="flex gap-2 text-[12.5px] leading-relaxed text-ink-2"><span className="mt-[8px] h-1 w-1 shrink-0 rounded-full bg-ink-3" />{f}</li>)}
            </ul>
            {r.actions.length > 0 && <>
              <div className="mt-3 text-[12px] font-semibold text-ink">Recommended actions</div>
              <ol className="mt-1 space-y-1.5">
                {r.actions.map((a, i) => (
                  <li key={i} className="flex gap-2.5 text-[12.5px] leading-relaxed text-ink-2">
                    <span className="num mt-[1px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-reg-tint text-[10.5px] font-semibold text-reg">{i + 1}</span>{a}
                  </li>
                ))}
              </ol>
            </>}
          </div>
        </section>

        {/* the DPR and the exports */}
        <div className="flex min-h-0 flex-col gap-3">
          {dpr && <Dpr dpr={dpr} />}
        </div>
      </div>
    </>
  )
}

function Kpi({ l, v, u, tone }: { l: string; v: string; u: string; tone?: string }) {
  return (
    <div className="bg-sheet px-4 py-2.5">
      <dt className="label">{l}</dt>
      <dd className={`num mt-0.5 text-[20px] font-semibold tracking-[-0.01em] ${tone ?? 'text-ink'}`}>{v}</dd>
      <dd className="text-[11px] text-ink-4">{u}</dd>
    </div>
  )
}

function CorridorRow({ c, i }: { c: ReportCorridor; i: number }) {
  const nav = useNavigate()
  const setCorridor = useStore(s => s.setCorridor)
  const rag = RAG_UI[c.rag]
  return (
    <button onClick={() => { setCorridor(c.id); nav('/progress') }} title={c.conclusion}
      className="grid w-full grid-cols-[76px_minmax(0,1fr)_78px_64px_74px] items-center gap-3 border-b border-rule px-4 py-2 text-left hover:bg-reg-wash">
      <div>
        <div className="text-[12.5px] font-semibold text-ink">{c.ref}</div>
        <div className="text-[10.5px] text-ink-4">{Math.round(c.length_km)} km · {c.mode || '–'}</div>
      </div>
      <div className="relative h-[12px] rounded-[3px] bg-sheet-2" aria-label={`${(c.physical * 100).toFixed(0)}% built, ${(c.planned * 100).toFixed(0)}% planned`}>
        <motion.div className="absolute inset-y-0 left-0 rounded-[3px] bg-reg" initial={{ width: 0 }} animate={{ width: `${c.physical * 100}%` }} transition={{ duration: 0.6, delay: i * 0.03, ease: EASE }} />
        <div className="absolute -top-[3px] h-[18px] w-[2px] rounded bg-ink" style={{ left: `calc(${c.planned * 100}% - 1px)` }} />
      </div>
      <div className="num text-right text-[12px]">
        <span className="font-semibold text-ink">{(c.physical * 100).toFixed(0)}%</span>
        <span className={`ml-1 ${c.variance_pp < -4 ? 'text-crit' : 'text-ink-3'}`}>{c.variance_pp > 0 ? '+' : ''}{c.variance_pp.toFixed(1)}</span>
      </div>
      <div className="num text-right text-[11.5px]" title={`Forecast ${fdate(c.forecast)} against contract ${fdate(c.contract)}`}>
        <span className={c.delay_days > 30 ? 'font-semibold text-crit' : c.delay_days > 0 ? 'text-major-ink' : 'text-ok'}>{c.delay_days > 0 ? '+' : ''}{c.delay_days} d</span>
      </div>
      <span className={`justify-self-end rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${rag.text} ${rag.bg}`}>{rag.label}</span>
    </button>
  )
}

function Causes({ r }: { r: ReportSummary }) {
  const total = r.issues_open || 1
  return (
    <section className="panel shrink-0 px-4 py-3">
      <div className="flex items-baseline gap-2">
        <span className="text-[13px] font-semibold text-ink">What is holding work up</span>
        <span className="text-[11.5px] text-ink-3">{r.issues_open} open issues by cause</span>
      </div>
      <div className="mt-2 flex h-[14px] gap-[2px] overflow-hidden rounded-[4px]" role="img" aria-label="Open issues by cause">
        {r.cat_list.map((k, i) => (
          <motion.div key={k} title={`${k}: ${r.cats[k]}`} className="h-full first:rounded-l-[4px] last:rounded-r-[4px]" style={{ background: CAT_HEX[k] ?? '#9aa3ad' }}
            initial={{ width: 0 }} animate={{ width: `${(r.cats[k] / total) * 100}%` }} transition={{ duration: 0.6, delay: 0.1 + i * 0.04, ease: EASE }} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-2">
        {r.cat_list.map(k => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: CAT_HEX[k] ?? '#9aa3ad' }} />{k}<span className="num font-semibold text-ink">{r.cats[k]}</span></span>
        ))}
      </div>
    </section>
  )
}

function Dpr({ dpr }: { dpr: NonNullable<ReportSummary['dpr']> }) {
  const areas = AREAS.filter(([a]) => dpr.matrix[a] && SEVERITIES.some(s => dpr.matrix[a][s]))
  const mx = Math.max(1, ...areas.flatMap(([a]) => SEVERITIES.map(s => dpr.matrix[a][s])))
  return (
    <section className="panel flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-baseline gap-2 border-b border-rule px-4 py-2.5">
        <span className="text-[13px] font-semibold text-ink">NH-753B DPR appraisal</span>
        <span className="ml-auto text-[11.5px] text-ink-3"><span className="num">{dpr.summary.checks.toLocaleString('en-IN')}</span> checks</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-14 pt-3">
        <table className="w-full table-fixed text-[11.5px]" aria-label="Findings by area and severity">
          <thead><tr><th className="w-[30%]" />{SEVERITIES.map(s => <th key={s} className="pb-1 text-center font-semibold" title={s}><span className="inline-flex"><SevGlyph s={s} size={10} /></span></th>)}</tr></thead>
          <tbody>
            {areas.map(([a, l]) => (
              <tr key={a}><td className="py-[2px] pr-2 text-ink-2">{l}</td>
                {SEVERITIES.map(s => { const v = dpr.matrix[a][s], dark = v / mx > 0.55; return (
                  <td key={s} className="p-[2px]"><div className="num grid h-[24px] place-items-center rounded-[4px] font-semibold"
                    style={{ background: v ? (dark ? SEV_HEX[s as Severity] : SEV_TINT[s as Severity]) : '#fafbf9', color: v ? (dark ? '#fff' : '#18212d') : '#8b95a0' }}>{v || '–'}</div></td>) })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 text-[12px] font-semibold text-ink">Fix first</div>
        <ul className="mt-1 divide-y divide-rule">
          {dpr.top.slice(0, 8).map(t => (
            <li key={t.id}>
              <Link to={`/advisor?obs=${t.id}`} className="group flex gap-2 py-1.5 no-underline">
                <span className="mt-[3px]"><SevGlyph s={t.severity} size={10} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium text-ink group-hover:text-reg">{t.fix}</span>
                  <span className="block truncate text-[11px] text-ink-3">{t.rule}{t.ch ? ` · ${t.ch}` : ''}{t.cost_cr ? ` · ₹${t.cost_cr.toFixed(2)} Cr` : ''}</span>
                </span>
                <ArrowUpRight size={13} className="mt-[3px] shrink-0 text-ink-4 group-hover:text-reg" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
