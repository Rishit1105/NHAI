import { create } from 'zustand'
import { motion, AnimatePresence } from 'motion/react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, X } from 'lucide-react'
import type { Evidence, Observation } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtRange } from '@/lib/fmt'
import { useT } from '@/lib/i18n'
import { EvidenceViewer } from './Evidence'
import { SevGlyph } from './Severity'

/** the one heading every page uses: large, tight, with a single line under it */
export const H1 = 'text-balance text-[clamp(28px,2.7vw,40px)] font-semibold leading-[1.05] !tracking-[-0.035em] text-ink'

/** a fixed English string, shown in Hindi when Hindi is chosen and a translation exists */
export function T({ children }: { children: string }) {
  return <>{useT()(children)}</>
}

const plain = (n: React.ReactNode, t: (s: string) => string) => typeof n === 'string' ? t(n.replace(/\s+/g, ' ').trim()) : n

export function PageHeader({ title, children, actions }: { title: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode }) {
  const t = useT()
  return (
    <div className="mb-6 flex flex-col gap-4 pt-2 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
      <div className="max-w-[760px]">
        <h1 className={`${H1} h1-grad`}>{plain(title, t)}</h1>
        {children && <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{plain(children, t)}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  )
}

/* ---------------------------------------------------------------- evidence drawer (any value → its source) */
const useDrawer = create<{ items: Evidence[] | null; title?: string; open: (items: Evidence[], title?: string) => void; close: () => void }>(set => ({
  items: null, open: (items, title) => set({ items, title }), close: () => set({ items: null }),
}))
export const openEvidence = (items: Evidence[] | Evidence | undefined | null, title?: string) => {
  if (!items) return
  useDrawer.getState().open(Array.isArray(items) ? items : [items], title)
}

export function EvidenceDrawer() {
  const { items, title, close } = useDrawer()
  return (
    <AnimatePresence>
      {items && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-ink/15" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
          <motion.aside role="dialog" aria-label="Source evidence" className="fixed inset-y-0 right-0 z-50 flex w-[min(880px,92vw)] flex-col border-l border-rule bg-sheet shadow-[-12px_0_40px_rgba(24,33,45,0.14)]"
            initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
            <div className="flex items-center gap-2 border-b border-rule px-4 py-2.5">
              <span className="text-[13.5px] font-semibold text-ink">{title ?? 'Source evidence'}</span>
              <button className="btn btn-ghost btn-sm ml-auto" onClick={close} aria-label="Close"><X size={15} /></button>
            </div>
            <div className="min-h-0 flex-1"><EvidenceViewer items={items} /></div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}

/** A value that opens its own source page. */
export function Src({ ev, children, title }: { ev?: Evidence | null; children: React.ReactNode; title?: string }) {
  if (!ev) return <>{children}</>
  return (
    <button onClick={() => openEvidence(ev, title)} className="group inline-flex items-baseline gap-1 whitespace-nowrap rounded text-left underline decoration-reg/30 decoration-dotted underline-offset-[3px] hover:bg-reg-wash hover:decoration-reg"
      title={`${ev.doc_title} · ${ev.sheet ? `${ev.sheet}!${ev.cell}` : `p.${ev.page}`}`}>
      {children}
      <span className="font-mono text-[9.5px] text-ink-3 no-underline group-hover:text-reg">{ev.sheet ? (ev.cell || '').split(',')[0] : `p.${ev.page}`}</span>
    </button>
  )
}

/** Observations raised by one requirement area. */
export function AreaFindings({ area, rules, title = 'Findings in this area', max = 40 }: { area?: string; rules?: string[]; title?: string; max?: number }) {
  const review = useStore(s => s.review)
  const obs: Observation[] = (review?.observations ?? []).filter(o => (!area || o.area === area) && (!rules || rules.includes(o.rule_id)))
  return (
    <section className="panel">
      <div className="panel-head"><span className="panel-title">{title}</span><span className="num ml-1 text-[12px] text-ink-3">{obs.length}</span>
        <Link to={`/observations${area ? `?area=${area}` : ''}`} className="ml-auto flex items-center gap-1 text-[12px] no-underline hover:underline">Open in register <ArrowUpRight size={13} /></Link></div>
      <div className="max-h-[520px] overflow-y-auto">
        {obs.slice(0, max).map(o => (
          <Link key={o.id} to={`/observations?obs=${o.id}`} className="flex items-start gap-2.5 border-b border-rule px-4 py-2 text-left no-underline last:border-0 hover:bg-reg-wash">
            <span className="mt-1"><SevGlyph s={o.severity_final} size={10} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12.5px] font-medium leading-snug text-ink">{o.title}</span>
              <span className="mt-0.5 block text-[11px] text-ink-3"><span className="font-mono">{o.rule_id}</span>{o.ch_from !== null && <> · <span className="ch">{fmtRange(o.ch_from, o.ch_to)}</span></>} · {o.requirement.code} {o.requirement.clause}</span>
            </span>
            <span className={`mt-0.5 shrink-0 text-[10.5px] font-semibold ${o.status === 'pending_review' ? 'text-ink-3' : 'text-stamp'}`}>{o.status === 'pending_review' ? 'pending' : o.status}</span>
          </Link>
        ))}
        {obs.length === 0 && <div className="px-4 py-6 text-[12.5px] text-ink-3">No findings: every check in this area passed.</div>}
      </div>
    </section>
  )
}

/** Rule execution table: what was checked, how many items, how many passed. */
export function RuleTable({ area, prefix }: { area?: string; prefix?: string }) {
  const review = useStore(s => s.review)
  const rules = (review?.rules ?? []).filter(r => (!area || r.area === area) && (!prefix || r.id.startsWith(prefix)))
  return (
    <section className="panel overflow-hidden">
      <div className="panel-head"><span className="panel-title">Rules executed</span><span className="ml-auto text-[11.5px] text-ink-3">deterministic · explainable · re-runnable</span></div>
      <table className="tbl">
        <thead><tr><th>Rule</th><th>Check</th><th>Requirement</th><th className="r">Items</th><th className="r">Passed</th><th className="r">Findings</th></tr></thead>
        <tbody>
          {rules.map(r => (
            <tr key={r.id}>
              <td className="font-mono text-ink">{r.id}</td>
              <td><div className="font-medium text-ink">{r.title}</div><div className="text-[11.5px] text-ink-3">{r.description}</div></td>
              <td className="whitespace-nowrap text-[11.5px]">{r.clause.code}<br /><span className="text-ink-3">{r.clause.clause}</span></td>
              <td className="r num">{r.checks}</td>
              <td className="r num">{r.passed}</td>
              <td className={`r num font-semibold ${r.observations ? 'text-ink' : 'text-ink-3'}`}>{r.observations}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** a row of figures, ruled off above and below instead of boxed */
export const Figures = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => <div className={`figs mb-7 ${className}`}>{children}</div>

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="num text-[30px] font-semibold leading-none tracking-[-0.035em] text-ink">{value}</div>
      <div className="mt-2 text-[13px] font-medium text-ink">{label}</div>
      {sub && <div className="mt-0.5 text-[12px] text-ink-3">{sub}</div>}
    </div>
  )
}
export const fmtSide = (o: { from: number; to: number }) => fmtRange(o.from, o.to)

/** what a page shows when it has nothing to show: what happened, and what to do next */
export function Empty({ icon: Icon, title, children, actions, className = '' }: { icon?: React.ElementType; title: string; children?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div role="status" className={`mx-auto my-10 max-w-[560px] border-t-2 border-ink px-1 pt-5 ${className}`}>
      {Icon && <Icon size={22} className="mb-3 text-ink-3" aria-hidden />}
      <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.025em] text-ink">{title}</h2>
      {children && <div className="mt-2 text-[15px] leading-relaxed text-ink-2">{children}</div>}
      {actions && <div className="mt-5 flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

/** the server did not answer */
export function Offline({ what }: { what: string }) {
  return <Empty title={`${what} did not load`} actions={<button className="btn" onClick={() => location.reload()}>Reload</button>}>
    The PRAMAAN server did not answer. Start it with <code className="font-mono text-[13px]">uvicorn app.main:app</code> in <code className="font-mono text-[13px]">backend/</code>, or with <code className="font-mono text-[13px]">docker compose up</code>, then reload.
  </Empty>
}
