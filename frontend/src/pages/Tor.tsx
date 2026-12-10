import { useMemo } from 'react'
import { motion } from 'motion/react'
import { FileCheck2, FileText, FileQuestion, FileX2, BookOpenText } from 'lucide-react'
import { Offline, openEvidence } from '@/components/Common'
import { useStore } from '@/lib/store'
import { useJson } from '@/twins/shared'
import { stagger } from '@/lib/motion'

interface Where { file: string; title?: string; pages?: number; page?: number; text?: string }
interface Item { key: string; title: string; group: string; status: 'document' | 'section' | 'section_only' | 'mention' | 'missing'; own: boolean; where: Where[] }
interface Tor { items: Item[]; count: Record<Item['status'], number>; met: number; of: number; note: string; synthetic: boolean }

const ST: Record<Item['status'], { label: string; icon: typeof FileText; tile: string; chip: string }> = {
  document: { label: 'Own document', icon: FileCheck2, tile: 'border-ok/40 bg-ok-tint/50', chip: 'bg-ok text-white' },
  section: { label: 'Chapter in main report', icon: BookOpenText, tile: 'border-ok/30 bg-sheet', chip: 'bg-ok-tint text-ok' },
  section_only: { label: 'Only a chapter; own document expected', icon: FileText, tile: 'border-saf/60 bg-[#fff8e1]', chip: 'bg-saf text-ink' },
  mention: { label: 'Mentioned, no chapter found', icon: FileQuestion, tile: 'border-major/40 bg-major-tint/50', chip: 'bg-major-tint text-major-ink' },
  missing: { label: 'Not found', icon: FileX2, tile: 'border-crit/40 bg-crit-tint/60', chip: 'bg-crit text-white' },
}
const ORDER: Item['status'][] = ['document', 'section', 'section_only', 'mention', 'missing']

export default function TorPage() {
  const { corridorId, uploadId } = useStore()
  const cid = uploadId ?? corridorId
  const q = useJson<Tor>(`/api/tor?cid=${cid}`)
  const groups = useMemo(() => {
    const m = new Map<string, Item[]>()
    for (const i of q.data?.items ?? []) m.set(i.group, [...(m.get(i.group) ?? []), i])
    return [...m.entries()]
  }, [q.data])
  if (q.error) return <div className="px-6 pt-6"><Offline what="the completeness checklist" /></div>
  const d = q.data
  if (!d) return <div className="px-6 pt-6"><div className="skeleton h-[520px]" /></div>
  const pct = Math.round(d.met / d.of * 100)

  const open = (i: Item) => {
    const w = i.where[0]
    if (!w) return
    openEvidence(i.where.map(x => ({ doc: 'package', doc_title: x.title || x.file, file: x.file, page: x.page ?? 1, table: x.text ?? i.title, boxes: [] })), i.title)
  }

  return (
    <div className="px-6 pb-24 pt-5">
      <div className="grid gap-8 xl:grid-cols-[minmax(300px,380px)_1fr]">
        {/* score */}
        <aside className="xl:sticky xl:top-4 xl:self-start">
          <div className="label">Package completeness · terms of reference</div>
          <h1 className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.03em] text-ink">{d.met} of {d.of} deliverables are in the package</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">Each deliverable a DPR consultant owes is looked for as its own document, then as a chapter of the main report. A chapter found is shown with its page. {d.note}</p>
          <div className="mt-5 flex items-center gap-5">
            <svg width={120} height={120} viewBox="0 0 120 120" role="img" aria-label={`${pct}% complete`}>
              <circle cx={60} cy={60} r={50} fill="none" stroke="#e7e2d8" strokeWidth={12} />
              <motion.circle cx={60} cy={60} r={50} fill="none" stroke="#0b6b3a" strokeWidth={12} strokeLinecap="round" transform="rotate(-90 60 60)"
                strokeDasharray={2 * Math.PI * 50} initial={{ strokeDashoffset: 2 * Math.PI * 50 }} animate={{ strokeDashoffset: 2 * Math.PI * 50 * (1 - d.met / d.of) }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} />
              <text x={60} y={66} textAnchor="middle" className="num fill-ink text-[24px] font-semibold">{pct}%</text>
            </svg>
            <ul className="space-y-1.5 text-[12.5px]">
              {ORDER.map(s => { const I = ST[s].icon; return (
                <li key={s} className="flex items-center gap-2"><I size={14} className="text-ink-3" /><span className="num w-5 font-semibold text-ink">{d.count[s]}</span><span className="text-ink-2">{ST[s].label}</span></li>
              ) })}
            </ul>
          </div>
          {d.count.missing > 0 && <div className="mt-5 rounded-xl border border-crit/30 bg-crit-tint/50 p-4">
            <div className="label !text-crit">To ask the consultant for</div>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink">{d.items.filter(i => i.status === 'missing' || i.status === 'section_only').map(i => <li key={i.key}>{i.title}</li>)}</ul>
          </div>}
        </aside>

        {/* deliverables */}
        <div className="space-y-6">
          {groups.map(([g, items], gi) => (
            <section key={g}>
              <div className="mb-2 flex items-baseline gap-3"><h2 className="text-[16px] font-semibold text-ink">{g}</h2><div className="lane flex-1" /><span className="num text-[12px] text-ink-3">{items.filter(i => i.status === 'document' || i.status === 'section').length}/{items.length}</span></div>
              <div className="grid gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
                {items.map((i, k) => { const s = ST[i.status], I = s.icon; return (
                  <motion.button key={i.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: stagger(gi * 4 + k) }}
                    onClick={() => open(i)} disabled={!i.where.length}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-transform enabled:hover:-translate-y-0.5 ${s.tile}`}>
                    <I size={18} className="mt-0.5 shrink-0 text-ink-2" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-semibold leading-snug text-ink">{i.title}</span>
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${s.chip}`}>{s.label}</span>
                      {i.where[0] && <span className="mt-1.5 block truncate text-[11.5px] text-ink-3" title={i.where[0].text ?? i.where[0].file}>
                        {i.where[0].page ? <>p.{i.where[0].page} · {i.where[0].text}</> : <>{i.where.map(w => w.file).join(', ')}{i.where[0].pages ? ` · ${i.where[0].pages} pages` : ''}</>}
                      </span>}
                    </span>
                  </motion.button>
                ) })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
