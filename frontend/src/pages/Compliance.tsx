import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { Download, Upload, ArrowRight, RotateCcw, CheckCheck, Send, MessageSquareReply, Lock } from 'lucide-react'
import { api, type CompBoard, type CompItem } from '@/lib/api'
import { useStore } from '@/lib/store'
import { SevGlyph } from '@/components/Severity'
import { fmtRange } from '@/lib/fmt'
import { toast } from '@/components/Toasts'
import { stagger } from '@/lib/motion'

const COLS: { key: string; label: string; icon: typeof Send; hint: string }[] = [
  { key: 'raised', label: 'Raised', icon: ArrowRight, hint: 'Accepted by the officer, not yet sent' },
  { key: 'sent', label: 'With the consultant', icon: Send, hint: 'Waiting for a reply' },
  { key: 'replied', label: 'Reply received', icon: MessageSquareReply, hint: 'Officer to check the reply' },
  { key: 'verified', label: 'Verified', icon: CheckCheck, hint: 'Reply checked, ready to close' },
  { key: 'closed', label: 'Closed', icon: Lock, hint: 'Complied with' },
]
const VERB: Record<string, string> = { sent: 'Send to consultant', replied: 'Record reply', verified: 'Verify reply', closed: 'Close', reopened: 'Re-open' }

export default function Compliance() {
  const { corridorId, uploadId } = useStore()
  const [b, setB] = useState<CompBoard | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const load = () => api.compliance().then(setB).catch(e => setErr(String(e)))
  useEffect(() => { load() }, [corridorId, uploadId])

  const cols = useMemo(() => COLS.map(c => ({ ...c, items: (b?.items ?? []).filter(i => c.key === 'sent' ? i.stage === 'sent' || i.stage === 'reopened' : i.stage === c.key) })), [b])
  const item = b?.items.find(i => i.id === sel) ?? null
  const old = (b?.items ?? []).filter(i => i.stage !== 'closed' && i.age_days >= 14).length
  const total = b?.items.length ?? 0

  async function move(i: CompItem, stage: string, reply = '', note = '') {
    try { await api.moveCompliance(i.id, { stage, reply, note }); toast(`${i.id}: ${VERB[stage] ?? stage}`, { tone: 'ok' }); load() }
    catch (e) { toast(String(e), { tone: 'bad' }) }
  }
  async function upload(f: File) {
    try { const r = await api.importReplies(f); toast(`${r.replied.length} replies recorded${r.skipped.length ? `, ${r.skipped.length} rows skipped` : ''}`, { tone: 'ok' }); load() }
    catch (e) { toast(String(e), { tone: 'bad' }) }
  }

  if (err) return <div className="p-8 text-[13px] text-crit">{err}</div>
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* figures and actions */}
      <div className="shrink-0 border-b border-rule bg-sheet px-6 pb-4 pt-5">
        <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
          <div className="min-w-[280px] flex-1">
            <div className="label">Compliance loop</div>
            <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-[-0.03em] text-ink">
              {b ? <>{b.open} points open, {b.closed} closed</> : 'Loading…'}
            </h1>
            <p className="mt-1 max-w-[80ch] text-[13px] text-ink-2">Every finding the officer accepted, from the memo to the consultant's reply to closure. Each move is written to the audit record. Findings not accepted never enter here.</p>
          </div>
          <dl className="flex gap-8">
            {[['Accepted', total], ['Open over 14 days', old], ['Re-opened', b?.items.filter(i => i.rounds > 0).length ?? 0]].map(([k, v]) => (
              <div key={k as string}><dt className="label">{k}</dt><dd className={`num mt-1 text-[26px] font-semibold leading-none ${k === 'Open over 14 days' && (v as number) > 0 ? 'text-crit' : 'text-ink'}`}>{v}</dd></div>
            ))}
          </dl>
          <div className="flex gap-2">
            <a className="btn" href={`/api/compliance/sheet.xlsx?cid=${uploadId ?? corridorId}`} download><Download size={15} />Reply sheet</a>
            <button className="btn btn-primary" onClick={() => file.current?.click()}><Upload size={15} />Import replies</button>
            <input ref={file} type="file" accept=".xlsx" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = '' }} />
          </div>
        </div>
        {/* the loop as one bar */}
        {total > 0 && <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-rule">
          {cols.map((c, k) => c.items.length > 0 && <div key={c.key} title={`${c.label}: ${c.items.length}`} style={{ width: `${c.items.length / total * 100}%`, background: ['#a39b8f', '#f2b705', '#c99a2e', '#3f7d5c', '#0b6b3a'][k] }} />)}
        </div>}
      </div>

      {total === 0 && b ? <Empty /> : (
        <div className="grid min-h-0 flex-1 grid-cols-[repeat(5,minmax(220px,1fr))_minmax(320px,380px)] overflow-x-auto">
          {cols.map(c => (
            <section key={c.key} className="flex min-h-0 flex-col border-r border-rule">
              <header className="flex shrink-0 items-center gap-2 border-b border-rule bg-sheet-2 px-3 py-2.5">
                <c.icon size={15} className="text-ink-3" />
                <div className="min-w-0 flex-1"><div className="text-[13px] font-semibold text-ink">{c.label}</div><div className="truncate text-[11px] text-ink-3">{c.hint}</div></div>
                <span className="num rounded-md bg-sheet px-1.5 text-[12px] font-semibold text-ink-2">{c.items.length}</span>
              </header>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2 pb-24">
                {c.items.map((i, k) => (
                  <motion.button key={i.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: stagger(k) }}
                    onClick={() => setSel(i.id)}
                    className={`block w-full rounded-lg border bg-sheet p-2.5 text-left transition-colors ${sel === i.id ? 'border-ink shadow-[0_0_0_1px_var(--color-ink)]' : 'border-rule hover:border-ink-4'}`}>
                    <div className="flex items-center gap-1.5 text-[11px] text-ink-3"><SevGlyph s={i.severity} size={9} /><span className="font-mono">{i.id}</span>
                      {i.rounds > 0 && <span className="rounded bg-crit-tint px-1 font-semibold text-crit">round {i.rounds + 1}</span>}
                      <span className={`num ml-auto ${i.age_days >= 14 && i.stage !== 'closed' ? 'font-semibold text-crit' : ''}`}>{i.age_days < 1 ? 'today' : `${Math.floor(i.age_days)} d`}</span></div>
                    <div className="mt-1 line-clamp-3 text-[12.5px] font-medium leading-snug text-ink">{i.title}</div>
                    {i.ch_from !== null && <div className="ch mt-1 text-[11px] text-ink-3">{fmtRange(i.ch_from, i.ch_to)}</div>}
                  </motion.button>
                ))}
                {c.items.length === 0 && <div className="rounded-lg border border-dashed border-rule px-3 py-6 text-center text-[12px] text-ink-4">Nothing here</div>}
              </div>
            </section>
          ))}
          <Detail i={item} onMove={move} />
        </div>
      )}
    </div>
  )
}

function Detail({ i, onMove }: { i: CompItem | null; onMove: (i: CompItem, stage: string, reply?: string, note?: string) => void }) {
  const [reply, setReply] = useState('')
  const [note, setNote] = useState('')
  useEffect(() => { setReply(''); setNote('') }, [i?.id])
  if (!i) return <aside className="grid place-items-center bg-sheet-2 p-6 text-center text-[12.5px] text-ink-3">Pick a card to see the point, the reply and the next step.</aside>
  return (
    <aside className="flex min-h-0 flex-col overflow-y-auto bg-sheet p-4 pb-24">
      <div className="label">{i.stage_label}</div>
      <h2 className="mt-1 text-[17px] font-semibold leading-snug text-ink">{i.title}</h2>
      <div className="mt-1 flex items-center gap-2 text-[12px] text-ink-3"><SevGlyph s={i.severity} size={10} />{i.severity}<span className="font-mono">{i.rule_id}</span>
        <Link to={`/observations?obs=${i.id}`} className="ml-auto font-semibold">Evidence</Link></div>
      <div className="lane my-3" />
      <div className="label">Action asked of the consultant</div>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{i.action}</p>
      {i.reply && <><div className="label mt-3">Consultant's reply</div><blockquote className="mt-1 border-l-2 border-saf bg-sheet-2 px-3 py-2 text-[12.5px] text-ink">{i.reply}</blockquote></>}
      {i.note && <><div className="label mt-3">Note</div><p className="mt-1 text-[12.5px] text-ink-2">{i.note}</p></>}
      <div className="mt-auto space-y-2 pt-4">
        {i.next.includes('replied') && <textarea className="field min-h-[80px] w-full !py-2" placeholder="Consultant's reply, as received" value={reply} onChange={e => setReply(e.target.value)} />}
        {(i.next.includes('reopened') || i.next.includes('verified')) && <input className="field w-full" placeholder="Officer's note (optional)" value={note} onChange={e => setNote(e.target.value)} />}
        <div className="flex flex-wrap gap-2">
          {i.next.filter(s => s !== 'reopened').map(s => (
            <button key={s} className="btn btn-primary flex-1 justify-center" disabled={s === 'replied' && !reply.trim()} onClick={() => onMove(i, s, reply, note)}>{VERB[s]}</button>
          ))}
          {i.next.includes('reopened') && <button className="btn flex-1 justify-center" onClick={() => onMove(i, 'reopened', '', note)}><RotateCcw size={14} />Re-open</button>}
        </div>
      </div>
    </aside>
  )
}

/** nothing accepted yet: show the loop itself and the findings waiting for the officer */
function Empty() {
  const { review } = useStore()
  const waiting = (review?.observations ?? []).filter(o => o.status === 'pending_review' && (o.severity_final === 'Critical' || o.severity_final === 'Major')).slice(0, 12)
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-24 pt-6">
      <div className="label">How a point is closed</div>
      <ol className="mt-3 grid grid-cols-5 border-y border-rule">
        {COLS.map((c, i) => (
          <li key={c.key} className={`bg-sheet p-4 ${i ? 'border-l border-dashed border-rule-2' : ''}`}>
            <div className="flex items-center gap-2"><span className="kmstone"><span>{i + 1}</span><span>{c.key}</span></span><c.icon size={16} className="text-ink-3" /></div>
            <div className="mt-2 text-[14px] font-semibold text-ink">{c.label}</div>
            <p className="mt-1 text-[12px] text-ink-3">{c.hint}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[12.5px] text-ink-3">A reply that does not satisfy the officer re-opens the point and sends it back; the card then shows which round it is on.</p>
      <div className="mt-8 flex items-baseline justify-between">
        <div><div className="label">Waiting for the officer</div><h2 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">Critical and Major findings not yet decided</h2></div>
        <Link to="/observations?sev=Critical" className="btn btn-primary">Decide in the register</Link>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {waiting.map(o => (
          <Link key={o.id} to={`/observations?obs=${o.id}`} className="rounded-lg border border-rule bg-sheet p-3 no-underline hover:border-ink-4">
            <div className="flex items-center gap-1.5 text-[11px] text-ink-3"><SevGlyph s={o.severity_final} size={9} />{o.severity_final}<span className="font-mono">{o.rule_id}</span></div>
            <div className="mt-1 line-clamp-2 text-[13px] font-medium text-ink">{o.title}</div>
          </Link>
        ))}
        {waiting.length === 0 && <p className="text-[13px] text-ink-3">No Critical or Major finding is waiting.</p>}
      </div>
    </div>
  )
}
