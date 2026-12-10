import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Download, Upload } from 'lucide-react'
import { type Evidence, type Severity } from '@/lib/api'
import { H1, T } from '@/components/Common'
import { useStore } from '@/lib/store'
import { fmtRange } from '@/lib/fmt'
import { SevGlyph } from '@/components/Severity'

type Status = 'fixed' | 'moved' | 'changed' | 'open' | 'gone' | 'unchecked' | 'withdrawn' | 'new'
interface Item { id: string; status: Status; rule_id: string; title: string; observation: string; action: string; severity: Severity; ch_from: number | null; ch_to: number | null; why: string; now: string | null; before: Evidence | null; after: Evidence | null }
interface Change { doc_title: string; table: string; cost: boolean; kind: 'changed' | 'added' | 'removed'; before: string | null; after: string | null; ev_before: Evidence | null; ev_after: Evidence | null }
interface Side { id: string; label: string; findings: number; documents: number; synthetic: boolean }
interface Data { old: Side; new: Side; stale: boolean; unrelated: boolean; items: Item[]; changes: Change[]; counts: Record<Status, number>; asked: number; labels: Record<Status, string> }
interface Version { id: string; label: string }

const ORDER: Status[] = ['fixed', 'moved', 'changed', 'open', 'gone', 'unchecked', 'new', 'withdrawn']
const COL: Record<Status, string> = { fixed: '#2b8a6b', moved: '#8a4fb0', changed: '#e39a1c', open: '#c62f1e', gone: '#8a8677', unchecked: '#d3ccbe', new: '#0b6b3a', withdrawn: '#cfcabb' }
const SEVS: Severity[] = ['Critical', 'Major', 'Minor', 'Advisory']

/** what the consultant did with each finding between two versions of a DPR */
export default function Revisions() {
  const { corridorId, uploadId } = useStore()
  const base = uploadId ?? corridorId
  const [list, setList] = useState<Version[] | null>(null)
  const [pair, setPair] = useState<{ old: string; new: string } | null>(null)
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [job, setJob] = useState('')
  const [tab, setTab] = useState<Status | 'all' | 'other'>('all')
  const [pick, setPick] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  useEffect(() => {
    const c = new AbortController()
    setErr('')
    fetch(`/api/revisions?cid=${corridorId}`, { signal: c.signal }).then(r => (r.ok ? r.json() : Promise.reject(new Error('The versions did not load.')))).then((v: Version[]) => {
      setList(v)
      const a = v.find(x => x.id === base) ?? v[0], b = v.find(x => x.id === `${corridorId}-r1` && x.id !== a?.id) ?? v.find(x => x.id !== a?.id)
      setPair(a && b ? { old: a.id, new: b.id } : null)
    }).catch(e => { if (e.name !== 'AbortError') setErr(e.message) })
    return () => c.abort()
  }, [base, corridorId])
  useEffect(() => {
    if (!pair) return
    const c = new AbortController()
    setD(null); setErr(''); setPick(null); setTab('all')
    fetch(`/api/revisions/compare?old=${pair.old}&new=${pair.new}`, { signal: c.signal })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('These versions could not be compared.')))).then(setD).catch(e => { if (e.name !== 'AbortError') setErr(e.message) })
    return () => c.abort()
  }, [pair])

  const choose = (side: 'old' | 'new', id: string) => setPair(p => {
    if (!p) return p
    const other = side === 'old' ? 'new' : 'old'
    // picking the version on the other side swaps the two
    return { ...p, [side]: id, [other]: p[other] === id ? p[side] : p[other] }
  })
  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    const n = files.length, fd = new FormData(); Array.from(files).forEach(f => fd.append('files', f))
    setErr(''); setJob(`Uploading ${n} files`)
    try {
      const r = await fetch('/api/jobs/upload', { method: 'POST', body: fd })
      if (!r.ok) throw new Error('The upload failed. Try again.')
      const { job: id, cid } = await r.json()
      for (;;) {
        await new Promise(x => setTimeout(x, 700))
        if (!alive.current) return
        const s = await fetch(`/api/jobs/${id}`)
        if (!s.ok) throw new Error('The server lost track of this upload. Try again.')
        const j = await s.json()
        if (j.status === 'error') throw new Error(`The new version could not be read: ${j.msg}`)
        if (j.status === 'done') break
        setJob(j.msg || 'Reading the new version')
      }
      const v: Version[] = await (await fetch(`/api/revisions?cid=${corridorId}`)).json()
      setList(v); setPair(p => ({ old: p?.old && p.old !== cid ? p.old : corridorId, new: cid }))
    } catch (e) { setErr((e as Error).message) } finally { setJob(''); if (file.current) file.current.value = '' }
  }

  const items = useMemo(() => (d?.items ?? []).filter(x => tab === 'all' || x.status === tab)
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || SEVS.indexOf(a.severity) - SEVS.indexOf(b.severity)), [d, tab])
  const sel = items.find(x => x.id === pick) ?? items[0]
  const left = d ? d.asked - d.counts.fixed : 0

  return (
    <div className="flex min-h-full flex-col px-4 py-5 sm:px-6 lg:h-full">
      <header className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="min-w-[260px] flex-1"><h1 className={H1}><T>DPR revisions</T></h1><p className="mt-0.5 text-[13px] text-ink-3">What changed between two versions, and which findings were really fixed.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          {pair && list && <>
            <select className="field max-w-[230px]" aria-label="Earlier version" value={pair.old} onChange={e => choose('old', e.target.value)}>{list.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
            <ArrowRight size={15} className="text-ink-3" />
            <select className="field max-w-[230px]" aria-label="New version" value={pair.new} onChange={e => choose('new', e.target.value)}>{list.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
          </>}
          <input ref={file} type="file" multiple accept=".pdf,.xlsx,.kmz,.kml,.pptx" className="hidden" aria-label="Files of the new version" onChange={e => upload(e.target.files)} />
          <button className="btn" disabled={!!job} onClick={() => file.current?.click()}><Upload size={14} />Upload new version</button>
          {d && <a className="btn btn-primary" href={`/api/revisions/sheet.csv?old=${d.old.id}&new=${d.new.id}`}><Download size={14} />Compliance sheet</a>}
        </div>
      </header>
      {pair && <Bands old={pair.old} next={pair.new} />}
      {job && <p role="status" className="mt-3 text-[13px] text-ink-2">{job}…</p>}
      {err && <p role="alert" className="mt-3 border border-crit/40 bg-crit-tint px-3 py-2 text-[13px] text-crit">{err}</p>}
      {list && !pair && !err && <p className="mt-8 text-[13.5px] text-ink-2">There is only one version so far. Upload the consultant's new version to compare it.</p>}
      {!d && !err && (pair || !list) && <div className="mt-4"><p role="status" className="mb-2 text-[13px] text-ink-3">Comparing the two versions. The first time takes up to half a minute.</p><div className="skeleton h-[420px]" /></div>}
      {d && <>
        {(d.old.synthetic || d.new.synthetic) && <p className="mt-3 bg-minor-tint px-3 py-1.5 text-[12.5px] text-ink-2"><b>Synthetic example.</b> PRAMAAN generated {d.old.synthetic && d.new.synthetic ? 'both versions' : 'one of these versions'}. They are not NHAI documents.</p>}
        {d.unrelated && <p role="alert" className="mt-3 border border-crit/40 bg-crit-tint px-3 py-2 text-[13px] text-crit">These two packages share almost nothing. Check that they are the same project before using this result.</p>}
        {d.stale && <p className="mt-3 bg-minor-tint px-3 py-1.5 text-[12.5px] text-ink-2">These versions were checked by different builds of PRAMAAN, so some differences may come from the checks. Upload the older one again to be sure.</p>}
        <section className="mt-4 grid items-center gap-x-8 gap-y-3 border border-rule bg-sheet px-5 py-4 md:grid-cols-[auto_1fr]">
          <div><p className="flex items-baseline gap-2"><span className="font-mono text-[46px] leading-none tracking-[-0.05em] text-ink">{d.counts.fixed}</span><span className="text-[14px] text-ink-2">of {d.asked} findings fixed</span></p>
            <p className="mt-1.5 text-[13px] text-ink-3">{left ? `${left} still need attention` : 'Nothing is left over'}{d.counts.new ? `, and ${d.counts.new} ${d.counts.new === 1 ? 'is' : 'are'} new` : ''}.</p></div>
          <div>
            <div className="flex h-7 w-full gap-[2px]" aria-hidden>{ORDER.filter(s => d.counts[s] && s !== 'withdrawn').map(s => <button key={s} tabIndex={-1} title={`${d.labels[s]}: ${d.counts[s]}`} onClick={() => { setTab(s); setPick(null) }} style={{ flex: d.counts[s], background: COL[s] }} className={tab !== 'all' && tab !== s ? 'opacity-35' : ''} />)}</div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Chip on={tab === 'all'} onClick={() => { setTab('all'); setPick(null) }}>All {d.items.length}</Chip>
              {ORDER.filter(s => d.counts[s]).map(s => <Chip key={s} on={tab === s} onClick={() => { setTab(s); setPick(null) }}><span className="h-2.5 w-2.5" style={{ background: COL[s] }} />{d.labels[s]} <b className="num">{d.counts[s]}</b></Chip>)}
              <Chip on={tab === 'other'} onClick={() => setTab('other')}>Changed without being asked <b className="num">{d.changes.length}</b></Chip>
            </div>
          </div>
        </section>
        {tab === 'other' ? <Changes d={d} /> : !items.length ? <p className="mt-6 text-[13px] text-ink-3">No findings in either version.</p> :
          <div className="mt-3 grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(290px,360px)_minmax(0,1fr)]">
            <div className="max-h-[320px] min-h-0 overflow-y-auto border border-rule bg-sheet lg:max-h-none">
              {items.map(x => <button key={x.id} aria-pressed={sel?.id === x.id} onClick={() => setPick(x.id)} className={`flex w-full gap-3 border-b border-rule py-2.5 pl-0 pr-3 text-left ${sel?.id === x.id ? 'bg-reg-tint' : 'hover:bg-reg-wash'}`}>
                <span className="w-1 shrink-0 self-stretch" style={{ background: COL[x.status] }} />
                <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-[11.5px] text-ink-3"><SevGlyph s={x.severity} size={9} />{d.labels[x.status]}<span className="ml-auto font-mono">{x.rule_id}</span></span><span className="mt-0.5 block text-[13px] font-medium leading-snug text-ink">{x.title}</span></span>
              </button>)}
            </div>
            {sel && <article className="min-h-0 overflow-y-auto border border-rule bg-sheet p-5">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink-3"><span className="flex items-center gap-1.5 font-semibold text-ink"><span className="h-3 w-3" style={{ background: COL[sel.status] }} />{d.labels[sel.status]}</span><span>{sel.severity}</span><span className="font-mono">{sel.rule_id}</span>{sel.ch_from !== null && <span className="ch">{fmtRange(sel.ch_from, sel.ch_to)}</span>}</div>
              <h2 className="mt-1.5 text-[18px] font-semibold leading-snug tracking-[-0.01em] text-ink">{sel.title}</h2>
              <p className="mt-2 max-w-[70ch] text-[14px] leading-relaxed text-ink">{sel.why}</p>
              {sel.status !== 'fixed' && <p className="mt-1 max-w-[70ch] text-[13px] text-ink-2">Asked for: {sel.action}</p>}
              <div className="mt-4 grid gap-4 xl:grid-cols-2">
                <Proof title={d.old.label} ev={sel.before} cid={d.old.id} none={sel.status === 'new' ? 'This entry was not found in the earlier version.' : 'This finding has no source page.'} />
                <Proof title={d.new.label} ev={sel.after} cid={d.new.id} none="This entry was not found in the new version." />
              </div>
            </article>}
          </div>}
      </>}
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button aria-pressed={on} onClick={onClick} className={`flex h-8 items-center gap-1.5 border px-2.5 text-[12.5px] ${on ? 'border-ink bg-ink text-sheet' : 'border-rule text-ink-2 hover:border-ink-3'}`}>{children}</button>
}

/** the place in the source document, cropped to the entry and highlighted */
function Proof({ title, ev, cid, none }: { title: string; ev: Evidence | null; cid: string; none: string }) {
  return <figure className="min-w-0">
    <figcaption className="mb-1.5 text-[12.5px]"><b className="text-ink">{title}</b>{ev && <span className="text-ink-3"> · {ev.doc_title}, {ev.sheet ? `${ev.sheet.trim()} ${(ev.cell ?? '').split(',')[0]}` : `page ${ev.page}`}</span>}</figcaption>
    {!ev ? <div className="grid h-40 place-items-center border border-dashed border-rule-2 px-6 text-center text-[13px] text-ink-3">{none}</div>
      : <>{ev.row_text && <p className="mb-1.5 break-words bg-sheet-2 px-2.5 py-1.5 font-mono text-[12px] text-ink">{ev.row_text}</p>}{ev.sheet ? <Cells ev={ev} cid={cid} /> : <Page ev={ev} cid={cid} />}</>}
  </figure>
}
function Page({ ev, cid }: { ev: Evidence; cid: string }) {
  const q = new URLSearchParams({ file: ev.file, page: String(ev.page ?? 1), cid, crop: 'true', zoom: '2' })
  if (ev.boxes?.length) q.set('boxes', JSON.stringify(ev.boxes))
  if (ev.search) q.set('search', ev.search)
  const url = `/api/evidence/page?${q}`
  const [bad, setBad] = useState('')
  if (bad === url) return <p className="border border-rule p-4 text-[13px] text-ink-3">The page could not be shown.</p>
  return <a href={url} target="_blank" rel="noreferrer" className="block border border-rule bg-white"><img key={url} src={url} onError={() => setBad(url)} alt={`${ev.doc_title}, page ${ev.page}`} className="block min-h-24 w-full" /></a>
}
function Cells({ ev, cid }: { ev: Evidence; cid: string }) {
  const url = `/api/evidence/sheet?${new URLSearchParams({ file: ev.file, sheet: ev.sheet!, cell: ev.cell ?? 'A1', cid })}`
  const [r, setR] = useState<{ url: string; t?: { origin: [number, number]; cols: string[]; rows: (string | number)[][]; highlight: string[] } }>({ url: '' })
  useEffect(() => {
    const c = new AbortController()
    fetch(url, { signal: c.signal }).then(x => (x.ok ? x.json() : Promise.reject(new Error()))).then(t => setR({ url, t })).catch(e => { if (e.name !== 'AbortError') setR({ url }) })
    return () => c.abort()
  }, [url])
  if (r.url !== url) return <div className="skeleton h-40" />
  if (!r.t) return <p className="border border-rule p-4 text-[13px] text-ink-3">The sheet could not be shown.</p>
  const t = r.t, rows = new Set(t.highlight.map(h => h.replace(/\D/g, '')))
  return <div className="overflow-x-auto border border-rule"><table className="w-full border-collapse text-[11.5px]"><thead><tr><th className="border-b border-rule bg-sheet-2" />{t.cols.map(c => <th key={c} className="border-b border-l border-rule bg-sheet-2 px-1.5 py-0.5 font-medium text-ink-3">{c}</th>)}</tr></thead>
    <tbody>{t.rows.map((row, i) => { const n = t.origin[0] + i; return <tr key={i} className={rows.has(String(n)) ? 'bg-minor-tint' : ''}><td className="bg-sheet-2 px-1.5 text-right text-ink-3">{n}</td>{row.map((v, j) => <td key={j} className={`max-w-[160px] truncate border-l border-t border-rule px-1.5 py-1 text-ink ${t.highlight.includes(`${t.cols[j]}${n}`) ? 'font-bold outline outline-2 -outline-offset-2 outline-saf' : ''}`}>{v}</td>)}</tr> })}</tbody></table></div>
}

function Changes({ d }: { d: Data }) {
  const [i, setI] = useState<number | null>(null)
  const groups: [string, Change[]][] = [['Design and schedules', d.changes.filter(c => !c.cost)], ['Costs and quantities', d.changes.filter(c => c.cost)]]
  if (!d.changes.length) return <p className="mt-6 text-[13px] text-ink-3">Nothing else changed in the values PRAMAAN reads.</p>
  return <div className="mt-3 min-h-0 flex-1 overflow-y-auto border border-rule bg-sheet p-5">
    <p className="max-w-[75ch] text-[13px] leading-relaxed text-ink-2">No finding pointed at these entries, but they differ between the versions. Many costs change because the design did. Only the values PRAMAAN reads are compared, not every word.</p>
    {groups.filter(g => g[1].length).map(([name, rows]) => <section key={name} className="mt-5"><h2 className="text-[15px] font-semibold text-ink">{name} <span className="num font-normal text-ink-3">{rows.length}</span></h2>
      {rows.map(c => { const k = d.changes.indexOf(c), on = i === k; return <div key={k} className="border-b border-rule">
        <button aria-expanded={on} onClick={() => setI(on ? null : k)} className="grid w-full gap-x-4 gap-y-1 px-1 py-2.5 text-left text-[13px] hover:bg-reg-wash md:grid-cols-[minmax(150px,220px)_1fr_1fr]">
          <span className="text-[12px] text-ink-3">{c.table}</span>
          <span className="break-words font-mono text-[12px] text-ink-2">{c.before ?? <i className="font-sans">Not in the earlier version</i>}</span>
          <span className="break-words font-mono text-[12px] font-semibold text-ink">{c.after ?? <i className="font-sans font-normal">Not found in the new version</i>}</span>
        </button>
        {on && <div className="grid gap-4 pb-4 pt-1 xl:grid-cols-2"><Proof title={d.old.label} ev={c.ev_before} cid={d.old.id} none="Not in the earlier version." /><Proof title={d.new.label} ev={c.ev_after} cid={d.new.id} none="Not found in the new version." /></div>}
      </div> })}
    </section>)}
  </div>
}

interface Band { key: string; what: string; band: number; contract: string; how: string; old: number | null; new: number | null; change: number | null; status: 'within' | 'near' | 'beyond' | 'not_stated' | 'one_version'; old_ev: Evidence | null; new_ev: Evidence | null }

/** key figures between the two versions, against the tolerance bands of the consultant's contract */
function Bands({ old, next }: { old: string; next: string }) {
  const [d, setD] = useState<{ rows: Band[]; source: string; beyond: number } | null>(null)
  useEffect(() => {
    const c = new AbortController()
    fetch(`/api/penalty?cid=${old}&new=${next}`, { signal: c.signal }).then(r => r.ok ? r.json() : null).then(setD).catch(() => {})
    return () => c.abort()
  }, [old, next])
  if (!d) return null
  const fmt = (k: string, v: number | null) => v === null ? '—' : k === 'traffic' ? `${Math.round(v).toLocaleString('en-IN')} PCU` : `₹${(v / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`
  const tone = { within: 'text-ok', near: 'text-major-ink', beyond: 'text-crit', not_stated: 'text-ink-4', one_version: 'text-ink-4' }
  const word = { within: 'Within band', near: 'Close to band', beyond: 'Beyond band', not_stated: 'Not stated', one_version: 'One version only' }
  return (
    <section className="mt-4 rounded-xl border border-rule bg-sheet p-4">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <div className="label">Contract tolerance bands</div>
        <span className="text-[12px] text-ink-3">How far each figure moved between the two versions, against the band in the consultant's contract. A move beyond its band means the figure is not settled. No penalty is computed.</span>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {d.rows.map(r => {
          const pos = r.change === null ? null : Math.max(-1, Math.min(1, r.change / (r.band * 2)))
          return (
            <div key={r.key} className="rounded-lg border border-rule bg-sheet-2 p-3">
              <div className="flex items-baseline justify-between"><span className="text-[13px] font-semibold text-ink">{r.what}</span><span className="num text-[11px] text-ink-3">band ±{Math.round(r.band * 100)}%</span></div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className={`num text-[22px] font-semibold ${tone[r.status]}`}>{r.change === null ? '—' : `${r.change > 0 ? '+' : ''}${(r.change * 100).toFixed(1)}%`}</span>
                <span className={`text-[11.5px] font-semibold ${tone[r.status]}`}>{word[r.status]}</span>
              </div>
              {/* the band as a gauge: centre is no change, the shaded part is inside the band */}
              <svg viewBox="0 0 200 14" className="mt-2 w-full" aria-hidden>
                <rect x={0} y={5} width={200} height={4} rx={2} fill="#e7e2d8" />
                <rect x={50} y={5} width={100} height={4} fill="#cfe0d3" />
                <line x1={100} x2={100} y1={2} y2={12} stroke="#a39b8f" />
                {pos !== null && <circle cx={100 + pos * 100} cy={7} r={5} fill={r.status === 'beyond' ? '#b3261e' : r.status === 'near' ? '#e8710a' : '#0b6b3a'} stroke="#fff" strokeWidth={1.5} />}
              </svg>
              <div className="mt-1.5 grid grid-cols-2 gap-2 text-[11.5px]">
                <div><div className="text-ink-4">Earlier</div><div className="num text-ink-2">{fmt(r.key, r.old)}</div></div>
                <div><div className="text-ink-4">New</div><div className="num text-ink-2">{fmt(r.key, r.new)}</div></div>
              </div>
              <div className="mt-1.5 text-[11px] leading-snug text-ink-3" title={r.how}>{r.contract}</div>
            </div>
          )
        })}
      </div>
      <p className="mt-2 text-[11px] text-ink-4">{d.source}</p>
    </section>
  )
}
