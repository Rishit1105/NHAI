import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import { ArrowRight, ChevronLeft, ChevronRight, Crosshair, Eye, EyeOff, FileSpreadsheet, FileText, Play, Scale, ZoomIn, ZoomOut } from 'lucide-react'
import { api, pageUrl, type Evidence, type Review, type Risk, type Tone } from '@/lib/api'
import { SEV_HEX, SEV_TINT } from './Severity'

const EASE = [0.16, 1, 0.3, 1] as const
const REF_HEX = '#1554c0'
/** the risk note goes below the value unless the value is in the lower part of the page */
const NOTE_BELOW = 0.62
const TONE_TEXT: Record<Tone, string> = { good: 'text-ok', bad: 'text-crit', neutral: 'text-ink-2', info: 'text-reg' }


/**
 * The whole source document with the extracted value marked: every page of the PDF (fit to the width, with the
 * marked page first), or the whole worksheet scrolled to the cell. Given an observation id, it also explains the risk
 * on the page itself: the value is boxed in the severity colour, the rest of the page dims, and a note next to the
 * value says what the DPR has, what is required, why that is risky and what to change.
 */
export function EvidenceViewer({ items, obsId }: { items: Evidence[]; obsId?: string }) {
  const [i, setI] = useState(0)
  const [risk, setRisk] = useState<Risk | null>(null)
  const [note, setNote] = useState(true)
  useEffect(() => setI(0), [items])
  useEffect(() => {
    setRisk(null)
    if (!obsId) return
    let dead = false
    api.risk(obsId).then(r => !dead && setRisk(r)).catch(() => {})
    return () => { dead = true }
  }, [obsId])
  const e = items[i]
  if (!e) return <div className="grid h-full place-items-center text-[12.5px] text-ink-3">No evidence attached.</div>
  const mark = risk?.marks[i]
  const lens = obsId ? { risk, role: mark?.role ?? 'found', show: note } : null
  return (
    <div className="flex h-full min-h-0 flex-col">
      {(items.length > 1 || obsId) && <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-rule bg-sheet-2 px-2 py-1.5">
        {items.map((x, k) => {
          const ref = risk?.marks[k]?.role === 'reference'
          return (
            <button key={k} onClick={() => setI(k)} className={`flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] ${k === i ? 'border border-rule bg-sheet font-semibold text-ink shadow-[0_1px_2px_rgba(24,33,45,0.06)]' : 'border border-transparent text-ink-2 hover:bg-reg-wash'}`}>
              {x.sheet ? <FileSpreadsheet size={13} className="text-ok" /> : <FileText size={13} className="text-crit" />}
              <span className="max-w-[220px] truncate">{x.label || x.doc_title}</span>
              <span className="font-mono text-[10.5px] text-ink-3">{x.sheet ? `${x.sheet.trim()}!${(x.cell || '').split(',')[0]}` : `p.${x.page}`}</span>
              {risk && <span className="h-2 w-2 rounded-full" style={{ background: ref ? REF_HEX : SEV_HEX[risk.severity] }} title={ref ? 'Shows the requirement' : 'Shows the DPR value'} />}
            </button>
          )
        })}
        {obsId && (
          <button className="btn btn-ghost btn-sm ml-auto shrink-0" onClick={() => setNote(v => !v)} aria-pressed={note} title="Show or hide the risk note on the page">
            {note ? <EyeOff size={13} /> : <Eye size={13} />}{note ? 'Hide note' : 'Explain on page'}
          </button>
        )}
      </div>}
      {e.sheet ? <SheetWindow e={e} lens={lens} key={`${e.file}|${e.sheet}|${e.cell}`} /> : <PageImage e={e} lens={lens} key={`${e.file}|${e.page}`} />}
    </div>
  )
}

type Lens = { risk: Risk | null; role: 'found' | 'reference'; show: boolean } | null

/** the document's name and where in it the value sits */
function Where({ e, children }: { e: Evidence; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-rule bg-sheet px-3 py-1.5 text-[12px]">
      <span className="truncate font-semibold text-ink" title={e.doc_title}>{e.doc_title}</span>
      {e.chapter && <><span className="text-ink-4">›</span><span className="max-w-[34ch] truncate text-ink-2" title={e.chapter}>{e.chapter}</span></>}
      {e.table && <><span className="text-ink-4">›</span><span className="truncate text-ink-2">{e.table}</span></>}
      {e.row_text && <span className="max-w-[46ch] truncate rounded bg-minor-tint px-1.5 py-px font-mono text-[11px] text-ink-2" title={e.row_text}>{e.row_text}</span>}
      <div className="ml-auto flex items-center gap-1">{children}</div>
    </div>
  )
}

function PageImage({ e, lens }: { e: Evidence; lens: Lens }) {
  const home = e.page ?? 1
  const [pg, setPg] = useState(home)
  const [typed, setTyped] = useState(String(home))
  const [zoom, setZoom] = useState(1)
  const [fit, setFit] = useState(760)
  const [loaded, setLoaded] = useState(false)
  const [meta, setMeta] = useState<any>(null)
  const [pages, setPages] = useState<number | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const scRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const marked = pg === home
  useEffect(() => setTyped(String(pg)), [pg])

  // fit the page to the width of the pane
  useLayoutEffect(() => {
    const el = scRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setFit(Math.max(320, Math.min(1180, el.clientWidth - 48))))
    ro.observe(el); return () => ro.disconnect()
  }, [])

  const src = marked ? pageUrl(e, { zoom: 2.2, plain: !!lens }) : pageUrl({ ...e, page: pg, boxes: [], search: undefined }, { zoom: 2.2 })
  useEffect(() => {
    let dead = false, obj: string | null = null
    setLoaded(false)
    fetch(src).then(async r => {
      const m = JSON.parse(r.headers.get('X-Meta') || 'null'); const b = await r.blob()
      if (dead) return
      obj = URL.createObjectURL(b); setMeta(m); setPages(m?.pages ?? null); setUrl(obj)
    }).catch(() => {})
    return () => { dead = true; if (obj) URL.revokeObjectURL(obj) }
  }, [src])

  const W = Math.round(fit * zoom)
  const H = meta ? Math.round(W * meta.height / meta.width) : Math.round(W * 1.414)
  // bring the value and its note into view: the note sits below the value, or above it near the foot of the page
  const scrollToFocus = () => {
    const box = boxRef.current, sc = scRef.current
    if (!box || !sc) return
    if (!marked || !meta?.focus) { sc.scrollTo({ top: 0 }); return }
    const k = W / meta.width, [, y0, , y1] = meta.focus
    const below = !lens || y1 / meta.height < NOTE_BELOW
    const want = lens ? (below ? y0 * k - 90 : y0 * k - 470) : y0 * k - sc.clientHeight / 3
    const br = box.getBoundingClientRect(), sr = sc.getBoundingClientRect()
    const cx = (meta.focus[0] + meta.focus[2]) / 2 * k
    sc.scrollTo({ top: Math.max(0, sc.scrollTop + br.top - sr.top + want), left: Math.max(0, sc.scrollLeft + br.left - sr.left + cx - sc.clientWidth / 2), behavior: 'smooth' })
  }
  // keep the value in view when the pane is resized or zoomed
  const focusRef = useRef(scrollToFocus)
  focusRef.current = scrollToFocus
  useEffect(() => {
    if (!loaded) return
    const t = window.setTimeout(() => focusRef.current(), 120)
    return () => window.clearTimeout(t)
  }, [W, loaded])
  // drag to pan a zoomed page
  const pan = (d: React.PointerEvent) => {
    const sc = scRef.current
    if (!sc || zoom <= 1 || d.button !== 0 || d.pointerType === 'touch' || (d.target as HTMLElement).closest('button,a,input')) return
    d.preventDefault()
    const x = d.clientX, y = d.clientY, l = sc.scrollLeft, t = sc.scrollTop
    const move = (m: PointerEvent) => sc.scrollTo(l - (m.clientX - x), t - (m.clientY - y))
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
  }
  const go = (n: number) => setPg(Math.max(1, Math.min(pages ?? n, n)))
  const nRects = marked ? meta?.rects?.length ?? 0 : 0
  const col = lens?.role === 'reference' ? REF_HEX : lens?.risk ? SEV_HEX[lens.risk.severity] : '#e0a100'

  return (
    <>
      <Where e={e}>
        <button className="btn btn-ghost btn-sm !px-1.5" disabled={pg <= 1} onClick={() => go(pg - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
        <span className="flex items-center gap-1 text-[11.5px] text-ink-3">Page
          <input className="field h-7 w-12 !px-1 text-center text-[12px]" value={typed} onChange={x => setTyped(x.target.value.replace(/\D/g, ''))}
            onKeyDown={x => { if (x.key === 'Enter') go(Number(typed) || pg) }} onBlur={() => setTyped(String(pg))} aria-label="Page number" />
          of <span className="num">{pages ?? '…'}</span></span>
        <button className="btn btn-ghost btn-sm !px-1.5" disabled={pages !== null && pg >= pages} onClick={() => go(pg + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
        {marked
          ? nRects > 0 && <span className="ml-1 flex items-center gap-1.5 text-[11.5px] text-ink-2"><span className="h-2 w-2 rounded-full" style={{ background: col }} />Marked on this page</span>
          : <button className="btn btn-primary btn-sm ml-1" onClick={() => setPg(home)}><Crosshair size={13} />Back to the marked page ({home})</button>}
        <span className="mx-1 h-5 w-px bg-rule" />
        <button className="btn btn-ghost btn-sm !px-1.5" onClick={() => setZoom(z => Math.max(0.5, +(z / 1.25).toFixed(2)))} aria-label="Zoom out"><ZoomOut size={14} /></button>
        <button className="btn btn-ghost btn-sm num min-w-[64px] justify-center text-[11.5px]" onClick={() => setZoom(1)} title="Fit the page to the width">{zoom === 1 ? 'Fit width' : `${Math.round(zoom * 100)}%`}</button>
        <button className="btn btn-ghost btn-sm !px-1.5" onClick={() => setZoom(z => Math.min(5, +(z * 1.25).toFixed(2)))} aria-label="Zoom in"><ZoomIn size={14} /></button>
      </Where>
      <div ref={scRef} className={`min-h-0 flex-1 overflow-auto bg-rule ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`} onPointerDown={pan}>
        <div className="w-max min-w-full px-6 py-5">
          {!loaded && <div className="mx-auto animate-pulse rounded bg-white/70" style={{ width: W, height: Math.min(H, 900) }} />}
          {url && (
            <div ref={boxRef} className={`relative mx-auto ${loaded ? '' : 'hidden'}`} style={{ width: W, height: H }}>
              <img src={url} alt={`${e.doc_title}, page ${pg}`} onLoad={() => { setLoaded(true); requestAnimationFrame(scrollToFocus) }}
                className="block rounded-sm bg-white shadow-[0_4px_18px_rgba(24,33,45,0.12)]" style={{ width: W, maxWidth: 'none' }} />
              {loaded && marked && lens && meta && <PageLens meta={meta} W={W} H={H} lens={lens} key={src} />}
            </div>
          )}
          {loaded && pages !== null && (
            <div className="mx-auto mt-3 flex items-center justify-center gap-2 text-[11.5px] text-ink-3">
              {pg > 1 && <button className="btn btn-sm" onClick={() => go(pg - 1)}><ChevronLeft size={13} />Page {pg - 1}</button>}
              <span>Page {pg} of {pages}</span>
              {pg < pages && <button className="btn btn-sm" onClick={() => go(pg + 1)}>Page {pg + 1}<ChevronRight size={13} /></button>}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function SheetWindow({ e, lens }: { e: Evidence; lens: Lens }) {
  const [w, setW] = useState<Awaited<ReturnType<typeof api.sheet>> | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const scRef = useRef<HTMLDivElement>(null)
  useEffect(() => { setW(null); api.sheet(e.file, e.sheet!, e.cell || 'A1', true).then(setW).catch(x => setErr(String(x))) }, [e.file, e.sheet, e.cell])
  const toCell = (smooth = false) => {
    const sc = scRef.current, c = sc?.querySelector('[data-hl]') as HTMLElement | null
    if (!sc || !c) return
    const cr = c.getBoundingClientRect(), sr = sc.getBoundingClientRect()
    sc.scrollTo({ top: Math.max(0, sc.scrollTop + cr.top - sr.top - sc.clientHeight / 3), left: Math.max(0, sc.scrollLeft + cr.left - sr.left - 140), behavior: smooth ? 'smooth' : 'auto' })
  }
  useEffect(() => { if (w) requestAnimationFrame(() => toCell()) }, [w])
  if (err) return <div className="p-4 text-[12px] text-crit">Could not open the workbook: {err}</div>
  const hl = new Set(w?.highlight ?? [])
  const col = lens ? (lens.role === 'reference' ? REF_HEX : lens.risk ? SEV_HEX[lens.risk.severity] : '#e0a100') : '#e0a100'
  const tint = lens ? (lens.role === 'reference' ? '#e6edf6' : lens.risk ? SEV_TINT[lens.risk.severity] : '#ffe9a8') : '#ffe9a8'
  return (
    <>
      <Where e={e}>
        <span className="text-[11.5px] text-ink-3">Sheet <b className="font-semibold text-ink-2">{w?.sheet ?? e.sheet}</b>{w && <> · <span className="num">{w.rows.length}</span> rows</>}</span>
        <button className="btn btn-primary btn-sm ml-1" onClick={() => toCell(true)} disabled={!w}><Crosshair size={13} />Go to {(e.cell || '').split(',')[0]}</button>
      </Where>
      <div className="relative min-h-0 flex-1">
        <div ref={scRef} className="absolute inset-0 overflow-auto bg-sheet">
          {!w ? <div className="m-4 h-64 animate-pulse rounded bg-sheet-2" /> : (
            <table className="border-separate border-spacing-0 font-mono text-[11.5px]">
              <thead><tr>
                <th className="sticky left-0 top-0 z-20 border-b border-r border-rule bg-rule px-2 py-1" />
                {w.cols.map(c => <th key={c} className="sticky top-0 z-10 min-w-[84px] border-b border-r border-rule bg-rule px-2 py-1 text-center font-semibold text-ink-3">{c}</th>)}
              </tr></thead>
              <tbody>
                {w.rows.map((r, ri) => (
                  <tr key={ri}>
                    <td className="sticky left-0 z-10 border-b border-r border-rule bg-rule px-2 py-1 text-right text-ink-3">{w.origin[0] + ri}</td>
                    {r.map((v, ci) => {
                      const ref = `${w.cols[ci]}${w.origin[0] + ri}`
                      const on = hl.has(ref)
                      const bad = typeof v === 'string' && v.startsWith('#')
                      return (
                        <td key={ci} data-hl={on ? '' : undefined} className={`relative max-w-[260px] truncate border-b border-r border-rule px-2 py-1 ${on ? 'font-semibold text-[#0f1d33]' : bad ? 'text-crit' : lens?.show ? 'text-ink-3' : 'text-ink-2'}`}
                          style={on ? { background: tint, outline: `2px solid ${col}`, outlineOffset: -2 } : undefined} title={String(v)}>
                          {String(v)}
                          {on && lens?.show && <motion.span className="pointer-events-none absolute inset-0" style={{ outline: `2px solid ${col}` }} initial={{ opacity: 0.9, scale: 1 }} animate={{ opacity: 0, scale: 1.35 }} transition={{ duration: 1.3, repeat: 2, ease: 'easeOut' }} />}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <AnimatePresence>
          {lens?.show && lens.risk && w && (
            <motion.div initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.4, delay: 0.2, ease: EASE }}
              className="absolute right-4 top-4 z-30 w-[360px] max-w-[calc(100%-32px)]">
              <RiskNote risk={lens.risk} role={lens.role} />
            </motion.div>
          )}
        </AnimatePresence>
        <div className="pointer-events-none absolute bottom-2 left-3 z-20 rounded bg-sheet/90 px-1.5 py-px text-[10.5px] text-ink-3">Values as last calculated by Excel</div>
      </div>
    </>
  )
}

/** spotlight on the value, a pulsing box in the severity colour and the risk note anchored to it */
function PageLens({ meta, W, H, lens }: { meta: any; W: number; H: number; lens: NonNullable<Lens> }) {
  const k = W / meta.width
  const rects: number[][] = meta.rects ?? []
  const col = lens.role === 'reference' ? REF_HEX : lens.risk ? SEV_HEX[lens.risk.severity] : '#e0a100'
  const pad = 3
  const u = rects.length ? rects.reduce((a, r) => [Math.min(a[0], r[0]), Math.min(a[1], r[1]), Math.max(a[2], r[2]), Math.max(a[3], r[3])], [1e9, 1e9, -1e9, -1e9]) : null
  const NOTE_W = Math.min(340, W - 16)
  const below = u ? u[3] / meta.height < NOTE_BELOW : true
  const left = u ? Math.max(8, Math.min(W - NOTE_W - 8, u[0] * k - 24)) : W - NOTE_W - 8
  const top = u ? (below ? u[3] * k + 16 : undefined) : 12
  const bottom = u && !below ? H - u[1] * k + 16 : undefined
  const pointer = u ? Math.max(18, Math.min(NOTE_W - 18, ((u[0] + u[2]) / 2) * k - left)) : null
  return (
    <>
      <svg className="pointer-events-none absolute inset-0" width={W} height={H} viewBox={`0 0 ${meta.width} ${meta.height}`} aria-hidden>
        <defs>
          <mask id={`hole-${meta.page}`}>
            <rect width={meta.width} height={meta.height} fill="#fff" />
            {rects.map((r, i) => <rect key={i} x={r[0] - pad} y={r[1] - pad} width={r[2] - r[0] + 2 * pad} height={r[3] - r[1] + 2 * pad} rx={2} fill="#000" />)}
          </mask>
        </defs>
        <AnimatePresence>
          {lens.show && rects.length > 0 && (
            <motion.rect key="dim" width={meta.width} height={meta.height} fill="#18212d" mask={`url(#hole-${meta.page})`}
              initial={{ opacity: 0 }} animate={{ opacity: 0.28 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }} />
          )}
        </AnimatePresence>
        {rects.map((r, i) => (
          <g key={i}>
            <rect x={r[0] - pad} y={r[1] - pad} width={r[2] - r[0] + 2 * pad} height={r[3] - r[1] + 2 * pad} rx={2} fill={col} fillOpacity={0.14} stroke={col} strokeWidth={1.6} />
            {lens.show && (
              <motion.rect x={r[0] - pad} y={r[1] - pad} width={r[2] - r[0] + 2 * pad} height={r[3] - r[1] + 2 * pad} rx={3} fill="none" stroke={col} strokeWidth={1.4}
                initial={{ opacity: 0.9, scale: 1 }} animate={{ opacity: 0, scale: 1.6 }} transition={{ duration: 1.4, repeat: 2, ease: 'easeOut', delay: 0.2 + i * 0.12 }}
                style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
            )}
          </g>
        ))}
      </svg>
      <AnimatePresence>
        {lens.show && lens.risk && (
          <motion.div key="note" initial={{ opacity: 0, y: below ? -8 : 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: below ? -6 : 6 }}
            transition={{ duration: 0.4, delay: 0.3, ease: EASE }} className="absolute z-10" style={{ left, top, bottom, width: NOTE_W }}>
            {pointer !== null && (
              <span className="absolute h-3 w-3 rotate-45 border-rule bg-sheet" style={{ left: pointer - 6, ...(below ? { top: -6, borderLeftWidth: 1, borderTopWidth: 1 } : { bottom: -6, borderRightWidth: 1, borderBottomWidth: 1 }) }} />
            )}
            <RiskNote risk={lens.risk} role={lens.role} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

/** what the DPR has, what is required, why that is risky and what to change */
function RiskNote({ risk, role }: { risk: Risk; role: 'found' | 'reference' }) {
  const nav = useNavigate()
  const c = SEV_HEX[risk.severity]
  return (
    <div className="max-h-[420px] overflow-y-auto rounded-xl border border-rule bg-sheet text-left shadow-[0_14px_36px_rgba(24,33,45,0.22)]">
      <div className="flex items-center gap-2 rounded-t-xl px-3 py-2" style={{ background: SEV_TINT[risk.severity] }}>
        <span className="text-[12px] font-bold" style={{ color: c }}>{risk.level}</span>
        <span className="text-[11.5px] text-ink-2">· {risk.area}</span>
        {role === 'reference' && <span className="ml-auto rounded-md bg-sheet px-1.5 py-px text-[10.5px] font-semibold text-reg">The requirement</span>}
      </div>
      <div className="px-3 pb-3 pt-2.5">
        {(risk.found || risk.required) && (
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className={`rounded-lg border px-2.5 py-1.5 ${role === 'found' ? 'border-crit/30 bg-crit-tint' : 'border-rule bg-sheet-2'}`}>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-ink-3">In the DPR</div>
              <div className="num text-[15px] font-bold leading-tight text-crit">{risk.found ?? '–'}</div>
            </div>
            <ArrowRight size={14} className="text-ink-4" />
            <div className={`rounded-lg border px-2.5 py-1.5 ${role === 'reference' ? 'border-reg/30 bg-reg-wash' : 'border-rule bg-sheet-2'}`}>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-ink-3">Required</div>
              <div className="num text-[13px] font-bold leading-tight text-ink">{risk.required ?? '–'}</div>
            </div>
          </div>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-3">
          {risk.gap && <span className="rounded-md bg-crit px-1.5 py-px font-semibold text-white">{risk.gap}</span>}
          <span className="truncate" title={risk.clause_title}>{risk.clause}</span>
        </div>
        <div className="mt-2.5 text-[11.5px] font-semibold text-ink">Why this is {risk.level.toLowerCase()}</div>
        <ul className="mt-1 space-y-1">
          {risk.why.map((w, i) => (
            <li key={i} className="flex gap-2 text-[12px] leading-snug text-ink-2">
              <span className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c }} />{w}
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-[11px] leading-snug text-ink-3">{risk.meaning}</p>
        {risk.fix && (
          <div className="mt-2.5 rounded-lg bg-ok-tint px-2.5 py-2">
            <div className="text-[11.5px] font-semibold text-ink">Suggested change: {risk.fix.title}</div>
            {risk.fix.option && <div className="text-[11.5px] text-ink-2">{risk.fix.option}{risk.fix.cost_cr ? ` · about ₹${risk.fix.cost_cr.toFixed(2)} Cr` : ''}</div>}
            {risk.fix.effects.length > 0 && (
              <div className="mt-1 space-y-0.5">
                {risk.fix.effects.map(ef => (
                  <div key={ef.label} className="flex items-baseline gap-1.5 text-[11.5px]">
                    <span className="min-w-0 flex-1 truncate text-ink-3">{ef.label}</span>
                    <span className="num text-ink-3">{ef.before}</span><ArrowRight size={10} className="text-ink-4" /><span className={`num font-semibold ${TONE_TEXT[ef.tone]}`}>{ef.after}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-2 flex gap-1.5">
              <button className="btn btn-sm" onClick={() => nav(`/advisor?obs=${risk.id}`)}><Scale size={12} />Compare options</button>
              {risk.fix.story && <button className="btn btn-primary btn-sm" onClick={() => nav(`/story/${risk.id}`)}><Play size={12} />Play on twin</button>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** The officer's rubber stamp — violet ink is reserved for decisions. */
export function Stamp({ review, serial, animate = true }: { review: Review; serial: string; animate?: boolean }) {
  const word = review.status === 'accepted' ? 'ACCEPTED' : review.status === 'rejected' ? 'NOT ACCEPTED' : review.status === 'modified' ? 'MODIFIED' : 'REOPENED'
  const d = new Date(review.updated * 1000)
  const date = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  return (
    <AnimatePresence mode="wait">
      <motion.div key={review.status + review.updated}
        initial={animate ? { scale: 1.7, rotate: -14, opacity: 0, filter: 'blur(3px)' } : false}
        animate={{ scale: 1, rotate: -6, opacity: 1, filter: 'blur(0px)' }}
        transition={{ type: 'spring', stiffness: 520, damping: 24, mass: 0.9 }}
        className="inline-block select-none"
        aria-label={`Test-checked: ${word} by ${review.officer} on ${date}`}>
        <svg width="236" height="92" viewBox="0 0 236 92" className="block">
          <defs>
            <filter id="ink" x="-5%" y="-5%" width="110%" height="110%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n" />
              <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.25" result="m" />
              <feComposite in="SourceGraphic" in2="m" operator="in" />
            </filter>
          </defs>
          <g filter="url(#ink)" fill="none" stroke="#5b3fa8">
            <rect x="3" y="3" width="230" height="86" rx="9" strokeWidth="3" />
            <rect x="9" y="9" width="218" height="74" rx="5" strokeWidth="1.2" />
            <text x="118" y="27" textAnchor="middle" fill="#5b3fa8" stroke="none" fontSize="10" fontWeight="700" letterSpacing="2.4" fontFamily="Public Sans">TEST-CHECKED</text>
            <line x1="22" x2="214" y1="33" y2="33" strokeWidth="1" />
            <text x="118" y="54" textAnchor="middle" fill="#5b3fa8" stroke="none" fontSize={word.length > 9 ? 17 : 21} fontWeight="800" letterSpacing="1.5" fontFamily="Public Sans">{word}</text>
            <text x="22" y="74" fill="#5b3fa8" stroke="none" fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono">{serial}</text>
            <text x="214" y="74" textAnchor="end" fill="#5b3fa8" stroke="none" fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono">RO · {date}</text>
          </g>
        </svg>
      </motion.div>
    </AnimatePresence>
  )
}
