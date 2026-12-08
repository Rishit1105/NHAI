import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Sky } from '@react-three/drei'
import { useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Geometry, TwinModel, TwinState } from '@/lib/api'
import { fmtCh } from '@/lib/fmt'
import { Centreline } from '@/twin/geo'
import { Terrain } from '@/twin/Terrain'
import { Road } from '@/twin/Road'
import { Structures } from '@/twin/Structures'
import { waterNormal } from '@/twin/textures'
import { Basis, Fact, Frame } from './shared'

const CROSS = new Set(['box_culvert', 'pipe_culvert', 'minor_bridge', 'major_bridge'])
const NEAR = 300, HALF = 900

/** valleys along the ground line: at least 1.5 m below the land within 1 km on both sides */
function lowPoints(geo: Geometry, model: TwinModel) {
  const p = geo.points, n = p.length, R = 50
  const g = p.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) { s += p[k][4]; c++ } return s / c })
  const cross = model.structures.filter(s => CROSS.has(s.kind))
  const out: { i: number; ch: number; depth: number; gap: number; what: string }[] = []
  for (let i = R; i < n - R; i++) {
    let l = -1e9, r = -1e9, min = true
    for (let k = 1; k <= R; k++) { l = Math.max(l, g[i - k]); r = Math.max(r, g[i + k]); if (k <= 20 && (g[i - k] < g[i] || g[i + k] < g[i])) { min = false; break } }
    if (!min) continue
    const depth = Math.min(l, r) - g[i]
    if (depth < 1.5 || (out.length && p[i][0] - out[out.length - 1].ch < 400)) continue
    let gap = Infinity, what = ''
    for (const s of cross) { const d = Math.abs(s.ch - p[i][0]) - s.length / 2; if (d < gap) { gap = Math.max(0, d); what = s.label } }
    out.push({ i, ch: p[i][0], depth, gap, what })
  }
  return out.sort((a, b) => Number(b.gap > NEAR) - Number(a.gap > NEAR) || b.depth - a.depth)
}

export default function Flood({ geo, model }: { geo: Geometry; model: TwinModel }) {
  const lows = useMemo(() => lowPoints(geo, model), [geo, model])
  const cl = useMemo(() => new Centreline(geo), [geo])
  const [ch, setCh] = useState<number | null>(null)
  const [depth, setDepth] = useState(1)
  const cur = lows.find(l => l.ch === ch) ?? lows[0]
  const bare = lows.filter(l => l.gap > NEAR)
  const built = useMemo(() => ({ stretches: model.stretches.map(s => ({ id: s.id, from: s.from, to: s.to, p: Object.fromEntries(model.layers.map(l => [l.key, 1])) })), structures_state: model.structures.map(s => ({ id: s.id, p: Object.fromEntries(model.struct_stages.map(g => [g, 1])), overall: 1 })), crews: [] }) as unknown as TwinState, [model])
  if (!cur) return <div className="p-8 text-[13px] text-ink-3">The ground along this corridor has no low point deeper than 1.5 m.</div>
  const base = geo.points[cur.i][4], level = base + depth
  const win = geo.points.filter(p => Math.abs(p[0] - cur.ch) <= HALF)
  const wet = win.filter(p => p[4] < level).length * 20, over = win.filter(p => p[3] < level).length * 20
  const board = Math.min(...win.filter(p => p[4] < level || p[0] === cur.ch).map(p => p[3] - level))
  return <Frame
    scene={<>
      <div className="absolute inset-0" role="img" aria-label={`Terrain at ${fmtCh(cur.ch)} with water ${depth.toFixed(1)} metres deep at the low point`}><Scene key={`${model.id}${cur.ch}`} cl={cl} model={model} ch={cur.ch} level={level - cl.frame.base} built={built} /></div>
      <div className="absolute right-2 top-2 bg-sheet/80 px-1.5 text-[11px] text-ink-3">Imagery © Esri World Imagery · Elevation: AWS Terrain Tiles</div>
    </>}
    bar={<label className="flex items-center gap-4 text-[13px] font-medium"><span className="w-40 whitespace-nowrap">Water <b className="font-mono">{depth.toFixed(1)} m</b> deep</span><input type="range" min={0} max={10} step={0.1} value={depth} onChange={e => setDepth(+e.target.value)} className="flex-1" /></label>}
    side={<div className="p-5">
      <h2 className="text-[15px] font-semibold text-ink">Low point at {fmtCh(cur.ch)}</h2>
      <p className={`mt-1 text-[22px] font-semibold tracking-[-0.02em] ${over ? 'text-crit' : 'text-ok'}`}>{over ? 'Water over the road' : 'Road stays dry'}</p>
      <dl className="mt-2"><Fact k="Road above the water" tone={board < 0 ? 'bad' : undefined}>{board.toFixed(1)} m</Fact><Fact k="Road under water" tone={over ? 'bad' : undefined}>{over} m</Fact><Fact k="Ground under water">{wet} m</Fact><Fact k="Nearest culvert or bridge" tone={cur.gap > NEAR ? 'bad' : undefined}>{Number.isFinite(cur.gap) ? `${Math.round(cur.gap)} m` : 'None'}</Fact></dl>
      <h2 className="mt-6 text-[15px] font-semibold text-ink">Low points along the road</h2>
      <p className="mt-0.5 text-[13px] text-ink-3"><b className={bare.length ? 'text-crit' : 'text-ok'}>{bare.length}</b> of {lows.length} have no culvert or bridge within {NEAR} m.</p>
      <div className="mt-2 max-h-[320px] overflow-y-auto border-t border-rule">{lows.slice(0, 60).map(l => <button key={l.ch} aria-pressed={l === cur} onClick={() => setCh(l.ch)} className={`flex w-full items-center gap-3 border-b border-rule px-1 py-2 text-left text-[13px] hover:bg-reg-wash ${l === cur ? 'bg-reg-tint' : ''}`}><span className={`h-2.5 w-2.5 ${l.gap > NEAR ? 'rotate-45 bg-crit' : 'rounded-full bg-ok'}`} /><span className="ch flex-1 text-ink">{fmtCh(l.ch)}</span><span className="text-ink-3">{l.gap > NEAR ? 'No crossing near' : l.what}</span><span className="num w-16 text-right">{l.depth.toFixed(1)} m low</span></button>)}</div>
      <Basis>A level water surface over terrain data, within {HALF} m of the low point. It is a screening view, not a flood forecast: it has no rainfall, river flow or drainage in it. The terrain data is coarse, so confirm low points on site.</Basis>
    </div>} />
}

function Scene({ cl, model, ch, level, built }: { cl: Centreline; model: TwinModel; ch: number; level: number; built: TwinState }) {
  const a = ch - HALF, b = ch + HALF
  const box = useMemo<[number, number, number, number]>(() => { const w = cl.window(a, b), xs = w.map(p => p.x), zs = w.map(p => p.z); return [Math.min(...xs) - 350, Math.min(...zs) - 350, Math.max(...xs) + 350, Math.max(...zs) + 350] }, [cl, a, b])
  const c = cl.at(ch)
  const [ready, setReady] = useState(false)
  const cam: [number, number, number] = [c.x - c.hx * 330 - c.hz * 260, c.frl + 190, c.z - c.hz * 330 + c.hx * 260]
  return <>
    <Canvas dpr={[1, 1.25]} camera={{ position: cam, fov: 40, near: 2, far: 20000 }} gl={{ preserveDrawingBuffer: true }}>
      <color attach="background" args={['#c4ccd0']} /><fog attach="fog" args={['#c4ccd0', 900, 3600]} />
      <Sky distance={15000} sunPosition={[0.5, 0.35, 0.4]} turbidity={10} rayleigh={1.4} />
      <hemisphereLight args={['#eef4fb', '#8d7d5e', 1.4]} /><directionalLight position={[900, 1100, 600]} intensity={2} color="#fff0d9" />
      <Terrain cl={cl} box={box} zImg={16} zDem={14} seg={200} carve={{ a, b }} onReady={() => setReady(true)} />
      <Road cl={cl} a={a} b={b} state={built} structures={model.structures} sideRoads={model.side_roads} />
      <Structures cl={cl} a={a} b={b} structures={model.structures} state={built} />
      <Water box={box} level={level} />
      <OrbitControls makeDefault target={[c.x, c.frl, c.z]} enableDamping maxPolarAngle={Math.PI / 2.1} maxDistance={2200} />
    </Canvas>
    {!ready && <div className="plate pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-3 py-2 text-[13px]">Loading terrain…</div>}
  </>
}

function Water({ box, level }: { box: [number, number, number, number]; level: number }) {
  const r = useRef<THREE.Mesh>(null)
  const n = useMemo(() => { const t = waterNormal().clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60); t.needsUpdate = true; return t }, [])
  useFrame((_, dt) => { n.offset.x += dt * 0.02; if (r.current) r.current.position.y += (level - r.current.position.y) * (1 - Math.exp(-dt * 5)) })
  return <mesh ref={r} rotation={[-Math.PI / 2, 0, 0]} position={[(box[0] + box[2]) / 2, level, (box[1] + box[3]) / 2]}><planeGeometry args={[box[2] - box[0], box[3] - box[1]]} /><meshStandardMaterial color="#3d7391" normalMap={n} normalScale={new THREE.Vector2(0.3, 0.3)} roughness={0.15} transparent opacity={0.72} depthWrite={false} /></mesh>
}
