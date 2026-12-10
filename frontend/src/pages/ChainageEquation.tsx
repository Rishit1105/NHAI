import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Offline, openEvidence } from '@/components/Common'
import { useStore } from '@/lib/store'
import { useJson } from '@/twins/shared'
import { fmtCh } from '@/lib/fmt'
import type { Evidence } from '@/lib/api'

interface Anchor { ex: number; de: number; what: string; offset: number; ev: Evidence[] }
interface Stretch { ex_from: number; ex_to: number; from: number; to: number; existing_m: number; design_m: number; change_m: number; kind: 'widening' | 'realignment' | 'bypass'; name: string; odd: boolean }
interface Rec { what: string; existing: number; design: number | null; on_realigned: boolean; raw_match: { ch: number; list: string } | null; match: { ch: number; list: string; gap: number } | null; raw_same: boolean; same: boolean; ev?: Evidence; match_ev?: Evidence }
interface Data { anchors: Anchor[]; stretches: Stretch[]; lengths: { schedule_a: number | null; schedule_b: number | null }
  reconcile: { rows: Rec[]; near_m: number; count: number; on_realigned: number; checked: number; matched_raw_same: number; matched_same: number } | null; synthetic: boolean }

const KIND = { widening: { fill: '#57534e', label: 'Existing road widened' }, realignment: { fill: '#0b6b3a', label: 'Realignment' }, bypass: { fill: '#2a6f97', label: 'Bypass' } }
const LIST: Record<string, string> = { new_major_bridges: 'new major bridge', new_minor_bridges: 'new minor bridge', recon_bridges: 'bridge to reconstruct', recon_culverts: 'culvert to reconstruct', new_box_culverts: 'new box culvert', new_pipe_culverts: 'new pipe culvert' }
const W = 1200, H = 150

export default function ChainageEquation() {
  const { corridorId, uploadId } = useStore()
  const q = useJson<Data>(`/api/chainage-equation?cid=${uploadId ?? corridorId}`)
  const [filter, setFilter] = useState<'all' | 'found' | 'kind' | 'missing' | 'realigned'>('missing')
  const rows = useMemo(() => (q.data?.reconcile?.rows ?? []).filter(r =>
    filter === 'all' ? true : filter === 'realigned' ? r.on_realigned : r.on_realigned ? false : filter === 'found' ? r.same : filter === 'kind' ? !!r.match && !r.same : !r.match), [q.data, filter])
  if (q.error) return <div className="px-6 pt-6"><Offline what="the chainage equation" /></div>
  const d = q.data
  if (!d) return <div className="px-6 pt-6"><div className="skeleton h-[520px]" /></div>
  const a = d.anchors, rc = d.reconcile
  if (a.length < 2 || !rc) return <div className="px-6 pt-6 text-[13px] text-ink-2">This DPR does not state both an existing and a design chainage anywhere, so no equation can be built.</div>

  const x0 = a[0].ex, x1 = a[a.length - 1].ex
  const X = (ex: number) => ((ex - x0) / Math.max(1, x1 - x0)) * W
  const offs = a.map(p => p.offset), lo = Math.min(...offs, 0), hi = Math.max(...offs, 0), pad = Math.max(50, (hi - lo) * 0.15)
  const Y = (o: number) => 20 + (1 - (o - (lo - pad)) / ((hi + pad) - (lo - pad))) * (H - 40)
  const pct = (n: number) => `${Math.round(n / Math.max(1, rc.checked) * 100)}%`
  const counts = { found: rc.matched_same, kind: rc.rows.filter(r => !r.on_realigned && r.match && !r.same).length, missing: rc.rows.filter(r => !r.on_realigned && !r.match).length, realigned: rc.on_realigned, all: rc.count }

  return (
    <div className="px-6 pb-20 pt-5">
      <header className="flex flex-wrap items-end gap-x-8 gap-y-2">
        <div className="min-w-[280px] flex-1">
          <div className="label">Chainage equation</div>
          <h1 className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink">Existing km {fmtCh(a[0].ex)} is design {fmtCh(a[0].de)}: the two schedules count from different stones</h1>
          <p className="mt-1 max-w-[900px] text-[13px] leading-relaxed text-ink-2">Schedule A lists the site in the existing road’s chainage; Schedule B and the drawings use design chainage. The DPR states both at {a.length} points: the project ends and each end of a realignment or bypass. Between them the road is widened in place, so the conversion is a straight line. With it, Schedule A’s existing structures can be found again in Schedule B.</p>
        </div>
        {d.synthetic && <span className="rounded-full bg-saf px-3 py-1 text-[11.5px] font-semibold text-ink">Synthetic example DPR</span>}
      </header>

      <div className="mt-5 grid gap-5 2xl:grid-cols-[1fr_420px]">
        {/* offset along the road */}
        <section className="rounded-xl bg-night p-4">
          <div className="flex items-baseline gap-3"><span className="label !text-white/60">Design minus existing, along the existing road</span><span className="ml-auto flex gap-3 text-[11px] text-white/70">{Object.entries(KIND).map(([k, v]) => <span key={k} className="flex items-center gap-1"><span className="h-2 w-4 rounded-sm" style={{ background: v.fill }} />{v.label}</span>)}</span></div>
          <svg viewBox={`-70 0 ${W + 90} ${H + 96}`} className="mt-2 w-full" role="img" aria-label="Chainage offset along the corridor">
            {[lo - pad, (lo + hi) / 2, hi + pad].map((o, i) => <g key={i}><line x1={0} x2={W} y1={Y(o)} y2={Y(o)} stroke="#fff" strokeOpacity={0.07} /><text x={-8} y={Y(o) + 4} textAnchor="end" className="num fill-white/50 text-[10px]">{Math.round(o)} m</text></g>)}
            {d.stretches.map((s, i) => <rect key={i} x={X(s.ex_from)} y={H + 2} width={Math.max(2, X(s.ex_to) - X(s.ex_from))} height={14} fill={KIND[s.kind].fill} stroke="#1c1917" />)}
            <motion.polyline points={a.map(p => `${X(p.ex)},${Y(p.offset)}`).join(' ')} fill="none" stroke="#f2b705" strokeWidth={2.5} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1 }} />
            {a.map((p, i) => { const tight = i > 0 && X(p.ex) - X(a[i - 1].ex) < 70, dy = tight ? 26 : 0, up = tight ? 14 : 0; return (
              <g key={i} className="cursor-pointer" onClick={() => p.ev[0] && openEvidence(p.ev, p.what)}>
                <circle cx={X(p.ex)} cy={Y(p.offset)} r={6} fill="#fff" stroke="#f2b705" strokeWidth={2.5} />
                <text x={X(p.ex)} y={Y(p.offset) - 12 - up} textAnchor={i === 0 ? 'start' : i === a.length - 1 ? 'end' : 'middle'} className="num fill-white text-[11px] font-semibold">{p.offset > 0 ? '+' : ''}{p.offset} m</text>
                <text x={X(p.ex)} y={H + 34 + dy} textAnchor={i === 0 ? 'start' : i === a.length - 1 ? 'end' : 'middle'} className="num fill-white/80 text-[10px]">{fmtCh(p.ex)}</text>
                <text x={X(p.ex)} y={H + 48 + dy} textAnchor={i === 0 ? 'start' : i === a.length - 1 ? 'end' : 'middle'} className="fill-white/50 text-[9.5px]">{p.what}</text>
              </g>
            ) })}
          </svg>
          <div className="mt-1 text-[11px] text-white/50">Click a point to open the schedule rows it comes from. Project length: Schedule A {d.lengths.schedule_a} km · Schedule B {d.lengths.schedule_b} km.</div>
        </section>

        {/* the equation as a table */}
        <section className="rounded-xl border border-rule bg-sheet p-4">
          <div className="label">The equation, stretch by stretch</div>
          <table className="mt-2 w-full text-[12px]">
            <thead><tr className="text-left text-ink-4"><th className="py-1 font-medium">Stretch</th><th className="font-medium">Existing</th><th className="font-medium">Design</th><th className="text-right font-medium">Length change</th></tr></thead>
            <tbody>{d.stretches.map((s, i) => (
              <tr key={i} className={`border-t border-rule ${s.odd ? 'bg-crit-tint/50' : ''}`}>
                <td className="py-1.5"><span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: KIND[s.kind].fill }} />{s.name}</td>
                <td className="num text-ink-2">{fmtCh(s.ex_from)}–{fmtCh(s.ex_to)}</td>
                <td className="num text-ink-2">{fmtCh(s.from)}–{fmtCh(s.to)}</td>
                <td className={`num text-right ${s.change_m < 0 ? 'text-ok' : s.change_m > 0 ? 'text-major-ink' : 'text-ink-3'}`}>{s.change_m > 0 ? '+' : ''}{s.change_m} m</td>
              </tr>))}
            </tbody>
          </table>
          <p className="mt-2 text-[11.5px] leading-snug text-ink-3">A widened stretch whose design length differs from the existing one by more than 10 %, or runs backwards, is shaded: the anchors may be misprinted.</p>
        </section>
      </div>

      {/* structures found again */}
      <section className="mt-5">
        <div className="grid gap-3 md:grid-cols-3">
          <Big n={rc.matched_raw_same} of={rc.checked} label="found by raw chainage" sub={`a structure of the same kind within ${rc.near_m} m of the same number`} tone="text-ink-3" />
          <Big n={rc.matched_same} of={rc.checked} label="found through the equation" sub={`${pct(rc.matched_same)} of Schedule A's existing bridges and culverts on the widened road`} tone="text-ok" />
          <Big n={counts.missing} of={rc.checked} label="with nothing in Schedule B" sub="no proposal within reach after conversion: ask the consultant what happens to them" tone={counts.missing ? 'text-crit' : 'text-ok'} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {([['missing', 'Nothing in Schedule B'], ['kind', 'Found as another kind'], ['found', 'Found'], ['realigned', 'On realigned stretch'], ['all', 'All']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1 text-[12px] ${filter === k ? 'bg-ink text-white' : 'bg-sheet-2 text-ink-2 hover:bg-rule'}`}>{l} <span className="num opacity-70">{counts[k]}</span></button>
          ))}
        </div>
        <div className="mt-2 grid gap-1.5 md:grid-cols-2 2xl:grid-cols-3">
          {rows.map((r, i) => (
            <button key={i} onClick={() => r.ev && openEvidence([r.ev, ...(r.match_ev ? [r.match_ev] : [])], `${r.what} at existing ${fmtCh(r.existing)}`)}
              className="grid grid-cols-[96px_1fr] items-center gap-3 rounded-lg border border-rule bg-sheet px-3 py-2 text-left text-[12px] hover:border-rule-2">
              <span><span className="block font-semibold text-ink">{r.what}</span><span className="num text-ink-3">ex {fmtCh(r.existing)}</span></span>
              <span className="min-w-0">
                {r.on_realigned ? <span className="text-ink-3">On the realigned stretch: the existing road is left, no counterpart expected</span>
                  : <><span className="num text-ink-2">→ design {fmtCh(r.design)}</span>{' '}
                    {r.match ? <span className={r.same ? 'text-ok' : 'text-major-ink'}>{LIST[r.match.list] ?? r.match.list} at {fmtCh(r.match.ch)} ({r.match.gap > 0 ? '+' : ''}{r.match.gap} m)</span> : <span className="font-semibold text-crit">nothing in Schedule B</span>}
                    {r.raw_match && !r.raw_same && <span className="block truncate text-[11px] text-ink-4">By raw chainage it would have matched a {LIST[r.raw_match.list] ?? r.raw_match.list}, the wrong kind</span>}</>}
              </span>
            </button>
          ))}
          {!rows.length && <div className="rounded-lg border border-dashed border-rule-2 px-3 py-4 text-[12px] text-ink-3">None in this group.</div>}
        </div>
      </section>
    </div>
  )
}

function Big({ n, of, label, sub, tone }: { n: number; of: number; label: string; sub: string; tone: string }) {
  return (
    <div className="rounded-xl border border-rule bg-sheet p-4">
      <div className="flex items-baseline gap-1.5"><span className={`num text-[34px] font-semibold leading-none ${tone}`}>{n}</span><span className="num text-[14px] text-ink-4">/ {of}</span><span className="ml-1 text-[13px] font-semibold text-ink">{label}</span></div>
      <div className="mt-2 h-1.5 overflow-hidden rounded bg-rule"><motion.div className={`h-full ${tone.replace('text-', 'bg-')}`} initial={{ width: 0 }} animate={{ width: `${n / Math.max(1, of) * 100}%` }} transition={{ duration: 0.8 }} /></div>
      <div className="mt-1.5 text-[11.5px] text-ink-3">{sub}</div>
    </div>
  )
}
