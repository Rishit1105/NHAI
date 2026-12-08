import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { api } from '@/lib/api'
import { pct } from '@/lib/fmt'
import { Figures, H1, Stat } from '@/components/Common'

export default function Accuracy() {
  const [b, setB] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const load = async (refresh = false) => { setBusy(true); try { setB(await api.benchmark(refresh)) } finally { setBusy(false) } }
  useEffect(() => { load() }, [])
  const areas = b ? Object.entries((b.mutations as any[]).reduce((m: Record<string, { t: number; d: number }>, r) => { const a = (m[r.area] ??= { t: 0, d: 0 }); a.t += r.trials; a.d += r.detected; return m }, {})) : []
  return (
    <div className="mx-auto max-w-[1280px] px-5 py-6 sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4 pt-2">
        <h1 className={H1}>Accuracy</h1>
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
            <div className="panel-head"><span className="panel-title">Bill of quantities</span><span className="ml-2 text-[11.5px] text-ink-3">errors planted at random in generated BOQs</span></div>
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
              <thead><tr><th>Injected defect</th><th>Area</th><th className="r">Trials</th><th className="w-[38%]">Detected</th><th className="r">Located</th></tr></thead>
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
              <div className="panel-head"><span className="panel-title">Recall by area</span></div>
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
      </>}
      {!b && <div className="mt-8"><div className="skeleton h-28 w-72" /><p className="mt-4 text-[14px] text-ink-2">{busy ? 'Planting errors and running the checks. This takes a few seconds.' : 'The test did not run. Try again.'}</p></div>}
    </div>
  )
}
