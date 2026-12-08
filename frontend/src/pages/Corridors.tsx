import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Maximize2 } from 'lucide-react'
import { useStore } from '@/lib/store'
import { pct, int, fmtCh } from '@/lib/fmt'
import { H1 } from '@/components/Common'

/** Web Mercator, 0 to 1 across the world */
const mx = (lon: number) => (lon + 180) / 360
const my = (lat: number) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2
type Pt = [number, number]
const fit = (pts: Pt[], w: number, h: number, pad: number) => {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  // world pixels across, capped so a short road keeps some country around it
  const s = Math.min((w - pad * 2) / Math.max(x1 - x0, 1e-6), (h - pad * 2) / Math.max(y1 - y0, 1e-6), 256 * 2 ** 12)
  return { s, ox: w / 2 - ((x0 + x1) / 2) * s, oy: h / 2 - ((y0 + y1) / 2) * s }
}

export default function Corridors() {
  const { corridors, setCorridor, corridorId } = useStore()
  const nav = useNavigate()
  const [lines, setLines] = useState<Record<string, Pt[]>>({})
  const [hot, setHot] = useState<string | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Pt>([0, 0])
  const ids = corridors.map(c => c.id).join()
  useEffect(() => {
    let dead = false
    for (const id of ids.split(',').filter(Boolean)) fetch(`/api/twin/${id}/geometry?step=400`).then(r => r.json())
      .then(g => { if (!dead) setLines(m => ({ ...m, [id]: (g.points as number[][]).map(p => [mx(p[1]), my(p[2])]) })) }).catch(() => {})
    return () => { dead = true }
  }, [ids])
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height]))
    if (box.current) o.observe(box.current)
    return () => o.disconnect()
  }, [])

  const [w, h] = size
  const ready = w > 0 && corridors.length > 0 && corridors.every(c => lines[c.id])
  const view = useMemo(() => ready ? fit(zoom && lines[zoom] ? lines[zoom] : Object.values(lines).flat(), w, zoom && h > 620 ? h - 250 : h, 60) : null, [ready, zoom, lines, w, h])
  const tiles = useMemo(() => {
    if (!view) return []
    const z = Math.max(3, Math.min(13, Math.round(Math.log2(view.s / 256)))), n = 2 ** z, t = view.s / n, out = []
    for (let x = Math.floor(-view.ox / t); x <= Math.floor((w - view.ox) / t); x++) for (let y = Math.floor(-view.oy / t); y <= Math.floor((h - view.oy) / t); y++)
      if (x >= 0 && y >= 0 && x < n && y < n) out.push({ k: `${z}/${x}/${y}`, l: view.ox + x * t, t: view.oy + y * t, s: t })
    return out
  }, [view, w, h])
  // labels keep clear of one another: each one moves down until it is free
  const labels = useMemo(() => {
    if (!view) return []
    const put: { id: string; name: string; x: number; y: number; px: number; py: number }[] = []
    for (const c of corridors.map(c => { const p = lines[c.id][lines[c.id].length >> 1]; return { id: c.id, name: c.ref || c.name.split(' ')[0], px: p[0] * view.s + view.ox, py: p[1] * view.s + view.oy } }).sort((a, b) => a.py - b.py)) {
      let y = c.py
      while (put.some(p => Math.abs(p.x - (c.px + 16)) < 84 && Math.abs(p.y - y) < 28)) y += 4
      put.push({ ...c, x: c.px + 16, y })
    }
    return put
  }, [view, corridors, lines])
  const open = (id: string) => { setCorridor(id); nav('/app') }
  const zc = corridors.find(c => c.id === zoom)

  return (
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-[600px] lg:flex-row">
      <section className="flex shrink-0 flex-col border-r border-rule-2 bg-sheet lg:w-[400px]">
        <div className="px-6 pb-5 pt-7"><h1 className={H1}>{corridors.length} corridors</h1><p className="mt-2 text-[14px] text-ink-2">Real roads. The progress figures are simulated.</p></div>
        <ul className="min-h-0 flex-1 overflow-y-auto border-t-2 border-ink">
          {corridors.map(c => (
            <li key={c.id} onMouseEnter={() => setHot(c.id)} onMouseLeave={() => setHot(null)} className={`flex items-center border-b border-rule ${hot === c.id || zoom === c.id ? 'bg-paper' : ''}`}>
              <button onClick={() => setZoom(zoom === c.id ? null : c.id)} aria-pressed={zoom === c.id} className="min-w-0 flex-1 py-3 pl-6 text-left">
                <span className="flex items-baseline gap-2"><span className="truncate text-[14.5px] font-semibold text-ink">{c.name}</span>{c.id === corridorId && <span className="shrink-0 text-[12px] font-medium text-saf">open</span>}</span>
                <span className="mt-0.5 block text-[12.5px] text-ink-3"><span className="num">{(c.length_m / 1000).toFixed(0)}</span> km, {c.state}</span>
                <span className="relative mt-2 block h-1 bg-rule"><span className="absolute inset-y-0 left-0 bg-ink-3" style={{ width: `${c.physical * 100}%` }} /><span className="absolute -inset-y-0.5 w-[2px] bg-ink" style={{ left: `${c.planned * 100}%` }} /></span>
              </button>
              <span className={`num w-14 shrink-0 text-right text-[15px] font-semibold ${c.physical < c.planned - 0.04 ? 'text-major-ink' : 'text-ink'}`} title={`${pct(c.planned)} planned`}>{pct(c.physical, 0)}</span>
              <button onClick={() => open(c.id)} className="shrink-0 px-5 py-5 text-ink-3 hover:text-ink" aria-label={`Open ${c.name}`}><ArrowRight size={17} /></button>
            </li>
          ))}
        </ul>
      </section>

      <div ref={box} className="relative order-first h-[46vh] min-w-0 shrink-0 lg:order-none lg:shrink overflow-hidden bg-night lg:h-auto lg:flex-1">
        {tiles.map(t => <img key={t.k} src={`/api/tiles/imagery/${t.k}`} alt="" draggable={false} className="absolute max-w-none" style={{ left: t.l, top: t.t, width: t.s + 0.6, height: t.s + 0.6 }} />)}
        <div className="pointer-events-none absolute inset-0 bg-night/25" />
        {view ? (
          <svg className="absolute inset-0 h-full w-full" role="img" aria-label="The corridors on a satellite map">
            {corridors.map(c => { const on = hot === c.id || zoom === c.id; const d = 'M' + lines[c.id].map(p => `${(p[0] * view.s + view.ox).toFixed(1)} ${(p[1] * view.s + view.oy).toFixed(1)}`).join('L'); return (
              <g key={c.id} className="cursor-pointer" onMouseEnter={() => setHot(c.id)} onMouseLeave={() => setHot(null)} onClick={() => setZoom(zoom === c.id ? null : c.id)}>
                <path d={d} fill="none" stroke="transparent" strokeWidth="22" /><path d={d} fill="none" stroke="#14181b" strokeOpacity=".6" strokeWidth={on ? 9 : 6} strokeLinecap="round" strokeLinejoin="round" /><path d={d} fill="none" stroke={on ? '#ff8b3d' : '#fff'} strokeWidth={on ? 5 : 3} strokeLinecap="round" strokeLinejoin="round" />
              </g>) })}
            {labels.map(l => { const on = hot === l.id || zoom === l.id; return (
              <g key={l.id} className="cursor-pointer" onMouseEnter={() => setHot(l.id)} onMouseLeave={() => setHot(null)} onClick={() => setZoom(zoom === l.id ? null : l.id)}>
                <path d={`M${l.px} ${l.py}L${l.x} ${l.y}`} stroke="#fff" strokeOpacity=".7" /><rect x={l.x} y={l.y - 11} width={l.name.length * 8 + 16} height="22" rx="2" fill={on ? '#e2641a' : '#1b2125'} /><text x={l.x + 8} y={l.y + 4.5} fontSize="13" fontWeight="600" fill="#fff">{l.name}</text>
              </g>) })}
          </svg>
        ) : <div className="absolute inset-0 grid place-items-center text-[14px] text-white/80">Loading the map…</div>}
        {zc && (
          <section className="plate absolute bottom-10 left-4 w-[min(360px,calc(100%-32px))] p-5">
            <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.025em] text-ink">{zc.name}</h2>
            <p className="mt-1 text-[13px] text-ink-3">{zc.lanes}, {zc.mode}. <span className="ch">{fmtCh(zc.ch_start)} – {fmtCh(zc.ch_end)}</span></p>
            <p className="mt-3 text-[13.5px] text-ink-2"><b className="num text-ink">{pct(zc.physical)}</b> built against <b className="num text-ink">{pct(zc.planned)}</b> planned, with <b className="num text-ink">{int(zc.workers)}</b> workers on site. <span className="sim-tag">simulated</span></p>
            <p className="mt-2 text-[12.5px] text-ink-3">{zc.id === 'nh753b' ? 'Real DPR.' : 'Route from OpenStreetMap, with a synthetic DPR.'}</p>
            <button className="btn btn-primary mt-4" onClick={() => open(zc.id)}>Open this corridor <ArrowRight size={14} /></button>
          </section>
        )}
        {zoom && <button className="plate absolute left-4 top-4 flex h-9 items-center gap-2 px-3 text-[13px] font-semibold text-ink" onClick={() => setZoom(null)}><Maximize2 size={14} />Show all</button>}
        <span className="absolute bottom-2 left-4 bg-night/70 px-1.5 text-[11px] text-white/90">Imagery © Esri World Imagery. Roads © OpenStreetMap contributors</span>
      </div>
    </div>
  )
}
