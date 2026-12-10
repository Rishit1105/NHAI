import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Centreline } from './geo'
import { HW, type Surface } from './Road'
import { CODE_COL, type CodeData, type CodeItem } from './codeCheck'

/* Code checks drawn on the road: the same checks as the rule engine, at the place they apply.
   radius   a ribbon along the outer edge of each horizontal curve
   grade    a ribbon along the other edge where a grade passes the ruling (amber) or limiting (red) gradient
   crest    the stopping sight line over each summit curve, eye 1.2 m to object 0.15 m; red where the road hides it
   envelope the clearance box the code asks for at each underpass (dashed frame) and the one stated (solid) */

const glow = (hex: string, k = 1.6) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k] as [number, number, number] }

function ribbon(cl: Centreline, surface: Surface, a: number, b: number, o0: number, o1: number, lift: number) {
  const P: number[] = []
  const step = 6
  for (let s = a; s < b; s += step) {
    const e = Math.min(b, s + step), c0 = cl.at(s), c1 = cl.at(e)
    const y0 = Math.max(c0.g, surface.top(s)) + lift, y1 = Math.max(c1.g, surface.top(e)) + lift
    const p0 = cl.off(c0, o0), p1 = cl.off(c0, o1), q0 = cl.off(c1, o0), q1 = cl.off(c1, o1)
    P.push(p0.x, y0, p0.z, q0.x, y1, q0.z, p1.x, y0, p1.z, p1.x, y0, p1.z, q0.x, y1, q0.z, q1.x, y1, q1.z)
  }
  return P
}

function Ribbons({ cl, surface, items, side }: { cl: Centreline; surface: Surface; items: CodeItem[]; side: number }) {
  const geos = useMemo(() => {
    const by: Record<string, number[]> = {}
    for (const i of items) {
      const o0 = side * (HW + 3.5), o1 = side * (HW + 6)
      ;(by[i.status] ??= []).push(...ribbon(cl, surface, i.from, Math.max(i.to, i.from + 6), o0, o1, 0.35))
    }
    return Object.entries(by).map(([st, P]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return { st, g } })
  }, [cl, surface, items, side])
  return <>{geos.map(({ st, g }) => <mesh key={st} geometry={g}><meshBasicMaterial color={glow(CODE_COL[st as keyof typeof CODE_COL], st === 'pass' ? 1 : 1.8)} toneMapped={false} transparent opacity={st === 'pass' ? 0.45 : 0.85} side={THREE.DoubleSide} depthWrite={false} /></mesh>)}</>
}

/** the sight line over a crest, split where the road surface rises above it */
function SightLine({ cl, surface, it, eye, obj }: { cl: Centreline; surface: Surface; it: CodeItem; eye: number; obj: number }) {
  const { seg, blocked, ends } = useMemo(() => {
    const lane = -3.6                     // the near-side lane, where a driver sits
    const top = (ch: number) => { const c = cl.at(ch); return Math.max(c.g, surface.top(ch)) }
    const c0 = cl.at(it.from), c1 = cl.at(it.to)
    const y0 = top(it.from) + eye, y1 = top(it.to) + obj
    const n = 48, pts: { p: THREE.Vector3; hid: boolean }[] = []
    let blocked = false
    for (let k = 0; k <= n; k++) {
      const t = k / n, ch = it.from + (it.to - it.from) * t
      const c = cl.at(ch), q = cl.off(c, lane)
      const y = y0 + (y1 - y0) * t
      const hid = top(ch) > y + 0.02
      blocked ||= hid
      pts.push({ p: new THREE.Vector3(q.x, y, q.z), hid })
    }
    const seg: Record<'ok' | 'hid', number[]> = { ok: [], hid: [] }
    for (let k = 0; k < n; k++) { const a = pts[k], b = pts[k + 1]; seg[a.hid || b.hid ? 'hid' : 'ok'].push(a.p.x, a.p.y, a.p.z, b.p.x, b.p.y, b.p.z) }
    const e0 = cl.off(c0, lane), e1 = cl.off(c1, lane)
    return { seg, blocked, ends: [new THREE.Vector3(e0.x, y0, e0.z), new THREE.Vector3(e1.x, y1, e1.z)] }
  }, [cl, surface, it, eye, obj])
  const [gOk, gHid] = useMemo(() => [seg.ok, seg.hid].map(P => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g }), [seg])
  const col = blocked ? CODE_COL.fail : CODE_COL[it.status]
  return (
    <group>
      {seg.ok.length > 0 && <lineSegments geometry={gOk}><lineBasicMaterial color={glow(col, 2)} toneMapped={false} /></lineSegments>}
      {seg.hid.length > 0 && <lineSegments geometry={gHid}><lineBasicMaterial color={glow(CODE_COL.fail, 2.4)} toneMapped={false} /></lineSegments>}
      <mesh position={ends[0]}><sphereGeometry args={[0.55, 12, 10]} /><meshBasicMaterial color={glow('#ffffff', 1.5)} toneMapped={false} /></mesh>
      <mesh position={ends[1]}><coneGeometry args={[0.45, 1.1, 10]} /><meshBasicMaterial color={glow(col, 2)} toneMapped={false} /></mesh>
    </group>
  )
}

/** the clearance the code asks for under an underpass, and the clearance stated */
function Envelope({ cl, surface, it }: { cl: Centreline; surface: Surface; it: CodeItem }) {
  const ch = it.at ?? it.from, c = cl.at(ch)
  const top = Math.max(c.g, surface.top(ch))
  const [nv, nh] = it.need as number[], [sv, sh] = (it.value as (number | null)[]) ?? []
  const deck = 1.4, across = 2 * HW + 8
  const yaw = Math.atan2(c.hx, c.hz)
  const base = top - deck - Math.max(nv, sv ?? 0)
  const dash = useRef<THREE.LineDashedMaterial>(null)
  const box = useMemo(() => {
    const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(nh, nv, across))
    const l = new THREE.LineSegments(g); l.computeLineDistances(); return l.geometry
  }, [nh, nv, across])
  useFrame(({ clock }) => { if (dash.current) (dash.current as any).dashOffset = -clock.elapsedTime * 2 })
  const col = CODE_COL[it.status]
  return (
    <group position={[c.x, 0, c.z]} rotation={[0, yaw, 0]}>
      <lineSegments geometry={box} position={[0, base + nv / 2, 0]}>
        <lineDashedMaterial ref={dash} color={glow(CODE_COL.near, 2)} toneMapped={false} dashSize={1.2} gapSize={0.8} />
      </lineSegments>
      {sv != null && sh != null && <mesh position={[0, base + sv / 2, 0]}>
        <boxGeometry args={[sh, sv, across]} />
        <meshBasicMaterial color={glow(col, 1.2)} toneMapped={false} transparent opacity={0.16} depthWrite={false} />
      </mesh>}
    </group>
  )
}

export function CodeOverlay({ cl, surface, data, a, b, kinds }: { cl: Centreline; surface: Surface; data: CodeData; a: number; b: number; kinds: Set<string> }) {
  const near = useMemo(() => data.items.filter(i => i.to >= a && i.from <= b), [data, a, b])
  const curves = useMemo(() => near.filter(i => i.kind === 'radius'), [near])
  const grades = useMemo(() => near.filter(i => i.kind === 'grade' && i.status !== 'pass'), [near])
  return (
    <group>
      {kinds.has('radius') && <Ribbons cl={cl} surface={surface} items={curves} side={1} />}
      {kinds.has('grade') && <Ribbons cl={cl} surface={surface} items={grades} side={-1} />}
      {kinds.has('crest') && near.filter(i => i.kind === 'crest').map(i => <SightLine key={`c${i.from}`} cl={cl} surface={surface} it={i} eye={data.eye} obj={data.object} />)}
      {kinds.has('envelope') && near.filter(i => i.kind === 'envelope').map(i => <Envelope key={i.id ?? i.from} cl={cl} surface={surface} it={i} />)}
    </group>
  )
}
