import { T } from '@/components/Common'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, ShieldCheck, ShieldX } from 'lucide-react'
import type { Severity } from '@/lib/api'
import { useStore } from '@/lib/store'
import { ago } from '@/lib/fmt'
import { Offline, PageHeader } from '@/components/Common'
import { SEV_HEX } from '@/components/Severity'
import { useJson } from '@/twins/shared'
import { toast } from '@/components/Toasts'

interface Row { cid: string; name: string; synthetic: boolean; findings: number; decided: number; pending: Partial<Record<Severity, number>>; received: number; due: number; days_left: number; state: 'overdue' | 'soon' | 'on track' | 'done'; last_action: number | null; officers: string[]; per_day: number; per_day_needed: number | null; office: string | null; piu: string | null }
interface Board { dprs: Row[]; offices: { office: string; dprs: number; pending: number; critical_open: number; overdue: number }[]; officers: { officer: string; decisions: number; week: number; by: Record<string, number>; last: number }[]; sla_days: number; soon_days: number; totals: { dprs: number; findings: number; pending: number; overdue: number; soon: number; critical_open: number } }
interface Chain { ok: boolean; rows: number; head: string | null; broken: { id: number; ts: number; why: string } | null; sealed: { ts: number; rows: number } | null }
const SEVS: Severity[] = ['Critical', 'Major', 'Minor', 'Advisory']
const STATE: Record<Row['state'], { label: string; cls: string }> = {
  overdue: { label: 'Overdue', cls: 'text-crit' }, soon: { label: 'Due soon', cls: 'text-major-ink' }, 'on track': { label: 'On track', cls: 'text-ink-2' }, done: { label: 'All decided', cls: 'text-ok' } }
const date = (t: number) => new Date(t * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const ACT: Record<string, string> = { accepted: 'accepted', rejected: 'rejected', modified: 'changed', pending_review: 'reopened' }

/** How far each DPR's review has got, what is due, and who is deciding. */
export default function Workload() {
  const [k, setK] = useState(0)
  const q = useJson<Board>(`/api/workload?k=${k}`)
  const chain = useJson<Chain>(`/api/audit/verify?k=${k}`)
  const [days, setDays] = useState<number | null>(null)
  const nav = useNavigate()
  const setCorridor = useStore(s => s.setCorridor)
  const openUpload = useStore(s => s.openUpload)
  const [office, setOffice] = useState('')
  if (q.error) return <Offline what="The workload board" />
  const b = q.data
  if (!b) return <div className="skeleton m-6 h-[70vh]" />
  const t = b.totals
  const save = async () => {
    if (!days) return
    const r = await fetch('/api/workload/sla', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days }) })
    if (!r.ok) { toast('Days allowed must be from 1 to 365.', { tone: 'bad' }); return }
    toast(`Each DPR now has ${days} days. The change is in the audit record.`); setDays(null); setK(x => x + 1)
  }
  return (
    <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6">
      <PageHeader title={t.pending ? <><span className="num">{t.pending}</span> findings wait for a decision across <span className="num">{t.dprs}</span> DPRs</> : 'Every finding has a decision'}>
        {t.overdue > 0 && <><b className="font-semibold text-crit">{t.overdue} overdue.</b> </>}{t.soon > 0 && <><b className="font-semibold text-ink">{t.soon} due within {b.soon_days} days.</b> </>}
        {t.critical_open > 0 && <>{t.critical_open} Critical findings are still open. </>}Each DPR has {b.sla_days} days from when it was first opened here.
      </PageHeader>

      {b.offices.length > 1 && <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
        <span className="font-medium text-ink">Regional office</span>
        <button className={`btn btn-sm ${office === '' ? 'btn-primary' : ''}`} onClick={() => setOffice('')}>All</button>
        {b.offices.map(o => <button key={o.office} className={`btn btn-sm ${office === o.office ? 'btn-primary' : ''}`} onClick={() => setOffice(o.office)}
          title={`${o.pending} findings waiting, ${o.critical_open} Critical, ${o.overdue} DPR(s) overdue`}>{o.office} <span className="num opacity-70">{o.dprs}</span>{o.overdue > 0 && <span className="num text-crit">· {o.overdue} late</span>}</button>)}
      </div>}
      <div className="overflow-x-auto"><table className="tbl min-w-[860px]">
        <thead><tr><th>DPR</th><th><T>Decided</T></th><th><T>Waiting</T></th><th><T>Received</T></th><th><T>Due</T></th><th className="r">Pace needed</th></tr></thead>
        <tbody>{b.dprs.filter(r => !office || (r.office ?? 'Not assigned') === office).map(r => <tr key={r.cid} className="cursor-pointer" onClick={() => { if (r.cid.startsWith('up-')) openUpload(r.cid); else setCorridor(r.cid); nav('/observations') }}>
          <td><span className="font-semibold text-ink">{r.name}</span>{r.synthetic && <span className="ml-2 text-[11px] text-ink-3">synthetic</span>}
            {(r.office || r.piu) && <div className="text-[11.5px] text-ink-2">{[r.office, r.piu].filter(Boolean).join(' · ')}</div>}
            <div className="text-[11.5px] text-ink-3">{r.last_action ? `Last decision ${ago(r.last_action)}${r.officers.length ? ` by ${r.officers.join(', ')}` : ''}` : 'Not started'}</div></td>
          <td className="w-[170px]"><div className="flex items-center gap-2"><span className="h-2 flex-1 bg-rule"><span className="block h-full bg-ok" style={{ width: `${(r.decided / Math.max(1, r.findings)) * 100}%` }} /></span><span className="num text-[12.5px] text-ink-2">{r.decided}/{r.findings}</span></div></td>
          <td><span className="flex gap-2">{SEVS.map(s => (r.pending[s] ?? 0) > 0 && <span key={s} title={s} className="num flex items-center gap-1 text-[12.5px] text-ink"><span className="h-2.5 w-2.5" style={{ background: SEV_HEX[s] }} />{r.pending[s]}</span>)}</span></td>
          <td className="num text-ink-2">{date(r.received)}</td>
          <td><span className={`font-semibold ${STATE[r.state].cls}`}>{STATE[r.state].label}</span><div className="num text-[11.5px] text-ink-3">{r.state === 'done' ? '' : r.days_left >= 0 ? `${date(r.due)}, ${Math.ceil(r.days_left)} days left` : `${date(r.due)}, ${Math.ceil(-r.days_left)} days late`}</div></td>
          <td className="r num text-ink">{r.per_day_needed !== null ? `${r.per_day_needed} a day` : '—'}</td>
        </tr>)}</tbody>
      </table></div>

      <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_380px]">
        <section>
          <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink"><T>Officers</T></h2>
          {b.officers.length ? <ul className="mt-3 border-t border-rule-2">{b.officers.map(o => <li key={o.officer} className="grid grid-cols-[1fr_auto] gap-x-4 border-b border-rule py-3">
            <span className="font-semibold text-ink">{o.officer}</span><span className="num text-[22px] font-semibold tracking-[-0.03em] text-ink">{o.decisions}</span>
            <span className="text-[12.5px] text-ink-3">{Object.entries(o.by).map(([a, n]) => `${n} ${ACT[a] ?? a}`).join(', ')} · {o.week} this week · last action {ago(o.last)}</span><span className="text-right text-[12px] text-ink-3">actions</span></li>)}</ul>
            : <p className="mt-2 text-[14px] text-ink-2">No officer has decided a finding yet.</p>}
          <p className="mt-3 text-[12.5px] text-ink-3">With sign-in off, names come from the review form and anyone can type any name. Once users are added, each decision carries the signed-in name.</p>
        </section>

        <aside className="space-y-8">
          <div className="plate p-5">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">Days allowed for a review</h2>
            <div className="mt-3 flex items-center gap-2">
              <input type="number" min={1} max={365} value={days ?? b.sla_days} onChange={e => setDays(+e.target.value)} className="field num w-24" aria-label="Days allowed" />
              <button className="btn" disabled={!days || days === b.sla_days} onClick={save}><T>Save</T></button></div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-3">Set by the office; it is not taken from any code or circular. {b.sla_days === 21 && 'Twenty-one is only the starting value.'} Changes go in the audit record.</p>
          </div>

          <div className="plate p-5">
            <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.02em] text-ink">
              {chain.data?.ok ? <ShieldCheck size={18} className="text-ok" /> : chain.data ? <ShieldX size={18} className="text-crit" /> : null}Audit record</h2>
            {chain.data && (chain.data.ok
              ? <p className="mt-2 text-[13.5px] text-ink-2">All <b className="num font-semibold text-ink">{chain.data.rows}</b> entries are intact. Each one carries the hash of the one before, so changing or deleting any entry would show here.</p>
              : <p className="mt-2 text-[13.5px] text-ink"><b className="text-crit">Changed.</b> Entry {chain.data.broken?.id}: {chain.data.broken?.why}. Every entry after it can no longer be trusted.</p>)}
            {chain.data?.head && <p className="mt-3 break-all font-mono text-[11px] text-ink-3">Latest hash {chain.data.head}</p>}
            <p className="mt-2 text-[12px] leading-relaxed text-ink-3">Write the latest hash down or send it to another office: someone who can rewrite the whole file could rebuild the chain, but not match a hash kept elsewhere.{chain.data?.sealed && ` ${chain.data.sealed.rows} older entries were sealed on ${date(chain.data.sealed.ts)}, when the chain began.`}</p>
            <button className="btn mt-3" onClick={async () => { const v = await (await fetch('/api/audit/verify')).json(); setK(x => x + 1); toast(v.ok ? `All ${v.rows} entries are intact` : `Entry ${v.broken?.id} was changed`, { tone: v.ok ? 'ok' : 'bad' }) }}>Check again</button>
          </div>

          <div className="plate p-5">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">Findings for other systems</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-2">Every finding, its evidence and the officer's decision as JSON in the <span className="font-mono text-[12px]">pramaan.observation.v1</span> format, with a SHA-256 of each DPR file.</p>
            <ul className="mt-3 grid grid-cols-3 gap-1.5 text-[13px]">{b.dprs.map(r => <li key={r.cid}><a className="flex items-center gap-1 text-ink hover:underline" href={`/api/export/observations.json?cid=${r.cid}`} download onClick={() => toast(`Downloading ${r.name} findings as JSON`, { tone: 'info' })}><Download size={12} />{r.name}</a></li>)}</ul>
            <a className="mt-3 inline-block text-[13px] text-ink-2 underline" href="/api/schema/observation.v1.json" target="_blank" rel="noreferrer">The schema</a>
          </div>
        </aside>
      </div>
    </div>
  )
}
