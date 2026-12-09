import { T } from '@/components/Common'
import { Link } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { useStore } from '@/lib/store'
import { fmtCh, fmtRange } from '@/lib/fmt'
import { SEVERITIES, SEV_HEX, SevGlyph } from '@/components/Severity'

/** the appraisal on one printed page */
export default function Brief() {
  const { review, reviewError, corridors, corridorId, uploadId } = useStore()
  if (reviewError) return null    // the shell shows what to do when there is no DPR
  if (!review) return <div className="skeleton m-8 h-[600px]" />
  const c = uploadId ? undefined : corridors.find(x => x.id === corridorId)
  const live = review.observations.filter(o => o.status !== 'rejected')
  const waiting = review.observations.filter(o => o.status === 'pending_review').length
  const n = (s: string) => live.filter(o => o.severity_final === s).length
  const top = [...live].sort((a, b) => SEVERITIES.indexOf(a.severity_final) - SEVERITIES.indexOf(b.severity_final) || b.confidence - a.confidence).slice(0, 5)
  const placed = live.filter(o => o.ch_from !== null)
  const crit = n('Critical'), major = n('Major')
  const verdict = crit ? 'Return to the consultant' : major ? 'Clear the major findings first' : 'No critical or major findings'
  const X = (ch: number) => c ? Math.max(0, Math.min(1000, ((ch - c.ch_start) / (c.ch_end - c.ch_start)) * 1000)) : 0
  return (
    <div className="px-4 py-6 print:p-0">
      <div className="mx-auto mb-3 flex max-w-[860px] justify-end print:hidden"><button className="btn btn-primary" onClick={() => window.print()}><Printer size={15} />Print or save as PDF</button></div>
      <article className="brief mx-auto max-w-[860px] border border-rule bg-sheet p-8 text-ink print:max-w-none print:border-0 print:p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-[12.5px] text-ink-3"><span>DPR appraisal brief</span><span>{new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}{review.synthetic && ' · Synthetic DPR'}</span></div>
        <h1 className="mt-2 text-[30px] font-semibold leading-tight tracking-[-0.03em]">{c?.name ?? review.package.name}</h1>
        {c && <p className="text-[13px] text-ink-2">{c.state} · {(c.length_m / 1000).toFixed(1)} km · {c.lanes}</p>}
        <div className="mt-5 grid gap-4 border-y border-ink py-4 sm:grid-cols-[1.2fr_1fr]">
          <div><p className="text-[12px] text-ink-3">Suggested by PRAMAAN. The officer decides.</p><p className={`mt-1 text-[22px] font-semibold tracking-[-0.02em] ${crit ? 'text-crit' : ''}`}>{verdict}</p></div>
          <dl className="grid grid-cols-4 gap-2">{SEVERITIES.map(s => <div key={s}><dd className="num text-[26px] font-semibold leading-none">{n(s)}</dd><dt className="mt-1 flex items-center gap-1 text-[11.5px] text-ink-3"><SevGlyph s={s} size={9} />{s}</dt></div>)}</dl>
        </div>
        {c && placed.length > 0 && <section className="mt-5">
          <h2 className="text-[14px] font-semibold">Where they are</h2>
          <svg viewBox="0 0 1000 46" preserveAspectRatio="none" className="mt-2 h-11 w-full" role="img" aria-label={`${placed.length} findings along the corridor`}>
            <rect y="20" width="1000" height="6" fill="var(--color-rule-2)" />
            {[...placed].reverse().map(o => <rect key={o.id} x={X(o.ch_from!)} y="4" width={Math.max(4, X(o.ch_to ?? o.ch_from!) - X(o.ch_from!))} height="38" fill={SEV_HEX[o.severity_final]} opacity="0.75" />)}
          </svg>
          <div className="num flex justify-between text-[11.5px] text-ink-3"><span>{fmtCh(c.ch_start)}</span><span>{fmtCh(c.ch_end)}</span></div>
        </section>}
        <section className="mt-5">
          <h2 className="text-[14px] font-semibold">What to settle first</h2>
          {!top.length && <p className="mt-2 text-[13px] text-ink-3">Nothing is open.</p>}
          <ol>{top.map((o, i) => <li key={o.id} className="brief-row grid grid-cols-[20px_1fr] gap-x-3 border-b border-rule py-2.5">
            <span className="num text-[14px] font-semibold text-ink-3">{i + 1}</span>
            <div><Link to={`/observations?obs=${o.id}`} className="text-[13.5px] font-semibold text-ink no-underline hover:underline">{o.title}</Link>
              <p className="text-[12.5px] leading-snug text-ink-2">{o.action}</p>
              <p className="mt-0.5 text-[11.5px] text-ink-3">{o.severity_final} · {o.ch_from !== null && `${fmtRange(o.ch_from, o.ch_to)} · `}{o.evidence[0] && `${o.evidence[0].doc_title}${o.evidence[0].page ? `, page ${o.evidence[0].page}` : ''}`}</p></div>
          </li>)}</ol>
        </section>
        <p className="mt-5 text-[12px] leading-relaxed text-ink-3">{review.summary.documents} documents and {review.summary.pages} pages read; {review.summary.passed} of {review.summary.checks} checks passed. {waiting ? `${waiting} findings still need an officer's test-check.` : 'An officer has test-checked every finding.'} Findings not accepted are left out.</p>
        <div className="mt-10 flex justify-between text-[12px] text-ink-3"><span className="w-56 border-t border-ink pt-1"><T>Reviewing officer</T></span><span className="w-40 border-t border-ink pt-1"><T>Date</T></span></div>
      </article>
    </div>
  )
}
