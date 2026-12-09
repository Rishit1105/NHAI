import { T } from '@/components/Common'
import { useJson } from '@/twins/shared'

interface Ent { distinct: number; mentions: number; top: { value: string; count: number; first: { doc_title: string; page: number | null; sheet: string | null } }[] }
interface R { lines: number; entities: Record<string, Ent>; evaluation: { precision: number; recall: number; sentences: number } | null }
const SHOW: [string, string][] = [['CODE', 'Codes cited'], ['CLAUSE', 'Clauses'], ['LAYER', 'Pavement layers'], ['STRUCTURE', 'Structures'], ['LANES', 'Lanes']]

/** what the DPR names: codes, clauses, layers, structures; a click asks about it */
export function Entities({ cid, onAsk }: { cid: string; onAsk: (q: string) => void }) {
  const r = useJson<R>(`/api/entities?cid=${cid}&limit=12`).data
  if (!r) return null
  const e = r.entities
  return (
    <section className="mt-10">
      <h2 className="text-[13px] font-semibold text-ink"><T>Named in this DPR</T></h2>
      <p className="text-[12px] text-ink-3">{['CHAINAGE', 'QUANTITY', 'MONEY'].filter(k => e[k]).map(k => `${e[k].mentions.toLocaleString('en-IN')} ${k === 'CHAINAGE' ? 'chainages' : k === 'MONEY' ? 'amounts' : 'quantities'}`).join(', ')} in {r.lines.toLocaleString('en-IN')} lines. Click a name to ask about it.</p>
      <dl className="mt-3 grid gap-y-2.5">{SHOW.filter(([k]) => e[k]).map(([k, l]) => (
        <div key={k} className="grid grid-cols-[120px_1fr] gap-3"><dt className="pt-1 text-[12.5px] text-ink-3">{l}</dt>
          <dd className="flex flex-wrap gap-1.5">{e[k].top.map(x => <button key={x.value} onClick={() => onAsk(x.value)} className="border border-rule-2 bg-sheet px-2 py-0.5 text-[12.5px] text-ink hover:border-ink"
            title={`${x.count} mention${x.count > 1 ? 's' : ''}; first in ${x.first.doc_title}${x.first.page ? `, page ${x.first.page}` : x.first.sheet ? `, sheet ${x.first.sheet}` : ''}`}>{x.value} <span className="num text-ink-3">{x.count}</span></button>)}</dd></div>))}</dl>
      {r.evaluation && <p className="mt-3 text-[11.5px] text-ink-3">Found by written rules, not a trained model. On {r.evaluation.sentences} hand-labelled test sentences: precision {Math.round(r.evaluation.precision * 100)}%, recall {Math.round(r.evaluation.recall * 100)}%. The rules were tuned on those sentences, so treat this as a check, not an independent measure.</p>}
    </section>
  )
}
