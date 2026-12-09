import { T } from './Common'
import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { Evidence, Observation } from '@/lib/api'
import { useStore } from '@/lib/store'
import { crore } from '@/lib/fmt'
import { Src } from './Common'
import { SevGlyph } from './Severity'

interface Item { code: string | null; desc: string; unit: string; qty: number; rate: number | null; amount: number | null; row: number; cells: Record<string, string> }
interface Bill { sheet: string; no: string | null; items: Item[]; total: { value: number; cell: string } | null; sum: number; unread: number }

const num = (v: number | null, dp = 2) => v === null ? '—' : v.toLocaleString('en-IN', { maximumFractionDigits: dp })
const near = (a?: number | null, b?: number | null) => a == null || b == null || Math.abs(a - b) <= Math.max(10, 1e-4 * Math.abs(b))

/** Each sub-estimate followed down: main report → abstract → bill total → sum of its items. A figure that differs from the one below it is red. */
export function Ledger({ d, w }: { d: any; w: any }) {
  const review = useStore(s => s.review)
  const [open, setOpen] = useState<string | null>(null)
  const bills: Bill[] = w?.boq ?? []
  const flags = useMemo(() => {
    const m = new Map<string, Observation[]>()
    for (const o of review?.observations ?? []) {
      if (!o.rule_id.startsWith('CST')) continue
      const keys = new Set<string>()
      for (const e of o.evidence) {
        if (!e.sheet) continue
        keys.add(e.sheet)
        for (const c of (e.cell ?? '').split(',')) { const r = c.match(/\d+/)?.[0]; if (r) keys.add(`${e.sheet}|${r}`) }
      }
      for (const k of keys) m.set(k, [...(m.get(k) ?? []), o])
    }
    return m
  }, [review])
  if (!bills.length) return <section className="panel mb-4 px-4 py-4 text-[12.5px] text-ink-3">No priced bill of quantities was found in the cost workbook, so items and quantities were not checked.</section>
  const items = bills.reduce((a, b) => a + b.items.length, 0)
  const ev = (sheet: string, cell: string) => ({ doc: 'cost_estimate', doc_title: 'Cost workbook', file: w.file, sheet, cell }) as Evidence
  return (
    <section className="panel mb-4 overflow-hidden">
      <div className="panel-head"><span className="panel-title"><T>Cost ledger</T></span>
        <span className="ml-2 text-[11.5px] text-ink-3">{items} items in {bills.length} bills · each figure should equal the next one to its right · open a bill to see its items</span></div>
      <div className="overflow-x-auto">
        <table className="tbl min-w-[860px]">
          <thead><tr><th className="w-8" /><th>Bill</th><th className="r"><T>Main report</T></th><th className="r">Abstract</th><th className="r"><T>Bill total</T></th><th className="r">Sum of items</th><th className="r"><T>Findings</T></th></tr></thead>
          <tbody>
            {bills.map(b => {
              const rep = b.no ? d?.cost_subestimates?.[b.no] : null, abs = b.no ? w.subestimates?.[b.no] : null
              const onAbstract = (review?.observations ?? []).filter(o => b.no && o.rule_id === 'CST-02' && o.title.startsWith(`Sub-estimate ${b.no} `))
              const fs = [...new Set([...(flags.get(b.sheet) ?? []), ...onAbstract])], isOpen = open === b.sheet
              const bad = 'font-semibold !text-crit [&_button]:!text-crit'
              return (
                <Fragment key={b.sheet}>
                  <tr className={fs.length ? 'bg-crit-tint/30' : ''}>
                    <td><button className="btn btn-ghost btn-sm !px-1" onClick={() => setOpen(isOpen ? null : b.sheet)} aria-expanded={isOpen} aria-label={`Items of ${b.sheet}`}>{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button></td>
                    <td className="text-ink">{b.sheet}{abs && <span className="block text-[11px] text-ink-3">{abs.label}</span>}</td>
                    <td className={`r num ${near(rep?.amount, abs?.amount) ? '' : bad}`}>{rep ? <Src ev={rep.ev}>{crore(rep.amount)}</Src> : '—'}</td>
                    <td className={`r num ${near(abs?.amount, b.total?.value) ? '' : bad}`}>{abs ? <Src ev={abs.ev}>{crore(abs.amount)}</Src> : '—'}</td>
                    <td className={`r num ${b.unread || near(b.total?.value, b.sum) ? '' : bad}`}>{b.total ? <Src ev={ev(b.sheet, b.total.cell)}>{crore(b.total.value)}</Src> : '—'}</td>
                    <td className="r num">{crore(b.sum)}{b.unread > 0 && <span className="block text-[11px] text-crit">{b.unread} broken</span>}</td>
                    <td className="r num">{fs.length || <span className="text-ok">✓</span>}</td>
                  </tr>
                  {isOpen && (
                    <tr><td colSpan={7} className="!p-0">
                      <div className="max-h-[420px] overflow-y-auto border-y border-rule bg-sheet-2 px-4 py-2">
                        {fs.map(o => <Link key={o.id} to={`/observations?obs=${o.id}`} className="flex items-center gap-2 py-1 text-[12px] font-medium text-ink no-underline hover:underline"><SevGlyph s={o.severity_final} size={10} />{o.title}</Link>)}
                        <table className="tbl">
                          <thead><tr><th><T>Item</T></th><th><T>Description</T></th><th><T>Unit</T></th><th className="r"><T>Quantity</T></th><th className="r">Rate (₹)</th><th className="r">Amount (₹)</th></tr></thead>
                          <tbody>{b.items.map(i => {
                            const f = flags.get(`${b.sheet}|${i.row}`)
                            return (
                              <tr key={i.row} className={f ? 'bg-crit-tint/50' : ''} title={f?.map(o => o.title).join('\n')}>
                                <td className="font-mono text-[11.5px]">{i.code ?? '—'}</td><td className="text-ink">{i.desc}</td><td>{i.unit}</td>
                                <td className="r num"><Src ev={ev(b.sheet, i.cells.qty)}>{num(i.qty)}</Src></td><td className="r num">{num(i.rate)}</td><td className="r num">{num(i.amount, 0)}</td>
                              </tr>)
                          })}</tbody>
                        </table>
                      </div>
                    </td></tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
