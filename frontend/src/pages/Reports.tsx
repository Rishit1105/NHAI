import { FileSpreadsheet, FileText, Printer } from 'lucide-react'
import { useStore } from '@/lib/store'
import { PageHeader } from '@/components/Common'
import { SEVERITIES, SevGlyph } from '@/components/Severity'

const AREAS: [string, string][] = [['technical', 'ii · Technical validation'], ['schedule', 'iii · Schedule validation'], ['completeness', 'iv · Completeness & consistency'], ['cost', 'Cost & BOQ']]

export default function Reports() {
  const review = useStore(s => s.review)
  const obs = review?.observations ?? []
  const cnt = (a: string, s: string) => obs.filter(o => o.area === a && o.severity_final === s).length
  const decided = obs.filter(o => o.status !== 'pending_review').length
  return (
    <div className="mx-auto max-w-[1180px] px-6 py-5">
      <PageHeader title="Reports">
        Export the observation register in the structure the problem statement asks for: observation, evidence (document › page › table), extracted value, requirement and clause, suggested compliance action, severity, and the officer's test-check status and remark.
      </PageHeader>
      <div className="grid grid-cols-3 gap-4">
        {[
          { icon: FileSpreadsheet, t: 'Observation register (.xlsx)', d: 'One row per observation with evidence references, clause, action and review status; plus the rules executed and a notice sheet.', href: '/api/report/xlsx', cta: 'Download workbook' },
          { icon: Printer, t: 'Printable observation report', d: 'Evidence-linked report grouped by observation, ready to print or save as PDF from the browser.', href: '/api/report/html', cta: 'Open report' },
          { icon: FileText, t: 'Technical documentation (PDF)', d: 'Problem, approach, architecture, validation logic, accuracy assessment, limitations and roadmap.', href: '/docs/PRAMAAN_Technical_Documentation.pdf', cta: 'Open PDF' },
        ].map(c => (
          <a key={c.t} href={c.href} target="_blank" rel="noreferrer" className="panel group flex flex-col p-4 no-underline transition-colors hover:border-reg/40">
            <c.icon size={20} className="text-reg" />
            <div className="mt-2 text-[13.5px] font-semibold text-ink">{c.t}</div>
            <p className="mt-1 flex-1 text-[12px] leading-relaxed text-ink-3">{c.d}</p>
            <span className="mt-3 text-[12.5px] font-semibold text-reg group-hover:underline">{c.cta} →</span>
          </a>
        ))}
      </div>
      <section className="panel mt-4 overflow-hidden">
        <div className="panel-head"><span className="panel-title">Register summary</span><span className="ml-auto text-[11.5px] text-ink-3">{decided} of {obs.length} test-checked</span></div>
        <table className="tbl">
          <thead><tr><th>Requirement area</th>{SEVERITIES.map(s => <th key={s} className="r"><span className="inline-flex items-center gap-1"><SevGlyph s={s} size={9} />{s}</span></th>)}<th className="r">Total</th></tr></thead>
          <tbody>
            {AREAS.map(([a, l]) => (
              <tr key={a}><td className="text-ink">{l}</td>{SEVERITIES.map(s => <td key={s} className="r num">{cnt(a, s) || <span className="text-ink-3">0</span>}</td>)}<td className="r num font-semibold text-ink">{obs.filter(o => o.area === a).length}</td></tr>
            ))}
            <tr><td className="font-semibold text-ink">All</td>{SEVERITIES.map(s => <td key={s} className="r num font-semibold">{obs.filter(o => o.severity_final === s).length}</td>)}<td className="r num font-semibold text-ink">{obs.length}</td></tr>
          </tbody>
        </table>
      </section>
      <p className="mt-3 text-[11.5px] text-ink-3">Every exported observation is marked machine-generated until an officer test-checks it. Sample DPR material is used only for this hackathon and is not published.</p>
    </div>
  )
}
