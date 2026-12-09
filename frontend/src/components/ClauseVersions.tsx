import { T } from '@/components/Common'
import { useState } from 'react'
import { History, Pencil } from 'lucide-react'
import { can, useAuth } from './Auth'
import { toast } from './Toasts'

interface V { version: number; record: Record<string, string | null>; note: string; by: string | null; at: number | null; sha?: string }
const FIELDS: [string, string][] = [['code', 'Code and edition'], ['clause', 'Clause'], ['title', 'Title'], ['text', 'Wording'], ['verified_from', 'Verified from'], ['effective_from', 'In effect from']]

/** a clause's recorded versions, and a form for an admin to record a new one */
export function ClauseVersions({ id, version, onSaved }: { id: string; version: number; onSaved: () => void }) {
  const me = useAuth(s => s.me)
  const [open, setOpen] = useState<null | 'history' | 'edit'>(null)
  const [h, setH] = useState<V[] | null>(null)
  const load = () => fetch(`/api/codes/${id}/history`).then(r => r.json()).then(setH)
  const toggle = (k: 'history' | 'edit') => { setOpen(o => o === k ? null : k); load() }
  const post = async (url: string, body?: object) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    const x = await r.json().catch(() => ({}))
    if (!r.ok) { toast(x.detail ?? 'Not saved.', { tone: 'bad' }); return false }
    toast(`Recorded as version ${x.version}. Findings now cite it.`); load(); onSaved(); return true
  }
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget), cur = h![h!.length - 1].record, record: Record<string, string> = {}
    FIELDS.forEach(([k]) => { const v = String(f.get(k) ?? ''); if (v !== (cur[k] ?? '')) record[k] = v })
    if (await post(`/api/codes/${id}/versions`, { record, note: f.get('note') })) setOpen('history')
  }
  const admin = can(me?.user, 'admin') || me?.enabled === false
  const cur = h?.[h.length - 1]
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 whitespace-nowrap text-[12.5px] text-ink-3">
        <span className="num">Version {version}</span>
        <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => toggle('history')} aria-expanded={open === 'history'}><History size={12} /><T>History</T></button>
        {admin && <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => toggle('edit')} aria-expanded={open === 'edit'}><Pencil size={12} /><T>Record a new version</T></button>}
      </div>
      {open === 'history' && h && <ol className="mt-2 border-l-2 border-rule-2 pl-3">{[...h].reverse().map(v => (
        <li key={v.version} className="py-1.5 text-[12.5px]">
          <div className="flex flex-wrap items-baseline gap-x-2"><b className="num font-semibold text-ink">v{v.version}</b><span className="text-ink-2">{v.note}</span>
            <span className="text-ink-3">{v.by ?? ''}{v.at ? ` · ${new Date(v.at * 1000).toLocaleString('en-GB')}` : ''}</span>
            {admin && v.version !== h.length && <button className="ml-auto text-ink-3 underline hover:text-ink" onClick={() => post(`/api/codes/${id}/revert/${v.version}`)}>Restore this wording</button>}</div>
          <div className="text-ink-3">{v.record.code} {v.record.clause} · {v.record.title}</div>
        </li>))}</ol>}
      {open === 'edit' && cur && <form onSubmit={save} className="plate mt-2 grid gap-2.5 p-3.5">
        {FIELDS.map(([k, l]) => <label key={k} className="text-[12px] font-medium text-ink">{l}
          {k === 'text' ? <textarea name={k} defaultValue={cur.record[k] ?? ''} rows={3} className="field mt-1 w-full !h-auto py-1.5" /> : <input name={k} defaultValue={cur.record[k] ?? ''} className="field mt-1 w-full" placeholder={k === 'effective_from' ? 'YYYY-MM-DD, optional' : ''} />}</label>)}
        <label className="text-[12px] font-medium text-ink">Why it changed, and the source<input name="note" required minLength={8} className="field mt-1 w-full" placeholder="e.g. new edition of the code, page and table" /></label>
        <p className="text-[11.5px] text-ink-3">Copy the wording from the code itself. The limits the rules test are not changed here; use a rule pack for that.</p>
        <div><button className="btn btn-primary btn-sm">Record version {cur.version + 1}</button></div>
      </form>}
    </div>
  )
}
