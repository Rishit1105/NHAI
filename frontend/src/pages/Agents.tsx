import { T } from '@/components/Common'
import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { PageHeader } from '@/components/Common'
import { toast } from '@/components/Toasts'
import { useStore } from '@/lib/store'

interface Step { n: number; agent: 'planner' | 'extractor' | 'checker' | 'critic' | 'writer'; action: string; status: 'running' | 'done' | 'failed'; ms: number | null; note?: string | null; sha?: string; progress?: number; current?: string; output?: any }
interface Crit { id: string; rule: string; title: string; severity: string; verdict: 'confirmed' | 'worked out' | 'needs officer attention'; why: string }
interface Run { id: string; cid: string; status: 'running' | 'done' | 'failed'; error?: string; steps: Step[]; result: null | { findings: number; critical_major: number; confirmed: number; worked_out: number; attention: Crit[]; matches_stored_review: boolean; seconds: number } }

const ROLE: Record<Step['agent'], string> = {
  planner: 'Decides which checks apply, from the documents present',
  extractor: 'Reads one document with the extractor for its role',
  checker: 'Runs the rule engine',
  critic: 'Re-reads the cited page or cell of every Critical and Major finding',
  writer: 'Writes the memo in the rules’ own words',
}

/** the review as five agents, each action shown as it happens */
export default function Agents() {
  const { corridorId, uploadId } = useStore()
  const cid = uploadId ?? corridorId
  const [run, setRun] = useState<Run | null>(null)
  const [filter, setFilter] = useState<Crit['verdict'] | 'all'>('all')
  const t = useRef(0)
  useEffect(() => () => clearTimeout(t.current), [])
  const startRef = useRef<() => void>(() => {})
  // the run is quick and repeatable, so it starts as the page opens instead of leaving the page empty
  useEffect(() => { setRun(null); clearTimeout(t.current); const k = window.setTimeout(() => startRef.current(), 300); return () => clearTimeout(k) }, [cid])
  const poll = (id: string) => fetch(`/api/agents/run/${id}`).then(r => r.json()).then((r: Run) => { setRun(r); if (r.status === 'running') t.current = window.setTimeout(() => poll(id), 400) })
  const start = async () => {
    const r = await fetch(`/api/agents/run?cid=${cid}`, { method: 'POST' })
    const x = await r.json().catch(() => ({}))
    if (!r.ok) { toast(x.detail ?? 'The run did not start.', { tone: 'bad' }); return }
    poll(x.id)
  }
  useEffect(() => { startRef.current = start })
  const crit: Crit[] = run?.steps.find(s => s.agent === 'critic' && s.status === 'done')?.output ?? []
  const shown = crit.filter(c => filter === 'all' || c.verdict === filter)
  const busy = run?.status === 'running'
  return (
    <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6">
      <PageHeader title="Agentic review" actions={<button className="btn btn-primary" disabled={busy} onClick={start}><Play size={14} />{busy ? 'Running…' : run ? 'Run again' : 'Run the agents'}</button>}>
        The appraisal as five agents: a planner, one extractor per document, a checker, a critic and a writer. Each is ordinary code, not a language model acting on its own, so a run can be repeated and gives the same answer. Every step is timed and fingerprinted.
      </PageHeader>
      {!run ? <ul className="grid gap-px border-y border-rule-2 sm:grid-cols-5">{(Object.keys(ROLE) as Step['agent'][]).map(a => <li key={a} className="bg-sheet p-4"><div className="font-semibold capitalize text-ink">{a}</div><p className="mt-1 text-[12.5px] text-ink-2">{ROLE[a]}</p></li>)}</ul> : <>
        {run.result && <div className="mb-5 grid grid-cols-2 gap-px border-y-2 border-ink bg-rule sm:grid-cols-5">{[
          ['Findings', run.result.findings], ['Critical and Major', run.result.critical_major], ['Confirmed from source', run.result.confirmed], ['Worked out from source', run.result.worked_out], ['Need officer attention', run.result.attention.length]].map(([l, v]) =>
          <div key={l as string} className="bg-paper px-4 py-3"><div className="num text-[26px] font-semibold tracking-[-0.03em] text-ink">{v}</div><div className="text-[12px] text-ink-3">{l}</div></div>)}</div>}
        {run.result && <p className="mb-4 text-[13px] text-ink-2">Finished in <span className="num">{run.result.seconds}</span> s. {run.result.matches_stored_review ? 'The findings match the stored review exactly.' : 'The findings differ from the stored review: the rules or the files have changed since it was made.'}</p>}
        {run.error && <p className="mb-4 text-[13px] text-[#b42318]">{run.error}</p>}
        <ol className="border-t border-rule-2">{run.steps.map(s => (
          <li key={s.n} className="grid grid-cols-[22px_92px_1fr_auto] items-baseline gap-3 border-b border-rule py-2 text-[13px]">
            <span className={`mt-1 inline-block h-2.5 w-2.5 ${s.status === 'running' ? 'animate-pulse bg-reg' : s.status === 'failed' ? 'bg-[#b42318]' : 'bg-ink'}`} aria-label={s.status} />
            <span className="font-semibold capitalize text-ink">{s.agent}</span>
            <span className="min-w-0"><span className="text-ink">{s.action}</span>{s.note && <span className="text-ink-3"> · {s.note}</span>}
              {s.status === 'running' && s.current && <span className="block truncate text-[12px] text-ink-3">{s.current}{s.progress != null && ` (${Math.round(s.progress * 100)}%)`}</span>}</span>
            <span className="num text-right text-[12px] text-ink-3">{s.ms != null ? `${s.ms} ms` : ''}{s.sha && <span className="ml-2 font-mono" title="SHA-256 of this step's output, first 16 characters">{s.sha.slice(0, 8)}</span>}</span>
          </li>))}</ol>
        {crit.length > 0 && <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3"><h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink"><T>What the critic found</T></h2>
            <div className="flex gap-1">{(['all', 'confirmed', 'worked out', 'needs officer attention'] as const).map(f => <button key={f} className={`btn btn-sm ${filter === f ? '!bg-ink !text-sheet' : ''}`} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)} <span className="num opacity-70">{f === 'all' ? crit.length : crit.filter(c => c.verdict === f).length}</span></button>)}</div></div>
          <table className="tbl mt-3"><thead><tr><th><T>Rule</T></th><th><T>Finding</T></th><th><T>Verdict</T></th><th><T>Why</T></th></tr></thead>
            <tbody>{shown.map(c => <tr key={c.id}><td className="font-mono text-[12px]">{c.rule}</td><td className="!whitespace-normal">{c.title}<div className="text-[11.5px] text-ink-3">{c.severity}</div></td>
              <td className={`whitespace-nowrap font-semibold ${c.verdict === 'confirmed' ? 'text-ink' : c.verdict === 'worked out' ? 'text-[#b54708]' : 'text-[#b42318]'}`}>{c.verdict}</td><td className="!whitespace-normal text-[12.5px] text-ink-2">{c.why}</td></tr>)}</tbody></table>
        </section>}
      </>}
    </div>
  )
}
