import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowUpRight, Search } from 'lucide-react'
import { WORKSPACES, accentOf } from '@/components/nav'
import { PageHeader, T } from '@/components/Common'
import { useT } from '@/lib/i18n'
import { dur, ease, stagger } from '@/lib/motion'

/** the five areas of the problem statement, as filters */
const PS = [
  { key: 'i', label: 'i. Extraction' },
  { key: 'ii', label: 'ii. Technical validation' },
  { key: 'iii', label: 'iii. Schedule validation' },
  { key: 'iv', label: 'iv. Completeness and consistency' },
  { key: 'v', label: 'v. Observations' },
]
const serves = (ps: string | undefined, k: string) => {
  if (!ps) return false
  if (ps === 'i–v') return true
  return ps.split('·').map(s => s.trim()).includes(k)
}

/** Every feature on one screen: search it, or filter by what the problem statement asks for. */
export default function Features() {
  const t = useT()
  const [q, setQ] = useState('')
  const [ps, setPs] = useState<string | null>(null)
  const groups = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return WORKSPACES.map(w => ({
      ...w,
      items: w.items.filter(it => (!ps || serves(it.ps, ps)) &&
        words.every(x => `${it.label} ${it.sub} ${t(it.label)} ${w.title}`.toLowerCase().includes(x))),
    })).filter(w => w.items.length)
  }, [q, ps, t])
  const n = groups.reduce((a, g) => a + g.items.length, 0)
  // where each group starts in the stagger, so cards enter one after another across groups
  const offset = groups.map((_, gi) => groups.slice(0, gi).reduce((a, g) => a + g.items.length, 0))

  return (
    <div className="mx-auto max-w-[1400px] px-4 pt-5 pb-24 sm:px-6">
      <PageHeader title="All features">Every part of PRAMAAN on one screen. Search, or pick an area of the problem statement to see the pages that serve it.</PageHeader>

      <div className="sticky top-0 z-10 -mx-1 mb-6 flex flex-wrap items-center gap-2 bg-paper/90 px-1 py-2 backdrop-blur">
        <label className="field flex h-10 w-full max-w-[420px] items-center gap-2 !px-3 focus-within:border-reg">
          <Search size={16} className="text-ink-3" />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={t('Find a feature: matrix, drawings, memo…')} aria-label={t('Find a feature')}
            className="h-full flex-1 bg-transparent text-[14px] outline-none" />
          <span className="num text-[12px] text-ink-3">{n}</span>
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Problem statement area')}>
          <button className={`chip !h-8 !px-3 ${ps === null ? '!border-transparent !bg-gradient-to-r !from-[#2f7bff] !to-[#8a4dff] !text-white' : ''}`} aria-pressed={ps === null} onClick={() => setPs(null)}><T>Everything</T></button>
          {PS.map(p => (
            <button key={p.key} className={`chip !h-8 !px-3 ${ps === p.key ? '!border-transparent !bg-gradient-to-r !from-[#2f7bff] !to-[#8a4dff] !text-white' : 'hover:border-reg'}`} aria-pressed={ps === p.key} onClick={() => setPs(ps === p.key ? null : p.key)}>{t(p.label)}</button>
          ))}
        </div>
      </div>

      {groups.map((g, gi) => (
        <section key={g.key} className="mb-8" style={{ ['--a' as string]: accentOf(g.beyond ? 'beyond' : g.key)[0], ['--b' as string]: accentOf(g.beyond ? 'beyond' : g.key)[1] } as React.CSSProperties}>
          <div className="mb-3 flex items-baseline gap-3">
            <span className="grid h-7 w-7 translate-y-[5px] place-items-center rounded-lg text-white" style={{ background: 'linear-gradient(135deg, var(--a), var(--b))' }}><g.icon size={15} /></span>
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-ink">{t(g.title)}</h2>
            <span className="text-[12.5px] text-ink-3">{t(g.sub)}</span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
            {g.items.map((it, ii) => {
              const i = offset[gi] + ii
              return (
                <motion.div key={it.to} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: dur.ui, ease: ease.out, delay: stagger(i) }}>
                  <Link to={it.to} className="feat-card group relative flex h-full flex-col overflow-hidden rounded-xl border border-rule bg-sheet p-4 no-underline shadow-[0_1px_2px_rgba(15,29,51,.04)] transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-reg hover:shadow-[0_10px_28px_-14px_rgba(21,84,192,.45)]">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-[0_6px_14px_-6px_var(--a)] transition-transform group-hover:scale-110 group-hover:-rotate-6" style={{ background: 'linear-gradient(135deg, var(--a), var(--b))' }}><it.icon size={19} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold text-ink">{t(it.label)}</span>
                        <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-3">{t(it.sub)}</span>
                      </span>
                      <ArrowUpRight size={15} className="shrink-0 text-ink-4 transition-colors group-hover:text-reg" />
                    </div>
                    {it.ps && <div className="mt-3 flex flex-wrap gap-1"><span className="rounded-md bg-sheet-2 px-1.5 py-0.5 font-mono text-[10.5px] text-ink-3">PS {it.ps}</span></div>}
                  </Link>
                </motion.div>
              )
            })}
          </div>
        </section>
      ))}
      {!n && <p className="py-10 text-center text-[14px] text-ink-3">{t('Nothing matches.')} <button className="font-semibold text-reg underline" onClick={() => { setQ(''); setPs(null) }}>{t('Show everything')}</button></p>}
    </div>
  )
}
