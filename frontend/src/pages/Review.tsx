import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, FileSpreadsheet, FileText, Map as MapIcon, Maximize2, Presentation, X } from 'lucide-react'
import { api, type Observation, type Severity } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh, fmtRange, int } from '@/lib/fmt'
import { H1, Src } from '@/components/Common'
import { SevGlyph } from '@/components/Severity'
import CountUp from '@/components/reactbits/CountUp'

const FULL = {
  extract: lazy(() => import('./Documents')),
  technical: lazy(() => import('./Technical')),
  schedules: lazy(() => import('./Schedules')),
  completeness: lazy(() => import('./Completeness')),
  cost: lazy(() => import('./Cost')),
}
type StepKey = keyof typeof FULL

export const STEPS: { key: StepKey; ask: string; label: string; area?: string; problem: string; does: string }[] = [
  {
    key: 'extract', ask: 'What does the DPR say?', label: 'Read & extract',
    problem: 'A DPR package runs to 500+ pages of PDFs, spreadsheets, a KMZ and slides. Reviewers re-key values by hand before they can check anything.',
    does: 'Every file is classified by role and every value is pulled with its page and box, or sheet and cell, so any number opens its own source.',
  },
  {
    key: 'technical', ask: 'Does the engineering meet the code?', label: 'Engineering checks', area: 'technical',
    problem: 'Curve radii, transitions, gradients, clearances and pavement crust each have IRC limits. Checked by hand, sampling lets breaches through.',
    does: 'Every alignment element and design value is tested against the clause it must meet. Only breaches become findings, each citing its clause.',
  },
  {
    key: 'schedules', ask: 'Do the schedules agree with each other?', label: 'Schedule cross-check', area: 'schedule',
    problem: 'The TCS schedule, Schedule B and the drawings are prepared separately. Chainage gaps and mismatched road lengths surface later as disputes.',
    does: 'Segment arithmetic, chainage continuity, service and slip roads, separators and grade-separated structures are reconciled across documents.',
  },
  {
    key: 'completeness', ask: 'Is anything missing or inconsistent?', label: 'Completeness', area: 'completeness',
    problem: 'Structure counts, project length and junction lists differ between Schedule A, Schedule B and the DPR, and nobody notices until execution.',
    does: 'Inventories, totals and extents are matched document against document; each inconsistency is listed with both sources.',
  },
  {
    key: 'cost', ask: 'Do the numbers add up?', label: 'Cost & BOQ', area: 'cost',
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
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-[600px]">
      <nav aria-label="Review steps" className="flex shrink-0 overflow-x-auto border-b border-rule-2 bg-sheet px-2 sm:px-6">
        {STEPS.map((s, i) => {
          const on = i === idx
          const n = s.area ? stats[s.key]?.obs.length : undefined
          return (
            <button key={s.key} onClick={() => go(s.key)} aria-current={on ? 'step' : undefined} className={`relative flex shrink-0 items-baseline gap-2 px-4 py-3.5 text-[14px] ${on ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>
              {s.label}{n !== undefined && <span className={`num text-[12.5px] ${on ? 'text-saf' : 'text-ink-3'}`}>{n}</span>}
              {on && <motion.span layoutId="step-ink" className="absolute inset-x-4 bottom-0 h-[3px] bg-saf" transition={{ type: 'spring', stiffness: 480, damping: 40 }} />}
            </button>
          )
        })}
      </nav>

      <AnimatePresence mode="wait">
        <motion.div key={cur.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28, ease: EASE }}
          className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="shrink-0 px-4 pb-5 pt-7 sm:px-8">
              <h1 className={H1}>{cur.ask}</h1>
              <p className="mt-3 max-w-[70ch] text-[14.5px] leading-relaxed text-ink-2">{cur.does}</p>
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
                <Kpis k={cur.key} stats={stats[cur.key]} />
                <div className="ml-auto flex flex-wrap gap-2">
                  <button className="btn" onClick={() => setSp({ full: '1' })}><Maximize2 size={14} /> Full analysis</button>
                  {idx < STEPS.length - 1
                    ? <button className="btn btn-primary" onClick={() => go(STEPS[idx + 1].key)}>Next: {STEPS[idx + 1].label} <ArrowRight size={14} /></button>
                    : <Link to="/observations" className="btn btn-primary no-underline">Decide on the findings <ArrowRight size={14} /></Link>}
                </div>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto border-t-2 border-ink lg:mx-8">
              {cur.key === 'extract' ? <DocList /> : <TopFindings area={cur.area!} obs={stats[cur.key]?.obs ?? []} />}
            </div>
          </div>
          <aside className="min-h-0 overflow-y-auto border-l border-rule-2 bg-sheet pb-6 pt-7">
            <h2 className="px-6 text-[18px] font-semibold tracking-[-0.02em] text-ink">{cur.key === 'extract' ? 'Read from the DPR' : 'What was checked'}</h2>
            {cur.key === 'extract' ? <Facts /> : <RuleBars area={cur.area!} />}
          </aside>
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
    <div className="flex flex-wrap gap-x-7 gap-y-2">
      {items.map(([l, v, suf]) => (
        <div key={l} className="flex items-baseline gap-2"><span className="num text-[28px] font-semibold leading-none tracking-[-0.035em] text-ink"><CountUp to={v} duration={0.9} separator="," />{suf}</span><span className="text-[13px] text-ink-2">{l}</span></div>
      ))}
    </div>
  )
}

function RuleBars({ area }: { area: string }) {
  const rules = (useStore(s => s.review?.rules) ?? []).filter(r => r.area === area)
  return (
    <ul className="mt-3">
      {rules.map((r, i) => {
        const p = r.passed / Math.max(1, r.checks)
        return (
          <li key={r.id} className="px-6 py-2.5" title={`${r.id} · ${r.clause.code} ${r.clause.clause}
${r.description}`}>
            <div className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{r.title}</span>
              <span className="num shrink-0 text-[12px] text-ink-3">{r.passed}/{r.checks}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2.5">
              <span className="relative h-1 flex-1 bg-rule">
                <motion.span className="absolute inset-y-0 left-0 bg-ink-3" initial={{ width: 0 }} animate={{ width: `${p * 100}%` }} transition={{ duration: 0.7, delay: 0.08 + i * 0.035, ease: EASE }} />
              </span>
              <span className={`w-[76px] shrink-0 text-right text-[11.5px] ${r.observations ? 'font-semibold text-major-ink' : 'text-ok'}`}>{r.observations ? `${r.observations} finding${r.observations > 1 ? 's' : ''}` : 'all clear'}</span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function TopFindings({ obs, area }: { obs: Observation[]; area: string }) {
  const nav = useNavigate()
  const { selectObs, setFocus, corridorId } = useStore()
  const top = [...obs].sort((a, b) => RANK[a.severity_final] - RANK[b.severity_final] || b.confidence - a.confidence).slice(0, 8)
  const val = (v: unknown) => Array.isArray(v) ? v.join(' × ') : String(v)
  const has = (v: unknown) => v !== undefined && v !== null && v !== ''
  return (
    <div>
      {top.map((o, i) => (
        <motion.button key={o.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: i * 0.03, ease: EASE }}
          onClick={() => { selectObs(o.id); if (o.ch_from !== null) setFocus(corridorId, o.ch_from); nav(`/observations?obs=${o.id}`) }}
          className="group grid w-full grid-cols-[16px_minmax(0,1fr)_18px] items-center gap-4 border-b border-rule-2 px-4 py-3.5 text-left hover:bg-sheet sm:grid-cols-[16px_minmax(0,1fr)_minmax(0,190px)_18px] lg:px-2">
          <SevGlyph s={o.severity_final} size={13} />
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink">{o.title}</span>
            <span className="mt-0.5 block truncate text-[12.5px] text-ink-3">{o.severity_final}, {o.ch_from !== null && <><span className="ch">{fmtRange(o.ch_from, o.ch_to)}</span>, </>}{o.requirement.code} {o.requirement.clause}</span>
          </span>
          <span className="hidden min-w-0 text-right text-[12.5px] text-ink-3 sm:block">
            {has(o.extracted) && <span className="num block truncate text-[15px] font-semibold text-crit" title={val(o.extracted)}>{val(o.extracted)}</span>}
            {has(o.expected) && <span className="block truncate" title={val(o.expected)}>needs <span className="num text-ink">{val(o.expected)}</span></span>}
          </span>
          <ArrowRight size={16} className="text-ink-4 transition-transform group-hover:translate-x-1 group-hover:text-ink" />
        </motion.button>
      ))}
      {obs.length > top.length && <Link to={`/observations?area=${area}`} className="block px-4 py-4 text-[14px] font-semibold no-underline hover:underline lg:px-2">All {obs.length} findings</Link>}
      {obs.length === 0 && <div className="px-4 py-8 text-[15px] text-ink-2 lg:px-2">Every check in this step passed.</div>}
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
          <motion.li key={d.file} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: i * 0.03 }} className="flex items-center gap-3 border-b border-rule-2 px-4 py-3 lg:px-2">
            <I size={18} strokeWidth={1.7} className="shrink-0 text-reg" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold tracking-[-0.01em] text-ink">{d.role_label}</span>
              <span className="block truncate text-[12.5px] text-ink-3">{d.file}</span>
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
      <p className="px-6 pt-1 text-[13px] text-ink-3">Select a value to open the page or cell it was read from.</p>
      <dl className="mt-3">
        {facts.map(([l, v, ev]) => (
          <div key={l} className="border-t border-rule px-6 py-2.5">
            <dt className="text-[12.5px] text-ink-3">{l}</dt>
            <dd className="mt-0.5 text-[15px] font-semibold text-ink"><Src ev={ev} title={l}>{v}</Src></dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
