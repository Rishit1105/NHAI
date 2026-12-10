import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, FileText, CircleAlert, CircleCheck, MapPin, Search } from 'lucide-react'
import { Offline, openEvidence } from '@/components/Common'
import { useStore } from '@/lib/store'
import { useJson } from '@/twins/shared'
import { fmtCh } from '@/lib/fmt'
import { SEV_HEX } from '@/components/Severity'
import type { Evidence } from '@/lib/api'

interface Item { id: string; kind: string; label: string; ch: number; length: number | null; docs: string[]; disagree: number; findings: number; worst: string | null }
interface Src { doc: string; what: string; ch: number; design_ch?: number; ev?: Evidence; values: Record<string, string | number | null> }
interface Field { key: string; label: string; values: { doc: string; value: string | number }[]; agree: boolean }
interface Find { id: string; rule: string; severity: string; title: string; status?: string; from: number; to: number }
interface Card { structure: { id: string; kind: string; label: string; ch: number; spans: [number, number][]; length: number | null; clearance: number | null; source: string }
  sources: Src[]; fields: Field[]; gad: { page: number; drawing_no?: string; revision?: string; date?: string; foundation?: string; deck_level?: number }[]
  tcs: { tcs: string; desc: string; from: number; to: number; ev?: Evidence } | null; land: { text: string; existing_ch: number; ev?: Evidence } | null
  findings: Find[]; around: Find[]; disagree: number; docs: string[]; prev: string | null; next: string | null }

const DOCS = ['Schedule A', 'Schedule B', 'GAD']
const DOC_NOTE: Record<string, string> = { 'Schedule A': 'existing, as it stands', 'Schedule B': 'to be built', GAD: 'drawing' }
const KINDS: Record<string, string> = { major_bridge: 'Major bridges', minor_bridge: 'Minor bridges', flyover: 'Flyovers', vup: 'VUP', lvup: 'LVUP', pup: 'PUP', box_culvert: 'Box culverts', pipe_culvert: 'Pipe culverts' }

export default function Structures() {
  const { corridorId, uploadId, setFocus } = useStore()
  const cid = uploadId ?? corridorId
  const [sp, setSp] = useSearchParams()
  const nav = useNavigate()
  const list = useJson<{ structures: Item[]; synthetic: boolean }>(`/api/structures?cid=${cid}`)
  const [kind, setKind] = useState<string>('all')
  const [only, setOnly] = useState<'all' | 'flag'>('all')
  const [q, setQ] = useState('')
  const items = useMemo(() => (list.data?.structures ?? []).filter(s =>
    (kind === 'all' || s.kind === kind) && (only === 'all' || s.disagree || s.findings) && (!q || fmtCh(s.ch).includes(q) || s.label.toLowerCase().includes(q.toLowerCase()))), [list.data, kind, only, q])
  const sel = sp.get('id') ?? items.find(s => s.disagree || s.findings)?.id ?? items[0]?.id ?? null
  const card = useJson<Card>(sel ? `/api/structures/${sel}?cid=${cid}` : null)
  const go = (id: string | null) => id && setSp(p => { p.set('id', id); return p }, { replace: true })
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.target instanceof HTMLInputElement) return; if (e.key === 'j' || e.key === 'ArrowDown') go(card.data?.next ?? null); if (e.key === 'k' || e.key === 'ArrowUp') go(card.data?.prev ?? null) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })
  if (list.error) return <div className="px-6 pt-6"><Offline what="the structures" /></div>
  if (!list.data) return <div className="px-6 pt-6"><div className="skeleton h-[560px]" /></div>
  const all = list.data.structures
  const kinds = Object.keys(KINDS).filter(k => all.some(s => s.kind === k))

  return (
    <div className="grid h-full min-h-0 lg:grid-cols-[340px_1fr]">
      {/* the register */}
      <aside className="flex min-h-0 flex-col border-r border-rule bg-sheet-2">
        <div className="border-b border-rule p-4">
          <div className="label">Structure cards</div>
          <div className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">{all.length} structures</div>
          <div className="text-[12px] text-ink-3">{all.filter(s => s.docs.length > 1).length} described by more than one document · {all.filter(s => s.disagree).length} where they disagree</div>
          <label className="mt-3 flex items-center gap-2 rounded-lg border border-rule bg-sheet px-2.5 py-1.5"><Search size={14} className="text-ink-4" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Chainage or kind" className="w-full bg-transparent text-[12.5px] outline-none" /></label>
          <div className="mt-2 flex flex-wrap gap-1">
            <Chip on={kind === 'all'} onClick={() => setKind('all')}>All</Chip>
            {kinds.map(k => <Chip key={k} on={kind === k} onClick={() => setKind(k)}>{KINDS[k]} <span className="opacity-60">{all.filter(s => s.kind === k).length}</span></Chip>)}
          </div>
          <div className="mt-2 flex gap-1"><Chip on={only === 'all'} onClick={() => setOnly('all')}>Every structure</Chip><Chip on={only === 'flag'} onClick={() => setOnly('flag')}>With a finding or disagreement</Chip></div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto p-2">
          {items.map(s => (
            <li key={s.id}><button onClick={() => go(s.id)} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left ${sel === s.id ? 'bg-ink text-white' : 'hover:bg-rule/60'}`}>
              <span className={`num w-[62px] shrink-0 text-[12px] font-semibold ${sel === s.id ? 'text-saf' : 'text-ink'}`}>{fmtCh(s.ch)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px]">{s.label}{s.length ? <span className="opacity-60"> · {s.length} m</span> : null}</span>
                <span className="flex gap-1">{DOCS.map(d => <span key={d} title={d} className={`h-1.5 w-5 rounded-full ${s.docs.includes(d) ? (sel === s.id ? 'bg-white' : 'bg-ok') : (sel === s.id ? 'bg-white/20' : 'bg-rule-2')}`} />)}</span></span>
              {s.disagree > 0 && <span className="rounded bg-crit px-1.5 text-[10.5px] font-bold text-white">≠{s.disagree}</span>}
              {s.worst && <span className="h-2.5 w-2.5 rounded-full" style={{ background: SEV_HEX[s.worst as keyof typeof SEV_HEX] }} title={`${s.findings} finding(s)`} />}
            </button></li>
          ))}
          {!items.length && <li className="p-3 text-[12px] text-ink-3">No structure matches.</li>}
        </ul>
      </aside>

      {/* the card */}
      <main className="min-h-0 overflow-y-auto px-6 pb-16 pt-5">
        {!card.data ? <div className="skeleton h-[560px]" /> : <CardView c={card.data} go={go} synthetic={list.data.synthetic} toTwin={() => { setFocus(corridorId, card.data!.structure.ch); nav('/app') }} />}
      </main>
    </div>
  )
}

function CardView({ c, go, synthetic, toTwin }: { c: Card; go: (id: string | null) => void; synthetic: boolean; toTwin: () => void }) {
  const s = c.structure
  const docs = DOCS.filter(d => c.docs.includes(d))
  return (
    <motion.div key={s.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <header className="flex flex-wrap items-start gap-4">
        <div className="kmstone shrink-0"><span className="num">{(s.ch / 1000).toFixed(3)}</span></div>
        <div className="min-w-[240px] flex-1">
          <div className="label">{s.source}</div>
          <h1 className="mt-0.5 text-[28px] font-semibold leading-tight tracking-[-0.03em] text-ink">{s.label} at {fmtCh(s.ch)}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px]">
            {c.disagree ? <span className="flex items-center gap-1 font-semibold text-crit"><CircleAlert size={14} />Documents disagree on {c.disagree} field{c.disagree > 1 ? 's' : ''}</span>
              : docs.length > 1 ? <span className="flex items-center gap-1 font-semibold text-ok"><CircleCheck size={14} />{docs.length} documents agree</span>
              : <span className="text-ink-3">Described only in {docs[0] ?? 'the model'}</span>}
            {synthetic && <span className="rounded-full bg-saf px-2 py-0.5 text-[11px] font-semibold text-ink">Synthetic example</span>}
          </div>
        </div>
        <div className="flex gap-1.5">
          <button className="btn" onClick={toTwin}><MapPin size={14} />In the twin</button>
          <button className="btn" disabled={!c.prev} onClick={() => go(c.prev)} aria-label="Previous structure"><ChevronLeft size={15} /></button>
          <button className="btn" disabled={!c.next} onClick={() => go(c.next)} aria-label="Next structure"><ChevronRight size={15} /></button>
        </div>
      </header>

      <div className="mt-5 grid gap-5 2xl:grid-cols-[1.25fr_1fr]">
        <div className="space-y-5">
          <Elevation s={s} />
          {/* field by field */}
          <section className="overflow-hidden rounded-xl border border-rule bg-sheet">
            <table className="w-full text-[12.5px]">
              <thead><tr className="bg-sheet-2 text-left">
                <th className="px-4 py-2.5 font-medium text-ink-3">Field</th>
                {DOCS.map(d => <th key={d} className={`px-4 py-2.5 font-semibold ${docs.includes(d) ? 'text-ink' : 'text-ink-4'}`}>{d}<span className="block text-[10.5px] font-normal text-ink-4">{DOC_NOTE[d]}</span></th>)}
                <th className="w-8" />
              </tr></thead>
              <tbody>
                {c.fields.map(f => (
                  <tr key={f.key} className={`border-t border-rule ${f.agree ? '' : 'bg-crit-tint/50'}`}>
                    <td className="px-4 py-2 text-ink-2">{f.label}</td>
                    {DOCS.map(d => { const v = f.values.find(x => x.doc === d); return <td key={d} className={`num px-4 py-2 ${v ? 'text-ink' : 'text-ink-4'} ${!f.agree && v && d !== 'Schedule A' ? 'font-semibold text-crit' : ''}`}>{v ? String(v.value) : '—'}</td> })}
                    <td className="pr-3">{f.agree ? <CircleCheck size={14} className="text-ok" /> : <CircleAlert size={14} className="text-crit" />}</td>
                  </tr>
                ))}
                {!c.fields.length && <tr><td colSpan={5} className="px-4 py-4 text-ink-3">No document states its dimensions.</td></tr>}
              </tbody>
            </table>
            <div className="border-t border-rule px-4 py-2 text-[11px] text-ink-4">Schedule A describes the structure that stands today, so a difference from it is expected; only Schedule B and the GAD must agree.</div>
          </section>
          {/* the source rows */}
          <section>
            <div className="mb-2 flex items-baseline gap-3"><h2 className="text-[14px] font-semibold text-ink">Where it is written</h2><div className="lane flex-1" /></div>
            <div className="grid gap-2 md:grid-cols-2">
              {c.sources.map((x, i) => (
                <button key={i} disabled={!x.ev} onClick={() => x.ev && openEvidence(x.ev, `${x.doc}: ${x.what}`)} className="flex items-start gap-2.5 rounded-lg border border-rule bg-sheet p-3 text-left enabled:hover:border-reg">
                  <FileText size={16} className="mt-0.5 shrink-0 text-ink-3" />
                  <span className="min-w-0"><span className="block text-[12.5px] font-semibold text-ink">{x.doc} · {x.what}</span>
                    <span className="num block text-[11.5px] text-ink-3">{x.design_ch ? `existing ${fmtCh(x.ch)} → design ${fmtCh(x.design_ch)}` : fmtCh(x.ch)}{x.ev?.page ? ` · p.${x.ev.page}` : ''}</span>
                    {x.ev?.row_text && <span className="mt-1 block truncate font-mono text-[11px] text-ink-2">{x.ev.row_text}</span>}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="grid gap-2 sm:grid-cols-2">
            <Fact label="Cross-section here" value={c.tcs ? `${c.tcs.tcs}` : '—'} sub={c.tcs ? c.tcs.desc : 'No TCS covers this chainage'} onClick={c.tcs?.ev ? () => openEvidence(c.tcs!.ev!, c.tcs!.tcs) : undefined} />
            <Fact label="Land at the site" value={c.land ? c.land.text : '—'} sub={c.land ? `Schedule A, existing ${fmtCh(c.land.existing_ch)}` : 'Not in Schedule A’s land table'} onClick={c.land?.ev ? () => openEvidence(c.land!.ev!, 'Land use') : undefined} />
            {c.gad.map((g, i) => <Fact key={i} label="General arrangement drawing" value={`${g.drawing_no ?? 'Sheet'}${g.revision ? ` · ${g.revision}` : ''}`} sub={[g.date, g.foundation && `${g.foundation.toLowerCase()} foundation`, g.deck_level && `deck ${g.deck_level} m`].filter(Boolean).join(' · ')} />)}
            {!c.gad.length && <Fact label="General arrangement drawing" value="None found" sub="No GAD sheet in the package at this chainage" />}
          </section>
          <section>
            <div className="mb-2 flex items-baseline gap-3"><h2 className="text-[14px] font-semibold text-ink">Findings about this structure</h2><div className="lane flex-1" /><span className="num text-[12px] text-ink-3">{c.findings.length}</span></div>
            <Finds list={c.findings} empty="No finding points at this structure." />
          </section>
          {c.around.length > 0 && <section>
            <div className="mb-2 flex items-baseline gap-3"><h2 className="text-[14px] font-semibold text-ink">On the stretch it sits in</h2><div className="lane flex-1" /><span className="num text-[12px] text-ink-3">{c.around.length}</span></div>
            <Finds list={c.around} empty="" muted />
          </section>}
        </div>
      </div>
    </motion.div>
  )
}

/** the structure in elevation, drawn from its spans: deck, piers, and the clearance where it is an underpass */
function Elevation({ s }: { s: Card['structure'] }) {
  const spans = s.spans?.length ? s.spans.flatMap(([n, l]) => Array.from({ length: n }, () => l)) : s.length ? [s.length] : []
  const total = spans.reduce((a, b) => a + b, 0)
  if (!total) return null
  const W = 760, pad = 40, sc = Math.min((W - 2 * pad) / total, 26), w = total * sc, x0 = (W - w) / 2
  const culvert = s.kind.includes('culvert'), under = ['vup', 'lvup', 'pup'].includes(s.kind)
  const deckY = 54, ground = 150, h = culvert ? 40 : under ? 70 : 82
  const starts = spans.map((_, i) => x0 + spans.slice(0, i).reduce((a, b) => a + b, 0) * sc), xEnd = x0 + w
  return (
    <section className="rounded-xl bg-night p-4">
      <div className="flex items-baseline justify-between"><span className="label !text-white/60">Elevation from the stated spans · not to drawing scale vertically</span><span className="num text-[12px] text-white/70">{spans.length} span{spans.length > 1 ? 's' : ''} · {total.toFixed(1)} m</span></div>
      <svg viewBox={`0 0 ${W} 190`} className="mt-2 w-full">
        <rect x={0} y={ground} width={W} height={40} fill="#2b2622" />
        <line x1={0} x2={W} y1={ground} y2={ground} stroke="#57534e" />
        {!culvert && !under && <path d={`M ${x0} ${ground} Q ${W / 2} ${ground + 34} ${x0 + w} ${ground}`} fill="#2a6f97" fillOpacity={0.45} />}
        <rect x={x0 - 30} y={deckY} width={w + 60} height={10} fill="#a8a29e" />
        <line x1={x0 - 30} x2={x0 + w + 30} y1={deckY - 1} y2={deckY - 1} stroke="#f2b705" strokeDasharray="12 9" strokeWidth={1.5} />
        {spans.map((l, i) => {
          const a = starts[i]
          return (
            <g key={i}>
              <motion.rect initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: i * 0.03 }} style={{ transformOrigin: `0 ${ground}px` }} x={a - 4} y={deckY + 10} width={8} height={ground - deckY - 10} fill="#d6d3d1" />
              <text x={a + l * sc / 2} y={deckY + 26} textAnchor="middle" className="num fill-white/80 text-[10.5px]">{l.toFixed(l % 1 ? 2 : 0)} m</text>
            </g>
          )
        })}
        <rect x={xEnd - 4} y={deckY + 10} width={8} height={ground - deckY - 10} fill="#d6d3d1" />
        {s.clearance && <g><line x1={x0 + w / 2} x2={x0 + w / 2} y1={deckY + 12} y2={ground - 2} stroke="#f2b705" markerEnd="url(#ar)" markerStart="url(#ar)" />
          <text x={x0 + w / 2 + 6} y={(deckY + ground) / 2 + 4} className="num fill-saf text-[11px] font-semibold">{s.clearance} m clear</text></g>}
        <defs><marker id="ar" viewBox="0 0 10 10" refX="5" refY="5" markerWidth={5} markerHeight={5} orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#f2b705" /></marker></defs>
        <text x={8} y={deckY + 4} className="fill-white/40 text-[10px]">{h ? 'deck' : ''}</text>
      </svg>
    </section>
  )
}

function Finds({ list, empty, muted }: { list: Find[]; empty: string; muted?: boolean }) {
  if (!list.length) return <div className="rounded-lg border border-dashed border-rule-2 px-3 py-3 text-[12px] text-ink-3">{empty}</div>
  return (
    <ul className="space-y-1.5">
      {list.map(f => (
        <li key={f.id}><a href={`/observations?id=${f.id}`} className={`block rounded-lg border border-rule p-2.5 hover:border-rule-2 ${muted ? 'bg-sheet-2' : 'bg-sheet'}`} style={{ borderLeft: `4px solid ${SEV_HEX[f.severity as keyof typeof SEV_HEX] ?? '#a39b8f'}` }}>
          <div className="flex items-baseline gap-2 text-[10.5px]"><span className="num font-bold text-ink-3">{f.rule}</span><span className="font-semibold" style={{ color: SEV_HEX[f.severity as keyof typeof SEV_HEX] }}>{f.severity}</span><span className="num ml-auto text-ink-4">{f.to !== f.from ? `${fmtCh(f.from)}–${fmtCh(f.to)}` : fmtCh(f.from)}</span></div>
          <div className="mt-0.5 text-[12.5px] leading-snug text-ink">{f.title}</div>
        </a></li>
      ))}
    </ul>
  )
}

const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) =>
  <button onClick={onClick} className={`rounded-full px-2.5 py-0.5 text-[11.5px] ${on ? 'bg-ink text-white' : 'bg-sheet text-ink-2 hover:bg-rule'}`}>{children}</button>

function Fact({ label, value, sub, onClick }: { label: string; value: string; sub?: string; onClick?: () => void }) {
  return (
    <button disabled={!onClick} onClick={onClick} className="rounded-xl border border-rule bg-sheet p-3 text-left enabled:hover:border-reg">
      <div className="text-[11px] text-ink-4">{label}</div>
      <div className="mt-0.5 text-[14px] font-semibold text-ink">{value}</div>
      {sub && <div className="mt-0.5 text-[11.5px] leading-snug text-ink-3">{sub}</div>}
    </button>
  )
}
