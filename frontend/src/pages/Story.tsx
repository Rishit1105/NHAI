import { T } from '@/components/Common'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react'
import { api, type Fix, type Tone } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtRange } from '@/lib/fmt'
import { SevBadge } from '@/components/Severity'
import { TwinView, type StoryProp } from '@/twin/TwinView'

const EASE = [0.16, 1, 0.3, 1] as const
export const TONE_TEXT: Record<Tone, string> = { good: 'text-ok', bad: 'text-crit', neutral: 'text-ink-2', info: 'text-reg' }
const TONE_CHIP: Record<Tone, string> = { good: 'border-ok/30 bg-ok-tint', bad: 'border-crit/25 bg-crit-tint', neutral: 'border-rule bg-sheet-2', info: 'border-reg/25 bg-reg-wash' }

/** reading time for a caption: long enough to read it and watch the camera arrive */
const dwell = (t: string) => Math.min(13000, Math.max(6500, 3200 + t.length * 42))

/**
 * Story mode: the twin flies to the finding and explains the suggested change step by step,
 * with the DPR as drawn in red and the suggested change in green.
 */
export default function Story() {
  const { obs = '' } = useParams()
  const nav = useNavigate()
  const applyReview = useStore(s => s.applyReview)
  const [fix, setFix] = useState<Fix | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [adopted, setAdopted] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => { setFix(null); setI(0); setAdopted(false); api.fix(obs).then(setFix).catch(e => setErr(String(e))) }, [obs])
  const steps = fix?.story?.steps ?? []
  const s = steps[i]
  const last = i === steps.length - 1

  // autoplay: advance after each caption's reading time, stop on the last step
  const [started, setStarted] = useState(0)
  useEffect(() => { setStarted(performance.now()) }, [i, playing])
  useEffect(() => {
    if (!playing || !s || last) return
    const t = window.setTimeout(() => setI(v => Math.min(steps.length - 1, v + 1)), dwell(s.text))
    return () => window.clearTimeout(t)
  }, [playing, s, last, steps.length])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return
      if (e.key === 'ArrowRight') { setPlaying(false); setI(v => Math.min(steps.length - 1, v + 1)) }
      if (e.key === 'ArrowLeft') { setPlaying(false); setI(v => Math.max(0, v - 1)) }
      if (e.key === ' ') { e.preventDefault(); setPlaying(p => !p) }
    }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [steps.length])

  const story = useMemo<StoryProp | null>(() => (fix?.story && s ? { range: fix.story.range, cam: s.cam, overlays: fix.story.overlays, show: s.show } : null), [fix, s])
  const rec = fix?.options.find(o => o.recommended)

  const adopt = async () => {
    if (!fix) return
    setBusy(true)
    try {
      const r = await api.setReview(fix.obs.id, { status: 'modified', severity: fix.obs.severity_final, officer: 'Reviewing Officer',
        comment: `Suggested fix: ${fix.title}. ${fix.recommendation.why}` })
      applyReview(r); setAdopted(true)
    } finally { setBusy(false) }
  }

  if (err) return <div className="p-8 text-[13px] text-crit">Could not build the story: {err}</div>
  if (!fix) return <div className="grid h-full place-items-center text-[13px] text-ink-3">Working out the fix and the story…</div>
  if (!fix.story) return (
    <div className="grid h-full place-items-center">
      <div className="panel max-w-[460px] p-5 text-[13px] text-ink-2">
        <div className="text-[15px] font-semibold text-ink">{fix.title}</div>
        <p className="mt-1.5">This finding is about the documents, not a place on the road, so there is nothing to show on the twin.</p>
        <Link className="btn mt-3" to={`/advisor?obs=${fix.obs.id}`}><ArrowLeft size={14} />Back to the advisor</Link>
      </div>
    </div>)

  return (
    <div className="relative h-full overflow-hidden bg-rule">
      <div className="absolute inset-0"><TwinView cid={fix.cid} story={story} /></div>

      {/* what is being shown */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
        <div className="pointer-events-auto max-w-[560px] rounded-xl border border-rule bg-sheet/95 px-3.5 py-2.5 shadow-[0_6px_22px_rgba(24,33,45,0.12)]">
          <Link to={`/advisor?obs=${fix.obs.id}`} className="inline-flex items-center gap-1 text-[12px] text-ink-3 no-underline hover:text-ink"><ArrowLeft size={13} />Advisor</Link>
          <h1 className="mt-0.5 text-[16px] font-semibold leading-snug text-ink">{fix.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
            <SevBadge s={fix.obs.severity_final} />
            <span className="font-mono">{fix.obs.rule_id}</span>
            {fix.obs.ch_from !== null && <span className="ch">{fmtRange(fix.obs.ch_from, fix.obs.ch_to)}</span>}
            <span className="truncate">{fix.obs.title}</span>
          </div>
        </div>
        <div className="pointer-events-auto hidden flex-col gap-1 rounded-xl border border-rule bg-sheet/95 px-3 py-2 text-[11.5px] text-ink-2 shadow-[0_6px_22px_rgba(24,33,45,0.12)] md:flex">
          <Key c="#c62828" t="As drawn in the DPR" />
          <Key c="#2e7d32" t="Suggested change" />
          <Key c="#c77700" t="Land or extent at stake" />
          <span className="sim-tag mt-1 self-start"><T>Screening estimate</T></span>
        </div>
      </div>

      {/* the caption */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-4">
        <div className="pointer-events-auto w-full max-w-[720px] rounded-2xl border border-rule bg-sheet/95 shadow-[0_14px_40px_rgba(24,33,45,0.18)]">
          <div className="flex gap-1 px-4 pt-3" role="tablist" aria-label="Story steps">
            {steps.map((st, k) => (
              <button key={k} role="tab" aria-selected={k === i} aria-label={`Step ${k + 1}: ${st.title}`} onClick={() => { setPlaying(false); setI(k) }}
                className="group relative h-[5px] flex-1 overflow-hidden rounded-full bg-rule">
                {k < i && <span className="absolute inset-0 bg-reg" />}
                {k === i && (playing && !last
                  ? <motion.span key={`${i}-${started}`} className="absolute inset-y-0 left-0 bg-reg" initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ duration: dwell(st.text) / 1000, ease: 'linear' }} />
                  : <span className="absolute inset-0 bg-reg" />)}
                <span className="absolute inset-0 bg-ink/0 transition-colors group-hover:bg-ink/10" />
              </button>
            ))}
          </div>
          <div className="px-5 pb-4 pt-3">
            <AnimatePresence mode="wait">
              <motion.div key={i} initial={{ opacity: 0, y: 8, filter: 'blur(3px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }} transition={{ duration: 0.34, ease: EASE }}>
                <div className="flex items-baseline gap-2">
                  <span className="num text-[12px] font-semibold text-reg">{i + 1}/{steps.length}</span>
                  <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{s.title}</h2>
                </div>
                <p className="mt-1 max-w-[64ch] text-[13.5px] leading-relaxed text-ink-2">{s.text}</p>
                {s.metrics.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {s.metrics.map(m => (
                      <span key={m.label} className={`inline-flex items-baseline gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] ${TONE_CHIP[m.tone]}`}>
                        <span className="text-ink-3">{m.label}</span><span className={`num font-semibold ${TONE_TEXT[m.tone]}`}>{m.value}</span>
                      </span>
                    ))}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-rule pt-3">
              <button className="btn btn-sm" disabled={i === 0} onClick={() => { setPlaying(false); setI(v => Math.max(0, v - 1)) }} aria-label="Previous step"><ChevronLeft size={15} /></button>
              <button className="btn btn-sm" onClick={() => { if (last) { setI(0); setPlaying(true) } else setPlaying(p => !p) }} aria-label={last ? 'Replay' : playing ? 'Pause' : 'Play'}>
                {last ? <><RotateCcw size={13} />Replay</> : playing ? <><Pause size={13} />Pause</> : <><Play size={13} />Play</>}
              </button>
              <button className="btn btn-sm" disabled={last} onClick={() => { setPlaying(false); setI(v => Math.min(steps.length - 1, v + 1)) }} aria-label="Next step"><ChevronRight size={15} /></button>
              <span className="ml-1 hidden text-[11px] text-ink-4 sm:inline">← → to step · space to pause · drag the scene to look around</span>
              <div className="ml-auto flex items-center gap-2">
                {last && rec && <span className="hidden text-[12px] text-ink-3 lg:inline">Recommended: <b className="text-ink">{rec.label}</b></span>}
                {last && (adopted
                  ? <button className="btn btn-sm" onClick={() => nav(`/observations?obs=${fix.obs.id}`)}><Check size={13} className="text-ok" />Recorded on the finding</button>
                  : <button className="btn btn-stamp btn-sm" disabled={busy} onClick={adopt}><Check size={13} />Record this fix on the finding</button>)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function Key({ c, t }: { c: string; t: string }) {
  return <span className="flex items-center gap-2"><span className="h-[5px] w-5 rounded-full" style={{ background: c }} />{t}</span>
}
