import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { ChevronRight, CirclePlay, CloudRain, Menu, Moon, PanelLeft, Search, Sun, type LucideIcon } from 'lucide-react'
import { useStore, usePortfolioPoll } from '@/lib/store'
import { EvidenceDrawer } from './Common'
import { PrivacyBadge } from './Privacy'
import { Tour } from './Tour'
import { useLang, useT } from '@/lib/i18n'
import { Palette } from './Palette'
import { LAUNCHER, WORKSPACES, accentOf, isOn, pageOf, workspaceOf } from './nav'
import { dur, ease, spring } from '@/lib/motion'
import { useUi } from '@/lib/ui'
import { Sahayak } from './Sahayak'
import { NoDpr } from './NoDpr'
import { Toaster } from './Toasts'
import { SignIn, UserBadge, useAuth, useAuthLoad } from './Auth'

export function Mark({ size = 26 }: { size?: number }) {
  // an NH kilometre stone: white shaft, yellow cap — the chainage marker every reviewer reads
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden>
      <rect x="0.5" y="0.5" width="27" height="27" rx="7" fill="#f08c00" />
      <path d="M8 23V12.5C8 8.9 10.7 6 14 6s6 2.9 6 6.5V23z" fill="#fff" />
      <path d="M8 12.5C8 8.9 10.7 6 14 6s6 2.9 6 6.5z" fill="#0f1d33" />
      <rect x="10.5" y="15" width="7" height="1.6" rx=".8" fill="#1554c0" />
      <rect x="11.5" y="18.4" width="5" height="1.6" rx=".8" fill="#1554c0" opacity=".55" />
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
  const title = page ? t(page.label) : 'PRAMAAN'
  useEffect(() => { document.title = `${title} · PRAMAAN` }, [title])

  const ws = workspaceOf(loc.pathname)
  const launcherOn = isOn(LAUNCHER, loc.pathname)

  /** the rail: one icon per workspace, always visible */
  const rail = (
    <nav aria-label="Workspaces" className="rail-bg flex w-[76px] shrink-0 flex-col items-center gap-1 py-2 text-white">
      <NavLink to="/" title="PRAMAAN home" className="mb-2 grid h-11 w-11 place-items-center no-underline"><Mark size={30} /></NavLink>
      <RailButton to={LAUNCHER.to} on={launcherOn} icon={LAUNCHER.icon} label={t('Features')} />
      <div className="my-1 h-px w-9 bg-white/15" />
      {WORKSPACES.filter(w => !w.beyond).map(w => (
        <RailButton key={w.key} to={w.items[0].to} on={!launcherOn && ws?.key === w.key} icon={w.icon} label={t(w.title)} accent={accentOf(w.key)}
          badge={w.key === 'observations' && pending > 0 ? pending : undefined} />
      ))}
      <div className="flex-1" />
      <RailButton to={WORKSPACES.find(w => w.beyond)!.items[0].to} on={!launcherOn && !!ws?.beyond} icon={WORKSPACES.find(w => w.beyond)!.icon} label={t('Beyond')} accent={accentOf('beyond')} />
    </nav>
  )

  /** the panel: only the pages of the workspace in use, so nothing needs scrolling */
  const panel = (slim: boolean) => !slim && (
    <div className="flex w-[232px] shrink-0 flex-col border-r border-rule bg-sheet-2">
      <div className="relative overflow-hidden px-4 pb-3 pt-4 text-white" style={{ background: `linear-gradient(135deg, ${accentOf(launcherOn ? undefined : ws?.beyond ? 'beyond' : ws?.key)[0]}, ${accentOf(launcherOn ? undefined : ws?.beyond ? 'beyond' : ws?.key)[1]})` }}>
        <div className="panel-grid pointer-events-none absolute inset-0 opacity-30" />
        <div className="relative text-[16px] font-bold tracking-[-0.01em] text-white">{launcherOn ? t('All features') : t(ws?.title ?? 'PRAMAAN')}</div>
        <div className="relative mt-0.5 text-[12px] leading-snug text-white/85">{launcherOn ? t('Every feature on one screen') : t(ws?.sub ?? '')}</div>
      </div>
      <nav aria-label="Pages" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-2">
        {(launcherOn ? [] : ws?.items ?? []).map(it => {
          const on = isOn(it, loc.pathname)
          return (
            <NavLink key={it.to} to={it.to} aria-label={t(it.label)}
              className={`relative mb-0.5 flex items-start gap-2.5 rounded-lg px-2.5 py-2 no-underline transition-colors ${on ? 'text-ink' : 'text-ink-2 hover:bg-sheet hover:text-ink'}`}>
              {on && <motion.span layoutId="nav-on" className="absolute inset-0 rounded-lg border border-rule bg-sheet shadow-[0_1px_2px_rgba(15,29,51,.06)]" transition={spring} />}
              <it.icon size={16} className="relative mt-[2px] shrink-0" style={{ color: on ? accentOf(ws?.beyond ? 'beyond' : ws?.key)[0] : 'var(--color-ink-3)' }} />
              <span className="relative min-w-0 flex-1">
                <span className={`block truncate text-[13.5px] ${on ? 'font-semibold' : 'font-medium'}`}>{t(it.label)}</span>
                <span className="block truncate text-[11.5px] text-ink-3">{t(it.sub)}</span>
              </span>
              {it.to === '/observations' && pending > 0 && <span className="num relative mt-[2px] rounded-full bg-saf px-1.5 text-[11px] font-bold text-white">{pending}</span>}
            </NavLink>
          )
        })}
        {launcherOn && <p className="px-2.5 text-[12px] leading-relaxed text-ink-3">{t('Type to filter, or press')} <kbd className="rounded border border-rule bg-sheet px-1 text-[10.5px]">⌘K</kbd> {t('anywhere to jump to a page, corridor or finding.')}</p>}
      </nav>
      <UserBadge slim={false} />
      <PrivacyBadge slim={false} />
    </div>
  )

  return (
    <div className={`flex h-full ${dark ? 'dark' : ''}`}>
      <aside className="print:!hidden hidden shrink-0 lg:flex">
        {rail}
        {panel(folded || launcherOn)}
      </aside>
      {drawer && <div className="fixed inset-0 z-[60] bg-night/40 lg:hidden" onClick={() => setDrawer(false)}>
        <motion.aside initial={{ x: -300 }} animate={{ x: 0 }} transition={{ duration: dur.ui, ease: ease.out }} className="flex h-full" onClick={e => e.stopPropagation()}>{rail}{panel(false)}</motion.aside>
      </div>}
      <div className="app-bg flex min-w-0 flex-1 flex-col text-ink" style={{ ['--ws-a' as string]: accentOf(ws?.beyond ? 'beyond' : ws?.key)[0], ['--ws-b' as string]: accentOf(ws?.beyond ? 'beyond' : ws?.key)[1] } as React.CSSProperties}>
      <header className="hdr print:hidden relative z-30 flex h-[56px] shrink-0 items-center gap-3 border-b border-rule bg-sheet/85 px-4 backdrop-blur sm:px-6">
        <button className="btn btn-ghost !px-2 lg:!hidden" aria-label="Menu" onClick={() => setDrawer(true)}><Menu size={18} /></button>
        <button className="btn btn-ghost !px-2 hidden lg:inline-flex" onClick={fold} aria-label={t(folded ? 'Show the page list' : 'Hide the page list')} title={t(folded ? 'Show the page list' : 'Hide the page list')}><PanelLeft size={17} /></button>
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

function RailButton({ to, on, icon: Icon, label, badge, accent }: { to: string; on: boolean; icon: LucideIcon; label: string; badge?: number; accent?: [string, string] }) {
  return (
    <NavLink to={to} aria-label={label} aria-current={on ? 'page' : undefined}
      className={`group relative flex w-[64px] flex-col items-center gap-1 rounded-xl py-2 no-underline transition-colors ${on ? 'text-white' : 'text-white/60 hover:text-white'}`}>
      {on && <motion.span layoutId="rail-on" className="absolute inset-0 rounded-xl" style={{ background: `linear-gradient(140deg, ${accent?.[0] ?? '#2f7bff'}, ${accent?.[1] ?? '#00c2ff'})`, boxShadow: `0 6px 18px -6px ${accent?.[0] ?? '#2f7bff'}` }} transition={spring} />}
      <span className="relative grid h-7 w-7 place-items-center rounded-lg transition-transform group-hover:scale-110" style={!on && accent ? { color: accent[1] } : undefined}><Icon size={19} /></span>
      <span className={`relative text-[10.5px] leading-none ${on ? 'font-semibold' : 'font-medium'}`}>{label}</span>
      {badge !== undefined && <span className="num absolute right-2 top-1 rounded-full bg-[#ff4d6d] ring-2 ring-night px-1 text-[9.5px] font-bold leading-[14px] text-white">{badge > 99 ? '99+' : badge}</span>}
    </NavLink>
  )
}
