import { useMemo, useState } from 'react'
import { Offline, PageHeader } from '@/components/Common'
import { useJson } from '@/twins/shared'

interface N { id: string; kind: 'code' | 'clause' | 'rule' | 'area' | 'document' | 'dpr'; label: string; title?: string; text?: string; degree: number; synthetic?: boolean }
interface E { from: string; to: string; rel: string; weight: number }
interface G { nodes: N[]; edges: E[]; counts: Record<string, number> }

const COLS: { kind: N['kind']; title: string }[] = [{ kind: 'code', title: 'Codes' }, { kind: 'clause', title: 'Clauses' }, { kind: 'rule', title: 'Rules' }, { kind: 'document', title: 'Documents read' }, { kind: 'dpr', title: 'DPRs with findings' }]
const ROW = 17, TOP = 34

/** codes → clauses → rules → documents → DPRs, from what the appraisal already holds */
export default function Graph() {
  const q = useJson<G>('/api/graph')
  const [hover, setHover] = useState<string | null>(null)
  const [pin, setPin] = useState<string | null>(null)
  const g = q.data
  const lay = useMemo(() => {
    if (!g) return null
    const by = (k: N['kind']) => g.nodes.filter(n => n.kind === k)
    const out = (a: string, rel: string) => g.edges.filter(e => e.from === a && e.rel === rel).map(e => e.to)
    // order: codes by name, clauses by code, rules by their clause, documents and DPRs by how much they carry
    const codes = by('code').sort((a, b) => a.label.localeCompare(b.label))
    const clauses = by('clause').sort((a, b) => codes.findIndex(c => out(a.id, 'part of')[0] === c.id) - codes.findIndex(c => out(b.id, 'part of')[0] === c.id) || a.label.localeCompare(b.label))
    const ci = (r: N) => clauses.findIndex(c => out(r.id, 'relies on')[0] === c.id)
    const rules = by('rule').sort((a, b) => ci(a) - ci(b) || a.label.localeCompare(b.label))
    const docs = by('document').sort((a, b) => b.degree - a.degree)
    const dprs = by('dpr').sort((a, b) => b.degree - a.degree)
    const cols = [codes, clauses, rules, docs, dprs]
    const H = TOP + Math.max(...cols.map(c => c.length)) * ROW + 10
    const pos: Record<string, { x: number; y: number; col: number }> = {}
    cols.forEach((c, i) => { const off = (H - TOP - c.length * ROW) / 2; c.forEach((n, j) => { pos[n.id] = { x: i, y: TOP + off + j * ROW + ROW / 2, col: i } }) })
    const edges = g.edges.filter(e => pos[e.from] && pos[e.to] && e.rel !== 'checks')
    return { cols, pos, H, edges }
  }, [g])
  if (q.error) return <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-6"><Offline what="the knowledge graph" /></div>
  if (!g || !lay) return <div className="p-8 text-[13px] text-ink-3">Loading…</div>

  const focus = pin ?? hover
  const near = new Set<string>()
  if (focus) {
    // follow links both ways, so a code lights its clauses, their rules, and where those found something
    const walk = (id: string, dir: 1 | -1, depth: number) => {
      near.add(id); if (!depth) return
      for (const e of lay.edges) {
        if (dir === 1 && e.from === id && lay.pos[e.to].col > lay.pos[id].col) walk(e.to, 1, depth - 1)
        if (dir === 1 && e.to === id && lay.pos[e.from].col > lay.pos[id].col) walk(e.from, 1, depth - 1)
        if (dir === -1 && e.to === id && lay.pos[e.from].col < lay.pos[id].col) walk(e.from, -1, depth - 1)
        if (dir === -1 && e.from === id && lay.pos[e.to].col < lay.pos[id].col) walk(e.to, -1, depth - 1)
      }
    }
    walk(focus, 1, 4); walk(focus, -1, 4)
  }
  const W = 1180, colW = W / 5, X = (c: number) => c * colW + 12
  const sel = g.nodes.find(n => n.id === pin)
  const links = pin ? g.edges.filter(e => e.from === pin || e.to === pin) : []
  const name = (id: string) => g.nodes.find(n => n.id === id)?.label ?? id

  return (
    <div className="mx-auto max-w-[1280px] px-6 pb-24 pt-6">
      <PageHeader title={<><span className="num">{g.counts.rule}</span> rules rest on <span className="num">{g.counts.clause}</span> clauses from <span className="num">{g.counts.code}</span> codes</>}>
        How the appraisal connects: each code's clauses, the rules that rely on them, the documents those rules read, and the DPRs where they found something. Point at any node to follow it; click to pin it.
      </PageHeader>
      <div className="overflow-x-auto"><svg viewBox={`0 0 ${W} ${lay.H}`} className="w-full min-w-[900px]" role="img" aria-label="Knowledge graph" onMouseLeave={() => setHover(null)}>
        {COLS.map((c, i) => <text key={c.kind} x={X(i)} y={16} fontSize={12} fontWeight={600} fill="var(--color-ink-3)">{c.title} <tspan fontWeight={400}>{lay.cols[i].length}</tspan></text>)}
        {lay.edges.map((e, i) => {
          const a = lay.pos[e.from], b = lay.pos[e.to]
          const [p, r] = a.col < b.col ? [a, b] : [b, a]
          const x1 = X(p.col) + colW - 30, x2 = X(r.col) - 4, on = focus && near.has(e.from) && near.has(e.to)
          return <path key={i} d={`M${x1},${p.y} C${(x1 + x2) / 2},${p.y} ${(x1 + x2) / 2},${r.y} ${x2},${r.y}`} fill="none"
            stroke={on ? '#f08c00' : 'var(--color-ink-4)'} strokeOpacity={focus ? (on ? 0.9 : 0.05) : 0.16} strokeWidth={on ? Math.min(3, 0.8 + Math.log2(e.weight + 1) * 0.5) : 0.8} />
        })}
        {lay.cols.flatMap((c, i) => c.map(n => {
          const p = lay.pos[n.id], dim = focus && !near.has(n.id)
          return <g key={n.id} transform={`translate(${X(i)},${p.y})`} opacity={dim ? 0.25 : 1} className="cursor-pointer" onMouseEnter={() => setHover(n.id)} onClick={() => setPin(v => v === n.id ? null : n.id)}>
            <rect x={-8} y={-4} width={8} height={8} fill={n.id === focus ? '#f08c00' : n.kind === 'dpr' ? '#1554c0' : 'var(--color-ink-2)'} />
            <text x={4} y={4} fontSize={11.5} fill="var(--color-ink)" fontWeight={n.id === focus ? 700 : 400}>{(n.kind === 'rule' ? `${n.label} ${n.title ?? ''}` : n.label).slice(0, n.kind === 'rule' ? 30 : 28)}</text>
            <title>{[n.label, n.title, n.text].filter(Boolean).join('\n')}</title>
          </g>
        }))}
      </svg></div>
      {sel && <aside className="plate mt-4 p-4">
        <div className="text-[12px] uppercase tracking-[0.06em] text-ink-3">{sel.kind}</div>
        <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">{sel.label}{sel.title && <span className="font-normal text-ink-2"> · {sel.title}</span>}</h2>
        {sel.text && <p className="mt-1 max-w-[80ch] text-[13px] text-ink-2">{sel.text}</p>}
        <ul className="mt-2 grid gap-x-8 gap-y-0.5 text-[12.5px] text-ink-2 sm:grid-cols-2">{links.map((e, i) => <li key={i}>{e.from === pin ? <>{e.rel} <b className="font-semibold text-ink">{name(e.to)}</b></> : <><b className="font-semibold text-ink">{name(e.from)}</b> {e.rel} this</>}{e.weight > 1 && <span className="num text-ink-3"> ×{e.weight}</span>}</li>)}</ul>
      </aside>}
      <p className="mt-4 max-w-[75ch] text-[12.5px] text-ink-3">Built from the rules, the clause records and the findings already on this machine; nothing is inferred. Clause titles are PRAMAAN's short labels, not the codes' text. DPRs here are synthetic.</p>
    </div>
  )
}
