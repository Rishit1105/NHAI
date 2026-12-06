import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { Check, X, PencilLine, RotateCcw, MapPin, Search, Bot, Play, Scale, Wrench } from 'lucide-react'
import { api, type Fix, type Observation, type Severity } from '@/lib/api'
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
        {sel ? <EvidenceViewer items={sel.evidence} obsId={sel.id} /> : <div className="grid h-full place-items-center text-[12.5px] text-ink-3">Select an observation.</div>}
      </section>

      {/* detail & decision */}
      <section className="min-h-0 overflow-hidden border-l border-rule bg-sheet-2">
        {sel && <Detail o={sel} onSaved={applyReview} onTwin={() => { setCorridor('nh753b'); selectObs(sel.id); if (sel.ch_from !== null) setFocus('nh753b', sel.ch_from); nav('/') }} />}
      </section>
    </div>
  )
}

function Detail({ o, onSaved, onTwin }: { o: Observation; onSaved: (r: any) => void; onTwin: () => void }) {
  const nav = useNavigate()
  const [comment, setComment] = useState(o.review?.comment ?? '')
  const [sev, setSev] = useState<Severity>(o.severity_final)
  const [busy, setBusy] = useState(false)
  const [audit, setAudit] = useState<any[]>([])
  const [justStamped, setJust] = useState(false)
  const [tab, setTab] = useState<'req' | 'audit'>('req')
  const [more, setMore] = useState(false)
  const [fix, setFix] = useState<Fix | null>(null)
  useEffect(() => {
    setComment(o.review?.comment ?? ''); setSev(o.severity_final); setJust(false); setMore(false); setFix(null)
    setTab(o.status !== 'pending_review' ? 'audit' : 'req')
    api.audit(o.id).then(setAudit).catch(() => {})
    let dead = false
    api.fix(o.id).then(f => !dead && setFix(f)).catch(() => {})
    return () => { dead = true }
  }, [o.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const decide = async (status: string) => {
    setBusy(true)
    try {
      const r = await api.setReview(o.id, { status, comment, severity: status === 'modified' ? sev : null, officer: 'Reviewing Officer' })
      onSaved(r); setJust(true); setTab('audit'); setAudit(await api.audit(o.id))
    } finally { setBusy(false) }
  }
  const req = o.requirement
  const rec = fix?.options.find(x => x.recommended)
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* what was found */}
      <div className="shrink-0 px-4 pb-3 pt-3.5">
        <div className="flex items-center gap-2"><SevBadge s={o.severity_final} />{o.severity !== o.severity_final && <span className="text-[11px] text-ink-3">machine: {o.severity}</span>}<span className="ml-auto font-mono text-[11px] text-ink-3">{o.id}</span></div>
        <h2 className="mt-1.5 text-[15px] font-semibold leading-snug text-ink">{o.title}</h2>
        <p className={`mt-1 text-[12.5px] leading-relaxed text-ink-2 ${more ? '' : 'line-clamp-3'}`}>{o.observation}</p>
        {o.observation.length > 170 && <button className="text-[11.5px] text-reg hover:underline" onClick={() => setMore(v => !v)}>{more ? 'Less' : 'More'}</button>}
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-ink-3">
          <span><span className="font-mono text-ink-2">{o.rule_id}</span> {o.area_label}</span>
          {o.ch_from !== null && <button onClick={onTwin} className="ch inline-flex items-center gap-0.5 text-ink hover:text-reg"><MapPin size={11} />{fmtRange(o.ch_from, o.ch_to)}</button>}
          {o.extracted !== undefined && o.extracted !== null && <span>DPR <b className="num text-ink">{String(o.extracted)}</b></span>}
          {o.expected !== undefined && o.expected !== null && <span>needs <b className="num text-ink">{String(o.expected)}</b></span>}
          <span className="num">{Math.round(o.confidence * 100)}% sure</span>
        </div>
      </div>

      {/* the suggested fix: on to the advisor and the twin */}
      <div className="mx-4 shrink-0 rounded-xl border border-rule bg-sheet p-3">
        {fix ? <>
          <div className="flex items-start gap-2">
            <Wrench size={14} className="mt-[2px] shrink-0 text-reg" />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold leading-snug text-ink">{fix.title}</div>
              {rec && <div className="mt-0.5 truncate text-[11.5px] text-ink-3" title={rec.label}>Suggested: {rec.label}{rec.cost_cr > 0 ? ` · ₹${rec.cost_cr.toFixed(2)} Cr` : ''}</div>}
            </div>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button className="btn btn-sm justify-center" onClick={() => nav(`/advisor?obs=${o.id}`)}><Scale size={13} />Compare options</button>
            <button className="btn btn-primary btn-sm justify-center" disabled={!fix.story} onClick={() => nav(`/story/${o.id}`)}
              title={fix.story ? 'Watch the change on the twin' : 'This finding is about the documents, not a place on the road'}><Play size={13} />Play on twin</button>
          </div>
        </> : <div className="py-1.5 text-[12px] text-ink-3">Working out a fix…</div>}
      </div>

      {/* requirement and history */}
      <div className="mt-3 flex min-h-0 flex-1 flex-col border-t border-rule">
        <div className="flex shrink-0 gap-1 px-2" role="tablist">
          {([['req', 'Requirement'], ['audit', 'Test-check record']] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`relative px-2.5 py-2 text-[12px] transition-colors ${tab === k ? 'font-semibold text-ink' : 'text-ink-3 hover:text-ink'}`}>
              {l}{k === 'audit' && audit.length > 0 && <span className="num ml-1 text-ink-4">{audit.length}</span>}
              {tab === k && <motion.span layoutId="obs-tab" className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-reg" />}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-rule px-4 py-3">
          {tab === 'req' ? <>
            <div className="text-[12.5px] font-semibold text-ink">{req.code} · {req.clause} — {req.title}</div>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{req.text}</p>
            <div className="mt-3 text-[11.5px] font-semibold text-ink-3">Compliance action the rule asks for</div>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-2">{o.action}</p>
          </> : <>
            {o.review && o.status !== 'pending_review' && (
              <div className="flex justify-center pb-3"><Stamp review={o.review} serial={`NH753B/${o.id.slice(4)}`} animate={justStamped} /></div>
            )}
            <ol className="space-y-1.5 text-[11.5px]">
              {audit.map(a => { const d = JSON.parse(a.detail || '{}'); return (
                <li key={a.id} className="flex gap-2"><span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-stamp" />
                  <span className="text-ink-2"><span className="font-semibold">{a.officer}</span> marked <span className="font-semibold">{a.action.replace('_', ' ')}</span>{d.severity ? ` (${d.severity})` : ''}{d.comment ? ` — “${d.comment}”` : ''} <span className="text-ink-3">· {ago(a.ts)}</span></span></li>) })}
              <li className="flex gap-2"><span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-ink-4" /><span className="text-ink-3">Generated by rule {o.rule_id} from {o.evidence.length} evidence item{o.evidence.length === 1 ? '' : 's'}</span></li>
            </ol>
          </>}
        </div>
      </div>

      {/* the decision, always in reach */}
      <div className="shrink-0 border-t border-rule bg-sheet py-3 pl-4 pr-[62px]">
        <textarea className="field h-[52px] w-full resize-none py-1.5 text-[12.5px]" placeholder="Officer remark (optional), kept in the record" value={comment} onChange={e => setComment(e.target.value)} aria-label="Officer remark" />
        <div className="mt-2 flex items-center gap-2">
          <select id="sev" aria-label="Severity" className="field h-8 w-[100px]" value={sev} onChange={e => setSev(e.target.value as Severity)}>{SEVERITIES.map(s => <option key={s}>{s}</option>)}</select>
          <div className="grid flex-1 grid-cols-3 gap-1.5">
            <button className="btn btn-stamp btn-sm justify-center" disabled={busy} onClick={() => decide('accepted')}><Check size={13} />Accept</button>
            <button className="btn btn-sm justify-center" disabled={busy || sev === o.severity_final && !comment} onClick={() => decide('modified')} title="Accept with a changed severity or remark"><PencilLine size={13} />Modify</button>
            <button className="btn btn-sm justify-center" disabled={busy} onClick={() => decide('rejected')}><X size={13} />Reject</button>
          </div>
        </div>
        {o.status !== 'pending_review' && <button className="btn btn-ghost btn-sm mt-1.5" disabled={busy} onClick={() => decide('pending_review')}><RotateCcw size={12} />Reopen</button>}
      </div>
    </div>
  )
}
