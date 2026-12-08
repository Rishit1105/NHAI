import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { ChevronDown, CloudRain, Sun } from 'lucide-react'
import { useStore, usePortfolioPoll } from '@/lib/store'
import { EvidenceDrawer } from './Common'
import { Sahayak } from './Sahayak'

const NAV: { to: string; label: string; match?: string[] }[] = [
  { to: '/', label: 'Overview' },
  { to: '/review', label: 'DPR review', match: ['/review', '/documents', '/technical', '/schedules', '/completeness', '/cost'] },
  { to: '/observations', label: 'Observations' },
  { to: '/progress', label: 'Live site', match: ['/progress', '/part'] },
  { to: '/forecast', label: 'Overrun forecast' },
  { to: '/advisor', label: 'Advisor', match: ['/advisor', '/story'] },
  { to: '/corridors', label: 'Corridors' },
  { to: '/reports', label: 'Reports' },
]
const MORE = [
  { to: '/coverage', label: 'Coverage', sub: 'What was read and checked on every page' },
  { to: '/drawings', label: 'Drawings', sub: 'GADs and cross sections against the schedules' },
  { to: '/codes', label: 'Code library', sub: 'IRC / MoRTH clauses behind every rule' },
  { to: '/accuracy', label: 'Accuracy', sub: 'How often the checks catch seeded errors' },
  { to: '/submission', label: 'Submission', sub: 'Documents, and what NHAI asked for' },
]

export function Mark({ size = 26 }: { size?: number }) {
  // an NH kilometre stone: white shaft, yellow cap — the chainage marker every reviewer reads
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden>
      <rect x="0.5" y="0.5" width="27" height="27" rx="7" fill="#2c5c9a" />
      <path d="M8 23V12.5C8 8.9 10.7 6 14 6s6 2.9 6 6.5V23z" fill="#fff" />
      <path d="M8 12.5C8 8.9 10.7 6 14 6s6 2.9 6 6.5z" fill="#f2c230" />
      <rect x="10.5" y="15" width="7" height="1.6" rx=".8" fill="#2c5c9a" />
      <rect x="11.5" y="18.4" width="5" height="1.6" rx=".8" fill="#2c5c9a" opacity=".55" />
    </svg>
  )
}

function useActive() {
  const { pathname } = useLocation()
  return (it: { to: string; match?: string[] }) => it.to === '/' ? pathname === '/' : (it.match ?? [it.to]).some(p => pathname.startsWith(p))
}

const DPR_PAGES = ['/review', '/observations', '/documents', '/schedules', '/technical', '/completeness', '/cost', '/drawings', '/coverage', '/accuracy']

export function Shell() {
  usePortfolioPoll()
  const { corridors, corridorId, setCorridor, live, loadReview, review, uploadId, openUpload } = useStore()
  const loc = useLocation()
  const isActive = useActive()
  const [more, setMore] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!review) loadReview() }, [review, loadReview, corridorId, uploadId])
  useEffect(() => setMore(false), [loc.pathname])
  useEffect(() => {
    const h = (e: MouseEvent) => { if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMore(false) }
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h)
  }, [])
  const st = live[corridorId]
  const pending = review?.observations.filter(o => o.status === 'pending_review').length ?? 0
  const moreActive = MORE.some(m => loc.pathname.startsWith(m.to))

  return (
    <div className="flex h-full flex-col">
      <header className="relative z-30 shrink-0 border-b border-rule bg-sheet">
        <div className="mx-auto flex h-[56px] max-w-[1680px] items-center gap-4 px-4 sm:px-6">
          <NavLink to="/" className="flex shrink-0 items-center gap-2.5 no-underline">
            <Mark />
            <span className="leading-tight">
              <span className="block text-[15px] font-bold tracking-[0.02em] text-ink">PRAMAAN</span>
              <span className="hidden text-[10.5px] text-ink-3 xl:block">DPR appraisal & corridor twin</span>
            </span>
          </NavLink>

          <nav aria-label="Primary" className="hidden h-full items-stretch gap-0.5 lg:flex">
            {NAV.map(it => {
              const on = isActive(it)
              return (
                <NavLink key={it.to} to={it.to} className={`relative flex items-center gap-1.5 whitespace-nowrap px-3 text-[13.5px] no-underline transition-colors ${on ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>
                  {it.label}
                  {it.to === '/observations' && pending > 0 && <span className="num rounded-full bg-reg-tint px-1.5 text-[10.5px] font-semibold text-reg">{pending}</span>}
                  {on && <motion.span layoutId="nav-ink" className="absolute inset-x-2 -bottom-px h-[2.5px] rounded-full bg-reg" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
                </NavLink>
              )
            })}
            <div ref={moreRef} className="relative flex items-center">
              <button onClick={() => setMore(v => !v)} aria-expanded={more} className={`relative flex h-full items-center gap-1 px-3 text-[13.5px] transition-colors ${moreActive ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>
                More <ChevronDown size={14} className={`transition-transform ${more ? 'rotate-180' : ''}`} />
                {moreActive && <motion.span layoutId="nav-ink" className="absolute inset-x-2 -bottom-px h-[2.5px] rounded-full bg-reg" />}
              </button>
              {more && (
                <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute left-0 top-[52px] w-[280px] rounded-xl border border-rule bg-sheet p-1.5 shadow-[0_12px_32px_rgba(24,33,45,0.14)]">
                  {MORE.map(m => (
                    <NavLink key={m.to} to={m.to} className="block rounded-lg px-3 py-2 no-underline hover:bg-reg-wash">
                      <span className="block text-[13px] font-semibold text-ink">{m.label}</span>
                      <span className="block text-[11.5px] text-ink-3">{m.sub}</span>
                    </NavLink>
                  ))}
                </motion.div>
              )}
            </div>
          </nav>

          <div className="flex-1" />
          {st && (
            <div className="hidden items-center gap-2.5 whitespace-nowrap text-[12px] text-ink-2 2xl:flex">
              <span className="flex items-center gap-1.5">{st.weather === 'Rain' ? <CloudRain size={14} className="text-adv" /> : <Sun size={14} className="text-minor" />}{st.weather}</span>
              <span>Day <span className="num font-semibold text-ink">{Math.floor(st.day)}</span>/<span className="num">{st.programme_days}</span></span>
              <span className="sim-tag">simulated</span>
            </div>
          )}
          <select className="field w-[min(300px,46vw)] min-w-0 font-semibold" value={corridorId} onChange={e => setCorridor(e.target.value)} aria-label="Corridor">
            {(corridors.length ? corridors : [{ id: 'nh753b', name: 'Loading…' } as any]).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <div className="hidden h-7 w-7 shrink-0 place-items-center rounded-full bg-stamp-tint text-[11px] font-bold text-stamp sm:grid" title="Reviewing Officer · PIU Technical">RO</div>
        </div>
        {/* compact screens: the same tabs as a scrollable row */}
        <nav aria-label="Primary" className="flex gap-1 overflow-x-auto border-t border-rule px-3 lg:hidden">
          {[...NAV, ...MORE].map(it => (
            <NavLink key={it.to} to={it.to} className={`relative shrink-0 px-2.5 py-2 text-[13px] no-underline ${isActive(it) ? 'font-semibold text-ink' : 'text-ink-2'}`}>
              {it.label}
              {isActive(it) && <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-reg" />}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <motion.div key={loc.pathname.split('/')[1]} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }} className="flex h-full flex-col">
          {uploadId && DPR_PAGES.some(p => loc.pathname.startsWith(p)) && (
            <div className="shrink-0 border-b border-rule bg-reg-wash px-4 py-1.5 text-center text-[12px] text-ink-2">
              <b>Uploaded package.</b> These pages show the DPR you uploaded. <button className="font-semibold text-reg underline" onClick={() => openUpload(null)}>Back to the corridor's DPR</button>
            </div>
          )}
          {review?.synthetic && DPR_PAGES.some(p => loc.pathname.startsWith(p)) && (
            <div className="shrink-0 border-b border-[#ecd9b0] bg-[#fdf6e7] px-4 py-1.5 text-center text-[12px] text-[#7a5a12]">
              <b>Synthetic DPR.</b> PRAMAAN generated this package from the corridor's real alignment, with seeded defects, to demonstrate the appraisal. It is not an NHAI document. NH-753B is the real sample.
            </div>
          )}
          <div className="min-h-0 flex-1"><Outlet key={DPR_PAGES.some(p => loc.pathname.startsWith(p)) ? uploadId ?? corridorId : 'twin'} /></div>
        </motion.div>
      </main>
      <EvidenceDrawer />
      <Sahayak />
    </div>
  )
}
