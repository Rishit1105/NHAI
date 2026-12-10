import { T } from '@/components/Common'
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

  return (
    <div className="mx-auto max-w-[1680px] px-4 pt-5 pb-24 sm:px-6">
      <PageHeader title={sheets && drawn.length > 0 ? `${drawn.length} drawings, ${drawn.filter(s => findings.has(keyOf(s))).length} that disagree` : 'Drawings'}>{sheets && drawn.length > 0 ? <>{drawn.reduce((a, s) => a + Object.keys(s.fields).length, 0)} values read and checked against Schedule B. Scanned sheets read by OCR: {drawn.filter(s => s.source === 'ocr' && s.status === 'read').length}.</> : 'General arrangement drawings and cross sections, checked against Schedule B.'}</PageHeader>
      {note && <div className="mb-3 rounded-lg border border-rule bg-sheet px-3 py-2 text-[12.5px] text-ink-2">{note}</div>}
      {err ? <div className="panel p-6 text-[13px] text-crit">Could not load the drawings: {err}</div>
        : !sheets ? <div className="panel h-[520px] animate-pulse bg-sheet-2" />
        : drawn.length === 0 ? (
          <div className="panel p-8 text-center">
            <div className="text-[14px] font-semibold text-ink">No drawings in this package</div>
            <p className="mx-auto mt-1 max-w-[52ch] text-[12.5px] text-ink-3">Add the GAD or cross-section PDFs and upload the package again. A file is recognised by “GAD”, “TCS”, “General Arrangement” or “Drawings” in its name.</p>
            <Link to="/review/extract?full=1" className="btn btn-sm mt-3 inline-flex no-underline"><T>Open documents</T></Link>
          </div>
        ) : (
          <>
            <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
              <section className="panel flex flex-col overflow-hidden xl:h-[max(600px,calc(100vh-190px))]">
                <div className="panel-head"><span className="panel-title"><T>Sheets</T></span>
                  <label className="ml-auto flex items-center gap-1.5 text-[12px] text-ink-2"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} />Needs attention only</label></div>
                <div className="max-h-[360px] min-h-0 flex-1 overflow-y-auto xl:max-h-none">
                  {shown.length === 0 && <div className="px-4 py-6 text-[12.5px] text-ink-3">Every sheet was read and agrees with the schedules.</div>}
                  {shown.map(s => {
                    const fs = findings.get(keyOf(s)) ?? []
                    return (
                      <button key={keyOf(s)} onClick={() => pick(s)} aria-pressed={s === cur}
                        className={`flex w-full items-center gap-2.5 border-b border-rule px-4 py-2 text-left hover:bg-reg-wash ${s === cur ? 'bg-reg-wash' : ''}`}>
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
                <section className="panel flex flex-col overflow-hidden xl:h-[max(600px,calc(100vh-190px))]">
                  {(findings.get(keyOf(cur)) ?? []).map(o => (
                    <Link key={o.id} to={`/observations?obs=${o.id}`} className="flex shrink-0 items-center gap-2.5 border-b border-rule bg-crit-tint/40 px-4 py-2 text-[12.5px] font-medium text-ink no-underline hover:underline"><SevGlyph s={o.severity_final} size={10} />{o.title}</Link>
                  ))}
                  {cur.error && <div className="shrink-0 border-b border-rule px-4 py-2 text-[12px] text-crit">{cur.error}</div>}
                  <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
                    <div className="h-[520px] min-w-0 lg:h-auto lg:flex-1"><EvidenceViewer items={items} /></div>
                    <div className="max-h-[280px] shrink-0 overflow-y-auto border-l border-rule lg:max-h-none lg:w-[230px]">
                      <div className="flex items-center justify-between px-4 py-3"><h2 className="text-[15px] font-semibold text-ink">Read from it</h2>{field && <button className="text-[12.5px] font-semibold text-reg" onClick={() => setField(null)}>Show all</button>}</div>
                      {Object.entries(cur.fields).map(([k, f]) => (
                        <button key={k} onClick={() => setField(k === field ? null : k)} aria-pressed={k === field} title={`Read with ${Math.round(f.conf * 100)}% confidence`} className={`block w-full border-t border-rule px-4 py-2 text-left ${k === field ? 'bg-ink text-sheet' : 'text-ink hover:bg-reg-wash'}`}>
                          <span className={`block text-[12px] ${k === field ? '' : 'text-ink-3'}`}>{LABEL[k] ?? k}</span><span className="block break-words text-[14px] font-semibold">{show(k, f.value)}{f.conf < 0.8 && <span className="ml-1.5 text-[12px] text-crit">check</span>}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}
            </div>
            <div className="mt-4"><RuleTable prefix="DRG" /></div>
          </>
        )}
    </div>
  )
}
