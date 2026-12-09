import { T } from './Common'
import { useEffect, useRef, useState } from 'react'
import { Bot, Check, Copy, Loader2, PenLine } from 'lucide-react'
import { api, type Draft, type Observation } from '@/lib/api'

/** a finding as it would read in a memo: worded by the local model when its draft passes the check, else by the rule */
export function MemoText({ o }: { o: Observation }) {
  const [d, setD] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const dead = useRef(false)
  useEffect(() => {
    dead.current = false
    api.draft(o.id).then(x => { if (!dead.current) setD(x) }).catch(() => { if (!dead.current) setErr('The memo text could not be loaded.') })
    return () => { dead.current = true }
  }, [o.id])
  useEffect(() => { if (!copied) return; const t = window.setTimeout(() => setCopied(false), 1800); return () => window.clearTimeout(t) }, [copied])

  const write = async () => {
    setBusy(true); setErr('')
    try { const x = await api.writeDraft(o.id); if (!dead.current) setD(x) }
    catch { if (!dead.current) setErr('The local model did not answer. Try again.') }
    finally { if (!dead.current) setBusy(false) }
  }
  const copy = () => { if (d) navigator.clipboard.writeText(`${d.observation}\n\n${d.action}`).then(() => setCopied(true), () => setErr('Copying was blocked by the browser.')) }

  if (!d) return <div className="text-[12px] text-ink-3">{err || 'Loading…'}</div>
  const decided = o.status !== 'pending_review'
  const fromModel = d.source === 'model'
  const unique = d.checked.filter((c, i) => d.checked.findIndex(x => x.text === c.text) === i)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-full border border-rule bg-sheet-2 px-2 py-0.5 text-ink-2"><Bot size={11} />
          Machine-generated · {decided ? (o.status === 'rejected' ? 'Not accepted by officer' : 'Accepted by officer') : 'Pending officer review'}</span>
        {fromModel && <span className="inline-flex items-center gap-1 rounded-full border border-ok/40 px-2 py-0.5 font-semibold text-ok"><Check size={11} />every figure verified against source</span>}
      </div>

      <div className="rounded-xl border border-rule bg-sheet-2 p-3.5">
        <div className="text-[11.5px] font-semibold text-ink-3"><T>Observation</T></div>
        <p className="mt-1 text-[13px] leading-relaxed text-ink">{d.observation}</p>
        <div className="mt-3 text-[11.5px] font-semibold text-ink-3">Action{fromModel && d.parts.action === 'rule' && <span className="font-normal"> · in the rule's own words</span>}</div>
        <p className="mt-1 text-[13px] leading-relaxed text-ink">{d.action}</p>
      </div>

      <div className="flex gap-2">
        <button className="btn btn-primary btn-sm" disabled={busy || !d.llm.ready} onClick={write}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : <PenLine size={13} />}{busy ? 'Writing…' : d.model ? 'Write again' : 'Write with local model'}</button>
        <button className="btn btn-sm" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <div aria-live="polite" className="space-y-3 text-[12px] leading-relaxed text-ink-3">
        {err && <p className="text-crit">{err}</p>}
        {!d.llm.ready && <p>{d.llm.reason}{d.llm.command && <> Run <code className="rounded bg-sheet-2 px-1 font-mono text-[11.5px] text-ink">{d.llm.command}</code>, then reopen this panel.</>} Until then, the rule's own wording is used.</p>}
        {fromModel
          ? <p>Worded by {d.model} on this machine. The check compares figures and references with the finding; it cannot judge every sentence, so read it before you use it.</p>
          : <p>{d.model ? `${d.model} wrote a draft, but it failed the check, so this is the rule's own wording.` : 'This is the rule\'s own wording.'}</p>}
        {!fromModel && d.problems.length > 0 && (
          <div>
            <div className="text-[11.5px] font-semibold">Why the draft was not used</div>
            <ul className="mt-1 space-y-0.5">{d.problems.slice(0, 5).map((p, i) => <li key={i}>{p.text && <b className="text-ink">“{p.text}”</b>} {p.why}</li>)}</ul>
            {d.rejected && <details className="mt-1.5"><summary className="cursor-pointer hover:text-ink">Show the draft</summary><p className="mt-1 border-l-2 border-rule pl-2">{d.rejected.observation} {d.rejected.action}</p></details>}
          </div>
        )}
        {fromModel && unique.length > 0 && (
          <details><summary className="cursor-pointer hover:text-ink">{unique.length} figures and references checked</summary>
            <ul className="mt-1.5 flex flex-wrap gap-1">{unique.map(c => <li key={c.text} title={c.kind} className="num rounded border border-rule px-1.5 py-px text-[11px] text-ink-2">{c.text}</li>)}</ul>
          </details>
        )}
      </div>
    </div>
  )
}
