import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useMatch } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowUp, BookOpen, Lightbulb, MapPin, MessageCircle, RotateCcw, Square, X } from 'lucide-react'
import { api } from '@/lib/api'
import { useStore } from '@/lib/store'

/**
 * PRAMAAN Sahayak: a question box for the whole app, in English, Hindi or Hinglish.
 * Answers come from a local model (Ollama) grounded on the live twin, the DPR review, the advisor and a curated
 * NHAI / IRC knowledge base. Nothing leaves this machine.
 */

type Lang = 'auto' | 'en' | 'hinglish' | 'hi'
interface Source { type: string; label: string; cid?: string; pid?: string | null }
interface Msg { role: 'user' | 'assistant'; content: string; sources?: Source[]; lang?: string; note?: string; check?: string; unsure?: boolean; pending?: boolean }

const EASE = [0.16, 1, 0.3, 1] as const
const LANGS: { k: Lang; label: string }[] = [{ k: 'auto', label: 'Auto' }, { k: 'en', label: 'English' }, { k: 'hinglish', label: 'Hinglish' }, { k: 'hi', label: 'हिन्दी' }]

const SUGGEST: Record<Exclude<Lang, 'auto'>, { part: string[]; corridor: string[]; general: string[] }> = {
  en: {
    part: ['What is the status of this part and when will it finish?', 'Why is work stopped here?', 'Which binder and base should this stretch use?'],
    corridor: ['Which parts of this corridor have open issues?', 'When will this corridor be complete?', 'Which parts are running late?'],
    general: ['Which highways have work stopped right now?', 'What does IRC:37 say about design traffic?', 'What are the biggest findings in the DPR review?', 'When should microsurfacing be used?'],
  },
  hinglish: {
    part: ['Is part ka status kya hai, kab tak complete hoga?', 'Yahan kaam kyun ruka hua hai?', 'Is stretch ke liye kaunsa bitumen sahi rahega?'],
    corridor: ['Is corridor pe kitne issues open hain?', 'Ye highway kab tak complete hogi?', 'Kaunse parts delay chal rahe hain?'],
    general: ['Abhi kaunsi highways pe kaam ruka hua hai?', 'DPR review mein sabse bade issues kya hain?', 'Black cotton soil pe road kaise banate hain?', 'VG-40 aur PMB mein kya fark hai?'],
  },
  hi: {
    part: ['इस हिस्से की स्थिति क्या है और यह कब पूरा होगा?', 'यहाँ काम क्यों रुका है?', 'इस खंड के लिए कौन सी सामग्री सही रहेगी?'],
    corridor: ['इस कॉरिडोर पर कितनी समस्याएँ खुली हैं?', 'यह राजमार्ग कब पूरा होगा?', 'कौन से हिस्से देरी से चल रहे हैं?'],
    general: ['अभी किन राजमार्गों पर काम रुका है?', 'डीपीआर समीक्षा की मुख्य कमियाँ क्या हैं?', 'IRC:37 क्या कहता है?', 'माइक्रोसर्फेसिंग कब करें?'],
  },
}

const KEY = 'pramaan.sahayak.v1'

export function Sahayak() {
  const [open, setOpen] = useState(false)
  const [lang, setLang] = useState<Lang>('auto')
  const [msgs, setMsgs] = useState<Msg[]>(() => { try { return JSON.parse(sessionStorage.getItem(KEY) || '[]') } catch { return [] } })
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [health, setHealth] = useState<{ llm: boolean; model: string } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  // what the user is looking at: a part, a corridor, or nothing in particular
  const loc = useLocation()
  const partM = useMatch('/part/:cid/:pid')
  const corridorId = useStore(s => s.corridorId)
  const corridors = useStore(s => s.corridors)
  const onCorridor = /^\/(progress|corridors)/.test(loc.pathname)
  const advQ = loc.pathname === '/advisor' ? new URLSearchParams(loc.search) : null
  const ctx = useMemo((): { cid?: string; pid?: string } => {
    if (partM) return { cid: partM.params.cid, pid: partM.params.pid }
    if (advQ?.get('cid')) return { cid: advQ.get('cid')!, pid: advQ.get('part') ?? undefined }
    if (onCorridor) return { cid: corridorId }
    return {}
  }, [partM?.params.cid, partM?.params.pid, onCorridor, corridorId, loc.search]) // eslint-disable-line react-hooks/exhaustive-deps
  const ctxLabel = ctx.pid ? `${ctx.pid} on ${corridors.find(c => c.id === ctx.cid)?.ref ?? ctx.cid?.toUpperCase()}` : ctx.cid ? corridors.find(c => c.id === ctx.cid)?.ref ?? ctx.cid.toUpperCase() : null

  useEffect(() => { sessionStorage.setItem(KEY, JSON.stringify(msgs.filter(m => !m.pending).slice(-30))) }, [msgs])
  useEffect(() => { if (open) { api.chatHealth().then(setHealth).catch(() => setHealth({ llm: false, model: '' })); setTimeout(() => input.current?.focus(), 120) } }, [open])
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: busy ? 'auto' : 'smooth' }) }, [msgs, busy])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && open) setOpen(false) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open])

  async function ask(q: string) {
    q = q.trim()
    if (!q || busy) return
    setText('')
    const history: Msg[] = [...msgs.filter(m => !m.pending), { role: 'user', content: q }]
    setMsgs([...history, { role: 'assistant', content: '', pending: true }])
    setBusy(true)
    const ac = new AbortController()
    abort.current = ac
    const patch = (f: (m: Msg) => Msg) => setMsgs(ms => ms.map((m, i) => (i === ms.length - 1 ? f(m) : m)))
    try {
      const r = await fetch('/api/chat', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: ac.signal,
        body: JSON.stringify({ messages: history.slice(-8).map(m => ({ role: m.role, content: m.content })), context: { ...ctx, ...(lang !== 'auto' ? { lang } : {}) } }),
      })
      if (!r.ok || !r.body) throw new Error(`${r.status}`)
      const rd = r.body.getReader(), dec = new TextDecoder()
      let buf = ''
      for (;;) {
        const { value, done } = await rd.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        let nl: number
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1)
          if (!line) continue
          const ev = JSON.parse(line)
          if (ev.type === 'meta') patch(m => ({ ...m, sources: ev.sources, lang: ev.lang }))
          else if (ev.type === 'token') patch(m => ({ ...m, content: m.content + ev.t }))
          else if (ev.type === 'note') patch(m => ({ ...m, note: ev.t }))
          else if (ev.type === 'check') patch(m => ({ ...m, check: ev.t, unsure: ev.missing.length > 0 }))
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') patch(m => ({ ...m, content: m.content || 'Could not reach the PRAMAAN server. Is the backend running?', note: String(e) }))
    } finally {
      patch(m => ({ ...m, pending: false, content: m.content || '(stopped)' }))
      setBusy(false)
      abort.current = null
    }
  }

  const sugLang: Exclude<Lang, 'auto'> = lang === 'auto' ? 'en' : lang
  const sug = ctx.pid ? SUGGEST[sugLang].part : ctx.cid ? SUGGEST[sugLang].corridor : SUGGEST[sugLang].general

  // pages with a pinned action bar at the bottom right get the compact button
  const compact = /^\/(app|safety|ask|land|consultants|workload|progress|review|corridors|observations|twins|brief|revisions)/.test(loc.pathname)

  return (
    <>
      <AnimatePresence>
        {!open && (
          <motion.button key="fab" initial={{ opacity: 0, scale: 0.9, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 8 }} transition={{ duration: 0.25, ease: EASE }}
            onClick={() => setOpen(true)} aria-label="Ask PRAMAAN Sahayak" title="Ask Sahayak"
            className={`print:hidden fixed z-40 flex h-11 items-center gap-2 rounded-full bg-reg text-[13.5px] font-semibold text-white shadow-[0_6px_20px_#0b6b3a40] transition-colors hover:bg-reg-2 ${compact ? 'bottom-4 right-3 w-11 justify-center' : 'bottom-5 right-5 pl-3.5 pr-4'}`}>
            <MessageCircle size={17} />{!compact && ' Ask Sahayak'}
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <motion.div key="panel" role="dialog" aria-label="PRAMAAN Sahayak" initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.28, ease: EASE }} style={{ transformOrigin: 'bottom right' }}
            className="fixed bottom-4 right-4 z-50 flex h-[min(640px,calc(100vh-96px))] w-[min(420px,calc(100vw-32px))] flex-col overflow-hidden rounded-[14px] border border-rule bg-sheet shadow-[0_18px_50px_#18212d2e]">
            <header className="flex items-start gap-3 border-b border-rule px-4 pb-2.5 pt-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">PRAMAAN Sahayak
                  <span className={`h-[7px] w-[7px] rounded-full ${health == null ? 'bg-rule-2' : health.llm ? 'bg-ok' : 'bg-major'}`} title={health?.llm ? `Local model ${health.model} ready` : 'Local model offline: answers come straight from the data'} />
                </div>
                <div className="text-[11.5px] text-ink-3">{health == null ? 'Connecting…' : health.llm ? `Runs on this computer (${health.model}). Nothing is sent out.` : 'Model offline: answering from the data directly.'}</div>
              </div>
              {msgs.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => { abort.current?.abort(); setMsgs([]) }} title="New conversation"><RotateCcw size={13} /></button>}
              <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="Close"><X size={15} /></button>
            </header>
            <div className="flex items-center gap-1 border-b border-rule bg-sheet-2 px-3 py-1.5">
              {LANGS.map(l => (
                <button key={l.k} onClick={() => setLang(l.k)} aria-pressed={lang === l.k}
                  className={`rounded-full px-2.5 py-[3px] text-[11.5px] font-semibold transition-colors ${lang === l.k ? 'bg-sheet text-ink shadow-[0_0_0_1px_var(--color-rule)]' : 'text-ink-3 hover:text-ink'}`}>{l.label}</button>
              ))}
              {ctxLabel && <span className="ml-auto flex min-w-0 items-center gap-1 truncate text-[11px] text-ink-3"><MapPin size={11} />{ctxLabel}</span>}
            </div>

            <div ref={list} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {msgs.length === 0 && (
                <div className="pt-2">
                  <p className="text-[13px] leading-relaxed text-ink-2">Ask about any highway, part, issue, finish date, DPR finding, material or IRC clause. English, हिन्दी or Hinglish all work.</p>
                  <div className="mt-3 space-y-1.5">
                    {sug.map((s, i) => (
                      <motion.button key={s} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.04, duration: 0.25, ease: EASE }}
                        onClick={() => ask(s)} className="block w-full rounded-[9px] border border-rule bg-sheet px-3 py-2 text-left text-[12.5px] text-ink-2 transition-colors hover:border-reg/40 hover:bg-reg-wash hover:text-ink">{s}</motion.button>
                    ))}
                  </div>
                </div>
              )}
              {msgs.map((m, i) => m.role === 'user'
                ? <div key={i} className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap rounded-[12px] rounded-br-[4px] bg-reg px-3 py-2 text-[13px] leading-relaxed text-white">{m.content}</div></div>
                : <Answer key={i} m={m} cid={ctx.cid ?? m.sources?.find(s => s.cid)?.cid} close={() => setOpen(false)} />)}
            </div>

            <form className="border-t border-rule p-2.5" onSubmit={e => { e.preventDefault(); ask(text) }}>
              <div className="flex items-end gap-2 rounded-[3px] border border-rule-2 bg-sheet px-2.5 py-1.5 focus-within:border-reg focus-within:shadow-[0_0_0_3px_#0b6b3a22]">
                <textarea ref={input} rows={1} value={text} onChange={e => setText(e.target.value)} placeholder={lang === 'hi' ? 'अपना सवाल लिखें…' : lang === 'hinglish' ? 'Apna sawaal likhiye…' : 'Ask a question…'}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(text) } }}
                  className="max-h-[120px] min-h-[24px] flex-1 resize-none bg-transparent py-[3px] text-[13px] text-ink outline-none placeholder:text-ink-4" />
                {busy
                  ? <button type="button" onClick={() => abort.current?.abort()} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-white" aria-label="Stop"><Square size={11} fill="currentColor" /></button>
                  : <button type="submit" disabled={!text.trim()} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-reg text-white transition-opacity disabled:opacity-35" aria-label="Send"><ArrowUp size={15} /></button>}
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

const CODE_RE = /\b((?:RW|VUP|LVUP|PUP|MJB|MNB|FLY|BXC|PC|ROB|RUB|INT)-\d{2,3})\b/g

/** light markdown: **bold**, bullet lines, part codes as links into the part twin */
function Rich({ text, cid, close }: { text: string; cid?: string; close: () => void }) {
  const lines = text.split('\n')
  // explicit links from the server, [RW-014](/part/ne4/RW-014), win over bare codes
  const inline = (s: string, k: string): React.ReactNode[] => s.split(/(\[[^\]]+\]\(\/[^)\s]+\))/g).flatMap((chunk, ci) => {
    const lk = chunk.match(/^\[([^\]]+)\]\((\/[^)\s]+)\)$/)
    if (lk) return [<Link key={`${k}a${ci}`} to={lk[2]} onClick={close} className="ch rounded-[4px] bg-reg-tint px-1 font-semibold text-reg no-underline hover:bg-reg hover:text-white">{lk[1]}</Link>]
    return plain(chunk, `${k}p${ci}`)
  })
  const plain = (s: string, k: string) => s.split(/(\*\*[^*]+\*\*)/g).map((seg, j) => {
    const bold = seg.startsWith('**') && seg.endsWith('**') && seg.length > 4
    const body = bold ? seg.slice(2, -2) : seg
    const parts = body.split(CODE_RE)
    const node = parts.map((p, n) => (n % 2 === 1 && cid
      ? <Link key={n} to={`/part/${cid}/${p}`} onClick={close} className="ch rounded-[4px] bg-reg-tint px-1 font-semibold text-reg no-underline hover:bg-reg hover:text-white">{p}</Link>
      : <Fragment key={n}>{p}</Fragment>))
    return bold ? <b key={k + j} className="font-semibold text-ink">{node}</b> : <Fragment key={k + j}>{node}</Fragment>
  })
  return (
    <div className="space-y-1.5">
      {lines.map((l, i) => {
        const t = l.trim()
        if (!t) return null
        const it = t.match(/^_(.+)_$/)
        if (it) return <p key={i} className="text-[11px] text-ink-4">{it[1]}</p>
        const b = t.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/)
        if (b) return <div key={i} className="flex gap-2"><span className="mt-[8px] h-[4px] w-[4px] shrink-0 rounded-full bg-ink-4" /><span>{inline(b[1], `l${i}`)}</span></div>
        return <p key={i}>{inline(t.replace(/^#+\s*/, ''), `l${i}`)}</p>
      })}
    </div>
  )
}

function Answer({ m, cid, close }: { m: Msg; cid?: string; close: () => void }) {
  const src = m.sources ?? []
  return (
    <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: EASE }} className="max-w-[94%]">
      <div className="text-[13px] leading-relaxed text-ink-2">
        {m.content ? <Rich text={m.content} cid={cid} close={close} /> : (
          <span className="inline-flex items-center gap-1 py-1 text-ink-4" aria-label="Thinking">
            {[0, 1, 2].map(i => <motion.span key={i} className="h-1.5 w-1.5 rounded-full bg-current" animate={{ opacity: [0.25, 1, 0.25] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }} />)}
          </span>
        )}
        {m.pending && m.content && <span className="ml-0.5 inline-block h-[13px] w-[2px] animate-pulse bg-reg align-[-2px]" />}
      </div>
      {!m.pending && src.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {src.map((s, i) => {
            const to = s.type === 'part' && s.cid ? `/part/${s.cid}/${s.pid}`
              : s.type === 'corridor' ? '/progress'
                : s.type === 'advisor' ? `/advisor?${new URLSearchParams({ ...(s.cid ? { cid: s.cid } : {}), ...(s.pid ? { part: s.pid } : {}) })}`
                  : s.type === 'review' ? '/review' : null
            const Icon = s.type === 'advisor' ? Lightbulb : s.type === 'kb' ? BookOpen : MapPin
            const body = <><Icon size={11} />{s.label}</>
            return to
              ? <Link key={i} to={to} onClick={() => { if (s.type === 'corridor' && s.cid) useStore.getState().setCorridor(s.cid); close() }} className="chip no-underline hover:border-reg/40 hover:text-reg">{body}</Link>
              : <span key={i} className="chip text-ink-3">{body}</span>
          })}
        </div>
      )}
      {m.check && !m.pending && <div className={`mt-1.5 border-l-2 pl-2 text-[11px] ${m.unsure ? 'border-saf text-ink-2' : 'border-reg text-ink-3'}`}>{m.check}</div>}
      {m.note && !m.pending && <div className="mt-1.5 text-[11px] text-ink-4">{m.note}</div>}
    </motion.div>
  )
}
