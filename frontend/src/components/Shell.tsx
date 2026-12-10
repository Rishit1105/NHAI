import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { ChevronRight, ChevronsLeft, CirclePlay, CloudRain, Menu, Moon, Search, Sun } from 'lucide-react'
import { useStore, usePortfolioPoll } from '@/lib/store'
import { EvidenceDrawer } from './Common'
import { PrivacyBadge } from './Privacy'
import { Tour } from './Tour'
import { useLang, useT } from '@/lib/i18n'
import { Palette } from './Palette'
import { NAV, isOn, pageOf } from './nav'
import { useUi } from '@/lib/ui'
import { Sahayak } from './Sahayak'
import { NoDpr } from './NoDpr'
import { Toaster } from './Toasts'
import { SignIn, UserBadge, useAuth, useAuthLoad } from './Auth'

export function Mark({ size = 26 }: { size?: number }) {
  // an NH kilometre stone: white shaft, yellow cap — the chainage marker every reviewer reads
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden>
      <rect x="0.5" y="0.5" width="27" height="27" rx="7" fill="#e2641a" />
      <path d="M8 23V12.5C8 8.9 10.7 6 14 6s6 2.9 6 6.5V23z" fill="#fff" />
      <path d="M8 12.5C8 8.9 10.7 6 14 6s6 2.9 6 6.5z" fill="#1b2125" />
      <rect x="10.5" y="15" width="7" height="1.6" rx=".8" fill="#1f5f94" />
      <rect x="11.5" y="18.4" width="5" height="1.6" rx=".8" fill="#1f5f94" opacity=".55" />
    </svg>
  )
}

const DPR_PAGES = ['/consistency', '/review', '/observations', '/documents', '/schedules', '/technical', '/completeness', '/cost', '/drawings', '/coverage', '/safety', '/ask', '/land', '/accuracy']

export function Shell() {
  useAuthLoad()
  const me = useAuth(s => s.me)
  if (me?.enabled && !me.user) return <SignIn />
  return <Frame />
}

function Frame() {
  usePortfolioPoll()
  const { corridors, corridorId, setCorridor, live, loadReview, review, reviewError, uploadId, openUpload } = useStore()
  const { theme, setTheme, folded, fold, setPalette, setTour } = useUi()
  const t = useT()
  const { lang, setLang } = useLang()
  const loc = useLocation()
  const [drawer, setDrawer] = useState(false)
  useEffect(() => { if (!review) loadReview() }, [review, loadReview, corridorId, uploadId])
  useEffect(() => setDrawer(false), [loc.pathname])
  const st = live[corridorId]
  const pending = review?.observations.filter(o => o.status === 'pending_review').length ?? 0
  const dark = theme === 'dark'
  const page = pageOf(loc.pathname)
  useEffect(() => { document.title = `${page ? t(page.label) : 'PRAMAAN'} · PRAMAAN` }, [page?.label, lang])

  const side = (slim: boolean) => (
    <>
      <NavLink to="/" title="PRAMAAN home" className={`flex h-[56px] shrink-0 items-center gap-2.5 no-underline ${slim ? 'justify-center' : 'px-4'}`}>
        <Mark size={28} />
        {!slim && <span className="text-[16px] font-bold tracking-[0.02em] text-white">PRAMAAN</span>}
      </NavLink>
      <nav aria-label="Primary" className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3 pt-1">
        {NAV.map(g => (
          <div key={g.title} className="mt-3 first:mt-1">
            {slim ? <div className="mx-2 mb-2 border-t border-white/10" /> : <div className="px-2.5 pb-1 text-[11.5px] font-medium text-[#a3a9a6]">{t(g.title)}</div>}
            {g.items.map(it => {
              const on = isOn(it, loc.pathname)
              return (
                <NavLink key={it.to} to={it.to} title={slim ? t(it.label) : t(it.sub)} aria-label={t(it.label)}
                  className={`relative mb-0.5 flex h-9 items-center gap-2.5 rounded-lg text-[13.5px] no-underline transition-colors ${slim ? 'justify-center' : 'px-2.5'} ${on ? 'font-semibold text-white' : 'text-[#cfcfc8] hover:bg-white/5 hover:text-white'}`}>
                  {on && <motion.span layoutId={`nav-on-${slim}`} className="absolute inset-0 rounded-lg bg-white/12" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  <it.icon size={17} className={`relative ${on ? 'text-saf' : ''}`} />
                  {!slim && <span className="relative flex-1 truncate">{t(it.label)}</span>}
                  {!slim && it.to === '/observations' && pending > 0 && <span className="num relative rounded-full bg-saf px-1.5 text-[11px] font-bold text-night">{pending}</span>}
                </NavLink>
              )
            })}
          </div>
        ))}
      </nav>
      <UserBadge slim={slim} />
      <PrivacyBadge slim={slim} />
    </>
  )

  return (
    <div className={`flex h-full ${dark ? 'dark' : ''}`}>
      <aside className={`print:!hidden hidden shrink-0 flex-col bg-night transition-[width] duration-200 lg:flex ${folded ? 'w-[64px]' : 'w-[216px]'}`}>
        {side(folded)}
        <button onClick={fold} aria-label={t(folded ? 'Expand the sidebar' : 'Fold the sidebar')} className="flex h-11 items-center justify-center border-t border-white/10 text-[#a3a9a6] hover:text-white"><ChevronsLeft size={17} className={`transition-transform ${folded ? 'rotate-180' : ''}`} /></button>
      </aside>
      {drawer && <div className="fixed inset-0 z-[60] bg-night/50 lg:hidden" onClick={() => setDrawer(false)}>
        <motion.aside initial={{ x: -240 }} animate={{ x: 0 }} transition={{ duration: 0.2 }} className="flex h-full w-[240px] flex-col bg-night" onClick={e => e.stopPropagation()}>{side(false)}</motion.aside>
      </div>}
      <div className="flex min-w-0 flex-1 flex-col bg-paper text-ink">
      <header className="print:hidden relative z-30 flex h-[56px] shrink-0 items-center gap-3 border-b border-rule bg-sheet px-4 sm:px-6">
        <button className="btn btn-ghost !px-2 lg:!hidden" aria-label="Menu" onClick={() => setDrawer(true)}><Menu size={18} /></button>
        <div className="hidden shrink-0 items-center gap-1.5 text-[13px] text-ink-3 md:flex">{page && <><span>{t(page.group)}</span><ChevronRight size={14} /><span className="font-semibold text-ink">{t(page.label)}</span></>}</div>
        <div className="flex-1" />
        {st && (
          <div className="hidden items-center gap-2.5 whitespace-nowrap text-[12px] text-ink-2 2xl:flex">
            <span className="flex items-center gap-1.5">{st.weather === 'Rain' ? <CloudRain size={14} className="text-adv" /> : <Sun size={14} className="text-minor" />}{st.weather}</span>
            <span>{t('Day')} <span className="num font-semibold text-ink">{Math.floor(st.day)}</span>/<span className="num">{st.programme_days}</span></span>
            <span className="sim-tag">simulated</span>
          </div>
        )}
        <button className="btn btn-sm hidden md:inline-flex" onClick={() => setTour(0)}><CirclePlay size={15} />{t('Tour')}</button>
        <button className="btn btn-sm" lang={lang === 'hi' ? 'en' : 'hi'} onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')} aria-label={t(lang === 'hi' ? 'Show in English' : 'Show in Hindi')} title={t(lang === 'hi' ? 'Show in English' : 'Show in Hindi')}>{lang === 'hi' ? 'EN' : 'हिं'}</button>
        <button onClick={() => setPalette(true)} aria-label={t('Search')} className="field flex shrink-0 items-center gap-2 text-ink-3 hover:border-reg"><Search size={15} /><span className="hidden lg:inline">{t('Search')}</span><kbd className="hidden rounded border border-rule px-1 text-[10.5px] xl:inline">⌘K</kbd></button>
        <select className="field w-[min(280px,44vw)] min-w-0 font-semibold" value={corridorId} onChange={e => setCorridor(e.target.value)} aria-label={t('Corridor')}>
          {(corridors.length ? corridors : [{ id: corridorId, name: 'Loading…' }]).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button className="btn btn-ghost !px-2" aria-label={t(dark ? 'Use the light theme' : 'Use the dark theme')} onClick={() => setTheme(dark ? 'light' : 'dark')}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <motion.div key={loc.pathname.split('/')[1]} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }} className="flex h-full flex-col">
          {uploadId && DPR_PAGES.some(p => loc.pathname.startsWith(p)) && (
            <div className="shrink-0 border-b border-rule bg-reg-wash px-4 py-1.5 text-center text-[12px] text-ink-2">
              <b>{t('Uploaded package.')}</b> {t('These pages show the DPR you uploaded.')} <button className="font-semibold text-reg underline" onClick={() => openUpload(null)}>{t("Back to the corridor's DPR")}</button>
            </div>
          )}
          {review?.synthetic && DPR_PAGES.some(p => loc.pathname.startsWith(p)) && (
            <div className="shrink-0 border-b border-rule bg-minor-tint px-4 py-1.5 text-center text-[12px] text-ink-2">
              <b>{t('Synthetic DPR.')}</b> {t("PRAMAAN generated this package from the corridor's real alignment, with seeded defects, to demonstrate the appraisal. It is not an NHAI document.")}
            </div>
          )}
          <div className="min-h-0 flex-1">{reviewError && !review && DPR_PAGES.concat(['/brief', '/carbon']).some(p => loc.pathname.startsWith(p)) ? <NoDpr /> : <Outlet key={DPR_PAGES.some(p => loc.pathname.startsWith(p)) ? uploadId ?? corridorId : 'twin'} />}</div>
        </motion.div>
      </main>
      </div>
      <EvidenceDrawer />
      <Toaster />
      <Sahayak />
      <Palette />
      <Tour />
    </div>
  )
}
