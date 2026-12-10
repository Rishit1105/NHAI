import { T } from '@/components/Common'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { FileSpreadsheet, FileText, Map as MapIcon, Presentation, RefreshCw, Upload, CheckCircle2, AlertTriangle } from 'lucide-react'
import { api, wsUrl } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh, int } from '@/lib/fmt'
import { PageHeader, Src, Stat, AreaFindings } from '@/components/Common'

const ICON: Record<string, any> = { pdf: FileText, xlsx: FileSpreadsheet, kmz: MapIcon, kml: MapIcon, pptx: Presentation }
const STAGES = ['discover', 'extract', 'validate', 'observe']

export default function Documents() {
  const { review, loadReview, openUpload } = useStore()
  const nav = useNavigate()
  const [sb, setSb] = useState<any>(null)
  const [dm, setDm] = useState<any>(null)
  const [job, setJob] = useState<{ status: string; stage: string; frac: number; msg: string; log: string[]; summary?: any } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => { api.extracted('schedule_b').then(setSb).catch(() => {}); api.extracted('dpr_main').then(setDm).catch(() => {}) }, [])

  const follow = (id: string, onDone?: (s: any) => void) => {
    const ws = new WebSocket(wsUrl(`/ws/jobs/${id}`))
    setJob({ status: 'running', stage: 'queued', frac: 0, msg: 'Queued', log: [] })
    ws.onmessage = ev => {
      const d = JSON.parse(ev.data)
      setJob(j => ({ status: d.status, stage: d.stage, frac: d.frac, msg: d.msg, summary: d.summary, log: [...(j?.log ?? []), ...d.events.map((e: any) => e.msg)].slice(-12) }))
      if (d.status === 'done') { onDone?.(d.summary); ws.close() }
    }
  }
  const runSample = async () => { const { job } = await api.runSample(); follow(job, () => loadReview()) }
  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    const fd = new FormData(); Array.from(files).forEach(f => fd.append('files', f))
    const r = await fetch('/api/jobs/upload', { method: 'POST', body: fd }).then(r => r.json())
    follow(r.job, () => { openUpload(r.cid); nav('/observations') })
  }

  const docs = (review?.package.documents ?? []) as any[]
  // a synthetic package may lack a realignment, a bypass or a value: drop the row instead of failing the page
  const tryGet = (f: () => any) => { try { const v = f(); return v === undefined || (typeof v === 'string' && v.includes('undefined')) ? null : v } catch { return null } }
  const facts = (sb && dm ? ([
    ['Project extent (Schedule B)', () => <span className="ch">{fmtCh(sb.extent.from)} – {fmtCh(sb.extent.to)}</span>, () => sb.extent.ev],
    ['Design speed', () => `${sb.design_speed.value} km/h`, () => sb.design_speed.ev],
    ['Paved carriageway (open / built-up)', () => `${sb.paved_width_open.value} m / ${sb.paved_width_builtup.value} m`, () => sb.paved_width_open.ev],
    ['Median', () => `${sb.median_width.value} m (NJCB)`, () => sb.median_width.ev],
    ['Design traffic (Schedule B min.)', () => `${sb.min_msa.value} msa`, () => sb.min_msa.ev],
    ['Design traffic computed (DPR)', () => `${dm.msa_computed.value} msa`, () => dm.msa_computed.ev],
    ['Realignment', () => `${sb.realignments[0].length_km} km · ${fmtCh(sb.realignments[0].from)} – ${fmtCh(sb.realignments[0].to)}`, () => sb.realignments[0].ev],
    ['Bypass', () => `${sb.bypasses[0].name} · ${sb.bypasses[0].length_km} km`, () => sb.bypasses[0].ev],
    ['Road length (DPR Table 6-2)', () => `${dm.key_features.road_length.value} km`, () => dm.key_features.road_length.ev],
    ['Total project cost (DPR)', () => `₹${(dm.cost_totals.TPC?.amount / 1e7).toFixed(2)} Cr`, () => dm.cost_totals.TPC?.ev],
  ] as [string, () => React.ReactNode, () => any][]).map(([l, v, e]) => [l, tryGet(v), tryGet(e)] as [string, React.ReactNode, any]).filter(f => f[1] != null) : [])
  const entities: [string, number][] = sb ? [
    ['TCS segments', (sb.tcs ?? []).length], ['VUP / LVUP / PUP', (sb.vup ?? []).length + (sb.lvup ?? []).length + (sb.pup ?? []).length], ['Flyovers', (sb.flyovers ?? []).length],
    ['Bridges (new + recon.)', sb.new_major_bridges.length + sb.new_minor_bridges.length + sb.recon_bridges.length],
    ['Culverts (new + recon.)', sb.new_pipe_culverts.length + sb.new_box_culverts.length + sb.recon_culverts.length],
    ['Service / slip / connecting roads', sb.service_roads.length + sb.slip_roads.length + sb.connecting_roads.length], ['Pavement reconstruction stretches', sb.reconstruction.length],
  ] : []

  return (
    <div className="mx-auto max-w-[1480px] px-6 pt-5 pb-24">
      <PageHeader title="Documents & extraction"
        actions={<>
          <input ref={fileRef} type="file" multiple accept=".pdf,.xlsx,.kmz,.kml,.pptx" className="hidden" onChange={e => upload(e.target.files)} />
          <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={14} />Upload DPR package</button>
          <button className="btn btn-primary" onClick={runSample} disabled={job?.status === 'running'}><RefreshCw size={14} className={job?.status === 'running' ? 'animate-spin' : ''} />Re-run review</button>
        </>}>
        Every value keeps a link to the page or cell it came from. Select an underlined value to open it.
      </PageHeader>

      {job && (
        <motion.section initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="panel mb-4 px-4 py-3">
          <div className="flex items-center gap-3">
            {job.status === 'done' ? <CheckCircle2 size={18} className="text-ok" /> : job.status === 'error' ? <AlertTriangle size={17} className="text-crit" /> : <RefreshCw size={16} className="animate-spin text-reg" />}
            <div className="text-[13px] font-semibold text-ink">{job.status === 'done' ? 'Review complete' : job.status === 'error' ? 'Review failed' : 'Reviewing package…'}</div>
            <div className="flex gap-1.5">{STAGES.map(s => <span key={s} className={`chip ${STAGES.indexOf(s) < STAGES.indexOf(job.stage) || job.status === 'done' ? 'border-ok/40 bg-ok-tint text-ok' : s === job.stage ? 'border-reg/40 bg-reg-tint text-reg' : ''}`}>{s}</span>)}</div>
            <div className="ml-auto truncate text-[12px] text-ink-3">{job.msg}</div>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-rule"><div className="h-full rounded-full bg-reg transition-[width] duration-300" style={{ width: `${job.status === 'done' ? 100 : (STAGES.indexOf(job.stage) + job.frac) * 25}%` }} /></div>
          {job.summary && <div className="mt-2 text-[12px] text-ink-2">{job.summary.documents} documents · {job.summary.pages} pages · {int(job.summary.entities)} entities · {int(job.summary.checks)} checks · {job.summary.seconds}s</div>}
        </motion.section>
      )}

      <div className="figs mb-7">
        <Stat label="Documents classified" value={review?.summary.documents ?? '—'} sub="by filename + content signature" />
        <Stat label="Pages read" value={review?.summary.pages ?? '—'} sub="text layer with bounding boxes" />
        <Stat label="Entities extracted" value={review ? int(review.summary.entities) : '—'} sub="each with source pointer" />
        <Stat label="Checks executed" value={review ? int(review.summary.checks) : '—'} sub={`${review?.rules.length ?? '—'} rule families`} />
        <Stat label="End-to-end time" value={review ? `${review.summary.seconds}s` : '—'} sub="sample package, single CPU" />
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_420px] gap-4">
        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title"><T>Package contents</T></span><span className="ml-auto text-[11.5px] text-ink-3">{review?.package.name}</span></div>
          <table className="tbl">
            <thead><tr><th><T>Document</T></th><th>Classified as</th><th className="r"><T>Pages</T></th><th><T>Extracted</T></th><th className="r"><T>Time</T></th></tr></thead>
            <tbody>
              {docs.map(d => {
                const I = ICON[d.ext] ?? FileText
                return (
                  <tr key={d.file}>
                    <td><div className="flex items-center gap-2"><I size={15} className={d.ext === 'xlsx' ? 'text-ok' : d.ext === 'pdf' ? 'text-crit' : 'text-reg'} /><span className="font-medium text-ink">{d.file}</span>{d.error && <span className="chip border-crit/40 text-crit" title={d.error}>could not be read</span>}</div></td>
                    <td className="whitespace-nowrap">{d.role_label}
                      {d.classified_by === 'content' && <div className="text-[11px] text-ink-3" title="The file name did not say; the content classifier placed it">from its content, {Math.round((d.content_confidence ?? 0) * 100)}% sure</div>}
                      {d.mismatch && <div className="text-[11px] font-semibold text-major-ink" title="The file name and the content point to different documents">reads like {String(d.content_role).replace(/_/g, ' ')}</div>}</td>
                    <td className="r num">{d.pages ?? '—'}</td>
                    <td className="text-[11.5px]">{Object.entries(d.entities || {}).filter(([, v]) => v).map(([k, v]) => `${String(v)} ${k.replace(/_/g, ' ')}`).join(' · ') || '—'}</td>
                    <td className="r num text-ink-3">{d.seconds ?? '—'}s</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
        <div className="flex flex-col gap-4">
          <section className="panel">
            <div className="panel-head"><span className="panel-title"><T>Key facts, with provenance</T></span></div>
            <dl className="divide-y divide-rule">
              {facts.map(([l, v, ev]) => (
                <div key={l} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-2 text-[12.5px]"><dt className="text-ink-3">{l}</dt><dd className="text-right font-medium text-ink"><Src ev={ev} title={l}>{v}</Src></dd></div>
              ))}
            </dl>
          </section>
          <section className="panel">
            <div className="panel-head"><span className="panel-title">Schedule B entities rebuilt</span></div>
            <div className="px-4 py-2">
              {entities.map(([l, n]) => <div key={l} className="flex justify-between border-b border-rule py-1.5 text-[12.5px] last:border-0"><span className="text-ink-2">{l}</span><span className="num font-semibold text-ink">{n}</span></div>)}
            </div>
          </section>
        </div>
      </div>
      <div className="mt-4"><AreaFindings rules={["CST-03"]} title="Data-integrity findings (cost workbook)" /></div>
    </div>
  )
}
