import { T } from '@/components/Common'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Download } from 'lucide-react'
import type { Evidence } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh, fmtRange } from '@/lib/fmt'
import { Empty, H1, Src } from '@/components/Common'
import { Band, Pin, Sheet, Stage, useJson, useRibbon } from '@/twins/shared'

type Level = 'High' | 'Medium' | 'Low'
interface Issue { no: number; check: string; check_name: string; crash: string; basis: string; level: Level; ch_from: number | null; ch_to: number | null; title: string; why: string; fix: string; found: string | null; needed: string | null; evidence: Evidence[] }
interface Km { from: number; to: number; score: number; issues: number[] }
interface Audit { from: number; to: number; design_speed: number | null; issues: Issue[]; km: Km[]; profile: { from: number; to: number; v: number }[]; checks: { key: string; name: string; basis: string; checked: number | null; issues: number }[]; synthetic: boolean }

const HEX: Record<Level, string> = { High: '#c62f1e', Medium: '#e2761a', Low: '#c9a11f' }
const BANDS = [[4.5, '#2b8a6b', '4.5 to 5'], [3.5, '#c9a11f', '3.5 to 4'], [2.5, '#e2761a', '2.5 to 3'], [0, '#c62f1e', '1 to 2']] as const
const tone = (s: number) => BANDS.find(b => s >= b[0])![1]
const inKm = (i: Issue, k: Km) => k.issues.includes(i.no)

/** Where a road safety auditor should look first, from what the DPR already states. */
export default function SafetyAudit() {
  const { corridorId, uploadId, geo, loadTwin, corridors, setFocus } = useStore()
  const cid = uploadId ?? corridorId
  const nav = useNavigate()
  const q = useJson<Audit>(`/api/safety?cid=${cid}`)
  useEffect(() => { if (!uploadId && corridors.some(c => c.id === cid)) loadTwin(cid).catch(() => {}) }, [cid, uploadId, corridors, loadTwin])
  const rb = useRibbon(uploadId ? undefined : geo[cid])
  const [pick, setPick] = useState<number | null>(null)
  const [km, setKm] = useState<number | null>(null)
  const [kind, setKind] = useState('')
  useEffect(() => { setPick(null); setKm(null); setKind('') }, [cid])
  const d = q.data
  const shown = useMemo(() => (d?.issues ?? []).filter(i => (!kind || i.check === kind) && (km === null || !d!.km[km] || inKm(i, d!.km[km]))), [d, kind, km])
  if (q.error) return <Empty title="Nothing to screen">This DPR has no curve report or schedules, so curves and junctions cannot be checked. Add the horizontal and vertical curve reports to the package.</Empty>
  if (!d) return <div className="skeleton m-6 h-[70vh]" />

  const cur = d.issues.find(i => i.no === pick)
  const poor = d.km.filter(k => k.score < 3).length
  const at = (ch: number) => d.km[Math.max(0, Math.min(d.km.length - 1, Math.floor((ch - d.from) / 1000)))]
  const selKm = km === null ? undefined : d.km[km]
  const onKm = (ch: number) => { const n = d.km.indexOf(at(ch)); setPick(null); setKm(n === km ? null : n) }
  const missing = d.checks.filter(c => c.checked === null)

  return (
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-[620px] lg:flex-row">
      <div className="flex min-w-0 flex-col lg:flex-1">
        <div className="relative flex flex-col overflow-hidden lg:min-h-0 lg:flex-1">
          <div className="relative order-2 h-[36vh] lg:absolute lg:inset-0 lg:h-auto">
          {rb ? (
            <Stage label="The whole road, coloured by its estimated safety score per kilometre" cam={[0, 150, 250]}>
              <Sheet />
              <Band rb={rb} width={3.2} color={ch => selKm && (ch < selKm.from || ch > selKm.to) ? '#9c9787' : tone(at(ch).score)} colorKey={`${cid}${km}`} onPick={onKm} />
              {d.issues.filter(i => i.ch_from !== null && (i.level === 'High' || i.no === pick)).map(i => <Pin key={i.no} p={rb.at((i.ch_from! + i.ch_to!) / 2)} color={HEX[i.level]} on={i.no === pick} onClick={() => setPick(i.no)} />)}
            </Stage>
          ) : uploadId ? <p className="grid h-full place-items-center p-8 text-center text-[14px] text-ink-2">An uploaded DPR has no map. Its kilometres are shown below.</p> : <div className="skeleton absolute inset-0" />}
          </div>
          <div className="plate pointer-events-none relative order-1 m-4 p-5 lg:absolute lg:left-4 lg:top-4 lg:m-0 lg:max-w-[440px]">
            <h1 className={`${H1} !text-[30px]`}>{poor ? `${poor} of ${d.km.length} km need work for safety` : d.issues.length ? 'No kilometre scores below 3' : 'No safety issues found'}</h1>
            <p className="mt-2 text-[13.5px] text-ink-2">Estimated score for each kilometre, where 5 is best.</p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">{BANDS.map(([, c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-4" style={{ background: c }} />{l}</span>)}</div>
          </div>
        </div>
        <Strip d={d} km={km} cur={cur} onKm={onKm} />
      </div>

      <aside className="flex shrink-0 flex-col border-rule-2 bg-sheet lg:border-l lg:min-h-0 lg:w-[400px]">
        {cur ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-20 pt-5">
            <button className="-ml-1 flex items-center gap-1.5 text-[13px] font-semibold text-ink-2 hover:text-ink" onClick={() => setPick(null)}><ArrowLeft size={15} />All issues</button>
            <p className="mt-5 flex items-center gap-2 text-[13px] text-ink-2"><span className="h-2.5 w-2.5" style={{ background: HEX[cur.level] }} />{cur.level} priority<span className="ch ml-auto text-[13px]">{cur.ch_from === null ? 'Whole road' : fmtRange(cur.ch_from, cur.ch_to)}</span></p>
            <h2 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.03em] text-ink">{cur.title}</h2>
            {cur.found && <dl className="mt-4 grid grid-cols-2 gap-4 border-y border-rule-2 py-3"><div><dt className="text-[12.5px] text-ink-3">In the DPR</dt><dd className="num text-[20px] font-semibold tracking-[-0.03em] text-crit">{cur.found}</dd></div><div><dt className="text-[12.5px] text-ink-3"><T>Should be</T></dt><dd className="num text-[20px] font-semibold tracking-[-0.03em] text-ink">{cur.needed}</dd></div></dl>}
            <p className="mt-4 text-[14.5px] leading-relaxed text-ink-2">{cur.why}</p>
            <h3 className="mt-5 text-[15px] font-semibold text-ink"><T>What to do</T></h3><p className="mt-1 text-[14.5px] leading-relaxed text-ink-2">{cur.fix}</p>
            <dl className="mt-5 grid gap-2 text-[13px]"><div><dt className="text-ink-3">Crash it could cause</dt><dd className="text-ink">{cur.crash}</dd></div><div><dt className="text-ink-3">Measured against</dt><dd className="text-ink">{cur.basis}</dd></div>
              {cur.evidence.length > 0 && <div><dt className="text-ink-3">Read from</dt>{cur.evidence.map((e, n) => <dd key={n} className="text-ink"><Src ev={e} title={cur.title}>{e.doc_title}</Src></dd>)}</div>}</dl>
            {cur.ch_from !== null && !uploadId && <button className="btn btn-primary mt-6" onClick={() => { setFocus(corridorId, (cur.ch_from! + cur.ch_to!) / 2); nav('/app') }}>See it on the road</button>}
          </div>
        ) : <>
          <div className="shrink-0 px-6 pb-4 pt-6">
            <div className="flex items-baseline gap-3"><span className="num text-[46px] font-semibold leading-none tracking-[-0.05em] text-ink">{shown.length}</span><span className="text-[14px] text-ink-2">{selKm ? <>{shown.length === 1 ? 'issue' : 'issues'} at <span className="ch">{fmtRange(selKm.from, selKm.to)}</span>, score {selKm.score}</> : kind ? 'issues of this kind' : 'safety issues'}</span></div>
            <div className="mt-4 flex gap-2"><select className="field min-w-0 flex-1" value={kind} onChange={e => setKind(e.target.value)} aria-label="Kind of issue"><option value="">All kinds</option>{d.checks.filter(c => c.issues).map(c => <option key={c.key} value={c.key}>{c.name} ({c.issues})</option>)}</select>
              {(selKm || kind) ? <button className="btn" onClick={() => { setKm(null); setKind('') }}>Show all</button> : <a className="btn no-underline" href={`/api/safety/sheet.csv?cid=${cid}`} title="Every issue, with blank columns for the designer's response and the auditor's decision"><Download size={14} />Issue sheet</a>}</div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto border-t-2 border-ink pb-20">
            {shown.map(i => (
              <button key={i.no} onClick={() => setPick(i.no)} className="flex w-full items-start gap-3 border-b border-rule px-6 py-3 text-left hover:bg-paper">
                <span className="mt-[5px] h-2.5 w-2.5 shrink-0" style={{ background: HEX[i.level] }} /><span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold leading-snug text-ink">{i.title}</span><span className="mt-0.5 block text-[12.5px] text-ink-3">{i.level}, <span className="ch">{i.ch_from === null ? 'whole road' : fmtRange(i.ch_from, i.ch_to)}</span></span></span>
              </button>
            ))}
            {shown.length === 0 && <p className="px-6 py-6 text-[14px] text-ink-2"><T>Nothing found here.</T></p>}
            {!selKm && !kind && <div className="px-6 pt-6">
              <h2 className="text-[15px] font-semibold text-ink">What was screened</h2>
              <ul className="mt-2 text-[13px]">{d.checks.map(c => <li key={c.key} className="flex justify-between gap-4 border-b border-rule py-1.5 text-ink-2" title={c.basis}><span>{c.name}</span><span className="num text-ink-3">{c.checked === null ? 'not in the DPR' : `${c.issues} in ${c.checked}`}</span></li>)}</ul>
              <p className="mt-4 text-[13px] leading-relaxed text-ink-2">This screens the DPR's own figures{missing.length > 0 && `; ${missing.length} of ${d.checks.length} checks could not run`}. It cannot see signs, lighting, barriers, crash records or the site itself, so an independent audit team still has to do the audit. The score is PRAMAAN's estimate, not an iRAP star rating.</p>
              <p className="mt-2 text-[13px] text-ink-2">To try bends at other speeds, open the <Link to="/twins/safety">safety twin</Link>.</p>
            </div>}
          </div>
        </>}
      </aside>
    </div>
  )
}

/** The road as a strip: the speed it allows above, the score of each kilometre below. */
function Strip({ d, km, cur, onKm }: { d: Audit; km: number | null; cur?: Issue; onKm: (ch: number) => void }) {
  const X = (ch: number) => ((ch - d.from) / (d.to - d.from)) * 1000
  const top = d.design_speed ?? 100, vs = d.profile.map(p => p.v), lo = Math.min(60, ...vs)
  const Y = (v: number) => 4 + (1 - (v - lo) / Math.max(1, top - lo)) * 46
  const line = d.profile.map((p, i) => `${i ? 'L' : 'M'}${X(p.from).toFixed(1)} ${Y(p.v).toFixed(1)}L${X(p.to).toFixed(1)} ${Y(p.v).toFixed(1)}`).join('')
  const slow = Math.min(...vs)
  return (
    <div className="shrink-0 border-t border-rule-2 bg-sheet px-5 pb-3 pt-3">
      {d.profile.length > 0 && <>
        <div className="flex justify-between text-[12.5px] text-ink-2"><span>Speed the road suits</span><span><span className="num">{slow}</span> to <span className="num">{Math.max(...vs)}</span> km/h</span></div>
        <svg viewBox="0 0 1000 56" preserveAspectRatio="none" className="mt-1 h-[52px] w-full" role="img" aria-label={`Comfortable speed along the road, from ${slow} to ${Math.max(...vs)} km/h`}>
          {cur && cur.ch_from !== null && <rect x={X(cur.ch_from) - 2} width={Math.max(4, X(cur.ch_to!) - X(cur.ch_from) + 4)} y="0" height="56" fill={HEX[cur.level]} opacity=".25" />}
          <path d={line} fill="none" stroke="var(--color-ink)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </svg>
      </>}
      <div className="mt-1 flex h-9 items-end gap-px">
        {d.km.map((k, i) => <button key={k.from} onClick={() => onKm(k.from + 1)} aria-pressed={km === i} title={`${fmtRange(k.from, k.to)}: score ${k.score}`} aria-label={`${fmtRange(k.from, k.to)}, score ${k.score}`} className="min-w-0 transition-opacity hover:opacity-70"
          style={{ flex: k.to - k.from, height: `${(k.score / 5) * 100}%`, background: tone(k.score), opacity: km === null || km === i ? 1 : 0.3 }} />)}
      </div>
      <div className="ch mt-1.5 flex justify-between text-[12px] text-ink-3"><span>{fmtCh(d.from)}</span><span className="font-sans">Select a kilometre</span><span>{fmtCh(d.to)}</span></div>
    </div>
  )
}
