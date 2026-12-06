import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Crew, Structure, TwinState } from '@/lib/api'
import { Centreline } from './geo'
import { GAP_KINDS, HW, type Surface } from './Road'
import { progressSampler } from './progress'
import { PAINTS, PAINTS2, PARTS, VKINDS, vehicleDefs, type Part, type VKind } from './vehicles'
import { photoTex, puffSprite } from './textures'
import type { Ground } from './Terrain'

function hash(n: number) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

function vcolor(g: THREE.BufferGeometry, f: (y: number, x: number, z: number) => [number, number, number]) {
  const p = g.attributes.position, a = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) a.set(f(p.getY(i), p.getX(i), p.getZ(i)), i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}

/* ------------------------------------------------------------------ trees */

function crownGeometry(seed: number, cards = 26) {
  const parts: THREE.BufferGeometry[] = []
  const prep = (g: THREE.BufferGeometry, core = false) => {
    const x = g.index ? g.toNonIndexed() : g
    const p = x.attributes.position, n = new Float32Array(p.count * 3), c = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3(p.getX(i), p.getY(i) * 1.3, p.getZ(i)).normalize()
      n.set([v.x, v.y, v.z], i * 3)
      // self-shadowing: the underside and the inside of the crown are darker
      const b = 0.55 + 0.45 * Math.min(1, Math.max(0, (p.getY(i) + 0.55) / 1.15))
      c.set([b, b, b], i * 3)
    }
    x.setAttribute('normal', new THREE.BufferAttribute(n, 3))
    x.setAttribute('color', new THREE.BufferAttribute(c, 3))
    if (core) { const u = x.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 0.38 + u.getX(i) * 0.24, 0.38 + u.getY(i) * 0.24) }
    parts.push(x)
  }
  // dense core so the crown never looks hollow (samples the opaque middle of the leaf photo)
  const core = new THREE.IcosahedronGeometry(0.58, 1)
  core.scale(1, 0.8, 1)
  prep(core, true)
  // photographed leaf clusters on cards scattered through an ellipsoid, normals pointing outward for soft volumetric shading
  for (let i = 0; i < cards; i++) {
    const g = new THREE.PlaneGeometry(1.2, 1.2)
    g.rotateX(hash(seed + i * 3.1) * Math.PI); g.rotateY(hash(seed + i * 5.7) * Math.PI); g.rotateZ(hash(seed + i * 7.3) * Math.PI)
    const th = hash(seed + i * 11.1) * Math.PI * 2, ph = Math.acos(2 * hash(seed + i * 13.7) - 1), rr = 0.42 + hash(seed + i * 17.3) * 0.42
    g.translate(Math.sin(ph) * Math.cos(th) * rr, Math.cos(ph) * rr * 0.75, Math.sin(ph) * Math.sin(th) * rr)
    prep(g)
  }
  return mergeGeometries(parts, false)!
}

interface Plant { x: number; y: number; z: number; h: number; w: number; rot: number; col: [number, number, number]; kind: number; trunk: boolean }

/**
 * Trees where the satellite drape shows canopy (dark green pixels), kept out of the 60 m right-of-way,
 * shrubs and scrub just beyond the embankment toe, and avenue plantation along finished stretches
 * (NHAI Green Highways Policy, 2015). Leaves and bark are CC0 photographs (Poly Haven).
 */
export function Trees({ cl, ground, a, b, state }: { cl: Centreline; ground: Ground; a: number; b: number; state: TwinState | null }) {
  const crowns = useMemo(() => [crownGeometry(3), crownGeometry(17), crownGeometry(41), crownGeometry(77, 14)], [])
  const leaf = useMemo(() => photoTex('leaf_cluster.png'), [])
  const bark = useMemo(() => { const t = photoTex('bark_diff.jpg', true, 0.5); return t }, [])
  const trunk = useMemo(() => {
    const t = new THREE.CylinderGeometry(0.07, 0.15, 1, 7, 1, true).translate(0, 0.5, 0)
    // a fork of two limbs into the crown
    const l1 = new THREE.CylinderGeometry(0.035, 0.07, 0.5, 5, 1, true).translate(0, 0.25, 0).rotateZ(0.5).translate(0, 0.78, 0)
    const l2 = new THREE.CylinderGeometry(0.035, 0.07, 0.5, 5, 1, true).translate(0, 0.25, 0).rotateZ(-0.6).translate(0, 0.72, 0)
    return vcolor(mergeGeometries([t, l1, l2], false)!, y => { const v = 0.72 + y * 0.15; return [v, v * 0.95, v * 0.9] })
  }, [])
  const refs = useRef<(THREE.InstancedMesh | null)[]>([])
  const tref = useRef<THREE.InstancedMesh>(null)

  const trees = useMemo(() => {
    const out: Plant[] = []
    const pts = cl.window(a - 400, b + 400).filter((_, i) => i % 2 === 0)
    if (!pts.length) return out
    const nearest = (x: number, z: number) => {
      let best = 1e12
      for (const p of pts) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) best = d }
      return Math.sqrt(best)
    }
    // leaf photo is already green: instance colours stay near white, with a few drier / yellower crowns (teak, dry deciduous)
    const tint = (k: number): [number, number, number] => {
      const dry = hash(k * 8.3) < 0.18, v = 1.35 + hash(k * 2.9) * 0.45
      return dry ? [v * 1.18, v * 1.04, v * 0.66] : [v * (0.9 + hash(k * 9.1) * 0.12), v * (0.98 + hash(k * 3.3) * 0.06), v * (0.82 + hash(k * 6.1) * 0.1)]
    }
    const [x0, z0, x1, z1] = ground.box
    const N = 52000
    for (let i = 0; i < N && out.length < 4200; i++) {
      const x = x0 + hash(i * 3.1 + 1) * (x1 - x0), z = z0 + hash(i * 7.7 + 2) * (z1 - z0)
      const [r, g, bb] = ground.color(x, z)
      const lum = 0.299 * r + 0.587 * g + 0.114 * bb
      const veg = g > r * 1.01 && g > bb * 1.04 && lum < 0.42 && lum > 0.06
      if (!veg) continue
      const d = nearest(x, z)
      if (d < HW + 22 || d > 1500) continue
      const s = 0.75 + hash(i * 1.3) * 0.7
      out.push({ x, y: ground.height(x, z), z, h: (6 + hash(i * 5.3) * 7) * s, w: (3.4 + hash(i * 4.1) * 3) * s, rot: hash(i) * 6.28, col: tint(i), kind: i % 3, trunk: true })
    }
    // scrub and shrubs just beyond the embankment toe, both sides, every ~8 m
    for (let s = Math.ceil(a / 8) * 8; s <= b; s += 8) {
      const c = cl.at(s), hEmb = Math.max(0, c.frl - c.g)
      for (const side of [-1, 1]) {
        const k = s * 1.37 * side + 0.5
        if (hash(k * 4.4) < 0.3) continue
        const q = cl.off(c, side * (HW + 2 * hEmb + 4 + hash(k) * 16)), ss = 0.6 + hash(k * 2.1) * 0.9
        out.push({ x: q.x, y: ground.height(q.x, q.z) - 0.3, z: q.z, h: 1.6 * ss, w: 2.4 * ss, rot: hash(k * 3) * 6.28, col: tint(k), kind: 3, trunk: false })
      }
    }
    // avenue plantation on finished stretches: two rows at the ROW boundary, ~10 m spacing
    const ps = progressSampler(state)
    for (let s = Math.ceil(a / 10) * 10; s <= b; s += 10) {
      const pr = ps(s)
      if (pr.stage < 7 || !pr.furniture) continue
      const c = cl.at(s)
      for (const side of [-1, 1]) {
        const k = s * side
        const q = cl.off(c, side * (HW + 17 + hash(k) * 3))
        const s2 = 0.7 + hash(k * 1.7) * 0.35
        out.push({ x: q.x, y: ground.height(q.x, q.z), z: q.z, h: 7 * s2, w: 3.8 * s2, rot: hash(k * 3) * 6.28, col: tint(k), kind: Math.abs(Math.round(k)) % 3, trunk: true })
      }
    }
    return out
  }, [cl, ground, a, b, state])

  useLayoutEffect(() => {
    const m = new THREE.Object3D(), col = new THREE.Color()
    const counters = [0, 0, 0, 0]
    const T = tref.current
    let ti = 0
    trees.forEach(t => {
      const mesh = refs.current[t.kind]
      if (mesh) {
        const n = counters[t.kind]++
        const lift = t.trunk ? t.h * 0.58 : t.h * 0.45
        m.position.set(t.x, t.y + lift, t.z); m.rotation.set(0, t.rot, 0); m.scale.set(t.w, t.h * (t.trunk ? 0.62 : 0.9), t.w); m.updateMatrix()
        mesh.setMatrixAt(n, m.matrix)
        mesh.setColorAt(n, col.setRGB(t.col[0], t.col[1], t.col[2], THREE.SRGBColorSpace))
      }
      if (T && t.trunk) {
        m.position.set(t.x, t.y - 0.2, t.z); m.rotation.set(0, t.rot, 0); m.scale.set(t.w * 0.38, t.h * 0.52, t.w * 0.38); m.updateMatrix()
        T.setMatrixAt(ti++, m.matrix)
      }
    })
    refs.current.forEach((mesh, k) => { if (mesh) { mesh.count = counters[k]; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; mesh.computeBoundingSphere() } })
    if (T) { T.count = ti; T.instanceMatrix.needsUpdate = true; T.computeBoundingSphere() }
  }, [trees])

  const MAX = 6000
  return (
    <group>
      {crowns.map((g, k) => (
        <instancedMesh key={k} ref={el => { refs.current[k] = el }} args={[g, undefined, MAX]} castShadow receiveShadow>
          <meshStandardMaterial vertexColors map={leaf} alphaTest={0.45} side={THREE.DoubleSide} roughness={0.8} envMapIntensity={0.4} />
        </instancedMesh>
      ))}
      <instancedMesh ref={tref} args={[trunk, undefined, MAX]} castShadow>
        <meshStandardMaterial vertexColors map={bark} roughness={0.95} />
      </instancedMesh>
    </group>
  )
}

/* ------------------------------------------------------------------ grass */

let _blades: THREE.Texture | null = null
/** tuft of grass blades on transparent ground, pale so the instance colour (sampled from the imagery) sets the hue */
function bladeTexture() {
  if (_blades) return _blades
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S
  const x = cv.getContext('2d')!
  let sd = 11
  const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 }
  for (let i = 0; i < 46; i++) {
    const bx = S * (0.15 + r() * 0.7), h = S * (0.45 + r() * 0.52), lean = (r() - 0.5) * S * 0.45, w = 1.6 + r() * 2.6
    const v = Math.floor(170 + r() * 85)
    x.fillStyle = `rgb(${Math.floor(v * (0.85 + r() * 0.2))},${v},${Math.floor(v * 0.62)})`
    x.beginPath(); x.moveTo(bx - w, S); x.quadraticCurveTo(bx + lean * 0.3, S - h * 0.6, bx + lean, S - h); x.quadraticCurveTo(bx + lean * 0.3 + w * 0.5, S - h * 0.6, bx + w, S); x.closePath(); x.fill()
  }
  _blades = new THREE.CanvasTexture(cv); _blades.colorSpace = THREE.SRGBColorSpace; _blades.anisotropy = 4
  return _blades
}

function tuftGeometry() {
  const parts: THREE.BufferGeometry[] = []
  for (let k = 0; k < 3; k++) {
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k * Math.PI) / 3)
    const x = g.toNonIndexed()
    // normals point up so the tuft shades like the ground it grows from
    const n = x.attributes.normal
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
    const c = new Float32Array(n.count * 3), p = x.attributes.position
    for (let i = 0; i < n.count; i++) { const b = 0.7 + 0.5 * p.getY(i); c.set([b, b, b], i * 3) }
    x.setAttribute('color', new THREE.BufferAttribute(c, 3))
    parts.push(x)
  }
  return mergeGeometries(parts, false)!
}

/** Grass tufts on the verges beyond the toe and, once turfed, on the embankment slopes. Colour follows the imagery below. */
export function Grass({ cl, ground, a, b, state, max = 40000 }: { cl: Centreline; ground: Ground; a: number; b: number; state: TwinState | null; max?: number }) {
  const geo = useMemo(() => tuftGeometry(), [])
  const tex = useMemo(() => bladeTexture(), [])
  const ref = useRef<THREE.InstancedMesh>(null)
  const MAX = 90000
  const cap = Math.min(MAX, max)
  const tufts = useMemo(() => {
    const out: { x: number; y: number; z: number; s: number; r: number; c: [number, number, number] }[] = []
    const ps = progressSampler(state)
    const span = b - a, per = Math.min(60, cap / Math.max(1, span))
    let k = 0
    for (let s = a; s < b; s += 1 / per) {
      k++
      const c = cl.at(s), pr = ps(s), hEmb = Math.max(0, c.frl - c.g)
      const side = hash(k * 1.31) < 0.5 ? -1 : 1
      const onSlope = pr.stage >= 7 && pr.drain && hEmb > 0.5 && hash(k * 2.7) < 0.45
      let o: number, y: number, col: [number, number, number]
      if (onSlope) {
        const t = hash(k * 3.9)
        o = HW + 0.4 + t * 2 * hEmb
        y = c.frl - t * hEmb - 0.05
        col = [0.5 + hash(k) * 0.1, 0.62 + hash(k * 4.1) * 0.1, 0.32]
      } else {
        o = HW + 2 * hEmb + 1.2 + Math.pow(hash(k * 5.3), 2.2) * 42
        const q = cl.off(c, side * o)
        y = ground.height(q.x, q.z) - 0.05
        const [r, g, bb] = ground.color(q.x, q.z)
        // lift the imagery colour toward living grass, keep its dryness
        col = [Math.min(1, r * 1.45 + 0.08), Math.min(1.1, g * 1.6 + 0.1), Math.min(0.8, bb * 1.3 + 0.05)]
      }
      const q = cl.off(c, side * o)
      out.push({ x: q.x, y, z: q.z, s: 0.5 + hash(k * 7.7) * 0.7, r: hash(k * 8.1) * 6.28, c: col })
      if (out.length >= cap) break
    }
    return out
  }, [cl, ground, a, b, state, cap])
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const o = new THREE.Object3D(), col = new THREE.Color()
    tufts.forEach((t, i) => {
      o.position.set(t.x, t.y, t.z); o.rotation.set(0, t.r, 0); o.scale.set(t.s * 1.4, t.s * 0.8, t.s * 1.4); o.updateMatrix()
      m.setMatrixAt(i, o.matrix); m.setColorAt(i, col.setRGB(t.c[0], t.c[1], t.c[2], THREE.SRGBColorSpace))
    })
    m.count = tufts.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere()
  }, [tufts])
  return (
    <instancedMesh ref={ref} args={[geo, undefined, MAX]} receiveShadow>
      <meshStandardMaterial vertexColors map={tex} alphaTest={0.5} side={THREE.DoubleSide} roughness={0.95} />
    </instancedMesh>
  )
}

/* ---------------------------------------------------------------- traffic */

interface Veh {
  seg: number; dir: 1 | -1; ch: number; lane: 0 | 1; o: number; v: number; v0: number; kind: VKind; len: number
  col: [number, number, number]; col2: [number, number, number]; alive: boolean; wait: number; laneT: number; amax: number
}

const LANE_O = [3.2, 7.4] // inner (fast, beside the median) and outer (slow) lane centres, metres from the centreline
const LEN: Record<VKind, number> = { hatch: 3.8, sedan: 4.4, suv: 4.5, truck: 7.8, bus: 11.2 }
const MIX: [VKind, number][] = [['hatch', 0.26], ['sedan', 0.2], ['suv', 0.2], ['truck', 0.26], ['bus', 0.08]]
function pickKind(r: number): VKind { for (const [k, w] of MIX) { if (r < w) return k; r -= w } return 'hatch' }

/** a fresh vehicle: its own kind, colour and desired speed, so no two loops look alike */
function spawn(v: Partial<Veh> & { seg: number; dir: 1 | -1; ch: number }): Veh {
  const kind = pickKind(Math.random())
  const heavy = kind === 'truck' || kind === 'bus'
  const pal = PAINTS[kind], pal2 = PAINTS2[kind]
  const v0 = heavy ? (kind === 'bus' ? 15 + Math.random() * 5 : 10.5 + Math.random() * 5) : 19 + Math.random() * 9
  const lane: 0 | 1 = heavy ? 1 : Math.random() < 0.55 ? 0 : 1
  return { lane, o: LANE_O[lane], v: v0 * (0.8 + Math.random() * 0.2), v0, kind, len: LEN[kind], col: pal[Math.floor(Math.random() * pal.length)], col2: pal2[Math.floor(Math.random() * pal2.length)],
    alive: true, wait: 0, laneT: Math.random() * 5, amax: heavy ? 0.8 : 1.7, ...v }
}

/**
 * Vehicles on carriageway that is finished end-to-end (BC laid, furniture complete, structures decked). Left-hand traffic.
 * Each vehicle follows the one ahead with the Intelligent Driver Model, overtakes in the right (inner) lane and keeps left
 * afterwards; at the end of open road it leaves and a different vehicle enters after a random headway.
 */
export function Traffic({ cl, a, b, state, structures, surface }: { cl: Centreline; a: number; b: number; state: TwinState | null; structures: Structure[]; surface: Surface }) {
  const defs = useMemo(() => vehicleDefs(), [])
  const mats = useMemo(() => ({
    paint: new THREE.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.3 }),
    paint2: new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.05 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#0b1116', roughness: 0.04, metalness: 0.3, clearcoat: 1, envMapIntensity: 1.8 }),
    trim: new THREE.MeshStandardMaterial({ color: '#141518', roughness: 0.78 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#c3c8cd', roughness: 0.22, metalness: 0.95, envMapIntensity: 1.4 }),
    lamp: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  } satisfies Record<Part, THREE.Material>), [])
  const refs = useRef<Partial<Record<string, THREE.InstancedMesh | null>>>({})

  const segs = useMemo(() => {
    const ps = progressSampler(state)
    const done = new Map((state?.structures_state ?? []).map(x => [x.id, x.overall]))
    const gaps = structures.filter(s => GAP_KINDS.has(s.kind)).map(s => ({ a: s.ch - Math.max(6, s.length / 2) - 4, b: s.ch + Math.max(6, s.length / 2) + 4, ok: (done.get(s.id) ?? 0) >= 0.999 }))
    const open = (ch: number) => {
      const pr = ps(ch)
      if (pr.stage < 7 || !pr.furniture) return false
      const g = gaps.find(x => ch > x.a && ch < x.b)
      return !g || g.ok
    }
    const out: [number, number][] = []
    let s0: number | null = null
    for (let s = Math.max(cl.ch0, a); s <= Math.min(cl.ch1, b); s += 10) {
      if (open(s)) { if (s0 === null) s0 = s } else if (s0 !== null) { if (s - s0 > 260) out.push([s0, s - 10]); s0 = null }
    }
    if (s0 !== null && Math.min(cl.ch1, b) - s0 > 260) out.push([s0, Math.min(cl.ch1, b)])
    return out
  }, [cl, a, b, state, structures])

  const vehs = useMemo(() => {
    const out: Veh[] = []
    segs.forEach(([x, y], seg) => {
      for (const dir of [1, -1] as const) {
        // random headways (exponential, mean ~70 m per direction) instead of a fixed spacing
        let pos = x + Math.random() * 40
        while (pos < y - 20) {
          out.push(spawn({ seg, dir, ch: dir > 0 ? pos : y - (pos - x) }))
          pos += 25 + -Math.log(1 - Math.random()) * 60
        }
        // spare slots so the stream can thicken and thin over time
        for (let k = 0; k < 4; k++) out.push({ ...spawn({ seg, dir, ch: dir > 0 ? x : y }), alive: false, wait: Math.random() * 12 })
      }
    })
    return out
  }, [segs])

  const dummy = useMemo(() => new THREE.Object3D(), [])
  const col = useMemo(() => new THREE.Color(), [])
  useLayoutEffect(() => {
    for (const key in refs.current) { const m = refs.current[key]; if (m) m.count = 0 }
  }, [vehs])

  useFrame((_, dt0) => {
    const dt = Math.min(dt0, 0.05)
    const counters: Record<VKind, number> = { hatch: 0, sedan: 0, suv: 0, truck: 0, bus: 0 }
    // group by road and direction, sorted by distance travelled, for leader look-ups
    const groups = new Map<number, Veh[]>()
    for (const v of vehs) if (v.alive) { const k = v.seg * 2 + (v.dir > 0 ? 0 : 1); (groups.get(k) ?? groups.set(k, []).get(k)!).push(v) }
    const along = (v: Veh) => v.ch * v.dir
    for (const g of groups.values()) g.sort((p, q) => along(p) - along(q))
    const laneOf = (v: Veh) => (Math.abs(v.o - LANE_O[0]) < Math.abs(v.o - LANE_O[1]) ? 0 : 1)
    const nearest = (g: Veh[], self: Veh, lane: number, ahead: boolean) => {
      let best: Veh | null = null, bd = 1e9
      for (const u of g) {
        if (u === self || (laneOf(u) !== lane && u.lane !== lane)) continue
        const d = (along(u) - along(self)) * (ahead ? 1 : -1)
        if (d > 0 && d < bd) { bd = d; best = u }
      }
      return { u: best, d: bd }
    }

    for (const [, g] of groups) for (const v of g) {
      const lead = nearest(g, v, v.lane, true)
      // Intelligent Driver Model
      const s = lead.u ? lead.d - (lead.u.len + v.len) / 2 : 1e9
      const dv = lead.u ? v.v - lead.u.v : 0
      const sStar = 4 + v.v * 1.3 + (v.v * dv) / (2 * Math.sqrt(v.amax * 2.5))
      let acc = v.amax * (1 - Math.pow(v.v / v.v0, 4) - (lead.u ? Math.pow(Math.max(0, sStar) / Math.max(0.5, s), 2) : 0))
      acc = Math.max(-6, acc)
      v.v = Math.max(0, v.v + acc * dt)
      v.ch += v.dir * v.v * dt
      // lane changes: overtake to the right when held up, return left when the slow lane is clear
      v.laneT += dt
      if (v.laneT > 4 && Math.abs(v.o - LANE_O[v.lane]) < 0.2) {
        const heavy = v.kind === 'truck' || v.kind === 'bus'
        if (v.lane === 1 && lead.u && lead.u.v < v.v0 * 0.85 && s < 70 && (!heavy || Math.random() < 0.01)) {
          const f = nearest(g, v, 0, true), r = nearest(g, v, 0, false)
          if (f.d > 35 && r.d > 30) { v.lane = 0; v.laneT = 0 }
        } else if (v.lane === 0) {
          const f = nearest(g, v, 1, true), r = nearest(g, v, 1, false)
          if (f.d > 70 && r.d > 30 && (heavy || Math.random() < 0.02)) { v.lane = 1; v.laneT = 0 }
        }
      }
      const target = LANE_O[v.lane], before = v.o
      v.o += Math.sign(target - v.o) * Math.min(Math.abs(target - v.o), 1.3 * dt)
      const [x, y] = segs[v.seg]
      if ((v.dir > 0 && v.ch > y) || (v.dir < 0 && v.ch < x)) { v.alive = false; v.wait = 1 + Math.random() * 9 }
      ;(v as any)._yaw = Math.atan2(v.o - before, Math.max(0.01, v.v * dt))
    }
    // dead vehicles re-enter as a new random vehicle once the entry is clear
    for (const v of vehs) {
      if (v.alive) continue
      v.wait -= dt
      if (v.wait > 0) continue
      const [x, y] = segs[v.seg]
      const entry = v.dir > 0 ? x : y
      const g = groups.get(v.seg * 2 + (v.dir > 0 ? 0 : 1)) ?? []
      const fresh = spawn({ seg: v.seg, dir: v.dir, ch: entry })
      if (g.some(u => u.lane === fresh.lane && Math.abs(u.ch - entry) < 45)) { v.wait = 1.5; continue }
      Object.assign(v, fresh)
    }

    for (const v of vehs) {
      if (!v.alive) continue
      const [x, y] = segs[v.seg]
      const c = cl.at(v.ch), q = cl.off(c, -v.dir * v.o)
      const fade = Math.max(0.001, Math.min(1, Math.min(v.ch - x, y - v.ch) / 30))
      const ahead = surface.top(v.ch + v.dir * 4), behind = surface.top(v.ch - v.dir * 4)
      dummy.position.set(q.x, surface.top(v.ch) + 0.02, q.z)
      dummy.rotation.set(-Math.atan2(ahead - behind, 8), Math.atan2(c.hx, c.hz) + (v.dir < 0 ? Math.PI : 0) + ((v as any)._yaw ?? 0), 0, 'YXZ')
      dummy.scale.setScalar(fade)
      dummy.updateMatrix()
      const n = counters[v.kind]++
      for (const part of PARTS) {
        const m = refs.current[v.kind + part]
        if (!m) continue
        m.setMatrixAt(n, dummy.matrix)
        if (part === 'paint' || part === 'paint2') { const cc = part === 'paint' ? v.col : v.col2; m.setColorAt(n, col.setRGB(cc[0], cc[1], cc[2], THREE.SRGBColorSpace)) }
      }
    }
    for (const kind of VKINDS) for (const part of PARTS) {
      const m = refs.current[kind + part]
      if (!m) continue
      m.count = counters[kind]; m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
  })

  return (
    <group>
      {VKINDS.flatMap(kind => PARTS.map(part => {
        const g = defs[kind].parts[part]
        if (!g) return null
        return (
          <instancedMesh key={kind + part} ref={el => { refs.current[kind + part] = el }} args={[g, mats[part], kind === 'bus' ? 80 : 260]}
            castShadow={part === 'paint' || part === 'paint2'} frustumCulled={false} />
        )
      }))}
    </group>
  )
}

/* ------------------------------------------------------------- work zones */

function coneGeometry() {
  const g = new THREE.ConeGeometry(0.17, 0.72, 10).translate(0, 0.4, 0).toNonIndexed()
  const base = new THREE.BoxGeometry(0.4, 0.04, 0.4).translate(0, 0.02, 0).toNonIndexed()
  g.deleteAttribute('uv'); base.deleteAttribute('uv')
  vcolor(g, y => (y > 0.38 && y < 0.52 ? [0.95, 0.95, 0.93] : [0.95, 0.36, 0.06]))
  vcolor(base, () => [0.1, 0.1, 0.1])
  return mergeGeometries([g, base], false)!
}

let _stripe: THREE.Texture | null = null
function stripeTexture() {
  if (_stripe) return _stripe
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64
  const x = cv.getContext('2d')!
  x.fillStyle = '#f2f1ec'; x.fillRect(0, 0, 256, 64)
  x.fillStyle = '#d23a2a'
  for (let i = -2; i < 10; i++) { x.beginPath(); x.moveTo(i * 32, 64); x.lineTo(i * 32 + 16, 64); x.lineTo(i * 32 + 48, 0); x.lineTo(i * 32 + 32, 0); x.closePath(); x.fill() }
  _stripe = new THREE.CanvasTexture(cv); _stripe.colorSpace = THREE.SRGBColorSpace
  return _stripe
}

/** Cones along the formation edge at each active front, striped barricades closing the work area, dust over earthwork. */
export function WorkZones({ cl, crews, a, b, surface }: { cl: Centreline; crews: Crew[]; a: number; b: number; surface: Surface }) {
  const cone = useMemo(() => coneGeometry(), [])
  const cref = useRef<THREE.InstancedMesh>(null)
  const bref = useRef<THREE.InstancedMesh>(null)
  const stripe = useMemo(() => stripeTexture(), [])

  const { cones, bars, dust } = useMemo(() => {
    const cones: THREE.Matrix4[] = [], bars: THREE.Matrix4[] = [], dust: { ch: number; o: number; y: number }[] = []
    const m = new THREE.Object3D()
    for (const c of crews.filter(x => x.ch >= a && x.ch <= b)) {
      if (c.type === 'struct') {
        for (let s = c.ch - 36; s <= c.ch + 36; s += 4) for (const side of [-1, 1]) {
          const p = cl.at(s), q = cl.off(p, side * (HW + 3.5))
          m.position.set(q.x, p.g, q.z); m.rotation.set(0, 0, 0); m.scale.setScalar(1); m.updateMatrix(); cones.push(m.matrix.clone())
        }
        continue
      }
      for (let s = c.ch - 72; s <= c.ch + 72; s += 5) for (const side of [-1, 1]) {
        const p = cl.at(s), q = cl.off(p, side * (HW - 0.7))
        m.position.set(q.x, surface.top(s), q.z); m.rotation.set(0, 0, 0); m.scale.setScalar(1); m.updateMatrix(); cones.push(m.matrix.clone())
      }
      for (const end of [-78, 78]) for (const o of [-7.5, -2.5, 2.5, 7.5]) {
        const s = c.ch + end, p = cl.at(s), q = cl.off(p, o)
        m.position.set(q.x, surface.top(s) + 0.55, q.z); m.rotation.set(0, Math.atan2(p.hx, p.hz) + Math.PI / 2, 0); m.scale.setScalar(1); m.updateMatrix(); bars.push(m.matrix.clone())
      }
      const earthy = c.machines.some(k => ['dumper', 'grader', 'dozer', 'excavator', 'roller'].includes(k))
      if (earthy) for (let i = 0; i < 70; i++) dust.push({ ch: c.ch + (hash(c.ch + i) - 0.5) * 70, o: (hash(c.ch * 2 + i) - 0.5) * 16, y: surface.top(c.ch) })
    }
    return { cones, bars, dust }
  }, [cl, crews, a, b, surface])

  useLayoutEffect(() => {
    if (cref.current) { cones.forEach((mx, i) => cref.current!.setMatrixAt(i, mx)); cref.current.count = cones.length; cref.current.instanceMatrix.needsUpdate = true; cref.current.computeBoundingSphere() }
    if (bref.current) { bars.forEach((mx, i) => bref.current!.setMatrixAt(i, mx)); bref.current.count = bars.length; bref.current.instanceMatrix.needsUpdate = true; bref.current.computeBoundingSphere() }
  }, [cones, bars])

  return (
    <group>
      <instancedMesh ref={cref} args={[cone, undefined, 3000]} castShadow>
        <meshStandardMaterial vertexColors roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={bref} args={[undefined, undefined, 400]} castShadow>
        <boxGeometry args={[4.4, 0.45, 0.08]} />
        <meshStandardMaterial map={stripe} roughness={0.6} />
      </instancedMesh>
      {dust.length > 0 && <Dust cl={cl} seeds={dust} />}
    </group>
  )
}

function Dust({ cl, seeds }: { cl: Centreline; seeds: { ch: number; o: number; y: number }[] }) {
  const N = seeds.length
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3))
    g.setAttribute('age', new THREE.BufferAttribute(new Float32Array(N), 1))
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { map: { value: puffSprite() }, color: { value: new THREE.Color('#c7ad86') } },
      vertexShader: `attribute float age; varying float vA;
        void main(){ vA = age; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = (6.0 + age * 18.0) * 300.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 color; varying float vA;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(color, t.a * 0.22 * (1.0 - vA) * smoothstep(0.0, 0.15, vA)); }`,
    })
    return { geo: g, mat: m }
  }, [N])
  const t = useRef(0)
  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.05)
    const P = geo.attributes.position.array as Float32Array, A = geo.attributes.age.array as Float32Array
    for (let i = 0; i < N; i++) {
      const s = seeds[i], age = ((t.current * 0.18 + hash(i * 3.3)) % 1)
      const c = cl.at(s.ch + age * 6), q = cl.off(c, s.o + age * 4)
      P[i * 3] = q.x; P[i * 3 + 1] = s.y + 0.6 + age * 7; P[i * 3 + 2] = q.z
      A[i] = age
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.age.needsUpdate = true
  })
  return <points geometry={geo} material={mat} frustumCulled={false} />
}

