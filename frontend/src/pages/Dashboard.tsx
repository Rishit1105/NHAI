import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, FileText, HardHat, Truck, Users } from 'lucide-react'
import { useStore } from '@/lib/store'
import { fmtCh, int, pct } from '@/lib/fmt'
import { TwinView } from '@/twin/TwinView'
import { SevGlyph } from '@/components/Severity'
import CountUp from '@/components/reactbits/CountUp'

const EASE = [0.16, 1, 0.3, 1] as const

export default function Dashboard() {
  const { corridorId, live, review, selectedObs, selectObs, corridors, setFocus } = useStore()
  const st = live[corridorId]
  const nav = useNavigate()
  const c = corridors.find(x => x.id === corridorId)
  const sel = review?.observations.find(o => o.id === selectedObs)
  const is753 = corridorId === 'nh753b'
  const total = review?.observations.length ?? 0
  const pending = review?.observations.filter(o => o.status === 'pending_review').length ?? 0
  const serious = review?.observations.filter(o => o.severity_final === 'Critical' || o.severity_final === 'Major').length ?? 0

  return (
    <div className="mx-auto max-w-[1680px] px-4 pb-6 pt-4 sm:px-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="max-w-[760px]">
          <h1 className="text-balance text-[22px] font-semibold leading-tight tracking-[-0.015em] text-ink">{c?.name ?? 'NH-753B Sagbara – Dediapada – Netrang'}</h1>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-3">
            PRAMAAN reads a highway DPR, checks it against IRC, MoRTH and the contract schedules, and then follows the corridor as it is built.
            {!is753 && ' This corridor follows its real OpenStreetMap alignment; its DPR is a synthetic package generated for demonstration.'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {review && <span className="hidden items-center gap-3 pr-2 text-[12.5px] text-ink-2 lg:flex">
            <span><span className="num font-semibold text-ink">{total}</span> findings</span>
            <span className="flex items-center gap-1"><SevGlyph s="Critical" size={9} /><span className="num font-semibold text-ink">{serious}</span> critical or major</span>
          </span>}
          <Link to="/review" className="btn btn-primary no-underline">Start the review <ArrowRight size={14} /></Link>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <TwinView cid={corridorId} className="h-[calc(100vh-392px)] min-h-[440px]" />

        <aside className="flex min-w-0 flex-col gap-4 xl:h-[calc(100vh-392px)] xl:min-h-[440px]">
          <section className="rounded-xl border border-rule bg-sheet p-4">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-semibold text-ink">On site today</span>
              <span className="sim-tag ml-auto">simulated feed</span>
            </div>
            {st ? <>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="num text-[30px] font-semibold leading-none tracking-[-0.02em] text-ink">{(st.physical * 100).toFixed(1)}%</span>
                <span className="text-[12.5px] text-ink-3">built · plan {pct(st.planned)}</span>
              </div>
              <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-[#eceee9]">
                <motion.div className="absolute inset-y-0 left-0 rounded-full bg-reg" animate={{ width: `${st.physical * 100}%` }} transition={{ duration: 0.8, ease: EASE }} />
                <div className="absolute inset-y-[-2px] w-[2px] bg-ink" style={{ left: `${st.planned * 100}%` }} title="planned" />
              </div>
              <div className={`mt-1.5 text-[12px] ${st.physical < st.planned ? 'text-major-ink' : 'text-ok'}`}>{st.physical < st.planned ? `${((st.planned - st.physical) * 100).toFixed(1)} points behind plan` : `${((st.physical - st.planned) * 100).toFixed(1)} points ahead of plan`}</div>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-rule pt-3">
                {([[Users, st.workers_on_site, 'workers'], [Truck, st.machines_on_site, 'machines'], [HardHat, st.active_fronts, 'work fronts']] as const).map(([I, v, l]) => (
                  <div key={l}><I size={14} className="text-reg" /><div className="num mt-1 text-[17px] font-semibold text-ink"><CountUp to={v} duration={0.6} separator="," /></div><div className="text-[11px] text-ink-3">{l}</div></div>
                ))}
              </div>
            </> : <div className="mt-3 h-28 animate-pulse rounded-lg bg-sheet-2" />}
          </section>

          <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-rule bg-sheet">
            {sel ? (
              <div className="p-4">
                <div className="flex items-center gap-2 text-[12px] font-semibold text-ink-3"><SevGlyph s={sel.severity_final} size={10} />{sel.severity_final} finding · <span className="ch">{fmtCh(sel.ch_from)}</span></div>
                <p className="mt-1.5 text-[14px] font-medium leading-snug text-ink">{sel.title}</p>
                <p className="mt-1 line-clamp-4 text-[12.5px] leading-relaxed text-ink-2">{sel.observation}</p>
                <div className="mt-3 flex gap-2">
                  <button className="btn btn-sm btn-primary" onClick={() => nav(`/observations?obs=${sel.id}`)}><FileText size={13} /> Evidence & test-check</button>
                  <button className="btn btn-sm" onClick={() => selectObs(null)}>Close</button>
                </div>
              </div>
            ) : <>
              <div className="flex items-center px-4 pb-2 pt-3"><span className="text-[13.5px] font-semibold text-ink">Site feed</span><span className="ml-auto text-[11px] text-ink-3">click to fly there</span></div>
              <ul className="min-h-0 flex-1 overflow-y-auto">
                <AnimatePresence initial={false}>
                  {(st?.events ?? []).slice(0, 7).map(e => (
                    <motion.li key={`${e.t}-${e.text}`} layout initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: EASE }}>
                      <button onClick={() => e.ch && setFocus(corridorId, e.ch)} className="flex w-full items-start gap-2.5 px-4 py-1.5 text-left text-[12px] hover:bg-reg-wash">
                        <span className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${e.type === 'complete' ? 'bg-ok' : e.type === 'weather' ? 'bg-adv' : 'bg-reg'}`} />
                        <span className="min-w-0 flex-1 leading-snug text-ink-2">{e.text}</span>
                        <span className="num shrink-0 text-[10.5px] text-ink-3">d{Math.floor(e.day)}</span>
                      </button>
                    </motion.li>
                  ))}
                </AnimatePresence>
                {st && st.events.length === 0 && <li className="px-4 py-4 text-[12px] text-ink-3">Crews mobilising, layers completing and weather holds appear here as the clock runs.</li>}
              </ul>
              {review && <div className="border-t border-rule px-4 py-2.5 text-[12px] text-ink-3">Pins on the twin are DPR findings at their chainage. <span className="num font-semibold text-reg">{pending}</span> await test-check.</div>}
            </>}
          </section>
        </aside>
      </div>

      <Pipeline />
    </div>
  )
}

/* -------------------------------------------------------------- how it works */

function Pipeline() {
  const { review, live, corridorId } = useStore()
  const st = live[corridorId]
  const area = (a: string) => review?.observations.filter(o => o.area === a).length
  const checked = review ? review.observations.filter(o => o.status !== 'pending_review').length : 0
  const steps = useMemo(() => [
    { k: 'Read', to: '/review/extract', metric: review ? `${int(review.summary.entities)} values traced` : '…', problem: 'Hundreds of DPR pages are re-keyed by hand before any check can start.', fix: 'Every file is classified and every value extracted with the page or cell it came from.' },
    { k: 'Engineering', to: '/review/technical', metric: `${area('technical') ?? '…'} findings`, problem: 'IRC limits on curves, gradients and clearances are checked by sampling.', fix: 'Each alignment element and design value is tested against the clause it must meet.' },
    { k: 'Schedules', to: '/review/schedules', metric: `${area('schedule') ?? '…'} findings`, problem: 'Contract schedules and drawings disagree, and it surfaces as a dispute.', fix: 'TCS segments, side roads and structures are reconciled across every document.' },
    { k: 'Completeness', to: '/review/completeness', metric: `${area('completeness') ?? '…'} findings`, problem: 'Structure counts and project extents differ between documents.', fix: 'Inventories and extents are matched document to document, with both sources shown.' },
    { k: 'Cost', to: '/review/cost', metric: `${area('cost') ?? '…'} findings`, problem: 'The cost abstract and the cost workbook drift apart unnoticed.', fix: 'Arithmetic is recomputed and the workbook’s formulas audited line by line.' },
    { k: 'Officer sign-off', to: '/observations', metric: review ? `${checked} of ${review.observations.length} test-checked` : '…', problem: 'Machine output carries no accountability on its own.', fix: 'The reviewing officer accepts, modifies or rejects each finding against its evidence, on an audit trail.' },
    { k: 'Build tracking', to: '/progress', metric: st ? `${pct(st.physical)} built` : '…', problem: 'Progress reports arrive late and cannot be checked against the design.', fix: 'A 3-D twin of the corridor shows each layer, structure and crew as work advances.' },
  ], [review, st, checked])

  const [i, setI] = useState(0)
  const hold = useRef(false)
  useEffect(() => {
    const t = window.setInterval(() => { if (!hold.current) setI(v => (v + 1) % steps.length) }, 4800)
    return () => window.clearInterval(t)
  }, [steps.length])
  const cur = steps[i]

  return (
    <section className="mt-4 rounded-xl border border-rule bg-sheet px-5 pb-4 pt-3.5" onMouseEnter={() => { hold.current = true }} onMouseLeave={() => { hold.current = false }}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[15px] font-semibold text-ink">From DPR to delivered road, one problem at a time</h2>
        <span className="hidden text-[12px] text-ink-3 sm:block">Pick a step to see what it solves</span>
      </div>

      <ol className="relative mt-3 grid grid-cols-7">
        <span className="absolute left-[7%] right-[7%] top-[9px] h-[2px] bg-rule" aria-hidden />
        <motion.span className="absolute left-[7%] top-[9px] h-[2px] bg-reg" aria-hidden animate={{ width: `${(i / (steps.length - 1)) * 86}%` }} transition={{ duration: 0.6, ease: EASE }} />
        {steps.map((s, k) => (
          <li key={s.k} className="relative flex flex-col items-center">
            <button onClick={() => setI(k)} className="group flex flex-col items-center gap-2 px-1 text-center" aria-current={k === i}>
              <span className={`relative z-10 grid h-5 w-5 place-items-center rounded-full border-2 transition-colors ${k <= i ? 'border-reg bg-reg' : 'border-rule-2 bg-sheet group-hover:border-reg'}`}>
                {k === i && <motion.span layoutId="pipe-ring" className="absolute -inset-[5px] rounded-full border-2 border-reg/30" />}
              </span>
              <span className={`text-[12.5px] leading-tight sm:text-[13px] ${k === i ? 'font-semibold text-ink' : 'text-ink-2 group-hover:text-ink'}`}>{s.k}</span>
              <span className="hidden text-[11px] text-ink-3 lg:block">{s.metric}</span>
            </button>
          </li>
        ))}
      </ol>

      <AnimatePresence mode="wait">
        <motion.div key={cur.k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.28, ease: EASE }}
          className="mt-3 grid grid-cols-1 items-center gap-3 rounded-lg bg-sheet-2 px-4 py-3 md:grid-cols-[1fr_auto_1fr_auto] md:gap-5">
          <div><div className="text-[11.5px] font-semibold text-major-ink">Problem</div><div className="mt-0.5 text-[13.5px] leading-snug text-ink">{cur.problem}</div></div>
          <ArrowRight size={16} className="hidden text-ink-4 md:block" />
          <div><div className="text-[11.5px] font-semibold text-reg">PRAMAAN</div><div className="mt-0.5 text-[13.5px] leading-snug text-ink">{cur.fix}</div></div>
          <Link to={cur.to} className="btn shrink-0 no-underline">Open <ArrowRight size={13} /></Link>
        </motion.div>
      </AnimatePresence>
    </section>
  )
}
