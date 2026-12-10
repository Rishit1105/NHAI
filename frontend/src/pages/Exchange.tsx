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
      <p className="mt-6 max-w-[75ch] text-[12.5px] text-ink-3">Every export is written to the audit log. Files from a synthetic DPR say so inside. The eOffice bundle carries a manifest with the SHA-256 of each file, so anyone can check it was not altered after export.</p>
    </div>
  )
}
