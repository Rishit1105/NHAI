import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { crore } from '@/lib/fmt'
import { Ledger } from '@/components/Ledger'
import { useStore } from '@/lib/store'
import { PageHeader, Src, AreaFindings, RuleTable } from '@/components/Common'

const ORDER: [string, string][] = [
  ['civil', 'Total civil cost'], ['cess', 'Labour cess'], ['utility', 'Utility shifting'], ['A', 'Total (A)'], ['gst', 'GST'], ['B', 'Total (B)'],
  ['ic', 'Independent consultant'], ['fin', 'Financing cost'], ['idc', 'Interest during construction'], ['C', 'Total (C)'], ['cont', 'Contingency'],
  ['esc', 'Escalation'], ['sup', 'Supervision'], ['om', 'O&M'], ['D', 'Total (D)'], ['forest', 'Forest clearance'], ['la', 'Land acquisition'],
  ['env', 'Environment & R&R'], ['E', 'Total (E)'], ['TPC', 'Total project cost'],
]

export default function Cost() {
  const [d, setD] = useState<any>(null)
  const [w, setW] = useState<any>(null)
  const review = useStore(s => s.review)
  useEffect(() => { if (review) { api.extracted('dpr_main').then(setD); api.extracted('cost_estimate').then(setW) } }, [review])
  const subs = d ? Object.keys({ ...d.cost_subestimates, ...(w?.subestimates ?? {}) }) : []
  const sumD = d ? Object.values<any>(d.cost_subestimates).reduce((a, b) => a + b.amount, 0) : 0
  const sumW = w ? Object.values<any>(w.subestimates).reduce((a, b) => a + b.amount, 0) : 0
  const errSheets = w ? Object.entries((w.formula_errors as any[]).reduce((m: Record<string, number>, e) => { m[e.sheet] = (m[e.sheet] ?? 0) + 1; return m }, {})).sort((a, b) => b[1] - a[1]) : []

  return (
    <div className="mx-auto max-w-[1480px] px-6 py-5">
      <PageHeader title="Cost & BOQ" req="Cross-document">
        The abstract of cost in the main report is recomputed from its own components (cess, GST, financing at 1.5 % on 70 % of (A), contingency, supervision, O&M with GST) and reconciled with the RECAP sheet of the cost workbook. The workbook itself is scanned for broken formulas and for text copied from other projects. Every BOQ item is checked for arithmetic, repeats, rates and units, and key quantities are worked out again from the design.
      </PageHeader>
      {w && <Ledger d={d} w={w} />}
      <div className="grid grid-cols-2 gap-4">
        {w && !(w.boq?.length) && <>
        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title">Sub-estimates: main report vs workbook RECAP</span></div>
          <div className="max-h-[560px] overflow-y-auto">
            <table className="tbl">
              <thead><tr><th>No.</th><th>Sub-estimate</th><th className="r">Main report</th><th className="r">Workbook</th><th className="r">Δ</th></tr></thead>
              <tbody>
                {subs.map(k => {
                  const a = d.cost_subestimates[k], b = w?.subestimates?.[k]
                  const diff = a && b ? a.amount - b.amount : null
                  const bad = diff !== null && Math.abs(diff) > 1000
                  return (
                    <tr key={k} className={bad ? 'bg-crit-tint/40' : ''}>
                      <td className="num">{k}</td><td className="text-ink">{a?.label ?? b?.label}</td>
                      <td className="r num">{a ? <Src ev={a.ev}>{crore(a.amount)}</Src> : '—'}</td>
                      <td className="r num">{b ? <Src ev={b.ev}>{crore(b.amount)}</Src> : '—'}</td>
                      <td className={`r num ${bad ? 'font-semibold text-crit' : 'text-ink-3'}`}>{diff === null ? '—' : bad ? crore(diff) : '0'}</td>
                    </tr>
                  )
                })}
                <tr><td /><td className="font-semibold text-ink">Sum of sub-estimates</td><td className="r num font-semibold">{crore(sumD)}</td><td className="r num font-semibold">{crore(sumW)}</td><td className="r num font-semibold">{crore(sumD - sumW)}</td></tr>
              </tbody>
            </table>
          </div>
        </section>
        </>}
        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title">Abstract of cost</span><span className="ml-auto text-[11.5px] text-ink-3">₹ crore</span></div>
          <div className="max-h-[560px] overflow-y-auto">
            <table className="tbl">
              <thead><tr><th>Head</th><th className="r">Main report</th><th className="r">Workbook</th></tr></thead>
              <tbody>
                {d && ORDER.map(([k, l]) => {
                  const a = d.cost_totals[k], b = w?.totals?.[k]
                  const tot = k.length <= 3 && k === k.toUpperCase()
                  if (!a && !b) return null
                  return (
                    <tr key={k}>
                      <td className={tot ? 'font-semibold text-ink' : 'text-ink-2'}>{a?.label ?? l}</td>
                      <td className={`r num ${tot ? 'font-semibold text-ink' : ''}`}>{a ? <Src ev={a.ev}>{crore(a.amount)}</Src> : '—'}</td>
                      <td className="r num">{b ? <Src ev={b.ev}>{crore(b.amount)}</Src> : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head"><span className="panel-title">Workbook integrity</span><span className="ml-auto text-[11.5px] text-ink-3">{w?.sheets?.length ?? '—'} sheets scanned</span></div>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 px-4 py-3">
            <div>
              <div className="text-[12px] font-semibold text-ink">Formula errors (#REF!, #VALUE!, …)</div>
              <div className="num mt-0.5 text-[24px] font-semibold text-crit">{w?.formula_errors.length ?? '—'}</div>
              <ul className="mt-1 space-y-0.5 text-[12px]">
                {errSheets.slice(0, 8).map(([s, n]) => <li key={s} className="flex justify-between"><Src ev={{ doc: 'cost_estimate', doc_title: 'Cost Estimate', file: w.file, sheet: s, cell: (w.formula_errors as any[]).find(e => e.sheet === s).cell } as any}><span className="text-ink-2">{s}</span></Src><span className="num font-semibold text-ink">{n}</span></li>)}
              </ul>
            </div>
            <div>
              <div className="text-[12px] font-semibold text-ink">Text from another project</div>
              {(w?.foreign_refs ?? []).map((f: any) => (
                <div key={f.cell} className="mt-1.5 rounded-md border border-rule bg-sheet-2 p-2 text-[12px]">
                  <Src ev={{ doc: 'cost_estimate', doc_title: 'Cost Estimate', file: w.file, sheet: f.sheet, cell: f.cell } as any}><span className="text-ink">“{f.text}”</span></Src>
                  <div className="mt-1 text-[11px] text-ink-3">“{f.places}” does not appear anywhere in Schedule A’s place names for this corridor (gazetteer check).</div>
                </div>
              ))}
            </div>
          </div>
        </section>
        <AreaFindings area="cost" />
      </div>
      <div className="mt-4"><RuleTable area="cost" /></div>
    </div>
  )
}
