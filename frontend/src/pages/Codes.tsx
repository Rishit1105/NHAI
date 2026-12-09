import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { api } from '@/lib/api'
import { useStore } from '@/lib/store'
import { H1, T } from '@/components/Common'
import { ClauseVersions } from '@/components/ClauseVersions'
import { CodeRegister } from '@/components/CodeRegister'

const GROUPS = ['IRC codes', 'Contract schedules', 'MoRTH, NHAI and consistency']
const group = (c: string) => c.startsWith('IRC') ? GROUPS[0] : c.startsWith('Sch') ? GROUPS[1] : GROUPS[2]

/** Codes down the left, the clauses each one lends to the rules on the right. */
export default function Codes() {
  const [codes, setCodes] = useState<any[] | null>(null)
  const [q, setQ] = useState('')
  const [pick, setPick] = useState<string | null>(null)
  const review = useStore(s => s.review)
  const [k, setK] = useState(0)
  useEffect(() => { api.codes().then(setCodes).catch(() => setCodes([])) }, [k])
  const count = (rules: string[]) => (review?.observations ?? []).filter(o => rules.includes(o.rule_id)).length
  const index = useMemo(() => { const m = new Map<string, number>(); codes?.forEach(c => m.set(c.code, (m.get(c.code) ?? 0) + 1)); return [...m].sort((a, b) => a[0].localeCompare(b[0])) }, [codes])
  const list = (codes ?? []).filter(c => (!pick || c.code === pick) && (!q || `${c.code} ${c.clause} ${c.title} ${c.text}`.toLowerCase().includes(q.toLowerCase())))
  const row = (on: boolean) => `flex w-full items-baseline gap-3 px-6 py-1.5 text-left text-[13.5px] ${on ? 'bg-ink font-semibold text-sheet' : 'text-ink-2 hover:bg-paper hover:text-ink'}`
  return (
    <div className="flex min-h-full flex-col lg:h-full lg:flex-row">
      <aside className="flex shrink-0 flex-col border-r border-rule-2 bg-sheet lg:w-[300px]">
        <div className="px-6 pb-4 pt-7"><h1 className={H1}><T>Code library</T></h1>
          <label className="relative mt-4 block"><Search size={15} className="absolute left-2.5 top-[9px] text-ink-3" /><input className="field w-full !pl-8" placeholder="Search clauses" value={q} onChange={e => setQ(e.target.value)} aria-label="Search clauses" /></label></div>
        <nav aria-label="Codes" className="max-h-[220px] min-h-0 flex-1 overflow-y-auto pb-6 lg:max-h-none">
          <button className={row(!pick)} onClick={() => setPick(null)}><span className="flex-1"><T>All codes</T></span><span className="num">{codes?.length ?? ''}</span></button>
          {GROUPS.map(g => { const it = index.filter(([c]) => group(c) === g); return it.length > 0 && <div key={g} className="mt-4"><div className="px-6 pb-1 text-[12px] text-ink-3">{g}</div>{it.map(([c, n]) => <button key={c} className={row(pick === c)} onClick={() => setPick(c)}><span className="min-w-0 flex-1">{c}</span><span className="num opacity-70">{n}</span></button>)}</div> })}
        </nav>
      </aside>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 py-7 sm:px-10">
        <p className="max-w-[64ch] text-[14.5px] text-ink-2">Every limit a rule applies is recorded here, with where its value was verified. Each clause keeps its versions; findings cite the latest one.</p>
        <CodeRegister onAdded={() => setK(x => x + 1)} />
        {!codes ? <div className="skeleton mt-6 h-96" /> : list.length === 0 ? <p className="mt-8 text-[15px] text-ink-2">No clause matches. <button className="font-semibold text-reg underline" onClick={() => { setQ(''); setPick(null) }}>Show all</button></p> : (
          <div className="mt-6 max-w-[920px] border-t-2 border-ink">
            {list.map(c => { const n = count(c.rules); return (
              <article key={c.id} className="grid gap-x-8 gap-y-1 border-b border-rule-2 py-5 md:grid-cols-[190px_minmax(0,1fr)]">
                <div><div className="text-[15px] font-semibold text-ink">{c.code}</div><div className="text-[13px] text-ink-2">{c.clause}</div>
                  {c.origin === 'officer' && <div className="mt-1 text-[12px] font-semibold text-reg"><T>Added by an officer</T></div>}
                  {c.rules.length > 0 && <div className="mt-2 font-mono text-[12px] text-ink-3">{c.rules.join(' ')}</div>}
                  {n > 0 && <Link to={`/observations?obs=${review!.observations.find(o => c.rules.includes(o.rule_id))!.id}`} className="mt-0.5 block text-[12.5px] font-semibold no-underline hover:underline">{n} finding{n > 1 ? 's' : ''}</Link>}</div>
                <div className="min-w-0"><h2 className="text-[18px] font-semibold leading-snug tracking-[-0.02em] text-ink">{c.title}</h2>
                  <p className="mt-1 max-w-[68ch] text-[14px] leading-relaxed text-ink-2">{c.text}</p>
                  {c.values && Object.keys(c.values).length > 0 && <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[12px]">{Object.entries(c.values).map(([k, v]) => <div key={k} className="min-w-0 break-words"><dt className="inline text-ink-3">{k.replace(/_/g, ' ')} </dt><dd className="inline font-semibold text-ink">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd></div>)}</dl>}
                  {c.verified_from && <p className="mt-2 text-[12.5px] text-ink-3">Verified from {c.verified_from}{c.effective_from && ` · in effect from ${c.effective_from}`}</p>}
                  <ClauseVersions id={c.id} version={c.version ?? 1} onSaved={() => { setK(x => x + 1); useStore.setState({ review: null }) }} /></div>
              </article>) })}
          </div>
        )}
      </div>
    </div>
  )
}
