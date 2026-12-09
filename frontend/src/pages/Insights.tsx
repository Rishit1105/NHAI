import { T } from '@/components/Common'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Database, Download } from 'lucide-react'
import type { Severity } from '@/lib/api'
import { Offline, PageHeader, Stat } from '@/components/Common'
import { SEV_HEX } from '@/components/Severity'
import { useJson } from '@/twins/shared'
import { toast } from '@/components/Toasts'

interface Dpr { cid: string; name: string; length_km: number; synthetic: number; Critical: number; Major: number; Minor: number; Advisory: number; total: number; per_100_km: number | null; crore_per_km: number | null }
interface Dash {
  kpi: { dprs: number; km: number; findings: number; critical_open: number; pass_rate: number; decided: number; boq_crore: number }
  by_dpr: Dpr[]; rules: { rule_id: string; title: string; area: string; findings: number; dprs: number }[]; areas: { area: string; cid: string; n: number }[]
}
const SEVS: Severity[] = ['Critical', 'Major', 'Minor', 'Advisory']
const area = (s: string) => s.replace(/^[ivx]+\.\s*/i, '')
const short = (n: string) => n.split(/\s/)[0]

/** Every review at a glance, from the warehouse. */
export default function Insights() {
  const q = useJson<Dash>('/api/warehouse/dashboard')
  const [hot, setHot] = useState<string | null>(null)
  if (q.error) return <Offline what="The dashboard" />
  const d = q.data
  if (!d) return <div className="skeleton m-6 h-[70vh]" />
  const k = d.kpi
  const top = Math.max(...d.by_dpr.map(r => r.total), 1)
  const areas = [...new Set(d.areas.map(a => a.area))]
  const cell = (a: string, c: string) => d.areas.find(x => x.area === a && x.cid === c)?.n ?? 0
  const cmax = Math.max(...d.areas.map(a => a.n), 1)
  const synthetic = d.by_dpr.some(r => r.synthetic)
  return (
    <div className="mx-auto max-w-[1280px] px-6 pb-24 pt-6">
      <PageHeader title="Every review at a glance" actions={<>
        <Link to="/warehouse" className="btn no-underline"><Database size={14} />Ask in SQL</Link>
        <a href="/api/warehouse/powerbi.zip" download className="btn no-underline" onClick={() => toast('Preparing the Power BI files: one CSV per table, a Power Query script and a README', { tone: 'info' })}><Download size={14} />Power BI</a></>}>
        From the warehouse, rebuilt when a review or a decision changes. {synthetic && <b className="font-semibold text-ink">Most of these DPRs are synthetic, so the patterns show what the dashboard answers, not facts about real projects.</b>}
      </PageHeader>

      <div className="figs">
        <Stat label="DPRs" value={k.dprs} sub={`${k.km.toLocaleString('en-IN')} km of road`} />
        <Stat label="Findings" value={k.findings.toLocaleString('en-IN')} sub={`${k.critical_open} Critical still open`} />
        <Stat label="Checks passed" value={`${(k.pass_rate * 100).toFixed(1)}%`} sub="of every rule run" />
        <Stat label="Decided by an officer" value={`${(k.decided * 100).toFixed(0)}%`} sub={`BOQs worth ₹${k.boq_crore.toLocaleString('en-IN')} Cr`} />
      </div>

      <section className="mt-12">
        <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink"><T>Findings by DPR</T></h2>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-ink-2" aria-label="Legend">{SEVS.map(s => <span key={s} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: SEV_HEX[s] }} />{s}</span>)}</div>
        <ul className="mt-4 space-y-2">{d.by_dpr.map(r => (
          <li key={r.cid} className="grid grid-cols-[88px_1fr_44px] items-center gap-3 text-[13px]" onMouseEnter={() => setHot(r.cid)} onMouseLeave={() => setHot(null)}>
            <span className={`truncate ${hot === r.cid ? 'font-semibold text-ink' : 'text-ink-2'}`} title={r.name}>{short(r.name)}</span>
            <span className="flex h-5 gap-[2px]" style={{ width: `${(r.total / top) * 100}%` }}>{SEVS.map(s => r[s] > 0 && (
              <span key={s} title={`${short(r.name)}: ${r[s]} ${s}`} className="h-full first:rounded-l-[2px] last:rounded-r-[4px]" style={{ flex: r[s], background: SEV_HEX[s] }} />))}</span>
            <span className="num text-right font-semibold text-ink">{r.total}</span>
          </li>))}</ul>
      </section>

      <div className="mt-12 grid gap-12 md:grid-cols-2">
        <Bars title="Findings per 100 km" rows={d.by_dpr.filter(r => r.per_100_km != null).map(r => ({ key: r.cid, label: short(r.name), v: r.per_100_km! }))} hot={hot} setHot={setHot} fmt={v => v.toFixed(1)} />
        <Bars title="BOQ cost per km" rows={d.by_dpr.filter(r => r.crore_per_km).map(r => ({ key: r.cid, label: short(r.name), v: r.crore_per_km! }))} hot={hot} setHot={setHot} fmt={v => `₹${v.toFixed(1)} Cr`} />
      </div>

      <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_1.15fr]">
        <section>
          <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink"><T>Most common findings</T></h2>
          <ol className="mt-3 border-t border-rule-2">{d.rules.map(r => (
            <li key={r.rule_id} className="grid grid-cols-[1fr_auto] gap-x-3 border-b border-rule py-2 text-[13.5px]">
              <span className="text-ink">{r.title}<span className="block text-[11.5px] text-ink-3">{area(r.area)} · in {r.dprs} of {k.dprs} DPRs</span></span>
              <span className="num self-center text-[18px] font-semibold text-ink">{r.findings}</span></li>))}</ol>
        </section>
        <section>
          <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink">Where each DPR goes wrong</h2>
          <div className="mt-3 overflow-x-auto"><table className="w-full border-collapse text-[12.5px]">
            <thead><tr><th className="py-1.5 pr-2 text-left font-medium text-ink-3"><T>Area</T></th>{d.by_dpr.map(r => <th key={r.cid} className={`px-0.5 py-1.5 text-center font-medium ${hot === r.cid ? 'text-ink' : 'text-ink-3'}`}>{short(r.name)}</th>)}</tr></thead>
            <tbody>{areas.map(a => <tr key={a}>
              <td className="py-[2px] pr-2 text-ink-2">{area(a)}</td>
              {d.by_dpr.map(r => { const n = cell(a, r.cid); return (
                <td key={r.cid} className="p-[1px]" onMouseEnter={() => setHot(r.cid)} onMouseLeave={() => setHot(null)}>
                  <div title={`${short(r.name)}, ${area(a)}: ${n}`} className="num grid h-8 min-w-[34px] place-items-center rounded-[2px]" style={{ background: n ? `color-mix(in oklab, var(--color-ink) ${12 + (n / cmax) * 78}%, var(--color-paper))` : 'var(--color-rule)', color: n / cmax > 0.45 ? 'var(--color-paper)' : 'var(--color-ink)' }}>{n || ''}</div></td>) })}
            </tr>)}</tbody></table></div>
          <p className="mt-2 text-[12px] text-ink-3">Darker means more findings. The numbers are in each cell.</p>
        </section>
      </div>
    </div>
  )
}

function Bars({ title, rows, hot, setHot, fmt }: { title: string; rows: { key: string; label: string; v: number }[]; hot: string | null; setHot: (k: string | null) => void; fmt: (v: number) => string }) {
  const s = [...rows].sort((a, b) => b.v - a.v), top = Math.max(...s.map(r => r.v), 1)
  return (
    <section>
      <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink">{title}</h2>
      <ul className="mt-3 space-y-1.5">{s.map(r => (
        <li key={r.key} className="grid grid-cols-[88px_1fr_76px] items-center gap-3 text-[13px]" onMouseEnter={() => setHot(r.key)} onMouseLeave={() => setHot(null)} title={`${r.label}: ${fmt(r.v)}`}>
          <span className={hot === r.key ? 'font-semibold text-ink' : 'text-ink-2'}>{r.label}</span>
          <span className="h-4"><span className="block h-full rounded-r-[4px]" style={{ width: `${(r.v / top) * 100}%`, background: hot === r.key ? 'var(--color-saf)' : 'var(--color-ink)' }} /></span>
          <span className="num text-right text-ink">{fmt(r.v)}</span></li>))}</ul>
    </section>
  )
}
