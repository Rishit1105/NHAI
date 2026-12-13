import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls, PerformanceMonitor, Sky } from '@react-three/drei'
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as THREE from 'three'
import { Pause, Play, Crosshair, Tags, MapPin, Users, ArrowRight, Moon, Sun, Sunset, Ruler, X } from 'lucide-react'
import { CodeOverlay } from './CodeOverlay'
import { CODE_COL, type CodeData, type CodeItem } from './codeCheck'
import type { Overlay, Severity, StoryCam, TwinModel, TwinState } from '@/lib/api'
import { ShotRig, StoryLayer, overlayAnchor } from './StoryLayer'
import { useStore, useLiveTwin } from '@/lib/store'
import { fmtCh } from '@/lib/fmt'
import { Centreline } from './geo'
import { Terrain, type Ground } from './Terrain'
import { Grass, Trees, Traffic, WorkZones } from './Life'
import { lat2tile, lon2tile } from './geo'
import { Road, useSurface, HW } from './Road'
import { Structures } from './Structures'
import { Crews } from './Crews'
import { SEV_HEX } from '@/components/Severity'
import { buildParts, fmtDate, fmtDays, isMajor, STATUS_DOT, type PartInfo } from '@/lib/parts'

const HALF = 1600

/**
 * The live feed arrives every second, but geometry only needs rebuilding when the site has visibly changed.
 * Returns the same state object until any layer moves by 4 %, a structure stage moves, or a crew moves 20 m.
 */
function useSceneState(state: TwinState | null) {
  const ref = useRef<{ key: string; st: TwinState | null }>({ key: '', st: null })
  if (!state) return ref.current.st
  let key = String(state.issues_open ?? 0)
  for (const s of state.stretches ?? []) for (const k in s.p) key += String.fromCharCode(65 + Math.round(s.p[k] * 25))
  for (const s of state.structures_state ?? []) key += String.fromCharCode(65 + Math.round(s.overall * 25))
  for (const c of state.crews) key += Math.round(c.ch / 20)
  if (key !== ref.current.key) ref.current = { key, st: state }
  return ref.current.st
}

export function camOffset(cl: Centreline, ch: number, dist = 0.62) {
  const c = cl.at(ch)
  return new THREE.Vector3(c.x - (c.hx * 230 + c.hz * 170) * dist, c.frl + 150 * dist, c.z - (c.hz * 230 - c.hx * 170) * dist)
}

function CameraRig({ focusCh, fly, onFly, cl, controls, dist = 0.62, range, dragging, onPan }: {
  focusCh: number; fly: boolean; onFly: (ch: number) => void; cl: Centreline; controls: React.RefObject<any>; dist?: number; range?: [number, number]
  dragging: React.RefObject<boolean>; onPan: (ch: number) => void
}) {
  const { camera } = useThree()
  const cur = useRef<THREE.Vector3 | null>(null)
  const flyCh = useRef<number | null>(null)
  const acc = useRef(0)
  const wasDrag = useRef(false)
  const panAcc = useRef(0)
  useEffect(() => { if (!fly) flyCh.current = null }, [fly])
  useFrame((_, dt) => {
    const ctl = controls.current
    if (!ctl) return
    // the user is dragging the ground: let OrbitControls move freely and report where along the road they are
    if (dragging.current && !fly && cur.current) {
      cur.current.copy(ctl.target)
      wasDrag.current = true
      panAcc.current += dt
      if (panAcc.current > 0.25) { panAcc.current = 0; onPan(cl.nearest(ctl.target.x, ctl.target.z, focusCh)) }
      return
    }
    if (wasDrag.current) { wasDrag.current = false; onPan(cl.nearest(ctl.target.x, ctl.target.z, focusCh)) }
    const fc = cl.at(focusCh)
    let goal = new THREE.Vector3(fc.x, fc.frl, fc.z)
    if (!cur.current || cur.current.distanceTo(goal) > 2600) {
      // first frame or a long jump along the corridor: snap to the standard oblique view
      cur.current = goal.clone()
      camera.position.copy(camOffset(cl, focusCh, dist))
    }
    if (fly) {
      if (flyCh.current === null) flyCh.current = range ? range[0] : focusCh
      // inside a part the flight loops over that part, slower; on the corridor it runs on to the end
      let next = flyCh.current + dt * (range ? 16 : 45)
      next = range ? (next > range[1] ? range[0] : next) : Math.min(cl.ch1 - 50, next)
      flyCh.current = next
      const c = cl.at(next)
      goal = new THREE.Vector3(c.x, c.frl, c.z)
      acc.current += dt
      if (acc.current > 0.6) { acc.current = 0; onFly(next) }
      const k0 = range ? 0.45 : 1
      const desired = new THREE.Vector3(c.x - (c.hx * 150 + c.hz * 60) * k0, c.frl + 70 * k0, c.z - (c.hz * 150 - c.hx * 60) * k0)
      camera.position.lerp(desired, 1 - Math.exp(-dt * 1.5))
    }
    const k = 1 - Math.exp(-dt * (fly ? 4 : 2.6))
    const delta = goal.clone().sub(cur.current).multiplyScalar(k)
    cur.current.add(delta)
    ctl.target.copy(cur.current)
    if (!fly) camera.position.add(delta)
    ctl.update()
  })
  return null
}

type PinPos = { o: TwinModel['observations'][number]; x: number; y: number; z: number; H: number; col: string; span: [number, number] | null }
function pinLayout(cl: Centreline, obs: TwinModel['observations'], a: number, b: number, surface: ReturnType<typeof useSurface>, selected: string | null): PinPos[] {
  // stagger stakes that share a chainage
  const seen = new Map<number, number>()
  return obs.filter(o => o.ch_from >= a && o.ch_from <= b).map(o => {
    const key = Math.round(o.ch_from / 40)
    const n = seen.get(key) ?? 0; seen.set(key, n + 1)
    const c = cl.at(o.ch_from)
    const q = cl.off(c, (n % 2 ? 1 : -1) * (HW + 4 + n * 3))
    return { o, x: q.x, y: Math.max(c.g, surface.top(o.ch_from)), z: q.z, H: selected === o.id ? 26 : 18, col: SEV_HEX[o.severity_final as Severity] ?? '#666',
      span: o.ch_to && o.ch_to - o.ch_from > 30 ? [o.ch_from, Math.min(o.ch_to, b)] : null }
  })
}

function Pins({ cl, pins, surface, selected, hover, onHover, onSelect }: {
  cl: Centreline; pins: PinPos[]; surface: ReturnType<typeof useSurface>
  selected: string | null; hover: string | null; onHover: (id: string | null) => void; onSelect: (id: string) => void
}) {
  const ring = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => { if (ring.current) { const s = 1 + (clock.elapsedTime % 1.6) * 1.4; ring.current.scale.set(s, s, s); (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - (clock.elapsedTime % 1.6) / 1.6) } })
  return (
    <group>
      {pins.map(({ o, x, y, z, H, col, span }) => {
        const sel = selected === o.id
        const dim = selected && !sel
        return (
          <group key={o.id}>
            <group position={[x, y, z]}
              onPointerOver={e => { e.stopPropagation(); onHover(o.id); document.body.style.cursor = 'pointer' }}
              onPointerOut={() => { onHover(null); document.body.style.cursor = '' }}
              onClick={e => { e.stopPropagation(); onSelect(o.id) }}>
              <mesh position={[0, H / 2, 0]}><cylinderGeometry args={[0.18, 0.18, H, 6]} /><meshStandardMaterial color="#3a3f46" transparent opacity={dim ? 0.3 : 1} /></mesh>
              <mesh position={[0, H + 1.6, 0]}><sphereGeometry args={[sel ? 2.6 : 1.9, 18, 14]} /><meshStandardMaterial color={col} emissive={col} emissiveIntensity={0.35} transparent opacity={dim ? 0.35 : 1} /></mesh>
              {sel && <mesh ref={ring} position={[0, 0.3, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[3, 3.6, 40]} /><meshBasicMaterial color={col} transparent /></mesh>}
            </group>
            {span && (sel || hover === o.id) && <SpanBand cl={cl} a={span[0]} b={span[1]} surface={surface} color={col} />}
          </group>
        )
      })}
    </group>
  )
}

type Tag = { id: string; pos: [number, number, number]; z: number; node: React.ReactNode }
/** Screen-space labels: projected every frame onto plain DOM nodes outside the canvas (no per-label React roots). */
function Projector({ tags, els }: { tags: Tag[]; els: React.RefObject<Map<string, HTMLDivElement>> }) {
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    for (const t of tags) {
      const el = els.current?.get(t.id)
      if (!el) continue
      v.set(t.pos[0], t.pos[1], t.pos[2]).project(camera)
      const vis = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15
      el.style.display = vis ? 'block' : 'none'
      if (vis) el.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px) translate(-50%, -100%)`
    }
  })
  return null
}

function SpanBand({ cl, a, b, surface, color }: { cl: Centreline; a: number; b: number; surface: ReturnType<typeof useSurface>; color: string }) {
  const geo = useMemo(() => {
    const P: number[] = []
    for (let s = a; s < b; s += 10) {
      const e = Math.min(b, s + 10), c0 = cl.at(s), c1 = cl.at(e)
      const y0 = Math.max(c0.g, surface.top(s)) + 0.4, y1 = Math.max(c1.g, surface.top(e)) + 0.4
      const p0 = cl.off(c0, -HW - 2), p1 = cl.off(c0, HW + 2), q0 = cl.off(c1, -HW - 2), q1 = cl.off(c1, HW + 2)
      P.push(p0.x, y0, p0.z, q0.x, y1, q0.z, p1.x, y0, p1.z, p1.x, y0, p1.z, q0.x, y1, q0.z, q1.x, y1, q1.z)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g
  }, [cl, a, b, surface])
  return <mesh geometry={geo}><meshBasicMaterial color={color} transparent opacity={0.28} side={THREE.DoubleSide} depthWrite={false} /></mesh>
}

/** Package boundaries as blue survey posts on both edges of the formation; the hovered or opened part gets edge rails. */
function PartMarks({ cl, parts, a, b, surface, hi, current }: { cl: Centreline; parts: PartInfo[]; a: number; b: number; surface: ReturnType<typeof useSurface>; hi: string | null; current?: PartInfo | null }) {
  const posts = useMemo(() => {
    const out: THREE.Matrix4[] = []
    const o = new THREE.Object3D()
    const edges = new Set<number>()
    for (const p of parts) if (p.type === 'road' && p.to >= a && p.from <= b) { edges.add(p.from); edges.add(p.to) }
    for (const ch of edges) {
      if (ch < a || ch > b) continue
      const c = cl.at(ch), top = Math.max(c.g, surface.top(ch))
      for (const side of [-1, 1]) {
        const q = cl.off(c, side * (HW + 1.6))
        o.position.set(q.x, top + 1.6, q.z); o.updateMatrix(); out.push(o.matrix.clone())
      }
    }
    return out
  }, [cl, parts, a, b, surface])
  const ref = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const m = ref.current
    if (!m) return
    posts.forEach((x, i) => m.setMatrixAt(i, x))
    m.count = posts.length; m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere()
  }, [posts])
  const hp = hi ? parts.find(p => p.pid === hi) : null
  return (
    <group>
      <instancedMesh ref={ref} args={[undefined, undefined, 400]} castShadow>
        <boxGeometry args={[0.35, 3.2, 0.35]} />
        <meshStandardMaterial color="#1554c0" emissive="#1554c0" emissiveIntensity={0.25} roughness={0.5} />
      </instancedMesh>
      {current && <EdgeRails cl={cl} a={current.from} b={current.to} surface={surface} />}
      {hp && hp.pid !== current?.pid && <SpanBand cl={cl} a={Math.max(a, hp.from)} b={Math.min(b, hp.to)} surface={surface} color="#1554c0" />}
    </group>
  )
}

/** two glowing rails along the formation edges plus gates at both ends, so the opened part reads at a glance without covering the work */
function EdgeRails({ cl, a, b, surface }: { cl: Centreline; a: number; b: number; surface: ReturnType<typeof useSurface> }) {
  const geo = useMemo(() => {
    const P: number[] = []
    const W = 0.6, off = HW + 2.6
    for (const side of [-1, 1]) for (let s = a; s < b; s += 6) {
      const e = Math.min(b, s + 6), c0 = cl.at(s), c1 = cl.at(e)
      const y0 = Math.max(c0.g, surface.top(s)) + 0.25, y1 = Math.max(c1.g, surface.top(e)) + 0.25
      const p0 = cl.off(c0, side * off), p1 = cl.off(c0, side * (off + W)), q0 = cl.off(c1, side * off), q1 = cl.off(c1, side * (off + W))
      P.push(p0.x, y0, p0.z, q0.x, y1, q0.z, p1.x, y0, p1.z, p1.x, y0, p1.z, q0.x, y1, q0.z, q1.x, y1, q1.z)
    }
    for (const ch of [a, b]) {
      const c = cl.at(ch), y = Math.max(c.g, surface.top(ch))
      const l = cl.off(c, -(HW + 3.2)), r = cl.off(c, HW + 3.2)
      P.push(l.x, y + 0.2, l.z, r.x, y + 0.2, r.z, l.x, y + 0.75, l.z, l.x, y + 0.75, l.z, r.x, y + 0.2, r.z, r.x, y + 0.75, r.z)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g
  }, [cl, a, b, surface])
  const mat = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(({ clock }) => { if (mat.current) mat.current.opacity = 0.55 + 0.3 * Math.sin(clock.elapsedTime * 2.2) })
  return <mesh geometry={geo}><meshBasicMaterial ref={mat} color={[0.35, 0.7, 1.6]} toneMapped={false} transparent side={THREE.DoubleSide} depthWrite={false} /></mesh>
}

function Rain({ on, center }: { on: boolean; center: THREE.Vector3 }) {
  // falling streaks (pairs of vertices), not square points
  const ref = useRef<THREE.LineSegments>(null)
  const N = 1800, L = 2.2
  const geo = useMemo(() => {
    const p = new Float32Array(N * 6)
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 900, y = Math.random() * 300, z = (Math.random() - 0.5) * 900
      p.set([x, y, z, x + 0.25, y + L, z], i * 6)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); return g
  }, [])
  useFrame((_, dt) => {
    if (!ref.current || !on) return
    const a = geo.attributes.position.array as Float32Array
    const d = Math.min(dt, 0.05) * 110
    for (let i = 0; i < N; i++) {
      const k = i * 6
      let y = a[k + 1] - d
      if (y < 0) y += 300
      a[k + 1] = y; a[k + 4] = y + L
    }
    geo.attributes.position.needsUpdate = true
    ref.current.position.set(center.x, center.y, center.z)
  })
  if (!on) return null
  return <lineSegments ref={ref} geometry={geo} frustumCulled={false}><lineBasicMaterial color="#d5dde4" transparent opacity={0.22} depthWrite={false} /></lineSegments>
}

export type Light = 'day' | 'dusk' | 'night'
const LIGHT: Record<Light, { sky: string; alt: number; sun: string; power: number; amb: number; env: number }> = {
  day: { sky: '#dde5ea', alt: 0.62, sun: '#fff0d9', power: 3.6, amb: 0.38, env: 0.6 },
  dusk: { sky: '#d9b79c', alt: 0.16, sun: '#ffab66', power: 3.0, amb: 0.3, env: 0.42 },
  night: { sky: '#1c2735', alt: 0.5, sun: '#9db8e8', power: 0.55, amb: 0.22, env: 0.12 },
}

export interface StoryProp { range: [number, number]; cam: StoryCam; overlays: Overlay[]; show: string[] }

export function TwinView({ cid, className = '', full = false, part = null, story = null, hero = false, paused = false, light: fixedLight }: { cid: string; full?: boolean; className?: string; part?: PartInfo | null; story?: StoryProp | null; hero?: boolean; paused?: boolean; light?: Light }) {
  useLiveTwin(cid)
  const nav = useNavigate()
  const { geo, model, live, focus, loadTwin, setFocus, selectedObs, selectObs } = useStore()
  const g = geo[cid], m = model[cid], state = live[cid] ?? null
  useEffect(() => { loadTwin(cid) }, [cid, loadTwin])
  const cl = useMemo(() => (g ? new Centreline(g) : null), [g])

  // default focus: an active work front (so the first view shows crews at work)
  useEffect(() => {
    if (!cl || part || story || focus[cid] !== undefined || !state) return
    // open with a live problem in view if there is one, else an active work front
    const issue = state.issues?.find(i => i.status === 'open' && i.type === 'stoppage')
    const pick = state.crews.find(c => c.type === 'struct' && c.kind !== 'box_culvert') ?? state.crews[0]
    setFocus(cid, issue ? issue.ch : pick ? pick.ch : cl.ch0 + (cl.ch1 - cl.ch0) * 0.3)
  }, [cl, state, focus, cid, setFocus, part, story])

  // a part opens its own, tighter twin: the part plus ~260 m of context either side
  const f = story ? (story.range[0] + story.range[1]) / 2 : part ? part.ch : focus[cid] ?? (cl ? cl.ch0 + 3000 : 0)
  // the loaded window only moves once the focus has travelled 900 m from its centre, so dragging along the road doesn't reload terrain every step
  const [wcState, setWc] = useState<number | null>(null)
  useEffect(() => { setWc(w => (w === null || Math.abs(f - w) > 900 ? Math.round(f / 400) * 400 : w)) }, [f])
  const wc = wcState !== null && Math.abs(f - wcState) <= 900 ? wcState : Math.round(f / 400) * 400
  // inside a part the camera can wander within the part's window without changing what is loaded
  const [localCh, setLocalCh] = useState<number | null>(null)
  useEffect(() => { setLocalCh(null) }, [part?.pid])
  const camCh = story ? story.cam.ch : part ? (localCh ?? part.ch) : f
  const dragging = useRef(false)
  const PAD = 260
  // a story loads its own window (at most 3.2 km) around the finding
  const sHalf = story ? Math.min(HALF, (story.range[1] - story.range[0]) / 2) : 0
  const a = story ? Math.floor(f - sHalf) : part ? Math.floor(part.from - PAD) : wc - HALF, b = story ? Math.ceil(f + sHalf) : part ? Math.ceil(part.to + PAD) : wc + HALF
  const camDist = part ? Math.min(0.5, Math.max(0.24, (part.to - part.from + 2 * PAD) / 2600)) : 0.62
  const scene = useSceneState(state)
  const [lowQ, setLowQ] = useState(false)
  // start at device resolution 1 and only raise it when the machine keeps up
  const [hiQ, setHiQ] = useState(false)
  // draw nothing while the view is scrolled away or the tab is hidden: the main cause of the app hanging
  const wrap = useRef<HTMLDivElement>(null)
  const onScreen = useOnScreen(wrap)
  const surface = useSurface(cl ?? (null as any), scene, m?.structures ?? [])
  const [fly, setFly] = useState(false)
  const [show, setShow] = useState({ pins: !part && !story, crews: true, labels: !story, code: false })
  const [code, setCode] = useState<CodeData | null>(null)
  const [codeKinds, setCodeKinds] = useState<Set<string>>(() => new Set(['radius', 'grade', 'crest', 'envelope']))
  useEffect(() => {
    if (!show.code || code) return
    const c = new AbortController()
    fetch(`/api/twin/${cid}/codecheck`, { signal: c.signal }).then(r => r.ok ? r.json() : null).then(d => d && setCode(d)).catch(() => {})
    return () => c.abort()
  }, [show.code, code, cid])
  useEffect(() => { setCode(null) }, [cid])
  const [partHover, setPartHover] = useState<string | null>(null)
  const parts = useMemo(() => (m ? buildParts(m, scene) : []), [m, scene])
  const [loading, setLoading] = useState(true)
  const controls = useRef<any>(null)

  const box = useMemo<[number, number, number, number] | null>(() => {
    if (!cl) return null
    const pts = cl.window(a - 300, b + 300)
    if (!pts.length) return null
    const xs = pts.map(p => p.x), zs = pts.map(p => p.z)
    const M = part || story ? 520 : 650
    return [Math.min(...xs) - M, Math.min(...zs) - M, Math.max(...xs) + M, Math.max(...zs) + M]
  }, [cl, a, b, part, story])
  const boxKey = box?.join(',') ?? ''
  useEffect(() => { setLoading(true) }, [boxKey])

  const target = useMemo(() => {
    if (!cl) return new THREE.Vector3()
    const c = cl.at(f)
    return new THREE.Vector3(c.x, c.frl, c.z)
  }, [cl, f])

  const initialCam = useMemo<[number, number, number]>(() => {
    if (!cl) return [0, 300, 300]
    const p = camOffset(cl, f, camDist)
    return [p.x, p.y, p.z]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cl])

  const wx = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('wx') : null
  const rain = wx ? wx === 'rain' : state?.weather === 'Rain'
  const ready = cl && m && box
  const [ground, setGround] = useState<Ground | null>(null)
  useEffect(() => { setGround(null) }, [boxKey])
  const [idle, setIdle] = useState(true)
  const idleTimer = useRef<number | undefined>(undefined)
  // sharpest imagery the inner box allows: up to z17 while the mosaic stays within a 7680 px texture
  const zImg = useMemo(() => {
    if (!cl || !box) return 16
    const f0 = cl.frame
    for (const z of [18, 17, 16, 15]) {
      const nx = Math.floor(lon2tile(f0.lon(box[2]), z)) - Math.floor(lon2tile(f0.lon(box[0]), z)) + 1
      const ny = Math.floor(lat2tile(f0.lat(box[1]), z)) - Math.floor(lat2tile(f0.lat(box[3]), z)) + 1
      if (nx <= 30 && ny <= 30 && nx * ny <= 520) return z
    }
    return 15
  }, [cl, box])
  // progressive imagery: a quick z15 pass, then the sharp level
  const [zCur, setZCur] = useState(15)
  useEffect(() => { setZCur(Math.min(15, zImg)) }, [boxKey, zImg])
  const dest = useMemo(() => {
    const name = m?.meta.name ?? ''
    const parts = name.split(/\s[–-]\s/)
    const first = parts[0] ?? ''
    const nh = first.split(' ')[0] || 'NH'
    return { name: (parts[parts.length - 1] || first).trim().slice(0, 22), nh }
  }, [m])
  const sunTarget = useMemo(() => new THREE.Object3D(), [])
  const [pinHover, setPinHover] = useState<string | null>(null)
  const tagEls = useRef(new Map<string, HTMLDivElement>())
  const pins = useMemo(() => (cl && m ? pinLayout(cl, m.observations, a - 300, b + 300, surface, selectedObs) : []), [cl, m, a, b, surface, selectedObs])
  const tags = useMemo<Tag[]>(() => {
    if (!cl || !m) return []
    const out: Tag[] = []
    if (show.labels) {
      for (const p of parts) {
        if (p.to < a - 100 || p.from > b + 100) continue
        if (p.type === 'structure' && !isMajor(p)) continue
        if (part?.pid === p.pid) continue // the open part is named by the page header and its gates
        const ch = p.type === 'road' ? Math.min(Math.max(p.ch, a + 60), b - 60) : p.ch
        const c = cl.at(ch)
        const q = p.type === 'road' ? cl.off(c, 0) : cl.off(c, -HW - 14)
        const y = Math.max(c.g, surface.top(ch)) + (p.type === 'road' ? 9 : 14)
        const open = partHover === p.pid
        out.push({ id: 'r' + p.pid, pos: [q.x, y, q.z], z: open ? 30 : p.type === 'road' ? 12 : 11, node: (
          <PartTag p={p} open={open} onEnter={() => setPartHover(p.pid)} onLeave={() => setPartHover(h => (h === p.pid ? null : h))} onOpen={() => nav(`/part/${cid}/${p.pid}`)} />
        ) })
      }
    }
    if (part) {
      for (const [ch, l] of [[part.from, 'start'], [part.to, 'end']] as const) {
        const c = cl.at(ch), q = cl.off(c, HW + 3)
        out.push({ id: 'g' + l, pos: [q.x, Math.max(c.g, surface.top(ch)) + 3, q.z], z: 9, node: (
          <div className="flex flex-col items-center">
            <div className="whitespace-nowrap rounded-md bg-reg px-1.5 py-0.5 text-[10.5px] font-semibold text-white shadow-sm">{part.code} {l} <span className="ch font-normal opacity-80">{fmtCh(ch)}</span></div>
            <div className="h-3 w-px bg-reg" />
          </div>) })
      }
    }
    if (show.pins) for (const p of pins) {
      if (p.o.id !== pinHover && p.o.id !== selectedObs) continue
      out.push({ id: 'p' + p.o.id, pos: [p.x, p.y + p.H + 5, p.z], z: 20, node: (
        <div className="w-64 rounded-lg border border-rule bg-sheet/95 px-3 py-2 text-[12px] shadow-[0_6px_20px_rgba(24,33,45,0.14)]">
          <div className="flex items-center gap-1.5 font-semibold" style={{ color: p.col }}><span className="ch text-ink-3">{fmtCh(p.o.ch_from)}</span> · {p.o.severity_final}</div>
          <div className="mt-0.5 leading-snug text-ink">{p.o.title}</div>
          <div className="mt-1 text-[11px] text-ink-3">{p.o.rule_id} · machine-generated · {p.o.status === 'pending_review' ? 'awaiting test-check' : p.o.status}</div>
        </div>) })
    }
    if (show.code && code) for (const it of code.items) {
      if (!codeKinds.has(it.kind) || it.status === 'pass' && it.kind !== 'envelope' || it.to < a || it.from > b) continue
      const ch = it.at ?? (it.from + it.to) / 2, c = cl.at(ch)
      const side = it.kind === 'radius' ? 1 : it.kind === 'grade' ? -1 : 0
      const q = cl.off(c, side * (HW + 5))
      out.push({ id: 'k' + it.kind + it.from, pos: [q.x, Math.max(c.g, surface.top(ch)) + (it.kind === 'envelope' ? 3 : 6), q.z], z: 15, node: <CodeTag it={it} /> })
    }
    if (story) {
      const top = (ch: number) => { const c = cl.at(ch); return Math.max(c.g, surface.top(ch)) }
      for (const o of story.overlays) {
        if (!story.show.includes(o.id)) continue
        const pos = overlayAnchor(o, cl, top)
        if (!pos) continue
        out.push({ id: 's' + o.id, pos, z: 25, node: <StoryTag o={o} /> })
      }
    }
    return out
  }, [cl, m, show.labels, show.pins, show.code, code, codeKinds, a, b, pins, pinHover, selectedObs, parts, partHover, part, surface, nav, cid, story])
  const [pickedLight, setLight] = useState<Light>('day')
  const light = fixedLight ?? pickedLight
  const L = LIGHT[light]
  const haze = rain ? (light === 'night' ? '#1c2735' : '#b7c0c7') : L.sky
  const sun = useMemo(() => new THREE.Vector3(0.55, rain ? 0.22 : L.alt, 0.38).normalize(), [rain, L])

  return (
    <div ref={wrap} tabIndex={-1} className={`relative overflow-hidden bg-rule outline-none ${story || full ? 'h-full w-full' : 'rounded-[3px] border border-rule'} ${className}`}
      onPointerDown={e => { if ((e.target as HTMLElement).tagName === 'CANVAS') { dragging.current = true; wrap.current?.focus({ preventScroll: true }) } }}
      onPointerUp={() => { dragging.current = false }} onPointerLeave={() => { dragging.current = false }}
      onKeyDown={e => {
        const k = e.key.toLowerCase(), step = e.shiftKey ? 250 : 60
        const d = k === 'w' || k === 'arrowup' ? step : k === 's' || k === 'arrowdown' ? -step : 0
        if (!d || !cl) return
        e.preventDefault(); setFly(false)
        // travel in the direction the camera is facing along the road
        const c = cl.at(camCh), cam = controls.current?.object as THREE.Camera | undefined
        let sign = 1
        if (cam) { const v = new THREE.Vector3(); cam.getWorldDirection(v); sign = v.x * c.hx + v.z * c.hz >= 0 ? 1 : -1 }
        if (part) setLocalCh(Math.min(b - 40, Math.max(a + 40, camCh + d * sign)))
        else setFocus(cid, Math.min(cl.ch1, Math.max(cl.ch0, f + d * sign)))
      }}>
      {ready && (
        <Canvas style={hero ? { pointerEvents: 'none' } : undefined} frameloop={paused || !onScreen ? 'never' : 'always'} shadows dpr={lowQ ? 0.85 : hiQ ? [1, 1.25] : 1} camera={{ position: initialCam, fov: 40, near: 1, far: 40000 }} gl={{ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance', toneMappingExposure: 1.0 }}
          onPointerMissed={() => selectObs(null)} onCreated={s => { (window as any).__three = s; s.gl.shadowMap.autoUpdate = false; s.gl.shadowMap.needsUpdate = true }}>
          <PerformanceMonitor onDecline={() => { setHiQ(false); setLowQ(true) }} onIncline={() => { if (!lowQ) setHiQ(true) }} flipflops={2} />
          <ShadowTicker every={lowQ ? 30 : 12} />
          <fog attach="fog" args={[haze, rain ? 700 : 1600, rain ? 4200 : 9500]} />
          <color attach="background" args={[haze]} />
          {light !== 'night' && <Sky distance={30000} sunPosition={[sun.x, sun.y, sun.z]} turbidity={rain ? 14 : 4.2} rayleigh={rain ? 1.6 : 0.9} mieCoefficient={0.0035} mieDirectionalG={0.82} />}
          <Environment key={light} resolution={128} frames={1} environmentIntensity={rain ? Math.min(0.55, L.env) : L.env}>
            <Lightformer form="ring" intensity={1.6} color="#dbe7f5" scale={30} position={[0, 18, 0]} rotation={[Math.PI / 2, 0, 0]} />
            <Lightformer form="rect" intensity={rain ? 1.5 : 5} color="#fff1d8" scale={[10, 6, 1]} position={[sun.x * 20, sun.y * 20, sun.z * 20]} target={[0, 0, 0]} />
            <Lightformer form="rect" intensity={0.8} color="#b8c9dc" scale={[40, 6, 1]} position={[-16, 4, -10]} target={[0, 0, 0]} />
            <Lightformer form="rect" intensity={0.5} color="#a08a66" scale={[40, 40, 1]} position={[0, -12, 0]} rotation={[-Math.PI / 2, 0, 0]} />
          </Environment>
          <hemisphereLight args={['#eef4fb', '#8d7d5e', rain ? L.amb * 2.4 : L.amb]} />
          <primitive object={sunTarget} position={[target.x, target.y, target.z]} />
          <directionalLight ref={l => { if (l) { l.shadow.camera.updateProjectionMatrix(); l.shadow.needsUpdate = true } }} position={[target.x + sun.x * 1600, target.y + sun.y * 1600, target.z + sun.z * 1600]} target={sunTarget} intensity={rain ? L.power * 0.28 : L.power} color={L.sun}
            castShadow shadow-mapSize={lowQ ? [1536, 1536] : [2048, 2048]} shadow-camera-left={-420} shadow-camera-right={420} shadow-camera-top={420} shadow-camera-bottom={-420} shadow-camera-near={200} shadow-camera-far={3600} shadow-bias={-0.00025} shadow-normalBias={0.6} />
          <Terrain cl={cl!} box={[box![0] - 7000, box![1] - 7000, box![2] + 7000, box![3] + 7000]} zImg={13} zDem={11} seg={110} drop={4} hole={box!} />
          <group onDoubleClick={e => { e.stopPropagation(); const ch = cl!.nearest(e.point.x, e.point.z, camCh); if (part) setLocalCh(Math.min(b - 40, Math.max(a + 40, ch))); else { setFly(false); setFocus(cid, ch) } }}>
          <Terrain cl={cl!} box={box!} zImg={zCur} zDem={14} seg={260} carve={{ a: a - 300, b: b + 300 }} detail onReady={gr => { setLoading(false); if (zCur < zImg) setZCur(zImg); else setGround(gr) }} />
          <Road cl={cl!} a={a - 300} b={b + 300} state={scene} structures={m!.structures} sideRoads={m!.side_roads} rain={rain} dest={dest} />
          </group>
          <Structures cl={cl!} a={a - 300} b={b + 300} structures={m!.structures} state={scene} />
          {ground && <Trees cl={cl!} ground={ground} a={a - 300} b={b + 300} state={scene} />}
          {ground && <Grass cl={cl!} ground={ground} a={a - 120} b={b + 120} state={scene} max={lowQ ? 8000 : part ? 40000 : 16000} />}
          <Traffic cl={cl!} a={a - 300} b={b + 300} state={scene} structures={m!.structures} surface={surface} />
          {show.crews && scene && <Crews cl={cl!} crews={scene.crews} a={a - 300} b={b + 300} surface={surface} />}
          {show.crews && scene && <WorkZones cl={cl!} crews={scene.crews} a={a - 300} b={b + 300} surface={surface} />}
          {show.labels && <PartMarks cl={cl!} parts={parts} a={a - 300} b={b + 300} surface={surface} hi={partHover} current={part} />}
          {show.code && code && <CodeOverlay cl={cl!} surface={surface} data={code} a={a - 300} b={b + 300} kinds={codeKinds} />}
          {show.pins && <Pins cl={cl!} pins={pins} surface={surface} selected={selectedObs} hover={pinHover} onHover={setPinHover} onSelect={id => selectObs(id)} />}
          <Projector tags={tags} els={tagEls} />
          <Rain on={rain} center={target} />
          <OrbitControls ref={controls} makeDefault enabled={!hero} enableZoom={!hero} enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI * (story ? 0.499 : 0.46)} minDistance={18} maxDistance={4200}
            mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }} touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }}
            screenSpacePanning={false} panSpeed={2}
            autoRotate={idle && !fly && !story} autoRotateSpeed={0.28}
            onStart={() => { setIdle(false); window.clearTimeout(idleTimer.current) }}
            onEnd={() => { window.clearTimeout(idleTimer.current); idleTimer.current = window.setTimeout(() => setIdle(true), 12000) }} />
          {story && <StoryLayer cl={cl!} surface={surface} overlays={story.overlays} show={story.show} near={story.cam.ch} ground={ground} />}
          {story ? <ShotRig cl={cl!} cam={story.cam} controls={controls} dragging={dragging} top={ch => { const c = cl!.at(ch); return Math.max(c.g, surface.top(ch)) }} /> : <CameraRig focusCh={camCh} fly={fly} onFly={ch => { if (!part) setFocus(cid, ch) }} cl={cl!} controls={controls} dist={camDist} range={part ? [part.from - 60, part.to + 60] : undefined}
            dragging={dragging} onPan={ch => { if (part) setLocalCh(Math.min(b - 40, Math.max(a + 40, ch))); else setFocus(cid, ch) }} />}
          <EffectComposer multisampling={0}>
            <N8AO aoRadius={5} distanceFalloff={1.2} intensity={lowQ ? 0 : 2.2} quality="performance" halfRes color="#1c1a16" />
            <Bloom luminanceThreshold={1.5} luminanceSmoothing={0.2} intensity={0.7} mipmapBlur />
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
            <SMAA />
            <Vignette offset={0.32} darkness={0.32} />
          </EffectComposer>
        </Canvas>
      )}
      {ready && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {tags.map(t => (
            <div key={t.id} ref={el => { if (el) tagEls.current.set(t.id, el); else tagEls.current.delete(t.id) }} className="absolute left-0 top-0" style={{ zIndex: t.z, display: 'none' }}>{t.node}</div>
          ))}
        </div>
      )}

      {/* HUD */}
      {!story && <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col-reverse items-start justify-between gap-2 p-3 sm:flex-row sm:gap-3">
        {full ? <span /> : <div className="pointer-events-auto rounded-lg border border-rule bg-sheet/92 px-3 py-2 shadow-[0_2px_10px_rgba(24,33,45,0.08)] backdrop-blur-[2px]">
          <div className="text-[13px] font-semibold text-ink">{part ? <>{part.code} <span className="font-normal text-ink-2">· {part.name}</span></> : m?.meta.name ?? '…'}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-ink-3">
            <span className="whitespace-nowrap">In view</span><span className="ch text-ink-2">{fmtCh(Math.max(a, cl?.ch0 ?? a))}</span><span>→</span><span className="ch text-ink-2">{fmtCh(Math.min(b, cl?.ch1 ?? b))}</span>
            <span className="text-rule-2">|</span><span>at <span className="ch text-reg">{fmtCh(camCh)}</span></span>
          </div>
          <div className="mt-1 hidden text-[10.5px] text-ink-3 md:block">Drag to travel · right-drag to turn · scroll to zoom · double-click to jump · W / S keys</div>
        </div>}
        <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-rule bg-sheet/92 p-1 shadow-[0_2px_10px_rgba(24,33,45,0.08)]">
          <button className={`btn btn-sm ${fly ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFly(v => !v)} title="Fly along the alignment">
            {fly ? <Pause size={14} /> : <Play size={14} />} <span className="hidden sm:inline">{fly ? 'Pause' : part ? 'Fly through' : 'Fly along'}</span>
          </button>
          <button className="btn btn-sm btn-ghost" title="Re-centre on focus chainage" onClick={() => { setFly(false); if (cl && controls.current) controls.current.object.position.copy(camOffset(cl, f, camDist)) }}><Crosshair size={14} /></button>
          <span className="mx-0.5 h-5 w-px bg-rule" />
          <button className="btn btn-sm btn-ghost" title={`Light: ${light}. Click to change`} aria-label={`Light: ${light}. Change`} onClick={() => setLight(l => (l === 'day' ? 'dusk' : l === 'dusk' ? 'night' : 'day'))}>{light === 'day' ? <Sun size={14} /> : light === 'dusk' ? <Sunset size={14} /> : <Moon size={14} />}</button>
          <button className={`btn btn-sm ${show.pins ? 'btn-ghost text-reg' : 'btn-ghost text-ink-3'}`} title="Observation pins" onClick={() => setShow(s => ({ ...s, pins: !s.pins }))}><MapPin size={14} /></button>
          <button className={`btn btn-sm ${show.crews ? 'btn-ghost text-reg' : 'btn-ghost text-ink-3'}`} title="Crews & plant" onClick={() => setShow(s => ({ ...s, crews: !s.crews }))}><Users size={14} /></button>
          <button className={`btn btn-sm ${show.labels ? 'btn-ghost text-reg' : 'btn-ghost text-ink-3'}`} title="Part tags: every package and structure; click one to open its twin" onClick={() => setShow(s => ({ ...s, labels: !s.labels }))}><Tags size={14} /><span className="hidden sm:inline">Parts</span></button>
          <button className={`btn btn-sm ${show.code ? 'btn-ghost text-reg' : 'btn-ghost text-ink-3'}`} title="Code checks on the road: curve radii, gradients, sight over crests, underpass clearances" onClick={() => setShow(s => ({ ...s, code: !s.code }))}><Ruler size={14} /><span className="hidden sm:inline">Code checks</span></button>
        </div>
      </div>}

      {show.code && code && !story && <CodePanel data={code} kinds={codeKinds} a={a} b={b} onKinds={setCodeKinds} onClose={() => setShow(s => ({ ...s, code: false }))}
        onGo={ch => { setFly(false); if (part) setLocalCh(Math.min(b - 40, Math.max(a + 40, ch))); else setFocus(cid, ch) }} />}

      {loading && ready && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="rounded-lg border border-rule bg-sheet/95 px-3 py-2 text-[12px] text-ink-2 shadow-sm">Loading terrain & imagery for {fmtCh(a)} – {fmtCh(b)}…</div>
        </div>
      )}
      {!ready && !hero && <div className="absolute inset-0 grid place-items-center text-[12.5px] text-ink-3">Building corridor model…</div>}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-2 p-3">
        {cl && !part && !story && <TravelBar cl={cl} parts={parts} f={f} a={a} b={b} onTravel={ch => { setFly(false); setFocus(cid, ch) }} />}
        <div className={`flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-end sm:gap-3 ${hero ? 'lg:pr-2' : ''}`}>
        {story ? <span /> : <div className="hidden shrink-0 sm:block"><LayerLegend /></div>}
        <div className="pointer-events-auto flex flex-col items-start gap-1 sm:items-end">
          <span className="sim-tag">Progress: simulated AI-MC feed{m && m.id !== 'nh753b' ? (m.layout_source?.includes('synthetic') ? ' · layout from synthetic DPR' : ' · layout parametric') : ''}</span>
          <span className="rounded bg-sheet/80 px-1.5 text-[10px] text-ink-3">Imagery © Esri World Imagery · Elevation: AWS Terrain Tiles · Alignment: {m?.id === 'nh753b' ? 'DPR design KMZ + VCR' : 'OpenStreetMap / OSRM'}</span>
        </div>
        </div>
      </div>
    </div>
  )
}

const TONE_CLS: Record<string, string> = { bad: 'border-crit/50 text-crit', good: 'border-ok/50 text-ok', info: 'border-reg/40 text-reg', neutral: 'border-rule text-ink-2' }
function StoryTag({ o }: { o: Overlay }) {
  if (o.type === 'stack') return (
    <div className="flex flex-col items-center">
      <div className={`w-[178px] rounded-lg border bg-sheet/95 px-2.5 py-1.5 text-[11px] shadow-[0_6px_18px_rgba(24,33,45,0.16)] ${TONE_CLS[o.tone]}`}>
        <div className="font-semibold">{o.title}</div>
        {o.layers.map(l => <div key={l.name} className="flex items-center gap-1.5 text-ink-2"><span className="h-2 w-2 rounded-[2px]" style={{ background: l.color }} /><span className="flex-1">{l.name}</span><span className="num font-semibold text-ink">{l.mm} mm</span></div>)}
      </div>
      <div className="h-3 w-px bg-ink-3" />
    </div>)
  const text = o.type === 'marker' ? o.text : 'label' in o ? o.label : ''
  const tone = o.type === 'marker' ? o.tone : (o as { color?: string }).color === '#c62828' ? 'bad' : (o as { color?: string }).color === '#2e7d32' ? 'good' : 'neutral'
  return (
    <div className="flex flex-col items-center">
      <div className={`max-w-[260px] whitespace-nowrap rounded-md border bg-sheet/95 px-2 py-1 text-[11.5px] font-semibold shadow-[0_4px_14px_rgba(24,33,45,0.14)] ${TONE_CLS[tone]}`}>{text}</div>
      <div className="h-4 w-px bg-ink-3/70" />
    </div>)
}

const LEGEND: [string, string][] = [['Stripped', '#8c6e4c'], ['Fill', '#997852'], ['Subgrade', '#b09169'], ['GSB', '#9e998f'], ['WMM', '#85827d'], ['DBM', '#38393c'], ['BC', '#292a2d']]
function LayerLegend() {
  return (
    <div className="pointer-events-auto flex max-w-full shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg md:flex-nowrap border border-rule bg-sheet/92 px-2.5 py-1.5 text-[11px] text-ink-2 shadow-[0_2px_10px_rgba(24,33,45,0.08)]">
      {LEGEND.map(([l, c]) => <span key={l} className="flex items-center gap-1"><span className="inline-block h-2.5 w-3.5 rounded-[3px] border border-black/10" style={{ background: c }} />{l}</span>)}
    </div>
  )
}

/** Tag floating over a part: code, status dot and progress; hover opens a card, click opens the part's own twin. */
function PartTag({ p, open, onEnter, onLeave, onOpen }: { p: PartInfo; open: boolean; onEnter: () => void; onLeave: () => void; onOpen: () => void }) {
  const pc = Math.round(p.progress * 100)
  return (
    <div className="flex flex-col items-center" onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <button onClick={onOpen} className={`pointer-events-auto flex flex-col rounded-lg border bg-sheet/95 text-left shadow-[0_2px_10px_rgba(24,33,45,0.12)] transition-colors ${open ? 'border-reg' : 'border-rule hover:border-reg'}`}>
        <span className="flex items-center gap-1.5 whitespace-nowrap px-2 py-[3px] text-[11px]">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STATUS_DOT[p.status], boxShadow: p.working ? `0 0 0 3px ${STATUS_DOT[p.status]}33` : undefined }} />
          <span className="font-semibold text-ink">{p.code}</span>
          <span className="num text-ink-2">{pc}%</span>
          {p.status === 'stalled' && <span className="font-semibold text-crit">stopped</span>}
          {p.status !== 'stalled' && p.delayed && <span className="font-semibold text-major-ink">+{p.eta?.delay_days}d</span>}
        </span>
        {open && (
          <span className="block w-[208px] border-t border-rule px-2 pb-2 pt-1.5 text-[11.5px]">
            <span className="block font-semibold text-ink">{p.name}</span>
            <span className="ch block text-[10.5px] text-ink-3">{fmtCh(p.from)} – {fmtCh(p.to)}</span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-rule"><span className="block h-full rounded-full bg-reg" style={{ width: `${pc}%` }} /></span>
            <span className="mt-1 flex justify-between text-[11px] text-ink-2"><span>{p.status === 'complete' ? 'Complete' : `Now: ${p.stage}`}</span>{p.working && <span className="text-reg">crew on site</span>}</span>
            {p.eta && p.status !== 'complete' && <span className="mt-0.5 block text-[11px] text-ink-2">Done in {fmtDays(p.eta.eta_days)} · {fmtDate(p.eta.eta)}</span>}
            {p.issues.filter(i => i.status === 'open').slice(0, 2).map((i, k) => <span key={k} className={`mt-1 block rounded px-1.5 py-1 text-[10.5px] leading-snug ${i.type === 'stoppage' ? 'bg-crit-tint text-crit' : 'bg-major-tint text-major-ink'}`}>{i.title}</span>)}
            <span className="mt-1.5 flex items-center gap-1 font-semibold text-reg">Open part twin <ArrowRight size={12} /></span>
          </span>
        )}
      </button>
      <span className={`h-4 w-px ${open ? 'bg-reg' : 'bg-ink-3/60'}`} />
    </div>
  )
}

/** The whole corridor as one track: parts coloured by status, the loaded stretch shaded. Drag the handle (or click anywhere) to travel. */
function TravelBar({ cl, parts, f, a, b, onTravel }: { cl: Centreline; parts: PartInfo[]; f: number; a: number; b: number; onTravel: (ch: number) => void }) {
  const track = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const raf = useRef<number | undefined>(undefined)
  const L = cl.ch1 - cl.ch0
  const x = (ch: number) => `${((ch - cl.ch0) / L) * 100}%`
  const at = (e: React.PointerEvent) => {
    const r = track.current!.getBoundingClientRect()
    return cl.ch0 + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * L
  }
  const move = (e: React.PointerEvent) => {
    const ch = at(e); setDrag(ch)
    if (raf.current) cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => onTravel(ch))
  }
  const shown = drag ?? f
  const roads = parts.filter(p => p.type === 'road')
  return (
    <div className="pointer-events-auto mx-auto w-full max-w-[880px] rounded-lg border border-rule bg-sheet/92 px-3 pb-1.5 pt-1 shadow-[0_2px_10px_rgba(24,33,45,0.08)]">
      <div className="flex justify-between text-[10px] text-ink-3"><span className="ch">{fmtCh(cl.ch0)}</span><span>Drag along the corridor to travel</span><span className="ch">{fmtCh(cl.ch1)}</span></div>
      <div ref={track} className="relative mt-0.5 h-5 cursor-pointer touch-none select-none"
        onPointerDown={e => { (e.target as HTMLElement).setPointerCapture(e.pointerId); move(e) }}
        onPointerMove={e => { if (drag !== null) move(e) }}
        onPointerUp={e => { onTravel(at(e)); setDrag(null) }}>
        <div className="absolute inset-x-0 top-1/2 flex h-[6px] -translate-y-1/2 overflow-hidden rounded-full bg-rule">
          {roads.map(p => <span key={p.pid} className="absolute top-0 h-full" style={{ left: x(p.from), width: `${((p.to - p.from) / L) * 100}%`, background: STATUS_DOT[p.status], opacity: p.status === 'complete' ? 0.55 : 0.9 }} />)}
        </div>
        <div className="absolute top-0 h-full rounded border border-reg/50 bg-reg/10" style={{ left: x(Math.max(cl.ch0, a)), width: `${((Math.min(cl.ch1, b) - Math.max(cl.ch0, a)) / L) * 100}%` }} />
        <div className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-reg shadow-[0_1px_4px_rgba(24,33,45,0.35)]" style={{ left: x(shown) }} />
        {drag !== null && <div className="ch absolute -top-6 -translate-x-1/2 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-[10.5px] text-white" style={{ left: x(drag) }}>{fmtCh(drag)}</div>}
      </div>
    </div>
  )
}

/** Shadows are redrawn every few frames, not every frame: the sun does not move between frames. */
function ShadowTicker({ every }: { every: number }) {
  const n = useRef(0)
  useFrame(({ gl }) => { if (++n.current % every === 0) gl.shadowMap.needsUpdate = true })
  return null
}

/** true while the element is at least partly on screen and the tab is visible */
function useOnScreen(ref: React.RefObject<HTMLElement | null>) {
  const [vis, setVis] = useState(true)
  const [inView, setInView] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.02 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  useEffect(() => {
    const h = () => setVis(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', h)
    return () => document.removeEventListener('visibilitychange', h)
  }, [])
  return vis && inView
}

const CODE_KIND: Record<string, { label: string; what: string }> = {
  radius: { label: 'Curve radius', what: 'ribbon on the outer edge' },
  grade: { label: 'Gradient', what: 'ribbon on the inner edge, steep grades only' },
  crest: { label: 'Sight over crests', what: 'line from eye 1.2 m to object 0.15 m' },
  envelope: { label: 'Underpass clearance', what: 'dashed: required · solid: stated' },
}

function CodeTag({ it }: { it: CodeItem }) {
  const c = CODE_COL[it.status]
  return (
    <div className="flex flex-col items-center">
      <div className="whitespace-nowrap rounded-md bg-night/90 px-1.5 py-0.5 text-[10.5px] font-semibold text-white shadow" style={{ boxShadow: `inset 3px 0 0 ${c}` }}>
        <span className="pl-1">{it.label}</span> <span className="font-normal text-white/60">{it.status === 'fail' ? 'fails' : it.status === 'near' ? 'close' : it.status === 'unknown' ? 'not stated' : 'meets'}</span>
      </div>
      <div className="h-3 w-px" style={{ background: c }} />
    </div>
  )
}

/** the overlay's key and the checks in view that fail or come close, each a jump to its place on the road */
function CodePanel({ data, kinds, a, b, onKinds, onClose, onGo }: { data: CodeData; kinds: Set<string>; a: number; b: number; onKinds: (k: Set<string>) => void; onClose: () => void; onGo: (ch: number) => void }) {
  const flagged = data.items.filter(i => kinds.has(i.kind) && (i.status === 'fail' || i.status === 'near'))
  const inView = flagged.filter(i => i.to >= a && i.from <= b)
  const list = (inView.length ? inView : flagged).slice(0, 8)
  const toggle = (k: string) => { const n = new Set(kinds); if (n.has(k)) n.delete(k); else n.add(k); onKinds(n) }
  return (
    <div className="pointer-events-auto absolute right-3 top-16 z-30 w-[300px] rounded-xl border border-white/10 bg-night/92 p-3 text-white shadow-xl backdrop-blur">
      <div className="flex items-center justify-between"><span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/70">Code checks on the road</span><button onClick={onClose} aria-label="Hide code checks" className="text-white/50 hover:text-white"><X size={14} /></button></div>
      <div className="mt-2 space-y-1">
        {Object.entries(CODE_KIND).map(([k, v]) => { const c = data.count[k]; if (!c) return null; return (
          <button key={k} onClick={() => toggle(k)} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left ${kinds.has(k) ? 'bg-white/[.08]' : 'opacity-45'}`}>
            <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-semibold">{v.label}</span><span className="block text-[10.5px] text-white/50">{v.what}</span></span>
            <span className="flex gap-1.5 text-[11px]">{(['fail', 'near', 'pass'] as const).map(s => c[s] ? <span key={s} className="num flex items-center gap-0.5"><span className="h-2 w-2 rounded-full" style={{ background: CODE_COL[s] }} />{c[s]}</span> : null)}</span>
          </button>) })}
      </div>
      <div className="mt-2 border-t border-white/10 pt-2 text-[10.5px] uppercase tracking-[0.08em] text-white/50">{inView.length ? 'In view' : flagged.length ? 'Elsewhere on the corridor' : 'Nothing fails or comes close'}</div>
      <ul className="mt-1 max-h-[220px] space-y-0.5 overflow-y-auto">
        {list.map(i => (
          <li key={i.kind + i.from}><button onClick={() => onGo(i.at ?? (i.from + i.to) / 2)} className="flex w-full items-baseline gap-2 rounded px-1.5 py-1 text-left hover:bg-white/[.08]">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CODE_COL[i.status] }} />
            <span className="num w-[58px] shrink-0 text-[11px] text-saf">{fmtCh(i.at ?? i.from)}</span>
            <span className="min-w-0 text-[11.5px] leading-snug"><span className="font-semibold">{i.label}</span> <span className="text-white/60">{i.detail}</span></span>
          </button></li>
        ))}
      </ul>
      <div className="mt-2 text-[10px] leading-snug text-white/40">Values from the DPR's curve report and Schedule B; limits from {Object.values(data.codes).map(c => c.code).filter((v, i, a) => a.indexOf(v) === i).join(', ')}.</div>
    </div>
  )
}
