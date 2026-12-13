import { useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { create } from 'zustand'
import { CheckCircle2, ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from 'lucide-react'
import { useStore } from '@/lib/store'

/* ------------------------------------------------------------------------------------------------
   The pitch: the whole story told on the live prototype. Pick one chapter, several, or all of them.
   Each chapter opens on the problem as it is today, drives the real app (opens the page, frames the
   part that answers the problem, narrates why it matters) and closes on what changes.
   Narration uses only voices installed on this machine (speechSynthesis, localService), preferring a
   female voice, so the script is never sent to an online speech service. Captions always show.
   The pitch runs on the synthetic NH-16 DPR, which the script was written against, and puts the
   officer's corridor back when it ends.
   ------------------------------------------------------------------------------------------------ */

type Scene = { path: string; sel?: string[]; label: string; say: string; min?: number; click?: string }   // click: a button's text to press
type Chapter = { id: string; title: string; em: string; ps: string; flow: string; today: string[][]; solved: string[]; scenes: Scene[] }

const CID = 'nh16'
export const TEAM = 'Team Outliers: Swayam Panchal, Rishit Lahoti, Jeevesh Bodhani and Shreyas Kale'

export const CHAPTERS: Chapter[] = [
  { id: '00', title: 'One DPR, every page', em: 'proven', ps: 'NHAI Hackathon 8.0 · Team Outliers', flow: 'The brief → the stakes → how PRAMAAN answers',
    today: [['A DPR package runs to', 'hundreds or thousands of pages', 'of reports, schedules, drawings and BOQs'], ['Officers appraise it', 'by sampling', ', against codes that keep changing'], ['Errors that slip through', 'are built in concrete', 'or paid for in claims']],
    solved: ['Every page read, every value traced to its source', 'Every finding graded, cited and shown on the road it affects', 'The officer decides; nothing leaves the machine'],
    scenes: [
      { path: '/app', sel: ['main h1', 'main'], label: 'The corridor', say: 'This is PRAMAAN on a synthetic DPR for NH-16, Chennai to Tada. Every finding sits at its real chainage on the corridor. The counts show how many are Critical, Major, Minor and Advisory, and how many an officer has already decided.' },
    ] },
  { id: '01', title: 'The DPR nobody reads', em: 'whole', ps: 'Area i · Extraction', flow: 'The problem today → Live review → Documents → Coverage → Solved',
    today: [['A DPR package runs to', 'hundreds of pages', 'across a dozen or more files'], ['Officers check', 'a sample', 'of pages and BOQ lines'], ['What was never opened', 'is never questioned', '']],
    solved: ['Every page and sheet read, with a map to prove it', 'Every value kept with its page, cell or drawing region', 'Gaps shown openly, never hidden'],
    scenes: [
      { path: '/theatre', sel: ['main .bg-night', 'main h1'], label: 'Live review', click: 'Start the review', say: 'Here the review runs live. PRAMAAN sorts the package, reads every document, extracts values, then runs each family of checks while you watch.', min: 9 },
      { path: '/theatre', sel: ['main section', 'main .bg-night'], label: 'The package', say: 'Each file is typed as it arrives: report, schedule, drawing, workbook or alignment. Scanned drawing sheets are read by OCR on this machine.' },
      { path: '/review/extract?full=1', sel: ['main h1', 'main'], label: 'Extraction', say: 'Every design value is kept with its source. A page and a box on that page, or a sheet and a cell. That is what makes each finding checkable later.' },
      { path: '/coverage', sel: ['main h1'], label: 'Coverage', say: 'Then PRAMAAN proves what it read. Every page and every sheet in the package is on this map.' },
      { path: '/coverage', sel: ['main .grid', 'main section'], label: 'Page by page', say: 'Each square is one page. Its colour says whether a value on it was read and checked by a rule. Nothing is sampled, and the gaps are shown, not hidden.' },
    ] },
  { id: '02', title: 'The number that is', em: 'wrong', ps: 'Areas ii, iii and v · Validation and observations', flow: 'The problem today → Finding → Evidence → Drawing → Structure card → Twin',
    today: [['A clearance or span', 'off by a few metres', 'can hide in one schedule row'], ['A drawing and a schedule', 'disagree', 'and nobody compares them'], ['Comments are', 'hard to trace', 'back to the page they came from']],
    solved: ['Each finding names the value found, the value required and the clause', 'One click opens the evidence, with the value marked', 'Every structure compared across schedule, drawing and report'],
    scenes: [
      { path: '/observations', sel: ['main header'], label: 'One finding', say: 'Every observation names the deficiency, the value found, the value required, the clause it rests on, and the action to take.' },
      { path: '/observations', sel: ['main section@1', 'main header'], label: 'The evidence', say: 'The evidence opens on the source page itself, with the value marked. The officer can check the finding in seconds instead of hunting for it.' },
      { path: '/observations', sel: ['main section'], label: 'Severity and decision', say: 'Findings are graded Critical, Major, Minor or Advisory. Each stays pending until an officer accepts, rejects or re-grades it, and every decision goes into a tamper-evident audit log.' },
      { path: '/drawings', sel: ['main section@1', 'main h1'], label: 'Drawings read', say: 'Drawings are read as data. Title blocks, spans, clearances and levels are taken from each general arrangement drawing and compared with Schedule B.' },
      { path: '/structures', sel: ['main h1'], label: 'Structure cards', say: 'Every bridge, flyover and underpass gets one card. The schedule, the drawing and the report sit side by side, so a mismatch is hard to miss.' },
      { path: '/twins/bridge', sel: ['canvas'], label: 'Bridge twin', say: 'And the design becomes a model. A structure is built from its drawing, and the officer sees where the drawing and the schedule disagree, before anything is built.', min: 9 },
    ] },
  { id: '03', title: 'Codes, curves and', em: 'safety', ps: 'Area ii · Technical validation', flow: 'The problem today → Technical checks → Code register → Safety twin → Overlay',
    today: [['Geometry is checked', 'against tables in many codes', ''], ['A tight curve or steep grade', 'is easy to miss', 'in a long profile'], ['Crossings and protected areas', 'are found late', 'in the field']],
    solved: ['Radius, superelevation, gradient, vertical curves and clearances checked everywhere', 'Every limit tied to a verified clause', 'Crossings and site constraints screened from open data'],
    scenes: [
      { path: '/review/technical?full=1', sel: ['main h1', 'main'], label: 'Technical checks', say: 'Curve radii, superelevation, gradients, vertical curves, underpass clearances, median and carriageway widths, and pavement layers are checked along the whole alignment.' },
      { path: '/codes', sel: ['main h1'], label: 'Clause register', say: 'Every limit comes from a clause in this register, with the code, the edition, and where and when it was verified. No clause number or text is invented.' },
      { path: '/twins/safety', sel: ['canvas'], label: 'Safety twin', say: 'The safety twin asks the design a question. Drag the operating speed, and curves that need more tyre grip than the limit turn red.', min: 9 },
      { path: '/overlay', sel: ['main h1', 'canvas'], label: 'Design on imagery', say: 'The alignment is laid on satellite imagery. Waterways and railways that cross it without a structure in Schedule B are flagged, along with forests, wetlands and heritage sites nearby.' },
    ] },
  { id: '04', title: 'Costs nobody', em: 'adds again', ps: 'Area iv · Completeness and cost', flow: 'The problem today → Cost ledger → Quantities → Consistency → Completeness',
    today: [['BOQ totals', 'carried by hand', 'from bill to abstract to report'], ['Repeated items', 'paid twice', 'when nobody spots them'], ['The same figure', 'differs', 'between documents']],
    solved: ['Every BOQ line added again at every level', 'Duplicates, units and rates checked; main quantities worked out again', '19 parameters compared across every document'],
    scenes: [
      { path: '/cost', sel: ['main h1'], label: 'Cost ledger', say: 'Every BOQ line is added again, at every level: item, bill, abstract and the cost in the report.' },
      { path: '/cost', sel: ['main table'], label: 'Every line', say: 'Items counted twice, units that do not fit the item, and rates outside the schedule of rates are flagged, each with its sheet and cell. Pavement, earthwork and structure quantities are worked out again from the design.' },
      { path: '/consistency', sel: ['main h1'], label: 'Consistency', say: 'Nineteen parameters, from project length to design speed to the pavement crust, are compared across eight documents. Where they disagree, every value opens its own page.' },
      { path: '/tor', sel: ['main h1', 'main'], label: 'Completeness', say: 'And the package is checked against the terms of reference, so a missing report or drawing is a finding, not a surprise at tender.' },
    ] },
  { id: '05', title: 'Ask the DPR,', em: 'in your language', ps: 'Officer assistance', flow: 'The problem today → Ask with citations → Memo',
    today: [['Finding one value', 'means searching', 'through hundreds of pages'], ['Comments must go out', 'in English and Hindi', ''], ['Cloud AI', 'must not see', 'a confidential DPR']],
    solved: ['Answers are lines of the DPR itself, shown on their page', 'Voice questions in Hindi or English, recognised on this machine', 'A bilingual observation memo, as Word, for the eOffice file'],
    scenes: [
      { path: '/ask', sel: ['main h1', 'main'], label: 'Ask the DPR', say: 'Officers can ask the DPR a question in plain words, typed or spoken in Hindi or English. Every answer is a line of the DPR itself, shown on its page, so it cannot say anything the DPR does not.' },
      { path: '/observations', sel: ['main header'], label: 'Memo', say: 'Accepted findings become an observation memo in English and Hindi, as a Word file for the eOffice file, ready to send to the consultant.' },
    ] },
  { id: '06', title: 'Resubmission without', em: 'the re-read', ps: 'Workflow · Intake and revisions', flow: 'The problem today → Inbox → Revision compare → Workload',
    today: [['The consultant', 'resubmits', 'and the whole DPR is read again'], ['Which comments', 'were fixed?', 'Checked by hand'], ['Deadlines across offices', 'tracked in registers', '']],
    solved: ['A package dropped in the office share is reviewed on arrival', 'Each resubmission compared with the last: fixed, open, new', 'Every DPR’s deadline and pace, by regional office and PIU'],
    scenes: [
      { path: '/intake', sel: ['main table', 'main h1'], label: 'Shared inbox', say: 'A consultant’s package dropped in the office share is reviewed on arrival. When it is a resubmission, it is compared with the last one at once.' },
      { path: '/revisions', sel: ['main h1'], label: 'Revisions', say: 'The officer sees what was fixed, what is still open, what changed but is still wrong, and what is new, with a compliance sheet to send back to the consultant.' },
      { path: '/workload', sel: ['main h1'], label: 'Workload', say: 'Every DPR, its deadline, its pace and its open Critical findings, filtered by regional office and PIU.' },
    ] },
  { id: '07', title: 'Fits NHAI', em: 'as it is', ps: 'Feasibility · Integration', flow: 'Systems today → Warehouse → Exports → Offline → Operations',
    today: [['eOffice, Datalake, PMIS', 'and Power BI', 'already run NHAI'], ['DPRs are', 'confidential', 'and cannot go to a cloud model'], ['New software usually means', 'new vendors and licences', '']],
    solved: ['PostgreSQL, OData for Power BI, and files for eOffice, PMIS, Gati Shakti and Bhoomi Rashi', 'Runs offline on one server, with open-source parts and no licence fee', 'Nightly backups, monitoring and single sign-on built in'],
    scenes: [
      { path: '/warehouse', sel: ['main h1'], label: 'Warehouse', say: 'Every review lands in a warehouse. Query it here, load it into PostgreSQL each night with one command, or connect Power BI to its live feed.' },
      { path: '/exchange', sel: ['main h1'], label: 'Exchange', say: 'Findings, alignments, structures and land figures export in the shapes eOffice, PMIS, Gati Shakti and Bhoomi Rashi take.' },
      { path: '/submission', sel: ['main h1'], label: 'Runs offline', say: 'PRAMAAN runs on one ordinary server, with no graphics card, from free and open-source parts. In offline mode it blocks every outbound connection, and the DPR never leaves the machine. Backups, monitoring and single sign-on are built in.' },
    ] },
  { id: '08', title: 'Proof,', em: 'misses included', ps: 'Accuracy · Team Outliers', flow: 'Measured → Limits → What it brings',
    today: [['AI tools', 'claim accuracy', 'without showing the misses'], ['An officer needs', 'evidence', ', not a score'], ['Precision on real DPRs', 'must come from officers', '']],
    solved: ['Planted errors caught and located, misses listed', 'Same DPR, same findings, every time', 'Built by Team Outliers: Swayam Panchal, Rishit Lahoti, Jeevesh Bodhani, Shreyas Kale'],
    scenes: [
      { path: '/accuracy', sel: ['main h1'], label: 'Accuracy', say: 'Accuracy is measured, not claimed. Known errors are planted, and PRAMAAN is scored on how many it catches and whether it finds them in the right place.' },
      { path: '/accuracy', sel: ['main section', 'main table'], label: 'Every miss listed', say: 'Drawings, BOQs, tables, OCR and retrieval each have their own test, and every miss is listed. Precision on real DPRs comes from officers’ own decisions. PRAMAAN assists; the officer decides.' },
    ] },
]

const WPS = 2.6                       // caption words a second when there is no voice
const FEMALE = /Tara|Veena|Isha|Lekha|Neerja|Swara|Samantha|Ava|Allison|Susan|Zoe|Karen|Moira|Tessa|Fiona|Victoria|Kate|Serena|Flo|Shelley|Sandy|Kathy/
const NOT = /Rishi|Aman|Daniel|Fred|Reed|Eddy|Rocko|Ralph|Albert|Grand|Junior|Bad News|Good News|Bahh|Bells|Boing|Bubbles|Cellos|Wobble|Jester|Organ|Superstar|Trinoids|Whisper|Zarvox/

function pickVoice(): SpeechSynthesisVoice | null {
  const order = FEMALE.source.split('|')
  const vs = (window.speechSynthesis?.getVoices() ?? []).filter(v => v.localService && v.lang.replace('_', '-').startsWith('en') && !NOT.test(v.name))
  const rank = (v: SpeechSynthesisVoice) => { const m = v.name.match(FEMALE); return m ? order.indexOf(m[0]) : 99 }
  return [...vs].sort((a, b) => rank(a) - rank(b))[0] ?? null
}

type St = { picker: boolean; queue: string[]; ci: number; si: number; playing: boolean; voice: boolean; back: string | null; voices: number
  open: () => void; close: () => void; start: (ids: string[]) => void; step: (d: 1 | -1) => void; toggle: () => void; mute: () => void }

const stop = () => window.speechSynthesis?.cancel()

export const usePitch = create<St>((set, get) => ({
  picker: false, queue: [], ci: 0, si: -1, playing: false, voice: true, back: null, voices: 0,
  open: () => set({ picker: true }),
  close: () => {
    stop()
    const back = get().back
    if (back && back !== CID) useStore.getState().setCorridor(back)
    set({ picker: false, queue: [], playing: false, si: -1, ci: 0, back: null })
  },
  start: ids => {
    const st = useStore.getState()
    const back = st.uploadId ? null : st.corridorId
    if (st.uploadId) st.openUpload(null)
    if (st.corridorId !== CID) st.setCorridor(CID)
    set({ picker: false, queue: CHAPTERS.filter(c => ids.includes(c.id)).map(c => c.id), ci: 0, si: -1, playing: true, back })
  },
  step: d => {
    const { queue, ci, si } = get()
    const ch = CHAPTERS.find(c => c.id === queue[ci])
    if (!ch) return
    const n = si + d                  // -1 problem card, 0..n-1 scenes, n the solved card
    if (n > ch.scenes.length) {
      if (ci + 1 < queue.length) set({ ci: ci + 1, si: -1 })
      else get().close()
    } else if (n < -1) {
      if (ci > 0) { const prev = CHAPTERS.find(c => c.id === queue[ci - 1])!; set({ ci: ci - 1, si: prev.scenes.length }) }
    } else set({ si: n })
  },
  toggle: () => set(s => { if (s.playing) stop(); return { playing: !s.playing } }),
  mute: () => set(s => { stop(); return { voice: !s.voice } }),
}))

if (typeof window !== 'undefined' && window.speechSynthesis) {     // voices arrive late in Chrome
  window.speechSynthesis.addEventListener?.('voiceschanged', () => usePitch.setState(s => ({ voices: s.voices + 1 })))
}

const wordsOf = (t: string) => t.split(/\s+/).filter(Boolean)
const cardText = (ch: Chapter) => ch.today.filter(t => t.join('')).map(t => t.join(' ').replace(' ,', ',').trim()).join('. ') + '.'
const solvedText = (ch: Chapter) => 'What changes. ' + ch.solved.join('. ') + '.'
const secsOf = (t: string, min = 0) => Math.max(min, wordsOf(t).length / WPS + 1.4)
const chapterSecs = (c: Chapter) => secsOf(cardText(c)) + secsOf(solvedText(c)) + c.scenes.reduce((a, s) => a + secsOf(s.say, s.min), 0)
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

function findTarget(sel?: string[]): Element | null {
  for (const one of sel ?? []) {
    const [s, at] = one.split('@')          // 'main section@1': the second visible match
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
  const total = CHAPTERS.reduce((a, c) => a + chapterSecs(c), 0)
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-[#14181b]/80 p-4" role="dialog" aria-modal aria-label="The pitch">
      <div className="max-h-[92vh] w-[min(880px,100%)] overflow-y-auto border border-[#3a3f44] bg-[#1c2024] p-6 text-[#f6f4ef] shadow-2xl sm:p-8">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-mono text-[11.5px] uppercase tracking-[0.14em] text-saf">The pitch · told on the live prototype · NH-16 synthetic DPR</p>
            <h2 className="mt-2 text-[30px] font-semibold leading-tight tracking-[-0.03em]">What would you like to see?</h2>
            <p className="mt-1 text-[14px] text-[#c9c6bd]">Play one chapter, tick several, or run the whole story. Chapters play in story order. ← → move between scenes, space pauses, Esc ends.</p>
          </div>
          <button aria-label="Close" onClick={close} className="p-1 text-[#c9c6bd] hover:text-white"><X size={20} /></button>
        </div>
        <ul className="mt-6 space-y-2">
          {CHAPTERS.map(c => {
            const on = ticked.includes(c.id)
            return <li key={c.id} className={`flex items-center gap-4 border px-4 py-3 ${on ? 'border-saf bg-[#262a2e]' : 'border-[#3a3f44]'}`}>
              <button aria-label={`Tick chapter ${c.id}`} aria-pressed={on} onClick={() => setTicked(t => on ? t.filter(x => x !== c.id) : [...t, c.id])}
                className={`grid size-5 shrink-0 place-items-center rounded-full border text-[12px] ${on ? 'border-saf bg-saf text-[#14181b]' : 'border-[#6b7075]'}`}>{on && '✓'}</button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2"><span className="num font-mono text-[13px] text-saf">{c.id}</span>
                  <span className="text-[16px] font-semibold">{c.title} <span className="italic text-saf">{c.em}</span></span>
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#8d9196]">{c.ps}</span></div>
                <p className="mt-0.5 text-[12.5px] text-[#a9aca8]">{c.flow}</p>
              </div>
              <span className="num shrink-0 text-[12.5px] text-[#a9aca8]">{mmss(chapterSecs(c))}</span>
              <button className="shrink-0 border border-saf px-3 py-1.5 text-[12.5px] font-medium text-saf hover:bg-saf hover:text-[#14181b]" onClick={() => start([c.id])}><Play size={12} className="mr-1 inline" />Play only this</button>
            </li>
          })}
        </ul>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button className="text-[13px] text-[#c9c6bd] hover:text-white" onClick={() => setTicked(ticked.length === all.length ? [] : all)}>{ticked.length === all.length ? 'Clear' : 'Select all'}</button>
          <div className="flex gap-2">
            <button className="border border-[#6b7075] px-4 py-2 text-[13.5px] hover:border-white" onClick={() => start(all)}>Whole pitch · about {mmss(total)}</button>
            <button disabled={!ticked.length} className="bg-saf px-4 py-2 text-[13.5px] font-semibold text-[#14181b] disabled:opacity-40" onClick={() => start(ticked)}><Play size={13} className="mr-1 inline" />Play ticked chapters</button>
          </div>
        </div>
        <p className="mt-5 border-t border-[#3a3f44] pt-4 text-[12px] text-[#8d9196]">Made by {TEAM}.</p>
      </div>
    </div>
  )
}

/** a full-screen card: the problem as it is today, or what changes */
function Card({ ch, solved, shown }: { ch: Chapter; solved: boolean; shown: number }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center bg-[#14181b] px-[8vw] text-[#f6f4ef]">
      <div className="absolute inset-x-0 top-0 h-1.5 bg-saf" />
      <div className="max-w-[1100px]">
        <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-saf">{solved ? `Chapter ${ch.id} · what changes` : ch.id === '00' ? 'PRAMAAN · the pitch · Team Outliers' : `Chapter ${ch.id} · as it is today`}</p>
        <h2 className="mt-4 text-[clamp(40px,6.5vw,88px)] font-semibold leading-[1.0] tracking-[-0.04em]">{ch.title} <span className="italic text-saf">{ch.em}</span></h2>
        <p className="mt-5 inline-block border border-[#4a4f54] px-3 py-1 font-mono text-[11.5px] uppercase tracking-[0.14em] text-[#c9c6bd]">{ch.ps}</p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-3">
          {solved
            ? ch.solved.map((t, k) => <li key={k} className={`flex gap-3 border-l-[3px] border-[#3fae7a] bg-[#1f2427] px-5 py-4 text-[16px] leading-snug transition-all duration-500 ${k < shown ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'}`}><CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[#3fae7a]" />{t}</li>)
            : ch.today.filter(t => t.join('')).map((t, k) => <li key={k} className={`border-l-[3px] border-crit bg-[#1f2427] px-5 py-4 text-[16px] leading-snug transition-all duration-500 ${k < shown ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'}`}>
              {t[0]} <b className="font-semibold text-white">{t[1]}</b>{t[2] && <span className="text-[#c9c6bd]"> {t[2]}</span>}</li>)}
        </ul>
      </div>
    </div>
  )
}

/** what runs while a pitch plays; mounted once above every page, so moving from the landing page into the app does not restart it */
function PitchPlayer() {
  const p = usePitch()
  const nav = useNavigate()
  const ch = CHAPTERS.find(c => c.id === p.queue[p.ci])
  const solved = !!ch && p.si === ch.scenes.length
  const scene = ch && p.si >= 0 && !solved ? ch.scenes[p.si] : null
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [words, setWords] = useState(0)
  const timer = useRef<number>(0)
  const text = scene?.say ?? (ch ? (solved ? solvedText(ch) : cardText(ch)) : '')
  const all = useMemo(() => wordsOf(text), [text])
  const running = p.queue.length > 0
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const voice = useMemo(() => (p.voice ? pickVoice() : null), [p.voice, p.voices, running])

  // open the scene's page, press its button, then find and frame its target
  useEffect(() => {
    if (!scene) { setRect(null); return }
    nav(scene.path)
    let tries = 0, el: Element | null = null, clicked = false
    const look = window.setInterval(() => {
      if (scene.click && !clicked) {
        const b = [...document.querySelectorAll('main button')].find(x => x.textContent?.trim().startsWith(scene.click!) && !(x as HTMLButtonElement).disabled)
        if (b) { (b as HTMLButtonElement).click(); clicked = true }
      }
      el = findTarget(scene.sel)
      if (el || ++tries > 40) {
        window.clearInterval(look)
        if (el) {
          el.scrollIntoView({ block: el.getBoundingClientRect().height > window.innerHeight * 0.6 ? 'start' : 'center', behavior: 'smooth' })
          window.setTimeout(() => el && setRect(el.getBoundingClientRect()), 600)
        } else setRect(null)
      }
    }, 150)
    const keep = window.setInterval(() => { if (el) setRect(el.getBoundingClientRect()) }, 400)   // follow late layout shifts
    return () => { window.clearInterval(look); window.clearInterval(keep) }
  }, [scene, nav])

  // narration: the voice speaks sentence by sentence and drives the captions; without a voice a timer does.
  // The next scene starts only when the narration is over and the scene's minimum time has passed.
  useEffect(() => {
    if (!running || !p.playing || !ch) return
    setWords(0)
    const n = all.length
    const floor = (scene?.min ?? 0) * 1000
    const t0 = performance.now()
    let gone = false, fallback = 0, tick = 0
    const next = () => { if (gone) return; timer.current = window.setTimeout(() => { if (!gone) p.step(1) }, Math.max(1000, floor - (performance.now() - t0))) }
    const byTimer = () => {
      let w = 0
      tick = window.setInterval(() => { w = Math.min(n, w + 1); setWords(w); if (w >= n) { window.clearInterval(tick); next() } }, 1000 / WPS)
    }
    if (!voice) byTimer()
    else {
      stop()
      const sentences = (text.match(/[^.!?]+[.!?]*/g) ?? [text]).map(s => s.trim()).filter(Boolean)
      let done = 0, base = 0, finished = false
      const finish = () => { if (finished || gone) return; finished = true; window.clearTimeout(fallback); setWords(n); next() }
      for (const s of sentences) {
        const u = new SpeechSynthesisUtterance(s)
        u.voice = voice; u.lang = voice.lang; u.rate = 0.97; u.pitch = 1.03
        const start = base, len = wordsOf(s).length
        u.onstart = () => { if (!gone) setWords(w => Math.max(w, start + 1)) }
        u.onboundary = e => { if (!gone && e.name === 'word') setWords(Math.min(n, start + wordsOf(s.slice(0, e.charIndex)).length + 1)) }
        u.onend = () => { if (gone) return; setWords(w => Math.max(w, Math.min(n, start + len))); if (++done === sentences.length) finish() }
        u.onerror = () => { if (++done === sentences.length) finish() }
        base += len
        window.speechSynthesis.speak(u)
      }
      // a voice that never reports back must not stall the pitch
      fallback = window.setTimeout(finish, (n / 1.6 + 6) * 1000)
    }
    return () => { gone = true; window.clearInterval(tick); window.clearTimeout(fallback); window.clearTimeout(timer.current); stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, p.playing, p.ci, p.si, voice])

  useEffect(() => {
    if (!running) return
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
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
  const box = scene && rect && (() => {   // a target taller than the screen is framed where it shows, above the caption bar
    const top = Math.max(rect.top, 60 + pad), bottom = Math.min(rect.bottom, window.innerHeight - 130 - pad)
    return bottom - top > 40 ? { left: rect.left, top, width: rect.width, height: bottom - top } : null
  })()
  const shown = !p.playing ? 3 : Math.max(1, Math.ceil((words / Math.max(1, all.length)) * 3))
  return (
    <>
      {(p.si === -1 || solved) && <Card ch={ch} solved={solved} shown={shown} />}
      {box && <div aria-hidden className="pointer-events-none fixed z-[65] border-[3px] border-saf transition-all duration-500"
        style={{ left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2, boxShadow: '0 0 0 200vmax rgba(20,24,27,.58)' }}>
        <span className="absolute -top-[26px] left-[-3px] bg-saf px-2 py-[3px] font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#14181b]">{scene!.label}</span>
      </div>}
      {scene && !box && <div aria-hidden className="pointer-events-none fixed inset-0 z-[65] bg-[#14181b]/25" />}
      <div className="fixed right-4 top-3 z-[75] flex items-center gap-1 border border-[#3a3f44] bg-[#1c2024] px-2 py-1.5 text-[#f6f4ef]">
        <button aria-label="Back" className="p-1.5 hover:text-saf" onClick={() => p.step(-1)}><ChevronLeft size={16} /></button>
        <button aria-label={p.playing ? 'Pause' : 'Play'} className="grid size-8 place-items-center bg-saf text-[#14181b]" onClick={p.toggle}>{p.playing ? <Pause size={15} /> : <Play size={15} />}</button>
        <button aria-label="Next" className="p-1.5 hover:text-saf" onClick={() => p.step(1)}><ChevronRight size={16} /></button>
        <span className="num px-2 font-mono text-[11.5px] text-[#c9c6bd]">{ch.id} · {p.si + 2} / {ch.scenes.length + 2} · chapter {p.ci + 1} of {p.queue.length}</span>
        <button aria-label={p.voice ? 'Mute the voice' : 'Turn the voice on'} title={voice ? `Voice: ${voice.name}, from this machine` : 'No suitable voice on this machine; captions only'} className="p-1.5 hover:text-saf" onClick={p.mute}>{p.voice ? <Volume2 size={15} /> : <VolumeX size={15} />}</button>
        <button aria-label="End the pitch" className="p-1.5 hover:text-saf" onClick={p.close}><X size={16} /></button>
      </div>
      <div aria-live="polite" className="fixed inset-x-4 bottom-4 z-[75] mx-auto max-w-[1100px] border border-[#3a3f44] bg-[#1c2024] px-5 py-3.5 text-[#f6f4ef]">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-saf">{ch.id} · {ch.title} {ch.em}{scene ? ` · ${scene.label}` : solved ? ' · what changes' : ' · as it is today'}</p>
        <p className="mt-1 text-[17px] leading-snug">{all.map((w, k) => <span key={k} className={k < words || !p.playing ? 'text-white' : 'text-[#6b7075]'}>{w} </span>)}</p>
      </div>
    </>
  )
}

/** the route root: every page, with the pitch above them */
export function PitchRoot() {
  return <><Outlet /><PitchPlayer /></>
}
