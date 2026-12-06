import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Crosshair, Search } from 'lucide-react'
import { buildParts, fmtDays, STATUS_DOT, STATUS_LABEL, type PartInfo } from '@/lib/parts'
import { api } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh, pct, int } from '@/lib/fmt'
import { TwinView } from '@/twin/TwinView'
import { ChainageStrip } from '@/components/ChainageStrip'
import { motion } from 'motion/react'
import { SCurve } from '@/components/Charts'

const SPEEDS: [number, string][] = [[0, 'Paused'], [0.08, '1 day / 12 s'], [0.5, '1 day / 2 s'], [2, '2 days / s']]

export default function Progress() {
  const { corridorId, model, live, focus, setFocus, selectedObs, selectObs } = useStore()
  const m = model[corridorId], st = live[corridorId]
  const [speed, setSpeed] = useState(0.08)
  const [tab, setTab] = useState<'programme' | 'parts' | 'structures'>('parts')
  const [sc, setSc] = useState<any[]>([])
  useEffect(() => { api.scurve(corridorId).then(setSc).catch(() => {}) }, [corridorId, Math.floor((st?.day ?? 0) / 5)])
  const f = focus[corridorId] ?? m?.meta.ch_start ?? 0
  const structs = useMemo(() => {
    const sp = new Map((st?.structures_state ?? []).map(x => [x.id, x]))
    return (m?.structures ?? []).filter(s => !s.kind.includes('culvert')).map(s => ({ ...s, st: sp.get(s.id) }))
  }, [m, st])

  const parts = useMemo(() => (m ? buildParts(m, st ?? null) : []), [m, st])
  const TABS = [['parts', 'Parts'], ['programme', 'Programme'], ['structures', 'Structures']] as const
  return (
    <div className="mx-auto max-w-[1680px] px-4 pb-6 pt-4 sm:px-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-[820px]">
          <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">Live site</h1>
          <p className="mt-0.5 text-[13px] leading-relaxed text-ink-3">Each 500 m package advances layer by layer and every structure climbs through its four stages, as the AI-MC feed in Schedule B Annex-I would report. <span className="sim-tag">feed simulated</span></p>
        </div>
        <label className="flex shrink-0 items-center gap-2"><span className="label">Clock</span>
          <select className="field" value={speed} onChange={e => { const v = +e.target.value; setSpeed(v); api.speed(v) }} aria-label="Simulation speed">{SPEEDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <TwinView cid={corridorId} full className="h-[calc(100vh-290px)] min-h-[520px]" />
          <div className="mt-3 rounded-xl border border-rule bg-sheet px-3 pb-2 pt-3">{m && <ChainageStrip model={m} state={st ?? null} focus={f} onFocus={ch => setFocus(corridorId, ch)} selected={selectedObs} onSelect={selectObs} />}</div>
        </div>
        <section className="flex min-h-0 flex-col rounded-xl border border-rule bg-sheet xl:h-[calc(100vh-290px+148px)] xl:min-h-[668px]">
          <div className="flex border-b border-rule px-2">
            {TABS.map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`relative px-3 py-3 text-[13px] ${tab === k ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>
                {l}{tab === k && <motion.span layoutId="prog-tab" className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-full bg-reg" />}
              </button>
            ))}
          </div>
          {st && <div className="grid grid-cols-3 border-b border-rule">
            {[['Road', st.road], ['Structures', st.structures], ['Overall', st.physical]].map(([l, v]) => (
              <div key={l as string} className="border-r border-rule px-4 py-3 last:border-0"><div className="label">{l}</div><div className="num mt-0.5 text-[19px] font-semibold text-ink">{pct(v as number)}</div></div>
            ))}
          </div>}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === 'programme' && <div className="px-4 py-4">
              <div className="flex items-baseline justify-between"><span className="text-[13px] font-semibold text-ink">Planned vs actual</span><span className="text-[11.5px] text-ink-3">day {Math.floor(st?.day ?? 0)} of {st?.programme_days ?? '—'}</span></div>
              {sc.length > 0 && st && <div className="mt-2"><SCurve data={sc} today={st.day} height={170} /></div>}
              {st && <div className="mt-4 grid grid-cols-3 gap-2 border-t border-rule pt-3 text-[12px]">
                <div><div className="num text-[17px] font-semibold text-ink">{int(st.workers_on_site)}</div><div className="text-ink-3">workers</div></div>
                <div><div className="num text-[17px] font-semibold text-ink">{int(st.machines_on_site)}</div><div className="text-ink-3">machines</div></div>
                <div><div className="num text-[17px] font-semibold text-ink">{st.active_fronts}</div><div className="text-ink-3">active fronts</div></div>
              </div>}
              <div className="mt-4 border-t border-rule pt-3">
                <div className="text-[13px] font-semibold text-ink">Latest from site</div>
                {(st?.events ?? []).slice(0, 6).map((e, i) => (
                  <button key={`${e.t}-${i}`} onClick={() => e.ch && setFocus(corridorId, e.ch)} className="mt-1 flex w-full items-start gap-2 rounded px-1 py-1 text-left text-[12px] hover:bg-reg-wash">
                    <span className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${e.type === 'complete' ? 'bg-ok' : e.type === 'weather' ? 'bg-adv' : 'bg-reg'}`} />
                    <span className="flex-1 leading-snug text-ink-2">{e.text}</span><span className="num text-[10.5px] text-ink-3">d{Math.floor(e.day)}</span>
                  </button>
                ))}
              </div>
            </div>}
            {tab === 'parts' && <PartsList cid={corridorId} parts={parts} f={f} onLocate={ch => setFocus(corridorId, ch)} />}
            {tab === 'structures' && <div>
              <div className="px-4 py-2 text-[11.5px] text-ink-3">{structs.filter(s => (s.st?.overall ?? 0) >= 1).length} of {structs.length} complete · foundation, sub, super, finishing</div>
              {structs.map(s => (
                <button key={s.id} onClick={() => setFocus(corridorId, s.ch)} className="flex w-full items-center gap-3 border-b border-[#eceeea] px-4 py-2 text-left text-[12px] hover:bg-reg-wash">
                  <span className="w-[92px] truncate text-ink">{s.label}</span><span className="ch w-[64px] text-ink-3">{fmtCh(s.ch)}</span>
                  <span className="flex flex-1 gap-[2px]">{['Foundation', 'Substructure', 'Superstructure', 'Finishing'].map(g => <span key={g} title={`${g} ${pct(s.st?.p[g] ?? 0, 0)}`} className="h-2 flex-1 overflow-hidden rounded-sm bg-[#eceee9]"><span className="block h-full bg-reg transition-[width] duration-700" style={{ width: `${(s.st?.p[g] ?? 0) * 100}%` }} /></span>)}</span>
                  <span className="num w-9 text-right font-semibold text-ink">{pct(s.st?.overall ?? 0, 0)}</span>
                </button>
              ))}
            </div>}
          </div>
        </section>
      </div>
    </div>
  )
}

const FILTERS = [['all', 'All'], ['issues', 'Has issues'], ['stalled', 'Work stopped'], ['delayed', 'Delayed'], ['in_progress', 'In progress'], ['not_started', 'Not started'], ['complete', 'Complete'], ['structures', 'Structures']] as const
type Filter = typeof FILTERS[number][0]

/** Every package and structure on the corridor, by code. Click to open the part's own twin. */
function PartsList({ cid, parts, f, onLocate }: { cid: string; parts: PartInfo[]; f: number; onLocate: (ch: number) => void }) {
  const nav = useNavigate()
  const [flt, setFlt] = useState<Filter>('issues')
  const [q, setQ] = useState('')
  const counts = useMemo(() => ({
    all: parts.length, structures: parts.filter(p => p.type === 'structure').length,
    issues: parts.filter(p => p.issues.some(i => i.status === 'open')).length, stalled: parts.filter(p => p.status === 'stalled').length, delayed: parts.filter(p => p.delayed).length,
    in_progress: parts.filter(p => p.status === 'in_progress').length, not_started: parts.filter(p => p.status === 'not_started').length, complete: parts.filter(p => p.status === 'complete').length,
  }), [parts])
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return parts
      .filter(p => flt === 'all' || (flt === 'structures' ? p.type === 'structure' : flt === 'issues' ? p.issues.some(i => i.status === 'open') : flt === 'delayed' ? p.delayed : p.status === flt))
      .filter(p => !t || p.code.toLowerCase().includes(t) || p.name.toLowerCase().includes(t) || fmtCh(p.from).includes(t) || fmtCh(p.ch).includes(t))
      .sort((x, y) => x.ch - y.ch)
  }, [parts, flt, q])
  return (
    <div>
      <div className="sticky top-0 z-10 border-b border-rule bg-sheet px-3 pb-2 pt-2.5">
        <label className="relative block">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a part: RW-014, bridge, 121+400" className="field w-full !pl-8" aria-label="Find a part" />
        </label>
        <div className="mt-2 flex flex-wrap gap-1">
          {FILTERS.map(([k, l]) => (
            <button key={k} onClick={() => setFlt(k)} className={`chip !text-[11.5px] ${flt === k ? '!border-reg !bg-reg-wash !text-reg font-semibold' : ''}`}>{l} <span className="num opacity-70">{counts[k]}</span></button>
          ))}
        </div>
      </div>
      {list.length === 0 && <p className="px-4 py-6 text-[12.5px] text-ink-3">No part matches. Try a code such as RW-014 or a chainage like 121+400.</p>}
      <ul>
        {list.map(p => {
          const here = f >= p.from && f <= p.to
          return (
            <li key={p.pid} className={`group flex items-center gap-2 border-b border-[#eceeea] pr-2 ${here ? 'bg-reg-wash/60' : ''}`}>
              <button onClick={() => nav(`/part/${cid}/${p.pid}`)} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-4 text-left hover:bg-reg-wash" title={`Open ${p.code} twin`}>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STATUS_DOT[p.status], boxShadow: p.working ? `0 0 0 3px ${STATUS_DOT[p.status]}33` : undefined }} title={STATUS_LABEL[p.status]} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-1.5 text-[12.5px]"><span className="font-semibold text-ink">{p.code}</span><span className="truncate text-ink-2">{p.name}</span></span>
                  <span className="ch block text-[10.5px] text-ink-3">{p.type === 'road' ? `${fmtCh(p.from)} – ${fmtCh(p.to)}` : fmtCh(p.ch)}{p.status === 'stalled' ? <span className="ml-1.5 font-sans text-crit">· stopped: {p.issues.find(i => i.type === 'stoppage' && i.status === 'open')?.category}</span>
                    : p.status === 'in_progress' ? <span className="ml-1.5 font-sans text-reg">· {p.stage}{p.eta ? `, ${fmtDays(p.eta.eta_days)} left` : ''}</span> : null}
                  {p.delayed && <span className="ml-1.5 font-sans text-major-ink">· +{p.eta?.delay_days} d</span>}</span>
                </span>
                <span className="w-[64px] shrink-0">
                  <span className="block h-1.5 overflow-hidden rounded-full bg-[#e6e9e4]"><span className="block h-full rounded-full transition-[width] duration-700" style={{ width: `${p.progress * 100}%`, background: p.status === 'complete' ? '#3f7d4e' : '#2c5c9a' }} /></span>
                </span>
                <span className="num w-9 shrink-0 text-right text-[12px] font-semibold text-ink">{Math.round(p.progress * 100)}%</span>
              </button>
              <button onClick={() => onLocate(p.ch)} className="btn btn-ghost btn-sm !px-1.5 opacity-60 group-hover:opacity-100" title={`Show ${p.code} on the corridor twin`} aria-label={`Show ${p.code} on the twin`}><Crosshair size={13} /></button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
