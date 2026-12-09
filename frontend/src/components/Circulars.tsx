import { T } from '@/components/Common'
import { useState } from 'react'
import { FileText, Play, Plus } from 'lucide-react'
import { toast } from './Toasts'
import { useJson } from '@/twins/shared'

interface Change { rule: string; title: string; severity?: string; from?: string; to?: string }
interface Impact { from_pack: string; to_pack: string; at: number; added: number; removed: number; severity_changed: number; dprs: { cid: string; name: string; before: number; after: number; added: Change[]; removed: Change[]; severity_changed: Change[] }[] }
interface Circ { id: string; number: string; date: string; subject: string; issued_by: string | null; pack: string | null; file: string | null; sha256: string | null; applied: number | null; impact: Impact | null }
interface List { circulars: Circ[]; active_pack: string; packs: string[] }

interface Men { codes: string[]; clauses: { id: string; code: string; clause: string; title: string }[]; note: string }

function Mentions({ id }: { id: string }) {
  const m = useJson<Men>(`/api/circulars/${id}/mentions`).data
  if (!m || (!m.codes.length && !m.clauses.length)) return null
  return <div className="mt-1 text-[12px] text-ink-2" title={m.note}>Names {m.clauses.length > 0 && <>clauses <b className="font-semibold text-ink">{m.clauses.map(c => `${c.code} ${c.clause} (${c.title})`).join('; ')}</b>{m.codes.length > 0 && ' and '}</>}{m.codes.length > 0 && <>codes {m.codes.join(', ')}</>}. <span className="text-ink-3">Found by matching its text; check what it changes.</span></div>
}

/** circulars, the rule pack each one is put into effect by, and what applying it changed */
export function Circulars({ onApplied }: { onApplied?: () => void }) {
  const [k, setK] = useState(0)
  const q = useJson<List>(`/api/circulars?k=${k}`)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const d = q.data
  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const r = await fetch('/api/circulars', { method: 'POST', body: new FormData(e.currentTarget) })
    if (!r.ok) { toast((await r.json().catch(() => ({}))).detail ?? 'The circular was not recorded.', { tone: 'bad' }); return }
    toast('Circular recorded.'); setOpen(false); setK(x => x + 1)
  }
  const apply = async (c: Circ) => {
    setBusy(c.id)
    const r = await fetch(`/api/circulars/${c.id}/apply`, { method: 'POST' })
    setBusy(null)
    if (!r.ok) { toast((await r.json().catch(() => ({}))).detail ?? 'The circular was not applied.', { tone: 'bad' }); return }
    const x: Impact = await r.json()
    toast(`Applied: ${x.added} findings added, ${x.removed} removed, ${x.severity_changed} changed severity across ${x.dprs.length} DPRs.`, { tone: 'info', ms: 9000 })
    setShown(c.id); setK(v => v + 1); onApplied?.()
  }
  if (!d) return null
  return (
    <section className="mt-14 border-t border-rule pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-[22px] font-semibold tracking-[-0.03em] text-ink"><T>Circulars</T></h2>
          <p className="mt-1 max-w-[70ch] text-[14px] text-ink-2">Record a circular and the rule pack that puts its changes into effect. Applying it makes that pack active and shows what changes on every DPR. PRAMAAN does not read a circular's meaning itself.</p></div>
        <button className="btn" onClick={() => setOpen(o => !o)}><Plus size={14} />Record a circular</button>
      </div>
      {open && <form onSubmit={add} className="plate mt-4 grid gap-3 p-4 sm:grid-cols-2">
        <label className="text-[12.5px] font-medium text-ink">Number<input name="number" required className="field mt-1 w-full" placeholder="As printed on the circular" /></label>
        <label className="text-[12.5px] font-medium text-ink">Date<input name="date" type="date" required className="field mt-1 w-full" /></label>
        <label className="text-[12.5px] font-medium text-ink sm:col-span-2">Subject<input name="subject" required className="field mt-1 w-full" /></label>
        <label className="text-[12.5px] font-medium text-ink">Issued by<input name="issued_by" className="field mt-1 w-full" /></label>
        <label className="text-[12.5px] font-medium text-ink">Rule pack that carries it<select name="pack" className="field mt-1 w-full" defaultValue=""><option value="">None yet</option>{d.packs.filter(p => p !== 'default').map(p => <option key={p}>{p}</option>)}</select></label>
        <label className="text-[12.5px] font-medium text-ink sm:col-span-2">The circular (PDF, kept on this machine)<input name="file" type="file" accept="application/pdf" className="mt-1 block text-[13px]" /></label>
        <div className="sm:col-span-2"><button className="btn btn-primary"><T>Record</T></button></div>
      </form>}
      {d.circulars.length ? <ul className="mt-4 divide-y divide-rule border-y border-rule-2">{d.circulars.map(c => (
        <li key={c.id} className="py-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-mono text-[12.5px] text-ink-3">{c.number}</span><span className="num text-[12.5px] text-ink-3">{c.date}</span>
            <span className="font-semibold text-ink">{c.subject}</span>{c.issued_by && <span className="text-[12.5px] text-ink-3">{c.issued_by}</span>}
            <span className="ml-auto flex items-center gap-2">
              {c.file && <a className="btn btn-sm" href={`/api/circulars/${c.id}.pdf`} target="_blank" rel="noreferrer" title={`SHA-256 ${c.sha256}`}><FileText size={13} />PDF</a>}
              {c.pack ? <button className="btn btn-sm" disabled={busy === c.id} onClick={() => apply(c)} title={`Make ${c.pack} active and re-check every DPR`}><Play size={13} />{busy === c.id ? 'Applying…' : c.pack === d.active_pack ? `Apply again (${c.pack})` : `Apply (${c.pack})`}</button>
                : <span className="text-[12px] text-ink-3">No rule pack linked</span>}</span>
          </div>
          {c.file && <Mentions id={c.id} />}
          {c.impact && <div className="mt-1.5 text-[12.5px] text-ink-2">Applied {new Date(c.impact.at * 1000).toLocaleString('en-GB')}: {c.impact.from_pack} → {c.impact.to_pack}. <b>{c.impact.added}</b> findings added, <b>{c.impact.removed}</b> removed, <b>{c.impact.severity_changed}</b> changed severity.
            <button className="ml-2 underline" onClick={() => setShown(s => s === c.id ? null : c.id)}>{shown === c.id ? 'Hide' : 'By DPR'}</button></div>}
          {c.impact && shown === c.id && <table className="tbl mt-2"><thead><tr><th>DPR</th><th className="r"><T>Before</T></th><th className="r"><T>After</T></th><th><T>What changed</T></th></tr></thead>
            <tbody>{c.impact.dprs.map(x => <tr key={x.cid}><td>{x.name}</td><td className="r num">{x.before}</td><td className="r num">{x.after}</td>
              <td className="!whitespace-normal text-[12px]">{[...x.added.map(a => `+ ${a.rule} ${a.title}`), ...x.removed.map(a => `− ${a.rule} ${a.title}`), ...x.severity_changed.map(a => `${a.rule} ${a.from} → ${a.to}`)].slice(0, 6).join(' · ') || 'No change'}</td></tr>)}</tbody></table>}
        </li>))}</ul>
        : <p className="mt-3 text-[13.5px] text-ink-2"><T>No circular recorded yet.</T></p>}
    </section>
  )
}
