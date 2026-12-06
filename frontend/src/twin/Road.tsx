import { useMemo } from 'react'
import * as THREE from 'three'
import type { SideRoad, Structure, TwinState } from '@/lib/api'
import { Centreline } from './geo'
import { progressSampler, topAt, type Stage } from './progress'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { pbr, type PbrSet } from './textures'

type SurfKey = PbrSet
/** ground size of one texture tile per surface (m) */
const TILE: Record<SurfKey, number> = { asphalt: 3.2, gravel: 2.6, soil: 4.5, dirt: 4, grass: 3.5, concrete: 2.4 }

export const GAP_KINDS = new Set(['vup', 'lvup', 'pup', 'flyover', 'major_bridge', 'minor_bridge'])
export const HW = 12 // formation half-width (m): 2 × (7.0 m carriageway + 1.5 m paved + 2.0 m earthen shoulder) + 1.6 m NJCB median

export interface Surface { top: (ch: number) => number; stage: (ch: number) => Stage }

const SLOPE: [number, number, number] = [0.3, 0.215, 0.13]
const TURF: [number, number, number] = [0.15, 0.19, 0.075]
const SHOULDER: [number, number, number] = [0.6, 0.57, 0.5]
const MEDIAN: [number, number, number] = [0.72, 0.71, 0.67]

function jitter(c: [number, number, number], s: number): [number, number, number] {
  const n = (Math.sin(s * 12.9898) * 43758.5453) % 1
  const k = 1 + (n - 0.5) * 0.06
  return [c[0] * k, c[1] * k, c[2] * k]
}

export function useSurface(cl: Centreline, state: TwinState | null, structures: Structure[]): Surface {
  return useMemo(() => {
    const ps = progressSampler(state)
    return {
      stage: (ch: number) => ps(ch).stage,
      top: (ch: number) => { const c = cl.at(ch); return topAt(ps(ch).stage, c.frl, c.g) },
    }
  }, [cl, state, structures])
}

export function Road({ cl, a, b, state, structures, sideRoads, rain = false, dest }: { cl: Centreline; a: number; b: number; state: TwinState | null; structures: Structure[]; sideRoads: SideRoad[]; rain?: boolean; dest?: { name: string; nh: string } }) {
  const mats = useMemo(() => Object.fromEntries((Object.keys(TILE) as SurfKey[]).map(k => [k, pbr(k, TILE[k])])) as Record<SurfKey, ReturnType<typeof pbr>>, [])
  const geos = useMemo(() => {
    const ps = progressSampler(state)
    const gaps = structures.filter(s => GAP_KINDS.has(s.kind)).map(s => [s.ch - Math.max(6, s.length / 2) - 4, s.ch + Math.max(6, s.length / 2) + 4] as const)
    const inGap = (ch: number) => gaps.some(([x, y]) => ch > x && ch < y)

    // one geometry per surface material; vertex colour tints the photo texture per construction stage, UVs in metres
    type G = { P: number[]; C: number[]; U: number[] }
    const groups: Record<SurfKey, G> = { asphalt: { P: [], C: [], U: [] }, gravel: { P: [], C: [], U: [] }, soil: { P: [], C: [], U: [] }, dirt: { P: [], C: [], U: [] }, grass: { P: [], C: [], U: [] }, concrete: { P: [], C: [], U: [] } }
    const UB = Math.floor(a / 1000) * 1000
    const quad = (g: G, p: number[][], col: [number, number, number], uv: number[][]) => {
      const [p0, p1, p2, p3] = p // p0-p1 row i, p2-p3 row i+1
      g.P.push(...p0, ...p2, ...p1, ...p1, ...p2, ...p3)
      // chainage is ~1e5 m: keep UVs small so float precision does not band the texture
      const u = uv.map(([o, c]) => [o, c - UB])
      g.U.push(...u[0], ...u[2], ...u[1], ...u[1], ...u[2], ...u[3])
      for (let k = 0; k < 6; k++) g.C.push(...col)
    }
    const step = 8
    type Row = { ch: number; v: number[][]; offs: number[]; stage: Stage; drain: boolean; furn: boolean; top: number; h: number }
    const rows: (Row | null)[] = []
    for (let s = Math.max(cl.ch0, a); s <= Math.min(cl.ch1, b); s += step) {
      const c = cl.at(s)
      const pr = ps(s)
      if (pr.stage === 0 || inGap(s)) { rows.push(null); continue }
      const top = topAt(pr.stage, c.frl, c.g)
      const h = top - c.g
      const offs: number[] = [], ys: number[] = []
      if (pr.stage === 1) {
        offs.push(-HW - 3, -HW, -9.6, -0.8, 0.8, 9.6, HW, HW + 3); for (let k = 0; k < 8; k++) ys.push(top)
      } else if (h >= 0) {
        const t = HW + 2 * h + 0.6
        offs.push(-t, -HW, -9.6, -0.8, 0.8, 9.6, HW, t)
        ys.push(c.g - 0.4, top, top, top, top, top, top, c.g - 0.4)
      } else {
        const t = HW + 1.5 + (-h) * 1.0
        offs.push(-t, -HW, -9.6, -0.8, 0.8, 9.6, HW, t)
        ys.push(c.g + 0.05, top, top, top, top, top, top, c.g + 0.05)
      }
      const v = offs.map((o, k) => { const q = cl.off(c, o); return [q.x, ys[k] + 0.03, q.z] })
      rows.push({ ch: s, v, offs, stage: pr.stage, drain: pr.drain, furn: pr.furniture, top, h })
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const r = rows[i], n = rows[i + 1]
      if (!r || !n) continue
      const st = Math.min(r.stage, n.stage)
      for (let k = 0; k < 7; k++) {
        const slope = k === 0 || k === 6, shoulder = k === 1 || k === 5, median = k === 3
        let key: SurfKey, tint: [number, number, number]
        if (st === 1) { key = 'dirt'; tint = [1, 0.95, 0.9] }
        else if (slope) { if (r.drain) { key = 'grass'; tint = [0.92, 1.18, 0.95] } else { key = 'soil'; tint = [0.86, 0.76, 0.64] } }
        else if (st >= 6) {
          key = median ? 'concrete' : 'asphalt'
          tint = median ? [0.95, 0.95, 0.95] : shoulder ? [0.98, 0.98, 0.98] : st === 7 ? [0.6, 0.6, 0.62] : [0.82, 0.82, 0.84]
        }
        else if (st >= 4) { key = 'gravel'; tint = st === 4 ? [1.05, 1.12, 1.22] : [0.9, 1.04, 1.24] }
        else { key = 'soil'; tint = st === 2 ? [0.94, 0.84, 0.74] : [1.04, 0.97, 0.86] }
        quad(groups[key], [r.v[k], r.v[k + 1], n.v[k], n.v[k + 1]], jitter(tint, r.ch + k), [[r.offs[k], r.ch], [r.offs[k + 1], r.ch], [n.offs[k], n.ch], [n.offs[k + 1], n.ch]])
      }
    }

    // W-beam crash barrier (IRC:119) on embankments > 3 m and on structure approaches; posts at 4 m
    const W: number[] = []
    const nearStruct = (ch: number) => structures.some(st => GAP_KINDS.has(st.kind) && Math.abs(st.ch - ch) < Math.max(6, st.length / 2) + 70)
    const vquad = (x0: number, z0: number, x1: number, z1: number, ya: number, yb: number, y0b: number, y1b: number) => {
      W.push(x0, ya, z0, x1, yb, z1, x0, y0b, z0, x0, y0b, z0, x1, yb, z1, x1, y1b, z1)
    }
    const posts: THREE.BufferGeometry[] = []
    const postG = new THREE.BoxGeometry(0.15, 0.95, 0.15)
    for (let i = 0; i < rows.length - 1; i++) {
      const r = rows[i], n = rows[i + 1]
      if (!r || !n || r.stage < 7 || !r.furn) continue
      if (!(r.h > 3 || nearStruct(r.ch))) continue
      for (const side of [-1, 1]) {
        const c0 = cl.at(r.ch), c1 = cl.at(n.ch)
        const o = side * (HW - 0.45)
        const a0 = cl.off(c0, o), b0 = cl.off(c1, o)
        vquad(a0.x, a0.z, b0.x, b0.z, r.top + 0.5, n.top + 0.5, r.top + 0.82, n.top + 0.82)
        for (let s2 = r.ch; s2 < n.ch; s2 += 4) {
          const c = cl.at(s2), q = cl.off(c, side * (HW - 0.3))
          posts.push(postG.clone().translate(q.x, topAt(7, c.frl, c.g) + 0.47, q.z))
        }
      }
    }
    const wbeam = new THREE.BufferGeometry()
    wbeam.setAttribute('position', new THREE.Float32BufferAttribute(W, 3))
    wbeam.computeVertexNormals()
    const wposts = posts.length ? mergeGeometries(posts.map(g => g.toNonIndexed()), false) : null

    // median high-mast-style street lights near grade separations (IRC:SP:87 lighting at VUP/flyover approaches)
    const lights: THREE.BufferGeometry[] = []
    const pole = new THREE.CylinderGeometry(0.09, 0.14, 10, 8).translate(0, 5, 0)
    const arm = new THREE.BoxGeometry(5.2, 0.1, 0.12).translate(0, 9.9, 0)
    const head = new THREE.BoxGeometry(0.75, 0.16, 0.32)
    for (let s2 = Math.ceil(a / 36) * 36; s2 <= b; s2 += 36) {
      const pr = ps(s2)
      if (pr.stage < 7 || !pr.furniture || inGap(s2) || !nearStruct(s2 - 60) && !nearStruct(s2 + 60) && !nearStruct(s2)) continue
      const c = cl.at(s2), y = topAt(7, c.frl, c.g) + 0.8
      const rot = Math.atan2(c.hx, c.hz)
      const m = new THREE.Matrix4().makeRotationY(rot).setPosition(c.x, y, c.z)
      lights.push(pole.clone().toNonIndexed().applyMatrix4(m), arm.clone().toNonIndexed().applyMatrix4(m))
      for (const sx of [-2.5, 2.5]) {
        lights.push(head.clone().translate(sx, 9.8, 0).toNonIndexed().applyMatrix4(m))
      }
    }
    const poles = lights.length ? mergeGeometries(lights, false) : null

    // overhead direction-sign gantries every 2 km on finished carriageway, facing traffic on the LHS (left-hand drive)
    const gantries: { p: [number, number, number]; r: number; ch: number; km: number }[] = []
    for (let k = Math.ceil((a + 400) / 2000) * 2000 - 400; k <= b; k += 2000) {
      if (k < cl.ch0 + 200 || k > cl.ch1 - 200) continue
      const pr = ps(k)
      if (pr.stage < 7 || !pr.furniture || inGap(k)) continue
      const c = cl.at(k)
      gantries.push({ p: [c.x, topAt(7, c.frl, c.g), c.z], r: Math.atan2(c.hx, c.hz), ch: k, km: Math.max(1, Math.round((cl.ch1 - k) / 1000)) })
    }

    // markings (IRC:35) + NJCB median barrier, where furniture is complete
    const M: number[] = [], MC: number[] = [], B: number[] = []
    const WHITE = [0.95, 0.95, 0.93], YEL = [0.96, 0.78, 0.18]
    const strip = (s0: number, s1: number, o: number, w: number, col: number[], lift = 0.05) => {
      const c0 = cl.at(s0), c1 = cl.at(s1)
      const t0 = topAt(7, c0.frl, c0.g) + lift, t1 = topAt(7, c1.frl, c1.g) + lift
      const a0 = cl.off(c0, o - w / 2), a1 = cl.off(c0, o + w / 2), b0 = cl.off(c1, o - w / 2), b1 = cl.off(c1, o + w / 2)
      M.push(a0.x, t0, a0.z, b0.x, t1, b0.z, a1.x, t0, a1.z, a1.x, t0, a1.z, b0.x, t1, b0.z, b1.x, t1, b1.z)
      for (let k = 0; k < 6; k++) MC.push(...col)
    }
    for (let s = Math.max(cl.ch0, a); s < Math.min(cl.ch1, b) - 3; s += 3) {
      const pr = ps(s)
      if (pr.stage < 7 || !pr.furniture || inGap(s)) continue
      for (const o of [-9.45, 9.45]) strip(s, s + 3, o, 0.15, WHITE)
      for (const o of [-1.05, 1.05]) strip(s, s + 3, o, 0.15, YEL)
      if (Math.floor(s / 3) % 5 < 2) for (const o of [-5.3, 5.3]) strip(s, s + 3, o, 0.12, WHITE)
      // NJCB: trapezoid 0.6 base / 0.24 top / 0.8 high
      const c0 = cl.at(s), c1 = cl.at(s + 3)
      const y0 = topAt(7, c0.frl, c0.g), y1 = topAt(7, c1.frl, c1.g)
      const prof = [[-0.3, 0], [-0.12, 0.8], [0.12, 0.8], [0.3, 0]]
      for (let k = 0; k < 3; k++) {
        const p0 = cl.off(c0, prof[k][0]), p1 = cl.off(c0, prof[k + 1][0]), q0 = cl.off(c1, prof[k][0]), q1 = cl.off(c1, prof[k + 1][0])
        B.push(p0.x, y0 + prof[k][1], p0.z, q0.x, y1 + prof[k][1], q0.z, p1.x, y0 + prof[k + 1][1], p1.z,
          p1.x, y0 + prof[k + 1][1], p1.z, q0.x, y1 + prof[k][1], q0.z, q1.x, y1 + prof[k + 1][1], q1.z)
      }
    }
    const marks = new THREE.BufferGeometry()
    marks.setAttribute('position', new THREE.Float32BufferAttribute(M, 3))
    marks.setAttribute('color', new THREE.Float32BufferAttribute(MC, 3))
    marks.computeVertexNormals()
    const njcb = new THREE.BufferGeometry()
    njcb.setAttribute('position', new THREE.Float32BufferAttribute(B, 3))
    njcb.computeVertexNormals()

    // service / slip roads (Schedule B 2.8) beside the main formation, same surfaces as the main carriageway
    for (const r of sideRoads) {
      const s0 = Math.max(r.from, a), s1 = Math.min(r.to, b)
      if (s1 <= s0) continue
      const off = r.kind === 'slip_roads' ? HW + 4 + r.width / 2 : HW + 9 + r.width / 2
      for (const side of [r.lhs ? -1 : 0, r.rhs ? 1 : 0].filter(Boolean)) {
        for (let s = s0; s < s1 - 1; s += 10) {
          const e = Math.min(s1, s + 10)
          const c0 = cl.at(s), c1 = cl.at(e)
          const st = ps(s).stage
          if (st === 0) continue
          const key: SurfKey = st >= 6 ? 'asphalt' : st >= 4 ? 'gravel' : st >= 2 ? 'soil' : 'dirt'
          const tint: [number, number, number] = st >= 6 ? [0.72, 0.72, 0.74] : [1, 1, 1]
          const y0 = c0.g + 0.35, y1 = c1.g + 0.35
          const o0 = side * (off - r.width / 2), o1 = side * (off + r.width / 2)
          const a0 = cl.off(c0, o0), a1 = cl.off(c0, o1), b0 = cl.off(c1, o0), b1 = cl.off(c1, o1)
          quad(groups[key], [[a0.x, y0, a0.z], [a1.x, y0, a1.z], [b0.x, y1, b0.z], [b1.x, y1, b1.z]], tint, [[o0, s], [o1, s], [o0, e], [o1, e]])
        }
      }
    }
    const body = Object.fromEntries((Object.keys(groups) as SurfKey[]).map(k => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(groups[k].P, 3))
      g.setAttribute('color', new THREE.Float32BufferAttribute(groups[k].C, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(groups[k].U, 2))
      g.computeVertexNormals()
      return [k, g]
    })) as Record<SurfKey, THREE.BufferGeometry>

    // NH kilometre stones: white body, yellow cap, on the LHS verge
    const stones: { p: [number, number, number]; r: number; ch: number }[] = []
    for (let k = Math.ceil(a / 1000) * 1000; k <= b; k += 1000) {
      if (k < cl.ch0 || k > cl.ch1) continue
      const c = cl.at(k), q = cl.off(c, -HW - 1.2)
      stones.push({ p: [q.x, Math.max(c.g, topAt(ps(k).stage, c.frl, c.g)) , q.z], r: Math.atan2(c.hx, c.hz), ch: k })
    }
    return { body, marks, njcb, stones, wbeam, wposts, poles, gantries }
  }, [cl, a, b, state, structures, sideRoads])

  return (
    <group>
      {(Object.keys(TILE) as SurfKey[]).map(k => (
        <mesh key={k} geometry={geos.body[k]} receiveShadow>
          <meshStandardMaterial vertexColors {...mats[k]} normalScale={new THREE.Vector2(k === 'asphalt' ? 0.8 : 1.2, k === 'asphalt' ? 0.8 : 1.2)}
            roughness={rain && k === 'asphalt' ? 0.55 : 1} envMapIntensity={rain && k === 'asphalt' ? 1.1 : 0.55} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <mesh geometry={geos.wbeam} castShadow>
        <meshStandardMaterial color="#c4c9ce" metalness={0.75} roughness={0.32} side={THREE.DoubleSide} />
      </mesh>
      {geos.wposts && <mesh geometry={geos.wposts} castShadow><meshStandardMaterial color="#9aa0a6" metalness={0.6} roughness={0.45} /></mesh>}
      {geos.poles && <mesh geometry={geos.poles} castShadow><meshStandardMaterial color="#aeb3b8" metalness={0.65} roughness={0.38} /></mesh>}
      {geos.gantries.map(g => <Gantry key={g.ch} {...g} dest={dest} />)}
      <mesh geometry={geos.marks}>
        <meshStandardMaterial vertexColors roughness={rain ? 0.35 : 0.7} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      <mesh geometry={geos.njcb} castShadow receiveShadow>
        <meshStandardMaterial color="#d8d5cc" roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
      {geos.stones.map(s => (
        <group key={s.ch} position={s.p} rotation={[0, s.r, 0]}>
          <mesh position={[0, 0.45, 0]} castShadow><boxGeometry args={[0.45, 0.9, 0.2]} /><meshStandardMaterial color="#f4f3ee" /></mesh>
          <mesh position={[0, 0.98, 0]} castShadow><cylinderGeometry args={[0.225, 0.225, 0.2, 12, 1, false, 0, Math.PI]} /><meshStandardMaterial color="#f2c230" /></mesh>
        </group>
      ))}
    </group>
  )
}

const signCache = new Map<string, THREE.Texture>()
function signTexture(top: string, km: number, nh: string) {
  const key = `${top}|${km}|${nh}`
  if (signCache.has(key)) return signCache.get(key)!
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 400
  const x = cv.getContext('2d')!
  x.fillStyle = '#0f6b3c'; x.fillRect(0, 0, 1024, 400)
  x.strokeStyle = '#f4f4ef'; x.lineWidth = 14; x.strokeRect(18, 18, 988, 364)
  x.fillStyle = '#f4f4ef'
  // up arrow
  x.beginPath(); x.moveTo(110, 90); x.lineTo(170, 170); x.lineTo(130, 170); x.lineTo(130, 300); x.lineTo(90, 300); x.lineTo(90, 170); x.lineTo(50, 170); x.closePath(); x.fill()
  x.font = '600 112px "Public Sans", Arial, sans-serif'; x.textBaseline = 'middle'
  x.fillText(top, 220, 150, 760)
  x.font = '500 84px "Public Sans", Arial, sans-serif'
  x.fillText(`${km} km`, 220, 290)
  // NH shield
  x.fillStyle = '#f4f4ef'; x.fillRect(700, 240, 280, 100)
  x.fillStyle = '#0f6b3c'; x.font = '700 64px "Public Sans", Arial, sans-serif'; x.textAlign = 'center'
  x.fillText(nh, 840, 292, 250)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  signCache.set(key, t)
  return t
}

function Gantry({ p, r, km, dest }: { p: [number, number, number]; r: number; km: number; dest?: { name: string; nh: string } }) {
  const tex = useMemo(() => signTexture(dest?.name ?? 'Corridor end', km, dest?.nh ?? 'NH'), [dest, km])
  const steel = <meshStandardMaterial color="#b4b9bf" metalness={0.7} roughness={0.35} />
  // local frame: +Z along chainage, +X = LHS (cl.off negative side) after rotation by r
  return (
    <group position={p} rotation={[0, r, 0]}>
      {[HW + 0.6, 1.4].map(x => <mesh key={x} position={[x, 3.9, 0]} castShadow><cylinderGeometry args={[0.22, 0.26, 7.8, 10]} />{steel}</mesh>)}
      <mesh position={[(HW + 2) / 2, 7.4, 0]} castShadow><boxGeometry args={[HW - 0.4, 0.5, 0.5]} />{steel}</mesh>
      <mesh position={[(HW + 2) / 2, 6.6, -0.3]} rotation={[0, Math.PI, 0]} castShadow>
        <planeGeometry args={[7.2, 2.8]} />
        <meshStandardMaterial map={tex} roughness={0.5} side={THREE.FrontSide} />
      </mesh>
      <mesh position={[(HW + 2) / 2, 6.6, -0.26]} castShadow><boxGeometry args={[7.3, 2.9, 0.06]} /><meshStandardMaterial color="#8d939a" metalness={0.5} roughness={0.5} /></mesh>
    </group>
  )
}
