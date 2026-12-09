import { T } from './Common'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileX2 } from 'lucide-react'
import { api, type DprRow } from '@/lib/api'
import { useStore } from '@/lib/store'
import { Empty } from './Common'

/** shown on the DPR pages when the corridor in view has no DPR */
export function NoDpr() {
  const { corridorId, corridors, setCorridor } = useStore()
  const [dprs, setDprs] = useState<DprRow[] | null>(null)
  useEffect(() => { api.dprs().then(setDprs).catch(() => setDprs([])) }, [])
  const name = corridors.find(c => c.id === corridorId)?.ref ?? corridorId
  return (
    <Empty icon={FileX2} title={`${name} has no DPR loaded`} actions={<>
      {dprs?.filter(d => d.cid !== corridorId).slice(0, 4).map(d => <button key={d.cid} className="btn" onClick={() => setCorridor(d.cid)}>Open {d.name.split(' ')[0]}</button>)}
      <Link to="/review" className="btn btn-primary no-underline"><T>Upload a DPR package</T></Link></>}>
      {corridorId === 'nh753b'
        ? <>NH-753B's DPR is the hackathon sample. It was given to participants only for the hackathon, so it is not in the repository. If you have it, extract it into <code className="font-mono text-[13px]">dpr-samples/extracted/</code> and restart the server.</>
        : <>The twin and site pages still work for this corridor. To see an appraisal, open a corridor that has a DPR, or upload a package.</>}
    </Empty>
  )
}
