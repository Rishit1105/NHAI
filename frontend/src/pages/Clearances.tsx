import { useState } from 'react'
import { motion } from 'motion/react'
import { Trees, PawPrint, TrainFront, Waves, CircleCheck, CircleAlert, CircleDashed, IndianRupee, BookOpenText } from 'lucide-react'
import { Offline, openEvidence } from '@/components/Common'
import { useStore } from '@/lib/store'
import { useJson } from '@/twins/shared'
import { fmtCh } from '@/lib/fmt'
import type { Evidence } from '@/lib/api'

interface Item { from: number | null; to: number | null; length?: number; what: string; ev?: Evidence | null }
interface Row { key: 'forest' | 'wildlife' | 'railway' | 'irrigation'; label: string; authority: string; items: Item[]; length_m: number; stated: number | null
  provision: { label: string; amount: number; ev?: Evidence } | null; chapter: { page: number; text: string; heading: boolean; file: string } | null
  status: 'addressed' | 'unaddressed' | 'provision_only' | 'none'; note: string | null }
interface Data { rows: Row[]; extent: { from: number; to: number } | null; need: number; unaddressed: number; synthetic: boolean }

const KIND = {
  forest: { icon: Trees, fill: '#2f6b3a', tint: '#dcefe3' },
  wildlife: { icon: PawPrint, fill: '#8a5a12', tint: '#f6ead3' },
  railway: { icon: TrainFront, fill: '#44403c', tint: '#e7e2d8' },
  irrigation: { icon: Waves, fill: '#2a6f97', tint: '#dbeaf3' },
}
const STATUS = {
  addressed: { icon: CircleCheck, text: 'Addressed in the DPR', cls: 'text-ok' },
  unaddressed: { icon: CircleAlert, text: 'Needed, not addressed', cls: 'text-crit' },
  provision_only: { icon: CircleDashed, text: 'Money set aside, no trigger in Schedule A', cls: 'text-major-ink' },
  none: { icon: CircleDashed, text: 'Not needed on this corridor', cls: 'text-ink-4' },
}
const W = 1200

export default function Clearances() {
  const { corridorId, uploadId } = useStore()
  const q = useJson<Data>(`/api/clearances?cid=${uploadId ?? corridorId}`)
  const [hover, setHover] = useState<{ x: number; y: number; it: Item; row: Row } | null>(null)
  if (q.error) return <div className="px-6 pt-6"><Offline what="the clearance register" /></div>
  const d = q.data
  if (!d) return <div className="px-6 pt-6"><div className="skeleton h-[520px]" /></div>
  const ext = d.extent
  const x = (ch: number) => ext ? ((ch - ext.from) / Math.max(1, ext.to - ext.from)) * W : 0
  const ticks = ext ? Array.from({ length: Math.floor((ext.to - ext.from) / 5000) + 1 }, (_, i) => Math.ceil(ext.from / 5000) * 5000 + i * 5000).filter(c => c <= ext.to) : []
  const open = (it: Item, title: string) => it.ev && openEvidence(it.ev, title)

  return (
    <div className="px-6 pb-20 pt-5">
      <header className="flex flex-wrap items-end gap-x-8 gap-y-2">
        <div className="min-w-[280px] flex-1">
          <div className="label">Clearance register</div>
          <h1 className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink">{d.need ? `${d.need} kinds of clearance this corridor needs${d.unaddressed ? `, ${d.unaddressed} not addressed` : ''}` : 'No stretch of this corridor needs another authority’s consent'}</h1>
          <p className="mt-1 max-w-[880px] text-[13px] leading-relaxed text-ink-2">The triggers come from the DPR’s own Schedule A: forest and sanctuary land, canal syphons, railway over-bridges, and a realignment the main report says is for a sanctuary. For each, PRAMAAN looks for a cost provision and a chapter of the main report. It does not judge whether a clearance will be granted.</p>
        </div>
        {d.synthetic && <span className="rounded-full bg-saf px-3 py-1 text-[11.5px] font-semibold text-ink">Synthetic example DPR</span>}
      </header>

      {/* the corridor strip, one lane per kind */}
      {ext && <section className="relative mt-5 overflow-hidden rounded-xl bg-night p-4 pr-5">
        <svg viewBox={`-130 0 ${W + 140} ${d.rows.length * 40 + 34}`} className="w-full" role="img" aria-label="Clearance triggers along the corridor">
          {ticks.map(c => <g key={c}><line x1={x(c)} x2={x(c)} y1={0} y2={d.rows.length * 40} stroke="#ffffff" strokeOpacity={0.08} />
            <rect x={x(c) - 22} y={d.rows.length * 40 + 8} width={44} height={18} rx={3} fill="#fff" /><rect x={x(c) - 22} y={d.rows.length * 40 + 8} width={44} height={6} rx={2} fill="#f2b705" />
            <text x={x(c)} y={d.rows.length * 40 + 24} textAnchor="middle" className="num fill-ink text-[9px] font-semibold">{(c / 1000).toFixed(0)}</text></g>)}
          {d.rows.map((r, i) => {
            const k = KIND[r.key]
            return (
              <g key={r.key} transform={`translate(0 ${i * 40})`}>
                <text x={-12} y={24} textAnchor="end" className="fill-white text-[12px] font-medium">{({ forest: 'Forest', wildlife: 'Sanctuary', railway: 'Railway', irrigation: 'Canal' })[r.key]}</text>
                <rect x={0} y={10} width={W} height={20} rx={3} fill="#ffffff" fillOpacity={0.05} />
                <line x1={0} x2={W} y1={20} y2={20} stroke="#f2b705" strokeOpacity={0.35} strokeDasharray="10 8" />
                {r.items.filter(it => it.from !== null).map((it, j) => {
                  const a = x(it.from!), b = x(it.to ?? it.from!)
                  const pt = b - a < 4
                  return (
                    <motion.g key={j} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.03 * j }} className="cursor-pointer"
                      onMouseMove={e => setHover({ x: e.clientX, y: e.clientY, it, row: r })} onMouseLeave={() => setHover(null)} onClick={() => open(it, r.label)}>
                      {pt ? <><line x1={a} x2={a} y1={6} y2={34} stroke={k.tint} strokeWidth={3} /><circle cx={a} cy={20} r={6} fill={k.fill} stroke={k.tint} strokeWidth={2} /></>
                        : <rect x={a} y={8} width={b - a} height={24} rx={3} fill={k.fill} stroke={k.tint} strokeOpacity={0.6} />}
                    </motion.g>
                  )
                })}
                {r.status === 'none' && <text x={W / 2} y={24} textAnchor="middle" className="fill-white/40 text-[11px]">none on this corridor</text>}
              </g>
            )
          })}
        </svg>
        <div className="mt-1 text-right text-[11px] text-white/50">km-stones: design chainage in km · {fmtCh(ext.from)} to {fmtCh(ext.to)} · click a mark to open the schedule row</div>
        {hover && <div className="pointer-events-none fixed z-50 max-w-[300px] rounded-lg bg-white px-3 py-2 text-[12px] shadow-lg" style={{ left: hover.x + 14, top: hover.y + 12 }}>
          <div className="font-semibold text-ink">{hover.row.label}</div>
          <div className="text-ink-2">{hover.it.what}</div>
          <div className="num text-ink-3">{hover.it.from !== null && (hover.it.to && hover.it.to !== hover.it.from ? `${fmtCh(hover.it.from)} – ${fmtCh(hover.it.to)} · ${Math.round(hover.it.to - hover.it.from!)} m` : fmtCh(hover.it.from))}</div>
        </div>}
      </section>}

      {/* one card per kind */}
      <div className="mt-5 grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
        {d.rows.map(r => {
          const k = KIND[r.key], s = STATUS[r.status], I = k.icon, S = s.icon
          return (
            <section key={r.key} className={`flex flex-col rounded-xl border bg-sheet p-4 ${r.status === 'unaddressed' ? 'border-crit/50' : 'border-rule'}`}>
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg" style={{ background: k.tint, color: k.fill }}><I size={20} /></span>
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold text-ink">{r.label}</h2>
                  <div className="text-[11.5px] text-ink-3">{r.authority}</div>
                </div>
              </div>
              <div className={`mt-3 flex items-center gap-1.5 text-[12.5px] font-semibold ${s.cls}`}><S size={15} />{s.text}</div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[12px]">
                <div className="rounded-md bg-sheet-2 px-2.5 py-1.5"><div className="text-ink-4">In Schedule A</div><div className="num font-semibold text-ink">{r.items.length ? `${r.items.length} ${r.length_m ? `· ${(r.length_m / 1000).toFixed(2)} km` : r.items.length === 1 ? 'place' : 'places'}` : r.stated ? `${r.stated} in totals` : '—'}</div></div>
                <button disabled={!r.provision?.ev} onClick={() => r.provision?.ev && openEvidence(r.provision.ev, r.provision.label)} className="rounded-md bg-sheet-2 px-2.5 py-1.5 text-left enabled:hover:bg-reg-wash">
                  <div className="flex items-center gap-1 text-ink-4"><IndianRupee size={11} />Provision</div><div className="num font-semibold text-ink">{r.provision ? `₹${(r.provision.amount / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr` : '—'}</div></button>
              </div>
              <button disabled={!r.chapter} onClick={() => r.chapter && openEvidence({ doc: 'dpr_main', doc_title: r.chapter.file, file: r.chapter.file, page: r.chapter.page, table: r.chapter.text, boxes: [] } as Evidence, r.label)}
                className="mt-2 flex items-start gap-1.5 rounded-md px-1 py-1 text-left text-[12px] text-ink-2 enabled:hover:bg-sheet-2">
                <BookOpenText size={14} className="mt-0.5 shrink-0 text-ink-3" />{r.chapter ? <span>p.{r.chapter.page} · {r.chapter.text}</span> : <span className="text-ink-4">No chapter of the main report on it</span>}
              </button>
              {r.note && <div className="mt-2 rounded-md bg-major-tint/60 px-2.5 py-1.5 text-[11.5px] text-major-ink">{r.note}</div>}
              {r.items.length > 0 && <ul className="mt-2 max-h-[180px] space-y-0.5 overflow-y-auto border-t border-rule pt-2 text-[11.5px]">
                {r.items.map((it, j) => (
                  <li key={j}><button className="flex w-full gap-2 rounded px-1 py-0.5 text-left hover:bg-sheet-2" onClick={() => open(it, r.label)}>
                    <span className="num w-[108px] shrink-0 text-ink-3">{it.from === null ? '—' : it.to && it.to !== it.from ? `${fmtCh(it.from)}–${fmtCh(it.to)}` : fmtCh(it.from)}</span>
                    <span className="truncate text-ink-2">{it.what}</span></button></li>
                ))}
              </ul>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
