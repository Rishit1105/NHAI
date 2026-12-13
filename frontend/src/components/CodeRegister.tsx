import { T } from './Common'
import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { can, useAuth } from './Auth'
import { toast } from './Toasts'
import { post } from '@/lib/client'

interface Reg { code: string; title: string; group: string; clauses: number; note: string }

/** the codes the appraisal should cover, how many clauses each has here, and adding a clause from the code book */
export function CodeRegister({ onAdded }: { onAdded: () => void }) {
  const me = useAuth(s => s.me)
  const [reg, setReg] = useState<Reg[] | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(false)
  const load = () => fetch('/api/codes/register').then(r => r.json()).then(setReg).catch(() => setReg([]))
  useEffect(() => { load() }, [])
  const admin = can(me?.user, 'admin') || me?.enabled === false
  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    try {   // the body is checked against the API's NewClause model
      await post('/api/codes', { code: f.code, clause: f.clause, title: f.title, text: f.text, verified_from: f.verified_from, effective_from: f.effective_from || null })
    } catch (err) { toast(err instanceof Error ? err.message : 'The clause was not added.', { tone: 'bad' }); return }
    toast(`Added ${f.code} ${f.clause}.`); setForm(false); load(); onAdded()
  }
  if (!reg) return null
  const empty = reg.filter(r => !r.clauses).length
  return (
    <div className="mt-4 max-w-[920px]">
      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        <button className="font-semibold text-ink underline decoration-rule-2 underline-offset-4 hover:decoration-ink" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          Codes in scope: {reg.length}, of which {empty} have no clause recorded yet</button>
        {admin && <button className="btn btn-sm" onClick={() => setForm(f => !f)}><Plus size={13} />Add a clause</button>}
      </div>
      {form && <form onSubmit={add} className="plate mt-3 grid gap-2.5 p-4 sm:grid-cols-2">
        <label className="text-[12px] font-medium text-ink">Code<input name="code" list="codes-in-scope" required className="field mt-1 w-full" placeholder="e.g. IRC:SP:42, with the edition year if you have it" /></label>
        <datalist id="codes-in-scope">{reg.map(r => <option key={r.code} value={r.code}>{r.title}</option>)}</datalist>
        <label className="text-[12px] font-medium text-ink">Clause<input name="clause" required className="field mt-1 w-full" placeholder="As numbered in the code" /></label>
        <label className="text-[12px] font-medium text-ink sm:col-span-2">Title<input name="title" required className="field mt-1 w-full" /></label>
        <label className="text-[12px] font-medium text-ink sm:col-span-2">Wording<textarea name="text" required minLength={20} rows={3} className="field mt-1 w-full !h-auto py-1.5" placeholder="Copied from the code book" /></label>
        <label className="text-[12px] font-medium text-ink">Verified from<input name="verified_from" required className="field mt-1 w-full" placeholder="Publication, edition and page" /></label>
        <label className="text-[12px] font-medium text-ink">In effect from<input name="effective_from" className="field mt-1 w-full" placeholder="YYYY-MM-DD, optional" /></label>
        <p className="text-[11.5px] text-ink-3 sm:col-span-2">An added clause is versioned and audited like the built-in ones. No rule uses it until a rule is written for it.</p>
        <div><button className="btn btn-primary btn-sm"><T>Add the clause</T></button></div>
      </form>}
      {open && <table className="tbl mt-3"><thead><tr><th><T>Code</T></th><th><T>Title</T></th><th><T>Area</T></th><th className="r">Clauses here</th></tr></thead>
        <tbody>{reg.map(r => <tr key={r.code}><td className="whitespace-nowrap font-semibold">{r.code}</td><td className="!whitespace-normal">{r.title}</td><td className="text-ink-3">{r.group}</td><td className="r num">{r.clauses || <span className="text-ink-4">none</span>}</td></tr>)}</tbody></table>}
      {open && <p className="mt-2 text-[11.5px] text-ink-3">{reg[0]?.note} PRAMAAN records a clause only with its wording and where it was verified.</p>}
    </div>
  )
}
