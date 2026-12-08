import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ScanLine } from 'lucide-react'
import { api, type Evidence, type Observation } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh } from '@/lib/fmt'
import { PageHeader, RuleTable } from '@/components/Common'
import { EvidenceViewer } from '@/components/Evidence'
import { SevGlyph } from '@/components/Severity'

interface Field { value: any; conf: number; ev: Evidence }
interface Sheet {
  page: number; page_type: string; source: 'vector' | 'ocr'; kind: string | null; kind_label?: string | null; ch: number | null
  status: 'read' | 'unread'; error?: string | null; confidence: number; fields: Record<string, Field>; ev: Evidence
}

const LABEL: Record<string, string> = {
  drawing_no: 'Drawing no.', title: 'Title', revision: 'Revision', scale: 'Scale', chainage: 'Chainage', structure_id: 'Structure ID', date: 'Date', consultant: 'Consultant',
  spans: 'Span arrangement', overall: 'Overall length', chain: 'Span dimensions, total', deck_width: 'Deck width', clearance: 'Vertical clearance', skew: 'Skew', deck_level: 'Deck level',
  foundation: 'Foundation', tcs: 'Cross-section type', paved_width: 'Paved carriageway', median: 'Median',
}
const METRES = new Set(['overall', 'chain', 'deck_width', 'clearance', 'paved_width', 'median'])
const show = (k: string, v: any) => k === 'spans' ? v.map(([n, s]: number[]) => `${n} × ${s} m`).join(' + ') : k === 'skew' ? `${v}°` : k === 'deck_level' ? `RL ${v}` : METRES.has(k) ? `${v} m` : String(v)
const keyOf = (s: Sheet) => `${s.ev.file}|${s.page}`

export default function Drawings() {
  const review = useStore(s => s.review)
  const [sheets, setSheets] = useState<Sheet[] | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [sp, setSp] = useSearchParams()
  const [only, setOnly] = useState(false)
  const [field, setField] = useState<string | null>(null)
  useEffect(() => {
    if (!review) return
    let dead = false
    setSheets(null); setErr(null)
    Promise.all([api.extracted('gad_drawings'), api.extracted('tcs_drawings')]).then(ds => {
      if (dead) return
      setSheets(ds.flatMap(d => d?.sheets ?? []))
      setNote(ds.map(d => d?.ocr_note).find(Boolean) ?? null)
    }).catch(e => !dead && setErr(String(e)))
    return () => { dead = true }
  }, [review])

  const findings = useMemo(() => {
    const m = new Map<string, Observation[]>()
    for (const o of review?.observations ?? []) {
      if (!o.rule_id.startsWith('DRG')) continue
      for (const k of new Set(o.evidence.map(e => `${e.file}|${e.page}`))) m.set(k, [...(m.get(k) ?? []), o])
    }
    return m
  }, [review])
  const missing = (review?.observations ?? []).filter(o => o.rule_id === 'DRG-03')

  const drawn = (sheets ?? []).filter(s => s.kind !== 'index')
  const shown = only ? drawn.filter(s => findings.has(keyOf(s)) || s.status === 'unread') : drawn
  const want = sp.get('sheet')
  const cur = shown.find(s => keyOf(s) === want) ?? shown[0]
  const pick = (s: Sheet) => { setField(null); setSp({ sheet: keyOf(s) }, { replace: true }) }
  const items = useMemo<Evidence[]>(() => {
    if (!cur) return []
    const f = field ? cur.fields[field] : null
    return [f ? f.ev : { ...cur.ev, boxes: Object.values(cur.fields).flatMap(x => x.ev.boxes ?? []) }]
  }, [cur, field])

  const stat = [
    ['Sheets', drawn.length], ['Read', drawn.filter(s => s.status === 'read').length], ['Scanned, read by OCR', drawn.filter(s => s.source === 'ocr' && s.status === 'read').length],
    ['Values read', drawn.reduce((a, s) => a + Object.keys(s.fields).length, 0)], ['Sheets with findings', drawn.filter(s => findings.has(keyOf(s))).length], ['Missing drawings', missing.length],
  ] as const

  return (
    <div className="mx-auto max-w-[1680px] px-4 py-5 sm:px-6">
      <PageHeader title="Drawings" req="Requirements i, iii">
        Title blocks, spans, chainages and dimensions are read from each general arrangement drawing and typical cross section, then checked against Schedule B and the list of drawings. Select a value to see where it was read.
      </PageHeader>
      {note && <div className="mb-3 rounded-lg border border-rule bg-sheet px-3 py-2 text-[12.5px] text-ink-2">{note}</div>}
      {err ? <div className="panel p-6 text-[13px] text-crit">Could not load the drawings: {err}</div>
        : !sheets ? <div className="panel h-[520px] animate-pulse bg-sheet-2" />
        : drawn.length === 0 ? (
          <div className="panel p-8 text-center">
            <div className="text-[14px] font-semibold text-ink">No drawings in this package</div>
            <p className="mx-auto mt-1 max-w-[52ch] text-[12.5px] text-ink-3">Add the GAD or cross-section PDFs and upload the package again. A file is recognised by “GAD”, “TCS”, “General Arrangement” or “Drawings” in its name.</p>
            <Link to="/review/extract?full=1" className="btn btn-sm mt-3 inline-flex no-underline">Open documents</Link>
          </div>
        ) : (
          <>
            <div className="panel mb-4 grid grid-cols-2 divide-x divide-rule sm:grid-cols-3 lg:grid-cols-6">
              {stat.map(([l, v]) => <div key={l} className="px-4 py-2.5"><div className="label">{l}</div><div className="num mt-0.5 text-[18px] font-semibold text-ink">{v}</div></div>)}
            </div>
            <div className="grid gap-4 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
              <section className="panel flex flex-col overflow-hidden xl:h-[760px]">
                <div className="panel-head"><span className="panel-title">Sheets</span>
                  <label className="ml-auto flex items-center gap-1.5 text-[12px] text-ink-2"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} />Needs attention only</label></div>
                <div className="max-h-[360px] min-h-0 flex-1 overflow-y-auto xl:max-h-none">
                  {shown.length === 0 && <div className="px-4 py-6 text-[12.5px] text-ink-3">Every sheet was read and agrees with the schedules.</div>}
                  {shown.map(s => {
                    const fs = findings.get(keyOf(s)) ?? []
                    return (
                      <button key={keyOf(s)} onClick={() => pick(s)} aria-pressed={s === cur}
                        className={`flex w-full items-center gap-2.5 border-b border-[#eceeea] px-4 py-2 text-left hover:bg-reg-wash ${s === cur ? 'bg-reg-wash' : ''}`}>
                        <span className="w-3 shrink-0">{fs[0] && <SevGlyph s={fs[0].severity_final} size={10} />}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-mono text-[12px] text-ink">{s.fields.drawing_no?.value ?? `Sheet ${s.page}`}</span>
                          <span className="block truncate text-[11px] text-ink-3">{s.kind === 'tcs' ? s.fields.tcs?.value ?? 'Typical cross section' : s.kind_label ?? 'Not recognised'}{s.fields.spans && ` · ${show('spans', s.fields.spans.value)}`}</span>
                        </span>
                        {s.source === 'ocr' && <span className="flex items-center gap-1 text-[10.5px] text-ink-3" title="Scanned sheet, read by OCR on this machine"><ScanLine size={12} />scan</span>}
                        {s.status === 'unread' && <span className="text-[10.5px] font-semibold text-crit">not read</span>}
                        <span className="ch w-[62px] shrink-0 text-right text-[11.5px] text-ink-2">{s.ch !== null ? fmtCh(s.ch) : ''}</span>
                      </button>
                    )
                  })}
                </div>
                {missing.length > 0 && (
                  <div className="max-h-[150px] shrink-0 overflow-y-auto border-t border-rule bg-crit-tint/40">
                    {missing.map(o => <Link key={o.id} to={`/observations?obs=${o.id}`} className="flex items-center gap-2.5 px-4 py-2 text-[12px] text-ink no-underline hover:underline"><SevGlyph s={o.severity_final} size={10} />{o.title}</Link>)}
                  </div>
                )}
              </section>
              {cur && (
                <section className="panel flex flex-col overflow-hidden xl:h-[760px]">
                  {(findings.get(keyOf(cur)) ?? []).map(o => (
                    <Link key={o.id} to={`/observations?obs=${o.id}`} className="flex shrink-0 items-center gap-2.5 border-b border-rule bg-crit-tint/40 px-4 py-2 text-[12.5px] font-medium text-ink no-underline hover:underline"><SevGlyph s={o.severity_final} size={10} />{o.title}</Link>
                  ))}
                  {cur.error && <div className="shrink-0 border-b border-rule px-4 py-2 text-[12px] text-crit">{cur.error}</div>}
                  <div className="flex max-h-[132px] shrink-0 flex-wrap gap-1.5 overflow-y-auto border-b border-rule px-3 py-2">
                    <button onClick={() => setField(null)} aria-pressed={!field} className={`btn btn-sm ${field ? '' : 'btn-primary'}`}>All values</button>
                    {Object.entries(cur.fields).map(([k, f]) => (
                      <button key={k} onClick={() => setField(k === field ? null : k)} aria-pressed={k === field} title={`Read with ${Math.round(f.conf * 100)}% confidence`}
                        className={`rounded-md border px-2 py-1 text-[11.5px] ${k === field ? 'border-reg bg-reg-wash' : 'border-rule bg-sheet hover:bg-reg-wash'}`}>
                        <span className="text-ink-3">{LABEL[k] ?? k} </span><span className="font-semibold text-ink">{show(k, f.value)}</span>
                        {f.conf < 0.8 && <span className="ml-1 font-semibold text-crit">check</span>}
                      </button>
                    ))}
                  </div>
                  <div className="h-[520px] min-h-0 xl:h-auto xl:flex-1"><EvidenceViewer items={items} /></div>
                </section>
              )}
            </div>
            <div className="mt-4"><RuleTable prefix="DRG" /></div>
          </>
        )}
    </div>
  )
}
