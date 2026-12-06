import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { api } from '@/lib/api'
import { useStore } from '@/lib/store'
import { PageHeader } from '@/components/Common'

export default function Codes() {
  const [codes, setCodes] = useState<any[]>([])
  const [q, setQ] = useState('')
  const review = useStore(s => s.review)
  useEffect(() => { api.codes().then(setCodes) }, [])
  const count = (rules: string[]) => (review?.observations ?? []).filter(o => rules.includes(o.rule_id)).length
  const list = codes.filter(c => !q || `${c.code} ${c.clause} ${c.title} ${c.text}`.toLowerCase().includes(q.toLowerCase()))
  const groups = list.reduce((m: Record<string, any[]>, c) => { const g = c.code.startsWith('IRC') ? 'IRC codes' : c.code.startsWith('Schedule') || c.code.startsWith('Sch') ? 'Concession schedules' : 'MoRTH / NHAI & consistency'; (m[g] ??= []).push(c); return m }, {})
  return (
    <div className="mx-auto max-w-[1180px] px-6 py-5">
      <PageHeader title="Code library" actions={<div className="relative"><Search size={14} className="absolute left-2.5 top-[9px] text-ink-3" /><input className="field w-[280px] !pl-8" placeholder="Search clauses…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search clauses" /></div>}>
        Every threshold a rule applies lives here as a clause record: code, clause, the requirement text and the values used, and where the value was verified. Rules cite these records; nothing is asserted without one.
      </PageHeader>
      {Object.entries(groups).map(([g, items]) => (
        <section key={g} className="mb-5">
          <h2 className="mb-2 text-[13.5px] font-semibold text-ink">{g}</h2>
          <div className="panel divide-y divide-rule">
            {items.map(c => (
              <article key={c.id} className="grid grid-cols-[220px_minmax(0,1fr)_150px] gap-4 px-4 py-3">
                <div>
                  <div className="text-[12.5px] font-semibold text-ink">{c.code}</div>
                  <div className="text-[12px] text-ink-2">{c.clause}</div>
                  <div className="mt-1 font-mono text-[10.5px] text-ink-3">{c.id}</div>
                </div>
                <div>
                  <div className="text-[12.5px] font-medium text-ink">{c.title}</div>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-ink-2">{c.text}</p>
                  {c.values && Object.keys(c.values).length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">{Object.entries(c.values).map(([k, v]) => <span key={k} className="chip font-mono text-[10.5px]">{k} = {typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>)}</div>
                  )}
                  {c.verified_from && <div className="mt-1.5 text-[11px] text-ink-3">Verified from: {c.verified_from}</div>}
                </div>
                <div className="text-right text-[11.5px]">
                  {c.rules.length ? <><div className="font-mono text-ink-2">{c.rules.join(' · ')}</div><div className="mt-0.5 text-ink-3"><span className="num font-semibold text-ink">{count(c.rules)}</span> findings</div></> : <span className="text-ink-3">reference</span>}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
