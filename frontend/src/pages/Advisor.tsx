import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Check, ChevronDown, Info, Lightbulb, RotateCcw } from 'lucide-react'
import { api, type AdvisorInput, type AdvisorOut, type PavLayer, type TwinState } from '@/lib/api'
import { useStore, usePortfolioPoll } from '@/lib/store'
import { buildParts, STATUS_LABEL } from '@/lib/parts'
import { pct } from '@/lib/fmt'
import { FixAdvisor } from '@/components/FixAdvisor'

const EASE = [0.16, 1, 0.3, 1] as const
const PURPOSE: { k: AdvisorInput['purpose']; label: string; sub: string }[] = [
  { k: 'new', label: 'Build new', sub: 'Pavement design and materials' },
  { k: 'rehab', label: 'Strengthen', sub: 'Worn road: overlay or rebuild' },
  { k: 'repair', label: 'Repair', sub: 'Defects on a sound road' },
]

/**
 * Decision support for building, strengthening or repairing a stretch.
 * Every number on this page comes from /api/advisor: IRC:37-2018 mechanistic checks, IRC:81/82/115 maintenance rules,
 * a 30-year life-cycle cost and an HDM-4 style roughness forecast. Rates are indicative.
 */
export default function Advisor() {
  usePortfolioPoll()
  const [q, setQ] = useSearchParams()
  const cid = q.get('cid') ?? ''
  const pid = q.get('part') ?? ''
  const { corridors, model, live, loadTwin } = useStore()
  useEffect(() => { if (cid) loadTwin(cid) }, [cid, loadTwin])
  const m = cid ? model[cid] : undefined
  // a one-off snapshot of the feed when no twin page has the live socket open
  const [snap, setSnap] = useState<TwinState | null>(null)
  useEffect(() => { setSnap(null); if (cid && !useStore.getState().live[cid]) api.state(cid).then(setSnap).catch(() => {}) }, [cid])
  const st = (cid && live[cid]) || snap
  const parts = useMemo(() => (m ? buildParts(m, st) : []), [m, st])
  const part = parts.find(p => p.pid === pid) ?? null

  const [x, setX] = useState<AdvisorInput | null>(null)
  const [base, setBase] = useState<AdvisorInput | null>(null)
  const [out, setOut] = useState<AdvisorOut | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // prefill from the corridor (climate, lanes, traffic) and the part (embankment height, kind, built or not)
  const partKey = part ? `${part.pid}:${part.progress >= 0.999 ? 1 : 0}` : ''
  useEffect(() => {
    let dead = false
    api.advisorDefaults({ cid: cid || undefined, part: pid || undefined, emb_height: part?.stretch?.emb_height, kind: part?.kind, progress: part ? +part.progress.toFixed(3) : undefined })
      .then(d => { if (!dead) { setX(d); setBase(d) } })
      .catch(e => !dead && setErr(String(e)))
    return () => { dead = true }
  }, [cid, pid, partKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // recompute shortly after the last edit
  useEffect(() => {
    if (!x) return
    setBusy(true)
    const t = setTimeout(() => {
      api.advise(x).then(r => { setOut(r); setErr(null) }).catch(e => setErr(String(e))).finally(() => setBusy(false))
    }, 220)
    return () => clearTimeout(t)
  }, [x])

  const set = <K extends keyof AdvisorInput>(k: K, v: AdvisorInput[K]) => setX(s => (s ? { ...s, [k]: v } : s))
  const corridor = corridors.find(c => c.id === cid)
  const roadParts = parts.filter(p => p.type === 'road')

  const mode: 'fix' | 'design' = q.get('mode') === 'fix' || q.has('obs') ? 'fix' : 'design'
  const obs = q.get('obs')

  return (
    <div className="mx-auto flex h-full max-w-[1440px] flex-col overflow-hidden px-5 pb-4 pt-3.5 lg:px-8">
      <header className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 pb-3">
        {part && mode === 'design' && <Link to={`/part/${cid}/${part.pid}`} className="inline-flex items-center gap-1 text-[12px] text-ink-3 no-underline hover:text-ink"><ArrowLeft size={13} />{part.code}</Link>}
        <h1 className="flex items-center gap-2 text-[19px] font-semibold tracking-[-0.01em] text-ink"><Lightbulb size={18} className="text-reg" />Advisor</h1>
        <div className="grid grid-cols-2 gap-1 rounded-[9px] bg-sheet-2 p-1" role="tablist" aria-label="What the advisor does">
          {([['fix', 'Fix a DPR finding'], ['design', 'Design or repair a stretch']] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={mode === k} onClick={() => setQ(k === 'fix' ? { mode: 'fix' } : {})}
              className={`relative rounded-[7px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${mode === k ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}>
              {mode === k && <motion.span layoutId="adv-mode" className="absolute inset-0 rounded-[7px] border border-rule bg-sheet shadow-[0_1px_2px_#0000000f]" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
              <span className="relative">{l}</span>
            </button>
          ))}
        </div>
        {mode === 'fix'
          ? <p className="text-[12.5px] text-ink-3">Compare the ways to resolve a finding, then watch the change on the twin.</p>
          : (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {(corridor || part) && (
                <span className="hidden items-center gap-1.5 text-[11.5px] text-ink-3 xl:flex">Prefilled from
                  {corridor && <span className="chip">{corridor.ref} · {corridor.state}</span>}
                  {part && <span className="chip">{part.code} · {STATUS_LABEL[part.status]} {pct(part.progress, 0)}</span>}
                  {part?.stretch && <span className="chip">Embankment {part.stretch.emb_height.toFixed(1)} m</span>}
                </span>
              )}
              <select className="field" value={cid} onChange={e => setQ(e.target.value ? { cid: e.target.value } : {})} aria-label="Corridor">
                <option value="">Any corridor (generic)</option>
                {corridors.map(c => <option key={c.id} value={c.id}>{c.ref} · {c.name}</option>)}
              </select>
              {cid && (
                <select className="field max-w-[280px]" value={pid} onChange={e => setQ(e.target.value ? { cid, part: e.target.value } : { cid })} aria-label="Part">
                  <option value="">Whole corridor</option>
                  {roadParts.map(p => <option key={p.pid} value={p.pid}>{p.code} · {p.name} · {pct(p.progress, 0)}</option>)}
                </select>
              )}
            </div>
          )}
      </header>

      {mode === 'fix'
        ? <FixAdvisor obsId={obs} onPick={id => setQ({ obs: id }, { replace: true })} />
        : (
          <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
            <aside className="panel flex min-h-0 flex-col overflow-hidden">
              {x ? <Inputs x={x} set={set} reset={() => base && setX(base)} dirty={JSON.stringify(x) !== JSON.stringify(base)} /> : <div className="p-5 text-[13px] text-ink-3">Loading inputs…</div>}
            </aside>
            <section className="flex min-h-0 flex-col">
              {err && <div className="panel mb-3 shrink-0 border-crit/40 bg-crit-tint p-3 text-[13px] text-crit">The advisor service did not answer: {err}</div>}
              {out ? <Result out={out} busy={busy} /> : !err && <div className="p-5 text-[13px] text-ink-3">Working out the design…</div>}
            </section>
          </div>
        )}
    </div>
  )
}

/* ─────────────────────────── inputs ─────────────────────────── */

function Inputs({ x, set, reset, dirty }: { x: AdvisorInput; set: <K extends keyof AdvisorInput>(k: K, v: AdvisorInput[K]) => void; reset: () => void; dirty: boolean }) {
  const existing = x.purpose !== 'new'
  return (
    <>
      <div className="border-b border-rule p-3">
        <div className="grid grid-cols-3 gap-1 rounded-[9px] bg-sheet-2 p-1" role="radiogroup" aria-label="What do you want to do">
          {PURPOSE.map(p => (
            <button key={p.k} role="radio" aria-checked={x.purpose === p.k} onClick={() => set('purpose', p.k)} title={p.sub}
              className={`relative rounded-[7px] px-2 py-1.5 text-[12.5px] font-semibold transition-colors ${x.purpose === p.k ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}>
              {x.purpose === p.k && <motion.span layoutId="purpose-pill" className="absolute inset-0 rounded-[7px] border border-rule bg-sheet shadow-[0_1px_2px_#0000000f]" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
              <span className="relative">{p.label}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11.5px] text-ink-3">{PURPOSE.find(p => p.k === x.purpose)?.sub}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {existing && (
          <Group title="Existing road condition" open>
            <Num label="Roughness (IRI)" unit="m/km" v={x.iri} step={0.1} on={v => set('iri', v)} hint="Network survey vehicle; 2 is new, above 4 is poor" />
            <Num label="Cracked area" unit="%" v={x.cracking} on={v => set('cracking', v)} />
            <Num label="Rut depth" unit="mm" v={x.rutting} on={v => set('rutting', v)} />
            <Num label="Ravelled area" unit="%" v={x.ravelling} on={v => set('ravelling', v)} />
            <Num label="Potholes" unit="per km" v={x.potholes} on={v => set('potholes', v)} />
            <Num label="Characteristic deflection" unit="mm" v={x.deflection} step={0.05} on={v => set('deflection', v)} hint="Benkelman beam or FWD, IRC:81 / IRC:115" />
            <Num label="Age since last layer" unit="years" v={x.age} on={v => set('age', v)} />
          </Group>
        )}
        <Group title="Traffic" open>
          <Num label="Commercial vehicles" unit="per day" v={x.cvpd} step={250} on={v => set('cvpd', v)} />
          <Num label="Growth" unit="% a year" v={+(x.growth * 100).toFixed(1)} step={0.5} on={v => set('growth', v / 100)} />
          <Num label="Design life" unit="years" v={x.design_life} on={v => set('design_life', Math.max(5, Math.round(v)))} />
          <Num label="Lanes" unit="" v={x.lanes} on={v => set('lanes', Math.max(2, Math.round(v)))} />
          <Num label="Design traffic override" unit="msa" v={x.msa ?? ''} optional on={v => set('msa', Number.isFinite(v) && v > 0 ? v : null)} hint="Leave blank to compute from the traffic above" />
        </Group>
        <Group title="Ground and climate" open>
          <Num label="Subgrade soaked CBR" unit="%" v={x.cbr} step={0.5} on={v => set('cbr', v)} hint="Below 5 means weak soil" />
          <Num label="Maximum air temperature" unit="°C" v={x.max_temp} on={v => set('max_temp', v)} />
          <Num label="Annual rainfall" unit="mm" v={x.rainfall} step={50} on={v => set('rainfall', v)} />
          <Num label="Water table below formation" unit="m" v={x.water_table} step={0.5} on={v => set('water_table', v)} />
          <label className="flex items-center justify-between gap-3 py-1.5 text-[12.5px] text-ink-2">Terrain
            <select className="field h-[28px] w-[118px] text-[12.5px]" value={x.terrain} onChange={e => set('terrain', e.target.value as AdvisorInput['terrain'])}>
              <option value="plain">Plain</option><option value="rolling">Rolling</option><option value="hilly">Hilly</option>
            </select>
          </label>
          <Toggle label="Flood-prone stretch" v={x.flood_prone} on={v => set('flood_prone', v)} />
        </Group>
        <Group title="Site and supply">
          <Num label="Embankment height" unit="m" v={x.emb_height} step={0.5} on={v => set('emb_height', v)} />
          <Num label="Nearest thermal plant (fly ash)" unit="km" v={x.flyash_km} step={25} on={v => set('flyash_km', v)} />
          <Toggle label="Good aggregates are scarce" v={x.aggregates_scarce} on={v => set('aggregates_scarce', v)} />
          <Toggle label="Milled material (RAP) available" v={x.rap_available} on={v => set('rap_available', v)} />
        </Group>
      </div>
      {dirty && (
        <div className="border-t border-rule p-2.5">
          <button className="btn btn-ghost btn-sm" onClick={reset}><RotateCcw size={13} /> Back to prefilled values</button>
        </div>
      )}
    </>
  )
}

function Group({ title, open: o = false, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(o)
  return (
    <div className="border-b border-rule last:border-0">
      <button onClick={() => setOpen(v => !v)} aria-expanded={open} className="flex w-full items-center justify-between py-2.5 text-left text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-3 hover:text-ink">
        {title}<ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: EASE }} className="overflow-hidden">
            <div className="pb-2.5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Num({ label, unit, v, on, step = 1, hint, optional }: { label: string; unit: string; v: number | ''; on: (v: number) => void; step?: number; hint?: string; optional?: boolean }) {
  const [txt, setTxt] = useState(String(v))
  useEffect(() => { setTxt(v === '' ? '' : String(v)) }, [v])
  return (
    <label className="flex items-center justify-between gap-3 py-1.5" title={hint}>
      <span className="min-w-0 text-[12.5px] text-ink-2">{label}{hint && <Info size={11} className="ml-1 inline align-[-1px] text-ink-4" />}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <input type="number" inputMode="decimal" step={step} value={txt} placeholder={optional ? 'auto' : undefined}
          onChange={e => { setTxt(e.target.value); const n = parseFloat(e.target.value); if (Number.isFinite(n)) on(n); else if (optional && e.target.value === '') on(NaN) }}
          className="field num h-[28px] w-[76px] px-2 text-right text-[12.5px]" />
        <span className="w-[42px] text-[11px] text-ink-4">{unit}</span>
      </span>
    </label>
  )
}

function Toggle({ label, v, on }: { label: string; v: boolean; on: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-[12.5px] text-ink-2">
      {label}
      <button type="button" role="switch" aria-checked={v} onClick={() => on(!v)} className={`relative h-[18px] w-[32px] rounded-full transition-colors ${v ? 'bg-reg' : 'bg-rule-2'}`}>
        <motion.span animate={{ x: v ? 15 : 2 }} transition={{ type: 'spring', stiffness: 600, damping: 36 }} className="absolute top-[2px] block h-[14px] w-[14px] rounded-full bg-white shadow" />
      </button>
    </label>
  )
}

/* ─────────────────────────── result ─────────────────────────── */

const CONF: Record<string, { c: string; t: string }> = {
  high: { c: 'text-ok', t: 'High confidence' }, medium: { c: 'text-major-ink', t: 'Medium confidence' }, low: { c: 'text-crit', t: 'Low confidence: verify on site' },
}

function Result({ out, busy }: { out: AdvisorOut; busy: boolean }) {
  const d = out.decision, conf = CONF[d.confidence] ?? CONF.medium
  const section = out.design?.layers ?? out.alternatives?.find(a => a.chosen)?.layers
  const [tab, setTab] = useState<'materials' | 'compare' | 'forecast' | 'basis'>('materials')
  const tabs = [
    { k: 'materials' as const, label: 'Materials and why', n: out.materials.length },
    ...(out.alternatives ? [{ k: 'compare' as const, label: 'Flexible vs rigid' }] : []),
    { k: 'forecast' as const, label: 'Roughness forecast' },
    { k: 'basis' as const, label: 'Basis and limits' },
  ]
  useEffect(() => { if (!tabs.some(t => t.k === tab)) setTab('materials') }, [out.alternatives]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`flex min-h-0 flex-1 flex-col gap-3 transition-opacity ${busy ? 'opacity-70' : ''}`}>
      {/* the decision */}
      <motion.div layout="position" className="panel shrink-0 overflow-hidden">
        <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
          <div className="px-5 py-4">
            <AnimatePresence mode="wait">
              <motion.h2 key={d.headline} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.26, ease: EASE }}
                className="text-[18px] font-semibold leading-snug tracking-[-0.01em] text-ink">{d.headline}</motion.h2>
            </AnimatePresence>
            <ol className="mt-2 space-y-1">
              {d.reasons.slice(0, 3).map((r, i) => (
                <li key={i} className="flex gap-2.5 text-[12.5px] leading-snug text-ink-2">
                  <span className="num mt-[1px] flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full bg-reg-tint text-[10px] font-semibold text-reg">{i + 1}</span>{r}
                </li>
              ))}
            </ol>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px]">
              <span className={`font-semibold ${conf.c}`}>{conf.t}</span>
              {d.clause && <span className="chip">{d.clause}</span>}
              {d.reasons.length > 3 && <span className="text-ink-3" title={d.reasons.slice(3).join(' · ')}>+{d.reasons.length - 3} more reasons</span>}
            </div>
          </div>
          <div className="grid grid-cols-2 content-stretch gap-px border-t border-rule bg-rule md:border-l md:border-t-0">
            <Fig label="Design traffic" value={`${out.design_msa}`} unit="msa" />
            <Fig label={out.treatment ? 'Treatment cost' : 'Build cost'} value={(out.treatment?.cost_cr_km ?? out.design?.cost_cr_km ?? 0).toFixed(2)} unit="₹ Cr/km" />
            {out.check ? <>
              <Fig label="Fatigue margin" value={`${(out.check.fatigue_life_msa / out.check.required_msa).toFixed(1)}×`} unit="life ÷ need" />
              <Fig label="Rutting margin" value={`${(out.check.rutting_life_msa / out.check.required_msa).toFixed(1)}×`} unit="life ÷ need" />
            </> : <>
              <Fig label="Trigger roughness" value={out.prediction.trigger_iri.toFixed(1)} unit="m/km" />
              <Fig label="Next work" value={out.prediction.next_intervention_year != null ? `Year ${out.prediction.next_intervention_year}` : `${out.prediction.years.at(-1)}+ yrs`} unit={out.prediction.next_intervention_year != null ? 'from now' : 'nothing due in the horizon'} />
            </>}
          </div>
        </div>
      </motion.div>

      <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[280px_minmax(0,1fr)]">
        {section && (
          <div className="panel flex min-h-0 flex-col overflow-hidden">
            <div className="shrink-0 px-4 pt-3.5">
              <div className="panel-title">{out.design?.type ?? 'Recommended section'}</div>
              <div className="label mt-0.5">Layers to scale, top to bottom</div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3.5"><Section layers={section} /></div>
          </div>
        )}
        <div className={`panel flex min-h-0 min-w-0 flex-col overflow-hidden ${section ? '' : 'xl:col-span-2'}`}>
          <div className="flex shrink-0 gap-1 border-b border-rule px-2" role="tablist">
            {tabs.map(t => (
              <button key={t.k} role="tab" aria-selected={tab === t.k} onClick={() => setTab(t.k)}
                className={`relative px-3 py-2.5 text-[12.5px] transition-colors ${tab === t.k ? 'font-semibold text-ink' : 'text-ink-3 hover:text-ink'}`}>
                {t.label}{'n' in t && t.n ? <span className="num ml-1 text-ink-4">{t.n}</span> : null}
                {tab === t.k && <motion.span layoutId="adv-tab" className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-reg" />}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {tab === 'materials' && <Materials rows={out.materials} />}
            {tab === 'compare' && out.alternatives && <Compare alts={out.alternatives} check={out.check} />}
            {tab === 'forecast' && <Forecast p={out.prediction} />}
            {tab === 'basis' && (
              <ul className="space-y-1.5 text-[12.5px] leading-relaxed text-ink-2">
                {out.assumptions.map((a, i) => <li key={i} className="flex gap-2"><span className="text-ink-4">–</span>{a}</li>)}
                <li className="flex gap-2 pt-1 text-ink-3"><span className="text-ink-4">–</span>This is a screening and decision-support tool. Rates are indicative; the final design is the design consultant's, verified with site investigation.</li>
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function Fig({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="bg-sheet px-4 py-2.5">
      <div className="label">{label}</div>
      <div className="num mt-0.5 text-[18px] font-semibold tracking-[-0.01em] text-ink">{value}</div>
      <div className="text-[11px] text-ink-4">{unit}</div>
    </div>
  )
}

const LAYER_FILL: [RegExp, string, string][] = [
  [/\bBC\b|concrete \(BC\)|SMA|wearing/i, '#2e3033', '#fff'],
  [/DBM|macadam|overlay/i, '#4a4c50', '#fff'],
  [/interlayer|crack relief/i, '#a59e90', '#18212d'],
  [/pavement quality/i, '#c9cbc7', '#18212d'],
  [/lean/i, '#b2b4af', '#18212d'],
  [/cement|treated|CTB/i, '#bdb9ab', '#18212d'],
  [/WMM|wet mix/i, '#958e80', '#fff'],
  [/GSB|sub-base/i, '#cdb88d', '#18212d'],
  [/subgrade|embankment/i, '#a7845b', '#fff'],
]
const fillOf = (n: string) => LAYER_FILL.find(([r]) => r.test(n)) ?? [/x/, '#b7b2a8', '#18212d']

function Section({ layers }: { layers: PavLayer[] }) {
  const isSub = (l: PavLayer) => /subgrade/i.test(l.layer)
  const total = layers.filter(l => !isSub(l)).reduce((a, l) => a + l.mm, 0) || 1
  return (
    <div className="mt-3 space-y-[2px]">
      {layers.map((l, i) => {
        const [, bg, fg] = fillOf(l.layer)
        const h = isSub(l) ? 30 : Math.max(22, (l.mm / total) * 260)
        return (
          <motion.div key={l.layer + i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04, duration: 0.3, ease: EASE }}
            className="flex items-center justify-between gap-2 rounded-[4px] px-2.5 text-[11.5px]" style={{ height: h, background: bg, color: fg }} title={l.spec}>
            <span className="min-w-0 truncate font-medium">{l.layer}</span>
            <span className="num shrink-0 font-semibold">{l.mm} mm</span>
          </motion.div>
        )
      })}
      <div className="flex justify-between pt-1.5 text-[11px] text-ink-3"><span>Specs on hover · subgrade not to scale</span><span className="num">{total} mm above subgrade</span></div>
    </div>
  )
}

function Materials({ rows }: { rows: AdvisorOut['materials'] }) {
  return (
    <div className="divide-y divide-rule">
      {rows.map((r, i) => (
        <motion.div key={r.item + i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.025, duration: 0.25, ease: EASE }}
          className="grid gap-x-4 gap-y-0.5 py-2.5 md:grid-cols-[170px_minmax(0,1fr)]">
          <div>
            <div className="label">{r.item}</div>
            <div className="text-[13.5px] font-semibold text-ink">{r.choice}</div>
          </div>
          <div className="text-[12.5px] leading-relaxed text-ink-2">{r.why} <span className="ch whitespace-nowrap text-[11px] text-ink-3">{r.clause}</span></div>
        </motion.div>
      ))}
    </div>
  )
}

function Compare({ alts, check }: { alts: NonNullable<AdvisorOut['alternatives']>; check?: AdvisorOut['check'] }) {
  const max = Math.max(...alts.map(a => Math.max(a.lcc_cr_km, a.initial_cr_km)))
  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-[13px] font-semibold text-ink">Cost per km, 30 years, present value at 8%</div>
          <div className="flex gap-4 text-[11px] text-ink-3">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px] bg-s1" />Build now</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px] bg-reg-tint ring-1 ring-reg/40" />Whole life (incl. maintenance)</span>
          </div>
        </div>
        <div className="space-y-3">
          {alts.map(a => (
            <div key={a.name}>
              <div className="mb-1 flex items-center gap-2 text-[12.5px]">
                <span className="font-semibold text-ink">{a.name}</span>
                {a.chosen && <span className="chip border-ok/30 bg-ok-tint text-ok"><Check size={11} /> Recommended</span>}
                <span className="num ml-auto text-ink-2">₹{a.initial_cr_km.toFixed(2)} Cr now · <b className="text-ink">₹{a.lcc_cr_km.toFixed(2)} Cr</b> whole life</span>
              </div>
              <div className="relative h-[14px] rounded-[4px] bg-sheet-2">
                <motion.div initial={{ width: 0 }} animate={{ width: `${(a.lcc_cr_km / max) * 100}%` }} transition={{ duration: 0.5, ease: EASE }} className="absolute inset-y-0 left-0 rounded-[4px] bg-reg-tint ring-1 ring-inset ring-reg/40" />
                <motion.div initial={{ width: 0 }} animate={{ width: `${(a.initial_cr_km / max) * 100}%` }} transition={{ duration: 0.5, delay: 0.05, ease: EASE }} className="absolute inset-y-[3px] left-0 rounded-[3px] bg-s1" />
              </div>
              <div className="mt-1 text-[11px] text-ink-3">{a.layers.filter(l => !/subgrade/i.test(l.layer)).map(l => `${l.layer.split(' (')[0]} ${l.mm}`).join(' · ')}</div>
            </div>
          ))}
        </div>
      </div>
      {check && (
        <div>
          <div className="mb-2 text-[13px] font-semibold text-ink">Mechanistic check of the flexible section (IRC:37-2018)</div>
          <Margin label="Bottom-up fatigue cracking" strain={`${check.tensile_strain_micro} µε horizontal at the bottom of the bituminous layer`} life={check.fatigue_life_msa} need={check.required_msa} />
          <Margin label="Subgrade rutting" strain={`${check.vertical_strain_micro} µε vertical on top of the subgrade`} life={check.rutting_life_msa} need={check.required_msa} />
          <div className="mt-2 text-[11.5px] text-ink-3">Subgrade modulus {check.subgrade_mr} MPa, granular {check.granular_mr} MPa; response by Odemark equivalent thickness with Boussinesq under a 20 kN wheel at 0.56 MPa.</div>
        </div>
      )}
    </div>
  )
}

function Margin({ label, strain, life, need }: { label: string; strain: string; life: number; need: number }) {
  const ok = life >= need, scale = Math.max(life, need) * 1.08
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
        <span className="font-medium text-ink">{label}</span>
        <span className={`num font-semibold ${ok ? 'text-ok' : 'text-crit'}`}>{ok ? 'Passes' : 'Fails'} · {Math.round(life).toLocaleString('en-IN')} msa vs {Math.round(need)} needed</span>
      </div>
      <div className="relative mt-1 h-[8px] rounded-full bg-sheet-2">
        <motion.div initial={{ width: 0 }} animate={{ width: `${(life / scale) * 100}%` }} transition={{ duration: 0.5, ease: EASE }} className={`absolute inset-y-0 left-0 rounded-full ${ok ? 'bg-ok/70' : 'bg-crit/70'}`} />
        <div className="absolute -top-[3px] h-[14px] w-[2px] rounded bg-ink" style={{ left: `${(need / scale) * 100}%` }} title="Required" />
      </div>
      <div className="mt-0.5 text-[11px] text-ink-3">{strain}</div>
    </div>
  )
}

/** Roughness over the analysis period: one axis (IRI, m/km), two series, hover crosshair. */
function Forecast({ p }: { p: AdvisorOut['prediction'] }) {
  const W = 640, H = 230, L = 38, R = 92, T = 12, B = 26
  const maxY = Math.max(6, Math.ceil(Math.max(...p.do_nothing, ...p.treated, p.trigger_iri) + 0.5))
  const maxX = p.years[p.years.length - 1] || 1
  const x = (v: number) => L + (v / maxX) * (W - L - R)
  const y = (v: number) => T + (1 - v / maxY) * (H - T - B)
  const path = (a: number[]) => a.map((v, i) => `${i ? 'L' : 'M'}${x(p.years[i]).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const ref = useRef<SVGSVGElement>(null)
  const [hov, setHov] = useState<number | null>(null)
  const hi = hov == null ? null : Math.round(hov)
  const lastN = p.do_nothing[p.do_nothing.length - 1], lastT = p.treated[p.treated.length - 1]
  const crossYear = p.years.find((_, i) => p.do_nothing[i] >= p.trigger_iri)
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-[13px] font-semibold text-ink">Roughness over {maxX} years, with and without the recommended work</div>
        <span className="sim-tag">Model forecast</span>
      </div>
      <p className="mb-2 text-[12.5px] text-ink-2">{p.note}{crossYear != null ? ` Left alone, it crosses the ${p.trigger_iri} m/km trigger in year ${crossYear}.` : ''}</p>
      <div className="relative">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label="Roughness forecast"
          onMouseMove={e => { const r = ref.current!.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHov(Math.max(0, Math.min(maxX, ((px - L) / (W - L - R)) * maxX))) }}
          onMouseLeave={() => setHov(null)}>
          {Array.from({ length: maxY / 2 + 1 }, (_, i) => i * 2).map(v => (
            <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-rule)" />
              <text x={L - 6} y={y(v) + 3.5} fontSize={10} textAnchor="end" fill="#66717e">{v}</text></g>
          ))}
          <text x={L - 6} y={T - 2} fontSize={10} textAnchor="end" fill="#66717e">m/km</text>
          {p.years.filter(v => v % 5 === 0).map(v => <text key={v} x={x(v)} y={H - 8} fontSize={10} textAnchor="middle" fill="#66717e">yr {v}</text>)}
          <line x1={L} x2={W - R} y1={y(p.trigger_iri)} y2={y(p.trigger_iri)} stroke="#a8500a" strokeDasharray="4 4" strokeOpacity={0.7} />
          <text x={L + 4} y={y(p.trigger_iri) - 4} fontSize={10} fill="#a8500a">Intervention trigger {p.trigger_iri}</text>
          {p.renewals.map(r => <line key={r} x1={x(r)} x2={x(r)} y1={H - B} y2={H - B - 6} stroke="#1f5f94" strokeWidth={2} />)}
          <motion.path key={'n' + path(p.do_nothing)} d={path(p.do_nothing)} fill="none" stroke="#d2782a" strokeWidth={2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, ease: EASE }} />
          <motion.path key={'t' + path(p.treated)} d={path(p.treated)} fill="none" stroke="#1f5f94" strokeWidth={2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, delay: 0.1, ease: EASE }} />
          <text x={W - R + 6} y={y(lastN) + 3.5} fontSize={11} fill="#3f4b5a">Do nothing</text>
          <text x={W - R + 6} y={y(lastT) + 3.5} fontSize={11} fill="#3f4b5a">With work</text>
          {hi != null && <>
            <line x1={x(hi)} x2={x(hi)} y1={T} y2={H - B} stroke="#18212d" strokeOpacity={0.25} />
            <circle cx={x(hi)} cy={y(p.do_nothing[hi])} r={4} fill="#fff" stroke="#d2782a" strokeWidth={2} />
            <circle cx={x(hi)} cy={y(p.treated[hi])} r={4} fill="#fff" stroke="#1f5f94" strokeWidth={2} />
          </>}
        </svg>
        {hi != null && (
          <div className="pointer-events-none absolute top-1 rounded-md border border-rule bg-sheet px-2 py-1 text-[11px] shadow-sm" style={{ left: `${Math.min(68, (x(hi) / W) * 100 + 2)}%` }}>
            <div className="font-semibold text-ink">Year {hi}{p.renewals.includes(hi) ? ' · renewal' : ''}</div>
            <div className="text-ink-2">Do nothing <span className="num font-semibold">{p.do_nothing[hi].toFixed(2)}</span></div>
            <div className="text-ink-2">With work <span className="num font-semibold">{p.treated[hi].toFixed(2)}</span></div>
          </div>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-4 text-[11px] text-ink-2">
        <span className="flex items-center gap-1.5"><svg width="18" height="4"><line x1="0" x2="18" y1="2" y2="2" stroke="#1f5f94" strokeWidth="2" /></svg>With recommended work and renewals</span>
        <span className="flex items-center gap-1.5"><svg width="18" height="4"><line x1="0" x2="18" y1="2" y2="2" stroke="#d2782a" strokeWidth="2" /></svg>Do nothing</span>
        <span className="flex items-center gap-1.5"><svg width="4" height="10"><line x1="2" x2="2" y1="0" y2="10" stroke="#1f5f94" strokeWidth="2" /></svg>Renewal year</span>
      </div>
    </div>
  )
}
