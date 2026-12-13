import { useState } from 'react'
import { Check, Download, Plus } from 'lucide-react'
import { Empty, Figures, PageHeader, Stat } from '@/components/Common'
import { SEVERITIES, SevBadge, SevGlyph } from '@/components/Severity'
import { toast } from '@/components/Toasts'

const TOKENS = [
  ['Stone canvas', 'bg-paper'], ['Sheet', 'bg-sheet'], ['Rule', 'bg-rule'], ['Asphalt ink', 'bg-ink'],
  ['NH signboard green', 'bg-reg'], ['Km-stone yellow', 'bg-saf'], ['Stamp', 'bg-stamp'],
]

/** every shared component, in the light and the dark theme side by side, from the live CSS (DESIGN.md v3) */
function Board() {
  const [v, setV] = useState('IRC:SP:84')
  return (
    <div className="grid gap-6">
      <section>
        <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Colour</h3>
        <div className="flex flex-wrap gap-2">{TOKENS.map(([n, c]) => <div key={n} className="w-[92px]"><div className={`h-10 rounded-sm border border-rule ${c}`} /><div className="mt-1 text-[11px] text-ink-2">{n}</div></div>)}</div>
      </section>
      <section>
        <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Type</h3>
        <div className="text-[34px] font-semibold leading-none tracking-[-0.035em] text-ink">Every page read.</div>
        <p className="mt-2 max-w-[52ch] text-[14px] leading-relaxed text-ink-2">Body text in DM Sans. Figures use tabular numerals: <span className="num font-semibold text-ink">1,24,580.50</span> and chainage <span className="num font-semibold text-ink">58+720</span>.</p>
        <p className="mt-1 font-mono text-[12px] text-ink-3">JetBrains Mono for codes: IRC:SP:84-2019 Cl. 2.10.2</p>
      </section>
      <section>
        <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Actions and fields</h3>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" onClick={() => toast('Accepted. Logged in the audit record.')}><Check size={14} />Accept</button>
          <button className="btn"><Download size={14} />Download</button>
          <button className="btn btn-stamp">Test-check</button>
          <button className="btn btn-ghost">Cancel</button>
          <button className="btn btn-sm"><Plus size={13} />Small</button>
          <button className="btn" disabled>Disabled</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2"><input className="field w-56" value={v} onChange={e => setV(e.target.value)} aria-label="Example field" />
          <select className="field" aria-label="Example select"><option>Critical</option><option>Major</option></select></div>
      </section>
      <section>
        <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Severity: shape, word and colour together</h3>
        <div className="flex flex-wrap items-center gap-3">{SEVERITIES.map(s => <span key={s} className="flex items-center gap-2"><SevBadge s={s} /><SevGlyph s={s} size={14} /></span>)}</div>
      </section>
      <section>
        <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Figures</h3>
        <Figures><Stat label="Pages read" value="509" sub="of 509" /><Stat label="Values checked" value="9,876" sub="across 21 documents" /></Figures>
      </section>
      <section>
        <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Table</h3>
        <table className="tbl"><thead><tr><th>Rule</th><th>Finding</th><th className="r">In the DPR</th><th className="r">Required</th></tr></thead>
          <tbody><tr><td className="font-mono">TEC-07</td><td>VUP at 58+720 below minimum clearance</td><td className="r num">5.0 m</td><td className="r num">5.5 m</td></tr>
            <tr className="sel"><td className="font-mono">CST-06</td><td>Item 8.04 looks counted twice</td><td className="r num">2</td><td className="r num">1</td></tr></tbody></table>
      </section>
      <section>
        <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Empty state</h3>
        <Empty title="No finding matches." className="!my-0">Clear a filter to see more.</Empty>
      </section>
    </div>
  )
}

export default function DesignLab() {
  return (
    <div className="px-6 py-8 sm:px-10">
      <PageHeader title="Design lab">Every shared component as the app draws it, in both themes. The system is written up in DESIGN.md (v3, road materials); the earlier directions are in docs/design/DIRECTIONS.md.</PageHeader>
      <div className="grid gap-5 xl:grid-cols-2">
        <div className="rounded-sm border border-rule bg-paper p-6"><div className="mb-4 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">Light</div><Board /></div>
        <div className="dark rounded-sm border border-rule bg-paper p-6 text-ink"><div className="mb-4 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">Dark</div><Board /></div>
      </div>
    </div>
  )
}
