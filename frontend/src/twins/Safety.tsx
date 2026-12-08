import { useMemo, useState } from 'react'
import type { Evidence, Geometry } from '@/lib/api'
import { fmtCh } from '@/lib/fmt'
import { Src } from '@/components/Common'
import { Band, Basis, Fact, Frame, Pin, Sheet, Stage, useJson, useRibbon } from './shared'

interface Curve { sr: number; radius: number | null; start: number; end: number; speed: number | null; e: number | null; ev?: Evidence }
const LIMIT = 0.15
const col = (f: number | null) => (f === null ? '#8a8677' : f > LIMIT ? '#c62f1e' : f > 0.1 ? '#e39a1c' : '#2b8a6b')

export default function Safety({ cid, geo }: { cid: string; geo: Geometry }) {
  const q = useJson<{ hcr: Curve[] } | null>(`/api/extracted?role=curve_report&cid=${cid}`)
  const rb = useRibbon(geo)
  const [v, setV] = useState(100)
  const [pick, setPick] = useState<number | null>(null)
  const curves = useMemo(() => (q.data?.hcr ?? []).filter(c => c.radius && c.e !== null).map(c => {
    const e = c.e! / 100
    // side friction the tyres must supply, and the speed at which that reaches the limit
    return { ...c, f: Math.max(0, (v * v) / (127 * c.radius!) - e), safe: Math.sqrt(127 * c.radius! * (e + LIMIT)) }
  }), [q.data, v])
  const worst = [...curves].sort((a, b) => b.f - a.f).slice(0, 8)
  const over = curves.filter(c => c.f > LIMIT)
  const overDesign = over.filter(c => c.speed && v <= c.speed)
  const cur = curves.find(c => c.sr === pick) ?? worst[0]
  const fAt = (ch: number) => { const c = curves.find(x => ch >= x.start && ch <= x.end); return c ? c.f : null }
  if (q.error || (q.data !== undefined && !curves.length)) return <div className="p-8 text-[13px] text-ink-3">This DPR has no curve report to model.</div>
  if (!rb || !q.data) return <div className="skeleton m-6 h-96" />
  return <Frame
    scene={<>
      <Stage label="The whole corridor, coloured by how hard each curve is to hold at this speed" cam={[0, 150, 250]}>
        <Sheet />
        <Band rb={rb} color={ch => col(fAt(ch))} colorKey={`${cid}${v}`} onPick={ch => { const c = curves.find(x => ch >= x.start && ch <= x.end); if (c) setPick(c.sr) }} />
        {worst.map(c => <Pin key={c.sr} p={rb.at((c.start + c.end) / 2)} color={col(c.f)} on={cur?.sr === c.sr} onClick={() => setPick(c.sr)} />)}
      </Stage>
      <div className="plate absolute left-3 top-3 grid gap-1 px-3 py-2 text-[12.5px] text-ink-2">{([['#c62f1e', 'Over the limit'], ['#e39a1c', 'Close to it'], ['#2b8a6b', 'Comfortable'], ['#8a8677', 'Straight, or no data']] as const).map(([c, l]) => <span key={l} className="flex items-center gap-2"><span className="h-2 w-4" style={{ background: c }} />{l}</span>)}</div>
    </>}
    bar={<label className="flex items-center gap-4 text-[13px] font-medium"><span className="w-36 whitespace-nowrap">Driving at <b className="font-mono">{v} km/h</b></span><input type="range" min={60} max={140} step={5} value={v} onChange={e => setV(+e.target.value)} className="flex-1" /></label>}
    side={<div className="p-5">
      <div className="flex items-baseline gap-2"><span className={`font-mono text-[42px] leading-none tracking-[-0.05em] ${over.length ? 'text-crit' : 'text-ok'}`}>{over.length}</span><span className="text-[13px] text-ink-3">of {curves.length} curves over the limit at {v} km/h</span></div>
      {overDesign.length > 0 && <p className="mt-2 text-[13px] font-medium text-crit">{overDesign.length} {overDesign.length === 1 ? 'is' : 'are'} over it without exceeding the design speed.</p>}
      {cur && <><h2 className="mt-5 text-[15px] font-semibold text-ink">Curve at {fmtCh(cur.start)} to {fmtCh(cur.end)}</h2>
        <dl className="mt-1"><Fact k="Side friction needed" tone={cur.f > LIMIT ? 'bad' : undefined}>{cur.f.toFixed(2)} of {LIMIT}</Fact><Fact k="Fastest within the limit">{Math.floor(cur.safe)} km/h</Fact><Fact k="Radius"><Src ev={cur.ev}>{cur.radius} m</Src></Fact><Fact k="Banking">{cur.e}%</Fact>{cur.speed && <Fact k="Design speed">{cur.speed} km/h</Fact>}</dl></>}
      <h2 className="mt-6 text-[15px] font-semibold text-ink">Hardest curves</h2>
      {worst.map(c => <button key={c.sr} onClick={() => setPick(c.sr)} aria-pressed={cur?.sr === c.sr} className={`flex w-full items-center gap-3 border-b border-rule px-1 py-2 text-left text-[13px] hover:bg-reg-wash ${cur?.sr === c.sr ? 'bg-reg-tint' : ''}`}><span className="h-2.5 w-2.5 rounded-full" style={{ background: col(c.f) }} /><span className="ch flex-1 text-ink">{fmtCh(c.start)}</span><span className="text-ink-3">R {c.radius} m</span><span className="num w-10 text-right font-semibold text-ink">{c.f.toFixed(2)}</span></button>)}
      <Basis>Radius and banking come from the curve report. Friction needed = V²/127R − e, against the {LIMIT} limit in IRC:73-1980. This screens curves only; the safety audit page screens the rest. Heights on the model are exaggerated.</Basis>
    </div>} />
}
