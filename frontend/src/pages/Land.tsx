import { T } from '@/components/Common'
import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import type { Evidence } from '@/lib/api'
import { useStore } from '@/lib/store'
import { crore, fmtCh, fmtRange } from '@/lib/fmt'
import { Empty, H1, Src } from '@/components/Common'
import { Band, Sheet, Stage, useJson, useRibbon } from '@/twins/shared'

interface Bin { from: number; to: number; need: number; have: number; extra: number; use: string; road: number; side: number; bank: number; margin: number }
interface Stretch { from: number; to: number; have: number; widest: number; extra_ha: number; short_m: number; use: string; evidence: Evidence[] }
interface Data {
  from: number; to: number; bins: Bin[]; stretches: Stretch[]; extra_ha: number; have_ha: number; need_ha: number; short_km: number; by_use: { use: string; ha: number }[]
  provision: { amount: number; per_ha: number | null; evidence: Evidence } | null; clearing: { ha: number; short: boolean; evidence: Evidence } | null
  odd: { from: number; to: number; width: number; evidence: Evidence | null }[]
  assumed: { slope: number; margin: number; shoulder: number; gap: number; no_ground: number; plain_h: number }
}
const TONES = [[0.01, '#2b8a6b', 'Enough'], [5, '#c9a11f', 'Up to 5 m short'], [15, '#e2761a', '5 to 15 m'], [1e9, '#c62f1e', 'Over 15 m']] as const
const tone = (x: number) => TONES.find(t => x < t[0])![1]
const USE: Record<string, string> = { 'Built-up': '#8a4fb0', Agricultural: '#6b8f3c', 'Barren or open': '#b59a6a', Forest: '#1f5f3c', Other: '#8a8677' }

/** How much land the road needs beyond the right of way Schedule A lists. */
export default function Land() {
  const { corridorId, uploadId, geo, loadTwin, corridors } = useStore()
  const cid = uploadId ?? corridorId
  const [slope, setSlope] = useState(2), [margin, setMargin] = useState(3)
  const [ask, setAsk] = useState({ slope: 2, margin: 3 })
  useEffect(() => { const t = window.setTimeout(() => setAsk({ slope, margin }), 180); return () => window.clearTimeout(t) }, [slope, margin])
  const qs = `cid=${cid}&slope=${ask.slope}&margin=${ask.margin}`
  const q = useJson<Data>(`/api/land?${qs}`)
  // the last answer stays up while a slider moves
  const [held, setHeld] = useState<{ cid: string; d: Data } | null>(null)
  useEffect(() => { if (q.data) setHeld({ cid, d: q.data }) }, [q.data, cid])
  const d = q.data ?? (held?.cid === cid ? held.d : undefined)
  useEffect(() => { if (!uploadId && corridors.some(c => c.id === cid)) loadTwin(cid).catch(() => {}) }, [cid, uploadId, corridors, loadTwin])
  const rb = useRibbon(uploadId ? undefined : geo[cid])
  const [ch, setCh] = useState<number | null>(null)
  useEffect(() => setCh(null), [cid])

  if (q.error) return <Empty title="Nothing to estimate from">Schedule A of this DPR gives no right of way, so the land needed cannot be compared with it. Check that Schedule A is in the package.</Empty>
  if (!d) return <div className="skeleton m-6 h-[70vh]" />
  const at = (c: number) => d.bins[Math.max(0, Math.min(d.bins.length - 1, Math.floor((c - d.from) / 100)))]
  const cur = ch === null ? null : at(ch)
  const worst = [...d.stretches].sort((a, b) => b.extra_ha - a.extra_ha)

  return (
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-[620px] lg:flex-row">
      <div className="flex min-w-0 flex-col lg:flex-1">
        <div className="relative flex flex-col overflow-hidden lg:min-h-0 lg:flex-1">
          <div className="relative order-2 h-[36vh] lg:absolute lg:inset-0 lg:h-auto">
            {rb ? (
              <Stage label="The whole road, coloured by how much land it is short of" cam={[0, 150, 250]}>
                <Sheet />
                <Band rb={rb} width={3.2} color={c => tone(at(c).extra)} colorKey={`${cid}${ask.slope}${ask.margin}${d.extra_ha}`} onPick={setCh} />
              </Stage>
            ) : uploadId ? <p className="grid h-full place-items-center p-8 text-center text-[14px] text-ink-2">An uploaded DPR has no map. Its widths are shown below.</p> : <div className="skeleton absolute inset-0" />}
          </div>
          <div className="plate pointer-events-none relative order-1 m-4 p-5 lg:absolute lg:left-4 lg:top-4 lg:m-0 lg:max-w-[440px]">
            <h1 className={`${H1} !text-[30px]`}>{d.extra_ha > 0 ? <><span className="num">{d.extra_ha.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</span> ha of land to acquire</> : 'The existing land is enough'}</h1>
            <p className="mt-2 text-[13.5px] text-ink-2">Estimate from the DPR's widths{d.short_km > 0 && <>. <span className="num">{d.short_km}</span> km of road is wider than its right of way</>}.</p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">{TONES.map(([, c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-4" style={{ background: c }} />{l}</span>)}</div>
          </div>
        </div>
        <Profile d={d} cur={cur} onPick={setCh} />
      </div>

      <aside className="shrink-0 border-rule-2 bg-sheet px-6 pb-20 pt-6 lg:w-[400px] lg:overflow-y-auto lg:border-l">
        {cur && <Section b={cur} onClose={() => setCh(null)} />}
        {d.by_use.length > 0 && <>
          <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">What kind of land</h2>
          <div className="mt-3 flex h-3 gap-px">{d.by_use.map(u => <span key={u.use} style={{ flex: u.ha, background: USE[u.use] }} />)}</div>
          <ul className="mt-3 text-[14px]">{d.by_use.map(u => <li key={u.use} className="flex items-center gap-2 py-1"><span className="h-2.5 w-2.5" style={{ background: USE[u.use] }} /><span className="text-ink-2">{u.use}</span><span className="num ml-auto font-semibold text-ink">{u.ha.toFixed(1)} ha</span></li>)}</ul>
        </>}
        {d.provision && <div className="mt-6 border-y border-rule-2 py-4">
          <p className="text-[13px] text-ink-3">The DPR sets aside</p>
          <p className="num mt-0.5 text-[28px] font-semibold tracking-[-0.04em] text-ink"><Src ev={d.provision.evidence} title="Land acquisition">{crore(d.provision.amount, 0)}</Src></p>
          {d.provision.per_ha && <p className="mt-1 text-[13.5px] text-ink-2">That is <b className="num font-semibold text-ink">{crore(d.provision.per_ha, 1)}</b> a hectare on this estimate. Compare it with the local award rate.</p>}
        </div>}
        <h2 className="mt-6 text-[17px] font-semibold tracking-[-0.02em] text-ink">Change the assumptions</h2>
        <Slide label="Side slope" value={`${slope}:1`} min={1} max={4} step={0.5} v={slope} on={setSlope} />
        <Slide label="Drain and margin, each side" value={`${margin} m`} min={0} max={15} step={1} v={margin} on={setMargin} />
        {worst.some(s => s.extra_ha > 0) && <>
          <div className="mt-7 flex items-center justify-between"><h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">Stretch by stretch</h2><a className="btn btn-sm no-underline" href={`/api/land/sheet.csv?${qs}`}><Download size={13} />CSV</a></div>
          <ul className="mt-2 border-t-2 border-ink">{worst.filter(s => s.extra_ha > 0).map(s => (
            <li key={s.from} className="flex items-baseline gap-3 border-b border-rule py-2.5">
              <span className="min-w-0 flex-1"><span className="ch block text-[13px] text-ink">{fmtRange(s.from, s.to)}</span><span className="block text-[12.5px] text-ink-3">{s.use}. Has <Src ev={s.evidence[0]} title="Right of way">{s.have} m</Src>, needs up to {s.widest} m</span></span>
              <span className="num text-[15px] font-semibold text-ink">{s.extra_ha.toFixed(1)} ha</span>
            </li>))}</ul>
        </>}
        {d.clearing?.short && <p className="mt-5 text-[13.5px] text-crit">The BOQ clears <Src ev={d.clearing.evidence} title="Clearing">{d.clearing.ha} ha</Src>, less than the {Math.round(d.need_ha)} ha the road stands on.</p>}
        {d.odd.map(o => <p key={o.from} className="mt-5 text-[13.5px] leading-relaxed text-ink-2"><span className="font-semibold text-crit">Not believed: </span>a service road <Src ev={o.evidence} title="Service road width">{o.width} m wide</Src> at <span className="ch">{fmtRange(o.from, o.to)}</span>. It is counted as 7 m.</p>)}
        <p className="mt-6 text-[13px] leading-relaxed text-ink-2">Paved width, median and service roads come from the DPR. Bank heights come from the road and ground levels{d.assumed.no_ground > 0.01 && `, or ${d.assumed.plain_h} m where there are none`}. Earthen shoulders of {d.assumed.shoulder} m are assumed. Toll plazas, rest areas and interchange loops are not included, and only a joint survey can fix the boundary.</p>
      </aside>
    </div>
  )
}

function Slide({ label, value, min, max, step, v, on }: { label: string; value: string; min: number; max: number; step: number; v: number; on: (n: number) => void }) {
  return <label className="mt-3 block text-[13.5px] text-ink-2"><span className="flex justify-between">{label}<b className="num font-semibold text-ink">{value}</b></span><input type="range" className="mt-1 w-full accent-[var(--color-ink)]" min={min} max={max} step={step} value={v} onChange={e => on(+e.target.value)} /></label>
}

/** where the width goes at one place, drawn to scale */
function Section({ b, onClose }: { b: Bin; onClose: () => void }) {
  const W = Math.max(b.need, b.have) + 6, x0 = -W / 2
  const bank = b.bank / 2, mar = b.margin / 2, half = b.need / 2
  const top = half - bank - mar, h = Math.max(0.6, bank / 2)
  return (
    <div className="mb-6 border-b border-rule-2 pb-5">
      <div className="flex items-baseline justify-between"><h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">At <span className="ch">{fmtCh(b.from)}</span></h2><button className="text-[13px] font-semibold text-ink-2 hover:text-ink" onClick={onClose}><T>Close</T></button></div>
      <svg viewBox={`${x0} -14 ${W} 22`} className="mt-2 w-full" role="img" aria-label={`Needs ${b.need} m, has ${b.have} m`}>
        <path d={`M${-top - bank} 0L${-top} ${-h}L${top} ${-h}L${top + bank} 0Z`} fill="var(--color-rule-2)" />
        <rect x={-top} y={-h - 0.7} width={top * 2} height={0.8} fill="var(--color-ink)" />
        <line x1={x0} x2={-x0} y1={0} y2={0} stroke="var(--color-ink-3)" strokeWidth={0.2} />
        {[-1, 1].map(s => <line key={s} x1={s * b.have / 2} x2={s * b.have / 2} y1={-12} y2={2} stroke="#2b8a6b" strokeWidth={0.35} strokeDasharray="1 .7" />)}
        <line x1={-half} x2={half} y1={4} y2={4} stroke={tone(b.extra)} strokeWidth={0.9} />
      </svg>
      <p className="text-[12.5px] text-ink-3">Dashed lines mark the land already held. The bar is the width needed.</p>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-[12.5px] text-ink-3">{([['Has', b.have], ['Needs', b.need], ['Short by', b.extra]] as const).map(([l, v]) => <div key={l}><dt>{l}</dt><dd className="num text-[19px] font-semibold tracking-[-0.03em] text-ink">{v} m</dd></div>)}</dl>
    </div>
  )
}

/** width needed against width held, along the road */
function Profile({ d, cur, onPick }: { d: Data; cur: Bin | null; onPick: (ch: number) => void }) {
  const X = (c: number) => ((c - d.from) / (d.to - d.from)) * 1000
  const max = Math.max(...d.bins.map(b => Math.max(b.need, b.have)))
  const Y = (w: number) => 100 - (w / max) * 96
  const step = (key: 'need' | 'have') => d.bins.map((b, i) => `${i ? 'L' : 'M'}${X(b.from).toFixed(1)} ${Y(b[key]).toFixed(1)}L${X(b.to).toFixed(1)} ${Y(b[key]).toFixed(1)}`).join('')
  const bars = useMemo(() => TONES.slice(1).map(([, c]) => [c, d.bins.filter(b => b.extra > 0 && tone(b.extra) === c).map(b => `M${X(b.from).toFixed(1)} ${Y(b.have).toFixed(1)}H${X(b.to).toFixed(1)}V${Y(b.need).toFixed(1)}H${X(b.from).toFixed(1)}Z`).join('')] as const), [d]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="shrink-0 border-t border-rule-2 bg-sheet px-5 pb-3 pt-3">
      <div className="flex justify-between text-[12.5px] text-ink-2"><span>Width needed, over the width held (line)</span><span>up to <span className="num">{Math.round(max)}</span> m</span></div>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="mt-1 h-[96px] w-full cursor-crosshair" role="img" aria-label="Width needed and width held along the road"
        onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onPick(d.from + ((e.clientX - r.left) / r.width) * (d.to - d.from)) }}>
        <path d={`${step('need')}L1000 100L0 100Z`} fill="var(--color-rule)" />
        {bars.map(([c, p]) => <path key={c} d={p} fill={c} />)}
        <path d={step('have')} fill="none" stroke="var(--color-ink)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        {cur && <line x1={X(cur.from)} x2={X(cur.from)} y1="0" y2="100" stroke="var(--color-ink)" strokeWidth="1.5" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="ch mt-1.5 flex justify-between text-[12px] text-ink-3"><span>{fmtCh(d.from)}</span><span className="font-sans">Select a place to see its section</span><span>{fmtCh(d.to)}</span></div>
    </div>
  )
}
