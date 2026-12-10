import { T } from '@/components/Common'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { Evidence } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh } from '@/lib/fmt'
import { Offline, PageHeader, Src } from '@/components/Common'
import { useJson } from '@/twins/shared'

interface Near { kind: string; ch: number; gap_m: number; ev: Evidence | null }
interface Cross { kind: 'waterway' | 'railway'; type: string; name: string | null; osm: string; ch: number; lat: number; lon: number; near_m: number; nearest: Near | null; covered: boolean }
interface Her { name: string | null; type: string; osm: string; lat: number; lon: number; ch: number; distance_m: number; zone: 'prohibited' | 'regulated' }
interface Struct { ch: number; kind: string; lat: number; lon: number; ev: Evidence | null }
interface Area { name: string | null; kind: 'forest' | 'protected area' | 'wetland' | 'water body'; designation: string | null; osm: string; crossed_m: number; runs: { from: number; to: number }[] }
const COLOR: Record<Area['kind'], string> = { forest: '#16a34a', 'protected area': '#7c3aed', wetland: '#0e7490', 'water body': '#2563eb' }
interface Data {
  forest: null | { fetched: string; areas: Area[]; summary: { areas: number; crossed: number; forest_m: number; protected_m: number } }
  wet: null | { fetched: string; areas: Area[]; summary: { areas: number; crossed: number; wetland_m: number; water_body_m: number } }
  alignment: [number, number, number][]; structures: Struct[]; crossings: Cross[]; heritage: Her[]; fetched: string; licence: string; synthetic: boolean
  summary: { waterways: number; waterways_uncovered: number; railways: number; railways_uncovered: number; heritage: number; heritage_100: number }
}

const mx = (lon: number) => (lon + 180) / 360
const my = (lat: number) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2
const SHORT: Record<string, string> = { 'major bridge': 'MJB', 'minor bridge': 'MNB', 'bridge (reconstructed)': 'BR', 'pipe culvert': 'PC', 'box culvert': 'BC', 'culvert (reconstructed)': 'C', flyover: 'FO', VUP: 'VUP', LVUP: 'LVUP', PUP: 'PUP' }

/** the DPR's structures and the public map's crossings, drawn on imagery at a chainage */
export default function Overlay() {
  const { corridorId, uploadId } = useStore()
  const cid = uploadId ?? corridorId
  const q = useJson<Data>(`/api/screens?cid=${cid}`)
  const d = q.data
  const [ch, setCh] = useState<number | null>(null)
  const [z, setZ] = useState(16)
  const box = useRef<HTMLDivElement>(null)
  const [[w, h], setSize] = useState([0, 0])
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height]))
    if (box.current) o.observe(box.current)
    return () => o.disconnect()
  }, [d])
  const first = d?.crossings.find(c => !c.covered)?.ch ?? d?.alignment[0]?.[0] ?? 0
  const here = ch ?? first
  const centre = useMemo(() => {
    if (!d) return null
    const a = d.alignment
    let i = a.findIndex(p => p[0] >= here); if (i < 0) i = a.length - 1
    return [a[i][1], a[i][2]] as [number, number]
  }, [d, here])
  if (q.error) return <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6"><PageHeader title="Design on imagery">The public map data for this corridor has not been fetched. Run <code className="font-mono">backend/scripts/fetch_osm.py</code> once; the app itself stays offline.</PageHeader><Offline what="the site screens" /></div>
  if (!d || !centre) return <div className="p-8 text-[13px] text-ink-3">Loading…</div>

  const S = 256 * 2 ** z
  const ox = w / 2 - mx(centre[1]) * S, oy = h / 2 - my(centre[0]) * S
  const P = (lat: number, lon: number): [number, number] => [mx(lon) * S + ox, my(lat) * S + oy]
  const tiles: { k: string; l: number; t: number }[] = []
  const n = 2 ** z
  for (let x = Math.floor(-ox / 256); x <= Math.floor((w - ox) / 256); x++) for (let y = Math.floor(-oy / 256); y <= Math.floor((h - oy) / 256); y++)
    if (x >= 0 && y >= 0 && x < n && y < n) tiles.push({ k: `${z}/${x}/${y}`, l: ox + x * 256, t: oy + y * 256 })
  const inView = ([x, y]: [number, number]) => x > -40 && y > -40 && x < w + 40 && y < h + 40
  const line = d.alignment.map(p => P(p[1], p[2])).filter((p, i, a) => inView(p) || (a[i - 1] && inView(a[i - 1])) || (a[i + 1] && inView(a[i + 1])))
  const s = d.summary
  const issues: { ch: number; c?: Cross; h?: Her }[] = [...d.crossings.filter(c => !c.covered).map(c => ({ ch: c.ch, c })), ...d.heritage.map(hh => ({ ch: hh.ch, h: hh }))].sort((a, b) => a.ch - b.ch)

  return (
    <div className="mx-auto flex h-full max-w-[1600px] flex-col px-6 pb-6 pt-6">
      <PageHeader title={<><span className="num">{s.waterways_uncovered + s.railways_uncovered}</span> crossings have no structure near them in Schedule B</>}>
        Rivers, canals and railways from OpenStreetMap ({d.fetched}) where the alignment meets them, against the bridges, culverts and underpasses in Schedule B, with heritage sites within 300 m.
        {d.synthetic && ' This DPR is synthetic and its structures were placed without the real terrain, so most crossings show as open: the screen shows the method, not this road.'}
      </PageHeader>
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div ref={box} className="plate relative min-h-[480px] overflow-hidden">
          {tiles.map(t => <img key={t.k} src={`/api/tiles/imagery/${t.k}`} alt="" draggable={false} className="absolute max-w-none" style={{ left: t.l, top: t.t, width: 256.5, height: 256.5 }} />)}
          <svg className="absolute inset-0 h-full w-full" aria-label={`Map at ${fmtCh(here)}`}>
            <polyline points={line.map(p => p.join(',')).join(' ')} fill="none" stroke="#fff" strokeWidth={7} strokeOpacity={0.85} />
            <polyline points={line.map(p => p.join(',')).join(' ')} fill="none" stroke="#f08c00" strokeWidth={3} />
            {[...(d.forest?.areas ?? []), ...(d.wet?.areas ?? [])].flatMap(a => a.runs.map(r => {
              const seg = d.alignment.filter(p => p[0] >= r.from && p[0] <= r.to).map(p => P(p[1], p[2]))
              return seg.length > 1 && <polyline key={a.osm + r.from} points={seg.map(p => p.join(',')).join(' ')} fill="none" stroke={COLOR[a.kind]} strokeWidth={6} strokeOpacity={0.9}><title>{`${a.name ?? a.kind}: ${fmtCh(r.from)} to ${fmtCh(r.to)}`}</title></polyline>
            }))}
            {d.structures.map(st => { const p = P(st.lat, st.lon); return inView(p) && <g key={st.kind + st.ch} transform={`translate(${p[0]},${p[1]})`}>
              <rect x={-6} y={-6} width={12} height={12} fill="#1554c0" stroke="#fff" strokeWidth={1.5} />
              <text x={9} y={-8} fontSize={11} fontWeight={700} fill="#fff" stroke="#0f1d33" strokeWidth={3} paintOrder="stroke">{SHORT[st.kind] ?? st.kind} {fmtCh(st.ch)}</text></g> })}
            {d.crossings.map(c => { const p = P(c.lat, c.lon); return inView(p) && <g key={c.osm + c.ch} transform={`translate(${p[0]},${p[1]})`}>
              <circle r={9} fill={c.covered ? '#1e8a5a' : '#c2410c'} stroke="#fff" strokeWidth={2} />
              <text x={12} y={16} fontSize={11.5} fontWeight={600} fill="#fff" stroke="#0f1d33" strokeWidth={3} paintOrder="stroke">{c.name ?? c.type} · {c.kind}</text></g> })}
            {d.heritage.map(hh => { const p = P(hh.lat, hh.lon); return inView(p) && <g key={hh.osm} transform={`translate(${p[0]},${p[1]})`}>
              <rect x={-7} y={-7} width={14} height={14} transform="rotate(45)" fill="#7c3aed" stroke="#fff" strokeWidth={1.5} />
              <text x={12} y={4} fontSize={11.5} fontWeight={600} fill="#fff" stroke="#0f1d33" strokeWidth={3} paintOrder="stroke">{hh.name ?? hh.type}</text></g> })}
          </svg>
          <div className="absolute left-3 top-3 flex items-center gap-2 bg-paper/90 px-2.5 py-1.5 text-[12px] text-ink">
            <span className="num font-semibold">{fmtCh(here)}</span>
            <input type="range" min={d.alignment[0][0]} max={d.alignment[d.alignment.length - 1][0]} step={50} value={here} onChange={e => setCh(+e.target.value)} className="w-[min(320px,40vw)]" aria-label="Chainage" />
            <button className="btn btn-ghost !px-1.5" onClick={() => setZ(v => Math.max(13, v - 1))} aria-label="Zoom out"><Minus size={14} /></button>
            <button className="btn btn-ghost !px-1.5" onClick={() => setZ(v => Math.min(18, v + 1))} aria-label="Zoom in"><Plus size={14} /></button>
          </div>
          <div className="absolute bottom-2 left-2 flex flex-wrap gap-3 bg-paper/90 px-2.5 py-1 text-[11.5px] text-ink-2">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 bg-[#1554c0]" />Schedule B structure</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#c2410c]" />crossing, nothing near</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#1e8a5a]" />crossing, structure near</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rotate-45 bg-[#7c3aed]" />heritage</span>
            {d.forest && <span className="flex items-center gap-1"><span className="h-1.5 w-4 bg-[#16a34a]" />through forest</span>}
            {d.forest && <span className="flex items-center gap-1"><span className="h-1.5 w-4 bg-[#7c3aed]" />through a protected area</span>}
            {d.wet && <span className="flex items-center gap-1"><span className="h-1.5 w-4 bg-[#0e7490]" />through a wetland</span>}
            {d.wet && <span className="flex items-center gap-1"><span className="h-1.5 w-4 bg-[#2563eb]" />through a water body</span>}
          </div>
          <div className="absolute bottom-2 right-2 bg-paper/90 px-2 py-0.5 text-[10.5px] text-ink-3">Imagery © Esri · Features © OpenStreetMap contributors (ODbL)</div>
        </div>
        <aside className="plate flex min-h-0 flex-col overflow-hidden">
          <div className="grid grid-cols-3 border-b border-rule">
            {[['Waterways', s.waterways_uncovered, s.waterways], ['Railways', s.railways_uncovered, s.railways], ['Heritage', s.heritage_100, s.heritage]].map(([l, a, b]) => (
              <div key={l as string} className="border-r border-rule px-3 py-2.5 last:border-0"><div className="num text-[24px] font-semibold leading-none tracking-[-0.04em] text-ink">{a}<span className="text-[13px] text-ink-3">/{b}</span></div>
                <div className="mt-1 text-[11.5px] text-ink-3">{l === 'Heritage' ? 'within 100 m' : `${l}, open`}</div></div>))}
          </div>
          <ul className="min-h-0 flex-1 divide-y divide-rule overflow-y-auto">
            {issues.map(({ ch: c0, c, h: hh }) => <li key={(c?.osm ?? hh!.osm) + c0}>
              {/* a row that holds its own source link, so it cannot itself be a <button> */}
              <div role="button" tabIndex={0} onClick={() => setCh(c0)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCh(c0) } }}
                className={`block w-full cursor-pointer px-3 py-2.5 text-left hover:bg-sheet-2 ${Math.abs(c0 - here) < 30 ? 'bg-sheet-2' : ''}`}>
                <div className="flex items-baseline gap-2"><span className="num text-[12px] text-ink-3">{fmtCh(c0)}</span>
                  <span className="font-semibold text-ink">{c ? `${c.name ?? c.type}` : hh!.name ?? hh!.type}</span>
                  <span className={`ml-auto text-[11.5px] font-semibold ${c ? 'text-crit' : hh!.zone === 'prohibited' ? 'text-crit' : 'text-major-ink'}`}>{c ? c.kind : `${hh!.distance_m} m`}</span></div>
                <div className="mt-0.5 text-[12px] text-ink-2">{c ? (c.nearest ? <>Nearest listed: {c.nearest.kind} at {fmtCh(c.nearest.ch)}, {c.nearest.gap_m} m away (more than {c.near_m} m){c.nearest.ev && <> · <Src ev={c.nearest.ev} title="Schedule B row">Schedule B</Src></>}</> : 'No structure of this kind in Schedule B')
                  : <>Within the {hh!.zone} area if it is a centrally protected monument. Check with the ASI.</>}</div>
              </div></li>)}
            {!issues.length && <li className="px-3 py-4 text-[13px] text-ink-2">Every crossing has a structure near it, and no heritage site is within 300 m.</li>}
          </ul>
          {d.forest && <div className="border-t border-rule-2 px-3 py-2.5">
            <div className="text-[13px] font-semibold text-ink"><T>Forest and protected land</T></div>
            <div className="text-[12px] text-ink-2">{d.forest.summary.crossed ? <><span className="num font-semibold">{(d.forest.summary.forest_m / 1000).toFixed(2)} km</span> through mapped forest, <span className="num font-semibold">{(d.forest.summary.protected_m / 1000).toFixed(2)} km</span> through protected areas. Diverting forest land needs clearance; check the forest records, not just the map.</> : 'The alignment does not cross any mapped forest or protected area.'}</div>
            <ul className="mt-1.5 space-y-1">{d.forest.areas.filter(a => a.crossed_m > 0).slice(0, 6).map(a => <li key={a.osm}>
              <button className="text-left text-[12px] text-ink hover:text-reg" onClick={() => setCh(a.runs[0].from)}><b className="font-semibold">{a.name ?? (a.kind === 'forest' ? 'Unnamed forest' : 'Unnamed protected area')}</b> · {a.kind}{a.designation && `, ${a.designation}`} · <span className="num">{a.crossed_m} m</span> from {fmtCh(a.runs[0].from)}</button></li>)}</ul>
          </div>}
          {d.wet && <div className="border-t border-rule-2 px-3 py-2.5">
            <div className="text-[13px] font-semibold text-ink"><T>Wet ground</T></div>
            <div className="text-[12px] text-ink-2">{d.wet.summary.crossed ? <><span className="num font-semibold">{(d.wet.summary.wetland_m / 1000).toFixed(2)} km</span> through mapped wetland, <span className="num font-semibold">{(d.wet.summary.water_body_m / 1000).toFixed(2)} km</span> across lakes, ponds or reservoirs. Embankment over wet ground needs ground improvement, cross drainage and a check of the design flood level.</> : `The alignment does not cross any mapped wetland or water body; ${d.wet.summary.areas} lie within 500 m.`}</div>
            <ul className="mt-1.5 space-y-1">{d.wet.areas.filter(a => a.crossed_m > 0).slice(0, 6).map(a => <li key={a.osm}>
              <button className="text-left text-[12px] text-ink hover:text-reg" onClick={() => setCh(a.runs[0].from)}><b className="font-semibold">{a.name ?? (a.kind === 'wetland' ? 'Unnamed wetland' : 'Unnamed water body')}</b> · {a.kind} · <span className="num">{a.crossed_m} m</span> from {fmtCh(a.runs[0].from)}</button></li>)}</ul>
          </div>}
          <p className="border-t border-rule px-3 py-2 text-[11.5px] leading-relaxed text-ink-3">"Near" is PRAMAAN's own screening distance: 300 m for a river, 200 m for a canal, 150 m for a stream, 250 m for a railway. Rivers and canals need a bridge, not a culvert. OpenStreetMap is community-mapped and may be incomplete.</p>
        </aside>
      </div>
    </div>
  )
}
