import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as THREE from 'three'
import type { Observation, TwinModel } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh } from '@/lib/fmt'
import { isMajor, buildParts } from '@/lib/parts'
import { SevGlyph } from '@/components/Severity'
import { Basis, Fact, Frame, Label, Stage, useJson } from './shared'

type Spans = [number, number][]
interface Gad { page: number; kind: string | null; ch: number | null; fields: Record<string, { value: any }>; ev: { file: string } }
const list = (s: Spans) => s.flatMap(([n, L]) => Array<number>(Math.round(n)).fill(L))
const txt = (s?: Spans | null) => (s?.length ? s.map(([n, L]) => `${n} × ${L} m`).join(' + ') : 'Not given')
const PART = { foundation: ['Foundations', '#857f70'], sub: ['Piers and abutments', '#c4bdac'], deck: ['Deck', '#dcd6c7'], wear: ['Road surface', '#33383b'], barrier: ['Crash barriers', '#f08c00'] } as const
type PartKey = keyof typeof PART

export default function Bridge({ cid, model }: { cid: string; model: TwinModel }) {
  const review = useStore(s => s.review)
  const gad = useJson<{ sheets: Gad[] } | null>(`/api/extracted?role=gad_drawings&cid=${cid}`)
  const items = useMemo(() => buildParts(model, null).filter(isMajor).sort((a, b) => ['major_bridge', 'flyover', 'minor_bridge'].indexOf(b.kind) - ['major_bridge', 'flyover', 'minor_bridge'].indexOf(a.kind)), [model])
  // the register belongs to this corridor unless an uploaded package is open
  const mine = review?.cid === cid ? review.observations : []
  const obsAt = (ch: number): Observation[] => mine.filter(o => o.ch_from !== null && Math.abs(o.ch_from - ch) <= 60 && /^(DRG|TEC-07|TEC-11|SCH-08)/.test(o.rule_id))
  const ranked = items.map(p => ({ p, obs: obsAt(p.ch) })).sort((a, b) => b.obs.length - a.obs.length || (b.p.structure?.length ?? 0) - (a.p.structure?.length ?? 0))
  const [pid, setPid] = useState<string | null>(null)
  const cur = ranked.find(r => r.p.pid === pid) ?? ranked[0]
  const [apart, setApart] = useState(0)
  const [hot, setHot] = useState<PartKey | null>(null)
  if (!cur) return <div className="p-8 text-[13px] text-ink-3">This corridor has no bridges, flyovers or underpasses on record.</div>
  const s = cur.p.structure!
  const under = ['vup', 'lvup', 'pup'].includes(s.kind)
  const sheet = gad.data?.sheets?.find(g => g.kind === s.kind && g.ch !== null && Math.abs(g.ch - s.ch) <= 200)
  const drawn = sheet?.fields.spans?.value as Spans | undefined
  const drawnClr = sheet?.fields.clearance?.value as number | undefined
  const gave = s.spans?.length ? s.spans : null
  const spanDiff = !!drawn && !!gave && JSON.stringify(list(drawn)) !== JSON.stringify(list(gave))
  const clrDiff = drawnClr !== undefined && s.clearance !== null && Math.abs(drawnClr - s.clearance) > 0.01
  const est = !gave
  const spans = gave ? list(gave) : [s.length]
  const L = spans.reduce((a, b) => a + b, 0)

  return <Frame
    scene={<>
      <Stage key={s.id} label={`3-D model of the ${cur.p.name} at ${fmtCh(s.ch)}`} cam={[L * 0.4 + 24, L * 0.5 + 24, L * 1.25 + 56]} target={[0, 4, 0]} shadow={L * 2 + 80}>
        <Model spans={spans} under={under} water={s.kind.includes('bridge')} clearance={s.clearance ?? (under ? 5.5 : 6.5)} given={s.clearance !== null} apart={apart} hot={hot} onHot={setHot} />
        {drawn && spanDiff && <Ghost spans={list(drawn)} y={(s.clearance ?? 6.5) + 4 + apart * 26} />}
      </Stage>
      <div className="plate absolute left-3 top-3 max-w-[280px] px-3 py-2 text-[12.5px] text-ink-2">{(Object.keys(PART) as PartKey[]).map(k => <button key={k} onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(k)} onBlur={() => setHot(null)} className={`flex w-full items-center gap-2 py-0.5 ${hot === k ? 'font-semibold text-ink' : ''}`}><span className="h-2.5 w-3.5 border border-black/20" style={{ background: PART[k][1] }} />{PART[k][0]}</button>)}
        {spanDiff && <div className="mt-1 flex items-center gap-2 border-t border-rule pt-1.5 text-crit"><span className="h-2.5 w-3.5 border-2 border-crit" />As drawn</div>}</div>
    </>}
    bar={<label className="flex items-center gap-4 text-[13px] font-medium"><span className="whitespace-nowrap">Take it apart</span><input type="range" min={0} max={1} step={0.01} value={apart} onChange={e => setApart(+e.target.value)} className="flex-1" /></label>}
    side={<div className="p-5">
      <label className="block text-[12.5px] text-ink-3">Structure
        <select className="field mt-1 w-full font-semibold" value={cur.p.pid} onChange={e => setPid(e.target.value)}>{ranked.map(({ p, obs }) => <option key={p.pid} value={p.pid}>{p.name} at {fmtCh(p.ch)}{obs.length ? ` · ${obs.length} ${obs.length === 1 ? 'finding' : 'findings'}` : ''}</option>)}</select></label>
      <h2 className="mt-5 text-[15px] font-semibold text-ink">Schedule B and the drawing</h2>
      <table className="tbl mt-2"><thead><tr><th /><th>Schedule B</th><th>Drawing</th></tr></thead><tbody>
        <tr><td>Spans</td><td className="font-semibold text-ink">{txt(s.spans)}</td><td className={spanDiff ? 'font-semibold text-crit' : ''}>{sheet ? txt(drawn) : 'No drawing'}</td></tr>
        <tr><td>Clearance</td><td className="font-semibold text-ink">{s.clearance ? `${s.clearance} m` : 'Not given'}</td><td className={clrDiff ? 'font-semibold text-crit' : ''}>{drawnClr !== undefined ? `${drawnClr} m` : sheet ? 'Not given' : 'No drawing'}</td></tr>
      </tbody></table>
      <dl className="mt-3"><Fact k="Length between end supports">{L.toFixed(1)} m</Fact>
        {sheet?.fields.drawing_no && <Fact k="Drawing number">{sheet.fields.drawing_no.value}</Fact>}
        {sheet?.fields.foundation && <Fact k="Foundation, from drawing">{String(sheet.fields.foundation.value).toLowerCase()}</Fact>}</dl>
      {sheet && <Link to={`/drawings?sheet=${encodeURIComponent(`${sheet.ev.file}|${sheet.page}`)}`} className="btn mt-4 no-underline">Open the drawing</Link>}
      <h2 className="mt-6 text-[15px] font-semibold text-ink">Findings here</h2>
      {cur.obs.map(o => <Link key={o.id} to={`/observations?obs=${o.id}`} className="flex gap-2.5 border-b border-rule py-2.5 text-[13px] leading-snug text-ink no-underline hover:bg-reg-wash"><span className="mt-0.5"><SevGlyph s={o.severity_final} /></span>{o.title}</Link>)}
      {!cur.obs.length && <p className="mt-1 text-[13px] text-ink-3">{review ? 'No findings within 60 m of this structure.' : 'Loading findings…'}</p>}
      <Basis>Spans{s.clearance ? ' and clearance' : ''} {est ? 'are not listed, so the model shows one span of the recorded length' : 'come from Schedule B'}. Deck depth, piers and foundations are illustrative. No sensors are connected.</Basis>
    </div>} />
}

function Lift({ y, children }: { y: number; children: React.ReactNode }) {
  const r = useRef<THREE.Group>(null)
  useFrame((_, dt) => { if (r.current) r.current.position.y += (y - r.current.position.y) * (1 - Math.exp(-dt * 9)) })
  return <group ref={r}>{children}</group>
}

function Model({ spans, under, water, clearance, given, apart, hot, onHot }: { given: boolean; spans: number[]; under: boolean; water: boolean; clearance: number; apart: number; hot: PartKey | null; onHot: (k: PartKey | null) => void }) {
  const L = spans.reduce((a, b) => a + b, 0), W = 25, H = clearance
  const joints = [-L / 2]; for (const s of spans) joints.push(joints[joints.length - 1] + s)
  const piers = under ? [joints[0], joints[joints.length - 1]] : joints
  const mat = (k: PartKey) => <meshStandardMaterial color={hot === k ? '#f08c00' : PART[k][1]} roughness={0.85} />
  const on = (k: PartKey) => ({ onPointerOver: (e: { stopPropagation: () => void }) => { e.stopPropagation(); onHot(k) }, onPointerOut: () => onHot(null) })
  const depth = Math.max(1, Math.min(2.4, Math.max(...spans) / 16))
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow><planeGeometry args={[L + 90, 120]} /><meshStandardMaterial color="#d8d2c2" /></mesh>
      {water && !under && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}><planeGeometry args={[L * 0.72, 120]} /><meshStandardMaterial color="#7fa6b8" roughness={0.25} /></mesh>}
      {!water && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}><planeGeometry args={[under ? Math.max(4, L - 3) : 16, 120]} /><meshStandardMaterial color="#50555a" /></mesh>}
      <group {...on('foundation')}><Lift y={-apart * 0.2}>{piers.map(x => <mesh key={x} position={[x, 0.45, 0]} castShadow><boxGeometry args={[4, 0.9, W + 1]} />{mat('foundation')}</mesh>)}</Lift></group>
      <group {...on('sub')}><Lift y={apart * 7}>{piers.map((x, i) => i === 0 || i === piers.length - 1
        ? <mesh key={x} position={[x, 0.9 + H / 2, 0]} castShadow receiveShadow><boxGeometry args={[1.4, H, W]} />{mat('sub')}</mesh>
        : <group key={x} position={[x, 0, 0]}>{[-8, -2.7, 2.7, 8].map(z => <mesh key={z} position={[0, 0.9 + (H - 1) / 2, z]} castShadow><cylinderGeometry args={[0.7, 0.7, H - 1, 18]} />{mat('sub')}</mesh>)}<mesh position={[0, 0.4 + H, 0]} castShadow><boxGeometry args={[2, 1, W - 1]} />{mat('sub')}</mesh></group>)}</Lift></group>
      <group {...on('deck')}><Lift y={apart * 16}>{spans.map((s, i) => <RoundedBox key={i} args={[s - 0.15, depth, W]} radius={0.12} position={[joints[i] + s / 2, 0.9 + H + depth / 2, 0]} castShadow receiveShadow>{mat('deck')}</RoundedBox>)}</Lift></group>
      <group {...on('wear')}><Lift y={apart * 22}><mesh position={[0, 1 + H + depth, 0]} receiveShadow><boxGeometry args={[L, 0.16, W - 1.6]} />{mat('wear')}</mesh>
        {Array.from({ length: Math.floor(L / 9) }, (_, i) => [-5.6, 5.6].map(z => <mesh key={`${i}${z}`} position={[-L / 2 + 3 + i * 9, 1.1 + H + depth, z]}><boxGeometry args={[3, 0.03, 0.18]} /><meshBasicMaterial color="#ffffff" /></mesh>))}</Lift></group>
      <group {...on('barrier')}><Lift y={apart * 26}>{[-W / 2 + 0.4, 0, W / 2 - 0.4].map(z => <mesh key={z} position={[0, 1.6 + H + depth, z]} castShadow><boxGeometry args={[L, 1.1, 0.4]} />{mat('barrier')}</mesh>)}</Lift></group>
      <group position={[under ? 0 : joints[0] + spans[0] / 2, 0, W / 2 + 2]}><mesh position={[0, 0.9 + H / 2, 0]}><boxGeometry args={[0.1, H, 0.1]} /><meshBasicMaterial color="#1554c0" /></mesh>
        <Label position={[0.6, 0.9 + H / 2, 0]} text={`${H.toFixed(1)} m${given ? '' : ' (assumed)'}`} scale={2.4 + L / 60} /></group>
    </group>
  )
}

/** the spans as the drawing shows them, in outline over the Schedule B model */
function Ghost({ spans, y }: { spans: number[]; y: number }) {
  const L = spans.reduce((a, b) => a + b, 0)
  let x = -L / 2
  return <group position={[0, y, 0]}>{spans.map((s, i) => { const c = x + s / 2; x += s; return <mesh key={i} position={[c, 0, 0]}><boxGeometry args={[s - 0.4, 1.4, 25.6]} /><meshBasicMaterial color="#b3261e" wireframe /></mesh> })}</group>
}
