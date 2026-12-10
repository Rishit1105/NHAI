import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowUpRight, Check, Minus, TriangleAlert } from 'lucide-react'
import { api, pageUrl, type Matrix, type MatrixCell, type MatrixRow } from '@/lib/api'
import { useStore } from '@/lib/store'
import { dur, ease, stagger } from '@/lib/motion'
import { Empty, Figures, Offline, PageHeader, Stat, T, openEvidence } from '@/components/Common'
import { SevGlyph } from '@/components/Severity'

const STATUS_ORDER = { conflict: 0, agree: 1, single: 2, missing: 3 } as const
/** where a value was read: a page, a workbook cell, or (for the alignment file) its chainage labels */
const where = (c: MatrixCell) => { const e = c.ev[0]; return !e ? '' : e.sheet ? `${e.sheet}!${e.cell}` : e.page ? `p.${e.page}` : (e.table ?? '') }
const unit = (r: MatrixRow) => (r.unit === 'ch' || r.unit === '₹' ? '' : r.unit)

export default function Consistency() {
  const review = useStore(s => s.review)
  const [m, setM] = useState<Matrix | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [only, setOnly] = useState(false)
  const [peek, setPeek] = useState<{ cell: MatrixCell; x: number; y: number } | null>(null)

  useEffect(() => {
    if (!review) return
    let dead = false
    setM(null); setErr(null)
    api.consistency().then(d => !dead && setM(d)).catch(e => !dead && setErr(String(e)))
    return () => { dead = true }
  }, [review])

  const cols = useMemo(() => (m?.columns ?? []).filter(c => c.stated > 0), [m])
  const rows = useMemo(() => {
    const rs = (m?.rows ?? []).filter(r => !only || r.status === 'conflict')
    // conflicts first, then the order of the groups
    return [...rs].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || m!.groups.indexOf(a.group) - m!.groups.indexOf(b.group))
  }, [m, only])
  const obsById = useMemo(() => Object.fromEntries((review?.observations ?? []).map(o => [o.id, o])), [review])

  if (err) return <Offline what="The consistency matrix" />
  const s = m?.summary

  return (
    <div className="mx-auto max-w-[1680px] px-4 pt-5 pb-24 sm:px-6">
      <PageHeader
        title={s ? (s.conflicts ? <>{s.conflicts} of {s.compared} parameters disagree across documents</> : <>All {s.compared} compared parameters agree</>) : 'Consistency matrix'}
        actions={<label className="btn btn-sm cursor-pointer select-none"><input type="checkbox" className="accent-[var(--color-crit)]" checked={only} onChange={e => setOnly(e.target.checked)} /> <T>Conflicts only</T></label>}>
        One row for each parameter, one column for each document. Every value opens the page or cell it was read from. A row turns red only when two documents state it and disagree. Problem statement iii and iv.
      </PageHeader>

      {s && (
        <Figures>
          <Stat label="Parameters compared" value={s.compared} sub={`${s.single} stated in one document only`} />
          <Stat label="Conflicts" value={<span className={s.conflicts ? 'text-crit' : ''}>{s.conflicts}</span>} sub="two documents, two values" />
          <Stat label="Values with a source" value={s.cells} sub="each opens its page or cell" />
          <Stat label="Documents" value={cols.length} sub={m?.package} />
        </Figures>
      )}

      {!m ? <div className="panel animate-pulse" aria-busy="true">{Array.from({ length: 12 }, (_, i) => <div key={i} className="h-11 border-b border-rule bg-sheet-2/60 last:border-0" />)}</div> : rows.length === 0 ? (
        <Empty icon={Check} title="No conflicts">Every parameter stated in more than one document has the same value in each. Untick <i>Conflicts only</i> to see them all.</Empty>
      ) : (
        <section className="panel overflow-x-auto">
          <table className="tbl min-w-[980px]">
            <thead>
              <tr>
                <th className="w-[260px]">Parameter</th>
                {cols.map(c => <th key={c.role} className="r" title={c.title}>{c.label}</th>)}
                <th className="w-[230px]">Finding</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <motion.tr key={r.key} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: dur.ui, ease: ease.out, delay: stagger(i) }}
                  className={r.status === 'conflict' ? 'bg-crit-tint/40' : ''}>
                  <td className={r.status === 'conflict' ? 'border-l-[3px] border-l-crit' : 'border-l-[3px] border-l-transparent'}>
                    <div className="flex items-center gap-2">
                      <StatusMark r={r} />
                      <span className="font-medium text-ink">{r.label}</span>
                    </div>
                    <div className="mt-0.5 pl-6 text-[11px] text-ink-3">{r.group}{r.compare === 'floor' && ' · Schedule B gives the minimum'}{r.unit !== 'ch' && r.unit !== '₹' && ` · ${r.unit}`}</div>
                  </td>
                  {cols.map((c, ci) => {
                    const cell = r.cells[c.role]
                    const odd = r.odd.includes(c.role)
                    return (
                      <motion.td key={c.role} className={`r ${odd ? 'bg-crit-tint' : ''}`}
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: dur.ui, delay: stagger(i) + ci * 0.03 }}>
                        {cell ? (
                          <button className={`group inline-flex flex-col items-end rounded px-1 text-right hover:bg-reg-wash ${odd ? 'text-crit' : 'text-ink'}`}
                            onClick={() => openEvidence(cell.ev, `${r.label} · ${c.label}`)}
                            onMouseEnter={e => cell.ev[0]?.page && setPeek({ cell, x: e.clientX, y: e.clientY })} onMouseLeave={() => setPeek(null)}
                            title={cell.ev[0] ? `${cell.ev[0].doc_title} · ${where(cell)}` : undefined}>
                            <span className={`num text-[13px] ${odd ? 'font-semibold' : 'font-medium'} underline decoration-dotted decoration-ink-4 underline-offset-[3px] group-hover:decoration-reg`}>{cell.display}{unit(r) && <span className="ml-0.5 text-[10.5px] font-normal text-ink-3">{unit(r)}</span>}</span>
                            <span className="font-mono text-[9.5px] text-ink-3">{where(cell)}{cell.note && <span className="font-sans"> · {cell.note}</span>}</span>
                          </button>
                        ) : <span className="text-ink-4" title="Not stated in this document"><Minus size={12} className="inline" /></span>}
                      </motion.td>
                    )
                  })}
                  <td>
                    {r.obs.length ? r.obs.slice(0, 2).map(id => obsById[id] && (
                      <Link key={id} to={`/observations?obs=${id}`} className="flex items-start gap-1.5 text-[11.5px] leading-snug no-underline hover:underline">
                        <span className="mt-[3px]"><SevGlyph s={obsById[id].severity_final} size={9} /></span>
                        <span className="text-ink-2"><span className="font-mono text-ink-3">{obsById[id].rule_id}</span> {obsById[id].title}</span>
                        <ArrowUpRight size={11} className="mt-[3px] shrink-0 text-ink-3" />
                      </Link>
                    )) : r.status === 'conflict' ? <span className="text-[11.5px] text-ink-3">Checked by {r.covered_by.join(', ') || 'CON-08'}</span>
                      : r.status === 'single' ? <span className="text-[11.5px] text-ink-4">One document only: nothing to compare</span> : null}
                    {r.obs.length > 2 && <Link to={`/observations?obs=${r.obs[2]}`} className="text-[11px] text-ink-3">+{r.obs.length - 2} more</Link>}
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="mt-4 max-w-[860px] text-[12px] leading-relaxed text-ink-3">
        A dash means the document does not state the value; PRAMAAN never fills it in. Counts compare proposed structures only: Schedule A lists existing ones and is checked against itself (CON-02).
        Conflicts in rows that another rule already checks are raised by that rule; CON-08 raises the rest. All findings are machine-generated and pending officer review.
      </p>

      {peek && peek.cell.ev[0] && (
        <motion.div className="pointer-events-none fixed z-50 w-[340px] overflow-hidden rounded border border-rule bg-sheet shadow-[0_12px_32px_rgba(24,33,45,0.18)]"
          style={{ left: Math.min(peek.x + 16, window.innerWidth - 360), top: Math.min(peek.y + 16, window.innerHeight - 260) }}
          initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: dur.micro, ease: ease.out }}>
          <img src={pageUrl(peek.cell.ev[0], { crop: true })} alt="" className="block max-h-[200px] w-full object-contain" />
          <div className="border-t border-rule px-2.5 py-1.5 text-[11px] text-ink-2">{peek.cell.ev[0].doc_title} · {where(peek.cell)}{peek.cell.ev[0].table && ` · ${peek.cell.ev[0].table}`}</div>
        </motion.div>
      )}
    </div>
  )
}

function StatusMark({ r }: { r: MatrixRow }) {
  if (r.status === 'conflict') return <TriangleAlert size={15} className="shrink-0 text-crit" aria-label="Conflict" />
  if (r.status === 'agree') return <Check size={15} className="shrink-0 text-ok" aria-label="Agrees" />
  return <Minus size={15} className="shrink-0 text-ink-4" aria-label="One document only" />
}
