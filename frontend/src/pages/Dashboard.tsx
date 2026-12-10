import { T } from '@/components/Common'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, X } from 'lucide-react'
import { useStore } from '@/lib/store'
import type { Severity } from '@/lib/api'
import { fmtCh, fmtRange, int, pct } from '@/lib/fmt'
import { TwinView } from '@/twin/TwinView'
import { H1 } from '@/components/Common'
import { SevGlyph, SEVERITIES, SEV_HEX } from '@/components/Severity'

const EASE = [0.16, 1, 0.3, 1] as const
const RANK: Record<Severity, number> = { Critical: 0, Major: 1, Minor: 2, Advisory: 3 }

/** The corridor fills the screen; what the appraisal found floats over it. */
export default function Dashboard() {
  const { corridorId, live, review, selectedObs, selectObs, corridors, setFocus } = useStore()
  const st = live[corridorId]
  const nav = useNavigate()
  const c = corridors.find(x => x.id === corridorId)
  const obs = useMemo(() => review?.observations ?? [], [review])
  const sel = obs.find(o => o.id === selectedObs)
  const worst = useMemo(() => [...obs].filter(o => o.ch_from !== null).sort((a, b) => RANK[a.severity_final] - RANK[b.severity_final] || b.confidence - a.confidence).slice(0, 4), [obs])
  const gap = st ? (st.physical - st.planned) * 100 : 0

  return (
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-[620px]">
      <div className="relative flex flex-col lg:block lg:min-h-0 lg:flex-1">
        <div className="h-[56vh] lg:absolute lg:inset-0 lg:h-auto"><TwinView cid={corridorId} full /></div>

        <div className="pointer-events-none flex flex-col gap-3 p-4 lg:absolute lg:bottom-[104px] lg:left-0 lg:top-0 lg:w-[404px]">
          <section className="plate pointer-events-auto shrink-0 p-5">
            <h1 className={`${H1} !text-[30px]`}>{c?.name ?? 'No corridor loaded'}</h1>
            {c && <p className="mt-1.5 text-[13px] text-ink-3">{(c.length_m / 1000).toFixed(0)} km in {c.state}{c.id !== 'nh753b' && <span className="sim-tag ml-2">synthetic DPR</span>}</p>}
            {review ? <>
              <div className="mt-4 flex items-end gap-3">
                <span className="num text-[54px] font-semibold leading-[0.85] tracking-[-0.05em] text-ink">{obs.length}</span>
                <span className="pb-0.5 text-[14px] leading-tight text-ink-2">findings in the DPR,<br />each with its source page</span>
              </div>
              <div className="mt-4 flex h-2 gap-[2px]" aria-hidden>{SEVERITIES.map(s => { const n = obs.filter(o => o.severity_final === s).length; return n > 0 && <span key={s} style={{ flex: n, background: SEV_HEX[s] }} /> })}</div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{SEVERITIES.map(s => <Link key={s} to={`/observations?sev=${s}`} className="flex items-center gap-1.5 text-[12.5px] text-ink-2 no-underline hover:text-ink"><SevGlyph s={s} size={10} /><span className="num font-semibold text-ink">{obs.filter(o => o.severity_final === s).length}</span>{s}</Link>)}</div>
            </> : <div className="skeleton mt-5 h-20" />}
            <div className="mt-5 flex gap-2"><Link to="/review" className="btn btn-primary no-underline">Start the review <ArrowRight size={14} /></Link><Link to="/brief" className="btn no-underline">One-page brief</Link></div>
          </section>

          <section className="plate pointer-events-auto flex min-h-0 flex-col overflow-hidden">
            {sel ? (
              <div className="overflow-y-auto p-5">
                <div className="flex items-center gap-2 text-[12.5px] text-ink-2"><SevGlyph s={sel.severity_final} size={10} />{sel.severity_final}{sel.ch_from !== null && <span className="ch">{fmtCh(sel.ch_from)}</span>}<button className="ml-auto text-ink-3 hover:text-ink" onClick={() => selectObs(null)} aria-label="Close this finding"><X size={16} /></button></div>
                <p className="mt-2 text-[17px] font-semibold leading-snug tracking-[-0.015em] text-ink">{sel.title}</p>
                <p className="mt-1.5 line-clamp-4 text-[13px] leading-relaxed text-ink-2">{sel.observation}</p>
                <button className="btn btn-primary mt-4" onClick={() => nav(`/observations?obs=${sel.id}`)}>Open the evidence <ArrowRight size={14} /></button>
              </div>
            ) : worst.length > 0 && <>
              <h2 className="shrink-0 px-5 pb-1.5 pt-3.5 text-[14px] font-semibold text-ink"><T>Look at these first</T></h2>
              <ul className="min-h-0 overflow-y-auto pb-1">{worst.map(o => (
                <li key={o.id}><button onClick={() => { selectObs(o.id); setFocus(corridorId, o.ch_from!) }} className="flex w-full items-start gap-3 border-t border-rule px-5 py-2 text-left hover:bg-reg-wash">
                  <span className="mt-1"><SevGlyph s={o.severity_final} size={10} /></span><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium text-ink">{o.title}</span><span className="ch text-[12px] text-ink-3">{fmtRange(o.ch_from!, o.ch_to)}</span></span>
                </button></li>
              ))}</ul>
            </>}
          </section>
        </div>

        <aside className="px-4 pb-4 lg:absolute lg:right-0 lg:top-[52px] lg:w-[276px] lg:pl-0 lg:pr-3">
          <section className="plate p-4">
            <div className="flex items-center"><h2 className="text-[14px] font-semibold text-ink">On site today</h2><span className="sim-tag ml-auto">simulated</span></div>
            {st ? <>
              <div className="mt-3 flex items-baseline gap-2"><span className="num text-[34px] font-semibold leading-none tracking-[-0.04em] text-ink">{pct(st.physical)}</span><span className="text-[13px] text-ink-2">built</span></div>
              <div className="relative mt-3 h-1.5 bg-rule"><motion.div className="absolute inset-y-0 left-0 bg-saf" animate={{ width: `${st.physical * 100}%` }} transition={{ duration: 0.8, ease: EASE }} /><div className="absolute -inset-y-1 w-[2px] bg-ink" style={{ left: `${st.planned * 100}%` }} title={`Planned ${pct(st.planned)}`} /></div>
              <p className={`mt-2 text-[12.5px] ${gap < 0 ? 'text-major-ink' : 'text-ok'}`}>{Math.abs(gap).toFixed(1)} points {gap < 0 ? 'behind' : 'ahead of'} plan</p>
              <p className="mt-1 text-[12.5px] text-ink-2"><b className="num text-ink">{int(st.workers_on_site)}</b> workers, <b className="num text-ink">{int(st.machines_on_site)}</b> machines</p>
              {st.events.length > 0 && <ul className="mt-3 border-t border-rule pt-1.5"><AnimatePresence initial={false} mode="popLayout">{st.events.slice(0, 3).map(e => (
                <motion.li key={`${e.t}-${e.text}`} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: EASE }}>
                  <button onClick={() => e.ch && setFocus(corridorId, e.ch)} className="block w-full py-1 text-left text-[12.5px] leading-snug text-ink-2 hover:text-ink">{e.text}</button>
                </motion.li>
              ))}</AnimatePresence></ul>}
              <Link to="/progress" className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold no-underline hover:underline">Live site <ArrowRight size={13} /></Link>
            </> : <div className="skeleton mt-3 h-28" />}
          </section>
        </aside>
      </div>
      <Steps />
    </div>
  )
}

/** the appraisal, in the order it happens */
function Steps() {
  const { review, live, corridorId } = useStore()
  const st = live[corridorId]
  const area = (a: string) => review ? `${review.observations.filter(o => o.area === a).length} findings` : ''
  const checked = review?.observations.filter(o => o.status !== 'pending_review').length
  const steps = [
    ['Read', '/review/extract', review ? `${int(review.summary.entities)} values` : ''], ['Engineering', '/review/technical', area('technical')], ['Schedules', '/review/schedules', area('schedule')],
    ['Completeness', '/review/completeness', area('completeness')], ['Cost', '/review/cost', area('cost')], ['Sign-off', '/observations', review ? `${checked} of ${review.observations.length} decided` : ''], ['Build', '/progress', st ? `${pct(st.physical)} built` : ''],
  ]
  return (
    <nav aria-label="The appraisal, step by step" className="grid shrink-0 grid-cols-2 border-t border-rule-2 bg-sheet sm:grid-cols-4 lg:grid-cols-7">
      {steps.map(([l, to, m]) => (
        <Link key={l} to={to} className="group border-r border-rule px-4 py-3 text-ink no-underline last:border-0 hover:bg-ink hover:text-sheet">
          <span className="block text-[14px] font-semibold">{l}</span><span className="num block h-[18px] text-[12px] text-ink-3 group-hover:text-sheet">{m}</span>
        </Link>
      ))}
    </nav>
  )
}
