import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { CirclePlay, Route, Search, type LucideIcon } from 'lucide-react'
import { useStore } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { LAUNCHER, NAV } from './nav'
import { SevGlyph } from './Severity'
import { TWINS } from '@/twins/kinds'

interface Hit { key: string; group: string; label: string; sub?: string; icon?: LucideIcon; glyph?: React.ReactNode; run: () => void }

/** ⌘K: jump to any page, twin, corridor or finding. */
export function Palette() {
  const { palette, setPalette } = useUi()
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(!useUi.getState().palette) } }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [setPalette])
  return palette ? <Panel close={() => setPalette(false)} /> : null
}

function Panel({ close }: { close: () => void }) {
  const nav = useNavigate()
  const { corridors, setCorridor, review } = useStore()
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const all = useMemo<Hit[]>(() => [
    { key: 'tour', group: 'Pages', label: 'Start the guided tour', sub: 'Nine stops through the app', icon: CirclePlay, run: () => useUi.getState().setTour(0) },
    { key: LAUNCHER.to, group: 'Pages', label: LAUNCHER.label, sub: LAUNCHER.sub, icon: LAUNCHER.icon, run: () => nav(LAUNCHER.to) },
    ...NAV.flatMap(g => g.items).map(n => ({ key: n.to, group: 'Pages', label: n.label, sub: n.sub, icon: n.icon, run: () => nav(n.to) })),
    ...TWINS.map(t => ({ key: t.key, group: 'Twins', label: t.name, sub: t.ask, icon: t.icon, run: () => nav(`/twins/${t.key}`) })),
    ...corridors.map(c => ({ key: c.id, group: 'Corridors', label: c.name, sub: c.state, icon: Route, run: () => setCorridor(c.id) })),
    ...(review?.observations ?? []).map(o => ({ key: o.id, group: 'Findings', label: o.title, sub: `${o.rule_id} · ${o.severity_final}`, glyph: <SevGlyph s={o.severity_final} size={11} />, run: () => nav(`/observations?obs=${o.id}`) })),
  ], [corridors, review, nav, setCorridor])
  const hits = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return words.length ? all.filter(h => { const t = `${h.label} ${h.sub ?? ''} ${h.group}`.toLowerCase(); return words.every(w => t.includes(w)) }).slice(0, 40) : all.filter(h => h.group !== 'Findings')
  }, [all, q])
  useEffect(() => setI(0), [q])
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [i])
  const go = (h?: Hit) => { if (h) { close(); h.run() } }
  return (
    <div className="fixed inset-0 z-[70] bg-night/45 p-4 pt-[12vh]" onMouseDown={close}>
      <motion.div role="dialog" aria-modal aria-label="Go to" initial={{ opacity: 0, y: -10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.16 }} onMouseDown={e => e.stopPropagation()}
        className="mx-auto flex max-h-[62vh] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-rule bg-sheet shadow-[0_30px_80px_rgba(12,8,50,0.35)]">
        <label className="flex items-center gap-3 border-b border-rule px-4">
          <Search size={17} className="text-ink-3" />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Find a page, twin, corridor or finding" aria-label="Find" role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={hits[i] ? `pal-${i}` : undefined}
            className="h-[52px] flex-1 bg-transparent text-[15px] text-ink outline-none"
            onKeyDown={e => {
              if (e.key === 'Escape') close()
              else if (e.key === 'Tab') e.preventDefault()
              else if (e.key === 'ArrowDown') { e.preventDefault(); setI(v => Math.min(hits.length - 1, v + 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI(v => Math.max(0, v - 1)) }
              else if (e.key === 'Enter') go(hits[i])
            }} />
          <kbd className="rounded border border-rule px-1.5 text-[11px] text-ink-3">esc</kbd>
        </label>
        <div ref={list} id="palette-list" role="listbox" className="min-h-0 overflow-y-auto p-1.5">
          {hits.map((h, k) => (
            <div key={h.group + h.key}>
              {h.group !== hits[k - 1]?.group && <div className="px-3 pb-1 pt-2.5 text-[11.5px] font-semibold text-ink-3">{h.group}</div>}
              <div id={`pal-${k}`} role="option" aria-selected={k === i} onMouseMove={() => setI(k)} onClick={() => go(h)} className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${k === i ? 'bg-reg-tint' : ''}`}>
                <span className="grid w-5 place-items-center text-reg">{h.icon ? <h.icon size={16} /> : h.glyph}</span>
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">{h.label}</span>
                {h.sub && <span className="max-w-[45%] truncate text-[12px] text-ink-3">{h.sub}</span>}
              </div>
            </div>
          ))}
          {!hits.length && <p className="px-3 py-6 text-center text-[13px] text-ink-3">Nothing matches “{q}”. Try a rule such as TEC-01, or a page name.</p>}
        </div>
      </motion.div>
    </div>
  )
}
