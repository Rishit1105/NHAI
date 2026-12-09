import { T } from '@/components/Common'
import { useState } from 'react'
import type { Evidence } from '@/lib/api'
import { useStore } from '@/lib/store'
import { crore, int } from '@/lib/fmt'
import { Empty, PageHeader, Src } from '@/components/Common'
import { useJson } from '@/twins/shared'

interface Item { bill: string; code: string; desc: string; qty: number; material: string; density: number; tonnes: number; co2_t: number; evidence: Evidence }
interface Data {
  co2_t: number; per_km: number | null; per_lane_km: number | null; covered_share: number | null; left_count: number
  by_material: { material: string; tonnes: number; co2_t: number; factor: number }[]; items: Item[]
  left: { bill: string; desc: string; amount: number; evidence: Evidence }[]
  recycle: { material: string; label: string; tonnes: number; primary: number; recycled: number; available: number | null }[]
  factors: { material: string; primary: number; recycled: number | null; density: number }[]
  source: { name: string; publisher: string; published: string; licence: string; url: string }
  corridors: { cid: string; ref: string; per_km: number }[]; cid: string; synthetic: boolean
}
const COL: Record<string, string> = { Asphalt: '#2f3236', Aggregates: '#b59a6a', Concrete: '#8a8677' }
const t = (n: number) => int(n)

/** The carbon in the road's main materials, from the BOQ, and what recycling could save. */
export default function Carbon() {
  const { corridorId, uploadId } = useStore()
  const cid = uploadId ?? corridorId
  const q = useJson<Data>(`/api/carbon?cid=${cid}`)
  const [share, setShare] = useState<Record<string, number>>({ Asphalt: 20, Aggregates: 20 })
  if (q.error) return <Empty title="Nothing to weigh">This DPR has no bill of quantities in cubic metres, so its materials cannot be weighed. Check that the cost workbook was uploaded with the package.</Empty>
  const d = q.data
  if (!d) return <div className="skeleton m-6 h-[70vh]" />
  const saved = d.recycle.map(r => ({ ...r, s: share[r.material] ?? 0, t: (r.tonnes * (share[r.material] ?? 0) / 100) * (r.primary - r.recycled) / 1000 }))
  const save = saved.reduce((a, r) => a + r.t, 0)
  const top = Math.max(...d.corridors.map(c => c.per_km), 1)
  return (
    <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6">
      <PageHeader title={<><span className="num">{t(d.co2_t)}</span> tonnes of CO<sub>2</sub>e in the road's main materials</>}>
        Asphalt, aggregates and concrete in the BOQ, on UK factors. {d.per_km && <>That is <b className="num font-semibold text-ink">{t(d.per_km)}</b> t a kilometre.</>}
      </PageHeader>

      <div className="flex h-10 gap-px">{d.by_material.map(m => <span key={m.material} title={`${m.material}: ${t(m.co2_t)} t`} style={{ flex: m.co2_t, background: COL[m.material] }} />)}</div>
      <div className="mt-3 grid gap-x-10 gap-y-3 sm:grid-cols-3">
        {d.by_material.map(m => <div key={m.material} className="border-t-2 pt-2" style={{ borderColor: COL[m.material] }}>
          <div className="text-[13.5px] text-ink-2">{m.material}</div>
          <div className="num text-[26px] font-semibold tracking-[-0.04em] text-ink">{t(m.co2_t)} t</div>
          <div className="text-[12.5px] text-ink-3"><span className="num">{t(m.tonnes)}</span> t of material at <span className="num">{m.factor.toFixed(1)}</span> kg a tonne</div>
        </div>)}
      </div>

      <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_380px]">
        <section>
          <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink"><T>Where it comes from</T></h2>
          <div className="mt-3 overflow-x-auto"><table className="tbl">
            <thead><tr><th>BOQ item</th><th className="r"><T>Volume</T></th><th className="r">Weight</th><th className="r">CO<sub>2</sub>e</th></tr></thead>
            <tbody>{d.items.map(i => <tr key={i.bill + i.code}>
              <td><Src ev={i.evidence} title={i.desc}>{i.desc}</Src><div className="text-[11.5px] text-ink-3">{i.bill}, {i.material.toLowerCase()} at {i.density} t a cubic metre</div></td>
              <td className="r num">{t(i.qty)} m³</td><td className="r num">{t(i.tonnes)} t</td><td className="r num font-semibold text-ink">{t(i.co2_t)} t</td></tr>)}</tbody>
          </table></div>
          {d.left_count > 0 && <>
            <h2 className="mt-10 text-[20px] font-semibold tracking-[-0.03em] text-ink">Not counted</h2>
            <p className="mt-1 text-[14px] text-ink-2">The items above make up {d.covered_share !== null && <b className="num font-semibold text-ink">{Math.round(d.covered_share * 100)}%</b>} of the BOQ by cost. {d.left_count} items have no weight in the BOQ or no factor, so the real total is higher. The largest:</p>
            <ul className="mt-3 border-t border-rule-2 text-[14px]">{d.left.slice(0, 8).map(l => <li key={l.bill + l.desc} className="flex justify-between gap-4 border-b border-rule py-2"><Src ev={l.evidence} title={l.desc}>{l.desc}</Src><span className="num shrink-0 text-ink-2">{crore(l.amount, 1)}</span></li>)}</ul>
          </>}
        </section>

        <aside>
          {saved.length > 0 && <div className="plate p-5">
            <h2 className="text-[20px] font-semibold tracking-[-0.03em] text-ink">What recycling could save</h2>
            <p className="num mt-2 text-[40px] font-semibold leading-none tracking-[-0.05em] text-ok">{t(save)} t</p>
            <p className="mt-1 text-[13px] text-ink-2">of CO<sub>2</sub>e, {d.co2_t ? `${(save / d.co2_t * 100).toFixed(1)}%` : ''} of the total</p>
            {saved.map(r => <label key={r.material} className="mt-5 block text-[13.5px] text-ink-2">
              <span className="flex justify-between gap-3">{r.label}<b className="num font-semibold text-ink">{r.s}%</b></span>
              <input type="range" min={0} max={50} step={5} value={r.s} onChange={e => setShare(s => ({ ...s, [r.material]: +e.target.value }))} className="mt-1 w-full accent-[var(--color-ink)]" aria-label={r.label} />
              <span className="text-[12px] text-ink-3">Saves <span className="num">{t(r.t)}</span> t. Recycled {r.material.toLowerCase()} is {r.recycled.toFixed(1)} kg a tonne against {r.primary.toFixed(1)}.</span>
              {r.available && <span className="mt-1 block text-[12px] text-ink-2">The DPR takes up <b className="num font-semibold text-ink">{t(r.available)}</b> t of old bituminous pavement, enough for {Math.min(100, Math.round(r.available / r.tonnes * 100))}% of the new.</span>}
            </label>)}
            <p className="mt-5 text-[12.5px] leading-relaxed text-ink-3">How much can be recycled depends on the old pavement and the mix design, which the DPR has to show.</p>
          </div>}

          {d.corridors.length > 1 && <div className="mt-8">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">Tonnes a kilometre, by corridor</h2>
            <ul className="mt-3">{d.corridors.map(c => <li key={c.cid} className="grid grid-cols-[64px_1fr_56px] items-center gap-2 py-1 text-[13px]">
              <span className={c.cid === d.cid ? 'font-semibold text-ink' : 'text-ink-2'}>{c.ref}</span>
              <span className="h-3 bg-rule"><span className="block h-full" style={{ width: `${(c.per_km / top) * 100}%`, background: c.cid === d.cid ? 'var(--color-ink)' : 'var(--color-ink-4)' }} /></span>
              <span className="num text-right text-ink">{t(c.per_km)}</span></li>)}</ul>
            <p className="mt-2 text-[12.5px] text-ink-3">Wider roads carry more per kilometre.</p>
          </div>}

          <div className="mt-8 text-[12.5px] leading-relaxed text-ink-2">
            <h2 className="text-[14px] font-semibold text-ink">Factors used</h2>
            <table className="mt-2 w-full"><tbody>{d.factors.map(f => <tr key={f.material} className="border-b border-rule"><td className="py-1">{f.material}</td><td className="num py-1 text-right">{f.primary.toFixed(2)} kg/t</td><td className="num py-1 text-right text-ink-3">{f.density} t/m³</td></tr>)}</tbody></table>
            <p className="mt-2">Factors are cradle-to-gate, from the <a href={d.source.url} target="_blank" rel="noreferrer">{d.source.name}</a> ({d.source.publisher}, {d.source.published}, {d.source.licence}). They are UK figures. Indian cement and steel are made with more coal power, so the real figure here is likely higher. Densities are PRAMAAN's assumptions. Fuel for earthwork and transport is not counted.</p>
          </div>
        </aside>
      </div>
    </div>
  )
}
