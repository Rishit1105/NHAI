import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { api } from '@/lib/api'
import { pct } from '@/lib/fmt'
import { Figures, H1, Stat, T } from '@/components/Common'
import { useJson } from '@/twins/shared'

export default function Accuracy() {
  const [b, setB] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const load = async (refresh = false) => { setBusy(true); try { setB(await api.benchmark(refresh)) } finally { setBusy(false) } }
  useEffect(() => { load() }, [])
  const areas = b ? Object.entries((b.mutations as any[]).reduce((m: Record<string, { t: number; d: number }>, r) => { const a = (m[r.area] ??= { t: 0, d: 0 }); a.t += r.trials; a.d += r.detected; return m }, {})) : []
  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-6 pb-24 sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4 pt-2">
        <h1 className={H1}><T>Accuracy</T></h1>
        <button className="btn" onClick={() => load(true)} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} />Run the test again</button>
      </div>
      {b && <>
        <div className="mb-8 mt-10 grid items-end gap-x-12 gap-y-6 lg:grid-cols-[auto_1fr]">
          <div className="num text-[clamp(88px,12vw,168px)] font-semibold leading-[0.8] tracking-[-0.06em] text-ink">{pct(b.overall_recall, 0)}</div>
          <div className="max-w-[60ch]"><p className="text-[22px] font-semibold leading-snug tracking-[-0.02em] text-ink">of {b.total_trials} planted errors were caught.</p>
            <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">A DPR has no answer key, so errors are planted in the values read from {b.source ?? 'the DPR'} to see which the rules find. This tests the rules, not how well documents are read.</p></div>
        </div>
        <Figures>
          <Stat label="Found at the right place" value={pct(b.located_rate)} sub="within 400 m" />
          <Stat label="Changed on re-run" value={`${b.null_control?.false_alarms ?? 0} / ${b.null_control?.trials ?? 0}`} sub="same data, same findings" />
          <Stat label="Officer precision" value={b.officer_precision?.precision !== null && b.officer_precision?.precision !== undefined ? pct(b.officer_precision.precision) : '—'} sub={`${b.officer_precision?.accepted ?? 0} accepted, ${b.officer_precision?.rejected ?? 0} rejected`} />
          <Stat label="Time to run" value={`${b.seconds} s`} />
        </Figures>
        {b.drawings && (
          <section className="panel mb-4">
            <div className="panel-head"><span className="panel-title">Drawings</span><span className="ml-2 text-[11.5px] text-ink-3">synthetic sheets, scored against their answer key</span></div>
            <div className="grid grid-cols-2 gap-x-7 gap-y-5 px-5 py-5 sm:grid-cols-4">
              <Stat label="Values read, text sheets" value={`${b.drawings.text.right} / ${b.drawings.text.total}`} sub={`${b.drawings.sheets - b.drawings.scanned_sheets} sheets with a text layer`} />
              <Stat label="Values read, scans" value={`${b.drawings.scanned.right} / ${b.drawings.scanned.total}`} sub={`${b.drawings.scanned_sheets} clean scans, read by OCR`} />
              <Stat label="Seeded errors found" value={`${b.drawings.caught} / ${b.drawings.seeded}`} sub="right rule, right place" />
              <Stat label="False alarms" value={b.drawings.false_alarms} sub={`of ${b.drawings.findings} drawing findings`} />
            </div>
            <p className="border-t border-rule px-4 py-2 text-[12px] text-ink-2">PRAMAAN generated these sheets, so the scores show the reader works on this layout. They do not predict accuracy on real consultants’ drawings, which have not been tested.</p>
          </section>
        )}
        {b.boq && (
          <section className="panel mb-4">
            <div className="panel-head"><span className="panel-title"><T>Bill of quantities</T></span><span className="ml-2 text-[11.5px] text-ink-3">errors planted at random in generated BOQs</span></div>
            <div className="grid grid-cols-2 gap-x-7 gap-y-5 px-5 py-5 sm:grid-cols-3">
              <Stat label="Planted errors found" value={`${b.boq.found} / ${b.boq.seeded}`} sub="right check, right item" />
              <Stat label="False alarms" value={b.boq.false_alarms} sub={`of ${b.boq.findings} findings, in bills with no error`} />
              <Stat label="BOQs tested" value={b.boq.boqs} sub={`${b.boq.by_kind.length} kinds of error`} />
            </div>
            <p className="border-t border-rule px-4 py-2 text-[12px] text-ink-2">PRAMAAN generated these BOQs and their errors, so the scores show the checks work. They do not predict accuracy on a real consultant’s workbook, which has not been tested.</p>
          </section>
        )}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="panel overflow-hidden">
            <div className="panel-head"><span className="panel-title">Detection by defect type</span></div>
            <table className="tbl">
              <thead><tr><th>Injected defect</th><th><T>Area</T></th><th className="r">Trials</th><th className="w-[38%]">Detected</th><th className="r">Located</th></tr></thead>
              <tbody>
                {(b.mutations as any[]).map(r => (
                  <tr key={r.mutation}>
                    <td className="text-ink">{r.mutation}</td><td className="capitalize">{r.area}</td><td className="r num">{r.trials}</td>
                    <td><div className="flex items-center gap-2"><div className="h-[6px] flex-1 overflow-hidden rounded-full bg-rule"><div className="h-full rounded-full" style={{ width: `${r.recall * 100}%`, background: r.recall >= 0.99 ? '#1e8c6e' : r.recall > 0 ? '#e8710a' : '#b3261e' }} /></div><span className="num w-10 text-right font-semibold text-ink">{pct(r.recall, 0)}</span></div></td>
                    <td className="r num">{r.located}/{r.trials}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <div className="flex flex-col gap-4">
            <section className="panel">
              <div className="panel-head"><span className="panel-title"><T>Recall by area</T></span></div>
              <div className="space-y-2.5 px-4 py-3">
                {areas.map(([a, v]) => (
                  <div key={a}><div className="flex justify-between text-[12px]"><span className="capitalize text-ink-2">{a}</span><span className="num font-semibold text-ink">{pct(v.d / v.t, 0)}</span></div>
                    <div className="mt-1 h-[6px] overflow-hidden rounded-full bg-rule"><div className="h-full rounded-full bg-reg" style={{ width: `${(v.d / v.t) * 100}%` }} /></div></div>
                ))}
              </div>
            </section>
            <section className="panel px-4 py-3 text-[12px] leading-relaxed text-ink-2">
              <div className="mb-1 text-[12.5px] font-semibold text-ink">Known blind spot, kept on purpose</div>
              A box culvert shifted 20 m is not detected: the structure appears in only one list, so no cross-reference can catch it. The benchmark shows where checking depends on a second source, rather than claiming a perfect score.
            </section>
            <section className="panel px-4 py-3 text-[12px] leading-relaxed text-ink-2">
              <div className="mb-1 text-[12.5px] font-semibold text-ink">Limits of this measure</div>
              Mutations are drawn from defect patterns seen in the sample DPR, so recall here is an upper bound for novel defect kinds. Extraction errors upstream of the rules are measured separately: every finding carries its source page so an officer can see a mis-read immediately.
            </section>
          </div>
        </div>
        <Reading />
        <Tables />
        <Layout />
        <Ocr />
        <Officers />
      </>}
      {!b && <div className="mt-8"><div className="skeleton h-28 w-72" /><p className="mt-4 text-[14px] text-ink-2">{busy ? 'Planting errors and running the checks. This takes a few seconds.' : 'The test did not run. Try again.'}</p></div>}
    </div>
  )
}

interface Ext { dprs: number; fields: number; correct: number; accuracy: number; missing: number; by_doc: Record<string, { n: number; ok: number; missing: number }>; wrong: { cid: string; doc: string; field: string; true: number; read: number | null }[] }

/** how well documents are read: fields against the values the generator wrote */
function Reading() {
  const q = useJson<Ext>('/api/accuracy/extraction')
  const e = q.data
  if (!e) return null
  return (
    <section className="mt-12 border-t border-rule pt-8">
      <h2 className="text-[22px] font-semibold tracking-[-0.03em] text-ink"><T>Reading the documents</T></h2>
      <p className="mt-1 max-w-[70ch] text-[14px] leading-relaxed text-ink-2">The test above plants errors after reading. This one checks the reading: {e.fields} fields from {e.dprs} synthetic DPRs, each against the value the generator printed, seeded defects included.</p>
      <Figures>
        <Stat label="Fields read correctly" value={`${e.correct} / ${e.fields}`} sub={pct(e.accuracy, 1)} />
        {Object.entries(e.by_doc).map(([d, v]) => <Stat key={d} label={d} value={`${v.ok} / ${v.n}`} sub={v.missing ? `${v.missing} not found` : 'none missing'} />)}
      </Figures>
      {e.wrong.length > 0 && <table className="tbl mt-4"><thead><tr><th>DPR</th><th><T>Field</T></th><th className="r">True</th><th className="r"><T>Read</T></th></tr></thead>
        <tbody>{e.wrong.map(w => <tr key={w.cid + w.field}><td>{w.cid}</td><td>{w.field}</td><td className="r num">{w.true}</td><td className="r num">{w.read ?? 'not found'}</td></tr>)}</tbody></table>}
      <p className="mt-3 max-w-[70ch] text-[12.5px] text-ink-3">These are clean text PDFs and workbooks laid out by one generator, so a perfect score here says the reader handles that layout, not that it will read every consultant's DPR. Scanned pages and other layouts need a hand-checked set from real DPRs, which this machine does not have.</p>
    </section>
  )
}

interface Rd { cells: number; correct: number; accuracy: number; rows: number; rows_exact: number }

/** table reading: cell accuracy of two readers against tables the generator printed */
function Tables() {
  const t = useJson<{ readers: Record<'pramaan' | 'pymupdf', Rd>; corridors: string[] }>('/api/accuracy/tables').data
  if (!t) return null
  const { pramaan: a, pymupdf: b } = t.readers
  return (
    <section className="mt-12 border-t border-rule pt-8">
      <h2 className="text-[22px] font-semibold tracking-[-0.03em] text-ink"><T>Reading tables</T></h2>
      <p className="mt-1 max-w-[70ch] text-[14px] leading-relaxed text-ink-2">Three tables in each of {t.corridors.length} synthetic DPRs (the TCS schedule, and Schedule B's TCS and service-road tables), cell by cell against the rows the generator printed. PRAMAAN's own reader is compared with PyMuPDF's table finder, the kind of library tool usually used for this.</p>
      <Figures>
        <Stat label="PRAMAAN reader, cells right" value={`${a.correct.toLocaleString('en-IN')} / ${a.cells.toLocaleString('en-IN')}`} sub={`${pct(a.accuracy, 1)} · ${a.rows_exact} of ${a.rows} rows exact`} />
        <Stat label="PyMuPDF table finder" value={`${b.correct.toLocaleString('en-IN')} / ${b.cells.toLocaleString('en-IN')}`} sub={`${pct(b.accuracy, 1)} · ${b.rows_exact} of ${b.rows} rows exact`} />
      </Figures>
      <p className="mt-3 max-w-[70ch] text-[12.5px] text-ink-3">These tables have no ruling lines and come from PRAMAAN's own generator, which suits PRAMAAN's reader. A learned table model (such as Table Transformer) was not tried: it needs PyTorch and a model download larger than this machine has room for. Ruled or scanned tables from real DPRs need their own hand-checked set.</p>
    </section>
  )
}

interface OcrC { cer: number; wer: number; lines_exact: number; numbers_read: number; chars: number; numbers: number }
interface OcrR { available: boolean; note: string; engine?: string; sheets?: number; conditions?: { clean: OcrC; degraded: OcrC } }

/** drawing OCR: error rates on scanned sheets, against the text each carried before scanning */
function Ocr() {
  const o = useJson<OcrR>('/api/accuracy/ocr').data
  if (!o) return null
  const c = o.conditions
  return (
    <section className="mt-12 border-t border-rule pt-8">
      <h2 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">Reading scanned drawings</h2>
      {!o.available || !c ? <p className="mt-2 text-[14px] text-ink-2">{o.note}</p> : <>
        <p className="mt-1 max-w-[70ch] text-[14px] leading-relaxed text-ink-2">Each synthetic DPR has one GAD sheet that arrives as a picture. Its text before scanning is compared with what {o.engine} reads back. The degraded copy is tilted 1.5°, coarser (120 dpi) and speckled, closer to a photocopy.</p>
        <table className="tbl mt-4"><thead><tr><th>Scan</th><th className="r">Character error rate</th><th className="r">Word error rate</th><th className="r">Lines read exactly</th><th className="r">Numbers read</th></tr></thead>
          <tbody>{(['clean', 'degraded'] as const).map(k => <tr key={k}><td>{k === 'clean' ? 'As generated (200 dpi)' : 'Degraded'}</td><td className="r num">{pct(c[k].cer, 1)}</td><td className="r num">{pct(c[k].wer, 1)}</td><td className="r num">{pct(c[k].lines_exact, 0)}</td><td className="r num">{pct(c[k].numbers_read, 0)} of {c[k].numbers}</td></tr>)}</tbody></table>
        <p className="mt-3 max-w-[70ch] text-[12.5px] text-ink-3">{o.sheets} sheets, {c.clean.chars.toLocaleString('en-IN')} characters. Lines are paired by best match, since a drawing has no single reading order. {o.note}</p>
      </>}
    </section>
  )
}

interface Lay { lines: number; accuracy: number; macro_f1: number; baseline_accuracy: number; corridors: string[]; classes: Record<string, { n: number; precision: number; recall: number; f1: number }>
  unseen_layout?: { accuracy: number; macro_f1: number; title_block_recall: number; classes: Record<string, number> } }

/** the drawing layout model: corridors held out, then a title-block layout held out */
function Layout() {
  const l = useJson<Lay>('/api/accuracy/layout').data
  if (!l) return null
  const u = l.unseen_layout
  return (
    <section className="mt-12 border-t border-rule pt-8">
      <h2 className="text-[22px] font-semibold tracking-[-0.03em] text-ink"><T>Drawing layout model</T></h2>
      <p className="mt-1 max-w-[70ch] text-[14px] leading-relaxed text-ink-2">A gradient-boosted tree model labels each line of text on a drawing sheet: title, heading, dimension, level, label, note, title block, drawing list or stamp. It learns from position, font, text shape and the lines and boxes around the text. Labels come from the drawing generator, which records what it drew where.</p>
      <Figures>
        <Stat label="Corridors held out" value={pct(l.accuracy, 1)} sub={`${l.lines.toLocaleString('en-IN')} lines, ${l.corridors.length} corridors in 3 folds; guessing the commonest label gets ${pct(l.baseline_accuracy, 0)}`} />
        {u && <Stat label="A title-block layout it never saw" value={pct(u.accuracy, 1)} sub={`macro F1 ${u.macro_f1.toFixed(2)}; finds ${pct(u.title_block_recall, 0)} of title-block text`} />}
      </Figures>
      {u && <table className="tbl mt-4"><thead><tr><th>Label</th><th className="r">Lines</th><th className="r">F1, corridors held out</th><th className="r">F1, layout held out</th></tr></thead>
        <tbody>{Object.entries(l.classes).map(([k, v]) => <tr key={k}><td>{k.replace('_', ' ')}</td><td className="r num">{v.n.toLocaleString('en-IN')}</td><td className="r num">{v.f1.toFixed(2)}</td><td className="r num">{(u.classes[k] ?? 0).toFixed(2)}</td></tr>)}</tbody></table>}
      <p className="mt-3 max-w-[70ch] text-[12.5px] text-ink-3">Every sheet here comes from one generator, so the first score mostly shows the model learned that generator. The second is the honest one: shown a title-block layout it was not trained on, it loses most title-block text. Real consultants' drawings will need hand-labelled sheets. Scanned sheets have no text layer and are not covered. A picture-based detector such as DocLayout-YOLO was not tried: it needs PyTorch, more than this machine has room for.</p>
    </section>
  )
}

interface Prec { by_area: Record<string, { decided: number; accepted: number; precision: number | null; low: number; high: number }>; raised: number }

/** precision from officers' decisions, with how sure we can be of it */
function Officers() {
  const q = useJson<Prec>('/api/accuracy/precision')
  const p = q.data
  if (!p) return null
  const all = p.by_area.all
  const rows = Object.entries(p.by_area).filter(([k]) => k !== 'all')
  return (
    <section className="mt-12 border-t border-rule pt-8">
      <h2 className="text-[22px] font-semibold tracking-[-0.03em] text-ink"><T>What officers accepted</T></h2>
      <p className="mt-1 max-w-[70ch] text-[14px] leading-relaxed text-ink-2">Every accept or reject on the Observations page is a hand check of one finding. Precision is the share accepted, with a 90% Wilson interval that stays wide until enough findings are decided.</p>
      {all.decided === 0 ? <p className="mt-4 text-[14px] text-ink">No finding has been decided yet, out of {p.raised.toLocaleString('en-IN')} raised. Decide some on the Observations page and they will be counted here.</p> : <>
        <Figures>
          <Stat label="Precision" value={pct(all.precision ?? 0)} sub={`90% interval ${pct(all.low)} to ${pct(all.high)}`} />
          <Stat label="Decided" value={`${all.decided}`} sub={`of ${p.raised.toLocaleString('en-IN')} raised`} />
        </Figures>
        <table className="tbl mt-4"><thead><tr><th><T>Area</T></th><th className="r"><T>Decided</T></th><th className="r"><T>Accepted</T></th><th className="r"><T>Precision</T></th><th className="r">90% interval</th></tr></thead>
          <tbody>{rows.map(([k, v]) => <tr key={k}><td className="capitalize">{k}</td><td className="r num">{v.decided}</td><td className="r num">{v.accepted}</td><td className="r num">{v.precision === null ? '—' : pct(v.precision)}</td><td className="r num text-ink-3">{pct(v.low)} to {pct(v.high)}</td></tr>)}</tbody></table></>}
    </section>
  )
}
