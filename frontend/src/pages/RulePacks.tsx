import { T } from '@/components/Common'
import { useEffect, useState } from 'react'
import { Check, CircleAlert, FileUp, RefreshCw, Save } from 'lucide-react'
import { Circulars } from '@/components/Circulars'
import { toast } from '@/components/Toasts'
import type { Severity } from '@/lib/api'
import { useStore } from '@/lib/store'
import { Offline, PageHeader } from '@/components/Common'
import { SEV_HEX } from '@/components/Severity'
import { useJson } from '@/twins/shared'

interface List { active: string; packs: string[]; params: { key: string; default: unknown; min: number; max: number; unit: string; about: string }[] }
interface CalRule { rule_id: string; title: string; findings: number; decided: number; accepted: number; modified: number; rejected: number; raised: Severity; moves: Partial<Record<Severity, number>>; suggest: { enabled?: boolean; severity?: Severity } | null; why: string | null }
interface Cal { rules: CalRule[]; decided: number; findings: number; min: number; suggestions: number; pack: string | null }
interface Tally { total: number; by_severity: Partial<Record<Severity, number>> }
interface Checked { ok: boolean; errors: string[]; preview?: { cid: string; before: Tally; after: Tally; changed: { id: string; title: string; before: number; after: number }[] } | null }
const SEVS: Severity[] = ['Critical', 'Major', 'Minor', 'Advisory']
const post = (url: string, body: object) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** Rule packs: which rules run, at what severity, with which of PRAMAAN's own tolerances. */
export default function RulePacks() {
  const [k, setK] = useState(0)
  const list = useJson<List>(`/api/rulepacks?k=${k}`)
  const cal = useJson<Cal>(`/api/calibration?k=${k}`)
  const { corridorId, corridors } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [orig, setOrig] = useState('')
  const [res, setRes] = useState<Checked | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sorSrc, setSorSrc] = useState('')
  const importSor = async (f: File) => {
    if (/^sor:/m.test(text)) { toast('This pack already has a schedule of rates. Delete its sor: section first.', { tone: 'bad' }); return }
    if (!sorSrc.trim()) { toast('Name the schedule of rates and its year first, so findings can cite it.', { tone: 'bad' }); return }
    const r = await fetch('/api/rulepacks/sor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv: await f.text(), source: sorSrc }) }).then(r => r.json())
    if (!r.ok) { setRes({ ok: false, errors: r.errors } as Checked); return }
    setText(t => t.replace(/\s*$/, '\n\n') + r.yaml); setRes(null)
    toast(`${r.items} rates added to the editor. Check them, then save the pack under a new name.`, { tone: 'info' })
  }
  const name = open ?? list.data?.active ?? null

  useEffect(() => {
    if (!name) return
    fetch(`/api/rulepacks/${name}`).then(r => r.json()).then(d => { setText(d.text); setOrig(d.text); setRes(null); setMsg(null) })
  }, [name])

  if (list.error) return <Offline what="The rule packs" />
  const L = list.data
  if (!L || !name) return <div className="skeleton m-6 h-[70vh]" />
  const ref = corridors.find(c => c.id === corridorId)?.ref ?? corridorId

  const check = async () => {
    setBusy(true); setMsg(null)
    try { setRes(await (await post('/api/rulepacks/check', { text, cid: corridorId })).json()) } finally { setBusy(false) }
  }
  const save = async () => {
    setBusy(true)
    try {
      const r = await post('/api/rulepacks', { text }); const b = await r.json()
      if (!r.ok) { setRes({ ok: false, errors: b.detail?.errors ?? [String(b.detail)] }); return }
      setMsg(null); toast(`Saved as “${b.name}”`); setOrig(text); setOpen(b.name); setK(x => x + 1)
    } finally { setBusy(false) }
  }
  const activate = async (n: string) => {
    setBusy(true)
    try {
      const r = await post('/api/rulepacks/activate', { name: n })
      if (!r.ok) { toast(`“${n}” could not be used: ${(await r.json()).detail}`, { tone: 'bad' }); return }
      useStore.setState({ review: null }); setK(x => x + 1)
      toast(`“${n}” is now in use. Each DPR is re-checked with it when next opened.`, { action: { label: 'Re-check all now', run: recheck } })
    } finally { setBusy(false) }
  }
  const recheck = async () => {
    const r = await post('/api/reviews/refresh', {}); const s = await r.json()
    toast(`Re-checking ${s.total} DPRs with ${s.workers} workers…`, { tone: 'info' })
    const poll = window.setInterval(async () => {
      const st = await (await fetch('/api/reviews/refresh')).json()
      if (st.running) return
      window.clearInterval(poll); useStore.setState({ review: null }); setK(x => x + 1)
      if (st.error) toast(`Re-check stopped: ${st.error}`, { tone: 'bad' })
      else toast(`${st.dprs} DPRs re-checked in ${Math.round(st.wall_seconds)} s${st.errors?.length ? `; ${st.errors.length} could not be read` : ''}`, { tone: st.errors?.length ? 'bad' : 'ok' })
    }, 1500)
  }
  const edited = text !== orig

  return (
    <div className="mx-auto max-w-[1280px] px-6 pb-24 pt-6">
      <PageHeader title={<>Rules in use: <span className="font-mono">{L.active}</span></>}>
        A rule pack decides which rules run, at what severity, and the tolerances PRAMAAN set itself. Limits taken from IRC and MoRTH are not in a pack: they stay in the rule code next to the clause they cite.
      </PageHeader>
      <div className="grid gap-10 lg:grid-cols-[260px_1fr]">
        <aside>
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Packs</h2>
          <ul className="mt-2 border-t border-rule-2">{L.packs.map(p => <li key={p} className="flex items-center gap-2 border-b border-rule py-2">
            <button onClick={() => setOpen(p)} className={`flex-1 text-left font-mono text-[13.5px] ${name === p ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>{p}</button>
            {p === L.active ? <span className="flex items-center gap-1 text-[12px] text-ok"><Check size={13} />In use</span>
              : <button className="text-[12.5px] text-ink-2 underline" disabled={busy} onClick={() => activate(p)}>Use</button>}</li>)}</ul>
          <h2 className="mt-8 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Settings a pack can change</h2>
          <ul className="mt-2 space-y-3 text-[12.5px] text-ink-2">{L.params.map(p => <li key={p.key}><div className="font-mono text-[11.5px] text-ink">{p.key}</div>{p.about}. <span className="text-ink-3">{JSON.stringify(p.default)} {p.unit} to start.</span></li>)}
            <li><div className="font-mono text-[11.5px] text-ink">boq.rates</div>Screening rate range for each common BOQ item.</li>
            <li><div className="font-mono text-[11.5px] text-ink">sor</div>Your office's schedule of rates: source, tolerance and items. Optional.</li></ul>
        </aside>

        <section className="min-w-0">
          <div className="plate">
            <textarea value={text} onChange={e => { setText(e.target.value); setRes(null) }} spellCheck={false} aria-label="Rule pack YAML"
              onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); check() } }}
              className="block h-[420px] w-full resize-y bg-transparent p-4 font-mono text-[12.5px] leading-relaxed text-ink outline-none" />
            <div className="flex flex-wrap items-center gap-3 border-t border-rule px-4 py-2.5 text-[13px] text-ink-2">
              {name === 'default' ? 'The default pack is built in. Give it a new name: to save your own.' : edited ? 'Changed, not saved.' : 'Saved.'}
              <span className="ml-auto" />
              <button className="btn" disabled={busy} onClick={recheck} title="Review every DPR again from its files, in parallel"><RefreshCw size={14} />Re-check all DPRs</button>
              <button className="btn" disabled={busy} onClick={check}>Check on {ref}</button>
              <button className="btn btn-primary" disabled={busy || !edited} onClick={save}><Save size={14} />Save</button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
            <span>Schedule of rates:</span>
            <input className="field min-w-[220px] flex-1" placeholder="Its name and year, e.g. the State SOR it comes from" value={sorSrc} onChange={e => setSorSrc(e.target.value)} aria-label="Name of the schedule of rates" />
            <label className="btn cursor-pointer"><FileUp size={14} />Add from CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) importSor(f); e.target.value = '' }} /></label>
            <span className="w-full text-[12px] text-ink-3">Columns item, unit, rate and, if you have it, code. Rule CST-14 then compares every BOQ rate with the closest item in the same unit. PRAMAAN ships no schedule of rates.</span>
          </div>
          {msg && <p role="status" className="mt-4 border-l-2 border-ok pl-3 text-[14px] text-ink">{msg}</p>}
          {res && !res.ok && <div role="alert" className="mt-4 border-l-2 border-crit pl-3">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-crit"><CircleAlert size={15} />{res.errors.length} {res.errors.length === 1 ? 'problem' : 'problems'}</p>
            <ul className="mt-1 space-y-0.5 font-mono text-[12.5px] text-ink">{res.errors.map(e => <li key={e}>{e}</li>)}</ul></div>}
          {res?.ok && res.preview && <div className="mt-6">
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">On {ref}: {res.preview.before.total} findings with “{L.active}”, {res.preview.after.total} with this pack</h2>
            <div className="mt-3 grid grid-cols-4 border-t border-rule-2">{SEVS.map(s => { const a = res.preview!.before.by_severity[s] ?? 0, b = res.preview!.after.by_severity[s] ?? 0; return (
              <div key={s} className="border-r border-rule py-3 pr-3 last:border-r-0 [&:not(:first-child)]:pl-3"><div className="flex items-center gap-1.5 text-[12.5px] text-ink-2"><span className="h-2.5 w-2.5" style={{ background: SEV_HEX[s] }} />{s}</div>
                <div className="num mt-1 text-[22px] font-semibold tracking-[-0.03em] text-ink">{a}{a !== b && <span className="text-ink-3"> → {b}</span>}</div></div>) })}</div>
            {res.preview.changed.length > 0 ? <table className="tbl mt-4"><thead><tr><th><T>Rule</T></th><th className="r"><T>Now</T></th><th className="r">With this pack</th></tr></thead>
              <tbody>{res.preview.changed.map(c => <tr key={c.id}><td><span className="font-mono text-[12px] text-ink-3">{c.id}</span> {c.title}</td><td className="r num">{c.before}</td><td className="r num font-semibold text-ink">{c.after}</td></tr>)}</tbody></table>
              : <p className="mt-3 text-[14px] text-ink-2">No rule raises a different number of findings. Severities may still differ, as above.</p>}
            <p className="mt-2 text-[12.5px] text-ink-3">Nothing is saved or changed by checking. Officer decisions stay with their findings when a pack is switched, unless a finding disappears.</p>
          </div>}
          {res?.ok && !res.preview && <p className="mt-4 text-[14px] text-ok">The pack is valid. {ref} has no DPR to preview it on.</p>}

          {cal.data && <div className="mt-14 border-t-2 border-ink pt-5">
            <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink">What officers' decisions suggest</h2>
            <p className="mt-1 max-w-[70ch] text-[14px] text-ink-2">{cal.data.decided} of {cal.data.findings} findings have a decision. A rule is only re-graded when at least {cal.data.min} decisions agree strongly enough (90% confidence that most of its findings belong elsewhere).
              {cal.data.pack ? ` ${cal.data.suggestions} ${cal.data.suggestions === 1 ? 'rule qualifies' : 'rules qualify'}.` : ' No rule qualifies yet.'}</p>
            {cal.data.pack && <button className="btn mt-3" onClick={() => { setText(cal.data!.pack!); setOrig(''); setRes(null); toast('The suggestions are in the editor. Check them, then save.', { tone: 'info' }) }}>Open the suggestions as a rule pack</button>}
            {cal.data.decided > 0 && <div className="mt-4 overflow-x-auto"><table className="tbl">
              <thead><tr><th><T>Rule</T></th><th className="r"><T>Decided</T></th><th className="r"><T>Accepted</T></th><th className="r"><T>Changed</T></th><th className="r"><T>Rejected</T></th><th><T>Suggestion</T></th></tr></thead>
              <tbody>{cal.data.rules.filter(r => r.decided > 0).slice(0, 15).map(r => <tr key={r.rule_id}>
                <td><span className="font-mono text-[12px] text-ink-3">{r.rule_id}</span> {r.title}<div className="text-[11.5px] text-ink-3">raised as {r.raised}{Object.keys(r.moves).length > 0 && `; changed to ${Object.entries(r.moves).map(([s, n]) => `${s} ×${n}`).join(', ')}`}</div></td>
                <td className="r num">{r.decided}/{r.findings}</td><td className="r num">{r.accepted}</td><td className="r num">{r.modified}</td><td className="r num">{r.rejected}</td>
                <td className="text-[13px]">{r.suggest ? <b className="font-semibold text-ink">{r.suggest.enabled === false ? 'Switch off' : `Raise as ${r.suggest.severity}`}</b> : <span className="text-ink-3"><T>None</T></span>}<div className="text-[11.5px] text-ink-3">{r.why}</div></td></tr>)}</tbody></table></div>}
          </div>}
        </section>
      </div>
      <Circulars onApplied={() => setK(x => x + 1)} />
    </div>
  )
}
