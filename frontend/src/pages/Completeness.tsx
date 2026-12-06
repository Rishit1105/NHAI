import { useEffect, useState } from 'react'
import { CheckCircle2, CircleDashed, AlertTriangle } from 'lucide-react'
import { api } from '@/lib/api'
import { useStore } from '@/lib/store'
import { fmtCh } from '@/lib/fmt'
import { PageHeader, Src, AreaFindings, RuleTable } from '@/components/Common'

const EXPECTED: [string, string[], string][] = [
  ['Schedule A — site of the project', ['schedule_a'], 'Concession Agreement'],
  ['Schedule B — development of project highway', ['schedule_b'], 'Concession Agreement'],
  ['Schedule C — project facilities', ['schedule_c'], 'Concession Agreement'],
  ['Schedule D — specifications & standards', ['schedule_d'], 'Concession Agreement'],
  ['Typical cross-section schedule + drawings', ['tcs_schedule', 'tcs_drawings'], 'Drawings'],
  ['Main report', ['dpr_main'], 'Reports'],
  ['Pavement design report', ['pavement_report'], 'Reports'],
  ['Traffic survey & forecast report', ['traffic_report'], 'Reports'],
  ['Cost estimate / BOQ workbook', ['cost_estimate'], 'Estimates'],
  ['Horizontal & vertical curve reports', ['curve_report'], 'Design data'],
  ['Design alignment (KMZ / KML)', ['alignment_kml'], 'Design data'],
  ['PATSC presentation', ['patsc_ppt'], 'Appraisal'],
]

export default function Completeness() {
  const review = useStore(s => s.review)
  const [x, setX] = useState<Record<string, any> | null>(null)
  useEffect(() => {
    Promise.all(['schedule_a', 'schedule_b', 'dpr_main', 'alignment_kml', 'tcs_schedule'].map(r => api.extracted(r))).then(([a, b, d, k, t]) => setX({ a, b, d, k, t }))
  }, [])
  const roles = new Set((review?.package.documents as any[] ?? []).map(d => d.role))

  const inv = x ? [
    ['Major bridges (new)', x.d.key_features.major_bridges, x.b.new_major_bridges.length, x.b.new_major_bridges[0]?.ev],
    ['Minor bridges (new + reconstructed)', x.d.key_features.minor_bridges, x.b.new_minor_bridges.length + x.b.recon_bridges.length, x.b.new_minor_bridges[0]?.ev],
    ['Vehicular underpasses', x.d.key_features.vup, x.b.vup.length, x.b.vup[0]?.ev],
    ['Light vehicular underpasses', x.d.key_features.lvup, x.b.lvup.length, x.b.lvup[0]?.ev],
    ['Pedestrian underpasses', x.d.key_features.pup, x.b.pup.length, x.b.pup[0]?.ev],
    ['Flyovers', x.d.key_features.flyovers, x.b.flyovers.length, x.b.flyovers[0]?.ev],
    ['Box culverts (new + reconstructed)', x.d.key_features.box_culverts, x.b.new_box_culverts.length + x.b.recon_culverts.length, x.b.new_box_culverts[0]?.ev],
    ['Pipe culverts (new)', x.d.key_features.pipe_culverts, x.b.new_pipe_culverts.length, x.b.new_pipe_culverts[0]?.ev],
  ] as [string, any, number, any][] : []
  const schA = x ? [
    ['Minor bridges', x.a.structure_totals.minor_bridges, x.a.minor_bridges.length],
    ['Box culverts', x.a.structure_totals.box_culverts, x.a.culverts.filter((c: any) => c.kind === 'Box').length],
    ['Pipe culverts', x.a.structure_totals.pipe_culverts, x.a.culverts.filter((c: any) => c.kind === 'Pipe').length],
    ['Canal syphons', x.a.structure_totals.canal_syphon, x.a.culverts.filter((c: any) => c.syphon).length],
    ['Major bridges', x.a.structure_totals.major_bridges, x.a.major_bridges.length],
  ] as [string, any, number][] : []
  const lens = x ? [
    ['Schedule A — existing road', x.a.length_km.value, `${fmtCh(x.a.length_km.from)} – ${fmtCh(x.a.length_km.to)}`, x.a.length_km.ev],
    ['Schedule B — design extent', (x.b.extent.to - x.b.extent.from) / 1000, `${fmtCh(x.b.extent.from)} – ${fmtCh(x.b.extent.to)}`, x.b.extent.ev],
    ['DPR Table 6-2 — road length', x.d.key_features.road_length.value, '', x.d.key_features.road_length.ev],
    ['Design alignment KMZ', (x.k.end - x.k.start) / 1000, `${fmtCh(x.k.start)} – ${fmtCh(x.k.end)}`, null],
    ['TCS schedule — last segment end', (x.t.tcs[x.t.tcs.length - 1].to - x.t.tcs[0].from) / 1000, `${fmtCh(x.t.tcs[0].from)} – ${fmtCh(x.t.tcs[x.t.tcs.length - 1].to)}`, x.t.tcs[x.t.tcs.length - 1].ev],
  ] as [string, number, string, any][] : []

  return (
    <div className="mx-auto max-w-[1480px] px-6 py-5">
      <PageHeader title="Completeness & consistency" req="Requirement iv">
        The same quantity often appears in three or four documents. PRAMAAN reconciles each one (structure inventories, project length and extent, Schedule A totals against their itemised lists, junction order, design-speed declarations) and checks that the package carries the documents an appraisal needs.
      </PageHeader>

      <div className="grid grid-cols-2 gap-4">
        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title">Structure inventory: DPR Table 6-2 vs Schedule B lists</span></div>
          <table className="tbl">
            <thead><tr><th>Item</th><th className="r">DPR states</th><th className="r">Schedule B lists</th><th className="r">Δ</th></tr></thead>
            <tbody>{inv.map(([l, d, b, ev]) => { const dv = d?.value ?? d; const diff = dv - b; return (
              <tr key={l}><td className="text-ink">{l}</td><td className="r num"><Src ev={d?.ev}>{dv}</Src></td><td className="r num"><Src ev={ev}>{b}</Src></td>
                <td className={`r num font-semibold ${diff ? 'text-crit' : 'text-ok'}`}>{diff ? (diff > 0 ? `+${diff}` : diff) : '0'}</td></tr>) })}</tbody>
          </table>
        </section>
        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title">Schedule A: stated totals vs itemised rows</span></div>
          <table className="tbl">
            <thead><tr><th>Item</th><th className="r">Stated total</th><th className="r">Rows listed</th><th className="r">Δ</th></tr></thead>
            <tbody>{schA.map(([l, t, n]) => { const diff = (t?.value ?? 0) - n; return (
              <tr key={l}><td className="text-ink">{l}</td><td className="r num"><Src ev={t?.ev}>{t?.value}</Src></td><td className="r num">{n}</td>
                <td className={`r num font-semibold ${diff ? 'text-crit' : 'text-ok'}`}>{diff ? (diff > 0 ? `+${diff}` : diff) : '0'}</td></tr>) })}</tbody>
          </table>
        </section>
        <section className="panel overflow-hidden">
          <div className="panel-head"><span className="panel-title">Project length & extent across documents</span></div>
          <table className="tbl">
            <thead><tr><th>Source</th><th>Chainage</th><th className="r">Length (km)</th></tr></thead>
            <tbody>{lens.map(([l, v, r, ev]) => <tr key={l}><td className="text-ink">{l}</td><td className="ch">{r}</td><td className="r num"><Src ev={ev}>{v.toFixed(3)}</Src></td></tr>)}</tbody>
          </table>
          <div className="border-t border-rule px-4 py-2 text-[11.5px] text-ink-3">Existing and design chainages differ by design (6.4 km realignment, 1.6 km Dediapada bypass). PRAMAAN compares like with like and flags the residual differences.</div>
        </section>
        <section className="panel">
          <div className="panel-head"><span className="panel-title">Package checklist</span><span className="ml-auto text-[11.5px] text-ink-3">classified from file name + content</span></div>
          <ul className="divide-y divide-[#eceeea]">
            {EXPECTED.map(([l, r, g]) => {
              const ok = r.some(x => roles.has(x))
              return <li key={l} className="flex items-center gap-2.5 px-4 py-1.5 text-[12.5px]">
                {ok ? <CheckCircle2 size={15} className="text-ok" /> : r[0] === 'schedule_c' ? <AlertTriangle size={15} className="text-minor" /> : <CircleDashed size={15} className="text-ink-3" />}
                <span className={ok ? 'text-ink' : 'text-ink-3'}>{l}</span><span className="ml-auto text-[11px] text-ink-3">{g}</span>
                {!ok && <span className="text-[11px] font-semibold text-ink-3">not in package</span>}
              </li>
            })}
          </ul>
        </section>
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4">
        <RuleTable area="completeness" />
        <AreaFindings area="completeness" />
      </div>
    </div>
  )
}
