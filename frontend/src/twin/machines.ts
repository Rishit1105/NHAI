import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Low-poly construction plant built from primitives, merged with vertex colours (one draw call per type). Forward = +Z, metres. */
type Part = { g: THREE.BufferGeometry; c: string; p: [number, number, number]; r?: [number, number, number] }

function colorize(g: THREE.BufferGeometry, hex: string) {
  const c = new THREE.Color(hex)
  const n = g.attributes.position.count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}
function build(parts: Part[]) {
  const gs = parts.map(({ g, c, p, r }) => {
    const x = g.index ? g.toNonIndexed() : g
    if (r) x.rotateX(r[0]).rotateY(r[1]).rotateZ(r[2])
    x.translate(...p)
    x.deleteAttribute('uv')
    return colorize(x, c)
  })
  const m = mergeGeometries(gs, false)!
  m.computeVertexNormals()
  return m
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
const cyl = (r: number, h: number, s = 12) => new THREE.CylinderGeometry(r, r, h, s)
const Z90: [number, number, number] = [0, 0, Math.PI / 2]
const X90: [number, number, number] = [Math.PI / 2, 0, 0]

const Y = '#e3a82b', YD = '#c48d1d', DK = '#2b2d30', GL = '#5d7183', TY = '#1d1f22', ST = '#7b7f84', WH = '#eceae4', OR = '#d9661c', BL = '#2f5f9e'

const wheels = (xs: number, zs: number[], r = 0.55, y = 0.55) =>
  zs.flatMap(z => [{ g: cyl(r, 0.45), c: TY, p: [xs, y, z] as [number, number, number], r: Z90 }, { g: cyl(r, 0.45), c: TY, p: [-xs, y, z] as [number, number, number], r: Z90 }])

export const MACHINES: Record<string, () => THREE.BufferGeometry> = {
  excavator: () => build([
    { g: box(0.7, 0.8, 4.6), c: DK, p: [1.25, 0.4, 0] }, { g: box(0.7, 0.8, 4.6), c: DK, p: [-1.25, 0.4, 0] },
    { g: box(2.6, 1.0, 3.6), c: Y, p: [0, 1.3, -0.3] }, { g: box(1.0, 1.4, 1.2), c: Y, p: [-0.75, 2.4, 0.6] },
    { g: box(0.95, 0.9, 1.1), c: GL, p: [-0.75, 2.45, 0.62] }, { g: box(2.4, 0.9, 1.2), c: YD, p: [0, 1.8, -1.9] },
    { g: box(0.45, 0.5, 4.2), c: Y, p: [0.4, 3.2, 2.4], r: [-0.55, 0, 0] }, { g: box(0.4, 0.45, 3.0), c: Y, p: [0.4, 2.6, 5.1], r: [0.9, 0, 0] },
    { g: box(1.1, 0.8, 0.9), c: DK, p: [0.4, 1.0, 5.9] },
  ]),
  dozer: () => build([
    { g: box(0.7, 0.9, 3.6), c: DK, p: [1.2, 0.45, 0] }, { g: box(0.7, 0.9, 3.6), c: DK, p: [-1.2, 0.45, 0] },
    { g: box(2.2, 1.2, 3.2), c: Y, p: [0, 1.4, -0.2] }, { g: box(1.6, 1.2, 1.4), c: Y, p: [0, 2.6, -0.8] },
    { g: box(1.5, 0.9, 1.3), c: GL, p: [0, 2.65, -0.78] }, { g: box(3.6, 1.2, 0.25), c: YD, p: [0, 0.75, 2.4] },
  ]),
  dumper: () => build([
    ...wheels(1.05, [-2.4, -1.2, 2.2], 0.6, 0.6), { g: box(2.3, 0.4, 6.6), c: DK, p: [0, 1.0, 0] },
    { g: box(2.3, 1.7, 1.8), c: OR, p: [0, 2.0, 2.4] }, { g: box(2.2, 0.8, 0.1), c: GL, p: [0, 2.35, 3.31] },
    { g: box(2.4, 1.5, 4.3), c: '#c2512a', p: [0, 2.0, -0.9] }, { g: box(2.0, 0.5, 4.0), c: '#8c6a48', p: [0, 2.85, -0.9] },
  ]),
  truck: () => build([
    ...wheels(1.0, [-2.2, 2.0], 0.5, 0.5), { g: box(2.2, 0.4, 6.4), c: DK, p: [0, 0.9, 0] },
    { g: box(2.2, 1.7, 1.7), c: BL, p: [0, 1.9, 2.3] }, { g: box(2.1, 0.7, 0.1), c: GL, p: [0, 2.3, 3.16] },
    { g: box(2.3, 0.9, 4.2), c: '#d9a640', p: [0, 1.55, -1.0] },
  ]),
  water_tanker: () => build([
    ...wheels(1.0, [-2.2, 2.0], 0.5, 0.5), { g: box(2.2, 0.4, 6.4), c: DK, p: [0, 0.9, 0] },
    { g: box(2.2, 1.7, 1.7), c: '#2f7a6a', p: [0, 1.9, 2.3] }, { g: cyl(1.0, 4.2, 14), c: '#bfc6cc', p: [0, 2.1, -1.0], r: X90 },
  ]),
  mixer: () => build([
    ...wheels(1.0, [-2.4, -1.3, 2.1], 0.5, 0.5), { g: box(2.2, 0.4, 6.8), c: DK, p: [0, 0.9, 0] },
    { g: box(2.2, 1.7, 1.6), c: WH, p: [0, 1.9, 2.5] }, { g: new THREE.CylinderGeometry(0.75, 1.15, 4.0, 14), c: '#e8e4dc', p: [0, 2.5, -1.1], r: [1.35, 0, 0] },
    { g: cyl(1.17, 0.35, 14), c: '#c8352b', p: [0, 2.4, -0.6], r: [1.35, 0, 0] },
  ]),
  roller: () => build([
    { g: cyl(0.75, 2.1, 16), c: ST, p: [0, 0.75, 1.6], r: Z90 }, { g: box(1.9, 0.9, 1.0), c: Y, p: [0, 1.6, 1.6] },
    { g: box(2.0, 1.2, 2.4), c: Y, p: [0, 1.25, -0.6] }, ...wheels(0.85, [-0.9], 0.6, 0.6),
    { g: box(1.3, 1.1, 1.2), c: GL, p: [0, 2.4, -0.3] }, { g: box(1.5, 0.1, 1.4), c: Y, p: [0, 3.0, -0.3] },
  ]),
  grader: () => build([
    ...wheels(1.0, [-2.6, -1.4, 3.8], 0.6, 0.6), { g: box(0.5, 0.5, 6.2), c: Y, p: [0, 1.55, 1.0] },
    { g: box(2.2, 1.3, 2.4), c: Y, p: [0, 1.5, -2.0] }, { g: box(1.6, 1.2, 1.4), c: GL, p: [0, 2.6, -0.6] },
    { g: box(1.8, 0.1, 1.6), c: Y, p: [0, 3.25, -0.6] }, { g: box(3.6, 0.6, 0.15), c: ST, p: [0, 0.55, 1.2], r: [0, 0.35, 0] },
  ]),
  paver: () => build([
    { g: box(0.6, 0.6, 3.6), c: DK, p: [1.1, 0.3, 0] }, { g: box(0.6, 0.6, 3.6), c: DK, p: [-1.1, 0.3, 0] },
    { g: box(2.8, 1.0, 3.2), c: Y, p: [0, 1.1, 0.2] }, { g: box(3.0, 0.9, 1.6), c: '#6b6d70', p: [0, 1.5, 2.2] },
    { g: box(4.8, 0.45, 1.0), c: YD, p: [0, 0.35, -2.1] }, { g: box(1.2, 0.9, 1.0), c: Y, p: [0.6, 2.0, -0.8] },
    { g: box(2.2, 0.08, 1.8), c: Y, p: [0, 2.8, -0.6] }, { g: cyl(0.05, 1.3), c: DK, p: [1.0, 2.15, -1.3] }, { g: cyl(0.05, 1.3), c: DK, p: [-1.0, 2.15, -1.3] },
  ]),
  crane: () => build([
    ...wheels(1.2, [-2.6, -1.3, 1.3, 2.6], 0.65, 0.65), { g: box(2.6, 0.9, 8.4), c: Y, p: [0, 1.5, 0] },
    { g: box(2.2, 1.6, 3.0), c: Y, p: [0, 2.6, -1.4] }, { g: box(0.8, 1.2, 1.2), c: GL, p: [1.0, 2.5, 3.2] },
    { g: box(0.55, 0.55, 18), c: '#e9b62e', p: [0, 8.6, 4.8], r: [-0.85, 0, 0] }, { g: cyl(0.03, 6), c: DK, p: [0, 13.8, 11.4] },
    { g: box(0.5, 0.4, 0.5), c: OR, p: [0, 10.7, 11.4] },
  ]),
}

/** Hi-vis worker: legs, torso (vest), head + helmet — three instanced parts. */
export const WORKER = {
  legs: () => colorize(new THREE.BoxGeometry(0.38, 0.85, 0.24).translate(0, 0.43, 0), '#2a3f63'),
  torso: () => colorize(new THREE.BoxGeometry(0.48, 0.62, 0.28).translate(0, 1.16, 0), '#f26a1b'),
  head: () => {
    const h = new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.6, 0).toNonIndexed()
    const hat = new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.66, 0).toNonIndexed()
    h.deleteAttribute('uv'); hat.deleteAttribute('uv')
    return mergeGeometries([colorize(h, '#8a5a3c'), colorize(hat, '#ffd21f')])!
  },
}
