import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import * as THREE from 'three'
import { Basis, Fact, Frame, Label, Stage, useJson } from './shared'

const ORDER: [string, string, string][] = [['BC', 'Bituminous concrete', '#2b2f32'], ['DBM', 'Dense bituminous macadam', '#474b4e'], ['Reinforced WMM', 'Reinforced wet mix macadam', '#9b958a'], ['WMM', 'Wet mix macadam', '#9b958a'], ['GSB', 'Granular sub-base', '#b8ad95'], ['Subgrade', 'Subgrade', '#a88558']]
interface Series { crust: Record<string, number>; alone: number[]; renewed: number[]; due: number | null }
interface Pav { msa: number; cbr: number; years: number; life_stated: boolean; trigger: number; start: number; dpr: Series; schedule_b: Series | null; minimum: Record<string, number> }

export default function Pavement({ cid }: { cid: string }) {
  const q = useJson<Pav>(`/api/twin/${cid}/pavement`)
  const [year, setYear] = useState(0)
  const [apart, setApart] = useState(0.35)
  const [which, setWhich] = useState<'dpr' | 'schedule_b'>('dpr')
  const [renew, setRenew] = useState(false)
  const d = q.data
  const cur = d ? (which === 'schedule_b' && d.schedule_b) || d.dpr : null
  const layers = useMemo(() => ORDER.flatMap(([k, name, col]) => (cur?.crust[k] ? [{ k, name, col, mm: cur.crust[k] }] : [])), [cur])
  if (q.error) return <div className="p-8 text-[13px] text-ink-3">This DPR does not give enough to model its pavement: it needs a flexible pavement table, design traffic and soil strength.</div>
  if (!d || !cur) return <div className="skeleton m-6 h-96" />
  const series = renew ? cur.renewed : cur.alone
  const y = Math.min(year, d.years), iri = series[y], bad = iri >= d.trigger
  const thin = layers.filter(l => which === 'dpr' && d.minimum[l.k] && l.mm < d.minimum[l.k])
  return <Frame
    scene={<Stage label="Cut-away model of the road crust" cam={[24, 22, 34]} target={[2.5, 3.5, 0]} shadow={60}><Block layers={layers} apart={apart} wear={Math.min(1, Math.max(0, (iri - d.start) / 4))} thin={thin.map(l => l.k)} /></Stage>}
    bar={<div className="grid gap-2">
      <label className="flex items-center gap-4 text-[13px] font-medium"><span className="w-24 whitespace-nowrap">Year <b className="font-mono">{y}</b></span><input type="range" min={0} max={d.years} value={y} onChange={e => setYear(+e.target.value)} className="flex-1" /></label>
      <label className="flex items-center gap-4 text-[13px] font-medium"><span className="w-24 whitespace-nowrap">Pull apart</span><input type="range" min={0} max={1} step={0.01} value={apart} onChange={e => setApart(+e.target.value)} className="flex-1" /></label>
    </div>}
    side={<div className="p-5">
      {d.schedule_b && <div className="seg plate mb-5"><button aria-pressed={which === 'dpr'} onClick={() => setWhich('dpr')}>DPR crust</button><button aria-pressed={which === 'schedule_b'} onClick={() => setWhich('schedule_b')}>Schedule B minimum</button></div>}
      <h2 className="text-[15px] font-semibold text-ink">Predicted roughness in year {y}</h2>
      <div className="mt-2 flex items-baseline gap-2"><span className={`font-mono text-[42px] leading-none tracking-[-0.05em] ${bad ? 'text-crit' : 'text-ink'}`}>{iri.toFixed(1)}</span><span className="text-[13px] text-ink-3">m/km IRI</span></div>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{cur.due !== null ? `Left alone, it needs its first renewal in year ${cur.due}.` : `Left alone, it stays below ${d.trigger} m/km for all ${d.years} years.`}{which === 'dpr' && d.schedule_b && d.schedule_b.due !== cur.due && ` Schedule B's minimum crust: ${d.schedule_b.due !== null ? `year ${d.schedule_b.due}` : 'no renewal needed'}.`}</p>
      <svg viewBox="0 0 300 122" className="mt-4 w-full" role="img" aria-label={`Predicted roughness over ${d.years} years, from ${series[0]} to ${series[d.years]} metres per kilometre`}><Curve a={series} y={y} trig={d.trigger} /></svg>
      <label className="mt-1 flex items-center gap-2 text-[13px] text-ink-2"><input type="checkbox" checked={renew} onChange={e => setRenew(e.target.checked)} /> Renew the surface whenever it is due</label>
      <h2 className="mt-6 text-[15px] font-semibold text-ink">Layers</h2>
      <table className="tbl mt-2"><thead><tr><th>Layer</th><th className="r">Shown</th><th className="r">Minimum</th></tr></thead><tbody>
        {layers.map(l => <tr key={l.k}><td><span className="mr-2 inline-block h-2.5 w-3 border border-black/20" style={{ background: l.col }} />{l.name}</td><td className={`r num whitespace-nowrap font-semibold ${thin.includes(l) ? 'text-crit' : 'text-ink'}`}>{l.mm} mm</td><td className="r num whitespace-nowrap">{d.minimum[l.k] ? `${d.minimum[l.k]} mm` : 'Not set'}</td></tr>)}
      </tbody></table>
      {thin.length > 0 && <p className="mt-2 text-[13px] font-medium text-crit">{thin.map(l => l.name).join(' and ')}: thinner than Schedule B allows. <Link to="/observations?area=technical">See the finding</Link></p>}
      <dl className="mt-3"><Fact k="Design traffic">{d.msa} msa over {d.years} years</Fact><Fact k="Subgrade strength">{d.cbr}% CBR</Fact></dl>
      <Basis>Layers, traffic and soil strength come from the DPR{d.life_stated ? '' : '; the 20-year life is assumed'}. Roughness is an HDM-4 style estimate from a new road at {d.start} m/km, with traffic spread evenly. It is not a measurement. Cracks are illustrative.</Basis>
    </div>} />
}

function Curve({ a, y, trig }: { a: number[]; y: number; trig: number }) {
  const hi = Math.max(...a, trig) * 1.1, X = (i: number) => 24 + (i / (a.length - 1)) * 268, Y = (v: number) => 104 - (v / hi) * 94
  return <><line x1="24" x2="292" y1={Y(trig)} y2={Y(trig)} stroke="var(--color-crit)" strokeDasharray="4 3" /><text x="28" y={Y(trig) - 4} fontSize="11" fill="var(--color-crit)">Renewal due</text>
    <path d={'M' + a.map((v, i) => `${X(i)} ${Y(v)}`).join('L')} fill="none" stroke="var(--color-ink)" strokeWidth="2" /><line x1={X(y)} x2={X(y)} y1="8" y2="104" stroke="var(--color-saf)" /><circle cx={X(y)} cy={Y(a[y])} r="4.5" fill="var(--color-saf)" />
    <text x="24" y="118" fontSize="11" fill="var(--color-ink-3)">Year 0</text><text x="292" y="118" fontSize="11" textAnchor="end" fill="var(--color-ink-3)">Year {a.length - 1}</text></>
}

/** the crust as a stepped block, so every layer shows its top */
function Block({ layers, apart, wear, thin }: { layers: { k: string; name: string; col: string; mm: number }[]; apart: number; wear: number; thin: string[] }) {
  const cracks = useMemo(() => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    return Array.from({ length: 90 }, () => {
      let x = rnd() * 9 - 4.5, z = rnd() * 9 - 4.5, a = rnd() * 6.3
      const P: number[] = []
      for (let k = 0; k < 6; k++) { const x1 = x + Math.cos(a) * 0.45, z1 = z + Math.sin(a) * 0.45; if (Math.abs(x1) > 4.9 || Math.abs(z1) > 4.9) break; P.push(x, 0, z, x1, 0, z1); x = x1; z = z1; a += (rnd() - 0.5) * 1.6 }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g
    })
  }, [])
  const rev = [...layers].reverse()
  let y = 0
  return <group position={[-3, 0.2, 0]}>{rev.map((l, i) => {
    const h = Math.max(0.28, l.mm / 160), base = y + i * apart * 1.3
    y += h
    const size = 10 + (rev.length - 1 - i) * 0.9
    return <group key={l.k} position={[0, base + h / 2, 0]}>
      <mesh castShadow receiveShadow><boxGeometry args={[size, h, size]} /><meshStandardMaterial color={l.col} roughness={0.95} emissive={thin.includes(l.k) ? '#7a1710' : '#000'} emissiveIntensity={0.28} /></mesh>
      {i === rev.length - 1 && <group position={[0, h / 2 + 0.03, 0]}>
        {[-3.6, -0.6, 2.4].map(x => <mesh key={x} position={[x, 0, 0]}><boxGeometry args={[1.5, 0.015, 0.16]} /><meshBasicMaterial color="#efece4" /></mesh>)}
        {cracks.slice(0, Math.round(wear * cracks.length)).map((g, k) => <lineSegments key={k} geometry={g}><lineBasicMaterial color="#a79f8f" /></lineSegments>)}
      </group>}
      <Label position={[size / 2 + 0.5, 0, size / 2 - 5]} text={`${l.name}  ${l.mm} mm`} />
    </group>
  })}</group>
}
