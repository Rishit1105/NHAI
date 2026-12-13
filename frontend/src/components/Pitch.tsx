import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { create } from 'zustand'
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from 'lucide-react'

/* ------------------------------------------------------------------------------------------------
   The pitch: the whole story told on the live prototype. Pick one chapter, several, or all of them.
   Each chapter opens on the problem as it is today, then drives the real app: it opens the page,
   finds the part that answers the problem, dims the rest and says why it matters.
   Narration uses only voices installed on this machine (speechSynthesis with localService), so the
   script is never sent to an online speech service; captions always show.
   ------------------------------------------------------------------------------------------------ */

type Scene = { path: string; sel?: string[]; label?: string; say: string; min?: number; click?: string }   // click: a button's text to press, e.g. to start a run
type Chapter = { id: string; title: string; em: string; ps: string; flow: string; today: [string, string, string][]; scenes: Scene[] }

export const CHAPTERS: Chapter[] = [
  { id: '00', title: 'One DPR, four questions', em: 'one appraisal', ps: 'NHAI Hackathon 8.0', flow: 'The brief → the stakes → the chapters',
    today: [['A DPR package', 'hundreds to thousands of pages', 'of reports, schedules, drawings and BOQs'], ['Reviewed', 'by sampling', ': no officer can read it all'], ['Codes and circulars', 'keep changing', ', and every DPR must follow them']],
    scenes: [] },
  { id: '01', title: 'The DPR nobody reads', em: 'whole', ps: 'Area i · Extraction', flow: 'The problem today → Live review → Coverage → Solved',
    today: [['A DPR package runs to', 'hundreds of pages', 'across a dozen or more files'], ['Officers check', 'a sample', 'of pages and BOQ lines'], ['What was never opened', 'is never questioned', '']],
    scenes: [
      { path: '/theatre', sel: ['main .bg-night', 'main h1'], label: 'Live review', click: 'Start the review', say: 'PRAMAAN reads the whole package, every report, schedule, drawing and workbook, and runs its checks while you watch.' },
      { path: '/theatre', sel: ['main .bg-night', 'main section'], label: 'Every stage', say: 'Each stage is shown as it happens: reading, extraction, technical checks, schedules, completeness and cost.' },
      { path: '/coverage', sel: ['main h1'], label: 'Coverage', say: 'Then it proves what it read. Every page and every sheet is on this map.' },
      { path: '/coverage', sel: ['main .grid', 'main section'], label: 'Page by page', say: 'Green means a value was read and checked on that page. Nothing is sampled, and the gaps are shown, not hidden.' },
    ] },
  { id: '02', title: 'The number that is', em: 'wrong', ps: 'Areas ii and v · Validation, observations', flow: 'The problem today → Finding → Evidence → Drawing → Twin',
    today: [['One clearance', '0.5 m short', 'can hide in one schedule row'], ['A drawing and a schedule', 'disagree', 'and nobody compares them'], ['Comments are', 'hard to trace', 'back to the page they came from']],
    scenes: [
      { path: '/observations', sel: ['main header'], label: 'One finding', say: 'Every finding names the deficiency, the value found, the value required, the clause, and what to do.' },
      { path: '/observations', sel: ['main section'], label: 'Severity and decision', say: 'Each is graded Critical, Major, Minor or Advisory, and stays pending until an officer accepts, rejects or changes it.' },
      { path: '/drawings', sel: ['main section@1', 'main h1'], label: 'Drawings read', say: 'Drawings are read as data: title blocks, spans and clearances, and compared with Schedule B.' },
      { path: '/structures', sel: ['main h1'], label: 'Structure cards', say: 'Every structure gets one card that puts the schedule, the drawing and the report side by side.' },
      { path: '/twins/bridge', sel: ['canvas'], label: 'Bridge twin', say: 'And the design becomes a model. The officer sees the problem on the road it affects, before anything is built.', min: 7 },
    ] },
  { id: '03', title: 'Costs nobody', em: 'adds again', ps: 'Area iv · Completeness and cost', flow: 'The problem today → Cost ledger → Consistency → Solved',
    today: [['BOQ totals', 'carried by hand', 'from bill to abstract to report'], ['Repeated items', 'paid twice', 'when nobody spots them'], ['The same figure', 'differs', 'between documents']],
    scenes: [
      { path: '/cost', sel: ['main h1'], label: 'Cost ledger', say: 'Every BOQ line is added again, at every level: item, bill, abstract and report.' },
      { path: '/cost', sel: ['main table'], label: 'Every line', say: 'Duplicates, wrong units and rates outside the schedule of rates are flagged, each with its cell.' },
      { path: '/consistency', sel: ['main h1'], label: 'Consistency', say: 'Nineteen parameters are compared across every document. Where they disagree, each value opens its own page.' },
    ] },
  { id: '04', title: 'Codes that keep', em: 'changing', ps: 'Pain point · Evolving codes', flow: 'The problem today → Clause register → Circulars → Solved',
    today: [['IRC editions and', 'MoRTH circulars', 'change what is allowed'], ['Past DPRs', 'are not re-checked', 'when they do'], ['Clause numbers', 'quoted from memory', '']],
    scenes: [
      { path: '/codes', sel: ['main h1'], label: 'Clause register', say: 'Every rule points to a versioned clause, with where and when it was verified. No clause text is invented.' },
      { path: '/codes', sel: ['main section', 'main .grid'], label: 'Circulars', say: 'Upload a circular and PRAMAAN shows which findings it changes, across every DPR it holds.' },
    ] },
  { id: '05', title: 'Resubmission without', em: 'the re-read', ps: 'Workflow · Intake and revisions', flow: 'The problem today → Inbox → Revision compare → Workload',
    today: [['The consultant', 'resubmits', 'and the whole DPR is read again'], ['Which comments', 'were fixed?', 'Checked by hand'], ['Deadlines across offices', 'tracked in registers', '']],
    scenes: [
      { path: '/intake', sel: ['main table', 'main h1'], label: 'Shared inbox', say: 'A package dropped in the office share is reviewed on arrival. A resubmission is compared with the last one at once.' },
      { path: '/revisions', sel: ['main h1'], label: 'Revisions', say: 'What was fixed, what is still open, what is new, and a compliance sheet to send back to the consultant.' },
      { path: '/workload', sel: ['main h1'], label: 'Workload', say: 'Every DPR, its deadline and its pace, filtered by regional office and PIU.' },
    ] },
  { id: '06', title: 'Fits NHAI', em: 'as it is', ps: 'Feasibility · Integration', flow: 'Systems today → Warehouse → Exports → Offline',
    today: [['eOffice, Datalake, PMIS,', 'Power BI', 'already run NHAI'], ['DPRs are', 'confidential', 'and cannot go to a cloud model'], ['New software means', 'new servers and licences', '']],
    scenes: [
      { path: '/warehouse', sel: ['main h1'], label: 'Warehouse', say: 'Every review lands in a warehouse: query it here, load it into PostgreSQL each night, or connect Power BI to the live feed.' },
      { path: '/exchange', sel: ['main h1'], label: 'Exchange', say: 'Exports in the shapes eOffice, PMIS, Gati Shakti and Bhoomi Rashi take, and a bilingual memo as Word.' },
      { path: '/submission', sel: ['main h1'], label: 'Runs offline', say: 'It runs on one server with open-source parts, offline, and the DPR never leaves the machine.' },
    ] },
  { id: '07', title: 'Proof,', em: 'misses included', ps: 'Accuracy', flow: 'Measured → Limits → What it brings',
    today: [['AI tools', 'claim accuracy', 'without showing the misses'], ['An officer needs', 'evidence', ', not a score'], ['', '', '']],
    scenes: [
      { path: '/accuracy', sel: ['main h1'], label: 'Accuracy', say: 'Measured on errors planted in synthetic DPRs: what it caught, where it found them, and every miss.' },
      { path: '/accuracy', sel: ['main section', 'main table'], label: 'Honest limits', say: 'Precision on real DPRs comes from officers\' own decisions. PRAMAAN assists; the officer decides.' },
    ] },
]

const WPS = 2.5      // caption words a second, close to a calm speaking pace

type St = { picker: boolean; queue: string[]; ci: number; si: number; playing: boolean; voice: boolean
  open: () => void; close: () => void; start: (ids: string[]) => void; step: (d: 1 | -1) => void; toggle: () => void; mute: () => void }

export const usePitch = create<St>((set, get) => ({
  picker: false, queue: [], ci: 0, si: -1, playing: false, voice: true,
  open: () => set({ picker: true }),
  close: () => { window.speechSynthesis?.cancel(); set({ picker: false, queue: [], playing: false, si: -1, ci: 0 }) },
  start: ids => set({ picker: false, queue: CHAPTERS.filter(c => ids.includes(c.id)).map(c => c.id), ci: 0, si: -1, playing: true }),
  step: d => {
    const { queue, ci, si } = get()
    const ch = CHAPTERS.find(c => c.id === queue[ci])
    if (!ch) return
    const n = si + d
    if (n >= ch.scenes.length) {
      if (ci + 1 < queue.length) set({ ci: ci + 1, si: -1 })
      else get().close()
    } else if (n < -1) {
      if (ci > 0) { const prev = CHAPTERS.find(c => c.id === queue[ci - 1])!; set({ ci: ci - 1, si: prev.scenes.length - 1 }) }
    } else set({ si: n })
  },
  toggle: () => set(s => { if (s.playing) window.speechSynthesis?.cancel(); return { playing: !s.playing } }),
  mute: () => set(s => { window.speechSynthesis?.cancel(); return { voice: !s.voice } }),
}))

const secs = (c: Chapter) => 6 + c.scenes.reduce((a, s) => a + Math.max(s.min ?? 0, s.say.split(' ').length / WPS + 1.6), 0)
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

function localVoice(): SpeechSynthesisVoice | null {
  const vs = window.speechSynthesis?.getVoices() ?? []
  const local = vs.filter(v => v.localService && v.lang.startsWith('en'))
  return local.find(v => /en-IN/.test(v.lang)) ?? local.find(v => /Samantha|Daniel|Karen|Rishi/.test(v.name)) ?? local[0] ?? null
}

function findTarget(sel?: string[]): Element | null {
  for (const one of sel ?? []) {
    const [s, at] = one.split('@')         // 'main section@1': the second visible match
    const el = [...document.querySelectorAll(s)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 16 })[Number(at ?? 0)]
    if (el) return el
  }
  return null
}

/** the chapter picker */
function Picker() {
  const { close, start } = usePitch()
  const [ticked, setTicked] = useState<string[]>([])
  const all = CHAPTERS.map(c => c.id)
  const total = CHAPTERS.reduce((a, c) => a + secs(c), 0)
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-[#14181b]/80 p-4" role="dialog" aria-modal aria-label="The pitch">
      <div className="max-h-[92vh] w-[min(820px,100%)] overflow-y-auto border border-[#3a3f44] bg-[#1c2024] p-6 text-[#f6f4ef] shadow-2xl sm:p-8">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-mono text-[11.5px] uppercase tracking-[0.14em] text-saf">The pitch · told on the live prototype</p>
            <h2 className="mt-2 text-[30px] font-semibold leading-tight tracking-[-0.03em]">What would you like to see?</h2>
            <p className="mt-1 text-[14px] text-[#c9c6bd]">Play one chapter, tick several, or run the whole story. Chapters always play in story order.</p>
          </div>
          <button aria-label="Close" onClick={close} className="p-1 text-[#c9c6bd] hover:text-white"><X size={20} /></button>
        </div>
        <ul className="mt-6 space-y-2.5">
          {CHAPTERS.map(c => {
            const on = ticked.includes(c.id)
            return <li key={c.id} className={`flex items-center gap-4 border px-4 py-3.5 ${on ? 'border-saf bg-[#262a2e]' : 'border-[#3a3f44]'}`}>
              <button aria-label={`Tick chapter ${c.id}`} aria-pressed={on} onClick={() => setTicked(t => on ? t.filter(x => x !== c.id) : [...t, c.id])}
                className={`grid size-5 shrink-0 place-items-center rounded-full border ${on ? 'border-saf bg-saf text-[#14181b]' : 'border-[#6b7075]'}`}>{on && '✓'}</button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2"><span className="num font-mono text-[13px] text-saf">{c.id}</span>
                  <span className="text-[16px] font-semibold">{c.title} <span className="font-serif italic text-saf">{c.em}</span></span>
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#8d9196]">{c.ps}</span></div>
                <p className="mt-0.5 text-[12.5px] text-[#a9aca8]">{c.flow}</p>
              </div>
              <span className="num shrink-0 text-[12.5px] text-[#a9aca8]">{mmss(secs(c))}</span>
              <button className="shrink-0 border border-saf px-3 py-1.5 text-[12.5px] font-medium text-saf hover:bg-saf hover:text-[#14181b]" onClick={() => start([c.id])}><Play size={12} className="mr-1 inline" />Play only this</button>
            </li>
          })}
        </ul>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button className="text-[13px] text-[#c9c6bd] hover:text-white" onClick={() => setTicked(ticked.length === all.length ? [] : all)}>{ticked.length === all.length ? 'Clear' : 'Select all'}</button>
          <div className="flex gap-2">
            <button className="border border-[#6b7075] px-4 py-2 text-[13.5px] hover:border-white" onClick={() => start(all)}>Whole pitch · {mmss(total)}</button>
            <button disabled={!ticked.length} className="bg-saf px-4 py-2 text-[13.5px] font-semibold text-[#14181b] disabled:opacity-40" onClick={() => start(ticked)}><Play size={13} className="mr-1 inline" />Play ticked chapters</button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** the problem as it is today: a full-screen card before the chapter's scenes */
function Card({ ch, shown }: { ch: Chapter; shown: number }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center bg-[#14181b] px-[8vw] text-[#f6f4ef]">
      <div className="absolute inset-x-0 top-0 h-1.5 bg-saf" />
      <div className="max-w-[1100px]">
        <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-saf">{ch.id === '00' ? 'PRAMAAN · the pitch' : `Chapter ${ch.id} · as it is today`}</p>
        <h2 className="mt-4 text-[clamp(40px,6.5vw,88px)] font-semibold leading-[1.0] tracking-[-0.04em]">{ch.title} <span className="font-serif italic text-saf">{ch.em}</span></h2>
        <p className="mt-5 inline-block border border-[#4a4f54] px-3 py-1 font-mono text-[11.5px] uppercase tracking-[0.14em] text-[#c9c6bd]">{ch.ps}</p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-3">
          {ch.today.filter(t => t.join('')).map((t, k) => <li key={k} className={`border-l-[3px] border-crit bg-[#1f2427] px-5 py-4 text-[16px] leading-snug transition-all duration-500 ${k < shown ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'}`}>
            {t[0]} <b className="font-semibold text-white">{t[1]}</b>{t[2] && <span className="text-[#c9c6bd]"> {t[2]}</span>}</li>)}
        </ul>
      </div>
    </div>
  )
}

/** what runs while a pitch plays */
export function Pitch() {
  const p = usePitch()
  const nav = useNavigate()
  const ch = CHAPTERS.find(c => c.id === p.queue[p.ci])
  const scene = ch && p.si >= 0 ? ch.scenes[p.si] : null
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [words, setWords] = useState(0)
  const [shown, setShown] = useState(0)
  const timer = useRef<number>(0)
  const text = scene?.say ?? (ch ? ch.today.filter(t => t.join('')).map(t => t.join(' ').replace(' ,', ',')).join('. ') + '.' : '')
  const all = useMemo(() => text.split(' '), [text])
  const running = p.queue.length > 0

  // open the scene's page, then find and frame its target
  useEffect(() => {
    if (!scene) { setRect(null); return }
    nav(scene.path)
    let tries = 0, el: Element | null = null
    const look = window.setInterval(() => {
      el = findTarget(scene.sel)
      if (el || ++tries > 40) {
        window.clearInterval(look)
        if (scene.click) [...document.querySelectorAll('main button')].find(b => b.textContent?.trim().startsWith(scene.click!) && !(b as HTMLButtonElement).disabled)?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        if (el) { el.scrollIntoView({ block: (el.getBoundingClientRect().height > window.innerHeight * 0.6 ? 'start' : 'center'), behavior: 'smooth' }); window.setTimeout(() => setRect(el!.getBoundingClientRect()), 600) } else setRect(null)
      }
    }, 150)
    const keep = window.setInterval(() => { if (el) setRect(el.getBoundingClientRect()) }, 400)   // follow late layout shifts
    return () => { window.clearInterval(look); window.clearInterval(keep) }
  }, [scene, nav])

  // captions word by word, the voice alongside, then the next scene
  useEffect(() => {
    if (!running || !p.playing) return
    setWords(0); setShown(0)
    const n = all.length
    const dur = scene ? Math.max(scene.min ?? 0, n / WPS + 1.6) : 6
    let w = 0
    const tick = window.setInterval(() => { w = Math.min(n, w + 1); setWords(w); setShown(s => Math.min(3, s + (w % 4 === 1 ? 1 : 0))) }, 1000 / WPS)
    const v = p.voice ? localVoice() : null
    if (v) { const u = new SpeechSynthesisUtterance(text); u.voice = v; u.rate = 1.0; window.speechSynthesis.cancel(); window.speechSynthesis.speak(u) }
    timer.current = window.setTimeout(() => p.step(1), dur * 1000)
    return () => { window.clearInterval(tick); window.clearTimeout(timer.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, p.playing, p.ci, p.si, p.voice])

  useEffect(() => {
    if (!running) return
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.close()
      else if (e.key === 'ArrowRight') p.step(1)
      else if (e.key === 'ArrowLeft') p.step(-1)
      else if (e.key === ' ') { e.preventDefault(); p.toggle() }
    }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [running, p])

  if (p.picker) return <Picker />
  if (!running || !ch) return null
  const pad = 8
  const total = p.queue.length
  // a target taller than the screen is framed where it shows, above the caption bar
  const box = rect && (() => {
    const top = Math.max(rect.top, 60 + pad), bottom = Math.min(rect.bottom, window.innerHeight - 120 - pad)
    return bottom - top > 40 ? { left: rect.left, top, width: rect.width, height: bottom - top } : null
  })()
  return (
    <>
      {p.si === -1 && <Card ch={ch} shown={p.playing ? Math.max(shown, 1) : 3} />}
      {scene && box && <div aria-hidden className="pointer-events-none fixed z-[65] border-[3px] border-saf transition-all duration-500"
        style={{ left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2, boxShadow: '0 0 0 200vmax rgba(20,24,27,.58)' }}>
        {scene.label && <span className="absolute -top-[26px] left-[-3px] bg-saf px-2 py-[3px] font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#14181b]">{scene.label}</span>}
      </div>}
      {scene && !box && <div aria-hidden className="pointer-events-none fixed inset-0 z-[65] bg-[#14181b]/30" />}
      <div className="fixed right-4 top-3 z-[75] flex items-center gap-1 border border-[#3a3f44] bg-[#1c2024] px-2 py-1.5 text-[#f6f4ef]">
        <button aria-label="Back" className="p-1.5 hover:text-saf" onClick={() => p.step(-1)}><ChevronLeft size={16} /></button>
        <button aria-label={p.playing ? 'Pause' : 'Play'} className="grid size-8 place-items-center bg-saf text-[#14181b]" onClick={p.toggle}>{p.playing ? <Pause size={15} /> : <Play size={15} />}</button>
        <button aria-label="Next" className="p-1.5 hover:text-saf" onClick={() => p.step(1)}><ChevronRight size={16} /></button>
        <span className="num px-2 font-mono text-[11.5px] text-[#c9c6bd]">{ch.id} · {p.ci + 1} of {total}</span>
        <button aria-label={p.voice ? 'Mute the voice' : 'Turn the voice on'} title={localVoice() ? 'Voice from this machine only' : 'No voice installed on this machine; captions only'} className="p-1.5 hover:text-saf" onClick={p.mute}>{p.voice ? <Volume2 size={15} /> : <VolumeX size={15} />}</button>
        <button aria-label="End the pitch" className="p-1.5 hover:text-saf" onClick={p.close}><X size={16} /></button>
      </div>
      <div aria-live="polite" className="fixed inset-x-4 bottom-4 z-[75] mx-auto max-w-[1100px] border border-[#3a3f44] bg-[#1c2024]/95 px-5 py-3.5 text-[#f6f4ef]">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-saf">{ch.id} · {ch.title} {ch.em}{scene ? ` · ${scene.label ?? ''}` : ''}</p>
        <p className="mt-1 text-[17px] leading-snug">{all.map((w, k) => <span key={k} className={k < words || !p.playing ? 'text-white' : 'text-[#6b7075]'}>{w} </span>)}</p>
      </div>
    </>
  )
}
