import { T } from '@/components/Common'
import { Download } from 'lucide-react'
import { Offline, PageHeader } from '@/components/Common'
import { toast } from '@/components/Toasts'
import { useStore } from '@/lib/store'
import { useJson } from '@/twins/shared'

interface Sys { key: string; name: string; what: string; format: string; ready: boolean }

/** files for Datalake/PMIS, eOffice, PM Gati Shakti and Bhoomi Rashi; no live link to any of them */
export default function Exchange() {
  const { corridorId, uploadId } = useStore()
  const cid = uploadId ?? corridorId
  const q = useJson<{ note: string; systems: Sys[] }>(`/api/exchange?cid=${cid}`)
  if (q.error) return <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6"><Offline what="the exchange files" /></div>
  const d = q.data
  return (
    <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6">
      <PageHeader title="Files for NHAI's own systems">
        Each file is in an open format with PRAMAAN's own field names. There is no live connection to any of these systems, and their import formats are not known here; an integration team maps the fields once it has each system's specification.
      </PageHeader>
      {!d ? <div className="skeleton h-64" /> : <div className="grid gap-4 md:grid-cols-2">{d.systems.map(s => (
        <section key={s.key} className="plate flex flex-col p-5">
          <div className="flex items-baseline justify-between gap-3"><h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">{s.name}</h2><span className="font-mono text-[12px] text-ink-3">{s.format}</span></div>
          <p className="mt-1 flex-1 text-[13.5px] text-ink-2">{s.what}.</p>
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-[12px] text-ink-3"><T>File export · no live link</T></span>
            {s.ready ? <a className="btn btn-sm" href={`/api/exchange/${s.key}?cid=${cid}`} download onClick={() => toast(`Exporting for ${s.name}`, { tone: 'info' })}><Download size={13} /><T>Download</T></a>
              : <span className="text-[12px] text-ink-3">This DPR has no alignment to map</span>}
          </div>
        </section>))}</div>}
      <Adoption />
      <p className="mt-6 max-w-[75ch] text-[12.5px] text-ink-3">Every export is written to the audit log. Files from a synthetic DPR say so inside. The eOffice bundle carries a manifest with the SHA-256 of each file, so anyone can check it was not altered after export.</p>
    </div>
  )
}

/** how NHAI could take PRAMAAN into its own work, and who outside NHAI would use it (docs/06_Research_NHAI_Needs.md) */
const STEPS = [
  { n: '1', who: 'One PIU', when: 'Month 1–2', what: 'Pilot on DPRs already under appraisal. Officers keep their usual review; PRAMAAN runs alongside and its findings are compared with theirs.', out: 'A measured hit rate on real DPRs' },
  { n: '2', who: 'DPR Cell, HQ', when: 'Month 3–4', what: 'Shadow use on every DPR that reaches HQ. Rule packs tuned to the Cell\'s own circulars. The memo goes out on eOffice as now.', out: 'Rule packs NHAI owns' },
  { n: '3', who: 'Regional offices', when: 'Month 5–8', what: 'Hosted at NIC or a MeitY-empanelled cloud, sign-in through Parichay, after a CERT-In empanelled audit. Exports feed Datalake/PMIS.', out: 'One appraisal record across ROs' },
  { n: '4', who: 'Consultants', when: 'After roll-out', what: 'The same engine as a self-check before submission, so a DPR arrives with its own report attached and fewer rounds of comments.', out: 'Cleaner first submissions' },
]
const OTHERS = [
  ['DPR consultants', 'Run the checks before submitting and attach the report'],
  ['Authority\'s and Independent Engineers', 'Check the contractor\'s designs against Schedules B, C and D'],
  ['Proof consultants (IITs, NITs)', 'Receive the structures that need independent checking, with their evidence'],
  ['MoRTH, NHIDCL, state PWDs', 'Same IRC rules; a rule pack per agency'],
  ['Safety auditors', 'Design findings and audit points on one chainage'],
  ['Lenders and PATSC', 'The appraisal summary and the consistency matrix'],
]

function Adoption() {
  return (
    <section className="mt-10">
      <div className="label">Taking it into NHAI</div>
      <h2 className="mt-1 text-[22px] font-semibold tracking-[-0.02em] text-ink">From one PIU to every regional office</h2>
      <ol className="mt-4 grid gap-0 border-y border-rule md:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.n} className={`relative bg-sheet p-5 ${i ? 'md:border-l md:border-dashed md:border-rule-2' : ''}`}>
            <div className="flex items-center gap-3">
              <span className="kmstone"><span>STEP</span><span>{s.n}</span></span>
              <div><div className="text-[15px] font-semibold text-ink">{s.who}</div><div className="label !text-[10px]">{s.when}</div></div>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{s.what}</p>
            <div className="mt-3 border-t border-rule pt-2 text-[12px] text-ink-3">Result: <span className="font-semibold text-ink">{s.out}</span></div>
          </li>
        ))}
      </ol>
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <div className="label">Beyond NHAI</div>
          <h3 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-ink">Who else works with the same documents</h3>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">A DPR passes through many hands before and after NHAI reads it. Each of them can run the same checks on the same evidence, so a point raised once is not raised again later.</p>
        </div>
        <table className="w-full text-[13px]">
          <tbody>{OTHERS.map(([w, h]) => <tr key={w} className="border-b border-rule"><td className="py-2.5 pr-4 font-semibold text-ink">{w}</td><td className="py-2.5 text-ink-2">{h}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  )
}
