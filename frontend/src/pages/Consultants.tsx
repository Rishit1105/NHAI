import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, ChevronDown } from 'lucide-react'
import type { Severity } from '@/lib/api'
import { useStore } from '@/lib/store'
import { Empty, Offline, PageHeader } from '@/components/Common'
import { SEV_HEX } from '@/components/Severity'
import { useJson } from '@/twins/shared'

interface Row { rank: number; consultant: string; synthetic: boolean; lost: number; checks: number; findings: number; by_severity: Partial<Record<Severity, number>>; dprs: { cid: string; name: string }[]; areas: { area: string; points: number }[]; repeats: { rule_id: string; title: string; count: number }[]; revision: { asked: number; fixed: number; left: number; added: number } | null }
interface Data { consultants: Row[]; points: Record<Severity, number>; common: { rule_id: string; title: string; consultants: number }[] }
const SEVS: Severity[] = ['Critical', 'Major', 'Minor', 'Advisory']
const area = (s: string) => s.replace(/^[ivx]+\.\s*/i, '')
const name = (s: string) => s.replace(/ \(fictional\)$/, '')

/** Which consultants submit careful DPRs. */
export default function Consultants() {
  const q = useJson<Data>('/api/consultants')
  const [open, setOpen] = useState<string | null>(null)
  const nav = useNavigate()
  const setCorridor = useStore(s => s.setCorridor)
  if (q.error) return <Offline what="The scorecard" />
  const d = q.data
  if (!d) return <div className="skeleton m-6 h-[70vh]" />
  if (!d.consultants.length) return <Empty title="No DPR has been reviewed yet">The scorecard ranks consultants once their DPRs have been reviewed. Upload a package on the DPR review page.</Empty>
  const best = d.consultants[0], last = d.consultants[d.consultants.length - 1]
  const max = last.lost || 1
  const times = best.lost > 0 ? last.lost / best.lost : 0
  return (
    <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6">
      <PageHeader title={times >= 1.5 ? <>The weakest DPR loses <span className="num">{times.toFixed(1)}</span> times the points of the best</> : 'Consultant scorecard'}>
        Points lost for every 1,000 checks, fewest first. {d.consultants.some(c => c.synthetic) && <b className="font-semibold text-ink">These consultants are fictional and their DPRs are synthetic.</b>}
      </PageHeader>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">{SEVS.map(s => <span key={s} className="flex items-center gap-1.5"><span className="h-2.5 w-4" style={{ background: SEV_HEX[s] }} />{s}, {d.points[s]} {d.points[s] === 1 ? 'point' : 'points'}</span>)}</div>
      <ol className="border-t-2 border-ink">
        {d.consultants.map(c => {
          const on = open === c.consultant
          return (
            <li key={c.consultant} className="border-b border-rule-2">
              <button onClick={() => setOpen(on ? null : c.consultant)} aria-expanded={on} className="grid w-full grid-cols-[28px_1fr_auto] items-center gap-x-3 gap-y-2 py-4 text-left hover:bg-sheet md:grid-cols-[36px_270px_1fr_76px_20px]">
                <span className="num text-[18px] font-semibold text-ink-3">{c.rank}</span>
                <span className="min-w-0"><span className="block truncate text-[16px] font-semibold tracking-[-0.02em] text-ink">{name(c.consultant)}</span><span className="block truncate text-[12.5px] text-ink-3">{c.dprs.map(x => x.name.split(/[·(]/)[0].trim()).join(', ')}</span></span>
                <span className="num text-right text-[26px] font-semibold tracking-[-0.04em] text-ink md:order-4">{c.lost}</span>
                <span className="col-span-3 flex h-6 gap-px md:order-3 md:col-span-1">{SEVS.map(s => { const n = (c.by_severity[s] ?? 0) * d.points[s]; return n > 0 && <span key={s} title={`${c.by_severity[s]} ${s}`} style={{ width: `${(n * 1000 / c.checks / max) * 100}%`, background: SEV_HEX[s] }} /> })}</span>
                <ChevronDown size={16} className={`hidden text-ink-3 transition-transform md:order-5 md:block ${on ? 'rotate-180' : ''}`} />
              </button>
              {on && (
                <div className="grid gap-8 pb-6 pl-[40px] pr-2 pt-1 md:grid-cols-3 md:pl-[48px]">
                  <div><h3 className="text-[14px] font-semibold text-ink">Where the points went</h3><ul className="mt-2 text-[13.5px]">{c.areas.map(a => <li key={a.area} className="flex justify-between gap-3 border-b border-rule py-1.5 text-ink-2"><span>{area(a.area)}</span><span className="num text-ink">{a.points}</span></li>)}</ul></div>
                  <div><h3 className="text-[14px] font-semibold text-ink">Most repeated findings</h3><ul className="mt-2 text-[13.5px]">{c.repeats.map(r => <li key={r.rule_id} className="flex justify-between gap-3 border-b border-rule py-1.5 text-ink-2"><span>{r.title}</span><span className="num text-ink">{r.count}</span></li>)}</ul></div>
                  <div><h3 className="text-[14px] font-semibold text-ink">After being asked to correct it</h3>
                    {c.revision ? <><p className="mt-2 text-[14px] text-ink-2"><b className="num text-[28px] font-semibold tracking-[-0.04em] text-ink">{c.revision.fixed}</b> of <span className="num">{c.revision.asked}</span> findings fixed</p>
                      <div className="mt-1 flex h-2 bg-rule"><span style={{ width: `${(c.revision.fixed / Math.max(1, c.revision.asked)) * 100}%`, background: '#2b8a6b' }} /></div>
                      <p className="mt-2 text-[13.5px] text-ink-2">{c.revision.left} left, and {c.revision.added} new.</p></> : <p className="mt-2 text-[13.5px] text-ink-2">No revised DPR has been loaded.</p>}
                    {c.dprs.map(x => <button key={x.cid} className="btn mt-4" onClick={() => { setCorridor(x.cid); nav('/observations') }}>See the findings<ArrowRight size={14} /></button>)}</div>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      {d.common.length > 0 && <section className="mt-10 max-w-[620px]"><h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink">Mistakes most consultants make</h2>
        <ul className="mt-3 border-t border-rule-2">{d.common.map(c => <li key={c.rule_id} className="flex justify-between gap-4 border-b border-rule py-2.5 text-[14.5px]"><span className="text-ink">{c.title}</span><span className="text-ink-2"><b className="num font-semibold text-ink">{c.consultants}</b> of <span className="num">{d.consultants.length}</span></span></li>)}</ul></section>}
      <p className="mt-8 max-w-[620px] text-[13px] leading-relaxed text-ink-2">Findings an officer rejects stop counting, and a changed severity changes the score. With one or two DPRs each, treat this as a prompt for questions. Turnaround time is left out because the DPRs carry no submission dates.</p>
    </div>
  )
}
