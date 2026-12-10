import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { GroundingDots, GroundingList } from '@/components/Grounding'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Check, X, PencilLine, RotateCcw, MapPin, Search, Bot, Play, Scale, Wrench, Info, History, FileText } from 'lucide-react'
import { api, type Fix, type Observation, type Severity } from '@/lib/api'
import { useUi } from '@/lib/ui'
import { H1, T } from '@/components/Common'
import { useStore } from '@/lib/store'
import { fmtRange, ago } from '@/lib/fmt'
import { SEVERITIES, SevBadge, SevGlyph } from '@/components/Severity'
import { MemoText } from '@/components/MemoText'
import { toast } from '@/components/Toasts'
import { EvidenceViewer, Stamp } from '@/components/Evidence'

const AREAS: [string, string][] = [['all', 'All areas'], ['technical', 'ii · Technical'], ['schedule', 'iii · Schedules'], ['completeness', 'iv · Completeness'], ['cost', 'Cost'], ['extraction', 'i · Extraction']]
const STATUS: [string, string][] = [['all', 'Any status'], ['pending_review', 'Awaiting test-check'], ['accepted', 'Accepted'], ['modified', 'Modified'], ['rejected', 'Not accepted']]

export default function Observations() {
  const [sp, setSp] = useSearchParams()
  const { review, applyReview, selectObs, setFocus, corridorId, uploadId } = useStore()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const view = (sp.get('view') ?? 'all') as 'all' | 'issues' | 'evidence'
  const sev = sp.get('sev') ?? 'all', area = sp.get('area') ?? 'all', status = sp.get('status') ?? 'all'
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v === 'all') n.delete(k); else n.set(k, v); setSp(n, { replace: true }) }

  const list = useMemo(() => (review?.observations ?? []).filter(o =>
    (view !== 'evidence' || o.grounding?.complete === false) && (sev === 'all' || o.severity_final === sev) && (area === 'all' || o.area === area) && (status === 'all' || o.status === status) &&
    (!q || `${o.title} ${o.observation} ${o.rule_id} ${o.evidence.map(e => e.doc_title).join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [review, sev, area, status, q, view])
  const groups = useMemo(() => {
    const ids = new Set(list.map(o => o.id))
    return (review?.groups ?? []).filter(g => g.obs.some(id => ids.has(id)))
  }, [review, list])
  const [open, setOpen] = useState<string | null>(null)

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
  const decided = review.observations.filter(o => o.status !== 'pending_review').length

  return (
    <div className="grid h-full min-h-0 grid-cols-[360px_minmax(0,1fr)]">
      {/* register list */}
      <section className="flex min-h-0 flex-col border-r border-rule bg-sheet">
        <div className="border-b border-rule px-4 pb-3 pt-4">
          <div className="flex items-baseline justify-between"><h1 className={`${H1} !text-[28px]`}><T>Observations</T></h1><span className="num text-[13px] text-ink-3">{decided} of {review.observations.length} decided</span></div>
          <div className="mt-1 flex items-center gap-2 text-[12px] text-ink-3"><T>Memo to the consultant:</T>
            <a className="font-semibold text-ink hover:text-reg" href={`/api/memo.html?cid=${uploadId ?? corridorId}&lang=bi`} target="_blank" rel="noreferrer" lang="hi">हिंदी + English</a>
            <a className="font-semibold text-ink hover:text-reg" href={`/api/memo.html?cid=${uploadId ?? corridorId}&lang=en`} target="_blank" rel="noreferrer">English</a>
            <a className="font-semibold text-ink hover:text-reg" href={`/api/memo.docx?cid=${uploadId ?? corridorId}&lang=bi`} download title="Word file for the eOffice eFile">Word</a></div>
          <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-sheet-2 p-1" role="tablist" aria-label="View">
            {([['all', 'Findings', review.observations.length], ['issues', 'Issues', review.groups?.length ?? 0], ['evidence', 'Needs evidence', review.observations.filter(o => o.grounding?.complete === false).length]] as const).map(([k, l, n]) => (
              <button key={k} role="tab" aria-selected={view === k} onClick={() => set('view', k)}
                className={`flex h-8 items-center justify-center gap-1.5 rounded-md text-[12px] font-semibold transition-colors ${view === k ? 'bg-gradient-to-r from-[#7b4dff] to-[#c04dff] text-white shadow' : 'text-ink-2 hover:bg-sheet'}`}>
                <T>{l}</T><span className={`num rounded-full px-1.5 text-[10.5px] ${view === k ? 'bg-white/25' : 'bg-rule'}`}>{n}</span>
              </button>
            ))}
          </div>
          {view === 'issues' && review.summary.issues !== undefined && <p className="mt-2 text-[12px] text-ink-3"><b className="num text-ink">{review.observations.length}</b> findings fold into <b className="num text-ink">{review.summary.issues}</b> issues: one defect repeated at many places is one issue.</p>}
          {view === 'evidence' && <p className="mt-2 text-[12px] text-ink-3">These findings miss at least one of the seven evidence points, so they stay out of the memo until an officer completes or rejects them.</p>}
          <div className="mt-2.5 h-1 bg-rule"><div className="h-full bg-stamp transition-[width] duration-500" style={{ width: `${decided / Math.max(1, review.observations.length) * 100}%` }} /></div>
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
          {view === 'issues' && groups.map(g => {
            const isOpen = open === g.id || g.obs.includes(selId ?? '')
            return (
              <div key={g.id} className="border-b border-rule">
                <button onClick={() => { setOpen(isOpen && open === g.id ? null : g.id); set('obs', g.obs[0]) }}
                  className={`relative block w-full py-3 pl-11 pr-4 text-left ${isOpen ? 'bg-paper' : 'hover:bg-reg-wash'}`}>
                  <span className="absolute left-[18px] top-[15px]"><SevGlyph s={g.severity} size={11} /></span>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1 text-[13.5px] font-semibold leading-snug text-ink">{g.count > 1 ? g.rule_title : g.title}</div>
                    {g.count > 1 && <span className="num shrink-0 rounded-full bg-gradient-to-r from-[#ff4d6d] to-[#ff9a3d] px-2 py-0.5 text-[11px] font-bold text-white">×{g.count}</span>}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[12px] text-ink-3">
                    <span className="ch">{g.ch_from !== null ? fmtRange(g.ch_from, g.ch_to) : g.rule_id}</span>
                    <span className="ml-auto num">{g.decided}/{g.count} decided</span>
                  </div>
                </button>
                {isOpen && g.count > 1 && <div className="bg-paper pb-2 pl-11 pr-3">
                  {g.obs.map(id => { const o = review.observations.find(x => x.id === id); return o && (
                    <button key={id} data-id={id} onClick={() => set('obs', id)} className={`block w-full truncate rounded px-2 py-1 text-left text-[12px] ${id === selId ? 'bg-stamp-tint font-semibold text-ink' : 'text-ink-2 hover:bg-sheet'}`}>{o.title}</button>
                  ) })}
                </div>}
              </div>
            )
          })}
          {view !== 'issues' && list.map(o => (
            <button key={o.id} data-id={o.id} onClick={() => set('obs', o.id)}
              className={`relative block w-full border-b border-rule py-3 pl-11 pr-4 text-left ${o.id === selId ? 'bg-paper shadow-[inset_3px_0_0_var(--color-saf)]' : 'hover:bg-reg-wash'}`}>
              <span className="absolute left-[18px] top-[15px]"><SevGlyph s={o.severity_final} size={11} /></span>
              <div className="text-[13.5px] font-semibold leading-snug text-ink">{o.title}</div>
              <div className="mt-1 flex items-center gap-2 text-[12px] text-ink-3">
                <span className="ch">{o.ch_from !== null ? fmtRange(o.ch_from, o.ch_to) : o.evidence[0]?.doc_title}</span>
                <span className="ml-auto"><GroundingDots g={o.grounding} /></span>
                {o.status !== 'pending_review' && <span className="font-semibold text-stamp">{o.status === 'rejected' ? 'Not accepted' : o.status === 'modified' ? 'Modified' : 'Accepted'}</span>}
              </div>
            </button>
          ))}
          {list.length === 0 && <div className="px-4 py-10 text-center text-[12.5px] text-ink-3"><T>No observation matches these filters.</T> <button className="text-reg underline" onClick={() => { setQ(''); setSp({}, { replace: true }) }}><T>Clear filters</T></button></div>}
        </div>
        <div className="border-t border-rule px-4 py-2 text-[11px] text-ink-3"><span className="num">{list.length}</span> shown · <kbd className="font-mono">j</kbd>/<kbd className="font-mono">k</kbd> move · <kbd className="font-mono">a</kbd> accept · <kbd className="font-mono">r</kbd> reject</div>
      </section>

      {/* the finding on its source document */}
      <section className="flex min-h-0 flex-col bg-sheet">
        {sel ? <Workspace o={sel} onSaved={applyReview} onTwin={() => { if (uploadId) return; selectObs(sel.id); if (sel.ch_from !== null) setFocus(corridorId, sel.ch_from); nav('/app') }} />
          : <div className="grid h-full place-items-center text-[12.5px] text-ink-3"><T>Select an observation.</T></div>}
      </section>
    </div>
  )
}

const val = (v: unknown) => Array.isArray(v) ? v.join(' × ') : String(v)

type Panel = null | 'details' | 'memo' | 'record'

/** the finding in a strip above its document, details on demand in a drawer, the decision in a bar below */
function Workspace({ o, onSaved, onTwin }: { o: Observation; onSaved: (r: any) => void; onTwin: () => void }) {
  const nav = useNavigate()
  const [comment, setComment] = useState(o.review?.comment ?? '')
  const [sev, setSev] = useState<Severity>(o.severity_final)
  const [busy, setBusy] = useState(false)
  const [audit, setAudit] = useState<any[]>([])
  const [panel, setPanel] = useState<Panel>(null)
  const [flash, setFlash] = useState(false)
  const [fix, setFix] = useState<Fix | null>(null)
  useEffect(() => {
    setComment(o.review?.comment ?? ''); setSev(o.severity_final); setFlash(false); setFix(null)
    api.audit(o.id).then(setAudit).catch(() => {})
    let dead = false
    api.fix(o.id).then(f => !dead && setFix(f)).catch(() => {})
    return () => { dead = true }
  }, [o.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!panel) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null) }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [panel])
  useEffect(() => { if (!flash) return; const t = window.setTimeout(() => setFlash(false), 2200); return () => window.clearTimeout(t) }, [flash])

  const decide = async (status: string) => {
    setBusy(true)
    try {
      const r = await api.setReview(o.id, { status, comment, severity: status === 'modified' ? sev : null, officer: 'Reviewing Officer' })
      onSaved(r)
      const b = { id: o.id, was: o.review }
      setBack(b)
      toast({ accepted: 'Accepted', modified: 'Modified', rejected: 'Not accepted' }[status] ?? 'Reopened', { action: { label: 'Undo', key: 'U', run: () => undoRef.current(b) } })
      if (status !== 'pending_review') setFlash(true)
      setAudit(await api.audit(o.id))
    } catch { toast('The decision was not saved. Try again.', { tone: 'bad' }) } finally { setBusy(false) }
  }
  // one key per decision; undo puts the earlier decision back, and the record keeps both
  const [back, setBack] = useState<{ id: string; was: Observation['review'] } | null>(null)
  const undo = async (given?: { id: string; was: Observation['review'] }) => {
    const b = given ?? back
    if (!b || busy) return
    setBack(null)
    setBusy(true)
    try {
      onSaved(await api.setReview(b.id, { status: b.was?.status ?? 'pending_review', comment: b.was?.comment ?? '', severity: b.was?.severity ?? null, officer: 'Reviewing Officer' }))
      setFlash(false); toast('Undone', { tone: 'info' })
      if (b.id === o.id) { setComment(b.was?.comment ?? ''); setSev((b.was?.severity as Severity) || o.severity); setAudit(await api.audit(o.id)) }
    } catch { toast('Could not undo. Try again.', { tone: 'bad' }); setBack(b) } finally { setBusy(false) }
  }
  const undoRef = useRef(undo)
  undoRef.current = undo
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.repeat || busy || e.metaKey || e.ctrlKey || e.altKey || useUi.getState().palette || (e.target as HTMLElement).closest('input,textarea,select,[role=dialog]')) return
      if (e.key === 'a') decide('accepted'); else if (e.key === 'r') decide('rejected'); else if (e.key === 'u') undo()
    }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  })
  const toggle = (p: Exclude<Panel, null>) => setPanel(v => v === p ? null : p)
  const has = (v: unknown) => v !== undefined && v !== null && v !== ''

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* what was found */}
      <header className="shrink-0 border-b border-rule bg-sheet px-5 pb-3 pt-4">
        <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
          <div className="min-w-0 flex-[1_1_420px]">
            <div className="flex items-center gap-2.5 text-[12.5px] text-ink-3">
              <SevBadge s={o.severity_final} />
              {o.severity !== o.severity_final && <span>machine: {o.severity}</span>}
              <span className="font-mono text-ink-2">{o.rule_id}</span>
              {o.ch_from !== null && <button onClick={onTwin} title="Show this place on the twin" className="ch inline-flex shrink-0 items-center gap-0.5 text-ink hover:text-reg"><MapPin size={12} />{fmtRange(o.ch_from, o.ch_to)}</button>}
              <span className="num">{Math.round(o.confidence * 100)}% sure</span>
              <GroundingDots g={o.grounding} labels />
              {o.status === 'pending_review' && <span className="rounded-full bg-saf/15 px-2 py-0.5 text-[11px] font-semibold text-major-ink">Machine-generated · pending officer review</span>}
            </div>
            <h2 className="mt-1.5 text-[21px] font-semibold leading-tight tracking-[-0.025em] text-ink">{o.title}</h2>
            <p className="mt-1 line-clamp-2 max-w-[90ch] text-[13px] text-ink-2" title={o.observation}>{o.observation}</p>
          </div>
          {(has(o.extracted) || has(o.expected)) && <dl className="flex shrink-0 gap-6 pt-0.5">
            {has(o.extracted) && <div className="max-w-[200px]"><dt className="text-[12px] text-ink-3"><T>In the DPR</T></dt><dd className={`num mt-0.5 line-clamp-2 font-semibold leading-tight tracking-[-0.03em] text-crit ${val(o.extracted).length > 10 ? 'text-[15px]' : 'text-[26px]'}`} title={val(o.extracted)}>{val(o.extracted)}</dd></div>}
            {has(o.expected) && <div className="max-w-[200px]"><dt className="text-[12px] text-ink-3"><T>Required</T></dt><dd className={`num mt-0.5 line-clamp-2 font-semibold leading-tight tracking-[-0.03em] text-ink ${val(o.expected).length > 10 ? 'text-[15px]' : 'text-[26px]'}`} title={val(o.expected)}>{val(o.expected)}</dd></div>}
          </dl>}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center">
          <div className="flex shrink-0 items-center gap-1.5">
            <button className={`btn btn-sm ${panel === 'details' ? '!border-reg/40 !bg-reg-wash' : ''}`} onClick={() => toggle('details')} aria-pressed={panel === 'details'}><Info size={13} /><T>Details</T></button>
            <button className={`btn btn-sm ${panel === 'memo' ? '!border-reg/40 !bg-reg-wash' : ''}`} onClick={() => toggle('memo')} aria-pressed={panel === 'memo'}><FileText size={13} /><T>Memo text</T></button>
            <button className={`btn btn-sm ${panel === 'record' ? '!border-reg/40 !bg-reg-wash' : ''}`} onClick={() => toggle('record')} aria-pressed={panel === 'record'}>
              <History size={13} />Record{audit.length > 0 && <span className="num text-ink-4">{audit.length}</span>}</button>
            <span className="mx-0.5 h-5 w-px bg-rule" />
            <button className="btn btn-sm" onClick={() => nav(`/advisor?obs=${o.id}`)}><Scale size={13} /><T>Compare options</T></button>
            <button className="btn btn-primary btn-sm" disabled={!fix?.story} onClick={() => nav(`/story/${o.id}`)}
              title={fix?.story ? 'Watch the change on the twin' : fix ? 'This finding is about the documents, not a place on the road' : 'Working out a fix…'}><Play size={13} /><T>Play on twin</T></button>
          </div>
        </div>
      </header>

      {/* the source document, as wide as the screen allows */}
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0 flex flex-col"><EvidenceViewer items={o.evidence} obsId={o.id} /></div>

        <AnimatePresence>
          {panel && (
            <motion.aside key="panel" role="dialog" aria-label={panel === 'details' ? 'Finding details' : panel === 'memo' ? 'Memo text' : 'Test-check record'}
              className="absolute inset-y-0 right-0 z-40 flex w-[min(400px,90%)] flex-col border-l border-rule bg-sheet shadow-[-12px_0_36px_rgba(24,33,45,0.16)]"
              initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
              <div className="flex shrink-0 items-center gap-1 border-b border-rule px-2">
                {([['details', 'Details'], ['memo', 'Memo text'], ['record', 'Test-check record']] as const).map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={panel === k} onClick={() => setPanel(k)}
                    className={`relative px-2.5 py-2.5 text-[12px] transition-colors ${panel === k ? 'font-semibold text-ink' : 'text-ink-3 hover:text-ink'}`}>
                    {l}{panel === k && <motion.span layoutId="obs-panel-tab" className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-reg" />}
                  </button>
                ))}
                <button className="btn btn-ghost btn-sm ml-auto" onClick={() => setPanel(null)} aria-label="Close"><X size={15} /></button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
                {panel === 'details' ? <Details o={o} fix={fix} onTwin={onTwin} /> : panel === 'memo' ? <MemoText key={o.id} o={o} /> : <Record o={o} audit={audit} />}
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* the stamp lands on the document when a decision is recorded */}
        <AnimatePresence>
          {flash && o.review && o.status !== 'pending_review' && (
            <motion.div key="stamp" className="pointer-events-none absolute right-10 top-24 z-50" exit={{ opacity: 0, transition: { duration: 0.5 } }}>
              <Stamp review={o.review} serial={`${useStore.getState().corridorId.toUpperCase()}/${o.id.slice(4)}`} animate />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* the decision, always in reach */}
      <footer className="flex shrink-0 items-center gap-2 border-t border-rule bg-sheet-2 py-2 pl-4 pr-[62px]">
        {o.status === 'pending_review'
          ? <span className="hidden shrink-0 items-center gap-1 text-[11.5px] text-ink-3 2xl:flex"><Bot size={13} /><T>Awaiting test-check</T></span>
          : <button className="shrink-0 text-[11.5px] font-semibold text-stamp hover:underline" onClick={() => setPanel('record')}>{o.status === 'rejected' ? 'Not accepted' : o.status === 'modified' ? 'Modified' : 'Accepted'} · {o.review?.officer}</button>}
        <input className="field h-8 min-w-0 flex-1 text-[12.5px]" placeholder="Officer remark (optional), kept in the record" value={comment} onChange={e => setComment(e.target.value)} aria-label="Officer remark" />
        <select aria-label="Severity" className="field h-8 w-[100px]" value={sev} onChange={e => setSev(e.target.value as Severity)}>{SEVERITIES.map(s => <option key={s}>{s}</option>)}</select>
        <button className="btn btn-stamp btn-sm" disabled={busy} onClick={() => decide('accepted')}><Check size={13} /><T>Accept</T> <kbd className="font-mono text-[10.5px] opacity-70">A</kbd></button>
        <button className="btn btn-sm" disabled={busy || sev === o.severity_final && !comment} onClick={() => decide('modified')} title="Accept with a changed severity or remark"><PencilLine size={13} /><T>Modify</T></button>
        <button className="btn btn-sm" disabled={busy} onClick={() => decide('rejected')}><X size={13} /><T>Reject</T> <kbd className="font-mono text-[10.5px] opacity-70">R</kbd></button>
        {o.status !== 'pending_review' && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => decide('pending_review')} title="Reopen for test-check"><RotateCcw size={12} /><T>Reopen</T></button>}
      </footer>
    </div>
  )
}

function Details({ o, fix, onTwin }: { o: Observation; fix: Fix | null; onTwin: () => void }) {
  const nav = useNavigate()
  const req = o.requirement
  const rec = fix?.options.find(x => x.recommended)
  const facts: [string, ReactNode][] = [
    ['Rule', <><span className="font-mono">{o.rule_id}</span> · {o.rule_title}</>],
    ['Area', o.area_label],
    ...(o.ch_from !== null ? [['Chainage', <button key="ch" className="ch inline-flex items-center gap-0.5 hover:text-reg" onClick={onTwin}><MapPin size={11} />{fmtRange(o.ch_from, o.ch_to)}</button>] as [string, ReactNode]] : []),
    ...(o.extracted !== undefined && o.extracted !== null ? [['In the DPR', <b key="found" className="num text-crit">{val(o.extracted)}</b>] as [string, ReactNode]] : []),
    ...(o.expected !== undefined && o.expected !== null ? [['Required', <b key="req" className="num">{val(o.expected)}</b>] as [string, ReactNode]] : []),
    ['Severity', o.severity !== o.severity_final ? `${o.severity_final} (machine: ${o.severity})` : o.severity_final],
    ['Confidence', <span key="conf" className="num">{Math.round(o.confidence * 100)}%</span>],
    ['Evidence', `${o.evidence.length} item${o.evidence.length === 1 ? '' : 's'}`],
  ]
  return (
    <div className="space-y-4">
      <div>
        <div className="text-[11.5px] font-semibold text-ink-3"><T>What was found</T></div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{o.observation}</p>
      </div>
      <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-1.5 text-[12px]">
        {facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-3">{k}</dt><dd className="text-ink">{v}</dd></div>)}
      </dl>
      {o.severity_why && <div className="rounded-xl border border-rule p-3" style={{ background: 'linear-gradient(135deg, color-mix(in srgb, #7b4dff 7%, transparent), transparent 60%)' }}>
        <div className="text-[11.5px] font-semibold text-ink-3"><T>Why this severity</T></div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2"><b className="text-ink">{o.severity_why.severity}</b>: {o.severity_why.meaning}.</p>
        {o.severity_why.margin && <p className="num mt-1 text-[12px] text-ink-2">Found {o.severity_why.margin.found}, required {o.severity_why.margin.required}: {o.severity_why.margin.difference > 0 ? '+' : ''}{o.severity_why.margin.difference} ({o.severity_why.margin.percent > 0 ? '+' : ''}{o.severity_why.margin.percent}%).</p>}
        <p className="mt-1 text-[11.5px] text-ink-3">Set by {o.severity_why.set_by}. The officer may change it.</p>
      </div>}
      {o.grounding && <div>
        <div className="mb-1.5 flex items-center gap-2 text-[11.5px] font-semibold text-ink-3"><T>Evidence points</T><GroundingDots g={o.grounding} labels /></div>
        <GroundingList g={o.grounding} />
      </div>}
      <div className="rounded-xl border border-rule bg-sheet-2 p-3">
        {fix ? <>
          <div className="flex items-start gap-2">
            <Wrench size={14} className="mt-[2px] shrink-0 text-reg" />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold leading-snug text-ink">{fix.title}</div>
              {rec && <div className="mt-0.5 text-[11.5px] text-ink-3">Suggested: {rec.label}{rec.cost_cr > 0 ? ` · ₹${rec.cost_cr.toFixed(2)} Cr` : ''}</div>}
            </div>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button className="btn btn-sm justify-center" onClick={() => nav(`/advisor?obs=${o.id}`)}><Scale size={13} /><T>Compare options</T></button>
            <button className="btn btn-primary btn-sm justify-center" disabled={!fix.story} onClick={() => nav(`/story/${o.id}`)}><Play size={13} /><T>Play on twin</T></button>
          </div>
        </> : <div className="text-[12px] text-ink-3">Working out a fix…</div>}
      </div>
      <div>
        <div className="text-[11.5px] font-semibold text-ink-3"><T>Requirement</T></div>
        <div className="mt-1 text-[12.5px] font-semibold text-ink">{req.code} · {req.clause} — {req.title}</div>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{req.text}</p>
      </div>
      <div>
        <div className="text-[11.5px] font-semibold text-ink-3"><T>Compliance action the rule asks for</T></div>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{o.action}</p>
      </div>
    </div>
  )
}

function Record({ o, audit }: { o: Observation; audit: any[] }) {
  return (
    <>
      {o.review && o.status !== 'pending_review' && (
        <div className="flex justify-center pb-4 pt-1"><Stamp review={o.review} serial={`${useStore.getState().corridorId.toUpperCase()}/${o.id.slice(4)}`} animate={false} /></div>
      )}
      <ol className="space-y-2 text-[12px]">
        {audit.map(a => { const d = JSON.parse(a.detail || '{}'); return (
          <li key={a.id} className="flex gap-2"><span className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-stamp" />
            <span className="text-ink-2"><span className="font-semibold">{a.officer}</span> marked <span className="font-semibold">{a.action.replace('_', ' ')}</span>{d.severity ? ` (${d.severity})` : ''}{d.comment ? ` — “${d.comment}”` : ''} <span className="text-ink-3">· {ago(a.ts)}</span></span></li>) })}
        <li className="flex gap-2"><span className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-ink-4" /><span className="text-ink-3">Generated by rule {o.rule_id} from {o.evidence.length} evidence item{o.evidence.length === 1 ? '' : 's'}</span></li>
      </ol>
    </>
  )
}
