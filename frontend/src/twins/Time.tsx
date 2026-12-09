import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Empty } from '@/components/Common'
import * as THREE from 'three'
import { Pause, Play } from 'lucide-react'
import type { Geometry, TwinModel } from '@/lib/api'
import { fmtDate } from '@/lib/parts'
import { fmtCh, pct } from '@/lib/fmt'
import { Band, Basis, Fact, Frame, Sheet, Stage, useJson, useRibbon, type Ribbon } from './shared'

interface FrameAt { day: number; date: string; road: number[]; structures: number[]; planned: number; built: number }
interface Timeline { today: number; end: number; frames: FrameAt[] }

export default function Time({ cid, geo, model }: { cid: string; geo: Geometry; model: TwinModel }) {
  const q = useJson<Timeline>(`/api/twin/${cid}/timeline`)
  const rb = useRibbon(geo)
  const [at, setAt] = useState<number | null>(null)
  const [play, setPlay] = useState(false)
  const T = q.data, last = (T?.frames.length ?? 1) - 1
  const start = T ? Math.round((T.today / T.end) * last) : 0
  const k = Math.min(at ?? start, last)
  useEffect(() => {
    if (!play || !T) return
    const t = window.setInterval(() => setAt(v => { const n = (v ?? start) + 1; return n > last ? last : n }), 160)
    return () => window.clearInterval(t)
  }, [play, T, last, start])
  useEffect(() => { if (play && k >= last) setPlay(false) }, [play, k, last])
  if (q.error) return <Empty title="No construction programme">This corridor has no programme to play. It needs a DPR with Schedule B, or a live site feed.</Empty>
  if (!T || !rb) return <div className="skeleton m-6 h-96" />
  const f = T.frames[k]
  const done = f.road.filter(v => v >= 0.99).length, doing = f.road.filter(v => v > 0.01 && v < 0.99).length
  const late = model.stretches.map((s, i) => ({ s, p: f.road[i] })).filter(x => x.p > 0.01 && x.p < 0.99).sort((a, b) => a.p - b.p)
  return <Frame
    scene={<>
      <Stage label={`The corridor on ${fmtDate(f.date)}, ${pct(f.built, 0)} of the road built`} cam={[0, 150, 250]}>
        <Sheet />
        <Band rb={rb} color={() => '#6d695d'} colorKey="plain" width={1} wall={false} />
        <Bars rb={rb} model={model} f={f} />
      </Stage>
      <div className="plate absolute left-3 top-3 grid gap-1 px-3 py-2 text-[12.5px] text-ink-2">{([['#b7b1a1', 'Not started'], ['#e2641a', 'Being built'], ['#2b8a6b', 'Complete'], ['#1f5f94', 'Bridge or culvert']] as const).map(([c, l]) => <span key={l} className="flex items-center gap-2"><span className="h-2.5 w-2.5" style={{ background: c }} />{l}</span>)}<span className="text-ink-3">Taller means more built</span></div>
    </>}
    bar={<div className="flex items-center gap-3 text-[13px]">
      <button className="btn btn-primary" onClick={() => { if (k >= last) setAt(0); setPlay(p => !p) }}>{play ? <Pause size={15} /> : <Play size={15} />}{play ? 'Pause' : 'Play'}</button>
      <input type="range" aria-label="Date" aria-valuetext={fmtDate(f.date)} min={0} max={last} value={k} onChange={e => { setPlay(false); setAt(+e.target.value) }} className="flex-1" />
      <span className="w-24 text-right font-semibold">{fmtDate(f.date)}</span>
      <button className="btn btn-sm" onClick={() => { setPlay(false); setAt(null) }}>Today</button>
    </div>}
    side={<div className="p-5">
      <div className="flex items-baseline gap-2"><span className="font-mono text-[42px] leading-none tracking-[-0.05em] text-ink">{pct(f.built, 0)}</span><span className="text-[13px] text-ink-3">of the road built</span></div>
      <p className={`mt-2 text-[13px] font-medium ${f.built + 0.005 < f.planned ? 'text-crit' : 'text-ok'}`}>{f.built + 0.005 < f.planned ? `${((f.planned - f.built) * 100).toFixed(0)} points behind plan` : 'On or ahead of plan'}</p>
      <dl className="mt-3"><Fact k="Day">{f.day} of {T.end}</Fact><Fact k="Packages complete">{done} of {f.road.length}</Fact><Fact k="Packages being built">{doing}</Fact><Fact k="Structures complete">{f.structures.filter(v => v >= 0.99).length} of {f.structures.length}</Fact></dl>
      <h2 className="mt-6 text-[15px] font-semibold text-ink">Being built, least done first</h2>
      {late.slice(0, 8).map(({ s, p }) => <div key={s.id} className="flex items-center gap-3 border-b border-rule py-2 text-[13px]"><span className="ch flex-1 text-ink">{fmtCh(s.from)} – {fmtCh(s.to)}</span><span className="h-1.5 w-20 bg-rule"><span className="block h-full bg-saf" style={{ width: `${p * 100}%` }} /></span><span className="num w-9 text-right font-semibold">{pct(p, 0)}</span></div>)}
      {!late.length && <p className="mt-1 text-[13px] text-ink-3">No package is being built on this date.</p>}
      <Basis><span className="sim-tag">Simulated</span> The programme and progress are simulated, not a site record. Structures come from {model.layout_source.includes('synthetic') ? 'the synthetic DPR' : 'the corridor model'}.</Basis>
    </div>} />
}

function Bars({ rb, model, f }: { rb: Ribbon; model: TwinModel; f: FrameAt }) {
  const road = useRef<THREE.InstancedMesh>(null), st = useRef<THREE.InstancedMesh>(null)
  const structs = useMemo(() => model.structures.map((s, i) => ({ s, i, p: rb.at(s.ch) })), [model, rb])
  const len = useMemo(() => Math.max(0.25, 0.8 * rb.pts.reduce((a, p, i) => a + (i ? Math.hypot(p.x - rb.pts[i - 1].x, p.z - rb.pts[i - 1].z) : 0), 0) / model.stretches.length), [rb, model])
  useLayoutEffect(() => {
    const o = new THREE.Object3D(), c = new THREE.Color()
    model.stretches.forEach((s, i) => {
      const p = rb.at((s.from + s.to) / 2), v = f.road[i], h = 0.3 + v * 14
      o.position.set(p.x, p.y + h / 2, p.z); o.rotation.set(0, Math.atan2(p.nx, p.nz), 0); o.scale.set(len, h, 2.2); o.updateMatrix()
      road.current?.setMatrixAt(i, o.matrix); road.current?.setColorAt(i, c.set(v >= 0.99 ? '#2b8a6b' : v > 0.01 ? '#e2641a' : '#b7b1a1'))
    })
    structs.forEach(({ i, p, s }) => {
      const big = !s.kind.includes('culvert'), h = 0.2 + f.structures[i] * (big ? 9 : 4)
      o.position.set(p.x + p.nx * 3.4, h / 2, p.z + p.nz * 3.4); o.rotation.set(0, 0, 0); o.scale.set(big ? 1.3 : 0.6, h, big ? 1.3 : 0.6); o.updateMatrix(); st.current?.setMatrixAt(i, o.matrix)
    })
    for (const m of [road.current, st.current]) if (m) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere() }
  }, [rb, model, f, structs, len])
  return <>
    <instancedMesh ref={road} args={[undefined, undefined, model.stretches.length]} castShadow receiveShadow><boxGeometry /><meshStandardMaterial roughness={0.7} /></instancedMesh>
    {structs.length > 0 && <instancedMesh ref={st} args={[undefined, undefined, structs.length]} castShadow><cylinderGeometry args={[0.5, 0.5, 1, 12]} /><meshStandardMaterial color="#1f5f94" /></instancedMesh>}
  </>
}
