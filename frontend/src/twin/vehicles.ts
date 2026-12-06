import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Procedural traffic for an Indian national highway: hatchback, sedan, SUV, two-axle goods truck, bus.
 * Each vehicle is split by material so one InstancedMesh per (kind, material) draws a whole fleet:
 * paint (clear-coated, per-instance colour), paint2 (truck body / bus livery), glass, trim (tyres, bumpers),
 * chrome (rims, grille) and lamp (unlit, vertex-coloured head and tail lights).
 * Local frame: +Z forward, +Y up, origin on the road between the wheels.
 */

export type Part = 'paint' | 'paint2' | 'glass' | 'trim' | 'chrome' | 'lamp'
export const PARTS: Part[] = ['paint', 'paint2', 'glass', 'trim', 'chrome', 'lamp']
export type VKind = 'hatch' | 'sedan' | 'suv' | 'truck' | 'bus'
export const VKINDS: VKind[] = ['hatch', 'sedan', 'suv', 'truck', 'bus']
export interface VDef { len: number; parts: Partial<Record<Part, THREE.BufferGeometry>> }

type P2 = [number, number]

/** side profile (x = forward, y = up) extruded across the width with rounded edges, then turned so x → +Z */
function profile(pts: P2[], width: number, bevel = 0.06, curveSeg = 3) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, width - 2 * bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: curveSeg, curveSegments: 4 })
  g.translate(0, 0, -(width - 2 * bevel) / 2)
  g.rotateY(-Math.PI / 2) // shape x → world +Z
  return clean(g)
}

function box(w: number, h: number, l: number, x: number, y: number, z: number) {
  return clean(new THREE.BoxGeometry(w, h, l).translate(x, y, z))
}

function clean(g: THREE.BufferGeometry) {
  const x = g.index ? g.toNonIndexed() : g
  for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k)
  if (!x.attributes.normal) x.computeVertexNormals()
  return x
}

function lampColor(g: THREE.BufferGeometry, c: [number, number, number]) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set(c, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}

function wheels(r: number, track: number, axles: number[], width = 0.22) {
  const tyre: THREE.BufferGeometry[] = [], rim: THREE.BufferGeometry[] = []
  for (const z of axles) for (const side of [-1, 1]) {
    const x = side * (track / 2)
    tyre.push(clean(new THREE.CylinderGeometry(r, r, width, 18).rotateZ(Math.PI / 2).translate(x, r, z)))
    rim.push(clean(new THREE.CylinderGeometry(r * 0.58, r * 0.58, width + 0.02, 12).rotateZ(Math.PI / 2).translate(x, r, z)))
  }
  return { tyre, rim }
}

function merge(list: (THREE.BufferGeometry | undefined)[]) {
  const l = list.filter(Boolean) as THREE.BufferGeometry[]
  return l.length ? mergeGeometries(l, false)! : undefined
}

/* -------------------------------------------------------------- passenger cars */

function car(o: { L: number; W: number; lower: P2[]; glass: P2[]; roof: P2[]; r: number; axles: [number, number]; pillars: number[]; roofRails?: boolean }): VDef {
  const { W, r } = o
  const body = profile(o.lower, W, 0.08)
  const glass = profile(o.glass, W * 0.86, 0.05)
  const roof = profile(o.roof, W * 0.88, 0.05)
  const pillars = o.pillars.map(z => box(W * 0.875, 0.5, 0.09, 0, (o.glass[0][1] + o.roof[0][1]) / 2 + 0.02, z))
  const { tyre, rim } = wheels(r, W - 0.2, o.axles)
  const front = o.lower.reduce((m, p) => Math.max(m, p[0]), -9), rear = o.lower.reduce((m, p) => Math.min(m, p[0]), 9)
  const bumpers = [box(W * 0.96, 0.16, 0.12, 0, 0.36, front - 0.02), box(W * 0.96, 0.16, 0.12, 0, 0.38, rear + 0.02)]
  const grille = box(W * 0.42, 0.1, 0.04, 0, 0.58, front + 0.02)
  const lamps = [
    ...[-1, 1].map(s => lampColor(box(0.34, 0.1, 0.05, s * (W / 2 - 0.27), 0.66, front + 0.01), [1.25, 1.22, 1.1])),
    ...[-1, 1].map(s => lampColor(box(0.3, 0.1, 0.05, s * (W / 2 - 0.24), 0.74, rear - 0.01), [1.0, 0.06, 0.05])),
  ]
  const rails = o.roofRails ? [-1, 1].map(s => box(0.05, 0.05, 1.5, s * (W * 0.38), o.roof[1][1] + 0.05, (o.roof[1][0] + o.roof[2][0]) / 2)) : []
  return {
    len: o.L,
    parts: {
      paint: merge([body, roof, ...pillars]),
      glass,
      trim: merge([...tyre, ...bumpers, ...rails]),
      chrome: merge([...rim, grille]),
      lamp: merge(lamps),
    },
  }
}

function hatch(): VDef {
  return car({
    L: 3.8, W: 1.68, r: 0.29, axles: [-1.22, 1.2], pillars: [-0.35],
    lower: [[-1.9, 0.3], [1.9, 0.3], [1.93, 0.6], [1.82, 0.76], [0.85, 0.9], [-1.8, 0.96], [-1.93, 0.62]],
    glass: [[0.85, 0.88], [0.05, 1.4], [-1.55, 1.44], [-1.8, 0.94]],
    roof: [[0.12, 1.36], [0.02, 1.45], [-1.5, 1.49], [-1.62, 1.38]],
  })
}
function sedan(): VDef {
  return car({
    L: 4.4, W: 1.74, r: 0.3, axles: [-1.35, 1.32], pillars: [-0.35],
    lower: [[-2.2, 0.3], [2.2, 0.3], [2.23, 0.58], [2.1, 0.76], [1.05, 0.9], [-1.55, 0.95], [-2.15, 0.92], [-2.23, 0.6]],
    glass: [[1.05, 0.88], [0.22, 1.4], [-0.9, 1.43], [-1.6, 0.93]],
    roof: [[0.28, 1.36], [0.18, 1.45], [-0.88, 1.47], [-1.02, 1.38]],
  })
}
function suv(): VDef {
  return car({
    L: 4.5, W: 1.84, r: 0.36, axles: [-1.4, 1.38], pillars: [-0.25, -1.3], roofRails: true,
    lower: [[-2.25, 0.4], [2.25, 0.4], [2.28, 0.72], [2.2, 0.98], [1.25, 1.1], [-2.2, 1.12], [-2.28, 0.74]],
    glass: [[1.25, 1.08], [0.55, 1.7], [-2.08, 1.72], [-2.2, 1.1]],
    roof: [[0.6, 1.66], [0.5, 1.76], [-2.05, 1.78], [-2.16, 1.66]],
  })
}

/* ------------------------------------------------------------- goods truck, bus */

/** two-axle goods truck (the 16 t class that dominates NH freight): rounded cab, timber-sided load body */
function truck(): VDef {
  const W = 2.4
  const cab = profile([[2.4, 0.75], [4.0, 0.75], [4.08, 1.6], [3.95, 2.2], [3.55, 2.75], [2.4, 2.8]].map(([x, y]) => [x - 1.6, y] as P2), W, 0.1)
  const glass = profile([[3.6, 1.95], [3.95, 2.0], [3.62, 2.6], [3.4, 2.62]].map(([x, y]) => [x - 1.6, y] as P2), W * 0.96, 0.03)
  const sideWin = [-1, 1].map(s => box(0.04, 0.5, 0.7, s * (W / 2 + 0.005), 2.25, 1.55))
  // load body: floor, three sides and a tailgate, slightly taller than the cab roof line at the front (the "crown")
  const bx = W + 0.04, z0 = -4.1, z1 = 0.7, zc = (z0 + z1) / 2, L = z1 - z0
  const body = merge([
    box(bx, 0.12, L, 0, 1.25, zc),
    box(0.08, 1.15, L, -bx / 2, 1.85, zc), box(0.08, 1.15, L, bx / 2, 1.85, zc),
    box(bx, 1.15, 0.08, 0, 1.85, z0), box(bx, 1.6, 0.1, 0, 2.08, z1),
    // timber rails
    ...[1.5, 1.9, 2.3].flatMap(y => [box(0.03, 0.08, L, -bx / 2 - 0.04, y, zc), box(0.03, 0.08, L, bx / 2 + 0.04, y, zc)]),
  ])
  const chassis = box(1.1, 0.25, 7.6, 0, 0.82, -0.9)
  const { tyre, rim } = wheels(0.5, 1.95, [-2.9, 1.65], 0.3)
  // dual rear wheels
  const rear2 = wheels(0.5, 1.45, [-2.9], 0.26)
  const bumper = box(W * 0.98, 0.3, 0.14, 0, 0.75, 2.46)
  const tank = clean(new THREE.CylinderGeometry(0.28, 0.28, 0.9, 12).rotateX(Math.PI / 2).translate(-0.95, 0.75, 0.2))
  const lamps = [
    ...[-1, 1].map(s => lampColor(box(0.3, 0.2, 0.05, s * 0.85, 1.05, 2.5), [1.25, 1.22, 1.1])),
    ...[-1, 1].map(s => lampColor(box(0.18, 0.18, 0.05, s * 1.0, 0.95, z0 - 0.06), [1.0, 0.06, 0.05])),
  ]
  return {
    len: 7.8,
    parts: {
      paint: cab,
      paint2: body,
      glass: merge([glass, ...sideWin]),
      trim: merge([chassis, ...tyre, ...rear2.tyre, bumper, tank]),
      chrome: merge([...rim, ...rear2.rim, box(1.1, 0.35, 0.04, 0, 1.3, 2.47)]),
      lamp: merge(lamps),
    },
  }
}

/** state-transport style bus: long box with a window band and a livery stripe */
function bus(): VDef {
  const W = 2.5, L = 11.2, z0 = -L / 2, z1 = L / 2
  const shell = profile([[z0, 0.45], [z1, 0.45], [z1 + 0.05, 1.2], [z1 - 0.15, 3.05], [z0 + 0.15, 3.1], [z0, 1.2]], W, 0.12)
  const band = [-1, 1].map(s => box(0.03, 0.95, L - 2.2, s * (W / 2 + 0.005), 2.25, -0.4))
  const wind = box(W - 0.3, 1.15, 0.05, 0, 2.2, z1 + 0.04)
  const stripe = [-1, 1].map(s => box(0.035, 0.22, L - 0.4, s * (W / 2 + 0.008), 1.35, 0))
  const { tyre, rim } = wheels(0.52, 2.05, [-3.4, 3.6], 0.3)
  const lamps = [
    ...[-1, 1].map(s => lampColor(box(0.3, 0.18, 0.05, s * 0.95, 0.85, z1 + 0.06), [1.25, 1.22, 1.1])),
    ...[-1, 1].map(s => lampColor(box(0.2, 0.3, 0.05, s * 1.05, 1.0, z0 - 0.06), [1.0, 0.06, 0.05])),
  ]
  return {
    len: L,
    parts: {
      paint: shell,
      paint2: merge(stripe),
      glass: merge([...band, wind]),
      trim: merge([...tyre, box(W * 0.98, 0.3, 0.12, 0, 0.55, z1 + 0.05), box(W * 0.98, 0.3, 0.12, 0, 0.55, z0 - 0.05)]),
      chrome: merge(rim),
      lamp: merge(lamps),
    },
  }
}

let _defs: Record<VKind, VDef> | null = null
export function vehicleDefs() {
  if (!_defs) _defs = { hatch: hatch(), sedan: sedan(), suv: suv(), truck: truck(), bus: bus() }
  return _defs
}

/** body colours by kind, weighted toward what Indian roads actually show: white and silver dominate */
export const PAINTS: Record<VKind, [number, number, number][]> = {
  hatch: [[0.93, 0.93, 0.92], [0.93, 0.93, 0.92], [0.93, 0.93, 0.92], [0.66, 0.68, 0.7], [0.45, 0.47, 0.5], [0.62, 0.07, 0.06], [0.1, 0.22, 0.52], [0.86, 0.5, 0.12], [0.08, 0.08, 0.09]],
  sedan: [[0.93, 0.93, 0.92], [0.93, 0.93, 0.92], [0.66, 0.68, 0.7], [0.36, 0.37, 0.4], [0.08, 0.08, 0.09], [0.45, 0.06, 0.07], [0.18, 0.2, 0.3]],
  suv: [[0.93, 0.93, 0.92], [0.93, 0.93, 0.92], [0.08, 0.08, 0.09], [0.36, 0.37, 0.4], [0.55, 0.52, 0.45], [0.42, 0.06, 0.06]],
  truck: [[0.92, 0.48, 0.1], [0.95, 0.75, 0.15], [0.12, 0.32, 0.62], [0.9, 0.9, 0.86], [0.2, 0.45, 0.25]],
  bus: [[0.82, 0.18, 0.12], [0.92, 0.9, 0.85], [0.15, 0.35, 0.65], [0.95, 0.68, 0.12]],
}
export const PAINTS2: Record<VKind, [number, number, number][]> = {
  hatch: [[1, 1, 1]], sedan: [[1, 1, 1]], suv: [[1, 1, 1]],
  // load bodies: painted timber, often a contrasting colour to the cab
  truck: [[0.55, 0.3, 0.12], [0.16, 0.38, 0.6], [0.7, 0.16, 0.1], [0.24, 0.48, 0.22], [0.85, 0.62, 0.15]],
  bus: [[0.95, 0.75, 0.15], [0.1, 0.12, 0.18], [0.85, 0.2, 0.12]],
}
