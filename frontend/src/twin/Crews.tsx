import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Crew } from '@/lib/api'
import { Centreline } from './geo'
import { MACHINES, WORKER } from './machines'
import { HW, type Surface } from './Road'

interface Slot { type: string; ch: number; o: number; amp: number; speed: number; phase: number; yaw: number; ground: boolean; swing?: number }
interface WSlot { ch: number; o: number; r: number; speed: number; phase: number; ground: boolean }

const MOTION: Record<string, { amp: number; speed: number; swing?: number }> = {
  roller: { amp: 14, speed: 0.35 }, paver: { amp: 2.5, speed: 0.08 }, dumper: { amp: 26, speed: 0.12 }, truck: { amp: 30, speed: 0.1 },
  grader: { amp: 20, speed: 0.18 }, excavator: { amp: 0, speed: 0.5, swing: 1.1 }, dozer: { amp: 9, speed: 0.3 },
  water_tanker: { amp: 22, speed: 0.15 }, mixer: { amp: 6, speed: 0.08 }, crane: { amp: 0, speed: 0.12, swing: 0.6 },
}
const MAXM = 48, MAXW = 600
/** amber rotating-beacon position on each machine's cab roof (local metres) */
const BEACON: Record<string, [number, number, number]> = {
  excavator: [-0.75, 3.18, 0.6], dozer: [0, 3.32, -0.8], dumper: [0, 2.95, 2.4], truck: [0, 2.85, 2.3], water_tanker: [0, 2.85, 2.3],
  mixer: [0, 2.85, 2.5], roller: [0, 3.13, -0.3], grader: [0, 3.38, -0.6], paver: [0.6, 2.95, -0.6], crane: [1.0, 3.2, 3.2],
}

function hash(n: number) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

export function Crews({ cl, crews, a, b, surface, paused }: { cl: Centreline; crews: Crew[]; a: number; b: number; surface: Surface; paused?: boolean }) {
  const geos = useMemo(() => Object.fromEntries(Object.entries(MACHINES).map(([k, f]) => [k, f()])), [])
  const wgeo = useMemo(() => ({ legs: WORKER.legs(), torso: WORKER.torso(), head: WORKER.head() }), [])
  const refs = useRef<Record<string, THREE.InstancedMesh | null>>({})
  const wref = useRef<Record<string, THREE.InstancedMesh | null>>({})
  const bref = useRef<THREE.InstancedMesh>(null)
  const off = useMemo(() => new THREE.Vector3(), [])

  const { slots, wslots } = useMemo(() => {
    const slots: Slot[] = [], wslots: WSlot[] = []
    crews.filter(c => c.ch >= a && c.ch <= b).forEach((c, ci) => {
      const seed = Math.round(c.ch) + ci * 17
      if (c.type === 'struct') {
        const side = hash(seed) > 0.5 ? 1 : -1
        slots.push({ type: 'crane', ch: c.ch + 6, o: side * (HW + 9), amp: 0, speed: 0.12, phase: hash(seed + 1) * 6, yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2, ground: true, swing: 0.6 })
        slots.push({ type: 'mixer', ch: c.ch - 14, o: side * (HW + 7), amp: 6, speed: 0.08, phase: hash(seed + 2) * 6, yaw: 0, ground: true })
        slots.push({ type: 'truck', ch: c.ch + 24, o: side * (HW + 6), amp: 18, speed: 0.1, phase: hash(seed + 3) * 6, yaw: Math.PI, ground: true })
        for (let k = 0; k < Math.min(14, c.workers); k++) wslots.push({ ch: c.ch + (hash(seed + k * 3) - 0.5) * 30, o: (hash(seed + k * 5) - 0.5) * 30, r: 1 + hash(seed + k) * 3, speed: 0.3 + hash(seed + k * 7) * 0.5, phase: hash(seed + k * 11) * 6, ground: true })
      } else {
        const n = c.machines.length
        c.machines.forEach((m, i) => {
          const mo = MOTION[m] ?? { amp: 10, speed: 0.2 }
          const lane = ((i % 2) * 2 - 1) * (m === 'paver' ? 4.2 : m === 'dumper' || m === 'truck' ? 7 : 3 + hash(seed + i) * 3)
          slots.push({ type: m, ch: c.ch - (i - (n - 1) / 2) * 16 - (m === 'paver' ? -6 : 0), o: lane, amp: mo.amp, speed: mo.speed, phase: hash(seed + i * 13) * 6, yaw: 0, ground: false, swing: mo.swing })
        })
        for (let k = 0; k < Math.min(10, c.workers); k++) wslots.push({ ch: c.ch + (hash(seed + k * 3) - 0.6) * 40, o: (hash(seed + k * 5) - 0.5) * 2 * (HW + 2), r: 0.8 + hash(seed + k) * 2.5, speed: 0.4 + hash(seed + k * 7) * 0.6, phase: hash(seed + k * 11) * 6, ground: false })
      }
    })
    return { slots, wslots }
  }, [crews, a, b])

  const dummy = useMemo(() => new THREE.Object3D(), [])
  const t = useRef(0)

  useEffect(() => {
    // hide unused instances
    for (const k of Object.keys(MACHINES)) { const m = refs.current[k]; if (m) m.count = slots.filter(s => s.type === k).length }
    for (const k of ['legs', 'torso', 'head']) { const m = wref.current[k]; if (m) m.count = Math.min(MAXW, wslots.length) }
  }, [slots, wslots])

  useFrame((_, dt) => {
    if (!paused) t.current += Math.min(dt, 0.05)
    const T = t.current
    const counters: Record<string, number> = {}
    let bi = 0
    const B = bref.current
    for (const s of slots) {
      const mesh = refs.current[s.type]
      if (!mesh) continue
      const i = (counters[s.type] = (counters[s.type] ?? -1) + 1)
      if (i >= MAXM) continue
      const along = s.amp * Math.sin(T * s.speed * 2 + s.phase)
      const dir = Math.cos(T * s.speed * 2 + s.phase) >= 0 ? 0 : Math.PI
      const ch = s.ch + along
      const c = cl.at(ch)
      const q = cl.off(c, s.o)
      const y = s.ground ? c.g : surface.top(ch)
      dummy.position.set(q.x, y, q.z)
      const yaw = Math.atan2(c.hx, c.hz) + s.yaw + (s.amp > 4 && s.type !== 'paver' && s.type !== 'mixer' ? dir : 0) + (s.swing ? Math.sin(T * s.speed * 3 + s.phase) * s.swing : 0)
      dummy.rotation.set(0, yaw, 0)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.instanceMatrix.needsUpdate = true
      if (B && BEACON[s.type]) {
        off.set(...BEACON[s.type]).applyMatrix4(dummy.matrix)
        const on = Math.sin(T * 7 + s.phase * 3) > 0.1
        dummy.position.copy(off); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(on ? 1 : 0.001); dummy.updateMatrix()
        B.setMatrixAt(bi++, dummy.matrix)
        dummy.scale.setScalar(1)
      }
    }
    if (B) { B.count = bi; B.instanceMatrix.needsUpdate = true }
    const L = wref.current.legs, To = wref.current.torso, H = wref.current.head
    if (L && To && H) {
      wslots.slice(0, MAXW).forEach((w, i) => {
        const ang = T * w.speed + w.phase
        const ch = w.ch + Math.cos(ang) * w.r
        const c = cl.at(ch)
        const q = cl.off(c, w.o + Math.sin(ang) * w.r)
        const y = w.ground ? c.g : (Math.abs(w.o) < HW ? surface.top(ch) : c.g)
        const bob = Math.abs(Math.sin(T * 6 + w.phase)) * 0.05
        dummy.position.set(q.x, y + bob, q.z)
        dummy.rotation.set(0, Math.atan2(c.hx, c.hz) + ang + Math.PI / 2, 0)
        dummy.scale.setScalar(1.15)
        dummy.updateMatrix()
        L.setMatrixAt(i, dummy.matrix); To.setMatrixAt(i, dummy.matrix); H.setMatrixAt(i, dummy.matrix)
      })
      dummy.scale.setScalar(1)
      L.instanceMatrix.needsUpdate = To.instanceMatrix.needsUpdate = H.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group>
      {Object.keys(MACHINES).map(k => (
        <instancedMesh key={k} ref={el => { refs.current[k] = el }} args={[geos[k], undefined, MAXM]} castShadow frustumCulled={false}>
          <meshPhysicalMaterial vertexColors roughness={0.38} metalness={0.3} clearcoat={0.8} clearcoatRoughness={0.25} envMapIntensity={1.2} />
        </instancedMesh>
      ))}
      <instancedMesh ref={bref} args={[undefined, undefined, MAXM * 4]} frustumCulled={false}>
        <sphereGeometry args={[0.16, 10, 8]} />
        <meshBasicMaterial color={[4, 2.1, 0.3]} toneMapped={false} />
      </instancedMesh>
      {(['legs', 'torso', 'head'] as const).map(k => (
        <instancedMesh key={k} ref={el => { wref.current[k] = el }} args={[wgeo[k], undefined, MAXW]} castShadow frustumCulled={false}>
          <meshStandardMaterial vertexColors roughness={0.7} emissive={k === 'torso' ? '#5a1d00' : '#000000'} emissiveIntensity={k === 'torso' ? 0.35 : 0} />
        </instancedMesh>
      ))}
    </group>
  )
}
