import { lazy, Suspense, useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowRight, HardHat } from 'lucide-react'
import { H1, T } from '@/components/Common'
import { useStore } from '@/lib/store'
import { TWINS } from '@/twins/kinds'

const Bridge = lazy(() => import('@/twins/Bridge'))
const Pavement = lazy(() => import('@/twins/Pavement'))
const Flood = lazy(() => import('@/twins/Flood'))
const Safety = lazy(() => import('@/twins/Safety'))
const Time = lazy(() => import('@/twins/Time'))

export default function Twins() {
  const { kind } = useParams()
  const { corridorId: cid, geo, model, loadTwin, corridors, uploadId } = useStore()
  useEffect(() => { if (corridors.some(c => c.id === cid)) loadTwin(cid).catch(() => {}) }, [cid, corridors, loadTwin])
  if (!kind) return <Hub />
  const t = TWINS.find(x => x.key === kind)
  if (!t) return <Navigate to="/twins" replace />
  const g = geo[cid], m = model[cid]
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-rule bg-sheet px-4 py-2 sm:px-6">
        <nav aria-label="Twins" className="seg plate max-w-full overflow-x-auto">{TWINS.map(x => <Link key={x.key} to={`/twins/${x.key}`} aria-current={x.key === kind ? 'page' : undefined} className={`flex h-[34px] items-center gap-2 whitespace-nowrap px-3 text-[13px] font-medium no-underline ${x.key === kind ? 'bg-ink text-sheet' : 'text-ink-2 hover:text-ink'}`}><x.icon size={15} />{x.name.replace(' twin', '')}</Link>)}</nav>
        <h1 className="text-[16px] font-semibold text-ink">{t.ask}</h1>
        {uploadId && <span className="text-[12.5px] text-ink-3">Showing the corridor's own DPR, not your upload</span>}
      </div>
      <Suspense fallback={<div className="skeleton m-6 h-96" />}>
        {!g || !m ? <div className="skeleton m-6 h-96" />
          : kind === 'bridge' ? <Bridge key={cid} cid={cid} model={m} /> : kind === 'pavement' ? <Pavement key={cid} cid={cid} />
            : kind === 'flood' ? <Flood key={cid} geo={g} model={m} /> : kind === 'safety' ? <Safety key={cid} cid={cid} geo={g} /> : <Time key={cid} cid={cid} geo={g} model={m} />}
      </Suspense>
    </div>
  )
}

function Hub() {
  const name = useStore(s => s.corridors.find(c => c.id === s.corridorId)?.name)
  return (
    <div className="mx-auto max-w-[1320px] px-4 pt-8 pb-24 sm:px-8">
      <h1 className={H1}><T>Digital twins</T></h1>
      <p className="mt-1 text-[15px] text-ink-2">{name ? `Five ways to look at ${name}.` : 'Five ways to look at a corridor.'}</p>
      <div className="mt-7 border-b border-rule-2">
        {[...TWINS.map(t => ({ ...t, to: `/twins/${t.key}` })), { key: 'live', to: '/progress', name: 'Live site', ask: 'What is happening today?', about: 'Fly along the whole corridor over satellite imagery, with crews and progress.', source: 'Simulated construction feed', icon: HardHat }].map(t => (
          <Link key={t.key} to={t.to} className="group grid items-center gap-x-6 gap-y-1 border-t border-rule-2 px-2 py-5 text-ink no-underline hover:bg-sheet md:grid-cols-[44px_minmax(260px,1fr)_1.4fr_auto]">
            <t.icon size={26} strokeWidth={1.6} className="text-saf" /><span><span className="block text-[20px] font-semibold leading-snug tracking-[-0.02em]">{t.ask}</span><span className="text-[13.5px] text-ink-3">{t.name}</span></span><span className="text-[14px] leading-relaxed text-ink-2">{t.about}<span className="block text-[12.5px] text-ink-3">From: {t.source}</span></span><ArrowRight size={19} className="transition-transform group-hover:translate-x-1" />
          </Link>
        ))}
      </div>
    </div>
  )
}
