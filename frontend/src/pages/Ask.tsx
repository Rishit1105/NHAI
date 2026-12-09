import { useT } from '@/lib/i18n'
import { Entities } from '@/components/Entities'
import { Mic } from '@/components/Mic'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Search } from 'lucide-react'
import type { Evidence, Severity } from '@/lib/api'
import { useStore } from '@/lib/store'
import { H1, openEvidence, T } from '@/components/Common'
import { EvidenceViewer } from '@/components/Evidence'
import { SevGlyph } from '@/components/Severity'
import { useJson } from '@/twins/shared'

interface Answer { head: string; cells: string[]; header: string[]; doc_title: string; page: number | null; sheet: string | null; cell: string | null; evidence: Evidence; findings: { id: string; title: string; severity: Severity }[] }
interface Reply { answers: Answer[]; found: number; missing: string[]; asked: string[]; lines: number; documents: number; q: string }

const TRY = ['What is the design speed?', 'How thick is the DBM?', 'What does land acquisition cost?', 'How many vehicular underpasses are there?', 'Which curve is at 11+300?', 'What deviates from the manual?']
const title = (t: string) => t.replace(/ SYNTHETIC$/, '').replace(/ \([^)]*\)$/, '')

/** Questions answered by the DPR's own lines, each shown on its page. No model writes the answer. */
export default function Ask() {
  const { corridorId, uploadId } = useStore()
  const cid = uploadId ?? corridorId
  const t = useT()
  const [sp, setSp] = useSearchParams()
  const q = sp.get('q') ?? ''
  const [text, setText] = useState(q)
  const [pick, setPick] = useState(0)
  const box = useRef<HTMLInputElement>(null)
  const r = useJson<Reply>(q ? `/api/ask?cid=${cid}&q=${encodeURIComponent(q)}` : null)
  useEffect(() => { setText(q); setPick(0) }, [q, cid])
  useEffect(() => { box.current?.focus() }, [])
  const go = (s: string) => { if (s.trim()) setSp({ q: s.trim().slice(0, 300) }) }
  const d = q ? r.data : undefined
  const cur = d?.answers[pick]
  const items = useMemo(() => (cur ? [cur.evidence] : []), [cur])
  const choose = (i: number, a: Answer) => { setPick(i); if (window.innerWidth < 1024) openEvidence(a.evidence, q) }

  return (
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-[560px] lg:flex-row">
      <section className={`flex min-w-0 flex-col px-6 pb-20 pt-7 lg:overflow-y-auto ${cur ? 'lg:w-[460px] lg:shrink-0 xl:w-[520px]' : 'mx-auto w-full max-w-[820px] lg:pt-[12vh]'}`}>
        <h1 className={H1}><T>Ask the DPR</T></h1>
        <form className="mt-5 flex gap-2" onSubmit={e => { e.preventDefault(); go(text) }}>
          <label className="relative min-w-0 flex-1"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input ref={box} className="field !h-12 w-full !pl-10 !text-[16px]" value={text} maxLength={300} onChange={e => setText(e.target.value)} placeholder={t('Type a question or a chainage')} aria-label="Question" /></label>
          <Mic onText={t => { setText(t); go(t) }} />
          <button className="btn btn-primary !h-12 !px-4" disabled={!text.trim()} aria-label="Ask"><ArrowRight size={18} /></button>
        </form>

        {!q && <>
          <p className="mt-3 text-[14.5px] text-ink-2"><T>Every answer is a line from the DPR, shown on its page.</T> You can also speak the question: it is turned into text on this machine. English works well; Hindi speech comes out only roughly with this small model.</p>
          <ul className="mt-8 border-t border-rule-2">{TRY.map(s => <li key={s}><button onClick={() => go(s)} className="group flex w-full items-center justify-between border-b border-rule py-3.5 text-left text-[16px] text-ink hover:bg-sheet"><span>{s}</span><ArrowRight size={16} className="text-ink-4 transition-transform group-hover:translate-x-1 group-hover:text-ink" /></button></li>)}</ul>
          <Entities cid={cid} onAsk={t => { setText(t); go(t) }} />
        </>}
        {q && !d && !r.error && <div className="mt-6 grid gap-3">{[0, 1, 2].map(i => <div key={i} className="skeleton h-24" />)}</div>}
        {r.error && q && <p className="mt-6 text-[15px] text-ink-2">The question could not be answered. Check that this corridor has a DPR, then try again.</p>}
        {d && d.answers.length === 0 && (
          <div className="mt-7 border-t-2 border-ink pt-5">
            <h2 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">The DPR does not say</h2>
            <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{d.missing.length ? <>None of its <span className="num">{d.lines.toLocaleString('en-IN')}</span> lines mention {d.missing.slice(0, 4).map((w, i) => <span key={w}>{i > 0 && ' or '}<b className="font-semibold text-ink">{w}</b></span>)}.</> : 'No single line holds everything you asked for. Try fewer words.'}</p>
            <button className="btn mt-4" onClick={() => setSp({})}>See example questions</button>
          </div>
        )}
        {d && d.answers.length > 0 && <div className="mt-6 grid gap-2">
          {d.answers.map((a, i) => (
            <div key={i} className={`border transition-colors ${i === pick ? 'border-ink bg-sheet' : 'border-rule bg-transparent hover:border-rule-2'}`}>
              <button onClick={() => choose(i, a)} aria-pressed={i === pick} className="block w-full px-4 pb-3 pt-3 text-left">
                <Body a={a} big={i === 0} />
                <span className="mt-2.5 block text-[12.5px] text-ink-3">{title(a.doc_title)}, {a.sheet ? `${a.sheet}, row ${(a.cell ?? '').split(',')[0].replace(/\D/g, '')}` : `page ${a.page}`}{a.head && a.head !== a.sheet && ` · ${a.head}`}</span>
              </button>
              {a.findings.map(f => <Link key={f.id} to={`/observations?obs=${f.id}`} className="flex items-center gap-2 border-t border-rule px-4 py-2 text-[12.5px] font-medium text-ink no-underline hover:bg-paper"><SevGlyph s={f.severity} size={10} /><span className="min-w-0 flex-1 truncate">{f.title}</span><ArrowRight size={13} /></Link>)}
            </div>
          ))}
          {d.found > d.answers.length && <p className="mt-2 text-[13px] text-ink-3">The closest {d.answers.length} of <span className="num">{d.found}</span> matching lines.</p>}
        </div>}
      </section>
      {cur && <section className="hidden min-w-0 flex-1 border-l border-rule-2 lg:block"><EvidenceViewer items={items} /></section>}
    </div>
  )
}

/** a sentence as a sentence; a table row as its columns */
function Body({ a, big }: { a: Answer; big: boolean }) {
  if (a.cells.length === 1) return <span className={`block leading-snug text-ink ${big ? 'text-[17px]' : 'text-[14.5px]'}`}>{a.cells[0]}</span>
  const pairs = a.cells.map((c, i) => [a.header[i] ?? '', c] as const).filter(([h]) => !/^(sr|sl|s\.?no|item)\.?$/i.test(h))
  if (pairs.length <= 2 && pairs.every(([, c]) => c.length < 70))
    return <span className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1"><span className="text-[14.5px] text-ink-2">{pairs[0][1].replace(/\s*:$/, '')}</span><span className={`num font-semibold tracking-[-0.03em] text-ink ${big ? 'text-[28px] leading-tight' : 'text-[18px]'}`}>{pairs[1]?.[1]}</span></span>
  return <span className="flex flex-wrap gap-x-5 gap-y-2">{pairs.map(([h, c], i) => <span key={i} className="min-w-0"><span className="block text-[11.5px] text-ink-3">{h}</span><span className={`block font-semibold text-ink ${big ? 'text-[16px]' : 'text-[14px]'}`}>{c}</span></span>)}</span>
}
