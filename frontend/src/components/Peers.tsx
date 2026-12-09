import { T } from './Common'
import type { Evidence } from '@/lib/api'
import { useStore } from '@/lib/store'
import { Src } from './Common'
import { useJson } from '@/twins/shared'

interface Metric { key: string; label: string; unit: string; value: number; median: number; low: number; high: number; z: number | null; share_below: number; peers: { cid: string; name: string; value: number }[] }
interface Outlier { desc: string; unit: string; rate: number; median: number; low: number; high: number; peers: number; z: number | null; times: number | null; money: number; ev: Evidence }
interface Data { peers: number; items_compared: number; metrics: Metric[]; outliers: Outlier[]; synthetic: boolean; me: { name: string; ev: Evidence } }
const fmt = (v: number, unit: string) => unit.startsWith('₹ Cr') ? `₹${v.toFixed(2)} Cr` : `₹${Math.round(v).toLocaleString('en-IN')}`
const rs = (v: number) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: v < 100 ? 2 : 0 })}`
const cr = (v: number) => `₹${(Math.abs(v) / 1e7).toFixed(2)} Cr`

/** this DPR's cost and rates against the other DPRs read here */
export function Peers() {
  const { corridorId, uploadId } = useStore()
  const q = useJson<Data>(`/api/cost/peers?cid=${uploadId ?? corridorId}`)
  const d = q.data
  if (q.error || !d || !d.metrics.length) return null
  return (
    <section className="panel mt-4 p-4">
      <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">Against the other {d.peers} DPRs</h2>
      <p className="mt-1 text-[12.5px] text-ink-3">Median and spread of the other DPRs read on this machine.{d.synthetic && ' These are synthetic, so this shows the method, not real market levels.'}</p>
      <div className="mt-4 grid gap-6 md:grid-cols-3">{d.metrics.map(m => {
        const lo = Math.min(m.low, m.value), hi = Math.max(m.high, m.value), x = (v: number) => `${((v - lo) / (hi - lo || 1)) * 100}%`
        return (
          <div key={m.key}>
            <div className="text-[12.5px] text-ink-2">{m.label}</div>
            <div className="num text-[22px] font-semibold tracking-[-0.03em] text-ink">{fmt(m.value, m.unit)}</div>
            <div className="text-[12px] text-ink-3">median {fmt(m.median, m.unit)}; {Math.round(m.share_below * 100)}% of the others are lower</div>
            <div className="relative mt-3 h-6" aria-hidden>
              <span className="absolute inset-x-0 top-1/2 h-px bg-rule-2" />
              {m.peers.map(p => <span key={p.cid} title={`${p.name}: ${fmt(p.value, m.unit)}`} className="absolute top-1/2 h-3 w-[3px] -translate-x-1/2 -translate-y-1/2 bg-ink-4" style={{ left: x(p.value) }} />)}
              <span className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-ink-3" style={{ left: x(m.median) }} />
              <span title={`This DPR: ${fmt(m.value, m.unit)}`} className="absolute top-1/2 h-5 w-[5px] -translate-x-1/2 -translate-y-1/2 bg-saf" style={{ left: x(m.value) }} />
            </div>
            <div className="flex justify-between text-[11px] text-ink-4"><span>{fmt(lo, m.unit)}</span><span>{fmt(hi, m.unit)}</span></div>
          </div>)
      })}</div>
      <h3 className="mt-6 text-[14px] font-semibold text-ink">Rates far from the others</h3>
      <p className="text-[12px] text-ink-3">{d.items_compared} items appear in at least four other DPRs. A rate is listed when it is at least 25% from their median and a robust z-score of 3.5 or more says it is not ordinary spread. That is a question to ask, not proof of a wrong rate.</p>
      {d.outliers.length ? <div className="mt-2 overflow-x-auto"><table className="tbl">
        <thead><tr><th><T>Item</T></th><th className="r">This DPR</th><th className="r">Others</th><th className="r"><T>Effect</T></th></tr></thead>
        <tbody>{d.outliers.map(o => <tr key={o.desc + o.unit}>
          <td><Src ev={o.ev} title={o.desc}>{o.desc}</Src><div className="text-[11px] text-ink-3">per {o.unit} · {o.times}× the median{o.z !== null && ` · z ${o.z}`}</div></td>
          <td className="r num font-semibold text-ink">{rs(o.rate)}</td><td className="r num">{rs(o.median)}<div className="whitespace-nowrap text-[11px] text-ink-3">{rs(o.low)}–{rs(o.high)}</div></td>
          <td className={`r num whitespace-nowrap ${o.money > 0 ? 'text-crit' : 'text-ok'}`}>{o.money > 0 ? '+' : '−'}{cr(o.money)}</td></tr>)}</tbody></table></div>
        : <p className="mt-2 text-[13px] text-ink-2">No rate stands out.</p>}
    </section>
  )
}
