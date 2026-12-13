import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, FolderInput, RefreshCw } from 'lucide-react'
import { Empty, Figures, Offline, PageHeader, Stat } from '@/components/Common'
import { can, useAuth } from '@/components/Auth'
import { toast } from '@/components/Toasts'
import { useJson } from '@/twins/shared'
import { useStore } from '@/lib/store'

interface Row { path: string; project: string; submission: string; cid: string | null; status: string; message: string | null; files: number; seen: number; done: number | null
  prev_cid: string | null; revision: { previous: string; counts?: Record<string, number>; asked?: number; unrelated?: boolean; error?: string } | null }
interface Data { inbox: string; watching: boolean; settle_s: number; every_s: number; rows: Row[] }
type Meta = Record<string, { project: string | null; office: string | null; piu: string | null; consultant: string | null }>

const when = (t: number | null) => (t ? new Date(t * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')

/** DPR packages that arrived in the shared folder, their review, and how each resubmission compares with the one before */
export default function Intake() {
  const [k, setK] = useState(0)
  const q = useJson<Data>(`/api/intake?k=${k}`)
  const meta = useJson<Meta>(`/api/dpr-meta?k=${k}`).data ?? {}
  const me = useAuth(s => s.me)
  const openUpload = useStore(s => s.openUpload)
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  if (q.error) return <Offline what="The intake" />
  const d = q.data
  const scan = async () => {
    setBusy(true)
    const r = await fetch('/api/intake/scan', { method: 'POST' }).then(x => x.json()).catch(() => null)
    setBusy(false); setK(x => x + 1)
    toast(r?.taken?.length ? `${r.taken.length} submission(s) taken and reviewed.` : 'Nothing new in the inbox.', { tone: r?.taken?.length ? 'ok' : 'info' })
  }
  const rows = d?.rows ?? []
  const revs = rows.filter(r => r.revision?.counts)
  return (
    <div className="px-6 py-8 sm:px-10">
      <PageHeader title="Intake" actions={(can(me?.user, 'officer') || me?.enabled === false) && <button className="btn" onClick={scan} disabled={busy}><RefreshCw size={14} />{busy ? 'Reviewing…' : 'Check the inbox now'}</button>}>
        DPR packages dropped into the shared inbox folder are reviewed without anyone asking. A resubmission is compared with the project's previous one at once: what the consultant fixed, what is still open, what is new.
      </PageHeader>
      {d && <Figures>
        <Stat label="Submissions taken" value={rows.length} sub={`${rows.filter(r => r.status === 'reviewed').length} reviewed, ${rows.filter(r => r.status === 'failed').length} failed`} />
        <Stat label="Projects" value={new Set(rows.map(r => r.project)).size} />
        <Stat label="Resubmissions compared" value={revs.length} sub={revs.length ? `${revs.reduce((a, r) => a + (r.revision?.counts?.fixed ?? 0), 0)} findings fixed in all` : 'none yet'} />
        <Stat label="Inbox" value={d.watching ? 'Watched' : 'Not found'} sub={`checked every ${d.every_s} s; a package waits until its files are ${d.settle_s} s old`} />
      </Figures>}
      {d && <p className="-mt-3 mb-6 font-mono text-[12px] text-ink-3">{d.inbox}/&lt;project&gt;/&lt;submission&gt;/ · optional project.json: name, office, piu, consultant, contract</p>}
      {d && !rows.length && <Empty icon={FolderInput} title="Nothing has arrived yet.">Make a folder per project in the inbox, and inside it a folder per submission (start its name with the date, so the order is clear). Copy the consultant's PDFs and workbooks into it.</Empty>}
      {rows.length > 0 && <table className="tbl">
        <thead><tr><th>Project</th><th>Submission</th><th>Office · PIU</th><th>Status</th><th className="r">Files</th><th>Against the previous submission</th><th /></tr></thead>
        <tbody>{rows.map(r => {
          const m = r.cid ? meta[r.cid] : undefined
          const c = r.revision?.counts
          return <tr key={r.path}>
            <td className="font-semibold text-ink">{m?.project ?? r.project}</td>
            <td>{r.submission}<div className="text-[11.5px] text-ink-3">{when(r.done ?? r.seen)}</div></td>
            <td>{[m?.office, m?.piu].filter(Boolean).join(' · ') || <span className="text-ink-4">not given</span>}</td>
            <td>{r.status === 'failed' ? <span className="font-semibold text-crit" title={r.message ?? ''}>Failed</span> : r.status === 'reviewing' ? 'Reviewing' : 'Reviewed'}{r.status === 'failed' && r.message && <div className="max-w-[28ch] text-[11.5px] text-ink-3">{r.message}</div>}</td>
            <td className="r num">{r.files}</td>
            <td>{c ? <span><b className="num text-ink">{c.fixed ?? 0}</b> fixed · <b className="num text-ink">{(c.open ?? 0) + (c.changed ?? 0)}</b> still open · <b className="num text-ink">{c.new ?? 0}</b> new{r.revision?.unrelated && <span className="text-crit"> · looks like a different project</span>}</span>
              : r.revision?.error ? <span className="text-ink-3">{r.revision.error}</span> : <span className="text-ink-3">First submission</span>}</td>
            <td className="whitespace-nowrap">{r.cid && r.status === 'reviewed' && <button className="btn btn-sm" onClick={() => { openUpload(r.cid!); nav('/observations') }}>Findings</button>}
              {c && r.prev_cid && <a className="btn btn-sm ml-1.5 no-underline" href={`/api/revisions/sheet.csv?old=${r.prev_cid}&new=${r.cid}`}><Download size={12} />Compliance sheet</a>}</td>
          </tr>
        })}</tbody></table>}
    </div>
  )
}
