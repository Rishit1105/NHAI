import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { FileSpreadsheet, FileText, ZoomIn, ZoomOut } from 'lucide-react'
import { api, pageUrl, type Evidence, type Review } from '@/lib/api'

/** The exact page with the extracted value highlighted, or the workbook window around the cell. */
export function EvidenceViewer({ items }: { items: Evidence[] }) {
  const [i, setI] = useState(0)
  useEffect(() => setI(0), [items])
  const e = items[i]
  if (!e) return <div className="grid h-full place-items-center text-[12.5px] text-ink-3">No evidence attached.</div>
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-rule bg-sheet-2 px-2 py-1.5">
        {items.map((x, k) => (
          <button key={k} onClick={() => setI(k)} className={`flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] ${k === i ? 'border border-rule bg-sheet font-semibold text-ink shadow-[0_1px_2px_rgba(24,33,45,0.06)]' : 'border border-transparent text-ink-2 hover:bg-reg-wash'}`}>
            {x.sheet ? <FileSpreadsheet size={13} className="text-ok" /> : <FileText size={13} className="text-crit" />}
            <span className="max-w-[220px] truncate">{x.label || x.doc_title}</span>
            <span className="font-mono text-[10.5px] text-ink-3">{x.sheet ? `${x.sheet.trim()}!${(x.cell || '').split(',')[0]}` : `p.${x.page}`}</span>
          </button>
        ))}
      </div>
      <div className="shrink-0 border-b border-rule px-3 py-2 text-[12px]">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-semibold text-ink">{e.doc_title}</span>
          <span className="text-ink-3">›</span>
          <span className="text-ink-2">{e.sheet ? `Sheet ${e.sheet.trim()} · cell ${e.cell}` : `Page ${e.page}`}</span>
          {e.table && <><span className="text-ink-3">›</span><span className="text-ink-2">{e.table}</span></>}
        </div>
        {e.row_text && <div className="mt-1 rounded bg-[#fff6d9] px-2 py-1 font-mono text-[11px] leading-relaxed text-ink-2">{e.row_text}</div>}
        {e.value !== undefined && e.value !== null && <div className="mt-1 text-[11.5px] text-ink-3">Extracted value: <span className="font-semibold text-ink">{String(e.value)}</span></div>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-[#e9ece8]">
        {e.sheet ? <SheetWindow e={e} /> : <PageImage e={e} />}
      </div>
    </div>
  )
}

function PageImage({ e }: { e: Evidence }) {
  const [zoom, setZoom] = useState(1)
  const [loaded, setLoaded] = useState(false)
  const [meta, setMeta] = useState<any>(null)
  const src = pageUrl(e, { zoom: 2 })
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let dead = false, obj: string | null = null
    setLoaded(false); setUrl(null)
    fetch(src).then(async r => {
      const m = JSON.parse(r.headers.get('X-Meta') || 'null'); const b = await r.blob()
      if (dead) return
      obj = URL.createObjectURL(b); setMeta(m); setUrl(obj)
    }).catch(() => {})
    return () => { dead = true; if (obj) URL.revokeObjectURL(obj) }
  }, [src])
  const focusY = meta?.focus ? meta.focus[1] / meta.height : 0
  return (
    <div className="relative p-4">
      <div className="sticky top-0 z-10 mb-2 flex justify-end gap-1">
        <button className="btn btn-sm" onClick={() => setZoom(z => Math.max(0.6, z - 0.2))} aria-label="Zoom out"><ZoomOut size={13} /></button>
        <button className="btn btn-sm" onClick={() => setZoom(z => Math.min(2.4, z + 0.2))} aria-label="Zoom in"><ZoomIn size={13} /></button>
      </div>
      {!loaded && <div className="mx-auto h-[70vh] max-w-[760px] animate-pulse rounded bg-white/70" />}
      {url && <img src={url} alt={`${e.doc_title} page ${e.page} with the extracted value highlighted`}
        onLoad={ev => {
          setLoaded(true)
          const img = ev.currentTarget, sc = img.closest('.overflow-auto') as HTMLElement | null
          if (sc && focusY) { const ir = img.getBoundingClientRect(), sr = sc.getBoundingClientRect(); sc.scrollTop = Math.max(0, sc.scrollTop + ir.top - sr.top + img.clientHeight * focusY - sc.clientHeight / 2.4) }
        }}
        className={`mx-auto block rounded-sm bg-white shadow-[0_4px_18px_rgba(24,33,45,0.12)] ${loaded ? '' : 'hidden'}`}
        style={{ width: `${Math.round(760 * zoom)}px`, maxWidth: 'none' }} />}
      {meta && <div className="mt-2 text-center text-[11px] text-ink-3">Page {meta.page} of {meta.pages} · {meta.highlights} highlight{meta.highlights === 1 ? '' : 's'}</div>}
    </div>
  )
}

function SheetWindow({ e }: { e: Evidence }) {
  const [w, setW] = useState<Awaited<ReturnType<typeof api.sheet>> | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { setW(null); api.sheet(e.file, e.sheet!, e.cell || 'A1').then(setW).catch(x => setErr(String(x))) }, [e.file, e.sheet, e.cell])
  if (err) return <div className="p-4 text-[12px] text-crit">Could not open the workbook window: {err}</div>
  if (!w) return <div className="m-4 h-64 animate-pulse rounded bg-white/70" />
  const hl = new Set(w.highlight)
  return (
    <div className="p-4">
      <div className="overflow-auto rounded-md border border-rule-2 bg-white shadow-[0_4px_18px_rgba(24,33,45,0.1)]">
        <table className="border-collapse font-mono text-[11.5px]">
          <thead><tr><th className="sticky left-0 bg-[#eef1ed] px-2 py-1 text-ink-3" />{w.cols.map(c => <th key={c} className="min-w-[84px] border-b border-l border-rule bg-[#eef1ed] px-2 py-1 text-center font-semibold text-ink-3">{c}</th>)}</tr></thead>
          <tbody>
            {w.rows.map((r, ri) => (
              <tr key={ri}>
                <td className="sticky left-0 border-r border-rule bg-[#eef1ed] px-2 py-1 text-right text-ink-3">{w.origin[0] + ri}</td>
                {r.map((v, ci) => {
                  const ref = `${w.cols[ci]}${w.origin[0] + ri}`
                  const on = hl.has(ref)
                  const bad = typeof v === 'string' && v.startsWith('#')
                  return <td key={ci} className={`max-w-[260px] truncate border-b border-l border-[#eceeea] px-2 py-1 ${on ? 'bg-[#ffe9a8] font-semibold text-ink outline outline-2 -outline-offset-2 outline-[#e0a100]' : bad ? 'text-crit' : 'text-ink-2'}`} title={String(v)}>{String(v)}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 text-[11px] text-ink-3">Sheet “{w.sheet}” · window around {w.highlight.join(', ') || 'A1'} (values as last calculated by Excel)</div>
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
