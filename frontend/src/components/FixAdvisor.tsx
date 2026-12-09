import { T } from './Common'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Check, FileText, Info, Minus, Play, Plus, Search, Clapperboard } from 'lucide-react'
import { api, type Fix, type FixOption, type Observation, type Severity, type Tone } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtRange } from '@/lib/fmt'
import { SevBadge, SevGlyph } from '@/components/Severity'

const EASE = [0.16, 1, 0.3, 1] as const
const TONE_TEXT: Record<Tone, string> = { good: 'text-ok', bad: 'text-crit', neutral: 'text-ink-2', info: 'text-reg' }
const SEV_RANK: Record<Severity, number> = { Critical: 0, Major: 1, Minor: 2, Advisory: 3 }
type Filter = 'road' | 'serious' | 'all'
const FILTERS: [Filter, string][] = [['road', 'On the road'], ['serious', 'Critical & major'], ['all', 'All']]

/**
 * Fix mode of the advisor: pick a DPR finding, compare the ways to resolve it side by side,
 * then play the story on the twin. Every figure comes from /api/fix (screening estimates).
 */
export function FixAdvisor({ obsId, onPick }: { obsId: string | null; onPick: (id: string) => void }) {
  const review = useStore(s => s.review)
  const [cover, setCover] = useState<Record<string, boolean>>({})
  useEffect(() => { api.fixCoverage().then(setCover).catch(() => {}) }, [review?.summary.checks])
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('road')

  const all = useMemo(() => [...(review?.observations ?? [])].sort((a, b) =>
    (SEV_RANK[a.severity_final] ?? 9) - (SEV_RANK[b.severity_final] ?? 9) || (a.ch_from ?? 1e12) - (b.ch_from ?? 1e12)), [review])
  const list = useMemo(() => all.filter(o =>
    (filter === 'all' || (filter === 'road' ? cover[o.id] : o.severity_final === 'Critical' || o.severity_final === 'Major')) &&
    (!q || `${o.title} ${o.rule_id} ${o.rule_title}`.toLowerCase().includes(q.toLowerCase()))), [all, filter, cover, q])

  // the URL's finding wins; otherwise the first one in the list
  const sel = obsId ?? list[0]?.id ?? null
  useEffect(() => { if (!obsId && list[0]) onPick(list[0].id) }, [obsId, list]) // eslint-disable-line react-hooks/exhaustive-deps
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => { listRef.current?.querySelector(`[data-id="${sel}"]`)?.scrollIntoView({ block: 'nearest' }) }, [sel, filter])

  const cache = useRef(new Map<string, Fix>())
  const [fix, setFix] = useState<Fix | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!sel) return
    setErr(null)
    const hit = cache.current.get(sel)
    if (hit) { setFix(hit); return }
    let dead = false
    api.fix(sel).then(f => { cache.current.set(sel, f); if (!dead) setFix(f) }).catch(e => !dead && setErr(String(e)))
    return () => { dead = true }
  }, [sel])

  if (!review) return <div className="p-6 text-[13px] text-ink-3">Loading the findings…</div>

  return (
    <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
      {/* finding picker */}
      <aside className="panel flex min-h-0 flex-col overflow-hidden">
        <div className="border-b border-rule p-3">
          <div className="relative"><Search size={14} className="absolute left-2.5 top-[9px] text-ink-3" />
            <input className="field w-full !pl-8" placeholder="Search findings…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search findings" /></div>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-[9px] bg-sheet-2 p-1" role="radiogroup" aria-label="Which findings">
            {FILTERS.map(([k, l]) => (
              <button key={k} role="radio" aria-checked={filter === k} onClick={() => setFilter(k)}
                className={`relative rounded-[7px] px-1.5 py-1 text-[11.5px] font-semibold transition-colors ${filter === k ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}>
                {filter === k && <motion.span layoutId="fix-filter" className="absolute inset-0 rounded-[7px] border border-rule bg-sheet shadow-[0_1px_2px_#0000000f]" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
                <span className="relative">{l}</span>
              </button>
            ))}
          </div>
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
          {list.map(o => <PickRow key={o.id} o={o} on={o.id === sel} story={!!cover[o.id]} onClick={() => onPick(o.id)} />)}
          {list.length === 0 && <div className="px-4 py-10 text-center text-[12.5px] text-ink-3"><T>No finding matches.</T></div>}
        </div>
        <div className="flex items-center gap-1.5 border-t border-rule px-3 py-2 text-[11px] text-ink-3">
          <Clapperboard size={12} className="text-reg" /> can be played on the twin · <span className="num">{list.length}</span> shown
        </div>
      </aside>

      {/* the fix */}
      <section className="flex min-h-0 flex-col gap-3">
        {err && <div className="panel border-crit/40 bg-crit-tint p-3 text-[13px] text-crit">Could not work out a fix: {err}</div>}
        {!fix && !err && <div className="panel grid flex-1 place-items-center text-[13px] text-ink-3">Working out the fix…</div>}
        {fix && <FixBody key={fix.obs.id} fix={fix} />}
      </section>
    </div>
  )
}

function PickRow({ o, on, story, onClick }: { o: Observation; on: boolean; story: boolean; onClick: () => void }) {
  return (
    <button data-id={o.id} onClick={onClick} aria-current={on || undefined}
      className={`relative block w-full border-b border-rule py-2.5 pl-9 pr-3 text-left ${on ? 'bg-reg-tint' : 'hover:bg-reg-wash'}`}>
      <span className="absolute left-3.5 top-[13px]"><SevGlyph s={o.severity_final} size={10} /></span>
      <div className="flex items-center gap-2 text-[11px] text-ink-3">
        <span className="font-mono">{o.rule_id}</span>
        {o.ch_from !== null && <span className="ch">{fmtRange(o.ch_from, o.ch_to)}</span>}
        <span className="ml-auto flex items-center gap-1.5">
          {o.status !== 'pending_review' && <Check size={12} className="text-stamp" aria-label="Test-checked" />}
          {story ? <Clapperboard size={12} className="text-reg" aria-label="Has a twin story" /> : <FileText size={12} className="text-ink-4" aria-label="Document finding" />}
        </span>
      </div>
      <div className="mt-0.5 line-clamp-2 text-[12.5px] font-medium leading-snug text-ink">{o.title}</div>
    </button>
  )
}

function FixBody({ fix }: { fix: Fix }) {
  const nav = useNavigate()
  const [basis, setBasis] = useState(false)
  const playable = !!fix.story
  return (
    <>
      {/* what the finding is and what we suggest */}
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE }} className="panel shrink-0 p-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-ink-3">
          <SevBadge s={fix.obs.severity_final} />
          <span className="font-mono">{fix.obs.rule_id}</span>
          <span className="truncate">{fix.obs.rule_title}</span>
          {fix.obs.ch_from !== null && <span className="ch text-ink-2">{fmtRange(fix.obs.ch_from, fix.obs.ch_to)}</span>}
          <span className="ml-auto chip">{fix.obs.clause}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-3">
          <div className="min-w-[280px] flex-1">
            <h2 className="text-[19px] font-semibold leading-snug tracking-[-0.01em] text-ink">{fix.title}</h2>
            <p className="mt-1 max-w-[70ch] text-[13px] leading-relaxed text-ink-2" title={fix.obs.observation}>{fix.summary}</p>
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-2">
            <button className="btn btn-primary" disabled={!playable} onClick={() => nav(`/story/${fix.obs.id}`)}
              title={playable ? 'Fly to the place on the twin and walk through the change' : 'This finding is about the documents, not a place on the road'}>
              <Play size={14} />Play the story on the twin
            </button>
            <Link className="btn btn-sm justify-center" to={`/observations?obs=${fix.obs.id}`}><T>Open the finding</T></Link>
          </div>
        </div>
        {fix.numbers.length > 0 && (
          <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
            {fix.numbers.slice(0, 4).map(n => (
              <div key={n.label} className="bg-sheet px-3 py-2">
                <dt className="label">{n.label}</dt>
                <dd className={`num mt-0.5 text-[16px] font-semibold tracking-[-0.01em] ${n.tone === 'neutral' ? 'text-ink' : TONE_TEXT[n.tone]}`}>{n.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </motion.div>

      {/* the options side by side */}
      <div className="panel relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 border-b border-rule px-4 py-2.5">
          <div className="text-[13px] font-semibold text-ink">Ways to resolve it</div>
          <span className="text-[12px] text-ink-3">· {fix.options.length} options compared with the DPR as drawn</span>
          <span className="sim-tag ml-auto"><T>Screening estimate</T></span>
          <button className="btn btn-ghost btn-sm" aria-expanded={basis} onClick={() => setBasis(v => !v)}><Info size={13} />Basis</button>
        </div>
        <AnimatePresence>
          {basis && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2, ease: EASE }}
              className="absolute right-3 top-11 z-10 max-h-[60%] w-[380px] overflow-y-auto rounded-xl border border-rule bg-sheet p-3.5 text-[12px] leading-relaxed text-ink-2 shadow-[0_12px_32px_rgba(24,33,45,0.16)]">
              <div className="text-[12.5px] font-semibold text-ink">How these figures are worked out</div>
              <ul className="mt-1.5 space-y-1">
                {fix.basis.map((b, i) => <li key={i} className="flex gap-2"><span className="text-ink-4">–</span>{b}</li>)}
                <li className="flex gap-2 text-ink-3"><span className="text-ink-4">–</span>{fix.rates_note}</li>
              </ul>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="min-h-0 flex-1 overflow-auto">
          <Matrix options={fix.options} />
        </div>
        <div className="flex shrink-0 items-start gap-2 border-t border-rule bg-ok-tint/40 py-2.5 pl-4 pr-[150px] text-[12.5px] text-ink-2">
          <Check size={14} className="mt-[2px] shrink-0 text-ok" />
          <span><b className="text-ink">Why we suggest {fix.options.find(o => o.recommended)?.label ?? 'this'}:</b> {fix.recommendation.why}</span>
        </div>
      </div>
    </>
  )
}

/** effects as rows, the DPR and each option as columns */
function Matrix({ options }: { options: FixOption[] }) {
  const rows = useMemo(() => {
    const seen: { label: string; note: string; before: string }[] = []
    for (const o of options) for (const e of o.effects) if (!seen.some(r => r.label === e.label)) seen.push({ label: e.label, note: e.note, before: e.before })
    return seen
  }, [options])
  const col = (o: FixOption) => (o.recommended ? 'bg-ok-tint/50' : '')
  const cols = `minmax(190px,1.1fr) minmax(96px,0.55fr) repeat(${options.length}, minmax(170px,1fr))`
  return (
    <div className="min-w-[680px] text-[12.5px]">
      {/* column heads */}
      <div className="sticky top-0 z-[1] grid border-b border-rule bg-sheet" style={{ gridTemplateColumns: cols }}>
        <div className="px-4 py-2.5" />
        <div className="px-3 py-2.5"><div className="label">DPR as drawn</div></div>
        {options.map((o, i) => (
          <motion.div key={o.key} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.05, duration: 0.3, ease: EASE }}
            className={`px-3 py-2.5 ${col(o)}`}>
            <div className="flex items-start gap-1.5">
              <span className="font-semibold leading-snug text-ink">{o.label}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
              {o.recommended && <span className="chip border-ok/30 bg-ok-tint text-ok"><Check size={11} />Suggested</span>}
              <span className="text-ink-3">{o.verdict}</span>
            </div>
          </motion.div>
        ))}
      </div>
      {rows.map(r => (
        <div key={r.label} className="grid border-b border-rule" style={{ gridTemplateColumns: cols }}>
          <div className="px-4 py-2">
            <div className="font-medium text-ink">{r.label}</div>
            {r.note && <div className="mt-0.5 text-[11px] leading-snug text-ink-4">{r.note}</div>}
          </div>
          <div className="num px-3 py-2 text-ink-2">{r.before}</div>
          {options.map(o => {
            const e = o.effects.find(x => x.label === r.label)
            return (
              <div key={o.key} className={`num px-3 py-2 ${col(o)}`}>
                {e ? <span className={`font-semibold ${TONE_TEXT[e.tone]}`}>{e.after}</span> : <span className="text-ink-4">—</span>}
              </div>
            )
          })}
        </div>
      ))}
      <div className="grid border-b border-rule" style={{ gridTemplateColumns: cols }}>
        <div className="px-4 py-2 font-medium text-ink"><T>Indicative cost</T></div>
        <div className="num px-3 py-2 text-ink-3">—</div>
        {options.map(o => <div key={o.key} className={`num px-3 py-2 font-semibold text-ink ${col(o)}`}>{o.cost_cr > 0 ? `₹${o.cost_cr.toFixed(2)} Cr` : 'Nil'}</div>)}
      </div>
      <div className="grid" style={{ gridTemplateColumns: cols }}>
        <div className="px-4 py-2.5 font-medium text-ink">Gains and costs</div>
        <div className="px-3 py-2.5" />
        {options.map(o => (
          <div key={o.key} className={`space-y-1 px-3 py-2.5 text-[12px] leading-snug ${col(o)}`}>
            {o.pros.map((p, i) => <div key={'p' + i} className="flex gap-1.5 text-ink-2"><Plus size={12} className="mt-[2px] shrink-0 text-ok" />{p}</div>)}
            {o.cons.map((c, i) => <div key={'c' + i} className="flex gap-1.5 text-ink-2"><Minus size={12} className="mt-[2px] shrink-0 text-crit" />{c}</div>)}
          </div>
        ))}
      </div>
    </div>
  )
}
