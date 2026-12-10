import { useEffect, useMemo, useState } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { Centreline, heightSampler, lat2tile, lon2tile, mosaic } from './geo'
import { withGroundDetail } from './textures'

/** Samples of the finished terrain: height of the mesh, and the satellite colour (0–1 rgb) at a local point. */
export interface Ground { height: (x: number, z: number) => number; color: (x: number, z: number) => [number, number, number]; box: [number, number, number, number] }

interface Props {
  cl: Centreline
  /** local-metre bbox [x0, z0, x1, z1] */
  box: [number, number, number, number]
  zImg: number
  zDem: number
  seg: number
  /** carve cuts / seat the road formation into the terrain */
  carve?: { a: number; b: number } | null
  drop?: number
  /** region covered by a finer terrain: sink this mesh well below it so it never shows through */
  hole?: [number, number, number, number]
  onReady?: (g: Ground) => void
  detail?: boolean
}

export function Terrain({ cl, box, zImg, zDem, seg, carve, drop = 0, hole, onReady, detail = false }: Props) {
  const gl = useThree(s => s.gl)
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })
    return detail ? withGroundDetail(m) : m
  }, [detail])
  const [mesh, setMesh] = useState<{ geo: THREE.BufferGeometry; tex: THREE.Texture } | null>(null)
  const key = box.map(v => Math.round(v)).join(',') + `|${zImg}|${zDem}|${seg}|${carve ? carve.a + '-' + carve.b : ''}`

  useEffect(() => {
    let dead = false
    const f = cl.frame
    const [x0, z0, x1, z1] = box
    const bbox: [number, number, number, number] = [f.lon(x0), f.lat(z1), f.lon(x1), f.lat(z0)]
    ;(async () => {
      const [dem, img] = await Promise.all([mosaic('terrain', bbox, zDem), mosaic('imagery', bbox, zImg)])
      if (dead) return
      const H = heightSampler(dem)
      const W = x1 - x0, D = z1 - z0
      const nx = seg, nz = Math.max(8, Math.round((seg * D) / W))
      const pos = new Float32Array((nx + 1) * (nz + 1) * 3)
      const uv = new Float32Array((nx + 1) * (nz + 1) * 2)
      const pts = carve ? cl.window(carve.a, carve.b) : []
      // where elevation tiles are missing, use the existing ground level of the nearest stretch of road
      const mid = cl.nearest((x0 + x1) / 2, (z0 + z1) / 2)
      const near = cl.window(mid - 3000, mid + 3000)
      const flat = near.length ? near.reduce((a, p) => a + p.g, 0) / near.length - 0.3 : 0
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const k = j * (nx + 1) + i
        const x = x0 + (W * i) / nx, z = z0 + (D * j) / nz
        const lon = f.lon(x), lat = f.lat(z)
        const raw = H(lon, lat)
        let h = (Number.isFinite(raw) ? raw - f.base : flat) - drop
        if (hole) {
          const m = Math.max(W / nx, D / nz) * 1.05
          if (x > hole[0] + m && x < hole[2] - m && z > hole[1] + m && z < hole[3] - m) h -= 120
        }
        if (pts.length > 1) {
          // nearest point on centreline polyline
          let best = 1e9, bf = 0, bg = 0
          for (let s = 0; s < pts.length - 1; s++) {
            const a = pts[s], b = pts[s + 1]
            const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1
            const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2))
            const px = a.x + dx * t - x, pz = a.z + dz * t - z, d2 = px * px + pz * pz
            if (d2 < best) { best = d2; bf = a.frl + (b.frl - a.frl) * t; bg = a.g + (b.g - a.g) * t }
          }
          const d = Math.sqrt(best)
          // grid cells are coarser than the formation, so keep the whole cell that touches it below formation level
          const cell = Math.max(W / nx, D / nz) * 1.1
          if (d < 90 + cell) {
            if (bf < bg + 0.5) {
              // cutting: formation + side drain, then 1:1 back-slope to natural ground
              const lvl = d < 14 + cell ? bf - 0.8 : bf - 0.8 + (d - 14 - cell) * 1.0
              h = Math.min(h, lvl)
            } else if (d < 13 + cell) {
              h = Math.min(h, bf - 1.2)
            }
          }
        }
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z
        uv[k * 2] = (lon2tile(lon, img.z) - img.x0) / img.nx
        uv[k * 2 + 1] = 1 - (lat2tile(lat, img.z) - img.y0) / img.ny
      }
      const idx: number[] = []
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1
        idx.push(a, c, b, b, c, d)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      geo.setIndex(idx)
      geo.computeVertexNormals()
      const tex = new THREE.CanvasTexture(img.canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = gl.capabilities.getMaxAnisotropy()
      tex.generateMipmaps = true
      tex.minFilter = THREE.LinearMipmapLinearFilter
      setMesh(prev => { prev?.geo.dispose(); prev?.tex.dispose(); return { geo, tex } })
      const ictx = img.canvas.getContext('2d')!
      const px = ictx.getImageData(0, 0, img.canvas.width, img.canvas.height).data
      const cw = img.canvas.width, ch = img.canvas.height
      onReady?.({
        box,
        height: (x, z) => {
          const fi = Math.max(0, Math.min(nx - 1e-6, ((x - x0) / W) * nx)), fj = Math.max(0, Math.min(nz - 1e-6, ((z - z0) / D) * nz))
          const i = Math.floor(fi), j = Math.floor(fj), tx = fi - i, tz = fj - j
          const y = (ii: number, jj: number) => pos[(jj * (nx + 1) + ii) * 3 + 1]
          return y(i, j) * (1 - tx) * (1 - tz) + y(i + 1, j) * tx * (1 - tz) + y(i, j + 1) * (1 - tx) * tz + y(i + 1, j + 1) * tx * tz
        },
        color: (x, z) => {
          const u = Math.floor((lon2tile(f.lon(x), img.z) - img.x0) * 256), v = Math.floor((lat2tile(f.lat(z), img.z) - img.y0) * 256)
          const k = (Math.max(0, Math.min(ch - 1, v)) * cw + Math.max(0, Math.min(cw - 1, u))) * 4
          return [px[k] / 255, px[k + 1] / 255, px[k + 2] / 255]
        },
      })
    })()
    return () => { dead = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, cl])

  useEffect(() => { if (mesh) { mat.map = mesh.tex; mat.needsUpdate = true } }, [mesh, mat])
  if (!mesh) return null
  return (
    <mesh geometry={mesh.geo} receiveShadow material={mat} />
  )
}
