import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { triplanar, waterNormal } from './textures'
import type { Structure, TwinState } from '@/lib/api'
import { Centreline } from './geo'
import { HW } from './Road'

const CONC = '#cfccc3', CONC_D = '#a9a69d', PILE = '#8f8c84', STEEL = '#7a8088', RAIL = '#e3e1da'

type SP = Record<string, number>

function Water() {
  const n = useMemo(() => waterNormal(), [])
  useFrame((_, dt) => { n.offset.x += dt * 0.004; n.offset.y += dt * 0.009 })
  return <meshStandardMaterial color="#5d7a76" normalMap={n} normalScale={new THREE.Vector2(0.35, 0.35)} roughness={0.12} metalness={0.05} envMapIntensity={1.3} transparent opacity={0.88} />
}

function stages(p: SP | undefined) {
  return { f: p?.Foundation ?? 0, s: p?.Substructure ?? 0, u: p?.Superstructure ?? 0, n: p?.Finishing ?? 0 }
}

/** Underpass (VUP / LVUP / PUP): abutment walls across the formation, deck, cross road below. Local +Z = chainage direction. */
function Underpass({ s, frl, g, p, hl }: { s: Structure; frl: number; g: number; p: SP; hl: boolean }) {
  const st = stages(p)
  const span = s.spans?.[0]?.[1] ?? (s.kind === 'vup' ? 20 : s.kind === 'lvup' ? 12 : 7)
  const clr = s.clearance ?? (s.kind === 'vup' ? 5.5 : 4.0)
  const soffit = frl - 1.3
  const base = Math.min(g, soffit - clr)
  const wallH = soffit - base
  const W = HW * 2 + 2
  return (
    <group>
      {/* cross road through the opening */}
      <mesh position={[0, base + 0.06, 0]} receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[140, Math.min(span - 1.5, 10)]} /><meshStandardMaterial color="#45474b" roughness={0.9} />
      </mesh>
      {[-1, 1].map(side => (
        <group key={side} position={[0, 0, side * (span / 2 + 0.6)]}>
          {st.f > 0 && <mesh position={[0, base - 0.4, 0]} castShadow receiveShadow><boxGeometry args={[W * Math.min(1, st.f * 1.2), 0.8, 3.2]} /><primitive object={triplanar('concrete', PILE, 2.4, 0.85)} attach="material" /></mesh>}
          {st.s > 0 && <mesh position={[0, base + (wallH * st.s) / 2, 0]} castShadow receiveShadow><boxGeometry args={[W, wallH * st.s, 1.2]} /><primitive object={triplanar('concrete', hl ? '#d8cfb7' : CONC, 2.4, 0.85)} attach="material" /></mesh>}
          {st.s > 0.98 && <mesh position={[0, base + wallH / 2, side * 2.6]} castShadow><boxGeometry args={[W + 6, wallH, 4.4]} /><primitive object={triplanar('concrete', CONC_D, 2.4, 0.9)} attach="material" /></mesh>}
        </group>
      ))}
      {st.u > 0 && (
        <mesh position={[(-W / 2) * (1 - st.u), frl - 0.65, 0]} castShadow receiveShadow>
          <boxGeometry args={[W * st.u, 1.3, span + 2.4]} /><primitive object={triplanar('concrete', CONC, 2.4, 0.8)} attach="material" />
        </mesh>
      )}
      {st.u >= 1 && <mesh position={[0, frl + 0.02, 0]} receiveShadow><boxGeometry args={[19.2, 0.06, span + 2.4]} /><meshStandardMaterial color={st.n > 0.5 ? '#2a2c30' : '#55575b'} roughness={0.9} /></mesh>}
      {st.n > 0 && [-1, 1].map(x => (
        <mesh key={x} position={[x * (HW - 0.4), frl + 0.55, 0]} castShadow><boxGeometry args={[0.4, 1.1 * st.n, span + 2.4]} /><meshStandardMaterial color={RAIL} /></mesh>
      ))}
    </group>
  )
}

/** Bridge / flyover: piers at span joints, deck span by span, crash barriers. */
function Bridge({ s, frl, g, p, hl }: { s: Structure; frl: number; g: number; p: SP; hl: boolean }) {
  const st = stages(p)
  const spans: number[] = []
  for (const [n, L] of s.spans?.length ? s.spans : [[Math.max(1, Math.round(s.length / 25)), s.length / Math.max(1, Math.round(s.length / 25))] as [number, number]]) for (let i = 0; i < n; i++) spans.push(L)
  const L = spans.reduce((a, b) => a + b, 0) || s.length
  const joints = [0]; spans.forEach(x => joints.push(joints[joints.length - 1] + x))
  const soffit = frl - (s.kind === 'flyover' ? 2.0 : 1.8)
  const bed = s.kind === 'flyover' ? Math.min(g, soffit - 5.5) : Math.min(g - 2.5, soffit - 6)
  const H = soffit - bed
  const W = HW * 2 + 1
  const nDeck = Math.floor(st.u * spans.length + 1e-6)
  return (
    <group>
      {s.kind !== 'flyover' && <mesh position={[0, Math.min(bed + 0.3, g - 1.6), 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[34, L * 0.7]} /><Water /></mesh>}
      {s.kind === 'flyover' && <mesh position={[0, bed + 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[14, L + 60]} /><meshStandardMaterial color="#47494d" /></mesh>}
      {joints.map((z, i) => {
        const zz = z - L / 2
        const abut = i === 0 || i === joints.length - 1
        return (
          <group key={i} position={[0, 0, zz]}>
            {st.f > 0 && <mesh position={[0, bed - 0.5, 0]} castShadow receiveShadow><boxGeometry args={[W * Math.min(1, st.f * 1.3), 1.0, 4]} /><primitive object={triplanar('concrete', PILE, 2.4, 0.85)} attach="material" /></mesh>}
            {st.s > 0 && (abut
              ? <mesh position={[0, bed + (H * st.s) / 2, 0]} castShadow receiveShadow><boxGeometry args={[W, H * st.s, 2.0]} /><primitive object={triplanar('concrete', CONC, 2.4, 0.85)} attach="material" /></mesh>
              : [-7.5, -2.5, 2.5, 7.5].map(x => (
                <mesh key={x} position={[x, bed + (H * st.s) / 2, 0]} castShadow receiveShadow><cylinderGeometry args={[0.75, 0.75, H * st.s, 14]} /><primitive object={triplanar('concrete', hl ? '#d8cfb7' : CONC, 2.4, 0.8)} attach="material" /></mesh>
              )))}
            {st.s >= 1 && !abut && <mesh position={[0, soffit - 0.6, 0]} castShadow><boxGeometry args={[W - 1, 1.2, 2.0]} /><primitive object={triplanar('concrete', CONC_D, 2.4, 0.85)} attach="material" /></mesh>}
          </group>
        )
      })}
      {spans.slice(0, nDeck).map((x, i) => (
        <mesh key={i} position={[0, frl - 0.9, joints[i] + x / 2 - L / 2]} castShadow receiveShadow>
          <boxGeometry args={[W, 1.8, x - 0.1]} /><primitive object={triplanar('concrete', CONC, 2.4, 0.8)} attach="material" />
        </mesh>
      ))}
      {nDeck < spans.length && st.u > 0 && (
        <mesh position={[0, frl - 0.9, joints[nDeck] + (spans[nDeck] * ((st.u * spans.length) % 1)) / 2 - L / 2]} castShadow>
          <boxGeometry args={[W, 1.8, Math.max(0.5, spans[nDeck] * ((st.u * spans.length) % 1))]} /><primitive object={triplanar('concrete', '#d9d3c3', 2.4, 0.85)} attach="material" />
        </mesh>
      )}
      {st.u >= 1 && <mesh position={[0, frl + 0.03, 0]} receiveShadow><boxGeometry args={[19.2, 0.06, L]} /><meshStandardMaterial color={st.n > 0.6 ? '#2a2c30' : '#5a5c60'} roughness={0.9} /></mesh>}
      {st.n > 0 && [-1, 1, 0].map(x => (
        <mesh key={x} position={[x * (HW + 0.2), frl + 0.5, 0]} castShadow><boxGeometry args={[x === 0 ? 0.5 : 0.35, 1.0 * st.n, L]} /><meshStandardMaterial color={x === 0 ? '#cfccc4' : RAIL} /></mesh>
      ))}
    </group>
  )
}

function Culvert({ s, frl, g, p }: { s: Structure; frl: number; g: number; p: number }) {
  const h = Math.max(0, frl - g)
  const len = HW * 2 + 4 * h + 2
  const box = s.kind === 'box_culvert'
  const w = box ? Math.max(2, Math.min(8, s.length || 3)) : 1.2
  const vis = Math.min(1, p * 1.25)
  if (vis <= 0) return null
  return (
    <group position={[0, g - 0.3, 0]}>
      {[-1, 1].map(side => (
        <group key={side} position={[side * len / 2, 0, 0]}>
          <mesh position={[0, (box ? 1.4 : 0.9) * vis, 0]} castShadow><boxGeometry args={[0.5, (box ? 2.8 : 1.8) * vis, w + 3]} /><primitive object={triplanar('concrete', CONC, 2.4, 0.85)} attach="material" /></mesh>
          <mesh position={[side * 0.27, box ? 1.1 : 0.7, 0]}><boxGeometry args={[0.04, box ? 2.0 * vis : 1.0 * vis, box ? w : 1.0]} /><meshStandardMaterial color="#26282b" /></mesh>
          {/* wing walls */}
          {[-1, 1].map(z => <mesh key={z} position={[side * 1.2, 0.9 * vis, z * (w / 2 + 1.5)]} rotation={[0, side * z * 0.5, 0]} castShadow><boxGeometry args={[2.6, 1.8 * vis, 0.35]} /><primitive object={triplanar('concrete', CONC_D, 2.4, 0.85)} attach="material" /></mesh>)}
        </group>
      ))}
      <mesh position={[0, -0.2, 0]} receiveShadow><boxGeometry args={[len + 3, 0.3, w + 4]} /><primitive object={triplanar('concrete', '#9c9688', 2.4, 0.85)} attach="material" /></mesh>
    </group>
  )
}

export function Structures({ cl, a, b, structures, state, highlight }: { cl: Centreline; a: number; b: number; structures: Structure[]; state: TwinState | null; highlight?: string | null }) {
  const sp = useMemo(() => new Map((state?.structures_state ?? []).map(x => [x.id, x])), [state])
  const items = structures.filter(s => s.ch >= a && s.ch <= b)
  return (
    <group>
      {items.map(s => {
        const c = cl.at(s.ch)
        const st = sp.get(s.id)
        const rot = Math.atan2(c.hx, c.hz)
        const hl = highlight === s.id
        return (
          <group key={s.id} position={[c.x, 0, c.z]} rotation={[0, rot, 0]}>
            {(s.kind === 'vup' || s.kind === 'lvup' || s.kind === 'pup') && <Underpass s={s} frl={c.frl} g={c.g} p={st?.p ?? {}} hl={hl} />}
            {(s.kind === 'major_bridge' || s.kind === 'minor_bridge' || s.kind === 'flyover') && <Bridge s={s} frl={c.frl} g={c.g} p={st?.p ?? {}} hl={hl} />}
            {(s.kind === 'box_culvert' || s.kind === 'pipe_culvert') && <Culvert s={s} frl={c.frl} g={c.g} p={st?.overall ?? 0} />}
          </group>
        )
      })}
    </group>
  )
}
export const STEEL_C = STEEL
