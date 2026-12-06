import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CloudRain } from 'lucide-react'
import { useStore } from '@/lib/store'
import { pct, int, fmtCh } from '@/lib/fmt'
import { PageHeader } from '@/components/Common'

function Shape({ id }: { id: string }) {
  const [pts, setPts] = useState<number[][] | null>(null)
  useEffect(() => { fetch(`/api/twin/${id}/geometry?step=400`).then(r => r.json()).then(g => setPts(g.points)) }, [id])
  if (!pts) return <div className="h-[64px] w-[120px] rounded bg-sheet-2" />
  const xs = pts.map(p => p[1]), ys = pts.map(p => p[2])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180)
  const w = (x1 - x0) * k, h = y1 - y0, s = Math.max(w, h) || 1
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${(8 + (((p[1] - x0) * k) / s) * 104 + (104 - (w / s) * 104) / 2).toFixed(1)},${(6 + ((y1 - p[2]) / s) * 52 + (52 - (h / s) * 52) / 2).toFixed(1)}`).join('')
  return <svg width="120" height="64" viewBox="0 0 120 64" className="rounded bg-sheet-2"><path d={d} fill="none" stroke="#2c5c9a" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /></svg>
}

export default function Corridors() {
  const { corridors, setCorridor, corridorId } = useStore()
  const nav = useNavigate()
  return (
    <div className="mx-auto max-w-[1380px] px-6 py-5">
      <PageHeader title="Corridors">
        Ten highways run in the twin. NH-753B is built from its real DPR. The other nine use real alignments, taken from OpenStreetMap through OSRM and validated by NH-reference share, with real terrain; their sections and structures come from synthetic DPR packages that PRAMAAN generates for demonstration. Every feature works on all ten.
      </PageHeader>
      <section className="panel overflow-hidden">
        <table className="tbl">
          <thead><tr><th>Alignment</th><th>Corridor</th><th>State</th><th>Configuration</th><th className="r">Length</th><th className="w-[22%]">Physical vs planned</th><th className="r">Crews</th><th>Data</th></tr></thead>
          <tbody>
            {corridors.map(c => (
              <tr key={c.id} className={`cursor-pointer ${c.id === corridorId ? 'sel' : ''}`} onClick={() => { setCorridor(c.id); nav('/') }}>
                <td className="py-2"><Shape id={c.id} /></td>
                <td><div className="font-semibold text-ink">{c.name}</div><div className="ch mt-0.5 text-[11.5px] text-ink-3">{fmtCh(c.ch_start)} – {fmtCh(c.ch_end)}</div></td>
                <td>{c.state}</td>
                <td><div>{c.lanes}</div><div className="text-[11.5px] text-ink-3">{c.mode} · {c.stage}</div></td>
                <td className="r num">{(c.length_m / 1000).toFixed(1)} km</td>
                <td>
                  <div className="flex items-center gap-2"><div className="relative h-2 flex-1 overflow-hidden rounded-full bg-[#eceee9]"><div className="absolute inset-y-0 left-0 rounded-full bg-reg" style={{ width: `${c.physical * 100}%` }} /><div className="absolute inset-y-[-2px] w-[2px] bg-ink" style={{ left: `${c.planned * 100}%` }} title={`planned ${pct(c.planned)}`} /></div>
                    <span className="num w-12 text-right font-semibold text-ink">{pct(c.physical, 0)}</span></div>
                  <div className={`mt-0.5 text-[11px] ${c.physical < c.planned ? 'text-major-ink' : 'text-ok'}`}>{((c.physical - c.planned) * 100).toFixed(1)} pts vs plan {c.weather === 'Rain' && <CloudRain size={11} className="inline text-adv" />}</div>
                </td>
                <td className="r num">{int(c.workers)}<div className="text-[11px] text-ink-3">{c.machines} plant</div></td>
                <td className="max-w-[220px] text-[11.5px]">{c.id === 'nh753b' ? <span className="font-semibold text-reg">Real DPR</span> : <span>OSM alignment · synthetic DPR layout</span>}<div className="text-ink-3">ref share {pct(c.ref_share, 0)}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="mt-3 text-[11.5px] text-ink-3">Progress figures on every corridor come from the simulated feed and do not describe the real construction status of these highways.</p>
    </div>
  )
}
