import { T } from '@/components/Common'
import { ArrowUpRight, Check, Minus, X } from 'lucide-react'
import { Offline, PageHeader } from '@/components/Common'
import { useJson } from '@/twins/shared'

interface Row { name: string; url: string | null; use: string; licence: string; open: boolean | null; attribution: string; present: boolean | null; detail: string }

const OPEN = (o: boolean | null) => o === true ? { t: 'Open', c: 'text-ok' } : o === false ? { t: 'Restricted', c: 'text-major-ink' } : { t: 'Not confirmed', c: 'text-ink-3' }

export default function DataSources() {
  const q = useJson<{ sources: Row[] }>('/api/sources')
  if (q.error) return <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6"><Offline what="the data sources" /></div>
  const rows = q.data?.sources ?? []
  const open = rows.filter(r => r.open === true).length
  return (
    <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6">
      <PageHeader title={<><span className="num">{rows.length}</span> outside sources, <span className="num">{open}</span> under an open licence</>}>
        Every dataset PRAMAAN uses, on what terms, and whether it is on this machine now. Where the terms are not confirmed or not open, it says so.
      </PageHeader>
      <div className="overflow-x-auto"><table className="tbl min-w-[900px]">
        <thead><tr><th className="w-[24%]"><T>Source</T></th><th>Used for</th><th className="w-[22%]">Terms</th><th className="w-[90px]">Here</th><th className="w-[26%]"><T>Notes</T></th></tr></thead>
        <tbody>{rows.map(r => {
          const o = OPEN(r.open)
          return <tr key={r.name}>
            <td className="!whitespace-normal">{r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-ink hover:text-reg">{r.name}<ArrowUpRight size={12} /></a> : <span className="font-semibold text-ink">{r.name}</span>}
              <div className="text-[11.5px] text-ink-3">{r.attribution}</div></td>
            <td className="!whitespace-normal text-ink-2">{r.use}</td>
            <td className="!whitespace-normal"><span className={`font-semibold ${o.c}`}>{o.t}</span><div className="text-[12px] text-ink-2">{r.licence}</div></td>
            <td>{r.present === true ? <span className="inline-flex items-center gap-1 text-ok"><Check size={14} />Yes</span> : r.present === false ? <span className="inline-flex items-center gap-1 text-ink-3"><X size={14} />No</span> : <span className="inline-flex items-center gap-1 text-ink-3" title="Fetched on demand or not a file"><Minus size={14} />On use</span>}</td>
            <td className="!whitespace-normal text-[12.5px] text-ink-2">{r.detail}</td>
          </tr>
        })}</tbody>
      </table></div>
      <p className="mt-4 max-w-[70ch] text-[12.5px] text-ink-3">The full record, with links, is in docs/DATA_SOURCES.md, and the libraries and container images in THIRD_PARTY_LICENSES.md. No DPR content is sent to any of these sources.</p>
    </div>
  )
}
