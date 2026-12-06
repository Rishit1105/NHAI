import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Overlay, StoryCam } from '@/lib/api'
import type { Centreline } from './geo'
import type { Ground } from './Terrain'
import { HW, type useSurface } from './Road'

type Surface = ReturnType<typeof useSurface>
const ROAD_OFF = 5.4 // left carriageway, centre of the inner lane (traffic keeps left)

/** where the camera sits and looks for each story shot */
export function shotPose(cl: Centreline, cam: StoryCam, top: (ch: number) => number) {
  const c = cl.at(cam.ch)
  const y = Math.max(c.g, top(cam.ch))
  const d = cam.dist || 1
  const fwd = new THREE.Vector3(c.hx, 0, c.hz)
  const right = new THREE.Vector3(-c.hz, 0, c.hx)
  const at = new THREE.Vector3(c.x, y, c.z)
  const pos = (back: number, side: number, up: number) => at.clone().addScaledVector(fwd, -back).addScaledVector(right, side).setY(y + up)
  switch (cam.view) {
    case 'top': return { pos: pos(60 * d, 20 * d, 430 * d), target: at }
    case 'high': return { pos: pos(430 * d, 300 * d, 330 * d), target: at }
    case 'side': return { pos: pos(40 * d, -330 * d, 70 * d), target: at }
    case 'close': return { pos: pos(150 * d, 120 * d, 75 * d), target: at }
    case 'driver': {
      const p = cl.off(c, -ROAD_OFF)
      const a = cl.at(cam.ch + 140), q = cl.off(a, -ROAD_OFF)
      return { pos: new THREE.Vector3(p.x, y + 2.4, p.z), target: new THREE.Vector3(q.x, Math.max(a.g, top(cam.ch + 140)) + 1.2, q.z) }
    }
    default: return { pos: pos(240 * d, 180 * d, 160 * d), target: at }
  }
}

/** glides the camera to each new shot, then leaves it to the user (orbit, zoom) until the next one */
export function ShotRig({ cl, cam, controls, dragging, top }: { cl: Centreline; cam: StoryCam; controls: React.RefObject<any>; dragging: React.RefObject<boolean>; top: (ch: number) => number }) {
  const t = useRef(0)
  const key = `${cam.ch}|${cam.view}|${cam.dist}`
  useEffect(() => { t.current = 0 }, [key])
  useFrame(({ camera }, dt) => {
    const ctl = controls.current
    if (!ctl) return
    if (dragging.current) { t.current = 99; return }
    if (t.current > 3.2) return
    t.current += dt
    const { pos, target } = shotPose(cl, cam, top)
    // the first shot snaps from far away; later ones glide
    if (camera.position.distanceTo(pos) > 5000) { camera.position.copy(pos); ctl.target.copy(target) }
    const k = 1 - Math.exp(-dt * 2.4)
    camera.position.lerp(pos, k)
    ctl.target.lerp(target, k)
    ctl.update()
  })
  return null
}

function useFade(on: boolean) {
  const v = useRef(0)
  const mats = useRef<THREE.Material[]>([])
  useFrame((_, dt) => {
    const goal = on ? 1 : 0
    if (Math.abs(v.current - goal) < 0.002) return
    v.current += (goal - v.current) * (1 - Math.exp(-dt * 5))
    for (const m of mats.current) {
      const base = (m.userData.base as number) ?? 1
      m.opacity = base * v.current
      m.visible = v.current > 0.01
    }
  })
  return (m: THREE.Material | null) => { if (m && !mats.current.includes(m)) { m.userData.base = m.opacity; m.opacity = 0; m.visible = false; mats.current.push(m) } }
}

function strip(pts: { x: number; y: number; z: number }[], w: number) {
  const P: number[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1]
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1
    const nx = (-dz / L) * w / 2, nz = (dx / L) * w / 2
    P.push(a.x - nx, a.y, a.z - nz, b.x - nx, b.y, b.z - nz, a.x + nx, a.y, a.z + nz, a.x + nx, a.y, a.z + nz, b.x - nx, b.y, b.z - nz, b.x + nx, b.y, b.z + nz)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g
}

function Mat({ color, opacity, fade }: { color: string; opacity: number; fade: (m: THREE.Material | null) => void }) {
  return <meshBasicMaterial ref={fade} color={color} transparent opacity={opacity} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
}

const GREEN = '#2e7d32'

function OverlayMesh({ o, on, cl, surface, near, ground }: { o: Overlay; on: boolean; cl: Centreline; surface: Surface; near: number; ground: Ground | null }) {
  const fade = useFade(on)
  const top = (ch: number) => { const c = cl.at(ch); return Math.max(c.g, surface.top(ch)) }
  const geo = useMemo(() => {
    const f = cl.frame
    if (o.type === 'path' || o.type === 'area') {
      const pts = o.pts.map(([lon, lat]) => {
        const x = f.x(lon), z = f.z(lat)
        return { x, z, y: top(cl.nearest(x, z, near)) + (o.color === GREEN ? 1.3 : 0.9) }
      })
      if (o.type === 'path') return [strip(pts, Math.max(4.5, (o.width ?? 3) * 1.4)), strip(pts, 16)]
      const y = pts.reduce((s, p) => s + p.y, 0) / pts.length + 0.4
      const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, -p.z)))
      const g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2); g.translate(0, y, 0)
      return [g]
    }
    if (o.type === 'band') {
      // drape across the width: on the carriageway sit on the built road, off it on the terrain
      const P: number[] = [], N = 4
      const w = o.width ?? 2 * HW + 4, lo = (o.offset ?? 0) - w / 2
      const chs: number[] = []; for (let s = o.a; s < o.b; s += 8) chs.push(s); chs.push(o.b)
      const vy = (ch: number, off: number, x: number, z: number) => {
        const road = Math.abs(off) <= HW + 0.5 ? top(ch) : -Infinity
        const gr = ground ? ground.height(x, z) : top(ch)
        return Math.max(road, gr) + 0.5
      }
      const row = (ch: number) => { const c = cl.at(ch); return Array.from({ length: N + 1 }, (_, k) => { const off = lo + (w * k) / N, q = cl.off(c, off); return [q.x, vy(ch, off, q.x, q.z), q.z] }) }
      let prev = row(chs[0])
      for (let i = 1; i < chs.length; i++) {
        const cur = row(chs[i])
        for (let k = 0; k < N; k++) P.push(...prev[k], ...cur[k], ...prev[k + 1], ...prev[k + 1], ...cur[k], ...cur[k + 1])
        prev = cur
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return [g]
    }
    if (o.type === 'grade') {
      const P: number[] = []
      const lo = -HW - 1, hi = HW + 1
      const chs = o.pts.map(p => p[0])
      const yAt = (ch: number, i: number) => cl.at(ch).frl + o.pts[i][1] + 0.3
      for (let i = 0; i < chs.length - 1; i++) {
        const c0 = cl.at(chs[i]), c1 = cl.at(chs[i + 1]), y0 = yAt(chs[i], i), y1 = yAt(chs[i + 1], i + 1)
        const p0 = cl.off(c0, lo), p1 = cl.off(c0, hi), q0 = cl.off(c1, lo), q1 = cl.off(c1, hi)
        P.push(p0.x, y0, p0.z, q0.x, y1, q0.z, p1.x, y0, p1.z, p1.x, y0, p1.z, q0.x, y1, q0.z, q1.x, y1, q1.z)
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return [g]
    }
    if (o.type === 'wall') {
      const P: number[] = []
      for (let s = o.a; s < o.b; s += 6) {
        const e = Math.min(o.b, s + 6), c0 = cl.at(s), c1 = cl.at(e)
        const t0 = (s - o.a) / (o.b - o.a || 1), t1 = (e - o.a) / (o.b - o.a || 1)
        const h0 = o.h0 + (o.h1 - o.h0) * t0, h1 = o.h0 + (o.h1 - o.h0) * t1
        const y0 = top(s), y1 = top(e)
        const p = cl.off(c0, o.offset), q = cl.off(c1, o.offset)
        P.push(p.x, y0, p.z, q.x, y1, q.z, p.x, y0 + h0, p.z, p.x, y0 + h0, p.z, q.x, y1, q.z, q.x, y1 + h1, q.z)
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return [g]
    }
    return []
  }, [o, cl, surface, near, ground]) // eslint-disable-line react-hooks/exhaustive-deps

  if (o.type === 'stack') return <Stack o={o} on={on} cl={cl} top={top} />
  if (o.type === 'marker') return null
  const col = o.color
  return (
    <group>
      {o.type === 'path' && <><mesh geometry={geo[1]} renderOrder={o.color === GREEN ? 7 : 5}><Mat color={col} opacity={0.16} fade={fade} /></mesh><mesh geometry={geo[0]} renderOrder={o.color === GREEN ? 8 : 6}><Mat color={col} opacity={0.95} fade={fade} /></mesh></>}
      {o.type === 'area' && <mesh geometry={geo[0]} renderOrder={4}><Mat color={col} opacity={0.38} fade={fade} /></mesh>}
      {(o.type === 'band' || o.type === 'grade') && <mesh geometry={geo[0]} renderOrder={4}><Mat color={col} opacity={o.type === 'grade' ? 0.5 : 0.55} fade={fade} /></mesh>}
      {o.type === 'wall' && <mesh geometry={geo[0]} renderOrder={4}><Mat color={col} opacity={0.62} fade={fade} /></mesh>}
    </group>
  )
}

const STACK_SCALE = 25 // layer thickness exaggeration
function Stack({ o, on, cl, top }: { o: Extract<Overlay, { type: 'stack' }>; on: boolean; cl: Centreline; top: (ch: number) => number }) {
  const g = useRef<THREE.Group>(null)
  const s = useRef(0)
  useFrame((_, dt) => {
    if (!g.current) return
    s.current += ((on ? 1 : 0) - s.current) * (1 - Math.exp(-dt * 4))
    g.current.scale.set(1, Math.max(0.001, s.current), 1)
    g.current.visible = s.current > 0.01
  })
  const c = cl.at(o.ch), p = cl.off(c, o.offset), y = top(o.ch)
  const rot = Math.atan2(c.hx, c.hz)
  let acc = 0
  const total = o.layers.reduce((a, l) => a + l.mm, 0) * STACK_SCALE / 1000
  return (
    <group ref={g} position={[p.x, y, p.z]} rotation={[0, rot, 0]}>
      {[...o.layers].reverse().map((l, i) => {
        const h = (l.mm * STACK_SCALE) / 1000
        const mid = acc + h / 2
        acc += h
        return <mesh key={i} position={[0, mid, 0]} castShadow><boxGeometry args={[7, h * 0.97, 7]} /><meshStandardMaterial color={l.color} roughness={0.85} /></mesh>
      })}
      <mesh position={[0, total + 0.15, 0]}><boxGeometry args={[7.4, 0.3, 7.4]} /><meshBasicMaterial color={o.tone === 'good' ? '#2e7d32' : '#c62828'} toneMapped={false} /></mesh>
    </group>
  )
}

export function StoryLayer({ cl, surface, overlays, show, near, ground = null }: { cl: Centreline; surface: Surface; overlays: Overlay[]; show: string[]; near: number; ground?: Ground | null }) {
  return <group>{overlays.map(o => <OverlayMesh key={o.id} o={o} on={show.includes(o.id)} cl={cl} surface={surface} near={near} ground={ground} />)}</group>
}

/** world anchor for the label of an overlay (markers, stacks, bands and walls with labels) */
export function overlayAnchor(o: Overlay, cl: Centreline, top: (ch: number) => number): [number, number, number] | null {
  if (o.type === 'marker') { const c = cl.at(o.ch), q = cl.off(c, o.offset); return [q.x, top(o.ch) + 7, q.z] }
  if (o.type === 'stack') { const c = cl.at(o.ch), q = cl.off(c, o.offset); return [q.x, top(o.ch) + o.layers.reduce((a, l) => a + l.mm, 0) * STACK_SCALE / 1000 + 2.5, q.z] }
  if ((o.type === 'band' || o.type === 'wall') && o.label) {
    const ch = (o.a + o.b) / 2, c = cl.at(ch), q = cl.off(c, o.type === 'band' ? (o.offset ?? 0) : o.offset)
    return [q.x, top(ch) + (o.type === 'wall' ? Math.max(o.h0, o.h1) + 3 : 4), q.z]
  }
  if (o.type === 'grade' && o.label && o.pts.length) { const p = o.pts[Math.floor(o.pts.length * 0.6)]; const c = cl.at(p[0]); return [c.x, c.frl + p[1] + 4, c.z] }
  return null
}
