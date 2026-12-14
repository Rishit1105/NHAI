import { T } from '@/components/Common'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Check, CircleDashed, FileText, PlayCircle } from 'lucide-react'
import { DRIVE, LIVE, MEDIA } from '@/lib/links'
import { api, type Submission as Data } from '@/lib/api'
import { PageHeader, Stat } from '@/components/Common'

const REPO = 'https://github.com/Rishit1105/NHAI'
const size = (b: number) => b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`

export default function Submission() {
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => { api.submission().then(setD).catch(() => setErr(true)) }, [])
  if (!d) return <div className="p-8 text-[13px] text-ink-3">{err ? 'The submission could not be loaded. Is the backend running?' : 'Loading…'}</div>
  const done = d.matrix.filter(m => m.status === 'done').length
  const groups = [...new Set(d.matrix.map(m => m.group))]
  const n = d.numbers

  return (
    <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6">
      <PageHeader title={<><span className="num">{done}</span> of <span className="num">{d.matrix.length}</span> requirements are met in full</>}>The five deliverables NHAI asked for, and how PRAMAAN meets each requirement. {d.matrix.length - done > 0 && `${d.matrix.length - done} ${d.matrix.length - done === 1 ? 'is' : 'are'} met in part; the table says what is short.`}</PageHeader>

      {n && (
        <div className="figs mb-4">
          <Stat label="Requirements met" value={`${done} / ${d.matrix.length}`} sub={d.matrix.length - done ? `${d.matrix.length - done} met in part` : 'every requirement met in full'} />
          <Stat label="Findings" value={n.findings} sub={`on ${n.dprs} generated DPRs, all with evidence`} />
          <Stat label="Planted errors caught" value={n.recall} sub={`of ${n.trials}; see the accuracy assessment`} />
          <Stat label="Speed" value={`${n.per100} s`} sub="per 100 pages, on a laptop" />
        </div>
      )}

      <section className="mt-8">
        <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink"><T>Reports and videos</T></h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {MEDIA.map(m => (
            <a key={m.key} href={m.href} target="_blank" rel="noreferrer" className="flex flex-col gap-1.5 rounded-sm border border-rule-2 bg-sheet p-4 no-underline hover:border-ink">
              <span className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">{m.kind === 'video' ? <PlayCircle size={16} className="text-reg" /> : <FileText size={16} className="text-reg" />}{m.title}<ArrowUpRight size={14} className="ml-auto text-ink-3" /></span>
              <span className="text-[12.5px] leading-snug text-ink-3">{m.about}</span>
            </a>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink"><T>Deliverables</T></h2>
        <ul className="mt-3 divide-y divide-rule border-y border-rule-2">
          {d.deliverables.map(x => (
            <li key={x.no} className="grid gap-x-6 gap-y-2 py-3.5 md:grid-cols-[240px_1fr]">
              <div className="flex items-baseline gap-3 text-[14px] font-semibold text-ink"><span className="num text-[22px] leading-none tracking-[-0.03em] text-saf">{x.no}</span>{x.title}</div>
              <div className="flex flex-wrap gap-2">
                {x.no === 2 && <Link to="/observations" className="btn btn-sm">Open the prototype</Link>}
                {x.no === 2 && <a className="btn btn-sm" href={LIVE} target="_blank" rel="noreferrer">Live demo<ArrowUpRight size={13} /></a>}
                {x.no === 2 && MEDIA.filter(m => m.kind === 'video').map(m => <a key={m.key} className="btn btn-sm" href={m.href} target="_blank" rel="noreferrer" title={m.about}><PlayCircle size={13} />{m.title}<ArrowUpRight size={13} /></a>)}
                {x.no === 4 && <a className="btn btn-sm" href={DRIVE} target="_blank" rel="noreferrer">All files on Google Drive<ArrowUpRight size={13} /></a>}
                {x.no === 5 && <a className="btn btn-sm" href={REPO} target="_blank" rel="noreferrer">GitHub repository<ArrowUpRight size={13} /></a>}
                {d.files.filter(f => f.deliverable === x.no).map(f => f.size
                  ? <a key={f.key} className="btn btn-sm" href={`/api/submission/${f.key}`} target="_blank" rel="noreferrer" title={f.about}><FileText size={13} />{f.title}<span className="font-normal text-ink-3">{f.type} · {size(f.size)}</span></a>
                  : <a key={f.key} className="btn btn-sm" href={DRIVE} target="_blank" rel="noreferrer" title={f.about}><FileText size={13} />{f.title}<span className="font-normal text-ink-3">on Google Drive</span><ArrowUpRight size={13} /></a>)}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12">
        <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink"><T>What NHAI asked for</T></h2>
        <div className="mt-3 overflow-x-auto">
          <table className="tbl min-w-[860px]">
            <thead><tr><th className="w-[25%]">Requirement</th><th className="w-[90px]"><T>Status</T></th><th>How it is met</th><th className="w-[27%]"><T>What is short</T></th></tr></thead>
            {groups.map(g => (
              <tbody key={g}>
                <tr><th colSpan={4} scope="rowgroup" className="!bg-sheet-2 text-left text-[11.5px] font-semibold text-ink-3">{g}</th></tr>
                {d.matrix.filter(m => m.group === g).map(m => (
                  <tr key={m.requirement}>
                    <td><Link to={m.page} className="font-medium text-ink hover:text-reg hover:underline">{m.requirement}</Link></td>
                    <td><span className={`inline-flex items-center gap-1 font-semibold ${m.status === 'done' ? 'text-ok' : 'text-ink-2'}`}>{m.status === 'done' ? <Check size={13} /> : <CircleDashed size={13} />}{m.status === 'done' ? 'Met' : 'In part'}</span></td>
                    <td className="!whitespace-normal text-ink-2">{m.met}</td>
                    <td className="!whitespace-normal text-ink-2">{m.short}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </section>
    </div>
  )
}
