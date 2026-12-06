import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, X, PencilLine, RotateCcw, MapPin, Search, Bot } from 'lucide-react'
import { api, type Observation, type Severity } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtRange, ago } from '@/lib/fmt'
import { SEVERITIES, SevBadge, SevGlyph } from '@/components/Severity'
import { EvidenceViewer, Stamp } from '@/components/Evidence'

const AREAS: [string, string][] = [['all', 'All areas'], ['technical', 'ii · Technical'], ['schedule', 'iii · Schedules'], ['completeness', 'iv · Completeness'], ['cost', 'Cost'], ['extraction', 'i · Extraction']]
const STATUS: [string, string][] = [['all', 'Any status'], ['pending_review', 'Awaiting test-check'], ['accepted', 'Accepted'], ['modified', 'Modified'], ['rejected', 'Not accepted']]

export default function Observations() {
  const [sp, setSp] = useSearchParams()
  const { review, applyReview, selectObs, setFocus, setCorridor } = useStore()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const sev = sp.get('sev') ?? 'all', area = sp.get('area') ?? 'all', status = sp.get('status') ?? 'all'
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v === 'all') n.delete(k); else n.set(k, v); setSp(n, { replace: true }) }

  const list = useMemo(() => (review?.observations ?? []).filter(o =>
    (sev === 'all' || o.severity_final === sev) && (area === 'all' || o.area === area) && (status === 'all' || o.status === status) &&
    (!q || `${o.title} ${o.observation} ${o.rule_id} ${o.evidence.map(e => e.doc_title).join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [review, sev, area, status, q])

  const selId = sp.get('obs') ?? list[0]?.id
  const sel = review?.observations.find(o => o.id === selId) ?? null
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => { listRef.current?.querySelector(`[data-id="${selId}"]`)?.scrollIntoView({ block: 'nearest' }) }, [selId])

  const move = (d: number) => {
    const i = list.findIndex(o => o.id === selId)
    const n = list[Math.max(0, Math.min(list.length - 1, i + d))]
    if (n) set('obs', n.id)
  }
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); move(1) }
      if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
    }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  })

  if (!review) return <div className="p-8 text-[13px] text-ink-3">Loading the observation register…</div>

  return (
    <div className="grid h-full min-h-0 grid-cols-[380px_minmax(0,1fr)_380px]">
      {/* register list */}
      <section className="flex min-h-0 flex-col border-r border-rule bg-sheet">
        <div className="border-b border-rule px-4 pb-3 pt-4">
          <h1 className="text-[17px] font-semibold text-ink">Observation register</h1>
          <p className="mt-0.5 text-[11.5px] text-ink-3">Requirement (v): structured observations with evidence. Each one is machine-generated and waits for your test-check.</p>
          <div className="relative mt-3"><Search size={14} className="absolute left-2.5 top-[9px] text-ink-3" />
            <input className="field w-full !pl-8" placeholder="Search title, rule, document…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search observations" /></div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <select className="field" value={area} onChange={e => set('area', e.target.value)} aria-label="Area">{AREAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <select className="field" value={status} onChange={e => set('status', e.target.value)} aria-label="Status">{STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </div>
          <div className="mt-2 flex gap-1" role="tablist" aria-label="Severity">
            {(['all', ...SEVERITIES] as const).map(s => {
              const n = s === 'all' ? review.observations.length : review.observations.filter(o => o.severity_final === s).length
              return (
                <button key={s} role="tab" aria-selected={sev === s} onClick={() => set('sev', s)}
                  className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-md text-[11.5px] font-medium ${sev === s ? 'border border-rule-2 bg-sheet text-ink shadow-[0_1px_2px_rgba(24,33,45,0.06)]' : 'border border-transparent bg-sheet-2 text-ink-2 hover:bg-reg-wash'}`}>
                  {s !== 'all' && <SevGlyph s={s as Severity} size={9} />}<span className="num">{n}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
          {list.map(o => (
            <button key={o.id} data-id={o.id} onClick={() => set('obs', o.id)}
              className={`mb-margin relative block w-full border-b border-[#eceeea] py-2.5 pl-[62px] pr-4 text-left ${o.id === selId ? 'bg-reg-tint' : 'hover:bg-reg-wash'}`}>
              <span className="absolute left-[18px] top-[13px]"><SevGlyph s={o.severity_final} size={11} /></span>
              <div className="flex items-center gap-2 text-[11px] text-ink-3">
                <span className="font-semibold text-ink-2">{o.severity_final}</span>
                <span className="font-mono">{o.rule_id}</span>
                <span className="ch ml-auto">{o.ch_from !== null ? fmtRange(o.ch_from, o.ch_to) : ''}</span>
              </div>
              <div className="mt-0.5 text-[12.5px] font-medium leading-snug text-ink">{o.title}</div>
              <div className="mt-1 flex items-center gap-2 text-[11px]">
                {o.status === 'pending_review'
                  ? <span className="flex items-center gap-1 text-ink-3"><Bot size={12} /> awaiting test-check</span>
                  : <span className="font-semibold text-stamp">{o.status === 'rejected' ? 'Not accepted' : o.status === 'modified' ? 'Modified' : 'Accepted'} · {o.review?.officer}</span>}
                <span className="ml-auto truncate text-ink-3">{o.evidence[0]?.doc_title}</span>
              </div>
            </button>
          ))}
          {list.length === 0 && <div className="px-4 py-10 text-center text-[12.5px] text-ink-3">No observation matches these filters. <button className="text-reg underline" onClick={() => { setQ(''); setSp({}, { replace: true }) }}>Clear filters</button></div>}
        </div>
        <div className="border-t border-rule px-4 py-2 text-[11px] text-ink-3"><span className="num">{list.length}</span> shown · <kbd className="font-mono">j</kbd>/<kbd className="font-mono">k</kbd> to move</div>
      </section>

      {/* evidence */}
      <section className="flex min-h-0 flex-col bg-sheet">
        {sel ? <EvidenceViewer items={sel.evidence} /> : <div className="grid h-full place-items-center text-[12.5px] text-ink-3">Select an observation.</div>}
      </section>

      {/* detail & decision */}
      <section className="min-h-0 overflow-y-auto border-l border-rule bg-sheet-2">
        {sel && <Detail o={sel} onSaved={applyReview} onTwin={() => { setCorridor('nh753b'); selectObs(sel.id); if (sel.ch_from !== null) setFocus('nh753b', sel.ch_from); nav('/') }} />}
      </section>
    </div>
  )
}

function Detail({ o, onSaved, onTwin }: { o: Observation; onSaved: (r: any) => void; onTwin: () => void }) {
  const [comment, setComment] = useState(o.review?.comment ?? '')
  const [sev, setSev] = useState<Severity>(o.severity_final)
  const [busy, setBusy] = useState(false)
  const [audit, setAudit] = useState<any[]>([])
  const [justStamped, setJust] = useState(false)
  useEffect(() => { setComment(o.review?.comment ?? ''); setSev(o.severity_final); setJust(false); api.audit(o.id).then(setAudit).catch(() => {}) }, [o.id])
  const decide = async (status: string) => {
    setBusy(true)
    try {
      const r = await api.setReview(o.id, { status, comment, severity: status === 'modified' ? sev : null, officer: 'Reviewing Officer' })
      onSaved(r); setJust(true); setAudit(await api.audit(o.id))
    } finally { setBusy(false) }
  }
  const req = o.requirement
  return (
    <div className="px-4 py-4">
      <div className="flex items-center gap-2"><SevBadge s={o.severity_final} />{o.severity !== o.severity_final && <span className="text-[11px] text-ink-3">machine: {o.severity}</span>}<span className="ml-auto font-mono text-[11px] text-ink-3">{o.id}</span></div>
      <h2 className="mt-2 text-[15px] font-semibold leading-snug text-ink">{o.title}</h2>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">{o.observation}</p>

      <dl className="mt-3 grid grid-cols-[96px_minmax(0,1fr)] gap-x-2 gap-y-1.5 text-[12px]">
        <dt className="text-ink-3">Area</dt><dd className="text-ink-2">{o.area_label}</dd>
        <dt className="text-ink-3">Rule</dt><dd className="text-ink-2"><span className="font-mono">{o.rule_id}</span> {o.rule_title}</dd>
        {o.ch_from !== null && <><dt className="text-ink-3">Chainage</dt><dd className="ch text-ink">{fmtRange(o.ch_from, o.ch_to)} <button onClick={onTwin} className="ml-1 inline-flex items-center gap-0.5 font-sans text-[11.5px] text-reg underline-offset-2 hover:underline"><MapPin size={11} />on twin</button></dd></>}
        {o.extracted !== undefined && o.extracted !== null && <><dt className="text-ink-3">In DPR</dt><dd className="num font-semibold text-ink">{String(o.extracted)}</dd></>}
        {o.expected !== undefined && o.expected !== null && <><dt className="text-ink-3">Required</dt><dd className="num font-semibold text-ink">{String(o.expected)}</dd></>}
        <dt className="text-ink-3">Confidence</dt><dd className="num text-ink-2">{Math.round(o.confidence * 100)}%</dd>
      </dl>

      <div className="mt-3 rounded-lg border border-rule bg-sheet p-3">
        <div className="text-[11.5px] font-semibold text-ink-3">Requirement</div>
        <div className="mt-0.5 text-[12.5px] font-semibold text-ink">{req.code} · {req.clause} — {req.title}</div>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{req.text}</p>
      </div>
      <div className="mt-2 rounded-lg border border-rule bg-sheet p-3">
        <div className="text-[11.5px] font-semibold text-ink-3">Suggested compliance action</div>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{o.action}</p>
      </div>

      <div className="mt-4 border-t border-rule pt-3">
        <div className="text-[12.5px] font-semibold text-ink">Test-check</div>
        {o.review && o.status !== 'pending_review' && (
          <div className="flex justify-center py-3"><Stamp review={o.review} serial={`NH753B/${o.id.slice(4)}`} animate={justStamped} /></div>
        )}
        <textarea className="field mt-2 h-20 w-full resize-none py-2" placeholder="Officer remark (optional) — recorded in the audit trail" value={comment} onChange={e => setComment(e.target.value)} aria-label="Officer remark" />
        <div className="mt-2 flex items-center gap-2">
          <label className="text-[11.5px] text-ink-3" htmlFor="sev">Severity</label>
          <select id="sev" className="field h-8 flex-1" value={sev} onChange={e => setSev(e.target.value as Severity)}>{SEVERITIES.map(s => <option key={s}>{s}</option>)}</select>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <button className="btn btn-stamp justify-center" disabled={busy} onClick={() => decide('accepted')}><Check size={14} />Accept</button>
          <button className="btn justify-center" disabled={busy || sev === o.severity_final && !comment} onClick={() => decide('modified')} title="Accept with a changed severity or remark"><PencilLine size={14} />Modify</button>
          <button className="btn justify-center" disabled={busy} onClick={() => decide('rejected')}><X size={14} />Reject</button>
        </div>
        {o.status !== 'pending_review' && <button className="btn btn-ghost btn-sm mt-2" disabled={busy} onClick={() => decide('pending_review')}><RotateCcw size={12} />Reopen</button>}
      </div>

      <div className="mt-4 border-t border-rule pt-3">
        <div className="text-[12.5px] font-semibold text-ink">Audit trail</div>
        <ol className="mt-1.5 space-y-1.5 text-[11.5px]">
          {audit.map(a => { const d = JSON.parse(a.detail || '{}'); return (
            <li key={a.id} className="flex gap-2"><span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-stamp" />
              <span className="text-ink-2"><span className="font-semibold">{a.officer}</span> marked <span className="font-semibold">{a.action.replace('_', ' ')}</span>{d.severity ? ` (${d.severity})` : ''}{d.comment ? ` — “${d.comment}”` : ''} <span className="text-ink-3">· {ago(a.ts)}</span></span></li>) })}
          <li className="flex gap-2"><span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-ink-4" /><span className="text-ink-3">Generated by rule {o.rule_id} from {o.evidence.length} evidence item{o.evidence.length === 1 ? '' : 's'}</span></li>
        </ol>
      </div>
    </div>
  )
}
