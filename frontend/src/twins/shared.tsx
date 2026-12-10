import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import type { Geometry } from '@/lib/api'
import { useUi } from '@/lib/ui'

/** one fetch, cleared when its address changes */
export function useJson<T>(url: string | null) {
  const [r, set] = useState<{ url: string | null; data?: T; error?: boolean }>({ url: null })
  useEffect(() => {
    if (!url) return
    const c = new AbortController()
    fetch(url, { signal: c.signal }).then(x => { if (!x.ok) throw new Error(String(x.status)); return x.json() })
      .then(data => set({ url, data })).catch(e => { if (e.name !== 'AbortError') set({ url, error: true }) })
    return () => c.abort()
  }, [url])
  return r.url === url ? r : { url }
}

/** steps back on a narrow stage so the model stays inside it */
function Fit({ cam, target }: { cam: [number, number, number]; target: [number, number, number] }) {
  const camera = useThree(s => s.camera), aspect = useThree(s => s.size.width / Math.max(1, s.size.height))
  const key = `${cam}|${target}|${aspect.toFixed(1)}`
  useLayoutEffect(() => {
    const k = Math.max(1, 1.25 / aspect), t = new THREE.Vector3(...target)
    camera.position.set(...cam).sub(t).multiplyScalar(k).add(t); camera.lookAt(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, camera])
  return null
}

/** the 3-D stage: a model standing on a drawing sheet */
export function Stage({ children, cam, target = [0, 0, 0], far = 4000, shadow, label }: { children: React.ReactNode; cam: [number, number, number]; target?: [number, number, number]; far?: number; shadow?: number; label: string }) {
  const dark = useUi(s => s.theme === 'dark')
  const bg = dark ? '#13181b' : '#f3f5f8'
  return (
    <div className="absolute inset-0" role="img" aria-label={label}>
      <Canvas shadows dpr={[1, 1.5]} camera={{ position: cam, fov: 36, near: 0.5, far }} gl={{ preserveDrawingBuffer: true }}>
        <color attach="background" args={[bg]} />
        <hemisphereLight args={['#ffffff', '#b9b09c', dark ? 0.9 : 1.5]} />
        <directionalLight position={[60, 110, 45]} intensity={dark ? 1.7 : 2.3} color="#fff3dd" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-160} shadow-camera-right={160} shadow-camera-top={160} shadow-camera-bottom={-160} shadow-camera-far={400} shadow-normalBias={0.3} />
        <Fit cam={cam} target={target} />
        {children}
        {shadow && <ContactShadows position={[0, -0.02, 0]} scale={shadow} opacity={0.3} blur={2.4} far={40} resolution={512} />}
        <OrbitControls makeDefault target={target} enableDamping maxPolarAngle={Math.PI / 2.06} />
      </Canvas>
    </div>
  )
}

/** a text label that always faces the camera; drawn on a canvas, so it needs no web font or extra React root */
export function Label({ text, position, scale = 1 }: { text: string; position: [number, number, number]; scale?: number }) {
  const t = useMemo(() => {
    const c = document.createElement('canvas'), x = c.getContext('2d')!
    const font = '600 44px "Public Sans", sans-serif'
    x.font = font; c.width = Math.ceil(x.measureText(text).width) + 40; c.height = 72
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); x.strokeStyle = '#c9d2de'; x.lineWidth = 3; x.strokeRect(1.5, 1.5, c.width - 3, c.height - 3)
    x.font = font; x.fillStyle = '#0f1d33'; x.textBaseline = 'middle'; x.fillText(text, 20, 38)
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace
    return { tex, r: c.width / c.height }
  }, [text])
  useEffect(() => () => t.tex.dispose(), [t])
  return <sprite position={position} center={new THREE.Vector2(0, 0.5)} scale={[0.72 * scale * t.r, 0.72 * scale, 1]} renderOrder={9}><spriteMaterial map={t.tex} depthTest={false} toneMapped={false} /></sprite>
}

export interface RibbonPt { ch: number; x: number; y: number; z: number; nx: number; nz: number; frl: number; ground: number }
/** the whole corridor scaled to fit the stage: 200 units on its long side, heights exaggerated */
export function useRibbon(g: Geometry | undefined, size = 200) {
  return useMemo(() => {
    if (!g) return null
    const k = Math.cos((g.origin[1] * Math.PI) / 180)
    const p = g.points.map(q => ({ ch: q[0], x: (q[1] - g.origin[0]) * k, z: -(q[2] - g.origin[1]), frl: q[3], ground: q[4] }))
    // turn the corridor so its longest direction runs across the screen
    const mean = (f: (q: typeof p[number]) => number) => p.reduce((a, q) => a + f(q), 0) / p.length
    const mx = mean(q => q.x), mz = mean(q => q.z)
    const th = 0.5 * Math.atan2(2 * mean(q => (q.x - mx) * (q.z - mz)), mean(q => (q.x - mx) ** 2) - mean(q => (q.z - mz) ** 2)), co = Math.cos(th), si = Math.sin(th)
    const r = p.map(q => ({ x: (q.x - mx) * co + (q.z - mz) * si, z: -(q.x - mx) * si + (q.z - mz) * co }))
    const lim = (v: number[]) => v.reduce((a, n) => [Math.min(a[0], n), Math.max(a[1], n)], [Infinity, -Infinity])
    const [x0, x1] = lim(r.map(q => q.x)), [z0, z1] = lim(r.map(q => q.z)), [h0, h1] = lim(p.map(q => q.frl))
    const s = size / Math.max(x1 - x0, z1 - z0), hk = 12 / Math.max(8, h1 - h0)
    const pts: RibbonPt[] = p.map((q, i) => ({ ch: q.ch, x: (r[i].x - (x0 + x1) / 2) * s, z: (r[i].z - (z0 + z1) / 2) * s, y: 1 + (q.frl - h0) * hk, nx: 0, nz: 1, frl: q.frl, ground: q.ground }))
    pts.forEach((q, i) => { const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1; q.nx = -(b.z - a.z) / L; q.nz = (b.x - a.x) / L })
    const ch0 = pts[0].ch, ch1 = pts[pts.length - 1].ch
    const at = (ch: number) => pts[Math.max(0, Math.min(pts.length - 1, Math.round(((ch - ch0) / (ch1 - ch0)) * (pts.length - 1))))]
    return { pts, at, ch0, ch1 }
  }, [g, size])
}
export type Ribbon = NonNullable<ReturnType<typeof useRibbon>>

/** a coloured band along the corridor, standing on a thin wall */
export function Band({ rb, width = 2.4, color, colorKey, lift = 0, wall = true, onPick }: { rb: Ribbon; width?: number; color: (ch: number) => string; colorKey: string; lift?: number; wall?: boolean; onPick?: (ch: number) => void }) {
  const geo = useMemo(() => {
    const step = Math.max(1, Math.floor(rb.pts.length / 2400)), P: number[] = [], C: number[] = [], W: number[] = []
    const c = new THREE.Color()
    for (let i = 0; i + step < rb.pts.length; i += step) {
      const a = rb.pts[i], b = rb.pts[i + step], w = width / 2
      const v = (p: RibbonPt, s: number) => [p.x + p.nx * w * s, p.y + lift, p.z + p.nz * w * s]
      P.push(...v(a, -1), ...v(b, -1), ...v(a, 1), ...v(a, 1), ...v(b, -1), ...v(b, 1))
      c.set(color((a.ch + b.ch) / 2)); for (let k = 0; k < 6; k++) C.push(c.r, c.g, c.b)
      if (wall) W.push(a.x, 0, a.z, b.x, 0, b.z, a.x, a.y, a.z, a.x, a.y, a.z, b.x, 0, b.z, b.x, b.y, b.z)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals()
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(W, 3))
    return { g, h }
    // colorKey stands for the colour function
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rb, width, lift, wall, colorKey])
  useEffect(() => () => { geo.g.dispose(); geo.h.dispose() }, [geo])
  return (
    <group>
      <mesh geometry={geo.g} onClick={e => { e.stopPropagation(); if (!onPick) return; let best = 1e9, ch = rb.ch0; for (const p of rb.pts) { const d = (p.x - e.point.x) ** 2 + (p.z - e.point.z) ** 2; if (d < best) { best = d; ch = p.ch } } onPick(ch) }}
        onPointerOver={() => { if (onPick) document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = '' }}>
        <meshBasicMaterial vertexColors side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {wall && <mesh geometry={geo.h}><meshBasicMaterial color="#8d8775" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} /></mesh>}
    </group>
  )
}

export function Sheet({ size = 260 }: { size?: number }) {
  const dark = useUi(s => s.theme === 'dark')
  return <>
    <gridHelper key={String(dark)} args={dark ? [size, 26, '#3a4449', '#262e32'] : [size, 26, '#c9d2de', '#cfcabb']} position={[0, -0.05, 0]} />
  </>
}

export function Pin({ p, color, on, onClick }: { p: RibbonPt; color: string; on?: boolean; onClick?: () => void }) {
  return (
    <group position={[p.x, p.y, p.z]} onClick={e => { e.stopPropagation(); onClick?.() }} onPointerOver={() => { document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = '' }}>
      <mesh position={[0, on ? 7 : 2.5, 0]}><cylinderGeometry args={[0.12, 0.12, on ? 14 : 5, 6]} /><meshBasicMaterial color={color} /></mesh>
      <mesh position={[0, on ? 14.5 : 5.4, 0]}><sphereGeometry args={[on ? 1.9 : 0.9, 18, 14]} /><meshBasicMaterial color={color} /></mesh>
    </group>
  )
}

export interface Panels { scene: React.ReactNode; side: React.ReactNode; bar?: React.ReactNode }
/** stage on the left, sheet on the right, controls on a plate along the bottom */
export function Frame({ scene, side, bar }: Panels) {
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="relative min-h-[440px] flex-1 overflow-hidden">
        {scene}
        {bar && <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-3"><div className="plate pointer-events-auto w-full max-w-[720px] px-4 py-3">{bar}</div></div>}
      </div>
      <aside className="w-full shrink-0 overflow-y-auto border-t border-rule bg-sheet pb-16 lg:w-[360px] lg:border-l lg:border-t-0">{side}</aside>
    </div>
  )
}
export function Fact({ k, children, tone }: { k: string; children: React.ReactNode; tone?: 'bad' | 'ok' }) {
  return <div className="flex items-baseline justify-between gap-4 border-b border-rule py-2 text-[13px]"><dt className="text-ink-3">{k}</dt><dd className={`num text-right font-semibold ${tone === 'bad' ? 'text-crit' : tone === 'ok' ? 'text-ok' : 'text-ink'}`}>{children}</dd></div>
}
export function Basis({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 border-t border-rule pt-3 text-[12px] leading-relaxed text-ink-3">{children}</p>
}
