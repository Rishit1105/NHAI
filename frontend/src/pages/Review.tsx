import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, Check, FileSpreadsheet, FileText, Map as MapIcon, Maximize2, Presentation, X } from 'lucide-react'
import { api, type Observation, type Severity } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh, fmtRange, int } from '@/lib/fmt'
import { Src } from '@/components/Common'
import { SevGlyph, SEVERITIES } from '@/components/Severity'
import CountUp from '@/components/reactbits/CountUp'

const FULL = {
  extract: lazy(() => import('./Documents')),
  technical: lazy(() => import('./Technical')),
  schedules: lazy(() => import('./Schedules')),
  completeness: lazy(() => import('./Completeness')),
  cost: lazy(() => import('./Cost')),
}
type StepKey = keyof typeof FULL

export const STEPS: { key: StepKey; label: string; area?: string; problem: string; does: string }[] = [
  {
    key: 'extract', label: 'Read & extract',
    problem: 'A DPR package runs to 500+ pages of PDFs, spreadsheets, a KMZ and slides. Reviewers re-key values by hand before they can check anything.',
    does: 'Every file is classified by role and every value is pulled with its page and box, or sheet and cell, so any number opens its own source.',
  },
  {
    key: 'technical', label: 'Engineering checks', area: 'technical',
    problem: 'Curve radii, transitions, gradients, clearances and pavement crust each have IRC limits. Checked by hand, sampling lets breaches through.',
    does: 'Every alignment element and design value is tested against the clause it must meet. Only breaches become findings, each citing its clause.',
  },
  {
    key: 'schedules', label: 'Schedule cross-check', area: 'schedule',
    problem: 'The TCS schedule, Schedule B and the drawings are prepared separately. Chainage gaps and mismatched road lengths surface later as disputes.',
    does: 'Segment arithmetic, chainage continuity, service and slip roads, separators and grade-separated structures are reconciled across documents.',
  },
  {
    key: 'completeness', label: 'Completeness', area: 'completeness',
    problem: 'Structure counts, project length and junction lists differ between Schedule A, Schedule B and the DPR, and nobody notices until execution.',
    does: 'Inventories, totals and extents are matched document against document; each inconsistency is listed with both sources.',
  },
  {
    key: 'cost', label: 'Cost & BOQ', area: 'cost',
    problem: 'The DPR cost abstract and the cost workbook drift apart; broken formulas and hard-typed totals hide inside spreadsheets.',
    does: 'Abstract arithmetic is recomputed, compared line by line with the workbook, and the workbook’s formulas are audited.',
  },
]

const RANK: Record<Severity, number> = { Critical: 0, Major: 1, Minor: 2, Advisory: 3 }
const ICON: Record<string, any> = { pdf: FileText, xlsx: FileSpreadsheet, kmz: MapIcon, kml: MapIcon, pptx: Presentation }
const EASE = [0.16, 1, 0.3, 1] as const

export default function Review() {
  const { step = 'extract' } = useParams()
  const [sp, setSp] = useSearchParams()
  const nav = useNavigate()
  const review = useStore(s => s.review)
  const idx = Math.max(0, STEPS.findIndex(s => s.key === step))
  const cur = STEPS[idx]
  const full = sp.get('full') === '1'
  const Full = FULL[cur.key]

  const stats = useMemo(() => {
    const out: Record<string, { checks: number; passed: number; obs: Observation[] }> = {}
    for (const s of STEPS) {
      if (!s.area) continue
      const rules = (review?.rules ?? []).filter(r => r.area === s.area)
      out[s.key] = {
        checks: rules.reduce((a, r) => a + r.checks, 0), passed: rules.reduce((a, r) => a + r.passed, 0),
        obs: (review?.observations ?? []).filter(o => o.area === s.area),
      }
    }
    return out
  }, [review])

  const go = (k: StepKey) => nav(`/review/${k}`)

  return (
    <div className="mx-auto flex h-full max-w-[1680px] flex-col px-4 pb-5 pt-4 sm:px-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">DPR review</h1>
          <p className="mt-0.5 text-[13px] text-ink-3">
            {review ? <>{review.synthetic ? 'Synthetic DPR package' : 'NH-753B package'}: <span className="num text-ink-2">{review.summary.documents}</span> documents, <span className="num text-ink-2">{review.summary.pages}</span> pages, read and checked in <span className="num text-ink-2">{review.summary.seconds.toFixed(1)} s</span>. Five steps, one question each.</> : 'Loading the review…'}
          </p>
        </div>
      </div>

      {/* the five steps */}
      <ol className="mt-4 flex overflow-hidden rounded-xl border border-rule bg-sheet">
        {STEPS.map((s, i) => {
          const on = i === idx
          const n = s.area ? stats[s.key]?.obs.length : undefined
          const done = i < idx
          return (
            <li key={s.key} className={`relative min-w-0 border-r border-rule last:border-0 ${on ? 'flex-[4] md:flex-1' : 'flex-1'}`}>
              <button onClick={() => go(s.key)} className={`relative flex w-full items-center gap-2.5 px-3 py-3 text-left transition-colors sm:px-4 ${on ? 'bg-reg-wash' : 'hover:bg-sheet-2'}`}>
                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11.5px] font-semibold transition-colors ${on ? 'bg-reg text-white' : done ? 'bg-reg-tint text-reg' : 'border border-rule-2 text-ink-3'}`}>
                  {done ? <Check size={13} strokeWidth={2.5} /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className={`truncate text-[13px] ${on ? 'block font-semibold text-ink' : 'hidden text-ink-2 md:block'}`}>{s.label}</span>
                  <span className="hidden text-[11.5px] text-ink-3 md:block">{s.area ? <><span className="num">{n ?? '…'}</span> findings</> : review ? <><span className="num">{int(review.summary.entities)}</span> values read</> : '…'}</span>
                </span>
                {on && <motion.span layoutId="step-ink" className="absolute inset-x-0 bottom-0 h-[2.5px] bg-reg" transition={{ type: 'spring', stiffness: 480, damping: 40 }} />}
              </button>
            </li>
          )
        })}
      </ol>

      <AnimatePresence mode="wait">
        <motion.div key={cur.key} initial={{ opacity: 0, y: 10, filter: 'blur(3px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }}
          transition={{ duration: 0.34, ease: EASE }} className="mt-4 grid grid-cols-1 gap-4 lg:h-[calc(100vh-246px)] lg:min-h-[540px] lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)_minmax(0,1.1fr)]">
          {/* why */}
          <section className="flex min-h-0 flex-col overflow-y-auto rounded-xl border border-rule bg-sheet p-5">
            <div className="text-[12px] font-semibold text-major-ink">The problem</div>
            <p className="mt-1.5 text-[15.5px] leading-[1.5] text-ink">{cur.problem}</p>
            <div className="mt-5 text-[12px] font-semibold text-reg">What PRAMAAN does</div>
            <p className="mt-1.5 text-[14px] leading-[1.55] text-ink-2">{cur.does}</p>
            <div className="mt-auto pt-6">
              <Kpis k={cur.key} stats={stats[cur.key]} />
              <div className="mt-5 flex flex-wrap gap-2">
                <button className="btn" onClick={() => setSp({ full: '1' })}><Maximize2 size={14} /> Full analysis</button>
                {idx < STEPS.length - 1
                  ? <button className="btn btn-primary" onClick={() => go(STEPS[idx + 1].key)}>Next: {STEPS[idx + 1].label} <ArrowRight size={14} /></button>
                  : <Link to="/observations" className="btn btn-primary no-underline">Test-check the findings <ArrowRight size={14} /></Link>}
              </div>
            </div>
          </section>

          {/* what was checked */}
          <section className="flex min-h-0 flex-col rounded-xl border border-rule bg-sheet">
            <div className="flex items-center border-b border-rule px-5 py-3">
              <span className="text-[13.5px] font-semibold text-ink">{cur.key === 'extract' ? 'Documents read' : 'What was checked'}</span>
              <span className="ml-auto text-[11.5px] text-ink-3">{cur.key === 'extract' ? 'role · pages · values' : 'passed / checked'}</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {cur.key === 'extract' ? <DocList /> : <RuleBars area={cur.area!} />}
            </div>
          </section>

          {/* what it found */}
          <section className="flex min-h-0 flex-col rounded-xl border border-rule bg-sheet">
            <div className="flex items-center border-b border-rule px-5 py-3">
              <span className="text-[13.5px] font-semibold text-ink">{cur.key === 'extract' ? 'Read from the DPR, with source' : 'Most serious findings'}</span>
              {cur.area && <Link to={`/observations?area=${cur.area}`} className="ml-auto flex items-center gap-1 text-[12px] no-underline hover:underline">All {stats[cur.key]?.obs.length ?? ''} <ArrowRight size={12} /></Link>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {cur.key === 'extract' ? <Facts /> : <TopFindings obs={stats[cur.key]?.obs ?? []} />}
            </div>
          </section>
        </motion.div>
      </AnimatePresence>

      {/* details on demand */}
      <AnimatePresence>
        {full && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-ink/20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSp({})} />
            <motion.aside role="dialog" aria-label={`${cur.label}: full analysis`} className="fixed inset-y-0 right-0 z-50 flex w-[min(1280px,96vw)] flex-col border-l border-rule bg-paper shadow-[-16px_0_48px_rgba(24,33,45,0.16)]"
              initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 80, opacity: 0 }} transition={{ duration: 0.38, ease: EASE }}>
              <div className="flex items-center gap-3 border-b border-rule bg-sheet px-5 py-3">
                <span className="text-[14px] font-semibold text-ink">{cur.label}</span><span className="text-[12px] text-ink-3">full analysis</span>
                <button className="btn btn-ghost btn-sm ml-auto" onClick={() => setSp({})} aria-label="Close"><X size={16} /></button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <Suspense fallback={<div className="p-8 text-[13px] text-ink-3">Loading…</div>}><Full /></Suspense>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

function Kpis({ k, stats }: { k: StepKey; stats?: { checks: number; passed: number; obs: Observation[] } }) {
  const review = useStore(s => s.review)
  const items: [string, number, string?][] = k === 'extract'
    ? [['documents', review?.summary.documents ?? 0], ['pages', review?.summary.pages ?? 0], ['values traced', review?.summary.entities ?? 0]]
    : stats ? [['checks run', stats.checks], ['passed', Math.round((stats.passed / Math.max(1, stats.checks)) * 100), '%'], ['critical + major', stats.obs.filter(o => o.severity_final === 'Critical' || o.severity_final === 'Major').length]] : []
  return (
    <div className="grid grid-cols-3 divide-x divide-rule border-y border-rule">
      {items.map(([l, v, suf]) => (
        <div key={l} className="px-3 py-3 first:pl-0">
          <div className="num text-[24px] font-semibold leading-none tracking-[-0.02em] text-ink"><CountUp to={v} duration={0.9} separator="," />{suf}</div>
          <div className="mt-1.5 text-[11.5px] text-ink-3">{l}</div>
        </div>
      ))}
    </div>
  )
}

function RuleBars({ area }: { area: string }) {
  const rules = (useStore(s => s.review?.rules) ?? []).filter(r => r.area === area)
  return (
    <ul>
      {rules.map((r, i) => {
        const p = r.passed / Math.max(1, r.checks)
        return (
          <li key={r.id} className="border-b border-[#eceeea] px-5 py-2 last:border-0" title={`${r.id} · ${r.clause.code} ${r.clause.clause}
${r.description}`}>
            <div className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{r.title}</span>
              <span className="num shrink-0 text-[12px] text-ink-3">{r.passed}/{r.checks}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2.5">
              <span className="relative h-[6px] flex-1 overflow-hidden rounded-full bg-[#eceee9]">
                <motion.span className="absolute inset-y-0 left-0 rounded-full bg-reg" initial={{ width: 0 }} animate={{ width: `${p * 100}%` }} transition={{ duration: 0.7, delay: 0.08 + i * 0.035, ease: EASE }} />
              </span>
              <span className={`w-[76px] shrink-0 text-right text-[11.5px] ${r.observations ? 'font-semibold text-major-ink' : 'text-ok'}`}>{r.observations ? `${r.observations} finding${r.observations > 1 ? 's' : ''}` : 'all clear'}</span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function TopFindings({ obs }: { obs: Observation[] }) {
  const nav = useNavigate()
  const { selectObs, setFocus, corridorId } = useStore()
  const top = [...obs].sort((a, b) => RANK[a.severity_final] - RANK[b.severity_final] || b.confidence - a.confidence).slice(0, 6)
  const counts = SEVERITIES.map(s => [s, obs.filter(o => o.severity_final === s).length] as const)
  return (
    <div>
      <div className="flex gap-4 border-b border-[#eceeea] px-5 py-2.5 text-[12px] text-ink-2">
        {counts.map(([s, n]) => <span key={s} className="flex items-center gap-1.5"><SevGlyph s={s} size={10} />{s}<span className="num font-semibold text-ink">{n}</span></span>)}
      </div>
      {top.map((o, i) => (
        <motion.button key={o.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, delay: 0.1 + i * 0.05, ease: EASE }}
          onClick={() => { selectObs(o.id); if (o.ch_from !== null) setFocus(corridorId, o.ch_from); nav(`/observations?obs=${o.id}`) }}
          className="group flex w-full items-start gap-3 border-b border-[#eceeea] px-5 py-3 text-left last:border-0 hover:bg-reg-wash">
          <span className="mt-[3px]"><SevGlyph s={o.severity_final} size={11} /></span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 block text-[13px] font-medium leading-snug text-ink">{o.title}</span>
            <span className="mt-1 block text-[11.5px] text-ink-3">{o.ch_from !== null && <><span className="ch">{fmtRange(o.ch_from, o.ch_to)}</span> · </>}{o.requirement.code} {o.requirement.clause}</span>
          </span>
          <ArrowRight size={14} className="mt-1 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5 group-hover:text-reg" />
        </motion.button>
      ))}
      {obs.length === 0 && <div className="px-5 py-8 text-[13px] text-ink-3">Every check in this step passed.</div>}
    </div>
  )
}

function DocList() {
  const docs = (useStore(s => s.review?.package.documents) ?? []) as any[]
  return (
    <ul>
      {docs.map((d, i) => {
        const I = ICON[d.ext] ?? FileText
        return (
          <motion.li key={d.file} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: i * 0.03 }} className="flex items-center gap-3 border-b border-[#eceeea] px-5 py-2.5 last:border-0">
            <I size={16} strokeWidth={1.7} className="shrink-0 text-reg" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] text-ink">{d.role_label}</span>
              <span className="block truncate text-[11px] text-ink-3">{d.file}</span>
            </span>
            <span className="num shrink-0 text-right text-[11.5px] text-ink-3">{d.pages ? `${d.pages} pages` : d.ext.toUpperCase()}{(() => { const n = typeof d.entities === 'number' ? d.entities : Object.values(d.entities ?? {}).reduce((a: number, v: any) => a + (typeof v === 'number' ? v : 0), 0); return n ? <><br /><span className="text-ink-2">{int(n)} items</span></> : null })()}</span>
          </motion.li>
        )
      })}
    </ul>
  )
}

function Facts() {
  const [sb, setSb] = useState<any>(null)
  const [dm, setDm] = useState<any>(null)
  useEffect(() => { api.extracted('schedule_b').then(setSb).catch(() => {}); api.extracted('dpr_main').then(setDm).catch(() => {}) }, [])
  if (!sb || !dm) return <div className="m-5 h-40 animate-pulse rounded-lg bg-sheet-2" />
  const v = (f: any, unit: string) => (f && f.value != null ? `${f.value} ${unit}` : null)
  const tpc = dm.cost_totals?.TPC
  const facts = ([
    ['Project extent', sb.extent ? <span className="ch">{fmtCh(sb.extent.from)} – {fmtCh(sb.extent.to)}</span> : null, sb.extent?.ev],
    ['Design speed', v(sb.design_speed, 'km/h'), sb.design_speed?.ev],
    ['Paved carriageway', sb.paved_width_open?.value != null ? `${sb.paved_width_open.value} m open · ${sb.paved_width_builtup?.value ?? '–'} m built-up` : null, sb.paved_width_open?.ev],
    ['Design traffic, Schedule B minimum', v(sb.min_msa, 'msa'), sb.min_msa?.ev],
    ['Design traffic computed in DPR', v(dm.msa_computed, 'msa'), dm.msa_computed?.ev],
    ['Road length (DPR Table 6-2)', v(dm.key_features?.road_length, 'km'), dm.key_features?.road_length?.ev],
    ['Total project cost', tpc?.amount ? `₹${(tpc.amount / 1e7).toFixed(2)} Cr` : null, tpc?.ev],
  ] as [string, React.ReactNode, any][]).filter(f => f[1] != null)
  return (
    <div>
      <p className="px-5 pt-3 text-[12px] text-ink-3">Click a value to open the page or cell it was read from.</p>
      <dl className="mt-1">
        {facts.map(([l, v, ev]) => (
          <div key={l} className="flex items-baseline justify-between gap-4 border-b border-[#eceeea] px-5 py-2.5 last:border-0">
            <dt className="text-[12.5px] text-ink-3">{l}</dt>
            <dd className="text-right text-[13px] font-medium text-ink"><Src ev={ev} title={l}>{v}</Src></dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
