import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api, pageUrl, type CoverageDoc, type CoverageItem, type CoveragePage, type CoverStatus, type Evidence } from '@/lib/api'
import { useStore } from '@/lib/store'
import { int } from '@/lib/fmt'
import { PageHeader, Stat, openEvidence } from '@/components/Common'

const STATUS: { key: CoverStatus; label: string; means: string; hex: string; mark?: string }[] = [
  { key: 'finding', label: 'Finding', means: 'An observation points at it', hex: '#e8710a' },
  { key: 'checked', label: 'Checked', means: 'A rule used a value from it', hex: '#2c5c9a' },
  { key: 'extracted', label: 'Extracted, no rule', means: 'A value was taken, but no rule uses it', hex: '#9db8da' },
  { key: 'read', label: 'Read only', means: 'Text was read; no value was taken', hex: '#d3d9d3' },
  { key: 'failed', label: 'Could not read', means: 'It should have been read and was not', hex: '#b3261e', mark: '×' },
  { key: 'unread', label: 'No reader', means: 'PRAMAAN cannot read this kind of document', hex: '#66717e', mark: '–' },
  { key: 'blank', label: 'Blank', means: 'Nothing on it', hex: '#ffffff' },
]
const OF = Object.fromEntries(STATUS.map(s => [s.key, s])) as Record<CoverStatus, (typeof STATUS)[number]>
const LINES = ['finding', 'checked', 'extracted', 'read'] as const
const KIND: Record<string, string> = { failed: 'Could not read', unread: 'No reader', low: 'Unsure reading', not_found: 'Place not found', broken: 'Broken formula' }

export default function Coverage() {
  const review = useStore(s => s.review)
  const [data, setData] = useState<{ docs: CoverageDoc[]; queue: CoverageItem[] } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [only, setOnly] = useState<CoverStatus | null>(null)
  const [sp, setSp] = useSearchParams()
  useEffect(() => {
    if (!review) return
    let dead = false
    setData(null); setErr(null)
    api.coverage().then(d => !dead && setData(d)).catch(e => !dead && setErr(String(e)))
    return () => { dead = true }
  }, [review])

  const docs = data?.docs ?? []
  const tiles = docs.flatMap(d => d.tiles)
  const count = (k: CoverStatus) => tiles.filter(t => t.status === k).length
  const lines = docs.reduce((a, d) => a + d.lines, 0)
  const sum = (ks: readonly ('finding' | 'checked' | 'extracted' | 'read')[]) => docs.reduce((a, d) => a + ks.reduce((x, k) => x + d[k], 0), 0)
  const part = (n: number) => lines ? `${Math.round(n / lines * 100)}%` : '—'
  const used = sum(['finding', 'checked'])
  const idle = docs.filter(d => d.tiles.length > 0 && d.tiles.every(t => t.status === 'read' || t.status === 'extracted' || t.status === 'blank'))

  const file = sp.get('file'), page = Number(sp.get('page')) || 0
  const open = docs.find(d => d.file === file && d.ext === 'pdf') && page ? { file: file!, page } : null
  const show = (d: CoverageDoc, key: string | number) => {
    if (d.ext === 'pdf') setSp({ file: d.file, page: String(key) }, { replace: true })
    else if (d.ext === 'xlsx') openEvidence({ doc: d.role, doc_title: d.role_label, file: d.file, sheet: String(key), cell: 'A1' } as Evidence)
  }
  const look = (q: CoverageItem) => {
    if (q.sheet) openEvidence({ doc: '', doc_title: q.file, file: q.file, sheet: q.sheet, cell: q.cell ?? 'A1' } as Evidence)
    else if (q.page) openEvidence({ doc: '', doc_title: q.file, file: q.file, page: q.page, boxes: q.boxes } as Evidence, KIND[q.kind])
  }

  return (
    <div className="mx-auto max-w-[1680px] px-4 py-5 sm:px-6">
      <PageHeader title="Coverage" req="Requirements i, iv">
        Every page and sheet in the package, coloured by what PRAMAAN did with it. Statuses are recorded while the checks run, so a grey page is one no check has looked at.
      </PageHeader>
      {err ? <div className="panel p-6 text-[13px] text-ink-2">Coverage is not available for this package: {err}</div>
        : !data ? <div className="panel h-[520px] animate-pulse bg-sheet-2" /> : (
          <>
            <div className="panel mb-4 grid grid-cols-2 divide-x divide-rule lg:grid-cols-5">
              <Stat label="Pages and sheets" value={int(tiles.length)} sub={`${docs.length} documents`} />
              <Stat label="Opened and read" value={`${tiles.length - count('failed') - count('unread')} / ${tiles.length}`} sub={count('failed') + count('unread') ? `${count('failed') + count('unread')} need an officer` : 'none left unread'} />
              <Stat label="Lines and rows used by a check" value={part(used)} sub={`${int(used)} of ${int(lines)}`} />
              <Stat label="Extracted, no rule uses it" value={part(sum(['extracted']))} sub={`${int(sum(['extracted']))} lines and rows`} />
              <Stat label="Needs a look" value={data.queue.length} sub="listed below" />
            </div>

            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,620px)]">
              <section className="panel overflow-hidden">
                <div className="flex flex-wrap items-center gap-1.5 border-b border-rule px-4 py-2.5">
                  {STATUS.filter(s => count(s.key) > 0).map(s => (
                    <button key={s.key} onClick={() => setOnly(only === s.key ? null : s.key)} aria-pressed={only === s.key} title={s.means}
                      className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] ${only === s.key ? 'border-reg bg-reg-wash font-semibold text-ink' : 'border-transparent text-ink-2 hover:bg-reg-wash'}`}>
                      <span className="grid h-3 w-3 place-items-center rounded-[3px] border border-ink/10 text-[9px] font-bold leading-none text-white" style={{ background: s.hex }}>{s.mark}</span>
                      {s.label}<span className="num text-ink-3">{count(s.key)}</span>
                    </button>
                  ))}
                </div>
                {docs.map(d => {
                  const all = d.lines || 1
                  return (
                    <div key={d.file} className="border-b border-[#eceeea] px-4 py-3 last:border-0">
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-0 truncate text-[12.5px] font-semibold text-ink" title={d.file}>{d.role_label}</span>
                        <span className="ml-auto shrink-0 text-[11px] text-ink-3"><span className="num">{d.tiles.length}</span> {d.ext === 'pdf' ? 'pages' : d.ext === 'xlsx' ? 'sheets' : 'file'} · <span className="num">{Math.round((d.finding + d.checked) / all * 100)}%</span> used by a check</span>
                      </div>
                      <div className="mt-1.5 flex h-[4px] overflow-hidden rounded-full bg-[#eceee9]" aria-hidden>
                        {LINES.map(k => <span key={k} style={{ width: `${d[k] / all * 100}%`, background: OF[k].hex }} />)}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-[3px]">
                        {d.tiles.map(t => {
                          const s = OF[t.status], sel = open?.file === d.file && open.page === t.key
                          const tip = `${t.label}: ${s.label.toLowerCase()}${t.note ? `. ${t.note}` : t.units ? `. ${t.finding + t.checked} of ${t.units} ${d.ext === 'pdf' ? 'lines' : 'rows'} used by a check` : ''}`
                          return (
                            <button key={t.key} onClick={() => show(d, t.key)} title={tip} aria-label={tip} disabled={d.ext !== 'pdf' && d.ext !== 'xlsx'}
                              className={`grid h-[22px] w-[18px] place-items-center rounded-[3px] border text-[11px] font-bold text-white transition-transform hover:scale-110 disabled:hover:scale-100 ${sel ? 'border-ink ring-2 ring-ink' : 'border-ink/10'}`}
                              style={{ background: s.hex, opacity: only && only !== t.status ? 0.15 : 1 }}>{s.mark}</button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </section>
              <div className="xl:sticky xl:top-4">
                {open ? <PagePanel {...open} onPage={p => setSp({ file: open.file, page: String(p) }, { replace: true })} /> : (
                  <section className="panel px-5 py-6">
                    <div className="text-[13.5px] font-semibold text-ink">Select a page to see its lines</div>
                    <ul className="mt-3 space-y-2">
                      {STATUS.filter(s => s.key !== 'blank').map(s => <li key={s.key} className="flex items-baseline gap-2.5 text-[12.5px]"><span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: s.hex }} /><span className="w-[130px] shrink-0 font-medium text-ink">{s.label}</span><span className="text-ink-3">{s.means}</span></li>)}
                    </ul>
                    {idle.length > 0 && <p className="mt-4 border-t border-rule pt-3 text-[12.5px] leading-relaxed text-ink-2"><b className="font-semibold text-ink">Read, but not used by any check:</b> {idle.map(d => d.role_label).join(', ')}.</p>}
                  </section>
                )}
              </div>
            </div>

            <section className="panel mt-4 overflow-hidden">
              <div className="panel-head"><span className="panel-title">Needs a look</span><span className="num ml-1 text-[12px] text-ink-3">{data.queue.length}</span>
                <span className="ml-2 text-[11.5px] text-ink-3">what PRAMAAN could not read, or is unsure of</span></div>
              {data.queue.length === 0 ? <div className="px-4 py-5 text-[12.5px] text-ink-3">Everything was read, and no reading is in doubt.</div> : (
                <div className="max-h-[420px] overflow-auto"><table className="tbl min-w-[720px]">
                  <thead><tr><th>Why</th><th>Document</th><th>Where</th><th>What to check</th><th className="r">Confidence</th></tr></thead>
                  <tbody>{data.queue.map((q, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap font-medium text-ink">{KIND[q.kind] ?? q.kind}</td><td>{q.file}</td>
                      <td className="whitespace-nowrap">{q.page || q.sheet ? <button className="text-reg underline" onClick={() => look(q)}>{q.sheet ? `${q.sheet} ${q.cell ?? ''}` : `Page ${q.page}`}</button> : 'Whole file'}</td>
                      <td>{q.what}</td><td className="r num">{q.conf == null ? '—' : `${Math.round(q.conf * 100)}%`}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
              <p className="border-t border-rule px-4 py-2 text-[11.5px] text-ink-3">Confidence is only measured for scanned sheets read by OCR. Text in a PDF or a spreadsheet cell is read exactly, so it has none.</p>
            </section>
          </>
        )}
    </div>
  )
}

function PagePanel({ file, page, onPage }: { file: string; page: number; onPage: (p: number) => void }) {
  const [v, setV] = useState<CoveragePage | null>(null)
  const [err, setErr] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const seq = useRef(0)
  useEffect(() => {
    const n = ++seq.current
    setErr(false); setHover(null)
    api.coveragePage(file, page).then(x => n === seq.current && setV(x)).catch(() => n === seq.current && setErr(true))
  }, [file, page])
  const src = useMemo(() => pageUrl({ doc: '', doc_title: file, file, page, boxes: [] } as Evidence, { zoom: 2 }), [file, page])
  const ready = v && v.file === file && v.page === page ? v : null
  const line = ready && hover !== null ? ready.lines[hover] : null
  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <span className="panel-title min-w-0 truncate" title={file}>{file}</span>
        <div className="ml-auto flex shrink-0 items-center gap-1 text-[12px] text-ink-3">
          <button className="btn btn-ghost btn-sm !px-1.5" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
          <span className="num whitespace-nowrap">{page} of {ready?.pages ?? '…'}</span>
          <button className="btn btn-ghost btn-sm !px-1.5" disabled={!ready || page >= ready.pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
        </div>
      </div>
      {err ? <div className="p-5 text-[12.5px] text-crit">This page could not be opened.</div> : (
        <div className="max-h-[72vh] overflow-auto bg-[#e3e7e2] p-3">
          <div className="relative">
            <img src={src} alt={`${file}, page ${page}`} className="block w-full bg-white" style={ready ? { aspectRatio: `${ready.width} / ${ready.height}` } : undefined} />
            {ready && (
              <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${ready.width} ${ready.height}`} onMouseLeave={() => setHover(null)}>
                {ready.lines.map((l, i) => (
                  <rect key={i} x={l.box[0] - 1} y={l.box[1] - 0.5} width={l.box[2] - l.box[0] + 2} height={l.box[3] - l.box[1] + 1} rx={1.5} fill={l.status === 'read' ? '#66717e' : OF[l.status].hex}
                    fillOpacity={l.status === 'read' ? 0.07 : 0.3} stroke={i === hover ? '#18212d' : 'none'} strokeWidth={1} onMouseEnter={() => setHover(i)} />
                ))}
              </svg>
            )}
          </div>
        </div>
      )}
      <div className="flex min-h-[38px] items-center gap-2 border-t border-rule px-4 py-2 text-[12px]">
        {line ? <><span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: OF[line.status].hex }} /><b className="shrink-0 font-semibold text-ink">{OF[line.status].label}</b><span className="truncate text-ink-3">{line.text}</span></>
          : ready && <span className="flex flex-wrap gap-x-4 gap-y-1">{LINES.map(k => <span key={k} className="flex items-center gap-1.5 text-ink-3"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: OF[k].hex }} />{OF[k].label} <span className="num text-ink">{ready.lines.filter(l => l.status === k).length}</span></span>)}</span>}
        {ready && [...new Set(ready.lines.map(l => l.obs).filter(Boolean))].length > 0 && <Link to={`/observations?obs=${ready.lines.find(l => l.obs)!.obs}`} className="ml-auto shrink-0">Open finding</Link>}
      </div>
    </section>
  )
}
