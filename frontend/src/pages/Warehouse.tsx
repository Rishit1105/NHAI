import { T } from '@/components/Common'
import { useEffect, useState } from 'react'
import { Download, Play, Table2 } from 'lucide-react'
import { Offline, PageHeader } from '@/components/Common'
import { useJson } from '@/twins/shared'
import { toast } from '@/components/Toasts'

interface Param { name: string; label: string; options: string[]; default: string }
interface Saved { key: string; title: string; params: Param[]; chart: 'bar' | null; sql: string }
interface Info { tables: { name: string; rows: number; columns: { name: string; type: string }[] }[]; queries: Saved[]; limit: number }
interface Result { columns: string[]; rows: (string | number | null)[][]; more: boolean }

const cell = (v: string | number | null) => v === null ? '—' : typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString('en-IN') : v.toLocaleString('en-IN', { maximumFractionDigits: 2 })) : v

/** Every review in one SQL warehouse: saved questions, or write your own. */
export default function Warehouse() {
  const info = useJson<Info>('/api/warehouse')
  const [cur, setCur] = useState<Saved | null>(null)
  const [sql, setSql] = useState('')
  const [params, setParams] = useState<Record<string, string>>({})
  const [res, setRes] = useState<Result | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (text = sql, p = params) => {
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/warehouse/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: text, params: p }) })
      const b = await r.json()
      if (!r.ok) { setErr(b.detail ?? 'The query failed.'); setRes(null) } else setRes(b)
    } catch { setErr('The server did not answer.') } finally { setBusy(false) }
  }
  const pick = (q: Saved) => {
    const p = Object.fromEntries(q.params.map(x => [x.name, x.default]))
    setCur(q); setSql(q.sql); setParams(p); run(q.sql, p)
  }
  useEffect(() => { if (info.data && !cur) pick(info.data.queries[0]) }, [info.data])  // eslint-disable-line react-hooks/exhaustive-deps

  if (info.error) return <Offline what="The warehouse" />
  const d = info.data
  if (!d) return <div className="skeleton m-6 h-[70vh]" />
  const findings = d.tables.find(t => t.name === 'fact_finding')?.rows ?? 0
  const dprs = d.tables.find(t => t.name === 'dim_dpr')?.rows ?? 0
  const num = res ? res.columns.findIndex((_, i) => i > 0 && res.rows.length > 0 && res.rows.every(r => typeof r[i] === 'number')) : -1
  const top = res && num > 0 ? Math.max(...res.rows.map(r => Number(r[num])), 1) : 1
  const edited = cur && sql !== cur.sql

  return (
    <div className="mx-auto max-w-[1280px] px-6 pb-24 pt-6">
      <PageHeader actions={<><a href="/api/warehouse/postgres.sql" download className="btn no-underline" title="One SQL script for PostgreSQL: load it with psql -f, again each night to keep a copy current"><Download size={14} />PostgreSQL</a><a href="/api/warehouse/powerbi.zip" download className="btn no-underline" onClick={() => toast('Preparing the Power BI files: one CSV per table, a Power Query script and a README', { tone: 'info' })}><Download size={14} />Power BI</a></>} title={<>Ask every review at once: <span className="num">{findings}</span> findings across <span className="num">{dprs}</span> DPRs</>}>
        A read-only SQL warehouse, rebuilt whenever a review or an officer decision changes. Pick a saved question or write your own SELECT.
      </PageHeader>
      <div className="grid gap-10 lg:grid-cols-[280px_1fr]">
        <aside>
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Saved questions</h2>
          <ul className="mt-2 border-t border-rule-2">{d.queries.map(q => <li key={q.key}>
            <button onClick={() => pick(q)} className={`w-full border-b border-rule py-2.5 text-left text-[14px] ${cur?.key === q.key ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>{q.title}</button></li>)}</ul>
          <h2 className="mt-8 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3"><T>Tables</T></h2>
          <ul className="mt-2 text-[13px]">{d.tables.map(t => <li key={t.name} className="border-b border-rule py-2">
            <button className="flex w-full items-center gap-2 text-left font-mono text-[12.5px] text-ink" onClick={() => { setCur(null); setSql(`SELECT * FROM ${t.name} LIMIT 50`); setParams({}); run(`SELECT * FROM ${t.name} LIMIT 50`, {}) }}>
              <Table2 size={13} className="text-ink-3" />{t.name}<span className="num ml-auto text-ink-3">{t.rows.toLocaleString('en-IN')}</span></button>
            <div className="mt-1 font-mono text-[11px] leading-relaxed text-ink-3">{t.columns.map(c => c.name).join(', ')}</div></li>)}</ul>
        </aside>

        <section className="min-w-0">
          <div className="plate">
            <textarea value={sql} onChange={e => setSql(e.target.value)} spellCheck={false} aria-label="SQL query"
              onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); run() } }}
              className="block h-[180px] w-full resize-y bg-transparent p-4 font-mono text-[13px] leading-relaxed text-ink outline-none" />
            <div className="flex flex-wrap items-center gap-3 border-t border-rule px-4 py-2.5">
              {cur?.params.map(p => <label key={p.name} className="flex items-center gap-2 text-[13px] text-ink-2">{p.label}
                <select value={params[p.name]} onChange={e => { const n = { ...params, [p.name]: e.target.value }; setParams(n); run(sql, n) }} className="field py-1">{p.options.map(o => <option key={o}>{o}</option>)}</select></label>)}
              {edited && <button className="text-[13px] text-ink-3 underline" onClick={() => cur && pick(cur)}>Undo my changes</button>}
              <span className="ml-auto text-[12px] text-ink-3">⌘ Enter</span>
              <button className="btn btn-primary" onClick={() => run()} disabled={busy}><Play size={14} />Run</button>
            </div>
          </div>

          {err && <p role="alert" className="mt-4 border-l-2 border-crit pl-3 text-[14px] text-ink">{err}</p>}
          {res && !err && <>
            {cur?.chart === 'bar' && num > 0 && !edited && <div className="mt-6 space-y-1.5">{res.rows.slice(0, 15).map((r, i) => <div key={i} className="grid grid-cols-[minmax(0,240px)_1fr_70px] items-center gap-3 text-[13px]">
              <span className="truncate text-ink-2" title={String(r[0])}>{cell(r[0])}</span>
              <span className="h-4 bg-rule"><span className="block h-full bg-ink" style={{ width: `${(Number(r[num]) / top) * 100}%` }} /></span>
              <span className="num text-right text-ink">{cell(r[num])}</span></div>)}
              <p className="pt-1 text-[12px] text-ink-3">Bars show {res.columns[num].replace(/_/g, ' ')}.</p></div>}
            <div className="mt-6 overflow-x-auto"><table className="tbl">
              <thead><tr>{res.columns.map(c => <th key={c}>{c.replace(/_/g, ' ')}</th>)}</tr></thead>
              <tbody>{res.rows.map((r, i) => <tr key={i}>{r.map((v, k) => <td key={k} className={typeof v === 'number' ? 'r num' : ''}>{cell(v)}</td>)}</tr>)}</tbody>
            </table></div>
            <p className="mt-2 text-[12.5px] text-ink-3">{res.rows.length} rows{res.more && `, first ${d.limit} shown`}. Most DPRs here are synthetic, so these patterns show what the warehouse can answer, not facts about real consultants.</p>
          </>}
        </section>
      </div>
    </div>
  )
}
