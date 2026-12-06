import { useEffect, useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { AlertTriangle, ArrowLeft, CalendarClock, ChevronLeft, ChevronRight, HardHat, Lightbulb, OctagonPause, Truck } from 'lucide-react'
import { useStore } from '@/lib/store'
import { buildParts, fmtDate, fmtDays, STATUS_DOT, STATUS_LABEL, type PartInfo } from '@/lib/parts'
import { fmtCh, int, pct } from '@/lib/fmt'
import { TwinView } from '@/twin/TwinView'
import { SevGlyph } from '@/components/Severity'
import type { Layer, TwinModel, TwinState } from '@/lib/api'

const EASE = [0.16, 1, 0.3, 1] as const

export default function Part() {
  const { cid = 'nh753b', pid = '' } = useParams()
  const nav = useNavigate()
  const { model, live, loadTwin, corridorId, setCorridor, setFocus, selectObs } = useStore()
  const m = model[cid], st = live[cid] ?? null
  useEffect(() => { loadTwin(cid) }, [cid, loadTwin])
  useEffect(() => { if (corridorId !== cid) setCorridor(cid) }, [cid, corridorId, setCorridor])
  const parts = useMemo(() => (m ? buildParts(m, st) : []), [m, st])
  const part = parts.find(p => p.pid === pid) ?? null
  // keep the live feed (and the corridor views) centred on the part being assessed
  useEffect(() => { if (part) setFocus(cid, part.ch) }, [cid, part?.ch, setFocus]) // eslint-disable-line react-hooks/exhaustive-deps

  // the part object changes on every feed tick; the twin only needs a stable identity per part
  const twinPart = useMemo(() => part, [part?.pid, cid]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!m) return <div className="p-8 text-[13px] text-ink-3">Loading corridor…</div>
  if (!part) return (
    <div className="mx-auto max-w-[720px] px-6 py-16">
      <h1 className="text-[20px] font-semibold text-ink">No part {pid} on this corridor</h1>
      <p className="mt-2 text-[13px] text-ink-3">Codes run RW-001 onward for road packages, and by kind (VUP-, MNB-, BXC-…) for structures.</p>
      <Link to="/progress" className="btn mt-4">Back to Live site</Link>
    </div>
  )

  const same = parts.filter(p => p.type === part.type)
  const i = same.findIndex(p => p.pid === part.pid)
  const prev = same[i - 1], next = same[i + 1]
  const go = (p?: PartInfo) => p && nav(`/part/${cid}/${p.pid}`)

  return (
    <div className="mx-auto max-w-[1680px] px-4 pb-6 pt-3 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link to="/progress" className="btn btn-ghost btn-sm -ml-2"><ArrowLeft size={14} /> Live site</Link>
        <span className="text-[12px] text-ink-3">{m.meta.name}</span>
        <div className="ml-auto flex items-center gap-1">
          <button className="btn btn-sm" disabled={!prev} onClick={() => go(prev)} title={prev ? `${prev.code} · ${prev.name}` : undefined}><ChevronLeft size={14} />{prev?.code ?? 'Start'}</button>
          <button className="btn btn-sm" disabled={!next} onClick={() => go(next)} title={next ? `${next.code} · ${next.name}` : undefined}>{next?.code ?? 'End'}<ChevronRight size={14} /></button>
        </div>
      </div>
      <motion.div key={part.pid} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.36, ease: EASE }} className="mt-1 flex flex-wrap items-end gap-x-4 gap-y-1">
        <h1 className="text-[24px] font-semibold tracking-[-0.015em] text-ink">{part.code} <span className="font-normal text-ink-2">· {part.name}</span></h1>
        <span className="ch pb-1 text-[13px] text-ink-2">{fmtCh(part.from)} – {fmtCh(part.to)} <span className="text-ink-3">({int(part.to - part.from)} m)</span></span>
        <span className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-rule bg-sheet px-2 py-0.5 text-[12px] font-semibold text-ink-2">
          <span className="h-2 w-2 rounded-full" style={{ background: STATUS_DOT[part.status] }} />{STATUS_LABEL[part.status]}{part.working && <span className="font-normal text-reg">· {part.status === 'stalled' ? 'crew standing by' : 'crew on site'}</span>}
        </span>
      </motion.div>

      <div className="mt-3 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <TwinView key={`${cid}-${part.pid}`} cid={cid} part={twinPart} className="h-[calc(100vh-200px)] min-h-[520px]" />
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-rule bg-sheet xl:h-[calc(100vh-200px)] xl:min-h-[520px]">
          <div className="border-b border-rule px-4 py-3">
            <div className="flex items-end justify-between">
              <div><div className="label">Work done</div><div className="num text-[30px] font-semibold leading-none text-ink">{pct(part.progress, 0)}</div></div>
              <div className="text-right text-[12px] text-ink-3">{part.status === 'complete' ? 'All layers complete' : <>Now building<div className="text-[13.5px] font-semibold text-ink">{part.stage}</div></>}</div>
            </div>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[#e6e9e4]"><motion.div className="h-full rounded-full bg-reg" initial={false} animate={{ width: `${part.progress * 100}%` }} transition={{ duration: 0.8, ease: EASE }} /></div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <StatusUpdate part={part} st={st} />
            {part.type === 'road' ? <RoadDetail part={part} m={m} /> : <StructDetail part={part} m={m} />}
            <Crews part={part} />
            <Findings part={part} m={m} onOpen={id => { selectObs(id); nav(`/observations?obs=${id}`) }} />
            <SiteLog part={part} st={st} />
            <Section title="Decide what to build or repair here">
              <p className="text-[12px] leading-relaxed text-ink-3">Material, pavement design and maintenance recommendations for this part, with the reasons and the clauses behind them.</p>
              <Link to={`/advisor?cid=${cid}&part=${part.pid}`} className="btn btn-sm mt-2"><Lightbulb size={14} /> Open in Advisor</Link>
            </Section>
          </div>
        </aside>
      </div>
    </div>
  )
}

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-b border-rule px-4 py-3 last:border-0">
      <div className="mb-2 flex items-baseline justify-between"><h2 className="text-[13px] font-semibold text-ink">{title}</h2>{aside && <span className="text-[11.5px] text-ink-3">{aside}</span>}</div>
      {children}
    </section>
  )
}

/* -------------------------------------------------------------- road package */

const STACK = ['embankment', 'subgrade', 'gsb', 'wmm', 'dbm', 'bc']
const THICK: Record<string, number> = { embankment: 34, subgrade: 14, gsb: 9, wmm: 9, dbm: 6, bc: 4 }

/** pavement cross-section: each course drawn at its place in the stack, filled left-to-right by how much of the package is laid */
function CrossSection({ p, layers }: { p: Record<string, number>; layers: Layer[] }) {
  const col = new Map(layers.map(l => [l.key, l.color]))
  const W = 360, base = 104
  let y = base
  const bands = STACK.map(k => {
    const h = THICK[k], top = y - h
    const inset = (base - top) * 1.4 // side slopes 1:1.4 in the drawing
    const insetB = (base - y) * 1.4
    y = top
    return { k, top, bot: top + h, l0: 20 + insetB, r0: W - 20 - insetB, l1: 20 + inset, r1: W - 20 - inset }
  })
  return (
    <svg viewBox={`0 0 ${W} 122`} className="w-full" role="img" aria-label="Pavement cross-section showing completion of each course">
      <defs>
        <pattern id="todo" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="#c9cec7" strokeWidth="1.2" /></pattern>
        {bands.map(b => <clipPath key={b.k} id={`cl-${b.k}`}><rect x={b.l0} y={b.top} width={(b.r0 - b.l0) * Math.min(1, p[b.k] ?? 0)} height={b.bot - b.top} /></clipPath>)}
      </defs>
      <line x1="0" y1={base} x2={W} y2={base} stroke="#8a7a62" strokeWidth="1.5" />
      {(p.drain ?? 0) > 0 && [8, W - 8].map(x => <path key={x} d={`M${x - 7} ${base} l4 7 h6 l4 -7`} fill="none" stroke="#7d8d99" strokeWidth="1.4" opacity={0.4 + 0.6 * (p.drain ?? 0)} />)}
      {bands.map(b => {
        const d = `M${b.l0} ${b.bot} L${b.l1} ${b.top} L${b.r1} ${b.top} L${b.r0} ${b.bot} Z`
        return (
          <g key={b.k}>
            <path d={d} fill="url(#todo)" stroke="#d9ddd6" strokeWidth="0.8" />
            <path d={d} fill={col.get(b.k) ?? '#888'} clipPath={`url(#cl-${b.k})`} />
          </g>
        )
      })}
      {(p.furniture ?? 0) > 0.5 && [bands[5].l1 + 4, bands[5].r1 - 4].map(x => <rect key={x} x={x - 1} y={bands[5].top - 9} width="2" height="9" fill="#6c757d" />)}
    </svg>
  )
}

function RoadDetail({ part, m }: { part: PartInfo; m: TwinModel }) {
  const p = part.layerP ?? {}
  const qty = part.stretch?.qty ?? {}
  return (
    <Section title="Layer by layer" aside={`${m.layers.length} items · AI-MC feed`}>
      <CrossSection p={p} layers={m.layers} />
      <div className="mt-2 space-y-1.5">
        {m.layers.map(l => {
          const v = p[l.key] ?? 0, total = qty[l.key] ?? 0
          const on = part.stage === l.label && part.status !== 'complete'
          return (
            <div key={l.key} className={`grid grid-cols-[96px_1fr_44px] items-center gap-2 rounded px-1 py-0.5 text-[12px] ${on ? 'bg-reg-wash' : ''}`}>
              <span className={`truncate ${on ? 'font-semibold text-reg' : 'text-ink'}`} title={l.label}>{l.label}</span>
              <span className="min-w-0">
                <span className="block h-1.5 overflow-hidden rounded-full bg-[#e6e9e4]"><motion.span className="block h-full rounded-full" style={{ background: v >= 0.999 ? '#3f7d4e' : '#2c5c9a' }} initial={false} animate={{ width: `${v * 100}%` }} transition={{ duration: 0.6, ease: EASE }} /></span>
                {total > 0 && <span className="num mt-0.5 block text-[10.5px] text-ink-3">{int(total * v)} / {int(total)} {l.unit}</span>}
              </span>
              <span className="num text-right font-semibold text-ink">{Math.round(v * 100)}%</span>
            </div>
          )
        })}
      </div>
      {part.stretch && part.stretch.emb_height > 0 && <p className="mt-2 text-[11.5px] text-ink-3">Design embankment height about <span className="num text-ink-2">{part.stretch.emb_height.toFixed(1)} m</span>.</p>}
    </Section>
  )
}

/* -------------------------------------------------------------- structure */

function StructDetail({ part, m }: { part: PartInfo; m: TwinModel }) {
  const s = part.structure!
  const sp = part.stageP ?? {}
  return (
    <>
      <Section title="Stages" aside="foundation → finishing">
        <div className="grid grid-cols-4 gap-1.5">
          {m.struct_stages.map(g => {
            const v = sp[g] ?? 0, on = part.stage === g && part.status !== 'complete'
            return (
              <div key={g} className={`rounded-lg border px-2 py-2 ${on ? 'border-reg bg-reg-wash' : 'border-rule'}`}>
                <div className={`truncate text-[11px] ${on ? 'font-semibold text-reg' : 'text-ink-3'}`} title={g}>{g}</div>
                <div className="num text-[17px] font-semibold text-ink">{Math.round(v * 100)}%</div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#e6e9e4]"><motion.div className="h-full bg-reg" initial={false} animate={{ width: `${v * 100}%` }} transition={{ duration: 0.6, ease: EASE }} /></div>
              </div>
            )
          })}
        </div>
      </Section>
      <Section title="As designed" aside={s.source}>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
          <dt className="text-ink-3">Chainage</dt><dd className="ch text-ink">{fmtCh(s.ch)}</dd>
          <dt className="text-ink-3">Length</dt><dd className="num text-ink">{s.length ? `${s.length.toFixed(1)} m` : '—'}</dd>
          <dt className="text-ink-3">Spans</dt><dd className="num text-ink">{s.spans?.length ? s.spans.map(([n, l]) => `${n} × ${l} m`).join(', ') : '—'}</dd>
          <dt className="text-ink-3">Vertical clearance</dt><dd className="num text-ink">{s.clearance ? `${s.clearance} m` : '—'}</dd>
        </dl>
      </Section>
    </>
  )
}

/* -------------------------------------------------------------- shared */

function Crews({ part }: { part: PartInfo }) {
  return (
    <Section title="On this part now" aside={<span className="sim-tag">simulated</span>}>
      {part.crews.length === 0 ? <p className="text-[12px] text-ink-3">{part.status === 'complete' ? 'Work complete; no crew deployed.' : 'No crew deployed on this part right now.'}</p> : (
        <ul className="space-y-1.5">
          {part.crews.map((c, i) => (
            <li key={i} className="rounded-lg border border-rule px-2.5 py-2 text-[12px]">
              <div className="flex items-center justify-between"><span className="font-semibold text-ink">{c.crew}</span><span className="ch text-ink-3">{fmtCh(c.ch)}</span></div>
              <div className="mt-0.5 flex items-center gap-3 text-ink-2">
                <span className="flex items-center gap-1"><HardHat size={13} className="text-ink-3" /><span className="num">{c.workers}</span> workers</span>
                <span className="flex items-center gap-1"><Truck size={13} className="text-ink-3" />{c.machines.join(', ') || '—'}</span>
              </div>
              <div className="mt-1 text-[11px] text-ink-3">{c.stage ?? c.key} · front at {pct(c.p, 0)}</div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function Findings({ part, m, onOpen }: { part: PartInfo; m: TwinModel; onOpen: (id: string) => void }) {
  const list = m.observations.filter(o => {
    const a = o.ch_from, b = o.ch_to ?? o.ch_from
    return a !== null && b >= part.from && a <= part.to
  })
  return (
    <Section title="DPR findings here" aside={`${list.length}`}>
      {list.length === 0 ? <p className="text-[12px] text-ink-3">The appraisal raised nothing inside this chainage range.</p> : (
        <ul className="-mx-1">
          {list.slice(0, 12).map(o => (
            <li key={o.id}><button onClick={() => onOpen(o.id)} className="flex w-full items-start gap-2 rounded px-1 py-1.5 text-left text-[12px] hover:bg-reg-wash">
              <span className="mt-0.5"><SevGlyph s={o.severity_final} /></span>
              <span className="flex-1 leading-snug text-ink">{o.title}<span className="ch ml-1.5 text-[10.5px] text-ink-3">{fmtCh(o.ch_from)}</span></span>
            </button></li>
          ))}
        </ul>
      )}
    </Section>
  )
}

function SiteLog({ part, st }: { part: PartInfo; st: TwinState | null }) {
  const ev = (st?.events ?? []).filter(e => e.ch !== undefined && e.ch >= part.from - 1 && e.ch <= part.to + 1).slice(0, 8)
  return (
    <Section title="Site log" aside={<span className="sim-tag">simulated</span>}>
      {ev.length === 0 ? <p className="text-[12px] text-ink-3">No recent events on this part.</p> : ev.map((e, i) => (
        <div key={`${e.t}-${i}`} className="flex items-start gap-2 py-1 text-[12px]">
          <span className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${e.type === 'complete' ? 'bg-ok' : e.type === 'weather' ? 'bg-adv' : 'bg-reg'}`} />
          <span className="flex-1 leading-snug text-ink-2">{e.text}</span><span className="num text-[10.5px] text-ink-3">d{Math.floor(e.day)}</span>
        </div>
      ))}
    </Section>
  )
}

/** One-glance status: what is happening, when it will be done, and what is in the way. */
function StatusUpdate({ part, st }: { part: PartInfo; st: TwinState | null }) {
  const e = part.eta
  const open = part.issues.filter(i => i.status === 'open')
  const stop = open.find(i => i.type === 'stoppage')
  const delay = e?.delay_days ?? 0
  const headline = part.status === 'complete' ? 'Complete and open to traffic.'
    : stop ? `Work stopped since ${fmtDate(stop.since)}. ${stop.title}.`
    : part.status === 'not_started' ? `Not started. Work is scheduled to begin on ${fmtDate(e?.start)}.`
    : `${part.stage} in progress${part.working ? ' with a crew on site' : ''}${delay > 14 ? `, running ${delay} days behind plan` : delay < -3 ? ', ahead of plan' : ', on plan'}.`
  return (
    <Section title="Status update" aside={st?.date ? <>as of {fmtDate(st.date)} <span className="sim-tag">simulated</span></> : undefined}>
      <p className={`flex gap-2 text-[12.5px] leading-snug ${stop ? 'text-crit' : 'text-ink'}`}>
        {stop ? <OctagonPause size={15} className="mt-0.5 shrink-0" /> : <CalendarClock size={15} className="mt-0.5 shrink-0 text-reg" />}<span>{headline}</span>
      </p>
      {e && part.status !== 'complete' && (
        <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule">
          <div className="bg-sheet px-3 py-2"><div className="label">Time to complete</div><div className="num text-[18px] font-semibold text-ink">{fmtDays(e.eta_days)}</div><div className="text-[11px] text-ink-3">by {fmtDate(e.eta)}</div></div>
          <div className="bg-sheet px-3 py-2"><div className="label">Against plan</div>
            <div className={`num text-[18px] font-semibold ${delay > 14 ? 'text-crit' : delay > 3 ? 'text-major-ink' : 'text-ok'}`}>{delay > 3 ? `+${delay} days` : delay < -3 ? `${delay} days` : 'On time'}</div>
            <div className="text-[11px] text-ink-3">planned {fmtDate(e.planned)}</div></div>
        </div>
      )}
      {open.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {open.map((i, k) => (
            <li key={k} className={`rounded-lg border px-2.5 py-2 text-[12px] ${i.type === 'stoppage' ? 'border-crit/30 bg-[#fbe9e7]' : 'border-major/30 bg-[#fdf0e3]'}`}>
              <div className="flex items-center gap-1.5 font-semibold text-ink"><AlertTriangle size={13} className={i.type === 'stoppage' ? 'text-crit' : 'text-major-ink'} />{i.type === 'stoppage' ? 'Stoppage' : 'Quality NCR'} · {i.category}<span className="ml-auto font-normal text-ink-3">{i.layer}</span></div>
              <div className="mt-0.5 leading-snug text-ink-2">{i.title}</div>
              <div className="mt-1 text-[11px] text-ink-3">since {fmtDate(i.since)}{i.clears ? ` · expected to clear ${fmtDate(i.clears)}` : ''} · {i.impact_days} days impact</div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
