import type { Geometry } from '@/lib/api'

/** Local equirectangular frame (metres) around a corridor origin. x = east, z = south (three.js), y = up. */
export class Frame {
  lon0: number; lat0: number; kx: number; kz: number; base: number
  constructor(origin: [number, number], base: number) {
    this.lon0 = origin[0]; this.lat0 = origin[1]; this.base = base
    const phi = (this.lat0 * Math.PI) / 180
    this.kx = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi)
    this.kz = 111132.92 - 559.82 * Math.cos(2 * phi)
  }
  x(lon: number) { return (lon - this.lon0) * this.kx }
  z(lat: number) { return -(lat - this.lat0) * this.kz }
  lon(x: number) { return this.lon0 + x / this.kx }
  lat(z: number) { return this.lat0 - z / this.kz }
}

export interface CL { ch: number; x: number; z: number; frl: number; g: number; hx: number; hz: number }

/** Centreline sampler built from the densified geometry. */
export class Centreline {
  pts: CL[]; ch0: number; ch1: number; step: number; frame: Frame
  constructor(geo: Geometry) {
    const p = geo.points
    const base = Math.min(...p.map(q => q[4]))
    this.frame = new Frame(geo.origin, base - 2)
    this.pts = p.map(q => ({ ch: q[0], x: this.frame.x(q[1]), z: this.frame.z(q[2]), frl: q[3] - this.frame.base, g: q[4] - this.frame.base, hx: 0, hz: 0 }))
    const n = this.pts.length
    for (let i = 0; i < n; i++) {
      const a = this.pts[Math.max(0, i - 2)], b = this.pts[Math.min(n - 1, i + 2)]
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1
      this.pts[i].hx = dx / L; this.pts[i].hz = dz / L
    }
    this.ch0 = this.pts[0].ch; this.ch1 = this.pts[n - 1].ch
    this.step = n > 1 ? this.pts[1].ch - this.pts[0].ch : 20
  }
  at(ch: number): CL {
    const c = Math.min(this.ch1, Math.max(this.ch0, ch))
    const f = (c - this.ch0) / this.step
    const i = Math.min(this.pts.length - 2, Math.floor(f))
    const t = f - i
    const a = this.pts[i], b = this.pts[i + 1]
    const hx = a.hx + (b.hx - a.hx) * t, hz = a.hz + (b.hz - a.hz) * t, L = Math.hypot(hx, hz) || 1
    return { ch: c, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, frl: a.frl + (b.frl - a.frl) * t, g: a.g + (b.g - a.g) * t, hx: hx / L, hz: hz / L }
  }
  /** point at chainage with lateral offset (positive = right/RHS when facing increasing chainage) */
  off(c: CL, o: number) { return { x: c.x - c.hz * o, z: c.z + c.hx * o } }
  /** chainage of the alignment point nearest to world (x, z); `near` limits the search to ±3 km of a known chainage */
  nearest(x: number, z: number, near?: number) {
    const i0 = near === undefined ? 0 : Math.max(0, Math.floor((near - 3000 - this.ch0) / this.step))
    const i1 = near === undefined ? this.pts.length - 1 : Math.min(this.pts.length - 1, Math.ceil((near + 3000 - this.ch0) / this.step))
    let best = 1e18, bi = i0
    for (let i = i0; i <= i1; i++) { const p = this.pts[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bi = i } }
    const p = this.pts[bi]
    // refine along the local heading
    const t = (x - p.x) * p.hx + (z - p.z) * p.hz
    return Math.min(this.ch1, Math.max(this.ch0, p.ch + t))
  }
  window(a: number, b: number) {
    const i0 = Math.max(0, Math.floor((a - this.ch0) / this.step)), i1 = Math.min(this.pts.length - 1, Math.ceil((b - this.ch0) / this.step))
    return this.pts.slice(i0, i1 + 1)
  }
}

/* ----------------------------------------------------------------- web-mercator tiles */
export function lon2tile(lon: number, z: number) { return ((lon + 180) / 360) * 2 ** z }
export function lat2tile(lat: number, z: number) {
  const r = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z
}
export function tile2lon(x: number, z: number) { return (x / 2 ** z) * 360 - 180 }
export function tile2lat(y: number, z: number) {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
}

const imgCache = new Map<string, Promise<HTMLImageElement | null>>()
export function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise(res => {
      const im = new Image()
      im.crossOrigin = 'anonymous'
      im.onload = () => res(im)
      im.onerror = () => res(null)
      im.src = url
    }))
  }
  return imgCache.get(url)!
}

export interface Mosaic { canvas: HTMLCanvasElement; z: number; x0: number; y0: number; nx: number; ny: number; missing: number }

/** a plain field pattern for an imagery tile that could not be loaded (offline, not cached): ground, not a white hole */
function fieldTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, seed: number) {
  let r = seed * 9301 + 49297
  const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280 }
  const base = ['#7f8657', '#8b8a5c', '#76804f', '#94906a', '#6f7a4c']
  ctx.fillStyle = '#80865a'; ctx.fillRect(ox, oy, 256, 256)
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = base[Math.floor(rnd() * base.length)]
    ctx.globalAlpha = 0.55 + rnd() * 0.35
    ctx.fillRect(ox + rnd() * 220, oy + rnd() * 220, 30 + rnd() * 90, 24 + rnd() * 80)
  }
  ctx.globalAlpha = 1
}

/** Stitch tiles covering a lon/lat bbox into one canvas. */
export async function mosaic(layer: 'imagery' | 'terrain', bbox: [number, number, number, number], z: number): Promise<Mosaic> {
  const [w, s, e, n] = bbox
  const x0 = Math.floor(lon2tile(w, z)), x1 = Math.floor(lon2tile(e, z))
  const y0 = Math.floor(lat2tile(n, z)), y1 = Math.floor(lat2tile(s, z))
  const nx = x1 - x0 + 1, ny = y1 - y0 + 1
  const canvas = document.createElement('canvas')
  canvas.width = nx * 256; canvas.height = ny * 256
  const ctx = canvas.getContext('2d', { willReadFrequently: layer === 'terrain' })!
  let missing = 0
  const jobs: Promise<void>[] = []
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    jobs.push(loadImage(`/api/tiles/${layer}/${z}/${x}/${y}`).then(im => {
      if (im) ctx.drawImage(im, (x - x0) * 256, (y - y0) * 256)
      else { missing++; if (layer === 'imagery') fieldTile(ctx, (x - x0) * 256, (y - y0) * 256, x * 31 + y) }
    }))
  }
  await Promise.all(jobs)
  return { canvas, z, x0, y0, nx, ny, missing }
}

/** Terrarium-decoded elevation sampler over a terrain mosaic. */
export function heightSampler(m: Mosaic) {
  const { width, height } = m.canvas
  const d = m.canvas.getContext('2d')!.getImageData(0, 0, width, height).data
  const H = new Float32Array(width * height)
  // a tile that did not load is transparent: mark it unknown rather than decoding it as -32 km
  for (let i = 0; i < width * height; i++) H[i] = d[i * 4 + 3] === 0 ? NaN : d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768
  /** returns NaN where no elevation was loaded; the caller falls back to the road's own ground level */
  return (lon: number, lat: number) => {
    const px = (lon2tile(lon, m.z) - m.x0) * 256 - 0.5, py = (lat2tile(lat, m.z) - m.y0) * 256 - 0.5
    const x = Math.max(0, Math.min(width - 2, Math.floor(px))), y = Math.max(0, Math.min(height - 2, Math.floor(py)))
    const tx = Math.min(1, Math.max(0, px - x)), ty = Math.min(1, Math.max(0, py - y))
    const a = H[y * width + x], b = H[y * width + x + 1], c = H[(y + 1) * width + x], e = H[(y + 1) * width + x + 1]
    return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + e * tx * ty
  }
}
