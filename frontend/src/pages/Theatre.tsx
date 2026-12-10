import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Play, RotateCcw, FileText, Sheet, MapPin, Presentation, Gauge, AlertTriangle } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '@/lib/store'
import { wsUrl } from '@/lib/api'
import { SEV_HEX } from '@/components/Severity'
import { toast } from '@/components/Toasts'

/* The Live Review Theatre: the real pipeline run on the corridor's package, shown event by event.
   Every tile, card and finding comes from an event the backend emitted during this run; nothing is scripted.
   The pipeline is faster than the eye, so events are played back at a set pace; the real run time is shown. */

interface Ev { t: number; stage: string; frac: number; msg: string; data?: Record<string, any> }
interface RuleRow { id: string; title: string; area: string }
type Doc = { file: string; role: string; role_label?: string; pages?: number; ext?: string; by?: string; entities?: number; seconds?: number; error?: string | null; read: boolean }
type RuleState = { checks: number; passed: number; found: number }
type Finding = { id: string; title: string; severity: string; rule: string; doc?: string; page?: number; chapter?: string; ch?: number; points: number }
type Conflict = { param: string; values: { doc: string; value: string; odd: boolean }[] }

const STAGES = [
  { key: 'classify', label: 'Sort the package' },
  { key: 'extract', label: 'Read every document' },
  { key: 'validate', label: 'Run the rules' },
  { key: 'crosscheck', label: 'Compare across documents' },
  { key: 'observe', label: 'Raise findings' },
  { key: 'write', label: 'Fold into issues' },
]
const AREA_LABEL: Record<string, string> = { extraction: 'Extraction', technical: 'Technical (IRC / MoRTH)', schedule: 'Schedules', completeness: 'Completeness & consistency', cost: 'Quantity & cost' }
const PACE = { slow: 140, normal: 55, fast: 15 }
const extIcon = (e?: string) => e === 'xlsx' ? Sheet : e === 'kmz' || e === 'kml' ? MapPin : e === 'pptx' ? Presentation : FileText

export default function Theatre() {
  const { corridorId, uploadId, loadReview } = useStore()
  const cid = uploadId ?? corridorId
  const nav = useNavigate()
  const [rules, setRules] = useState<RuleRow[]>([])
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(false)
  const [pace, setPace] = useState<keyof typeof PACE>('normal')
  const [stage, setStage] = useState<string | null>(null)
  const [docs, setDocs] = useState<Doc[]>([])
  const [rs, setRs] = useState<Record<string, RuleState>>({})
  const [current, setCurrent] = useState<string | null>(null)
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [matrix, setMatrix] = useState<{ rows: number; conflicts: number } | null>(null)
  const [found, setFound] = useState<Finding[]>([])
  const [final, setFinal] = useState<{ issues: number; ungrounded: number; msg: string } | null>(null)
  const [real, setReal] = useState<{ start: number; end: number } | null>(null)
  const [shown, setShown] = useState(0)
  const queue = useRef<Ev[]>([])
  const pacing = useRef(PACE.normal)
  const ws = useRef<WebSocket | null>(null)
  useEffect(() => { pacing.current = PACE[pace] }, [pace])

  useEffect(() => { fetch(`/api/rules?cid=${cid}`).then(r => r.ok ? r.json() : []).then((r: RuleRow[]) => setRules(r)).catch(() => {}) }, [cid])
  useEffect(() => () => ws.current?.close(), [])

  const apply = (e: Ev) => {
    const d = e.data ?? {}
    setShown(n => n + 1)
    if (STAGES.some(s => s.key === e.stage)) setStage(e.stage)
    if (e.stage === 'classify' && d.file) setDocs(x => [...x, { file: d.file, role: d.role, role_label: d.role_label, pages: d.pages, ext: d.ext, by: d.by, read: false }])
    if (e.stage === 'extract' && d.file) setDocs(x => x.map(o => o.file === d.file && !o.read ? { ...o, read: true, entities: d.entities, seconds: d.seconds, error: d.error } : o))
    if (e.stage === 'validate' && d.rule) { setCurrent(d.rule); setRs(x => ({ ...x, [d.rule]: { checks: d.checks ?? 0, passed: d.passed ?? 0, found: d.found ?? 0 } })) }
    if (e.stage === 'crosscheck') { setCurrent(null); if (d.param) setConflicts(x => [...x, { param: d.param, values: d.values ?? [] }]); if (d.rows != null) setMatrix({ rows: d.rows, conflicts: d.conflicts }) }
    if (e.stage === 'observe' && d.id) setFound(x => [...x, { id: d.id, title: e.msg, severity: d.severity, rule: d.rule, doc: d.doc, page: d.page, chapter: d.chapter, ch: d.ch, points: d.points ?? 0 }])
    if (e.stage === 'write') { setFinal({ issues: d.issues, ungrounded: d.ungrounded, msg: e.msg }); setDone(true); setRunning(false); setCurrent(null) }
    if (e.stage === '__error') { setRunning(false); toast(e.msg, { tone: 'bad' }) }
  }

  // play queued events one at a time at the chosen pace
  useEffect(() => {
    if (!running) return
    let alive = true, timer = 0
    const step = () => {
      if (!alive) return
      const e = queue.current.shift()
      if (e) apply(e)
      timer = window.setTimeout(step, e ? pacing.current : 80)
    }
    step()
    return () => { alive = false; clearTimeout(timer) }
  }, [running])

  const start = async () => {
    ws.current?.close()
    queue.current = []
    setDocs([]); setRs({}); setConflicts([]); setMatrix(null); setFound([]); setFinal(null); setStage('classify'); setDone(false); setShown(0); setReal(null)
    const r = await fetch(`/api/jobs/run-sample?cid=${cid}`, { method: 'POST' })
    if (!r.ok) { toast('The review could not start for this corridor.', { tone: 'bad' }); setStage(null); return }
    const { job } = await r.json()
    setRunning(true)
    const sock = new WebSocket(wsUrl(`/ws/jobs/${job}`))
    ws.current = sock
    let first = 0, last = 0
    sock.onmessage = m => {
      const d = JSON.parse(m.data)
      for (const e of d.events as Ev[]) { first = first || e.t; last = e.t; queue.current.push(e) }
      if (d.status === 'done') { setReal({ start: first, end: last }); loadReview(); sock.close() }
      if (d.status === 'error') { queue.current.push({ t: 0, stage: '__error', frac: 1, msg: d.msg }); sock.close() }
    }
  }

  const areas = useMemo(() => {
    const m = new Map<string, RuleRow[]>()
    for (const r of rules) m.set(r.area, [...(m.get(r.area) ?? []), r])
    return [...m.entries()]
  }, [rules])
  const ranRules = Object.keys(rs).length
  const checks = Object.values(rs).reduce((a, r) => a + r.checks, 0)
  const passed = Object.values(rs).reduce((a, r) => a + r.passed, 0)
  const sevCount = (s: string) => found.filter(f => f.severity === s).length
  const si = STAGES.findIndex(s => s.key === stage)

  return (
    <div className="flex min-h-full flex-col px-6 pb-10 pt-5">
      {/* header: the run as a road, one km-stone per stage */}
      <header className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div className="min-w-[280px] flex-1">
          <div className="label">Live review theatre</div>
          <h1 className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink">Watch PRAMAAN review this DPR</h1>
          <p className="mt-1 max-w-[760px] text-[13px] leading-relaxed text-ink-2">The real pipeline runs on the package now. Each document, rule and finding appears from the event the engine sent; nothing here is scripted. Events are played back at a pace the eye can follow.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-rule bg-sheet p-0.5 text-[12px]" role="group" aria-label="Playback pace">
            {(Object.keys(PACE) as (keyof typeof PACE)[]).map(p => <button key={p} onClick={() => setPace(p)} className={`rounded-md px-2.5 py-1 capitalize ${pace === p ? 'bg-ink text-white' : 'text-ink-2'}`}>{p}</button>)}
          </div>
          <button className="btn btn-primary" onClick={start} disabled={running}>{done ? <RotateCcw size={14} /> : <Play size={14} />}{done ? 'Run again' : running ? 'Running…' : 'Start the review'}</button>
        </div>
      </header>

      <div className="relative mt-5 rounded-xl bg-night px-6 py-4">
        <div className="absolute inset-x-6 top-[30px] border-t-2 border-dashed border-saf/70" />
        <ol className="relative grid grid-cols-6 gap-2">
          {STAGES.map((s, i) => {
            const st = si > i || done ? 'done' : si === i ? 'live' : 'wait'
            return (
              <li key={s.key} className="flex flex-col items-center text-center">
                <span className={`relative grid h-7 w-9 place-items-center rounded-t-full border-2 text-[11px] font-bold ${st === 'wait' ? 'border-white/20 bg-night text-white/40' : st === 'live' ? 'border-saf bg-saf text-ink' : 'border-white bg-white text-ink'}`}>
                  {i + 1}{st === 'live' && <motion.span className="absolute -inset-1.5 rounded-t-full border-2 border-saf" animate={{ opacity: [0.9, 0] , scale: [1, 1.25] }} transition={{ duration: 1.1, repeat: Infinity }} />}
                </span>
                <span className={`mt-2 text-[12px] font-medium ${st === 'wait' ? 'text-white/40' : 'text-white'}`}>{s.label}</span>
              </li>
            )
          })}
        </ol>
        <div className="relative mt-3 flex flex-wrap gap-x-8 gap-y-1 text-[12px] text-white/70">
          <span><b className="num text-white">{docs.filter(d => d.read).length}</b>/{docs.length} documents read</span>
          <span><b className="num text-white">{ranRules}</b>/{rules.length || '–'} rules run</span>
          <span><b className="num text-white">{checks.toLocaleString('en-IN')}</b> checks, <b className="num text-white">{passed.toLocaleString('en-IN')}</b> passed</span>
          <span><b className="num text-white">{found.length}</b> findings</span>
          <span><b className="num text-white">{shown}</b> events shown</span>
          {real && <span className="ml-auto text-saf">Real run time {Math.max(0.1, real.end - real.start).toFixed(1)} s</span>}
        </div>
      </div>

      <div className="mt-5 grid flex-1 gap-5 xl:grid-cols-[minmax(230px,280px)_1fr_minmax(300px,360px)]">
        {/* documents on the desk */}
        <section className="min-h-0">
          <div className="mb-2 flex items-baseline gap-3"><h2 className="text-[14px] font-semibold text-ink">The package</h2><div className="lane flex-1" /></div>
          {!docs.length && <Placeholder text="The documents appear here as PRAMAAN sorts them by what they are." />}
          <ul className="space-y-1.5">
            <AnimatePresence initial={false}>
              {docs.map(d => { const I = extIcon(d.ext); return (
                <motion.li key={d.file} layout initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }}
                  className={`rounded-lg border p-2.5 ${d.error ? 'border-crit/40 bg-crit-tint/50' : d.read ? 'border-ok/30 bg-sheet' : 'border-rule bg-sheet-2'}`}>
                  <div className="flex items-start gap-2">
                    <I size={15} className={`mt-0.5 shrink-0 ${d.read ? 'text-ok' : 'text-ink-4'}`} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium text-ink" title={d.file}>{d.file}</div>
                      <div className="truncate text-[11px] text-ink-3">{d.role_label}{d.by === 'content' ? ' · by content' : ''}{d.pages ? ` · ${d.pages} p` : ''}</div>
                      {d.read && <div className="mt-1 text-[11px] text-ink-2">{d.error ? <span className="text-crit">Could not read</span> : <><b className="num">{d.entities}</b> items read in <span className="num">{d.seconds}s</span></>}</div>}
                      {!d.read && running && stage === 'extract' && <div className="mt-1.5 h-1 overflow-hidden rounded bg-rule"><motion.div className="h-full w-1/3 bg-saf" animate={{ x: ['-100%', '300%'] }} transition={{ duration: 1, repeat: Infinity }} /></div>}
                    </div>
                  </div>
                </motion.li>
              ) })}
            </AnimatePresence>
          </ul>
        </section>

        {/* the rule wall */}
        <section className="min-w-0">
          <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1"><h2 className="text-[14px] font-semibold text-ink">The rule wall</h2><div className="lane min-w-[40px] flex-1" />
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 whitespace-nowrap text-[11px] text-ink-3"><Key c="bg-rule" t="Waiting" /><Key c="bg-ok" t="All checks pass" /><Key c="bg-crit" t="Raised findings" /><Key c="bg-ink-4" t="Nothing to check" /></span>
          </div>
          <div className="space-y-3">
            {areas.map(([a, list]) => (
              <div key={a}>
                <div className="label mb-1.5">{AREA_LABEL[a] ?? a}</div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-1.5">
                  {list.map(r => {
                    const s = rs[r.id], live = current === r.id
                    const tone = !s ? 'border-rule bg-sheet-2 text-ink-4' : s.found ? 'border-crit bg-crit text-white' : s.checks ? 'border-ok bg-ok text-white' : 'border-rule-2 bg-[#ece8df] text-ink-3'
                    return (
                      <motion.div key={r.id} title={`${r.id} · ${r.title}`} animate={live ? { scale: [1, 1.08, 1] } : { scale: 1 }} transition={{ duration: 0.3 }}
                        className={`relative rounded-md border px-2 py-1.5 transition-colors duration-300 ${tone} ${live ? 'ring-2 ring-saf ring-offset-1' : ''}`}>
                        <div className="num text-[11px] font-bold">{r.id}</div>
                        <div className="truncate text-[10.5px] opacity-90">{r.title}</div>
                        {s && <div className="num mt-0.5 text-[10px] opacity-90">{s.found ? `${s.found} found · ` : ''}{s.passed}/{s.checks}</div>}
                      </motion.div>
                    )
                  })}
                </div>
              </div>
            ))}
            {!areas.length && <Placeholder text="The rules load from the last review of this corridor." />}
          </div>

          {/* cross-document disagreements */}
          <div className="mt-5 mb-2 flex items-baseline gap-3"><h2 className="text-[14px] font-semibold text-ink">Across documents</h2><div className="lane flex-1" />{matrix && <span className="num text-[12px] text-ink-3">{matrix.rows} parameters compared · {matrix.conflicts} disagree</span>}</div>
          {!conflicts.length && !matrix && <Placeholder text="Parameters that the documents state differently appear here." />}
          {matrix && !conflicts.length && <Placeholder text="Every parameter stated in more than one document agrees." />}
          <div className="grid gap-2 md:grid-cols-2">
            <AnimatePresence>
              {conflicts.map(c => (
                <motion.div key={c.param} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg border border-major/40 bg-major-tint/40 p-2.5">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink"><AlertTriangle size={13} className="text-major" />{c.param}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {c.values.map(v => <span key={v.doc} className={`rounded px-1.5 py-0.5 text-[11px] ${v.odd ? 'bg-crit text-white' : 'bg-white text-ink-2'}`}><span className="opacity-70">{v.doc.replace(/_/g, ' ')}</span> <b className="num">{v.value}</b></span>)}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </section>

        {/* findings as they are raised */}
        <section className="flex min-h-0 flex-col">
          <div className="mb-2 flex items-baseline gap-3"><h2 className="text-[14px] font-semibold text-ink">Findings</h2><div className="lane flex-1" /></div>
          <div className="mb-2 grid grid-cols-4 gap-1.5">
            {(['Critical', 'Major', 'Minor', 'Advisory'] as const).map(s => (
              <div key={s} className="rounded-md border border-rule bg-sheet px-2 py-1.5">
                <div className="num text-[20px] font-semibold" style={{ color: SEV_HEX[s] }}>{sevCount(s)}</div>
                <div className="text-[10.5px] text-ink-3">{s}</div>
              </div>
            ))}
          </div>
          {final && <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="mb-2 rounded-lg bg-ink p-3 text-white">
            <div className="text-[14px] font-semibold">{final.msg}</div>
            <div className="mt-0.5 text-[12px] text-white/70">{final.ungrounded ? `${final.ungrounded} lack a full evidence trail and are marked for a closer look.` : 'Every finding carries its evidence trail.'} Machine-generated · pending officer review.</div>
            <button className="btn mt-2 !bg-saf !text-ink" onClick={() => nav('/observations?view=issues')}><Gauge size={14} />Open the issues</button>
          </motion.div>}
          {!found.length && !final && <Placeholder text="Findings arrive here, worst first, each with the page it came from." />}
          <ul className="max-h-[calc(100vh-330px)] min-h-[200px] space-y-1.5 overflow-y-auto pr-1">
            <AnimatePresence initial={false}>
              {found.map(f => (
                <motion.li key={f.id} layout initial={{ opacity: 0, y: -10, height: 0 }} animate={{ opacity: 1, y: 0, height: 'auto' }}
                  className="rounded-lg border border-rule bg-sheet p-2.5" style={{ borderLeft: `4px solid ${SEV_HEX[f.severity as keyof typeof SEV_HEX] ?? '#a39b8f'}` }}>
                  <div className="flex items-baseline gap-2"><span className="num text-[10.5px] font-bold text-ink-3">{f.rule}</span><span className="text-[10.5px] font-semibold" style={{ color: SEV_HEX[f.severity as keyof typeof SEV_HEX] }}>{f.severity}</span>
                    <span className="ml-auto flex gap-0.5" title={`${f.points} of 7 evidence points`}>{Array.from({ length: 7 }, (_, i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${i < f.points ? 'bg-ok' : 'bg-rule-2'}`} />)}</span></div>
                  <div className="mt-0.5 text-[12.5px] leading-snug text-ink">{f.title}</div>
                  {(f.doc || f.chapter) && <div className="mt-0.5 truncate text-[11px] text-ink-3">{f.doc}{f.page ? ` · p.${f.page}` : ''}{f.chapter ? ` · ${f.chapter}` : ''}</div>}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </section>
      </div>
    </div>
  )
}

const Key = ({ c, t }: { c: string; t: string }) => <span className="flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-sm ${c}`} />{t}</span>
const Placeholder = ({ text }: { text: string }) => <div className="rounded-lg border border-dashed border-rule-2 px-3 py-4 text-[12px] text-ink-3">{text}</div>
